//! Les commits à envoyer, par projet. Lecture seule, et sans jamais bloquer un agent qui se sert de Git.
use chrono::{DateTime, SecondsFormat};
use serde_json::{Value, json};
use socle::js;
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
fn commande_git(dossier: &str, args: &[&str], secondes: u64) -> Option<String> {
    let mut p = Command::new("git").args(["--no-optional-locks", "-C", dossier]).args(args).env("GIT_OPTIONAL_LOCKS", "0").env("GIT_TERMINAL_PROMPT", "0").env("GIT_NO_LAZY_FETCH", "1").stdin(Stdio::null()).stdout(Stdio::piped()).stderr(Stdio::null()).creation_flags(SANS_FENETRE).spawn().ok()?;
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
        let principal = dossier.eq_ignore_ascii_case(d);
        if !principal && (revision != cible || champ("locked").is_some() || !Path::new(&dossier).starts_with(racine) || !Path::new(&dossier).join(".git").is_file()) { continue; }
        let Ok(reel) = Path::new(&dossier).canonicalize() else { continue };
        if !reel.starts_with(&ici) { continue; }
        let branche = champ("branch refs/heads/").unwrap_or("HEAD détachée");
        let choix = json!({ "branche": branche, "revision": revision, "dossier": dossier, "racine": d, "cible": cible });
        if reel == ici { courant = Some(choix); } else { copies.push(choix); }
    }
    let courant = courant?;
    if courant["revision"] == cible { return None; }
    let manque = lire(&["rev-list", "--count", &format!("HEAD..{cible}")])?.trim().parse::<usize>().ok()?;
    (manque > 0).then(|| json!({ "reference": reference, "manque": manque, "courant": courant, "copies": copies }))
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
}
#[derive(Debug, Clone, PartialEq)]
pub struct Projet {
    pub nom: String,
    pub dossier: String,
}
/// Les commits de la branche ouverte qu'aucun dépôt distant n'a : une branche jamais envoyée compte aussi.
fn etat_de(d: &str) -> Depot {
    let commits = git(d, &["remote"]).filter(|r| !js::net(r).is_empty()).and_then(|_| git(d, &["rev-list", "--count", "HEAD", "--not", "--remotes"])).and_then(|n| js::net(&n).parse().ok());
    Depot { nom: js::nom_de(d).into(), branche: git(d, &["branch", "--show-current"]).map_or(String::new(), |b| js::net(&b).into()), commits }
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

struct Connu { nom: String, t: i64, pause: i64, vus: Vec<(String, u64)>, depots: Vec<Depot> }
static CONNUS: Mutex<Vec<Connu>> = Mutex::new(vec![]);
fn connus() -> std::sync::MutexGuard<'static, Vec<Connu>> { CONNUS.lock().unwrap_or_else(|e| e.into_inner()) }
/// Un projet dont un dépôt vient de changer est relu aussitôt. Les autres le sont de temps en temps, par sécurité, et un projet lent moins souvent. Un dépôt à la fois. Si un relevé est déjà en cours, rien ne se passe. À lancer dans un fil à part : Git peut prendre son temps. Rend vrai si un nombre ou une branche a changé.
pub fn relever_git(projets: &[Projet], now: i64) -> bool {
    static EN_COURS: Mutex<()> = Mutex::new(()); // un témoin, que personne n'attend
    let _temoin = match EN_COURS.try_lock() { Ok(t) => t, Err(TryLockError::Poisoned(t)) => t.into_inner(), Err(TryLockError::WouldBlock) => return false };
    connus().retain(|c| projets.iter().any(|p| p.nom == c.nom));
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
        let c = Connu { nom: p.nom.clone(), t: now, pause: MIN.max(20 * debut.elapsed().as_millis() as i64), vus, depots };
        let mut l = connus();
        match l.iter_mut().find(|x| x.nom == p.nom) { Some(x) => { change |= x.depots != c.depots; *x = c } None => { change = true; l.push(c) } }
    }
    change
}
/// Seulement les projets, et leurs dépôts, qui ont des commits à envoyer : `[{ projet, commits, depots: [{ nom, branche, commits }] }]`.
pub fn etats_git() -> Value {
    connus().iter().filter_map(|c| {
        let depots: Vec<_> = c.depots.iter().filter(|d| d.commits.is_some_and(|n| n != 0)).collect();
        let total: i64 = depots.iter().filter_map(|d| d.commits).sum();
        (total != 0).then(|| json!({ "projet": c.nom, "commits": total, "depots": depots.iter().map(|d| json!({ "nom": d.nom, "branche": d.branche, "commits": d.commits })).collect::<Vec<_>>() }))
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
        git(&d, &["init", "--bare", "distant.git"]);
        git(&un, &["remote", "add", "origin", &ici("distant.git")]);
        assert_eq!(voir(T + 1), json!([{ "projet": "Demo", "commits": 1, "depots": [{ "nom": "un", "branche": "main", "commits": 1 }] }])); // jamais envoyée ; le dépôt sans distant n'est pas listé
        git(&un, &["push", "origin", "main"]);
        assert_eq!(voir(T + 2), json!([])); // tout est envoyé : absent, sans attendre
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
        let now = js::maintenant();
        let mut titres: Vec<_> = commits_de(&d, now - 60 * MIN, now + 60 * MIN).into_iter().map(|c| c.titre).collect();
        titres.sort();
        assert_eq!(titres, ["Ajoute deux", "Ajoute encore", "Ajoute enfin", "Ajoute un", "Ajoute à côté"]);
        let _ = std::fs::remove_dir_all(&base);
    }
}
