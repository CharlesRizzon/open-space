// Lancer un agent d'ici, le suivre, lui écrire et lui donner ses accords, avec le vrai moteur et de faux agents, dans un dossier jetable. Ni Claude ni Codex ne sont lancés.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { setTimeout as dormir } from 'node:timers/promises';
import { MOTEUR } from './lancer.mjs';

const D = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'open-space-direct-'))), claude = path.join(D, 'claude'), codex = path.join(D, 'codex'), donnees = path.join(D, 'donnees'), projet = path.join(D, 'Clients', 'Acme'), faux = path.join(D, 'faux.mjs'), procs = [];
for (const d of [path.join(claude, 'sessions'), path.join(claude, 'projects', 'p'), codex, donnees, projet]) fs.mkdirSync(d, { recursive: true });
// Il parle et tient son journal comme claude -p : il lance une commande, attend le message suivant, puis finit. « accord » en demande un, « panne » se ferme sans lire. Codex ne fait que tomber en panne.
fs.writeFileSync(faux, `import fs from 'node:fs'; import path from 'node:path'; import readline from 'node:readline';
const [equipe, ...args] = process.argv.slice(2), C = process.env.CLAUDE_CONFIG_DIR, D = path.dirname(C), dire = o => console.log(JSON.stringify(o));
if (equipe === 'codex') { console.error('Error: quota épuisé'); process.exit(1); }
const neuf = args.indexOf('--session-id') >= 0, id = args[args.indexOf(neuf ? '--session-id' : '--resume') + 1], j = path.join(C, 'projects', 'p', id + '.jsonl'), ligne = x => fs.appendFileSync(j, JSON.stringify({ timestamp: new Date().toISOString(), cwd: process.cwd(), ...x }) + '\\n');
const assistant = (stop_reason, ...content) => { const message = { model: 'claude-x', stop_reason, content }; ligne({ type: 'assistant', message }); dire({ type: 'assistant', message }); }, session = path.join(C, 'sessions', process.pid + '.json');
const finir = text => { assistant('end_turn', { type: 'text', text }); dire({ type: 'result', subtype: 'success', result: text }); }, lignes = readline.createInterface({ input: process.stdin }); let n = 0;
lignes.on('close', () => { fs.rmSync(session, { force: true }); process.exit(0); });
lignes.on('line', l => { const m = JSON.parse(l);
  if (m.type === 'control_response') { finir(m.response.response.behavior === 'allow' ? 'Lancé.' : 'Pas lancé.'); return; }
  const t = m.message.content; fs.appendFileSync(path.join(D, 'recu.jsonl'), JSON.stringify({ args, texte: t, cwd: process.cwd() }) + '\\n'); if (t === 'panne') { console.error('Error: quota épuisé'); process.exit(1); }
  ligne({ type: 'user', message: m.message }); if (n++) { finir('Reçu : ' + t); return; }
  fs.writeFileSync(session, JSON.stringify({ pid: process.pid, sessionId: id, cwd: process.cwd(), name: id, status: 'busy', startedAt: Date.now(), entrypoint: 'sdk-cli' }));
  if (t === 'accord') { dire({ type: 'control_request', request_id: 'r1', request: { subtype: 'can_use_tool', tool_name: 'Bash', input: { command: 'npm test' } } }); return; }
  assistant('tool_use', { type: 'tool_use', id: 't', name: 'Bash', input: { command: 'npm run essai' } }); dire({ type: 'stream_event', parent_tool_use_id: null, event: { type: 'content_block_start' } }); dire({ type: 'stream_event', parent_tool_use_id: null, event: { type: 'content_block_delta', delta: { type: 'text_delta', text: 'Je com' } } });
});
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
  let f = await jusque('fil?id=' + id, f => f?.vif && f.ecoute && f); assert.deepEqual([f.ici, f.vif], [true, 'Je com']); assert.deepEqual(forme(f), [['moi', 'Range "les sons"\n& tout', ''], ['fait', 'npm run essai', 'cours']]);
  for (let i = 0; !vivants.length && i < 60; i++) await dormir(50); // annoncé deux fois par seconde
  const [x] = recus(); assert.equal(x.cwd, projet); assert.equal(x.args[x.args.indexOf('--permission-mode') + 1], 'acceptEdits'); assert.deepEqual(vivants, [1], "l'app sait qu'un agent travaille");
  const a = await jusque('agents', r => { const a = r.agents.find(a => a.id === id); return a?.genre !== 'pense' && a; }); assert.deepEqual([a.etat, a.projet, a.arretable, a.ouvrable], ['travail', 'Acme', true, false]);
  assert.equal(await geste(id, 'repondre', ' '), 400); assert.equal(await geste(id, 'repondre', 'Et la doc'), 200); f = await jusque('fil?id=' + id, f => !f.ici && f); assert.deepEqual(forme(f).slice(2), [['moi', 'Et la doc', ''], ['dit', 'Reçu : Et la doc', '']]); assert.equal(f.ecoute, false);
  const q = await jusque('agents', r => tache(id)(r)?.repondre === 'direct' && tache(id)(r)); assert.deepEqual([q.type, q.texte], ['fini', 'Reçu : Et la doc']); await dormir(600); assert.deepEqual(vivants, [1, 0]);
  assert.equal(await geste(id, 'ouvrir'), 200); assert.deepEqual(liens, ['claude://resume?session=' + id.slice(7)]); assert.equal(await geste('', 'lancerNote'), 400); assert.equal(await geste(file[1].id, 'lancerNote'), 200); assert.match(liens[1], /^claude:\/\/code\/new\?/, "sans projet, elle s'ouvre dans l'app");
});

test('ses accords se donnent depuis son fil', { timeout: 60_000 }, async () => {
  for (const [g, fin] of [['accepter', 'Lancé.'], ['refuser', 'Pas lancé.']]) {
    const id = await partir({ texte: 'accord' }), f = await jusque('fil?id=' + id, f => f?.accord && f); assert.deepEqual([f.accord.titre, f.accord.detail, f.ecoute], ['Ton accord pour lancer : npm test', 'npm test', false]);
    for (let i = 0; !notifs.some(n => n.texte.includes('Ton accord')) && i < 200; i++) await dormir(100); assert.equal(notifs.find(n => n.texte.includes('Ton accord'))?.id, '', "sans lien, le clic sur la notification montre Open Space");
    assert.equal(await geste(id, g, f.accord.cle), 200); assert.equal((await jusque('fil?id=' + id, f => !f.ici && f)).entrees.at(-1).texte, fin);
  }
});

test('arrêté, il ne dit rien ; en panne, il dit pourquoi et rend le texte', { timeout: 60_000 }, async () => {
  const id = await partir({ texte: 'Longue' }); await jusque('fil?id=' + id, f => f?.vif); assert.equal(await geste('claude:inconnu', 'arreter'), 400); assert.equal(await geste(id, 'arreter'), 200); await jusque('fil?id=' + id, f => !f.ici); await dormir(1500); assert.equal(tache(id)(await lire('agents')), undefined);
  for (const equipe of ['claude', 'codex']) { const id = await partir({ texte: 'panne', equipe }), q = await jusque('agents', tache(id)); assert.equal(q.panne, true, equipe); assert.equal(q.texte, "L'agent n'a pas démarré : Error: quota épuisé"); }
});

test("fermer Open Space arrête l'agent, et sa carte le dit au retour", { timeout: 60_000 }, async () => {
  const id = await partir({ texte: 'Encore' }); await jusque('fil?id=' + id, f => f?.ecoute); moteur.stdin.end(); await new Promise(r => moteur.on('exit', r)); await demarrer();
  const q = await jusque('agents', tache(id)); assert.equal(q.texte, "S'est arrêté avant d'avoir fini."); assert.equal((await lire('fil?id=' + id)).entrees[0].texte, 'Encore');
});
