//! Le journal de la semaine : par projet, le temps des agents, tes demandes et les pannes. Tout vient de l'index de recherche, les journaux pèsent trop lourd.
use crate::git::Commit;
use chrono::{DateTime, Datelike, Days, Local, NaiveDate, TimeDelta, TimeZone};
use serde_json::{Value, json};
use socle::annonces::est_panne;
use std::collections::HashMap;

const TROU: i64 = 60 * 60_000; // un agent muet plus d'une heure : on ne compte que la première, le PC dormait peut-être

#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Bornes {
    pub de: i64,
    pub a: i64,
}
fn local(t: i64) -> DateTime<Local> { DateTime::from_timestamp_millis(t).unwrap_or_default().with_timezone(&Local) }
fn minuit(j: NaiveDate) -> i64 {
    let m = j.and_hms_opt(0, 0, 0).unwrap_or_default();
    // là où l'heure d'été commence à minuit, le jour commence à une heure
    Local.from_local_datetime(&m).earliest().or_else(|| Local.from_local_datetime(&(m + TimeDelta::hours(1))).earliest()).map_or(0, |d| d.timestamp_millis())
}
/// Du lundi au lundi suivant ; `decalage` : 0 cette semaine, -1 la précédente.
pub fn bornes(decalage: i64, now: i64) -> Bornes {
    let j = local(now).date_naive();
    let lundi = j + TimeDelta::days(7 * decalage.clamp(-5200, 5200) - j.weekday().num_days_from_monday() as i64);
    Bornes { de: minuit(lundi), a: minuit(lundi + Days::new(7)) }
}

/// Un message de l'index.
#[derive(Debug, Clone, Default)]
pub struct Message {
    pub id: String,
    pub toi: bool, // écrit par l'utilisateur ; sinon par l'agent
    pub t: i64,
    pub texte: String,
}
/// Une conversation active. `resumer` remplit les comptes, la recherche le reste, et le serveur le projet.
#[derive(Debug, Clone, Default, PartialEq)]
pub struct Conversation {
    pub id: String,
    pub demandes: i64,
    pub temps: i64,
    pub jours: [i64; 7], // ce temps du lundi au dimanche, rangé au jour de la réponse
    pub pannes: i64,
    pub t: i64,
    pub equipe: String,
    pub nom: String,
    pub cwd: String,
    pub lien: String,
    pub projet: String,
}
impl Conversation {
    /// Ce que reçoit la page : ni le dossier ni le lien.
    pub fn json(&self) -> Value {
        json!({ "id": self.id, "demandes": self.demandes, "temps": self.temps, "jours": self.jours, "pannes": self.pannes, "t": self.t, "equipe": self.equipe, "nom": self.nom, "projet": self.projet, "ouvrable": !self.lien.is_empty() })
    }
}
/// `messages` : du plus ancien au plus récent dans chaque conversation.
/// Le temps d'un agent va de ton message à sa dernière réponse. L'attente entre sa réponse et ton message suivant ne compte pas.
pub fn resumer(messages: &[Message]) -> Vec<Conversation> {
    let (mut l, mut rangs): (Vec<Conversation>, HashMap<&str, usize>) = (vec![], HashMap::new());
    for x in messages.iter().filter(|x| x.t != 0) {
        let i = *rangs.entry(&x.id).or_insert_with(|| { l.push(Conversation { id: x.id.clone(), ..Default::default() }); l.len() - 1 });
        let c = &mut l[i];
        if x.toi { c.demandes += 1; } else {
            if c.t != 0 {
                let d = (x.t - c.t).clamp(0, TROU);
                c.temps += d;
                c.jours[local(x.t).weekday().num_days_from_monday() as usize] += d;
            }
            if est_panne(&x.texte) { c.pannes += 1; }
        }
        c.t = x.t;
    }
    l
}

#[derive(Debug, Clone, Default)]
pub struct Projet {
    pub nom: String,
    pub temps: i64,
    pub jours: [i64; 7],
    pub demandes: i64,
    pub pannes: i64,
    pub conversations: Vec<Conversation>,
    pub commits: Vec<Commit>,
}
impl Projet {
    pub fn json(&self) -> Value {
        json!({ "nom": self.nom, "temps": self.temps, "jours": self.jours, "demandes": self.demandes, "pannes": self.pannes, "conversations": self.conversations.iter().map(Conversation::json).collect::<Vec<_>>(), "commits": self.commits.iter().map(Commit::json).collect::<Vec<_>>() })
    }
}
pub fn par_projet(conversations: Vec<Conversation>) -> Vec<Projet> {
    let (mut l, mut rangs): (Vec<Projet>, HashMap<String, usize>) = (vec![], HashMap::new());
    for c in conversations {
        let i = *rangs.entry(c.projet.clone()).or_insert_with(|| { l.push(Projet { nom: c.projet.clone(), ..Default::default() }); l.len() - 1 });
        let p = &mut l[i];
        p.temps += c.temps;
        p.demandes += c.demandes;
        p.pannes += c.pannes;
        for (total, v) in p.jours.iter_mut().zip(c.jours) { *total += v; }
        p.conversations.push(c);
    }
    for p in &mut l { p.conversations.sort_by_key(|c| -c.temps); }
    l.sort_by_key(|p| -p.temps);
    l
}

#[cfg(test)]
mod essais {
    use super::*;
    const MIN: i64 = 60_000;
    const T: i64 = 1_700_000_000_000;
    fn le(j: u32, h: u32, m: u32) -> i64 { Local.with_ymd_and_hms(2026, 12, j, h, m, 0).unwrap().timestamp_millis() }
    fn message(id: &str, qui: &str, t: i64, texte: &str) -> Message { Message { id: id.into(), toi: qui == "toi", t, texte: texte.into() } }

    #[test]
    fn du_lundi_au_lundi_et_le_temps_des_agents_sans_ton_temps_de_reponse() {
        let dimanche = le(27, 15, 0);
        let b = bornes(0, dimanche);
        assert_eq!((local(b.de).day(), local(b.a).day()), (21, 28));
        assert_eq!(bornes(-1, dimanche).a, b.de);
        let m = |id, qui, min, texte| message(id, qui, T + min * MIN, texte);
        let r = resumer(&[m("a", "agent", 0, ""), m("a", "toi", 10, ""), m("a", "agent", 14, ""), m("a", "agent", 20, ""), m("a", "toi", 300, ""), m("a", "agent", 600, "API Error: 500"), m("b", "toi", 5, "")]);
        assert_eq!(r.iter().map(|c| (c.id.as_str(), c.demandes, c.temps / MIN, c.pannes)).collect::<Vec<_>>(), [("a", 2, 70, 1), ("b", 1, 0, 0)]);
        let n = |id, qui, min| message(id, qui, le(21, 23, 50) + min * MIN, ""); // à cheval sur minuit
        let j = resumer(&[n("a", "toi", 0), n("a", "agent", 5), n("a", "agent", 25), n("b", "toi", 0), n("b", "agent", 6)]);
        assert_eq!(j[0].jours.map(|x| x / MIN), [5, 20, 0, 0, 0, 0, 0]);
        let dans = |l: Vec<Conversation>, f: fn(&Conversation) -> String| par_projet(l.into_iter().map(|c| Conversation { projet: f(&c), ..c }).collect());
        assert_eq!(dans(j, |_| "p".into())[0].jours.map(|x| x / MIN), [11, 20, 0, 0, 0, 0, 0]);
        assert_eq!(dans(r, |c| c.id.clone()).iter().map(|p| (p.nom.as_str(), p.temps / MIN)).collect::<Vec<_>>(), [("a", 70), ("b", 0)]);
    }
}
