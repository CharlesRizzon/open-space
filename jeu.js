'use strict';
// ---------- Mode Jeu : la Clairière ----------
// La pièce du mode Fun, en plein air : mêmes agents, même caméra, mêmes bulles (bureau.js). Chaque projet a son rond et son champignon.
// Plus le projet a d'étapes, plus le champignon est gros ; chaque étape finie lui enlève de la vie. Le sort dit ce que fait l'agent.
// L'équipement, les spores et les panneaux sont dans atelier.js. Pour voir : ?demo=clairiere&theme=jeu, ou theme=jeu-clair.
// Dark est la nuit, Light le plein jour : mêmes dessins et mêmes places. De jour, `peint` remplace les matières de la nuit par celles de JOUR, et les lueurs se posent sans blanchir.
const DORE = '#ffd75a', SORTS = { code: 'feu', terminal: 'foudre', outil: 'foudre', lit: 'givre', web: 'seve', pense: 'rune', equipe: 'rune', parle: 'rune' }, LUEURS = { feu: '#ff8a3a', foudre: '#7fe9ff', givre: '#9fc4ff', rune: '#b79bff', seve: '#63f2a0', lame: '#ffffff' };
const ESPECES = { rose: ['#b0409a', '#5f2270', '#ffd3ee', '#ff3f9f'], rouge: ['#e0455f', '#7c1f4c', '#ffe3d6', '#ff6a5a'], bleu: ['#3a6fe0', '#22307c', '#c9f2ff', '#3fdcff'], vert: ['#2fa58a', '#17505e', '#d6ffd9', '#63f2a0'], or: ['#e09a3a', '#7c4320', '#fff2c4', '#ffb45e'] };
const TAILLES = [[12, 'Roi amanite'], [8, 'Gros champi'], [4, 'Champi costaud'], [0, 'Petit champi']], MAX_RENDU = 36e5; // un travail rendu garde son champignon K.-O. une heure ; ensuite, il reste dans la liste
const especeDe = p => Object.keys(ESPECES)[hash('champi' + p) % 5], sortDe = a => /\b(test|essai|vérifi|contrôl)/i.test(a.action || '') && /^(terminal|outil)$/.test(a.genre) ? 'lame' : SORTS[a.genre] || '';
const enJeu = () => !SERIEUX && HABIT.calculer === calculerClairiere;

// ---------- Les champignons de chaque projet ----------
const champis = new Map(), adieux = new Map(), degats = new Map(); // projet -> { total, pv, ko, titre } ; ceux qui s'en vont, et la vie qu'ils viennent de perdre
const rendus = taches => taches.filter(q => quetePrincipale(q) && rendu(q) && !q.valide && !q.attente), recents = taches => rendus(taches).filter(q => heure() - q.t < MAX_RENDU);
function compter(agents, taches) { // agents : ceux qui sont au travail ou qui t'attendent
  const l = new Map(), de = p => l.get(p) || l.set(p, { total: 0, fait: 0, actifs: 0, rendus: 0 }).get(p);
  for (const a of agents) if (a.etat !== 'pause') { const c = de(a.projet), av = a.avancement; c.actifs++; c.total += av?.total || 1; c.fait += av?.fait || 0; }
  for (const q of recents(taches)) { const c = de(q.projet), n = Math.max(1, q.avancement?.total || q.etapesFaites || 1); c.rendus++; c.total += n; c.fait += n; }
  for (const c of l.values()) { if (c.actifs && c.fait >= c.total) c.total = c.fait + 1; c.pv = c.total - c.fait; c.ko = !c.actifs; c.titre = TAILLES.find(([n]) => c.total >= n)[1]; c.roi = c.total >= 12; } // tant qu'on y travaille, il lui reste un cœur
  return l;
}
function suivreChampis(agents, taches) {
  const l = compter(agents, taches);
  for (const [p, c] of l) { const a = champis.get(p); if (a && c.pv < a.pv && c.total >= a.total) degats.set(p, { n: a.pv - c.pv, t: null }); }
  champis.clear(); for (const [p, c] of l) champis.set(p, c);
}

// ---------- Le plein jour ----------
const JOUR = {
  '#1b1436': '#b8926e', '#1f1845': '#a37d5b', '#151035': '#8d6a4b', '#1d4a4c': '#8fcb76', '#3a2a63': '#b98d68', '#2a1f4d': '#9c7352', '#4a3780': '#d3ab86', '#1f1742': '#7f5b3f', // l'île et sa terre
  '#1b5450': '#a8d98b', '#1f625a': '#b9e39c', '#184a4a': '#98cd7d', '#2f8f78': '#5fa850', '#2f2a5c': '#cdb283', '#43397c': '#ecd9ae', '#4a3576': '#efdcb4', // l'herbe, les chemins, le camp
  '#8574d6': '#e3c193', '#5b4aa6': '#cba274', '#40337d': '#ab8357', '#6d5cbb': '#f3e8d2', '#493b8c': '#d3bd98', '#332868': '#b39a75', // le bois et la pierre
  '#a86a5c': '#d9a46f', '#5a3350': '#a8744a', '#4a2a44': '#8d5e3a', '#7a4a52': '#a8744a', '#17123f': '#565a72', '#4a3f8c': '#8088a8', '#1d1845': '#555b7a',
  '#2fa58a': '#66bd6c', '#17595e': '#3c8a55', '#3f8fb8': '#86cb6a', '#1f4a78': '#559f4c', '#38b896': '#4fae80', '#1a6a63': '#2f7f62', // les sapins
}, CHAIR = { '#d9cdfb': '#fff5e2', '#7565b5': '#dcbd98', '#a48fe0': '#f0d6b2', '#5b4aa6': '#c39a72' }; // le pied des champignons
const peint = (carte, f) => { if (!CLAIR) return f(); const t = TON; TON = k => carte[k] || k; try { return f(); } finally { TON = t; } };

// ---------- Outils ----------
const dans = (x, y, f) => { g.save(); g.translate(x, y); f(); g.restore(); };
const eclaire = (x, y, r, k, a = .6) => { g.save(); if (!CLAIR) g.globalCompositeOperation = 'screen'; g.globalAlpha *= CLAIR ? a * .55 : a; const d = g.createRadialGradient(x, y, 0, x, y, r); d.addColorStop(0, k); d.addColorStop(1, k + '00'); g.fillStyle = d; g.fill(rond(x, y, r)); g.restore(); };
const vif = (d, k, w = 6, f = 1) => { const p = chem(d); if (CLAIR) { g.save(); g.lineCap = g.lineJoin = 'round'; g.strokeStyle = melange(k, '#2a1a60', .45); for (const [q, a] of [[2.6, .12], [1.7, .5]]) { g.globalAlpha = a * f; g.lineWidth = w * q; g.stroke(p); } g.restore(); ligne(p, w, k); ligne(p, w * .42, '#fff4fb'); return; } g.save(); g.lineCap = g.lineJoin = 'round'; g.globalCompositeOperation = 'lighter'; g.strokeStyle = k; for (const [q, a] of [[8, .028], [6.4, .035], [5, .045], [3.8, .06], [2.8, .09], [1.9, .15]]) { g.globalAlpha = a * f; g.lineWidth = w * q; g.stroke(p); } g.restore(); ligne(p, w, k); ligne(p, w * .42, '#fff4fb'); };
const etoile = (x, y, r, n = 5, e = .45) => { let d = ''; for (let i = 0; i < n * 2; i++) { const a = -1.57 + i * Math.PI / n, R = i % 2 ? r * e : r; d += (i ? 'L' : 'M') + (x + Math.cos(a) * R) + ' ' + (y + Math.sin(a) * R); } return d + 'Z'; };
// Un dessin seul, pour les panneaux et l'Atelier.
function croquis(w, h, e, f) { const c = document.createElement('canvas'), d = (devicePixelRatio || 1) * 1.5, avant = [g, OX, OY]; c.width = w * d; c.height = h * d; c.setAttribute('aria-hidden', 'true'); g = c.getContext('2d'); OX = OY = 0; g.scale(d * e, d * e); try { f(w / e, h / e); } finally { [g, OX, OY] = avant; } c.style.cssText = `width:${w}px;height:${h}px`; return c; }

// ---------- Les héros ----------
// Le robot de Geek, habillé par son métier et l'équipement de son projet. l.niv : le chapeau, l.na : l'arme, l.nt : la tenue, de 1 à 3.
const HAUT_MAGE = [0, 118, 150, 176];
CHAPEAUX.mage = { haut: 150, derriere() {}, devant(l, dos) {
  const C = l.pull, n = l.niv || 2, H = HAUT_MAGE[n], or = n > 2 ? DORE : l.accent;
  forme(rond(4, -48, 98, 25, -.05), C[2], C[1], -6, -7);
  forme(`M-54 -56 C-44 -92 -26 ${-H + 14} ${18 + n * 9} ${-H - 10} C${30 + n * 9} ${-H - 8} ${30 + n * 9} ${-H + 12} ${22 + n * 7} ${-H + 20} C28 -112 48 -84 62 -56 Q4 -40 -54 -56Z`, C[0], C[1], -13, -5);
  ligne('M-52 -62 Q4 -44 60 -62', n > 1 ? 11 : 8, n > 1 ? melange(C[1], '#0b0820', .4) : C[1]); if (n > 1) neon('M-50 -64 Q4 -47 58 -64', or, 3.6, .5);
  if (!dos && n > 1) { plein(etoile(4, -54, 14), or); plein(etoile(4, -54, 7), '#fff'); } if (n > 1) for (const [x, y, r] of [[-12, -86, 6], [18, -102, 5], [4, -128, 4]]) if (-y < H) plein(etoile(x, y, r), or, .95);
  if (n > 2) { const [x, y] = [24 + n * 8, -H - 2]; eclaire(x, y, 34, DORE, .8); plein(etoile(x, y, 13), '#fff1b8'); }
} };
CHAPEAUX.capuche = { haut: 112, derriere(l) { forme('M-84 40 C-104 -40 -72 -108 6 -112 C84 -108 110 -40 92 40Z', l.pull[0], l.pull[1], -12, -8); }, devant(l, dos) { if (dos) { forme('M-80 40 C-98 -40 -66 -104 6 -108 C80 -104 104 -40 88 40 Q4 62 -80 40Z', l.pull[0], l.pull[1], -12, -8); return; } forme(new Path2D('M-84 38 C-104 -42 -70 -110 6 -112 C84 -108 110 -42 92 38 L66 34 C78 -30 52 -66 2 -66 C-46 -66 -72 -30 -60 34Z'), l.pull[0], l.pull[1], -10, -8); if (l.niv > 1) neon('M-62 34 C-74 -30 -48 -66 2 -66 C54 -66 80 -30 68 34', l.niv > 2 ? DORE : l.accent, 3.4, .45); if (l.niv > 2) { eclaire(4, -88, 30, DORE, .7); plein(etoile(4, -88, 13), '#fff1b8'); } } };
CHAPEAUX.heaume = { haut: 100, derriere() {}, devant(l, dos) { const n = l.niv || 2, a = ['#eef1ff', '#8f9cd0']; if (n > 1) forme('M-6 -84 C-10 -128 30 -146 66 -128 C48 -122 44 -98 30 -82Z', n > 2 ? '#ffe39a' : l.pull[2], n > 2 ? '#a9762c' : l.pull[1], -5, -4); forme(dos ? 'M-70 22 C-80 -70 -38 -98 4 -98 C48 -98 84 -70 76 22 Q4 40 -70 22Z' : 'M-68 -14 C-76 -72 -36 -98 4 -98 C46 -98 82 -72 74 -14 L56 -28 Q2 -52 -52 -28Z', ...a, -9, -7); if (!dos && n > 1) neon('M-52 -30 Q2 -54 56 -30', n > 2 ? DORE : l.accent, 4, .5); } };
const METIERS = { mage: 'mage', capuche: 'savant', heaume: 'guerrier' }; // la coiffe fait le métier
const habitDe = (coiffe, [na, niv, nt] = [1, 1, 1]) => ({ metier: METIERS[coiffe], niv, na, nt, coiffe, casque: false, haut: coiffe === 'mage' ? HAUT_MAGE[niv] : coiffe === 'heaume' ? (niv > 1 ? 136 : 100) : 112 });

const cristal = (x, y, h, k) => { eclaire(x, y, h * 1.5, k, .8); plein(`M${x} ${y - h * .6} L${x + h * .34} ${y} L${x} ${y + h * .6} L${x - h * .34} ${y}Z`, melange(k, '#ffffff', .6)); plein(`M${x} ${y - h * .6} L${x + h * .34} ${y} L${x} ${y + h * .6}Z`, k); };
const baton = (x, y, a, k, n) => dans(x, y, () => {
  g.rotate(a); const L = [0, 76, 96, 104][n], bas = n > 1 ? 82 : 60, bois = n > 2 ? ['#ffe39a', '#a9762c'] : ['#a07adf', '#4a2f86']; ligne(`M0 ${bas} V${-L}`, 10, bois[1]); ligne(`M-2 ${bas} V${-L}`, 4.5, bois[0]);
  if (n === 1) { ligne(`M0 ${-L} q-16 -8 -8 -24 q12 -12 20 2`, 9, bois[1]); cristal(2, -L - 12, 20, k); return; }
  if (n === 2) { const d = `M-22 ${-L - 46} Q-32 ${-L - 6} 0 ${-L} Q32 ${-L - 6} 22 ${-L - 46}`; ligne(d, 8, bois[1]); ligne(d, 3, bois[0]); cristal(0, -L - 32, 42, k); return; }
  for (const s of [-1, 1]) forme(`M${s * 6} ${-L} C${s * 60} ${-L - 4} ${s * 62} ${-L - 62} ${s * 44} ${-L - 88} C${s * 44} ${-L - 48} ${s * 24} ${-L - 30} ${s * 6} ${-L - 16}Z`, '#ffe39a', '#a9762c', -3, -3); cristal(0, -L - 46, 62, k); vif(rond(0, -L - 46, 56, 17, -.3), k, 2.6, .9); for (const q of [.4, 2.5, 4.6]) plein(etoile(Math.cos(q) * 54, -L - 46 + Math.sin(q) * 18, 8, 4, .35), '#fff');
});
const epee = (x, y, a, k, n) => dans(x, y, () => { g.rotate(a); const h = [0, 72, 100, 124][n], w = [0, 6, 8, 11][n]; ligne('M0 14 V-6', 9, '#2f2760'); if (n > 1) vif(`M0 -20 V${-h - 6}`, k, n * 4.4, 1); plein(`M${-w} -14 L${-w + 1} ${-h} L0 ${-h - 16} L${w - 1} ${-h} L${w} -14Z`, n > 1 ? melange(k, '#ffffff', .75) : '#cfd6f5'); plein(`M1 -14 V${-h - 12} L${w - 1} ${-h} L${w} -14Z`, n > 1 ? melange(k, '#ffffff', .35) : '#8f9cd0'); forme(rr(-20 - n * 2, -17, 40 + n * 4, 11, 5), ...(n > 2 ? ['#ffe39a', '#a9762c'] : ['#f1eafc', '#a08cd0']), -3, -3); });
const bouclier = (x, y, k, n) => dans(x, y, () => { const s = .72 + n * .14, d = 'M0 -46 C18 -34 34 -34 42 -34 C42 8 28 32 0 48 C-28 32 -42 8 -42 -34 C-34 -34 -18 -34 0 -46Z'; g.scale(s, s); forme(d, melange(k, '#ffffff', .1), melange(k, '#1d1850', .6), -7, -6); neon(d, n > 2 ? DORE : '#ffffff', 3.2, .35); plein(etoile(0, -2, 17), n > 2 ? DORE : '#fff'); });
const grimoire = (x, y, k) => dans(x, y, () => { eclaire(0, -14, 70, k, .7); forme('M-42 -4 Q-20 -16 0 -2 Q20 -16 42 -4 L42 26 Q20 14 0 28 Q-20 14 -42 26Z', '#5a3a9a', '#2f1f63', -3, -3); forme('M-38 -10 Q-18 -22 0 -8 Q18 -22 38 -10 L38 17 Q18 7 0 20 Q-18 7 -38 17Z', '#fff7e4', '#d9c3ea', -4, -2); for (const [a, b] of [[-30, -10], [8, 30]]) for (const j of [0, 8]) ligne(`M${a} ${-6 + j + (a < 0 ? 0 : 3)} L${b} ${-5 + j + (a < 0 ? 5 : -2)}`, 2.6, '#a48ac9'); });
const GRANDEUR = 1.08, MAINS = { vise: [-92, -122, -.5], leve: [-66, -168, -.28], frappe: [-104, -92, -1.35], repos: [-74, -84, -.06], appel: [70, -200, 0], boit: [-44, -96, 0] };
// h : { l, geste (voir MAINS), dos, mine, k : la couleur du sort, objet : ce qu'il tend, pas : l'image de la marche, miroir : l'image sera retournée }. Pieds en 0,0, tourné vers la gauche.
function hero(h) {
  const l = h.l, mage = l.metier !== 'guerrier', dos = h.dos, C = l.pull, or = l.nt > 2 ? DORE : l.accent, a = (h.pas || 0) / 6 * Math.PI * 2, p = h.pas === undefined ? 0 : Math.sin(a), q = h.pas === undefined ? 0 : Math.cos(a), s = dos ? 1 : -1;
  g.save(); g.scale(GRANDEUR, GRANDEUR); if (h.pas !== undefined) g.translate(0, -Math.abs(q) * 4);
  if (!mage && !dos && l.nt > 1) forme('M-24 -112 C-6 -120 26 -118 40 -106 C80 -78 92 -44 96 -16 C70 -22 40 -8 10 -12Z', melange(C[1], '#2a1a60', .2), melange(C[1], '#0b0820', .5), -8, -4);
  for (const [x, u, v] of [[19, -p, q], [-17, p, -q]]) { const haut = Math.max(0, h.pas === undefined ? 0 : v) * 10, X = x + u * 15 * s; membre(`M${x} -40 L${X} ${-12 - haut}`, 27, l.jean); if (dos) forme(rond(X + 2, -4 - haut, 15, 10), ...SEMELLE(l).slice(0, 2), -3, -3); else dans(X + 1, -4 - haut, () => { g.scale(1.18, 1.18); basket(0, 0, l); }); }
  const [bx, by, an] = MAINS[h.geste], ax = h.geste === 'leve' ? 72 : 66, ay = h.geste === 'leve' ? -150 : -62;
  const autre = () => { membre(`M40 -96 Q${ax + 12} -78 ${ax} ${ay}`, 25, C); if (mage) forme(`M${ax - 20} ${ay - 2} L${ax + 18} ${ay - 6} L${ax + 13} ${ay + 20} L${ax - 13} ${ay + 20}Z`, C[2], C[1], -3, -3); main(ax, ay + 4, l, 12.5); };
  if (dos) autre();
  if (mage) { const b = 'M-72 -10 Q-34 7 2 3 Q42 7 75 -10'; forme('M-34 -110 C-62 -80 -70 -30 -74 -8 Q-36 10 2 6 Q44 10 78 -8 C72 -34 64 -82 38 -110Z', C[0], C[1], -14, -6); ligne('M-8 -60 L-12 2 M26 -58 L38 0', 4, melange(C[1], C[0], .35)); l.nt > 1 ? neon(b, or, 4.2, .5) : ligne(b, 6, C[2]); if (l.nt > 2) for (const [x, y] of [[-44, -30], [6, -26], [50, -32]]) plein(etoile(x, y, 8), DORE); }
  buste(l, dos); if (mage && !dos) { ligne('M-52 -56 Q2 -44 56 -56', 10, melange(C[1], '#0b0820', .3)); plein(etoile(2, -51, 9), or); }
  if (!mage && l.nt > 1 && !dos) { forme('M-36 -104 C-34 -70 -22 -52 2 -50 C26 -52 38 -70 40 -104 Q2 -92 -36 -104Z', '#eef1ff', '#8f9cd0', -6, -5); plein(etoile(2, -76, 12), or); }
  if (dos) { forme('M-42 -112 C-62 -70 -72 -30 -76 -6 Q0 14 80 -6 C74 -34 66 -72 46 -112 Q2 -122 -42 -112Z', melange(C[0], C[1], .25), melange(C[1], '#0b0820', .3), -12, -5); l.nt > 1 ? neon(etoile(2, -52, 20), or, 4, .5) : plein(etoile(2, -52, 16), C[2]); }
  dans(0, -166, () => { if (h.dort) { g.translate(-8, 10); g.rotate(-.17); } dos ? teteDos(l) : tete(l, h.mine || 'ouverts', null, false, h.miroir ? 'm' : ''); });
  if (!dos && l.metier === 'savant') grimoire(62, -78, h.k); else if (!dos && !mage) { autre(); if (l.na > 1) bouclier(70, -66, C[0], l.na); } else if (!dos) autre();
  if (!h.nu && !/^(appel|boit)$/.test(h.geste)) l.metier === 'guerrier' ? epee(bx, by, an, h.k, l.na) : baton(bx, by, an * .6, h.k, l.na);
  if (h.geste === 'boit') dans(bx + 2, by - 6, () => { g.scale(1.4, 1.4); mug(0, 0); });
  membre(`M-41 -96 Q${(bx - 41) / 2 - (bx < 0 ? 14 : -70)} ${(by - 96) / 2 + 18} ${bx} ${by}`, 25, C); if (mage) { g.save(); g.translate(bx, by); g.rotate(bx < 0 ? .9 : -.6); forme('M-16 -8 L18 -14 L22 18 L-8 22Z', C[2], C[1], -3, -3); g.restore(); }
  if (h.objet) dans(bx, by, () => { g.scale(1.25, 1.25); OBJETS[h.objet](); }); main(bx, by, l, 13); g.restore();
}
// D'où part son sort, en pixels depuis ses pieds.
const pointe = (l, miroir) => { const [x, y, a] = MAINS.vise, n = l.metier === 'guerrier' ? [0, 80, 112, 134][l.na] : [0, 88, 128, 150][l.na], an = l.metier === 'guerrier' ? a : a * .6; return [(miroir ? -1 : 1) * GRANDEUR * (x + Math.sin(an) * n), GRANDEUR * (y - Math.cos(an) * n)]; };
const imageHero = (l, h) => image(['hero', l.id, h.geste, +!!h.dos, h.mine, h.k, h.objet, h.pas, +!!h.dort, +!!h.miroir].join('|'), 470, 520, 255, 482, () => { ombre(0, 2, 58, 19, .9); hero({ l, ...h }); });
const imageKo = (l, signal) => image(['ko', l.id, signal].join('|'), 520, 300, 260, 220, () => { ombre(0, 6, 130, 30, .8); g.translate(110, -34); g.rotate(-1.35); hero({ l, geste: 'repos', nu: true, k: l.accent, mine: signal === 'coupe' ? 'eteint' : 'croix' }); });

// ---------- Les champignons ----------
function grimace(m, k) {
  const E = (d, w) => vif(d, k, w);
  if (m === 'ko') E('M-38 -10 l20 20 M-18 -10 l-20 20 M18 -10 l20 20 M38 -10 l-20 20', 6.5); else if (m === 'touche') { E('M-38 -11 l19 11 l-19 11 M38 -11 l-19 11 l19 11', 7); E(rond(0, 24, 7, 6), 4); } else if (m === 'dort') E('M-38 0 q11 9 22 0 M16 0 q11 9 22 0', 6);
  else { E('M-40 -11 L-16 2 L-34 6Z M40 -11 L16 2 L34 6Z', 6); E('M-30 25 l10 -8 l10 8 l10 -8 l10 8 l10 -8 l10 8', 5); }
}
const champi = (e, m, o) => peint(CHAIR, () => champi_(e, m, o));
function champi_(e, m, o = {}) { // pied en 0,0 ; 180 de large environ
  const [c, s, p, k] = ESPECES[e]; ombre(0, 4, 92, 27, .85); if (!o.nu) eclaire(0, -20, 150, k, .3);
  if (o.petits) for (const [x, y, z] of [[-74, 10, .34], [78, 6, .42], [58, 20, .26]]) dans(x, y, () => { g.scale(z, z); champi(e, 'dort', { nu: true }); });
  forme('M-40 0 C-54 -34 -38 -58 -34 -66 H36 C42 -56 54 -32 40 0 Q0 15 -40 0Z', '#d9cdfb', '#7565b5', -10, -6); forme(rr(-35, -53, 70, 44, 16), '#0d0a2a', '#080618', -2, -2); dans(0, -30, () => { g.scale(.64, .64); grimace(m, k); });
  forme('M-62 -60 Q0 -34 64 -60 Q40 -76 0 -76 Q-40 -76 -62 -60Z', '#a48fe0', '#5b4aa6', -4, -4); for (let i = -4; i <= 4; i++) ligne(`M${i * 13} ${-49 + Math.abs(i) * 2.2} L${i * 8} -70`, 2.4, '#5b4aa6');
  forme('M-84 -60 C-84 -122 -42 -146 2 -146 C50 -146 88 -120 86 -60 Q60 -70 2 -66 Q-56 -70 -84 -60Z', c, s, -15, -11); vif('M-80 -59 Q-54 -69 2 -65 Q58 -69 82 -59', k, 3.4, .9); plein('M-58 -104 Q-40 -132 -8 -136 Q-38 -120 -58 -104Z', '#fff', .3);
  for (const [x, y, r] of [[-46, -92, 13], [2, -118, 16], [52, -90, 12], [8, -84, 9], [-22, -76, 6], [34, -122, 6]]) { eclaire(x, y, r * 2.4, k, .45); plein(rond(x, y, r, r * .78), p); }
  if (o.fendu) vif('M22 -146 l-10 22 16 12 -14 20 10 14', '#fff1d0', 3.4, 1); if (o.fendu > 1) dans(-46, -112, () => { g.rotate(-.55); forme(rr(-19, -7, 38, 14, 6), '#f1eafc', '#a08cd0', -1, -1); plein(rr(-6, -5, 12, 10, 2), '#cdbfe8'); });
  if (o.roi) { forme('M-34 -128 L-42 -168 L-18 -148 L2 -182 L22 -148 L46 -168 L38 -128 Q2 -140 -34 -128Z', '#ffe39a', '#b27a2c', -5, -4); for (const [x, y] of [[-42, -170], [2, -184], [46, -170]]) { eclaire(x, y, 16, k, .8); plein(rond(x, y, 5.5), '#fff'); } plein(rond(2, -148, 6), k); }
  if (o.etoiles) for (let i = 0; i < 4; i++) { const a = .5 + i * 1.57; vif(etoile(Math.cos(a) * 66, -164 + Math.sin(a) * 18, 9), JAUNE, 2.6, .8); }
}
const grosseur = (c, place) => !c ? .8 : Math.round(Math.min(place, .95 + Math.min(c.total, 18) * .085) * 20) / 20; // place : ce que laisse le cercle de ses agents
const imageChampi = (p, c, mine, z, f) => { const o = { fendu: c && !c.ko ? c.pv <= c.total / 3 ? 2 : c.pv <= c.total * .7 ? 1 : 0 : c ? 1 : 0, roi: c?.roi, petits: c?.total >= 8, etoiles: c?.ko }; return image(['champi', especeDe(p), mine, z, f, o.fendu, +!!o.roi, +!!o.petits, +!!o.etoiles].join('|'), 320 * z, 290 * z, 160 * z, 235 * z, () => { g.scale(z * (1 + f * .012), z * (1 - f * .016) * (c?.ko ? .8 : 1)); champi(especeDe(p), mine, o); }); };

// ---------- Les sorts ----------
const ELAN = 1500, TEMPS = 170, COUPS = 5, reprise = id => 2500 + hash(id) % 1200; // il prend son élan, puis le sort part en cinq images
function sort(genre, u, v, f) { // de 0,0, la pointe de l'arme, au champignon en u,v
  const k = LUEURS[genre], L = Math.hypot(u, v) || 1, an = Math.atan2(v, u), pt = (t, e = 0) => [u * t - v / L * e, v * t + u / L * e], fin = Math.min(1, [.34, .68, 1, 1, 1][f]), al = (n, m) => hash([genre, f, n].join()) % m, trait = l => 'M' + l.map(z => z.join(' ')).join(' L');
  if (f < 4) {
    if (genre === 'foudre') for (const [s, w, a] of [[1, 7, 1], [2, 3.5, .7]]) { const n = Math.max(5, Math.round(L / 34)), l = [[0, 0]]; for (let i = 1; i < n; i++) l.push(pt(i / n, (al('z' + s + i, 100) / 50 - 1) * 24 * s)); vif(trait([...l, [u, v]]), k, w, a); }
    if (genre === 'feu' && f < 3) { const [m, n] = pt(fin, -14 * Math.sin(fin * 3)), r = Math.min(40, L * .14 + 14); g.save(); if (!CLAIR) g.globalCompositeOperation = 'lighter'; for (let i = 14; i > 0; i--) { const t = fin * (1 - i / 15); plein(rond(...pt(t, -14 * Math.sin(t * 3)), r * (1 - i / 16)), i % 2 ? '#ff5a28' : '#ff9d3a', .16); } g.restore(); eclaire(m, n, r * 2.8, k, .9); forme(rond(m, n, r, r * .9, an), '#ffd98a', '#ff6a2a', Math.cos(an) * r * .4, Math.sin(an) * r * .4); plein(rond(m + Math.cos(an) * r * .3, n + Math.sin(an) * r * .3, r * .42), '#fff7dd'); for (let i = 0; i < 9; i++) plein(rond(...pt(fin * al('t' + i, 100) / 100, al('e' + i, 60) - 30), 2 + i % 3 * 1.6), i % 2 ? '#ffd98a' : '#ff9d3a'); }
    if (genre === 'givre') for (const [d, e, s] of [[-.4, -26, .7], [-.22, 20, .85], [0, -8, 1.1], [-.12, -30, .7]]) { const t = fin + d; if (t < 0) continue; const [p, q] = pt(t, e * (1.1 - t)); eclaire(p, q, 40 * s, k, .7); ligne(`M${pt(Math.max(0, t - .16), e).join(' ')} L${p} ${q}`, 3, '#cfe6ff'); dans(p, q, () => { g.rotate(an); g.scale(s, s); plein('M34 0 L-4 -11 L-30 0 L-4 11Z', '#eaf6ff'); plein('M34 0 L-4 11 L-30 0Z', '#7fb0ff'); }); }
    if (genre === 'rune') for (const [s, c] of [[1, k], [-1, ROSE]]) vif(trait(Array.from({ length: 27 }, (_, i) => { const t = i / 26 * fin; return pt(t, s * Math.sin(t * 13 - f * 1.3) * 20 * Math.sin(t * 3.14)); })), c, 4.5, .9);
    if (genre === 'seve') { const l = Array.from({ length: 25 }, (_, i) => { const t = i / 24 * fin; return pt(t, Math.sin(t * 9) * 26 * (1 - t * .4)); }); vif(trait(l), k, 6, .9); for (const i of [4, 9, 14, 19]) { const [a, b] = l[i]; plein(rond(a + 8, b - 10, 11, 5.5, -.7), '#8dffb9'); plein(rond(a - 8, b + 8, 11, 5.5, -.7), '#3fc98a'); } }
    if (genre === 'lame' && f < 3) dans(...pt(fin), () => { g.rotate(an); vif('M-14 -62 Q46 0 -14 62', '#ffffff', 8, 1); vif('M-46 -40 Q0 0 -46 40', '#cfe0ff', 4, .7); });
  }
  if (f > 1) { const n = f - 2; eclaire(u, v, [90, 105, 70][n], k, [.9, .7, .35][n]); for (let i = 0; i < 9; i++) { const a = i * .698 + .2, r = 14 + n * 16, R = 26 + n * 18 + i % 3 * 12; ligne(`M${u + Math.cos(a) * r} ${v + Math.sin(a) * r} L${u + Math.cos(a) * R} ${v + Math.sin(a) * R}`, 4 - n, i % 2 ? '#fff' : k); } }
}
const imageSort = (genre, u, v, f) => { const m = 120, x = Math.min(0, u) - m, y = Math.min(0, v) - m; return image(['vifsort', genre, u, v, f].join('|'), Math.abs(u) + m * 2, Math.abs(v) + m * 2, -x, -y, () => sort(genre, u, v, f)); };
const cercle = (r, k) => image(['halocercle', r, k].join('|'), r * 330, r * 200, r * 165, r * 100, () => { const u = r * U * .9; plan('SOL', 0, 0, 0, () => { g.globalAlpha = .85; vif(rond(0, 0, u), k, 4.5, .9); for (const d of [rond(0, 0, u * .84), etoile(0, 0, u * .82, 3, .5), etoile(0, 0, -u * .82, 3, .5)]) ligne(d, 2.4, k); for (let i = 0; i < 8; i++) { const q = i * .785; plein(rond(Math.cos(q) * u * .92, Math.sin(q) * u * .92, 5), '#fff'); } }); });

// ---------- Le mobilier ----------
const eclat = (x, y, h, w, k) => { forme(`M${x - w} ${y - h * .3} L${x - w * .25} ${y - h} L${x + w} ${y - h * .42} L${x + w * .5} ${y} L${x - w * .6} ${y}Z`, melange(k, '#ffffff', .4), melange(k, '#2a1a60', .35), -w * .55, 0); vif(`M${x - w * .25} ${y - h} L${x + w * .05} ${y - h * .3}`, k, 2.4, .8); };
const cristaux = k => () => { ombre(0, 4, 56, 20, .7); eclaire(0, -30, 105, k, .5); for (const [x, y, h, w] of [[-18, 0, 96, 18], [16, 4, 66, 15], [36, 6, 36, 10]]) eclat(x, y, h, w, k); };
const sapin = i => { const [c, o] = [['#2fa58a', '#17595e'], ['#3f8fb8', '#1f4a78'], ['#38b896', '#1a6a63']][i % 3]; g.scale(1.5, 1.5); ombre(3, 3, 46, 17, .6); ligne('M0 2 V-34', 15, '#3a2a63'); for (const [y, w, h] of [[-24, 62, 84], [-74, 50, 76], [-122, 37, 74]]) forme(`M${-w} ${y} Q0 ${y + 19} ${w} ${y} L5 ${y - h} Q0 ${y - h - 6} -5 ${y - h}Z`, c, o, -w * .32, -4); };
const flacon = (x, y, h, k) => { eclaire(x, y - 16, 30, k, .6); forme(`M${x - 5} ${y - h} H${x + 5} V${y - h * .6} C${x + 16} ${y - 14} ${x + 14} ${y} ${x} ${y} C${x - 14} ${y} ${x - 16} ${y - 14} ${x - 5} ${y - h * .6}Z`, melange(k, '#ffffff', .35), melange(k, '#2a1a60', .3), -4, -3); };
const MOBILIER_ = {
  camp: [560, 560, 280, 400, f => { ombre(0, 6, 90, 34, .7); for (let i = 0; i < 9; i++) { const a = i * .698; dans(Math.cos(a) * 66, Math.sin(a) * 26 + 4, () => forme(rond(0, 0, 17, 12), '#6d5cbb', '#332868', -4, -4)); } for (const a of [-.5, .5, 1.6]) dans(0, 0, () => { g.scale(1, .5); g.rotate(a); ligne('M-46 0 H46', 16, '#5a3350'); ligne('M-46 -4 H46', 7, '#a86a5c'); }); eclaire(0, -40, 230 + f % 3 * 5, '#ff7a30', .7); for (const [x, w, h, i] of [[-24, 30, 74, 0], [22, 32, 82, 1], [0, 46, 128, 2]]) flamme(x, 0, w, h, f, i); }, [110, 8]],
  chaudron: [280, 300, 140, 240, f => { const k = VERT; ombre(0, 6, 74, 26, .8); for (const x of [-34, 34]) ligne(`M${x} -14 L${x * 1.3} 8`, 11, '#17123f'); forme('M-62 -70 C-84 -20 -44 6 0 6 C44 6 84 -20 62 -70Z', '#4a3f8c', '#1d1845', -12, -4); forme(rond(0, -72, 68, 21), '#6d5cbb', '#332868', -4, -4); plein(rond(0, -72, 54, 15), k); eclaire(0, -84, 120, k, .7); for (const [x, r, d] of [[-20, 9, 0], [14, 11, 2], [30, 6, 4], [-6, 7, 5]]) { const e = (f + d) % 6 / 6; plein(rond(x + Math.sin(e * 6) * 5, -74 - e * 78, r * (1 - e * .4)), melange(k, '#ffffff', .45), .9 * (1 - e)); } }, [260, 6]],
  etabli: [360, 330, 180, 230, () => { boite(-1.05, 1.05, -.42, .42, 0, .78, '#a86a5c', '#5a3350', '#4a2a44', 7); neon(trace([[-1.05, .42, .74], [1.05, .42, .74], [1.05, -.42, .74]]), JAUNE, 4, .7); const [x, y] = P(-.5, 0, .78); forme(`M${x - 34} ${y - 40} H${x + 40} L${x + 22} ${y - 22} H${x + 16} L${x + 24} ${y} H${x - 24} L${x - 14} ${y - 22} Q${x - 34} ${y - 26} ${x - 34} ${y - 40}Z`, '#9aa6d8', '#4a5490', -5, -5); const [u, v] = P(.5, .02, .78); for (const [q, k, h] of [[-26, ROSE, 38], [0, CYAN, 48], [26, VERT, 34]]) flacon(u + q, v, h, k); }],
  totem: [220, 330, 110, 280, () => { ombre(0, 4, 40, 15); boite(-.2, .2, -.2, .2, 0, 1.2, '#6d5cbb', '#493b8c', '#332868', 5); eclaire(0, -176, 74, AMBRE, .8); boite(-.13, .13, -.13, .13, 1.2, 1.5, '#fff0cf', '#ffd9a0', '#ffb45e', 3); boite(-.2, .2, -.2, .2, 1.5, 1.57, '#6d5cbb', '#493b8c', '#332868', 2); }],
  souche: [220, 200, 110, 130, () => { ombre(0, 8, 74, 26); boite(-.42, .42, -.42, .42, 0, .42, '#a86a5c', '#5a3350', '#4a2a44', 16); plan('SOL', 0, 0, .425, () => { for (const r of [34, 22, 10]) ligne(rond(0, 0, r), 2.4, '#7a4a52'); }); }],
  ...Object.fromEntries([CYAN, ROSE, VIOLET].map((k, i) => ['cristaux' + i, [240, 220, 120, 150, cristaux(k)]])),
  ...Object.fromEntries([0, 1, 2].map(i => ['sapin' + i, [220, 350, 110, 320, () => sapin(i)]])),
}, MOBILIER = Object.fromEntries(Object.entries(MOBILIER_).map(([n, [w, h, x, y, f, ...suite]]) => [n, [w, h, x, y, i => peint(JOUR, () => f(i)), ...suite]]));

// ---------- Le plan ----------
// Les ronds et le feu de camp sont rangés sur des étagères, du fond vers l'avant. Entre deux étagères passe un chemin : c'est par là que tout le monde marche.
const PLACES = [[], [-6], [-30, 34], [-48, -4, 46], [-60, -22, 18, 56]], RAYONS = [0, 1.9, 2.55, 3, 3.5], BORD = 1.2, VOIE = .75;
function placesDuRond(n) { // autour du champignon, moitié à droite, moitié à gauche ; devant reste libre, pour qu'on voie son visage
  const l = []; let r = 0;
  for (let anneau = 0; n > 0; anneau++) { const m = Math.min(n, 8), k = Math.ceil(m / 2); r = anneau ? r + 1.75 : RAYONS[k]; for (const [q, c] of [[k, 0], [m - k, 1]]) for (const a of PLACES[q]) { const b = a + (anneau % 2 ? 10 : 0), t = (c ? 180 - b : b) * Math.PI / 180, C = Math.cos(t), S = Math.sin(t); l.push({ x: r / Math.SQRT2 * (C + S), y: r / Math.SQRT2 * (S - C), gauche: !!c, bas: S > .3, dos: S > .62 }); } n -= m; }
  return { l, r, demi: r + .8, place: Math.max(1.1, (l.length > 8 ? RAYONS[4] : r) * .92 - .35) };
}
const SIEGES = [[-35, 215, -72, 252], [-20, 200, -45, 225, -70, 250, -90], [-14, 194, -32, 212, -50, 230, -70, 250, -90]];
function placesDuCamp(n) { const l = []; let r = 0; for (let i = 0; !i || l.length < n; i++) { r = 1.95 + i * 1.4; for (const a of SIEGES[Math.min(i, 2)]) { const t = a * Math.PI / 180, C = Math.cos(t), S = Math.sin(t); l.push({ x: r / Math.SQRT2 * (C + S), y: r / Math.SQRT2 * (S - C), miroir: C < -.01 }); } } return { l, fond: r * .97 + .6 }; }
function calculerClairiere(equipes, afk) {
  const camp = placesDuCamp(afk), ronds = equipes.map(([nom, n]) => ({ nom, n: Math.max(1, n), ...placesDuRond(Math.max(1, n)) })), objets = [...ronds.map(r => ({ r, w: r.demi * 2 })), { camp, w: camp.fond + 2.75 }], somme = objets.reduce((t, o) => t + o.w, 0);
  let mieux = null;
  for (let L = Math.max(...objets.map(o => o.w)); L <= somme + 1; L += .8) {
    const etageres = [[]]; let x = 0; for (const o of objets) { if (x && x + o.w > L + .01) { etageres.push([]); x = 0; } etageres.at(-1).push(o); x += o.w; }
    const NX = BORD + Math.max(...etageres.map(e => e.reduce((t, o) => t + o.w, 0))) + .3, NY = BORD + etageres.reduce((t, e) => t + Math.max(...e.map(o => o.w)) + VOIE, 0) + .05, cout = NX + NY + Math.abs(NX - NY) * .12; if (!mieux || cout < mieux.cout - .01) mieux = { cout, NX, NY, etageres };
  }
  const f = { type: 'clairiere', NX: mieux.NX, NY: mieux.NY, places: camp.l.length, ronds: [], voies: [], coins: [], droit: { rangs: 1, ilots: [] }, gauche: { rangs: 1, ilots: [] } }; let y = BORD;
  mieux.etageres.forEach((e, i) => {
    const h = Math.max(...e.map(o => o.w)); let x = BORD; f.voies.push(y + h + VOIE / 2);
    e.forEach((o, j) => { if (o.r) f.ronds.push({ ...o.r, x: x + o.r.demi, cy: y + o.r.demi, voie: y + h + VOIE / 2, arche: !i ? 'X' : !j ? 'Y' : '' }); else f.camp = { ...o.camp, x: x + o.camp.fond, y: y + o.camp.fond, voie: y + h + VOIE / 2 }; if (j) f.coins.push([x, y + .25]); x += o.w; });
    for (let u = x + .75; u < mieux.NX - .5; u += 1.5) for (let v = y + .6; v < y + h - .4; v += 1.7) f.coins.push([u + (hash('u' + u + v) % 50 - 25) / 100, v, 1]); y += h + VOIE;
  });
  return f;
}
function amenagerClairiere(f) {
  COULOIR = f.voies[0]; ALLEE = .62; AFK = { x: f.camp.x, y: f.camp.y }; ENTREE = trajet([[PORTE, COULOIR]]); const sortie = (...pts) => { const y = pts.at(-1)[1]; return trajet([...pts, [ALLEE, y], ...(Math.abs(y - COULOIR) > .01 ? [[ALLEE, COULOIR]] : [])]); };
  for (const r of f.ronds) {
    meubles.push({ n: 'champi|' + r.nom, projet: r.nom, place: r.place, x: r.x, y: r.cy, b: [r.x - .75, r.x + .75, r.cy - .75, r.cy + .75] });
    for (const s of r.l) { const x = r.x + s.x, y = r.cy + s.y, bord = s.gauche ? x : r.x + r.demi - .1; bureaux.push({ equipe: r.nom, x, y, n: bureaux.length, qui: null, mi: s.gauche, bas: s.bas, dos: s.dos, cible: r, t: sortie([x, y], ...(s.gauche ? [] : [[bord, y]]), [bord, r.voie]) }); }
  }
  const { x, y, voie, l, fond } = f.camp, m = (n, a, b, x0, x1, y0, y1, o) => meubles.push({ n, x: x + a, y: y + b, b: [x + a + x0, x + a + x1, y + b + y0, y + b + y1], ...o }), chez = (a, b, o) => coins.push({ x: x + a, y: y + b, qui: null, ...o, t: sortie([x + a, y + b], [x - fond, y + b], [x - fond, voie]) });
  m('camp', 0, 0, -.6, .6, -.6, .6); m('chaudron', -1.72, 1.35, -.5, .5, -.5, .5); m('etabli', 1.5, 1.75, -1.05, 1.05, -.42, .42); m('chat', -.35, 1.75, -.5, .5, -.3, .3);
  for (const s of l) { m('souche', s.x, s.y, -.42, .42, -.42, .42); chez(s.x, s.y, { assis: true, miroir: s.miroir }); } chez(-2.2, .72, { pose: 'boit', miroir: true, cafe: true });
  const gens = [...bureaux, ...coins, ...meubles], cache = (a, b, h) => gens.some(q => { const devant = a + b - q.x - q.y; return devant > 0 && devant < h && Math.abs(a - b - q.x + q.y) < 1.6; }); // rien de haut devant un héros ou un champignon
  f.coins.forEach(([a, b, loin], i) => { if (Math.hypot(a - x, b - y) < 2 || cache(a, b, 1.1)) return; const n = loin && !cache(a, b, 6.5) ? ['sapin0', 'cristaux1', 'sapin1', 'sapin2', 'cristaux0', 'totem'][(i + hash(a + '')) % 6] : ['cristaux1', 'cristaux0', 'cristaux2'][i % 3]; meubles.push({ n, x: a, y: b, b: [a - .25, a + .25, b - .25, b + .25] }); });
}

// ---------- Le décor ----------
function arche(nom, x, y, mi) {
  const w = 1.7, k = teinte(nom), c = ['#8574d6', '#5b4aa6', '#40337d'], b = (u, z0, z1, e) => mi ? boite(x - e, x + e, y + u - e, y + u + e, z0, z1, ...c, 5) : boite(x + u - e, x + u + e, y - e, y + e, z0, z1, ...c, 5), t = ['#6d5cbb', '#493b8c', '#332868'];
  const Z = 4.25, pied = u => { b(u, 0, Z, .2); b(u, Z, Z + .17, .27); }; pied(-w); mi ? boite(x - .16, x + .16, y - w - .3, y + w + .3, Z - .4, Z - .13, ...t, 5) : boite(x - w - .3, x + w + .3, y - .16, y + .16, Z - .4, Z - .13, ...t, 5); pied(w);
  if (!nom) return; const q = mi ? ['YR', x + .2, y, Z - .85] : ['X', x, y + .2, Z - .85], h = Math.min(74, 350 / nom.length / .586), l = nom.length * h * .3; clignotant('nom|' + nom, 60, cadreDe(...q, -l, -h * .6, l, h * .6), () => plan(...q, () => CLAIR ? pancarte(nom.toUpperCase(), h, l, k) : neonTexte(nom.toUpperCase(), 0, 0, h, k)));
}
// De jour, le nom est peint sur une planche.
function pancarte(nom, h, l, k) { forme(rr(-l - h * .4, -h * .72, l * 2 + h * .8, h * 1.44, 12), '#fffaf0', '#d8bd94', -3, -4); g.save(); g.font = `700 ${h}px "Cascadia Mono","Cascadia Code",Consolas,monospace`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = melange(k, '#1c1440', .38); g.fillText(nom, 0, 2); g.restore(); }
const decorClairiere = () => peint(JOUR, dessinerClairiere);
function dessinerClairiere() {
  const p = (x0, x1, y0, y1) => [[x0, y0, 0], [x1, y0, 0], [x1, y1, 0], [x0, y1, 0]], X = NX + .15, Y = NY + .15, a = -.3, al = (s, i) => hash(s + i) % 1000 / 1000, sur = (s, i) => P(al(s + 'a', i) * NX, al(s + 'b', i) * NY), aire = NX * NY;
  boite(1.4, NX - 1.4, 1.4, NY - 1.4, -1.5, -.8, '#1b1436', '#1f1845', '#151035', 20); boite(a, X, a, Y, -.7, 0, '#1d4a4c', '#3a2a63', '#2a1f4d', 26);
  for (let i = 0; i * .8 < NX - .8; i++) ligne(trace([[.2 + i * .8, Y, -.24 - i % 3 * .13], [.6 + i * .8, Y, -.24 - i % 3 * .13]]), 5, '#4a3780'); for (let i = 0; i * .75 < NY - .8; i++) ligne(trace([[X, .2 + i * .75, -.24 - i % 3 * .13], [X, .55 + i * .75, -.24 - i % 3 * .13]]), 5, '#1f1742');
  const sol = face(p(a, X, a, Y), '#1b5450', 26); g.save(); g.clip(sol);
  for (let i = 0; i < aire / 3; i++) { const [x, y] = sur('h', i); plein(rond(x, y, 60 + i % 5 * 26, 26 + i % 4 * 11), i % 2 ? '#1f625a' : '#184a4a', .55); }
  const voies = forme_.voies.length > 1 ? forme_.voies.slice(0, -1) : forme_.voies, chemin_ = pts => { for (const [w, k] of [[78, '#2f2a5c'], [64, '#43397c']]) ligne(trace(pts), w, k); };
  if (voies.length > 1) chemin_([[ALLEE, voies[0], 0], [ALLEE, voies.at(-1), 0]]); for (const y of voies) { chemin_([[a, y, 0], [X, y, 0]]); for (let i = 0; .3 + i * .5 < NX; i++) { const [u, v] = P(.3 + i * .5, y + (hash('pv' + i + y) % 40 - 20) / 100); forme(rond(u, v, 20, 10), '#6d5cbb', '#40337d', -3, -3); } }
  for (const r of forme_.ronds) { const k = teinte(r.nom), R = (r.r + .32) * U; plan('SOL', r.x, r.cy, 0, () => { plein(rond(0, 0, R + 15), melange(k, ...(CLAIR ? ['#ffffff', .5] : ['#1b3a4c', .74]))); plein(rond(0, 0, R - 15), melange(k, ...(CLAIR ? ['#fffdf2', .74] : ['#1b2f4c', .66]))); g.globalAlpha = .85; neon(rond(0, 0, R), k, 4.5, .6); }); if (!CLAIR) flaque('SOL', r.x, r.cy, 0, R * 1.35, k, .24, sol); }
  { const { x, y, fond } = forme_.camp, r = (fond + .25) * U; plan('SOL', x, y, 0, () => { plein(rond(0, 0, r), '#3a2a63'); plein(rond(0, 0, r - 24), '#4a3576'); }); if (!CLAIR) flaque('SOL', x, y, 0, r * 1.5, '#c9743a', .5, sol); }
  for (let i = 0; i < aire / 2; i++) { const [x, y] = sur('f', i); if (i % 3) ligne(`M${x} ${y} l-5 -14 M${x} ${y} l1 -17 M${x} ${y} l7 -12`, 3, '#2f8f78'); else { ligne(`M${x} ${y} v-12`, 2.5, '#2f8f78'); plein(rond(x, y - 14, 4.5), [ROSE, CYAN, JAUNE][i % 9 / 3 | 0]); } }
  if (LUM.jour && !CLAIR) voiler('#8fb8ff', .1 * LUM.jour); g.restore(); const bord = trace([[a + .1, Y, -.03], [X, Y, -.03], [X, a + .1, -.03]]); CLAIR ? ligne(bord, 5, '#d3f2b4') : neon(bord, '#3fd0a8', 4.5, .7);
  for (let i = 0; .75 + i * 1.06 < NX; i++) dans(...P(.75 + i * 1.06, i % 2 * .14), () => sapin(i)); for (let i = 0; .9 + i * 1.08 < NY; i++) if (Math.abs(.9 + i * 1.08 - COULOIR) > 1.4) dans(...P(i % 2 * .14, .9 + i * 1.08), () => sapin(i + 1));
  for (const u of [-1.08, 1.08]) boite(-.02, .28, COULOIR + u - .14, COULOIR + u + .14, 0, 3.25, '#8574d6', '#5b4aa6', '#40337d', 5); boite(-.02, .26, COULOIR - 1.3, COULOIR + 1.3, 3.1, 3.34, '#6d5cbb', '#493b8c', '#332868', 5);
  for (const r of forme_.ronds) if (r.arche) r.arche === 'X' ? arche(r.nom, r.x, .5) : arche(r.nom, .32, r.cy, true);
}

// ---------- Chaque image ----------
const versLui = b => { const m = meubles.find(m => m.projet === b.equipe && m.n.startsWith('champi|')); return m && [m, champis.get(b.equipe)]; };
const phase = (p, t) => { const s = sortDe(p.d); if (!s || p.d.etat === 'attend' || p.d.genre === 'cafe') return null; if (CALME) return { s, u: ELAN, f: 1 }; const u = (t + hash(p.id) % 4000) % reprise(p.id), f = Math.floor((u - ELAN) / TEMPS); return { s, u, f: u >= ELAN && f < COUPS ? f : -1 }; };
const auPoste = () => bureaux.map(b => [b, b.qui && persos.get(b.qui)]).filter(([, p]) => p?.auBureau && p.d.etat !== 'pause');
function gesteHero(p, b, l, t) { // ce qu'il fait à cette image
  const d = p.d, att = d.etat === 'attend', jet = gesteDe(p.id), dec = hash(p.id) % 4000, bat = i => CALME ? 0 : Math.floor((t + dec) / i) % 2;
  if (att) { const n = patience(d, heure()), s = d.signal || 'question'; return { geste: 'appel', mine: n === 2 ? 'dort' : n ? 'agace' : s === 'question' ? 'question' : 'calme', dort: n === 2, objet: OBJETS[s] && s, k: JAUNE, miroir: b.mi }; }
  if (/vise|lance/.test(jet)) return { geste: 'leve', mine: 'content', k: l.accent }; if (jet) return { geste: 'repos', mine: 'touche', k: l.accent };
  if (d.genre === 'fini') return { geste: bat(600) ? 'leve' : 'vise', mine: 'content', k: DORE };
  if (d.genre === 'cafe') { const c = pauseCafe(t + dec); return { geste: 'boit', mine: c.boit ? 'content' : 'ouverts', k: l.accent }; }
  const ph = phase(p, t), mine = !CALME && Math.floor(t / 200 + dec) % 23 === 0 ? 'clin' : 'ouverts'; if (!ph) return { geste: 'repos', mine, k: l.accent, dos: b.dos };
  const k = LUEURS[ph.s] === '#ffffff' ? l.accent : LUEURS[ph.s], elan = ph.u > ELAN - 450 && ph.u < ELAN; return { geste: elan ? 'leve' : ph.s === 'lame' && l.metier === 'guerrier' && ph.f > 0 ? 'frappe' : 'vise', mine, k, dos: b.dos };
}
function objetsClairiere(o, t, sous_) {
  const touches = new Map(), sorts = [];
  for (const p of spectres) if (p.auBureau) { const b = p.but, l = look(p.d); if (b) o.push({ b: [b.x - .3, b.x + .3, b.y - .3, b.y + .3], devant: 1, f: () => sous_(1 - p.t / FONDU, () => pose(imageHero(l, { geste: 'repos', k: l.accent, dos: b.dos }), ...pos(b.x, b.y), b.mi)) }); }
  for (const [b, p] of auPoste()) {
    const l = look(p.d), q = pos(b.x, b.y), ici = [b.x - .3, b.x + .3, b.y - .3, b.y + .3];
    if (enPanne(p.d)) { o.push({ b: ici, devant: 1, f: () => sous_(presence(p), () => { pose(imageKo(l, p.d.signal), q[0] + secousse(p.id), q[1], b.mi); }) }); continue; }
    const att = p.d.etat === 'attend', h = gesteHero(p, b, l, t), n = patience(p.d, heure()), dec = hash(p.id) % 900, saut = p.d.genre === 'fini' && !CALME ? -Math.abs(Math.sin((t + dec) / 300)) * 14 : 0, tangue = (att && n < 2 && !CALME ? Math.sin(t / (n ? 110 : 180)) * 3 : 0) + secousse(p.id), feux_ = feuDe(p, t);
    const brule = devant => { for (const [c, a] of feux_) sous_(a * presence(p), () => pose(feuDeHero(c, devant, CALME ? 0 : (Math.floor(t / 100) + b.n * 3) % 8), ...q)); };
    o.push({ b: ici, devant: 1, f: () => { brule(false); sous_(presence(p), () => pose(imageHero(l, h), q[0] + tangue, q[1], b.mi, saut || (CALME ? 0 : Math.sin((t + dec) / 700) * 1.5))); brule(true); } });
    const ph = !att && !tr && phase(p, t), la = ph && ph.f >= 0 && versLui(b); if (!la || !la[1] || la[1].ko || gesteDe(p.id)) continue;
    const [m, c] = la, z = grosseur(c, m.place), [u, v] = pos(m.x, m.y), [x, y] = pointe(l, b.mi), but = [u + Math.sign(q[0] - u) * z * (b.dos ? 26 : 46), v - z * (b.dos ? 74 : 92)], devant = b.x + b.y > m.x + m.y ? b : m;
    if (ph.f > 1) touches.set(b.equipe, ph.f); sorts.push({ b: [devant.x + .8, devant.x + .85, devant.y + .8, devant.y + .85], f: () => sous_(presence(p), () => pose(imageSort(ph.s, Math.round(but[0] - q[0] - x), Math.round(but[1] - q[1] - y), ph.f), q[0] + x, q[1] + y)) });
  }
  for (const m of tr ? [...meubles, ...tr.partis.meubles] : meubles) if (m.n.startsWith('champi|')) o.push({ b: m.b, f: () => sous_(m.voile ?? 1, () => dessinerChampi(m, t, touches.get(m.projet))) });
  o.push(...sorts);
}
function dessinerChampi(m, t, touche) {
  const c = champis.get(m.projet), adieu = adieux.get(m.projet), [x, y] = pos(m.x, m.y), tic = CALME ? 0 : [0, 1, 2, 1][Math.floor(t / 420 + hash(m.n)) % 4];
  if (adieu) { adieu.t0 ??= vrai; const e = (vrai - adieu.t0) / 1100; if (e < 1) { const v = voile; voile = v * (1 - e); pose(imageChampi(m.projet, adieu.c, 'ko', adieu.z, 0), x, y - e * 40); voile = v; for (let i = 0; i < 9; i++) { const a = i * .7, r = 40 + e * 190; pose(imageSpore(Math.max(1, 3 - Math.floor(e * 3))), x + Math.cos(a) * r, y - 80 + Math.sin(a) * r * .6 - e * 50); } return; } if (e > 2) adieux.delete(m.projet); }
  const z = grosseur(c, m.place); pose(imageChampi(m.projet, c, !c ? 'dort' : c.ko ? 'ko' : touche ? 'touche' : 'colere', z, c?.ko ? 0 : tic), x + (touche && !CALME ? [0, 0, 7, -5, 2][touche] : 0), y);
}
const imageSpore = n => image('vifspore' + n, 90, 90, 45, 45, () => { g.scale(n / 3, n / 3); eclaire(0, 0, 42, DORE, .8); plein(rond(0, 0, 17), '#ffe9a0'); plein(rond(5, 5, 11), '#ffb93a'); plein(etoile(0, 0, 11, 4, .36), '#fff'); });
// Le feu d'un agent qui fait chauffer le PC : il brûle à ses pieds, sans cacher son visage.
const feuDeHero = (n, devant, f) => image(['feu', 'jeu', n, devant, f].join('|'), 340, 300, 170, 230, () => { const k = [0, .55, .8, 1.05][n]; if (!devant) { eclaire(0, -30, 130 * k + 20, '#ff7a30', .7); for (const [x, y, w, h, i] of [[-62, -8, 40, 100, 0], [64, -10, 42, 110, 1], ...(n > 1 ? [[-30, -14, 44, 140, 2], [34, -14, 44, 130, 3]] : [])]) flamme(x, y, w * k, h * k, f, i); return; } for (const [x, y, w, h, i] of [[-48, 14, 32, 48, 4], [50, 14, 32, 52, 5], ...(n > 2 ? [[0, 22, 40, 56, 6]] : [])]) flamme(x, y, w * k, h * k, f, i); });
function auSolClairiere(t) { for (const [b, p] of auPoste()) { const l = look(p.d), ph = phase(p, t); if (l.nt < 2 || !ph || enPanne(p.d) || CALME) continue; const e = ph.f >= 0 ? 1 : ph.u > ELAN - 450 && ph.u < ELAN ? .6 : 0; if (e) { voile = presence(p); pose(cercle(l.nt > 2 ? .85 : .66, LUEURS[ph.s] === '#ffffff' ? l.accent : LUEURS[ph.s]), ...pos(b.x, b.y), false, 0, e); voile = 1; } } }

// ---------- Les étiquettes ----------
// La vie du champignon, à son pied : une case par étape. Le nom du projet est toujours là, même quand son arche est loin.
const OR_LISIBLE = () => CLAIR ? '#8a5a00' : JAUNE;
function vieChampi(m, t) {
  const c = champis.get(m.projet); if (!c || !m.projet) return; const T = Math.round(taille()), k = c.ko ? OR_LISIBLE() : lisere(teinte(m.projet)), [u, v] = pos(m.x, m.y), z = grosseur(c, m.place), [sx, sy] = ecranDe(u, v + 26 * z), droit = c.ko ? 'K.-O.' : `${c.pv}/${c.total}`, petit = K < .2;
  const nom = mesurerLigne(m.projet, 700, T, T * 9), val = mesurerLigne(droit, 700, Math.round(T * .92)), w = petit ? T * 5 : Math.ceil(Math.max(T * 8.5, nom.largeur + val.largeur + T * 2.4)), h = Math.round(petit ? T * .9 : T * 2.35), marge_ = Math.ceil(T * .8), cle = ['vie', nom.texte, droit, k, w, h, T].join('|'); let im = bulles.get(cle);
  if (!im) {
    im = document.createElement('canvas'); im.width = w + marge_ * 2; im.height = h + marge_ * 2; const x = im.getContext('2d'); x.translate(marge_, marge_); x.save(); x.shadowColor = verre().ombre; x.shadowBlur = T * .7; x.fillStyle = verre().fond; x.beginPath(); x.roundRect(0, 0, w, h, T * .6); x.fill(); x.restore(); x.strokeStyle = k; x.lineWidth = 1.5 * DPR; x.stroke();
    if (!petit) { x.textBaseline = 'middle'; x.font = `700 ${T}px ${POLICE}`; x.fillStyle = verre().texte; x.fillText(nom.texte, T * .7, T * .92); x.textAlign = 'right'; x.font = `700 ${Math.round(T * .92)}px ${POLICE}`; x.fillStyle = c.ko ? k : verre().doux; x.fillText(droit, w - T * .7, T * .92); }
    const g_ = T * (petit ? .3 : .7), L = w - g_ * 2, y = petit ? h * .28 : T * 1.6, e = petit ? h * .44 : T * .42, n = c.total > 24 ? 1 : c.total; x.fillStyle = verre().rail; x.beginPath(); x.roundRect(g_, y, L, e, e / 2); x.fill(); if (c.pv) { x.fillStyle = melange(k, '#ffffff', .1); x.beginPath(); x.roundRect(g_, y, Math.max(e, L * c.pv / c.total), e, e / 2); x.fill(); } x.fillStyle = CLAIR ? '#ffffff' : '#130f2e'; for (let i = 1; i < n; i++) x.fillRect(g_ + L * i / n - DPR * .6, y, DPR * 1.2, e);
    if (bulles.size > 150) bulles.clear(); bulles.set(cle, im);
  }
  const X = Math.round(dedans(sx - w / 2, droite() - w)), Y = Math.round(sy), [a, b] = caser({ route: [] }, [[X, Y, X + w, Y + h]]); poserImage(im, cle, X + a - marge_, Y + b - marge_);
}
function flotte(texte, x, y, e, k) { const T = Math.round(taille() * 1.7), cle = ['flotte', texte, k, T].join('|'), w = Math.ceil(mesurerLigne(texte, 800, T).largeur) + T; let im = bulles.get(cle); if (!im) { im = document.createElement('canvas'); im.width = w; im.height = T * 2; const c = im.getContext('2d'); c.font = `800 ${T}px ${POLICE}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineJoin = 'round'; c.lineWidth = T * .28; c.strokeStyle = '#0b0820'; c.strokeText(texte, w / 2, T); c.fillStyle = k; c.fillText(texte, w / 2, T); bulles.set(cle, im); } const [sx, sy] = ecranDe(x, y - e * 90), v = voile; voile = 1 - Math.max(0, e - .6) / .4; poserImage(im, cle, Math.round(sx - w / 2), Math.round(sy - T)); voile = v; }
function texteClairiere() { const t = vrai; // les points de vie perdus et les spores gagnées s'envolent
  for (const m of meubles) if (m.n.startsWith('champi|')) {
    const [x, y] = pos(m.x, m.y), haut = y - 170 * grosseur(champis.get(m.projet) || adieux.get(m.projet)?.c, m.place), d = degats.get(m.projet), a = adieux.get(m.projet);
    if (d) { d.t ??= t; const e = (t - d.t) / 1600; e < 1 ? flotte('−' + d.n, x, haut, e, '#ff8fa8') : degats.delete(m.projet); }
    if (a?.t0 !== undefined) { const e = (t - a.t0) / 2200; if (e < 1) flotte(`+${a.spores} spores`, x, haut + 60, e, DORE); }
  }
}
// Les enseignes des arches ne se couvrent pas : les étiquettes se rangent autour.
const enseignesGardees = () => K < .2 ? [] : [...enseignes.values()].filter(e => e.cle.startsWith('nom|')).map(e => [...ecranDe(e.x0, e.y0 + (e.y1 - e.y0) * .15), ...ecranDe(e.x1, e.y1 - (e.y1 - e.y0) * .15)]);
const auPied = p => p.auBureau && p.but.bas && !enPanne(p.d); // devant le champignon : son étiquette passe sous ses pieds, sinon elle cacherait celui de derrière
const sommetClairiere = p => { if (p === vigile || p.but?.assis && !p.auBureau && !bouge(p)) return null; const [x, y] = pos(p.x, p.y, p.saut?.h || 0); return p.auBureau && enPanne(p.d) ? [x, y - 150] : [x, y - 190 - look(p.d).haut]; };

HABITS.jeu = {
  horloge: HABITS.geek.horloge, placeHorloge: () => ({ mur: 'YR', e: .95, x: .16, y: COULOIR + .93, z: 3.02 }), presse: () => adieux.size > 0 || degats.size > 0, // l'horloge est sur le portique de l'entrée
  ombre: ['#0a0720', 1], nuit: ['#cfdcff', 0], jour: ['#cfdcff', 0], ciel: [['#17123a', '#3f2a63', '#33448c'], ['#06050f', '#170f2c', '#151e44']], fumee: '#8d84bd', vapeur: 'rgba(255,255,255,.62)', absent: 'Au camp', claire: true,
  coiffes: ['mage', 'mage', 'mage', 'capuche', 'heaume', 'mage', 'heaume', 'capuche', 'mage'], portrait: [.4, 140, 184], portee: 400,
  tenue: (k, n, coiffe, a) => { const e = equipementDe(a.projet).porte; return { id: [a.id, teinte(a.projet), ...e].join('|'), ...habitDe(coiffe, e) }; },
  autour(w, h) { for (let i = 0; i < w * h / 9000; i++) plein(rond(hash('ex' + i) % w, hash('ey' + i) % h, .5 + i % 3 * .35), '#cfc8ff', .45 * (1 - LUM.jour * .8)); },
  calculer: calculerClairiere, amenager: amenagerClairiere, decor: decorClairiere, meubles: MOBILIER, objets: objetsClairiere, auSol: auSolClairiere, textes: texteClairiere, sommet: sommetClairiere, auPied, reserves: enseignesGardees,
  etiquettes: t => { for (const m of meubles) if (m.n.startsWith('champi|') && !tr) vieChampi(m, t); },
  debout: (l, dos, pose_, f) => l.garde ? null : imageHero(l, { dos, k: l.accent, mine: f && pose_ === 'boit' ? 'content' : 'ouverts', geste: pose_ === 'boit' ? 'boit' : 'repos', pas: pose_ === 'marche' ? f : undefined }),
  poste(b) { const s = b.mi ? -1 : 1, x = b.x + s * .62, y = b.y - s * .62; return { garde: b.qui, pose: 'garde', miroir: b.mi, t: trajet([[x, y], ...b.t.slice(1).map(q => [q.x, q.y])]) }; }, // en retrait, derrière l'agent
  // Celui qui a rendu son travail reste près du champignon K.-O. jusqu'à ton coup final.
  agents(l, taches) { const ids = new Set(recents(taches).map(q => q.id)), r = l.map(a => a.etat === 'pause' && ids.has(a.id) ? { ...a, etat: 'travail', genre: 'fini', action: 'À toi : le coup final' } : a); suivreChampis(r.filter(a => a.genre !== 'fini'), taches); return r; },
  // Ce qui doit rester à droite du tableau des quotas : l'horloge et tous ceux qui sont au fond.
  bordGauche: () => Math.min(...[...bureaux, ...meubles.filter(m => m.projet !== undefined)].map(b => pos(b.x, b.y)).filter(q => q[1] < NY * AY + 90).map(q => q[0] - 95), pos(.16, COULOIR + .93)[0]),
  lieu(x, y) { const m = meubles.find(m => m.n === 'etabli'); if (!m) return null; const [u, v] = pos(m.x, m.y); return Math.abs(x - u) > 120 || y < v - 140 || y > v + 60 ? null : ouvrirAtelier; },
};
// Light : la même clairière en plein jour, à toute heure, comme Light en mode Sérieux.
HABITS['jeu-clair'] = { ...HABITS.jeu, page: 'claire', ombre: ['#24452a', .55], jour: ['#ffffff', 0], ciel: [['#e4f5ff', '#e4f5ff', '#e4f5ff'], ['#a9d8f3', '#a9d8f3', '#a9d8f3']], fumee: '#8f938a', vapeur: 'rgba(255,255,255,.8)',
  horloge: { z: 3.03, genre: 'peint', r: 12, boitier: ['#e3c193', '#f6e3c4', '#ab8357'], ecran: '#fffaf0', chiffre: '#3f7d4c', creux: '#e6dcc6', date: '#8a5a2e' },
  autour(w, h) { for (let i = 0, n = Math.ceil(w * h / 90000); i < n; i++) { const x = hash('nx' + i) % w, y = hash('ny' + i) % h, r = 16 + hash('nr' + i) % 18; for (const [q, s, e] of [[-1.5, .3, .8], [0, 0, 1.15], [1.6, .35, .75]]) plein(rond(x + q * r, y + s * r, r * e * 1.5, r * e * .62), '#ffffff', .6); } } }; // des nuages à la place des étoiles
