'use strict';
// ---------- Ceux qui t'attendent ----------
// Chaque blocage a sa pose, son visage et son écran, lisibles sans le mouvement. Tout est dessiné par-dessus l'agent et son écran, donc pareil dans tous les thèmes.
// question : la main levée. accord : une feuille à cocher. plan : un plan déroulé. panne : affalé, des croix à la place des yeux. coupe : affalé, le visage éteint.
const PATIENCE = [10, 30].map(m => m * 60000); // il s'impatiente, puis il s'endort, au moment du rappel (RAPPEL, dans moteur/socle/src/annonces.rs)
const PANNE = { fond: '#c22c3d', lueur: 'rgba(235,60,80,.55)', texte: '#ffffff', doux: '#ffe3e6', rail: 'rgba(255,255,255,.3)', halo: '#8f1f33' }, APPEL = { fond: JAUNE, lueur: 'rgba(255,200,60,.55)', texte: '#2a1a10', doux: '#5c3a08', rail: 'rgba(42,26,16,.22)' }, ROUGE = '#ff5468'; // les couleurs de leur bulle
const enPanne = d => d.etat === 'attend' && (d.signal === 'panne' || d.signal === 'coupe');
const patience = (d, now) => d.etat !== 'attend' || enPanne(d) || !d.depuis ? 0 : PATIENCE.filter(m => now - d.depuis >= m).length;
const SOMMEIL = 15 * 60000, ronfle = (d, fini, now) => !fini || now - d.depuis >= SOMMEIL; // « Zzz » en zone AFK : tout de suite pour un absent, après 15 minutes pour celui qui a fini ou qui attend
const poseSignal = (d, now, miroir) => [d.signal || 'question', patience(d, now), miroir ? 'm' : ''].join('|');

// Les visages. E : un trait lumineux sur l'écran du visage ; m : l'image sera retournée, le « ? » est donc dessiné à l'envers.
const POINT = 'M-14 -14 C-14 -32 14 -32 14 -14 C14 -4 0 -3 0 7', COULEURS = { eteint: '#7c5d78', croix: ROUGE }; // sinon, jaune
const VISAGES = {
  question(E, m) { g.save(); g.translate(-1, 2); if (m) g.scale(-1, 1); E(POINT, 9); E('M0 20 v.1', 11); g.restore(); },
  calme(E) { E('M-28 -13 v15 M26 -13 v15', 10); E('M-9 16 q8 6 16 0', 5); },
  agace(E) { E('M-40 -17 L-17 -9 M38 -17 L15 -9', 6.5); E('M-27 -1 v5 M25 -1 v5', 10); E('M-11 20 q10 -8 20 0', 5); },
  dort(E) { E('M-37 0 q10 8 20 0 M15 0 q10 8 20 0', 6); E(rond(-1, 19, 4, 4), 4); },
  croix(E) { E('M-37 -14 l18 18 M-19 -14 l-18 18 M17 -14 l18 18 M35 -14 l-18 18', 6.5); E('M-13 20 q6 -7 12 0 q6 7 12 0', 5); },
  eteint() { ligne('M-9 -9 a13 13 0 1 0 16 0 M-1 -16 v13', 4.5, COULEURS.eteint); },
};

// Ce qu'il tend, tenu au bout du bras droit : l'origine est sa main.
function feuille(L, H, fond, ombre) { forme(rr(-L / 2, -H, L, H, 5), fond, ombre, -4, -4); }
const OBJETS = {
  accord() { feuille(58, 76, '#fffdf4', '#cfc5b0'); for (const [y, l] of [[-64, 36], [-54, 28]]) ligne(`M-20 ${y} h${l}`, 4, '#a49a88'); for (const x of [-22, 3]) plein(rr(x, -42, 19, 19, 4), '#fff'); ligne(rr(-22, -42, 19, 19, 4), 3, '#2c9a5b'); ligne('M-17 -33 l4 5 l7 -9', 4, '#2c9a5b'); ligne(rr(3, -42, 19, 19, 4), 3, '#c8404f'); ligne('M8.500 -36.500 l8 8 M16.500 -36.500 l-8 8', 4, '#c8404f'); },
  plan() { feuille(84, 72, '#2f6fd0', '#1f4c9c'); ligne('M-32 -56 h20 v18 h-20 z M10 -60 h22 v14 h-22 z M8 -28 h24 v14 h-24 z M-12 -47 h22 M-22 -38 v17 h30', 3.4, '#eaf4ff'); for (const y of [-74, -2]) forme(rr(-47, y - 5, 94, 11, 5.5), '#f3f8ff', '#a9bfe0', -2, -4); },
};
// La tête et le bras de celui qui attend, sur le buste d'auBureau : l'origine est le centre du visage.
function poseAttend(l, mode) {
  const [signal, n, m] = mode.split('|'), dort = n === '2', C = l.pull; if (signal === 'panne' || signal === 'coupe') return; // sa tête est sur le bureau, devant lui
  g.save(); if (dort) { g.translate(-8, 10); g.rotate(-.17); } tete(l, dort ? 'dort' : n === '1' ? 'agace' : signal === 'question' ? 'question' : 'calme', '#c9922a', false, m); g.restore();
  const x = dort ? 92 : 96, y = dort ? 34 : 6, objet = OBJETS[signal];
  membre(`M48 64 Q${x} ${dort ? 78 : 56} ${x} ${y + 12}`, 25, C);
  if (objet) { g.save(); g.translate(x - 2, y + 4); g.rotate(dort ? .5 : .07); objet(); g.restore(); main(x, y, l, 13); return; }
  main(x + 1, y, l, 13); for (const [a, b] of dort ? [[12, 4], [15, 12], [10, 18]] : [[-9, -17], [1, -21], [12, -16]]) membre(`M${x + 1} ${y - 2} L${x + 1 + a} ${y + b}`, 8, l.peau);
}
// En panne : effondré sur son clavier, un bras de chaque côté. Posé après la table, comme les bras de ceux qui tapent.
const effondre = (l, signal) => image(`eff|${l.id}|${signal}`, 330, 330, 165, 270, () => {
  const [x, y] = relatif(-.05, .8, ZB);
  membre(`M-46 -108 Q${x - 74} ${y - 58} ${x - 62} ${y - 6}`, 27, l.pull); membre(`M40 -108 Q${x + 104} ${y - 40} ${x + 76} ${y - 4}`, 27, l.pull); for (const c of [-62, 78]) forme(rond(x + c, y - 2, 15, 11, .1), ...l.peau, -4, -3);
  g.translate(x + 26, y - 66); g.rotate(-.2); tete(l, signal === 'coupe' ? 'eteint' : 'croix', signal === 'coupe' ? null : '#c22c3d');
});

// L'écran du poste, par-dessus celui du thème : même face, même place (voir `moniteur`, dans dessin.js).
const ICONES_SIGNAL = { question: 'M-12 -8 C-12 -24 12 -24 12 -8 C12 1 0 1 0 9 M0 18 v.1', accord: 'M-18 -16 h36 v32 h-36 z M-9 0 l6 7 l12 -14', plan: 'M-20 -14 h14 v11 h-14 z M6 -14 h14 v11 h-14 z M6 5 h14 v11 h-14 z M-6 -8 h12 M-13 -3 v14 h19', panne: 'M0 -18 L21 16 H-21 Z M0 -6 v9 M0 10 v.1', coupe: 'M-10 -10 a15 15 0 1 0 20 0 M0 -18 v15' };
const ecranSignal = (signal, miroir) => image(`ecranSignal|${signal}|${miroir}`, 260, 230, 239, 226, () => plan('X', -.05, 1.222, ZB + .475, () => {
  const rouge = signal === 'panne' || signal === 'coupe', k = signal === 'coupe' ? '#d0405a' : rouge ? '#ffd9dd' : '#4a2f00', L = 104, H = 65;
  plein(rr(-L / 2 / KX * .955, -H / 2, L / KX * .955, H, 4), signal === 'coupe' ? '#16101f' : rouge ? '#a3202f' : JAUNE); if (miroir) g.scale(-1, 1);
  if (signal === 'panne') { ligne('M26 -32 L14 -12 L30 2 L18 32 M14 -12 L-4 -30 M30 2 L56 -6 M18 32 L4 14', 2.2, '#ffb3bb'); g.translate(-22, 0); g.scale(.82, .82); }
  ligne(ICONES_SIGNAL[signal], 6.5, k);
}));
