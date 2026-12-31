//! La fiche de fin de tâche : ce que le dernier tour d'un agent a modifié, ce qu'il a testé, et ce qu'il laisse à essayer. Lecture seule.
//! Règle : « réussi » demande une preuve dans le journal, le bilan écrit par l'outil de test ou un code de sortie que rien ne masque. Sinon, « inconnu ».
use crate::changements::{Geste, Retouche, hunks_claude, hunks_de, resultat};
use serde_json::{Map, Value, json};
use sha1::{Digest, Sha1};
use socle::annonces::court;
use socle::js::{self, Lire, Motif, longueur, net};
use socle::{antigravity, journal, motif, statut};
use std::collections::{HashMap, HashSet};
use std::fs;
use std::path::PathBuf;
use std::sync::LazyLock;

mod finaux;
mod preuves;
pub use preuves::Preuve;
mod refus;
pub use refus::{Refus, motif_refus, verifications_bloquees};

// ---------- Commandes ----------
#[derive(Clone, Debug, Default)]
struct Morceau { texte: String, avant: &'static str, apres: &'static str }
fn est_blanc(c: char) -> bool { c.is_whitespace() && c != '\u{85}' || c == '\u{feff}' }
/// Découpe une commande en morceaux, sans les textes collés dedans (heredoc), qui parlent souvent de tests sans en lancer.
fn decouper(commande: &str) -> Vec<Morceau> {
    let s = commande.replace('\r', "");
    let s = motif!(r#"<<-?\s*(['"]?)(\w+)\1([^\n]*)\n[\s\S]*?\n[ \t]*\2[ \t]*(?=\n|$|\))"#).remplace(&s, |m| m.t(3).into());
    let s = motif!(r#"@(['"])[ \t]*\n[\s\S]*?\n\1@"#).remplace(&s, |_| "''".into());
    let s = motif!(r"[\\`]\n").remplace(&s, |_| " ".into());
    let c: Vec<(usize, char)> = s.char_indices().collect();
    let (la, ou) = (|i: usize| c.get(i).map(|x| x.1), |i: usize| c.get(i).map_or(s.len(), |x| x.0));
    let (mut l, mut debut, mut guillemet, mut avant, mut i) = (vec![], 0, None, "", 0);
    let mut couper = |debut: usize, i: usize, sep: &'static str| {
        l.push(Morceau { texte: net(&s[ou(debut)..ou(i)]).into(), avant, apres: sep });
        avant = sep;
    };
    while let Some(x) = la(i) {
        let (prec, suiv) = (if i > 0 { la(i - 1) } else { None }, la(i + 1));
        if let Some(g) = guillemet {
            if x == '\\' && g == '"' && matches!(suiv, Some('"' | '\\' | '$' | '`')) { i += 1; } else if x == g { guillemet = None; }
        } else if x == '"' || x == '\'' {
            if x == '"' || !prec.is_some_and(|p| p.is_ascii_alphanumeric() || p == '_') { guillemet = Some(x); }
        } else if x == '#' && prec.is_none_or(est_blanc) {
            couper(debut, i, "");
            while la(i).is_some_and(|x| x != '\n') { i += 1; }
            debut = i;
            continue;
        } else if x == '&' && suiv == Some('&') || x == '|' && suiv == Some('|') {
            couper(debut, i, if x == '&' { "&&" } else { "||" });
            i += 1;
            debut = i + 1;
        } else if x == '&' && (prec == Some('>') || suiv == Some('>') || net(&s[ou(debut)..ou(i)]).is_empty()) { // 2>&1, ou l'appel « & programme » de PowerShell
        } else if let Some(sep) = match x { ';' => Some(";"), '\n' => Some("\n"), '|' => Some("|"), '&' => Some("&"), _ => None } {
            couper(debut, i, sep);
            debut = i + 1;
        }
        i += 1;
    }
    couper(debut, c.len(), "");
    l.retain(|x| !x.texte.is_empty());
    l
}

/// Ce que chaque outil écrit quand il a fini : le motif d'un succès, celui d'un échec. Sans l'une de ces phrases ni code de sortie sûr, on ne conclut pas.
fn signes(outil: &str) -> (Option<&'static Motif>, Option<&'static Motif>) {
    let (oui, non): (Option<&'static Motif>, &'static Motif) = match outil {
        "node" => (Some(motif!(r"^\s*(?:ℹ|#) fail 0\b", "m")), motif!(r"^\s*(?:ℹ|#) fail [1-9]|^\s*✖ failing tests:|^\s+code: 'ERR_ASSERTION'", "m")),
        "jest" => (Some(motif!(r"^\s*Test Suites:.*\bpassed\b", "m")), motif!(r"^\s*(?:Test Suites|Tests):.*\b[1-9]\d* failed|^\s*FAIL\s", "m")),
        "vitest" => (Some(motif!(r"^\s*Test Files\s.*\bpassed\b", "m")), motif!(r"^\s*(?:Test Files|Tests)\s.*\b[1-9]\d* failed|^\s*Errors\s+[1-9]|^\s*FAIL\s|^\s*AssertionError: ", "m")),
        "playwright" => (Some(motif!(r"^\s*[1-9]\d* passed \(", "m")), motif!(r"^\s*[1-9]\d* (?:failed|flaky|interrupted)\b", "m")),
        "pytest" => (Some(motif!(r"^=*\s*(?:[1-9]\d* \w+, )*[1-9]\d* passed\b.*\bin [\d.]+s", "m")), motif!(r"\b[1-9]\d* (?:failed|errors?)\b.*\bin [\d.]+s|^(?:FAILED|ERROR) |^error: Failed to spawn", "m")),
        "cargo" => (Some(motif!(r"^\s*(?:\d+ )?test result: ok\.", "m")), motif!(r"^\s*(?:\d+ )?test result: FAILED|^error(?:\[E\d+\])?:", "m")),
        "go" => (Some(motif!(r"^ok\s+\S+\s+[\d.]+s", "m")), motif!(r"^(?:FAIL\b|--- FAIL)", "m")),
        "dotnet" => (Some(motif!(r"^\s*(?:Build succeeded|La génération a réussi|Passed!\s+-|Réussi!\s+-)", "m")), motif!(r"^\s*(?:Build FAILED|(?:La génération|Échec de la) .*(?:échoué|génération)|Failed!\s+-|Échec!\s+-)|: error [A-Z]+\d+:", "m")),
        "unreal" => (Some(motif!(r"^\s*Result: Succeeded|TEST COMPLETE\. EXIT CODE: 0\b|BUILD SUCCESSFUL", "m")), motif!(r"^\s*Result: Failed|TEST COMPLETE\. EXIT CODE: -?[1-9]|BUILD FAILED|Result=\{?Fail|: (?:fatal )?error (?:C|LNK)\d+:", "m")),
        "vite" => (Some(motif!(r"✓ built in")), motif!(r"error during build")),
        "next" => (Some(motif!(r"✓ Compiled successfully[\s\S]*(?:Generating static pages|Route \()")), motif!(r"Failed to compile|Build error occurred")),
        "tsc" => (Some(motif!(r"^Found 0 errors", "m")), motif!(r"\berror TS\d+:|^Found [1-9]\d* errors?", "m")),
        "eslint" => (None, motif!(r"✖ \d+ problems? \([1-9]")),
        "python" => (Some(motif!(r"^All checks passed!|^Success: no issues", "m")), motif!(r"^Found [1-9]\d* errors?", "m")),
        "npm" => (None, motif!(r"^npm (?:ERR!|error) ", "m")),
        "maison" => (
            Some(motif!(r"\b[1-9]\d* (?:passed|réussis?|ok)\b,? (?:and |et )?0 (?:failed|échecs?|échoués?|ko)\b|^\s*ok [1-9]\d* failed 0\b|^\s*(?:ℹ|#) fail 0\b|^\s*test result: ok\.|\bPROOF (?!TEST\b)\w+ PASS\b", "im")), // le bilan de Node, de Cargo ou d'un pilote Unreal, que le script laisse voir
            motif!(r"\b[1-9]\d* (?:failed|échecs?|échoués?)\b|\bfailed [1-9]|\bTESTS? (?:FAIL|KO|ÉCHOUÉS?)|(?:ℹ|#) fail [1-9]|\btest result: FAILED|\bPROOF \w+ FAIL", "i"),
        ),
        _ => return (None, None),
    };
    (oui, Some(non))
}
const RELAIS_NPM: &str = r"(?:npm|pnpm|yarn|bun)(?:\s+(?:--?(?:prefix|C|filter|w|workspace)[= ]\S+|--silent|-s))*\s+(?:run\s+)?";
const TOUS_TESTS: &[&str] = &["node", "jest", "vitest", "playwright", "npm"];
const TOUS_BUILDS: &[&str] = &["vite", "next", "tsc", "npm"];
/// `signes` : où lire son bilan ; vide, l'outil porte le nom trouvé. Sans `muet`, un code de sortie 0 suffit.
struct Outil { genre: &'static str, motif: Motif, npm: bool, signes: &'static [&'static str], nom: &'static str, muet: bool }
static OUTILS: LazyLock<Vec<Outil>> = LazyLock::new(|| {
    let o = |genre, source: &str, options, signes, nom| Outil { genre, motif: Motif::neuf(source, options), npm: false, signes, nom, muet: false };
    let npm = |genre, quoi: &str, signes| Outil { npm: true, ..o(genre, &format!("^{RELAIS_NPM}{quoi}"), "", signes, "") };
    vec![
        o("tests", r"^node(?:\.exe)?\s+(?:\S+\s+)*?(--test)(?![-\w])", "", &["node"], "node --test"),
        o("tests", r"^(vitest|jest|playwright test)\b(?!.*--(?:version|help|list))", "", &[], ""),
        o("tests", r"^(pytest|unittest)\b", "", &["pytest"], ""),
        npm("tests", r"(test[\w:.-]*)", TOUS_TESTS),
        o("tests", r"^(cargo (?:test|nextest))\b", "", &["cargo"], ""),
        o("tests", r"^(dotnet test)\b", "", &["dotnet"], ""),
        o("tests", r"^(go test)\b", "", &["go"], ""),
        Outil { muet: true, ..o("tests", r"^(UnrealEditor(?:-Cmd)?)(?:\.exe)?\b(?=.*RunTests?)", "i", &["unreal"], "tests Unreal") },
        npm("build", r"(build[\w:.-]*)", TOUS_BUILDS),
        o("build", r"^((?:vite|next) build)\b", "", &["vite", "next"], ""),
        o("build", r"^(cargo build)\b", "", &["cargo"], ""),
        o("build", r"^(dotnet (?:build|publish)|msbuild(?:\.exe)?)\b", "i", &["dotnet"], ""),
        o("build", r"^(Build\.bat|UnrealBuildTool(?:\.exe)?|RunUAT(?:\.bat|\.cmd)?)(?=\s|$)", "i", &["unreal"], "build Unreal"),
        o("controle", r"^(tsc|eslint)\b(?!.*--(?:version|init))", "", &[], ""),
        npm("controle", r"((?:lint|typecheck|type-check|check)[\w:.-]*)", &["tsc", "eslint", "npm"]),
        o("controle", r"^(cargo (?:check|clippy))\b", "", &["cargo"], ""),
        o("controle", r"^(ruff check|mypy)\b", "", &["python"], ""),
        o("controle", r"^node(?:\.exe)?\s+\S*[\\/](tsc|eslint)\b", "", &[], ""),
    ]
});
fn passager(s: &str) -> bool { motif!(r"[\\/](?:Temp|tmp|scratchpad)[\\/]|\$(?:S|TEMP|env:TEMP|TMP)\b|^\/tmp\/", "i").test(s) } // brouillons
const MOT: &str = r#"^(?:\(|\{|!|do|then|else|time|call|exec|&|timeout \S+|npx(?: --?[\w-]+)*|bunx|pnpm exec|uv run(?: (?:-q|--(?:with(?:-editable)?|extra|group|python)[ =]\S+|--[\w-]+))*|poetry run|cross-env|(?:\S*[\\/])?(?:python[\d.]*|py)(?:\.exe)? -m|[A-Za-z_]\w*=(?:"[^"]*"|'[^']*'|\$\(|[^\s"'$]\S*)?)(?:\s+|(?<=[({]))"#;
struct Reconnu { genre: &'static str, nom: String, signes: &'static [&'static str], reste: String, code: bool }
fn outil_de(texte: &str) -> Option<Reconnu> {
    let vide = |_: &js::Prise| String::new();
    let feuille = |m: &js::Prise| m.t(1).rsplit(['\\', '/']).next().unwrap_or("").to_string();
    let mut t = motif!(r"^(\$?\w+)\s*=\s*(?=[&\w$(])").remplace_un(texte, |m| if m.t(1).starts_with('$') { String::new() } else { m.tout().into() });
    for _ in 0..8 {
        let Some(m) = motif!(MOT).trouve(&t) else { break };
        t = t[m.fin()..].to_string();
    }
    let t = motif!(r#"^cmd(?:\.exe)?(?:\s+\/\/?[a-z])+\s+"?"#, "i").remplace_un(&t, vide);
    let t = motif!(r#"^"([^"]+)""#).remplace_un(&t, feuille);
    let t = motif!(r"^'([^']+)'").remplace_un(&t, feuille);
    let t = motif!(r#"^[^\s"']*[\\/](?=[^\s\\/]+)"#).remplace_un(&t, vide);
    for o in OUTILS.iter() {
        let Some(m) = o.motif.trouve(&t) else { continue };
        let nom = if !o.nom.is_empty() { o.nom.into() } else if o.npm { format!("{} run {}", motif!(r"^\w+").trouve(m.tout()).map_or("", |p| p.tout()), m.t(1)) } else { m.t(1).to_string() };
        let signes = if !o.signes.is_empty() { o.signes } else { match m.t(1) { "vitest" => &["vitest"], "jest" => &["jest"], "tsc" => &["tsc"], "eslint" => &["eslint"], _ => &["playwright"][..] } };
        return Some(Reconnu { genre: o.genre, nom, signes, reste: t[m.fin()..].into(), code: !o.muet });
    }
    // un script du projet : son code 0 ne prouve rien, on attend son bilan
    let s = motif!(r#"^(?:bash|sh|pwsh|powershell|node|python[\d.]*|py)(?:\.exe)?\s+(?:-(?:File|NoProfile|NonInteractive|ExecutionPolicy \w+|[a-zA-Z])\s+)*["']?([^\s"']*?[\w.-]+\.(?:ps1|cmd|bat|sh|m?js|cjs|ts|py))\b["']?"#, "i").trouve(&t)
        .or_else(|| motif!(r#"^["']?([^\s"']*?[\w.-]+\.(?:ps1|cmd|bat|sh))\b["']?"#, "i").trouve(&t))?;
    if passager(s.t(1)) { return None; }
    let nom = feuille(&s);
    let mots = motif!(r"([a-z])([A-Z])").remplace(&nom, |m| format!("{}-{}", m.t(1), m.t(2)));
    let genre = if motif!(r"\bRunTests?\b", "i").test(&t) || motif!(r"(?:^|[^a-z])(?:tests?|essais?|specs?)(?:[^a-z]|$)", "i").test(&mots) { "tests" }
        else if motif!(r"(?:^|[^a-z])(?:build|compiler?|construire|cook|package)(?:[^a-z]|$)", "i").test(&mots) { "build" }
        else { return None };
    Some(Reconnu { genre, nom, signes: &["maison", "unreal"], reste: t[s.fin()..].into(), code: false })
}
/// Une écriture par commande : on sait qu'elle a eu lieu, rarement dans quel fichier.
pub fn ecrit(commande: &str) -> bool {
    let ecriture = motif!(r#"\bsed\s+(?:-\w+\s+)*-i|\b(?:Set-Content|Add-Content|Out-File|Copy-Item|Move-Item)\b|WriteAll(?:Text|Lines|Bytes)|\bwrite_text\(|\bwriteFileSync\(|(?:^|[^-=0-9&>])>>?\s*(?!\s*(?:\/dev\/null|\$null|&|NUL\b))["']?[\w$./~-]|open\([^)]*['"][wa]b?['"]"#, "im");
    commande.split('\n').any(|l| ecriture.test(l) && !passager(l))
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub enum Etat { Reussi, Echoue, #[default] Inconnu }
impl Etat {
    pub fn nom(self) -> &'static str { match self { Etat::Reussi => "reussi", Etat::Echoue => "echoue", Etat::Inconnu => "inconnu" } }
}
/// Ce que la commande affiche après l'essai pour dire comment il a fini.
#[derive(Clone, Debug, PartialEq)]
pub enum Temoin { Texte(String), /** Un motif, dont le groupe est le code de sortie. */ Code(String) }
/// Un essai lancé par une commande.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Essai {
    pub genre: &'static str,
    pub nom: String,
    pub commande: String,
    pub connu: bool,
    pub signes: &'static [&'static str],
    pub dossier: String,
    pub cible: Vec<String>,
    pub boucle: bool,
    /// Combien de fois il tourne : 1 hors d'une boucle, la longueur d'une liste écrite en toutes lettres, sinon rien.
    pub tours: Option<usize>,
    /// Un seul fichier de tests à chaque fois : son compte de tests suffit, aucun autre fichier n'a pu échouer à côté.
    pub un_fichier: bool,
    pub filtre: String,
    pub code: bool,
    pub prouve: bool,
    pub seul: bool,
    pub temoin: Option<Temoin>,
    pub t: i64,
    pub etat: Etat,
    pub preuve: Preuve,
    /// Relancé depuis la fiche (relance.rs), avec ce qu'il a affiché.
    pub relance: bool,
    pub sortie: String,
    /// La commande laissée en arrière-plan dont il attend la fin ; 0 : aucune.
    pub fond: usize,
}
const AILLEURS: &str = "?"; // la commande va dans un dossier que son texte ne dit pas ; « ? » n'existe dans aucun chemin
/// Les parenthèses d'un morceau, hors des textes entre guillemets : combien il en ouvre et en ferme sans les refermer, et ce qu'il lance entre elles.
fn parentheses(s: &str) -> (usize, usize, &str) {
    let (mut ouvertes, mut fermees, mut fin, mut guillemet, mut prec) = (vec![], 0, s.len(), None, ' ');
    for (i, x) in s.char_indices() {
        match guillemet {
            Some(g) => if x == g && prec != '\\' { guillemet = None },
            None if x == '"' || x == '\'' && !(prec.is_ascii_alphanumeric() || prec == '_') => guillemet = Some(x),
            None if x == '(' => ouvertes.push(i + 1),
            None if x == ')' => if ouvertes.pop().is_none() { if fermees == 0 { fin = i; } fermees += 1; },
            _ => {}
        }
        prec = x;
    }
    let debut = ouvertes.last().copied().unwrap_or(0);
    (ouvertes.len(), fermees, if debut < fin { net(&s[debut..fin]) } else { "" })
}
/// Où mène `cd`, depuis `ici`. Rien si le morceau ne change pas de dossier.
fn aller(morceau: &str, ici: &str) -> Option<String> {
    let Some(m) = motif!(r"^(?:cd|chdir|sl|pushd|popd|Set-Location|Push-Location|Pop-Location)(?=\s|$)(?:\s+(?:-LiteralPath|-Path|--|\/d)(?=\s))?", "i").trouve(morceau) else {
        // « if (…) { cd x } », « then cd x » : on ne sait pas s'il y va
        let nu = motif!(r#""[^"]*"|'[^']*'|\([^()]*\)"#).remplace(morceau, |_| String::new());
        return motif!(r"(?:[{(]|\b(?:then|else|do))\s*(?:cd|chdir|pushd|popd|Set-Location|Push-Location|Pop-Location)(?=\s|$)", "i").test(&nu).then(|| AILLEURS.into());
    };
    let ou = motif!(r"\s+\d?>.*$").remplace_un(&morceau[m.fin()..], |_| String::new());
    let ou = motif!(r#"^(["'])(.*)\1$"#).remplace_un(net(&ou), |m| m.t(2).into());
    let d = if ou == "-" || ou.contains(['"', '`']) { String::new() } else { chemin_net(&ou, "") };
    Some(if d.is_empty() { AILLEURS.into() } else if absolu(&d) { d } else if ici == AILLEURS { AILLEURS.into() } else { js::joindre(ici, &d) })
}
fn absolu(chemin: &str) -> bool { motif!(r"^(?:[a-z]:)?\\", "i").test(chemin) }
/// Le dossier d'un essai, vide au moindre doute : mieux vaut ne pas proposer de le relancer que de le relancer ailleurs.
fn dossier_de(d: &str, cwd: &str) -> String {
    if d.is_empty() { return cwd.into(); }
    Some(chemin_net(d, cwd)).filter(|r| d != AILLEURS && absolu(r)).unwrap_or_default()
}
/// Ce que l'essai vise, sans ses options.
fn cibles_de(reste: &str) -> Vec<String> {
    let r = motif!(r"\s[\d*]?>.*$").remplace_un(reste, |_| String::new());
    let r = motif!(r"\s(?:-[a-zA-Z]|--output-format|--config|--project)\s+[^\s-]\S*").remplace(&r, |_| String::new());
    motif!(r#""[^"]*"|'[^']*'|\S+"#).toutes(&r).map(|m| m.tout()).filter(|m| !motif!(r#"^["']?[-$)\d]"#).test(m)).map(|m| m.replace(['"', '\'', ')'], "")).filter(|m| m != "run").collect()
}
/// Les boucles autour de chaque morceau : rien hors d'une boucle, sinon la variable et la liste, vide si le texte ne dit pas combien de tours.
fn boucles(l: &[Morceau]) -> Vec<Option<(usize, String, Vec<String>)>> {
    let (mut ouvertes, mut numero) = (Vec::<(usize, String, Vec<String>)>::new(), 0);
    let opaque = l.iter().any(|x| motif!(r"^(?:foreach|function)\b|^[\w-]+\s*\(\)\s*\{|^(?:for|while)\s*\(").test(&x.texte)); // PowerShell, ou une fonction : on ne sait pas où elle finit
    l.iter().map(|x| {
        if motif!(r"^\(*\s*(?:for|while|until)\b").test(&x.texte) {
            numero += 1;
            let m = motif!(r"^\(*\s*for\s+(\w+)\s+in\s+([^$`*?{}\[\]()]+)$").trouve(&x.texte).filter(|_| ouvertes.is_empty());
            ouvertes.push(m.map_or((numero, String::new(), vec![]), |m| (numero, m.t(1).into(), motif!(r#""[^"]*"|'[^']*'|\S+"#).toutes(m.t(2)).map(|p| p.tout().replace(['"', '\''], "")).collect())));
        }
        let ici = if opaque { Some((0, String::new(), vec![])) } else { ouvertes.last().cloned() };
        if motif!(r"^done\b").test(&x.texte) { ouvertes.pop(); }
        ici
    }).collect()
}
pub fn essais_de(commande: &str) -> Vec<Essai> {
    let l = decouper(commande);
    let un = |m: &Motif| l.iter().any(|x| m.test(&x.texte));
    let boucle = un(motif!(r"^(?:for|while|until|foreach|function)\b|^[\w-]+\s*\(\)\s*\{"));
    let (strict, tube) = (un(motif!(r"^set\s+-\w*e")), un(motif!(r"^set\s+.*pipefail")));
    let autour = boucles(&l);
    let (mut res, mut dossier, mut dehors, mut dans) = (vec![], String::new(), Vec::<String>::new(), vec![]);
    let mut sortir = 0; // une parenthèse fermée ramène au dossier d'avant
    for (i, x) in l.iter().enumerate() {
        for _ in 0..std::mem::take(&mut sortir) { if let Some(d) = dehors.pop() { dossier = d; } }
        let (entrees, sorties, lance) = parentheses(&x.texte);
        dehors.extend(std::iter::repeat_n(dossier.clone(), entrees));
        sortir = sorties;
        if let Some(d) = aller(lance, &dossier) { dossier = d; continue; }
        let Some(o) = outil_de(lance) else { continue };
        let mut j = i;
        while l.get(j).is_some_and(|y| y.apres == "|") { j += 1; } // jusqu'au bout du tuyau
        let textes = |l: &[Morceau], par: &str| l.iter().map(|y| &y.texte[..]).collect::<Vec<_>>().join(par);
        let (tuyau, suite) = (textes(&l[i + 1..(j + 1).min(l.len())], " | "), l.get(j + 1..).unwrap_or(&[]));
        let franc = tuyau.is_empty() || tube;
        let dernier = suite.iter().all(|y| y.avant == "&&") || strict && l[j].apres != "||";
        let arret = !suite.is_empty() && suite.iter().take(2).any(|y| y.texte.contains("$LASTEXITCODE")) && motif!(r"\b(?:throw|exit)\b").test(&textes(&suite[..suite.len().min(3)], " "));
        // « && echo OK » ou « ; echo sortie $? » : un témoin affiché vaut un code de sortie
        let mut temoin = None;
        if let Some((s, e)) = suite.first().and_then(|s| Some((s, motif!(r#"^echo\s+(["']?)(.*?)\1\s*(?:\)|$)"#).trouve(&s.texte)?))) {
            let (dit, tubes) = (e.t(2), e.t(2).contains("${PIPESTATUS[0]}"));
            if s.avant == "&&" && franc && motif!(r"^[\w .:=-]{2,}$").test(dit) { temoin = Some(Temoin::Texte(dit.into())); }
            else if matches!(s.avant, ";" | "\n") && (franc && dit.contains("$?") || tubes) && !motif!(r"\$(?!\?|\{PIPESTATUS\[0\]\})").test(dit) {
                let crochets = dit.contains("PIPESTATUS[0]");
                let sur = motif!(r"[.*+()[\]\\^|]").remplace(dit, |m| if crochets && matches!(m.tout(), "[" | "]") { m.tout().into() } else { format!("\\{}", m.tout()) });
                temoin = Some(Temoin::Code(motif!(r"\$\\?\?|\$\{PIPESTATUS\[0\]\}").remplace_un(&sur, |_| r"(\d+)".into())));
            }
        }
        let maison = o.signes[0] == "maison";
        let cible = if maison && o.genre == "build" { vec![] } // un script de build maison reçoit souvent un nom d'essai, pas une cible
            else if o.reste.contains("$(") { vec![o.reste.clone()] }
            else { cibles_de(&o.reste) };
        // « for f in a b; do jest $f » : la cible est dans la liste
        let fichiers: Vec<String> = match &autour[i] {
            Some((_, v, mots)) if !v.is_empty() => mots.iter().map(|m| Some(o.reste.replace(&format!("${{{v}}}"), m).replace(&format!("${v}"), m)).map(|r| cibles_de(&r)).filter(|c| c.len() == 1).map_or(String::new(), |mut c| c.remove(0))).collect(),
            None if cible.len() == 1 => cible.clone(),
            _ => vec![],
        };
        dans.push(autour[i].as_ref().map(|b| b.0));
        res.push(Essai {
            tours: autour[i].as_ref().map_or(Some(1), |b| Some(b.2.len()).filter(|n| *n > 0)),
            un_fichier: !fichiers.is_empty() && fichiers.iter().all(|f| motif!(r"^[^$*]*[\\/][^$*]*\.(?:spec|test)\.[cm]?[jt]sx?$").test(f)),
            genre: o.genre, nom: o.nom, commande: lance.into(), connu: !maison, signes: o.signes, dossier: dossier.clone(), cible, boucle, filtre: tuyau, temoin, prouve: o.code,
            code: franc && !boucle && x.apres != "||" && (dernier || arret) && x.apres != "&",
            seul: l[..i].iter().all(|y| motif!(r"^\(*\s*(?:cd|Set-Location|export|set|\w+=|\$[\w:]+\s*=|\[Console\])", "i").test(&y.texte)),
            ..Default::default()
        });
    }
    for i in 0..res.len() { // deux essais dans la même boucle mêlent leurs bilans
        if dans[i].is_some() && dans.iter().filter(|b| **b == dans[i]).count() > 1 { res[i].tours = None; }
    }
    res
}
fn sans_couleurs(s: &str) -> String { motif!(r"\x1b\[[\d;]*m").remplace(s, |_| String::new()) }
/// `code` : 0, un autre nombre, ou rien quand le journal ne le dit pas.
fn conclure(e: &Essai, code: Option<i64>, s: &str) -> (Etat, Preuve) {
    let mut c = code.filter(|c| e.code && (*c == 0 || e.seul));
    match &e.temoin {
        Some(Temoin::Code(m)) => if let Some(p) = regress::Regex::with_flags(&format!(r"^\s*{m}\s*$"), "m").ok().and_then(|m| m.find(s)) { c = p.group(1).map(|g| s[g].parse().unwrap_or(1)); }
        Some(Temoin::Texte(t)) if s.split('\n').any(|l| net(l) == t) => c = Some(0),
        _ => {}
    }
    let compte = preuves::compter(e, s);
    let etat = if c.is_some_and(|c| c != 0) || compte.as_ref().is_some_and(|x| x.echoues > 0)
        || e.signes.iter().any(|n| signes(n).1.is_some_and(|m| m.test(s))) { Etat::Echoue }
    else if e.tours != Some(1) || compte.as_ref().is_some_and(|x| x.reussis == 0 || x.annules > 0) { Etat::Inconnu }
    else if e.signes.iter().any(|n| signes(n).0.is_some_and(|m| m.test(s))) { Etat::Reussi }
    else if matches!(e.signes.first(), Some(&("jest" | "vitest"))) && (e.un_fichier || motif!("FAIL|●|failed").test(&e.filtre)) && motif!(r"^\s*Tests:?\s.*\b[1-9]\d* passed\b", "m").test(s) { Etat::Reussi } // un seul fichier, ou un filtre qui aurait montré un échec
    else if c == Some(0) && e.prouve { Etat::Reussi } else { Etat::Inconnu };
    let rates = finaux::rates(e, compte.as_ref(), s);
    (etat, Preuve { code: c, compte, rates, ..Default::default() })
}
pub fn juger(l: &[Essai], code: Option<i64>, sortie: &str) -> Vec<Etat> {
    resultats(l, code, sortie).into_iter().map(|(etat, _)| etat).collect()
}
pub(super) fn renseigner(l: &mut [Essai], code: Option<i64>, sortie: &str) {
    let v = resultats(l, code, sortie);
    for (e, resultat) in l.iter_mut().zip(v) { (e.etat, e.preuve) = resultat; }
}
/// Le même outil lancé plusieurs fois dans une commande : chacun son bilan, dans l'ordre, si le compte y est. Sinon, un échec au milieu de succès ne dit pas lequel compte.
fn resultats(l: &[Essai], code: Option<i64>, sortie: &str) -> Vec<(Etat, Preuve)> {
    if l.is_empty() { return vec![]; }
    let s = sans_couleurs(sortie);
    l.iter().enumerate().map(|(i, e)| {
        let memes: Vec<usize> = (0..l.len()).filter(|&j| l[j].signes.first() == e.signes.first()).collect();
        if memes.len() < 2 && e.tours == Some(1) { return conclure(e, code, &s); }
        let bilan = match e.signes.first().copied().unwrap_or("") {
            "jest" => Some(motif!(r"^\s*Tests:.*$", "m")),
            "vitest" => Some(motif!(r"^\s*Tests\s.*\d.*$", "m")),
            "pytest" => Some(motif!(r"^.*\b\d+ (?:passed|failed|errors?)\b.*\bin [\d.]+s.*$", "m")),
            "node" => Some(motif!(r"^\s*(?:ℹ|#) fail \d+.*$", "m")),
            "unreal" => Some(motif!(r"^\s*Result: \w+.*$", "m")),
            _ => None,
        };
        let (mut morceaux, mut reste) = (vec![], &s[..]);
        while let Some(m) = bilan.and_then(|b| b.trouve(reste)) {
            // Les lignes skipped, cancelled et todo de Node suivent fail.
            let mut fin = m.fin();
            if e.signes.first() == Some(&"node") {
                if let Some(suite) = motif!(r"^(?:\r?\n[ \t]*(?:ℹ|#) (?:cancelled|skipped|todo) \d+)+").trouve(&reste[fin..]) { fin += suite.fin(); }
            }
            let (a, b) = reste.split_at(fin);
            morceaux.push(a);
            reste = b;
        }
        let attendus = memes.iter().map(|&j| l[j].tours).sum::<Option<usize>>();
        if let Some(tours) = e.tours.filter(|_| attendus == Some(morceaux.len())) {
            let de = memes.iter().take_while(|&&j| j != i).filter_map(|&j| l[j].tours).sum::<usize>();
            let un = Essai { tours: Some(1), ..e.clone() };
            let r: Vec<_> = (de..de + tours).map(|k| conclure(&un, if k + 1 == morceaux.len() { code } else { None }, morceaux[k])).collect();
            return if tours == 1 { r[0].clone() } else { preuves::reunir(r) };
        }
        if memes.len() < 2 { return conclure(e, code, &s); }
        // Une seule sortie pour plusieurs essais : tous réussis s'il y a assez de bilans et qu'aucun échec n'a pu être caché.
        let echec = e.signes.iter().any(|n| signes(n).1.is_some_and(|m| m.test(&s)));
        let bilans = e.signes.iter().filter_map(|n| signes(n).0).map(|m| m.toutes(&s).count()).max().unwrap_or(0);
        if echec && bilans == 0 { return (Etat::Echoue, Preuve::default()); }
        let maison = e.signes.first() == Some(&"maison");
        let visible = |x: &Essai| motif!(r"^(?:\s*\|?\s*(?:tail|head|tee)\b[^|]*)*$").test(&x.filtre) || motif!("(?:^|[^-])(?:error|fail)", "i").test(&x.filtre);
        if !echec && attendus.is_some_and(|n| if maison { bilans == n } else { bilans >= n && memes.iter().all(|&j| visible(&l[j])) }) { return (Etat::Reussi, Preuve::default()); }
        let (etat, mut preuve) = conclure(e, code.filter(|c| *c != 0 || !echec), "");
        (preuve.ambigu, preuve.echec, preuve.sans_echec) = (true, echec, !echec && bilans > 0);
        (etat, preuve)
    }).collect()
}

// ---------- Le dernier tour ----------
fn est_code(chemin: &str) -> bool { motif!(r"\.(?:[cm]?[jt]sx?|vue|svelte|py|cs|cpp|cc|c|h|hpp|inl|rs|go|java|kt|swift|rb|php|sql|prisma|html?|s?css|ps1|cmd|bat|sh|csproj|uplugin|uproject|usf|ush|hlsl|gd|lua)$", "i").test(chemin) }
/// Les brouillons d'un agent, qui ne comptent pas.
pub fn hors(chemin: &str) -> bool { motif!(r"[\\/](?:AppData[\\/]Local[\\/]Temp|scratchpad|side-session-notes|\.gemini[\\/]antigravity[\\/]brain[\\/][\w-]+[\\/](?:scratch|\.\w+))[\\/]", "i").test(chemin) }
pub fn chemin_net(p: &str, cwd: &str) -> String {
    let s = motif!(r"^\/([a-z])(?=\/|$)", "i").remplace_un(p, |m| format!("{}:", m.t(1))).replace('/', "\\");
    let s = s.strip_prefix(r"\\?\").unwrap_or(&s);
    if s.is_empty() || s.contains(['$', '~', '%', '*']) { return String::new(); }
    if !motif!(r"^(?:[a-z]:)?\\", "i").test(s) && !cwd.is_empty() { js::joindre(cwd, s) } else { js::normaliser(s) }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Sorte { Cree, Modifie, Supprime }
impl Sorte {
    pub fn nom(self) -> &'static str { match self { Sorte::Cree => "cree", Sorte::Modifie => "modifie", Sorte::Supprime => "supprime" } }
}
/// Un fichier touché, et ses retouches, pour en montrer le résultat (changements.rs).
#[derive(Clone, Debug, PartialEq)]
pub struct Fichier { pub chemin: String, pub cwd: String, pub sorte: Sorte, pub t: i64, pub suite: Vec<Retouche> }
/// Les fichiers touchés, dans l'ordre de leur première retouche.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Fichiers { liste: Vec<Fichier>, places: HashMap<String, usize> }
impl Fichiers {
    pub fn iter(&self) -> std::slice::Iter<'_, Fichier> { self.liste.iter() }
    pub fn len(&self) -> usize { self.liste.len() }
    pub fn is_empty(&self) -> bool { self.liste.is_empty() }
    pub fn get(&self, chemin: &str) -> Option<&Fichier> { self.places.get(&chemin.to_lowercase()).map(|&i| &self.liste[i]) }
    /// Ajoute un fichier ; s'il y est déjà, `fondre` reçoit l'ancien et le neuf.
    fn poser(&mut self, f: Fichier, fondre: impl FnOnce(&mut Fichier, Fichier)) {
        match self.places.entry(f.chemin.to_lowercase()) {
            std::collections::hash_map::Entry::Occupied(i) => fondre(&mut self.liste[*i.get()], f),
            std::collections::hash_map::Entry::Vacant(v) => { v.insert(self.liste.len()); self.liste.push(f); }
        }
    }
    fn fondre(&mut self, autres: Fichiers) {
        for f in autres.liste {
            self.poser(f, |v, mut f| {
                v.suite.append(&mut f.suite);
                if v.t <= f.t { let suite = std::mem::take(&mut v.suite); *v = Fichier { suite, ..f }; }
            });
        }
    }
}
/// Ce qu'un agent a fait depuis la dernière demande.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Tour {
    pub fichiers: Fichiers,
    pub essais: Vec<Essai>,
    pub refus: Vec<Refus>,
    /// Le nombre de commandes qui ont écrit on ne sait où.
    pub flou: usize,
    pub texte: String,
    pub recap: String,
    /// Les sous-agents de Codex.
    pub equipe: HashSet<String>,
    pub debut: i64,
    pub t: i64,
    /// Le journal a été remonté jusqu'à la demande.
    pub entier: bool,
    /// Le dernier message n'a rien changé : le bilan est celui d'avant.
    pub ancien: bool,
}
impl Tour {
    fn depuis_le(t: i64) -> Tour { Tour { debut: t, t, ..Default::default() } }
    fn toucher(&mut self, p: &str, cwd: &str, sorte: Sorte, t: i64, geste: Option<Geste>, avant: Vec<Retouche>) {
        let chemin = chemin_net(p, cwd);
        if chemin.is_empty() || hors(&chemin) { return; }
        let mut suite = avant;
        suite.push(Retouche { t, geste: geste.unwrap_or(Geste::Inconnu { plus: 0, moins: 0 }) });
        self.fichiers.poser(Fichier { chemin, cwd: cwd.into(), sorte, t, suite }, |v, mut f| {
            v.suite.append(&mut f.suite);
            if v.cwd.is_empty() { v.cwd = f.cwd; }
            if v.sorte != Sorte::Cree || f.sorte == Sorte::Supprime { v.sorte = f.sorte; }
            (v.chemin, v.t) = (f.chemin, f.t);
        });
    }
    /// Ce tour après `plein`, le dernier qui a changé quelque chose.
    fn prolonger(&mut self, plein: Tour) {
        self.refus.extend(plein.refus);
        let mut essais = plein.essais;
        essais.append(&mut self.essais);
        self.essais = essais;
        self.flou += plein.flou;
        self.equipe.extend(plein.equipe);
    }
}
// « Fais le commit » ou « Réinstalle » ne change aucun fichier : le bilan utile est alors celui du dernier message qui en a changé, avec les essais faits depuis.
fn cumuler(plein: &mut Option<Tour>, mut r: Tour) {
    if !r.fichiers.is_empty() { *plein = Some(r); } else if let Some(p) = plein {
        p.essais.append(&mut r.essais);
        p.refus.append(&mut r.refus);
        p.flou += r.flou;
        p.equipe.extend(r.equipe);
    }
}
fn reprendre(mut r: Tour, plein: Option<Tour>) -> Tour {
    if let Some(mut p) = plein.filter(|_| r.fichiers.is_empty()) {
        r.fichiers = std::mem::take(&mut p.fichiers);
        r.debut = p.debut;
        r.ancien = true;
        r.prolonger(p);
    }
    r
}
/// Ce que Claude dit d'une retouche. Un sous-agent ne laisse que sa demande, sans numéros de ligne.
fn retouche_claude(nom: &str, i: &Value, x: &Value) -> Option<Geste> {
    if !x["structuredPatch"].l().is_empty() { return Some(Geste::Hunks(hunks_claude(x["structuredPatch"].l()))); }
    if nom == "Write" { return i["content"].as_str().map(|c| Geste::Contenu { texte: c.into(), reecrit: x["type"] != "create" }); }
    let l = if nom == "Edit" && !i["edits"].vrai() { std::slice::from_ref(i) } else { i["edits"].l() };
    let m: Option<Vec<_>> = l.iter().map(|e| Some((e["old_string"].texte(), e["new_string"].as_str()?.to_string(), e["replace_all"].vrai()))).collect();
    m.filter(|m| !m.is_empty()).map(Geste::Morceaux)
}
fn en_texte(c: &Value) -> String { if let Some(s) = c.as_str() { s.into() } else { c.l().iter().map(|b| b["text"].s()).collect::<Vec<_>>().join("\n") } }
fn premier<'a>(a: &'a Value, b: &'a Value) -> &'a str { if a.vrai() { a.s() } else { b.s() } }

/// La fin d'une sortie que Claude a rangée dans un fichier. Vide s'il n'existe plus : on ne conclut alors que sur le journal.
fn sortie_rangee(fichier: &str) -> String {
    const LUS: u64 = 256 * 1024; // le bilan est à la fin
    let lire = || { let f = fs::File::open(fichier).ok()?; let n = f.metadata().ok()?.len(); journal::morceau(&f, n.saturating_sub(LUS), n.min(LUS) as usize).ok() };
    lire().map_or(String::new(), |b| String::from_utf8_lossy(&b).into())
}
/// Trop longue, une sortie n'a que son début dans le journal.
fn sortie_entiere(s: String) -> String {
    let rangee = motif!(r"^(?:Exit code \d+\s+)?<persisted-output>\s+Output too large[^\n]*saved to: ([^\r\n]+[\\/]tool-results[\\/][\w-]+\.txt)").trouve(&s).map(|m| sortie_rangee(m.t(1)));
    rangee.filter(|r| !r.is_empty()).unwrap_or(s)
}
/// La fin d'une commande laissée en arrière-plan donne le résultat de ses essais.
fn rendre_fond(annonce: &str, t: i64, fond: &HashMap<&str, usize>, r: &mut Tour, plein: &mut Option<Tour>) {
    for s in annonce.split("<task-notification>").skip(1).filter(|s| s.contains("<status>")) {
        let Some(n) = motif!(r"<tool-use-id>([\w-]+)").trouve(s).and_then(|m| fond.get(m.t(1))) else { continue };
        let code = motif!(r"\(exit code (\d+)\)|failed with exit code (\d+)").trouve(s).map(|m| m.g(1).unwrap_or(m.t(2)).parse().unwrap_or(1));
        let sortie = motif!(r"<output-file>([^<]+[\\/]tasks[\\/][\w-]+\.output)</output-file>").trouve(s).map_or(String::new(), |m| sortie_rangee(m.t(1)));
        for l in std::iter::once(&mut r.essais).chain(plein.as_mut().map(|p| &mut p.essais)) {
            let (Some(de), Some(a)) = (l.iter().position(|y| y.fond == *n), l.iter().rposition(|y| y.fond == *n)) else { continue };
            renseigner(&mut l[de..=a], code, &sortie);
            l[de..=a].iter_mut().for_each(|y| y.t = t);
        }
    }
}
fn lire_claude(evts: &[Value]) -> Tour {
    let (mut r, mut entier, mut plein) = (Tour::default(), false, None::<Tour>);
    let (mut outils, mut fond, mut numero) = (HashMap::<&str, &Value>::new(), HashMap::<&str, usize>::new(), 0);
    let mut ici = ""; // le dossier de la ligne d'avant : celle du résultat donne déjà celui où la commande est allée
    for e in evts {
        if e["type"] == "attachment" { // une commande laissée en arrière-plan a fini pendant qu'il travaillait
            let t = Some(journal::heure(e)).filter(|t| *t != 0).unwrap_or(r.t);
            if e["attachment"]["type"] == "queued_command" { rendre_fond(&en_texte(&e["attachment"]["prompt"]), t, &fond, &mut r, &mut plein); }
            continue;
        }
        if e["type"] != "assistant" && e["type"] != "user" { continue; }
        let avant = std::mem::replace(&mut ici, e["cwd"].s());
        let avant = if avant.is_empty() { ici } else { avant };
        let (t, c, cwd) = (Some(journal::heure(e)).filter(|t| *t != 0).unwrap_or(r.t), &e["message"]["content"], e["cwd"].s());
        r.t = t;
        if e["type"] == "assistant" {
            for b in c.l() {
                if b["type"] == "tool_use" {
                    outils.insert(b["id"].s(), b);
                    if b["name"] == "mcp__ccd_turn__wrap_up" { r.recap = b["input"]["recap"].texte(); }
                } else if b["type"] == "text" && !net(b["text"].s()).is_empty() { r.texte = statut::sans_marque(b["text"].s()).into(); }
            }
            continue;
        }
        if !c.l().iter().any(|b| b["type"] == "tool_result") {
            let s = en_texte(c);
            if e["origin"]["kind"] == "task-notification" {
                rendre_fond(&s, t, &fond, &mut r, &mut plein);
            } else if !journal::du_systeme(e) && !s.starts_with("[Request interrupted") {
                cumuler(&mut plein, std::mem::replace(&mut r, Tour::depuis_le(t)));
                entier = true;
                outils.clear();
            }
            continue;
        }
        for b in c.l().iter().filter(|b| b["type"] == "tool_result") {
            let Some(u) = outils.remove(b["tool_use_id"].s()) else { continue };
            let (i, x, nom) = (&u["input"], &e["toolUseResult"], u["name"].s());
            if b["is_error"].vrai() {
                let commande = if matches!(nom, "Bash" | "PowerShell") { i["command"].s() } else { "" };
                if refus::noter(&mut r, t, nom, &en_texte(&b["content"]), commande, cwd, false) { continue; }
            }
            match nom {
                "Edit" | "MultiEdit" | "Write" | "NotebookEdit" => if !b["is_error"].vrai() {
                    r.toucher(premier(&i["file_path"], &i["notebook_path"]), cwd, if nom == "Write" && x["type"] == "create" { Sorte::Cree } else { Sorte::Modifie }, t, retouche_claude(nom, i, x), vec![]);
                }
                "Bash" | "PowerShell" => {
                    let (s, d, commande) = (en_texte(&b["content"]), &x["bashEditDiff"], i["command"].s());
                    if motif!(r"^(?:<tool_use_error>|Permission for this|The user doesn['’]t want)").test(&s) { continue; } // refusée : rien n'a tourné
                    let dans = |l: &Value, f: &Value| l.l().contains(f);
                    for (n, f) in d["changedFiles"].l().iter().enumerate().filter(|_| !d["shared"].vrai()) {
                        let vue = d["files"].l().iter().rfind(|v| v["filePath"] == *f).map_or(&[][..], |v| v["hunks"].l());
                        let (parti, compte) = (dans(&d["deletedFiles"], f), &d["changedLines"][d["changedFiles"].l().iter().position(|g| g == f).unwrap_or(n)]);
                        let geste = if !vue.is_empty() { Geste::Hunks(hunks_claude(vue)) } else if parti { Geste::Efface(None) } else { Geste::Inconnu { plus: compte["added"].n(), moins: compte["removed"].n() } };
                        r.toucher(f.s(), cwd, if parti { Sorte::Supprime } else if dans(&d["createdFiles"], f) { Sorte::Cree } else { Sorte::Modifie }, t, Some(geste), vec![]);
                    }
                    if d["unavailable"].vrai() || d["shared"].vrai() && d["changedFiles"].vrai() || !d.vrai() && ecrit(commande) { r.flou += 1; }
                    let code = if b["is_error"].vrai() { motif!(r"^Exit code (\d+)").trouve(&s).map(|m| m.t(1).parse().unwrap_or(1)) } else if x["interrupted"].vrai() { None } else { Some(0) };
                    let mut l = essais_de(commande);
                    for y in &mut l {
                        y.dossier = dossier_de(&y.dossier, avant);
                        y.t = t;
                    }
                    if x["backgroundTaskId"].vrai() || i["run_in_background"].vrai() {
                        numero += 1;
                        fond.insert(b["tool_use_id"].s(), numero);
                        l.iter_mut().for_each(|y| y.fond = numero);
                    } else if !l.is_empty() { renseigner(&mut l, code, &sortie_entiere(s)); }
                    r.essais.append(&mut l);
                }
                _ => {}
            }
        }
    }
    Tour { entier, ..reprendre(r, plein) }
}
fn local(u: &str) -> String {
    let s = motif!(r"^file:\/\/\/?").remplace_un(u, |_| String::new());
    if motif!(r"%[\da-f]{2}", "i").test(&s) { js::decoder_uri(&s).unwrap_or(s) } else { s }
}
fn lire_codex(evts: &[Value]) -> Tour {
    let (mut r, mut avant, mut entier, mut plein) = (Tour::default(), None::<Tour>, false, None);
    for e in evts {
        let (p, i) = (&e["payload"], &e["payload"]["item"]);
        let t = Some(journal::heure(e)).filter(|t| *t != 0).unwrap_or(r.t);
        r.t = t;
        if p["type"] == "task_started" { avant = Some(std::mem::replace(&mut r, Tour::depuis_le(t))); }
        else if i["type"] == "UserMessage" || p["type"] == "user_message" { if let Some(a) = avant.take() { cumuler(&mut plein, a); } entier = true; }
        else if p["type"] == "message" && p["role"] == "assistant" { let s = en_texte(&p["content"]); if !net(&s).is_empty() { r.texte = statut::sans_marque(&s).into(); } }
        else if i["type"] == "FileChange" && i["status"] == "completed" {
            let changes: Vec<(&str, &Value)> = match &i["changes"] { Value::Array(l) => l.iter().map(|c| (c["path"].s(), c)).collect(), Value::Object(o) => o.iter().map(|(k, c)| (&k[..], c)).collect(), _ => vec![] };
            for (f, c) in changes {
                let hunks = hunks_de(c["unified_diff"].s());
                let (deplace, a_hunks) = (c["move_path"].s(), !hunks.is_empty());
                let deja = if deplace.is_empty() { vec![] } else { r.fichiers.get(&chemin_net(f, "")).map_or(vec![], |f| f.suite.clone()) };
                let (sorte, geste) = match c["type"].s() {
                    "add" => (Sorte::Cree, Some(Geste::Contenu { texte: c["content"].s().into(), reecrit: false })),
                    "delete" => (Sorte::Supprime, Some(Geste::Efface(c["content"].as_str().map(String::from)))),
                    _ => (Sorte::Modifie, a_hunks.then_some(Geste::Hunks(hunks))),
                };
                if deplace.is_empty() { r.toucher(f, "", sorte, t, geste, vec![]); continue; }
                r.toucher(f, "", sorte, t, Some(Geste::Deplace), vec![]);
                r.toucher(deplace, "", Sorte::Cree, t, if a_hunks { geste } else { Some(Geste::Deplace) }, deja);
            }
        } else if i["type"] == "SubAgentActivity" && i["agent_thread_id"].vrai() && i["agent_path"] != "/root" { r.equipe.insert(i["agent_thread_id"].texte()); }
        else if p["type"] == "item_completed" && i["status"] == "declined" && i["type"] != "CommandExecution" {
            let outil = match i["type"].s() { "FileChange" => "Édition", "McpToolCall" => i["tool"].s(), _ => "Outil" };
            refus::noter(&mut r, t, outil, "", "", "", true);
        }
        else if i["type"] == "CommandExecution" && p["type"] == "item_completed" {
            let (c, cwd) = (i["command"].as_array().map_or(&i["command"], |l| l.last().unwrap_or(&Value::Null)).s(), local(i["cwd"].s()));
            let refuse = i["status"] == "declined";
            if (refuse || i["exit_code"] != 0) && refus::noter(&mut r, t, "Terminal", i["aggregated_output"].s(), c, &cwd, refuse) { continue; }
            if ecrit(c) { r.flou += 1; }
            let mut l = essais_de(c);
            renseigner(&mut l, i["exit_code"].as_i64(), i["aggregated_output"].s());
            for y in &mut l {
                y.dossier = dossier_de(&y.dossier, &cwd);
                y.t = t;
            }
            r.essais.append(&mut l);
        }
    }
    if let Some(mut a) = avant { // un tour sans message de l'utilisateur prolonge le précédent
        a.fichiers.fondre(std::mem::take(&mut r.fichiers));
        r.fichiers = std::mem::take(&mut a.fichiers);
        if r.texte.is_empty() { r.texte = std::mem::take(&mut a.texte); }
        if a.debut != 0 { r.debut = a.debut; }
        r.prolonger(a);
    }
    Tour { entier, ..reprendre(r, plein) }
}
/// On remonte le journal depuis la fin, jusqu'au dernier message de l'utilisateur.
pub(crate) const PAS: [u64; 3] = [512 * 1024, 8 * 1024 * 1024, 64 * 1024 * 1024];
/// `equipe` : « claude », « codex » ou « antigravity ». `tout_lire` : le journal d'un sous-agent, une seule mission. `cwd` : le dossier d'une conversation d'Antigravity.
pub fn lire_tour(fichier: &str, equipe: &str, tout_lire: bool, cwd: &str) -> Option<Tour> {
    let f = journal::ouvrir(fichier).ok()?;
    let (taille, mut r) = (f.taille(), None);
    for n in if tout_lire { &PAS[1..2] } else { &PAS } {
        let de = taille.saturating_sub(*n);
        let Ok(b) = f.morceau(de, (taille - de) as usize) else { break }; // compressé, il ne remonte pas si haut : on garde ce qu'on a lu
        let utile = |l: &&[u8]| l.strip_prefix(br#"{"type":""#).is_none_or(|l| ["assistant", "user", "attachment", "event_msg", "response_item"].iter().any(|t| l.starts_with(t.as_bytes())));
        let evts = journal::lignes(&b, de > 0).filter(utile).filter_map(js::json);
        let mut tour = match equipe {
            "codex" => lire_codex(&evts.collect::<Vec<_>>()),
            "antigravity" => lire_claude(&evts.flat_map(|e| antigravity::traduire(&e, cwd)).collect::<Vec<_>>()),
            _ => lire_claude(&evts.collect::<Vec<_>>()),
        };
        tour.entier |= de == 0;
        let assez = tour.entier && (!tour.fichiers.is_empty() || *n >= PAS[1]); // rien de changé : on remonte un peu plus haut
        r = Some(tour);
        if assez { break; }
    }
    r
}

/// Les sous-agents de Claude écrivent à part, dans un dossier voisin. On ne garde que ce qu'ils ont fait pendant ce tour.
pub fn depuis(mut r: Tour, debut: i64) -> Tour {
    for mut f in std::mem::take(&mut r.fichiers).liste.into_iter().filter(|f| f.t >= debut) {
        f.suite.retain(|g| g.t >= debut);
        r.fichiers.poser(f, |_, _| {});
    }
    r.essais.retain(|e| e.t >= debut);
    r.refus.retain(|e| e.t >= debut);
    r
}
pub fn equipe_claude(journal: &str, debut: i64) -> Vec<Tour> {
    let racine = PathBuf::from(journal.strip_suffix(".jsonl").unwrap_or(journal)).join("subagents");
    let (mut dossiers, mut l) = (std::collections::VecDeque::from([racine]), vec![]);
    while let Some(d) = dossiers.pop_front() {
        for f in fs::read_dir(d).into_iter().flatten().flatten().map(|n| n.path()) {
            let Ok(m) = fs::metadata(&f) else { continue };
            if m.is_dir() { dossiers.push_back(f.clone()); }
            if motif!(r"agent-\w+\.jsonl$").test(&f.to_string_lossy()) && js::modifie(&m) >= debut as f64 { l.push(f); }
        }
    }
    l.iter().take(40).filter_map(|f| lire_tour(&f.to_string_lossy(), "claude", true, "")).map(|r| depuis(r, debut)).collect()
}

// ---------- Ce qui reste à essayer ----------
// On reprend les phrases de l'agent, sans les réécrire : ce qu'il te demande d'essayer, et ce qu'il dit n'avoir pas vérifié.
fn mots(source: &str) -> Motif { Motif::neuf(&source.replace(r"\b", r"(?:(?<=\p{L})(?!\p{L})|(?<!\p{L})(?=\p{L}))"), "iu") } // \b ne connaît pas les lettres accentuées
static RESTE: LazyLock<Motif> = LazyLock::new(|| mots(r"\b(?:reste|restent|à toi de|prête?s? (?:à|pour)|attend(?:ent)?|pour|pendant|après|peux(?: déjà)?|dois|faut) (?:\S+ ){0,4}?(?:ton essai|ton test|essayer|tester|vérifier|relire)\b|(?:^|: |\bpuis )(?:essaie|teste|vérifie|relance|recharge|redémarre|relis|rejoue)(?= )(?! (?:de|du|des|d['’]))|\bà (?:essayer|tester|vérifier|relire|contrôler) (?:par toi|toi-même|en jeu|à l['’]écran|à la main|sur|dans|avec|avant)\b|(?:pas|jamais|non) (?:encore |été |pu |être |jamais )*(?:testée?s?|vérifiée?s?|essayée?s?|mesurée?s?|contrôlée?s?|validée?s? en jeu|relue?s?|tester|vérifier|essayer|entendre)\b|\b(?:tests?|suite)\b[^.]{0,40}\b(?:pas|jamais|non) (?:été )?(?:relancée?s?|lancée?s?|jouée?s?)\b"));
static NIE: LazyLock<Motif> = LazyLock::new(|| mots(r"^pour [^,]*, j['’]ai |\b(?:rien|aucun\w*)\b[^.]*\b(?:à|ne) (?:essayer|tester|vérifier|relire|reste)|\bpas besoin de\b|\b(?:j['’]ai|a été|ont été) (?:pu )?(?:testé|vérifié|essayé)|\b(?:ai|vais) .*\bpour (?:l[ae]s? |l['’])?(?:vérifier|tester|essayer)"));
pub fn a_essayer(texte: &str, recap: &str) -> Vec<String> {
    let rien = |_: &js::Prise| String::new();
    let (mut l, mut vus) = (vec![], HashSet::new());
    for source in [texte, recap] {
        for p in motif!(r"```[\s\S]*?(?:```|$)").remplace(source, rien).split('\n').filter(|x| !motif!(r"^\s*(?:\||::|<|#|>)").test(x)) {
            let p = motif!(r"!?\[([^\]]*)\]\([^)]*\)").remplace(p, |m| m.t(1).into());
            let p = motif!(r"^\s*(?:[-*>]|\d+\.)\s+").remplace_un(&p, rien);
            let p = motif!(r"[*`]|__").remplace(&p, rien);
            for s in motif!(r"(?<=[.!?…])\s+(?![\s»”])").coupe(net(&p)).into_iter().filter(|s| !s.is_empty()) {
                let k = net(&motif!(r"\W+").remplace(&s.to_lowercase(), |_| " ".into())).to_string();
                if !s.ends_with(':') && RESTE.test(s) && (s.ends_with(['.', '!', '?', '…']) || longueur(s) > 40) && !NIE.test(s) && vus.insert(k) { l.push(court(s, 200)); }
            }
        }
        if !l.is_empty() { break; }
    }
    l.split_off(l.len().saturating_sub(3))
}

// ---------- La fiche ----------
fn meme_ou_plus_large(a: &[String], b: &[String]) -> bool { // a couvre-t-il tout ce que b visait ?
    a.is_empty() || !b.is_empty() && b.iter().all(|x| a.iter().any(|y| x.to_lowercase().starts_with(&y.to_lowercase())))
}
/// La page désigne un fichier ou un essai par sa clé, jamais par son chemin.
fn cle_de(s: &str) -> String { Sha1::digest(s.to_lowercase()).iter().take(6).map(|b| format!("{b:02x}")).collect() }
struct Groupe<'a> { genre: &'a str, nom: &'a str, dossier: &'a str, n: usize, restes: Vec<&'a Essai> }
impl Groupe<'_> {
    fn cle(&self) -> String { cle_de(&[self.genre, self.nom, self.dossier].join("|")) }
}
fn grouper(tours: &[Tour]) -> Vec<Groupe<'_>> {
    let mut essais: Vec<&Essai> = tours.iter().flat_map(|r| &r.essais).collect();
    essais.sort_by_key(|e| e.t);
    let (mut groupes, mut places) = (Vec::<Groupe>::new(), HashMap::new());
    for e in essais {
        for g in &mut groupes { g.restes.retain(|x| !finaux::repare(e, x)); }
        let k = [e.genre, &e.nom, e.dossier.to_lowercase().trim_end_matches('\\')].join("|");
        let i = *places.entry(k).or_insert_with(|| { groupes.push(Groupe { genre: e.genre, nom: &e.nom, dossier: &e.dossier, n: 0, restes: vec![] }); groupes.len() - 1 });
        let g = &mut groupes[i];
        g.n += !e.relance as usize;
        g.restes.retain(|x| !meme_ou_plus_large(&e.cible, &x.cible)); // relancé : seul le dernier résultat compte
        g.restes.push(e);
    }
    groupes.retain(|g| !g.restes.is_empty()); // tout ce qui y échouait a été réparé ailleurs
    groupes
}
fn est_memoire(chemin: &str) -> bool { motif!(r"[\\/]\.claude[\\/]projects[\\/][^\\/]+[\\/]memory[\\/]", "i").test(chemin) }
fn affiche(f: &Fichier, racines: &[String]) -> String { // jamais le chemin complet : à partir du projet, sinon les deux derniers morceaux
    if est_memoire(&f.chemin) { return format!("mémoire/{}", js::nom_de(&f.chemin)); }
    let bas = f.chemin.to_lowercase();
    for r in std::iter::once(&f.cwd).chain(racines).filter(|r| !r.is_empty()) {
        let r = r.trim_end_matches('\\');
        if bas.strip_prefix(&r.to_lowercase()).is_some_and(|s| s.starts_with('\\')) { return f.chemin.chars().skip(r.chars().count() + 1).collect::<String>().replace('\\', "/"); }
    }
    let l: Vec<&str> = f.chemin.split('\\').filter(|x| !motif!(r"^[a-z]:$", "i").test(x)).collect();
    l[l.len().saturating_sub(2)..].join("/")
}
const MAX: usize = 30;
const MAX_VUS: usize = 100;
/// Un fichier, avec les retouches de tous ceux qui l'ont touché.
struct Fondu<'a> { f: &'a Fichier, suite: Vec<&'a Retouche>, code: bool }
fn tous_fichiers(tours: &[Tour]) -> Vec<Fondu<'_>> {
    let (mut l, mut places) = (Vec::<Fondu>::new(), HashMap::new());
    for f in tours.iter().flat_map(|r| r.fichiers.iter()) {
        let i = *places.entry(f.chemin.to_lowercase()).or_insert_with(|| { l.push(Fondu { f, suite: vec![], code: false }); l.len() - 1 });
        l[i].suite.extend(&f.suite);
        if l[i].f.t <= f.t { l[i].f = f; }
    }
    l.iter_mut().for_each(|x| x.code = est_code(&x.f.chemin));
    l.sort_by_cached_key(|x| (if x.code { 0 } else if est_memoire(&x.f.chemin) { 2 } else { 1 }, -x.f.t)); // le code d'abord, les notes de l'agent à la fin
    l
}
fn ligne_de(f: &Fichier, racines: &[String]) -> Map<String, Value> {
    Map::from_iter([("cle".into(), cle_de(&f.chemin).into()), ("nom".into(), affiche(f, racines).into()), ("sorte".into(), f.sorte.nom().into())])
}
/// Les commandes derrière une ligne d'essai.
pub fn essais_du_groupe(tours: &[Tour], cle: &str) -> Vec<Essai> {
    grouper(tours).iter().find(|g| g.cle() == cle).map_or(vec![], |g| g.restes.iter().map(|e| (*e).clone()).collect())
}
/// Ce qui a changé dans chaque fichier, dans l'ordre de la fiche.
pub fn changements(tours: &[Tour], racines: &[String]) -> Value {
    let l = tous_fichiers(tours);
    let fichiers: Vec<Value> = l.iter().take(MAX_VUS).map(|x| {
        let mut o = ligne_de(x.f, racines);
        if let Value::Object(r) = resultat(&x.suite) { o.extend(r); }
        o.into()
    }).collect();
    json!({ "tour": tours.first().map_or(0, |r| r.debut), "total": l.len(), "fichiers": fichiers, "flou": tours.iter().any(|r| r.flou > 0) })
}
/// `tours` : celui de l'agent, puis ceux de ses sous-agents. `relancable` : la page peut-elle proposer de relancer ces essais (`relance::relancable`) ?
pub fn composer(tours: &[Tour], racines: &[String], relancable: impl Fn(&[Essai]) -> bool) -> Value {
    let Some(moi) = tours.first() else { return Value::Null };
    let (l, groupes) = (tous_fichiers(tours), grouper(tours));
    let dernier_code = l.iter().filter(|x| x.code).map(|x| x.f.t).max();
    let plusieurs = groupes.iter().map(|g| g.dossier.to_lowercase()).collect::<HashSet<_>>().len() > 1;
    let essais: Vec<Value> = groupes.iter().map(|g| {
        let etat = [Etat::Echoue, Etat::Inconnu].into_iter().find(|s| g.restes.iter().any(|x| x.etat == *s)).unwrap_or(Etat::Reussi);
        // Un test récent sur B ne couvre pas un test périmé sur A.
        let avant = dernier_code.is_some_and(|t| g.restes.iter().any(|x| x.t > 0 && x.t < t));
        let apres = dernier_code.is_some_and(|t| t > 0 && g.restes.iter().all(|x| x.t > t));
        let mut o = Map::from_iter([("genre".to_string(), g.genre.into()), ("nom".into(), g.nom.into()), ("etat".into(), etat.nom().into()), ("n".into(), g.n.into())]);
        if g.genre == "tests" {
            o.insert("details".into(), g.restes.iter().map(|e| preuves::detail(e, dernier_code)).collect());
        }
        if avant { o.insert("avant".into(), true.into()); } else if apres { o.insert("apres".into(), true.into()); }
        if let Some(r) = g.restes.iter().rfind(|x| x.relance) { o.insert("relance".into(), r.t.into()); o.insert("sortie".into(), r.sortie.clone().into()); }
        o.insert("cle".into(), g.cle().into());
        if (etat != Etat::Reussi || avant) && relancable(&g.restes.iter().map(|e| (*e).clone()).collect::<Vec<_>>()) { o.insert("relancable".into(), true.into()); }
        if plusieurs && !g.dossier.is_empty() { o.insert("ou".into(), js::nom_de(g.dossier).into()); }
        o.into()
    }).collect();
    let mut fiche = json!({
        "tour": moi.debut, "fichiers": l.iter().take(MAX).map(|x| ligne_de(x.f, racines)).collect::<Vec<_>>(), "total": l.len(), "flou": tours.iter().any(|r| r.flou > 0),
        "essais": essais, "nonLance": l.iter().any(|x| x.code) && !groupes.iter().any(|g| g.genre == "tests"),
        "reste": a_essayer(&moi.texte, &moi.recap), "equipe": tours.len() - 1, "partiel": !moi.entier, "ancien": moi.ancien,
    });
    refus::ajouter(&mut fiche, tours);
    fiche
}
