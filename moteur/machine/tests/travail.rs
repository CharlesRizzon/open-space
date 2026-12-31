use machine::travail::*;
use serde_json::{Value, json};

fn note(id: &str, projet: &str, lourd: bool) -> Value { json!({ "id": id, "projet": projet, "lourd": lourd, "texte": id }) }
fn etats(l: &[Value], agents: &[Value], occupe: bool) -> Vec<&'static str> { file(&json!({ "file": l }), agents, Some(occupe)).iter().map(|n| if n["pret"] == true { "prete" } else if n["attend"] == true { "pc" } else { "projet" }).collect() }
fn golem() -> Value { json!({ "projet": "Golem", "etat": "travail" }) }
#[test]
fn une_tache_lourde_attend_unreal_quel_que_soit_le_projet_et_une_seule_est_proposee() {
    let l = [note("a", "Golem", true), note("b", "Phare", true), note("c", "", false)];
    assert_eq!(etats(&l, &[], true), ["pc", "pc", "prete"]);
    assert_eq!(etats(&l, &[], false), ["prete", "pc", "prete"]);
    assert_eq!(etats(&l, &[golem()], false), ["projet", "prete", "prete"]); // Golem est occupé : la suivante passe
}
#[test]
fn pendant_ce_temps_la_tache_legere_du_meme_projet_passe_devant() {
    let l = [note("a", "Golem", true), note("b", "Golem", false), note("c", "Golem", false)];
    assert_eq!(etats(&l, &[], true), ["pc", "prete", "projet"]);
    assert_eq!(etats(&l, &[], false), ["prete", "projet", "projet"]);
}
#[test]
fn les_notifications_rappellent_la_bonne_tache() { // sans Unreal ouvert dans ces essais
    let s = json!({ "file": [note("a", "Golem", false), note("b", "Phare", true)] });
    assert_eq!(suivante(&s, "Golem", &[]).unwrap()["id"], "a");
    assert_eq!(lourde_prete(&s, &[]).unwrap()["id"], "b");
    assert_eq!(suivante(&s, "Golem", &[golem()]), None);
}
#[test]
fn tache_lourde_se_garde_et_se_retire() {
    let mut s = json!({ "file": [] });
    assert!(noter(&mut s, &json!({ "texte": "Compile", "projet": "Golem", "lourd": true }), 1));
    assert_eq!(s["file"][0]["lourd"], true);
    let mut n = s["file"][0].clone();
    n["lourd"] = json!(false);
    assert!(noter(&mut s, &n, 2));
    assert_eq!((s["file"][0]["lourd"].clone(), s["file"].as_array().unwrap().len()), (json!(false), 1));
    assert_eq!(s["file"][0].as_object().unwrap().keys().collect::<Vec<_>>(), ["id", "t", "texte", "projet", "equipe", "lourd"]);
}
#[test]
fn sans_texte_une_conversation_s_ouvre_vide_et_se_garde() {
    let v = json!({ "texte": " ", "projet": "Golem", "equipe": "claude" });
    let dossier = std::env::current_dir().unwrap().to_string_lossy().into_owned();
    let mut s = json!({ "file": [] });
    assert!(noter(&mut s, &v, 1));
    assert_eq!((s["file"][0]["texte"].clone(), titre_note(&s["file"][0]), titre_note(&note("a", "Golem", false))), (json!(""), "Nouvelle tâche avec Claude".into(), "a".into()));
    let lien = |v: &Value, dossier: &str| { let n = propre(v).unwrap(); lien_neuf(Neuf { equipe: &n.equipe, texte: &n.texte, dossier, numero: "" }) };
    assert_eq!(lien(&v, &dossier), format!("claude://code/new?folder={}", socle::js::encoder_uri(&dossier)));
    assert_eq!(lien(&json!({ "equipe": "codex" }), ""), "codex://threads/new");
}
#[test]
fn la_passation_dit_ou_lire_et_tient_dans_un_lien() {
    let t = passation("Menu", r"C:\j\a.jsonl", " Je garde la A ? ");
    assert!(t.starts_with("Relais d'une conversation précédente : « Menu ».") && t.contains(r"C:\j\a.jsonl") && t.ends_with("Son dernier message :\n\nJe garde la A ?"));
    assert!(!passation("Menu", "j", " ").contains("dernier message"));
    for signe in ["a", "é", "漢", "🙂"] {
        let t = passation("Menu", "j", &(signe.repeat(20_000) + " fin ?"));
        assert!(tient(&t) && t.contains("[…] ") && t.ends_with(" fin ?"), "{signe}");
    }
}
// Pas d'équivalent en JavaScript : l'annulation et l'absence.
#[test]
fn une_note_retiree_revient_a_sa_place() {
    let mut s = json!({ "file": [note("a", "", false), note("b", "", false), note("c", "", false)] });
    assert_eq!(retirer(&mut s, "b").unwrap()["id"], "b");
    assert!(retirer(&mut s, "z").is_none() && !remettre(&mut s, "a") && remettre(&mut s, "b") && !remettre(&mut s, "b"));
    assert_eq!(s["file"].as_array().unwrap().iter().map(|n| n["id"].as_str().unwrap()).collect::<String>(), "abc");
}
#[test]
fn l_absence_se_resume_les_pannes_d_abord() {
    let mut s = json!({ "absence": null });
    assert!(!retour(&mut s, &json!({ "de": 5, "a": 4 }), 100) && !retour(&mut s, &json!({}), 100) && retour(&mut s, &json!({ "de": 10, "a": 20 }), 100) && retour(&mut s, &json!({ "de": 15, "a": 90 }), 100));
    assert_eq!(s["absence"], json!({ "de": 10, "a": 90 }));
    let q = |id: &str, t: i64, sorte: &str| json!({ "id": id, "nom": id, "projet": "P", "type": sorte, "t": t, "texte": "x", "lien": "" });
    let mut panne = q("p", 30, "question");
    panne["panne"] = json!(true);
    let r = absence(&mut s, &[q("f", 20, "fini"), q("q", 40, "question"), panne, q("tot", 5, "fini")], 100);
    assert_eq!(serde_json::to_string(&r["lignes"][0]).unwrap(), r#"{"id":"p","nom":"p","projet":"P","etat":"panne","texte":"x","lien":false}"#);
    assert_eq!(r["lignes"].as_array().unwrap().iter().map(|n| n["id"].as_str().unwrap()).collect::<String>(), "pqf");
    assert!(absence(&mut s, &[], 100).is_null() && !s["absence"].is_null() && absence(&mut s, &[], 86_400_000).is_null() && s["absence"].is_null());
}
// Le bandeau restait sur « Depuis hier, 05:20 » : chaque absence prolongeait la première, même après des heures de travail.
#[test]
fn une_nouvelle_absence_remplace_la_precedente_si_tu_as_travaille_entre_les_deux() {
    const MIN: i64 = 60_000;
    let mut s = json!({ "absence": null });
    assert!(retour(&mut s, &json!({ "de": 10 * MIN, "a": 60 * MIN }), 60 * MIN));
    assert!(retour(&mut s, &json!({ "de": 65 * MIN, "a": 90 * MIN }), 90 * MIN));
    assert_eq!(s["absence"], json!({ "de": 10 * MIN, "a": 90 * MIN }), "cinq minutes devant l'écran : le résumé n'a pas été lu, il se prolonge");
    assert!(retour(&mut s, &json!({ "de": 200 * MIN, "a": 220 * MIN }), 220 * MIN));
    assert_eq!(s["absence"], json!({ "de": 200 * MIN, "a": 220 * MIN }), "près de deux heures de travail : seule la dernière absence compte");
}
#[test]
fn le_resume_ne_compte_pas_comme_finie_une_tache_en_attente() {
    let mut s = json!({ "absence": { "de": 10, "a": 90 } });
    let q = |id: &str| json!({ "id": id, "nom": id, "projet": "P", "type": "fini", "t": 40, "texte": "x", "lien": "" });
    let mut attend = q("attend");
    attend["attente"] = json!("J'attends la fin de l'autre conversation.");
    let r = absence(&mut s, &[attend.clone(), q("finie")], 100);
    assert_eq!(r["lignes"].as_array().unwrap().iter().map(|n| n["id"].as_str().unwrap()).collect::<Vec<_>>(), ["finie"]);
    assert!(absence(&mut s, &[attend], 100).is_null());
}
#[test]
fn les_liens_vers_antigravity_et_gemini() {
    let lien = |equipe, texte, numero| lien_neuf(Neuf { equipe, texte, numero, ..Default::default() });
    assert_eq!(lien("antigravity", "", ""), "antigravity://open");
    assert_eq!(lien("antigravity", "a & b", "n-1"), "antigravity://open?prompt=a%20%26%20b&project=n-1");
    assert_eq!(lien("gemini", "secret", ""), "https://gemini.google.com/app"); // la demande ne part pas dans le lien
    assert_eq!(["antigravity", "gemini", "autre"].map(|e| propre(&json!({ "equipe": e, "texte": "x" })).unwrap().equipe), ["antigravity", "gemini", "claude"]);
}
