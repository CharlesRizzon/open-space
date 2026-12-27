//! Antigravity, l'app d'agents de Google : ses conversations, lues sur le disque, sans jamais y écrire.
//! Chaque ligne de son journal est traduite dans la forme de ceux de Claude : le suivi, la fiche, les fichiers partagés, les photos et la recherche la lisent alors sans rien savoir d'Antigravity.
use crate::js::{self, Lire};
use crate::motif;
use rusqlite::{Connection, OpenFlags};
use serde_json::{Map, Value, json};
use std::collections::HashSet;
use std::path::{Path, PathBuf};
use std::sync::LazyLock;

/// Un dossier d'essai.
pub static FAUX: LazyLock<bool> = LazyLock::new(|| std::env::var("BUREAU_ANTIGRAVITY").is_ok_and(|v| !v.is_empty()));
pub static RACINE: LazyLock<PathBuf> = LazyLock::new(|| std::env::var("BUREAU_ANTIGRAVITY").ok().filter(|v| !v.is_empty()).map_or_else(|| Path::new(&js::chez_moi()).join(".gemini").join("antigravity"), PathBuf::from));
pub const LIEN: &str = "antigravity://focus"; // il n'existe pas de lien vers une conversation : celui-ci amène l'app devant, sans changer ce qu'elle affiche
fn est_id(s: &str) -> bool { motif!(r"^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$", "i").test(s) }
pub fn journal_de(id: &str) -> String {
    if est_id(id) { RACINE.join("brain").join(id).join(".system_generated").join("logs").join("transcript_full.jsonl").to_string_lossy().into() } else { String::new() }
}
/// Les images et documents qu'il a produits hors du projet.
pub fn fabriques(id: &str) -> PathBuf { RACINE.join("brain").join(id) }
pub fn present() -> bool { RACINE.join("conversation_summaries.db").exists() }

// ---------- Traduire son journal ----------
fn objet(l: Vec<(&str, Value)>) -> Value { Value::Object(l.into_iter().filter(|x| !x.1.is_null()).map(|(k, v)| (k.to_string(), v)).collect()) }
fn outil(nom: &str, a: &Value) -> Option<(String, Value)> { // le nom et les réglages, à la façon de Claude ; rien s'il n'y a rien à montrer
    let v = |c: &str| a[c].clone();
    Some(match nom {
        "run_command" => ("PowerShell".into(), objet(vec![("command", a["CommandLine"].texte().into()), ("description", v("toolSummary")), ("demeure", if a["IsDaemon"] == true { true.into() } else { Value::Null })])),
        "read_file" => ("Read".into(), objet(vec![("file_path", v("Path"))])),
        "edit_file" => ("Edit".into(), objet(vec![("file_path", v("Path")), ("edits", a["Edits"].l().iter().map(|x| json!({ "old_string": x["Target"].texte(), "new_string": x["Replacement"].texte() })).collect())])),
        "write_file" => ("Write".into(), objet(vec![("file_path", v("Path")), ("content", if a["Content"].is_string() { v("Content") } else { Value::Null })])),
        "search_web" => ("WebSearch".into(), objet(vec![("query", v("query"))])),
        "call_mcp_tool" => (format!("mcp__{}__{}", a["ServerName"].texte(), a["ToolName"].texte()), if a["Arguments"].is_object() || a["Arguments"].is_array() { v("Arguments") } else { json!({}) }),
        "update_steps" => ("mcp__ccd_turn__update_plan".into(), json!({ "items": a["steps"].l().iter().map(|x| objet(vec![("content", x["title"].clone()), ("status", match x["status"].s() { "done" | "completed" => "completed", "in_progress" => "in_progress", _ => "pending" }.into())])).collect::<Vec<_>>() })),
        "update_focus" | "manage_task" => return None,
        n if n.contains("subagent") => ("Agent".into(), objet(vec![("description", v("toolSummary"))])),
        n if ["grep", "find", "list", "search"].iter().any(|p| n.starts_with(p)) => ("Grep".into(), a.clone()),
        n => (n.into(), a.clone()),
    })
}
fn demande(t: &str) -> String { // sans les consignes que l'app ajoute
    let m = motif!(r"<USER_REQUEST>\n?([\s\S]*?)\n?<\/USER_REQUEST>").trouve(t);
    js::net(&motif!(r"<voice_instructions>[\s\S]*?<\/voice_instructions>").remplace(m.map_or(t, |m| m.t(1)), |_| String::new())).into()
}
/// Une ligne de son journal -> une ou deux lignes de Claude.
pub fn traduire(e: &Value, cwd: &str) -> Vec<Value> {
    let base = |plus: Value| { let mut m = Map::new(); if !e["created_at"].is_null() { m.insert("timestamp".into(), e["created_at"].clone()); } m.insert("cwd".into(), cwd.into()); if let Value::Object(p) = plus { m.extend(p); } Value::Object(m) };
    let resultat = |id: &str, x: Value, plus: Value| {
        let mut r = base(json!({ "type": "user" }));
        if let (Value::Object(r), Value::Object(p)) = (&mut r, plus) { r.extend(p); }
        let mut c = json!({ "type": "tool_result", "tool_use_id": id });
        if let (Value::Object(c), Value::Object(x)) = (&mut c, x) { c.extend(x); }
        r["message"] = json!({ "role": "user", "content": [c] });
        r
    };
    match e["type"].s() {
        "USER_INPUT" => vec![base(json!({ "type": "user", "message": { "role": "user", "content": demande(&e["content"].texte()) } }))],
        "PLANNER_RESPONSE" => {
            let (appels, pas) = (e["tool_calls"].l(), e["step_index"].n());
            let mut content = vec![];
            if e["thinking"].vrai() && !e["content"].vrai() && appels.is_empty() { content.push(json!({ "type": "thinking" })); }
            if e["content"].vrai() { content.push(json!({ "type": "text", "text": e["content"].texte() })); }
            for (i, a) in appels.iter().enumerate() { // le résultat de son énième outil est le énième pas suivant
                if let Some((nom, input)) = outil(a["name"].s(), &a["args"]) { content.push(json!({ "type": "tool_use", "id": (pas + 1 + i as i64).to_string(), "name": nom, "input": input })); }
            }
            let usage = objet(vec![("input_tokens", e["input_tokens"].clone()), ("cache_read_input_tokens", e["cache_read_tokens"].clone()), ("output_tokens", e["output_tokens"].clone())]);
            let mut r = vec![base(json!({ "type": "assistant", "message": { "role": "assistant", "model": e["model"].texte(), "stop_reason": if appels.is_empty() { "end_turn" } else { "tool_use" }, "usage": usage, "content": content } }))];
            for a in appels { if a["name"] == "manage_task" && a["args"]["Action"] == "kill" { r.push(resultat("arret", json!({ "content": "" }), json!({ "isMeta": true, "toolUseResult": { "task_type": "commande", "task_id": a["args"]["TaskId"] } }))); } } // il n'attend plus cette commande
            r
        }
        "GENERIC" => {
            let s = motif!(r"^Created At: .*\n(?:Completed At: .*\n)?").remplace_un(&e["content"].texte(), |_| String::new());
            let fond = (e["status"] == "RUNNING").then(|| motif!(r"task id: (\S+)").trouve(&s).map(|m| m.t(1).to_string())).flatten();
            let rate = e["exit_code"].n() > 0;
            let mut x = Map::new();
            if rate || e["status"] == "ERROR" { x.insert("is_error".into(), true.into()); }
            x.insert("content".into(), if rate { format!("Exit code {}\n{s}", e["exit_code"].n()) } else { s.clone() }.into());
            let rendu = if let Some(f) = fond { json!({ "backgroundTaskId": f }) } else if motif!(r"^Created file\b").test(&s) { json!({ "type": "create" }) } else { json!({}) };
            vec![resultat(&e["step_index"].texte(), Value::Object(x), json!({ "toolUseResult": rendu }))]
        }
        "SYSTEM_MESSAGE" => { // une commande laissée en arrière-plan a fini
            let s = e["content"].texte();
            let Some(m) = motif!(r#"Task id "([^"]+?task-(\d+))" (\w+)"#).trouve(&s) else { return vec![base(json!({ "type": "system" }))] };
            let code = motif!(r"Command exited with code (\d+)").trouve(&s).map_or(String::new(), |c| format!("(exit code {})", c.t(1)));
            vec![base(json!({ "type": "user", "origin": { "kind": "task-notification" }, "message": { "role": "user", "content": format!("<task-notification><task-id>{}</task-id><tool-use-id>{}</tool-use-id><status>{}</status>{code}</task-notification>", m.t(1), m.t(2), if m.t(3) == "finished" { "completed" } else { "killed" }) } }))]
        }
        _ => vec![base(json!({ "type": "system" }))], // un nouvel essai après une panne du serveur, par exemple
    }
}

// ---------- Ses conversations ----------
fn local(u: &str) -> String { // file:///c:/x -> c:\x
    let Some(r) = u.strip_prefix("file://") else { return String::new() };
    let Some(c) = js::decoder_uri(r.split(['?', '#']).next().unwrap_or("")) else { return String::new() };
    let c = c.replace('/', "\\");
    match c.strip_prefix('\\') { Some(p) if p.len() >= 2 && p.as_bytes()[1] == b':' && p.as_bytes()[0].is_ascii_alphabetic() => p.into(), Some(_) => String::new(), None if c.is_empty() => c, None => format!("\\\\{c}") }
}
fn dossier(l: &[Value]) -> String { // sans projet, il travaille dans son propre dossier
    let d = l.iter().map(|u| local(u.s())).find(|d| !d.is_empty()).unwrap_or_default();
    if motif!(r"[\\/]\.gemini[\\/]", "i").test(&d) { String::new() } else { d }
}
fn lire<T>(fichier: &Path, f: impl FnOnce(&Connection) -> rusqlite::Result<T>) -> rusqlite::Result<T> { // refermée aussitôt : rien ne gêne Antigravity
    let b = Connection::open_with_flags(fichier, OpenFlags::SQLITE_OPEN_READ_ONLY)?;
    b.busy_timeout(std::time::Duration::ZERO)?;
    f(&b)
}
#[derive(Clone, Debug, Default)]
pub struct Conversation {
    pub id: String,
    pub nom: String,
    pub cwd: String,
    pub maj: i64,
    pub pose: bool, // l'app la dit au repos
    pub fond: bool, // un travail tourne derrière
    pub chef: String,
    pub journal: String,
}
pub fn conversations() -> rusqlite::Result<Vec<Conversation>> {
    if !present() { return Ok(vec![]); }
    let texte = |l: &rusqlite::Row, c: &str| l.get::<_, Option<String>>(c).ok().flatten().unwrap_or_default();
    let nombre = |l: &rusqlite::Row, c: &str| l.get::<_, Option<i64>>(c).ok().flatten().unwrap_or(0) != 0;
    let mut l: Vec<Conversation> = lire(&RACINE.join("conversation_summaries.db"), |b| b.prepare("SELECT conversation_id, title, preview, workspace_uris, status, not_fully_idle, killed, parent_conversation_id, last_modified_time FROM conversation_summaries")?.query_map([], |l| {
        let (id, titre, killed) = (texte(l, "conversation_id"), texte(l, "title"), nombre(l, "killed"));
        let u: Value = serde_json::from_str(&texte(l, "workspace_uris")).unwrap_or_default();
        Ok(Conversation { nom: if titre.is_empty() { texte(l, "preview") } else { titre }, cwd: dossier(u.l()), maj: js::date(&texte(l, "last_modified_time").replacen(' ', "T", 1)), pose: killed || !motif!("RUNNING|BUSY|CANCELING").test(&texte(l, "status")), fond: nombre(l, "not_fully_idle") && !killed, chef: texte(l, "parent_conversation_id"), journal: journal_de(&id), id })
    })?.collect())?;
    l.retain(|c| est_id(&c.id));
    let vus: HashSet<String> = l.iter().map(|c| c.id.clone()).collect();
    for n in std::fs::read_dir(RACINE.join("conversations")).into_iter().flatten().flatten() { // toute neuve : pas encore dans le sommaire
        let n = n.file_name().to_string_lossy().into_owned();
        let Some(id) = n.strip_suffix(".db").filter(|id| est_id(id) && !vus.contains(*id)) else { continue };
        let journal = journal_de(id);
        let Ok(m) = std::fs::metadata(&journal) else { continue }; // pas encore écrite
        let Ok(d) = lire(&RACINE.join("conversations").join(&n), |b| match b.query_row("SELECT data FROM trajectory_metadata_blob", [], |l| l.get::<_, Option<Vec<u8>>>(0)) { Err(rusqlite::Error::QueryReturnedNoRows) => Ok(None), r => r }) else { continue };
        let s: String = d.unwrap_or_default().iter().map(|b| *b as char).collect();
        let u = motif!(r"file:\/\/\/[\w%:/.-]+").trouve(&s).map(|m| Value::from(m.tout()));
        l.push(Conversation { id: id.into(), cwd: dossier(u.as_slice()), maj: js::modifie(&m) as i64, journal, ..Default::default() });
    }
    Ok(l)
}
/// Ce que le journal ne dit pas : il attend un accord ou une réponse, ou une panne l'a arrêté.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Pas { pub attend: bool, pub erreur: String }
const ATTEND: i64 = 9; // l'état d'un pas, dans sa base
const ERREUR: i64 = 17; // la sorte d'un pas
pub fn dernier_pas(id: &str) -> Pas {
    lire(&RACINE.join("conversations").join(format!("{id}.db")), |b| {
        let l: Vec<(i64, i64, Option<Vec<u8>>)> = b.prepare("SELECT step_type, status, CASE WHEN step_type = ? THEN step_payload END AS texte FROM steps ORDER BY idx DESC LIMIT 12")?.query_map([ERREUR], |l| Ok((l.get::<_, Option<i64>>(0)?.unwrap_or(0), l.get::<_, Option<i64>>(1)?.unwrap_or(0), l.get(2)?)))?.collect::<Result<_, _>>()?;
        Ok(Pas { attend: l.iter().any(|p| p.1 == ATTEND), erreur: l.first().filter(|p| p.0 == ERREUR).map_or(String::new(), |p| message(p.2.as_deref().unwrap_or(&[]))) })
    }).unwrap_or_default()
}
fn phrases(b: &[u8], r: &mut Vec<String>) { // les textes d'un message protobuf, dans l'ordre
    fn nombre(b: &[u8], i: &mut usize) -> u64 {
        let (mut n, mut d) = (0u64, 0);
        while let Some(o) = b.get(*i) { *i += 1; if d < 64 { n |= ((o & 127) as u64) << d; } d += 7; if *o < 128 { break; } }
        n
    }
    let mut i = 0;
    while i < b.len() {
        match nombre(b, &mut i) & 7 {
            0 => { nombre(b, &mut i); }
            1 => i += 8,
            5 => i += 4,
            2 => {
                let n = nombre(b, &mut i);
                let Some(x) = usize::try_from(n).ok().and_then(|n| i.checked_add(n)).and_then(|f| b.get(i..f)) else { return };
                i += x.len();
                match std::str::from_utf8(x) {
                    Ok(t) if js::longueur(t) >= 20 && t.contains(' ') && !t.chars().any(|c| matches!(c, '\0'..='\x08' | '\x0e'..='\x1f' | '\u{fffd}')) => r.push(t.into()),
                    _ => phrases(x, r),
                }
            }
            _ => return,
        }
    }
}
fn message(b: &[u8]) -> String { // la panne, en clair ; si la première phrase ne dit rien, la suivante donne la raison
    let mut l = vec![];
    phrases(b, &mut l);
    let un = l.first().filter(|un| !(motif!("terminated due to error", "i").test(un) && l.len() > 1)).or(l.get(1)).map_or("Antigravity a rencontré une erreur.", |s| s);
    motif!(r"^[A-Z_]+ \(code \d+\): ").remplace_un(un.split('\n').next().unwrap_or(""), |_| String::new())
}

// ---------- Ses projets ----------
pub struct Projet { pub id: String, pub dossier: String }
/// Une conversation neuve s'ouvre dans un projet par son numéro.
pub fn projets() -> Vec<Projet> {
    let d = RACINE.join("..").join("config").join("projects");
    std::fs::read_dir(d).into_iter().flatten().flatten().filter(|n| n.file_name().to_string_lossy().ends_with(".json")).filter_map(|n| js::json(&std::fs::read(n.path()).ok()?)).filter(|j| est_id(j["id"].s())).flat_map(|j| {
        j["projectResources"]["resources"].l().iter().map(|r| local(r.as_object().into_iter().flat_map(|o| o.values()).map(|x| x["folderUri"].s()).find(|u| !u.is_empty()).unwrap_or(""))).filter(|d| !d.is_empty()).map(|dossier| Projet { id: j["id"].s().into(), dossier }).collect::<Vec<_>>()
    }).collect()
}
