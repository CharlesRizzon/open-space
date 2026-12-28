//! Départs et réponses avec de faux agents (faux.mjs, lancé par Node), dans un dossier jetable. Ni Claude ni Codex ne sont lancés.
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
fn partir(d: &Path, equipe: &str, texte: &str) -> (String, Lien) {
    let (id, dossier) = (repondre::id_neuf(equipe), d.join("Clients\\Acmé"));
    let e = Envoi { neuf: true, de: "", id: &id, nom: "Range \"les sons\" \\", projet: "Acmé", equipe, dossier: dossier.to_str().unwrap(), lien: "", texte, mode: if equipe == "claude" { "acceptEdits" } else { "workspace-write" }, config: "", ..Envoi::default() };
    let l = envoyer(&e, "node", &d.join("donnees")).unwrap();
    (id, l)
}
fn dire(d: &Path, id: &str, texte: &str) -> Option<Lien> {
    let (equipe, dossier) = (id.split(':').next().unwrap(), d.join("Clients\\Acmé"));
    envoyer(&Envoi { neuf: false, de: "", id, nom: "n", projet: "p", equipe, dossier: dossier.to_str().unwrap(), lien: "", texte, mode: if equipe == "claude" { "auto" } else { "read-only" }, config: "", ..Envoi::default() }, "node", &d.join("donnees"))
}
fn fini(l: &Lien) -> Value { jusque("fin", || (!repondre::en_vie(l)).then(|| l.lock().unwrap().json())) }

#[test]
fn lancer_suivre_et_ecrire_en_plein_travail() { effacer(moteur("moteur_lance")); }
#[test]
#[ignore = "lancé par l'essai précédent"]
fn moteur_lance() {
    let d = chez();
    let (id, l) = partir(&d, "claude", "écris\n& \"tout\"");
    assert!(repondre::flux(&id).is_some() && repondre::combien() == 1);
    jusque("il écrit", || (repondre::flux(&id).as_deref() == Some("Je com")).then_some(()));
    let r = &recus(&d)[0];
    assert_eq!((r["texte"].as_str(), r["cwd"].as_str(), &r["bureau"]), (Some("écris\n& \"tout\""), d.join("Clients\\Acmé").to_str(), &json!([])));
    let args = r["args"].as_array().unwrap();
    assert!(args.contains(&json!("--name=Range \"les sons\" \\")) && args[1] == "--session-id" && args[2] == id[7..], "{args:?}");
    assert!(!repondre::ecrire(&id, "trop tôt"), "il n'a pas encore lu le premier");
    std::fs::write(d.join("lu"), "").unwrap();
    jusque("il écoute", || repondre::ecoute(&id).then_some(()));
    assert!(repondre::ecrire(&id, "et ça"));
    assert_eq!(fini(&l)["etat"], "fini");
    assert_eq!(recus(&d)[1]["texte"], "et ça");
    assert!(repondre::flux(&id).is_none() && !repondre::ecrire(&id, "trop tard") && repondre::combien() == 0);
    // Codex choisit son numéro, et reçoit la suite dans le même tour
    std::fs::remove_file(d.join("recu.jsonl")).unwrap();
    let (provisoire, l) = partir(&d, "codex", "long");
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
    let l = recus(&d);
    assert_eq!(l.iter().filter_map(|x| x["methode"].as_str()).collect::<Vec<_>>(), ["initialize", "initialized", "thread/start", "turn/start", "turn/steer"]);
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
    let (_, l) = partir(&d, "claude", "long");
    let r = jusque("reçu", || recus(&d).into_iter().next());
    assert!(depart::arreter(&l) && !depart::arreter(&l));
    jusque("lui et son fils", || (!en_vie(pid(&r, "pid")) && !en_vie(pid(&r, "fils"))).then_some(()));
    let v = fini(&l);
    assert_eq!((v["etat"].as_str(), v.get("echec")), (Some("arrete"), None));
    for equipe in ["claude", "codex"] {
        let v = fini(&partir(&d, equipe, "panne").1);
        assert_eq!((v["etat"].as_str(), v["echec"].as_str()), (Some("fini"), Some("L'agent n'a pas démarré : Error: quota épuisé")), "{equipe}");
    }
    println!("JUSQU'AU BOUT");
}

#[test]
fn repondre_a_claude_et_donner_ses_accords() { effacer(moteur("moteur_claude")); }
#[test]
#[ignore = "lancé par l'essai précédent"]
fn moteur_claude() {
    let d = chez();
    let l = dire(&d, "claude:c1", "La A").unwrap();
    assert!(dire(&d, "claude:c1", "encore").is_none(), "une seule à la fois");
    let v = fini(&l);
    assert_eq!((v["etat"].as_str(), v.get("texte"), v.get("echec"), &v["lien"]), (Some("fini"), None, None, &json!("")));
    let r = &recus(&d)[0];
    let mut args = r["args"].as_array().unwrap().clone();
    assert!(args.pop().unwrap().as_str().unwrap().starts_with("--append-system-prompt=Open Space montre"));
    assert_eq!(json!(args), json!(["-p", "--resume", "c1", "--input-format", "stream-json", "--output-format", "stream-json", "--include-partial-messages", "--verbose", "--permission-mode", "auto", "--permission-prompts", "host", "--permission-prompt-tool", "stdio", "--allowedTools=TaskCreate,TaskUpdate,TaskList,TaskGet"]));
    for (oui, reponse) in [(true, json!({ "behavior": "allow", "updatedInput": { "command": "npm test" } })), (false, json!({ "behavior": "deny", "message": "Refusé par l'utilisateur." }))] {
        let l = dire(&d, "claude:c1", "lance").unwrap();
        let a = jusque("accord", || accord_de("claude:c1", true));
        assert_eq!((&a["titre"], &a["entier"], &a["detail"]), (&json!("Ton accord pour lancer : npm test"), &json!(true), &json!("npm test")));
        assert!(!trancher("claude:c1", &json!(a["cle"].as_i64().unwrap() + 1), oui), "une autre demande que celle vue");
        assert!(trancher("claude:c1", &a["cle"], oui) && !trancher("claude:c1", &a["cle"], oui), "une seule fois");
        fini(&l);
        assert_eq!(recus(&d).last().unwrap()["accord"], json!({ "subtype": "success", "request_id": "r1", "response": reponse }));
    }
    // ses cartes de choix : rien ne part sans une réponse à chaque question, et « Accepter » n'y répond pas
    let l = dire(&d, "claude:c1", "choix").unwrap();
    let a = jusque("choix", || accord_de("claude:c1", false));
    assert_eq!((&a["titre"], &a["entier"], &a["questions"][0]["choix"][0], &a["questions"][1]["plusieurs"]), (&json!("Quelle couleur ? (et une autre question)"), &json!(false), &json!({ "nom": "Rouge", "detail": "vif" }), &json!(true)));
    let bon = json!([{ "choix": [], "texte": "Turquoise" }, { "choix": ["Pomme", "Kiwi"], "texte": "" }]);
    assert!(!trancher("claude:c1", &a["cle"], true) && !trancher("claude:c1", &a["cle"], false));
    assert!(!choisir("claude:c1", &json!(1), &bon) && !choisir("claude:c1", &a["cle"], &json!([bon[0]])) && !choisir("claude:c1", &a["cle"], &json!([{ "choix": ["Vert"] }, bon[1]])));
    assert!(choisir("claude:c1", &a["cle"], &bon) && !choisir("claude:c1", &a["cle"], &bon), "une seule fois");
    fini(&l);
    let r = recus(&d).pop().unwrap()["accord"].take();
    assert_eq!((&r["request_id"], &r["response"]["behavior"], &r["response"]["updatedInput"]["answers"]), (&json!("r2"), &json!("allow"), &json!({ "Quelle couleur ?": "Turquoise", "Quels fruits ?": "Pomme, Kiwi" })));
    assert_eq!(r["response"]["updatedInput"]["questions"][0]["options"][0]["label"], "Rouge", "les questions repartent telles quelles");
    for (texte, echec) in [("panne", "Ta réponse n'est pas partie : Error: quota épuisé"), ("limite", "Ta réponse n'est pas partie : No conversation found")] {
        let v = fini(&dire(&d, "claude:c1", texte).unwrap());
        assert_eq!((v["echec"].as_str(), v["texte"].as_str(), v["etat"].as_str()), (Some(echec), Some(texte), Some("fini")));
    }
    let v = fini(&envoyer(&Envoi { id: "claude:c2", equipe: "claude", dossier: d.to_str().unwrap(), texte: "x", mode: "auto", ..Envoi::default() }, "absent.exe", &d).unwrap());
    assert_eq!((v["echec"].as_str(), &v["pid"]), (Some("Ta réponse n'est pas partie : spawn absent.exe ENOENT"), &json!(0)));
    // le quota se demande au même programme
    let (ok, recu) = std::sync::mpsc::channel();
    let mut c = Command::new("node");
    c.args([FAUX, "claude"]);
    quota::interroger(c, move |q| ok.send(q).unwrap());
    assert_eq!(recu.recv().unwrap()["f"], json!([{ "nom": "", "minutes": 300, "reste": 88, "fin": 1893456000000i64 }]));
    assert_eq!(machine::modeles::claude(), (vec![json!({ "id": "a", "nom": "A 1", "reel": "claude-a-1", "autre": false, "efforts": ["low", "high"] })], "claude-a-1".into()), "ses modèles viennent avec");
    println!("JUSQU'AU BOUT");
}

#[test]
fn repondre_a_codex_en_direct_ou_par_sa_file() { effacer(moteur("moteur_codex")); }
#[test]
#[ignore = "lancé par l'essai précédent"]
fn moteur_codex() {
    let d = chez();
    std::fs::write(d.join("tenue"), "").unwrap();
    let v = fini(&dire(&d, "codex:x1", "La B").unwrap());
    assert_eq!((v["etat"].as_str(), v.get("texte"), v.get("echec")), (Some("file"), None, None));
    let methodes = |l: &[Value]| l.iter().filter_map(|x| x["methode"].as_str().map(String::from)).collect::<Vec<_>>();
    let l = recus(&d);
    assert_eq!(methodes(&l), ["initialize", "initialized", "thread/resume", "thread/queue/add"]);
    assert_eq!((&l[3]["params"]["input"], &l[3]["params"]["threadId"]), (&json!([{ "type": "text", "text": "La B", "text_elements": [] }]), &json!("x1")));
    std::fs::remove_file(d.join("tenue")).unwrap();
    std::fs::remove_file(d.join("recu.jsonl")).unwrap();
    let l = dire(&d, "codex:x1", "oui").unwrap();
    let a = jusque("accord", || accord_de("codex:x1", false));
    assert_eq!((&a["titre"], a.get("detail")), (&json!("Ton accord pour lancer : npm test"), None));
    jusque("lue", || l.lock().unwrap().texte.is_none().then_some(()));
    assert!(trancher("codex:x1", &a["cle"], true));
    assert_eq!(fini(&l)["etat"], "fini");
    let l = recus(&d);
    assert_eq!(methodes(&l), ["initialize", "initialized", "thread/resume", "turn/start"]);
    assert_eq!(sans_consigne(&l[2]["params"]).0, json!({ "threadId": "x1", "sandbox": "read-only", "approvalPolicy": "on-request", "approvalsReviewer": "user", "excludeTurns": true }));
    assert_eq!((&l[4]["id"], &l[4]["erreur"]["code"], &l[5]["resultat"]), (&json!(88), &json!(-32601), &json!({ "decision": "accept" })));
    std::fs::remove_file(d.join("recu.jsonl")).unwrap();
    let l = dire(&d, "codex:x1", "choix").unwrap();
    let a = jusque("choix", || accord_de("codex:x1", false));
    assert_eq!((&a["titre"], &a["questions"][0]["id"]), (&json!("Quelle couleur ?"), &json!("c")));
    assert!(choisir("codex:x1", &a["cle"], &json!([{ "choix": ["Rouge"], "texte": "mais foncé" }])));
    fini(&l);
    let r = recus(&d);
    let rendu = |n: i64| r.iter().find(|x| x["id"] == n && x["methode"].is_null()).unwrap();
    assert_eq!((&rendu(89)["erreur"]["code"], &rendu(90)["resultat"]), (&json!(-32601), &json!({ "answers": { "c": { "answers": ["Rouge", "mais foncé"] } } })), "un secret ne se tape pas ici");
    println!("JUSQU'AU BOUT");
}

#[test]
fn les_reponses_meurent_avec_le_moteur() {
    for nom in ["moteur_ferme", "moteur_tue"] {
        let d = moteur(nom);
        let r = &recus(&d)[0];
        jusque(nom, || (!en_vie(pid(r, "pid")) && !en_vie(pid(r, "fils"))).then_some(())); // sans `fermer`, c'est Node qui emporte le fils
        effacer(d);
    }
}
fn repondre_sans_fin() {
    let d = chez();
    std::fs::write(d.join("sourd"), "").unwrap(); // il ne s'arrête pas de lui-même quand son entrée se ferme
    let l = dire(&d, "claude:c1", "long").unwrap();
    jusque("reçu", || (!recus(&d).is_empty()).then_some(()));
    assert!(repondre::en_vie(&l));
    println!("JUSQU'AU BOUT");
}
#[test]
#[ignore = "lancé par l'essai précédent"]
fn moteur_ferme() { repondre_sans_fin(); repondre::fermer(); }
#[test]
#[ignore = "lancé par l'essai précédent"]
fn moteur_tue() { repondre_sans_fin(); std::process::abort(); }
