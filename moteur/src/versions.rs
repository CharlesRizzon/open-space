//! Les publications GitHub des projets et les changements d'Open Space.
//! Seule écriture : la fusion d'une PR d'Open Space, après vérification de la révision.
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
const PUBLICATION: &str = r#"query=query($compte: String!, $nom: String!) {
  repository(owner:$compte, name:$nom) {
    latestRelease { tagName tagCommit { oid } }
    defaultBranchRef { name target { oid } }
    refs(refPrefix:"refs/heads/", first:1) { totalCount }
    pullRequests(first:1, states:OPEN) { totalCount }
  }
}"#;
// Le nom de la branche vient du premier relevé. Les contrôles et les comparaisons
// peuvent être inaccessibles sans empêcher de connaître la dernière publication.
const ATTENTE: &str = r#"query=query($compte: String!, $nom: String!, $branche: String!) {
  repository(owner:$compte, name:$nom) {
    defaultBranchRef { name target { oid } }
    pullRequests(first:100, states:OPEN, baseRefName:$branche, orderBy:{field:UPDATED_AT,direction:DESC}) {
      totalCount
      nodes {
        number title state createdAt headRefName headRefOid baseRefName isCrossRepository
        isDraft mergeable mergeStateStatus reviewDecision
        commits(last:1) { nodes { commit { oid statusCheckRollup { state } } } }
      }
    }
    refs(refPrefix:"refs/heads/", first:100) {
      totalCount
      nodes {
        name compare(headRef:$branche) { behindBy }
        target { oid ... on Commit { committedDate messageHeadline } }
      }
    }
  }
}"#;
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
    else if m.contains("http 403") || m.contains("http 404") { "Accès refusé. Vérifie ton compte GitHub et tes droits sur ce dépôt." }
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

fn a_publier(api: &mut impl FnMut(&[&str]) -> Reponse, chemin_depot: &str, base: &str, main: &str) -> Result<Vec<Value>, String> {
    if base == main { return Ok(vec![]); }
    let mut commits = HashMap::new();
    for page in 1..=10 {
        let chemin = format!("{chemin_depot}/compare/{base}...{main}?per_page=100&page={page}");
        let mut r = api(&[&chemin, "--jq", "{behind_by,total_commits,commits:[.commits[]|{sha,parents,commit:{message:.commit.message,committer:{date:.commit.committer.date}}}]}"])?;
        if r["behind_by"] != 0 { return Err("La version publiée n’est pas dans l’historique de la branche principale.".into()); }
        let total = r["total_commits"].as_u64().ok_or(INCOMPLET)?;
        if total > 1000 { return Err("Plus de 1 000 commits à comparer. Vérifie le dépôt sur GitHub.".into()); }
        let lot = r.get_mut("commits").and_then(Value::as_array_mut).ok_or(INCOMPLET)?;
        if lot.is_empty() { return Err(INCOMPLET.into()); }
        for c in lot.drain(..) { commits.insert(c["sha"].s().to_owned(), c); }
        if commits.len() as u64 == total { break; }
        if commits.len() as u64 > total || page == 10 { return Err(INCOMPLET.into()); }
    }
    // Comme git log --first-parent : une PR compte une fois, même si sa branche
    // contient plusieurs commits et des fusions intermédiaires de main.
    let mut liste = Vec::new();
    let mut sha = main.to_owned();
    while sha != base {
        let c = commits.remove(&sha).ok_or(INCOMPLET)?;
        if !c["commit"]["message"].is_string() { return Err(INCOMPLET.into()); }
        liste.push(changement(&c));
        sha = c["parents"][0]["sha"].s().to_owned();
    }
    Ok(liste)
}

// En lecture seule, ne déduire aucun succès de l'absence de contrôles.
fn etat_lu(p: &Value) -> (&'static str, &'static str) {
    let statut = p["mergeStateStatus"].s();
    if p["isDraft"] == true { return ("brouillon", "PR en brouillon."); }
    if statut == "DIRTY" || p["mergeable"] == "CONFLICTING" { return ("conflit", "Conflit de fusion."); }
    if statut == "BEHIND" { return ("retard", "La branche principale a avancé."); }
    let tete = &p["commits"]["nodes"][0]["commit"];
    if tete["oid"] != p["headRefOid"] { return ("attente", "Contrôles non vérifiés pour cette révision."); }
    match tete["statusCheckRollup"]["state"].s() {
        "FAILURE" | "ERROR" => ("echec", "Les contrôles ont échoué."),
        "SUCCESS" if statut == "CLEAN" && p["mergeable"] == "MERGEABLE" && p["isDraft"] == false
            && (p["reviewDecision"] == "APPROVED" || matches!(p.get("reviewDecision"), Some(Value::Null))) =>
            ("prete", "Contrôles réussis, fusion possible selon GitHub."),
        _ => ("attente", "PR ouverte, fusion à vérifier."),
    }
}

/// Une seule requête pour les PR et les branches, bornée à 100 de chaque.
/// Si une PR manque, on ne peut plus garantir qu'une branche est sans PR.
fn attentes_du_projet(d: &Value, branche: &str, liste: &mut Vec<Value>) -> bool {
    let complet = |cle: &str| d[cle]["nodes"].as_array().is_some_and(|l| d[cle]["totalCount"].as_u64() == Some(l.len() as u64));
    let mut suivies = HashSet::new();
    let mut fiable = complet("pullRequests");
    for p in d["pullRequests"]["nodes"].l() {
        if p["state"] != "OPEN" || p["baseRefName"] != branche || p["number"].as_u64().unwrap_or(0) == 0
            || !revision(p["headRefOid"].s()) || p["headRefName"].s().is_empty() {
            fiable = false;
            continue;
        }
        if p["isCrossRepository"] != true { suivies.insert(p["headRefName"].s()); }
        let (etat, raison) = etat_lu(p);
        liste.push(json!({"type":"pr", "numero":p["number"], "titre":p["title"], "branche":p["headRefName"],
            "sha":p["headRefOid"], "date":p["createdAt"], "etat":etat, "raison":raison}));
    }
    if !fiable { return false; }
    for b in d["refs"]["nodes"].l() {
        let nom = b["name"].s();
        if nom == branche || suivies.contains(nom) || b["compare"]["behindBy"] == 0 { continue; }
        let c = &b["target"];
        if nom.is_empty() || !revision(c["oid"].s()) || b["compare"]["behindBy"].as_u64().is_none() {
            fiable = false;
            continue;
        }
        liste.push(json!({"type":"branche", "titre":c["messageHeadline"], "branche":nom, "sha":c["oid"], "date":c["committedDate"]}));
    }
    fiable && complet("refs")
}

/// Lecture seule pour tout dépôt GitHub. Ne pas confondre l'absence de publication
/// avec un accès refusé ou une comparaison impossible sur la branche par défaut.
fn publication(api: &mut impl FnMut(&[&str]) -> Reponse, depot: &str) -> Reponse {
    let Some((compte, nom)) = depot.split_once('/') else { return Err("Dépôt GitHub invalide.".into()); };
    if !socle::motif!(r"^[A-Za-z0-9][A-Za-z0-9_-]{0,38}$").test(compte)
        || !socle::motif!(r"^[A-Za-z0-9_.-]{1,100}$").test(nom) || matches!(nom, "." | "..") {
        return Err("Dépôt GitHub invalide.".into());
    }
    let r = api(&["graphql", "-f", PUBLICATION, "-f", &format!("compte={compte}"), "-f", &format!("nom={nom}")])?;
    if r["errors"].vrai() { return Err(INCOMPLET.into()); }
    let d = &r["data"]["repository"];
    let publiee = d.get("latestRelease").ok_or(INCOMPLET)?;
    let version = publiee["tagName"].s();
    let base = publiee["tagCommit"]["oid"].s();
    let mut v = if publiee.is_null() { json!({"aucune":true}) } else {
        if version.is_empty() || !revision(base) { return Err(INCOMPLET.into()); }
        json!({"version":version,"sha":base})
    };
    let branche = &d["defaultBranchRef"];
    let tete = branche["target"]["oid"].s();
    let nom_branche = branche["name"].s();
    let mut changements = Vec::new();
    let travail = d["pullRequests"]["totalCount"] != 0 || !matches!(d["refs"]["totalCount"].as_u64(), Some(0 | 1));
    if !nom_branche.is_empty() { v["branche"] = nom_branche.into(); }
    if nom_branche.is_empty() || !revision(tete) {
        if travail || !publiee.is_null() { v["incomplet"] = true.into(); }
    } else {
        if travail {
            let detail = api(&["graphql", "-f", ATTENTE, "-f", &format!("compte={compte}"), "-f", &format!("nom={nom}"), "-f", &format!("branche={nom_branche}")]);
            if !detail.is_ok_and(|r| {
                let projet = &r["data"]["repository"];
                !r["errors"].vrai() && projet["defaultBranchRef"] == *branche && attentes_du_projet(projet, nom_branche, &mut changements)
            }) { v["incomplet"] = true.into(); }
        }
        if !publiee.is_null() && let Ok(liste) = a_publier(api, &format!("repos/{depot}"), base, tete) {
            let pr = liste.iter().filter(|x| x["type"] == "fusion").count();
            v["pr"] = pr.into();
            v["directs"] = (liste.len() - pr).into();
            changements.extend(liste);
        } else if !publiee.is_null() { v["incomplet"] = true.into(); }
    }
    v["changements"] = changements.into();
    Ok(v)
}

pub fn publication_github(depot: &str) -> Reponse { publication(&mut github, depot) }

fn suivi(api: &mut impl FnMut(&[&str]) -> Reponse) -> Reponse {
    let d = depot(api)?;
    let publication = &d["latestRelease"];
    let version = publication["tagName"].s().strip_prefix('v').filter(|v| socle::motif!(r"^\d+\.\d+\.\d+$").test(v));
    let base = publication["tagCommit"]["oid"].s();
    let publiee = version.filter(|_| revision(base)).ok_or("Dernière version publiée introuvable sur GitHub.")?;
    let main = d["ref"]["target"]["oid"].s();
    let mut changements = en_attente(&d)?;
    changements.extend(a_publier(api, DEPOT, base, main)?);
    Ok(json!({"publiee":publiee, "base":base, "publication":publication["description"].s(), "main":main, "ecriture":ecriture(&d), "changements":changements}))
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
        assert_eq!(v["base"], BASE);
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
        assert!(a_publier(&mut |_| Ok(json!({"behind_by":0,"total_commits":1,"commits":[{"sha":MAIN,"parents":[{"sha":"absent"}],"commit":{"message":"Autre"}}]})), DEPOT, BASE, MAIN).is_err());
        assert!(a_publier(&mut |_| panic!("comparaison inutile"), DEPOT, BASE, BASE).unwrap().is_empty());
    }

    #[test]
    fn versions_publication_du_projet_sur_sa_branche_par_defaut() {
        let r = json!({"data":{"repository":{
            "latestRelease":{"tagName":"edition-42","tagCommit":{"oid":BASE}},
            "refs":{"totalCount":1}, "pullRequests":{"totalCount":0},
            "defaultBranchRef":{"name":"stable","target":{"oid":TETE}}
        }}});
        let v = publication(&mut |args| {
            if args[0] == "graphql" {
                assert_eq!(args, ["graphql", "-f", PUBLICATION, "-f", "compte=Mon-Equipe", "-f", "nom=jeu.test"]);
                return Ok(r.clone());
            }
            assert_eq!(args[0],format!("repos/Mon-Equipe/jeu.test/compare/{BASE}...{TETE}?per_page=100&page=1"));
            assert_eq!(args[1], "--jq");
            Ok(json!({"behind_by":0,"total_commits":2,"commits":[
                {"sha":MAIN,"parents":[{"sha":BASE}],"commit":{"message":"Autre changement"}},
                {"sha":TETE,"parents":[{"sha":MAIN}],"commit":{"message":"Merge pull request #3 from Mon-Equipe/jeu"}}
            ]}))
        }, "Mon-Equipe/jeu.test").unwrap();
        assert_eq!(v, json!({"version":"edition-42","sha":BASE,"branche":"stable","pr":1,"directs":1,"changements":[
            {"type":"fusion","numero":3,"titre":"Merge pull request #3 from Mon-Equipe/jeu","branche":"jeu","sha":TETE,"date":null},
            {"type":"commit","sha":MAIN,"date":null,"titre":"Autre changement"}
        ]}));
        for comparaison in [Err("Indisponible".to_string()), Ok(json!({"behind_by":1})), Ok(json!({"behind_by":0,"total_commits":2000}))] {
            let v = publication(&mut |args| if args[0] == "graphql" { Ok(r.clone()) } else { comparaison.clone() }, "a/b").unwrap();
            assert_eq!(v,json!({"version":"edition-42","sha":BASE,"branche":"stable","changements":[],"incomplet":true}));
        }
        let mut a_jour = r;
        a_jour["data"]["repository"]["defaultBranchRef"]["target"]["oid"] = BASE.into();
        let v = publication(&mut |args| { assert_eq!(args[0],"graphql"); Ok(a_jour.clone()) }, "a/b").unwrap();
        assert_eq!(v,json!({"version":"edition-42","sha":BASE,"branche":"stable","pr":0,"directs":0,"changements":[]}));
    }

    #[test]
    fn versions_pr_et_branches_meme_sans_publication() {
        let mut r = donnees();
        let d = &mut r["data"]["repository"];
        d["latestRelease"] = Value::Null;
        d["defaultBranchRef"] = json!({"name":"stable","target":{"oid":MAIN}});
        d["pullRequests"]["nodes"][0]["baseRefName"] = "stable".into();
        let mut appels = 0;
        let v = publication(&mut |args| {
            appels += 1;
            assert_eq!(args[0],"graphql");
            if appels == 1 { assert_eq!(args[2],PUBLICATION); }
            else { assert_eq!(args,["graphql","-f",ATTENTE,"-f","compte=a","-f","nom=b","-f","branche=stable"]); }
            Ok(r.clone())
        },"a/b").unwrap();
        assert_eq!(appels,2);
        assert_eq!(v,json!({"aucune":true,"branche":"stable","changements":[
            {"type":"pr","numero":42,"titre":"Dictée","branche":"dictee","sha":TETE,"date":"2026-12-29T05:42:44Z","etat":"prete","raison":"Contrôles réussis, fusion possible selon GitHub."},
            {"type":"branche","titre":"Filtres","branche":"filtres","sha":TETE,"date":"2026-12-29T04:20:00Z"}
        ]}));
        let d = &mut r["data"]["repository"];
        d["latestRelease"] = json!({"tagName":"v1","tagCommit":{"oid":MAIN}});
        d["pullRequests"]["totalCount"] = 101.into();
        let v = publication(&mut |_| Ok(r.clone()),"a/b").unwrap();
        assert_eq!(v["incomplet"],true);
        assert_eq!(v["changements"].l().len(),1); // aucune branche marquée à tort sans PR
        assert_eq!(v["changements"][0]["numero"],42);
        let v = publication(&mut |args| if args[2] == PUBLICATION { Ok(r.clone()) } else { Err("Contrôles inaccessibles".into()) },"a/b").unwrap();
        assert_eq!(v,json!({"version":"v1","sha":MAIN,"branche":"stable","pr":0,"directs":0,"changements":[],"incomplet":true}));
    }

    #[test]
    fn versions_pr_lue_sans_supposer_les_controles() {
        for (chemin, valeur, attendu) in [
            ("isDraft",json!(true),"brouillon"), ("mergeable",json!("CONFLICTING"),"conflit"),
            ("mergeStateStatus",json!("BEHIND"),"retard"), ("reviewDecision",json!("CHANGES_REQUESTED"),"attente"),
            ("commits/nodes/0/commit/oid",json!(MAIN),"attente"), ("commits/nodes/0/commit/statusCheckRollup",Value::Null,"attente"),
            ("commits/nodes/0/commit/statusCheckRollup/state",json!("FAILURE"),"echec"),
        ] {
            let mut r = donnees();
            let p = &mut r["data"]["repository"]["pullRequests"]["nodes"][0];
            *p.pointer_mut(&format!("/{chemin}")).unwrap() = valeur;
            assert_eq!(etat_lu(p).0,attendu,"{chemin}");
        }
    }

    #[test]
    fn versions_publication_absente_inaccessible_ou_depot_invalide() {
        for depot in ["", "a", "a/", "/b", "a/b/c", "a/..", "../jeu", "a/b?c", "a/b\n", "a/b#test", "--header/x"] {
            assert!(publication(&mut |_| panic!("aucun accès GitHub"), depot).is_err(),"{depot:?}");
        }
        let aucune = json!({"data":{"repository":{"latestRelease":null,"refs":{"totalCount":0},"pullRequests":{"totalCount":0}}}});
        assert_eq!(publication(&mut |_| Ok(aucune.clone()), "a/b").unwrap(),json!({"aucune":true,"changements":[]}));
        let mut erreur = aucune;
        erreur["errors"] = json!([{"message":"refus"}]);
        for r in [erreur, json!({"data":{"repository":null}}), json!({"data":{"repository":{"latestRelease":{"tagName":"v3"}}}})] {
            assert!(publication(&mut |_| Ok(r.clone()), "a/b").is_err());
        }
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
        let autre = publication_github("CharlesRizzon/open-space").unwrap();
        assert_eq!(autre["version"], format!("v{}", v["publiee"].s()));
        assert!(autre["changements"].is_array() && autre["pr"].is_number());
        assert_eq!(autre["pr"], v["changements"].l().iter().filter(|x| x["type"] == "fusion").count());
        println!("Version publiée {}, {} changements suivis.", v["publiee"].s(), v["changements"].l().len());
    }
}
