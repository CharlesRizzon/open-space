'use strict';
// ---------- Mode Jeu : les sorts ----------
// La couleur dit ce que fait l'agent (LUEURS, dans jeu.js). La forme dit sa classe : le mage tire un projectile, le guerrier lance des lames, le savant invoque sous sa cible.
// L'arme fait la puissance, de 1 à 3 : la taille, le nombre, puis un effet de plus.
const CLASSES = {
  mage: ['Mage', 'Il tire de loin, droit sur sa cible.', { feu: 'Boule de feu', foudre: 'Éclair', givre: 'Éclats de givre', rune: 'Tresse de runes', seve: 'Liane', lame: 'Lame de vent' }],
  guerrier: ['Guerrier', 'Il fend l’air : ses lames volent et tranchent.', { feu: 'Taille ardente', foudre: 'Taille d’orage', givre: 'Taille glacée', rune: 'Taille runique', seve: 'Taille d’épines', lame: 'Lames croisées' }],
  savant: ['Savant', 'Il ouvre son grimoire : tout surgit sous la cible.', { feu: 'Geyser de flammes', foudre: 'Orage', givre: 'Cristaux', rune: 'Constellation', seve: 'Floraison', lame: 'Pluie de lames' }],
};
const ELAN = 1500, TEMPS = 200, COUPS = 5, reprise = id => 2700 + hash(id) % 1200; // il prend son élan (image -1), puis le sort part en cinq images
const TAILLE_SORT = [0, .72, 1, 1.4];
const nuage = (x, y, s, k) => dans(x, y, () => { g.scale(s, s); forme(amas([[-44, 0, 34, 24], [0, -16, 42, 34], [44, 0, 34, 24], [0, 8, 62, 20]]), melange(k, '#ffffff', .3), melange(k, '#0b0820', .35), -6, -7); });
const fleur = (x, y, r, k) => { for (let i = 0; i < 5; i++) { const a = i * 1.257 - 1.57; plein(rond(x + Math.cos(a) * r * .62, y + Math.sin(a) * r * .62, r * .5), k); } plein(rond(x, y, r * .34), '#fff6d0'); };
// Un petit morceau de l'élément : flamme, étincelle, éclat, étoile, feuille ou reflet.
function motif(genre, x, y, r, a = 0) { dans(x, y, () => { g.rotate(a);
  if (genre === 'feu') { plein(`M${r * 1.5} 0 Q${r * .2} ${-r} ${-r * 1.4} 0 Q${r * .2} ${r} ${r * 1.5} 0Z`, '#ff7a2a'); plein(rond(r * .4, 0, r * .5, r * .4), '#ffe08a'); }
  else if (genre === 'foudre') vif(`M${-r * 1.4} ${-r * .3} L${-r * .2} ${r * .5} L${r * .1} ${-r * .5} L${r * 1.4} ${r * .3}`, LUEURS.foudre, r * .32, .8);
  else if (genre === 'givre') { plein(`M${r * 1.6} 0 L0 ${-r * .55} L${-r} 0 L0 ${r * .55}Z`, '#eaf6ff'); plein(`M${r * 1.6} 0 L0 ${r * .55} L${-r} 0Z`, '#7fb0ff'); }
  else if (genre === 'rune') { eclaire(0, 0, r * 2, LUEURS.rune, .7); plein(etoile(0, 0, r, 4, .36), '#fff'); }
  else if (genre === 'seve') { plein(rond(0, -r * .3, r, r * .5, -.5), '#8dffb9'); plein(rond(r * .3, r * .5, r * .8, r * .4, .5), '#3fc98a'); }
  else plein(`M${-r * 1.6} 0 Q0 ${-r * .3} ${r * 1.6} 0 Q0 ${r * .3} ${-r * 1.6} 0Z`, '#ffffff');
}); }
// de 0,0, le bout de l'arme, au champignon en u,v. o : { classe, n : la puissance, sol : [x, y, z], le pied du champignon et sa grosseur }.
function sort(genre, u, v, f, o = {}) {
  const { classe = 'mage', n = 2, sol = [u, v + 70, 1] } = o, k = LUEURS[genre] === '#ffffff' ? '#cfe0ff' : LUEURS[genre], E = TAILLE_SORT[n], L = Math.hypot(u, v) || 1, an = Math.atan2(v, u), al = (c, m) => hash([genre, f, c].join()) % m;
  const c = { genre, u, v, f, n, k, E, L, an, al, sol, pt: (t, e = 0) => [u * t - v / L * e, v * t + u / L * e], fin: Math.min(1, [.34, .68, 1, 1, 1][f]), trait: l => 'M' + l.map(z => z.join(' ')).join(' L') };
  if (f < 0) return SORTS_CHARGE[classe](c); SORTS_CLASSE[classe](c);
  if (f > 1) { const q = f - 2; eclaire(u, v, [90, 105, 70][q] * E, k, [.9, .7, .35][q]); for (let i = 0; i < 6 + n * 2; i++) { const a = i * 6.283 / (6 + n * 2) + .2, r = (14 + q * 16) * E, R = (26 + q * 18 + i % 3 * 12) * E; ligne(`M${u + Math.cos(a) * r} ${v + Math.sin(a) * r} L${u + Math.cos(a) * R} ${v + Math.sin(a) * R}`, 4 - q, i % 2 ? '#fff' : k); } }
}
const cercleMagique = ({ sol: [x, y, z], k, E, n }, part = 1) => dans(x, y, () => { const r = 96 * z * (.8 + E * .25); g.scale(1, .4); g.globalAlpha *= part; eclaire(0, 0, r * 1.3, k, .55); vif(rond(0, 0, r), k, 5, .9); vif(rond(0, 0, r * .78), k, 2.6, .7); if (n > 1) for (const s of [1, -1]) ligne(etoile(0, 0, s * r * .76, 3, .5), 3, k); if (n > 2) for (let i = 0; i < 8; i++) plein(etoile(Math.cos(i * .785) * r * 1.14, Math.sin(i * .785) * r * 1.14, 10, 4, .36), '#fff'); });
// L'élan : l'orbe du mage grossit, la lame du guerrier s'embrase, le cercle du savant s'ouvre déjà sous sa cible.
const SORTS_CHARGE = {
  mage({ k, E, genre, n }) { eclaire(0, 0, 70 * E, k, .9); vif(rond(0, 0, 30 * E, 11 * E, -.4), k, 3, .9); plein(rond(0, 0, 11 * E), '#fff'); for (let i = 0; i < 2 + n; i++) { const a = i * 6.283 / (2 + n); motif(genre, Math.cos(a) * 42 * E, Math.sin(a) * 30 * E, 7 * E, a + 1.57); } },
  guerrier({ k, E, genre, n }) { eclaire(0, 20, 64 * E, k, .8); for (let i = 0; i < 2 + n * 2; i++) motif(genre, (i % 2 ? 1 : -1) * (10 + i * 3), 74 - i * 22, 7 * E, -1.57); plein(etoile(0, -4, 20 * E, 4, .25), '#fff'); },
  savant(c) { cercleMagique(c, .6); const { k, genre, E } = c; eclaire(0, 0, 46 * E, k, .7); for (let i = 0; i < 4; i++) motif(genre, Math.sin(i * 2) * 20, -i * 17, 7 * E, -1.57); },
};
const SORTS_CLASSE = {
  mage({ genre, u, v, f, n, k, E, L, an, al, pt, fin, trait }) {
    if (f > 3) return;
    if (genre === 'foudre') for (let s = 1; s <= n; s++) { const m = Math.max(5, Math.round(L / 34)), l = [[0, 0]]; for (let i = 1; i < m; i++) l.push(pt(i / m, (al('z' + s + i, 100) / 50 - 1) * 24 * s)); vif(trait([...l, [u, v]]), k, (s > 1 ? 4 : 7) * E, s > 1 ? .7 : 1); }
    if (genre === 'feu' && f < 3) for (const [d, e, z] of [[0, 0, 1], ...(n > 2 ? [[-.16, -44, .5], [-.2, 40, .5]] : [])]) {
      const w = Math.max(.05, fin + d), y = t => e * (1.2 - t) - 14 * Math.sin(t * 3), [m, q] = pt(w, y(w)), r = Math.min(40, L * .14 + 14) * E * z; g.save(); if (!CLAIR) g.globalCompositeOperation = 'lighter'; for (let i = 14; i > 0; i--) { const t = w * (1 - i / 15); plein(rond(...pt(t, y(t)), r * (1 - i / 16)), i % 2 ? '#ff5a28' : '#ff9d3a', .16); } g.restore();
      eclaire(m, q, r * 2.6, k, .9); forme(rond(m, q, r, r * .9, an), '#ffd98a', '#ff6a2a', Math.cos(an) * r * .4, Math.sin(an) * r * .4); plein(rond(m + Math.cos(an) * r * .3, q + Math.sin(an) * r * .3, r * .42), '#fff7dd'); for (let i = 0; i < 4 + n * 3; i++) plein(rond(...pt(w * al('t' + i + e, 100) / 100, al('e' + i + e, 60) - 30), 2 + i % 3 * 1.6), i % 2 ? '#ffd98a' : '#ff9d3a'); }
    if (genre === 'givre') for (const [d, e, s] of [[0, -8, 1.1], [-.22, 20, .85], [-.4, -26, .7], [-.12, -30, .7], [-.3, 44, .8], [-.06, 38, .7], [-.34, -54, .8]].slice(0, n * 2 + (n > 2))) { const t = fin + d; if (t < 0) continue; const [p, q] = pt(t, e * (1.1 - t)); eclaire(p, q, 40 * s * E, k, .7); ligne(`M${pt(Math.max(0, t - .16), e).join(' ')} L${p} ${q}`, 3, '#cfe6ff'); dans(p, q, () => { g.rotate(an); g.scale(s * E, s * E); plein('M34 0 L-4 -11 L-30 0 L-4 11Z', '#eaf6ff'); plein('M34 0 L-4 11 L-30 0Z', '#7fb0ff'); }); }
    if (genre === 'rune') { for (const [s, c] of [[1, k], [-1, ROSE]]) vif(trait(Array.from({ length: 27 }, (_, i) => { const t = i / 26 * fin; return pt(t, s * Math.sin(t * 13 - f * 1.3) * 20 * E * Math.sin(t * 3.14)); })), c, 4.5 * E, .9); for (let i = 1; i < n * 2; i++) motif('rune', ...pt(fin * i / (n * 2), (i % 2 ? 30 : -30) * E), 8 * E); }
    if (genre === 'seve') for (const s of n > 2 ? [1, -1] : [1]) { const l = Array.from({ length: 25 }, (_, i) => { const t = i / 24 * fin; return pt(t, s * Math.sin(t * 9) * 26 * E * (1 - t * .4)); }); vif(trait(l), k, 6 * E, .9); for (const i of [4, 9, 14, 19]) { const [a, b] = l[i]; plein(rond(a + 8, b - 10, 11 * E, 5.5 * E, -.7), '#8dffb9'); plein(rond(a - 8, b + 8, 11 * E, 5.5 * E, -.7), '#3fc98a'); } if (n > 1 && f > 1) fleur(...l[24], 20 * E, s > 0 ? '#ffb3dd' : '#fff0a8'); }
    if (genre === 'lame' && f < 3) for (let i = 0; i < n; i++) { const t = fin - i * .2; if (t > 0) dans(...pt(t, i % 2 ? 16 : -10 * (i > 1)), () => { g.rotate(an); g.scale(E * (1 - i * .2), E * (1 - i * .2)); vif('M-14 -40 Q30 0 -14 40', '#ffffff', 6, 1); vif('M-40 -24 Q-6 0 -40 24', '#cfe0ff', 3, .7); }); }
  },
  // De grands croissants pleins, de la couleur de l'élément, qui laissent leur entaille sur la cible.
  guerrier({ genre, u, v, f, n, k, E, an, al, pt, fin }) {
    const croissant = (x, y, r, a, e, alpha = 1) => dans(x, y, () => { g.rotate(a); g.scale(1, e); g.globalAlpha *= alpha; const d = `M${-r * .5} ${-r} Q${r * 1.15} 0 ${-r * .5} ${r} Q${r * .42} 0 ${-r * .5} ${-r}Z`; eclaire(0, 0, r * 1.3, k, .7); plein(d, k); plein(`M${-r * .4} ${-r * .82} Q${r * 1.05} 0 ${-r * .4} ${r * .82} Q${r * .62} 0 ${-r * .4} ${-r * .82}Z`, '#ffffff', .85); });
    if (f < 3) for (let i = 0; i < n; i++) { const t = fin - i * .24; if (t <= .08) continue; croissant(...pt(t, [0, -20, 22][i]), (74 - i * 12) * E, an, [1, -.86, .86][i], 1 - i * .16); for (let j = 1; j < 5; j++) motif(genre, ...pt(Math.max(0, t - j * .09), (al('m' + i + j, 100) - 50) * E), (13 - j * 1.6) * E, an); }
    if (f > 1) { const w = [15, 11, 6][f - 2] * E, r = (88 + (f - 2) * 16) * E; for (const a of [-.75, .75, 0].slice(0, n)) dans(u, v, () => { g.rotate(a + (n === 1 ? 0 : .02)); g.globalAlpha *= [1, .85, .45][f - 2]; plein(`M${-r} 0 Q0 ${-w} ${r} 0 Q0 ${w} ${-r} 0Z`, k); plein(`M${-r * .86} 0 Q0 ${-w * .5} ${r * .86} 0 Q0 ${w * .5} ${-r * .86} 0Z`, '#ffffff'); }); for (let i = 0; i < 3 + n * 2; i++) { const a = i * 6.283 / (3 + n * 2) + .5, R = (52 + (f - 2) * 26) * E; motif(genre, u + Math.cos(a) * R, v + Math.sin(a) * R, (12 - (f - 2) * 3) * E, a); } }
  },
  // Rien ne traverse la clairière : un cercle s'ouvre au pied du champignon, puis l'élément surgit ou tombe du ciel.
  savant(c) {
    const { genre, f, n, k, E, sol: [x, y, z], al } = c, H = 165 * z, R = 92 * z, w = [.35, .75, 1, 1, .6][f], autour = (m, d = 0) => Array.from({ length: m }, (_, i) => { const a = d + (i + .5) / m * Math.PI; return [x + Math.cos(a) * R * 1.02, y + Math.sin(a) * R * .36]; }); // devant et sur les côtés de la cible
    cercleMagique(c, f > 3 ? .5 : 1); g.save(); if (f > 3) g.globalAlpha *= .55;
    if (genre === 'feu') for (const [i, [a, b]] of autour(n * 2 + 1).entries()) { eclaire(a, b - 50 * w, 70 * E * z, k, .5); flamme(a, b, (34 + n * 8) * z, (70 + n * 34 - Math.abs(i - n) * 6) * z * w, f, i); }
    if (genre === 'foudre') { const h = y - H - 95 * E * z; for (let s = 0; s < n * 2 - 1 && f > 0; s++) { const a = x + (s - n + 1) * 46 * z, b = y - (s === n - 1 ? H * .85 : 10); let d = `M${a} ${h}`; for (let i = 1; i < 6; i++) d += ` L${a + (al('o' + s + i, 100) / 50 - 1) * 20 * z} ${h + (b - h) * i / 6}`; vif(d + ` L${a} ${b}`, k, (s === n - 1 ? 8 : 5) * z, 1); } nuage(x, h, 1.05 * E * z * (.7 + w * .3), '#6a5cb0'); }
    if (genre === 'givre') for (const [i, [a, b]] of autour(n * 2 + 1).entries()) eclat(a, b, (64 + n * 26 + i % 2 * 30) * z * w, (13 + n * 3) * z, k);
    if (genre === 'rune') { const l = Array.from({ length: 3 + n * 2 }, (_, i) => { const m = 3 + n * 2, a = i / m * 6.283 + f * .25; return [x + Math.cos(a) * R * (i % 2 ? 1.2 : .8), y - H - 34 * z + Math.sin(a) * 48 * z]; }); vif('M' + l.map(q => q.join(' ')).join(' L') + 'Z', k, 3.6, .9); for (const [i, q] of l.entries()) { if (f > 1 && i % 2) { g.save(); g.globalAlpha *= .5; ligne(`M${q[0]} ${q[1]} L${x + (q[0] - x) * .4} ${y - H * .55}`, 6 * E, k); g.restore(); } motif('rune', ...q, (12 + i % 2 * 5) * E * z); } }
    if (genre === 'seve') for (const [i, [a, b]] of autour(n * 2 + 1).entries()) { const h = (52 + n * 24 + i % 2 * 26) * z * w, s = a < x ? -1 : 1; vif(`M${a} ${b} q${s * 26 * z} ${-h * .4} 0 ${-h}`, k, 5 * z, .8); plein(rond(a + s * 16 * z, b - h * .5, 14 * z, 7 * z, -.6 * s), '#8dffb9'); if (f > 0) fleur(a, b - h, (13 + n * 4) * z * w, ['#ffb3dd', '#fff0a8', '#cbb8ff', '#ff8fc0'][i % 4]); }
    if (genre === 'lame') for (const [i, [a, b]] of autour(n * 2 + 1).entries()) { const h = (1 - [.2, .7, 1, 1, 1][f]) * 260 * z; dans(a, b - h - 40 * z, () => { g.scale(z * .8 * E, z * .8 * E); eclaire(0, 0, 60, k, .5); plein('M-9 -78 H9 L10 24 L0 48 L-10 24Z', '#ffffff'); plein('M1 -78 H9 L10 24 L0 48Z', '#9fb6ee'); ligne('M-22 -78 H22 M0 -80 V-104', 8, DORE); if (h) ligne('M-14 -120 V-190 M14 -110 V-160', 3, k); }); }
    g.restore();
  },
};
const imageSort = (genre, u, v, f, o) => { const m = 190, [a, b] = o.sol, x0 = Math.min(0, u, a) - m, x1 = Math.max(0, u, a) + m, y0 = Math.min(0, v, o.classe === 'savant' ? b - 330 * o.sol[2] : 0) - m, y1 = Math.max(0, v, b) + 120; return image(['vifsort', genre, u, v, f, o.classe, o.n, ...o.sol].join('|'), x1 - x0, y1 - y0, -x0, -y0, () => sort(genre, u, v, f, o)); };
const GESTE_SORT = { mage: () => 'vise', guerrier: f => f > 0 ? 'frappe' : 'leve', savant: () => 'leve' }, gesteSort = (classe, f) => f < 0 ? 'leve' : GESTE_SORT[classe](f);
// D'où part son sort, en pixels depuis ses pieds, et vers quoi : le flanc du champignon, vu de l'agent.
const departSort = (l, miroir, f) => pointe(l, miroir, l.metier === 'savant' || f < 0 ? 'leve' : 'vise');
