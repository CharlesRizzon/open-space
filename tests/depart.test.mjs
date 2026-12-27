// « Démarrer tout de suite », avec le vrai moteur et un faux agent, dans un dossier jetable. Ni Claude ni Codex ne sont lancés.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { setTimeout as dormir } from 'node:timers/promises';
import { MOTEUR } from './lancer.mjs';
import { reglages } from '../depart.mjs';

const D = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'open-space-depart-'))), claude = path.join(D, 'claude'), codex = path.join(D, 'codex'), donnees = path.join(D, 'donnees'), projet = path.join(D, 'Clients', 'Acme'), faux = path.join(D, 'faux.mjs'), procs = [];
for (const d of [path.join(claude, 'sessions'), path.join(claude, 'projects', 'p'), codex, donnees, projet]) fs.mkdirSync(d, { recursive: true });
// Il note ce qu'il a reçu, travaille tant que le fichier « fin » n'existe pas, répond, puis se ferme, comme claude -p.
fs.writeFileSync(faux, `import fs from 'node:fs'; import path from 'node:path';
const [equipe, ...args] = process.argv.slice(2), C = process.env.CLAUDE_CONFIG_DIR, D = path.dirname(C); let texte = ''; for await (const d of process.stdin) texte += d;
fs.appendFileSync(path.join(D, 'recu.jsonl'), JSON.stringify({ equipe, args, texte, cwd: process.cwd(), bureau: Object.keys(process.env).filter(k => /^(BUREAU_|CLAUDECODE)/.test(k)) }) + '\\n');
if (texte === 'panne') { console.error('Error: quota épuisé'); process.exit(1); }
const id = args[args.indexOf('--session-id') + 1], j = path.join(C, 'projects', 'p', id + '.jsonl'), ligne = x => fs.appendFileSync(j, JSON.stringify({ timestamp: new Date().toISOString(), cwd: process.cwd(), ...x }) + '\\n');
ligne({ type: 'user', message: { role: 'user', content: texte } }); ligne({ type: 'assistant', message: { model: 'claude-x', stop_reason: 'tool_use', content: [{ type: 'tool_use', id: 't', name: 'Bash', input: { description: 'Teste' } }] } });
fs.writeFileSync(path.join(C, 'sessions', process.pid + '.json'), JSON.stringify({ pid: process.pid, sessionId: id, cwd: process.cwd(), name: args.find(a => a.startsWith('--name=')).slice(7), status: 'busy', startedAt: Date.now(), entrypoint: 'sdk-cli' }));
while (!fs.existsSync(path.join(D, 'fin'))) await new Promise(r => setTimeout(r, 100));
ligne({ type: 'assistant', message: { model: 'claude-x', stop_reason: 'end_turn', content: [{ type: 'text', text: 'Tout est fait.' }] } });
`);
let moteur, port, liens = [];
async function demarrer() {
  port = 0; moteur = spawn(...MOTEUR, { cwd: path.join(import.meta.dirname, '..'), env: { ...process.env, BUREAU_NODE: process.execPath, CLAUDECODE: '1', BUREAU_APP: '1', BUREAU_FAUX_AGENT: faux, BUREAU_DONNEES: donnees, CLAUDE_CONFIG_DIR: claude, CODEX_HOME: codex, BUREAU_ANTIGRAVITY: path.join(D, 'gemini') }, stdio: ['pipe', 'pipe', 'inherit'] }); procs.push(moteur);
  let r = ''; moteur.stdout.setEncoding('utf8').on('data', d => { r += d; const l = r.split('\n'); r = l.pop(); for (const x of l) if (x.startsWith('PORT ')) port = +x.slice(5); else if (x.startsWith('OUVRIR ')) liens.push(x.slice(7)); });
  while (!port) await dormir(50);
}
const lire = async u => (await fetch(`http://localhost:${port}/api/${u}`)).json(), geste = async (id, geste, valeur) => (await fetch(`http://localhost:${port}/api/tache`, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: `http://localhost:${port}` }, body: JSON.stringify({ id, geste, valeur }) })).status;
const jusque = async f => { for (const fin = Date.now() + 20_000; Date.now() < fin; await dormir(300)) { const r = f(await lire('agents')); if (r) return r; } }, recus = () => fs.readFileSync(path.join(D, 'recu.jsonl'), 'utf8').trim().split('\n').map(x => JSON.parse(x));
const agent = (r, nom) => r.agents.find(a => a.nom === nom), tache = (r, nom) => r.taches.find(t => t.nom === nom);
test.after(async () => { fs.writeFileSync(path.join(D, 'fin'), ''); for (const p of procs) p.kill(); await dormir(800); fs.rmSync(D, { recursive: true, force: true, maxRetries: 5 }); });

test('chaque agent est limité au dossier du projet', () => {
  const c = reglages('claude', { id: 'x', nom: '--dangerously-skip-permissions' }); assert.equal(c[c.indexOf('--permission-mode') + 1], 'acceptEdits'); assert.equal(c[c.indexOf('--permission-prompts') + 1], 'none'); assert.ok(!c.includes('--dangerously-skip-permissions'), 'le nom ne peut pas devenir un réglage');
  const x = reglages('codex', { config: '[mcp_servers.unreal]\ncommand = "x"\n[mcp_servers.unreal.env]\nA = "1"\n[mcp_servers."a b"]\n' }); assert.equal(x[x.indexOf('-s') + 1], 'workspace-write'); assert.equal(x.at(-1), '-');
  for (const r of ['approval_policy="never"', 'sandbox_workspace_write.writable_roots=[]', 'sandbox_workspace_write.exclude_tmpdir_env_var=true', 'mcp_servers.unreal.enabled=false', 'mcp_servers."a b".enabled=false']) assert.equal(x.filter(y => y === r).length, 1, r);
});

test('il part, travaille, survit au moteur, finit et se reprend dans son app', { timeout: 120_000 }, async () => {
  await demarrer(); moteur.stdin.write(JSON.stringify({ geste: 'ajouterProjet', valeur: projet }) + '\n'); await dormir(300); assert.deepEqual((await lire('projets')).demarrables, ['claude', 'codex']);
  for (const v of [{ texte: '', projet: 'Acme' }, { texte: 'x', projet: '' }, { texte: 'x', projet: 'Absent' }, { texte: 'x', projet: 'Acme', equipe: 'gemini' }]) assert.equal(await geste('', 'demarrer', v), 400, JSON.stringify(v));
  await geste('', 'noter', { texte: 'Range "les sons"\n& tout', projet: 'Acme', equipe: 'claude' }); const note = (await lire('agents')).file[0];
  assert.equal(await geste('', 'demarrer', { ...note }), 200); const nom = 'Range "les sons" & tout', a = await jusque(r => { const a = agent(r, nom); return a?.genre !== 'pense' && a; });
  assert.ok(a, 'au bureau'); assert.deepEqual([a.etat, a.projet, a.arretable, a.ouvrable], ['travail', 'Acme', true, false]); assert.equal((await lire('agents')).file.length, 0, "la note est partie de « À lancer »");
  const [r] = recus(); assert.equal(r.texte, note.texte); assert.equal(r.cwd, projet); assert.deepEqual(r.bureau, []);
  moteur.kill(); await dormir(500); await demarrer(); assert.ok(await jusque(r => agent(r, nom)?.arretable), 'toujours là après un redémarrage');
  fs.writeFileSync(path.join(D, 'fin'), ''); const q = await jusque(r => tache(r, nom)); assert.equal(q?.type, 'fini'); assert.equal(q.texte, 'Tout est fait.');
  await dormir(1500); assert.equal(await geste(q.id, 'ouvrir'), 200); assert.deepEqual(liens, ['claude://resume?session=' + q.id.slice(7)]);
});

test('arrêté, il ne dit rien ; en panne, il dit pourquoi', { timeout: 60_000 }, async () => {
  fs.rmSync(path.join(D, 'fin')); assert.equal(await geste('', 'demarrer', { texte: 'Longue', projet: 'Acme', equipe: 'claude' }), 200); const a = await jusque(r => { const a = agent(r, 'Longue'); return a?.genre !== 'pense' && a; });
  assert.equal(await geste('claude:inconnu', 'arreter'), 400); assert.equal(await geste(a.id, 'arreter'), 200); assert.ok(await jusque(r => !agent(r, 'Longue'))); await dormir(1500); assert.equal(tache(await lire('agents'), 'Longue'), undefined);
  for (const equipe of ['claude', 'codex']) { assert.equal(await geste('', 'demarrer', { texte: 'panne', projet: 'Acme', equipe }), 200); const q = await jusque(r => r.taches.find(t => t.nom === 'panne' && t.equipe === equipe)); assert.equal(q?.panne, true, equipe); assert.equal(q.texte, 'Error: quota épuisé'); }
  assert.deepEqual(fs.readdirSync(path.join(donnees, 'departs')), [], 'les sorties sont effacées');
});
