//! Lire les journaux des agents, qui grandissent pendant qu'on les lit.
use crate::js::{self, Lire};
use serde_json::Value;
use std::fs::File;
use std::io;
use std::os::windows::fs::FileExt;

/// Lit jusqu'à `n` octets à partir de `de`. Moins si le fichier s'arrête avant.
pub fn morceau(f: &File, de: u64, n: usize) -> io::Result<Vec<u8>> {
    let (mut b, mut lu) = (vec![0; n], 0);
    while lu < n {
        match f.seek_read(&mut b[lu..], de + lu as u64) {
            Ok(0) => break,
            Ok(k) => lu += k,
            Err(e) if e.raw_os_error() == Some(38) => break, // la fin du fichier
            Err(e) => return Err(e),
        }
    }
    b.truncate(lu);
    Ok(b)
}
/// La position après la dernière fin de ligne : ce qui suit n'est pas fini d'écrire.
pub fn fin_des_lignes(b: &[u8]) -> usize { b.iter().rposition(|c| *c == b'\n').map_or(0, |i| i + 1) }
/// Les lignes entières d'un bloc. Si le bloc commence au milieu du fichier, sa première ligne est coupée : `sauter` l'écarte.
pub fn lignes(b: &[u8], sauter: bool) -> impl Iterator<Item = &[u8]> {
    b[..fin_des_lignes(b)].split(|c| *c == b'\n').skip(sauter as usize).filter(|l| !l.is_empty())
}
pub fn contient(b: &[u8], mot: &str) -> bool { trouver(b, mot.as_bytes(), 0).is_some() }
pub fn trouver(b: &[u8], mot: &[u8], de: usize) -> Option<usize> { memchr::memmem::find(b.get(de..)?, mot).map(|i| de + i) }

/// Un message écrit par l'app ou par Claude lui-même, pas par l'utilisateur : la tâche continue.
pub fn du_systeme(e: &Value) -> bool { e["isMeta"].vrai() || e["isCompactSummary"].vrai() || e["origin"]["kind"] == "task-notification" }
/// L'heure d'une ligne, ou 0.
pub fn heure(e: &Value) -> i64 { js::date(e["timestamp"].s()) }

/// Le texte collé compte, pas ses balises.
pub fn sans_collage(s: &str) -> String { crate::motif!(r"<\/?pasted_content[^>]*>").remplace(s, |_| " ".into()) }
/// Ni les rappels de l'app, ni ses résumés automatiques.
pub fn sans_rappels(s: &str) -> String {
    let s = sans_collage(s);
    let t = crate::motif!(r"<([a-z][\w-]*)>[\s\S]*?<\/\1>").remplace(&s, |_| " ".into());
    let t = js::net(&t);
    if t.starts_with("This session is being continued from a previous conversation") { String::new() } else { t.into() }
}
