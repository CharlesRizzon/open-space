//! Les liens directs de l'arbre et les délégations récentes. Aucun changement dans les tâches.
use crate::moteur::{Agent, chaine, fichiers_sous, lire_json, moteur};
use crate::reglages::{CLAUDE, MIN};
use serde_json::{Value, json};
use socle::js::{self, Lire};
use std::collections::{BTreeMap, HashMap, HashSet};
use std::path::{Path, PathBuf};

fn identifiant(n: &str) -> bool {
    !n.is_empty() && n.bytes().all(|c| c.is_ascii_alphanumeric() || matches!(c, b'-' | b'_'))
}

fn lien_membre(id: &str, lien: &str) -> Option<String> {
    let (equipe, n) = id.split_once(':')?;
    if !identifiant(n) { return None; }
    match equipe {
        // Un sous-agent Codex n'a pas de lien sur sa fiche, mais a son propre fil.
        "codex" if lien.strip_prefix("codex://threads/") == Some(n)
            || lien.is_empty() && n.len() == 36 && uuid::Uuid::try_parse(n).is_ok() => Some(format!("codex://threads/{n}")),
        "claude" if lien.strip_prefix("claude://claude.ai/epitaxy/").is_some_and(identifiant) => Some(lien.into()),
        "antigravity" if lien == socle::antigravity::LIEN => Some(lien.into()),
        _ => None,
    }
}

/// Séparé de la recherche : ouvrir un sous-agent ne donne pas le droit de lui écrire.
#[derive(Default)]
pub struct Ouvertures {
    visibles: BTreeMap<String, String>,
    recentes: BTreeMap<String, String>,
}
impl Ouvertures {
    pub fn lien(&self, id: &str) -> Option<&String> { self.visibles.get(id).or_else(|| self.recentes.get(id)) }

    pub fn relever(&mut self, corps: &mut Value, agents: &[Agent], taches: &[Value], lancees: &HashMap<String, Option<String>>) {
        // « tete » a déjà parcouru ces chaînes pendant le relevé. Ne jamais relire les journaux ici.
        self.visibles.clear();
        let mut parents = BTreeMap::new();
        let visibles = agents.iter().map(|a| (a.id.as_str(), a.lien.as_str(), a.sous_agent()))
            .chain(taches.iter().map(|q| (q["id"].s(), q["lien"].s(), false)));
        for (id, lien, aide) in visibles {
            if !aide && let Some(Some(p)) = lancees.get(id) && p != id { parents.insert(id, p); }
            if let Some(l) = lien_membre(id, lien) { self.visibles.insert(id.into(), l); }
        }
        corps["parentsDirects"] = json!(parents);
        corps["ouvrablesEquipe"] = json!(self.visibles.keys().collect::<Vec<_>>());
    }
}

#[derive(Default)]
struct Arbres {
    membres: BTreeMap<String, Value>,
    liens: Vec<(String, String, &'static str)>,
    destinations: BTreeMap<String, String>,
}
impl Arbres {
    fn conversation(&mut self, id: &str, q: &Value) {
        if let Some(l) = lien_membre(id, q["lien"].s()) { self.destinations.insert(id.into(), l); }
        self.membres.insert(id.into(), json!({"id":id,"nom":q["nom"],"projet":q["projet"],"equipe":q["equipe"],"t":q["t"]}));
    }

    fn codex(&mut self, base: &rusqlite::Connection, depuis: i64) {
        // Le type de fil et les champs de présentation manquent dans les anciennes bases.
        let sql = "SELECT * FROM threads WHERE archived=0 AND updated_at>=? AND source LIKE '%thread_spawn%' ORDER BY updated_at DESC LIMIT 500";
        let Ok(mut q) = base.prepare_cached(sql) else { return };
        let Ok(l) = q.query_map([depuis.div_euclid(1000)], |r| {
            let champ = |k: &str| r.get::<_, String>(k).unwrap_or_default();
            Ok((champ("id"), champ("source"), champ("agent_nickname"), champ("agent_path"), r.get::<_, i64>("updated_at")?))
        }) else { return };
        for (n, s, nom, chemin, t) in l.flatten() {
            let Some(v) = js::json(s.as_bytes()) else { continue };
            let parent = v["subagent"]["thread_spawn"]["parent_thread_id"].s();
            if !identifiant(&n) || !identifiant(parent) || n == parent { continue; }
            let id = format!("codex:{n}");
            let role = chemin.rsplit('/').next().unwrap_or("").replace('_', " ");
            let nom = [nom, role].into_iter().filter(|s| !s.is_empty()).collect::<Vec<_>>().join(" · ");
            self.liens.push((id.clone(), format!("codex:{parent}"), "chef"));
            self.membres.insert(id.clone(), json!({"id":id,"nom":nom,"equipe":"codex","t":t.saturating_mul(1000)}));
        }
    }

    fn claude(&mut self, parent: &str, dossier: &Path, depuis: i64) {
        for fichier in fichiers_sous(dossier) {
            let Some(a) = numero(&fichier) else { continue };
            let Ok(m) = fichier.symlink_metadata() else { continue };
            let t = js::modifie(&m) as i64;
            if !m.is_file() || t < depuis { continue; }
            let meta = fichier.with_extension("meta.json");
            let meta = meta.symlink_metadata().ok().filter(|m| m.is_file()).and_then(|_| lire_json(&meta)).unwrap_or_default();
            let nom = if meta["description"].vrai() { meta["description"].s() } else { meta["agentType"].s() };
            let id = format!("claude:{a}");
            if id == parent { continue; }
            self.liens.push((id.clone(), parent.into(), "chef"));
            self.membres.insert(id.clone(), json!({"id":id,"nom":nom,"equipe":"claude","t":t}));
        }
    }

    fn terminer(mut self) -> (Value, BTreeMap<String, String>) {
        let mut garder = HashSet::new();
        for (enfant, parent, lien) in self.liens {
            if enfant == parent || !self.membres.contains_key(&parent) { continue; }
            if let Some(m) = self.membres.get_mut(&enfant) {
                m[lien] = parent.clone().into();
                garder.extend([enfant, parent]);
            }
        }
        let mut ouvertures = BTreeMap::new();
        let membres = self.membres.into_iter().filter_map(|(id, mut v)| {
            if !garder.contains(&id) { return None; }
            if let Some(l) = self.destinations.remove(&id).or_else(|| lien_membre(&id, "")) {
                ouvertures.insert(id, l);
                v["ouvrable"] = true.into();
            }
            Some(v)
        }).collect();
        (Value::Array(membres), ouvertures)
    }
}

/// À la demande du volet, hors du relevé de chaque seconde.
pub fn recentes() -> Value {
    let depuis = js::maintenant() - 7 * 1440 * MIN;
    let mut arbres = Arbres::default();
    let mut journaux = Vec::new();
    {
        let mut m = moteur();
        for table in ["faites", "gardees"] {
            for (id, q) in m.s().table(table).iter() {
                if q["t"].n() >= depuis || table == "gardees" { arbres.conversation(id, q); }
            }
        }
        // Une principale qui reprend son travail quitte « faites » et « gardees ».
        for a in &m.dernier.agents {
            if !a.sous_agent() && a.etat != "pause" {
                arbres.membres.entry(a.id.clone()).or_insert_with(|| json!({
                    "id":a.id,"nom":a.nom,"projet":a.projet,"equipe":a.equipe,"t":a.depuis
                }));
            }
        }
        let _ = m.ouvrir_codex();
        for id in arbres.membres.keys() {
            let Some((equipe, n)) = id.split_once(':') else { continue };
            if !matches!(equipe, "claude" | "codex") || !identifiant(n) { continue; }
            if let Some(p) = m.lancee_par(id) { arbres.liens.push((id.clone(), p, "parent")); }
            if equipe == "claude" && let Some(f) = m.journal_claude(n) { journaux.push((id.clone(), f)); }
        }
        if let Some(base) = &m.base { arbres.codex(base, depuis); }
    }
    // Parcourir les dossiers et lire les métadonnées sans bloquer le relevé.
    for (id, f) in journaux {
        if let Some(d) = dossier_delegues(&f) { arbres.claude(&id, &d, depuis); }
    }
    let (r, liens) = arbres.terminer();
    moteur().equipes.recentes = liens;
    r
}

fn numero(f: &Path) -> Option<&str> {
    f.file_name()?.to_str()?.strip_prefix("agent-")?.strip_suffix(".jsonl").filter(|n| identifiant(n))
}

fn dossier_delegues(journal: &str) -> Option<PathBuf> {
    let dossier = Path::new(journal).with_extension("").join("subagents");
    let reel = dossier.canonicalize().ok()?;
    let racine = CLAUDE.join("projects").canonicalize().ok()?;
    (reel.starts_with(racine) && reel.ends_with("subagents") && !dossier.is_symlink()).then_some(reel)
}

fn journal_delegue(id: &str, parent: &str) -> Option<PathBuf> {
    let (a, p) = (id.strip_prefix("claude:")?, parent.strip_prefix("claude:")?);
    if id == parent || !identifiant(a) || !identifiant(p) { return None; }
    let f = {
        let mut m = moteur();
        if !m.dernier.agents.iter().any(|v| v.id == parent && !v.sous_agent())
            && !m.s().table("gardees").contains_key(parent)
            && !m.s().table("faites").contains_key(parent) { return None; }
        m.journal_claude(p)?
    };
    let dossier = dossier_delegues(&f)?;
    // Même règle que pour l'énumération : les journaux peuvent être dans un sous-dossier.
    let direct = dossier.join(format!("agent-{a}.jsonl"));
    let f = if direct.is_file() { direct } else { fichiers_sous(&dossier).into_iter().find(|f| numero(f) == Some(a))? };
    if f.is_symlink() { return None; }
    let f = f.canonicalize().ok()?;
    (f.starts_with(dossier) && f.is_file()).then_some(f)
}

pub fn fil_delegue(id: &str, parent: &str) -> Value {
    let Some(mut r) = journal_delegue(id, parent).and_then(|f| crate::fiches::fil_du_journal(&chaine(&f), "claude-delegue")) else { return Value::Null };
    crate::fil::completer(&mut r, &[]);
    r["id"] = id.into();
    r
}

#[cfg(test)]
mod essais {
    use super::*;

    const FIL: &str = "00000000-0000-4000-8000-000000000001";

    #[test]
    fn le_releve_garde_les_parents_immediats_et_les_liens_uniques() {
        let id = format!("codex:{FIL}");
        let mut o = Ouvertures::default();
        let mut corps = json!({});
        let agents = [
            Agent { id: "claude:fille".into(), parent: Some("claude:racine".into()), ..Default::default() },
            Agent { id: id.clone(), chef: Some("codex:chef".into()), ..Default::default() },
        ];
        let taches = [json!({"id":"claude:fille","lien":"claude://claude.ai/epitaxy/local_fille"}), json!({"id":"claude:milieu"})];
        let parents = HashMap::from([
            ("claude:fille".into(), Some("claude:milieu".into())),
            ("claude:milieu".into(), Some("claude:racine".into())),
            ("claude:cache".into(), Some("claude:racine".into())),
        ]);
        o.relever(&mut corps, &agents, &taches, &parents);
        assert_eq!(corps["parentsDirects"], json!({"claude:fille":"claude:milieu","claude:milieu":"claude:racine"}));
        assert_eq!(corps["ouvrablesEquipe"], json!(["claude:fille",id]));
        assert_eq!(o.lien(&id), Some(&format!("codex://threads/{FIL}")));
        o.relever(&mut corps, &[], &[], &parents);
        assert!(o.lien(&id).is_none());
    }

    #[test]
    fn historique_codex_imbrique_sans_archives_ni_orphelins() {
        let base = rusqlite::Connection::open_in_memory().unwrap();
        base.execute_batch("CREATE TABLE threads (id TEXT, source TEXT, archived INTEGER, updated_at INTEGER)").unwrap();
        for (n, parent, archive, t) in [(FIL, "racine", 0, 10), ("aide", FIL, 0, 12), ("seul", "absent", 0, 13), ("archive", FIL, 1, 13), ("trop_vieux", FIL, 0, 1)] {
            let source = json!({"subagent":{"thread_spawn":{"parent_thread_id":parent}}});
            base.execute("INSERT INTO threads VALUES (?,?,?,?)", rusqlite::params![n, source.to_string(), archive, t]).unwrap();
        }
        let mut a = Arbres::default();
        a.conversation("codex:racine", &json!({"nom":"Projet"}));
        a.conversation("codex:sans_aide", &json!({"nom":"À part"}));
        a.codex(&base, 5000);
        let (membres, liens) = a.terminer();
        let id = format!("codex:{FIL}");
        assert_eq!(membres.l().len(), 3);
        assert!(membres.l().iter().any(|m| m["id"] == id && m["chef"] == "codex:racine" && m["ouvrable"] == true));
        assert!(membres.l().iter().any(|m| m["id"] == "codex:aide" && m["chef"] == id));
        assert_eq!(liens[&id], format!("codex://threads/{FIL}"));
    }

    #[test]
    fn claude_retrouve_le_sous_agent_termine_et_lit_sa_branche_seulement_dans_son_fil() {
        let dossier = std::env::temp_dir().join(format!("open-space-equipes-{}", uuid::Uuid::new_v4()));
        let sous = dossier.join("lot");
        std::fs::create_dir_all(&sous).unwrap();
        let f = sous.join("agent-test.jsonl");
        let meta = f.with_extension("meta.json");
        std::fs::write(&meta, r#"{"finished":true,"description":"Relire"}"#).unwrap();
        let message = json!({"type":"assistant","isSidechain":true,"message":{"content":[{"type":"text","text":"Relu."}]}});
        std::fs::write(&f, format!("{message}\n")).unwrap();
        let mut a = Arbres::default();
        a.conversation("claude:chef", &json!({"nom":"Principale"}));
        a.claude("claude:chef", &dossier, 0);
        let (membres, liens) = a.terminer();
        let principal = crate::fiches::fil_du_journal(&chaine(&f), "claude").unwrap();
        let aide = crate::fiches::fil_du_journal(&chaine(&f), "claude-delegue").unwrap();
        std::fs::write(&f, format!("{message}\n{message}\n")).unwrap();
        let suite = crate::fiches::fil_du_journal(&chaine(&f), "claude-delegue").unwrap();
        std::fs::remove_file(f).unwrap();
        std::fs::remove_file(meta).unwrap();
        std::fs::remove_dir(sous).unwrap();
        std::fs::remove_dir(dossier).unwrap();
        assert_eq!(membres.l().len(), 2);
        assert!(membres.l().iter().any(|m| m["id"] == "claude:test" && m["chef"] == "claude:chef" && m["nom"] == "Relire"));
        assert!(liens.is_empty());
        assert!(principal["entrees"].l().is_empty());
        assert_eq!(aide["entrees"][0]["texte"], "Relu.");
        assert_eq!(suite["entrees"].l().len(), 2);
    }

    #[test]
    fn aucun_chemin_ni_lien_libre() {
        for id in ["codex:fil", "claude:../ailleurs", "claude:a\\b", "claude:", "claude:chef", "claude:C:secret"] {
            assert!(journal_delegue(id, "claude:chef").is_none());
            assert!(journal_delegue("claude:chef", id).is_none());
        }
        assert!(lien_membre("claude:x", "file:///ailleurs").is_none());
        assert!(lien_membre("claude:x", "claude://claude.ai/epitaxy/a\nOUVRIR autre").is_none());
        assert!(lien_membre("codex:x", "codex://threads/y").is_none());
        assert!(lien_membre("codex:------------------------------------", "").is_none());
    }
}
