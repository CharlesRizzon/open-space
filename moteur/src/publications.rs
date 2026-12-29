//! Les publications des projets, en lecture seule. La page ne choisit ni dossier ni adresse.
use crate::{moteur::moteur, versions};
use archives::git::{self, commande_git};
use serde_json::{Value, json};
use socle::js::{self, Lire};
use std::collections::HashMap;
use std::sync::{LazyLock, Mutex, atomic::{AtomicBool, Ordering}};
use std::time::{Duration, Instant};

const OPEN_SPACE: &str = "charlesrizzon/open-space";
const MINUTE: Duration = Duration::from_secs(60);

struct Publication { origine: Option<String>, valeur: Value, lecture: Instant }
type Releves = HashMap<(String, String), Publication>;
static RELEVES: LazyLock<Mutex<Releves>> = LazyLock::new(|| Mutex::new(HashMap::new()));
static BUREAU: Mutex<Option<(Instant, Value)>> = Mutex::new(None);
static EN_COURS: AtomicBool = AtomicBool::new(false);
static DERNIER: Mutex<Option<Instant>> = Mutex::new(None);

/// Partager la lecture du compteur sans exposer son autorisation de fusion.
pub fn open_space(v: &Value) {
    let nombre = |t: &str| v["changements"].l().iter().filter(|x| x["type"] == t).count();
    let r = json!({"version":format!("v{}", v["publiee"].s()),"sha":v["base"],"branche":"main",
        "installee":v["installee"],"pr":nombre("fusion"),"directs":nombre("commit"),
        "changements":v["changements"],"heure":js::maintenant(),"bureau":true});
    *BUREAU.lock().unwrap_or_else(|e| e.into_inner()) = Some((Instant::now(), r));
}

fn github(url: &str) -> Option<String> {
    let s = url.trim().trim_end_matches('/').to_ascii_lowercase();
    let s = s.strip_suffix(".git").unwrap_or(&s);
    ["https://github.com/", "git@github.com:", "ssh://git@github.com/"]
        .iter().find_map(|p| s.strip_prefix(p)).filter(|n|
            n.split('/').count() == 2 && n.split('/').all(|c| !matches!(c, ""|"."|"..")
                && c.bytes().all(|b| b.is_ascii_alphanumeric() || b"-_.".contains(&b)))).map(String::from)
}

fn comparer(d: &str, sha: &str) -> &'static str {
    if sha.len() != 40 || !sha.bytes().all(|b| b.is_ascii_hexdigit()) { return "inconnu"; }
    let Some(n) = commande_git(d, &["--no-replace-objects", "rev-list", "--left-right", "--count", &format!("{sha}...HEAD")], 5) else { return "inconnu" };
    match n.trim().split_once('\t') {
        Some(("0", "0")) => "exacte",
        Some(("0", _)) => "incluse",
        Some((_, "0")) => "retard",
        Some(_) => "diverge",
        None => "inconnu",
    }
}

fn publication(d: &str, origine: Option<&str>, precedente: Option<&Value>, lire: impl FnOnce(&str) -> Result<Value, String>) -> Value {
    // Une étiquette locale ne prouve pas qu'une version a été publiée.
    let Some(depot) = origine else {
        let tag = commande_git(d, &["describe", "--tags", "--abbrev=0", "--match", "v[0-9]*", "--match", "[0-9]*", "HEAD"], 5);
        return json!({"locale":true, "tag":tag.as_deref().map(str::trim)});
    };
    let mut v = lire(depot).map(|mut v| {
        if v["heure"].is_null() { v["heure"] = js::maintenant().into(); }
        v
    }).unwrap_or_else(|_| {
        let mut r = precedente.cloned().unwrap_or_else(|| json!({}));
        r["perimee"] = true.into();
        r
    });
    if let Some(sha) = v["sha"].as_str() { v["etat"] = comparer(d, sha).into(); }
    v
}

fn relever(projets: Vec<git::Projet>) {
    let mut lus = HashMap::new();
    for p in projets {
        for d in git::depots_de(&p.dossier) {
            let cle = (p.dossier.clone(), js::nom_de(&d).to_string());
            let origine = commande_git(&d, &["remote", "get-url", "--all", "origin"], 5).and_then(|u| github(&u));
            let precedente = RELEVES.lock().unwrap_or_else(|e| e.into_inner()).get(&cle)
                .filter(|r| r.origine == origine).map(|r| r.valeur.clone());
            let valeur = publication(&d, origine.as_deref(), precedente.as_ref(), |nom| {
                if nom == OPEN_SPACE && let Some((t, v)) = &*BUREAU.lock().unwrap_or_else(|e| e.into_inner())
                    && t.elapsed() < MINUTE * 2 { return Ok(v.clone()); }
                lus.entry(nom.to_string()).or_insert_with(|| versions::publication_github(nom)).clone()
            });
            RELEVES.lock().unwrap_or_else(|e| e.into_inner()).insert(cle, Publication { origine, valeur, lecture:Instant::now() });
        }
    }
}

/// Seulement quand « Projets » ou la liste des projets est affichée.
/// Un seul lecteur en arrière-plan, les résultats arrivent dépôt par dépôt.
pub fn suivi(app: bool, actualiser: bool) -> Value {
    let mut dossiers = git::dossiers_git();
    if !app { return dossiers; }
    let projets = moteur().liste_projets();
    let chemins: HashMap<_,_> = projets.iter().map(|p| (p.nom.as_str(), p.dossier.as_str())).collect();
    let delai = if actualiser { Duration::from_secs(10) } else { MINUTE };
    if !EN_COURS.load(Ordering::Acquire) && DERNIER.lock().unwrap_or_else(|e| e.into_inner()).is_none_or(|t| t.elapsed() >= delai)
        && !EN_COURS.swap(true, Ordering::AcqRel) {
        let liste = projets.iter().map(|p| git::Projet { nom:p.nom.clone(), dossier:p.dossier.clone() }).collect();
        std::thread::spawn(move || {
            relever(liste);
            *DERNIER.lock().unwrap_or_else(|e| e.into_inner()) = Some(Instant::now());
            EN_COURS.store(false, Ordering::Release);
        });
    }
    let mut cache = RELEVES.lock().unwrap_or_else(|e| e.into_inner());
    cache.retain(|(racine,_),_| projets.iter().any(|p| &p.dossier == racine));
    for projet in dossiers.as_array_mut().into_iter().flatten() {
        let Some(&racine) = chemins.get(projet["projet"].s()) else { continue };
        for depot in projet["depots"].as_array_mut().into_iter().flatten() {
            if let Some(r) = cache.get(&(racine.to_owned(), depot["nom"].texte())) {
                let mut v = r.valeur.clone();
                if r.lecture.elapsed() >= MINUTE * 2 { v["perimee"] = true.into(); }
                if r.origine.as_deref() == Some(OPEN_SPACE) && let Some((t, frais)) = &*BUREAU.lock().unwrap_or_else(|e| e.into_inner())
                    && t.elapsed() < MINUTE * 2 {
                    let etat = if frais["sha"] == v["sha"] { v["etat"].clone() } else { Value::Null };
                    v = frais.clone();
                    v["etat"] = etat;
                }
                depot["publication"] = v;
            }
        }
    }
    dossiers
}

#[cfg(test)]
mod essais {
    use super::*;
    #[test]
    fn publications_identifie_uniquement_github() {
        for url in ["git@github.com:Test/App.git", "https://github.com/test/app/", "ssh://git@github.com/test/app.git"] {
            assert_eq!(github(url).as_deref(), Some("test/app"));
        }
        for url in ["https://github.com.exemple.org/a/b", "https://x@github.com/a/b", "git@serveur:a/b", "https://github.com/a/../b", "https://github.com/a/b\nhttps://github.com/c/d"] {
            assert!(github(url).is_none());
        }
    }

    #[test]
    fn publications_compare_la_version_au_dossier() {
        let base = std::env::temp_dir().join(format!("publication-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&base).unwrap();
        let d = base.to_str().unwrap();
        let git = |args: &[&str]| commande_git(d, &[&["-c","user.name=Essai","-c","user.email=essai@example.test","-c","commit.gpgsign=false","-c","core.hooksPath=/dev/null"][..], args].concat(), 5).unwrap();
        git(&["init","-b","main"]);
        git(&["commit","--allow-empty","-m","début"]);
        let avant = git(&["rev-parse","HEAD"]);
        git(&["commit","--allow-empty","-m","publication"]);
        git(&["tag","v2.0"]);
        let sha = git(&["rev-parse","HEAD"]).trim().to_owned();
        let v = publication(d, Some("test/app"), None, |_| Ok(json!({"version":"v2.0","sha":sha})));
        assert_eq!(v["etat"], "exacte");
        git(&["commit","--allow-empty","-m","après"]);
        let panne = publication(d, Some("test/app"), Some(&v), |_| Err("hors ligne".into()));
        assert_eq!(panne["version"], "v2.0");
        assert_eq!(panne["perimee"], true);
        assert_eq!(panne["etat"], "incluse");
        let local = publication(d, None, None, |_| panic!("dépôt sans GitHub"));
        assert_eq!(local["tag"], "v2.0");
        assert!(local.get("version").is_none());
        git(&["checkout", "-b", "autre", avant.trim()]);
        assert_eq!(comparer(d,&sha), "retard");
        git(&["commit","--allow-empty","-m","autre"]);
        assert_eq!(comparer(d,&sha), "diverge");
        assert_eq!(comparer(d,&"a".repeat(40)), "inconnu");
        let _ = std::fs::remove_dir_all(base);
    }
}
