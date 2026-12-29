//! Les cartes à boutons par lesquelles un agent te demande quelque chose, dans l'app Claude et dans celle de Codex.
use crate::annonces::archivage;
use crate::js::{Lire, net};
use crate::motif;
use serde_json::{Value, json};

/// La question d'une boîte de l'app Claude : `{ ask, actions }`, écrite par l'agent (`wrap_up`) ou par l'app sous sa réponse (`answerBox`).
/// Sans bouton, ce n'est pas une carte. Proposer seulement d'archiver n'en est pas une non plus : son travail est fini.
pub fn boite(v: &Value) -> Option<String> {
    let (q, l) = (net(v["ask"].s()), v["actions"].l());
    let ranger = l.iter().all(|a| a["action"] == "archive") || archivage(q) && l.iter().all(|a| !a["action"].vrai() || a["action"] == "archive"); // sans aucun bouton aussi
    (!q.is_empty() && !ranger).then(|| q.into())
}
/// La même, avec ses boutons, comme une question à choix. Son bouton d'archivage n'est pas une réponse, et l'app seule connaît le nom de ceux qui n'en ont pas ici.
pub fn choix(v: &Value) -> Option<Value> {
    let l: Vec<Value> = v["actions"].l().iter().filter(|a| a["action"] != "archive" && a["label"].vrai()).map(|a| json!({ "label": a["label"] })).collect();
    boite(v).map(|q| json!({ "questions": [{ "question": q, "options": l }] }))
}
pub fn est_boite(outil: &str) -> bool { outil.ends_with("__wrap_up") }
/// L'app n'a pas pu dessiner la boîte demandée.
pub fn pas_montree(rendu: &Value) -> bool {
    let t = rendu["content"].as_str().unwrap_or_else(|| rendu["content"].l().first().map_or("", |b| b["text"].s()));
    rendu["is_error"].vrai() || motif!("^Not shown|draws no box").test(t)
}

/// La carte de Codex n'arrête pas son travail : l'outil rend la main aussitôt, et ta réponse arrive plus tard, dans un message qui cite son numéro.
pub fn sans_attendre(outil: &str) -> bool { outil.contains("request_user_input_async") }
pub fn acceptee(rendu: &Value) -> bool { motif!(r#""accepted"\s*:\s*true"#).test(&rendu["output"].texte()) }
/// Un message qui répond à des cartes, sans rien dire d'autre.
pub fn est_reponse(texte: &str) -> bool { texte.trim_start().starts_with("<send_user_message_question_reply>") }
