// Lancer Codex d'ici, le suivre, lui écrire et lui donner ses accords, avec le vrai moteur et un faux Codex, dans un dossier jetable. Ni Claude ni Codex ne sont lancés.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { spawn } from 'node:child_process';
import { setTimeout as dormir } from 'node:timers/promises';
import { DatabaseSync } from 'node:sqlite';
import { MOTEUR } from './lancer.mjs';

const D = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'open-space-direct-'))), claude = path.join(D, 'claude'), codex = path.join(D, 'codex'), donnees = path.join(D, 'donnees'), projet = path.join(D, 'Clients', 'Acme'), faux = path.join(D, 'faux.mjs'), procs = [];
for (const d of [path.join(claude, 'sessions'), path.join(claude, 'projects', 'p'), codex, donnees, projet]) fs.mkdirSync(d, { recursive: true });
// Il parle comme codex app-server, et tient son journal et sa base : il lance une commande, attend le message suivant, puis finit. « accord » en demande un, « choix » pose une question, « panne » se ferme sans lire.
fs.writeFileSync(faux, `import fs from 'node:fs'; import path from 'node:path'; import readline from 'node:readline'; import { randomUUID } from 'node:crypto'; import { DatabaseSync } from 'node:sqlite';
const C = process.env.CODEX_HOME, D = path.dirname(C), dire = o => console.log(JSON.stringify(o)), threadId = randomUUID(), j = path.join(C, threadId + '.jsonl'), ligne = payload => fs.appendFileSync(j, JSON.stringify({ timestamp: new Date().toISOString(), type: 'event_msg', payload }) + '\\n');
const message = (role, text) => ligne({ type: 'message', role, content: [{ type: 'text', text }] }), finir = text => { message('assistant', text); ligne({ type: 'task_complete' }); dire({ method: 'turn/completed', params: { threadId, turn: { id: 'tour', status: 'completed' } } }); };
for await (const l of readline.createInterface({ input: process.stdin })) {
  const m = JSON.parse(l), texte = m.params?.input?.[0].text;
  if (m.id === 90) { finir(m.result.answers ? 'Choisi : ' + m.result.answers.c.answers : m.result.decision === 'accept' ? 'Lancé.' : 'Pas lancé.'); continue; }
  if (texte) fs.appendFileSync(path.join(D, 'recu.jsonl'), JSON.stringify({ texte, cwd: process.cwd() }) + '\\n');
  if (texte === 'panne') { console.error('Error: quota épuisé'); process.exit(1); }
  if (m.method === 'thread/start') {
    fs.writeFileSync(path.join(D, 'depart.json'), JSON.stringify(m.params));
    for (const fin = Date.now() + 25000; fs.existsSync(path.join(D, 'lent')); await new Promise(r => setTimeout(r, 50))) if (Date.now() > fin) process.exit(1);
    const b = new DatabaseSync(path.join(C, 'state_1.sqlite')); b.exec('PRAGMA busy_timeout = 5000'); b.prepare("INSERT INTO threads VALUES (?, ?, ?, 'vscode', 'user', 'Essai', 'Essai', 'gpt-x', 'Codex', '', NULL, ?, 0, '')").run(threadId, j, process.cwd(), Math.floor(Date.now() / 1000)); b.close();
    dire({ id: m.id, result: { thread: { id: threadId } } }); continue;
  }
  if (m.id != null) dire({ id: m.id, result: {} });
  if (m.method === 'turn/steer') { ligne({ type: 'item_completed', item: { type: 'CommandExecution', id: 'c', command: 'npm run essai', status: 'completed', exit_code: 0 } }); message('user', texte); finir('Reçu : ' + texte); }
  if (m.method !== 'turn/start') continue;
  ligne({ type: 'task_started' }); message('user', texte); dire({ method: 'turn/started', params: { threadId, turn: { id: 'tour' } } });
  if (texte === 'accord') dire({ id: 90, method: 'item/commandExecution/requestApproval', params: { threadId, itemId: 'i', command: 'npm test' } });
  else if (texte === 'choix') dire({ id: 90, method: 'item/tool/requestUserInput', params: { threadId, itemId: 'q', questions: [{ id: 'c', header: 'Couleur', question: 'Quelle couleur ?', options: [{ label: 'Rouge' }, { label: 'Bleu' }] }] } });
  else { dire({ method: 'item/started', params: { threadId, item: { type: 'commandExecution', id: 'c', command: 'npm run essai' } } }); dire({ method: 'item/agentMessage/delta', params: { threadId, delta: 'Je com' } }); }
}
`);
{ const b = new DatabaseSync(path.join(codex, 'state_1.sqlite')); b.exec('CREATE TABLE threads (id TEXT, rollout_path TEXT, cwd TEXT, source TEXT, thread_source TEXT, title TEXT, name TEXT, model TEXT, originator TEXT, agent_path TEXT, agent_nickname TEXT, updated_at INTEGER, archived INTEGER, sandbox_policy TEXT)'); b.close(); }
const attend = ['-e', 'setInterval(() => {}, 1e6)'], codexVu = path.join(D, 'codex.exe'), occupe = spawn(process.execPath, attend, { stdio: 'ignore' }); fs.copyFileSync(process.execPath, codexVu); procs.push(occupe, spawn(codexVu, attend, { stdio: 'ignore' })); // pour que Codex soit vu ouvert
let moteur, port, liens = [], vivants = [], notifs = [];
async function demarrer() {
  port = 0; moteur = spawn(...MOTEUR, { cwd: path.join(import.meta.dirname, '..'), env: { ...process.env, BUREAU_NODE: process.execPath, CLAUDECODE: '1', BUREAU_APP: '1', BUREAU_FAUX_AGENT: faux, BUREAU_DONNEES: donnees, CLAUDE_CONFIG_DIR: claude, CODEX_HOME: codex, BUREAU_ANTIGRAVITY: path.join(D, 'gemini') }, stdio: ['pipe', 'pipe', 'inherit'] }); procs.push(moteur);
  let r = ''; moteur.stdout.setEncoding('utf8').on('data', d => { r += d; const l = r.split('\n'); r = l.pop(); for (const x of l) if (x.startsWith('PORT ')) port = +x.slice(5); else if (x.startsWith('OUVRIR ')) liens.push(x.slice(7)); else if (x.startsWith('VIVANTS ')) vivants.push(+x.slice(8)); else if (x.startsWith('NOTIF ')) notifs.push(...JSON.parse(x.slice(6)).taches); });
  while (!port) await dormir(50);
}
const lire = async u => (await fetch(`http://localhost:${port}/api/${u}`)).json(), envoyer = (id, geste, valeur) => fetch(`http://localhost:${port}/api/tache`, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: `http://localhost:${port}` }, body: JSON.stringify({ id, geste, valeur }) }), geste = async (...a) => (await envoyer(...a)).status;
const jusque = async (u, f) => { for (const fin = Date.now() + 20_000; Date.now() < fin; await dormir(200)) { const r = f(await lire(u)); if (r) return r; } assert.fail('rien après 20 s : ' + f); }, recus = () => fs.readFileSync(path.join(D, 'recu.jsonl'), 'utf8').trim().split('\n').map(x => JSON.parse(x));
const partir = async v => { const r = await envoyer('', 'demarrer', { projet: 'Acme', equipe: 'codex', ...v }); assert.equal(r.status, 200); return (await r.json()).suivre; }, tache = id => r => r.taches.find(t => t.id === id), forme = f => f.entrees.map(e => [e.k, e.texte, e.etat || '']);
test.after(async () => { for (const p of procs) p.kill(); await dormir(800); fs.rmSync(D, { recursive: true, force: true, maxRetries: 5 }); });

test('il part, se suit en direct, reçoit un message, finit et se reprend dans son app', { timeout: 90_000 }, async () => {
  await demarrer(); moteur.stdin.write(JSON.stringify({ geste: 'ajouterProjet', valeur: projet }) + '\n'); await dormir(300);
  const sans = { texte: '', projet: '', equipe: 'codex' };
  assert.equal(await geste('', 'lancer', { ...sans, projet: 'Acme' }), 200);
  assert.equal(await geste('', 'lancer', sans), 200);
  assert.deepEqual(liens.splice(0), ['codex://threads/new?path=' + encodeURIComponent(projet), 'codex://threads/new']);
  const choix = await lire('projets'); assert.equal(choix.dernier, ''); assert.equal(choix.iaSansProjet, 'codex');
  await geste('', 'noter', sans);
  const note = (await lire('agents')).file[0]; assert.equal(note.projet, '');
  assert.equal(await geste('', 'lancer', { ...sans, projet: 'Acme', equipe: 'claude' }), 200);
  assert.equal(await geste(note.id, 'lancerNote'), 200);
  assert.deepEqual(liens.splice(0), ['claude://code/new?folder=' + encodeURIComponent(projet), 'codex://threads/new']);
  for (const v of [{ texte: '', projet: 'Acme' }, { texte: 'x', projet: '' }, { texte: 'x', projet: 'Absent' }, { texte: 'x', projet: 'Acme', equipe: 'gemini' }, { texte: 'x', projet: 'Acme', equipe: 'claude' }]) assert.equal(await geste('', 'demarrer', v), 400, JSON.stringify(v));
  await geste('', 'noter', { texte: 'Range "les sons"\n& tout', projet: 'Acme', equipe: 'codex' }); await geste('', 'noter', { texte: 'Sans projet', projet: '', equipe: 'codex' }); await geste('', 'noter', { texte: 'Pour Claude', projet: 'Acme', equipe: 'claude' }); const { file } = await lire('agents'); assert.deepEqual(file.map(n => n.direct), [true, undefined, undefined]);
  const r = await envoyer(file[0].id, 'lancerNote'), { suivre } = await r.json(); assert.match(suivre, /^codex:[\da-f-]{36}$/); assert.equal((await lire('agents')).file.length, 2);
  let f = await jusque('fil?id=' + suivre, f => f?.vif && f.ecoute && f); const { id } = f; assert.notEqual(id, suivre, 'Codex choisit son numéro'); assert.deepEqual([f.ici, f.vif, f.mode], [true, 'Je com', 'workspace-write']); assert.deepEqual(forme(f), [['moi', 'Range "les sons"\n& tout', ''], ['fait', 'npm run essai', 'cours']]);
  for (let i = 0; !vivants.length && i < 60; i++) await dormir(50); // annoncé deux fois par seconde
  const [x] = recus(); assert.equal(x.cwd, projet); assert.deepEqual(vivants, [1], "l'app sait qu'un agent travaille");
  const a = await jusque('agents', r => { const a = r.agents.find(a => a.id === id); return a?.arretable && !a.provisoire && a; }); assert.deepEqual([a.etat, a.projet, a.ouvrable], ['travail', 'Acme', false]);
  assert.equal(await geste(id, 'repondre', ' '), 400); assert.equal(await geste(id, 'repondre', 'Et la doc'), 200); f = await jusque('fil?id=' + id, f => !f.ici && f); assert.deepEqual(forme(f).slice(2), [['moi', 'Et la doc', ''], ['dit', 'Reçu : Et la doc', '']]); assert.equal(f.ecoute, false);
  const q = await jusque('agents', r => tache(id)(r)?.repondre === 'direct' && tache(id)(r)); assert.deepEqual([q.type, q.texte], ['fini', 'Reçu : Et la doc']); await dormir(600); assert.deepEqual(vivants, [1, 0]);
  assert.equal(await geste(id, 'ouvrir'), 200); assert.deepEqual(liens, ['codex://threads/' + id.slice(6)]); assert.equal(await geste('', 'lancerNote'), 400); assert.equal(await geste(file[1].id, 'lancerNote'), 200); assert.match(liens[1], /^codex:\/\/threads\/new\?/, "sans projet, elle s'ouvre dans l'app");
  assert.equal(await geste(file[2].id, 'lancerNote'), 200); assert.match(liens[2], /^claude:\/\/code\/new\?.*Pour/, 'Claude aussi'); assert.equal(recus().length, 2, 'rien de plus ne part d\'ici');
});

test('un test refusé apparaît dans le fil, le bilan et À traiter même si le dernier message ne le dit pas', { timeout: 30_000 }, async () => {
  const id = 'claude:refus', ligne = x => JSON.stringify({ timestamp: new Date().toISOString(), cwd: projet, ...x }) + '\n', assistant = (stop_reason, ...content) => ligne({ type: 'assistant', message: { model: 'claude-x', stop_reason, content } });
  fs.writeFileSync(path.join(claude, 'projects', 'p', 'refus.jsonl'), ligne({ type: 'user', message: { role: 'user', content: 'Corrige' } }) + assistant('tool_use', { type: 'tool_use', id: 'test', name: 'Bash', input: { command: 'npm test' } }) + ligne({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'test', is_error: true, content: 'Permission for this tool use was denied. This session has no approval surface.' }] } }) + assistant('end_turn', { type: 'text', text: 'Code modifié.' }));
  fs.writeFileSync(path.join(claude, 'sessions', 'refus.json'), JSON.stringify({ pid: occupe.pid, sessionId: 'refus', cwd: projet, name: 'refus', status: 'idle', startedAt: Date.now(), entrypoint: 'cli' }));
  const q = await jusque('agents', r => tache(id)(r)?.verification && tache(id)(r));
  assert.equal(q.type, 'question');
  assert.equal(q.panne, undefined);
  const b = await lire('bilan?id=' + id), fil = await lire('fil?id=' + id);
  assert.deepEqual(b.bloque, ['npm run test · Aucun moyen de demander ton accord']);
  assert.equal(b.essais.length, 0);
  assert.equal(fil.entrees.find(e => e.k === 'fait').refus, b.refus[0].motif);
  assert.equal(await geste(id, 'vu'), 200);
  assert.equal(tache(id)(await lire('agents')), undefined);
});

test('ses accords se donnent depuis son fil', { timeout: 60_000 }, async () => {
  for (const [g, fin] of [['accepter', 'Lancé.'], ['refuser', 'Pas lancé.']]) {
    const id = await partir({ texte: 'accord' }), f = await jusque('fil?id=' + id, f => f?.accord && f); assert.deepEqual([f.accord.titre, f.accord.detail], ['Ton accord pour lancer : npm test', 'npm test']);
    for (let i = 0; !notifs.some(n => n.texte.includes('Ton accord')) && i < 200; i++) await dormir(100); assert.equal(notifs.find(n => n.texte.includes('Ton accord'))?.id, '', "sans lien, le clic sur la notification montre Open Space");
    assert.equal(await geste(id, g, f.accord.cle), 200); assert.equal((await jusque('fil?id=' + id, f => f && !f.ici && f)).entrees.at(-1).texte, fin);
  }
});

test('ses questions à choix se répondent depuis son fil', { timeout: 60_000 }, async () => {
  const id = await partir({ texte: 'choix' }), f = await jusque('fil?id=' + id, f => f?.accord && f); assert.deepEqual([f.accord.titre, f.accord.questions[0].choix.map(c => c.nom)], ['Quelle couleur ?', ['Rouge', 'Bleu']]);
  assert.equal(await geste(id, 'choisir', { cle: f.accord.cle, reponses: [{ choix: ['Bleu'], texte: '' }] }), 200); assert.equal((await jusque('fil?id=' + id, f => f && !f.ici && f)).entrees.at(-1).texte, 'Choisi : Bleu');
});

test('arrêté, il ne dit rien ; en panne, il dit pourquoi et rend le texte', { timeout: 60_000 }, async () => {
  const { id } = await jusque('fil?id=' + await partir({ texte: 'Longue' }), f => f?.vif && f); assert.equal(await geste('codex:inconnu', 'arreter'), 400); assert.equal(await geste(id, 'arreter'), 200); await jusque('fil?id=' + id, f => !f.ici); await dormir(1500); assert.equal(tache(id)(await lire('agents')), undefined);
  await partir({ texte: 'panne' }); const q = await jusque('agents', r => r.taches.find(t => t.panne)); assert.equal(q.texte, "L'agent n'a pas démarré : Error: quota épuisé");
});

test('Codex démarre lentement, reste contrôlable et entre une seule fois dans la pièce', { timeout: 60_000 }, async () => {
  const source = fs.readFileSync(path.join(import.meta.dirname, '..', 'bureau.js'), 'utf8');
  const aLeurPoste = vm.runInNewContext(source.match(/^function aLeurPoste[\s\S]*?^}/m)[0] + ';aLeurPoste');
  fs.writeFileSync(path.join(D, 'lent'), '');
  const { agents, taches } = await lire('agents'), avant = new Set([...agents, ...taches].map(a => a.id)), depart = await partir({ texte: 'En route' }), vus = new Set();
  function relever(r) {
    for (const a of aLeurPoste(r.agents, r.taches)) if (a.id === depart || !avant.has(a.id)) vus.add(a.id);
    return r.agents.find(a => !avant.has(a.id));
  }
  const carte = await jusque('agents', relever);
  assert.equal(carte.id, depart); assert.equal(carte.arretable, true); assert.equal(vus.size, 0);
  fs.rmSync(path.join(D, 'lent'));
  const { id } = await jusque('agents', r => { const a = relever(r); return a && a.id !== depart && a; });
  assert.deepEqual([...vus], [id]);
  await jusque('fil?id=' + depart, f => f?.id === id && f.ecoute && f.mode === 'workspace-write');
  assert.equal(await geste(id, 'repondre', 'La suite'), 200);
  await jusque('fil?id=' + id, f => f?.entrees.at(-1).texte === 'Reçu : La suite');
  assert.equal(await geste(depart, 'arreter'), 200, 'la carte précédente sait encore l’arrêter');
});

test('Codex part avec le mode choisi dans son app, relu à chaque départ', { timeout: 60_000 }, async () => {
  assert.deepEqual((await lire('projets')).modes, { codex: 'workspace-write' });
  fs.writeFileSync(path.join(codex, '.codex-global-state.json'), JSON.stringify({ 'electron-owner-atoms:a': { 'agent-mode-by-host-id': { local: 'guardian-approvals' } } }));
  assert.deepEqual((await lire('projets')).modes, { codex: 'auto' });
  const b = new DatabaseSync(path.join(codex, '.codex-global-state.sqlite')); b.exec('CREATE TABLE settings (scope TEXT NOT NULL, key TEXT NOT NULL, value TEXT NOT NULL, PRIMARY KEY (scope, key)) WITHOUT ROWID');
  const choisir = (scope, agentMode) => b.prepare('INSERT OR REPLACE INTO settings VALUES (?, ?, ?)').run(scope, 'permission-selection-by-host-id:local', JSON.stringify({ kind: 'agent-mode', agentMode })), lu = async () => (await lire('projets')).modes.codex;
  assert.equal(await lu(), 'workspace-write', "la base fait foi, pas l'ancien fichier"); choisir('a', 'read-only'); assert.equal(await lu(), 'read-only'); choisir('a', 'guardian-approvals'); assert.equal(await lu(), 'auto'); choisir('b', 'full-access'); assert.equal(await lu(), 'workspace-write', 'deux comptes en désaccord : il demande'); choisir('b', 'guardian-approvals'); b.close();
  const id = await partir({ texte: 'Selon le mode' }); assert.equal((await jusque('fil?id=' + id, f => f?.ecoute && f)).mode, 'auto'); assert.equal(await geste(id, 'arreter'), 200); const { developerInstructions, ...depart } = JSON.parse(fs.readFileSync(path.join(D, 'depart.json'), 'utf8')); assert.match(developerInstructions, /update_plan/); assert.match(developerInstructions, /\[statut\]: # "fini"/); assert.deepEqual(depart, { sandbox: 'workspace-write', approvalPolicy: 'on-request', approvalsReviewer: 'auto_review', cwd: projet });
});

test("fermer Open Space arrête l'agent, et sa carte le dit au retour", { timeout: 60_000 }, async () => {
  const { id } = await jusque('fil?id=' + await partir({ texte: 'Encore' }), f => f?.ecoute && f); await jusque('agents', r => r.agents.some(a => a.id === id && a.arretable)); await dormir(1500); moteur.stdin.end(); await new Promise(r => moteur.on('exit', r)); await demarrer();
  const q = await jusque('agents', tache(id)); assert.equal(q.texte, "S'est arrêté avant d'avoir fini."); assert.equal((await lire('fil?id=' + id)).entrees[0].texte, 'Encore');
});
