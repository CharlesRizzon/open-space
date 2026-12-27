//! Où travaille vraiment une conversation ouverte sans choisir de dossier : le projet dont ses commandes et ses fichiers citent les chemins.
use crate::joints;
use socle::js::{self, Lire};
use socle::{antigravity, journal, motif};
use std::collections::HashMap;
use std::fs::File;
use std::sync::atomic::{AtomicI64, Ordering::Relaxed};
use std::sync::{Arc, Mutex, PoisonError};

// Pour rattacher : au moins cinq gestes, deux tiers de ceux qui citent un projet, et un dixième de tous (un projet seulement consulté ne compte pas).
const MINI: u64 = 5;
const PART: f64 = 2. / 3.;
const TOUS: f64 = 0.1;
const BLOC: usize = 4 * 1024 * 1024;
const PAR_RELEVE: i64 = 64 * 1024 * 1024;
const LIGNE_MAX: usize = 32 * 1024 * 1024;

/// Les chemins complets d'une commande, qu'ils soient écrits à la façon de Windows ou de Git Bash.
pub fn chemins(texte: &str) -> Vec<String> {
    let t = motif!(r"[\\/]+").remplace(texte, |_| "\\".into());
    motif!(r#"(?<![\w\\.])(?:([a-z]):|\\([a-z])(?=\\))(\\[^"'`<>|*?:;,\r\n]{2,200})"#, "i").toutes(&t).map(|m| format!("{}:{}", m.g(1).unwrap_or(m.t(2)).to_uppercase(), m.t(3))).collect()
}
/// `comptes` : projet -> gestes ; `gestes` : tous, avec ou sans projet. Une conversation déjà rattachée le reste tant que son projet garde la moitié : elle ne change pas d'îlot à chaque geste.
pub fn dominant(comptes: &[(String, u64)], gestes: u64, actuel: &str) -> String {
    let total: u64 = comptes.iter().map(|c| c.1).sum();
    let (mut nom, mut n) = ("", 0);
    for (p, k) in comptes { if *k > n && p != "?" { (nom, n) = (p, *k); } }
    let a = comptes.iter().find(|c| c.0 == actuel).map_or(0, |c| c.1);
    if a > 0 && a * 2 >= total && a as f64 >= gestes as f64 * TOUS / 2. { return actuel.into(); }
    if n >= MINI && n as f64 >= total as f64 * PART && n as f64 >= gestes as f64 * TOUS { nom.into() } else { String::new() }
}
fn outils(ligne: &[u8], codex: bool, agy: bool) -> Vec<String> { // les textes de chaque outil lancé dans cette ligne
    let Some(mut e) = js::json(ligne) else { return vec![] };
    if agy { e = antigravity::traduire(&e, "").into_iter().next().unwrap_or_default(); }
    if codex {
        let p = &e["payload"];
        return if matches!(p["type"].s(), "function_call" | "custom_tool_call") { vec![if p["arguments"].vrai() { &p["arguments"] } else { &p["input"] }.texte()] } else { vec![] };
    }
    if e["type"] != "assistant" { return vec![]; }
    e["message"]["content"].l().iter().filter(|b| b["type"] == "tool_use").map(|b| joints(&b["input"])).collect()
}

#[derive(Default)]
struct Vu { lu: u64, comptes: Vec<(String, u64)>, gestes: u64, projet: String, saute: bool }
type ProjetDe = Box<dyn Fn(&str) -> String + Send + Sync>;
pub struct Detective { projet_de: ProjetDe, vus: Mutex<HashMap<String, Arc<Mutex<Vu>>>>, reste: AtomicI64 }
/// `projet_de` : chemin -> projet, « ? » s'il a disparu ou changé de place (il compte dans le total, sans être choisi), ou vide.
pub fn detective(projet_de: impl Fn(&str) -> String + Send + Sync + 'static) -> Detective {
    Detective { projet_de: Box::new(projet_de), vus: Mutex::default(), reste: PAR_RELEVE.into() }
}
impl Detective {
    pub fn nouveau_releve(&self) { self.reste.store(PAR_RELEVE, Relaxed); }
    /// Les projets ont changé : tout est à relire.
    pub fn oublier(&self) { self.vus.lock().unwrap_or_else(PoisonError::into_inner).clear(); }
    /// Vide tant qu'on ne sait pas. Deux demandes sur le même journal passent l'une après l'autre.
    pub fn lieu(&self, fichier: &str, codex: bool, agy: bool) -> String {
        let v = {
            let mut vus = self.vus.lock().unwrap_or_else(PoisonError::into_inner);
            if vus.len() > 500 && !vus.contains_key(fichier) { vus.clear(); }
            vus.entry(fichier.into()).or_default().clone()
        };
        let mut v = v.lock().unwrap_or_else(PoisonError::into_inner);
        let _ = self.avancer(&mut v, fichier, codex, agy); // une erreur : au prochain relevé
        v.projet.clone()
    }
    fn avancer(&self, v: &mut Vu, fichier: &str, codex: bool, agy: bool) -> std::io::Result<()> {
        let f = File::open(fichier)?;
        let size = f.metadata()?.len();
        if size < v.lu { *v = Vu { projet: std::mem::take(&mut v.projet), ..Default::default() }; }
        let mut taille = BLOC;
        while v.lu < size && self.reste.load(Relaxed) > 0 {
            let b = journal::morceau(&f, v.lu, (taille as u64).min(size - v.lu) as usize)?;
            let n = b.len();
            if n == 0 { break; }
            self.reste.fetch_sub(n as i64, Relaxed);
            let fin = journal::fin_des_lignes(&b);
            if fin == 0 { // une ligne plus longue que le bloc, souvent une image
                if v.lu + n as u64 >= size && !v.saute && n < LIGNE_MAX { break; }
                if v.saute || n >= LIGNE_MAX { v.saute = true; v.lu += n as u64; taille = BLOC; } else { taille *= 2; }
                continue;
            }
            for l in b[..fin - 1].split(|c| *c == b'\n') {
                if std::mem::take(&mut v.saute) || !journal::contient(l, if codex { "_call\"" } else if agy { "\"tool_calls\"" } else { "\"tool_use\"" }) { continue; }
                for t in outils(l, codex, agy) {
                    v.gestes += 1;
                    let mut s: Vec<String> = vec![];
                    for c in chemins(&t) { let p = (self.projet_de)(&c); if !p.is_empty() && !s.contains(&p) { s.push(p); } }
                    if s.len() > 1 { s.retain(|p| p != "?"); }
                    for p in s { match v.comptes.iter_mut().find(|c| c.0 == p) { Some(c) => c.1 += 1, None => v.comptes.push((p, 1)) } }
                }
            }
            v.lu += fin as u64;
            taille = BLOC;
            if fin < n && v.lu + (n - fin) as u64 >= size { break; } // la dernière ligne n'est pas finie
        }
        if self.reste.load(Relaxed) > 0 { v.projet = dominant(&v.comptes, v.gestes, &v.projet); } // tout est lu : on peut trancher
        Ok(())
    }
}
