mod commun;
use commun::*;
use fiche::bilan::{Essai, Tour, changements, composer, equipe_claude, essais_de, essais_du_groupe, lire_tour};
use fiche::changements::{Geste, Hunk, Retouche, comparer, hunks_de, resultat};
use fiche::relance::{Commande, commande_de, en_cours, relancable, relancer, relances};
use serde_json::{Value, json};
use std::rc::Rc;

fn h(ancien: i64, neuf: i64, l: &[&str]) -> Hunk { Hunk { ancien, neuf, lignes: l.iter().map(|x| x.to_string()).collect() } }
fn hs(l: &[Hunk]) -> Geste { Geste::Hunks(l.to_vec()) }
fn contenu(texte: &str, reecrit: bool) -> Geste { Geste::Contenu { texte: texte.into(), reecrit } }
fn morceau(a: &str, b: &str) -> Geste { Geste::Morceaux(vec![(a.into(), b.into(), false)]) }
fn inconnu(plus: i64, moins: i64) -> Geste { Geste::Inconnu { plus, moins } }
fn suite(l: &[Geste]) -> Value {
    let l: Vec<Retouche> = l.iter().enumerate().map(|(t, g)| Retouche { t: t as i64, geste: g.clone() }).collect();
    resultat(&l.iter().collect::<Vec<_>>())
}
fn vu(r: &Value) -> Value {
    let liste = |v: &Value, f: &dyn Fn(&Value) -> Value| Value::from(v.as_array().unwrap().iter().map(f).collect::<Vec<_>>());
    liste(&r["parties"], &|p| liste(p, &|b| liste(b, &|x| format!("{}{}|{}|{}", x[0].as_str().unwrap(), x[1].as_str().unwrap(), x[2], x[3]).into())))
}

#[test]
fn la_plus_courte_difference() {
    let c = |a: &[&str], b: &[&str]| {
        let l = |x: &[&str]| x.iter().map(|x| Rc::from(*x)).collect::<Vec<Rc<str>>>();
        comparer(&l(a), &l(b)).iter().map(|e| if let fiche::changements::Ligne::Vue(s, x) = e { format!("{s}{x}") } else { "…".into() }).collect::<Vec<_>>()
    };
    assert_eq!(c(&["a", "b", "c"], &["a", "x", "c", "d"]), [" a", "-b", "+x", " c", "+d"]);
    assert_eq!(c(&[], &["a"]), ["+a"]);
    assert_eq!(c(&["a"], &["a"]), [" a"]);
}
#[test]
fn des_retouches_successives_ne_montrent_que_le_resultat() {
    let un = hs(&[h(10, 10, &[" a", "-b", "+B", " c"])]);
    assert_eq!(vu(&suite(&[un.clone(), hs(&[h(11, 11, &["-B", "+BB"])])])), json!([[[" a|10|10", "-b|11|0", "+BB|0|11", " c|12|12"]]]));
    assert_eq!(suite(&[un.clone(), hs(&[h(10, 10, &[" a", "-B", "+b", " c"])])])["parties"], json!([]), "défait : plus rien");
    assert_eq!(suite(&[un.clone(), hs(&[h(11, 11, &["-B"])])])["moins"], 1);
    assert_eq!(vu(&suite(&[hs(&[h(1, 1, &["+z", " a"])]), un])), json!([[["+z|0|1", " a|1|2"], [" a|9|10", "-b|10|0", "+B|0|11", " c|11|12"]]]), "les numéros suivent les lignes ajoutées plus haut");
    assert_eq!(vu(&suite(&[hs(&[h(5, 5, &["-x", "+y", "+z"]), h(20, 21, &["-m"])])])), json!([[["-x|5|0", "+y|0|5", "+z|0|6"], ["-m|20|0"]]]));
    assert_eq!(vu(&suite(&[hs(&[h(4, 5, &["+n"])])])), json!([[["+n|0|5"]]]), "un ajout sans contexte se place après la ligne citée");
}
#[test]
fn ce_que_le_journal_ne_sait_pas_est_dit_jamais_devine() {
    let a = hs(&[h(3, 3, &["-a", "+b"])]);
    let autre = suite(&[a.clone(), hs(&[h(3, 3, &["-c", "+d"])])]);
    assert_eq!((autre["parties"].as_array().unwrap().len(), &autre["notes"]), (2, &json!(["autre"])), "le fichier a changé autrement entre-temps");
    let cache = suite(&[a.clone(), inconnu(7, 2), a]);
    assert_eq!(json!([cache["parties"].as_array().unwrap().len(), cache["notes"], cache["cache"]]), json!([2, ["inconnu"], { "plus": 7, "moins": 2 }]));
    assert_eq!(suite(&[inconnu(0, 0)])["parties"], json!([]));
    assert_eq!(suite(&[contenu("a\nb\n", true)])["notes"], json!(["reecrit"]));
    assert_eq!(suite(&[Geste::Efface(None)])["notes"], json!(["efface"]));
    let long = suite(&[contenu(&"x\n".repeat(4000), false)]);
    assert_eq!(json!([long["plus"], long["reste"], long["parties"][0][0].as_array().unwrap().len()]), json!([4000, 2500, 1500]));
}
#[test]
fn sans_numero_de_ligne_le_texte_retrouve_sa_place() {
    assert_eq!(vu(&suite(&[contenu("un\ndeux\n", false), morceau("deu", "DEU")])), json!([[["+un|0|1", "+DEUx|0|2"]]]));
    assert_eq!(vu(&suite(&[hs(&[h(8, 8, &[" a", "+b"])]), morceau("b", "c")])), json!([[[" a|8|8", "+c|0|9"]]]));
    assert_eq!(vu(&suite(&[morceau("a\nb", "a\nc"), morceau("c", "d")])), json!([[[" a|0|0", "-b|0|0", "+d|0|0"]]]));
}
#[test]
fn claude_sous_agents_compris() {
    let d = Dossier::neuf("chg");
    let mut l = vec![
        moi("Vas-y"), outil("1", "Edit", json!({ "file_path": sous("a.js"), "old_string": "x", "new_string": "y" })),
        rendu("1", "ok", json!({ "structuredPatch": [{ "oldStart": 4, "oldLines": 1, "newStart": 4, "newLines": 1, "lines": ["-x", "+y"] }] }), false),
        outil("2", "Bash", json!({ "command": "sed -i s/y/z/ a.js" })),
        rendu("2", "ok", json!({ "bashEditDiff": { "changedFiles": [sous("a.js"), sous("gros.js")], "changedLines": [{ "added": 1, "removed": 1 }, { "added": 703, "removed": 700 }], "files": [{ "filePath": sous("a.js"), "hunks": [{ "oldStart": 4, "oldLines": 1, "newStart": 4, "newLines": 1, "lines": ["-y", "+z"] }] }] } }), false),
    ];
    l.extend(vec![json!({ "type": "system" }); 6]);
    let f = d.journal("c.jsonl", &l);
    let mut l = vec![moi("Mission"); 6];
    l.extend([outil("9", "Edit", json!({ "file_path": sous("a.js"), "old_string": "z", "new_string": "fin" })), rendu("9", "ok", Value::Null, false)]);
    d.journal("c/subagents/agent-a1.jsonl", &l);
    let r = lire_tour(&f, "claude", false, "").unwrap();
    let autres = equipe_claude(&f, r.debut);
    let tours: Vec<Tour> = std::iter::once(r).chain(autres).collect();
    let c = changements(&tours, &[P.into()]);
    let v = |n: &str| c["fichiers"].as_array().unwrap().iter().find(|x| x["nom"] == n).unwrap();
    assert_eq!(vu(v("a.js")), json!([[["-x|4|0", "+fin|0|4"]]]));
    assert_eq!((&v("gros.js")["parties"], &v("gros.js")["cache"]), (&json!([]), &json!({ "plus": 703, "moins": 700 })));
    let cles = |v: &Value| v["fichiers"].as_array().unwrap().iter().map(|x| x["cle"].clone()).collect::<Vec<_>>();
    assert_eq!(cles(&c), cles(&composer(&tours, &[P.into()], |_| false)));
    assert!(!c.to_string().contains("Projets"));
}
#[test]
fn codex_creation_retouche_deplacement_suppression() {
    let d = Dossier::neuf("chg");
    let x = |p: Value| json!({ "type": "event_msg", "payload": p });
    let fait = |changes: Value| x(json!({ "type": "item_completed", "item": { "type": "FileChange", "status": "completed", "changes": changes } }));
    assert_eq!(hunks_de("@@ -2 +2,2 @@\n a\n+b\n"), [h(2, 2, &[" a", "+b"])]);
    let f = d.journal("x.jsonl", &[
        x(json!({ "type": "task_started" })), x(json!({ "type": "item_completed", "item": { "type": "UserMessage" } })),
        fait(json!({ sous("a.py"): { "type": "add", "content": "un\ndeux\n" }, sous("b.py"): { "type": "delete", "content": "vieux\n" }, sous("c.py"): { "type": "update", "unified_diff": "@@ -7 +7 @@\n-p\n+q\n", "move_path": sous("d.py") } })),
        fait(json!({ sous("a.py"): { "type": "update", "unified_diff": "@@ -2 +2 @@\n-deux\n+trois\n" } })),
    ]);
    let c = changements(&[lire_tour(&f, "codex", false, "").unwrap()], &[P.into()]);
    let v = |n: &str| c["fichiers"].as_array().unwrap().iter().find(|x| x["nom"] == n).unwrap();
    assert_eq!(vu(v("a.py")), json!([[["+un|0|1", "+trois|0|2"]]]));
    assert_eq!(vu(v("b.py")), json!([[["-vieux|1|0"]]]));
    assert_eq!(vu(v("d.py")), json!([[["-p|7|0", "+q|0|7"]]]));
    assert_eq!(v("c.py")["notes"], json!(["deplace"]));
}
#[test]
fn antigravity_ses_retouches_passent_par_la_meme_porte() {
    let d = Dossier::neuf("chg");
    let l = [
        json!({ "type": "USER_INPUT", "content": "Vas-y" }),
        json!({ "type": "PLANNER_RESPONSE", "step_index": 1, "tool_calls": [{ "name": "edit_file", "args": { "Path": sous("a.h"), "Edits": [{ "Target": "a\nb", "Replacement": "a\nc" }] } }] }),
        json!({ "type": "GENERIC", "step_index": 2, "content": "Applied 1 edits" }),
    ];
    let s: String = l.into_iter().enumerate().map(|(i, e)| { let mut l = json!({ "created_at": format!("2026-12-27T10:00:0{i}Z") }); l.as_object_mut().unwrap().extend(e.as_object().unwrap().clone()); format!("{l}\n") }).collect();
    let tour = lire_tour(&d.poser("g.jsonl", s), "antigravity", false, P).unwrap();
    assert!(tour.fichiers.iter().all(|f| f.cwd == P)); // son journal ne dit pas le dossier
    let c = changements(&[tour], &[P.into()]);
    assert_eq!(vu(&c["fichiers"][0]), json!([[[" a|0|0", "-b|0|0", "+c|0|0"]]]));
}

// ---------- Relancer ----------
fn lignes(c: &str) -> Vec<Option<String>> { essais_de(c).iter().map(|e| commande_de(e).map(|c| c.ligne)).collect() }
#[test]
fn seules_les_commandes_sures_se_relancent_sans_ce_qui_les_entoure() {
    assert_eq!(lignes("cd app && rm -rf out && timeout 60 npx vitest run a.test.ts 2>&1 | tail -5; git push"), [Some("npx vitest run a.test.ts".into())]);
    assert_eq!(lignes("./node_modules/.bin/jest 'mon test' tests/a"), [Some(r#".\node_modules\.bin\jest "mon test" tests/a"#.into())]);
    assert_eq!(lignes("node --test tests/*.mjs"), [Some("node --test tests/*.mjs".into())]);
    assert_eq!(commande_de(&essais_de("TZ=UTC npx jest")[0]), Some(Commande { ligne: "npx jest".into(), env: vec![("TZ".into(), "UTC".into())] }));
    for c in ["npm run build", "npx vitest run $CIBLE", "npx jest $(git ls-files)", "for f in a b; do npx jest $f; done", "./Outils/Essai.ps1", "npm run test:watch", "npx vitest --ui", "npx jest -u", "npx eslint . --fix", "npm run lint:fix", "UnrealEditor-Cmd.exe X -ExecCmds=\"Automation RunTests A\"", "npx jest %PATH%", "pytest tests/*.py"] {
        assert!(lignes(c).iter().all(|l| l.is_none()), "{c}");
    }
}
#[test]
fn un_essai_relance_remplace_le_resultat_du_journal_un_seul_a_la_fois() {
    let attendre = || { for _ in 0..300 { if en_cours().is_none() { return; } std::thread::sleep(std::time::Duration::from_millis(100)); } panic!("trop long"); };
    let d = Dossier::neuf("chg");
    let projet = d.ici("projet avec espaces");
    let ecrire = |n: u8| d.poser("projet avec espaces/a.test.mjs", format!("import test from 'node:test'; import assert from 'node:assert'; test('t', () => assert.equal(1, {n})); console.log('BUREAU=' + process.env.BUREAU_SECRET);"));
    ecrire(1);
    let debut = socle::js::maintenant() - 60_000;
    let tour = || {
        let mut essais: Vec<Essai> = essais_de("node --test a.test.mjs | tail -1").into_iter().map(|e| Essai { dossier: projet.clone(), t: debut, ..e }).collect();
        essais.extend(relances("claude:x"));
        [Tour { essais, debut, t: debut, ..Default::default() }]
    };
    let voir = || composer(&tour(), &[], relancable)["essais"][0].clone();
    let avant = voir();
    assert_eq!(json!([avant["etat"], avant["relancable"], avant["n"]]), json!(["inconnu", true, 1]));
    assert!(!avant.to_string().contains("espaces"), "ni dossier, ni commande pour la page");
    unsafe { std::env::set_var("BUREAU_SECRET", "non") };
    let cle = avant["cle"].as_str().unwrap();
    let l = essais_du_groupe(&tour(), cle);
    assert!(essais_du_groupe(&tour(), "inventee").is_empty());
    assert!(!relancer("claude:x", "inventee", vec![]));
    assert!(relancer("claude:x", cle, l.clone()));
    assert!(!relancer("claude:y", cle, l.clone()), "un autre tourne");
    attendre();
    let reussi = voir();
    assert_eq!(json!([reussi["etat"], reussi.get("relancable"), reussi["n"]]), json!(["reussi", null, 1]));
    assert!(reussi["relance"].as_i64().unwrap() > debut);
    let sortie = reussi["sortie"].as_str().unwrap();
    assert!(sortie.contains("pass 1") && sortie.contains("BUREAU=undefined"), "{sortie}");
    ecrire(2);
    assert!(relancer("claude:x", cle, l.clone()));
    attendre();
    assert_eq!(json!([voir()["etat"], voir()["relancable"]]), json!(["echoue", true]));
    std::fs::remove_dir_all(&projet).unwrap();
    assert!(!relancable(&l), "dossier disparu");
}
