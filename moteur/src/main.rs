//! Le moteur d'Open Space : un petit serveur local, en lecture seule sur tes traces.
//! Il lit ce que Claude, Codex et Antigravity laissent sur le disque et l'expose à la page.
mod agents;
mod boites;
mod demandes;
mod fiches;
mod fil;
mod gestes;
mod http;
mod journaux;
mod lieux;
mod modes;
mod moteur;
mod paroles;
mod releve;
mod reglages;
mod suivi;

use archives::recherche::Chercheur;
use moteur::{chaine, dire, moteur};
use reglages::*;
use reseau::dictee::Dictee;
use reseau::maj::{self, MiseAJour, Options};
use socle::js::{self, Lire};
use std::io::BufRead;
use std::sync::LazyLock;
use std::thread;
use std::time::Duration;

pub fn chercheur() -> &'static Chercheur { static C: LazyLock<Chercheur> = LazyLock::new(|| Chercheur::new(&chaine(&CLAUDE), &chaine(&CODEX), &chaine(&DONNEES))); &C }
pub fn voix() -> &'static Dictee { static V: LazyLock<Dictee> = LazyLock::new(|| reseau::dictee::dictee(&chaine(&DONNEES))); &V }
pub fn maj() -> &'static MiseAJour {
    static M: LazyLock<MiseAJour> = LazyLock::new(|| {
        let faux = FAUX_GITHUB.as_ref().map(|u| (u.clone(), u.splitn(4, '/').take(3).collect::<Vec<_>>().join("/") + "/"));
        let (api, base) = faux.map_or((None, None), |(a, b)| (Some(a), Some(b)));
        maj::mise_a_jour(&chaine(&DONNEES), &chaine(&ICI), Options { actif: *APP && (!*ESSAI || api.is_some()), api, base })
    });
    &M
}
/// Ce qu'il a lancé pour toi s'arrête avec lui, agents compris.
fn fermer(code: i32) -> ! {
    machine::repondre::fermer();
    fiche::relance::arreter();
    voix().fermer();
    std::process::exit(code)
}

fn main() {
    machine::mesure::garder_ses_tuyaux();
    if std::env::args().nth(1).as_deref() == Some("installer-dictee") { std::process::exit(reseau::dictee::installer(&chaine(&DONNEES))); }
    if CLE.as_ref().is_some_and(|c| c.len() < 32) { eprintln!("la clé de l'app n'est pas arrivée"); std::process::exit(1) } // sans elle, mieux vaut ne rien ouvrir
    let serveur = match tiny_http::Server::http(("127.0.0.1", *PORT)) {
        Ok(s) => s,
        Err(e) => {
            let pris = e.downcast_ref::<std::io::Error>().is_some_and(|e| e.kind() == std::io::ErrorKind::AddrInUse);
            eprintln!("{}", if pris { format!("Open Space est déjà ouvert : http://localhost:{}", *PORT) } else { e.to_string() });
            std::process::exit(1)
        }
    };
    moteur().relever_programmes();
    maj();
    let port = serveur.server_addr().to_ip().map_or(*PORT, |a| a.port());
    if *APP { dire(&format!("THEME {}\nPORT {port}", moteur().s().v["theme"].s())) } else { dire(&format!("Open Space est ouvert : http://localhost:{port}")) }
    thread::spawn(|| loop { releve::surveiller_machine(); thread::sleep(Duration::from_secs(if machine::travail::machine(None).is_empty() { 30 } else { 15 })) }); // on ne serre que quand Unreal travaille, pour annoncer vite la fin
    if *APP {
        thread::spawn(|| { thread::sleep(Duration::from_secs(20)); chercheur().indexer() }); // l'index est prêt avant la première recherche
        thread::spawn(|| { // les notifications ne dépendent pas de la page, ralentie par Windows quand elle est cachée
            let mut battement = js::maintenant();
            loop {
                thread::sleep(Duration::from_secs(5));
                let t = js::maintenant();
                let avant = std::mem::replace(&mut battement, t);
                let _ = std::panic::catch_unwind(|| { // un relevé raté n'arrête pas les suivants
                    let mut m = moteur();
                    if t - avant > MIN { m.veille = (avant, t); }
                    m.relever();
                    m.annoncer(t);
                });
            }
        });
        thread::spawn(|| { // l'app prévient avant de se fermer s'il reste des agents
            let mut vus = 0;
            loop {
                let n = machine::repondre::combien();
                if n != vus { vus = n; dire(&format!("VIVANTS {n}")); }
                thread::sleep(Duration::from_millis(500));
            }
        });
        thread::spawn(|| { // l'app transmet les clics sur les notifications, et sa fermeture
            for l in std::io::stdin().lock().split(b'\n') {
                let Ok(l) = l else { break };
                if let Some(d) = js::json(&l).filter(|d| d.is_object()) { moteur().traiter(&d, js::maintenant(), true); }
            }
            fermer(0)
        });
    }
    for q in serveur.incoming_requests() { thread::spawn(move || http::repondre(q)); }
}
