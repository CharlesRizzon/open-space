//! « Répondre » : ta réponse part dans la conversation de l'agent, sans ouvrir son app. S'il veut dépasser ses limites, il demande ton accord sur sa carte.
//! L'agent vit avec Open Space, qui lui transmet tes accords : fermer l'app l'arrête. Codex déjà ouvert ailleurs reçoit la réponse par sa file ; Claude, jamais, car les deux copies divergeraient (le serveur le vérifie).
use crate::depart::{self, Depart, Lien, sans_outils};
use crate::{mesure, verrou};
use serde_json::{Value, json};
use socle::annonces::court;
use socle::js::{self, Lire, debut, longueur, maintenant, milliers, net, nom_de};
use socle::motif;
use std::collections::HashMap;
use std::io::{Read, Write};
use std::path::Path;
use std::process::{Child, Stdio};
use std::sync::atomic::{AtomicI64, AtomicU32, Ordering::SeqCst};
use std::sync::mpsc::{Receiver, RecvTimeoutError, Sender, channel};
use std::sync::{Arc, LazyLock, Mutex};
use std::time::Duration;

const DELAI: Duration = Duration::from_secs(60);
const TITRE: usize = 110;
const DETAIL: usize = 60_000;

struct Accord { cle: i64, t: i64, demande: Demande, rendre: Box<dyn FnOnce(bool) -> Value + Send>, reference: Value }
struct Conversation {
    l: Lien,
    accords: Mutex<Vec<Accord>>,
    vers: Mutex<Option<Sender<Value>>>, // ce qu'on lui dit ; vide quand son entrée est fermée
    enfant: Mutex<Option<Arc<Mutex<Child>>>>,
}
static EN_COURS: LazyLock<Mutex<HashMap<String, Arc<Conversation>>>> = LazyLock::new(Mutex::default); // id -> son agent
static NUMERO: LazyLock<AtomicI64> = LazyLock::new(|| AtomicI64::new(maintenant())); // celui d'un accord : jamais le même, même après un redémarrage

pub fn en_vie(l: &Lien) -> bool { verrou(&EN_COURS).values().any(|c| Arc::ptr_eq(&c.l, l)) }
/// À la fermeture d'Open Space : arrête les agents, et tout ce qu'ils ont lancé. Sans cet appel, Windows n'arrête que les agents.
pub fn fermer() {
    let l: Vec<Lien> = verrou(&EN_COURS).values().map(|c| c.l.clone()).collect();
    for l in l { let pid = verrou(&l).pid; mesure::tuer_arbre(pid); }
}

// ---------- Limites ----------
/// Claude garde le mode de la conversation, « plan » compris. Codex garde son bac à sable. Sans limites dans l'app, ils en retrouvent ici : ce qui dépasse le dossier passe par un accord.
pub fn mode_claude(m: &str) -> &'static str { match m { "acceptEdits" | "bypassPermissions" => "acceptEdits", "auto" => "auto", "plan" => "plan", "dontAsk" => "dontAsk", _ => "manual" } }
pub fn bac_codex(politique: &str) -> &'static str { if motif!(r#""access":"write"|workspace-write|danger-full-access|"type":"disabled""#).test(politique) { "workspace-write" } else { "read-only" } }
#[derive(Clone, Debug, PartialEq)]
pub struct EnTete {
    /// Celui du début, où la conversation est rangée.
    pub cwd: String,
    /// Le dernier choisi.
    pub mode: &'static str,
}
pub fn en_tete_claude(journal: &str) -> EnTete {
    let lire = || {
        let f = std::fs::File::open(journal).ok()?;
        let taille = f.metadata().ok()?.len();
        let d = socle::journal::morceau(&f, 0, taille.min(1 << 20) as usize).ok()?;
        let cwd = match motif!(r#""cwd":("(?:[^"\\]|\\.)*")"#).trouve(&String::from_utf8_lossy(&d)) { Some(m) => js::json(m.t(1).as_bytes())?.s().to_string(), None => String::new() };
        let fin = socle::journal::morceau(&f, taille.saturating_sub(8 << 20), taille.min(8 << 20) as usize).ok()?;
        // la première mention de la dernière ligne qui en a une
        let fin = String::from_utf8_lossy(&fin);
        let mode = fin.rsplit(['\n', '\r', '\u{2028}', '\u{2029}']).filter(|l| l.starts_with('{') && l.contains("\"permissionMode\":\"")).find_map(|l| motif!(r#""permissionMode":"(\w+)""#).trouve(l).map(|m| mode_claude(m.t(1))));
        Some(EnTete { cwd, mode: mode.unwrap_or("manual") })
    };
    lire().unwrap_or(EnTete { cwd: String::new(), mode: "manual" })
}

// ---------- Accords ----------
#[derive(Clone, Debug, PartialEq)]
pub struct Demande {
    /// Ce que montre la carte.
    pub titre: String,
    /// Tout y est, on peut accepter sans ouvrir le détail.
    pub entier: bool,
    pub detail: String,
}
fn coupe(s: String) -> String { let n = longueur(&s); if n > DETAIL { format!("{}\n\n[{} caractères de plus, non montrés]", debut(&s, DETAIL), milliers(n - DETAIL)) } else { s } }
fn joli(v: &Value) -> String { serde_json::to_string_pretty(v).unwrap_or_default() }
fn assembler(l: Vec<String>) -> String { coupe(l.into_iter().filter(|x| !x.is_empty()).collect::<Vec<_>>().join("\n\n")) }
fn ouvrir(titre: &str, detail: String) -> Demande { Demande { titre: court(titre, TITRE), entier: false, detail } }
fn si(oui: bool, texte: impl FnOnce() -> String) -> String { if oui { texte() } else { String::new() } }
fn pour_lancer(commande: &str, nue: &str, complet: bool, notes: Vec<String>) -> Demande {
    let n = net(nue);
    let t = format!("Ton accord pour lancer : {n}");
    Demande { titre: court(&t, TITRE), entier: complet && !n.contains(['\n', '\r']) && longueur(&t) <= TITRE, detail: assembler([vec![commande.to_string()], notes].concat()) }
}
/// Ce que lance vraiment PowerShell, cmd ou Bash. Seulement si c'est toute la commande, et le programme de Windows ou de Program Files : sinon l'agent pourrait cacher devant une autre commande, ou un programme à lui.
fn sans_lanceur(commande: &str) -> Option<String> {
    let m = motif!(r#"^(?:"([^"]+)"|([^\s"']+))\s+(?:-NoProfile\s+)?(?:-Command|-lc|\/c)\s+(["'])([\s\S]*)\3$"#, "i").trouve(net(commande))?;
    let programme = m.g(1).unwrap_or(m.t(2)).replace("\\\\", "\\");
    (motif!(r"^[a-z]:\\(?:Windows|Program Files(?: \(x86\))?)\\(?:[^\\\/]+\\)*(?:powershell|pwsh|cmd|bash)(?:\.exe)?$", "i").test(&programme) && !programme.contains("..")).then(|| m.t(4).into())
}
/// Invisible, ou capable de changer l'ordre des lettres à l'écran : ce qu'on lit ne serait pas ce qui part.
fn cache(c: char, avant: char) -> bool {
    match c {
        '\n' | '\r' | '\t' => false,
        '\u{200c}' | '\u{200d}' => avant.is_ascii(), // ailleurs, ils assemblent des emojis et des lettres
        '\u{ad}' | '\u{61c}' | '\u{115f}' | '\u{1160}' | '\u{180e}' | '\u{200b}' | '\u{200e}' | '\u{200f}' | '\u{2028}'..='\u{202e}' | '\u{2060}'..='\u{206f}' | '\u{3164}' | '\u{feff}' | '\u{ffa0}' | '\u{e0000}'..='\u{e007f}' => true,
        _ => c.is_control(),
    }
}
/// Les caractères cachés s'écrivent en clair, et la demande ne s'accepte plus sans ouvrir le détail.
fn montrer(mut d: Demande) -> Demande {
    for s in [&mut d.titre, &mut d.detail] {
        let mut avant = ' ';
        if !s.chars().any(|c| cache(c, std::mem::replace(&mut avant, c))) { continue; }
        d.entier = false;
        avant = ' ';
        *s = s.chars().fold(String::with_capacity(s.len() + 16), |mut r, c| { if cache(c, std::mem::replace(&mut avant, c)) { r += &format!("⟨U+{:04X}⟩", c as u32); } else { r.push(c); } r });
    }
    d
}
pub fn demande_claude(outil: &str, i: &Value) -> Demande { montrer(lire_claude(outil, i)) }
/// objet : ce que Codex a annoncé juste avant, avec les changements ; `null` sinon.
pub fn demande_codex(methode: &str, p: &Value, objet: &Value) -> Demande { montrer(lire_codex(methode, p, objet)) }
fn lire_claude(outil: &str, i: &Value) -> Demande {
    let f = if i["file_path"].vrai() { &i["file_path"] } else { &i["notebook_path"] }.texte();
    let nom = nom_de(&f);
    match outil {
        "Bash" | "PowerShell" if i["command"].is_string() => {
            let (fond, libre) = (i["run_in_background"].vrai(), i["dangerouslyDisableSandbox"].vrai());
            pour_lancer(i["command"].s(), i["command"].s(), !fond && !libre, vec![si(fond, || "En arrière-plan.".into()), si(libre, || "Sans bac à sable.".into())])
        }
        "ExitPlanMode" => ouvrir("Ton accord pour exécuter son plan", coupe(if i["plan"].vrai() { i["plan"].texte() } else { "Le plan est dans son dernier message.".into() })),
        "Write" if !f.is_empty() => ouvrir(&format!("Ton accord pour écrire {nom}"), coupe(format!("{f}\n\n{}", i["content"].texte()))),
        "Edit" if !f.is_empty() => {
            let lignes = |c: &str, signe: &str| i[c].texte().split('\n').map(|l| format!("{signe} {l}")).collect::<Vec<_>>().join("\n");
            ouvrir(&format!("Ton accord pour modifier {nom}"), coupe(format!("{f}{}\n\n{}\n{}", if i["replace_all"].vrai() { "\nPartout dans le fichier" } else { "" }, lignes("old_string", "-"), lignes("new_string", "+"))))
        }
        _ => ouvrir(&format!("Ton accord pour utiliser {}", outil.strip_prefix("mcp__").unwrap_or(outil).replace("__", " : ")), coupe(if i.is_null() { "{}".into() } else { joli(i) })),
    }
}
fn lire_codex(methode: &str, p: &Value, objet: &Value) -> Demande {
    let (raison, reseau) = (p["reason"].texte(), &p["networkApprovalContext"]);
    if methode == "item/fileChange/requestApproval" {
        let l = objet["changes"].l();
        let titre = if l.is_empty() { "Ton accord pour modifier des fichiers".into() } else { format!("Ton accord pour modifier {}", l.iter().map(|c| nom_de(c["path"].s())).collect::<Vec<_>>().join(", ")) };
        let mut d = vec![raison, si(p["grantRoot"].vrai(), || format!("Tout le dossier : {}", p["grantRoot"].texte()))];
        d.extend(l.iter().map(|c| format!("{}\n{}", c["path"].s(), c["diff"].s())));
        return ouvrir(&titre, assembler(d));
    }
    if methode == "item/permissions/requestApproval" { return ouvrir("Ton accord pour dépasser ses limites", assembler(vec![raison, p.get("permissions").map_or(String::new(), joli)])); }
    if !p["command"].vrai() { return ouvrir(&format!("Ton accord pour se connecter à {}", if reseau["host"].vrai() { reseau["host"].texte() } else { "Internet".into() }), assembler(vec![raison, if reseau.vrai() { joli(reseau) } else { "{}".into() }])); }
    let commande = p["command"].texte();
    let nue = sans_lanceur(&commande).unwrap_or_else(|| commande.clone());
    let droits = si(p["additionalPermissions"].vrai(), || format!("Droits en plus : {}", joli(&p["additionalPermissions"])));
    let complet = droits.is_empty() && !reseau.vrai();
    let notes = vec![si(!raison.is_empty(), || format!("Raison : {raison}")), si(reseau.vrai(), || format!("Réseau : {}", reseau["host"].texte())), droits];
    pour_lancer(&commande, &nue, complet, notes)
}
/// { cle, t, titre, entier, detail si demandé }
pub fn accord_de(id: &str, detail: bool) -> Option<Value> {
    let c = verrou(&EN_COURS).get(id).cloned()?;
    let l = verrou(&c.accords);
    let a = l.first()?;
    let mut v = json!({ "cle": a.cle, "t": a.t, "titre": a.demande.titre, "entier": a.demande.entier });
    if detail { v["detail"] = json!(a.demande.detail); }
    Some(v)
}
/// La clé est celle que tu as vue : une autre demande a pu prendre sa place.
pub fn trancher(id: &str, cle: &Value, oui: bool) -> bool {
    let Some(c) = verrou(&EN_COURS).get(id).cloned() else { return false };
    let a = { let mut l = verrou(&c.accords); if l.first().is_none_or(|a| *cle != a.cle) { return false; } l.remove(0) };
    c.dire((a.rendre)(oui));
    true
}

// ---------- Envoi ----------
/// lien : celui de la conversation ; mode : celui de `en_tete_claude`, ou le bac à sable de Codex ; config : le config.toml de Codex.
#[derive(Clone, Copy, Debug, Default)]
pub struct Envoi<'a> {
    pub id: &'a str,
    pub nom: &'a str,
    pub projet: &'a str,
    pub equipe: &'a str,
    pub dossier: &'a str,
    pub lien: &'a str,
    pub texte: &'a str,
    pub mode: &'a str,
    pub config: &'a str,
}
impl Conversation {
    fn dire(&self, v: Value) { if let Some(s) = &*verrou(&self.vers) { let _ = s.send(v); } }
    fn demander(&self, demande: Demande, reference: Value, rendre: impl FnOnce(bool) -> Value + Send + 'static) { verrou(&self.accords).push(Accord { cle: NUMERO.fetch_add(1, SeqCst) + 1, t: maintenant(), demande, rendre: Box::new(rendre), reference }); }
    fn oublier(&self, reference: &Value) { verrou(&self.accords).retain(|a| a.reference != *reference); }
    fn lue(&self) { verrou(&self.l).texte = None; }
    fn rater(&self, pourquoi: &str) { verrou(&self.l).echec = Some(pas_partie(pourquoi)); }
    /// Claude finit d'abord ce qu'il a laissé tourner ; Codex est arrêté après `force`.
    fn finir(&self, force: Option<Duration>) {
        *verrou(&self.vers) = None;
        if let (Some(d), Some(p)) = (force, verrou(&self.enfant).clone()) { std::thread::spawn(move || { std::thread::sleep(d); let _ = verrou(&p).kill(); }); }
    }
    fn fermee(&self, erreurs: &str) {
        *verrou(&self.vers) = None;
        let id = {
            let mut l = verrou(&self.l);
            if l.etat == "cours" {
                l.etat = "fini".into();
                if l.texte.is_some() && l.echec.is_none() {
                    let x = depart::derniere_ligne(erreurs, |s| motif!(r"error|erreur|limit|login|denied|not found", "i").test(s));
                    l.echec = Some(pas_partie(x.as_deref().unwrap_or("l'agent s'est fermé sans rien dire")));
                }
            }
            l.id.clone()
        };
        verrou(&EN_COURS).remove(&id); // en dernier : tant qu'il y est, personne d'autre ne décide de sa fin
    }
}
fn pas_partie(pourquoi: &str) -> String { format!("Ta réponse n'est pas partie : {}", court(pourquoi, 180)) }
/// `None` si une réponse est déjà en route.
pub fn envoyer(e: &Envoi, exe: &str, donnees: &Path) -> Option<Lien> {
    let ici = donnees.join("departs");
    if exe.is_empty() || std::fs::create_dir_all(&ici).is_err() { return None; }
    let sortie = ici.join(format!("{}.log", uuid::Uuid::new_v4())).to_string_lossy().into();
    let l: Lien = Arc::new(Mutex::new(Depart { id: e.id.into(), t: maintenant(), pid: 0, nom: e.nom.into(), projet: e.projet.into(), equipe: e.equipe.into(), dossier: e.dossier.into(), lien: e.lien.into(), sortie, etat: "cours".into(), connu: true, reponse: true, texte: Some(e.texte.into()), ..Depart::default() }));
    let (vers, a_dire) = channel::<Value>();
    let c = Arc::new(Conversation { l: l.clone(), accords: Mutex::default(), vers: Mutex::new(Some(vers)), enfant: Mutex::default() });
    { let mut m = verrou(&EN_COURS); if m.contains_key(e.id) { return None; } m.insert(e.id.into(), c.clone()); }
    let n = e.id.split_once(':').map_or("", |x| x.1).to_string();
    let args: Vec<String> = if e.equipe == "claude" { ["-p", "--resume", &n, "--input-format", "stream-json", "--output-format", "stream-json", "--verbose", "--permission-mode", e.mode, "--permission-prompts", "host", "--permission-prompt-tool", "stdio", "--disallowedTools", "AskUserQuestion"].map(String::from).into() } // il pose ses questions dans son message, où « Répondre » les attend
        else { std::iter::once("app-server".into()).chain(sans_outils(e.config)).collect() };
    match depart::commande(exe, e.equipe, &args, e.dossier).stdout(Stdio::piped()).stderr(Stdio::piped()).spawn() {
        Ok(p) => { mesure::lier(&p); verrou(&l).pid = p.id(); converser(p, c, a_dire, e, n); }
        Err(x) => c.fermee(&depart::pas_lance(exe, &x)),
    }
    Some(l)
}
fn converser(mut p: Child, c: Arc<Conversation>, a_dire: Receiver<Value>, e: &Envoi, n: String) {
    let (entree, sortie, erreur) = (p.stdin.take(), p.stdout.take(), p.stderr.take());
    let p = Arc::new(Mutex::new(p));
    *verrou(&c.enfant) = Some(p.clone());
    std::thread::spawn(move || { // à part : un agent qui ne lit plus ne bloque personne
        let Some(mut entree) = entree else { return };
        for v in a_dire { if entree.write_all(format!("{v}\n").as_bytes()).is_err() { return; } }
    });
    let erreurs = std::thread::spawn(move || {
        let (mut l, mut b) = (vec![], [0; 4096]);
        if let Some(mut s) = erreur { while let Ok(k @ 1..) = s.read(&mut b) { l.extend_from_slice(&b[..k]); if l.len() > 64_000 { l.drain(..l.len() - 16_000); } } }
        js::fin(&String::from_utf8_lossy(&l), 4000).to_string()
    });
    let mut recu = if e.equipe == "claude" { parler_claude(c.clone(), e.texte) } else { parler_codex(c.clone(), n, e.texte, e.mode) };
    std::thread::spawn(move || {
        if let Some(s) = sortie { depart::lignes(s, &mut recu); }
        drop(recu); // plus personne ne répondra à Codex
        let erreurs = erreurs.join().unwrap_or_default();
        depart::attendre(&p);
        c.fermee(&erreurs);
    });
}

type Recu = Box<dyn FnMut(Value) + Send>;
fn parler_claude(c: Arc<Conversation>, texte: &str) -> Recu {
    c.dire(json!({ "type": "user", "message": { "role": "user", "content": texte } }));
    Box::new(move |m| match m["type"].s() {
        "assistant" => c.lue(),
        "control_request" if m["request"]["subtype"] == "can_use_tool" => {
            let (r, i) = (m["request_id"].clone(), m["request"].get("input").cloned());
            c.demander(demande_claude(m["request"]["tool_name"].s(), &m["request"]["input"]), r.clone(), move |oui| {
                let mut reponse = if oui { json!({ "behavior": "allow" }) } else { json!({ "behavior": "deny", "message": "Refusé par l'utilisateur." }) };
                if let (true, Some(i)) = (oui, i) { reponse["updatedInput"] = i; }
                json!({ "type": "control_response", "response": { "subtype": "success", "request_id": r, "response": reponse } })
            });
        }
        "control_cancel_request" => c.oublier(&m["request_id"]),
        "result" => {
            if m["subtype"] != "success" && verrou(&c.l).texte.is_some() {
                let e = m["errors"].l().iter().map(Lire::texte).collect::<Vec<_>>().join(" ");
                c.rater(&if !e.is_empty() { e } else if m["result"].vrai() { m["result"].texte() } else { m["subtype"].texte() });
            } else { c.lue(); }
            c.finir(None);
        }
        _ => {}
    })
}

const FORCE: Option<Duration> = Some(Duration::from_secs(10));
type Attente = Arc<Mutex<Option<HashMap<i64, Sender<Result<(), String>>>>>>; // `None` quand Codex s'est fermé
/// Abandonne l'attente quand la lecture s'arrête : ce qui attendait une réponse n'en aura plus.
struct Reponses(Attente);
impl Drop for Reponses { fn drop(&mut self) { *verrou(&self.0) = None; } }

/// `Err(None)` : Codex s'est fermé, sa fin dira pourquoi.
fn appeler(c: &Conversation, attente: &Attente, n: &mut i64, methode: &str, params: Value) -> Result<(), Option<String>> {
    *n += 1;
    let (ok, recu) = channel();
    verrou(attente).as_mut().ok_or(None)?.insert(*n, ok);
    c.dire(json!({ "id": *n, "method": methode, "params": params }));
    match recu.recv_timeout(DELAI) {
        Ok(r) => r.map_err(Some),
        Err(RecvTimeoutError::Timeout) => { if let Some(l) = verrou(attente).as_mut() { l.remove(n); } Err(Some("Codex ne répond pas".into())) }
        Err(RecvTimeoutError::Disconnected) => Err(None),
    }
}
fn envoyer_a_codex(c: &Conversation, attente: &Attente, fil: &str, texte: &str, mode: &str) -> Result<(), Option<String>> {
    let (mut n, input) = (0, json!([{ "type": "text", "text": texte, "text_elements": [] }]));
    let mut demander = |methode: &str, params| appeler(c, attente, &mut n, methode, params);
    demander("initialize", json!({ "clientInfo": { "name": "open-space", "title": "Open Space", "version": "1" }, "capabilities": { "experimentalApi": true } }))?;
    c.dire(json!({ "method": "initialized" }));
    if let Err(e) = demander("thread/resume", json!({ "threadId": fil, "sandbox": mode, "approvalPolicy": "on-request", "excludeTurns": true })) {
        if !e.as_deref().is_some_and(|m| motif!(r"active writer", "i").test(m)) { return Err(e); }
        demander("thread/queue/add", json!({ "threadId": fil, "clientUserMessageId": uuid::Uuid::new_v4().to_string(), "input": input }))?; // ouverte ailleurs : elle partira de là-bas
        { let mut l = verrou(&c.l); l.etat = "file".into(); l.texte = None; }
        c.finir(FORCE);
        return Ok(());
    }
    demander("turn/start", json!({ "threadId": fil, "input": input }))?;
    c.lue();
    Ok(())
}
fn parler_codex(c: Arc<Conversation>, fil: String, texte: &str, mode: &str) -> Recu {
    let attente: Attente = Arc::new(Mutex::new(Some(HashMap::new())));
    {
        let (c, attente, fil, texte, mode) = (c.clone(), attente.clone(), fil.clone(), texte.to_string(), mode.to_string());
        std::thread::spawn(move || if let Err(Some(e)) = envoyer_a_codex(&c, &attente, &fil, &texte, &mode) { c.rater(&e); c.finir(FORCE); });
    }
    let (reponses, mut objets, tours) = (Reponses(attente), HashMap::<String, Value>::new(), Arc::new(AtomicU32::new(0)));
    Box::new(move |m| {
        let (methode, p) = (m["method"].s(), &m["params"]);
        if let Some(id) = m.get("id").cloned() {
            let i = id.clone();
            match methode {
                "" => {
                    let a = id.as_i64().and_then(|id| verrou(&reponses.0).as_mut()?.remove(&id));
                    if let Some(a) = a { let _ = a.send(if m["error"].vrai() { Err(m["error"]["message"].texte()) } else { Ok(()) }); }
                }
                "item/commandExecution/requestApproval" | "item/fileChange/requestApproval" => c.demander(demande_codex(methode, p, objets.get(p["itemId"].s()).unwrap_or(&Value::Null)), id, move |oui| json!({ "id": i, "result": { "decision": if oui { "accept" } else { "decline" } } })),
                "item/permissions/requestApproval" => { let droits = p["permissions"].clone(); c.demander(demande_codex(methode, p, &Value::Null), id, move |oui| json!({ "id": i, "result": { "permissions": if oui { droits } else { json!({}) }, "scope": "turn" } })) }
                "mcpServer/elicitation/request" => c.dire(json!({ "id": i, "result": { "action": "decline", "content": null, "_meta": null } })),
                _ => c.dire(json!({ "id": i, "error": { "code": -32601, "message": "Impossible depuis Open Space." } })),
            }
            return;
        }
        if methode == "serverRequest/resolved" { c.oublier(&p["requestId"]); }
        if p["threadId"] != fil.as_str() { return; } // un sous-agent
        match methode {
            "item/started" if p["item"]["type"] == "fileChange" => { objets.insert(p["item"]["id"].s().into(), p["item"].clone()); }
            "turn/started" => { tours.fetch_add(1, SeqCst); }
            "turn/completed" => {
                if p["turn"]["status"] == "failed" { let e = &p["turn"]["error"]["message"]; verrou(&c.l).echec = Some(court(&if e.vrai() { e.texte() } else { "Codex s'est arrêté sur une erreur.".into() }, 220)); }
                let (t, tours, c) = (tours.load(SeqCst), tours.clone(), c.clone());
                std::thread::spawn(move || { std::thread::sleep(Duration::from_millis(1500)); if t == tours.load(SeqCst) { c.finir(FORCE); } }); // un objectif en cours peut relancer un tour aussitôt
            }
            _ => {}
        }
    })
}
