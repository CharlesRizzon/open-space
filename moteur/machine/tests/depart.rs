use machine::depart::{Depart, Lien, arreter};
use machine::repondre::{Envoi, arguments};
use socle::js::maintenant;
use serde_json::json;

#[test]
fn sans_mode_automatique_codex_est_limite_au_dossier_du_projet() {
    let x = arguments(&Envoi { neuf: true, config: "[mcp_servers.unreal]\ncommand = \"x\"\n[mcp_servers.unreal.env]\nA = \"1\"\n[mcp_servers.\"a b\"]\n", ..Envoi::default() });
    assert_eq!(x[..3], ["app-server", "-c", "tools.update_plan.enabled=true"], "il peut tenir sa liste d'étapes");
    for r in ["sandbox_workspace_write.writable_roots=[]", "sandbox_workspace_write.exclude_tmpdir_env_var=true", "mcp_servers={\"unreal\"={enabled=false},\"a b\"={enabled=false}}"] { assert_eq!(x.iter().filter(|y| *y == r).count(), 1, "{r}"); }
}
#[test]
fn en_automatique_et_en_acces_complet_codex_garde_ses_outils() {
    let x = |mode| arguments(&Envoi { mode, config: "[mcp_servers.unreal]\ncommand = \"x\"\n", ..Envoi::default() });
    for m in ["auto", "danger-full-access"] { assert_eq!(x(m), ["app-server", "-c", "tools.update_plan.enabled=true"], "{m}"); }
    for m in ["read-only", "workspace-write"] { let x = x(m); assert!(x.iter().any(|y| y == "plugins") && x.iter().any(|y| y == "mcp_servers={\"unreal\"={enabled=false}}"), "{m} : {x:?}"); }
}
/// Codex accepte plusieurs écritures. Un serveur oublié resterait actif hors du bac à sable, un nom inconnu l'empêcherait de démarrer.
#[test]
fn aucun_serveur_mcp_n_echappe_a_la_coupure() {
    let mcp = |c: &str| arguments(&Envoi { neuf: true, config: c, ..Envoi::default() }).into_iter().filter(|x| x.starts_with("mcp_servers")).collect::<Vec<_>>();
    for c in ["[mcp_servers.\"x.y\"]\ncommand='c'", "[ mcp_servers . 'x.y' ]\ncommand='c'", "[mcp_servers]\n'x.y' = { command = 'c' }", "mcp_servers.'x.y'.command = 'c'", "\u{feff}[mcp_servers.'x.y']\r\ncommand='c'\r\n"] { assert_eq!(mcp(c), ["mcp_servers={\"x.y\"={enabled=false}}"], "{c}"); }
    for c in ["", "# [mcp_servers.x]", "a = \"\"\"\n[mcp_servers.x]\n\"\"\""] { assert!(mcp(c).is_empty(), "{c}"); }
}
#[test]
fn un_depart_relu_se_reecrit_a_l_identique() {
    for v in [
        json!({ "id": "codex:b", "t": 5, "pid": 7, "nom": "n", "projet": "p", "equipe": "codex", "dossier": "d", "sortie": "s", "etat": "cours", "direct": true }),
        json!({ "id": "codex:a", "t": 5, "pid": 0, "nom": "n", "projet": "p", "equipe": "codex", "dossier": "d", "lien": "", "sortie": "s", "etat": "fini", "connu": true, "reponse": true, "texte": "t", "echec": "e", "fin": 9, "mot": "m" }),
    ] { assert_eq!(Depart::lire(&v).unwrap().json().to_string(), v.to_string()); }
    assert_eq!(Depart::lire(&json!({ "id": "x" })), None);
}
#[test]
fn arreter_epargne_un_programme_qui_a_repris_le_numero_de_l_agent() {
    let mut p = std::process::Command::new("ping").args(["-n", "60", "127.0.0.1"]).stdout(std::process::Stdio::null()).spawn().unwrap();
    let lien = |t| -> Lien { Lien::new(Depart { id: "codex:x".into(), t, pid: p.id(), etat: "cours".into(), ..Depart::default() }.into()) };
    let (vieux, lui) = (lien(maintenant() - 3_600_000), lien(maintenant()));
    assert!(!arreter(&vieux));
    assert!(p.try_wait().unwrap().is_none(), "il tourne toujours");
    assert!(arreter(&lui));
    assert!(p.wait().is_ok());
}
