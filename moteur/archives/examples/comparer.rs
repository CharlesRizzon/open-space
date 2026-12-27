//! Pour comparer les deux moteurs sur de vraies données. Rien n'est écrit hors des dossiers donnés.
//! comparer index <claude> <codex> <donnees>
//! comparer chercher <claude> <codex> <donnees> <questions.json> <sortie.json>
//! comparer memoires <claude> <codex> <projets.json> <sortie.json>
//! comparer git <depots.json> <de> <a> <sortie.json>
use archives::{git, memoire, recherche::Chercheur, semaine};
use serde_json::{Value, json};
use std::time::{Duration, Instant};

fn lire(f: &str) -> Value { serde_json::from_slice(&std::fs::read(f).unwrap()).unwrap() }
fn ecrire(f: &str, v: &Value) { std::fs::write(f, v.to_string()).unwrap() }
fn main() {
    let a: Vec<String> = std::env::args().skip(1).collect();
    let a: Vec<&str> = a.iter().map(String::as_str).collect();
    match a[..] {
        ["index", claude, codex, donnees] => {
            let (c, debut, mut pire) = (Chercheur::new(claude, codex, donnees), Instant::now(), Duration::ZERO);
            loop {
                let t = Instant::now();
                let r = c.chercher("test");
                pire = pire.max(t.elapsed());
                let e = r.etat.expect("la recherche s'est arrêtée");
                if e.pret && !e.en_cours { println!("{}", json!({ "ms": debut.elapsed().as_millis() as u64, "journaux": e.total, "pire_recherche_ms": pire.as_millis() as u64 })); return; }
                std::thread::sleep(Duration::from_millis(200));
            }
        }
        ["chercher", claude, codex, donnees, questions, sortie] => {
            let c = Chercheur::new(claude, codex, donnees);
            while { let e = c.chercher("").etat.unwrap(); e.en_cours || !e.pret } { std::thread::sleep(Duration::from_millis(20)); }
            let q = lire(questions);
            let debut = Instant::now();
            let trouves: Vec<Value> = q["questions"].as_array().unwrap().iter().map(|q| {
                let r = c.chercher(q.as_str().unwrap());
                let mut v = r.json(&|cwd| cwd.into());
                v["liens"] = r.resultats.iter().map(|x| x.lien.as_str()).collect::<Vec<_>>().into();
                v
            }).collect();
            println!("questions : {} ms", debut.elapsed().as_millis());
            let debut = Instant::now();
            let semaines: Vec<Value> = q["semaines"].as_array().unwrap().iter().map(|d| {
                let b = semaine::bornes(d.as_i64().unwrap(), q["now"].as_i64().unwrap());
                let l = c.semaine(b.de, b.a).unwrap().conversations.into_iter().map(|c| semaine::Conversation { projet: c.cwd.clone(), ..c }).collect();
                json!({ "de": b.de, "a": b.a, "projets": semaine::par_projet(l).iter().map(semaine::Projet::json).collect::<Vec<_>>() })
            }).collect();
            println!("semaines : {} ms", debut.elapsed().as_millis());
            ecrire(sortie, &json!({ "trouves": trouves, "semaines": semaines }));
        }
        ["memoires", claude, codex, projets, sortie] => {
            let p = lire(projets);
            let champ = |cwd: &str, i: usize| p.get(cwd).unwrap_or_else(|| panic!("dossier jamais demandé par l'autre moteur"))[i].as_str().map(String::from);
            let debut = Instant::now();
            let r = memoire::memoires(&memoire::Sources { claude, codex, projet: &|c| champ(c, 0).unwrap(), racine: &|c| champ(c, 1), colorer: &|l| l.iter().enumerate().map(|(i, n)| (n.clone(), i as i64)).collect() });
            println!("memoires : {} ms", debut.elapsed().as_millis());
            ecrire(sortie, &json!({ "memoires": r, "fiches": (0..).map_while(|i| memoire::fiche(&format!("m{i}"))).collect::<Vec<_>>() }));
        }
        ["git", depots, de, a, sortie] => {
            let l: Vec<git::Projet> = lire(depots).as_array().unwrap().iter().map(|p| git::Projet { nom: p["nom"].as_str().unwrap().into(), dossier: p["dossier"].as_str().unwrap().into() }).collect();
            git::relever_git(&l, 1);
            let commits: Vec<Value> = l.iter().map(|p| git::commits_de(&p.dossier, de.parse().unwrap(), a.parse().unwrap()).iter().map(git::Commit::json).collect()).collect();
            ecrire(sortie, &json!({ "etats": git::etats_git(), "commits": commits, "depots": l.iter().map(|p| git::depots_de(&p.dossier)).collect::<Vec<_>>() }));
        }
        _ => panic!("voir l'en-tête"),
    }
}
