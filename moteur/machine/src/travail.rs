//! Organiser le travail : projets connus, liens préremplis, file d'attente, résumé d'absence, gros logiciels ouverts.
use crate::conso::Prog;
use crate::logiciels::{Logiciel, est_logiciel, reconnaitre};
use crate::mesure::{EPOQUE, Programme, ligne_de_commande};
use crate::{en_nombre, nombre, verrou};
use serde_json::{Value, json};
use socle::js::{self, Lire, encoder_uri, longueur, net};
use socle::motif;
use std::collections::{BTreeMap, HashMap, HashSet};
use std::path::Path;
use std::sync::{Arc, LazyLock, Mutex};

const MIN: i64 = 60_000;
const JOURNEE: i64 = 12 * 60 * MIN;
const PASSAGE: i64 = 30 * MIN; // moins que ça entre deux absences : tu n'as fait que passer, le résumé se prolonge

// ---------- Projets où lancer une conversation ----------
// La destination vient toujours des traces des logiciels ou du sélecteur de Windows.
// La page renvoie le dossier affiché pour détecter les changements de projet à nom égal.
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Source { Claude, Codex, Autre, Ajout, Trouve { claude: bool } } // Trouve : un projet où une conversation ouverte ailleurs a travaillé
#[derive(Clone, Debug)]
pub struct Lieu {
    pub cwd: String,
    pub t: f64,
    pub source: Source,
}
#[derive(Clone, Debug, PartialEq)]
pub struct Projet {
    pub nom: String,
    pub dossier: String,
    pub t: f64,
    pub claude: bool,
    pub codex: bool,
}
#[derive(Default)]
struct Connus { t: i64, tour: u32, liste: Arc<Vec<Projet>> }
static CONNUS: LazyLock<Mutex<Connus>> = LazyLock::new(Mutex::default);
pub fn oublier_projets() { let mut c = verrou(&CONNUS); c.t = 0; c.tour += 1; }
pub fn projets(lieux: impl FnOnce() -> Vec<Lieu>, projet: impl Fn(&str) -> String, racine: impl Fn(&str) -> Option<String>) -> Arc<Vec<Projet>> {
    let tour = { let c = verrou(&CONNUS); if js::maintenant() - c.t < 30_000 { return c.liste.clone(); } c.tour };
    let mut m: Vec<Projet> = vec![];
    let mut connus = HashMap::new();
    for Lieu { cwd, t, source } in lieux() {
        let (Some(dossier), nom) = (racine(&cwd).filter(|d| !d.is_empty()), projet(&cwd)) else { continue };
        if nom == "Hors projet" || motif!(r"^[a-z]:\\windows(\\|$)", "i").test(&dossier) { continue; }
        // Une trace plus ancienne compte aussi, mais seulement pour le même dossier.
        let ia = connus.entry(dossier.to_lowercase()).or_insert((false, false));
        match source { Source::Claude | Source::Trouve { claude: true } => ia.0 = true, Source::Codex => ia.1 = true, _ => {} }
        let v = m.iter().position(|p| p.nom == nom);
        if v.is_some_and(|i| m[i].t >= t || matches!(source, Source::Trouve { .. })) || !Path::new(&dossier).is_dir() { continue; } // un dossier seulement cité ne remplace pas celui qu'on connaît
        match std::fs::metadata(js::joindre(&dossier, ".git")) {
            Ok(s) if s.is_file() && source != Source::Ajout => continue, // une copie de travail de Git : on lance dans le projet lui-même
            Err(e) if !matches!(e.kind(), std::io::ErrorKind::NotFound | std::io::ErrorKind::NotADirectory) => continue,
            _ => {}
        }
        let p = Projet { nom, dossier, t, claude: false, codex: false };
        match v { Some(i) => m[i] = p, None => m.push(p) }
    }
    for p in &mut m {
        if let Some(&ia) = connus.get(&p.dossier.to_lowercase()) { (p.claude, p.codex) = ia; }
    }
    m.sort_by(|a, b| b.t.total_cmp(&a.t));
    let (l, mut c) = (Arc::new(m), verrou(&CONNUS));
    if c.tour == tour { c.t = js::maintenant(); c.liste = l.clone(); } // oubliés pendant la lecture : on relira
    l
}

// ---------- Liens ----------
// Claude, Codex et Antigravity remplissent la zone de message sans l'envoyer. Claude coupe vers 14 000 caractères, et Windows a accepté 28 000 caractères de lien à l'essai.
const TEXTE_MAX: usize = 13_000;
const LIEN_MAX: usize = 28_000;
/// L'app Gemini ne reçoit ni texte ni dossier : la page copie la demande, et ce lien ouvre l'app (Programme.cs) ou son site.
pub const GEMINI: &str = "https://gemini.google.com/app";
pub fn gemini_la() -> bool { Path::new(&js::joindre(&std::env::var("LOCALAPPDATA").unwrap_or_default(), "Google\\Gemini\\Gemini.exe")).exists() }
pub fn equipe_de(e: &str) -> &'static str { ["claude", "codex", "antigravity", "gemini"].into_iter().find(|x| *x == e).unwrap_or("claude") }
/// Un champ vide est absent.
#[derive(Clone, Copy, Debug, Default)]
pub struct Neuf<'a> {
    pub equipe: &'a str,
    pub dossier: &'a str,
    pub texte: &'a str,
    /// Celui du projet chez Antigravity.
    pub numero: &'a str,
}
pub fn lien_neuf(n: Neuf) -> String {
    let mut p = vec![];
    let mut mettre = |cle: &str, v: &str| if !v.is_empty() { p.push(format!("{cle}={}", encoder_uri(v))) };
    let base = match n.equipe {
        "gemini" => return GEMINI.into(),
        "antigravity" => { mettre("prompt", n.texte); mettre("project", n.numero); "antigravity://open" }
        e => {
            let (base, cle, message) = if e == "codex" { ("codex://threads/new", "path", "prompt") } else { ("claude://code/new", "folder", "q") };
            mettre(message, n.texte);
            if Path::new(n.dossier).exists() { mettre(cle, n.dossier); }
            base
        }
    };
    if p.is_empty() { base.into() } else { format!("{base}?{}", p.join("&")) }
}
pub fn tient(texte: &str) -> bool { longueur(texte) <= TEXTE_MAX && encoder_uri(texte).len() < LIEN_MAX - 1000 }

// ---------- Relais ----------
/// Le premier message de la nouvelle conversation quand l'ancienne ne peut pas recevoir de demande d'ici : où lire son journal, et son dernier message, dont la fin est gardée s'il est trop long.
pub fn passation(nom: &str, journal: &str, dernier: &str) -> String {
    let debut = format!("Relais d'une conversation précédente : « {nom} ». Continue sa tâche.

Son journal : {journal}
Il peut être très gros : ne le lis pas en entier. Pars de la fin, puis cherche mes messages. Retrouve ce que je veux obtenir, ce que j'ai décidé ou refusé, ce qui est fait, ce qui reste et ce qui a échoué.

Vérifie ensuite l'état réel des fichiers. Avant de modifier quoi que ce soit, dis-moi en deux phrases où on en est.");
    let (dernier, mut place) = (net(dernier), 6000);
    while !dernier.is_empty() && place > 100 {
        let bout = js::fin(dernier, place);
        let t = format!("{debut}\n\nSon dernier message :\n\n{}{}", if bout.len() < dernier.len() { "[…] " } else { "" }, net(bout));
        if tient(&t) { return t; }
        place /= 2; // des signes longs à écrire dans un lien
    }
    debut
}
/// Le résumé demandé à l'ancienne conversation est lu dans sa réponse : plus besoin de le copier.
pub fn resume_de(t: &str) -> Option<String> {
    let i = motif!(r"Relais d['’]une conversation précédente", "i").trouve(t)?.debut();
    let debut = motif!(r"^(`{3,})[^\n`]*\n", "m").toutes(&t[..i]).last()?.fin();
    let fin = motif!(r"^(`{3,})\s*$", "m").toutes(&t[debut..]).last()?.debut(); // jusqu'à la dernière clôture : le résumé peut contenir ses propres blocs de code
    let r = net(&t[debut..debut + fin]);
    (!r.is_empty() && tient(r)).then(|| r.into())
}

// ---------- File d'attente ----------
// Une idée peut attendre que le projet soit connu d'une IA. Les anciennes tâches peuvent être sans texte ou porter « lourd ».
static RETIREE: Mutex<Option<(usize, Value)>> = Mutex::new(None); // la dernière note retirée, pour « Annuler »
#[derive(Clone, Debug, PartialEq)]
pub struct Note {
    pub texte: String,
    pub projet: String,
    pub equipe: String,
    pub lourd: bool,
}
pub fn propre(v: &Value) -> Option<Note> {
    let texte = v["texte"].texte();
    let texte = net(&texte);
    if !tient(texte) { return None; }
    Some(Note { texte: texte.into(), projet: v["projet"].s().into(), equipe: equipe_de(v["equipe"].s()).into(), lourd: v["lourd"] == true })
}
/// Son nom dans la liste et les notifications.
pub fn titre_note(n: &Value) -> String {
    let ia = match n["equipe"].s() { "codex" => "Codex", "antigravity" => "Antigravity", "gemini" => "Gemini", _ => "Claude" };
    if n["texte"].vrai() { n["texte"].texte() } else { format!("Nouvelle tâche avec {ia}") }
}
fn base36(mut n: u64) -> String {
    let mut r = vec![];
    loop { r.push(char::from_digit((n % 36) as u32, 36).unwrap_or('0')); n /= 36; if n == 0 { break; } }
    r.into_iter().rev().collect()
}
pub fn noter(s: &mut Value, v: &Value, now: i64) -> bool {
    let (Some(n), Some(file)) = (propre(v), s["file"].as_array_mut()) else { return false };
    // Une équipe explicitement vide réserve la note pour plus tard. Un champ absent garde le défaut historique.
    let equipe = if v["equipe"] == "" { "" } else { &n.equipe };
    let champs = [("texte", json!(n.texte)), ("projet", json!(n.projet)), ("equipe", json!(equipe)), ("lourd", json!(n.lourd))];
    let i = match file.iter().position(|x| !v["id"].is_null() && x["id"] == v["id"]) {
        Some(i) => i,
        None if file.len() >= 200 => return false,
        None => { file.push(json!({ "id": format!("note{}{:0>3}", base36(now.max(0) as u64), base36((uuid::Uuid::new_v4().as_u128() % 46_656) as u64)), "t": now })); file.len() - 1 }
    };
    for (c, x) in champs { file[i][c] = x; }
    if let Some(note) = file[i].as_object_mut() {
        note.remove("dossier");
        if let Some(d) = v["dossier"].as_str() { note.insert("dossier".into(), d.into()); }
    }
    true
}
pub fn retirer(s: &mut Value, id: &str) -> Option<Value> {
    let file = s["file"].as_array_mut()?;
    let i = file.iter().position(|x| x["id"] == id)?;
    let note = file.remove(i);
    *verrou(&RETIREE) = Some((i, note.clone()));
    Some(note)
}
pub fn remettre(s: &mut Value, id: &str) -> bool {
    let (Some(file), mut r) = (s["file"].as_array_mut(), verrou(&RETIREE)) else { return false };
    match r.take_if(|r| r.1["id"] == id) { Some((i, note)) => { file.insert(i.min(file.len()), note); true } None => false }
}
pub fn libre(projet: &str, agents: &[Value]) -> bool { !agents.iter().any(|a| a["projet"] == projet && a["etat"] != "pause") }
/// Une tâche lourde attend aussi qu'Unreal ait fini, quel que soit le projet, et une seule est proposée à la fois. Pendant ce temps, les tâches légères du projet passent devant.
/// occupe : `None` pour regarder le PC.
pub fn file(s: &Value, agents: &[Value], occupe: Option<bool>) -> Vec<Value> {
    let (mut vus, mut occupe) = (HashSet::new(), occupe.unwrap_or_else(|| !verrou(&MACHINE).travaux.is_empty()));
    s["file"].l().iter().map(|n| {
        let (projet, lourd) = (n["projet"].s(), n["lourd"].vrai());
        let place = projet.is_empty() || !vus.contains(projet) && libre(projet, agents);
        let attend = place && lourd && occupe;
        if !attend { vus.insert(projet); }
        if lourd && place { occupe = true; }
        let mut n = n.clone();
        n["pret"] = json!(place && !attend);
        if attend { n["attend"] = json!(true); }
        n
    }).collect()
}
pub fn suivante(s: &Value, projet: &str, agents: &[Value]) -> Option<Value> { file(s, agents, None).into_iter().find(|n| n["projet"] == projet && n["pret"] == true) }
pub fn lourde_prete(s: &Value, agents: &[Value]) -> Option<Value> { file(s, agents, None).into_iter().find(|n| n["lourd"].vrai() && n["pret"] == true) }

// ---------- Absence ----------
/// L'app Windows signale un retour après dix minutes sans clavier ni souris. Le résumé se vide à mesure que tu traites ses lignes.
pub fn retour(s: &mut Value, v: &Value, now: i64) -> bool {
    let (de, a) = (en_nombre(&v["de"]), en_nombre(&v["a"]));
    if !(de > 0. && a > de && a <= (now + MIN) as f64) { return false; }
    let x = &s["absence"];
    let de = if x.vrai() && de - en_nombre(&x["a"]) < PASSAGE as f64 { en_nombre(&x["de"]).min(de) } else { de }; // après un vrai temps de travail, seule la dernière absence compte
    s["absence"] = json!({ "de": nombre(de), "a": nombre(a) });
    true
}
/// `null` quand il n'y a rien à dire.
pub fn absence(s: &mut Value, taches: &[Value], now: i64) -> Value {
    let x = s["absence"].clone();
    if !x.vrai() { return Value::Null; }
    let (de, a) = (en_nombre(&x["de"]), en_nombre(&x["a"]));
    if now as f64 - a > JOURNEE as f64 { s["absence"] = Value::Null; return Value::Null; }
    let t = |q: &Value| en_nombre(&q["t"]);
    let rang = |q: &Value| if q["panne"].vrai() { 0 } else if q["type"] == "question" { 1 } else { 2 };
    let mut l: Vec<_> = taches.iter().filter(|q| t(q) >= de && t(q) <= a && q["geste"] != "tard" && !(q["type"] == "fini" && (q["parent"].vrai() || q["enCours"].vrai() || q["attente"].vrai()))).collect(); // celle qui attend autre chose est dans « En attente » : elle n'est pas finie
    if l.is_empty() { return Value::Null; }
    l.sort_by(|p, q| rang(p).cmp(&rang(q)).then(t(q).total_cmp(&t(p))));
    let lignes = l.into_iter().map(|q| {
        let mut r = json!({});
        for c in ["id", "nom", "projet", "etat", "texte"] {
            if c == "etat" { r[c] = json!(["panne", "question", "fini"][rang(q)]); } else if let Some(v) = q.get(c) { r[c] = v.clone(); }
        }
        r["lien"] = json!(q["lien"].vrai());
        r
    }).collect();
    let mut r = x;
    r["lignes"] = Value::Array(lignes);
    r
}

// ---------- Machine ----------
// Les gros logiciels ouverts, reconnus à leur ligne de commande (logiciels.rs). Une seule tâche Unreal lourde à la fois sur ce PC : sa fin s'annonce.
#[derive(Clone, Debug, PartialEq)]
pub struct Ouvert {
    pub nom: String,
    pub quoi: String,
    pub projet: String,
    /// Son départ, comme `Date.now()`.
    pub t: i64,
}
#[derive(Clone, Debug, PartialEq)]
pub struct Travail {
    pub quoi: String,
    pub projet: String,
    pub t: i64,
    pub pids: Vec<u32>,
}
#[derive(Default)]
struct Machine {
    ouverts: Arc<HashMap<u32, Option<Ouvert>>>, // `None` si ce n'en est pas un
    travaux: Vec<Travail>,
    bilan: Option<Vec<Travail>>,
    vus: Vec<u32>,
    vide: i64,
    depuis: i64,
}
static MACHINE: LazyLock<Mutex<Machine>> = LazyLock::new(Mutex::default);
/// Renvoie ce qu'Unreal vient de finir. processus : `mesure::programmes()`. Un seul appel à la fois.
pub fn surveiller_machine(processus: &BTreeMap<u32, Programme>, now: i64) -> Option<Vec<Travail>> {
    let l: Vec<&Programme> = processus.values().filter(|p| est_logiciel(&p.nom)).collect();
    let cle: Vec<u32> = l.iter().map(|p| p.pid).collect();
    let a_lire = { let m = verrou(&MACHINE); cle != m.vus || m.vide != 0 };
    // ligne de commande demandée seulement quand les processus changent
    let lus = a_lire.then(|| l.iter().map(|p| (p.pid, ligne_de_commande(p.pid).and_then(|l| reconnaitre(&p.nom, &l)).map(|Logiciel { nom, quoi, projet }| Ouvert { nom, quoi, projet, t: if p.depart > 0 { p.depart - EPOQUE } else { now } }))).collect());
    let mut m = verrou(&MACHINE);
    if let Some(o) = lus { m.ouverts = Arc::new(o); m.vus = cle; }
    let mut groupes: Vec<((&str, &str), Travail)> = vec![];
    for pid in &m.vus {
        let Some(Some(x)) = m.ouverts.get(pid) else { continue };
        if x.nom != "Unreal" { continue; }
        let k = (x.quoi.as_str(), x.projet.as_str());
        match groupes.iter_mut().find(|g| g.0 == k) {
            Some((_, v)) => { v.t = v.t.min(x.t); v.pids.push(*pid); }
            None => groupes.push((k, Travail { quoi: if x.quoi.is_empty() { "Éditeur" } else { &x.quoi }.into(), projet: x.projet.clone(), t: x.t, pids: vec![*pid] })),
        }
    }
    let mut actuels: Vec<Travail> = groupes.into_iter().map(|g| g.1).collect();
    actuels.sort_by_key(|x| x.t);
    if !actuels.is_empty() {
        if m.travaux.is_empty() { m.depuis = now; }
        m.bilan = Some(actuels.clone());
        m.travaux = actuels;
        m.vide = 0;
        return None;
    }
    if m.travaux.is_empty() { return None; }
    if m.vide == 0 { m.vide = now; }
    if now - m.vide < 10_000 { return None; } // entre deux étapes d'un même script, Unreal disparaît quelques secondes
    m.travaux.clear();
    m.vide = 0;
    if now - m.depuis > MIN { m.bilan.clone() } else { None }
}
pub fn logiciels() -> Arc<HashMap<u32, Option<Ouvert>>> { verrou(&MACHINE).ouverts.clone() }
/// progs : ceux de conso.rs.
pub fn nouveau(progs: &[Prog]) -> bool { let o = logiciels(); progs.iter().any(|p| est_logiciel(&p.nom) && !o.contains_key(&p.pid)) }
/// [{ quoi, projet, t }]. seuls : les programmes qu'aucun agent n'a lancés.
pub fn machine(seuls: Option<&HashSet<u32>>) -> Vec<Value> {
    verrou(&MACHINE).travaux.iter().filter(|t| seuls.is_none_or(|s| t.pids.iter().any(|p| s.contains(p)))).map(|t| json!({ "quoi": t.quoi, "projet": t.projet, "t": t.t })).collect()
}
pub fn titre_travail(t: &Travail) -> String { if t.projet.is_empty() { format!("{} Unreal", t.quoi) } else { format!("{} de {}", t.quoi, t.projet) } }
