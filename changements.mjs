// Ce qu'un agent a changé dans un fichier pendant son dernier tour, ligne à ligne, d'après son journal et jamais d'après Git : un autre agent peut travailler dans le même dossier.
// Un fichier retouché dix fois ne montre que le résultat : chaque retouche est posée sur les précédentes, et ce qui a été défait disparaît.
const TROU = '…', AUTOUR = 3, MAX_LIGNES = 1500, MAX_LARGEUR = 1000, SANS_FIN = { s: TROU, n: Infinity }; // un trou : des lignes que le journal n'a pas montrées
const lignesDe = s => { const l = String(s ?? '').replace(/\r\n?/g, '\n').split('\n'); if (l.at(-1) === '') l.pop(); return l; };
const marquer = (l, s) => l.map(x => ({ s, x }));

// La plus courte différence entre deux suites de lignes.
export function comparer(a, b) {
  let i = 0, j = 0; while (i < a.length && i < b.length && a[i] === b[i]) i++; while (j < a.length - i && j < b.length - i && a[a.length - 1 - j] === b[b.length - 1 - j]) j++;
  const x = a.slice(i, a.length - j), y = b.slice(i, b.length - j), m = x.length, n = y.length, tete = marquer(a.slice(0, i), ' '), pied = marquer(a.slice(a.length - j), ' ');
  if (m * n > 2e6) return tete.concat(marquer(x, '-'), marquer(y, '+'), pied); // trop long à comparer : tout l'ancien, puis tout le neuf
  const L = new Uint32Array((m + 1) * (n + 1)), k = n + 1, r = [];
  for (let u = m - 1; u >= 0; u--) for (let v = n - 1; v >= 0; v--) L[u * k + v] = x[u] === y[v] ? L[(u + 1) * k + v + 1] + 1 : Math.max(L[(u + 1) * k + v], L[u * k + v + 1]);
  for (let u = 0, v = 0; u < m || v < n;) if (u < m && v < n && x[u] === y[v]) { r.push({ s: ' ', x: x[u++] }); v++; } else if (u < m && (v >= n || L[(u + 1) * k + v] >= L[u * k + v + 1])) r.push({ s: '-', x: x[u++] }); else r.push({ s: '+', x: y[v++] });
  return tete.concat(r, pied);
}

// ---------- Poser une retouche sur les précédentes ----------
const vierge = () => [SANS_FIN], touche = l => l.some(e => e.s !== TROU), entier = l => l.length > 0 && !l.some(e => e.s === TROU);
function placer(l, ligne) { // où commence cette ligne du fichier actuel ; coupe un trou s'il le faut
  let i = 0, reste = ligne - 1; while (reste > 0) { const e = l[i]; if (!e) return -1; const n = e.s === TROU ? e.n : e.s === '-' ? 0 : 1; if (n <= reste) { reste -= n; i++; } else { l.splice(i++, 1, { s: TROU, n: reste }, { s: TROU, n: e.n - reste }); reste = 0; } } return i;
}
function poser(l, debut, lignes) { // null : le fichier n'est plus celui qu'on croyait
  let i = debut; const neuf = [];
  for (const { s, x } of lignes) {
    if (s === '+') { neuf.push({ s, x }); continue; } while (l[i]?.s === '-') neuf.push(l[i++]);
    const e = l[i]; if (!e) return null;
    if (e.s === TROU) { if (e.n > 1) l[i] = { s: TROU, n: e.n - 1 }; else i++; neuf.push({ s, x }); continue; }
    if (e.x !== x) return null; i++; if (s === ' ') neuf.push(e); else if (e.s === ' ') neuf.push({ s: '-', x }); // une ligne ajoutée puis retirée : rien
  }
  return l.slice(0, debut).concat(neuf, l.slice(i));
}
const enLignes = h => h.lines.filter(x => x[0] !== '\\').map(x => ({ s: x[0] === '+' || x[0] === '-' ? x[0] : ' ', x: x.slice(1).replace(/\r$/, '') }));
function appliquer(etat, hunks) {
  let l = etat.slice(), ecart = 0; const situes = [...hunks].sort((a, b) => a.oldStart - b.oldStart).map(h => { const lignes = enLignes(h), moins = lignes.filter(x => x.s !== '+').length, ou = moins ? h.oldStart : h.newStart - ecart; ecart += lignes.filter(x => x.s !== '-').length - moins; return { ou: Math.max(1, ou), lignes }; });
  for (const { ou, lignes } of situes.reverse()) { const i = placer(l, ou); l = i < 0 ? null : poser(l, i, lignes); if (!l) return null; } // de bas en haut : les numéros du dessus restent bons
  return l;
}
function remplacer(etat, avant, apres, partout) { // sans numéro de ligne : on cherche le texte dans ce qu'on connaît, sinon le morceau se montre à part
  if (entier(etat)) { // fichier créé pendant ce tour : on le connaît tout entier
    const vus = etat.filter(e => e.s !== '-').map(e => e.x), t = vus.join('\n'), a = String(avant ?? '').replace(/\r\n?/g, '\n'), b = String(apres ?? '').replace(/\r\n?/g, '\n'); if (!a || !t.includes(a)) return null;
    return poser(etat.slice(), 0, comparer(vus, (partout ? t.split(a).join(b) : t.replace(a, () => b)).split('\n')));
  }
  const a = lignesDe(avant), lignes = comparer(a, lignesDe(apres)), places = [];
  for (let i = 0; a.length && i < etat.length; i++) { let j = i, n = 0; if (etat[i].s === '-') continue; for (; j < etat.length && n < a.length; j++) if (etat[j].s === '-') continue; else if (etat[j].x === a[n] && etat[j].s !== TROU) n++; else break; if (n === a.length) places.push(i); }
  return places.length === 1 ? poser(etat.slice(), places[0], lignes) : etat.concat(lignes, SANS_FIN);
}

// Les « @@ » de Codex, dans la forme de ceux de Claude.
export function hunksDe(diff) {
  const l = []; let h = null; for (const x of String(diff || '').split('\n')) { const m = x.match(/^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/); if (m) l.push(h = { oldStart: +m[1], newStart: +m[2], lines: [] }); else if (h) h.lines.push(x); }
  if (h?.lines.at(-1) === '') h.lines.pop(); return l;
}

// ---------- Le résultat ----------
function blocsDe(l) { // les changements, trois lignes autour, numéros compris quand on les connaît
  const net = [], blocs = []; let ancien = 1, neuf = 1, bloc = [], fin = -1;
  for (let i = 0; i < l.length;) { if (!/[-+]/.test(l[i].s)) { net.push(l[i++]); continue; } let j = i; while (j < l.length && /[-+]/.test(l[j].s)) j++; const b = l.slice(i, j); for (const e of comparer(b.filter(e => e.s === '-').map(e => e.x), b.filter(e => e.s === '+').map(e => e.x))) net.push(e); i = j; }
  const pres = new Uint8Array(net.length); for (let i = 0; i < net.length; i++) if (/[-+]/.test(net[i].s)) for (let d = 0; d <= AUTOUR; d++) for (const j of [i - d, i + d]) if (net[j]) pres[j] = 1;
  net.forEach((e, i) => {
    if (e.s === TROU) { ancien += e.n; neuf += e.n; return; }
    if (pres[i]) { if (fin !== i - 1 || !bloc.length) blocs.push(bloc = []); bloc.push([e.s, e.x.length > MAX_LARGEUR ? e.x.slice(0, MAX_LARGEUR) + '…' : e.x, e.s === '+' || ancien === Infinity ? 0 : ancien, e.s === '-' || neuf === Infinity ? 0 : neuf]); fin = i; }
    if (e.s !== '+') ancien++; if (e.s !== '-') neuf++;
  });
  return blocs;
}
// suite : ce que le journal dit de chaque retouche, dans l'ordre. { hunks }, { morceaux : [[avant, après, partout]] }, { contenu, reecrit }, { efface }, { deplace } ou { inconnu, compte }.
export function resultat(suite) { // { parties : [[bloc]], plus, moins, reste, notes, cache }
  const notes = new Set(), cache = { plus: 0, moins: 0 }; let parties = [vierge()]; // cache : les lignes changées dont le journal ne garde que le nombre
  const suivante = l => { if (touche(parties.at(-1))) parties.push(l); else parties[parties.length - 1] = l; };
  for (const g of [...suite].sort((a, b) => a.t - b.t)) {
    const ici = parties.at(-1);
    if (g.inconnu) { notes.add('inconnu'); cache.plus += g.compte?.added || 0; cache.moins += g.compte?.removed || 0; suivante(vierge()); }
    else if (g.deplace) notes.add('deplace');
    else if ('efface' in g) { if (g.efface === null) notes.add('efface'); parties = [marquer(lignesDe(g.efface), '-')]; }
    else if ('contenu' in g) { const l = marquer(lignesDe(g.contenu), '+'); if (g.reecrit) notes.add('reecrit'); if (entier(ici) && ici.every(e => e.s === '+')) parties[parties.length - 1] = l; else suivante(l); }
    else if (g.hunks) { const l = appliquer(ici, g.hunks); if (l) parties[parties.length - 1] = l; else { notes.add('autre'); suivante(appliquer(vierge(), g.hunks)); } }
    else for (const [a, b, partout] of g.morceaux || []) { const l = remplacer(parties.at(-1), a, b, partout); if (partout) notes.add('partout'); if (l) parties[parties.length - 1] = l; else { notes.add('autre'); suivante(remplacer(vierge(), a, b)); } }
  }
  const compte = s => vues.flat(2).filter(x => x[0] === s).length, vues = parties.map(blocsDe).filter(p => p.length), plus = compte('+'), moins = compte('-'); let place = MAX_LIGNES, reste = 0;
  for (const p of vues) for (let i = 0; i < p.length; i++) { const n = p[i].length; if (n > place) { reste += n - place; p[i] = p[i].slice(0, place); } place = Math.max(0, place - n); }
  return { parties: vues.map(p => p.filter(b => b.length)).filter(p => p.length), plus, moins, reste, notes: [...notes], cache };
}
