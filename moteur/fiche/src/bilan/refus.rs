//! Un refus reste visible dans l'historique. Une vérification n'est bloquée que tant
//! qu'il n'y a pas de nouvel essai concluant sur la même cible.
use super::{Essai, Etat, Tour, chemin_net, essais_de, meme_ou_plus_large, mots};
use serde_json::{Value, json};
use socle::annonces::court;
use socle::js::{Motif, net};
use socle::motif;
use std::collections::BTreeMap;
use std::sync::LazyLock;

#[derive(Clone, Debug, PartialEq)]
pub struct Refus {
    pub(super) t: i64,
    outil: String,
    motif: &'static str,
    controles: Vec<Essai>,
}

/// Ne jamais restituer la commande, le chemin ou le message brut de l'outil.
pub fn motif_refus(sortie: &str) -> Option<&'static str> {
    if sortie.contains("no approval surface") { Some("Aucun moyen de demander ton accord") }
    else if motif!(r"^(?:<tool_use_error>\s*)?(?:Permission for this|The user doesn['’]t want|User rejected|Rejected by user|refusé)", "i").test(net(sortie)) { Some("Autorisation refusée") }
    else if motif!(r"^\s*(?:(?:Error|[\w.]+): ){0,2}(?:spawn(?: \S+)? EPERM\b|EACCES\b|EPERM\b|Access is denied|Permission denied|Accès refusé)|\b(?:sandbox denied|denied by sandbox|SandboxDenied)\b", "im").test(sortie) { Some("Accès ou lancement refusé") }
    else { None }
}

pub(super) fn noter(r: &mut Tour, t: i64, outil: &str, sortie: &str, commande: &str, cwd: &str, decline: bool) -> bool {
    let Some(motif) = motif_refus(sortie).or(decline.then_some("Autorisation refusée")) else { return false };
    let mut controles = essais_de(commande);
    for e in &mut controles {
        e.dossier = Some(chemin_net(&e.dossier, cwd)).filter(|d| !d.is_empty()).unwrap_or(cwd.into());
    }
    let outil = if !outil.is_empty() && outil.len() <= 80 && outil.chars().all(|c| c.is_alphanumeric() || matches!(c, '_' | '.' | '-')) { outil } else { "Outil" };
    r.refus.push(Refus { t, outil: outil.into(), motif, controles });
    true
}

static IMPOSSIBLE: LazyLock<Motif> = LazyLock::new(|| mots(concat!(
    r"\b(?:pas pu|impossible de|pas possible de|pu ni|pas réussi à|empêché de|could(?: not|n['’]t)|unable to)\s+(?:\S+ ){0,5}?",
    r"(?:vérifier|tester|compiler|recompiler|essayer|valider|contrôler|build|test|verify|(?:lancer|relancer|exécuter|faire(?: tourner)?|run) (?:\S+ ){0,3}?(?:tests?|essais?|suite|build|compilation|vérifications?|pytest|vitest|npm test|cargo test))\b",
    r"|\b(?:tests?|essais?|compilation|vérifications?|contrôles?|build|validation|rendu visuel)\b[^.!?]{0,48}\b",
    r"(?:bloquée?s?|impossible|(?:non |pas pu (?:être )?)(?:lancé|exécuté|testé|vérifié)e?s?|reste à vérifier|could not be run|blocked)\b"
)));
static REPRIS: LazyLock<Motif> = LazyLock::new(|| mots(r"\b(?:finalement|ensuite|mais|puis|après|depuis)\b[^.!?]{0,60}\b(?:réussi|pu (?:lancer|tester|vérifier|compiler)|passent|passés|réussis|fonctionne|validé|résolu|débloqué)\b"));

/// Détection légère pour la liste de tâches, à partir de la réponse finale uniquement.
pub fn verifications_bloquees(texte: &str) -> Vec<String> {
    let sans_code = motif!(r"\x60{3}[\s\S]*?(?:\x60{3}|$)").remplace(texte, |_| String::new());
    let mut preuves = vec![];
    for ligne in sans_code.lines().map(net).filter(|l| !l.starts_with(['>', '|', '<'])) {
        let ligne = motif!(r"!?\[([^\]]*)\]\([^)]*\)").remplace(ligne, |m| m.t(1).into());
        let ligne = ligne.replace(['*', '\x60'], "");
        for s in motif!(r"(?<=[.!?…])\s+").coupe(ligne.trim_start_matches("- ")) {
            if let Some(m) = IMPOSSIBLE.trouve(s) && !REPRIS.test(&s[m.fin()..]) {
                let extrait = court(s, 200);
                if !preuves.contains(&extrait) { preuves.push(extrait); }
                if preuves.len() == 3 { return preuves; }
            }
        }
    }
    preuves
}

pub(super) fn ajouter(fiche: &mut Value, tours: &[Tour]) {
    let moi = &tours[0];
    let mut bloque = verifications_bloquees(if moi.texte.is_empty() { &moi.recap } else { &moi.texte });
    if let Some(reste) = fiche["reste"].as_array_mut() { reste.retain(|v| !bloque.iter().any(|s| v.as_str() == Some(s.as_str()))); }
    let mut historique = BTreeMap::new();
    let mut tests_repris = false;
    let mut tests_bloques = false;
    for r in tours.iter().flat_map(|x| &x.refus) {
        *historique.entry((&r.outil, r.motif)).or_insert(0usize) += 1;
        for e in &r.controles {
            let repris = tours.iter().flat_map(|x| &x.essais).any(|x| x.t >= r.t && x.etat != Etat::Inconnu && x.nom == e.nom
                && x.dossier.eq_ignore_ascii_case(&e.dossier) && meme_ou_plus_large(&x.cible, &e.cible));
            if e.genre == "tests" {
                tests_repris |= repris;
                tests_bloques |= !repris;
            }
            if !repris {
                let preuve = format!("{} · {}", e.nom, r.motif);
                if !bloque.contains(&preuve) { bloque.push(preuve); }
            }
        }
    }
    if !historique.is_empty() {
        fiche["refus"] = historique.iter().map(|((outil, motif), n)| json!({ "outil": outil, "motif": motif, "n": n })).collect();
    }
    if tests_repris && !tests_bloques {
        // Le dernier message de l'agent précède les relances faites depuis la fiche.
        bloque.retain(|s| !motif!(r"\btests?\b", "i").test(s) || motif!(r"compil|build|visuel|écran|navigateur", "i").test(s));
    }
    if !bloque.is_empty() { fiche["bloque"] = json!(bloque); }
}
