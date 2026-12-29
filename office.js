'use strict';
// ---------- Thème Office : le même plan, dans des bureaux clairs ----------
// Chaque dessin remplace celui du même nom dans dessin.js et garde ses dimensions : les agents s'y placent sans rien changer ailleurs.
const ENCRE = '#26323f', ACIERS = ['#c9d0d8', '#9aa5b1', '#838f9c'], BLANC = ['#fbfcfd', '#dfe4e9', '#cad1d9'], NOYER = ['#b98a62', '#96694a', '#7f573c'], CHENE = ['#e6cfa9', '#c9ab7e', '#b5966a'], TISSU = ['#5f7a99', '#466080', '#3a516d'], COUSSIN = ['#7690ae', '#557191', '#47617f'], CUIR = ['#a9714c', '#835237', '#6d432c'];
const FEUILLES = ['#4f9a68', '#2f6d4b', '#3f8559', '#285f42'];
function ombreSol(x0, x1, y0, y1, r = 16) { g.save(); g.globalAlpha = .16; g.fillStyle = ENCRE; g.fill(chemin([P(x0, y0), P(x1, y0), P(x1, y1), P(x0, y1)], r)); g.restore(); }
function feuillage(pts, ox = 0, oy = 0) { pts.forEach(([a, b], i) => { forme(`M${ox - 6} ${oy} C${ox + a * .35 - 22} ${oy + b * .7} ${ox + a * .7 - 14} ${oy + b * .95} ${ox + a} ${oy + b} C${ox + a * .95 + 10} ${oy + b * .72} ${ox + a * .5 + 22} ${oy + b * .4} ${ox + 8} ${oy}Z`, FEUILLES[i % 2 * 2], FEUILLES[i % 2 * 2 + 1], -5, -6); ligne(`M${ox} ${oy - 6} Q${ox + a * .42} ${oy + b * .62} ${ox + a * .9} ${oy + b * .93}`, 1.8, '#8cc79c'); }); }
function tasse(x, y, s = 1) { g.save(); g.translate(x, y); g.scale(s, s); ligne('M9 -5 q11 2 0 13', 3.6, '#c3ccd6'); forme(rr(-11, -11, 21, 24, 5), '#ffffff', '#c3ccd6', -5, 0); plein(rond(-.5, -10, 9, 3), '#6b4632'); g.restore(); }

// ---------- Poste de travail ----------
const siegePro = k => image('siegePro' + k, 170, 260, 80, 225, () => {
  ombre(6, 4, 78, 32); ligne('M6 -60 L6 -14 M6 -14 L-34 6 M6 -14 L46 6 M6 -14 L4 18', 8, '#7c8794');
  forme('M-50 -44 C-58 -160 -38 -202 8 -204 C58 -202 78 -160 74 -44 C40 -26 -24 -26 -50 -44Z', '#4d5864', '#36404b', -8, -5); for (let i = 0; i < 5; i++) ligne(`M${-40 + i * 1.5} ${-70 - i * 26} H${64 - i * 2}`, 1.6, '#5f6b78');
  ligne('M-44 -60 C-50 -150 -32 -196 8 -198 C52 -196 70 -150 68 -60', 5, k);
});
const tablePro = (n, etat, k) => image(`tablePro|${n}|${etat === 'vide' || etat === 'pause'}|${k}`, 460, 370, 285, 170, () => {
  const x0 = -1, x1 = 1.18, y0 = .65, y1 = 1.42, z = .98, h = hash('bureau' + n), vif = etat !== 'vide' && etat !== 'pause'; ombreSol(x0, x1 + .1, y0, y1 + .25, 12);
  for (const [a, b] of [[x0 + .06, y0 + .06], [x1 - .15, y0 + .06]]) boite(a, a + .09, b, b + .09, 0, z, ...ACIERS);
  boite(.46, 1, .72, 1.34, .05, .8, ...BLANC, 3); plan('X', .46, 1.34, .8, () => { for (let i = 0; i < 3; i++) { forme(rr(5, 6 + i * 28, 56, 25, 3), '#eef1f4', '#d3d9e0', -2, -2); ligne(`M24 ${15 + i * 28} h18`, 3, '#8d98a5'); } });
  for (const [a, b] of [[x0 + .06, y1 - .15], [x1 - .15, y1 - .15]]) boite(a, a + .09, b, b + .09, 0, z, ...ACIERS);
  boite(x0, x1, y0, y1, z, ZB, '#f3e6cf', '#cfb28a', '#bb9d74', 5); ligne(trace([[x0 + .05, y1, z + .015], [x1 - .02, y1, z + .015], [x1, y0 + .05, z + .015]]), 4, k);
  plan('SOL', -.72, .72, ZB + .002, () => plein(rr(0, 0, 146, 60, 6), '#5a6674', .22)); // sous-main
  boite(-.47, .37, .77, 1.03, ZB, ZB + .03, '#e4e8ed', '#b6bfc9', '#a7b1bc', 3); plan('SOL', -.45, .79, ZB + .035, () => { for (let i = 0; i < 9; i++) for (let j = 0; j < 3; j++) plein(rr(3 + i * 10.6, 3 + j * 8.6, 8, 6, 1.6), vif ? '#ffffff' : '#cfd6de'); });
  const [x, y] = P(-.82, 1.16, ZB), o = h % 5;
  if (o === 0) { for (let i = 0; i < 3; i++) boite(-.95, -.66, 1.02, 1.3, ZB + i * .05, ZB + .045 + i * .05, ['#f7f9fb', melange(k, '#ffffff', .45), '#f7f9fb'][i], '#c3ccd6', '#aab4c0', 2); } // dossiers
  if (o === 1) { for (const [a, c] of [[-6, '#2f6fb0'], [1, ENCRE], [7, '#c0504a']]) ligne(`M${x + a * .6} ${y - 14} L${x + a} ${y - 44}`, 3.4, c); forme(rr(x - 12, y - 24, 24, 27, 4), '#5b6774', '#3c4753', -6, 0); } // pot à crayons
  if (o === 2) { feuillage([[-20, -30], [16, -34], [0, -46], [24, -16]], x, y - 14); forme(`M${x - 14} ${y - 18} L${x - 11} ${y + 2} Q${x} ${y + 7} ${x + 11} ${y + 2} L${x + 14} ${y - 18}Z`, '#ffffff', '#c3ccd6', -5, 0); }
  if (o === 3) tasse(x, y - 12);
  if (o === 4) { forme(rond(x, y - 1, 18, 8), '#5b6774', '#3c4753', -3, -3); ligne(`M${x} ${y - 4} L${x - 16} ${y - 38} L${x + 10} ${y - 62}`, 4, '#7c8794'); forme(`M${x} ${y - 74} L${x + 30} ${y - 58} L${x + 14} ${y - 42} Q${x - 4} ${y - 52} ${x} ${y - 74}Z`, '#5b6774', '#3c4753', -4, -3); } // lampe
});
const moniteurPro = (genre, miroir, k) => image(`ecranPro|${genre}|${miroir}|${k}`, 260, 230, 239, 226, () => {
  boite(-.22, .16, 1.06, 1.3, ZB, ZB + .025, ...ACIERS, 3); boite(-.07, .01, 1.12, 1.18, ZB, ZB + .3, ...ACIERS, 1);
  const att = genre === 'attend', on = ICONES[genre]; boite(-.46, .36, 1.15, 1.21, ZB + .17, ZB + .78, '#3a4550', att ? '#ffd75a' : on ? '#f4f6f8' : '#dde2e7', '#8f9ba8', 4);
  if (on) plan('X', -.05, 1.21, ZB + .475, () => { if (miroir) g.scale(-1, 1); ligne(on, att ? 8 : 6.5, att ? '#8a5a00' : k); });
});

// ---------- Mobilier ----------
const FAUTEUILS = [[['#a9b3be', '#87929f', '#75808d'], ['#bcc5cf', '#97a2af', '#838f9c']], [TISSU, COUSSIN], [CUIR, ['#bb8460', '#94623f', '#7b5035']]];
const fauteuil = (i = 0) => image('fauteuil' + i % 3, 330, 300, 160, 220, () => { // une place, face à nous
  const [T, C] = FAUTEUILS[i % 3];
  ombreSol(-.62, .72, -.66, .66, 18); for (const [a, b] of [[-.52, .4], [.5, .4], [.5, -.5]]) boite(a, a + .07, b, b + .07, 0, .14, ...NOYER);
  boite(-.62, .64, -.66, -.34, .1, 1.08, ...T, 14); boite(-.62, -.38, -.5, .5, .12, .66, ...T, 10); boite(-.4, .42, -.4, .48, .12, .42, ...T, 8); boite(-.38, .42, -.36, .5, .4, .52, ...C, 12); boite(.4, .64, -.5, .5, .12, .62, ...T, 10);
});
const MEUBLES_PRO = {
  canape: [620, 520, 230, 260, () => { ombreSol(-.1, 3.5, -.1, 1.2, 20); boite(0, 3.4, -.1, .25, .1, 1.02, ...TISSU, 10); boite(0, 3.4, .2, 1.05, .1, .42, ...TISSU, 8); for (let i = 0; i < 3; i++) boite(.3 + i * .95, 1.2 + i * .95, .22, 1.03, .4, .53, ...COUSSIN, 10); boite(-.05, .28, -.1, 1.08, .1, .7, ...TISSU, 8); }],
  canapeDos: [620, 520, 230, 260, () => { ombreSol(-.05, 3.5, -.05, 1.3, 20); boite(0, 3.4, 0, .9, .1, .42, ...TISSU, 8); for (let i = 0; i < 3; i++) boite(.3 + i * .95, 1.2 + i * .95, .03, .85, .4, .53, ...COUSSIN, 10); boite(-.05, .28, 0, 1.12, .1, .7, ...TISSU, 8); }],
  dossier: [620, 520, 230, 260, () => { boite(3.14, 3.47, 0, 1.12, .1, .7, ...TISSU, 8); boite(0, 3.42, .84, 1.15, .1, 1.02, ...TISSU, 10); plan('X', 0, 1.15, 1.02, () => { for (const x of [140, 278]) ligne(`M${x} 14 V98`, 2.4, '#33495f'); }); }],
  accoudoir: [200, 260, 100, 170, () => boite(3.14 - 3.3, 3.47 - 3.3, -.5, .68, .1, .7, ...TISSU, 8)],
  tableBasse: [300, 220, 150, 110, () => {
    ombreSol(-.6, .7, -.36, .5, 10); for (const [a, b] of [[-.55, -.32], [.48, -.32], [-.55, .26], [.48, .26]]) boite(a, a + .07, b, b + .07, 0, .36, ...ACIERS); boite(-.62, .62, -.38, .38, .34, .41, ...NOYER, 5);
    boite(-.42, .02, -.2, .16, .41, .435, '#2f5d8c', '#e8ecf0', '#cfd6de', 2); boite(-.36, .06, -.14, .2, .435, .46, '#f4f6f8', '#dfe4e9', '#c3ccd6', 2); plan('SOL', -.3, -.08, .462, () => { plein(rr(0, 0, 40, 8, 1), ENCRE); plein(rr(0, 13, 40, 14, 1), '#b9c4d0'); }); tasse(...P(.38, .05, .5), .85); }],
  lampadaire: [300, 440, 150, 390, () => { ombre(6, 4, 40, 16); if (LUM.jour < 1) { const d = g.createRadialGradient(0, -225, 20, 0, -225, 145); d.addColorStop(0, 'rgba(255,214,140,.75)'); d.addColorStop(1, 'rgba(255,200,120,0)'); g.save(); g.globalAlpha = 1 - LUM.jour; g.fillStyle = d; g.fill(rond(0, -225, 145)); g.restore(); } forme(rond(0, 0, 28, 12), '#5b6774', '#3c4753', -4, -4); ligne('M0 -4 L0 -200', 5, '#7c8794'); forme('M-34 -262 L34 -262 L50 -194 Q0 -180 -50 -194Z', '#fffdf6', '#e6dcc4', -9, -5); plein(rond(0, -262, 34, 7), '#fff6da'); }],
  plante: [250, 330, 125, 290, () => { ombre(6, 4, 52, 20); feuillage([[-88, -72], [80, -78], [-56, -136], [52, -146], [-4, -170], [-92, -18], [88, -22]], 0, -52); forme('M-38 -66 L-32 2 Q0 17 32 2 L38 -66 Q0 -50 -38 -66Z', '#f4f6f8', '#c3ccd6', -14, 0); plein(rond(0, -65, 37, 8), '#6b5443'); }],
  mange: [180, 280, 90, 215, () => { ombre(4, 4, 46, 18); forme(rond(0, 0, 32, 13), ...ACIERS.slice(0, 2), -4, -4); ligne('M0 -4 L0 -108', 7, ACIERS[1]); plein(rond(0, -108, 56, 25), '#b5bec8'); forme(rond(0, -114, 56, 25), '#ffffff', '#e3e8ed', -4, -4); tasse(-18, -130); plein('M4 -120 L30 -132 L46 -122 L20 -110Z', '#2f5d8c'); plein('M6 -122 L31 -134 L46 -124 L21 -112Z', '#f7f9fb'); }],
  chat: [230, 190, 110, 135, () => { // jardinière basse
    ombreSol(-.5, .58, -.24, .34, 8); boite(-.5, .5, -.24, .24, 0, .34, '#6b5443', '#eef1f4', '#cfd6de', 4); for (let i = 0; i < 5; i++) { const [x, y] = P(-.38 + i * .19, .02, .34); feuillage([[-20, -34], [18, -38], [-2, -52]], x, y + 4); } }],
  cuisine: [560, 560, 480, 290, () => { frigo(); comptoir(3.7, 3); machine(1.3); for (const y of [2.1, 2.32, 2.54]) tasse(...P(.42, y, 1.08), .85); const [a, b] = P(.42, 3.15, 1); for (const [q, w, k] of [[-16, -20, '#d9634f'], [0, -26, '#e8b04a'], [16, -20, '#86b86a']]) forme(rond(a + q, b + w, 12), k, melange(k, '#5a3a2c', .4), -4, -4); forme(`M${a - 36} ${b - 14} Q${a} ${b + 20} ${a + 36} ${b - 14}Z`, '#ffffff', '#c3ccd6', -5, -3); }],
  cuisinette: [420, 480, 330, 290, () => { frigo(); comptoir(2.36, 2); machine(1.2); for (const y of [1.93, 2.15]) tasse(...P(.42, y, 1.08), .85); }],
  serveurs: [260, 420, 120, 330, () => { // bibliothèque de classeurs
    ombreSol(-.5, .58, -.35, .48, 8); boite(-.5, .5, -.35, .35, 0, 2.1, ...CHENE, 4); plan('X', -.46, .35, 2.04, () => { plein(rr(4, 4, 104, 236, 3), '#8f744f'); for (let j = 0; j < 5; j++) { for (let i = 0; i < 8; i++) { const h = hash('d' + i + '/' + j), k = ['#2f5d8c', '#f4f6f8', '#5b6774', '#b4483f', '#3f8559', '#f4f6f8'][h % 6], t = 32 + h % 3 * 2; if (h % 11 === 0) continue; plein(rr(8 + i * 12, 46 + j * 47 - t, 10.5, t, 1.5), k); plein(rr(10.5 + i * 12, 53 + j * 47 - t, 5.5, 11, 1), melange(k, '#ffffff', .6)); } plein(rr(4, 46 + j * 47, 104, 5, 1), CHENE[0]); } }); }],
};
function frigo() { boite(0, .85, 0, 1, 0, 1.95, '#dfe4e9', '#aeb8c3', '#c3ccd6', 5); plan('YR', .85, .96, 1.9, () => { for (const [y, h] of [[2, 68], [74, 150]]) { forme(rr(3, y, 104, h, 4), '#d5dbe2', '#b9c3cd', -3, -3); ligne(`M14 ${y + (h > 100 ? 12 : 34)} v${h > 100 ? 44 : 22}`, 4, '#7c8794'); } }); }
function comptoir(fin, n) { boite(0, .8, 1.05, fin, 0, .92, '#eef1f4', '#cfd6de', '#e3e8ed', 3); const l = (fin - 1.05) / n; for (let i = 0; i < n; i++) plan('YR', .8, 1.05 + (i + 1) * l - .03, .88, () => { const w = l * U - 8; forme(rr(0, 3, w, 92, 3), '#fbfcfd', '#d3d9e0', -2, -2); ligne(`M${w / 2 - 10} 13 h20`, 3.4, '#8d98a5'); }); boite(-.02, .86, 1.03, fin + .04, .92, 1, ...CHENE, 3); }
function machine(y) { boite(.12, .6, y, y + .55, 1, 1.55, '#5b6774', '#36404b', '#46515d', 5); plan('YR', .6, y + .51, 1.5, () => { plein(rr(4, 4, 50, 13, 3), '#c9d0d8'); plein(rr(11, 24, 36, 34, 3), '#26303a'); }); const [a, b] = P(.62, y + .27, 1.1); tasse(a, b, .6); }
const bornePro = (i, f) => image(`bornePro${i}|${f}`, 220, 400, 105, 300, () => i ? tableauPapier(f) : totem(f));
function totem(f) { // écran d'indicateurs
  ombreSol(-.4, .48, -.3, .4, 10); boite(-.36, .36, -.2, .3, 0, .06, ...ACIERS, 4); boite(-.1, .1, -.04, .08, .06, .7, ...ACIERS, 2); boite(-.44, .44, -.04, .1, .62, 1.98, '#46515d', '#2b3540', '#36404b', 5);
  plan('X', -.4, .1, 1.94, () => { plein(rr(0, 0, 98, 156, 3), '#f7f9fb'); plein(rr(8, 9, 44, 7, 2), ENCRE); plein(rr(8, 21, 28, 5, 2), '#aeb8c3'); for (let q = 0; q < 6; q++) { const h = 16 + (hash('t' + q) + f * 7 * (q % 3 + 1)) % 34; plein(rr(9 + q * 14, 86 - h, 9, h, 1.5), q === 5 ? '#e08a3c' : '#2f6fb0'); } ligne('M8 88 H90', 1.6, '#aeb8c3'); plein(rond(28, 121, 19), '#cfdbe8'); g.beginPath(); g.moveTo(28, 121); g.arc(28, 121, 19, -1.57, -1.57 + 2.6 + f * .45); g.closePath(); g.fillStyle = '#2b8a63'; g.fill(); for (const [q, w] of [[108, 34], [119, 26], [130, 31]]) plein(rr(56, q, w, 5, 2), '#aeb8c3'); });
}
function tableauPapier(f) { // paperboard, la courbe avance
  ombreSol(-.4, .48, -.3, .4, 10); for (const [a, b] of [[-.36, .25], [.36, .25], [0, -.3]]) ligne(trace([[a, b, 0], [a * .5, 0, 1.9]]), 6, ACIERS[1]); boite(-.44, .44, .06, .12, .66, 1.98, ...ACIERS, 3);
  plan('X', -.4, .12, 1.95, () => { plein(rr(0, 0, 98, 146, 2), '#ffffff'); plein(rr(0, 0, 98, 9, 2), '#5b6774'); ligne('M14 24 h44', 4, ENCRE); ligne('M16 44 V104 H86', 2.6, ENCRE); const p = [[18, 98], [30, 88], [42, 91], [54, 72], [66, 66], [80, 48]].slice(0, f ? f + 1 : 6); ligne('M' + p.map(q => q.join(' ')).join(' L'), 4, '#c0504a'); for (const y of [118, 129]) ligne(`M16 ${y} h${y === 118 ? 60 : 42}`, 3, '#aeb8c3'); });
}
const litPro = (k, l) => image(`litPro|${k}|${l ? l.id : ''}`, 570, 520, 345, 205, () => { // une méridienne en cuir
  const z = .6; ombreSol(-.05, 1.8, -.05, 3.2, 18); for (const [a, b] of [[.06, 2.88], [1.55, .1], [1.55, 2.88]]) boite(a, a + .09, b, b + .09, 0, .18, ...NOYER); boite(0, 1.7, 0, 3.05, .16, .4, ...CUIR, 8); for (let i = 0; i < 3; i++) boite(.03, 1.67, .1 + i * .97, 1.05 + i * .97, .38, .54, melange(CUIR[0], '#ffffff', .1), CUIR[1], CUIR[2], 12);
  boite(0, 1.7, 0, .22, .16, .98, ...CUIR, 12); boite(.24, 1.46, .24, .82, .53, .7, '#ffffff', '#d3d9e0', '#bcc5cf', 16);
  if (l) { const [x, y] = P(.85, .72, .98); forme(`M${x - 56} ${y + 96} C${x - 58} ${y + 40} ${x - 30} ${y + 34} ${x} ${y + 34} C${x + 34} ${y + 34} ${x + 58} ${y + 44} ${x + 56} ${y + 100}Z`, l.pull[0], l.pull[1], -8, -6); g.save(); g.translate(x, y); g.rotate(-.1); tete(l, 'fermes'); g.restore(); }
  const c = '#dfe4ea', d = '#b4bec9', y0 = l ? 1.2 : 1.95, y1 = l ? 2.55 : 2.6; boite(-.03, 1.73, y0, y1, .36, z + .06, c, d, '#a3aeba', 10); boite(-.035, 1.735, y1 - .24, y1 - .12, .36, z + .063, k, melange(k, ENCRE, .3), melange(k, ENCRE, .4), 2);
  if (l) plan('SOL', .85, 1.78, z + .07, () => { plein(rond(6, 5, 48, 56), d, .5); forme(rond(0, 0, 45, 52), '#edf0f4', c, -6, -6); });
});
const ecranReunion = f => image('reunion' + f, 420, 500, 205, 330, () => { // écran de présentation ; f : 0 en veille, 1 à 12 pendant la réunion
  ombreSol(-1.25, 1.35, -.2, .45, 10); boite(-1.25, 1.25, -.2, .28, .06, .5, ...NOYER, 4); plan('X', -1.25, .28, .47, () => { for (const x of [4, 104, 204]) { ligne(rr(x, 3, 96, 46, 2), 1.6, NOYER[2]); ligne(`M${x + 40} 12 h16`, 3, '#d9c3a5'); } });
  boite(-.3, .3, -.08, .06, .5, .7, ...ACIERS, 2); boite(-1.22, 1.22, -.06, .06, .68, 1.98, '#46515d', '#1f2831', '#36404b', 4);
  plan('X', -1.17, .06, 1.93, () => { const v = rr(0, 0, 285, 146, 3); g.save(); g.clip(v); if (!f) { plein(v, '#2f3b47'); ligne('M128 62 h30 M128 73 h30 M128 84 h18', 4, '#64717f'); g.restore(); return; }
    plein(v, '#fbfcfd'); plein(rr(0, 0, 285, 6, 0), '#2f6fb0'); const page = Math.floor((f - 1) / 4), pas_ = (f - 1) % 4 + 1; plein(rr(16, 17, [92, 118, 80][page], 9, 2), ENCRE); plein(rr(16, 31, 58, 5, 2), '#b9c4d0');
    if (page === 0) { for (let i = 0; i < 7; i++) { const h = (20 + i * 8 + hash('r' + i) % 12) * Math.min(1, pas_ / 3); plein(rr(22 + i * 24, 126 - h, 15, h, 2), i === 6 ? '#e08a3c' : '#2f6fb0'); } ligne('M16 127 H190', 1.8, '#9aa5b1'); for (let i = 0; i < 4; i++) plein(rr(208, 58 + i * 17, 58 - i * 8, 6, 2), '#cfd6de'); }
    else if (page === 1) { ligne('M20 52 V126 H266', 1.8, '#9aa5b1'); for (let i = 1; i < 4; i++) ligne(`M20 ${126 - i * 20} H266`, 1, '#e3e8ed'); const p = [[24, 114], [62, 102], [100, 106], [138, 84], [176, 78], [214, 62], [258, 52]]; ligne('M' + p.slice(0, 3 + pas_).map(q => q.join(' ')).join(' L'), 5, '#2b8a63'); ligne('M24 120 L62 116 L100 110 L138 108 L176 98 L214 96 L258 88', 3, '#b9c4d0'); }
    else { plein(rond(76, 90, 35), '#cfdbe8'); for (const [a, b, k] of [[0, 2.7, '#2f6fb0'], [2.7, 4.3, '#2b8a63'], [4.3, 5.2, '#e08a3c']].slice(0, pas_)) { g.beginPath(); g.moveTo(76, 90); g.arc(76, 90, 35, a - 1.57, b - 1.57); g.closePath(); g.fillStyle = k; g.fill(); } plein(rond(76, 90, 17), '#fbfcfd'); for (const [i, k] of ['#2f6fb0', '#2b8a63', '#e08a3c'].entries()) { plein(rr(148, 64 + i * 21, 10, 10, 2), k); plein(rr(166, 66 + i * 21, 80 - i * 16, 6, 2), '#b9c4d0'); } }
    g.restore(); plein('M20 0 H70 L20 146 H0 V60Z', '#fff', .25); });
});
const cafetierePro = f => image('cafePro' + f, 230, 420, 110, 320, () => {
  const N = .92; ombreSol(-.42, .5, -.35, .52, 8); boite(-.42, .42, -.35, .4, 0, N, '#eef1f4', '#fbfcfd', '#cfd6de', 3); plan('X', -.42, .4, N - .04, () => { ligne(rr(5, 4, 92, 96, 2), 1.6, '#cfd6de'); ligne('M42 16 h18', 3.6, '#8d98a5'); }); boite(-.45, .45, -.37, .44, N, N + .07, ...CHENE, 3);
  boite(-.32, .32, -.3, .12, N + .07, N + .82, '#6a7683', '#36404b', '#46515d', 6); boite(-.32, .32, .1, .3, N + .56, N + .82, '#c9d0d8', '#9aa5b1', '#838f9c', 4); boite(-.32, .32, .1, .34, N + .07, N + .12, '#838f9c', '#5b6774', '#46515d', 2);
  plan('X', -.32, .3, N + .82, () => { plein(rr(6, 6, 44, 18, 3), '#26303a'); ligne('M13 15 h20', 3, f ? '#7fd0a4' : '#64717f'); plein(rond(64, 15, 6), '#5b6774'); });
  const [x, y] = P(-.02, .22, N + .12); for (const q of [-7, 7]) ligne(`M${x + q} ${y - 56} v7`, 4.5, '#46515d'); if (f) ligne(`M${x} ${y - 50} V${y - 24}`, 3.2, '#6b4632'); tasse(x, y - 10, .95);
  if (f) for (const q of [-5, 5]) ligne(`M${x + q} ${y - 26 - f * 5} q-5 -7 0 -12 q5 -6 0 -11`, 2.4, 'rgba(130,145,160,.45)');
  for (const [a, b] of [[.18, -.2], [.03, -.22]]) { const [u, v] = P(a, b, N + .82); tasse(u, v - 8, .75); }
});

// Veste, chemise et cravate : x, y est le creux du cou.
function costume(l, x = 0, y = 0) {
  g.save(); g.translate(x, y); plein('M-17 -8 C-8 -13 14 -13 21 -8 L3 54Z', '#ffffff'); plein('M-4 -4 L8 -4 L5 5 L10 36 L3 48 L-5 36 L-1 5Z', l.cravate); plein('M-17 -9 L-6 -11 L2 -1 L-10 9Z M21 -9 L12 -11 L2 -1 L14 9Z', '#e9edf2');
  forme('M-18 -9 L-30 8 L-19 17 L-24 23 L3 56 Z', l.pull[2], l.pull[1], -3, -3); forme('M22 -9 L34 8 L24 17 L28 23 L3 56 Z', l.pull[2], l.pull[1], -3, -3); g.restore();
}

// ---------- Décor fixe ----------
function enseigne(txt, x, y, t, k) { g.save(); g.font = `600 ${t}px "Segoe UI",system-ui,sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = 'rgba(38,50,63,.2)'; g.fillText(txt, x + 3, y + 4); g.fillStyle = k; g.fillText(txt, x, y); g.restore(); }
function baie(type, x, y, z, w, h, graine) { // baie vitrée sur la ville
  if (w < 70) return; plan(type, x, y, z, () => {
    let n = 0; const al = () => hash(graine + '/' + n++) % 1000 / 1000; forme(rr(-8, -8, w + 16, h + 16, 3), '#aab4bf', '#8b97a4', -3, -3); const v = rr(0, 0, w, h, 1); g.save(); g.clip(v);
    const d = g.createLinearGradient(0, 0, 0, h); const haut = selon('#0d1433', LUM.matin ? '#7f9bcf' : '#5a5a9c', '#9cc6e8'); d.addColorStop(0, haut); d.addColorStop(1, selon('#2c3a6e', LUM.matin ? '#ffd9b0' : '#ffab70', '#eaf4fb')); g.fillStyle = d; g.fillRect(0, 0, w, h); astres(w, h, graine, melange(haut, selon('#2c3a6e', '#ffab70', '#eaf4fb'), .3)); const nuage = selon('#26315c', '#ffd2b8', '#ffffff'), allume = 1 - LUM.jour;
    for (let a = 30 + al() * 90; a < w; a += 170 + al() * 160) { const b = h * (.14 + al() * .22); for (const [q, s, r] of [[-24, 5, 14], [0, 0, 20], [24, 5, 13]]) plein(rond(a + q, b + s, r * 1.5, r * .62), nuage, .85 - .4 * allume - .3 * LUM.dore); }
    for (const [k, haut, c] of [[selon('#1b2550', '#b98a9c', '#c3d6e6'), .34, null], [selon('#111936', '#6d5f86', '#9fb8cd'), .16, selon('#ffd98a', '#ffd9a0', '#d9e7f2')]]) for (let a = -10; a < w;) { const l = 26 + al() * 30, b = h * (haut + al() * .36); g.fillStyle = k; g.fillRect(a, h - b, l, b); if (c) { g.fillStyle = c; for (let j = 7; j < b - 5; j += 11) for (let i = 5; i < l - 6; i += 9) if (al() > .3 + .3 * allume) g.fillRect(a + i, h - b + j, 4.5, 5.5); } a += l + 3 + al() * 14; }
    for (let a = 0; a < w; a += 24) plein(rond(a + al() * 10, h + 4, 20, 9 + al() * 9), selon('#16302f', '#5c7a64', '#7fae8b')); for (let a = -40; a < w; a += 280) plein(`M${a + 60} 0 H${a + 110} L${a + 50} ${h} H${a}Z`, '#ffffff', .05 + .15 * LUM.jour);
    g.restore(); const m = Math.max(1, Math.round(w / 150)); for (let a = 1; a < m; a++) forme(rr(a * w / m - 4, 0, 8, h, 0), '#aab4bf', '#8b97a4', -3, 0); forme(rr(-14, h + 6, w + 28, 11, 2), '#ffffff', '#c3ccd6', 0, -4);
  });
}
function tableau(type, x, y, z, w, h, i) { plan(type, x, y, z, () => { forme(rr(0, 0, w, h, 2), '#5b6774', '#3c4753', -2, -2); plein(rr(5, 5, w - 10, h - 10, 1), '#ffffff'); g.save(); g.clip(rr(12, 12, w - 24, h - 24, 1)); if (i) { plein(rr(0, 0, w, h), '#e8dccb'); plein(rond(w * .62, h * .36, w * .2), '#d98b52'); plein(`M0 ${h * .72} Q${w * .3} ${h * .45} ${w * .55} ${h * .68} T${w} ${h * .58} V${h} H0Z`, '#41637f'); plein(`M0 ${h * .86} Q${w * .4} ${h * .66} ${w} ${h * .82} V${h} H0Z`, '#26425a'); } else { plein(rr(0, 0, w, h), '#eef1f4'); plein(rr(w * .16, h * .16, w * .4, h * .46), '#2f5d8c'); plein(rr(w * .46, h * .4, w * .4, h * .44), '#e0a95a', .9); ligne(`M${w * .1} ${h * .78} H${w * .9}`, 3, ENCRE); } g.restore(); }); }
function decorPro() {
  const CH = forme_.type === 'chambre', PT = forme_.type === 'petit', MUR = ['#eef1f4', '#e2e6eb'], SOL = '#dcc7a3';
  boite(-.14, NX + .08, -.14, NY + .08, -.34, 0, '#c3ccd6', '#a3aeba', '#8f9ba8', 10);
  const sol = face([[0, 0, 0], [NX, 0, 0], [NX, NY, 0], [0, NY, 0]], SOL); g.save(); g.clip(sol); // parquet
  for (let y = 0, i = 0; y < NY; y += .42, i++) for (let x = -(i * 1.7 % 3); x < NX; x += 3) { const h = hash('p' + i + '/' + Math.round(x * 10)) % 5; if (h < 3) face([[x, y, 0], [x + 3, y, 0], [x + 3, y + .42, 0], [x, y + .42, 0]], ['#d7c09a', '#e1cdab', '#d9c4a0'][h]); }
  for (let y = .42, i = 1; y < NY; y += .42, i++) { ligne(trace([[0, y, 0], [NX, y, 0]]), 1.2, '#c9b189'); for (let x = 3 - (i - 1) * 1.7 % 3; x < NX; x += 3) ligne(trace([[x, y - .42, 0], [x, y, 0]]), 1.2, '#c9b189'); } g.restore();
  const da = HABIT.da, moquette = da ? (x0, x1, y0, y1, c, bord) => zoneNeon(x0, x1, y0, y1, bord) : (x0, x1, y0, y1, c, bord) => { face([[x0, y0, 0], [x1, y0, 0], [x1, y1, 0], [x0, y1, 0]], c, 10); ligne(chemin([P(x0 + .1, y0 + .1), P(x1 - .1, y0 + .1), P(x1 - .1, y1 - .1), P(x0 + .1, y1 - .1)], 8), 3, bord); };
  const ilots = [...forme_.droit.ilots.map(i => [i, false, RANGS[forme_.droit.rangs - 1] + 1.53]), ...forme_.gauche.ilots.map(i => [i, true, RANGS[forme_.gauche.rangs - 1] + 1.75])];
  for (const [i, mi, fin] of ilots) { const k = teinte(i.nom), c = melange(k, '#e4e7eb', .8), q = da ? k : melange(k, '#e4e7eb', .45), a = i.a - 1.15, b = i.b + 1.2; mi ? moquette(.2, fin, a, b, c, q) : moquette(a, b, .15, fin, c, q); }
  if (CH) { const k = teinte(forme_.droit.ilots[0].nom); plan('SOL', 3.35, 4.35, 0, () => { plein(rond(0, 0, 148), melange(k, '#d5dae0', .72)); ligne(rond(0, 0, 134), 4, melange(k, '#e4e7eb', .4)); }); }
  else { moquette(AFK.x - .1, NX - .15, AFK.y - .05, NY - .15, '#ccd3db', da ? da.neon[1] : '#aeb8c3'); plan('SOL', PT ? (NX - 1.1) / 2 : (AFK.x + NX) / 2, NY - (PT ? .4 : .5), 0, () => da ? neonTexte(da.coin, 0, 0, PT ? 44 : 58, da.neon[1]) : enseigne('ESPACE DÉTENTE', 0, 0, PT ? 44 : 58, '#8995a3')); }
  // le soleil entre par les baies
  g.save(); g.clip(sol); g.globalCompositeOperation = 'soft-light'; const rayon = (...p) => { g.save(); g.globalAlpha = .55 * LUM.jour; g.fillStyle = selon('#ffffff', '#ffc08a', '#ffffff'); g.fill(chemin(p.map(([x, y]) => P(x, y)), 2)); g.restore(); };
  for (let y = COULOIR + 1.1; y < NY - 1; y += 1.3) rayon([.25, y], [.25, y + 1.1], [2.5, y + 2], [2.5, y + .9]); for (let x = .8; x < NX - 1.4; x += 1.3) rayon([x, .25], [x + 1.1, .25], [x + 1.9, 2], [x + .8, 2]); g.restore();
  // murs
  face([[0, 0, 0], [0, NY, 0], [0, NY, HM], [0, 0, HM]], MUR[0]); face([[0, 0, 0], [NX, 0, 0], [NX, 0, HM], [0, 0, HM]], MUR[1]);
  face([[0, -.14, HM], [NX, -.14, HM], [NX, 0, HM], [0, 0, HM]], '#ffffff'); face([[-.14, -.14, HM], [0, -.14, HM], [0, NY, HM], [-.14, NY, HM]], '#ffffff'); face([[0, NY, 0], [-.14, NY, 0], [-.14, NY, HM], [0, NY, HM]], '#c3ccd6'); face([[NX, 0, 0], [NX, -.14, 0], [NX, -.14, HM], [NX, 0, HM]], '#b5bfca');
  for (const [i, mi] of ilots) { const a = Math.max(.05, i.a - 1.15), b = i.b + 1.2, k = teinte(i.nom), mur = (z0, z1, c) => face(mi ? [[0, a, z0], [0, b, z0], [0, b, z1], [0, a, z1]] : [[a, 0, z0], [b, 0, z0], [b, 0, z1], [a, 0, z1]], c); mur(2.32, HM - .06, melange(k, MUR[mi ? 0 : 1], .84)); mur(2.32, 2.37, k); }
  face([[0, 0, 0], [0, NY, 0], [0, NY, .14], [0, 0, .14]], '#ffffff'); face([[0, 0, 0], [NX, 0, 0], [NX, 0, .14], [0, 0, .14]], '#f4f6f8'); ligne(trace([[0, NY, .14], [0, 0, .14], [NX, 0, .14]]), 1.6, '#c3ccd6'); ligne(trace([[0, 0, 0], [0, 0, HM]]), 2, '#c9d0d8');
  eclairer(); if (LUM.jour < 1) { // le soir, les plafonniers prennent le relais
    const a = .42 * (1 - LUM.jour), k = '#ffcf8a'; for (const [i, mi] of ilots) { const m = (i.a + i.b) / 2; mi ? flaque('SOL', 1.8, m, 0, 380, k, a, sol) : flaque('SOL', m, 1.8, 0, 380, k, a, sol); } flaque('SOL', CH ? 3.35 : (AFK.x + NX) / 2, CH ? 4.35 : (AFK.y + NY) / 2, 0, CH ? 300 : 520, k, a, sol); }
  baie('X', .45, 0, 2.16, (NX - .9) * U, 150, 'est'); baie('YR', 0, NY - .4, 2.16, (NY - .4 - COULOIR - .95) * U, 150, 'ouest');
  // porte vitrée
  plan('YR', 0, COULOIR + .62, 2.05, () => { const w = 1.24 * U, h = 2.05 * U; plein(rr(-9, -9, w + 18, h + 9, 2), '#7c8794'); const d = g.createLinearGradient(0, 0, w, h); d.addColorStop(0, '#d5e4ee'); d.addColorStop(1, '#b3c8d8'); g.fillStyle = d; g.fillRect(0, 0, w, h); plein(`M30 0 H70 L20 ${h} H0 V${h * .5}Z`, '#ffffff', .4); ligne(`M${w / 2} 0 V${h}`, 4, '#7c8794'); for (const q of [-12, 12]) ligne(`M${w / 2 + q} ${h * .44} v44`, 5, '#5b6774'); forme(rr(w / 2 - 34, -46, 68, 28, 4), '#2b8a63', '#1f6d4d', -2, -2); ligne(`M${w / 2 + 16} -32 h-32 m9 -7 l-9 7 l9 7`, 3.6, '#ffffff'); });
  for (const [i, mi] of ilots) { const m = (i.a + i.b) / 2, nom = i.nom.toUpperCase(), t = Math.min(66, (i.cols * PAS * U - 34) / nom.length / .66), c = melange(teinte(i.nom), ENCRE, .35 + .25 * (1 - LUM.jour)); if (da) { plan(...(mi ? ['YR', 0, m] : ['X', m, 0]), 2.72, () => neonTexte(nom, 0, 0, t, teinte(i.nom))); continue; } mi ? plan('YR', 0, m, 2.8, () => enseigne(nom, 0, 0, t, c)) : plan('X', m, 0, 2.8, () => enseigne(nom, 0, 0, t, c)); }
  if (da) { tubes({ CH, PT, ilots }); if (CH) tableau('YR', 0, 2.9, 1.95, 118, 92, 1); return; }
  if (CH) { tableau('YR', 0, 2.9, 1.95, 118, 92, 1); return; }
  const y = COULOIR > 5 ? 4.75 : PT ? 1.7 : 2.5; tableau('YR', 0, y, 2.95, 104, 84, 1); if (COULOIR > 5) tableau('YR', 0, y - 1.05, 2.95, 84, 84, 0);
}
HABITS.office = { page: 'claire', claire: true, sobre: true, ombre: ['#26323f', .45], nuit: ['#141c42', .36], jour: ['#141c42', 0], ciel: [['#3a4766', '#e6d5ce', '#e6ebf0'], ['#1a2236', '#b3a1ad', '#c2ccd6']], fumee: '#5b6774', vapeur: 'rgba(96,112,130,.6)', absent: 'En pause', coiffes: ['antenne', 'antennes', 'casque', 'lisse'],
  horloge: { z: 3.18, genre: 'volets', r: 10, boitier: ['#44586d', '#71869b', '#2b3a49'], volet: ['#fbfcfd', '#b9c4ce'], chiffre: '#26323f', points: '#fbfcfd', date: '#e4ebf1' },
  tenue: k => ({ pull: [melange(k, '#222d3a', .66), melange(k, '#141c26', .82), melange(k, '#33404f', .6)], jean: ['#3a4552', '#222b35'], cravate: melange(k, '#1a2430', .12) }), costume, // veste sombre, cravate du projet
  dos(l) { forme('M-34 -113 C-28 -100 32 -100 38 -113 C26 -122 -22 -122 -34 -113Z', '#ffffff', '#cfd6de', -3, -3); ligne('M2 -62 V-34', 2.4, l.pull[1]); },
  loisir(dort) { if (dort) return; forme(rr(-27, 78, 54, 38, 5), '#46515d', '#2b3540', -3, -3); plein(rr(-22, 83, 44, 28, 2), '#dfe9f2'); ligne('M-15 91 h22 M-15 98 h30 M-15 105 h16', 2.4, '#7c93a8'); }, // tablette
  tasse, siege: siegePro, table: tablePro, moniteur: moniteurPro, pouf: () => fauteuil(), meubles: MEUBLES_PRO, borne: bornePro, lit: litPro, ecranDuel: ecranReunion, cafetiere: cafetierePro, decor: decorPro };
