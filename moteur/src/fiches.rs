//! Ce que la page demande à propos d'une conversation : sa fiche, ses changements, son fil, ses images. Les journaux sont relus sans retenir le moteur.
use crate::lieux::{net, racine};
use crate::moteur::*;
use crate::reglages::*;
use fiche::bilan::{self, Essai, Tour};
use fiche::medias::{self, Source};
use fiche::{lire, relance};
use machine::repondre;
use serde_json::{Value, json};

use socle::js::Lire;
use socle::questions::questions;
use socle::{antigravity, motif};
use std::collections::HashMap;
use std::os::windows::process::CommandExt;
use std::path::Path;
use std::sync::{LazyLock, Mutex, mpsc};

/// Les journaux d'une conversation et de ses sous-agents, même finis : ce qu'ils ont fabriqué compte pour elle.
struct Sources { journaux: Vec<Source>, dossiers: Vec<String>, equipe: String, n: String, cwd: String }
impl Sources { fn moi(&self) -> Option<&Source> { self.journaux.iter().find(|j| j.fichier.contains(&self.n)).or(self.journaux.first()) } }
impl Moteur {
    fn sources(&mut self, id: &str) -> Option<Sources> {
        let m = motif!(r"^(claude|codex|antigravity):([\w-]+)$").trouve(id)?;
        let (equipe, n) = (m.t(1), m.t(2));
        let (mut journaux, mut dossiers, mut cwd) = (vec![], vec![], String::new());
        match equipe {
            "antigravity" => {
                let c = antigravity::conversations().ok()?.into_iter().find(|c| c.id == n)?;
                journaux.push(Source { fichier: c.journal, agy: true, cwd: c.cwd.clone(), ..Default::default() });
                (dossiers, cwd) = (vec![chaine(&antigravity::fabriques(n))], c.cwd);
            }
            "claude" => {
                let f = match self.journal_claude(n) { Some(f) => f, None => { let chef = self.dernier.agents.iter().find(|a| a.id == id)?.chef.clone()?; self.journal_claude(chef.strip_prefix("claude:")?)? } }; // un sous-agent montre ce qu'a fait son équipe
                let sous = fichiers_sous(&Path::new(&f[..f.len() - 6]).join("subagents"));
                journaux.extend([f].into_iter().chain(sous.iter().map(|p| chaine(p)).filter(|p| motif!(r"agent-\w+\.jsonl$").test(p))).map(|fichier| Source { fichier, ..Default::default() }));
            }
            _ => {
                let b = self.ouvrir_codex().ok()??; // le relevé ne l'ouvre pas quand Codex est fermé
                let mut q = b.prepare_cached("SELECT id, rollout_path FROM threads WHERE id = ? OR source LIKE '%subagent%' AND instr(source, ?) > 0").ok()?;
                let l: Vec<(String, String)> = q.query_map([n, &format!("\"parent_thread_id\":\"{n}\"")], |l| Ok((l.get(0)?, l.get(1)?))).ok()?.flatten().collect();
                for (i, j) in l { journaux.push(Source { fichier: j, codex: true, ..Default::default() }); dossiers.push(chaine(&CODEX.join("generated_images").join(i))); }
                drop(q);
                if let Some([c]) = self.fil_codex(n, ["cwd"]) { cwd = c; }
            }
        }
        Some(Sources { journaux, dossiers, equipe: equipe.into(), n: n.into(), cwd })
    }
    pub fn relancer_essai(&mut self, id: &str, cle: &str) -> bool {
        let Some((tours, _)) = self.sources(id).and_then(|s| tours_de(id, &s)) else { return false };
        relance::relancer(id, cle, bilan::essais_du_groupe(&tours, cle))
    }
}
fn sources(id: &str) -> Option<Sources> { moteur().sources(id) }

/// Son dernier tour et celui de ses sous-agents, relus dans leurs journaux ; les essais relancés d'ici comptent avec.
fn tours_de(id: &str, s: &Sources) -> Option<(Vec<Tour>, Vec<String>)> {
    let moi = s.moi()?;
    let mut r = bilan::lire_tour(&moi.fichier, &s.equipe, false, &moi.cwd)?;
    let autres = match s.equipe.as_str() {
        "antigravity" => vec![],
        "claude" => bilan::equipe_claude(&moi.fichier, r.debut),
        _ => s.journaux.iter().filter(|j| *j != moi).take(40).filter_map(|j| bilan::lire_tour(&j.fichier, "codex", false, "")).filter(|x| x.t >= r.debut).map(|x| bilan::depuis(x, r.debut)).collect(),
    };
    let mut dossiers: Vec<String> = vec![]; // le chemin s'affiche à partir du projet
    for d in std::iter::once(net(&s.cwd)).chain(r.fichiers.iter().map(|f| f.cwd.clone())) { if !d.is_empty() && !dossiers.contains(&d) { dossiers.push(d); } }
    r.essais.extend(relance::relances(id).into_iter().filter(|e: &Essai| e.t >= r.debut));
    let racines = dossiers.into_iter().flat_map(|d| { let r = racine(&d); [Some(d), r] }).flatten().collect();
    Some((std::iter::once(r).chain(autres).collect(), racines))
}
static BILANS: Mutex<Option<HashMap<String, (String, Value)>>> = Mutex::new(None); // relu seulement quand un journal a grandi

// Les lignes repliées du bureau n'ouvrent pas la fiche. Une seule file lit les
// bilans hors du verrou du moteur, une fois par fin de tour ou nouvel essai.
type Cle = (String, i64, i64);
#[derive(Default)]
struct Controle { bloque: bool, resume: String, fichiers: i64, verifie: bool, debut: i64 }
impl Controle {
    fn estimer(&self, q: &mut Value) {
        // Un bilan plus récent appartient déjà à une autre demande.
        let courant = self.debut <= q["t"].n();
        let fichiers = if courant { self.fichiers } else { 0 };
        let verifie = courant && self.verifie && !self.bloque;
        let etapes = q["etapesFaites"].n();
        // Chaque indice est plafonné. Répéter une commande ou retoucher le même fichier ne paie pas plus.
        let ampleur = (etapes / 3).clamp(0, 2) + (fichiers / 3).clamp(0, 2);
        q["prime"] = (if ampleur >= 2 && verifie { 3 } else if ampleur > 0 { 2 } else { 1 }).into();
        q["fichiersQuete"] = fichiers.into();
        q["controlesQuete"] = verifie.into();
    }
}
fn controle(b: &Value) -> Controle {
    let essais = b["essais"].l();
    let mut mots = vec![];
    if essais.iter().any(|e| e["etat"] == "echoue") { mots.push("Échec"); }
    if b["nonLance"].vrai() { mots.push("Aucun test repéré"); }
    if essais.iter().any(|e| e["avant"].vrai()) { mots.push("À relancer"); }
    if essais.iter().any(|e| e["etat"] == "inconnu") { mots.push("Résultat inconnu"); }
    if mots.is_empty() && !essais.is_empty() { mots.push("Contrôles réussis"); }
    if !b["reste"].l().is_empty() { mots.push("À essayer"); }
    // Un simple « merci » peut afficher le bilan précédent dans la fiche. Il ne rapporte aucun bonus.
    let actuel = !b["ancien"].vrai();
    let fichiers = if actuel { b["total"].n().max(0) } else { 0 };
    let verifie = actuel && !essais.is_empty() && essais.iter().all(|e| e["etat"] == "reussi" && !e["avant"].vrai());
    Controle { bloque: !b["bloque"].l().is_empty(), resume: mots.join(" · "), fichiers, verifie, debut: b["tour"].n() }
}
static CONTROLES: LazyLock<Mutex<HashMap<Cle, Option<Controle>>>> = LazyLock::new(Default::default);
static A_LIRE: LazyLock<mpsc::Sender<Cle>> = LazyLock::new(|| {
    let (envoi, lecture) = mpsc::channel::<Cle>();
    std::thread::spawn(move || {
        for cle in lecture {
            let b = bilan_de(&cle.0);
            if let Some(resultat) = crate::suivi::tenir(&CONTROLES).get_mut(&cle) {
                *resultat = Some(controle(&b));
            }
        }
    });
    envoi
});
pub fn signaler_blocages(taches: &mut [Value]) {
    let mut controles = crate::suivi::tenir(&CONTROLES);
    let mut presents = std::collections::HashSet::new();
    for q in taches {
        if q["type"] != "fini" || q["enCours"].vrai() { continue; }
        let id = q["id"].texte();
        let dernier = relance::derniere(&id);
        let cle = (id, q["t"].n(), dernier);
        presents.insert(cle.clone());
        let bloque = controles.entry(cle.clone()).or_insert_with(|| {
            let _ = A_LIRE.send(cle);
            None
        });
        if let Some(c) = bloque.as_ref() {
            if !c.resume.is_empty() { q["controles"] = c.resume.as_str().into(); }
            c.estimer(q);
        } else { q["estimationEnCours"] = true.into(); }
        if matches!(q["equipe"].s(), "claude" | "codex") && bloque.as_ref().map(|c| c.bloque).unwrap_or_else(|| !bilan::verifications_bloquees(q["texte"].s()).is_empty()) {
            q["type"] = "question".into();
            q["verification"] = true.into();
            if let Some(m) = q.as_object_mut() { m.shift_remove("attente"); } // elle est « À traiter », pas « En attente »
        }
    }
    controles.retain(|c, _| presents.contains(c));
}

/// Si l'utilisateur valide dès l'ouverture, la file n'a pas toujours fini de lire son bilan.
/// Lire hors verrou, puis s'assurer que le résultat affiché est toujours le même.
pub fn completer_estimation(id: &str, t: i64) {
    let attendu = |q: &Value| q["id"] == id && q["t"].n() == t && q["estimationEnCours"].vrai() && crate::suivi::rendu(q);
    if !moteur().dernier.taches.iter().any(attendu) { return; }
    let c = controle(&bilan_de(id));
    if let Some(q) = moteur().dernier.taches.iter_mut().find(|q| attendu(q)) {
        if c.bloque { q["verification"] = true.into(); }
        c.estimer(q);
        if let Some(m) = q.as_object_mut() { m.shift_remove("estimationEnCours"); }
    }
}

pub fn bilan_de(id: &str) -> Value {
    let Some(s) = sources(id).filter(|s| !s.journaux.is_empty()) else { return Value::Null };
    let relances = relance::relances(id);
    let taille = format!("{:?} {} {:?}", s.journaux.iter().map(|j| std::fs::metadata(socle::journal::reel(&j.fichier)).map_or(0, |m| m.len())).collect::<Vec<_>>(), relances.len(), relances.last().map(|e| e.t));
    let connu = crate::suivi::tenir(&BILANS).as_ref().and_then(|m| m.get(id)).filter(|v| v.0 == taille).map(|v| v.1.clone());
    let mut b = connu.unwrap_or_else(|| {
        let b = tours_de(id, &s).map_or(Value::Null, |(tours, racines)| bilan::composer(&tours, &racines, relance::relancable));
        let mut g = crate::suivi::tenir(&BILANS);
        let m = g.get_or_insert_default();
        if m.len() > 100 { m.clear(); }
        m.insert(id.into(), (taille, b.clone()));
        b
    });
    if b.is_object() { b["relance"] = relance::en_cours().map_or(Value::Null, |e| if e.id == id { e.cle } else { "ailleurs".into() }.into()); } // l'essai qui tourne en ce moment
    b
}
pub fn changements_de(id: &str) -> Value { sources(id).and_then(|s| tours_de(id, &s)).map_or(Value::Null, |(tours, racines)| bilan::changements(&tours, &racines)) }
/// Les boutons que l'app a dessinés sous sa réponse : son journal ne les a pas.
fn ajouter_boutons(id: &str, r: &mut Value) {
    if !r["questions"].is_null() { return; }
    let l = moteur().dernier.agents.iter().find(|a| a.id == id && a.carte.is_some()).and_then(|a| a.choix.as_ref()).map_or(vec![], questions);
    if !l.is_empty() { r["questions"] = l.into(); }
}
static FILS: Mutex<Option<HashMap<String, (u64, Value)>>> = Mutex::new(None); // relu seulement quand le journal a grandi
/// Le fil de la conversation, et ce que l'agent est en train d'écrire s'il travaille ici. id : le vrai, quand Codex vient de choisir le sien.
/// ecoute : on peut lui écrire tout de suite. repondre : sinon, comment lui répondre (`mode_reponse`). garde : ton message, qui partira quand il aura fini. vif : son message en cours, pas encore dans le journal. attente : le tien, qu'il n'a pas encore lu.
pub fn fil_de(id: &str) -> Value {
    let id = &repondre::vrai_id(id);
    let (vif, gestes) = (repondre::flux(id), repondre::gestes(id)); // avant le journal : ce qui finit entre les deux y sera
    let lu = sources(id).and_then(|s| {
        let f = &s.moi()?.fichier;
        let taille = std::fs::metadata(socle::journal::reel(f)).ok()?.len();
        let connu = crate::suivi::tenir(&FILS).as_ref().and_then(|m| m.get(f)).filter(|v| v.0 == taille).map(|v| v.1.clone());
        connu.or_else(|| {
            let mut r = crate::fil::lire(f, &s.equipe)?;
            let q = lire::questions_posees(f, &s.equipe);
            if !q.is_empty() { r["questions"] = q.into(); }
            let mut g = crate::suivi::tenir(&FILS);
            let m = g.get_or_insert_default();
            if m.len() > 20 { m.clear(); }
            m.insert(f.clone(), (taille, r.clone()));
            Some(r)
        })
    });
    let attente = moteur().s().depart(id).and_then(|l| { let l = crate::suivi::tenir(l); if matches!(l.etat.as_str(), "cours" | "file") { l.texte.clone() } else { None } });
    if lu.is_none() && vif.is_none() && attente.is_none() { return Value::Null; }
    let mut r = lu.unwrap_or_else(|| json!({ "entrees": [], "avant": false }));
    crate::fil::completer(&mut r, &gestes);
    let mut m = moteur();
    let v = &m.s().v;
    if v["criteres"][id].is_string() { r["critere"] = v["criteres"][id].clone(); }
    if v["validations"][id].is_i64() { r["validation"] = v["validations"][id].clone(); }
    drop(m);
    let dernier = |k: &str| r["entrees"].l().iter().rev().filter(|e| e["k"] == k).take(3).map(|e| e["texte"].texte()).collect::<Vec<_>>();
    let ecrit = vif.as_deref().map(socle::js::net).filter(|v| !v.is_empty() && !dernier("dit").iter().any(|d| d == v)).unwrap_or("").to_string();
    let attente = attente.filter(|a| dernier("moi").first().is_none_or(|d| d != socle::js::net(a)));
    (r["id"], r["ici"], r["ecoute"], r["vif"]) = (id.as_str().into(), vif.is_some().into(), repondre::ecoute(id).into(), ecrit.into());
    if let Some(mode) = repondre::mode(id) { r["mode"] = mode.into(); }
    if let Some(a) = attente { r["attente"] = a.into(); }
    if vif.is_none() {
        let mut m = moteur();
        if let Some(mode) = m.mode_du_fil(id) { r["repondre"] = mode.into(); }
        let garde = &m.s().v["messages"][id];
        if garde.vrai() && !garde["rate"].vrai() { r["garde"] = garde["texte"].clone(); }
    }
    if let Some(a) = repondre::accord_de(id, true) { r["accord"] = a; }
    if vif.is_none() { ajouter_boutons(id, &mut r); } else if let Some(o) = r.as_object_mut() { o.remove("questions"); } // ici, ses questions passent par un accord
    r
}
pub fn medias_de(id: &str) -> Value { sources(id).map_or_else(|| json!({ "medias": [], "total": 0 }), |s| medias::medias(&s.journaux, &s.dossiers)) }
/// L'Explorateur s'ouvre sur le fichier, sans le lancer.
pub fn montrer_media(cle: &str) -> bool {
    let f = medias::chemin_de(cle);
    !f.is_empty() && !f.contains('"') && Path::new(&f).exists() && std::process::Command::new("explorer.exe").raw_arg(format!("/select,\"{f}\"")).spawn().is_ok()
}
/// Une fiche de mémoire s'ouvre dans le logiciel choisi pour ses fichiers. Toujours un « .md » déjà lu, jamais un chemin venu de la page.
pub fn ouvrir_fiche(id: &str) -> bool {
    let f = archives::memoire::chemin_de(id).unwrap_or_default();
    f.to_lowercase().ends_with(".md") && !f.contains('"') && Path::new(&f).is_file() && std::process::Command::new("explorer.exe").raw_arg(format!("\"{f}\"")).spawn().is_ok()
}

#[cfg(test)]
mod essais {
    use super::*;
    #[test]
    fn primes_limitees_au_travail_du_rendu() {
        let prime = |etapes: i64, bilan: Value| {
            let mut q = json!({"t": 200, "etapesFaites": etapes});
            controle(&bilan).estimer(&mut q);
            q["prime"].n()
        };
        let ok = json!({"etat":"reussi", "n":99});
        assert_eq!(prime(0, Value::Null), 1);
        assert_eq!(prime(1, json!({"total":2, "essais":[ok]})), 1);
        assert_eq!(prime(3, Value::Null), 2);
        assert_eq!(prime(0, json!({"total":3})), 2);
        assert_eq!(prime(3, json!({"total":3, "essais":[ok]})), 3);
        assert_eq!(prime(6, json!({"essais":[ok]})), 3);
        assert_eq!(prime(0, json!({"total":6, "essais":[ok]})), 3);
        for autre in [json!({"avant":true,"etat":"reussi"}),json!({"etat":"echoue"}),json!({"etat":"inconnu"})] {
            assert_eq!(prime(9, json!({"total":14, "essais":[ok,autre]})), 2);
        }
        assert_eq!(prime(1, json!({"total":8, "ancien":true, "essais":[ok]})), 1);
        assert_eq!(prime(1, json!({"total":8, "tour":201, "essais":[ok]})), 1);
        assert_eq!(prime(9, json!({"bloque":["test"], "essais":[ok]})), 2);
    }
    #[test]
    fn une_verification_bloquee_n_est_plus_en_attente() {
        let tache = |texte: &str| json!({ "id": "claude:essai-bloque-en-attente", "equipe": "claude", "type": "fini", "t": 1, "texte": texte, "attente": "J'attends ton accord." });
        let mut l = [tache("Tests non exécutés"), json!({ "id": "claude:essai-libre-en-attente", "equipe": "claude", "type": "fini", "t": 1, "texte": "Tout passe.", "attente": "J'attends ton accord." })];
        signaler_blocages(&mut l);
        assert_eq!((&l[0]["type"], &l[0]["verification"], l[0].get("attente")), (&json!("question"), &json!(true), None));
        assert_eq!((&l[1]["type"], &l[1]["attente"]), (&json!("fini"), &json!("J'attends ton accord.")));
    }
}
