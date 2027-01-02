//! La conversation d'un agent. Au début de son journal, la demande qui l'a mis au travail ; à la fin, ce que tu as écrit, ce qu'il répond, et chacun de ses gestes : commandes, fichiers, recherches. Lecture seule.
use crate::journaux::action_claude;
use fiche::lire::{demande_de, en_texte};
use machine::repondre::{detail_claude, nue};
use serde_json::{Value, json};
use socle::annonces::court;
use socle::js::{self, Lire, debut, net, nom_de};
use socle::journal::Ouvert;
use socle::{antigravity, journal, motif, statut};

const PAS: [u64; 2] = [512 << 10, 8 << 20];
const MAX: usize = 300;
const DETAIL: usize = 4000;

/// k : « moi », « dit » ou « fait ». etat d'un geste : « cours », « rate », ou rien quand il a réussi.
#[derive(Default)]
struct Fil { l: Vec<Value>, moi: bool }
impl Fil {
    fn moi(&mut self, s: &str, image: bool, t: i64) {
        let d = demande_de(s);
        let d = if d.is_empty() && image { "Une image".into() } else { d };
        if !d.is_empty() { self.moi = true; self.l.push(json!({ "k": "moi", "t": t, "texte": d })); }
    }
    fn dit(&mut self, s: &str, panne: bool, t: i64) {
        let s = journal::sans_collage(statut::sans_marque(s));
        if !net(&s).is_empty() { let mut e = json!({ "k": "dit", "t": t, "texte": net(&s) }); if panne { e["etat"] = "rate".into(); } self.l.push(e); }
    }
    fn fait(&mut self, genre: &str, texte: &str, detail: &str, etat: &str, t: i64) {
        let detail = net(detail);
        let coupe = if js::longueur(detail) > DETAIL { format!("{}\n[…]", debut(detail, DETAIL)) } else { detail.into() };
        self.l.push(json!({ "k": "fait", "t": t, "genre": genre, "texte": court(texte, 120), "detail": coupe, "etat": etat }));
    }
    fn claude(&mut self, e: &Value, delegue: bool) {
        // Dans le journal propre d'un sous-agent, la branche est justement son fil.
        if (!delegue && e["isSidechain"].vrai()) || journal::du_systeme(e) { return; }
        let (t, c) = (journal::heure(e), &e["message"]["content"]);
        let a = &e["attachment"];
        if a["type"] == "queued_command" && a["commandMode"] == "prompt" { return self.moi(&en_texte(&a["prompt"]), false, t); } // écrit pendant qu'il travaillait
        if e["type"] == "assistant" {
            if e["message"]["model"] == "<synthetic>" && en_texte(c) == "No response requested." { return; } // écrit par Claude Code quand on reprend une conversation arrêtée sur une question
            for b in c.l() {
                match b["type"].s() {
                    "text" => self.dit(b["text"].s(), e["isApiErrorMessage"].vrai(), t),
                    "tool_use" if !b["name"].s().starts_with("mcp__ccd_turn__") => {
                        let (nom, i) = (b["name"].s(), &b["input"]);
                        let (genre, mut texte) = action_claude(nom, i);
                        if matches!(nom, "Bash" | "PowerShell") && !i["description"].vrai() { texte = i["command"].texte(); }
                        let detail = match nom { "Read" => i["file_path"].texte(), _ => detail_claude(nom, i) };
                        self.fait(genre, &texte, &detail, "cours", t);
                        if let Some(x) = self.l.last_mut() { x["id"] = b["id"].clone(); }
                    }
                    _ => {}
                }
            }
        } else if e["type"] == "user" {
            let mut rendus = c.l().iter().filter(|b| b["type"] == "tool_result").peekable();
            if rendus.peek().is_some() {
                for b in rendus {
                    if let Some(x) = self.l.iter_mut().rfind(|x| x["id"].vrai() && x["id"] == b["tool_use_id"]) {
                        x["etat"] = if b["is_error"].vrai() { "rate" } else { "" }.into();
                        if b["is_error"].vrai() && let Some(m) = fiche::bilan::motif_refus(&en_texte(&b["content"])) { x["refus"] = m.into(); }
                    }
                }
                return;
            }
            let s = en_texte(c);
            if s.starts_with("[Request interrupted") { self.fait("pause", "Arrêté", "", "", t); } else { self.moi(&s, c.l().iter().any(|b| b["type"].s().contains("image")), t); }
        }
    }
    /// Codex écrit chaque message deux fois. `objets` : les siens, plus précis ; sinon ceux envoyés au modèle.
    fn codex(&mut self, e: &Value, objets: bool) {
        let (t, p) = (journal::heure(e), &e["payload"]);
        if !objets {
            let s = en_texte(&p["content"]);
            match (p["type"].s(), p["role"].s()) {
                ("message", "user") if !motif!(r"^\s*# AGENTS\.md").test(&s) => self.moi(&s, false, t),
                ("message", "assistant") => self.dit(&s, false, t),
                _ => {}
            }
        }
        if p["type"] == "turn_aborted" { return self.fait("pause", "Arrêté", "", "", t); }
        if p["type"] != "item_completed" { return; }
        let i = &p["item"];
        let (rate, n) = (if matches!(i["status"].s(), "failed" | "declined") || i["exit_code"].n() != 0 { "rate" } else { "" }, self.l.len());
        match i["type"].s() {
            "UserMessage" if objets => self.moi(&en_texte(&i["content"]), i["content"].l().iter().any(|b| b["type"].s().contains("image")), t),
            "AgentMessage" if objets => self.dit(&en_texte(&i["content"]), false, t),
            "CommandExecution" => {
                let c = i["command"].l().last().map_or_else(|| i["command"].texte(), Lire::texte);
                self.fait("terminal", &c, &c, rate, t);
            }
            "FileChange" => {
                let vide = serde_json::Map::new();
                let l = i["changes"].as_object().unwrap_or(&vide);
                let noms = l.keys().map(|f| nom_de(f)).collect::<Vec<_>>().join(", ");
                let detail = l.iter().map(|(f, c)| format!("{f}\n{}", if c["unified_diff"].vrai() { c["unified_diff"].s() } else { c["content"].s() })).collect::<Vec<_>>().join("\n\n");
                self.fait("code", &if noms.is_empty() { "Modifie des fichiers".into() } else { format!("Écrit {noms}") }, &detail, rate, t);
            }
            "McpToolCall" => self.fait("outil", &format!("Utilise {}", i["tool"].texte().replace('_', " ")), &serde_json::to_string_pretty(&i["arguments"]).unwrap_or_default(), rate, t),
            "WebSearch" => self.fait("web", "Cherche sur le web", &i["query"].texte(), rate, t),
            "ImageView" => self.fait("lit", &format!("Regarde {}", nom_de(i["path"].s())), i["path"].s(), rate, t),
            "SubAgentActivity" => self.fait("equipe", "Fait travailler un sous-agent", "", rate, t),
            _ => {}
        }
        if let Some(x) = self.l.get_mut(n) {
            x["id"] = i["id"].clone();
            if i["status"] == "declined" { x["refus"] = "Accord refusé".into(); }
            else if rate == "rate" && let Some(m) = fiche::bilan::motif_refus(i["aggregated_output"].s()) { x["refus"] = m.into(); }
        }
    }
    /// Un geste que Codex vient d'annoncer, écrit comme il le sera dans son journal.
    fn annonce(&mut self, i: &Value) {
        let t = i["t"].n() as i64;
        match i["type"].s() {
            "commandExecution" => { let c = nue(i["command"].s()); self.fait("terminal", &c, &c, "cours", t); }
            "fileChange" => {
                let l = i["changes"].l();
                let noms = l.iter().map(|c| nom_de(c["path"].s())).collect::<Vec<_>>().join(", ");
                let detail = l.iter().map(|c| format!("{}\n{}", c["path"].s(), c["diff"].s())).collect::<Vec<_>>().join("\n\n");
                self.fait("code", &if noms.is_empty() { "Modifie des fichiers".into() } else { format!("Écrit {noms}") }, &detail, "cours", t);
            }
            "mcpToolCall" => self.fait("outil", &format!("Utilise {}", i["tool"].texte().replace('_', " ")), &serde_json::to_string_pretty(&i["arguments"]).unwrap_or_default(), "cours", t),
            "webSearch" => self.fait("web", "Cherche sur le web", &i["query"].texte(), "cours", t),
            _ => {}
        }
    }
}
/// Ajoute au fil lu les gestes pas encore finis, sauf ceux que le journal a déjà, puis retire les numéros, inutiles à la page.
pub fn completer(fil: &mut Value, gestes: &[Value]) {
    let Some(l) = fil["entrees"].as_array_mut() else { return };
    let mut r = Fil::default();
    for g in gestes { if !l.iter().any(|e| e["id"].vrai() && e["id"] == g["id"]) { r.annonce(g); } }
    l.append(&mut r.l);
    for e in l { if let Some(o) = e.as_object_mut() { o.remove("id"); } }
}
fn relire(b: &[u8], entame: bool, equipe: &str) -> Fil {
    let (evts, mut r): (Vec<Value>, _) = (journal::lignes(b, entame).filter_map(js::json).collect(), Fil::default());
    match equipe {
        "codex" => { let objets = evts.iter().any(|e| matches!(e["payload"]["item"]["type"].s(), "UserMessage" | "AgentMessage")); evts.iter().for_each(|e| r.codex(e, objets)); }
        "antigravity" => evts.iter().flat_map(|e| antigravity::traduire(e, "")).for_each(|e| r.claude(&e, false)),
        _ => evts.iter().for_each(|e| r.claude(e, equipe == "claude-delegue")),
    }
    r
}
fn demande_utile(e: &Value) -> bool {
    e["k"] == "moi" && e["texte"] != "Une image" && !motif!(r"^(?:\s*# AGENTS\.md|\[Request interrupted|<[^>]+>|\/(?:clear|compact|model|effort|fast|config|status|usage|resume|login|cost|context|help|permissions)\b)", "i").test(e["texte"].s())
}
fn precision(l: &[Value], tache: &str) -> String {
    let normaliser = |s: &str| s.split_whitespace().collect::<Vec<_>>().join(" ").to_lowercase().trim_matches(|c: char| !c.is_alphanumeric()).to_owned();
    let depart = normaliser(tache);
    if depart.is_empty() { return String::new(); }
    for e in l.iter().rev().filter(|e| demande_utile(e)) {
        let s = normaliser(e["texte"].s());
        if s.is_empty() || s == depart || motif!(r"^(?:(?:ok(?:ay)?|oui|ouais|yes|yep|bien|super|parfait|merci(?: beaucoup)?|top|ça marche|d['’ ]accord|go|vas[ -]?y|continue|poursuis|c['’ ]est bon|je valide|validé|fais[ -]le|très bien)(?:[\s,.!]+|$))+$").test(&s) { continue; }
        return e["texte"].texte();
    }
    String::new()
}

/// Ta première demande : pourquoi il travaille. Ni une image seule, ni une commande de réglage. Vide si elle est trop loin.
fn tache(f: &Ouvert, taille: u64, equipe: &str) -> String {
    for n in PAS {
        let Ok(b) = f.morceau(0, taille.min(n) as usize) else { break };
        let r = relire(&b, false, equipe);
        if let Some(e) = r.l.iter().find(|e| demande_utile(e)) { return e["texte"].texte(); }
        if taille <= n { break; }
    }
    String::new()
}
/// `{ tache, entrees, avant }` ; avant : la conversation commence plus haut. Les gestes gardent leur numéro, pour `completer`. Rien si le journal n'est pas lisible.
pub fn lire(fichier: &str, equipe: &str) -> Option<Value> {
    let f = journal::ouvrir(fichier).ok()?;
    let (taille, mut r, mut avant) = (f.taille(), Fil::default(), false);
    for n in PAS {
        let de = taille.saturating_sub(n);
        (r, avant) = (relire(&f.morceau(de, (taille - de) as usize).ok()?, de > 0, equipe), de > 0);
        if r.moi || de == 0 { break; }
    }
    let tache = tache(&f, taille, equipe);
    let precision = precision(&r.l, &tache); // avant de couper les gestes et les messages plus anciens
    if r.l.len() > MAX { // ta dernière demande reste, même quand l'agent a fait plus de gestes que ça depuis
        let mut coupes: Vec<Value> = r.l.drain(..r.l.len() - MAX).collect();
        if !r.l.iter().any(|e| e["k"] == "moi") && let Some(n) = coupes.iter().rposition(|e| e["k"] == "moi") { r.l.insert(0, coupes.swap_remove(n)); }
        avant = true;
    }
    Some(json!({ "tache": tache, "precision": precision, "entrees": r.l, "avant": avant }))
}

#[cfg(test)]
mod essais {
    use super::*;
    fn relu(nom: &str, equipe: &str, l: &[Value]) -> Vec<Value> {
        let f = std::env::temp_dir().join(format!("open-space-fil-{nom}-{}.jsonl", std::process::id()));
        std::fs::write(&f, l.iter().map(|e| format!("{e}\n")).collect::<String>()).unwrap();
        let mut r = lire(f.to_str().unwrap(), equipe).unwrap();
        completer(&mut r, &[]);
        std::fs::remove_file(f).unwrap();
        assert_eq!(r["avant"], false);
        r["entrees"].l().to_vec()
    }
    fn resume(l: &[Value]) -> Vec<(&str, &str, &str)> { l.iter().map(|e| (e["k"].s(), e["texte"].s(), e["etat"].s())).collect() }
    #[test]
    fn claude_ses_messages_ses_gestes_et_les_tiens() {
        let l = relu("claude", "claude", &[
            json!({ "type": "user", "message": { "content": "Corrige <system-reminder>x</system-reminder>" } }),
            json!({ "type": "assistant", "message": { "content": [{ "type": "thinking", "thinking": "…" }, { "type": "text", "text": "Je regarde." }, { "type": "tool_use", "id": "a", "name": "Bash", "input": { "command": "npm test" } }] } }),
            json!({ "type": "user", "message": { "content": [{ "type": "tool_result", "tool_use_id": "a", "is_error": true }] } }),
            json!({ "type": "attachment", "attachment": { "type": "queued_command", "commandMode": "prompt", "prompt": "Et la doc" } }),
            json!({ "type": "attachment", "attachment": { "type": "queued_command", "commandMode": "task-notification", "prompt": "non" } }),
            json!({ "type": "assistant", "isSidechain": true, "message": { "content": [{ "type": "text", "text": "sous-agent" }] } }),
            json!({ "type": "assistant", "message": { "model": "<synthetic>", "content": [{ "type": "text", "text": "No response requested." }] } }),
            json!({ "type": "assistant", "message": { "content": [{ "type": "tool_use", "id": "b", "name": "Edit", "input": { "file_path": "C:\\p\\a.js", "old_string": "x", "new_string": "y" } }] } }),
        ]);
        assert_eq!(resume(&l), [("moi", "Corrige", ""), ("dit", "Je regarde.", ""), ("fait", "npm test", "rate"), ("moi", "Et la doc", ""), ("fait", "Écrit a.js", "cours")]);
        assert!(l[4]["detail"].s().contains("- x\n+ y") && l[4].get("id").is_none());
    }
    #[test]
    fn derniere_precision_sans_bruit() {
        let messages = ["Corrige le menu.", "Garde la manette !", "Oui, merci !", " OK 👍", "CORRIGE  le menu", "/compact", "# AGENTS.md instructions", "Une image"];
        let l: Vec<_> = messages.iter().map(|s| json!({"k":"moi","texte":s})).collect();
        assert_eq!(precision(&l, messages[0]), messages[1]);
        assert!(precision(&l[2..], messages[0]).is_empty());
    }
    #[test]
    fn ta_demande_reste_apres_un_long_travail() {
        let f = std::env::temp_dir().join(format!("open-space-fil-long-{}.jsonl", std::process::id()));
        let geste = |n: usize| json!({ "type": "assistant", "message": { "content": [{ "type": "tool_use", "id": n.to_string(), "name": "Bash", "input": { "command": format!("essai {n}") } }] } });
        let l = std::iter::once(json!({ "type": "user", "message": { "content": "Corrige" } })).chain((0..MAX + 50).map(geste));
        std::fs::write(&f, l.map(|e| format!("{e}\n")).collect::<String>()).unwrap();
        let r = lire(f.to_str().unwrap(), "claude").unwrap();
        std::fs::remove_file(f).unwrap();
        let l = r["entrees"].l();
        assert_eq!((l.len(), l[0]["texte"].s(), l[1]["texte"].s(), &r["avant"]), (MAX + 1, "Corrige", "essai 50", &json!(true)));
    }
    #[test]
    fn sa_tache_est_ta_premiere_demande() {
        let f = std::env::temp_dir().join(format!("open-space-fil-tache-{}.jsonl", std::process::id()));
        let moi = |s: &str| json!({ "type": "user", "message": { "content": s } });
        let long = json!({ "type": "assistant", "message": { "content": [{ "type": "text", "text": "x".repeat(PAS[0] as usize) }] } });
        let l = [moi("<command-name>/model</command-name>"), moi("Ajoute un menu"), long, moi("Et la doc")];
        std::fs::write(&f, l.iter().map(|e| format!("{e}\n")).collect::<String>()).unwrap();
        let r = lire(f.to_str().unwrap(), "claude").unwrap();
        std::fs::remove_file(f).unwrap();
        assert_eq!((r["tache"].s(), r["entrees"][0]["texte"].s()), ("Ajoute un menu", "Et la doc"));
    }
    #[test]
    fn refus_du_terminal_sans_exposer_sa_sortie() {
        let l = relu("acces", "codex", &[json!({"type":"event_msg","payload":{"type":"item_completed","item":{
            "type":"CommandExecution","command":"npm test","status":"failed","exit_code":1,
            "aggregated_output":"browserType.launch: spawn EPERM\ninformation privée"
        }}})]);
        assert_eq!(l[0]["refus"], "Accès ou lancement refusé");
        assert!(!l[0].to_string().contains("privée"));
    }
    #[test]
    fn codex_chaque_message_une_seule_fois() {
        let message = |r: &str, s: &str| json!({ "type": "response_item", "payload": { "type": "message", "role": r, "content": [{ "text": s }] } });
        let objet = |i: Value| json!({ "type": "event_msg", "payload": { "type": "item_completed", "item": i } });
        let vieux = [message("user", "# AGENTS.md instructions"), message("user", "Va"), message("assistant", "Fait.")];
        assert_eq!(resume(&relu("vieux", "codex", &vieux)), [("moi", "Va", ""), ("dit", "Fait.", "")]);
        let l = [message("user", "Va"), objet(json!({ "type": "UserMessage", "content": [{ "type": "text", "text": "Va" }] })), message("assistant", "Fait."), objet(json!({ "type": "AgentMessage", "content": [{ "text": "Fait." }] })),
            objet(json!({ "type": "CommandExecution", "command": ["powershell.exe", "-Command", "npm test"], "exit_code": 1, "status": "failed" })),
            objet(json!({ "type": "FileChange", "status": "completed", "changes": { "C:\\p\\a.js": { "type": "update", "unified_diff": "+y" } } }))];
        let l = relu("neuf", "codex", &l);
        assert_eq!(resume(&l), [("moi", "Va", ""), ("dit", "Fait.", ""), ("fait", "npm test", "rate"), ("fait", "Écrit a.js", "")]);
        assert_eq!(l[3]["detail"], "C:\\p\\a.js\n+y");
    }
    #[test]
    fn codex_montre_ses_gestes_des_leur_depart() {
        let gestes = [
            json!({ "type": "commandExecution", "id": "a", "t": 5, "command": "\"C:\\\\WINDOWS\\\\System32\\\\WindowsPowerShell\\\\v1.0\\\\powershell.exe\" -Command 'npm test'" }),
            json!({ "type": "fileChange", "id": "b", "t": 6, "changes": [{ "path": "C:\\p\\a.js", "diff": "+y" }] }),
        ];
        let mut f = json!({ "entrees": [{ "k": "moi", "texte": "Va" }] });
        completer(&mut f, &gestes);
        assert_eq!(resume(f["entrees"].l()), [("moi", "Va", ""), ("fait", "npm test", "cours"), ("fait", "Écrit a.js", "cours")]);
        assert_eq!((&f["entrees"][1]["t"], &f["entrees"][2]["detail"]), (&json!(5), &json!("C:\\p\\a.js\n+y")));
        // déjà dans le journal : une seule fois
        let mut lu = Fil::default();
        lu.codex(&json!({ "payload": { "type": "item_completed", "item": { "type": "CommandExecution", "id": "a", "command": ["powershell.exe", "-Command", "npm test"], "exit_code": 0, "status": "completed" } } }), true);
        let mut f = json!({ "entrees": lu.l });
        completer(&mut f, &gestes);
        assert_eq!(resume(f["entrees"].l()), [("fait", "npm test", ""), ("fait", "Écrit a.js", "cours")]);
        assert!(f["entrees"].l().iter().all(|e| e.get("id").is_none()));
    }
}
