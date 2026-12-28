'use strict';
// Figurines du village. Le visage et les outils sont éclairés en haut à gauche.
// Les cotes sont celles des ateliers : le marteau frappe en (96, -82), la hache en (112, -94).
const { figurineVillage, teteVillage, artisanVillage } = (() => {
  const sombre = (k, t = .5) => melange(k, '#241738', t), clair = (k, t = .4) => melange(k, '#fff0bd', t);
  const cuivre = '#d48136', or = '#ffbd47', acier = '#9db7d0', cuir = '#7c4132', prune = '#321e30';
  function placer(x, y, angle, taille, dessiner) {
    g.save(); g.translate(x, y); g.rotate(angle * Math.PI / 180); g.scale(taille, taille); dessiner(); g.restore();
  }
  function degrade(d, tons) { tons.forEach((k, i) => d.addColorStop(i / (tons.length - 1), k)); return d; }
  const pente = (x, y, a, b, ...tons) => degrade(g.createLinearGradient(x, y, a, b), tons);
  const volume = (k, x, y, r) => degrade(g.createRadialGradient(x, y, 0, x, y, r), [clair(k, .52), k, sombre(k, .28), sombre(k, .68)]);
  const boule = (x, y, a, b, k, angle = 0) => plein(rond(x, y, a, b, angle), volume(k, x - a * .38, y - b * .52, Math.max(a, b) * 1.65));
  const metal = (x, y, w) => pente(x, y, x + w, y + w * .2, '#57627e', '#e3faff', '#afcadd', '#7080a2', '#394467');
  function pan(d, k, x, y, r) { plein(d, volume(k, x, y, r)); }
  function bois(d, w) {
    ligne(d, w, '#5d302b'); g.save(); g.translate(-1.6, -1.6); ligne(d, w * .7, '#c37942'); ligne(d, 1.5, '#f7be76'); g.restore();
  }
  function plume(x, y, angle, k) {
    placer(x, y, angle, 1, () => {
      pan('M0 0 Q-10 -37 36 -46 Q41 -30 24 -22 L30 -22 Q24 -8 0 0', k, 6, -33, 60);
      ligne('M-3 5 Q6 -24 30 -40', 2, clair(k, .76));
    });
  }
  function visage(l, humeur) {
    const cheveux = l.cheveux || '#854e30', peau = l.teint, type = l.coiffe_, capuche = type === 'capuche' || type === 'voile';
    const tissu = l.garde ? acier : type === 'voile' ? '#fff1cc' : capuche ? l.tun : l.chapeau;
    boule(-3, -3, 49, 48, capuche || l.garde ? tissu : cheveux);
    if (capuche || l.garde) pan('M-44 -20 Q-46 -47 1 -47 Q45 -46 46 -12 L54 36 Q-5 60 -57 34 Z', tissu, -24, -23, 97);
    // Mèches et lobes passent derrière les joues.
    if (!capuche && !l.garde) for (const [x, y] of [[-36, 8], [-32, 23], [-16, 30], [27, 21]]) boule(x, y, 14, 14, cheveux);
    boule(-30, 8, 12, 14, peau); boule(-31, 10, 6, 8, melange(peau, '#bf4d41', .51));
    const joue = 'M-29 -10 Q-27 -39 7 -39 C42 -39 44 -15 45 4 Q51 36 16 41 Q-17 42 -26 22 Q-31 15 -29 -10Z';
    plein(joue, degrade(g.createRadialGradient(2, 1, 0, 3, 4, 48), [clair(peau, .35), peau, melange(peau, '#ac423d', .38), sombre(peau, .55)]));
    for (const x of [-10, 36]) plein(rond(x, 17, x < 0 ? 9 : 6, 4.5), '#ed6654', .47);
    if (l.barbe) {
      pan('M-27 4 Q-16 23 5 19 Q18 15 27 20 Q40 22 45 8 Q47 39 15 52 L9 47 L5 50 Q-27 38 -27 4', cheveux, -6, 23, 51);
      ligne('M-18 25 Q-15 33 -5 36 M-9 25 Q-4 36 6 39', 3, clair(cheveux, .2));
    }
    for (const x of [1, 32]) {
      const w = x < 10 ? 1 : .86;
      placer(x, 5, 0, w, () => {
        if (humeur === 'dort' || humeur === 'fermes') ligne('M-7 0 Q0 6 7 0', 4.2, prune);
        else if (humeur === 'content') ligne('M-6 2 Q0 -8 6 2', 4.2, prune);
        else if (humeur === 'croix') ligne('M-5 -5 L5 5 M-5 5 L5 -5', 4.2, prune);
        else {
          plein(rond(0, 0, 5.5, 8), '#241a32'); plein(rond(-1, -3.4, 2.2), '#fff9e0');
          ligne(humeur === 'agace' ? x < 10 ? 'M-7 -14 L6 -9' : 'M-6 -9 L6 -14' : 'M-6 -12 q5 -3 10 -1', 3.2, sombre(cheveux, .42));
        }
      });
    }
    boule(20, 14, 6, 4.2, melange(peau, '#eb8460', .45));
    if (humeur === 'parle' || humeur === 'croix') boule(18, 27, 5, 6, prune);
    else ligne(humeur === 'agace' ? 'M10 28 q7 -5 14 -1' : 'M11 25 q8 7 15 -1', 3.2, '#592934');
    if (l.garde) {
      plein('M-48 24 Q-61 -54 0 -57 Q44 -58 49 -11 C22 -17 -16 -18 -25 26 L-37 33Z', metal(-51, -50, 100));
      ligne('M-47 -7 Q-19 -31 48 -20', 7, '#5a6787'); ligne('M-48 -10 Q-19 -34 48 -23', 4, '#e1efff');
      plume(-13, -52, -94, '#4372de'); boule(-17, -48, 9, 6, or);
      plein('M10 -23 L20 -23 L24 7 L15 4Z', metal(9, -23, 15)); boule(-37, 5, 5, 5, or);
      return;
    }
    // Une ombre sous la frange et une arête de lumière sur les ondulations.
    plein('M-28 4 L-28 -27 Q8 -48 42 -23 L45 -8 Q28 -2 16 -14 Q2 0 -14 -5 L-22 8Z', prune, .21);
    pan('M-34 -12 Q-24 -48 5 -45 Q42 -41 44 -13 Q28 -8 17 -24 Q0 -6 -16 -11 Q-19 6 -29 8Z', cheveux, -15, -29, 65);
    ligne('M-13 -21 Q0 -20 11 -29 M22 -30 Q31 -20 36 -20', 3, clair(cheveux, .27));
    if (capuche) {
      pan('M-51 26 C-63 -15 -45 -61 -5 -60 Q42 -60 49 -16 Q33 -32 11 -31 Q-24 -27 -31 -5 L-30 20 L-47 34Z', tissu, -27, -42, 79);
      ligne('M-48 29 Q-50 -43 4 -54', 4, clair(tissu, .54));
      ligne('M-32 19 Q-36 -18 -3 -28 Q26 -39 46 -19', 3.5, clair(tissu, .37));
    } else if (type === 'paille') {
      boule(-2, -25, 68, 16, '#ae5a28', -.1); boule(-2, -31, 68, 17, '#ffca60', -.1);
      pan('M-40 -31 Q-38 -66 -9 -66 Q24 -69 29 -37 Q0 -19 -40 -31', '#f9bc56', -24, -58, 60);
      ligne('M-37 -39 Q-4 -29 27 -43', 8, sombre(l.tun, .2));
    } else if (type === 'bonnet' || type === 'plume') {
      const k = melange(tissu, l.tun, .48);
      pan('M-48 -12 Q-57 -44 -33 -59 Q-15 -69 19 -57 Q44 -50 44 -23Z', k, -15, -59, 75);
      pan('M-50 -22 Q-10 -45 43 -32 Q49 -24 43 -16 Q-4 -26 -45 -3Z', clair(k, .16), -24, -33, 90);
      if (type === 'plume') plume(-34, -35, -72, '#ffe4a3'); else boule(-30, -58, 12, 12, clair(k));
      boule(-35, -24, 6, 6, or);
    } else if (type === 'tonsure') boule(3, -37, 22, 10, peau, -.1);
    else {
      boule(-27, -33, 24, 16, cheveux, -.58); boule(5, -42, 23, 13, cheveux, .1);
      pan('M-15 -40 Q6 -63 6 -49 Q19 -58 25 -57 Q21 -35 -15 -40', cheveux, 3, -55, 37);
    }
  }
  function teteVillage(l, mode) {
    placer(-4, -4, 0, l.garde || l.coiffe_ === 'plume' ? 1.31 : 1.5, () => { boule(0, 44, 44, 24, l.tun); visage(l, mode); });
  }
  function buste(l, humeur, angle = 0, tablier = false) {
    const k = l.tun;
    pan('M-34 -127 Q-16 -150 25 -136 Q34 -133 34 -94 L46 -53 Q6 -29 -46 -54 L-33 -98Z', k, -23, -114, 110);
    plein('M-28 -99 L-29 -58 L-14 -96 M22 -96 L31 -53 L30 -98', sombre(k), .45);
    ligne('M-43 -58 Q0 -39 44 -58', 5, clair(k, .3));
    if (tablier) pan('M-18 -127 H28 L39 -53 Q5 -42 -20 -53 L-16 -93Z', '#995432', -8, -99, 69);
    if (l.garde) {
      plein('M-16 -132 H22 L28 -53 Q10 -47 -10 -52Z', '#fff1cb');
      placer(7, -113, 0, .7, () => pan(ECUSSON, '#4667c7', -7, -12, 32));
    }
    pan('M-37 -92 Q-3 -83 36 -93 L38 -79 Q6 -69 -38 -79Z', cuir, -14, -94, 65);
    plein(rr(3, -88, 18, 15, 3), pente(5, -89, 15, -73, '#fff3aa', or, cuivre));
    plein(rr(7, -84, 10, 7, 2), cuir); boule(-27, -77, 12, 14, '#9b542b'); boule(-25, -79, 3, 3, or);
    plein(rond(0, -122, 34, 20), prune, .34);
    pan('M-37 -129 L33 -128 Q28 -113 13 -106 Q-19 -109 -37 -129', clair(k, .34), -13, -124, 54);
    boule(5, -111, 6, 6, or);
    placer(1, -165, angle, 1, () => visage(l, humeur));
  }
  function jambe(l, x, pas, leve, assis) {
    const a = x + pas, b = -12 - leve, k = l.chausses;
    const d = 'M' + x + ' -57 ' + (assis ? 'L' + a + ' -47 ' : '') + 'L' + a + ' ' + b;
    ligne(d, 24, sombre(k, .52)); g.save(); g.translate(-3, -3); ligne(d, 18, clair(k, .08)); g.restore();
    placer(a, b, 0, 1, () => {
      pan('M-12 -20 L11 -18 L12 -8 Q35 -7 33 8 Q12 16 -14 9Z', cuir, 0, -17, 40);
      ligne('M-12 8 Q9 13 31 8', 5, sombre(cuir, .68));
      ligne('M-11 -18 L10 -17', 6, '#bb7444'); ligne('M14 -4 q8 0 11 5', 3, '#ce8758');
    });
  }
  function bras(l, cote, cx, cy, x, y, loin = false) {
    const d = 'M' + (24 * cote) + ' -121 Q' + cx + ' ' + cy + ' ' + x + ' ' + y;
    const k = loin ? sombre(l.manche, .24) : l.manche;
    ligne(d, 25, sombre(k, .52)); g.save(); g.translate(-3, -3); ligne(d, 19, k); g.translate(-2, -3); ligne(d, 8, clair(k, .37)); g.restore();
    const a = Math.atan2(y - cy, x - cx);
    placer(x - 13 * Math.cos(a), y - 13 * Math.sin(a), a * 180 / Math.PI, 1, () => {
      plein(rr(-6, -12, 9, 24), pente(0, -12, 0, 12, '#ffe499', cuivre, cuir));
    });
    boule(x, y, 11, 11, l.teint);
  }
  function billot() {
    pan('M-37 0 V-45 H37 V0 Q0 26 -37 0', '#995830', -25, -31, 74);
    for (const x of [-27, -10, 10, 26]) ligne('M' + x + ' -36 v36', 3, '#6d3523');
    boule(0, -45, 37, 15, '#f4b65d'); ligne(rond(0, -45, 22, 8), 3, '#c98545');
  }
  function outil(m) {
    if (m === 'bois') {
      bois('M-32 0 H85', 11);
      plein('M65 -26 Q89 -21 102 -30 Q116 0 102 33 Q87 24 65 26 L71 0Z', metal(64, -10, 50));
      ligne('M100 -27 Q111 0 100 30', 5, '#eafcff'); boule(76, -2, 6, 6, acier);
    } else {
      bois('M0 16 V-41', 11);
      plein(rr(-30, -61, 58, 34, 4), metal(-30, -53, 58));
      plein('M-30 -60 L-19 -70 H35 L26 -60Z', '#e3eff5'); plein('M27 -60 L35 -70 V-38 L27 -28Z', '#4b5571');
      ligne('M-19 -60 V-30 M15 -60 V-30', 4, '#607895');
    }
  }
  function chope(x, y) {
    placer(x, y, 0, 1, () => {
      ligne(rond(16, 0, 10, 11), 5, or);
      plein(rr(-16, -18, 33, 37, 5), pente(-16, 0, 17, 0, '#a5592d', or, cuir));
      ligne('M-15 -11 H16 M-16 12 H17', 5, acier);
      for (const i of [-11, -2, 9]) boule(i, -19, 10, 8, '#fff6db');
    });
  }
  function banniere(signal) {
    bois('M0 0 V-264', 8);
    boule(0, -268, 9, 10, or);
    plein('M2 -261 Q47 -276 95 -256 L76 -228 L97 -191 Q41 -206 2 -191Z', pente(2, -255, 91, -223, '#d97a18', '#fff18e', '#ffbc25', '#ffea7e'));
    ligne('M3 -255 Q33 -265 84 -252 M3 -197 Q40 -209 84 -199', 3, '#dc7b20');
    if (signal === 'accord') ligne('M18 -227 l14 13 26 -32', 10, '#32554a');
    else if (signal === 'plan') ligne('M17 -242 h18 v14 h-18Z M43 -242 h13 v14 h-13Z M24 -215 H50', 5, prune);
    else { g.font = '900 60px Segoe UI'; g.fillStyle = '#5c2a25'; g.textAlign = 'center'; g.fillText('?', 38, -207); }
  }
  function dessiner(l, m, f, signal, n) {
    ombre(10, -1, 62, 18, .32); ombre(3, 0, 42, 10, .45);
    const assis = ['pause', 'peche', 'luth'].includes(m);
    const marche = m === 'marche', a = marche ? 2 * Math.PI * f / 6 : 0, s = Math.sin(a), c = marche ? Math.cos(a) : 0;
    const fatigue = m === 'appel' && n === '2', agace = m === 'appel' && n === '1';
    if (m === 'crieur') g.translate(0, -20);
    if (assis) billot();
    jambe(l, 15, assis ? 28 : s * 22, Math.max(0, c) * 10 + 3, assis);
    jambe(l, -15, assis ? 32 : -s * 22, Math.max(0, -c) * 10 + (agace && f ? 6 : 0), assis);
    g.translate(0, fatigue ? 25 : assis ? 8 : -Math.abs(s) * 5);
    switch (m) {
      case 'bois': {
        const [px, py, r] = [[-34, -167, -117], [38, -164, -48], [40, -140, 32], [38, -141, 28]][f];
        const q = r * Math.PI / 180, main = d => [px + Math.cos(q) * d, py + Math.sin(q) * d];
        bras(l, 1, 44, -131, ...main(26), true);
        buste(l, f === 2 ? 'agace' : 'ouverts', f > 1 ? 7 : -4);
        placer(px, py, r, 1, () => outil(m));
        bras(l, -1, -23, f > 1 ? -98 : -153, ...main(-4)); boule(...main(26), 11, 11, l.teint);
        break;
      }
      case 'forge': {
        const [x, y, r] = [[-41, -189, -24], [26, -193, 10], [54, -106, 115], [53, -113, 109]][f];
        bras(l, 1, 42, -105, 61, -95, true);
        buste(l, f === 2 ? 'agace' : 'ouverts', f > 1 ? 8 : 0, true);
        placer(x, y, r, 1, () => outil(m));
        bras(l, -1, x < 20 ? -54 : 5, x < 20 ? -153 : -90, x, y);
        break;
      }
      case 'copie': {
        const x = 60 + f * 7, y = -110 + f * 3;
        bras(l, 1, 49, -100, x, y, true); buste(l, 'ouverts', 8);
        bras(l, -1, -16, -71, 29, -70);
        ligne('M' + x + ' ' + y + 'l24 -52', 4, prune);
        plume(x + 10, y - 22, -7, '#fff7d4');
        break;
      }
      case 'peche': {
        buste(l, 'ouverts', 4);
        const h = -184 + 4 * f;
        bois('M8 -103 Q100 -170 150 ' + h, 7);
        ligne('M150 ' + h + ' Q164 -99 158 -32', 2, '#fff0d4');
        boule(158, -30 + f * 4, 6, 8, '#ff483b');
        bras(l, 1, 38, -101, 46, -128, true); bras(l, -1, -8, -72, 22, -113);
        break;
      }
      case 'crieur':
        bras(l, 1, 56, -91, 77, -98, true); buste(l, f ? 'parle' : 'ouverts');
        plein('M20 -129 Q53 -143 81 -129 V-73 Q50 -85 20 -73Z', pente(19, -118, 79, -97, '#b87843', '#fff5cb', '#efd094'));
        for (let i = 0; i < 4; i++) ligne('M31 ' + (-120 + i * 10) + ' q17 -5 39 0', 3, i ? '#9c653b' : '#c4412d');
        bras(l, -1, -21, -81, 20, -94); boule(78, -99, 9, 10, l.teint);
        if (f) ligne('M54 -169 l17 -7 M57 -154 h20 M54 -139 l13 5', 5, '#fff4bd');
        break;
      case 'pause':
        buste(l, f ? 'content' : 'ouverts', f ? -9 : 0);
        chope(f ? 41 : 54, f ? -143 : -102);
        bras(l, 1, 39, -105, f ? 36 : 47, f ? -136 : -99);
        bras(l, -1, -40, -92, -15, -77);
        break;
      case 'luth':
        buste(l, 'content', f ? 6 : -6);
        placer(5, -93, -23, 1, () => {
          bois('M10 0 H84', 12);
          pan('M-38 0 C-38 -32 0 -29 30 -6 V7 C-4 30 -38 31 -38 0Z', '#ef963d', -22, -19, 60);
          boule(-3, 0, 9, 9, prune); ligne('M-22 -3 H85 M-22 3 H85', 1.6, '#fff6cf');
        });
        bras(l, 1, 50, -97, 63, -118); bras(l, -1, -41, -80, -12 + f * 7, -89);
        break;
      case 'appel': {
        const r = fatigue ? -5 : (f ? 3 : -3) * (agace ? 2 : 1);
        placer(54, fatigue ? -25 : 0, r, 1, () => banniere(signal));
        buste(l, fatigue ? 'dort' : agace ? 'agace' : 'ouverts', fatigue ? 12 : 0);
        bras(l, 1, 37, -96, 54 + r * 2.1, -117);
        bras(l, -1, -47, -109, -33, -77);
        break;
      }
      case 'vise':
        bras(l, 1, 44, -108, 58, -122, true); buste(l, 'agace', -6); bras(l, -1, -57, -146, -39, -184);
        break;
      case 'lance':
        bras(l, 1, 36, -94, 14, -86, true); buste(l, 'content', 8); bras(l, -1, 30, -160, 58, -150);
        break;
      case 'touche':
        buste(l, 'croix', -10); bras(l, 1, 56, -136, 43, -168); bras(l, -1, -49, -136, -40, -165);
        break;
      default:
        if (l.garde) {
          bois('M56 -3 V-219', 8);
          plein('M45 -208 L56 -245 L67 -208 L91 -202 L87 -172 Q73 -184 56 -179 L56 -208Z', metal(45, -230, 46));
          bras(l, 1, 37, -104, 56, -109, true);
        } else bras(l, 1, 42, -107, 39 - s * 20, -83, true);
        buste(l, m === 'dort' ? 'dort' : 'ouverts');
        bras(l, -1, -43, -104, -29 + s * 23, -80);
    }
  }
  function figurineVillage(l, geste, f = 0, signal = '', attente = '') {
    const cle = [geste === 'appel' ? 'vifEtendard' : 'figurine', l.id, geste, f, signal, attente].join('|');
    return image(cle, 420, 320, 170, 290, () => dessiner(l, geste, f, signal, String(attente)));
  }
  const artisans = {
    moulin: { tun: '#b04d31', manche: '#ffe6ad', chausses: '#62505a', cheveux: '#b56732', teint: '#ffc38b', coiffe_: 'paille', barbe: true },
    laboratoire: { tun: '#286665', manche: '#4dbca9', chausses: '#484066', cheveux: '#834466', teint: '#e69d6b', coiffe_: 'capuche' },
    observatoire: { tun: '#324b9b', manche: '#515dc6', chausses: '#29386f', cheveux: '#d2dbed', teint: '#ae6e51', barbe: true },
  };
  function etoile(x, y, r, k) {
    placer(x, y, 0, r, () => plein('M0 -1.3 L.29 -.34 L1 0 L.29 .34 L0 1.3 L-.29 .34 L-1 0 L-.29 -.34Z', k));
  }
  function meunier(l, s, c) {
    const h = (1 - c) * .5;
    bras(l, 1, 60, -104, 49, -74, true);
    buste(l, h > .9 ? 'content' : 'ouverts', 11 - 13 * h);
    pan('M-16 -108 H23 L38 -49 Q4 -37 -24 -48Z', '#ffedca', 0, -89, 84);
    ligne('M-18 -62 Q3 -55 31 -62', 5, '#bb5132');
    // La pelle plonge dans le sac. La lèvre avant du sac masque son extrémité.
    ombre(84, 0, 48, 12, .43);
    pan('M48 -76 H111 Q141 -28 118 -6 Q94 8 47 -5 Q22 -11 48 -76', '#e4aa59', 53, -46, 81);
    boule(79, -75, 38, 15, '#976138');
    boule(79, -79, 32, 16, '#fff3d4');
    const x = 9 + s * 12, y = -100 - 22 * h;
    placer(x, y, 19 - 32 * h, 1, () => {
      bois('M-15 0 H61', 9);
      pan('M43 -9 Q67 -19 88 -10 L91 6 Q66 17 43 7Z', '#bf7a3a', 55, -10, 54);
      boule(67, -8, 22, 8, '#884733');
      boule(67, -11, 20, 10, '#fff5db');
      ligne('M45 -6 Q66 1 89 -7', 5, '#efbc67');
    });
    for (let i = 0; i < 5; i++) {
      const t = (h + i * .2) % 1;
      if (h > .3) plein(rond(71 + i * 6 + 4 * s, -86 - 42 * h * (1 - t), 2 + i % 2), '#fff4d7');
    }
    plein('M42 -75 Q75 -52 116 -75 L110 -45 Q84 -35 47 -48Z', pente(40, -74, 115, -74, '#ce884a', '#f7cb75', '#ab6539'));
    ligne('M43 -75 Q77 -52 115 -75', 8, '#ffdc97');
    ligne('M43 -65 Q70 -43 116 -65', 5, cuir);
    ligne('M77 -12 V-43', 3, '#885034');
    for (let i = 0; i < 3; i++) for (const d of [-1, 1]) boule(77 + 6 * d, -23 - 9 * i, 4, 8, '#ab5d28', d * .72);
    boule(49, -72, 10, 10, l.teint);
    bras(l, -1, -28, -81, x, y);
  }
  function alchimiste(l, s, c) {
    const x = 60 + 6 * c, y = -92 + 4 * s;
    bras(l, 1, 44, -80, x - 6, y + 9, true);
    buste(l, c < -.9 ? 'content' : 'ouverts', 6 + s * 5);
    // Monture et verres distincts, à la hauteur des yeux sous la capuche.
    placer(1, -165, 6 + s * 5, 1, () => {
      ligne('M12 5 H20 M-11 5 L-29 0', 4, cuivre);
      for (const u of [1, 32]) {
        plein(rond(u, 5, 13), '#84fbfa', .2);
        ligne(rond(u, 5, 13), 3.5, or);
        ligne('M' + (u - 9) + ' 4 q1 -6 6 -7', 3, '#fff8d5');
      }
    });
    const halo = degrade(g.createRadialGradient(x, y - 16, 0, x, y - 16, 75), ['#b2fffbdd', '#5bf3ef55', '#0bffff00']);
    plein(rond(x, y - 16, 75), halo);
    placer(x, y, s * 14, 1, () => {
      const verre = 'M-10 -52 H10 V-32 C10 -20 32 -17 32 5 Q31 34 0 34 Q-32 34 -32 5 C-32 -17 -10 -21 -10 -32Z';
      plein(verre, pente(-32, 0, 32, 0, '#ddfcff', '#509ebaaa', '#9ff2ffcc', '#316e8a'));
      g.save(); g.clip(chem(verre));
      g.rotate(-s * .28);
      plein('M-36 0 Q-16 -17 0 -7 T36 -9 V38 H-36Z', pente(0, -10, 1, 34, '#ceff89', '#24e5cd', '#0378a4'));
      for (const [u, v] of [[-8, 8], [11, 15], [2, -15]]) plein(rond(u, v + 5 * c, 4), '#f3ffd9');
      g.restore();
      ligne('M-23 5 q0 -11 9 -15', 5, '#ffffff');
      plein(rr(-15, -54, 30, 10), pente(-15, -53, 14, -53, cuivre, '#ffefac', cuivre));
    });
    for (let i = 0; i < 3; i++) {
      const t = (Math.atan2(s, c) / (Math.PI * 2) + 1 + i / 3) % 1;
      etoile(x + 13 + 19 * Math.sin(t * 7), y - 58 - t * 80, 5 + 6 * Math.sin(Math.PI * t), i === 1 ? '#fff99c' : '#89fffd');
    }
    bras(l, -1, -10, -70, x - 19, y + 14);
  }
  function astronome(l, s, c) {
    const angle = -25 + 10 * c;
    buste(l, 'ouverts', -8);
    pan('M-51 -194 Q-45 -247 -83 -263 Q-8 -270 34 -200Z', l.tun, -51, -247, 86);
    boule(-79, -263, 9, 9, or);
    boule(-9, -192, 69, 13, l.tun, -.1);
    ligne('M-50 -202 Q-12 -201 28 -211', 6, or);
    for (const [x, y, r] of [[-44, -242, 7], [-22, -225, 11], [-28, -67, 7], [8, -56, 6], [28, -65, 5]]) etoile(x, y, r, '#ffeb8a');
    const main = d => [36 + d * Math.cos(angle * Math.PI / 180), -165 + d * Math.sin(angle * Math.PI / 180) + 8];
    bras(l, 1, 102, -107, ...main(62), true);
    placer(36, -165, angle, 1, () => {
      for (const [x, r] of [[0, 9], [30, 13], [66, 18]]) {
        plein(rr(x, -r, 43, 2 * r, 3), pente(0, -r, 0, r, '#743624', '#ffe69a', '#ca7435', '#46253d'));
        plein(rr(x, -r - 3, 10, 2 * r + 6, 3), metal(x, -r, 13));
      }
      boule(108, 0, 10, 20, or); boule(111, 0, 7, 16, '#3152b9');
      ligne('M110 -11 q-4 3 -3 10', 3, '#deffff');
      etoile(115, -10, 6 + s * 4, '#ffffff');
    });
    boule(...main(62), 11, 11, l.teint);
    bras(l, -1, 6, -105, ...main(18));
  }
  function artisanVillage(type, f = 0) {
    const l = artisans[type], phase = (f % 8) * Math.PI / 4;
    return image('artisan|' + type + '|' + f, 420, 320, 170, 290, () => {
      ombre(9, -1, 61, 17, .36);
      jambe(l, 15, 5, 2); jambe(l, -15, -4, 0);
      ({ moulin: meunier, laboratoire: alchimiste, observatoire: astronome })[type](l, Math.sin(phase), Math.cos(phase));
    });
  }
  return { figurineVillage, teteVillage, artisanVillage };
})();
