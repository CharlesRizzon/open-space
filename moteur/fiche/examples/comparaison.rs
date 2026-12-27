//! Pour comparer ce moteur à l'original : lit de vrais journaux, ou des cas préparés, et écrit ce que chaque module en dit, une ligne de JSON par cas.
//! `comparaison journaux liste.jsonl` (lignes `[fichier, équipe]`) ou `comparaison cas cas.jsonl` (lignes `[fonction, …]`).
use fiche::{bilan, lieu, lire, medias, relance};
use serde_json::{Value, json};
use socle::js::{self, Lire};
use std::io::{BufRead, BufWriter, Write};
use std::sync::{Arc, Mutex};
use std::time::Instant;

fn empreinte(h: &mut u32, s: &str) { for u in s.encode_utf16().chain([10]) { *h = (*h ^ u as u32).wrapping_mul(16_777_619); } }
/// Un projet inventé, qui ne dépend que du chemin.
fn projet(c: &str) -> String {
    let l: Vec<&str> = c.split('\\').collect();
    if c.contains("AppData") { "?".into() } else if l.len() > 4 && l[1] == "Users" { l[4].into() } else { String::new() }
}
fn essai(e: &bilan::Essai) -> Value {
    let temoin = match &e.temoin { None => Value::Null, Some(bilan::Temoin::Texte(t)) => json!({ "texte": t }), Some(bilan::Temoin::Code(c)) => json!({ "code": c }) };
    json!([e.genre, e.nom, e.commande, e.connu, e.signes, e.dossier, e.cible, e.boucle, e.filtre, e.code, e.prouve, e.seul, temoin, relance::commande_de(e).map(|c| json!([c.ligne, c.env]))])
}
fn cas(l: &[Value]) -> Value {
    let s = |i: usize| l.get(i).map_or("", |v| v.s());
    match s(0) {
        "commande" => {
            let e = bilan::essais_de(s(1));
            let juger = |c| bilan::juger(&e, c, s(2)).iter().map(|e| e.nom()).collect::<Vec<_>>();
            json!([e.iter().map(essai).collect::<Vec<_>>(), bilan::ecrit(s(1)), juger(Some(0)), juger(Some(1)), juger(None), lieu::chemins(s(1))])
        }
        "texte" => json!(bilan::a_essayer(s(1), "")),
        "cites" => json!(medias::cites(s(1), s(2))),
        "chemin" => json!([js::normaliser(s(1)), js::joindre(s(2), s(1)), js::nom_de(s(1)), js::parent(s(1)), bilan::chemin_net(s(1), s(2)), bilan::hors(s(1))]),
        _ => Value::Null,
    }
}
fn journal(fichier: &str, equipe: &str) -> Value {
    let (codex, agy) = (equipe == "codex", equipe == "antigravity");
    let mut temps = vec![];
    let mut chrono = |t: Instant| temps.push(t.elapsed().as_millis() as u64);
    let t = Instant::now();
    let tours: Vec<bilan::Tour> = bilan::lire_tour(fichier, equipe, false, "").map(|r| { let autres = if equipe == "claude" { bilan::equipe_claude(fichier, r.debut) } else { vec![] }; std::iter::once(r).chain(autres).collect() }).unwrap_or_default();
    let mut racines: Vec<String> = vec![];
    for f in tours.iter().take(1).flat_map(|r| r.fichiers.iter()) { if !f.cwd.is_empty() && !racines.contains(&f.cwd) { racines.push(f.cwd.clone()); } }
    let entier = bilan::lire_tour(fichier, equipe, true, "").map(|r| bilan::composer(&[r], &[], |_| false));
    chrono(t);
    let t = Instant::now();
    let (fiche, changements) = (bilan::composer(&tours, &racines, relance::relancable), if tours.is_empty() { Value::Null } else { bilan::changements(&tours, &racines) });
    chrono(t);
    let t = Instant::now();
    let lecture = lire::derniere_reponse(fichier, equipe);
    chrono(t);
    let t = Instant::now();
    let vus = Arc::new(Mutex::new((0u32, 2_166_136_261u32)));
    let note = vus.clone();
    let d = lieu::detective(move |c| { let mut v = note.lock().unwrap(); v.0 += 1; empreinte(&mut v.1, c); projet(c) });
    let lieux: Vec<String> = (0..3).map(|_| { d.nouveau_releve(); d.lieu(fichier, codex, agy) }).collect();
    chrono(t);
    let t = Instant::now();
    let mut m = medias::medias(&[medias::Source { fichier: fichier.into(), codex, agy, cwd: String::new() }], &[]);
    if let Some(l) = m["medias"].as_array_mut() { for x in l { x["cle"] = Value::Null; } }
    chrono(t);
    let v = *vus.lock().unwrap();
    json!({ "temps": temps, "fiche": fiche, "entier": entier, "changements": changements, "lecture": lecture, "lieux": lieux, "chemins": [v.0, v.1], "medias": m })
}
fn main() {
    let a: Vec<String> = std::env::args().collect();
    let entree = std::io::BufReader::new(std::fs::File::open(&a[2]).expect("la liste"));
    let mut sortie = BufWriter::new(std::io::stdout().lock());
    for l in entree.lines() {
        let l: Value = serde_json::from_str(&l.expect("une ligne")).expect("du JSON");
        let r = if a[1] == "cas" { cas(l.l()) } else { journal(l[0].s(), l[1].s()) };
        writeln!(sortie, "{r}").expect("la sortie");
    }
}
