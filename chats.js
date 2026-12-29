'use strict';
// Le chat de la zone AFK, dans les thèmes Geek, Station, Usine, Labo et Planque : sept au choix, dans les réglages. Tous prennent les mêmes poses (`vieChat`, dans bureau.js), sauf le roux, qui dort toujours.
// Chaque robe donne ses couleurs, [clair, ombre], et ce qui la distingue : `dos` se peint dans le corps, `face` dans la tête, `anneaux` sur la queue. Ajouter un chat : une entrée ici, et son nom dans CHATS de moteur/src/suivi.rs.
const CREME = '#fff3dc', MUSEAU = k => { plein(rond(0, 21, 16, 12), k); plein('M-4 12 L0 -14 L4 12Z', k); };
const CHATS = {
  siamois: { nom: 'Siamois', corps: ['#f2dcb9', '#b98d7c'], tete: ['#ecd2ac', '#b08373'], cuisse: '#b98d7c', haut: ['#a87653', '#7a4c40'], bout: ['#5e3a30', '#33202c'], queue: ['#5e3a30', '#33202c'], oreilles: [['#5e3a30', '#2a1a24'], ['#5e3a30', '#2a1a24']], creux: '#8a5a5c', touffe: CREME, griffe: '#2a1a24', yeux: '#9ad4ff', paupiere: '#c99a86', nez: '#130d18', bouche: '#a8757a',
    dos() { plein(rond(46, -40, 42, 22, .5), '#c99a6c', .45); plein(rond(-20, -4, 25, 24), CREME, .8); },
    face() { plein('M0 -28 C10 -27 16 -18 27 -12 C37 -4 34 14 24 22 C16 36 -16 36 -24 22 C-34 14 -37 -4 -27 -12 C-16 -18 -10 -27 0 -28Z', '#8f5f48', .7); plein('M0 -21 C8 -19 13 -12 22 -8 C30 -2 27 12 18 19 C12 31 -12 31 -18 19 C-27 12 -30 -2 -22 -8 C-13 -12 -8 -19 0 -21Z', '#3f2630'); } },
  roux: { nom: 'Roux', dort: true },
  noir: { nom: 'Noir', corps: ['#4b4168', '#282040'], tete: ['#51476f', '#2c2345'], cuisse: '#282040', haut: ['#463c62', '#251d3b'], bout: ['#463c62', '#251d3b'], queue: ['#463c62', '#251d3b'], oreilles: [['#463c62', '#251d3b'], ['#463c62', '#251d3b']], creux: '#8a5c86', griffe: '#1b1430', yeux: '#ffd75a', paupiere: '#9a8dc0', nez: '#1b1430', bouche: '#a08cc4',
    dos() { plein(rond(14, -48, 34, 9, .1), '#6d6192', .6); }, face() { plein(rond(-9, -27, 17, 6, -.2), '#70649a', .55); } },
  tigre: { nom: 'Tigré', corps: ['#b9aa9e', '#74647a'], tete: ['#c2b3a5', '#7c6b7e'], cuisse: '#74647a', haut: ['#b0a095', '#6f5f74'], bout: ['#f6eee6', '#ab9cb4'], queue: ['#a99a90', '#65566c'], oreilles: [['#a99a90', '#65566c'], ['#a99a90', '#65566c']], creux: '#d99aa0', touffe: '#f6eee6', griffe: '#8f7f98', yeux: '#a6e06a', paupiere: '#53435a', nez: '#d9808a', bouche: '#7a5a68', anneaux: '#57475f',
    dos() { plein(rond(-24, 2, 22, 24), '#f6eee6', .85); for (const d of ['M6 -58 C0 -46 0 -38 6 -28', 'M22 -56 C16 -44 16 -36 21 -27', 'M38 -52 C33 -42 34 -35 40 -29', 'M54 -44 C49 -36 51 -30 57 -25', 'M70 -30 C64 -25 64 -18 68 -12']) ligne(d, 5, '#57475f'); },
    face() { ligne('M-11 -34 L-8 -19 M0 -36 V-18 M11 -34 L8 -19 M-42 2 L-29 5 M-41 12 L-28 12 M42 2 L29 5 M41 12 L28 12', 4, '#57475f'); MUSEAU('#f6eee6'); } },
  tricolore: { nom: 'Tricolore', corps: ['#fff6ec', '#b9a3bd'], tete: ['#fff6ec', '#bda7c0'], cuisse: '#c2adc4', haut: ['#fff6ec', '#b9a3bd'], bout: ['#fff6ec', '#b9a3bd'], queue: ['#ee9a4c', '#9a5058'], oreilles: [['#ee9a4c', '#a8535a'], ['#4a3b52', '#2a2036']], creux: '#e59aa2', griffe: '#a08ba8', yeux: '#8fdc9a', paupiere: '#8c6a70', nez: '#e07f8c', bouche: '#9c6474',
    dos() { plein('M2 -64 C-4 -40 12 -26 30 -34 C40 -40 36 -58 34 -66Z', '#ee9a4c'); plein('M40 -60 C38 -40 48 -26 62 -24 C76 -22 90 -30 86 -46Z', '#4a3b52'); plein(rond(42, 6, 17, 11, -.2), '#ee9a4c'); },
    face() { plein('M-44 -40 L-3 -40 C-3 -24 -6 -10 -11 4 C-20 12 -34 8 -44 6Z', '#ee9a4c'); plein('M44 -40 L9 -40 C6 -26 8 -12 13 -8 C16 6 30 12 44 6Z', '#4a3b52'); } },
  chartreux: { nom: 'Chartreux', corps: ['#8c99b8', '#525a80'], tete: ['#95a2c0', '#5a6288'], cuisse: '#525a80', haut: ['#8592b2', '#4e567c'], bout: ['#8592b2', '#4e567c'], queue: ['#8592b2', '#4e567c'], oreilles: [['#8592b2', '#4e567c'], ['#8592b2', '#4e567c']], creux: '#c09ab0', griffe: '#3f4668', yeux: '#ffab45', paupiere: '#3f4668', nez: '#474e72', bouche: '#3f4668',
    dos() { plein(rond(12, -48, 36, 10, .1), '#b4c0d8', .55); }, face() { plein(rond(-15, 19, 16, 11), '#b4c0d8', .5); plein(rond(15, 19, 16, 11), '#b4c0d8', .5); } },
  smoking: { nom: 'Noir et blanc', corps: ['#453b5e', '#251d3a'], tete: ['#4a4065', '#291f40'], cuisse: '#251d3a', haut: ['#453b5e', '#251d3a'], bout: ['#fbf5ff', '#a99bc4'], queue: ['#453b5e', '#251d3a'], oreilles: [['#453b5e', '#251d3a'], ['#453b5e', '#251d3a']], creux: '#d08fa8', griffe: '#9486b0', yeux: '#7fe0c0', paupiere: '#a598c6', nez: '#e88a9c', bouche: '#8a6484',
    dos() { plein(rond(16, -49, 32, 8, .1), '#665a88', .6); plein(rond(-26, 2, 22, 26), '#fbf5ff'); },
    face() { plein('M0 -26 C3 -12 5 -4 9 4 C22 6 28 16 22 26 C14 38 -14 38 -22 26 C-28 16 -22 6 -9 4 C-5 -4 -3 -12 0 -26Z', '#fbf5ff'); } },
};
let chatChoisi = 'siamois';
// r : 0 à 2, il respire. q : -1 à 2, le bout de la queue. o : 1, une oreille frémit. y : 0 yeux fermés, 1 devant lui, 2 à gauche, 3 à droite, 4 il bâille. h : la tête, -1 posée pour dormir, 0 droite, 1 ou 2 penchée du côté où il regarde.
const chat = (r, q, o, y, h, qui = chatChoisi) => { const p = CHATS[qui].dort ? [r, 0, 0, 0, -1] : [r, q, o, y, h]; return image(`chat|${qui}|${p}`, 230, 170, 110, 115, () => (CHATS[qui].dort ? chatEnBoule : chatCouche)(CHATS[qui], ...p)); };
function chatCouche(C, r, q, o, y, h) {
  const queue = `M58 -4 C98 -8 ${104 + q * 2} ${22 - q * 3} 74 ${27 - q} C58 30 ${44 + q * 3} ${28 - q * 3} ${34 + q * 6} ${23 - q * 7}`; ombre(4, 10, 88, 26); membre(queue, 14, C.queue);
  if (C.anneaux) { g.save(); g.setLineDash([5, 11]); g.lineDashOffset = -26; g.strokeStyle = C.anneaux; g.lineWidth = 13; g.stroke(chem(queue)); g.restore(); }
  g.save(); g.translate(0, 10); g.scale(1, 1 + r * .03); g.translate(0, -10); forme('M-46 6 C-54 -40 -14 -60 28 -50 C68 -40 80 -8 62 8 C38 20 -30 22 -46 6Z', ...C.corps, -9, -8, C.dos); g.restore();
  ligne('M26 8 C22 -14 40 -24 56 -14', 3, C.cuisse); forme(rond(26, 13, 19, 8.5), ...C.bout, -3, -4);
  for (const [d, e] of [['M-8 0 C-14 12 -28 20 -46 23', 'M-18 13 C-26 18 -35 21 -46 23'], ['M-34 2 C-46 11 -60 16 -78 17', 'M-48 11 C-57 15 -66 17 -78 17']]) { membre(d, 18, C.haut); membre(e, 18, C.bout); } for (const [a, b] of [[-49, 25], [-81, 19]]) ligne(`M${a - 3} ${b - 1} v5 M${a + 3} ${b} v5`, 1.6, C.griffe);
  g.save(); g.translate(-47, h < 0 ? -25 : -36 - (y === 4 ? 3 : 0) - r * .6); g.rotate(h < 0 ? -.17 : y === 4 ? -.02 : [-.09, -.16, .03][h]);
  for (const s of [-1, 1]) { g.save(); g.scale(s, 1); if (o && s > 0) { g.translate(20, -28); g.rotate(.3); g.translate(-20, 28); } forme('M35 -6 C43 -26 45 -46 39 -55 C25 -50 13 -40 7 -28Z', ...C.oreilles[s > 0 ? 1 : 0], -4 * s, -3); plein('M31 -19 C36 -32 37 -41 35 -46 C27 -42 21 -36 17 -30Z', C.creux, .7); g.restore(); }
  forme('M-39 -1 C-39 -23 -21 -34 0 -34 C21 -34 39 -23 39 -1 C39 21 20 32 0 32 C-20 32 -39 21 -39 -1Z', ...C.tete, -6, -5, C.face);
  const e = [0, 0, -3, 3][y] || 0;
  for (const s of [-1, 1]) {
    g.save(); g.scale(s, 1); if (C.touffe) plein(rond(29, -24, 7, 3.4, .75), C.touffe, .85); if (y % 4) plein('M6.5 3 C8 -6 20 -9 25 -2 C24 7 11 10 6.5 3Z', C.yeux); else ligne(y ? 'M8 1 Q16 -5 24 -1' : 'M7 1 Q15 7 24 0', 2.6, C.paupiere); g.restore();
    if (y % 4) { plein(rond(s * 15.5 + e, .2, 3, 5.2), NUIT); plein(rond(s * 15.5 + e - 2.4, -2.6, 1.9), '#ffffff'); } ligne(`M${s * 18} 16 l${s * 25} -4 M${s * 18} 20 l${s * 24} 4`, 1.5, '#fff6e6');
  }
  if (y === 4) { plein(rond(0, 22, 7, 7.5), '#7a2740'); plein(rond(0, 26, 4.6, 3), '#ff8fa8'); }
  plein('M-5 12 C-3 9.5 3 9.5 5 12 L0 17Z', C.nez); if (y !== 4) ligne('M0 17 v2.5 M-6 21 q3.5 3 6 -1.5 q2.5 4.5 6 1.5', 1.7, C.bouche); g.restore();
}
function chatEnBoule(C, r) { // le premier chat du bureau, un roux tigré roulé en boule
  ombre(4, 8, 84, 26); g.save(); g.translate(0, 10); g.scale(1, 1 + r * .03); g.translate(0, -10); forme('M-52 2 C-56 -44 -12 -62 28 -50 C66 -38 78 -6 60 8 C36 18 -34 18 -52 2Z', '#ee9a4c', '#93485a', -9, -8); for (const d of ['M18 -50 C14 -40 14 -34 18 -28', 'M36 -46 C32 -36 32 -30 36 -23', 'M53 -34 C48 -27 48 -21 51 -15']) ligne(d, 5, '#b8603f'); g.restore();
  forme('M62 -2 C74 16 40 26 4 24 C-16 23 -26 14 -14 8 C2 6 34 12 50 2Z', '#ee9a4c', '#93485a', -4, -5); plein('M-24 11 C-30 14 -28 24 -12 23 L-6 10Z', '#fff0dc');
  g.save(); g.translate(0, -r * .5); forme('M-78 -34 L-76 -60 L-58 -47 C-50 -50 -40 -49 -34 -46 L-20 -58 L-19 -30 C-12 -8 -28 6 -48 6 C-70 6 -84 -10 -78 -34Z', '#f7a857', '#a8535a', -6, -5); plein('M-60 -8 C-58 -18 -38 -18 -36 -8 C-36 2 -60 2 -60 -8Z', '#fff0dc');
  for (const q of [-64, -34]) ligne(`M${q - 6} -19 q6 6 12 0`, 2.8, NUIT); ligne('M-50 -13 l2.5 3 l2.5 -3 M-47.5 -10 v3', 2.4, '#8c3a4c'); ligne('M-70 -8 l-16 -2 M-70 -3 l-15 3 M-26 -8 l14 -3', 1.6, '#ffe3c4'); g.restore();
}
// Dans les réglages : une vignette par chat, dessinée une fois. bureau.js donne le chat gardé par le moteur à chaque relevé.
function vignetteChat(qui) {
  const c = document.createElement('canvas'), z = .6 * Math.max(1, devicePixelRatio || 1), av = [g, OX, OY]; c.width = Math.ceil(230 * z); c.height = Math.ceil(158 * z);
  g = c.getContext('2d'); OX = OY = 0; g.scale(z, z); g.translate(108, 109); CHATS[qui].dort ? chatEnBoule(CHATS[qui], 0) : chatCouche(CHATS[qui], 0, 0, 0, 1, 0); [g, OX, OY] = av; return c;
}
function montrerChats(qui) {
  chatChoisi = Object.hasOwn(CHATS, qui || '') ? qui : 'siamois'; const zone = document.getElementById('g-chats');
  if (!zone.children.length) zone.replaceChildren(...Object.entries(CHATS).map(([id, { nom }]) => { const b = document.createElement('button'), t = document.createElement('b'); b.type = 'button'; b.dataset.chat = id; t.textContent = nom; b.append(vignetteChat(id), t); b.addEventListener('click', () => geste('', 'chat', id)); return b; }));
  for (const b of zone.children) b.setAttribute('aria-pressed', b.dataset.chat === chatChoisi);
}
