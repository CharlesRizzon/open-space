//! Le statut déclaré par l'agent, et le banc des phrases qui prennent le relais quand il l'oublie.
use serde_json::json;
use socle::annonces::*;
use socle::statut::*;

fn classe(texte: &str) -> &'static str {
    let e = extrait(texte, false, None);
    if e.question { "toi" } else { match &e.attente { None => "fini", Some(a) if e.relecture.unwrap_or_else(|| pour_toi(a)) => "relecture", _ => "attente" } }
}
#[test]
fn le_banc_des_phrases() {
    let mut rates = vec![];
    let l: Vec<_> = include_str!("phrases.txt").lines().filter(|l| !l.trim().is_empty() && !l.starts_with('#')).map(|l| l.split_once(" | ").expect(l)).collect();
    for (attendu, texte) in &l {
        assert!(["toi", "relecture", "attente", "fini"].contains(attendu), "classement inconnu : {attendu}");
        let lu = classe(&texte.replace(" ¶ ", "\n\n"));
        if lu != *attendu { rates.push(format!("attendu {attendu}, lu {lu} : {texte}")); }
    }
    assert!(rates.is_empty(), "{} mal classées sur {}\n{}", rates.len(), l.len(), rates.join("\n"));
}
#[test]
fn la_marque_se_lit_sur_la_derniere_ligne_seulement() {
    for (x, s) in [("Fait.\n\n[statut]: # \"fini\"", Statut::Fini), ("Fait.\n[Statut]: # 'toi'\n\n", Statut::Toi), ("Fait.\r\n\r\n[statut]: # (relecture)\r\n", Statut::Relecture), ("[statut]: # « attente »", Statut::Attente)] {
        assert_eq!(declare(x), Some(s), "{x}");
        assert!(!sans_marque(x).contains("statut"), "{x}");
    }
    for x in ["Fait.", "", "[statut]: # \"fini\"\n\nEt voici la suite.", "La ligne :\n\n```\n[statut]: # \"fini\"\n```", "Écris [statut]: # \"fini\"", "[statut]: # \"bof\"", "[statut]: # fini"] { assert_eq!((declare(x), sans_marque(x)), (None, x)); }
}
#[test]
fn la_marque_ne_se_montre_jamais() {
    for s in ["toi", "relecture", "attente", "fini"] {
        let e = extrait(&format!("La copie est prête.\n\nLe reste suivra.\n\n[statut]: # \"{s}\""), false, None);
        assert!(!format!("{e:?}").contains("[statut]"), "{e:?}");
        let vide = extrait(&format!("[statut]: # \"{s}\""), false, None);
        assert_eq!(vide.attente.is_some(), matches!(s, "relecture" | "attente"), "un message vide garde son statut");
    }
}
#[test]
fn une_carte_ou_une_panne_passe_avant_la_marque() {
    let x = "Prêt.\n\n[statut]: # \"fini\"";
    assert!(extrait(x, false, Some("Je publie ?")).question);
    assert!(extrait(x, true, None).panne);
    assert!(finit_par_question("Je publie ?\n\n[statut]: # \"toi\""), "ses boutons arrivent quand même");
}
#[test]
fn ce_qu_il_declare_decide_de_la_notification() {
    let fin = |relire: bool| json!({ "id": "a", "t": 1_800_000_000_000_i64, "type": "fini", "texte": "", "geste": "", "attente": "La copie est prête.", "relecture": relire });
    assert!(a_relire(&fin(true)) && !a_relire(&fin(false)));
    assert!(a_relire(&json!({ "attente": "J'attends ta relecture." })), "gardée par une version d'avant");
    assert!(a_voir(&fin(true)) && !a_voir(&fin(false)), "sa marque passe avant sa phrase");
    assert!(a_voir(&json!({ "attente": "J'attends ta relecture." })) && !a_voir(&json!({ "attente": "La PR attend la relecture de Paul." })), "sans marque, ses phrases décident");
    for (relire, annonce) in [(true, true), (false, false)] {
        let mut a = Annonceur::default();
        a.annoncer(&[], 1_800_000_000_000 - 1000, false);
        a.annoncer(&[fin(relire)], 1_800_000_000_000, false);
        assert_eq!(a.annoncer(&[fin(relire)], 1_800_000_000_000 + CALME, false).is_some(), annonce);
    }
}
#[test]
fn le_readme_donne_la_consigne_exacte() { assert!(include_str!("../../../README.md").contains(CONSIGNE)); }
