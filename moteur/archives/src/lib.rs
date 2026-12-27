//! Ce que les conversations ont laissé : la recherche, la semaine, les mémoires et les commits.
pub mod git;
pub mod memoire;
pub mod recherche;
pub mod semaine;

pub(crate) struct Entree {
    pub nom: String,
    pub dossier: bool,
    pub fichier: bool,
}
/// Le contenu d'un dossier, ou rien s'il n'est pas lisible.
pub(crate) fn lister(d: &str) -> Vec<Entree> {
    let entree = |e: std::fs::DirEntry| e.file_type().ok().map(|t| Entree { nom: e.file_name().to_string_lossy().into(), dossier: t.is_dir(), fichier: t.is_file() });
    std::fs::read_dir(d).into_iter().flatten().flatten().filter_map(entree).collect()
}
/// `mtimeMs`, calculé comme Node : les deux moteurs doivent retrouver exactement le même nombre dans l'index.
pub(crate) fn modifie(m: &std::fs::Metadata) -> f64 {
    m.modified().ok().and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok()).map_or(0., |d| d.as_secs() as f64 * 1000. + d.subsec_nanos() as f64 / 1e6)
}
