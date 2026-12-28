use machine::repondre::{bac_codex, demande_codex, detail_claude, reglage_codex, reprise_codex};
use serde_json::{Value, json};

#[test]
fn une_conversation_garde_son_mode() {
    for (p, b) in [(r#"{"type":"read-only"}"#, "read-only"), (r#"{"type":"managed","entries":[{"access":"read"}]}"#, "read-only"), (r#"{"entries":[{"access":"read"},{"access":"write"}]}"#, "workspace-write"), (r#"{"type":"danger-full-access"}"#, "danger-full-access"), (r#"{"type":"disabled"}"#, "danger-full-access"), ("", "read-only")] { assert_eq!(bac_codex(p), b, "{p}"); }
    let (lecture, ecriture) = (r#"{"type":"read-only"}"#, r#"{"type":"workspace-write"}"#);
    for (p, r, b) in [(lecture, "auto", "read-only"), (lecture, "danger-full-access", "read-only"), (ecriture, "auto", "auto"), (ecriture, "danger-full-access", "auto"), (ecriture, "workspace-write", "workspace-write"), (ecriture, "read-only", "workspace-write")] { assert_eq!(reprise_codex(p, r), b, "{p} {r}"); }
}
#[test]
fn une_nouvelle_prend_le_mode_choisi_dans_l_app() {
    let auto = "approvals_reviewer = \"auto_review\"";
    for (c, t, m) in [(Some("guardian-approvals"), "", "auto"), (Some("read-only"), auto, "read-only"), (Some("full-access"), "", "danger-full-access"), (Some("auto"), auto, "workspace-write"), (Some("nouveau"), auto, "workspace-write"), (Some("custom"), auto, "auto"), (None, auto, "auto"), (None, "", "workspace-write"), (None, "[illisible", "workspace-write"), (None, "sandbox_mode = \"danger-full-access\"\napproval_policy = \"never\"", "danger-full-access"), (None, "sandbox_mode = \"danger-full-access\"", "workspace-write"), (None, "sandbox_mode = \"read-only\"", "read-only")] { assert_eq!(reglage_codex(c, t), m, "{c:?} {t}"); }
}
#[test]
fn une_demande_ne_s_accepte_sur_la_carte_que_si_elle_y_est_entiere() {
    let commande = "item/commandExecution/requestApproval";
    let c = demande_codex(commande, &json!({ "command": "\"C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe\" -Command \"npm test\"", "reason": "Vérifier" }), &Value::Null);
    assert_eq!((c.titre.as_str(), c.entier), ("Ton accord pour lancer : npm test", true));
    assert!(c.detail.find("powershell").unwrap() < c.detail.find("Vérifier").unwrap());
    for c in ["npm test\nrm -rf /".to_string(), "a".repeat(200)] { let d = demande_codex(commande, &json!({ "command": c }), &Value::Null); assert!(!d.entier && d.detail.contains(&c)); }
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
        let d = demande_codex("item/commandExecution/requestApproval", &json!({ "command": c }), &Value::Null);
        assert!(!d.entier, "{c:?}");
        for d in [d.detail, detail_claude("Bash", &json!({ "command": c }))] { assert!(c.contains('\r') || d.contains("⟨U+") && !d.contains(c), "{c:?} -> {d:?}"); }
    }
    let d = detail_claude("Write", &json!({ "file_path": "C:\\p\\a.md", "content": "Équipe 👩\u{200d}💻 prête\n\tfin" }));
    assert_eq!(d, "C:\\p\\a.md\n\nÉquipe 👩\u{200d}💻 prête\n\tfin", "un texte ordinaire ne change pas");
}
#[test]
fn le_fil_montre_ce_que_claude_a_lance_ou_ecrit() {
    assert_eq!(detail_claude("Bash", &json!({ "command": "npm test", "dangerouslyDisableSandbox": true })), "npm test\n\nSans bac à sable.");
    assert_eq!(detail_claude("Edit", &json!({ "file_path": "C:\\p\\a.js", "old_string": "x", "new_string": "y" })), "C:\\p\\a.js\n\n- x\n+ y");
}
