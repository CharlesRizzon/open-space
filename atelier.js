'use strict';
// ---------- Mode Jeu : les spores, l'Atelier et les panneaux ----------
// Valider un travail fini donne le coup final à son champignon et rapporte 20, 40 ou 60 spores, selon la prime fixée par le moteur (exploits, dans suivi.rs).
// Elles se dépensent à l'Atelier. L'équipement est gardé par projet dans taches.json (jeu.atelier) ; il change l'allure et les sorts, jamais le travail.
const SPORES = 20, PRIX = [[0, 80, 180], [0, 100, 220], [0, 140, 320]], NEUF = [1, 1, 1];
const RAYONS_ATELIER = [
  ['Arme', 'La taille des sorts', ['Un petit sort', 'Un sort plus grand', 'Un sort immense']],
  ['Coiffe', 'Visible de loin', ['Pour débuter', 'Un liseré qui brille', 'L’étoile des plus grands']],
  ['Tenue', 'Un cercle au sol', ['Simple et sobre', 'Un cercle à chaque sort', 'Un grand cercle, et de l’or']],
];
const VESTIAIRE = { mage: ['Mage', 'mage', [['Branche', 'Cristal', 'Bâton ailé'], ['Feutre', 'Étoilé', 'Archimage'], ['Toile', 'Runes', 'Constellation']]], heaume: ['Guerrier', 'guerrier', [['Fer', 'Acier clair', 'Lame d’étoile'], ['Casque', 'Heaume', 'Cimier d’or'], ['Tunique', 'Plastron', 'Armure royale']]], capuche: ['Savant', 'savant', [['Branche', 'Cristal', 'Bâton ailé'], ['Capuche', 'Brodée', 'Étoilée'], ['Toile', 'Runes', 'Constellation']]] };
const LEGENDE = [['feu', 'Il écrit du code'], ['foudre', 'Il lance une commande'], ['givre', 'Il lit'], ['rune', 'Il réfléchit'], ['seve', 'Il cherche en ligne'], ['lame', 'Il teste et vérifie']];

let bourse = 0, jeuVu = {}, ateliers = new Map(), equipementVu = ''; // projet -> { acquis, porte } : [arme, coiffe, tenue], de 1 à 3
const equipementDe = p => ateliers.get(p) || { acquis: NEUF, porte: NEUF };
const coutDe = acquis => acquis.reduce((t, n, i) => t + PRIX[i].slice(0, n).reduce((a, b) => a + b, 0), 0);
const sporesDe = q => (q.prime || 1) * SPORES, coupDe = q => q.estimationEnCours ? 'Coup final' : `Coup final · +${sporesDe(q)} spores`;
function suivreBourse(d) {
  jeuVu = d.jeu || {}; ateliers = new Map(Object.entries(jeuVu.atelier || {}));
  const somme = f => Object.values(d.exploits || {}).reduce((t, x) => t + (f(x) || 0), 0) * SPORES, gain = somme(x => x.points ?? x.valides) + suivreMaitre(somme(x => x.degats)).gagne; suivreArbre(gain, jeuVu.saison); // l'arbre compte tout, même ce qui est dépensé
  bourse = Math.max(0, gain - [...ateliers.values()].reduce((t, e) => t + coutDe(e.acquis), 0));
  const cle = JSON.stringify([...ateliers].sort()); if (cle !== equipementVu) { equipementVu = cle; looks.clear(); portraits.clear(); panneauVu = ''; }
  for (const z of document.querySelectorAll('.bourse')) if (z.textContent !== String(bourse)) z.textContent = bourse;
  if (parId('atelier').open) dessinerAtelier();
}
function vetirJeu(on, avant) { // à l'entrée et à la sortie du mode Jeu, et quand il passe de Light à Dark
  parId('nom-nouvelle').textContent = on ? 'Nouvelle quête' : 'Nouvelle tâche'; travailDessine = atelierVu = ''; croissance = coupMaitre = null; dessins.clear(); if (!on || !avant) { champis.clear(); adieux.clear(); degats.clear(); }
  if (on) for (const z of document.querySelectorAll('.spore')) z.src = imageDe('spore', 40, 40, () => { g.translate(20, 20); grain(20); });
  else if (parId('atelier').open) parId('atelier').close();
}
// Un dessin gardé en image, comme les portraits.
const dessins = new Map();
function imageDe(cle, w, h, f, e = 1) { let u = dessins.get(cle); if (!u) { u = croquis(w, h, e, f).toDataURL(); if (dessins.size > 200) dessins.clear(); dessins.set(cle, u); } return u; }
const img = (k, src, w, h) => { const x = elt('img', k); x.src = src; x.alt = ''; x.width = w; x.height = h; return x; };
const grain = r => { eclaire(0, 0, r, DORE, .7); plein(rond(0, 0, r * .56), '#ffe9a0'); plein(rond(r * .16, r * .16, r * .36), '#ffb93a'); plein(etoile(0, 0, r * .36, 4, .36), '#fff'); }, sporeImg = (n = 18) => img('', imageDe('spore', 40, 40, () => { g.translate(20, 20); grain(20); }), n, n);

// ---------- Le coup final ----------
// Prépare l'adieu du champignon avant que la validation ne le retire de la clairière.
function preparerAdieu(id) {
  const q = enJeu() && lesTaches.find(q => q.id === id), c = q && champis.get(q.projet), m = q && meubles.find(m => m.projet === q.projet); if (!c || !m) return () => {};
  const de = pos(m.x, m.y); return () => { departCoup = [de[0], de[1] - 90]; adieux.set(q.projet, { c: { ...c, ko: true, pv: 0 }, z: grosseur(c, m.place), spores: sporesDe(q) }); reveiller(); };
}
async function coupFinal(id) { const q = lesTaches.find(q => q.id === id); if (q && !q.valide) { await noterMission('validerResultat', id, { t: q.t, oui: true }); rafraichirBilans(id); } }

// ---------- Les panneaux ----------
// Dans « Combats en cours », chaque projet montre son champignon et la vie qui lui reste, puis ses agents.
function rangerCombats(ul, lignes) {
  const li = [...ul.children], l = [];
  for (const [p, c] of [...champis].filter(([, c]) => !c.ko).sort((a, b) => a[0] < b[0] ? -1 : 1)) l.push(ligneCombat(p, c), ...li.filter((_, i) => lignes[i].projet === p));
  ul.replaceChildren(...l, ...li.filter(x => !l.includes(x)));
}
function ligneCombat(p, c) {
  const k = teinte(p), e = especeDe(p), fendu = c.pv <= c.total / 3 ? 2 : c.pv <= c.total * .7 ? 1 : 0, vie = elt('span', 'vie', elt('i')), li = elt('li', 'combat', img('', imageDe(['c', e, fendu, c.roi].join(), 44, 44, (w, h) => { g.translate(w / 2, h * .88); if (c.roi) g.scale(.86, .86); champi(e, 'colere', { nu: true, roi: c.roi, fendu }); }, .23), 44, 44), elt('span', 'c-nom', elt('b', '', p || 'Hors projet'), elt('small', '', c.titre)), vie, elt('small', 'c-reste', `${c.pv} étape${c.pv > 1 ? 's' : ''} restante${c.pv > 1 ? 's' : ''}`));
  li.style.setProperty('--projet', nuance(k)); vie.style.setProperty('--part', c.pv / c.total * 100 + '%'); vie.style.setProperty('--n', c.total > 24 ? 1 : c.total); vie.setAttribute('role', 'img'); vie.setAttribute('aria-label', `Vie du champignon : ${c.pv} sur ${c.total}`); return li;
}
// Les quotas sont des fioles de mana : le niveau dit ce qu'il reste, l'encoche ce qu'il resterait avec un usage régulier.
const fiole = (pct, k, temps) => imageDe(['fiole', Math.round(pct / 4), k, temps == null ? '' : Math.round(temps / 4)].join(), 40, 50, () => {
  g.translate(40, 98); const d = 'M-12 -88 H12 V-62 C36 -52 40 -14 24 -2 Q0 6 -24 -2 C-40 -14 -36 -52 -12 -62Z', y = -4 - 58 * pct / 100; plein(d, CLAIR ? '#ebe6f6' : '#0d0a2a'); g.save(); g.clip(new Path2D(d));
  if (pct) { eclaire(0, -20, 60, k, .6); plein(`M-44 8 V${y} Q-20 ${y - 7} 0 ${y} T44 ${y} V8Z`, k); plein(`M-44 ${y} Q-20 ${y - 7} 0 ${y} T44 ${y} V${y + 7} Q20 ${y + 12} 0 ${y + 6} T-44 ${y + 7}Z`, melange(k, '#ffffff', .5)); } if (temps != null) ligne(`M10 ${-4 - 58 * temps / 100} H40`, 4, CLAIR ? '#3b2f66' : '#ffffff'); g.restore();
  ligne(d, 4.5, CLAIR ? '#8d82b8' : '#cfc6f5'); ligne('M-20 -40 Q-24 -26 -20 -16', 4, '#ffffff'); ligne('M-13 -92 H13', 10, '#a86a5c');
}, .5);
function mana(l, lignes, alertes) {
  const f = lignes.map((p, i) => { const q = l[i], x = elt('div', ['fiole', p.className].filter(Boolean).join(' '), img('', fiole(q.reste, { moyen: '#ff9d4a', bas: '#ff6374' }[q.niveau] || '#8d6bff', q.temps), 40, 50), elt('b', '', `${q.reste} %`), elt('span', '', p.children[0].textContent), elt('small', '', p.lastChild.textContent)); x.title = p.title; return x; });
  return [elt('p', 'titre', elt('span', '', 'Mana · quotas restants'), elt('small', '', 'Se recharge')), elt('div', 'fioles', ...f), ...alertes];
}

// ---------- L'Atelier ----------
let equipe = null, metier = 'mage', element = 'feu', ongletAtelier = 'equipement';
const ONGLETS_ATELIER = { equipement: ['Équipement', 'Valide un travail fini pour gagner des spores. L’équipement grandit les sorts et donne de la force contre les maîtres.'], maitre: ['Maître', 'Chaque coup final le blesse. Plus une équipe est équipée, plus elle frappe fort.'], clairiere: ['Clairière', 'L’arbre grandit avec toutes les spores gagnées, même dépensées. Chaque étape ouvre un ornement ou un décor.'] };
const poupee = (p, coiffe, n) => ({ ...look({ id: 'atelier', projet: p }), id: ['atelier', p, coiffe, ...n].join(), ...habitDe(coiffe, n) });
const equipes = () => [...new Set([...champis.keys(), ...derniers.map(a => a.projet), ...ateliers.keys()])].filter(Boolean).sort();
function ouvrirAtelier() { ouvrirSur('equipement'); }
function ouvrirSur(onglet) { ongletAtelier = onglet; const l = equipes(); if (!l.includes(equipe)) equipe = l.includes(derniers.find(a => a.id === choisi)?.projet) ? derniers.find(a => a.id === choisi).projet : l[0] || null; if (!parId('atelier').open) parId('atelier').showModal(); atelierVu = ''; dessinerAtelier(); if (!CALME && !tourSort) tourSort = setInterval(animerSort, TEMPS); }
let atelierVu = '';
function apercuDe(rayon, n, p) { // la pièce seule, sur fond de sa carte
  const [, m] = VESTIAIRE[metier], N = [1, 1, 1]; N[rayon] = n; const l = poupee(p, metier, N), k = teinte(p), sortK = LUEURS.feu;
  return imageDe(['piece', p, k, metier, rayon, n].join(), 76, 96, (w, h) => {
    if (rayon === 0) { g.translate(w / 2 - 16, h - 84); m === 'guerrier' ? (g.scale(1.25, 1.25), epee(0, 0, .3, sortK, n)) : baton(0, 0, .2, sortK, n); }
    else if (rayon === 1) { g.translate(w / 2 - 6, h * .68); g.scale(1.05, 1.05); tete(l, 'ouverts'); }
    else { g.translate(w / 2, h - 34); g.beginPath(); g.rect(-w, -132, w * 2, 200); g.clip(); hero({ l, geste: 'repos', nu: true, k: sortK }); }
  }, .31);
}
// L'aperçu : ton équipe lance le sort choisi sur un champignon, en boucle.
const SCENE = [null, null, -1, -1, 0, 1, 2, 3, 4, null, null]; let tourSort = 0, pasSort = 0;
function sceneSort(f) {
  const { porte } = equipementDe(equipe), l = poupee(equipe, metier, porte), geste = f === null ? 'vise' : gesteSort(l.metier, f);
  return imageDe(['scene', equipe, teinte(equipe), metier, element, ...porte, f].join(), 280, 236, (w, h) => {
    const X = w - 150, Y = h - 74, mx = 168, my = h - 58, z = .92, k = LUEURS[element] === '#ffffff' ? l.accent : LUEURS[element], [a, b] = departSort(l, false, f ?? 0), x = X + a, y = Y + b;
    if (porte[2] > 1) dans(X, Y, () => { const u = porte[2] > 2 ? 116 : 92; g.scale(1, .5); vif(rond(0, 0, u), k, 4, .9); for (const s of [1, -1]) ligne(etoile(0, 0, s * u * .84, 3, .5), 2.4, k); });
    dans(mx, my, () => { g.scale(z, z); champi(especeDe(equipe), f > 1 ? 'touche' : 'colere', { nu: true }); }); dans(X, Y, () => { ombre(0, 2, 58, 19, .9); hero({ l, geste, k, mine: f === null ? 'ouverts' : 'content' }); });
    if (f !== null) dans(x, y, () => sort(element, mx + 34 - x, my - 80 - y, f, { classe: l.metier, n: porte[0], sol: [mx - x, my - y, z] }));
  }, .42);
}
function animerSort() { const x = parId('at-scene'); if (!parId('atelier').open) { clearInterval(tourSort); tourSort = 0; return; } if (x && equipe) x.src = sceneSort(SCENE[++pasSort % SCENE.length]); }
function dessinerAtelier() {
  const zone = parId('at-corps'), l = equipes(), p = equipe, vu = JSON.stringify([ongletAtelier, gagnees, saison, degatsVus, element, l, p, metier, bourse, l.map(forceDe), equipementDe(p), p && teinte(p)]); if (vu === atelierVu) return; atelierVu = vu;
  const foyer = zone.contains(document.activeElement) && document.activeElement.dataset.at;
  const bouton_ = (cle, k, ...c) => { const b = elt('button', k, ...c); b.dataset.at = cle; return b; }, poser = (...c) => { zone.replaceChildren(onglets, ...c); if (foyer) zone.querySelector(`[data-at="${CSS.escape(foyer)}"]`)?.focus({ preventScroll: true }); };
  const onglets = elt('div', 'at-onglets', ...Object.entries(ONGLETS_ATELIER).map(([k, [nom]]) => { const b = bouton_('onglet|' + k, '', nom); b.setAttribute('aria-pressed', k === ongletAtelier); return b; })); onglets.setAttribute('role', 'group'); onglets.setAttribute('aria-label', 'Atelier'); parId('at-aide').textContent = ONGLETS_ATELIER[ongletAtelier][1];
  if (ongletAtelier === 'clairiere') return poser(dessinerClairiereAtelier(bouton_));
  if (ongletAtelier === 'maitre') return poser(dessinerMaitres(bouton_, l));
  if (!p) return poser(elt('p', 'at-vide', 'Lance une première quête : son équipe pourra s’équiper ici.'));
  const { acquis, porte } = equipementDe(p), [, classe, noms] = VESTIAIRE[metier], [, style, nomsSorts] = CLASSES[classe], parClasse = Object.entries(CLASSES).map(([c, [nom]]) => [nom.toLowerCase(), derniers.filter(a => a.projet === p && look(a).metier === c).length]).filter(([, n]) => n).map(([nom, n]) => pluriel(n, nom)), force = forceDe(p), but = maitreLa || etatMaitre(0);
  const choix = elt('div', 'at-equipes', ...l.map(x => { const b = bouton_('equipe|' + x, '', x); b.style.setProperty('--projet', nuance(teinte(x))); b.setAttribute('aria-pressed', x === p); return b; })); choix.setAttribute('role', 'group'); choix.setAttribute('aria-label', 'Équipe');
  const metiers = elt('div', 'at-metiers', ...Object.entries(VESTIAIRE).map(([k, [nom]]) => { const b = bouton_('metier|' + k, '', nom); b.setAttribute('aria-pressed', k === metier); return b; })); metiers.setAttribute('role', 'group'); metiers.setAttribute('aria-label', 'Classe à regarder');
  const scene_ = img('', sceneSort(CALME ? 2 : null), 280, 236); scene_.id = 'at-scene'; const heros = elt('div', 'at-heros', metiers, elt('p', 'at-style', style), scene_, elt('b', '', nomsSorts[element]), elt('p', '', LEGENDE.find(([k]) => k === element)[1]), elt('p', 'at-membres', parClasse.length ? `Dans l’équipe : ${parClasse.join(', ')}` : 'Chaque agent a sa classe, l’équipe partage l’équipement.'));
  const rayons = elt('div', 'at-rayons', ...RAYONS_ATELIER.map(([nom, aide, effets], i) => elt('section', '', elt('h3', '', nom, elt('small', '', aide)), ...[1, 2, 3].map(v => {
    const prix = PRIX[i][v - 1], a = acquis[i] >= v, sur = porte[i] === v, suite = acquis[i] === v - 1, b = bouton_(['piece', i, v].join('|'), sur ? 'porte' : a ? 'acquis' : suite && bourse >= prix ? 'achetable' : 'cher', img('', apercuDe(i, v, p), 76, 96), elt('span', '', elt('b', '', noms[i][v - 1]), elt('small', '', effets[v - 1]), v > 1 && !a && elt('small', 'at-plus', '+1 force'), sur ? elt('em', '', '✓ Porté') : a ? elt('em', '', 'Porter') : elt('em', 'prix', sporeImg(16), suite ? String(prix) : `Après ${noms[i][v - 2]}`)));
    b.setAttribute('aria-pressed', sur); b.disabled = !a && (!suite || bourse < prix); if (!a) b.title = !suite ? `Prends d’abord « ${noms[i][v - 2]} »` : bourse < prix ? `Il te manque ${prix - bourse} spores` : `Acheter pour ${prix} spores`; return b;
  }))));
  const vers = bouton_('onglet|maitre', 'at-but', img('', portraitMaitre(but.cle, 64, 60, .125, 'mini'), 64, 60), elt('span', '', elt('b', '', `Force ${force} contre ${but.nom}`), elt('small', '', `Un résultat moyen lui enlève ${40 * force} points. Il lui en reste ${nombre(but.reste)}.`)), barreForce(force));
  const sorts = elt('section', 'at-legende', elt('h3', '', `Les sorts du ${CLASSES[classe][0].toLowerCase()}`, elt('small', '', 'La couleur dit ce que fait l’agent. Clique pour voir le sort.')), elt('div', 'at-sorts', ...LEGENDE.map(([k, quoi]) => { const b = bouton_('sort|' + k, '', img('', imageDe(['sort', classe, k].join(), 46, 46, (w, h) => { if (classe === 'savant') { g.translate(w / 2, h - 34); g.scale(.62, .62); sort(k, 0, -80, 2, { classe, sol: [0, 0, 1] }); } else { g.translate(24, h - 30); g.scale(.8, .8); sort(k, w * .85, -h * .6, k === 'feu' || k === 'lame' || classe === 'guerrier' ? 1 : 3, { classe }); } }, .26), 46, 46), elt('span', '', elt('b', '', nomsSorts[k]), quoi)); b.setAttribute('aria-pressed', k === element); return b; })));
  poser(choix, elt('div', 'at-deux', heros, elt('div', 'at-colonne', vers, rayons)), sorts);
}
// Enregistre un choix du jeu sans toucher au reste.
const garderPartie = choix => { const valeur = { pierres: jeuVu.pierres || {}, pris: jeuVu.pris || {}, atelier: jeuVu.atelier || {}, saison: jeuVu.saison, ...choix }; if (DEMO) jeuDemo = valeur; return envoyer('jeu', '', valeur); };
async function equiper(rayon, v) {
  const { acquis, porte } = equipementDe(equipe), A = [...acquis], O = [...porte], achat = v > A[rayon]; if (achat && (v !== A[rayon] + 1 || bourse < PRIX[rayon][v - 1])) return;
  A[rayon] = Math.max(A[rayon], v); O[rayon] = v;
  if (!await garderPartie({ atelier: { ...jeuVu.atelier, [equipe]: { acquis: A, porte: O } } })) signaler('Impossible d’enregistrer l’équipement. Réessaie.');
}
parId('atelier').addEventListener('click', e => {
  if (e.target === e.currentTarget || e.target.closest('#at-fermer')) return parId('atelier').close(); const b = e.target.closest('[data-at]'); if (!b) return; const [g_, a, v] = b.dataset.at.split('|');
  if (g_ === 'piece') return equiper(+a, +v); if (g_ === 'saison') return choisirSaison(a); if (g_ === 'onglet') ongletAtelier = a; else if (g_ === 'sort') { element = a; pasSort = 2; } else if (g_ === 'equiper') { equipe = b.dataset.at.slice(8); ongletAtelier = 'equipement'; } else if (g_ === 'equipe') equipe = b.dataset.at.slice(7); else metier = a; dessinerAtelier();
});
parId('ouvrir-atelier').addEventListener('click', ouvrirAtelier);

// ---------- La démo : ?demo=clairiere&theme=jeu ----------
let jeuDemo = { pierres: {}, pris: {}, atelier: { Atlas: { acquis: [2, 2, 2], porte: [2, 2, 2] }, 'Boréal': { acquis: [2, 1, 1], porte: [2, 1, 1] }, Delta: { acquis: [2, 2, 1], porte: [2, 2, 1] } } };
const COMBATS = [['Écran des réglages', 'code', ['Lire l’écran actuel', 'Écrire le formulaire', 'Brancher la sauvegarde', 'Ajuster les couleurs', 'Relire']], ['Démarrage plus rapide', 'terminal', ['Mesurer le démarrage', 'Compiler', 'Lancer la version allégée', 'Comparer']], ['Notes de version', 'lit', ['Lire les changements', 'Trier', 'Rédiger']], ['Plan de la recherche', 'pense', ['Définir les cas', 'Choisir la méthode', 'Découper le travail']], ['Bibliothèques d’icônes', 'web', ['Chercher les licences', 'Comparer les styles', 'Garder trois pistes']], ['Menu de pause', 'code', ['Écrire le menu', 'Gérer la manette', 'Garder la musique', 'Ranger']], ['Essais de la sauvegarde', 'terminal', ['Lancer les tests courts', 'Tester une panne', 'Vérifier les anciens fichiers']], ['Choisir l’icône', '', []], ['Carte des sentiers', 'code', ['Écrire le tracé', 'Relier les villages', 'Ajouter les noms', 'Vérifier les distances']]];
const ESSAIS = { demo9: { projet: 'Delta', prime: 3, etapesFaites: 6, nom: 'Ranger les réglages', texte: 'Les réglages tiennent sur trois rubriques.', essai: 'Ouvre les réglages et retrouve le choix du son.' }, demo10: { projet: 'Comète', prime: 1, etapesFaites: 2, nom: 'Boussole', texte: 'La boussole suit le nord de la carte.', essai: 'Fais tourner la carte.' } };
const essaiDeQuete = id => DEMO && new URLSearchParams(location.search).get('demo') === 'clairiere' && Object.hasOwn(ESSAIS, id) ? ESSAIS[id] : null;
function simulerCombats(agents) { // chacun avance d'une étape toutes les six secondes, à son tour
  const tour = simulerCombats.tour ?? Math.floor(performance.now() / 6000);
  agents.forEach((a, i) => {
    a.nom = COMBATS[i]?.[0] || essaiDeQuete(a.id)?.nom || a.nom; for (const k of ['logiciels', 'conso', 'contexte', 'relais', 'avancement']) if (i !== 1 || k !== 'conso') delete a[k]; if (a.etat !== 'travail' || !COMBATS[i]) return;
    const [, genre, l] = COMBATS[i], fait = (Math.floor((tour + i) / 3) + i) % l.length; Object.assign(a, { genre, action: l[fait], avancement: { fait, total: l.length, pct: Math.round(fait / l.length * 100), etapes: l.map((titre, j) => ({ titre, etat: j < fait ? 'fait' : j === fait ? 'cours' : 'reste' })) } });
  });
}
const exploitsDemo = () => { let points = 44, degats = 50; for (const [id, m] of missionsDemo) if (m.valide) { const e = ESSAIS[id], prime = e?.prime || 1; m.force ??= forceDe(e?.projet); points += prime; degats += prime * m.force; } return { Atlas: { valides: 14, aujourdhui: 1, coffres: 44, points, degats } }; };
