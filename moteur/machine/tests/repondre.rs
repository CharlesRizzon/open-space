use machine::repondre::{bac_codex, demande_claude, demande_codex, mode_claude};
use serde_json::{Value, json};

#[test]
fn jamais_plus_de_droits_que_la_conversation_ni_sans_limites() {
    assert_eq!(["default", "plan", "auto", "acceptEdits", "bypassPermissions", "nouveau", ""].map(mode_claude), ["manual", "plan", "auto", "acceptEdits", "acceptEdits", "manual", "manual"]);
    for (p, b) in [(r#"{"type":"read-only"}"#, "read-only"), (r#"{"type":"managed","entries":[{"access":"read"}]}"#, "read-only"), (r#"{"entries":[{"access":"read"},{"access":"write"}]}"#, "workspace-write"), (r#"{"type":"danger-full-access"}"#, "workspace-write"), ("", "read-only")] { assert_eq!(bac_codex(p), b, "{p}"); }
}
#[test]
fn une_demande_ne_s_accepte_sur_la_carte_que_si_elle_y_est_entiere() {
    let d = demande_claude("Bash", &json!({ "command": "npm test" }));
    assert_eq!((d.titre.as_str(), d.entier), ("Ton accord pour lancer : npm test", true));
    for c in ["npm test\nrm -rf /".to_string(), "a".repeat(200)] { let d = demande_claude("Bash", &json!({ "command": c })); assert!(!d.entier && d.detail.contains(&c)); }
    assert!(!demande_claude("Bash", &json!({ "command": "npm test", "dangerouslyDisableSandbox": true })).entier);
    let e = demande_claude("Edit", &json!({ "file_path": "C:\\p\\a.js", "old_string": "x", "new_string": "y" }));
    assert_eq!((e.titre.as_str(), e.entier), ("Ton accord pour modifier a.js", false));
    assert!(e.detail.contains("- x\n+ y"));
    let commande = "item/commandExecution/requestApproval";
    let c = demande_codex(commande, &json!({ "command": "\"C:\\W\\powershell.exe\" -Command \"npm test\"", "reason": "Vérifier" }), &Value::Null);
    assert_eq!((c.titre.as_str(), c.entier), ("Ton accord pour lancer : npm test", true));
    assert!(c.detail.find("powershell").unwrap() < c.detail.find("Vérifier").unwrap());
    assert!(!demande_codex(commande, &json!({ "command": "npm test", "additionalPermissions": { "network": true } }), &Value::Null).entier);
    assert_eq!(demande_codex("item/fileChange/requestApproval", &json!({}), &json!({ "changes": [{ "path": "C:\\p\\a.js", "diff": "+y" }] })).titre, "Ton accord pour modifier a.js");
}
