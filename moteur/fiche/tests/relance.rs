//! À part : ici, un essai tourne vraiment longtemps, et un seul essai tourne à la fois.
mod commun;
use commun::Dossier;
use fiche::bilan::{Essai, Etat, essais_de};
use fiche::relance::{EnCours, arreter, en_cours, relancer, relances};
use std::time::{Duration, Instant};

#[test]
fn l_essai_s_arrete_quand_l_app_se_ferme() {
    let d = Dossier::neuf("relance");
    d.poser("a.test.mjs", "import test from 'node:test'; console.log('é😀'); test('t', () => new Promise(r => setTimeout(r, 60_000)));");
    let l: Vec<Essai> = essais_de("node --test a.test.mjs").into_iter().map(|e| Essai { dossier: d.ici(""), ..e }).collect();
    let debut = Instant::now();
    assert!(relancer("claude:z", "cle", l));
    assert_eq!(en_cours(), Some(EnCours { id: "claude:z".into(), cle: "cle".into() }));
    std::thread::sleep(Duration::from_secs(1));
    while en_cours().is_some() && debut.elapsed() < Duration::from_secs(30) {
        arreter();
        std::thread::sleep(Duration::from_millis(200));
    }
    assert!(debut.elapsed() < Duration::from_secs(30));
    assert_eq!(relances("claude:z").iter().map(|e| (e.etat, e.relance)).collect::<Vec<_>>(), [(Etat::Echoue, true)]);
}
