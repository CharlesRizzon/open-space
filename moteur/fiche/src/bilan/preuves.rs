//! Ce que le journal permet de montrer sans envoyer la commande, ses arguments ou sa sortie à la page.
use super::{Essai, Etat};
use serde_json::{Value, json};
use socle::motif;

#[derive(Clone, Debug, Default, PartialEq)]
pub struct Preuve {
    pub(super) code: Option<i64>,
    pub(super) compte: Option<Compte>,
    /// Plusieurs lancements, une seule sortie. `echec` : l'un d'eux a échoué, sans qu'on sache lequel. `sans_echec` : que des bilans réussis, mais pas assez pour tous.
    pub(super) ambigu: bool,
    pub(super) echec: bool,
    pub(super) sans_echec: bool,
    /// Les fichiers en échec, quand la sortie les nomme tous (finaux.rs).
    pub(super) rates: Vec<String>,
}

#[derive(Clone, Debug, Default, PartialEq)]
pub(super) struct Compte {
    pub reussis: u64,
    pub echoues: u64,
    pub ignores: u64,
    pub annules: u64,
}

/// Les tours d'une boucle, en un seul résultat.
pub(super) fn reunir(l: Vec<(Etat, Preuve)>) -> (Etat, Preuve) {
    let etat = [Etat::Echoue, Etat::Inconnu].into_iter().find(|e| l.iter().any(|r| r.0 == *e)).unwrap_or(Etat::Reussi);
    let compte = l.into_iter().map(|r| r.1.compte).reduce(|a, b| {
        let (a, b) = (a?, b?);
        Some(Compte { reussis: a.reussis + b.reussis, echoues: a.echoues + b.echoues, ignores: a.ignores + b.ignores, annules: a.annules + b.annules })
    }).flatten();
    (etat, Preuve { compte, ..Default::default() })
}
// Uniquement les lignes récapitulatives. Les noms de tests et les messages d'erreur peuvent contenir des données privées.
pub(super) fn compter(e: &Essai, s: &str) -> Option<Compte> {
    if e.genre != "tests" || s.is_empty() { return None; }
    let mut c = Compte::default();
    let mut vu = false;
    if e.signes.contains(&"node") || e.signes.contains(&"maison") {
        let mut passe = None;
        for l in s.lines() {
            let l = l.trim();
            let Some(l) = l.strip_prefix("ℹ ").or_else(|| l.strip_prefix("# ")) else { continue };
            let Some((quoi, valeur)) = l.split_once(' ') else { continue };
            let Ok(n) = valeur.parse::<u32>().map(u64::from) else { continue };
            match quoi {
                "pass" => passe = Some(n),
                "fail" => { c.reussis += passe.take()?; c.echoues += n; vu = true; }
                "skipped" | "todo" => c.ignores += n,
                "cancelled" => c.annules += n,
                _ => {}
            }
        }
        if passe.is_some() { return None; }
    }
    if e.signes.contains(&"cargo") || e.signes.contains(&"maison") {
        for m in motif!(r"^test result: (?:ok|FAILED)\. (\d+) passed; (\d+) failed; (\d+) ignored\b", "m").toutes(s) {
            let n = |i| m.t(i).parse::<u32>().ok().map(u64::from);
            c.reussis += n(1)?;
            c.echoues += n(2)?;
            c.ignores += n(3)?;
            vu = true;
        }
    }
    if !vu && e.signes.iter().any(|n| matches!(*n, "jest" | "vitest" | "pytest")) {
        // Le nombre de suites ou de fichiers n'est pas le nombre de tests.
        let lignes = if e.signes.contains(&"pytest") {
            motif!(r"^=*\s*((?:\d+ \w+, )*\d+ \w+) in [\d.]+s", "m")
        } else {
            motif!(r"^\s*Tests(?::|\s)\s*(\d+ (?:passed|failed|skipped|todo|total)\b.*)$", "m")
        };
        for l in lignes.toutes(s) {
            for m in motif!(r"\b(\d+) (passed|failed|skipped|todo|xfailed)\b").toutes(l.t(1)) {
                let n = u64::from(m.t(1).parse::<u32>().ok()?);
                match m.t(2) {
                    "passed" => c.reussis += n,
                    "failed" => c.echoues += n,
                    _ => c.ignores += n,
                }
            }
            vu = true;
        }
    }
    if !vu && e.signes.contains(&"playwright") {
        for m in motif!(r"^\s*(\d+) (passed|failed|flaky|skipped)\b", "m").toutes(s) {
            let n = u64::from(m.t(1).parse::<u32>().ok()?);
            match m.t(2) { "passed" => c.reussis += n, "skipped" => c.ignores += n, _ => c.echoues += n }
            vu = true;
        }
    }
    if !vu && e.signes.contains(&"maison") {
        for m in motif!(r"\b(\d+) (?:passed|réussis?|ok)\b,? (?:and |et )?(\d+) (?:failed|échecs?|échoués?|ko)\b", "i").toutes(s) {
            let n = |i| m.t(i).parse::<u32>().ok().map(u64::from);
            c.reussis += n(1)?;
            c.echoues += n(2)?;
            vu = true;
        }
    }
    vu.then_some(c)
}

pub(super) fn detail(e: &Essai, dernier: Option<i64>) -> Value {
    let mut d = json!({"etat": e.etat.nom()});
    // Un argument libre peut être un jeton, une expression ou un chemin absolu.
    let fichiers = e.cible.iter().filter_map(|s| s.rsplit(['/', '\\']).next())
        .filter(|s| motif!(r"^[\w.-]{1,80}\.(?:[mc]?[jt]sx?|py|rs|go|cs)$", "i").test(s))
        .take(3).collect::<Vec<_>>();
    if !fichiers.is_empty() {
        let suite = if fichiers.len() > 2 { "…" } else { "" };
        d["cible"] = format!("{}{}", fichiers[..fichiers.len().min(2)].join(", "), suite).into();
    }
    if e.t > 0 {
        d["t"] = e.t.into();
        if dernier.is_some_and(|t| e.t < t) { d["avant"] = true.into(); }
    }
    if let Some(code) = e.preuve.code { d["code"] = code.into(); }
    if let Some(c) = &e.preuve.compte {
        d["compte"] = json!({"reussis":c.reussis, "echoues":c.echoues, "ignores":c.ignores, "annules":c.annules});
    }
    if e.etat == Etat::Inconnu {
        d["raison"] = (if e.preuve.echec { "Un des lancements a échoué, sans qu’on sache lequel" }
            else if e.preuve.sans_echec { "Aucun échec visible, mais tous les bilans ne sont pas affichés" }
            else if e.preuve.ambigu { "Plusieurs lancements, résultats impossibles à attribuer" }
            else if e.fond != 0 && e.preuve.code.is_none() { "Fin de la commande absente du journal" }
            else if e.tours != Some(1) { "Résultat de la boucle incomplet" }
            else if !e.filtre.is_empty() { "Sortie filtrée, bilan incomplet" }
            else if !e.connu && e.preuve.code == Some(0) { "Terminé sans erreur, mais sans bilan de tests" }
            else if !e.connu { "Le script ne confirme pas son résultat" }
            else { "Le journal ne confirme pas le résultat" }).into();
    }
    d
}
