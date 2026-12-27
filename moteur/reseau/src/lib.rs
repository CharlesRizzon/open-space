//! Ce qui passe par Internet : la dictée, téléchargée une fois, et les mises à jour. Seuls GitHub et Hugging Face sont contactés.
pub mod dictee;
pub mod maj;
pub mod telechargement;

use std::os::windows::process::CommandExt;
use std::path::PathBuf;
use std::process::{Command, Stdio};
use std::sync::{Arc, Condvar, Mutex, MutexGuard};
use std::time::{Duration, Instant};
use ureq::Agent;
use ureq::config::ConfigBuilder;
use ureq::tls::{RootCerts, TlsConfig, TlsProvider};
use ureq::typestate::AgentScope;

const SANS_FENETRE: u32 = 0x0800_0000; // CREATE_NO_WINDOW

pub(crate) fn verrou<T>(m: &Mutex<T>) -> MutexGuard<'_, T> { m.lock().unwrap_or_else(|e| e.into_inner()) }

/// La fin d'un travail lancé dans un autre fil, réussi ou non : l'état du module dit ce qu'il en est.
#[derive(Clone)]
pub struct Attente(Arc<(Mutex<bool>, Condvar)>);
impl Attente {
    pub(crate) fn neuve() -> Attente { Attente(Arc::new((Mutex::new(false), Condvar::new()))) }
    pub(crate) fn finie() -> Attente { Attente(Arc::new((Mutex::new(true), Condvar::new()))) }
    pub fn attendre(&self) { while !self.attendre_au_plus(Duration::from_secs(3600)) {} }
    /// Vrai si le travail est fini.
    pub fn attendre_au_plus(&self, d: Duration) -> bool { *self.0.1.wait_timeout_while(verrou(&self.0.0), d, |fini| !*fini).unwrap_or_else(|e| e.into_inner()).0 }
}
/// Annonce la fin quand le fil s'arrête, même sur une panique.
pub(crate) struct Fin(pub Attente);
impl Drop for Fin {
    fn drop(&mut self) {
        *verrou(&self.0.0.0) = true;
        self.0.0.1.notify_all();
    }
}

/// Les certificats sont ceux de Windows. Comme Node, sans passer par le proxy des variables d'environnement.
pub(crate) fn client(regler: impl FnOnce(ConfigBuilder<AgentScope>) -> ConfigBuilder<AgentScope>) -> Agent {
    let tls = TlsConfig::builder().provider(TlsProvider::NativeTls).root_certs(RootCerts::PlatformVerifier).build();
    regler(Agent::config_builder().http_status_as_error(false).proxy(None).max_redirects(20).tls_config(tls)).build().new_agent()
}
/// Ce qu'on dit d'une requête ratée ; `muet` : le site n'a pas répondu à temps.
pub(crate) fn dire(e: ureq::Error, muet: &str) -> String {
    match e {
        ureq::Error::Timeout(_) => muet.into(),
        ureq::Error::HostNotFound => HORS_LIGNE.into(),
        ureq::Error::Io(e) if matches!(e.raw_os_error(), Some(11001..=11004)) => HORS_LIGNE.into(), // Windows ne trouve pas l'adresse du site
        ureq::Error::Io(e) if e.kind() == std::io::ErrorKind::TimedOut => muet.into(),
        _ => "fetch failed".into(),
    }
}
const HORS_LIGNE: &str = "pas de connexion à Internet";

pub(crate) fn systeme(programme: &str) -> PathBuf { PathBuf::from(std::env::var("SystemRoot").ok().filter(|s| !s.is_empty()).unwrap_or_else(|| "C:\\Windows".into())).join("System32").join(programme) }
/// Lance un programme sans fenêtre, attend sa fin et rend sa sortie.
pub(crate) fn lancer(c: &mut Command, delai: Option<Duration>) -> Result<String, String> {
    c.creation_flags(SANS_FENETRE).stdin(Stdio::null()).stdout(Stdio::piped()).stderr(Stdio::piped());
    let mut p = c.spawn().map_err(|e| e.to_string())?;
    if let Some(d) = delai { // pour une sortie courte, qui tient dans le tuyau
        let debut = Instant::now();
        while p.try_wait().map_err(|e| e.to_string())?.is_none() {
            if debut.elapsed() > d { let _ = p.kill(); return Err("trop long".into()); }
            std::thread::sleep(Duration::from_millis(20));
        }
    }
    let r = p.wait_with_output().map_err(|e| e.to_string())?;
    let texte = |b: &[u8]| String::from_utf8_lossy(b).into_owned();
    if r.status.success() { return Ok(texte(&r.stdout)); }
    let commande = std::iter::once(c.get_program()).chain(c.get_args()).map(|a| a.to_string_lossy()).collect::<Vec<_>>().join(" ");
    Err(format!("Command failed: {commande}\n{}", texte(&r.stderr)))
}

#[cfg(test)]
pub(crate) mod essai {
    use std::path::PathBuf;
    use std::sync::Arc;
    use tiny_http::{Header, Request, Response, Server};

    /// Un dossier effacé à la fin de l'essai.
    pub struct Dossier(pub PathBuf);
    impl Dossier {
        pub fn neuf(nom: &str) -> Dossier { let d = std::env::temp_dir().join(format!("{nom}-{}", uuid::Uuid::new_v4())); std::fs::create_dir(&d).unwrap(); Dossier(d) }
        pub fn texte(&self) -> &str { self.0.to_str().unwrap() }
    }
    impl Drop for Dossier { fn drop(&mut self) { for _ in 0..20 { if std::fs::remove_dir_all(&self.0).is_ok() { return; } std::thread::sleep(std::time::Duration::from_millis(100)); } } }
    pub fn noms(d: impl AsRef<std::path::Path>) -> Vec<String> { let mut l: Vec<String> = std::fs::read_dir(d).unwrap().map(|e| e.unwrap().file_name().to_string_lossy().into()).collect(); l.sort(); l }

    /// Un faux site sur ce PC : `repondre` reçoit l'adresse et la plage demandées, et rend le code et le corps.
    pub struct Site { pub url: String, serveur: Arc<Server> }
    impl Site {
        pub fn ouvrir(repondre: impl Fn(&str, &str) -> (u16, Vec<u8>) + Send + 'static) -> Site {
            let serveur = Arc::new(Server::http("127.0.0.1:0").unwrap());
            let (url, s) = (format!("http://{}/", serveur.server_addr()), serveur.clone());
            std::thread::spawn(move || for r in s.incoming_requests() {
                let entete = |r: &Request, n: &'static str| r.headers().iter().find(|h: &&Header| h.field.equiv(n)).map_or(String::new(), |h| h.value.to_string());
                let (code, corps) = repondre(r.url(), &entete(&r, "Range"));
                let _ = r.respond(Response::from_data(corps).with_status_code(code));
            });
            Site { url, serveur }
        }
    }
    impl Drop for Site { fn drop(&mut self) { self.serveur.unblock(); } }
}
