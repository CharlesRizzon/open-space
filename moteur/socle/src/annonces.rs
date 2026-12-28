//! Quoi annoncer, quand, et avec quel bruit. Sans horloge ni disque : tout arrive en paramètre, pour pouvoir l'essayer.
use crate::js::{Lire, debut, longueur, net, serrer};
use crate::motif;
use serde_json::Value;
use std::collections::{HashMap, HashSet};

const MIN: i64 = 60_000;
pub fn court(s: &str, n: usize) -> String {
    let s = serrer(s);
    if longueur(&s) > n { format!("{}…", debut(&s, n - 1)) } else { s }
}

// ---------- Ce que dit un message ----------
// Un agent te demande quelque chose quand son app te montre une carte à boutons (`carte`, voir cartes.rs), et seulement là. Une question restée dans le texte ne compte pas : la tâche est finie.
const PANNE: &str = r"^(?:API Error|You['’]ve (?:hit|reached) your|Claude (?:AI )?usage limit|Prompt is too long|Credit balance|Invalid API key|Please run \/login)";

#[derive(Debug, Clone, PartialEq, Default)]
pub struct Extrait {
    pub question: bool,
    pub panne: bool,
    pub texte: String,
}
fn paragraphes(texte: &str) -> Vec<String> {
    let sans_code = motif!(r"```[\s\S]*?(```|$)").remplace(texte, |_| String::new());
    motif!(r"\n\s*\n").coupe(&sans_code).into_iter().map(|p| {
        let p = motif!(r"!?\[([^\]]*)\]\([^)]*\)").remplace(p, |m| m.t(1).into());
        let p = motif!(r"^\s*(#+|[-*>]|\d+\.)\s+", "m").remplace(&p, |_| String::new());
        net(&motif!(r"[*`]|__").remplace(&p, |_| String::new())).to_string()
    }).filter(|p| !p.is_empty() && !p.starts_with('|') && !p.starts_with("::") && !p.starts_with('<')).collect()
}
/// La panne, ou la question de sa carte ; sinon le premier paragraphe, là où se trouve le résultat.
pub fn extrait(texte: &str, panne: bool, carte: Option<&str>) -> Extrait {
    let p = paragraphes(texte);
    let premier = p.first().map_or("", |s| s);
    let panne = panne || motif!(PANNE, "i").test(premier);
    let texte = if panne && premier.is_empty() { "Claude a renvoyé une erreur." } else if panne { premier } else { carte.unwrap_or(premier) };
    Extrait { question: panne || carte.is_some(), panne, texte: court(texte, 220) }
}
/// L'app Claude dessine ses boutons sous une réponse qui finit par une question, quelques secondes après elle.
pub fn finit_par_question(texte: &str) -> bool { paragraphes(texte).last().is_some_and(|p| motif!(r"\?[\s»”\x22)]*$").test(p)) }
/// `extrait(texte, …).panne`, sans lire tout le message quand aucune panne n'y est nommée.
pub fn est_panne(texte: &str) -> bool {
    motif!(r"API Error|(?:hit|reached) your|usage limit|Prompt is too long|Credit balance|Invalid API key|\/login", "i").test(texte) && extrait(texte, false, None).panne
}

// ---------- Annonces ----------
// Une question ou une panne part tout de suite, avec le son. Une fin attend les autres quand des agents travaillent encore, et arrive sans bruit ;
// quand plus personne ne travaille, elle part tout de suite et sonne : c'est à l'utilisateur de relancer.
pub const CALME: i64 = 6000; // certains agents repartent tout seuls
pub const GROUPE: i64 = 2 * MIN; // le temps laissé aux autres fins pour se joindre à la première
pub const RAPPEL: i64 = 30 * MIN; // un seul rappel par question, jamais pendant une absence
pub const ECART: i64 = 15_000; // deux notifications de suite se recouvriraient ; seule une urgence passe devant

#[derive(Debug, Clone, Copy, PartialEq)]
pub enum Sorte { Urgent, Rappel, Fini }
#[derive(Debug, Clone, PartialEq)]
pub struct Annonce {
    pub sorte: Sorte,
    pub son: bool,
    pub taches: Vec<Value>,
}
#[derive(Clone, Copy)]
struct Vue { vu: i64, dit: i64, rappele: bool }
#[derive(Default)]
pub struct Annonceur {
    vues: Option<HashMap<String, Vue>>, // id + heure -> ce qui en a été dit
    fins: HashMap<String, i64>,         // pas encore annoncées -> depuis quand
    dernier: Option<i64>,
}
impl Annonceur {
    pub fn annoncer(&mut self, liste: &[Value], now: i64, occupe: bool, absent: bool) -> Option<Annonce> {
        let premier = self.vues.is_none();
        let vues = self.vues.get_or_insert_default();
        let fins = &mut self.fins;
        let (mut cles, mut urgent, mut rappels, mut pretes) = (HashSet::new(), vec![], vec![], vec![]);
        for q in liste {
            let (cle, t) = (format!("{}@{}", q["id"].s(), q["t"].n()), q["t"].n());
            let (type_fini, question) = (q["type"] == "fini", q["type"] == "question");
            cles.insert(cle.clone());
            if type_fini && q["enCours"].vrai() { fins.remove(&cle); vues.remove(&cle); continue; } // rien n'est fini tant que ses sous-conversations travaillent
            if q["geste"].vrai() { fins.remove(&cle); vues.insert(cle, Vue { vu: 0, dit: now, rappele: true }); continue; }
            let v = vues.entry(cle.clone()).or_insert(if premier || type_fini && q["parent"].vrai() { Vue { vu: 0, dit: t, rappele: now - t >= RAPPEL } } else { Vue { vu: now, dit: 0, rappele: false } }); // au lancement, la liste suffit
            if q["revenu"].vrai() { if !absent { rappels.push((q, cle)); } }
            else if v.dit == 0 {
                if now - v.vu < CALME { continue; }
                if type_fini && q["relais"] != "pret" { fins.entry(cle.clone()).or_insert(now); pretes.push((q, cle)); } else { v.dit = now; urgent.push(q.clone()); }
            } else if question && !v.rappele && !absent && now - v.dit >= RAPPEL { rappels.push((q, cle)); }
        }
        vues.retain(|c, _| cles.contains(c));
        fins.retain(|c, _| cles.contains(c));
        if !urgent.is_empty() { self.dernier = Some(now); return Some(Annonce { sorte: Sorte::Urgent, son: true, taches: urgent }); }
        if self.dernier.is_some_and(|d| now - d < ECART) { return None; }
        if !rappels.is_empty() {
            for (_, c) in &rappels { if let Some(v) = vues.get_mut(c) { if v.dit == 0 { v.dit = now; } v.rappele = true; } }
            self.dernier = Some(now);
            return Some(Annonce { sorte: Sorte::Rappel, son: true, taches: rappels.into_iter().map(|(q, _)| q.clone()).collect() });
        }
        if pretes.is_empty() || occupe && now - fins.values().min().copied().unwrap_or(now) < GROUPE { return None; }
        for (_, c) in &pretes { if let Some(v) = vues.get_mut(c) { v.dit = now; } fins.remove(c); }
        self.dernier = Some(now);
        Some(Annonce { sorte: Sorte::Fini, son: !occupe, taches: pretes.into_iter().map(|(q, _)| q.clone()).collect() })
    }
}
fn depuis(ms: i64) -> String {
    let m = ((ms as f64 / MIN as f64).round() as i64).max(1);
    if m < 60 { format!("{m} min") } else if m < 1440 { format!("{} h", m / 60) } else { format!("{} j", m / 1440) }
}
pub fn titre(sorte: Sorte, n: usize) -> String {
    match sorte { Sorte::Urgent => format!("{n} tâches à traiter"), Sorte::Rappel => format!("{n} tâches t'attendent toujours"), Sorte::Fini => format!("{n} tâches finies") }
}
pub fn phrase(q: &Value, sorte: Sorte, now: i64) -> String {
    let texte = q["texte"].s();
    if q["relais"] == "pret" { return "Le résumé est prêt. Ouvre Open Space pour continuer dans une conversation neuve.".into(); }
    if q["revenu"].vrai() { return format!("Tu l'avais mis de côté : {texte}"); }
    if sorte == Sorte::Rappel { return format!("T'attend depuis {} : {texte}", depuis(now - q["t"].n())); }
    if q["coupe"].vrai() { return texte.into(); }
    if q["verification"].vrai() { return format!("Vérification bloquée · {texte}"); }
    format!("{} : {texte}", if q["panne"].vrai() { "En panne" } else if q["type"] == "question" { "Te demande" } else { "C'est fait" })
}
