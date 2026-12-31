//! Le sujet est chez une autre conversation : c'est elle qui attend l'utilisateur, pas celui qui le raconte.
use socle::annonces::*;

fn lu(texte: &str) -> Option<Relaye> { extrait(texte, false, None).relaye }
const LIEN: &str = "[Décor des galeries](#local_21a0-c5)";

#[test]
fn une_autre_conversation_attend_l_utilisateur() {
    // Le cas d'origine : déclaré « toi », alors que la demande est chez l'autre.
    let texte = format!("J'ai transmis ton « ok » comme un accord sur la direction commune.\n\nLa conversation {LIEN} attend encore ton feu vert pour construire. Elle commencerait par l'entrée, pour te faire essayer les cloches. C'est aussi l'ordre que je te conseille.\n\nÉcris « construis » là-bas, ou ici et je transmets.\n\n[statut]: # \"toi\"");
    let e = extrait(&texte, false, None);
    assert!(e.question, "sans nouvelles de l'autre, il reste à traiter");
    assert_eq!(e.relaye, Some(Relaye { phrase: "La conversation Décor des galeries attend encore ton feu vert pour construire.".into(), liens: vec!["local_21a0-c5".into()], demande: true }));
    // Sans marque aussi, et quand le lien est dans la phrase d'avant.
    let r = lu(&format!("Les images sont prêtes dans {LIEN}. Cette conversation attend ton choix pour chacun des trois. Tu peux répondre là-bas ou me donner tes choix ici, je les transmettrai.")).unwrap();
    assert!(r.demande && r.liens == ["local_21a0-c5"], "{r:?}");
}
#[test]
fn ce_qu_il_demande_pour_lui_reste_a_traiter() {
    for x in ["Ici, il me faut aussi ton mot de passe.", "De mon côté, je suis bloqué par l'éditeur ouvert.", "Ferme l'éditeur chez toi.", "J'attends ton accord avant de publier.", "Tu dois fermer le jeu.", "Ferme l'éditeur."] {
        assert_eq!(lu(&format!("La conversation {LIEN} attend ton feu vert.\n\n{x}\n\n[statut]: # \"toi\"")), None, "{x}");
    }
    assert_eq!(lu(&format!("La conversation {LIEN} attend ton feu vert. Je lui transmets ?")), None, "une question compte toujours");
    for s in ["fini", "relecture"] { assert_eq!(lu(&format!("La conversation {LIEN} attend ton feu vert.\n\n[statut]: # \"{s}\"")), None, "{s}"); }
}
#[test]
fn il_a_confie_la_suite_a_une_autre() {
    let r = lu(&format!("La nouvelle conversation est lancée : {LIEN}.\n\nRien ne sera commité sans ton accord.\n\n[statut]: # \"attente\"")).unwrap();
    assert!(!r.demande && r.liens == ["local_21a0-c5"], "{r:?}");
    for x in [format!("J'attends que {LIEN} ait posé le sien."), format!("J'ai prévenu {LIEN}."), format!("J'ai transmis à {LIEN} et à [Sons](#local_9)."), "La compilation est lancée.".into()] {
        assert_eq!(lu(&format!("{x}\n\n[statut]: # \"attente\"")), None, "{x}");
    }
}
