//! Ce que l'app Claude garde dans son propre fichier de session, et que le journal ne dit pas : la boîte à boutons qu'elle dessine sous une réponse, et si la conversation est archivée.
use serde_json::Value;
use socle::cartes;
use socle::js::{self, Lire};
use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::time::{Duration, Instant, SystemTime};

struct Vue { fichier: PathBuf, date: Option<SystemTime>, boite: Option<(String, String, Value)>, archivee: bool, absente: Option<Instant> } // boite : le message qu'elle suit, sa question, ses boutons
#[derive(Default)]
pub struct Boites(HashMap<String, Vue>);

fn date(f: &Path) -> Option<SystemTime> { std::fs::metadata(f).and_then(|m| m.modified()).ok() }
fn sous(d: &Path) -> Vec<PathBuf> { std::fs::read_dir(d).into_iter().flatten().flatten().map(|e| e.path()).collect() }
/// Selon l'installation, l'app range ses sessions dans l'un ou l'autre dossier ; un déménagement laisse l'ancien derrière lui, alors le plus récent gagne.
fn chercher(session: &str) -> Option<PathBuf> {
    let env = |v: &str| std::env::var(v).ok().filter(|v| !v.is_empty()).map(PathBuf::from);
    let mut bases: Vec<PathBuf> = env("APPDATA").map(|d| d.join("Claude")).into_iter().collect();
    if let Some(d) = env("LOCALAPPDATA") { bases.extend(sous(&d.join("Claude-Data"))); }
    let nom = format!("{session}.json");
    bases.iter().flat_map(|b| sous(&b.join("claude-code-sessions"))).flat_map(|c| sous(&c)).map(|o| o.join(&nom)).filter_map(|f| Some((date(&f)?, f))).max().map(|x| x.1)
}
fn lire(v: &Value) -> Option<(String, String, Value)> { let b = &v["answerBox"]; Some((b["afterUuid"].texte(), cartes::boite(b)?, cartes::choix(b)?)) }
impl Boites {
    fn vue(&mut self, session: &str) -> Option<&Vue> {
        if !self.0.contains_key(session) {
            if self.0.len() > 500 { self.0.clear(); }
            self.0.insert(session.into(), Vue { fichier: chercher(session)?, date: None, boite: None, archivee: false, absente: None });
        }
        let v = self.0.get_mut(session)?;
        // Un fichier déjà lu peut disparaître brièvement pendant son remplacement, ou changer de dossier.
        // Ne pas confondre une suppression avec un premier démarrage ou un compte inaccessible.
        let d = match std::fs::metadata(&v.fichier) {
            Ok(m) => Some(m.modified().ok()?),
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => {
                if let Some(f) = chercher(session) { v.fichier = f; v.date = None; Some(date(&v.fichier)?) }
                else if v.date.is_some() && v.fichier.parent().is_some_and(|p| std::fs::read_dir(p).is_ok()) {
                    if v.absente.get_or_insert_with(Instant::now).elapsed() < Duration::from_secs(2) { return None; }
                    return Some(v);
                } else { return None; }
            }
            Err(_) => return None,
        };
        v.absente = None;
        if d != v.date && let Some(j) = std::fs::read(&v.fichier).ok().and_then(|b| js::json(&b)) { (v.date, v.boite, v.archivee) = (d, lire(&j), j["isArchived"] == true); } // en cours d'écriture : au prochain relevé
        Some(v)
    }
    pub fn archivee(&mut self, session: &str) -> Option<bool> {
        let v = self.vue(session)?;
        v.date.map(|_| v.archivee || v.absente.is_some())
    }
    /// La question posée sous ce message, et ses choix. Une boîte plus ancienne ne compte plus : tu y as répondu.
    pub fn question(&mut self, session: &str, message: &str) -> Option<(String, Value)> {
        let v = self.vue(session)?;
        v.boite.as_ref().filter(|b| v.absente.is_none() && !message.is_empty() && b.0 == message).map(|b| (b.1.clone(), b.2.clone()))
    }
}
