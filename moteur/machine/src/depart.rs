//! Les agents lancés d'ici : leurs programmes, leurs limites, leur suivi et leur arrêt. repondre.rs leur parle.
use crate::{mesure, repondre, verrou};
use serde_json::{Value, json};
use socle::js::{self, Lire, maintenant, net};
use socle::motif;
use std::ffi::OsString;
use std::io::{BufRead, BufReader, Read};
use std::os::windows::process::CommandExt;
use std::path::Path;
use std::process::{Child, Command, Stdio};
use std::sync::{Arc, LazyLock, Mutex};
use std::time::Duration;

const PAQUETS: &str = r"Software\Classes\Local Settings\Software\Microsoft\Windows\CurrentVersion\AppModel\Repository\Packages";
pub(crate) const SANS_FENETRE: u32 = 0x0800_0000; // CREATE_NO_WINDOW

/// Pour les essais (`BUREAU_FAUX_AGENT`) : un script lancé par Node à la place de Claude et de Codex.
pub fn faux() -> &'static str {
    static FAUX: LazyLock<String> = LazyLock::new(|| std::env::var("BUREAU_FAUX_AGENT").unwrap_or_default());
    &FAUX
}
fn node() -> String { std::env::var("BUREAU_NODE").ok().filter(|n| !n.is_empty()).unwrap_or_else(|| "node".into()) }

// ---------- Les programmes ----------
/// Leurs chemins, ou vide s'il manque ou n'est pas connecté.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Programmes {
    pub claude: String,
    pub codex: String,
}
impl Programmes {
    pub fn de(&self, equipe: &str) -> &str { match equipe { "claude" => &self.claude, "codex" => &self.codex, _ => "" } }
}
fn la(f: &str) -> bool { Path::new(f).exists() }
fn dans_path(nom: &str) -> String { std::env::var("PATH").unwrap_or_default().split(';').filter(|d| !d.is_empty()).map(|d| js::joindre(d, nom)).find(|f| la(f)).unwrap_or_default() }
fn chercher_claude() -> String { let local = js::joindre(&js::chez_moi(), ".local\\bin\\claude.exe"); if la(&local) { local } else { dans_path("claude.exe") } }
/// Celui de l'app installée, le même que le sien ; son dossier change de nom à chaque version.
fn chercher_codex() -> String {
    let base = std::env::var("ProgramFiles").unwrap_or_else(|_| "C:\\Program Files".into());
    let exe = |c: &String| motif!(r"OpenAI\.Codex_[\w.]+?__\w+").trouve(c).map(|m| js::joindre(&base, &format!("WindowsApps\\{}\\app\\resources\\codex.exe", m.tout())));
    mesure::sous_cles(PAQUETS).iter().filter_map(exe).rfind(|f| la(f)).unwrap_or_else(|| dans_path("codex.exe"))
}
static VUS: Mutex<(i64, Option<Programmes>)> = Mutex::new((0, None));
/// claude, codex : leurs dossiers de réglages.
pub fn programmes(claude: &Path, codex: &Path) -> Programmes {
    if !faux().is_empty() { return Programmes { claude: node(), codex: node() }; }
    let (t, vus) = verrou(&VUS).clone();
    let p = vus.filter(|p| maintenant() - t <= 10 * 60_000 && (p.codex.is_empty() || la(&p.codex))).unwrap_or_else(|| {
        let p = Programmes { claude: chercher_claude(), codex: chercher_codex() };
        *verrou(&VUS) = (maintenant(), Some(p.clone()));
        p
    });
    let connecte = |exe, preuve: std::path::PathBuf| if preuve.exists() { exe } else { String::new() };
    Programmes { claude: connecte(p.claude, claude.join(".credentials.json")), codex: connecte(p.codex, codex.join("auth.json")) }
}

// ---------- Les limites ----------
/// Pour Codex : ni serveurs MCP, ni extensions, qui agissent hors de son bac à sable.
/// serre : il n'écrit que dans le dossier, sans le dossier temporaire ni ceux que son app lui ouvre d'habitude.
pub fn sans_outils(config: &str, serre: bool) -> Vec<String> {
    let config: toml::Table = config.trim_start_matches('\u{feff}').parse().unwrap_or_default(); // illisible : Codex ne démarrera pas non plus
    let mcp: Vec<String> = config.get("mcp_servers").and_then(|m| m.as_table()).map_or(vec![], |m| m.keys().map(|n| format!("{}={{enabled=false}}", json!(n))).collect());
    let mcp = (!mcp.is_empty()).then(|| format!("mcp_servers={{{}}}", mcp.join(","))); // d'un bloc : Codex coupe aux points un nom donné à part, guillemets ou non
    let mut r: Vec<String> = ["plugins", "apps", "browser_use", "computer_use"].iter().flat_map(|f| ["--disable".into(), f.to_string()]).collect();
    let c = ["sandbox_workspace_write.writable_roots=[]", "sandbox_workspace_write.exclude_tmpdir_env_var=true", "sandbox_workspace_write.exclude_slash_tmp=true"];
    r.extend(c.into_iter().filter(|_| serre).map(String::from).chain(mcp).flat_map(|x| ["-c".into(), x]));
    r
}
/// Les variables du moteur dont le nom convient.
pub(crate) fn variables(garder: impl Fn(&str) -> bool) -> Vec<(OsString, OsString)> { std::env::vars_os().filter(|(k, _)| { let k = k.to_string_lossy(); !k.starts_with('=') && garder(&k) }).collect() }
/// Lancé depuis une session Claude ou Codex, il se croirait dedans.
pub fn environnement() -> Vec<(OsString, OsString)> {
    variables(|k| motif!(r"^(CLAUDE_CONFIG_DIR|CODEX_HOME)$", "i").test(k) || !motif!(r"^(claude|anthropic|codex|bureau_)|^(NODE_TEST_CONTEXT|NODE_OPTIONS|PORT)$", "i").test(k))
}
/// L'agent prêt à partir : son dossier, son environnement, sans fenêtre. Le faux prend sa place pendant les essais.
pub(crate) fn commande(exe: &str, equipe: &str, args: &[String], dossier: &str) -> Command {
    mesure::garder_ses_tuyaux();
    let mut c = Command::new(exe);
    if !faux().is_empty() { c.args([faux(), equipe]); }
    c.args(args).current_dir(dossier).env_clear().envs(environnement()).creation_flags(SANS_FENETRE).stdin(Stdio::piped());
    c
}
pub(crate) fn pas_lance(exe: &str, e: &std::io::Error) -> String {
    match e.kind() { std::io::ErrorKind::NotFound => format!("spawn {exe} ENOENT"), std::io::ErrorKind::PermissionDenied => format!("spawn {exe} EACCES"), _ => format!("spawn {exe} {e}") }
}
/// Attend la fin sans empêcher un autre fil de l'arrêter.
pub(crate) fn attendre(p: &Mutex<Child>) { while matches!(verrou(p).try_wait(), Ok(None)) { std::thread::sleep(Duration::from_millis(30)); } }
/// Chaque ligne de JSON d'un programme, jusqu'à ce qu'il se taise.
pub(crate) fn lignes(sortie: impl Read, mut recu: impl FnMut(Value)) {
    let (mut s, mut l) = (BufReader::new(sortie), vec![]);
    while matches!(s.read_until(b'\n', &mut l), Ok(n) if n > 0) {
        if l.ends_with(b"\n") && let Some(m) = js::json(&l) { recu(m); }
        l.clear();
    }
}

// ---------- Départ, suivi, arrêt ----------
/// Un agent démarré d'ici, ou à qui on a répondu d'ici (repondre.rs). Gardé dans taches.json.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Depart {
    /// Celui de l'agent ; Codex choisit le sien, connu dès sa première ligne.
    pub id: String,
    pub t: i64,
    pub pid: u32,
    pub nom: String,
    pub projet: String,
    pub equipe: String,
    pub dossier: String,
    pub lien: String,
    pub sortie: String,
    /// cours, fini ou arrete ; file et recue pour une réponse à Codex.
    pub etat: String,
    pub connu: bool,
    pub reponse: bool,
    /// La conversation qu'il continue à part, parce que son app la tient ; vide sinon.
    pub de: String,
    /// Lancé d'ici, avec tes accords. Sans lui ni `reponse`, il date de la 1.1.0 : il travaillait seul, même app fermée.
    pub direct: bool,
    /// La réponse, gardée tant qu'elle n'est pas arrivée.
    pub texte: Option<String>,
    /// Pourquoi elle n'est pas arrivée, ou s'est arrêtée.
    pub echec: Option<String>,
    /// 0 tant qu'il n'a pas fini.
    pub fin: i64,
    pub mot: Option<String>,
}
/// Partagé avec les fils qui suivent l'agent. À ne verrouiller que le temps d'une lecture ou d'une écriture.
pub type Lien = Arc<Mutex<Depart>>;
impl Depart {
    pub fn lire(v: &Value) -> Option<Depart> {
        let (s, si) = (|c: &str| v[c].texte(), |c: &str| v[c].vrai().then(|| v[c].texte()));
        if !v["id"].vrai() || !v["sortie"].vrai() { return None; }
        Some(Depart { id: s("id"), t: v["t"].n(), pid: v["pid"].n() as u32, nom: s("nom"), projet: s("projet"), equipe: s("equipe"), dossier: s("dossier"), lien: s("lien"), sortie: s("sortie"), etat: s("etat"), connu: v["connu"].vrai(), reponse: v["reponse"].vrai(), de: v["de"].s().into(), direct: v["direct"].vrai(), texte: si("texte"), echec: si("echec"), fin: v["fin"].n(), mot: si("mot") })
    }
    pub fn json(&self) -> Value {
        let mut r = json!({ "id": self.id, "t": self.t, "pid": self.pid, "nom": self.nom, "projet": self.projet, "equipe": self.equipe, "dossier": self.dossier });
        let mut mettre = |la: bool, c: &str, v: Value| if la { r[c] = v; };
        mettre(self.reponse || !self.lien.is_empty(), "lien", json!(self.lien));
        mettre(true, "sortie", json!(self.sortie));
        mettre(true, "etat", json!(self.etat));
        mettre(self.connu, "connu", json!(true));
        mettre(self.reponse, "reponse", json!(true));
        mettre(!self.de.is_empty(), "de", json!(self.de));
        mettre(self.direct, "direct", json!(true));
        mettre(self.texte.is_some(), "texte", json!(self.texte));
        mettre(self.echec.is_some(), "echec", json!(self.echec));
        mettre(self.fin != 0, "fin", json!(self.fin));
        mettre(self.mot.is_some(), "mot", json!(self.mot));
        r
    }
}
fn lire(sortie: &str) -> String { std::fs::read(sortie).map_or(String::new(), |b| String::from_utf8_lossy(&b).into_owned()) }
/// tourne(pid) : le programme est-il toujours là ? Après un redémarrage d'Open Space, seul moyen de le savoir.
pub fn suivre(l: &Lien, tourne: &dyn Fn(u32) -> bool) {
    let d = verrou(l).clone();
    if d.equipe == "codex" && !d.connu && let Some(m) = motif!(r"^session id: ([\da-f-]{36})\s*$", "m").trouve(&lire(&d.sortie)) {
        let mut l = verrou(l);
        l.id = format!("codex:{}", m.t(1));
        l.connu = true;
    }
    if d.etat == "cours" && !tourne(d.pid) { let mut l = verrou(l); if l.etat == "cours" { l.etat = "fini".into(); } }
}
/// Vaut aussi pour les agents de repondre.rs.
pub fn arreter(l: &Lien) -> bool {
    let ici = repondre::en_vie(l); // sinon, parti d'un Open Space fermé depuis : son numéro a pu passer à un autre programme
    let (pid, parti) = { let l = verrou(l); (l.pid, l.t) };
    if !ici && !mesure::programmes().is_some_and(|p| p.get(&pid).is_some_and(|p| p.est_parti(parti))) { return false; }
    let pid = {
        let mut l = verrou(l);
        if l.etat != "cours" || l.pid == 0 { return false; }
        l.etat = "arrete".into(); // d'abord : sa fin n'est pas une panne
        l.pid
    };
    mesure::tuer_arbre(pid);
    true
}
/// Les lignes d'un programme, sans leurs couleurs : la dernière qui explique, sinon la dernière.
pub(crate) fn derniere_ligne(sortie: &str, explique: impl Fn(&str) -> bool) -> Option<String> {
    let t = motif!(r"\x1b\[[\d;?]*[A-Za-z]").remplace(sortie, |_| String::new());
    let l: Vec<&str> = t.split('\n').map(net).filter(|x| !x.is_empty()).collect();
    l.iter().rfind(|x| explique(x)).or(l.last()).map(|x| x.to_string())
}
/// Il n'a rien pu dire : la dernière ligne de sa sortie explique souvent pourquoi.
pub fn panne(l: &Depart) -> String { derniere_ligne(&lire(&l.sortie), |x| motif!(r"error|erreur|limit|login|denied", "i").test(x)).unwrap_or_else(|| "L'agent n'a pas pu démarrer.".into()) }
pub fn lien_de(l: &Depart) -> String {
    let n = l.id.split_once(':').map_or("", |x| x.1);
    if l.equipe != "codex" { format!("claude://resume?session={n}") } else if l.connu { format!("codex://threads/{n}") } else { String::new() }
}
