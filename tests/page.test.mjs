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

test('les conversations au travail passent avant la date du dernier échange, sans gonfler le compte avec les sous-agents', () => {
  const source = fs.readFileSync(path.join(import.meta.dirname, '..', 'lanceur.js'), 'utf8');
  const agent = (projet, extra) => ({ projet, etat:'travail', ...extra });
  const derniers = [agent('Deux'), agent('Deux'), agent('Un'), agent('Égalité', {chef:'Un'}), agent('Essai', {essai:true}), agent('Pause', {etat:'pause'})];
  const classer = vm.runInNewContext(source.match(/^function classerProjets[\s\S]*?^}/m)[0] + ';classerProjets', {derniers});
  const projets = ['Essai','Pause','Égalité','Récent','Un','Deux'].map((nom,i) => ({nom, t:[0,1,1,3,2,1][i], nombre:i}));
  assert.deepEqual(Array.from(classer(projets), p => p.nom), ['Deux','Un','Récent','Égalité','Pause','Essai']);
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

test("l'horloge n'est réécrite qu'une fois par minute, et jamais en retard", () => {
  const source = fs.readFileSync(path.join(import.meta.dirname, '..', 'bureau.js'), 'utf8'), monde = { t: new Date(2026, 11, 31, 23, 58, 59, 999).getTime() };
  const lire = vm.runInNewContext(source.match(/^let minuteVue[\s\S]*?^const heureEtDate.*$/m)[0].replace('instant()', 'monde.t') + ';heureEtDate', { monde });
  assert.equal(lire()[0], '23:58'); monde.t += 1; const minute = lire(); assert.equal(minute[0], '23:59');
  monde.t += 59_999; assert.equal(lire(), minute, 'même minute, même texte'); monde.t += 1; assert.equal(lire()[0], '00:00'); assert.match(lire()[1], /1/, 'et la date suit à minuit');
});

test("chaque blocage a sa pose, et l'attente se voit après 10 puis 30 minutes", () => {
  const lire = f => fs.readFileSync(path.join(import.meta.dirname, '..', f), 'utf8'), { patience, ronfle, poseSignal, enPanne, VISAGES, ICONES_SIGNAL, aLeurPoste } = vm.runInNewContext(`const JAUNE = '';${lire('signaux.js').replace("'use strict';", '')};${lire('bureau.js').match(/^function aLeurPoste[\s\S]*?^}/m)[0]};({ patience, ronfle, poseSignal, enPanne, VISAGES, ICONES_SIGNAL, aLeurPoste })`);
  const now = 1e12, a = (min, x) => ({ etat: 'attend', signal: 'question', depuis: now - min * 60000, ...x });
  assert.deepEqual([0, 9, 10, 29, 30, 600].map(m => patience(a(m), now)), [0, 0, 1, 1, 2, 2]); assert.equal(patience(a(600, { signal: 'panne' }), now), 0, 'une panne ne s\'impatiente pas'); assert.equal(patience(a(600, { etat: 'travail' }), now), 0); assert.equal(patience(a(0, { depuis: 0 }), now), 0, 'heure inconnue');
  assert.deepEqual([[0, false], [0, true], [14, true], [15, true], [90, true]].map(([m, fini]) => ronfle(a(m), fini, now)), [true, false, false, true, true], '« Zzz » après 15 minutes en zone AFK');
  assert.equal(poseSignal(a(12, { signal: 'plan' }), now, true), 'plan|1|m'); assert.ok(enPanne(a(1, { signal: 'coupe' })) && !enPanne(a(1)));
  for (const s of ['question', 'accord', 'plan', 'panne', 'coupe']) assert.ok(ICONES_SIGNAL[s], s); assert.ok(VISAGES.croix && VISAGES.eteint);
  const agents = [{ id: 'a', etat: 'attend', demande: 'accord' }, { id: 'b', etat: 'attend' }, ...'cdef'.split('').map(id => ({ id, etat: 'pause' }))], q = (id, x) => ({ id, type: 'question', t: 1, ...x });
  const signal = Object.fromEntries(aLeurPoste(agents, [q('c', { panne: true }), q('d', { panne: true, coupe: true }), q('e', { accord: {} }), q('f'), q('partie', { panne: true })]).map(x => [x.id, x.signal]));
  assert.deepEqual(signal, { a: 'accord', b: 'question', c: 'panne', d: 'coupe', e: 'accord', f: 'question', partie: 'panne' });
  // en zone AFK : seulement ceux qui ont fini, même s'il te reste un essai. Tous ceux qui attendent gardent leur poste
  const p = (id, x) => ({ id, type: 'fini', t: 1, ...x }), lieux = aLeurPoste([...['fini', 'relu', 'bloque', 'muet', 'chef'].map(id => ({ id, etat: 'pause', action: 'En pause' })), { id: 'aide', chef: 'chef', etat: 'travail', action: '' }, { id: 'relaye', etat: 'pause', relais: 'pret' }, { id: 'stoppe', etat: 'pause', stoppe: true, action: 'En pause' }, { id: 'stoppe-chef', etat: 'pause', stoppe: true, action: 'En pause' }, { id: 'aide-2', chef: 'stoppe-chef', etat: 'travail', action: '' }], [p('fini'), p('relu', { aVoir: 'Il reste ton essai.' }), p('bloque', { attente: "J'attends l'autre session.", autrui: true }), p('chef', { enCours: true }), p('ferme', { reste: true }), p('ferme-bloque', { reste: true, autrui: true, attente: 'La PR attend la relecture de Paul.' }), p('ancien', { attente: "J'attends l'autre session.", autrui: true })]);
  assert.equal(lieux.filter(a => a.etat === 'pause').map(a => a.id).join(), 'fini,relu,relaye,stoppe,ferme'); assert.equal(lieux.filter(a => a.genre === 'cafe').map(a => a.id + ' : ' + a.action).join(), "bloque : En attente,muet : En pause,chef : En attente de son équipe,stoppe-chef : En attente de son équipe,ferme-bloque : En attente d'une relecture"); assert.ok(!lieux.some(a => a.id === 'ancien'));
  // le sujet est chez une autre conversation : à son poste, et sa bulle la nomme. Elle a fini : lui aussi
  const vers = etat => ({ relaye: { id: 'b', nom: 'Décor', etat } }), relayes = aLeurPoste(['r', 's', 'u'].map(id => ({ id, etat: 'pause', action: 'En pause' })).concat({ id: 'b', parent: 's', etat: 'travail', action: '' }), [p('r', { attente: 'Elle attend ton avis.', autrui: true, ...vers('toi') }), p('s', { attente: 'Lancée.', enCours: true, ...vers('travail') }), p('u', vers('fini'))]);
  assert.equal(relayes.map(a => [a.id, a.etat, a.action].join(' ')).join(), 'r travail Relayé à Décor,s travail Relayé à Décor,u pause En pause,b travail ');
  // au travail : celui qui attend garde son poste, avec « En attente », que ce soit ce qu'il a lancé ou quelqu'un d'autre
  const t = (id, action, x) => ({ id, etat: 'travail', genre: 'cafe', attente: true, action, ...x }), places = aLeurPoste([t('build', 'Attend : Build the game'), t('tests', 'Wait for the tests'), t('fin', "Attend la fin d'un travail"), t('reveil', 'Attend avant de reprendre'), t('equipe', 'Attend son équipe', { genre: 'equipe' }), t('pr', 'Attend : Wait until PR 12 is merged')], []);
  assert.deepEqual([...places.map(a => [a.etat, a.genre, a.action].join('|'))], ['travail|cafe|En attente : Build the game', 'travail|cafe|En attente : the tests', "travail|cafe|En attente de la fin d'un travail", 'travail|cafe|En attente avant de reprendre', 'travail|cafe|En attente de son équipe', 'travail|cafe|En attente : Wait until PR 12 is merged']);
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
  } })`, { ctx, K: .5, DPR: 1, cv: { width: 400 }, marge: () => 0, bouge: () => false, nomIA: x => x });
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
  await geste('a', 'vu'); assert.equal(info.hidden, false); reponse.ok = true; await geste('a', 'ouvrir'); assert.equal(defaire.hidden, true, 'il attend encore : l’ouvrir ne le range pas'); await geste('a', 'vu'); assert.deepEqual([info.hidden, defaire.hidden], [true, false], 'réussi : le refus est oublié');
  defaire.hidden = true; const avant = monde.fetch; monde.fetch = async () => { const r = await avant(); monde.lesTaches = []; return r; }; await geste('a', 'ouvrir'); assert.equal(defaire.hidden, false, 'il avait fini : l’ouvrir le range, et ça s’annule');
});

test("Entrée n'ouvre jamais un résultat de la recherche d'avant", async () => {
  const faux = () => { const e = {}, x = { textContent: '', value: '', open: false, enfants: [], style: { setProperty() {} }, dataset: {}, append() {}, addEventListener: (n, f) => { (e[n] ||= []).push(f); }, lancer: (n, v = {}) => Promise.all((e[n] || []).map(f => f({ preventDefault() {}, ...v }))), replaceChildren(...l) { x.enfants = l; }, querySelector: () => x.enfants[0]?.bouton, select() {}, showModal() { x.open = true; }, close() { x.open = false; } }; return x; };
  const parts = {}, parId = id => parts[id] ||= faux(), ouverts = [], attentes = [];
  const elt = (n, k, ...c) => { const x = faux(); if (n === 'li') x.bouton = c[0]; else if (n === 'button') x.click = () => ouverts.push(x.dataset.id); return x; };
  const fetch = u => new Promise(r => attentes.push(() => { const q = decodeURIComponent(u.split('q=')[1]); r({ json: async () => ({ resultats: [{ id: q, nom: q, projet: 'P', equipe: 'claude', extrait: q, ouvrable: true }] }) }); }));
  vm.runInNewContext(source('recherche.js'), { parId, elt, fetch, enSillage: () => undefined, DEMO: false, GRIS: '', lanceur: { open: false }, passe: () => '', nomIA: () => '', nuance: () => '', teinte: () => '', AbortSignal, setTimeout: () => 0, clearTimeout() {}, addEventListener() {}, Date });
  const pause = () => new Promise(r => setImmediate(r)), saisie = parId('r-saisie'), form = parId('r-form');
  saisie.value = 'menu'; await parId('ouvrir-recherche').lancer('click'); attentes.shift()(); await pause(); await form.lancer('submit'); assert.deepEqual(ouverts, ['menu']);
  saisie.value = 'son'; const envoi = form.lancer('submit'); await pause(); assert.deepEqual(ouverts, ['menu'], 'il attend les bons résultats'); attentes.shift()(); await envoi; assert.deepEqual(ouverts, ['menu', 'son']);
  saisie.value = 'chat'; const autre = form.lancer('submit'); await pause(); saisie.value = 'chaton'; attentes.shift()(); await autre; assert.deepEqual(ouverts, ['menu', 'son'], 'la question a changé entre-temps');
  const liste = parId('r-liste');
  assert.equal(liste.enfants[0].bouton.dataset.id, 'son', 'la réponse en retard ne remplace pas la liste');
  const suite = form.lancer('submit');
  saisie.value = 'chatons'; await saisie.lancer('input');
  assert.equal(liste.inert, true, 'la liste précédente est inactive dès la frappe');
  attentes.shift()(); await suite;
  assert.equal(liste.enfants[0].bouton.dataset.id, 'son', 'pas de résultat périmé pendant le délai de frappe');
  const final = form.lancer('submit'); attentes.shift()(); await final;
  assert.equal(liste.inert, false);
  assert.deepEqual(ouverts, ['menu', 'son', 'chatons']);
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



// Le mode Jeu, sans dessin : un champignon par projet, d'autant plus gros qu'il lui reste d'étapes en tout.
function clairiere() {
  const page = source('jeu.js'), prendre = de => page.slice(page.indexOf(de), page.indexOf('\n}\n', page.indexOf(de)) + 3), ligne = de => page.match(new RegExp('^const ' + de + ' .*$', 'm'))[0];
  return vm.runInNewContext([ligne('TAILLES'), ligne('champis'), ligne('rendus'), ligne('grosseur'), prendre('function compter('), prendre('function suivreChampis(')].join('\n') + '\n;({ compter, suivreChampis, champis, degats, grosseur })', { heure: () => 1e9, quetePrincipale: q => q.type === 'fini' && !q.essai, rendu: q => q.type === 'fini' });
}
const agent = (id, projet, fait, total, x) => ({ id, projet, etat: 'travail', ...(total && { avancement: { fait, total } }), ...x }), tache = (id, projet, x) => ({ id, projet, type: 'fini', t: 1e9 - 6e4, ...x });

test('Jeu : chaque projet a son champignon, plus gros quand il a plus d’étapes', () => {
  const j = clairiere(), l = j.compter([agent('a', 'Acme', 3, 8), agent('b', 'Acme', 1, 6), agent('c', 'Bois', 1, 3), agent('d', 'Repos', 0, 9, { etat: 'pause' })], []);
  assert.deepEqual([...l.keys()], ['Acme', 'Bois'], 'aucun champignon pour un projet au repos');
  assert.deepEqual([l.get('Acme').total, l.get('Acme').pv, l.get('Acme').titre, l.get('Acme').roi], [14, 10, 'Roi amanite', true]); assert.deepEqual([l.get('Bois').total, l.get('Bois').pv, l.get('Bois').roi], [3, 2, false]);
  assert.ok(j.grosseur(l.get('Acme'), 9) > j.grosseur(l.get('Bois'), 9));
});

test('Jeu : une étape finie enlève de la vie, et seul un travail rendu met K.-O.', () => {
  const j = clairiere(); j.suivreChampis([agent('a', 'Acme', 1, 4)], []); assert.equal(j.degats.size, 0, 'rien en arrivant');
  j.suivreChampis([agent('a', 'Acme', 3, 4)], []); assert.equal(j.degats.get('Acme').n, 2); assert.equal(j.champis.get('Acme').pv, 1);
  j.suivreChampis([agent('a', 'Acme', 4, 4)], []); assert.deepEqual([j.champis.get('Acme').pv, j.champis.get('Acme').ko], [1, false], 'tant qu’on y travaille, il tient');
  j.suivreChampis([], [tache('a', 'Acme', { etapesFaites: 4 })]); assert.deepEqual([j.champis.get('Acme').pv, j.champis.get('Acme').ko], [0, true]);
  for (const x of [{ valide: true }, { essai: true }, { t: 1e9 - 2 * 36e5 }, { type: 'question' }]) { j.suivreChampis([], [tache('a', 'Acme', x)]); assert.equal(j.champis.size, 0, JSON.stringify(x)); }
});
