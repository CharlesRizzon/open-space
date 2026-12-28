//! Les quotas de Claude et de Codex : ce qu'il reste, quand ça repart, et si le rythme tient jusque-là.
use crate::{depart, mesure, modeles, nombre, verrou};
use serde_json::{Value, json};
use socle::js::{self, Lire, maintenant};
use socle::motif;
use std::io::Write;
use std::os::windows::process::CommandExt;
use std::path::Path;
use std::process::{Command, Stdio};
use std::sync::{Arc, Mutex, mpsc};
use std::time::Duration;

const MIN: i64 = 60_000;
const JOUR: i64 = 24 * 60 * MIN;
const RELEVE: i64 = 10 * MIN; // Claude : un relevé toutes les dix minutes, fenêtre affichée
const DELAI: Duration = Duration::from_secs(30); // au-delà, la commande est bloquée
const BAS: f64 = 15.; // % restants : rouge, orange, et seuil sous lequel on parle du rythme
const MOYEN: f64 = 35.;
const RYTHME: f64 = 50.;

fn borne(n: f64) -> i64 { (n + 0.5).floor().clamp(0., 100.) as i64 }

// ---------- Codex ----------
/// Codex note son quota à chaque réponse. { t, f: [{ nom, minutes, reste, fin }] }
pub fn quota_codex(r: &Value, t: i64) -> Option<Value> {
    if !r.vrai() || r["limit_id"].vrai() && r["limit_id"] != "codex" { return None; }
    let f: Vec<Value> = ["primary", "secondary"].iter().filter_map(|c| {
        let x = &r[c];
        let (pris, fin) = (x["used_percent"].as_f64()?, x["resets_at"].as_f64().filter(|n| *n != 0.)?);
        Some(json!({ "nom": "", "minutes": if x["window_minutes"].vrai() { x["window_minutes"].clone() } else { json!(0) }, "reste": borne(100. - pris), "fin": nombre(fin * 1000.) }))
    }).collect();
    (!f.is_empty()).then(|| json!({ "t": t, "f": f }))
}

// ---------- Claude ----------
// Claude n'écrit pas de quota à jour sur le disque. Son programme le donne si on le lui demande (`get_usage`, ce que montre `/usage`).
// Ses modèles se demandent en même temps (`initialize`), pour « Nouvelle tâche » et « Répondre ».
// Aucun message n'est envoyé : ni conversation créée, ni quota consommé. Open Space ne lit pas la connexion, c'est le programme de Claude qui s'en sert.
pub fn quota_claude(r: &Value, t: i64) -> Option<Value> {
    let f: Vec<Value> = r["rate_limits"]["limits"].l().iter().filter_map(|x| {
        let (pris, fin) = (x["percent"].as_f64()?, js::date(x["resets_at"].s()));
        if fin == 0 { return None; }
        let minutes = if x["group"] == "weekly" { 10080 } else if x["kind"] == "session" || x["group"] == "session" { 300 } else { 0 };
        Some(json!({ "nom": js::debut(&x["scope"]["model"]["display_name"].texte(), 20), "minutes": minutes, "reste": borne(100. - pris), "fin": fin }))
    }).collect();
    (!f.is_empty()).then(|| json!({ "t": t, "f": f }))
}
struct Demande { en_cours: bool, pid: u32, a: i64 }
static DEMANDE: Mutex<Demande> = Mutex::new(Demande { en_cours: false, pid: 0, a: 0 });
/// Ce programme n'est pas un agent.
pub fn est_releve(pid: u32) -> bool { let d = verrou(&DEMANDE); d.en_cours && d.pid == pid }
/// dossier : celui de Claude. Rend la main tout de suite ; `recu` est appelé d'un autre fil.
pub fn relever_claude(dossier: &Path, recu: impl FnOnce(Value) + Send + 'static) {
    {
        let (mut d, now) = (verrou(&DEMANDE), maintenant());
        if d.en_cours || now - d.a < RELEVE { return; }
        d.a = now;
        if !depart::faux().is_empty() || !dossier.join(".credentials.json").exists() { return; } // Claude Code n'est pas connecté : rien à demander. Et jamais le vrai Claude pendant un essai
        (d.en_cours, d.pid) = (true, 0);
    }
    std::thread::spawn(move || {
        let local = js::joindre(&js::chez_moi(), ".local\\bin\\claude.exe");
        let mut c = Command::new(if Path::new(&local).exists() { &local } else { "claude.exe" });
        c.args(["-p", "--input-format", "stream-json", "--output-format", "stream-json", "--verbose", "--no-session-persistence", "--setting-sources", "", "--tools", "", "--strict-mcp-config"]);
        c.env_clear().envs(depart::variables(|k| k == "CLAUDE_CONFIG_DIR" || !motif!(r"^(claude|anthropic)", "i").test(k))); // lancé depuis une session Claude, il se croirait dedans
        interroger(c, recu);
        verrou(&DEMANDE).en_cours = false;
    });
}
/// Pose la question et attend la fin du programme. Publique pour l'essayer avec un faux.
#[doc(hidden)]
pub fn interroger(mut c: Command, recu: impl FnOnce(Value)) {
    mesure::garder_ses_tuyaux();
    let Ok(mut p) = c.current_dir(js::temporaire()).creation_flags(depart::SANS_FENETRE).stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::null()).spawn() else { return };
    mesure::lier(&p);
    verrou(&DEMANDE).pid = p.id();
    let (mut entree, sortie, mut recu) = (p.stdin.take(), p.stdout.take(), Some(recu));
    let p = Arc::new(Mutex::new(p));
    let (fini, garde) = mpsc::channel::<()>();
    let q = p.clone();
    std::thread::spawn(move || if garde.recv_timeout(DELAI) == Err(mpsc::RecvTimeoutError::Timeout) { let _ = verrou(&q).kill(); });
    if let Some(e) = &mut entree { let _ = e.write_all(b"{\"type\":\"control_request\",\"request_id\":\"modeles\",\"request\":{\"subtype\":\"initialize\"}}\n{\"type\":\"control_request\",\"request_id\":\"quota\",\"request\":{\"subtype\":\"get_usage\"}}\n"); }
    let mut reste = 2;
    if let Some(s) = sortie {
        depart::lignes(s, |m| if m["type"] == "control_response" {
            let r = &m["response"];
            if r["request_id"] == "modeles" { modeles::retenir_claude(&r["response"]); } else if let Some(q) = quota_claude(&r["response"], maintenant()) && let Some(f) = recu.take() { f(q); }
            reste -= 1;
            if reste == 0 { entree = None; } // il n'a plus rien à attendre : il se ferme
        });
    }
    drop(entree);
    depart::attendre(&p);
    drop(fini);
}

// ---------- Ce que la page affiche ----------
/// [{ equipe, nom, minutes, t, reste, fin, repartie, temps, vide, niveau }]
pub fn quotas(claude: &Value, codex: &Value, now: i64) -> Value {
    let n = now as f64;
    [("claude", claude), ("codex", codex)].iter().flat_map(|(equipe, q)| q["f"].l().iter().filter_map(move |x| {
        let (fin, reste, t) = (x["fin"].as_f64().unwrap_or(0.), x["reste"].as_f64().unwrap_or(0.), q["t"].as_f64().unwrap_or(0.));
        if n - fin >= (30 * JOUR) as f64 { return None; }
        let mut r = json!({ "equipe": equipe, "nom": x["nom"].texte(), "minutes": x["minutes"], "t": q["t"] });
        let mut mettre = |l: Vec<(&str, Value)>| for (c, v) in l { r[c] = v; };
        if fin <= n { // reparti à zéro depuis le dernier relevé
            mettre(vec![("reste", json!(100)), ("fin", json!(0)), ("repartie", x["fin"].clone()), ("temps", Value::Null), ("vide", json!(0)), ("niveau", json!(""))]);
            return Some(r);
        }
        let duree = x["minutes"].as_f64().unwrap_or(0.) * MIN as f64;
        let (passe, pris) = (t - (fin - duree), 100. - reste);
        let epuise = if duree != 0. && passe >= duree / 10. && pris != 0. { fin - duree + passe * 100. / pris } else { 0. }; // au rythme moyen depuis le début de la période
        let vide = if reste <= RYTHME && epuise != 0. && epuise < fin { (epuise / MIN as f64 + 0.5).floor() * MIN as f64 } else { 0. };
        let niveau = if reste <= BAS { if vide != 0. || reste == 0. { "bas" } else { "moyen" } } else if vide != 0. && reste <= MOYEN { "moyen" } else { "" };
        mettre(vec![("reste", x["reste"].clone()), ("fin", x["fin"].clone()), ("temps", if duree != 0. { json!(borne((fin - n) / duree * 100.)) } else { Value::Null }), ("vide", nombre(vide)), ("niveau", json!(niveau))]);
        Some(r)
    })).collect()
}
