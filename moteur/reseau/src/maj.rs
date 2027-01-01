//! Mise à jour : la dernière version publiée sur GitHub est téléchargée en silence, vérifiée avec son empreinte, puis rangée dans les réglages.
//! L'app Windows la pose à sa prochaine ouverture, ou tout de suite sur ton clic (MiseAJour, dans app/Programme.cs).
//! Le numéro de version et les notes viennent de NOUVEAUTES.md, et de lui seul.
use crate::telechargement::telecharger;
use crate::{Attente, Fin, client, dire, lancer, systeme, verrou};
use serde_json::{Value, json};
use socle::js::{self, Lire};
use socle::motif;
use std::cmp::Ordering;
use std::fs;
use std::io::ErrorKind;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::mpsc::{RecvTimeoutError, Sender, channel};
use std::sync::{Arc, Mutex};
use std::time::Duration;

const FICHIER: &str = "Open-Space.zip"; // le même nom que dans app/publier.mjs
pub const PAGE: &str = "https://github.com/CharlesRizzon/open-space/releases/latest"; // la même adresse que dans app/Programme.cs
const API: &str = "https://api.github.com/repos/CharlesRizzon/open-space/releases/latest";
const BASE: &str = "https://github.com/CharlesRizzon/open-space/releases/download/";
/// Ce qu'une version reçue doit contenir, dans « Open Space ». La 1.0.0, encore en JavaScript, cherche node.exe et serveur.mjs : app/moteur.mjs les y laisse pour elle.
pub const ATTENDUS: [&str; 2] = ["Open Space.exe", "moteur/moteur.exe"];
const PREMIERE: Duration = Duration::from_secs(30); // première vérification après l'ouverture
const ENSUITE: Duration = Duration::from_secs(4 * 3600);

#[derive(Debug, Clone, PartialEq)]
pub struct Note {
    pub version: String,
    pub date: String,
    pub texte: String,
}
/// « ## 1.2.0 · 27 décembre 2026 », puis le texte : la plus récente en haut.
pub fn lire_notes(texte: &str) -> Vec<Note> {
    motif!(r"^(?=## \d+\.\d+\.\d+)", "m").coupe(&texte.replace('\r', "")).into_iter().filter_map(|b| {
        let m = motif!(r"^## (\d+\.\d+\.\d+)(?: · (.+))?\n([\s\S]*)$").trouve(b)?;
        Some(Note { version: m.t(1).into(), date: m.t(2).into(), texte: js::net(m.t(3)).into() })
    }).collect()
}
pub fn comparer(a: &str, b: &str) -> Ordering {
    let n = |v: &str| v.split('.').map(|x| x.parse::<u64>().unwrap_or(0)).collect::<Vec<_>>();
    n(a).cmp(&n(b))
}
#[derive(Debug, Clone, PartialEq)]
pub struct Publication {
    pub version: String,
    pub url: String,
    pub taille: u64,
    pub sha: String,
    pub texte: String,
}
/// Ce que GitHub répond -> la version à prendre, ou rien si rien n'est sûr : sans empreinte, ou rangée ailleurs que dans notre dépôt.
pub fn lire_publication(j: &Value, base: &str) -> Option<Publication> {
    let version = motif!(r"^v(\d+\.\d+\.\d+)$").trouve(j["tag_name"].s())?.t(1).to_string();
    let f = j["assets"].l().iter().find(|a| a["name"] == FICHIER)?;
    let sha = motif!(r"^sha256:([0-9a-f]{64})$").trouve(f["digest"].s())?.t(1).to_string();
    let (taille, url) = (f["size"].as_u64().filter(|n| *n > 0)?, f["browser_download_url"].s().to_string());
    let texte = if j["body"].vrai() { js::net(&j["body"].texte()).into() } else { String::new() };
    (url.starts_with(base) && !j["draft"].vrai() && !j["prerelease"].vrai()).then_some(Publication { version, url, taille, sha, texte })
}

fn lire(f: &Path) -> String { fs::read(f).map_or(String::new(), |b| js::net(&String::from_utf8_lossy(&b)).into()) }
fn est_version(v: &str) -> bool { motif!(r"^\d+\.\d+\.\d+$").test(v) }
/// Un fichier ou un dossier, s'il existe.
fn effacer(f: &Path) -> std::io::Result<()> {
    let r = if fs::symlink_metadata(f).is_ok_and(|m| m.is_dir()) { fs::remove_dir_all(f) } else { fs::remove_file(f) };
    r.or_else(|e| if e.kind() == ErrorKind::NotFound { Ok(()) } else { Err(e) })
}

#[derive(Default, Clone)]
pub struct Options {
    pub actif: bool,          // sinon, rien n'est vérifié ni téléchargé
    pub api: Option<String>,  // un faux GitHub, pour les essais
    pub base: Option<String>, // où ses fichiers doivent se trouver
}
#[derive(Default)]
struct Etat { neuve: Option<Publication>, etape: &'static str, pct: u64, erreur: String, vue: i64, en_cours: Option<Attente>, minuteur: Option<Sender<()>> }
struct Interieur { d: PathBuf, version: String, notes: Vec<Note>, actif: bool, api: String, base: String, etat: Mutex<Etat> }
#[derive(Clone)]
pub struct MiseAJour(Arc<Interieur>);

/// `donnees` : le dossier des réglages. `ici` : celui de NOUVEAUTES.md.
pub fn mise_a_jour(donnees: &str, ici: &str, o: Options) -> MiseAJour {
    let notes = lire_notes(&lire(&Path::new(ici).join("NOUVEAUTES.md"))); // sans notes, pas de version : rien ne se met à jour
    let version = notes.first().map_or(String::new(), |n| n.version.clone());
    let m = MiseAJour(Arc::new(Interieur { d: Path::new(donnees).join("maj"), actif: o.actif && !version.is_empty(), version, notes, api: o.api.unwrap_or_else(|| API.into()), base: o.base.unwrap_or_else(|| BASE.into()), etat: Mutex::default() }));
    if m.0.actif { m.minuter(PREMIERE); }
    m
}
impl MiseAJour {
    /// La version installée, vide si on ne la connaît pas.
    pub fn version(&self) -> &str { &self.0.version }
    /// La version prête à poser, ou vide.
    pub fn prete(&self) -> String { self.0.prete() }
    pub fn etat(&self) -> Value {
        let (i, p) = (&self.0, self.0.prete());
        let e = if p.is_empty() { i.echouee() } else { String::new() };
        let s = verrou(&i.etat);
        let etat = if !s.etape.is_empty() { s.etape } else if !p.is_empty() { "prete" } else if !e.is_empty() { "echec" } else if s.en_cours.is_some() { "verification" } else { "" };
        let neuve = if !s.etape.is_empty() { s.neuve.as_ref().map_or(String::new(), |n| n.version.clone()) } else if p.is_empty() { e } else { p };
        json!({ "version": i.version, "actif": i.actif, "etat": etat, "neuve": neuve, "pct": s.pct, "erreur": s.erreur, "vue": s.vue })
    }
    /// La présence de prete.txt seule ne garantit pas que la publication soit encore la dernière.
    pub fn confirmee(&self) -> Option<String> {
        let v = self.prete();
        let e = verrou(&self.0.etat);
        (e.en_cours.is_none() && e.erreur.is_empty() && e.neuve.as_ref().is_some_and(|n| n.version == v)).then_some(v)
    }
    pub fn notes(&self) -> Value {
        let (i, v) = (&self.0, self.0.prete());
        let note = |n: &Note| json!({ "version": n.version, "date": n.date, "texte": n.texte });
        let neuve = (!v.is_empty()).then(|| {
            let du_site = verrou(&i.etat).neuve.as_ref().filter(|n| n.version == v && !n.texte.is_empty()).map(|n| n.texte.clone());
            let toutes = lire_notes(&lire(&i.d.join(&v).join("Open Space").join("moteur").join("NOUVEAUTES.md")));
            let derniere = toutes.iter().find(|n| n.version == v);
            let texte = du_site.or_else(|| derniere.map(|n| n.texte.clone())).unwrap_or_default();
            let entre = toutes.iter().filter(|n| i.plus_recente(&n.version) && comparer(&n.version, &v).is_lt()).map(note).collect::<Vec<_>>();
            json!({ "version": v, "date": derniere.map(|n| &n.date), "texte": texte, "entre": entre })
        });
        json!({ "version": i.version, "notes": i.notes.iter().map(note).collect::<Vec<_>>(), "neuve": neuve })
    }
    /// Vérifie dans un fil à part ; une seule vérification à la fois. `encore` : retenter une version que l'app n'a pas réussi à poser.
    pub fn verifier(&self, encore: bool) -> Attente {
        let i = &self.0;
        if !i.actif { return Attente::finie(); }
        let mut e = verrou(&i.etat);
        e.minuteur = None;
        if let Some(a) = &e.en_cours { return a.clone(); }
        let fin = Attente::neuve();
        e.en_cours = Some(fin.clone());
        drop(e);
        let (moi, f) = (self.clone(), Fin(fin.clone()));
        std::thread::spawn(move || {
            let r = moi.0.chercher(encore);
            let mut e = verrou(&moi.0.etat);
            (e.erreur, e.etape, e.en_cours) = (r.err().unwrap_or_default(), "", None);
            drop(e);
            moi.minuter(ENSUITE);
            drop(f);
        });
        fin
    }
    /// Vérifier plus tard, sauf si une vérification a lieu avant.
    fn minuter(&self, d: Duration) {
        let (envoi, annule) = channel::<()>();
        verrou(&self.0.etat).minuteur = Some(envoi);
        let moi = Arc::downgrade(&self.0);
        std::thread::spawn(move || if annule.recv_timeout(d) == Err(RecvTimeoutError::Timeout) && let Some(i) = moi.upgrade() { MiseAJour(i).verifier(false); });
    }
}
impl Interieur {
    fn plus_recente(&self, v: &str) -> bool { est_version(v) && !self.version.is_empty() && comparer(v, &self.version).is_gt() }
    fn prete(&self) -> String {
        let v = lire(&self.d.join("prete.txt"));
        if self.plus_recente(&v) && self.d.join(&v).join("Open Space").join("Open Space.exe").exists() { v } else { String::new() }
    }
    fn echouee(&self) -> String { // l'app n'a pas réussi à la poser, et a gardé l'ancienne
        let t = lire(&self.d.join("echec.txt"));
        let v = t.split('\n').next().unwrap_or("");
        if self.plus_recente(v) { v.into() } else { String::new() }
    }
    /// Reste d'une version déjà posée, ou d'un téléchargement dépassé.
    fn nettoyer(&self, garder: &str) {
        for n in fs::read_dir(&self.d).into_iter().flatten().flatten() {
            let nom = n.file_name().to_string_lossy().into_owned();
            let garde = match motif!(r"^\d+\.\d+\.\d+").trouve(&nom) { Some(v) => v.tout() == garder, None if nom == "prete.txt" => !self.prete().is_empty(), None => !self.echouee().is_empty() };
            if !garde { let _ = effacer(&n.path()); } // encore ouvert : à la prochaine vérification
        }
    }
    fn chercher(&self, encore: bool) -> Result<(), String> {
        const MUET: &str = "GitHub ne répond pas";
        let disque = |e: std::io::Error| e.to_string();
        let mut r = client(|c| c.timeout_global(Some(Duration::from_secs(20))).user_agent("Open-Space")).get(&self.api).header("Accept", "application/vnd.github+json").call().map_err(|e| dire(e, MUET))?;
        if r.status() == 404 {
            effacer(&self.d.join("prete.txt")).map_err(disque)?;
            let mut e = verrou(&self.etat); (e.neuve, e.vue) = (None, js::maintenant()); return Ok(());
        }
        if !r.status().is_success() { return Err(format!("GitHub a répondu {}", r.status().as_u16())); }
        let j = js::json(&r.body_mut().read_to_vec().map_err(|e| dire(e, MUET))?).ok_or("la réponse de GitHub est illisible")?;
        let publiee = lire_publication(&j, &self.base).ok_or("la publication de GitHub est incomplète")?;
        let retiree = publiee.version != self.prete();
        let neuve = Some(publiee).filter(|p| comparer(&p.version, &self.version).is_gt());
        { let mut e = verrou(&self.etat); (e.vue, e.neuve) = (js::maintenant(), neuve.clone()); }
        if encore { effacer(&self.d.join("echec.txt")).map_err(disque)?; }
        if retiree { effacer(&self.d.join("prete.txt")).map_err(disque)?; }
        self.nettoyer(&neuve.as_ref().map_or_else(|| self.prete(), |n| n.version.clone()));
        let Some(n) = neuve.filter(|n| self.prete() != n.version && self.echouee() != n.version) else { return Ok(()) };
        { let mut e = verrou(&self.etat); (e.etape, e.pct) = ("telechargement", 0); }
        fs::create_dir_all(&self.d).map_err(disque)?;
        let v = &n.version;
        let (zip, essai, place) = (self.d.join(format!("{v}-{}.zip", &n.sha[..12])), self.d.join(format!("{v}.tmp")), self.d.join(v));
        telecharger(&n.url, n.taille, &n.sha, &zip, &mut |x| verrou(&self.etat).pct = x * 100 / n.taille)?;
        effacer(&essai).map_err(disque)?;
        fs::create_dir(&essai).map_err(disque)?;
        lancer(Command::new(systeme("tar.exe")).arg("-xf").arg(&zip).arg("-C").arg(&essai))?;
        if ATTENDUS.iter().any(|f| !essai.join("Open Space").join(f).exists()) { return Err("la version reçue est incomplète".into()); }
        effacer(&place).map_err(disque)?;
        fs::rename(&essai, &place).map_err(disque)?;
        effacer(&zip).map_err(disque)?;
        fs::write(self.d.join("prete.txt.tmp"), v).map_err(disque)?;
        fs::rename(self.d.join("prete.txt.tmp"), self.d.join("prete.txt")).map_err(disque) // en dernier : l'app ne regarde que lui
    }
}

#[cfg(test)]
mod essais {
    use super::*;
    use crate::essai::{Dossier, Site, noms};
    use sha2::{Digest, Sha256};

    #[test]
    fn les_notes_la_plus_recente_d_abord_avec_sa_date() {
        let note = |version: &str, date: &str, texte: &str| Note { version: version.into(), date: date.into(), texte: texte.into() };
        assert_eq!(lire_notes("# Nouveautés\r\n\r\nIntro.\r\n\r\n## 1.10.0 · 2 janvier 2027\r\n\r\n- Un\r\n\r\n### Corrigé\r\n\r\n- Deux\r\n\r\n## 1.9.0\r\n\r\nTrois\r\n"), [note("1.10.0", "2 janvier 2027", "- Un\n\n### Corrigé\n\n- Deux"), note("1.9.0", "", "Trois")]);
        assert_eq!([("1.10.0", "1.9.9"), ("1.0.0", "1.0.0"), ("1.9.9", "2.0.0")].map(|(a, b)| comparer(a, b)), [Ordering::Greater, Ordering::Equal, Ordering::Less]);
        let racine = Path::new(env!("CARGO_MANIFEST_DIR")).join("..").join("..");
        let vraies = lire_notes(&fs::read_to_string(racine.join("NOUVEAUTES.md")).unwrap());
        assert!(!vraies.is_empty() && vraies.iter().all(|n| !n.texte.is_empty()) && vraies.windows(2).all(|p| comparer(&p[0].version, &p[1].version).is_gt()), "NOUVEAUTES.md bien rangé");
        assert!(fs::read_to_string(racine.join("app").join("Programme.cs")).unwrap().contains(&format!("Page = \"{PAGE}\"")), "la même page dans l'app");
    }

    #[test]
    fn une_publication_sans_empreinte_ou_rangee_ailleurs_est_refusee() {
        let url = "https://github.com/CharlesRizzon/open-space/releases/download/v1.2.0/Open-Space.zip";
        let j = |fichier: Value, tout: Value| {
            let mut r = json!({ "tag_name": "v1.2.0", "body": " Notes ", "assets": [{ "name": "Open-Space.zip", "size": 5, "digest": format!("sha256:{}", "a".repeat(64)), "browser_download_url": url }] });
            for (k, v) in fichier.as_object().unwrap() { r["assets"][0][k] = v.clone(); }
            for (k, v) in tout.as_object().unwrap() { r[k] = v.clone(); }
            r
        };
        assert_eq!(lire_publication(&j(json!({}), json!({})), BASE), Some(Publication { version: "1.2.0".into(), url: url.into(), taille: 5, sha: "a".repeat(64), texte: "Notes".into() }));
        for x in [j(json!({ "digest": null }), json!({})), j(json!({ "browser_download_url": "https://exemple.test/Open-Space.zip" }), json!({})), j(json!({ "name": "autre.zip" }), json!({})), j(json!({}), json!({ "tag_name": "v1.2.0-beta" })), j(json!({}), json!({ "tag_name": "../.." })), j(json!({}), json!({ "prerelease": true })), json!({}), Value::Null] {
            assert_eq!(lire_publication(&x, BASE), None);
        }
    }

    #[test]
    fn la_nouvelle_version_est_telechargee_verifiee_et_rangee_pour_l_app() {
        #[derive(Default)]
        struct Faux { reponse: Option<Value>, corps: Vec<u8>, prises: usize }
        let t = Dossier::neuf("maj");
        let (d, ici) = (t.0.join("donnees"), t.0.join("ici"));
        let m_ = d.join("maj");
        let ecrire = |f: PathBuf, x: &str| { fs::create_dir_all(f.parent().unwrap()).unwrap(); fs::write(f, x).unwrap(); };
        ecrire(ici.join("NOUVEAUTES.md"), "## 1.0.0\n\nAvant\n");
        let zipper = |v: &str, complet: bool| {
            let s = t.0.join("zip").join(v).join("Open Space");
            effacer(&s).unwrap();
            ecrire(s.join("Open Space.exe"), v);
            if complet { ecrire(s.join("moteur").join("moteur.exe"), v); }
            let suite = if v == "1.2.0" { "\n## 1.1.1 · Hier\n\nCorrectif\n\n## 1.1.0\n\nFonction\n\n## 1.0.0\n\nAvant\n" } else { "" };
            ecrire(s.join("moteur").join("NOUVEAUTES.md"), &format!("## {v}\n\nNotes {v}\n{suite}"));
            let zip = t.0.join(format!("{v}.zip"));
            lancer(Command::new(systeme("tar.exe")).arg("-a").arg("-cf").arg(&zip).arg("Open Space").current_dir(s.parent().unwrap())).unwrap();
            fs::read(zip).unwrap()
        };
        let faux = Arc::new(Mutex::new(Faux::default()));
        let f = faux.clone();
        let site = Site::ouvrir(move |url, _| {
            let mut f = f.lock().unwrap();
            if url == "/api" { return f.reponse.as_ref().map_or((404, vec![]), |r| (200, r.to_string().into_bytes())); }
            f.prises += 1;
            (200, f.corps.clone())
        });
        let publier = |v: &str, zip: Vec<u8>, sha: Option<String>| {
            let sha = sha.unwrap_or_else(|| Sha256::digest(&zip).iter().map(|o| format!("{o:02x}")).collect());
            let mut f = faux.lock().unwrap();
            f.reponse = Some(json!({ "tag_name": format!("v{v}"), "body": format!("Du site {v}"), "assets": [{ "name": "Open-Space.zip", "size": zip.len(), "digest": format!("sha256:{sha}"), "browser_download_url": format!("{}{v}", site.url) }] }));
            f.corps = zip;
        };
        let (donnees, ou) = (d.to_str().unwrap(), ici.to_str().unwrap());
        let options = Options { actif: true, api: Some(format!("{}api", site.url)), base: Some(site.url.clone()) };
        let m = mise_a_jour(donnees, ou, options.clone());
        let etat = || { let e = m.etat(); ["etat", "neuve", "erreur"].map(|c| e[c].s().to_string()) };
        let verifier = |encore| m.verifier(encore).attendre();
        let prises = || faux.lock().unwrap().prises;

        verifier(false);
        assert_eq!(etat(), ["", "", ""]);
        assert!(m.etat()["vue"].n() > 0, "rien de publié");
        publier("1.0.0", zipper("1.0.0", true), None);
        verifier(false);
        assert_eq!((etat(), prises()), (["", "", ""].map(String::from), 0)); // la même
        publier("1.1.0", zipper("1.1.0", true), Some("b".repeat(64)));
        verifier(false);
        assert!(etat()[2].contains("abîmé") && m.prete().is_empty());
        publier("1.1.0", zipper("1.1.0", false), None);
        verifier(false);
        assert!(etat()[2].contains("incomplète") && m.prete().is_empty());
        publier("1.1.0", zipper("1.1.0", true), None);
        verifier(false);
        assert_eq!(etat(), ["prete", "1.1.0", ""]);
        assert_eq!(m.notes()["neuve"]["texte"], "Du site 1.1.0");
        assert!(["1.1.0", "prete.txt"].iter().all(|n| noms(&m_).iter().any(|x| x == n)));
        let avant = prises();
        verifier(false);
        assert_eq!(prises(), avant, "déjà là");
        assert_eq!(mise_a_jour(donnees, ou, Options::default()).notes()["neuve"]["texte"], "Notes 1.1.0", "sans réseau");
        publier("1.2.0", zipper("1.2.0", true), None);
        verifier(false);
        assert_eq!(m.prete(), "1.2.0");
        assert_eq!(noms(&m_), ["1.2.0", "prete.txt"], "la version dépassée est effacée");
        assert_eq!(m.confirmee().as_deref(), Some("1.2.0"));
        assert_eq!(m.notes()["neuve"]["entre"], json!([
            {"version":"1.1.1","date":"Hier","texte":"Correctif"},
            {"version":"1.1.0","date":"","texte":"Fonction"}
        ]));
        assert_eq!(m.notes()["neuve"]["texte"], "Du site 1.2.0");
        let reprise = mise_a_jour(donnees, ou, options.clone());
        assert_eq!(reprise.confirmee(), None, "après redémarrage, revérifier avant de poser");
        assert_eq!(reprise.notes()["neuve"]["entre"], m.notes()["neuve"]["entre"]);
        verrou(&faux).reponse = Some(json!({}));
        verifier(false);
        assert_eq!(m.confirmee(), None, "une réponse invalide ne confirme pas le cache");
        // retirée de GitHub avant d'être posée : elle ne se pose plus, puis revient si elle est republiée
        publier("1.0.0", zipper("1.0.0", true), None);
        verifier(false);
        assert_eq!((etat(), noms(&m_)), (["", "", ""].map(String::from), vec![]));
        publier("1.2.0", zipper("1.2.0", true), None);
        verifier(false);
        assert_eq!(m.prete(), "1.2.0");
        // l'app n'a pas réussi à la poser : pas de nouvel essai sans clic
        fs::remove_file(m_.join("prete.txt")).unwrap();
        fs::write(m_.join("echec.txt"), "1.2.0\nAccès refusé").unwrap();
        verifier(false);
        assert_eq!(etat(), ["echec", "1.2.0", ""]);
        verifier(true);
        assert_eq!(etat(), ["prete", "1.2.0", ""]);
        // posée : il ne reste rien
        fs::write(ici.join("NOUVEAUTES.md"), "## 1.2.0\n\nNeuf\n\n## 1.0.0\n\nAvant\n").unwrap();
        let n = mise_a_jour(donnees, ou, options);
        assert_eq!(n.prete(), "");
        n.verifier(false).attendre();
        assert!(noms(&m_).is_empty());
        assert_eq!(n.notes()["neuve"], Value::Null);
    }
}
