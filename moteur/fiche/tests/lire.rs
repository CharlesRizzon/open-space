// La mise en forme de la page (lire.js) reste essayée par ../../tests/lire.test.mjs : elle n'est pas portée.
mod commun;
use commun::Dossier;
use fiche::lire::derniere_reponse;
use serde_json::{Value, json};

fn lire(l: &[Value], equipe: &str) -> (String, String) {
    let d = Dossier::neuf("lire");
    let r = derniere_reponse(&d.journal("j.jsonl", l), equipe).unwrap();
    (r["demande"].as_str().unwrap().into(), r["texte"].as_str().unwrap().into())
}
fn claude(l: &[Value]) -> (String, String) { lire(l, "claude") }
fn deux(a: &str, b: &str) -> (String, String) { (a.into(), b.into()) }
fn moi(c: impl Into<Value>) -> Value { json!({ "type": "user", "message": { "content": c.into() } }) }
fn avec(mut e: Value, champ: &str, v: Value) -> Value { e[champ] = v; e }
fn dit(l: &[Value]) -> Value { json!({ "type": "assistant", "message": { "content": l.iter().map(|b| if b.is_string() { json!({ "type": "text", "text": b }) } else { b.clone() }).collect::<Vec<_>>() } }) }
fn t(s: &str) -> Value { dit(&[s.into()]) }
fn outil(id: &str, nom: &str, input: Value) -> Value { json!({ "type": "tool_use", "id": id, "name": nom, "input": input }) }
fn bash(id: &str) -> Value { outil(id, "Bash", json!({})) }
fn rendu(id: &str, content: &str) -> Value { moi(json!([{ "type": "tool_result", "tool_use_id": id, "content": content }])) }

#[test]
fn claude_la_derniere_demande_et_la_reponse_entiere() {
    let long = format!("Fini.\n\n{}", "x".repeat(5000));
    assert_eq!(claude(&[moi("Avant"), t("Vieux"), moi("Fais le menu"), dit(&["Je regarde.".into(), bash("a")]), rendu("a", "ok"), t(&long)]), deux("Fais le menu", &long));
    assert_eq!(claude(&[moi("Va"), t("Un"), t("Deux")]), deux("Va", "Un\n\nDeux"), "coupée en deux");
    assert_eq!(claude(&[moi("Va"), t("Fini"), avec(moi("<task-notification>x</task-notification>"), "origin", json!({ "kind": "task-notification" })), avec(moi("rappel"), "isMeta", true.into()), moi("[Request interrupted by user]")]), deux("Va", "Fini"));
    assert_eq!(claude(&[moi("Va"), t("Fini"), moi("Et ça ?")]), deux("Et ça ?", ""), "pas encore de réponse");
    assert_eq!(claude(&[moi("<system-reminder>secret</system-reminder>\n<pasted_content id=\"1\">Collé</pasted_content>"), t("Oui")]), deux("Collé", "Oui"));
    assert_eq!(claude(&[moi("<command-message>revue</command-message>\n<command-name>/revue</command-name>\n<command-args>vite</command-args>"), "ligne abîmée".into(), t("Oui")]), deux("/revue vite", "Oui"));
}
#[test]
fn un_message_de_l_app_seule_ne_remplace_pas_la_demande() {
    assert_eq!(claude(&[moi("Pousse-les"), t("Fait."), moi("<system-reminder>\nLa session a fini.\n</system-reminder>"), t("Tout est prêt.")]), deux("Pousse-les", "Tout est prêt."));
    assert_eq!(claude(&[moi("Avant"), t("Oui"), moi(json!([{ "type": "image" }])), t("Je vois.")]), deux("Une image", "Je vois."));
}
#[test]
fn une_question_posee_par_un_outil_se_lit_avec_ses_choix_jusqu_a_la_reponse() {
    let q = outil("q", "AskUserQuestion", json!({ "questions": [{ "question": "Quelle version ?", "options": [{ "label": "A", "description": "sobre" }, { "label": "B" }] }] }));
    assert_eq!(claude(&[moi("Va"), dit(&["Deux pistes.".into(), q.clone()])]), deux("Va", "Deux pistes.\n\n**Quelle version ?**\n- A : sobre\n- B"));
    assert_eq!(claude(&[moi("Va"), dit(&[q]), rendu("q", "ok"), t("Merci")]), deux("Va", "Merci"));
    assert_eq!(claude(&[moi("Va"), dit(&[outil("p", "ExitPlanMode", json!({ "plan": "# Plan" }))])]), deux("Va", "# Plan"));
}
#[test]
fn codex_et_antigravity() {
    let m = |role: &str, text: &str| json!({ "type": "response_item", "payload": { "type": "message", "role": role, "content": [{ "text": text }] } });
    assert_eq!(lire(&[m("user", "Fais-le"), m("user", "# AGENTS.md instructions"), m("user", "<environment_context>x</environment_context>"), m("assistant", "Je lis."), m("assistant", "Fait.")], "codex"), deux("Fais-le", "Fait."));
    assert_eq!(lire(&[m("user", "Va"), json!({ "payload": { "type": "function_call", "name": "request_user_input", "call_id": "c", "arguments": "{\"questions\":[{\"question\":\"On y va ?\"}]}" } })], "codex"), deux("Va", "**On y va ?**"));
    assert_eq!(lire(&[json!({ "type": "USER_INPUT", "content": "<USER_REQUEST>\nUn menu\n</USER_REQUEST>" }), json!({ "type": "PLANNER_RESPONSE", "content": "Voilà." })], "antigravity"), deux("Un menu", "Voilà."));
}
#[test]
fn un_long_journal_est_remonte_jusqu_a_la_demande_sans_journal_rien() {
    let gros = "z".repeat(50_000);
    let mut l = vec![moi("Loin")];
    for i in 0..30 { l.extend([dit(&[bash(&format!("g{i}"))]), rendu(&format!("g{i}"), &gros)]); }
    l.push(t("Fini"));
    assert_eq!(claude(&l), deux("Loin", "Fini"));
    assert!(derniere_reponse(&Dossier::neuf("lire").ici("absent"), "claude").is_none());
}
