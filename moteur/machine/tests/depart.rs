use machine::depart::{Depart, Lien, arreter};
use machine::repondre::{Envoi, arguments};
use socle::js::maintenant;
use serde_json::json;

#[test]
fn sans_mode_automatique_chaque_agent_est_limite_au_dossier_du_projet() {
    let c = arguments(&Envoi { neuf: true, equipe: "claude", nom: "--dangerously-skip-permissions", mode: "acceptEdits", ..Envoi::default() }, "x");
    let apres = |x: &str| c[c.iter().position(|y| y == x).unwrap() + 1].clone();
    assert_eq!((apres("--session-id").as_str(), apres("--permission-mode").as_str(), apres("--permission-prompts").as_str()), ("x", "acceptEdits", "host"));
    assert!(!c.iter().any(|x| x == "--dangerously-skip-permissions"), "le nom ne peut pas devenir un réglage");
    let s = arguments(&Envoi { equipe: "claude", de: "claude:vieux", nom: "n", mode: "plan", ..Envoi::default() }, "neuf");
    assert_eq!(s[1..7], ["--session-id", "neuf", "--resume", "vieux", "--fork-session", "--name=n"], "tenue par son app, elle continue à part");
    assert!(!c.iter().any(|x| x == "--model" || x == "--effort"), "sans choix, Claude décide");
    let m = arguments(&Envoi { neuf: true, equipe: "claude", mode: "auto", modele: "opus", effort: "max", ..Envoi::default() }, "x");
    assert_eq!(m[m.len() - 4..], ["--model", "opus", "--effort", "max"]);
    let x = arguments(&Envoi { neuf: true, equipe: "codex", config: "[mcp_servers.unreal]\ncommand = \"x\"\n[mcp_servers.unreal.env]\nA = \"1\"\n[mcp_servers.\"a b\"]\n", ..Envoi::default() }, "");
    assert_eq!(x[..3], ["app-server", "-c", "tools.update_plan.enabled=true"], "il peut tenir sa liste d'étapes");
    assert!(c.iter().any(|x| x == "--allowedTools=TaskCreate,TaskUpdate,TaskList,TaskGet"), "Claude aussi");
    for r in ["sandbox_workspace_write.writable_roots=[]", "sandbox_workspace_write.exclude_tmpdir_env_var=true", "mcp_servers={\"unreal\"={enabled=false},\"a b\"={enabled=false}}"] { assert_eq!(x.iter().filter(|y| *y == r).count(), 1, "{r}"); }
    let x = arguments(&Envoi { neuf: true, equipe: "codex", mode: "auto", config: "[mcp_servers.a]\n", ..Envoi::default() }, "");
    assert!(!x.iter().any(|y| y.starts_with("sandbox_workspace_write")) && x.iter().any(|y| y == "mcp_servers={\"a\"={enabled=false}}"), "en automatique, les mêmes dossiers que dans son app : {x:?}");
}
/// Codex accepte plusieurs écritures. Un serveur oublié resterait actif hors du bac à sable, un nom inconnu l'empêcherait de démarrer.
#[test]
fn aucun_serveur_mcp_n_echappe_a_la_coupure() {
    let mcp = |c: &str| arguments(&Envoi { neuf: true, equipe: "codex", config: c, ..Envoi::default() }, "").into_iter().filter(|x| x.starts_with("mcp_servers")).collect::<Vec<_>>();
    for c in ["[mcp_servers.\"x.y\"]\ncommand='c'", "[ mcp_servers . 'x.y' ]\ncommand='c'", "[mcp_servers]\n'x.y' = { command = 'c' }", "mcp_servers.'x.y'.command = 'c'", "\u{feff}[mcp_servers.'x.y']\r\ncommand='c'\r\n"] { assert_eq!(mcp(c), ["mcp_servers={\"x.y\"={enabled=false}}"], "{c}"); }
    for c in ["", "# [mcp_servers.x]", "a = \"\"\"\n[mcp_servers.x]\n\"\"\""] { assert!(mcp(c).is_empty(), "{c}"); }
}
#[test]
fn un_depart_relu_se_reecrit_a_l_identique() {
    for v in [
        json!({ "id": "claude:a", "t": 5, "pid": 7, "nom": "n", "projet": "p", "equipe": "claude", "dossier": "d", "sortie": "s", "etat": "cours", "direct": true }),
        json!({ "id": "codex:a", "t": 5, "pid": 0, "nom": "n", "projet": "p", "equipe": "codex", "dossier": "d", "lien": "", "sortie": "s", "etat": "fini", "connu": true, "reponse": true, "texte": "t", "echec": "e", "fin": 9, "mot": "m" }),
    ] { assert_eq!(Depart::lire(&v).unwrap().json().to_string(), v.to_string()); }
    assert_eq!(Depart::lire(&json!({ "id": "x" })), None);
}
#[test]
fn arreter_epargne_un_programme_qui_a_repris_le_numero_de_l_agent() {
    let mut p = std::process::Command::new("ping").args(["-n", "60", "127.0.0.1"]).stdout(std::process::Stdio::null()).spawn().unwrap();
    let lien = |t| -> Lien { Lien::new(Depart { id: "claude:x".into(), t, pid: p.id(), etat: "cours".into(), ..Depart::default() }.into()) };
    let (vieux, lui) = (lien(maintenant() - 3_600_000), lien(maintenant()));
    assert!(!arreter(&vieux));
    assert!(p.try_wait().unwrap().is_none(), "il tourne toujours");
    assert!(arreter(&lui));
    assert!(p.wait().is_ok());
}
