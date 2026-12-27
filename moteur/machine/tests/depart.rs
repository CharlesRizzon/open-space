use machine::depart::{Depart, reglages};
use serde_json::json;

#[test]
fn chaque_agent_est_limite_au_dossier_du_projet() {
    let c = reglages("claude", "x", "--dangerously-skip-permissions", "");
    let apres = |l: &[String], x: &str| l[l.iter().position(|y| y == x).unwrap() + 1].clone();
    assert_eq!((apres(&c, "--permission-mode").as_str(), apres(&c, "--permission-prompts").as_str()), ("acceptEdits", "none"));
    assert!(!c.iter().any(|x| x == "--dangerously-skip-permissions"), "le nom ne peut pas devenir un réglage");
    let x = reglages("codex", "", "", "[mcp_servers.unreal]\ncommand = \"x\"\n[mcp_servers.unreal.env]\nA = \"1\"\n[mcp_servers.\"a b\"]\n");
    assert_eq!((apres(&x, "-s").as_str(), x.last().unwrap().as_str()), ("workspace-write", "-"));
    for r in ["approval_policy=\"never\"", "sandbox_workspace_write.writable_roots=[]", "sandbox_workspace_write.exclude_tmpdir_env_var=true", "mcp_servers={\"unreal\"={enabled=false},\"a b\"={enabled=false}}"] { assert_eq!(x.iter().filter(|y| *y == r).count(), 1, "{r}"); }
}
/// Codex accepte plusieurs écritures. Un serveur oublié resterait actif hors du bac à sable, un nom inconnu l'empêcherait de démarrer.
#[test]
fn aucun_serveur_mcp_n_echappe_a_la_coupure() {
    let mcp = |c: &str| reglages("codex", "", "", c).into_iter().filter(|x| x.starts_with("mcp_servers")).collect::<Vec<_>>();
    for c in ["[mcp_servers.\"x.y\"]\ncommand='c'", "[ mcp_servers . 'x.y' ]\ncommand='c'", "[mcp_servers]\n'x.y' = { command = 'c' }", "mcp_servers.'x.y'.command = 'c'", "\u{feff}[mcp_servers.'x.y']\r\ncommand='c'\r\n"] { assert_eq!(mcp(c), ["mcp_servers={\"x.y\"={enabled=false}}"], "{c}"); }
    for c in ["", "# [mcp_servers.x]", "a = \"\"\"\n[mcp_servers.x]\n\"\"\""] { assert!(mcp(c).is_empty(), "{c}"); }
}
#[test]
fn un_depart_relu_se_reecrit_a_l_identique() {
    for v in [
        json!({ "id": "claude:a", "t": 5, "pid": 7, "nom": "n", "projet": "p", "equipe": "claude", "dossier": "d", "sortie": "s", "etat": "cours" }),
        json!({ "id": "codex:a", "t": 5, "pid": 0, "nom": "n", "projet": "p", "equipe": "codex", "dossier": "d", "lien": "", "sortie": "s", "etat": "fini", "connu": true, "reponse": true, "texte": "t", "echec": "e", "fin": 9, "mot": "m" }),
    ] { assert_eq!(Depart::lire(&v).unwrap().json().to_string(), v.to_string()); }
    assert_eq!(Depart::lire(&json!({ "id": "x" })), None);
}
