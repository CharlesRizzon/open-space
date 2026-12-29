//! Celui qui arrive pendant que tu écris ton premier message. Claude ouvre sa session dès que tu tapes ; Codex ne crée la conversation qu'à l'envoi, mais son app garde aussitôt le brouillon dans sa base.
//! De ce brouillon, on ne retient qu'une empreinte, pour voir qu'il change : jamais le texte.
use crate::reglages::*;
use rusqlite::{Connection, OpenFlags};
use serde_json::Value;
use socle::js::{self, Lire};
use std::collections::{HashMap, HashSet};
use std::hash::{DefaultHasher, Hash, Hasher};
use std::path::Path;
use std::time::SystemTime;

const BROUILLONS: &str = "composer-prompt-drafts-v2";
const LIENS: &str = "client-thread-bindings-v1"; // brouillon -> conversation, une fois envoyé
const PROJET: &str = "new-task-project-by-computer"; // celui choisi pour la prochaine conversation
const PROJETS: &str = "local-projects";
const NEUF: &str = "client-new-thread:";
const INSTALLE: i64 = 8000;
const EFFACE: i64 = 5000; // le brouillon disparaît un peu avant que la conversation existe

pub fn action(debut: i64, now: i64) -> &'static str { if now - debut < INSTALLE { "S'installe" } else { "T'attend tranquillement" } }

/// debut : le premier changement vu d'ici, ou 0 pour un vieux brouillon jamais retouché. vu : le dernier. parti : effacé ou envoyé. fil : la conversation qu'il est devenu.
#[derive(Default)]
struct Brouillon { trace: u64, debut: i64, vu: i64, parti: i64, dossier: String, fil: String }
#[derive(Debug, PartialEq)]
pub struct Arrivee { pub id: String, pub debut: i64, pub vu: i64, pub dossier: String }
#[derive(Default)]
pub struct Arrivees {
    date: Option<SystemTime>,
    lu: bool, // les brouillons déjà là au premier passage sont vieux : personne n'arrive pour eux
    vus: HashMap<String, Brouillon>,
    suites: HashMap<String, String>, // conversation -> celui qui l'attendait : le même personnage continue
}
fn rempli(v: &Value) -> bool {
    match v {
        Value::String(s) => !s.trim().is_empty(),
        Value::Array(l) => l.iter().any(rempli),
        Value::Object(_) => match v["type"].s() { "text" => rempli(&v["text"]), "" | "doc" | "paragraph" => rempli(&v["content"]), t => !t.to_lowercase().contains("break") }, // une mention ou une image compte aussi
        _ => false,
    }
}
fn trace(prompt: &Value) -> Option<u64> {
    let d = if prompt["document"].is_object() { &prompt["document"] } else { prompt };
    rempli(d).then(|| { let mut h = DefaultHasher::new(); d.to_string().hash(&mut h); h.finish() })
}
fn lire(base: &Path) -> rusqlite::Result<Vec<(String, Value)>> { // refermée aussitôt : rien ne gêne Codex
    let b = Connection::open_with_flags(base, OpenFlags::SQLITE_OPEN_READ_ONLY)?;
    b.busy_timeout(std::time::Duration::ZERO)?;
    let mut q = b.prepare("SELECT key, value FROM settings WHERE key IN (?, ?, ?, ?)")?;
    let l = q.query_map([BROUILLONS, LIENS, PROJET, PROJETS], |l| Ok((l.get::<_, String>(0)?, l.get::<_, String>(1)?)))?.collect::<rusqlite::Result<Vec<_>>>()?;
    Ok(l.into_iter().filter_map(|(k, v)| Some((k, js::json(v.as_bytes())?))).collect())
}
/// Le dossier choisi pour la prochaine conversation de ce PC ; vide s'il n'y en a pas, ou si deux comptes ne disent pas la même chose.
fn dossier(lignes: &[(String, Value)]) -> String {
    let de = |c: &'static str| lignes.iter().filter(move |l| l.0 == c).filter_map(|l| l.1.as_object()).flatten();
    let choisis: HashSet<&str> = de(PROJET).filter(|(k, _)| js::json(k.as_bytes()).is_some_and(|k| k[2] == "local")).map(|(_, v)| v.s()).collect();
    let mut choisis = choisis.into_iter();
    let (Some(id), None) = (choisis.next(), choisis.next()) else { return String::new() };
    de(PROJETS).find(|(k, _)| !id.is_empty() && *k == id).map_or(String::new(), |(_, p)| p["rootPaths"][0].texte())
}
impl Arrivees {
    /// La base n'est relue que si Codex vient d'y écrire. Occupée ou illisible, elle le sera au prochain relevé.
    pub fn relever(&mut self, base: &Path, now: i64) {
        let Ok(date) = std::fs::metadata(base).and_then(|m| m.modified()) else { self.lu = true; return };
        if self.date == Some(date) { return; }
        if let Ok(l) = lire(base) { self.noter(&l, now); self.date = Some(date); }
    }
    fn noter(&mut self, lignes: &[(String, Value)], now: i64) {
        let de = |c: &'static str| lignes.iter().filter(move |l| l.0 == c).filter_map(|l| l.1.as_object()).flatten();
        let liens: HashMap<&str, &str> = de(LIENS).map(|(k, v)| (k.as_str(), v.s())).filter(|l| !l.1.is_empty()).collect();
        let mut la = HashSet::new();
        for (cle, b) in de(BROUILLONS) {
            let (Some(n), Some(trace)) = (cle.strip_prefix(NEUF).filter(|_| !liens.contains_key(cle.as_str())), trace(&b["prompt"])) else { continue };
            la.insert(n.to_string());
            let nouveau = !self.vus.contains_key(n);
            let x = self.vus.entry(n.into()).or_default();
            if nouveau || x.trace != trace {
                (x.trace, x.vu) = (trace, now);
                if x.debut == 0 && !(nouveau && !self.lu) { x.debut = now; }
            }
            x.parti = 0;
        }
        self.lu = true;
        for (n, x) in self.vus.iter_mut().filter(|(n, _)| !la.contains(*n)) {
            if x.parti == 0 { x.parti = now; }
            if let Some(fil) = liens.get(format!("{NEUF}{n}").as_str()).filter(|_| x.debut != 0) {
                x.fil = format!("codex:{fil}");
                if self.suites.len() > 500 { self.suites.clear(); }
                self.suites.insert(x.fil.clone(), id(n));
            }
        }
        self.vus.retain(|_, x| x.parti == 0 || now - x.parti < MIN);
        if let Some(x) = self.vus.values_mut().filter(|x| x.parti == 0 && x.debut != 0).max_by_key(|x| x.vu) { x.dossier = dossier(lignes); } // le projet peut changer après les premiers mots
    }
    /// Ceux qui attendent ton message. Une fois la conversation là, c'est elle qui compte.
    pub fn presentes(&self, now: i64, la: impl Fn(&str) -> bool) -> Vec<Arrivee> {
        let mut l: Vec<Arrivee> = self.vus.iter().filter(|(_, x)| x.debut != 0 && match x.parti { 0 => now - x.vu < DEPART, t => now - t < if x.fil.is_empty() { EFFACE } else { DISPARU } && !la(&x.fil) })
            .map(|(n, x)| Arrivee { id: id(n), debut: x.debut, vu: x.vu, dossier: x.dossier.clone() }).collect();
        l.sort_by(|a, b| (a.debut, &a.id).cmp(&(b.debut, &b.id)));
        l
    }
    pub fn avant(&self, fil: &str) -> Option<String> { self.suites.get(fil).cloned() }
}
fn id(n: &str) -> String { format!("codex:nouveau-{n}") }

#[cfg(test)]
mod essais {
    use super::*;
    use serde_json::json;
    fn base(brouillons: Value, liens: Value, projet: Value) -> Vec<(String, Value)> {
        vec![(BROUILLONS.into(), brouillons), (LIENS.into(), liens), (PROJET.into(), json!({ "[\"compte\",\"moi\",\"local\"]": projet })), (PROJETS.into(), json!({ "p1": { "rootPaths": ["C:\\dev\\Acme"] } }))]
    }
    fn texte(t: &str) -> Value { json!({ "prompt": { "document": { "type": "doc", "content": [{ "type": "paragraph", "content": [{ "type": "text", "text": t }] }] }, "plainTextMode": false } }) }
    fn ids(a: &Arrivees, now: i64) -> Vec<String> { a.presentes(now, |_| false).into_iter().map(|x| x.id).collect() }

    #[test]
    fn il_arrive_quand_tu_ecris_et_pas_pour_un_vieux_brouillon() {
        let mut a = Arrivees::default();
        a.noter(&base(json!({ "client-new-thread:vieux": texte("oublié"), "local:abc": texte("une réponse") }), json!({}), Value::Null), 1000);
        assert!(ids(&a, 1000).is_empty());
        a.noter(&base(json!({ "client-new-thread:vieux": texte("oublié"), "client-new-thread:n": texte("Bon"), "local:abc": texte("une réponse, encore") }), json!({}), "p1".into()), 2000);
        assert_eq!(a.presentes(2000, |_| false), [Arrivee { id: "codex:nouveau-n".into(), debut: 2000, vu: 2000, dossier: "C:\\dev\\Acme".into() }]);
        a.noter(&base(json!({ "client-new-thread:vieux": texte("oublié, repris"), "client-new-thread:n": texte("Bon") }), json!({}), Value::Null), 3000);
        assert_eq!(ids(&a, 3000), ["codex:nouveau-n", "codex:nouveau-vieux"]);
        assert!(ids(&a, 3000 + DEPART).is_empty(), "laissé de côté, il repart");
    }
    #[test]
    fn un_brouillon_vide_ou_efface_ne_retient_personne() {
        let mut a = Arrivees { lu: true, ..Default::default() };
        a.noter(&base(json!({ "client-new-thread:n": texte("  ") }), json!({}), Value::Null), 1000);
        assert!(ids(&a, 1000).is_empty());
        a.noter(&base(json!({ "client-new-thread:n": texte("Bon") }), json!({}), Value::Null), 2000);
        a.noter(&base(json!({}), json!({}), Value::Null), 3000);
        assert_eq!((ids(&a, 3000 + EFFACE - 1).len(), ids(&a, 3000 + EFFACE).len()), (1, 0));
    }
    #[test]
    fn envoye_il_devient_la_conversation() {
        let mut a = Arrivees { lu: true, ..Default::default() };
        a.noter(&base(json!({ "client-new-thread:n": texte("Bon") }), json!({}), "p1".into()), 1000);
        // Codex laisse parfois le brouillon d'une conversation déjà partie
        a.noter(&base(json!({ "client-new-thread:n": texte("Bon") }), json!({ "client-new-thread:n": "fil" }), "p1".into()), 2000);
        assert_eq!(ids(&a, 2000 + EFFACE), ["codex:nouveau-n"], "il attend que la conversation se montre");
        assert!(a.presentes(2000, |f| f == "codex:fil").is_empty());
        assert_eq!((a.avant("codex:fil").as_deref(), a.avant("codex:autre")), (Some("codex:nouveau-n"), None));
    }
}
