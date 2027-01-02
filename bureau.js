'use strict';
// ---------- Monde ----------
// Sol en unités : x part vers le bas à droite, y vers le bas à gauche. Mur gauche en x=0, mur droit en y=0.
const DEMO = new URLSearchParams(location.search).has('demo');
const CALME = matchMedia('(prefers-reduced-motion: reduce)').matches;
const ECART = .6;
const PAS = 2.5, PORTE = .15, HM = 3.3, RANGS = [1.35, 4.25];
let NX = 0, NY = 0, COULOIR = 3.3, ALLEE = 3.65, AFK = { x: 0, y: 0 }, forme_ = null, bureaux = [], coins = [], meubles = [], ENTREE = [], premier = true;

// Taille de la pièce : un bureau par agent au travail, ou AFK depuis moins de cinq minutes, et une place de détente pour chaque AFK.
// Quatre AFK jouent (console à deux et bornes), les autres s'assoient. Jusqu'à 9 AFK le coin détente est compact, au-delà il s'élargit.
// Un agent seul a sa chambre. À quelques-uns, un petit bureau taillé à leur nombre. Au-delà, la grande salle, dès qu'elle prend moins de place.
function calculer(equipes, afk, total) { // equipes : [projet, bureaux], du plus peuplé au moins peuplé ; total : agents présents
  const cle = equipes.map(e => e[0]).sort().join('|'); if (HABIT.calculer) return { ...HABIT.calculer(equipes, afk), cle }; // le mode Jeu a son propre plan
  if (total < 2) return { type: 'chambre', cle, NX: 5.15, NY: 5.6, cou: 4.1, places: 1, droit: { rangs: 1, ilots: [{ nom: equipes[0][0], n: 1, cols: 1, a: 3.65, b: 3.65 }] }, gauche: { rangs: 1, ilots: [] } };
  return [petit(equipes, afk, 1), petit(equipes, afk, 2), salle(equipes, afk)].filter(f => f.places >= afk).map(f => ({ ...f, cle })).sort((a, b) => a.NX + a.NY - b.NX - b.NY)[0];
}
function petit(equipes, afk, rangs) { // un seul mur de bureaux, un par agent, et le coin AFK devant
  let x = 1.85; const ilots = equipes.map(([nom, n]) => { const cols = Math.max(1, Math.ceil(n / rangs)), i = { nom, n: Math.max(1, n), cols, a: x, b: x + (cols - 1) * PAS }; x = i.b + PAS + ECART; return i; });
  const f = { type: 'petit', cou: rangs > 1 ? 6.2 : 3.3, NX: Math.max(7.15, ilots.at(-1).b + 1.3), droit: { rangs, ilots }, gauche: { rangs: 1, ilots: [] } };
  f.NY = f.cou + .55 + 4.15; f.places = 3 + (f.NX >= 8.6 ? 2 : 1) + (f.NX >= 8.75 ? 2 : 1); return f;
}
// La grande salle : chaque projet a son îlot le long d'un mur ; seul, il occupe les deux.
function salle(equipes, afk) { // equipes : [projet, agents actifs], du plus peuplé au moins peuplé
  let grand = afk > 9, parRang = grand ? 5 : 3, base = grand ? 13 : 4; const assis = afk - 3, f = { type: 'salle', droit: { rangs: 1, ilots: [] }, gauche: { rangs: 1, ilots: [] }, grand, LX: grand ? 9.1 : 5.55, LY: grand ? 10.6 : 7.4 };
  f.poufs = Math.max(0, Math.ceil((assis - base) / parRang));
  const serre = equipes.reduce((t, e) => t + Math.max(1, e[1]), 0) > 8, poids = m => f[m].ilots.reduce((t, i) => t + Math.max(1, Math.ceil(i.n / (serre ? 2 : 1))) + .3, 0), poser = (m, nom, n) => f[m].ilots.push({ nom, n });
  if (equipes.length === 1) { const [nom, n] = equipes[0]; poser('droit', nom, Math.ceil(n / 2)); if (n > 1) poser('gauche', nom, Math.floor(n / 2)); }
  else for (const [nom, n] of equipes) poser(poids('gauche') < poids('droit') ? 'gauche' : 'droit', nom, n);
  const long = m => { const l = f[m].ilots; for (const i of l) i.cols = Math.max(1, Math.ceil(i.n / f[m].rangs)); return l.reduce((t, i) => t + i.cols * PAS, 0) + Math.max(0, l.length - 1) * ECART; };
  for (let tour = 0; tour < 3; tour++) {
    const c = f.droit.rangs > 1 ? 6.2 : 3.3, a = f.gauche.rangs > 1 ? 6.55 : 3.65; f.NX = a + .5 + f.LX; f.NY = c + .55 + f.LY + f.poufs * 2.45;
    for (const [m, debut, cote] of [['gauche', c + 1.5, 'NY'], ['droit', 3.4, 'NX']]) {
      let l = long(m), place = f[cote] - 1.29 - debut + PAS; if (l > place + PAS && f[m].ilots.some(i => i.n > 1)) { f[m].rangs = 2; l = long(m); }
      f[cote] = Math.max(f[cote], debut + l - PAS + 1.3); let p = debut; for (const i of f[m].ilots) { i.a = p; i.b = p + (i.cols - 1) * PAS; p = i.b + PAS + ECART; }
    }
  }
  const X = (f.gauche.rangs > 1 ? 6.55 : 3.65) + .5, Y = (f.droit.rangs > 1 ? 6.2 : 3.3) + .55;
  if (!grand && f.NX - X >= 9.1 && f.NY - Y >= 10.6) { grand = f.grand = true; f.LX = 9.1; f.LY = 10.6; parRang = 5; base = 13; f.poufs = 0; }
  f.poufs = Math.max(f.poufs, Math.floor((f.NY - Y - f.LY + .01) / 2.45)); f.places = 4 + base + f.poufs * parRang; return f;
}
// Chaque place connaît son trajet jusqu'au couloir central ; deux trajets se recollent sans traverser les meubles.
const trajet = pts => { const n = pts.map(([x, y]) => ({ x, y })); n.forEach((q, i) => q.r = n.slice(i + 1)); return n; };
function amenager(f) {
  forme_ = f; NX = f.NX; NY = f.NY; bureaux = []; coins = []; meubles = []; if (HABIT.amenager) return HABIT.amenager(f);
  const libre = f.type !== 'salle', CH = f.type === 'chambre'; COULOIR = f.cou || (f.droit.rangs > 1 ? 6.2 : 3.3); ALLEE = CH ? 2.2 : libre ? .4 : f.gauche.rangs > 1 ? 6.55 : 3.65; const X = libre ? .3 : ALLEE + .5, Y = COULOIR + .55, bord = libre ? ALLEE : 1.75; AFK = { x: X, y: Y }; ENTREE = trajet([[PORTE, COULOIR]]);
  for (const l of f.droit.ilots) for (let r = 0; r < f.droit.rangs; r++) for (let i = 0; i < l.cols; i++) { if (r * l.cols + i >= l.n) continue; const v = RANGS[r], x = l.a + i * PAS; bureaux.push({ equipe: l.nom, x, y: v, n: bureaux.length, qui: null, t: trajet([[x, v], [x, v - .78], [bord, v - .78], [bord, COULOIR]]) }); }
  for (const l of f.gauche.ilots) for (let r = 0; r < f.gauche.rangs; r++) for (let i = 0; i < l.cols; i++) { if (r * l.cols + i >= l.n) continue; const v = RANGS[r], y = l.a + i * PAS; bureaux.push({ equipe: l.nom, mi: true, x: v, y, n: bureaux.length, qui: null, t: trajet([[v, y], [v - .78, y], [v - .78, COULOIR]]) }); }
  // coin AFK : positions relatives à son angle du fond
  const coin = (x, y, o, ...via) => coins.push({ x: X + x, y: Y + y, qui: null, ...o, t: trajet([[X + x, Y + y], ...via.map(([a, b]) => [X + a, Y + b]), [ALLEE, Y + via.at(-1)[1]], [ALLEE, COULOIR]]) });
  const m = (n, x, y, x0, x1, y0, y1, o) => meubles.push({ n, x, y, b: [x + x0, x + x1, y + y0, y + y1], ...o }), a = (n, x, y, ...r) => m(n, X + x, Y + y, ...r);
  if (CH) {
    m('lit', .2, .2, 0, 1.7, 0, 3.05, { lit: true }); m('pouf', 3.9, 3.95, -.7, .7, -.6, .55, { i: 1 }); m('tableBasse', 2.95, 5.12, -.62, .62, -.38, .38); m('chat', 4.5, 5.2, -.5, .5, -.3, .3); m('lampadaire', 2.02, .22, -.2, .2, -.2, .2); m('plante', .45, NY - .4, -.3, .3, -.22, .24);
    coins.push({ x: 1.05, y: 1, qui: null, assis: true, lit: true, t: trajet([[1.05, 1], [ALLEE, 1], [ALLEE, COULOIR]]) }, { x: 3.9, y: 3.95, qui: null, assis: true, t: trajet([[3.9, 3.95], [3.9, 4.65], [ALLEE, 4.65], [ALLEE, COULOIR]]) }); return;
  }
  const cafe = (x, voie = 2) => { a('cafe', x, .4, -.42, .42, -.35, .42); coin(x, 1.3, { pose: 'boit', cafe: true }, [x, voie]); };
  // coin salon : l'écran au fond, le canapé en face, donc de dos pour nous ; on y entre par l'allée entre les deux
  const salon = (x, y, voie, c) => { a('console', x, y, -1.25, 1.25, -.2, .28); a('canapeDos', x - 1.7, c, 0, 3.2, 0, .12); a('dossier', x - 1.7, c, .02, 3.47, .8, 1.15); for (const i of [0, 1, 2]) coin(x + (i - 1) * .92, c + .46, { assis: true, dos: true, ...(i === 1 ? {} : { duo: i / 2 }) }, [x + (i - 1) * .92, voie]); };
  const pouf = (x, y, i, sortie = 1.05, ...via) => { a('pouf', x, y, -.7, .7, -.6, .55, { i }); coin(x, y, { assis: true }, [x, y + sortie], ...via); };
  if (libre) {
    const jeu = (x, i) => { a('borne', x - X, .4, -.42, .42, -.35, .6, { i }); coin(x - X, 1.3, { pose: 'joue', dos: true, miroir: true, borne: i }, [x - X, 1.65]); };
    jeu(1.25, 0); if (NX >= 8.6) jeu(7.6, 1); cafe(6.25 - X, 1.65); salon(3.8 - X, .3, 1.65, 2);
    pouf(6.35 - X, 2.75, 1, .85, [5.58 - X, 3.6], [5.58 - X, 1.65]); if (NX >= 8.75) pouf(7.95 - X, 2.75, 3, .85, [5.58 - X, 3.6], [5.58 - X, 1.65]);
    if (NX >= 10.3) { m('mange', 9.05, Y + .8, -.4, .4, -.4, .4); coin(8.5 - X, 1.2, { pose: 'boit', miroir: true }, [8.5 - X, 1.65]); coin(9.65 - X, .85, { pose: 'boit' }, [9.65 - X, 1.65]); } m('lampadaire', .3, NY - .3, -.2, .2, -.2, .2);
    m('chat', 1.2, Y + 2.9, -.5, .5, -.3, .3); if (NX >= 9.5) m('plante', NX - .5, Y + 2.8, -.3, .3, -.3, .3); return;
  }
  for (const [i, x] of [.85, 1.95].entries()) { a('borne', x, .4, -.42, .42, -.35, .6, { i }); coin(x, 1.3, { pose: 'joue', dos: true, miroir: true, borne: i }, [x, 2]); }
  for (const [x, y, v] of f.grand ? [[4.2, 4.4, 4.95], [6.3, .8, 2]] : [[4.2, 4.4, 4.95]]) { a('mange', x, y, -.4, .4, -.4, .4); coin(x - .55, y + .4, { pose: 'boit', miroir: true }, [x - .55, v]); coin(x + .6, y + .05, { pose: 'boit' }, [x + .6, v]); }
  f.grand ? cafe(7.8) : (a('cafe', .95, 3.3, -.42, .42, -.35, .42), coin(.95, 4.2, { pose: 'boit', cafe: true }, [.95, 4.95])); if (f.grand) a('plante', .95, 3.6, -.3, .3, -.3, .3); if (NX - X >= (f.grand ? 10.2 : 6.6)) m('serveurs', NX - .75, Y + .4, -.5, .5, -.35, .35); a('lampadaire', .25, 2.6, -.2, .2, -.2, .2);
  salon(3.75, .3, 2, 2.35);
  if (f.grand) { a('canape', 5.6, 2.75, 0, 3.12, -.1, .3); a('accoudoir', 8.9, 3.25, -.16, .17, -.5, .68); for (const i of [0, 1, 2]) coin(6.3 + i * .95, 3.37, { assis: true, canape: true }, [6.3 + i * .95, 4]); a('tableBasse', 7.3, 4.95, -.62, .62, -.38, .38); }
  const xs = f.grand ? [.9, 2.75, 4.6, 6.45, 8.2] : [.9, 2.75, 4.6];
  a('chat', 2.6, f.grand ? 4.35 : 3.95, -.5, .5, -.3, .3); xs.forEach((x, i) => pouf(x, f.grand ? 6.55 : 6, i, f.grand ? 1.05 : .85)); if (f.grand) xs.forEach((x, i) => pouf(x, 8.9, i + 3));
  for (let r = 0; r < f.poufs; r++) xs.forEach((x, i) => pouf(x, (f.grand ? 11.3 : 8.1) + r * 2.45, i + r + 1));
  if (NX - X - f.LX > 1.6) { m('plante', NX - .5, Y + 2.9, -.3, .3, -.3, .3); for (let y = 5.3; y < NY - Y - 1.2; y += 2.6) m('plante', NX - .5, Y + y, -.3, .3, -.3, .3); }
  // cuisine et plantes
  if (f.droit.rangs > 1) { m('cuisine', 0, .45, 0, .86, 0, 3.74); m('plante', .5, 5.05, -.3, .3, -.3, .3); } else m('cuisinette', 0, .12, 0, .86, 0, 2.4);
  for (const y of f.droit.rangs > 1 ? [2.2, 3.5] : [.95, 2.05]) coins.push({ x: 1.35, y, qui: null, pose: 'telephone', miroir: true, t: trajet([[1.35, y], [1.75, y], [1.75, COULOIR]]) });
  for (const [x, y] of [[NX - .45, .55], [.5, NY - .4], [X + .3, NY - .24]]) m('plante', x, y, -.3, .3, -.22, .24);
}

// ---------- Décor fixe ----------
function neonTexte(txt, x, y, t, k) {
  if (ETEINT) k = melange(k, '#17123f', .74);
  const z = Math.hypot(g.getTransform().a, g.getTransform().b); g.save(); g.font = `600 ${t}px "Cascadia Mono","Cascadia Code",Consolas,monospace`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round'; g.strokeStyle = g.shadowColor = k;
  if (!ETEINT) for (const [b, w] of [[60, 8], [22, 7]]) { g.shadowBlur = b * z; g.lineWidth = w; g.strokeText(txt, x, y); } g.shadowBlur = 0; g.lineWidth = 6; g.strokeText(txt, x, y); g.fillStyle = ETEINT ? melange(k, '#8f86c4', .35) : '#fff4ee'; g.fillText(txt, x, y); g.restore();
}
function fenetre(type, x, y, z, w, h, graine) { // dans la ville, des lumières s'éteignent et d'autres s'allument
  clignotant('ville|' + graine, 4, cadreDe(type, x, y, z, 0, 0, w, h), () => plan(type, x, y, z, () => {
    let n = 0; const al = () => hash(graine + '/' + n++) % 1000 / 1000;
    forme(rr(-9, -9, w + 18, h + 18, 8), '#4b3a86', '#352a68', -4, -4); const v = rr(0, 0, w, h, 4); g.save(); g.clip(v);
    const cieux = ['#11123c', '#1f1852', '#3a1f68', '#5f2878', '#96398a'].map((k, i) => selon(k, (LUM.matin ? ['#4a5aa8', '#8272bc', '#d98ab0', '#ffb08a', '#ffe0a0'] : ['#2f2c74', '#6a3a8c', '#c2508a', '#ff7d5a', '#ffc066'])[i], ['#3f8fe0', '#5aa6ea', '#7cbcf2', '#a3d3f7', '#cfeafc'][i])), nuit = 1 - LUM.jour; cieux.forEach((k, i) => { g.fillStyle = k; g.beginPath(); g.moveTo(0, i * h / 5 - 4); for (let a = 0; a <= w; a += 30) g.quadraticCurveTo(a + 15, i * h / 5 + (i ? -10 + (a / 30 % 2) * 12 : 0), a + 30, i * h / 5 - 4); g.lineTo(w, h); g.lineTo(0, h); g.fill(); });
    astres(w, h, graine, cieux[1]); if (LUM.jour > .3) for (const [a, b] of [[.12, .3], [.55, .2], [.9, .36]]) for (const [q, s, r] of [[-20, 4, 11], [0, 0, 16], [20, 4, 10]]) plein(rond(a * w + q, b * h + s, r * 1.5, r * .6), selon('#ffffff', '#ffd2b8', '#ffffff'), .75 * LUM.jour);
    for (let a = -6; a < w;) { const l = 26 + al() * 24, b = h * (.2 + al() * .4); const mur = al() > .5 ? selon('#0f0c30', '#3a2058', '#6f8fc0') : selon('#17113f', '#4a2a66', '#86a4d0'); g.fillStyle = mur; g.fillRect(a, h - b, l, b); if (al() > .6) g.fillRect(a + l / 2, h - b - 14, 2, 14); for (let j = 8; j < b - 6; j += 13) for (let i = 6; i < l - 6; i += 10) if (al() > .52) { g.fillStyle = melange(melange(mur, '#ffffff', .4), [JAUNE, CYAN, ROSE, AMBRE][al() * 4 | 0], Math.min(1, nuit * 1.5)); if (hash([graine, a | 0, i, j].join()) % 7 !== +ETEINT) g.fillRect(a + i, h - b + j, 4.5, 6); } a += l + 2; }
    g.restore(); for (let a = 1; a < w / 150; a++) forme(rr(a * w / Math.round(w / 140 + .3) - 5, 0, 10, h, 2), '#4b3a86', '#352a68', -3, 0);
    forme(rr(-18, h + 6, w + 36, 15, 5), '#5a479c', '#3b2f74', 0, -5);
  }));
}
function etagere(mur, a, z, graine) { // livres et bricoles, sur l'un ou l'autre mur
  const B = (u0, u1, p0, p1, z0, z1, ...k) => mur === 'X' ? boite(u0, u1, p0, p1, z0, z1, ...k) : boite(p0, p1, u0, u1, z0, z1, ...k), L = 1.9;
  B(a, a + L, 0, .32, z, z + .08, '#8a5b8c', '#5c3a72', '#4a2f62'); const ordre = [0, 1, 2, 3, 4, 5, 6].map(i => mur === 'X' ? i : 6 - i);
  for (const i of [0, 1, 2, 3, 4, 5, 6]) { const u = a + .14 + i * .135, h = .3 + hash(graine + i) % 5 * .045, k = [ROSE, CYAN, JAUNE, VIOLET, ORANGE, '#4aa8a0', '#e9e2ff'][hash(graine + 'c' + ordre[i]) % 7]; B(u, u + .12, .05, .27, z + .08, z + .08 + h, melange(k, '#251a55', .42), melange(k, '#251a55', .55), melange(k, '#251a55', .64), 2); }
  const [x, y] = mur === 'X' ? P(a + 1.5, .16, z + .08) : P(.16, a + 1.5, z + .08);
  if (hash(graine) % 2) { forme(`M${x - 25} ${y} C${x - 34} ${y - 40} ${x + 34} ${y - 40} ${x + 25} ${y} C${x + 15} ${y + 7} ${x - 15} ${y + 7} ${x - 25} ${y}Z`, '#57c98d', '#2c7a78', -5, -5); for (const q of [-9, 7]) plein(rond(x + q, y - 14, 3, 4), NUIT); ligne(`M${x - 5} ${y - 6} q4 4 8 0`, 2, NUIT); }
  else { for (const [q, w, r] of [[-20, -52, -8], [-4, -62, 0], [15, -50, 8]]) forme(`M${x + r - 4} ${y - 22} Q${x + q - 9} ${y - 38} ${x + q} ${y + w} Q${x + q + 12} ${y - 38} ${x + r + 4} ${y - 22}Z`, '#3fa682', '#23655f', -4, -2); forme(`M${x - 13} ${y + 2} L${x - 16} ${y - 22} L${x + 16} ${y - 22} L${x + 13} ${y + 2} Q${x} ${y + 9} ${x - 13} ${y + 2}Z`, '#c9b7e8', '#8b76bd', -6, 0); }
}
function affiche(type, x, y, z, k, motif) { plan(type, x, y, z, () => { forme(rr(0, 0, 92, 124, 5), '#1a1548'); plein(rr(6, 6, 80, 112, 3), melange(k, '#1a1548', .72)); motif(); }); }
function decor() {
  vivants = []; if (HABIT.decor) return HABIT.decor();
  const N = [NX, NY]; boite(-.14, NX + .08, -.14, NY + .08, -.34, 0, '#1b1436', '#120d28', '#0d0a20', 10);
  const sol = face([[0, 0, 0], [NX, 0, 0], [NX, NY, 0], [0, NY, 0]], '#2a1f4d'); g.save(); g.clip(sol);
  for (let y = .65, i = 1; y < NY; y += .65, i++) { ligne(trace([[0, y, 0], [NX, y, 0]]), 1.6, '#211840'); for (let x = (i * 2.3) % 4 + .4; x < NX; x += 4) ligne(trace([[x, y - .65, 0], [x, y, 0]]), 1.5, '#211840'); }
  g.restore();
  // tapis des équipes et du coin AFK
  const zone = (x0, x1, y0, y1, c, bord, k = 5) => { face([[x0, y0, 0], [x1, y0, 0], [x1, y1, 0], [x0, y1, 0]], c, 34); g.save(); g.globalAlpha = .75; ligne(chemin([P(x0 + .12, y0 + .12), P(x1 - .12, y0 + .12), P(x1 - .12, y1 - .12), P(x0 + .12, y1 - .12)], 28), k, bord); g.restore(); };
  const ilots = [...forme_.droit.ilots.map(i => [i, false, RANGS[forme_.droit.rangs - 1] + 1.53]), ...forme_.gauche.ilots.map(i => [i, true, RANGS[forme_.gauche.rangs - 1] + 1.75])];
  for (const [i, mi, fin] of ilots) { const c = teinte(i.nom), k = melange(c, '#241c4c', .68), q = melange(c, k, .3), a = i.a - 1.15, b = i.b + 1.2; mi ? zone(.2, fin, a, b, k, q) : zone(a, b, .15, fin, k, q); const m = (a + b) / 2; mi ? flaque('SOL', 1.8, m, 0, 420, c, .16, sol) : flaque('SOL', m, 1.8, 0, 420, c, .16, sol); }
  const CH = forme_.type === 'chambre', PT = forme_.type === 'petit', tout = CH ? teinte(forme_.droit.ilots[0].nom) : VIOLET;
  if (!CH) zone(AFK.x - .1, NX - .15, AFK.y - .05, NY - .15, '#332058', melange(VIOLET, '#332058', .35), 4);
  if (CH) plan('SOL', 3.35, 4.35, 0, () => { plein(rond(0, 0, 148), melange(tout, '#2a1f4d', .62)); ligne(rond(0, 0, 134), 5, melange(tout, '#2a1f4d', .25)); ligne(rond(0, 0, 118), 2, melange(tout, '#2a1f4d', .4)); });
  else if (!PT) plan('SOL', AFK.x + 3.5, AFK.y + 2.1, 0, () => { g.scale(.95, .95); plein(rond(0, 0, 250), '#54297c'); ligne(rond(0, 0, 230), 6, melange(ROSE, '#54297c', .2)); ligne(rond(0, 0, 208), 2.5, '#8a4aa8'); });
  if (CH) { flaque('SOL', 4.7, 3.2, 0, 330, '#c9743a', .5, sol); flaque('SOL', 1, 3.4, 0, 300, tout, .25, sol); }
  else flaque('SOL', AFK.x + .5, AFK.y + 3.4, 0, 380, '#c9743a', .42, sol); flaque('SOL', AFK.x + 1.4, AFK.y + .9, 0, 300, '#b0358f', .4, sol); flaque('SOL', .6, COULOIR, 0, 260, '#2f9a6a', .45, sol); flaque('SOL', 1, 2, 0, 300, '#3d6fd0', .4, sol);
  if (!CH) { const q = ['SOL', PT ? (NX - 1.1) / 2 : (AFK.x + NX) / 2, NY - (PT ? .4 : .5), 0], t = PT ? 56 : 74; g.save(); g.globalAlpha = .8; clignotant('afk', LUEUR, cadreDe(...q, -t * 2.4, -t * .6, t * 2.4, t * .6), () => plan(...q, () => neonTexte('ZONE AFK', 0, 0, t, ROSE))); g.restore(); }
  // murs
  const mg = face([[0, 0, 0], [0, NY, 0], [0, NY, HM], [0, 0, HM]], '#20225c'), md = face([[0, 0, 0], [NX, 0, 0], [NX, 0, HM], [0, 0, HM]], '#271f60');
  face([[0, -.14, HM], [NX, -.14, HM], [NX, 0, HM], [0, 0, HM]], '#3a2f7c'); face([[-.14, -.14, HM], [0, -.14, HM], [0, NY, HM], [-.14, NY, HM]], '#34377f'); face([[0, NY, 0], [-.14, NY, 0], [-.14, NY, HM], [0, NY, HM]], '#171642'); face([[NX, 0, 0], [NX, -.14, 0], [NX, -.14, HM], [NX, 0, HM]], '#1b1546');
  const lg = NY - COULOIR > 9.5, ld = NX > 11.5, mc = lg ? (COULOIR + NY) / 2 + .5 : (COULOIR + .8 + NY - 2.95) / 2, mx = ld ? 2.4 + (NX - 2.4) / 2 : (NX - .9) / 2;
  for (const [i, mi] of ilots) mi ? flaque('Y', 0, (i.a + i.b) / 2, 2.5, 400, teinte(i.nom), .3, mg) : flaque('X', (i.a + i.b) / 2, 0, 2.5, 400, teinte(i.nom), .3, md); flaque('Y', 0, 2, 1.8, 330, '#2b4bb8', .5, mg);
  if (LUM.jour) { // la lumière du dehors éclaircit la pièce et tombe au pied des fenêtres
    voiler(selon('#8ea4e8', '#e08a8a', '#8ea4e8'), .26 * LUM.jour); const k = selon('#ffffff', LUM.matin ? '#ffd9a0' : '#ff9a5a', '#e6efff'), a = .17 * LUM.jour, tache = (...p) => { g.save(); g.clip(sol); g.globalCompositeOperation = 'screen'; plein(chemin(p.map(([x, y]) => P(x, y)), 4), k, a); g.restore(); };
    for (const y of CH ? [1.1, 2.1] : [NY - 2.75, NY - 1.7]) tache([.1, y], [.1, y + .9], [2.6, y + 1.7], [2.6, y + .8]); if (!CH) for (const x of [NX - 3, NX - 1.85]) tache([x, .1], [x + 1, .1], [x + 1.8, 2.4], [x + .8, 2.4]);
  }
  face([[0, 0, 0], [0, NY, 0], [0, NY, .2], [0, 0, .2]], '#141338'); face([[0, 0, 0], [NX, 0, 0], [NX, 0, .2], [0, 0, .2]], '#19123c');
  neon(trace([[0, NY - .15, .24], [0, COULOIR + .75, .24]]), VIOLET, 5, .8); neon(trace([[0, COULOIR - .75, .24], [0, 0, .24], [NX - .15, 0, .24]]), VIOLET, 5, .8);
  neon(trace([[0, CH || PT ? NY - .25 : COULOIR - .2, HM - .2], [0, .1, HM - .2]]), tout, 7); clignotant('tube', LUEUR, [P(.1, 0, HM - .2), P(1.7, 0, HM - .2)], () => neon(trace([[.1, 0, HM - .2], [1.7, 0, HM - .2]]), VIOLET, 7));
  for (const [i, mi] of ilots) { const a = i.a - 1.05, b = i.b + 1.1, z = HM - .2; neon(trace(mi ? [[0, a, z], [0, b, z]] : [[a, 0, z], [b, 0, z]]), teinte(i.nom), 7); }
  // porte
  plan('YR', 0, COULOIR + .62, 2.05, () => { const w = 1.24 * U, h = 2.05 * U; plein(rr(-10, -10, w + 20, h + 10, 6), '#4b3a86'); plein(rr(0, 0, w, h, 2), '#0a0a20'); const d = g.createLinearGradient(0, 0, 0, h); d.addColorStop(0, '#123a3a'); d.addColorStop(1, '#2f8a6a'); g.globalAlpha = .55; g.fillStyle = d; g.fillRect(0, 0, w, h); g.globalAlpha = 1; neon(`M0 ${h} V0 H${w} V${h}`, VERT, 5, .8); });
  // enseignes, fenêtres, étagères, affiches
  for (const [i, mi] of ilots) { const m = (i.a + i.b) / 2, nom = i.nom.toUpperCase(), t = Math.min(76, (i.cols * PAS * U - 34) / nom.length / .586), c = teinte(i.nom), q = mi ? ['YR', 0, m, 2.68] : ['X', m, 0, 2.68], l = nom.length * t * .3; clignotant('nom|' + mi + '|' + i.nom, LUEUR, cadreDe(...q, -l, -t * .6, l, t * .6), () => plan(...q, () => neonTexte(nom, 0, 0, t, c))); }
  if (CH) { // la chambre : grande fenêtre au-dessus du lit, étagère, affiche et guirlande
    fenetre('YR', 0, 2.95, 2.45, 230, 150, 'lune-chambre'); etagere('X', 3, 1.62, 'a'); affiche('X', .55, 0, 2.55, CYAN, () => { neon('M22 74 a14 14 0 0 1 14 -22 h20 a14 14 0 0 1 14 22 q-8 6 -14 -6 h-20 q-6 12 -14 6 M32 60 h10 M37 55 v10', CYAN, 4, .5); plein(rond(62, 58, 3), ROSE); });
    const n = 15, q = i => [0, .3 + i * (NY - .6) / n, HM - .42 - Math.sin(i / n * Math.PI * 3) ** 2 * .2]; ligne(trace(Array.from({ length: n + 1 }, (_, i) => q(i))), 2.5, '#15123c'); for (let i = 0; i <= n; i++) { const [x, y] = P(...q(i)), k = [AMBRE, ROSE, CYAN, VERT][i % 4]; clignotant('guirlande' + i % 2, 70, [[x, y + 6]], () => neon(rond(x, y + 6, 4), k, 4, .7)); }
    return;
  }
  if (PT) { const w = (forme_.droit.rangs > 1 ? 2 : NY - .45 - COULOIR - .85) * U; fenetre('YR', 0, forme_.droit.rangs > 1 ? 5.2 : NY - .45, 2.3, Math.min(250, w), 150, 'ouest'); } else fenetre('YR', 0, NY - .7, 2.3, 250, 150, 'ouest');
  fenetre('X', NX - 3, 0, 2.3, 280, 150, 'lune');
  const code = (y, z, e) => { for (const [cle, d, k] of [['code', 'M44 0 L10 30 L44 60 M104 0 L138 30 L104 60', ROSE], ['code/', 'M86 -8 L62 68', CYAN]]) clignotant(cle, LUEUR, cadreDe('YR', 0, y, z, 0, -8 * e, 140 * e, 68 * e), () => plan('YR', 0, y, z, () => { g.scale(e, e); neon(d, k, 7); })); };
  if (PT) { code(COULOIR > 5 ? 2.25 : 1.75, 2.4, .72); return; }
 
  if (lg) etagere('Y', COULOIR + 1.1, 1.55, 'a'); if (NY - COULOIR > 17) fenetre('YR', 0, mc - 2, 2.3, 230, 150, 'sud');
  if (ld) etagere('X', 2.6, 1.6, 'c'); if (NX > 17) fenetre('X', mx + 2, 0, 2.3, 230, 150, 'nord');
  affiche('X', 1.1, 0, 2.3, ROSE, () => { ['0100010', '0111110', '1101011', '1111111', '0111110', '1000001'].forEach((l, j) => [...l].forEach((v, i) => { if (v === '1') plein(rr(12 + i * 10, 32 + j * 10, 9.4, 9.4, 1.5), ROSE); })); });
  COULOIR > 5 ? code(4.25, 2.3, 1) : code(2.25, 2.4, .72);
}

// ---------- Ce qui vit dans la pièce ----------
// Les néons ont de brefs faux contacts, chacun à son heure : trois coupures par seconde au plus, pour ne gêner personne. Une image du coin éteint est faite la première fois, puis reposée.
const LUEUR = 95, COUPURES = [[[0, 100], [300, 700]], [[0, 200], [500, 600], [1000, 1100]], [[0, 600], [900, 1000]]], pannes = new Map(); let remue = false;
// Dans les autres habits, le décor confie ce qui bouge à `animer`, pendant qu'il se peint : f(i) donne l'image i sur n, posée en x, y, z (ou là où le dit x(i)) et changée toutes les ms.
let vivants = []; const animer = (ms, n, f, x, y, z = 0) => vivants.push({ ms, n, f, x, y, z });
function vivre(t) { voile = tr ? fonte(tr.e) : 1; for (const v of vivants) { const i = CALME ? 0 : Math.floor(t / v.ms) % v.n; pose(v.f(i), ...pos(...typeof v.x === 'function' ? v.x(i) : [v.x, v.y, v.z])); } voile = 1; if (vivants.length && !CALME) remue = true; }
function allumee(cle, t) {
  if (cle.startsWith('ville')) return LUM.jour > .6 || Math.floor(t / (3500 + hash(cle) % 2500)) % 2 < 1; if (cle.startsWith('guirlande')) return Math.floor(t / 1400) % 2 === +cle.at(-1);
  const T = cle === 'code/' ? 7000 : 14000 + hash(cle) % 17000, a = t + hash(cle) % T, u = a % T; if (u < 1200) remue = true; return !COUPURES[hash(cle + Math.floor(a / T)) % 3].some(([d, f]) => u >= d && u < f);
}
// Le coin éteint suit la caméra, pas le ciel autour de la pièce : il est repeint à sa place dans l'écran, sinon un bout de carré s'y découpe. Coupé au pixel près, sans liseré.
function coinEteint(s) {
  const m = ctx.getTransform(), x = Math.ceil(s.X * m.a + m.e), y = Math.ceil(s.Y * m.d + m.f), w = Math.floor((s.X + s.w) * m.a + m.e) - x, h = Math.floor((s.Y + s.h) * m.d + m.f) - y; if (w <= 0 || h <= 0) return;
  ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip(); ctx.fillStyle = ciel; ctx.fillRect(x, y, w, h); ctx.setTransform(m); ctx.drawImage(s.c, s.X, s.Y); ctx.restore();
}
function decorVivant(t) {
  remue = false; if (CALME || tr) return;
  const prises = [], ville = e => e.cle.startsWith('ville'); // deux coins éteints qui se touchent rallumeraient chacun l'autre : le premier l'emporte, les néons avant la ville
  for (const e of [...enseignes.values()].sort((a, b) => ville(a) - ville(b))) {
    if (allumee(e.cle, t)) continue; let s = pannes.get(e.cle);
    if (s === undefined) {
      if (decale(vue)) continue; const z = K * DPR, bord = (v, c, max) => Math.max(0, Math.min(max, Math.round((v + c) * z))), X = bord(e.x0 - e.marge, CX, cv.width), Y = bord(e.y0 - e.marge, CY, cv.height), w = bord(e.x1 + e.marge, CX, cv.width) - X, h = bord(e.y1 + e.marge, CY, cv.height) - Y; s = null;
      if (w > 0 && h > 0) { eteinte = e.cle; s = { c: peindreDecor(w, h, z, CX - X / z, CY - Y / z), X, Y, w, h }; eteinte = ''; } pannes.set(e.cle, s);
    }
    if (!s || prises.some(o => s.X < o.X + o.w && s.X + s.w > o.X && s.Y < o.Y + o.h && s.Y + s.h > o.Y)) continue; prises.push(s);
    ajouter('panne|' + e.cle, s.X, s.Y, s.w, s.h, () => coinEteint(s));
  }
}
// Le chat regarde autour de lui, cligne des yeux, remue la queue, puis s'endort, bâille et recommence, toutes les 36 secondes.
function vieChat(t) {
  if (CALME) return chat(0, 0, 0, 1, 0); const u = t % 36000, de = (a, b) => u >= a && u < b, r = [0, 1, 2, 1][Math.floor(t / 600) % 4];
  if (u >= 20000 && u < 33500) { if (de(26900, 27800)) remue = true; return chat(r, 0, +(de(27000, 27200) || de(27500, 27700)), 0, -1); } // il dort
  remue = true; const clin = [2500, 6200, 9900, 13100, 13400, 18600].some(d => de(d, d + 200)) || u >= 19400 && u < 20000, bat = de(3000, 6000) || de(11000, 15000), regard = de(4500, 8000) ? 2 : de(8000, 11500) ? 3 : 1;
  return chat(r, bat ? [0, 1, 2, 1, 0, -1][Math.floor(u / 200) % 6] : 0, +(de(7000, 7200) || de(16000, 16200)), de(33500, 35000) ? 4 : clin ? 0 : regard, regard - 1);
}
// Le feu suit la plus forte des deux parts, CPU ou GPU, que prend l'agent. Il gagne ou perd un cran à la fois, et ne redescend qu'un peu sous le seuil : il ne clignote pas.
const FEUX = [25, 50, 80], RETRAIT = 7, CRAN = 1500, feux = new Map();
function feuDe(p, t) { // les crans à dessiner, avec leur opacité
  const c = p.d.conso, part = c ? Math.max(c.cpu || 0, c.gpu || 0) : 0; let s = feux.get(p.id); if (!s) { if (part < FEUX[0]) return []; feux.set(p.id, s = { n: 0, avant: 0, t: -1e9 }); }
  const n = FEUX.filter((m, i) => part >= m - (s.n > i ? RETRAIT : 0)).length; if (CALME) return n ? [[s.n = n, 1]] : (feux.delete(p.id), []);
  if (n !== s.n && t - s.t >= CRAN) { s.avant = s.n; s.n += Math.sign(n - s.n); s.t = t; } const a = Math.min(1, (t - s.t) / 600); if (!s.n && a === 1) feux.delete(p.id);
  return (a === 1 ? [[s.n, 1]] : s.n > s.avant ? [[s.avant, 1], [s.n, a]] : [[s.n, 1], [s.avant, 1 - a]]).filter(q => q[0]);
}

let minuteVue = NaN, heureVue; // demandée à chaque image, écrite une fois par minute
const heureEtDate = () => { const t = instant(), m = Math.floor(t / 60000); if (m !== minuteVue) { const d = new Date(t); minuteVue = m; heureVue = [d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }), d.toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' })]; } return heureVue; };
// Une horloge par pièce. Chambre : sur le mur du fond, la guirlande prend l'autre. Petit bureau : au-dessus de la porte.
// Grande salle : plus grande et debout sur le mur, sinon les bulles la cachent.
function placeHorloge() {
  if (HABIT.placeHorloge) return HABIT.placeHorloge();
  if (forme_.type === 'chambre') return { mur: 'X', e: .64, x: 1.43, y: 0, z: 2.95 };
  if (forme_.type === 'petit') return { mur: 'YR', e: .85, x: 0, y: COULOIR + .16, z: HABIT.horloge.z };
  const e = Math.max(1.7, Math.min(2.8, (NX + NY) * .08)); return { mur: 'YR', e, x: 0, y: Math.max(COULOIR + .44 + .8 * e, 3.4 * e - .5), z: HM + .9 * e }; // assez loin de l'angle pour ne pas sortir de l'image
}
function poserHorloge() {
  const [h, j] = heureEtDate(), ici = placeHorloge(), la = tr?.partis.horloge, f = (q, a) => pose(horloge(q.mur, q.e, h, j), ...pos(q.x, q.y, q.z), false, 0, a);
  if (la && (la.mur !== ici.mur || la.y !== ici.y)) { f(la, 1 - fonte(tr.e)); f(ici, fonte(tr.e)); } else f(ici, 1);
}

// ---------- Agents ----------
const persos = new Map(), perso = id => id === 'vigile' ? vigile : persos.get(id); let vigile = null, survol = null, choisi = null, calme = 0;
// Transitions : meubles, bureaux et agents glissent de l'ancienne pièce à la nouvelle pendant que le décor se fond et que la caméra suit.
const DUREE = 3000, FONDU = 320; let tr = null, spectres = [], encore = false;
const doux = e => e ** 3 * (e * (6 * e - 15) + 10); // départ et arrivée très progressifs, sans à-coup au milieu
const fonte = e => Math.max(0, Math.min(1, (e - .25) * 2)); // ce qui part s'efface et ce qui arrive apparaît au milieu du trajet
const bouge = p => p.route.length > 0 || !!p.saut?.libre;
const presence = p => Math.min(1, p.pose / FONDU) * (p.voile ?? 1);
function glisser(vieux) { // vieux : bureaux, meubles, agents et place de l'horloge d'avant
  const items = [], partis = { bureaux: [], meubles: [], horloge: vieux.horloge }, lie = (o, v) => items.push({ o, x0: v.x, y0: v.y, x1: o.x, y1: o.y, b: o.b && [...o.b] }), restants = new Set(vieux.bureaux), paires = new Map();
  for (const meme of [(b, v) => b.qui && b.qui === v.qui, (b, v) => b.equipe === v.equipe]) for (const b of bureaux) if (!paires.has(b)) { const v = [...restants].find(v => !v.mi === !b.mi && meme(b, v)); if (v) { restants.delete(v); paires.set(b, v); lie(b, v); } }
  for (const b of bureaux) if (!paires.has(b)) b.voile = 0;
  partis.bureaux = [...restants].map(b => ({ ...b, qui: null, voile: 1 }));
  const libres = new Set(vieux.meubles), neufs = new Set(meubles), loin = (m, v) => Math.hypot(m.x - v.x, m.y - v.y); // les meubles se suivent dans l'ordre, sans se croiser ; une plante rejoint la plus proche, jamais de l'autre bout de la pièce
  for (const m of meubles) { const v = m.n !== 'plante' && [...libres].find(v => v.n === m.n); if (v) { neufs.delete(m); libres.delete(v); lie(m, v); } }
  for (const [m, v] of [...neufs].flatMap(m => vieux.meubles.filter(v => v.n === m.n && loin(m, v) < 4).map(v => [m, v])).sort((a, b) => loin(...a) - loin(...b))) if (neufs.has(m) && libres.has(v)) { neufs.delete(m); libres.delete(v); lie(m, v); }
  for (const m of neufs) m.voile = 0;
  partis.meubles = [...libres].map(m => ({ ...m, voile: 1, parti: true }));
  spectres = []; const genre = c => [c.assis, c.dos, c.lit, c.pose, c.borne !== undefined].join();
  for (const [id, v] of vieux.persos) {
    const p = persos.get(id); if (!p || p.part) { spectres.push({ ...v, auBureau: false, but: v.auBureau ? null : v.but, t: 0 }); continue; }
    if (!p.but || p.route.length) continue; const d = Math.hypot(p.x - v.x, p.y - v.y);
    const suit = !bouge(v) && v.but && (p.but.equipe !== undefined ? paires.get(p.but) === v.but && v.auBureau : v.but.equipe === undefined && genre(v.but) === genre(p.but)); if (d < .05 && suit) continue;
    const h = Math.abs(p.x - v.x) > Math.abs(p.y - v.y); if (!suit) { p.dos = h ? p.x < v.x : p.y < v.y; p.miroir = h ? p.x > v.x : p.y < v.y; }
    p.saut = { libre: !suit, h: 0, H: suit ? 0 : .07, n: Math.max(2, Math.round(d * 1.6)) }; items.push({ o: p, saut: p.saut, x0: v.x, y0: v.y, x1: p.x, y1: p.y });
  }
  if (vigile?.part) { spectres.push({ ...vigile, t: 0 }); vigile = null; } else if (vigile) { const { x, y } = vigile; ancrer(); if (Math.hypot(vigile.x - x, vigile.y - y) > .3) vigile.voile = 0; } // il ne traverse pas les meubles : il s'efface ici et réapparaît à son nouveau poste
  tr = { t: 0, e: 0, items, partis, couche: null }; glissade(0);
}
function glissade(dt) {
  tr.t += dt; const fini = tr.t >= DUREE, k = Math.min(1, tr.t / DUREE), e = tr.e = fini ? 1 : doux(k);
  for (const i of tr.items) {
    if (i.saut && i.o.saut !== i.saut) continue; // il a déjà reçu un autre but
    i.o.x = i.x0 + (i.x1 - i.x0) * e; i.o.y = i.y0 + (i.y1 - i.y0) * e; if (i.b) { const x = i.o.x - i.x1, y = i.o.y - i.y1; i.o.b = [i.b[0] + x, i.b[1] + x, i.b[2] + y, i.b[3] + y]; }
    if (i.saut) { i.saut.h = i.saut.H * Math.abs(Math.sin(Math.PI * i.saut.n * e)); if (fini) i.o.saut = null; }
  }
  for (const o of [...bureaux, ...meubles]) if (o.voile !== undefined) { o.voile = fonte(e); if (fini) delete o.voile; }
  for (const o of [...tr.partis.bureaux, ...tr.partis.meubles]) o.voile = 1 - fonte(e); if (vigile?.voile !== undefined) { vigile.voile = fonte(e); if (fini) delete vigile.voile; }
  if (fini) { jeter(tr.couche?.fond); tr = null; if (encore) { encore = false; setTimeout(() => placer(aLeurPoste(derniers, lesTaches))); } }
}
function route(de, vers) { // de et vers : trajets jusqu'au couloir ; on retire le tronçon commun
  const a = [...de], b = [...vers]; const mm = (p, q) => Math.abs(p.x - q.x) < .01 && Math.abs(p.y - q.y) < .01;
  while (a.length > 1 && b.length > 1 && mm(a.at(-1), b.at(-1)) ) { a.pop(); b.pop(); }
  return [...a, ...b.reverse()];
}
function aller(p, but) {
  const de = p.route[0] || p.noeud, t = but.t; let r = route([de, ...de.r], t);
  p.but = but; p.saut = null; if (CALME) { const f = t[0]; p.x = f.x; p.y = f.y; p.noeud = f; p.route = []; } else p.route = r;
}
// La zone AFK n'est que pour ceux qui ont fini, jusqu'à ton geste (`reste`, choisi par le serveur). Tous les autres gardent leur poste, même si leur conversation est fermée :
// en jaune s'il te demande quelque chose ; avec un café et « En attente » s'il attend un travail, son équipe ou quelqu'un d'autre (`autrui`), ou « Relayé à… » si le sujet est chez une autre conversation (`relaye`) ; avec un café aussi s'il s'est arrêté sans rien dire. Celui que tu as stoppé (`stoppe`) quitte son poste tout de suite.
function aLeurPoste(agents, taches) {
  // La carte et « Arrêter » sont déjà disponibles. Le personnage entre une seule fois, sous son numéro définitif.
  agents = agents.filter(a => !a.provisoire);
  const demandes = new Map(taches.filter(q => q.type === 'question' && !q.geste).map(q => [q.id, q])), appel = q => ({ etat: 'attend', genre: 'attend', signal: q.coupe ? 'coupe' : q.panne ? 'panne' : q.accord ? 'accord' : 'question', action: q.verification ? 'Vérification bloquée' : q.coupe ? 'Arrêté' : q.panne ? 'En panne' : 'Attend ta réponse', depuis: q.t });
  const SON_EQUIPE = 'En attente de son équipe', DITS = { 'Attend son équipe': SON_EQUIPE, "Attend la fin d'un travail": "En attente de la fin d'un travail", 'Attend avant de reprendre': 'En attente avant de reprendre' };
  const enAttente = s => DITS[s] || 'En attente : ' + s.replace(/^(?:attend(?:re|s)?(?: :)?|wait(?:ing)? for|await) /i, ''), cafe = (a, action) => ({ ...a, etat: 'travail', genre: 'cafe', action }), patiente = (a, q) => q.relaye ? { ...cafe(a, 'Relayé à ' + q.relaye.nom), relaye: true } : cafe(a, /(?<!\p{L})(?:relecture|review|revue)(?!\p{L})/iu.test(q.attente) ? "En attente d'une relecture" : 'En attente');
  const autrui = new Map(taches.filter(q => q.autrui).map(q => [q.id, q])), relayes = new Map(taches.filter(q => q.relaye && q.attente && !q.geste).map(q => [q.id, q])), finis = new Set(taches.filter(q => q.type === 'fini' && !q.autrui).map(q => q.id));
  const equipe = a => agents.some(b => (b.chef === a.id || b.parent === a.id) && b.etat !== 'pause'), l = agents.map(a => { if (a.etat === 'attend') return { ...a, signal: a.demande || 'question' }; if (a.etat !== 'pause') return a.genre === 'equipe' && (a.action === 'Attend son équipe' || a.action.startsWith('Délègue') && equipe(a)) ? cafe(a, a.attente || a.action === 'Attend son équipe' ? SON_EQUIPE : a.action) : a.genre === 'cafe' ? { ...a, action: enAttente(a.action) } : a; const q = demandes.get(a.id); return q ? { ...a, ...appel(q) } : relayes.has(a.id) ? patiente(a, relayes.get(a.id)) : equipe(a) ? cafe(a, SON_EQUIPE) : autrui.has(a.id) ? patiente(a, autrui.get(a.id)) : finis.has(a.id) || a.stoppe || /^(neuve|envoye|pret)$/.test(a.relais) ? a : cafe(a, a.action || 'En pause'); }), la = new Set(agents.map(a => a.id));
  for (const q of demandes.values()) if (!la.has(q.id)) l.push({ id: q.id, equipe: q.equipe, nom: q.nom, projet: q.projet, parent: q.parent, contexte: q.contexte, ...appel(q) });
  for (const q of taches) if (q.reste && !la.has(q.id)) { const a = { id: q.id, equipe: q.equipe, nom: q.nom, projet: q.projet, contexte: q.contexte, etat: 'pause', genre: 'pause', action: 'En pause', depuis: q.t }; l.push(q.autrui ? patiente(a, q) : a); }
  return l;
}
// Les projets qui ont leur place à l'écran, îlot en Fun ou champignon en Jeu. Un AFK qui dure n'en a plus besoin.
const assisDe = agents => agents.filter(a => a.etat !== 'pause' || heure() - a.depuis < 5 * 60000), projetsPresents = agents => [...new Set(assisDe(agents).map(a => a.projet))];
function placer(agents) {
  if (HABIT.agents) agents = HABIT.agents(agents, lesTaches);
  // la pièce grandit dès qu'il manque une place, et se resserre vingt secondes après un départ
  const assis = assisDe(agents), nb = e => Math.max(1, assis.filter(a => a.projet === e).length), noms = projetsPresents(agents);
  if (!noms.length) noms.push(agents.length ? agents.reduce((a, b) => b.depuis > a.depuis ? b : a).projet : '');
  const voulu = calculer(noms.map(e => [e, nb(e)]).sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)), agents.filter(a => a.etat === 'pause').length, agents.length);
  const aire = f => f.NX + f.NY, manque = !forme_ || agents.length && noms.some(e => nb(e) > bureaux.filter(b => b.equipe === e).length || !bureaux.some(b => b.equipe === e)) || agents.filter(a => a.etat === 'pause').length > forme_.places;
  if (manque || voulu.cle === forme_.cle && aire(voulu) >= aire(forme_) - .1) calme = Date.now(); const connus = new Set(); let vieux = null;
  if (tr) encore ||= manque; // une transition se termine avant la suivante
  else if (manque || Date.now() - calme > 20000) { for (const id of persos.keys()) connus.add(id); vieux = { bureaux, meubles, persos: new Map(persos), horloge: forme_ && placeHorloge() }; amenager(voulu); persos.clear(); calme = Date.now(); }
  const ids = new Set(agents.map(a => a.id)); for (const id of feux.keys()) if (!ids.has(id)) feux.delete(id);
  for (const [id, p] of persos) if (!ids.has(id) && !p.part) { p.part = true; for (const b of [...bureaux, ...coins]) if (b.qui === id) b.qui = null; aller(p, { type: 'sortie', t: ENTREE }); }
  const rang = { attend: 0, travail: 1, pause: 2 }, now = heure(), ordre = [...agents].sort((a, b) => rang[a.etat] - rang[b.etat] || (b.depuis || 0) - (a.depuis || 0));
  for (const a of agents) { const p = persos.get(a.id); if (p && !p.part) p.d = a; } // tous les états d'abord : un bureau quitté à l'instant est déjà libre
  for (const b of bureaux) if (b.qui && persos.get(b.qui)?.d.projet !== b.equipe) b.qui = null; // passé sur un autre projet : il change d'îlot
  // Jeux : deux agents AFK à la console, puis un par borne d'arcade. Les joueurs gardent leur place, les derniers arrivés comblent les trous.
  const jeux = coins.filter(c => c.duo !== undefined || c.borne !== undefined).sort((a, b) => (a.duo === undefined) - (b.duo === undefined)), afk = agents.filter(a => a.etat === 'pause').sort((a, b) => (b.depuis || 0) - (a.depuis || 0)), joueurs = new Set(), cafe = coins.find(c => c.cafe), frais = a => now - a.depuis < 120000;
  if (cafe) {
    const q = afk.find(a => a.id === cafe.qui), neuf = afk.find(a => frais(a) && !jeux.some(c => c.qui === a.id)); if (cafe.qui && !q) cafe.qui = null;
    if (neuf && (!q || !frais(q))) { for (const c of coins) if (c.qui === neuf.id) c.qui = null; cafe.qui = neuf.id; } else if (q && !frais(q)) cafe.qui = null;
    if (cafe.qui) afk.splice(afk.findIndex(a => a.id === cafe.qui), 1);
  }
  for (const c of jeux) if (c.qui && !(afk.some(a => a.id === c.qui) && (c.borne !== undefined || afk.length > 1))) c.qui = null;
  for (const c of jeux) {
    if (!c.qui && (c.borne !== undefined || afk.length > 1)) {
      const a = afk.find(a => !jeux.some(d => d.qui === a.id)) || (c.duo !== undefined && afk.find(a => !joueurs.has(a.id) && !jeux.some(d => d.duo !== undefined && d.qui === a.id)));
      if (a) { for (const d of coins) if (d.qui === a.id) d.qui = null; c.qui = a.id; }
    }
    if (c.qui) joueurs.add(c.qui);
  }
  for (const a of ordre) {
    let p = persos.get(a.id), neuf = false;
    if (!p || p.part) { p = { id: a.id, x: PORTE, y: COULOIR, noeud: ENTREE[0], route: [], dos: false, miroir: true, but: null, d: a, part: false, saut: null, v: 0, pose: 999 }; persos.set(a.id, p); neuf = true; }
    p.d = a; p.dort = a.etat === 'pause' && !joueurs.has(a.id) && now - a.depuis > 7 * 60000;
    let b = bureaux.find(b => b.qui === a.id), but = null; const occupe = c => c.qui === a.id;
    if (a.etat === 'pause') {
      let c = coins.find(occupe); if (c && (p.dort && !c.assis || c.lit && !p.dort || forme_.type === 'chambre' && p.dort && !c.lit)) { c.qui = null; c = null; }
      if (!c) { const l = coins.filter(c => !c.qui && c.duo === undefined && c.borne === undefined && (!p.dort || c.assis) && (forme_.type !== 'chambre' || !!c.lit === p.dort)); c = l.length ? l[hash(a.id) % l.length] : null; if (c) c.qui = a.id; }
      if (c) but = c;
    } else for (const c of coins) if (occupe(c)) c.qui = null;
    if (a.etat !== 'pause') { // un bureau attitré, cédé seulement si un collègue actif en manque
      if (!b) { const l = bureaux.filter(b => b.equipe === a.projet); b = l.find(b => !b.qui) || l.find(b => persos.get(b.qui)?.d.etat === 'pause'); if (b) b.qui = a.id; }
      but = b || null;
    }
    if (!but) continue; // la pièce est calculée pour que ça n'arrive pas
    if (p.but !== but) aller(p, but);
    if (neuf && (premier || connus.has(a.id))) { p.route = []; p.noeud = but.t[0]; p.x = p.noeud.x; p.y = p.noeud.y; } else if (neuf && a.chef) confier(a.chef, a.id);
  }
  if (vieux) { oublierPapiers(); if (!premier && !CALME) glisser(vieux); else if (vigile) ancrer(); if (vigile?.part) vigile.route = [ENTREE[0]]; dimensionner(true); }
  premier = false;
}
// ---------- Gardien ----------
// Il n'est d'aucune équipe et n'a pas de bureau. Il se poste à côté de l'agent qu'il contrôle, ou de l'agent Claude à qui une action vient d'être refusée ; entre deux contrôles, il fait sa ronde.
const occupe = id => { const p = persos.get(id); return p && !p.part && p.d.etat !== 'pause' && bureaux.find(b => b.qui === id) || null; };
function poste(b) { // à côté du siège, d'un côté ou de l'autre selon la place libre
  if (HABIT.poste) return HABIT.poste(b);
  const allee = c => b.mi ? [b.x - .78, b.y + c] : [b.x + c, b.y - .78], lieu = c => b.mi ? [b.x + .1, b.y + c] : [b.x + c, b.y + .1], pris = c => [lieu(c), allee(c)].some(([x, y]) => x > NX - .1 || y > NY - .1 || meubles.some(m => x > m.b[0] - .15 && x < m.b[1] + .15 && y > m.b[2] - .15 && y < m.b[3] + .15)), c = pris(1.1) ? -1.1 : 1.1;
  return { garde: b.qui, pose: 'garde', miroir: !!b.mi !== c < 0, t: trajet([lieu(c), allee(c), ...b.t.slice(2).map(q => [q.x, q.y])]) };
}
const detour = i => ({ pose: 'debout', miroir: i % 2 > 0, t: trajet([[(forme_.type === 'chambre' ? [1, 2.3] : [NX - 1, NX / 2, 1.2])[i % (forme_.type === 'chambre' ? 2 : 3)], COULOIR]]) });
const GARDIEN_D = { id: 'vigile', nom: 'Gardien', gardien: true, projet: '', equipe: 'codex', etat: 'travail', genre: 'garde', action: 'Fait sa ronde', depuis: 0 };
function viser(but, d = but.garde && persos.get(but.garde)?.d) { const v = vigile; v.d = { ...v.d, chef: but.garde, action: d ? `${v.liste?.some(s => s.id === but.garde && s.refus) ? 'Action refusée ·' : 'Surveille'} ${nomCourt(d)}` : 'Fait sa ronde' }; return but; }
function ancrer() { const v = vigile, b = occupe(v.d.chef), but = viser(b ? poste(b) : detour(v.tour)); v.but = but; v.noeud = but.t[0]; v.x = v.noeud.x; v.y = v.noeud.y; v.route = []; v.saut = null; } // la pièce a changé
function surveiller(s) { // s : { surveille: [{ id, verifie, refus }] }, ou rien quand il n'a plus rien à contrôler
  if (!s) { if (vigile && !vigile.part) { vigile.part = true; vigile.d = { ...vigile.d, chef: undefined, action: 'Rentre' }; aller(vigile, { type: 'sortie', t: ENTREE }); if (CALME) vigile = null; } return; }
  if (!vigile || vigile.part) vigile = { id: 'vigile', x: PORTE, y: COULOIR, noeud: ENTREE[0], route: [], dos: false, miroir: true, but: null, saut: null, v: 0, pose: 999, tour: 0, attente: 0, ...vigile, part: false, d: GARDIEN_D };
  vigile.liste = s.surveille;
}
function ronde(dt) {
  const v = vigile; if (!v || v.part || tr || v.route.length) return; v.attente -= dt;
  const c = v.liste.find(s => s.verifie && occupe(s.id)), la = v.d.chef; if (la && !occupe(la)) v.attente = 0;
  if (c ? la === c.id || la && v.attente > 0 : v.attente > 0) return; // un contrôle passe avant la ronde ; il reste au moins six secondes à chaque poste
  const l = v.liste.filter(s => occupe(s.id)); if (!c) v.tour++;
  aller(v, viser(c ? poste(occupe(c.id)) : l.length && v.tour % 3 ? poste(occupe(l[v.tour % l.length].id)) : detour(v.tour))); v.attente = c ? 6000 : 40000;
}
function avancer(dt) {
  ronde(dt);
  if (tr) glissade(dt); for (const q of spectres) q.t += dt; if (spectres.length) spectres = spectres.filter(q => q.t < FONDU);
  for (const [id, p] of vigile ? [...persos, ['vigile', vigile]] : persos) {
    // il accélère au départ et ralentit en arrivant
    let L = 0, a = p; for (const q of p.route) { L += Math.hypot(q.x - a.x, q.y - a.y); a = q; } if (p.route.length && L < .001) { p.noeud = p.route.at(-1); p.route = []; } const x0 = p.x, y0 = p.y; p.v = L ? Math.min(p.v + dt * .011, p === vigile ? 2.6 : 3.5, .5 + Math.sqrt(12 * L)) : 0; let reste = dt * p.v / 1000;
    while (reste > 0 && p.route.length) {
      const q = p.route[0], dx = q.x - p.x, dy = q.y - p.y, d = Math.hypot(dx, dy);
      if (d > .02) { const h = Math.abs(dx) > Math.abs(dy); p.dos = h ? dx < 0 : dy < 0; p.miroir = h ? dx > 0 : dy < 0; }
      if (d <= reste) { p.x = q.x; p.y = q.y; p.noeud = q; p.route.shift(); reste -= d; } else { p.x += dx / d * reste; p.y += dy / d * reste; reste = 0; }
    }
    p.pas = (p.pas || 0) + Math.hypot(p.x - (p.ax ?? x0), p.y - (p.ay ?? y0)); p.ax = p.x; p.ay = p.y; // les jambes suivent le chemin parcouru
    p.auBureau = !bouge(p) && p.but?.equipe !== undefined;
    // changement de posture : l'ancienne s'efface pendant que la nouvelle apparaît
    const cle = bouge(p) ? 'marche' : p.but; if (p.vu && p.vu.cle !== cle && !CALME) { if (!p.vu.but?.lit || p.vu.cle === 'marche') spectres.push({ ...p.vu, t: 0 }); p.pose = 0; } else p.pose += dt;
    p.vu = { cle, id, d: p.d, x: p.x, y: p.y, but: p.but, dos: p.dos, miroir: p.miroir, dort: p.dort, pas: p.pas, auBureau: p.auBureau, route: cle === 'marche' ? [0] : [], saut: p.saut && { ...p.saut } };
    if (p.part && !p.route.length) { if (p === vigile) vigile = null; else persos.delete(id); if (choisi === id && !lecture.open) choisi = null; }
  }
}

// ---------- Rendu ----------
const cv = document.getElementById('jeu'), toile = cv.getContext('2d', { alpha: false }), scene = document.getElementById('scene');
let ctx = toile, CX = 0, CY = 0, fond = null, ciel = null, tampon = null, voile = 1, av = -1e9;
const pos = (x, y, z = 0) => [(x - y) * AX, (x + y) * AY - z * U]; // pixels de base
// La pièce est dessinée nette pour une vue (K, CX, CY). La caméra peut s'en écarter : l'image nette est alors étirée et déplacée, par-dessus un
// aperçu de la pièce entière, puis redessinée nette dès que la caméra s'arrête. m : largeur prise par le panneau de droite.
const cam = { z: 1, x: 0, y: 0, m: 0 }, cible = { z: 1, x: null, y: null }; let ancre = null, touche = -1e9, apercu = null, vue = null, replie = false;
const envergure = () => [(NX + NY) * AX + 60, (NX + NY) * AY + (HM + .5) * U + 40 + auDessus()], auDessus = () => HABIT.auDessus?.() || 0, marge = () => replie && !lecture.open || innerWidth < 900 ? 0 : 420;
// Le tableau du PC et des quotas occupe le coin en haut à gauche. La pièce s'écarte à droite et vers le bas, et rétrécit un peu s'il le faut, pour que l'horloge reste visible.
const TABLEAU = 326, horlogeX = () => { if (!forme_) return 0; const q = placeHorloge(); return (HABIT.bordGauche?.() ?? pos(q.x, q.y)[0]) + (NY - NX) * AX / 2; }; // depuis le milieu de la pièce
const ajuste = m => { const [bw, bh] = envergure(), l = scene.clientWidth - m, k = Math.max(.15, Math.min(1.15, l / bw, scene.clientHeight / bh)), d = (l - TABLEAU) / (bw / 2 - horlogeX()); return d < k && d > k * (HABIT.bordGauche ? .6 : .8) ? d : k; };
const ecart = () => { const l = scene.clientWidth - cam.m, k = ajuste(cam.m); return Math.max(0, Math.min(TABLEAU - l / 2 - horlogeX() * k, (l - envergure()[0] * k) / 2)); };
const zMax = () => Math.max(1.2, 1.7 / DPR / ajuste(marge()));
const descente = () => Math.max(0, Math.min(44, (scene.clientHeight - envergure()[1] * ajuste(cam.m)) / 2 - 16));
function cadre() { const k = ajuste(cam.m) * cam.z; return { K: k, CX: ((scene.clientWidth - cam.m) / 2 + ecart()) / k + (NY - NX) * AX / 2 + cam.x, CY: (scene.clientHeight / 2 + descente()) / k - envergure()[1] / 2 + HM * U + 30 + auDessus() + cam.y }; }
function camera(dt) { // rend vrai tant que la caméra n'est pas arrivée
  const e = CALME ? 1 : 1 - Math.exp(-Math.min(50, dt) / 85), vers = (a, b, p) => Math.abs(b - a) < p ? b : a + (b - a) * e, m = marge(), [bw, bh] = envergure(), z = cam.z;
  cam.m = vers(cam.m, m, .5); cam.z = Math.abs(Math.log(cible.z / cam.z)) < .002 ? cible.z : cam.z * (cible.z / cam.z) ** e;
  if (ancre) { const c = cadre(); cam.x += ancre.x / c.K - c.CX - ancre.wx; cam.y += ancre.y / c.K - c.CY - ancre.wy; if (cam.z === cible.z) ancre = null; } // le point sous la souris reste sous la souris
  if (cible.x !== null) { cam.x = vers(cam.x, cible.x, .5); cam.y = vers(cam.y, cible.y, .5); if (cam.x === cible.x && cam.y === cible.y) cible.x = cible.y = null; }
  cam.x = Math.max(-bw / 2, Math.min(bw / 2, cam.x)); cam.y = Math.max(-bh / 2, Math.min(bh / 2, cam.y));
  return cam.m !== m || cam.z !== cible.z || cible.x !== null;
}
const decale = v => Math.abs(v.K - K) > 1e-6 || Math.abs(v.CX - CX) > .01 || Math.abs(v.CY - CY) > .01;
function peindreDecor(w, h, z, x, y) { const c = document.createElement('canvas'); c.width = w; c.height = h; g = c.getContext('2d'); g.setTransform(z, 0, 0, z, x * z, y * z); OX = OY = 0; if (!eteinte) enseignes = new Map(); decor(); g = null; return c; }
function recadrer(garder) { const v = cadre(), vieux = fond; if (v.K !== K) vider(images); ({ K, CX, CY } = v); fond = peindreDecor(cv.width, cv.height, K * DPR, CX, CY); if (!garder) jeter(vieux); ancien = null; vider(pannes); } // garder : l'ancien décor sert encore, à la transition
function dimensionner(anime) {
  if (!NX || SERIEUX) return; const w = scene.clientWidth, h = scene.clientHeight; if (!w || !h) return; const avant = fond && { fond, K, CX, CY, DPR, vue: vue || { K, CX, CY } }; DPR = devicePixelRatio || 1;
  const cw = Math.round(w * DPR), ch = Math.round(h * DPR); if (cv.width !== cw) cv.width = cw; if (cv.height !== ch) cv.height = ch; cv.style.width = w + 'px'; cv.style.height = h + 'px';
  if (!fond) cam.m = marge(); cible.z = Math.min(cible.z, zMax()); jeter(apercu?.c); apercu = null; vider(images); recadrer(true);
  const d = ciel = toile.createRadialGradient(cw / 2, ch / 2, 0, cw / 2, ch / 2, Math.max(cw, ch) * .7); HABIT.ciel.forEach((k, i) => d.addColorStop(i, selon(...k)));
  if (HABIT.autour) { const c = document.createElement('canvas'); c.width = cw; c.height = ch; g = c.getContext('2d'); g.fillStyle = d; g.fillRect(0, 0, cw, ch); g.scale(DPR, DPR); HABIT.autour(cw / DPR, ch / DPR); g = null; ciel = toile.createPattern(c, 'no-repeat'); jeter(c); } // ce qu'on voit autour de la pièce
  const couche = tr && anime === true && avant && avant.fond.width === cw && avant.fond.height === ch ? avant : null; if (tr) { jeter(tr.couche?.fond); tr.couche = couche; } if (!couche) jeter(avant?.fond);
  av = performance.now(); image_(av); av = performance.now(); // le temps passé à dessiner la nouvelle pièce ne mange pas la transition
}
// La fenêtre et la scène annoncent toutes deux un changement de taille : la pièce ne se redessine qu'une fois.
function suivreTaille() { const d = devicePixelRatio || 1; if (!fond || DPR !== d || cv.width !== Math.round(scene.clientWidth * d) || cv.height !== Math.round(scene.clientHeight * d)) dimensionner(); }
function trier(o) { // ordre du fond vers l'avant selon les emprises au sol
  const n = o.length, avant = o.map(() => []), vu = new Uint8Array(n), r = [];
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
    const a = o[i].b, b = o[j].b, ab = a[1] <= b[0] + .01 || a[3] <= b[2] + .01, ba = b[1] <= a[0] + .01 || b[3] <= a[2] + .01;
    if (ab && ba) continue; const d = ab || (!ba && a[0] + a[1] + a[2] + a[3] <= b[0] + b[1] + b[2] + b[3]); d ? avant[j].push(i) : avant[i].push(j);
  }
  const f = i => { if (vu[i]) return; vu[i] = 1; avant[i].forEach(f); r.push(o[i]); }; for (let i = 0; i < n; i++) f(i); return r;
}
const occupant = f => { const c = coins.find(f), p = c?.qui && persos.get(c.qui); return p && !bouge(p) ? p : null; };
function objets(t) {
  const o = [], tic = (ms, n) => CALME ? 0 : Math.floor(t / ms) % n;
  const auLit = occupant(c => c.lit), dormeur = auLit && look(auLit.d), partie = occupant(c => c.duo === 0) && occupant(c => c.duo === 1);
  const sous_ = (a, f) => { const v = voile; voile = v * a; f(); voile = v; };
  for (const m of tr ? [...meubles, ...tr.partis.meubles] : meubles) if (m.projet === undefined) o.push({ b: m.b, f() { const s = m.lit ? lit(teinte(forme_.droit.ilots[0].nom), m.parti ? null : dormeur) : m.n === 'pouf' ? pouf(m.i) : m.n === 'console' ? ecranDuel(partie ? tic(300, 12) + 1 : 0) : m.n === 'cafe' ? cafetiere(occupant(c => c.cafe) ? tic(400, 3) + 1 : 0) : m.n === 'borne' ? borne(m.i, occupant(c => c.borne === m.i) ? tic(300, 6) : 0) : m.n === 'chat' && !HABIT.meubles?.chat ? vieChat(t) : meuble(m.n, dessinDe(m.n)[5] ? tic(...dessinDe(m.n)[5]) : 0); sous_(m.voile ?? 1, () => pose(s, ...pos(m.x, m.y))); } });
  if (HABIT.objets) HABIT.objets(o, t, sous_); // pas de bureaux : les champignons et ceux qui les combattent
  else for (const b of tr ? [...bureaux, ...tr.partis.bureaux] : bureaux) {
    const mi = !!b.mi, e = (x0, x1, y0, y1) => mi ? [b.x + y0, b.x + y1, b.y + x0, b.y + x1] : [b.x + x0, b.x + x1, b.y + y0, b.y + y1], q = pos(b.x, b.y), p = b.qui && persos.get(b.qui), ici = p?.auBureau ? p : null, k = teinte(b.equipe);
    const etat = ici ? ici.d.etat : 'vide', l = ici && look(ici.d), dec = ici ? hash(ici.id) % 900 : 0, lent = ici && /pense|lit|equipe/.test(ici.d.genre), v = CALME ? 0 : Math.floor(t / (lent ? 900 : 200) + hash(b.qui || '') % 2) % 2, souffle = CALME || !ici ? 0 : Math.sin((t + dec) / 700) * 1.5, jet = ici && !(ici.d.etat === 'attend' && enPanne(ici.d)) ? gesteDe(ici.id) : '', leve = /vise|lance/.test(jet), cafe = ici?.d.genre === 'cafe' && !leve ? pauseCafe(t + dec * 7) : null, att = etat === 'attend', bas = att && enPanne(ici.d), attente = att ? patience(ici.d, heure()) : 0; // attente : 0 il attend, 1 il s'impatiente, 2 il dort
    const flammes = ici ? feuDe(ici, t) : [], brule = devant => { for (const [n, a] of flammes) if (devant || n > 2) sous_(a * presence(ici), () => pose(feu(n, devant, (tic(100, 8) + b.n * 3) % 8), ...q, mi)); };
    o.push({ b: e(-.4, .4, -.45, .45), f() { sous_(b.voile ?? 1, () => pose(siege(k), ...q, mi)); const parti = spectres.find(q => q.auBureau && q.but === b); if (parti) sous_(1 - parti.t / FONDU, () => pose(auBureau(look(parti.d), 'travail'), ...q, mi)); if (ici) sous_(presence(ici), () => { const tangue = (att && !bas && attente < 2 && !CALME ? Math.sin(t / (attente ? 110 : 180)) * 3 : 0) + secousse(ici.id); pose(auBureau(l, jet || (cafe?.boit ? 'content' : att ? poseSignal(ici.d, heure(), mi) : !CALME && Math.floor(t / 200 + dec) % 23 === 0 ? 'clin' : 'travail')), q[0] + tangue, q[1], mi, souffle); }); } });
    if (HABIT.etabli) { // pas de bureau ni d'écran : ce qu'il fabrique, selon ce qu'il fait
      const g_ = !ici || etat === 'pause' ? 'vide' : bas ? 'panne' : att ? 'attend' : ici.d.genre, av = ici?.d.avancement, f_ = CALME ? 0 : Math.floor((t + dec) / (lent ? 420 : 170)) % 4;
      o.push({ b: e(-1, 1.18, .62, 1.42), f() {
        sous_(b.voile ?? 1, () => pose(HABIT.etabli(g_, k, f_, mi, av ? Math.round(av.fait / av.total * 6) / 6 : .5), ...q, mi)); brule(false);
        if (ici) sous_(presence(ici), () => { pose(cafe ? brasCafe(l, cafe.geste, cafe.vapeur) : bas ? effondre(l, ici.d.signal) : !att && !leve && HABIT.manie?.(g_, l, f_) || brasClavier(l, att ? 0 : v, att || leve), q[0] + (bas ? secousse(ici.id) : 0), q[1], mi); if (att) pose(ecranSignal(ici.d.signal || 'question', mi), ...q, mi); }); brule(true);
      } }); continue;
    }
    o.push({ b: e(-1, 1.18, .62, 1.42), f() {
      sous_(b.voile ?? 1, () => pose(table(b.n, bas ? 'pause' : etat, k), ...q, mi)); brule(false); // en panne, son poste s'éteint
      if (ici) sous_(presence(ici), () => pose(cafe ? brasCafe(l, cafe.geste, cafe.vapeur) : bas ? effondre(l, ici.d.signal) : brasClavier(l, att ? attente === 1 && tic(1600, 2) ? tic(200, 2) : 0 : v, att || leve), q[0] + (bas ? secousse(ici.id) : 0), q[1], mi)); // impatient, il tapote sur la table
      sous_(b.voile ?? 1, () => pose(moniteur(ici && etat !== 'pause' && !bas ? ici.d.genre : 'eteint', mi, ici && lisere(teinte(ici.d.projet))), ...q, mi)); if (att) sous_(presence(ici), () => pose(ecranSignal(ici.d.signal || 'question', mi), ...q, mi)); brule(true);
    } });
  }
  for (const p of vigile ? [...persos.values(), vigile] : persos.values()) if (!p.auBureau && p !== auLit) o.push({ b: [p.x - .24, p.x + .24, p.y - .24, p.y + .24], devant: 1, f: () => sous_(presence(p), () => dessinerPerso(p, t)) });
  for (const p of spectres) if (!p.auBureau) o.push({ b: [p.x - .24, p.x + .24, p.y - .24, p.y + .24], devant: 1, f: () => sous_(1 - p.t / FONDU, () => dessinerPerso(p, t)) });
  papiersAuSol(o); return trier(o);
}
// Il attend son équipe : la tasse à la main, puis une gorgée toutes les six secondes. geste : 0 il la tient, 1 il la lève, 2 il boit.
function pauseCafe(t) { const c = t % 6000, geste = CALME || c < 3600 ? 0 : c < 3800 || c >= 5200 && c < 5400 ? 1 : c < 5200 ? 2 : 0; return { geste, boit: geste === 2 || !CALME && c >= 5200, vapeur: CALME ? 0 : Math.floor(t / 400) % 3 }; }
function dessinerPerso(p, t) {
  const l = look(p.d), dec = hash(p.id) % 4000, [x0, y] = pos(p.x, p.y, p.saut?.h || 0), x = x0 + secousse(p.id), c = p.but;
  if (bouge(p) || !c) { pose(debout(l, p.dos, 'marche', Math.floor((p.pas || 0) / .34) % 6), x, y, p.miroir, 0, Math.abs(p.y - COULOIR) < .05 ? Math.max(0, Math.min(1, (p.x - .1) / .7)) : 1); return; }
  const s = CALME ? 0 : Math.sin((t + dec) / 900) * 1.2;
  if (c.assis && c.dos) { pose(assisDos(l, p.dort), x + (c.duo !== undefined && !CALME && !HABIT.sobre ? Math.round(Math.sin((t + dec) / 260) * 3) : 0), y, true, s * .5); return; } // le joueur se penche avec la manette
  if (c.assis) { pose(lounge(l, p.dort, 0), x, y - (c.canape ? 8 : 0), !!c.miroir, s); return; }
  let geste = c.pose || 'debout', f = 0;
  
  if (geste === 'boit') f = !CALME && (t + dec) % 5000 < 1300 ? 1 : 0;
  pose(debout(l, !!c.dos && geste !== 'debout', geste, f), x, y, c.miroir, s * .5);
}
const POLICE = '"Segoe UI",system-ui,sans-serif';
const taille = () => Math.max(11, Math.min(16, K * 24)) * DPR;
// Une ligne garde sa largeur et, si elle déborde, sa coupure. Limiter le nombre de textes conservés.
const lignesBulles = new Map();
function mesurerLigne(texte, graisse, t, max = Infinity) {
  const cle = `${graisse}|${t}|${max}|${texte}`, connue = lignesBulles.get(cle);
  if (connue) return connue;
  ctx.font = `${graisse} ${t}px ${POLICE}`;
  let largeur = ctx.measureText(texte).width;
  if (largeur > max) {
    let a = 0, b = texte.length;
    while (a < b) {
      const m = (a + b + 1) >> 1;
      if (ctx.measureText(texte.slice(0, m) + '…').width <= max) a = m;
      else b = m - 1;
    }
    texte = texte.slice(0, a).trimEnd() + '…';
    largeur = ctx.measureText(texte).width;
  }
  const ligne = { texte, largeur };
  if (lignesBulles.size >= 512) lignesBulles.clear();
  lignesBulles.set(cle, ligne);
  return ligne;
}
const dedans = (v, max = 1e9) => (cam.z !== 1 || cam.x || cam.y) ? v : Math.max(4, Math.min(max, v)); // vue d'ensemble : les étiquettes restent dans l'image ; caméra déplacée : elles suivent leur agent
const droite = () => cv.width - marge() * DPR - 4; // le bord que le panneau laisse libre
// Deux étiquettes ne se recouvrent pas : la plus importante garde sa place, les suivantes prennent la place libre la plus proche, plutôt vers le haut pour laisser voir les visages.
// Celle d'un agent qui marche ne pousse personne. S'il n'y a pas de place tout près, l'étiquette reste où elle est.
const ECARTS = [];
for (let a = -5; a <= 5; a += .5) for (let b = -6; b <= 1.5; b += .5) ECARTS.push([a, b, Math.hypot(a, b > 0 ? b * 2.5 : b)]);
ECARTS.sort((a, b) => a[2] - b[2]);
// En Jeu, une bulle s'écarte davantage : elle contourne l'enseigne de son équipe.
const LOIN = []; for (let a = -9; a <= 9; a += .5) for (let b = -6; b <= 5; b += .5) LOIN.push([a, b, Math.hypot(a, b > 0 ? b * 1.6 : b)]);
LOIN.sort((a, b) => a[2] - b[2]);
// Seules les étiquettes précédentes influencent la place de la suivante.
// Au premier changement de géométrie, recalculer la suite dans l'ordre de priorité.
const placesBulles = [], posees = [];
let indicePlace = 0, reserve = '', reservees = 0;
function reserver(l) { // ce qu'aucune étiquette ne doit couvrir : les enseignes de la clairière
  l = l.map(b => b.map(Math.round)); const cle = JSON.stringify(l); if (cle === reserve) return;
  reserve = cle; reservees = l.length; placesBulles.length = 0; posees.splice(0, Infinity, ...l);
}
// L'étiquette se pose au-dessus de la tête ou, pour ceux qui sont devant le champignon, sous leurs pieds.
const hautDe = (p, sy, h) => HABIT.auPied?.(p) ? ecranDe(...pos(p.x, p.y, -.14))[1] : sy - h;
function caser(p, blocs) { // blocs : les rectangles de l'étiquette, [gauche, haut, droite, bas]
  if (bouge(p)) return [0, 0];
  const t = taille(), e = 2 * DPR, bord = droite(), i = indicePlace++, place = placesBulles[i];
  if (place && place.t === t && place.e === e && place.bord === bord && place.blocs.length === blocs.length &&
      blocs.every((b, j) => b.every((v, k) => v === place.blocs[j][k]))) return place.decalage;
  placesBulles.length = i;
  posees.length = i ? placesBulles[i - 1].fin : reservees;
  const G = Math.min(...blocs.map(b => b[0])), H = Math.min(...blocs.map(b => b[1])), D = Math.max(...blocs.map(b => b[2]));
  function libre(x, y, l = posees) {
    for (const o of l) for (const b of blocs) {
      if (b[0] + x < o[2] + e && b[2] + x > o[0] - e && b[1] + y < o[3] + e && b[3] + y > o[1] - e) return false;
    }
    return true;
  }
  const chercher = l => (reservees ? LOIN : ECARTS).find(([a, b, d]) => (!d || G + a * t >= 4 && H + b * t >= 4 && D + a * t <= bord) && libre(a * t, b * t, l));
  const [a, b] = chercher() || reservees && chercher(posees.slice(0, reservees)) || [0, 0]; // sans place libre, une étiquette en couvre une autre plutôt qu'une enseigne
  const dx = Math.round(a * t), dy = Math.round(b * t), decalage = [dx, dy];
  for (const [g, h, d, f] of blocs) posees.push([g + dx, h + dy, d + dx, f + dy]);
  placesBulles.push({ t, e, bord, blocs, decalage, fin: posees.length });
  return decalage;
}
const ecranDe = (x, y) => [(x + CX) * K * DPR, (y + CY) * K * DPR];
// Bulle : verre sombre, liseré du projet, nom puis action. L'icône de l'action est sur l'écran de l'agent. Le jaune plein est réservé à ceux qui attendent.
// Couleurs des bulles : verre sombre la nuit, papier blanc le jour.
const VERRES = [{ fond: 'rgba(19,15,46,.94)', ombre: 'rgba(4,3,14,.7)', texte: '#f6f2ff', doux: '#b9aee6', puce: '#cfc6f5', rail: 'rgba(255,255,255,.16)', fini: '#7df0ab', lien: '#d9d0ff' }, { fond: 'rgba(255,255,255,.97)', ombre: 'rgba(38,50,63,.32)', texte: '#1d2733', doux: '#566373', puce: '#566373', rail: 'rgba(38,50,63,.14)', fini: '#1f8757', lien: '#33475c' }], verre = () => HABIT.verre || VERRES[+CLAIR], lisere = k => CLAIR ? melange(k, '#101820', .22) : k;
const bulles = new Map();
// Claude, Codex ou Antigravity : une petite étiquette entre la bulle et la tête. Ses couleurs ne sont celles d'aucun projet.
// Au-dessus de la bulle, ce qu'il fait travailler sur le PC : CPU en bleu, GPU en vert, remplis selon la part prise. Une flamme marque le plus gourmand de tous.
const puces = d => { const c = d.conso; return !c ? [] : [['CPU', c.cpu, '#2f6fe0'], ['GPU', c.gpu, '#3f8f1c']].filter(p => p[1]).map(([nom, n, k]) => ({ texte: `${nom} ${n} %`, n, k, feu: !!c.premier && n === Math.max(c.cpu || 0, c.gpu || 0) })); };
// Encore au-dessus, les gros logiciels qu'il fait tourner : « Unreal : build ». Deux au plus, le dernier lancé d'abord.
const pucesLogiciels = d => { const l = d.logiciels || []; return l.slice(0, 2).map((x, i) => ({ texte: x.nom + (x.quoi ? ` : ${x.quoi.toLowerCase()}` : '') + (i && l.length > 2 ? ` +${l.length - 2}` : ''), k: '#a78bfa', point: true })); };
// w : l'étiquette ; rangs : les lignes de pastilles, de bas en haut ; wl : la plus large ; haut : la place prise sous la bulle ; dessus : celle prise au-dessus ; coin : ce que les pastilles laissent au signe « nouvelle conversation »
// Chaque relevé fournit un nouvel objet par agent. Entre deux relevés, seule la taille peut changer.
const mesuresIA = new WeakMap();
function mesurerIA(d, t) {
  const connue = mesuresIA.get(d);
  if (connue?.t === t) return connue;
  ctx.font = `700 ${t * .82}px ${POLICE}`; const w = Math.ceil(ctx.measureText(nomIA(d.equipe)).width + t), h = Math.round(t * 1.25), jeu = Math.round(t * .22), ecart = Math.round(t * .25);
  const rangs = [], textes = [];
  for (const l of [puces(d), pucesLogiciels(d)]) {
    if (!l.length) continue;
    let wl = -ecart;
    for (const p of l) {
      textes.push(p.texte + p.feu);
      p.w = Math.ceil(ctx.measureText(p.texte).width + t * (p.feu ? 1.95 : p.point ? 1.6 : 1));
      wl += p.w + ecart;
    }
    rangs.push({ l, wl });
  }
  const ia = { t, cle: textes.join(), w, rangs, wl: Math.max(0, ...rangs.map(r => r.wl)), ecart, h, jeu, haut: h + Math.round(t * .4), dessus: rangs.length * (h + jeu), coin: rangs.length && d.contexte?.niveau ? Math.round(t) : 0 };
  mesuresIA.set(d, ia);
  return ia;
}
function etiquetteIA(c, d, m, x, y, t) { // x : son milieu ; y : le bas de la bulle
  const fond = { claude: '#c2542f', antigravity: '#1a5fd0' }[d.equipe]; y += m.jeu; c.save(); c.shadowColor = verre().ombre; c.shadowBlur = t * .5; c.shadowOffsetY = t * .12; c.fillStyle = fond || (CLAIR ? '#1b1d22' : '#ffffff'); c.beginPath(); c.roundRect(x - m.w / 2, y, m.w, m.h, m.h / 2); c.fill(); c.restore();
  c.font = `700 ${t * .82}px ${POLICE}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = fond || CLAIR ? '#ffffff' : '#14131c'; c.fillText(nomIA(d.equipe), x, y + m.h / 2 + t * .02);
}
const debutPuces = (m, x, w, i) => Math.round(x + Math.max((w - m.rangs[i].wl) / 2, !i && m.coin || -1e9)), hautPuces = (m, y, i) => y - (i + 1) * (m.h + m.jeu);
const blocsDe = (m, x, y, w, h) => { const d = Math.max(0, (m.w - w) / 2); return [[x - d, y, x + w + d, y + h + m.haut], ...m.rangs.map((r, i) => { const g = debutPuces(m, x, w, i), H = hautPuces(m, y, i); return [g, H, g + r.wl, H + m.h + m.jeu]; })]; }; // x, y, w, h : la bulle seule
function pucesConso(c, m, x, y, w, t) { // x, y, w : le coin haut gauche de la bulle et sa largeur
  c.font = `700 ${t * .82}px ${POLICE}`; c.textAlign = 'center'; c.textBaseline = 'middle';
  m.rangs.forEach((r, i) => { let g = debutPuces(m, x, w, i); for (const p of r.l) { puce(c, p, g, hautPuces(m, y, i), m.h, t); g += p.w + m.ecart; } });
}
function puce(c, p, x, y, h, t) {
  const f = new Path2D(); f.roundRect(x, y, p.w, h, h / 2); c.save(); c.shadowColor = p.feu ? 'rgba(255,110,30,.95)' : verre().ombre; c.shadowBlur = t * (p.feu ? .9 : .5); c.fillStyle = '#141824'; c.fill(f); if (p.feu) c.fill(f); c.restore();
  if (!p.point) { c.save(); c.clip(f); c.fillStyle = p.k; c.fillRect(x, y, Math.max(h * .3, p.w * Math.min(100, p.n) / 100), h); c.restore(); }
  c.save(); c.lineWidth = (p.feu ? 2 : 1) * DPR; c.strokeStyle = p.feu ? '#ff8a2a' : p.k; c.stroke(f); c.restore();
  if (p.feu) { c.save(); c.translate(x + t * .85, y + h / 2); c.scale(t / 22, t / 22); c.fillStyle = '#ff7a1f'; c.fill(new Path2D(FLAMME)); c.fillStyle = '#ffe08a'; c.fill(new Path2D('M0 10 C-5 10 -5 4 0 -1 C5 4 5 10 0 10Z')); c.restore(); }
  if (p.point) { c.fillStyle = p.k; c.beginPath(); c.arc(x + t * .68, y + h / 2, t * .22, 0, 7); c.fill(); }
  c.fillStyle = '#ffffff'; c.fillText(p.texte, x + p.w / 2 + (p.feu ? t * .42 : p.point ? t * .3 : 0), y + h / 2 + t * .02);
}
const FLAMME = 'M1 -13 C3 -7 10 -4 10 3 C10 9 5 12 0 12 C-5 12 -10 9 -10 3 C-10 -1 -7 -3 -6 -7 C-4 -6 -3 -4 -3 -2 C0 -5 1 -9 1 -13Z';
const deborde = (ia, w) => Math.max(0, Math.ceil((ia.w - w) / 2), Math.ceil((ia.wl - w) / 2), ia.coin && ia.wl + ia.coin - w); // les pastilles et l'étiquette peuvent être plus larges que la bulle
const patienteAuPoste = d => d.genre === 'cafe' && /^(?:En attente|Relayé à )/.test(d.action); // « En attente » et « Relayé à… » se lisent même quand la bulle est réduite
function bulle(p, x, y, vise, saut = 0) {
  const d = p.d, att = d.etat === 'attend', A = enPanne(d) ? PANNE : APPEL, k = att ? A.fond : lisere(d.gardien ? ACIER : teinte(d.projet)), V = verre(), t = taille(), petit = t * .88, [sx, sy] = ecranDe(x, y);
  const nom = vise ? d.nom : nomCourt(d), sous = d.etat === 'pause' ? `${relectures.has(p.id) ? 'À relire' : absent(d)} ${duree(heure() - d.depuis)}` : (patience(d, heure()) ? `${duree(heure() - d.depuis).replace('depuis ', '')} · ` : '') + d.action + (vise && d.conso?.quoi ? ` · ${d.conso.quoi}` : ''), long = d.contexte?.niveau || 0;
  const mini = !vise && !att && !patienteAuPoste(d) && K < .45; // beaucoup de monde : le nom suffit, l'écran montre l'action
  const cote = t * (mini ? .6 : .8), corps = t * (mini ? 2 : 2.9), max = (vise ? 440 : mini ? 340 * K : Math.max(K < .3 ? 120 : 150, 300 * K)) * DPR - cote * 2;
  const ia = mesurerIA(d, t), { texte: a, largeur: la } = mesurerLigne(nom, 600, t, max);
  const boule = d.relaye && !mini ? petit * 1.25 : 0, { texte: b, largeur } = mesurerLigne(mini ? '' : sous, att ? 600 : 400, petit, max - boule), lb = largeur + boule; // boule : la même que celles qu'ils se lancent (papier.js)
  const av = d.avancement, w = Math.ceil(Math.max(la, lb, av ? t * 5 : 0) + cote * 2), h = Math.round(corps + (av ? t * (mini ? .8 : 1.1) : 0)), r = t * (mini ? .6 : .75);
  let px = Math.round(dedans(sx - w / 2, droite() - w)), py = Math.round(dedans(hautDe(p, sy, h + ia.haut + ia.dessus))) + ia.dessus; const large = deborde(ia, w); if (!vise) { const [a, b] = caser(p, blocsDe(ia, px, py, w, h)); px += a; py += b + Math.round(saut * K * DPR); } const qx = Math.round(ia.w > w ? px + w / 2 : Math.max(px + ia.w / 2, Math.min(px + w - ia.w / 2, sx)));
  const m = Math.ceil(t * 2) + large, cle = [nom, d.equipe, ia.cle, sous, k, vise, w, h, qx - px, t, long, av ? av.fait + '/' + av.total : ''].join('|'); let im = bulles.get(cle); // dessinée une fois, puis reposée : les ombres coûtent cher
  if (!im) { im = document.createElement('canvas'); im.width = w + m * 2; im.height = h + ia.haut + ia.dessus + m * 2; const c = im.getContext('2d'), ecrit = (g, n) => c.font = `${g} ${n}px ${POLICE}`; c.translate(m - px, m + ia.dessus - py); c.textAlign = 'left'; c.textBaseline = 'middle'; peindre(c, ecrit); etiquetteIA(c, d, ia, qx, py + h, t); pucesConso(c, ia, px, py, w, t); if (bulles.size > 150) vider(bulles); bulles.set(cle, im); }
  poserImage(im, cle, px - m, py - ia.dessus - m);
  function peindre(c, ecrit) {
    const f = new Path2D(); f.roundRect(px, py, w, h, r);
    c.save(); c.shadowColor = att ? A.lueur : V.ombre; c.shadowBlur = t * (att ? 1.3 : .9); c.shadowOffsetY = att ? 0 : t * .2; c.fillStyle = att ? A.fond : V.fond; c.fill(f); c.restore();
    if (!att) { c.save(); c.globalAlpha = vise ? 1 : .6; c.strokeStyle = k; c.lineWidth = (vise ? 2 : 1.25) * DPR; c.lineJoin = 'round'; c.stroke(f); c.restore(); }
    if (long) aChanger(c, px + t * .15, py + t * .1, t * .72, CHARGES[long]);
    if (av) progres(c, av, px + cote, px + w - cote, py + corps + t * .1, t * (mini ? .72 : .8), att && A);
    const tx = px + cote; ecrit(600, t); c.fillStyle = att ? A.texte : V.texte; c.fillText(a, tx, py + corps / 2 - (mini ? -t * .05 : t * .56)); if (mini) return; ecrit(att ? 600 : 400, petit); c.fillStyle = att ? A.doux : V.doux; c.fillText(b, tx + boule, py + corps / 2 + t * .62); if (boule) boulette(c, tx + petit * .48, py + corps / 2 + t * .6, petit * .48, V.doux);
  }
}
// Le sujet est parti chez une autre conversation : une petite boule de papier devant « Relayé à… ».
function boulette(c, x, y, n, couleur) {
  c.save(); c.translate(x, y); c.scale(n / 22, n / 22); c.strokeStyle = couleur; c.lineWidth = 3.6; c.lineJoin = c.lineCap = 'round';
  c.stroke(new Path2D('M-20 -9 L-11 -20 L2 -17 L13 -21 L21 -8 L18 4 L22 13 L9 21 L-3 18 L-14 21 L-22 9 L-17 1Z M-11 -20 L-4 -6 L-17 1 M-4 -6 L9 -9 L13 -21 M9 -9 L18 4 L5 8 L-4 -6 M5 8 L9 21')); c.restore();
}
// Conversation trop longue : une pastille au coin de la bulle, avec le signe « nouvelle conversation ». Orange, puis rouge.
function aChanger(c, x, y, n, couleur) {
  c.save(); c.fillStyle = couleur; c.beginPath(); c.arc(x, y, n, 0, 7); c.fill(); c.translate(x, y); c.scale(n / 12, n / 12); c.strokeStyle = '#2a1405'; c.lineWidth = 2; c.lineCap = c.lineJoin = 'round';
  c.stroke(new Path2D('M-6 -5.500 h12 v8.500 h-7 l-3 3 v-3 h-2 z M0 -3.500 v4.500 M-2.250 -1.250 h4.500')); c.restore();
}
// Sa tâche : part des étapes finies.
function progres(c, av, X, D, Y, n, att) {
  c.save(); c.font = `700 ${n}px ${POLICE}`; c.textAlign = 'right'; c.textBaseline = 'middle'; const e = n * .46, L = D - X - c.measureText('100 %').width - n * .5;
  c.fillStyle = att ? att.rail : verre().rail; c.beginPath(); c.roundRect(X, Y - e / 2, L, e, e / 2); c.fill(); c.fillStyle = att ? att.texte : verre().fini;
  if (av.pct) { c.beginPath(); c.roundRect(X, Y - e / 2, Math.max(e, L * av.pct / 100), e, e / 2); c.fill(); } c.fillText(av.pct + ' %', D, Y + n * .04); c.restore();
}
// Petite fenêtre : la barre et l'étiquette, sans la bulle.
function barre(p, x, y) {
  const av = p.d.avancement, t = Math.round(taille()), k = lisere(teinte(p.d.projet)), n = t * .85, w = Math.round(t * 5.6), h = Math.round(t * 1.3), [sx, sy] = ecranDe(x, y), long = p.d.contexte?.niveau || 0, ia = mesurerIA(p.d, t), large = deborde(ia, w), m = Math.ceil(t * .8) + large, cle = ['barre', p.d.equipe, ia.cle, av.pct, k, t, long].join('|'); let im = bulles.get(cle);
  if (!im) {
    im = document.createElement('canvas'); im.width = w + m * 2; im.height = h + ia.haut + ia.dessus + m * 2; const c = im.getContext('2d'); c.translate(m, m + ia.dessus); etiquetteIA(c, p.d, ia, w / 2, h, t); pucesConso(c, ia, 0, 0, w, t);
    c.save(); c.shadowColor = verre().ombre; c.shadowBlur = t * .7; c.fillStyle = verre().fond; c.beginPath(); c.roundRect(0, 0, w, h, h / 2); c.fill(); c.restore(); c.strokeStyle = k; c.lineWidth = 1.25 * DPR; c.stroke();
    progres(c, av, t * .5, w - t * .5, h / 2, n); if (long) aChanger(c, t * .1, t * .05, t * .65, CHARGES[long]); if (bulles.size > 150) vider(bulles); bulles.set(cle, im);
  }
  const X = Math.round(dedans(sx - w / 2, droite() - w)), Y = Math.round(dedans(hautDe(p, sy, h + ia.haut + ia.dessus))), [a, b] = caser(p, blocsDe(ia, X, Y + ia.dessus, w, h)); poserImage(im, cle, X + a - m, Y + b - m);
}
// Petite fenêtre, sans étapes à montrer : l'étiquette, avec ses pastilles s'il y en a.
function pastille(p, x, y) {
  const long = p.d.contexte?.niveau || 0, t = Math.round(taille()), ia = mesurerIA(p.d, t), large = deborde(ia, ia.w), m = Math.ceil(t * .8) + large, cle = ['pastille', p.d.equipe, ia.cle, long, t].join('|'), [sx, sy] = ecranDe(x, y); let im = bulles.get(cle);
  if (!im) { im = document.createElement('canvas'); im.width = ia.w + m * 2; im.height = ia.haut + ia.dessus + m * 2; const c = im.getContext('2d'); c.translate(m, m + ia.dessus); etiquetteIA(c, p.d, ia, ia.w / 2, 0, t); pucesConso(c, ia, 0, ia.jeu, ia.w, t); if (long) aChanger(c, t * .1, ia.jeu + t * .05, t * .65, CHARGES[long]); if (bulles.size > 150) vider(bulles); bulles.set(cle, im); }
  const X = Math.round(dedans(sx - ia.w / 2, droite() - ia.w)), Y = Math.round(dedans(hautDe(p, sy, ia.haut + ia.dessus))), [a, b] = caser(p, blocsDe(ia, X, Y + ia.dessus, ia.w, 0)); poserImage(im, cle, X + a - m, Y + b - m);
}
// Au-dessus de chaque AFK : « À relire » s'il te reste quelque chose à voir (`aRelire`, dans bilan.js), « C'est fait » s'il n'y a rien, sinon son temps d'absence, et « Zzz » dont la lettre n se soulève (`ronfle`, dans signaux.js).
function afk(p, x, y, n) {
  const t = Math.round(taille()), k = lisere(teinte(p.d.projet)), fini = finis.has(p.id), revoir = relectures.has(p.id), min = Math.max(0, Math.floor((heure() - p.d.depuis) / 60000)), texte = revoir ? 'À relire' : fini ? "C'est fait" : min < 1 ? '< 1 min' : min < 60 ? `${min} min` : `${Math.floor(min / 60)} h ${String(min % 60).padStart(2, '0')}`, [sx, sy] = ecranDe(x, y), lire = aTraiter.has(p.id), pt = revoir ? t * 1.2 : lire || fini ? t * .8 : 0, zzz = !HABIT.sobre && ronfle(p.d, fini, heure()); if (!zzz) n = 0;
  const w = Math.ceil(mesurerLigne(texte, 600, t).largeur + t * 1.1 + pt), h = Math.round(t * 1.6), haut = Math.round(t * 2.7), long = p.d.contexte?.niveau || 0, ia = mesurerIA(p.d, t), bas = haut + ia.dessus, large = deborde(ia, w), m = Math.ceil(t * .8) + large, cle = ['afk', p.d.equipe, ia.cle, texte, n, k, t, lire, fini, zzz, long].join('|'); let im = bulles.get(cle);
  if (!im) {
    im = document.createElement('canvas'); im.width = w + t * 2 + m * 2; im.height = h + bas + ia.haut + m * 2; const c = im.getContext('2d'); c.translate(m + t, m); etiquetteIA(c, p.d, ia, w / 2, bas + h, t); pucesConso(c, ia, 0, bas, w, t); c.textBaseline = 'middle'; c.lineJoin = 'round';
    c.save(); c.shadowColor = verre().ombre; c.shadowBlur = t * .7; c.fillStyle = verre().fond; c.beginPath(); c.roundRect(0, bas, w, h, h / 2); c.fill(); c.restore(); c.strokeStyle = k; c.lineWidth = 1.5 * DPR; c.stroke();
    c.font = `600 ${t}px ${POLICE}`; c.fillStyle = verre().texte; c.textAlign = 'center'; c.fillText(texte, w / 2 + pt / 2, bas + h / 2 + t * .05); if (lire) { c.fillStyle = JAUNE; c.beginPath(); c.arc(t * .8, bas + h / 2, t * .28, 0, 7); c.fill(); }
    if (revoir) { const X = t * 1.05, Y = bas + h / 2; c.strokeStyle = c.fillStyle = CLAIR ? '#8a5a00' : JAUNE; c.lineWidth = t * .13; c.beginPath(); c.moveTo(X - t * .56, Y); c.quadraticCurveTo(X, Y - t * .72, X + t * .56, Y); c.quadraticCurveTo(X, Y + t * .72, X - t * .56, Y); c.closePath(); c.stroke(); c.beginPath(); c.arc(X, Y, t * .17, 0, 7); c.fill(); } // un œil
    else if (fini) { c.strokeStyle = verre().fini; c.lineWidth = t * .17; c.lineCap = 'round'; c.beginPath(); c.moveTo(t * .5, bas + h / 2); c.lineTo(t * .74, bas + h / 2 + t * .24); c.lineTo(t * 1.15, bas + h / 2 - t * .26); c.stroke(); }
    if (long) aChanger(c, t * .05, bas + t * .05, t * .65, CHARGES[long]);
    if (zzz) for (let i = 0; i < 3; i++) { c.font = `italic 800 ${t * (1.5 - i * .27)}px "Trebuchet MS",sans-serif`; const a = w / 2 + t * (-.75 + i * .85), b = haut - t * (.6 + i * .62 + (i === n ? .22 : 0)); c.strokeStyle = 'rgba(11,8,32,.9)'; c.lineWidth = t * .28; c.strokeText(i ? 'z' : 'Z', a, b); c.fillStyle = '#cfe6ff'; c.fillText(i ? 'z' : 'Z', a, b); }
    if (bulles.size > 150) vider(bulles); bulles.set(cle, im);
  }
  const X = Math.round(sx - w / 2), Y = Math.round(dedans(sy - h - bas - ia.haut)), [a, b] = caser(p, [...blocsDe(ia, X, Y + bas, w, h), ...(!zzz ? [] : [[X, Y, X + w, Y + haut]])]); poserImage(im, cle, X + a - m - t, Y + b - m); // sans « Zzz », le dessus est libre
}
// Au-dessus du gardien : son écusson et le nom de l'agent contrôlé. Près d'un poste, l'étiquette part vers l'extérieur pour laisser voir l'agent.
function etiquette(p, x, y) {
  const t = Math.round(taille() * .92), poste_ = !bouge(p) && p.but?.garde, texte = K < .3 || !p.d.chef ? '' : p.d.action, [sx, sy] = ecranDe(x, y);
  const { texte: nom, largeur } = mesurerLigne(texte, 600, t, 210 * DPR), h = Math.round(t * 1.7), w = Math.ceil(h + (nom ? largeur + t * .5 : 0)), m = Math.ceil(t * .8), cle = ['garde', nom, t].join('|'); let im = bulles.get(cle);
  if (!im) {
    im = document.createElement('canvas'); im.width = w + m * 2; im.height = h + m * 2; const c = im.getContext('2d'); c.translate(m, m);
    c.save(); c.shadowColor = 'rgba(4,3,14,.7)'; c.shadowBlur = t * .7; c.fillStyle = '#26305f'; c.beginPath(); c.roundRect(0, 0, w, h, h / 2); c.fill(); c.restore(); c.strokeStyle = ACIER; c.lineWidth = 1.5 * DPR; c.stroke();
    c.save(); c.translate(h / 2 + t * .05, h / 2); c.scale(t / 34, t / 34); c.fillStyle = '#f1f4ff'; c.fill(new Path2D(ECUSSON)); c.restore(); if (nom) { c.font = `600 ${t}px ${POLICE}`; c.textBaseline = 'middle'; c.fillStyle = '#f1f4ff'; c.fillText(nom, h, h / 2 + t * .05); }
    if (bulles.size > 150) vider(bulles); bulles.set(cle, im);
  }
  const X = poste_ ? p.but.miroir ? sx - w + h * .9 : sx - h * .9 : sx - w / 2; const L = Math.round(dedans(X, droite() - w)), T = Math.round(dedans(sy - h - t * (poste_ ? .85 : .3))), [a, b] = caser(p, [[L, T, L + w, T + h]]); poserImage(im, cle, L + a - m, T + b - m);
}
const absent = a => a?.stoppe ? 'Arrêté' : SERIEUX ? 'En pause' : HABIT.absent;
const nomCourt = d => d.nom.replace(/^ÉCHO\s+/i, '');
const sommet = p => { const q = HABIT.sommet?.(p); if (q) return q; const [x, y] = pos(p.x, p.y, p.saut?.h || 0), pose_ = p.but?.assis && !p.but.dos && !bouge(p) && !p.auBureau; if (p.auBureau && enPanne(p.d)) return [x + (p.but.mi ? 62 : -62), y - look(p.d).haut * .96 - 156]; return [x + (pose_ ? p.but.lit ? 12 : 30 : 0), y - look(p.d).haut * .96 - (p.auBureau ? 188 : p.but?.lit && !bouge(p) ? 128 : p.but?.dos && p.but.assis && !bouge(p) ? 200 : p.but?.assis && !bouge(p) ? 160 : 174)]; };

// Économie : chaque image est d'abord une liste d'éléments. On la compare à la précédente et on ne repeint que les
// rectangles où quelque chose a changé ; si rien n'a bougé, rien n'est peint. Fenêtre cachée : requestAnimationFrame ne répond plus, tout s'arrête.
let liste_ = [], ancien = null, vrai = 0;
const ajouter = (cle, x, y, w, h, f) => liste_.push({ cle, x, y, X: x + w, Y: y + h, f });
const poserImage = (im, cle, x, y) => { const a = voile; if (a > 0) ajouter(`${cle}@${x},${y},${a.toFixed(2)}`, x, y, im.width, im.height, () => { ctx.globalAlpha = a; ctx.drawImage(im, x, y); ctx.globalAlpha = 1; }); };
function pose(s, x, y, miroir, dy = 0, alpha = 1, ecran) { // x, y : pixels de base ; posé au pixel près, donc sans lissage
  const z = K * DPR, w = s.c.width, h = s.c.height, X = Math.round((x + CX) * z), l = miroir ? X + Math.round(s.ox * z) - w : X - Math.round(s.ox * z), t = Math.round((y + dy + CY) * z) - Math.round(s.oy * z);
  alpha *= voile; if (alpha <= 0) return; ajouter(`${s.cle}@${l},${t},${miroir ? 1 : 0},${alpha.toFixed(2)}`, l, t, w, h, () => {
    if (alpha < 1) ctx.globalAlpha = alpha; if (ecran) ctx.globalCompositeOperation = 'screen';
    if (miroir) { ctx.save(); ctx.translate(l + w, 0); ctx.scale(-1, 1); ctx.drawImage(s.c, 0, t); ctx.restore(); } else ctx.drawImage(s.c, l, t);
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  });
}
function zones(avant, apres) { // rectangles à repeindre, sans chevauchement
  const A = new Set(avant.map(e => e.cle)), B = new Set(apres.map(e => e.cle)), z = [...avant.filter(e => !B.has(e.cle)), ...apres.filter(e => !A.has(e.cle))], a = avant.filter(e => B.has(e.cle)), b = apres.filter(e => A.has(e.cle));
  for (let i = 0; i < b.length; i++) if (a[i]?.cle !== b[i].cle) z.push(b[i]); // l'ordre d'empilement a changé
  const r = [];
  for (const e of z) { let q = [Math.max(0, e.x), Math.max(0, e.y), Math.min(cv.width, e.X), Math.min(cv.height, e.Y)]; if (q[0] >= q[2] || q[1] >= q[3]) continue; for (let i = 0; i < r.length; i++) { const o = r[i]; if (q[0] < o[2] && q[2] > o[0] && q[1] < o[3] && q[3] > o[1]) { q = [Math.min(q[0], o[0]), Math.min(q[1], o[1]), Math.max(q[2], o[2]), Math.max(q[3], o[3])]; r.splice(i, 1); i = -1; } } r.push(q); }
  return r;
}
const pas = () => { const l = [...persos.values()]; if (vigile) l.push(vigile); return tr || spectres.length || enVol() || HABIT.presse?.() || !vue || decale(vue) || cam.z !== cible.z || cam.m !== marge() || cible.x !== null || l.some(p => p.route.length || p.pose < FONDU) ? 0 : !l.length && !remue ? 500 : 100; };
let sieste = 0; const reveiller = () => { if (sieste) { clearTimeout(sieste); sieste = 0; requestAnimationFrame(boucle); } }; // un geste de la souris n'attend pas la prochaine image
const CADENCE = 12, geste_ = () => performance.now() - touche < 400; // en ms. En mouvement, on dort un peu puis on prend la prochaine image : 60 par seconde environ. Un écran à 240 Hz ferait tout repeindre quatre fois trop
// Ce que l'app Windows demande deux fois par seconde (app/Secours.cs) : 0 tout va bien, 1 l'affichage est en panne, 2 le moteur ne répond plus.
const ennuis = { dessin: 0, releve: 0, lien: 0 }; let relie = false; const etatPage = () => ennuis.dessin > 4 || ennuis.releve > 2 ? 1 : relie && ennuis.lien > 2 ? 2 : 0;
function boucle(t) { if (SERIEUX) { sieste = -1; return; } let n; try { image_(t); n = pas() || (geste_() ? 0 : CADENCE); ennuis.dessin = 0; } catch (e) { if (ennuis.dessin++ < 3) console.error(e); n = 1000; } if (n) sieste = setTimeout(reveiller, n); else requestAnimationFrame(boucle); } // la molette et le glisser suivent l'écran ; au repos : dix images par seconde
function fondre(a, e, v) { // image de transition : a est l'ancienne vue, v la vue de la caméra, e va de 0 à 1
  const w = cv.width, h = cv.height, o = a.vue, m = (p, q) => (p + (q - p) * e) * DPR, k = m(o.K, v.K), X = m(o.CX * o.K, v.CX * v.K), Y = m(o.CY * o.K, v.CY * v.K);
  if (!tampon) { tampon = document.createElement('canvas'); tampon.width = w; tampon.height = h; } const c = tampon.getContext('2d'), cadrer = n => { const q = k / n.K / DPR; c.setTransform(q, 0, 0, q, X - n.CX * k, Y - n.CY * k); };
  c.setTransform(1, 0, 0, 1, 0, 0); const f = fonte(e); c.globalCompositeOperation = 'copy'; c.globalAlpha = 1 - f; cadrer(a); c.drawImage(a.fond, 0, 0);
  c.globalCompositeOperation = 'lighter'; c.globalAlpha = f; cadrer({ K, CX, CY }); c.drawImage(fond, 0, 0); c.globalCompositeOperation = 'source-over'; c.globalAlpha = 1;
  ctx = c; for (const o of liste_) o.f(); ctx = toile; toile.setTransform(1, 0, 0, 1, 0, 0); toile.fillStyle = ciel; toile.fillRect(0, 0, w, h); toile.drawImage(tampon, 0, 0);
}
function filer(v) { // la caméra bouge : l'aperçu dessous, l'image nette dessus, puis tout ce qui vit
  const plus = HABIT.depasse?.() || 0; if (apercu?.plus !== plus) { jeter(apercu?.c); const [bw, bh] = envergure(), z = Math.min(.8, 1800 / bw), CY = HM * U + 30 + plus; apercu = { plus, K: z / DPR, CX: NY * AX + 30, CY, c: peindreDecor(Math.ceil(bw * z), Math.ceil((bh + plus) * z), z, NY * AX + 30, CY) }; }
  const k = v.K * DPR, cadrer = n => { const q = v.K / n.K; toile.setTransform(q, 0, 0, q, (v.CX - n.CX) * k, (v.CY - n.CY) * k); };
  toile.setTransform(1, 0, 0, 1, 0, 0); toile.fillStyle = ciel; toile.fillRect(0, 0, cv.width, cv.height); cadrer(apercu); toile.drawImage(apercu.c, 0, 0); cadrer({ K, CX, CY }); toile.drawImage(fond, 0, 0); for (const o of liste_) o.f(); toile.setTransform(1, 0, 0, 1, 0, 0);
}
function image_(t) {
  if (!fond) return; const dt = Math.min(tr ? 50 : 250, Math.max(0, t - av)); av = vrai = t; const file = camera(dt); avancer(dt); jouerPapiers(); vue = cadre(); if (!file && !tr && decale(vue) && performance.now() - touche > 140) recadrer(); t = Math.floor(t / 100) * 100; // les gestes changent tous ensemble, dix fois par seconde au plus
  liste_ = []; decorVivant(t); vivre(t); poserHorloge(); HABIT.auSol?.(t);
  for (const b of bureaux) { const p = b.qui && persos.get(b.qui); if (p?.auBureau && p.d.etat !== 'pause') { voile = presence(p); const v = b.mi ? [b.x + 1.1, b.y] : [b.x, b.y + 1.1]; if (!HABIT.claire) pose(halo(enPanne(p.d) ? PANNE.halo : p.d.etat === 'attend' ? '#a8741c' : melange(teinte(b.equipe), '#241c4c', .5)), ...pos(...v), false, 0, 1, true); const n = feux.get(p.id)?.n || 0; if (!HABIT.claire && n > 1) pose(halo('#c8501c'), ...pos(...v), false, 0, (n - 1) / 2 * (CALME ? .8 : [.65, .85, .75, .95][Math.floor(t / 200) % 4]), true); voile = 1; } }
  for (const o of objets(t)) o.f(); textes(t); papiersEnLair();
  if (tr?.couche) { fondre(tr.couche, tr.e, vue); ancien = null; return; } if (tampon) { jeter(tampon); tampon = null; } if (decale(vue)) { filer(vue); ancien = null; return; }
  const r = ancien ? zones(ancien, liste_) : [[0, 0, cv.width, cv.height]]; ancien = liste_; ctx.setTransform(1, 0, 0, 1, 0, 0);
  for (const [x, y, X, Y] of r) { ctx.save(); ctx.beginPath(); ctx.rect(x, y, X - x, Y - y); ctx.clip(); ctx.fillStyle = ciel; ctx.fillRect(x, y, X - x, Y - y); ctx.drawImage(fond, x, y, X - x, Y - y, x, y, X - x, Y - y); for (const e of liste_) if (e.x < X && e.X > x && e.y < Y && e.Y > y) e.f(); ctx.restore(); }
}
cv.addEventListener('contextrestored', () => dimensionner());
function liens(liste, trouver, vise) {
  for (const p of liste) { const c = p.d.chef || p.d.parent, fort = !!c && (vise === p.id || vise === c); if (!c || p === vigile || !fort && !p.d.parent) continue; const q = trouver(c); if (!q || q.part) continue; // une sous-conversation reste reliée à la sienne, en discret
    const a = sommet(p), b = sommet(q), [x, y] = ecranDe(a[0], a[1] + 90), [u, v] = ecranDe(b[0], b[1] + 90); const w = Math.min(y, v) - 60 * DPR, e = 4 * DPR, L = Math.floor(Math.min(x, u) - e), T = Math.floor(w - e); ajouter(['lien', x, y, u, v, fort].map(n => +n ? Math.round(n) : n).join(), L, T, Math.ceil(Math.max(x, u) + e) - L, Math.ceil(Math.max(y, v) + e) - T, () => { ctx.globalAlpha = fort ? 1 : .5; ctx.strokeStyle = fort ? verre().lien : teinte(p.d.projet); ctx.lineWidth = 2.5 * DPR; ctx.lineCap = 'round'; ctx.setLineDash([2 * DPR, 7 * DPR]); ctx.beginPath(); ctx.moveTo(x, y); ctx.quadraticCurveTo((x + u) / 2, w, u, v); ctx.stroke(); ctx.setLineDash([]); ctx.globalAlpha = 1; }); }
}
const rangBulle = p => p === vigile ? 3 : p.d.etat === 'attend' ? 0 : aTraiter.has(p.id) ? 1 : p.d.conso || p.d.logiciels ? 1.5 : 2; // la place d'abord aux étiquettes qui comptent
function textes(t) {
  const vise = survol || choisi, liste = [...persos.values()].filter(p => !p.part).sort((a, b) => a.x + a.y - b.x - b.y);
  if (vigile && !vigile.part) liste.push(vigile);
  liens(liste, id => persos.get(id), vise);
  const debut = liste_.length;
  indicePlace = 0; reserver(HABIT.reserves?.() || []); HABIT.etiquettes?.(t);
  for (const p of [...liste].sort((a, b) => rangBulle(a) - rangBulle(b))) {
    const [x, y] = sommet(p); voile = p.id === vise ? 0 : p.d.etat === 'pause' ? 1 : presence(p); // celui que tu vises garde sa place, pour que les autres ne bougent pas
    if (p === vigile) { if (Math.abs(p.y - COULOIR) < .05) voile *= Math.max(0, Math.min(1, (p.x - .1) / .7)); etiquette(p, x, y); continue; }
    if (p.d.etat === 'pause') afk(p, x, y, CALME ? 1 : Math.floor((t + hash(p.id) % 3000) / 700) % 3);
    else if (p.auBureau && (K >= .3 || p.d.etat === 'attend' || patienteAuPoste(p.d))) bulle(p, x, y, false, p.d.etat === 'attend' && !enPanne(p.d) && patience(p.d, heure()) < 2 && !CALME ? Math.sin(t / 220) * 5 : 0); // petite fenêtre : l'écran dit déjà ce que fait chacun
    else if (p.auBureau && p.d.avancement) barre(p, x, y);
    else if (p.auBureau) pastille(p, x, y);
  }
  liste_.push(...liste_.splice(debut).reverse()); // la plus importante est peinte en dernier, donc au-dessus
  voile = 1; const p = vise && perso(vise); if (p && !p.part) bulle(p, ...sommet(p), true); HABIT.textes?.();
}

// ---------- Panneau ----------
let decalage = 0; const heure = () => Date.now() + decalage;
// L'heure de la pièce : son horloge et sa lumière. « ?heure=21.5 » la fige à 21 h 30, pour voir le jour et la nuit.
const FIGEE = parseFloat(new URLSearchParams(location.search).get('heure')), instant = () => Number.isNaN(FIGEE) ? heure() : new Date().setHours(0, FIGEE * 60, 0, 0);
function suivreSoleil() { const l = lumiere(instant()); if (l.cle === LUM.cle || tr) return; LUM = l; if (fond) dimensionner(); } // pendant une transition, on attend la prochaine fois
function duree(ms) { const m = Math.floor(ms / 60000); return m < 1 ? "à l'instant" : m < 60 ? `depuis ${m} min` : m < 1440 ? `depuis ${Math.floor(m / 60)} h` : `depuis ${Math.floor(m / 1440)} j`; }
const modele = m => m.replace(/^claude-/, '').replace(/-(\d+)-(\d+).*$/, ' $1.$2').replace(/^\w/, x => x.toUpperCase());
let panneauVu = '', aTraiter = new Set(), finis = new Set(), relectures = new Set(), toutFini = false; // finis : terminé sans rien te demander ; relectures : parmi eux, ceux dont il te reste le travail à voir
const passe = ms => { const m = Math.max(0, Math.floor(ms / 60000)); return m < 1 ? "à l'instant" : m < 60 ? `${m} min` : m < 1440 ? `${Math.floor(m / 60)} h` : `${Math.floor(m / 1440)} j`; };
// Conversation longue : on le dit en clair, sans chiffre, et seulement quand il est temps d'en changer.
const CHARGES = ['', '#ff9d4a', '#ff6374'], LONGUE = ['', 'Ça commence à faire beaucoup', 'Change de conversation'];
function longueur(c, etape) {
  const s = document.createElement('span'); s.className = 'ctx n' + c.niveau; s.textContent = LONGUE[c.niveau] + (etape === 'attendre' ? " dès qu'il a fini" : ''); // en plein travail, on attend
  s.title = `${c.resumes ? 'Cette conversation a déjà été résumée : des détails sont perdus. ' : ''}Plus une conversation est longue, plus l'agent oublie et consomme.`; return s;
}
const portraits = new Map(); // la tête du robot, la même que dans la pièce
function portrait({ id, projet, mode }) {
  const l = look({ id, projet }), cle = l.id + '|' + mode; let u = portraits.get(cle); if (u) return u;
  const c = document.createElement('canvas'), av = g; c.width = 112; c.height = 104; g = c.getContext('2d'); g.scale(.55, .55); g.translate(108, 124); tete(l, mode); g = av; u = c.toDataURL(); if (portraits.size > 200) portraits.clear(); portraits.set(cle, u); return u;
}
// Pour un Codex joignable d'ici : Open Space ouvre la suite à partir du bloc reconnu par resume_de dans travail.rs. Les autres passent par passation, au même endroit.
const DEMANDE = `Prépare le relais pour continuer cette tâche dans une nouvelle conversation du même projet. Open Space ouvrira la suite avec ton résumé.

Ne commence rien de nouveau et ne modifie rien. Vérifie l'état réel en lecture seule avant d'écrire.

Réponds avec un seul bloc de code à copier, 40 lignes au plus, compréhensible sans cette conversation. Commence-le par : « Relais d'une conversation précédente. Vérifie l'état des fichiers, puis dis-moi en deux phrases où on en est avant de continuer. » Puis, dans cet ordre :
- But : ce que je veux obtenir.
- État vérifié : ce qui marche, avec la preuve. Dis clairement ce qui n'a pas été vérifié.
- Mes décisions : ce que j'ai choisi ou refusé, sans y mêler tes propres choix.
- Fichiers touchés : chemins complets, et ce qui n'est pas encore commité.
- Ce qui reste : la question en suspens, la prochaine étape et les tâches de fond encore lancées.
- Pièges : ce qui a échoué, et ce qu'il ne faut pas refaire.`;
function relais(x) {
  const d = elt('div', 'gestes relais' + (x.ctx?.niveau === 1 ? ' n1' : ''));
  function bouton(g, ...contenu) {
    const b = elt('button', '', ...contenu); b.dataset.id = x.id; b.dataset.geste = g; d.append(b); return b;
  }
  if (x.relais === 'relais') {
    const b = bouton('relais', dessinIcone('M14 4l6 6-6 6M20 10H9a5 5 0 0 0-5 5v4'), elt('span', '', elt('b', '', 'Passer le relais'), elt('small', '', 'Reprendre dans une nouvelle conversation')), dessinIcone('M9 5l7 7-7 7'));
    b.title = LONGUE[x.ctx?.niveau] || 'Conversation longue'; b.setAttribute('aria-label', 'Passer le relais');
  } else {
    if (x.relais === 'pret') bouton('neuve', 'Reprendre avec le résumé');
    else d.append(elt('p', '', DEMO ? 'Simulation du relais. Aucun message envoyé.' : 'En attente du résumé…'));
    bouton('sansRelais', 'Annuler');
  }
  return d;
}
// Seule la page qui a lancé le relais ouvre la suite automatiquement. Après un redémarrage, la reprise reste disponible.
const relaisDemandes = new Set();
function suivreRelais(d) {
  if (!relaisDemandes.size) return;
  for (const a of [...d.taches, ...d.agents]) if (a.relais === 'pret' && relaisDemandes.delete(a.id)) geste(a.id, 'neuve');
}
// « Plus tard » : quand la remettre dans « À traiter ». Le soir, « Ce soir » n'a plus de sens.
function echeances(now) {
  const a = (h, j = 0) => { const d = new Date(now); d.setDate(d.getDate() + j); d.setHours(h, 0, 0, 0); return d.getTime(); };
  return [['Dans 1 h', now + 3600000], ...(new Date(now).getHours() < 17 ? [['Ce soir', a(18)]] : []), ['Demain', a(9, 1)], ['Sans rappel', '']];
}
const retourA = t => { const d = new Date(t), n = new Date(heure()), j = Math.round((new Date(t).setHours(0, 0, 0, 0) - n.setHours(0, 0, 0, 0)) / 864e5); return `${j > 1 ? d.toLocaleDateString('fr-FR', { weekday: 'long' }) + ' ' : j === 1 ? 'demain ' : ''}à ${d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}`; };
const panneDe = q => q.coupe ? 'Arrêté' : 'En panne';
// Les listes, dans l'ordre où elles te concernent : à traiter (il attend quelque chose de toi), en cours, en attente (de son équipe, d'un travail qui tourne encore, ou il l'a écrit sans finir par une question), terminé, plus tard, en pause.
// Une tâche terminée ne demande rien : une ligne, qui s'ouvre d'un clic et disparaît toute seule.
// Une conversation et celles qu'elle a lancées forment un groupe : une carte par état, avec en dessous les autres du même état. Celles qui ont fini se voient dans la fiche.
// Une principale qui attend son équipe est donc « En attente », et ses sous-conversations au travail « En cours ». Si l'une te demande quelque chose, la principale garde toujours sa ligne.
const ligneDe = (id, agents) => { for (let n = 0, a; n < 5 && (a = agents.find(a => a.id === id))?.chef; n++) id = a.chef; return id; }; // un sous-agent n'a pas de ligne : celle de son chef
let tardVu = null; // la ligne dont on a déplié les choix de « Plus tard »
const gestesDe = q => q.accord?.questions ? [['repondre', 'Choisir']] : q.accord ? [...(q.accord.entier ? [['accepter', 'Accepter', q.accord.cle], ['refuser', 'Refuser', q.accord.cle]] : []), ['repondre', q.accord.entier ? 'Voir' : 'Voir sa demande']] // une demande coupée s'accepte dans la fenêtre, où elle est entière
  : [q.lien && ['ouvrir', motOuvrir(q.equipe)], q.geste === 'tard' ? ['annuler', 'Remettre'] : q.type !== 'fini' && ['tardVu', 'Plus tard'], ['vu', q.type === 'fini' ? 'Retirer' : 'Fait']].filter(Boolean); // les boutons d'une tâche
// Ses étapes, dans la fenêtre d'un agent. La liste des tâches ne les montre pas : la barre au-dessus de l'agent suffit.
function etapes(av) {
  const l = av.etapes || []; return l.length ? elt('ol', 'etapes', ...l.map(e => { const x = elt('li', e.etat, e.titre); if (e.etat === 'cours') x.setAttribute('aria-current', 'step'); return x; })) : '';
}
const relayeDe = x => x.attente && x.relaye, OU_EN_EST = { travail: ['cours', 'au travail'], toi: ['question', 'te demande'], fini: ['fini', 'a fini'] }; // le sujet est chez une autre conversation : sa ligne y mène
// Tous ceux qu'une liste nomme : le sujet de chaque carte, puis ceux du même état écrits dessous. Dans un groupe, la principale d'abord, puis toujours le même ordre, quel que soit celui que tu as choisi. « À traiter » n'en compte qu'un par groupe.
const nommes = ([titre, l]) => titre === 'À traiter' ? l : l.flatMap(x => { const chef = y => y === x ? !x.par && !x.sous.some(z => z.chef) : y.chef; return [x, ...x.sous.filter(y => y.vue)].sort((a, b) => chef(b) - chef(a) || (a.id < b.id ? -1 : 1)); });
const nombreDe = liste => { const [, l, , n = l.length] = liste; return n + nommes(liste).length - l.length; }; // le nombre affiché : « Terminé » compte aussi ses lignes repliées
function panneau(agents, taches) {
  const jeu = enJeu(), aAchever = new Set(jeu ? rendus(taches).map(q => q.id) : []); // en Jeu : les champignons K.-O. qui attendent ton coup final
  const vise = ligneDe(choisi, agents), neufs = new Set(travailVu.absence?.lignes.map(l => l.id));
  const prises = new Set(taches.map(q => q.id)); aTraiter = new Set(taches.filter(q => q.geste !== 'tard' && q.type !== 'fini').map(q => q.id)); finis = new Set(taches.filter(q => q.geste !== 'tard' && q.type === 'fini' && !q.enCours).map(q => q.id)); relectures = new Set(taches.filter(aRelire).map(q => q.id));
  const chefs = agents.filter(a => !a.chef && a.origine !== 'Sous-agent' && !prises.has(a.id)), aide = id => agents.filter(a => a.chef === id).length, tri = (a, b) => (a.projet < b.projet ? -1 : a.projet > b.projet ? 1 : 0) || (a.nom < b.nom ? -1 : 1), actif = a => a.etat !== 'pause' || agents.some(b => b.chef === a.id || b.parent === a.id && b.etat !== 'pause'), patiente = a => a.etat === 'pause' ? actif(a) : !!a.attente && a.etat === 'travail'; // il attend son équipe, ou la fin d'un travail
  const RANG = ['question', 'cours', 'attente', 'fini', 'tard', 'pause'], etatDe = x => !x.type ? patiente(x) ? 'attente' : actif(x) ? 'cours' : 'pause' : x.geste === 'tard' ? 'tard' : x.type === 'fini' ? x.enCours || x.attente ? 'attente' : 'fini' : 'question';
  const tache = q => ({ id: q.id, ctx: q.contexte, relais: q.relais, verification: q.verification, k: 'tache ' + (q.attente ? 'attente' : q.type) + (q.panne ? ' panne' : ''), projet: q.projet, equipe: q.equipe, nom: q.nom, mode: q.type === 'question' ? 'appel' : 'content', quand: q.geste === 'tard' ? q.rappel ? 'Revient ' + retourA(q.rappel) : 'Sans rappel' : `${q.verification ? 'Vérification bloquée' : q.panne ? panneDe(q) : q.type === 'question' ? 'Te demande' : q.attente ? 'En attente' : aRelire(q) ? 'À relire' : 'Fini'} · ${passe(heure() - q.t)}`, act: relayeDe(q) ? 'Rien à faire ici' : q.attente || q.aVoir || q.texte, av: q.avancement, gestes: gestesDe(q) });
  const agent = a => ({ id: a.id, ctx: a.contexte, relais: a.relais, k: patiente(a) ? 'travail attente' : a.etat, projet: a.projet, equipe: a.equipe, nom: a.nom, mode: actif(a) ? 'ouverts' : 'fermes', quand: actif(a) ? (nomIA(a.equipe)) : passe(heure() - a.depuis), act: !actif(a) ? absent(a) : [a.etat === 'pause' ? 'Attend son équipe' : a.action, aide(a.id) && `${aide(a.id)} sous-agent${aide(a.id) > 1 ? 's' : ''}`, (SERIEUX || !vigile?.part) && (g => g && (g.refus ? 'action refusée' : 'surveillé'))((SERIEUX ? veilleVue : vigile?.liste)?.find(s => s.id === a.id))].filter(Boolean).join(' · '), av: a.avancement, gestes: [], ouvre: a.ouvrable, arretable: a.arretable });
  const attendSes = q => ({ ...tache(q), k: 'travail attente', mode: 'ouverts', quand: nomIA(q.equipe), act: relayeDe(q) ? 'Rien à faire ici' : 'Attend son équipe', ...(vise !== q.id && { gestes: [], ouvre: !!q.lien }) });
  const resume = q => [aRelire(q) && 'À relire', relayeDe(q) ? 'Rien à faire ici' : q.attente || q.aVoir, q.controles, q.valide ? 'Validé par toi' : !q.attente && !aRelire(q) && 'Travail rendu'].filter(Boolean).join(' · ');
  const fait = q => aAchever.has(q.id) && !q.relais ? { ...tache(q), k: 'tache or', quand: `K.-O. · ${passe(heure() - q.t)}`, gestes: [['coupFinal', coupDe(q)], ['suivre', 'Voir']] } : vise === q.id || /^(envoye|pret)$/.test(q.relais) ? tache(q) : { id: q.id, ctx: q.contexte, k: q.attente ? 'fait attente' : 'fait', projet: q.projet, equipe: q.equipe, nom: q.nom, mode: 'content', quand: passe(heure() - q.t), act: resume(q), gestes: [] };
  const familles = new Map(); for (const x of [...taches, ...chefs]) { const c = x.parent || x.id; if (!familles.has(c)) familles.set(c, []); familles.get(c).push(x); }
  const statut = x => { const s = etatDe(x); return s === 'question' ? x.verification ? 'Vérification bloquée' : x.panne ? panneDe(x) : 'Te demande' : s === 'cours' ? x.action : s === 'attente' ? relayeDe(x) ? 'Relayé à ' + x.relaye.nom : x.enCours || x.etat === 'pause' ? 'Attend son équipe' : x.type ? 'En attente' : x.action : s === 'fini' ? `${aRelire(x) ? 'À relire' : 'Fini'} · ${passe(heure() - x.t)}` : s === 'tard' ? 'Plus tard' : absent(x); };
  const groupes = [...familles].flatMap(([c, l]) => { // le sujet de la carte : celui que tu as choisi ; sinon la conversation principale, sauf si seule une autre te demande quelque chose
    l.sort((a, b) => RANG.indexOf(etatDe(a)) - RANG.indexOf(etatDe(b)) || (a.t || 0) - (b.t || 0)); const chef = l.find(x => x.id === c), etat = etatDe(l[0]), vif = x => etatDe(x) === 'cours' || etatDe(x) === 'attente' && (!x.type || x.enCours), // vif : au travail, ou en attente de son équipe ou d'un travail
      vifs = ['cours', 'attente'].filter(e => e !== etat).map(e => [e, l.filter(x => vif(x) && etatDe(x) === e)]).filter(([, v]) => v.length);
    const carte = (etat, sujets, defaut) => {
      const x = sujets.find(x => x.id === vise) || defaut, vue = y => etatDe(y) === etat && (etat === 'question' || vif(y)); // vue : nommée dans la liste ; les autres, seulement dans la fiche
      const cible = x.geste !== 'tard' && relayeDe(x) || null, nommee = l.some(y => y !== x && y.id === cible?.id && vue(y)), vers = nommee ? null : cible, autres = l.filter(y => y !== x && y.id !== vers?.id).sort((a, b) => (b.id === c) - (a.id === c)), montres = autres.filter((y, i) => i < 4 || vue(y));
      const ligne = !x.type ? agent(x) : x.type === 'fini' && x.enCours && x.geste !== 'tard' ? attendSes(x) : x.type === 'fini' && x.geste !== 'tard' ? fait(x) : tache(x);
      return { etat, defaut, ligne: { ...ligne, vers, neuf: neufs.has(x.id), sous: montres.map(y => ({ id: y.id, relaye: nommee && y.id === cible.id, // du même groupe et dans la même liste : une seule ligne, avec son vrai état, comptée comme les autres
         neuf: neufs.has(y.id), nom: y.nom, etat: etatDe(y), vue: vue(y), statut: statut(y), chef: y.id === c })), reste: autres.length - montres.length, par: chef || !x.parent ? '' : x.parentNom } };
    };
    const seule = etat === 'question' && chef && etatDe(chef) !== 'question' && !vif(chef), restants = l.filter(x => !vifs.some(([, v]) => v.includes(x)) && !(seule && x === chef)); // seule : la principale a sa propre ligne
    const cartes = [carte(etat, restants, restants.includes(chef) ? chef : restants[0])];
    if (seule) cartes.push(carte(etatDe(chef), [chef], chef)); for (const [e, v] of vifs) cartes.push(carte(e, v, v.includes(chef) ? chef : v[0]));
    return cartes;
  });
  const prend = (s, f) => groupes.filter(g => g.etat === s).sort((a, b) => f(a.defaut, b.defaut)).map(g => g.ligne), parAge = (a, b) => (a.t || 0) - (b.t || 0), urgent = prend('question', parAge), nUrgent = urgent.length, faits = prend('fini', (a, b) => parAge(b, a)), finiVus = toutFini ? faits.length : Math.min(faits.length, Math.max(3, faits.findIndex(x => x.id === vise) + 1)); // l'agent choisi est toujours visible
  const listes = [['À traiter', urgent, 'urgent'], ['En cours', prend('cours', tri), 'cours'], ['En attente', prend('attente', (a, b) => parAge(a, b) || tri(a, b)), 'attentes'], ['Terminé', faits.slice(0, finiVus), 'faits', faits.length, faits.filter(x => !taches.find(q => q.id === x.id)?.valide).length], ['Plus tard', prend('tard', parAge), ''], ['En pause', prend('pause', tri), '']];
  if (jeu) { // les champignons à achever passent avant le reste, et les combats se rangent par projet
    const reste = faits.filter(x => !aAchever.has(x.id)); listes.splice(3, 1, ['Terminé', reste.slice(0, finiVus), 'faits', reste.length]);
    listes[1][0] = 'Combats en cours'; listes.at(-1)[0] = 'Au feu de camp'; listes.splice(1, 0, ['À achever', faits.filter(x => aAchever.has(x.id)), 'acheves']);
  }
  // Un agent peut remplacer sa carte de choix sans changer le texte de la ligne.
  const accordIris = enIris() && urgent.length ? taches.find(q => q.id === urgent[0].id)?.accord : null;
  const vu = JSON.stringify([jeu && [...champis], vise, tardVu, listes, agents.length, toutFini, accordIris, enIris() && vueListe]); if (vu === panneauVu) return; panneauVu = vu;
  const nTitre = nUrgent + aAchever.size, titre_ = nTitre ? `${nTitre} à traiter` : '';
  document.getElementById('bilan').textContent = titre_ || "Rien ne t'attend"; { const d = document.getElementById('deplier'); d.querySelector('span').textContent = titre_ || 'Tâches'; d.classList.toggle('appel', nTitre > 0); } document.title = nUrgent ? `(${nUrgent}) Open Space` : 'Open Space';
  const e = (n, k, t) => { const x = document.createElement(n); x.className = k; if (t !== undefined) x.textContent = t; return x; }, nomme = (k, t, neuf) => { const x = e('span', k, t); if (neuf) x.prepend(e('span', 'neuf', 'Nouveau'), ' '); return x; }, foyer = document.activeElement?.dataset, zone = document.getElementById('listes'); // nouveau : arrivé pendant ton absence
  const finirCartes = cartesIris(listes);
  retirerSquelette(zone);
  const saisieIris = enIris() && parId('ir-reponse')?.contains(document.activeElement) && document.activeElement;
  zone.replaceChildren(...listes.filter(([, l, k]) => l.length || jeu && k === 'cours' && [...champis.values()].some(c => !c.ko)).map(liste => {
    const [titre, l, k] = liste, n = nombreDe(liste), sec = e('section', k), h2 = e('h2', '', titre), ul = e('ul', ''); h2.append(e('span', '', n || '')); sec.dataset.liste = titre; if (k === 'urgent' && !SERIEUX) sec.setAttribute('aria-label', titre); else sec.append(h2); // le nombre à traiter est déjà en titre
    ul.append(...l.map(x => {
      const li = e('li', x.k + (vise === x.id ? ' vise' : '') + (lache && (x.id === lache || x.sous.some(y => y.id === lache)) ? ' lache' : '')), b = e('button', 'corps'); li.style.setProperty('--projet', nuance(teinte(x.projet))); b.type = 'button'; b.dataset.id = x.id; b.setAttribute('aria-expanded', vise === x.id);
      const im = e('img', 'tete'), taf = x.gestes.length > 0, longue = !SERIEUX && x.ctx?.niveau > 0 && e('span', 'x-longue n' + x.ctx.niveau, 'Longue'), n = x.sous.length + x.reste, liees = !SERIEUX && n > 0 && e('span', '', `${n} liée${n > 1 ? 's' : ''}`), act = e('span', 'act', taf ? x.act : ''), pr = e('span', 'proj', taf ? `${x.projet} · ${nomIA(x.equipe)}` : x.projet); if (!SERIEUX) im.src = portrait(x); im.alt = '';
      if (longue) longue.title = longueur(x.ctx, x.relais).textContent; if (!taf) act.append(pr, ...[longue, liees].filter(Boolean).flatMap(z => [' · ', z]), `${longue || liees ? ' ·' : ''} ${x.act}`); b.append(...(SERIEUX ? cellules(x) : [im, ...(taf ? [pr] : []), nomme('nom', x.nom, x.neuf), e('span', 'quand', x.quand), act, ...(taf ? [] : [e('span', 'x-mesure')])])); li.append(b);
      if (taf && !SERIEUX) { const bref = e('p', 'bref'); bref.dataset.id = x.id; bref.append(...[longue, liees].filter(Boolean)); li.append(bref); } // le reste de son résumé vient de bilan.js et de medias.js ; tout le détail est dans sa fiche
      if (!SERIEUX && /^(envoye|pret)$/.test(x.relais)) li.append(relais(x));
      if (x.gestes.length) { const d = e('div', 'gestes'); d.append(...x.gestes.map(([g, t, v]) => { const y = e('button', '', t); y.type = 'button'; y.dataset.id = x.id; y.dataset.geste = g; if (v) y.dataset.valeur = v; if (g === 'tardVu') y.setAttribute('aria-expanded', tardVu === x.id); return y; })); li.append(d); }
      if (tardVu === x.id && x.gestes.some(([g]) => g === 'tardVu')) { const d = e('div', 'gestes quand-tard'); d.append(...echeances(heure()).map(([t, a]) => { const y = e('button', '', t); y.type = 'button'; y.dataset.id = x.id; y.dataset.geste = 'tard'; y.dataset.valeur = a; if (a) y.title = 'Revient ' + retourA(a); return y; })); li.append(d); }
      const bouton = x.ouvre ? ['ouvrir', motOuvrir(x.equipe), x.equipe === 'antigravity' ? 'Ouvrir Antigravity' : `Ouvrir ${x.nom}`] : x.arretable && ['arreter', 'Arrêter', `Arrêter ${x.nom}`]; // en cours ou en pause : visible au survol. Démarré d'ici, son app ne peut pas encore l'ouvrir
      if (bouton) { const [g, t, l] = bouton, d = e('div', 'ouvres'), y = e('button', 'ouvre', t); y.type = 'button'; y.dataset.id = x.id; y.dataset.geste = g; y.setAttribute('aria-label', l); d.append(y); li.append(d); }
      if (x.sous.length || x.par || x.vers) {
        const d = e('div', 'sous'); if (x.vers) { const [k, t] = OU_EN_EST[x.vers.etat], s = e('button', 'sousconv vue ' + k); s.type = 'button'; s.dataset.id = x.vers.id; s.title = 'Voir cette conversation'; s.append(e('span', 's-nom', `Relayé à « ${x.vers.nom} »`), e('span', 's-etat', t)); d.append(s); } if (x.par) d.append(e('p', '', `Lancée par « ${x.par} »`));
        d.append(...x.sous.map(y => { const s = e('button', 'sousconv ' + y.etat + (y.vue ? ' vue' : '')); s.type = 'button'; s.dataset.id = y.id; s.title = y.chef ? 'Conversation principale' : 'Sous-conversation'; s.append(nomme('s-nom', y.relaye ? `Relayé à « ${y.nom} »` : y.chef ? `Lancée par « ${y.nom} »` : y.nom, y.neuf), e('span', 's-etat', y.statut)); return s; })); if (x.reste) d.append(e('p', '', `et ${x.reste} autre${x.reste > 1 ? 's' : ''}`)); li.append(d);
      }
      return li;
    })); if (jeu && k === 'cours') rangerCombats(ul, l); sec.append(ul); if (k === 'faits' && (toutFini ? n > 3 : n > finiVus)) { const r = n - finiVus, b = e('button', 'plus', toutFini ? 'Réduire' : r > 1 ? `Voir les ${r} autres` : "Voir l'autre"); b.type = 'button'; b.dataset.id = '+'; b.dataset.geste = 'toutFini'; sec.append(b); } return sec;
  }));
  poserNotes(zone); poserMedias(zone); poserBilans(zone); mesurer(agents); dessinerVues(listes);
  finirCartes?.();
  if (saisieIris?.isConnected) saisieIris.focus({ preventScroll: true });
  if (foyer?.id) (zone.querySelector(`[data-id="${CSS.escape(foyer.id)}"]${foyer.geste ? `[data-geste="${foyer.geste}"]` : '.corps'}`) || zone.querySelector(`[data-id="${CSS.escape(foyer.id)}"]`) || zone.querySelector('button'))?.focus({ preventScroll: true });
}
// Un geste part au serveur, qui renvoie la liste à jour.
let minuteur = 0; const defaire = document.getElementById('defaire');
const bandeauDemo = {};
let sonDemo = 'windows', chatDemo = new URLSearchParams(location.search).get('chat') || 'siamois', themeDemo = new URLSearchParams(location.search).get('theme') || 'geek', themesDemo = { fun: 'geek', serieux: 'dark', jeu: 'jeu' };
async function geste(id, g, valeur) {
  const q = lesTaches.find(q => q.id === id);
  if (g === 'relais' && q?.repondre === 'direct') return suivreAgent(id, null, true);
  if (g === 'sansRelais') relaisDemandes.delete(id);
  if (DEMO) { if (g === 'theme') themeDemo = themesDemo[modeDe(valeur)] = valeur; else if (g === 'mode') themeDemo = themesDemo[valeur]; else if (g === 'notif') notifs = !notifs; else if (g === 'son') sonDemo = valeur; else if (g === 'bandeau' || g === 'vitesseBandeau') bandeauDemo[g] = valeur; else if (g === 'chat') chatDemo = valeur; else if (/^(relais|neuve|sansRelais)$/.test(g)) { g === 'relais' ? relaisDemo.add(id) : relaisDemo.delete(id); if (g === 'neuve' && q?.type === 'fini') gestesDemo.set(id, 'vu'); } else if (q || g === 'annuler') g === 'tard' && rappelsDemo.set(id, valeur), gestesDemo.set(id, g === 'annuler' ? '' : g === 'ouvrir' ? (rendu(q) && !q.attente && (q.valide || !aRelire(q) && !enJeu()) ? 'vu' : gestesDemo.get(id) ?? q.geste) : g); recevoir(demo()); }
  else try {
    const rep = await fetch('/api/tache', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id, geste: g, valeur }), signal: AbortSignal.timeout(8000) }), d = await rep.json();
    if (rep.ok) finSignal = 0;
    recevoir(d); if (!rep.ok) { signaler(g === 'ouvrir' || g === 'relais' ? "La conversation n'a pas pu s'ouvrir." : "Ça n'a pas pu être fait. Réessaie."); return; } // refusé : la liste est à jour, mais rien n'a changé
  } catch { signaler("Ça n'a pas été enregistré. Réessaie."); return; }
  if (g === 'vu' || g === 'neuve' && q?.type === 'fini' || g === 'ouvrir' && q && !lesTaches.some(x => x.id === id)) { // l'ouvrir range celui qui a fini
    defaire.hidden = false; defaire.dataset.id = id; delete defaire.dataset.note; defaire.querySelector('span').textContent = `Traité : ${q?.nom || ''}`; clearTimeout(minuteur); minuteur = setTimeout(() => { defaire.hidden = true; }, 8000); } else if (g === 'annuler') defaire.hidden = true;
}
defaire.querySelector('button').addEventListener('click', () => { if (defaire.dataset.note) { envoyer('remettreNote', defaire.dataset.id); defaire.hidden = true; } else geste(defaire.dataset.id, 'annuler'); });
// Thème, notifications et son, dans les réglages (reglages.js) et à l'accueil ; un clic sur un son le fait écouter et le choisit.
const SONS = [['windows', 'Windows'], ['bulle', 'Bulle'], ['verre', 'Verre'], ['pulse', 'Pulse'], ['neon', 'Néon'], ['orbite', 'Orbite'], ['declic', 'Déclic'], ['marimba', 'Marimba'], ['bol', 'Bol'], ['nuage', 'Nuage'], ['vague', 'Vague'], ['goutte', 'Goutte'], ['carillon', 'Carillon'], ['piano', 'Piano'], ['harpe', 'Harpe'], ['flute', 'Flûte'], ['hibou', 'Hibou'], ['velours', 'Velours'], ['noyer', 'Noyer'], ['sonar', 'Sonar'], ['bronze', 'Bronze'], ['satin', 'Satin'], ['cedre', 'Cèdre'], ['radar', 'Radar'], ['cuivre', 'Cuivre'], ['ambre', 'Ambre'], ['aucun', 'Aucun']], regler = document.getElementById('regler'), muet = document.getElementById('muet'), reglages = document.getElementById('reglages'); let sonVu = '';
muet.addEventListener('click', () => { regler.focus(); geste('', 'notif'); }); for (const b of document.querySelectorAll('.interrupteur:not([data-ia])')) b.addEventListener('click', () => geste('', 'notif')); // dans les réglages et à l'accueil
for (const z of document.querySelectorAll('.sons')) z.addEventListener('click', e => { const s = e.target.closest('button')?.dataset.son; if (s) s === 'choisir' ? geste('', 'choisirSon') : geste('', 'son', s); });
function montrerSons(son = 'windows', nom = '') {
  const cle = son + '|' + nom; if (cle === sonVu) return; sonVu = cle; for (const zone of document.querySelectorAll('.sons')) {
  const foyer = zone.contains(document.activeElement) && document.activeElement.dataset.son;
  zone.replaceChildren(...[...SONS, ...(nom ? [['perso', nom]] : []), ['choisir', nom ? 'Prendre un autre fichier…' : 'Prendre un fichier à moi…']].map(([id, t]) => { const b = document.createElement('button'); b.type = 'button'; b.dataset.son = id; b.textContent = t; b.title = id === 'perso' ? nom : ''; if (id !== 'choisir') b.setAttribute('aria-pressed', id === son); return b; }));
  if (foyer) zone.querySelector(`[data-son="${foyer}"]`)?.focus();
  }
}
// Trois modes. Fun : une pièce par thème (HABITS), toutes sur le même plan et avec les mêmes places, seuls les dessins et les couleurs changent. Sérieux : light et dark, un tableau sans pièce (serieux.js, serieux.css), seules les couleurs changent ; brume et brume-sombre rangent les mêmes listes en trois temps (brume.js, brume.css). Iris et Nacre mettent une demande en avant (iris.js, iris.css). Jeu : la Clairière, de jour ou de nuit, un habit de plus sur le même moteur, avec son plan et ses combats (jeu.js, atelier.js, jeu.css). Le serveur se souvient du thème choisi dans chaque mode.
const boutonsTheme = document.querySelectorAll('[data-theme-choix]'), boutonsMode = document.querySelectorAll('[data-mode-choix]'), modeDe = t => /^(light|dark|iris|nacre|brume(-sombre)?)$/.test(t) ? 'serieux' : /^jeu(-clair)?$/.test(t) ? 'jeu' : 'fun';
function habiller(t) {
  const serieux = modeDe(t) === 'serieux'; if (!serieux && !Object.hasOwn(HABITS, t)) t = 'geek'; const habit = HABITS[t] || HABITS.geek, clair = habit.page === 'claire' || t === 'light' || t === 'brume' || t === 'nacre', racine = document.documentElement; for (const b of boutonsTheme) b.setAttribute('aria-pressed', b.dataset.themeChoix === t); for (const b of boutonsMode) b.setAttribute('aria-pressed', b.dataset.modeChoix === modeDe(t)); const nom = modeDe(t) === 'fun' ? t : modeDe(t), ton = serieux || t === 'jeu-clair' ? t : ''; if (habit === HABIT && serieux === SERIEUX && clair === CLAIR && racine.dataset.theme === nom && (racine.dataset.ton || '') === ton) return;
  const changer = () => { /* la pièce se refait comme à l'ouverture */ const memePlan = habit.calculer === HABIT.calculer, deJeu = enJeu(), piece = !serieux && !SERIEUX && memePlan, modeChange = serieux !== SERIEUX; HABIT = habit; SERIEUX = serieux; CLAIR = clair; racine.dataset.theme = nom; if (ton) racine.dataset.ton = ton; else delete racine.dataset.ton;
    accorderSillage();
    for (const m of [looks, portraits]) m.clear(); for (const m of [bulles, images]) vider(m); panneauVu = ''; plier(replie); vetirJeu(nom === 'jeu', deJeu); if (modeChange) ancrerLecture(); if (!piece) { for (const c of [fond, apercu?.c, tampon, tr?.couche?.fond]) jeter(c); vider(pannes); fond = apercu = tampon = forme_ = tr = vigile = null; spectres = []; persos.clear(); premier = true; oublierPapiers(); } else if (fond) { dimensionner(); panneau(derniers, lesTaches); } window.suivreAvancement?.(); };
  changer();
}
for (const b of boutonsTheme) b.addEventListener('click', () => geste('', 'theme', b.dataset.themeChoix)); for (const b of boutonsMode) b.addEventListener('click', () => geste('', 'mode', b.dataset.modeChoix));
function plier(v) { replie = v; document.body.classList.toggle('replie', v); document.getElementById('panneau').inert = v && !SERIEUX; document.getElementById('deplier').inert = !v; document.getElementById(document.body.dataset.onglet === 'avancement' ? 'avancement' : v && !SERIEUX ? 'scene' : 'panneau').append(defaire); reveiller(); } // barre cachée : « Annuler » s'affiche dans la pièce
function ranger(v) { panneauInitialise = true; plier(v); if (!DEMO) fetch('/api/tache', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ geste: 'panneau' }) }).catch(() => {}); } // le serveur s'en souvient
for (const [id, v] of [['replier', true], ['deplier', false]]) document.getElementById(id).addEventListener('click', () => { ranger(v); document.getElementById(v ? 'deplier' : 'replier').focus({ preventScroll: true }); });
let derniers = [], lesTaches = [], notifs = true; const gestesDemo = new Map(), rappelsDemo = new Map(), relaisDemo = new Set();
let lache = null; // l'agent qu'on vient de désélectionner dans la liste : son bouton « Ouvrir » reste caché tant que la souris n'a pas quitté sa ligne
const lacher = li => { if (lache && !li?.classList.contains('lache')) { lache = null; document.querySelectorAll('#listes .lache').forEach(l => l.classList.remove('lache')); } };
const choisir = id => { if (retenirLecture()) return; choisi = choisi === id ? null : id; panneau(derniers, lesTaches); };
// Choisi ailleurs que dans la liste : sa fiche s'ouvre, et la liste défile jusqu'à sa ligne. Un sous-agent mène à celle de son chef.
function montrer(id) {
  if (retenirLecture()) return; choisi = id; panneau(derniers, lesTaches); const zone = document.getElementById('projets'), cle = `[data-id="${CSS.escape(ligneDe(id, derniers))}"]`, liste = document.getElementById('listes'), li = (liste.querySelector('.corps' + cle) || liste.querySelector(cle))?.closest('li'); if (!li) return; devoiler(li); // le vigile n'a pas de ligne
  const a = li.getBoundingClientRect(), b = zone.getBoundingClientRect(), haut = a.top - b.top - 8, bas = a.bottom - b.bottom + 8, d = haut < 0 ? haut : bas > 0 ? Math.min(bas, haut) : 0;
  zone.scrollTop += d; // sans animation : la liste se redessine souvent, et l'interromprait
}
document.querySelector('aside').addEventListener('click', e => { const b = e.target.closest('#projets button'); if (b?.dataset.geste === 'toutFini') { toutFini = !toutFini; panneau(derniers, lesTaches); } else if (b?.dataset.geste === 'tardVu') { tardVu = tardVu === b.dataset.id ? null : b.dataset.id; panneau(derniers, lesTaches); } else if (b?.dataset.geste === 'coupFinal') coupFinal(b.dataset.id); else if (/^(suivre|repondre)$/.test(b?.dataset.geste)) suivreAgent(b.dataset.id); else if (b) b.dataset.geste ? (tardVu = null, geste(b.dataset.id, b.dataset.geste, Number(b.dataset.valeur) || undefined)) : (lache = e.detail && choisi === b.dataset.id ? choisi : null, choisir(b.dataset.id), !SERIEUX && lecture.open && lectureCorps.focus({ preventScroll: true })); }); // la fiche remplace la liste : le clavier la suit
document.querySelector('aside').addEventListener('mouseover', e => { survol = (e.target.closest('.sousconv') || e.target.closest('li')?.querySelector('.corps'))?.dataset.id || null; });
document.querySelector('aside').addEventListener('mousemove', e => lacher(e.target.closest('li'))); // pas « mouseover » : redessiner la liste en déclenche un faux, à côté de la ligne
document.querySelector('aside').addEventListener('mouseleave', () => { lacher(); survol = null; });
function sous(e) {
  const r = cv.getBoundingClientRect(), v = vue || { K, CX, CY }, x = (e.clientX - r.left) / v.K - v.CX, y = (e.clientY - r.top) / v.K - v.CY; let m = null, d = 1e9;
  for (const p of vigile ? [...persos.values(), vigile] : persos.values()) { const [a, b] = sommet(p), dx = Math.abs(x - a), dy = y - b; if (!p.part && dx < 85 && dy > -50 && dy < 250 && dx + Math.abs(dy - 90) < d) { m = p.id; d = dx + Math.abs(dy - 90); } }
  return m;
}
const lieuDe = e => { const r = cv.getBoundingClientRect(), v = vue || { K, CX, CY }; return HABIT.lieu?.((e.clientX - r.left) / v.K - v.CX, (e.clientY - r.top) / v.K - v.CY); }; // ce qui s'ouvre d'un clic dans le décor
cv.addEventListener('mousemove', e => { if (prise) return; survol = sous(e); cv.style.cursor = survol || lieuDe(e) ? 'pointer' : 'grab'; });
cv.addEventListener('mouseleave', () => { survol = null; });
// Caméra à la souris : glisser pour se déplacer, molette pour zoomer là où pointe la souris, double-clic dans le vide pour revenir à la vue d'ensemble.
let prise = null, glisse = false;
cv.addEventListener('pointerdown', e => { if (e.button > 1) return; e.preventDefault(); prise = { x: e.clientX, y: e.clientY }; glisse = false; cv.setPointerCapture(e.pointerId); });
cv.addEventListener('pointermove', e => {
  if (!prise) return; const dx = e.clientX - prise.x, dy = e.clientY - prise.y; if (!glisse && Math.hypot(dx, dy) < 5) return;
  glisse = true; survol = null; cv.style.cursor = 'grabbing'; prise = { x: e.clientX, y: e.clientY }; ancre = null; cible.z = cam.z; cible.x = cible.y = null; const k = cadre().K; cam.x += dx / k; cam.y += dy / k; bouger();
});
for (const n of ['pointerup', 'pointercancel']) cv.addEventListener(n, () => { prise = null; cv.style.cursor = 'grab'; });
cv.addEventListener('click', e => { if (glisse) { glisse = false; return; } const id = sous(e); if ((id || clique) && e.detail > 1) return; /* la suite d'un double-clic, même si l'agent a bougé entre-temps */ const lieu = !id && lieuDe(e); if (lieu) { clique = null; return lieu(); } cliquerAgent(id); });
cv.addEventListener('dblclick', e => { clique ? ouvrirAgent(clique) : sous(e) || lieuDe(e) || recentrer(); });
cv.addEventListener('wheel', e => { e.preventDefault(); const r = cv.getBoundingClientRect(); zoomer(Math.exp(-Math.max(-240, Math.min(240, e.deltaY * (e.deltaMode ? 32 : 1))) * .0016), e.clientX - r.left, e.clientY - r.top); }, { passive: false });
const bouger = () => { touche = performance.now(); document.getElementById('recentrer').hidden = cible.z === 1 && Math.hypot(cible.x ?? cam.x, cible.y ?? cam.y) < 1; reveiller(); };
function zoomer(f, x = (scene.clientWidth - marge()) / 2, y = scene.clientHeight / 2) { const c = cadre(); cible.x = cible.y = null; cible.z = Math.max(.5, Math.min(zMax(), cible.z * f)); ancre = { x, y, wx: x / c.K - c.CX, wy: y / c.K - c.CY }; bouger(); }
function recentrer() { ancre = null; cible.z = 1; cible.x = cible.y = 0; bouger(); }
for (const [id, f] of [['plus', () => zoomer(1.35)], ['moins', () => zoomer(1 / 1.35)], ['recentrer', recentrer]]) document.getElementById(id).addEventListener('click', f);
addEventListener('keydown', e => { if (SERIEUX || ongletActif !== 'bureau' || e.ctrlKey || e.altKey || e.metaKey) return; if (e.key === '+' || e.key === '=') zoomer(1.35); else if (e.key === '-') zoomer(1 / 1.35); else if (e.key === '0') recentrer(); });

addEventListener('keydown', e => { if (e.key !== 'F11') return; e.preventDefault(); document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen().catch(() => {}); });

// ---------- Données ----------
function demo() {
  const S = { clairiere: { 'Atlas': 'xcxcx', 'Boréal': 'cxC', 'Comète': 'c', _: ['Delta', 'Comète', 'Atlas'] }, neufs: { 'Projet A': 'cx', 'Projet B': 'cc', 'Projet C': 'x', 'Projet D': 'cx', 'Projet E': 'c', 'Projet F': 'x', 'Projet G': 'c', 'Projet H': 'x', 'Projet I': 'c', 'Projet J': 'x', _: ['Projet A', 'Projet B'] }, calme: { 'Projet A': 'xxc', 'Projet B': 'cc', 'Projet E': 'x', 'Projet C': 'C', _: ['Projet A', 'Projet B', 'Projet C'] }, charge: { 'Projet A': 'xxxcxc', 'Projet C': 'ccCcx', 'Projet B': 'cca', 'Projet E': 'cx', 'Projet D': 'xx', 'Projet F': 'x', 'Hors projet': 'c', _: ['Projet A', 'Projet B', 'Projet C', 'Projet D', 'Projet E', 'Projet A'] }, seul: { 'Projet A': 'xxc', _: ['Projet A', 'Projet A'] }, un: { 'Projet A': 'c', _: [] }, dodo: { _: ['Projet B'] }, reel: { 'Projet B': 'c', 'Hors projet': 'c', _: ['Projet B', 'Projet B', 'Projet A'] }, trois: { 'Projet B': 'c', 'Hors projet': 'c', _: ['Projet B'] }, deux: { 'Projet A': 'x', _: ['Projet A'] }, quatre: { 'Projet A': 'xc', _: ['Projet A', 'Projet B', 'Projet B'] }, cinq: { 'Projet A': 'xc', 'Projet B': 'cc', _: ['Projet C'] }, zero: { _: [] }, cafe: { 'Projet B': 'cc', _: ['Projet B'] }, feu: { 'Projet A': 'cxc', _: ['Projet B'] }, papier: { 'Projet A': 'cxc', 'Projet B': 'cc', _: ['Projet B'] }, signaux: { 'Projet A': 'CCC', 'Projet B': 'CCC', 'Projet C': 'CCC', 'Projet D': 'CCc', _: [] }, groupe: { 'Projet A': 'xc', 'Projet B': 'ccC', _: ['Projet B', 'Projet B', 'Projet C', 'Projet C'] } }[new URLSearchParams(location.search).get('demo') || 'charge'];
  const T = [['code', 'Écrit personnage.cpp'], ['terminal', 'Lance les tests'], ['lit', 'Lit la documentation'], ['web', 'Cherche sur le web'], ['pense', 'Réfléchit'], ['equipe', 'Attend son équipe']], N = ['Animations', 'Combat', 'Relecture', 'Interface', 'Niveau 2', 'Corrections', 'Sons', 'Optimisation', 'Menu', 'Sauvegarde'], now = Date.now(), r = []; let i = 0;
  for (const p in S) if (p !== '_') for (const c of S[p]) { const w = c === 'C', t = T[i % 6]; r.push({ id: 'demo' + i, equipe: { c: 'claude', a: 'antigravity' }[c.toLowerCase()] || 'codex', nom: N[i % 10], etat: w ? 'attend' : 'travail', genre: w ? 'attend' : t[0], action: w ? 'Te pose une question' : t[1], attente: !w && t[0] === 'equipe' || undefined, projet: p, origine: 'Session', modele: '', depuis: now, ouvrable: true }); i++; }
  for (const p of S._) { r.push({ id: 'demo' + i, equipe: i % 2 ? 'claude' : 'codex', nom: N[i % 10], etat: 'pause', genre: 'pause', action: '', projet: p, origine: 'Session', modele: '', depuis: now - (new URLSearchParams(location.search).get('demo') === 'cafe' ? .5 : i * 7 % 13 + (S._.length === 1 ? 9 : 1)) * 60000 }); i++; }
  r.forEach((a, i) => { if (a.equipe === 'antigravity') return; const pct = [22, 48, 71, 91, 35, 12, 64][i % 7], n = [0, 0, 1, 4, 0, 0, 0][i % 7]; a.contexte = { tokens: pct * 3670, limite: 367000, pct, resumes: n, niveau: pct >= 70 || n > 1 ? 2 : pct >= 50 || n ? 1 : 0 }; a.relais = relaisDemo.has(a.id) ? 'envoye' : !a.contexte.niveau ? undefined : a.etat === 'pause' ? 'relais' : a.contexte.niveau === 2 ? 'attendre' : undefined; });
  r.forEach((a, i) => { const total = 3 + i % 4, fait = i * 2 % total; if (a.equipe !== 'antigravity' && a.etat !== 'pause') a.avancement = { fait, total, pct: Math.round(fait / total * 100), etapes: ['Lire le code actuel', 'Écrire le changement', 'Relancer les essais', 'Vérifier dans le jeu', 'Mettre à jour les notes', 'Ranger'].slice(0, total).map((titre, n) => ({ titre, etat: n < fait ? 'fait' : n === fait ? 'cours' : 'reste' })) }; });
  if (new URLSearchParams(location.search).get('demo') === 'signaux') r.slice(0, 11).forEach((a, i) => Object.assign(a, i < 9 ? { demande: ['question', 'accord', 'plan'][i / 3 | 0], action: ['Te pose une question', 'Attend ton accord', 'Attend ta validation du plan'][i / 3 | 0], depuis: now - [1, 14, 45][i % 3] * 60000 } : { demande: ['panne', 'coupe'][i - 9], action: ['En panne', 'Arrêté'][i - 9], depuis: now - 20 * 60000 })); // chaque attente, à 1, 14 et 45 minutes, puis les deux pannes
  const enFeu = new URLSearchParams(location.search).get('demo') === 'feu'; r.forEach((a, i) => { const c = (enFeu ? [{ cpu: 31, quoi: 'cl' }, { cpu: 9, gpu: 58, quoi: 'blender' }, { cpu: 52, gpu: 94, quoi: 'UnrealEditor' }] : [{ cpu: 34, quoi: 'cl' }, , { cpu: 3, quoi: 'node' }, { cpu: 12, gpu: 71, quoi: 'UnrealEditor' }, , { gpu: 8, quoi: 'python' }])[i]; if (c && a.etat !== 'pause') a.conso = { ...c, premier: i === (enFeu ? 2 : r.length > 3 ? 3 : 0) || undefined }; const o = [[['Unreal', 'Build']], , , [['Unreal', 'Tests'], ['Blender', 'Rendu']], [['Blender', '']], [['python', '']]][i]; if (o && a.etat !== 'pause') a.logiciels = o.map(([nom, quoi]) => ({ nom, quoi })); });
  if (new URLSearchParams(location.search).get('demo') === 'groupe') for (const a of r) { const c = r.find(b => b.projet === a.projet); if (c !== a) { a.parent = c.id; a.parentNom = c.nom; } }
  if (new URLSearchParams(location.search).get('demo') === 'clairiere') simulerCombats(r);
  const T2 = ['Le menu est terminé et installé. Tu peux le tester depuis le lanceur.', 'Je garde la version A, ou tu préfères la B ?', 'Tous les tests passent. Deux fichiers modifiés.'], q = r.filter(a => a.etat !== 'travail').map((a, i) => ({ id: a.id, nom: a.nom, projet: a.projet, equipe: a.equipe, parent: a.parent, parentNom: a.parentNom, contexte: a.contexte, relais: a.relais, lien: 'demo', repondre: { codex: 'direct', antigravity: 'copie' }[a.equipe], type: a.etat === 'attend' || i % 3 === 1 ? 'question' : 'fini', t: a.etat === 'attend' ? now - 120000 : a.depuis, texte: a.etat === 'attend' ? questionsDemo[0].question : T2[i % 3], ...(a.etat !== 'attend' && i % 3 === 2 ? i % 6 === 5 ? { attente: "J'attends que l'autre agent ait fini.", autrui: true } : { aVoir: 'Il reste ton essai du menu.' } : {}), geste: gestesDemo.get(a.id) ?? (i === 3 ? 'tard' : ''), rappel: rappelsDemo.get(a.id), ...(i === 1 && a.etat !== 'attend' ? { panne: true, texte: "You've hit your limit" } : {}) })).filter(q => q.geste !== 'vu');
  if (new URLSearchParams(location.search).has('choix')) {
    const x = q.find(t => t.id === 'demo8' && t.type === 'question');
    if (x) {
      r.find(a => a.id === x.id).equipe = x.equipe = 'codex';
      Object.assign(x, { t: now - 1200000, texte: questionsDemo[0].question, accord: { cle: 7, questions: [questionsDemo[0]] } });
    }
  }
  for (const x of q) { const essai = essaiDeQuete(x.id); if (essai) Object.assign(x, { type: 'fini', geste: gestesDemo.get(x.id) ?? '', t: Math.floor(performance.timeOrigin) - Number(x.id.slice(4)) * 1000, prime: essai.prime, etapesFaites: essai.etapesFaites, texte: essai.texte, panne: false, autrui: false, attente: '', aVoir: '' }); }
  for (const x of q) if (x.type === 'fini' && !relaisDemo.has(x.id) && !r.some(b => b.parent === x.id && b.etat !== 'pause')) { const a = r.find(a => a.id === x.id); x.contexte = a.contexte = null; x.relais = a.relais = undefined; } // fini : rien à renouveler
  for (const x of q) Object.assign(x, missionsDemo.get(x.id), { motif: reprisesDemo.get(lundiDe(x.t) + '|' + x.id) });
  const cx = r.filter(a => a.equipe === 'codex' && a.etat === 'travail'), tour = Math.floor(now / 14000), cc = r.find(a => a.equipe === 'claude' && a.etat === 'travail'), garde = cx.length || cc ? { surveille: [...cx.slice(0, 2).map((a, i) => ({ id: a.id, verifie: tour % 4 === i })), ...(cc ? [{ id: cc.id, verifie: tour % 4 === 2, refus: true }] : [])] } : null; // en démo, il contrôle deux agents de Codex, va voir un refus chez Claude, puis fait sa ronde
  const tourne = Math.floor(now / 4000), paire = [[0, 2], [2, 0], [3, 1], [1, 4], [4, 0], [0, 5]][tourne % 6], paroles = new URLSearchParams(location.search).get('demo') === 'papier' ? [{ de: 'demo' + paire[0], a: 'demo' + paire[1], t: tourne * 4000 }] : [];
  return { heure: now, erreurs: [], paroles, exploits: exploitsDemo(), jeu: jeuDemo, pc: { ...(enFeu ? { cpu: 96, gpu: 97 } : { cpu: 57, gpu: 82 }), gpuVu: true, autres: [{ nom: 'chrome', cpu: 4, gpu: 6 }] }, ...travailDemo(r, q), ...veilleDemo(r), ...majDemo(), agents: r.filter(a => a.etat !== 'pause' || gestesDemo.get(a.id) !== 'vu' || relaisDemo.has(a.id) || r.some(b => b.parent === a.id && b.etat !== 'pause')), taches: q, notif: notifs, theme: themeDemo, son: sonDemo, chat: chatDemo, ...bandeauDemo, vigile: garde, panneau: !new URLSearchParams(location.search).has('replie'), accueil: (envoyer.accueil ?? new URLSearchParams(location.search).has('accueil')) ? { claude: true, codex: true, antigravity: true, projets: 1 } : null };
}
const info = document.getElementById('info'); let finSignal = 0;
function signaler(texte) { info.hidden = false; info.textContent = texte; finSignal = Date.now() + 8000; } // le prochain relevé, trois secondes plus tard au plus, ne l'efface pas
let panneauInitialise = false;
function recevoir(d) {
  suivreRelais(d);
  decalage = d.heure - Date.now(); derniers = d.agents; lesTaches = d.taches;
  for (const q of lesTaches) if (fiches.has(q.id) || ficheFil?.id === q.id) rafraichirBilans(q.id);
  notifs = d.notif; for (const [p, r] of d.couleurs || []) rangs.set(p, r); suivreBourse(d); habiller(d.theme); suivreTravail(d); veiller(d); if (d.ouvrir) d.ouvrir.startsWith('https:') ? window.open(d.ouvrir, '_blank', 'noopener') : location.href = d.ouvrir; if (d.suivre) suiteFil = d.suivre;
  if (!panneauInitialise) { panneauInitialise = true; if (d.panneau === false) plier(true); }
  const piece = aLeurPoste(d.agents, d.taches); if (!SERIEUX) { placer(piece); surveiller(d.vigile); discuter(d.paroles); } veilleVue = d.vigile?.surveille || []; panneau(d.agents, d.taches); mesurer(d.agents); if (SERIEUX) dessinerVues(); suivreReponse(); window.suivreAvancement?.();
  suivreMaj(d.maj); muet.hidden = d.notif; for (const b of document.querySelectorAll('.interrupteur:not([data-ia])')) b.setAttribute('aria-checked', d.notif); document.getElementById('g-sons').hidden = !d.notif; montrerSons(d.son, d.nomSon); montrerChats(d.chat); montrerBandeau(d);
  if (Date.now() >= finSignal) info.hidden = !d.erreurs.length, info.textContent = d.erreurs.length ? `Lecture impossible. ${d.erreurs.join(' ; ')}` : '';
}
let prochain = 0;
async function relever() {
  clearTimeout(prochain);
  let d; try { d = DEMO ? demo() : await (await fetch('/api/agents' + (document.hidden ? '?cache' : ''), { signal: AbortSignal.timeout(8000) })).json(); ennuis.lien = 0; relie = true; } catch { ennuis.lien++; }
  if (d) try { recevoir(d); ennuis.releve = 0; } catch (e) { ennuis.releve++; console.error(e); signaler("L'affichage a échoué. Nouvel essai dans quelques secondes."); }
  else { retirerSquelette(parId('listes')); info.hidden = false; info.textContent = 'Connexion au bureau perdue. Relance Open Space.'; }
  clearTimeout(prochain); prochain = setTimeout(relever, document.hidden ? 10000 : 3000);
}
document.addEventListener('visibilitychange', () => { if (!document.hidden) relever(); }); // de retour : à jour tout de suite
suivreSoleil(); setInterval(suivreSoleil, 30000); new ResizeObserver(suivreTaille).observe(scene); addEventListener('resize', suivreTaille);
poserSquelette(parId('listes'), 'sq-listes', 6);
relever(); requestAnimationFrame(boucle);
