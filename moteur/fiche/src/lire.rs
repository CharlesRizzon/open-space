//! Ce que « Suivre » lit d'un message : ta demande sans ce que l'app y ajoute, et les choix qu'un agent attend de toi, pris à la fin de son journal. Lecture seule.
use crate::bilan::PAS;
use serde_json::Value;
use socle::js::{self, Lire, net};
use socle::questions::questions;
use socle::{antigravity, cartes, journal, motif};

pub fn en_texte(c: &Value) -> String { if let Some(s) = c.as_str() { s.into() } else { c.l().iter().filter_map(|b| b["text"].as_str()).collect::<Vec<_>>().join("\n") } }
pub fn demande_de(s: &str) -> String { // « /revue » : la commande, sans ce qu'elle contient
    match motif!(r"<command-name>([^<]+)<\/command-name>").trouve(s) {
        Some(c) => net(&format!("{} {}", c.t(1), motif!(r"<command-args>([^<]*)").trouve(s).map_or("", |a| a.t(1)))).into(),
        None => journal::sans_rappels(s),
    }
}
fn pose(outil: &Value) -> bool { motif!(r"^AskUserQuestion$|request_user_input").test(outil.s()) }

/// question : le numéro de l'outil et ce qu'il demande. demande : la tienne a été vue, inutile de remonter plus haut.
#[derive(Default)]
struct Lecture { question: Option<(String, Value)>, demande: bool }
impl Lecture {
    fn neuve(&mut self, s: &str, c: &Value) { // un message de l'app seule relance l'agent, mais ne compte pas pour ta demande
        self.demande |= !demande_de(s).is_empty() || c.l().iter().any(|b| b["type"].s().contains("image"));
        self.question = None;
    }
    fn repondu(&mut self, id: &Value) { if self.question.as_ref().is_some_and(|q| q.0 == id.s()) { self.question = None; } }
    fn suivre(&mut self, e: &Value, codex: bool) {
        if codex {
            let (p, sorte) = (&e["payload"], e["payload"]["type"].s());
            if sorte == "message" && p["role"] == "user" {
                let s = en_texte(&p["content"]);
                if cartes::est_reponse(&s) && self.question.as_ref().is_some_and(|q| s.contains(&q.0)) { self.question = None; }
                if !motif!(r"^\s*# AGENTS\.md").test(&s) && !journal::sans_rappels(&s).is_empty() { self.neuve(&s, &Value::Null); }
            } else if sorte == "function_call" && pose(&p["name"]) { self.question = Some((p["call_id"].s().into(), p["arguments"].clone())); }
            else if sorte.ends_with("_call_output") && !cartes::acceptee(p) { self.repondu(&p["call_id"]); }
            return;
        }
        let c = &e["message"]["content"];
        if e["isSidechain"].vrai() || journal::du_systeme(e) { return; }
        if e["type"] == "assistant" {
            for b in c.l().iter().filter(|b| b["type"] == "tool_use") {
                if pose(&b["name"]) { self.question = Some((b["id"].s().into(), b["input"].clone())); }
                if cartes::est_boite(b["name"].s()) { self.question = cartes::choix(&b["input"]).map(|q| (String::new(), q)); } // l'app pose la question à sa place : son message n'en dit rien
            }
        } else if e["type"] == "user" {
            let mut rendus = c.l().iter().filter(|b| b["type"] == "tool_result").peekable();
            if rendus.peek().is_some() { rendus.for_each(|b| self.repondu(&b["tool_use_id"])); return; }
            let s = en_texte(c);
            if !s.starts_with("[Request interrupted") { self.neuve(&s, c); }
        }
    }
}
/// Les questions qui attendent encore ta réponse. On remonte depuis la fin, jusqu'à ta dernière demande. Rien si le journal n'est pas lisible.
pub fn questions_posees(fichier: &str, equipe: &str) -> Vec<Value> { derniere_question(fichier, equipe).map_or(vec![], |q| questions(&q)) }
fn derniere_question(fichier: &str, equipe: &str) -> Option<Value> {
    let f = journal::ouvrir(fichier).ok()?;
    let (taille, mut r) = (f.taille(), Lecture::default());
    for n in PAS {
        let de = taille.saturating_sub(n);
        let Ok(b) = f.morceau(de, (taille - de) as usize) else { break }; // compressé, il ne remonte pas si haut
        r = Lecture::default();
        for e in journal::lignes(&b, de > 0).filter_map(js::json) {
            if equipe == "antigravity" { antigravity::traduire(&e, "").iter().for_each(|x| r.suivre(x, false)); } else { r.suivre(&e, equipe == "codex"); }
        }
        if r.demande || de == 0 { break; }
    }
    r.question.map(|q| q.1)
}
