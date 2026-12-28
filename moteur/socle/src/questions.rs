//! Les cartes de choix : une question posée par un outil (`AskUserQuestion` de Claude, `request_user_input` de Codex), avec ses réponses toutes prêtes.
use crate::annonces::court;
use crate::js::{self, Lire, net};
use serde_json::{Value, json};

/// `{ id, titre, question, plusieurs, choix: [{ nom, detail, apercu }] }` pour chaque question ; rien si l'outil n'en pose pas. `i` : ce que l'outil a reçu, en JSON ou en texte.
pub fn questions(i: &Value) -> Vec<Value> {
    if let Some(s) = i.as_str() { return js::json(s.as_bytes()).filter(|v| !v.is_string()).map_or(vec![], |v| questions(&v)); }
    i["questions"].l().iter().map(|q| (q, if q["question"].vrai() { q["question"].texte() } else { q["title"].texte() })).filter(|(_, t)| !net(t).is_empty()).map(|(q, question)| {
        let choix: Vec<Value> = q["options"].l().iter().map(|o| (o, if o.is_string() { o.texte() } else { o["label"].texte() })).filter(|(_, nom)| !net(nom).is_empty()).map(|(o, nom)| {
            let mut c = json!({ "nom": nom, "detail": o["description"].texte() });
            if o["preview"].vrai() { c["apercu"] = o["preview"].texte().into(); }
            c
        }).collect();
        json!({ "id": q["id"].texte(), "titre": q["header"].texte(), "question": question, "plusieurs": q["multiSelect"].vrai(), "choix": choix })
    }).collect()
}
/// La première question, et combien d'autres la suivent.
pub fn resume(l: &[Value], n: usize) -> String {
    let Some(q) = l.first() else { return "Te pose une question".into() };
    let suite = match l.len() { 1 => String::new(), 2 => " (et une autre question)".into(), k => format!(" (et {} autres questions)", k - 1) };
    court(q["question"].s(), n.saturating_sub(js::longueur(&suite))) + &suite
}
/// Ce que tu as choisi ou écrit, question par question : `[{ choix: [nom], texte }]`. `None` s'il manque une réponse, ou si un choix n'était pas proposé.
pub fn reponses(l: &[Value], r: &Value) -> Option<Vec<Vec<String>>> {
    if l.is_empty() || r.l().len() != l.len() { return None; }
    l.iter().zip(r.l()).map(|(q, r)| {
        let (pris, texte) = (r["choix"].l(), r["texte"].texte());
        let mut faits: Vec<String> = q["choix"].l().iter().map(|c| c["nom"].texte()).filter(|n| pris.iter().any(|p| p == n.as_str())).collect();
        if faits.len() != pris.len() || faits.len() > 1 && !q["plusieurs"].vrai() || js::longueur(&texte) > 13000 { return None; }
        if !net(&texte).is_empty() { faits.push(net(&texte).into()); }
        (!faits.is_empty()).then_some(faits)
    }).collect()
}
