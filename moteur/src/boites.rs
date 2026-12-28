//! La boîte à boutons que l'app Claude dessine elle-même sous une réponse. Elle n'est pas dans le journal : l'app la garde dans son propre fichier de session.
use crate::moteur::lire_json;
use serde_json::Value;
use socle::cartes;
use socle::js::{self, Lire};
use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::time::SystemTime;

struct Vue { fichier: PathBuf, date: Option<SystemTime>, boite: Option<(String, String, Value)> } // boite : le message qu'elle suit, sa question, ses boutons
#[derive(Default)]
pub struct Boites(HashMap<String, Vue>);

fn date(f: &Path) -> Option<SystemTime> { std::fs::metadata(f).and_then(|m| m.modified()).ok() }
fn sous(d: &Path) -> Vec<PathBuf> { std::fs::read_dir(d).into_iter().flatten().flatten().map(|e| e.path()).collect() }
/// Selon l'installation, l'app range ses sessions dans l'un ou l'autre dossier ; un déménagement laisse l'ancien derrière lui, alors le plus récent gagne.
fn dossiers() -> Vec<PathBuf> {
    let env = |v: &str| std::env::var(v).ok().filter(|v| !v.is_empty()).map(PathBuf::from);
    let mut bases: Vec<PathBuf> = env("APPDATA").map(|d| d.join("Claude")).into_iter().collect();
    if let Some(d) = env("LOCALAPPDATA") { bases.extend(sous(&d.join("Claude-Data"))); }
    bases.iter().flat_map(|b| sous(&b.join("claude-code-sessions"))).flat_map(|c| sous(&c)).collect()
}
fn chercher(session: &str) -> Option<PathBuf> {
    let nom = format!("{session}.json");
    dossiers().into_iter().map(|o| o.join(&nom)).filter_map(|f| Some((date(&f)?, f))).max().map(|x| x.1)
}
/// La dernière session de l'app où tu as travaillé : son modèle et son effort sont ceux qu'elle te propose.
pub fn derniere() -> Option<Value> {
    let mut l: Vec<(SystemTime, PathBuf)> = dossiers().iter().flat_map(|d| sous(d)).filter(|f| f.extension().is_some_and(|e| e == "json")).filter_map(|f| Some((date(&f)?, f))).collect();
    l.sort_by(|a, b| b.0.cmp(&a.0));
    l.iter().take(12).filter_map(|(_, f)| lire_json(f)).filter(|v| v["model"].vrai()).max_by_key(|v| v["lastActivityAt"].n())
}
fn lire(v: &Value) -> Option<(String, String, Value)> { let b = &v["answerBox"]; Some((b["afterUuid"].texte(), cartes::boite(b)?, cartes::choix(b)?)) }
impl Boites {
    /// La question posée sous ce message, et ses choix. Une boîte plus ancienne ne compte plus : tu y as répondu.
    pub fn question(&mut self, session: &str, message: &str) -> Option<(String, Value)> {
        if !self.0.contains_key(session) {
            if self.0.len() > 500 { self.0.clear(); }
            self.0.insert(session.into(), Vue { fichier: chercher(session)?, date: None, boite: None });
        }
        let v = self.0.get_mut(session)?;
        let d = date(&v.fichier);
        if d.is_none() { self.0.remove(session); return None; }
        if d != v.date && let Some(j) = std::fs::read(&v.fichier).ok().and_then(|b| js::json(&b)) { (v.date, v.boite) = (d, lire(&j)); } // en cours d'écriture : au prochain relevé
        v.boite.as_ref().filter(|b| !message.is_empty() && b.0 == message).map(|b| (b.1.clone(), b.2.clone()))
    }
}
