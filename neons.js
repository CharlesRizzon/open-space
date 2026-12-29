'use strict';
// ---------- La direction artistique de Geek, dans tous les univers ----------
// Chaque habit garde son univers (décor, établis, tenues) et prend le style de Geek : robots à visage-écran, pièce sombre et saturée, arêtes et enseignes en néon.
// rampe : la gamme de l'univers, du plus sombre au plus clair ; toutes ses matières passent dedans (`TON`, dans dessin.js). neon : ses deux tubes. sol, murs : ses fonds, laissés tels quels.
// clair : jusqu'où montent les matières claires. fidele : ce qu'une couleur vive garde d'elle-même. coin : le nom au sol. enseigne : le tube au mur, à la place du </> de Geek.
const DA = {
  office: { rampe: ['#0a0c14', '#1a1f30', '#2f3750', '#566182', '#a3aec8', '#dbe2f0', '#ffffff'], sol: '#232a40', murs: ['#262e4a', '#2a3250'], neon: ['#dfe9ff', '#4f9dff'], clair: .66, fidele: .85, coin: 'ESPACE DÉTENTE', coiffes: ['antenne', 'antennes', 'casque', 'lisse'],
    enseigne: k => { neon('M8 0 V64 H128', k[0], 6); neon('M24 48 L52 28 L74 40 L116 4 M96 2 H118 V24', k[1], 7); } },
  taverne: { rampe: ['#140608', '#33101a', '#5a1f22', '#8a3b2a', '#c9713a', '#ffc27a', '#fff0d8'], sol: '#3d1620', murs: ['#43182c', '#4d1b2e'], neon: ['#ff8a3a', '#ff4f6d'], clair: .82, fidele: .85, coin: 'COIN DU FEU', coiffes: ['feutre', 'antenne', 'chaperon', 'chat', 'pailleRonde', 'foulard', 'ours'],
    enseigne: k => { neon('M22 16 V62 Q22 70 30 70 H74 Q82 70 82 62 V16 M82 26 H96 Q106 26 106 36 V46 Q106 56 96 56 H82', k[0], 7); neon('M18 14 q-2 -16 14 -14 q8 -14 22 -4 q16 -8 22 4 q14 2 8 14 Z', '#ffe0b0', 5.5); neon('M40 30 V56 M62 30 V56', k[0], 5); } },
  station: { rampe: ['#040718', '#0b1640', '#143072', '#2352a8', '#5b95e6', '#b4d8ff', '#f2f9ff'], sol: '#0e1f52', murs: ['#10286a', '#122a72'], neon: ['#3fd0ff', '#8d7bff'], clair: .72, fidele: .85, coin: 'ZONE ZÉRO G', coiffes: ['bulle', 'antenne', 'bulle', 'antennes', 'casque'],
    enseigne: k => { neon(rond(68, 32, 27), k[0], 7); neon('M42 42 C8 60 14 70 48 58 C84 46 128 18 118 6 C112 0 98 6 92 12', k[1], 6); neon('M16 2 v14 M9 9 h14', '#ffffff', 4); } },
  jardin: { rampe: ['#06120f', '#0d2b24', '#17483a', '#6e5a50', '#b89080', '#f2d2ba', '#fff8ee'], sol: '#123a33', murs: ['#10363c', '#133c42'], neon: ['#ff7fb4', '#ff5a48'], clair: .76, fidele: .85, coin: 'JARDIN ZEN', coiffes: ['kasa', 'bandeau', 'epingles', 'chat', 'bandeau', 'kasa', 'lapin'],
    enseigne: k => { neon('M4 6 Q66 20 128 6', k[1], 9); neon('M18 28 H114', k[1], 6); neon('M34 14 L30 74 M98 14 L102 74 M66 14 V28', k[1], 7); } },
  ile: { rampe: ['#0b0a2a', '#1b1a56', '#3d2a7e', '#7c3a92', '#d95f92', '#ffb48a', '#fff2d8'], sol: '#3a2a72', murs: ['#1d2f7a', '#1d2f7a'], neon: ['#2ff0d8', '#ff5fa2'], clair: .72, fidele: .8, nomDevant: true, coin: 'COIN PLAGE', coiffes: ['paille', 'fleur', 'lunettes', 'palmier', 'lapin', 'paille', 'lunettes'],
    enseigne: k => { neon('M66 74 C62 50 66 36 76 22', '#ffb45e', 7); neon('M76 22 C60 6 40 8 30 24 M76 22 C56 18 44 30 42 46 M76 22 C92 4 112 8 120 24 M76 22 C96 20 106 32 106 46 M76 22 C74 6 84 -4 96 -4', k[0], 6); neon('M34 76 q14 -9 28 0 t28 0 t28 0', k[1], 5); } },
  usine: { rampe: ['#090a14', '#1a1c30', '#30344e', '#535a78', '#a0889a', '#ffb072', '#fff0dc'], sol: '#25283f', murs: ['#4a2036', '#54243a'], neon: ['#ff7a2e', '#ff3d5a'], clair: .78, fidele: .9, coin: 'SALLE DE PAUSE', coiffes: ['chantier', 'soudeur', 'beret', 'lunettesCuivre', 'chantier', 'antenne', 'ours'],
    enseigne: k => { let d = ''; for (let i = 0; i < 40; i++) { const a = i / 40 * 6.2832, r = i % 4 < 2 ? 38 : 28; d += `${i ? 'L' : 'M'}${66 + Math.cos(a) * r} ${34 + Math.sin(a) * r} `; } neon(d + 'Z', k[0], 6.5); neon(rond(66, 34, 11), k[1], 6); } },
  labo: { rampe: ['#04121c', '#0a2b3f', '#125066', '#2a7f92', '#8fcfd6', '#d4f5f0', '#f6fffc'], sol: '#0b3344', murs: ['#0c3d50', '#0d4256'], neon: ['#5dffb0', '#b48cff'], clair: .76, fidele: .9, coin: 'PAUSE CAFÉ', coiffes: ['lunettesLabo', 'antennes', 'charlotte', 'fou', 'lunettesLabo', 'antenne', 'loupeFront'],
    enseigne: k => { neon('M54 -2 H82 M58 0 V24 L34 64 Q30 74 42 74 H94 Q106 74 102 64 L78 24 V0', k[0], 7); neon('M46 54 q12 -8 22 0 t22 0', k[1], 5.5); for (const [x, y, r] of [[60, 40, 4], [74, 34, 3], [100, 8, 6], [112, -8, 4]]) neon(rond(x, y, r), k[1], 4); } },
  planque: { rampe: ['#0f0716', '#281032', '#461c50', '#6d2f66', '#b05f84', '#f0b6a8', '#fff0e2'], sol: '#2e1440', murs: ['#40174c', '#481a52'], neon: ['#4dff7c', '#e255ff'], clair: .76, fidele: .9, coin: 'LE SALON', coiffes: ['bonnetP', 'chat', 'bob', 'casquetteP', 'antenne', 'bonnetP', 'bob'],
    enseigne: k => { neon(rr(-4, 4, 146, 62, 12), k[1], 6); g.save(); g.translate(69, 37); neonTexte('OPEN', 0, 0, 44, k[0]); g.restore(); } },
};

// Une couleur passe dans la gamme de l'univers : sa clarté choisit la place, sa vivacité dit ce qu'elle garde.
function gamme(rampe, clair, fidele) {
  const R = rampe.map(rvb), deja = new Map(); return k => {
    if (typeof k !== 'string' || !/^#[0-9a-f]{6}$/i.test(k)) return k === '#fff' ? k : k; let v = deja.get(k); if (v) return v;
    const c = rvb(k), L = (c[0] * .3 + c[1] * .59 + c[2] * .11) / 255, vif = (Math.max(...c) - Math.min(...c)) / 255, t = Math.min(1, L ** 1.35 * clair + .05), p = t * (R.length - 1), i = Math.min(R.length - 2, Math.floor(p)), base = R[i].map((a, j) => a + (R[i + 1][j] - a) * (p - i));
    const vert = c[1] >= c[0] && c[1] > c[2] + 8 ? .45 : 0, m = Math.min(1, Math.max(0, vif * 2.3 - .25) + vert * Math.min(1, vif * 5)) * fidele, moy = (c[0] + c[1] + c[2]) / 3, bas = Math.min(1, (t + .16) / Math.max(L, .05)), sien = c.map(a => Math.max(0, Math.min(255, (moy + (a - moy) * 1.25) * bas)));
    v = '#' + base.map((a, j) => Math.round(a + (sien[j] - a) * m).toString(16).padStart(2, '0')).join(''); deja.set(k, v); return v;
  };
}
const arete = (pts, i = 0, force = .8) => { const da = HABIT.da; if (da) neon(trace(pts), da.neon[i], 4, force); }; // le bord lumineux d'un meuble

// Le tapis d'une équipe : arrondi, sombre, bordé de sa couleur.
const zoneNeon = (x0, x1, y0, y1, bord) => sansTon(() => { const s = HABIT.da.sol; face([[x0, y0, 0], [x1, y0, 0], [x1, y1, 0], [x0, y1, 0]], melange(bord, s, .72), 34); ligne(chemin([P(x0 + .12, y0 + .12), P(x1 - .12, y0 + .12), P(x1 - .12, y1 - .12), P(x0 + .12, y1 - .12)], 28), 5, melange(bord, s, .32)); });

// La pièce de `piece` (habits.js), à la façon de Geek : fonds sombres, tapis arrondis, tubes au plafond et au pied des murs, noms en néon.
function neonise(o) {
  const da = HABIT.da, [n0, n1] = da.neon, nuit = da.rampe[0], [mg, md] = da.murs, brut = f => (...a) => sansTon(() => f(...a));
  const zone = brut((x0, x1, y0, y1, c, bord) => { face([[x0, y0, 0], [x1, y0, 0], [x1, y1, 0], [x0, y1, 0]], c, 34); g.save(); g.globalAlpha = .75; ligne(chemin([P(x0 + .12, y0 + .12), P(x1 - .12, y0 + .12), P(x1 - .12, y1 - .12), P(x0 + .12, y1 - .12)], 28), 5, bord); g.restore(); });
  const texte = (t, h, k) => neonTexte(t, 0, 0, h, k), fond = melange(da.sol, n1, .14);
  return { ...o, melange: da.sol, force: [.7, .3], tapis: zone, nom: da.nomDevant ? () => {} : texte, tailleNom: 74, lampe: melange(n0, '#c9743a', .35), force_lampe: .2, sansSoleil: true,
    socle: o.socle, coin: { ...o.coin, sol: zone, c: fond, bord: melange(n1, fond, .3), nom: da.coin, k: n1, ecrire: (t, h, k) => { g.save(); g.globalAlpha = .85; neonTexte(t, 0, 0, Math.min(74, h * 1.25, 640 / t.length), k); g.restore(); } },
    ausol({ CH, PT, sol, ilots }) {
      if (!CH && !PT) plan('SOL', AFK.x + 3.5, AFK.y + 2.1, 0, () => sansTon(() => { g.scale(.95, .95); plein(rond(0, 0, 250), melange(da.sol, n1, .26)); ligne(rond(0, 0, 230), 6, melange(n1, da.sol, .25)); ligne(rond(0, 0, 208), 2.5, melange(n1, da.sol, .55)); }));
      for (const [i, mi] of ilots) { const m = (i.a + i.b) / 2; mi ? flaque('SOL', 1.8, m, 0, 420, teinte(i.nom), .2, sol) : flaque('SOL', m, 1.8, 0, 420, teinte(i.nom), .2, sol); }
      flaque('SOL', 1, 2, 0, 320, n0, .3, sol); if (!CH) { flaque('SOL', AFK.x + 1.4, AFK.y + .9, 0, 320, n1, .34, sol); flaque('SOL', AFK.x + .5, AFK.y + 3.4, 0, 380, '#c9743a', .34, sol); }
    },
    angle() { o.angle?.(); const A = chemin([P(0, 0, 0), P(0, NY, 0), P(0, NY, HM), P(0, 0, HM)], 0), B = chemin([P(0, 0, 0), P(NX, 0, 0), P(NX, 0, HM), P(0, 0, HM)], 0); for (const l of [forme_.droit, forme_.gauche]) for (const i of l.ilots) { const m = (i.a + i.b) / 2; l === forme_.gauche ? flaque('Y', 0, m, 2.5, 420, teinte(i.nom), .34, A) : flaque('X', m, 0, 2.5, 420, teinte(i.nom), .34, B); } flaque('Y', 0, 2, 1.8, 340, n0, .3, A); },
    fin(q) { o.fin?.({ ...q, ilots: [] }); tubes(q); } };
}
function tubes({ CH, PT, ilots }) {
  const da = HABIT.da, [n0, n1] = da.neon, z = HM - .2;
  neon(trace([[0, NY - .15, .2], [0, COULOIR + .75, .2]]), n0, 5, .8); neon(trace([[0, COULOIR - .75, .2], [0, 0, .2], [NX - .15, 0, .2]]), n0, 5, .8);
  neon(trace([[0, CH || PT ? NY - .25 : COULOIR - .2, z], [0, .1, z]]), n0, 7); neon(trace([[.1, 0, z], [1.7, 0, z]]), n0, 7);
  for (const [i, mi] of ilots) { const a = i.a - 1.05, b = i.b + 1.1; neon(trace(mi ? [[0, a, z], [0, b, z]] : [[a, 0, z], [b, 0, z]]), teinte(i.nom), 7); }
  if (da.nomDevant) for (const [i, mi] of ilots) { const nom = i.nom.toUpperCase(); surMur(mi ? 'YR' : 'X', (i.a + i.b) / 2, 2.5, () => neonTexte(nom, 0, 0, Math.min(74, (i.cols * PAS * U - 44) / nom.length / .7), teinte(i.nom))); }
  // dans une petite pièce, la pièce maîtresse de l'univers (`clou`) prend déjà ce mur
  if (CH || PT && HABIT !== HABITS.office) return; const [y, e] = PT ? [COULOIR > 5 ? 2.25 : 1.75, .72] : COULOIR > 5 ? [4.25, 1] : [2.25, .72]; plan('YR', 0, y, 2.36, () => { g.scale(e, e); da.enseigne(da.neon); });
}

// Une bulle de scaphandre par-dessus le robot : le visage-écran reste visible derrière le verre.
CHAPEAUX.bulle = { haut: 104, derriere() { plein(rond(3, -8, 96, 94), '#7fc4ff', .16); }, devant(l) { ligne(rond(3, -8, 95, 93), 4.5, '#cfeaff'); ligne('M-74 -36 C-66 -66 -44 -84 -18 -91', 8, '#ffffff'); neon('M-60 66 Q4 92 66 66', l.accent, 7, .5); } };

for (const [nom, da] of Object.entries(DA)) {
  const H = HABITS[nom], [n0, n1] = da.neon, R = da.rampe, tenue = H.tenue, decor = H.decor, fixes = new Set([da.sol, ...da.murs]), g1 = gamme(R, da.clair, da.fidele), g2 = gamme(R, da.clair * .56, da.fidele * .7);
  da.ton = k => fixes.has(k) ? k : g1(k); da.tonDecor = k => fixes.has(k) ? k : g2(k);
  Object.assign(H, { da, page: undefined, claire: false, sobre: false, tete: undefined, teteDos: undefined, verre: undefined, coiffes: da.coiffes, ombre: [melange(R[0], '#000000', .2), 1], nuit: ['#cfdcff', 0], jour: ['#cfdcff', .1], ciel: [[R[1], melange(R[2], '#ff9a6a', .18), melange(R[3], '#6f8fd0', .3)], [melange(R[0], '#000000', .45), R[1], R[2]]], fumee: R[4], vapeur: 'rgba(255,255,255,.62)',
    horloge: { z: 3.03, genre: 'neon', r: H.horloge.r, boitier: [R[3], R[4], R[1]], ecran: melange(R[0], '#000000', .2), chiffre: n0, date: melange(n1, '#ffffff', .4) },
    tenue(k, n, c) { const t = tenue(k, n, c), a = melange(k, '#ffffff', .3); for (const q of ['peau', 'teint', 'haut', 'barbe']) delete t[q]; return { ...t, vif: k, tifs: [a, melange(k, R[1], .35)] }; },
    decor() { const avant = TON; TON = da.tonDecor; try { decor(); } finally { TON = avant; } } });
}
// Office a sa propre charpente : ses bureaux et ses écrans redeviennent ceux de Geek, dans sa gamme.
Object.assign(HABITS.office, { table: undefined, moniteur: undefined, siege: undefined });
