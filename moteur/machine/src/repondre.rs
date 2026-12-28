//! « Lancer » et « Répondre » : ta demande part à l'agent sans ouvrir son app, et tu peux lui écrire pendant qu'il travaille. Il garde le mode choisi dans son app : en automatique, il ne te demande rien.
//! L'agent vit avec Open Space, qui lui transmet tes accords : fermer l'app l'arrête. Codex déjà ouvert ailleurs reçoit la réponse par sa file. Une conversation que l'app de Claude tient déjà continue ici à part, sous un autre numéro : à deux dans la même, ils la couperaient.
use crate::depart::{self, Depart, Lien, sans_outils};
use crate::modeles::Choix;
use crate::{mesure, verrou};
use serde_json::{Value, json};
use socle::annonces::court;
use socle::js::{self, Lire, debut, longueur, maintenant, milliers, net, nom_de};
use socle::motif;
use socle::questions::{self, questions};
use std::collections::HashMap;
use std::io::{Read, Write};
use std::path::Path;
use std::process::{Child, Stdio};
use std::sync::atomic::{AtomicBool, AtomicI64, AtomicU32, Ordering::SeqCst};
use std::sync::mpsc::{Receiver, RecvTimeoutError, Sender, channel};
use std::sync::{Arc, LazyLock, Mutex, OnceLock};
use std::time::Duration;

const DELAI: Duration = Duration::from_secs(60);
const TITRE: usize = 110;
const DETAIL: usize = 60_000;

struct Accord { cle: i64, t: i64, demande: Demande, rendre: Rendre, reference: Value }
/// Ce qu'on lui répond : oui ou non, ou tes choix, question par question.
enum Rendre { Accord(Box<dyn FnOnce(bool) -> Value + Send>), Choix(Vec<Value>, Box<dyn FnOnce(Vec<Vec<String>>) -> Value + Send>) }
struct Conversation {
    mode: String,
    l: Lien,
    accords: Mutex<Vec<Accord>>,
    vers: Mutex<Option<Sender<Value>>>, // ce qu'on lui dit ; vide quand son entrée est fermée
    enfant: Mutex<Option<Arc<Mutex<Child>>>>,
    flux: Mutex<String>, // le message qu'il est en train d'écrire, avant qu'il soit dans son journal
    gestes: Mutex<Vec<Value>>, // ce que Codex a commencé : son journal ne l'écrit qu'une fois fini
    plan: Mutex<Option<Value>>, // les étapes que Codex annonce : son journal n'en garde que le script
    codex: OnceLock<Arc<Codex>>,
    ajoute: AtomicBool, // un message est parti depuis sa dernière fin de tour
    pas: AtomicU32,     // ce que Claude a dit, et ce qu'on lui a écrit
}
static EN_COURS: LazyLock<Mutex<HashMap<String, Arc<Conversation>>>> = LazyLock::new(Mutex::default); // id -> son agent
static RENOMMES: LazyLock<Mutex<HashMap<String, String>>> = LazyLock::new(Mutex::default); // Codex choisit son numéro : celui du départ -> le vrai
static NUMERO: LazyLock<AtomicI64> = LazyLock::new(|| AtomicI64::new(maintenant())); // celui d'un accord : jamais le même, même après un redémarrage

pub fn en_vie(l: &Lien) -> bool { verrou(&EN_COURS).values().any(|c| Arc::ptr_eq(&c.l, l)) }
/// Combien travaillent en ce moment : fermer Open Space les arrêterait.
pub fn combien() -> usize { verrou(&EN_COURS).len() }
pub fn vrai_id(id: &str) -> String { verrou(&RENOMMES).get(id).cloned().unwrap_or_else(|| id.into()) }
/// Ce qu'il est en train d'écrire, peut-être rien ; `None` s'il ne travaille pas ici.
pub fn flux(id: &str) -> Option<String> { let c = verrou(&EN_COURS).get(id).cloned()?; let s = verrou(&c.flux).clone(); Some(s) }
/// Mode transmis au processus, y compris lors de la reprise d'un fil plus restrictif.
pub fn mode(id: &str) -> Option<String> { verrou(&EN_COURS).get(id).map(|c| c.mode.clone()) }
/// Les gestes que Codex n'a pas finis, comme il les annonce, avec leur heure `t`.
pub fn gestes(id: &str) -> Vec<Value> { let c = verrou(&EN_COURS).get(id).cloned(); c.map_or_else(Vec::new, |c| verrou(&c.gestes).clone()) }
/// Les étapes de Codex dans son tour en cours, s'il en a annoncé.
pub fn plan(id: &str) -> Option<Value> { let c = verrou(&EN_COURS).get(id).cloned()?; let l = verrou(&c.plan).clone(); l }
/// À la fermeture d'Open Space : arrête les agents, et tout ce qu'ils ont lancé. Sans cet appel, Windows n'arrête que les agents.
pub fn fermer() {
    let l: Vec<Lien> = verrou(&EN_COURS).values().map(|c| c.l.clone()).collect();
    for l in l { let pid = verrou(&l).pid; mesure::tuer_arbre(pid); }
}

// ---------- Limites ----------
/// Une conversation garde son mode, « plan » compris ; une nouvelle prend celui choisi dans l'app. Un mode inconnu demande.
pub fn mode_claude(m: &str) -> &'static str { match m { "acceptEdits" => "acceptEdits", "bypassPermissions" => "bypassPermissions", "auto" => "auto", "plan" => "plan", "dontAsk" => "dontAsk", _ => "manual" } }
pub fn bac_codex(politique: &str) -> &'static str { if motif!(r#"danger-full-access|"type":"disabled""#).test(politique) { "danger-full-access" } else if motif!(r#""access":"write"|workspace-write"#).test(politique) { "workspace-write" } else { "read-only" } }
/// Son settings.json. Sans choix, il modifie le dossier et demande le reste.
pub fn reglage_claude(reglages: &Value) -> &'static str { match reglages["permissions"]["defaultMode"].s() { "" => "acceptEdits", m => mode_claude(m) } }
/// Les modes de Codex, ici : « read-only », « workspace-write », « auto » (le même, où son relecteur donne les accords) et « danger-full-access ».
/// choix : celui de son app ; sans app, ou « custom », c'est son config.toml qui décide.
pub fn reglage_codex(choix: Option<&str>, config: &str) -> &'static str {
    match choix {
        Some("read-only") => "read-only",
        Some("guardian-approvals") => "auto",
        Some("full-access") => "danger-full-access",
        None | Some("custom") => {
            let c: toml::Table = config.trim_start_matches('\u{feff}').parse().unwrap_or_default();
            let de = |k: &str| c.get(k).and_then(|v| v.as_str()).unwrap_or("");
            match (de("sandbox_mode"), de("approval_policy"), de("approvals_reviewer")) {
                ("read-only", ..) => "read-only",
                ("danger-full-access", "never", _) => "danger-full-access",
                (_, _, "auto_review" | "guardian_subagent") => "auto",
                _ => "workspace-write",
            }
        }
        _ => "workspace-write",
    }
}
/// Une réponse garde le bac à sable de la conversation. En automatique dans l'app, le relecteur donne aussi ses accords ici.
pub fn reprise_codex(politique: &str, reglage: &str) -> &'static str { match bac_codex(politique) { "workspace-write" if matches!(reglage, "auto" | "danger-full-access") => "auto", b => b } }
fn droits_codex(mode: &str) -> Value {
    let (bac, accords, qui) = match mode { "auto" => ("workspace-write", "on-request", "auto_review"), "danger-full-access" => (mode, "never", "user"), _ => (mode, "on-request", "user") };
    json!({ "sandbox": bac, "approvalPolicy": accords, "approvalsReviewer": qui })
}
#[derive(Clone, Debug, PartialEq)]
pub struct EnTete {
    /// Celui du début, où la conversation est rangée.
    pub cwd: String,
    /// Le dernier choisi.
    pub mode: &'static str,
    /// Donné par Open Space, et non choisi dans l'app.
    pub ici: bool,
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
        let mode = fin.rsplit(['\n', '\r', '\u{2028}', '\u{2029}']).filter(|l| l.starts_with('{') && l.contains("\"permissionMode\":\"")).find_map(|l| motif!(r#""permissionMode":"(\w+)""#).trouve(l).map(|m| (mode_claude(m.t(1)), l.contains("\"entrypoint\":\"sdk-cli\""))));
        let (mode, ici) = mode.unwrap_or(("manual", false));
        Some(EnTete { cwd, mode, ici })
    };
    lire().unwrap_or(EnTete { cwd: String::new(), mode: "manual", ici: false })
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
/// La commande sans le programme qui la lance, quand on peut l'enlever sans rien cacher.
pub fn nue(commande: &str) -> String { sans_lanceur(commande).unwrap_or_else(|| commande.into()) }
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
    let nue = nue(&commande);
    let droits = si(p["additionalPermissions"].vrai(), || format!("Droits en plus : {}", joli(&p["additionalPermissions"])));
    let complet = droits.is_empty() && !reseau.vrai();
    let notes = vec![si(!raison.is_empty(), || format!("Raison : {raison}")), si(reseau.vrai(), || format!("Réseau : {}", reseau["host"].texte())), droits];
    pour_lancer(&commande, &nue, complet, notes)
}
/// { cle, t, titre, entier, questions s'il fait choisir, detail si demandé }
pub fn accord_de(id: &str, detail: bool) -> Option<Value> {
    let c = verrou(&EN_COURS).get(id).cloned()?;
    let l = verrou(&c.accords);
    let a = l.first()?;
    let mut v = json!({ "cle": a.cle, "t": a.t, "titre": a.demande.titre, "entier": a.demande.entier });
    if let Rendre::Choix(l, _) = &a.rendre { v["questions"] = json!(l); }
    if detail { v["detail"] = json!(a.demande.detail); }
    Some(v)
}
/// La clé est celle que tu as vue : une autre demande a pu prendre sa place.
pub fn trancher(id: &str, cle: &Value, oui: bool) -> bool {
    let Some(c) = verrou(&EN_COURS).get(id).cloned() else { return false };
    let a = { let mut l = verrou(&c.accords); if l.first().is_none_or(|a| *cle != a.cle || !matches!(a.rendre, Rendre::Accord(_))) { return false; } l.remove(0) };
    if let Rendre::Accord(rendre) = a.rendre { c.dire(rendre(oui)); }
    true
}
/// Tes réponses à ses cartes de choix : `[{ choix, texte }]`, une par question.
pub fn choisir(id: &str, cle: &Value, reponses: &Value) -> bool {
    let Some(c) = verrou(&EN_COURS).get(id).cloned() else { return false };
    let (a, r) = {
        let mut l = verrou(&c.accords);
        let Some(Accord { rendre: Rendre::Choix(q, _), .. }) = l.first().filter(|a| *cle == a.cle) else { return false };
        let Some(r) = questions::reponses(q, reponses) else { return false };
        (l.remove(0), r)
    };
    if let Rendre::Choix(_, rendre) = a.rendre { c.dire(rendre(r)); }
    true
}

// ---------- Envoi ----------
/// neuf : une conversation qui commence, au lieu d'une réponse. de : celle de Claude à continuer à part, sous le numéro `id` ; vide sinon. lien : celui de la conversation ; mode : celui de Claude, ou de Codex (`reglage_codex`) ; config : le config.toml de Codex.
#[derive(Clone, Copy, Debug, Default)]
pub struct Envoi<'a> {
    pub neuf: bool,
    pub de: &'a str,
    pub id: &'a str,
    pub nom: &'a str,
    pub projet: &'a str,
    pub equipe: &'a str,
    pub dossier: &'a str,
    pub lien: &'a str,
    pub texte: &'a str,
    pub mode: &'a str,
    /// Vides : ceux de son app, ou de la conversation.
    pub modele: &'a str,
    pub effort: &'a str,
    pub config: &'a str,
}
impl Conversation {
    fn dire(&self, v: Value) { if let Some(s) = &*verrou(&self.vers) { let _ = s.send(v); } }
    fn garder(&self, demande: Demande, reference: Value, rendre: Rendre) { verrou(&self.accords).push(Accord { cle: NUMERO.fetch_add(1, SeqCst) + 1, t: maintenant(), demande, rendre, reference }); }
    fn demander(&self, demande: Demande, reference: Value, rendre: impl FnOnce(bool) -> Value + Send + 'static) { self.garder(demande, reference, Rendre::Accord(Box::new(rendre))); }
    fn faire_choisir(&self, l: Vec<Value>, reference: Value, rendre: impl FnOnce(Vec<Vec<String>>) -> Value + Send + 'static) { self.garder(montrer(ouvrir(&questions::resume(&l, TITRE), String::new())), reference, Rendre::Choix(l, Box::new(rendre))); }
    fn oublier(&self, reference: &Value) { verrou(&self.accords).retain(|a| a.reference != *reference); }
    fn lue(&self) { verrou(&self.l).texte = None; }
    fn rater(&self, pourquoi: &str) { let mut l = verrou(&self.l); l.echec = Some(pas_partie(l.reponse, pourquoi)); }
    fn ecrit(&self, morceau: &str) { verrou(&self.flux).push_str(morceau); }
    fn efface(&self) { verrou(&self.flux).clear(); }
    /// Jamais deux verrous à la fois : le relevé tient celui de l'agent quand il demande ses accords.
    fn nommer(self: &Arc<Self>, id: String) {
        verrou(&EN_COURS).insert(id.clone(), self.clone());
        let ancien = { let mut l = verrou(&self.l); l.connu = true; std::mem::replace(&mut l.id, id.clone()) };
        verrou(&RENOMMES).insert(ancien.clone(), id);
        verrou(&EN_COURS).remove(&ancien);
    }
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
                    l.echec = Some(pas_partie(l.reponse, x.as_deref().unwrap_or("l'agent s'est fermé sans rien dire")));
                }
            }
            l.id.clone()
        };
        verrou(&EN_COURS).remove(&id); // en dernier : tant qu'il y est, personne d'autre ne décide de sa fin
    }
}
fn pas_partie(reponse: bool, pourquoi: &str) -> String { format!("{} : {}", if reponse { "Ta réponse n'est pas partie" } else { "L'agent n'a pas démarré" }, court(pourquoi, 180)) }
/// Avoir l'outil ne suffit pas : sans cette consigne, ni l'un ni l'autre ne tient sa liste.
fn consigne_etapes(outil: &str) -> String { format!("Open Space montre à l'utilisateur ta liste d'étapes. Dès qu'une demande compte au moins trois étapes, tiens-la avec {outil} : écris toutes les étapes avant de commencer, avec des titres courts dans la langue de l'utilisateur, garde une seule étape en cours, et mets la liste à jour dès qu'une étape est finie. Pour une demande plus simple, n'en fais pas.") }
/// Codex aime calculer sa liste dans un script gardé de côté : son journal ne dirait plus où il en est.
const EN_CLAIR: &str = "À chaque appel, écris la liste complète en toutes lettres : tools.update_plan({plan:[{step:\"…\",status:\"completed\"},…]}). Jamais de store, load, map ni eval pour cette liste : Open Space la lit dans le script.";
/// Ce que son mode ne permet pas passe par un accord, et ses questions à choix aussi.
pub fn arguments(e: &Envoi, n: &str) -> Vec<String> {
    if e.equipe != "claude" { return ["app-server", "-c", "tools.update_plan.enabled=true"].map(String::from).into_iter().chain(sans_outils(e.config, !matches!(e.mode, "auto" | "danger-full-access"))).collect(); }
    let mut r = vec!["-p".to_string(), if e.neuf || !e.de.is_empty() { "--session-id" } else { "--resume" }.into(), n.into()];
    if let Some((_, de)) = e.de.split_once(':') { r.extend(["--resume", de, "--fork-session"].map(String::from)); }
    if e.neuf || !e.de.is_empty() { r.push(format!("--name={}", e.nom)); }
    r.extend(["--input-format", "stream-json", "--output-format", "stream-json", "--include-partial-messages", "--verbose", "--permission-mode", e.mode, "--permission-prompts", "host", "--permission-prompt-tool", "stdio"].map(String::from));
    r.push("--allowedTools=TaskCreate,TaskUpdate,TaskList,TaskGet".into()); // sa liste d'étapes : sans son app, il n'en a pas si on ne la demande pas
    r.push(format!("--append-system-prompt={}", consigne_etapes("TaskCreate et TaskUpdate")));
    for (o, v) in [("--model", e.modele), ("--effort", e.effort)] { if !v.is_empty() { r.extend([o.into(), v.into()]); } }
    r
}
pub fn id_neuf(equipe: &str) -> String { format!("{equipe}:{}", uuid::Uuid::new_v4()) }
/// Peut-on lui écrire ? Pas avant qu'il ait lu le premier message, ni quand il se ferme.
fn a_l_ecoute(id: &str) -> Option<Arc<Conversation>> { let c = verrou(&EN_COURS).get(id).cloned()?; let ok = verrou(&c.l).texte.is_none() && verrou(&c.vers).is_some(); ok.then_some(c) }
pub fn ecoute(id: &str) -> bool { a_l_ecoute(id).is_some() }
/// Un message pour un agent qui travaille ici : il le lit entre deux gestes. Faux s'il vient de finir.
pub fn ecrire(id: &str, texte: &str) -> bool {
    let Some(c) = a_l_ecoute(id) else { return false };
    c.ajoute.store(true, SeqCst);
    c.pas.fetch_add(1, SeqCst);
    if let Some(x) = c.codex.get().cloned() { return x.ajouter(c, texte); }
    let vers = verrou(&c.vers);
    vers.as_ref().is_some_and(|v| v.send(message_claude(texte)).is_ok())
}
/// `None` si une réponse est déjà en route.
pub fn envoyer(e: &Envoi, exe: &str, donnees: &Path) -> Option<Lien> {
    let ici = donnees.join("departs");
    if exe.is_empty() || std::fs::create_dir_all(&ici).is_err() { return None; }
    let sortie = ici.join(format!("{}.log", uuid::Uuid::new_v4())).to_string_lossy().into();
    let l: Lien = Arc::new(Mutex::new(Depart { id: e.id.into(), t: maintenant(), pid: 0, nom: e.nom.into(), projet: e.projet.into(), equipe: e.equipe.into(), dossier: e.dossier.into(), lien: e.lien.into(), sortie, etat: "cours".into(), connu: !e.neuf || e.equipe == "claude", reponse: !e.neuf, de: e.de.into(), direct: e.neuf, texte: Some(e.texte.into()), ..Depart::default() }));
    let (vers, a_dire) = channel::<Value>();
    let c = Arc::new(Conversation { mode: e.mode.into(), l: l.clone(), accords: Mutex::default(), vers: Mutex::new(Some(vers)), enfant: Mutex::default(), flux: Mutex::default(), gestes: Mutex::default(), plan: Mutex::default(), codex: OnceLock::new(), ajoute: AtomicBool::new(false), pas: AtomicU32::new(0) });
    { let mut m = verrou(&EN_COURS); if m.contains_key(e.id) { return None; } m.insert(e.id.into(), c.clone()); }
    let n = e.id.split_once(':').map_or("", |x| x.1).to_string();
    let args = arguments(e, &n);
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
    let mut recu = if e.equipe == "claude" { parler_claude(c.clone(), e.texte) } else { parler_codex(c.clone(), n, e) };
    std::thread::spawn(move || {
        if let Some(s) = sortie { depart::lignes(s, &mut recu); }
        drop(recu); // plus personne ne répondra à Codex
        let erreurs = erreurs.join().unwrap_or_default();
        depart::attendre(&p);
        c.fermee(&erreurs);
    });
}

type Recu = Box<dyn FnMut(Value) + Send>;
fn message_claude(texte: &str) -> Value { json!({ "type": "user", "message": { "role": "user", "content": texte } }) }
fn parler_claude(c: Arc<Conversation>, texte: &str) -> Recu {
    c.dire(message_claude(texte));
    Box::new(move |m| {
        if matches!(m["type"].s(), "stream_event" | "assistant") || m["subtype"] == "init" { c.pas.fetch_add(1, SeqCst); }
        match m["type"].s() {
            "stream_event" if m["parent_tool_use_id"].is_null() => { // pas ses sous-agents
                let e = &m["event"];
                match e["type"].s() {
                    "content_block_start" => c.efface(),
                    "content_block_delta" if e["delta"]["type"] == "text_delta" => c.ecrit(e["delta"]["text"].s()),
                    _ => {}
                }
            }
            "assistant" => c.lue(),
            "control_request" if m["request"]["subtype"] == "can_use_tool" => {
                let (r, i) = (m["request_id"].clone(), m["request"].get("input").cloned());
                let l = if m["request"]["tool_name"] == "AskUserQuestion" { questions(&m["request"]["input"]) } else { vec![] };
                if let (false, Some(mut i)) = (l.is_empty(), i.clone()) { // ses cartes de choix passent par la même demande : la réponse revient dans ce que reçoit l'outil
                    let noms: Vec<String> = l.iter().map(|q| q["question"].texte()).collect();
                    return c.faire_choisir(l, r.clone(), move |choix| {
                        i["answers"] = noms.into_iter().zip(choix).map(|(q, c)| (q, json!(c.join(", ")))).collect::<serde_json::Map<_, _>>().into();
                        json!({ "type": "control_response", "response": { "subtype": "success", "request_id": r, "response": { "behavior": "allow", "updatedInput": i } } })
                    });
                }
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
                if !c.ajoute.swap(false, SeqCst) { return c.finir(None); }
                let (t, c) = (c.pas.load(SeqCst), c.clone()); // ton message est peut-être arrivé après sa fin : il recommence aussitôt
                std::thread::spawn(move || { std::thread::sleep(Duration::from_secs(3)); if t == c.pas.load(SeqCst) { c.finir(None); } });
            }
            _ => {}
        }
    })
}

const FORCE: Option<Duration> = Some(Duration::from_secs(10));
type Reponse = Result<Value, String>;
/// Ce qu'il faut pour lui parler à tout moment.
struct Codex {
    attente: Mutex<Option<HashMap<i64, Sender<Reponse>>>>, // `None` quand Codex s'est fermé
    numero: AtomicI64,
    fil: Mutex<String>,  // vide tant qu'il n'a pas choisi son numéro
    tour: Mutex<String>, // celui qui tourne, ou vide
    tours: AtomicU32,    // les départs de tour et les messages ajoutés : une fin n'est sûre que si rien n'a suivi
}
/// Abandonne l'attente quand la lecture s'arrête : ce qui attendait une réponse n'en aura plus.
struct Reponses(Arc<Codex>);
impl Drop for Reponses { fn drop(&mut self) { *verrou(&self.0.attente) = None; } }
fn entree(texte: &str) -> Value { json!([{ "type": "text", "text": texte, "text_elements": [] }]) }

impl Codex {
    /// `Err(None)` : Codex s'est fermé, sa fin dira pourquoi.
    fn appeler(&self, c: &Conversation, methode: &str, params: Value) -> Result<Value, Option<String>> {
        let n = self.numero.fetch_add(1, SeqCst) + 1;
        let (ok, recu) = channel();
        verrou(&self.attente).as_mut().ok_or(None)?.insert(n, ok);
        c.dire(json!({ "id": n, "method": methode, "params": params }));
        match recu.recv_timeout(DELAI) {
            Ok(r) => r.map_err(Some),
            Err(RecvTimeoutError::Timeout) => { if let Some(l) = verrou(&self.attente).as_mut() { l.remove(&n); } Err(Some("Codex ne répond pas".into())) }
            Err(RecvTimeoutError::Disconnected) => Err(None),
        }
    }
    fn commencer(&self, c: &Arc<Conversation>, e: &Premier) -> Result<(), Option<String>> {
        self.appeler(c, "initialize", json!({ "clientInfo": { "name": "open-space", "title": "Open Space", "version": "1" }, "capabilities": { "experimentalApi": true } }))?;
        c.dire(json!({ "method": "initialized" }));
        let mut droits = droits_codex(&e.mode);
        if !e.consignes { droits["developerInstructions"] = format!("{} {EN_CLAIR}", consigne_etapes("update_plan")).into(); }
        if e.neuf {
            droits["cwd"] = e.dossier.as_str().into();
            if !e.choix.modele.is_empty() { droits["model"] = e.choix.modele.as_str().into(); }
            let r = self.appeler(c, "thread/start", droits)?;
            let n = r["thread"]["id"].texte();
            if n.is_empty() { return Err(Some("Codex n'a pas ouvert de conversation".into())); }
            *verrou(&self.fil) = n.clone();
            c.nommer(format!("codex:{n}"));
        } else {
            let fil = verrou(&self.fil).clone();
            (droits["threadId"], droits["excludeTurns"]) = (fil.as_str().into(), true.into());
            if let Err(x) = self.appeler(c, "thread/resume", droits) {
                if !x.as_deref().is_some_and(|m| motif!(r"active writer", "i").test(m)) { return Err(x); }
                if !e.choix.est_vide() { return Err(Some("cette conversation est ouverte dans Codex, son modèle se choisit là-bas".into())); } // sa file ne prend que du texte
                self.appeler(c, "thread/queue/add", json!({ "threadId": fil, "clientUserMessageId": uuid::Uuid::new_v4().to_string(), "input": entree(&e.texte) }))?; // ouverte ailleurs : elle partira de là-bas
                { let mut l = verrou(&c.l); l.etat = "file".into(); l.texte = None; }
                c.finir(FORCE);
                return Ok(());
            }
        }
        self.tour_neuf(c, &e.texte, &e.choix)?;
        c.lue();
        Ok(())
    }
    /// Codex garde le modèle et l'effort pour les tours suivants.
    fn tour_neuf(&self, c: &Conversation, texte: &str, choix: &Choix) -> Result<Value, Option<String>> {
        let mut p = json!({ "threadId": verrou(&self.fil).clone(), "input": entree(texte) });
        for (k, v) in [("model", &choix.modele), ("effort", &choix.effort)] { if !v.is_empty() { p[k] = v.as_str().into(); } }
        self.appeler(c, "turn/start", p)
    }
    /// Dans le tour en cours, sinon dans un nouveau : il a pu finir entre-temps.
    fn ajouter(self: Arc<Self>, c: Arc<Conversation>, texte: &str) -> bool {
        self.tours.fetch_add(1, SeqCst); // d'abord : la fin en attente est annulée
        if verrou(&c.vers).is_none() { return false; }
        let texte = texte.to_string();
        std::thread::spawn(move || {
            let (fil, tour) = (verrou(&self.fil).clone(), verrou(&self.tour).clone());
            let ajoute = !tour.is_empty() && self.appeler(&c, "turn/steer", json!({ "threadId": fil, "expectedTurnId": tour, "input": entree(&texte) })).is_ok();
            if ajoute { return; }
            if let Err(e) = self.tour_neuf(&c, &texte, &Choix::default()) {
                verrou(&c.l).echec = Some(format!("Ton dernier message n'est pas parti : {}", court(e.as_deref().unwrap_or("Codex s'est fermé"), 180)));
                c.finir(FORCE);
            }
        });
        true
    }
}
struct Premier { neuf: bool, dossier: String, texte: String, mode: String, consignes: bool, choix: Choix } // consignes : l'utilisateur a déjà les siennes dans ses réglages, et les nôtres prendraient leur place
fn parler_codex(c: Arc<Conversation>, fil: String, e: &Envoi) -> Recu {
    let x = Arc::new(Codex { attente: Mutex::new(Some(HashMap::new())), numero: AtomicI64::new(0), fil: Mutex::new(if e.neuf { String::new() } else { fil }), tour: Mutex::default(), tours: AtomicU32::new(0) });
    let _ = c.codex.set(x.clone());
    {
        let (c, x, e) = (c.clone(), x.clone(), Premier { neuf: e.neuf, dossier: e.dossier.into(), texte: e.texte.into(), mode: e.mode.into(), consignes: e.config.parse::<toml::Table>().is_ok_and(|c| c.contains_key("developer_instructions")), choix: Choix { modele: e.modele.into(), effort: e.effort.into() } });
        std::thread::spawn(move || if let Err(Some(p)) = x.commencer(&c, &e) { c.rater(&p); c.finir(FORCE); });
    }
    let (reponses, mut objets) = (Reponses(x), HashMap::<String, Value>::new());
    Box::new(move |m| {
        let x = &reponses.0;
        let (methode, p) = (m["method"].s(), &m["params"]);
        if let Some(id) = m.get("id").cloned() {
            let i = id.clone();
            match methode {
                "" => {
                    let a = id.as_i64().and_then(|id| verrou(&x.attente).as_mut()?.remove(&id));
                    if let Some(a) = a { let _ = a.send(if m["error"].vrai() { Err(m["error"]["message"].texte()) } else { Ok(m["result"].clone()) }); }
                }
                "item/commandExecution/requestApproval" | "item/fileChange/requestApproval" => c.demander(demande_codex(methode, p, objets.get(p["itemId"].s()).unwrap_or(&Value::Null)), id, move |oui| json!({ "id": i, "result": { "decision": if oui { "accept" } else { "decline" } } })),
                "item/permissions/requestApproval" => { let droits = p["permissions"].clone(); c.demander(demande_codex(methode, p, &Value::Null), id, move |oui| json!({ "id": i, "result": { "permissions": if oui { droits } else { json!({}) }, "scope": "turn" } })) }
                "item/tool/requestUserInput" if !questions(p).is_empty() && !p["questions"].l().iter().any(|q| q["isSecret"].vrai()) => { // un secret ne se tape pas ici
                    let l = questions(p);
                    let ids: Vec<String> = l.iter().map(|q| q["id"].texte()).collect();
                    c.faire_choisir(l, id, move |choix| json!({ "id": i, "result": { "answers": ids.into_iter().zip(choix).map(|(q, c)| (q, json!({ "answers": c }))).collect::<serde_json::Map<_, _>>() } }));
                }
                "mcpServer/elicitation/request" => c.dire(json!({ "id": i, "result": { "action": "decline", "content": null, "_meta": null } })),
                _ => c.dire(json!({ "id": i, "error": { "code": -32601, "message": "Impossible depuis Open Space." } })),
            }
            return;
        }
        if methode == "serverRequest/resolved" { c.oublier(&p["requestId"]); }
        if p["threadId"] != verrou(&x.fil).as_str() { return; } // un sous-agent
        match methode {
            "item/started" => {
                c.efface();
                let i = &p["item"];
                if i["type"] == "fileChange" { objets.insert(i["id"].s().into(), i.clone()); }
                if matches!(i["type"].s(), "commandExecution" | "fileChange" | "mcpToolCall" | "webSearch") { let mut g = i.clone(); g["t"] = maintenant().into(); verrou(&c.gestes).push(g); }
            }
            "item/completed" => verrou(&c.gestes).retain(|g| g["id"] != p["item"]["id"]),
            "item/agentMessage/delta" => c.ecrit(p["delta"].s()),
            "turn/plan/updated" => *verrou(&c.plan) = Some(p["plan"].clone()),
            "turn/started" => { *verrou(&c.plan) = None; *verrou(&x.tour) = p["turn"]["id"].texte(); x.tours.fetch_add(1, SeqCst); }
            "turn/completed" => {
                verrou(&x.tour).clear();
                verrou(&c.gestes).clear(); // interrompu, un geste ne dit pas sa fin
                if p["turn"]["status"] == "failed" { let e = &p["turn"]["error"]["message"]; verrou(&c.l).echec = Some(court(&if e.vrai() { e.texte() } else { "Codex s'est arrêté sur une erreur.".into() }, 220)); }
                let (t, x, c) = (x.tours.load(SeqCst), x.clone(), c.clone());
                std::thread::spawn(move || { std::thread::sleep(Duration::from_millis(1500)); if t == x.tours.load(SeqCst) { c.finir(FORCE); } }); // un objectif en cours peut relancer un tour aussitôt
            }
            _ => {}
        }
    })
}
