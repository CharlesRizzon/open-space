'use strict';
// ---------- Des gens, et leur métier ----------
// Dans Taverne, Station, Jardin, Île, Usine, Labo et Planque, les agents travaillent debout, sans PC : l'établi montre ce qu'ils font. Leurs visages ne servent plus qu'au mode Jeu : en Fun, `neons.js` remet les robots de Geek.
// Un habit prend GENS, donne à `tenue` les traits de chacun (`traits`), et ses établis : `etabli` (ce qui est posé, voir `etablisDe`) et `manie` (les bras et l'outil, voir `manieDe`).
// Genres : code, terminal, outil, lit, web, pense, equipe, parle, cafe, attend, et panne, vide. Un établi reçoit la couleur du projet (k), l'image (f, de 0 à 3) et l'avancement (av, de 0 à 1).
const TEINTS = [['#ffd3ad', '#dd9a78'], ['#f2b98c', '#c98560'], ['#c98a5c', '#96593a'], ['#8f5a3c', '#643824'], ['#ffdcc0', '#e0a488']], TIFS = [['#6b3a26', '#43201a'], ['#33232a', '#1c1420'], ['#f2bd52', '#c4822f'], ['#d9612f', '#9c3a24'], ['#a5704a', '#6f4430'], ['#d8d4d0', '#a09ba6']];
const MECHES = { // [devant, derrière]
  court: ['M-62 -8 C-72 -66 -30 -78 8 -76 C54 -74 72 -44 64 0 L52 6 C52 -16 46 -26 36 -34 C6 -22 -30 -24 -46 -30 C-52 -22 -54 -14 -54 -4Z'],
  epis: ['M-60 -10 L-74 -40 L-54 -40 L-56 -70 L-30 -60 L-18 -86 L4 -64 L26 -86 L36 -60 L62 -66 L56 -40 L74 -30 L60 2 L50 0 C50 -18 44 -28 36 -34 C8 -24 -28 -24 -46 -30 C-52 -22 -52 -16 -54 -6Z'],
  carre: ['M-62 -12 C-70 -66 -30 -80 8 -78 C56 -76 76 -40 72 10 C72 34 66 46 52 50 C44 30 50 -4 40 -32 C16 -22 -24 -22 -46 -36 C-52 -26 -54 -16 -54 -6Z', 'M-60 -8 C-80 40 -56 52 -34 50 H56 C76 44 76 10 66 -14Z'],
  chignon: ['M-62 -10 C-70 -64 -30 -76 8 -74 C54 -72 72 -44 64 0 L54 2 C52 -18 44 -30 30 -38 C0 -46 -36 -38 -54 -6Z', rond(26, -72, 22, 18)],
  tresses: ['M-62 -10 C-70 -64 -30 -76 8 -74 C54 -72 72 -44 64 0 L54 2 C52 -20 40 -34 4 -46 C-30 -36 -46 -26 -54 -4Z', 'M-60 -4 C-84 14 -82 34 -72 46 C-80 60 -70 78 -58 84 C-46 74 -44 60 -50 46 C-42 30 -48 10 -60 -4Z M64 -4 C88 14 86 34 76 46 C84 60 74 78 62 84 C50 74 48 60 54 46 C46 30 52 10 64 -4Z'],
};
const traits = (n, meches = Object.keys(MECHES)) => { const t = n(5, 100003), c = n(6, 7919); return { teint: TEINTS[t], tifs: TIFS[(t === 2 || t === 3) && c % 4 === 0 ? 1 : c], meche: meches[n(meches.length, 2003)], barbe: n(3, 9001) === 0 }; }; // des cheveux qui se détachent de la peau
CHAPEAUX.nu = { haut: 82 };
function regard(yeux, miroir) { // les yeux et la bouche ; les mêmes noms que pour les robots
  const N = '#2a1a2e', oeil = (x, h = 10.5) => { plein(rond(x, 0, 7, h), N); plein(rond(x - 2.4, -4, 2.6, 3.4), '#ffffff'); };
  if (yeux === 'croix') { ligne('M-41 -9 l16 16 M-25 -9 l-16 16 M9 -9 l16 16 M25 -9 l-16 16', 5.5, N); ligne('M-19 24 q6 -7 11 0 q5 7 11 0', 4.5, N); return; }
  if (yeux === 'touche') { ligne('M-42 -9 l15 9 l-15 9 M26 -9 l-15 9 l15 9', 5.5, N); plein(rond(-8, 23, 6, 7), '#8a3040'); return; }
  if (/fermes|dort|clin|eteint/.test(yeux)) { ligne('M-42 0 q9 8 18 0 M8 0 q9 8 18 0', 5, N); yeux === 'clin' ? ligne('M-16 22 q8 6 15 0', 4, '#8a3a3a') : plein(rond(-8, 23, 4.5, 5), '#8a3a3a'); return; }
  if (yeux === 'content') { ligne('M-43 4 q10 -15 20 0 M8 4 q10 -15 20 0', 5.5, N); plein('M-24 16 H8 Q4 34 -8 34 Q-20 34 -24 16Z', '#8a3040'); plein('M-18 17 H2 L0 22 H-16Z', '#ffffff'); return; }
  oeil(-33); oeil(17); if (yeux === 'agace') { ligne('M-46 -22 L-25 -15 M31 -22 L10 -15', 5, N); ligne('M-19 26 q10 -8 20 0', 4.5, '#8a3a3a'); } else if (yeux === 'question') { ligne('M-43 -22 q9 -7 17 -2 M8 -24 q9 -5 17 2', 4, N); plein(rond(-8, 24, 6, 7), '#8a3040'); } else ligne('M-19 21 q10 9 20 1', 4.5, '#8a3a3a');
}
function visage(l, yeux, miroir) { // trois quarts, regard vers la gauche, centre en 0,0
  const [c, o] = l.teint, [m, n] = l.tifs, M = MECHES[l.meche]; if (M[1]) forme(M[1], m, n, -7, -6);
  forme(rond(64, 4, 10, 14), c, o, -3, -3); forme('M-58 -8 C-62 -58 62 -60 62 -8 C64 34 42 56 2 56 C-36 56 -58 34 -58 -8Z', c, o, -9, -7); for (const x of [-44, 32]) plein(rond(x, 17, 10, 6), '#ff7a6a', .38);
  if (l.barbe && HABIT.barbus && /court|epis/.test(l.meche)) forme('M-58 4 C-60 42 -40 72 0 76 C44 72 64 42 62 2 C54 14 40 12 26 11 C10 5 -26 5 -36 11 C-46 13 -54 12 -58 4Z', m, n, -7, -6);
  regard(yeux, miroir); forme(M[0], m, n, -7, -6);
}
function nuque(l) { const [m, n] = l.tifs, M = l.meche; for (const x of [-60, 68]) forme(rond(x, 4, 10, 14), ...l.teint, -3, -3); forme(rr(-26, 24, 60, 40, 16), ...l.teint, -5, -4); if (M === 'tresses') forme(MECHES.tresses[1], m, n, -7, -6); forme(M === 'carre' ? 'M-58 0 C-66 -76 72 -78 68 0 C72 40 60 54 4 54 C-46 54 -62 40 -58 0Z' : 'M-58 -6 C-64 -74 70 -76 66 -6 C64 30 44 46 4 46 C-34 46 -56 30 -58 -6Z', m, n, -9, -7); ligne('M4 -52 C-14 -50 -30 -40 -36 -20 M8 -52 C24 -50 40 -38 44 -18 M6 -50 C2 -34 2 -18 6 -2 M-20 12 q4 10 12 14 M34 12 q-4 10 -12 14', 4, n); if (M === 'chignon') forme(rond(6, -44, 26, 22), m, n, -5, -5); }
function auPosteGens(l, mode, att) { // debout devant son établi, les pieds en 0,0
  ombre(2, 2, 58, 19); for (const x of [20, -20]) { membre(`M${x} -56 V-14`, 34, l.jean); g.save(); g.translate(x - 1, -5); g.scale(1.45, 1.45); basket(0, 0, l); g.restore(); }
  g.save(); g.translate(1, -14); g.scale(1.14, 1.08); buste(l); g.restore(); g.translate(2, -188); att ? poseAttend(l, mode) : tete(l, mode === 'travail' ? 'ouverts' : /vise|lance/.test(mode) ? 'content' : mode, null, true);
  if (mode === 'vise') { membre('M48 64 Q98 50 100 14', 25, l.pull); main(100, 0, l, 13); } else if (mode === 'lance') { membre('M48 64 Q104 20 80 -28', 25, l.pull); main(76, -40, l, 13); }
}
const rien = () => image('rien', 4, 4, 2, 2, () => {});
const GENS = { gens: true, auPoste: auPosteGens, siege: rien, table: rien, moniteur: rien,
  tete(l, yeux, tourne, miroir) { g.save(); g.scale(.94, .94); CHAPEAUX[l.coiffe]?.derriere?.(l); g.save(); g.translate(tourne ? -3 : 1, tourne ? 7 : 4); visage(l, yeux, miroir); g.restore(); coiffeDevant(l); g.restore(); },
  teteDos(l) { g.save(); g.scale(.94, .94); CHAPEAUX[l.coiffe]?.derriere?.(l, true); nuque(l); coiffeDevant(l, true); g.restore(); } };
const GARDIEN = { ...GARDE, id: 'gardien', peau: TEINTS[0], teint: TEINTS[0], tifs: TIFS[0], meche: 'court', vif: '#5b6aad' };

// ---------- Les établis ----------
const etablisDe = (nom, socle, POSTES, autres) => (genre, k, f, m, av) => { const n = POSTES[genre] ? genre : autres[genre] || 'code'; return image(`etabli${nom}|${n}|${k}|${f}|${m}|${av}`, 540, 520, 280, 340, () => { socle(k, n !== 'vide' && n !== 'panne', n); POSTES[n](k, f, av, m); }); };
// Les bras de celui qui travaille, et ce qu'il tient. Un geste (f, l) donne ses deux mains, l'outil dessous et l'outil dessus. Sans geste, il a les mains posées (`brasClavier`).
const manieDe = (GESTES, autres) => (genre, l, f) => { const G = GESTES[genre] || GESTES[autres[genre]]; return G && image(`manie|${l.id}|${genre}|${f}`, 330, 330, 220, 280, () => {
  const { a, b, sous, sur } = G(f, l); sous?.(); if (b) membre(`M38 -110 Q${b[0] + 52} ${b[1] + 4} ${b[0]} ${b[1]}`, 27, l.pull); if (a) membre(`M-46 -114 Q${(a[0] - 46) / 2 - 8} ${Math.max(a[1], -114) - 6} ${a[0]} ${a[1]}`, 27, l.pull); sur?.(); for (const q of [b, a]) if (q) forme(rond(q[0], q[1], 14, 12, -.1), ...l.peau, -4, -3);
}); };
const tube = (x, y, z0, z1, r, [c, o, q]) => { const [a, b] = P(x, y, z0), [, h] = P(x, y, z1), R = r * AX * 1.414, S = r * AY * 1.414; forme(`M${a - R} ${h} V${b} A${R} ${S} 0 0 0 ${a + R} ${b} V${h}Z`, o, q, -R * .5, 0); forme(rond(a, h, R, S), c, melange(c, o, .5), -2, -2); };
const disque = (x, y, z, r, k, o) => { const [a, b] = P(x, y, z); return forme(rond(a, b, r * AX * 1.414, r * AY * 1.414), k, o, -3, -2); };
const rondin = (x0, x1, y, z, r, [c, o, bout]) => { const A = P(x0, y, z), B = P(x1, y, z), w = r * U * 2, d = `M${A[0]} ${A[1]} L${B[0]} ${B[1]}`; g.save(); g.lineCap = 'butt'; for (const [q, e, k] of [[0, w, o], [-w * .16, w * .62, c]]) { g.lineWidth = e; g.strokeStyle = ton(k); g.save(); g.translate(q * .4, q); g.stroke(new Path2D(d)); g.restore(); } g.restore(); plan('Y', x1, y, z, () => { plein(rond(0, 0, w / 2, w / 2), bout); ligne(rond(0, 0, w * .28), 1.8, o); }); }; // couché, dans le sens de x
function treteaux(x0, x1, y0, y1, z, pieds, dessus, e = .1, z0 = .06) { for (const y of [y0 + .05, y1 - .05 - e]) for (const x of [x0 + .05, x1 - .05 - e]) boite(x, x + e, y, y + e, z0, z, ...pieds, 3); boite(x0, x1, y0, y1, z, z + .09, ...dessus, 5); }
function estrade(z, faces, dessus, joint, k, vif, lumineux) { // ce qui porte l'établi, un liseré à la couleur du projet
  auSol(-1, 1.28, .6, 1.66, 14); boite(-1, 1.18, .62, 1.42, 0, z, ...faces, 7); plein(chemin([P(-.94, .68, z), P(1.12, .68, z), P(1.12, 1.36, z), P(-.94, 1.36, z)], 7), dessus); for (const x of [-.42, .09, .6]) ligne(trace([[x, .7, z], [x, 1.34, z]]), 2, joint);
  const b = trace([[-.94, 1.42, z * .58], [1.13, 1.42, z * .58], [1.18, 1.37, z * .58], [1.18, .68, z * .58]]); (lumineux || HABIT.da) && vif ? neon(b, k, 4.5, .8) : ligne(b, 4.5, vif ? k : melange(k, faces[1], .55)); }
const bouffeeNoire = (x, y, z, f) => { for (const [u, v, r] of [[-4, -16, 14], [12, -42, 20], [-8, -72, 25], [10, -106, 20]]) { const [a, b] = P(x, y, z); forme(rond(a + u + f % 2 * 3, b + v, r), '#8d8a98', '#5f5c70', -6, -5); } };
const parchemin = (x, y, z, w, h, k, traits_ = 4) => plan('SOL', x, y, z, () => { plein(rr(3, 3, w, h, 2), '#000000', .18); plein(rr(0, 0, w, h, 2), '#f7e8c6'); for (let j = 0; j < traits_; j++) ligne(`M7 ${8 + j * (h - 12) / traits_} h${w - 16 - j * 11 % 17}`, 2.4, j % 3 ? '#a58c66' : k); });
const livre = (x, y, z, k) => { boite(x - .32, x + .34, y - .15, y + .17, z, z + .035, melange(k, '#2a140c', .25), melange(k, '#2a140c', .5), melange(k, '#2a140c', .6), 3); plan('SOL', x - .3, y - .13, z + .04, () => { plein(rr(0, 0, 37, 35, 2), '#fbf0d6'); plein(rr(39, 0, 37, 35, 2), '#f1e2be'); for (let j = 0; j < 5; j++) for (const u of [5, 44]) ligne(`M${u} ${5 + j * 6} h${26 - (j * 7 + u) % 11}`, 2, j ? '#a58c66' : k); }); };
const balise = (x, y, z, f, k = '#ffe07a') => { const [a, b] = P(x, y, z); lueur(a, b - 14, f % 2 ? 78 : 56, '#ffd75a', .7); forme(`M${a - 18} ${b} V${b - 18} Q${a} ${b - 44} ${a + 18} ${b - 18} V${b} Q${a} ${b + 9} ${a - 18} ${b}Z`, k, '#d99a2a', -7, -4); plein(rond(a - 6, b - 18, 4, 8, .3), '#ffffff', .85); };
