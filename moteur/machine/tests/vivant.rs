//! Départs et réponses avec un faux Codex (faux.mjs, lancé par Node), dans un dossier jetable. Ni Claude ni Codex ne sont lancés.
//! Chaque essai se relance lui-même comme « moteur » : le faux agent est choisi par une variable lue au départ, et on peut ainsi regarder ce qui survit au moteur.
use machine::depart::{self, Lien};
use machine::mesure::en_vie;
use machine::{quota, repondre};
use repondre::{Envoi, accord_de, choisir, envoyer, trancher};
use serde_json::{Value, json};
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::time::{Duration, Instant};

const FAUX: &str = concat!(env!("CARGO_MANIFEST_DIR"), "\\tests\\faux.mjs");
fn jusque<T>(quoi: &str, mut f: impl FnMut() -> Option<T>) -> T {
    let t = Instant::now();
    loop {
        if let Some(r) = f() { return r; }
        assert!(t.elapsed() < Duration::from_secs(20), "rien après 20 s : {quoi}");
        std::thread::sleep(Duration::from_millis(30));
    }
}
/// Un programme qui vient de mourir tient encore son dossier un instant.
fn effacer(d: PathBuf) { jusque("dossier effacé", || (std::fs::remove_dir_all(&d).is_ok() || !d.exists()).then_some(())); }
fn recus(d: &Path) -> Vec<Value> { std::fs::read_to_string(d.join("recu.jsonl")).unwrap_or_default().lines().filter_map(|l| serde_json::from_str(l).ok()).collect() }
fn pid(v: &Value, c: &str) -> u32 { v[c].as_u64().unwrap() as u32 }
/// Lance l'essai `nom` dans un moteur à part, attend la fin de ses sorties, et rend son dossier.
fn moteur(nom: &str) -> PathBuf {
    let d = std::env::temp_dir().join(format!("open-space-{nom}-{}", std::process::id()));
    std::fs::create_dir_all(d.join("Clients\\Acmé")).unwrap();
    let t = Instant::now();
    let s = Command::new(std::env::current_exe().unwrap()).args(["--exact", nom, "--ignored", "--nocapture"]).envs([("BUREAU_FAUX_AGENT", FAUX), ("CLAUDECODE", "1"), ("PORT", "1")]).env("CLAUDE_CONFIG_DIR", d.join("claude")).env("ESSAI", &d).stdin(Stdio::null()).stdout(Stdio::piped()).stderr(Stdio::piped()).output().unwrap();
    let dit = String::from_utf8_lossy(&s.stdout).into_owned() + &String::from_utf8_lossy(&s.stderr);
    assert!(dit.contains("JUSQU'AU BOUT"), "{dit}");
    assert!(t.elapsed() < Duration::from_secs(60));
    d
}
fn chez() -> PathBuf { std::env::var_os("ESSAI").unwrap().into() }
fn partir(d: &Path, texte: &str) -> (String, Lien) {
    let (id, dossier) = (repondre::id_neuf(), d.join("Clients\\Acmé"));
    let e = Envoi { neuf: true, id: &id, nom: "Range \"les sons\" \\", projet: "Acmé", dossier: dossier.to_str().unwrap(), texte, mode: "workspace-write", ..Envoi::default() };
    let l = envoyer(&e, "node", &d.join("donnees")).unwrap();
    (id, l)
}
fn dire(d: &Path, texte: &str) -> Option<Lien> {
    let dossier = d.join("Clients\\Acmé");
    envoyer(&Envoi { id: "codex:x1", nom: "n", projet: "p", dossier: dossier.to_str().unwrap(), texte, mode: "read-only", ..Envoi::default() }, "node", &d.join("donnees"))
}
fn fini(l: &Lien) -> Value { jusque("fin", || (!repondre::en_vie(l)).then(|| l.lock().unwrap().json())) }

#[test]
fn lancer_suivre_et_ecrire_en_plein_travail() { effacer(moteur("moteur_lance")); }
#[test]
#[ignore = "lancé par l'essai précédent"]
fn moteur_lance() {
    let d = chez();
    static ANNONCES: std::sync::Mutex<Vec<usize>> = std::sync::Mutex::new(Vec::new());
    repondre::suivre_effectif(|n| {
        if n == 1 { assert!(recus(&chez()).is_empty(), "la fenêtre doit être prévenue avant le premier échange"); }
        ANNONCES.lock().unwrap().push(n);
    });
    let (provisoire, l) = partir(&d, "long\n& \"tout\"");
    assert_eq!(*ANNONCES.lock().unwrap(), [1], "le départ est annoncé sans attendre le relevé suivant");
    assert!(repondre::flux(&provisoire).is_some() && repondre::combien() == 1);
    assert!(!repondre::ecrire(&provisoire, "trop tôt"), "il n'a pas encore lu le premier");
    // Codex choisit son numéro, et reçoit la suite dans le même tour
    let id = "codex:01234567-89ab-cdef-0123-456789abcdef";
    jusque("il écrit", || (repondre::flux(id).as_deref() == Some("Je com")).then_some(()));
    let vu = l.lock().unwrap().clone();
    assert_eq!((repondre::vrai_id(&provisoire).as_str(), vu.id.as_str(), depart::lien_de(&vu).as_str()), (id, id, "codex://threads/01234567-89ab-cdef-0123-456789abcdef"));
    let g = repondre::gestes(id);
    assert!(g.len() == 1 && g[0]["command"] == "npm test" && g[0]["t"].as_i64() > Some(0), "sa commande se voit dès son départ, pas celle d'un sous-agent : {g:?}");
    assert_eq!(repondre::plan(id), Some(json!([{ "step": "Lire", "status": "inProgress" }])), "ses étapes, pas celles d'un sous-agent");
    jusque("il écoute", || repondre::ecoute(id).then_some(()));
    assert!(repondre::ecrire(id, "et ça"));
    jusque("commande finie", || (repondre::flux(id).is_some() && repondre::gestes(id).is_empty()).then_some(()));
    std::fs::write(d.join("vu"), "").unwrap();
    let v = fini(&l);
    assert_eq!((v["etat"].as_str(), v.get("echec")), (Some("fini"), None));
    assert!(repondre::flux(id).is_none() && !repondre::ecrire(id, "trop tard") && repondre::combien() == 0);
    assert_eq!(*ANNONCES.lock().unwrap(), [1, 0], "le changement de nom ne coupe pas la protection");
    let l = recus(&d);
    assert_eq!(l.iter().filter_map(|x| x["methode"].as_str()).collect::<Vec<_>>(), ["initialize", "initialized", "thread/start", "turn/start", "turn/steer"]);
    assert_eq!((&l[3]["params"]["input"][0]["text"], l[0]["cwd"].as_str(), &l[0]["bureau"]), (&json!("long\n& \"tout\""), d.join("Clients\\Acmé").to_str(), &json!([])));
    let (droits, consigne) = sans_consigne(&l[2]["params"]);
    assert!(consigne.contains("update_plan"), "il sait que sa liste est montrée");
    assert_eq!((&droits, &l[4]["params"]["expectedTurnId"]), (&json!({ "cwd": d.join("Clients\\Acmé"), "sandbox": "workspace-write", "approvalPolicy": "on-request", "approvalsReviewer": "user" }), &json!("t1")));
    println!("JUSQU'AU BOUT");
}
fn sans_consigne(v: &Value) -> (Value, String) { let mut v = v.clone(); let c = v.as_object_mut().unwrap().remove("developerInstructions"); (v, c.map_or(String::new(), |c| c.as_str().unwrap().into())) }
#[test]
fn arrete_avec_tout_ce_qu_il_a_lance_ou_en_panne_il_dit_pourquoi() { effacer(moteur("moteur_arrete")); }
#[test]
#[ignore = "lancé par l'essai précédent"]
fn moteur_arrete() {
    let d = chez();
    let (_, l) = partir(&d, "sans fin");
    let r = jusque("reçu", || recus(&d).into_iter().find(|x| x["fils"] != 0));
    assert!(depart::arreter(&l) && !depart::arreter(&l));
    jusque("lui et son fils", || (!en_vie(pid(&r, "pid")) && !en_vie(pid(&r, "fils"))).then_some(()));
    let v = fini(&l);
    assert_eq!((v["etat"].as_str(), v.get("echec")), (Some("arrete"), None));
    let v = fini(&partir(&d, "panne").1);
    assert_eq!((v["etat"].as_str(), v["echec"].as_str()), (Some("fini"), Some("L'agent n'a pas démarré : Error: quota épuisé")));
    println!("JUSQU'AU BOUT");
}

/// Rien d'autre ne lui est demandé : ses conversations s'ouvrent dans son app.
#[test]
fn le_quota_de_claude_se_demande_a_son_programme() {
    let (ok, recu) = std::sync::mpsc::channel();
    let mut c = Command::new("node");
    c.args([FAUX, "claude"]).env("CLAUDE_CONFIG_DIR", std::env::temp_dir().join("claude"));
    quota::interroger(c, move |q| ok.send(q).unwrap());
    assert_eq!(recu.recv().unwrap()["f"], json!([{ "nom": "", "minutes": 300, "reste": 88, "fin": 1893456000000i64 }]));
}

#[test]
fn repondre_a_codex_en_direct_ou_par_sa_file() { effacer(moteur("moteur_codex")); }
#[test]
#[ignore = "lancé par l'essai précédent"]
fn moteur_codex() {
    let d = chez();
    std::fs::write(d.join("tenue"), "").unwrap();
    let l = dire(&d, "La B").unwrap();
    assert!(dire(&d, "encore").is_none(), "une seule à la fois");
    let v = fini(&l);
    assert_eq!((v["etat"].as_str(), v.get("texte"), v.get("echec")), (Some("file"), None, None));
    let methodes = |l: &[Value]| l.iter().filter_map(|x| x["methode"].as_str().map(String::from)).collect::<Vec<_>>();
    let l = recus(&d);
    assert_eq!(methodes(&l), ["initialize", "initialized", "thread/resume", "thread/queue/add"]);
    assert_eq!((&l[3]["params"]["input"], &l[3]["params"]["threadId"]), (&json!([{ "type": "text", "text": "La B", "text_elements": [] }]), &json!("x1")));
    std::fs::remove_file(d.join("tenue")).unwrap();
    std::fs::remove_file(d.join("recu.jsonl")).unwrap();
    let l = dire(&d, "oui").unwrap();
    let a = jusque("accord", || accord_de("codex:x1", false));
    assert!(!trancher("codex:x1", &json!(a["cle"].as_i64().unwrap() + 1), true), "une autre demande que celle vue");
    assert_eq!((&a["titre"], a.get("detail")), (&json!("Ton accord pour lancer : npm test"), None));
    jusque("lue", || l.lock().unwrap().texte.is_none().then_some(()));
    assert!(trancher("codex:x1", &a["cle"], true) && !trancher("codex:x1", &a["cle"], true), "une seule fois");
    assert_eq!(fini(&l)["etat"], "fini");
    let l = recus(&d);
    assert_eq!(methodes(&l), ["initialize", "initialized", "thread/resume", "turn/start"]);
    assert_eq!(sans_consigne(&l[2]["params"]).0, json!({ "threadId": "x1", "sandbox": "read-only", "approvalPolicy": "on-request", "approvalsReviewer": "user", "excludeTurns": true }));
    assert_eq!((&l[4]["id"], &l[4]["erreur"]["code"], &l[5]["resultat"]), (&json!(88), &json!(-32601), &json!({ "decision": "accept" })));
    let l = dire(&d, "non").unwrap();
    assert!(trancher("codex:x1", &jusque("accord", || accord_de("codex:x1", false))["cle"], false));
    fini(&l);
    assert_eq!(recus(&d).last().unwrap()["resultat"], json!({ "decision": "decline" }));
    // ses cartes de choix : rien ne part sans une réponse à chaque question, et « Accepter » n'y répond pas
    std::fs::remove_file(d.join("recu.jsonl")).unwrap();
    let l = dire(&d, "choix").unwrap();
    let a = jusque("choix", || accord_de("codex:x1", false));
    assert_eq!((&a["titre"], &a["entier"], &a["questions"][0]["id"], &a["questions"][0]["choix"][0]), (&json!("Quelle couleur ? (et une autre question)"), &json!(false), &json!("c"), &json!({ "nom": "Rouge", "detail": "vif" })));
    let bon = json!([{ "choix": ["Rouge"], "texte": "mais foncé" }, { "choix": ["Kiwi"], "texte": "" }]);
    assert!(!trancher("codex:x1", &a["cle"], true) && !trancher("codex:x1", &a["cle"], false));
    assert!(!choisir("codex:x1", &json!(1), &bon) && !choisir("codex:x1", &a["cle"], &json!([bon[0]])) && !choisir("codex:x1", &a["cle"], &json!([{ "choix": ["Vert"] }, bon[1]])));
    assert!(choisir("codex:x1", &a["cle"], &bon) && !choisir("codex:x1", &a["cle"], &bon), "une seule fois");
    fini(&l);
    let r = recus(&d);
    let rendu = |n: i64| r.iter().find(|x| x["id"] == n && x["methode"].is_null()).unwrap();
    assert_eq!((&rendu(89)["erreur"]["code"], &rendu(90)["resultat"]), (&json!(-32601), &json!({ "answers": { "c": { "answers": ["Rouge", "mais foncé"] }, "f": { "answers": ["Kiwi"] } } })), "un secret ne se tape pas ici");
    // un outil MCP : oui ou non passe par toi, un formulaire ou un lien est refusé
    for oui in [true, false] {
        std::fs::remove_file(d.join("recu.jsonl")).unwrap();
        let l = dire(&d, "mcp").unwrap();
        let a = jusque("outil MCP", || accord_de("codex:x1", true));
        assert_eq!((&a["titre"], &a["entier"]), (&json!("Ton accord pour utiliser effacer (essai)"), &json!(false)));
        assert!(a["detail"].as_str().unwrap().contains("\"nom\": \"a\""), "{a}");
        assert!(trancher("codex:x1", &a["cle"], oui));
        fini(&l);
        let r = recus(&d);
        let rendu = |n: i64| r.iter().find(|x| x["id"] == n && x["methode"].is_null()).unwrap()["resultat"].clone();
        let non = json!({ "action": "decline", "content": null, "_meta": null });
        assert_eq!((rendu(86), rendu(87), rendu(90)), (non.clone(), non.clone(), if oui { json!({ "action": "accept", "content": {}, "_meta": null }) } else { non }));
    }
    for (texte, echec) in [("panne", "Ta réponse n'est pas partie : Error: quota épuisé"), ("limite", "Ta réponse n'est pas partie : Limite atteinte")] {
        let v = fini(&dire(&d, texte).unwrap());
        assert_eq!((v["echec"].as_str(), v["texte"].as_str(), v["etat"].as_str()), (Some(echec), Some(texte), Some("fini")));
    }
    let v = fini(&envoyer(&Envoi { id: "codex:x2", dossier: d.to_str().unwrap(), texte: "x", mode: "auto", ..Envoi::default() }, "absent.exe", &d).unwrap());
    assert_eq!((v["echec"].as_str(), &v["pid"]), (Some("Ta réponse n'est pas partie : spawn absent.exe ENOENT"), &json!(0)));
    println!("JUSQU'AU BOUT");
}

#[test]
fn les_reponses_meurent_avec_le_moteur() {
    for nom in ["moteur_ferme", "moteur_tue"] {
        let d = moteur(nom);
        let r = &recus(&d).into_iter().find(|x| x["fils"] != 0).unwrap();
        jusque(nom, || (!en_vie(pid(r, "pid")) && !en_vie(pid(r, "fils"))).then_some(())); // sans `fermer`, c'est Node qui emporte le fils
        effacer(d);
    }
}
fn repondre_sans_fin() {
    let d = chez();
    std::fs::write(d.join("sourd"), "").unwrap(); // il ne s'arrête pas de lui-même quand son entrée se ferme
    let l = dire(&d, "sans fin").unwrap();
    jusque("reçu", || recus(&d).iter().any(|x| x["fils"].as_u64() > Some(0)).then_some(()));
    assert!(repondre::en_vie(&l));
    println!("JUSQU'AU BOUT");
}
#[test]
#[ignore = "lancé par l'essai précédent"]
fn moteur_ferme() { repondre_sans_fin(); repondre::fermer(); }
#[test]
#[ignore = "lancé par l'essai précédent"]
fn moteur_tue() { repondre_sans_fin(); std::process::abort(); }
