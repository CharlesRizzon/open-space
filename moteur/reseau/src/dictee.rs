//! Dicter : Whisper transcrit la voix sur ce PC. Elle n'en sort pas et n'est jamais écrite sur le disque.
//! Le moteur et le modèle sont téléchargés une seule fois, pendant l'installation d'Open Space, puis vérifiés avec leur empreinte.
//! `installer` : ce que lance app/installer.ps1.
use crate::telechargement::{taille, telecharger};
use crate::{Attente, Fin, client, dire, lancer, systeme, verrou};
use serde_json::{Value, json};
use socle::js::{self, Lire, Motif};
use socle::motif;
use std::fs::{self, File};
use std::io::Write;
use std::net::TcpListener;
use std::os::windows::{io::AsRawHandle, process::CommandExt};
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::sync::mpsc::{Receiver, RecvTimeoutError, Sender, TryRecvError, channel};
use std::sync::{Arc, Condvar, LazyLock, Mutex, MutexGuard, OnceLock};
use std::time::{Duration, Instant, SystemTime};

#[derive(Debug, Clone, PartialEq)]
pub struct Fichier {
    pub nom: &'static str,
    pub url: String,
    pub taille: u64,
    pub sha: String,
}
#[derive(Debug, Clone, PartialEq)]
pub struct Version {
    pub id: &'static str,
    pub disque: u64, // la place qu'il faut, en octets
    pub options: &'static [&'static str],
    pub fichiers: Vec<Fichier>,
}
impl Version {
    fn total(&self) -> u64 { self.fichiers.iter().map(|f| f.taille).sum() }
}
#[derive(Debug, Clone, PartialEq)]
pub struct Versions {
    pub nvidia: Version,
    pub processeur: Version,
}
pub static VERSIONS: LazyLock<Versions> = LazyLock::new(|| {
    let f = |nom, url: String, taille, sha: &str| Fichier { nom, url, taille, sha: sha.into() };
    let moteur = |n: &str| format!("https://github.com/ggml-org/whisper.cpp/releases/download/b5907/{n}");
    let modele = |n: &str| format!("https://huggingface.co/ggerganov/whisper.cpp/resolve/main/{n}");
    // repère la voix : sans lui, Whisper invente des phrases dans les silences
    let vad = f("silence.bin", "https://huggingface.co/ggml-org/whisper-vad/resolve/main/ggml-silero-v5.1.2.bin".into(), 885_098, "29940d98d42b91fbd05ce489f3ecf7c72f0a42f027e4875919a28fb4c04ea2cf");
    Versions {
        nvidia: Version { id: "b5907-nvidia", disque: 4_500_000_000, options: &["-bs", "5"], fichiers: vec![
            f("moteur.zip", moteur("whisper-bin-win-cuda-12.4.0-x64.zip"), 735_571_214, "34f872ce724ca1ff0a4afca481853e5ee74250f8cb22153e499f953562846039"),
            f("modele.bin", modele("ggml-large-v3-turbo.bin"), 1_624_555_275, "1fc70f774d38eb169993ac391eea357ef47c88757ef72ee5943879b7e8e2bc69"), vad.clone()] },
        processeur: Version { id: "b5907-processeur", disque: 1_000_000_000, options: &["-ng", "-t", "8"], fichiers: vec![ // même modèle, allégé : plus lent, presque aussi précis
            f("moteur.zip", moteur("whisper-bin-x64.zip"), 9_168_428, "ecca07b277d943e9b9f4712856a144b857271a6b333104e511e1988e80db582b"),
            f("modele.bin", modele("ggml-large-v3-turbo-q5_0.bin"), 574_041_195, "394221709cd5ad1f40c46e6031ca61bce88931e6e088c188294c6d5a55ffa7e2"), vad] },
    }
});
impl Versions {
    /// `sortie` : « 16303, 621.40 », la mémoire en Mo et le pilote. Le moteur demande un pilote récent et environ 2 Go libres.
    pub fn pour(&self, sortie: &str) -> &Version {
        let nombre = |s: Option<&str>| motif!(r"^\s*(-?\d+(?:\.\d+)?)").trouve(s.unwrap_or("")).and_then(|m| m.t(1).parse::<f64>().ok()).unwrap_or(0.);
        if sortie.split('\n').any(|l| { let mut c = l.split(','); nombre(c.next()) >= 4000. && nombre(c.next()) >= 551. }) { &self.nvidia } else { &self.processeur }
    }
}

fn wav(pcm: &[u8]) -> Vec<u8> {
    let (mut b, n) = (Vec::with_capacity(44 + pcm.len()), pcm.len() as u32);
    b.extend(b"RIFF");
    b.extend((36 + n).to_le_bytes());
    b.extend(b"WAVEfmt ");
    b.extend(16u32.to_le_bytes());
    b.extend([1u16, 1].iter().flat_map(|x| x.to_le_bytes()));
    b.extend([16_000u32, 32_000].iter().flat_map(|x| x.to_le_bytes()));
    b.extend([2u16, 16].iter().flat_map(|x| x.to_le_bytes()));
    b.extend(b"data");
    b.extend(n.to_le_bytes());
    b.extend(pcm);
    b
}
/// « petit robot » redevient « PetitRobot ». Un nom d'un seul mot est laissé tel quel : « tempo » n'est pas toujours le projet TEMPO.
pub fn recoller(texte: &str, noms: &[String]) -> String {
    let mut texte = texte.to_string();
    for nom in noms {
        let separe = motif!(r"(\p{Ll})(\p{Lu})", "u").remplace(nom, |m| format!("{} {}", m.t(1), m.t(2)));
        let mots: Vec<String> = motif!(r"[\s_-]+").coupe(&separe).into_iter().filter(|m| !m.is_empty()).map(|m| m.chars().flat_map(|c| r"^$\.*+?()[]{}|/".contains(c).then_some('\\').into_iter().chain([c])).collect()).collect();
        if mots.len() < 2 { continue; }
        texte = Motif::neuf(&format!(r"(?<![\p{{L}}\p{{N}}]){}(?![\p{{L}}\p{{N}}])", mots.join(r"[\s_-]?")), "iu").remplace(&texte, |_| nom.clone());
    }
    texte
}
/// `n.toLocaleString('fr')` : une virgule, et pas de zéros à la fin.
fn decimal(x: f64, chiffres: usize) -> String { let s = format!("{x:.chiffres$}"); s.trim_end_matches('0').trim_end_matches('.').replace('.', ",") }
fn libre(d: &Path) -> Result<u64, String> { // la place qui reste sur le disque
    let (large, mut n): (Vec<u16>, u64) = (d.to_string_lossy().encode_utf16().chain([0]).collect(), 0);
    let ok = unsafe { windows_sys::Win32::Storage::FileSystem::GetDiskFreeSpaceExW(large.as_ptr(), &mut n, std::ptr::null_mut(), std::ptr::null_mut()) };
    if ok != 0 { Ok(n) } else { Err(std::io::Error::last_os_error().to_string()) }
}
/// Windows arrête ce programme en même temps que le moteur, même si celui-ci est tué.
fn attacher(p: &Child) {
    use windows_sys::Win32::System::JobObjects::*;
    static GROUPE: LazyLock<usize> = LazyLock::new(|| unsafe {
        let g = CreateJobObjectW(std::ptr::null(), std::ptr::null());
        let mut regles: JOBOBJECT_EXTENDED_LIMIT_INFORMATION = std::mem::zeroed();
        regles.BasicLimitInformation.LimitFlags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE;
        SetInformationJobObject(g, JobObjectExtendedLimitInformation, (&raw const regles).cast(), size_of_val(&regles) as u32);
        g as usize // jamais refermé : c'est la fin du moteur qui le ferme
    });
    unsafe { AssignProcessToJobObject(*GROUPE as _, p.as_raw_handle() as _) };
}

/// Whisper, une fois lancé.
struct Moteur { adresse: OnceLock<String>, programme: Mutex<Option<Child>>, pret: Mutex<Option<Result<(), String>>>, change: Condvar }
impl Moteur {
    fn neuf() -> Moteur { Moteur { adresse: OnceLock::new(), programme: Mutex::new(None), pret: Mutex::new(None), change: Condvar::new() } }
    fn attendre(&self) -> Result<(), String> { self.change.wait_while(verrou(&self.pret), |p| p.is_none()).unwrap_or_else(|e| e.into_inner()).clone().unwrap_or(Ok(())) }
    fn dire_pret(&self, r: Result<(), String>) { *verrou(&self.pret) = Some(r); self.change.notify_all(); }
    fn arrete(&self) -> bool { verrou(&self.programme).as_mut().is_some_and(|p| !matches!(p.try_wait(), Ok(None))) }
    fn tuer(&self) { if let Some(p) = verrou(&self.programme).as_mut() { let _ = p.kill(); } }
}
struct Etat { version: Option<Version>, etape: &'static str, recu: u64, erreur: String, ouvert: Option<Arc<Moteur>>, demandes: usize, repos: Option<Sender<()>>, en_cours: Attente, tenir: Option<Sender<()>> }
struct Interieur { d: PathBuf, mots: PathBuf, repos: Duration, versions: Versions, etat: Mutex<Etat> }
#[derive(Clone)]
pub struct Dictee(Arc<Interieur>);
/// Une demande en cours : Whisper ne se repose qu'après la dernière.
struct Demande(Arc<Interieur>);
impl Demande {
    fn neuve(i: &Arc<Interieur>) -> Demande { let mut e = i.etat(); e.demandes += 1; e.repos = None; Demande(i.clone()) }
}
impl Drop for Demande {
    fn drop(&mut self) { let mut e = self.0.etat(); e.demandes -= 1; if e.demandes == 0 && e.ouvert.is_some() { self.0.reposer(&mut e); } }
}

/// `donnees` : le dossier des réglages. Une minute sans dictée, et Whisper rend la mémoire de la carte graphique. Il se recharge en une seconde environ, pendant qu'on parle.
pub fn dictee(donnees: &str) -> Dictee { Dictee::avec(donnees, Duration::from_secs(60), VERSIONS.clone()) }
impl Dictee {
    /// Pour les essais : un autre repos, d'autres fichiers.
    pub fn avec(donnees: &str, repos: Duration, versions: Versions) -> Dictee {
        let etat = Etat { version: None, etape: "", recu: 0, erreur: String::new(), ouvert: None, demandes: 0, repos: None, en_cours: Attente::finie(), tenir: None };
        Dictee(Arc::new(Interieur { d: Path::new(donnees).join("dictee"), mots: Path::new(donnees).join("mots.txt"), repos, versions, etat: Mutex::new(etat) }))
    }
    pub fn etat(&self) -> Value {
        let i = &self.0;
        {
            let e = i.etat();
            if !e.etape.is_empty() { let total = e.version.as_ref().map_or(0, Version::total); return json!({ "etat": e.etape, "pct": (e.recu * 100).checked_div(total).unwrap_or(0), "octets": total }); }
        }
        if i.installee().is_some() { return json!({ "etat": "prete" }); }
        let v = i.choisir();
        let (octets, e) = (v.total(), i.etat());
        if !i.ailleurs(&e) { return json!({ "etat": "absente", "octets": octets, "erreur": e.erreur }); }
        let pct = (i.sur_disque(&v) * 100 / octets.max(1)).min(100);
        json!({ "etat": if pct == 100 { "preparation" } else { "telechargement" }, "pct": pct, "octets": octets })
    }
    /// Installe dans un fil à part. `etat` le dit dès le retour ; l'attente se termine avec l'installation, réussie ou non.
    pub fn installer(&self) -> Attente {
        let i = &self.0;
        let fin = Attente::neuve();
        {
            let mut e = i.etat();
            if !e.etape.is_empty() || i.installee().is_some() || i.ailleurs(&e) { return e.en_cours.clone(); }
            (e.etape, e.recu, e.en_cours) = ("telechargement", 0, fin.clone());
            e.erreur.clear();
        }
        let place = fs::create_dir_all(&i.d).and_then(|_| i.verrouiller()).map_err(|e| e.to_string());
        let (i, f) = (i.clone(), Fin(fin.clone()));
        std::thread::spawn(move || {
            if let Err(x) = place.and_then(|_| i.poser()) { i.arreter(); i.etat().erreur = x; }
            i.liberer();
            i.etat().etape = "";
            drop(f);
        });
        fin
    }
    /// Lance Whisper sans attendre : il se charge pendant qu'on parle.
    pub fn preparer(&self) {
        let i = self.0.clone();
        std::thread::spawn(move || { let _demande = Demande::neuve(&i); if let Err(e) = i.demarrer(i.installee()) { eprintln!("dictée {e}"); } });
    }
    /// `pcm` : 16 000 échantillons de 16 bits par seconde. `noms` : les noms propres à reconnaître.
    pub fn transcrire(&self, pcm: &[u8], noms: &[String]) -> Result<String, String> {
        let miens = fs::read(&self.0.mots).map_or(String::new(), |b| String::from_utf8_lossy(&b).into_owned()); // facultatif : un mot par ligne
        let mut l: Vec<String> = vec![];
        for m in noms.iter().map(String::as_str).chain(miens.split('\n').map(js::net).filter(|m| !m.is_empty()).take(40)) { if !l.iter().any(|x| x == m) { l.push(m.into()); } }
        let texte = self.0.demander(self.0.installee(), pcm, &if l.is_empty() { String::new() } else { l.join(", ") + "." }, true)?;
        Ok(recoller(&texte, &l))
    }
    pub fn arreter(&self) { self.0.arreter(); }
    /// À la fin du moteur : arrête Whisper, et rend la place si une installation était en cours.
    pub fn fermer(&self) { self.0.arreter(); self.0.liberer(); }
}
impl Interieur {
    fn etat(&self) -> MutexGuard<'_, Etat> { verrou(&self.etat) }
    fn choisir(&self) -> Version {
        if let Some(v) = &self.etat().version { return v.clone(); }
        let sortie = lancer(Command::new(systeme("nvidia-smi.exe")).args(["--query-gpu=memory.total,driver_version", "--format=csv,noheader,nounits"]), Some(Duration::from_secs(10))).unwrap_or_default();
        self.etat().version.get_or_insert_with(|| self.versions.pour(&sortie).clone()).clone()
    }
    fn installee(&self) -> Option<Version> {
        let id = fs::read(self.d.join("pret.txt")).ok()?;
        [&self.versions.nvidia, &self.versions.processeur].into_iter().find(|v| v.id.as_bytes() == id).cloned()
    }
    fn sur_disque(&self, v: &Version) -> u64 { v.fichiers.iter().map(|f| match taille(&self.d.join(f.nom)) { 0 => taille(&self.d.join(format!("{}.partiel", f.nom))), n => n }).sum() }

    // L'installeur et l'app ne téléchargent pas les mêmes fichiers en même temps : le premier tient le verrou et le rafraîchit. Laissé par un arrêt brutal, il expire.
    fn verrou_disque(&self) -> PathBuf { self.d.join("installation.txt") }
    fn ailleurs(&self, e: &Etat) -> bool {
        let age = |t: SystemTime| t.elapsed().unwrap_or_default(); // daté du futur : tout neuf
        e.tenir.is_none() && fs::metadata(self.verrou_disque()).and_then(|m| m.modified()).is_ok_and(|t| age(t) < Duration::from_secs(20))
    }
    fn verrouiller(&self) -> std::io::Result<()> {
        let f = self.verrou_disque();
        let _ = fs::remove_file(&f);
        File::create_new(&f)?;
        let (envoi, fini) = channel::<()>();
        self.etat().tenir = Some(envoi);
        std::thread::spawn(move || while fini.recv_timeout(Duration::from_secs(5)) == Err(RecvTimeoutError::Timeout) {
            let _ = File::options().write(true).open(&f).and_then(|f| f.set_modified(SystemTime::now())); // sinon, au prochain coup
        });
        Ok(())
    }
    fn liberer(&self) { if self.etat().tenir.take().is_some() { let _ = fs::remove_file(self.verrou_disque()); } } // s'il reste, il expirera

    fn poser(self: &Arc<Self>) -> Result<(), String> {
        let v = self.choisir();
        if libre(&self.d)? + self.sur_disque(&v) < v.disque { return Err(format!("il faut {} Go libres sur le disque", decimal(v.disque as f64 / 1e9, 3))); }
        let mut avant = 0;
        for f in &v.fichiers {
            telecharger(&f.url, f.taille, &f.sha, &self.d.join(f.nom), &mut |n| self.etat().recu = avant + n)?;
            avant += f.taille;
        }
        self.etat().etape = "preparation";
        lancer(Command::new(systeme("tar.exe")).args(["-xf", "moteur.zip", "Release/whisper-server.exe", "Release/*.dll"]).current_dir(&self.d), None)?;
        self.demander(Some(v.clone()), &[0; 32_000], "Claude.", false)?; // la carte graphique prépare le moteur une fois pour toutes : jusqu'à une minute
        fs::write(self.d.join("pret.txt"), v.id).map_err(|e| e.to_string())?;
        let _ = fs::remove_file(self.d.join("moteur.zip"));
        Ok(())
    }

    // ---------- Un petit serveur, sur ce PC seulement, à une adresse que nous seuls connaissons ----------
    fn demarrer(self: &Arc<Self>, v: Option<Version>) -> Result<Arc<Moteur>, String> {
        let moi = {
            let mut e = self.etat();
            let v = v.ok_or("Whisper manque")?;
            if let Some(m) = e.ouvert.clone().filter(|m| !m.arrete()) { drop(e); return m.attendre().map(|_| m); }
            let moi = Arc::new(Moteur::neuf());
            e.ouvert = Some(moi.clone());
            drop(e);
            let r = self.ouvrir(&moi, &v);
            if r.is_err() { self.oublier(&moi); }
            moi.dire_pret(r);
            moi
        };
        moi.attendre().map(|_| moi)
    }
    fn est_ouvert(&self, m: &Arc<Moteur>) -> bool { self.etat().ouvert.as_ref().is_some_and(|o| Arc::ptr_eq(o, m)) }
    fn oublier(&self, m: &Arc<Moteur>) {
        m.tuer();
        let mut e = self.etat();
        if e.ouvert.as_ref().is_some_and(|o| Arc::ptr_eq(o, m)) { e.ouvert = None; }
    }
    fn ouvrir(&self, moi: &Arc<Moteur>, v: &Version) -> Result<(), String> {
        let pid = self.d.join("pid.txt");
        if let Some(n) = fs::read_to_string(&pid).ok().and_then(|s| s.trim().parse::<u32>().ok()).filter(|n| *n != 0) { // resté d'un arrêt brutal
            let _ = lancer(Command::new(systeme("taskkill.exe")).args(["/F", "/FI", &format!("PID eq {n}"), "/FI", "IMAGENAME eq whisper-server.exe"]), None);
        }
        let port = TcpListener::bind("127.0.0.1:0").and_then(|s| s.local_addr()).map_err(|e| e.to_string())?.port().to_string();
        if !self.est_ouvert(moi) { return Err("dictée arrêtée".into()); }
        let secret = format!("/{}", uuid::Uuid::new_v4());
        let adresse = format!("http://127.0.0.1:{port}{secret}");
        let arrete = "Whisper s'est arrêté";
        let p = Command::new(self.d.join("Release").join("whisper-server.exe")).args(["-m", "modele.bin", "-l", "fr", "-nt", "--vad", "-vm", "silence.bin", "--host", "127.0.0.1", "--port", &port, "--request-path", &secret]).args(v.options)
            .current_dir(&self.d).creation_flags(crate::SANS_FENETRE).stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::null()).spawn().map_err(|_| arrete)?; // noms relatifs : le moteur lit mal les accents d'un chemin
        attacher(&p);
        let n = p.id();
        *verrou(&moi.programme) = Some(p);
        fs::write(&pid, n.to_string()).map_err(|e| e.to_string())?;
        let _ = moi.adresse.set(adresse.clone());
        let (site, debut) = (client(|c| c.timeout_global(Some(Duration::from_secs(2)))), Instant::now());
        loop {
            if moi.arrete() || !self.est_ouvert(moi) { return Err(arrete.into()); }
            if debut.elapsed() > Duration::from_secs(120) { return Err("Whisper ne répond pas".into()); }
            if site.get(format!("{adresse}/health")).call().is_ok_and(|r| r.status().is_success()) { return Ok(()); } // sinon, le modèle se charge
            std::thread::sleep(Duration::from_millis(50));
        }
    }
    fn reposer(self: &Arc<Self>, e: &mut Etat) {
        let (envoi, annule): (Sender<()>, Receiver<()>) = channel();
        e.repos = Some(envoi);
        let (moi, d) = (Arc::downgrade(self), self.repos);
        std::thread::spawn(move || {
            if annule.recv_timeout(d) != Err(RecvTimeoutError::Timeout) { return; }
            let Some(i) = moi.upgrade() else { return };
            let mut e = i.etat();
            let o = if annule.try_recv() == Err(TryRecvError::Empty) { e.ouvert.take() } else { None }; // une dictée vient de commencer : il reste
            drop(e);
            if let Some(o) = o { o.tuer(); }
        });
    }
    fn arreter(&self) {
        let o = { let mut e = self.etat(); e.repos = None; e.ouvert.take() };
        if let Some(o) = o { o.tuer(); }
    }
    fn demander(self: &Arc<Self>, v: Option<Version>, pcm: &[u8], mots: &str, voix: bool) -> Result<String, String> {
        let _demande = Demande::neuve(self);
        let m = self.demarrer(v)?;
        let limite = format!("----voix-{}", uuid::Uuid::new_v4().simple());
        let mut corps = format!("--{limite}\r\nContent-Disposition: form-data; name=\"file\"; filename=\"voix.wav\"\r\nContent-Type: application/octet-stream\r\n\r\n").into_bytes();
        corps.extend(wav(pcm));
        for (nom, valeur) in [("response_format", "json"), ("prompt", mots)].into_iter().chain((!voix).then_some(("vad", "false"))) { corps.extend(format!("\r\n--{limite}\r\nContent-Disposition: form-data; name=\"{nom}\"\r\n\r\n{valeur}").bytes()); }
        corps.extend(format!("\r\n--{limite}--\r\n").bytes());
        let muet = "Whisper ne répond pas";
        let mut r = client(|c| c.timeout_global(Some(Duration::from_secs(290)))).post(format!("{}/inference", m.adresse.get().map_or("", |a| a))).content_type(format!("multipart/form-data; boundary={limite}")).send(&corps[..]).map_err(|e| dire(e, muet))?;
        if !r.status().is_success() { return Err(format!("Whisper a répondu {}", r.status().as_u16())); }
        let j = js::json(&r.body_mut().read_to_vec().map_err(|e| dire(e, muet))?).ok_or("la réponse de Whisper est illisible")?;
        Ok(js::serrer(&j["text"].texte()))
    }
}

// ---------- Pendant l'installation d'Open Space ----------
/// « moteur.exe installer-dictee » : installe la dictée en le disant sur la sortie, et rend le code de fin du programme.
pub fn installer(donnees: &str) -> i32 { installer_avec(dictee(donnees)) }
#[doc(hidden)] // séparé pour les essais
pub fn installer_avec(d: Dictee) -> i32 {
    use std::io::IsTerminal;
    static ICI: OnceLock<Dictee> = OnceLock::new();
    unsafe extern "system" fn interrompre(signal: u32) -> i32 { // Ctrl + C
        if signal != 0 { return 0; }
        println!("\nDictée remise à plus tard : « Dicter », dans l'app, reprendra là où elle en est.");
        if let Some(d) = ICI.get() { d.fermer(); }
        std::process::exit(1)
    }
    let d = ICI.get_or_init(|| d);
    unsafe { windows_sys::Win32::System::Console::SetConsoleCtrlHandler(Some(interrompre), 1) };
    let sortie = std::io::stdout();
    let direct = sortie.is_terminal();
    let code = raconter(d, direct, &mut { sortie });
    d.fermer();
    code
}
fn raconter(d: &Dictee, direct: bool, sortie: &mut dyn Write) -> i32 {
    let mut dire = |s: &str| { let _ = sortie.write_all(s.as_bytes()).and_then(|_| sortie.flush()); };
    let avant = d.etat();
    match avant["etat"].s() {
        "prete" => { dire("Dictée : déjà installée.\n"); return 0; }
        "absente" => {}
        _ => { dire("Dictée : une autre fenêtre l'installe déjà.\n"); return 0; }
    }
    dire(&format!("Dictée : {} Go à télécharger, une seule fois. Ctrl + C la remet à plus tard.\n", decimal(avant["octets"].n() as f64 / 1e9, 1)));
    let (fin, mut vu) = (d.installer(), String::new());
    while !fin.attendre_au_plus(Duration::from_millis(500)) { // une ligne qui se met à jour, ou une tous les 10 % dans un fichier
        let e = d.etat();
        let t = match e["etat"].s() { "preparation" => "Préparation, une minute environ…".into(), "telechargement" => format!("Téléchargement : {} %", if direct { e["pct"].n() } else { e["pct"].n() / 10 * 10 }), _ => continue };
        if t != vu { dire(&if direct { format!("\r{t:<40}") } else { format!("{t}\n") }); vu = t; }
    }
    if direct { dire("\n"); }
    let e = d.etat();
    if e["etat"] == "prete" { dire("Dictée : prête.\n"); return 0; }
    dire(&format!("La dictée n'est pas installée : {}. Le reste de l'app marche. « Dicter », dans l'app, reprendra là où elle en est.\n", e["erreur"].s()));
    1
}

#[cfg(test)]
mod essais {
    use super::*;
    use crate::essai::{Dossier, Site, noms};
    use sha2::{Digest, Sha256};

    fn dit(d: &Dictee) -> (i32, String) { let mut s = vec![]; let code = raconter(d, false, &mut s); (code, String::from_utf8(s).unwrap()) }
    fn etat(d: &Dictee) -> String { d.etat()["etat"].s().into() }

    #[test]
    fn la_carte_nvidia_sert_si_elle_a_assez_de_memoire_et_un_pilote_recent() {
        for s in ["16303, 621.40\n", "2048, 400.10\n16303, 621.40\n"] { assert_eq!(VERSIONS.pour(s), &VERSIONS.nvidia); }
        for s in ["", "2048, 621.40", "16303, 472.12", "erreur"] { assert_eq!(VERSIONS.pour(s), &VERSIONS.processeur); }
    }
    #[test]
    fn les_noms_de_projets_retrouvent_leur_ecriture() {
        let l = |l: &[&str]| l.iter().map(|s| s.to_string()).collect::<Vec<_>>();
        assert_eq!(recoller("Dans petit robot et Lab-Nord, un tempo. Petit robotique.", &l(&["PetitRobot", "LAB Nord", "TEMPO", "pull request", "C++ Outils"])), "Dans PetitRobot et LAB Nord, un tempo. Petit robotique.");
        assert_eq!(recoller("Le petit robot a froid", &l(&["Autre Nom"])), "Le petit robot a froid");
        assert_eq!(recoller("mes c++ outils, l'atelier r&d", &l(&["C++ Outils", "L'Atelier R&D"])), "mes C++ Outils, L'Atelier R&D"); // JavaScript refusait ce motif
    }
    #[test]
    fn rien_ne_demarre_tant_que_whisper_n_est_pas_installe() {
        let t = Dossier::neuf("dictee");
        let d = dictee(t.texte());
        let e = d.etat();
        assert!(e["etat"] == "absente" && e["octets"].n() > 500_000_000);
        assert_eq!(d.transcrire(&[0; 10], &[]).unwrap_err(), "Whisper manque");
    }
    #[test]
    fn l_installeur_ne_telecharge_rien_si_elle_est_deja_la() {
        let t = Dossier::neuf("dictee");
        fs::create_dir(t.0.join("dictee")).unwrap();
        fs::write(t.0.join("dictee").join("pret.txt"), VERSIONS.nvidia.id).unwrap();
        let (code, s) = dit(&dictee(t.texte()));
        assert!(code == 0 && s.contains("déjà installée"), "{s}");
        assert_eq!(noms(t.0.join("dictee")), ["pret.txt"]);
    }
    #[test]
    fn une_seule_installation_a_la_fois_et_un_verrou_abandonne_n_empeche_rien() {
        let t = Dossier::neuf("dictee");
        let v = t.0.join("dictee").join("installation.txt");
        fs::create_dir(t.0.join("dictee")).unwrap();
        fs::write(&v, "").unwrap();
        let d = dictee(t.texte());
        assert_eq!(etat(&d), "telechargement");
        d.installer().attendre();
        assert_eq!(noms(t.0.join("dictee")), ["installation.txt"]);
        let (code, s) = dit(&dictee(t.texte()));
        assert!(code == 0 && s.contains("une autre fenêtre"), "{s}");
        File::options().write(true).open(&v).unwrap().set_modified(SystemTime::now() - Duration::from_secs(60)).unwrap();
        assert_eq!(etat(&d), "absente");
    }
    #[test]
    fn une_installation_ratee_dit_pourquoi_et_rend_la_place() {
        let (t, s) = (Dossier::neuf("dictee"), Site::ouvrir(|_, _| (503, vec![])));
        let mut versions = VERSIONS.clone();
        for v in [&mut versions.nvidia, &mut versions.processeur] { v.fichiers[0].url = s.url.clone(); }
        let d = Dictee::avec(t.texte(), Duration::from_secs(60), versions);
        d.0.choisir(); // la carte est déjà connue : le site répond après l'état, comme en JavaScript
        let fin = d.installer();
        assert_eq!(etat(&d), "telechargement");
        fin.attendre();
        let e = d.etat();
        assert!(e["etat"] == "absente" && e["erreur"].s().contains("503"), "{e}");
        assert!(noms(t.0.join("dictee")).is_empty());
    }

    /// Tout le chemin avec un faux Whisper (examples/faux_whisper.rs), qui rend ce qu'il a reçu.
    #[test]
    fn installee_elle_transcrit_se_repose_et_repart() {
        let faux = std::env::current_exe().unwrap().ancestors().map(|d| d.join("examples").join("faux_whisper.exe")).find(|f| f.exists()).expect("cargo test -p reseau construit aussi les exemples");
        let t = Dossier::neuf("dictée é");
        fs::create_dir(t.0.join("Release")).unwrap();
        fs::copy(faux, t.0.join("Release").join("whisper-server.exe")).unwrap();
        fs::write(t.0.join("Release").join("a.dll"), "").unwrap();
        lancer(Command::new(systeme("tar.exe")).args(["-a", "-cf", "moteur.zip", "Release"]).current_dir(&t.0), None).unwrap();
        let zip = fs::read(t.0.join("moteur.zip")).unwrap();
        let sha = |b: &[u8]| Sha256::digest(b).iter().map(|o| format!("{o:02x}")).collect::<String>();
        let corps = zip.clone();
        let s = Site::ouvrir(move |url, _| (200, if url == "/zip" { corps.clone() } else { b"modele".to_vec() }));
        let f = |nom, quoi: &str, b: &[u8]| Fichier { nom, url: format!("{}{quoi}", s.url), taille: b.len() as u64, sha: sha(b) };
        let v = |id| Version { id, disque: 1, options: &["-t", "8"], fichiers: vec![f("moteur.zip", "zip", &zip), f("modele.bin", "m", b"modele"), f("silence.bin", "s", b"modele")] };
        fs::write(t.0.join("mots.txt"), "Mon Mot\r\n\r\nGrandNom\r\n").unwrap();
        let d = Dictee::avec(t.texte(), Duration::from_millis(700), Versions { nvidia: v("n"), processeur: v("p") });
        let (code, dit) = dit(&d);
        assert!(code == 0 && dit.ends_with("Dictée : prête.\n"), "{dit}");
        let mut attendus = ["Release", "modele.bin", "pid.txt", "pret.txt", "silence.bin"].map(String::from);
        attendus.sort();
        assert_eq!(noms(t.0.join("dictee")), attendus);
        // Whisper est suivi par son programme, jamais par tasklist ou taskkill : à eux deux, ils durent autant que le repos
        let ouvert = || d.0.etat().ouvert.clone().unwrap();
        let pid = || fs::read_to_string(t.0.join("dictee").join("pid.txt")).unwrap();
        let s_arrete = |m: &Moteur| { let debut = Instant::now(); while !m.arrete() && debut.elapsed() < Duration::from_secs(10) { std::thread::sleep(Duration::from_millis(20)); } m.arrete() };
        // le faux Whisper rend le prompt, la taille du son, ses propres réglages et son numéro
        let r = d.transcrire(&[1; 100], &["PetitRobot".into(), "PetitRobot".into()]).unwrap();
        let (premier, un) = (ouvert(), pid());
        assert_eq!(r, format!("prompt=PetitRobot, Mon Mot, GrandNom. wav=144 vad= options=-m modele.bin -l fr -nt --vad -vm silence.bin --host 127.0.0.1 -t 8 pid={un} un PetitRobot"));
        assert!(!premier.arrete());
        d.preparer(); // une dictée commencée puis annulée
        assert!(s_arrete(&premier), "au repos, il rend la mémoire");
        let ensemble: Vec<_> = (0..3).map(|_| { let d = d.clone(); std::thread::spawn(move || d.transcrire(&[0; 4], &["Lenteur".into()])) }).collect(); // un seul Whisper pour trois demandes, plus longues que le repos : il ne se ferme pas sur la suivante
        let textes: Vec<_> = ensemble.into_iter().map(|f| f.join().unwrap().unwrap()).collect();
        let (second, deux) = (ouvert(), pid());
        assert!(deux != un && textes.iter().all(|r| r.contains(&format!("pid={deux} "))), "{textes:?}");
        assert!(!second.arrete());
        second.tuer(); // une panne : il repart
        assert!(s_arrete(&second));
        let r = d.transcrire(&[0; 4], &[]).unwrap();
        assert!(pid() != deux && r.contains(&format!("pid={} ", pid())), "{r}");
        let dernier = ouvert();
        d.fermer();
        assert!(s_arrete(&dernier));
    }
}
