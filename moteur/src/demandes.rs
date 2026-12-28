//! Les autorisations que l'app Codex te demande, par exemple pour contrôler une fenêtre. Le journal de la conversation n'en dit rien : il se tait jusqu'à ta réponse.
//! L'app les note dans son propre journal, avec un numéro, et y note aussi ta réponse.
use socle::{journal, js, motif};
use std::collections::{HashMap, HashSet};
use std::fs::File;
use std::path::{Path, PathBuf};

const JOURS: usize = 3; // une demande peut attendre depuis la veille
const BLOC: u64 = 4 << 20;

#[derive(Default)]
pub struct Demandes {
    lus: HashMap<PathBuf, u64>,
    posees: HashMap<(String, String), (String, i64)>, // lancement de l'app et numéro -> conversation, heure
    rendues: HashSet<(String, String)>, // à part : la réponse est souvent dans un autre fichier que la demande
}
fn dossiers(d: &Path) -> Vec<PathBuf> { std::fs::read_dir(d).into_iter().flatten().flatten().filter(|e| e.file_type().is_ok_and(|t| t.is_dir())).map(|e| e.path()).collect() }
/// Installée par le Microsoft Store, l'app range ses fichiers dans son paquet.
fn racines(local: &Path) -> Vec<PathBuf> {
    let suite = Path::new("Codex").join("Logs");
    let mut l: Vec<PathBuf> = dossiers(&local.join("Packages")).into_iter().filter(|p| p.file_name().is_some_and(|n| n.to_string_lossy().starts_with("OpenAI.Codex_"))).map(|p| p.join("LocalCache").join("Local").join(&suite)).collect();
    l.push(local.join(suite));
    l
}
/// Un dossier par jour : `2026/12/28`. Les derniers, le plus ancien d'abord.
fn jours(local: &Path) -> Vec<PathBuf> {
    let mut l: Vec<PathBuf> = racines(local).iter().flat_map(|r| dossiers(r)).flat_map(|a| dossiers(&a)).flat_map(|m| dossiers(&m)).collect();
    let jour = |p: &PathBuf| { let mut n: Vec<_> = p.iter().rev().take(3).map(|x| x.to_os_string()).collect(); n.reverse(); n };
    l.sort_by_key(jour);
    l.split_off(l.len().saturating_sub(JOURS))
}
impl Demandes {
    fn suivre(&mut self, app: &str, b: &[u8]) {
        for l in journal::lignes(b, false).filter(|l| journal::contient(l, "[windows-review-request] reveal requested") || journal::contient(l, "Sending server response id=")) {
            let l = String::from_utf8_lossy(l);
            if let Some(m) = motif!(r"\] Sending server response id=(\S+) method=").trouve(&l) { self.rendues.insert((app.into(), m.t(1).into())); continue; }
            let (Some(fil), Some(n)) = (motif!(r" conversationId=([\w-]+)").trouve(&l), motif!(r" requestId=(\S+)").trouve(&l)) else { continue };
            self.posees.insert((app.into(), n.t(1).into()), (fil.t(1).into(), js::date(l.split(' ').next().unwrap_or(""))));
        }
    }
    /// Les conversations qui attendent ton autorisation, et depuis quand. `local` : %LOCALAPPDATA%.
    pub fn ouvertes(&mut self, local: &Path) -> HashMap<String, i64> {
        let mut derniere = (String::new(), String::new()); // l'app numérote à partir de zéro à chaque lancement, et une demande meurt avec elle
        let mut vus = HashSet::new();
        for d in jours(local) {
            let mut l: Vec<(String, String, PathBuf)> = std::fs::read_dir(&d).into_iter().flatten().flatten().filter_map(|e| {
                let n = e.file_name().to_string_lossy().into_owned();
                let m = motif!(r"^codex-desktop-([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})-.*-(\d{6})-\d+\.log$").trouve(&n)?;
                Some((m.t(2).to_string(), m.t(1).to_string(), e.path()))
            }).collect();
            l.sort();
            for (heure, app, p) in l {
                let _ = (|| -> std::io::Result<()> {
                    let f = File::open(&p)?;
                    let taille = f.metadata()?.len();
                    let lu = self.lus.get(&p).copied().unwrap_or(0);
                    let mut de = if taille < lu { 0 } else { lu };
                    while de < taille {
                        let b = journal::morceau(&f, de, (taille - de).min(BLOC) as usize)?;
                        let n = journal::fin_des_lignes(&b);
                        if n == 0 { if b.len() as u64 == BLOC { de += BLOC; continue; } break; } // une ligne en cours d'écriture : au prochain relevé
                        self.suivre(&app, &b[..n]);
                        de += n as u64;
                    }
                    self.lus.insert(p.clone(), de);
                    Ok(())
                })();
                vus.insert(p);
                derniere = (heure, app);
            }
        }
        self.lus.retain(|p, _| vus.contains(p));
        self.posees.retain(|c, _| c.0 == derniere.1 && !self.rendues.contains(c));
        self.rendues.retain(|c| c.0 == derniere.1);
        let mut r = HashMap::new();
        for (fil, t) in self.posees.values() { let v = r.entry(fil.clone()).or_insert(*t); *v = (*v).min(*t); }
        r
    }
}

#[cfg(test)]
mod essais {
    use super::*;
    use std::io::Write;
    const UN: &str = "cb8d9005-eea3-4ea8-9b44-22ac7fa9ba8b";
    const DEUX: &str = "dfa86c4c-2ce0-44c3-b695-1d6075228279";
    fn demande(h: &str, fil: &str, n: u32) -> String { format!("2026-12-28T{h}.098Z info [electron-message-handler] [windows-review-request] reveal requested conversationId={fil} hostId=local method=mcpServer/elicitation/request requestId={n} wasMinimized=true\n") }
    fn reponse(n: u32) -> String { format!("2026-12-28T02:00:00.000Z info [host-app-server-manager] Sending server response id={n} method=mcpServer/elicitation/request response={{\"action\":\"accept\"}}\n") }
    #[test]
    fn une_autorisation_attend_jusqu_a_sa_reponse() {
        let d = std::env::temp_dir().join(format!("demandes-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&d);
        let ajouter = |jour: &str, app: &str, suite: &str, texte: &str| {
            let j = d.join(r"Packages\OpenAI.Codex_x\LocalCache\Local\Codex\Logs\2026\12").join(jour);
            std::fs::create_dir_all(&j).unwrap();
            File::options().create(true).append(true).open(j.join(format!("codex-desktop-{app}-{suite}-0.log"))).unwrap().write_all(texte.as_bytes()).unwrap();
        };
        let mut x = Demandes::default();
        assert!(x.ouvertes(&d).is_empty());
        ajouter("28", UN, "18176-t0-i1-000029", &(demande("01:15:53", "fil-a", 26) + &demande("01:16:00", "fil-b", 27) + "une ligne pas fi"));
        ajouter("27", UN, "44640-t0-i1-080718", &reponse(27)); // lue avant la demande, dans le fichier d'un autre programme de l'app
        assert_eq!(x.ouvertes(&d), HashMap::from([("fil-a".into(), js::date("2026-12-28T01:15:53.098Z"))]));
        assert_eq!(x.ouvertes(&d).len(), 1, "rien de neuf : elle attend toujours");
        ajouter("28", UN, "18176-t0-i1-000029", "nie\n2026-12-28T01:17:00.000Z info [electron-message-handler] Sending server response callId=exec-26 success=true\n");
        assert_eq!(x.ouvertes(&d).len(), 1, "la réponse d'un outil n'est pas la tienne");
        ajouter("28", UN, "44640-t0-i1-000203", &reponse(26));
        assert!(x.ouvertes(&d).is_empty());
        ajouter("28", UN, "18176-t0-i1-000029", &demande("03:00:00", "fil-a", 28));
        assert_eq!(x.ouvertes(&d).len(), 1);
        ajouter("28", DEUX, "99-t0-i1-040000", "2026-12-28T04:00:00.000Z info ouverte\n");
        assert!(x.ouvertes(&d).is_empty(), "l'app a été relancée : sa demande est morte avec elle");
        let _ = std::fs::remove_dir_all(&d);
    }
}
