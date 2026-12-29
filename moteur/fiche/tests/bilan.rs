mod commun;
use commun::*;
use fiche::bilan::{Etat, a_essayer, composer, equipe_claude, essais_de, juger, lire_tour, verifications_bloquees};
use serde_json::{Value, json};

fn etats(commande: &str, code: Option<i64>, sortie: &str) -> Vec<&'static str> { juger(&essais_de(commande), code, sortie).into_iter().map(|e| e.nom()).collect() }
fn fiche(f: &str, equipe: &str) -> Value { composer(&[lire_tour(f, equipe, false, "").unwrap()], &[P.into()], |_| false) }
fn paires(l: &Value, a: &str, b: &str) -> Vec<(String, String)> { l.as_array().unwrap().iter().map(|x| (x[a].as_str().unwrap().into(), x[b].as_str().unwrap().into())).collect() }
fn deux(l: &[(&str, &str)]) -> Vec<(String, String)> { l.iter().map(|(a, b)| (a.to_string(), b.to_string())).collect() }

#[test]
fn reussi_demande_une_preuve() {
    let z = Some(0);
    assert_eq!(etats("npx vitest run", z, ""), ["reussi"]);
    assert_eq!(etats("cd app && npm run build", z, ""), ["reussi"]);
    assert_eq!(etats("npx vitest run | tail -5", z, "Duration 2s"), ["inconnu"]); // le tuyau masque le code de sortie
    assert_eq!(etats("npx vitest run | tail -5", z, " Test Files  2 passed (2)\n      Tests  9 passed (9)"), ["reussi"]);
    assert_eq!(etats("npm run build; git status", z, ""), ["inconnu"]); // le code est celui de la dernière commande
    assert_eq!(etats("npm test || true", z, ""), ["inconnu"]);
    assert_eq!(etats("for f in a b; do npx jest $f; done", z, ""), ["inconnu"]);
    assert_eq!(etats("npx jest | grep \"^Tests:\"", z, "Tests: 9 passed, 9 total"), ["inconnu"]); // une suite en échec serait passée inaperçue
    assert_eq!(etats("./Outils/Essai.ps1", z, ""), ["inconnu"]); // un script maison peut finir à 0 sans avoir réussi
    assert_eq!(etats("npx vitest run", None, ""), ["inconnu"]);
}
#[test]
fn un_echec_se_voit_meme_derriere_un_tuyau() {
    assert_eq!(etats("npx jest", Some(1), ""), ["echoue"]);
    assert_eq!(etats("node --test tests/ | tail -9", Some(0), "ℹ pass 3\nℹ fail 1"), ["echoue"]);
    assert_eq!(etats("uv run pytest -q | tail -3", Some(0), "1 failed, 12 passed in 3.20s"), ["echoue"]);
    assert_eq!(etats("npx tsc --noEmit | head", Some(0), "a.ts(1,2): error TS2304: x"), ["echoue"]);
}
#[test]
fn un_temoin_affiche_vaut_un_code_de_sortie() {
    assert_eq!(etats("npm run build > /dev/null 2>&1 && echo BUILD_OK; git status", Some(0), "BUILD_OK\n"), ["reussi"]);
    assert_eq!(etats("npx tsc --noEmit; echo \"tsc=$?\"; ls", Some(0), "tsc=0\na"), ["reussi"]);
    assert_eq!(etats("npx tsc --noEmit; echo \"tsc=$?\"; ls", Some(0), "tsc=2\na"), ["echoue"]);
    assert_eq!(etats("npx tsc | tail; echo \"tsc=$?\"", Some(0), "tsc=0"), ["inconnu"]);
}
#[test]
fn parler_d_un_test_n_est_pas_le_lancer() {
    for c in ["cat > a.md <<'E'\nnpx jest\nE", "git commit -m \"npm test passe\"", "grep -rn \"npm run build\" .", "cat tests/a.test.mjs", "npx vitest --version"] { assert!(essais_de(c).is_empty(), "{c}"); }
}
#[test]
fn plusieurs_lancements_dans_une_commande_gardent_chacun_leur_resultat() {
    assert_eq!(etats("npx jest a | tail -5; npx jest b | tail -5", Some(0), "Test Suites: 1 failed, 1 total\nTests: 1 failed, 1 total\nTest Suites: 1 passed, 1 total\nTests: 2 passed, 2 total"), ["echoue", "reussi"]);
}
#[test]
fn ce_qui_reste_a_essayer_vient_des_phrases_de_l_agent() {
    assert_eq!(a_essayer("C'est corrigé.\n\nIl reste à tester la manette. Le son n'a pas été vérifié.", ""), ["Il reste à tester la manette.", "Le son n'a pas été vérifié."]);
    assert!(a_essayer("J'ai compilé une copie pour vérifier. Tout passe. Rien ne reste à tester.", "").is_empty());
    assert_eq!(a_essayer("C'est prêt.", "Relance l’app pour voir le menu."), ["Relance l’app pour voir le menu."]);
}
#[test]
fn refus_claude_commandes_non_lancees_et_outils_groupes() {
    let d = Dossier::neuf("refus-claude");
    let refus = |id| rendu(id, "Permission for this tool use was denied. This session has no approval surface.", json!({}), true);
    let recherche = |id| outil(id, "Grep", json!({ "path": sous("secret") }));
    let b = fiche(&d.journal("c.jsonl", &[
        moi("Vérifie"), recherche("a"), refus("a"), refus("a"), recherche("b"), refus("b"),
        outil("c", "Bash", json!({ "command": "cargo build --manifest-path secret/Cargo.toml" })), refus("c"),
        dit("J’ai écrit la correction, mais je n’ai pas pu la compiler."),
    ]), "claude");
    assert_eq!(b["essais"], json!([]));
    assert_eq!(b["refus"][0]["outil"], "Bash");
    assert_eq!(b["refus"][1], json!({"outil":"Grep","motif":"Aucun moyen de demander ton accord","n":2}));
    assert_eq!(b["bloque"], json!(["J’ai écrit la correction, mais je n’ai pas pu la compiler.", "cargo build · Aucun moyen de demander ton accord"]));
    assert!(!b.to_string().contains("secret"));
}
#[test]
fn codex_refus_et_reprise_sur_la_bonne_cible() {
    let d = Dossier::neuf("refus-codex");
    let commande = |c: &str, sortie: &str| json!({"payload":{"type":"item_completed","item":{"type":"CommandExecution","command":["pwsh","-Command",c],"cwd":P,"exit_code":1,"aggregated_output":sortie}}});
    let f = d.journal("x.jsonl", &[
        commande("node --test a.js", "browserType.launch: spawn EPERM"),
        json!({"payload":{"type":"custom_tool_call_output","output":[{"text":"browserType.launch: spawn EPERM"}]}}),
        commande("git status", "sandbox denied"),
        commande("npm run build", "Exit code 1"),
        json!({"payload":{"type":"message","role":"assistant","content":[{"text":"Je n'ai pas pu lancer les tests."}]}}),
    ]);
    let mut r = lire_tour(&f, "codex", false, "").unwrap();
    let essai = |nom| {
        let mut e = essais_de(nom).remove(0);
        e.dossier = P.into();
        e.relance = true;
        e.etat = Etat::Reussi;
        e.t = i64::MAX;
        e
    };
    r.essais.push(essai("node --test b.js"));
    let b = composer(&[r.clone()], &[], |_| false);
    assert_eq!(b["refus"], json!([{"outil":"Terminal","motif":"Accès ou lancement refusé","n":2}]));
    assert_eq!(b["bloque"].as_array().unwrap().len(), 2);
    assert_eq!(b["essais"][0]["etat"], "echoue");
    r.essais.push(essai("node --test a.js"));
    let b = composer(&[r], &[], |_| false);
    assert!(b["bloque"].is_null());
    assert_eq!(b["reste"], json!([]));
    assert_eq!(b["refus"][0]["n"], 2);
}
#[test]
fn distinguer_une_verification_bloquee_d_un_conseil_et_d_une_reprise() {
    for s in ["Je n'ai pas pu lire tes conversations pour vérifier.", "Le rendu visuel reste à vérifier.", "Tests non exécutés", "I couldn't run the tests."] {
        assert_eq!(verifications_bloquees(s), [s]);
    }
    for s in ["Tu peux tester la manette.", "Tout passe.", "Je n’ai pas pu lancer les tests au début, mais ils passent maintenant.", "Je n’ai pas pu publier.", "> Tests bloqués"] {
        assert!(verifications_bloquees(s).is_empty(), "{s}");
    }
}
#[test]
fn claude_seulement_le_dernier_tour_sous_agents_compris_sans_chemin_complet() {
    let d = Dossier::neuf("bilan");
    let edit = |id, nom, f: &str| outil(id, nom, json!({ "file_path": sous(f) }));
    let bash = |id, c: &str| outil(id, "Bash", json!({ "command": c }));
    let f = d.journal("c.jsonl", &[
        moi("Avant"), edit("0", "Edit", "vieux.js"), ok("0"), dit("Fait."),
        moi("Vas-y"), edit("1", "Edit", "src\\menu.js"), ok("1"), edit("2", "Write", "refus.js"), rendu("2", "refusé", json!({}), true),
        bash("3", "sed -i s/a/b/ style.css"), rendu("3", "", json!({ "bashEditDiff": { "files": [], "changedFiles": [sous("style.css")] } }), false),
        bash("4", "npx vitest run"), rendu("4", "Exit code 1\n Tests  1 failed (1)", json!({}), true), bash("5", "npx vitest run"), ok("5"),
        outil("6", "Bash", json!({ "command": "npm run build", "run_in_background": true })), rendu("6", "lancé", json!({ "backgroundTaskId": "b" }), false),
        json!({ "type": "user", "origin": { "kind": "task-notification" }, "message": { "content": "<task-notification><tool-use-id>6</tool-use-id><status>completed</status><summary>x completed (exit code 0)</summary></task-notification>" } }),
        dit("Terminé. Il reste à tester la manette."),
    ]);
    let mut l = vec![moi("Mission"); 6];
    l.extend([edit("9", "Write", "aide.js"), rendu("9", "ok", json!({ "type": "create" }), false)]);
    d.journal("c/subagents/agent-a1.jsonl", &l);
    let r = lire_tour(&f, "claude", false, "").unwrap();
    let autres = equipe_claude(&f, r.debut);
    let b = composer(&std::iter::once(r).chain(autres).collect::<Vec<_>>(), &[P.into()], |_| false);
    let mut fichiers = paires(&b["fichiers"], "nom", "sorte");
    fichiers.sort();
    assert_eq!(fichiers, deux(&[("aide.js", "cree"), ("src/menu.js", "modifie"), ("style.css", "modifie")]));
    assert_eq!(paires(&b["essais"], "nom", "etat"), deux(&[("vitest", "reussi"), ("npm run build", "reussi")]));
    assert_eq!(json!([b["essais"][0]["n"], b["essais"][1]["n"], b["reste"], b["nonLance"], b["equipe"]]), json!([2, 1, ["Il reste à tester la manette."], false, 1]));
    assert!(!b.to_string().contains("Projets"));
}
#[test]
fn un_dernier_message_qui_ne_change_rien_laisse_voir_le_travail_d_avant() {
    let d = Dossier::neuf("bilan");
    let b = fiche(&d.journal("g.jsonl", &[
        moi("Vas-y"), outil("1", "Edit", json!({ "file_path": sous("a.js") })), ok("1"), moi("Teste"), outil("2", "Bash", json!({ "command": "npx vitest run" })), ok("2"),
        moi("Fais le commit"), outil("3", "Bash", json!({ "command": "git commit -m x" })), ok("3"), dit("D'après son rapport, que je n'ai pas vérifié :"),
    ]), "claude");
    assert_eq!(json!([b["total"], b["ancien"], b["nonLance"], b["reste"]]), json!([1, true, false, []])); // le test lancé entre-temps compte avec
}
#[test]
fn une_modification_apres_le_dernier_test_est_signalee_et_du_code_sans_test_aussi() {
    let d = Dossier::neuf("bilan");
    let base = [moi("Vas-y"), outil("1", "Bash", json!({ "command": "npx vitest run" })), ok("1"), outil("2", "Edit", json!({ "file_path": sous("a.js") })), ok("2")];
    let suite = [outil("3", "Bash", json!({ "command": "npm run build" })), ok("3")];
    let b = fiche(&d.journal("mixte.jsonl", &[&base[..], &suite[..]].concat()), "claude");
    assert_eq!(b["essais"][0]["avant"], true);
    assert_eq!(b["essais"][1]["apres"], true);
    assert_eq!(fiche(&d.journal("d.jsonl", &base), "claude")["essais"][0]["avant"], true);
    assert_eq!(fiche(&d.journal("e.jsonl", &[&base[..1], &base[3..]].concat()), "claude")["nonLance"], true);
    assert_eq!(fiche(&d.journal("f.jsonl", &[base[0].clone(), outil("3", "Edit", json!({ "file_path": sous("LISEZ.md") })), ok("3")]), "claude")["nonLance"], false);
}
#[test]
fn codex_fichiers_codes_de_sortie_et_ecritures_par_script() {
    let d = Dossier::neuf("bilan");
    let x = |p: Value| json!({ "type": "event_msg", "payload": p });
    let fait = |i: Value| x(json!({ "type": "item_completed", "item": i }));
    let commande = |c: &str, code: i64, sortie: &str| fait(json!({ "type": "CommandExecution", "command": ["pwsh", "-Command", c], "cwd": "file:///C:/Projets/Demo", "exit_code": code, "aggregated_output": sortie }));
    let b = fiche(&d.journal("x.jsonl", &[
        x(json!({ "type": "task_started" })), fait(json!({ "type": "UserMessage" })), commande("npm test", 1, ""), x(json!({ "type": "task_complete" })), x(json!({ "type": "task_started" })), fait(json!({ "type": "UserMessage" })),
        fait(json!({ "type": "FileChange", "status": "completed", "changes": { sous("a.py"): { "type": "add" }, sous("b.py"): { "type": "delete" } } })), commande("Set-Content notes.txt 'x'", 0, ""),
        commande("dotnet build | Select-Object -Last 3", 0, "Build succeeded."), commande("./Outils/Essai.ps1", 0, ""),
        json!({ "type": "response_item", "payload": { "type": "message", "role": "assistant", "content": [{ "text": "Prêt à essayer dans le jeu." }] } }), x(json!({ "type": "task_complete" })),
    ]), "codex");
    assert_eq!(paires(&b["fichiers"], "nom", "sorte"), deux(&[("a.py", "cree"), ("b.py", "supprime")]));
    assert_eq!(b["flou"], true);
    assert_eq!(paires(&b["essais"], "nom", "etat"), deux(&[("dotnet build", "reussi"), ("Essai.ps1", "inconnu")]));
    assert_eq!(b["reste"], json!(["Prêt à essayer dans le jeu."]));
}
#[test]
fn le_dossier_d_un_essai_suit_les_cd_et_reste_vide_au_moindre_doute() {
    let d = Dossier::neuf("bilan");
    let dossiers = |c: &str| -> Vec<String> {
        let f = d.journal("cd.jsonl", &[moi("Vas-y"), outil("1", "Bash", json!({ "command": c })), ok("1")]);
        lire_tour(&f, "claude", false, "").unwrap().essais.iter().map(|e| e.dossier.replace(P, "~")).collect()
    };
    for (c, attendu) in [
        ("npm test", "~"), ("cd api && npm test", r"~\api"), ("(cd api && npm test 2>&1 | tail -20)", r"~\api"), ("cd web && npm run build && cd .. && npm test", r"~\web|~"), ("cd a; cd b; npm test", r"~\a\b"),
        ("(cd api && npm test); npm test", r"~\api|~"), ("(cd api); npm test", "~"), ("X=$(cd api && npm test); npm test", r"~\api|~"), ("pushd 'api' 2>/dev/null; npm test", r"~\api"), ("cd /c/Autre && cd x && npm test", r"c:\Autre\x"),
        ("cd \"$REPO\" && npm test", ""), ("cd ~/projet && npm test", ""), ("cd \"$REPO\" && cd api && npm test", ""), ("cd \"$REPO\"; cd C:/Autre; npm test", r"C:\Autre"), ("cd - && npm test", ""), ("cd \"$(git rev-parse --show-toplevel)\" && npm test", ""),
        ("if (Test-Path x) { cd x }; npm test", ""), ("echo \"(cd x\"; npm test", "~"), ("Set-Location -LiteralPath 'C:\\Autre'; npm test", r"C:\Autre"),
    ] { assert_eq!(dossiers(c).join("|"), attendu, "{c}"); }
}
#[test]
fn la_ligne_du_resultat_donne_deja_le_dossier_ou_la_commande_est_allee() {
    let d = Dossier::neuf("bilan");
    let ici = |mut e: Value, cwd: &str| { e["cwd"] = cwd.into(); e };
    let bash = |id, c: &str, cwd: &str| ici(outil(id, "Bash", json!({ "command": c })), cwd);
    let web = sous("web");
    let f = d.journal("cwd.jsonl", &[moi("Vas-y"), bash("1", "cd web && npm test", P), ici(ok("1"), &web), bash("2", "npm test", &web), ici(ok("2"), &web)]);
    assert_eq!(lire_tour(&f, "claude", false, "").unwrap().essais.iter().map(|e| e.dossier.clone()).collect::<Vec<_>>(), [web.clone(), web]);
}
#[test]
fn un_test_en_arriere_plan_fini_pendant_que_claude_travaille_a_son_resultat() {
    let d = Dossier::neuf("bilan");
    for (code, attendu) in [("completed (exit code 0)", "reussi"), ("failed with exit code 1", "echoue")] {
        let avis = format!("<task-notification><task-id>b</task-id><tool-use-id>1</tool-use-id><status>completed</status><summary>x {code}</summary></task-notification>");
        let f = d.journal("fond.jsonl", &[
            moi("Vas-y"), outil("1", "Bash", json!({ "command": "cargo test", "run_in_background": true })), rendu("1", "lancé", json!({ "backgroundTaskId": "b" }), false),
            json!({ "type": "attachment", "attachment": { "type": "queued_command", "commandMode": "task-notification", "prompt": avis } }), dit("Je continue."),
        ]);
        assert_eq!(paires(&fiche(&f, "claude")["essais"], "nom", "etat"), deux(&[("cargo test", attendu)]));
    }
}

#[test]
fn bilan_node_affiche_les_comptes_par_cible_sans_commande_ni_sortie_privee() {
    let d = Dossier::neuf("preuves");
    let commande = |c: &str, sortie: &str| json!({"payload":{"type":"item_completed","item":{"type":"CommandExecution","command":["pwsh","-Command",c],"cwd":P,"exit_code":0,"aggregated_output":sortie}}});
    let b = fiche(&d.journal("x.jsonl", &[
        commande("node --test tests/a.test.mjs", "ℹ pass 1\nℹ fail 0"),
        commande("node --test tests/a.test.mjs 2>&1 | tail -60", "secret\nℹ tests 56\nℹ pass 54\nℹ fail 1\nℹ cancelled 0\nℹ skipped 1\nℹ todo 0"),
        commande("node --test C:/secret/b.test.mjs --token secret", ""),
    ]), "codex");
    let e = &b["essais"][0];
    assert_eq!(e["etat"], "echoue");
    assert_eq!(e["details"].as_array().map(Vec::len), Some(2));
    let a = &e["details"][0];
    assert_eq!(a["cible"], "a.test.mjs");
    assert_eq!(a["compte"], json!({"reussis":54,"echoues":1,"ignores":1,"annules":0}));
    assert!(a["code"].is_null());
    assert_eq!(e["details"][1]["code"], 0);
    assert!(!b.to_string().contains("secret"));
}

#[test]
fn bilan_claude_distingue_script_filtre_aucun_test_et_resultats_partages() {
    let d = Dossier::neuf("preuves");
    let lire = |c: &str, s: &str| fiche(&d.journal("c.jsonl", &[
        moi("Vérifie"), outil("a", "Bash", json!({"command":c})), rendu("a", s, json!({}), false)
    ]), "claude")["essais"][0].clone();
    let script = lire("node tests/essais.mjs dev arrivees 2>&1 | tail -60", "ℹ pass 2\nℹ fail 1");
    assert_eq!(script["etat"], "echoue");
    assert_eq!(script["details"][0]["compte"]["reussis"], 2);
    assert_eq!(lire("node --test", "# tests 0\n# pass 0\n# fail 0")["etat"], "inconnu");
    assert_eq!(lire("cargo test", "test result: ok. 0 passed; 0 failed; 0 ignored; 1 filtered out")["etat"], "inconnu");
    let rust = lire("cargo test", "test result: ok. 3 passed; 0 failed; 2 ignored;\ntest result: ok. 0 passed; 0 failed; 0 ignored;");
    assert_eq!(rust["details"][0]["compte"]["reussis"], 3);
    for (c, s) in [
        ("pytest", "=== 1 failed, 4 passed, 2 skipped in 0.41s ==="),
        ("npx jest", "Test Suites: 1 failed, 1 total\nTests: 1 failed, 2 skipped, 4 passed, 7 total"),
        ("npx vitest run", "Test Files  1 failed (1)\nTests  1 failed | 4 passed | 2 skipped (7)"),
    ] {
        let b = lire(c, s);
        assert_eq!(b["etat"], "echoue");
        assert_eq!(b["details"][0]["compte"], json!({"reussis":4,"echoues":1,"ignores":2,"annules":0}), "{c}");
    }
    let deux = "node --test a.js | tail; node --test b.js | tail";
    let b = lire(deux, "# pass 2\n# fail 1\n# pass 6\n# fail 0");
    assert_eq!(b["details"][0]["compte"]["echoues"], 1);
    assert_eq!(b["details"][1]["compte"]["reussis"], 6);
    let incomplet = lire(deux, "# pass 6\n# fail 0");
    assert_eq!(incomplet["etat"], "inconnu");
    assert!(incomplet["details"][0]["compte"].is_null());
}

#[test]
fn un_script_du_projet_qui_affiche_le_bilan_de_son_outil_est_cru() {
    let z = Some(0);
    assert_eq!(etats("node tests/essais.mjs dev sons", z, "ℹ tests 5\nℹ pass 5\nℹ fail 0\nℹ skipped 0"), ["reussi"]);
    assert_eq!(etats("node tests/essais.mjs dev sons", z, "ℹ pass 5\nℹ fail 0\nℹ pass 2\nℹ fail 1"), ["echoue"]);
    assert_eq!(etats("bash tests/essais.sh", z, "test result: ok. 4 passed; 0 failed; 0 ignored;"), ["reussi"]);
    assert_eq!(etats("./Outils/Essai.ps1 -Nom a", z, "PROOF TEST PASS | Un saut\nPROOF GEODE PASS etape=0"), ["reussi"]);
    assert_eq!(etats("./Outils/Essai.ps1 -Nom a", z, "PROOF TEST FAIL | Un saut\nPROOF GEODE PASS etape=0"), ["echoue"]);
    assert_eq!(etats("./Outils/Essai.ps1 -Nom a", z, "PROOF TEST PASS | Un saut"), ["inconnu"]); // un test sur plusieurs ne dit pas la fin
    assert_eq!(etats("node tests/essais.mjs", z, "Moteur prêt"), ["inconnu"]);
}
#[test]
fn une_boucle_sur_une_liste_ecrite_a_un_bilan_par_tour() {
    let c = |filtre: &str| format!("for f in src/a.spec.ts src/b.spec.ts; do npx vitest run $f 2>&1 | {filtre}; done");
    let bon = " Test Files  1 passed (1)\n      Tests  4 passed (4)\n";
    assert_eq!(etats(&c("tail -6"), Some(0), &bon.repeat(2)), ["reussi"]);
    assert_eq!(etats(&c("tail -6"), Some(0), bon), ["inconnu"]); // un tour n'a rien affiché
    assert_eq!(etats(&c("tail -6"), Some(0), &format!("{bon} Test Files  1 failed (1)\n      Tests  1 failed | 3 passed (4)")), ["echoue"]);
    assert_eq!(etats(&c("grep Tests"), Some(0), "      Tests  4 passed (4)\n      Tests  2 passed (2)"), ["reussi"]); // un seul fichier par tour
    assert_eq!(etats("for d in src/a src/b; do npx vitest run $d | grep Tests; done", Some(0), "      Tests  4 passed (4)\n      Tests  2 passed (2)"), ["inconnu"]);
    assert_eq!(etats("for f in $(ls src); do npx vitest run $f; done", Some(0), &bon.repeat(2)), ["inconnu"]); // liste inconnue
    assert_eq!(etats("for x in a b; do echo $x; done; node --test tests/", Some(0), "a\nb\nℹ pass 3\nℹ fail 0"), ["reussi"]); // l'essai est après la boucle
}
#[test]
fn un_seul_fichier_teste_suffit_avec_le_compte_des_tests() {
    assert_eq!(etats("npx jest src/a.spec.ts | grep Tests:", Some(0), "Tests: 9 passed, 9 total"), ["reussi"]);
    assert_eq!(etats("npx jest src/a.spec.ts src/b.spec.ts | grep Tests:", Some(0), "Tests: 9 passed, 9 total"), ["inconnu"]);
    assert_eq!(etats("npx jest src/a.spec.ts | grep Tests:", Some(0), "Tests: 0 total"), ["inconnu"]);
    assert_eq!(etats("npx jest src/a.spec.ts | grep Tests:", Some(0), "Tests: 1 failed, 8 passed, 9 total"), ["echoue"]);
    assert_eq!(etats("node --test tests/ | grep -A9 failing", Some(0), "✖ failing tests:\n    code: 'ERR_ASSERTION',"), ["echoue"]); // l'échec se voit sans son bilan
    assert_eq!(etats("uv run pytest -q tests/a.py | tail -3", Some(0), "error: Failed to spawn: `pytest`\n  Caused by: program not found"), ["echoue"]);
}
#[test]
fn plusieurs_lancements_reussissent_seulement_si_aucun_echec_ne_peut_se_cacher() {
    let ok = "test result: ok. 3 passed; 0 failed; 0 ignored;\n";
    assert_eq!(etats("cargo test -p a | tail -3; cargo test -p b | tail -3", Some(0), &ok.repeat(3)), ["reussi", "reussi"]);
    assert_eq!(etats("cargo test -p a | tail -3; cargo test -p b | tail -3", Some(0), ok), ["inconnu", "inconnu"]);
    assert_eq!(etats("cargo test -p a | grep result; cargo test -p b | grep result", Some(0), &ok.repeat(3)), ["inconnu", "inconnu"]); // une erreur de compilation serait passée inaperçue
    assert_eq!(etats("cargo test -p a | tail -3; cargo test -p b | tail -3", Some(0), &format!("{ok}test result: FAILED. 1 passed; 1 failed; 0 ignored;")), ["inconnu", "inconnu"]);
}
#[test]
fn une_sortie_rangee_a_part_est_relue() {
    let d = Dossier::neuf("sorties");
    let fichier = |sous: &str, nom: &str, s: &str| d.poser(&format!("{sous}\\{nom}"), s);
    let bon = "ℹ tests 9\nℹ pass 9\nℹ fail 0\n";
    // En arrière-plan, derrière un tuyau : le code de sortie ne prouve rien, le fichier de sortie oui.
    let fond = |f: &str| fiche(&d.journal("f.jsonl", &[
        moi("Vérifie"), outil("a", "Bash", json!({"command":"node --test tests/ 2>&1 | tail -20","run_in_background":true})),
        rendu("a", "Command running in background", json!({"backgroundTaskId":"b1"}), false),
        json!({"type":"user","origin":{"kind":"task-notification"},"message":{"role":"user","content":format!("<task-notification><tool-use-id>a</tool-use-id><output-file>{f}</output-file><status>completed</status><summary>terminé (exit code 0)</summary></task-notification>")}}),
    ]), "claude")["essais"][0].clone();
    let e = fond(&fichier("tasks", "b1.output", bon));
    assert_eq!((e["etat"].as_str(), e["details"][0]["compte"]["reussis"].as_i64()), (Some("reussi"), Some(9)));
    assert_eq!(fond(&fichier("tasks", "b1.output", "ℹ pass 8\nℹ fail 1"))["etat"], "echoue");
    assert_eq!(fond(&fichier("ailleurs", "b1.output", bon))["etat"], "inconnu"); // seulement les sorties de Claude
    assert_eq!(fond("C:/absent/tasks/b1.output")["etat"], "inconnu");
    // Trop longue, Claude n'en garde que le début dans le journal.
    let longue = fichier("tool-results", "l.txt", &format!("{}\n{bon}", "✔ un test\n".repeat(400)));
    let b = fiche(&d.journal("l.jsonl", &[moi("Vérifie"), outil("a", "Bash", json!({"command":"node --test tests/ 2>&1 | tee x"})),
        rendu("a", &format!("<persisted-output>\nOutput too large (33.7KB). Full output saved to: {longue}\n\nPreview (first 2KB):\n✔ un test\n</persisted-output>"), json!({}), false)]), "claude");
    assert_eq!(b["essais"][0]["etat"], "reussi");
}
/// Les essais lancés l'un après l'autre par Codex : dossier, commande, code de sortie, sortie.
fn suite(l: &[(&str, &str, i64, &str)]) -> Value {
    let d = Dossier::neuf("finaux");
    let l: Vec<Value> = l.iter().map(|(ou, c, code, s)| json!({"payload":{"type":"item_completed","item":{"type":"CommandExecution","command":["pwsh","-Command",c],"cwd":ou,"exit_code":code,"aggregated_output":s}}})).collect();
    fiche(&d.journal("x.jsonl", &l), "codex")
}
#[test]
fn un_echec_repare_ensuite_disparait_du_bilan() {
    let copie = sous(".claude\\worktrees\\essai");
    let deux = "ℹ pass 7\nℹ fail 2\ntest at tests\\a.test.mjs:3:1\n✖ x\ntest at tests\\b.test.mjs:9:1\n✖ y";
    for (nom, l) in [
        ("un test, puis toute la suite", vec![(P, "node --test --test-name-pattern=\"même carte\" tests/a.test.mjs", 1, ""), (P, "node --test tests/", 0, "")]),
        ("un filtre élargi", vec![(P, "node --test --test-name-pattern='^la fenêtre de suivi' tests/a.test.mjs", 1, ""), (P, "node --test --test-name-pattern='^(la fenêtre de suivi|les projets)' tests/a.test.mjs", 0, "")]),
        ("un motif", vec![(P, "node --test tests/a.test.mjs", 1, ""), (P, "node --test tests/*.test.mjs", 0, "")]),
        ("la suite, puis les fichiers en échec", vec![(P, "node --test tests/", 1, deux), (P, "node --test tests/a.test.mjs", 0, ""), (P, "node --test tests/a.test.mjs tests/b.test.mjs", 0, "")]),
        ("un script du projet", vec![(P, "node tests/essais.mjs dev sons", 1, "ℹ pass 1\nℹ fail 1"), (P, "node tests/essais.mjs fusion sons page", 0, "ℹ pass 5\nℹ fail 0")]),
        ("un filtre Rust, puis tout", vec![(P, "cargo test --manifest-path moteur/Cargo.toml bilan", 101, ""), (P, "cargo test --manifest-path moteur/Cargo.toml", 0, "")]),
        ("une copie de travail, puis le projet", vec![(&copie, "npx vitest run", 1, ""), (P, "npx vitest run", 0, "")]),
        ("sans résultat, puis réussi", vec![(P, "node --test tests/a.test.mjs | tail -1", 0, ""), (P, "node --test tests/", 0, "")]),
    ] {
        let b = suite(&l);
        assert_eq!(b["essais"].as_array().map(Vec::len), Some(1), "{nom} : {b}");
        assert_eq!(b["essais"][0]["etat"], "reussi", "{nom}");
        assert!(b["essais"][0]["details"].as_array().unwrap().iter().all(|x| x["etat"] == "reussi"), "{nom}");
    }
}
#[test]
fn un_echec_sans_reparation_prouvee_reste_affiche() {
    let (front, back) = (sous("front"), sous("back"));
    for (nom, l) in [
        ("l'échec est le dernier résultat", vec![(P, "node --test tests/", 0, ""), (P, "node --test tests/a.test.mjs", 1, "")]),
        ("un autre fichier", vec![(P, "node --test tests/a.test.mjs", 1, ""), (P, "node --test tests/b.test.mjs", 0, "")]),
        ("un autre test du même fichier", vec![(P, "node --test --test-name-pattern='^le menu' tests/a.test.mjs", 1, ""), (P, "node --test --test-name-pattern='^les sons' tests/a.test.mjs", 0, "")]),
        ("un seul des deux fichiers en échec", vec![(P, "node --test tests/", 1, "ℹ pass 7\nℹ fail 2\ntest at tests\\a.test.mjs:3:1\ntest at tests\\b.test.mjs:9:1"), (P, "node --test tests/a.test.mjs", 0, "")]),
        ("une sortie qui ne nomme pas tous les échecs", vec![(P, "node --test tests/", 1, "ℹ pass 7\nℹ fail 2\ntest at tests\\a.test.mjs:3:1"), (P, "node --test tests/a.test.mjs", 0, "")]),
        ("un motif qui ne le comprend pas", vec![(P, "node --test tests/a.test.mjs", 1, ""), (P, "node --test *.test.mjs", 0, "")]),
        ("une autre suite du script", vec![(P, "node tests/essais.mjs dev sons", 1, ""), (P, "node tests/essais.mjs dev page", 0, "ℹ pass 5\nℹ fail 0")]),
        ("un autre paquet Rust", vec![(P, "cargo test --manifest-path moteur/Cargo.toml bilan", 101, ""), (P, "cargo test --manifest-path moteur/Cargo.toml -p socle", 0, "")]),
        ("un autre projet", vec![(&front, "npx vitest run", 1, ""), (&back, "npx vitest run", 0, "")]),
    ] {
        let b = suite(&l);
        assert!(b["essais"].as_array().unwrap().iter().any(|e| e["etat"] == "echoue"), "{nom} : {b}");
    }
}
