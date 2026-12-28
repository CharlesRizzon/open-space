//! Où sont les choses : les réglages lus une fois au départ.
use socle::js;
use std::path::{Path, PathBuf};
use std::sync::LazyLock;

fn env(nom: &str) -> Option<String> { std::env::var(nom).ok().filter(|v| !v.is_empty()) }
/// Lancé par l'app Windows : port libre, et arrêt avec elle.
pub static APP: LazyLock<bool> = LazyLock::new(|| env("BUREAU_APP").is_some_and(|v| v == "1"));
/// L'app donne une clé au départ, sur la première ligne de l'entrée : seule sa fenêtre peut alors parler au moteur. Jamais dans une variable, que d'autres programmes peuvent lire.
pub static CLE: LazyLock<Option<String>> = LazyLock::new(|| (*APP && env("BUREAU_CLE").is_some()).then(|| {
    let mut l = String::new();
    let _ = std::io::stdin().read_line(&mut l);
    l.trim().to_string()
}));
pub static PORT: LazyLock<u16> = LazyLock::new(|| if *APP { 0 } else { env("PORT").and_then(|p| p.parse().ok()).filter(|p| *p != 0).unwrap_or(4848) });
/// Le dossier de la page : celui du programme, ou le premier au-dessus qui la contient.
pub static ICI: LazyLock<PathBuf> = LazyLock::new(|| {
    let moi = std::env::current_exe().unwrap_or_default();
    moi.ancestors().skip(1).find(|d| d.join("index.html").is_file()).or(moi.parent()).unwrap_or(Path::new(".")).to_path_buf()
});
/// BUREAU_DONNEES : pour essayer sans toucher aux vrais réglages.
pub static ESSAI: LazyLock<bool> = LazyLock::new(|| env("BUREAU_DONNEES").is_some());
pub static DONNEES: LazyLock<PathBuf> = LazyLock::new(|| env("BUREAU_DONNEES").map_or_else(|| Path::new(&env("LOCALAPPDATA").unwrap_or_else(js::temporaire)).join("LeBureau"), PathBuf::from));
/// Là où l'app Codex range ses propres journaux.
pub static LOCAL: LazyLock<PathBuf> = LazyLock::new(|| PathBuf::from(env("LOCALAPPDATA").unwrap_or_else(js::temporaire)));
pub static CLAUDE: LazyLock<PathBuf> = LazyLock::new(|| env("CLAUDE_CONFIG_DIR").map_or_else(|| Path::new(&js::chez_moi()).join(".claude"), PathBuf::from));
pub static CODEX: LazyLock<PathBuf> = LazyLock::new(|| env("CODEX_HOME").map_or_else(|| Path::new(&js::chez_moi()).join(".codex"), PathBuf::from));
/// Une copie d'essai ne se met à jour que si on lui donne un faux GitHub.
pub static FAUX_GITHUB: LazyLock<Option<String>> = LazyLock::new(|| env("BUREAU_MAJ").filter(|_| *ESSAI));

pub const MIN: i64 = 60_000;
/// Fini, et rien ne te demande de t'en occuper (sous-conversation, « Plus tard ») : il part plus tôt.
pub const DEPART_FINI: i64 = 5 * MIN;
/// Les agents qui ont fini restent en zone AFK jusqu'à ton geste ; au-delà, les plus anciens laissent la place. Autant peuvent attendre à leur poste.
pub const SALON: usize = 9;
/// Après un quart d'heure sans rien faire, un agent quitte le bureau.
pub const DEPART: i64 = 15 * MIN;
/// Sous-agents et conversations récentes ; les tâches finies sont cherchées plus loin, jusqu'au premier lancement de l'app.
pub const CODEX_VISIBLE: i64 = 3 * 60 * MIN;
/// Au-delà, un tour sans aucun événement est jugé interrompu.
pub const SILENCE_MAX: i64 = 30 * MIN;
/// Une réponse mise dans la file de Codex part en dix secondes environ.
pub const FILE_MAX: i64 = 90_000;
/// Une session relancée revient en quelques secondes ; au-delà, elle est vraiment fermée.
pub const DISPARU: i64 = 20_000;
pub const OUBLI: i64 = 7 * 24 * 60 * MIN;
/// Une tâche finie qui n'attend rien disparaît toute seule au bout d'un jour.
pub const RANGE: i64 = 24 * 60 * MIN;
