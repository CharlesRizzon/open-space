//! Les commits à envoyer, par projet. Lecture seule, et sans jamais bloquer un agent qui se sert de Git.
use chrono::{DateTime, SecondsFormat};
use serde_json::{Value, json};
use socle::js;
use std::io::Read;
use std::os::windows::process::CommandExt;
use std::path::Path;
use std::process::{Command, Stdio};
use std::sync::{Mutex, TryLockError, mpsc};
use std::time::{Duration, Instant};

const MIN: i64 = 60_000;
const DEPOTS: usize = 12;
const SORTIE_MAX: usize = 32_000_000;
const SANS_FENETRE: u32 = 0x0800_0000; // CREATE_NO_WINDOW

/// La sortie de Git, ou rien s'il échoue, s'il tarde ou s'il en dit trop.
fn git(dossier: &str, args: &[&str]) -> Option<String> {
    let mut p = Command::new("git").args(["--no-optional-locks", "-C", dossier]).args(args).env("GIT_OPTIONAL_LOCKS", "0").env("GIT_TERMINAL_PROMPT", "0").stdin(Stdio::null()).stdout(Stdio::piped()).stderr(Stdio::null()).creation_flags(SANS_FENETRE).spawn().ok()?;
    let (sortie, (dire, rendu)) = (p.stdout.take()?, mpsc::channel());
    std::thread::spawn(move || { let mut b = vec![]; let r = sortie.take(SORTIE_MAX as u64 + 1).read_to_end(&mut b); let _ = dire.send(r.map(|_| b)); });
    match rendu.recv_timeout(Duration::from_secs(30)) {
        Ok(Ok(b)) if b.len() <= SORTIE_MAX => p.wait().ok()?.success().then(|| String::from_utf8_lossy(&b).into_owned()),
        _ => { let _ = p.kill(); let _ = p.wait(); None }
    }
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

struct Connu { nom: String, t: i64, pause: i64, depots: Vec<Depot> }
static CONNUS: Mutex<Vec<Connu>> = Mutex::new(vec![]);
fn connus() -> std::sync::MutexGuard<'static, Vec<Connu>> { CONNUS.lock().unwrap_or_else(|e| e.into_inner()) }
/// Un dépôt à la fois, et un projet lent moins souvent. Si un relevé est déjà en cours, rien ne se passe. À lancer dans un fil à part : Git peut prendre son temps.
pub fn relever_git(projets: &[Projet], now: i64) {
    static EN_COURS: Mutex<()> = Mutex::new(()); // un témoin, que personne n'attend
    let _temoin = match EN_COURS.try_lock() { Ok(t) => t, Err(TryLockError::Poisoned(t)) => t.into_inner(), Err(TryLockError::WouldBlock) => return };
    connus().retain(|c| projets.iter().any(|p| p.nom == c.nom));
    for p in projets {
        if connus().iter().any(|c| c.nom == p.nom && now - c.t < c.pause) { continue; }
        let debut = Instant::now();
        let depots = depots_de(&p.dossier).iter().map(|d| etat_de(d)).collect();
        let c = Connu { nom: p.nom.clone(), t: now, pause: MIN.max(20 * debut.elapsed().as_millis() as i64), depots };
        let mut l = connus();
        match l.iter_mut().find(|x| x.nom == p.nom) { Some(x) => *x = c, None => l.push(c) }
    }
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
        assert_eq!(voir(T + 60 * MIN), json!([{ "projet": "Demo", "commits": 1, "depots": [{ "nom": "un", "branche": "main", "commits": 1 }] }])); // jamais envoyée ; le dépôt sans distant n'est pas listé
        git(&un, &["push", "origin", "main"]);
        assert_eq!(voir(T + 120 * MIN), json!([])); // tout est envoyé : absent
        git(&un, &["commit", "--allow-empty", "-m", "Ajoute encore"]);
        assert_eq!(voir(T + 180 * MIN)[0]["commits"], 1);
        let now = js::maintenant();
        let mut titres: Vec<_> = commits_de(&d, now - 60 * MIN, now + 60 * MIN).into_iter().map(|c| c.titre).collect();
        titres.sort();
        assert_eq!(titres, ["Ajoute deux", "Ajoute encore", "Ajoute un"]);
        let _ = std::fs::remove_dir_all(&base);
    }
}
