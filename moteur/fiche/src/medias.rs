//! Les photos et vidéos qu'une conversation a manipulées : celles que ses outils et ses messages citent, si elles existent encore sur le disque.
//! Rien n'est lu tant que la page ne le demande pas ; ensuite, seulement ce qui s'est ajouté au journal.
use crate::joints;
use serde_json::{Value, json};
use socle::js::{self, Lire, Motif, Prise, net, nom_de};
use socle::{antigravity, journal, motif};
use std::collections::{HashMap, HashSet};
use std::fs::{self, File};
use std::io::{ErrorKind, Read, Seek, SeekFrom};
use std::path::Path;
use std::sync::{Arc, LazyLock, Mutex, PoisonError};

const MAX: usize = 60; // on ne montre que les plus récentes
const LISTE: usize = 12; // un résultat qui cite plus de fichiers que ça est une liste de dossier, pas un travail
const BLOC: usize = 4 * 1024 * 1024;
const LIGNE_MAX: usize = 512 * 1024; // au-delà, la ligne contient une image encodée : son chemin est déjà dans l'appel de l'outil
/// Vide : la page ne sait pas l'afficher.
const TYPES: [(&str, &str); 20] = [
    ("png", "image/png"), ("jpg", "image/jpeg"), ("jpeg", "image/jpeg"), ("webp", "image/webp"), ("gif", "image/gif"), ("avif", "image/avif"), ("bmp", "image/bmp"), ("svg", "image/svg+xml"),
    ("mp4", "video/mp4"), ("m4v", "video/mp4"), ("webm", "video/webm"), ("mov", "video/quicktime"), ("mkv", "video/x-matroska"), ("avi", ""), ("psd", ""), ("tif", ""), ("tiff", ""), ("heic", ""), ("tga", ""), ("exr", ""),
];
const VIDEOS: [&str; 6] = ["mp4", "m4v", "webm", "mov", "mkv", "avi"];
fn type_de(ext: &str) -> Option<&'static str> { TYPES.iter().find(|t| t.0 == ext).map(|t| t.1) }
fn capture(f: &str) -> bool { motif!(r"^mcp-.*-blob-\d+").test(nom_de(f)) } // ce que l'agent a vu dans son navigateur : montré après les vrais fichiers
fn extension(f: &str) -> String { let n = nom_de(f); n.rfind('.').filter(|i| *i > 0 && n != "..").map_or(String::new(), |i| n[i + 1..].to_lowercase()) }

// ---------- Trouver les chemins dans un texte ----------
struct Motifs { cite: Motif, chemins: [Motif; 3] }
static MOTIFS: LazyLock<Motifs> = LazyLock::new(|| {
    let ext = TYPES.map(|t| t.0).join("|");
    Motifs {
        cite: Motif::neuf(&format!(r"\.(?:{ext})(?![\w])"), "i"),
        chemins: [
            Motif::neuf(&format!(r#""([^"\r\n]{{1,300}}?\.(?:{ext}))"|'([^'\r\n]{{1,300}}?\.(?:{ext}))'|`([^`\r\n]{{1,300}}?\.(?:{ext}))`"#), "i"), // entre guillemets
            Motif::neuf(&format!(r#"((?<![\w\\.])(?:[a-z]:|\\[a-z](?=\\))\\[^"'`<>|*?:;,\r\n]{{0,300}}?\.(?:{ext}))(?![\w.])"#), "i"), // chemin complet, espaces compris
            Motif::neuf(&format!(r#"([^\s"'`<>|*?;,()=\[\]{{}}]{{1,300}}?\.(?:{ext}))(?![\w.])"#), "i"), // un mot
        ],
    }
});
fn est_complet(s: &str) -> bool { matches!(s.as_bytes(), [a, b':', b'\\', ..] if a.is_ascii_alphabetic()) }
fn complet(s: &str, base: &str) -> String {
    let s = net(s);
    let s = if s.starts_with("~\\") { js::chez_moi() + &s[1..] } else if s.get(..5).is_some_and(|t| t.eq_ignore_ascii_case("\\tmp\\")) { js::temporaire() + &s[4..] } else { s.into() };
    let mut s = match s.as_bytes() { [b'\\', l, b'\\', ..] if l.is_ascii_alphabetic() => format!("{}:{}", &s[1..2], &s[2..]), _ => s };
    if s.as_bytes().get(1) == Some(&b':') { s[..1].make_ascii_uppercase(); }
    if est_complet(&s) { return js::normaliser(&s); }
    if s.starts_with('\\') || s.contains([':', '$', '%']) || !est_complet(base) { String::new() } else { js::joindre(base, &s) } // jamais un chemin réseau : le lire enverrait des identifiants
}
/// Chemins complets possibles ; ceux qui n'existent pas seront écartés plus tard.
pub fn cites(texte: &str, cwd: &str) -> Vec<String> {
    let m = &*MOTIFS;
    if !m.cite.test(texte) { return vec![]; }
    let un = |p: &Prise, i: usize| p.g(i).or(p.g(i + 1)).unwrap_or(p.t(i + 2)).to_string();
    let t = motif!(r#"file:\/{2,3}[^\s"'`<>)]+"#, "i").remplace(texte, |u| js::decoder_uri(u.tout()[5..].trim_start_matches('/')).unwrap_or(u.tout().into()));
    let t = motif!(r#"(?<=[<("'`])\/(?=[a-z]:\/)"#, "i").remplace(&t, |_| String::new()).replace("\\ ", " ");
    let t = motif!(r"(?<!:)[\\/]+").remplace(&t, |_| "\\".into());
    let t = motif!(r"(?<=\b[a-z]:)[\\/]+", "i").remplace(&t, |_| "\\".into());
    let mut vars: HashMap<String, String> = [("home", js::chez_moi()), ("env:userprofile", js::chez_moi()), ("temp", js::temporaire()), ("env:temp", js::temporaire())].map(|(k, v)| (k.into(), v)).into();
    fn remplir(s: &str, vars: &HashMap<String, String>) -> String { motif!(r"\$\{?((?:env:)?\w+)\}?", "i").remplace(s, |m| vars.get(&m.t(1).to_lowercase()).cloned().unwrap_or(m.tout().into())) }
    for p in motif!(r#"(?:^|[\s;&(])\$?(\w+)\s?=\s?(?:"([^"\r\n]*)"|'([^'\r\n]*)'|([^\s;&"']+))"#).toutes(&t) { // D="C:\x" puis $D\photo.png
        let v = remplir(&un(&p, 2), &vars);
        vars.insert(p.t(1).to_lowercase(), v);
    }
    let t = remplir(&t, &vars);
    let mut bases = vec![if cwd.is_empty() { String::new() } else { js::normaliser(cwd) }]; // le dossier de départ, puis ceux où la commande se place
    for p in motif!(r#"(?:^|[\s;&(])(?:cd|pushd|Set-Location)\s+(?:-LiteralPath\s+|-Path\s+)?(?:"([^"\r\n]+)"|'([^'\r\n]+)'|([^\s;&|)]+))"#, "i").toutes(&t) {
        let d = complet(&un(&p, 1), bases.last().map_or("", |b| b));
        if !d.is_empty() && bases.len() < 6 { bases.push(d); }
    }
    let lignes: Vec<&str> = t.split(['\n', '\r']).filter(|l| m.cite.test(l)).collect(); // un chemin tient sur une ligne : inutile de chercher dans les autres
    let (mut r, mut vus) = (vec![], HashSet::new());
    for p in m.chemins.iter().flat_map(|c| lignes.iter().flat_map(|l| c.toutes(l))) {
        let s = p.g(1).or(p.g(2)).unwrap_or(p.t(3));
        for b in &bases { let c = complet(s, b); if !c.is_empty() && vus.insert(c.clone()) { r.push(c); } }
    }
    r
}

// ---------- Lire un journal ----------
/// Le texte, le dossier où il a été écrit, et s'il est sûr : cité par l'agent lui-même, pas dans le résultat d'une commande.
type Noter<'a> = &'a mut dyn FnMut(&str, &str, bool);
fn lire_ligne(e: &Value, codex: bool, note: Noter) {
    if codex {
        let i = &e["payload"]["item"];
        match i["type"].s() {
            "ImageView" => note(&format!("\"{}\"", i["path"].texte()), "", true),
            "CommandExecution" => {
                let cwd = motif!(r"^file:\/+").remplace_un(i["cwd"].s(), |_| String::new());
                let d = js::decoder_uri(&cwd).unwrap_or(cwd);
                note(i["command"].as_array().map_or(&i["command"], |l| l.last().unwrap_or(&Value::Null)).s(), &d, true);
                note(if i["aggregated_output"].vrai() { i["aggregated_output"].s() } else { i["stdout"].s() }, &d, false);
            }
            "FileChange" => match &i["changes"] {
                Value::Array(l) => l.iter().for_each(|c| note(&format!("\"{}\"", c["path"].s()), "", true)),
                Value::Object(o) => o.keys().for_each(|f| note(&format!("\"{f}\""), "", true)),
                _ => {}
            },
            "AgentMessage" => note(&joints(&i["content"]), "", true),
            _ => {}
        }
        return;
    }
    let cwd = e["cwd"].s();
    for b in e["message"]["content"].l() {
        match b["type"].s() {
            "text" if e["type"] == "assistant" => note(b["text"].s(), cwd, true),
            "tool_use" if !motif!(r"^(Agent|Task|Workflow|TodoWrite|Grep|Glob|ToolSearch|AskUserQuestion)$|update_plan$|start_session$").test(b["name"].s()) => { // les autres parlent de fichiers sans y toucher
                let f = if b["input"]["file_path"].vrai() { &b["input"]["file_path"] } else { &b["input"]["notebook_path"] };
                if f.vrai() { note(&format!("\"{}\"", f.texte()), cwd, true); continue; }
                let mut l = vec![];
                crate::textes(&b["input"], &mut l);
                let l: Vec<String> = l.into_iter().map(|s| if motif!(r#"^[^"\r\n]{1,300}$"#).test(s) { format!("\"{s}\"\n{s}") } else { s.into() }).collect();
                note(&l.join("\n"), cwd, true);
            }
            "tool_result" => {
                let c = &b["content"];
                if let Some(s) = c.as_str() { note(s, cwd, false); } else { note(&c.l().iter().map(|c| c["text"].s()).collect::<Vec<_>>().join("\n"), cwd, false); }
            }
            _ => {}
        }
    }
}
#[derive(Clone, Debug)]
struct Cite { f: String, t: i64, sur: bool, rang: u64 }
/// `compresse` : la taille du journal compressé déjà lu en entier. Il ne grandit plus, et le relire prend des secondes.
#[derive(Default)]
struct Journal { lu: u64, compresse: u64, debut: i64, vus: HashMap<String, Cite>, rang: u64, saute: bool }
impl Journal {
    fn noter(&mut self, texte: &str, cwd: &str, sur: bool, t: i64) {
        let c = cites(texte, cwd);
        if !sur && c.len() > LISTE && c.iter().map(|f| nom_de(f).to_lowercase()).collect::<HashSet<_>>().len() > LISTE { return; }
        for f in c {
            self.rang += 1; // la dernière citée passe à la fin
            let a = self.vus.entry(f.to_lowercase()).or_insert(Cite { f, t: 0, sur: false, rang: 0 });
            (a.t, a.sur, a.rang) = (a.t.max(t), a.sur || sur, self.rang);
        }
    }
    fn avancer(&mut self, s: &Source) -> std::io::Result<()> {
        let reel = journal::reel(&s.fichier);
        let (size, compresse) = (fs::metadata(&reel)?.len(), reel != s.fichier);
        if compresse && size == self.compresse { return Ok(()); }
        if !compresse && size < self.lu { *self = Journal::default(); }
        let mut f = match journal::suite(&s.fichier, self.lu) {
            Err(e) if e.kind() == ErrorKind::UnexpectedEof => { *self = Journal::default(); journal::suite(&s.fichier, 0)? }
            f => f?,
        };
        let mut b = Vec::with_capacity(BLOC);
        loop {
            f.by_ref().take((BLOC - b.len()) as u64).read_to_end(&mut b)?;
            let (bout, fin) = (b.len() < BLOC, journal::fin_des_lignes(&b));
            if fin == 0 {
                if bout { break; }
                self.saute = true; // une ligne plus longue que le bloc
                self.lu += b.len() as u64;
                b.clear();
                continue;
            }
            for l in b[..fin - 1].split(|c| *c == b'\n') {
                if std::mem::take(&mut self.saute) || l.len() > LIGNE_MAX { continue; }
                let utile = || if s.codex { journal::contient(l, "\"item_completed\"") } else { ["\"tool_use\"", "\"tool_result\"", "\"text\""].iter().any(|m| journal::contient(l, m)) };
                if self.debut != 0 && !s.agy && !utile() { continue; }
                let Some(mut e) = js::json(l) else { continue };
                if s.agy { e = antigravity::traduire(&e, &s.cwd).into_iter().next().unwrap_or_default(); }
                let t = journal::heure(&e);
                if self.debut == 0 { self.debut = t; }
                lire_ligne(&e, s.codex, &mut |texte, cwd, sur| self.noter(texte, cwd, sur, t));
            }
            self.lu += fin as u64;
            b.drain(..fin);
            if bout { break; } // ce qui reste n'est pas fini d'écrire
        }
        if compresse { self.compresse = size; }
        Ok(())
    }
    /// Dans l'ordre où ils ont été cités pour la dernière fois.
    fn en_ordre(&mut self) -> Vec<Cite> {
        let mut l: Vec<Cite> = self.vus.values().cloned().collect();
        l.sort_by_key(|x| x.rang);
        for x in l.drain(..l.len().saturating_sub(3000)) { self.vus.remove(&x.f.to_lowercase()); }
        l
    }
}
/// Un journal à lire ; `cwd` : le dossier d'une conversation d'Antigravity.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Source { pub fichier: String, pub codex: bool, pub agy: bool, pub cwd: String }
static JOURNAUX: LazyLock<Mutex<HashMap<String, Arc<Mutex<Journal>>>>> = LazyLock::new(Mutex::default);
fn lire_journal(s: &Source) -> (Vec<Cite>, i64) { // deux demandes sur le même journal passent l'une après l'autre
    let v = {
        let mut j = JOURNAUX.lock().unwrap_or_else(PoisonError::into_inner);
        if j.len() > 300 && !j.contains_key(&s.fichier) { j.clear(); }
        j.entry(s.fichier.clone()).or_default().clone()
    };
    let mut v = v.lock().unwrap_or_else(PoisonError::into_inner);
    let _ = v.avancer(s); // une erreur : le journal a disparu
    (v.en_ordre(), v.debut)
}

// ---------- Ce que voit la page ----------
/// Clé tirée au hasard -> chemin, et l'inverse : la page ne peut demander que ce qu'on lui a montré.
#[derive(Default)]
struct Cles { connus: HashMap<String, String>, cles: HashMap<String, String> }
static CLES: LazyLock<Mutex<Cles>> = LazyLock::new(Mutex::default);
fn cle(f: &str) -> String {
    let (mut c, k) = (CLES.lock().unwrap_or_else(PoisonError::into_inner), f.to_lowercase());
    if let Some(c) = c.cles.get(&k) { return c.clone(); }
    if c.cles.len() > 5000 { *c = Cles::default(); }
    let n = uuid::Uuid::new_v4().to_string();
    c.cles.insert(k, n.clone());
    c.connus.insert(n.clone(), f.into());
    n
}
/// Le chemin d'une clé, vide si la page ne l'a pas reçue d'ici.
pub fn chemin_de(cle: &str) -> String { CLES.lock().unwrap_or_else(PoisonError::into_inner).connus.get(cle).cloned().unwrap_or_default() }

struct Vu { f: String, t: f64, sur: bool, debut: i64 }
/// `dossiers` : images fabriquées par Codex ou Antigravity -> `{ medias, total }`.
pub fn medias(journaux: &[Source], dossiers: &[String]) -> Value {
    let (mut vus, mut places) = (Vec::<Vu>::new(), HashMap::<String, usize>::new());
    let mut ajoute = |f: String, t: f64, sur: bool, debut: i64| match places.entry(f.to_lowercase()) {
        std::collections::hash_map::Entry::Occupied(i) => { let a = &mut vus[*i.get()]; (a.t, a.sur, a.debut) = (a.t.max(t), a.sur || sur, a.debut.min(debut)); }
        std::collections::hash_map::Entry::Vacant(v) => { v.insert(vus.len()); vus.push(Vu { f, t, sur, debut }); }
    };
    for j in journaux { let (l, debut) = lire_journal(j); for x in l { ajoute(x.f, x.t as f64, x.sur, debut); } }
    for d in dossiers {
        for n in fs::read_dir(d).into_iter().flatten().flatten().filter(|n| type_de(&extension(&n.file_name().to_string_lossy())).is_some()) {
            let Ok(m) = fs::metadata(n.path()) else { break };
            ajoute(js::joindre(d, &n.file_name().to_string_lossy()), js::modifie(&m), true, 0);
        }
    }
    let mut vus: Vec<(bool, Vu)> = vus.into_iter().map(|x| (capture(&x.f), x)).collect();
    vus.sort_by(|a, b| a.0.cmp(&b.0).then(b.1.t.total_cmp(&a.1.t)));
    let (mut r, mut total) = (vec![], 0);
    for (capture, x) in vus {
        let Ok(s) = fs::metadata(&x.f) else { continue };
        let modifie = js::modifie(&s);
        if !s.is_file() || s.len() == 0 || !x.sur && modifie < x.debut as f64 { continue; } // vu dans un résultat : seulement s'il date de la conversation
        total += 1;
        if total > MAX { continue; }
        let e = extension(&x.f);
        r.push(json!({
            "cle": cle(&x.f), "nom": if capture { "Capture du navigateur" } else { nom_de(&x.f) }, "dossier": js::parent(&x.f), "type": if VIDEOS.contains(&&e[..]) { "video" } else { "image" }, "ext": e,
            "visible": type_de(&e).is_some_and(|t| !t.is_empty()), "v": (modifie + 0.5).floor() as i64, "taille": s.len(),
        }));
    }
    json!({ "medias": r, "total": total })
}

/// Ce que le serveur doit renvoyer pour un fichier. `entetes` ne contient pas `Content-Length` : c'est `longueur`.
#[derive(Debug, Default)]
pub struct Envoi {
    pub statut: u16,
    pub entetes: Vec<(&'static str, String)>,
    pub chemin: String,
    /// Ouvert, et déjà placé à `debut` : il reste à en envoyer `longueur` octets. Absent, le corps est vide.
    pub fichier: Option<File>,
    pub debut: u64,
    pub longueur: u64,
}
/// Le fichier, en entier ou par morceaux : une vidéo en a besoin pour avancer et reculer. `range` : l'en-tête de la demande.
pub fn servir(cle: &str, range: Option<&str>) -> Envoi {
    let (chemin, absent) = (chemin_de(cle), Envoi { statut: 404, ..Default::default() });
    let Some(genre) = type_de(&extension(&chemin)).filter(|t| !t.is_empty()) else { return absent };
    let Some(taille) = fs::metadata(Path::new(&chemin)).ok().filter(|m| m.is_file()).map(|m| m.len()) else { return absent };
    let Ok(mut fichier) = File::open(&chemin) else { return absent };
    let mut entetes = vec![
        ("Content-Type", genre.to_string()), ("Accept-Ranges", "bytes".into()), ("Cache-Control", "private, max-age=3600".into()),
        ("Content-Security-Policy", "sandbox; default-src 'none'; style-src 'unsafe-inline'".into()), ("Cross-Origin-Resource-Policy", "same-origin".into()), // un SVG ne peut rien exécuter
    ];
    let (mut debut, mut fin, mut statut) = (0, taille, 200); // `fin` n'est pas compris
    if let Some(m) = motif!(r"^bytes=(\d*)-(\d*)$").trouve(range.unwrap_or("")).filter(|m| !(m.t(1).is_empty() && m.t(2).is_empty())) {
        let n = |i: usize| m.t(i).parse::<u64>().unwrap_or(u64::MAX);
        if m.t(1).is_empty() { debut = taille.saturating_sub(n(2)); } else {
            debut = n(1);
            if !m.t(2).is_empty() { fin = fin.min(n(2).saturating_add(1)); }
        }
        if debut >= fin {
            entetes.push(("Content-Range", format!("bytes */{taille}")));
            return Envoi { statut: 416, entetes, chemin, ..Default::default() };
        }
        entetes.push(("Content-Range", format!("bytes {debut}-{}/{taille}", fin - 1)));
        statut = 206;
    }
    if fichier.seek(SeekFrom::Start(debut)).is_err() { return absent; }
    Envoi { statut, entetes, chemin, fichier: (taille > 0).then_some(fichier), debut, longueur: fin - debut }
}
