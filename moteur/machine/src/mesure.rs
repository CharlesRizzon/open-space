//! Ce que Windows dit des programmes : leur CPU, leur GPU, leur ligne de commande, et de quoi les arrêter. Seul fichier du moteur à parler directement à Windows.
use crate::conso::Prog;
use std::collections::HashMap;
use std::ffi::c_void;
use std::mem::{size_of, zeroed};
use std::os::windows::io::AsRawHandle;
use std::process::Child;
use std::ptr::{null, null_mut};
use std::sync::{Mutex, Once, OnceLock};
use std::time::Instant;
use windows_sys::Wdk::System::SystemInformation::NtQuerySystemInformation;
use windows_sys::Wdk::System::Threading::NtQueryInformationProcess;
use windows_sys::Win32::Foundation::{CloseHandle, ERROR_INVALID_PARAMETER, FILETIME, GetLastError, HANDLE, HANDLE_FLAG_INHERIT, INVALID_HANDLE_VALUE, STILL_ACTIVE, SetHandleInformation, UNICODE_STRING};
use windows_sys::Win32::System::Console::{GetStdHandle, STD_ERROR_HANDLE, STD_INPUT_HANDLE, STD_OUTPUT_HANDLE};
use windows_sys::Win32::System::Diagnostics::Debug::ReadProcessMemory;
use windows_sys::Win32::System::JobObjects::*;
use windows_sys::Win32::System::Performance::*;
use windows_sys::Win32::System::Registry::{HKEY_CURRENT_USER, KEY_READ, RegCloseKey, RegEnumKeyExW, RegOpenKeyExW};
use windows_sys::Win32::System::RemoteDesktop::ProcessIdToSessionId;
use windows_sys::Win32::System::Threading::*;

/// Du 1er janvier 1601, l'origine des heures de Windows, à celle de JavaScript, en ms.
pub const EPOQUE: i64 = 11_644_473_600_000;
const TAMPON_TROP_PETIT: i32 = 0xC000_0004_u32 as i32;

fn large(s: &str) -> Vec<u16> { s.encode_utf16().chain([0]).collect() }
/// Se referme toute seule.
struct Poignee(HANDLE);
impl Drop for Poignee {
    fn drop(&mut self) {
        // SAFETY: une poignée ouverte par `ouvrir`, refermée une seule fois
        unsafe { CloseHandle(self.0) };
    }
}
fn ouvrir(pid: u32, droits: u32) -> Option<Poignee> {
    // SAFETY: aucun pointeur
    let h = unsafe { OpenProcess(droits, 0, pid) };
    (!h.is_null()).then(|| Poignee(h)) // pas `then_some` : refermer une poignée vide effacerait l'erreur
}

// ---------- Les programmes ----------
/// Le début d'un SYSTEM_PROCESS_INFORMATION, en 64 bits.
#[repr(C)]
struct Entree { suite: u32, fils: u32, _a: [u64; 3], debut: i64, utilisateur: i64, noyau: i64, nom: UNICODE_STRING, _b: u64, pid: usize, pere: usize, _c: u32, session: u32 }
struct Brut { pid: u32, pere: u32, session: u32, debut: i64, temps: i64, nom: String }

/// Tous les programmes en un seul appel : numéro, père, départ, temps de calcul. Rien n'est ouvert.
fn lister(b: &mut Vec<u64>) -> Option<Vec<Brut>> {
    if b.is_empty() { b.resize(1 << 17, 0); }
    loop {
        let mut r = 0;
        // SAFETY: le tampon fait bien la taille annoncée
        let e = unsafe { NtQuerySystemInformation(5, b.as_mut_ptr().cast(), (b.len() * 8) as u32, &mut r) };
        if e == 0 { break; }
        if e != TAMPON_TROP_PETIT || b.len() > 1 << 24 { return None; }
        let n = (b.len() * 2).max((r as usize + 65536) / 8);
        b.clear();
        b.resize(n, 0);
    }
    let (base, taille) = (b.as_ptr() as usize, b.len() * 8);
    let (mut l, mut p) = (Vec::with_capacity(512), 0);
    while p + size_of::<Entree>() <= taille {
        // SAFETY: l'entrée tient dans le tampon, vérifié juste au-dessus
        let e: Entree = unsafe { b.as_ptr().cast::<u8>().add(p).cast::<Entree>().read_unaligned() };
        // le nom est rangé dans le même tampon
        let (d, n) = ((e.nom.Buffer as usize).wrapping_sub(base), e.nom.Length as usize / 2);
        let nom = if d < taille && d % 2 == 0 && d + n * 2 <= taille {
            // SAFETY: la plage est dans le tampon et alignée, vérifié ci-dessus
            String::from_utf16_lossy(unsafe { std::slice::from_raw_parts(b.as_ptr().cast::<u16>().add(d / 2), n) })
        } else { String::new() };
        l.push(Brut { pid: e.pid as u32, pere: e.pere as u32, session: e.session, debut: e.debut, temps: e.utilisateur + e.noyau, nom });
        if e.suite == 0 { break; }
        p += e.suite as usize;
    }
    Some(l)
}

#[derive(Clone, Debug, PartialEq)]
pub struct Programme {
    pub pid: u32,
    pub pere: u32,
    /// En ms depuis 1601, comme `Prog::depart` et `procStart / 1e4` des sessions de Claude.
    pub depart: i64,
    /// En minuscules, comme `tasklist` relu par le moteur.
    pub nom: String,
}
impl Programme {
    /// Est-ce bien celui lancé à `parti`, une heure de `maintenant()` ? Windows redonne vite le numéro d'un programme fermé, à un autre parti plus tard. Une minute de marge : un antivirus peut retarder un lancement.
    pub fn est_parti(&self, parti: i64) -> bool { self.depart <= parti + EPOQUE + 60_000 }
}
/// Ce que donnait `tasklist`. `None` si Windows refuse.
pub fn programmes() -> Option<std::collections::BTreeMap<u32, Programme>> {
    static TAMPON: Mutex<Vec<u64>> = Mutex::new(vec![]); // gardé d'un relevé à l'autre : sinon, trop petit à chaque fois, tout est demandé deux fois à Windows
    let l = lister(&mut TAMPON.lock().unwrap_or_else(|e| e.into_inner()))?;
    Some(l.into_iter().map(|p| {
        let nom = match (p.pid, p.nom.as_str()) { (0, _) => "system idle process".into(), (_, "MemCompression") => "memory compression".into(), (_, n) => n.to_lowercase() };
        (p.pid, Programme { pid: p.pid, pere: p.pere, depart: p.debut / 10_000, nom })
    }).collect())
}
/// `process.kill(pid, 0)` : vrai aussi quand le programme est là mais ne nous est pas ouvert.
pub fn en_vie(pid: u32) -> bool {
    if pid == 0 { return true; } // comme Node, qui y voit le moteur lui-même
    let Some(h) = ouvrir(pid, PROCESS_QUERY_LIMITED_INFORMATION) else {
        // SAFETY: lit l'erreur du dernier appel
        return unsafe { GetLastError() } != ERROR_INVALID_PARAMETER;
    };
    let mut code = 0;
    // SAFETY: poignée ouverte, `code` vit le temps de l'appel
    unsafe { GetExitCodeProcess(h.0, &mut code) == 0 || code == STILL_ACTIVE as u32 }
}
/// Vide quand Windows la refuse, `None` quand le programme n'est plus là.
pub fn ligne_de_commande(pid: u32) -> Option<String> {
    if !en_vie(pid) { return None; }
    let Some(h) = ouvrir(pid, PROCESS_QUERY_LIMITED_INFORMATION) else { return Some(String::new()) };
    let (mut b, mut r) = (vec![0u64; 512], 0);
    for _ in 0..3 {
        // SAFETY: le tampon fait bien la taille annoncée ; 60 : ProcessCommandLineInformation
        let e = unsafe { NtQueryInformationProcess(h.0, 60, b.as_mut_ptr().cast(), (b.len() * 8) as u32, &mut r) };
        if e == 0 {
            // SAFETY: la réponse commence par un UNICODE_STRING, et le tampon est plus grand que lui
            let s: UNICODE_STRING = unsafe { b.as_ptr().cast::<UNICODE_STRING>().read() };
            let (d, n) = ((s.Buffer as usize).wrapping_sub(b.as_ptr() as usize), s.Length as usize / 2);
            if d >= b.len() * 8 || d % 2 != 0 || d + n * 2 > b.len() * 8 { break; }
            // SAFETY: la plage est dans le tampon et alignée, vérifié ci-dessus
            return Some(String::from_utf16_lossy(unsafe { std::slice::from_raw_parts(b.as_ptr().cast::<u16>().add(d / 2), n) }));
        }
        if (r as usize) <= b.len() * 8 { break; }
        b = vec![0; r as usize / 8 + 8];
    }
    en_vie(pid).then(String::new)
}

// ---------- L'agent d'un programme ----------
fn lire(h: &Poignee, adresse: usize, n: usize) -> Option<Vec<u8>> {
    let (mut b, mut lu) = (vec![0u8; n], 0);
    // SAFETY: `b` fait `n` octets ; Windows vérifie l'adresse dans l'autre programme
    (unsafe { ReadProcessMemory(h.0, adresse as *const c_void, b.as_mut_ptr().cast(), n, &mut lu) } != 0).then_some(b)
}
fn lire_mot(h: &Poignee, adresse: usize) -> Option<usize> { lire(h, adresse, 8)?.try_into().ok().map(usize::from_le_bytes) }
/// Claude, Codex et Antigravity donnent à chaque commande le numéro de sa conversation. On ne retient que ce numéro, rien d'autre de l'environnement.
fn marque(pid: u32) -> Option<String> {
    let h = ouvrir(pid, PROCESS_QUERY_INFORMATION | PROCESS_VM_READ)?;
    let mut i = [0usize; 6]; // PROCESS_BASIC_INFORMATION ; la deuxième case est l'adresse du PEB
    // SAFETY: 48 octets annoncés, 48 octets fournis
    if unsafe { NtQueryInformationProcess(h.0, 0, i.as_mut_ptr().cast(), 48, null_mut()) } != 0 { return None; }
    let p = lire_mot(&h, i[1].checked_add(0x20)?)?; // ses paramètres
    let (adresse, n) = (lire_mot(&h, p.checked_add(0x80)?)?, lire_mot(&h, p.checked_add(0x3F0)?)?);
    if n == 0 || n > 1 << 20 { return None; }
    let mut b = lire(&h, adresse, n)?;
    let r = numero_de(&b);
    b.fill(0); // le reste de l'environnement ne traîne pas en mémoire
    std::hint::black_box(&b);
    r
}
fn numero_de(b: &[u8]) -> Option<String> {
    let variable = |v: &[u8], nom: &str| v.len() > nom.len() * 2 && nom.bytes().enumerate().all(|(i, c)| v[i * 2] == c && v[i * 2 + 1] == 0);
    for (nom, equipe) in [("CODEX_THREAD_ID=", "codex:"), ("CLAUDE_CODE_SESSION_ID=", "claude:"), ("ANTIGRAVITY_CONVERSATION_ID=", "antigravity:")] {
        let mut d = 0;
        while let Some(f) = b[d..].as_chunks::<2>().0.iter().position(|c| *c == [0, 0]) {
            let v = &b[d..d + f * 2];
            d += f * 2 + 2;
            if !variable(v, nom) { continue; }
            let v = String::from_utf16_lossy(&v[nom.len() * 2..].as_chunks::<2>().0.iter().map(|c| u16::from_le_bytes(*c)).collect::<Vec<_>>());
            if !v.is_empty() && v.chars().all(|c| c.is_alphanumeric() || c == '-' || c == '_') { return Some(format!("{equipe}{v}")); }
            break;
        }
    }
    None
}

// ---------- Le GPU ----------
/// pid -> moteur du GPU -> part, comme le Gestionnaire des tâches.
struct Gpu { requete: PDH_HQUERY, compteur: PDH_HCOUNTER, tampon: Vec<u64> }
impl Gpu {
    fn ouvrir() -> Option<Gpu> {
        let mut g = Gpu { requete: null_mut(), compteur: null_mut(), tampon: vec![] };
        // SAFETY: les deux sorties vivent dans `g` ; le nom se termine par un zéro
        unsafe {
            if PdhOpenQueryW(null(), 0, &mut g.requete) != 0 { return None; }
            (PdhAddEnglishCounterW(g.requete, large("\\GPU Engine(*)\\Utilization Percentage").as_ptr(), 0, &mut g.compteur) == 0).then_some(g)
        }
    }
    fn lire(&mut self) -> HashMap<u32, Vec<(String, f64)>> {
        let (mut r, mut n, mut c) = (HashMap::new(), 0, 0);
        // SAFETY: requête et compteur ouverts ; le premier appel ne demande que la taille
        unsafe {
            if PdhCollectQueryData(self.requete) != 0 { return r; }
            PdhGetFormattedCounterArrayW(self.compteur, PDH_FMT_DOUBLE, &mut n, &mut c, null_mut());
        }
        if n == 0 { return r; }
        if self.tampon.len() * 8 < n as usize { self.tampon = vec![0; n as usize / 8 + 1]; }
        n = (self.tampon.len() * 8) as u32;
        // SAFETY: le tampon fait la taille annoncée et reste en place tant qu'on lit les `c` cases, dont les noms pointent dedans
        let cases = unsafe {
            if PdhGetFormattedCounterArrayW(self.compteur, PDH_FMT_DOUBLE, &mut n, &mut c, self.tampon.as_mut_ptr().cast()) != 0 { return r; }
            std::slice::from_raw_parts(self.tampon.as_ptr().cast::<PDH_FMT_COUNTERVALUE_ITEM_W>(), c as usize)
        };
        for e in cases {
            // SAFETY: on a demandé un nombre à virgule
            let v = unsafe { e.FmtValue.Anonymous.doubleValue };
            if e.FmtValue.CStatus > 1 || v.is_nan() || v < 0.05 { continue; }
            // SAFETY: un texte terminé par un zéro, écrit par Windows dans le tampon
            let nom = unsafe { String::from_utf16_lossy(std::slice::from_raw_parts(e.szName, (0..).take_while(|i| *e.szName.add(*i) != 0).count())) };
            // pid_1234_luid_…_eng_0_engtype_3D
            let Some((pid, moteur)) = nom.strip_prefix("pid_").and_then(|s| s.split_once("_engtype")).and_then(|(s, _)| s.split_once('_')) else { continue };
            let Ok(pid) = pid.parse() else { continue };
            let l: &mut Vec<(String, f64)> = r.entry(pid).or_default();
            match l.iter_mut().find(|x| x.0 == moteur) { Some(x) => x.1 += v, None => l.push((moteur.into(), v)) }
        }
        r
    }
}
impl Drop for Gpu {
    fn drop(&mut self) {
        // SAFETY: ouverte dans `ouvrir`, refermée une seule fois
        if !self.requete.is_null() { unsafe { PdhCloseQuery(self.requete) }; }
    }
}

// ---------- La mesure ----------
struct Vu { debut: i64, temps: i64, marque: String }
/// Un relevé : la part de chaque programme depuis le précédent.
pub struct Releve {
    pub gpu: bool,
    pub p: Vec<Prog>,
}
/// Mesure le CPU et le GPU de chaque programme entre deux appels. Lecture seule.
pub struct Sonde { gpu: Option<Gpu>, vus: HashMap<u32, Vu>, avant: Option<Instant>, tampon: Vec<u64>, session: u32, coeurs: f64 }
impl Sonde {
    /// Le premier relevé sert de point de départ. `None` si Windows refuse.
    pub fn ouvrir() -> Option<Sonde> {
        let mut session = 0;
        // SAFETY: `session` vit le temps de l'appel
        unsafe { ProcessIdToSessionId(GetCurrentProcessId(), &mut session) };
        let mut s = Sonde { gpu: Gpu::ouvrir(), vus: HashMap::new(), avant: None, tampon: vec![], session, coeurs: std::thread::available_parallelism().map_or(1., |n| n.get() as f64) }; // sans GPU mesurable, le CPU reste
        s.relever()?;
        Some(s)
    }
    pub fn relever(&mut self) -> Option<Releve> {
        let l = lister(&mut self.tampon)?;
        let t = Instant::now();
        let duree = self.avant.map(|a| (t - a).as_secs_f64() * 1e7 * self.coeurs); // en temps de Windows, sur tous les cœurs
        let mut gpu = self.gpu.as_mut().map_or(HashMap::new(), Gpu::lire);
        let (mut suite, mut progs) = (HashMap::with_capacity(l.len()), Vec::with_capacity(l.len()));
        for p in l.into_iter().filter(|p| p.pid != 0) {
            let mut v = self.vus.remove(&p.pid).filter(|v| v.debut == p.debut).unwrap_or_else(|| Vu { debut: p.debut, temps: if duree.is_none() { p.temps } else { 0 }, marque: if p.session == self.session { marque(p.pid).unwrap_or_default() } else { String::new() } });
            let cpu = duree.map_or(0., |d| ((p.temps - v.temps) as f64 / d * 100.).clamp(0., 100.));
            v.temps = p.temps;
            if duree.is_some() {
                let gpu = gpu.remove(&p.pid).unwrap_or_default().into_iter().map(|(k, x)| (k, (x * 10.).round() / 10.)).collect();
                progs.push(Prog { pid: p.pid, pere: p.pere, depart: p.debut / 10_000, nom: p.nom.chars().filter(|c| *c >= ' ' && *c != '"' && *c != '\\').collect(), marque: v.marque.clone(), cpu: (cpu * 100.).round() / 100., gpu });
            }
            suite.insert(p.pid, v);
        }
        self.vus = suite;
        self.avant = Some(t);
        Some(Releve { gpu: self.gpu.is_some(), p: progs })
    }
}

// ---------- Lancer et arrêter ----------
/// `taskkill /PID … /T /F` : le programme et tous ceux qui en descendent. Faux s'il n'est plus là.
pub fn tuer_arbre(pid: u32) -> bool {
    // SAFETY: aucun pointeur
    let moi = unsafe { GetCurrentProcessId() };
    if pid == 0 || pid == moi { return false; }
    let (mut b, mut morts, mut premier) = (vec![], vec![], None);
    for _ in 0..5 { // il a pu en lancer d'autres pendant ce temps
        let Some(l) = lister(&mut b) else { break };
        let avant = morts.len();
        if avant == 0 {
            let Some(p) = l.iter().find(|p| p.pid == pid) else { return false };
            premier = terminer(pid, p.debut);
            morts.push((pid, p.debut));
        }
        let mut i = 0;
        while i < morts.len() {
            let (pere, debut) = morts[i];
            for p in l.iter().filter(|p| p.pere == pere && p.debut >= debut && p.pid != moi && p.pid != 0) { // plus vieux que lui : il descend d'un autre, qui portait le même numéro
                if !morts.contains(&(p.pid, p.debut)) { terminer(p.pid, p.debut); morts.push((p.pid, p.debut)); }
            }
            i += 1;
        }
        if avant > 0 && morts.len() == avant { break; }
    }
    // SAFETY: poignée ouverte avec le droit d'attendre
    premier.map(|h| unsafe { WaitForSingleObject(h.0, 500) }).is_some()
}
fn terminer(pid: u32, debut: i64) -> Option<Poignee> {
    let h = ouvrir(pid, PROCESS_TERMINATE | PROCESS_QUERY_LIMITED_INFORMATION | PROCESS_SYNCHRONIZE)?;
    // SAFETY: des nombres, valides à zéro
    let [mut cree, mut x, mut y, mut z]: [FILETIME; 4] = unsafe { zeroed() };
    // SAFETY: poignée ouverte, les quatre sorties vivent le temps de l'appel. On n'arrête que celui qu'on a vu, pas un autre qui aurait repris son numéro
    let ok = unsafe { GetProcessTimes(h.0, &mut cree, &mut x, &mut y, &mut z) != 0 && ((cree.dwHighDateTime as i64) << 32 | cree.dwLowDateTime as i64) == debut && TerminateProcess(h.0, 1) != 0 };
    ok.then_some(h)
}
/// Le programme s'arrête avec le moteur, même tué. Ceux qu'il lance, non. C'est ce que fait Node pour tout programme qui n'est pas détaché.
pub fn lier(enfant: &Child) {
    static GROUPE: OnceLock<usize> = OnceLock::new(); // jamais refermé : Windows le fait à la mort du moteur, et c'est ce qui arrête les autres
    let g = *GROUPE.get_or_init(|| {
        // SAFETY: des nombres, valides à zéro ; taille et type annoncés sont ceux de `i`
        unsafe {
            let g = CreateJobObjectW(null(), null());
            let mut i: JOBOBJECT_EXTENDED_LIMIT_INFORMATION = zeroed();
            i.BasicLimitInformation.LimitFlags = JOB_OBJECT_LIMIT_BREAKAWAY_OK | JOB_OBJECT_LIMIT_SILENT_BREAKAWAY_OK | JOB_OBJECT_LIMIT_DIE_ON_UNHANDLED_EXCEPTION | JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE;
            SetInformationJobObject(g, JobObjectExtendedLimitInformation, (&raw const i).cast(), size_of::<JOBOBJECT_EXTENDED_LIMIT_INFORMATION>() as u32);
            g as usize
        }
    });
    // SAFETY: `enfant` garde sa poignée ouverte
    unsafe { AssignProcessToJobObject(g as HANDLE, enfant.as_raw_handle()) };
}
/// Les programmes lancés n'héritent pas de l'entrée et des sorties du moteur : un agent qui lui survit les garderait ouvertes, et l'app attendrait leur fin. Node le fait au démarrage.
pub fn garder_ses_tuyaux() {
    static FAIT: Once = Once::new();
    FAIT.call_once(|| {
        for n in [STD_INPUT_HANDLE, STD_OUTPUT_HANDLE, STD_ERROR_HANDLE] {
            // SAFETY: ne change que l'héritage, sur une poignée valide
            unsafe {
                let h = GetStdHandle(n);
                if !h.is_null() && h != INVALID_HANDLE_VALUE { SetHandleInformation(h, HANDLE_FLAG_INHERIT, 0); }
            }
        }
    });
}

// ---------- Le registre ----------
/// Les noms des sous-clés d'une clé de l'utilisateur.
pub fn sous_cles(chemin: &str) -> Vec<String> {
    let (mut cle, mut l) = (null_mut(), vec![]);
    // SAFETY: les noms finissent par un zéro ; `n` dit à chaque appel la place qu'il reste, une clé ne dépasse jamais 255 caractères
    unsafe {
        if RegOpenKeyExW(HKEY_CURRENT_USER, large(chemin).as_ptr(), 0, KEY_READ, &mut cle) != 0 { return l; }
        let mut b = [0u16; 256];
        for i in 0.. {
            let mut n = b.len() as u32;
            if RegEnumKeyExW(cle, i, b.as_mut_ptr(), &mut n, null(), null_mut(), null_mut(), null_mut()) != 0 { break; }
            l.push(String::from_utf16_lossy(&b[..n as usize]));
        }
        RegCloseKey(cle);
    }
    l
}

#[cfg(test)]
mod essais {
    use super::*;
    fn env(l: &[&str]) -> Vec<u8> { l.iter().flat_map(|s| large(s)).chain([0]).flat_map(u16::to_le_bytes).collect() }
    #[test]
    fn le_numero_de_la_conversation_et_rien_d_autre() {
        assert_eq!(numero_de(&env(&["A=b", "CLAUDE_CODE_SESSION_ID=ab-1_2", "CODEX_THREAD_ID=x y"])), Some("claude:ab-1_2".into()));
        assert_eq!(numero_de(&env(&["CLAUDE_CODE_SESSION_ID=ab", "CODEX_THREAD_ID=c1"])), Some("codex:c1".into()));
        assert_eq!(numero_de(&env(&["XCODEX_THREAD_ID=c1", "SECRET=1", "CODEX_THREAD_ID="])), None);
        assert_eq!(numero_de(&[]), None);
    }
    #[test]
    fn un_programme_fini_n_est_plus_en_vie() {
        let mut p = std::process::Command::new("cmd").args(["/c", "pause"]).stdin(std::process::Stdio::piped()).stdout(std::process::Stdio::null()).spawn().unwrap();
        let pid = p.id();
        assert!(en_vie(pid) && en_vie(std::process::id()) && en_vie(4), "4 : là, mais fermé à tous");
        assert!(ligne_de_commande(pid).unwrap().contains("/c pause"));
        assert!(programmes().unwrap()[&pid].nom == "cmd.exe" && tuer_arbre(pid));
        p.wait().unwrap();
        drop(p); // récolté : Windows oublie son numéro
        assert!(!en_vie(pid) && ligne_de_commande(pid).is_none() && !tuer_arbre(pid));
    }
}
