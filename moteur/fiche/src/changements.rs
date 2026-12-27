//! Ce qu'un agent a changé dans un fichier pendant son dernier tour, ligne à ligne, d'après son journal et jamais d'après Git : un autre agent peut travailler dans le même dossier.
//! Un fichier retouché dix fois ne montre que le résultat : chaque retouche est posée sur les précédentes, et ce qui a été défait disparaît.
use serde_json::{Value, json};
use socle::js::{Lire, debut, longueur};
use socle::motif;
use std::rc::Rc;

const AUTOUR: usize = 3;
const MAX_LIGNES: usize = 1500;
const MAX_LARGEUR: usize = 1000;

/// Une ligne connue, avec son signe (« + », « - » ou une espace), ou un trou : des lignes que le journal n'a pas montrées. Le dernier trou est infini.
#[derive(Clone, Debug, PartialEq)]
pub enum Ligne {
    Vue(char, Rc<str>),
    Trou(f64),
}
use Ligne::{Trou, Vue};
const SANS_FIN: Ligne = Trou(f64::INFINITY);
impl Ligne {
    /// Le signe ; « … » pour un trou.
    pub fn signe(&self) -> char {
        if let Vue(s, _) = self { *s } else { '…' }
    }
    fn change(&self) -> bool { matches!(self, Vue('+' | '-', _)) }
}

/// Un morceau de différence : `lignes` garde les signes en tête.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Hunk { pub ancien: i64, pub neuf: i64, pub lignes: Vec<String> }
/// Ce que le journal dit d'une retouche.
#[derive(Clone, Debug, PartialEq)]
pub enum Geste {
    Hunks(Vec<Hunk>),
    /// Avant, après, partout.
    Morceaux(Vec<(String, String, bool)>),
    Contenu { texte: String, reecrit: bool },
    /// Le contenu perdu, si le journal l'a gardé.
    Efface(Option<String>),
    Deplace,
    /// Un script est passé par là : au mieux, le compte des lignes.
    Inconnu { plus: i64, moins: i64 },
}
#[derive(Clone, Debug, PartialEq)]
pub struct Retouche { pub t: i64, pub geste: Geste }

fn unies(s: &str) -> String { s.replace("\r\n", "\n").replace('\r', "\n") }
fn lignes_de(s: &str) -> Vec<Rc<str>> {
    let mut l: Vec<Rc<str>> = unies(s).split('\n').map(Rc::from).collect();
    if l.last().is_some_and(|x| x.is_empty()) { l.pop(); }
    l
}
fn marquer(l: &[Rc<str>], s: char) -> impl Iterator<Item = Ligne> { l.iter().map(move |x| Vue(s, x.clone())) }

/// La plus courte différence entre deux suites de lignes.
pub fn comparer(a: &[Rc<str>], b: &[Rc<str>]) -> Vec<Ligne> {
    let court = a.len().min(b.len());
    let i = (0..court).take_while(|&i| a[i] == b[i]).count();
    let j = (0..court - i).take_while(|&j| a[a.len() - 1 - j] == b[b.len() - 1 - j]).count();
    let (x, y) = (&a[i..a.len() - j], &b[i..b.len() - j]);
    let (m, n) = (x.len(), y.len());
    let mut r: Vec<Ligne> = marquer(&a[..i], ' ').collect();
    if m * n > 2_000_000 { // trop long à comparer : tout l'ancien, puis tout le neuf
        r.extend(marquer(x, '-').chain(marquer(y, '+')));
    } else {
        let k = n + 1;
        let mut l = vec![0u32; (m + 1) * k];
        for u in (0..m).rev() { for v in (0..n).rev() { l[u * k + v] = if x[u] == y[v] { l[(u + 1) * k + v + 1] + 1 } else { l[(u + 1) * k + v].max(l[u * k + v + 1]) }; } }
        let (mut u, mut v) = (0, 0);
        while u < m || v < n {
            if u < m && v < n && x[u] == y[v] { r.push(Vue(' ', x[u].clone())); u += 1; v += 1; }
            else if u < m && (v >= n || l[(u + 1) * k + v] >= l[u * k + v + 1]) { r.push(Vue('-', x[u].clone())); u += 1; }
            else { r.push(Vue('+', y[v].clone())); v += 1; }
        }
    }
    r.extend(marquer(&a[a.len() - j..], ' '));
    r
}

// ---------- Poser une retouche sur les précédentes ----------
fn touche(l: &[Ligne]) -> bool { l.iter().any(|e| matches!(e, Vue(..))) }
fn entier(l: &[Ligne]) -> bool { !l.is_empty() && l.iter().all(|e| matches!(e, Vue(..))) }
fn placer(l: &mut Vec<Ligne>, ligne: i64) -> Option<usize> { // où commence cette ligne du fichier actuel ; coupe un trou s'il le faut
    let (mut i, mut reste) = (0, (ligne - 1) as f64);
    while reste > 0. {
        let n = match l.get(i)? { Trou(n) => *n, Vue('-', _) => 0., _ => 1. };
        if n <= reste { reste -= n; } else { l.splice(i..=i, [Trou(reste), Trou(n - reste)]); reste = 0.; }
        i += 1;
    }
    Some(i)
}
fn poser(mut l: Vec<Ligne>, debut: usize, lignes: &[Ligne]) -> Option<Vec<Ligne>> { // rien : le fichier n'est plus celui qu'on croyait
    let (mut i, mut neuf) = (debut, vec![]);
    for ligne in lignes {
        let Vue(s, x) = ligne else { continue };
        if *s == '+' { neuf.push(ligne.clone()); continue; }
        while let Some(e @ Vue('-', _)) = l.get(i) { neuf.push(e.clone()); i += 1; }
        match l.get_mut(i)? {
            Trou(n) => { if *n > 1. { *n -= 1.; } else { i += 1; } neuf.push(ligne.clone()); }
            Vue(_, vu) if vu != x => return None,
            e => {
                if *s == ' ' { neuf.push(e.clone()); } else if e.signe() == ' ' { neuf.push(ligne.clone()); } // une ligne ajoutée puis retirée : rien
                i += 1;
            }
        }
    }
    l.splice(debut..i, neuf);
    Some(l)
}
fn en_lignes(h: &Hunk) -> Vec<Ligne> {
    h.lignes.iter().filter(|x| !x.starts_with('\\')).map(|x| {
        let mut c = x.chars();
        let s = c.next().filter(|s| matches!(s, '+' | '-')).unwrap_or(' ');
        let x = c.as_str();
        Vue(s, x.strip_suffix('\r').unwrap_or(x).into())
    }).collect()
}
fn appliquer(etat: &[Ligne], hunks: &[Hunk]) -> Option<Vec<Ligne>> {
    let mut hunks: Vec<&Hunk> = hunks.iter().collect();
    hunks.sort_by_key(|h| h.ancien);
    let mut ecart = 0;
    let situes: Vec<(i64, Vec<Ligne>)> = hunks.into_iter().map(|h| {
        let lignes = en_lignes(h);
        let compte = |sauf| lignes.iter().filter(|x| x.signe() != sauf).count() as i64;
        let (moins, plus) = (compte('+'), compte('-'));
        let ou = if moins > 0 { h.ancien } else { h.neuf - ecart };
        ecart += plus - moins;
        (ou.max(1), lignes)
    }).collect();
    let mut l = etat.to_vec();
    for (ou, lignes) in situes.iter().rev() { // de bas en haut : les numéros du dessus restent bons
        let i = placer(&mut l, *ou)?;
        l = poser(l, i, lignes)?;
    }
    Some(l)
}
fn remplacer(etat: &[Ligne], avant: &str, apres: &str, partout: bool) -> Option<Vec<Ligne>> { // sans numéro de ligne : on cherche le texte dans ce qu'on connaît, sinon le morceau se montre à part
    if entier(etat) { // fichier créé pendant ce tour : on le connaît tout entier
        let vus: Vec<Rc<str>> = etat.iter().filter_map(|e| if let Vue(' ' | '+', x) = e { Some(x.clone()) } else { None }).collect();
        let (t, a, b) = (vus.join("\n"), unies(avant), unies(apres));
        if a.is_empty() || !t.contains(&a) { return None; }
        let t = if partout { t.replace(&a, &b) } else { t.replacen(&a, &b, 1) };
        return poser(etat.to_vec(), 0, &comparer(&vus, &t.split('\n').map(Rc::from).collect::<Vec<_>>()));
    }
    let a = lignes_de(avant);
    let lignes = comparer(&a, &lignes_de(apres));
    let mut places = vec![];
    for i in 0..if a.is_empty() { 0 } else { etat.len() } {
        if etat[i].signe() == '-' { continue; }
        let mut n = 0;
        for e in &etat[i..] {
            match e { _ if n == a.len() => break, Vue('-', _) => {} Vue(_, x) if *x == a[n] => n += 1, _ => break }
        }
        if n == a.len() { places.push(i); }
    }
    if let [place] = places[..] { return poser(etat.to_vec(), place, &lignes); }
    Some(etat.iter().cloned().chain(lignes).chain([SANS_FIN]).collect())
}

/// Les « @@ » de Codex, dans la forme de ceux de Claude.
pub fn hunks_de(diff: &str) -> Vec<Hunk> {
    let mut l: Vec<Hunk> = vec![];
    for x in diff.split('\n') {
        if let Some(m) = x.starts_with("@@").then(|| motif!(r"^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@").trouve(x)).flatten() {
            l.push(Hunk { ancien: m.t(1).parse().unwrap_or(0), neuf: m.t(2).parse().unwrap_or(0), lignes: vec![] });
        } else if let Some(h) = l.last_mut() { h.lignes.push(x.into()); }
    }
    if let Some(h) = l.last_mut() { h.lignes.pop_if(|x| x.is_empty()); }
    l
}
/// Un `structuredPatch` de Claude.
pub fn hunks_claude(v: &[Value]) -> Vec<Hunk> {
    v.iter().map(|h| Hunk { ancien: h["oldStart"].n(), neuf: h["newStart"].n(), lignes: h["lines"].l().iter().map(|x| x.s().to_string()).collect() }).collect()
}

// ---------- Le résultat ----------
type Bloc = Vec<(char, Rc<str>, i64, i64)>;
fn blocs_de(l: &[Ligne]) -> Vec<Bloc> { // les changements, trois lignes autour, numéros compris quand on les connaît
    let mut net: Vec<Ligne> = vec![];
    for b in l.chunk_by(|a, b| a.change() == b.change()) {
        if !b[0].change() { net.extend_from_slice(b); continue; }
        let cote = |c| b.iter().filter_map(|e| if let Vue(s, x) = e { (*s == c).then(|| x.clone()) } else { None }).collect::<Vec<_>>();
        net.extend(comparer(&cote('-'), &cote('+')));
    }
    let mut pres = vec![false; net.len()];
    for i in (0..net.len()).filter(|&i| net[i].change()) { pres[i.saturating_sub(AUTOUR)..(i + AUTOUR + 1).min(net.len())].fill(true); }
    let (mut blocs, mut ancien, mut neuf, mut fin): (Vec<Bloc>, f64, f64, Option<usize>) = (vec![], 1., 1., None);
    let numero = |n: f64, sans: bool| if sans || n.is_infinite() { 0 } else { n as i64 };
    for (i, e) in net.iter().enumerate() {
        let (s, x) = match e { Trou(n) => { ancien += n; neuf += n; continue; } Vue(s, x) => (*s, x) };
        if pres[i] {
            if fin.is_none_or(|f| f + 1 != i) { blocs.push(vec![]); }
            let x = if longueur(x) > MAX_LARGEUR { format!("{}…", debut(x, MAX_LARGEUR)).into() } else { x.clone() };
            if let Some(b) = blocs.last_mut() { b.push((s, x, numero(ancien, s == '+'), numero(neuf, s == '-'))); }
            fin = Some(i);
        }
        if s != '+' { ancien += 1.; }
        if s != '-' { neuf += 1.; }
    }
    blocs
}
/// `suite` : ce que le journal dit de chaque retouche, dans l'ordre -> `{ parties : [[bloc]], plus, moins, reste, notes, cache }`, un bloc étant une liste de `[signe, texte, ancien numéro, nouveau numéro]`.
pub fn resultat(suite: &[&Retouche]) -> Value {
    let vierge = || vec![SANS_FIN];
    let (mut notes, mut parties): (Vec<&str>, Vec<Vec<Ligne>>) = (vec![], vec![vierge()]);
    let mut cache = (0, 0); // les lignes changées dont le journal ne garde que le nombre
    fn noter<'a>(notes: &mut Vec<&'a str>, n: &'a str) { if !notes.contains(&n) { notes.push(n); } }
    fn ici(p: &mut Vec<Vec<Ligne>>, l: Vec<Ligne>) { p.pop(); p.push(l); }
    fn suivante(p: &mut Vec<Vec<Ligne>>, l: Vec<Ligne>) { if p.last().is_some_and(|d| touche(d)) { p.push(l); } else { ici(p, l); } }
    let mut suite = suite.to_vec();
    suite.sort_by_key(|g| g.t);
    for g in suite {
        let actuel = parties.last().map_or(&[][..], |l| l);
        match &g.geste {
            Geste::Inconnu { plus, moins } => { noter(&mut notes, "inconnu"); cache.0 += plus; cache.1 += moins; suivante(&mut parties, vierge()); }
            Geste::Deplace => noter(&mut notes, "deplace"),
            Geste::Efface(contenu) => { if contenu.is_none() { noter(&mut notes, "efface"); } parties = vec![marquer(&lignes_de(contenu.as_deref().unwrap_or("")), '-').collect()]; }
            Geste::Contenu { texte, reecrit } => {
                let l = marquer(&lignes_de(texte), '+').collect();
                if *reecrit { noter(&mut notes, "reecrit"); }
                if entier(actuel) && actuel.iter().all(|e| e.signe() == '+') { ici(&mut parties, l); } else { suivante(&mut parties, l); }
            }
            Geste::Hunks(h) => match appliquer(actuel, h) {
                Some(l) => ici(&mut parties, l),
                None => { noter(&mut notes, "autre"); suivante(&mut parties, appliquer(&vierge(), h).unwrap_or_else(vierge)); }
            },
            Geste::Morceaux(m) => for (a, b, partout) in m {
                let l = remplacer(parties.last().map_or(&[][..], |l| l), a, b, *partout);
                if *partout { noter(&mut notes, "partout"); }
                match l {
                    Some(l) => ici(&mut parties, l),
                    None => { noter(&mut notes, "autre"); suivante(&mut parties, remplacer(&vierge(), a, b, false).unwrap_or_else(vierge)); }
                }
            },
        }
    }
    let mut vues: Vec<Vec<Bloc>> = parties.iter().map(|p| blocs_de(p)).collect();
    let compte = |s| vues.iter().flatten().flatten().filter(|x| x.0 == s).count();
    let (plus, moins) = (compte('+'), compte('-'));
    let (mut place, mut reste) = (MAX_LIGNES, 0);
    for b in vues.iter_mut().flatten() {
        let n = b.len();
        reste += n.saturating_sub(place);
        b.truncate(place);
        place = place.saturating_sub(n);
    }
    vues.iter_mut().for_each(|p| p.retain(|b| !b.is_empty()));
    vues.retain(|p| !p.is_empty());
    let parties: Vec<Vec<Vec<Value>>> = vues.iter().map(|p| p.iter().map(|b| b.iter().map(|(s, x, a, n)| json!([s, &**x, a, n])).collect()).collect()).collect();
    json!({ "parties": parties, "plus": plus, "moins": moins, "reste": reste, "notes": notes, "cache": { "plus": cache.0, "moins": cache.1 } })
}
