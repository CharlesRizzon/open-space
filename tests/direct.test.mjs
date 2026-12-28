// Lancer un agent d'ici, le suivre, lui écrire et lui donner ses accords, avec le vrai moteur et de faux agents, dans un dossier jetable. Ni Claude ni Codex ne sont lancés.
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
// Il parle et tient son journal comme claude -p : il lance une commande, attend le message suivant, puis finit. « accord » en demande un, « choix » pose une question, « panne » se ferme sans lire.
fs.writeFileSync(faux, `import fs from 'node:fs'; import path from 'node:path'; import readline from 'node:readline';
const [equipe, ...args] = process.argv.slice(2), C = process.env.CLAUDE_CONFIG_DIR, D = path.dirname(C), dire = o => console.log(JSON.stringify(o));
if (equipe === 'codex') {
  if (!fs.existsSync(path.join(D, 'lent'))) { console.error('Error: quota épuisé'); process.exit(1); }
  const threadId = '01234567-89ab-cdef-0123-456789abcde' + (fs.existsSync(path.join(D, 'autre')) ? 'e' : 'f');
  for await (const l of readline.createInterface({ input: process.stdin })) {
    const m = JSON.parse(l);
    if (m.method === 'thread/start') {
      fs.writeFileSync(path.join(D, 'depart.json'), JSON.stringify(m.params));
      for (const fin = Date.now() + 25000; !fs.existsSync(path.join(D, 'pret'));) {
        if (Date.now() > fin) process.exit(1);
        await new Promise(r => setTimeout(r, 50));
      }
      dire({ id: m.id, result: { thread: { id: threadId } } });
    } else if (m.id != null) {
      dire({ id: m.id, result: {} });
      if (m.method === 'turn/start') dire({ method: 'turn/started', params: { threadId, turn: { id: 'tour' } } });
      if (m.method === 'turn/steer') dire({ method: 'item/agentMessage/delta', params: { threadId, delta: m.params.input[0].text } });
    }
  }
} else {
const neuf = args.indexOf('--session-id') >= 0, id = args[args.indexOf(neuf ? '--session-id' : '--resume') + 1], j = path.join(C, 'projects', 'p', id + '.jsonl'), ligne = x => fs.appendFileSync(j, JSON.stringify({ timestamp: new Date().toISOString(), cwd: process.cwd(), ...x }) + '\\n');
const assistant = (stop_reason, ...content) => { const message = { model: 'claude-x', stop_reason, content }; ligne({ type: 'assistant', message }); dire({ type: 'assistant', message }); }, session = path.join(C, 'sessions', process.pid + '.json');
const finir = text => { assistant('end_turn', { type: 'text', text }); dire({ type: 'result', subtype: 'success', result: text }); }, lignes = readline.createInterface({ input: process.stdin }); let n = 0;
lignes.on('close', () => { fs.rmSync(session, { force: true }); process.exit(0); });
lignes.on('line', l => { const m = JSON.parse(l);
  if (m.type === 'control_response') { const { behavior, updatedInput } = m.response.response; finir(updatedInput?.answers ? 'Choisi : ' + Object.values(updatedInput.answers) : behavior === 'allow' ? 'Lancé.' : 'Pas lancé.'); return; }
  const t = m.message.content; fs.appendFileSync(path.join(D, 'recu.jsonl'), JSON.stringify({ args, texte: t, cwd: process.cwd() }) + '\\n'); if (t === 'panne') { console.error('Error: quota épuisé'); process.exit(1); }
  ligne({ type: 'user', message: m.message }); if (n++) { finir('Reçu : ' + t); return; }
  fs.writeFileSync(session, JSON.stringify({ pid: process.pid, sessionId: id, cwd: process.cwd(), name: id, status: 'busy', startedAt: Date.now(), entrypoint: 'sdk-cli' }));
  if (t === 'accord') { dire({ type: 'control_request', request_id: 'r1', request: { subtype: 'can_use_tool', tool_name: 'Bash', input: { command: 'npm test' } } }); return; }
  if (t === 'choix') { dire({ type: 'control_request', request_id: 'r2', request: { subtype: 'can_use_tool', tool_name: 'AskUserQuestion', input: { questions: [{ question: 'Quelle couleur ?', options: [{ label: 'Rouge' }, { label: 'Bleu' }] }] } } }); return; }
  if (t === 'refus') {
    assistant('tool_use', { type: 'tool_use', id: 'test', name: 'Bash', input: { command: 'npm test' } });
    ligne({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'test', is_error: true, content: 'Permission for this tool use was denied. This session has no approval surface.' }] } });
    finir('Code modifié.'); return;
  }
  assistant('tool_use', { type: 'tool_use', id: 't', name: 'Bash', input: { command: 'npm run essai' } }); dire({ type: 'stream_event', parent_tool_use_id: null, event: { type: 'content_block_start' } }); dire({ type: 'stream_event', parent_tool_use_id: null, event: { type: 'content_block_delta', delta: { type: 'text_delta', text: 'Je com' } } });
});
}
`);
let moteur, port, liens = [], vivants = [], notifs = [];
async function demarrer() {
  port = 0; moteur = spawn(...MOTEUR, { cwd: path.join(import.meta.dirname, '..'), env: { ...process.env, BUREAU_NODE: process.execPath, CLAUDECODE: '1', BUREAU_APP: '1', BUREAU_FAUX_AGENT: faux, BUREAU_DONNEES: donnees, CLAUDE_CONFIG_DIR: claude, CODEX_HOME: codex, BUREAU_ANTIGRAVITY: path.join(D, 'gemini') }, stdio: ['pipe', 'pipe', 'inherit'] }); procs.push(moteur);
  let r = ''; moteur.stdout.setEncoding('utf8').on('data', d => { r += d; const l = r.split('\n'); r = l.pop(); for (const x of l) if (x.startsWith('PORT ')) port = +x.slice(5); else if (x.startsWith('OUVRIR ')) liens.push(x.slice(7)); else if (x.startsWith('VIVANTS ')) vivants.push(+x.slice(8)); else if (x.startsWith('NOTIF ')) notifs.push(...JSON.parse(x.slice(6)).taches); });
  while (!port) await dormir(50);
}
const lire = async u => (await fetch(`http://localhost:${port}/api/${u}`)).json(), envoyer = (id, geste, valeur) => fetch(`http://localhost:${port}/api/tache`, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: `http://localhost:${port}` }, body: JSON.stringify({ id, geste, valeur }) }), geste = async (...a) => (await envoyer(...a)).status;
const jusque = async (u, f) => { for (const fin = Date.now() + 20_000; Date.now() < fin; await dormir(200)) { const r = f(await lire(u)); if (r) return r; } assert.fail('rien après 20 s : ' + f); }, recus = () => fs.readFileSync(path.join(D, 'recu.jsonl'), 'utf8').trim().split('\n').map(x => JSON.parse(x));
const partir = async v => { const r = await envoyer('', 'demarrer', { projet: 'Acme', equipe: 'claude', ...v }); assert.equal(r.status, 200); return (await r.json()).suivre; }, tache = id => r => r.taches.find(t => t.id === id), forme = f => f.entrees.map(e => [e.k, e.texte, e.etat || '']);
test.after(async () => { for (const p of procs) p.kill(); await dormir(800); fs.rmSync(D, { recursive: true, force: true, maxRetries: 5 }); });

test('il part, se suit en direct, reçoit un message, finit et se reprend dans son app', { timeout: 90_000 }, async () => {
  await demarrer(); moteur.stdin.write(JSON.stringify({ geste: 'ajouterProjet', valeur: projet }) + '\n'); await dormir(300); assert.deepEqual((await lire('projets')).demarrables, ['claude', 'codex']);
  for (const v of [{ texte: '', projet: 'Acme' }, { texte: 'x', projet: '' }, { texte: 'x', projet: 'Absent' }, { texte: 'x', projet: 'Acme', equipe: 'gemini' }]) assert.equal(await geste('', 'demarrer', v), 400, JSON.stringify(v));
  await geste('', 'noter', { texte: 'Range "les sons"\n& tout', projet: 'Acme', equipe: 'claude' }); await geste('', 'noter', { texte: 'Sans projet', projet: '', equipe: 'claude' }); const { file } = await lire('agents'); assert.deepEqual(file.map(n => n.direct), [true, undefined]);
  const r = await envoyer(file[0].id, 'lancerNote'), { suivre: id } = await r.json(); assert.match(id, /^claude:[\da-f-]{36}$/); assert.equal((await lire('agents')).file.length, 1);
  let f = await jusque('fil?id=' + id, f => f?.vif && f.ecoute && f); assert.deepEqual([f.ici, f.vif, f.mode], [true, 'Je com', 'acceptEdits']); assert.deepEqual(forme(f), [['moi', 'Range "les sons"\n& tout', ''], ['fait', 'npm run essai', 'cours']]);
  for (let i = 0; !vivants.length && i < 60; i++) await dormir(50); // annoncé deux fois par seconde
  const [x] = recus(); assert.equal(x.cwd, projet); assert.equal(x.args[x.args.indexOf('--permission-mode') + 1], 'acceptEdits'); assert.deepEqual(vivants, [1], "l'app sait qu'un agent travaille");
  const a = await jusque('agents', r => { const a = r.agents.find(a => a.id === id); return a?.genre !== 'pense' && a; }); assert.deepEqual([a.etat, a.projet, a.arretable, a.ouvrable], ['travail', 'Acme', true, false]);
  assert.equal(await geste(id, 'repondre', ' '), 400); assert.equal(await geste(id, 'repondre', 'Et la doc'), 200); f = await jusque('fil?id=' + id, f => !f.ici && f); assert.deepEqual(forme(f).slice(2), [['moi', 'Et la doc', ''], ['dit', 'Reçu : Et la doc', '']]); assert.equal(f.ecoute, false);
  const q = await jusque('agents', r => tache(id)(r)?.repondre === 'direct' && tache(id)(r)); assert.deepEqual([q.type, q.texte], ['fini', 'Reçu : Et la doc']); await dormir(600); assert.deepEqual(vivants, [1, 0]);
  assert.equal(await geste(id, 'ouvrir'), 200); assert.deepEqual(liens, ['claude://resume?session=' + id.slice(7)]); assert.equal(await geste('', 'lancerNote'), 400); assert.equal(await geste(file[1].id, 'lancerNote'), 200); assert.match(liens[1], /^claude:\/\/code\/new\?/, "sans projet, elle s'ouvre dans l'app");
});

test('un test refusé apparaît dans le fil, le bilan et À traiter même si le dernier message ne le dit pas', { timeout: 30_000 }, async () => {
  const id = await partir({ texte: 'refus' });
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
    const id = await partir({ texte: 'accord' }), f = await jusque('fil?id=' + id, f => f?.accord && f); assert.deepEqual([f.accord.titre, f.accord.detail, f.ecoute], ['Ton accord pour lancer : npm test', 'npm test', false]);
    for (let i = 0; !notifs.some(n => n.texte.includes('Ton accord')) && i < 200; i++) await dormir(100); assert.equal(notifs.find(n => n.texte.includes('Ton accord'))?.id, '', "sans lien, le clic sur la notification montre Open Space");
    assert.equal(await geste(id, g, f.accord.cle), 200); assert.equal((await jusque('fil?id=' + id, f => !f.ici && f)).entrees.at(-1).texte, fin);
  }
});

test('ses questions à choix se répondent depuis son fil', { timeout: 60_000 }, async () => {
  const id = await partir({ texte: 'choix' }), f = await jusque('fil?id=' + id, f => f?.accord && f); assert.ok(!recus().at(-1).args.includes('AskUserQuestion')); assert.deepEqual([f.accord.titre, f.accord.questions[0].choix.map(c => c.nom)], ['Quelle couleur ?', ['Rouge', 'Bleu']]);
  assert.equal(await geste(id, 'choisir', { cle: f.accord.cle, reponses: [{ choix: ['Bleu'], texte: '' }] }), 200); assert.equal((await jusque('fil?id=' + id, f => !f.ici && f)).entrees.at(-1).texte, 'Choisi : Bleu');
});

test('arrêté, il ne dit rien ; en panne, il dit pourquoi et rend le texte', { timeout: 60_000 }, async () => {
  const id = await partir({ texte: 'Longue' }); await jusque('fil?id=' + id, f => f?.vif); assert.equal(await geste('claude:inconnu', 'arreter'), 400); assert.equal(await geste(id, 'arreter'), 200); await jusque('fil?id=' + id, f => !f.ici); await dormir(1500); assert.equal(tache(id)(await lire('agents')), undefined);
  for (const equipe of ['claude', 'codex']) { const id = await partir({ texte: 'panne', equipe }), q = await jusque('agents', tache(id)); assert.equal(q.panne, true, equipe); assert.equal(q.texte, "L'agent n'a pas démarré : Error: quota épuisé"); }
});

test('Codex démarre lentement, reste contrôlable et entre une seule fois dans la pièce', { timeout: 60_000 }, async () => {
  const source = fs.readFileSync(path.join(import.meta.dirname, '..', 'bureau.js'), 'utf8');
  const aLeurPoste = vm.runInNewContext(source.match(/^function aLeurPoste[\s\S]*?^}/m)[0] + ';aLeurPoste');
  fs.writeFileSync(path.join(D, 'lent'), '');
  const depart = await partir({ texte: 'En route', equipe: 'codex' }), vus = new Set();
  function relever(r) {
    for (const a of aLeurPoste(r.agents, r.taches)) if (a.equipe === 'codex' && a.nom === 'En route') vus.add(a.id);
    return r.agents.find(a => a.nom === 'En route');
  }
  const carte = await jusque('agents', relever);
  assert.equal(carte.id, depart); assert.equal(carte.arretable, true); assert.equal(vus.size, 0);
  fs.writeFileSync(path.join(D, 'pret'), '');
  const id = 'codex:01234567-89ab-cdef-0123-456789abcdef';
  await jusque('agents', r => relever(r)?.id === id);
  assert.deepEqual([...vus], [id]);
  await jusque('fil?id=' + depart, f => f?.id === id && f.ecoute && f.mode === 'workspace-write');
  assert.equal(await geste(id, 'repondre', 'La suite'), 200);
  await jusque('fil?id=' + id, f => f?.vif === 'La suite');
  assert.equal(await geste(depart, 'arreter'), 200, 'la carte précédente sait encore l’arrêter');
});

test('chacun part avec le mode choisi dans son app, relu à chaque départ', { timeout: 60_000 }, async () => {
  const modeDe = async equipe => { const id = await partir({ texte: 'Selon le mode', equipe }), f = await jusque('fil?id=' + id, f => f?.ecoute && f); assert.equal(await geste(id, 'arreter'), 200); await jusque('fil?id=' + id, f => !f?.ici); return f.mode; };
  assert.deepEqual((await lire('projets')).modes, { claude: 'acceptEdits', codex: 'workspace-write' });
  fs.writeFileSync(path.join(claude, 'settings.json'), JSON.stringify({ permissions: { defaultMode: 'auto' } }));
  fs.writeFileSync(path.join(codex, '.codex-global-state.json'), JSON.stringify({ 'electron-owner-atoms:a': { 'agent-mode-by-host-id': { local: 'guardian-approvals' } } }));
  assert.deepEqual((await lire('projets')).modes, { claude: 'auto', codex: 'auto' });
  const b = new DatabaseSync(path.join(codex, '.codex-global-state.sqlite')); b.exec('CREATE TABLE settings (scope TEXT NOT NULL, key TEXT NOT NULL, value TEXT NOT NULL, PRIMARY KEY (scope, key)) WITHOUT ROWID');
  const choisir = (scope, agentMode) => b.prepare('INSERT OR REPLACE INTO settings VALUES (?, ?, ?)').run(scope, 'permission-selection-by-host-id:local', JSON.stringify({ kind: 'agent-mode', agentMode })), lu = async () => (await lire('projets')).modes.codex;
  assert.equal(await lu(), 'workspace-write', "la base fait foi, pas l'ancien fichier"); choisir('a', 'read-only'); assert.equal(await lu(), 'read-only'); choisir('a', 'guardian-approvals'); assert.equal(await lu(), 'auto'); choisir('b', 'full-access'); assert.equal(await lu(), 'workspace-write', 'deux comptes en désaccord : il demande'); choisir('b', 'guardian-approvals'); b.close();
  assert.equal(await modeDe('claude'), 'auto'); const x = recus().at(-1); assert.equal(x.args[x.args.indexOf('--permission-mode') + 1], 'auto');
  fs.writeFileSync(path.join(D, 'autre'), ''); assert.equal(await modeDe('codex'), 'auto'); const { developerInstructions, ...depart } = JSON.parse(fs.readFileSync(path.join(D, 'depart.json'), 'utf8')); assert.match(developerInstructions, /update_plan/); assert.deepEqual(depart, { sandbox: 'workspace-write', approvalPolicy: 'on-request', approvalsReviewer: 'auto_review', cwd: projet });
});

test("fermer Open Space arrête l'agent, et sa carte le dit au retour", { timeout: 60_000 }, async () => {
  const id = await partir({ texte: 'Encore' }); await jusque('fil?id=' + id, f => f?.ecoute); moteur.stdin.end(); await new Promise(r => moteur.on('exit', r)); await demarrer();
  const q = await jusque('agents', tache(id)); assert.equal(q.texte, "S'est arrêté avant d'avoir fini."); assert.equal((await lire('fil?id=' + id)).entrees[0].texte, 'Encore');
});
