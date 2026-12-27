//! Des journaux inventés, dans un dossier jetable.
#![allow(dead_code)]
use serde_json::{Value, json};
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU32, Ordering};

pub const P: &str = "C:\\Projets\\Demo";
pub struct Dossier(pub PathBuf);
impl Dossier {
    pub fn neuf(nom: &str) -> Dossier {
        static N: AtomicU32 = AtomicU32::new(0); // l'heure ne suffit pas : deux essais lancés ensemble recevaient parfois le même dossier
        let d = std::env::temp_dir().join(format!("{nom}-{}-{:x}-{}", std::process::id(), std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_nanos(), N.fetch_add(1, Ordering::Relaxed)));
        fs::create_dir_all(&d).unwrap();
        Dossier(fs::canonicalize(&d).unwrap().to_string_lossy().trim_start_matches(r"\\?\").into())
    }
    pub fn ici(&self, nom: &str) -> String { self.0.join(nom).to_string_lossy().into() }
    pub fn poser(&self, nom: &str, contenu: impl AsRef<[u8]>) -> String {
        let f = self.ici(nom);
        fs::create_dir_all(Path::new(&f).parent().unwrap()).unwrap();
        fs::write(&f, contenu).unwrap();
        f
    }
    /// Une ligne par seconde. Un texte seul est écrit tel quel : une ligne abîmée.
    pub fn journal(&self, nom: &str, l: &[Value]) -> String {
        let s: String = l.iter().enumerate().map(|(i, x)| if let Some(s) = x.as_str() { format!("{s}\n") } else {
            let mut e = json!({ "timestamp": date(1_700_000_000_000 + i as i64 * 1000) });
            e.as_object_mut().unwrap().extend(x.as_object().unwrap().clone());
            format!("{e}\n")
        }).collect();
        self.poser(nom, s)
    }
}
impl Drop for Dossier { fn drop(&mut self) { let _ = fs::remove_dir_all(&self.0); } }
/// `new Date(ms).toISOString()`
pub fn date(ms: i64) -> String {
    let (j, s) = (ms.div_euclid(86_400_000), ms.rem_euclid(86_400_000));
    let z = j + 719_468;
    let (ere, je) = (z.div_euclid(146_097), z.rem_euclid(146_097));
    let ae = (je - je / 1460 + je / 36524 - je / 146_096) / 365;
    let ja = je - (365 * ae + ae / 4 - ae / 100);
    let mp = (5 * ja + 2) / 153;
    let (jour, mois) = (ja - (153 * mp + 2) / 5 + 1, if mp < 10 { mp + 3 } else { mp - 9 });
    format!("{:04}-{mois:02}-{jour:02}T{:02}:{:02}:{:02}.{:03}Z", ae + ere * 400 + (mois <= 2) as i64, s / 3_600_000, s / 60_000 % 60, s / 1000 % 60, s % 1000)
}
pub fn moi(texte: &str) -> Value { json!({ "type": "user", "cwd": P, "message": { "role": "user", "content": texte } }) }
pub fn dit(texte: &str) -> Value { json!({ "type": "assistant", "message": { "content": [{ "type": "text", "text": texte }] } }) }
pub fn outil(id: &str, nom: &str, input: Value) -> Value { json!({ "type": "assistant", "message": { "content": [{ "type": "tool_use", "id": id, "name": nom, "input": input }] } }) }
pub fn rendu(id: &str, content: &str, x: Value, erreur: bool) -> Value {
    json!({ "type": "user", "cwd": P, "message": { "role": "user", "content": [{ "type": "tool_result", "tool_use_id": id, "content": content, "is_error": erreur }] }, "toolUseResult": x })
}
pub fn ok(id: &str) -> Value { rendu(id, "ok", json!({}), false) }
pub fn sous(nom: &str) -> String { format!("{P}\\{nom}") }
