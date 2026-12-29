// Tu écris ton premier message : l'agent arrive, s'installe, attend, puis le même se met au travail. Avec le vrai moteur, une fausse base de Codex et la vraie page.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { DatabaseSync } from 'node:sqlite';
import { setTimeout as dormir } from 'node:timers/promises';
import { MOTEUR } from './lancer.mjs';
import { attendre, ouvrirEdge } from './navigateur.mjs';

const D = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'open-space-arrivees-'))), d = (...l) => path.join(D, ...l), procs = [];
const SECRET = 'texte privé du brouillon', projet = 'C:\\dev\\Acme', compte = '["compte","moi","local"]';
let moteur, port, p, etat, fils;
const brouillon = texte => ({ prompt: { document: { type: 'doc', content: [{ type: 'paragraph', content: texte ? [{ type: 'text', text: texte }] : [] }] }, plainTextMode: false }, pullRequestChecks: [] });
const poser = (scope, cle, v) => etat.prepare('INSERT INTO settings VALUES (?, ?, ?) ON CONFLICT(scope, key) DO UPDATE SET value = excluded.value').run(scope, cle, JSON.stringify(v));
const ecrire = l => poser('atom', 'composer-prompt-drafts-v2', Object.fromEntries(Object.entries(l).map(([n, t]) => ['client-new-thread:' + n, brouillon(t)])));
const lire = async () => { const r = await fetch(`http://localhost:${port}/api/agents`), t = await r.text(); assert.ok(!t.includes(SECRET), 'le brouillon ne sort jamais du moteur'); return JSON.parse(t).agents; };
const jusque = (f, quoi) => attendre(async () => { const l = await lire(); return f(l) || (await dormir(300), false); }, quoi, 20_000);

test.before(async () => {
  for (const n of ['codex', 'donnees', 'claude/sessions', 'claude/projects/p']) fs.mkdirSync(d(n), { recursive: true });
  etat = new DatabaseSync(d('codex', '.codex-global-state.sqlite')); etat.exec('CREATE TABLE settings (scope TEXT NOT NULL, key TEXT NOT NULL, value TEXT NOT NULL, PRIMARY KEY (scope, key)) WITHOUT ROWID');
  poser('global', 'local-projects', { p1: { id: 'p1', name: 'Acme', rootPaths: [projet] } }); poser('electron-owner-atoms:x', 'new-task-project-by-computer', { [compte]: 'p1' }); ecrire({ vieux: 'jamais envoyé' });
  fils = new DatabaseSync(d('codex', 'state_1.sqlite')); fils.exec('CREATE TABLE threads (id TEXT, rollout_path TEXT, source TEXT, thread_source TEXT, archived INT, updated_at INT, name TEXT, title TEXT, cwd TEXT, model TEXT, originator TEXT, agent_nickname TEXT, agent_path TEXT)');
  fs.writeFileSync(d('donnees', 'taches.json'), JSON.stringify({ debut: Date.now() - 36e5, accueilVu: true }));
  const codex = d('codex.exe'); fs.copyFileSync(process.execPath, codex); procs.push(spawn(codex, ['-e', 'setInterval(()=>{},1e9)'], { stdio: 'ignore', windowsHide: true })); // sans programme de Codex ouvert, le moteur ne regarde pas
  moteur = spawn(...MOTEUR, { cwd: path.join(import.meta.dirname, '..'), windowsHide: true, env: { ...process.env, BUREAU_APP: '1', BUREAU_NODE: process.execPath, BUREAU_DONNEES: d('donnees'), CLAUDE_CONFIG_DIR: d('claude'), CODEX_HOME: d('codex'), BUREAU_ANTIGRAVITY: d('antigravity'), APPDATA: d('roaming'), LOCALAPPDATA: d('local') }, stdio: ['pipe', 'pipe', 'inherit'] }); procs.push(moteur);
  let r = ''; moteur.stdout.setEncoding('utf8').on('data', x => { port ||= (r += x).match(/^PORT (\d+)/m)?.[1]; }); await attendre(() => port, 'le moteur ne démarre pas');
  p = await ouvrirEdge(d('edge'));
});
test.after(async () => { await p?.fermer(); etat?.close(); fils?.close(); for (const x of procs) x.kill(); await dormir(500); fs.rmSync(D, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 }); });

test('Codex : il arrive pendant que tu écris, puis le même se met au travail', { timeout: 90_000 }, async () => {
  await p.aller(`http://localhost:${port}/`); assert.deepEqual(await lire(), [], "un vieux brouillon ne fait venir personne");
  ecrire({ vieux: 'jamais envoyé', n1: SECRET });
  const a = (await jusque(l => l.length && l, "il n'arrive pas"))[0];
  assert.deepEqual([a.id, a.equipe, a.projet, a.etat, a.arrive, a.action], ['codex:nouveau-n1', 'codex', 'Acme', 'pause', true, "S'installe"]);
  await p.voir("persos.get('codex:nouveau-n1')?.auBureau", "il s'assoit à son bureau", 20_000);
  await p.voir("document.querySelector('#listes .attentes')?.textContent.includes('Nouvelle conversation')", 'la liste le dit');
  await jusque(l => l[0]?.action === "T'attend tranquillement", 'il attend');
  assert.equal((await lire()).length, 1); await p.evaluer("window.avantTete = JSON.stringify([look(persos.get('codex:nouveau-n1').d).coiffe, look(persos.get('codex:nouveau-n1').d).yeux]); window.avantPlace = persos.get('codex:nouveau-n1').but; choisir('codex:nouveau-n1')");
  // Envoyé : le brouillon part, puis la conversation se montre.
  ecrire({ vieux: 'jamais envoyé' }); poser('electron-owner-atoms:x', 'client-thread-bindings-v1', { 'client-new-thread:n1': 'fil1' }); await dormir(2500);
  assert.deepEqual((await lire()).map(a => a.id), ['codex:nouveau-n1'], "il ne disparaît pas entre l'envoi et le premier signe de la conversation");
  const h = new Date().toISOString(); fs.writeFileSync(d('codex', 'fil1.jsonl'), [{ type: 'task_started' }, { type: 'message', role: 'assistant', content: [{ text: 'Je regarde.' }] }].map(payload => JSON.stringify({ timestamp: h, payload }) + '\n').join(''));
  fils.prepare('INSERT INTO threads (id, rollout_path, source, archived, updated_at, name, cwd) VALUES (?,?,?,0,?,?,?)').run('fil1', d('codex', 'fil1.jsonl'), 'vscode', Math.floor(Date.now() / 1000), 'Menu', projet);
  const b = await jusque(l => l.some(a => a.id === 'codex:fil1') && l, 'la conversation ne se montre pas');
  assert.deepEqual(b.map(a => [a.id, a.avant, a.etat, a.arrive]), [['codex:fil1', 'codex:nouveau-n1', 'travail', undefined]]);
  await p.voir("persos.has('codex:fil1')", 'le personnage continue');
  assert.deepEqual(await p.evaluer("(() => { const x = persos.get('codex:fil1'); return [persos.size, x.auBureau, x.but === avantPlace, JSON.stringify([look(x.d).coiffe, look(x.d).yeux]) === avantTete, choisi]; })()"), [1, true, true, true, 'codex:fil1'], 'même place, même tête, toujours choisi');
  p.sain('Codex');
});

test('Codex : un brouillon effacé le laisse repartir', { timeout: 30_000 }, async () => {
  ecrire({ n2: 'Bon' }); await jusque(l => l.some(a => a.id === 'codex:nouveau-n2'), "il n'arrive pas");
  ecrire({ n2: '' }); await jusque(l => !l.some(a => a.arrive), 'il reste');
});

test("Claude : ouverte pendant que tu écris, sa session attend elle aussi, sans rien changer à une conversation déjà commencée", { timeout: 30_000 }, async () => {
  const session = (id, plus) => { const x = spawn(process.execPath, ['-e', 'setInterval(()=>{},1e9)'], { stdio: 'ignore', windowsHide: true }); procs.push(x); const f = d('claude', 'sessions', x.pid + '.json'), s = { pid: x.pid, sessionId: id, cwd: projet, startedAt: Date.now(), entrypoint: 'claude-desktop', hostSessionId: 'local_' + id, ...plus }; fs.writeFileSync(f, JSON.stringify(s)); return x2 => fs.writeFileSync(f, JSON.stringify({ ...s, ...x2 })); };
  const moi = { type: 'user', timestamp: new Date(Date.now() - 6e4).toISOString(), message: { role: 'user', content: 'Vas-y' } }, lui = { type: 'assistant', timestamp: new Date(Date.now() - 5e4).toISOString(), message: { model: 'claude-x', stop_reason: 'end_turn', content: [{ type: 'text', text: 'Fini.' }] } };
  fs.writeFileSync(d('claude', 'projects', 'p', 'ancienne.jsonl'), [moi, lui].map(x => JSON.stringify(x) + '\n').join('')); session('ancienne', { status: 'idle', name: 'Ancienne' }); const changer = session('neuve', {});
  const l = await jusque(l => l.filter(a => a.equipe === 'claude').length === 2 && l, 'les deux sessions'), de = id => l.find(a => a.id === 'claude:' + id);
  assert.deepEqual([de('neuve').arrive, de('neuve').nom, de('neuve').action], [true, 'Nouvelle conversation', "S'installe"]); assert.deepEqual([de('ancienne').arrive, de('ancienne').action], [undefined, 'En pause']);
  changer({ status: 'busy', promptedAt: Date.now() }); await jusque(l => l.some(a => a.id === 'claude:neuve' && a.etat === 'travail' && !a.arrive), 'il se met au travail');
});
