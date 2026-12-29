//! Où en est Git, par projet : à envoyer, à récupérer, pas encore commité. Sans jamais bloquer un agent qui s'en sert.
//! Le suivi récupère les nouveautés et peut avancer la branche ouverte sur un clic.
//! La préparation locale des versions réutilise le lanceur Git silencieux.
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
    let avancer = lire(&["rev-parse", "--symbolic-full-name", "@{upstream}"]).is_some_and(|u| u.trim() == nom) && lire(&["rev-list", "--count", &format!("{cible}..HEAD")]).is_some_and(|n| n.trim() == "0");
    (manque > 0).then(|| json!({ "reference": reference, "manque": manque, "avancer": avancer, "courant": courant, "copies": copies }))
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
}
#[derive(Debug, Clone, PartialEq)]
pub struct Projet {
    pub nom: String,
    pub dossier: String,
}
fn compter(d: &str, args: &[&str]) -> Option<i64> { git(d, &[&["rev-list", "--count"][..], args].concat()).and_then(|n| js::net(&n).parse().ok()) }
/// Les commits qu'aucun dépôt distant n'a, sur la branche ouverte et dans les copies de travail : une branche jamais envoyée compte aussi, un commit partagé une seule fois.
fn etat_de(d: &str) -> Depot {
    let distant = git(d, &["remote"]).is_some_and(|r| !js::net(&r).is_empty());
    let (mut commits, mut copies) = (None, vec![]);
    if distant {
        let liste = git(d, &["worktree", "list", "--porcelain", "-z"]).unwrap_or_default();
        let mut tetes = vec!["HEAD"];
        for bloc in liste.split("\0\0").skip(1) { // la première est le dépôt lui-même
            let champ = |k: &str| bloc.split('\0').find_map(|l| l.strip_prefix(k));
            let Some(tete) = champ("HEAD ").filter(|h| h.bytes().any(|c| c != b'0')) else { continue };
            let Some(n) = compter(d, &[tete, "--not", "HEAD", "--remotes"]).filter(|n| *n > 0) else { continue };
            tetes.push(tete);
            copies.push((champ("branch refs/heads/").unwrap_or("copie sans branche").to_string(), n));
        }
        commits = compter(d, &[&tetes[..], &["--not", "--remotes"]].concat());
    }
    Depot {
        nom: js::nom_de(d).into(),
        branche: git(d, &["branch", "--show-current"]).map_or(String::new(), |b| js::net(&b).into()),
        commits,
        copies,
        retard: if distant { compter(d, &["HEAD..@{upstream}"]).unwrap_or(0) } else { 0 },
        modifs: if distant { git(d, &["status", "--porcelain", "--no-renames"]).map_or(0, |s| s.lines().count() as i64) } else { 0 },
    }
}

/// Quand redemander à chaque projet, et si son dépôt distant s'est tu la dernière fois.
static DEMANDES: Mutex<Vec<(String, i64, bool)>> = Mutex::new(vec![]);
fn demandes() -> std::sync::MutexGuard<'static, Vec<(String, i64, bool)>> { DEMANDES.lock().unwrap_or_else(|e| e.into_inner()) }
/// Demande aux dépôts distants ce qu'ils ont de nouveau, toutes les cinq minutes, un à la fois. Ni les fichiers ni les branches locales ne bougent, et aucun mot de passe n'est demandé. `relever_git` voit ensuite la différence.
pub fn recuperer(projets: &[Projet], now: i64) {
    static EN_COURS: Mutex<()> = Mutex::new(());
    let _temoin = match EN_COURS.try_lock() { Ok(t) => t, Err(TryLockError::Poisoned(t)) => t.into_inner(), Err(TryLockError::WouldBlock) => return };
    demandes().retain(|x| projets.iter().any(|p| p.dossier == x.0));
    for p in projets {
        if demandes().iter().any(|x| x.0 == p.dossier && now < x.1) { continue; }
        let mut muet = false;
        for d in depots_de(&p.dossier) {
            if git(&d, &["remote"]).is_none_or(|r| js::net(&r).is_empty()) { continue; }
            muet |= commande_git(&d, &["-c", "credential.interactive=false", "fetch", "--quiet", "--no-tags", "--no-recurse-submodules", "--no-auto-maintenance", "--no-write-fetch-head"], 120).is_none();
        }
        let mut l = demandes();
        l.retain(|x| x.0 != p.dossier);
        l.push((p.dossier.clone(), now + if muet { 15 } else { 5 } * MIN, muet));
    }
}
/// Avance la branche ouverte de chaque dépôt en retard jusqu'à ce que le dépôt distant a déjà donné. Jamais de fusion ni d'écrasement : Git refuse si un fichier modifié ici change aussi là-bas. Pas de délai : l'interrompre laisserait des fichiers à moitié posés.
pub fn avancer(dossier: &str) -> Result<(), String> {
    static UN_SEUL: Mutex<()> = Mutex::new(());
    let _garde = UN_SEUL.lock().unwrap_or_else(|e| e.into_inner());
    for d in &depots_de(dossier) {
        if compter(d, &["HEAD..@{upstream}"]).unwrap_or(0) == 0 { continue; }
        let nom = js::nom_de(d);
        if compter(d, &["@{upstream}..HEAD"]) != Some(0) { return Err(format!("{nom} a aussi des commits à envoyer : il faut fusionner. Demande-le à un agent.")); }
        let fait = Command::new("git").args(["-C", d, "merge", "--ff-only", "--quiet", "@{upstream}"]).env("GIT_TERMINAL_PROMPT", "0").env("GCM_INTERACTIVE", "never").stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::null()).creation_flags(SANS_FENETRE).status();
        if fait.is_ok_and(|s| s.success()) { continue; }
        let noms = |args: &[&str]| -> Vec<String> { git(d, args).unwrap_or_default().split('\0').filter(|f| !f.is_empty()).map(String::from).collect() };
        let arrivent = noms(&["diff", "--name-only", "--no-renames", "-z", "HEAD", "@{upstream}"]);
        let mut genes = noms(&["diff", "--name-only", "--no-renames", "-z", "HEAD"]);
        genes.extend(noms(&["ls-files", "--others", "--exclude-standard", "-z"]));
        genes.retain(|f| arrivent.contains(f));
        return Err(match genes.len() {
            0 => format!("Git n'a pas pu mettre {nom} à jour. Un fichier est peut-être ouvert, ou un agent se sert de Git. Réessaie."),
            n => format!("Rien n'a changé dans {nom} : {}{} ici sans commit, et la mise à jour y touche aussi. Fais commiter ce travail d'abord.", genes[0], if n > 1 { format!(" et {} autre{} sont modifiés", n - 1, if n > 2 { "s" } else { "" }) } else { " est modifié".into() }),
        });
    }
    Ok(())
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
        let c = Connu { nom: p.nom.clone(), dossier: p.dossier.clone(), t: now, pause: MIN.max(20 * debut.elapsed().as_millis() as i64), vus, depots };
        let mut l = connus();
        match l.iter_mut().find(|x| x.nom == p.nom) { Some(x) => { change |= x.depots != c.depots; *x = c } None => { change = true; l.push(c) } }
    }
    change
}
/// Seulement les projets, et leurs dépôts, qui ont quelque chose à envoyer, à récupérer ou à commiter : `[{ projet, commits, retard, modifs, muet, depots: [{ nom, branche, commits, copies, retard, modifs }] }]`.
pub fn etats_git() -> Value {
    let muets: Vec<String> = demandes().iter().filter(|x| x.2).map(|x| x.0.clone()).collect();
    connus().iter().filter_map(|c| {
        let depots: Vec<_> = c.depots.iter().filter(|d| d.commits.unwrap_or(0) + d.retard + d.modifs > 0).collect();
        let total = |f: fn(&Depot) -> i64| depots.iter().map(|d| f(d)).sum::<i64>();
        (!depots.is_empty()).then(|| json!({
            "projet": c.nom, "commits": total(|d| d.commits.unwrap_or(0)), "retard": total(|d| d.retard), "modifs": total(|d| d.modifs), "muet": muets.contains(&c.dossier),
            "depots": depots.iter().map(|d| json!({ "nom": d.nom, "branche": d.branche, "commits": d.commits.unwrap_or(0), "copies": d.copies.iter().map(|(b, n)| json!({ "branche": b, "commits": n })).collect::<Vec<_>>(), "retard": d.retard, "modifs": d.modifs })).collect::<Vec<_>>()
        }))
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
        assert_eq!(voir(T + 1), json!([{ "projet": "Demo", "commits": 1, "retard": 0, "modifs": 0, "muet": false, "depots": [{ "nom": "un", "branche": "main", "commits": 1, "copies": [], "retard": 0, "modifs": 0 }] }])); // jamais envoyée ; le dépôt sans distant n'est pas listé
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
        git(&un, &["push", "origin", "main"]);
        let e = voir(T + 2 * MIN);
        assert_eq!((&e[0]["commits"], &e[0]["depots"][0]["copies"]), (&json!(1), &json!([{ "branche": "cote", "commits": 1 }]))); // une copie de travail compte avec son dépôt
        let now = js::maintenant();
        let mut titres: Vec<_> = commits_de(&d, now - 60 * MIN, now + 60 * MIN).into_iter().map(|c| c.titre).collect();
        titres.sort();
        assert_eq!(titres, ["Ajoute deux", "Ajoute encore", "Ajoute enfin", "Ajoute un", "Ajoute à côté"]);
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
        assert_eq!(etat(), (Some(0), 0, 0)); // rien n'a encore été demandé
        recuperer(&p, T);
        assert_eq!(etat(), (Some(0), 1, 0));
        assert_eq!(std::fs::read_to_string(base.join("mien/a.txt")).unwrap(), "1"); // les fichiers n'ont pas bougé
        assert_eq!(retard(&mien).unwrap()["avancer"], true);
        let lien = ici("lien"); // le même projet, ouvert par une jonction
        assert!(Command::new("cmd").args(["/d", "/c", "mklink", "/J", &lien, &mien]).stdout(Stdio::null()).status().unwrap().success());
        assert_eq!(retard(&lien).expect("un projet ouvert par un autre chemin")["avancer"], true);
        std::fs::remove_dir(&lien).unwrap();
        ecrire("mien", "a.txt", "à moi");
        assert_eq!(etat(), (Some(0), 1, 1));
        assert!(avancer(&mien).unwrap_err().contains("a.txt est modifié ici"));
        assert_eq!(std::fs::read_to_string(base.join("mien/a.txt")).unwrap(), "à moi");
        git(&mien, &["checkout", "a.txt"]);
        ecrire("mien", "b.txt", "à moi");
        avancer(&mien).unwrap(); // un fichier modifié que la mise à jour ne touche pas ne gêne pas
        assert_eq!(etat(), (Some(0), 0, 1));
        assert_eq!(std::fs::read_to_string(base.join("mien/b.txt")).unwrap(), "à moi");
        git(&autre, &["commit", "--allow-empty", "-m", "Trois"]);
        git(&autre, &["push"]);
        git(&mien, &["commit", "-am", "À moi"]);
        recuperer(&p, T + MIN);
        assert_eq!(etat(), (Some(1), 0, 0)); // pas plus d'une demande toutes les cinq minutes
        recuperer(&p, T + 5 * MIN);
        assert_eq!(etat(), (Some(1), 1, 0));
        assert_eq!(retard(&mien).unwrap()["avancer"], false);
        assert!(avancer(&mien).unwrap_err().contains("fusionner"));
        git(&mien, &["remote", "set-url", "origin", &ici("absent.git")]);
        recuperer(&p, T + 10 * MIN);
        assert!(demandes().iter().any(|x| x.0 == mien && x.2)); // le dépôt distant se tait
        let _ = std::fs::remove_dir_all(&base);
    }
}
