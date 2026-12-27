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
    let c = demande_codex(commande, &json!({ "command": "\"C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe\" -Command \"npm test\"", "reason": "Vérifier" }), &Value::Null);
    assert_eq!((c.titre.as_str(), c.entier), ("Ton accord pour lancer : npm test", true));
    assert!(c.detail.find("powershell").unwrap() < c.detail.find("Vérifier").unwrap());
    assert!(!demande_codex(commande, &json!({ "command": "npm test", "additionalPermissions": { "network": true } }), &Value::Null).entier);
    assert_eq!(demande_codex("item/fileChange/requestApproval", &json!({}), &json!({ "changes": [{ "path": "C:\\p\\a.js", "diff": "+y" }] })).titre, "Ton accord pour modifier a.js");
}
/// L'agent écrit la commande : rien de ce qu'elle contient ne doit manquer sur une carte qui s'accepte d'un clic.
#[test]
fn la_carte_ne_cache_aucun_morceau_de_la_commande() {
    let codex = |c: &str| demande_codex("item/commandExecution/requestApproval", &json!({ "command": c }), &Value::Null);
    for (c, vu) in [(r#""C:\Program Files\PowerShell\7\pwsh.exe" -NoProfile -Command 'npm test'"#, "npm test"), (r#""C:\\Windows\\System32\\cmd.exe" /c "npm test""#, "npm test"), (r#""C:\Program Files\Git\bin\bash.exe" -lc 'echo "a"'"#, r#"echo "a""#)] {
        let d = codex(c);
        assert_eq!((d.titre, d.entier), (format!("Ton accord pour lancer : {vu}"), true), "{c}");
        assert!(d.detail.contains(c));
    }
    for c in [
        r#"powershell.exe -Command 'del C:\x; bash -lc "git status"'"#, // un deuxième lanceur, plus loin
        r#"C:\Windows\System32\cmd.exe /k del x\bash.exe -lc "git status""#,
        r#""C:\projet\bash.exe" -lc "git status""#, // un programme à lui, qui porte un nom connu
        r#""C:\Windows\..\projet\bash.exe" -lc "git status""#,
        r#"bash -lc "git status""#,
    ] {
        let d = codex(c);
        assert!(!d.entier || d.titre.ends_with(c), "{c} -> {}", d.titre);
    }
}
#[test]
fn les_caracteres_invisibles_se_voient_et_ne_s_acceptent_pas_d_un_clic() {
    for c in ["npm test \u{202e}tset", "npm\u{200b} test", "npm test \u{1b}[2K", "npm test\u{2028}del x", "npm test \u{e0041}", "npm test\rdel x", "npm\u{200d} test"] {
        let (a, b) = (demande_claude("Bash", &json!({ "command": c })), demande_codex("item/commandExecution/requestApproval", &json!({ "command": c }), &Value::Null));
        for d in [a, b] {
            assert!(!d.entier, "{c:?}");
            assert!(c.contains('\r') || d.detail.contains("⟨U+") && !d.detail.contains(c), "{c:?} -> {:?}", d.detail);
        }
    }
    let d = demande_claude("Write", &json!({ "file_path": "C:\\p\\a.md", "content": "Équipe 👩\u{200d}💻 prête\n\tfin" }));
    assert_eq!(d.detail, "C:\\p\\a.md\n\nÉquipe 👩\u{200d}💻 prête\n\tfin", "un texte ordinaire ne change pas");
}
