//! Un agent dit qu'une autre conversation attend l'utilisateur, ou lui a confié la suite. Une demande n'a qu'une carte : chez celle qui en a besoin.
//! Lui est « En attente » tant qu'elle avance ou te demande quelque chose, et « Terminé » quand elle a fini. Introuvable, ou au moindre doute, son statut ne change pas.
use crate::moteur::Agent;
use serde_json::{Value, json};
use socle::js::Lire;

/// Une conversation du relevé, au travail ou dont la tâche est gardée.
struct Autre { id: String, nom: String, noms: Vec<String>, etat: Option<&'static str>, t: i64 }

/// `traite` : l'utilisateur a déjà rangé sa dernière réponse.
pub fn suivre(taches: &mut [Value], agents: &[Agent], traite: impl Fn(&str) -> bool) {
    if !taches.iter().any(|q| q["relaye"].vrai()) { return; }
    let mut autres: Vec<Autre> = agents.iter().filter(|a| !a.sous_agent()).map(|a| Autre {
        id: a.id.clone(), nom: a.nom.clone(), noms: a.adresses.clone(), t: a.dit.as_ref().map_or(0, |d| d.t),
        etat: match a.etat { "pause" => None, "attend" => Some("toi"), _ => Some("travail") },
    }).collect();
    for q in taches.iter() {
        // Elle renvoie elle-même ailleurs : la demande pourrait tourner en rond, sans carte nulle part.
        let etat = if q["type"] == "question" { (!q["relaye"].vrai()).then_some("toi") } else if q["enCours"].vrai() || q["attente"].vrai() && !socle::annonces::a_voir(q) { (!q["relaye"].vrai()).then_some("travail") } else { Some("fini") };
        let lien = q["lien"].s().rsplit('/').next().unwrap_or("").to_string();
        match autres.iter_mut().find(|a| q["id"] == a.id.as_str()) {
            Some(a) => (a.etat, a.t) = (etat, q["t"].n()),
            None => autres.push(Autre { id: q["id"].texte(), nom: q["nom"].texte(), noms: vec![lien], etat, t: q["t"].n() }),
        }
    }
    for a in &mut autres { if a.etat.is_none() && traite(&a.id) && !taches.iter().any(|q| q["id"] == a.id.as_str()) { a.etat = Some("fini"); } }
    for q in taches.iter_mut() {
        let Some(r) = q.as_object_mut().and_then(|m| m.shift_remove("relaye")) else { continue };
        if q["panne"].vrai() || q["accord"].vrai() { continue; }
        let liens: Vec<&str> = r["liens"].l().iter().map(|l| l.s()).collect();
        let mut vues = autres.iter().filter(|a| q["id"] != a.id.as_str() && if liens.is_empty() { a.nom.chars().count() >= 8 && r["phrase"].s().contains(&a.nom) } else { a.noms.iter().any(|n| liens.contains(&n.as_str())) });
        let (Some(a), None) = (vues.next(), vues.next()) else { continue };
        let Some(etat) = a.etat else { continue };
        let demande = r["demande"].vrai();
        if etat == "fini" && demande && a.t <= q["t"].n() && !traite(&a.id) { continue; } // elle avait fini avant qu'il écrive : ils ne disent pas la même chose
        if demande {
            if q["type"] == "question" { (q["type"], q["texte"]) = ("fini".into(), r["phrase"].clone()); }
            q["relecture"] = false.into(); // « elle attend ton avis » : c'est elle qui sera « À relire »
            if etat != "fini" { q["attente"] = r["phrase"].clone(); } else if let Some(m) = q.as_object_mut() { m.shift_remove("attente"); }
        }
        q["relaye"] = json!({ "id": a.id, "nom": a.nom, "etat": etat });
    }
}

#[cfg(test)]
mod essais {
    use super::*;
    fn agent(id: &str, etat: &'static str) -> Agent { Agent { id: format!("claude:{id}"), nom: format!("Conversation {id}"), etat, adresses: vec![format!("local_{id}")], ..Default::default() } }
    fn tache(id: &str, t: i64, x: Value) -> Value {
        let mut q = json!({ "id": format!("claude:{id}"), "nom": format!("Conversation {id}"), "lien": format!("claude://claude.ai/epitaxy/local_{id}"), "type": "fini", "t": t, "texte": "Fait.", "geste": "" });
        for (c, v) in x.as_object().unwrap() { q[c.as_str()] = v.clone(); }
        q
    }
    fn vers(b: &str) -> Value { json!({ "phrase": format!("La conversation Conversation {b} attend ton avis."), "liens": [format!("local_{b}")], "demande": true }) }
    fn toi(b: &str) -> Value { json!({ "type": "question", "texte": "Écris-le là-bas.", "relaye": vers(b) }) }
    /// Ce que devient « a » : son type, s'il attend, et où en est l'autre.
    fn lu(mut l: Vec<Value>, agents: &[Agent], traites: &[&str]) -> (String, bool, String) {
        suivre(&mut l, agents, |id| traites.contains(&id));
        (l[0]["type"].texte(), l[0]["attente"].vrai() && !socle::annonces::a_voir(&l[0]), l[0]["relaye"]["etat"].texte())
    }
    fn dit(q: &str, attente: bool, etat: &str) -> (String, bool, String) { (q.into(), attente, etat.into()) }

    #[test]
    fn la_demande_n_a_qu_une_carte() {
        let a = || tache("a", 100, toi("b"));
        assert_eq!(lu(vec![a()], &[agent("a", "pause"), agent("b", "travail")], &[]), dit("fini", true, "travail"), "elle a déjà repris");
        assert_eq!(lu(vec![a(), tache("b", 90, json!({ "type": "question" }))], &[agent("b", "pause")], &[]), dit("fini", true, "toi"), "elle te le demande elle-même");
        assert_eq!(lu(vec![a(), tache("b", 90, json!({ "type": "question" }))], &[], &[]), dit("fini", true, "toi"), "même fermée");
        assert_eq!(lu(vec![a(), tache("b", 200, json!({}))], &[agent("b", "pause")], &[]), dit("fini", false, "fini"), "elle a fini : lui aussi");
        assert_eq!(lu(vec![a()], &[agent("b", "pause")], &["claude:b"]), dit("fini", false, "fini"), "tu l'as déjà rangée");
    }
    #[test]
    fn au_moindre_doute_il_reste_a_traiter() {
        let a = || tache("a", 100, toi("b"));
        assert_eq!(lu(vec![a()], &[agent("a", "pause")], &[]), dit("question", false, ""), "introuvable");
        assert_eq!(lu(vec![a()], &[agent("b", "pause")], &[]), dit("question", false, ""), "en pause sans rien dire");
        assert_eq!(lu(vec![a(), tache("b", 50, json!({}))], &[], &[]), dit("question", false, ""), "elle avait fini avant qu'il écrive");
        assert_eq!(lu(vec![a(), tache("b", 90, toi("a"))], &[], &[]), dit("question", false, ""), "chacun renvoie à l'autre");
        assert_eq!(lu(vec![tache("a", 100, toi("a"))], &[agent("a", "pause")], &[]), dit("question", false, ""), "elle se nomme elle-même");
    }
    #[test]
    fn sans_lien_le_nom_suffit_s_il_est_seul() {
        let mut q = tache("a", 100, toi("b"));
        q["relaye"]["liens"] = json!([]);
        assert_eq!(lu(vec![q.clone()], &[agent("b", "travail")], &[]).2, "travail");
        let mut double = agent("c", "travail"); double.nom = "Conversation b".into();
        assert_eq!(lu(vec![q], &[agent("b", "travail"), double], &[]).0, "question", "deux du même nom");
    }
    #[test]
    fn celui_qui_a_confie_la_suite_attend_toujours() {
        let mut r = vers("b"); r["demande"] = false.into();
        let q = || tache("a", 100, json!({ "attente": "La suite est lancée.", "relecture": false, "relaye": r }));
        assert_eq!(lu(vec![q()], &[agent("b", "travail")], &[]), dit("fini", true, "travail"));
        assert_eq!(lu(vec![q(), tache("b", 200, json!({}))], &[], &[]), dit("fini", true, "fini"), "il peut avoir une suite à faire");
        assert_eq!(lu(vec![q()], &[], &[]), dit("fini", true, ""), "introuvable : « En attente », comme avant");
    }
}
