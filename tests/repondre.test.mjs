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
import { modeClaude, bacCodex, demandeClaude, demandeCodex } from '../repondre.mjs';

const D = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'open-space-repondre-'))), claude = path.join(D, 'claude'), codex = path.join(D, 'codex'), donnees = path.join(D, 'donnees'), projet = path.join(D, 'Clients', 'Acme'), faux = path.join(D, 'faux.mjs'), procs = [];
for (const d of [path.join(claude, 'sessions'), path.join(claude, 'projects', 'p'), codex, donnees, projet]) fs.mkdirSync(d, { recursive: true });
fs.writeFileSync(path.join(claude, '.credentials.json'), '{}'); fs.writeFileSync(path.join(codex, 'auth.json'), '{}');
// Il parle comme claude -p et codex app-server : « panne » se ferme sans lire, « lance » demande un accord, « long » attend sans finir.
fs.writeFileSync(faux, `import fs from 'node:fs'; import path from 'node:path'; import readline from 'node:readline';
const [equipe, ...args] = process.argv.slice(2), C = process.env.CLAUDE_CONFIG_DIR, D = path.dirname(C), dire = o => console.log(JSON.stringify(o)), noter = o => fs.appendFileSync(path.join(D, 'recu.jsonl'), JSON.stringify({ equipe, cwd: process.cwd(), ...o }) + '\\n');
const lignes = readline.createInterface({ input: process.stdin }); lignes.on('close', () => process.exit(0));
if (equipe === 'claude') {
  const id = args[args.indexOf('--resume') + 1], j = path.join(C, 'projects', 'p', id + '.jsonl'), ligne = x => fs.appendFileSync(j, JSON.stringify({ timestamp: new Date().toISOString(), cwd: process.cwd(), ...x }) + '\\n');
  const finir = text => { const message = { model: 'claude-x', stop_reason: 'end_turn', content: [{ type: 'text', text }] }; ligne({ type: 'assistant', message }); dire({ type: 'assistant', message }); dire({ type: 'result', subtype: 'success', result: text }); };
  lignes.on('line', l => { const m = JSON.parse(l);
    if (m.type === 'user') { const t = m.message.content; if (t === 'panne') { console.error('Error: quota épuisé'); process.exit(1); } noter({ args, texte: t }); ligne({ type: 'user', message: m.message });
      if (t === 'lance') dire({ type: 'control_request', request_id: 'r1', request: { subtype: 'can_use_tool', tool_name: 'Bash', input: { command: 'npm test' } } }); else if (t !== 'long') finir('Reçu : ' + t + '.'); }
    else if (m.type === 'control_response') { noter({ accord: m.response.response }); finir(m.response.response.behavior === 'allow' ? 'Lancé.' : 'Pas lancé.'); } });
} else lignes.on('line', l => { const m = JSON.parse(l); noter({ methode: m.method, params: m.params, resultat: m.result });
  if (m.method === 'thread/resume' && fs.existsSync(path.join(D, 'tenue'))) dire({ id: m.id, error: { code: -1, message: 'thread x already has an active writer' } });
  else if (m.id !== undefined && m.method) dire({ id: m.id, result: {} });
  if (m.method === 'turn/start') { const threadId = m.params.threadId; dire({ method: 'turn/started', params: { threadId, turn: {} } }); dire({ id: 90, method: 'item/commandExecution/requestApproval', params: { threadId, itemId: 'i', command: '"C:\\\\\\\\x\\\\\\\\powershell.exe" -Command "npm test"' } }); }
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
  port = 0; moteur = spawn(...MOTEUR, { cwd: path.join(import.meta.dirname, '..'), env: { ...process.env, BUREAU_NODE: process.execPath, BUREAU_APP: '1', BUREAU_FAUX_AGENT: faux, BUREAU_DONNEES: donnees, CLAUDE_CONFIG_DIR: claude, CODEX_HOME: codex, BUREAU_ANTIGRAVITY: path.join(D, 'gemini') }, stdio: ['pipe', 'pipe', 'inherit'] }); procs.push(moteur);
  let r = ''; moteur.stdout.setEncoding('utf8').on('data', d => { r += d; const l = r.split('\n'); r = l.pop(); for (const x of l) if (x.startsWith('PORT ')) port = +x.slice(5); }); while (!port) await dormir(50);
}
const lire = async u => (await fetch(`http://localhost:${port}/api/${u}`)).json(), geste = async (id, geste, valeur) => (await fetch(`http://localhost:${port}/api/tache`, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: `http://localhost:${port}` }, body: JSON.stringify({ id, geste, valeur }) })).status;
const jusque = async f => { let r; for (const fin = Date.now() + 30_000; Date.now() < fin; await dormir(300)) { r = f(await lire('agents')); if (r) return r; } assert.fail('rien après 30 s : ' + f); }, recus = () => { try { return fs.readFileSync(path.join(D, 'recu.jsonl'), 'utf8').trim().split('\n').map(x => JSON.parse(x)); } catch { return []; } };
const tache = (r, id) => r.taches.find(t => t.id === id), agent = (r, id) => r.agents.find(a => a.id === id);
test.after(async () => { for (const p of procs) p.kill(); await dormir(800); fs.rmSync(D, { recursive: true, force: true, maxRetries: 5 }); });

test('jamais plus de droits que la conversation, ni sans limites', () => {
  assert.deepEqual(['default', 'plan', 'auto', 'acceptEdits', 'bypassPermissions', 'nouveau', undefined].map(modeClaude), ['manual', 'plan', 'auto', 'acceptEdits', 'acceptEdits', 'manual', 'manual']);
  assert.equal(bacCodex('{"type":"read-only"}'), 'read-only'); assert.equal(bacCodex('{"type":"managed","entries":[{"access":"read"}]}'), 'read-only'); assert.equal(bacCodex('{"entries":[{"access":"read"},{"access":"write"}]}'), 'workspace-write'); assert.equal(bacCodex('{"type":"danger-full-access"}'), 'workspace-write'); assert.equal(bacCodex(null), 'read-only');
});

test("une demande ne s'accepte sur la carte que si elle y est entière", () => {
  assert.deepEqual([demandeClaude('Bash', { command: 'npm test' }).titre, demandeClaude('Bash', { command: 'npm test' }).entier], ['Ton accord pour lancer : npm test', true]);
  for (const command of ['npm test\nrm -rf /', 'a'.repeat(200)]) { const d = demandeClaude('Bash', { command }); assert.equal(d.entier, false); assert.ok(d.detail.includes(command)); }
  assert.equal(demandeClaude('Bash', { command: 'npm test', dangerouslyDisableSandbox: true }).entier, false);
  const e = demandeClaude('Edit', { file_path: 'C:\\p\\a.js', old_string: 'x', new_string: 'y' }); assert.equal(e.titre, 'Ton accord pour modifier a.js'); assert.equal(e.entier, false); assert.match(e.detail, /- x\n\+ y/);
  const c = demandeCodex('item/commandExecution/requestApproval', { command: '"C:\\W\\powershell.exe" -Command "npm test"', reason: 'Vérifier' }); assert.deepEqual([c.titre, c.entier], ['Ton accord pour lancer : npm test', true]); assert.match(c.detail, /powershell[\s\S]*Vérifier/);
  assert.equal(demandeCodex('item/commandExecution/requestApproval', { command: 'npm test', additionalPermissions: { network: true } }).entier, false);
  assert.equal(demandeCodex('item/fileChange/requestApproval', {}, { changes: [{ path: 'C:\\p\\a.js', diff: '+y' }] }).titre, 'Ton accord pour modifier a.js');
});

test('Claude fermé : la réponse part, puis un accord se donne ou se refuse', { timeout: 180_000 }, async () => {
  conversation('c1', 'Je garde la version A ?'); session('c1', occupe.pid); await demarrer();
  let q = await jusque(r => tache(r, 'claude:c1')); assert.equal(q.type, 'question'); assert.equal(q.repondre, undefined, 'ouverte ailleurs, et sans lien : rien à proposer'); assert.equal(await geste('claude:c1', 'repondre', 'oui'), 400); assert.equal(recus().length, 0);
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
});
