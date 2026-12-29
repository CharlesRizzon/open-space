//! Relancer un essai depuis la fiche. Avec le départ et la réponse, seul endroit où Open Space lance quelque chose dans un projet, et seulement sur ton clic.
//! La page n'envoie qu'une clé : la commande vient du journal, telle que l'agent l'a déjà lancée, sans ce qui l'entourait. Au moindre doute, pas de bouton.
use crate::bilan::{Essai, Etat, renseigner};
use socle::js::{fin, maintenant, net};
use socle::motif;
use std::collections::HashMap;
use std::io::Read;
use std::os::windows::process::CommandExt;
use std::path::Path;
use std::process::{Command, Stdio};
use std::sync::{Arc, Mutex, MutexGuard, PoisonError, mpsc};
use std::thread;
use std::time::Duration;

const DUREE_MAX: Duration = Duration::from_secs(10 * 60);
const GARDE: usize = 200_000;
const MONTRE: usize = 4000;
const SANS_FENETRE: u32 = 0x0800_0000; // CREATE_NO_WINDOW

fn risque(s: &str) -> bool { motif!(r"[$`<>|&;(){}%!^\r\n]").test(s) }
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Commande { pub ligne: String, pub env: Vec<(String, String)> }
/// Rien si on ne sait pas la relancer sans risque.
pub fn commande_de(e: &Essai) -> Option<Commande> {
    if e.genre == "build" || !e.connu || e.boucle || e.nom.to_lowercase().contains("unreal") { return None; } // Unreal et les builds sont lourds : ils restent aux agents
    let t = motif!(r"\s\d?>\s*(?:&\d|\/dev\/null|\$null)(?=\s|$)").remplace(&e.commande, |_| String::new());
    let (mut t, mut env) = (net(&t), Vec::<(String, String)>::new());
    loop {
        if let Some(m) = motif!(r"^(?:&|timeout\s+\S+|time|call|exec|command)\s+").trouve(t) { t = &t[m.fin()..]; }
        else if let Some(m) = motif!(r#"^([A-Za-z_]\w*)=("[^"]*"|'[^']*'|[^\s"']*)\s+"#).trouve(t) {
            let v = motif!(r#"^(["'])(.*)\1$"#).remplace_un(m.t(2), |v| v.t(2).into());
            if risque(&v) { return None; }
            env.retain(|x| x.0 != m.t(1));
            env.push((m.t(1).into(), v));
            t = &t[m.fin()..];
        } else { break; }
    }
    let t = motif!(r#"'([^'"]*)'"#).remplace(t, |m| format!("\"{}\"", m.t(1)));
    let veille = motif!(r"watch|--(?:ui|debug|headed|inspect\S*|serve)\b", "i").test(&t);
    let ecrit = motif!(r"(?:^|\s)(?:-u|--(?:update|fix|write|unsafe)\S*)(?=\s|=|$)|:(?:fix|write|update)\b", "i").test(&t);
    if risque(&t) || veille || ecrit || t.contains('\'') || t.contains("\\\"") || t.matches('"').count() % 2 == 1 { return None; }
    if t.contains(['*', '?', '[', ']']) && !motif!(r"^node(?:\.exe)?\s").test(&t) { return None; } // cmd ne développe pas les étoiles ; Node le fait lui-même
    let t = motif!(r#"(^|[\s"=])\/([a-z])(?=\/)"#, "i").remplace(&t, |m| format!("{}{}:", m.t(1), m.t(2)));
    Some(Commande { ligne: motif!(r#"^"[^"]*"|^\S+"#).remplace_un(&t, |m| m.tout().replace('/', "\\")), env })
}
pub fn relancable(essais: &[Essai]) -> bool {
    !essais.is_empty() && essais.len() <= 5 && essais.iter().all(|e| !e.dossier.is_empty() && commande_de(e).is_some() && Path::new(&e.dossier).exists())
}

/// L'essai qui tourne en ce moment.
#[derive(Clone, Debug, PartialEq)]
pub struct EnCours { pub id: String, pub cle: String }
struct Suivi {
    faits: Vec<(String, Vec<Essai>)>, // conversation -> essais relancés, dans la forme de ceux du journal
    cours: Option<(EnCours, u32)>, // avec son numéro de programme
}
static SUIVI: Mutex<Suivi> = Mutex::new(Suivi { faits: vec![], cours: None });
fn suivi() -> MutexGuard<'static, Suivi> { SUIVI.lock().unwrap_or_else(PoisonError::into_inner) }
pub fn en_cours() -> Option<EnCours> { suivi().cours.as_ref().map(|c| c.0.clone()) }
pub fn relances(id: &str) -> Vec<Essai> { suivi().faits.iter().find(|f| f.0 == id).map_or(vec![], |f| f.1.clone()) }
/// Pour actualiser le statut sans recopier la sortie des essais à chaque relevé.
pub fn derniere(id: &str) -> i64 { suivi().faits.iter().find(|f| f.0 == id).and_then(|f| f.1.last()).map_or(0, |e| e.t) }
fn tuer(pid: u32) {
    if pid != 0 { let _ = Command::new("taskkill").args(["/PID", &pid.to_string(), "/T", "/F"]).creation_flags(SANS_FENETRE).stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::null()).status(); }
}
/// À appeler quand l'app se ferme : l'essai s'arrête aussi.
pub fn arreter() {
    let pid = suivi().cours.as_ref().map_or(0, |c| c.1);
    tuer(pid);
}

struct Rendu { code: Option<i64>, sortie: String, coupe: bool }
/// Lit un tuyau jusqu'au bout, sans couper un caractère entre deux lectures.
fn ecouter(mut tuyau: impl Read, sortie: &Mutex<String>) {
    let (mut tampon, mut bloc) = (vec![], [0; 16 * 1024]);
    let noter = |b: &[u8]| {
        let mut s = sortie.lock().unwrap_or_else(PoisonError::into_inner);
        s.push_str(&String::from_utf8_lossy(b));
        if s.len() > 2 * GARDE { *s = fin(&s, GARDE).into(); }
    };
    while let Ok(n @ 1..) = tuyau.read(&mut bloc) {
        tampon.extend_from_slice(&bloc[..n]);
        let coupe = (1..=tampon.len().min(3)).find(|k| tampon[tampon.len() - k].leading_ones() as usize > *k).unwrap_or(0); // les premiers octets d'un caractère
        let entiers = tampon.len() - coupe;
        noter(&tampon[..entiers]);
        tampon.drain(..entiers);
    }
    noter(&tampon);
}
fn executer(c: &Commande, dossier: &str) -> Rendu {
    let mut p = Command::new(std::env::var("ComSpec").ok().filter(|s| !s.is_empty()).unwrap_or("cmd.exe".into()));
    p.raw_arg(format!("/d /s /c \"{}\"", c.ligne)).current_dir(dossier).creation_flags(SANS_FENETRE).stdin(Stdio::null()).stdout(Stdio::piped()).stderr(Stdio::piped());
    for (k, _) in std::env::vars_os() { if motif!(r"^BUREAU_|^NODE_TEST_CONTEXT$|^PORT$").test(&k.to_string_lossy()) { p.env_remove(k); } }
    p.env("CI", "1").env("NoDefaultCurrentDirectoryInExePath", "1").envs(c.env.iter().map(|(k, v)| (k, v))); // CI : les outils passent une fois et s'arrêtent, sans rien réécrire
    let mut p = match p.spawn() { Ok(p) => p, Err(e) => return Rendu { code: None, sortie: e.to_string(), coupe: false } };
    let pid = p.id();
    if let Some(c) = &mut suivi().cours { c.1 = pid; }
    let (sortie, (fini, attente)) = (Arc::new(Mutex::new(String::new())), mpsc::channel::<()>());
    let garde = thread::spawn(move || { let coupe = attente.recv_timeout(DUREE_MAX) == Err(mpsc::RecvTimeoutError::Timeout); if coupe { tuer(pid); } coupe });
    thread::scope(|s| {
        if let Some(t) = p.stdout.take() { s.spawn(|| ecouter(t, &sortie)); }
        if let Some(t) = p.stderr.take() { s.spawn(|| ecouter(t, &sortie)); }
    });
    let code = p.wait().ok().and_then(|s| s.code()).map(i64::from);
    drop(fini);
    let coupe = garde.join().unwrap_or(false);
    let sortie = sortie.lock().unwrap_or_else(PoisonError::into_inner);
    Rendu { code, sortie: fin(&sortie, GARDE).into(), coupe }
}
/// Faux si un autre essai tourne déjà : un seul à la fois, pour ne pas charger le PC. Vrai : il tourne à part, `en_cours` dit quand il a fini.
pub fn relancer(id: &str, cle: &str, essais: Vec<Essai>) -> bool {
    if !relancable(&essais) { return false; }
    {
        let mut s = suivi();
        if s.cours.is_some() { return false; }
        s.cours = Some((EnCours { id: id.into(), cle: cle.into() }, 0));
    }
    struct Fin;
    impl Drop for Fin { fn drop(&mut self) { suivi().cours = None; } }
    let id = id.to_string();
    let lance = thread::Builder::new().name("relance".into()).spawn(move || {
        let _fin = Fin;
        let mut vus = HashMap::<(String, String), Rendu>::new();
        for e in essais {
            let (Some(c), t) = (commande_de(&e), maintenant()) else { continue };
            let r = vus.entry((c.ligne.clone(), e.dossier.clone())).or_insert_with(|| executer(&c, &e.dossier));
            let mut y = Essai { filtre: String::new(), temoin: None, seul: true, code: true, t, relance: true, ..e };
            if r.coupe || r.code.is_none() {
                y.etat = Etat::Inconnu;
                y.preuve = Default::default();
            } else { renseigner(std::slice::from_mut(&mut y), r.code, &r.sortie); }
            let s = motif!(r"\x1b\[[\d;?]*[A-Za-z]").remplace(&r.sortie, |_| String::new()).replace("\r\n", "\n").replace('\r', "\n");
            y.sortie = net(&format!("{}{}", fin(s.trim_end(), MONTRE), if r.coupe { "\nArrêté au bout de 10 minutes." } else { "" })).into();
            let mut s = suivi();
            let i = s.faits.iter().position(|f| f.0 == id).unwrap_or_else(|| {
                if s.faits.len() > 50 { s.faits.remove(0); }
                s.faits.push((id.clone(), vec![]));
                s.faits.len() - 1
            });
            let l = &mut s.faits[i].1;
            l.push(y);
            if l.len() > 20 { l.remove(0); }
        }
    });
    if let Err(e) = &lance { eprintln!("relance {e}"); suivi().cours = None; }
    lance.is_ok()
}
