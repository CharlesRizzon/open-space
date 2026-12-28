//! Le modèle et l'effort d'un agent lancé d'ici, ou à qui on répond : les mêmes choix que dans son app. Vides, ils ne changent rien.
use serde_json::{Value, json};
use socle::js::Lire;
use socle::motif;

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

// ---------- Ce que propose Codex ----------
/// cache : son models_cache.json, que Codex tient à jour. Les modèles cachés le restent.
pub fn liste_codex(cache: &Value) -> Vec<Value> {
    let l = cache["models"].l().iter().filter(|m| m["visibility"] == "list" && !Choix::neuf(m["slug"].s(), "").est_vide());
    l.map(|m| json!({ "id": m["slug"], "nom": m["display_name"], "defaut": m["default_reasoning_level"], "efforts": m["supported_reasoning_levels"].l().iter().map(|e| &e["effort"]).collect::<Vec<_>>() })).collect()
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
}
