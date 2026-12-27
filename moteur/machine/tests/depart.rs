use machine::depart::Depart;
use machine::repondre::{Envoi, arguments};
use serde_json::json;

#[test]
fn chaque_agent_est_limite_au_dossier_du_projet() {
    let c = arguments(&Envoi { neuf: true, equipe: "claude", nom: "--dangerously-skip-permissions", mode: "acceptEdits", ..Envoi::default() }, "x");
    let apres = |x: &str| c[c.iter().position(|y| y == x).unwrap() + 1].clone();
    assert_eq!((apres("--session-id").as_str(), apres("--permission-mode").as_str(), apres("--permission-prompts").as_str()), ("x", "acceptEdits", "host"));
    assert!(!c.iter().any(|x| x == "--dangerously-skip-permissions"), "le nom ne peut pas devenir un réglage");
    let x = arguments(&Envoi { neuf: true, equipe: "codex", config: "[mcp_servers.unreal]\ncommand = \"x\"\n[mcp_servers.unreal.env]\nA = \"1\"\n[mcp_servers.\"a b\"]\n", ..Envoi::default() }, "");
    assert_eq!(x[0], "app-server");
    for r in ["sandbox_workspace_write.writable_roots=[]", "sandbox_workspace_write.exclude_tmpdir_env_var=true", "mcp_servers.unreal.enabled=false", "mcp_servers.\"a b\".enabled=false"] { assert_eq!(x.iter().filter(|y| *y == r).count(), 1, "{r}"); }
}
#[test]
fn un_depart_relu_se_reecrit_a_l_identique() {
    for v in [
        json!({ "id": "claude:a", "t": 5, "pid": 7, "nom": "n", "projet": "p", "equipe": "claude", "dossier": "d", "sortie": "s", "etat": "cours", "direct": true }),
        json!({ "id": "codex:a", "t": 5, "pid": 0, "nom": "n", "projet": "p", "equipe": "codex", "dossier": "d", "lien": "", "sortie": "s", "etat": "fini", "connu": true, "reponse": true, "texte": "t", "echec": "e", "fin": 9, "mot": "m" }),
    ] { assert_eq!(Depart::lire(&v).unwrap().json().to_string(), v.to_string()); }
    assert_eq!(Depart::lire(&json!({ "id": "x" })), None);
}
