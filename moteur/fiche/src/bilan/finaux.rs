//! Le bilan ne garde que les derniers résultats : un échec s'efface quand les mêmes tests passent ensuite, même lancés autrement.
//! Au moindre doute, il reste : un succès ailleurs ne prouve pas qu'il est réparé.
use super::{Essai, Etat, hors, preuves::Compte};
use socle::motif;

fn simple(s: &str) -> String { s.to_lowercase().replace('\\', "/").trim_start_matches("./").into() }
fn maison(e: &Essai) -> bool { e.signes.first() == Some(&"maison") }

/// Ce que vise un essai : le projet Rust, les fichiers ou dossiers, puis les autres mots (filtres, noms de suites).
struct Visee { projet: Option<String>, fichiers: Vec<String>, mots: Vec<String> }
fn visee(e: &Essai) -> Visee {
    let (projets, reste): (Vec<_>, Vec<_>) = e.cible.iter().map(|s| simple(s)).partition(|s| s.ends_with("cargo.toml"));
    let (fichiers, mut mots): (Vec<_>, Vec<_>) = reste.into_iter().partition(|s| motif!(r"\/|\.(?:[mc]?[jt]sx?|py|rs|go|cs|csproj|sln)$").test(s));
    if maison(e) && mots.len() > 1 { mots.remove(0); } // « dev sons », « fusion sons » : le premier mot dit comment, pas quoi
    Visee { projet: projets.into_iter().next(), fichiers, mots }
}
/// Le chemin `large`, un fichier, un dossier ou un motif avec des étoiles, comprend-il `f` ?
fn comprend(large: &str, f: &str) -> bool {
    match (large.split_once('*'), large.rsplit_once('*')) {
        (Some((debut, _)), Some((_, fin))) => (!debut.is_empty() || !f.contains('/')) && f.starts_with(debut) && f.ends_with(fin),
        _ => f.starts_with(large),
    }
}
fn paquet(e: &Essai) -> Option<String> { motif!(r"\s(?:-p|--package)[ =](\S+)").trouve(&e.commande).map(|m| m.t(1).into()) }
/// Les mots d'un filtre, sans les petits, communs à tous.
fn longs(l: &[String]) -> Vec<String> { l.iter().flat_map(|s| s.split(|c: char| !c.is_alphanumeric())).filter(|s| s.chars().count() > 3).map(String::from).collect() }

/// Le même projet : le même dossier, sa copie de travail (worktree), ou un brouillon repris ensuite pour de vrai.
fn meme_lieu(bon: &str, rate: &str) -> bool {
    let net = |s: &str| motif!(r"\\\.claude\\worktrees\\[^\\]+").remplace_un(s.to_lowercase().replace('/', "\\").trim_end_matches('\\'), |_| String::new());
    net(bon) == net(rate) || !bon.is_empty() && !hors(bon) && hors(&format!("{rate}\\"))
}

/// `bon`, lancé après `rate`, prouve-t-il que les mêmes tests passent ?
pub(super) fn repare(bon: &Essai, rate: &Essai) -> bool {
    if bon.etat != Etat::Reussi || rate.etat == Etat::Reussi || (bon.genre, &bon.nom) != (rate.genre, &rate.nom) || !meme_lieu(&bon.dossier, &rate.dossier) { return false; }
    let (b, r) = (visee(bon), visee(rate));
    if b.projet.is_some() && b.projet != r.projet || paquet(bon).is_some_and(|p| paquet(rate) != Some(p)) { return false; }
    let fichiers = if rate.preuve.rates.is_empty() { &r.fichiers } else { &rate.preuve.rates };
    if b.fichiers.is_empty() && b.mots.is_empty() { return true; }
    if fichiers.is_empty() { return b.fichiers.is_empty() && !r.mots.is_empty() && r.mots.iter().all(|m| b.mots.contains(m)); }
    let suite = |f: &str| maison(bon) && f.rsplit('/').next().and_then(|n| n.split('.').next()).is_some_and(|n| b.mots.iter().any(|m| m == n));
    if !fichiers.iter().all(|f| suite(f) || b.fichiers.iter().any(|y| comprend(y, f))) { return false; }
    // Un filtre ne prouve que ce qu'il laisse passer.
    let (filtre, voulus) = (longs(&b.mots), longs(&r.mots));
    maison(bon) || b.mots.is_empty() || !voulus.is_empty() && voulus.iter().all(|m| filtre.contains(m))
}

/// Les fichiers en échec, d'après la sortie. Rien si elle n'en montre qu'une partie. Ils ne vont jamais à la page.
pub(super) fn rates(e: &Essai, compte: Option<&Compte>, s: &str) -> Vec<String> {
    let Some(n) = compte.map(|c| c.echoues as usize).filter(|n| *n > 0) else { return vec![] };
    let lignes = if e.signes.iter().any(|x| matches!(*x, "node" | "maison")) { motif!(r"^\s*test at (.+?):\d+:\d+\s*$", "m") }
        else if e.signes.contains(&"vitest") { motif!(r"^\s*FAIL\s+(?:\|[^|]*\|\s*)?(\S+)(?= > )", "m") }
        else if e.signes.contains(&"pytest") { motif!(r"^FAILED (\S+?)::", "m") }
        else { return vec![] };
    let mut l: Vec<String> = lignes.toutes(s).map(|m| simple(m.t(1))).collect();
    if l.len() < n { return vec![]; }
    l.sort();
    l.dedup();
    l
}
