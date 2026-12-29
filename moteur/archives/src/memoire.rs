//! Mémoire des projets : ce que Claude et Codex relisent d'une conversation à l'autre. Lecture seule.
//! Projet -> source (consignes, mémoire Claude, mémoire Codex, documents) -> groupe -> fiche.
use crate::{lister, modifie};
use serde_json::{Map, Value, json};
use socle::js::{self, joindre, longueur, net};
use socle::journal::morceau;
use socle::motif;
use std::collections::{HashMap, HashSet, VecDeque};
use std::path::Path;
use std::sync::{Mutex, MutexGuard};

const COMMUN: &str = "Commun à tous";
const HORS: &str = "Hors projet";
const INCLUS: usize = 5; // un fichier inclus peut en inclure un autre, cinq fois de suite au plus
fn nom_du_type(t: &str) -> Option<&'static str> {
    Some(match t { "feedback" => "Tes règles", "project" => "Avancement", "reference" => "Repères", "user" => "Toi", _ => return None })
}
fn lire(f: &str) -> Option<String> { std::fs::read(f).ok().map(|b| String::from_utf8_lossy(&b).into_owned()) }
fn jetons(t: &str) -> i64 { (longueur(t) as f64 / 3.6 + 0.5).floor() as i64 } // ordre de grandeur, pas un compte exact
/// Le poids d'un CLAUDE.md, avec les fichiers qu'il inclut par « @chemin » : Claude les lit en même temps. Un chemin cité dans du code n'est pas inclus.
fn jetons_inclus(f: &str, vus: &mut HashSet<String>, niveau: usize) -> i64 {
    if !vus.insert(js::normaliser(f).to_lowercase()) { return 0; }
    let Some(t) = lire(f) else { return 0 };
    if niveau == 0 { return jetons(&t); }
    let nu = motif!(r"```[\s\S]*?(?:```|$)|`[^`\n]*`").remplace(&t, |_| String::new());
    jetons(&t) + motif!(r"(?:^|\s)@([^\s`]*[^\s`.,;:)])").toutes(&nu).map(|m| {
        let c = m.t(1).replace('/', "\\");
        let c = if let Some(r) = c.strip_prefix("~\\") { joindre(&js::chez_moi(), r) } else if motif!(r"^(?:[a-z]:)?\\", "i").test(&c) { c } else { joindre(js::parent(f), &c) };
        if Path::new(&c).is_file() { jetons_inclus(&c, vus, niveau - 1) } else { 0 }
    }).sum::<i64>()
}
fn encoder(p: &str) -> String { p.encode_utf16().map(|u| char::from_u32(u as u32).filter(char::is_ascii_alphanumeric).map_or('-', |c| c.to_ascii_lowercase())).collect() }
fn verrou<T>(m: &Mutex<T>) -> MutexGuard<'_, T> { m.lock().unwrap_or_else(|e| e.into_inner()) }
/// Un nombre comme JavaScript l'écrit : sans « .0 ».
fn nombre(x: f64) -> Value { if x.fract() == 0. { json!(x as i64) } else { json!(x) } }

type Taille = (usize, u64); // ses journaux et leur poids : tant que rien n'y bouge, on ne relit pas
static DOSSIERS: Mutex<Option<HashMap<String, (Option<Taille>, String)>>> = Mutex::new(None); // sans taille : certain, il ne changera plus
/// Dossier de Claude -> dossier de travail, lu dans une de ses conversations.
pub fn travail_de(dir: &str) -> Option<String> { lieu_de(dir).map(|l| l.0) }
/// Le même, seulement s'il porte bien le nom du dossier de Claude.
pub(crate) fn travail_certain(dir: &str) -> Option<String> { lieu_de(dir).filter(|l| l.1).map(|l| l.0) }
/// Claude nomme son dossier d'après celui de travail. Une conversation déplacée dans un nouveau projet y est rangée, mais son journal commence encore par l'ancien : c'est le nom qui départage.
fn lieu_de(dir: &str) -> Option<(String, bool)> {
    let connu = verrou(&DOSSIERS).as_ref().and_then(|m| m.get(dir)).cloned();
    if let Some((None, c)) = connu { return Some((c, true)); }
    let mut journaux: Vec<(f64, u64, String)> = lister(dir).iter().filter(|f| f.nom.ends_with(".jsonl")).filter_map(|f| { let f = joindre(dir, &f.nom); let m = std::fs::metadata(&f).ok()?; Some((modifie(&m), m.len(), f)) }).collect();
    let taille = (journaux.len(), journaux.iter().map(|j| j.1).sum());
    if let Some((Some(t), c)) = connu && t == taille { return Some((c, false)); }
    journaux.sort_by(|a, b| b.0.total_cmp(&a.0));
    journaux.truncate(5);
    let nom = js::nom_de(dir).to_lowercase();
    let cites = |f: &str, de: u64, n: usize| -> Vec<String> {
        let Ok(b) = std::fs::File::open(f).and_then(|f| morceau(&f, de, n)) else { return vec![] };
        motif!(r#""(?:cwd|relocatedCwd)":("(?:[^"\\]|\\.)*")"#).toutes(&String::from_utf8_lossy(&b)).filter_map(|m| serde_json::from_str(m.t(1)).ok()).collect()
    };
    let (mut premier, mut sur) = (None, None);
    for (_, _, f) in &journaux {
        let l = cites(f, 0, 65536);
        sur = l.iter().find(|c| encoder(c) == nom).cloned();
        if sur.is_some() { break; }
        premier = premier.or(l.into_iter().next());
    }
    if sur.is_none() { sur = journaux.iter().find_map(|(_, n, f)| cites(f, n.saturating_sub(1 << 20), 1 << 20).into_iter().rfind(|c| encoder(c) == nom)); }
    let certain = sur.is_some();
    let c = sur.or(premier)?;
    verrou(&DOSSIERS).get_or_insert_default().insert(dir.into(), ((!certain).then_some(taille), c.clone()));
    Some((c, certain))
}

#[derive(Default)]
struct Entete { alias: String, desc: String, sorte: String, corps: String }
fn entete(texte: &str) -> Entete { // les quelques lignes entre deux « --- » en tête de fiche
    let Some(m) = motif!(r"^---\r?\n([\s\S]*?)\r?\n---\r?\n?").trouve(texte) else { return Entete { corps: texte.into(), ..Default::default() } };
    let v = |p: &js::Motif| p.trouve(m.t(1)).map_or(String::new(), |x| motif!(r#"^["']|["']$"#).remplace(net(x.t(1)), |_| String::new()));
    Entete { alias: v(motif!(r"^\s*name:\s*(.+)$", "m")), desc: v(motif!(r"^\s*description:\s*(.+)$", "m")), sorte: v(motif!(r"^\s*type:\s*(.+)$", "m")), corps: texte[m.fin()..].into() }
}
fn propre(s: &str) -> String {
    let s = motif!(r"\[([^\]]*)\]\([^)]*\)").remplace(s, |m| m.t(1).into());
    net(&motif!(r"[*`]|__").remplace(&s, |_| String::new())).into()
}
fn titre_de(corps: &str, nom: &str) -> String {
    let t = motif!(r"^#\s+(.+)$", "m").trouve(corps).map_or(String::new(), |m| propre(m.t(1)));
    if !t.is_empty() { return t; }
    let n = nom.strip_suffix(".md").unwrap_or(nom).replace(['-', '_'], " ");
    let mut c = n.chars();
    c.next().map_or(String::new(), |p| p.to_uppercase().collect::<String>() + c.as_str())
}

#[derive(Default)]
struct Fiche {
    chemin: String,
    texte: String,
    titre: String,
    desc: String,
    maj: f64,
    jetons: i64,
    alerte: String,
    manque: Vec<String>,
    refs: Vec<(String, usize)>, // nom -> fiche
}
struct Groupe { titre: String, fiches: Vec<usize> }
struct Branche { titre: &'static str, note: String, groupes: Vec<Groupe>, ancien: bool, lieu: String } // ancien : le dossier de cette mémoire n'existe plus
#[derive(Default)]
struct Projet { nom: String, racines: Vec<String>, branches: Vec<Branche>, claude: i64, codex: i64, signatures: HashSet<String>, copies: i64, cherche: bool, present: bool }
impl Projet {
    fn racine(&mut self, r: String) { if !self.racines.contains(&r) { self.racines.push(r); } }
    fn branche(&mut self, titre: &'static str, note: &str, mut groupes: Vec<Groupe>) {
        groupes.retain(|g| !g.fiches.is_empty());
        if !groupes.is_empty() { self.branches.push(Branche { titre, note: note.into(), groupes, ancien: false, lieu: String::new() }); }
    }
    /// Un dossier connu de ce projet. Il est introuvable quand aucun n'existe plus.
    fn lieu(&mut self, present: bool) { self.cherche = true; self.present |= present; }
}
fn de<'a>(projets: &'a mut Vec<Projet>, nom: &str) -> &'a mut Projet {
    let i = projets.iter().position(|p| p.nom == nom).unwrap_or_else(|| { projets.push(Projet { nom: nom.into(), ..Default::default() }); projets.len() - 1 });
    &mut projets[i]
}
/// Range une fiche et rend son numéro. `maj` : rien pour prendre la date du fichier.
fn ajouter(fiches: &mut Vec<Fiche>, f: Fiche, maj: Option<f64>) -> usize {
    let maj = maj.unwrap_or_else(|| std::fs::metadata(&f.chemin).map_or(0., |m| modifie(&m)));
    fiches.push(Fiche { maj, jetons: jetons(&f.texte), ..f });
    fiches.len() - 1
}
/// Un fichier entier, une seule fois. Rien s'il est vide ou absent.
fn fichier(fiches: &mut Vec<Fiche>, vus: &mut HashSet<String>, chemin: String, titre: &str, desc: &str) -> Option<usize> {
    if vus.contains(&chemin.to_lowercase()) { return None; }
    let texte = lire(&chemin).filter(|t| !net(t).is_empty())?;
    vus.insert(chemin.to_lowercase());
    Some(ajouter(fiches, Fiche { texte: entete(&texte).corps, chemin, titre: titre.into(), desc: desc.into(), ..Default::default() }, None))
}

// ---------- Une mémoire Claude ----------
// L'index MEMORY.md décide des groupes. Une fiche que rien ne relie à l'index ne sera pas retrouvée par l'agent.
struct Note { nom: String, texte: String, e: Entete, refs: Vec<usize> }
#[derive(Default)]
struct Liens { manque: Vec<String>, groupes: HashMap<usize, (usize, Option<String>)>, noms: HashMap<usize, String>, file: VecDeque<usize> }
fn cible(notes: &[Note], r: &str) -> Option<usize> {
    let r = js::decoder_uri(r).unwrap_or_else(|| r.into());
    let n = r.rsplit('/').next().unwrap_or("");
    let n = n.strip_suffix(".md").unwrap_or(n);
    notes.iter().position(|f| f.nom.strip_suffix(".md") == Some(n)).or_else(|| notes.iter().position(|f| !f.e.alias.is_empty() && f.e.alias == n))
}
fn suivre(notes: &mut [Note], i: usize, index: Option<usize>, x: &mut Liens) {
    let (mut titre, mut refs, est_index) = (None, vec![], index == Some(i));
    for l in notes[i].e.corps.split('\n') {
        if let Some(h) = motif!(r"^##+\s+(.+)").trouve(l) { titre = Some(propre(h.t(1))); }
        for m in motif!(r"\[([^\]]*)\]\((?!https?:|#)([^)]+\.md)\)|\[\[([^\]|]+)[^\]]*\]\]").toutes(l) {
            let Some(c) = cible(notes, m.g(2).unwrap_or(m.t(3))) else {
                if let Some(r) = m.g(2).filter(|r| est_index && !r.contains(['\\', '/']) && !x.manque.iter().any(|m| m == r)) { x.manque.push(r.into()); }
                continue;
            };
            refs.push(c);
            if !m.t(1).is_empty() { x.noms.entry(c).or_insert_with(|| propre(m.t(1))); }
            if Some(c) != index && c != i && !x.groupes.contains_key(&c) { x.groupes.insert(c, (i, titre.clone().filter(|_| est_index))); x.file.push_back(c); }
        }
    }
    notes[i].refs.extend(refs);
}
struct Memoire { groupes: Vec<Groupe>, signature: String, index: String }
fn memoire_claude(dir: &str, fiches: &mut Vec<Fiche>) -> Option<Memoire> {
    let mut notes: Vec<Note> = lister(dir).into_iter().filter(|f| f.fichier && f.nom.ends_with(".md")).filter_map(|f| { let t = lire(&joindre(dir, &f.nom))?; Some(Note { nom: f.nom, e: entete(&t), texte: t, refs: vec![] }) }).collect();
    if notes.is_empty() { return None; }
    let (index, mut x) = (notes.iter().position(|f| f.nom == "MEMORY.md"), Liens::default());
    if let Some(i) = index { suivre(&mut notes, i, index, &mut x); }
    while let Some(i) = x.file.pop_front() { suivre(&mut notes, i, index, &mut x); }
    for i in 0..notes.len() { if notes[i].refs.is_empty() && Some(i) != index && !x.groupes.contains_key(&i) { suivre(&mut notes, i, index, &mut x); } }
    let (mut relies, mut pile) = (HashSet::new(), Vec::from_iter(index));
    while let Some(i) = pile.pop() { if relies.insert(i) { pile.extend(&notes[i].refs); } }

    let titre = |i: usize| x.noms.get(&i).filter(|n| !n.is_empty()).cloned().unwrap_or_else(|| titre_de(&notes[i].e.corps, &notes[i].nom));
    let (premiere, mut groupes): (usize, Vec<Groupe>) = (fiches.len(), vec![]);
    for (i, f) in notes.iter().enumerate() {
        let (est_index, hors, g) = (Some(i) == index, index.is_some() && !relies.contains(&i), x.groupes.get(&i));
        let sorte = if f.e.sorte.is_empty() { motif!(r"^\s+type:\s*(\w+)", "m").trouve(&f.texte).map_or("", |m| m.t(1)) } else { &f.e.sorte };
        let nom = if est_index { String::new() } else if hors { "Hors index".into() } else {
            g.and_then(|g| g.1.clone()).filter(|t| !t.is_empty()).or_else(|| g.filter(|g| notes[g.0].nom.starts_with("details")).map(|g| titre(g.0))).unwrap_or_else(|| nom_du_type(sorte).unwrap_or("Autres").into())
        };
        let s = if x.manque.len() > 1 { "s" } else { "" };
        let id = ajouter(fiches, Fiche {
            chemin: joindre(dir, &f.nom),
            texte: f.e.corps.clone(),
            titre: if est_index { "Index".into() } else { titre(i) },
            desc: if est_index { "Lu au démarrage de chaque conversation Claude".into() } else { f.e.desc.clone() },
            alerte: if hors { "Hors index".into() } else if est_index && !x.manque.is_empty() { format!("{} lien{s} mort{s}", x.manque.len()) } else { String::new() },
            manque: if est_index { x.manque.clone() } else { vec![] },
            refs: f.refs.iter().map(|r| (notes[*r].nom.clone(), premiere + r)).collect(),
            ..Default::default()
        }, None);
        match groupes.iter_mut().find(|g| g.titre == nom) { Some(g) => g.fiches.push(id), None => groupes.push(Groupe { titre: nom, fiches: vec![id] }) }
    }
    let mut signature: Vec<String> = notes.iter().map(|f| format!("{}{}", f.nom, longueur(&f.texte))).collect();
    signature.sort();
    Some(Memoire { groupes, signature: signature.join(","), index: index.map_or(String::new(), |i| notes[i].texte.clone()) })
}

// ---------- Toutes les mémoires ----------
/// Projet -> le rang de sa couleur.
pub type Couleurs = Vec<(String, i64)>;
/// Où chercher, et comment ranger : ce sont les règles du serveur.
pub struct Sources<'a> {
    pub claude: &'a str,
    pub codex: &'a str,
    pub projet: &'a dyn Fn(&str) -> String,         // dossier de travail -> projet, ou « Hors projet »
    pub racine: &'a dyn Fn(&str) -> Option<String>, // dossier de travail -> dossier du projet
    pub colorer: &'a dyn Fn(&[String]) -> Couleurs,
}
struct Releve { t: i64, projets: Value, fiches: Vec<Fiche> }
static RELEVE: Mutex<Releve> = Mutex::new(Releve { t: 0, projets: Value::Null, fiches: vec![] });

/// Les projets et leurs fiches, sans leur texte. Relu au plus toutes les cinq secondes.
pub fn memoires(s: &Sources) -> Value {
    { let r = verrou(&RELEVE); if js::maintenant() - r.t < 5000 { return r.projets.clone(); } }
    let (mut fiches, mut projets, mut vus): (Vec<Fiche>, Vec<Projet>, HashSet<String>) = (vec![], vec![], HashSet::new());

    // Où travaille chaque dossier de Claude ; à défaut de conversation, on le reconnaît parmi les voisins des projets déjà trouvés.
    struct Lieu { dir: String, cwd: String, mem: bool, sur: bool } // sur : lu dans une conversation, pas deviné
    let base = joindre(s.claude, "projects");
    let (mut lieux, mut perdus, mut parents): (Vec<Lieu>, Vec<(String, String)>, Vec<String>) = (vec![], vec![], vec![]);
    for d in lister(&base).into_iter().filter(|d| d.dossier) {
        let dir = joindre(&base, &d.nom);
        let mem = !lister(&joindre(&dir, "memory")).is_empty();
        match travail_de(&dir).filter(|c| !c.is_empty()) {
            Some(cwd) => {
                if let Some(p) = (s.racine)(&cwd).filter(|r| !r.is_empty()).map(|r| js::parent(&r).to_string()) && !parents.contains(&p) { parents.push(p); }
                lieux.push(Lieu { dir, cwd, mem, sur: true });
            }
            None if mem => perdus.push((dir, d.nom)),
            None => {}
        }
    }
    let voisins: Vec<String> = parents.iter().flat_map(|p| lister(p).into_iter().filter(|d| d.dossier).map(move |d| joindre(p, &d.nom))).collect();
    for (dir, nom) in perdus {
        let petit = nom.to_lowercase();
        let cwd = voisins.iter().find(|v| encoder(v) == petit).cloned().or_else(|| { // copie versionnée d'un projet
            let p = parents.iter().filter(|p| petit.starts_with(&(encoder(p) + "-"))).rev().max_by_key(|p| longueur(p))?;
            let reste = String::from_utf16_lossy(&nom.encode_utf16().skip(longueur(p) + 1).collect::<Vec<_>>());
            Some(joindre(p, &motif!(r"-\d+(-\d+)*$").remplace_un(&reste, |_| String::new())))
        });
        if let Some(cwd) = cwd { lieux.push(Lieu { dir, cwd, mem: true, sur: false }); }
    }
    lieux.sort_by_key(|l| !Path::new(&l.cwd).is_dir()); // la mémoire en service passe avant ses anciennes copies
    for l in lieux {
        let (nom, r) = ((s.projet)(&l.cwd), (s.racine)(&l.cwd).filter(|r| !r.is_empty()));
        if !l.mem && (nom == HORS || !projets.iter().any(|p| p.nom == nom)) {
            if let Some(r) = r.filter(|r| nom != HORS && Path::new(&joindre(r, "CLAUDE.md")).exists()) { de(&mut projets, &nom).racine(r); }
            continue;
        }
        let (ici, la) = (Path::new(&l.cwd).is_dir(), r.as_ref().is_some_and(|r| Path::new(r).is_dir()));
        let p = de(&mut projets, &nom);
        if l.sur || ici { p.lieu(ici || la); }
        if let Some(r) = r { p.racine(r); }
        if !l.mem { continue; }
        let avant = fiches.len();
        let Some(m) = memoire_claude(&joindre(&l.dir, "memory"), &mut fiches) else { continue };
        if !p.signatures.insert(m.signature) { fiches.truncate(avant); p.copies += 1; continue; } // même mémoire sous un ancien emplacement
        p.claude = p.claude.max(jetons(js::debut(&m.index, 25000)));
        let note = if nom == HORS { js::nom_de(&l.cwd) } else { "" };
        p.branche("Mémoire Claude", note, m.groupes);
        if let Some(b) = p.branches.last_mut() { (b.ancien, b.lieu) = (l.sur && !ici, l.cwd.clone()); }
    }
    for p in projets.iter_mut().filter(|p| p.nom != HORS && p.branches.len() > 1) { for b in &mut p.branches { b.note = b.lieu.clone(); } } // plusieurs mémoires : leur dossier les distingue
    // Mémoire Codex : un seul fichier, découpé par sujet, chaque sujet nomme son dossier.
    let fc = joindre(s.codex, "memories\\MEMORY.md");
    let (tc, mut sujets): (String, Vec<(String, Vec<usize>)>) = (lire(&fc).unwrap_or_default(), vec![]);
    for x in motif!(r"^(?=# Task Group: )", "m").coupe(&tc) {
        let Some(titre) = motif!(r"^# Task Group: (.+)").trouve(x).map(|m| net(m.t(1))).filter(|t| !t.is_empty()) else { continue };
        let cwd = motif!(r"^applies_to:\s*cwd=([^;\n]+)", "m").trouve(x).map_or("", |m| net(m.t(1)));
        let mut noms: Vec<String> = if cwd.is_empty() || motif!("^all", "i").test(cwd) { vec![COMMUN.into()] } else { motif!(r"(?:\s+(?:or|and)\s+|\s*,\s*)(?=[a-z]:\\|\\\\)", "i").coupe(cwd).into_iter().map(|c| { // un sujet peut citer plusieurs dossiers
            let (c, nom) = (net(c), (s.projet)(net(c)));
            de(&mut projets, &nom).lieu(Path::new(c).is_dir() || (s.racine)(c).is_some_and(|r| Path::new(&r).is_dir()));
            nom
        }).collect() };
        noms.dedup();
        let maj = motif!(r"updated_at=([\dT:.+-]+Z?)").toutes(x).map(|m| js::date(m.t(1))).max().unwrap_or(0).max(0); // la date du fichier vaut pour tous les sujets : on prend celle du sujet
        let desc = motif!(r"^scope:\s*(.+)$", "m").trouve(x).map_or(String::new(), |m| propre(m.t(1)));
        let id = ajouter(&mut fiches, Fiche { chemin: fc.clone(), texte: x.into(), titre: titre.into(), desc, ..Default::default() }, Some(maj as f64));
        for nom in noms { match sujets.iter_mut().find(|s| s.0 == nom) { Some(s) => s.1.push(id), None => sujets.push((nom, vec![id])) } }
    }
    let seul = |fiches: Vec<usize>| vec![Groupe { titre: String::new(), fiches }];
    for (nom, l) in sujets { de(&mut projets, &nom).branche("Mémoire Codex", "", seul(l)); }

    let (g1, g2, resume) = (joindre(s.claude, "CLAUDE.md"), joindre(s.codex, "AGENTS.md"), joindre(s.codex, "memories\\memory_summary.md"));
    let compte = |f: &str| lire(f).map_or(0, |t| jetons(&t));
    let partage = joindre(&js::chez_moi(), ".agents\\memoire");
    let commun = de(&mut projets, COMMUN);
    commun.claude = jetons_inclus(&g1, &mut HashSet::new(), INCLUS);
    commun.codex = compte(&g2) + compte(&resume);
    let (tous_claude, tous_codex) = (commun.claude, commun.codex);
    let consignes = [(g1, "Claude, partout", "Lu au démarrage de chaque conversation Claude"), (g2, "Codex, partout", "Lu au démarrage de chaque conversation Codex"), (resume, "Résumé de la mémoire Codex", "")].into_iter().filter_map(|(f, titre, desc)| fichier(&mut fiches, &mut vus, f, titre, desc)).collect();
    let partagees = lister(&partage).iter().filter(|f| f.nom.ends_with(".md")).filter_map(|f| fichier(&mut fiches, &mut vus, joindre(&partage, &f.nom), &titre_de("", &f.nom), "")).collect();
    let suite = std::mem::take(&mut commun.branches);
    commun.branche("Consignes", "", seul(consignes));
    commun.branche("Mémoire partagée", "", seul(partagees));
    commun.branches.extend(suite);

    for p in projets.iter_mut().filter(|p| p.nom != COMMUN) {
        let (mut consignes, mut docs) = (vec![], vec![]);
        for r in std::mem::take(&mut p.racines) {
            if !vus.insert(r.to_lowercase() + "|") { continue; }
            for (f, qui) in [("CLAUDE.md", "Claude"), ("AGENTS.md", "Codex")] {
                let Some(id) = fichier(&mut fiches, &mut vus, joindre(&r, f), f, &format!("Lu au démarrage de chaque conversation {qui} dans ce projet")) else { continue };
                consignes.push(id);
                *(if qui == "Claude" { &mut p.claude } else { &mut p.codex }) += if qui == "Claude" { jetons_inclus(&fiches[id].chemin, &mut HashSet::new(), INCLUS) } else { fiches[id].jetons };
            }
            for d in lister(&r) {
                let (ici, md) = (joindre(&r, &d.nom), motif!(r"\.md$", "i"));
                if d.fichier && md.test(&d.nom) { docs.extend(fichier(&mut fiches, &mut vus, ici, &titre_de("", &d.nom), "")); }
                else if d.dossier && motif!("^docs?$", "i").test(&d.nom) { for f in lister(&ici).iter().filter(|f| f.fichier && md.test(&f.nom)) { docs.extend(fichier(&mut fiches, &mut vus, joindre(&ici, &f.nom), &titre_de("", &f.nom), &d.nom)); } }
                else if d.dossier && !motif!(r"-wt-|^[.]|node_modules", "i").test(&d.nom) { for f in ["CLAUDE.md", "AGENTS.md"] { consignes.extend(fichier(&mut fiches, &mut vus, joindre(&ici, f), &format!("{} · {f}", d.nom), "Lu seulement quand un agent travaille dans ce dossier")); } }
            }
        }
        let suite = std::mem::take(&mut p.branches);
        p.branche("Consignes", "", seul(consignes));
        p.branches.extend(suite);
        p.branche("Documents du projet", "", seul(docs));
    }

    let rangs: HashMap<String, i64> = (s.colorer)(&projets.iter().map(|p| p.nom.clone()).filter(|n| n != COMMUN).collect::<Vec<_>>()).into_iter().collect();
    let vue = |id: &usize| { let f = &fiches[*id]; json!({ "id": format!("m{id}"), "titre": f.titre, "desc": f.desc, "maj": nombre(f.maj), "jetons": f.jetons, "alerte": f.alerte }) };
    let mut l: Vec<((bool, bool, f64), Value)> = projets.iter().filter(|p| !p.branches.is_empty()).map(|p| {
        let siennes: Vec<&Fiche> = p.branches.iter().flat_map(|b| &b.groupes).flat_map(|g| &g.fiches).map(|i| &fiches[*i]).collect();
        let (commun, maj) = (p.nom == COMMUN, siennes.iter().map(|f| f.maj).fold(0., f64::max));
        let mut r = json!({ "nom": p.nom });
        if let Some(x) = rangs.get(&p.nom) { r["rang"] = (*x).into(); }
        r["commun"] = commun.into();
        r["copies"] = p.copies.into();
        r["introuvable"] = (!commun && p.nom != HORS && p.cherche && !p.present).into();
        r["total"] = siennes.len().into();
        r["maj"] = nombre(maj);
        r["alertes"] = siennes.iter().filter(|f| !f.alerte.is_empty()).count().into();
        r["demarrage"] = json!({ "claude": p.claude + if commun { 0 } else { tous_claude }, "codex": p.codex + if commun { 0 } else { tous_codex } });
        r["branches"] = p.branches.iter().map(|b| json!({ "titre": b.titre, "note": b.note, "ancien": b.ancien && p.present && p.nom != HORS, "groupes": b.groupes.iter().map(|g| json!({ "titre": g.titre, "fiches": g.fiches.iter().map(vue).collect::<Vec<_>>() })).collect::<Vec<_>>() })).collect();
        ((p.nom == HORS, !commun, -maj), r)
    }).collect();
    l.sort_by(|a, b| (a.0.0, a.0.1).cmp(&(b.0.0, b.0.1)).then(a.0.2.total_cmp(&b.0.2)));
    let projets: Value = l.into_iter().map(|x| x.1).collect();
    *verrou(&RELEVE) = Releve { t: js::maintenant(), projets: projets.clone(), fiches };
    projets
}
fn numero(id: &str) -> Option<usize> { id.strip_prefix('m').filter(|n| *n == "0" || n.bytes().all(|c| c.is_ascii_digit()) && !n.starts_with('0'))?.parse().ok() }
/// Sans majuscules ni accents : « Éclairage » se trouve avec « eclairage ».
fn simple(s: &str) -> String {
    s.chars().flat_map(char::to_lowercase).map(|c| match c { 'à' | 'â' | 'ä' => 'a', 'é' | 'è' | 'ê' | 'ë' => 'e', 'î' | 'ï' => 'i', 'ô' | 'ö' => 'o', 'ù' | 'û' | 'ü' => 'u', 'ç' => 'c', '’' => '\'', _ => c }).collect()
}
/// Les fiches qui contiennent tous les mots, dans leur titre, leur description ou leur texte.
pub fn chercher(q: &str) -> Vec<String> {
    let q = simple(q);
    let mots: Vec<&str> = q.split_whitespace().collect();
    if mots.is_empty() { return vec![]; }
    let r = verrou(&RELEVE);
    r.fiches.iter().enumerate().filter(|(_, f)| { let t = simple(&format!("{}\n{}\n{}", f.titre, f.desc, f.texte)); mots.iter().all(|m| t.contains(m)) }).map(|(i, _)| format!("m{i}")).collect()
}
/// Le fichier d'une fiche déjà trouvée.
pub fn chemin_de(id: &str) -> Option<String> { verrou(&RELEVE).fiches.get(numero(id)?).map(|f| f.chemin.clone()) }
/// Le texte d'une fiche. Seulement une fiche déjà trouvée : la page ne peut pas demander un autre fichier.
pub fn fiche(id: &str) -> Option<Value> {
    let r = verrou(&RELEVE);
    let f = r.fiches.get(numero(id)?)?;
    let refs: Map<String, Value> = f.refs.iter().map(|(n, i)| (n.clone(), format!("m{i}").into())).collect();
    Some(json!({ "id": id, "titre": f.titre, "desc": f.desc, "chemin": f.chemin, "maj": nombre(f.maj), "jetons": f.jetons, "texte": js::debut(&f.texte, 200_000), "manque": f.manque, "refs": refs }))
}

#[cfg(test)]
mod essais {
    use super::*;
    #[test]
    fn l_index_decide_des_groupes() {
        let base = std::env::temp_dir().join(format!("memoire-{}", uuid::Uuid::new_v4()));
        let ici = |n: &str| base.join(n).to_string_lossy().into_owned();
        let poser = |f: &str, t: &str| { let f = base.join(f); std::fs::create_dir_all(f.parent().unwrap()).unwrap(); std::fs::write(f, t).unwrap(); };
        let projet = ici("Dev\\Démo");
        poser("Dev/Démo/CLAUDE.md", "Règles : @docs/regles.txt, pas `@docs/plan-general.md`");
        poser("Dev/Démo/docs/regles.txt", &"a".repeat(3600));
        poser("Dev/Démo/docs/plan-general.md", "# Plan");
        poser("claude/projects/d/a.jsonl", &format!("{{\"cwd\":{}}}\n", json!(projet)));
        poser("claude/projects/d/memory/MEMORY.md", "# Index\n## Son\n- [Le **son**](son.md)\n- [Perdu](perdu.md)\n[[Alias voulu]]\n");
        poser("claude/projects/d/memory/son.md", "---\nname: son\ndescription: \"Le volume\"\n---\n# Son\nVoir [[lumiere]]");
        poser("claude/projects/d/memory/lumiere.md", "---\nname: lumiere\nmetadata:\n  type: project\n---\nTexte");
        poser("claude/projects/d/memory/seule.md", "# Seule");
        poser("claude/projects/d/memory/autre.md", "---\nname: Alias voulu\n---\nTrouvée par son nom");
        poser("codex/memories/MEMORY.md", "# Task Group: Général\nscope: tout `faire`\napplies_to: cwd=all\n## Task 1\nupdated_at=2026-12-01T10:00:00+00:00\n# Task Group: Deux\napplies_to: cwd=D:\\Un or D:\\Deux; reuse_rule=x\n");
        let (claude, codex) = (ici("claude"), ici("codex"));
        let (racine, dit) = (|_: &str| Some(projet.clone()), |d: &str| match d { r"D:\Un" => "Un", r"D:\Deux" => "Deux", _ => "Démo" }.to_string());
        let r = memoires(&Sources { claude: &claude, codex: &codex, projet: &dit, racine: &racine, colorer: &|l| l.iter().map(|n| (n.clone(), 3)).collect() });
        let p = r.as_array().unwrap().iter().find(|p| p["nom"] == "Démo").unwrap();
        assert_eq!((&p["rang"], &p["alertes"], &p["total"]), (&json!(3), &json!(2), &json!(7)));
        assert!((1000..1100).contains(&p["demarrage"]["claude"].as_i64().unwrap()), "le fichier inclus compte : {}", p["demarrage"]);
        let noms: HashSet<&str> = r.as_array().unwrap().iter().filter_map(|p| p["nom"].as_str()).collect();
        assert_eq!(noms, HashSet::from([COMMUN, "Démo", "Un", "Deux"]));
        type Groupes = Vec<(String, Vec<String>)>;
        let forme: Vec<(String, Groupes)> = p["branches"].as_array().unwrap().iter().map(|b| (b["titre"].as_str().unwrap().into(), b["groupes"].as_array().unwrap().iter().map(|g| (g["titre"].as_str().unwrap().into(), g["fiches"].as_array().unwrap().iter().map(|f| f["titre"].as_str().unwrap().into()).collect())).collect())).collect();
        let g = |t: &str, l: &[&str]| (t.to_string(), l.iter().map(|s| s.to_string()).collect::<Vec<_>>());
        assert_eq!(forme, [("Consignes".to_string(), vec![g("", &["CLAUDE.md"])]), ("Mémoire Claude".to_string(), vec![g("Son", &["Autre", "Le son"]), g("Avancement", &["Lumiere"]), g("", &["Index"]), g("Hors index", &["Seule"])]), ("Documents du projet".to_string(), vec![g("", &["Plan general"])])]);
        let index = p["branches"][1]["groupes"][2]["fiches"][0].clone();
        assert_eq!(index["alerte"], "1 lien mort");
        let f = fiche(index["id"].as_str().unwrap()).unwrap();
        assert_eq!((&f["manque"], f["refs"].as_object().unwrap().len()), (&json!(["perdu.md"]), 2));
        assert!(fiche("m999").is_none() && fiche("x").is_none() && fiche("m01").is_none());
        assert!(chemin_de(index["id"].as_str().unwrap()).unwrap().ends_with("MEMORY.md") && chemin_de("m999").is_none() && chemin_de("../m1").is_none());
        let titres = |q: &str| chercher(q).iter().map(|i| fiche(i).unwrap()["titre"].as_str().unwrap().to_string()).collect::<Vec<_>>();
        assert_eq!(titres("TROUVEE nom"), ["Autre"], "le texte compte, sans accent ni majuscule");
        assert!(titres(" ").is_empty() && titres("trouvee absent").is_empty());
        let introuvable = |n: &str| r.as_array().unwrap().iter().find(|p| p["nom"] == n).unwrap()["introuvable"].clone();
        assert_eq!((introuvable("Démo"), introuvable(COMMUN)), (json!(false), json!(false)));
        assert_eq!(p["branches"][1]["ancien"], false);
        let commun = r.as_array().unwrap().iter().find(|p| p["commun"] == true).unwrap();
        assert!(commun["branches"].as_array().unwrap().iter().any(|b| b["groupes"][0]["fiches"][0]["desc"] == "tout faire"));
        assert_eq!(travail_de(&ici("claude\\projects\\d")).as_deref(), Some(projet.as_str()));
        // Commencée dans un brouillon puis déplacée : le nom du dossier de Claude départage, dès que le nouveau dossier est cité.
        let (rangee, brouillon, neuf) = (format!("claude/projects/{}", encoder(r"D:\Projets\Neuf")), json!({ "cwd": r"C:\brouillon" }), json!({ "cwd": r"D:\Projets\Neuf" }));
        poser(&format!("{rangee}/a.jsonl"), &format!("{brouillon}\n{}\n", "x".repeat(70_000)));
        assert_eq!((travail_de(&ici(&rangee)).as_deref(), travail_certain(&ici(&rangee))), (Some(r"C:\brouillon"), None));
        poser(&format!("{rangee}/a.jsonl"), &format!("{brouillon}\n{}\n{neuf}\n{brouillon}\n", "x".repeat(70_000)));
        assert_eq!(travail_certain(&ici(&rangee)).as_deref(), Some(r"D:\Projets\Neuf"));
        let _ = std::fs::remove_dir_all(&base);
        // Une mémoire dont le dossier a disparu se lit encore, et le dit.
        poser("la/CLAUDE.md", "Règles");
        for (d, cwd, texte) in [("a", ici("avant\\la"), "# Actuelle"), ("b", ici("avant2\\la"), "# Plus ancienne"), ("c", ici("la"), "# Actuelle"), ("d", ici("parti"), "# Seule")] {
            poser(&format!("claude/projects/{d}/a.jsonl"), &format!("{{\"cwd\":{}}}\n", json!(cwd)));
            poser(&format!("claude/projects/{d}/memory/MEMORY.md"), texte);
        }
        verrou(&DOSSIERS).take();
        verrou(&RELEVE).t = 0;
        let r = memoires(&Sources { claude: &claude, codex: &codex, projet: &|d| js::nom_de(d).to_string(), racine: &|d| Some(d.to_string()), colorer: &|_| vec![] });
        let dit = |n: &str| { let p = r.as_array().unwrap().iter().find(|p| p["nom"] == n).unwrap(); (p["introuvable"].clone(), p["branches"].as_array().unwrap().iter().filter(|b| b["titre"] == "Mémoire Claude").map(|b| b["ancien"].as_bool().unwrap()).collect::<Vec<_>>()) };
        assert!(r.as_array().unwrap().iter().find(|p| p["nom"] == "la").unwrap()["branches"].as_array().unwrap().iter().filter(|b| b["titre"] == "Mémoire Claude").all(|b| b["note"].as_str().unwrap().ends_with("la")), "deux mémoires du même projet disent leur dossier");
        let (present, mut anciens) = dit("la");
        anciens.sort();
        assert_eq!((present, anciens, dit("parti")), (json!(false), vec![false, true], (json!(true), vec![false])));
        let _ = std::fs::remove_dir_all(&base);
    }
}
