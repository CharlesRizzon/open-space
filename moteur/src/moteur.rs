//! L'état du moteur, tenu par un seul verrou : un relevé ou un geste à la fois, comme dans le moteur d'origine.
use crate::journaux::{Cache, Dit, FinAntigravity, FinClaude, FinCodex};
use crate::lieux;
use crate::paroles::Mot;
use crate::reglages::*;
use fiche::lieu::{Detective, detective};
use machine::mesure::{self, Programme};
use rusqlite::{Connection, OpenFlags};
use serde_json::{Map, Value};
use socle::annonces::Annonceur;
use socle::js::{self, Lire};
use std::collections::{BTreeMap, HashMap, HashSet};
use std::path::{Path, PathBuf};
use std::sync::{LazyLock, Mutex, MutexGuard};
use std::time::{Duration, Instant};

/// Un agent, tel qu'un relevé le voit.
#[derive(Clone, Debug, Default)]
pub struct Agent {
    pub id: String,
    pub pid: Option<u32>,
    pub equipe: String,
    pub nom: String,
    pub etat: &'static str,
    pub genre: &'static str,
    pub demande: Option<&'static str>, // ce qu'attend un agent en « attend » : question, accord ou plan ; `None` : on ne sait pas
    pub action: String,
    pub attente: bool, // il ne fait qu'attendre la fin d'un travail : la liste le range dans « En attente »
    pub autrui: i64, // depuis quand il attend quelqu'un d'autre, pas ce qu'il a lancé : il va en zone AFK ; 0 sinon
    pub projet: String,
    pub modele: String,
    pub origine: String,
    pub depuis: i64,
    pub lance: i64,
    pub debut: i64,
    pub dit: Option<Dit>,
    pub carte: Option<String>, // la question de la carte à boutons que son app te montre
    pub choix: Option<Value>, // ses boutons, quand son journal ne les a pas
    pub coupe: Option<Coupe>,
    pub stoppe: bool, // arrêté par l'utilisateur : il ne travaille plus et n'attend rien
    pub journal: Option<String>,
    pub lien: String,
    pub dossier: String,
    pub chef: Option<String>,
    pub parent: Option<String>,
    pub parent_nom: Option<String>,
    pub avancement: Option<Value>, // `None` : le champ n'existe pas
    pub plan: Value, // ses étapes, même une fois arrêté : `avancement` n'est donné qu'au travail
    pub contexte: Option<Value>,
    pub relais: Option<&'static str>,
    pub arretable: bool,
    pub provisoire: bool, // Codex n'a pas encore donné le numéro de la conversation
    pub conso: Option<Value>,
    pub logiciels: Option<Value>,
    pub adresses: Vec<String>, // les noms sous lesquels ses collègues lui écrivent
    pub mots: Vec<Mot>,        // les derniers messages qu'il leur a envoyés
}
/// Il s'est arrêté avant d'avoir fini. `muet` : on ne sait pas, il ne donne plus signe de vie.
#[derive(Clone, Debug)]
pub struct Coupe { pub t: i64, pub texte: String, pub muet: bool }
impl Agent {
    pub fn sous_agent(&self) -> bool { self.chef.is_some() || self.origine == "Sous-agent" }
    pub fn mettre(&mut self, etat: &'static str, genre: &'static str, action: impl Into<String>) { (self.etat, self.genre, self.action, self.demande, self.attente, self.autrui) = (etat, genre, action.into(), None, false, 0); }
    /// Ce qu'en reçoit la page : ni chemin, ni lien.
    pub fn json(&self) -> Value {
        let mut m = Map::new();
        let mut poser = |c: &str, v: Value| { m.insert(c.into(), v); };
        poser("id", self.id.as_str().into());
        poser("equipe", self.equipe.as_str().into());
        poser("nom", self.nom.as_str().into());
        poser("etat", self.etat.into());
        poser("genre", self.genre.into());
        poser("action", self.action.as_str().into());
        poser("projet", self.projet.as_str().into());
        poser("modele", self.modele.as_str().into());
        poser("origine", self.origine.as_str().into());
        poser("depuis", self.depuis.into());
        let textes = [("chef", &self.chef), ("parent", &self.parent), ("parentNom", &self.parent_nom)];
        for (c, v) in textes { if let Some(v) = v { poser(c, v.as_str().into()); } }
        for (c, v) in [("avancement", &self.avancement), ("contexte", &self.contexte), ("conso", &self.conso), ("logiciels", &self.logiciels)] { if let Some(v) = v { poser(c, v.clone()); } }
        if self.arretable { poser("arretable", true.into()); }
        if self.attente { poser("attente", true.into()); }
        if self.autrui != 0 { poser("autrui", self.autrui.into()); }
        if crate::lieux::jetable(&self.dossier) { poser("essai", true.into()); }
        if self.stoppe && self.etat == "pause" { poser("stoppe", true.into()); }
        if self.provisoire { poser("provisoire", true.into()); }
        if let Some(d) = self.demande { poser("demande", d.into()); }
        if let Some(r) = self.relais { poser("relais", r.into()); }
        poser("ouvrable", (!self.lien.is_empty()).into());
        Value::Object(m)
    }
}
pub struct Garde { pub qui: Vec<String>, pub verifie: bool, pub refus: bool, pub t: i64 }
/// Une conversation du dernier relevé.
pub struct Connu { pub equipe: String, pub lien: String, pub dossier: String, pub arrete: bool }
#[derive(Default)]
pub struct Dernier { pub t: i64, pub corps: String, pub agents: Vec<Agent>, pub taches: Vec<Value> }
#[derive(Default)]
pub struct Journaux { pub claude: Cache<FinClaude>, pub codex: Cache<FinCodex>, pub antigravity: Cache<FinAntigravity> }

/// Ce que la base de Codex a déjà dit. Vidé dès qu'un autre programme y écrit : elle n'est relue que si elle a changé.
#[derive(Default)]
pub struct VuCodex { version: Option<i64>, pub fils: Option<FilsCodex>, pub archives: HashMap<String, bool>, familles: HashMap<String, Vec<(String, String)>> }
/// Les conversations récentes : l'heure de leur lecture, le début du suivi, puis pour chacune sa date, si elle n'est pas un sous-agent, et ses colonnes.
pub struct FilsCodex { pub lu: i64, pub debut: i64, pub l: Vec<(i64, bool, [String; 11])> }

pub struct Moteur {
    pub processus: Option<BTreeMap<u32, Programme>>, // `None` tant qu'inconnu
    programmes_lus: Option<Instant>,
    pub vu_codex: VuCodex,
    pub archives_vues: i64, // quand on a cherché les conversations archivées
    pub codex_la: Option<bool>, // son programme est là et connecté : vérifié une fois par relevé
    pub en_releve: i64,
    fermees: HashSet<String>,
    pub journaux: Journaux,
    chemins: HashMap<String, String>,
    pub boites: crate::boites::Boites,
    pub demandes: crate::demandes::Demandes,
    pub finis: HashMap<PathBuf, i64>, // journal de sous-agent terminé ou muet -> moment où le revérifier
    pub resumes: HashMap<String, (u64, i64)>, // journal -> lu, résumés comptés ; un gros journal est compté en plusieurs relevés
    pub budget: u64,
    pub base: Option<Connection>,
    pub gardes: Vec<Garde>, // contrôles de sécurité récents, faits par le gardien de Codex, et actions refusées à Claude
    pub surveilles: HashMap<String, Vec<String>>,
    pub imports: (f64, HashSet<String>),
    pub imports_lus: bool, // la date de leur fichier est vérifiée une fois par relevé
    pub veille: (i64, i64), // dernière mise en veille du PC : elle ne compte pas comme un silence
    pub enquete: Detective,
    pub partis: HashMap<String, (i64, String)>, // conversation fermée qui en a lancé une autre -> quand, projet
    pub lancees: HashMap<String, Option<String>>, // id -> id de celle qui l'a lancée
    pub suivi: Option<crate::suivi::Suivi>,
    pub couleurs: Option<Vec<(String, i64, i64)>>, // projet, rang, dernier jour où on l'a vu
    pub disparus: HashMap<String, i64>, // id -> depuis quand
    pub connus: HashMap<String, Connu>,
    pub a_suivre: String, // l'agent qui vient de partir : la page montre son fil
    pub a_ouvrir: String, // sans l'app, c'est la page qui ouvre le lien
    pub absent: bool,     // plus de clavier ni de souris depuis dix minutes
    pub annonceur: Annonceur,
    pub dernier: Dernier,
    pub trouves: HashMap<String, String>, // conversations déjà montrées par la recherche -> lien, les seules que la page peut ouvrir
}
static MOTEUR: LazyLock<Mutex<Moteur>> = LazyLock::new(|| Mutex::new(Moteur {
    processus: None, programmes_lus: None, vu_codex: VuCodex::default(), archives_vues: 0, codex_la: None, en_releve: 0, fermees: HashSet::new(), journaux: Journaux::default(), chemins: HashMap::new(), boites: Default::default(), demandes: Default::default(), finis: HashMap::new(), resumes: HashMap::new(), budget: 0, base: None, gardes: vec![], surveilles: HashMap::new(), imports: (0., HashSet::new()), imports_lus: false,
    veille: (0, 0), enquete: detective(lieux::projet_cite), partis: HashMap::new(), lancees: HashMap::new(), suivi: None, couleurs: None, disparus: HashMap::new(), connus: HashMap::new(), a_suivre: String::new(), a_ouvrir: String::new(), absent: false, annonceur: Annonceur::default(), dernier: Dernier::default(), trouves: HashMap::new(),
}));
pub fn moteur() -> MutexGuard<'static, Moteur> { MOTEUR.lock().unwrap_or_else(|e| e.into_inner()) }

/// Une ligne pour l'app.
pub fn dire(ligne: &str) {
    use std::io::Write;
    let mut s = std::io::stdout().lock();
    let _ = writeln!(s, "{ligne}").and_then(|_| s.flush());
}
/// Vide plutôt que faux : le contenu d'un dossier, par nom.
pub fn noms(d: &Path) -> Vec<String> { std::fs::read_dir(d).into_iter().flatten().flatten().map(|e| e.file_name().to_string_lossy().into_owned()).collect() }
/// Tous les fichiers d'un dossier et de ses sous-dossiers.
pub fn fichiers_sous(d: &Path) -> Vec<PathBuf> {
    let (mut r, mut reste) = (vec![], vec![d.to_path_buf()]);
    while let Some(d) = reste.pop() {
        for e in std::fs::read_dir(d).into_iter().flatten().flatten() { if e.file_type().is_ok_and(|t| t.is_dir()) { reste.push(e.path()) } else { r.push(e.path()) } }
    }
    r.sort();
    r
}
pub fn lire_json(f: &Path) -> Option<Value> { js::json(&std::fs::read(f).ok()?) }
pub fn chaine(p: &Path) -> String { p.to_string_lossy().into_owned() }

// ---------- Programmes ----------
impl Moteur {
    pub fn relever_programmes(&mut self) { if let Some(p) = mesure::programmes() { (self.processus, self.programmes_lus) = (Some(p), Some(Instant::now())); } }
    /// La liste de tous les programmes du PC coûte cher à Windows : trois secondes suffisent pour voir une app s'ouvrir. Un programme fermé se voit sans elle (`en_vie`).
    /// Un agent parti d'ici la veut à jour : son numéro a pu servir à un autre juste avant.
    pub fn suivre_programmes(&mut self) {
        let parti = self.suivi.as_ref().is_some_and(|s| s.departs.iter().any(|l| crate::suivi::tenir(l).etat == "cours"));
        if parti || self.programmes_lus.is_none_or(|t| t.elapsed() >= Duration::from_millis(2900)) { self.relever_programmes(); }
    }
    /// Windows redonne vite le numéro d'un programme fermé. Une session vue fermée le reste donc, même si son numéro revit ; relancée, elle a une autre heure de départ.
    pub fn pid_vivant(&mut self, s: &Value) -> bool {
        let depart = if s["procStart"].vrai() { &s["procStart"] } else { &s["startedAt"] };
        let cle = format!("{}@{}", s["sessionId"].texte(), depart.texte());
        if self.fermees.contains(&cle) { return false; }
        let pid = s["pid"].n() as u32;
        if !mesure::en_vie(pid) { self.fermees.insert(cle); return false; }
        let Some(p) = self.processus.as_ref().and_then(|p| p.get(&pid)) else { return true };
        let parti = s["procStart"].texte().parse::<f64>().unwrap_or(0.) / 1e4;
        if parti > 0. && p.depart as f64 > parti + 1000. { return false; } // parti après elle, comme après un redémarrage du PC : ce n'est pas elle
        ["claude", "node", "bun", "electron"].iter().any(|n| p.nom.contains(n)) // écarte un numéro recyclé par un autre programme
    }
    /// Un agent parti d'ici, à l'heure `parti`, est-il toujours là ?
    pub fn tourne(&self, pid: u32, parti: i64) -> bool {
        mesure::en_vie(pid) && self.processus.as_ref().and_then(|p| p.get(&pid)).is_none_or(|p| p.est_parti(parti) && ["claude", "codex", "node"].iter().any(|n| p.nom.starts_with(n)))
    }
    pub fn ouvert(&self, nom: &str) -> bool { self.processus.as_ref().is_none_or(|p| p.values().any(|p| p.nom.starts_with(nom))) }

    // ---------- Bases et journaux ----------
    pub fn journal_claude(&mut self, id: &str) -> Option<String> {
        if let Some(p) = self.chemins.get(id).filter(|p| Path::new(p).exists()) { return Some(p.clone()); } // Claude Code le déplace quand la conversation change de dossier, vers un worktree par exemple
        let racine = CLAUDE.join("projects");
        let p = noms(&racine).into_iter().map(|d| racine.join(d).join(format!("{id}.jsonl"))).find(|p| p.exists())?;
        let p = chaine(&p);
        self.chemins.insert(id.into(), p.clone());
        Some(p)
    }
    /// La base de Codex, ou rien s'il n'a jamais servi sur ce PC.
    pub fn ouvrir_codex(&mut self) -> Result<Option<&Connection>, String> {
        if self.base.is_none() {
            let l = match std::fs::read_dir(&*CODEX) { Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(None), Err(e) => return Err(e.to_string()), Ok(l) => l };
            let f = l.flatten().filter_map(|n| { let n = n.file_name().to_string_lossy().into_owned(); let v: u64 = n.strip_prefix("state_")?.strip_suffix(".sqlite")?.parse().ok()?; Some((v, n)) }).max();
            let Some((_, f)) = f else { return Ok(None) };
            let b = Connection::open_with_flags(CODEX.join(f), OpenFlags::SQLITE_OPEN_READ_ONLY).map_err(|e| e.to_string())?;
            let _ = b.busy_timeout(std::time::Duration::ZERO);
            (self.base, self.vu_codex) = (Some(b), VuCodex::default());
        }
        Ok(self.base.as_ref())
    }
    /// À chaque relevé : oublie ce qu'on savait de la base si elle a changé, ou si elle ne répond pas.
    pub fn suivre_codex(&mut self) {
        let version = self.base.as_ref().and_then(|b| b.prepare_cached("PRAGMA data_version").and_then(|mut q| q.query_row([], |l| l.get::<_, i64>(0))).ok());
        if version.is_none() || version != self.vu_codex.version { self.vu_codex = VuCodex { version, ..VuCodex::default() }; }
    }
    /// Une conversation de Codex et ses sous-agents : numéro et journal. Les trouver parcourt toute la base, et la page les redemande sans cesse pour les images et les bilans.
    pub fn famille_codex(&mut self, id: &str) -> Option<Vec<(String, String)>> {
        self.ouvrir_codex().ok()??; // le relevé ne l'ouvre pas quand Codex est fermé
        self.suivre_codex();
        if let Some(l) = self.vu_codex.familles.get(id) { return Some(l.clone()); }
        let mut q = self.base.as_ref()?.prepare_cached("SELECT id, rollout_path FROM threads WHERE id = ? OR source LIKE '%subagent%' AND instr(source, ?) > 0").ok()?;
        let l: Vec<(String, String)> = q.query_map([id, &format!("\"parent_thread_id\":\"{id}\"")], |l| Ok((l.get(0)?, l.get(1)?))).ok()?.flatten().collect();
        self.vu_codex.familles.insert(id.into(), l.clone());
        Some(l)
    }
    /// Une ligne de la base de Codex, si elle est ouverte ; les colonnes absentes sont vides.
    pub fn fil_codex<const N: usize>(&self, id: &str, colonnes: [&str; N]) -> Option<[String; N]> {
        self.base.as_ref()?.prepare_cached(&format!("SELECT {} FROM threads WHERE id = ?", colonnes.join(", "))).ok()?.query_row([id], |l| Ok(std::array::from_fn(|i| l.get::<_, Option<String>>(i).ok().flatten().unwrap_or_default()))).ok()
    }
    /// Codex recopie les conversations de Claude. Tant qu'il n'y a pas travaillé lui-même, la copie ferait double emploi.
    pub fn importe(&mut self, id: &str) -> bool {
        let f = CODEX.join("external_agent_session_imports.json");
        if !std::mem::replace(&mut self.imports_lus, true) && let Ok(m) = std::fs::metadata(&f) {
            let t = js::modifie(&m);
            if t != self.imports.0 && let Some(j) = lire_json(&f) { self.imports = (t, j["records"].l().iter().map(|r| format!("codex:{}", r["imported_thread_id"].texte())).collect()); }
        }
        self.imports.1.contains(id)
    }
}
impl Journaux {
    /// Où en est une conversation, d'après son journal : ce que les trois équipes ont en commun.
    pub fn fin(&mut self, equipe: &str, journal: &str) -> Option<Fin> {
        let de = |f: &FinClaude| Fin { ts: f.ts, arretee: if f.tour != 0 { f.tour } else { f.muette }, demande: f.demande, fin: 0, dit: f.dit.clone(), carte: f.carte(), fond: Some(f.fond.clone()).filter(|_| !f.stoppe), plan: f.plan.avancement() };
        match equipe {
            "codex" => self.codex.lire_fin(journal).map(|f| Fin { ts: f.ts, arretee: if f.en_tour { f.ts } else { 0 }, demande: f.debut, fin: f.fin, dit: f.dit.clone(), carte: f.carte().map(|c| c.texte.clone()), fond: None, plan: Value::Null }),
            "antigravity" => self.antigravity.lire_fin(journal).map(|f| de(&f.0)),
            _ => self.claude.lire_fin(journal).map(|f| de(&f)),
        }
    }
}
/// `arretee` : l'heure du dernier signe d'un tour pas fini, ou 0. `demande` : celle du dernier message reçu, ou du début du tour chez Codex.
pub struct Fin { pub ts: i64, pub arretee: i64, pub demande: i64, pub fin: i64, pub dit: Option<Dit>, pub carte: Option<String>, pub fond: Option<socle::attente::Fond>, pub plan: Value }
