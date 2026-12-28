//! Lire les journaux des agents, qui grandissent pendant qu'on les lit.
use crate::js::{self, Lire};
use serde_json::Value;
use std::collections::HashMap;
use std::fs::File;
use std::io::{self, Read, Seek};
use std::os::windows::fs::FileExt;
use std::sync::{Arc, LazyLock, Mutex, PoisonError};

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

// ---------- Journaux compressés ----------
// Codex compresse une conversation au bout d'une semaine environ : « x.jsonl » devient « x.jsonl.zst », et sa base garde l'ancien nom.
// Une fois ouverte, elle peut faire des gigaoctets : on n'en garde que les deux bouts, en mémoire, sans rien écrire.
const BOUT: usize = 8 << 20;
struct Bouts { taille: u64, tete: Vec<u8>, queue: Vec<u8> }
pub struct Ouvert(Forme);
enum Forme { Clair(File, u64), Compresse(Arc<Bouts>) }
impl Ouvert {
    pub fn taille(&self) -> u64 { match &self.0 { Forme::Clair(_, t) => *t, Forme::Compresse(b) => b.taille } }
    /// Comme `morceau`. Compressé, seuls ses 8 premiers et ses 8 derniers Mo se lisent : une erreur pour le reste.
    pub fn morceau(&self, de: u64, n: usize) -> io::Result<Vec<u8>> {
        let b = match &self.0 { Forme::Clair(f, _) => return morceau(f, de, n), Forme::Compresse(b) => b };
        let (de, a) = (de.min(b.taille), de.saturating_add(n as u64).min(b.taille));
        let queue = b.taille - b.queue.len() as u64;
        if a <= b.tete.len() as u64 { Ok(b.tete[de as usize..a as usize].into()) }
        else if de >= queue { Ok(b.queue[(de - queue) as usize..(a - queue) as usize].into()) }
        else { Err(io::Error::new(io::ErrorKind::Unsupported, "le milieu d'un journal compressé n'est pas gardé")) }
    }
}
/// Le fichier qui contient vraiment ce journal : lui-même, ou sa version compressée.
pub fn reel(fichier: &str) -> String {
    let z = format!("{fichier}.zst");
    if !std::path::Path::new(fichier).exists() && std::path::Path::new(&z).exists() { z } else { fichier.into() }
}
pub fn ouvrir(fichier: &str) -> io::Result<Ouvert> {
    match File::open(fichier) {
        Ok(f) => { let t = f.metadata()?.len(); Ok(Ouvert(Forme::Clair(f, t))) }
        Err(e) if e.kind() == io::ErrorKind::NotFound => decompresser(&format!("{fichier}.zst")).map(|b| Ouvert(Forme::Compresse(b))),
        Err(e) => Err(e),
    }
}
/// Le début d'un journal, sans décompresser la suite.
pub fn entame(fichier: &str, n: usize) -> io::Result<Vec<u8>> {
    match File::open(fichier) {
        Ok(f) => morceau(&f, 0, n),
        Err(e) if e.kind() == io::ErrorKind::NotFound => { let mut b = vec![]; zstd::Decoder::new(File::open(format!("{fichier}.zst"))?)?.take(n as u64).read_to_end(&mut b)?; Ok(b) }
        Err(e) => Err(e),
    }
}
/// Tout un journal à partir de `de`, pour le lire d'une traite. `UnexpectedEof` : il est plus court que ça.
pub fn suite(fichier: &str, de: u64) -> io::Result<Box<dyn Read>> {
    match File::open(fichier) {
        Ok(mut f) => { f.seek(io::SeekFrom::Start(de))?; Ok(Box::new(f)) }
        Err(e) if e.kind() == io::ErrorKind::NotFound => {
            let mut d = zstd::Decoder::new(File::open(format!("{fichier}.zst"))?)?;
            if io::copy(&mut d.by_ref().take(de), &mut io::sink())? < de { return Err(io::ErrorKind::UnexpectedEof.into()); }
            Ok(Box::new(d))
        }
        Err(e) => Err(e),
    }
}
type Garde = Arc<Mutex<Option<(u64, Arc<Bouts>)>>>;
static OUVERTS: LazyLock<Mutex<HashMap<String, Garde>>> = LazyLock::new(Mutex::default); // les derniers seulement : ce qu'on en tire est gardé ailleurs
fn decompresser(fichier: &str) -> io::Result<Arc<Bouts>> {
    let f = File::open(fichier)?;
    let taille = f.metadata()?.len();
    let garde = {
        let mut m = OUVERTS.lock().unwrap_or_else(PoisonError::into_inner);
        if m.len() >= 3 && !m.contains_key(fichier) { m.clear(); }
        m.entry(fichier.into()).or_default().clone()
    };
    let mut garde = garde.lock().unwrap_or_else(PoisonError::into_inner); // la page redemande sans attendre : un seul travail pour toutes ses demandes
    if let Some((t, b)) = garde.as_ref() && *t == taille { return Ok(b.clone()); }
    let (mut d, mut b, mut bloc) = (zstd::Decoder::new(f)?, Bouts { taille: 0, tete: vec![], queue: vec![] }, vec![0; 1 << 20]);
    loop {
        let n = d.read(&mut bloc)?;
        if n == 0 { break; }
        b.taille += n as u64;
        b.tete.extend_from_slice(&bloc[..n.min(BOUT - b.tete.len())]);
        b.queue.extend_from_slice(&bloc[..n]);
        if b.queue.len() >= 2 * BOUT { b.queue.drain(..b.queue.len() - BOUT); }
    }
    b.queue.drain(..b.queue.len().saturating_sub(BOUT));
    let b = Arc::new(b);
    *garde = Some((taille, b.clone()));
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
