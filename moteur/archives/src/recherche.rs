//! Recherche dans les conversations de Claude, de Codex et d'Antigravity. Tourne dans son propre fil, pour ne jamais ralentir le bureau.
//! Les journaux pèsent des gigaoctets, surtout à cause des outils : on n'en garde que ce que l'utilisateur et l'agent se sont écrit, dans un index sur ce PC.
//! L'index suit les journaux : il ne lit que ce qui a été ajouté, et oublie une conversation supprimée.
use crate::semaine::{self, Conversation, resumer};
use crate::{lister, modifie};
use rusqlite::{Connection, OpenFlags, OptionalExtension, Row, params};
use serde_json::{Value, json};
use socle::antigravity::{LIEN, conversations, traduire};
use socle::js::{self, Lire};
use socle::statut::sans_marque;
use socle::journal::{heure, reel, sans_collage, sans_rappels, suite};
use socle::motif;
use std::collections::{HashMap, HashSet};
use std::io::Read;
use std::sync::mpsc::{Receiver, Sender, channel};
use std::sync::{Mutex, MutexGuard};
use std::thread::JoinHandle;

const VERSION: i64 = 1; // à augmenter quand la forme de l'index change : il est alors refait
const BLOC: u64 = 4 * 1024 * 1024;
const LIGNE_MAX: usize = 8 * 1024 * 1024;
const MIN: i64 = 60_000;

// ---------- Ce que voit le serveur ----------
/// Où en est l'index.
#[derive(Debug, Clone, Copy, Default, PartialEq)]
pub struct Etat {
    pub fait: usize,
    pub total: usize,
    pub en_cours: bool,
    pub pret: bool,
}
impl Etat {
    pub fn json(&self) -> Value { json!({ "fait": self.fait, "total": self.total, "enCours": self.en_cours, "pret": self.pret }) }
}
/// Une conversation trouvée, avec son meilleur extrait.
#[derive(Debug, Clone, PartialEq)]
pub struct Trouve {
    pub id: String,
    pub equipe: String,
    pub nom: String,
    pub cwd: String,
    pub qui: String,
    pub t: i64,
    pub n: usize,
    pub extrait: String,
    pub lien: String,
}
#[derive(Debug, Clone, Default)]
pub struct Reponse {
    pub mots: usize,
    pub large: Option<bool>, // aucun message n'a tous les mots : ceux qui en ont au moins un
    pub resultats: Vec<Trouve>,
    pub erreur: Option<String>,
    pub etat: Option<Etat>, // rien si la recherche s'est arrêtée
}
impl Reponse {
    /// Ce que reçoit la page : le projet à la place du dossier, et si la conversation peut s'ouvrir à la place du lien.
    pub fn json(&self, projet: &dyn Fn(&str) -> String) -> Value {
        let l: Vec<Value> = self.resultats.iter().map(|x| json!({ "id": x.id, "equipe": x.equipe, "nom": x.nom, "qui": x.qui, "t": x.t, "n": x.n, "extrait": x.extrait, "projet": projet(&x.cwd), "ouvrable": !x.lien.is_empty() })).collect();
        let Some(etat) = self.etat else { return json!({ "resultats": l, "erreur": self.erreur }) };
        let mut r = json!({ "mots": self.mots });
        if let Some(x) = self.large { r["large"] = x.into(); }
        r["resultats"] = l.into();
        if let Some(e) = &self.erreur { r["conversations"] = json!([]); r["erreur"] = e.as_str().into(); }
        r["etat"] = etat.json();
        r
    }
}
/// Les conversations actives entre deux dates : temps des agents, demandes et pannes.
#[derive(Debug, Clone)]
pub struct Semaine {
    pub conversations: Vec<Conversation>,
    pub etat: Etat,
}

enum Demande {
    Indexer,
    Chercher(String, Sender<Reponse>),
    Semaine(i64, i64, Sender<Result<Semaine, String>>),
    Historique(Sender<Result<Semaine, String>>),
}
#[derive(Default)]
struct Fil { envoi: Option<(Sender<Demande>, JoinHandle<()>)>, indexe: i64 }
/// La recherche, dans son fil. Il démarre à la première demande, et repart s'il s'est arrêté. L'index est remis à jour au plus une fois par minute, à l'occasion d'une demande.
pub struct Chercheur { claude: String, codex: String, donnees: String, fil: Mutex<Fil> }
impl Chercheur {
    pub fn new(claude: &str, codex: &str, donnees: &str) -> Chercheur {
        Chercheur { claude: claude.into(), codex: codex.into(), donnees: donnees.into(), fil: Mutex::default() }
    }
    fn poster(&self, d: Option<Demande>) {
        let mut f: MutexGuard<Fil> = self.fil.lock().unwrap_or_else(|e| e.into_inner());
        if f.envoi.as_ref().is_none_or(|(_, fil)| fil.is_finished()) {
            let (envoi, demandes) = channel();
            let (claude, codex, donnees) = (self.claude.clone(), self.codex.clone(), self.donnees.clone());
            let fil = std::thread::Builder::new().name("recherche".into()).spawn(move || match Index::ouvrir(claude, codex, &donnees, demandes) {
                Ok(mut i) => i.servir(),
                Err(e) => eprintln!("recherche {e}"),
            });
            *f = Fil { envoi: fil.ok().map(|fil| (envoi, fil)), indexe: 0 };
        }
        let now = js::maintenant();
        let indexer = (now - f.indexe > MIN).then_some(Demande::Indexer);
        if indexer.is_some() { f.indexe = now; }
        if let Some((envoi, _)) = &f.envoi { for d in indexer.into_iter().chain(d) { let _ = envoi.send(d); } }
    }
    /// Remet l'index à jour, sans attendre.
    pub fn indexer(&self) { self.poster(None); }
    pub fn chercher(&self, q: &str) -> Reponse {
        let (envoi, reponse) = channel();
        self.poster(Some(Demande::Chercher(q.into(), envoi)));
        reponse.recv().unwrap_or_else(|_| Reponse { erreur: Some(ARRET.into()), ..Default::default() })
    }
    pub fn semaine(&self, de: i64, a: i64) -> Result<Semaine, String> {
        let (envoi, reponse) = channel();
        self.poster(Some(Demande::Semaine(de, a, envoi)));
        reponse.recv().unwrap_or_else(|_| Err(ARRET.into()))
    }
    /// Les conversations non archivées, du dernier échange au plus ancien, sans bilan hebdomadaire.
    pub fn historique(&self) -> Result<Semaine, String> {
        let (envoi, reponse) = channel();
        self.poster(Some(Demande::Historique(envoi)));
        reponse.recv().unwrap_or_else(|_| Err(ARRET.into()))
    }
}
const ARRET: &str = "la recherche s'est arrêtée";

// ---------- L'index ----------
type Resultat<T> = Result<T, Box<dyn std::error::Error>>;
struct Index { db: Connection, claude: String, codex: String, demandes: Receiver<Demande>, etat: Etat, encore: bool }
#[derive(Default)]
struct Journal { id: String, fichier: String, cwd: String, nom: String, taille: u64, maj: f64, compresse: bool }
#[derive(Clone, Default)]
struct Connu { fichier: String, lu: u64, cwd: String, nom: String, maj: i64 }

fn ouvrir_base(fichier: &str) -> rusqlite::Result<Connection> {
    let db = Connection::open(fichier)?;
    db.execute_batch("PRAGMA journal_mode=WAL; PRAGMA synchronous=OFF; PRAGMA busy_timeout=3000")?;
    if db.query_row("PRAGMA user_version", [], |l| l.get::<_, i64>(0))? != VERSION {
        db.execute_batch(&format!("DROP TABLE IF EXISTS journaux; DROP TABLE IF EXISTS messages; DROP TABLE IF EXISTS liens;
      CREATE TABLE journaux(id TEXT PRIMARY KEY, fichier TEXT, lu INTEGER, cwd TEXT, nom TEXT, maj INTEGER);
      CREATE VIRTUAL TABLE messages USING fts5(texte, id UNINDEXED, qui UNINDEXED, t UNINDEXED, tokenize='unicode61 remove_diacritics 2');
      CREATE TABLE liens(fichier TEXT PRIMARY KEY, mtime REAL, cli TEXT, titre TEXT);
      PRAGMA user_version={VERSION}"))?;
    }
    // À part pour garder l’index existant. Une clé désigne le fichier de session de Claude ou l’identifiant Codex.
    db.execute_batch("CREATE TABLE IF NOT EXISTS classement(cle TEXT PRIMARY KEY, archivee INTEGER)")?;
    Ok(db)
}
/// Une colonne qui peut manquer, selon la version de l'app.
fn texte(l: &Row, c: &str) -> String { l.get_ref(c).ok().and_then(|v| v.as_str_or_null().ok().flatten().map(String::from)).unwrap_or_default() }
/// `s.slice(0, n)`, comme SQLite le reçoit de JavaScript : un caractère coupé en deux devient « � ».
fn couper(s: &str, n: usize) -> String {
    let d = js::debut(s, n);
    if d.len() < s.len() && js::longueur(d) < n { format!("{d}\u{fffd}") } else { d.into() }
}
fn equipe_de(id: &str) -> &str { id.split(':').next().unwrap_or("") }

impl Index {
    fn ouvrir(claude: String, codex: String, donnees: &str, demandes: Receiver<Demande>) -> Resultat<Index> {
        std::fs::create_dir_all(donnees)?;
        let fichier = js::joindre(donnees, "recherche.sqlite");
        let db = ouvrir_base(&fichier).or_else(|_| { // index abîmé : on le refait
            for s in ["", "-wal", "-shm"] { let _ = std::fs::remove_file(format!("{fichier}{s}")); }
            ouvrir_base(&fichier)
        })?;
        db.set_prepared_statement_cache_capacity(32);
        Ok(Index { db, claude, codex, demandes, etat: Etat::default(), encore: false })
    }
    fn servir(&mut self) { while let Ok(d) = self.demandes.recv() { self.traiter(d); } }
    /// Répondre à ce qui attend, entre deux blocs.
    fn souffler(&mut self) { while let Ok(d) = self.demandes.try_recv() { self.traiter(d); } }
    fn traiter(&mut self, d: Demande) {
        match d {
            Demande::Indexer if self.etat.en_cours => self.encore = true,
            Demande::Indexer => while { self.indexer(); std::mem::take(&mut self.encore) } {},
            Demande::Chercher(q, r) => { let _ = r.send(Reponse { etat: Some(self.etat), ..self.chercher(&q).unwrap_or_else(|e| Reponse { erreur: Some(e.to_string()), ..Default::default() }) }); }
            Demande::Semaine(de, a, r) => { let _ = r.send(self.semaine(de, a).map(|conversations| Semaine { conversations, etat: self.etat }).map_err(|e| e.to_string())); }
            Demande::Historique(r) => { let _ = r.send(self.historique().map(|conversations| Semaine { conversations, etat: self.etat }).map_err(|e| e.to_string())); }
        }
    }

    // ---------- Quels journaux ----------
    fn journaux_claude(&self) -> std::io::Result<Vec<Journal>> {
        let base = js::joindre(&self.claude, "projects");
        // Un dossier vide confirme la suppression du dernier journal. Une lecture incomplète ne le permet pas.
        let mut liste = vec![];
        for d in std::fs::read_dir(base)? {
            let d = d?;
            if !d.file_type()?.is_dir() { continue; }
            for f in std::fs::read_dir(d.path())? {
                let f = f?;
                let nom = f.file_name();
                if f.file_type()?.is_file() && let Some(n) = nom.to_str().and_then(|n| n.strip_suffix(".jsonl")) {
                    liste.push(Journal { id: format!("claude:{n}"), fichier: f.path().to_string_lossy().into_owned(), ..Default::default() });
                }
            }
        }
        Ok(liste)
    }
    fn journaux_codex(&self) -> rusqlite::Result<Vec<Journal>> { // sans les sous-agents ni le gardien
        let numero = |n: &str| motif!(r"^state_(\d+)\.sqlite$").trouve(n).map(|m| m.t(1).parse::<u64>().unwrap_or(0));
        let Some((_, f)) = lister(&self.codex).into_iter().rev().filter_map(|x| Some((numero(&x.nom)?, x.nom))).max_by_key(|x| x.0) else { return Err(rusqlite::Error::QueryReturnedNoRows) };
        let b = Connection::open_with_flags(js::joindre(&self.codex, &f), OpenFlags::SQLITE_OPEN_READ_ONLY)?;
        b.busy_timeout(std::time::Duration::ZERO)?;
        let mut archivees = HashSet::new();
        let liste = b.prepare("SELECT * FROM threads WHERE source NOT LIKE '%subagent%' AND COALESCE(thread_source, '') <> 'guardian_review'")?.query_map([], |l| {
            let id = format!("codex:{}", texte(l, "id"));
            if l.get::<_, bool>("archived").unwrap_or(false) { archivees.insert(id.clone()); }
            let (nom, titre) = (texte(l, "name"), texte(l, "title"));
            let nom = motif!(r"<([\w-]+)>[\s\S]*?(<\/\1>|$)").remplace(&sans_collage(if nom.is_empty() { &titre } else { &nom }), |_| String::new());
            Ok(Journal { id, fichier: texte(l, "rollout_path"), cwd: texte(l, "cwd"), nom: couper(&js::serrer(&nom), 120), ..Default::default() })
        })?.filter(|j| j.as_ref().map_or(true, |j| !j.fichier.is_empty())).collect::<rusqlite::Result<_>>()?;
        // Seulement après lecture complète de la base, même si les journaux n’ont pas changé.
        let avant = self.db.prepare("SELECT cle FROM classement WHERE cle GLOB 'codex:*'")?.query_map([], |l| l.get(0))?.collect::<rusqlite::Result<HashSet<String>>>()?;
        for id in archivees.difference(&avant) { self.db.prepare_cached("INSERT INTO classement VALUES(?,1)")?.execute([id])?; }
        for id in avant.difference(&archivees) { self.db.prepare_cached("DELETE FROM classement WHERE cle=?")?.execute([id])?; }
        Ok(liste)
    }
    /// L'app Claude range chaque conversation sous un autre nom que celui du journal : c'est ce nom qui permet de l'ouvrir.
    fn lier_claude(&self) -> rusqlite::Result<()> {
        let env = |v: &str| std::env::var(v).ok().filter(|v| !v.is_empty());
        let mut bases: Vec<String> = env("APPDATA").map(|d| js::joindre(&d, "Claude\\claude-code-sessions")).into_iter().collect();
        if let Some(d) = env("LOCALAPPDATA") { let d = js::joindre(&d, "Claude-Data"); bases.extend(lister(&d).iter().map(|x| js::joindre(&d, &format!("{}\\claude-code-sessions", x.nom)))); }
        self.lire_sessions(&bases)
    }
    fn lire_sessions(&self, bases: &[String]) -> rusqlite::Result<()> {
        let mut vu: HashMap<String, Option<f64>> = self.db.prepare("SELECT fichier, CASE WHEN archivee IS NOT NULL THEN mtime END FROM liens LEFT JOIN classement ON cle=fichier")?.query_map([], |l| Ok((l.get(0)?, l.get(1)?)))?.collect::<Result<_, _>>()?;
        let sous = |d: &str| lister(d).into_iter().map(|x| js::joindre(d, &x.nom)).collect::<Vec<_>>();
        for f in bases.iter().flat_map(|b| sous(b)).flat_map(|u| sous(&u)).flat_map(|v| sous(&v)) {
            if !motif!(r"^local_[\w-]+\.json$").test(js::nom_de(&f)) { continue; }
            let date = vu.remove(&f).flatten();
            let Ok(m) = std::fs::metadata(&f).map(|m| modifie(&m)) else { continue };
            if date == Some(m) { continue; }
            let Some(j) = std::fs::read(&f).ok().and_then(|b| js::json(&b)) else { continue }; // en cours d'écriture : au prochain passage
            let champ = |c: &str| if j[c].vrai() { j[c].texte() } else { String::new() };
            self.db.prepare_cached("INSERT OR REPLACE INTO liens VALUES(?,?,?,?)")?.execute(params![f, m, champ("cliSessionId"), champ("title")])?;
            self.db.prepare_cached("INSERT OR REPLACE INTO classement VALUES(?,?)")?.execute(params![f, j["isArchived"] == true])?;
        }
        // Une session déjà liée peut disparaître alors que son journal reste. NULL force sa relecture si elle revient.
        for (f, _) in vu {
            if matches!(std::fs::exists(&f), Ok(false)) && std::fs::read_dir(js::parent(&f)).is_ok() {
                self.db.prepare_cached("INSERT OR REPLACE INTO classement VALUES(?,NULL)")?.execute([f])?;
            }
        }
        Ok(())
    }

    // ---------- Remettre l'index à jour ----------
    fn indexer(&mut self) {
        self.etat = Etat { fait: 0, total: 0, en_cours: true, ..self.etat };
        match self.passer() { Ok(()) => self.etat.pret = true, Err(e) => eprintln!("recherche {e}") }
        self.etat.en_cours = false;
    }
    fn passer(&mut self) -> rusqlite::Result<()> {
        let _ = self.lier_claude(); // sinon, les liens manqueront
        let claude = self.journaux_claude().ok();
        let codex = self.journaux_codex().ok(); // base occupée : on garde ce qu'on a
        let agy: Option<Vec<Journal>> = conversations().ok().map(|l| l.into_iter().filter(|c| c.chef.is_empty()).map(|c| Journal { id: format!("antigravity:{}", c.id), fichier: c.journal, cwd: c.cwd, nom: c.nom, ..Default::default() }).collect());
        let (claude_lu, codex_lu, agy_lu) = (claude.is_some(), codex.is_some(), agy.as_ref().is_some_and(|l| !l.is_empty()));
        let lus = |id: &str| match equipe_de(id) { "claude" => claude_lu, "codex" => codex_lu, "antigravity" => agy_lu, _ => false };
        let liste: Vec<Journal> = claude.into_iter().flatten().chain(codex.into_iter().flatten()).chain(agy.into_iter().flatten()).collect();
        let ici: HashSet<&str> = liste.iter().map(|x| x.id.as_str()).collect();
        let vus: HashMap<String, Connu> = self.db.prepare("SELECT * FROM journaux")?.query_map([], |l| Ok((l.get("id")?, Connu { fichier: texte(l, "fichier"), lu: l.get::<_, Option<i64>>("lu")?.unwrap_or(0).max(0) as u64, cwd: texte(l, "cwd"), nom: texte(l, "nom"), maj: l.get::<_, Option<f64>>("maj")?.unwrap_or(0.) as i64 })))?.collect::<Result<_, _>>()?;
        for id in vus.keys() { if !ici.contains(id.as_str()) && lus(id) { self.oublier(id)?; } }
        drop(ici);
        let mut a_lire = vec![];
        for mut x in liste {
            let v = vus.get(&x.id);
            let vrai = reel(&x.fichier);
            let m = match std::fs::metadata(&vrai) {
                Ok(m) => m,
                Err(e) => { if v.is_some() && e.kind() == std::io::ErrorKind::NotFound { self.oublier(&x.id)?; } continue; }
            };
            x.compresse = vrai != x.fichier;
            // Déplacée dans un nouveau projet, une conversation de Claude le suit.
            if x.id.starts_with("claude:") && let Some(c) = crate::memoire::travail_certain(js::parent(&x.fichier)) {
                if v.is_some_and(|v| v.cwd != c) { self.db.prepare_cached("UPDATE journaux SET cwd=? WHERE id=?")?.execute([&c, &x.id])?; }
                x.cwd = c;
            }
            (x.taille, x.maj) = (if x.compresse { u64::MAX } else { m.len() }, modifie(&m)); // compressé, sa taille ne se sait qu'une fois lu
            if v.is_some_and(|v| !x.nom.is_empty() && x.nom != v.nom) { self.db.prepare_cached("UPDATE journaux SET nom=? WHERE id=?")?.execute([&x.nom, &x.id])?; }
            if v.is_none_or(|v| if x.compresse { v.fichier != vrai } else { v.lu != x.taille }) { let v = v.cloned(); a_lire.push((x, v)); }
        }
        a_lire.sort_by(|p, q| q.0.maj.total_cmp(&p.0.maj)); // les plus récentes d'abord : on peut chercher avant la fin
        self.etat.total = a_lire.len();
        for (x, v) in a_lire {
            if self.lire(&x, v).is_err() && !self.db.is_autocommit() { let _ = self.db.execute_batch("ROLLBACK"); }
            self.etat.fait += 1;
        }
        Ok(())
    }
    fn oublier(&self, id: &str) -> rusqlite::Result<()> {
        self.db.prepare_cached("DELETE FROM messages WHERE id=?")?.execute([id])?;
        self.db.prepare_cached("DELETE FROM journaux WHERE id=?")?.execute([id])?;
        Ok(())
    }
    fn lire(&mut self, x: &Journal, mut v: Option<Connu>) -> Resultat<()> {
        if v.as_ref().is_some_and(|v| v.lu > x.taille) { self.oublier(&x.id)?; v = None; } // journal réécrit
        let v = v.unwrap_or_default();
        let mut f = match suite(&x.fichier, v.lu) {
            Err(e) if v.lu > 0 && e.kind() == std::io::ErrorKind::UnexpectedEof => { self.oublier(&x.id)?; return self.lire(x, None); } // réécrit, puis compressé
            f => f?,
        };
        let ou = |a: &str, b: &str| if a.is_empty() { b.to_string() } else { a.to_string() };
        let mut s = Suivi { cwd: ou(&x.cwd, &v.cwd), nom: ou(&x.nom, &v.nom), nom_sur: !v.nom.is_empty(), importe: false, suite: None };
        let analyser = match equipe_de(&x.id) { "claude" => lire_claude, "codex" => lire_codex, _ => lire_antigravity };
        let (mut pos, mut maj, mut reste, mut saute) = (v.lu, v.maj, vec![], false);
        while pos < x.taille {
            let mut b = vec![];
            f.by_ref().take(BLOC.min(x.taille - pos)).read_to_end(&mut b)?;
            if b.is_empty() { break; }
            pos += b.len() as u64;
            let (mut bloc, mut d) = (b, 0);
            if saute {
                let Some(f) = fin_de_ligne(&bloc, 0) else { continue };
                d = f + 1;
                saute = false;
            } else if !reste.is_empty() { reste.extend_from_slice(&bloc); bloc = std::mem::take(&mut reste); }
            self.db.execute_batch("BEGIN")?;
            {
                let mut poser = self.db.prepare_cached("INSERT INTO messages(texte, id, qui, t) VALUES(?,?,?,?)")?;
                while let Some(f) = fin_de_ligne(&bloc, d) {
                    let ligne = &bloc[d..f];
                    d = f + 1;
                    if !(20..=LIGNE_MAX).contains(&ligne.len()) { continue; }
                    let Some(m) = analyser(ligne, &mut s).filter(|m| !m.texte.is_empty()) else { continue };
                    poser.execute(params![couper(&m.texte, 30_000), x.id, if m.toi { "toi" } else { "agent" }, m.t as f64])?; // un nombre à virgule, comme Node les écrit
                    maj = maj.max(m.t);
                }
            }
            reste = bloc.split_off(d);
            if reste.len() > LIGNE_MAX { reste = vec![]; saute = true; } // une image géante : on passe à la ligne suivante
            let lu = pos - reste.len() as u64;
            self.db.prepare_cached("INSERT OR REPLACE INTO journaux VALUES(?,?,?,?,?,?)")?.execute(params![x.id, x.fichier, lu as i64, s.cwd, s.nom, maj])?;
            self.db.execute_batch("COMMIT")?;
            self.souffler();
        }
        if x.compresse { self.db.prepare_cached("UPDATE journaux SET fichier=? WHERE id=?")?.execute([reel(&x.fichier), x.id.clone()])?; } // lu en entier : il ne changera plus
        Ok(())
    }

    // ---------- Recherche ----------
    fn titre_et_lien(&self, id: &str) -> rusqlite::Result<(String, String, String)> { // le nom, le dossier et le lien d'une conversation
        let (nom, cwd) = self.db.prepare_cached("SELECT * FROM journaux WHERE id=?")?.query_row([id], |l| Ok((texte(l, "nom"), texte(l, "cwd")))).optional()?.unwrap_or_default();
        let k: Option<(String, String)> = match id.strip_prefix("claude:") {
            Some(n) => self.db.prepare_cached("SELECT fichier, titre FROM liens WHERE cli=? ORDER BY mtime DESC, rowid DESC LIMIT 1")?.query_row([n], |l| Ok((texte(l, "fichier"), texte(l, "titre")))).optional()?,
            None => None,
        };
        let (nom, lien) = Self::nom_et_lien(id, nom, k);
        Ok((nom, cwd, lien))
    }
    fn nom_et_lien(id: &str, nom: String, k: Option<(String, String)>) -> (String, String) {
        let lien = if id.starts_with("antigravity:") { LIEN.into() } else if let Some(n) = id.strip_prefix("codex:") { format!("codex://threads/{n}") } else { k.as_ref().map_or(String::new(), |(f, _)| { let n = js::nom_de(f); format!("claude://claude.ai/epitaxy/{}", n.strip_suffix(".json").unwrap_or(n)) }) };
        let nom = [k.map_or(String::new(), |k| k.1), nom].into_iter().find(|n| !n.is_empty()).unwrap_or_else(|| "Conversation sans titre".into());
        (nom, lien)
    }
    fn historique(&self) -> rusqlite::Result<Vec<Conversation>> {
        // Le classement ne touche ni la recherche, ni le bilan de la semaine où l’échange a eu lieu.
        let rangees = self.db.prepare_cached("SELECT cle FROM classement WHERE archivee IS NOT 0")?
            .query_map([], |l| l.get(0))?.collect::<rusqlite::Result<HashSet<String>>>()?;
        // Une seule lecture des liens Claude. Le dernier fichier connu pour chaque conversation l'emporte.
        let mut liens = self.db.prepare_cached("SELECT cli, fichier, titre FROM liens ORDER BY mtime, rowid")?
            .query_map([], |l| Ok((texte(l, "cli"), (texte(l, "fichier"), texte(l, "titre")))))?
            .collect::<Result<HashMap<_, _>, _>>()?;
        // maj ne progresse que pour les échanges indexés. Les journaux vides ou purement techniques restent à zéro.
        self.db.prepare_cached("SELECT id, cwd, nom, maj FROM journaux WHERE typeof(maj) IN ('integer', 'real') AND maj > 0
            AND (id GLOB 'codex:?*' OR id GLOB 'antigravity:?*' OR (id GLOB 'claude:?*' AND id NOT GLOB 'claude:agent-*'))
            ORDER BY maj DESC, id")?
            .query_map([], |l| {
                let id = texte(l, "id");
                let k = id.strip_prefix("claude:").and_then(|n| liens.remove(n));
                if rangees.contains(&id) || k.as_ref().is_some_and(|(f, _)| rangees.contains(f)) { return Ok(None); }
                let (nom, lien) = Self::nom_et_lien(&id, texte(l, "nom"), k);
                Ok(Some(Conversation { equipe: equipe_de(&id).into(), id, nom, cwd: texte(l, "cwd"), lien, t: l.get::<_, f64>("maj")? as i64, ..Default::default() }))
            })?.filter_map(Result::transpose).collect()
    }
    fn chercher(&self, q: &str) -> rusqlite::Result<Reponse> {
        let q = nfc(q);
        let mots: Vec<&str> = motif!(r"[\p{L}\p{N}]+", "u").toutes(&q).map(|m| m.tout()).take(12).collect();
        if mots.is_empty() { return Ok(Reponse::default()); }
        let phrase = |lien: &str| mots.iter().enumerate().map(|(i, m)| format!("\"{m}\"{}", if js::longueur(m) > 2 || i == mots.len() - 1 { "*" } else { "" })).collect::<Vec<_>>().join(lien);
        struct Ligne { id: String, qui: String, t: i64, note: f64, extrait: String, n: usize }
        let trouver = |phrase: String| -> rusqlite::Result<Vec<Ligne>> {
            self.db.prepare_cached("SELECT id, qui, t, bm25(messages) AS note, snippet(messages, 0, '\u{1}', '\u{2}', '…', 30) AS extrait FROM messages WHERE messages MATCH ? ORDER BY note LIMIT 600")?.query_map([phrase], |l| Ok(Ligne { id: l.get(0)?, qui: l.get(1)?, t: l.get::<_, f64>(2)? as i64, note: l.get(3)?, extrait: texte(l, "extrait"), n: 1 }))?.collect()
        };
        let (mut l, mut large) = (trouver(phrase(" AND "))?, false);
        if l.is_empty() && mots.len() > 1 { l = trouver(phrase(" OR "))?; large = true; }
        let (mut g, mut rangs, now): (Vec<Ligne>, HashMap<String, usize>, i64) = (vec![], HashMap::new(), js::maintenant());
        for mut m in l { // à pertinence égale, le récent passe devant
            m.note *= 1. + 1. / (1. + (now - m.t).max(0) as f64 / 864e5 / 14.);
            match rangs.get(&m.id) {
                None => { rangs.insert(m.id.clone(), g.len()); g.push(m); }
                Some(i) => { let v = &mut g[*i]; m.n = v.n + 1; if m.note < v.note { *v = m; } else { v.n = m.n; } }
            }
        }
        g.sort_by(|x, y| x.note.total_cmp(&y.note));
        g.truncate(40);
        let resultats = g.into_iter().map(|m| {
            let (nom, cwd, lien) = self.titre_et_lien(&m.id)?;
            let extrait = motif!(r"\s+").remplace(&motif!(r"\*\*|`|^#+ ", "m").remplace(&m.extrait, |_| String::new()), |_| " ".into());
            Ok(Trouve { equipe: equipe_de(&m.id).into(), nom, cwd, qui: m.qui, t: m.t, n: m.n, extrait, lien, id: m.id })
        }).collect::<rusqlite::Result<_>>()?;
        Ok(Reponse { mots: mots.len(), large: Some(large), resultats, ..Default::default() })
    }

    // ---------- Semaine ----------
    fn semaine(&self, de: i64, a: i64) -> rusqlite::Result<Vec<Conversation>> {
        let messages: Vec<semaine::Message> = self.db.prepare_cached("SELECT id, qui, t, substr(texte, 1, 200) AS texte FROM messages WHERE t >= ? AND t < ? ORDER BY id, t, rowid")?.query_map([de, a], |l| Ok(semaine::Message { id: l.get(0)?, toi: texte(l, "qui") == "toi", t: l.get::<_, f64>(2)? as i64, texte: texte(l, "texte") }))?.collect::<Result<_, _>>()?;
        resumer(&messages).into_iter().filter(|c| c.demandes != 0 || c.temps != 0).map(|c| {
            let (nom, cwd, lien) = self.titre_et_lien(&c.id)?;
            Ok(Conversation { equipe: equipe_de(&c.id).into(), nom, cwd, lien, ..c })
        }).collect()
    }
}

/// `s.normalize('NFC')`, par Windows : le clavier d'un autre appareil peut envoyer « e » puis « ´ ».
fn nfc(s: &str) -> String {
    #[link(name = "normaliz", kind = "raw-dylib")]
    unsafe extern "system" { fn NormalizeString(forme: i32, de: *const u16, n: i32, vers: *mut u16, max: i32) -> i32; }
    if s.is_ascii() { return s.into(); }
    let de: Vec<u16> = s.encode_utf16().collect();
    let mut vers = vec![0u16; de.len() * 3 + 16]; // la forme composée ne dépasse jamais trois fois l'original
    let n = unsafe { NormalizeString(1, de.as_ptr(), de.len() as i32, vers.as_mut_ptr(), vers.len() as i32) };
    if n > 0 { String::from_utf16_lossy(&vers[..n as usize]) } else { s.into() }
}

// ---------- Lecture d'un journal ----------
struct Suivi { cwd: String, nom: String, nom_sur: bool, importe: bool, suite: Option<i64> }
struct Ecrit { toi: bool, t: i64, texte: String }
fn fin_de_ligne(b: &[u8], de: usize) -> Option<usize> { memchr::memchr(b'\n', &b[de..]).map(|i| de + i) }
fn contient(b: &[u8], mot: &str) -> bool { memchr::memmem::find(b, mot.as_bytes()).is_some() }
/// Les textes d'un message, l'un sous l'autre.
fn textes(l: &[Value]) -> String { l.iter().filter(|b| b["type"] == "text").map(|b| b["text"].texte()).collect::<Vec<_>>().join("\n") }

fn lire_claude(l: &[u8], j: &mut Suivi) -> Option<Ecrit> {
    if l.len() < 4000 && (contient(l, r#""type":"custom-title""#) || contient(l, r#""type":"ai-title""#)) {
        let e = js::json(l)?;
        let choisi = e["customTitle"].vrai();
        let n = &e[if choisi { "customTitle" } else { "aiTitle" }];
        if n.vrai() && (choisi || !j.nom_sur) { j.nom = n.texte(); j.nom_sur = choisi; }
        return None;
    }
    // Une conversation reprise à part commence par une copie de l'autre, déjà dans l'index. suite : l'heure de sa reprise, 0 tant qu'elle n'est pas lue.
    if l.starts_with(br#"{"type":"derived-from""#) { if contient(l, r#""via":"fork""#) { j.suite = Some(0); } return None; }
    if j.suite == Some(0) && l.starts_with(br#"{"type":"queue-operation""#) { j.suite = Some(heure(&js::json(l)?)); return None; }
    let moi = contient(l, r#""type":"user""#) && !contient(l, r#""tool_use_id""#);
    if !moi && !(contient(l, r#""type":"assistant""#) && contient(l, r#""type":"text""#)) { return None; }
    let e = js::json(l)?;
    if j.cwd.is_empty() && e["cwd"].vrai() { j.cwd = e["cwd"].texte(); }
    if e["isMeta"].vrai() || e["isSidechain"].vrai() || e["isCompactSummary"].vrai() || e["origin"]["kind"] == "task-notification" || j.suite.is_some_and(|t| heure(&e) < t) { return None; }
    let toi = match e["type"].s() { "user" => true, "assistant" => false, _ => return None };
    let c = &e["message"]["content"];
    let t = c.as_str().map_or_else(|| textes(c.l()), String::from);
    Some(Ecrit { toi, t: heure(&e), texte: if toi { sans_rappels(&t) } else { js::net(&sans_collage(sans_marque(&t))).into() } })
}
fn lire_codex(l: &[u8], j: &mut Suivi) -> Option<Ecrit> {
    let tete = &l[..l.len().min(400)];
    if contient(tete, r#""type":"task_started""#) { j.importe = contient(tete, r#""external-import"#); return None; } // une conversation de Claude recopiée par Codex : déjà dans l'index
    if j.importe || !contient(tete, r#""type":"message""#) || !(contient(tete, r#""role":"user""#) || contient(tete, r#""role":"assistant""#)) { return None; }
    let e = js::json(l)?;
    let p = &e["payload"];
    if p["type"] != "message" { return None; }
    let toi = p["role"] == "user";
    let mut t = p["content"].l().iter().map(|c| if c["text"].vrai() { c["text"].texte() } else { String::new() }).collect::<Vec<_>>().join("\n");
    if toi { t = sans_rappels(&t); if t.starts_with("# AGENTS.md") { return None; } }
    if t.starts_with("[external_agent") { return None; } // un outil de Claude, recopié
    Some(Ecrit { toi, t: heure(&e), texte: js::net(&sans_collage(sans_marque(&t))).into() })
}
fn lire_antigravity(l: &[u8], _: &mut Suivi) -> Option<Ecrit> {
    if !contient(l, r#""type":"USER_INPUT""#) && !(contient(l, r#""type":"PLANNER_RESPONSE""#) && contient(l, r#""content":"#)) { return None; }
    let e = traduire(&js::json(l)?, "").into_iter().next()?;
    let (toi, c) = (e["type"] == "user", &e["message"]["content"]);
    if !toi && e["type"] != "assistant" || toi && !c.is_string() { return None; }
    Some(Ecrit { toi, t: heure(&e), texte: if toi { sans_rappels(c.s()) } else { js::net(&textes(c.l())).into() } })
}

#[cfg(test)]
mod essais {
    use super::*;

    #[test]
    fn historique_des_conversations_sans_relire_les_messages() {
        let db = ouvrir_base(":memory:").unwrap();
        db.execute_batch(r"INSERT INTO journaux(id, cwd, nom, maj) VALUES
            ('codex:ancien', 'D:\Projet', 'Ancienne session', 1700000000000),
            ('claude:b', 'D:\Projet', 'Titre du journal', 1800000000000),
            ('antigravity:a', '', '', 1800000000000),
            ('claude:agent-123', '', 'Sous-agent', 1900000000000),
            ('codex:', '', 'Sans identifiant', 1900000000000),
            ('codex:abime', '', 'Date illisible', 'inconnue'),
            ('claude:vide', '', 'Titre seul', 0);
            INSERT INTO liens VALUES ('local_recent.json', 2, 'b', 'Titre choisi'), ('local_ancien.json', 1, 'b', 'Titre précédent');").unwrap();
        let index = Index { db, claude: String::new(), codex: String::new(), demandes: channel().1, etat: Etat::default(), encore: false };
        let h = index.historique().unwrap();
        assert_eq!(h.iter().map(|c| c.id.as_str()).collect::<Vec<_>>(), ["antigravity:a", "claude:b", "codex:ancien"]);
        for c in &h {
            assert_eq!(index.titre_et_lien(&c.id).unwrap(), (c.nom.clone(), c.cwd.clone(), c.lien.clone()));
            assert_eq!((c.demandes, c.temps, c.pannes), (0, 0, 0));
        }
        assert_eq!((h[1].nom.as_str(), h[1].lien.as_str()), ("Titre choisi", "claude://claude.ai/epitaxy/local_recent"));
        assert_eq!((h[2].equipe.as_str(), h[2].t, h[2].lien.as_str()), ("codex", 1700000000000, "codex://threads/ancien"));
    }

    #[test]
    fn historique_suit_les_sessions_claude_sans_masquer_la_ligne_de_commande() {
        let base = std::env::temp_dir().join(format!("sessions-{}", uuid::Uuid::new_v4()));
        let dossier = base.join("compte").join("profil");
        std::fs::create_dir_all(&dossier).unwrap();
        let fichier = dossier.join("local_demo.json");
        let db = ouvrir_base(":memory:").unwrap();
        db.execute_batch("INSERT INTO journaux(id, maj) VALUES ('claude:app', 2), ('claude:cli', 1)").unwrap();
        let i = Index { db, claude: String::new(), codex: String::new(), demandes: channel().1, etat: Etat::default(), encore: false };
        let sujets = || {
            i.lire_sessions(&[base.to_string_lossy().into_owned()]).unwrap();
            i.historique().unwrap().into_iter().map(|c| c.id).collect::<Vec<_>>()
        };
        let session = |archivee: bool| json!({"cliSessionId":"app", "isArchived":archivee, "title":"Session"}).to_string();
        std::fs::write(&fichier, session(true)).unwrap();
        // Ancien index : la date est déjà à jour, mais le statut n’a encore jamais été lu.
        i.db.execute("INSERT INTO liens VALUES(?, ?, 'app', 'Session')", params![fichier.to_string_lossy(), modifie(&fichier.metadata().unwrap())]).unwrap();
        assert_eq!(sujets(), ["claude:cli"]);
        std::fs::write(&fichier, "{").unwrap();
        assert_eq!(sujets(), ["claude:cli"]);
        std::fs::write(&fichier, session(false)).unwrap();
        std::fs::File::options().write(true).open(&fichier).unwrap().set_modified(std::time::UNIX_EPOCH + std::time::Duration::from_secs(123456)).unwrap();
        assert_eq!(sujets(), ["claude:app", "claude:cli"]);
        std::fs::remove_file(&fichier).unwrap();
        assert_eq!(sujets(), ["claude:cli"]);
        std::fs::write(&fichier, session(false)).unwrap();
        assert_eq!(sujets(), ["claude:app", "claude:cli"]);
        std::fs::remove_dir_all(&base).unwrap();
    }

    // Un petit monde de Claude et de Codex, indexé, cherché, puis modifié.
    #[test]
    fn l_index_suit_les_journaux() {
        let base = std::env::temp_dir().join(format!("recherche-{}", uuid::Uuid::new_v4()));
        let ici = |n: &str| base.join(n).to_string_lossy().into_owned();
        unsafe { std::env::set_var("BUREAU_ANTIGRAVITY", ici("antigravity")) }; // pas les vraies conversations d'Antigravity
        let projet = base.join("claude").join("projects").join("demo");
        std::fs::create_dir_all(&projet).unwrap();
        let ligne = |sorte: &str, heure: &str, texte: &str| json!({ "type": sorte, "timestamp": heure, "cwd": "C:\\Dev\\Démo", "message": { "role": sorte, "content": [{ "type": "text", "text": texte }] } }).to_string() + "\n";
        let un = projet.join("un.jsonl");
        std::fs::write(&un, ligne("user", "2026-12-21T10:00:00Z", "Répare l'éclairage du menu <system-reminder>caché</system-reminder>") + &ligne("assistant", "2026-12-21T10:05:00Z", "L'**éclairage** est réparé.") + "{\"type\":\"custom-title\",\"customTitle\":\"Le menu\"}\n" + "{\"type\":\"user\" abîmée\n").unwrap();
        std::fs::write(projet.join("deux.jsonl"), ligne("user", "2026-12-22T10:00:00Z", "Autre chose")).unwrap();
        let c = Chercheur::new(&ici("claude"), &ici("codex"), &ici("donnees"));
        let r = c.chercher("eclairage menu"); // l'accent ne compte pas ; la demande passe pendant ou après l'indexation
        assert!(r.erreur.is_none() && r.mots == 2);
        let attendre = |c: &Chercheur| while { let e = c.chercher("").etat.unwrap(); e.en_cours || !e.pret } { std::thread::sleep(std::time::Duration::from_millis(20)); };
        attendre(&c);
        let r = c.chercher("e\u{301}clairage menu");
        assert_eq!(r.resultats.iter().map(|x| (x.id.as_str(), x.nom.as_str(), x.cwd.as_str(), x.qui.as_str(), x.n)).collect::<Vec<_>>(), [("claude:un", "Le menu", "C:\\Dev\\Démo", "toi", 1)]);
        assert_eq!(r.resultats[0].extrait, "Répare l'\u{1}éclairage\u{2} du \u{1}menu\u{2}");
        assert_eq!((c.chercher("caché").resultats.len(), c.chercher("éclairage").resultats[0].n, c.chercher("éclairage inconnu").large), (0, 2, Some(true)));
        assert_eq!(c.chercher("?!").json(&|_| "p".into()), json!({ "mots": 0, "resultats": [], "etat": { "fait": 2, "total": 2, "enCours": false, "pret": true } }));
        let s = c.semaine(js::date("2026-12-21T00:00:00Z"), js::date("2026-12-28T00:00:00Z")).unwrap().conversations;
        assert_eq!(s.iter().map(|c| (c.id.as_str(), c.demandes, c.temps / MIN)).collect::<Vec<_>>(), [("claude:deux", 1, 0), ("claude:un", 1, 5)]);
        let h = c.historique().unwrap();
        assert!(h.etat.pret && !h.etat.en_cours);
        assert_eq!(h.conversations[1].t, js::date("2026-12-21T10:05:00Z"));
        // un ajout, une suppression : un nouveau passage les voit
        let suite = std::fs::read_to_string(&un).unwrap() + &ligne("user", "2026-12-21T11:00:00Z", "Et la lampe ?");
        // reprise à part : elle recopie tout avant sa propre suite, qui seule compte
        std::fs::write(projet.join("trois.jsonl"), "{\"type\":\"derived-from\",\"v\":1,\"sessions\":[{\"via\":\"fork\"}]}\n{\"type\":\"queue-operation\",\"operation\":\"enqueue\",\"timestamp\":\"2026-12-21T12:00:00Z\"}\n".to_string() + &suite + &ligne("user", "2026-12-21T12:00:01Z", "Et le plafonnier ?")).unwrap();
        std::fs::write(&un, suite).unwrap();
        std::fs::remove_file(projet.join("deux.jsonl")).unwrap();
        c.fil.lock().unwrap().indexe = 0;
        c.indexer();
        attendre(&c);
        assert_eq!((c.chercher("lampe").resultats.len(), c.chercher("autre").resultats.len(), c.chercher("éclairage").resultats[0].n), (1, 0, 2));
        assert_eq!(c.chercher("plafonnier").resultats.iter().map(|x| (x.id.as_str(), x.n)).collect::<Vec<_>>(), [("claude:trois", 1)]);
        std::thread::scope(|s| for _ in 0..4 { s.spawn(|| assert_eq!(c.chercher("lampe").resultats.len(), 1)); }); // depuis plusieurs fils
        // une conversation de Codex déjà lue s'allonge, puis Codex la compresse : elle reste, sans doublon, et n'est pas relue à chaque passage
        let codex = base.join("codex");
        std::fs::create_dir_all(&codex).unwrap();
        let (clair, serre) = (codex.join("x.jsonl"), codex.join("x.jsonl.zst"));
        let dit = |n: i32, texte: &str| json!({ "timestamp": format!("2026-12-01T10:0{n}:00Z"), "type": "response_item", "payload": { "type": "message", "role": "user", "content": [{ "text": texte }] } }).to_string() + "\n";
        Connection::open(codex.join("state_1.sqlite")).unwrap().execute_batch(&format!("CREATE TABLE threads(id TEXT, rollout_path TEXT, cwd TEXT, source TEXT, thread_source TEXT, name TEXT, title TEXT); INSERT INTO threads VALUES('x', '{}', 'C:\\Dev', 'vscode', 'user', 'Le port', '')", clair.display())).unwrap();
        let passer = || { c.fil.lock().unwrap().indexe = 0; c.indexer(); attendre(&c); c.chercher("").etat.unwrap().total };
        let trouve = |q: &str| c.chercher(q).resultats.iter().map(|x| (x.id.clone(), x.n)).collect::<Vec<_>>();
        let x = |n| vec![("codex:x".to_string(), n)];
        std::fs::write(&clair, dit(1, "Peins le bateau")).unwrap();
        passer();
        assert_eq!(trouve("bateau"), x(1));
        let tout = dit(1, "Peins le bateau") + &dit(2, "Puis la voile");
        std::fs::write(&serre, zstd::encode_all(tout.as_bytes(), 0).unwrap()).unwrap();
        std::fs::remove_file(&clair).unwrap();
        assert_eq!((passer(), trouve("bateau"), trouve("voile")), (1, x(1), x(1)));
        assert_eq!((passer(), trouve("bateau")), (0, x(1)));
        assert_eq!(c.historique().unwrap().conversations.iter().map(|c| c.id.as_str()).collect::<Vec<_>>(), ["claude:trois", "claude:un", "codex:x"]);
        // reprise dans Codex : le journal redevient lisible et continue
        std::fs::write(&clair, tout + &dit(3, "Et la barque")).unwrap();
        std::fs::remove_file(&serre).unwrap();
        assert_eq!((passer(), trouve("bateau"), trouve("voile"), trouve("barque")), (1, x(1), x(1), x(1)));
        let etat = codex.join("state_1.sqlite");
        let changer = |sql| Connection::open(&etat).unwrap().execute_batch(sql).unwrap();
        let visible = || c.historique().unwrap().conversations.iter().any(|c| c.id == "codex:x");
        changer("ALTER TABLE threads ADD COLUMN archived INTEGER DEFAULT 1");
        assert_eq!((passer(), visible(), trouve("bateau")), (0, false, x(1)));
        assert!(c.semaine(js::date("2026-12-01T00:00:00Z"), js::date("2026-12-02T00:00:00Z")).unwrap().conversations.iter().any(|c| c.id == "codex:x"));
        let indisponible = codex.join("indisponible");
        std::fs::rename(&etat, &indisponible).unwrap();
        assert_eq!((passer(), visible(), trouve("bateau")), (0, false, x(1)));
        std::fs::rename(&indisponible, &etat).unwrap();
        changer("UPDATE threads SET archived=0");
        assert_eq!((passer(), visible()), (0, true));
        changer("DELETE FROM threads");
        assert_eq!((passer(), visible(), trouve("bateau")), (0, false, vec![]));
        changer(&format!("INSERT INTO threads VALUES('x', '{}', 'C:\\Dev', 'vscode', 'user', 'Le port', '', 0)", clair.display()));
        assert_eq!((passer(), visible()), (1, true));
        std::fs::remove_file(&clair).unwrap();
        passer();
        assert_eq!(trouve("bateau"), []);
        assert!(!c.historique().unwrap().conversations.iter().any(|c| c.id == "codex:x"));
        let racine = projet.parent().unwrap();
        std::fs::rename(racine, &indisponible).unwrap();
        passer();
        assert_eq!(c.historique().unwrap().conversations.len(), 2);
        std::fs::rename(&indisponible, racine).unwrap();
        std::fs::remove_file(&un).unwrap();
        std::fs::remove_file(projet.join("trois.jsonl")).unwrap();
        passer();
        assert!(c.historique().unwrap().conversations.is_empty());
        drop(c);
        std::thread::sleep(std::time::Duration::from_millis(200));
        let _ = std::fs::remove_dir_all(&base);
    }
}
