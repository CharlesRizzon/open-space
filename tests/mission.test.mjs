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

test('Semaine actualise aussi un petit index et cesse de lire à la fin ou en quittant', async () => {
  const page = f => fs.readFileSync(path.join(import.meta.dirname, '..', f), 'utf8');
  const elements = {}, onglets = {}, rappels = new Set();
  const elt = (nom, classe, ...enfants) => ({
    enfants, dataset: {}, style: { setProperty() {} }, setAttribute() {}, addEventListener() {},
    replaceChildren(...l) { this.enfants = l; }, append(...l) { this.enfants.push(...l); }
  });
  const parId = id => elements[id] ??= elt(id);
  let complet = false;
  const fetch = async () => ({ json: async () => ({
    de: 1, a: 604800001, etat: { total: 5, fait: complet ? 5 : 1, enCours: !complet },
    projets: [{ nom: 'Atelier', temps: 0, jours: Array(7).fill(0), demandes: 5, pannes: 0, commits: [],
      conversations: complet ? [{}, {}, {}, {}, { motif: 'test' }] : [{}] }]
  }) });
  vm.runInNewContext(page('semaine.js'), {
    VUES_ONGLETS: onglets, parId, elt, document: { createElement: elt, addEventListener() {} },
    DEMO: false, fetch, AbortSignal, motifsReprise: { test: 'Test oublié' },
    nuance: x => x, teinte: () => '', pluriel: (n, mot) => n + ' ' + mot,
    setTimeout: f => { rappels.add(f); return f; }, clearTimeout: f => rappels.delete(f)
  });
  const ouvrir = async () => { onglets.semaine.arriver(); await dormir(0); };
  await ouvrir();
  assert.equal(rappels.size, 1);
  assert.equal(parId('s-copier').disabled, true);
  assert.match(parId('s-note').textContent, /1 sur 5/);
  complet = true; await [...rappels][0]();
  assert.equal(rappels.size, 0);
  assert.equal(parId('s-copier').disabled, false);
  assert.equal(parId('s-note').textContent, '');
  assert.match(JSON.stringify(parId('s-corps').enfants), /5 conversation · 1 reprise/);
  complet = false; await ouvrir(); onglets.semaine.quitter();
  assert.equal(rappels.size, 0);
});

test('Critère local, validation limitée au rendu et reprises distinctes par semaine', { timeout: 60000 }, async t => {
  const racine = fs.mkdtempSync(path.join(os.tmpdir(), 'open-space-mission-'));
  const d = (...p) => path.join(racine, ...p), id = 'claude:menu', fin = Date.now() - 15000;
  const donnees = d('donnees'), journal = d('claude', 'projects', 'p', 'menu.jsonl'), fichier = d('donnees', 'taches.json');
  fs.mkdirSync(path.dirname(journal), { recursive: true }); fs.mkdirSync(donnees);
  const gardee = { id, t: fin, equipe: 'claude', nom: 'Menu', projet: 'Demo', type: 'fini', texte: 'Prêt.', lien: 'claude://exemple' };
  fs.writeFileSync(fichier, JSON.stringify({ gardees: { [id]: gardee, 'claude:attente': { ...gardee, id: 'claude:attente', attente: "J'attends ton accord." } } }));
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
  assert.equal((await q()).valide, undefined);
  assert.equal((await lire('fil?id=' + id)).precision, 'Garde la manette');
  await agir('critere', 'x'.repeat(501), id, 400);
  await agir('critere', 'Premier'); await agir('critere', 'Start ouvre le menu');
  await agir('validerResultat', { t: fin, oui: true }, 'claude:attente', 400);
  await agir('validerResultat', { t: fin - 1, oui: true }, id, 400);
  assert.equal((await agir('corriger', { t: fin })).valide, undefined);
  for (let i = 0; i < 50 && !sortie.includes('OUVRIR'); i++) await dormir(20);
  assert.match(sortie, /OUVRIR claude:\/\/exemple/);
  assert.equal((await agir('validerResultat', { t: fin, oui: true })).valide, true);
  await agir('motifReprise', { t: fin, motif: 'invalide' }, id, 400);
  for (const motif of ['sans', 'test', 'objectif']) await agir('motifReprise', { t: fin, motif });
  await agir('motifReprise', { t: fin - 7 * 86400000, motif: 'autre' });
  await arreter(); await demarrer();
  const apres = await q();
  assert.deepEqual([apres.valide, apres.critere, apres.motif], [true, 'Start ouvre le menu', 'objectif']);
  const semaine = async () => (await lire('semaine?decalage=' + (new Date(fin).getDay() === 0 && new Date().getDay() === 1 ? -1 : 0))).projets.flatMap(p => p.conversations).find(c => c.id === id);
  for (let i = 0; i < 50 && !await semaine(); i++) await dormir(200);
  assert.equal((await semaine()).motif, 'objectif');
  assert.equal((await agir('validerResultat', { t: fin, oui: false })).valide, undefined);
  await agir('validerResultat', { t: fin, oui: true });
  await agir('critere', ''); await agir('motifReprise', { t: fin, motif: '' });
  assert.equal((await semaine()).motif, undefined);
  await arreter();
  const suivi = JSON.parse(fs.readFileSync(fichier));
  assert.equal(Object.keys(suivi.reprises).length, 1);
  suivi.gardees[id].t += 1000;
  fs.writeFileSync(fichier, JSON.stringify(suivi));
  await demarrer();
  assert.equal((await q()).valide, undefined);
  assert.equal((await lire('fil?id=' + id)).critere, undefined);
  await agir('vu', null);
  assert.equal(await q(), undefined);
  assert.equal(fs.readFileSync(journal, 'utf8'), lignes);
});
