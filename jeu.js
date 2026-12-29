'use strict';
// ---------- Mode Jeu : la Vallée ----------
// La Vallée. Chaque projet y a son château, chaque agent au travail affronte un monstre dont les cœurs sont ses vraies étapes.
// Une étape finie laisse une pierre : tu la ramasses, le château monte. Il te demande quelque chose : il lève la main, tu vas l'aider. Il a fini : un coffre attend que tu relises son travail.
// Tout ce que montre et permet le mode Fun marche ici aussi, avec le même code : le clic, le survol, les bulles, les liens, le feu, le gardien, les boules de papier et l'horloge.
// Chargé avant bureau.js, qui garde la main : `jouer` à chaque relevé, `imageJeu` à chaque image, `entrerJeu` au changement de mode.
let JEU = false, jouer, imageJeu, entrerJeu, zoomerJeu, suivreVillages, sommetJeu, acteurJeu, garderVallee;
{
const HERBE = ['#a9d177', '#8dbb5f', '#bfe08d'], CHEMIN = ['#ead39c', '#cfb277'], ROCHE = ['#ddd6ca', '#b4ab9d', '#958b80'], BOIS = ['#b57c4c', '#7a4a2b', '#613922'], MER = ['#2b4f8a', '#d99a86', '#58bfd0'], OR_ = ['#ffd257', '#c98f2f'], ENCRE = '#2c2a22';
const PALIERS = [0, 3, 8, 16, 28, 45], TITRES = ['Voyageur', 'Éclaireur', 'Compagnon', 'Capitaine', 'Seigneur', 'Légende']; // le nombre de pierres de chaque niveau, pour un château ; dix fois moins vite pour toi
const rang = n => PALIERS.findLastIndex(m => n >= m), rangJoueur = n => PALIERS.findLastIndex(m => n >= m * 3);

// ---------- Les compagnons ----------
HABITS.jeu = { ...HABITS.taverne, page: 'claire', claire: true, ombre: ['#2a3a20', .4], nuit: ['#1c2a5a', .36], jour: ['#ffffff', 0], fumee: '#8d8a98', absent: 'Au feu de camp',
  verre: { fond: 'rgba(255,253,246,.97)', ombre: 'rgba(42,58,32,.4)', texte: '#2c2a22', doux: '#6a6452', puce: '#6a6452', rail: 'rgba(44,42,34,.16)', fini: '#3d7434', lien: '#5e4a2a' },
  coiffes: ['feutre', 'chaperon', 'foulard', 'pailleRonde', 'coiffeBlanche', 'nu', 'feutre'] };
const epee = (x, y, a) => { g.save(); g.translate(x, y); g.rotate(a); ligne('M0 12 V0', 9, '#6b4227'); forme('M-7 -8 L-6 -78 L0 -92 L6 -78 L7 -8Z', '#e6edf2', '#9aa7b3', -5, 0); forme(rr(-19, -10, 38, 9, 4), ...OR_, -3, -3); plein(rond(0, 15, 6), OR_[0]); g.restore(); };
const masse = (x, y, a) => { g.save(); g.translate(x, y); g.rotate(a); ligne('M0 12 V-52', 9, BOIS[1]); ligne('M-1.5 12 V-52', 4, BOIS[0]); forme(rr(-26, -82, 52, 34, 7), '#a9b0bb', '#666e7c', -6, -5); g.restore(); };
const baguette = (x, y, a, f) => { g.save(); g.translate(x, y); g.rotate(a); ligne('M0 12 V-52', 7, BOIS[1]); lueur(0, -60, 34 + f * 5, '#8fe0ff', .8); plein('M0 -78 l5 13 13 5 -13 5 -5 13 -5 -13 -13 -5 13 -5Z', '#ffffff'); g.restore(); };
const coup = arme => f => { const h = f < 2, [x, y] = h ? [-72, -150] : [-98, -106]; return { a: [-88, -70], b: [x, y], sur: () => arme(x, y, h ? .15 : -1.25, f) }; };
const ARMES = { code: 'epee', terminal: 'masse', outil: 'masse', lit: 'baguette', web: 'baguette', pense: 'baguette', parle: 'baguette', equipe: 'epee' };
const bras = manieDe({ epee: coup(epee), masse: coup(masse), baguette: coup(baguette), leve: () => ({ a: [-62, -62] }) }, {});
const assomme = (l, coupe) => image(`ko|${l.id}|${coupe}`, 420, 260, 250, 190, () => { ombre(-40, 6, 130, 28); g.translate(70, -26); g.rotate(-1.42); g.translate(0, 0); membre('M-46 -114 Q-74 -80 -62 -52', 27, l.pull); membre('M40 -110 Q70 -84 66 -50', 27, l.pull); for (const x of [20, -20]) { membre(`M${x} -56 V-14`, 34, l.jean); g.save(); g.translate(x, -5); g.scale(1.45, 1.45); basket(0, 0, l); g.restore(); } g.save(); g.translate(1, -14); g.scale(1.14, 1.08); buste(l); g.restore(); g.translate(2, -188); tete(l, coupe ? 'eteint' : 'croix'); });

// Sans château : la tente de la clairière aux coffres, et le poteau de l'horloge.
const tente = () => image('tenteCamp', 380, 300, 190, 240, () => { ombre(4, 4, 150, 34); forme('M-150 0 L0 -190 L150 0Z', '#e9d3a2', '#b98f5c', -14, -4); forme('M-46 4 L0 -190 L46 4Z', '#7a5a3c', '#54391f', -6, 0); ligne('M0 -190 L-8 -218 M0 -190 L10 -216', 8, BOIS[1]); for (const s of [-1, 1]) ligne(`M${s * 150} 0 L${s * 172} 14`, 5, BOIS[2]); });
const poteau = () => image('poteauHorloge', 80, 200, 40, 180, () => { ombre(2, 2, 26, 9); ligne('M0 0 V-150', 16, BOIS[2]); ligne('M-3 0 V-150', 8, BOIS[0]); });

// ---------- Les monstres ---------- f : 0 à 3 ; humeur : va, touche (il encaisse), dort (il attend, lui aussi), rit (l'agent est tombé)
const N = '#2a1a2e';
function mine(x, y, e, humeur, k = N) { // e : l'écart des yeux
  if (humeur === 'dort') { for (const s of [-1, 1]) ligne(`M${x + s * e - 9} ${y} q9 7 18 0`, 5, k); ligne(`M${x - 7} ${y + 20} q7 5 14 0`, 4, k); return; }
  if (humeur === 'touche') { for (const s of [-1, 1]) ligne(`M${x + s * e + s * 8} ${y - 8} l${-s * 15} 8 l${s * 15} 8`, 5, k); plein(rond(x, y + 24, 8, 9), k); return; }
  for (const s of [-1, 1]) { plein(rond(x + s * e, y, 11, 13), '#ffffff'); plein(rond(x + s * e + 3, y + 1, 5.5, 7), k); } if (humeur === 'rit') { plein(`M${x - 18} ${y + 17} H${x + 18} Q${x} ${y + 44} ${x - 18} ${y + 17}Z`, k); plein(`M${x - 12} ${y + 18} H${x + 12} l-3 5 H${x - 9}Z`, '#ffffff'); }
  else { ligne(`M${x - e - 12} ${y - 21} l19 7 M${x + e + 12} ${y - 21} l-19 7`, 5, k); ligne(`M${x - 13} ${y + 25} q13 -11 26 0`, 5, k); plein(`M${x - 8} ${y + 20} l4 9 4 -8Z`, '#ffffff'); }
}
const MONSTRES = [
  (h, m) => { forme(`M-66 0 C-78 ${-54 * h} -46 ${-98 * h} 0 ${-100 * h} C48 ${-98 * h} 78 ${-52 * h} 66 0 Q34 14 0 6 Q-32 14 -66 0Z`, '#8fdc6a', '#4f9a45', -11, -8); plein(rond(-26, -76 * h, 13, 8, -.5), '#ffffff', .45); for (const s of [-1, 1]) { ligne(`M${s * 20} ${-94 * h} q${s * 8} -20 ${s * 22} -24`, 5, '#4f9a45'); plein(rond(s * 44, -94 * h - 24, 8), '#8fdc6a'); } mine(-6, -52 * h, 21, m); },
  (h, m, f) => { for (const s of [-1, 1]) for (const [i, a] of [[0, -62], [1, -38], [2, -16]]) ligne(`M${s * 30} ${-44 * h} Q${s * (76 + i * 4)} ${a - 34} ${s * (82 - i * 8)} ${a + 18 + (f + i) % 2 * 5}`, 8, '#4a2f6b'); forme(rond(0, -52 * h, 54, 46 * h), '#8a62c4', '#553683', -10, -8); plein('M-10 -92 L0 -78 L10 -92 L4 -72 H-4Z', '#ff8a5a'); mine(-5, -52 * h, 19, m); for (const x of [-14, 10]) plein(rond(x, -82 * h, 5), '#ffffff'); },
  (h, m, f) => { g.translate(0, -16 - f % 2 * 6); forme('M-54 0 C-60 -70 -46 -122 0 -124 C48 -122 60 -68 54 0 L36 -14 L18 4 L0 -12 L-18 4 L-36 -14Z', '#eef3ff', '#a9b6dd', -10, -7); for (const s of [-1, 1]) forme(rond(s * 58, -54 - f % 2 * 6, 14, 11, s * .4), '#eef3ff', '#a9b6dd', -3, -3); for (const x of [-34, 26]) plein(rond(x, -56, 10, 6), '#9fb4ff', .7); mine(-5, -78, 19, m); },
  (h, m) => { for (const s of [-1, 1]) { forme(rr(s * 28 - 19, -26, 38, 28, 9), '#9c9aa0', '#66656e', -6, -5); forme(rr(s * 66 - 18, -72 * h, 36, 46, 12), '#a9a7ad', '#6d6c75', -6, -6); } forme(rr(-52, -104 * h, 104, 84, 20), '#b5b3b8', '#74737c', -12, -9); ligne('M22 -98 l-9 17 14 9 -7 14', 4, '#74737c'); plein(rond(-32, -98 * h, 17, 7), '#8fbb5f'); plein(rond(-14, -103 * h, 13, 6), '#a9d177'); mine(-6, -62 * h, 22, m, '#3a1d12'); },
  (h, m) => { forme(`M-32 0 C-42 -34 -32 -56 -28 -62 H30 C36 -52 42 -32 32 0 Q0 12 -32 0Z`, '#fff1da', '#d8bd98', -8, -6); mine(-3, -36, 15, m); forme(`M-76 ${-56 * h} C-74 ${-112 * h} -36 ${-132 * h} 2 ${-132 * h} C44 ${-132 * h} 78 ${-110 * h} 78 ${-56 * h} Q2 ${-34 * h} -76 ${-56 * h}Z`, '#e8505a', '#a02c40', -12, -9); for (const [x, y, r] of [[-38, -84, 13], [6, -106, 15], [46, -80, 12], [4, -66, 9]]) plein(rond(x, y * h, r, r * .8), '#fff1da'); },
];
const monstre = (n, f, m) => image(`monstre|${n}|${f}|${m}`, 230, 220, 115, 180, () => { ombre(0, 4, 66, 20); const h = m === 'dort' ? .94 + f % 2 * .03 : m === 'touche' ? .84 : [1, 1.04, 1, .96][f]; MONSTRES[n](h, m, f); });

// ---------- La vallée ----------
const sapin = i => image('sapin' + i, 150, 250, 75, 220, () => { const [c, o] = [['#5da865', '#35764c'], ['#74b85f', '#457f45'], ['#4d9a6b', '#2c6a50']][i]; ombre(4, 2, 40, 14); ligne('M0 2 V-34', 15, '#7a5236'); for (const [y, w, h] of [[-26, 58, 74], [-70, 47, 68], [-112, 34, 64]]) forme(`M${-w} ${y} L0 ${y - h} L${w} ${y} Q0 ${y + 15} ${-w} ${y}Z`, c, o, -11, -3); });
const chene = i => image('chene' + i, 200, 250, 100, 215, () => { const [c, o] = [['#8cc65c', '#558f43'], ['#a5cf63', '#6b9a45'], ['#f0b35f', '#b9763a']][i]; ombre(4, 2, 48, 17); ligne('M0 2 V-70 M0 -40 L24 -72', 15, '#8a5f3e'); for (const [x, y, r] of [[-36, -92, 38], [38, -96, 36], [0, -130, 46], [2, -84, 36]]) forme(rond(x, y, r, r * .88), c, o, -9, -8); });
const cone = (x, y, z, r, h, k) => { const [a, b] = P(x, y, z), R = r * 150, S = r * 86; forme(`M${a - R} ${b} L${a} ${b - h} L${a + R} ${b} A${R} ${S} 0 0 1 ${a - R} ${b}Z`, k, melange(k, '#2a1a30', .42), -R * .45, 0); };
const fanion = (x, y, z, h, k, f = 0) => { const [a, b] = P(x, y, z); ligne(`M${a} ${b} V${b - h}`, 5, BOIS[1]); forme(`M${a} ${b - h} Q${a + 22} ${b - h - 9 + f * 4} ${a + 48} ${b - h + 8} Q${a + 24} ${b - h + 16 + f * 4} ${a} ${b - h + 32}Z`, k, melange(k, '#2a1a30', .35), -4, -4); };
const creneaux = (a, z, r = ROCHE) => { for (let q = -a; q < a - .1; q += .32) boite(q, q + .18, a - .14, a, z, z + .15, ...r, 2); for (let q = -a; q < a - .1; q += .32) boite(a - .14, a, q, q + .18, z, z + .15, ...r, 2); };
const chateau = (k, n, f) => image(`chateau|${k}|${n}|${f}`, 640, 640, 320, 470, () => { // n : de 0, quatre piquets, à 5
  if (!n) { plein(rond(0, 0, 200, 108), '#dcc48c'); const L = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, y]) => P(x, y)); ligne(trace([[-1, -1, .26], [1, -1, .26], [1, 1, .26], [-1, 1, .26], [-1, -1, .26]]), 3, '#fff6dc'); for (const [x, y] of L) { ligne(`M${x} ${y} V${y - 50}`, 10, BOIS[1]); ligne(`M${x - 2} ${y} V${y - 50}`, 4, BOIS[0]); } for (const [x, y, z] of [[-.35, .1, 0], [0, .2, 0], [-.18, .12, .22]]) boite(x, x + .32, y, y + .28, z, z + .2, ...ROCHE, 3); fanion(.4, -.3, 0, 120, k, f); return; }
  auSol(-1.15, 1.35, -1.1, 1.3, 20); const tour = (x, y, h) => { tube(x, y, 0, h, .27, ROCHE); const [a, b] = P(x, y, h * .62); plein(rr(a - 13, b - 6, 11, 26, 5), '#5b5560'); cone(x, y, h, .33, 92, k); }; if (n > 3) tour(-.95, -.95, 1.5);
  const h = n > 1 ? .85 : .36; boite(-1, 1, -1, 1, 0, h, ...ROCHE, 5); plan('X', -1, 1.002, h, () => { const H = h * U; for (let y = 16; y < H; y += 21) for (let x = (y / 21 | 0) % 2 * 24 + 8; x < 236; x += 48) ligne(`M${x} ${y} h26`, 2.6, '#a1978a'); if (n > 1) { forme(`M92 ${H} V${H - 46} Q122 ${H - 82} 152 ${H - 46} V${H}Z`, BOIS[1], BOIS[2], -4, 0); for (const x of [107, 122, 137]) ligne(`M${x} ${H - 52} V${H}`, 2.4, BOIS[2]); ligne(`M92 ${H} V${H - 46} Q122 ${H - 82} 152 ${H - 46} V${H}`, 7, '#8d8478'); plein(rr(26, 26, 34, 52, 2), k); plein('M26 78 L43 66 L60 78Z', '#b4ab9d'); } });
  if (n > 1) creneaux(1, h); if (n > 2) { boite(-.5, .42, -.5, .42, h, 1.75, ...ROCHE, 4); plan('X', -.5, .422, 1.7, () => { for (const x of [26, 66]) { plein(rr(x, 24, 17, 38, 8), selon('#ffd27a', '#ffcf8a', '#5b5560')); ligne(rr(x, 24, 17, 38, 8), 3.4, '#8d8478'); } }); if (n < 5) creneaux(.42, 1.75); }
  if (n > 3) { tour(-.95, .95, 1.3); tour(.95, -.95, 1.3); } if (n > 4) { cone(-.04, -.04, 1.75, .52, 150, k); fanion(-.04, -.04, 2.92, 62, OR_[0], f); } else if (n > 2) fanion(0, 0, 1.75, 96, k, f); if (n > 3) tour(.95, .95, 1.3); if (n === 1) { fanion(0, 0, .36, 110, k, f); for (const [x, y] of [[.3, .2], [.55, .35]]) boite(x, x + .3, y, y + .26, h, h + .2, ...ROCHE, 3); }
});
const maison = k => image('maison' + k, 380, 380, 190, 270, () => { auSol(-.7, .9, -.6, .8, 14); boite(-.7, .7, -.55, .55, 0, .8, '#fff1d4', '#ecd7ae', '#cfb588', 3); plan('X', -.7, .552, .8, () => { for (const x of [3, 82, 165]) ligne(`M${x} 0 V97`, 7, BOIS[1]); ligne('M0 5 H170', 7, BOIS[1]); forme(rr(100, 34, 38, 64, 4), BOIS[0], BOIS[2], -4, -2); forme(rr(24, 32, 38, 34, 4), selon('#ffd27a', '#ffcf8a', '#9fd3e6'), '#5f7f90', -2, -2); ligne('M43 32 v34 M24 49 h38', 3, BOIS[1]); });
  plein(chemin([P(.7, -.55, .8), P(.7, .55, .8), P(.7, 0, 1.5)], 2), '#cfb588'); plein(chemin([P(-.84, -.08, 1.52), P(.84, -.08, 1.52), P(.84, -.68, .72), P(-.84, -.68, .72)], 4), melange(k, '#2a1a30', .4)); const t = chemin([P(-.84, 0, 1.6), P(.84, 0, 1.6), P(.84, .7, .7), P(-.84, .7, .7)], 6); plein(t, k); g.save(); g.clip(t); for (let i = 1; i < 5; i++) ligne(trace([[-.9, .7 * i / 5, 1.6 - .9 * i / 5], [.9, .7 * i / 5, 1.6 - .9 * i / 5]]), 3, melange(k, '#2a1a30', .25)); g.restore(); boite(.3, .5, -.3, -.1, 1.2, 1.85, ...ROCHE, 2); });
const panneauMissions = () => image('panneauMissions', 300, 320, 150, 280, () => { ombre(0, 4, 100, 26); for (const x of [-84, 84]) { ligne(`M${x} 2 V-176`, 15, BOIS[1]); ligne(`M${x - 3} 2 V-176`, 6, BOIS[0]); } forme(rr(-100, -172, 200, 116, 6), BOIS[0], BOIS[1], -5, -5); for (const y of [-134, -96]) ligne(`M-98 ${y} H98`, 3, BOIS[1]); forme('M-122 -172 L-98 -216 H98 L122 -172Z', '#d9584a', '#93302a', -6, -5); for (const [x, y, r, k] of [[-78, -160, -.05, '#fff6dc'], [-20, -162, .04, '#ffe9a8'], [36, -158, -.03, '#fff6dc'], [-52, -108, .06, '#e2f0ff']]) { g.save(); g.translate(x, y); g.rotate(r); forme(rr(0, 0, 45, 48, 2), k, '#cdb98e', -2, -2); ligne('M8 16 h29 M8 25 h23 M8 34 h27', 3, '#a58c66'); plein(rond(22, 5, 4.5), '#d9483a'); g.restore(); } plein('M44 -88 l7 14 16 2 -11 11 2 15 -14 -7 -14 7 2 -15 -11 -11 16 -2Z', OR_[0]); });
const feuDeCamp = f => image('feuCamp' + f, 280, 300, 140, 170, () => { lueur(0, -20, 120, '#ff9a3c', .5 + .1 * (f % 2)); for (let i = 0; i < 9; i++) { const a = i / 9 * 6.283; forme(rond(Math.cos(a) * 58, Math.sin(a) * 27, 14, 11), ROCHE[1], ROCHE[2], -4, -4); } for (const r of [-.5, .5]) { g.save(); g.rotate(r); ligne('M-38 0 H38', 13, BOIS[1]); g.restore(); } flamme(0, 2, 62, 104, f, 2); });
const souche = () => image('souche', 120, 90, 60, 60, () => { ombre(0, 6, 44, 16); forme('M-34 -22 V4 Q0 20 34 4 V-22Z', '#94683f', '#6b4526', -9, 0); forme(rond(0, -22, 34, 15), '#e2b87e', '#b98250', -3, -2); ligne(rond(0, -22, 18, 8), 2.4, '#b98250'); });
const coffre = (k, f) => image(`coffre|${k}|${f}`, 220, 220, 110, 160, () => { lueur(0, -40, 92 + f % 2 * 8, '#ffd75a', .55); auSol(-.4, .55, -.3, .45, 10); boite(-.42, .42, -.28, .28, 0, .4, '#a5673a', '#8a5230', '#6b3d22', 5); plein(chemin([P(-.42, -.28, .72), P(.42, -.28, .72), P(.42, .28, .55), P(-.42, .28, .55)], 7), '#c07f49'); plein(chemin([P(-.42, .28, .4), P(.42, .28, .4), P(.42, .28, .56), P(-.42, .28, .56)], 3), '#a5673a'); plein(chemin([P(.42, -.28, .4), P(.42, .28, .4), P(.42, .28, .56), P(.42, -.28, .73)], 3), '#7d4829'); plan('X', -.42, .284, .56, () => { for (const x of [8, 82]) plein(rr(x, 0, 12, 66, 2), OR_[0]); plein(rr(0, 18, 102, 6, 0), OR_[1]); forme(rr(40, 11, 22, 24, 4), ...OR_, -3, -3); plein(rond(51, 21, 4), N); plein(rr(24, 44, 54, 10, 3), k); }); for (const [i, [x, y]] of [[-66, -70], [58, -96], [-20, -122], [74, -44]].entries()) if ((f + i) % 4 < 2) plein(`M${x} ${y - 11} l3 8 8 3 -8 3 -3 8 -3 -8 -8 -3 8 -3Z`, '#fff6cf'); });
const pierre = (k, f) => image(`pierre|${k}|${f}`, 110, 120, 55, 80, () => { ombre(0, 5, 24, 9); const y = -10 - [0, 5, 8, 5][f]; lueur(0, y - 14, 46, k, .55); g.translate(0, y); forme('M-22 -20 L-6 -34 L18 -28 L25 -8 L12 6 L-14 4Z', '#f4efe6', '#b4ab9d', -5, -5); forme('M-6 -34 L18 -28 L8 -14 L-14 -17Z', melange(k, '#ffffff', .35), k, -2, -2); });
const point = f => image('vifrepere' + f, 90, 130, 45, 118, () => { const y = -[0, 7, 11, 7][f]; forme(rr(-19, y - 98, 38, 66, 17), JAUNE, '#d99a2a', -6, -5); ligne(rr(-19, y - 98, 38, 66, 17), 4, '#5a3a00'); ligne(`M0 ${y - 84} v24`, 9, '#5a3a00'); plein(rond(0, y - 45, 5.5), '#5a3a00'); });

// ---------- État ----------
const toile_ = elt('canvas'), haut = elt('div'), carte = elt('section'); toile_.id = 'j-carte'; toile_.setAttribute('role', 'img'); toile_.setAttribute('aria-label', 'Carte du jeu : tes agents y mènent leurs missions. La liste à côté donne les mêmes informations.'); haut.id = 'j-haut'; carte.id = 'j-dialogue'; carte.hidden = true; carte.tabIndex = -1; carte.setAttribute('role', 'dialog'); carte.setAttribute('aria-label', 'Dialogue');
parId('scene').prepend(toile_); parId('scene').append(haut, carte);
const vuNiveau = elt('b'), jauge = elt('i'), vuPierres = elt('span'), but = elt('button', 'j-but'); const aideCarte = 'Glisse pour déplacer la carte · Molette pour zoomer · Double-clic pour recentrer'; toile_.title = aideCarte; haut.append(elt('div', 'j-score', vuNiveau, elt('span', 'j-jauge', jauge), vuPierres), but);
let c2 = toile_.getContext('2d', { alpha: false }), sol = null, solCle = '', lumVue = '', monde = { x0: 0, y0: 0, x1: 0, y1: 0 }, terres = new Map(), objetsFixes = [], quetes = new Map(), pierres = [], effets = [], sauve = { pierres: {}, pris: {} }, charge = false, cx = 0, cy = 0, avant = 0, cleTerres = null, ouverte = null, minuteurSauve = 0, fleches = [];
let prise = null, glisse = false, replieVu, cadreVallee;
const total = () => Object.values(sauve.pierres).reduce((a, b) => a + b, 0), hasard = (a, b) => hash(a + '§' + b) % 10000 / 10000;
function garder() { if (DEMO) return; clearTimeout(minuteurSauve); minuteurSauve = setTimeout(() => { const pris = Object.fromEntries(Object.entries(sauve.pris).slice(-300)); fetch('/api/tache', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ geste: 'jeu', valeur: { pierres: sauve.pierres, pris } }) }).catch(() => {}); }, 800); }

const bourg = typeof creerVillage === 'function' && creerVillage({
  fermer,
  signaler(projet, texte) {
    const t = terres.get(projet);
    if (t) effets.push({ genre: texte ? 'mot' : 'nuage', texte, x: t.x, y: t.y + 150, t: performance.now() });
    reveiller();
  }
});

// Une fois un village fondé, il continue à produire dans les autres modes de travail.
suivreVillages = (agents,d) => bourg.relever(agents.map(a=>({a,projet:a.projet || 'Hors projet'})),d,true);

// Où va chaque projet : à côté du village s'ils sont un ou deux, sinon devant et derrière lui. Un agent garde sa place jusqu'à son départ.
const LARGE = 370, LONG = 420; // laisser la place aux noms et aux pierres entre deux rangées
function amenagerVallee() {
  const l = [...terres.values()], cle = JSON.stringify(l.map(t => [t.nom, t.places.length])); if (cle === cleTerres) return; cleTerres = cle;
  for (const t of l) { const n = t.places.length; t.cols = n < 2 ? 1 : n < 5 ? 2 : 3; t.w = Math.max(520, t.cols * LARGE + 40); t.h = 770 + Math.max(0, Math.ceil(n / t.cols) - 1) * LONG; }
  if (l.length < 3) l.forEach((t, i) => { t.x = (i ? -1 : 1) * (560 + t.w / 2); t.y = -t.h / 2 + 40; });
  else { const m = Math.ceil(l.length / 2), rangee = (r, haute) => { let x = -r.reduce((a, t) => a + t.w + 90, -90) / 2; for (const t of r) { t.x = x + t.w / 2; x += t.w + 90; t.y = haute ? -380 - t.h : 250; } }; rangee(l.slice(0, m), true); rangee(l.slice(m), false); }
  monde = { x0: -560, y0: -330, x1: 560, y1: 330 }; for (const t of l) { monde.x0 = Math.min(monde.x0, t.x - t.w / 2); monde.x1 = Math.max(monde.x1, t.x + t.w / 2); monde.y0 = Math.min(monde.y0, t.y); monde.y1 = Math.max(monde.y1, t.y + t.h); }
  monde = { x0: monde.x0 - 190, y0: monde.y0 - 150, x1: monde.x1 + 190, y1: monde.y1 + 170 }; solCle = '';
  if (JEU) dimensionnerVallee();
  const libre = (x, y, r) => !(x > -565 && x < 280 && y > 115 && y < 475) && [[-400, -110], [350, -130], [430, 130]].every(([a, b]) => Math.hypot(x - a, (y - b) * 1.3) > 190) && Math.hypot(x / 470, y / 290) > 1 && !l.some(t => Math.abs(x - t.x) < t.w / 2 + r && y > t.y - 40 && y < t.y + t.h + 90 || Math.abs(x - t.x * (y - 0) / ((t.y + t.h * .55) || 1)) < 90 && y * (t.y + t.h * .5) > 0 && Math.abs(y) < Math.abs(t.y + t.h * .5)); objetsFixes = [];
  const bord = (x, y) => { const a = (x - (monde.x0 + monde.x1) / 2) / ((monde.x1 - monde.x0) / 2), b = (y - (monde.y0 + monde.y1) / 2) / ((monde.y1 - monde.y0) / 2); return a ** 4 + b ** 4; }, S = (monde.x1 - monde.x0) * (monde.y1 - monde.y0);
  for (let i = 0; i < S / 26000; i++) { const x = monde.x0 + hasard('ax', i) * (monde.x1 - monde.x0), y = monde.y0 + hasard('ay', i) * (monde.y1 - monde.y0); if (bord(x, y) < .72 && libre(x, y, 50) && !objetsFixes.some(o => Math.hypot(o.x - x, (o.y - y) * 1.6) < 95)) objetsFixes.push({ x, y, s: hasard('as', i) < .55 ? sapin : chene, n: hash('an' + i) % 3 }); }
}
const placeDe = (t, i) => ({ x: t.x + (i % t.cols - (t.cols - 1) / 2) * LARGE + 70, y: t.y + 700 + Math.floor(i / t.cols) * LONG });
const ordreAppel = { panne: 0, appel: 0, tresor: 1, combat: 2, cafe: 3, repos: 4 };
const CAMP = ' camp'; // la clairière des coffres dont le projet n'a plus de château : l'équivalent de la zone AFK. L'espace évite de la confondre avec un projet
let arrivee = true;
function situer(e, x, y) { // ses pierres le suivent
  if (e.vx !== undefined) for (const q of pierres) if (q.id === e.id && !q.vol) { q.x += x - e.vx; q.y += y - e.vy; }
  e.vx = x; e.vy = y; if (!e.pose) { e.x = x; e.y = y; e.pose = true; }
}

// À chaque relevé : qui fait quoi, et les pierres gagnées depuis la dernière fois.
jouer = (agents, d) => {
  if (!charge) {
    charge = true;
    if (DEMO) {
      const projets = [...new Set(agents.map(a => a.projet || 'Hors projet'))];
      sauve.pierres = Object.fromEntries(projets.slice(0, 2).map((nom, i) => [nom, i ? 14 : 5]));
    } else if (d.jeu?.pierres) sauve = { pierres: { ...d.jeu.pierres }, pris: { ...d.jeu.pris } };
  }
  const taches = new Map(d.taches.map(q => [q.id, q])), vus = new Set(), feu = [];
  for (const { id, avant } of agents) { // le même continue sous son vrai numéro (`reprendre`, dans bureau.js)
    const e = avant && quetes.get(avant); if (!e || quetes.has(id)) continue;
    quetes.delete(avant); e.id = id; quetes.set(id, e); const p = terres.get(e.terre)?.places; if (p) p[p.indexOf(avant)] = id;
  }
  const actifs = new Set(projetsPresents(agents).map(nom => nom || 'Hors projet')); // la même règle qu'en Fun
  for (const a of agents) {
    const q = taches.get(a.id), sorte = a.etat === 'attend' ? enPanne(a) ? 'panne' : 'appel' : a.etat === 'travail' ? a.genre === 'cafe' ? 'cafe' : 'combat' : q?.type === 'fini' && !q.geste && !q.poste ? 'tresor' : 'repos'; vus.add(a.id);
    let e = quetes.get(a.id); const neuf = !e; if (neuf) quetes.set(a.id, e = { id: a.id, n: hash(a.id) % MONSTRES.length }); const ancienne = e.sorte; Object.assign(e, { a, q, sorte, projet: a.projet || 'Hors projet' });
    // Sa bulle : celle du mode Fun. Un coffre y garde le nom de l'agent.
    e.d = sorte === 'tresor' ? { ...a, etat: 'travail', depuis: 0, avancement: undefined, action: q.attente ? 'À relire' : 'Coffre à ouvrir' } : a;
    if (neuf && !arrivee && a.chef) confier(a.chef, a.id);
    const lieu = sorte === 'repos' ? null : actifs.has(e.projet) ? e.projet : CAMP;
    if (e.terre && e.terre !== lieu) { const p = terres.get(e.terre)?.places; if (p) p[p.indexOf(a.id)] = null; e.terre = null; }
    if (!lieu) { feu.push(e); continue; }
    if (!e.terre) { let t = terres.get(lieu); if (!t) terres.set(lieu, t = { nom: lieu, places: [] }); const i = t.places.indexOf(null); i < 0 ? t.places.push(a.id) : t.places[i] = a.id; e.terre = lieu; if (neuf) e.pose = false; }
    if (ancienne && ancienne !== 'tresor' && sorte === 'tresor') effets.push({ genre: 'nuage', x: e.x - 150, y: e.y, t: performance.now() });
  }
  for (const [id, e] of quetes) if (!vus.has(id)) { // sa tâche est traitée : le coffre donne ses pierres au château
    const vu = 'coffre ' + id, quand = Math.floor((e.q?.t || 0) / 1000) % 1e6; if (e.sorte === 'tresor' && e.pose && sauve.pris[vu] !== quand) { sauve.pris[vu] = quand; /* une fois par travail, même après « Annuler » */ for (let i = 0; i < 3; i++) gagner(e.projet, e.x - 40 + i * 40, e.y - 30, i * 160); } const p = terres.get(e.terre)?.places; if (p) p[p.indexOf(id)] = null; quetes.delete(id); }
  // Un projet que plus personne n'occupe perd son château à l'écran, jamais ses pierres.
  for (const nom of actifs) if (!terres.has(nom)) terres.set(nom, { nom, places: [] });
  for (const [nom, t] of terres) {
    while (t.places.length && !t.places.at(-1)) t.places.pop();
    if (nom === CAMP ? !t.places.length : !actifs.has(nom)) terres.delete(nom);
  }
  for (const id of feux.keys()) if (!quetes.has(id)) feux.delete(id);
  if (ouverte?.type === 'chateau' && !terres.has(ouverte.id)) fermer();
  amenagerVallee();
  for (const [nom, t] of terres) t.places.forEach((id, i) => { const e = quetes.get(id); if (e) { const p = placeDe(t, i); situer(e, p.x, p.y); } });
  feu.forEach((e, i) => { const a = Math.PI * (.06 + .88 * (i % 6) / Math.max(1, Math.min(5, feu.length - 1))) * (feu.length < 2 ? .5 : 1) + Math.PI; situer(e, 130 + Math.cos(a) * (150 + (i / 6 | 0) * 90), 60 + Math.sin(a) * (92 + (i / 6 | 0) * 50)); });
  for (const e of quetes.values()) { const av = e.a.avancement; if (!av || !e.terre) continue; let pris = sauve.pris[e.id] || 0; if (pris > av.fait) pris = sauve.pris[e.id] = av.fait; const la = pierres.filter(p => p.id === e.id && !p.vol).length; for (let i = la; i < Math.min(4, av.fait - pris); i++) pierres.push({ id: e.id, projet: e.projet, x: e.vx - 215 + i * 62 + hasard(e.id, i) * 16, y: e.vy + 46 + hasard(e.id, 'y' + i) * 22, t: performance.now() }); }
  pierres = pierres.filter(p => p.vol || quetes.has(p.id));
  if (bourg) bourg.relever([...quetes.values()], d, false, Object.keys(sauve.pierres));
  toile_.setAttribute('aria-label', 'La Vallée · ' + [...quetes.values()].map(e =>
    e.projet + ' · ' + nomCourt(e.a) + ' · ' + (e.a.arrive ? e.a.action : EN_JEU[e.sorte])).join(' / '));
  arrivee = false; score(); if (ouverte?.id) montrerCarte(ouverte, true); reveiller();
};
function gagner(projet, x, y, retard = 0) { pierres.push({ projet, x, y, vol: performance.now() + retard, dx: x, dy: y }); sauve.pierres[projet] = (sauve.pierres[projet] || 0) + 1; garder(); }

// ---------- Le haut : ton niveau, et où aller ----------
function prochain_() {
  const l = [...quetes.values()].filter(e => e.sorte !== 'repos').sort((a, b) => ordreAppel[a.sorte] - ordreAppel[b.sorte] || (a.a.depuis || 0) - (b.a.depuis || 0)), e = l[0], nom = e && nomCourt(e.a), p = pierres.find(p => !p.vol);
  if (e?.sorte === 'panne') return [`${nom} est à terre`, e, 'appel']; if (e?.sorte === 'appel') return [`${nom} a besoin de toi`, e, 'appel']; if (e?.sorte === 'tresor') return [`Un coffre à ouvrir : ${nom}`, e, '']; if (p) return ['Des pierres à ramasser', p, ''];
  return [e?.sorte === 'combat' ? 'Tes compagnons se battent' : 'Tout est calme : lance une mission', { panneau: true }, ''];
}
function score() {
  const n = total(), r = rangJoueur(n), a = PALIERS[r] * 3, b = (PALIERS[r + 1] ?? PALIERS[r]) * 3, [t, , k] = prochain_(); vuNiveau.textContent = `${TITRES[r]} · niveau ${r + 1}`; jauge.style.width = (b > a ? (n - a) / (b - a) * 100 : 100) + '%'; vuPierres.textContent = `${n} pierre${n > 1 ? 's' : ''}`; if (but.textContent !== t) but.textContent = t; but.className = 'j-but ' + k;
}
but.addEventListener('click', () => {
  const [, e] = prochain_(), cible = e.panneau ? PANNEAU : e.sorte ? cibleDe(e) : e;
  centrerSur(cible);
  if (cible.type) toucher(cible); else ramasser(cible);
});
but.type = 'button';

// ---------- Rencontres ----------
const PANNEAU = { type: 'panneau', x: -240, y: 40 }, cibleDe = e => ({ type: 'agent', id: e.id, x: e.x, y: e.y }), chateauDe = t => ({ type: 'chateau', id: t.nom, x: t.x, y: t.y + 190 });
const cibles = () => [PANNEAU, ...[...quetes.values(), ...(vigile ? [vigile] : [])].map(cibleDe), ...[...terres.values()].filter(t => t.nom !== CAMP).map(chateauDe)];
// Un agent s'ouvre comme en Fun : en tête de la liste, puis sa fenêtre. Le bandeau passe en plus sur son projet. Le reste a sa fiche.
function toucher(c) {
  if (c.type !== 'agent') { cliquerAgent(null); return montrerCarte(c); }
  fermer(); const projet = quetes.get(c.id)?.projet; if (projet && bourg && projet !== bourg.projet) bourg.choisir(projet);
  cliquerAgent(c.id);
}
function centrerSur(c) {
  vallee.deplacer((cx - c.x) * K, (cy - c.y + (c.type ? 100 : 24)) * K);
}
function ramasser(p) {
  if (p.vol) return;
  p.vol = performance.now(); p.dx = p.x; p.dy = p.y;
  sauve.pris[p.id] = (sauve.pris[p.id] || 0) + 1;
  sauve.pierres[p.projet] = (sauve.pierres[p.projet] || 0) + 1;
  effets.push({ genre: 'mot', texte: '+1 pierre', x: p.x, y: p.y - 60, t: p.vol });
  garder(); score(); reveiller();
}
const court_ = (t, n = 320) => { t = String(t || '').replace(/[*_`#>]+/g, '').replace(/\s+/g, ' ').trim(); return t.length > n ? t.slice(0, n - 1).trimEnd() + '…' : t; };
const EN_JEU = { combat: 'En mission', appel: 'Te demande', panne: 'À terre', tresor: 'Mission finie', cafe: 'Fait une pause', repos: 'Se repose' };
function montrerCarte(c, relire) {
  const projet = c.type === 'chateau' ? c.id : '';
  if (!relire && projet && bourg && projet !== bourg.projet) bourg.choisir(projet);
  ouverte = c; let titre, sous, texte, l = [];
  if (c.type === 'panneau') { const n = travailVu.file.length; titre = 'Panneau des missions'; sous = 'Au village'; texte = `Choisis un projet et une IA : un nouveau compagnon part à l'aventure.${n ? ` ${n > 1 ? `${n} missions gardées` : 'Une mission gardée'} pour plus tard ${n > 1 ? 't\'attendent' : 't\'attend'} dans la liste.` : ''}`; l = [['mission', 'Nouvelle mission']]; }
  else { const n = sauve.pierres[c.id] || 0, r = rang(n), s = PALIERS[r + 1]; titre = `Château de ${c.id}`; sous = `Niveau ${r} · ${n} pierre${n > 1 ? 's' : ''}`; texte = s ? `Encore ${s - n} pierre${s - n > 1 ? 's' : ''} pour l'agrandir. Chaque étape finie en laisse une, et chaque coffre en donne trois.` : 'Il est terminé. Quel château !'; }
  if (bourg && c.type === 'chateau') {
    const p = bourg.progression(c.id);
    sous += ' · ' + p.titre + ' · ' + p.xp + ' XP';
    l = [['construire', 'Construire et améliorer']];
  }
  const cle = JSON.stringify([titre, sous, texte, l]); if (relire && carte.dataset.cle === cle) return; carte.dataset.cle = cle; const foyer = carte.contains(document.activeElement) && document.activeElement.dataset.geste;
  const x = elt('button', 'rond', dessinIcone('M7 7l10 10M17 7L7 17')); x.setAttribute('aria-label', 'Fermer'); x.title = 'Fermer (Échap)'; x.dataset.geste = 'fermer';
  const ligneB = elt('div', 'j-gestes', ...l.map(([g, t]) => { const b = elt('button', '', t); b.dataset.geste = g; return b; })); carte.replaceChildren(...[elt('div', 'j-texte', elt('h2', '', titre), elt('p', 'j-sous', sous), elt('p', '', texte), l.length && ligneB), x].filter(Boolean)); carte.hidden = false;
  if (foyer) carte.querySelector(`[data-geste="${foyer}"]`)?.focus({ preventScroll: true }); else if (!relire) carte.focus({ preventScroll: true }); // jamais sur un bouton : Entrée ou Espace ne doit rien lancer par surprise
}
function fermer() { if (carte.hidden) return; const la = carte.contains(document.activeElement); ouverte = null; carte.hidden = true; delete carte.dataset.cle; if (la) document.activeElement.blur(); }
carte.addEventListener('click', e => { const g = e.target.closest('button')?.dataset.geste, c = ouverte; if (!g || !c) return; if (g === 'fermer') return fermer(); if (g === 'construire') return bourg.ouvrir('chateau'); if (g === 'mission') { fermer(); parId('nouvelle').click(); } });

// ---------- Caméra de la Vallée ----------
function creerCamera(centre, limites, placer) {
  let base, plafond, dx = 0, dy = 0, facteur = 1, vise = 1, ancre = null, recentrage = false;
  function echelle(k, dpr) {
    base = k; plafond = Math.max(1.2, 1.7 / dpr / base);
    facteur = Math.min(facteur, plafond); vise = Math.min(vise, plafond);
    return base * facteur;
  }
  function situer() {
    const [w, h] = limites();
    dx = Math.max(-w, Math.min(w, dx)); dy = Math.max(-h, Math.min(h, dy));
    placer(dx, dy);
    parId('recentrer').hidden = vise === 1 && facteur === 1 && Math.hypot(dx, dy) < .01;
  }
  function deplacer(x, y) {
    recentrage = false; vise = facteur; ancre = null;
    dx += x / K; dy += y / K;
    situer(); reveiller();
  }
  function zoom(f, x, y) {
    if (!base) return;
    const [a, b] = centre();
    recentrage = !f;
    vise = f ? Math.max(.5, Math.min(plafond, vise * f)) : 1;
    ancre = f ? { x: (x ?? a) - a, y: (y ?? b) - b } : null;
    reveiller();
  }
  function ajuster(dt) {
    if (!recentrage && facteur === vise) return false;
    const ancien = K, pas = CALME ? 1 : 1 - Math.exp(-Math.min(.05, dt) / .085);
    facteur = CALME || Math.abs(Math.log(vise / facteur)) < .002 ? vise : facteur * (vise / facteur) ** pas;
    K = base * facteur;
    if (recentrage) {
      dx *= 1 - pas; dy *= 1 - pas;
      if (Math.hypot(dx, dy) < .5) { dx = dy = 0; recentrage = false; }
    } else if (ancre) {
      dx += ancre.x * (1 / K - 1 / ancien); dy += ancre.y * (1 / K - 1 / ancien);
    }
    situer();
    return recentrage || facteur !== vise;
  }
  return { echelle, situer, deplacer, zoom, ajuster };
}

const centre = () => cadreVallee;
const limites = () => [(monde.x1 - monde.x0) / 2, (monde.y1 - monde.y0) / 2];
const vallee = creerCamera(centre, limites, (dx, dy) => {
  cx = (monde.x0 + monde.x1) / 2 - dx;
  cy = (monde.y0 + monde.y1) / 2 - dy;
});
function dimensionnerVallee() {
  if (!JEU) return;
  const w = scene.clientWidth, h = scene.clientHeight;
  if (!w || !h) return;
  const [largeur, hauteur] = limites(), q = devicePixelRatio || 1;
  const gauche = parId('tableau').offsetWidth ? 316 : 0, droite = w - (replie ? 0 : 396);
  // Les réserves et les commandes occupent parfois deux lignes.
  const debut = bourg ? bourg.basBandeau + 5 : 129, fin = (haut.offsetTop || h - 60) - 5;
  cadreVallee = [(gauche + droite) / 2, (debut + fin) / 2, (droite - gauche) / 2, debut, fin];
  const base = Math.max(.035, Math.min(.62, (centre()[2] - 10) / (largeur + 70), (fin - debut) / (2 * hauteur + 120)));
  const k = vallee.echelle(base, q);
  if (toile_.width !== Math.round(w * q) || toile_.height !== Math.round(h * q)) { toile_.width = Math.round(w * q); toile_.height = Math.round(h * q); }
  if (cv.width !== toile_.width) cv.width = toile_.width; // les bulles de Fun y lisent la place libre
  if (k !== K || q !== DPR) { K = k; DPR = q; images.clear(); solCle = ''; }
  replieVu = replie; vallee.situer(); reveiller();
}
const observer = new ResizeObserver(dimensionnerVallee);
observer.observe(parId('scene')); observer.observe(haut); observer.observe(parId('tableau'));
if (bourg) observer.observe(bourg.barre);
entrerJeu = v => { JEU = v; prise = null; if (bourg) bourg.entrer(v); fermer(); jets = []; survol = null; arrivee = true; if (v) { solCle = ''; dimensionnerVallee(); } };

// ---------- Clavier et souris ----------
const visible = () => (document.body.dataset.onglet || 'bureau') === 'bureau';
addEventListener('keydown', e => {
  if (!JEU || !visible() || document.querySelector('dialog:modal') || e.ctrlKey || e.altKey || e.metaKey || e.target.closest?.('input, textarea, select, [contenteditable], [role=tablist], dialog')) return;
  const libre = !e.target.closest?.('button, a');
  if (e.key === 'Escape') return fermer();
  if (e.repeat || !(e.code === 'KeyE' || libre && e.code === 'Space')) return;
  e.preventDefault();
  if (!carte.hidden) fermer(); else if (e.code === 'Space' && bourg) bourg.ouvrir(); else montrerCarte(PANNEAU);
});

function cibleVallee(e) {
  const r = toile_.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
  const fl = fleches.find(f => Math.hypot(x - f.x, y - f.y) < 34);
  if (fl) return { ...cibleDe(fl.e), recentrer: true };
  const [a, b] = centre(), X = (x - a) / K + cx, Y = (y - b) / K + cy;
  let proche = null, distance = Math.max(34, 12 / K);
  for (const p of pierres) if (!p.vol) {
    const d = Math.hypot(X - p.x, Y - p.y + 24);
    if (d < distance) { proche = p; distance = d; }
  }
  if (proche) return { pierre: proche };
  let cible = null, ecart = 1;
  for (const c of cibles()) {
    const h = c.type === 'chateau' ? 320 : c.type === 'panneau' ? 220 : 300;
    const w = c.type === 'chateau' ? 215 : c.type === 'panneau' ? 120 : quetes.get(c.id)?.sorte === 'tresor' || Y < c.y - 220 ? 160 : 85;
    const dx = Math.abs(X - c.x) / w;
    if (dx < ecart && Y >= c.y - h && Y <= c.y + (c.type === 'chateau' ? 110 : 25)) { ecart = dx; cible = c; }
  }
  if (cible) return cible;
  return batisses().find(p => Math.abs(X - p.x) < p.w && Y > p.y - p.h && Y < p.y + 35);
}
const cliquable = e => !!cibleVallee(e);
toile_.addEventListener('pointerdown', e => {
  if (e.button > 1 || prise) return;
  e.preventDefault(); glisse = false;
  prise = { id: e.pointerId, x: e.clientX, y: e.clientY };
  toile_.setPointerCapture(e.pointerId);
});
toile_.addEventListener('pointermove', e => {
  if (!prise) {
    const cible = cibleVallee(e), avantSurvol = survol; survol = cible?.type === 'agent' ? cible.id : null; if (survol !== avantSurvol) reveiller();
    const agent = cible?.type === 'agent' && quetes.get(cible.id);
    toile_.style.cursor = cible ? 'pointer' : 'grab';
    toile_.title = agent ? [agent.projet, agent.a.nom, agent.a.action || EN_JEU[agent.sorte]].join(' · ')
      : cible?.batiment ? bourg.projet + ' · ' + (gestionVillage.quartier[cible.batiment]?.nom || gestionVillage.batiments[cible.batiment].noms[bourg.niveaux[cible.batiment]])
      : cible?.type === 'chateau' ? cible.id + ' · ' + bourg.progression(cible.id).xp + ' XP'
      : cible?.pierre ? 'Ramasser la pierre' : aideCarte;
    return;
  }
  if (prise.id !== e.pointerId) return;
  const x = e.clientX - prise.x, y = e.clientY - prise.y;
  if (!glisse && Math.hypot(x, y) < 5) return;
  glisse = true; toile_.style.cursor = 'grabbing';
  prise.x = e.clientX; prise.y = e.clientY;
  vallee.deplacer(x, y);
});
toile_.addEventListener('pointerleave', () => { survol = null; });
for (const nom of ['pointerup', 'pointercancel', 'lostpointercapture']) toile_.addEventListener(nom, e => {
  if (prise?.id !== e.pointerId) return;
  prise = null; toile_.style.cursor = 'grab';
});
toile_.addEventListener('click', e => {
  if (glisse || e.detail > 1) return;
  const c = cibleVallee(e);
  if (!c?.type) cliquerAgent(null);
  if (!c) return fermer();
  if (c.pierre) return ramasser(c.pierre);
  if (c.batiment) return bourg.ouvrir(c.batiment);
  if (c.recentrer) centrerSur(c);
  toucher(c);
});
toile_.addEventListener('dblclick', e => {
  if (glisse) return;
  if (clique) ouvrirAgent(clique); else if (!cliquable(e)) zoomerJeu();
});
toile_.addEventListener('wheel', e => {
  e.preventDefault();
  const r = toile_.getBoundingClientRect();
  vallee.zoom(Math.exp(-Math.max(-240, Math.min(240, e.deltaY * (e.deltaMode ? 32 : 1))) * .0016), e.clientX - r.left, e.clientY - r.top);
}, { passive: false });
zoomerJeu = f => vallee.zoom(f);

// ---------- Le sol ---------- une grande image, refaite quand la carte, la lumière ou le zoom changent
function contour(e) { const X = (monde.x0 + monde.x1) / 2, Y = (monde.y0 + monde.y1) / 2, A = (monde.x1 - monde.x0) / 2 + e, B = (monde.y1 - monde.y0) / 2 + e, n = 44, pts = []; for (let i = 0; i < n; i++) { const a = i / n * 6.2832, c = Math.cos(a), s = Math.sin(a), b = 1 + (hasard('co', i) - .5) * .07; pts.push([X + Math.sign(c) * Math.abs(c) ** .6 * A * b, Y + Math.sign(s) * Math.abs(s) ** .6 * B * b]); } return chemin(pts, 1e4); }
function peindreSol() {
  const z = Math.min(K * DPR, 1.2, 8000 / Math.max(monde.x1 - monde.x0 + 300, monde.y1 - monde.y0 + 300)), M = 130, x0 = monde.x0 - M, y0 = monde.y0 - M, w = monde.x1 - monde.x0 + M * 2, h = monde.y1 - monde.y0 + M * 2 + 40, c = document.createElement('canvas'), av = [g, OX, OY]; c.width = Math.ceil(w * z); c.height = Math.ceil(h * z); g = c.getContext('2d'); g.setTransform(z, 0, 0, z, -x0 * z, -y0 * z); OX = OY = 0;
  g.save(); g.translate(0, 62); plein(contour(34), '#ffffff', .28); plein(contour(14), '#ffffff', .4); g.restore(); g.save(); g.translate(0, 44); plein(contour(0), '#b98f5c'); g.restore(); plein(contour(0), '#f2dca6'); const pre = contour(-44); plein(pre, HERBE[0]); g.save(); g.clip(pre);
  for (let i = 0; i < w * h / 42000; i++) plein(rond(x0 + hasard('tx', i) * w, y0 + hasard('ty', i) * h, 60 + hasard('tr', i) * 90, 28 + hasard('tr', i) * 40), HERBE[1 + i % 2], .3);
  const l = [...terres.values()]; for (const [W, k] of [[84, CHEMIN[1]], [70, CHEMIN[0]]]) { for (const t of l) { const b = t.y + (t.y < -300 || l.length < 3 ? t.h * (l.length < 3 ? .62 : .86) : 300); ligne(`M0 40 Q${t.x * .35} ${b * .75} ${t.x} ${b}`, W, k); } plein(rond(30, 40, 350 + W / 4, 200 + W / 4), k); }
  for (const t of l) { const k = t.nom === CAMP ? '#d8b36a' : teinte(t.nom === 'Hors projet' ? '' : t.nom), r = rr(t.x - t.w / 2, t.y + 400, t.w, t.h - 380, 90); plein(r, melange(HERBE[2], k, .3)); g.save(); g.setLineDash([26, 20]); ligne(r, 6, melange(k, '#ffffff', .35)); g.restore(); if (t.places.length) t.places.forEach((_, i) => { const p = placeDe(t, i); plein(rond(p.x - 80, p.y + 8, 150, 50), CHEMIN[0], .75); }); }
  for (let i = 0; i < w * h / 15000; i++) { const x = x0 + hasard('fx', i) * w, y = y0 + hasard('fy', i) * h; if (i % 3) ligne(`M${x - 7} ${y - 11} L${x} ${y} L${x + 1} ${y - 15} M${x} ${y} L${x + 9} ${y - 10}`, 3, '#7dab52'); else { const k = ['#ffffff', '#ffd257', '#ff9db0', '#b9a2ff'][hash('fk' + i) % 4]; for (let j = 0; j < 4; j++) plein(rond(x + Math.cos(j * 1.57) * 5, y + Math.sin(j * 1.57) * 4, 4), k); plein(rond(x, y, 3), '#fff2b8'); } }
  g.restore(); eclairer(); [g, OX, OY] = av; sol = { c, x0, y0, z };
}

// Les trois maisons de la place montrent les améliorations du projet choisi.
// Chaque terre garde en plus son propre château de pierres et ses agents.
const maisons = [
  { batiment: 'auberge', x: -400, y: -110, w: 158, h: 220, couleur: '#d9785a' },
  { batiment: 'chateau', x: 350, y: -130, w: 160, h: 235, couleur: '#5f8fc4' },
  { batiment: 'ateliers', x: 430, y: 130, w: 150, h: 206, couleur: '#c9a24a' }
];
function batisses() {
  if (!bourg) return [];
  if (!bourg.quartier) return maisons;
  return maisons.concat(gestionVillage.parcelles.map((batiment, i) => ({
    batiment, x: -420 + i * 240, y: 225, w: 105, h: 145
  })));
}
function dessinerPlace(mets, tic) {
  const niveaux = bourg.niveaux, stade = bourg.progression(bourg.projet).stade;
  for (const {batiment, x, y, couleur} of batisses()) {
    const niveau = niveaux[batiment] || 0;
    mets(y, () => {
      if (!couleur) return poser(edificeVillage(batiment, niveau, tic(140, 8)), x, y, false, .49);
      if (!niveau) return poser(maison(couleur), x, y);
      if (batiment === 'ateliers') return poser(atelierVillage('forge', null, niveau), x - 60, y, false, .85);
      const edifice = image(batiment + 'Vallee|' + niveau, 1000, 1000, 500, 835, () => {
        if (batiment === 'chateau') chateauVillage(niveau); else aubergeVillage(niveau);
      });
      poser(edifice, x - 42, y + 22, false, .37);
    });
  }
  if (stade) mets(-165, () => poser(image('fontaineVallee|' + stade, 400, 480, 200, 355, () => monumentVillage(stade)), -60, -165, false, .65));
}

// ---------- Comme en Fun ----------
// Les bulles, les liens et les boules de papier de bureau.js et papier.js, posés sur cette carte. Un agent de la Vallée se présente à eux comme un personnage de la pièce.
const gens = new Map(), PANCARTE = { route: [] };
acteurJeu = id => {
  const e = quetes.get(id); if (!e) { gens.delete(id); return; }
  let p = gens.get(id); if (!p) gens.set(id, p = { id, but: {}, pose: 999 });
  return Object.assign(p, { d: e.d, x: e.x, y: e.y, sorte: e.sorte, route: e.marche ? [0] : [], auBureau: !e.marche && /combat|appel|panne/.test(e.sorte) });
};
sommetJeu = p => { const h = look(p.d).haut * .96; return p.sorte === 'panne' && !bouge(p) ? [p.x + 10, p.y - 150] : p.sorte === 'tresor' && !bouge(p) ? [p.x + 66, p.y - h - 198] : [p.x, p.y - h - (p.auBureau ? 188 : 178)]; };
function commeEnFun(f) {
  const [a, b] = centre(); CX = a / K - cx; CY = b / K - cy; ctx = c2; liste_ = []; voile = 1;
  try { f(); for (const o of liste_) o.f(); } finally { liste_ = []; ancien = null; ctx = toile; voile = 1; }
}
function bullesVallee(t, noms) { // noms : ceux des châteaux, que les bulles évitent
  const vise = survol || choisi, liste = [...quetes.keys()].map(acteurJeu), tous = vigile ? [...liste, vigile] : liste;
  for (const id of gens.keys()) if (!quetes.has(id)) gens.delete(id);
  liens(liste.sort((a, b) => a.y - b.y), acteurJeu, vise);
  const debut = liste_.length; indicePlace = 0; for (const n of noms) caser(PANCARTE, [n]);
  for (const p of [...tous].sort((a, b) => rangBulle(a) - rangBulle(b))) {
    const [x, y] = sommet(p); voile = p.id === vise ? 0 : 1;
    if (p === vigile) etiquette(p, x, y);
    else if (p.sorte === 'repos') afk(p, x, y, CALME ? 1 : Math.floor((t + hash(p.id) % 3000) / 700) % 3);
    else if (!bouge(p)) bulle(p, x, y, false, p.sorte === 'appel' && patience(p.d, heure()) < 2 && !CALME ? Math.sin(t / 220) * 5 : 0);
  }
  liste_.push(...liste_.splice(debut).reverse());
  voile = 1; const p = vise && (vise === 'vigile' ? vigile : acteurJeu(vise)); if (p) bulle(p, ...sommet(p), true);
}
// Le gardien : mêmes règles qu'en Fun (ronde, dans bureau.js), avec les places d'ici.
const RONDE_ = [[-60, 150], [300, 150], [130, -60]], surveillable = id => { const e = quetes.get(id); return e?.terre && e.sorte !== 'tresor' ? e : null; };
garderVallee = s => {
  if (!s) { if (vigile) { if (choisi === 'vigile') choisi = null; vigile = null; } return; }
  vigile ||= { id: 'vigile', x: -60, y: 150, vx: -60, vy: 150, route: [], but: null, pose: 999, tour: 0, attente: 0, d: GARDIEN_D };
  vigile.liste = s.surveille;
};
function rondeVallee(dt) {
  const v = vigile; if (!v) return; const la = v.d.chef; v.attente -= dt * 1000; if (la && !surveillable(la)) v.attente = 0;
  const c = v.liste.find(s => s.verifie && surveillable(s.id)), viserAgent = id => { v.but = viser({ garde: id, pose: 'garde' }, quetes.get(id).a); };
  if (!v.marche && !(c ? la === c.id || la && v.attente > 0 : v.attente > 0)) {
    const l = v.liste.filter(s => surveillable(s.id)); if (!c) v.tour++;
    if (c) viserAgent(c.id); else if (l.length && v.tour % 3) viserAgent(l[v.tour % l.length].id); else { v.but = viser({ pose: 'debout' }); [v.vx, v.vy] = RONDE_[v.tour % 3]; }
    v.attente = c ? 6000 : 40000;
  }
  const e = v.d.chef && surveillable(v.d.chef); if (e) { v.vx = e.vx + 125; v.vy = e.vy + 16; }
  marcheVers(v, dt); v.route = v.marche ? [0] : [];
}

// ---------- Chaque image ----------
const ecran = (X, Y) => { const [a, b] = centre(); return [(a + (X - cx) * K) * DPR, (b + (Y - cy) * K) * DPR]; };
function poser(s, X, Y, miroir, taille = 1) { const [x, y] = ecran(X, Y), z = K * DPR * taille; if (x < -s.w * z || x > toile_.width + s.w * z || y < -s.h * z || y > toile_.height + s.h * z) return; c2.save(); c2.translate(Math.round(x), Math.round(y)); if (miroir) c2.scale(-1, 1); c2.drawImage(s.c, Math.round(-s.ox * z), Math.round(-s.oy * z), Math.ceil(s.w * z), Math.ceil(s.h * z)); c2.restore(); }
function etiq(X, Y, lignes, fond, encre, bord, projet = false) { // un petit cartouche centré ; lignes : [texte, gras]
  const [x, y] = ecran(X, Y), q = DPR * Math.min(1, K / (projet ? .21 : .27)), h = 15 * q;
  c2.save(); c2.textAlign = 'center'; c2.textBaseline = 'middle'; const pol = b => `${b ? 700 : 500} ${(b ? 12.5 : 11.5) * q}px ${POLICE}`, max = (projet ? 500 : LARGE) * K * DPR - 24 * q;
  const T = lignes.map(([t, b]) => { const l = mesurerLigne(t, b ? 700 : 500, (b ? 12.5 : 11.5) * q, max); return [l.texte, b, l.largeur]; });
  const w = Math.max(...T.map(l => l[2])) + 18 * q, H = h * T.length + 8 * q, r = new Path2D(); r.roundRect(Math.round(x - w / 2), Math.round(y - H), w, H, 9 * q); c2.fillStyle = fond; c2.fill(r); if (bord) { c2.strokeStyle = bord; c2.lineWidth = 2 * q; c2.stroke(r); } c2.fillStyle = encre; T.forEach(([t, b], i) => { c2.font = pol(b); c2.fillText(t, x, y - H + 4 * q + h * (i + .5)); }); c2.restore(); return [x - w / 2, y - H, x + w / 2, y];
}
const COEUR = new Path2D('M0 5 C-9 -2 -8 -9 -3.6 -9 C-1.500 -9 0 -7 0 -6 C0 -7 1.500 -9 3.600 -9 C8 -9 9 -2 0 5Z');
function coeurs(X, Y, av) { const n = Math.min(10, av.total), reste = Math.ceil((av.total - av.fait) / av.total * n), [x, y] = ecran(X, Y); for (let i = 0; i < n; i++) { c2.save(); const q = DPR * Math.min(1, K / .45); c2.translate(x + (i - (n - 1) / 2) * 16 * q, y); c2.scale(q, q); c2.lineWidth = 3; c2.strokeStyle = '#3a1420'; c2.stroke(COEUR); c2.fillStyle = i < reste ? '#ff5468' : '#8b7480'; c2.fill(COEUR); c2.restore(); } }
const marcheVers = (e, dt) => { const dx = e.vx - e.x, dy = e.vy - e.y, d = Math.hypot(dx, dy); if (CALME || d < 3) { e.marche = false; e.x = e.vx; e.y = e.vy; return; } const v = Math.min(d, Math.max(330, d) * dt); e.x += dx / d * v; e.y += dy / d * v; e.marche = true; e.dos = dy < -Math.abs(dx) * .2; e.miroir = dx > 0; e.pas = (e.pas || 0) + v; };
imageJeu = t => { // rend l'attente avant la prochaine image, en ms, ou 0
  if (!visible()) return 400;
  if (!toile_.width || !toile_.height) return 200;
  const now = performance.now(), dt = Math.min(.06, (t - avant) / 1000 || 0); avant = t;
  if (replie !== replieVu) dimensionnerVallee();
  const transition = vallee.ajuster(dt);
  if (LUM.cle !== lumVue) { lumVue = LUM.cle; images.clear(); solCle = ''; }
  const cle = K + '|' + DPR + '|' + cleTerres;
  if (!solCle || !transition && cle !== solCle) { images.clear(); solCle = cle; peindreSol(); }
  vrai = t; for (const e of quetes.values()) marcheVers(e, dt); rondeVallee(dt); jouerPapiers();
  const [a, b, moitie] = centre(), W = monde.x1 - monde.x0 + 200, H = monde.y1 - monde.y0 + 200;
  c2.setTransform(1, 0, 0, 1, 0, 0); c2.fillStyle = selon(...MER); c2.fillRect(0, 0, toile_.width, toile_.height); const tic = (ms, n) => CALME ? 0 : Math.floor(t / ms) % n;
  c2.strokeStyle = 'rgba(255,255,255,.4)'; c2.lineCap = 'round'; c2.lineWidth = 2 * DPR; for (let i = 0; i < 70; i++) { const [x, y] = ecran(monde.x0 - 900 + hasard('vx', i) * (W + 1600), monde.y0 - 700 + hasard('vy', i) * (H + 1200)), d = (CALME ? 0 : Math.sin(t / 1100 + i) * 7) * DPR; if (x < -40 || y < -9 || x > toile_.width + 40 || y > toile_.height + 9) continue; c2.beginPath(); c2.moveTo(x + d, y); c2.quadraticCurveTo(x + d + 7 * DPR, y - 5 * DPR, x + d + 14 * DPR, y); c2.quadraticCurveTo(x + d + 21 * DPR, y - 5 * DPR, x + d + 28 * DPR, y); c2.stroke(); }
  { const [x, y] = ecran(sol.x0, sol.y0), z = K * DPR / sol.z; c2.drawImage(sol.c, Math.round(x), Math.round(y), sol.c.width * z, sol.c.height * z); }
  const o = [], mets = (y, f) => o.push([y, f]), textes = [], noms = [], f4 = tic(190, 4); fleches = [];
  for (const q of objetsFixes) mets(q.y, () => poser(q.s(q.n), q.x, q.y));
  dessinerPlace(mets, tic);
  mets(PANNEAU.y, () => poser(panneauMissions(), PANNEAU.x, PANNEAU.y)); mets(60, () => poser(feuDeCamp(tic(100, 8)), 130, 60));
  mets(-150, () => poser(poteau(), 140, -150)); mets(-149, () => poser(horloge('X', 1, ...heureEtDate()), 42, -324));
  if (vigile) { const v = vigile, l = look(v.d); mets(v.y, () => poser(v.marche ? debout(l, v.dos, 'marche', Math.floor(v.pas / 26) % 6) : debout(l, false, v.but?.pose || 'debout', 0), v.x, v.y, v.marche && v.miroir)); }
  for (const T of terres.values()) {
    if (T.nom === CAMP) { mets(T.y + 260, () => poser(tente(), T.x, T.y + 260)); textes.push(() => noms.push(etiq(T.x, T.y + 292, [['Coffres', 1]], '#4a4136', '#ffffff', '', true))); continue; }
    const k = teinte(T.nom === 'Hors projet' ? '' : T.nom), n = sauve.pierres[T.nom] || 0;
    const choisi = T.nom === bourg.projet;
    mets(T.y + 180, () => poser(chateau(k, rang(n), tic(420, 2)), T.x, T.y + 180));
    textes.push(() => noms.push(etiq(T.x, T.y + 292, [[T.nom, 1]], melange(k, '#1c1a22', .62), '#ffffff', choisi ? OR_[0] : '', true)));
  }
  for (const e of quetes.values()) {
    const l = look(e.a), dec = hash(e.id) % 4000, s = CALME ? 0 : Math.sin((t + dec) / 700) * 2, k = teinte(e.a.projet), f = CALME ? 0 : Math.floor((t + dec) / 190) % 4, av = e.a.avancement, jet = e.sorte === 'panne' ? '' : gesteDe(e.id), tremble = secousse(e.id); if (e.marche) { mets(e.y, () => poser(debout(l, e.dos, 'marche', Math.floor(e.pas / 26) % 6), e.x, e.y, e.miroir)); continue; }
    for (const [n, a] of feuDe(e, t)) mets(e.y + 6, () => { c2.globalAlpha = a; poser(feu(n, true, (tic(100, 8) + hash(e.id)) % 8), e.x + 105, e.y - 100); c2.globalAlpha = 1; });
    if (e.sorte === 'cafe') { const c = pauseCafe(t + dec * 7); mets(e.y - 2, () => poser(souche(), e.x, e.y)); mets(e.y, () => poser(debout(l, false, 'boit', c.boit ? 1 : 0), e.x + tremble, e.y - 14 + s * .4)); if (e.a.arrive) mets(e.y + 4, () => poser(sac(k), e.x + 88, e.y + 6)); continue; }
    if (e.sorte === 'repos') { mets(e.y - 2, () => poser(souche(), e.x, e.y)); mets(e.y, () => poser(debout(l, false, 'debout', 0), e.x + tremble, e.y - 14 + s * .4, e.x < 130)); continue; }
    if (e.sorte === 'tresor') { mets(e.y, () => poser(coffre(k, f), e.x - 60, e.y)); mets(e.y - 30, () => poser(debout(l, false, 'debout', 1), e.x + 66, e.y - 24 + s * .5)); continue; }
    const m = e.sorte === 'combat' ? f > 1 ? 'touche' : 'va' : e.sorte === 'panne' ? 'rit' : 'dort', ko = e.sorte === 'panne'; mets(e.y - 4, () => poser(monstre(e.n, f, m), e.x - 150 - (m === 'touche' ? 9 : 0), e.y + 2));
    mets(e.y, () => { if (ko) { poser(assomme(l, e.a.signal === 'coupe'), e.x + 26, e.y); return; } poser(auBureau(l, jet || (e.sorte === 'appel' ? poseSignal(e.a, heure()) : 'travail')), e.x + tremble, e.y + s * .6); if (/vise|lance/.test(jet)) poser(brasClavier(l, 0, true), e.x, e.y); else poser(bras(e.sorte === 'appel' ? 'leve' : ARMES[e.a.genre] || 'epee', l, f), e.x, e.y); if (f === 2 && e.sorte === 'combat') eclats_(e.x - 106, e.y - 62); });
    textes.push(() => { if (e.sorte !== 'combat') poser(point(f4), e.x - 150, e.y - 176); if (av && !ko) coeurs(e.x - 150, e.y - 158, av); });
    if (e.sorte !== 'combat') { const [x, y] = ecran(e.x - 40, e.y - 110), g0 = a - moitie + 26, d0 = a + moitie - 26, h0 = cadreVallee[3] + 24, b0 = cadreVallee[4] - 24, px = x / DPR, py = y / DPR; if (px < g0 - 20 || px > d0 + 20 || py < h0 - 50 || py > b0 + 50) fleches.push({ e, x: Math.max(g0 + 14, Math.min(d0 - 14, px)), y: Math.max(h0, Math.min(b0, py)), a: Math.atan2(py - b, px - a) }); }
  }
  for (const p of pierres) if (!p.vol) mets(p.y, () => poser(pierre(teinte(p.projet === 'Hors projet' ? '' : p.projet), CALME ? 0 : (f4 + hash(p.id)) % 4), p.x, p.y));
  o.sort((p, q) => p[0] - q[0]); for (const [, f] of o) f(); for (const f of textes) f(); commeEnFun(() => { const sol = []; papiersAuSol(sol); for (const p of sol) p.f(); bullesVallee(t, noms); papiersEnLair(); });
  pierres = pierres.filter(p => { if (!p.vol) return true; const T = terres.get(p.projet), e = (now - p.vol) / 750; if (e < 0) return true; if (e >= 1 || !T) { if (T) effets.push({ genre: 'nuage', petit: 1, x: T.x, y: T.y + 90, t: now }); score(); return false; } const q = e * e * (3 - 2 * e); poser(pierre(teinte(p.projet === 'Hors projet' ? '' : p.projet), 0), p.dx + (T.x - p.dx) * q, p.dy + (T.y + 110 - p.dy) * q - Math.sin(e * 3.14) * 190); return true; });
  effets = effets.filter(e => { const q = (now - e.t) / 900; if (q >= 1) return false; const [x, y] = ecran(e.x, e.y); c2.save(); c2.globalAlpha = 1 - q; if (e.genre === 'mot') { c2.font = `800 ${15 * DPR}px ${POLICE}`; c2.textAlign = 'center'; c2.lineWidth = 4 * DPR; c2.lineJoin = 'round'; c2.strokeStyle = '#4a3208'; c2.fillStyle = OR_[0]; c2.strokeText(e.texte, x, y - q * 40 * DPR); c2.fillText(e.texte, x, y - q * 40 * DPR); } else { c2.fillStyle = '#fffaf0'; for (let i = 0; i < 9; i++) { const r = (e.petit ? 60 : 110) * q ** .5 * K * DPR; c2.beginPath(); c2.arc(x + Math.cos(i * .7) * r, y - 40 * K * DPR + Math.sin(i * .7) * r * .7, (1 - q * .6) * 26 * K * DPR, 0, 7); c2.fill(); } } c2.restore(); return true; });
  for (const { e, x, y, a: q } of fleches) { c2.save(); c2.translate(x * DPR, y * DPR); c2.scale(DPR, DPR); c2.fillStyle = e.sorte === 'panne' ? '#c22c3d' : e.sorte === 'tresor' ? '#fffaf0' : JAUNE; c2.strokeStyle = '#4a3208'; c2.lineWidth = 2.5; c2.beginPath(); c2.arc(0, 0, 19, 0, 7); c2.fill(); c2.stroke(); c2.rotate(q); c2.beginPath(); c2.moveTo(24, -8); c2.lineTo(35, 0); c2.lineTo(24, 8); c2.closePath(); c2.fill(); c2.stroke(); c2.rotate(-q); c2.drawImage(tetePetite(e), -17, -17, 34, 34); c2.restore(); }
  return transition || prise ? 0 : effets.length || enVol() || vigile?.marche || pierres.some(p => p.vol) || [...quetes.values()].some(e => e.marche) ? 12 : CALME ? 400 : 60;
};
const petites = new Map(); function tetePetite(e) { const u = portrait({ id: e.id, projet: e.a.projet, mode: 'ouverts' }); let i = petites.get(u); if (!i) { i = new Image(); i.src = u; if (petites.size > 60) petites.clear(); petites.set(u, i); } return i.complete && i.naturalWidth ? i : document.createElement('canvas'); }
function eclats_(X, Y) { const [x, y] = ecran(X, Y), z = K * DPR; c2.save(); c2.strokeStyle = '#fff6cf'; c2.lineCap = 'round'; c2.lineWidth = 7 * z; for (let i = 0; i < 7; i++) { const a = i * .9; c2.beginPath(); c2.moveTo(x + Math.cos(a) * 18 * z, y + Math.sin(a) * 18 * z); c2.lineTo(x + Math.cos(a) * 38 * z, y + Math.sin(a) * 38 * z); c2.stroke(); } c2.restore(); }
}
