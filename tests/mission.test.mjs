// De la mission à la reprise, avec le vrai moteur et des données jetables.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import vm from 'node:vm';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { setTimeout as dormir } from 'node:timers/promises';
import { MOTEUR } from './lancer.mjs';

test('Semaine compte uniquement les reprises marquées et ne tranche pas les égalités', () => {
  const page = f => fs.readFileSync(path.join(import.meta.dirname, '..', f), 'utf8');
  const bilan = vm.runInNewContext(page('bilan.js').match(/^const motifsReprise = .*$/m)[0] + '\n' + page('semaine.js').match(/^function bilanReprises[\s\S]*?^}/m)[0] + ';bilanReprises');
  const l = [{ demandes: 8 }, { motif: 'test' }, { motif: 'objectif' }, { motif: 'sans' }, { motif: 'invalide' }];
  assert.equal(bilan(l).reprises.length, 3);
  assert.equal(bilan(l).dominant, '');
  l[2].motif = 'test';
  assert.equal(bilan(l).dominant, 'test');
  assert.equal(bilan(l).parts[0][1], 2);
});

test('Le résumé copié tient en dix lignes et ne répète pas un commit', () => {
  const page = f => fs.readFileSync(path.join(import.meta.dirname, '..', f), 'utf8');
  const semaine = vm.runInNewContext(page('semaine.js') + ';semaineProjets', { pluriel: (n, mot) => n + ' ' + mot + (n > 1 ? 's' : ''), lundiDe: () => +new Date(2026, 11, 21) });
  const projet = (nom, n) => ({ nom, demandes: n, pannes: 0, conversations: Array.from({ length: n }, (_, i) => ({ nom: `Tâche ${i}\nsuite`, demandes: i })),
    commits: [...Array.from({ length: n }, (_, i) => ({ titre: 'Commit ' + i })), { titre: 'Commit 0' }] });
  const tous = semaine.texte(Array.from({ length: 12 }, (_, i) => projet('Projet ' + i, i + 1)), 0, '').split('\n');
  assert.equal(tous.length, 10);
  assert.equal(tous[0], 'Semaine du 21 au 27 décembre');
  assert.match(tous[1], /^- Projet 11 \(12 demandes · 12 conversations · 13 commits\) : Tâche 11 suite ; Tâche 10 suite \(et 10 autres\)\. Commits : Commit 0 ; Commit 1 \(et 10 autres\)$/);
  assert.equal(tous[9], '- Et 4 autres projets');
  const un = semaine.texte([projet('Atelier', 40)], 0, 'Atelier').split('\n');
  assert.equal(un.length, 10);
  assert.equal(un[4], '- Tâche 36 suite (et 36 autres)');
  assert.equal(semaine.texte([{ ...projet('Seul', 1), commits: [] }], 0, 'Seul').split('\n').length, 2);
});

test('Validation limitée au rendu et reprises distinctes par semaine', { timeout: 60000 }, async t => {
  const racine = fs.mkdtempSync(path.join(os.homedir(), '.open-space-mission-')); // pas dans Temp : « Semaine » n'y compte pas les essais jetables
  const d = (...p) => path.join(racine, ...p), id = 'claude:menu', fin = Date.now() - 15000;
  const donnees = d('donnees'), journal = d('claude', 'projects', 'p', 'menu.jsonl'), fichier = d('donnees', 'taches.json');
  fs.mkdirSync(path.dirname(journal), { recursive: true }); fs.mkdirSync(donnees);
  const gardee = { id, t: fin, equipe: 'claude', nom: 'Menu', projet: 'Demo', type: 'fini', texte: 'Prêt.', lien: 'claude://exemple' };
  const gardees = { [id]: gardee, 'claude:attente': { ...gardee, id: 'claude:attente', attente: "J'attends ton accord." } };
  for (const [nom, champs] of Object.entries({ ancien: {}, essai: { essai: true }, aide: { chef: id }, enfant: { parent: id }, sans: { projet: '' } })) {
    const cle = 'claude:' + nom;
    gardees[cle] = { ...gardee, id: cle, ...champs };
  }
  fs.writeFileSync(fichier, JSON.stringify({ gardees, validations: { 'claude:ancien': fin }, criteres: { [id]: 'Start ouvre le menu' } }));
  const lignes = ['Corrige le menu', 'Garde la manette', 'OK merci !'].map((content, i) => JSON.stringify({ type: 'user', timestamp: new Date(fin + i).toISOString(), cwd: racine, message: { role: 'user', content } })).join('\n') + '\n';
  fs.writeFileSync(journal, lignes);
  let moteur, url, sortie;
  const arreter = async () => { if (moteur?.exitCode === null && !moteur.killed) { const fin = once(moteur, 'exit'); moteur.kill(); await fin; } };
  t.after(async () => { await arreter(); fs.rmSync(racine, { recursive: true, force: true, maxRetries: 5 }); });
  const demarrer = async () => {
    sortie = ''; url = '';
    moteur = spawn(...MOTEUR, { env: { ...process.env, BUREAU_APP: '1', BUREAU_DONNEES: donnees, CODEX_HOME: d('codex'), CLAUDE_CONFIG_DIR: d('claude'), BUREAU_ANTIGRAVITY: d('gemini'), APPDATA: d('roaming'), LOCALAPPDATA: d('local') } });
    moteur.stdout.setEncoding('utf8').on('data', x => { sortie += x; const port = sortie.match(/^PORT (\d+)/m); if (port) url = 'http://localhost:' + port[1]; });
    while (!url) await dormir(20);
  };
  const lire = async u => (await fetch(url + '/api/' + u)).json();
  const agir = async (geste, valeur, cible = id, code = 200) => {
    const r = await fetch(url + '/api/tache', { method: 'POST', headers: { Origin: url, 'Content-Type': 'application/json' }, body: JSON.stringify({ id: cible, geste, valeur }) });
    assert.equal(r.status, code, geste); return (await r.json()).taches.find(q => q.id === cible);
  };
  await demarrer();
  const q = async () => (await lire('agents')).taches.find(x => x.id === id);
  const exploits = async () => (await lire('agents')).exploits;
  const un = { valides: 1, aujourdhui: 1, coffres: 1, points: 1, degats: 1 };
  const annule = { valides: 0, aujourdhui: 0, coffres: 1, points: 0, degats: 0 };
  const primeFixee = (q, n) => assert.deepEqual([q.prime, q.primeFixee, q.estimationEnCours], [n, true, undefined]);
  assert.deepEqual(await exploits(), {});
  assert.equal((await q()).valide, undefined);
  assert.equal((await lire('fil?id=' + id)).precision, 'Garde la manette');
  await agir('critere', 'Un critère', id, 400); // retiré : un ancien critère reste dans les données, sans s'afficher
  assert.deepEqual([(await q()).critere, (await lire('fil?id=' + id)).critere], [undefined, undefined]);
  await agir('validerResultat', { t: fin, oui: true }, 'claude:attente', 400);
  await agir('validerResultat', { t: fin - 1, oui: true }, id, 400);
  assert.equal((await agir('corriger', { t: fin })).valide, undefined);
  for (let i = 0; i < 50 && !sortie.includes('OUVRIR'); i++) await dormir(20);
  assert.match(sortie, /OUVRIR claude:\/\/exemple/);
  await agir('validerResultat', { t: fin, oui: false }, 'claude:ancien');
  for (const nom of ['ancien', 'essai', 'aide', 'enfant']) {
    await agir('validerResultat', { t: fin, oui: true }, 'claude:' + nom);
  }
  assert.deepEqual(await exploits(), {}, 'aucun coffre pour une ancienne validation, un essai ou un agent rattaché');
  const premier = await agir('validerResultat', { t: fin, oui: true, prime: 3, etapesFaites: 99 });
  assert.equal(premier.valide, true);
  primeFixee(premier, 1); // les données de la page ne déterminent jamais la prime
  await agir('validerResultat', { t: fin, oui: true });
  const village = { stock: { bois: 0, fer: 0, savoir: 0, vivres: 0, influence: 0 }, niveaux: { chateau: 0, auberge: 0, ateliers: 0 }, pris: {} };
  await agir('villages', { Demo: village });
  assert.deepEqual(await exploits(), { Demo: un });
  await agir('motifReprise', { t: fin, motif: 'invalide' }, id, 400);
  for (const motif of ['sans', 'test', 'objectif']) await agir('motifReprise', { t: fin, motif });
  await agir('motifReprise', { t: fin - 7 * 86400000, motif: 'autre' });
  await arreter(); await demarrer();
  const apres = await q();
  primeFixee(apres, 1);
  assert.deepEqual(await exploits(), { Demo: un });
  assert.deepEqual([apres.valide, apres.motif], [true, 'objectif']);
  const semaine = async () => (await lire('semaine?decalage=' + (new Date(fin).getDay() === 0 && new Date().getDay() === 1 ? -1 : 0))).projets.flatMap(p => p.conversations).find(c => c.id === id);
  for (let i = 0; i < 50 && !await semaine(); i++) await dormir(200);
  assert.equal((await semaine()).motif, 'objectif');
  const retrait = await agir('validerResultat', { t: fin, oui: false });
  assert.equal(retrait.valide, undefined);
  primeFixee(retrait, 1);
  assert.deepEqual(await exploits(), { Demo: annule });
  await arreter();
  const ancien = JSON.parse(fs.readFileSync(fichier));
  const entree = ancien.registreValidations[id + '|' + fin];
  assert.deepEqual(Object.keys(entree).sort(), ['date', 'force', 'prime', 'projet', 'valide']);
  assert.equal(entree.prime, 1);
  // Un registre d'avant les primes reste à un point malgré un bilan désormais plus riche.
  delete entree.prime; delete entree.force;
  ancien.gardees[id].etapesFaites = 3;
  fs.writeFileSync(fichier, JSON.stringify(ancien));
  await demarrer();
  primeFixee(await q(), 1);
  assert.deepEqual(await exploits(), { Demo: annule });
  primeFixee(await agir('validerResultat', { t: fin, oui: true, prime: 3 }), 1);
  assert.deepEqual(await exploits(), { Demo: un });
  await agir('motifReprise', { t: fin, motif: '' });
  assert.equal((await semaine()).motif, undefined);
  await arreter();
  const suivi = JSON.parse(fs.readFileSync(fichier));
  assert.deepEqual(suivi.villages, { Demo: village });
  assert.equal(Object.keys(suivi.reprises).length, 1);
  assert.deepEqual(suivi.criteres, { [id]: 'Start ouvre le menu' });
  suivi.gardees[id].t += 1000;
  fs.writeFileSync(fichier, JSON.stringify(suivi));
  await demarrer();
  assert.equal((await q()).valide, undefined);
  primeFixee(await agir('validerResultat', { t: fin + 1000, oui: true, prime: 1 }), 2);
  await agir('validerResultat', { t: fin, oui: true }, 'claude:sans');
  const deux = { valides: 2, aujourdhui: 2, coffres: 3, points: 3, degats: 3 };
  assert.deepEqual(await exploits(), { Demo: deux, 'Hors projet': un });
  primeFixee(await agir('validerResultat', { t: fin + 1000, oui: false }), 2);
  assert.deepEqual(await exploits(), { Demo: { ...un, coffres: 3 }, 'Hors projet': un });
  primeFixee(await agir('validerResultat', { t: fin + 1000, oui: true, prime: 3 }), 2);
  assert.deepEqual(await exploits(), { Demo: deux, 'Hors projet': un });
  await agir('vu', null);
  assert.equal(await q(), undefined);
  assert.equal(fs.readFileSync(journal, 'utf8'), lignes);
});
