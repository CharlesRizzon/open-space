'use strict';
// L’origine est aux pieds du villageois. Les mesures de l’atelier sont en pixels avant projection.
function atelierVillage(m, avancement, niveau = 0) {
  const max = { bois: 6, forge: 4, copie: 8, peche: 4, crieur: 6 }[m] || 0;
  const total = avancement?.total || 0, places = Math.min(max, total || (max === 8 ? 4 : 3));
  const faits = total ? Math.min(places, Math.round(places * avancement.fait / total)) : Math.ceil(places / 3);
  const rang = m === 'libre' ? 0 : niveau >= 2 ? 2 : niveau >= 1 ? 1 : 0;
  return image(`atelierVillage|${m}|${faits}/${places}|${rang}`, 400, 324, 100, 260, () => {
    const chene = ['#ffc477', '#ae623c', '#6a3d38'], sombre = ['#af6947', '#764135', '#452e34'];
    const royal = rang === 2, azur = ['#75c1ef', '#305ca3', '#183064'];
    const cuivre = royal ? ['#fff8ad', '#ffc63e', '#b26a26'] : ['#ffda88', '#df8149', '#883e37'], pierre = ['#d7d2c5', '#948c8b', '#575668'];
    const fer = ['#d5e7ee', '#657389', '#384157'], canard = ['#84d5bd', '#247f83', '#214964'];
    const ici = (x, y, f) => { g.save(); g.translate(x, y); f(); g.restore(); };
    const bloc = (x, X, y, Y, z, Z, teinte, r = 1) => boite(x / U, X / U, y / U, Y / U, z / U, Z / U, ...teinte, r);
    const pan = (pts, k) => face(pts.map(([x, y, z]) => [x / U, y / U, z / U]), k, .6);
    const mur = (cote, x, y, z, f) => plan(cote, x / U, y / U, z / U, f);
    const ombrer = (x, y, a, b) => {
      plein(rond(x + a * .1, y + 4, a, b), '#153553', .16);
      plein(rond(x, y, a * .79, b * .7), '#132540', .25);
    };
    function touffe(x, y, s = 1) {
      ici(x, y, () => {
        g.scale(s, s); ombrer(0, 0, 17, 5);
        plein('M-3 2 L-19 -16 L-7 -10 L-8 -28 L4 -9 L15 -18 L8 0Z', '#387858');
        plein('M-3 2 L-18 -16 L-9 -12Z M-1 1 L-8 -28 L1 -15Z M0 2 L15 -18 L7 0Z', '#aed15d');
      });
    }
    function roche(x, y, s) {
      ici(x, y, () => {
        g.scale(s, s); ombrer(0, 0, 24, 8);
        plein('M-22 -8 L-13 -21 L4 -23 L18 -16 L22 -2 L10 7 L-10 4Z', '#647386');
        plein('M-22 -8 L-13 -21 L4 -23 L18 -16 L-1 -9Z', '#d2d3bb');
        plein('M-22 -8 L-1 -9 L10 7 L-10 4Z', '#a5b0a7');
      });
    }
    function souche(x, y, r, h) {
      ici(x, y, () => {
        ombrer(0, 2, r * 1.2, r * .44);
        g.scale(r / 32, 1);
        plein(`M-32 ${-h} H32 V0 Q0 25 -32 0Z`, '#683b33');
        plein(`M-32 ${-h} H10 L4 12 Q-20 11 -32 0Z`, '#ad6540');
        for (const u of [-25, -12, 4, 17, 26]) ligne(`M${u} ${-h + 8} l-2 ${h - 9}`, 3, '#744234');
        plein(rond(0, -h, 32, 13), '#efad60'); plein(rond(-1, -h, 28, 11), '#ffda91');
        ligne(rond(0, -h, 18, 7), 2, '#c47c3f'); ligne(rond(0, -h, 8, 3), 2, '#c47c3f');
      });
    }
    // Motif des guildes, embossé dans le cuivre puis serti d’un saphir.
    function insigne(x, y, taille = 1) {
      ici(x, y, () => {
        g.scale(taille, taille);
        plein('M0 -23 L20 0 L0 23 L-20 0Z', cuivre[2]);
        plein('M0 -23 L20 0 H-20Z', cuivre[0]);
        plein('M0 -17 L15 0 L0 17 L-15 0Z', cuivre[1]);
        plein('M0 -12 L10 0 L0 12 L-10 0Z', royal ? azur[1] : '#573637');
        plein('M0 -12 V0 H-10Z', royal ? '#c1faff' : '#ffc885');
      });
    }
    // Deux versants de tuiles dont chaque rang laisse une fine ombre sur le suivant.
    function toit(a, b, h, pente, tuiles) {
      if (royal) tuiles = ['#31599c', '#4879bc', '#23438c', '#172648'];
      pan([[-a, b, h], [0, b, h + pente], [a, b, h]], '#edb76b');
      pan([[-a, b, h], [0, b, h + pente - 14], [a, b, h]], '#994d34');
      bloc(-a, a, b, b + 3, h - 7, h, sombre);
      for (const sens of [-1, 1]) {
        const altitude = x => h + pente * (1 - x / a);
        for (let i = 4; i > 0; i--) {
          const u = (i - 1) * a / 4, v = i * a / 4;
          pan([[sens * u, -b, altitude(u)], [sens * v, -b, altitude(v)], [sens * v, b + 3, altitude(v)], [sens * u, b + 3, altitude(u)]], tuiles[3]);
          for (let j = -b - 12 * (i % 2); j < b; j += 25) {
            const y = Math.max(-b, j), Y = Math.min(j + 25, b + 2);
            const c = tuiles[(i + Math.floor((j + b + 20) / 25)) % 3];
            pan([[sens * u, y, altitude(u)], [sens * v, y, altitude(v) + 2], [sens * v, Y, altitude(v) + 2], [sens * u, Y, altitude(u)]], sens === 1 ? c : melange(c, '#ffefac', .3));
          }
        }
        pan([[0, b + 3, h + pente + 3], [sens * a, b + 3, h + 3], [sens * a, b + 3, h - 5], [0, b + 3, h + pente - 5]], royal ? '#ffda54' : '#ffd78c');
      }
      bloc(-5, 5, -b, b + 5, h + pente - 3, h + pente + 5, cuivre);
      if (rang) {
        bloc(-a, a, b + 1, b + 5, h - 6, h, cuivre);
        mur('X', 0, b + 6, h + pente * .43, () => insigne(0, 0, pente / 59));
      }
    }
    function bois() {
      ombrer(155, 6, 105, 34); touffe(182, -21); roche(202, -16, .66);
      plein('M94 10 L113 -32 L110 -177 L151 -177 L157 -22 L176 8 L145 3 L132 20Z', '#73432e');
      plein('M94 10 L113 -32 L110 -177 L136 -177 L130 -35 L132 20 L117 5Z', '#bc703b');
      plein('M94 10 L113 -32 L110 -146 L117 -145 L121 -42Z', '#efab56');
      plein('M132 20 L145 -31 L141 -102 L151 -140 L157 -22 L176 8 L145 3Z', '#543635');
      const entaille = 124 + 21 * faits / places;
      plein(`M111 -112 L${entaille} -91 L111 -76Z`, '#ffda90');
      plein(`M111 -112 L${entaille} -91 L111 -94Z`, '#92512d');
      for (const [x, y, a, h] of [[137, -131, 84, 79], [133, -164, 71, 66], [132, -198, 53, 56]]) {
        ici(x, y, () => {
          g.scale(a / 84, h / 79);
          plein('M-83 -3 L-45 21 L13 29 L68 13 L84 -4 L-8 -79Z', '#184f48');
          plein('M-83 -3 L-37 -29 L-8 -79 L-16 -23 L-45 18Z', '#a3c95d');
          plein('M-83 -3 L-45 18 L-16 -23 L-62 1Z', '#74a654');
          plein('M-45 18 L-8 -79 L13 24 L-12 11Z', '#438f5c');
          plein('M-45 18 L-8 -79 L-17 -9Z', '#70b455');
          plein('M13 24 L-8 -79 L32 -29 L68 13 L36 9Z', '#297361');
          plein('M68 13 L32 -29 L84 -4Z', '#215d57');
        });
      }
      touffe(110, 27, .7); roche(85, 23, .62);
      ombrer(227, 25, 60, 19);
      if (rang) ici(230, 2, () => {
        // Abri à bûches, ouvert du côté où le bûcheron vient empiler le bois.
        bloc(-46, 46, -23, -17, 0, 96, sombre);
        for (const x of [-47, 38]) for (const y of [-23, 16]) {
          bloc(x, x + 9, y, y + 9, -3, 92, royal ? azur : chene);
          bloc(x - 1, x + 10, y - 1, y + 10, 64, 74, cuivre);
        }
        toit(52, 27, 92, 40, ['#ab4b34', '#e26a3d', '#cd5134', '#642f32']);
      });
      for (let i = 0; i < places; i++) {
        const r = i < 3 ? 0 : i < 5 ? 1 : 2;
        ici(186 + r * 17 + (i - [0, 3, 5][r]) * 33, 25 - r * 28, () => {
          if (i >= faits) { plein(rond(0, -10, 14, 16), '#2c4955', .23); return; }
          plein('M-8 -24 L25 -42 Q51 -46 48 -13 L10 4Z', '#754238');
          plein('M-8 -24 L25 -42 Q43 -46 46 -32 L9 -17Z', '#bf7040');
          ligne('M4 -24 L32 -39', 3, '#ec9b4c');
          plein(rond(0, -10, 15, 17), '#f9ce87'); ligne(rond(0, -10, 9, 10), 3, '#cc8546'); plein(rond(1, -10, 3), '#c7783c');
        });
      }
    }
    function forge() {
      ombrer(196, 16, 93, 36);
      ici(217, -14, () => {
        bloc(-62, 62, -27, 27, 0, 126, pierre, 3);
        for (let i = 0; i < 6; i++) {
          const z = i * 21;
          for (let j = -62 - i % 2 * 19; j < 62; j += 41) {
            const a = Math.max(j, -62), b = Math.min(j + 41, 62);
            bloc(a, b, 27, 30, z, z + 21, [pierre[0], (j + i) % 3 ? '#c1b09c' : '#dfc8a9', pierre[2]], 2);
          }
          bloc(62, 65, -27, 27, z, z + 21, pierre, 3);
        }
        bloc(-65, 65, -30, 30, 124, 134, rang ? cuivre : sombre);
        pan([[-65, 30, 134], [65, 30, 134], [26, 18, 166], [-26, 18, 166]], royal ? azur[1] : '#c57044');
        pan([[65, 30, 134], [65, -30, 134], [26, -18, 166], [26, 18, 166]], royal ? azur[2] : '#884538');
        pan([[-65, -30, 134], [-65, 30, 134], [-26, 18, 166], [-26, -18, 166]], royal ? azur[0] : '#ffb561');
        for (let i = 0; i < 3; i++) bloc(-26, 26, -18, 18, 166 + 13 * i, 179 + 13 * i, rang && !i ? cuivre : pierre, 2);
        if (rang) {
          for (const x of [-67, 48]) {
            bloc(x, x + 18, 28, 37, 0, 125, royal ? azur : sombre);
            for (const z of [1, 58, 110]) bloc(x - 2, x + 20, 27, 39, z, z + 12, cuivre);
          }
          mur('X', 0, 29, 145, () => insigne(0, 0, 1.15));
        }
        bloc(-31, 31, -22, 22, 205, 215, cuivre, 2);
        bloc(-21, 21, -13, 13, 215, 216, ['#382c39', '#52404a', '#52404a']);
        mur('X', 0, 31, 0, () => {
          plein('M-47 0 V-62 A47 47 0 0 1 47 -62 V0Z', '#73605a');
          plein('M-38 0 V-62 A38 38 0 0 1 38 -62 V0Z', '#392837');
          plein('M-33 0 V-52 A33 33 0 0 1 33 -52 V0Z', '#832d27');
          for (let i = 0; i < 9; i++) ici(0, -62, () => {
            g.rotate((i - 4) * Math.PI / 9);
            plein('M-6 -37 L-9 -53 H9 L6 -37Z', i === 4 ? '#ffb25d' : i < 4 ? '#ffe3b1' : '#dba576');
          });
          flamme();
        });
        bloc(-48, 48, 30, 44, -6, 4, rang ? cuivre : pierre);
        for (let i = 0; i < places; i++) {
          const y = 22 - i * 13;
          mur('YR', 66, y, 83, () => {
            plein(rr(-5, -4, 10, 10), '#403d4c');
            if (i >= faits) return;
            plein('M-4 0 H4 V14 H7 V18 H4 V49 L0 57 L-4 49 V18 H-7 V14 H-4Z', '#e3ecf2');
            plein('M0 16 H4 V49 L0 57Z', '#89a4c5'); plein(rr(-7, 11, 14, 6), '#ffc972');
          });
        }
      });
      function flamme() {
        const c = g.createRadialGradient(0, -20, 1, 0, -20, 70);
        c.addColorStop(0, '#fff7b2'); c.addColorStop(.4, '#ff7514'); c.addColorStop(1, '#fd632500');
        plein(rond(0, -20, 70), c);
      }
      souche(89, 15, 33, 46);
      ici(89, 15, () => {
        bloc(-23, 23, -15, 15, 44, 49, fer);
        bloc(-12, 12, -9, 9, 48, 76, fer);
        plein('M-49 -91 H53 L22 -69 L14 -63 H-18 L-36 -76Z', '#435268');
        plein('M-49 -91 H53 L24 -81 H-41Z', '#d5e4ed');
        plein('M-43 -82 H20 L-1 -67 L-29 -70Z', '#71879a');
        ligne('M-25 -92 L37 -101', 10, '#e44b22'); ligne('M-25 -95 L36 -104', 6, '#ffd358');
        ligne('M-19 -96 L15 -101', 3, '#fff8ac');
      });
      roche(135, 32, .54);
    }
    function copie() {
      ombrer(140, -3, 137, 54);
      ici(145, -25, () => {
        bloc(-74, 74, -53, 42, 0, 115, ['#ffe2a6', '#efd399', '#9c674b']);
        bloc(-77, 77, -56, 45, 0, 10, pierre);
        for (const x of [-74, 66]) for (const y of [-52, 37]) bloc(x, x + 10, y, y + 10, 7, 118, sombre);
        mur('X', 0, 44, 0, () => {
          plein('M-54 0 V-49 Q-54 -103 0 -103 Q54 -103 54 -49 V0Z', '#8e4834');
          plein('M-45 0 V-51 Q-45 -94 0 -94 Q45 -94 45 -51 V0Z', '#1d4358');
          for (const x of [-23, 0, 23]) plein(rr(x - 6, -78, 12, 35, 6), '#ffe18a');
        });
        if (rang) {
          for (const x of [-71, 51]) {
            bloc(x, x + 20, 39, 50, 8, 105, royal ? azur : chene);
            for (const z of [8, 84]) bloc(x - 2, x + 22, 38, 51, z, z + 14, cuivre);
          }
          mur('X', 0, 48, 63, () => {
            ligne('M-51 26 V-3 A51 43 0 0 1 51 -3 V26', 7, cuivre[0]);
            ligne('M-48 24 V-3 A48 39 0 0 1 48 -3 V24', 4, cuivre[1]);
          });
        }
        bloc(-78, 78, -55, 45, 104, 119, sombre);
        toit(88, 59, 120, 68, ['#c45439', '#e67943', '#dc6635', '#863e35']);
        mur('YR', 76, 35, 12, () => {
          plein(rr(0, -89, 84, 89), '#402f3a');
          for (let i = 0; i < faits; i++) {
            const x = 5 + i % 4 * 19, y = -5 - 42 * Math.floor(i / 4), h = 30 + i * 7 % 8;
            plein(rr(x, y - h, 16, h, 2), ['#de5d44', '#e9a43c', '#43ada3', '#557aba'][i * 3 % 4]);
            for (const b of [y - 6, y - h + 4]) plein(rr(x, b, 15, 3, 1), '#ffdf86');
          }
          for (const y of [-44, -3]) plein(rr(-2, y, 88, 6, 1), '#e59b56');
        });
      });
      ici(71, 3, () => {
        bloc(-26, 26, -18, 18, 0, 8, chene);
        bloc(-10, 10, -10, 10, 7, 81, sombre);
        bloc(-14, 14, -14, 14, 28, 36, cuivre);
        plein('M-48 -69 L31 -117 L54 -92 L51 -79 L-27 -39 L-48 -58Z', '#8f4833');
        plein('M-48 -69 L31 -117 L54 -92 L-27 -51Z', '#e6a459');
        plein('M-43 -79 Q-23 -105 1 -101 Q15 -123 35 -122 L49 -99 Q25 -97 15 -79 Q-6 -83 -26 -57Z', '#fff1c8');
        plein('M1 -101 L15 -79 L5 -83 L-3 -101Z', '#deaf66');
        ligne('M-29 -83 L-16 -92 M-23 -77 L-9 -87 M15 -104 L31 -114 M19 -98 L34 -107', 3, '#936345');
        plein('M-12 -67 L-7 -71 L-2 -51 L-9 -55 L-12 -48Z', '#d03b34');
      });
      touffe(238, 20, .8);
    }
    function peche() {
      const rive = chemin([[57, -4], [83, -47], [157, -79], [232, -68], [290, -35], [297, -4], [262, 31], [201, 53], [124, 45], [83, 25]], 25);
      g.save(); g.translate(0, 7); plein(rive, '#698244'); g.restore();
      const eau = g.createLinearGradient(170, -74, 190, 52);
      eau.addColorStop(0, '#2f7781'); eau.addColorStop(.54, '#3da6b6'); eau.addColorStop(1, '#82dcbd');
      plein(rive, eau); ligne(rive, 6, '#b8cc76');
      g.save(); g.clip(rive);
      plein('M62 -67 L229 -78 L112 -15 L235 -44 L105 15 L169 14 L60 42Z', '#20557b', .35);
      for (const [x, y, r] of [[158, -16, 23], [158, -16, 35], [205, 18, 17], [125, -42, 12]]) ligne(rond(x, y, r, r * .27), 2.8, '#b8f4e3');
      for (const [x, y] of [[217, -22], [210, -37], [233, -8], [134, 27]]) ici(x, y, () => {
        plein('M-10 -2 L-2 0 L-11 0 Q-8 9 10 3 Q19 -3 5 -6 Q-9 -8 -10 -2Z', '#6db354');
        plein(rond(0, -4, 6, 3), '#fdeeac');
      });
      g.restore();
      if (rang) ici(202, -48, () => {
        // La barque est amarrée derrière le bouchon et la ligne de pêche.
        plein(rond(0, 4, 56, 10), '#173e62', .36);
        plein('M-53 -20 L-35 2 L7 6 L46 -3 L56 -21 L12 -11Z', royal ? azur[2] : sombre[2]);
        plein('M-53 -20 L-35 2 L7 6 L12 -11Z', royal ? azur[1] : chene[1]);
        plein('M-53 -20 Q-17 -38 56 -21 L12 -11Z', sombre[2]);
        ligne('M-53 -20 L12 -11 L56 -21', 6, cuivre[0]);
        ligne('M0 -19 V-123', 6, chene[1]);
        plein('M-3 -116 Q-41 -78 -40 -37 L-3 -43Z', royal ? azur[1] : '#e67542');
        plein('M-3 -116 Q-29 -76 -26 -41 L-40 -37 Q-41 -78 -3 -116Z', royal ? azur[0] : '#ffbb72');
        plein('M4 -99 L46 -39 L4 -43Z', '#fff2bb');
        if (royal) insigne(-17, -63, .58);
        plein('M0 -128 L42 -116 L0 -107Z', cuivre[1]);
      });
      for (const [x, y, h, d] of [[240, -40, 60, -8], [250, -35, 78, 2], [257, -31, 51, 10], [270, -29, 66, 12]]) {
        ligne(`M${x} ${y} l${d} ${-h}`, 4, '#607f38');
        ligne(`M${x + d} ${y - h} l${d / 4} -15`, 9, '#99543c');
      }
      touffe(260, -22, 1.2); roche(276, -17, .8); roche(263, -5, .45); touffe(214, 47, .54);
      ici(18, 2, () => {
        for (const y of [-42, 38]) for (const x of [-43, 42]) bloc(x - 5, x + 5, y - 5, y + 5, -12, 1, sombre);
        for (let i = 0; i < 6; i++) bloc(-53 + i * 18, -36 + i * 18, -46, 46, -6, 1, i % 3 ? chene : ['#df9f60', '#b76f44', '#764335']);
      });
      ici(-57, 14, () => {
        ombrer(1, 0, 34, 13);
        plein('M-25 -37 L-22 -4 Q0 9 22 -4 L25 -37Z', '#b3693d');
        plein('M-25 -37 L-22 -4 Q-14 3 2 2 L5 -28Z', '#e69a4c');
        plein(rond(0, -36, 25, 10), '#593638'); ligne(rond(0, -36, 25, 10), 5, '#ffc477');
        for (const y of [-8, -24]) ligne(`M-23 ${y} q23 12 46 0`, 4, '#6d4938');
        for (let i = 0; i < faits; i++) ici(-17 + i * 11, -34, () => {
          g.rotate((i - 1) * .28);
          plein('M0 0 Q-14 -11 0 -27 L-8 -38 L0 -34 L8 -38 L2 -26 Q12 -12 0 0Z', '#c4f4ef');
          plein('M0 0 Q11 -11 2 -26 L8 -38 L0 -34Z', '#478ba0');
          plein(rond(-3, -9, 2), '#203957');
        });
      });
    }
    function crieur() {
      ombrer(184, -6, 98, 42);
      ici(186, -12, () => {
        for (const x of [-75, 63]) {
          bloc(x, x + 13, -8, 8, 0, 159, chene);
          bloc(x - 4, x + 17, -12, 12, 0, 17, pierre);
          bloc(x - 1, x + 14, -9, 9, 36, 43, cuivre);
        }
        bloc(-65, 65, -5, 6, 57, 152, sombre);
        for (let i = 0; i < 4; i++) bloc(-63, 63, 6, 9, 59 + 23 * i, 81 + 23 * i, chene);
        mur('X', 0, 10, 0, () => {
          for (let i = 0; i < places; i++) ici(-39 + i % 3 * 39, -125 + Math.floor(i / 3) * 40, () => {
            g.rotate(i % 2 ? -.06 : .05);
            plein(rr(-15, -16, 32, 35, 2), '#5f3333', .54);
            if (i >= faits) return;
            plein(rr(-17, -18, 32, 34, 2), '#fff2ca');
            ligne('M-10 -9 H8 M-10 -2 H4 M-10 5 H-3', 2.6, '#ab7b52');
            plein(rond(9, 10, 6), '#d34430'); plein(rond(0, -16, 3), '#f9bc42');
          });
        });
        bloc(-78, 78, -11, 12, 50, 58, rang ? cuivre : sombre);
        if (rang) {
          // La cloche du crieur est suspendue à la potence, à droite du panneau.
          bloc(70, 116, -6, 4, 137, 148, chene);
          mur('X', 103, 5, 138, () => {
            ligne('M0 0 V18', 6, cuivre[2]);
            plein(rond(0, 60, 7), '#55363c');
            plein('M-25 57 Q-14 49 -16 29 A16 16 0 0 1 16 29 Q14 49 25 57Z', cuivre[1]);
            plein('M-25 57 Q-14 49 -16 29 Q-14 16 -1 14 L-6 54Z', cuivre[0]);
            ligne('M-24 57 H24', 6, cuivre[2]);
          });
          mur('X', 0, 13, 49, () => {
            plein('M-44 0 H44 L34 23 L0 36 L-34 23Z', royal ? azur[1] : '#a83229');
            ligne('M-42 2 L-32 21 L0 33 L32 21 L42 2', 4, cuivre[0]);
            insigne(0, 14, .56);
          });
        }
        toit(87, 28, 156, 61, ['#268081', '#429794', '#327483', '#214964']);
      });
      touffe(234, 28); roche(84, 7, .65);
      ici(0, -4, () => {
        ombrer(5, 6, 82, 34);
        bloc(-46, 46, -39, 39, 0, 15, sombre);
        for (let i = 0; i < 5; i++) bloc(-49 + i * 20, -30 + i * 20, -43, 43, 15, 20, chene);
        bloc(-13, 13, 39, 44, -2, 15, royal ? azur : canard);
        mur('X', 0, 44, 7, () => plein('M0 -7 L6 0 L0 7 L-6 0Z', '#ffdb71'));
      });
    }
    function libre() {
      souche(61, 2, 34, 42);
      ligne('M26 -129 L72 -52', 10, '#7f4435'); ligne('M24 -130 L68 -54', 5, '#e99e54');
      plein('M58 -71 L76 -81 L91 -60 L62 -42 L50 -58Z', '#4b5a72');
      plein('M58 -71 L76 -81 L86 -66 L55 -52 L50 -58Z', '#91abbd');
      plein('M55 -52 L86 -66 L91 -60 L62 -42Z', '#deeff4');
      touffe(112, 14, .8); roche(98, 20, .46);
    }
    ({ bois, forge, copie, peche, crieur, libre }[m] || libre)();
  });
}

// Les objets du panier gardent leurs couleurs à la tombée du jour, comme les autres éléments du jeu.
function butinVillage(type) {
  return image('vifButin|' + type, 96, 96, 48, 48, () => {
    const relief = (x, y, f) => { g.save(); g.translate(x, y); f(); g.restore(); };
    if (type === 'bois') {
      for (const [x, y] of [[-25, 8], [2, 22], [-12, -9]]) relief(x, y, () => {
        plein('M-8 -13 L15 -29 Q33 -32 37 -9 L8 14Z', '#70332b');
        plein('M-8 -13 L15 -29 Q30 -32 34 -19 L9 1Z', '#b95b31');
        plein('M-8 -13 L15 -29 L25 -28 L0 -10Z', '#eb9240');
        ligne('M10 5 L31 -11', 3, '#994128');
        plein(rond(0, 0, 14, 16), '#8e412a');
        plein(rond(-1, -1, 12, 14), '#ffdf8a');
        ligne(rond(-1, -1, 7, 9), 3, '#e58e40');
        plein(rond(-1, -1, 2.6, 4), '#a85a30');
      });
    } else if (type === 'fer') {
      // Lingots biseautés, deux en bas et un posé en travers du joint.
      for (const [x, y] of [[-12, 3], [12, 16], [0, -11]]) relief(x, y, () => {
        plein('M-28 9 L-24 -7 L6 -24 L24 -15 L28 1 L-5 20Z', '#344267');
        plein('M-23 -7 L6 -23 L24 -15 L-6 2Z', '#e4f6ff');
        plein('M-23 -7 L-6 2 L-5 18 L-27 8Z', '#9bbed6');
        plein('M-6 2 L24 -15 L28 0 L-5 18Z', '#617fa2');
        plein('M-6 2 L24 -15 L25 -11 L-5 6Z', '#c1dcf3');
        plein('M-10 -1 L-4 -17 L6 -23 L0 -5Z', '#ffffff');
        plein('M7 -6 L5 11 L12 7 L14 -9Z', '#82a6c8');
      });
    } else if (type === 'savoir') {
      plein('M-35 -5 L8 -26 L37 -5 L37 15 L-7 39 L-35 20Z', '#243062');
      plein('M-31 -5 L-7 12 L34 -9 V10 L-7 33 L-31 16Z', '#ffedb5');
      plein('M-31 -5 L-7 12 V33 L-31 16Z', '#d99956');
      ligne('M-4 26 L31 8', 2, '#c7814b');
      plein('M10 16 L20 11 V32 L15 29 L10 38Z', '#eb4c39');
      plein('M-35 -16 L8 -39 L38 -17 V-10 L-7 15 L-35 -4Z', '#213e91');
      plein('M-35 -16 L8 -39 L38 -17 L-7 8Z', '#447ed8');
      plein('M-35 -16 L-7 8 V38 L-35 20Z', '#2f56ae');
      plein('M-35 -16 L8 -39 L15 -34 L-28 -10Z', '#6dbbfa');
      for (const x of [-30, -16]) plein(`M${x} ${(x + 35) * .85 - 16} l5 4 v29 l-5 -3Z`, '#ffcd5b');
      plein('M1 -30 L6 -20 L21 -17 L7 -12 L3 -3 L-3 -13 L-17 -16 L-3 -21Z', '#ffe879');
      plein('M1 -22 L8 -17 L2 -13 L-5 -17Z', '#f69137');
    } else if (type === 'vivres') {
      plein('M-14 -7 Q-13 -21 0 -29 L9 -11 L26 2 L24 19 L3 15Z', '#ee6942');
      plein('M5 -1 Q21 -30 38 -34 L34 -14 L40 2 Q25 -4 17 2Z', '#ce503a');
      plein('M12 -5 Q24 -27 38 -34 L34 -20Z', '#ffa350');
      plein('M-39 24 Q-29 -14 -3 -12 L24 -5 Q5 29 -15 31 Q-31 34 -39 24Z', '#175382');
      plein('M-39 24 Q-26 -21 20 -6 Q-9 10 -16 25Z', '#37bad0');
      plein('M-36 25 Q-1 18 21 -5 Q-2 41 -36 25Z', '#c8f5e1');
      plein('M-33 10 Q-20 -17 11 -10 Q-19 -5 -33 17Z', '#8be9f0');
      plein('M-9 10 L9 7 L2 21Z', '#ffab53');
      ligne('M-19 2 Q-6 13 -15 24', 3, '#238bb0');
      plein(rond(-25, 14, 7), '#fff4bd'); plein(rond(-26, 14, 4), '#182f52'); plein(rond(-27, 12, 1.6), '#ffffff');
    } else if (type === 'influence') {
      for (const sens of [-1, 1]) {
        g.save(); g.scale(sens, 1);
        plein('M2 9 L27 4 L36 34 L24 31 L18 40Z', '#1d427c');
        plein('M2 9 L11 8 L24 31 L18 40Z', '#4b83ce');
        ligne('M24 13 L29 28', 3, '#ffc95d');
        g.restore();
      }
      relief(0, -6, () => {
        for (let i = 0; i < 12; i++) {
          g.rotate(Math.PI / 6);
          plein(rond(0, -25, 12, 9), '#9e2939');
        }
        plein(rond(-1, -2, 31), '#f2523a');
        plein(rond(0, 0, 25), '#9c2134');
        plein(rond(1, 2, 23), '#d42c36');
        ligne('M-26 -11 Q-19 -30 1 -28', 4, '#ff9972');
        plein('M-16 -9 L-6 -2 L0 -17 L6 -2 L16 -9 L12 8 H-12Z', '#ffe481');
        plein('M-16 -9 L-4 3 L16 -9 L12 8 H-12Z', '#ffb338');
        plein(rr(-12, 10, 24, 5, 2), '#ffe281');
      });
    }
  });
}
