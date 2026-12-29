//! Où en est Git, par projet : à envoyer, à récupérer, pas encore commité. Sans jamais bloquer un agent qui s'en sert.
//! Le suivi demande les nouveautés au dépôt distant (`git fetch`), sans jamais toucher aux fichiers ni aux branches locales. Seul `avancer`, sur un clic, met la branche principale à jour.
use chrono::{DateTime, SecondsFormat};
use serde_json::{Value, json};
use socle::js;
use std::collections::{HashMap, HashSet};
use std::hash::{DefaultHasher, Hash, Hasher};
use std::io::Read;
use std::os::windows::process::CommandExt;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::{Mutex, TryLockError, mpsc};
use std::time::{Duration, Instant};

const MIN: i64 = 60_000;
const DEPOTS: usize = 12;
const SORTIE_MAX: usize = 32_000_000;
const SANS_FENETRE: u32 = 0x0800_0000; // CREATE_NO_WINDOW

/// La sortie de Git, ou rien s'il échoue, s'il tarde ou s'il en dit trop.
fn git(dossier: &str, args: &[&str]) -> Option<String> {
    commande_git(dossier, args, 30)
}
pub fn commande_git(dossier: &str, args: &[&str], secondes: u64) -> Option<String> {
    let mut p = Command::new("git").args(["--no-optional-locks", "-C", dossier]).args(args).env("GIT_OPTIONAL_LOCKS", "0").env("GIT_TERMINAL_PROMPT", "0").env("GIT_NO_LAZY_FETCH", "1").env("GCM_INTERACTIVE", "never").stdin(Stdio::null()).stdout(Stdio::piped()).stderr(Stdio::null()).creation_flags(SANS_FENETRE).spawn().ok()?;
    let (sortie, (dire, rendu)) = (p.stdout.take()?, mpsc::channel());
    std::thread::spawn(move || { let mut b = vec![]; let r = sortie.take(SORTIE_MAX as u64 + 1).read_to_end(&mut b); let _ = dire.send(r.map(|_| b)); });
    match rendu.recv_timeout(Duration::from_secs(secondes)) {
        Ok(Ok(b)) if b.len() <= SORTIE_MAX => p.wait().ok()?.success().then(|| String::from_utf8_lossy(&b).into_owned()),
        _ => { let _ = p.kill(); let _ = p.wait(); None }
    }
}
/// Au départ d'une tâche, comparer à la branche principale connue sur cette machine.
/// Aucun fetch ni changement de branche. Une copie hors projet doit être ajoutée par le sélecteur Windows.
pub fn retard(d: &str) -> Option<Value> {
    let racine = Path::new(d);
    if !racine.join(".git").exists() { return None; }
    let lire = |args: &[&str]| commande_git(d, args, 2);
    let noms = ["refs/remotes/origin/HEAD", "refs/remotes/origin/main", "refs/remotes/origin/master", "refs/heads/main", "refs/heads/master"];
    let refs = lire(&[&["for-each-ref", "--format=%(refname)%09%(objectname)%09%(symref)"][..], &noms].concat())?;
    let (nom, cible) = noms.iter().find_map(|r| refs.lines().find_map(|l| {
        let (n, reste) = l.split_once('\t')?;
        let (sha, lien) = reste.split_once('\t')?;
        (*r == n).then_some((if lien.is_empty() { n } else { lien }, sha))
    }))?;
    let reference = nom.trim_start_matches("refs/remotes/").trim_start_matches("refs/heads/");
    let liste = lire(&["worktree", "list", "--porcelain", "-z"])?;
    let ici = racine.canonicalize().ok()?;
    let mut courant = None;
    let mut copies = vec![];
    for bloc in liste.split("\0\0") {
        let champ = |k: &str| bloc.split('\0').find_map(|l| l.strip_prefix(k));
        let (Some(dossier), Some(revision)) = (champ("worktree "), champ("HEAD ")) else { continue };
        let dossier = dossier.replace('/', "\\");
        let Ok(reel) = Path::new(&dossier).canonicalize() else { continue };
        let principal = reel == ici; // Git donne le vrai chemin : celui du projet peut passer par un nom court (RUNNER~1) ou une jonction
        if !principal && (revision != cible || champ("locked").is_some() || !Path::new(&dossier).starts_with(racine) || !Path::new(&dossier).join(".git").is_file()) { continue; }
        if !reel.starts_with(&ici) { continue; }
        let branche = champ("branch refs/heads/").unwrap_or("HEAD détachée");
        let choix = json!({ "branche": branche, "revision": revision, "dossier": dossier, "racine": d, "cible": cible });
        if principal { courant = Some(choix); } else { copies.push(choix); }
    }
    let courant = courant?;
    if courant["revision"] == cible { return None; }
    let manque = lire(&["rev-list", "--count", &format!("HEAD..{cible}")])?.trim().parse::<usize>().ok()?;
    let avance = lire(&["rev-list", "--count", &format!("{cible}..HEAD")])?.trim().parse::<usize>().ok()?;
    let principale = reference.trim_start_matches("origin/");
    // Seule la branche principale, sans commit à elle, peut avancer sans fusion. Le reste se confie à un agent.
    let avancer = nom.starts_with("refs/remotes/") && courant["branche"] == principale && avance == 0;
    (manque > 0).then(|| json!({ "reference": reference, "principale": principale, "manque": manque, "avance": avance, "avancer": avancer, "courant": courant, "copies": copies }))
}
/// Avance la branche principale ouverte jusqu'à ce que le dépôt distant a déjà donné. Jamais de fusion ni d'écrasement : Git refuse si un fichier changé ici, même ignoré, change aussi là-bas. Pas de délai : l'interrompre laisserait des fichiers à moitié posés.
pub fn avancer(d: &str) -> Result<(), String> {
    static UN_SEUL: Mutex<()> = Mutex::new(());
    let _garde = UN_SEUL.lock().unwrap_or_else(|e| e.into_inner());
    let r = retard(d).ok_or("Rien n'a bougé : ce projet est déjà à jour, ou Git ne répond pas.")?;
    let (branche, cible) = (r["courant"]["branche"].as_str().unwrap_or_default(), r["courant"]["cible"].as_str().unwrap_or_default());
    if r["avancer"] != true { return Err(format!("Rien n'a bougé : « {branche} » demande une fusion. Confie-la à un agent.")); }
    // Sans « autoStash », que l'utilisateur a pu activer : ses modifications ne sont jamais mises de côté.
    let fait = Command::new("git").args(["-C", d, "-c", "merge.autoStash=false", "merge", "--ff-only", "--no-overwrite-ignore", "--quiet", cible]).env("GIT_TERMINAL_PROMPT", "0").env("GCM_INTERACTIVE", "never").stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::null()).creation_flags(SANS_FENETRE).status();
    if fait.is_ok_and(|s| s.success()) { return Ok(()); }
    let noms = |args: &[&str]| -> Vec<String> { git(d, &[&["diff", "--name-only", "--no-renames", "-z"][..], args].concat()).unwrap_or_default().split('\0').filter(|f| !f.is_empty()).map(String::from).collect() };
    let arrivent = noms(&["HEAD", cible]);
    let mut genes = noms(&["HEAD"]);
    genes.retain(|f| arrivent.contains(f));
    genes.extend(noms(&["--diff-filter=A", "HEAD", cible]).into_iter().filter(|f| Path::new(d).join(f).exists())); // un nouveau fichier de là-bas, déjà présent ici sans être suivi
    genes.sort();
    genes.dedup();
    Err(match genes.len() {
        0 => "Git n'a pas pu mettre ce projet à jour. Un fichier est peut-être ouvert, ou un agent se sert de Git. Réessaie.".into(),
        n => format!("Rien n'a bougé : {}{} ici, et la mise à jour y touche aussi. Fais d'abord commiter ce travail.", genes[0], match n { 1 => " a changé".into(), 2 => " et 1 autre fichier ont changé".into(), n => format!(" et {} autres fichiers ont changé", n - 1) }),
    })
}
/// Un projet peut réunir plusieurs dépôts, rangés côte à côte dans son dossier. Une copie de travail (`.git` est un fichier) appartient à un dépôt déjà compté.
pub fn depots_de(dossier: &str) -> Vec<String> {
    if Path::new(&js::joindre(dossier, ".git")).exists() { return vec![dossier.into()]; }
    crate::lister(dossier).into_iter().filter(|x| x.dossier).map(|x| js::joindre(dossier, &x.nom)).filter(|d| Path::new(&js::joindre(d, ".git")).is_dir()).take(DEPOTS).collect()
}

#[derive(Debug, Clone, PartialEq)]
pub struct Depot {
    pub nom: String,
    pub branche: String,
    pub commits: Option<i64>, // rien : pas de dépôt distant, ou Git ne répond pas
    pub copies: Vec<(String, i64)>, // les copies de travail qui ont des commits à envoyer : branche, nombre
    pub retard: i64,          // à récupérer, d'après la dernière réponse du dépôt distant
    pub modifs: i64,          // fichiers modifiés ou nouveaux, pas encore commités
    suivi: String,
    revision: Option<String>,
    etat: &'static str,
    avance: i64,              // uniquement la branche ouverte, comparée à sa branche suivie
}
#[derive(Debug, Clone, PartialEq)]
pub struct Projet {
    pub nom: String,
    pub dossier: String,
}
fn compter(d: &str, args: &[&str]) -> Option<i64> { git(d, &[&["rev-list", "--count"][..], args].concat()).and_then(|n| js::net(&n).parse().ok()) }
/// Les commits à envoyer, lus en une fois avec leurs parents (`git rev-list --parents`) : combien en tout, et pour chaque copie combien que la branche ouverte n'a pas. Un ancêtre à envoyer n'a que des descendants à envoyer : suivre les parents dans cette liste suffit.
fn repartir(liste: &str, ouverte: &str, copies: &[&str]) -> (i64, Vec<i64>) {
    let parents: HashMap<&str, Vec<&str>> = liste.lines().filter_map(|l| { let mut m = l.split(' '); Some((m.next()?, m.collect())) }).collect();
    let suivre = |tete: &str, sauf: &HashSet<&str>| {
        let (mut vus, mut reste) = (HashSet::new(), vec![tete]);
        while let Some(c) = reste.pop() {
            if let Some((c, p)) = parents.get_key_value(c) && !sauf.contains(c) && vus.insert(*c) { reste.extend(p); }
        }
        vus
    };
    let ici = suivre(ouverte, &HashSet::new());
    (parents.len() as i64, copies.iter().map(|t| suivre(t, &ici).len() as i64).collect())
}
/// Les commits qu'aucun dépôt distant n'a, sur la branche ouverte et dans les copies de travail : une branche jamais envoyée compte aussi, un commit partagé une seule fois.
fn etat_de(d: &str) -> Depot {
    let distants = git(d, &["remote"]);
    let distant = distants.as_ref().is_some_and(|r| !js::net(r).is_empty());
    let (mut commits, mut copies) = (None, vec![]);
    if distant {
        let liste = git(d, &["worktree", "list", "--porcelain", "-z"]).unwrap_or_default();
        let mut vues = vec![];
        for bloc in liste.split("\0\0").skip(1) { // la première est le dépôt lui-même
            let champ = |k: &str| bloc.split('\0').find_map(|l| l.strip_prefix(k));
            let Some(tete) = champ("HEAD ").filter(|h| h.bytes().any(|c| c != b'0')) else { continue };
            vues.push((champ("branch refs/heads/").unwrap_or("copie sans branche"), tete));
        }
        // Une seule commande, même avec vingt copies de travail.
        let ouverte = git(d, &["rev-parse", "--verify", "HEAD"]).unwrap_or_default(); // rien avant le premier commit
        let tetes: Vec<&str> = vues.iter().map(|v| v.1).collect();
        if !ouverte.is_empty() && let Some(l) = git(d, &[&["rev-list", "--parents", "--ignore-missing", js::net(&ouverte)][..], &tetes, &["--not", "--remotes"]].concat()) {
            let (total, n) = repartir(&l, js::net(&ouverte), &tetes);
            commits = Some(total);
            copies = vues.iter().zip(n).filter(|(_, n)| *n > 0).map(|(v, n)| (v.0.to_string(), n)).collect();
        }
    }
    // Une seule lecture pour les fichiers et les deux sens de la comparaison.
    let statut = git(d, &["status", "--porcelain=v2", "--branch", "--ahead-behind", "--no-renames"]);
    let lignes = statut.as_deref().unwrap_or_default();
    let champ = |k: &str| lignes.lines().find_map(|l| l.strip_prefix(k));
    let branche = champ("# branch.head ").filter(|b| *b != "(detached)").unwrap_or_default();
    let suivi = champ("# branch.upstream ").unwrap_or_default();
    let ecart = champ("# branch.ab +").and_then(|s| {
        let (a, r) = s.split_once(" -")?;
        Some((a.parse::<i64>().ok()?, r.parse::<i64>().ok()?))
    });
    let revision = match ecart {
        Some((0, 0)) => champ("# branch.oid ").map(str::to_owned),
        Some(_) => git(d, &["rev-parse", "--verify", "@{upstream}"]).map(|s| s.trim().to_owned()),
        None => None,
    };
    let etat = match ecart {
        _ if distants.is_none() || statut.is_none() => "inconnu",
        _ if !distant => "local",
        _ if suivi.is_empty() => "sans_suivi",
        None => "inconnu",
        Some((0, 0)) => "a_jour",
        Some((0, _)) => "retard",
        Some((_, 0)) => "avance",
        Some(_) => "diverge",
    };
    Depot {
        nom: js::nom_de(d).into(),
        branche: branche.into(),
        commits,
        copies,
        retard: if distant { ecart.map(|(_, r)| r).or_else(|| compter(d, &["HEAD..@{upstream}"])).unwrap_or(0) } else { 0 },
        modifs: lignes.lines().filter(|l| !l.starts_with("# ")).count() as i64,
        suivi: suivi.into(), revision, etat, avance: ecart.map_or(0, |(a, _)| a),
    }
}

/// Quand redemander à chaque projet, et si son dépôt distant s'est tu la dernière fois.
struct Demande {
    dossier: String,
    prochaine: i64,
    muet: bool,
    verifies: Vec<(String, String, String)>, // dossier, branche distante, révision annoncée
}
static DEMANDES: Mutex<Vec<Demande>> = Mutex::new(vec![]);
fn demandes() -> std::sync::MutexGuard<'static, Vec<Demande>> { DEMANDES.lock().unwrap_or_else(|e| e.into_inner()) }

// Une branche supprimée sur le serveur peut encore exister dans refs/remotes.
// Ne déclarer le dossier à jour que si le dernier fetch a bien vu cette branche.
fn branche_verifiee(d: &str, sortie: &str) -> Option<(String, String, String)> {
    let nom = git(d, &["rev-parse", "--symbolic-full-name", "--verify", "@{upstream}"])?;
    let suivi = nom.trim().strip_prefix("refs/remotes/")?;
    sortie.lines().find_map(|l| {
        let (champs, branche) = l.rsplit_once(' ')?;
        let (_, sha) = champs.rsplit_once(' ')?;
        (branche == nom.trim()).then(|| (d.into(), suivi.into(), sha.into()))
    })
}
/// Demande aux dépôts distants ce qu'ils ont de nouveau, toutes les cinq minutes, un à la fois. Ni les fichiers ni les branches locales ne bougent, et aucun mot de passe n'est demandé. `relever_git` voit ensuite la différence.
pub fn recuperer(projets: &[Projet], now: i64) {
    static EN_COURS: Mutex<()> = Mutex::new(());
    let _temoin = match EN_COURS.try_lock() { Ok(t) => t, Err(TryLockError::Poisoned(t)) => t.into_inner(), Err(TryLockError::WouldBlock) => return };
    demandes().retain(|x| projets.iter().any(|p| p.dossier == x.dossier));
    for p in projets {
        if demandes().iter().any(|x| x.dossier == p.dossier && now < x.prochaine) { continue; }
        let mut muet = false;
        let mut verifies = vec![];
        for d in depots_de(&p.dossier) {
            if git(&d, &["remote"]).is_none_or(|r| js::net(&r).is_empty()) { continue; }
            // Avant Git 2.41, garder le fetch silencieux sans prétendre connaître l'état du serveur.
            static DETAIL: std::sync::OnceLock<bool> = std::sync::OnceLock::new();
            let detail = *DETAIL.get_or_init(|| git(&d, &["version"]).is_some_and(|s| {
                let mut n = s.trim_start_matches("git version ").split('.').filter_map(|x| x.parse::<u32>().ok());
                (n.next(), n.next()) >= (Some(2), Some(41))
            }));
            let mut args = vec!["-c", "credential.interactive=false", "fetch", "--no-tags", "--no-recurse-submodules", "--no-auto-maintenance", "--no-write-fetch-head"];
            if detail { args.extend(["--porcelain", "--verbose", "--no-progress"]); } else { args.push("--quiet"); }
            match commande_git(&d, &args, 120) {
                Some(s) if detail => verifies.extend(branche_verifiee(&d, &s)),
                Some(_) => (),
                None => muet = true,
            }
        }
        let mut l = demandes();
        l.retain(|x| x.dossier != p.dossier);
        l.push(Demande { dossier: p.dossier.clone(), prochaine: now + if muet { 15 } else { 5 } * MIN, muet, verifies });
    }
}
/// Ce qu'un commit, un envoi, une récupération ou un changement de branche modifie dans `.git`. Quelques dates de fichiers, sans lancer Git : assez léger pour chaque relevé.
fn empreinte(d: &str) -> u64 {
    let lire = |f: PathBuf| std::fs::read_to_string(f).ok();
    let git = Path::new(d).join(".git");
    let ici = lire(git.clone()).and_then(|s| Some(Path::new(d).join(s.strip_prefix("gitdir:")?.trim()))).unwrap_or(git); // une copie de travail dit où est son dossier
    let commun = lire(ici.join("commondir")).map_or(ici.clone(), |c| ici.join(c.trim()));
    let mut h = DefaultHasher::new();
    let mut voir = |f: &Path, m: std::io::Result<std::fs::Metadata>| (f, m.ok().map(|m| (m.modified().ok(), m.len()))).hash(&mut h);
    for f in [ici.join("HEAD"), commun.join("config"), commun.join("packed-refs"), commun.join("reftable/tables.list")] { voir(&f, f.metadata()); }
    let mut reste = vec![commun.join("refs/heads"), commun.join("refs/remotes")];
    while let Some(r) = reste.pop() {
        for e in std::fs::read_dir(r).into_iter().flatten().flatten() { if e.file_type().is_ok_and(|t| t.is_dir()) { reste.push(e.path()) } else { voir(&e.path(), e.metadata()) } }
    }
    h.finish()
}

struct Connu { nom: String, dossier: String, t: i64, pause: i64, vus: Vec<(String, u64)>, depots: Vec<Depot> }
static CONNUS: Mutex<Vec<Connu>> = Mutex::new(vec![]);
fn connus() -> std::sync::MutexGuard<'static, Vec<Connu>> { CONNUS.lock().unwrap_or_else(|e| e.into_inner()) }
/// Un projet dont un dépôt vient de changer est relu aussitôt. Les autres le sont de temps en temps, par sécurité, et un projet lent moins souvent. Un dépôt à la fois. Si un relevé est déjà en cours, rien ne se passe. À lancer dans un fil à part : Git peut prendre son temps. Rend vrai si un nombre ou une branche a changé.
pub fn relever_git(projets: &[Projet], now: i64) -> bool {
    static EN_COURS: Mutex<()> = Mutex::new(()); // un témoin, que personne n'attend
    let _temoin = match EN_COURS.try_lock() { Ok(t) => t, Err(TryLockError::Poisoned(t)) => t.into_inner(), Err(TryLockError::WouldBlock) => return false };
    connus().retain(|c| projets.iter().any(|p| p.nom == c.nom && p.dossier == c.dossier));
    let (mut presses, mut anciens) = (vec![], vec![]);
    for p in projets {
        let connu = connus().iter().find(|c| c.nom == p.nom).map(|c| (now - c.t >= c.pause, c.vus.clone()));
        match connu {
            Some((ancien, vus)) if vus.iter().all(|(d, e)| empreinte(d) == *e) => if ancien { anciens.push(p) },
            _ => presses.push(p),
        }
    }
    let (depart, n, mut change) = (Instant::now(), presses.len(), false);
    for (i, p) in presses.into_iter().chain(anciens).enumerate() {
        if i >= n && depart.elapsed() > Duration::from_secs(1) { break; } // la suite au prochain relevé : un commit tout juste fait n'attend pas derrière
        let debut = Instant::now();
        let vus: Vec<_> = depots_de(&p.dossier).into_iter().map(|d| { let e = empreinte(&d); (d, e) }).collect(); // avant Git : un commit fait pendant la lecture sera vu au relevé suivant
        let depots = vus.iter().map(|(d, _)| etat_de(d)).collect();
        let c = Connu { nom: p.nom.clone(), dossier: p.dossier.clone(), t: now, pause: MIN.max(20 * debut.elapsed().as_millis() as i64), vus, depots };
        let mut l = connus();
        match l.iter_mut().find(|x| x.nom == p.nom) { Some(x) => { change |= x.depots != c.depots; *x = c } None => { change = true; l.push(c) } }
    }
    change
}
/// L'ensemble des projets, même sans dépôt ou sans changement. Aucune commande ici.
pub fn dossiers_git() -> Value {
    let now = js::maintenant();
    let demandes = demandes();
    connus().iter().map(|c| {
        let recu = demandes.iter().find(|r| r.dossier == c.dossier && r.prochaine > now);
        let depots: Vec<_> = c.vus.iter().zip(&c.depots).map(|((dossier, _), d)| {
            dossier_git(dossier, d, recu)
        }).collect();
        json!({ "projet": c.nom, "depots": depots })
    }).collect()
}

fn dossier_git(dossier: &str, d: &Depot, recu: Option<&Demande>) -> Value {
    let verifie = recu.is_some_and(|r| r.verifies.iter().any(|(chemin, suivi, sha)| {
        chemin == dossier && suivi == &d.suivi && Some(sha) == d.revision.as_ref()
    }));
    let etat = if verifie || matches!(d.etat, "local" | "sans_suivi") { d.etat } else { "inconnu" };
    json!({ "nom": d.nom, "branche": d.branche, "suivi": d.suivi, "retard": d.retard,
            "avance": d.avance, "modifs": d.modifs, "etat": etat })
}

/// Seulement les projets, et leurs dépôts, qui ont quelque chose à envoyer, à récupérer ou à commiter : `[{ projet, commits, retard, modifs, muet, depots: [{ nom, branche, commits, copies, retard, modifs }] }]`.
pub fn etats_git() -> Value {
    let muets: Vec<String> = demandes().iter().filter(|x| x.muet).map(|x| x.dossier.clone()).collect();
    connus().iter().filter_map(|c| {
        let depots: Vec<_> = c.depots.iter().filter(|d| d.etat != "local" && d.commits.unwrap_or(0) + d.retard + d.modifs > 0).collect();
        let total = |f: fn(&Depot) -> i64| depots.iter().map(|d| f(d)).sum::<i64>();
        (!depots.is_empty()).then(|| json!({
            "projet": c.nom, "commits": total(|d| d.commits.unwrap_or(0)), "retard": total(|d| d.retard), "modifs": total(|d| d.modifs), "muet": muets.contains(&c.dossier),
            "depots": depots.iter().map(|d| json!({ "nom": d.nom, "branche": d.branche, "commits": d.commits.unwrap_or(0), "copies": d.copies.iter().map(|(b, n)| json!({ "branche": b, "commits": n })).collect::<Vec<_>>(), "retard": d.retard, "modifs": d.modifs })).collect::<Vec<_>>()
        }))
    }).collect()
}

// Une demande explicite de la fiche du projet. Les chemins sont relatifs au dépôt.
// Les séparateurs NUL de Git préservent les espaces, accents et tabulations.
fn fichier_en_cours(ligne: &str) -> Option<Value> {
    let (chemin, etat) = match ligne.as_bytes().first()? {
        b'?' => (ligne.strip_prefix("? ")?, "Nouveau".to_owned()),
        b'u' => (ligne.splitn(11, ' ').nth(10)?, "Conflit".into()),
        b'1' => {
            let chemin = ligne.splitn(9, ' ').nth(8)?;
            let [index, ici] = *ligne.as_bytes().get(2..4)? else { return None };
            let mot = |code| match code {
                b'A' => "Ajouté", b'D' => "Supprimé", b'T' => "Type modifié", _ => "Modifié",
            };
            let etat = match (index, ici) {
                (b'.', _) => mot(ici).to_owned(),
                (_, b'.') => format!("{} · prêt à commiter", mot(index)),
                _ => format!("{} dans l’index · {} ensuite", mot(index), mot(ici).to_lowercase()),
            };
            (chemin, etat)
        }
        _ => return None,
    };
    Some(json!({ "chemin": chemin, "etat": etat }))
}

fn derniers_commits(d: &str, revisions: &str, limite: usize, etat: &str) -> Option<(Vec<Value>, bool)> {
    // %ct est la date du commit, jamais celle de son envoi.
    let texte = commande_git(d, &["log", "-z", "--no-show-signature", "--no-notes", "--no-patch",
        "--pretty=tformat:%H%x00%ct%x00%an%x00%s", &format!("--max-count={}", limite + 1), revisions, "--"], 5)?;
    let mut champs = texte.split_terminator('\0');
    let mut liste = vec![];
    while let Some(sha) = champs.next() {
        if liste.len() == limite { return Some((liste, true)); }
        let t = champs.next()?.parse::<i64>().ok()?.checked_mul(1000)?;
        let auteur = js::debut(champs.next()?, 120);
        let titre = js::debut(champs.next()?, 240);
        liste.push(json!({ "sha": sha, "titre": titre, "t": t, "auteur": auteur, "etat": etat }));
    }
    Some((liste, false))
}

fn historique_de(projet: &str, d: &str, fiche: &mut Value) -> Result<(), &'static str> {
    let statut = commande_git(d, &["status", "--porcelain=v2", "-z", "--branch", "--no-ahead-behind",
        "--no-renames", "--untracked-files=all"], 10).ok_or("Git n’a pas pu lire les fichiers.")?;
    let champ = |k: &str| statut.split('\0').find_map(|l| l.strip_prefix(k));
    let branche = champ("# branch.head ").filter(|b| *b != "(detached)").unwrap_or_default();
    let suivi = champ("# branch.upstream ").unwrap_or_default();
    fiche["branche"] = json!(branche);
    fiche["suivi"] = json!(suivi);
    let mut modifs = statut.split('\0').filter_map(fichier_en_cours);
    fiche["modifs"] = modifs.by_ref().take(50).collect();
    fiche["plusModifs"] = json!(modifs.next().is_some());

    let tete = champ("# branch.oid ").ok_or("Branche illisible.")?;
    if tete == "(initial)" { return Ok(()); }
    if !tete.bytes().all(|b| b.is_ascii_hexdigit()) { return Err("Révision illisible."); }
    let (commits, plus) = derniers_commits(d, tete, 15, "inconnu").ok_or("Historique illisible.")?;
    fiche["commits"] = Value::Array(commits);
    fiche["plusCommits"] = json!(plus);
    if suivi.is_empty() { return Ok(()); }

    // Aucun contact réseau. Vérifier la branche suivie et figer sa révision pour
    // les deux comparaisons, même si une récupération se termine entre les deux.
    let erreur = "Branche distante non vérifiée.";
    let nom = commande_git(d, &["rev-parse", "--symbolic-full-name", "--verify", "@{upstream}"], 3).ok_or(erreur)?;
    if nom.trim().strip_prefix("refs/remotes/") != Some(suivi) { return Err(erreur); }
    let revision = commande_git(d, &["rev-parse", "--verify", nom.trim()], 3).ok_or(erreur)?;
    let distant = revision.trim();
    if demandes().iter().find(|r| r.dossier == projet).is_some_and(|r| {
        r.prochaine <= js::maintenant() || !r.verifies.iter().any(|(chemin, branche, sha)| chemin == d && branche == suivi && sha == distant)
    }) { return Err(erreur); }
    // Une seule comparaison, y compris si des commits d'autres auteurs ou
    // d'autres branches s'intercalent dans l'historique après une fusion.
    let locaux = commande_git(d, &["rev-list", "--max-count=1001", &format!("{distant}..{tete}"), "--"], 5).ok_or(erreur)?;
    let complets = locaux.lines().count() <= 1000;
    for c in fiche["commits"].as_array_mut().ok_or(erreur)? {
        if locaux.lines().any(|sha| c["sha"] == sha) { c["etat"] = json!("local"); }
        else if complets { c["etat"] = json!("envoye"); }
    }
    let (entrants, plus) = derniers_commits(d, &format!("{tete}..{distant}"), 10, "entrant").ok_or(erreur)?;
    fiche["entrants"] = Value::Array(entrants);
    fiche["plusEntrants"] = json!(plus);
    Ok(())
}

pub fn historique_git(dossier: &str) -> Value {
    depots_de(dossier).into_iter().map(|d| {
        let mut fiche = json!({ "nom": js::nom_de(&d), "branche": "", "suivi": "",
            "modifs": [], "commits": [], "entrants": [], "plusModifs": false, "plusCommits": false, "plusEntrants": false });
        if let Err(e) = historique_de(dossier, &d, &mut fiche) { fiche["erreur"] = json!(e); }
        fiche
    }).collect()
}

#[derive(Debug, Clone, PartialEq)]
pub struct Commit {
    pub t: i64,
    pub titre: String,
}
impl Commit {
    pub fn json(&self) -> Value { json!({ "t": self.t, "titre": self.titre }) }
}
/// Les commits de l'utilisateur entre deux dates, toutes branches locales confondues. Ceux des collègues, récupérés avec la branche, n'y sont pas.
pub fn commits_de(dossier: &str, de: i64, a: i64) -> Vec<Commit> {
    let iso = |t: i64| DateTime::from_timestamp_millis(t).unwrap_or_default().to_rfc3339_opts(SecondsFormat::Millis, true);
    let (depuis, avant) = (format!("--since={}", iso(de)), format!("--until={}", iso(a)));
    let lire = |d: &str| -> Option<Vec<Commit>> {
        let moi = js::net(&git(d, &["config", "user.email"])?).to_lowercase();
        if moi.is_empty() { return None; }
        let s = git(d, &["log", "--branches", "--no-merges", &depuis, &avant, "--format=%ct%x09%ae%x09%s"])?;
        Some(s.split('\n').filter_map(|l| {
            let mut m = l.split('\t');
            let (t, qui) = (m.next()?, m.next()?);
            (qui.to_lowercase() == moi).then(|| Commit { t: t.parse::<i64>().unwrap_or(0) * 1000, titre: js::debut(&m.collect::<Vec<_>>().join(" "), 160).into() })
        }).collect())
    };
    let depots = depots_de(dossier);
    let mut l: Vec<Commit> = std::thread::scope(|s| depots.iter().map(|d| s.spawn(|| lire(d))).collect::<Vec<_>>().into_iter().filter_map(|f| f.join().ok().flatten()).flatten().collect());
    l.sort_by_key(|c| -c.t);
    l
}

#[cfg(test)]
mod essais {
    use super::*;
    const T: i64 = 1_700_000_000_000;

    #[test]
    fn historique_git_fichiers_et_commits_sans_contact_distant() {
        let base = std::env::temp_dir().join(format!("historique-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&base).unwrap();
        let d = base.to_str().unwrap();
        let git = |args: &[&str]| {
            let r = Command::new("git").args(["-C", d, "-c", "commit.gpgsign=false",
                "-c", "user.name=Essai", "-c", "user.email=essai@exemple.test"]).args(args)
                .env("GIT_CONFIG_GLOBAL", base.join("aucun")).env("GIT_CONFIG_NOSYSTEM", "1")
                .creation_flags(SANS_FENETRE).output().unwrap();
            assert!(r.status.success(), "{args:?} : {}", String::from_utf8_lossy(&r.stderr));
        };
        assert_eq!(historique_git(d), json!([]));
        git(&["init", "-b", "main"]);
        let voir = || historique_git(d)[0].take();
        let ecrire = |f: &str, t: &str| std::fs::write(base.join(f), t).unwrap();
        ecrire("déjà là.txt", "a");
        git(&["add", "."]);
        ecrire("déjà là.txt", "b");
        std::fs::create_dir(base.join("autre dossier")).unwrap();
        ecrire("autre dossier/nouveau.txt", "c");
        let vide = voir();
        assert_eq!(vide["branche"], "main");
        assert_eq!(vide["commits"], json!([]));
        assert!(vide.get("erreur").is_none());
        assert_eq!(vide["modifs"], json!([
            {"chemin":"déjà là.txt", "etat":"Ajouté dans l’index · modifié ensuite"},
            {"chemin":"autre dossier/nouveau.txt", "etat":"Nouveau"}
        ]));
        git(&["commit", "-am", "Base", "--author", "Alice <alice@exemple.test>"]);
        let seul = voir();
        assert_eq!(seul["commits"][0]["etat"], "inconnu");
        assert_eq!(seul["commits"][0]["auteur"], "Alice");
        assert_eq!(seul["commits"][0]["sha"].as_str().unwrap().len(), 40);
        assert!(seul["commits"][0]["t"].as_i64().unwrap() > 1_000_000_000_000);
        // Simuler le dernier état connu du serveur avec une référence locale.
        git(&["remote", "add", "origin", "../inexistant"]);
        git(&["checkout", "-b", "autre"]);
        for i in 1..=11 { git(&["commit", "--allow-empty", "-m", &format!("En ligne {i}")]); }
        git(&["update-ref", "refs/remotes/origin/main", "HEAD"]);
        git(&["checkout", "main"]);
        git(&["branch", "--set-upstream-to=origin/main"]);
        git(&["commit", "--allow-empty", "-m", "Ici"]);
        let fiche = voir();
        assert_eq!(fiche["suivi"], "origin/main");
        assert_eq!(fiche["commits"][0]["etat"], "local");
        assert_eq!(fiche["commits"][1]["etat"], "envoye");
        assert_eq!(fiche["commits"][1]["auteur"], "Alice");
        assert_eq!(fiche["entrants"][0]["titre"], "En ligne 11");
        assert_eq!(fiche["entrants"][0]["etat"], "entrant");
        assert_eq!(fiche["entrants"].as_array().unwrap().len(), 10);
        assert_eq!(fiche["plusEntrants"], true);
        assert_eq!(fiche["plusCommits"], false);
        git(&["merge", "--no-edit", "autre"]);
        for i in 1..=2 { git(&["commit", "--allow-empty", "-m", &format!("Suite {i}")]); }
        for i in 0..50 { ecrire(&format!("fichier {i}"), "test"); }
        let longue = voir();
        assert_eq!(longue["modifs"].as_array().unwrap().len(), 50);
        assert_eq!(longue["plusModifs"], true);
        assert_eq!(longue["commits"].as_array().unwrap().len(), 15);
        assert_eq!(longue["plusCommits"], true);
        assert_eq!(longue["entrants"], json!([]));
        let _ = std::fs::remove_dir_all(&base);
    }

    #[test]
    fn seulement_les_projets_qui_ont_des_commits_a_envoyer_depots_cote_a_cote() {
        let base = std::env::temp_dir().join(format!("git-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&base).unwrap();
        let ici = |n: &str| base.join(n).to_string_lossy().into_owned();
        let d = base.to_string_lossy().into_owned();
        let git = |ou: &str, args: &[&str]| {
            let r = Command::new("git").args(["-C", ou, "-c", "commit.gpgsign=false"]).args(args).env("GIT_CONFIG_GLOBAL", ici("aucun")).env("GIT_CONFIG_NOSYSTEM", "1").output().unwrap();
            assert!(r.status.success(), "{args:?} : {}", String::from_utf8_lossy(&r.stderr));
        };
        for n in ["un", "deux"] {
            std::fs::create_dir(ici(n)).unwrap();
            git(&ici(n), &["init", "-b", "main"]);
            git(&ici(n), &["config", "user.email", "moi@exemple.test"]);
            git(&ici(n), &["config", "user.name", "Moi"]);
            std::fs::write(base.join(n).join("a.txt"), "a").unwrap();
            git(&ici(n), &["add", "."]);
            git(&ici(n), &["commit", "-m", &format!("Ajoute {n}")]);
        }
        git(&ici("deux"), &["commit", "--allow-empty", "--author", "Autre <autre@exemple.test>", "-m", "D'un collègue"]);
        let mut noms: Vec<_> = depots_de(&d).iter().map(|d| js::nom_de(d).to_string()).collect();
        noms.sort();
        assert_eq!(noms, ["deux", "un"]);
        std::fs::create_dir(ici("rien")).unwrap();
        let voir = |t: i64| {
            relever_git(&[("Demo", d.clone()), ("Seul", ici("deux")), ("Sans", ici("rien"))].map(|(nom, dossier)| Projet { nom: nom.into(), dossier }), t);
            etats_git()
        };
        let un = ici("un");
        assert_eq!(voir(T), json!([])); // sans dépôt distant ou sans Git : absent
        let dossiers = dossiers_git();
        assert_eq!(dossiers[0]["depots"].as_array().unwrap().len(), 2);
        assert_eq!(dossiers[1]["depots"][0]["etat"], "local");
        assert_eq!(dossiers[2], json!({"projet":"Sans","depots":[]}));
        git(&d, &["init", "--bare", "distant.git"]);
        git(&un, &["remote", "add", "origin", &ici("distant.git")]);
        assert_eq!(voir(T + 1), json!([{ "projet": "Demo", "commits": 1, "retard": 0, "modifs": 0, "muet": false, "depots": [{ "nom": "un", "branche": "main", "commits": 1, "copies": [], "retard": 0, "modifs": 0 }] }])); // jamais envoyée ; le dépôt sans distant n'est pas listé
        git(&un, &["push", "origin", "main"]);
        assert_eq!(voir(T + 2), json!([])); // tout est envoyé : absent, sans attendre
        assert_eq!(dossier_git(&un, &etat_de(&un), None)["etat"], "sans_suivi");
        git(&un, &["commit", "--allow-empty", "-m", "Ajoute encore"]);
        assert_eq!(voir(T + 3)[0]["commits"], 1);
        git(&un, &["pack-refs", "--all"]);
        git(&un, &["commit", "--allow-empty", "-m", "Ajoute enfin"]);
        assert_eq!(voir(T + 4)[0]["commits"], 2); // branches rangées dans un seul fichier
        git(&un, &["checkout", "-b", "autre", "origin/main"]);
        assert_eq!(voir(T + 5), json!([])); // seule la branche ouverte compte
        git(&un, &["checkout", "main"]);
        let copie = ici("copie");
        git(&un, &["worktree", "add", "-b", "cote", &copie, "origin/main"]);
        let calme = empreinte(&copie);
        assert_eq!(calme, empreinte(&copie));
        git(&copie, &["commit", "--allow-empty", "-m", "Ajoute à côté"]);
        assert_ne!(calme, empreinte(&copie)); // une copie de travail ouverte comme projet
        git(&un, &["push", "origin", "main"]);
        let e = voir(T + 2 * MIN);
        assert_eq!((&e[0]["commits"], &e[0]["depots"][0]["copies"]), (&json!(1), &json!([{ "branche": "cote", "commits": 1 }]))); // une copie de travail compte avec son dépôt
        let now = js::maintenant();
        let mut titres: Vec<_> = commits_de(&d, now - 60 * MIN, now + 60 * MIN).into_iter().map(|c| c.titre).collect();
        titres.sort();
        assert_eq!(titres, ["Ajoute deux", "Ajoute encore", "Ajoute enfin", "Ajoute un", "Ajoute à côté"]);
        let _ = std::fs::remove_dir_all(&base);
    }

    /// Une seule lecture donne les mêmes nombres que Git interrogé copie par copie, fusions comprises.
    #[test]
    fn les_copies_de_travail_se_comptent_en_une_lecture() {
        let base = std::env::temp_dir().join(format!("git-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&base).unwrap();
        let ici = |n: &str| base.join(n).to_string_lossy().into_owned();
        let git = |ou: &str, args: &[&str]| {
            let r = Command::new("git").args(["-C", ou, "-c", "commit.gpgsign=false", "-c", "user.name=Moi", "-c", "user.email=moi@exemple.test"]).args(args).creation_flags(SANS_FENETRE).output().unwrap();
            assert!(r.status.success(), "{args:?} : {}", String::from_utf8_lossy(&r.stderr));
        };
        let commit = |ou: &str, titre: &str| git(ou, &["commit", "--allow-empty", "-m", titre]);
        let (d, un) = (base.to_string_lossy().into_owned(), ici("un"));
        git(&d, &["init", "--bare", "-b", "main", "distant.git"]);
        git(&d, &["init", "-b", "main", "un"]);
        git(&un, &["remote", "add", "origin", &ici("distant.git")]);
        assert_eq!((etat_de(&un).commits, etat_de(&un).copies), (None, vec![])); // aucun commit
        commit(&un, "Un");
        assert_eq!(etat_de(&un).commits, Some(1)); // rien n'a encore été envoyé
        git(&un, &["push", "origin", "main"]);
        for n in ["calme", "seule", "suite", "envoyee", "fusion"] { git(&un, &["worktree", "add", "-b", n, &ici(n)]); }
        for t in ["A", "B"] { commit(&ici("seule"), t); }
        git(&ici("suite"), &["merge", "--ff-only", "seule"]); // partage deux commits avec « seule »
        commit(&ici("suite"), "C");
        commit(&ici("envoyee"), "D");
        git(&ici("envoyee"), &["push", "origin", "envoyee"]);
        commit(&un, "E");
        commit(&ici("fusion"), "F");
        git(&ici("fusion"), &["merge", "--no-ff", "--no-edit", "suite", "main", "envoyee"]);
        git(&ici("calme"), &["checkout", "--detach", "seule"]);
        let e = etat_de(&un);
        let mut attendues = vec![];
        for n in ["calme", "seule", "suite", "envoyee", "fusion"] {
            let tete = super::git(&ici(n), &["rev-parse", "HEAD"]).unwrap();
            let c = compter(&un, &[tete.trim(), "--not", "HEAD", "--remotes"]).unwrap();
            if c > 0 { attendues.push((if n == "calme" { "copie sans branche" } else { n }.to_string(), c)); }
        }
        let mut copies = e.copies.clone();
        copies.sort();
        attendues.sort();
        assert_eq!(copies, attendues);
        assert_eq!(copies.iter().map(|c| c.1).collect::<Vec<_>>(), [2, 5, 2, 3]);
        assert_eq!(e.commits, compter(&un, &["HEAD", "seule", "suite", "fusion", "--not", "--remotes"]));
        assert_eq!(e.commits, Some(6)); // un commit partagé ne compte qu'une fois
        let _ = std::fs::remove_dir_all(&base);
    }

    #[test]
    fn un_retard_se_voit_sans_rien_demander_et_se_rattrape_sans_ecraser() {
        let base = std::env::temp_dir().join(format!("git-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&base).unwrap();
        let ici = |n: &str| base.join(n).to_string_lossy().into_owned();
        let git = |ou: &str, args: &[&str]| {
            let r = Command::new("git").args(["-C", ou, "-c", "commit.gpgsign=false", "-c", "user.name=Moi", "-c", "user.email=moi@exemple.test"]).args(args).output().unwrap();
            assert!(r.status.success(), "{args:?} : {}", String::from_utf8_lossy(&r.stderr));
        };
        let ecrire = |ou: &str, f: &str, t: &str| std::fs::write(base.join(ou).join(f), t).unwrap();
        let (d, autre, mien) = (base.to_string_lossy().into_owned(), ici("autre"), ici("mien"));
        git(&d, &["init", "--bare", "-b", "main", "distant.git"]);
        git(&d, &["clone", "-q", &ici("distant.git"), "autre"]);
        git(&autre, &["checkout", "-B", "main"]);
        ecrire("autre", "a.txt", "1");
        ecrire("autre", "b.txt", "1");
        git(&autre, &["add", "."]);
        git(&autre, &["commit", "-m", "Un"]);
        git(&autre, &["push", "-u", "origin", "main"]);
        git(&d, &["clone", "-q", &ici("distant.git"), "mien"]);
        ecrire("autre", "a.txt", "2");
        git(&autre, &["commit", "-am", "Deux"]);
        git(&autre, &["push"]);
        let p = [Projet { nom: "Mien".into(), dossier: mien.clone() }];
        let etat = || { let e = etat_de(&mien); (e.commits, e.retard, e.modifs) };
        let fiche = || {
            let e = etat_de(&mien);
            dossier_git(&mien, &e, demandes().iter().find(|x| x.dossier == mien))
        };
        assert_eq!(etat(), (Some(0), 0, 0)); // rien n'a encore été demandé
        assert_eq!(fiche()["etat"], "inconnu");
        recuperer(&p, T);
        assert_eq!(etat(), (Some(0), 1, 0));
        assert_eq!(fiche(), json!({"nom":"mien","branche":"main","suivi":"origin/main",
            "retard":1,"avance":0,"modifs":0,"etat":"retard"}));
        assert_eq!(std::fs::read_to_string(base.join("mien/a.txt")).unwrap(), "1"); // les fichiers n'ont pas bougé
        assert_eq!(retard(&mien).unwrap()["avancer"], true);
        let lien = ici("lien"); // le même projet, ouvert par une jonction
        assert!(Command::new("cmd").args(["/d", "/c", "mklink", "/J", &lien, &mien]).stdout(Stdio::null()).status().unwrap().success());
        assert_eq!(retard(&lien).expect("un projet ouvert par un autre chemin")["avancer"], true);
        std::fs::remove_dir(&lien).unwrap();
        ecrire("mien", "a.txt", "à moi");
        assert_eq!(etat(), (Some(0), 1, 1));
        git(&mien, &["config", "merge.autoStash", "true"]); // même ainsi, rien n'est mis de côté
        assert!(avancer(&mien).unwrap_err().contains("a.txt a changé ici"));
        assert_eq!(std::fs::read_to_string(base.join("mien/a.txt")).unwrap(), "à moi");
        git(&mien, &["checkout", "a.txt"]);
        // Un fichier ignoré ici, mais ajouté là-bas : Git l'écraserait sans rien dire.
        ecrire("autre", "secret.txt", "là-bas");
        git(&autre, &["add", "."]);
        git(&autre, &["commit", "-m", "Secret"]);
        git(&autre, &["push"]);
        recuperer(&p, T + 5 * MIN);
        ecrire("mien", ".git/info/exclude", "secret.txt\n");
        ecrire("mien", "secret.txt", "à moi");
        assert!(avancer(&mien).unwrap_err().contains("secret.txt a changé ici"));
        assert_eq!(std::fs::read_to_string(base.join("mien/secret.txt")).unwrap(), "à moi");
        std::fs::remove_file(base.join("mien/secret.txt")).unwrap();
        // Une autre branche ne bouge jamais d'ici, même sans commit à elle.
        git(&mien, &["checkout", "-q", "-b", "essai"]);
        assert_eq!(retard(&mien).unwrap()["avancer"], false);
        assert!(avancer(&mien).unwrap_err().contains("demande une fusion"));
        git(&mien, &["checkout", "-q", "main"]);
        git(&mien, &["branch", "-q", "-D", "essai"]);
        ecrire("mien", "b.txt", "à moi");
        avancer(&mien).unwrap(); // un fichier modifié que la mise à jour ne touche pas ne gêne pas
        assert!(retard(&mien).is_none());
        assert!(avancer(&mien).unwrap_err().contains("déjà à jour"));
        assert_eq!(etat(), (Some(0), 0, 1));
        assert_eq!(fiche()["etat"], "a_jour"); // les modifications restent indiquées à part
        assert_eq!(fiche()["modifs"], 1);
        assert_eq!(std::fs::read_to_string(base.join("mien/b.txt")).unwrap(), "à moi");
        git(&autre, &["commit", "--allow-empty", "-m", "Trois"]);
        git(&autre, &["push"]);
        git(&mien, &["commit", "-am", "À moi"]);
        recuperer(&p, T + 6 * MIN);
        assert_eq!(etat(), (Some(1), 0, 0)); // pas plus d'une demande toutes les cinq minutes
        assert_eq!(fiche()["etat"], "avance");
        recuperer(&p, T + 10 * MIN);
        assert_eq!(etat(), (Some(1), 1, 0));
        assert_eq!(fiche()["etat"], "diverge");
        assert_eq!(retard(&mien).unwrap()["avancer"], false);
        assert!(avancer(&mien).unwrap_err().contains("demande une fusion"));
        // Le fetch réussit mais n'annonce plus main. L'ancienne référence locale ne suffit pas.
        git(&ici("distant.git"), &["branch", "-m", "main", "renommee"]);
        recuperer(&p, T + 15 * MIN);
        assert!(demandes().iter().any(|x| x.dossier == mien && !x.muet));
        assert_eq!(fiche()["etat"], "inconnu");
        git(&mien, &["remote", "set-url", "origin", &ici("absent.git")]);
        recuperer(&p, T + 20 * MIN);
        assert!(demandes().iter().any(|x| x.dossier == mien && x.muet)); // le dépôt distant se tait
        assert_eq!(fiche()["etat"], "inconnu");
        let _ = std::fs::remove_dir_all(&base);
    }
}
