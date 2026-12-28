//! Le modèle et l'effort d'un agent lancé d'ici, ou à qui on répond : les mêmes choix que dans son app. Vides, ils ne changent rien.
use crate::verrou;
use serde_json::{Value, json};
use socle::js::{self, Lire};
use socle::motif;
use std::sync::{LazyLock, Mutex};

#[derive(Clone, Debug, Default, PartialEq)]
pub struct Choix {
    pub modele: String,
    pub effort: String,
}
impl Choix {
    /// Ce qui ne ressemble pas à un nom est ignoré : il finit dans une ligne de commande.
    pub fn neuf(modele: &str, effort: &str) -> Choix {
        let garder = |oui: bool, x: &str| if oui { x.to_string() } else { String::new() };
        Choix { modele: garder(motif!(r"^[a-z0-9][\w.:\/\[\]-]{0,99}$", "i").test(modele), modele), effort: garder(motif!(r"^[a-z]{1,20}$").test(effort), effort) }
    }
    pub fn lire(v: &Value) -> Choix { Choix::neuf(v["modele"].s(), v["effort"].s()) }
    /// Chaque blanc prend la valeur de l'autre.
    pub fn sinon(self, autre: Choix) -> Choix { let ou = |a: String, b| if a.is_empty() { b } else { a }; Choix { modele: ou(self.modele, autre.modele), effort: ou(self.effort, autre.effort) } }
    pub fn est_vide(&self) -> bool { self.modele.is_empty() && self.effort.is_empty() }
    /// Dans une note ou un message gardé : absents s'ils sont vides.
    pub fn poser(&self, v: &mut Value) {
        for (c, x) in [("modele", &self.modele), ("effort", &self.effort)] { if !x.is_empty() { v[c] = x.as_str().into(); } else if let Some(o) = v.as_object_mut() { o.shift_remove(c); } }
    }
}

// ---------- Ce que chaque app propose ----------
/// Claude donne sa liste avec ses quotas (quota.rs). Vide tant qu'il n'a pas répondu.
static CLAUDE: LazyLock<Mutex<(Vec<Value>, String)>> = LazyLock::new(Mutex::default);
pub fn retenir_claude(r: &Value) { let l = liste_claude(r); if !l.0.is_empty() { *verrou(&CLAUDE) = l; } }
/// Les modèles, puis celui qu'il prend sans choix.
pub fn claude() -> (Vec<Value>, String) { verrou(&CLAUDE).clone() }
/// reel : le vrai nom derrière « opus ». autre : une ancienne version, que son app range à part.
pub fn liste_claude(r: &Value) -> (Vec<Value>, String) {
    let l = r["models"].l();
    let defaut = l.iter().find(|m| m["value"] == "default").map_or(String::new(), |m| m["resolvedModel"].texte());
    let l = l.iter().filter(|m| m["value"] != "default" && !Choix::neuf(m["value"].s(), "").est_vide());
    (l.map(|m| json!({ "id": m["value"], "nom": m["displayName"], "reel": m["resolvedModel"], "autre": m["overflow"].vrai(), "efforts": m["supportedEffortLevels"].l() })).collect(), defaut)
}
/// cache : son models_cache.json, que Codex tient à jour. Les modèles cachés le restent.
pub fn liste_codex(cache: &Value) -> Vec<Value> {
    let l = cache["models"].l().iter().filter(|m| m["visibility"] == "list" && !Choix::neuf(m["slug"].s(), "").est_vide());
    l.map(|m| json!({ "id": m["slug"], "nom": m["display_name"], "defaut": m["default_reasoning_level"], "efforts": m["supported_reasoning_levels"].l().iter().map(|e| &e["effort"]).collect::<Vec<_>>() })).collect()
}
/// Un modèle retiré ferait échouer la réponse : la conversation prend alors celui par défaut.
pub fn propose(liste: &[Value], modele: &str) -> bool {
    let nu = |m: &str| m.split('[').next().unwrap_or("").to_string();
    liste.is_empty() || liste.iter().any(|m| nu(m["id"].s()) == nu(modele) || nu(m["reel"].s()) == nu(modele))
}
/// Un effort que ce modèle n'a pas est laissé de côté : celui de l'app peut venir d'un autre modèle.
pub fn accorder(liste: &[Value], mut c: Choix) -> Choix {
    if let Some(m) = liste.iter().find(|m| m["id"] == c.modele.as_str()).or_else(|| liste.iter().find(|m| m["reel"] == c.modele.as_str())) && !m["efforts"].l().iter().any(|e| *e == c.effort.as_str()) { c.effort.clear(); }
    c
}

// ---------- Celui d'une conversation ----------
/// Les derniers d'une conversation de Claude. Sans eux, il reprendrait avec ses réglages du moment.
pub fn dernier_claude(journal: &str) -> Choix {
    let lire = || {
        let f = std::fs::File::open(journal).ok()?;
        let taille = f.metadata().ok()?.len();
        let d = socle::journal::morceau(&f, taille.saturating_sub(8 << 20), taille.min(8 << 20) as usize).ok()?;
        d.rsplit(|c| *c == b'\n').filter(|l| socle::journal::contient(l, "\"assistant\"")).filter_map(js::json).find_map(|e| {
            let m = if e["requestedModel"].vrai() { e["requestedModel"].s() } else { e["message"]["model"].s() };
            (e["type"] == "assistant" && !e["isSidechain"].vrai()).then(|| Choix::neuf(m, e["effort"].s())).filter(|c| !c.modele.is_empty()) // « <synthetic> » : une panne, pas un modèle
        })
    };
    lire().unwrap_or_default()
}
/// Ceux de l'app Codex, qui les range dans son config.toml.
pub fn reglage_codex(config: &str) -> Choix {
    let c: toml::Table = config.trim_start_matches('\u{feff}').parse().unwrap_or_default();
    let de = |k: &str| c.get(k).and_then(|v| v.as_str()).unwrap_or("");
    Choix::neuf(de("model"), de("model_reasoning_effort"))
}

#[cfg(test)]
mod essais {
    use super::*;
    #[test]
    fn un_nom_qui_ressemble_a_une_option_est_ignore() {
        assert_eq!(Choix::neuf("claude-opus-5-6[1m]", "xhigh"), Choix { modele: "claude-opus-5-6[1m]".into(), effort: "xhigh".into() });
        for m in ["--model", "-c", "a b", "<synthetic>", "a\n", "a\"b"] { assert!(Choix::neuf(m, "--max").est_vide(), "{m}"); }
    }
    #[test]
    fn un_effort_que_le_modele_n_a_pas_est_laisse() {
        let l = [json!({ "id": "opus", "reel": "claude-o", "efforts": ["low", "max"] }), json!({ "id": "petit", "reel": "petit", "efforts": [] })];
        for (m, e, reste) in [("opus", "max", "max"), ("claude-o", "low", "low"), ("opus", "xhigh", ""), ("petit", "low", ""), ("inconnu", "low", "low")] { assert_eq!(accorder(&l, Choix::neuf(m, e)).effort, reste, "{m} {e}"); }
    }
    #[test]
    fn un_modele_retire_n_est_pas_repris() {
        let l = [json!({ "id": "opus", "reel": "claude-opus-5-6" })];
        assert!(propose(&l, "claude-opus-5-6[1m]") && propose(&l, "opus") && propose(&[], "x") && !propose(&l, "claude-3"));
    }
}
