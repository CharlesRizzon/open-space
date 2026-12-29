'use strict';
// ---------- Mode Jeu : les maîtres, le but de l'équipement ----------
// Un maître flotte au-dessus de la clairière. Chaque coup final le blesse : spores du résultat × force de l'équipe. L'équipement donne la force, de 1 à 7.
// La force est figée au moment de la validation (exploits.degats, dans suivi.rs). Tout le reste se recalcule : quel maître est là, sa vie, le butin déjà gagné.
// Les quatre maîtres reviennent ensuite, trois fois plus solides, avec un butin doublé.
const MAITRES = [
  { cle: 'ancien', nom: 'Truffe ancestrale', vie: 300, butin: 60 }, { cle: 'braise', nom: 'Bolet de braise', vie: 900, butin: 120 },
  { cle: 'givre', nom: 'Morille des glaces', vie: 2400, butin: 240 }, { cle: 'reine', nom: 'Reine amanite', vie: 6000, butin: 500 },
], FORCE_MAX = 7, RANGS_MAITRE = ['', ' II', ' III', ' IV', ' V'];
const forceDe = p => 1 + equipementDe(p).acquis.reduce((t, n) => t + n - 1, 0);
function etatMaitre(degats) { // { i, tour, nom, vie, reste, butin, vaincus, gagne }
  let reste = degats, gagne = 0; for (let vaincus = 0; ; vaincus++) { const i = vaincus % 4, tour = Math.floor(vaincus / 4), m = MAITRES[i], vie = m.vie * 3 ** tour, butin = m.butin * 2 ** tour; if (reste < vie) return { i, tour, cle: m.cle, nom: m.nom + (RANGS_MAITRE[tour] ?? ` ${tour + 1}`), vie, reste: vie - reste, butin, vaincus, gagne }; reste -= vie; gagne += butin; }
}
let maitreLa = null, degatsVus = null, coupMaitre = null, departCoup = null; // coupMaitre : le coup qui vole vers lui, { n, de, avant : le maître touché, t }
function suivreMaitre(degats) {
  const m = etatMaitre(degats); if (degatsVus !== null && degats > degatsVus && enJeu()) coupMaitre = { n: degats - degatsVus, de: departCoup, avant: coupMaitre?.avant || maitreLa, vaincu: m.vaincus > maitreLa.vaincus, t: null };
  degatsVus = degats; maitreLa = m; departCoup = null; return m;
}

// ---------- Son dessin ----------
const TEINTES_MAITRE = { braise: ['#c2452f', '#4f1526', '#ff8a3a', '#ffd98a'], givre: ['#5a9ff0', '#22307c', '#8fe4ff', '#eaf6ff'], reine: ['#d84a9c', '#5f1f63', '#ff6ab8', '#ffe3f2'], ancien: ['#4b4470', '#1c1838', '#63f2a0', '#d6ffd9'] };
// Pied en 0,0 ; 390 de large, 420 de haut. o : { nu : sans ombre ni halo, touche : il encaisse }.
function dessinerMaitre(q, o = {}) {
  const [c, s, k, p] = TEINTES_MAITRE[q]; if (!o.nu) { ombre(0, 8, 190, 48, .9); eclaire(0, -150, 330, k, .32); }
  if (q === 'braise') for (const [x, h, i] of [[-120, 120, 0], [120, 130, 1], [-46, 150, 3], [60, 170, 2]]) flamme(x, -268, 74, h, 2, i);
  if (q === 'givre') for (const [x, y, h, w] of [[-166, -4, 130, 26], [168, 0, 150, 28], [-196, 8, 70, 18], [200, 12, 76, 18]]) eclat(x, y, h, w, k);
  // racines qui servent de bras
  for (const m of [-1, 1]) { membre(`M${m * 88} -92 Q${m * 176} -104 ${m * 182} -40`, 34, ['#d9cdfb', '#7565b5']); for (const [a, b] of [[-20, 24], [2, 32], [22, 22]]) membre(`M${m * 182} -40 L${m * 182 + a} ${-40 + b}`, 13, ['#d9cdfb', '#7565b5']); }
  forme('M-92 0 C-124 -70 -92 -122 -80 -150 H84 C94 -124 124 -66 92 0 Q50 26 0 24 Q-52 26 -92 0Z', '#d9cdfb', '#7565b5', -22, -10);
  forme(rr(-82, -126, 164, 100, 36), '#0d0a2a', '#080618', -3, -3);
  if (o.touche) { vif('M-58 -98 l28 18 l-28 18 M58 -98 l-28 18 l28 18', k, 10, 1); vif(rond(0, -48, 11, 9), k, 6, 1); }
  else { vif('M-66 -104 L-20 -82 L-54 -70Z M66 -104 L20 -82 L54 -70Z', k, 8, 1); vif('M-52 -44 l13 -11 l13 11 l13 -11 l13 11 l13 -11 l13 11 l13 -11 l13 11', k, 6.5, 1); }
  forme('M-140 -138 Q0 -84 144 -138 Q90 -172 0 -172 Q-90 -172 -140 -138Z', '#a48fe0', '#5b4aa6', -6, -6); for (let i = -6; i <= 6; i++) ligne(`M${i * 20} ${-116 + Math.abs(i) * 2.6} L${i * 13} -160`, 3.4, '#5b4aa6');
  if (q === 'givre') { forme('M-128 -140 C-150 -230 -86 -400 2 -414 C92 -400 152 -230 132 -140 Q70 -166 2 -160 Q-74 -166 -128 -140Z', c, s, -24, -14); for (const [x, y, r] of [[-62, -200, 24], [0, -190, 26], [64, -200, 24], [-34, -250, 24], [34, -252, 24], [-60, -296, 18], [0, -306, 22], [58, -298, 18], [-24, -354, 15], [26, -354, 15]]) forme(rond(x, y, r, r * 1.22), '#22307c', '#141d52', 4, 5); vif('M-124 -140 Q-72 -164 2 -158 Q72 -164 128 -140', k, 5, 1); dans(0, -404, () => eclat(0, 6, 86, 18, '#bff1ff')); }
  else if (q === 'ancien') { forme('M-158 -146 C-190 -230 -132 -322 -40 -330 C30 -352 140 -318 162 -232 C178 -190 170 -160 156 -142 Q70 -168 0 -162 Q-80 -168 -158 -146Z', c, s, -26, -18); for (const [x, y, a, b] of [[-96, -238, 34, 24], [-14, -286, 40, 22], [84, -256, 38, 26], [20, -210, 30, 18], [-60, -186, 22, 12], [122, -190, 20, 13]]) forme(rond(x, y, a, b), '#5d5488', '#2a2450', -6, -5); for (const d of ['M-120 -200 l18 -22 l20 16 l14 -26', 'M-30 -240 l0 -26 l24 0 l0 26 M-18 -240 v-34', 'M60 -204 l20 -20 l22 18 l18 -24', 'M34 -300 a16 13 0 1 0 .1 0']) vif(d, k, 5, 1); for (const [x, y, w] of [[-120, -300, 40], [104, -308, 46], [0, -334, 52]]) forme(`M${x - w} ${y + 16} Q${x} ${y - 24} ${x + w} ${y + 16} Q${x} ${y + 30} ${x - w} ${y + 16}Z`, '#2fa58a', '#17595e', -5, -5); }
  else { forme('M-192 -140 C-196 -258 -104 -314 2 -314 C112 -314 200 -254 194 -140 Q130 -164 2 -156 Q-126 -164 -192 -140Z', c, s, -30, -20); plein('M-134 -230 Q-96 -288 -24 -298 Q-90 -264 -134 -230Z', '#fff', .26);
    for (const [x, y, r] of [[-108, -204, 26], [-6, -258, 32], [112, -206, 26], [18, -188, 17], [-52, -178, 13], [70, -266, 14], [152, -168, 11]]) { eclaire(x, y, r * 2.3, k, .5); plein(rond(x, y, r, r * .76), p); if (q === 'braise') plein(rond(x, y, r * .56, r * .42), k); }
    if (q === 'braise') for (const d of ['M-150 -170 l24 -14 l-6 -24 l26 -18', 'M50 -300 l-10 34 l26 18 l-14 30', 'M160 -190 l-26 -10 l8 -26']) vif(d, '#ffd98a', 5, 1); vif('M-186 -138 Q-124 -162 2 -154 Q126 -162 188 -138', k, 5.5, 1); }
  if (q === 'reine') { dans(0, -262, () => { g.scale(1.55, 1.55); forme('M-44 0 L-54 -52 L-24 -28 L2 -70 L28 -28 L58 -52 L48 0 Q2 -14 -44 0Z', '#ffe39a', '#b27a2c', -6, -5); for (const [x, y] of [[-54, -54], [2, -73], [58, -54]]) { eclaire(x, y, 18, k, .9); plein(rond(x, y, 6.5), '#fff'); } plein(rond(2, -22, 8), k); }); for (const [x, y, z] of [[-196, 6, .5], [206, 10, .56]]) dans(x, y, () => { g.scale(z, z); champi_('rose', 'colere', { nu: true }); }); }
}
const PEAU_MAITRE = () => CLAIR ? { ...JOUR, ...CHAIR } : null;
const imageMaitre = (q, touche, s) => image(['vifmaitre', q, +touche, s].join('|'), 640 * s, 800 * s, 320 * s, 560 * s, () => repeint(PEAU_MAITRE(), () => { // son îlot, puis lui
  g.scale(s, s); forme('M-236 6 L-206 60 L-150 82 L-112 132 L-60 116 L-16 176 L40 118 L96 140 L140 84 L204 62 L238 4Z', '#4a3780', '#1f1845', -20, -8); for (const d of ['M-150 50 l30 20 M-60 70 l24 30 M60 66 l30 22 M130 40 l24 14']) ligne(d, 6, '#5b4aa6');
  forme(rond(0, 4, 240, 58), '#1b5450', '#3a2a63', -6, -5); vif('M-170 14 l34 -10 l26 14 l30 -8 M60 34 l30 -12 l28 10 l34 -14', TEINTES_MAITRE[q][2], 4, .9); dessinerMaitre(q, { touche });
}));
// Il flotte à droite du fond, au-dessus des arches : il ne cache personne, et rétrécit quand la place manque.
function placeMaitre() {
  const x0 = NX * AX * .72, bord = y => y * AY / AX, ligne_ = bord(x0) - 560, s = Math.round(Math.max(.4, Math.min(1.35, (hautVue() + ligne_ - 20) / 600)) * 20) / 20; return { x: Math.max(x0, (arbre?.age > 3 ? 330 : 240) + 250 * s), y: ligne_ - 176 * s, s };
}
const surMaitre = (x, y) => { const m = placeMaitre(); return Math.abs(x - m.x) < 200 * m.s && y < m.y + 120 * m.s && y > m.y - 400 * m.s; };
const VOL = 700, CHOC = 900, TOMBE = 1500; // la comète vole, il encaisse, puis il tombe s'il est vaincu
function objetMaitre(t) {
  const p = placeMaitre(), c = coupMaitre, m = c?.avant || maitreLa; if (!m) return; if (c) c.t ??= vrai; const e = c ? vrai - c.t : 0, touche = !!c && e > VOL && e < VOL + CHOC, chute = c?.vaincu ? Math.max(0, Math.min(1, (e - VOL - CHOC) / TOMBE)) : 0, flotte_ = CALME ? 0 : Math.round(Math.sin(t / 1100) * 9);
  const v = voile; voile = v * (1 - chute); pose(imageMaitre(m.cle, touche || chute > 0, p.s), p.x + (touche && !CALME ? Math.sin(e / 28) * 9 : 0), p.y + flotte_ + chute * 90); voile = v;
  if (!c) return; const but = [p.x - 40 * p.s, p.y - 210 * p.s], de = c.de || pos(forme_.camp.x, forme_.camp.y), courbe = q => [de[0] + (but[0] - de[0]) * q, de[1] + (but[1] - de[1]) * q - Math.sin(q * Math.PI) * 170];
  if (e < VOL) for (let i = 0; i < 12; i++) { const q = e / VOL - i * .035; if (q < 0) continue; voile = v * (1 - i / 13); pose(imageSpore(i < 2 ? 5 : i < 6 ? 3 : 2), ...courbe(q)); }
  else if (e < VOL + CHOC || chute) for (let i = 0; i < 14; i++) { const q = i * .449, r = 40 + (e - VOL) * (chute ? .16 : .2); voile = v * Math.max(0, 1 - (e - VOL) / (CHOC + (chute ? TOMBE : 0))); pose(imageSpore(chute ? 4 : 3), but[0] + Math.cos(q) * r, but[1] + Math.sin(q) * r * .8); } voile = v;
}
function texteMaitre() { // sa vie, sous son îlot, et ce qu'il vient de perdre
  const p = placeMaitre(), c = coupMaitre, e = c?.t ? vrai - c.t : 0, m = c ? c.avant : maitreLa; if (!m) return;
  if (c && e > VOL) { const q = Math.min(1, (e - VOL) / (c.vaincu ? 2600 : 1700)); flotte('−' + nombre(c.n), p.x - 60 * p.s, p.y - 300 * p.s, q, '#ff8fa8'); if (c.vaincu) { flotte(m.nom + ' : vaincu !', p.x, p.y - 160 * p.s, q, DORE); flotte(`+${m.butin} spores`, p.x, p.y - 160 * p.s + 26 / Math.max(K, .2), q, DORE); } if (q === 1) coupMaitre = null; }
}
const vieMaitre = () => { const p = placeMaitre(), c = coupMaitre, choc = c?.t && vrai - c.t > VOL, m = !c ? maitreLa : choc ? { ...c.avant, reste: c.vaincu ? 0 : maitreLa.reste } : c.avant; if (m) afficherVie(m.nom, { pv: m.reste, total: m.vie }, lisere(TEINTES_MAITRE[m.cle][2]), p.x, p.y + 60 * p.s); };

// ---------- L'onglet « Maître » de l'Atelier ----------
const portraitMaitre = (q, w, h, e, cle = '') => imageDe(['maitre', cle, q, w].join(), w, h, (W, H) => { g.translate(W / 2, H - (cle ? 40 : 90)); if (!cle) ombre(0, 4, 190, 44, .7); repeint(PEAU_MAITRE(), () => dessinerMaitre(q, { nu: true })); }, e);
const jauge = (part, texte, k) => { const j = elt('div', 'at-jauge', elt('i')); j.style.setProperty('--part', Math.max(0, Math.min(100, part)) + '%'); if (k) j.style.setProperty('--k', k); j.setAttribute('role', 'img'); j.setAttribute('aria-label', texte); return j; };
const barreForce = f => { const b = elt('span', 'at-force', ...Array.from({ length: FORCE_MAX }, (_, i) => elt('i', i < f ? 'la' : ''))); b.setAttribute('role', 'img'); b.setAttribute('aria-label', `Force ${f} sur ${FORCE_MAX}`); return b; };
const coupsPour = (reste, f) => Math.ceil(reste / (40 * f)), coupsFinals = n => n > 1 ? `${nombre(n)} coups finals` : '1 coup final';
function dessinerMaitres(bouton_, l) {
  const m = maitreLa || etatMaitre(0), k = TEINTES_MAITRE[m.cle][2];
  const grand = elt('div', 'at-heros', elt('b', '', m.nom), elt('p', '', `Butin : ${m.butin} spores`), img('', portraitMaitre(m.cle, 250, 270, .42), 250, 270), jauge(m.reste / m.vie * 100, `Vie : ${m.reste} sur ${m.vie}`, k), elt('p', '', `${nombre(m.reste)} points de vie sur ${nombre(m.vie)}`));
  const regle = elt('div', 'at-regle', elt('b', '', 'Dégâts = spores du coup final × force de l’équipe'), elt('p', '', 'Chaque pièce achetée ajoute 1 force. Une équipe tout équipée frappe donc sept fois plus fort.'));
  const eq = elt('ul', 'at-forces', ...l.map(p => { const f = forceDe(p), n = coupsPour(m.reste, f), b = bouton_('equiper|' + p, f < FORCE_MAX ? 'at-aller' : 'at-aller plein', f < FORCE_MAX ? 'Équiper' : 'Voir'); b.setAttribute('aria-label', `${b.textContent} l’équipe ${p}`); const li = elt('li', '', elt('b', '', p), barreForce(f), elt('span', '', `Force ${f}`), elt('small', '', `${40 * f} dégâts par résultat moyen · ${coupsFinals(n)} pour l’abattre`), b); li.style.setProperty('--projet', nuance(teinte(p))); return li; }));
  const suite = elt('ul', 'at-maitres', ...MAITRES.map((x, i) => { const n = Math.floor(m.vaincus / 4) + (i < m.vaincus % 4), ici = i === m.i, v = x.vie * 3 ** (m.tour + (i < m.i)); return elt('li', ici ? 'porte' : n ? '' : 'cache', img('', portraitMaitre(x.cle, 120, 100, .2, 'petit'), 120, 100), elt('b', '', x.nom), elt('small', '', ici ? '✓ Face à toi' : n ? `Vaincu${x.cle === 'givre' || x.cle === 'ancien' || x.cle === 'reine' ? 'e' : ''}${n > 1 ? ` ${n} fois` : ''}` : `${nombre(v)} points de vie`)); }));
  return elt('div', 'at-deux', grand, elt('div', 'at-clairiere', regle, elt('section', '', elt('h3', '', 'La force de tes équipes'), l.length ? eq : elt('p', 'at-vide', 'Lance une première quête pour former une équipe.')), elt('section', '', elt('h3', '', 'Les quatre maîtres'), suite)));
}
function ouvrirMaitre() { ouvrirSur('maitre'); }
