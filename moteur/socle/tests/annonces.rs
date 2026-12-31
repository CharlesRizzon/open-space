//! Les phrases imitent de vrais messages, sans en recopier.
use serde_json::{Value, json};
use socle::annonces::*;

const T: i64 = 1_800_000_000_000;
fn q(id: &str, sorte: &str) -> Value { json!({ "id": id, "t": T, "type": sorte, "texte": id, "geste": "" }) }
fn question(id: &str) -> Value { q(id, "question") }
fn fini(id: &str) -> Value { q(id, "fini") }
fn avec(mut v: Value, c: &str, x: impl Into<Value>) -> Value { v[c] = x.into(); v }
fn lance() -> Annonceur { let mut a = Annonceur::default(); a.annoncer(&[], T - 1000, false); a } // l'app est déjà ouverte
trait Court { fn a(&mut self, l: &[Value], dt: i64) -> Option<Annonce>; }
impl Court for Annonceur {
    fn a(&mut self, l: &[Value], dt: i64) -> Option<Annonce> { self.annoncer(l, T + dt, false) }
}
fn ids(m: Option<Annonce>) -> Vec<String> { m.map_or(vec![], |m| m.taches.iter().map(|x| x["id"].as_str().unwrap().into()).collect()) }

#[test]
fn un_message_deja_lu_ne_se_confond_pas_avec_un_autre() { // la lecture est gardée d'un relevé à l'autre
    let x = "Le menu est prêt.\n\nJe garde la version A ?";
    for _ in 0..2 {
        assert_eq!(extrait(x, false, None).texte, "Je garde la version A ?");
        assert_eq!(extrait(x, false, Some("Carte ?")).texte, "Carte ?", "sa carte vient d'arriver");
        assert_eq!((extrait(x, true, None).panne, extrait(x, true, None).texte), (true, "Le menu est prêt.".into()));
    }
    for i in 0..700 { assert_eq!(extrait(&format!("Fait {i}."), false, None).texte, format!("Fait {i}.")); } // plus qu'il n'en garde
    assert_eq!(extrait(x, false, None).texte, "Je garde la version A ?");
}
#[test]
fn reconnait_une_question_une_fin_et_une_panne() {
    let e = extrait("Les tests passent.\n\nJe publie la version ?", false, Some("Je publie ?"));
    assert_eq!(e, Extrait { question: true, texte: "Je publie ?".into(), ..Default::default() }, "sa carte à boutons");
    for x in ["C'est installé.\n\nDis-moi si la vitesse te convient.", "C'est poussé.\n\nJ'attends la fin des essais."] { assert!(!extrait(x, false, None).question, "rien à te demander : {x}"); }
    for (x, phrase) in [("Les tests passent.\n\nJe publie la version ?", "Je publie la version ?"), ("Trois maquettes. **Tu préfères A, B ou C ?**", "Tu préfères A, B ou C ?"), ("Tu gardes « A » ou « B » ?", "Tu gardes « A » ou « B » ?"), ("Je publie (ou j'attends demain ?)", "Je publie (ou j'attends demain ?)")] {
        assert_eq!(extrait(x, false, None), Extrait { question: true, texte: phrase.into(), ..Default::default() }, "il s'arrête sur une question");
    }
    for x in ["Je publie ?\n\nTout est prêt.\n\nLa suite est notée.", "Le menu demande « Continuer ? »", "C'est prêt.\n\nTu veux tester ?"] { assert!(!extrait(x, false, None).question, "{x}"); }
    assert_eq!(extrait("**Fait.**\n\nTout marche.", false, None).texte, "Fait.");
    assert!(extrait("API Error: 500", false, Some("Et ?")).panne);
    let e = "Failed to authenticate: OAuth session expired."; // signalée par Claude, quelle que soit la phrase
    assert_eq!(extrait(e, true, None), Extrait { question: true, panne: true, texte: e.into(), ..Default::default() });
}
#[test]
fn une_question_compte_dans_les_deux_derniers_paragraphes() {
    for (x, phrase) in [("La version est prête.\n\nJe la fabrique maintenant ? Le reste est fait.", "Je la fabrique maintenant ?"), ("Je publie ?\n\nSinon, tout est prêt.", "Je publie ?"), ("La CI tourne encore.\n\nJe publie dès qu'elle est verte ?", "Je publie dès qu'elle est verte ?")] {
        assert_eq!(extrait(x, false, None), Extrait { question: true, texte: phrase.into(), ..Default::default() });
    }
}
// Sans marque, aucune phrase ne décide : le journal dit s'il attend un travail ou s'il a changé des fichiers.
#[test]
fn sans_question_ni_marque_ses_phrases_ne_decident_de_rien() {
    for x in ["J'attends ton accord avant de publier.", "Dis-moi quand c'est fermé et je lance le build.", "À toi de choisir.", "Aucun commit avant ton accord.", "I'm waiting for your decision.", "J'attends la réponse de l'autre session.", "La CI tourne encore.", "Mieux vaut attendre que l'autre agent ait commité.", "Je reprends dès que le paquet existe.", "La PR est en attente de relecture.", "Il reste ton essai.", "Dis-moi si la vitesse te convient."] {
        assert_eq!(extrait(&format!("C'est prêt.\n\n{x}"), false, None), Extrait { texte: "C'est prêt.".into(), ..Default::default() }, "{x}");
    }
}
#[test]
fn te_proposer_de_regarder_est_un_essai_a_faire() {
    for x in ["Tu veux tester ?", "Peux-tu relire la PR ?", "Tu veux tester ? Le lanceur est sur le Bureau."] {
        let e = extrait(&format!("C'est prêt.\n\n{x}"), false, None);
        assert!(!e.question && e.relecture == Some(true) && e.attente.as_deref().is_some_and(|a| x.starts_with(a)), "{x} : {e:?}");
    }
    assert!(extrait("C'est prêt.\n\nTu veux tester ? Ou je publie ?", false, None).question, "une vraie question passe avant");
}
#[test]
fn proposer_d_archiver_sa_conversation_est_une_fin() {
    for x in ["J'archive cette session ?", "**J’archive cette session ?**", "Tout est terminé ici. J'archive cette session ?", "Tout est terminé ici : j'archive cette session ?", "Veux-tu que j'archive cette session ?", "Tu veux que j'archive la conversation ?", "Voulez-vous archiver cette session ?", "Je peux archiver cette session maintenant ?", "Est-ce que j'archive la session « Cartes Claude » ?", "J'archive ces deux sessions ?", "Want me to archive this session?"] {
        assert_eq!(extrait(&format!("C'est publié.\n\n{x}"), false, None), Extrait { texte: "C'est publié.".into(), ..Default::default() }, "{x}");
        assert!(!finit_par_question(&format!("C'est publié.\n\n{x}")), "aucun bouton à attendre : {x}");
    }
    for x in ["Je publie et j'archive cette session ?", "Je publie, puis j'archive cette session ?", "Je publie, j'archive cette session ?", "J'archive cette session ou je publie d'abord ?", "J'archive cette session et je supprime la branche ?", "J'archive les 88 fichiers ?", "Pour la carte, je l'archive ou je la passe en Deploy ?", "Tu veux que j'active l'archivage automatique des sessions ?", "Je publie ? J'archive cette session ?"] {
        assert!(extrait(&format!("C'est prêt.\n\n{x}"), false, None).question, "{x}");
    }
}
#[test]
fn une_tache_gardee_par_une_version_d_avant_se_lit_encore() { // elle a sa phrase, sans `relecture`
    let vue = |x: &str| a_voir(&json!({ "attente": x }));
    for x in ["Il reste ton essai.", "J'attends ta review.", "À toi de tester.", "Dis-moi si la vitesse te convient.", "Tu veux tester ?"] { assert!(vue(x), "{x}"); }
    for x in ["", "PR : en attente de relecture.", "La PR attend la relecture de Paul.", "J'attends la relecture « ton module ».", "J'attends la réponse de l'autre session."] { assert!(!vue(x), "{x}"); }
}
#[test]
fn une_reponse_qui_finit_par_une_question_attend_les_boutons_de_l_app() {
    for x in ["Fait.\n\nJe publie ?", "Fait. **Je publie ?**", "Tu gardes « A » ou « B » ?\n\n```\nx\n```"] { assert!(finit_par_question(x), "{x}"); }
    for x in ["Je publie ?\n\nSinon, tout est prêt.", "Fait.", ""] { assert!(!finit_par_question(x), "{x}"); }
}
#[test]
fn une_question_part_apres_le_delai_de_calme_avec_le_son_une_seule_fois() {
    let (mut a, l) = (lance(), [question("a")]);
    assert_eq!((a.a(&l, 0), a.a(&l, CALME - 1)), (None, None));
    let m = a.a(&l, CALME).unwrap();
    assert_eq!((m.sorte, m.son, ids(Some(m.clone()))), (Sorte::Urgent, true, vec!["a".into()]));
    assert_eq!(a.a(&l, CALME + 60_000), None);
}
#[test]
fn un_agent_reparti_aussitot_n_est_pas_annonce() { let mut a = lance(); a.a(&[question("a")], 0); a.a(&[], CALME - 1); assert_eq!(a.a(&[], CALME), None); }
#[test]
fn une_fin_part_aussitot_avec_le_son_et_les_suivantes_se_groupent() {
    let (mut a, mut l) = (lance(), vec![fini("a")]);
    a.a(&l, 0); assert!(a.en_suspens());
    let m = a.a(&l, CALME).unwrap();
    assert_eq!((m.sorte, m.son, ids(Some(m.clone()))), (Sorte::Fini, true, vec!["a".into()])); assert!(!a.en_suspens());
    l.extend([fini("b"), fini("c")]); a.a(&l, CALME + 1000); assert_eq!(a.a(&l, CALME + ECART - 1), None);
    let groupe = a.a(&l, CALME + ECART).unwrap();
    assert!(groupe.son);
    assert_eq!(ids(Some(groupe)), ["b", "c"]);
    assert_eq!(a.a(&l, 10 * 60_000), None);
}
#[test]
fn un_agent_qui_attend_autre_chose_que_toi_n_est_pas_annonce() {
    let attend = avec(fini("a"), "attente", "J'attends la réponse de l'autre session.");
    let mut a = lance();
    for dt in [0, CALME, CALME + ECART, 3 * RAPPEL] { assert_eq!(a.a(&[attend.clone()], dt), None); assert!(!a.en_suspens()); }
    let mut a = lance();
    let l = [attend.clone(), fini("b")];
    a.a(&l, 0); assert_eq!(ids(a.a(&l, CALME)), ["b"], "une fin part sans lui");
    // la même fin devient une question (vérification bloquée) : elle s'annonce
    let l = [question("a"), fini("b")];
    a.a(&l, 60_000); let m = a.a(&l, 60_000 + CALME).unwrap(); assert_eq!((m.sorte, ids(Some(m))), (Sorte::Urgent, vec!["a".into()]));
    // un résumé prêt ou un rappel que tu as demandé s'annoncent
    let mut a = lance(); let l = [avec(attend.clone(), "relais", "pret")]; a.a(&l, 0); assert_eq!(ids(a.a(&l, CALME)), ["a"]);
    assert_eq!(ids(lance().a(&[avec(attend, "revenu", true)], 0)), ["a"]);
}
#[test]
fn les_relectures_seules_restent_silencieuses_une_fin_dans_le_groupe_sonne() {
    let attente = avec(fini("a"), "attente", "J’attends ta relecture.");
    let ton_essai = avec(fini("c"), "aVoir", "Il reste ton essai.");
    assert_eq!(phrase(&ton_essai, Sorte::Fini, T), "C'est fait : Il reste ton essai.");
    for (l, son) in [(vec![attente.clone()], false), (vec![ton_essai], false), (vec![attente, fini("b")], true)] {
        let mut a = lance();
        a.a(&l, 0);
        let m = a.a(&l, CALME).unwrap();
        assert_eq!((m.sorte, m.son, m.taches), (Sorte::Fini, son, l));
    }
}
#[test]
fn la_fin_du_dernier_agent_part_tout_de_suite_avec_le_son() { let (mut a, l) = (lance(), [fini("a")]); a.a(&l, 0); let m = a.a(&l, CALME).unwrap(); assert_eq!((m.sorte, m.son), (Sorte::Fini, true)); }
#[test]
fn une_question_n_attend_pas_les_fins_qui_suivent_sans_la_recouvrir() {
    let (mut a, l) = (lance(), [fini("a"), question("b")]);
    a.a(&l, 0); assert_eq!(ids(a.a(&l, CALME)), ["b"]); assert_eq!(a.a(&l, CALME + 5000), None); assert_eq!(ids(a.a(&l, CALME + ECART)), ["a"]);
}
#[test]
fn une_fin_rangee_ou_reprise_entre_temps_est_oubliee() {
    let (mut a, l) = (lance(), [fini("a"), fini("b")]);
    a.a(&l, 0); assert_eq!(a.a(&[avec(l[0].clone(), "geste", "vu")], CALME), None); assert_eq!(a.a(&[], CALME + ECART), None);
}
#[test]
fn un_seul_rappel_au_bout_de_30_minutes() {
    let (mut a, l) = (lance(), [question("a")]);
    a.a(&l, 0); a.a(&l, CALME); assert_eq!(a.a(&l, RAPPEL), None);
    let m = a.a(&l, CALME + RAPPEL).unwrap();
    assert_eq!(m.sorte, Sorte::Rappel); assert_eq!(phrase(&m.taches[0], Sorte::Rappel, T + RAPPEL), "T'attend depuis 30 min : a"); assert_eq!(a.a(&l, 3 * RAPPEL), None);
}
#[test]
fn pas_de_rappel_pendant_l_absence_il_part_au_retour_groupe() {
    let (mut a, l) = (lance(), [question("a"), question("b")]);
    a.a(&l, 0); a.a(&l, CALME); assert_eq!(a.annoncer(&l, T + 5 * RAPPEL, true), None); assert_eq!(ids(a.a(&l, 5 * RAPPEL + 5000)), ["a", "b"]);
}
#[test]
fn ni_rappel_pour_une_fin_ni_pour_ce_qui_est_mis_de_cote() {
    let (mut a, l) = (lance(), [fini("a"), question("b")]);
    a.a(&l, 0); a.a(&l, CALME); a.a(&l, CALME + ECART); assert_eq!(a.a(&[l[0].clone(), avec(l[1].clone(), "geste", "tard")], 3 * RAPPEL), None);
}
#[test]
fn plus_tard_revient_a_son_heure_une_fois() {
    let (mut a, l) = (lance(), [question("a")]);
    a.a(&l, 0); a.a(&l, CALME); a.a(&[avec(l[0].clone(), "geste", "tard")], 60_000);
    let m = a.a(&[avec(l[0].clone(), "revenu", true)], 3_600_000).unwrap();
    assert_eq!(m.sorte, Sorte::Rappel); assert!(phrase(&m.taches[0], m.sorte, T).contains("mis de côté")); assert_eq!(a.a(&l, 9_000_000), None);
}
#[test]
fn au_lancement_rien_n_est_annonce_sauf_une_question_mise_de_cote_dont_l_heure_est_passee() {
    let (mut a, l) = (Annonceur::default(), [question("a"), fini("b"), avec(question("c"), "revenu", true)]);
    assert_eq!(ids(a.a(&l, 5 * RAPPEL)), ["c"]); assert_eq!(a.a(&[l[0].clone(), l[1].clone(), question("c")], 6 * RAPPEL), None);
}
