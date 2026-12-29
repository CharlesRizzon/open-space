//! À quel projet appartient un dossier. Le projet est le premier dossier sous un dossier de rangement ; un sous-dossier ou une copie de travail reste dans son projet.
use serde_json::{Value, json};
use socle::js::{self, Lire};
use socle::motif;
use std::collections::HashMap;
use std::sync::{Mutex, MutexGuard, RwLock};
use std::time::{Duration, Instant};

pub const HORS: &str = "Hors projet";
#[derive(Clone, Debug, PartialEq)]
pub struct Ajout { pub nom: String, pub dossier: String, pub t: i64 }
/// Les projets ajoutés à la main : tout ce que contient leur dossier est à eux, même sous un dossier de rangement.
static AJOUTS: RwLock<Vec<Ajout>> = RwLock::new(vec![]);
static MEMES: Mutex<Option<HashMap<String, String>>> = Mutex::new(None); // même projet écrit avec une autre casse : une seule équipe
static CITES: Mutex<Option<HashMap<String, Cite>>> = Mutex::new(None);
/// Un dossier cité : son projet et son vrai chemin, vides s'il n'est pas là. Il peut être créé juste après : son absence se revérifie.
#[derive(Clone)]
struct Cite { projet: String, dossier: String, vu: Instant }
const ABSENT: Duration = Duration::from_secs(2);
fn tenir<T: Default>(m: &Mutex<Option<T>>) -> MutexGuard<'_, Option<T>> { let mut g = m.lock().unwrap_or_else(|e| e.into_inner()); g.get_or_insert_default(); g }

pub fn ajouts() -> Vec<Ajout> { AJOUTS.read().unwrap_or_else(|e| e.into_inner()).clone() }
pub fn changer_ajouts(f: impl FnOnce(&mut Vec<Ajout>)) { f(&mut AJOUTS.write().unwrap_or_else(|e| e.into_inner())); *tenir(&CITES) = None; }
pub fn lire_ajouts(l: &Value) { changer_ajouts(|a| *a = l.l().iter().filter(|x| x["nom"].vrai() && x["dossier"].vrai()).map(|x| Ajout { nom: x["nom"].texte(), dossier: x["dossier"].texte(), t: x["t"].n() }).collect()) }
pub fn ajouts_json() -> Value { ajouts().iter().map(|a| json!({ "nom": a.nom, "dossier": a.dossier, "t": a.t })).collect() }

pub fn de_rangement(d: &str) -> bool { motif!(r"^(documents|desktop|bureau|dev|unreal|unreal projects|chatgpt|projects|projets|repos|code|github)$", "i").test(d) }
pub fn net(cwd: &str) -> String { cwd.strip_prefix(r"\\?\").unwrap_or(cwd).replace('/', "\\").trim_end_matches('\\').to_string() }
fn sous(p: &str, d: &str) -> bool { p.strip_prefix(d).is_some_and(|r| r.is_empty() || r.starts_with('\\')) }
fn ajout_de(cwd: &str) -> Option<Ajout> { // le plus précis gagne
    let p = net(cwd).to_lowercase();
    if p.is_empty() { return None; }
    let l = AJOUTS.read().unwrap_or_else(|e| e.into_inner());
    l.iter().filter(|a| sous(&p, &a.dossier.to_lowercase())).fold(None, |r: Option<&Ajout>, a| if r.is_none_or(|r| a.dossier.len() > r.dossier.len()) { Some(a) } else { r }).cloned()
}
fn rang(l: &[&str]) -> Option<usize> { let mut i = l.iter().position(|d| de_rangement(d))?; while i < l.len() && de_rangement(l[i]) { i += 1; } Some(i) }
/// Le dossier du projet lui-même, sans ses sous-dossiers.
pub fn racine(cwd: &str) -> Option<String> {
    if let Some(a) = ajout_de(cwd) { return Some(a.dossier); }
    if projet(cwd) == HORS { return None; }
    let n = net(cwd);
    let l: Vec<&str> = n.split('\\').collect();
    Some(match rang(&l) { None => l.join("\\"), Some(i) => l[..(i + 1).min(l.len())].join("\\") })
}
pub fn projet(cwd: &str) -> String {
    let p = net(cwd);
    if let Some(a) = ajout_de(&p) { return a.nom; }
    if p.is_empty() || motif!(r"\\(scratch-workspaces|Temp|AppData)\\|\\Documents\\Codex(\\|$)", "i").test(&format!("{p}\\")) || p.to_lowercase() == js::chez_moi().to_lowercase() { return HORS.into(); }
    let l: Vec<&str> = p.split('\\').collect();
    let i = rang(&l).unwrap_or(l.len() - 1);
    let Some(d) = l.get(i).filter(|d| !d.is_empty() && !motif!(r"^[a-z]:$", "i").test(d)) else { return HORS.into() };
    let nom = if i > 0 && d.eq_ignore_ascii_case("pro") && l[i - 1].eq_ignore_ascii_case("dev") { format!("{} Pro", l[i - 1].to_uppercase()) } else { d.to_string() };
    tenir(&MEMES).as_mut().unwrap().entry(nom.to_lowercase()).or_insert(nom).clone()
}
/// Un essai lancé dans le dossier temporaire de Windows, souvent par un autre agent : ni un projet, ni un travail à suivre.
pub fn jetable(cwd: &str) -> bool { ajout_de(cwd).is_none() && motif!(r"\\AppData\\Local\\Temp\\", "i").test(&format!("{}\\", net(cwd))) }
/// Le vrai chemin d'un dossier, avec sa casse.
fn reel(d: &str) -> Option<String> {
    let c = std::fs::canonicalize(d).ok().filter(|c| c.is_dir())?.to_string_lossy().into_owned();
    Some(c.strip_prefix(r"\\?\UNC\").map(|r| format!(r"\\{r}")).unwrap_or_else(|| net(&c)))
}
/// Le dossier d'un projet connu seulement par les chemins que ses conversations citent.
pub fn dossier_cite(nom: &str) -> Option<String> { tenir(&CITES).as_ref()?.values().filter(|c| c.projet == nom).filter_map(|c| racine(&c.dossier)).min() }
/// Le projet dont parle un chemin lu dans une commande : vide s'il ne dit rien, « ? » s'il ressemble à un projet qui n'est plus là.
pub fn projet_cite(chemin: &str) -> String {
    if motif!(r"\\[.](claude|codex|gemini)(\\|$)", "i").test(chemin) { return String::new(); }
    let c = net(chemin).to_lowercase();
    let a = ajouts().into_iter().filter(|a| c.strip_prefix(&a.dossier.to_lowercase()).is_some_and(|r| motif!(r"^(\\|$|\s+([&-]|\d?>|$))").test(r))).fold(None, |r: Option<Ajout>, a| if r.as_ref().is_none_or(|r| a.dossier.len() > r.dossier.len()) { Some(a) } else { r });
    if let Some(a) = a { return a.nom; } // la suite de la commande a pu coller au chemin
    if !net(chemin).split('\\').any(de_rangement) { return String::new(); } // un chemin de Windows, d'un programme ou des réglages d'une IA ne dit rien
    let (mut r, mut vu) = (racine(chemin), "");
    while let Some(d) = r.filter(|d| !d.is_empty()) {
        let k = d.to_lowercase();
        let su = tenir(&CITES).as_ref().unwrap().get(&k).filter(|c| !c.projet.is_empty() || c.vu.elapsed() < ABSENT).cloned();
        let p = su.unwrap_or_else(|| {
            let (projet, dossier) = reel(&d).map(|d| (projet(&d), d)).filter(|p| p.0 != HORS).unwrap_or_default();
            let p = Cite { projet, dossier, vu: Instant::now() };
            let mut g = tenir(&CITES);
            let m = g.as_mut().unwrap();
            if m.len() > 2000 { m.clear(); }
            m.insert(k, p.clone());
            p
        }).projet;
        if !p.is_empty() { return p; }
        vu = "?";
        r = d.rfind(' ').and_then(|i| racine(&d[..i])); // la fin d'une phrase a pu coller au chemin
    }
    vu.into()
}

#[cfg(test)]
mod essais {
    use super::*;
    #[test]
    fn le_projet_d_un_dossier() {
        for (d, p, r) in [
            (r"C:\Users\x\Documents\Jeu\src", "Jeu", Some(r"C:\Users\x\Documents\Jeu")), (r"\\?\C:\Dev\Pro\a", "DEV Pro", Some(r"C:\Dev\Pro")), ("C:/Projets/jeu/", "Jeu", Some(r"C:\Projets\jeu")),
            (r"C:\Users\x\AppData\Local\Temp\y", HORS, None), (r"C:\Users\x\Documents\Codex\y", HORS, None), (r"C:\", HORS, None), ("", HORS, None), (r"C:\Projets", HORS, None), (r"D:\Site", "Site", Some(r"D:\Site")),
        ] { assert_eq!((projet(d).as_str(), racine(d).as_deref()), (p, r), "{d}"); }
        assert!(jetable(r"\\?\C:\Users\x\AppData\Local\Temp\essai") && [r"C:\Users\x\AppData\Local\Claude-Data\scratch-workspaces\a", r"C:\Projets\Temp\a", ""].iter().all(|d| !jetable(d)));
        assert_eq!((projet_cite(r"C:\Windows\System32"), projet_cite(r"C:\Projets\absent-pour-de-bon")), (String::new(), "?".into()));
    }
}
