'use strict';
// ---------- Boules de papier ----------
// Un agent qui parle à un collègue lui lance une boule de papier : il la froisse, vise, et elle rebondit sur la tête de l'autre avant de rouler par terre.
// Les vrais messages viennent du moteur (paroles.rs) ; un sous-agent qui arrive reçoit aussi la sienne, avec sa mission. Pour voir : ?demo=papier. Rien si Windows demande moins d'animations.
const VISE = 450, SONNE = 700, CHUTE = 1000, PAR_TERRE = 6000, DISPARAIT = 600, PERIME = 30000; // en ms
let jets = []; const dits = new Map(); // jets : { de, a, t, t0 }, t0 au départ du geste ; dits : ce qui est déjà lancé, de|a|t et de|a -> heure
function lancer(de, a, t) {
  const now = heure(); for (const [k, v] of dits) if (now - v > 2 * PERIME) dits.delete(k);
  if (CALME || SERIEUX || now - t > PERIME || dits.has(`${de}|${a}|${t}`) || jets.length > 11) return;
  dits.set(`${de}|${a}|${t}`, now); dits.set(`${de}|${a}`, now); jets.push({ de, a, t, t0: null });
}
const discuter = paroles => { for (const p of paroles || []) { if (missions.get(p.a) > p.t - PERIME / 2) continue; lancer(p.de, p.a, p.t); } }; // sa mission vient de lui être lancée : pas deux fois
const missions = new Map(), confier = (de, a) => { const now = heure(); for (const [k, v] of missions) if (now - v > 2 * PERIME) missions.delete(k); if (!de || now - (dits.get(`${de}|${a}`) ?? -1e12) < PERIME) return; missions.set(a, now); lancer(de, a, now); };

const age = j => j.t0 === null ? -1 : vrai - j.t0, enVol = () => jets.some(j => j.t0 !== null && age(j) < j.touche + CHUTE);
const acteur = id => JEU ? acteurJeu(id) : persos.get(id);
const teteDe = p => { const [x, y] = sommet(p); return [x, y + look(p.d).haut * .96 + 8]; }; // en pixels de base, le centre de la tête
const mainDe = (p, leve) => { const [x, y] = teteDe(p), s = p.auBureau && p.but.mi ? -1 : 1; return p.auBureau ? [x + s * (leve ? 100 : 76), y + (leve ? -8 : -56)] : [x + 58, y + (leve ? 20 : -30)]; };
function parTerre(q) { // une place libre au sol, à côté de lui
  const mi = !!q.but?.mi, dans = (x, y, b, e = .12) => x > b[0] - e && x < b[1] + e && y > b[2] - e && y < b[3] + e;
  const libre = ([x, y]) => x > .2 && y > .2 && x < NX - .2 && y < NY - .2 && !meubles.some(m => dans(x, y, m.b)) && !bureaux.some(b => dans(x, y, b.mi ? [b.x + .62, b.x + 1.42, b.y - 1, b.y + 1.18] : [b.x - 1, b.x + 1.18, b.y + .62, b.y + 1.42]));
  const l = [[.85, -.5], [1.05, -.2], [.8, .5], [.5, .85], [-.85, .6]].map(([a, b]) => mi ? [q.x + b, q.y + a] : [q.x + a, q.y + b]); return l.find(libre) || l[0];
}
function jouerPapiers() { // à chaque image : ceux qui peuvent partir partent, les vieux disparaissent
  if (!jets.length) return; const pret = p => p && !p.part && p.but && !bouge(p) && p.pose >= FONDU, now = heure();
  jets = jets.filter(j => j.t0 === null ? now - j.t < PERIME : age(j) < j.touche + CHUTE + PAR_TERRE + DISPARAIT);
  for (const j of jets) {
    const p = acteur(j.de), q = acteur(j.a);
    if (j.t0 === null) {
      if (tr || !pret(p) || !pret(q) || jets.some(o => o.t0 !== null && age(o) < o.touche + SONNE && (o.de === j.de || o.a === j.de || o.de === j.a))) continue; // chacun son tour
      const [x, y] = teteDe(p), [u, v] = teteDe(q); j.t0 = vrai; j.loin = Math.hypot(u - x, v - y); j.touche = VISE + Math.max(480, Math.min(1000, 380 + j.loin * .5));
    }
    if (age(j) < j.touche) { if (p) j.main = mainDe(p, age(j) < VISE); if (q) { const [x, y] = teteDe(q); j.but = [x, y - 66]; j.sol = JEU ? [0, 0] : parTerre(q); j.pied = JEU ? [q.x + 125, q.y + 34] : pos(...j.sol); } } // il bouge : elle le suit
  }
}
const oublierPapiers = () => { jets = jets.filter(j => j.t0 === null); }; // la pièce a changé : celles qui traînent n'y sont plus à leur place
// Ce que fait un agent à cause d'une boule : 'vise', 'lance' ou 'touche'. secousse : de combien il tremble quand il la reçoit.
function gesteDe(id) { for (const j of jets) { const u = age(j); if (u < 0) continue; if (j.de === id && u < VISE + 350) return u < VISE ? 'vise' : 'lance'; if (j.a === id && u >= j.touche && u < j.touche + SONNE) return 'touche'; } return ''; }
function secousse(id) { for (const j of jets) { const u = age(j) - j.touche; if (j.a === id && u >= 0 && u < SONNE) return Math.sin(u / 32) * 10 * (1 - u / SONNE); } return 0; }

// « vif » : la lumière de l'heure ne les assombrit pas, voir LUMINEUX.
const papier = (r, n = 3) => image(`vifpapier|${r}|${n}`, 70, 70, 35, 35, () => { // r : 0 à 5, un sixième de tour ; n : 1 à 3, sa taille pendant qu'il la froisse
  g.rotate(r * Math.PI / 3); g.scale(n / 3, n / 3); const d = 'M-20 -9 L-11 -20 L2 -17 L13 -21 L21 -8 L18 4 L22 13 L9 21 L-3 18 L-14 21 L-22 9 L-17 1Z';
  plein(d, '#4a4468', .35); g.scale(.93, .93); forme(d, '#ffffff', '#c4bfdc', -4, -4); ligne('M-11 -20 L-4 -6 L-17 1 M-4 -6 L9 -9 L13 -21 M9 -9 L18 4 L5 8 L-4 -6 M5 8 L9 21 M5 8 L-9 11 L-14 21', 1.8, '#a49dc4');
});
const paf = n => image('vifpaf' + n, 190, 150, 95, 75, () => { for (let i = 0; i < 7; i++) { const a = Math.PI * (1.02 + i * .16), r = 34 + n * 13, l = [16, 20, 11][n]; ligne(`M${Math.cos(a) * r} ${Math.sin(a) * r * .8 + 20} L${Math.cos(a) * (r + l)} ${Math.sin(a) * (r + l) * .8 + 20}`, [7, 6, 4][n], i % 2 ? '#ffffff' : JAUNE); } });

function chuteDe(j) { // du haut de la tête jusqu'au sol, en trois rebonds
  const e = Math.min(1, (age(j) - j.touche) / CHUTE), [sx, sy] = j.pied, H = sy - 16 - j.but[1], arc = q => 4 * q * (1 - q);
  const h = e < .5 ? H * (1 - (e / .5) ** 2) + 50 * arc(e / .5) : e < .8 ? H * .14 * arc((e - .5) / .3) : H * .04 * arc((e - .8) / .2);
  return { e, x: j.but[0] + (sx - j.but[0]) * (1 - (1 - e) ** 2), y: sy - 16 - h, r: Math.floor((1 - (1 - e) ** 2) * 9) % 6 };
}
function papiersAuSol(o) { // triées avec les meubles, pour passer derrière eux
  for (const j of jets) {
    const u = age(j) - j.touche; if (j.t0 === null || !(u >= CHUTE * .5)) continue; const [a, b] = j.sol, c = chuteDe(j), voile_ = 1 - Math.max(0, u - CHUTE - PAR_TERRE) / DISPARAIT;
    o.push({ b: [a - .1, a + .1, b - .1, b + .1], f: () => pose(papier(c.r), c.x, c.y, false, 0, Math.round(voile_ * 10) / 10) });
  }
}
function papiersEnLair() { // par-dessus tout, étiquettes comprises
  for (const j of jets) {
    const u = age(j); if (u < 0 || !j.main || !j.but) continue;
    if (u < VISE) pose(papier(Math.floor(u / 90) % 6, Math.min(3, 1 + Math.floor(u / 110))), ...j.main);
    else if (u < j.touche) { const e = (u - VISE) / (j.touche - VISE), [x, y] = j.main, [a, b] = j.but; pose(papier(Math.floor(u / 60) % 6), x + (a - x) * e, y + (b - y) * e - (80 + j.loin * .2) * 4 * e * (1 - e)); }
    else { const w = u - j.touche; if (w < CHUTE * .5) { const c = chuteDe(j); pose(papier(c.r), c.x, c.y); } if (w < 270) pose(paf(Math.floor(w / 90)), ...j.but); }
  }
}
