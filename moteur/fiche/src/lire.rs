//! « Lire » : ta dernière demande et la réponse entière de l'agent, prises à la fin de son journal. Lecture seule.
use crate::bilan::PAS;
use serde_json::{Value, json};
use socle::js::{self, Lire, net};
use socle::{antigravity, cartes, journal, motif};
use std::fs::File;

pub fn en_texte(c: &Value) -> String { if let Some(s) = c.as_str() { s.into() } else { c.l().iter().filter_map(|b| b["text"].as_str()).collect::<Vec<_>>().join("\n") } }
pub fn demande_de(s: &str) -> String { // « /revue » : la commande, sans ce qu'elle contient
    match motif!(r"<command-name>([^<]+)<\/command-name>").trouve(s) {
        Some(c) => net(&format!("{} {}", c.t(1), motif!(r"<command-args>([^<]*)").trouve(s).map_or("", |a| a.t(1)))).into(),
        None => journal::sans_rappels(s),
    }
}
/// Une question posée par un outil n'est pas dans son message : on l'ajoute, avec ses choix. Un plan à valider aussi.
fn question_de(i: &Value) -> String {
    if let Some(s) = i.as_str() { return js::json(s.as_bytes()).filter(|v| !v.is_string()).map_or(String::new(), |v| question_de(&v)); }
    if let Some(p) = i["plan"].as_str() { return p.into(); }
    cartes::questions(i).iter().map(|(q, choix)| {
        let mut l = vec![format!("**{q}**")];
        l.extend(choix.iter().map(|o| format!("- {}{}", if o.is_string() { o.texte() } else { o["label"].texte() }, if o["description"].vrai() { format!(" : {}", o["description"].texte()) } else { String::new() })));
        l.join("\n")
    }).collect::<Vec<_>>().join("\n\n")
}
fn pose(outil: &Value) -> bool { motif!(r"^(?:AskUserQuestion|ExitPlanMode)$|request_user_input").test(outil.s()) }

#[derive(Default)]
struct Lecture { demande: String, texte: String, t: i64, question: Option<(String, String)>, suite: bool, trouve: bool }
impl Lecture {
    fn neuve(&mut self, s: &str, c: &Value, t: i64) { // un message de l'app seule relance l'agent, mais ta demande reste la tienne
        let mut d = demande_de(s);
        if d.is_empty() && c.l().iter().any(|b| b["type"].s().contains("image")) { d = "Une image".into(); }
        let trouve = self.trouve || !d.is_empty();
        if d.is_empty() { d = std::mem::take(&mut self.demande); }
        *self = Lecture { demande: d, t, trouve, ..Default::default() };
    }
    fn repondu(&mut self, id: &Value) { if self.question.as_ref().is_some_and(|q| q.0 == id.s()) { self.question = None; } }
    fn suivre(&mut self, e: &Value, codex: bool) {
        let t = Some(journal::heure(e)).filter(|t| *t != 0).unwrap_or(self.t);
        if codex {
            let (p, sorte) = (&e["payload"], e["payload"]["type"].s());
            if sorte == "message" && p["role"] == "user" {
                let s = en_texte(&p["content"]);
                if cartes::est_reponse(&s) && self.question.as_ref().is_some_and(|q| s.contains(&q.0)) { self.question = None; }
                if !motif!(r"^\s*# AGENTS\.md").test(&s) && !journal::sans_rappels(&s).is_empty() { self.neuve(&s, &Value::Null, t); }
            } else if sorte == "message" && p["role"] == "assistant" {
                let s = en_texte(&p["content"]);
                if !net(&s).is_empty() { (self.texte, self.t) = (s, t); }
            } else if sorte == "function_call" && pose(&p["name"]) { self.question = Some((p["call_id"].s().into(), question_de(&p["arguments"]))); }
            else if sorte.ends_with("_call_output") && !cartes::acceptee(p) { self.repondu(&p["call_id"]); }
            return;
        }
        let c = &e["message"]["content"];
        if e["isSidechain"].vrai() || journal::du_systeme(e) { return; }
        if e["type"] == "assistant" {
            for b in c.l() {
                if b["type"] == "tool_use" {
                    self.suite = false;
                    if pose(&b["name"]) { self.question = Some((b["id"].s().into(), question_de(&b["input"]))); }
                    if cartes::est_boite(b["name"].s()) { // l'app pose la question à sa place : son message n'en dit rien
                        self.question = cartes::boite(&b["input"]).map(|q| (String::new(), [format!("**{q}**")].into_iter().chain(b["input"]["actions"].l().iter().filter(|a| a["label"].vrai()).map(|a| format!("- {}", a["label"].texte()))).collect::<Vec<_>>().join("\n")));
                    }
                } else if b["type"] == "text" && !net(b["text"].s()).is_empty() { // coupée en deux sans outil entre les deux : c'est la même réponse
                    if self.suite { self.texte += "\n\n"; } else { self.texte.clear(); }
                    self.texte += b["text"].s();
                    (self.t, self.suite) = (t, true);
                }
            }
        } else if e["type"] == "user" {
            let mut rendus = c.l().iter().filter(|b| b["type"] == "tool_result").peekable();
            if rendus.peek().is_some() { rendus.for_each(|b| self.repondu(&b["tool_use_id"])); return; }
            let s = en_texte(c);
            if !s.starts_with("[Request interrupted") { self.neuve(&s, c, t); }
        }
    }
}
/// `{ demande, texte, t }`, ou rien si le journal n'est pas lisible. On remonte depuis la fin, jusqu'à la dernière demande.
pub fn derniere_reponse(fichier: &str, equipe: &str) -> Option<Value> {
    let f = File::open(fichier).ok()?;
    let (taille, mut r) = (f.metadata().ok()?.len(), Lecture::default());
    for n in PAS {
        let de = taille.saturating_sub(n);
        let b = journal::morceau(&f, de, (taille - de) as usize).ok()?;
        r = Lecture::default();
        for e in journal::lignes(&b, de > 0).filter_map(js::json) {
            if equipe == "antigravity" { antigravity::traduire(&e, "").iter().for_each(|x| r.suivre(x, false)); } else { r.suivre(&e, equipe == "codex"); }
        }
        if r.trouve || de == 0 { break; }
    }
    let texte = journal::sans_collage(&r.texte);
    let texte = [net(&texte), r.question.as_ref().map_or("", |q| &q.1)].into_iter().filter(|s| !s.is_empty()).collect::<Vec<_>>().join("\n\n");
    Some(json!({ "demande": r.demande, "texte": texte, "t": r.t }))
}
