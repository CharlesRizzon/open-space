'use strict';
// ---------- Mode Jeu : l'Arbre-cœur et les saisons ----------
// L'arbre pousse au fond de la clairière avec toutes les spores gagnées depuis le début, même dépensées à l'Atelier : rien d'autre n'est enregistré.
// À chaque palier il grandit, reçoit un ornement ou ouvre une saison. Une saison change le sol, les arbres et ce qui vole ; la choisie est gardée dans taches.json (jeu.saison).
// Une saison s'ajoute dans SAISONS et dans PALIERS, ici, et dans SAISONS de moteur/src/suivi.rs.
const PALIERS = [
  { a: 0, age: 1, nom: 'La pousse' }, { a: 200, age: 2, nom: 'Le jeune arbre', saison: 'automne' }, { a: 500, orne: 'lampions', nom: 'Des lampions' }, { a: 1000, age: 3, nom: 'Le refuge', saison: 'hiver' }, { a: 1800, orne: 'hamac', nom: 'Un hamac' },
  { a: 3000, age: 4, nom: 'L’Arbre-cœur', saison: 'cerisiers' }, { a: 4500, orne: 'balancoire', nom: 'Une balançoire' }, { a: 6000, orne: 'guirlande', nom: 'Une guirlande' }, { a: 8000, age: 5, nom: 'Le grand ancien', saison: 'profondeurs' },
];
const etatArbre = n => { const l = PALIERS.filter(p => n >= p.a); return { age: l.findLast(p => p.age).age, ornes: l.filter(p => p.orne).map(p => p.orne), fruits: n < 200 ? 0 : Math.min(24, 3 + Math.floor(n / 250)), la: l.at(-1), suite: PALIERS[l.length] }; };
let gagnees = 0, saison = '', arbre = null, arbreVu = '', croissance = null; // croissance : ce qui vient d'arriver, annoncé quelques secondes sur l'arbre
const ouverteA = s => !s || gagnees >= PALIERS.find(p => p.saison === s).a;
function suivreArbre(total, s) {
  const a = etatArbre(total); if (arbre && a.la.a > arbre.la.a && enJeu()) croissance = { t: null, l: [a.la.nom + (a.la.age ? ' !' : ' sur l’arbre !'), ...(a.la.saison ? ['Nouvelle saison : ' + SAISONS[a.la.saison].nom] : [])] };
  gagnees = total; arbre = a; saison = Object.hasOwn(SAISONS, s || '') ? s : ''; const vu = [a.age, a.ornes, a.fruits, saison].join(); if (vu !== arbreVu) { arbreVu = vu; if (enJeu() && fond) dimensionner(); }
}

// ---------- Les saisons ----------
// nuit, jour : ce que deviennent les matières de la clairière (jour s'ajoute à JOUR, de jeu.js). bord : le liseré de l'île, en Dark puis en Light. feuilles : celles de l'Arbre-cœur, dans le même ordre.
const amas = l => { const p = new Path2D(); for (const [x, y, a, b = a] of l) p.addPath(rond(x, y, a, b)); return p; }, adouci = (o, c) => CLAIR ? melange(o, c, .4) : o; // en plein jour, les ombres sont plus légères
const SAISONS = {
  automne: { nom: 'Automne', bord: ['#ffb45e', '#f8dfae'], feuilles: [['#e08a3a', '#8a3a2a', '#ffb04a', '#b0562c'], ['#f0a04a', '#b8622c', '#ffc56a', '#d07c38']],
    nuit: { '#1b5450': '#6a4436', '#1f625a': '#7d5238', '#184a4a': '#583631', '#1d4a4c': '#5c3a34', '#2f8f78': '#e0913a', '#2f2a5c': '#4a2c3f', '#43397c': '#7a4a52', '#3a2a63': '#4a2a44', '#4a3576': '#5f3850' },
    jour: { '#1b5450': '#e6bf82', '#1f625a': '#f0d09a', '#184a4a': '#d9ad6e', '#1d4a4c': '#d3a262', '#2f8f78': '#c8782e' },
    arbre(i) { const [c, o] = [['#f0913a', '#9a3f22'], ['#e0553a', '#7a2436'], ['#ffc04a', '#b0622a']][i % 3], k = adouci(o, c); g.scale(1.35, 1.35); ombre(3, 3, 46, 17, .6); ligne('M0 2 Q-5 -40 0 -78 M-1 -44 L-22 -72 M0 -52 L22 -82', 12, '#5a3350'); forme(amas([[-30, -92, 36, 30], [32, -96, 36, 32], [0, -126, 44, 38], [0, -86, 42, 28]]), c, k, -10, -8); for (const [x, y] of [[-26, -104], [14, -134], [30, -92], [-4, -90]]) ligne(`M${x - 7} ${y} q7 -7 14 0`, 3, k); },
    vole(i, f) { g.rotate(f * .7 + i); forme('M-16 0 Q0 -18 16 0 Q0 18 -16 0Z', ['#ffb04a', '#ff7a3a', '#ffd75a'][i], '#9a3f22', -2, -2); } },
  hiver: { nom: 'Hiver', bord: ['#dff1ff', '#ffffff'], feuilles: [['#4a93b0', '#234f78', '#e6f0ff', '#9db8e8'], ['#8fc0d0', '#4f86a8', '#ffffff', '#c9dcf2']],
    nuit: { '#1b5450': '#8399d2', '#1f625a': '#9aafe2', '#184a4a': '#7389c2', '#1d4a4c': '#b9caf2', '#2f8f78': '#d6e2fc', '#2f2a5c': '#5b659c', '#43397c': '#7480b8', '#3a2a63': '#5f69a2', '#4a3576': '#7f8cc4' },
    jour: { '#1b5450': '#e6eefa', '#1f625a': '#f5f9ff', '#184a4a': '#d8e4f4', '#1d4a4c': '#cbdcf0', '#2f8f78': '#a3bedd', '#2f2a5c': '#b4c4dc', '#43397c': '#d3dfef' },
    arbre(i) { const [c, o] = [['#3f8f9a', '#1f4f6a'], ['#4a86b8', '#254a78'], ['#3f9a8f', '#1d5a63']][i % 3]; g.scale(1.5, 1.5); ombre(3, 3, 46, 17, .5); ligne('M0 2 V-34', 15, '#5a3350'); for (const [y, w, h] of [[-24, 62, 84], [-74, 50, 76], [-122, 37, 74]]) { forme(`M${-w} ${y} Q0 ${y + 19} ${w} ${y} L5 ${y - h} Q0 ${y - h - 6} -5 ${y - h}Z`, c, adouci(o, c), -w * .32, -4); forme(`M${-w * .72} ${y - h * .3} L-5 ${y - h} Q0 ${y - h - 6} 5 ${y - h} L${w * .72} ${y - h * .3} Q${w * .46} ${y - h * .12} ${w * .3} ${y - h * .34} Q${w * .08} ${y - h * .06} ${-w * .16} ${y - h * .32} Q${-w * .44} ${y - h * .08} ${-w * .72} ${y - h * .3}Z`, '#ffffff', '#b9cdf5', -w * .2, -3); } },
    vole(i) { if (CLAIR) plein(rond(0, 0, 11 + i * 3), '#9fb9dc', .5); plein(rond(0, 0, 8 + i * 3), '#ffffff', .95); } },
  cerisiers: { nom: 'Cerisiers', bord: ['#ff9fd0', '#ffd6ea'], feuilles: [['#f07fc0', '#98407f', '#ffb3dd', '#c05a9f'], ['#ff9fd0', '#c8609f', '#ffcbe5', '#e07fb8']],
    nuit: { '#1b5450': '#2f5a5c', '#1f625a': '#3a6a64', '#184a4a': '#294c54', '#2f8f78': '#ff9fd0', '#2f2a5c': '#4a2f5c', '#43397c': '#7a5488' },
    jour: { '#1b5450': '#bfe3a6', '#1f625a': '#d0eeb8', '#184a4a': '#afd899', '#2f8f78': '#f08fc0', '#2f2a5c': '#e0b4c6', '#43397c': '#f7dce7' },
    arbre(i) { const [c, o, h] = [['#ff9fd0', '#b0528f', '#ffd0e8'], ['#ffc4e0', '#c06a9f', '#ffe9f4'], ['#f07fc0', '#98407f', '#ffb3dd']][i % 3]; g.scale(1.38, 1.38); ombre(3, 3, 46, 17, .6); ligne('M0 2 Q-10 -30 2 -66 M-2 -36 Q-24 -52 -30 -78 M2 -50 Q22 -62 28 -84', 12, '#5a3350'); forme(amas([[-34, -88, 34, 27], [36, -92, 36, 29], [0, -118, 46, 34], [0, -84, 44, 26]]), c, adouci(o, c), -10, -8); for (const [x, y] of [[-30, -98], [6, -130], [34, -102], [-6, -92], [18, -84], [-14, -118]]) { plein(rond(x, y, 6), h); plein(rond(x, y, 2.4), '#ff6ab8'); } },
    vole(i, f) { g.rotate(f * .7 + i * 2); forme('M-15 0 Q-4 -17 15 -4 Q4 14 -15 0Z', ['#ffd0e8', '#ffb3dd', '#ffe9f4'][i], '#ff8fc0', -2, -2); } },
  profondeurs: { nom: 'Les Profondeurs', bord: ['#3fdcff', '#dfe9ff'], feuilles: [['#3a56c8', '#1c1f68', '#3fb8e8', '#2a4aa8'], ['#8fa6f0', '#5a6cc0', '#b4e4fa', '#7a90dc']],
    nuit: { '#1b5450': '#262a68', '#1f625a': '#303680', '#184a4a': '#1f2258', '#1d4a4c': '#2a2f70', '#2f8f78': '#3fb8e0', '#2f2a5c': '#1c1a48', '#43397c': '#3f4a98', '#3a2a63': '#2f2258', '#4a3576': '#3f2f70' },
    jour: { '#1b5450': '#bcc8f4', '#1f625a': '#ced8fb', '#184a4a': '#adbaec', '#1d4a4c': '#a3b2e8', '#2f8f78': '#6f86d8', '#2f2a5c': '#95a2d8', '#43397c': '#d3dbf7' },
    arbre(i) { const k = [CYAN, VIOLET, ROSE][i % 3], h = [150, 196, 120][i % 3], [c, o] = CLAIR ? [melange(k, '#ffffff', .3), melange(k, '#3a2a80', .3)] : [melange(k, '#2a1a60', .25), melange(k, '#0b0820', .66)]; ombre(3, 3, 56, 19, .6); eclaire(0, -h - 20, 104, k, .45); forme(`M-18 2 Q-8 ${-h * .5} -13 ${-h} H15 Q10 ${-h * .5} 20 2 Q0 12 -18 2Z`, ...(CLAIR ? ['#fff5e2', '#dcbd98'] : ['#d9cdfb', '#7565b5']), -7, -4); forme(`M-78 ${-h + 8} C-74 ${-h - 66} -30 ${-h - 94} 2 ${-h - 94} C36 ${-h - 94} 78 ${-h - 66} 80 ${-h + 8} Q0 ${-h - 18} -78 ${-h + 8}Z`, c, o, -14, -10); vif(`M-74 ${-h + 7} Q0 ${-h - 18} 76 ${-h + 7}`, k, 4, .9); for (const [x, y, r] of [[-36, -40, 10], [8, -64, 13], [42, -34, 9]]) { eclaire(x, -h + y, r * 2.2, k, .6); plein(rond(x, -h + y, r, r * .8), '#fff'); } },
    vole(i) { const k = [CYAN, VIOLET, ROSE][i]; eclaire(0, 0, 34, k, .9); plein(rond(0, 0, 8), CLAIR ? k : '#fff'); }, monte: true },
};
const FEUILLES_FORET = [['#2fa58a', '#17595e', '#3fc0a0', '#1f7a72'], ['#7cc96f', '#4a9a5c', '#9adf88', '#5cb068']];
const teintes = () => { const s = SAISONS[saison]; return CLAIR ? { ...JOUR, ...s?.jour } : s?.nuit; }, bordIle = () => (SAISONS[saison]?.bord || ['#3fd0a8', '#d3f2b4'])[+CLAIR];
const enSaison = (s, f) => { const avant = saison; saison = s; try { return f(); } finally { saison = avant; } };
// Feuilles, flocons, pétales ou lueurs : ils passent sur la clairière, sous les étiquettes. Immobiles si Windows coupe les animations.
const imageVole = (s, i, f) => image(['vifvole', s, i, f].join('|'), 80, 80, 40, 40, () => SAISONS[s].vole(i, f));
function fairePasser(t) {
  const s = SAISONS[saison], N = 26, h = (NX + NY) * AY + 420, v = voile;
  for (let i = 0; i < N; i++) { const d = hash('vole' + i), duree = 24000 + d % 16000, e = CALME ? d % 1000 / 1000 : (t + d % 40000) % duree / duree, u = s.monte ? 1 - e : e, x = -NY * AX + hash('volex' + i) % 1000 / 1000 * (NX + NY) * AX + Math.sin(e * 14 + i) * 46; voile = v * Math.min(1, e * 8, (1 - e) * 8); pose(imageVole(saison, i % 3, CALME || s.monte || saison === 'hiver' ? 0 : Math.floor(t / 300 + i) % 9), x, -320 + u * h); } voile = v;
}

// ---------- L'Arbre-cœur ----------
const FUT = [0, [0, 0, 0, 1.5], [210, 30, 120, 1.1], [330, 62, 200, 1.05], [430, 84, 262, 1.05], [500, 100, 320, .98]], cime = n => n < 2 ? 140 : FUT[n][0] + 40 + FUT[n][2] * (n > 4 ? 1.8 : 1.52); // hauteur du tronc, demi-largeur, rayon des feuilles, échelle sur la carte ; jusqu'où il monte
const lampion = (x, y, s = 1, k = AMBRE) => dans(x, y, () => { g.scale(s, s); ligne('M0 -30 V-14', 3, '#5a3350'); eclaire(0, 0, 54, k, .85); forme(rr(-11, -14, 22, 27, 7), '#fff0cf', k, -4, -3); ligne('M-10 -14 H10 M-10 13 H10', 4, '#40337d'); });
const hublot = (x, y, w, h) => { eclaire(x, y, w * 2.1, AMBRE, .7); plein(rr(x - w / 2 - 4, y - h / 2 - 4, w + 8, h + 8, w * .5), '#40337d'); plein(rr(x - w / 2, y - h / 2, w, h, w * .42), '#fff0cf'); plein(rr(x - w / 2, y, w, h / 2, w * .3), AMBRE, .55); ligne(`M${x} ${y - h / 2} V${y + h / 2} M${x - w / 2} ${y} H${x + w / 2}`, 3, '#6d4a2a'); };
const fruit = (x, y, r) => dans(x, y, () => grain(r * 1.8));
function dessinerArbre({ age: n, ornes = [], fruits = 0 }) { // pied en 0,0
  const F = (SAISONS[saison]?.feuilles || FEUILLES_FORET)[+CLAIR], B = ['#8574d6', '#40337d'], a = x => ornes.includes(x);
  if (n < 2) { eclaire(0, -60, 110, VERT, .6); ombre(0, 4, 46, 16); forme(rond(0, 2, 40, 15), '#a86a5c', '#4a2a44', -4, -3); ligne('M0 0 Q-8 -44 2 -84', 11, F[1]); ligne('M-2 0 Q-10 -44 0 -84', 5, F[0]); forme('M2 -80 C-14 -128 -62 -132 -82 -116 C-70 -84 -34 -70 2 -80Z', F[2], F[1], -5, -5); forme('M2 -84 C10 -136 58 -148 84 -130 C74 -96 40 -78 2 -84Z', F[0], F[1], -5, -5); fruit(2, -96, 11); return; }
  const [H, W, R] = FUT[n]; eclaire(0, -H - R * .4, R * 1.75, F[0], CLAIR ? .3 : .42); ombre(0, 6, W * 2.1, W * .62, .8);
  forme(`M${-W * 2} 8 C${-W * 1.2} -6 ${-W} -40 ${-W * .82} -110 C${-W * .7} ${-H * .55} ${-W * .9} ${-H * .8} ${-W * 1.7} ${-H - 10} L${-W * .7} ${-H - 30} L${W * .7} ${-H - 30} L${W * 1.8} ${-H - 10} C${W * .9} ${-H * .8} ${W * .7} ${-H * .5} ${W * .84} -110 C${W} -40 ${W * 1.3} -4 ${W * 2.1} 10 Q${W} 30 ${W * .5} 12 Q0 36 ${-W * .5} 14 Q${-W} 30 ${-W * 2} 8Z`, B[0], B[1], -W * .3, -4);
  for (const [x, y] of [[-.42, -.3], [.1, .22], [.48, .4]]) ligne(`M${x * W} -30 Q${y * W * 1.2} ${-H * .4} ${x * W * 1.1} ${-H * .8}`, 4, '#5b4aa6');
  if (n > 2) for (const [d, k] of [[`M${-W * .55} -8 Q${-W * .25} ${-H * .3} ${-W * .62} ${-H * .72}`, CYAN], [`M${W * .6} -4 Q${W * .35} ${-H * .36} ${W * .7} ${-H * .8}`, n > 3 ? ROSE : CYAN]]) vif(d, k, 3.4, .8);
  forme(amas([[-.95, -.12, .52], [.95, -.08, .54], [-.55, -.62, .6], [.58, -.6, .6], [0, -.95, .64], [0, -.3, .78], [-1.25, .1, .32], [1.3, .14, .34]].map(([x, y, r]) => [x * R, -H - 40 + y * R, r * R, r * R * .86])), F[0], F[1], -R * .1, -R * .11);
  for (const [x, y, r, i] of [[-.62, -.6, .42, 2], [.5, -.72, .4, 2], [-.02, -1.02, .44, 2], [-.98, -.12, .34, 2], [.94, -.1, .34, 2], [.05, -.36, .46, 0], [-.42, -.08, .32, 0], [.5, -.02, .32, 0]]) forme(rond(x * R, -H - 40 + y * R, r * R, r * R * .74), F[i], F[3], -R * .05, -R * .06);
  for (let i = 0; i < R / 9; i++) { const q = hash('fe' + i) % 628 / 100, r = Math.sqrt(hash('fr' + i) % 100 / 100) * R * .95, x = Math.cos(q) * r, y = -H - 40 - R * .4 + Math.sin(q) * r * .72; ligne(`M${x - 9} ${y} q9 -9 18 0`, 3.4, i % 3 ? F[3] : F[2]); }
  for (let i = 0; i < fruits; i++) { const q = i * 2.4 + .4, r = Math.sqrt((i + .6) / fruits) * R * .98; fruit(Math.cos(q) * r, -H - 40 - R * .4 + Math.sin(q) * r * .74, n > 3 ? 11 : 8); }
  if (n > 2) {
    eclaire(0, -52, W * 1.3, AMBRE, .7); forme(`M${-W * .36} -4 V-62 Q${-W * .36} -100 0 -100 Q${W * .36} -100 ${W * .36} -62 V-4 Q0 6 ${-W * .36} -4Z`, '#a86a5c', '#5a3350', -5, -2); plein(rond(W * .17, -46, 4.5), DORE); ligne(`M${-W * .42} -4 V-62 Q${-W * .42} -108 0 -108 Q${W * .42} -108 ${W * .42} -62 V-4`, 6, '#40337d'); hublot(-W * .12, -160, 26, 34); if (n > 3) hublot(W * .22, -H * .6, 24, 32);
    for (const [x, y, s] of [[-W * .95, -118, .62], [W * .95, -86, .5], ...(n > 3 ? [[-W * .86, -196, .5], [W * .9, -230, .7]] : [])]) dans(x, y, () => { g.scale(s, s); eclaire(0, 0, 70, ROSE, .55); forme('M-46 6 C-46 -30 46 -30 46 6 Q0 18 -46 6Z', '#ff8fc0', '#b0409a', -6, -5); for (const [u, v] of [[-18, -6], [10, -12], [26, 0]]) plein(rond(u, v, 5), '#ffe3f2'); });
  }
  if (n > 3) { // la cabane perchée
    const x = -R * .92, y = -H * .72; ligne(`M${-W * .7} ${y + 74} L${x + 30} ${y + 10}`, 15, '#5a3350'); forme(`M${x - 74} ${y} H${x + 82} L${x + 74} ${y + 15} H${x - 66}Z`, '#a86a5c', '#5a3350', 0, -6); forme(rr(x - 46, y - 78, 94, 80, 6), '#a86a5c', '#5a3350', -16, 0); for (const q of [-22, 2, 26]) ligne(`M${x + q} ${y - 74} V${y - 4}`, 2.6, '#7a4a52'); hublot(x - 14, y - 40, 26, 30); forme(`M${x - 74} ${y - 72} L${x + 2} ${y - 138} L${x + 78} ${y - 72} Q${x} ${y - 90} ${x - 74} ${y - 72}Z`, ROSE, '#7c1f6c', -10, -6); ligne(`M${x - 20} ${y + 14} V${y + 160} M${x + 6} ${y + 14} V${y + 160}`, 3.5, '#a86a5c'); for (let j = 1; j < 9; j++) ligne(`M${x - 20} ${y + 14 + j * 17} H${x + 6}`, 3.5, '#a86a5c');
  }
  if (a('hamac')) { const x = W * 2.7, y = -W - 40; ligne(`M${x} 6 V${y - 34}`, 13, '#5a3350'); ligne(`M${W * .75} ${y - 24} Q${x * .62} ${y + 70} ${x} ${y - 24}`, 4, '#f1eafc'); forme(`M${W * 1.05} ${y + 2} Q${x * .64} ${y + 34} ${x - 26} ${y} Q${x * .64} ${y + 104} ${W * 1.05} ${y + 2}Z`, CYAN, '#2a5fa8', -4, -7); for (const q of [.5, .64, .78]) ligne(`M${x * q + 14} ${y + 24} q-4 18 -10 28`, 4, '#cfefff'); }
  if (a('lampions')) for (const [x, y, s, k] of [[.5, .2, 1, AMBRE], [.86, .06, .85, ROSE], [-.52, .16, .85, CYAN]]) { const u = x * R, v = -H + y * R; ligne(`M${u} ${v - 70} V${v - 22}`, 2.5, '#5a3350'); lampion(u, v, Math.max(.75, s * R / 262), k); }
  if (a('balancoire')) { const x = R * .74, y = -H * .3; ligne(`M${x - 24} ${-H + 10} L${x - 30} ${y} M${x + 24} ${-H + 10} L${x + 30} ${y}`, 4, '#f1eafc'); forme(rr(x - 42, y - 4, 84, 14, 5), '#a86a5c', '#5a3350', -2, -4); }
  if (a('guirlande')) for (const [x0, y0, x1, y1, c] of [[-1.16, -.1, .2, -.62, .34], [-.2, -.96, 1.16, -.1, .3]]) { const q = t => [((1 - t) ** 2 * x0 + 2 * (1 - t) * t * (x0 + x1) / 2 + t * t * x1) * R, -H - 40 + ((1 - t) ** 2 * y0 + 2 * (1 - t) * t * ((y0 + y1) / 2 + c) + t * t * y1) * R]; ligne('M' + Array.from({ length: 13 }, (_, i) => q(i / 12).join(' ')).join(' L'), 3, '#40337d'); for (let i = 0; i < 9; i++) { const [x, y] = q((i + .5) / 9), k = [AMBRE, ROSE, CYAN, VERT][i % 4]; eclaire(x, y + 9, 26, k, .9); plein(rond(x, y + 9, 8, 10), melange(k, '#ffffff', .35)); } }
  if (n > 4) { dans(0, -H - R * 1.62, () => { eclaire(0, 0, 130, DORE, .9); plein(etoile(0, 0, 44), DORE); plein(etoile(-3, -3, 24), '#fff6d0'); }); for (const q of [-1, 1]) vif(`M${q * R * .3} ${-H - R * 1.28} Q${q * R * .8} ${-H - R * 1.5} ${q * R * 1.16} ${-H - R * .9}`, DORE, 3, .7); }
}
// Il est dans l'angle du fond : il ne cache personne. Dans une petite fenêtre, il se fait plus petit pour ne pas dépasser en haut.
const PIED = [.15, .15];
const hautVue = () => { const k = ajuste(marge()), h = scene.clientHeight, bh = envergure()[1]; return (h / 2 + Math.max(0, Math.min(44, (h - bh * k) / 2 - 16))) / k - bh / 2 + HM * U + 30 + auDessus(); }; // ce qu'il y a de libre au-dessus du fond de la clairière, en vue d'ensemble
function echelleArbre() { const n = (arbre || etatArbre(0)).age, libre = hautVue() + pos(...PIED)[1]; return Math.max(.33, Math.min(FUT[n][3], (libre - 14) / cime(n))); }
const planterArbre = () => dans(...P(...PIED), () => { const e = echelleArbre(); g.scale(e, e); dessinerArbre(arbre || etatArbre(0)); });
const placeArbre = () => [0, 0, 0, 90, 180, 260][(arbre || etatArbre(0)).age]; // en grandissant, il fait un peu reculer la vue
const depasse = () => Math.max(0, cime((arbre || etatArbre(0)).age) * echelleArbre() - HM * U); // ce que l'arbre ajoute en haut de l'aperçu
const surArbre = (x, y) => { const { age: n } = arbre || etatArbre(0), e = echelleArbre(), [px, py] = pos(...PIED), u = (x - px) / e, v = (y - py) / e, [H, W, R] = FUT[n]; return n < 2 ? Math.abs(u) < 70 && v < 14 && v > -140 : Math.abs(u) < W && v < 14 && v > -H || (u / (R * 1.45)) ** 2 + ((v + H + 40 + R * .45) / (R * 1.1)) ** 2 < 1; };
function annoncerArbre() { // il vient de grandir : des spores s'envolent, avec le nom de ce qui arrive
  if (!croissance) return; croissance.t ??= vrai; const e = (vrai - croissance.t) / 4500; if (e >= 1) { croissance = null; return; }
  const s = echelleArbre(), [x, y] = pos(...PIED), haut = cime(arbre.age) * s, v = voile; for (let i = 0; i < 14; i++) { const a = i * .449, r = 60 + e * 330; voile = v * (1 - e); pose(imageSpore(3), x + Math.cos(a) * r, y - haut * .6 + Math.sin(a) * r * .7 - e * 60); } voile = v;
  croissance.l.forEach((l, i) => flotte(l, x, y - haut * .5 + i * 48 / Math.max(K, .2) * .5, e * .8, DORE));
}

// ---------- L'onglet « Clairière » de l'Atelier ----------
const nombre = n => n.toLocaleString('fr-FR');
const vignetteArbre = (cle, etat, w, h, e, s = saison) => enSaison(s, () => imageDe(['arbre', cle, etat.age, etat.ornes, etat.fruits, s, w].join(), w, h, (W, H) => { g.translate(W / 2, H - 34); const z = Math.min(1.5, (H - 60) / cime(etat.age), W / 3.36 / (FUT[etat.age][2] || 60)); g.scale(z, z); repeint(teintes(), () => dessinerArbre(etat)); }, e));
const vignetteSaison = s => enSaison(s, () => imageDe('saison' + s, 126, 92, (W, H) => { // un coin de clairière
  g.translate(W / 2, H * .5); g.scale(.92, .92); repeint(teintes(), () => { boite(-1.45, 1.45, -1.45, 1.45, -.4, 0, '#1b5450', '#3a2a63', '#2a1f4d', 16); for (const [x, y, r] of [[-60, 10, 60], [70, 30, 70], [0, 70, 54]]) plein(rond(x, y, r, r * .4), '#1f625a', .6); for (const [i, [x, y]] of [[-1.2, -1.2], [-.2, -1.2], [-1.2, -.2], [.85, -1.2], [-1.2, .85]].entries()) dans(...P(x, y), () => { g.scale(.82, .82); sapin(i); }); });
  dans(...P(.35, .35), () => { g.scale(.8, .8); champi('rouge', 'dort'); }); if (s) for (let i = 0; i < 9; i++) dans((hash('vs' + i) % 100 / 100 - .5) * W * .9, (hash('vt' + i) % 100 / 100 - .45) * H * .9, () => SAISONS[s].vole(i % 3, i)); }, .24));
function dessinerClairiereAtelier(bouton_) {
  const a = arbre || etatArbre(0), { suite, la } = a, ages = PALIERS.filter(p => p.age), jauge = elt('div', 'at-jauge', elt('i')), nom = ages.findLast(p => gagnees >= p.a).nom;
  jauge.style.setProperty('--part', (suite ? (gagnees - la.a) / (suite.a - la.a) * 100 : 100) + '%'); jauge.setAttribute('role', 'img'); jauge.setAttribute('aria-label', suite ? `${nombre(gagnees)} spores sur ${nombre(suite.a)}` : 'L’arbre a fini de grandir');
  const grand = elt('div', 'at-heros', elt('b', '', nom), elt('p', '', `${nombre(gagnees)} spores gagnées depuis le début`), img('', vignetteArbre('grand', a, 250, 290, .28), 250, 290), jauge, elt('p', '', suite ? `Encore ${nombre(suite.a - gagnees)} spores : ${suite.nom.replace(/^\p{Lu}/u, c => c.toLowerCase())}` : 'Il a fini de grandir. Merci !'));
  const carte = p => { const ok = gagnees >= p.a; return elt('li', p.age === a.age ? 'porte' : ok ? '' : 'cache', img('', vignetteArbre('age', { age: p.age, ornes: [], fruits: p.age * 3 - 3 }, 96, 84, .16), 96, 84), elt('b', '', p.nom), elt('small', '', ok ? '✓ Atteint' : `${nombre(p.a)} spores`)); };
  const ornes = elt('ul', 'at-ornes', ...PALIERS.filter(p => p.orne).map(p => elt('li', gagnees >= p.a ? 'fait' : '', gagnees >= p.a ? `✓ ${p.nom}` : `${p.nom} · ${nombre(p.a)}`)));
  const decors = ['', ...Object.keys(SAISONS)].map(s => { const ok = ouverteA(s) || s === saison, ici = s === saison, p = PALIERS.find(p => s && p.saison === s), b = bouton_('saison|' + s, ici ? 'porte' : ok ? '' : 'cache', img('', vignetteSaison(s), 126, 92), elt('b', '', s ? SAISONS[s].nom : 'La forêt'), elt('small', '', ici ? '✓ Choisi' : ok ? 'Choisir' : `${nombre(p.a)} spores`)); b.setAttribute('aria-pressed', ici); b.disabled = !ok; if (!ok) b.title = `S’ouvre avec « ${p.nom} »`; return b; });
  return elt('div', 'at-deux', grand, elt('div', 'at-clairiere', elt('section', '', elt('h3', '', 'L’Arbre-cœur'), elt('ul', 'at-cinq', ...ages.map(carte)), ornes), elt('section', '', elt('h3', '', 'Le décor'), elt('div', 'at-cinq', ...decors))));
}
async function choisirSaison(s) { if (s === saison || !ouverteA(s)) return; if (!await garderPartie({ saison: s || undefined })) signaler('Impossible de changer le décor. Réessaie.'); }
function ouvrirClairiere() { ouvrirSur('clairiere'); }
