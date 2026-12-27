//! Le journal d'Antigravity se lit comme celui de Claude.
use serde_json::{Value, json};
use socle::antigravity::traduire;

const H: &str = "2026-12-27T10:00:00Z";
fn dit(n: i64, content: &str, appels: Value) -> Value { json!({ "step_index": n, "source": "MODEL", "type": "PLANNER_RESPONSE", "status": "DONE", "created_at": H, "content": content, "tool_calls": appels }) }
#[test]
fn son_journal_se_lit_comme_celui_de_claude() {
    let u = &traduire(&json!({ "step_index": 0, "type": "USER_INPUT", "created_at": H, "content": "<USER_REQUEST>\nAjoute un menu\n</USER_REQUEST>\n<ADDITIONAL_METADATA>\nheure\n</ADDITIONAL_METADATA>" }), "")[0];
    assert_eq!(u["message"]["content"], "Ajoute un menu", "sans ce que l'app ajoute");
    let a = &traduire(&dit(1, "Je regarde.", json!([{ "name": "read_file", "args": { "Path": "C:\\x\\a.js" } }, { "name": "run_command", "args": { "CommandLine": "npm test", "toolSummary": "Compile le jeu" } }])), "")[0];
    assert_eq!(a["message"]["stop_reason"], "tool_use");
    let blocs: Vec<Value> = a["message"]["content"].as_array().unwrap().iter().map(|b| json!([b["type"], b["name"], b["id"]])).collect();
    assert_eq!(blocs, [json!(["text", null, null]), json!(["tool_use", "Read", "2"]), json!(["tool_use", "PowerShell", "3"])]);
    let r = &traduire(&json!({ "step_index": 3, "type": "GENERIC", "status": "DONE", "created_at": H, "content": "raté", "exit_code": 1 }), "")[0]["message"]["content"][0];
    assert_eq!((&r["tool_use_id"], &r["is_error"]), (&json!("3"), &json!(true)));
    assert_eq!(traduire(&dit(4, "Fini.", json!([])), "")[0]["message"]["stop_reason"], "end_turn"); assert_eq!(traduire(&json!({ "type": "INCONNU", "created_at": H }), "")[0]["type"], "system");
}
