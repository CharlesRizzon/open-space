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
// Il parle comme claude -p et codex app-server : « panne » se ferme sans lire, « lance » demande un accord, « choix » pose deux questions, « long » attend sans finir.
fs.writeFileSync(faux, `import fs from 'node:fs'; import path from 'node:path'; import readline from 'node:readline';
const [equipe, ...args] = process.argv.slice(2), C = process.env.CLAUDE_CONFIG_DIR, D = path.dirname(C), dire = o => console.log(JSON.stringify(o)), noter = o => fs.appendFileSync(path.join(D, 'recu.jsonl'), JSON.stringify({ equipe, cwd: process.cwd(), ...o }) + '\\n');
const lignes = readline.createInterface({ input: process.stdin }); lignes.on('close', () => process.exit(0));
if (equipe === 'claude') {
  const suivant = x => args[args.indexOf(x) + 1], de = suivant('--resume'), id = args.includes('--fork-session') ? suivant('--session-id') : de, j = path.join(C, 'projects', 'p', id + '.jsonl'), ligne = x => fs.appendFileSync(j, JSON.stringify({ timestamp: new Date().toISOString(), cwd: process.cwd(), ...x }) + '\\n');
  if (id !== de) fs.writeFileSync(j, JSON.stringify({ type: 'derived-from', via: 'fork' }) + '\\n' + fs.readFileSync(path.join(C, 'projects', 'p', de + '.jsonl'), 'utf8')); // comme --fork-session : une copie, puis la suite
  const finir = text => { const message = { model: 'claude-x', stop_reason: 'end_turn', content: [{ type: 'text', text }] }; ligne({ type: 'assistant', message }); dire({ type: 'assistant', message }); dire({ type: 'result', subtype: 'success', result: text }); };
  lignes.on('line', l => { const m = JSON.parse(l);
    if (m.type === 'user') { const t = m.message.content; if (t === 'panne') { console.error('Error: quota épuisé'); process.exit(1); } noter({ args, texte: t }); ligne({ type: 'user', message: m.message });
      if (t === 'lance') dire({ type: 'control_request', request_id: 'r1', request: { subtype: 'can_use_tool', tool_name: 'Bash', input: { command: 'npm test' } } }); else if (t === 'choix') { const input = ${JSON.stringify(CHOIX)}; ligne({ type: 'assistant', message: { model: 'claude-x', stop_reason: 'tool_use', content: [{ type: 'text', text: 'Deux pistes.' }, { type: 'tool_use', id: 'q1', name: 'AskUserQuestion', input }] } }); dire({ type: 'control_request', request_id: 'r2', request: { subtype: 'can_use_tool', tool_name: 'AskUserQuestion', input } }); }
      else if (t !== 'long') finir('Reçu : ' + t + '.'); }
    else if (m.type === 'control_response') { noter({ accord: m.response.response }); ligne({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'q1', content: 'ok' }] } }); finir(m.response.response.behavior === 'allow' ? 'Lancé.' : 'Pas lancé.'); } });
} else lignes.on('line', l => { const m = JSON.parse(l); noter({ methode: m.method, params: m.params, resultat: m.result });
  if (m.method === 'thread/resume' && fs.existsSync(path.join(D, 'tenue'))) dire({ id: m.id, error: { code: -1, message: 'thread x already has an active writer' } });
  else if (m.id !== undefined && m.method) dire({ id: m.id, result: {} });
  if (m.method === 'turn/start') { const threadId = m.params.threadId; dire({ method: 'turn/started', params: { threadId, turn: {} } }); dire({ id: 90, method: 'item/commandExecution/requestApproval', params: { threadId, itemId: 'i', command: '"C:\\\\\\\\Windows\\\\\\\\System32\\\\\\\\WindowsPowerShell\\\\\\\\v1.0\\\\\\\\powershell.exe" -Command "npm test"' } }); }
  if (m.id === 90) dire({ method: 'turn/completed', params: { threadId: 'x1', turn: { status: 'completed' } } }); });
`);
const T0 = Date.now() - 60_000, quand = n => new Date(T0 + n * 1000).toISOString();
const conversation = (id, texte, mode = 'auto') => fs.writeFileSync(path.join(claude, 'projects', 'p', id + '.jsonl'), [{ type: 'user', permissionMode: mode, timestamp: quand(0), cwd: projet, message: { role: 'user', content: 'Fais-le' } }, { type: 'assistant', timestamp: quand(5), cwd: projet, message: { model: 'claude-x', stop_reason: 'end_turn', content: [{ type: 'text', text: texte }] } }].map(x => JSON.stringify(x)).join('\n') + '\n');
const session = (id, pid) => fs.writeFileSync(path.join(claude, 'sessions', id + '.json'), JSON.stringify({ pid, sessionId: id, cwd: projet, name: id, status: 'idle', startedAt: T0, entrypoint: 'cli' }));
const dit = text => ({ type: 'message', role: 'assistant', content: [{ type: 'output_text', text }] }), roulement = path.join(codex, 'x1.jsonl'); fs.writeFileSync(roulement, [['task_started', 0, { type: 'task_started' }], ['message', 4, dit('Je garde la version A ?')], ['task_complete', 5, { type: 'task_complete' }]].map(([, n, payload]) => JSON.stringify({ timestamp: quand(n), type: 'event_msg', payload })).join('\n') + '\n');
{ const b = new DatabaseSync(path.join(codex, 'state_1.sqlite')); b.exec('CREATE TABLE threads (id TEXT, rollout_path TEXT, cwd TEXT, source TEXT, thread_source TEXT, title TEXT, name TEXT, model TEXT, originator TEXT, agent_path TEXT, agent_nickname TEXT, updated_at INTEGER, archived INTEGER, sandbox_policy TEXT)');
  b.prepare("INSERT INTO threads VALUES ('x1', ?, ?, 'vscode', 'user', 'Choix', 'Choix', 'gpt-x', 'Codex', '', NULL, ?, 0, '{\"type\":\"read-only\"}')").run(roulement, projet, Math.floor(Date.now() / 1000)); b.close(); }

let moteur, port; const occupe = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1e6)'], { stdio: 'ignore' }), codexVu = path.join(D, 'codex.exe'); procs.push(occupe);
fs.copyFileSync(process.execPath, codexVu); procs.push(spawn(codexVu, ['-e', 'setInterval(() => {}, 1e6)'], { stdio: 'ignore' })); // pour que Codex soit vu ouvert
async function demarrer() {
  port = 0; moteur = spawn(...MOTEUR, { cwd: path.join(import.meta.dirname, '..'), env: { ...process.env, BUREAU_NODE: process.execPath, BUREAU_APP: '1', BUREAU_FAUX_AGENT: faux, BUREAU_DONNEES: donnees, CLAUDE_CONFIG_DIR: claude, CODEX_HOME: codex, BUREAU_ANTIGRAVITY: path.join(D, 'gemini'), APPDATA: path.join(D, 'roaming'), LOCALAPPDATA: path.join(D, 'local') }, stdio: ['pipe', 'pipe', 'inherit'] }); procs.push(moteur);
  let r = ''; moteur.stdout.setEncoding('utf8').on('data', d => { r += d; const l = r.split('\n'); r = l.pop(); for (const x of l) if (x.startsWith('PORT ')) port = +x.slice(5); }); while (!port) await dormir(50);
}
const lire = async u => (await fetch(`http://localhost:${port}/api/${u}`)).json(), geste = async (id, geste, valeur) => (await fetch(`http://localhost:${port}/api/tache`, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: `http://localhost:${port}` }, body: JSON.stringify({ id, geste, valeur }) })).status;
const jusque = async f => { let r; for (const fin = Date.now() + 30_000; Date.now() < fin; await dormir(300)) { r = f(await lire('agents')); if (r) return r; } assert.fail('rien après 30 s : ' + f); }, recus = () => { try { return fs.readFileSync(path.join(D, 'recu.jsonl'), 'utf8').trim().split('\n').map(x => JSON.parse(x)); } catch { return []; } };
const tache = (r, id) => r.taches.find(t => t.id === id), agent = (r, id) => r.agents.find(a => a.id === id);
const choixDe = (r, o) => r.args.includes(o) ? r.args[r.args.indexOf(o) + 1] : '';
test.after(async () => { for (const p of procs) p.kill(); await dormir(800); fs.rmSync(D, { recursive: true, force: true, maxRetries: 5 }); });

test('Claude fermé : la réponse part, puis un accord se donne ou se refuse', { timeout: 180_000 }, async () => {
  conversation('c1', 'Je garde la version A ?'); session('c1', occupe.pid); await demarrer();
  let q = await jusque(r => tache(r, 'claude:c1')); assert.equal(q.type, 'fini', 'une question dans le texte, sans carte'); assert.equal(q.repondre, 'suite', 'ouverte ailleurs : elle continuera ici');
  fs.rmSync(path.join(claude, 'sessions', 'c1.json')); await jusque(r => tache(r, 'claude:c1')?.repondre === 'direct');
  for (const v of ['', '   ', 'x'.repeat(13001), undefined]) assert.equal(await geste('claude:c1', 'repondre', v), 400); assert.equal(await geste('claude:absent', 'repondre', 'oui'), 400);
  assert.equal(await geste('claude:c1', 'repondre', 'La A'), 200); q = await jusque(r => tache(r, 'claude:c1')?.texte === 'Reçu : La A.' && tache(r, 'claude:c1')); assert.equal(q.type, 'fini');
  const [r] = recus(); assert.equal(r.texte, 'La A'); assert.equal(r.cwd, projet); assert.equal(r.args[r.args.indexOf('--permission-mode') + 1], 'auto'); assert.equal(r.args[r.args.indexOf('--resume') + 1], 'c1');
  for (const [oui, fin] of [[true, 'Lancé.'], [false, 'Pas lancé.']]) {
    await jusque(r => tache(r, 'claude:c1')?.repondre === 'direct'); assert.equal(await geste('claude:c1', 'repondre', 'lance'), 200); q = await jusque(r => tache(r, 'claude:c1')?.accord && tache(r, 'claude:c1'));
    assert.deepEqual([q.type, q.texte, q.accord.entier, q.repondre], ['question', 'Ton accord pour lancer : npm test', true, undefined]); assert.equal((await lire('lire?id=claude:c1')).accord.detail, 'npm test');
    assert.equal(await geste('claude:c1', 'accepter', q.accord.cle + 1), 400, 'une autre demande que celle vue'); assert.equal(await geste('claude:c1', oui ? 'accepter' : 'refuser', q.accord.cle), 200);
    await jusque(r => tache(r, 'claude:c1')?.texte === fin); assert.equal(recus().at(-1).accord.behavior, oui ? 'allow' : 'deny'); assert.equal(await geste('claude:c1', 'accepter', q.accord.cle), 400, 'une seule fois');
  }
});

test('des cartes de choix se montrent, et tes choix reviennent à Claude', { timeout: 90_000 }, async () => {
  await jusque(r => tache(r, 'claude:c1')?.repondre === 'direct'); assert.equal(await geste('claude:c1', 'repondre', 'choix'), 200); const q = await jusque(r => tache(r, 'claude:c1')?.accord && tache(r, 'claude:c1'));
  assert.deepEqual([q.type, q.texte, q.accord.questions.length, q.repondre], ['question', 'Quelle couleur ? (et une autre question)', 2, undefined]);
  const l = await lire('lire?id=claude:c1'); assert.equal(l.texte, 'Deux pistes.'); assert.deepEqual(l.accord.questions[0].choix, [{ nom: 'Rouge', detail: 'vif' }, { nom: 'Bleu', detail: '' }]);
  const cle = q.accord.cle, reponses = [{ choix: ['Rouge'], texte: 'mais foncé' }, { choix: ['Pomme', 'Kiwi'], texte: '' }];
  assert.equal(await geste('claude:c1', 'accepter', cle), 400); assert.equal(await geste('claude:c1', 'choisir', { cle, reponses: reponses.slice(1) }), 400, 'une question oubliée'); assert.equal(await geste('claude:c1', 'choisir', { cle: cle + 1, reponses }), 400);
  assert.equal(await geste('claude:c1', 'choisir', { cle, reponses }), 200); await jusque(r => tache(r, 'claude:c1')?.texte === 'Lancé.'); assert.equal((await lire('lire?id=claude:c1')).questions, undefined, 'répondues'); assert.deepEqual(recus().at(-1).accord.updatedInput, { ...CHOIX, answers: { 'Quelle couleur ?': 'Rouge, mais foncé', 'Quels fruits ?': 'Pomme, Kiwi' } });
});

test('des cartes posées dans une autre app se montrent aussi', { timeout: 60_000 }, async () => {
  fs.appendFileSync(path.join(claude, 'projects', 'p', 'c3.jsonl'), [{ type: 'user', timestamp: quand(0), cwd: projet, message: { role: 'user', content: 'Va' } }, { type: 'assistant', timestamp: quand(5), cwd: projet, message: { model: 'claude-x', stop_reason: 'tool_use', content: [{ type: 'tool_use', id: 'q', name: 'AskUserQuestion', input: CHOIX }] } }].map(x => JSON.stringify(x)).join('\n') + '\n');
  fs.writeFileSync(path.join(claude, 'sessions', 'c3.json'), JSON.stringify({ pid: occupe.pid, sessionId: 'c3', cwd: projet, name: 'c3', status: 'busy', startedAt: T0, entrypoint: 'claude-desktop', hostSessionId: 'local_c3' }));
  const q = await jusque(r => tache(r, 'claude:c3')); assert.deepEqual([q.type, q.texte, q.repondre, q.accord], ['question', 'Quelle couleur ? (et une autre question)', 'suite', undefined]); assert.equal((await lire('lire?id=claude:c3')).questions.length, 2); assert.equal((await lire('fil?id=claude:c3')).questions.length, 2, 'dans son fil aussi');
  fs.rmSync(path.join(claude, 'sessions', 'c3.json'));
});

test("une conversation tenue par l'app de Claude continue ici, sans toucher à l'originale", { timeout: 120_000 }, async () => {
  conversation('c5', 'Voilà le menu.'); session('c5', occupe.pid); const original = path.join(claude, 'projects', 'p', 'c5.jsonl'), avant = fs.readFileSync(original, 'utf8');
  await jusque(r => tache(r, 'claude:c5')?.repondre === 'suite'); assert.equal((await lire('fil?id=claude:c5')).repondre, 'suite');
  // l'agent ne démarre pas : tout revient sur l'originale, avec ton texte
  assert.equal(await geste('claude:c5', 'repondre', 'panne'), 200); let q = await jusque(r => tache(r, 'claude:c5')?.panne && tache(r, 'claude:c5')); assert.deepEqual([q.texte, q.brouillon, q.repondre], ["Ta réponse n'est pas partie : Error: quota épuisé", 'panne', 'suite']);
  assert.equal(await geste('claude:c5', 'repondre', 'Ajoute la manette'), 200); const { id } = await lire('fil?id=claude:c5'); assert.notEqual(id, 'claude:c5', 'la fenêtre ouverte passe à la suite');
  q = await jusque(r => tache(r, id)?.texte === 'Reçu : Ajoute la manette.' && tache(r, id)); assert.equal(q.nom, 'c5'); const { args } = recus().at(-1); assert.deepEqual([args[args.indexOf('--resume') + 1], 'claude:' + args[args.indexOf('--session-id') + 1], args.includes('--fork-session')], ['c5', id, true]);
  const r = await lire('agents'); assert.equal(tache(r, 'claude:c5'), undefined, "l'originale ne demande plus rien"); assert.equal(fs.readFileSync(original, 'utf8'), avant);
  const f = await lire('fil?id=claude:c5'); assert.equal(f.id, id); assert.deepEqual(f.entrees.map(e => e.texte), ['Fais-le', 'Voilà le menu.', 'Ajoute la manette', 'Reçu : Ajoute la manette.']);
  fs.rmSync(path.join(claude, 'sessions', 'c5.json'));
});

test('un message à un agent qui travaille ailleurs part quand il a fini', { timeout: 120_000 }, async () => {
  const j = path.join(claude, 'projects', 'p', 'c6.jsonl'), s = path.join(claude, 'sessions', 'c6.json'), ecrire = x => fs.appendFileSync(j, JSON.stringify({ timestamp: new Date().toISOString(), cwd: projet, ...x }) + '\n');
  conversation('c6', 'Prêt.'); ecrire({ type: 'user', message: { role: 'user', content: 'Construis tout' } }); session('c6', occupe.pid); const etat = status => fs.writeFileSync(s, JSON.stringify({ ...JSON.parse(fs.readFileSync(s, 'utf8')), status })); etat('busy');
  await jusque(r => agent(r, 'claude:c6')?.etat === 'travail'); assert.equal((await lire('fil?id=claude:c6')).repondre, 'apres'); const n = recus().length;
  assert.equal(await geste('claude:c6', 'repondre', 'Une'), 200); assert.equal((await lire('fil?id=claude:c6')).garde, 'Une'); assert.equal(await geste('claude:c6', 'reprendreMessage'), 200); assert.equal((await lire('fil?id=claude:c6')).garde, undefined); assert.equal(await geste('claude:c6', 'reprendreMessage'), 400);
  for (const t of ['Une', 'Deux']) assert.equal(await geste('claude:c6', 'repondre', t), 200); assert.equal((await lire('fil?id=claude:c6')).garde, 'Une\n\nDeux');
  moteur.stdin.end(); await new Promise(r => moteur.on('exit', r)); await demarrer(); await jusque(r => agent(r, 'claude:c6')?.etat === 'travail'); assert.equal((await lire('fil?id=claude:c6')).garde, 'Une\n\nDeux', 'gardé même app fermée'); assert.equal(recus().length, n, 'rien tant qu\'il travaille');
  ecrire({ type: 'assistant', message: { model: 'claude-x', stop_reason: 'end_turn', content: [{ type: 'text', text: 'Construit.' }] } }); etat('idle');
  await jusque(r => r.taches.some(t => t.texte === 'Reçu : Une\n\nDeux.' || /^Reçu : Une/.test(t.texte))); assert.equal(recus().length, n + 1); assert.equal(recus().at(-1).texte, 'Une\n\nDeux'); assert.equal((await lire('fil?id=claude:c6')).garde, undefined); fs.rmSync(s);
});

test('une réponse qui ne part pas revient avec son texte', { timeout: 60_000 }, async () => {
  await jusque(r => tache(r, 'claude:c1')?.repondre === 'direct'); assert.equal(await geste('claude:c1', 'repondre', 'panne'), 200); const q = await jusque(r => tache(r, 'claude:c1')?.panne && tache(r, 'claude:c1'));
  assert.equal(q.texte, "Ta réponse n'est pas partie : Error: quota épuisé"); assert.equal(q.brouillon, 'panne'); assert.equal(q.repondre, 'direct');
});

test("fermer Open Space arrête l'agent, et sa carte le dit au retour", { timeout: 90_000 }, async () => {
  assert.equal(await geste('claude:c1', 'repondre', 'long'), 200); await jusque(r => agent(r, 'claude:c1')?.arretable); while (recus().at(-1).texte !== 'long') await dormir(100);
  moteur.stdin.end(); await new Promise(r => moteur.on('exit', r)); await demarrer(); const q = await jusque(r => tache(r, 'claude:c1')); assert.equal(q.texte, "S'est arrêté avant d'avoir fini."); assert.equal(q.brouillon, undefined);
});

test('Codex : en direct avec ses limites, ou par sa file quand il est ouvert ailleurs', { timeout: 120_000 }, async () => {
  let q = await jusque(r => tache(r, 'codex:x1')); assert.equal(q.repondre, 'direct'); fs.writeFileSync(path.join(D, 'tenue'), '');
  assert.equal(await geste('codex:x1', 'repondre', 'La B'), 200); const a = await jusque(r => agent(r, 'codex:x1')?.action === 'Dans la file de Codex' && agent(r, 'codex:x1')); assert.equal(a.etat, 'travail'); const l = recus(), f = l.find(x => x.methode === 'thread/queue/add'); assert.equal(f.params.input[0].text, 'La B'); assert.ok(!l.some(x => x.methode === 'turn/start'));
  fs.rmSync(path.join(D, 'tenue')); const ligne = payload => fs.appendFileSync(roulement, JSON.stringify({ timestamp: new Date().toISOString(), type: 'event_msg', payload }) + '\n'); ligne({ type: 'task_started' }); await jusque(r => agent(r, 'codex:x1')?.action !== 'Dans la file de Codex'); ligne(dit('Va pour la B. Je lance les tests ?')); ligne({ type: 'task_complete' });
  await jusque(r => tache(r, 'codex:x1')?.repondre === 'direct'); assert.equal(await geste('codex:x1', 'repondre', 'oui'), 200); q = await jusque(r => tache(r, 'codex:x1')?.accord && tache(r, 'codex:x1')); assert.equal(q.texte, 'Ton accord pour lancer : npm test');
  const r = recus().findLast(x => x.methode === 'thread/resume'); assert.deepEqual([r.params.threadId, r.params.sandbox, r.params.approvalPolicy], ['x1', 'read-only', 'on-request']);
  ligne({ type: 'task_started' }); assert.equal(await geste('codex:x1', 'accepter', q.accord.cle), 200); ligne(dit('Les tests passent.')); ligne({ type: 'task_complete' }); await jusque(r => tache(r, 'codex:x1')?.texte === 'Les tests passent.'); assert.deepEqual(recus().at(-1).resultat, { decision: 'accept' });
  // posée dans son app : une réponse mise dans la file attendrait derrière la question
  await jusque(r => tache(r, 'codex:x1')?.repondre === 'direct'); ligne({ type: 'task_started' }); ligne({ type: 'function_call', name: 'request_user_input', call_id: 'q', arguments: JSON.stringify({ questions: [{ id: 'a', header: 'Suite', question: 'On publie ?', options: [{ label: 'Oui', description: '' }] }] }) });
  q = await jusque(r => tache(r, 'codex:x1')?.type === 'question' && tache(r, 'codex:x1')); assert.deepEqual([q.texte, q.repondre], ['On publie ?', 'copie']); assert.equal((await lire('lire?id=codex:x1')).questions[0].choix[0].nom, 'Oui'); assert.equal(await geste('codex:x1', 'repondre', 'Oui'), 400);
});

test("le modèle et l'effort : ceux de l'app, ceux de la conversation, ou ceux choisis", { timeout: 180_000 }, async () => {
  const app = path.join(D, 'roaming', 'Claude', 'claude-code-sessions', 'compte', 'orga'); fs.mkdirSync(app, { recursive: true });
  fs.writeFileSync(path.join(app, 'local_a.json'), JSON.stringify({ model: 'claude-vieux', effort: 'low', lastActivityAt: 1 })); fs.writeFileSync(path.join(app, 'local_b.json'), JSON.stringify({ model: 'claude-app-1', lastActivityAt: 2 })); fs.writeFileSync(path.join(claude, 'settings.json'), JSON.stringify({ model: 'opus', effortLevel: 'high' }));
  fs.writeFileSync(path.join(codex, 'config.toml'), 'model = "gpt-y"\nmodel_reasoning_effort = "high"\n'); fs.writeFileSync(path.join(codex, 'models_cache.json'), JSON.stringify({ models: [{ slug: 'gpt-y', display_name: 'GPT-Y', visibility: 'list', default_reasoning_level: 'low', supported_reasoning_levels: [{ effort: 'low' }, { effort: 'high' }] }, { slug: 'cache', visibility: 'hide' }] }));
  const m = await lire('modeles'); assert.deepEqual([m.claude.modele, m.claude.effort], ['claude-app-1', 'high'], 'le modèle de son app, et l\'effort de ses réglages'); assert.deepEqual(m.codex, { modeles: [{ id: 'gpt-y', nom: 'GPT-Y', defaut: 'low', efforts: ['low', 'high'] }], modele: 'gpt-y', effort: 'high' });
  moteur.stdin.write(JSON.stringify({ geste: 'ajouterProjet', valeur: projet }) + '\n'); await dormir(300);
  const recu = async texte => { for (const fin = Date.now() + 20_000; Date.now() < fin; await dormir(100)) { const r = recus().find(x => x.texte === texte || x.methode === 'turn/start' && x.params.input[0].text === texte); if (r) return r; } assert.fail(texte); };
  // La file garde le choix ; un nom qui ressemble à une option est ignoré.
  assert.equal(await geste('', 'noter', { projet: 'Acme', equipe: 'claude', texte: 'M1', modele: 'opus', effort: 'max' }), 200); const n = (await lire('agents')).file.find(x => x.texte === 'M1'); assert.deepEqual([n.modele, n.effort], ['opus', 'max']);
  assert.equal(await geste('', 'noter', { ...n, modele: '', effort: '' }), 200); assert.ok(!('modele' in (await lire('agents')).file.find(x => x.id === n.id))); assert.equal(await geste('', 'noter', { ...n, modele: '--dangerously-skip-permissions' }), 200); assert.ok(!('modele' in (await lire('agents')).file.find(x => x.id === n.id)));
  // Une réponse garde ceux de la conversation, sauf choix.
  conversation('m1', 'Fini.'); const j = path.join(claude, 'projects', 'p', 'm1.jsonl'); fs.appendFileSync(j, JSON.stringify({ type: 'assistant', timestamp: quand(6), cwd: projet, requestedModel: 'claude-z-2', effort: 'medium', message: { model: 'claude-secours', stop_reason: 'end_turn', content: [{ type: 'text', text: 'Fini.' }] } }) + '\n');
  session('m1', occupe.pid); await jusque(r => tache(r, 'claude:m1') || agent(r, 'claude:m1')); fs.rmSync(path.join(claude, 'sessions', 'm1.json')); await jusque(r => tache(r, 'claude:m1')?.repondre === 'direct');
  assert.deepEqual(await lire('modeles?id=claude:m1'), { claude: { modeles: [], modele: 'claude-z-2', effort: 'medium' } });
  assert.equal(await geste('claude:m1', 'repondre', 'M2'), 200); let r = await recu('M2'); assert.deepEqual([choixDe(r, '--model'), choixDe(r, '--effort')], ['claude-z-2', 'medium']);
  await jusque(r => tache(r, 'claude:m1')?.repondre === 'direct'); assert.equal(await geste('claude:m1', 'repondre', { texte: 'M3', modele: 'sonnet', effort: 'low' }), 200); r = await recu('M3'); assert.deepEqual([choixDe(r, '--model'), choixDe(r, '--effort')], ['sonnet', 'low']);
  // Une nouvelle tâche : ceux de l'app, sauf choix.
  assert.equal(await geste('', 'demarrer', { projet: 'Acme', equipe: 'claude', texte: 'M4' }), 200); assert.equal(await geste('', 'demarrer', { projet: 'Acme', equipe: 'claude', texte: 'M5', modele: 'haiku', effort: 'low' }), 200);
  const vu = async () => { for (const fin = Date.now() + 20_000; Date.now() < fin; await dormir(100)) { const l = ['M4', 'M5'].map(t => recus().find(x => x.texte === t)); if (l.every(Boolean)) return l.map(r => [choixDe(r, '--model'), choixDe(r, '--effort')]); } assert.fail('pas partis'); };
  assert.deepEqual(await vu(), [['claude-app-1', 'high'], ['haiku', 'low']]);
  // Codex : à chaque tour. Ouverte dans son app, elle ne peut pas changer de modèle : la réponse revient au lieu de partir avec un autre.
 
  for (const payload of [{ type: 'function_call_output', call_id: 'q', output: 'ok' }, dit('Publié.'), { type: 'task_complete' }]) fs.appendFileSync(roulement, JSON.stringify({ timestamp: new Date().toISOString(), type: 'event_msg', payload }) + '\n'); // la question de l'essai précédent a sa réponse
  const partie = async (texte, choix) => { for (const fin = Date.now() + 20_000; Date.now() < fin; await dormir(300)) if (await geste('codex:x1', 'repondre', { texte, ...choix }) === 200) return; assert.fail(texte + ' refusée'); };
  await partie('M6', { modele: 'gpt-y', effort: 'low' }); r = await recu('M6'); assert.deepEqual([r.params.model, r.params.effort], ['gpt-y', 'low']);
  await jusque(r => r.agents.concat(r.taches).some(x => x.id === 'codex:x1' && x.accord)); assert.equal(await geste('codex:x1', 'accepter', (await lire('fil?id=codex:x1')).accord.cle), 200);
  for (const fin = Date.now() + 20_000; Date.now() < fin && (await lire('fil?id=codex:x1')).ici;) await dormir(200);
  fs.writeFileSync(path.join(D, 'tenue'), ''); await partie('M7', { modele: 'gpt-y', effort: 'low' }); const q = await jusque(r => tache(r, 'codex:x1')?.brouillon === 'M7' && tache(r, 'codex:x1')); assert.match(q.texte, /ouverte dans Codex, son modèle se choisit là-bas/); assert.ok(!recus().some(x => x.methode === 'thread/queue/add' && x.params.input[0].text === 'M7'));
});
