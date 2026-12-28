//! Le mode d'autorisation choisi dans Claude et dans Codex : un agent lancé d'ici part avec le même. Relu à chaque départ.
use crate::moteur::{lire_json, moteur};
use crate::reglages::*;
use machine::modeles::{self, Choix};
use machine::repondre;
use rusqlite::{Connection, OpenFlags};
use serde_json::{Value, json};
use socle::js::{self, Lire};

/// Seulement tes réglages : ceux d'un projet, peut-être téléchargé, ne donnent pas de droits.
pub fn claude() -> &'static str { repondre::reglage_claude(&lire_json(&CLAUDE.join("settings.json")).unwrap_or_default()) }
/// config : son config.toml, pour qui n'a que la ligne de commande.
pub fn codex(config: &str) -> &'static str { repondre::reglage_codex(choix_codex().as_deref(), config) }

// ---------- Modèle et effort ----------
/// Ceux de l'app Claude, gardés avec sa dernière session ; sinon, ceux de settings.json.
pub fn modele_claude() -> Choix {
    let app = crate::boites::derniere().map_or_else(Choix::default, |v| Choix::neuf(v["model"].s(), v["effort"].s()));
    let r = lire_json(&CLAUDE.join("settings.json")).unwrap_or_default();
    app.sinon(Choix::neuf(r["model"].s(), r["effortLevel"].s()))
}
fn modele_codex() -> Choix { modeles::reglage_codex(&std::fs::read_to_string(CODEX.join("config.toml")).unwrap_or_default()) }
/// Ce que la page propose : { claude, codex }, chacun { modeles, modele, effort }, avec le choix de son app. Avec une conversation, celui qu'elle a déjà.
pub fn modeles_json(id: &str) -> Value {
    let (l, defaut) = modeles::claude();
    let codex = modeles::liste_codex(&lire_json(&CODEX.join("models_cache.json")).unwrap_or_default());
    let rendre = |l: &[Value], c: Choix| json!({ "modeles": l, "modele": c.modele, "effort": c.effort });
    if id.is_empty() { return json!({ "claude": rendre(&l, modele_claude().sinon(Choix::neuf(&defaut, ""))), "codex": rendre(&codex, modele_codex()) }); }
    let (id, c) = { let mut m = moteur(); let id = m.suite_de(id); let c = m.choix_du_fil(&id); (id, c) };
    if id.starts_with("codex:") { json!({ "codex": rendre(&codex, c) }) } else { json!({ "claude": rendre(&l, c) }) }
}

// ---------- Autorisations de Codex ----------
const CHOIX: &str = "permission-selection-by-host-id:local";
const ANCIEN: &str = "agent-mode-by-host-id";
/// Celui de l'app Codex, dans sa base. Le fichier JSON d'avant reste à côté sans être tenu à jour : il ne sert que sans la base.
fn choix_codex() -> Option<String> {
    let base = CODEX.join(".codex-global-state.sqlite");
    let l: Vec<(String, Value)> = if base.exists() {
        let b = Connection::open_with_flags(base, OpenFlags::SQLITE_OPEN_READ_ONLY).ok()?;
        let _ = b.busy_timeout(std::time::Duration::from_millis(300));
        let mut q = b.prepare("SELECT key, value FROM settings WHERE key IN (?, ?)").ok()?;
        let r = q.query_map([CHOIX, ANCIEN], |l| Ok((l.get::<_, String>(0)?, l.get::<_, String>(1)?))).ok()?;
        r.flatten().filter_map(|(k, v)| Some((k, js::json(v.as_bytes())?))).collect()
    } else {
        let j = lire_json(&CODEX.join(".codex-global-state.json"))?;
        j.as_object()?.values().flat_map(|o| [CHOIX, ANCIEN].into_iter().filter_map(|k| Some((k.to_string(), o.get(k)?.clone())))).collect()
    };
    let de = |k: &str| {
        let mut m: Vec<String> = l.iter().filter(|x| x.0 == k).map(|(_, v)| if k == ANCIEN { v["local"].texte() } else if v["kind"] == "agent-mode" { v["agentMode"].texte() } else { "profil".into() }).filter(|m| !m.is_empty()).collect();
        m.sort();
        m.dedup();
        m
    };
    let m = Some(de(CHOIX)).filter(|m| !m.is_empty()).unwrap_or_else(|| de(ANCIEN));
    match m.as_slice() { [] => None, [m] => Some(m.clone()), _ => Some("plusieurs".into()) } // deux comptes, deux choix : dans le doute, il demande
}
