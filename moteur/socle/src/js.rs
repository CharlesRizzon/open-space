//! Les règles de JavaScript dont dépend la lecture des journaux : motifs, longueurs en UTF-16, dates, JSON tolérant.
use serde_json::Value;

// ---------- Motifs ----------
/// Un motif écrit comme en JavaScript. À créer avec `motif!`, qui ne le compile qu'une fois.
pub struct Motif(regress::Regex);
pub struct Prise<'a> {
    texte: &'a str,
    m: regress::Match,
}
impl Motif {
    pub fn neuf(source: &str, options: &str) -> Motif {
        Motif(regress::Regex::with_flags(source, options).unwrap_or_else(|e| panic!("motif illisible : {source} : {e}")))
    }
    pub fn test(&self, s: &str) -> bool {
        self.0.find(s).is_some()
    }
    pub fn trouve<'a>(&self, s: &'a str) -> Option<Prise<'a>> {
        self.0.find(s).map(|m| Prise { texte: s, m })
    }
    /// `matchAll`
    pub fn toutes<'a>(&'a self, s: &'a str) -> impl Iterator<Item = Prise<'a>> + 'a {
        self.0.find_iter(s).map(move |m| Prise { texte: s, m })
    }
    /// `replace` avec l'option « g »
    pub fn remplace(&self, s: &str, mut par: impl FnMut(&Prise) -> String) -> String {
        self.remplacer(s, usize::MAX, &mut par)
    }
    /// `replace` sans l'option « g »
    pub fn remplace_un(&self, s: &str, mut par: impl FnMut(&Prise) -> String) -> String {
        self.remplacer(s, 1, &mut par)
    }
    fn remplacer(&self, s: &str, n: usize, par: &mut dyn FnMut(&Prise) -> String) -> String {
        let (mut r, mut fin) = (String::with_capacity(s.len()), 0);
        for p in self.toutes(s).take(n) {
            r.push_str(&s[fin..p.debut()]);
            r.push_str(&par(&p));
            fin = p.fin();
        }
        r.push_str(&s[fin..]);
        r
    }
    /// `split`, sans groupe : un motif vide ne coupe ni au début ni à la fin.
    pub fn coupe<'a>(&self, s: &'a str) -> Vec<&'a str> {
        let (mut r, mut debut) = (vec![], 0);
        for p in self.0.find_iter(s) {
            let (a, b) = (p.start(), p.end());
            if a == b && (a == debut || a == s.len()) || b == 0 {
                continue;
            }
            r.push(&s[debut..a]);
            debut = b;
        }
        r.push(&s[debut..]);
        r
    }
}
impl<'a> Prise<'a> {
    /// Le groupe `i`, ou `None` s'il n'a rien pris.
    pub fn g(&self, i: usize) -> Option<&'a str> {
        self.m.group(i).map(|r| &self.texte[r])
    }
    /// Le groupe `i`, vide s'il n'a rien pris.
    pub fn t(&self, i: usize) -> &'a str {
        self.g(i).unwrap_or("")
    }
    pub fn tout(&self) -> &'a str {
        &self.texte[self.m.range()]
    }
    pub fn debut(&self) -> usize {
        self.m.start()
    }
    pub fn fin(&self) -> usize {
        self.m.end()
    }
}
/// `motif!(r"^\d+$")` ou `motif!(r"^a", "im")` : le motif, compilé une seule fois. L'option « g » n'existe pas : c'est la méthode qui choisit.
#[macro_export]
macro_rules! motif {
    ($s:expr) => { $crate::motif!($s, "") };
    ($s:expr, $o:expr) => {{
        static M: std::sync::LazyLock<$crate::js::Motif> = std::sync::LazyLock::new(|| $crate::js::Motif::neuf($s, $o));
        &*M
    }};
}

// ---------- Textes ----------
/// `s.length` : en unités UTF-16.
pub fn longueur(s: &str) -> usize {
    s.encode_utf16().count()
}
/// `s.slice(0, n)`. Un caractère coupé en deux est retiré.
pub fn debut(s: &str, n: usize) -> &str {
    let mut u = 0;
    for (i, c) in s.char_indices() {
        u += c.len_utf16();
        if u > n {
            return &s[..i];
        }
    }
    s
}
/// `s.slice(-n)`. Un caractère coupé en deux est retiré.
pub fn fin(s: &str, n: usize) -> &str {
    let mut u = 0;
    for (i, c) in s.char_indices().rev() {
        u += c.len_utf16();
        if u > n {
            return &s[i + c.len_utf8()..];
        }
    }
    s
}
/// `s.trim()` : JavaScript retire aussi la marque d'ordre des octets.
pub fn net(s: &str) -> &str {
    s.trim_matches(|c: char| c.is_whitespace() && c != '\u{85}' || c == '\u{feff}')
}
/// `s.replace(/\s+/g, ' ').trim()`
pub fn serrer(s: &str) -> String {
    let mut r = String::with_capacity(s.len());
    for c in s.chars() {
        if c.is_whitespace() && c != '\u{85}' || c == '\u{feff}' {
            if !r.ends_with(' ') && !r.is_empty() { r.push(' ') }
        } else {
            r.push(c)
        }
    }
    if r.ends_with(' ') { r.pop(); }
    r
}
pub fn encoder_uri(s: &str) -> String {
    let mut r = String::new();
    for b in s.bytes() {
        if b.is_ascii_alphanumeric() || b"-_.!~*'()".contains(&b) { r.push(b as char) } else { r += &format!("%{b:02X}") }
    }
    r
}
/// `decodeURIComponent` ; `None` là où JavaScript lève une erreur.
pub fn decoder_uri(s: &str) -> Option<String> {
    let (b, mut r, mut i) = (s.as_bytes(), Vec::with_capacity(s.len()), 0);
    while i < b.len() {
        if b[i] == b'%' {
            let h = s.get(i + 1..i + 3).filter(|h| h.bytes().all(|c| c.is_ascii_hexdigit()))?;
            r.push(u8::from_str_radix(h, 16).ok()?);
            i += 3;
        } else {
            r.push(b[i]);
            i += 1;
        }
    }
    String::from_utf8(r).ok()
}
/// `n.toLocaleString('fr')` pour un entier : une espace fine entre les milliers.
pub fn milliers(n: usize) -> String {
    let s = n.to_string();
    let mut r = String::new();
    for (i, c) in s.chars().enumerate() {
        if i > 0 && (s.len() - i) % 3 == 0 { r.push('\u{202f}') }
        r.push(c);
    }
    r
}

// ---------- Dates ----------
pub fn maintenant() -> i64 {
    std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map_or(0, |d| d.as_millis() as i64)
}
/// `Date.parse(s) || 0`, en millisecondes. Sans fuseau, l'heure est celle du PC.
pub fn date(s: &str) -> i64 {
    use chrono::{DateTime, Local, NaiveDate, NaiveDateTime, TimeZone};
    if let Ok(d) = DateTime::parse_from_rfc3339(s) { return d.timestamp_millis(); }
    for f in ["%Y-%m-%dT%H:%M:%S%.f", "%Y-%m-%dT%H:%M"] {
        if let Ok(d) = NaiveDateTime::parse_from_str(s, f) { return Local.from_local_datetime(&d).earliest().map_or(0, |d| d.timestamp_millis()); }
    }
    for f in ["%Y-%m-%dT%H:%M:%S%.f%#z", "%Y-%m-%dT%H:%M%#z"] {
        if let Ok(d) = DateTime::parse_from_str(s, f) { return d.timestamp_millis(); }
    }
    NaiveDate::parse_from_str(s, "%Y-%m-%d").ok().and_then(|d| d.and_hms_opt(0, 0, 0)).map_or(0, |d| d.and_utc().timestamp_millis())
}
/// `mtimeMs` d'un fichier, avec ses décimales ; 0 s'il n'est pas lisible.
pub fn modifie(m: &std::fs::Metadata) -> f64 {
    m.modified().ok().and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok()).map_or(0., |d| d.as_secs() as f64 * 1000. + d.subsec_nanos() as f64 / 1e6)
}

// ---------- JSON ----------
/// Lit une ligne de journal. Un caractère coupé en deux (`\ud83d` seul), que JavaScript accepte, devient « � ».
pub fn json(ligne: &[u8]) -> Option<Value> {
    if let Ok(v) = serde_json::from_slice(ligne) { return Some(v); }
    let s = String::from_utf8_lossy(ligne);
    if let Ok(v) = serde_json::from_str(&s) { return Some(v); }
    let (b, mut r, mut i) = (s.as_bytes(), Vec::with_capacity(s.len()), 0);
    let code = |i: usize| (b.get(i) == Some(&b'\\') && b.get(i + 1) == Some(&b'u')).then(|| b.get(i + 2..i + 6).and_then(|h| u16::from_str_radix(std::str::from_utf8(h).ok()?, 16).ok())).flatten();
    while i < b.len() {
        if b[i] != b'\\' { r.push(b[i]); i += 1; continue; }
        match code(i) {
            Some(0xd800..=0xdbff) if matches!(code(i + 6), Some(0xdc00..=0xdfff)) => { r.extend(&b[i..i + 12]); i += 12; }
            Some(0xd800..=0xdfff) => { r.extend(b"\\ufffd"); i += 6; }
            _ => { r.extend(&b[i..(i + 2).min(b.len())]); i += 2; }
        }
    }
    serde_json::from_slice(&r).ok()
}
/// Lire un JSON sans s'arrêter à ce qui manque. `v["a"]["b"]` donne déjà `Null` pour un champ absent.
pub trait Lire {
    /// Le texte, ou vide si ce n'en est pas un.
    fn s(&self) -> &str;
    /// Le nombre entier, ou 0.
    fn n(&self) -> i64;
    /// La liste, ou vide si ce n'en est pas une.
    fn l(&self) -> &[Value];
    /// Vrai comme en JavaScript : ni `null`, ni `false`, ni 0, ni texte vide.
    fn vrai(&self) -> bool;
    /// `String(v)`, vide pour `null`.
    fn texte(&self) -> String;
}
impl Lire for Value {
    fn s(&self) -> &str { self.as_str().unwrap_or("") }
    fn n(&self) -> i64 { self.as_i64().or_else(|| self.as_f64().map(|x| x as i64)).unwrap_or(0) }
    fn l(&self) -> &[Value] { self.as_array().map_or(&[], |l| l) }
    fn vrai(&self) -> bool {
        match self { Value::Null => false, Value::Bool(b) => *b, Value::Number(n) => n.as_f64().is_some_and(|x| x != 0.), Value::String(s) => !s.is_empty(), _ => true }
    }
    fn texte(&self) -> String {
        match self { Value::Null => String::new(), Value::String(s) => s.clone(), v => v.to_string() }
    }
}

// ---------- Chemins ----------
/// `path.win32.basename`
pub fn nom_de(chemin: &str) -> &str {
    let c = chemin.trim_end_matches(['\\', '/']);
    let n = c.rsplit(['\\', '/']).next().unwrap_or("");
    if n.len() == 2 && n.ends_with(':') { "" } else if n.len() > 2 && n.as_bytes()[1] == b':' && n.as_bytes()[0].is_ascii_alphabetic() { &n[2..] } else { n }
}
/// `path.win32.normalize` : barres unies, « . » et « .. » résolus.
pub fn normaliser(chemin: &str) -> String {
    let s = chemin.replace('/', "\\");
    let (prefixe, reste) = if s.len() >= 2 && s.as_bytes()[1] == b':' { s.split_at(2) } else { ("", &s[..]) };
    if prefixe.is_empty() && reste.starts_with("\\\\") && !reste.starts_with("\\\\\\") {
        // un chemin réseau : le serveur et le partage ne bougent pas
        let mut m = reste[2..].splitn(3, '\\');
        let (a, b, c) = (m.next().unwrap_or(""), m.next().unwrap_or(""), m.next().unwrap_or(""));
        if !a.is_empty() && !b.is_empty() { return format!("\\\\{a}\\{b}\\{}", morceaux(c, true).join("\\")) + if c.ends_with('\\') && !c.trim_matches('\\').is_empty() { "\\" } else { "" }; }
    }
    let absolu = reste.starts_with('\\');
    let mut r = format!("{prefixe}{}{}", if absolu { "\\" } else { "" }, morceaux(reste, absolu).join("\\"));
    if reste.ends_with('\\') && !r.ends_with('\\') { r.push('\\') }
    if r.is_empty() { ".".into() } else if r == prefixe { format!("{r}.") } else { r }
}
fn morceaux(s: &str, absolu: bool) -> Vec<&str> {
    let mut l: Vec<&str> = vec![];
    for m in s.split('\\') {
        match m {
            "" | "." => {}
            ".." if l.last().is_some_and(|d| *d != "..") => { l.pop(); }
            ".." if absolu => {}
            m => l.push(m),
        }
    }
    l
}
/// `path.win32.join`
pub fn joindre(a: &str, b: &str) -> String {
    if a.is_empty() { normaliser(b) } else if b.is_empty() { normaliser(a) } else { normaliser(&format!("{a}\\{b}")) }
}
/// `path.win32.dirname`
pub fn parent(chemin: &str) -> &str {
    let c = chemin.trim_end_matches(['\\', '/']);
    match c.rfind(['\\', '/']) {
        Some(2) if c.as_bytes()[1] == b':' => &c[..3],
        Some(0) => &c[..1],
        Some(i) => &c[..i],
        None if c.len() == 2 && c.ends_with(':') => chemin,
        None => ".",
    }
}
/// `os.homedir()`
pub fn chez_moi() -> String { std::env::var("USERPROFILE").unwrap_or_default() }
/// `os.tmpdir()`
pub fn temporaire() -> String { std::env::var("TEMP").or_else(|_| std::env::var("TMP")).unwrap_or_else(|_| "C:\\Windows\\Temp".into()).trim_end_matches('\\').to_string() }

#[cfg(test)]
mod essais {
    use super::*;
    #[test]
    fn motifs_comme_en_javascript() {
        assert_eq!(motif!(r"(?<=[.!?…])\s+(?![\s»”])").coupe("Un. Deux ! « Trois. » Fin."), ["Un.", "Deux !", "« Trois. » Fin."]);
        assert_eq!(motif!(r"^(?=## \d)", "m").coupe("a\n## 1\nb\n## 2\n"), ["a\n", "## 1\nb\n", "## 2\n"]);
        assert_eq!(motif!(r"(\w)é", "").remplace("né été", |p| p.t(1).to_uppercase()), "N éT");
        assert!(motif!(r"(?<!\p{L})à toi de\b", "iu").test("C'est À toi de voir"));
    }
    #[test]
    fn textes_dates_et_json() {
        assert_eq!((longueur("a😀"), debut("a😀b", 2), fin("a😀b", 2)), (3, "a", "b"));
        assert_eq!(serrer("  a \n\t b\u{a0} "), "a b");
        assert_eq!(date("2026-12-27T10:00:00.123Z"), date("2026-12-27T11:00:00.123+01:00"));
        assert_eq!((date("non"), date("2026-12-27") % 86_400_000), (0, 0));
        assert_eq!(json(br#"{"a":"x\ud83d","b":"\ud83d\ude00\\ud83d"}"#).unwrap(), serde_json::json!({"a": "x\u{fffd}", "b": "😀\\ud83d"}));
        assert_eq!((decoder_uri("a%20%C3%A9"), decoder_uri("50%")), (Some("a é".into()), None));
        assert_eq!(milliers(1234567), "1\u{202f}234\u{202f}567");
    }
    #[test]
    fn chemins_de_windows() {
        assert_eq!(normaliser("C:/a//b/../c/./d"), "C:\\a\\c\\d");
        assert_eq!((joindre("C:\\a", "..\\b.js"), joindre("C:\\", "x")), ("C:\\b.js".into(), "C:\\x".into()));
        assert_eq!((nom_de("C:\\a\\b.js"), nom_de("a/b/"), nom_de("C:\\")), ("b.js", "b", ""));
        assert_eq!((parent("C:\\a\\b"), parent("C:\\a"), parent("a")), ("C:\\a", "C:\\", "."));
    }
}
