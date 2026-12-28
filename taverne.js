'use strict';
// ---------- Habit Taverne : un village du Moyen Âge, peint comme une page de manuscrit ----------
// Ce thème n'a pas de pièce : son `monde` remplace le plan, les places et la vue de biais de bureau.js. Ici on voit le village de face : x va vers la droite, y descend, l'unité est toujours U.
// Tu es le roi, au château. Un agent en sort avec sa tâche, rejoint son lieu de travail, et revient à la porte quand il a quelque chose à te demander. Au repos, il est devant la taverne.
{
const N = '#2e1a10', VERM = '#c23a22', LAPIS = '#2f55a4', VERT = '#5d7f3f', BOIS = '#8a5a30', CLAIR_ = '#a8713c', PARCH = '#ecd9ae', PAILLE = '#e6bd55', FER = '#9aa4ac', PLUME = "Gabriola,'Palatino Linotype',Georgia,serif";
const au_ = (graine, n) => hash(graine + '/' + n) % 1000 / 1000;
// ---------- Outils : tout est cerné à l'encre brune ----------
const enc = (d, f, w = 2.6, k = N) => { const p = chem(d); if (f) { g.fillStyle = f; g.fill(p); } if (w) ligne(p, w, k); };
const el = (x, y, a, b, f, w = 2.4, r = 0) => enc(rond(x, y, a, b, r), f, w);
const mb = (d, w, k) => { ligne(d, w + 4.8, N); ligne(d, w, k); };
const dans = (x, y, r, s, f) => { g.save(); g.translate(x, y); if (r) g.rotate(r * Math.PI / 180); if (s !== 1) Array.isArray(s) ? g.scale(...s) : g.scale(s, s); f(); g.restore(); };
const or = (x0, y0, x1, y1) => { const d = g.createLinearGradient(x0, y0, x1, y1); [[0, '#f6dd86'], [.45, '#d9a441'], [.6, '#fbeeb0'], [1, '#b87f26']].forEach(q => d.addColorStop(...q)); return d; };
const ecrit = (t, x, y, h, k = N, max) => { g.font = `700 ${h}px ${PLUME}`; g.textAlign = 'center'; g.textBaseline = 'alphabetic'; g.fillStyle = k; g.fillText(t, x, y, max); };

// ---------- Le parchemin ----------
// Des filtres SVG font trembler le trait et vieillir la couleur. Ils passent une fois par image, au moment où elle est peinte.
let filtres = null, taches_ = null, grain_ = null;
function preparer() {
  if (filtres) return; const d = document.createElement('div'); d.style.cssText = 'position:absolute;width:0;height:0;overflow:hidden'; d.setAttribute('aria-hidden', 'true');
  const vieux = (id, freq, n, graine, m) => `<filter id="${id}" x="0" y="0" width="100%" height="100%" color-interpolation-filters="sRGB"><feTurbulence type="fractalNoise" baseFrequency="${freq}" numOctaves="${n}" seed="${graine}" stitchTiles="stitch"/><feColorMatrix values="${m}"/></filter>`;
  d.innerHTML = `<svg width="0" height="0"><filter id="tav-main" x="0" y="0" width="100%" height="100%" color-interpolation-filters="sRGB"><feTurbulence type="fractalNoise" baseFrequency=".03" numOctaves="2" seed="2" result="n"/><feDisplacementMap in="SourceGraphic" in2="n" scale="4.5" xChannelSelector="R" yChannelSelector="G"/></filter>${vieux('tav-taches', '.008 .011', 4, 4, '0 0 0 0 .45  0 0 0 0 .27  0 0 0 0 .08  0 0 0 1.5 -.6')}${vieux('tav-grain', '.55', 3, 9, '0 0 0 0 .3  0 0 0 0 .18  0 0 0 0 .06  0 0 0 1.1 -.5')}</svg>`;
  document.body.append(d); filtres = { turb: d.querySelector('#tav-main feTurbulence'), depl: d.querySelector('#tav-main feDisplacementMap'), z: 0 };
  const tuile = (id, t) => { const c = document.createElement('canvas'); c.width = c.height = t; const x = c.getContext('2d'); x.filter = `url(#${id})`; x.fillRect(0, 0, t, t); return c; }; taches_ = tuile('tav-taches', 768); grain_ = tuile('tav-grain', 384);
}
function patine(force) { g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = 'source-atop'; for (const [c, a] of [[taches_, .55], [grain_, .5]]) { g.globalAlpha = a * force; g.fillStyle = g.createPattern(c, 'repeat'); g.fillRect(0, 0, g.canvas.width, g.canvas.height); } g.restore(); }
function finir(z, cle = '') { // l'image en cours : le trait tremble, puis la couleur vieillit. Les textes, eux, restent nets
  preparer(); if (Math.abs(filtres.z - z) > .001) { filtres.z = z; filtres.turb.setAttribute('baseFrequency', (.03 / z).toFixed(4)); filtres.depl.setAttribute('scale', (4.5 * z).toFixed(2)); }
  if (/^horlogeT/.test(cle)) return; if (/^feu|^vifeclat/.test(cle)) { patine(.4); return; } const c = g.canvas, t = document.createElement('canvas'); t.width = c.width; t.height = c.height; t.getContext('2d').drawImage(c, 0, 0); g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = 'copy'; g.filter = 'url(#tav-main)'; g.drawImage(t, 0, 0); g.restore(); patine(1);
}

// ---------- Les villageois ----------
// La tunique est à la couleur du projet. Le reste (cheveux, barbe, coiffe) dépend de l'agent : on le reconnaît d'un jour à l'autre.
const COIFFES = {
  bonnet: k => enc('M-26 -18 C-30 -52 -4 -60 14 -48 C34 -44 34 -22 26 -14 Q0 -28 -26 -18Z', k), paille: () => enc('M-26 -16 C-22 -46 20 -46 26 -18 L44 -10 Q0 -20 -44 -6Z', PAILLE),
  plume: k => { enc('M-26 -16 C-24 -46 18 -52 26 -20 L46 -14 Q20 -10 -26 -16Z', k); enc('M-18 -38 Q-34 -66 -56 -60 Q-40 -46 -16 -28Z', '#fff', 2); }, tonsure: () => enc('M-15 -30 Q2 -44 20 -28 Q2 -22 -15 -30Z', '#f0cfa6', 2),
  voile: () => enc('M-30 26 C-40 -10 -34 -46 2 -46 C26 -46 32 -26 24 -16 C10 -30 -10 -26 -16 -8 C-20 8 -16 20 -12 30 Q-22 34 -30 26Z', '#f3ead6'), capuche: (k, l) => enc('M-30 28 C-42 -14 -34 -52 -8 -50 L-22 -62 C6 -60 30 -44 26 -16 C10 -30 -10 -26 -16 -8 C-20 8 -16 20 -10 28 Q-20 34 -30 28Z', l.tun), cheveux: () => {},
};
const YEUX_ = { ouverts: () => { el(1, -2, 2.2, 3, N, 0); el(14, -2, 2.2, 3, N, 0); ligne('M-4 -9 q5 -3 9 -1 M11 -10 q4 -2 7 1', 1.6, N); }, dort: () => ligne('M-3 -2 q4 4 8 0 M11 -2 q4 4 8 0', 2, N), content: () => ligne('M-3 0 q4 -6 8 0 M11 0 q4 -6 8 0', 2.2, N), croix: () => ligne('M-3 -6 l7 7 M4 -6 l-7 7 M11 -6 l7 7 M18 -6 l-7 7', 2.2, N), agace: () => { el(1, -1, 2.2, 3, N, 0); el(14, -1, 2.2, 3, N, 0); ligne('M-4 -10 l9 4 M19 -10 l-8 4', 2.2, N); }, parle: () => { el(1, -2, 2.2, 3, N, 0); el(14, -2, 2.2, 3, N, 0); ligne('M-4 -11 q5 -3 9 -1 M11 -12 q4 -2 7 1', 1.6, N); } };
function visage(l, yeux = 'ouverts') { // de trois quarts, tourné vers la droite ; 0,0 : le milieu du visage
  if (l.garde) { enc('M-14 -14 C-14 -30 20 -30 21 -10 C23 8 16 26 4 27 C-10 26 -15 8 -14 -14Z', '#f0cfa6', 2.2); YEUX_[yeux](); ligne('M9 0 q4 7 -1 8 M3 16 q5 2 9 0', 1.7, N); enc('M-30 30 C-34 0 -34 -34 -4 -44 C20 -48 32 -28 27 -8 L20 -12 C12 -20 -8 -18 -13 -6 C-16 8 -12 22 -4 30Z', '#b9c3cc'); ligne('M-28 -12 Q-4 -30 27 -14', 2.4, N); enc('M-4 -44 C-10 -66 -34 -66 -40 -48 C-28 -52 -18 -46 -12 -40Z', LAPIS, 2); return; }
  enc('M-24 -10 C-30 -40 26 -44 25 -8 C28 8 24 20 18 24 L-18 24 C-26 16 -26 4 -24 -10Z', l.cheveux); enc('M-14 -14 C-14 -30 20 -30 21 -10 C23 8 16 26 4 27 C-10 26 -15 8 -14 -14Z', l.teint, 2.2); plein('M-14 -14 C-6 -24 10 -26 21 -12 C12 -18 -4 -16 -14 -4Z', l.cheveux);
  YEUX_[yeux] ? YEUX_[yeux]() : YEUX_.ouverts(); ligne('M9 0 q4 7 -1 8', 1.7, N); plein(rond(-5, 9, 5, 3.4), VERM, .35); plein(rond(17, 9, 3.6, 3.4), VERM, .35);
  if (l.barbe) enc('M-13 8 C-10 14 0 13 7 13 C14 13 18 12 20 8 C22 30 8 44 2 42 C-8 38 -14 24 -13 8Z', l.cheveux, 2);
  yeux === 'croix' || yeux === 'parle' ? el(7, 18, 3.6, 4.4, N, 0) : ligne(yeux === 'content' ? 'M1 15 q7 7 13 0' : yeux === 'agace' ? 'M3 19 q5 -4 9 0' : 'M3 17 q5 3 9 0', 1.9, N); COIFFES[l.coiffe_]?.(l.chapeau, l);
}
Object.assign(GARDE, { tun: '#4a5f9c', manche: '#8f9aa6', chausses: '#59626b', teint: '#f0cfa6' });
const jambe = (x, l, a = 0, h = 0) => { mb(`M${x} -60 L${x + a} ${-10 - h}`, 13, l.chausses); enc(`M${x + a - 9} ${-14 - h} L${x + a + 8} ${-14 - h} Q${x + a + 20} ${-6 - h} ${x + a + 32} ${-4 - h} Q${x + a + 10} ${4 - h} ${x + a - 9} ${-h}Z`, '#5a3018', 2.2); };
function tunique(l, bas = -44) { // des épaules (-140) aux genoux
  enc(`M-22 -140 C-30 -104 -36 -74 -42 ${bas - 14} Q0 ${bas} 42 ${bas - 14} C36 -74 30 -106 22 -140 Q0 -150 -22 -140Z`, l.tun); ligne(`M-14 -94 q-6 24 -10 ${36 + bas + 44} M2 -94 q0 24 0 ${40 + bas + 44} M15 -94 q5 24 9 ${34 + bas + 44}`, 2, 'rgba(0,0,0,.22)');
  if (l.garde) { enc('M-14 -142 H14 L18 -62 H-18Z', '#e9e2cf', 2); g.save(); g.translate(0, -108); g.scale(.62, .62); enc(ECUSSON, LAPIS, 3); g.restore(); }
  enc('M-29 -100 Q0 -92 29 -100 L30 -91 Q0 -83 -31 -91Z', '#7a4a22', 2); enc(rr(-6, -97, 12, 11, 2), or(-6, -97, 6, -86), 1.6);
}
const bras = (l, x, y, a, b, u, v) => { mb(`M${x} ${y} Q${a} ${b} ${u} ${v}`, 15, l.manche); el(u, v, 7.5, 7.5, l.teint, 2); }; // de l'épaule à la main, par le coude
const corps = (l, yeux, penche = 0, bas) => { tunique(l, bas); dans(0, -170, penche, 1, () => visage(l, yeux)); };
const chope = (x, y) => { ligne(`M${x + 11} ${y - 10} q13 6 0 15`, 4, N); enc(rr(x - 12, y - 16, 24, 27, 3), CLAIR_, 2.2); ligne(`M${x - 11} ${y - 6} h22 M${x - 11} ${y + 4} h22`, 2, FER); el(x, y - 16, 13, 6, '#fff8e4', 1.8); };
const billot = (x, y, r = 30, h = 40) => { enc(`M${x - r} ${y - h} V${y} Q${x} ${y + r * .5} ${x + r} ${y} V${y - h}Z`, BOIS); el(x, y - h, r, r * .38, '#e9c98c'); ligne(rond(x, y - h, r * .55, r * .2), 1.6, CLAIR_); };
const hache = (x, y, r) => dans(x, y, r, 1, () => { mb('M-34 0 H92', 6, CLAIR_); enc('M70 -26 Q86 -20 100 -30 Q108 0 100 32 Q86 22 70 26 Q76 0 70 -26Z', '#c9d2d8'); ligne('M97 -24 Q104 0 98 26', 3, '#fff'); });
const signes = { question: () => ecrit('?', 0, 21, 66), accord: () => { ligne('M-24 0 l9 12 l17 -24', 7, '#3f7a35'); ligne('M12 -10 l18 20 M30 -10 l-18 20', 6, VERM); }, plan: () => { ligne('M-24 -14 h20 v13 h-20z M8 -14 h16 v13 h-16z M-8 12 h20', 4, N); } };
// Les gestes. f : l'image du mouvement ; r : la suite du mode (« appel|question|1 »). L'origine est entre ses pieds, il regarde vers la droite.
const GESTES = {
  marche(l, f) { const s = Math.sin(f / 6 * 6.283), c = Math.cos(f / 6 * 6.283); bras(l, 14, -128, 26, -104, 20 - s * 16, -84); jambe(-6, l, -s * 17, Math.max(0, -c) * 9); jambe(6, l, s * 17, Math.max(0, c) * 9); corps(l); bras(l, -12, -128, -24, -104, -8 + s * 18, -84); if (l.garde) { mb('M30 -4 V-222', 6, CLAIR_); enc('M22 -206 Q30 -250 38 -206Z', FER); enc('M34 -204 Q62 -206 58 -176 Q44 -184 34 -180Z', FER); bras(l, 14, -128, 30, -112, 30, -96); } },
  debout(l) { jambe(-14, l); jambe(12, l); if (l.garde) { mb('M46 0 V-222', 6, CLAIR_); enc('M38 -206 Q46 -250 54 -206Z', FER); enc('M50 -204 Q78 -206 74 -176 Q60 -184 50 -180Z', FER); bras(l, 18, -128, 34, -116, 46, -112); } corps(l); bras(l, -18, -128, -34, -104, -26, -82); if (!l.garde) bras(l, 18, -128, 34, -104, 28, -82); },
  bois(l, f) { const [px, py, r] = [[-4, -168, -128], [22, -166, -48], [40, -140, 32], [38, -141, 28]][f], q = r * Math.PI / 180, m = d => [px + Math.cos(q) * d, py + Math.sin(q) * d]; jambe(-14, l, -8); jambe(12, l, 8); bras(l, 18, -128, 30, -128, ...m(24)); corps(l, f === 2 ? 'agace' : 'ouverts', f > 1 ? 7 : -4); hache(px, py, r); bras(l, -18, -128, -8, -150, ...m(-4)); el(...m(24), 7.5, 7.5, l.teint, 2); },
  forge(l, f) { const [x, y, r] = [[-20, -192, -24], [8, -196, 10], [48, -132, 82], [44, -138, 74]][f]; jambe(-14, l, -6); jambe(12, l, 6); corps(l, f === 2 ? 'agace' : 'ouverts', f > 1 ? 8 : 0); enc('M-20 -124 Q0 -116 20 -124 L30 -52 Q0 -40 -30 -52Z', '#6d4020', 2.2); bras(l, 20, -128, 42, -108, 62, -98); dans(x, y, r, 1, () => { mb('M0 14 V-34', 6, CLAIR_); enc('M-24 -56 H26 V-30 H-24Z', FER); }); bras(l, -18, -130, x < 20 ? -36 : 6, x < 20 ? -150 : -150, x, y); },
  copie(l, f) { corps(l, 'ouverts', 6, 0); bras(l, 12, -126, 36, -104, 60 + f * 7, -110 + f * 3); ligne(`M${60 + f * 7} ${-112 + f * 3} l22 -42`, 3, N); enc(`M${70 + f * 7} ${-134 + f * 3} q8 -30 24 -36 q0 20 -16 40Z`, '#fff', 1.8); },
  peche(l, f) { billot(-4, 0, 28, 44); mb('M-6 -58 L34 -52 L38 -10', 13, l.chausses); enc('M29 -14 h17 q12 8 24 10 q-22 8 -41 4Z', '#5a3018', 2.2); dans(-4, 10, 0, 1, () => { corps(l, 'ouverts', 4, -44); }); mb(`M22 -104 L150 ${-176 + f * 2}`, 4.4, CLAIR_); ligne(`M150 ${-176 + f * 2} Q160 -90 158 ${-26 + f * 4}`, 1.6, N); el(158, -22 + f * 4, 5, 7, VERM, 1.8); bras(l, 14, -118, 24, -98, 36, -112); bras(l, -16, -118, 0, -88, 26, -104); },
  crieur(l, f) { dans(0, -20, 0, 1, () => { jambe(-14, l); jambe(12, l); corps(l, f ? 'parle' : 'ouverts'); enc('M24 -132 Q48 -142 74 -132 V-78 Q48 -90 24 -78Z', '#fbf1d6'); for (let i = 0; i < 4; i++) ligne(`M33 ${-122 + i * 10} q16 -5 32 0`, 2, i ? '#8a6a4a' : VERM); bras(l, -18, -128, -20, -92, 24, -94); bras(l, 18, -128, 60, -72, 74, -96); }); if (f) ligne('M36 -196 l18 -8 M38 -184 l20 0 M34 -208 l12 -14', 3, N); },
  pause(l, f) { billot(0, 0, 32, 46); mb('M-8 -58 L26 -54 L28 -10', 13, l.chausses); mb('M6 -56 L42 -52 L46 -8', 13, l.chausses); for (const x of [20, 38]) enc(`M${x} -12 h16 q12 8 22 10 q-20 8 -38 4Z`, '#5a3018', 2.2); dans(0, 8, 0, 1, () => { corps(l, f ? 'content' : 'ouverts', f ? -8 : 0); if (f) chope(28, -152); else chope(44, -98); bras(l, 16, -126, 40, -110, f ? 22 : 36, f ? -146 : -96); bras(l, -16, -126, -34, -100, -8, -84); }); },
  luth(l, f) { billot(0, 0, 32, 46); mb('M-8 -58 L26 -54 L28 -10', 13, l.chausses); mb('M6 -56 L42 -52 L46 -8', 13, l.chausses); for (const x of [20, 38]) enc(`M${x} -12 h16 q12 8 22 10 q-20 8 -38 4Z`, '#5a3018', 2.2); dans(0, 8, 0, 1, () => { corps(l, 'content', f ? 5 : -5); dans(2, -94, -24, 1, () => { mb('M20 0 H78', 7, BOIS); enc('M-34 0 C-34 -24 6 -24 28 -4 V4 C6 24 -34 24 -34 0Z', CLAIR_); el(-8, 0, 7, 7, '#5a3018', 2); ligne('M-26 -3 H76 M-26 3 H76', 1.2, '#fff3d0'); }); bras(l, 18, -126, 50, -108, 58, -122); bras(l, -18, -126, -34, -96, -10 + f * 5, -88); }); },
  dort() {}, // voir `dormeur` : il est couché
  appel(l, f, signal, n) { // il tend sa bannière ; n : 0 il attend, 1 il s'impatiente, 2 il s'est endormi dessus
    const a = n === '2' ? -5 : [-3, 3][f % 2] * (n === '1' ? 2 : 1); dans(44, 0, a, 1, () => { mb('M0 0 V-262', 5, CLAIR_); enc('M2 -262 H92 L76 -228 L92 -194 H2Z', '#ffd23c', 3); dans(40, -228, 0, .86, () => (signes[signal] || signes.question)()); });
    if (n === '2') { dans(4, 26, 5, 1, () => { mb('M-8 -40 L-20 -26 L-26 -26 M14 -40 L30 -28', 13, l.chausses); corps(l, 'dort', 12); bras(l, 16, -126, 36, -110, 36, -104); }); return; }
    jambe(-14, l, 0, n === '1' && f % 2 ? 5 : 0); jambe(12, l); corps(l, n === '1' ? 'agace' : 'ouverts'); bras(l, 18, -128, 38, -118, 44 + a * -1.6, -126); bras(l, -18, -128, -36, -108, -28, -84);
  },
  vise(l) { jambe(-14, l, -8); jambe(12, l, 8); corps(l, 'agace', -6); bras(l, 18, -128, 40, -110, 58, -122); bras(l, -18, -130, -44, -150, -34, -184); },
  lance(l) { jambe(-14, l, -8); jambe(12, l, 12); corps(l, 'content', 8); bras(l, 18, -128, 30, -96, 14, -86); bras(l, -16, -130, 30, -160, 58, -150); },
  touche(l) { jambe(-14, l, -4); jambe(12, l, -8); corps(l, 'croix', -10); bras(l, 18, -128, 44, -140, 36, -168); bras(l, -18, -128, -44, -140, -36, -168); },
};
const villageois = (l, geste, f = 0, ...r) => image(`${geste === 'appel' ? 'vif' : ''}vil|${l.id}|${geste}|${f}|${r}`, 420, 320, 170, 290, () => { ombre(6, 0, 44, 9, .25); GESTES[geste](l, f, ...r); });
const dormeur = l => image(`vil|${l.id}|dort`, 300, 200, 150, 160, () => { // dans le foin
  g.scale(.92, .92); dans(0, -42, 0, 1, () => { enc('M-110 42 C-114 -30 -66 -66 -10 -64 C50 -64 98 -26 100 42 Q-6 54 -110 42Z', PAILLE); for (let i = 0; i < 18; i++) ligne(`M${-94 + i * 11} ${36 - i % 4 * 14} l${i % 2 ? 8 : -6} -16`, 2, '#a87f2a'); mb('M20 14 L70 10 L112 34', 14, l.chausses); enc('M104 26 l16 2 q8 -14 12 -22 q8 20 -2 38 l-28 -2Z', '#5a3018', 2); dans(-6 + 41, 18 - 18, 66, .86, () => { g.translate(0, 44); tunique(l); }); dans(-66, -36, -22, 1, () => visage(l, 'dort')); mb('M-44 4 Q-10 20 14 -2', 14, l.manche); chope(24, -8); });
});
// En panne : sa charrette a perdu une roue. Arrêté : la même, sans le choc.
const charrette = (l, signal, f) => image(`vifvil|${l.id}|panne|${signal}|${f}`, 470, 320, 150, 280, () => dans(20, -52, 0, .94, () => {
  enc('M118 -56 L124 -190 h6 L128 -58Z', BOIS, 2); dans(128, -190, f ? 2 : -2, 1, () => { enc('M0 0 L88 8 L68 34 L84 60 L0 52Z', '#d42f22'); signal === 'coupe' ? ligne('M30 20 a15 15 0 1 0 20 0 M40 12 v18', 6, '#fff3dc') : ligne('M28 18 l24 22 M52 18 l-26 22', 7, '#fff3dc'); });
  dans(70, 0, 0, 1, () => { enc('M-70 -20 L90 -58 L104 -8 L-58 26Z', CLAIR_); ligne('M-64 -4 L98 -42 M-30 -30 L-18 16 M20 -42 L32 6 M66 -52 L78 -4', 2, N); mb('M100 -34 L176 -10', 6, BOIS); const roue = (a, b) => { ligne(rond(0, 0, a, b), 11, N); ligne(rond(0, 0, a, b), 6, BOIS); }; dans(-30, 30, 0, 1, () => { roue(32, 32); for (let i = 0; i < 6; i++) ligne(`M0 0 L${Math.cos(i * 1.047) * 29} ${Math.sin(i * 1.047) * 29}`, 4, N); }); dans(150, 48, 10, 1, () => { roue(34, 11); ligne('M-32 0 H10 M0 -11 V11', 3, N); }); for (const [x, y] of [[-70, 60], [-92, 58], [-112, 62]]) el(x, y, 10, 9, '#d9742e', 2); });
  dans(66, 48, -90, .95, () => { jambe(-10, l, 0); jambe(12, l, 0); }); dans(-26, 42, -84, .95, () => { g.translate(0, 100); tunique(l); }); dans(-70, 24, -64, 1, () => visage(l, signal === 'coupe' ? 'dort' : 'croix')); mb('M-40 32 Q-24 56 6 52', 15, l.manche); el(8, 52, 7.5, 7.5, l.teint, 2);
  if (signal !== 'coupe') for (let i = 0; i < 3; i++) enc(`M${-100 + i * 28} ${-22 - (i + f) % 2 * 13} l3 7 l7 3 l-7 3 l-3 7 l-3 -7 l-7 -3 l7 -3Z`, '#e8452e', 1.4);
}));

// ---------- Les lieux de travail ----------
// Un par métier. L'avancement de la tâche s'y voit : une bûche, un fer, un livre ou un poisson par étape finie.
const METIERS = { code: 'bois', terminal: 'forge', outil: 'forge', lit: 'copie', web: 'peche', equipe: 'crieur' }; // les autres (il réfléchit, il parle) ne changent pas son métier
const feuillage = (x, y, a, b, k, graine, n = 22) => { enc(`M${x} ${y - b} C${x + a * .6} ${y - b} ${x + a * .85} ${y - b * .6} ${x + a * .75} ${y - b * .2} C${x + a * 1.15} ${y} ${x + a} ${y + b * .7} ${x + a * .55} ${y + b * .75} C${x + a * .35} ${y + b * 1.05} ${x - a * .35} ${y + b * 1.05} ${x - a * .55} ${y + b * .77} C${x - a * 1.05} ${y + b * .7} ${x - a * 1.1} ${y} ${x - a * .72} ${y - b * .2} C${x - a * .88} ${y - b * .62} ${x - a * .55} ${y - b} ${x} ${y - b}Z`, k); for (let i = 0; i < n; i++) { const w = i * 2.4, d = Math.sqrt(i / n) * .8, u = x + Math.cos(w) * d * a, v = y + Math.sin(w) * d * b; enc(`M${u - 7} ${v} q7 -8 14 0 q-7 7 -14 0Z`, i % 3 ? melange(k, '#d8dc8a', .35) : melange(k, '#17301a', .4), .9); } };
const arbre = (x, y, s, k = '#5f8a45', graine = '') => dans(x, y, 0, s, () => { enc('M-9 0 C-5 -30 -8 -50 -6 -80 H8 C8 -50 8 -30 13 0Z', BOIS); feuillage(0, -130, 62, 56, k, graine); });
const buche = (x, y, faite) => { if (!faite) { g.save(); g.setLineDash([5, 5]); g.globalAlpha = .6; ligne(rond(x, y - 17, 13, 16), 2, N); g.restore(); return; } enc(`M${x} ${y - 34} l24 -11 q18 14 0 34 l-24 11Z`, BOIS, 2.2); el(x, y - 17, 13, 17, '#e9c98c'); ligne(rond(x, y - 17, 6, 9), 1.8, CLAIR_); };
const LIEUX = {
  bois(fait, total) { // l'arbre s'entame à mesure que la tâche avance
    const e = 14 + (total ? fait / total : .4) * 20; enc(`M112 6 C116 -34 114 -84 112 -194 H152 C152 -154 154 -104 152 -82 L${152 - 8} -66 L154 -52 C156 -26 158 -6 166 6Z`, '#9a6636'); enc(`M112 -108 L${112 + e} -92 L112 -78 Q115 -92 112 -108Z`, '#f1d9a4', 2); feuillage(132, -232, 66, 50, '#5f8a45', 'b'); ligne('M124 -40 q3 20 -2 36 M142 -50 q-2 26 4 44', 1.6, '#5a3820');
    const n = Math.min(6, total || 3); for (const r of [0, 1, 2]) for (let i = 0; i < 6; i++) { const k = [0, 1, 2, 3, 4, 5].findIndex(j => (j < 3 ? 0 : j < 5 ? 1 : 2) === r && (j < 3 ? j : j < 5 ? j - 3 : 0) === i); if (k >= 0 && k < n) buche(192 + i * 34 + r * 17, 6 - r * 29, k < (total ? Math.round(fait / total * n) : 1)); }
  },
  forge(fait, total) {
    enc('M154 4 V-170 Q196 -236 246 -170 V4Z', '#b9a98c'); for (let i = 0; i < 6; i++) ligne(`M156 ${-140 + i * 26} h88 M${184 + i % 2 * 24} ${-140 + i * 26} v26`, 1.8, '#8a7a5e'); enc('M172 4 V-80 Q200 -126 230 -80 V4Z', '#3a1a10'); enc('M184 -200 V-250 H218 V-200Z', '#a3937a');
    enc('M44 -72 H138 Q126 -52 106 -50 V-26 L118 -4 H68 L80 -26 V-50 Q56 -52 44 -72Z', '#8b949c'); ligne('M50 -69 H132', 3, '#dfe6ea'); enc('M62 -80 L128 -88 L134 -80 L66 -72Z', '#ff9a3c', 2);
    enc('M256 4 V-60 H262 V4Z M322 4 V-60 H328 V4Z M250 -64 H334 V-56 H250Z', BOIS, 2); const n = Math.min(4, total || 3); for (let i = 0; i < n; i++) { const x = 264 + i * 20, ok = i < (total ? Math.round(fait / total * n) : 1); g.save(); if (!ok) { g.setLineDash([4, 5]); g.globalAlpha = .6; } enc(`M${x - 3} -56 v26 l-4 4 h14 l-4 -4 v-26Z M${x - 3} -26 V14 L${x} 22 L${x + 3} 14 V-26Z`, ok ? '#c9d2d8' : null, 1.8); g.restore(); }
  },
  copie(fait, total) {
    enc('M-74 6 V-176 L92 -262 L258 -176 V6Z', '#e2d2ae'); enc('M-92 -168 L92 -276 L276 -168 L262 -154 L92 -252 L-78 -154Z', VERM); enc('M-50 6 V-108 Q-46 -190 92 -194 Q230 -190 234 -108 V6Z', '#33265a'); for (let i = 0; i < 9; i++) plein(`M${-26 + i * 27} ${-150 - i % 3 * 12} l2 4 l4 2 l-4 2 l-2 4 l-2 -4 l-4 -2 l4 -2Z`, '#e8c45c');
    enc('M52 4 L58 -56 H74 L82 4Z', BOIS); enc('M28 -58 L98 -96 L110 -80 L40 -42Z', BOIS); enc('M30 -64 Q50 -86 66 -84 Q76 -102 102 -100 L108 -86 Q84 -88 70 -72 Q52 -72 38 -50Z', '#fbf1d6', 2.2); ligne('M44 -70 l14 -8 M48 -64 l12 -7 M76 -86 l18 -8 M78 -80 l18 -7', 1.8, VERM);
    enc('M136 4 V-96 H222 V4Z', '#6d431f'); for (const y of [-52, -6]) enc(`M140 ${y} H218 V${y + 6} H140Z`, BOIS, 2); const n = Math.min(8, total || 4), ok = total ? Math.round(fait / total * n) : 2; for (let i = 0; i < n; i++) { const x = 145 + i % 4 * 18, y = i < 4 ? -6 : -52, h = 28 + i * 7 % 9; if (i < ok) enc(`M${x} ${y} v${-h} h13 v${h}Z`, [VERM, VERT, '#d9a441', '#4a68b0'][i * 3 % 4], 1.8); }
  },
  peche(fait, total) {
    enc('M76 2 C74 -30 140 -40 214 -34 C290 -32 322 -14 312 6 C300 26 120 28 76 2Z', '#4f8fb0'); for (const [x, y, l] of [[120, -12, 30], [190, -20, 34], [240, 2, 38], [160, 8, 26]]) ligne(`M${x} ${y} q${l / 4} -6 ${l / 2} 0 t${l / 2} 0`, 2.2, '#d5e9f0'); for (const [x, h] of [[296, 70], [306, 92], [318, 62], [288, 50]]) { ligne(`M${x} -6 q-2 ${-h / 2} 3 ${-h}`, 3, '#33502a'); enc(rond(x + 3, -h - 12, 4.5, 13), '#7a4a22', 1.8); }
    enc('M-86 2 L-80 -34 H-36 L-30 2Z', '#c99a55'); ligne('M-82 -22 H-34 M-84 -10 H-32', 2, N); const n = Math.min(4, total || 3), ok = total ? Math.round(fait / total * n) : 1; for (let i = 0; i < ok; i++) dans(-74 + i * 12, -34, -70 + i * 12, 1, () => { enc('M0 0 Q14 -12 28 0 L38 -8 V8 L28 0 Q14 12 0 0Z', '#a9c3cf', 1.8); });
  },
  crieur(fait, total) { enc('M-44 4 V-22 H44 V4Z', CLAIR_); ligne('M-44 -10 H44 M-16 -22 V-10 M14 -10 V4', 2, N); enc('M150 4 V-160 H160 V4Z M262 4 V-160 H272 V4Z', BOIS); enc('M128 -164 L211 -204 L294 -164 V-154 H128Z', VERM); enc('M142 -150 H280 V-62 H142Z', '#b98a55'); const n = Math.min(6, total || 4), ok = total ? Math.round(fait / total * n) : 1; for (let i = 0; i < n; i++) { const x = 152 + i % 3 * 43, y = -144 + Math.floor(i / 3) * 40; g.save(); if (i >= ok) g.globalAlpha = .45; enc(`M${x} ${y} h34 v32 h-34Z`, '#fbf1d6', 1.8); ligne(`M${x + 6} ${y + 9} h22 M${x + 6} ${y + 16} h18`, 2, '#8a6a4a'); if (i < ok) el(x + 27, y + 26, 5, 5, VERM, 1.2); g.restore(); } }, // les ordres affichés
  libre() { billot(60, 2, 34, 42); hache(24, -112, 58); },
};
const lieu = (m, a) => { const n = a?.total || 0, f = n ? Math.min(a.fait, n) : 0; return image(`lieu|${m}|${f}/${n}`, 470, 310, 110, 285, () => LIEUX[m](f, n)); };
const etincelles = (m, f) => image(`vifeclat|${m}|${f}`, 130, 110, 65, 60, () => { if (m === 'forge') for (let i = 0; i < 9; i++) { const a = -.2 - i * .34, r = 16 + f * 12; ligne(`M${Math.cos(a) * r} ${Math.sin(a) * r} L${Math.cos(a) * (r + 12 - i % 3 * 3)} ${Math.sin(a) * (r + 12 - i % 3 * 3)}`, 3, i % 2 ? '#ffd36a' : '#fff3c4'); } else for (let i = 0; i < 4; i++) { const a = -2.6 + i * .5, r = 18 + f * 14; dans(Math.cos(a) * r, Math.sin(a) * r + f * 6, i * 50 + f * 40, 1, () => enc('M-7 -3 L6 -4 L8 3 L-6 4Z', '#f1d9a4', 1.6)); } });
const foyer = (n, f) => image(`feu|tav|${n}|${f}`, 170, 190, 85, 160, () => { const s = [.5, .85, 1.25, 1.6][n], h = [0, 9, 3, 12][f], q = f % 2 ? 7 : -5; g.scale(s, s); if (n) { mb('M-30 4 L26 -8', 9, BOIS); mb('M30 4 L-24 -8', 9, BOIS); } enc(`M-26 0 C-34 -34 -14 -42 ${-12 + q} ${-70 - h} C4 -58 2 -46 8 -52 C22 -38 34 -22 26 0 Q0 10 -26 0Z`, '#e8622a', 2.2); enc(`M-13 0 C-16 -20 -6 -26 ${q * .5} ${-42 - h * .5} C10 -30 16 -14 13 0 Q0 5 -13 0Z`, '#ffd36a', 0); });
// Le métier d'un agent suit ce qu'il fait, sans sautiller : un nouveau genre d'action doit durer, et un métier tient au moins huit secondes.
const metiers = new Map();
function metier(d, t) {
  const v = METIERS[d.genre]; let s = metiers.get(d.id); if (!s) metiers.set(d.id, s = { m: v || 'bois', avant: null, t: -1e9, v, tv: t }); if (metiers.size > 200) metiers.delete(metiers.keys().next().value);
  if (v !== s.v) { s.v = v; s.tv = t; } if (v && v !== s.m && t - s.tv >= 1500 && t - s.t >= 8000) { s.avant = s.m; s.m = v; s.t = t; } return s;
}
const image_t = (t, ms, n, dec = 0) => CALME ? 0 : Math.floor((t + dec) / ms) % n;
const RYTHMES = { bois: [0, 0, 0, 1, 2, 3, 3], forge: [0, 0, 1, 2, 3], copie: [0, 1, 0, 1, 1, 0], peche: [0, 0, 0, 1, 1, 1], crieur: [1, 0, 1, 1, 0, 0, 0] };
function poste(b, t, sous_) { // son lieu de travail, et lui s'il y est
  const [x, y] = pos(b.x, b.y), p = b.qui && persos.get(b.qui), ici = p?.auBureau ? p : null, d = p?.d;
  return { b: [b.x, b.x, b.y, b.y], f() {
    const s = d && d.etat !== 'pause' ? metier(d, t) : null, a = s?.avant && !CALME ? Math.min(1, (t - s.t) / 600) : 1, panne = ici && enPanne(d), parti = spectres.find(q => q.auBureau && q.but === b);
    sous_(b.voile ?? 1, () => { if (panne) return; if (a < 1) sous_(1 - a, () => pose(lieu(s.avant, d.avancement), x, y)); sous_(a, () => pose(lieu(s ? s.m : 'libre', d?.avancement), x, y)); if (s?.m === 'forge' && a === 1) pose(foyer(ici && !panne ? 1 : 0, image_t(t, 130, 4)), x + 200, y - 2); });
    if (parti) sous_(1 - parti.t / FONDU, () => pose(villageois(look(parti.d), 'debout'), x, y)); if (!ici) return;
    sous_(presence(ici), () => {
      const l = look(d), u = x + secousse(ici.id), dec = hash(ici.id) % 5000, jet = panne ? '' : gesteDe(ici.id), lent = /pense|lit|parle/.test(d.genre);
      if (panne) pose(charrette(l, d.signal, image_t(t, 500, 2)), u, y); else if (jet) pose(villageois(l, jet), u, y); else if (d.etat === 'attend') pose(villageois(l, 'appel', image_t(t, patience(d, heure()) ? 300 : 700, 2), d.signal || 'question', String(patience(d, heure()))), u, y);
      else if (d.genre === 'cafe') pose(villageois(l, 'pause', (t + dec) % 6000 > 4500 && !CALME ? 1 : 0), u, y); // il attend son équipe, assis, une chope à la main
      else { const r = RYTHMES[s.m], i = image_t(t, lent ? 420 : 170, r.length, dec), f = r[i]; pose(villageois(l, s.m, f), u, y); if (!CALME && f >= 2 && /bois|forge/.test(s.m)) pose(etincelles(s.m, f - 2), x + (s.m === 'bois' ? 112 : 96), y - (s.m === 'bois' ? 94 : 82)); }
      for (const [n, q] of feuDe(ici, t)) sous_(q, () => pose(foyer(n, image_t(t, 120, 4, dec)), x - 62, y + 12)); // il charge le PC : un feu prend à côté de lui
    });
  } };
}
function perso(p, t) { // celui qui marche, qui t'attend au château ou qui se repose
  const l = look(p.d), [x0, y] = pos(p.x, p.y), x = x0 + secousse(p.id), c = p.but, dec = hash(p.id) % 5000, jet = gesteDe(p.id);
  if (bouge(p) || !c) { const porte = Math.abs(p.x - PORTE_.x) < .06 ? Math.max(0, Math.min(1, (p.y - PORTE_.y) / .3)) : 1; pose(villageois(l, 'marche', Math.floor((p.pas || 0) / .22) % 6), x, y, !p.miroir, 0, porte); return; } // il passe la porte du château
  if (jet) { pose(villageois(l, jet), x, y, !!c.versGauche); return; }
  if (c.audience) { const n = patience(p.d, heure()); pose(villageois(l, 'appel', image_t(t, n ? 300 : 700, 2, dec), p.d.signal || 'question', String(n)), x, y); return; }
  if (c.garde || p.d.gardien) { pose(villageois(l, 'debout'), x, y); return; }
  if (p.dort) { pose(dormeur(l), x, y); return; }
  hash(p.id) % 3 ? pose(villageois(l, 'pause', (t + dec) % 5000 < 1300 && !CALME ? 1 : 0), x, y, !!c.versGauche) : pose(villageois(l, 'luth', image_t(t, 450, 2, dec)), x, y, !!c.versGauche);
}
const sommet = p => { const [x, y] = pos(p.x, p.y), la = !bouge(p) && p.but; if (p.auBureau && enPanne(p.d)) return [x - 30, y - 176]; return [x + (la && p.dort ? -60 : 0), y - (la && p.dort ? 150 : la && (p.but.audience || p.auBureau && p.d.etat === 'attend') ? 272 : p.auBureau && metiers.get(p.id)?.m === 'crieur' ? 254 : 232)]; };

// ---------- Le plan ----------
// En haut, la taverne et le château. Dessous, une bande de terre par rangée, où chaque projet a son domaine, marqué par un écu. Une route descend à droite et passe devant chaque rangée.
const LOT = 3.15, SIGNE = 1.05, RANG = 2.95, HAUT = 3.62, REPOS = 1.72; let PORTE_ = { x: 0, y: 0 }, domaines = [], places_ = [], largeur = '';
function ranger_(equipes, L) { // les lots, rangée par rangée
  const r = []; let x = 0, n = -1; for (const [nom, k] of equipes) { let d = null; for (let i = 0; i < k; i++) { const w = LOT + (d ? 0 : SIGNE); if (n < 0 || x + w > L + .01) { n++; x = 0; d = null; } if (!d) { r.push(d = { nom, r: n, x, n: 0 }); x += SIGNE; } d.n++; x += LOT; } } return { l: r, rangs: n + 1 };
}
function calculer(equipes, afk) { // la largeur qui montre le village le plus grand possible, selon la forme de la fenêtre
  const l_ = scene.clientWidth - 320 - (innerWidth < 900 ? 0 : 100), vue = Math.round(Math.max(1, Math.min(1.8, l_ / Math.max(1, scene.clientHeight))) * 5) / 5; // entre le panneau ouvert et fermé, pour ne pas bouger quand on le ferme
  const cle = equipes.map(e => e[0]).sort().join('|'); let mieux = null;
  for (let L = LOT + SIGNE; L < 40; L += .35) { const NX_ = Math.max(9.2, L + 1.5), { l, rangs } = ranger_(equipes, NX_ - 1.5), a = Math.max(1, Math.floor((NX_ - 6.55) / REPOS) + 1), b = Math.max(1, Math.floor((NX_ - 2.6) / REPOS) + 1), e = Math.max(0, Math.ceil((afk - a) / b)), NY_ = HAUT + .62 + e * 2.3 + rangs * RANG, note = Math.max((NX_ + 1.5) / vue, NY_ + 1.5); if (!mieux || note < mieux.note - .01) mieux = { type: 'village', cle, vue, NX: NX_, NY: NY_, note, l, rangs, a, b, e, places: a + e * b }; }
  return mieux;
}
function amenager_(f) {
  forme_ = f; NX = f.NX; NY = f.NY; bureaux = []; coins = []; meubles = []; places_ = []; domaines = f.l; COULOIR = -9; AFK = { x: 0, y: 0 };
  const px = NX - 2.7, seuil = HAUT + .34, X = NX - .62, bandes = [HAUT + .34]; for (let i = 0; i < f.e; i++) bandes.push(HAUT + .62 + (i + 1) * 2.3 - .3); for (let i = 0; i < f.rangs; i++) bandes.push(HAUT + .62 + f.e * 2.3 + (i + 1) * RANG - .3); f.bandes = bandes;
  PORTE_ = { x: px, y: HAUT - .42 }; const carrefour = [px, seuil], route_ = i => i ? [...Array.from({ length: i + 1 }, (_, j) => [X, bandes[i - j]]), carrefour] : [carrefour]; ENTREE = trajet([[px, PORTE_.y], carrefour]);
  for (const d of f.l) for (let i = 0; i < d.n; i++) { const r = 1 + f.e + d.r, x = .35 + d.x + SIGNE + i * LOT + .5, y = bandes[r] - .24; bureaux.push({ equipe: d.nom, x, y, r, n: bureaux.length, qui: null, t: trajet([[x, y], [x, bandes[r]], ...route_(r)]) }); }
  const repos = (x, r, i) => coins.push({ x, y: bandes[r] - .24, qui: null, assis: true, versGauche: i % 2 > 0, t: trajet([[x, bandes[r] - .24], [x, bandes[r]], ...route_(r)]) }); for (let i = 0; i < f.a; i++) repos(1.05 + i * REPOS, 0, i); for (let r = 0; r < f.e; r++) for (let i = 0; i < f.b; i++) repos(1.1 + i * REPOS, r + 1, i);
  for (const x of [px - 1.5, px + 1.26]) places_.push({ audience: true, x, y: seuil - .14, qui: null, t: trajet([[x, seuil - .14], [x, seuil], carrefour]) });
}
function appel(a) { // une place à la porte du château, s'il a quelque chose à te demander. S'il n'y en a plus, il lève sa bannière là où il travaille
  for (const c of places_) if (c.qui && !(persos.get(c.qui)?.d.etat === 'attend' && !enPanne(persos.get(c.qui).d) && !persos.get(c.qui).part)) c.qui = null;
  if (a.etat !== 'attend' || enPanne(a)) return null; const c = places_.find(c => c.qui === a.id) || places_.find(c => !c.qui); if (c) c.qui = a.id; return c || null;
}

// ---------- Le décor ----------
const bande = (y, k, graine) => { const l = NX * U; let d = `M-20 ${y}`; for (let x = -20, i = 0; x < l + 20; x += 240, i++) d += ` q120 ${(au_(graine, i) - .5) * 46} 240 0`; enc(d + ` V${NY * U + 40} H-20Z`, k, 2.4); };
const touffe = (x, y) => ligne(`M${x - 8} ${y} q-2 -10 -7 -13 M${x - 3} ${y} q0 -12 -1 -17 M${x + 3} ${y} q1 -10 7 -14`, 2, '#33502a'), fleur = (x, y, k) => { ligne(`M${x} ${y} v-16`, 2, '#33502a'); for (let i = 0; i < 5; i++) el(x + Math.cos(i * 1.257) * 5, y - 20 + Math.sin(i * 1.257) * 5, 4, 4, k, 1); plein(rond(x, y - 20, 3), '#d9a441'); };
function chateau(x, y) { dans(x, y, 0, 1, () => {
  const pierre = '#e8dec9', vitre = LUM.jour < .5 ? '#ffc65a' : N; enc('M-130 0 V-200 H-70 V-230 H70 V-200 H130 V0Z', '#d9cdb8'); for (let j = 0; j < 4; j++) for (let i = 0; i < 8; i++) plein(`M${-118 + i * 31 + j % 2 * 14} ${-172 + j * 40} h20 v14 h-20Z`, '#c4b498');
  for (const [a, h, w, k] of [[-152, 230, 62, VERM], [-34, 304, 68, LAPIS], [90, 230, 62, VERM]]) { enc(`M${a} 0 V${-h} H${a + w} V0Z`, pierre); const c = (w - 24) / 2 - 2; enc(`M${a - 9} ${-h} v-24 h14 v10 h${c} v-10 h14 v10 h${c} v-10 h14 V${-h}Z`, pierre); enc(`M${a - 4} ${-h - 22} L${a + w / 2} ${-h - 96} L${a + w + 4} ${-h - 22}Z`, k); ligne(`M${a + w / 2} ${-h - 96} v-26`, 3, N); enc(`M${a + w / 2} ${-h - 122} q18 -8 34 2 q-14 8 -34 14Z`, '#e3b04a', 2); enc(`M${a + w / 2 - 8} ${-h + 56} v-22 q8 -14 16 0 v22Z`, vitre); }
  enc('M-24 -142 V-178 Q0 -204 24 -178 V-142Z', LUM.jour < .5 ? '#7a4a1e' : '#2a1c3c'); dans(-2, -154, 0, [-.62, .62], () => { visage({ cheveux: '#8a4b22', teint: '#f0cfa6', barbe: true }); enc('M-26 -24 L-30 -56 L-14 -40 L0 -62 L12 -40 L28 -56 L25 -24 Q0 -34 -26 -24Z', or(-30, -60, 28, -24)); }); enc('M-32 -144 H32 V-132 H-32Z', pierre);
  enc('M-44 0 V-74 Q0 -130 44 -74 V0Z', '#3a2012'); enc('M-44 0 V-74 Q-40 -96 -24 -102 V0Z M44 0 V-74 Q40 -96 24 -102 V0Z', '#6d431f'); ligne('M-34 -60 V-2 M34 -60 V-2 M-44 -28 H-24 M44 -28 H24', 2.4, N); // la porte est ouverte
}); }
function taverne(x, y) { dans(x, y, 0, 1, () => {
  const lum = LUM.jour < .5 ? '#ffc65a' : '#6f8fb4'; enc('M0 0 V-150 H270 V0Z', '#ead9b4'); for (const d of ['M0 -150 V0 M270 -150 V0 M92 -150 V0 M178 -150 V0', 'M0 -76 H92 M178 -76 H270 M0 -4 L92 -74 M270 -4 L178 -74']) { ligne(d, 12, N); ligne(d, 7.5, BOIS); }
  enc('M-26 -140 L30 -252 H240 L296 -140 Q135 -128 -26 -140Z', '#c79a48'); for (let i = 0; i < 26; i++) ligne(`M${-10 + i * 11.6} ${-146 - i % 3 * 26} l${i % 2 ? 4 : -4} 16`, 2, '#96702c'); enc('M24 -246 H246 V-258 Q135 -268 24 -258Z', '#a87f3a'); enc('M196 -250 V-300 H224 V-250Z', '#b9a98c');
  enc('M106 0 V-88 Q135 -124 164 -88 V0Z', '#6d431f'); ligne('M124 -100 V-2 M146 -100 V-2', 2, N); el(156, -46, 4, 4, '#e3b04a', 1.6); for (const a of [22, 200]) { enc(rr(a, -132, 48, 42, 3), lum); ligne(`M${a + 24} -132 V-90 M${a} -111 H${a + 48}`, 2.6, N); }
  ligne('M270 -176 H336', 6, N); ligne('M284 -174 V-158 M326 -174 V-158', 2.4, N); enc(rr(272, -158, 66, 56, 5), VERM); dans(303, -124, 0, 1.2, () => chope(0, 0)); baril_(-22, 6); baril_(238, 8);
}); }
const baril_ = (x, y) => { enc(`M${x - 22} ${y - 52} Q${x - 32} ${y - 26} ${x - 22} ${y} Q${x} ${y + 9} ${x + 22} ${y} Q${x + 32} ${y - 26} ${x + 22} ${y - 52}Z`, CLAIR_); el(x, y - 52, 22, 8, '#c99a5f'); ligne(`M${x - 28} ${y - 36} Q${x} ${y - 26} ${x + 28} ${y - 36} M${x - 27} ${y - 13} Q${x} ${y - 3} ${x + 27} ${y - 13}`, 3.4, '#5a5a60'); };
let noms_ = []; // les noms s'écrivent après le tremblement du trait
function ecu(x, y, k, nom) { dans(x, y, 0, 1, () => { // la bannière d'un projet, plantée devant son domaine
  mb('M0 6 V-196', 6, BOIS); g.font = `700 25px ${PLUME}`; const mots = nom.split(/[\s_-]+/), l = []; for (const m of mots) { const a = l.at(-1); a && g.measureText(a + ' ' + m).width < 96 ? l[l.length - 1] = a + ' ' + m : l.push(m); } l.splice(3);
  enc('M-56 -192 H56 V-108 C56 -72 24 -56 0 -46 C-24 -56 -56 -72 -56 -108Z', melange(k, '#7a3a1a', .18), 3.4); enc('M-56 -192 H56 V-178 H-56Z', or(-56, -192, 56, -178), 2.2); const H = l.length * 24 + 12, Y = -126; enc(`M-66 ${Y - H / 2 + 4} Q0 ${Y - H / 2 - 7} 66 ${Y - H / 2 + 4} V${Y + H / 2 + 4} Q0 ${Y + H / 2 - 7} -66 ${Y + H / 2 + 4}Z`, '#f6e8c4', 2.4); l.forEach((m, i) => { g.font = `700 25px ${PLUME}`; const h = Math.min(31, 108 / Math.max(1, g.measureText(m).width) * 25); noms_.push(() => dans(x, y, 0, 1, () => ecrit(m, 0, -118 + (i - (l.length - 1) / 2) * 24, h))); });
}); }
const rinceau = (l, graine) => { let d = 'M0 0'; const n = Math.max(1, Math.round(l / 76)), p = l / n; for (let i = 0; i < n; i++) d += ` q${p / 2} ${(i % 2 ? 1 : -1) * 34} ${p} 0`; ligne(d, 3.4, '#4a6a34'); for (let i = 0; i < n; i++) { const h = i % 2 ? 1 : -1; dans(i * p + p / 2, h * 17, 0, 1, () => { ligne(`M0 0 q12 ${h * -10} 6 ${h * -26} q-10 ${h * -8} -14 ${h * 2}`, 2.4, '#4a6a34'); el(-6, h * -26, 7, 7, '#dcae4c', 1.4); enc(`M10 ${h * 2} q18 ${h * -16} 26 ${h * 6} q-14 ${h * 8} -26 ${h * -6}Z`, [LAPIS, VERM, VERT][hash(graine + i) % 3], 1.4); for (let j = 0; j < 4; j++) plein(rond(-26 + au_(graine + i, j) * 52, (au_(graine + i, 'y' + j) - .5) * 40, 2), N); }); } };
const BORD = 92, fumee_ = f => image('vifumee' + f, 110, 190, 45, 180, () => { g.globalAlpha = .75 - f * .12; const r = 8 + f * 2.6, y = -8 - f * 11; enc(`M${f * 6 - r} ${y} q0 ${-r} ${r} ${-r} q${r * 1.4} 0 ${r * 1.2} ${r} q-2 ${r} ${-r * 1.2} ${r * .9} q${-r} 2 ${-r} ${-r * .9}Z`, '#f2e6cc', 2); });
// Un lapin dans l'herbe : il broute, puis dresse l'oreille.
const lapin = f => image('lapin' + (f < 26 ? f % 2 : f < 34 ? 2 : 3), 90, 80, 45, 70, () => { const h = f < 26 ? f % 2 * 2 : -7, o = f >= 34; el(-6, -14, 21, 14, '#b98a5c', 2.2, -.1); el(-27, -17, 6, 6, '#fff3dc', 1.8); el(14, -22 + h, 11, 9, '#b98a5c', 2.2); enc(`M10 ${-30 + h} q-8 -18 ${o ? 4 : -2} -24 q8 10 5 24Z M17 ${-30 + h} q0 -18 9 -22 q4 12 -3 23Z`, '#b98a5c', 2); el(18, -24 + h, 1.7, 2.2, N, 0); ligne('M-12 -2 h16 M8 -2 h8', 4, N); });
function decor() {
  const L = NX * U, H = NY * U, sol = HAUT * U, b = forme_.bandes; preparer(); g.save(); g.save(); const cadre_ = new Path2D(); cadre_.rect(0, 0, L, H); g.clip(cadre_);
  // le ciel, semé d'étoiles d'or
  g.fillStyle = selon('#1f3676', '#8a5a78', '#6f97cf'); g.fillRect(0, 0, L, H); for (let j = 0; j * 34 < sol; j++) for (let i = 0; i * 58 < L + 58; i++) { const x = i * 58 + j % 2 * 29, y = 16 + j * 34; plein(`M${x} ${y - 7} l2 5 l5 2 l-5 2 l-2 5 l-2 -5 l-5 -2 l5 -2Z`, selon('#e8c45c', '#f4cf7a', '#eee3b0'), .8 - .3 * LUM.jour); }
  g.save(); g.translate(0, sol); g.translate(0, -sol); let d = `M-20 ${sol - 120}`; for (let x = -20, i = 0; x < L + 20; x += 420, i++) d += ` q210 ${-90 - au_('col', i) * 60} 420 0`; enc(d + ` V${H} H-20Z`, '#9dbb74', 2.4); g.restore();
  for (let i = 0; i < NX / 1.5; i++) { const x = 3.1 * U + i * 1.5 * U + au_('loin', i) * 60; if (x < L - 5.2 * U) arbre(x, sol - 92 + au_('loin', 'y' + i) * 20, .42 + au_('loin', 's' + i) * .16, i % 2 ? '#6f9450' : '#5f8a45'); } arbre(L - 40, sol - 70, .6);
  bande(sol - 74, '#8fae62', 'haut'); taverne(34, sol - 34); dans(PORTE_.x * U, sol - 44, 0, .9, () => chateau(0, 0));
  b.slice(1).forEach((y, i) => { const haut = (y + .3) * U - (i < forme_.e ? 2.3 : RANG) * U; bande(haut, ['#7fa556', '#6f9a4b', '#789f50'][i % 3], 'r' + i); });
  // la route
  const r = (dd) => { ligne(dd, 56, N); }, s = dd => ligne(dd, 51, '#e6cf98'), X = (NX - .62) * U, bas = b.at(-1) * U, chemins = [`M${PORTE_.x * U} ${sol - 50} V${b[0] * U} H40`, ...(b.length > 1 ? [`M${PORTE_.x * U} ${b[0] * U} H${X - 40} Q${X} ${b[0] * U} ${X} ${b[0] * U + 60} V${bas - 40} Q${X} ${bas} ${X - 40} ${bas}`] : []), ...b.slice(1).map((y, i) => `M${X} ${y * U} H40`)]; for (const c of chemins) r(c); for (const c of chemins) s(c);
  for (let i = 0; i < NX * b.length * 1.2; i++) { const y = b[i % b.length] * U, x = 40 + au_('cail', i) * (L - 160); plein(rond(x, y + (au_('cail', 'y' + i) - .5) * 34, 3 + au_('cail', 'r' + i) * 3, 2.4), '#bfa36c'); }
  b.slice(1).forEach((y, i) => { const h = (i < forme_.e ? 2.3 : RANG) * U, haut = (y + .3) * U - h; for (let j = 0; j < NX * 1.1; j++) { const x = 30 + au_('t' + i, j) * (L - 170), v = haut + 34 + au_('t' + i, 'y' + j) * (h - 150), n = hash('t' + i + j) % 5; n < 3 ? touffe(x, v) : fleur(x, v, ['#e9e2f5', '#e86a4a', '#f3e6b0'][j % 3]); } });
  for (const q of domaines) { const r = 1 + forme_.e + q.r; ecu((.35 + q.x + .52) * U, (b[r] - .32) * U, teinte(q.nom), q.nom || 'Village'); }
  eclairer(); g.restore();
  // le cadre doré et la bordure de feuillage
  enc(cadre_, null, 20); ligne(cadre_, 14, or(0, 0, L, H)); ligne(cadre_, 1.6, N); for (const [x, y, a, l, n] of [[-20, -48, 0, L + 40, 'a'], [-20, H + 48, 0, L + 40, 'b'], [-48, 0, 90, H, 'c'], [L + 48, 0, 90, H, 'd']]) dans(x, y, a, 1, () => rinceau(l, n));
  g.restore(); finir(Math.hypot(g.getTransform().a, g.getTransform().b)); for (const f of noms_) f(); noms_ = [];
  for (let i = 0; i < 3; i++) animer(700, 6, f => fumee_((f + i * 2) % 6), (34 + 210) / U + .02 * i, HAUT - (34 + 300) / U, 0); animer(260, 40, lapin, NX * .45, HAUT - .36, 0);
}
// L'heure : le soleil le jour, la lune la nuit, et un ruban où elle est écrite.
const horlogeV = (h, j) => image(`horloge|tav|${h}|${j}|${LUM.jour > .4}`, 330, 260, 165, 104, () => {
  const jour = LUM.jour > .4, k = jour ? or(-50, -50, 50, 50) : '#e9e6da'; if (jour) for (let i = 0; i < 16; i++) { const a = i * .3927, l = i % 2 ? 66 : 80; enc(`M${Math.cos(a - .09) * 48} ${Math.sin(a - .09) * 48} L${Math.cos(a) * l} ${Math.sin(a) * l} L${Math.cos(a + .09) * 48} ${Math.sin(a + .09) * 48}Z`, k, 1.8); } el(0, 0, 44, 44, k, 3); if (jour) { el(-13, -7, 3.6, 4.6, N, 0); el(13, -7, 3.6, 4.6, N, 0); ligne('M-13 13 q13 11 26 0 M0 -5 q6 11 -2 13', 2.4, N); } else { plein(rond(-14, -16, 7, 6), '#cfc9b4'); plein(rond(16, 14, 9, 7), '#cfc9b4'); ligne('M-19 -4 q6 5 12 0 M7 -4 q6 5 12 0 M0 -2 q5 10 -2 12 M-9 20 q9 6 18 0', 2.4, N); }
  enc('M-122 72 l16 -4 v46 l-16 8 l8 -25Z M122 72 l-16 -4 v46 l16 8 l-8 -25Z', '#cfb27a', 2); enc('M-108 54 Q0 42 108 54 V122 Q0 110 -108 122Z', PARCH, 2.6);
});
const heureV = (h, j) => image(`horlogeT|tav|${h}|${j}`, 240, 90, 120, 66, () => { ecrit(h, 0, 0, 46); ecrit(j, 0, 21, 24, '#5a3418', 200); });

HABITS.taverne = { ombre: ['#2a1a0a', 1], nuit: ['#141a52', .27], jour: ['#ffe6bd', .04], ciel: [['#cdb88a', '#dcc08c', '#ead6a8'], ['#8f7a54', '#b0935f', '#d3ba86']], fumee: '#8b7a6c', vapeur: 'rgba(255,240,220,.6)', absent: 'Au repos', coiffes: ['village'], claire: true,
  verre: { fond: 'rgba(43,28,19,.95)', ombre: 'rgba(12,6,3,.6)', texte: '#fff4e2', doux: '#d8bf9f', puce: '#ead6b8', rail: 'rgba(255,240,215,.18)', fini: '#a5dc88', lien: '#6d431f' },
  tenue(k, n) { const coiffe_ = ['bonnet', 'paille', 'plume', 'tonsure', 'voile', 'capuche', 'cheveux'][n(7, 311)], barbe = coiffe_ !== 'voile' && n(5, 2003) < 2, tun = melange(k, '#7a3a1a', .16); return { haut: 56, tun, manche: melange(tun, '#ffffff', .1), chausses: ['#5a4a3a', '#7a4f2c', '#3f4a5c', '#6b3a2a'][n(4, 40009)], cheveux: ['#8a4b22', '#5a3a22', '#2e2018', '#c9702f', '#d9ae58', '#a8a29a'][n(6, 7919)], teint: ['#f0cfa6', '#f3d8b8', '#dcae7c', '#a8713f', '#7a4a2a'][n(5, 100003)], barbe, coiffe_, chapeau: [VERM, LAPIS, VERT, '#7a4a22'][n(4, 20011)] }; },
  portrait(l, mode) { g.translate(0, 6); g.scale(2.35, 2.35); visage({ ...l, ...(l.garde && {}) }, { fermes: 'dort', dort: 'dort', content: 'content', croix: 'croix' }[mode] || 'ouverts'); },
  autour(w, h) { preparer(); patine(1.3); }, finir, decor,
  monde: { calculer, amenager: amenager_, appel, poste, perso, sommet, bord: BORD, envergure: () => [NX * U + 2 * BORD, NY * U + 2 * BORD], dessinHorloge: (h, j) => { const a = horlogeV(h, j), c = `${a.cle}|T`; let s = images.get(c); if (s) return s; const t = heureV(h, j), z = K * DPR, x = document.createElement('canvas'); x.width = a.c.width; x.height = a.c.height; const q = x.getContext('2d'); q.drawImage(a.c, 0, 0); q.drawImage(t.c, Math.round((a.ox - t.ox) * z), Math.round((a.oy + 88 - t.oy) * z)); s = { ...a, cle: c, c: x }; images.set(c, s); return s; },
    get horloge() { return { mur: 'ciel', x: (NX - .8) / 2, y: 1.1, z: 0 }; },
    guet: b => { const x = b.x - .62, y = b.y + .06, r = forme_.bandes[b.r]; return trajet([[x, y], [x, r], ...b.t.slice(2).map(q => [q.x, q.y])]); }, // le garde se tient derrière celui qu'il surveille
    ronde: i => { const x = [NX - .75, 1.9, NX / 2][i % 3], y = forme_.bandes[0] + .08, c = ENTREE.at(-1); return trajet([[x, y], [c.x, c.y]]); } } };
}
