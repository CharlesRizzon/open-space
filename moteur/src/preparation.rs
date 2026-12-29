//! Préparation locale uniquement. La version et ses notes restent à relire dans une nouvelle copie de travail.
use archives::git::commande_git;
use chrono::{Datelike, Local};
use reseau::maj::lire_notes;
use std::fs;
use std::io::Write;
use std::os::windows::fs::MetadataExt;
use std::path::{Path, PathBuf};

const NOTES: &str = "NOUVEAUTES.md";
const DEPOT: &str = "Le dossier choisi ne correspond pas au dépôt GitHub d’Open Space.";
const CHEMIN: &str = "Le dossier de préparation est inaccessible ou contient un lien.";
const MOIS: [&str; 12] = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];

fn git(dossier: &str, args: &[&str]) -> Option<String> {
    let options = ["--no-replace-objects", "-c", "core.hooksPath=/dev/null", "-c", "core.fsmonitor=false", "-c", "core.symlinks=false", "-c", "submodule.recurse=false"];
    commande_git(dossier, &[&options[..], args].concat(), 30)
}

fn origine(url: &str) -> bool {
    let s = url.trim().trim_end_matches('/').to_ascii_lowercase();
    let nom = s.strip_suffix(".git").unwrap_or(&s);
    matches!(nom, "https://github.com/charlesrizzon/open-space" | "git@github.com:charlesrizzon/open-space" | "ssh://git@github.com/charlesrizzon/open-space")
}

pub fn depot(dossier: &str) -> bool {
    let d = Path::new(dossier);
    d.is_absolute() && d.join(".git").exists()
        && !["GIT_DIR", "GIT_WORK_TREE", "GIT_COMMON_DIR", "GIT_INDEX_FILE"].iter().any(|k| std::env::var_os(k).is_some())
        && git(dossier, &["remote", "get-url", "--all", "origin"]).is_some_and(|s| origine(&s))
}

/// La première entrée est le dossier principal, même si le projet choisi est une copie d'agent.
fn principal(dossier: &str) -> Result<String, String> {
    if !depot(dossier) { return Err(DEPOT.into()); }
    let liste = git(dossier, &["worktree", "list", "--porcelain", "-z"]).ok_or(DEPOT)?;
    let mut chemins = liste.split('\0').filter_map(|s| s.strip_prefix("worktree "));
    let racine = chemins.next().ok_or(DEPOT)?.replace('/', "\\");
    let ici = Path::new(dossier).canonicalize().map_err(|_| DEPOT)?;
    let d = Path::new(&racine);
    let reel = d.canonicalize().map_err(|_| DEPOT)?;
    if !d.join(".git").is_dir() || !sans_lien(&d.join(".git")) { return Err(DEPOT.into()); }
    if reel != ici && (!chemins.any(|p| Path::new(p).canonicalize().is_ok_and(|c| c == ici)) || !depot(&racine)) { return Err(DEPOT.into()); }
    if let Ok(chez_moi) = Path::new(&socle::js::chez_moi()).canonicalize()
        && (reel == chez_moi || [".claude", ".codex", ".gemini"].iter().any(|n| reel.starts_with(chez_moi.join(n)))) {
        return Err(CHEMIN.into());
    }
    Ok(racine)
}

fn suivante(publiee: &str, version: &str) -> bool {
    let Some(n) = publiee.split('.').map(|s| s.parse::<u16>().ok().map(u32::from)).collect::<Option<Vec<_>>>() else { return false };
    let [a, b, c] = n.as_slice() else { return false };
    publiee == format!("{a}.{b}.{c}") && ((c + 1 < 65535 && version == format!("{a}.{b}.{}", c + 1))
        || (b + 1 < 65535 && version == format!("{a}.{}.0", b + 1)))
}

fn puces(notes: &str) -> Result<String, String> {
    if notes.len() > 32_000 { return Err("Raccourcis les notes de version.".into()); }
    let mut lignes = vec![];
    for l in notes.lines().map(str::trim).filter(|l| !l.is_empty()) {
        let texte = l.strip_prefix("- ").unwrap_or(l).trim();
        if texte.is_empty() || texte == "-" || texte.starts_with('#') || texte.chars().any(char::is_control) {
            return Err("Écris une nouveauté par ligne, sans ajouter le titre de la version.".into());
        }
        lignes.push(format!("- {texte}"));
    }
    if lignes.is_empty() { return Err("Ajoute au moins une note de version.".into()); }
    Ok(lignes.join("\n"))
}

fn inserer(ancien: &str, publiee: &str, version: &str, notes: &str) -> Result<String, String> {
    if lire_notes(ancien).first().is_none_or(|n| n.version != publiee) {
        return Err("Les notes sur main ne commencent pas par la dernière version publiée. Une version est peut-être déjà préparée.".into());
    }
    let pos = if ancien.starts_with("## ") { 0 } else { ancien.find(&format!("\n## {publiee}")).ok_or("Titre introuvable dans NOUVEAUTES.md.")? + 1 };
    let j = Local::now();
    let mut bloc = format!("## {version} · {} {} {}\n\n{notes}\n\n", j.day(), MOIS[j.month0() as usize], j.year());
    if ancien.contains("\r\n") { bloc = bloc.replace('\n', "\r\n"); }
    let mut nouveau = ancien.to_owned();
    nouveau.insert_str(pos, &bloc);
    Ok(nouveau)
}

fn sans_lien(p: &Path) -> bool {
    fs::symlink_metadata(p).is_ok_and(|m| m.file_attributes() & 0x400 == 0) // FILE_ATTRIBUTE_REPARSE_POINT, jonctions comprises
}

fn destination(racine: &Path, branche: &str) -> Result<PathBuf, String> {
    let mut parent = racine.to_owned();
    for nom in [".claude", "worktrees"] {
        parent.push(nom);
        if let Err(e) = fs::create_dir(&parent) && e.kind() != std::io::ErrorKind::AlreadyExists { return Err(CHEMIN.into()); }
        if !sans_lien(&parent) || !parent.is_dir() { return Err(CHEMIN.into()); }
    }
    let copie = parent.join(branche);
    if !matches!(fs::symlink_metadata(&copie), Err(e) if e.kind() == std::io::ErrorKind::NotFound) {
        return Err(format!("Le dossier {branche} existe déjà ou est inaccessible. Rien n’a été remplacé."));
    }
    Ok(copie)
}

/// Seul un clic explicite prépare une copie. Aucun commit, envoi ni changement de branche dans le dossier courant.
pub fn preparer(dossier: &str, main: &str, publiee: &str, version: &str, notes: &str) -> Result<String, String> {
    if main.len() != 40 || !main.bytes().all(|c| c.is_ascii_hexdigit()) { return Err("Révision de main invalide.".into()); }
    if !suivante(publiee, version) { return Err("Choisis la prochaine version mineure ou corrective.".into()); }
    let notes = puces(notes)?;
    let racine = principal(dossier)?;
    let a_jour = || git(&racine, &["rev-parse", "--verify", "refs/remotes/origin/main"]).is_some_and(|s| s.trim() == main);
    if !a_jour() {
        // Une fusion faite à l'instant peut précéder le prochain relevé Git. On ne déplace aucune branche locale.
        let lu = git(&racine, &["-c", "credential.interactive=false", "-c", "core.sshCommand=ssh -o BatchMode=yes -o StrictHostKeyChecking=yes",
            "fetch", "--quiet", "--no-tags", "--no-prune", "--no-recurse-submodules", "--no-auto-maintenance", "--no-write-fetch-head", "--refmap=",
            "origin", "refs/heads/main:refs/remotes/origin/main"]);
        if lu.is_none() || !a_jour() { return Err("Impossible de confirmer la version de main. Actualise le suivi et réessaie.".into()); }
    }
    let branche = format!("version-{version}");
    let refs = git(&racine, &["for-each-ref", "--format=%(refname)", &format!("refs/heads/{branche}"), &format!("refs/remotes/origin/{branche}"), &format!("refs/tags/v{version}")]).ok_or(DEPOT)?;
    if !refs.is_empty() { return Err(format!("Une branche ou une étiquette existe déjà pour la {version}.")); }
    let source = git(&racine, &["cat-file", "blob", &format!("{main}:{NOTES}")]).ok_or("NOUVEAUTES.md manque sur main.")?;
    inserer(&source, publiee, version, &notes)?;
    let copie = destination(Path::new(&racine), &branche)?;
    git(&racine, &["worktree", "add", "--quiet", "-b", &branche, copie.to_str().ok_or(CHEMIN)?, main])
        .ok_or_else(|| format!("Git n’a pas pu préparer {branche}. Vérifie le dossier des copies de travail."))?;
    let fichier = copie.join(NOTES);
    let echec = || format!("La copie {branche} est créée. Vérifie ses notes dans {}.", fichier.display());
    if !sans_lien(&copie) || !sans_lien(&fichier) { return Err(echec()); }
    let ancien = fs::read_to_string(&fichier).map_err(|_| echec())?;
    if ancien.replace("\r\n", "\n") != source.replace("\r\n", "\n") { return Err(echec()); }
    let nouveau = inserer(&ancien, publiee, version, &notes)?;
    let temp = copie.join(format!(".notes-{}", uuid::Uuid::new_v4()));
    fs::File::create_new(&temp).and_then(|mut f| f.write_all(nouveau.as_bytes())).and_then(|_| fs::rename(&temp, &fichier)).map_err(|_| echec())?;
    Ok(fichier.to_string_lossy().into_owned())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn preparation_valide_origine_numero_et_puces() {
        assert!(origine("git@github.com:CharlesRizzon/open-space.git\n"));
        assert!(origine("https://github.com/CharlesRizzon/open-space"));
        assert!(!origine("https://github.com/CharlesRizzon/open-space-archive.git"));
        assert!(!origine("https://github.com.evil.test/CharlesRizzon/open-space.git"));
        assert!(!origine("https://github.com/CharlesRizzon/open-space.git\nhttps://exemple.test"));
        assert!(suivante("1.12.3", "1.12.4"));
        assert!(suivante("1.12.3", "1.13.0"));
        for n in ["1.12.3", "1.13.1", "1.12.5", "1.13.0/../main", "v1.13.0"] { assert!(!suivante("1.12.3", n)); }
        for v in ["\r\n ", "-", "Titre\n## 2.0.0", "A\0B"] { assert!(puces(v).is_err()); }
        let texte = puces("- Un\r\nDeux\n").unwrap();
        let ancien = "## 1.12.3 · hier\r\n\r\n- Ancien\r\n";
        assert!(inserer(ancien, "1.12.2", "1.12.3", &texte).is_err());
        let nouveau = inserer(ancien, "1.12.3", "1.13.0", &texte).unwrap();
        assert!(nouveau.ends_with(&format!("- Un\r\n- Deux\r\n\r\n{ancien}")));
    }

    #[test]
    fn preparation_dans_une_copie_ne_touche_pas_aux_autres() {
        let d = std::env::temp_dir().join(format!("open-space-écriture {}", uuid::Uuid::new_v4()));
        fs::create_dir(&d).unwrap();
        let racine = d.to_str().unwrap();
        let faire = |args: &[&str]| git(racine, args).unwrap_or_else(|| panic!("Échec de git {args:?}"));
        assert!(["GIT_DIR", "GIT_WORK_TREE", "GIT_COMMON_DIR", "GIT_INDEX_FILE"].iter().all(|k| std::env::var_os(k).is_none()));
        faire(&["init", "-q", "-b", "main"]);
        fs::write(d.join(NOTES), "# Nouveautés\n\n## 1.12.3 · hier\n\n- Ancien\n").unwrap();
        faire(&["add", NOTES]);
        faire(&["-c", "user.name=Essai", "-c", "user.email=essai@example.test", "commit", "-q", "--no-gpg-sign", "-m", "Base fictive"]);
        let sha = faire(&["rev-parse", "HEAD"]).trim().to_owned();
        assert!(!depot(racine));
        faire(&["remote", "add", "origin", "https://github.com/CharlesRizzon/open-space.git"]);
        faire(&["config", "protocol.allow", "never"]); // le test ne doit jamais contacter GitHub
        faire(&["update-ref", "refs/remotes/origin/main", &sha]);
        faire(&["worktree", "add", "-q", "-b", "agent", "agent", &sha]);
        fs::write(d.join(NOTES), "Édition personnelle").unwrap();
        let agent = d.join("agent");
        let preparer_ici = |v, n| preparer(agent.to_str().unwrap(), &sha, "1.12.3", v, n);
        assert!(preparer_ici("1.12.4", "").is_err());
        assert!(!d.join(".claude").exists());
        let fichier = preparer_ici("1.13.0", "Aperçu\n- Amélioration").unwrap();
        let attendu = d.join(".claude/worktrees/version-1.13.0");
        assert_eq!(Path::new(&fichier).canonicalize().unwrap(), attendu.join(NOTES).canonicalize().unwrap());
        let contenu = fs::read_to_string(&fichier).unwrap();
        let notes = lire_notes(&contenu);
        assert_eq!(notes.len(), 2);
        assert_eq!(notes[0].version, "1.13.0");
        assert!(!notes[0].date.is_empty());
        assert_eq!(notes[0].texte, "- Aperçu\n- Amélioration");
        assert_eq!(notes[1].texte, "- Ancien");
        assert_eq!(faire(&["rev-parse", "version-1.13.0"]).trim(), sha);
        assert_eq!(faire(&["branch", "--show-current"]).trim(), "main");
        assert_eq!(fs::read_to_string(d.join(NOTES)).unwrap(), "Édition personnelle");
        assert!(preparer_ici("1.13.0", "Autre").is_err());
        assert_eq!(fs::read_to_string(fichier).unwrap(), contenu);
        let autre = d.join(".claude/worktrees/version-1.12.4");
        fs::create_dir(&autre).unwrap();
        assert!(preparer_ici("1.12.4", "Autre").is_err());
        assert!(fs::read_dir(autre).unwrap().next().is_none());
        fs::remove_dir_all(d).unwrap();
    }
}
