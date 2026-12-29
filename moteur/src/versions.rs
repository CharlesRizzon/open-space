//! Les changements d'Open Space sur GitHub, même sans copie locale du projet.
//! Seule écriture : la fusion d'une PR, après une nouvelle lecture et avec la révision confirmée.
use serde_json::{Value, json};
use socle::js::Lire;
use std::collections::{HashMap, HashSet};
use std::io::Read;
use std::os::windows::process::CommandExt;
use std::process::{Command, Stdio};
use std::thread;
use std::time::{Duration, Instant};

const DEPOT: &str = "repos/CharlesRizzon/open-space";
const INCOMPLET: &str = "Réponse incomplète de GitHub. Actualise le suivi.";
const REQUETE: &str = r#"query=query {
  repository(owner:"CharlesRizzon", name:"open-space") {
    viewerPermission
    latestRelease { tagName description tagCommit { oid } }
    ref(qualifiedName:"refs/heads/main") { target { oid } }
    refs(refPrefix:"refs/heads/", first:100) {
      totalCount
      nodes {
        name compare(headRef:"main") { behindBy }
        target { oid ... on Commit { committedDate messageHeadline } }
      }
    }
    pullRequests(first:100, states:OPEN, baseRefName:"main") {
      totalCount
      nodes {
        number title state createdAt headRefName headRefOid baseRefName isCrossRepository
        mergeable mergeStateStatus reviewDecision isDraft
        commits(last:1) { nodes { commit { oid statusCheckRollup { state } } } }
        files(first:100) { totalCount nodes { path } }
      }
    }
  }
}"#;
type Reponse = Result<Value, String>;

fn expliquer(message: &[u8]) -> String {
    // Ne jamais afficher la commande, les en-têtes ou le message brut de gh.
    let m = String::from_utf8_lossy(message).to_ascii_lowercase();
    if m.contains("rate limit") || m.contains("http 429") { "Limite de GitHub atteinte. Réessaie plus tard." }
    else if m.contains("auth login") || m.contains("http 401") || m.contains("bad credentials") { "Connecte GitHub CLI avec gh auth login." }
    else if m.contains("http 403") || m.contains("http 404") { "Accès refusé. Vérifie ton compte GitHub et tes droits sur Open Space." }
    else if m.contains("http 409") { "La branche a changé. Actualise le suivi avant de confirmer." }
    else if m.contains("http 405") || m.contains("http 422") { "GitHub refuse la fusion. Vérifie la PR et ses contrôles." }
    else { "GitHub ne répond pas. Vérifie la connexion et GitHub CLI." }.into()
}

fn lire(tuyau: impl Read + Send + 'static) -> thread::JoinHandle<std::io::Result<Vec<u8>>> {
    thread::spawn(move || {
        let mut b = Vec::new();
        tuyau.take(8_000_001).read_to_end(&mut b)?;
        Ok(b)
    })
}

fn github(args: &[&str]) -> Reponse {
    let mut enfant = Command::new("gh.exe")
        .args(["api", "--hostname", "github.com"]).args(args)
        .env("GH_PROMPT_DISABLED", "1").env("GH_NO_UPDATE_NOTIFIER", "1").env("GH_NO_EXTENSION_UPDATE_NOTIFIER", "1")
        .env_remove("GH_DEBUG")
        .creation_flags(0x0800_0000) // CREATE_NO_WINDOW
        .stdin(Stdio::null()).stdout(Stdio::piped()).stderr(Stdio::piped())
        .spawn().map_err(|_| "GitHub CLI (gh) est introuvable. Installe-le pour suivre les versions.")?;
    // Vider les deux sorties en parallèle, sinon le programme peut s'arrêter sur un tuyau plein.
    let sortie = lire(enfant.stdout.take().ok_or(INCOMPLET)?);
    let erreur = lire(enfant.stderr.take().ok_or(INCOMPLET)?);
    let debut = Instant::now();
    let statut = loop {
        match enfant.try_wait() {
            Ok(Some(s)) => break s,
            Ok(None) if debut.elapsed() < Duration::from_secs(12) => thread::sleep(Duration::from_millis(30)),
            _ => {
                let _ = enfant.kill();
                let _ = enfant.wait();
                return Err("GitHub tarde à répondre. Actualise pour vérifier le résultat.".into());
            }
        }
    };
    let err = erreur.join().ok().and_then(Result::ok).ok_or(INCOMPLET)?;
    if !statut.success() { return Err(expliquer(&err)); }
    let b = sortie.join().ok().and_then(Result::ok).filter(|b| b.len() <= 8_000_000).ok_or(INCOMPLET)?;
    serde_json::from_slice(&b).map_err(|_| INCOMPLET.into())
}

fn revision(s: &str) -> bool { s.len() == 40 && s.bytes().all(|b| b.is_ascii_hexdigit()) }

fn depot(api: &mut impl FnMut(&[&str]) -> Reponse) -> Reponse {
    let mut reponse = api(&["graphql", "-f", REQUETE])?;
    if reponse["errors"].vrai() { return Err(INCOMPLET.into()); }
    let d = reponse.pointer_mut("/data/repository").ok_or(INCOMPLET)?.take();
    if !revision(d["ref"]["target"]["oid"].s()) { return Err(INCOMPLET.into()); }
    for k in ["refs", "pullRequests"] {
        let liste = d[k]["nodes"].as_array().ok_or(INCOMPLET)?;
        if d[k]["totalCount"].as_u64() != Some(liste.len() as u64) {
            return Err("La liste des branches ou des PR est incomplète. Vérifie le dépôt sur GitHub.".into());
        }
    }
    Ok(d)
}

fn ecriture(d: &Value) -> bool { matches!(d["viewerPermission"].s(), "ADMIN" | "MAINTAIN" | "WRITE") }

fn etat(p: &Value) -> (&'static str, &'static str) {
    let statut = p["mergeStateStatus"].s();
    if p["state"] != "OPEN" || p["baseRefName"] != "main" { return ("attente", "La PR ne vise plus main ou n’est plus ouverte."); }
    if p["isDraft"] != false { return ("brouillon", "La PR est encore en brouillon."); }
    if statut == "DIRTY" || p["mergeable"] == "CONFLICTING" { return ("conflit", "Résous les conflits avant la fusion."); }
    if statut == "BEHIND" { return ("retard", "Mets la branche à jour avec main."); }
    if !matches!(p.get("reviewDecision"), Some(Value::Null)) && p["reviewDecision"] != "APPROVED" {
        return ("attente", if p["reviewDecision"] == "CHANGES_REQUESTED" { "Des modifications sont demandées." } else { "Une approbation est attendue." });
    }
    let tete = &p["commits"]["nodes"][0]["commit"];
    if !revision(p["headRefOid"].s()) || tete["oid"] != p["headRefOid"] { return ("attente", "La branche a changé. Actualise le suivi."); }
    // Le contrôle de chaque PR ne s'exécute pas si seuls des fichiers Markdown ont changé.
    let fichiers = p["files"]["nodes"].l();
    let texte = !fichiers.is_empty() && p["files"]["totalCount"].as_u64() == Some(fichiers.len() as u64)
        && fichiers.iter().all(|f| f["path"].s().ends_with(".md"));
    match tete["statusCheckRollup"]["state"].s() {
        "FAILURE" | "ERROR" => return ("echec", "Les contrôles ont échoué."),
        "SUCCESS" => (),
        _ if texte && matches!(tete.get("statusCheckRollup"), Some(Value::Null)) => (),
        _ => return ("attente", "En attente des contrôles GitHub."),
    }
    if p["mergeable"] != "MERGEABLE" || statut != "CLEAN" { return ("attente", "GitHub n’autorise pas encore la fusion."); }
    ("prete", if texte && tete["statusCheckRollup"].is_null() { "Texte seul, aucun contrôle prévu." } else { "Contrôles réussis." })
}

fn en_attente(d: &Value) -> Result<Vec<Value>, String> {
    let mut suivies = HashSet::new();
    let mut liste = Vec::new();
    for p in d["pullRequests"]["nodes"].l() {
        if p["number"].as_u64().unwrap_or(0) == 0 || !revision(p["headRefOid"].s()) { return Err(INCOMPLET.into()); }
        if p["isCrossRepository"] == false { suivies.insert(p["headRefName"].s()); }
        let (etat, raison) = etat(p);
        liste.push(json!({"type":"pr", "numero":p["number"], "titre":p["title"], "branche":p["headRefName"],
            "sha":p["headRefOid"], "date":p["createdAt"], "etat":etat, "raison":raison}));
    }
    for b in d["refs"]["nodes"].l() {
        let nom = b["name"].s();
        // La comparaison part de la branche vers main : « behindBy » compte ce qui manque à main.
        if nom == "main" || suivies.contains(nom) || b["compare"]["behindBy"].as_u64().ok_or(INCOMPLET)? == 0 { continue; }
        let c = &b["target"];
        if nom.is_empty() || !revision(c["oid"].s()) { return Err(INCOMPLET.into()); }
        liste.push(json!({"type":"branche", "titre":c["messageHeadline"], "branche":nom, "sha":c["oid"], "date":c["committedDate"]}));
    }
    Ok(liste)
}

fn changement(c: &Value) -> Value {
    let mut lignes = c["commit"]["message"].s().lines();
    let titre = lignes.next().unwrap_or_default();
    let mut v = json!({"type":"commit", "sha":c["sha"], "date":c["commit"]["committer"]["date"], "titre":titre});
    if let Some((n, origine)) = titre.strip_prefix("Merge pull request #").and_then(|s| s.split_once(" from "))
        && let Ok(numero) = n.parse::<u64>() {
        v["type"] = json!("fusion");
        v["numero"] = json!(numero);
        v["branche"] = json!(origine.split_once('/').map_or(origine, |(_, b)| b));
        v["titre"] = json!(lignes.find(|s| !s.trim().is_empty()).unwrap_or(titre));
    }
    v
}

fn a_publier(api: &mut impl FnMut(&[&str]) -> Reponse, base: &str, main: &str) -> Result<Vec<Value>, String> {
    if base == main { return Ok(vec![]); }
    let mut commits = HashMap::new();
    for page in 1..=10 {
        let chemin = format!("{DEPOT}/compare/{base}...{main}?per_page=100&page={page}");
        let mut r = api(&[&chemin, "--jq", "{behind_by,total_commits,commits:[.commits[]|{sha,parents,commit:{message:.commit.message,committer:{date:.commit.committer.date}}}]}"])?;
        if r["behind_by"] != 0 { return Err("La version publiée n’est pas dans l’historique de main.".into()); }
        let total = r["total_commits"].as_u64().ok_or(INCOMPLET)?;
        if total > 1000 { return Err("Plus de 1 000 commits à comparer. Vérifie le dépôt sur GitHub.".into()); }
        let lot = r.get_mut("commits").and_then(Value::as_array_mut).ok_or(INCOMPLET)?;
        if lot.is_empty() { return Err(INCOMPLET.into()); }
        for c in lot.drain(..) { commits.insert(c["sha"].s().to_owned(), c); }
        if commits.len() as u64 == total { break; }
    }
    // Comme git log --first-parent : une PR compte une fois, même si sa branche
    // contient plusieurs commits et des fusions intermédiaires de main.
    let mut liste = Vec::new();
    let mut sha = main.to_owned();
    while sha != base {
        let c = commits.remove(&sha).ok_or(INCOMPLET)?;
        liste.push(changement(&c));
        sha = c["parents"][0]["sha"].s().to_owned();
    }
    Ok(liste)
}

fn suivi(api: &mut impl FnMut(&[&str]) -> Reponse) -> Reponse {
    let d = depot(api)?;
    let publication = &d["latestRelease"];
    let version = publication["tagName"].s().strip_prefix('v').filter(|v| socle::motif!(r"^\d+\.\d+\.\d+$").test(v));
    let base = publication["tagCommit"]["oid"].s();
    let publiee = version.filter(|_| revision(base)).ok_or("Dernière version publiée introuvable sur GitHub.")?;
    let main = d["ref"]["target"]["oid"].s();
    let mut changements = en_attente(&d)?;
    changements.extend(a_publier(api, base, main)?);
    Ok(json!({"publiee":publiee, "publication":publication["description"].s(), "main":main, "ecriture":ecriture(&d), "changements":changements}))
}

pub fn relever() -> Reponse { suivi(&mut github) }

fn fusion(api: &mut impl FnMut(&[&str]) -> Reponse, numero: u64, sha: &str) -> Result<String, String> {
    if numero == 0 || !revision(sha) { return Err("PR ou révision incorrecte.".into()); }
    let d = depot(api)?;
    if !ecriture(&d) { return Err("Ton compte GitHub ne peut pas fusionner cette PR.".into()); }
    let p = d["pullRequests"]["nodes"].l().iter().find(|p| p["number"] == numero).ok_or("Cette PR n’est plus ouverte vers main.")?;
    if p["headRefOid"] != sha { return Err("La branche a changé. Actualise le suivi avant de confirmer.".into()); }
    let (statut, raison) = etat(p);
    if statut != "prete" { return Err(raison.into()); }
    // GitHub vérifie encore la tête dans la requête d'écriture elle-même. Aucun passage en force.
    let r = api(&[&format!("{DEPOT}/pulls/{numero}/merge"), "--method", "PUT", "-f", &format!("sha={sha}"), "-f", "merge_method=merge"])?;
    if r["merged"] != true || !revision(r["sha"].s()) { return Err("Fusion non confirmée. Actualise le suivi.".into()); }
    Ok(r["sha"].s().to_owned())
}

pub fn fusionner(numero: u64, sha: &str) -> Result<String, String> { fusion(&mut github, numero, sha) }

#[cfg(test)]
mod tests {
    use super::*;
    const TETE: &str = "1111111111111111111111111111111111111111";
    const MAIN: &str = "2222222222222222222222222222222222222222";
    const BASE: &str = "3333333333333333333333333333333333333333";

    fn donnees() -> Value {
        json!({"data":{"repository":{
            "viewerPermission":"WRITE", "ref":{"target":{"oid":MAIN}},
            "latestRelease":{"tagName":"v1.13.0","tagCommit":{"oid":BASE},"description":"Notes"},
            "refs":{"totalCount":3,"nodes":[
                {"name":"dictee","compare":{"behindBy":1},"target":{"oid":TETE}},
                {"name":"incluse","compare":{"behindBy":0},"target":{"oid":BASE}},
                {"name":"filtres","compare":{"behindBy":2},"target":{"oid":TETE,"messageHeadline":"Filtres","committedDate":"2026-12-29T04:20:00Z"}}
            ]},
            "pullRequests":{"totalCount":1,"nodes":[{
                "number":42, "title":"Dictée", "state":"OPEN", "headRefName":"dictee", "headRefOid":TETE,
                "baseRefName":"main", "isDraft":false, "isCrossRepository":false, "reviewDecision":null,
                "createdAt":"2026-12-29T05:42:44Z","mergeable":"MERGEABLE","mergeStateStatus":"CLEAN",
                "commits":{"nodes":[{"commit":{"oid":TETE,"statusCheckRollup":{"state":"SUCCESS"}}}]}
            }]}
        }}})
    }

    #[test]
    fn versions_compte_une_pr_une_fois_et_ignore_les_branches_deja_incluses() {
        let v = suivi(&mut |args| {
            if args[0] == "graphql" { return Ok(donnees()); }
            assert_eq!(args[0],format!("{DEPOT}/compare/{BASE}...{MAIN}?per_page=100&page=1"));
            Ok(json!({"behind_by":0,"total_commits":3,"commits":[
                {"sha":"direct","parents":[{"sha":BASE}],"commit":{"message":"Un correctif"}},
                {"sha":"interne","parents":[{"sha":BASE}],"commit":{"message":"Ne pas compter"}},
                {"sha":MAIN,"parents":[{"sha":"direct"},{"sha":"interne"}],
                 "commit":{"message":"Merge pull request #40 from CharlesRizzon/mon-sujet\n\nRaccourcis"}}
            ]}))
        }).unwrap();
        assert_eq!(v["publication"], "Notes");
        assert_eq!(v["publiee"], "1.13.0");
        let lignes = v["changements"].l();
        assert_eq!(lignes.iter().map(|l| l["type"].s()).collect::<Vec<_>>(), ["pr","branche","fusion","commit"]);
        assert_eq!(lignes[1]["titre"], "Filtres");
        assert_eq!(lignes[2]["numero"], 40);
        assert_eq!(lignes[2]["titre"], "Raccourcis");
        assert_eq!(lignes[3]["titre"], "Un correctif");
    }

    #[test]
    fn versions_pas_de_faux_statut_a_jour() {
        assert!(suivi(&mut |_| Ok(json!({"data":false}))).is_err());
        let mut v = donnees();
        v["data"]["repository"]["refs"]["totalCount"] = json!(101);
        assert!(suivi(&mut |_| Ok(v.clone())).is_err());
        assert!(a_publier(&mut |_| Ok(json!({"behind_by":0,"total_commits":1,"commits":[{"sha":MAIN,"parents":[{"sha":"absent"}]}]})), BASE, MAIN).is_err());
        assert!(a_publier(&mut |_| panic!("comparaison inutile"), BASE, BASE).unwrap().is_empty());
    }

    #[test]
    fn versions_fusion_uniquement_apres_verification_et_sous_condition_de_sha() {
        let mut appels = 0;
        let s = fusion(&mut |args| {
            appels += 1;
            if appels == 1 { assert_eq!(args, ["graphql", "-f", REQUETE]); return Ok(donnees()); }
            assert_eq!(args, [format!("{DEPOT}/pulls/42/merge").as_str(), "--method", "PUT", "-f", &format!("sha={TETE}"), "-f", "merge_method=merge"]);
            Ok(json!({"merged":true,"sha":MAIN}))
        }, 42, TETE);
        assert_eq!(s.unwrap(), MAIN);
        assert_eq!(appels, 2);
    }

    #[test]
    fn versions_fusion_refusee_sans_ecriture() {
        for (chemin, valeur) in [
            ("baseRefName",json!("autre")),("state",json!("CLOSED")),("isDraft",json!(true)),
            ("mergeStateStatus",json!("BEHIND")),("mergeStateStatus",json!("BLOCKED")),
            ("mergeable",json!("CONFLICTING")),("mergeable",json!("UNKNOWN")),
            ("reviewDecision",json!("CHANGES_REQUESTED")),("reviewDecision",json!("REVIEW_REQUIRED")),
            ("headRefOid",json!(MAIN)),("commits/nodes/0/commit/oid",json!(BASE)),
            ("commits/nodes/0/commit/statusCheckRollup/state",json!("FAILURE")),
            ("commits/nodes/0/commit/statusCheckRollup/state",json!("PENDING")),
            ("commits/nodes/0/commit/statusCheckRollup",Value::Null),
        ] {
            let mut v = donnees();
            *v.pointer_mut(&format!("/data/repository/pullRequests/nodes/0/{chemin}")).unwrap() = valeur;
            assert!(fusion(&mut |args| { assert_eq!(args[0],"graphql"); Ok(v.clone()) }, 42, TETE).is_err(), "{chemin}");
        }
        let mut v = donnees();
        v["data"]["repository"]["viewerPermission"] = json!("READ");
        assert!(fusion(&mut |args| { assert_eq!(args[0],"graphql"); Ok(v.clone()) }, 42, TETE).is_err());
        assert!(fusion(&mut |_| panic!("aucun appel"), 42, "sha tronqué").is_err());
    }

    #[test]
    fn versions_markdown_seul_peut_se_passer_de_controles() {
        let mut v = donnees();
        let p = &mut v["data"]["repository"]["pullRequests"]["nodes"][0];
        p["files"] = json!({"totalCount":1,"nodes":[{"path":"NOUVEAUTES.md"}]});
        p["commits"]["nodes"][0]["commit"]["statusCheckRollup"] = Value::Null;
        assert_eq!(etat(p).0,"prete");
        p["files"]["totalCount"] = json!(2);
        assert_eq!(etat(p).0,"attente");
        p["files"]["nodes"].as_array_mut().unwrap().push(json!({"path":"bureau.js"}));
        assert_eq!(etat(p).0,"attente");
    }

    #[test]
    #[ignore = "Accès GitHub requis, en lecture seule"]
    fn versions_github_lecture_reelle() {
        let v = relever().unwrap();
        assert!(revision(v["main"].s()));
        println!("Version publiée {}, {} changements suivis.", v["publiee"].s(), v["changements"].l().len());
    }
}
