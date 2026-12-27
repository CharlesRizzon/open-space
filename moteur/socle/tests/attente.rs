//! Ce qu'un agent attend après avoir rendu la main.
use serde_json::{Value, json};
use socle::annonces::demande_en_attendant;
use socle::attente::*;

fn lance(nom: &str, input: Value) -> Value { json!({ "type": "assistant", "message": { "content": [{ "type": "tool_use", "id": "a", "name": nom, "input": input }] } }) }
fn rendu(r: Value, id: &str) -> Value { json!({ "type": "user", "toolUseResult": r, "message": { "content": [{ "type": "tool_result", "tool_use_id": id, "content": "ok" }] } }) }
fn avis(id: &str, statut: &str) -> String { format!("<task-notification>\n<task-id>{id}</task-id>\n{}</task-notification>", if statut.is_empty() { String::new() } else { format!("<status>{statut}</status>\n") }) }
fn fin() -> Value { json!({ "type": "assistant", "message": { "content": [{ "type": "text", "text": "Je reviens." }] } }) }
fn suivre(l: &[(i64, Value)]) -> Fond { let mut f = Fond::default(); for (t, e) in l { f.suivre(e, *t); } f }
fn et(mut l: Vec<(i64, Value)>, x: &[(i64, Value)]) -> Fond { l.extend_from_slice(x); suivre(&l) }
fn fond(commande: &str, quoi: &str) -> Vec<(i64, Value)> { vec![(1000, lance("Bash", json!({ "command": commande, "description": quoi, "run_in_background": true }))), (2000, rendu(json!({ "backgroundTaskId": "b1" }), "a")), (3000, fin())] }
fn essais() -> Vec<(i64, Value)> { fond("npm test", "Run the tests") }

#[test]
fn une_commande_en_arriere_plan_est_attendue_jusqu_a_sa_fin() {
    assert_eq!(suivre(&essais()).attendu(60_000, 0).unwrap().quoi, "Run the tests");
    for e in [json!({ "type": "queue-operation", "operation": "enqueue", "content": avis("b1", "completed") }), json!({ "type": "user", "message": { "content": avis("b1", "failed") } }), json!({ "type": "attachment", "attachment": { "type": "queued_command", "prompt": avis("b1", "completed") } })] {
        let mut f = et(essais(), &[(60_000, e)]);
        assert!(f.attendu(61_000, 0).is_some(), "il va reprendre la main"); assert!(f.attendu(90_000, 0).is_none());
        f.suivre(&fin(), 62_000); assert!(f.attendu(62_500, 0).is_none());
    }
    assert!(et(essais(), &[(60_000, json!({ "type": "queue-operation", "content": avis("autre", "completed") }))]).attendu(90_000, 0).is_some());
    assert!(et(essais(), &[(4000, rendu(json!({ "message": "Stopped", "task_id": "b1", "task_type": "local_bash" }), "z"))]).attendu(5000, 0).is_none(), "arrêtée par l'agent");
    assert!(suivre(&essais()).attendu(60_000, 50_000).is_none(), "morte avec la session précédente"); assert!(suivre(&essais()).attendu(3000 + LIMITE, 0).is_none());
}
#[test]
fn surveillance_et_reveil() {
    let m = vec![(1000, lance("Monitor", json!({ "command": "tail -f x", "description": "CI" }))), (2000, rendu(json!({ "taskId": "m1", "timeoutMs": 600_000, "persistent": false }), "a")), (3000, fin())];
    assert!(et(m.clone(), &[(4000, json!({ "type": "user", "message": { "content": avis("m1", "") } })), (5000, fin())]).attendu(60_000, 0).is_some(), "une nouvelle ne la termine pas"); assert!(suivre(&m).attendu(700_000, 0).is_none(), "expirée");
    let r = vec![(1000, lance("ScheduleWakeup", json!({ "delaySeconds": 600, "reason": "CI" }))), (3000, fin())];
    assert!(suivre(&r).attendu(500_000, 0).unwrap().reveil); assert!(suivre(&r).attendu(800_000, 0).is_none()); assert!(et(r, &[(4000, lance("ScheduleWakeup", json!({ "stop": true })))]).attendu(5000, 0).is_none());
}
#[test]
fn un_serveur_laisse_allume_n_est_pas_attendu() {
    assert!(suivre(&fond("npm run dev -- -p 3001", "")).attendu(60_000, 0).is_none());
    for (c, d) in [("npx next dev -p 3012", ""), ("PORT=3333 node dist/main > n.log", ""), ("python -m uvicorn src.main:app", ""), ("bash start.sh", "Restart local LiteLLM proxy"), ("node serveur.mjs", "")] { assert!(serveur(c, d), "{c}"); }
    for (c, d) in [("npm test", "Run the tests"), ("until curl localhost:8000; do sleep 2; done", "Wait for the server on port 8000"), ("gh pr checks 12 --watch --interval 30", ""), ("powershell -File Build.ps1", "Build the editor"), ("npx vitest run --watch=false", "")] { assert!(!serveur(c, d), "{c}"); }
}
#[test]
fn attendre_au_premier_plan() {
    assert!(patiente("sleep 300; tail x.log", "")); assert!(patiente("Start-Sleep -Seconds 90", "")); assert!(patiente("until grep ok x; do sleep 5; done", "Wait for the build"));
    assert!(!patiente("node x.js & sleep 5; curl localhost", "Check the page")); assert!(!patiente("npm test", "Run the tests"));
}
#[test]
fn attendre_un_travail_n_est_pas_une_question() {
    let d = |s| demande_en_attendant(s, false);
    assert!(!d("Tout est poussé.\n\nJ'attends la fin de la CI.")); assert!(d("La CI tourne.\n\nJ'attends ton accord pour publier.")); assert!(d("La CI tourne.\n\nJe publie ensuite ?"));
}
