use serde_json::json;
use socle::cartes::*;

#[test]
fn une_boite_est_une_carte_si_elle_a_des_boutons_a_choisir() {
    assert_eq!(boite(&json!({ "ask": " Je publie ? ", "actions": [{ "label": "Oui" }, { "label": "Non" }] })).as_deref(), Some("Je publie ?"));
    assert!(boite(&json!({ "ask": "Je committe ?", "actions": [{ "action": "commit" }] })).is_some());
    for a in [json!([{ "action": "archive" }]), json!([{ "label": "Oui", "action": "archive" }, { "label": "Non" }])] { assert_eq!(boite(&json!({ "ask": "J'archive cette session ?", "actions": a })), None, "il a fini"); }
    assert_eq!(boite(&json!({ "ask": "Tout est terminé ici. J'archive ?", "actions": [{ "action": "archive" }] })), None);
    for a in [json!([{ "action": "commit" }, { "action": "archive" }]), json!([{ "label": "Oui" }, { "action": "archive" }])] { assert!(boite(&json!({ "ask": "Je committe ?", "actions": a })).is_some(), "une autre question passe avant"); }
    for v in [json!({ "recap": "Fait." }), json!({ "ask": "Et ?" }), json!({ "ask": "Et ?", "actions": [] }), json!(null)] { assert_eq!(boite(&v), None, "{v}"); }
}
#[test]
fn ses_boutons_deviennent_des_choix() {
    let q = |v: &str, l: serde_json::Value| Some(json!({ "questions": [{ "question": v, "options": l }] }));
    assert_eq!(choix(&json!({ "ask": "Je publie ?", "actions": [{ "label": "Oui" }, { "action": "commit" }, { "label": "Ranger", "action": "archive" }] })), q("Je publie ?", json!([{ "label": "Oui" }])));
    assert_eq!(choix(&json!({ "ask": "J'archive ?", "actions": [{ "label": "Oui", "action": "archive" }] })), None);
}
#[test]
fn une_boite_refusee_par_l_app_n_est_pas_montree() {
    let r = |t: &str, e: bool| json!({ "is_error": e, "content": [{ "type": "text", "text": t }] });
    assert!(!pas_montree(&r("Shown in the next-step box. Your closing message…", false)));
    assert!(pas_montree(&r("Not shown: commit does not hold right now", true)));
    assert!(pas_montree(&r("The app draws no box for this call", false)));
}
#[test]
fn une_carte_de_codex_acceptee_attend_ta_reponse() {
    assert!(acceptee(&json!({ "output": "{\"accepted\":true}" })) && !acceptee(&json!({ "output": "unsupported" })));
}
