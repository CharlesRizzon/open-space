'use strict';
// ---------- Mode Jeu : Taverne et la Vallée ----------
// La Vallée. Chaque projet y a son château, chaque agent au travail affronte un monstre dont les cœurs sont ses vraies étapes.
// Une étape finie laisse une pierre : tu la ramasses, le château monte. Il te demande quelque chose : il lève la main, tu vas l'aider. Il a fini : un coffre attend que tu relises son travail.
// Marcher ne fait que ramasser des pierres. Tout ce qui touche un vrai agent passe par un bouton de la carte de dialogue, et par les mêmes gestes que la liste de droite.
// Chargé avant bureau.js, qui garde la main : `jouer` à chaque relevé, `imageJeu` à chaque image, `entrerJeu` au changement de mode.
let JEU = false, jouer, imageJeu, entrerJeu, zoomerJeu, suivreVillages;
{
const HERBE = ['#a9d177', '#8dbb5f', '#bfe08d'], CHEMIN = ['#ead39c', '#cfb277'], ROCHE = ['#ddd6ca', '#b4ab9d', '#958b80'], BOIS = ['#b57c4c', '#7a4a2b', '#613922'], MER = ['#2b4f8a', '#d99a86', '#58bfd0'], OR_ = ['#ffd257', '#c98f2f'], ENCRE = '#2c2a22';
const PALIERS = [0, 3, 8, 16, 28, 45], TITRES = ['Voyageur', 'Éclaireur', 'Compagnon', 'Capitaine', 'Seigneur', 'Légende']; // le nombre de pierres de chaque niveau, pour un château ; dix fois moins vite pour toi
const rang = n => PALIERS.findLastIndex(m => n >= m), rangHeros = n => PALIERS.findLastIndex(m => n >= m * 3);

// ---------- Le héros et ses compagnons ----------
CHAPEAUX.diademe = { haut: 90, devant() { ligne('M-62 -34 Q4 -52 70 -32', 9, OR_[1]); ligne('M-62 -36 Q4 -54 70 -34', 5, OR_[0]); forme(rond(-6, -46, 9), '#5fd0ff', '#2f78b8', -3, -3); } };
CHAPEAUX.couronne = { haut: 104, devant() { forme('M-56 -40 L-62 -92 L-34 -68 L-12 -104 L12 -70 L38 -100 L48 -68 L74 -88 L64 -38 Q4 -62 -56 -40Z', ...OR_, -6, -5); for (const [x, y, k] of [[-28, -56, '#e8505a'], [6, -62, '#5fd0ff'], [38, -56, '#7fd97a']]) plein(rond(x, y, 6), k); } };
function capeDevant(l, x, y) { g.save(); g.translate(x, y); for (const s of [-1, 1]) forme(`M${2 + s * 20} -14 C${2 + s * 44} -8 ${2 + s * 58} 20 ${2 + s * 56} 62 L${2 + s * 42} 58 C${2 + s * 42} 28 ${2 + s * 34} 8 ${2 + s * 12} -2Z`, '#d9483a', '#93281f', -4, -4); forme(rond(2, 0, 10), ...OR_, -3, -3); plein('M2 22 l6 13 14 1 -11 9 4 14 -13 -8 -13 8 4 -14 -11 -9 14 -1Z', OR_[0]); ligne('M-40 62 Q2 74 44 62', 8, '#6b4227'); g.restore(); }
const capeDos = () => { forme('M-42 -114 C-66 -70 -68 -30 -60 -4 Q2 14 64 -4 C72 -40 70 -80 46 -114 C28 -124 -24 -124 -42 -114Z', '#d9483a', '#93281f', -10, -6); ligne('M-20 -100 Q-30 -50 -26 -6 M24 -100 Q34 -50 30 -6', 3, '#b3382c'); };
HABITS.jeu = { ...HABITS.taverne, page: 'claire', claire: true, ombre: ['#2a3a20', .4], nuit: ['#1c2a5a', .36], jour: ['#ffffff', 0], fumee: '#8d8a98', absent: 'Au feu de camp',
  coiffes: ['feutre', 'chaperon', 'foulard', 'pailleRonde', 'coiffeBlanche', 'nu', 'feutre'], costume: (l, x, y) => (l.heros ? capeDevant : HABITS.taverne.costume)(l, x, y), dos: l => (l.heros ? capeDos : HABITS.taverne.dos)(l) };
const heros = n => { const coiffe = n > 3 ? 'couronne' : n ? 'diademe' : 'nu'; return { id: 'heros' + coiffe, heros: true, peau: TEINTS[0], teint: TEINTS[0], tifs: TIFS[4], meche: 'epis', barbe: false, pull: ['#3f74d9', '#24438f', '#6f9bf0'], jean: ['#5b4a3c', '#3a2e26'], accent: OR_[0], coiffe, haut: CHAPEAUX[coiffe].haut }; };
const epee = (x, y, a) => { g.save(); g.translate(x, y); g.rotate(a); ligne('M0 12 V0', 9, '#6b4227'); forme('M-7 -8 L-6 -78 L0 -92 L6 -78 L7 -8Z', '#e6edf2', '#9aa7b3', -5, 0); forme(rr(-19, -10, 38, 9, 4), ...OR_, -3, -3); plein(rond(0, 15, 6), OR_[0]); g.restore(); };
const masse = (x, y, a) => { g.save(); g.translate(x, y); g.rotate(a); ligne('M0 12 V-52', 9, BOIS[1]); ligne('M-1.5 12 V-52', 4, BOIS[0]); forme(rr(-26, -82, 52, 34, 7), '#a9b0bb', '#666e7c', -6, -5); g.restore(); };
const baguette = (x, y, a, f) => { g.save(); g.translate(x, y); g.rotate(a); ligne('M0 12 V-52', 7, BOIS[1]); lueur(0, -60, 34 + f * 5, '#8fe0ff', .8); plein('M0 -78 l5 13 13 5 -13 5 -5 13 -5 -13 -13 -5 13 -5Z', '#ffffff'); g.restore(); };
const coup = arme => f => { const h = f < 2, [x, y] = h ? [-72, -150] : [-98, -106]; return { a: [-88, -70], b: [x, y], sur: () => arme(x, y, h ? .15 : -1.25, f) }; };
const ARMES = { code: 'epee', terminal: 'masse', outil: 'masse', lit: 'baguette', web: 'baguette', pense: 'baguette', parle: 'baguette', equipe: 'epee' };
const bras = manieDe({ epee: coup(epee), masse: coup(masse), baguette: coup(baguette), leve: () => ({ a: [-62, -62] }) }, {});
const assomme = (l, coupe) => image(`ko|${l.id}|${coupe}`, 420, 260, 250, 190, () => { ombre(-40, 6, 130, 28); g.translate(70, -26); g.rotate(-1.42); g.translate(0, 0); membre('M-46 -114 Q-74 -80 -62 -52', 27, l.pull); membre('M40 -110 Q70 -84 66 -50', 27, l.pull); for (const x of [20, -20]) { membre(`M${x} -56 V-14`, 34, l.jean); g.save(); g.translate(x, -5); g.scale(1.45, 1.45); basket(0, 0, l); g.restore(); } g.save(); g.translate(1, -14); g.scale(1.14, 1.08); buste(l); g.restore(); g.translate(2, -188); tete(l, coupe ? 'eteint' : 'croix'); });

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
const vuNiveau = elt('b'), jauge = elt('i'), vuPierres = elt('span'), but = elt('button', 'j-but'), aide = elt('p', 'j-aide', elt('kbd', '', 'ZQSD'), ' ou un clic pour marcher, ', elt('kbd', '', 'E'), ' pour parler'); haut.append(elt('div', 'j-score', vuNiveau, elt('span', 'j-jauge', jauge), vuPierres), but); parId('scene').append(aide);
let c2 = toile_.getContext('2d', { alpha: false }), sol = null, solCle = '', lumVue = '', monde = { x0: 0, y0: 0, x1: 0, y1: 0 }, terres = new Map(), objetsFixes = [], quetes = new Map(), pierres = [], effets = [], sauve = { pierres: {}, pris: {} }, charge = false, zoom = 1, cx = 0, cy = 0, camVue = false, avant = 0, cleTerres = '', ouverte = null, cible_ = null, minuteurSauve = 0, bougee = 0, fleches = [];
const moi = { x: -130, y: 112, dos: false, miroir: false, pas: 0, marche: false, vers: null }, touches = new Set();
const total = () => Object.values(sauve.pierres).reduce((a, b) => a + b, 0), hasard = (a, b) => hash(a + '§' + b) % 10000 / 10000;
function garder() { if (DEMO) return; clearTimeout(minuteurSauve); minuteurSauve = setTimeout(() => { const pris = Object.fromEntries(Object.entries(sauve.pris).slice(-300)); fetch('/api/tache', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ geste: 'jeu', valeur: { pierres: sauve.pierres, pris } }) }).catch(() => {}); }, 800); }

const bourg = typeof creerVillage === 'function' && creerVillage({
  toile: toile_, carte, fermer, parler: id => montrerCarte({type:'agent',id}),
  coffre, changer: () => { fermer(); touches.clear(); solCle = ''; dimensionnerVallee(); panneau(derniers,lesTaches); reveiller(); }
});

// Une fois un village fondé, il continue à produire dans les autres modes de travail.
suivreVillages = (agents,d) => bourg.relever(agents.map(a=>({a,projet:a.projet || 'Hors projet'})),d,true);

// Où va chaque projet : à côté du village s'ils sont un ou deux, sinon devant et derrière lui. Un agent garde sa place jusqu'à son départ.
const LARGE = 370, LONG = 300;
function amenagerVallee() {
  const l = [...terres.values()], cle = l.map(t => t.nom + t.places.length).join('|'); if (cle === cleTerres) return; cleTerres = cle; const chez = l.filter(t => t.w && Math.abs(moi.x - t.x) < t.w / 2 + 60 && moi.y > t.y - 60 && moi.y < t.y + t.h + 60).map(t => [t, t.x, t.y])[0]; // une terre change de place : s'il y est, le héros la suit, et la vue aussi
  for (const t of l) { const n = t.places.length; t.cols = n < 2 ? 1 : n < 5 ? 2 : 3; t.w = Math.max(520, t.cols * LARGE + 40); t.h = 470 + Math.max(1, Math.ceil(n / t.cols)) * LONG; }
  if (l.length < 3) l.forEach((t, i) => { t.x = (i ? -1 : 1) * (560 + t.w / 2); t.y = -t.h / 2 + 40; });
  else { const m = Math.ceil(l.length / 2), rangee = (r, haute) => { let x = -r.reduce((a, t) => a + t.w + 90, -90) / 2; for (const t of r) { t.x = x + t.w / 2; x += t.w + 90; t.y = haute ? -380 - t.h : 250; } }; rangee(l.slice(0, m), true); rangee(l.slice(m), false); }
  monde = { x0: -560, y0: -330, x1: 560, y1: 330 }; for (const t of l) { monde.x0 = Math.min(monde.x0, t.x - t.w / 2); monde.x1 = Math.max(monde.x1, t.x + t.w / 2); monde.y0 = Math.min(monde.y0, t.y); monde.y1 = Math.max(monde.y1, t.y + t.h); }
  monde = { x0: monde.x0 - 190, y0: monde.y0 - 150, x1: monde.x1 + 190, y1: monde.y1 + 170 }; solCle = '';
  if (chez) { const [t, x, y] = chez; moi.x += t.x - x; moi.y += t.y - y; cx += t.x - x; cy += t.y - y; } if (moi.vers && !moi.vers.c) moi.vers = null;
  const libre = (x, y, r) => [[-400, -110], [350, -130], [430, 130]].every(([a, b]) => Math.hypot(x - a, (y - b) * 1.3) > 190) && Math.hypot(x / 470, y / 290) > 1 && !l.some(t => Math.abs(x - t.x) < t.w / 2 + r && y > t.y - 40 && y < t.y + t.h + 90 || Math.abs(x - t.x * (y - 0) / ((t.y + t.h * .55) || 1)) < 90 && y * (t.y + t.h * .5) > 0 && Math.abs(y) < Math.abs(t.y + t.h * .5)); objetsFixes = [];
  const bord = (x, y) => { const a = (x - (monde.x0 + monde.x1) / 2) / ((monde.x1 - monde.x0) / 2), b = (y - (monde.y0 + monde.y1) / 2) / ((monde.y1 - monde.y0) / 2); return a ** 4 + b ** 4; }, S = (monde.x1 - monde.x0) * (monde.y1 - monde.y0);
  for (let i = 0; i < S / 26000; i++) { const x = monde.x0 + hasard('ax', i) * (monde.x1 - monde.x0), y = monde.y0 + hasard('ay', i) * (monde.y1 - monde.y0); if (bord(x, y) < .72 && libre(x, y, 50) && !objetsFixes.some(o => Math.hypot(o.x - x, (o.y - y) * 1.6) < 95)) objetsFixes.push({ x, y, r: 26, s: hasard('as', i) < .55 ? sapin : chene, n: hash('an' + i) % 3 }); }
  for (const [x, y, k] of [[-400, -110, '#d9785a'], [350, -130, '#5f8fc4'], [430, 130, '#c9a24a']]) objetsFixes.push({ x, y, r: 92, s: maison, n: k });
}
const placeDe = (t, i) => ({ x: t.x + (i % t.cols - (t.cols - 1) / 2) * LARGE + 70, y: t.y + 700 + Math.floor(i / t.cols) * LONG });
const ordreAppel = { panne: 0, appel: 0, tresor: 1, combat: 2, repos: 3 };

// À chaque relevé : qui fait quoi, et les pierres gagnées depuis la dernière fois.
jouer = (agents, d) => {
  if (!charge) { charge = true; if (DEMO) sauve.pierres = { 'Projet A': 5, 'Projet B': 14 }; else if (d.jeu?.pierres) sauve = { pierres: { ...d.jeu.pierres }, pris: { ...d.jeu.pris } }; }
  const taches = new Map(d.taches.map(q => [q.id, q])), vus = new Set(), feu = [];
  for (const a of agents) {
    const q = taches.get(a.id), sorte = a.etat === 'attend' ? enPanne(a) ? 'panne' : 'appel' : a.etat === 'travail' && a.genre !== 'cafe' ? 'combat' : q?.type === 'fini' && !q.geste && !q.poste ? 'tresor' : 'repos'; vus.add(a.id);
    let e = quetes.get(a.id); const neuf = !e; if (neuf) quetes.set(a.id, e = { id: a.id, n: hash(a.id) % MONSTRES.length }); const ancienne = e.sorte; Object.assign(e, { a, q, sorte, projet: a.projet || 'Hors projet' });
    if (e.terre && (sorte === 'repos' || e.terre !== e.projet)) { const p = terres.get(e.terre)?.places; if (p) p[p.indexOf(a.id)] = null; e.terre = null; }
    if (sorte === 'repos') { feu.push(e); continue; }
    if (!e.terre) { let t = terres.get(e.projet); if (!t) terres.set(e.projet, t = { nom: e.projet, places: [] }); const i = t.places.indexOf(null); i < 0 ? t.places.push(a.id) : t.places[i] = a.id; e.terre = e.projet; e.pose = false; }
    if (ancienne && ancienne !== 'tresor' && sorte === 'tresor') effets.push({ genre: 'nuage', x: e.x - 150, y: e.y, t: performance.now() });
  }
  for (const [id, e] of quetes) if (!vus.has(id)) { // sa tâche est traitée : le coffre donne ses pierres au château
    const vu = 'coffre ' + id, quand = Math.floor((e.q?.t || 0) / 1000) % 1e6; if (e.sorte === 'tresor' && e.pose && sauve.pris[vu] !== quand) { sauve.pris[vu] = quand; /* une fois par travail, même après « Annuler » */ for (let i = 0; i < 3; i++) gagner(e.projet, e.x - 40 + i * 40, e.y - 30, i * 160); } const p = terres.get(e.terre)?.places; if (p) p[p.indexOf(id)] = null; quetes.delete(id); if (ouverte?.id === id) fermer(); }
  for (const nom of Object.keys(sauve.pierres).sort((a, b) => sauve.pierres[b] - sauve.pierres[a])) if (terres.size < 6 && !terres.has(nom)) terres.set(nom, { nom, places: [] }); // un château commencé reste sur la carte
  for (const [nom, t] of terres) if (!t.places.some(Boolean)) { t.places = []; if (!sauve.pierres[nom] && terres.size > 6) terres.delete(nom); } // sinon, la carte ne bouge pas pendant que tu joues
  amenagerVallee();
  for (const [nom, t] of terres) t.places.forEach((id, i) => { const e = quetes.get(id); if (e) { const p = placeDe(t, i); if (!e.pose) { e.x = p.x; e.y = p.y; e.pose = true; } if (e.vx !== undefined) for (const q of pierres) if (q.id === e.id && !q.vol) { q.x += p.x - e.vx; q.y += p.y - e.vy; } e.vx = p.x; e.vy = p.y; } });
  feu.forEach((e, i) => { const a = Math.PI * (.06 + .88 * (i % 6) / Math.max(1, Math.min(5, feu.length - 1))) * (feu.length < 2 ? .5 : 1) + Math.PI; e.vx = 130 + Math.cos(a) * (150 + (i / 6 | 0) * 90); e.vy = 60 + Math.sin(a) * (92 + (i / 6 | 0) * 50); if (!e.pose) { e.x = e.vx; e.y = e.vy; e.pose = true; } });
  for (const e of quetes.values()) { const av = e.a.avancement; if (!av || !e.terre) continue; let pris = sauve.pris[e.id] || 0; if (pris > av.fait) pris = sauve.pris[e.id] = av.fait; const la = pierres.filter(p => p.id === e.id && !p.vol).length; for (let i = la; i < Math.min(4, av.fait - pris); i++) pierres.push({ id: e.id, projet: e.projet, x: e.vx - 215 + i * 62 + hasard(e.id, i) * 16, y: e.vy + 46 + hasard(e.id, 'y' + i) * 22, t: performance.now() }); }
  pierres = pierres.filter(p => p.vol || quetes.has(p.id));
  if (bourg) bourg.relever([...quetes.values()], d);
  score(); if (ouverte?.id) montrerCarte(ouverte, true); reveiller();
};
function gagner(projet, x, y, retard = 0) { pierres.push({ projet, x, y, vol: performance.now() + retard, dx: x, dy: y }); sauve.pierres[projet] = (sauve.pierres[projet] || 0) + 1; garder(); }

// ---------- Le haut : ton niveau, et où aller ----------
function prochain_() {
  const l = [...quetes.values()].filter(e => e.sorte !== 'repos').sort((a, b) => ordreAppel[a.sorte] - ordreAppel[b.sorte] || (a.a.depuis || 0) - (b.a.depuis || 0)), e = l[0], nom = e && nomCourt(e.a), p = pierres.find(p => !p.vol);
  if (e?.sorte === 'panne') return [`${nom} est à terre`, e, 'appel']; if (e?.sorte === 'appel') return [`${nom} a besoin de toi`, e, 'appel']; if (e?.sorte === 'tresor') return [`Un coffre à ouvrir : ${nom}`, e, '']; if (p) return ['Des pierres à ramasser', p, ''];
  return [e ? 'Tes compagnons se battent' : 'Tout est calme : lance une mission', { panneau: true }, ''];
}
function score() {
  const n = total(), r = rangHeros(n), a = PALIERS[r] * 3, b = (PALIERS[r + 1] ?? PALIERS[r]) * 3, [t, , k] = prochain_(); vuNiveau.textContent = `${TITRES[r]} · niveau ${r + 1}`; jauge.style.width = (b > a ? (n - a) / (b - a) * 100 : 100) + '%'; vuPierres.textContent = `${n} pierre${n > 1 ? 's' : ''}`; if (but.textContent !== t) but.textContent = t; but.className = 'j-but ' + k;
}
but.addEventListener('click', () => { const [, e] = prochain_(); aller_(e.panneau ? PANNEAU : e.sorte ? cibleDe(e) : { x: e.x, y: e.y }); });
but.type = 'button';

// ---------- Rencontres ----------
const PANNEAU = { type: 'panneau', x: -240, y: 40, r: 60 }, cibleDe = e => ({ type: 'agent', id: e.id, x: e.x, y: e.y }), chateauDe = t => ({ type: 'chateau', id: t.nom, x: t.x, y: t.y + 190 });
const cibles = () => [PANNEAU, ...[...quetes.values()].map(cibleDe), ...[...terres.values()].map(chateauDe)];
const portee = c => c.type === 'chateau' ? 230 : c.type === 'panneau' ? 165 : 150;
function proche() { let m = null, d = 1; for (const c of cibles()) { const q = Math.hypot(moi.x - c.x, (moi.y - c.y) * 1.5) / portee(c) + (c.type === 'chateau' ? .25 : 0); if (q < d) { d = q; m = c; } } return m; }
function viser() { const v = moi.vers, c = v.c = cibles().find(q => q.type === v.c.type && q.id === v.c.id); if (!c) { moi.vers = null; return; } v.x = c.type === 'chateau' ? c.x : c.x + (quetes.get(c.id)?.sorte === 'tresor' ? -140 : 74); v.y = c.y + (c.type === 'chateau' ? 130 : 56); } // il a pu bouger depuis le clic
function aller_(c) { if (c.type) { moi.vers = Math.hypot(c.x - moi.x, (c.y - moi.y) * 1.5) < portee(c) * .8 ? null : { c }; if (moi.vers) viser(); if (!moi.vers) montrerCarte(c); } else moi.vers = { x: c.x, y: c.y }; moi.bloque = 0; if (c.type && moi.vers) fermer(); reveiller(); }
const court_ = (t, n = 320) => { t = String(t || '').replace(/[*_`#>]+/g, '').replace(/\s+/g, ' ').trim(); return t.length > n ? t.slice(0, n - 1).trimEnd() + '…' : t; };
const EN_JEU = { combat: 'En mission', appel: 'Te demande', panne: 'À terre', tresor: 'Mission finie', repos: 'Se repose' };
function montrerCarte(c, relire) {
  ouverte = c; let tetes = null, titre, sous, texte, l = [], note = '';
  if (c.type === 'panneau') { const n = travailVu.file.length; titre = 'Panneau des missions'; sous = 'Au village'; texte = `Choisis un projet et une IA : un nouveau compagnon part à l'aventure.${n ? ` ${n > 1 ? `${n} missions gardées` : 'Une mission gardée'} pour plus tard ${n > 1 ? 't\'attendent' : 't\'attend'} dans la liste.` : ''}`; l = [['mission', 'Nouvelle mission']]; }
  else if (c.type === 'chateau') { const n = sauve.pierres[c.id] || 0, r = rang(n), s = PALIERS[r + 1]; titre = `Château de ${c.id}`; sous = `Niveau ${r} · ${n} pierre${n > 1 ? 's' : ''}`; texte = s ? `Encore ${s - n} pierre${s - n > 1 ? 's' : ''} pour l'agrandir. Chaque étape finie en laisse une, et chaque coffre en donne trois.` : 'Il est terminé. Quel château !'; }
  else {
    const e = quetes.get(c.id); if (!e) return fermer(); const { a, q, sorte } = e, av = a.avancement, etape = av?.etapes?.find(x => x.etat === 'cours')?.titre; titre = nomCourt(a); sous = `${e.projet} · ${nomIA(a.equipe)} · ${EN_JEU[sorte]}`; tetes = portrait({ id: a.id, projet: a.projet, mode: sorte === 'panne' ? 'croix' : sorte === 'tresor' ? 'content' : sorte === 'repos' ? 'fermes' : 'ouverts' });
    texte = sorte === 'combat' ? `${a.action}.${av ? ` ${av.total - av.fait} étape${av.total - av.fait > 1 ? 's' : ''} avant la fin${etape ? `. En ce moment : ${etape.toLowerCase()}` : ''}.` : ''}` : court_(q?.texte || q?.attente || a.action);
    l = q ? gestesDe(q).filter(([g]) => /^(ouvrir|repondre|vu|annuler)$/.test(g)).map(([g, t]) => [g, g === 'vu' && q.type === 'fini' ? 'Prendre le trésor' : g === 'ouvrir' && q.type === 'fini' ? 'Relire son travail' : g === 'repondre' && q.accord ? 'Voir sa demande' : t]) : [['suivre', 'Suivre'], ...(a.ouvrable ? [['ouvrir', motOuvrir(a.equipe)]] : [])]; if (l.some(([, t]) => t === 'Prendre le trésor')) note = 'Prendre le trésor retire la tâche de ta liste.';
  }
  const cle = JSON.stringify([titre, sous, texte, l, tetes]); if (relire && carte.dataset.cle === cle) return; carte.dataset.cle = cle; const foyer = carte.contains(document.activeElement) && document.activeElement.dataset.geste;
  const im = tetes && elt('img'); if (im) { im.src = tetes; im.alt = ''; } const x = elt('button', 'rond', dessinIcone('M7 7l10 10M17 7L7 17')); x.setAttribute('aria-label', 'Fermer'); x.title = 'Fermer (Échap)'; x.dataset.geste = 'fermer';
  const ligneB = elt('div', 'j-gestes', ...l.map(([g, t]) => { const b = elt('button', '', t); b.dataset.geste = g; return b; }), note && elt('small', '', note)); carte.replaceChildren(...[im, elt('div', 'j-texte', elt('h2', '', titre), elt('p', 'j-sous', sous), elt('p', '', texte), l.length && ligneB), x].filter(Boolean)); carte.hidden = false;
  if (foyer) carte.querySelector(`[data-geste="${foyer}"]`)?.focus({ preventScroll: true }); else if (!relire) carte.focus({ preventScroll: true }); // jamais sur un bouton : Entrée ou Espace ne doit rien lancer par surprise
}
function fermer() { if (carte.hidden) return; const la = carte.contains(document.activeElement); ouverte = null; carte.hidden = true; delete carte.dataset.cle; if (la) document.activeElement.blur(); }
carte.addEventListener('click', e => { const g = e.target.closest('button')?.dataset.geste, id = ouverte?.id; if (!g || !ouverte) return; if (g === 'fermer') return fermer(); if (g === 'mission') { fermer(); parId('nouvelle').click(); return; } if (/^(suivre|repondre)$/.test(g)) { suivreAgent(id, null, g === 'repondre'); return; } if (g === 'ouvrir' && !lesTaches.some(q => q.id === id)) return ouvrirAgent(id); geste(id, g); });

// ---------- Clavier et souris ----------
const visible = () => (document.body.dataset.onglet || 'bureau') === 'bureau'; // l'onglet n'a pas encore de nom à l'ouverture
const SENS = { ArrowUp: [0, -1], KeyW: [0, -1], ArrowDown: [0, 1], KeyS: [0, 1], ArrowLeft: [-1, 0], KeyA: [-1, 0], ArrowRight: [1, 0], KeyD: [1, 0] }, joue = () => JEU && visible() && !document.querySelector('dialog:modal'); // touches physiques : ZQSD ici, WASD ailleurs
addEventListener('keydown', e => {
  if (!joue() || e.ctrlKey || e.altKey || e.metaKey || e.target.closest?.('input, textarea, select, [contenteditable], [role=tablist], dialog')) return; const libre = !e.target.closest?.('button, a');
  if (bourg?.actif) return bourg.touche(e, libre);
  if (SENS[e.code]) { e.preventDefault(); touches.add(e.code); moi.vers = null; bougee = 1; aide.hidden = true; reveiller(); } else if (e.code === 'KeyE' || e.code === 'Space' && libre && carte.hidden) { if (e.repeat) return; e.preventDefault(); const c = proche(); if (!carte.hidden) fermer(); else if (c) montrerCarte(c); } else if (e.key === 'Escape' && !carte.hidden) fermer();
});
addEventListener('keyup', e => touches.delete(e.code)); addEventListener('blur', () => touches.clear());
const versMonde = e => { const r = toile_.getBoundingClientRect(), k = K; return [(e.clientX - r.left - centre()[0]) / k + cx, (e.clientY - r.top - centre()[1]) / k + cy]; };
function touche_(X, Y) { let m = null, d = 1; for (const c of cibles()) { const h = c.type === 'chateau' ? 250 : c.type === 'panneau' ? 210 : 230, w = c.type === 'chateau' ? 215 : c.type === 'panneau' ? 110 : 85, dx = Math.abs(X - c.x), dy = c.y + 25 - Y; if (dx < w && dy > 0 && dy < h && dx / w < d) { d = dx / w; m = c; } } return m; }
toile_.addEventListener('click', e => { if (bourg?.actif) return bourg.clic(e); const r = toile_.getBoundingClientRect(), fl = fleches.find(f => Math.hypot(e.clientX - r.left - f.x, e.clientY - r.top - f.y) < 34); if (fl) return aller_(cibleDe(fl.e)); const [X, Y] = versMonde(e); aide.hidden = true; aller_(touche_(X, Y) || { x: X, y: Y }); });
toile_.addEventListener('mousemove', e => { if (bourg?.actif) return bourg.survol(e); toile_.style.cursor = touche_(...versMonde(e)) ? 'pointer' : 'default'; });
toile_.addEventListener('wheel', e => {
  e.preventDefault();
  if (!bourg?.actif) return zoomerJeu(Math.exp(-Math.max(-240, Math.min(240, e.deltaY)) * .0012));
  const r = toile_.getBoundingClientRect();
  bourg.zoom(Math.exp(-Math.max(-240, Math.min(240, e.deltaY * (e.deltaMode ? 32 : 1))) * .0016), e.clientX-r.left, e.clientY-r.top);
}, { passive: false });
zoomerJeu = f => { if (bourg?.actif) return bourg.zoom(f); zoom = f ? Math.max(.55, Math.min(1.9, zoom * f)) : 1; dimensionnerVallee(); };
const centre = () => { const d = replie || innerWidth < 900 ? 0 : 396, g_ = scene.clientWidth - d > 760 && parId('tableau').offsetWidth ? 316 : 0; return [(scene.clientWidth - d + g_) / 2, scene.clientHeight / 2 + 50, (scene.clientWidth - d - g_) / 2]; }; // le milieu de ce que les cartes laissent voir, et la moitié de sa largeur
function dimensionnerVallee() {
  if (!JEU) return; if (bourg?.actif) return bourg.cadrer(); const w = scene.clientWidth, h = scene.clientHeight; if (!w || !h) return; const q = devicePixelRatio || 1, k = Math.round(Math.max(.36, Math.min(.62, h / 1900)) * zoom * 1000) / 1000;
  if (toile_.width !== Math.round(w * q) || toile_.height !== Math.round(h * q)) { toile_.width = Math.round(w * q); toile_.height = Math.round(h * q); } if (k !== K || q !== DPR) { K = k; DPR = q; images.clear(); solCle = ''; } reveiller();
}
new ResizeObserver(dimensionnerVallee).observe(parId('scene'));
entrerJeu = v => { JEU = v; if (bourg) bourg.entrer(v); touches.clear(); fermer(); if (v) { solCle = ''; dimensionnerVallee(); } };

// ---------- Le sol ---------- une grande image, refaite quand la carte, la lumière ou le zoom changent
function contour(e) { const X = (monde.x0 + monde.x1) / 2, Y = (monde.y0 + monde.y1) / 2, A = (monde.x1 - monde.x0) / 2 + e, B = (monde.y1 - monde.y0) / 2 + e, n = 44, pts = []; for (let i = 0; i < n; i++) { const a = i / n * 6.2832, c = Math.cos(a), s = Math.sin(a), b = 1 + (hasard('co', i) - .5) * .07; pts.push([X + Math.sign(c) * Math.abs(c) ** .6 * A * b, Y + Math.sign(s) * Math.abs(s) ** .6 * B * b]); } return chemin(pts, 1e4); }
function peindreSol() {
  const z = Math.min(K * DPR, 1.2), M = 130, x0 = monde.x0 - M, y0 = monde.y0 - M, w = monde.x1 - monde.x0 + M * 2, h = monde.y1 - monde.y0 + M * 2 + 40, c = document.createElement('canvas'), av = [g, OX, OY]; c.width = Math.ceil(w * z); c.height = Math.ceil(h * z); g = c.getContext('2d'); g.setTransform(z, 0, 0, z, -x0 * z, -y0 * z); OX = OY = 0;
  g.save(); g.translate(0, 62); plein(contour(34), '#ffffff', .28); plein(contour(14), '#ffffff', .4); g.restore(); g.save(); g.translate(0, 44); plein(contour(0), '#b98f5c'); g.restore(); plein(contour(0), '#f2dca6'); const pre = contour(-44); plein(pre, HERBE[0]); g.save(); g.clip(pre);
  for (let i = 0; i < w * h / 42000; i++) plein(rond(x0 + hasard('tx', i) * w, y0 + hasard('ty', i) * h, 60 + hasard('tr', i) * 90, 28 + hasard('tr', i) * 40), HERBE[1 + i % 2], .3);
  const l = [...terres.values()]; for (const [W, k] of [[84, CHEMIN[1]], [70, CHEMIN[0]]]) { for (const t of l) { const b = t.y + (t.y < -300 || l.length < 3 ? t.h * (l.length < 3 ? .62 : .86) : 300); ligne(`M0 40 Q${t.x * .35} ${b * .75} ${t.x} ${b}`, W, k); } plein(rond(30, 40, 350 + W / 4, 200 + W / 4), k); }
  for (const t of l) { const k = teinte(t.nom === 'Hors projet' ? '' : t.nom), r = rr(t.x - t.w / 2, t.y + 400, t.w, t.h - 380, 90); plein(r, melange(HERBE[2], k, .3)); g.save(); g.setLineDash([26, 20]); ligne(r, 6, melange(k, '#ffffff', .35)); g.restore(); if (t.places.length) t.places.forEach((_, i) => { const p = placeDe(t, i); plein(rond(p.x - 80, p.y + 8, 150, 50), CHEMIN[0], .75); }); }
  for (let i = 0; i < w * h / 15000; i++) { const x = x0 + hasard('fx', i) * w, y = y0 + hasard('fy', i) * h; if (i % 3) ligne(`M${x - 7} ${y - 11} L${x} ${y} L${x + 1} ${y - 15} M${x} ${y} L${x + 9} ${y - 10}`, 3, '#7dab52'); else { const k = ['#ffffff', '#ffd257', '#ff9db0', '#b9a2ff'][hash('fk' + i) % 4]; for (let j = 0; j < 4; j++) plein(rond(x + Math.cos(j * 1.57) * 5, y + Math.sin(j * 1.57) * 4, 4), k); plein(rond(x, y, 3), '#fff2b8'); } }
  g.restore(); eclairer(); [g, OX, OY] = av; sol = { c, x0, y0, z };
}

// ---------- Chaque image ----------
const ecran = (X, Y) => { const [a, b] = centre(); return [(a + (X - cx) * K) * DPR, (b + (Y - cy) * K) * DPR]; };
function poser(s, X, Y, miroir, alpha = 1) { const [x, y] = ecran(X, Y), z = K * DPR; if (x < -s.w * z || x > toile_.width + s.w * z || y < -s.h * z || y > toile_.height + s.h * z) return; c2.save(); c2.globalAlpha = alpha; c2.translate(Math.round(x), Math.round(y)); if (miroir) c2.scale(-1, 1); c2.drawImage(s.c, Math.round(-s.ox * z), Math.round(-s.oy * z)); c2.restore(); }
function etiq(X, Y, lignes, fond, encre, bord) { // un petit cartouche centré ; lignes : [texte, gras]
  const [x, y] = ecran(X, Y), q = DPR, h = 16 * q; c2.save(); c2.textAlign = 'center'; c2.textBaseline = 'middle'; const pol = b => `${b ? 700 : 500} ${(b ? 12.5 : 11.5) * q}px ${POLICE}`, max = Math.max(118, LARGE * K - 24) * q; const T = lignes.map(([t, b]) => { c2.font = pol(b); while (t.length > 3 && c2.measureText(t).width > max) t = t.replace(/….?$|.$/, '').trimEnd().replace(/…$/, '') + '…'; return [t, b, c2.measureText(t).width]; });
  const w = Math.max(...T.map(l => l[2])) + 18 * q, H = h * T.length + 8 * q, r = new Path2D(); r.roundRect(Math.round(x - w / 2), Math.round(y - H), w, H, 9 * q); c2.fillStyle = fond; c2.fill(r); if (bord) { c2.strokeStyle = bord; c2.lineWidth = 2 * q; c2.stroke(r); } c2.fillStyle = encre; T.forEach(([t, b], i) => { c2.font = pol(b); c2.fillText(t, x, y - H + 4 * q + h * (i + .5)); }); c2.restore(); return H / DPR / K;
}
const COEUR = new Path2D('M0 5 C-9 -2 -8 -9 -3.6 -9 C-1.500 -9 0 -7 0 -6 C0 -7 1.500 -9 3.600 -9 C8 -9 9 -2 0 5Z');
function coeurs(X, Y, av) { const n = Math.min(10, av.total), reste = Math.ceil((av.total - av.fait) / av.total * n), [x, y] = ecran(X, Y); for (let i = 0; i < n; i++) { c2.save(); c2.translate(x + (i - (n - 1) / 2) * 16 * DPR, y); c2.scale(DPR, DPR); c2.lineWidth = 3; c2.strokeStyle = '#3a1420'; c2.stroke(COEUR); c2.fillStyle = i < reste ? '#ff5468' : '#8b7480'; c2.fill(COEUR); c2.restore(); } }
const marcheVers = (e, dt) => { const dx = e.vx - e.x, dy = e.vy - e.y, d = Math.hypot(dx, dy); if (d < 3) { e.marche = false; e.x = e.vx; e.y = e.vy; return; } const v = Math.min(d, 330 * dt); e.x += dx / d * v; e.y += dy / d * v; e.marche = true; e.dos = dy < -Math.abs(dx) * .2; e.miroir = dx > 0; e.pas = (e.pas || 0) + v; };
function bougerMoi(dt) {
  let dx = 0, dy = 0; for (const t of touches) { dx += SENS[t]?.[0] || 0; dy += SENS[t]?.[1] || 0; } if (carte.hidden === false && (dx || dy)) fermer();
  if (moi.vers?.c) viser(); if (!dx && !dy && moi.vers) { dx = moi.vers.x - moi.x; dy = moi.vers.y - moi.y; if (Math.hypot(dx, dy) < 12 || moi.bloque > .7) { const c = moi.vers.c; moi.vers = null; dx = dy = 0; if (c) { if (Math.hypot(moi.x - c.x, (moi.y - c.y) * 1.5) < portee(c) * 1.3) montrerCarte(c); } } }
  const d = Math.hypot(dx, dy); moi.marche = d > 0; if (!d) return; const v = Math.min((moi.vers && d > 500 ? 900 : 560) * dt, moi.vers ? d : 1e9), a0 = moi.x, b0 = moi.y; moi.x += dx / d * v; moi.y += dy / d * v * (moi.vers ? 1 : .8); moi.dos = dy < 0 && Math.abs(dy) > Math.abs(dx) * .25; if (Math.abs(dx) > .05 * d) moi.miroir = dx > 0;
  const durs = [...objetsFixes.map(o => [o.x, o.y - (o.r > 50 ? 26 : 4), o.r]), [PANNEAU.x, PANNEAU.y, 70], [130, 60, 62], ...[...terres.values()].map(t => [t.x, t.y + 180, 205]), ...[...quetes.values()].filter(e => e.terre).flatMap(e => e.sorte === 'tresor' ? [[e.x, e.y, 44]] : [[e.x, e.y, 40], [e.x - 150, e.y, 58]])];
  for (const [x, y, r] of durs) { const ex = moi.x - x, ey = (moi.y - y) * 1.75, q = Math.hypot(ex, ey) || 1; if (q < r) { moi.x = x + ex / q * r + (Math.abs(ey) > Math.abs(ex) * 2 ? 1.5 : 0); moi.y = y + ey / q * r / 1.75 + (Math.abs(ex) > Math.abs(ey) * 2 ? 1.5 : 0); } }
  const X = (monde.x0 + monde.x1) / 2, Y = (monde.y0 + monde.y1) / 2, A = (monde.x1 - monde.x0) / 2 - 75, B = (monde.y1 - monde.y0) / 2 - 75; moi.x = Math.max(X - A, Math.min(X + A, moi.x)); moi.y = Math.max(Y - B, Math.min(Y + B, moi.y));
  const fait = Math.hypot(moi.x - a0, moi.y - b0); moi.pas += fait; moi.bloque = moi.vers && fait < v * .35 ? (moi.bloque || 0) + dt : 0;
}
imageJeu = t => { // rend l'attente avant la prochaine image, en ms, ou 0
  if (bourg?.actif) return visible() ? bourg.image(t) : 400;
  if (!toile_.width || !toile_.height) return 200; const now = performance.now(), dt = Math.min(.06, (t - avant) / 1000 || 0); avant = t; if (LUM.cle !== lumVue) { lumVue = LUM.cle; images.clear(); solCle = ''; } const cle = K + '|' + DPR + '|' + cleTerres; if (cle !== solCle) { solCle = cle; peindreSol(); }
  bougerMoi(dt); for (const e of quetes.values()) marcheVers(e, dt);
  for (const p of pierres) if (!p.vol && Math.hypot(p.x - moi.x, (p.y - moi.y) * 1.5) < 72) { p.vol = now; p.dx = p.x; p.dy = p.y; sauve.pris[p.id] = (sauve.pris[p.id] || 0) + 1; sauve.pierres[p.projet] = (sauve.pierres[p.projet] || 0) + 1; effets.push({ genre: 'mot', texte: '+1 pierre', x: p.x, y: p.y - 60, t: now }); garder(); score(); }
  const [a, b, moitie] = centre(), W = monde.x1 - monde.x0 + 200, H = monde.y1 - monde.y0 + 200, serre = (v, m, M, l, k) => m + l > M - k ? (m + M + l - k) / 2 : Math.max(m + l, Math.min(M - k, v)), X = serre(moi.x, monde.x0 - 100, monde.x1 + 100, moitie / K, moitie / K), Y = serre(moi.y - 60, monde.y0 - 100, monde.y1 + 100, (b - 70) / K, (scene.clientHeight - b) / K); if (!camVue) { cx = X; cy = Y; camVue = true; } else { const f = 1 - Math.exp(-dt * 6); cx += (X - cx) * f; cy += (Y - cy) * f; } const enRoute = Math.hypot(X - cx, Y - cy) > 1;
  c2.setTransform(1, 0, 0, 1, 0, 0); c2.fillStyle = selon(...MER); c2.fillRect(0, 0, toile_.width, toile_.height); const tic = (ms, n) => CALME ? 0 : Math.floor(t / ms) % n;
  c2.strokeStyle = 'rgba(255,255,255,.4)'; c2.lineCap = 'round'; c2.lineWidth = 2 * DPR; for (let i = 0; i < 70; i++) { const [x, y] = ecran(monde.x0 - 900 + hasard('vx', i) * (W + 1600), monde.y0 - 700 + hasard('vy', i) * (H + 1200)), d = (CALME ? 0 : Math.sin(t / 1100 + i) * 7) * DPR; if (x < -40 || y < -9 || x > toile_.width + 40 || y > toile_.height + 9) continue; c2.beginPath(); c2.moveTo(x + d, y); c2.quadraticCurveTo(x + d + 7 * DPR, y - 5 * DPR, x + d + 14 * DPR, y); c2.quadraticCurveTo(x + d + 21 * DPR, y - 5 * DPR, x + d + 28 * DPR, y); c2.stroke(); }
  { const [x, y] = ecran(sol.x0, sol.y0), z = K * DPR / sol.z; c2.drawImage(sol.c, Math.round(x), Math.round(y), sol.c.width * z, sol.c.height * z); }
  const o = [], mets = (y, f) => o.push([y, f]), textes = [], f4 = tic(190, 4), pres = carte.hidden ? proche() : null; fleches = [];
  for (const q of objetsFixes) mets(q.y, () => poser(q.s(q.n), q.x, q.y));
  mets(PANNEAU.y, () => poser(panneauMissions(), PANNEAU.x, PANNEAU.y)); mets(60, () => poser(feuDeCamp(tic(100, 8)), 130, 60));
  for (const T of terres.values()) { const k = teinte(T.nom === 'Hors projet' ? '' : T.nom), n = sauve.pierres[T.nom] || 0; mets(T.y + 180, () => poser(chateau(k, rang(n), tic(420, 2)), T.x, T.y + 180)); textes.push(() => etiq(T.x, T.y + 345, [[T.nom, 1]], melange(k, '#1c1a22', .62), '#ffffff')); }
  for (const e of quetes.values()) {
    const l = look(e.a), dec = hash(e.id) % 4000, s = CALME ? 0 : Math.sin((t + dec) / 700) * 2, k = teinte(e.a.projet), f = CALME ? 0 : Math.floor((t + dec) / 190) % 4, av = e.a.avancement; if (e.marche) { mets(e.y, () => poser(debout(l, e.dos, 'marche', Math.floor(e.pas / 26) % 6), e.x, e.y, e.miroir)); continue; }
    if (e.sorte === 'repos') { mets(e.y - 2, () => poser(souche(), e.x, e.y)); mets(e.y, () => poser(debout(l, false, e.a.genre === 'cafe' ? 'boit' : 'debout', !CALME && (t + dec) % 5000 < 1300 && e.a.genre === 'cafe' ? 1 : 0), e.x, e.y - 14 + s * .4, e.x < 130)); continue; }
    if (e.sorte === 'tresor') { mets(e.y, () => poser(coffre(k, f), e.x - 60, e.y)); mets(e.y - 30, () => poser(debout(l, false, 'debout', 1), e.x + 66, e.y - 24 + s * .5)); textes.push(() => etiq(e.x + 6, e.y - 236, [[nomCourt(e.a), 1], ['Coffre à ouvrir']], '#fffaf0', ENCRE, OR_[1])); continue; }
    const m = e.sorte === 'combat' ? f > 1 ? 'touche' : 'va' : e.sorte === 'panne' ? 'rit' : 'dort', ko = e.sorte === 'panne'; mets(e.y - 4, () => poser(monstre(e.n, f, m), e.x - 150 - (m === 'touche' ? 9 : 0), e.y + 2));
    mets(e.y, () => { if (ko) { poser(assomme(l, e.a.signal === 'coupe'), e.x + 26, e.y); return; } poser(auBureau(l, e.sorte === 'appel' ? poseSignal(e.a, heure()) : 'travail'), e.x, e.y + s * .6); poser(bras(e.sorte === 'appel' ? 'leve' : ARMES[e.a.genre] || 'epee', l, f), e.x, e.y); if (f === 2 && e.sorte === 'combat') eclats_(e.x - 106, e.y - 62); });
    textes.push(() => { const H_ = etiq(e.x + 10, e.y - (ko ? 150 : 256), [[nomCourt(e.a), 1], [e.a.action || EN_JEU[e.sorte]]], ko ? '#c22c3d' : e.sorte === 'appel' ? JAUNE : 'rgba(255,253,246,.94)', ko ? '#ffffff' : ENCRE, e.sorte === 'combat' ? k : ''); if (e.sorte !== 'combat') poser(point(f4), e.x + 10, e.y - (ko ? 156 : 262) - H_); if (av && !ko) coeurs(e.x - 150, e.y - 158, av); });
    if (e.sorte !== 'combat') { const [x, y] = ecran(e.x - 40, e.y - 110), g0 = a - moitie + 26, d0 = a + moitie - 26, h0 = 92, b0 = scene.clientHeight - 90, px = x / DPR, py = y / DPR; if (px < g0 - 20 || px > d0 + 20 || py < h0 - 50 || py > b0 + 50) fleches.push({ e, x: Math.max(g0 + 14, Math.min(d0 - 14, px)), y: Math.max(h0, Math.min(b0, py)), a: Math.atan2(py - b, px - a) }); }
  }
  for (const p of pierres) if (!p.vol) mets(p.y, () => poser(pierre(teinte(p.projet === 'Hors projet' ? '' : p.projet), CALME ? 0 : (f4 + hash(p.id)) % 4), p.x, p.y));
  mets(moi.y + 1, () => { const [x, y] = ecran(moi.x, moi.y); c2.save(); c2.strokeStyle = '#ffffff'; c2.lineWidth = 3 * DPR; c2.globalAlpha = .85; c2.beginPath(); c2.ellipse(x, y, 58 * K * DPR, 23 * K * DPR, 0, 0, 7); c2.stroke(); c2.restore(); const l = heros(rangHeros(total())); poser(debout(l, moi.marche && moi.dos, moi.marche ? 'marche' : 'debout', moi.marche ? Math.floor(moi.pas / 26) % 6 : 0), moi.x, moi.y, moi.miroir); });
  o.sort((p, q) => p[0] - q[0]); for (const [, f] of o) f(); for (const f of textes) f();
  pierres = pierres.filter(p => { if (!p.vol) return true; const T = terres.get(p.projet), e = (now - p.vol) / 750; if (e < 0) return true; if (e >= 1 || !T) { if (T) effets.push({ genre: 'nuage', petit: 1, x: T.x, y: T.y + 90, t: now }); score(); return false; } const q = e * e * (3 - 2 * e); poser(pierre(teinte(p.projet === 'Hors projet' ? '' : p.projet), 0), p.dx + (T.x - p.dx) * q, p.dy + (T.y + 110 - p.dy) * q - Math.sin(e * 3.14) * 190); return true; });
  effets = effets.filter(e => { const q = (now - e.t) / 900; if (q >= 1) return false; const [x, y] = ecran(e.x, e.y); c2.save(); c2.globalAlpha = 1 - q; if (e.genre === 'mot') { c2.font = `800 ${15 * DPR}px ${POLICE}`; c2.textAlign = 'center'; c2.lineWidth = 4 * DPR; c2.lineJoin = 'round'; c2.strokeStyle = '#4a3208'; c2.fillStyle = OR_[0]; c2.strokeText(e.texte, x, y - q * 40 * DPR); c2.fillText(e.texte, x, y - q * 40 * DPR); } else { c2.fillStyle = '#fffaf0'; for (let i = 0; i < 9; i++) { const r = (e.petit ? 60 : 110) * q ** .5 * K * DPR; c2.beginPath(); c2.arc(x + Math.cos(i * .7) * r, y - 40 * K * DPR + Math.sin(i * .7) * r * .7, (1 - q * .6) * 26 * K * DPR, 0, 7); c2.fill(); } } c2.restore(); return true; });
  if (pres && !moi.marche) { const h = pres.type === 'chateau' ? -40 : pres.type === 'panneau' ? 236 : 0; etiq(pres.type === 'agent' ? moi.x : pres.x, pres.type === 'agent' ? moi.y - 262 : pres.y - h, [[pres.type === 'agent' ? 'E : parler à ' + nomCourt(quetes.get(pres.id).a) : 'E : regarder', 1]], '#2c2a22', '#ffffff'); }
  for (const { e, x, y, a: q } of fleches) { c2.save(); c2.translate(x * DPR, y * DPR); c2.scale(DPR, DPR); c2.fillStyle = e.sorte === 'panne' ? '#c22c3d' : e.sorte === 'tresor' ? '#fffaf0' : JAUNE; c2.strokeStyle = '#4a3208'; c2.lineWidth = 2.5; c2.beginPath(); c2.arc(0, 0, 19, 0, 7); c2.fill(); c2.stroke(); c2.rotate(q); c2.beginPath(); c2.moveTo(24, -8); c2.lineTo(35, 0); c2.lineTo(24, 8); c2.closePath(); c2.fill(); c2.stroke(); c2.rotate(-q); c2.drawImage(tetePetite(e), -17, -17, 34, 34); c2.restore(); }
  return !visible() ? 400 : moi.marche || enRoute || effets.length || pierres.some(p => p.vol) || [...quetes.values()].some(e => e.marche) ? 12 : CALME ? 400 : 60;
};
const petites = new Map(); function tetePetite(e) { const u = portrait({ id: e.id, projet: e.a.projet, mode: 'ouverts' }); let i = petites.get(u); if (!i) { i = new Image(); i.src = u; if (petites.size > 60) petites.clear(); petites.set(u, i); } return i.complete && i.naturalWidth ? i : document.createElement('canvas'); }
function eclats_(X, Y) { const [x, y] = ecran(X, Y), z = K * DPR; c2.save(); c2.strokeStyle = '#fff6cf'; c2.lineCap = 'round'; c2.lineWidth = 7 * z; for (let i = 0; i < 7; i++) { const a = i * .9; c2.beginPath(); c2.moveTo(x + Math.cos(a) * 18 * z, y + Math.sin(a) * 18 * z); c2.lineTo(x + Math.cos(a) * 38 * z, y + Math.sin(a) * 38 * z); c2.stroke(); } c2.restore(); }
}
