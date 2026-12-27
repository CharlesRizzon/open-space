//! La fiche d'une conversation : ce qu'elle a changé, testé, montré, et ce qu'elle a répondu. Lecture seule, sauf `relance`, sur ton clic.
pub mod bilan;
pub mod changements;
pub mod lieu;
pub mod lire;
pub mod medias;
pub mod relance;

use serde_json::Value;
/// Tous les textes d'une valeur, dans l'ordre.
fn textes<'a>(v: &'a Value, r: &mut Vec<&'a str>) {
    match v {
        Value::String(s) => r.push(s),
        Value::Array(l) => l.iter().for_each(|x| textes(x, r)),
        Value::Object(o) => o.values().for_each(|x| textes(x, r)),
        _ => {}
    }
}
/// `textes(v).join('\n')`
fn joints(v: &Value) -> String {
    let mut l = vec![];
    textes(v, &mut l);
    l.join("\n")
}
