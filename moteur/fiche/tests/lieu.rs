//! Dans quel projet travaille une conversation ouverte sans choisir de dossier.
mod commun;
use commun::Dossier;
use fiche::lieu::{Detective, chemins, detective, dominant};
use serde_json::json;
use std::io::Write;

fn enquete() -> Detective {
    detective(|c| c.strip_prefix("D:\\Jeux\\").map_or(String::new(), |r| r.chars().take_while(|c| c.is_ascii_alphanumeric() || *c == '_').collect()))
}
fn claude(c: &str) -> String { format!("{}\n", json!({ "type": "assistant", "message": { "content": [{ "type": "tool_use", "name": "Bash", "input": { "command": c } }] } })) }
fn codex(c: &str) -> String { format!("{}\n", json!({ "type": "response_item", "payload": { "type": "custom_tool_call", "name": "exec", "input": c } })) }
fn lire(texte: &str, codex: bool) -> String { let d = Dossier::neuf("open-space-lieu"); enquete().lieu(&d.poser("j.jsonl", texte), codex, false) }

#[test]
fn les_chemins_sont_reconnus_sous_toutes_leurs_ecritures() {
    assert_eq!(chemins(r#"cd "D:\Jeux\Golem" && ls /d/Jeux/Golem; cat D:/Jeux/Golem/a.txt"#), ["D:\\Jeux\\Golem", "D:\\Jeux\\Golem", "D:\\Jeux\\Golem\\a.txt"]);
    assert_eq!(chemins(r"await eval(`ls D:\\\\Jeux\\\\Golem`)"), ["D:\\Jeux\\Golem"]);
    assert!(chemins("https://a.fr/d/Jeux/x src/d/Jeux").is_empty());
}
#[test]
fn on_ne_rattache_que_si_un_projet_domine_nettement_et_on_ne_change_pas_pour_un_rien() {
    let d = |l: &[(&str, u64)], gestes, actuel| dominant(&l.iter().map(|(p, n)| (p.to_string(), *n)).collect::<Vec<_>>(), gestes, actuel);
    assert_eq!((d(&[("A", 4)], 20, ""), d(&[("A", 5)], 20, ""), d(&[("A", 7), ("B", 6)], 20, "")), ("".into(), "A".into(), "".into()));
    assert_eq!((d(&[("A", 7), ("B", 6)], 20, "A"), d(&[("A", 5), ("B", 12)], 20, "A")), ("A".into(), "B".into()));
    assert_eq!((d(&[("A", 18)], 950, ""), d(&[("A", 18)], 180, "")), ("".into(), "A".into()), "seulement consulté");
    // un projet disparu empêche de trancher, sans être choisi
    assert_eq!((d(&[("?", 9)], 20, ""), d(&[("A", 6), ("?", 6)], 20, ""), d(&[("A", 6), ("?", 2)], 20, "")), ("".into(), "".into(), "A".into()));
}
#[test]
fn claude_et_codex_les_gestes_comptent_pas_les_messages() {
    assert_eq!(lire(&claude("ls D:/Jeux/Golem").repeat(5), false), "Golem");
    assert_eq!(lire(&codex("ls D:\\Jeux\\Golem").repeat(5), true), "Golem");
    assert_eq!(lire(&format!("{}\n", json!({ "type": "user", "message": { "content": "regarde D:\\Jeux\\Golem, \"tool_use\"" } })).repeat(9), false), "");
    assert_eq!(lire(&claude(&["D:/Jeux/Golem/a"; 9].join(" ; ")), false), "", "un seul geste, même répété");
}
#[test]
fn un_journal_qui_grandit_une_ligne_coupee_une_ligne_enorme() {
    let (d, e, l) = (Dossier::neuf("open-space-lieu"), enquete(), claude("ls D:/Jeux/Golem"));
    let f = d.poser("a.jsonl", l.repeat(4) + &l[..30]);
    assert_eq!(e.lieu(&f, false, false), "");
    std::fs::OpenOptions::new().append(true).open(&f).unwrap().write_all(&l.as_bytes()[30..]).unwrap();
    assert_eq!(e.lieu(&f, false, false), "Golem");
    let image = |n: usize| format!("{{\"type\":\"user\",\"image\":\"{}\"}}\n", "x".repeat(n * 1024 * 1024));
    assert_eq!(lire(&(l.repeat(3) + &image(9) + &l.repeat(2)), false), "Golem");
    let (g, e) = (d.poser("g.jsonl", l.repeat(3) + &image(34) + &l.repeat(2)), enquete());
    for _ in 0..4 { e.nouveau_releve(); e.lieu(&g, false, false); }
    assert_eq!(e.lieu(&g, false, false), "Golem");
}
