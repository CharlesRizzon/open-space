// Antigravity : son journal traduit, puis le vrai moteur devant de fausses conversations. Ne touche pas aux siennes.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { setTimeout as dormir } from 'node:timers/promises';
import { MOTEUR } from './lancer.mjs';

const D = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'open-space-antigravity-'))), racine = path.join(D, 'gemini', 'antigravity'), donnees = path.join(D, 'donnees'), projet = path.join(D, 'Jeu'), procs = [];
process.env.BUREAU_ANTIGRAVITY = racine; const A = await import('../antigravity.mjs'), { lienNeuf, propre } = await import('../travail.mjs'), { lireTour } = await import('../bilan.mjs');
for (const d of [path.join(racine, 'conversations'), path.join(racine, '..', 'config', 'projects'), donnees, projet]) fs.mkdirSync(d, { recursive: true });
test.after(async () => { for (const p of procs) p.kill(); await dormir(500); fs.rmSync(D, { recursive: true, force: true, maxRetries: 5 }); });

const h = s => new Date(Date.now() - s * 1000).toISOString().replace(/\.\d+Z/, 'Z'), ids = {}, id = nom => ids[nom] ??= `00000000-0000-4000-8000-${String(Object.keys(ids).length + 1).padStart(12, '0')}`;
const moi = (n, s, texte = 'Vas-y') => ({ step_index: n, source: 'USER_EXPLICIT', type: 'USER_INPUT', status: 'DONE', created_at: h(s), content: `<USER_REQUEST>\n${texte}\n</USER_REQUEST>\n<ADDITIONAL_METADATA>\nheure\n</ADDITIONAL_METADATA>` });
const dit = (n, s, content, ...tool_calls) => ({ step_index: n, source: 'MODEL', type: 'PLANNER_RESPONSE', status: 'DONE', created_at: h(s), content, ...(tool_calls.length ? { tool_calls } : {}) });
const rend = (n, s, content = 'ok', x = {}) => ({ step_index: n, source: 'MODEL', type: 'GENERIC', status: 'DONE', created_at: h(s), content, ...x }), lance = (CommandLine, x = {}) => ({ name: 'run_command', args: { CommandLine, toolSummary: 'Compile le jeu', ...x } });
const sommaire = new DatabaseSync(path.join(racine, 'conversation_summaries.db')); sommaire.exec('CREATE TABLE conversation_summaries (conversation_id TEXT, title TEXT, preview TEXT, workspace_uris TEXT, status TEXT, not_fully_idle INT, killed INT, parent_conversation_id TEXT, last_modified_time TEXT)');
function conversation(nom, lignes, { etat = 'IDLE', fond = 0, chef = '', s = 5, pas = [] } = {}) {
  const f = A.journalDe(id(nom)); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, lignes.map(x => JSON.stringify(x) + '\n').join(''));
  sommaire.prepare('INSERT INTO conversation_summaries VALUES (?,?,?,?,?,?,0,?,?)').run(id(nom), nom, '', JSON.stringify([pathToFileURL(projet).href]), 'CASCADE_RUN_STATUS_' + etat, fond, chef, new Date(Date.now() - s * 1000).toISOString().replace('T', ' ').replace('Z', '0000+00:00'));
  const b = new DatabaseSync(path.join(racine, 'conversations', id(nom) + '.db')); b.exec('CREATE TABLE steps (idx INT, step_type INT, status INT, step_payload BLOB)'); pas.forEach(([sorte, statut, texte], i) => b.prepare('INSERT INTO steps VALUES (?,?,?,?)').run(i, sorte, statut, texte ? Buffer.concat([Buffer.from([10, texte.length]), Buffer.from(texte)]) : null)); b.close();
}

test('son journal se lit comme celui de Claude', () => {
  const [u] = A.traduire(moi(0, 9, 'Ajoute un menu')); assert.equal(u.message.content, 'Ajoute un menu', 'sans ce que l\'app ajoute');
  const [a] = A.traduire(dit(1, 8, 'Je regarde.', { name: 'read_file', args: { Path: 'C:\\x\\a.js' } }, lance('npm test'))); assert.equal(a.message.stop_reason, 'tool_use');
  assert.deepEqual(a.message.content.map(b => [b.type, b.name, b.id]), [['text', undefined, undefined], ['tool_use', 'Read', '2'], ['tool_use', 'PowerShell', '3']]);
  const [r] = A.traduire(rend(3, 7, 'raté', { exit_code: 1 })); assert.deepEqual([r.message.content[0].tool_use_id, r.message.content[0].is_error], ['3', true]);
  assert.equal(A.traduire(dit(4, 6, 'Fini.'))[0].message.stop_reason, 'end_turn'); assert.equal(A.traduire({ type: 'INCONNU', created_at: h(1) })[0].type, 'system');
});
test('les liens vers Antigravity et Gemini', () => {
  assert.equal(lienNeuf({ equipe: 'antigravity' }), 'antigravity://open'); assert.equal(lienNeuf({ equipe: 'antigravity', texte: 'a & b', numero: 'n-1' }), 'antigravity://open?prompt=a%20%26%20b&project=n-1');
  assert.equal(lienNeuf({ equipe: 'gemini', texte: 'secret' }), 'https://gemini.google.com/app', 'la demande ne part pas dans le lien'); assert.deepEqual(['antigravity', 'gemini', 'autre'].map(equipe => propre({ equipe, texte: 'x' }).equipe), ['antigravity', 'gemini', 'claude']);
});

test('le moteur suit ses conversations', { timeout: 60_000 }, async () => {
  const ecrit = [moi(0, 60, 'Ajoute un menu'), dit(1, 50, '', { name: 'write_file', args: { Path: 'C:\\Projets\\Demo\\menu.js' } }), rend(2, 49, 'Created file.')];
  conversation('travaille', [moi(0, 60), dit(1, 5, '', lance('npm test'))], { etat: 'RUNNING' });
  conversation('sommaire-en-retard', [moi(0, 60), dit(1, 5, '', lance('npm test'))], { s: 300 }); // le sommaire date d'avant ce tour
  conversation('accord', [moi(0, 60), dit(1, 40, '', lance('npm test'))], { etat: 'RUNNING', pas: [[1, 3], [2, 9]] });
  conversation('finie', [...ecrit, dit(3, 40, 'Le menu est prêt.')]); conversation('demande', [moi(0, 60), dit(1, 40, 'Je publie ?')]);
  conversation('quota', [moi(0, 60), dit(1, 40, '', lance('npm test')), rend(2, 39)], { pas: [[1, 3], [17, 7, 'Individual quota reached. Resets in 1h.']] });
  conversation('annulee', [moi(0, 60), dit(1, 40, '', lance('npm test'))], { pas: [[1, 6]] }); conversation('muette', [moi(0, 2400), dit(1, 2300, '', lance('npm test'))], { etat: 'RUNNING', s: 2300 });
  const fond = x => [moi(0, 60), dit(1, 50, '', lance('build', x)), rend(2, 49, 'Tool is running as a background task with task id: x/task-2', { status: 'RUNNING' }), dit(3, 40, 'Lancé.')];
  conversation('fond', fond(), { fond: 1 }); conversation('serveur', fond({ IsDaemon: true }), { fond: 1 });
  conversation('aide', [moi(0, 60), dit(1, 5, '', lance('npm test'))], { etat: 'RUNNING', chef: id('travaille') }); conversation('aide-finie', [moi(0, 60), dit(1, 5, 'Fait.')], { chef: id('travaille') });
  sommaire.close(); fs.writeFileSync(path.join(racine, '..', 'config', 'projects', 'p.json'), JSON.stringify({ id: id('projet'), projectResources: { resources: [{ gitFolder: { folderUri: pathToFileURL(projet).href } }] } }));

  let port = 0, liens = []; const moteur = spawn(...MOTEUR, { cwd: path.join(import.meta.dirname, '..'), env: { ...process.env, BUREAU_NODE: process.execPath, BUREAU_APP: '1', BUREAU_DONNEES: donnees, CLAUDE_CONFIG_DIR: path.join(D, 'claude'), CODEX_HOME: path.join(D, 'codex') }, stdio: ['pipe', 'pipe', 'inherit'] }); procs.push(moteur);
  fs.writeFileSync(path.join(donnees, 'taches.json'), JSON.stringify({ debut: Date.now() - 3600_000 })); let reste = '';
  moteur.stdout.setEncoding('utf8').on('data', d => { reste += d; const l = reste.split('\n'); reste = l.pop(); for (const x of l) if (x.startsWith('PORT ')) port = +x.slice(5); else if (x.startsWith('OUVRIR ')) liens.push(x.slice(7)); }); while (!port) await dormir(50);
  const lire = async u => (await fetch(`http://localhost:${port}/api/${u}`)).json(), geste = (i, g, valeur) => fetch(`http://localhost:${port}/api/tache`, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: `http://localhost:${port}` }, body: JSON.stringify({ id: i, geste: g, valeur }) });
  const r = await lire('agents'), V = n => r.agents.find(a => a.nom === n), T = n => r.taches.find(t => t.nom === n); assert.deepEqual(r.erreurs, []);
  assert.deepEqual(['travaille', 'sommaire-en-retard', 'accord'].map(n => V(n)?.etat), ['travail', 'travail', 'attend']); assert.equal(V('travaille').equipe, 'antigravity');
  assert.equal(T('finie').type, 'fini'); assert.equal(T('demande').type, 'question'); assert.deepEqual([T('quota').panne, /quota reached/.test(T('quota').texte)], [true, true]); assert.equal(T('annulee'), undefined, 'arrêtée par toi : rien à signaler'); assert.match(T('muette').texte, /Aucun signe/);
  assert.deepEqual([V('fond').etat, V('fond').genre], ['travail', 'cafe']); assert.equal(T('fond'), undefined); assert.equal(T('serveur').type, 'fini', 'un serveur laissé allumé ne le retient pas');
  assert.equal(V('aide').chef, 'antigravity:' + id('travaille')); assert.equal(V('aide-finie'), undefined); assert.ok(!JSON.stringify(r).includes('transcript_full'), 'aucun chemin envoyé à la page');
  // la fiche, puis les liens : l'app pour une conversation existante, le numéro du projet pour une neuve
  assert.deepEqual((await lire('bilan?id=antigravity:' + id('finie'))).fichiers.map(f => f.sorte), ['cree']); assert.equal([...lireTour(A.journalDe(id('finie')), 'antigravity', false, projet).fichiers.values()][0].cwd, projet);
  await geste('antigravity:' + id('demande'), 'ouvrir'); assert.equal(liens.at(-1), 'antigravity://focus');
  moteur.stdin.write(JSON.stringify({ geste: 'ajouterProjet', valeur: projet }) + '\n'); await dormir(500);
  const p = await lire('projets'), jeu = p.projets.find(x => x.dossier === projet); assert.equal(p.ia.find(x => x.id === 'antigravity')?.active, true); assert.equal(jeu?.antigravity, true);
  assert.equal((await geste('', 'lancer', { texte: 'Un son', projet: jeu.nom, equipe: 'antigravity' })).status, 200); await dormir(100); assert.equal(liens.at(-1), `antigravity://open?prompt=Un%20son&project=${id('projet')}`);
  assert.equal((await geste('', 'lancer', { texte: 'Un son', projet: '', equipe: 'gemini' })).status, 200); await dormir(100); assert.equal(liens.at(-1), 'https://gemini.google.com/app');
  // la recherche les trouve aussi
  let c; for (let i = 0; i < 40 && !c?.resultats?.length; i++) { await dormir(500); c = await lire('recherche?q=menu'); } assert.equal(c.resultats[0]?.equipe, 'antigravity');
});
