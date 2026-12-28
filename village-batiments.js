'use strict';
// Les façades regardent vers +y. Les deux bâtiments se posent sur le chemin, au milieu de leur seuil.
function chateauVillage(niveau = 0) { architectureVillage.chateau(niveau); }
function aubergeVillage(niveau = 0) { architectureVillage.auberge(niveau); }
function monumentVillage(stade = 0) { if (stade > 0) architectureVillage.fontaine(stade); }

const architectureVillage = (() => {
  const trait = (pts, w, k) => ligne(trace(pts), w, k);
  const relief = (x, y, z, k, taille) => {
    const [u, v] = P(x, y, z);
    plein(rond(u, v, taille), k);
    plein(rond(u - taille * .29, v - taille * .35, taille * .45), '#fff4bd', .9);
  };
  function couleurs() {
    // Une même lumière rase la pierre et les poutres. Les joues côté droit restent bleues le soir.
    const bloc = (dessus, face, cote) => [selon(...dessus), selon(...face), selon(...cote)];
    return {
      pierre: bloc(['#96abd7', '#ffe4ad', '#fff1cb'], ['#647dad', '#e7b888', '#e3ceb0'], ['#364678', '#956675', '#a28f89']),
      taille: bloc(['#bdd4fc', '#fff0bd', '#fffbdd'], ['#8ca4cf', '#ffcf96', '#f9e5bf'], ['#536292', '#ab7881', '#bca897']),
      soubassement: bloc(['#6479a4', '#c1876a', '#b69e89'], ['#3e5284', '#aa715a', '#a98b74'], ['#273457', '#704555', '#776567']),
      bois: bloc(['#9b6680', '#e79151', '#c37845'], ['#623c52', '#974530', '#82442d'], ['#361e39', '#5a2930', '#4f2930']),
      crepi: bloc(['#997c94', '#ffd29e', '#ffefc7'], ['#a2787b', '#ffcd85', '#ffe2a5'], ['#685067', '#bc7966', '#d09068']),
      or: bloc(['#ffea94', '#fffabb', '#fff8aa'], ['#e79b49', '#ffb536', '#f5ae39'], ['#a95435', '#c15d2a', '#b46024']),
      tuile: bloc(['#bc534b', '#ff9954', '#ff985d'], ['#942e44', '#e5552e', '#dc502c'], ['#551d3c', '#9d3031', '#a43031']),
      ardoise: ['#14204e', '#263e83', '#3f61a5', '#407fbc'].map((k, i) => selon(k, ['#252352', '#314578', '#476c9e', '#68a4bd'][i], ['#172457', '#244985', '#2679aa', '#52abca'][i])),
      vitre: selon('#ffc15b', '#ffbc4c', '#ffc461'), eclat: selon('#fff4ab', '#fff29f', '#fff1b3')
    };
  }
  // Les pierres ont des assises décalées, une arête claire et un joint sous la face.
  function mur(x0, x1, y0, y1, z0, z1, mat, pas = .155) {
    boite(x0, x1, y0, y1, z0, z1, ...mat, .5);
    const n = Math.round((z1 - z0) / pas), h = (z1 - z0) * U / n;
    for (const [type, l, k] of [['X', x1 - x0, mat[1]], ['Y', y1 - y0, mat[2]]]) {
      plan(type, type === 'X' ? x0 : x1, type === 'X' ? y1 : y0, z1, () => {
        const nuances = [-.12, -.04, 0, .08, .14].map(v => melange(k, v < 0 ? '#190f32' : '#fff1cf', Math.abs(v)));
        const largeur = l * U, w = largeur / Math.ceil(l / (pas * 2.25));
        for (let j = 0; j < n; j++) for (let i = 0, a = j % 2 ? -w / 2 : 0; a < largeur - 1; i++, a += w) {
          const u = Math.max(0, a), v = j * h, b = Math.min(largeur, a + w) - u;
          plein(rr(u, v, b, h, 1.6), '#140d37', .22);
          plein(rr(u + .7, v, b - 1, h - 1.7, 1.8), nuances[hash(type + i + '/' + j) % 5]);
          plein(rr(u + 1, v, b - 2, 1.25, .6), '#fff4dc', .27);
        }
      });
    }
  }
  function cintre(r, h) {
    const p = new Path2D(); p.moveTo(-r, 0); p.arc(0, r - h, r, Math.PI, 2 * Math.PI); p.lineTo(r, 0); p.closePath(); return p;
  }
  function fenetre(c, type, x, y, z, w, h, croisee = false) {
    const r = U * w / 2, haut = U * h;
    plan(type, x, y, z, () => {
      plein(cintre(r, haut), '#211c3e');
      g.translate(r * .09, -2);
      const verre = cintre(r * .71, haut - 6);
      plein(verre, '#df5730');
      g.save(); g.clip(verre);
      plein(rr(-r, -haut + 9, 2 * r, haut, 0), c.vitre);
      plein(rr(-r, -haut * .51, 2 * r, haut, 0), c.eclat);
      if (croisee) ligne('M0 0 V-80 M-50 -19 H50', 3.2, '#683335');
      g.restore();
      plein(rr(-r * 1.33, 2, 2.6 * r, 4, .9), c.taille[0]);
    });
    flaque(type, x, y, z + h / 2, U * h, '#ff8736', .13 + .42 * (1 - LUM.jour));
  }
  function torche(x, y, z) {
    flaque('X', x, y, z, 63, '#ff7a16', .26 + .7 * (1 - LUM.jour));
    const [u, v] = P(x, y, z);
    g.save(); g.translate(u, v);
    plein('M-3 20 L2 22 L6 3 L-7 3Z', '#33233b');
    plein('M-8 0 L-5 7 L5 7 L9 0Z', '#f39834');
    plein('M-6 2 Q-13 -6 -3 -13 L-5 -7 Q3 -12 -1 -26 Q19 -5 5 2Z', '#ff6626');
    plein('M-4 1 Q-8 -3 1 -16 Q2 -9 5 -7 Q8 2 -4 1Z', '#ffed79');
    plein(rond(0, -2, 3.3, 5), '#fff9cb');
    g.restore();
  }
  function porte(c, y, e, ouverte) {
    plan('X', 0, y, 0, () => {
      g.scale(e, e);
      plein(cintre(74, 160), c.soubassement[2]);
      for (let i = 0; i < 9; i++) {
        const a = i * Math.PI / 9, b = a + .317, r = i === 4 ? 80 : 72;
        const p = new Path2D(); p.arc(0, -86, r, a + Math.PI, b + Math.PI); p.arc(0, -86, 56, b + Math.PI, a + Math.PI, true); p.closePath();
        plein(p, i === 4 ? c.or[1] : c.taille[i % 3 ? 1 : 0]);
      }
      for (const d of [-1, 1]) for (let n = 0; n < 4; n++) plein(rr(d * 64 - 8, -85 + n * 21, 16, 19.5, 1), c.taille[(n + 1) % 2]);
      plein(cintre(56, 142), '#30213a');
      const baie = cintre(49, 132);
      plein(baie, '#140f28');
      g.save(); g.clip(baie);
      if (ouverte) {
        plein('M-50 0 L-15 -28 L50 -28 L50 0Z', '#6a3b3e');
        plein('M-50 0 L-29 -22 L30 -22 L50 0Z', '#b06945');
        for (let i = -4; i < 5; i++) plein('M' + (i * 11 - 3) + ' -140 v52 l3 10 l3 -10 v-52Z', '#4d4260');
        ligne('M-55 -95 H55', 7, '#847581');
      }
      for (const d of [-1, 1]) {
        g.save(); g.scale(d, 1); const l = ouverte ? 28 : 1;
        plein(rr(l, -140, 50 - l, 140, 0), c.bois[1]);
        for (let i = l + 2; i < 48; i += 9) plein(rr(i, -133, 6, 133, 1), c.bois[0], .6);
        for (const v of [-79, -21]) {
          plein(rr(l + 4, v, 48 - l, 9, 4), '#282338');
          for (let i = l + 9; i < 49; i += 12) plein(rond(i, v + 4, 2.1), c.or[0]);
        }
        ligne(rond(l + 8, -50, 5, 6), 3.7, c.or[1]);
        g.restore();
      }
      g.restore();
    });
  }
  function fanion(c, x, y, z, e) {
    const [u, v] = P(x, y, z);
    g.save(); g.translate(u, v); g.scale(e, e);
    ligne('M0 2 V-48', 4.5, c.or[2]); ligne('M-1 1 V-48', 2, c.or[0]);
    plein('M0 -43 C25 -57 39 -33 75 -45 L57 -28 L78 -21 C43 -9 26 -31 0 -15Z', '#cc183a');
    plein('M0 -43 C25 -57 39 -33 75 -45 Q44 -26 26 -39 L24 -21 Q12 -21 0 -15Z', '#fb4240');
    plein('M0 -43 Q15 -51 28 -45 Q15 -47 0 -39Z M14 -41 L21 -34 L14 -25 L7 -32Z', c.or[0]);
    plein(rond(0, -49, 4), c.or[0]); g.restore();
  }
  // Les huit pans forment une tour taillée, avec un décrochement à chaque rang d'ardoises.
  const pans = Array.from({ length: 8 }, (_, i) => {
    const a = i * Math.PI / 4, point = d => [Math.sin(d), Math.cos(d)];
    return { i, a: point(a - Math.PI / 8), b: point(a + Math.PI / 8), profondeur: Math.sin(a) + Math.cos(a) };
  }).sort((a, b) => a.profondeur - b.profondeur);
  function tour(c, x, y, r, pied, h, toit, drapeau = 0) {
    const pt = (v, k, z) => [x + r * k * v[0], y + r * k * v[1], z];
    function etage(z, haut, a, b, teintes, complet = false) {
      for (const p of pans) {
        if (!complet && p.profondeur < .01) continue;
        face([pt(p.a, a, z), pt(p.b, a, z), pt(p.b, b, haut), pt(p.a, b, haut)], teintes[p.i], 0);
      }
    }
    const tons = mat => [mat[1], melange(mat[1], mat[2], .56), mat[2]];
    const dessous = tons(c.soubassement), taille = tons(c.taille), pierres = tons(c.pierre);
    etage(pied, h, .86, .86, pierres);
    const n = Math.round((h - pied) / .16);
    for (const p of pans) if (p.profondeur > .01) {
      for (let i = 1; i < n; i++) {
        const z = pied + (h - pied) * i / n, a = pt(p.a, .86, z), b = pt(p.b, .86, z), k = i % 2 ? .27 : .76;
        const m = [a[0] * k + b[0] * (1 - k), a[1] * k + b[1] * (1 - k), z];
        trait([a, b], 1.25, '#120e3c2d'); trait([m, [m[0], m[1], z - .15]], 1.2, '#120e3c35');
        if ((i + p.i) % 3 === 1) face([m, b, [b[0], b[1], z - .15], [m[0], m[1], z - .15]], '#fff6db20', .5);
      }
    }
    etage(pied, pied + .15, .95, .95, dessous);
    etage(pied + .15, pied + .21, .95, .86, taille);
    if (h - pied > 1.3) {
      etage(h - .87, h - .8, .91, .91, taille);
      for (const [type, dx, dy] of [['X', 0, .796], ['YR', .796, 0]]) fenetre(c, type, x + dx * r, y + dy * r, h - 1.38, .105, .31);
    }
    for (const [type, dx, dy] of [['X', 0, .796], ['YR', .796, 0]]) fenetre(c, type, x + dx * r, y + dy * r, h - .69, r * .39, .36);
    etage(h - .27, h - .19, .86, .97, dessous);
    etage(h - .19, h - .1, .97, .97, taille);
    etage(h - .1, h, .97, 1.07, dessous);
    const bleu = c.ardoise, tonsBleus = [bleu[2], bleu[1], bleu[0], bleu[0], bleu[0], bleu[1], bleu[2], bleu[3]];
    const ombres = tonsBleus.map(k => melange(k, '#101333', .42));
    etage(h, h + toit, 1.07, .018, tonsBleus, true);
    for (let i = 0; i < 5; i++) {
      const t = i / 5, a = 1.07 - t * 1.052, b = a - .21, bas = h + toit * t;
      etage(bas, bas + .033, a, a, ombres, true);
      etage(bas + .033, bas + toit / 5, a, Math.max(.02, b - .055), tonsBleus, true);
    }
    for (const p of pans) if (p.i === 0 || p.i === 2 || p.i === 7) trait([pt(p.a, 1.07, h), [x, y, h + toit]], c.royal ? 3.8 : 1.6, c.royal ? c.or[1] : '#96e4ff70');
    if (c.royal) {
      etage(h - .1, h, 1.04, 1.08, tons(c.or));
      etage(h + toit * .78, h + toit, .27, .025, tons(c.or));
      // Une bannière sur le pan central, sans cacher les deux meurtrières.
      const [u, v] = P(x + .56 * r, y + .56 * r, h - .18);
      g.save(); g.translate(u, v); g.scale(r * 2, r * 2);
      plein('M-16 0 H16 V65 L0 82 L-16 65Z', '#a6103a');
      plein('M-16 0 H0 V82 L-16 65Z', '#f32c42');
      plein('M-16 52 L0 68 L16 52 V60 L0 76 L-16 60Z M0 12 L5 23 L13 27 L5 31 L0 43 L-5 31 L-13 27 L-5 23Z', c.or[0]);
      g.restore();
    }
    relief(x, y, h + toit, c.or[1], 6.5);
    if (drapeau) fanion(c, x, y, h + toit, drapeau);
  }
  function logis(c, niveau) {
    const bleu = c.ardoise;
    if (niveau === 0) {
      // Sur la première terrasse, la sentinelle veille entre les merlons.
      mur(-1.26, 1.14, -2.31, -.65, 0, 1.89, c.pierre);
      boite(-1.31, 1.19, -2.37, -.61, 1.88, 2, ...c.taille, 1);
      boite(-1.18, 1.06, -2.24, -.74, 2, 2.035, ...c.soubassement, 1);
      for (let i = 0; i < 6; i++) {
        const x = -1.31 + i * .45;
        for (const y of [-2.37, -.86]) boite(x, x + .25, y, y + .25, 2, 2.26, ...c.pierre, 1.5);
      }
      for (const x of [-1.31, .94]) for (const y of [-1.86, -1.37]) boite(x, x + .25, y, y + .25, 2, 2.26, ...c.pierre, 1.5);
      trait([[0, -1.5, 2], [0, -1.5, 2.63]], 5, c.bois[1]);
      fanion(c, 0, -1.5, 2.62, 1.09);
      return;
    }
    // Au deuxième stade, un logis en ardoise et deux tours prolongent la courtine.
    tour(c, -1.45, -1.96, .5, 0, 1.99, 1.03, .76);
    mur(-.88, .97, -2.37, -.8, 0, 2.58, c.pierre);
    for (const x of [-.57, -.17, .23, .63]) fenetre(c, 'X', x, -.8, 1.93, .235, .46, true);
    for (const y of [-2.08, -1.68, -1.28]) fenetre(c, 'YR', .97, y, 1.93, .21, .46, true);
    boite(-.93, 1.02, -2.41, -.76, 2.42, 2.52, ...c.taille, 1);
    boite(-1, 1.1, -2.49, -.69, 2.52, 2.62, ...c.soubassement, 1);
    const hautG = [-.52, -1.59, 3.46], hautD = [.61, -1.59, 3.46], bordG = [-1, -.69, 2.62], bordD = [1.1, -.69, 2.62], dos = [1.1, -2.49, 2.62];
    face([hautG, hautD, dos, [-1, -2.49, 2.62]], bleu[1], 0);
    face([bordG, bordD, hautD, hautG], bleu[2], 0);
    face([bordD, dos, hautD], bleu[0], 0);
    const entre = (u, v, t) => u.map((a, i) => a + (v[i] - a) * t);
    for (let i = 1; i < 7; i++) {
      const t = i / 7, a = entre(bordG, hautG, t), b = entre(bordD, hautD, t);
      trait([a, b], 4, '#09174155'); trait([a, b], 1.7, '#c9fbff70');
      trait([entre(dos, hautD, t), b], 2.8, bleu[1]);
    }
    for (const [a, b] of [[bordG, hautG], [bordD, hautD], [dos, hautD], [hautG, hautD]]) trait([a, b], 5.2, c.or[1]);
    for (const p of [hautG, hautD]) relief(...p, c.or[1], 6);
    if (c.royal) {
      // Un pavillon ajouré sur le faîte, coiffé d'or. Ses fenêtres brillent de nuit.
      const x = .02, y = -1.585;
      boite(x - .38, x + .38, y - .36, y + .36, 3.15, 3.48, ...c.taille, 1);
      boite(x - .415, x + .415, y - .4, y + .4, 3.4, 3.49, ...c.or, 1);
      boite(x - .34, x + .34, y - .33, y + .33, 3.49, 3.94, ...c.soubassement, 1);
      for (const d of [-.145, .145]) {
        fenetre(c, 'X', x + d, y + .33, 3.53, .225, .38);
        fenetre(c, 'YR', x + .34, y + d, 3.53, .225, .38);
      }
      boite(x - .4, x + .4, y - .4, y + .4, 3.94, 4.01, ...c.or, 1);
      const sommet = [x, y, 4.37];
      face([[x - .4, y + .4, 4.01], [x + .4, y + .4, 4.01], sommet], c.or[1], 0);
      face([[x + .4, y + .4, 4.01], [x + .4, y - .4, 4.01], sommet], c.or[2], 0);
      trait([[x - .4, y + .4, 4.01], sommet], 4.5, c.or[0]);
      relief(...sommet, c.or[1], 8);
      fanion(c, ...sommet, .99);
    } else fanion(c, .07, -1.59, 3.46, 1.36);
  }
  function chateau(niveau) {
    const c = couleurs();
    c.royal = niveau >= 2;
    if (c.royal) {
      c.pierre = c.taille;
      c.ardoise = ['#16215e', '#125393', '#099ba8', '#61d8cd'];
    }
    logis(c, niveau);
    // Courtine de droite et échauguette en surplomb.
    mur(.96, 1.88, -2.19, -.44, 0, 1.14, c.pierre);
    boite(.95, 1.94, -2.21, -.44, 0, .17, ...c.soubassement, 1);
    boite(.98, 1.94, -2.21, -.44, 1.09, 1.19, ...c.taille, 1);
    for (const y of [-2.13, -1.75, -1.37, -.99]) boite(1.69, 1.94, y, y + .24, 1.19, 1.42, ...c.taille, 1.8);
    fenetre(c, 'YR', 1.88, -1.42, .5, .15, .37);
    if (niveau >= 1) tour(c, 1.73, -2.06, .48, 0, 1.84, .93, .8);
    if (c.royal) tour(c, 1.02, -1.04, .335, 1, 2.25, .79);
    // Entrée, porteurs de la herse, bannières et écu de la couronne.
    mur(-1.51, 1.51, -.86, -.09, 0, 1.57, c.pierre, .17);
    boite(-1.53, 1.53, -.87, -.05, 0, .17, ...c.soubassement, 1);
    boite(-1.53, 1.53, -.87, -.03, 1.46, 1.57, ...c.taille, 1);
    for (let i = -3; i <= 3; i++) {
      const x = i * .38;
      boite(x - .12, x + .12, -.3, -.035, 1.57, 1.78, ...c.pierre, 1.5);
      boite(x - .135, x + .135, -.31, -.02, 1.76, 1.81, ...(c.royal ? c.or : c.taille), 1);
    }
    porte(c, 0, .93, true);
    for (const d of [-1, 1]) {
      plan('X', .98 * d, -.055, 1.47, () => {
        plein('M-16 0 H17 V72 L2 88 L-16 72Z', '#7b1e33');
        plein('M-16 0 H9 V70 L-1 83 L-16 70Z', '#e6313b');
        plein('M-16 60 L0 74 L17 60 V67 L0 81 L-16 67Z M0 12 L11 29 L0 47 L-11 29Z', c.or[0]);
        plein('M0 23 L4 29 L0 35 L-4 29Z', '#aa2235');
      });
      torche(.705 * d, -.045, .78);
    }
    plan('X', 0, 0, 1.59, () => {
      plein('M-28 0 H28 V20 Q27 38 0 49 Q-27 38 -28 20Z', c.or[1]);
      plein('M-24 3 H24 V20 Q23 34 0 44 Q-22 34 -24 20Z', '#951d3b');
      plein('M-24 3 H0 V44 Q-22 34 -24 20Z', '#e73939');
      plein('M-18 10 L-8 17 L0 6 L8 17 L18 10 L13 27 H-13Z M-13 29 H13 V32 H-13Z', c.or[0]);
    });
    const hausse = niveau === 0 ? -.32 : c.royal ? .24 : 0;
    tour(c, -1.62, -.62, .575, 0, 2.11 + hausse, 1.15, niveau ? .86 : 0);
    tour(c, 1.62, -.62, .575, 0, 1.98 + hausse, 1.12, niveau ? .83 : 0);
    if (c.royal) {
      for (const x of [-1.62, 1.62]) torche(x, -.115, .65);
      flaque('SOL', 0, 0, .02, 109, '#ffb536', .27 + .42 * (1 - LUM.jour));
    }
  }

  function enseigne(c) {
    // Une chope de bière en bois doré, suspendue à la potence.
    boite(-1.12, -1.04, -.32, 0, .86, .94, ...c.bois, 1);
    plan('X', -1.08, 0, .88, () => {
      for (const x of [-21, 21]) ligne('M' + x + ' 0 v18', 4, '#372535');
      plein(rr(-40, 13, 80, 68, 13), c.bois[2]);
      plein(rr(-40, 10, 78, 66, 12), c.or[1]);
      plein(rr(-36, 14, 70, 58, 9), '#7b1e2c');
      plein(rr(-33, 16, 64, 51, 8), '#b8242a');
      g.translate(-5, 45); g.rotate(-.16);
      ligne('M10 -8 H20 Q28 -8 25 4 Q23 11 11 9', 6, '#fff0b5');
      plein(rr(-15, -13, 30, 32, 5), '#ffc132');
      for (let i = -9; i < 12; i += 9) ligne('M' + i + ' -6 v19', 4.6, '#db721a');
      plein(rr(-17, 15, 34, 5, 2), '#ffefc0');
      for (const [x, y, r] of [[-12, -14, 8], [-3, -18, 8], [5, -15, 7], [12, -13, 6], [-8, -9, 6]]) plein(rond(x, y, r), '#fff4cf');
    });
  }
  // Rangées de tuiles chevauchantes entre deux rives parallèles.
  function tuiles(c, x0, x1, y0, y1, z0, z1, n) {
    const w = (x1 - x0) / Math.ceil((x1 - x0) / .205), dy = (y1 - y0) / n, dz = (z1 - z0) / n;
    const nuances = [-.12, -.055, 0, .08, .11, .23].map(v => melange(c.tuile[1], v < 0 ? '#491529' : '#ffcc75', Math.abs(v)));
    face([[x0, y0, z0], [x1, y0, z0], [x1, y1, z1], [x0, y1, z1]], c.tuile[2], 0);
    for (let j = 0; j < n; j++) {
      const y = y0 + j * dy, z = z0 + j * dz;
      for (let i = 0, a = x0 - (j % 2) * w / 2; a < x1 - .001; a += w, i++) {
        const l = Math.max(a, x0), r = Math.min(a + w, x1);
        face([[l, y, z + .018], [r, y, z + .018], [r, y + dy, z + dz + .028], [l, y + dy, z + dz + .028]], nuances[hash(i + 'tuile' + j) % 6], 1.5);
        trait([[l + .01, y, z + .032], [r - .01, y, z + .032]], 1.7, '#ffd59168');
      }
    }
  }
  function jardiniere(c, x, y, z) {
    boite(x - .345, x + .345, y - .1, y + .09, z - .12, z, ...c.bois, 1);
    for (let i = 0; i < 18; i++) {
      const a = x - .324 + i * .037, h = z + .02 + (hash('f' + i + x) % 9) / 100;
      plein(rond(...P(a, y + .03, h), 6.5), i % 2 ? '#579440' : '#376032');
      if (i % 3) plein(rond(...P(a, y + .04, h + .037), 4.3), i % 2 ? '#ff4a49' : '#ffe092');
    }
  }
  function fete(c) {
    // Un beffroi sur le toit du relais. La cloche et les lampions encadrent la grande lucarne.
    const x = -.96, y = -1.095;
    boite(x - .275, x + .275, y - .27, y + .27, 2.26, 2.58, ...c.bois, 1);
    boite(x - .31, x + .31, y - .31, y + .31, 2.54, 2.61, ...c.or, 1);
    for (const d of [-.22, .22]) {
      boite(x + d - .04, x + d + .04, y - .26, y - .19, 2.61, 3.04, ...c.bois, 1);
    }
    const [u, v] = P(x, y, 3.02);
    g.save(); g.translate(u, v);
    ligne('M0 0 V15', 5, c.or[2]);
    plein(rond(0, 40, 6), c.or[1]);
    plein('M-21 39 Q-14 32 -14 22 A14 14 0 0 1 14 22 Q14 32 21 39Z', c.or[1]);
    plein('M-15 35 Q-9 5 0 10 Q-5 12 -5 35Z', c.or[0]);
    plein(rr(-22, 36, 44, 5, 2.5), c.or[0]); g.restore();
    for (const d of [-.22, .22]) {
      boite(x + d - .04, x + d + .04, y + .19, y + .26, 2.61, 3.04, ...c.bois, 1);
    }
    boite(x - .33, x + .33, y - .33, y + .33, 3, 3.07, ...c.or, 1);
    const pointe = [x, y, 3.48];
    face([[x - .35, y + .35, 3.07], [x + .35, y + .35, 3.07], pointe], c.tuile[1], 0);
    face([[x + .35, y + .35, 3.07], [x + .35, y - .35, 3.07], pointe], c.tuile[2], 0);
    relief(...pointe, c.or[1], 7);
    fanion(c, ...pointe, .78);
    for (const d of [-1, 1]) {
      const fil = [];
      for (let i = 0; i <= 8; i++) {
        const t = i / 8, a = d * (1.66 - t * 1.63), h = 1.66 + .69 * t - .23 * Math.sin(Math.PI * t);
        fil.push([a, 0, h]);
        if (i % 2 === 0) continue;
        const teinte = ['#ff4a35', '#ffbc21', '#3ce2c1', '#ff6b35'][(i - 1) / 2];
        trait([[a, 0, h], [a, 0, h - .09]], 3, c.bois[2]);
        const [u, v] = P(a, 0, h - .155);
        plein(rond(u, v, 10.5, 12.5), teinte);
        plein(rond(u - 2, v, 5.7, 9.5), c.eclat);
        flaque('X', a, 0, h - .155, 44, teinte, .27 + .51 * (1 - LUM.jour));
      }
      trait(fil, 3.2, c.bois[2]);
    }
    // Store festonné en toile rayée, côté droit.
    for (let i = 0; i < 9; i++) {
      const a = -1.98 + .2 * i, b = a + .2, k = i % 2 ? '#fff1c3' : '#c02e3a';
      face([[1.58, a, 1.1], [1.58, b, 1.1], [2, b, .88], [2, a, .88]], k, .1);
      face([[2, a, .88], [2, b, .88], [2, b, .77], [2, a + .1, .7], [2, a, .77]], melange(k, '#381b41', .31), 1.5);
    }
    for (const y of [-1.96, -.2]) {
      trait([[1.98, y, 0], [1.98, y, .88]], 7, c.bois[2]);
      relief(1.98, y, .9, c.or[1], 6);
    }
  }
  function auberge(niveau) {
    const c = couleurs();
    const etage = niveau >= 1;
    if (niveau >= 2) {
      c.tuile = ['#ffb65d', '#e03836', '#9c1b42'];
      c.crepi = c.crepi.map(k => melange(k, '#ffc14c', .29));
    }
    mur(-1.52, 1.52, -1.94, -.29, 0, .31, c.soubassement);
    boite(-1.5, 1.5, -1.93, -.3, .31, 1.04, ...c.crepi, 1);
    // Charpente apparente. La traverse de l'étage dépasse sur des consoles.
    for (const x of [-1.46, -.58, .58, 1.46]) {
      boite(x - .065, x + .065, -.4, -.22, .09, 1.05, ...c.bois, 1);
      boite(x - .1, x + .1, -.37, -.12, .86, .99, ...c.bois, 1);
    }
    for (const y of [-1.89, -1.11, -.36]) boite(1.41, 1.56, y - .06, y + .06, .24, 1.08, ...c.bois, 1);
    boite(-1.625, 1.625, -2, -.15, .96, 1.045, ...c.bois, 1);
    for (const y of [-1.52, -.72]) fenetre(c, 'YR', 1.51, y, .36, .44, .48, true);
    fenetre(c, 'X', 1.02, -.3, .34, .54, .52, true);
    jardiniere(c, 1.02, -.205, .38);
    porte(c, -.2, .724, false);
    torche(.58, -.13, .78); enseigne(c);
    if (etage) {
      boite(-1.59, 1.59, -1.98, -.22, 1.045, 1.66, ...c.crepi, 1);
      boite(-1.625, 1.625, -2, -.15, 1.55, 1.635, ...c.bois, 1);
      for (const [a, b] of [[-1.54, -.64], [.64, 1.54]]) {
        for (const x of [a, b]) boite(x - .045, x + .045, -.25, -.16, 1.03, 1.58, ...c.bois, .6);
        for (const d of [a, b]) trait([[d, -.19, 1.08], [(a + b) / 2, -.19, 1.55]], 9, c.bois[1]);
        fenetre(c, 'X', (a + b) / 2, -.16, 1.115, .31, .4, true);
        jardiniere(c, (a + b) / 2, -.116, 1.088);
      }
      for (const y of [-1.9, -1.15, -.29]) boite(1.56, 1.63, y - .05, y + .05, 1.04, 1.6, ...c.bois, 1);
      for (const y of [-1.52, -.72]) fenetre(c, 'YR', 1.59, y, 1.09, .33, .42, true);
    }
    g.save();
    if (!etage) g.translate(0, .59 * U);
    toitAuberge(c, etage);
    g.restore();
    if (niveau >= 2) fete(c);
  }
  function toitAuberge(c, etage) {
    // Grand toit et pignon latéral en retrait sous les chevrons.
    const bas = 1.675, fait = 2.49;
    face([[1.59, -1.98, 1.6], [1.59, -.22, 1.6], [1.59, -1.1, fait]], c.crepi[2], 0);
    for (const y of [-1.86, -1.1, -.34]) trait([[1.6, -1.1, fait - .12], [1.6, y, 1.6]], 10.5, c.bois[2]);
    for (const y of [-1.97, -.22]) trait([[1.6, y, 1.6], [1.6, -1.1, fait]], 14, c.bois[2]);
    for (const y of [-2.1, -.09]) {
      face([[-1.71, y, bas], [1.71, y, bas], [1.71, -1.1, fait], [-1.71, -1.1, fait]], c.tuile[2], 0);
      trait([[1.71, y, bas], [1.71, -1.1, fait]], 11, c.bois[2]);
    }
    boite(-1.71, 1.71, -.19, -.09, 1.57, bas, ...c.bois, 1);
    tuiles(c, -1.71, 1.71, -.09, -1.1, bas, fait, 8);
    trait([[-1.71, -1.1, fait + .025], [1.71, -1.1, fait + .025]], 14, c.tuile[2]);
    trait([[-1.71, -1.1, fait + .06], [1.71, -1.1, fait + .06]], 7.5, c.tuile[0]);
    if (etage) lucarne(c);
    // Souche de cheminée en pierres, chaperon de terre cuite.
    mur(.84, 1.2, -1.45, -1.11, 2.26, 2.75, c.pierre, .115);
    boite(.78, 1.27, -1.51, -1.045, 2.724, 2.83, ...c.tuile, 1);
    face([[.87, -1.43, 2.832], [1.17, -1.43, 2.832], [1.17, -1.13, 2.832], [.87, -1.13, 2.832]], '#382636', 1);
  }
  // Une large lucarne à colombages, à l'aplomb de la porte.
  function lucarne(c) {
    boite(-.556, .556, -.36, -.06, 1.04, 1.77, ...c.crepi, 1);
    face([[-.556, -.06, 1.765], [.556, -.06, 1.765], [0, -.06, 2.31]], c.crepi[1], 0);
    for (const x of [-.51, 0, .51]) {
      trait([[x, -.045, 1.03], [x, -.045, x === 0 ? 2.3 : 1.8]], 11, c.bois[1]);
      if (x) fenetre(c, 'X', x / 2, -.045, 1.17, .305, .48, true);
    }
    for (const z of [1.08, 1.76]) trait([[-.57, -.045, z], [.57, -.045, z]], 10, c.bois[1]);
    for (const d of [-1, 1]) {
      const x = .69 * d;
      face([[x, 0, 1.71], [x, -.19, 1.71], [0, -.91, 2.33], [0, 0, 2.33]], c.tuile[d === 1 ? 2 : 1], 0);
      for (let i = 1; i < 5; i++) {
        const t = i / 5;
        trait([[x * t, 0, 2.33 - .62 * t], [x * t, -.91 + .72 * t, 2.33 - .62 * t]], 3.8, '#5c133963');
      }
      trait([[x, 0, 1.71], [0, 0, 2.33]], 15, c.bois[2]);
      trait([[x, 0, 1.74], [0, 0, 2.36]], 8.5, c.bois[0]);
    }
    trait([[0, 0, 2.36], [0, -.91, 2.36]], 8, c.tuile[0]);
    relief(0, 0, 2.39, c.or[1], 7);
  }
  // Fontaine des quêtes. Les anneaux sont des dodécagones en perspective, centrés sur le socle.
  function fontaine(stade) {
    const c = couleurs(), doree = stade >= 3, bord = doree ? c.or : c.taille;
    const p = (r, z, i) => [r * Math.sin(i * Math.PI / 6), r * .49 * Math.cos(i * Math.PI / 6) - z];
    const disque = (r, z) => chemin(Array.from({ length: 12 }, (_, i) => p(r, z, i)), 1.6);
    const facette = (k, ...pts) => plein(chemin(pts, .45), k);
    function socle(r, s, bas, haut, m) {
      plein(disque(s, haut), m[0]);
      for (let i = -3; i < 3; i++) {
        const k = i < 0 ? melange(m[1], m[0], (-i - 1) * .19) : melange(m[1], m[2], .49 + .24 * i);
        facette(k, p(r, bas, i), p(r, bas, i + 1), p(s, haut, i + 1), p(s, haut, i));
      }
    }
    function vasque(r, z) {
      socle(r - 8, r - 4, z - 24, z - 10, c.pierre);
      socle(r, r, z - 11, z - 3, bord);
      socle(r, r - 3, z - 3, z, bord);
      for (let i = 0; i < 12; i++) {
        const a = p(r - 3, z, i), b = p(r - 16, z, i);
        ligne('M' + a.join(' ') + ' L' + b.join(' '), 1.7, '#411f454a');
      }
      plein(disque(r - 15, z), c.soubassement[2]);
      const eau = g.createLinearGradient(0, -z - r * .47, 0, -z + r * .47);
      eau.addColorStop(0, '#0875a5'); eau.addColorStop(.63, '#18cbdc'); eau.addColorStop(1, '#aaffec');
      const surface = disque(r - 18, z - 4);
      g.save(); g.clip(surface); plein(surface, eau);
      for (let i = 0; i < 22; i++) {
        const [x, y] = p(14 + hash('eau' + i) % (r - 28), z - 4, i * 1.79);
        plein(rond(x, y, 4 + i % 8, 1.45, i % 2 ? .14 : -.14), i % 3 ? '#defff7' : '#0079b5', .68);
      }
      g.restore();
      if (stade >= 2 && r > 80) for (let i = -2.5; i < 3; i++) {
        const [x, y] = p(r - 8, z - 18, i);
        facette(bord[2], [x, y - 10], [x + 10, y], [x, y + 11], [x - 10, y]);
        facette(bord[0], [x, y - 10], [x + 9, y], [x, y + 3], [x - 9, y]);
        plein(rond(x, y, 4.5), '#14598a'); plein(rond(x - 1, y - 1, 2.8), '#78fff1');
      }
    }
    function jet(a, b, courbe) {
      const [x, y] = b;
      const arc = 'M' + a.join(' ') + ' Q' + x + ' ' + (a[1] - courbe) + ' ' + b.join(' ');
      plein(rond(x, y, 13, 5), '#177eb1', .58);
      ligne(rond(x, y, 13, 5), 2.4, '#a4fffb');
      ligne(arc, 8, '#219bd3'); ligne(arc, 5, '#67eeff');
      g.save(); g.translate(-1.6, -1.5); ligne(arc, 2.5, '#f2ffea'); g.restore();
      plein(rond(x, y - 2, 8, 3.8), '#edffff');
      for (const d of [-1, 1]) plein(rond(x + d * 8, y - 8, 1.9, 3.5, d * .48), '#f3ffff');
    }
    function etendard(d) {
      g.save(); g.translate(99 * d, -31);
      ligne('M0 0 V-165', 8, c.bois[2]); ligne('M-2 0 V-165', 3, c.or[1]);
      ligne('M-30 -157 H30', 5, c.or[1]);
      plein('M0 -187 L8 -174 L0 -161 L-8 -174Z', c.or[1]); plein('M0 -187 V-161 L-8 -174Z', c.or[0]);
      plein('M-24 -155 H24 V-57 L0 -34 L-24 -57Z', '#a6103a');
      plein('M-24 -155 H0 V-34 L-24 -57Z', '#f33038');
      plein('M-24 -149 H24 V-142 H-24Z M-24 -72 L0 -49 L24 -72 V-63 L0 -40 L-24 -63Z', c.or[1]);
      plein('M-18 -120 L-8 -109 L0 -127 L8 -109 L18 -120 L13 -95 H-13Z M-13 -92 H13 V-87 H-13Z', c.or[0]);
      g.restore();
    }
    function etoile() {
      // Une étoile de métal martelé : chaque branche a sa propre face à la lumière.
      g.save(); g.translate(0, -164);
      const lueur = g.createRadialGradient(0, 0, 9, 0, 0, 63);
      lueur.addColorStop(0, '#ffbe37'); lueur.addColorStop(1, '#ffac2000');
      plein(rond(0, 0, 63), lueur, .56 + .4 * (1 - LUM.jour));
      const points = Array.from({ length: 10 }, (_, i) => {
        const r = i % 2 ? 25 : 55, a = i * Math.PI / 5;
        return [r * Math.sin(a), -r * Math.cos(a)];
      });
      plein(chemin(points.map(([x, y]) => [x + 3, y + 5]), 1.6), '#a75026');
      plein(chemin(points, 1.6), c.or[1]);
      for (let i = 0; i < 10; i++) facette(c.or[[1, 0, 2, 1, 2, 1, 0, 2, 0, 0][i]], [0, 0], points[i], points[(i + 1) % 10]);
      plein(rond(0, 0, 11), '#fff3aa'); plein(rond(0, 0, 8), '#118dba'); plein(rond(-2, -2, 4), '#a4fffa');
      if (stade >= 4) for (const [x, y] of [[-36, -36], [40, -30], [54, 15], [-55, 22]]) {
        g.save(); g.translate(x, y); plein('M0 -11 L3 -3 L9 0 L3 3 L0 11 L-3 3 L-9 0 L-3 -3Z', '#fff2ad'); g.restore();
      }
      g.restore();
    }
    g.save(); g.translate(...P(0, 0));
    if (stade === 1) g.scale(.77, .77);
    plein(rond(3, 0, 131, 62), '#1b103a', .32);
    if (stade >= 4) { etendard(-1); etendard(1); }
    socle(126, 126, 0, 9, c.soubassement); socle(126, 117, 9, 16, c.taille);
    vasque(114, 39);
    plein(rond(0, -35, 40, 16), '#166599', .55);
    socle(33, 25, 35, 48, bord);
    socle(21, 15, 48, 82, c.pierre);
    socle(15, 27, 82, 91, bord);
    if (stade >= 2) {
      socle(27, 45, 91, 103, c.soubassement);
      vasque(54, 118);
      if (doree) {
        socle(21, 14, 114, 134, c.or);
        etoile();
      } else {
        for (const d of [-1, 1]) jet([0, -123], [d * 23, -111], 48);
      }
    } else {
      for (const d of [-1, 1]) jet([0, -91], [d * 54, -50], 66);
    }
    for (const d of [-1, 1]) {
      jet(stade >= 2 ? [d * 43, -101] : [0, -91], [d * 67, -16], stade >= 2 ? 11 : 29);
      if (stade >= 2) jet([d * 19, -94], [d * 22, 4], 4);
    }
    g.restore();
  }
  return { chateau, auberge, fontaine };
})();
