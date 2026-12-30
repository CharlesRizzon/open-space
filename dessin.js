'use strict';
// ---------- Outils de dessin ----------
// Tout est dessiné à la même échelle de base : 122 px par unité de sol. g est la toile en cours.
let g = null, OX = 0, OY = 0;
const U = 122, KX = .87, KY = .5, AX = U * KX, AY = U * KY;
const P = (x, y, z = 0) => [OX + (x - y) * AX, OY + (x + y) * AY - z * U];
const ROSE = '#ff3f9f', CYAN = '#3fdcff', AMBRE = '#ffb45e', VIOLET = '#8d6bff', VERT = '#63f2a0', JAUNE = '#ffd75a', ORANGE = '#ff7d42', NUIT = '#0b0820';
// Chaque pièce du mode Fun a son habit : ses réglages, et ses dessins quand ils remplacent ceux de Geek, qui sont ici. Les autres habits sont dans office.js, taverne.js, station.js, jardin.js, ile.js, usine.js, labo.js et planque.js.
// tete, teteDos, auPoste, etabli, manie : des gens et leur métier à la place des robots et de leur PC, voir gens.js. page : 'claire' ou rien. claire : la pièce est claire, sans halo au sol. sobre : ni « Zzz » ni gestes de joueur. nuit, jour : la teinte que prend la pièce à cette heure, et sa force. ciel : le fond autour, au milieu puis au bord, voir `selon`.
const HABITS = { geek: { ombre: ['#0a0720', 1], nuit: ['#cfdcff', 0], jour: ['#cfdcff', .1], ciel: [['#17123a', '#54305e', '#3f5296'], ['#06050f', '#1f1030', '#1b2452']], fumee: '#8d84bd', vapeur: 'rgba(255,255,255,.62)', absent: 'AFK', coiffes: ['antenne', 'chat', 'lapin', 'antennes', 'ours', 'casquette', 'bonnet', 'casque', 'crete'],
  horloge: { z: 3.03, genre: 'neon', r: 12, boitier: ['#5a469c', '#8d75d8', '#2c2258'], ecran: '#0c0a24', chiffre: '#3fdcff', date: '#ff9fd0' } } };
let HABIT = HABITS.geek, CLAIR = false; // CLAIR : la page est claire
const hash = s => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); h ^= h >>> 15; h = Math.imul(h, 2246822519); return (h ^ h >>> 13) >>> 0; };
const rvb = c => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16));
const melange = (a, b, t) => { const A = rvb(a), B = rvb(b); return '#' + A.map((v, i) => Math.round(v + (B[i] - v) * t).toString(16).padStart(2, '0')).join(''); };
// ---------- Jour et nuit ----------
// En mode Fun, la lumière suit le soleil : sa hauteur à cette date et à cette heure, vue du milieu de la France, donc plus longtemps l'été que l'hiver.
// jour : 0 la nuit, 1 en plein jour. dore : 1 quand le soleil touche l'horizon. Par paliers, pour ne redessiner la pièce que lorsque ça se voit.
function lumiere(t) {
  const d = new Date(t), an = d.getFullYear(), rad = Math.PI / 180, ete = (new Date(an, 0, 1).getTimezoneOffset() - d.getTimezoneOffset()) / 60;
  const angle = (d.getHours() + d.getMinutes() / 60 - 12.85 - ete) * 15 * rad, decl = -23.44 * rad * Math.cos(2 * Math.PI * ((t - new Date(an, 0, 1)) / 864e5 + 11) / 365), lat = 46.5 * rad;
  const hauteur = Math.asin(Math.sin(lat) * Math.sin(decl) + Math.cos(lat) * Math.cos(decl) * Math.cos(angle)) / rad, doux = v => { v = Math.max(0, Math.min(1, v)); return Math.round(v * v * (3 - 2 * v) * 20) / 20; };
  const l = { jour: doux((hauteur + 6) / 16), dore: doux(1 - Math.abs(hauteur - 1) / 9), matin: angle < 0, haut: Math.round(Math.max(-.1, Math.min(1, hauteur / 25)) * 10) / 10 }; return { ...l, cle: Object.values(l).join() };
}
let LUM = { jour: 0, dore: 0, matin: false, haut: 0, cle: '' };
const selon = (nuit, dore, jour) => melange(melange(nuit, jour, LUM.jour), dore, LUM.dore); // une couleur à cette heure-ci
const voiler = (k, a) => { if (a <= 0) return; g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = 'source-atop'; g.globalAlpha = a; g.fillStyle = k; g.fillRect(0, 0, g.canvas.width, g.canvas.height); g.restore(); }; // teinte ce qui est déjà dessiné
function astres(w, h, graine, fond) { // étoiles, lune et soleil, derrière la ville ; fond : la couleur du ciel autour de la lune
  const nuit = 1 - LUM.jour, al = n => hash(graine + '*' + n) % 1000 / 1000; if (nuit > .3) for (let i = 0; i < Math.min(40, w / 16); i++) plein(rond(al(i) * w, al(i + 'y') * h * .45, 1 + al(i + 'r') * 1.2), '#ffeccb', nuit);
  if (!/lune|^est$/.test(graine)) return; const x = Math.min(w * .76, w - 40), y = h * (.86 - .6 * LUM.haut), k = selon('#ff8a4a', LUM.matin ? '#ffd08a' : '#ff9a4a', '#fff3c4');
  if (nuit > .5) { const q = nuit * 2 - 1; plein(rond(x, 46, 24), '#ffeccb', q); plein(rond(x - 11, 40, 21), fond, q); }
  if (LUM.haut > -.1) { const a = w * .3, d = g.createRadialGradient(a, y, 10, a, y, 80); d.addColorStop(0, k); d.addColorStop(1, k + '00'); g.save(); g.globalAlpha = .7; g.fillStyle = d; g.fillRect(a - 80, y - 80, 160, 160); g.restore(); plein(rond(a, y, 19), melange(k, '#ffffff', .3)); }
}
const chem = d => typeof d === 'string' ? new Path2D(d) : d;
const rr = (x, y, w, h, r = 4) => { const p = new Path2D(); p.roundRect(x, y, w, h, r); return p; };
const rond = (x, y, a, b = a, r = 0) => { const p = new Path2D(); p.ellipse(x, y, a, b, r, 0, 7); return p; };
// TON : la gamme de l'habit en cours (neons.js). Elle repeint matières et meubles, jamais les néons, les écrans ni les personnages.
let TON = null; const ton = k => TON ? TON(k) : k, sansTon = f => { const t = TON; TON = null; try { return f(); } finally { TON = t; } };
const plein = (d, k, a = 1) => { g.save(); g.globalAlpha *= a; g.fillStyle = ton(k); g.fill(chem(d)); g.restore(); };
function ligne(d, w, k) { g.save(); g.lineCap = g.lineJoin = 'round'; g.strokeStyle = ton(k); g.lineWidth = w; g.stroke(chem(d)); g.restore(); }
// aplat d'ombre, puis le même aplat clair décalé vers la lumière
function forme(d, clair, ombre, dx = -7, dy = -6, dans) {
  const p = chem(d); clair = ton(clair); ombre = ombre && ton(ombre); g.save(); g.fillStyle = ombre || clair; g.fill(p);
  if (ombre || dans) { g.clip(p); if (ombre) { g.save(); g.translate(dx, dy); g.fillStyle = clair; g.fill(p); g.restore(); } if (dans) dans(); }
  g.restore(); return p;
}
const membre = (d, w, [c, o]) => { ligne(d, w, o); g.save(); g.translate(-w * .11, -w * .11); ligne(d, w * .72, c); g.restore(); };
function chemin(pts, r = 3) {
  const p = new Path2D(), n = pts.length, m = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], D = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]) || 1;
  for (let i = 0; i < n; i++) { const a = pts[(i + n - 1) % n], b = pts[i], c = pts[(i + 1) % n], u = m(b, a, Math.min(.45, r / D(a, b))), v = m(b, c, Math.min(.45, r / D(b, c))); i ? p.lineTo(...u) : p.moveTo(...u); p.quadraticCurveTo(...b, ...v); }
  p.closePath(); return p;
}
const face = (pts, k, r) => forme(chemin(pts.map(q => P(...q)), r), k);
function boite(x0, x1, y0, y1, z0, z1, h, ga, dr, r) {
  face([[x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]], ga, r); face([[x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1]], dr, r); return face([[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], h, r);
}
// X : mur du fond droit · Y : mur du fond gauche (vers nous) · YR : même mur, lisible · SOL : à plat
const PLANS = { X: [KX, KY, 0, 1], Y: [-KX, KY, 0, 1], YR: [KX, -KY, 0, 1], SOL: [KX, KY, -KX, KY] };
function plan(type, x, y, z, f) { const [ox, oy] = P(x, y, z); g.save(); g.transform(...PLANS[type], ox, oy); f(); g.restore(); }
function neon(d, k, w = 7, force = 1) { if (TON) return sansTon(() => neon(d, k, w, force));
  if (ETEINT) { ligne(d, w, melange(k, '#17123f', .74)); ligne(d, w * .42, melange(k, '#17123f', .5)); return; }
  const p = chem(d), e = g.getTransform(), z = Math.hypot(e.a, e.b); g.save(); g.lineCap = g.lineJoin = 'round'; if (!CLAIR) g.globalCompositeOperation = 'lighter'; // en plein jour, une lueur ajoutée blanchirait tout g.strokeStyle = g.shadowColor = k;
  for (const [b, a, q] of [[60, .5, 1.2], [26, .7, 1]]) { g.shadowBlur = b * force * z * (CLAIR ? .4 : 1); g.globalAlpha = CLAIR ? a * .5 : a; g.lineWidth = w * q; g.stroke(p); } g.restore(); ligne(p, w, k); ligne(p, w * .42, '#fff4fb');
}
// Ce qui vit dans le décor de Geek : enseignes, guirlande, fenêtres de la ville. Chacune donne son cadre, et le décor sait se peindre avec une seule d'entre elles éteinte (`decorVivant`, dans bureau.js).
let ETEINT = false, eteinte = '', enseignes = new Map();
function clignotant(cle, marge, pts, f) { // marge : la place de sa lueur autour du cadre
  if (!eteinte) { const e = enseignes.get(cle) || { cle, marge, x0: 1e9, y0: 1e9, x1: -1e9, y1: -1e9 }; for (const [x, y] of pts) { e.x0 = Math.min(e.x0, x); e.y0 = Math.min(e.y0, y); e.x1 = Math.max(e.x1, x); e.y1 = Math.max(e.y1, y); } enseignes.set(cle, e); }
  ETEINT = eteinte === cle; f(); ETEINT = false;
}
const cadreDe = (type, x, y, z, u0, v0, u1, v1) => { const [a, b, c, d] = PLANS[type], [ox, oy] = P(x, y, z); return [[u0, v0], [u1, v0], [u1, v1], [u0, v1]].map(([u, v]) => [ox + a * u + c * v, oy + b * u + d * v]); };
const trace = pts => { const p = new Path2D(); pts.forEach((q, i) => i ? p.lineTo(...P(...q)) : p.moveTo(...P(...q))); return p; };
function flaque(type, x, y, z, r, k, a, clip) { g.save(); if (clip) g.clip(clip); g.globalCompositeOperation = 'screen'; plan(type, x, y, z, () => { const d = g.createRadialGradient(0, 0, 0, 0, 0, r); d.addColorStop(0, k); d.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = d; g.globalAlpha = a; g.fill(rond(0, 0, r)); }); g.restore(); }
const ombre = (x, y, a, b, al = .42) => plein(rond(x, y, a, b), HABIT.ombre[0], al * HABIT.ombre[1]);
const nuance = k => CLAIR ? melange(k, '#101820', .42) : melange(k, '#ffffff', .22); // couleur de projet lisible en texte sur le panneau

// ---------- Images prêtes à poser (redessinées quand la taille change) ----------
const LUMINEUX = /^(ecran|feu|halo|duel|reunion|horloge|vif|mlampadaire)/, eclairer = () => { voiler(HABIT.nuit[0], HABIT.nuit[1] * (1 - LUM.jour)); voiler(HABIT.jour[0], HABIT.jour[1] * LUM.jour); voiler('#ff8c46', .1 * LUM.dore); }; // meubles et personnages prennent la lumière de l'heure, sauf ce qui éclaire
const VIFS = /^([dbckl]|cafe|eff|manie|ecranSignal|chat|halo|horloge)\||^(feu|vif|petale|halo|etincelle)/; // ce que TON ne repeint pas
const images = new Map(); let K = .4, DPR = 1;
// Une image qui ne sert plus rend sa mémoire tout de suite. Sinon elle reste dans la carte graphique jusqu'au ramassage du navigateur, qui peut tarder : des centaines de Mo pendant qu'on agrandit la fenêtre. Après le dessin en cours, qui s'en sert peut-être encore.
const rebut = []; let vidange = 0;
function jeter(c) { if (!c) return; rebut.push(c); vidange ||= setTimeout(() => { vidange = 0; for (const c of rebut.splice(0)) c.width = c.height = 0; }); }
const vider = m => { for (const s of m.values()) jeter(s?.c || s); m.clear(); }; // m : des images, seules ou rangées dans « c »
function image(cle, w, h, ox, oy, f) {
  let s = images.get(cle); if (s) return s;
  const c = document.createElement('canvas'), z = K * DPR; c.width = Math.ceil(w * z); c.height = Math.ceil(h * z);
  const av = [g, OX, OY]; g = c.getContext('2d'); OX = OY = 0; g.scale(z, z); g.translate(ox, oy); g.save(); const t = TON; TON = HABIT.da && !VIFS.test(cle) ? HABIT.da.ton : null; try { f(); } finally { TON = t; } g.restore(); if (!LUMINEUX.test(cle)) eclairer(); [g, OX, OY] = av;
  s = { cle, c, w, h, ox, oy }; if (images.size > 900) vider(images); images.set(cle, s); return s;
}

// ---------- Horloge murale ----------
// L'heure en gros et la date dessous, sur un boîtier épais. mur : X ou YR (voir PLANS) ; e : sa taille ; au-delà de 1, elle est debout sur le mur. Une image par minute.
// Dans l'habit : boitier [face, dessus, côté], ecran, chiffre, date, et genre, la façon d'écrire l'heure (voir CADRANS). r : l'arrondi. detail : ce qui s'ajoute sur la face.
const CHIFFRES = ['M2 12 A10 10 0 0 1 22 12 V32 A10 10 0 0 1 2 32Z', 'M5 10 L14 2 V42', 'M2 12 A10 10 0 0 1 22 12 C22 23 2 30 2 42 H22', 'M3 8 A10 10 0 1 1 12 21 A10.5 10.5 0 1 1 2 35', 'M17 42 V2 L2 30 H23', 'M21 2 H5 L3 20 C8 15 22 15 22 29 A10 10 0 0 1 2 34', 'M18 2 C8 10 2 20 2 31 A10 10 0 1 0 22 31 A10 10 0 0 0 2 31', 'M2 2 H22 L9 42', 'M2.5 11.5 a9.5 9.5 0 1 0 19 0 a9.5 9.5 0 1 0 -19 0 M1.5 31.5 a10.5 10.5 0 1 0 21 0 a10.5 10.5 0 1 0 -21 0', 'M6 42 C16 34 22 24 22 13 A10 10 0 1 0 2 13 A10 10 0 0 0 22 13'];
const CADRANS = { // un chiffre dans sa case de 24 sur 44
  neon: (d, H) => neon(d, H.chiffre, 4.6, .4),
  peint: (d, H) => { g.save(); g.translate(1.2, 1.6); ligne(d, 6.4, H.creux); g.restore(); ligne(d, 6.4, H.chiffre); },
  volets: (d, H) => { forme(rr(-3, -4, 30, 52, 5), H.volet[0], H.volet[1], -1, -2); ligne(d, 5.6, H.chiffre); ligne('M-2 22 H26', 1.8, H.volet[1]); },
  tubes: (d, H) => { const v = rr(-3, -5, 30, 54, 13); plein(v, H.verre); plein(rond(12, 24, 13, 23), H.chiffre, .16); neon(d, H.chiffre, 3.8, .5); plein(rr(1, 2, 3.4, 34, 2), '#ffffff', .3); plein(rr(-3, 44, 30, 8, 2), H.culot); },
};
const horloge = (mur, e, heure, date) => image(`horloge|${mur}|${e}|${heure}|${date}`, 190 * e + 60, 218 * e + 60, 30, mur === 'X' ? 30 : 98 * e + 30, () => {
  const H = HABIT.horloge, [devant, dessus, cote] = H.boitier, debout = e > 1, ep = .14 * e, dos = debout ? -ep * .7 : 0, boite = rr(0, 0, 195, 92, H.r ?? 9);
  const a = (p, f) => plan(mur, mur === 'X' ? 0 : p, mur === 'X' ? p : 0, 0, () => { g.scale(e, e); f(); }), epais = (p0, p1, f) => { for (let p = p0; p < p1; p += .008) a(p, f); };
  if (debout) for (const x of [30, 141]) { epais(dos + ep * .2, dos + ep * .75, () => plein(rr(x, 84, 24, 26, 2), cote)); a(dos + ep * .75, () => plein(rr(x, 84, 24, 26, 2), melange(devant, cote, .5))); }
  else a(0, () => plein(rr(mur === 'X' ? -9 : 5, 9, 199, 92, 10), HABIT.ombre[0], HABIT.claire ? .16 : .4));
  const tranche = g.createLinearGradient(0, 0, 0, 92); tranche.addColorStop(.06, dessus); tranche.addColorStop(.1, cote); epais(dos, dos + ep, () => plein(boite, tranche));
  a(dos + ep, () => {
    plein(boite, devant); if (H.ecran) plein(rr(6, 6, 183, 80, Math.max(2, (H.r ?? 9) - 4)), H.ecran); H.detail?.();
    [...heure.replace(':', '')].forEach((c, i) => { g.save(); g.translate([22, 57, 113, 148][i], 11); g.scale(1.04, 1.04); CADRANS[H.genre](CHIFFRES[c], H); g.restore(); });
    for (const y of [25, 42]) plein(rond(97.5, y, 3.6), H.points || H.chiffre);
    g.font = '600 19px Bahnschrift,"Segoe UI",system-ui,sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = H.date; g.fillText(date, 97.5, 77, 170);
    if (H.genre === 'neon') { g.save(); g.clip(rr(6, 6, 183, 80, 5)); plein('M120 0 H165 L105 92 H60Z', '#ffffff', .05); g.restore(); }
  });
});

// ---------- Personnages : des robots geeks, leur visage est un écran ----------
// Le jaune n'apparaît sur un écran que pour dire « je t'attends ».
const COQUES = [['#f1eafc', '#a08cd0']]; // le robot de l'icône
// Code couleur : chaque projet reçoit un rang dans cette palette. Le serveur le donne et s'en souvient ; en démo, premier arrivé, premier servi.
// Le jaune (t'attend) et le gris (hors projet) sont réservés. Le nombre de couleurs doit suivre NUANCES dans moteur/src/suivi.rs.
const PALETTE = ['#ff5aa5', '#35d6e8', '#ff8a4a', '#9b7cff', '#58e08a', '#2f7dff', '#ff4545', '#a8e02c', '#e08bff', '#1f9f94'], GRIS = '#a9a3d6', rangs = new Map();
function teinte(p) {
  if (!p || p === 'Hors projet') return GRIS;
  if (!rangs.has(p)) { const pris = new Set(rangs.values()); let i = 0; while (pris.has(i)) i++; rangs.set(p, i); }
  return PALETTE[rangs.get(p) % PALETTE.length];
}
const couleurProjet = nom => nuance(rangs.has(nom) ? teinte(nom) : GRIS); // comme au bureau, sans réserver une couleur à un projet qui n'y est jamais passé
const HAUTEUR = { antenne: 107, chat: 97, lapin: 108, antennes: 101, ours: 88, casquette: 97, bonnet: 116, casque: 90, crete: 102, lisse: 72 };
const CHAPEAUX = {}; // ceux des autres habits : { haut, derriere(l, dos), devant(l, dos) }, autour de la tête comme les coiffes d'ici
// yeux : [tracé, épaisseur], puis bouche
const YEUX = [['M-28 -11 v14 M26 -11 v14', 10], ['M-37 1 q10 -16 20 0 M15 1 q10 -16 20 0', 6.5], [[rond(-27, -4, 8, 9), rond(25, -4, 8, 9)], 6], ['M-38 -13 l14 9 l-14 9 M36 -13 l-14 9 l14 9', 6], ['M-37 -4 h18', 8, rond(25, -4, 8, 9), 6], ['M-27 -7 v5 M25 -7 v5', 13], ['M-38 -10 h21 M-27 -8 v9 M15 -10 h21 M26 -8 v9', 6], ['M-35 -5 H33', 11], [[rr(-42, -20, 31, 29, 9), rr(9, -20, 31, 29, 9), 'M-11 -7 h20'], 4, 'M-27 -7 v4 M25 -7 v4', 9]];
const BOUCHES = [['M-10 15 q9 8 18 0', 5], ['M-12 15 q5 6 10 0 q5 6 10 0', 4.5], ['M-8 18 h12', 5], ['M-12 13 h22 q-2 13 -11 13 q-9 0 -11 -13', 4.5], ['M-6 18 q8 2 13 -4', 5]];
const looks = new Map();
// Le gardien n'est d'aucun projet : uniforme marine, coque acier, regard en visière, écusson.
const ACIER = '#c3d0f5', GARDE = { id: 'garde', garde: true, coque: ['#dbe2f7', '#7681b4'], peau: ['#e6ebfa', '#7681b4'], pull: ['#46538f', '#1d2350', '#5b6aad'], jean: ['#2c3466', '#151a3c'], accent: ACIER, coiffe: 'casquette', haut: HAUTEUR.casquette, casque: false, carre: true, yeux: 7, bouche: 2 }, ECUSSON = 'M0 -17 C7 -11 13 -11 17 -11 C17 5 11 14 0 20 C-11 14 -17 5 -17 -11 C-13 -11 -7 -11 0 -17Z';
function look(a) {
  if (a.gardien) return HABIT.gens && !HABIT.da ? GARDIEN : GARDE;
  const cle = a.id + '|' + teinte(a.projet); if (looks.has(cle)) return looks.get(cle);
  const h = hash(a.id), n = (m, d) => Math.floor(h / d) % m, coiffe = HABIT.coiffes[n(HABIT.coiffes.length, 311)];
  const k = teinte(a.projet), coque = [melange(k, '#ffffff', .45), melange(k, '#2a1a60', .32)]; // tout le robot est à la couleur du projet : tête claire, pull vif, pantalon sombre
  const l = { id: cle, coque, peau: [melange(coque[0], '#ffffff', .1), coque[1]], pull: [melange(k, '#2a1a60', .12), melange(k, '#2a1a60', .58), melange(k, '#ffffff', .12)], jean: [melange(k, '#1d1850', .68), melange(k, '#120e36', .84)], accent: melange(k, '#ffffff', .3), coiffe, haut: CHAPEAUX[coiffe]?.haut ?? HAUTEUR[coiffe], casque: coiffe === 'casque' || ['antenne', 'chat'].includes(coiffe) && n(10, 20011) < 4, carre: n(2, 40009) === 1, yeux: n(9, 2003), bouche: n(5, 100003) };
  Object.assign(l, HABIT.tenue?.(k, n, coiffe, a)); // les vêtements de cet habit
  looks.set(cle, l); return l;
}
function coiffeDerriere(l, dos) { // ce qui dépasse derrière le crâne
  const [c, o] = l.coque, k = l.accent; CHAPEAUX[l.coiffe]?.derriere?.(l, dos);
  if (l.coiffe === 'antenne') { ligne('M4 -60 Q2 -80 10 -92', 5, o); neon(rond(11, -97, 6), k, 5, .5); plein(rond(11, -97, 6), '#fff'); }
  else if (l.coiffe === 'antennes') { ligne('M-20 -60 L-34 -86 M26 -60 L40 -86', 5, o); for (const x of [-35, 41]) { neon(rond(x, -91, 5), k, 5, .5); plein(rond(x, -91, 5), '#fff'); } }
  else if (l.coiffe === 'chat') for (const x of [-38, 42]) { const s = x < 0 ? -10 : 10; forme(`M${x - 24} -48 L${x + s} -96 L${x + 24} -54Z`, c, o, -5, -4); if (!dos) plein(`M${x - 11} -58 L${x + s * .7} -82 L${x + 12} -60Z`, k, .85); }
  else if (l.coiffe === 'lapin') for (const x of [-30, 34]) { const r = x < 0 ? -.15 : .15; forme(rond(x, -77, 12, 30, r), c, o, -4, -4); if (!dos) plein(rond(x, -75, 5, 20, r), k, .85); }
  else if (l.coiffe === 'ours') for (const x of [-44, 50]) { forme(rond(x, -62, 24), c, o, -5, -5); if (!dos) plein(rond(x - 1, -61, 12), melange(o, k, .55)); }
  else if (l.coiffe === 'crete') forme('M-34 -54 Q-34 -78 -40 -88 Q-22 -86 -12 -76 Q-10 -92 -4 -102 Q10 -94 16 -78 Q26 -90 40 -92 Q40 -74 50 -50Z', k, melange(k, NUIT, .45), -7, -5);
}
function coiffeDevant(l, dos) {
  const C = l.pull; CHAPEAUX[l.coiffe]?.devant?.(l, dos);
  if (l.coiffe === 'casquette') { forme('M-65 -30 C-72 -82 -34 -97 4 -97 C46 -97 78 -78 71 -28 C32 -44 -24 -44 -65 -30Z', C[2], C[1], -9, -7); plein(rond(4, -96, 7, 4), C[0]); if (!dos) forme('M-60 -43 C-86 -39 -104 -28 -95 -19 C-66 -30 -30 -36 12 -37 L10 -52Z', C[0], C[1], 0, -5); else plein('M-20 -39 C-16 -58 24 -58 28 -39 C12 -42 -6 -42 -20 -39Z', l.coque[1]); }
  else if (l.coiffe === 'bonnet') { forme('M-64 -34 C-72 -84 -34 -101 4 -101 C44 -101 78 -82 70 -32 C32 -46 -24 -46 -64 -34Z', C[0], C[1], -10, -8); forme('M-69 -27 C-71 -42 -67 -48 -61 -50 C-24 -62 32 -62 67 -48 C75 -44 77 -36 74 -25 C32 -41 -26 -41 -69 -27Z', C[2], C[1], -4, -5); for (let i = 0; i < 8; i++) ligne(`M${-53 + i * 16.5} ${-46 - Math.sin((i + .5) / 8 * 3.1) * 7} l0 11`, 2.4, C[1]); forme(rond(4, -104, 14, 13), '#f1eafc', '#a08cd0', -4, -4); }
}
const CRANE = l => rr(-64, -66, 134, 118, l.carre ? 36 : 50);
function tete(l, yeux = 'ouverts', lueur, tourne, miroir) { // trois quarts, regard vers la gauche, centre du visage en 0,0 ; tourne : le visage pointe vers l'écran, en bas à gauche
  if (HABIT.tete) return HABIT.tete(l, yeux, tourne, miroir); g.save(); g.scale(.96, .96); const [c, o] = l.coque, k = VISAGES[yeux] ? COULEURS[yeux] || JAUNE : l.accent; coiffeDerriere(l); // VISAGES : ceux qui t'attendent, dans signaux.js
  for (const x of [-72, 62]) forme(rr(x, -18, 16, 42, 8), melange(c, o, .4), o, -4, -3);
  forme(CRANE(l), c, o, -11, -9, () => { if (!lueur) return; g.globalCompositeOperation = 'screen'; plein(rond(-60, 44, 44, 36, .5), lueur, .4); }); plein('M-38 -52 Q-10 -62 24 -58 Q-6 -52 -36 -40Z', '#fff', .5);
  g.save(); if (tourne) { g.translate(-10, 6); g.scale(.92, 1); }
  const v = forme(rr(-54, -40, 106, 74, l.carre ? 24 : 32), '#0d0a2a', '#080618', -4, -4); g.save(); g.clip(v); plein(rond(-2, 0, 60, 42), k, .07); plein('M10 -46 L46 -46 L4 44 L-32 44Z', '#6a62e0', .13); g.restore();
  const E = (d, w = 7) => [].concat(d).forEach(q => neon(q, k, w, .55)), B = BOUCHES[l.bouche];
  if (VISAGES[yeux]) VISAGES[yeux](E, miroir);
  else if (yeux === 'fermes') { E('M-37 0 q10 8 20 0 M15 0 q10 8 20 0', 6); E(rond(-1, 19, 4, 4), 4); }
  else if (yeux === 'touche') { E(YEUX[3][0], 7); E(rond(-1, 19, 6, 7), 4.5); }
  else if (yeux === 'content') { E('M-38 1 q11 -18 22 0 M14 1 q11 -18 22 0', 7); E(...BOUCHES[3]); }
  else { if (yeux === 'clin') E('M-36 -3 h19 M16 -3 h19', 6.5); else { const y = YEUX[l.yeux]; E(y[0], y[1]); if (y[2]) E(y[2], y[3]); } E(...B); }
  g.restore();
  coiffeDevant(l);
  if (l.casque) { ligne('M-62 -34 C-50 -100 58 -100 70 -20', 9, '#d5cdf5'); forme(rr(57, -24, 25, 50, 12), l.pull[2], l.pull[1], -5, -3); neon(rond(70, 1, 6, 14), l.accent, 3.6, .5); }
  g.restore();
}
function teteDos(l) {
  if (HABIT.teteDos) return HABIT.teteDos(l);
  g.save(); g.scale(.96, .96); const [c, o] = l.coque; coiffeDerriere(l, true);
  for (const x of [-72, 62]) forme(rr(x, -18, 16, 42, 8), melange(c, o, .4), o, -4, -3);
  forme(CRANE(l), c, o, -11, -9); forme(rr(-31, -16, 70, 44, 13), melange(c, o, .42), melange(c, o, .75), -3, -3); for (const y of [-4, 5]) ligne(`M-16 ${y} h40`, 3.4, o); neon('M-6 17 h20', l.accent, 4, .5);
  coiffeDevant(l, true);
  if (l.casque) { ligne('M-68 -14 C-62 -102 68 -102 74 -14', 9, '#d5cdf5'); for (const x of [-82, 60]) forme(rr(x, -22, 25, 50, 12), l.pull[2], l.pull[1], -5, -3); }
  g.restore();
}
const SEMELLE = l => HABIT.chausse?.(l) || ['#f1eafc', '#9d8cc9', l.accent]; // [dessus, ombre, semelle]
function basket(x, y, l, r = 0) { const [c, o, s] = SEMELLE(l); g.save(); g.translate(x, y); g.rotate(r); forme('M-22 3 C-24 -11 -6 -15 11 -11 L12 6 C2 12 -18 12 -22 3Z', c, o, -3, -4); ligne('M-21 7 Q-5 13 11 7', 4, s); g.restore(); }
const main = (x, y, l, r = 10) => forme(rond(x, y, r), ...l.peau, -3, -3);
function mug(x, y) { ligne(`M${x + 9} ${y - 5} q11 2 0 13`, 4, '#cdbfe8'); forme(rr(x - 11, y - 11, 21, 24, 5), '#f1eafc', '#a08cd0', -5, 0); plein(rond(x - .5, y - 10, 9, 3), '#5a2a34'); }
const godet = (x, y) => (HABIT.tasse || mug)(x, y);
function buste(l, dos) {
  const C = l.pull; forme('M-26 -114 C-54 -100 -58 -64 -50 -38 C-24 -26 28 -26 54 -38 C62 -64 58 -100 30 -114Z', C[0], C[1], -11, -6);
  if (dos && HABIT.dos && !l.garde) HABIT.dos(l);
  else if (dos && !l.garde) forme('M-38 -112 C-44 -84 -18 -68 2 -68 C24 -68 48 -84 42 -112 C26 -122 -22 -122 -38 -112Z', C[2], C[1], -5, -7);
  if (l.garde) { g.save(); g.translate(dos ? 0 : 20, dos ? -52 : -66); if (dos) { g.fillStyle = ACIER; g.font = '800 15px "Segoe UI",sans-serif'; g.textAlign = 'center'; g.fillText('GARDE', 1, 0); } else { g.scale(.72, .72); forme(ECUSSON, '#f1f4ff', '#8f9cd0', -4, -3); } g.restore(); if (!dos) forme('M-40 -110 C-36 -126 38 -126 44 -108 C40 -96 22 -92 2 -92 C-20 -92 -38 -96 -40 -110Z', C[2], C[1], -5, -5); }
  else if (!dos && HABIT.costume) HABIT.costume(l, 0, -106);
  else if (!dos) { forme('M-28 -58 C-26 -66 30 -66 32 -58 L38 -40 C14 -34 -14 -34 -34 -40Z', melange(C[0], C[1], .3), C[1], -3, -5); forme('M-40 -110 C-36 -126 38 -126 44 -108 C40 -90 22 -82 2 -82 C-20 -82 -38 -92 -40 -110Z', C[2], C[1], -5, -7); ligne('M-14 -86 L-16 -64 M12 -85 L13 -64', 4, l.accent); }
}
// debout, pieds en 0,0. pose : marche, debout, boit, telephone, joue
const debout = (l, dos, pose, f) => HABIT.debout?.(l, dos, pose, f) || image(`d|${l.id}|${dos}|${pose}|${f}`, 290, 335, 145, 303, () => {
  const p = pose === 'marche' ? Math.sin(f / 6 * Math.PI * 2) : 0, q = pose === 'marche' ? Math.cos(f / 6 * Math.PI * 2) : 0, s = dos ? 1 : -1, C = l.pull;
  ombre(2, 2, 52, 17); g.translate(0, pose === 'marche' ? -Math.abs(q) * 4 : 0);
  const jambe = (x, a, b) => { const h = Math.max(0, b) * 10, u = x + a * 15 * s; membre(`M${x} -40 Q${x + a * 5 * s} -26 ${u} ${-12 - h}`, 27, l.jean); if (dos) forme(rond(u + 2, -4 - h, 15, 10), ...SEMELLE(l).slice(0, 2), -3, -3); else { g.save(); g.translate(u + 2, -4 - h); g.scale(1.18, 1.18); basket(0, 0, l, a * -.12); g.restore(); } };
  const bras = (x, a) => { const c = x < 0 ? -1 : 1; membre(`M${x} -96 Q${x + c * 19} -72 ${x + c * 7 + a * 14 * s} -56`, 25, C); main(x + c * 6 + a * 15 * s, -46, l, 11.5); };
  if (pose === 'joue') for (const c of [-1, 1]) membre(`M${2 + c * 42} -96 Q${2 + c * 60} -84 ${2 + c * 40} -76`, 25, C);
  jambe(19, -p, q); jambe(-17, p, -q);
  if (pose !== 'joue' && pose !== 'telephone') bras(43, p); buste(l, dos);
  if (pose === 'garde') { // lampe torche pointée vers l'agent contrôlé
    membre('M-41 -96 Q-66 -78 -58 -62', 25, C); const d = g.createLinearGradient(-70, 0, -142, 0); d.addColorStop(0, '#fff3c4'); d.addColorStop(1, 'rgba(255,243,196,0)'); g.save(); g.globalAlpha = .5; g.globalCompositeOperation = 'screen'; g.fillStyle = d; g.fill(new Path2D('M-76 -66 L-142 -98 L-142 -34 L-76 -54Z')); g.restore(); forme(rr(-80, -68, 30, 15, 4), '#2b2f55', '#12142e', -2, -3); main(-57, -58, l, 11.5);
  } else if (pose === 'marche' || pose === 'debout') bras(-41, -p);
  else if (pose === 'boit') { const h = f ? -14 : 0; membre(`M-41 -96 Q-68 -74 -40 ${-70 + h}`, 25, C); godet(-38, -78 + h); main(-29, -71 + h, l, 12); }
  else if (pose === 'telephone') { membre('M43 -96 Q62 -66 16 -66', 25, C); forme(rr(-20, -92, 24, 37, 5), '#241c50', '#151035', -3, 0); plein(rr(-17, -88, 16, 28, 3), CYAN, .85); main(6, -62, l, 11.5); membre('M-41 -96 Q-62 -66 -24 -60', 25, C); main(-19, -59, l, 11.5); }
  g.translate(0, -166); dos ? teteDos(l) : tete(l, pose === 'telephone' || f && pose !== 'marche' ? 'content' : 'ouverts', pose === 'telephone' ? '#2f62c8' : null);
});

// au bureau : l'origine est le siège, le bureau est devant, vers le bas à gauche
const ZB = 1.08, relatif = (x, y, z) => [(x - y) * AX, (x + y) * AY - z * U];
const siege = k => HABIT.siege ? HABIT.siege(k) : image('siege' + k, 170, 260, 80, 225, () => { ombre(6, 4, 78, 32); ligne('M6 -60 L6 -14 M6 -14 L-34 6 M6 -14 L46 6 M6 -14 L4 18', 9, '#1a1540'); forme('M-50 -44 C-60 -160 -40 -206 8 -208 C60 -206 80 -160 74 -44 C40 -26 -24 -26 -50 -44Z', '#2f2760', '#1a1540', -8, -5); forme('M44 -196 C74 -178 82 -110 74 -44 L56 -36 C64 -100 60 -160 44 -196Z', k, melange(k, '#1a1540', .45), -4, 0); forme('M-30 -196 C-54 -170 -56 -100 -50 -44 L-36 -36 C-42 -100 -42 -160 -30 -196Z', k, melange(k, '#1a1540', .45), -4, 0); });
const auBureau = (l, mode) => image(`b|${l.id}|${mode}`, 275, 365, 135, 330, () => { // mode : travail, clin, content, la pose de celui qui attend (`poseSignal`), ou vise, lance, touche : une boule de papier (papier.js)
  const att = mode.includes('|'), eclat = !att ? '#2f62c8' : /^(panne|coupe)/.test(mode) ? '#8f1f33' : '#c9922a', C = l.pull; if (HABIT.auPoste) return HABIT.auPoste(l, mode, att); g.translate(2, -180);
  forme('M-16 34 C-48 40 -62 62 -62 150 L62 150 C66 70 50 46 26 38Z', C[0], C[1], -12, -6, () => { g.globalCompositeOperation = 'screen'; plein(rond(-62, 118, 44, 70, .3), eclat, HABIT.claire ? .2 : .42); });
  if (HABIT.costume) HABIT.costume(l, 0, 58); else {
  forme('M-34 40 C-30 26 38 24 44 42 C42 62 24 70 2 70 C-20 70 -36 58 -34 40Z', C[2], C[1], -5, -6); ligne('M-14 60 L-17 92 M12 62 L13 94', 3.6, l.accent); }
  att ? poseAttend(l, mode) : tete(l, mode === 'travail' ? 'ouverts' : /vise|lance/.test(mode) ? 'content' : mode, eclat, true); // au travail il regarde son écran ; s'il t'attend, il te regarde
  if (mode === 'vise') { membre('M48 64 Q98 50 100 14', 25, C); main(100, 0, l, 13); } else if (mode === 'lance') { membre('M48 64 Q104 20 80 -28', 25, C); main(76, -40, l, 13); }
});
const brasClavier = (l, f, un) => image(`c|${l.id}|${f}|${un}`, 260, 160, 130, 150, () => {
  const [x, y] = relatif(-.27, .87, ZB), [a, b] = relatif(.09, .87, ZB), u = f ? -5 : 0, v = f ? 0 : -5;
  membre(`M-46 -114 Q${x + 6} ${y - 46} ${x + 6} ${y - 14 + u}`, 27, l.pull); forme(rond(x + 4, y - 8 + u, 15, 11, .2), ...l.peau, -4, -3);
  if (!un) { membre(`M38 -110 Q${a + 62} ${b - 14} ${a + 20} ${b - 10 + v}`, 27, l.pull); forme(rond(a + 3, b - 11 + v, 14, 11, -.2), ...l.peau, -4, -3); }
});
// La pause café : une main posée sur le bureau, l'autre tient la tasse et la porte à la bouche.
const brasCafe = (l, f, v) => image(`cafe|${l.id}|${f}|${v}`, 280, 300, 150, 270, () => {
  const [a, b] = relatif(.09, .87, ZB), [x, y, r] = [[-98, -132, 0], [-72, -146, .1], [-22, -154, .34]][f];
  membre(`M38 -110 Q${a + 62} ${b - 14} ${a + 20} ${b - 10}`, 27, l.pull); forme(rond(a + 3, b - 11, 14, 11, -.2), ...l.peau, -4, -3);
  membre(`M-46 -114 Q${x - 26} ${y + 62} ${x + 10} ${y + 16}`, 27, l.pull);
  g.save(); g.translate(x, y); g.rotate(r); g.scale(1.65, 1.65); godet(0, 0); g.restore(); forme(rond(x + 12, y + 8, 14, 12, .2), ...l.peau, -4, -3);
  if (f < 2) for (const [q, d] of [[-9, 0], [6, 1]]) { const h = y - 26 - (v + d) % 3 * 6; ligne(`M${x + q} ${h} q-7 -8 0 -15 q7 -8 0 -15`, 4, HABIT.vapeur); }
});
const TOUCHES = ['#ff5a78', ORANGE, JAUNE, VERT, CYAN, VIOLET];
const table = (n, etat, k) => HABIT.table ? HABIT.table(n, etat, k) : image(`table|${n}|${etat}|${k}`, 460, 370, 285, 170, () => {
  const x0 = -1, x1 = 1.18, y0 = .65, y1 = 1.42, z = .98, vif = etat !== 'vide' && etat !== 'pause', h = hash('bureau' + n), pied = ['#1e1842', '#171238', '#110d2c'];
  g.save(); g.globalAlpha = .42; g.fillStyle = '#0a0720'; g.fill(chemin([P(x0, y0), P(x1 + .1, y0), P(x1 + .1, y1 + .25), P(x0, y1 + .25)], 12)); g.restore();
  for (const [a, b] of [[x0 + .06, y0 + .06], [x1 - .18, y0 + .06]]) boite(a, a + .12, b, b + .12, 0, z, ...pied);
  boite(.42, .98, .72, 1.34, .06, .84, '#2a2354', '#17133a', '#1d1845');
  plan('X', .42, 1.34, .84, () => { forme(rr(7, 9, 52, 76, 6), '#101a48'); for (const [cy, q] of [[28, CYAN], [65, ROSE]]) { if (vif) neon(rond(33, cy, 12), q, 4, .6); else ligne(rond(33, cy, 12), 3, melange(q, '#101a48', .72)); for (let i = 0; i < 3; i++) ligne(`M33 ${cy} l${Math.cos(i * 2.1) * 8} ${Math.sin(i * 2.1) * 8}`, 2.6, vif ? q : melange(q, '#101a48', .72)); } });
  for (const [a, b] of [[x0 + .06, y1 - .18], [x1 - .18, y1 - .18]]) boite(a, a + .12, b, b + .12, 0, z, ...pied);
  const p = boite(x0, x1, y0, y1, z, ZB, vif ? '#a86a5c' : '#7c5063', '#6e3f5a', '#5a3350', 6);
  if (vif) { g.save(); g.clip(p); g.globalCompositeOperation = 'screen'; plan('SOL', .1, .9, ZB, () => { const d = g.createRadialGradient(0, 0, 0, 0, 0, 130), c = etat === 'attend' ? '#d99a2a' : '#4a70e8'; d.addColorStop(0, c); d.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = d; g.globalAlpha = .75; g.fill(rond(0, 0, 130)); }); g.restore(); }
  const bord = trace([[x0 + .06, y1, z - .02], [x1 - .02, y1, z - .02], [x1, y0 + .06, z - .02]]); vif ? neon(bord, k, 4.5, .8) : ligne(bord, 3.5, melange(k, '#2c2150', .62));
  boite(-.47, .37, .77, 1.03, ZB, ZB + .04, '#1a1540', '#120e30', '#120e30'); plan('SOL', -.45, .79, ZB + .045, () => { for (let i = 0; i < 9; i++) for (let j = 0; j < 3; j++) plein(rr(3 + i * 10.6, 3 + j * 8.6, 8, 6, 1.6), vif ? TOUCHES[Math.min(5, (i + j) * .6 | 0)] : '#3b3275'); });
  { const [x, y] = P(-.82, 1.16, ZB), o = h % 5; // un objet fétiche par bureau
    if (o === 0) { forme(`M${x - 18} ${y - 8} C${x - 20} ${y - 22} ${x - 5} ${y - 20} ${x + 3} ${y - 17} C${x + 10} ${y - 15} ${x + 17} ${y - 22} ${x + 21} ${y - 20} C${x + 24} ${y - 3} ${x + 12} ${y + 5} ${x} ${y + 4} C${x - 12} ${y + 4} ${x - 18} ${y} ${x - 18} ${y - 8}Z`, '#ffd048', '#b8743f', -4, -4); forme(rond(x - 11, y - 25, 13, 12), '#ffd048', '#b8743f', -4, -4); plein(rond(x - 25, y - 22, 6, 3.4), '#ff8a42'); plein(rond(x - 14, y - 28, 2.4), NUIT); }
    if (o === 1) { forme(rr(x - 11, y - 38, 22, 41, 6), '#59d994', '#2a7f7c', -7, 0); plein(rond(x, y - 37, 10, 3.6), '#cfe9e6'); ligne(`M${x + 2} ${y - 28} l-6 10 h8 l-6 10`, 2.8, '#0d2b35'); }
    if (o === 2) { for (const [a, b] of [[-15, -38], [0, -48], [14, -36]]) forme(`M${x - 5} ${y - 16} Q${x + a - 9} ${y + b * .6} ${x + a} ${y + b} Q${x + a + 10} ${y + b * .6} ${x + 5} ${y - 16}Z`, '#3fa682', '#23655f', -3, -2); forme(`M${x - 14} ${y - 20} L${x - 11} ${y + 2} Q${x} ${y + 7} ${x + 11} ${y + 2} L${x + 14} ${y - 20}Z`, '#d8c8f2', '#8b76bd', -5, 0); }
    if (o === 3) mug(x, y - 12);
    if (o === 4) { forme(`M${x - 21} ${y} C${x - 28} ${y - 32} ${x + 28} ${y - 32} ${x + 21} ${y} C${x + 12} ${y + 6} ${x - 12} ${y + 6} ${x - 21} ${y}Z`, '#ff8fc0', '#a83c8c', -5, -5); for (const q of [-7, 6]) plein(rond(x + q, y - 11, 2.6, 3.4), NUIT); ligne(`M${x - 4} ${y - 5} q4 3 8 0`, 2, NUIT); } }
});
const ICONES = { code: 'M-14 -11 l-12 11 l12 11 M14 -11 l12 11 l-12 11 M5 -15 L-5 15', terminal: 'M-20 -10 l11 10 l-11 10 M-2 11 h20', lit: 'M-20 -12 h40 M-20 0 h40 M-20 12 h24', web: 'M-16 0 a16 16 0 1 0 32 0 a16 16 0 1 0 -32 0 M-16 0 h32 M0 -16 q-13 16 0 32 q13 -16 0 -32', pense: 'M-18 0 h.1 M0 0 h.1 M18 0 h.1', equipe: 'M-10 -7 a6 6 0 1 0 .1 0 M10 -7 a6 6 0 1 0 .1 0 M-20 15 q10 -14 20 0 q10 -14 20 0', parle: 'M-20 -12 h40 v20 h-24 l-9 9 v-9 h-7 z', outil: 'M0 -16 v32 M-14 -8 l28 16 M14 -8 l-28 16', attend: 'M0 -17 v19 M0 14 v.1', garde: ECUSSON, cafe: 'M-18 -6 h26 v11 q0 10 -10 10 h-6 q-10 0 -10 -10 z M8 -3 h4 q7 0 7 6 q0 6 -7 6 h-4 M-11 -12 q-4 -4 0 -8 M0 -12 q-4 -4 0 -8' };
// L'icône de l'action prend la couleur du projet (k). Le jaune reste à ceux qui attendent.
const moniteur = (genre, miroir, k) => HABIT.moniteur ? HABIT.moniteur(genre, miroir, k) : image(`ecran|${genre}|${miroir}|${k}`, 260, 230, 239, 226, () => { // centré en x = -.05, comme le clavier : pile en face de la tête
  boite(-.22, .16, 1.06, 1.3, ZB, ZB + .03, '#1e1842', '#151035', '#151035'); boite(-.08, .02, 1.12, 1.2, ZB, ZB + .3, '#1e1842', '#151035', '#151035');
  const att = genre === 'attend', on = ICONES[genre]; boite(-.46, .36, 1.14, 1.22, ZB + .17, ZB + .78, on ? '#4a3f8c' : '#2e2660', att ? '#6b4a1c' : '#231c50', att ? '#4a3018' : '#191340', 6);
  if (on) { plan('X', -.05, 1.22, ZB + .475, () => { if (miroir) g.scale(-1, 1); neon(on, att ? '#ffe9a0' : k, att ? 7 : 5.5, .5); }); neon(trace([[-.44, 1.14, ZB + .78], [.34, 1.14, ZB + .78]]), att ? '#ffc94a' : '#7fb4ff', 2.6, 1); }
});
const halo = k => image('halo' + k, 560, 330, 280, 165, () => { g.globalAlpha = .55; g.scale(1, .57); const d = g.createRadialGradient(0, 0, 0, 0, 0, 280); d.addColorStop(0, k); d.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = d; g.fillRect(-280, -290, 560, 580); });

// détente : assis en tailleur dans un pouf ou un canapé
const lounge = (l, dort, f) => image(`l|${l.id}|${dort}|${f}`, 330, 380, 150, 330, () => {
  for (const [d, sx, sy, r] of [['M20 -66 C-6 -78 -52 -84 -78 -66 C-92 -54 -92 -20 -92 0 L-66 4 C-64 -18 -64 -32 -54 -40 C-34 -44 -6 -34 24 -28Z', -80, 6, -.05], ['M48 -58 C22 -72 -18 -74 -40 -54 C-54 -40 -54 -4 -52 18 L-25 20 C-24 -2 -26 -16 -14 -26 C10 -28 34 -20 56 -22Z', -38, 24, .05]]) { forme(d, ...l.jean, -6, -7); basket(sx, sy, l, r); }
  g.translate(36, -152 + (f ? 2 : 0)); forme('M-22 32 C-52 44 -58 80 -48 116 C-20 132 30 130 52 112 C62 78 50 42 22 32Z', l.pull[0], l.pull[1], -9, -7); if (HABIT.costume) HABIT.costume(l, 0, 54); else { forme('M-34 36 C-28 24 28 24 34 38 C30 56 14 62 0 62 C-14 62 -30 54 -34 36Z', l.pull[2], l.pull[1], -4, -5); ligne('M-9 56 L-12 82 M10 56 L12 82', 3.4, l.accent); }
  g.save(); g.translate(-7, 0); g.rotate(dort ? -.15 : -.03); tete(l, dort ? 'fermes' : 'ouverts', dort ? null : '#2f62c8'); g.restore();
  if (HABIT.loisir) HABIT.loisir(dort, l); // ce qu'il tient dans les mains
  else if (dort) { forme('M-40 74 C-22 64 24 64 42 74 C48 90 48 108 40 120 C20 128 -22 128 -40 120 C-48 106 -48 90 -40 74Z', '#ffd46a', '#b0683f', -7, -6); for (const q of [-9, 9]) plein(rond(q, 94, 3), NUIT); ligne('M-5 102 q5 5 10 0', 2.4, NUIT); }
  else { forme('M-26 92 C-30 80 26 80 24 92 C32 108 28 118 18 114 L-18 114 C-30 118 -34 108 -26 92Z', '#e9e2ff', '#8b7fc4', -4, -4); ligne('M-15 98 h9 M-10.5 93.5 v9', 3, NUIT); plein(rond(10, 96, 3), ROSE); plein(rond(16, 101, 3), CYAN); }
  membre('M-44 66 Q-62 92 -30 104', 22, l.pull); membre('M46 66 Q66 94 30 106', 22, l.pull); main(-25, 104, l); main(26, 107, l);
});

// assis de dos, face à l'écran : le dossier cachera le bas
const assisDos = (l, dort) => image(`k|${l.id}|${dort}`, 290, 365, 145, 330, () => { g.translate(0, -30); buste(l, true); for (const c of [-1, 1]) membre(`M${2 + c * 42} -96 Q${2 + c * 60} -80 ${2 + c * 46} -62`, 25, l.pull); g.translate(dort ? -6 : 0, dort ? -162 : -166); g.rotate(dort ? -.16 : 0); teteDos(l); });

// ---------- Mobilier ----------
const pouf = i => HABIT.pouf ? HABIT.pouf(i) : image('pouf', 330, 280, 160, 210, () => { const [c, o] = ['#6d5fb0', '#3f3478']; ombre(8, 14, 132, 50); forme('M-34 -92 C-40 -150 10 -184 62 -168 C112 -154 122 -96 112 -34 L40 -10 Z', melange(c, o, .35), melange(o, NUIT, .15), -10, -8); forme('M-116 -18 C-124 -66 -70 -92 0 -92 C78 -92 132 -62 126 -8 C120 38 60 50 0 48 C-62 46 -110 26 -116 -18Z', c, o, -14, -12); ligne('M-70 -66 C-40 -52 -30 -20 -34 18', 2.4, o); });
const MEUBLES = { // [largeur, hauteur, origine x, origine y, dessin(image), et, s'il bouge, [durée d'une image en ms, nombre d'images]]
  canape: [620, 520, 230, 260, () => { // facing bas gauche, x 0..3.3, y 0..1
    g.save(); g.globalAlpha = .42; g.fillStyle = '#0a0720'; g.fill(chemin([P(-.1, -.1), P(3.5, -.1), P(3.5, 1.3), P(-.1, 1.3)], 20)); g.restore();
    boite(0, 3.4, -.1, .25, .1, 1.05, '#8a5fe0', '#5b3aa8', '#43287f', 14); boite(0, 3.4, .2, 1.05, .1, .42, '#7a4fd0', '#4f3196', '#3c2374', 12); for (let i = 0; i < 3; i++) boite(.3 + i * .95, 1.2 + i * .95, .22, 1.03, .4, .54, '#9a70ee', '#6843b8', '#4c2d8c', 12);
    boite(-.05, .28, -.1, 1.08, .1, .72, '#8a5fe0', '#5b3aa8', '#43287f', 12); neon(trace([[.05, 1.08, .08], [3.35, 1.08, .08]]), ROSE, 4, .8); }],
  canapeDos: [620, 520, 230, 260, () => { // le même, tourné vers le fond : l'assise, puis le dossier par-dessus ceux qui y sont assis
    g.save(); g.globalAlpha = .42; g.fillStyle = '#0a0720'; g.fill(chemin([P(-.05, -.05), P(3.5, -.05), P(3.5, 1.35), P(-.05, 1.35)], 20)); g.restore();
    boite(0, 3.4, 0, .9, .1, .42, '#7a4fd0', '#4f3196', '#3c2374', 12); for (let i = 0; i < 3; i++) boite(.3 + i * .95, 1.2 + i * .95, .03, .85, .4, .54, '#9a70ee', '#6843b8', '#4c2d8c', 12); boite(-.05, .28, 0, 1.12, .1, .72, '#8a5fe0', '#5b3aa8', '#43287f', 12); }],
  dossier: [620, 520, 230, 260, () => {
    boite(3.14, 3.47, 0, 1.12, .1, .72, '#8a5fe0', '#5b3aa8', '#43287f', 12); boite(0, 3.42, .84, 1.15, .1, 1.02, '#9a70ee', '#6440b4', '#43287f', 14);
    plan('X', 0, 1.15, 1.02, () => { for (const x of [140, 278]) ligne(`M${x} 16 V92`, 3, '#4f3196'); ligne('M24 98 H394', 3, '#4f3196'); }); neon(trace([[.08, 1.16, .1], [3.36, 1.16, .1]]), ROSE, 4, .8); }],
  accoudoir: [200, 260, 100, 170, () => boite(3.14 - 3.3, 3.47 - 3.3, -.5, .68, .1, .72, '#8a5fe0', '#5b3aa8', '#43287f', 12)],
  tableBasse: [300, 220, 150, 110, () => { ombre(0, 14, 112, 44); for (const [a, b] of [[-.55, -.3], [.45, -.3], [-.55, .22], [.45, .22]]) boite(a, a + .09, b, b + .09, 0, .36, '#1e1842', '#171238', '#110d2c'); boite(-.62, .62, -.38, .38, .34, .42, '#a86a5c', '#6e3f5a', '#5a3350', 6); boite(-.45, .05, -.22, .26, .42, .47, '#f0c890', '#b87a58', '#96584e', 4); plan('SOL', -.2, .02, .475, () => { plein(rond(0, 0, 22), '#ffb84a'); for (const [a, b] of [[-8, -6], [7, -9], [2, 9], [-11, 8]]) plein(rond(a, b, 4.4), '#e0474f'); }); const [x, y] = P(.36, .05, .42); forme(rr(x - 9, y - 32, 19, 35, 5), '#59d994', '#2a7f7c', -6, 0); plein(rond(x, y - 31, 9, 3), '#cfe9e6'); }],
  lampadaire: [300, 440, 150, 390, () => { ombre(6, 4, 40, 16); forme(rond(0, 0, 30, 13), '#5c3a72', '#3b2558', -4, -4); ligne('M0 -4 L0 -190', 6, '#8a5b8c'); g.save(); g.globalCompositeOperation = 'screen'; const d = g.createRadialGradient(0, -230, 20, 0, -230, 145); d.addColorStop(0, AMBRE); d.addColorStop(1, 'rgba(0,0,0,0)'); g.globalAlpha = .45; g.fillStyle = d; g.fill(rond(0, -230, 145)); g.restore(); forme(rond(0, -230, 45), '#fff1cf', '#ffc67a', -7, -7); }],
  plante: [250, 330, 125, 290, () => { ombre(6, 4, 56, 22); [[-92, -118], [84, -124], [-58, -182], [54, -192], [-4, -214], [-98, -62], [94, -66]].forEach(([a, b], i) => { forme(`M-6 -48 C${a * .35 - 22} ${b * .7 - 20} ${a * .7 - 14} ${b * .95} ${a} ${b} C${a * .95 + 10} ${b * .72} ${a * .5 + 22} ${b * .4 - 14} 8 -48Z`, i % 2 ? '#2f9a80' : '#257a72', i % 2 ? '#1b5a62' : '#184b58', -5, -6); ligne(`M0 -54 Q${a * .42} ${b * .66} ${a * .9} ${b * .93}`, 2, '#4fc4a0'); }); forme('M-42 -62 L-31 4 Q0 20 31 4 L42 -62 Q0 -46 -42 -62Z', '#d8c8f2', '#8b76bd', -14, 0); forme('M-46 -70 Q0 -50 46 -70 L44 -56 Q0 -38 -44 -56Z', '#efe4ff', '#a08cd0', -10, 0); ligne('M-34 -30 Q0 -15 34 -30', 5, ROSE); }],
  mange: [180, 280, 90, 215, () => { ombre(4, 4, 46, 18); forme(rond(0, 0, 30, 13), '#3b3275', '#231c50', -4, -4); ligne('M0 -4 L0 -108', 9, '#3b3275'); forme(rond(0, -108, 56, 25), '#6e3f5a'); forme(rond(0, -114, 56, 25), '#a86a5c', '#8a5058', -4, -4); mug(-16, -132); forme(rr(12, -148, 17, 32, 5), '#ff6fa8', '#a83c8c', -6, 0); }],
  cuisine: [560, 560, 480, 290, () => { // contre le mur gauche : x 0..0.8, y 0..3.6
    boite(0, .85, 0, 1, 0, 1.95, '#4a7f9c', '#2c5a7c', '#26496c', 8); plan('Y', .85, .06, 1.88, () => { g.translate(-0, 0); plein(rr(6, 8, 88, 208, 8), '#0f2f4c'); for (let j = 0; j < 4; j++) { ligne(`M10 ${56 + j * 50} h80`, 3, '#4a9cc0'); for (let i = 0; i < 5; i++) plein(rr(13 + i * 16, 24 + j * 50, 11, 30, 3), [VERT, ROSE, JAUNE, CYAN, ORANGE][(i + j * 2) % 5], .9); } }); neon(trace([[.85, .08, 1.9], [.85, .94, 1.9]]), CYAN, 5, .8);
    boite(0, .8, 1.05, 3.7, 0, .92, '#3b2f7c', '#2a2160', '#30266c', 5); for (let i = 0; i < 3; i++) plan('Y', .8, 1.12 + i * .87, .82, () => { plein(rr(3, 4, 94, 88, 5), '#3d3280'); ligne('M40 16 h18', 4, '#8d7fd0'); }); boite(-.02, .86, 1.03, 3.74, .92, 1, '#d9c7ee', '#9a86c4', '#8573b4', 5); neon(trace([[.87, 1.08, .9], [.87, 3.7, .9]]), ROSE, 4, .8);
    boite(.12, .6, 1.3, 1.85, 1, 1.62, '#5a4a9c', '#2f2666', '#3a3078', 6); plan('Y', .6, 1.34, 1.56, () => { plein(rr(6, 5, 46, 14, 4), ROSE); plein(rr(11, 26, 36, 38, 4), '#151035'); plein(rr(22, 46, 15, 16, 3), '#f1eafc'); });
    for (const [i, y] of [2.1, 2.32, 2.54].entries()) { const [a, b] = P(.42, y, 1); g.save(); g.translate(a, b); g.scale(.85, .85); mug(0, -10); g.restore(); if (i === 1) ligne(`M${a - 4} ${b - 28} q-6 -9 0 -16 q6 -8 0 -15`, 3, 'rgba(255,255,255,.35)'); }
    const [a, b] = P(.42, 3.15, 1); forme(`M${a - 36} ${b - 14} Q${a} ${b + 20} ${a + 36} ${b - 14}Z`, '#8d6bff', '#4a2f92', -5, -3); for (const [q, w, k] of [[-18, -24, '#ff6b5a'], [0, -30, '#ffb84a'], [18, -24, '#7fd06a']]) forme(rond(a + q, b + w, 13), k, melange(k, '#5a1f4c', .5), -4, -4); }],
  cuisinette: [420, 480, 330, 290, () => { // frigo et petit comptoir
    boite(0, .85, 0, 1, 0, 1.95, '#4a7f9c', '#2c5a7c', '#26496c', 8); plan('Y', .85, .06, 1.88, () => { plein(rr(6, 8, 88, 208, 8), '#0f2f4c'); for (let j = 0; j < 4; j++) { ligne(`M10 ${56 + j * 50} h80`, 3, '#4a9cc0'); for (let i = 0; i < 5; i++) plein(rr(13 + i * 16, 24 + j * 50, 11, 30, 3), [VERT, ROSE, JAUNE, CYAN, ORANGE][(i + j * 2) % 5], .9); } }); neon(trace([[.85, .08, 1.9], [.85, .94, 1.9]]), CYAN, 5, .8);
    boite(0, .8, 1.05, 2.36, 0, .92, '#3b2f7c', '#2a2160', '#30266c', 5); for (const y of [1.1, 1.73]) plan('Y', .8, y, .82, () => { plein(rr(3, 4, 68, 88, 5), '#3d3280'); ligne('M28 16 h18', 4, '#8d7fd0'); }); boite(-.02, .86, 1.03, 2.4, .92, 1, '#d9c7ee', '#9a86c4', '#8573b4', 5); neon(trace([[.87, 1.08, .9], [.87, 2.36, .9]]), ROSE, 4, .8);
    boite(.12, .6, 1.2, 1.75, 1, 1.62, '#5a4a9c', '#2f2666', '#3a3078', 6); plan('Y', .6, 1.24, 1.56, () => { plein(rr(6, 5, 46, 14, 4), ROSE); plein(rr(11, 26, 36, 38, 4), '#151035'); plein(rr(22, 46, 15, 16, 3), '#f1eafc'); }); for (const y of [1.93, 2.15]) { const [a, b] = P(.42, y, 1); g.save(); g.translate(a, b); g.scale(.85, .85); mug(0, -10); g.restore(); } }],
  serveurs: [260, 420, 120, 330, f => { ombre(0, 20, 100, 40); for (const y of [0]) { boite(-.5, .5, -.35, .35, 0, 2.1, '#3b3275', '#1a1540', '#231c50', 6); plan('X', -.46, .35, 2.04, () => { plein(rr(4, 4, 104, 236, 5), '#0d0a26'); for (let j = 0; j < 9; j++) { plein(rr(10, 12 + j * 25, 92, 18, 3), '#1c1748'); for (let i = 0; i < 6; i++) if (hash('r' + i + j) % 4 && (!f || hash('v' + i + j + f) % 4)) plein(rond(20 + i * 11, 21 + j * 25, 2.8), [VERT, CYAN, ROSE][hash('k' + i + j) % 3]); ligne(`M82 ${21 + j * 25} h14`, 3, '#3b3275'); } }); neon(trace([[-.5, .35, 2.1], [.5, .35, 2.1]]), CYAN, 4, .8); } }, [700, 6]],
};
const borne = (i, f) => HABIT.borne ? HABIT.borne(i, f) : image(`borne${i}|${f}`, 220, 400, 105, 300, () => { // dos au mur droit, face à nous
  const k = i ? VIOLET : ROSE; ombre(0, 16, 80, 34); boite(-.42, .42, -.35, .35, 0, 1.95, melange(k, NUIT, .45), melange(k, NUIT, .55), melange(k, NUIT, .68), 6); boite(-.42, .42, .3, .62, .78, .9, melange(k, NUIT, .3), melange(k, NUIT, .5), melange(k, NUIT, .65), 5);
  plan('X', -.42, .35, 1.95, () => { plein(rr(7, 7, 88, 26, 5), JAUNE); ligne('M24 20 h14 M46 20 h30', 6, '#a8433c'); plein(rr(9, 42, 84, 78, 6), '#0c1040'); for (let q = 0; q < 3; q++) for (let r = 0; r < 4; r++) if ((q + r + f) % 3) plein(rr(18 + r * 18, 50 + q * 14, 11, 8, 2), [VERT, CYAN, ROSE][q]); plein(rr(40 + (f % 3) * 12, 104, 18, 7, 2), '#fff'); });
  neon(trace([[-.42, .35, .05], [-.42, .35, 1.93], [.42, .35, 1.93], [.42, .35, .05]]), k, 3.6, .7); const [a, b] = P(-.2, .48, .9); ligne(`M${a} ${b} v-16`, 4, '#c9c2ee'); plein(rond(a, b - 19, 7), '#ff4f5f'); for (const [q, w] of [[.06, JAUNE], [.2, VERT]]) plein(rond(...P(q, .48, .91), 5, 3.4), w); });
const lit = (k, l) => HABIT.lit ? HABIT.lit(k, l) : image(`lit|${k}|${l ? l.id : ''}`, 570, 520, 345, 205, () => { // tête au mur du fond ; x 0..1.7, y 0..3.05
  const bois = ['#5a479c', '#3b2f74', '#2f2562'], z = .72; g.save(); g.globalAlpha = .42; g.fillStyle = '#0a0720'; g.fill(chemin([P(-.05, -.05), P(1.85, -.05), P(1.85, 3.25), P(-.05, 3.25)], 20)); g.restore();
  boite(0, 1.7, 0, .16, 0, 1.2, ...bois, 10); neon(trace([[.06, .17, 1.16], [1.64, .17, 1.16]]), k, 4, .7);
  boite(0, 1.7, .14, 3.05, .08, .36, ...bois, 8); boite(.06, 1.6, .16, 2.86, .34, .56, '#f1eafc', '#b9a8de', '#9d8cc9', 12); boite(.22, 1.48, .24, .86, .55, .72, '#fff8ff', '#cdbfe8', '#b3a2d8', 16);
  if (l) { const [x, y] = P(.85, .72, .98); forme(`M${x - 56} ${y + 96} C${x - 58} ${y + 40} ${x - 30} ${y + 34} ${x} ${y + 34} C${x + 34} ${y + 34} ${x + 58} ${y + 44} ${x + 56} ${y + 100}Z`, l.pull[0], l.pull[1], -8, -6); g.save(); g.translate(x, y); g.rotate(-.1); tete(l, 'fermes'); g.restore(); }
  const c = melange(k, '#2a1a60', .3), d = melange(k, '#2a1a60', .55), e = melange(k, '#2a1a60', .68), y0 = l ? 1.2 : 1.05; boite(-.04, 1.74, y0, 3.06, .34, z, c, d, e, 18); boite(-.05, 1.75, y0 - .02, y0 + .3, .5, z + .03, melange(k, '#ffffff', .45), melange(k, '#2a1a60', .15), melange(k, '#2a1a60', .3), 14);
  if (l) plan('SOL', .85, 2.1, z + .01, () => { plein(rond(7, 5, 52, 92), d, .45); forme(rond(0, 0, 48, 88), melange(k, '#2a1a60', .18), c, -6, -6); });
  g.save(); g.globalAlpha = .5; for (const [a, b] of [[.35, 1.75], [1.35, 2.05], [.4, 2.65], [1.3, 2.8]]) plan('SOL', a, b, z + .015, () => plein('M0 -11 L3 -3 L11 0 L3 3 L0 11 L-3 3 L-11 0 L-3 -3Z', '#fff')); g.restore();
});
const ecranDuel = f => HABIT.ecranDuel ? HABIT.ecranDuel(f) : image('duel' + f, 420, 500, 205, 330, () => { // grand écran sur son meuble, face à nous ; f : 0 en veille, 1 à 12 pendant la partie
  g.save(); g.globalAlpha = .42; g.fillStyle = '#0a0720'; g.fill(chemin([P(-1.25, -.2), P(1.35, -.2), P(1.35, .5), P(-1.25, .5)], 14)); g.restore();
  boite(-1.25, 1.25, -.2, .28, .06, .5, '#4a3f8c', '#2a2160', '#30266c', 6); boite(-.3, .3, -.05, .2, .5, .6, '#f1eafc', '#a08cd0', '#8b76bd', 4); boite(-.2, .2, -.08, .02, .5, .72, '#1e1842', '#151035', '#151035');
  boite(-1.22, 1.22, -.08, .06, .68, 1.98, '#3b3275', '#0d0a26', '#231c50', 8); neon(trace([[-1.22, .07, .68], [-1.22, .07, 1.98], [1.22, .07, 1.98], [1.22, .07, .68], [-1.22, .07, .68]]), f ? VIOLET : '#4a3f8c', 4, f ? 1 : .2);
  plan('X', -1.13, .07, 1.91, () => { const v = rr(0, 0, 276, 142, 7); g.save(); g.clip(v); const d = g.createLinearGradient(0, 0, 0, 142); d.addColorStop(0, f ? '#1a1458' : '#120e34'); d.addColorStop(1, f ? '#7a2f8c' : '#1d1746'); g.fillStyle = d; g.fillRect(0, 0, 276, 142);
    const R = (x, y, w, h, k) => { g.fillStyle = k; g.fillRect(x, y, w, h); };
    if (!f) { ligne('M116 56 l38 15 l-38 15 Z', 6, '#6a5ab8'); g.restore(); return; }
    plein(rond(138, 84, 40), '#ff8a5a', .75); for (let i = 0; i < 4; i++) R(90, 76 + i * 11, 96, 3 + i, '#5a2a80'); R(0, 114, 276, 28, '#2a1560'); R(0, 114, 276, 3, ROSE);
    R(14, 11, 104, 10, '#0d0a26'); R(158, 11, 104, 10, '#0d0a26'); const va = 100 - f * 5, vb = 92 - (f * 7 % 60); R(118 - va, 13, va - 2, 6, CYAN); R(160, 13, vb, 6, ROSE); plein(rond(138, 16, 7), JAUNE);
    const q = f % 4, combattant = (x, m, k, coup, saut) => { g.save(); g.translate(x, 114 - saut); g.scale(m, 1); R(-10, -14, 8, 14, melange(k, NUIT, .4)); R(3, -14, 8, 14, melange(k, NUIT, .4)); R(-12, -38, 24, 25, k); R(-13, -62, 26, 22, '#f1eafc'); R(-3, -56, 15, 9, '#0d0a26'); R(2, -53, 3, 4, k); R(8, -53, 3, 4, k); coup ? R(8, -34, 28, 8, melange(k, '#ffffff', .3)) : R(6, -32, 14, 8, melange(k, '#ffffff', .3)); g.restore(); };
    combattant(98 + (f % 3) * 5, 1, CYAN, q === 1, q === 3 ? 20 : 0); combattant(180 - (f % 5) * 4, -1, ROSE, q === 2, q === 0 ? 14 : 0);
    if (q === 1 || q === 2) { const x = q === 1 ? 152 : 124; plein(`M${x} 60 l5 12 l13 2 l-11 7 l4 13 l-11 -8 l-11 8 l4 -13 l-11 -7 l13 -2Z`, JAUNE); }
    g.restore(); plein('M20 0 H70 L20 142 H0 V60Z', '#fff', .05); });
});
const cafetiere = f => HABIT.cafetiere ? HABIT.cafetiere(f) : image('cafe' + f, 230, 420, 110, 320, () => { // f : 0 au repos, 1 à 3 pendant qu'elle coule
  const N = .92; ombre(0, 14, 78, 32); boite(-.42, .42, -.35, .4, 0, N, '#3b2f7c', '#2a2160', '#30266c', 5); plan('X', -.42, .4, N - .06, () => { plein(rr(6, 5, 90, 88, 5), '#3d3280'); ligne('M42 16 h18', 4, '#8d7fd0'); }); boite(-.45, .45, -.37, .44, N, N + .08, '#d9c7ee', '#9a86c4', '#8573b4', 5); neon(trace([[-.44, .45, N - .02], [.44, .45, N - .02]]), AMBRE, 4, .8);
  boite(-.34, .34, -.3, .12, N + .08, N + .86, '#6a55b4', '#352a70', '#3f3382', 7); boite(-.34, .34, .1, .3, N + .6, N + .86, '#6a55b4', '#352a70', '#3f3382', 6); boite(-.34, .34, .1, .34, N + .08, N + .13, '#2a2160', '#1a1540', '#231c50', 3);
  plan('X', -.34, .3, N + .86, () => { plein(rr(7, 5, 69, 21, 5), '#151035'); neon('M15 11 h12 v5 q0 5 -6 5 q-6 0 -6 -5 z M28 12 q5 1 0 6', AMBRE, 2.6, .5); for (const [i, k] of [ROSE, CYAN, VERT].entries()) plein(rond(45 + i * 11, 15.5, 3.4), k); });
  const [x, y] = P(-.02, .22, N + .13); for (const q of [-7, 7]) ligne(`M${x + q} ${y - 60} v8`, 5, '#151035'); if (f) ligne(`M${x} ${y - 52} V${y - 24}`, 3.5, '#8a4a34'); g.save(); g.translate(x, y); g.scale(.95, .95); mug(0, -11); g.restore();
  if (f) for (const q of [-5, 5]) ligne(`M${x + q} ${y - 26 - f * 5} q-5 -7 0 -12 q5 -6 0 -11`, 2.6, 'rgba(255,255,255,.4)');
  for (const [a, b] of [[.2, -.2], [.05, -.22]]) { const [u, v] = P(a, b, N + .86); g.save(); g.translate(u, v); g.scale(.75, .75); mug(0, -11); g.restore(); }
});
const dessinDe = n => HABIT.meubles?.[n] || MEUBLES[n], meuble = (n, i = 0) => { const [w, h, ox, oy, f] = dessinDe(n); return image('m' + n + (i || ''), w, h, ox, oy, () => f(i)); }; // i : l'image, pour ceux qui bougent

// ---------- Feu ----------
// Un agent qui fait chauffer le PC met le feu à son poste. n : 1 des flammèches sortent de l'unité centrale, 2 elle brûle, 3 tout le bureau brûle.
// devant : devant l'écran, ou derrière lui. f : 0 à 7, une boucle sans raccord. Même origine que le bureau.
function flamme(x, y, w, h, f, n) {
  const a = (f + n * 3) / 8 * Math.PI * 2, H = h * (.88 + .1 * Math.sin(a) + .06 * Math.sin(a * 2 + n)), d = w * .3 * Math.sin(a + 1.3 + n);
  for (const [k, q] of [['#f0431c', 1], ['#ff8a2a', .7], ['#ffe08a', .4]]) { const W = w * q, T = H * q; plein(`M${x - W / 2} ${y - T * .2} C${x - W * .64} ${y - T * .52} ${x - W * .1 + d * q * .3} ${y - T * .6} ${x + d * q} ${y - T} C${x + W * .16 + d * q * .4} ${y - T * .64} ${x + W * .66} ${y - T * .5} ${x + W / 2} ${y - T * .2} C${x + W * .42} ${y + T * .05} ${x - W * .42} ${y + T * .05} ${x - W / 2} ${y - T * .2}Z`, k, .94); }
}
const feu = (n, devant, f) => image(`feu|${n}|${devant}|${f}`, ...(n < 2 ? [180, 270, 160, 150] : [470, 570, 310, 350]), () => {
  const F = l => l.forEach(([x, y, z, w, h], i) => flamme(...P(x, y, z), w, h, f, i));
  const lueur = (x, y, z, r) => { const [a, b] = P(x, y, z), d = g.createRadialGradient(a, b, 0, a, b, r); d.addColorStop(0, 'rgba(255,120,40,1)'); d.addColorStop(1, 'rgba(255,90,20,0)'); g.save(); g.globalAlpha = (HABIT.claire ? .3 : .42) + .06 * Math.sin(f / 4 * Math.PI); g.fillStyle = d; g.fill(rond(a, b, r)); g.restore(); };
  const fumee = (x, y, z, h, r) => { const [a, b] = P(x, y, z); for (const j of [2, 1, 0]) { const e = (f / 8 + j) / 3; plein(rond(a - e * 60 + Math.sin(e * 7) * 9, b - e * h, r * (.5 + e)), HABIT.fumee, .34 * Math.sin(Math.PI * e)); } };
  const etincelles = (x, y, z, l, h, m) => { const [a, b] = P(x, y, z); for (let j = 0; j < m; j++) { const e = (f / 8 + j * .37) % 1; plein(rond(a + Math.sin(j * 2.4) * l + Math.sin(e * 6 + j) * 6, b - e * h, 3.4 * (1 - e) + .8), j % 2 ? '#ff9d3a' : '#ffd98a', 1 - e * .6); } };
  if (HABIT.gens) { // pas de tour d'ordinateur : un brasier au pied de l'établi, à son coin droit
    if (!devant) return; const k = [0, .8, 1, 1.35][n]; lueur(1, 1.34, .2, 70 * k + 20); if (n > 1) fumee(1, 1.34, .9 * k, 120, 22 * k);
    F([[1.02, 1.3, 0, 40, 84], ...(n > 1 ? [[.84, 1.42, 0, 30, 58], [1.18, 1.2, 0, 28, 54]] : []), ...(n > 2 ? [[.66, 1.5, 0, 24, 40], [1, 1.46, 0, 34, 66]] : [])].map(([x, y, z, w, h]) => [x, y, z, w * k, h * k])); etincelles(1, 1.34, .4, 24 * k, 130 * k, n * 2 + 1); return;
  }
  if (!devant) { lueur(0, 1, ZB, 200); fumee(-.75, .95, 1.75, 120, 30); F([[1.1, .68, ZB, 34, 78], [.86, .67, ZB, 28, 58], [-.2, .67, ZB, 28, 50], [-.45, .67, ZB, 32, 70], [-.7, .68, ZB, 38, 104], [-.94, .72, ZB, 44, 132], [-.97, .98, ZB, 38, 104], [-.97, 1.2, ZB, 34, 86]]); return; }
  if (n === 1) { lueur(.7, 1.36, .55, 72); F([[.83, 1.36, .5, 20, 40], [.62, 1.36, .46, 27, 62]]); etincelles(.7, 1.36, .7, 18, 90, 3); return; }
  const k = n > 2 ? 1.15 : 1; lueur(.72, 1.36, .5, 118 * k); if (n < 3) fumee(.7, 1.36, 1.45, 110, 24);
  if (n > 2) F([[1.2, .72, 1.02, 30, 58], [1.2, .94, 1.02, 34, 78], [1.2, 1.18, 1.02, 34, 72]]);
  F([[1.02, 1.12, .3, 30, 70], [.95, 1.36, .28, 36, 98], [.5, 1.36, .28, 36, 92], [.72, 1.37, .2, 48, 140]].map(([x, y, z, w, h]) => [x, y, z, w * k, h * k]));
  if (n > 2) F([[-.95, 1.42, 1.02, 38, 84], [-.74, 1.42, 1.02, 32, 60], [-.52, 1.43, 1.02, 28, 40], [-.3, 1.42, 1.02, 24, 30], [-.08, 1.43, 1.02, 26, 35], [.14, 1.42, 1.02, 26, 34], [.36, 1.43, 1.02, 32, 54], [.62, 1.43, 1.02, 36, 74], [.9, 1.43, 1.02, 36, 66], [1.12, 1.43, 1.02, 32, 56]]);
  etincelles(.7, 1.36, .9, 40, 150, 5); if (n > 2) etincelles(-.6, 1.2, 1.3, 60, 170, 6);
});
