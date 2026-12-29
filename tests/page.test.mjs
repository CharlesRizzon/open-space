// La page et ce que l'app emporte. Les règles du moteur sont essayées dans moteur/ (cargo test).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

test("l'app emporte tous les fichiers de la page, et le moteur fabriqué", () => {
  const ici = path.join(import.meta.dirname, '..'), projet = fs.readFileSync(path.join(ici, 'app', 'OpenSpace.csproj'), 'utf8');
  assert.deepEqual(fs.readdirSync(ici).filter(f => /\.(js|css|html)$/.test(f) && !projet.includes(`..\\${f};`) && !projet.includes(`..\\${f}"`)), []);
  assert.ok(projet.includes('bin\\fabrique\\**'));
});

test('« Sans projet » est un choix, même avec un agent du projet précédent sélectionné', () => {
  const source = fs.readFileSync(path.join(import.meta.dirname, '..', 'lanceur.js'), 'utf8');
  const choisir = vm.runInNewContext(source.match(/^function projetInitial[\s\S]*?^}/m)[0] + ';projetInitial');
  const noms = ['Acme', 'Autre'], avant = { dernier: 'Acme' }, sans = { dernier: '', iaSansProjet: 'codex' };
  assert.equal(choisir('', 'Acme', avant, noms), '', 'note sans projet');
  assert.equal(choisir(null, 'Acme', sans, noms), '', 'dernier choix explicite');
  assert.equal(choisir(null, 'Hors projet', avant, noms), '', 'agent sans dossier');
  assert.equal(choisir('Autre', 'Acme', sans, noms), 'Autre', 'projet choisi explicitement');
  assert.equal(choisir(null, 'Autre', avant, noms), 'Autre');
  assert.equal(choisir(null, undefined, { dernier: '', iaSansProjet: null }, noms), 'Acme', 'premier lancement');
});

test('le jour et la nuit suivent le soleil, été comme hiver', () => {
  const avant = process.env.TZ; process.env.TZ = 'Europe/Paris';
  try {
    const source = fs.readFileSync(path.join(import.meta.dirname, '..', 'dessin.js'), 'utf8'), lumiere = vm.runInNewContext(source.match(/^function lumiere[\s\S]*?^}/m)[0] + ';lumiere'), a = (m, j, h, min = 0) => lumiere(new Date(2026, m - 1, j, h, min).getTime());
    for (const [m, j] of [[6, 21], [12, 21], [3, 29], [10, 25]]) { assert.equal(a(m, j, 13).jour, 1); assert.equal(a(m, j, 13).dore, 0); assert.equal(a(m, j, 1).jour, 0); assert.equal(a(m, j, 1).dore, 0); }
    assert.ok(a(6, 21, 20).jour > .9, 'encore plein jour en juin'); assert.equal(a(12, 21, 20).jour, 0, 'nuit noire en décembre');
    assert.ok(a(12, 21, 17).dore > .8 && !a(12, 21, 17).matin, 'coucher en hiver'); assert.ok(a(6, 21, 6).dore > .8 && a(6, 21, 6).matin, 'lever en été');
    const crans = new Set(Array.from({ length: 1440 }, (_, i) => a(12, 21, 0, i).cle)); assert.ok(crans.size < 150, `${crans.size} crans dans la journée`);
  } finally { if (avant === undefined) delete process.env.TZ; else process.env.TZ = avant; }
});

test("chaque blocage a sa pose, et l'attente se voit après 10 puis 30 minutes", () => {
  const lire = f => fs.readFileSync(path.join(import.meta.dirname, '..', f), 'utf8'), { patience, poseSignal, enPanne, VISAGES, ICONES_SIGNAL, aLeurPoste } = vm.runInNewContext(`const JAUNE = '';${lire('signaux.js').replace("'use strict';", '')};${lire('bureau.js').match(/^function aLeurPoste[\s\S]*?^}/m)[0]};({ patience, poseSignal, enPanne, VISAGES, ICONES_SIGNAL, aLeurPoste })`);
  const now = 1e12, a = (min, x) => ({ etat: 'attend', signal: 'question', depuis: now - min * 60000, ...x });
  assert.deepEqual([0, 9, 10, 29, 30, 600].map(m => patience(a(m), now)), [0, 0, 1, 1, 2, 2]); assert.equal(patience(a(600, { signal: 'panne' }), now), 0, 'une panne ne s\'impatiente pas'); assert.equal(patience(a(600, { etat: 'travail' }), now), 0); assert.equal(patience(a(0, { depuis: 0 }), now), 0, 'heure inconnue');
  assert.equal(poseSignal(a(12, { signal: 'plan' }), now, true), 'plan|1|m'); assert.ok(enPanne(a(1, { signal: 'coupe' })) && !enPanne(a(1)));
  for (const s of ['question', 'accord', 'plan', 'panne', 'coupe']) assert.ok(ICONES_SIGNAL[s], s); assert.ok(VISAGES.croix && VISAGES.eteint);
  const agents = [{ id: 'a', etat: 'attend', demande: 'accord' }, { id: 'b', etat: 'attend' }, ...'cdef'.split('').map(id => ({ id, etat: 'pause' }))], q = (id, x) => ({ id, type: 'question', t: 1, ...x });
  const signal = Object.fromEntries(aLeurPoste(agents, [q('c', { panne: true }), q('d', { panne: true, coupe: true }), q('e', { accord: {} }), q('f'), q('partie', { panne: true })]).map(x => [x.id, x.signal]));
  assert.deepEqual(signal, { a: 'accord', b: 'question', c: 'panne', d: 'coupe', e: 'accord', f: 'question', partie: 'panne' });
  // en zone AFK : ceux qui ont fini, et ceux dont le travail attend une relecture. Les autres gardent leur poste
  const p = (id, x) => ({ id, type: 'fini', t: 1, ...x }), lieux = aLeurPoste([...['fini', 'relu', 'bloque', 'muet', 'chef'].map(id => ({ id, etat: 'pause', action: 'En pause' })), { id: 'aide', chef: 'chef', etat: 'travail', action: '' }, { id: 'relaye', etat: 'pause', relais: 'pret' }], [p('fini'), p('relu', { attente: 'En attente de relecture.' }), p('bloque', { attente: 'Je publie ?', poste: true }), p('chef', { enCours: true }), p('ferme', { reste: true }), p('ferme-bloque', { reste: true, poste: true, attente: 'Je publie ?' }), p('ancien', { attente: 'Je publie ?', poste: true })]);
  assert.equal(lieux.filter(a => a.etat === 'pause').map(a => a.id).join(), 'fini,relu,relaye,ferme'); assert.equal(lieux.filter(a => a.genre === 'cafe').map(a => a.id + ' : ' + a.action).join(), 'bloque : En attente,muet : En pause,chef : Attend son équipe,ferme-bloque : En attente'); assert.ok(!lieux.some(a => a.id === 'ancien'));
});

// La mise en forme de la page, avec de faux éléments : ce qu'on teste est l'arbre produit.
const elt = (n, k, ...c) => { const x = { n, childNodes: [], append(...l) { this.childNodes.push(...l); } }; x.append(...c.filter(v => v !== null && v !== undefined && v !== false && v !== '')); return x; };
const code = fs.readFileSync(path.join(import.meta.dirname, '..', 'lire.js'), 'utf8').split('// ---------- La fenêtre')[0].replace(/^const lecture = .*$/m, ''), { miseEnForme } = vm.runInNewContext(code + ';({ miseEnForme })', { elt });
const html = x => typeof x === 'string' ? x : `<${x.n}>${x.childNodes.map(html).join('')}</${x.n}>`, rendre = s => miseEnForme(s).map(html).join('');
test('mise en forme', () => {
  assert.equal(rendre('# Titre\nUn **gras** et `a*b*c`\nsuite'), '<h3>Titre</h3><p>Un <b>gras</b> et <code>a*b*c</code><br></br>suite</p>');
  assert.equal(rendre('Voici :\n- un\n  - deux\n- trois\n\nFin'), '<p>Voici :</p><ul><li><p>un</p><ul><li><p>deux</p></li></ul></li><li><p>trois</p></li></ul><p>Fin</p>');
  assert.equal(rendre('1. a\n\n   ```js\n   x = 1;\n   ```\n\n2. b'), '<ol><li><p>a</p><pre>x = 1;</pre></li><li><p>b</p></li></ol>');
  assert.equal(rendre('| A | B |\n|---|:-:|\n| 1 | `x` |\nFin'), '<div><table><thead><tr><th>A</th><th>B</th></tr></thead><tbody><tr><td>1</td><td><code>x</code></td></tr></tbody></table></div><p>Fin</p>');
  assert.equal(rendre('> cité\n\n---\n[lien](https://x.fr/a_b) snake_case_nom 2 * 3 * 4'), '<blockquote><p>cité</p></blockquote><hr></hr><p><span>lien</span> snake_case_nom 2 * 3 * 4</p>');
  assert.equal(rendre('<img src=x onerror=alert(1)>'), '<p><img src=x onerror=alert(1)></p>', 'du texte, jamais du HTML');
  for (const s of ['```\nsans fin', '- ', '-', '|', '**', '1.', '>', '#', '- a\n -b\n   - c\n1) d', '|a|\n|-|', '***x***', '_ _', '-\n-', '```', '* * *', '  - a\n- b']) assert.ok(Array.isArray([...miseEnForme(s)]), s); // ne se bloque jamais
});

const source = f => fs.readFileSync(path.join(import.meta.dirname, '..', f), 'utf8').replaceAll('\r\n', '\n');
function bulles() {
  const page = source('bureau.js'), code = page.slice(page.indexOf('const POLICE ='), page.indexOf('function etiquetteIA('));
  const ctx = { mesures: 0, measureText(s) { this.mesures++; return { width: s.length * 10 }; } };
  return vm.runInNewContext(code + `\n({ ctx, mesurerLigne, mesurerIA, image(...blocs) {
    indicePlace = 0;
    return blocs.map(b => caser({}, b));
  } })`, { ctx, JEU: false, K: .5, DPR: 1, cv: { width: 400 }, marge: () => 0, bouge: () => false, nomIA: x => x });
}

test('les bulles remesurent le texte si sa place, sa police ou les données changent', () => {
  const { ctx, mesurerLigne, mesurerIA } = bulles();
  const ligne = mesurerLigne('Projet A', 600, 12, 70), agent = { equipe: 'Codex', conso: { cpu: 8 } };
  assert.equal(ligne.texte, 'Projet…');
  assert.equal(ligne.largeur, 70);
  const ia = mesurerIA(agent, 12), avant = ctx.mesures;
  assert.equal(mesurerLigne('Projet A', 600, 12, 70), ligne);
  assert.equal(mesurerIA(agent, 12), ia);
  assert.equal(ctx.mesures, avant);
  assert.equal(mesurerLigne('Projet A', 600, 12, 80).texte, 'Projet A');
  assert.notEqual(mesurerLigne('Projet A', 400, 12, 70), ligne);
  assert.notEqual(mesurerLigne('Projet A', 600, 14, 70), ligne);
  assert.notEqual(mesurerIA(agent, 14).w, ia.w);
  assert.notEqual(mesurerIA({ ...agent, conso: { gpu: 62 } }, 12).cle, ia.cle);
});

test('une bulle déplacée libère sa place et décale les suivantes sans toucher aux précédentes', () => {
  const { image } = bulles(), a = [[10, 100, 40, 120]], b = [[100, 100, 150, 120]], c = [[220, 100, 250, 120]];
  const initiale = image(a, b, b), stable = image(a, b, b);
  assert.notEqual(initiale[2].join(), '0,0');
  assert.equal(stable[2], initiale[2], 'même calcul réutilisé');
  const apres = image(a, c, b);
  assert.equal(apres[0], initiale[0]);
  assert.equal(apres[2].join(), '0,0');
  assert.equal(image(b, b)[1].join(), initiale[2].join());
  assert.equal(image(b)[0].join(), '0,0');
});

test('un geste refusé se dit, et reste lisible au relevé suivant', async () => {
  const b = source('bureau.js'), bout = r => b.match(r)[0], horloge = { t: 1e6 }, etat = { erreurs: [], agents: [], taches: [{ id: 'a', nom: 'Essai', type: 'fini' }] };
  const defaire = { hidden: true, dataset: {}, querySelector: () => ({}) }, info = { hidden: true, textContent: '' }, reponse = { ok: false };
  const monde = { defaire, info, DEMO: false, lesTaches: etat.taches, minuteur: 0, Date: { now: () => horloge.t }, AbortSignal, setTimeout: () => 0, clearTimeout() {}, fetch: async () => ({ ok: reponse.ok, json: async () => etat }) };
  const { geste, recevoir } = vm.runInNewContext(`let finSignal = 0; ${bout(/^function signaler.*$/m)}\nfunction recevoir(d) {${bout(/^  if \(Date\.now\(\) >= finSignal\).*$/m)}}\n${bout(/^async function geste[\s\S]*?^}/m)}\n({ geste, recevoir })`, monde);
  await geste('a', 'ouvrir'); assert.equal(defaire.hidden, true, 'pas de « Traité »'); assert.deepEqual([info.hidden, info.textContent], [false, "La conversation n'a pas pu s'ouvrir."]);
  horloge.t += 3000; recevoir(etat); assert.equal(info.hidden, false); horloge.t += 6000; recevoir(etat); assert.equal(info.hidden, true, 'puis il part');
  await geste('a', 'vu'); assert.equal(info.hidden, false); reponse.ok = true; await geste('a', 'vu'); assert.deepEqual([info.hidden, defaire.hidden], [true, false], 'réussi : le refus est oublié');
});

test("Entrée n'ouvre jamais un résultat de la recherche d'avant", async () => {
  const faux = () => { const e = {}, x = { textContent: '', value: '', open: false, enfants: [], style: { setProperty() {} }, dataset: {}, append() {}, addEventListener: (n, f) => { (e[n] ||= []).push(f); }, lancer: (n, v = {}) => Promise.all((e[n] || []).map(f => f({ preventDefault() {}, ...v }))), replaceChildren(...l) { x.enfants = l; }, querySelector: () => x.enfants[0]?.bouton, select() {}, showModal() { x.open = true; }, close() { x.open = false; } }; return x; };
  const parts = {}, parId = id => parts[id] ||= faux(), ouverts = [], attentes = [];
  const elt = (n, k, ...c) => { const x = faux(); if (n === 'li') x.bouton = c[0]; else if (n === 'button') x.click = () => ouverts.push(x.dataset.id); return x; };
  const fetch = u => new Promise(r => attentes.push(() => { const q = decodeURIComponent(u.split('q=')[1]); r({ json: async () => ({ resultats: [{ id: q, nom: q, projet: 'P', equipe: 'claude', extrait: q, ouvrable: true }] }) }); }));
  vm.runInNewContext(source('recherche.js'), { parId, elt, fetch, DEMO: false, GRIS: '', lanceur: { open: false }, passe: () => '', nomIA: () => '', nuance: () => '', teinte: () => '', AbortSignal, setTimeout: () => 0, clearTimeout() {}, addEventListener() {}, Date });
  const pause = () => new Promise(r => setImmediate(r)), saisie = parId('r-saisie'), form = parId('r-form');
  saisie.value = 'menu'; await parId('ouvrir-recherche').lancer('click'); attentes.shift()(); await pause(); await form.lancer('submit'); assert.deepEqual(ouverts, ['menu']);
  saisie.value = 'son'; const envoi = form.lancer('submit'); await pause(); assert.deepEqual(ouverts, ['menu'], 'il attend les bons résultats'); attentes.shift()(); await envoi; assert.deepEqual(ouverts, ['menu', 'son']);
  saisie.value = 'chat'; const autre = form.lancer('submit'); await pause(); saisie.value = 'chaton'; attentes.shift()(); await autre; assert.deepEqual(ouverts, ['menu', 'son'], 'la question a changé entre-temps');
});

test('une conversation se traite dans son application, sauf accord ou choix local', () => {
  const gestes = vm.runInNewContext(source('bureau.js').match(/^const gestesDe =[\s\S]*?; \/\/ les boutons d'une tâche/m)[0] + '\ngestesDe', { SERIEUX: false, motOuvrir: () => 'Ouvrir' });
  const actions = q => Array.from(gestes(q), ([g]) => g);
  for (const repondre of ['copie', 'direct', 'apres', undefined]) {
    assert.deepEqual(actions({ type: 'question', lien: 'app', repondre }), ['ouvrir', 'tardVu', 'vu']);
    assert.deepEqual(actions({ type: 'fini', lien: 'app', repondre }), ['ouvrir', 'vu']);
  }
  assert.deepEqual(actions({ accord: { entier: true, cle: 1 } }), ['accepter', 'refuser', 'repondre']);
  assert.equal(gestes({ accord: { questions: [{}] } })[0][1], 'Choisir');
});

test("la fenêtre d'un agent montre sa tâche, et son message seulement quand tu dois y répondre", () => {
  const { contenuFil } = vm.runInNewContext(`${source('fil.js').match(/^function contenuFil[\s\S]*?^}/m)[0]};({ contenuFil })`), f = { tache: 'Corrige', entrees: [{ k: 'moi', texte: 'Et la doc' }, { k: 'dit', texte: 'Je publie ?' }, { k: 'fait', texte: 'npm test' }] }, message = (...x) => contenuFil(...x).message;
  assert.deepEqual({ ...contenuFil(f, undefined, true, false) }, { tache: 'Corrige', message: '' }); assert.equal(contenuFil({ attente: 'Va', entrees: [] }, undefined, true, false).tache, 'Va', 'pas encore dans son journal');
  assert.equal(message(f, { type: 'question' }, false, false), 'Je publie ?'); assert.equal(message(f, { type: 'fini' }, false, false), ''); assert.equal(message(f, { type: 'fini' }, false, true), 'Je publie ?', 'le relais montre son dernier message');
  assert.equal(message(f, { type: 'question', panne: 'quota' }, false, false), ''); const pose = { ...f, questions: [{ question: 'A ou B ?' }, { question: 'Quand ?' }] }; assert.equal(message({ ...pose, repondre: 'copie' }, { type: 'question' }, false, false), '', 'ses cartes la disent déjà'); assert.equal(message(pose, { type: 'question', repondre: 'copie' }, true, false), '', 'de même');
  assert.equal(message(pose, { type: 'question' }, true, false), 'A ou B ?\n\nQuand ?', "sans réponse possible d'ici, la question seule, sans ses choix"); assert.equal(message(f, undefined, true, true), '', 'il travaille');
});

test("la fenêtre d'un agent se ferme quand il quitte la pièce", () => {
  const essai = (pieces, x = {}) => {
    const monde = { filDe: 'a', filLa: false, lue: 'a', filRelais: false, filEchos: [], envoiReponse: false, zoneReponse: { hidden: true }, champReponse: { value: '' }, ...x }; monde.lecture = { open: true, close() { this.open = false; } };
    const suivre = vm.runInNewContext(source('fil.js').match(/^function suivreSortie[\s\S]*?^}/m)[0] + ';suivreSortie', monde); for (const p of pieces) suivre(p.map(id => ({ id }))); return monde.lecture.open;
  };
  assert.equal(essai([['a', 'b'], ['b']]), false, 'il part'); assert.equal(essai([['a', 'b'], ['a']]), true, 'un autre part'); assert.equal(essai([['b'], []]), true, "ouverte sur une conversation déjà rangée");
  const ecrit = { zoneReponse: { hidden: false }, champReponse: { value: 'Oui' } }; assert.equal(essai([['a'], []], ecrit), true, 'ta réponse en cours'); assert.equal(essai([['a'], []], { ...ecrit, filRelais: true }), false, 'la demande de relais est écrite par la page');
  assert.equal(essai([['a'], []], { filEchos: ['Oui'] }), true, 'un message retiré de la file reste lisible');
});

// La Vallée, sans dessin : ce que gagne une partie, et ce que le clavier ne fait jamais.
function vallee() {
  const rien = () => {}, touches = {}, gestes = [], fetchs = [], ids = {}, E = () => { const l = {}, x = { hidden: false, dataset: {}, style: {}, l, append: rien, prepend: rien, replaceChildren: rien, setAttribute: rien, focus: rien, contains: () => false, querySelector: () => null, addEventListener: (n, f) => { l[n] = f; }, getContext: () => ({}), getBoundingClientRect: () => ({ left: 0, top: 0 }), clientWidth: 1600, clientHeight: 1000, offsetWidth: 0, width: 0, height: 0 }; return x; };
  const faits = [], c = { console, performance: { now: () => 1000 }, Path2D: class {}, Image: class {}, document: { body: { dataset: {} }, activeElement: null, querySelector: () => null, createElement: E }, elt: (n, k) => { const x = E(); faits.push(x); if (k) x.classe = k; x.balise = n; return x; }, parId: id => ids[id] ||= E(), addEventListener: (n, f) => { touches[n] = f; }, ResizeObserver: class { observe() {} }, setTimeout: f => { f(); return 0; }, clearTimeout: rien, devicePixelRatio: 1, innerWidth: 1600, replie: true, DEMO: false, CALME: true, K: .5, DPR: 1, images: new Map(), LUM: { cle: '' }, fetch: async (u, o) => { fetchs.push(JSON.parse(o.body)); },
    CHAPEAUX: { nu: { haut: 90 } }, HABITS: { taverne: {} }, TEINTS: [[]], TIFS: [[], [], [], [], []], manieDe: () => rien, reveiller: rien, hash: s => [...s].reduce((a, b) => a + b.charCodeAt(0), 0), enPanne: a => a.signal === 'panne', nomCourt: a => a.nom, nomIA: e => e, portrait: () => '', dessinIcone: rien, travailVu: { file: [] }, geste: (...a) => gestes.push(a), lesTaches: [], heure: () => 1e9, feux: new Map(), confier: rien, vigile: null, choisi: null, survol: null, jets: [], cv: {}, cliquerAgent: rien };
  vm.createContext(c); vm.runInContext(source('bureau.js').match(/^const assisDe = .*$/m)[0] + ';globalThis.projetsPresents = projetsPresents;', c); // la vraie règle du mode Fun
  c.scene = c.parId('scene'); vm.runInContext(source('jeu.js').replace(/\}\s*$/, ';globalThis.lieux = () => Object.fromEntries([...terres].map(([nom, t]) => [nom, [...t.places]])); }') + ';globalThis.T = { jouer: (...a) => jouer(...a), entrer: v => entrerJeu(v) };', c); c.T.entrer(true);
  return { ...c.T, lieux: () => ({ ...c.lieux() }), touches, gestes, fetchs, toile: faits.find(x => x.balise === 'canvas'), echelle: () => c.K, carte: faits.find(x => x.balise === 'section'), pierres: () => fetchs.at(-1)?.valeur.pierres.Acme ?? 0 };
}
test('un coffre donne ses pierres une seule fois, et le clavier ne lance aucune action', () => {
  const v = vallee(), a = { id: 'a', nom: 'Menu', projet: 'Acme', equipe: 'codex', etat: 'pause', genre: 'pause', action: '' }, q = { id: 'a', type: 'fini', t: 5000, texte: 'Fini' };
  v.jouer([a], { taches: [q], jeu: { pierres: { Acme: 2 }, pris: {} } }); assert.equal(v.fetchs.length, 0, 'rien de gagné en arrivant');
  v.jouer([], { taches: [] }); assert.equal(v.pierres(), 5); v.jouer([a], { taches: [q] }); v.jouer([], { taches: [] }); assert.equal(v.pierres(), 5, 'après « Annuler », pas deux fois');
  const e = (code, key = code) => v.touches.keydown({ code, key, preventDefault() {}, target: { closest: () => null } }); v.jouer([a], { taches: [q] });
  for (const k of ['KeyE', 'Enter', 'Space', 'KeyE', 'KeyE', 'Space', 'Enter', 'KeyW', 'KeyE']) e(k); assert.deepEqual(v.gestes, []);
  v.carte.hidden = true; e('KeyE'); assert.equal(v.carte.hidden, false, 'E ouvre le panneau des missions'); e('Escape'); assert.equal(v.carte.hidden, true);
});

test('La Vallée : un château seulement pour les projets que le mode Fun affiche', () => {
  const min = 60000, a = (id, projet, etat, x) => ({ id, nom: id, projet, etat, genre: etat === 'travail' ? 'code' : 'pause', action: '', depuis: 1e9, ...x }), fini = id => ({ id, type: 'fini', t: 1000 }), v = vallee();
  const jeu = { pierres: { Ancien: 40, Acme: 2 }, pris: {} }, lieux = () => Object.entries(v.lieux()).map(([nom, l]) => nom.trim() + ':' + [...l].join('+')).sort().join(' ');
  v.jouer([a('a', 'Acme', 'travail')], { taches: [], jeu }); assert.equal(lieux(), 'Acme:a', 'un ancien projet, même plein de pierres, n’a plus de château');
  v.jouer([a('a', 'Acme', 'travail'), a('b', 'Bois', 'travail', { genre: 'cafe' })], { taches: [] }); assert.equal(lieux(), 'Acme:a Bois:b', 'un agent en attente reste chez lui');
  v.jouer([a('a', 'Acme', 'pause', { depuis: 1e9 - 4 * min }), a('b', 'Bois', 'pause', { depuis: 1e9 - 6 * min })], { taches: [fini('a'), fini('b')] }); assert.equal(lieux(), 'Acme:a camp:b', 'cinq minutes après, son coffre attend sans château');
  v.jouer([a('b', 'Bois', 'travail')], { taches: [] }); assert.equal(lieux(), 'Bois:b', 'il s’y remet : son château revient');
  v.jouer([], { taches: [] }); assert.equal(lieux(), '', 'personne');
  assert.equal(v.fetchs.at(-1).valeur.pierres.Ancien, 40, 'les pierres restent');
});

test('La Vallée : une pierre se ramasse au clic, une seule fois et sans geste sur l’agent', () => {
  const v = vallee(), a = { id: 'a', nom: 'Menu', projet: 'Acme', etat: 'travail', avancement: { fait: 1, total: 3 } };
  v.jouer([a], { taches: [] });
  assert.equal(v.fetchs.length, 0);
  // Une terre à droite du village. La première pierre est au pied du monstre.
  const k = v.echelle(), clic = { clientX: 800 + (820 + 70 - 215 + 8 - 260) * k, clientY: 532 + (355 + 46 + 11 - 24 - 50) * k };
  v.toile.l.click(clic);
  assert.equal(v.pierres(), 1);
  assert.equal(v.fetchs[0].valeur.pris.a, 1);
  v.jouer([a], { taches: [] });
  v.toile.l.click(clic);
  assert.equal(v.fetchs.length, 1);
  assert.deepEqual(v.gestes, []);
});
