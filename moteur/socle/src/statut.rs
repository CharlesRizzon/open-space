//! Le statut que l'agent déclare lui-même à la fin de son message : `[statut]: # "attente"`. Deviner d'après ses phrases ne sert plus que s'il l'oublie.
//! En Markdown, cette ligne définit un lien que rien n'utilise : elle ne s'affiche pas, si une ligne vide la précède.
use crate::motif;

/// La consigne qui la demande. Codex la reçoit quand il part d'ici ; ailleurs, l'utilisateur la met dans son `AGENTS.md` ou son `CLAUDE.md` (le README la donne).
pub const CONSIGNE: &str = r#"Open Space montre ton statut à l'utilisateur. Quand ton message final ne se termine pas par une question, termine-le par une ligne vide, puis une marque seule sur la dernière ligne, sans la commenter ni la mettre dans un bloc de code. Par exemple : [statut]: # "fini". Quatre valeurs : "fini", tu n'attends plus rien ; "attente", tu attends un travail en cours, une autre session ou un tiers ; "relecture", il ne manque que l'essai ou la relecture de l'utilisateur ; "toi", tu es bloqué sans une réponse ou un geste de l'utilisateur. Si c'est une autre session qui attend l'utilisateur, mets "attente", pas "toi" : elle le lui demande elle-même. Si ton message se termine par une question, ne mets pas de marque."#;

#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Statut { Toi, Relecture, Attente, Fini }

/// Codex peut ajouter ses références après la dernière ligne de la réponse.
fn sans_references(texte: &str) -> &str {
    let Some(fin) = texte.trim_end().strip_suffix("</oai-mem-citation>") else { return texte };
    let Some((avant, _)) = fin.rsplit_once("\n<oai-mem-citation>") else { return texte };
    avant.trim_end()
}

/// Seulement sur la dernière ligne : citée plus haut ou dans un bloc de code, elle ne déclare rien.
fn couper(texte: &str) -> Option<(&str, Statut)> {
    let texte = texte.trim_end();
    let (avant, ligne) = texte.rsplit_once('\n').unwrap_or(("", texte));
    let m = motif!(r#"^ {0,3}\[statut\]:\s*#\s*["'(“«]\s*(toi|relecture|attente|fini)\s*["')”»]\s*$"#, "i").trouve(ligne)?;
    let s = match m.t(1).to_lowercase().as_str() { "toi" => Statut::Toi, "relecture" => Statut::Relecture, "attente" => Statut::Attente, _ => Statut::Fini };
    Some((avant.trim_end(), s))
}
pub fn declare(texte: &str) -> Option<Statut> { couper(sans_references(texte)).map(|x| x.1) }
/// Le message tel qu'il se lit, sans sa marque.
pub fn sans_marque(texte: &str) -> &str {
    let texte = sans_references(texte);
    couper(texte).map_or(texte, |x| x.0)
}
