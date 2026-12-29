'use strict';
// ---------- Ce que partagent les habits ----------
// Un habit neuf décrit ses matières et ses détails ; la charpente commune est ici : mêmes places, mêmes dimensions que les dessins de dessin.js.
// Pour en ajouter un : un fichier qui remplit HABITS, ses couleurs de page dans habits.css, ses boutons dans index.html, son nom dans THEMES (moteur/src/suivi.rs), dans http.rs, dans OpenSpace.csproj et dans Programme.cs.
function auSol(x0, x1, y0, y1, r = 14) { g.save(); g.globalAlpha = .4 * HABIT.ombre[1]; g.fillStyle = HABIT.ombre[0]; g.fill(chemin([P(x0, y0), P(x1, y0), P(x1, y1), P(x0, y1)], r)); g.restore(); }
function lueur(x, y, r, k, a = .5) { const d = g.createRadialGradient(x, y, 0, x, y, r); d.addColorStop(0, k); d.addColorStop(1, k + '00'); g.save(); g.globalCompositeOperation = HABIT.claire ? 'source-over' : 'screen'; g.globalAlpha *= a; g.fillStyle = d; g.fill(rond(x, y, r)); g.restore(); }
const surMur = (mur, c, z, f) => mur === 'X' ? plan('X', c, 0, z, f) : plan('YR', 0, c, z, f); // un mur du fond, u = 0 en c : X à droite, YR à gauche
const auMur = (mur, a0, a1, p, z0, z1, ...k) => mur === 'X' ? boite(a0, a1, 0, p, z0, z1, ...k) : boite(0, p, a0, a1, z0, z1, ...k); // un volume contre ce mur, profond de p
const devantMur = (mur, c, p, z, f) => mur === 'X' ? plan('X', c, p, z, f) : plan('YR', p, c, z, f), pointMur = (mur, c, p, z) => mur === 'X' ? P(c, p, z) : P(p, c, z);
const au = (graine, n) => hash(graine + '/' + n) % 1000 / 1000;

// Le canapé, en quatre morceaux. T : la caisse, C : les coussins, chacun [dessus, face gauche, face droite].
const banquettes = (T, C, r = 10, sous) => ({
  canape: [620, 520, 230, 260, () => { auSol(-.1, 3.5, -.1, 1.25, 20); boite(0, 3.4, -.1, .25, .1, 1.02, ...T, r); boite(0, 3.4, .2, 1.05, .1, .42, ...T, r); for (let i = 0; i < 3; i++) boite(.3 + i * .95, 1.2 + i * .95, .22, 1.03, .4, .53, ...C, 12); boite(-.05, .28, -.1, 1.08, .1, .7, ...T, r); sous?.(1.05); arete([[.05, 1.08, .08], [3.35, 1.08, .08]]); }],
  canapeDos: [620, 520, 230, 260, () => { auSol(-.05, 3.5, -.05, 1.35, 20); boite(0, 3.4, 0, .9, .1, .42, ...T, r); for (let i = 0; i < 3; i++) boite(.3 + i * .95, 1.2 + i * .95, .03, .85, .4, .53, ...C, 12); boite(-.05, .28, 0, 1.12, .1, .7, ...T, r); }],
  dossier: [620, 520, 230, 260, () => { boite(3.14, 3.47, 0, 1.12, .1, .7, ...T, r); boite(0, 3.42, .84, 1.15, .1, 1.02, ...T, r); sous?.(1.15, true); arete([[.08, 1.16, .1], [3.36, 1.16, .1]]); }],
  accoudoir: [200, 260, 100, 170, () => boite(3.14 - 3.3, 3.47 - 3.3, -.5, .68, .1, .7, ...T, r)],
});
const fauteuilDe = (i, T, C, r = 10, plus) => image('fauteuilDe' + i, 330, 320, 160, 235, () => { // une place, face à nous
  auSol(-.62, .74, -.66, .68, 18); boite(-.62, .64, -.66, -.34, .1, 1.12, ...T, r); boite(-.62, -.38, -.5, .5, .1, .66, ...T, r); boite(-.4, .42, -.4, .48, .1, .42, ...T, r); boite(-.38, .42, -.36, .5, .4, .52, ...C, 12); plus?.(); boite(.4, .64, -.5, .5, .1, .62, ...T, r);
});
// Le bureau. o : pieds, dessus (trois faces chacun), e (épaisseur d'un pied), caisse(vif, k), surface(vif, k), lisere (néon ou trait), clavier, touches [allumées, éteintes], objets : des fonctions (x, y, k)
const posteDe = (n, etat, k, o) => { const vif = etat !== 'vide' && etat !== 'pause'; return image(`poste|${n}|${vif}|${k}`, 460, 370, 285, 170, () => {
  const x0 = -1, x1 = 1.18, y0 = .65, y1 = 1.42, z = .98, e = o.e || .12, pieds = b => { for (const a of [x0 + .06, x1 - .06 - e]) boite(a, a + e, b, b + e, 0, z, ...o.pieds, 3); }; auSol(x0, x1 + .1, y0, y1 + .25, 12);
  pieds(y0 + .06); o.caisse(vif, k); pieds(y1 - .06 - e); boite(x0, x1, y0, y1, z, ZB, ...o.dessus, 5); o.surface?.(vif, k);
  const bord = trace([[x0 + .06, y1, z + .02], [x1 - .02, y1, z + .02], [x1, y0 + .06, z + .02]]); o.neon && vif ? neon(bord, k, 4.5, .8) : ligne(bord, 4.5, vif ? k : melange(k, o.dessus[1], .55));
  if (typeof o.clavier === 'function') o.clavier(vif, k); else { boite(-.47, .37, .77, 1.03, ZB, ZB + .035, ...o.clavier, 3); plan('SOL', -.45, .79, ZB + .04, () => { for (let i = 0; i < 9; i++) for (let j = 0; j < 3; j++) plein(rr(3 + i * 10.6, 3 + j * 8.6, 8, 6, 1.6), o.touches[+!vif]); }); }
  o.objets[hash('bureau' + n) % o.objets.length](...P(-.82, 1.16, ZB), k);
}); };
const socleEcran = (...k) => { boite(-.22, .16, 1.06, 1.3, ZB, ZB + .03, ...k, 3); boite(-.08, .02, 1.12, 1.2, ZB, ZB + .3, ...k, 2); }, cadreEcran = (...k) => boite(-.46, .36, 1.14, 1.22, ZB + .17, ZB + .78, ...k, 5); // à la place exacte de l'écran, pile en face de la tête
const iconeEcran = (genre, miroir, f) => { const on = ICONES[genre]; if (on) plan('X', -.05, 1.22, ZB + .475, () => { if (miroir) g.scale(-1, 1); f(on, genre === 'attend'); }); };
// Le grand écran de la partie à deux : f 0 en veille, 1 à 12 pendant qu'on joue. o : meuble(), cadre, veille(), scene(f, R)
const ecranSur = (f, o) => image('duel' + f, 420, 500, 205, 330, () => {
  auSol(-1.25, 1.35, -.2, .5, 14); o.meuble(); boite(-1.22, 1.22, -.08, .06, .68, 1.98, ...o.cadre, o.r || 6); o.avant?.(f);
  plan('X', -1.13, .07, 1.91, () => { g.save(); g.clip(rr(0, 0, 276, 142, 5)); sansTon(() => f ? o.scene(f, (x, y, w, h, k) => { g.fillStyle = k; g.fillRect(x, y, w, h); }) : o.veille()); g.restore(); plein('M20 0 H70 L20 142 H0 V60Z', '#fff', .06); }); arete([[-1.22, .07, .68], [-1.22, .07, 1.98], [1.22, .07, 1.98], [1.22, .07, .68], [-1.22, .07, .68]], 1, f ? 1 : .3); o.apres?.(f);
});
// La boisson : un meuble bas, ce qui la sert dessus, et la tasse. f : 0 au repos, 1 à 3 pendant que ça coule. o : corps, plateau, face(), machine(z, f), jet, froid
const buvetteDe = (f, o) => image('cafe' + f, 230, 420, 110, 320, () => {
  const N = .92; auSol(-.42, .5, -.35, .52, 8); boite(-.42, .42, -.35, .4, 0, N, ...o.corps, 4); if (o.face) plan('X', -.42, .4, N - .02, o.face); boite(-.45, .45, -.37, .44, N, N + .08, ...o.plateau, 4); arete([[-.44, .45, N - .02], [.44, .45, N - .02]], 1); o.machine(N + .08, f);
  const [x, y] = P(-.02, .22, N + .1); if (f) ligne(`M${x} ${y - 50} V${y - 22}`, 4, o.jet); godet(x, y - 11); if (f && !o.froid) for (const q of [-5, 5]) ligne(`M${x + q} ${y - 26 - f * 5} q-5 -7 0 -12 q5 -6 0 -11`, 2.6, HABIT.vapeur);
});
// La cuisine de la grande salle, et la petite : armoire(), puis un plan de travail. poser(places) : ce qu'il porte, à ces y.
const cuisines = o => { const plan_ = (fin, n) => { boite(0, .8, 1.05, fin, 0, .92, ...o.corps, 4); const l = (fin - 1.05) / n; for (let i = 0; i < n; i++) plan('YR', .8, 1.05 + (i + 1) * l - .03, .88, () => o.porte(l * U - 8, 94)); boite(-.02, .86, 1.03, fin + .04, .92, 1, ...o.plateau, 4); arete([[.87, 1.08, .9], [.87, fin, .9]]); };
  return { cuisine: [560, 580, 480, 310, () => { o.armoire(); plan_(3.7, 3); o.poser([1.55, 2.2, 2.55, 3.2]); }], cuisinette: [420, 500, 330, 310, () => { o.armoire(); plan_(2.36, 2); o.poser([1.5, 1.95, 2.2]); }] }; };
function dormeurDe(l) { const [x, y] = P(.85, .72, .98); forme(`M${x - 56} ${y + 96} C${x - 58} ${y + 40} ${x - 30} ${y + 34} ${x} ${y + 34} C${x + 34} ${y + 34} ${x + 58} ${y + 44} ${x + 56} ${y + 100}Z`, l.pull[0], l.pull[1], -8, -6); g.save(); g.translate(x, y); g.rotate(-.1); tete(l, 'fermes'); g.restore(); }
// Le lit de la chambre : tête au mur du fond, x 0..1.7, y 0..3.05. l : celui qui y dort. o : bois, matelas, oreiller, couverture (trois faces), revers, dessus(), avant()
const litDe = (k, l, o) => image(`lit|${k}|${l ? l.id : ''}`, 570, 560, 345, 245, () => {
  const z = .72, y0 = l ? 1.2 : 1.05, [c, d, e] = o.couverture; auSol(-.05, 1.85, -.05, 3.25, 20); boite(0, 1.7, 0, .16, 0, 1.2, ...o.bois, 8); o.tete?.(); boite(0, 1.7, .14, 3.05, .08, .36, ...o.bois, 6); boite(.06, 1.6, .16, 2.86, .34, .56, ...o.matelas, 12); boite(.22, 1.48, .24, .86, .55, .72, ...o.oreiller, 16);
  if (l) dormeurDe(l); boite(-.04, 1.74, y0, 3.06, .34, z, c, d, e, 18); boite(-.05, 1.75, y0 - .02, y0 + .3, .5, z + .03, ...o.revers, 14); if (l) plan('SOL', .85, 2.1, z + .01, () => { plein(rond(7, 5, 52, 92), d, .45); forme(rond(0, 0, 48, 88), melange(c, '#ffffff', .1), c, -6, -6); }); o.dessus?.(z + .015); o.fin?.();
});
function baril(x, y, r, h, [c, o], fer = '#3a3438') { // debout ; x, y : le milieu de son pied
  forme(`M${x - r * .84} ${y} Q${x} ${y + r * .5} ${x + r * .84} ${y} C${x + r * 1.12} ${y - h * .35} ${x + r * 1.12} ${y - h * .65} ${x + r * .84} ${y - h} H${x - r * .84} C${x - r * 1.12} ${y - h * .65} ${x - r * 1.12} ${y - h * .35} ${x - r * .84} ${y}Z`, c, o, -r * .3, 0);
  for (const q of [-.5, -.05, .42]) ligne(`M${x + q * r} ${y - h + 4} q${q * r * .3} ${h * .5} 0 ${h - 2 + r * .2}`, 1.8, melange(o, '#000000', .15)); for (const [q, w] of [[.18, 1.02], [.8, 1.02]]) ligne(`M${x - r * w} ${y - h * q} Q${x} ${y - h * q + r * .46} ${x + r * w} ${y - h * q}`, 5, fer);
  forme(rond(x, y - h, r * .84, r * .36), melange(c, '#ffffff', .12), o, -3, -3); ligne(rond(x, y - h, r * .84, r * .36), 3, melange(o, '#000000', .1));
}

// ---------- La pièce ----------
function planches(l, long, tons, joint, dans = [0, NX, 0, NY]) { // un sol en lames
  const [x0, x1, y0, y1] = dans; for (let y = y0, i = 0; y < y1; y += l, i++) for (let x = x0 - (i * 1.7 % long); x < x1; x += long) { const h = hash('p' + i + '/' + Math.round(x * 10)) % (tons.length + 2), a = Math.max(x0, x), b = Math.min(x1, x + long), v = Math.min(y1, y + l); if (h < tons.length) face([[a, y, 0], [b, y, 0], [b, v, 0], [a, v, 0]], tons[h]); if (x > x0) ligne(trace([[x, y, 0], [x, v, 0]]), 1.4, joint); }
  for (let y = y0 + l; y < y1; y += l) ligne(trace([[x0, y, 0], [x1, y, 0]]), 1.4, joint);
}
function cieux(w, h, graine, haut, bas) { // le ciel à cette heure ; haut et bas : [nuit, aube, crépuscule, jour]
  const de = c => selon(c[0], LUM.matin ? c[1] : c[2], c[3]), d = g.createLinearGradient(0, 0, 0, h); d.addColorStop(0, de(haut)); d.addColorStop(1, de(bas)); g.fillStyle = d; g.fillRect(0, 0, w, h); astres(w, h, graine, melange(de(haut), de(bas), .3));
  for (let i = 0, a = au(graine, 'n') * 60; a < w; a += 90 + au(graine, 'a' + i) * 90, i++) for (const [q, s, r] of [[-20, 5, 12], [0, 0, 17], [20, 5, 11]]) plein(rond(a + q, h * (.14 + au(graine, 'b' + i) * .2) + s, r * 1.5, r * .6), selon(melange(haut[0], '#ffffff', .12), '#ffd2b8', '#ffffff'), .8 - .4 * (1 - LUM.jour) - .3 * LUM.dore);
}
const DEHORS = [['#0d1433', '#7f9bcf', '#5a5a9c', '#7fbbe8'], ['#2c3a6e', '#ffd9b0', '#ffab70', '#e4f3fb']];
// o : socle, sol, dalles(), melange (vers quoi pâlissent les tapis), coin { c, bord, nom, k }, murs [gauche, droit], chant, bouts [gauche, droit], paroi(mur, l, h), plinthe [gauche, droite], bandeau, lampe,
// fenetre(mur, c) devant chaque bureau et sur les murs libres, entre(mur, c) entre deux bureaux, clou(mur, c) : la pièce maîtresse, porte(l, h), nom(texte, taille, couleur), fin(infos)
function piece(o) {
  if (HABIT.da) o = neonise(o); // voir neons.js
  const CH = forme_.type === 'chambre', PT = forme_.type === 'petit', D = forme_.droit, G = forme_.gauche;
  boite(-.14, NX + .08, -.14, NY + .08, -.34, 0, ...o.socle, 10); const sol = face([[0, 0, 0], [NX, 0, 0], [NX, NY, 0], [0, NY, 0]], o.sol); g.save(); g.clip(sol); o.dalles?.(); g.restore();
  const tapis = o.tapis || ((x0, x1, y0, y1, c, bord) => { face([[x0, y0, 0], [x1, y0, 0], [x1, y1, 0], [x0, y1, 0]], c, 14); ligne(chemin([P(x0 + .1, y0 + .1), P(x1 - .1, y0 + .1), P(x1 - .1, y1 - .1), P(x0 + .1, y1 - .1)], 10), 4, bord); });
  const ilots = [...D.ilots.map(i => [i, false, RANGS[D.rangs - 1] + 1.53]), ...G.ilots.map(i => [i, true, RANGS[G.rangs - 1] + 1.75])], F = o.force || [.72, .35];
  for (const [i, mi, fin] of ilots) { const k = teinte(i.nom), c = melange(k, o.melange, F[0]), q = melange(k, HABIT.da ? c : o.melange, F[1]), a = i.a - 1.15, b = i.b + 1.2; mi ? tapis(.2, fin, a, b, c, q) : tapis(a, b, .15, fin, c, q); }
  if (CH) { const k = teinte(D.ilots[0].nom); plan('SOL', 3.35, 4.35, 0, () => { plein(rond(0, 0, 148), melange(k, o.melange, F[0])); ligne(rond(0, 0, 134), 5, melange(k, o.melange, F[1])); }); }
  else { (o.coin.sol || tapis)(AFK.x - .1, NX - .15, AFK.y - .05, NY - .15, o.coin.c, o.coin.bord); plan('SOL', PT ? (NX - 1.1) / 2 : (AFK.x + NX) / 2, NY - (PT ? .4 : .5), 0, () => (o.coin.ecrire || o.nom)(o.coin.nom, PT ? 42 : 56, o.coin.k)); }
  o.ausol?.({ CH, PT, sol, ilots });
  // le jour tombe au pied des fenêtres
  if (LUM.jour && !o.sansSoleil) { g.save(); g.clip(sol); g.globalCompositeOperation = 'soft-light'; g.globalAlpha = .5 * LUM.jour; g.fillStyle = selon('#ffffff', '#ffc08a', '#ffffff'); const rayon = (...p) => g.fill(chemin(p.map(([x, y]) => P(x, y)), 2)); for (const [i, mi] of ilots) for (let c = i.a; c <= i.b + .1; c += PAS) mi ? rayon([.1, c - .4], [.1, c + .4], [2.6, c + 1.3], [2.6, c + .3]) : rayon([c - .4, .1], [c + .4, .1], [c + 1.3, 2.4], [c + .3, 2.4]); g.restore(); }
  const mg = face([[0, 0, 0], [0, NY, 0], [0, NY, HM], [0, 0, HM]], o.murs[0]), md = face([[0, 0, 0], [NX, 0, 0], [NX, 0, HM], [0, 0, HM]], o.murs[1]);
  if (o.paroi) for (const [m, mur, l] of [[mg, 'YR', NY], [md, 'X', NX]]) { g.save(); g.clip(m); mur === 'X' ? plan('X', 0, 0, HM, () => o.paroi('X', l * U, HM * U)) : plan('YR', 0, NY, HM, () => o.paroi('YR', l * U, HM * U)); g.restore(); }
  face([[0, -.14, HM], [NX, -.14, HM], [NX, 0, HM], [0, 0, HM]], o.chant); face([[-.14, -.14, HM], [0, -.14, HM], [0, NY, HM], [-.14, NY, HM]], o.chant); face([[0, NY, 0], [-.14, NY, 0], [-.14, NY, HM], [0, NY, HM]], o.bouts[0]); face([[NX, 0, 0], [NX, -.14, 0], [NX, -.14, HM], [NX, 0, HM]], o.bouts[1]);
  if (o.bandeau) for (const [i, mi] of ilots) { const a = Math.max(.05, i.a - 1.15), b = i.b + 1.2, [z0, z1] = o.bandeau; face(mi ? [[0, a, z0], [0, b, z0], [0, b, z1], [0, a, z1]] : [[a, 0, z0], [b, 0, z0], [b, 0, z1], [a, 0, z1]], teinte(i.nom)); }
  if (o.plinthe) { face([[0, 0, 0], [0, NY, 0], [0, NY, .16], [0, 0, .16]], o.plinthe[0]); face([[0, 0, 0], [NX, 0, 0], [NX, 0, .16], [0, 0, .16]], o.plinthe[1]); }
  ligne(trace([[0, 0, 0], [0, 0, HM]]), 2, o.bouts[0]); o.angle?.(); eclairer();
  if (LUM.jour < 1 || !HABIT.claire) { const a = (o.force_lampe || .42) * (HABIT.claire ? 1 - LUM.jour : 1 - .55 * LUM.jour), k = o.lampe; for (const [i, mi] of ilots) { const m = (i.a + i.b) / 2; mi ? flaque('SOL', 1.8, m, 0, 380, k, a, sol) : flaque('SOL', m, 1.8, 0, 380, k, a, sol); } flaque('SOL', CH ? 3.35 : (AFK.x + NX) / 2, CH ? 4.35 : (AFK.y + NY) / 2, 0, CH ? 300 : 520, k, a, sol); }
  // les ouvertures : une par bureau du premier rang, une sur chaque mur libre
  for (const [i, mi] of ilots) { const mur = mi ? 'YR' : 'X'; for (let n = 0; n < i.cols; n++) { o.fenetre?.(mur, i.a + n * PAS); if (n) o.entre?.(mur, i.a + (n - .5) * PAS); } } 
  for (const l of [D.ilots, G.ilots]) for (let n = 1; n < l.length; n++) o.entre?.(l === G.ilots ? 'YR' : 'X', (l[n - 1].b + l[n].a) / 2);
  if (CH) o.fenetre?.('YR', 1.75); else if (!G.ilots.length) { const a = COULOIR + .85; for (let c = a + 1; c < NY - .8; c += PAS) o.fenetre?.('YR', c); }
  if (!CH) PT ? o.clou?.('YR', COULOIR > 5 ? 3 : 1.45) : o.clou?.('X', 1.58);
  plan('YR', 0, COULOIR + .62, 2.05, () => o.porte(1.24 * U, 2.05 * U));
  for (const [i, mi] of ilots) { const m = (i.a + i.b) / 2, nom = i.nom.toUpperCase(), t = Math.min(o.tailleNom || 58, (i.cols * PAS * U - 44) / nom.length / .7); surMur(mi ? 'YR' : 'X', m, 2.8, () => o.nom(nom, t, teinte(i.nom))); }
  o.fin?.({ CH, PT, sol, ilots });
}
