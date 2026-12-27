//! Qui fait travailler le PC : la part de CPU et de GPU de chaque agent, et le plus gourmand. Les mesures viennent de mesure.rs.
use crate::logiciels::reconnaitre;
use crate::mesure::{Releve, Sonde};
use crate::travail::Ouvert;
use crate::verrou;
use serde_json::{Value, json};
use socle::js::maintenant;
use socle::motif;
use std::collections::{HashMap, HashSet};
use std::sync::{Arc, LazyLock, Mutex};
use std::time::Duration;

const PAS: Duration = Duration::from_secs(3);
const VEILLE: i64 = 30_000; // plus personne ne regarde le bureau : la mesure s'arrête
const LISSAGE: f64 = 0.5; // part du dernier relevé dans la moyenne : les chiffres ne sautent pas
const MONTRE: f64 = 2.; // en %, seuils pour apparaître et disparaître. Un cœur à fond sur 32 fait 3 %
const CACHE: f64 = 1.;
const GOURMAND: f64 = 10.; // en %, le minimum pour être « le plus gourmand », et l'écart qu'il faut pour prendre la place
const AVANCE: f64 = 5.;
const TENUE: i64 = 10_000; // un logiciel relancé entre deux étapes garde sa place : l'étiquette ne clignote pas
const OUTILLAGE: &str = r"^(claude|codex|antigravity|language_server|node_repl|bash|sh|pwsh|powershell|cmd|conhost|git|rg)$"; // jamais annoncés comme un gros logiciel

#[derive(Clone, Debug, Default, PartialEq)]
pub struct Prog {
    pub pid: u32,
    pub pere: u32,
    /// En ms depuis 1601.
    pub depart: i64,
    pub nom: String,
    /// La conversation dont il porte le numéro : « claude:… », ou vide.
    pub marque: String,
    pub cpu: f64,
    /// Moteur du GPU -> part.
    pub gpu: Vec<(String, f64)>,
}
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Charge {
    pub cpu: f64,
    pub gpu: f64,
    /// Le programme qui charge le plus.
    pub quoi: String,
    pub premier: bool,
}
/// Un `Map` de JavaScript : l'ordre d'arrivée départage les égalités.
pub type Carte<T> = Vec<(String, T)>;
pub fn prendre<'a, T>(l: &'a [(String, T)], cle: &str) -> Option<&'a T> { l.iter().find(|x| x.0 == cle).map(|x| &x.1) }
fn case<'a, T: Default>(l: &'a mut Carte<T>, cle: &str) -> &'a mut T {
    let i = l.iter().position(|x| x.0 == cle).unwrap_or_else(|| { l.push((cle.into(), T::default())); l.len() - 1 });
    &mut l[i].1
}

#[derive(Debug, Default)]
pub struct Repartition {
    pub pc: Charge,
    pub agents: Carte<Charge>,
    pub autres: Carte<Charge>,
    /// pid -> l'agent, « * » pour Open Space, ou vide.
    pub maitres: HashMap<u32, String>,
}
#[derive(Default)]
struct Compte { cpu: f64, gpu: Carte<f64>, noms: Carte<f64> }
impl Compte {
    fn ajouter(&mut self, p: &Prog) {
        self.cpu += p.cpu;
        for (e, v) in &p.gpu { *case(&mut self.gpu, e) += v; }
    }
    fn finir(self) -> Charge {
        let mut quoi: Option<(String, f64)> = None;
        for n in self.noms { if quoi.as_ref().is_none_or(|q| n.1 > q.1) { quoi = Some(n); } }
        Charge { cpu: self.cpu.min(100.), gpu: self.gpu.iter().fold(0., |m: f64, x| m.max(x.1)).min(100.), quoi: quoi.map_or(String::new(), |q| q.0), premier: false }
    }
}
fn nom_prog(n: &str) -> &str {
    let nu = motif!(r"\.exe$", "i").trouve(n).map_or(n, |m| &n[..m.debut()]);
    if nu.is_empty() { "Windows" } else { nu }
}
/// Un programme appartient à la conversation dont il descend, ou dont il porte le numéro quand celui qui l'a lancé est déjà parti (un éditeur, un serveur).
/// sessions : pid -> id de l'agent ; ids : agents présents ; moi : le moteur.
pub fn repartir(progs: &[Prog], sessions: &HashMap<u32, String>, ids: &HashSet<String>, moi: u32) -> Repartition {
    let la: HashMap<u32, &Prog> = progs.iter().map(|p| (p.pid, p)).collect();
    fn maitre(p: &Prog, la: &HashMap<u32, &Prog>, sessions: &HashMap<u32, String>, ids: &HashSet<String>, moi: u32, connus: &mut HashMap<u32, String>) -> String {
        if let Some(m) = connus.get(&p.pid) { return m.clone(); }
        connus.insert(p.pid, String::new()); // une boucle s'arrête là
        let pere = la.get(&p.pere).filter(|x| x.depart <= p.depart).map_or(String::new(), |x| maitre(x, la, sessions, ids, moi, connus)); // un père plus jeune que son fils : le numéro a été repris par un autre
        let r = if p.pid == moi || p.nom.eq_ignore_ascii_case("open space.exe") { "*".into() } // Open Space lui-même, même relancé par un agent
            else if let Some(s) = sessions.get(&p.pid).filter(|s| !s.is_empty()) { s.clone() }
            else if pere != "*" && ids.contains(&p.marque) { p.marque.clone() } else { pere };
        connus.insert(p.pid, r.clone());
        r
    }
    let (mut connus, mut pc, mut agents, mut autres) = (HashMap::with_capacity(progs.len()), Compte::default(), Carte::<Compte>::new(), Carte::<Compte>::new());
    for p in progs {
        pc.ajouter(p);
        let (m, nom) = (maitre(p, &la, sessions, ids, moi, &mut connus), nom_prog(&p.nom));
        let c = if m.is_empty() { case(&mut autres, nom) } else if m == "*" { case(&mut autres, "Open Space") } else { case(&mut agents, &m) };
        c.ajouter(p);
        *case(&mut c.noms, nom) += p.cpu + p.gpu.iter().fold(0., |g: f64, x| g.max(x.1));
    }
    let tout = |m: Carte<Compte>| m.into_iter().map(|(k, c)| (k, c.finir())).collect();
    Repartition { pc: pc.finir(), agents: tout(agents), autres: tout(autres), maitres: connus }
}

fn fort(c: Option<&Charge>) -> f64 { c.map_or(0., |c| c.cpu.max(c.gpu)) }
fn moyenne(a: &Charge, b: &Charge) -> Charge { Charge { cpu: a.cpu + (b.cpu - a.cpu) * LISSAGE, gpu: a.gpu + (b.gpu - a.gpu) * LISSAGE, quoi: b.quoi.clone(), premier: false } }
fn suivre(avant: &Carte<Charge>, apres: &Carte<Charge>) -> Carte<Charge> {
    let mut m = Carte::new();
    for (k, a) in avant {
        match prendre(apres, k) {
            Some(b) => m.push((k.clone(), moyenne(a, b))),
            None => { let c = moyenne(a, &Charge { quoi: a.quoi.clone(), ..Charge::default() }); if c.cpu + c.gpu > 0.5 { m.push((k.clone(), c)); } }
        }
    }
    m.extend(apres.iter().filter(|(k, _)| prendre(avant, k).is_none()).cloned());
    m
}
/// Ce qui mérite d'être montré. Un CPU ou un GPU à 0 est absent.
#[derive(Clone, Debug, Default)]
pub struct Lisse {
    pub agents: Carte<Charge>,
    pub pc: Charge,
    pub autres: Carte<Charge>,
}
/// Moyenne glissante, puis ce qui mérite d'être montré.
#[derive(Default)]
pub struct Lisseur { pc: Option<Charge>, agents: Carte<Charge>, autres: Carte<Charge>, vus: HashSet<(bool, String)>, premier: String }
impl Lisseur {
    pub fn lisser(&mut self, r: &Repartition) -> Lisse {
        let pc = self.pc.as_ref().map_or_else(|| r.pc.clone(), |a| moyenne(a, &r.pc));
        self.agents = suivre(&self.agents, &r.agents);
        self.autres = suivre(&self.autres, &r.autres);
        let (mut montres, mut l) = (HashSet::new(), Carte::new());
        for (id, c) in &self.agents {
            let mut voir = |gpu, x: f64| {
                let cle = (gpu, id.clone());
                if x < if self.vus.contains(&cle) { CACHE } else { MONTRE } { return 0.; }
                montres.insert(cle);
                x.round()
            };
            let x = Charge { cpu: voir(false, c.cpu), gpu: voir(true, c.gpu), quoi: c.quoi.clone(), premier: false };
            if x.cpu > 0. || x.gpu > 0. { l.push((id.clone(), x)); }
        }
        self.vus = montres;
        let mut tete: Option<&(String, Charge)> = None;
        for a in &self.agents { if tete.is_none_or(|t| fort(Some(&a.1)) > fort(Some(&t.1))) { tete = Some(a); } }
        let (t, f) = (tete.map_or(0., |t| fort(Some(&t.1))), fort(prendre(&self.agents, &self.premier)));
        if t < GOURMAND { self.premier.clear(); } else if f < GOURMAND || t >= f + AVANCE { self.premier = tete.map_or(String::new(), |t| t.0.clone()); }
        if let Some(x) = l.iter_mut().find(|x| !self.premier.is_empty() && x.0 == self.premier) { x.1.premier = true; }
        let rond = |c: &Charge| Charge { cpu: c.cpu.round(), gpu: c.gpu.round(), ..Charge::default() };
        let mut autres: Vec<_> = self.autres.iter().filter(|(_, c)| fort(Some(c)) >= MONTRE).collect();
        autres.sort_by(|a, b| fort(Some(&b.1)).total_cmp(&fort(Some(&a.1))));
        let r = Lisse { agents: l, pc: rond(&pc), autres: autres.into_iter().take(4).map(|(n, c)| (n.clone(), rond(c))).collect() };
        self.pc = Some(pc);
        r
    }
}

#[derive(Clone, Debug, PartialEq)]
struct Tenu { nom: String, quoi: String, t: i64, vu: i64 }
#[derive(Debug, Default)]
pub struct Affiche {
    /// Les logiciels qu'aucun agent n'a lancés.
    pub seuls: HashSet<u32>,
    /// id -> (nom, activité), le dernier lancé d'abord.
    pub logiciels: Carte<Vec<(String, String)>>,
}
/// Les gros logiciels de chaque agent, un par nom, le dernier lancé d'abord. Sans aucun de connu, le programme qui charge vraiment le PC.
#[derive(Default)]
pub struct Afficheur { tenus: Carte<Vec<Tenu>> }
impl Afficheur {
    /// ouverts : tenu par travail.rs ; charge : id -> ce que montre le lisseur.
    pub fn afficher(&mut self, progs: &[Prog], maitres: &HashMap<u32, String>, ouverts: &HashMap<u32, Option<Ouvert>>, charge: &[(String, Charge)], now: i64) -> Affiche {
        let (mut vus, mut seuls) = (Carte::<Vec<Tenu>>::new(), HashSet::new());
        fn noter(vus: &mut Carte<Vec<Tenu>>, id: &str, x: Tenu) {
            let m = case(vus, id);
            match m.iter_mut().find(|v| v.nom == x.nom) { Some(v) => if x.t >= v.t { *v = x; }, None => m.push(x) }
        }
        for p in progs {
            let x = match ouverts.get(&p.pid) { Some(o) => o.as_ref().map(|o| (o.nom.clone(), o.quoi.clone())), None => reconnaitre(&p.nom, "").map(|l| (l.nom, l.quoi)) };
            let Some((nom, quoi)) = x else { continue };
            match maitres.get(&p.pid).filter(|m| !m.is_empty() && *m != "*") { Some(id) => noter(&mut vus, id, Tenu { nom, quoi, t: p.depart, vu: now }), None => { seuls.insert(p.pid); } }
        }
        let tenu = |id: &str, nom: &str| prendre(&self.tenus, id).is_some_and(|m| m.iter().any(|x| x.nom == nom));
        for (id, c) in charge {
            if prendre(&vus, id).is_none() && !c.quoi.is_empty() && !motif!(OUTILLAGE, "i").test(&c.quoi) && fort(Some(c)) >= if tenu(id, &c.quoi) { AVANCE } else { GOURMAND } { noter(&mut vus, id, Tenu { nom: c.quoi.clone(), quoi: String::new(), t: 0, vu: now }); }
        }
        for (id, m) in &self.tenus {
            for x in m {
                let la = prendre(&vus, id);
                if now - x.vu < TENUE && !la.is_some_and(|l| l.iter().any(|v| v.nom == x.nom)) && (x.t != 0 || la.is_none()) { case(&mut vus, id).push(x.clone()); }
            }
        }
        self.tenus = vus;
        let logiciels = self.tenus.iter().map(|(id, m)| {
            let mut m: Vec<_> = m.iter().collect();
            m.sort_by_key(|x| std::cmp::Reverse(x.t));
            (id.clone(), m.into_iter().map(|x| (x.nom.clone(), x.quoi.clone())).collect())
        }).collect();
        Affiche { seuls, logiciels }
    }
}

// ---------- Mesure en continu ----------
/// Ce que la page affiche, prêt à être posé sur chaque agent.
#[derive(Debug, Default)]
pub struct Vue {
    /// id -> { quoi, cpu, gpu, premier }
    pub agents: HashMap<String, Value>,
    /// id -> [{ nom, quoi }]
    pub logiciels: HashMap<String, Value>,
    /// { cpu, gpu, autres, gpuVu }
    pub pc: Value,
    pub seuls: HashSet<u32>,
}
#[derive(Default)]
struct Etat { sonde: bool, regarde: i64, echecs: u32, brut: Option<Arc<Releve>>, vue: Option<Arc<Vue>>, lisseur: Lisseur, afficheur: Afficheur }
static ETAT: LazyLock<Mutex<Etat>> = LazyLock::new(Mutex::default);

/// La page est affichée : on mesure.
pub fn regarder() {
    let mut e = verrou(&ETAT);
    e.regarde = maintenant();
    if e.sonde || e.echecs >= 3 { return; } // refusée trois fois de suite sur ce PC : on s'en passe
    e.sonde = std::thread::Builder::new().name("mesure".into()).spawn(mesurer).is_ok();
}
fn mesurer() {
    let mut sonde = Sonde::ouvrir();
    loop {
        if sonde.is_some() { std::thread::sleep(PAS); }
        {
            let mut e = verrou(&ETAT);
            let vu = maintenant() - e.regarde <= VEILLE;
            if sonde.is_none() || !vu {
                *e = Etat { regarde: e.regarde, echecs: e.echecs + vu as u32, ..Etat::default() };
                return;
            }
        }
        match sonde.as_mut().and_then(Sonde::relever) {
            Some(r) => { let mut e = verrou(&ETAT); (e.brut, e.vue, e.echecs) = (Some(Arc::new(r)), None, 0); }
            None => sonde = None,
        }
    }
}
/// Le dernier relevé, ou `None` tant que rien n'est mesuré.
pub fn releve() -> Option<Arc<Releve>> { verrou(&ETAT).brut.clone() }
/// agents : (id, pid), 0 sans programme. Rien tant que rien n'est mesuré.
pub fn conso(agents: &[(String, u32)], ouverts: &HashMap<u32, Option<Ouvert>>) -> Option<Arc<Vue>> {
    let mut e = verrou(&ETAT);
    let brut = e.brut.clone()?;
    if e.vue.is_none() {
        let r = repartir(&brut.p, &agents.iter().filter(|a| a.1 != 0).map(|a| (a.1, a.0.clone())).collect(), &agents.iter().map(|a| a.0.clone()).collect(), std::process::id());
        let l = e.lisseur.lisser(&r);
        let a = e.afficheur.afficher(&brut.p, &r.maitres, ouverts, &l.agents, maintenant());
        e.vue = Some(Arc::new(Vue {
            agents: l.agents.iter().map(|(id, c)| {
                let mut v = json!({ "quoi": c.quoi });
                if c.cpu > 0. { v["cpu"] = json!(c.cpu as i64); }
                if c.gpu > 0. { v["gpu"] = json!(c.gpu as i64); }
                if c.premier { v["premier"] = json!(true); }
                (id.clone(), v)
            }).collect(),
            logiciels: a.logiciels.iter().map(|(id, l)| (id.clone(), l.iter().map(|(nom, quoi)| json!({ "nom": nom, "quoi": quoi })).collect())).collect(),
            pc: json!({ "cpu": l.pc.cpu as i64, "gpu": l.pc.gpu as i64, "autres": l.autres.iter().map(|(nom, c)| json!({ "nom": nom, "cpu": c.cpu as i64, "gpu": c.gpu as i64 })).collect::<Vec<_>>(), "gpuVu": brut.gpu }),
            seuls: a.seuls,
        }));
    }
    e.vue.clone()
}
