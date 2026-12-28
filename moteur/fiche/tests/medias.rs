//! Les photos et vidéos d'une conversation : lesquelles on retient, et ce que la page peut lire.
mod commun;
use commun::{Dossier, date};
use fiche::medias::{Source, cites, medias, servir};
use serde_json::{Value, json};
use std::fs::File;
use std::io::{Read, Write};
use std::time::{Duration, SystemTime};

struct Banc { d: Dossier, t: i64 }
impl Banc {
    fn neuf() -> Banc { Banc { d: Dossier::neuf("open space-medias"), t: socle::js::maintenant() - 60_000 } }
    /// `vieux` : daté d'avant la conversation.
    fn fichier(&self, nom: &str, vieux: bool) -> String {
        let f = self.d.poser(nom, format!("contenu {nom}"));
        if vieux { File::options().write(true).open(&f).unwrap().set_modified(SystemTime::now() - Duration::from_secs(9060)).unwrap(); }
        f
    }
    fn e(&self, sorte: &str, content: Value, s: i64) -> String { format!("{}\n", json!({ "type": sorte, "timestamp": date(self.t + s * 1000), "cwd": self.d.0, "message": { "content": content } })) }
    fn outil(&self, nom: &str, input: Value, s: i64) -> String { self.e("assistant", json!([{ "type": "tool_use", "name": nom, "input": input }]), s) }
    fn resultat(&self, content: &str, s: i64) -> String { self.e("user", json!([{ "type": "tool_result", "content": content }]), s) }
}
fn noms(f: &str, codex: bool, dossiers: &[String]) -> Vec<String> { medias(&[Source { fichier: f.into(), codex, ..Default::default() }], dossiers)["medias"].as_array().unwrap().iter().map(|m| m["nom"].as_str().unwrap().into()).collect() }

#[test]
fn les_chemins_sont_reconnus_sous_toutes_leurs_ecritures() {
    for (t, attendu) in [
        (r#"cp "D:\Mes Images\a b.png" x"#, r"D:\Mes Images\a b.png"), ("ffmpeg -i /d/film/x.mp4", r"D:\film\x.mp4"), ("![vue](</D:/Jeux/ma vue.png>)", r"D:\Jeux\ma vue.png"), (r#""file:///D:/Mes%20Jeux/a.png""#, r"D:\Mes Jeux\a.png"),
        (r#"S="D:/x y"; magick $S/a.png b.jpg"#, r"D:\x y\a.png"), (r#"S="D:/x y"; magick $S/a.png b.jpg"#, r"C:\p\b.jpg"), ("cd D:/film && ffmpeg -i in.mov", r"D:\film\in.mov"), (r"cat /c/Open\ Space/i.webp", r"C:\Open Space\i.webp"),
    ] { let c = cites(t, "C:\\p"); assert!(c.iter().any(|f| f == attendu), "{t} -> {c:?}"); }
}
#[test]
fn ni_adresse_web_ni_chemin_reseau_ni_motif() {
    let tous: Vec<String> = ["curl https://site.fr/a.png", r"type \\serveur\partage\a.png", "cat \"//serveur/partage/a.png\"", "ls *.png"].iter().flat_map(|t| cites(t, "C:\\p")).collect();
    assert!(tous.iter().all(|f| f.as_bytes()[0].is_ascii_alphabetic() && &f[1..3] == ":\\"), "{tous:?}");
    assert!(cites("rien ici", "C:\\p").is_empty());
}
#[test]
fn claude_on_garde_ce_qui_existe_et_que_l_agent_a_touche_le_plus_recent_d_abord() {
    let b = Banc::neuf();
    let lue = b.fichier("lue.png", true);
    for (n, vieux) in [("neuve.png", false), ("vieille.png", true), ("logo.svg", true), ("film.mp4", false), ("mcp-Claude_Browser-blob-1-a.png", false)] { b.fichier(n, vieux); }
    let f = b.d.poser("1.jsonl", [
        b.outil("Read", json!({ "file_path": lue }), 0), b.outil("Bash", json!({ "command": "python rendu.py" }), 1), b.resultat("neuve.png vieille.png disparue.png", 2),
        b.outil("Write", json!({ "file_path": b.d.ici("page.html"), "content": "<img src=\"logo.svg\">" }), 3), b.outil("Bash", json!({ "command": format!("cp a \"{}\"", b.d.ici("film.mp4")) }), 4),
        b.resultat(&format!("vu {}", b.d.ici("mcp-Claude_Browser-blob-1-a.png")), 5),
    ].concat());
    assert_eq!(noms(&f, false, &[]), ["film.mp4", "neuve.png", "lue.png", "Capture du navigateur"]);
    b.fichier("suite.jpg", false);
    File::options().append(true).open(&f).unwrap().write_all(b.outil("SendUserFile", json!({ "files": ["suite.jpg"] }), 9).as_bytes()).unwrap();
    assert_eq!(noms(&f, false, &[])[0], "suite.jpg", "la suite du journal est lue");
    std::fs::remove_file(b.d.ici("film.mp4")).unwrap();
    assert!(!noms(&f, false, &[]).contains(&"film.mp4".into()));
}
#[test]
fn une_liste_de_dossier_ne_compte_pas() {
    let b = Banc::neuf();
    let l: Vec<String> = (0..20).map(|i| { let n = format!("img{i}.png"); b.fichier(&n, false); n }).collect();
    assert!(noms(&b.d.poser("1.jsonl", b.outil("Bash", json!({ "command": "ls" }), 0) + &b.resultat(&l.join("\n"), 1)), false, &[]).is_empty());
}
#[test]
fn codex_images_regardees_commandes_messages_et_images_fabriquees() {
    let b = Banc::neuf();
    let x = |item: Value, s: i64| format!("{}\n", json!({ "type": "event_msg", "timestamp": date(b.t + s * 1000), "payload": { "type": "item_completed", "item": item } }));
    let url = |f: &str| format!("file:///{}", f.replace('\\', "/").replace(' ', "%20"));
    let (vue, dite) = (b.fichier("vue.png", true), b.fichier("dite.png", true));
    b.fichier("sous/rendu.webm", false);
    b.fichier("fabrique/exec-1.png", false);
    let f = b.d.poser("1.jsonl", [
        x(json!({ "type": "ImageView", "path": url(&vue) }), 1), x(json!({ "type": "CommandExecution", "command": ["pwsh", "-Command", "ffmpeg -i a sous/rendu.webm"], "cwd": url(&b.d.ici("")) }), 2),
        x(json!({ "type": "AgentMessage", "content": [{ "type": "Text", "text": format!("Voici [la vue](</{}>)", dite.replace('\\', "/")) }] }), 3),
    ].concat());
    assert_eq!(noms(&f, true, &[]), ["dite.png", "rendu.webm", "vue.png"]);
    assert!(noms(&f, true, &[b.d.ici("fabrique")]).contains(&"exec-1.png".into()));
}
#[test]
fn la_page_ne_lit_que_ce_qu_on_lui_a_montre_en_entier_ou_par_morceaux() {
    let b = Banc::neuf();
    let f = b.fichier("a.mp4", false);
    let j = b.d.poser("1.jsonl", b.outil("Read", json!({ "file_path": f }), 0));
    let m = medias(&[Source { fichier: j, ..Default::default() }], &[]);
    let cle = m["medias"][0]["cle"].as_str().unwrap();
    let lire = |range| {
        let e = servir(cle, range);
        let mut s = String::new();
        if let Some(f) = e.fichier { f.take(e.longueur).read_to_string(&mut s).unwrap(); }
        let de = |n: &str| e.entetes.iter().find(|h| h.0 == n).map_or(String::new(), |h| h.1.clone());
        (e.statut, de("Content-Type"), de("Content-Range"), s)
    };
    let v = || "video/mp4".to_string();
    assert_eq!(lire(None), (200, v(), "".into(), "contenu a.mp4".into()));
    assert_eq!(lire(Some("bytes=8-")), (206, v(), "bytes 8-12/13".into(), "a.mp4".into()));
    assert_eq!(lire(Some("bytes=-3")), (206, v(), "bytes 10-12/13".into(), "mp4".into()));
    assert_eq!(lire(Some("bytes=99-")), (416, v(), "bytes */13".into(), "".into()));
    assert!(servir(cle, None).entetes.iter().any(|h| h.0 == "Content-Security-Policy" && h.1.starts_with("sandbox;")));
    assert_eq!((servir(&f, None).statut, servir("", None).statut), (404, 404));
}
#[test]
fn plusieurs_demandes_a_la_fois_voient_la_meme_chose() {
    let b = Banc::neuf();
    let f = b.fichier("a.png", false);
    let j = b.d.poser("1.jsonl", b.outil("Read", json!({ "file_path": f }), 0).repeat(500));
    let l: Vec<Value> = std::thread::scope(|s| (0..8).map(|_| s.spawn(|| medias(&[Source { fichier: j.clone(), ..Default::default() }], &[]))).collect::<Vec<_>>().into_iter().map(|t| t.join().unwrap()).collect());
    assert!(l[0]["total"] == 1 && l.iter().all(|m| *m == l[0]));
}
#[test]
fn un_journal_compresse_en_cours_de_route_garde_ses_images_et_la_suite() {
    let b = Banc::neuf();
    let vue = |n: &str, s: i64| format!("{}\n", json!({ "type": "event_msg", "timestamp": date(b.t + s * 1000), "payload": { "type": "item_completed", "item": { "type": "ImageView", "path": b.fichier(n, true) } } }));
    let (avant, longue, apres) = (vue("a.png", 1), format!("{{\"x\":\"{}\"}}\n", "y".repeat(9 << 20)), vue("b.png", 2));
    let f = b.d.poser("1.jsonl", &avant);
    assert_eq!(noms(&f, true, &[]), ["a.png"]);
    std::fs::write(format!("{f}.zst"), zstd::encode_all((avant + &longue + &apres).as_bytes(), 1).unwrap()).unwrap();
    std::fs::remove_file(&f).unwrap();
    for _ in 0..2 { assert_eq!(noms(&f, true, &[]), ["b.png", "a.png"]); }
    std::fs::write(format!("{f}.zst"), zstd::encode_all(vue("c.png", 3).as_bytes(), 1).unwrap()).unwrap(); // plus court que ce qui était lu : repris du début
    assert_eq!(noms(&f, true, &[]), ["c.png"]);
}
