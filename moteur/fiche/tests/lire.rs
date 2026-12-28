mod commun;
use commun::Dossier;
use fiche::lire::{demande_de, questions_posees};
use serde_json::{Value, json};
use socle::js::Lire;

fn posees(l: &[Value], equipe: &str) -> Vec<Value> { questions_posees(&Dossier::neuf("cartes").journal("j.jsonl", l), equipe) }
fn resume(l: &[Value], equipe: &str) -> Vec<String> { posees(l, equipe).iter().map(|q| format!("{} {}", q["question"].texte(), q["choix"].l().iter().map(|c| c["nom"].texte()).collect::<Vec<_>>().join("/"))).collect() }
fn moi(c: impl Into<Value>) -> Value { json!({ "type": "user", "message": { "content": c.into() } }) }
fn dit(l: &[Value]) -> Value { json!({ "type": "assistant", "message": { "content": l.iter().map(|b| if b.is_string() { json!({ "type": "text", "text": b }) } else { b.clone() }).collect::<Vec<_>>() } }) }
fn t(s: &str) -> Value { dit(&[s.into()]) }
fn outil(id: &str, nom: &str, input: Value) -> Value { json!({ "type": "tool_use", "id": id, "name": nom, "input": input }) }
fn rendu(id: &str, content: &str) -> Value { moi(json!([{ "type": "tool_result", "tool_use_id": id, "content": content }])) }
fn question() -> Value { outil("q", "AskUserQuestion", json!({ "questions": [{ "question": "Quelle version ?", "options": [{ "label": "A", "description": "sobre" }, { "label": "B" }] }] })) }

#[test]
fn ta_demande_sans_ce_que_l_app_y_ajoute() {
    assert_eq!(demande_de("<system-reminder>secret</system-reminder>\n<pasted_content id=\"1\">Collé</pasted_content>"), "Collé");
    assert_eq!(demande_de("<command-message>revue</command-message>\n<command-name>/revue</command-name>\n<command-args>vite</command-args>"), "/revue vite");
    assert_eq!(demande_de("<system-reminder>\nLa session a fini.\n</system-reminder>"), "");
}
#[test]
fn les_cartes_de_choix_se_montrent_jusqu_a_la_reponse() {
    let l = [moi("Va"), dit(&["Deux pistes.".into(), question()])];
    assert_eq!(posees(&l, "claude"), [json!({ "id": "", "titre": "", "question": "Quelle version ?", "plusieurs": false, "choix": [{ "nom": "A", "detail": "sobre" }, { "nom": "B", "detail": "" }] })]);
    assert!(posees(&[moi("Va"), dit(&[question()]), rendu("q", "ok")], "claude").is_empty(), "répondue");
    assert!(posees(&[moi("Va"), dit(&[question()]), moi("Plutôt C")], "claude").is_empty(), "répondue par un message");
    assert!(posees(&[moi("Va"), "ligne abîmée".into(), t("Fini")], "claude").is_empty());
    let codex = json!({ "payload": { "type": "function_call", "name": "request_user_input", "call_id": "c", "arguments": "{\"questions\":[{\"id\":\"a\",\"question\":\"On y va ?\"}]}" } });
    assert_eq!(posees(&[codex], "codex")[0]["question"], "On y va ?");
}
#[test]
fn les_cartes_a_boutons_se_montrent_comme_des_choix() {
    let b = |i: Value| outil("w", "mcp__ccd_turn__wrap_up", i);
    let l = [moi("Va"), dit(&[b(json!({ "recap": "Prêt.", "ask": "Je publie ?", "actions": [{ "label": "Oui" }, { "action": "commit" }] }))]), rendu("w", "Shown in the next-step box."), t("Prêt.")];
    assert_eq!(resume(&l, "claude"), ["Je publie ? Oui"]);
    assert!(posees(&[moi("Va"), dit(&[b(json!({ "recap": "Prêt." }))]), t("Prêt.")], "claude").is_empty());
    let m = |role: &str, text: &str| json!({ "payload": { "type": "message", "role": role, "content": [{ "text": text }] } });
    let mut c = vec![m("user", "Va"), json!({ "payload": { "type": "function_call", "name": "request_user_input_async", "call_id": "c1", "arguments": "{\"questions\":[{\"title\":\"A ou B ?\",\"options\":[\"A\",\"B\"]}]}" } }), json!({ "payload": { "type": "function_call_output", "call_id": "c1", "output": "{\"accepted\":true}" } }), m("assistant", "Je continue.")];
    assert_eq!(resume(&c, "codex"), ["A ou B ? A/B"]);
    c.push(m("user", "<send_user_message_question_reply>\n[{\"questionItemId\":\"c1\"}]\n</send_user_message_question_reply>"));
    assert!(posees(&c, "codex").is_empty());
}
#[test]
fn une_question_loin_de_la_fin_est_retrouvee_sans_journal_rien() {
    let gros = "z".repeat(50_000);
    let mut l = vec![moi("Loin"), dit(&[question()])];
    for i in 0..30 { l.extend([dit(&[outil(&format!("g{i}"), "Bash", json!({}))]), rendu(&format!("g{i}"), &gros)]); }
    assert_eq!(resume(&l, "claude"), ["Quelle version ? A/B"]);
    assert!(questions_posees(&Dossier::neuf("cartes").ici("absent"), "claude").is_empty());
}
