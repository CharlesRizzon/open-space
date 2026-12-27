use serde_json::json;
use socle::cartes::*;

#[test]
fn une_boite_est_une_carte_si_elle_a_des_boutons_a_choisir() {
    assert_eq!(boite(&json!({ "ask": " Je publie ? ", "actions": [{ "label": "Oui" }, { "label": "Non" }] })).as_deref(), Some("Je publie ?"));
    assert!(boite(&json!({ "ask": "Je committe ?", "actions": [{ "action": "commit" }] })).is_some());
    for v in [json!({ "recap": "Fait." }), json!({ "ask": "Et ?" }), json!({ "ask": "Et ?", "actions": [] }), json!({ "ask": "J'archive ?", "actions": [{ "action": "archive" }] }), json!(null)] { assert_eq!(boite(&v), None, "{v}"); }
}
#[test]
fn une_boite_refusee_par_l_app_n_est_pas_montree() {
    let r = |t: &str, e: bool| json!({ "is_error": e, "content": [{ "type": "text", "text": t }] });
    assert!(!pas_montree(&r("Shown in the next-step box. Your closing message…", false)));
    assert!(pas_montree(&r("Not shown: commit does not hold right now", true)));
    assert!(pas_montree(&r("The app draws no box for this call", false)));
}
#[test]
fn les_questions_de_codex() {
    let q = questions(&json!({ "questions": [{ "title": "A ou B ?", "options": ["A", "B"] }, { "question": "Et ?" }] }));
    assert_eq!((q[0].0.as_str(), q[0].1.len(), q[1].0.as_str()), ("A ou B ?", 2, "Et ?"));
    assert!(acceptee(&json!({ "output": "{\"accepted\":true}" })) && !acceptee(&json!({ "output": "unsupported" })));
}
