use serde_json::{Value, json};
use socle::questions::{questions, reponses, resume};

fn posees() -> Vec<Value> {
    questions(&json!({ "questions": [
        { "question": "Quelle couleur ?", "header": "Couleur", "options": [{ "label": "Rouge", "description": "vif", "preview": "███" }, { "label": "Bleu" }] },
        { "question": "Quels fruits ?", "multiSelect": true, "options": [{ "label": "Pomme" }, { "label": "Kiwi" }] },
    ] }))
}
#[test]
fn les_cartes_gardent_tout_ce_que_l_agent_propose() {
    let l = posees();
    assert_eq!(l[0], json!({ "id": "", "titre": "Couleur", "question": "Quelle couleur ?", "plusieurs": false, "choix": [{ "nom": "Rouge", "detail": "vif", "apercu": "███" }, { "nom": "Bleu", "detail": "" }] }));
    assert_eq!(l[1]["plusieurs"], true);
    assert_eq!(questions(&"{\"questions\":[{\"id\":\"a\",\"question\":\"On y va ?\",\"options\":null}]}".into()), [json!({ "id": "a", "titre": "", "question": "On y va ?", "plusieurs": false, "choix": [] })], "Codex, en texte");
    let async_ = questions(&json!({ "questions": [{ "title": "A ou B ?", "options": ["A", "B"] }] }));
    assert_eq!((&async_[0]["question"], &async_[0]["choix"][1]["nom"]), (&json!("A ou B ?"), &json!("B")), "Codex, sans attendre");
    for v in [json!({}), json!(null), json!("abîmé"), json!({ "plan": "# Plan" }), json!({ "questions": [{ "question": " " }, 3] })] { assert!(questions(&v).is_empty(), "{v}"); }
}
#[test]
fn la_carte_dit_la_premiere_question_et_combien_suivent() {
    let l = posees();
    assert_eq!((resume(&l, 90), resume(&l[..1], 90), resume(&[], 90)), ("Quelle couleur ? (et une autre question)".into(), "Quelle couleur ?".into(), "Te pose une question".into()));
    assert!(resume(&[json!({ "question": "x".repeat(200) }), l[0].clone(), l[1].clone()], 90).ends_with("… (et 2 autres questions)"));
}
#[test]
fn seuls_les_choix_proposes_partent_et_aucune_question_n_est_oubliee() {
    let l = posees();
    let r = |a: Value, b: Value| reponses(&l, &json!([a, b]));
    let bon = json!({ "choix": ["Kiwi", "Pomme"], "texte": "" });
    assert_eq!(r(json!({ "choix": ["Rouge"], "texte": " mais foncé " }), bon.clone()), Some(vec![vec!["Rouge".into(), "mais foncé".into()], vec!["Pomme".into(), "Kiwi".into()]]));
    assert_eq!(r(json!({ "texte": "Vert" }), bon.clone()).unwrap()[0], ["Vert"]);
    for a in [json!({}), json!({ "choix": [], "texte": "  " }), json!({ "choix": ["Vert"] }), json!({ "choix": ["Rouge", "Bleu"] }), json!({ "choix": ["Rouge", "Rouge"] }), json!({ "texte": "x".repeat(13001) }), json!(null)] { assert_eq!(r(a.clone(), bon.clone()), None, "{a}"); }
    for v in [json!([bon]), json!([]), json!(null)] { assert_eq!(reponses(&l, &v), None); }
}
