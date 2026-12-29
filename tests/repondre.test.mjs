// « Répondre », avec le vrai moteur et de faux agents, dans un dossier jetable. Ni Claude ni Codex ne sont lancés.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { DatabaseSync } from 'node:sqlite';
import { setTimeout as dormir } from 'node:timers/promises';
import { MOTEUR } from './lancer.mjs';

const D = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'open-space-repondre-'))), claude = path.join(D, 'claude'), codex = path.join(D, 'codex'), donnees = path.join(D, 'donnees'), projet = path.join(D, 'Clients', 'Acme'), faux = path.join(D, 'faux.mjs'), procs = [];
for (const d of [path.join(claude, 'sessions'), path.join(claude, 'projects', 'p'), codex, donnees, projet]) fs.mkdirSync(d, { recursive: true });
fs.writeFileSync(path.join(claude, '.credentials.json'), '{}'); fs.writeFileSync(path.join(codex, 'auth.json'), '{}');
const CHOIX = { questions: [{ question: 'Quelle couleur ?', header: 'Couleur', multiSelect: false, options: [{ label: 'Rouge', description: 'vif' }, { label: 'Bleu', description: '' }] }, { question: 'Quels fruits ?', header: 'Fruits', multiSelect: true, options: [{ label: 'Pomme', description: '' }, { label: 'Kiwi', description: '' }] }] };
// Il parle comme codex app-server : « panne » se ferme sans lire, le reste demande un accord.
fs.writeFileSync(faux, `import fs from 'node:fs'; import path from 'node:path'; import readline from 'node:readline';
const D = path.dirname(process.env.CODEX_HOME), dire = o => console.log(JSON.stringify(o)), lignes = readline.createInterface({ input: process.stdin }); lignes.on('close', () => process.exit(0));
lignes.on('line', l => { const m = JSON.parse(l); fs.appendFileSync(path.join(D, 'recu.jsonl'), JSON.stringify({ equipe: process.argv[2], methode: m.method, params: m.params, resultat: m.result }) + '\\n');
  if (m.params?.input?.[0].text === 'panne') { console.error('Error: quota épuisé'); process.exit(1); }
  if (m.method === 'thread/resume' && fs.existsSync(path.join(D, 'tenue'))) dire({ id: m.id, error: { code: -1, message: 'thread x already has an active writer' } });
  else if (m.id !== undefined && m.method) dire({ id: m.id, result: m.method === 'thread/start' ? { thread: { id: 'neuf-' + process.pid } } : {} });
  if (m.method === 'turn/start') { const threadId = m.params.threadId; dire({ method: 'turn/started', params: { threadId, turn: {} } }); dire({ id: 90, method: 'item/commandExecution/requestApproval', params: { threadId, itemId: 'i', command: '"C:\\\\Windows\\\\System32\\\\WindowsPowerShell\\\\v1.0\\\\powershell.exe" -Command "npm test"' } }); }
  if (m.id === 90) dire({ method: 'turn/completed', params: { threadId: 'x1', turn: { status: 'completed' } } }); });
`);
const T0 = Date.now() - 60_000, quand = n => new Date(T0 + n * 1000).toISOString();
const conversation = (id, texte) => fs.writeFileSync(path.join(claude, 'projects', 'p', id + '.jsonl'), [{ type: 'user', timestamp: quand(0), cwd: projet, message: { role: 'user', content: 'Fais-le' } }, { type: 'assistant', timestamp: quand(5), cwd: projet, message: { model: 'claude-x', stop_reason: 'end_turn', content: [{ type: 'text', text: texte }] } }].map(x => JSON.stringify(x)).join('\n') + '\n');
const session = (id, pid, plus) => fs.writeFileSync(path.join(claude, 'sessions', id + '.json'), JSON.stringify({ pid, sessionId: id, cwd: projet, name: id, status: 'idle', startedAt: T0, ...plus }));
const dit = text => ({ type: 'message', role: 'assistant', content: [{ type: 'output_text', text }] }), roulement = path.join(codex, 'x1.jsonl'); fs.writeFileSync(roulement, [['task_started', 0, { type: 'task_started' }], ['message', 4, dit('Je garde la version A ?')], ['task_complete', 5, { type: 'task_complete' }]].map(([, n, payload]) => JSON.stringify({ timestamp: quand(n), type: 'event_msg', payload })).join('\n') + '\n');
{ const b = new DatabaseSync(path.join(codex, 'state_1.sqlite')); b.exec('CREATE TABLE threads (id TEXT, rollout_path TEXT, cwd TEXT, source TEXT, thread_source TEXT, title TEXT, name TEXT, model TEXT, originator TEXT, agent_path TEXT, agent_nickname TEXT, updated_at INTEGER, archived INTEGER, sandbox_policy TEXT)');
  b.prepare("INSERT INTO threads VALUES ('x1', ?, ?, 'vscode', 'user', 'Choix', 'Choix', 'gpt-x', 'Codex', '', NULL, ?, 0, '{\"type\":\"read-only\"}')").run(roulement, projet, Math.floor(Date.now() / 1000)); b.close(); }

let moteur, port; const liens = [], occupe = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1e6)'], { stdio: 'ignore' }), codexVu = path.join(D, 'codex.exe'); procs.push(occupe);
fs.copyFileSync(process.execPath, codexVu); procs.push(spawn(codexVu, ['-e', 'setInterval(() => {}, 1e6)'], { stdio: 'ignore' })); // pour que Codex soit vu ouvert
async function demarrer() {
  port = 0; moteur = spawn(...MOTEUR, { cwd: path.join(import.meta.dirname, '..'), env: { ...process.env, BUREAU_NODE: process.execPath, BUREAU_APP: '1', BUREAU_FAUX_AGENT: faux, BUREAU_DONNEES: donnees, CLAUDE_CONFIG_DIR: claude, CODEX_HOME: codex, BUREAU_ANTIGRAVITY: path.join(D, 'gemini'), APPDATA: path.join(D, 'roaming'), LOCALAPPDATA: path.join(D, 'local') }, stdio: ['pipe', 'pipe', 'inherit'] }); procs.push(moteur);
  let r = ''; moteur.stdout.setEncoding('utf8').on('data', d => { r += d; const l = r.split('\n'); r = l.pop(); for (const x of l) if (x.startsWith('PORT ')) port = +x.slice(5); else if (x.startsWith('OUVRIR ')) liens.push(x.slice(7)); }); while (!port) await dormir(50);
}
const lire = async u => (await fetch(`http://localhost:${port}/api/${u}`)).json(), geste = async (id, geste, valeur) => (await fetch(`http://localhost:${port}/api/tache`, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: `http://localhost:${port}` }, body: JSON.stringify({ id, geste, valeur }) })).status;
const jusque = async f => { let r; for (const fin = Date.now() + 30_000; Date.now() < fin; await dormir(300)) { r = f(await lire('agents')); if (r) return r; } assert.fail('rien après 30 s : ' + f); }, recus = () => { try { return fs.readFileSync(path.join(D, 'recu.jsonl'), 'utf8').trim().split('\n').map(x => JSON.parse(x)); } catch { return []; } };
const tache = (r, id) => r.taches.find(t => t.id === id), agent = (r, id) => r.agents.find(a => a.id === id);
const ligne = payload => fs.appendFileSync(roulement, JSON.stringify({ timestamp: new Date().toISOString(), type: 'event_msg', payload }) + '\n');
const accepter = async () => { await jusque(r => r.agents.concat(r.taches).some(x => x.id === 'codex:x1' && x.accord)); assert.equal(await geste('codex:x1', 'accepter', (await lire('fil?id=codex:x1')).accord.cle), 200); for (const fin = Date.now() + 20_000; Date.now() < fin && (await lire('fil?id=codex:x1')).ici;) await dormir(200); };
test.after(async () => { for (const p of procs) p.kill(); await dormir(800); fs.rmSync(D, { recursive: true, force: true, maxRetries: 5 }); });

test("une conversation de Claude s'ouvre dans son app, et rien d'autre ne part d'ici", { timeout: 60_000 }, async () => {
  conversation('c1', 'Je garde la version A ?'); session('c1', occupe.pid, { entrypoint: 'claude-desktop', hostSessionId: 'local_c1' }); await demarrer();
  const rien = async () => { for (const [g, v] of [['repondre', 'oui'], ['reprendreMessage'], ['arreter'], ['accepter', 1], ['choisir', { cle: 1, reponses: [] }]]) assert.equal(await geste('claude:c1', g, v), 400, g); };
  const q = await jusque(r => tache(r, 'claude:c1')); assert.deepEqual([q.type, q.repondre], ['question', undefined], 'une question dans le texte, sans carte'); assert.equal((await lire('fil?id=claude:c1')).repondre, undefined); await rien();
  fs.rmSync(path.join(claude, 'sessions', 'c1.json')); await dormir(1500); assert.equal(tache(await lire('agents'), 'claude:c1').repondre, undefined, 'fermée non plus'); await rien();
  assert.equal(await geste('claude:c1', 'ouvrir'), 200); assert.deepEqual(liens, ['claude://claude.ai/epitaxy/local_c1']); assert.deepEqual(recus(), []);
});

test('des cartes posées dans une autre app se montrent aussi', { timeout: 60_000 }, async () => {
  fs.appendFileSync(path.join(claude, 'projects', 'p', 'c3.jsonl'), [{ type: 'user', timestamp: quand(0), cwd: projet, message: { role: 'user', content: 'Va' } }, { type: 'assistant', timestamp: quand(5), cwd: projet, message: { model: 'claude-x', stop_reason: 'tool_use', content: [{ type: 'tool_use', id: 'q', name: 'AskUserQuestion', input: CHOIX }] } }].map(x => JSON.stringify(x)).join('\n') + '\n');
  fs.writeFileSync(path.join(claude, 'sessions', 'c3.json'), JSON.stringify({ pid: occupe.pid, sessionId: 'c3', cwd: projet, name: 'c3', status: 'busy', startedAt: T0, entrypoint: 'claude-desktop', hostSessionId: 'local_c3' }));
  const q = await jusque(r => tache(r, 'claude:c3')); assert.deepEqual([q.type, q.texte, q.repondre, q.accord], ['question', 'Quelle couleur ? (et une autre question)', undefined, undefined]); assert.equal((await lire('fil?id=claude:c3')).questions.length, 2);
  fs.rmSync(path.join(claude, 'sessions', 'c3.json'));
});

test('Codex : en direct avec ses limites, ou par sa file quand il est ouvert ailleurs', { timeout: 120_000 }, async () => {
  let q = await jusque(r => tache(r, 'codex:x1')); assert.equal(q.repondre, 'direct'); for (const v of ['', '   ', 'x'.repeat(13001), undefined]) assert.equal(await geste('codex:x1', 'repondre', v), 400); assert.equal(await geste('codex:absent', 'repondre', 'oui'), 400); fs.writeFileSync(path.join(D, 'tenue'), '');
  assert.equal(await geste('codex:x1', 'repondre', 'La B'), 200); const a = await jusque(r => agent(r, 'codex:x1')?.action === 'Dans la file de Codex' && agent(r, 'codex:x1')); assert.equal(a.etat, 'travail'); const l = recus(), f = l.find(x => x.methode === 'thread/queue/add'); assert.equal(f.params.input[0].text, 'La B'); assert.ok(!l.some(x => x.methode === 'turn/start'));
  fs.rmSync(path.join(D, 'tenue')); ligne({ type: 'task_started' }); await jusque(r => agent(r, 'codex:x1')?.action !== 'Dans la file de Codex'); ligne(dit('Va pour la B. Je lance les tests ?')); ligne({ type: 'task_complete' });
  await jusque(r => tache(r, 'codex:x1')?.repondre === 'direct'); assert.equal(await geste('codex:x1', 'repondre', 'oui'), 200); q = await jusque(r => tache(r, 'codex:x1')?.accord && tache(r, 'codex:x1')); assert.equal(q.texte, 'Ton accord pour lancer : npm test');
  const r = recus().findLast(x => x.methode === 'thread/resume'); assert.deepEqual([r.params.threadId, r.params.sandbox, r.params.approvalPolicy], ['x1', 'read-only', 'on-request']);
  ligne({ type: 'task_started' }); assert.equal(await geste('codex:x1', 'accepter', q.accord.cle), 200); ligne(dit('Les tests passent.')); ligne({ type: 'task_complete' }); await jusque(r => tache(r, 'codex:x1')?.texte === 'Les tests passent.'); assert.deepEqual(recus().at(-1).resultat, { decision: 'accept' });
  // posée dans son app : une réponse mise dans la file attendrait derrière la question
  await jusque(r => tache(r, 'codex:x1')?.repondre === 'direct'); ligne({ type: 'task_started' }); ligne({ type: 'function_call', name: 'request_user_input', call_id: 'q', arguments: JSON.stringify({ questions: [{ id: 'a', header: 'Suite', question: 'On publie ?', options: [{ label: 'Oui', description: '' }] }] }) });
  q = await jusque(r => tache(r, 'codex:x1')?.type === 'question' && tache(r, 'codex:x1')); assert.deepEqual([q.texte, q.repondre], ['On publie ?', 'copie']); assert.equal((await lire('fil?id=codex:x1')).questions[0].choix[0].nom, 'Oui'); assert.equal(await geste('codex:x1', 'repondre', 'Oui'), 400);
  for (const payload of [{ type: 'function_call_output', call_id: 'q', output: 'ok' }, dit('Publié.'), { type: 'task_complete' }]) ligne(payload);
});

test('une réponse qui ne part pas revient avec son texte', { timeout: 60_000 }, async () => {
  await jusque(r => tache(r, 'codex:x1')?.repondre === 'direct'); assert.equal(await geste('codex:x1', 'repondre', 'panne'), 200); const q = await jusque(r => tache(r, 'codex:x1')?.panne && tache(r, 'codex:x1'));
  assert.deepEqual([q.texte, q.brouillon, q.repondre], ["Ta réponse n'est pas partie : Error: quota épuisé", 'panne', 'direct']);
});

test('un message à un agent qui travaille ailleurs part quand il a fini', { timeout: 120_000 }, async () => {
  const garde = async () => (await lire('fil?id=codex:x1')).garde, partis = () => recus().filter(x => x.methode === 'turn/start').map(x => x.params.input[0].text);
  ligne({ type: 'task_started' }); await jusque(r => agent(r, 'codex:x1')?.etat === 'travail'); assert.equal((await lire('fil?id=codex:x1')).repondre, 'apres'); const n = partis().length;
  assert.equal(await geste('codex:x1', 'repondre', 'Une'), 200); assert.equal(await garde(), 'Une'); assert.equal(await geste('codex:x1', 'reprendreMessage'), 200); assert.equal(await garde(), undefined); assert.equal(await geste('codex:x1', 'reprendreMessage'), 400);
  for (const t of ['Une', 'Deux']) assert.equal(await geste('codex:x1', 'repondre', t), 200); assert.equal(await garde(), 'Une\n\nDeux');
  moteur.stdin.end(); await new Promise(r => moteur.on('exit', r)); await demarrer(); await jusque(r => agent(r, 'codex:x1')?.etat === 'travail'); assert.equal(await garde(), 'Une\n\nDeux', 'gardé même app fermée'); assert.equal(partis().length, n, "rien tant qu'il travaille");
  ligne(dit('Construit.')); ligne({ type: 'task_complete' }); await accepter(); assert.deepEqual(partis().slice(n), ['Une\n\nDeux']); assert.equal(await garde(), undefined);
});

test('le relais de Claude ouvre tout de suite une nouvelle conversation, avec le texte dans la zone de saisie', { timeout: 60_000 }, async () => {
  const id = 'claude:passe', suite = [{ type: 'user', timestamp: quand(0), cwd: projet, message: { role: 'user', content: 'Fais-le' } }, { type: 'assistant', timestamp: quand(5), cwd: projet, message: { model: 'claude-x', stop_reason: 'end_turn', usage: { input_tokens: 300_000, output_tokens: 1 }, content: [{ type: 'text', text: 'Je garde A & B ?' }] } }];
  const journal = path.join(claude, 'projects', 'p', 'passe.jsonl'); fs.writeFileSync(journal, suite.map(x => JSON.stringify(x)).join('\n') + '\n'); session('passe', occupe.pid, { entrypoint: 'claude-desktop', hostSessionId: 'local_passe' });
  await jusque(r => tache(r, id)?.relais === 'relais'); const n = liens.length;
  assert.equal(await geste(id, 'relais'), 200); await dormir(200); assert.equal(liens.length, n + 1);
  const lien = new URL(liens.at(-1)), texte = lien.searchParams.get('q');
  assert.ok(liens.at(-1).startsWith('claude://code/new?q=')); assert.equal(lien.searchParams.get('folder'), projet);
  assert.ok(texte.startsWith("Relais d'une conversation précédente : « ") && texte.includes(journal) && texte.endsWith('Je garde A & B ?'), texte);
  assert.equal(tache(await lire('agents'), id)?.relais, 'relais', 'rien à attendre : tu peux recommencer');
  fs.rmSync(path.join(claude, 'sessions', 'passe.json'));
});

test('le relais attend un résumé récent et ouvre une seule suite dans le bon projet', { timeout: 90_000 }, async () => {
  const id = 'codex:x1', resume = 'Relais d’une conversation précédente.\nContinuer A & B ?', demande = 'Prépare le relais';
  ligne({ type: 'task_started' });
  ligne({ type: 'token_count', info: { model_context_window: 100000, last_token_usage: { total_tokens: 80000 } } });
  ligne({ type: 'turn_aborted', reason: 'budget_limited' });
  await jusque(r => tache(r, id)?.relais === 'relais');
  assert.equal(await geste(id, 'fraiche'), 400);
  assert.equal(await geste(id, 'relais'), 200);
  const passe = new URL(liens.at(-1));
  assert.equal(passe.pathname, '/new'); assert.equal(passe.searchParams.get('path'), projet); assert.ok(passe.searchParams.get('prompt').includes(roulement), 'sans résumé, la suite sait où lire');
  assert.equal(await geste(id, 'neuve'), 400); assert.equal(await geste(id, 'sansRelais'), 400, 'rien à attendre');
  assert.equal(await geste(id, 'relaisDirect', demande), 200);
  assert.equal(await geste(id, 'relaisDirect', demande), 400);
  await accepter();
  assert.equal(recus().findLast(x => x.methode === 'turn/start').params.input[0].text, demande);
  ligne({ type: 'task_started' }); ligne(dit('Voici le résumé.')); ligne({ type: 'task_complete' });
  await jusque(r => tache(r, id)?.relais === 'envoye');
  assert.equal(await geste(id, 'neuve'), 400);
  ligne({ type: 'task_started' }); ligne(dit('```text\n' + resume + '\n```')); ligne({ type: 'task_complete' });
  await jusque(r => tache(r, id)?.relais === 'pret');
  assert.equal(await geste(id, 'neuve'), 200);
  assert.equal(await geste(id, 'neuve'), 400);
  const suite = new URL(liens.at(-1));
  assert.equal(suite.pathname, '/new'); assert.equal(suite.searchParams.get('prompt'), resume); assert.equal(suite.searchParams.get('path'), projet);
});
