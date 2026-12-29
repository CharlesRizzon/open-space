//! Le suivi des versions d'Open Space : une seule lecture de GitHub à la fois, et la date prévue, gardée sur ce PC.
//! Aucune écriture dans Git ni sur GitHub. La page prépare une demande, un agent fait le reste.
use crate::{maj, moteur::moteur, versions};
use archives::git::commande_git;
use serde_json::{Value, json};
use socle::js::{self, Lire};
use std::path::Path;
use std::sync::{Mutex, atomic::{AtomicBool, Ordering}};

static EN_COURS: AtomicBool = AtomicBool::new(false);
static DERNIER: Mutex<Option<Value>> = Mutex::new(None);
struct Operation;
impl Drop for Operation {
    fn drop(&mut self) { EN_COURS.store(false, Ordering::Release); }
}

fn origine(url: &str) -> bool {
    let s = url.trim().trim_end_matches('/').to_ascii_lowercase();
    let nom = s.strip_suffix(".git").unwrap_or(&s);
    matches!(nom, "https://github.com/charlesrizzon/open-space" | "git@github.com:charlesrizzon/open-space" | "ssh://git@github.com/charlesrizzon/open-space")
}

fn depot(dossier: &str) -> bool {
    let d = Path::new(dossier);
    d.is_absolute() && d.join(".git").exists()
        && !["GIT_DIR", "GIT_WORK_TREE", "GIT_COMMON_DIR", "GIT_INDEX_FILE"].iter().any(|k| std::env::var_os(k).is_some())
        && commande_git(dossier, &["remote", "get-url", "--all", "origin"], 30).is_some_and(|s| origine(&s))
}

pub fn traiter(d: &Value) -> Result<Value,String> {
    if EN_COURS.swap(true, Ordering::AcqRel) { return Err("Vérification en cours. Réessaie dans un instant.".into()); }
    let _operation = Operation;
    let geste = d["geste"].s();
    let dossier = moteur().dossier_de("Open Space");
    if !dossier.is_some_and(|p| depot(&p)) { return Ok(json!({"absent":true})); }
    let dernier = || DERNIER.lock().unwrap_or_else(|e| e.into_inner());
    if geste == "lire" {
        *dernier() = None;
        let mut v = versions::relever()?;
        let date = moteur().s().v["echeanceVersion"].clone();
        if date["base"] == v["publiee"] { v["echeance"] = date["date"].clone(); }
        v["installee"] = maj().version().into();
        crate::publications::open_space(&v);
        v["lecture"] = uuid::Uuid::new_v4().simple().to_string().into();
        v["heure"] = js::maintenant().into();
        *dernier() = Some(v.clone());
        return Ok(v);
    }
    let v = dernier().clone().filter(|v| d["lecture"] == v["lecture"] && js::maintenant()-v["heure"].n() < 15*60_000)
        .ok_or("Les informations ont changé. Actualise les versions.")?;
    if geste == "date" {
        let date = d["date"].as_str().ok_or("Date invalide.")?;
        if !date.is_empty() && (date.len()!=10 || chrono::NaiveDate::parse_from_str(date,"%Y-%m-%d").is_err()) { return Err("Date invalide.".into()); }
        let mut m = moteur();
        let s = m.s();
        s.v["echeanceVersion"] = json!({"base":v["publiee"],"date":date});
        s.ecrire();
        return Ok(json!({"echeance":date}));
    }
    Err("Action inconnue.".into())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    #[ignore = "GitHub en lecture seule et profil jetable contenant le projet Open Space"]
    fn livraison_lecture_et_date_reelle() {
        use crate::reglages::{DONNEES, ESSAI};
        assert!(*ESSAI && DONNEES.starts_with(std::env::temp_dir()));
        assert!(DONNEES.file_name().unwrap().to_string_lossy().starts_with("essai-livraison-"));
        let v = traiter(&json!({"geste":"lire"})).unwrap();
        assert!(!v["lecture"].s().is_empty() && !v["installee"].s().is_empty());
        assert!(traiter(&json!({"geste":"date","lecture":v["lecture"],"date":"2026-02-31"})).is_err());
        traiter(&json!({"geste":"date","lecture":v["lecture"],"date":"2027-01-03"})).unwrap();
        moteur().suivi = None;
        let date = moteur().s().v["echeanceVersion"].clone();
        assert_eq!(date,json!({"base":v["publiee"],"date":"2027-01-03"}));
        println!("Copie {}, dernière publication {}, {} changements", v["installee"],v["publiee"],v["changements"].l().len());
    }
    #[test]
    fn livraison_reconnait_seulement_le_depot_d_open_space() {
        assert!(origine("git@github.com:CharlesRizzon/open-space.git\n"));
        assert!(origine("https://github.com/CharlesRizzon/open-space"));
        assert!(!origine("https://github.com/CharlesRizzon/open-space-archive.git"));
        assert!(!origine("https://github.com.evil.test/CharlesRizzon/open-space.git"));
        assert!(!origine("https://github.com/CharlesRizzon/open-space.git\nhttps://exemple.test"));
    }
}
