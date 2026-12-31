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
fn ce_qui_depend_de_toi_est_une_question_meme_sans_point_d_interrogation() {
    for (x, phrase) in [
        ("J'ai refait la pièce.\n\nJ’attends ton retour sur le rendu et la fluidité avant d’aller plus loin.", "J’attends ton retour sur le rendu et la fluidité avant d’aller plus loin."), ("Le plan est prêt.\n\nJ’attends ton accord avant de supprimer.", "J’attends ton accord avant de supprimer."),
        ("La version est prête.\n\nJe la fabrique maintenant ? Le reste est fait.", "Je la fabrique maintenant ?"), ("Je publie ?\n\nSinon, tout est prêt.", "Je publie ?"), ("Prêt.\n\nDis-moi quand c'est fermé et je lance le build.", "Dis-moi quand c'est fermé et je lance le build."),
    ] { assert_eq!(extrait(x, false, None), Extrait { question: true, texte: phrase.into(), ..Default::default() }); }
    for x in ["J'attends que tu fermes l'éditeur.", "Je m'arrête ici, dans l'attente de ta validation.", "En attente de ton ok.", "La fusion attend ton feu vert.", "À toi de choisir.", "Il me manque ta réponse sur le numéro.", "Je ne fusionne pas sans ton feu vert.", "Avec ton accord, je publie.", "Rien ne part avant ton ok.", "I'm waiting for your decision."] { assert!(extrait(&format!("C'est prêt.\n\n{x}"), false, None).question, "{x}"); }
    for x in ["Réglé hier, avec ton accord, c'est déjà fait.", "Pour reprendre, dis-moi « reporte la fiche ».", "Je n'y touche pas : si le jeu saccade, dis-le-moi.", "L'autre session attend ton accord.", "Elle attend ton choix chez elle.", "Quand elle aura fini, dis-le-moi et je ferai la fusion.", "Dis-le-moi à ce moment-là : je réglerai les conflits.", "J'attends ta review.", "J'attends la fin des essais avant de te redemander."] { assert!(!extrait(&format!("C'est prêt.\n\n{x}"), false, None).question, "{x}"); }
}
#[test]
fn proposer_d_archiver_sa_conversation_est_une_fin() {
    for x in ["J'archive cette session ?", "**J’archive cette session ?**", "Tout est terminé ici. J'archive cette session ?", "Tout est terminé ici : j'archive cette session ?", "Veux-tu que j'archive cette session ?", "Tu veux que j'archive la conversation ?", "Voulez-vous archiver cette session ?", "Je peux archiver cette session maintenant ?", "Est-ce que j'archive la session « Cartes Claude » ?", "J'archive ces deux sessions ?", "Want me to archive this session?"] {
        assert_eq!(extrait(&format!("C'est publié.\n\n{x}"), false, None), Extrait { texte: "C'est publié.".into(), ..Default::default() }, "{x}");
        assert!(!finit_par_question(&format!("C'est publié.\n\n{x}")), "aucun bouton à attendre : {x}");
    }
    for x in ["Je publie et j'archive cette session ?", "Je publie, puis j'archive cette session ?", "Je publie, j'archive cette session ?", "J'archive cette session ou je publie d'abord ?", "J'archive cette session et je supprime la branche ?", "J'archive les 88 fichiers ?", "Pour la carte, je l'archive ou je la passe en Deploy ?", "Tu veux que j'active l'archivage automatique des sessions ?", "Je publie ? J'archive cette session ?", "J'attends ton accord pour publier. J'archive cette session ?"] {
        assert!(extrait(&format!("C'est prêt.\n\n{x}"), false, None).question, "{x}");
    }
    assert_eq!(extrait("Fait.\n\nLa PR est en attente de relecture. J'archive cette session ?", false, None).attente.as_deref(), Some("La PR est en attente de relecture."));
}
#[test]
fn un_rappel_sur_la_suite_ne_reclame_pas_de_reponse() {
    let bilan = "✅ **La version est officiellement validée.**\n\nLe suivi est à jour.\n\nTa sauvegarde est préservée.";
    for rappel in ["La phase 2 reste en attente de ton feu vert.", "**Étape suivante** : en attente de ta validation.", "La prochaine phase attend ton accord.", "La suite attend ton feu vert."] {
        let e = extrait(&format!("{bilan} {rappel}"), false, None);
        assert_eq!(e, Extrait { texte: "✅ La version est officiellement validée.".into(), ..Default::default() }, "{rappel}");
    }

    let rappel = "La phase 2 reste en attente de ton feu vert.";
    for demande in ["Je lance la phase 2 ?", "J’attends ton accord pour démarrer la phase 2.", "La fusion attend ton feu vert.", "La phase 2 reste en attente de ton feu vert, confirme ton choix."] {
        assert_eq!(extrait(&format!("{bilan} {demande}\n\n{rappel}"), false, None).texte, demande);
        assert!(extrait(&format!("{bilan} {rappel} {demande}"), false, None).question, "{demande}");
    }
    let message = format!("{bilan} {rappel}");
    assert!(extrait(&message, false, Some("Confirmer")).question);
    assert!(extrait(&message, true, None).panne);
    assert_eq!(extrait(&format!("{message}\n\nJ’attends ta relecture."), false, None).attente.as_deref(), Some("J’attends ta relecture."));
}
#[test]
fn il_peut_attendre_autre_chose_que_toi() {
    let a = |x: &str| extrait(x, false, None).attente;
    for (x, phrase) in [
        ("C'est prêt.\n\nTu veux tester ?", "Tu veux tester ?"),
        ("Le message est parti. J'attends la réponse de l'autre session.", "J'attends la réponse de l'autre session."), ("C'est poussé.\n\n- **PR :** en attente de relecture.", "PR : en attente de relecture."),
        ("Rien ne change.\n\nL'installation attend toujours que son accueil soit fini.", "L'installation attend toujours que son accueil soit fini."),
    ] { assert_eq!(a(x).as_deref(), Some(phrase)); }
    for x in ["C'est installé.\n\nDis-moi si la vitesse te convient.", "Il reste à fusionner.\n\nDis-le-moi à ce moment-là : je réglerai les conflits.", "Deux sessions y travaillent.\n\nQuand elles auront fini, dis-le-moi et je ferai la fusion.", "Done.\n\nI'm waiting for the other agent."] { assert!(a(x).is_some(), "{x}"); }
    for x in ["Les tests passent. Deux fichiers modifiés.", "C'est corrigé.\n\nSi ça ne te plaît pas, dis-moi.", "Le menu demande « Continuer ? » avant de quitter.", "C'est corrigé.\n\nAucun commit sans ton accord.", "Avec ton accord, j'ai publié.", "Tout est dans main, et aucune PR n'est en attente de relecture.", "Je publie ?\n\nFait.\n\nLa version est en ligne.", ""] { assert_eq!(a(x), None, "{x}"); }
    assert_eq!(extrait("Fait.\n\nJe publie ?", false, Some("Je publie ?")).attente, None, "sa carte le dit déjà");
}
#[test]
fn celui_qui_attend_la_tache_d_un_autre_n_a_pas_fini() {
    for x in [
        "Avant de fusionner dans `main`, mieux vaut attendre que l'autre agent ait commité ses modifications dans le dossier principal. Il restera ensuite deux étapes.",
        "Le plus simple est d'attendre qu'elle ait terminé, puis de tout installer.", "Mieux vaut attendre la fin de ce travail pour réinstaller l'app.", "Il faudra la réinstaller une fois ce travail terminé.",
        "Une fois l'autre session finie, il faudra refabriquer l'app.", "Je relis son résultat dès qu'elle a fini.", "Je reprends quand la session a fini ses essais.", "Il vaut mieux le faire quand l'autre session aura terminé.", "I'll merge once the other agent is done.",
    ] { let a = extrait(&format!("C'est commité.\n\n{x}"), false, None).attente; assert!(a.as_deref().is_some_and(|a| !relecture(a)), "{x} : {a:?}"); }
    for x in ["Quand l'agent a fini, sa bulle dit « C'est fait ».", "Une fois la tâche terminée, l'agent part.", "Une fois ces sessions terminées, j'ai fusionné.", "Tout est poussé, je ne serai pas prévenu quand elle aura fini.", "Quand la 1.2.0 sera publiée, elle se mettra à jour seule.", "Les fichiers des autres agents sont intacts.", "Avant de la fermer, attends que les agents Codex lancés d'ici aient fini, car ça les arrête.", "Fermer l'app arrête les agents lancés d'ici : attends qu'ils aient fini."] { assert_eq!(extrait(&format!("C'est corrigé.\n\n{x}"), false, None).attente, None, "{x}"); }
}
// Relevés dans de vraies conversations, les 30 et 31 décembre 2026.
#[test]
fn une_promesse_pour_plus_tard_ne_demande_rien_a_celui_qui_attend() {
    let e = extrait("Merci ! Les mesures de l'autre session viennent de commencer, donc je reste en pause jusqu'à son signal.\n\nEnsuite, je termine les essais restants et je t'envoie le lanceur. Comme tu n'as pas encore pu les essayer en jeu, je ne fais aucun commit pour l'instant : j'attendrai ton accord après ton essai.", false, None);
    assert!(!e.question && e.attente.as_deref().is_some_and(|a| a.contains("je reste en pause") && !relecture(a)), "{e:?}");
    // seule, elle compte encore, mais le moteur la fait passer après un travail ou une équipe qui tourne
    for x in ["Le projet commun n'a pas changé, et je ne ferai pas de commit avant ton accord.", "Aucun commit ni push avant ta validation."] { let e = extrait(&format!("Tout est prêt.\n\n{x}"), false, None); assert!(e.question && e.promesse, "{x}"); }
    // une vraie demande passe avant, même s'il attend aussi autre chose
    for x in ["J'attends ton accord avant de publier.", "Je publie ?", "Dis-moi quand c'est fait et je vérifierai le serveur."] { let e = extrait(&format!("Je reprends dès que l'autre session a fini.\n\nAucun commit avant ton accord. {x}"), false, None); assert!(e.question && !e.promesse, "{x}"); }
}
#[test]
fn celui_qui_reprendra_plus_tard_n_a_pas_fini() {
    for x in ["Je reprends dès que le paquet existe, pour mesurer la fluidité.", "Mes deux essais attendent toujours la fin des mesures de fluidité.", "**À la fin des mesures**, je compile et je joue la série.", "Je relancerai la compilation et les essais quand elle m'aura signalé la fin des mesures.", "La compilation et les essais des textes attendent toujours leur tour, après les autres sessions.", "Ma compilation attend toujours que la machine se libère.", "Je te donne le résultat dès que c'est fini.", "J'ai laissé la place à la session du décor, donc mes essais passeront quand la machine sera libre.", "Je reprends à la fin des captures.", "J'y ajouterai ce changement une fois les essais réussis, puis je te dirai quoi essayer."] {
        let e = extrait(&format!("Rien n'est commité.\n\n{x}"), false, None); assert!(!e.question && e.attente.as_deref().is_some_and(|a| !relecture(a)), "{x} : {e:?}");
    }
    for x in ["La série démarrera quand tu auras fermé Rocket League.", "Quand tu auras joué, je corrigerai le reste.", "Les agents qui attendent la fin d'un travail sont maintenant dans « En attente ».", "J'ai fusionné sans attendre ceux de GitHub, qui étaient encore en file d'attente.", "Un premier tapis apparaît dès que tu prends l'outil.", "Dis « publie » quand tu veux la lancer.", "Rien ne presse, ferme-le quand tu auras fini de jouer.", "Je le garde quand même pour le passer au banc.", "Je pense à un délai trop court quand la machine est chargée, sans l'avoir prouvé.", "Je peux te créer une clé dédiée, à couper quand on veut.", "Quand tu reviens ici, je regarde une fois le résultat de la CI."] { assert_eq!(extrait(&format!("C'est corrigé.\n\n{x}"), false, None).attente, None, "{x}"); }
}
#[test]
fn une_commande_peut_guetter_quelqu_un_d_autre() {
    for x in ["Wait until pull request 6094 is merged, then report its state", "Wait for the next merge or conflict, then report", "Wait for a merge, a conflict or the robot's verdict on pull request 6098", "Wait for robot review of ticket 6351", "Attendre que l'autre session ait fini", "Dès que la session a fini, je reprends.", "J'attends la réponse de l'autre conversation.", "Attendre la fusion de la PR 12", "Attendre que la PR soit fusionnée", "J'attends toujours mon tour sur la machine.", "Wait until Unreal is free", "Dès qu'elle me prévient, je lance les deux derniers lots.", "Je reste en pause jusqu'à son signal."] { assert!(autrui(x), "{x}"); }
    for x in ["", "Build the game", "Attendre la fin du balayage, 10 min de plus", "Wait for PR CI checks to finish", "Wait for main CI and deploy on merge commit", "Wait for the deployment run of the merged commit", "Wait for tsc result", "Attendre que les travaux soient finis", "J'attends la fin du build.", "attente fin specs"] { assert!(!autrui(x), "{x}"); }
}
#[test]
fn une_relecture_n_est_pas_une_autre_attente() {
    for x in ["PR : en attente de relecture.", "J'attends la relecture de l'autre conversation avant de publier.", "J'attends ta review.", "La PR attend.", "Il reste ton essai.", "À toi de tester.", "Dis-moi si la vitesse te convient.", "Tu veux tester ?", "Peux-tu relire la PR ?", "I'm waiting for your review."] { assert!(relecture(x), "{x}"); }
    for x in ["Je publie ?", "Je lance la relecture ?", "Veux-tu que j'envoie la branche et que je la fusionne dans main ?", "J’attends ton accord avant de supprimer.", "J'attends la réponse de l'autre session.", "J'attends le test de l'autre session.", "La PR attend ton feu vert.", "Il me manque ton accord pour lancer la review.", "À toi de choisir.", "Regarde si elle attend encore ton choix.", "Dis-le-moi à ce moment-là : je réglerai les conflits."] { assert!(!relecture(x), "{x}"); }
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
    for (l, son) in [(vec![attente.clone()], false), (vec![attente, fini("b")], true)] {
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
