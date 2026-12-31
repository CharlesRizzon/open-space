//! Quoi annoncer, quand, et avec quel bruit. Sans horloge ni disque : tout arrive en paramètre, pour pouvoir l'essayer.
use crate::js::{Lire, debut, longueur, net, serrer};
use crate::motif;
use crate::statut::{self, Statut};
use serde_json::Value;
use std::collections::{HashMap, HashSet};
use std::sync::{LazyLock, Mutex, PoisonError};

const MIN: i64 = 60_000;
pub fn court(s: &str, n: usize) -> String {
    let s = serrer(s);
    if longueur(&s) > n { format!("{}…", debut(&s, n - 1)) } else { s }
}

// ---------- Ce que dit un message ----------
// Un agent te demande quelque chose quand son app te montre une carte à boutons (`carte`, voir cartes.rs), quand son message finit par une question, ou quand il le déclare (statut.rs).
// Le reste de ses phrases ne décide de rien : ni « j'attends la CI », ni « dis-moi si ça te va ». Sans marque, seuls les faits de son journal disent s'il attend un travail ou s'il a changé des fichiers.
const PANNE: &str = r"^(?:API Error|You['’]ve (?:hit|reached) your|Claude (?:AI )?usage limit|Prompt is too long|Credit balance|Invalid API key|Please run \/login)";

// Te proposer de regarder n'est pas une question : son travail est fini, il ne manque que ton essai.
const PROPOSE: &str = r"\b(?:(?:peux|pourrais|veux)-tu|tu (?:peux|pourrais|veux)) (?:la |le |les |l['’])?(?:relire|tester|essayer|vérifier|regarder)\b";

// Te proposer de ranger sa conversation ne demande rien : son travail est fini. La question entière doit s'y tenir, après au plus un constat (« Tout est terminé ici : … ») : « Je publie et j'archive cette session ? » ou « J'archive ces fichiers ? » restent à traiter.
const ARCHIVER: &str = r"^(?:(?![^,:;–—]*\b(?:je|on|tu|vous|ou|i|we|you)\b)[^,:;–—?]+[,:;–—]\s*)?(?:(?:est-ce que|(?:veux|voulez|souhaites|souhaitez)-(?:tu|vous)|(?:tu|vous) (?:veux|voulez|souhaites|souhaitez)|dois-je|puis-je|faut-il|(?:est-ce que )?(?:je|on|tu|vous) (?:peux|peut|pouvez)|(?:do you )?want me to|would you like me to|should i|shall i|can i|may i) (?:que |qu['’])?)?(?:(?:j['’]|je |on |tu |vous )?(?:archives?|archiver|archivez)) (?:maintenant |donc |aussi |now )?(?:cette|la|ma|ta|ces|les|mes|tes|this|the|that|these) (?:(?!(?:ou|et)\b)[\p{L}\d]+ )?(?:sessions?|conversations?|discussions?|fils?|chats?)(?!\p{L})(?:(?!(?<!\p{L})(?:ou|et|puis|or|and|then|avant|après|before|after)(?!\p{L}))[^?,:;])*\?$";

// Une autre conversation attend l'utilisateur : « La conversation « Décor » attend encore ton feu vert ». C'est elle qui le lui demande, pas lui.
const RELAYE: &str = r"(?<!\p{L})(?:sessions?|conversations?)(?!\p{L})[^.]*(?<!\p{L})attend(?:ent)?(?!\p{L})[^.]*(?<!\p{L})(?:ton|ta|tes|toi|que tu)(?!\p{L})";
// À côté de cette phrase, tout ce qui s'adresse à toi doit renvoyer à l'autre conversation : « Écris-le là-bas, ou ici et je transmets ». Au moindre doute, il te demande vraiment quelque chose.
const TRANSMET: &str = r"(?<!\p{L})(?:là-bas|je (?:(?:le|la|les|lui|leur) )*(?:transmet|relaie|relaye))|(?<!\p{L})dans (?:sa|leurs?|cette|l['’]autre) (?:session|conversation)";
const POUR_LUI: &str = r"(?<!\p{L})(?:ton|ta|tes|tu|toi|moi|your?)(?!\p{L})|\bil (?:me |m['’]en )?(?:faut|manque)\b|\bj['’]ai besoin\b|\bje ne (?:peux|sais)\b|(?<!\p{L})bloqué|^(?:choisis|confirme|valide|réponds(?!-(?:lui|leur)))\b";
// Il a confié la suite à une autre conversation, nommée par un lien dans la même phrase.
const CONFIE: &str = r"(?:\bj['’]ai [^.]{0,40}?|(?<!\p{L})(?:conversation|session) (?:est|a été) |\bc['’]est )(?<!\p{L})(?:transmis|relayé|confié|lancé|envoyé)e?s?(?!\p{L})";

/// Le sujet est chez une autre conversation. Où elle en est décide de son statut à lui (`relayes.rs`, dans le moteur).
#[derive(Debug, Clone, PartialEq, Default)]
pub struct Relaye {
    pub phrase: String,     // celle qui le dit
    pub liens: Vec<String>, // les conversations nommées par un lien : « local_… »
    pub demande: bool,      // c'est elle qui attend l'utilisateur ; sinon, il lui a seulement confié la suite
}
#[derive(Debug, Clone, PartialEq, Default)]
pub struct Extrait {
    pub relaye: Option<Relaye>,
    pub question: bool,
    pub panne: bool,
    pub attente: Option<String>, // terminé, mais il attend autre chose que toi, ou ton essai : la phrase à montrer
    pub relecture: Option<bool>, // ce qu'il attend est ton essai ou ta relecture, ou non
    pub fini: bool, // il a déclaré avoir fini : rien à relire, même s'il a changé des fichiers
    pub texte: String,
}
fn paragraphes(texte: &str) -> Vec<String> {
    let sans_code = motif!(r"```[\s\S]*?(```|$)").remplace(statut::sans_marque(texte), |_| String::new());
    motif!(r"\n\s*\n").coupe(&sans_code).into_iter().map(|p| {
        let p = motif!(r"!?\[([^\]]*)\]\([^)]*\)").remplace(p, |m| m.t(1).into());
        let p = motif!(r"^\s*(#+|[-*>]|\d+\.)\s+", "m").remplace(&p, |_| String::new());
        net(&motif!(r"[*`]|__").remplace(&p, |_| String::new())).to_string()
    }).filter(|p| !p.is_empty() && !p.starts_with('|') && !p.starts_with("::") && !p.starts_with('<')).collect()
}
/// La panne, la question de sa carte, celle qui finit son message ou ce qu'il a déclaré ; sinon le premier paragraphe, là où se trouve le résultat.
/// Le même message revient à chaque relevé, pour chaque conversation arrêtée : sa lecture est gardée.
pub fn extrait(texte: &str, panne: bool, carte: Option<&str>) -> Extrait {
    type Lus = HashMap<String, Vec<(bool, Option<String>, Extrait)>>;
    static LUS: LazyLock<Mutex<Lus>> = LazyLock::new(Mutex::default);
    let lus = || LUS.lock().unwrap_or_else(PoisonError::into_inner);
    if let Some(e) = lus().get(texte).and_then(|l| l.iter().find(|x| x.0 == panne && x.1.as_deref() == carte)) { return e.2.clone(); }
    let e = lire_extrait(texte, panne, carte);
    let mut l = lus();
    if l.len() >= LUS_MAX { l.clear(); }
    l.entry(texte.into()).or_default().push((panne, carte.map(String::from), e.clone()));
    e
}
const LUS_MAX: usize = 300;
fn lire_extrait(texte: &str, panne: bool, carte: Option<&str>) -> Extrait {
    let p = paragraphes(texte);
    let premier = p.first().map_or("", |s| s);
    let panne = panne || motif!(PANNE, "i").test(premier);
    let dit = statut::declare(texte).filter(|_| !panne && carte.is_none() && question_finale(&p).is_none()); // une carte, une panne ou une question à la fin passe avant : mieux vaut te déranger que la manquer
    if let Some(s) = dit {
        let e = declare(s, &p, premier);
        return Extrait { relaye: match s { Statut::Toi => relaye(texte, &p).filter(|_| dernieres(&p[p.len().saturating_sub(1)..]).last().is_some_and(renvoie)), // il finit sur « Ferme l'éditeur » : c'est bien lui qui est bloqué
             Statut::Attente => relaye(texte, &p).or_else(|| confie(texte)), _ => None }, ..e };
    }
    if panne { return Extrait { question: true, panne, texte: court(if premier.is_empty() { "Claude a renvoyé une erreur." } else { premier }, 220), ..Default::default() }; }
    if let Some(q) = carte.map(String::from).or_else(|| question_finale(&p)).or_else(|| question(&p)) { return Extrait { question: true, texte: court(&q, 220), ..Default::default() }; }
    let e = Extrait { texte: court(premier, 220), ..Default::default() };
    if let Some(r) = relaye(texte, &p) { return Extrait { attente: Some(r.phrase.clone()), relecture: Some(false), relaye: Some(r), ..e }; }
    let essai = dernieres(&p).find(|s| propose(s)).map(|s| court(s, 220)); // « Tu veux tester ? »
    Extrait { relecture: essai.as_ref().map(|_| true), attente: essai, ..e }
}
/// Il a déclaré son statut. On montre sa question s'il en pose une, sinon sa dernière phrase.
fn declare(s: Statut, p: &[String], premier: &str) -> Extrait {
    let derniere = || court(&p.last().and_then(|p| phrases(p).last().map(|s| net(s).to_string())).unwrap_or_default(), 220);
    let e = Extrait { texte: court(premier, 220), ..Default::default() };
    match s {
        Statut::Toi => Extrait { question: true, texte: question(p).map_or_else(derniere, |q| court(&q, 220)), ..e },
        Statut::Fini => Extrait { fini: true, ..e },
        s => {
            let (relire, d) = (s == Statut::Relecture, derniere());
            Extrait { attente: Some(if d.is_empty() { if relire { "À essayer" } else { "En attente" }.into() } else { d }), relecture: Some(relire), ..e }
        }
    }
}
fn liens(texte: &str) -> Vec<String> {
    let mut l: Vec<String> = vec![];
    for m in texte.split("](#local_").skip(1).filter_map(|x| x.split_once(')')) { let x = format!("local_{}", m.0); if !l.contains(&x) { l.push(x); } }
    l
}
fn renvoie(s: &str) -> bool { let nu = sans_citation(s); motif!(RELAYE, "iu").test(&nu) || motif!(TRANSMET, "iu").test(&nu) }
/// Ses deux derniers paragraphes disent qu'une autre conversation attend l'utilisateur, et lui ne demande rien pour son compte.
fn relaye(texte: &str, p: &[String]) -> Option<Relaye> {
    let phrase = dernieres(p).find(|s| motif!(RELAYE, "iu").test(&sans_citation(s)))?;
    if question(p).is_some() || !dernieres(p).all(|s| renvoie(s) || !motif!(POUR_LUI, "iu").test(&sans_citation(s))) { return None; }
    let blocs = motif!(r"\n\s*\n").coupe(statut::sans_marque(texte).trim_end());
    Some(Relaye { phrase: court(phrase, 220), liens: liens(&blocs[blocs.len().saturating_sub(2)..].join("\n\n")), demande: true })
}
/// « La nouvelle conversation est lancée : [Décor](#local_…) ».
fn confie(texte: &str) -> Option<Relaye> {
    let nu = statut::sans_marque(texte);
    let mut l = phrases(nu).into_iter().filter(|s| motif!(CONFIE, "iu").test(s)).filter_map(|s| { let l = liens(s); (l.len() == 1).then(|| (s, l)) });
    let (s, l) = l.next()?;
    Some(Relaye { phrase: court(paragraphes(s).first()?, 220), liens: l, demande: false })
}
fn phrases(p: &str) -> Vec<&str> { motif!(r"\n|(?<=[.!?…])\s+(?![\s»”])").coupe(p) }
fn sans_citation(s: &str) -> String { net(&motif!("«[^»]*»|\"[^\"]*\"|“[^”]*”").remplace(s, |_| String::new())).to_string() }
/// La question sur laquelle il s'arrête. Te proposer de relire, d'essayer ou d'archiver n'en est pas une : son travail est fini (`propose`, `archivage`).
fn question_finale(paragraphes: &[String]) -> Option<String> {
    let s = net(phrases(paragraphes.last()?).last()?).to_string();
    demande(&s).then_some(s)
}
fn dernieres(paragraphes: &[String]) -> impl Iterator<Item = &str> { paragraphes.iter().rev().take(2).flat_map(|p| phrases(p)) }
fn demande(phrase: &str) -> bool { sans_citation(phrase).trim_end_matches([')', ' ']).ends_with('?') && !propose(phrase) && !archivage(phrase) }
/// Une question dans ses deux derniers paragraphes, suivie d'un simple rappel : « Je publie ? Sinon, tout est prêt. »
fn question(paragraphes: &[String]) -> Option<String> { dernieres(paragraphes).find(|s| demande(s)).map(|s| net(s).into()) }
/// « Tu veux tester ? », « Peux-tu relire la PR ? »
fn propose(phrase: &str) -> bool { let nu = sans_citation(phrase); nu.trim_end_matches([')', ' ']).ends_with('?') && motif!(PROPOSE, "iu").test(&nu) }
/// Il te propose seulement d'archiver sa conversation : il a fini.
pub fn archivage(question: &str) -> bool { motif!(ARCHIVER, "iu").test(&sans_citation(question)) }
/// Une tâche gardée par une version d'avant n'a pas `relecture` : sa phrase le dit encore.
const VIEILLE: &str = r"(?<!\p{L})(?:ton|ta) (?:essai|test|avis|relecture|review)(?!\p{L})|(?<!\p{L})à toi de (?:la |le |les |l['’])?(?:relire|tester|essayer|vérifier|regarder)(?!\p{L})|\b(?:dis|préviens)(?:-le)?[- ]moi (?:si|ce que tu en penses)\b";
/// Ce qu'il attend (`attente`) est ton essai ou ton avis : son travail à lui est fini.
pub fn a_voir(q: &Value) -> bool { q["relecture"].as_bool().unwrap_or_else(|| { let a = q["attente"].s(); propose(a) || motif!(VIEILLE, "iu").test(&sans_citation(a)) }) }
/// Il s'est arrêté pour attendre autre chose que toi, comme une autre conversation : sa ligne « En attente » suffit, sans notification.
/// Ton essai ou ton avis s'annoncent : son travail à lui est fini.
fn patiente(q: &Value) -> bool { let a = q["attente"].s(); q["type"] == "fini" && !a.is_empty() && !a_voir(q) }
/// L'app Claude dessine ses boutons sous une réponse qui finit par une question, quelques secondes après elle. Rien à attendre s'il propose seulement d'archiver.
pub fn finit_par_question(texte: &str) -> bool { paragraphes(texte).last().is_some_and(|p| motif!(r"\?[\s»”\x22)]*$").test(p) && !phrases(p).last().is_some_and(|s| archivage(net(s)))) }
/// `extrait(texte, …).panne`, sans lire tout le message quand aucune panne n'y est nommée.
pub fn est_panne(texte: &str) -> bool {
    motif!(r"API Error|(?:hit|reached) your|usage limit|Prompt is too long|Credit balance|Invalid API key|\/login", "i").test(texte) && extrait(texte, false, None).panne
}

// ---------- Annonces ----------
// Les fins et les questions gardent le son choisi, même si d’autres agents travaillent.
pub const CALME: i64 = 2000; // certains agents repartent tout seuls, souvent aussitôt
pub const RAPPEL: i64 = 30 * MIN; // un seul rappel par question, jamais pendant une absence
pub const ECART: i64 = 15_000; // deux notifications de suite se recouvriraient : les fins suivantes attendent et se groupent ; seule une urgence passe devant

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
    dernier: Option<i64>,
}
impl Annonceur {
    /// Quelque chose reste à annoncer.
    pub fn en_suspens(&self) -> bool { self.vues.as_ref().is_some_and(|v| v.values().any(|v| v.dit == 0)) }
    pub fn annoncer(&mut self, liste: &[Value], now: i64, absent: bool) -> Option<Annonce> {
        let premier = self.vues.is_none();
        let vues = self.vues.get_or_insert_default();
        let (mut cles, mut urgent, mut rappels, mut pretes) = (HashSet::new(), vec![], vec![], vec![]);
        for q in liste {
            let (cle, t) = (format!("{}@{}", q["id"].s(), q["t"].n()), q["t"].n());
            let (type_fini, question) = (q["type"] == "fini", q["type"] == "question");
            cles.insert(cle.clone());
            if type_fini && q["enCours"].vrai() { vues.remove(&cle); continue; } // rien n'est fini tant que ses sous-conversations travaillent
            if q["geste"].vrai() { vues.insert(cle, Vue { vu: 0, dit: now, rappele: true }); continue; }
            if patiente(q) && !q["revenu"].vrai() && q["relais"] != "pret" { vues.remove(&cle); continue; } // oublié, pas « dit » : si cette fin devient une question, elle s'annonce
            let v = vues.entry(cle.clone()).or_insert(if premier || type_fini && q["parent"].vrai() { Vue { vu: 0, dit: t, rappele: now - t >= RAPPEL } } else { Vue { vu: now, dit: 0, rappele: false } }); // au lancement, la liste suffit
            if q["revenu"].vrai() { if !absent { rappels.push((q, cle)); } }
            else if v.dit == 0 {
                if now - v.vu < CALME { continue; }
                if type_fini && q["relais"] != "pret" { pretes.push((q, cle)); } else { v.dit = now; urgent.push(q.clone()); }
            } else if question && !v.rappele && !absent && now - v.dit >= RAPPEL { rappels.push((q, cle)); }
        }
        vues.retain(|c, _| cles.contains(c));
        if !urgent.is_empty() { self.dernier = Some(now); return Some(Annonce { sorte: Sorte::Urgent, son: true, taches: urgent }); }
        if self.dernier.is_some_and(|d| now - d < ECART) { return None; }
        if !rappels.is_empty() {
            for (_, c) in &rappels { if let Some(v) = vues.get_mut(c) { if v.dit == 0 { v.dit = now; } v.rappele = true; } }
            self.dernier = Some(now);
            return Some(Annonce { sorte: Sorte::Rappel, son: true, taches: rappels.into_iter().map(|(q, _)| q.clone()).collect() });
        }
        if pretes.is_empty() { return None; }
        for (_, c) in &pretes { if let Some(v) = vues.get_mut(c) { v.dit = now; } }
        self.dernier = Some(now);
        let son = pretes.iter().any(|(q, _)| !q["attente"].vrai() && !q["aVoir"].vrai()); // un groupe de simples relectures reste silencieux
        Some(Annonce { sorte: Sorte::Fini, son, taches: pretes.into_iter().map(|(q, _)| q.clone()).collect() })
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
    if q["attente"].vrai() { return format!("En attente : {}", q["attente"].s()); }
    if q["aVoir"].vrai() { return format!("C'est fait : {}", q["aVoir"].s()); }
    format!("{} : {texte}", if q["panne"].vrai() { "En panne" } else if q["type"] == "question" { "Te demande" } else { "C'est fait" })
}
