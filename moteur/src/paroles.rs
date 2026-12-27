//! Qui parle à qui. Un agent qui écrit à un collègue le note dans son journal, avec le destinataire : la page lui fait lancer une boule de papier (papier.js).
//! Seuls les numéros des deux agents partent vers la page, jamais le message.
use crate::moteur::Agent;
use serde_json::{Value, json};
use socle::js::{self, Lire};
use socle::motif;
use std::collections::HashMap;

const FRAIS: i64 = 30_000; // au-delà, le message est de l'histoire ancienne

/// Un message envoyé : l'appel, son heure, et le destinataire tel que l'agent l'a écrit.
#[derive(Clone, Debug, PartialEq)]
pub struct Mot { appel: String, t: i64, a: String }

/// `i` : ce que l'agent a donné à l'outil. Codex l'écrit en texte.
pub fn noter(mots: &mut Vec<Mot>, outil: &str, appel: &Value, i: &Value, t: i64) {
    if outil != "SendMessage" && !outil.contains("send_message") && !outil.contains("followup") { return; }
    let lu = i.as_str().and_then(|s| js::json(s.as_bytes()));
    let i = lu.as_ref().unwrap_or(i);
    let Some(a) = ["to", "session_id", "target"].iter().map(|c| i[*c].s()).find(|a| !a.is_empty()) else { return };
    let appel = appel.texte();
    if mots.iter().any(|m| m.appel == appel) { return; } // le journal répète parfois un appel
    mots.push(Mot { appel, t, a: a.into() });
    if mots.len() > 8 { mots.remove(0); }
}

/// Les messages tout frais entre deux agents présents.
pub fn paroles(agents: &[Agent], now: i64) -> Vec<Value> {
    let la: HashMap<&str, &Agent> = agents.iter().map(|a| (a.id.as_str(), a)).collect();
    let tete = |a: &Agent| {
        let mut id = a.id.clone();
        for _ in 0..10 { match la.get(id.as_str()).and_then(|a| a.chef.clone()) { Some(c) => id = c, None => break } }
        id
    };
    let mut l: Vec<(i64, &str, &str)> = vec![];
    for de in agents {
        for m in de.mots.iter().filter(|m| now - m.t < FRAIS) {
            let mut vers = agents.iter().filter(|b| b.equipe == de.equipe && b.id != de.id && if de.equipe == "codex" {
                // un chemin dans l'équipe : /root, /root/relecture, ou relecture depuis son chef
                let chemin = if m.a.starts_with('/') { m.a.clone() } else { format!("{}/{}", de.adresses.first().map_or("", |x| x), m.a) };
                b.adresses.contains(&chemin) && tete(b) == tete(de)
            } else if m.a == "main" { de.chef.as_ref() == Some(&b.id) } else {
                let nom = motif!(r" \[[0-9a-f]+\]$").remplace(&m.a, |_| String::new()); // deux conversations du même nom : Claude ajoute un numéro
                b.adresses.contains(&m.a) || b.adresses.contains(&nom)
            });
            if let (Some(b), None) = (vers.next(), vers.next()) { l.push((m.t, &de.id, &b.id)); } // au moindre doute, personne
        }
    }
    l.sort();
    l.into_iter().map(|(t, de, a)| json!({ "de": de, "a": a, "t": t })).collect()
}

#[cfg(test)]
mod essais {
    use super::*;
    fn agent(id: &str, equipe: &str, adresses: &[&str], chef: Option<&str>) -> Agent {
        Agent { id: id.into(), equipe: equipe.into(), adresses: adresses.iter().map(|a| a.to_string()).collect(), chef: chef.map(|c| c.into()), ..Default::default() }
    }
    fn dit(mut a: Agent, outil: &str, i: Value) -> Agent { let n = json!(a.mots.len()); noter(&mut a.mots, outil, &n, &i, 1000); a }
    fn vus(l: &[Agent], now: i64) -> Vec<String> { paroles(l, now).iter().map(|p| format!("{}>{}", p["de"].s(), p["a"].s())).collect() }

    #[test]
    fn claude() {
        let un = agent("un", "claude", &["local_1", r"uds:\\.\pipe\1", "Menu"], None);
        let aide = agent("aide", "claude", &["a1b2"], Some("un"));
        let deux = agent("deux", "claude", &["local_2", "Sons"], None);
        for (de, i, attendu) in [(0, json!({ "to": "a1b2" }), "un>aide"), (0, json!({ "to": "local_2" }), "un>deux"), (0, json!({ "to": "Sons [bf0fc2]" }), "un>deux"), (1, json!({ "to": "main" }), "aide>un"), (2, json!({ "to": r"uds:\\.\pipe\1" }), "deux>un")] {
            let mut l = vec![un.clone(), aide.clone(), deux.clone()];
            l[de] = dit(l[de].clone(), "SendMessage", i);
            assert_eq!(vus(&l, 2000), [attendu]);
            assert!(vus(&l, 40_000).is_empty(), "trop vieux");
        }
        assert_eq!(vus(&[dit(un.clone(), "mcp__ccd_session_mgmt__send_message", json!({ "session_id": "local_2" })), deux.clone()], 2000), ["un>deux"]);
        assert!(vus(&[dit(un.clone(), "SendMessage", json!({ "to": "Sons" })), deux.clone(), agent("trois", "claude", &["Sons"], None)], 2000).is_empty(), "deux du même nom");
        assert!(vus(&[dit(un, "SendMessage", json!({ "to": "local_parti" })), deux], 2000).is_empty(), "absent");
    }
    #[test]
    fn codex() {
        let equipe = |n: &str| vec![agent(&format!("chef{n}"), "codex", &["/root"], None), agent(&format!("relit{n}"), "codex", &["/root/relit"], Some(&format!("chef{n}")))];
        let mut l = [equipe("1"), equipe("2")].concat(); // deux équipes, mêmes chemins
        l[0] = dit(l[0].clone(), "followup_task", json!(r#"{"target":"relit","message":"x"}"#));
        l[3] = dit(l[3].clone(), "send_message", json!(r#"{"target":"/root","message":"x"}"#));
        assert_eq!(vus(&l, 2000), ["chef1>relit1", "relit2>chef2"]);
        assert!(vus(&[dit(l[1].clone(), "send_message_to_user_async", json!(r#"{"message":"x"}"#)), l[0].clone()], 40_000).is_empty());
    }
    #[test]
    fn une_seule_fois() {
        let mut m = vec![];
        for _ in 0..2 { noter(&mut m, "SendMessage", &json!("t1"), &json!({ "to": "x" }), 5); }
        noter(&mut m, "Read", &json!("t2"), &json!({ "to": "x" }), 5);
        assert_eq!(m.len(), 1);
    }
}
