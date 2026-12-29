// Vrai moteur et vraie page, avec des brouillons et des conversations fictifs.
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
const lire = async () => {
  const r = await fetch(`http://localhost:${port}/api/agents`), t = await r.text();
  assert.ok(!t.includes(SECRET), 'le brouillon ne sort jamais du moteur');
  const d = JSON.parse(t); assert.deepEqual(d.erreurs, []); return d;
};
// Attendre un relevé postérieur à la modification, sinon le cache peut masquer une arrivée.
const apres = async () => {
  const t = Date.now();
  return attendre(async () => { const d = await lire(); return d.heure > t && d; }, 'nouveau relevé');
};

test.before(async () => {
  for (const n of ['codex', 'donnees', 'claude/sessions', 'claude/projects/p']) fs.mkdirSync(d(n), { recursive: true });
  etat = new DatabaseSync(d('codex', '.codex-global-state.sqlite'), { timeout: 5000 }); etat.exec('CREATE TABLE settings (scope TEXT NOT NULL, key TEXT NOT NULL, value TEXT NOT NULL, PRIMARY KEY (scope, key)) WITHOUT ROWID');
  poser('global', 'local-projects', { p1: { id: 'p1', name: 'Acme', rootPaths: [projet] } }); poser('electron-owner-atoms:x', 'new-task-project-by-computer', { [compte]: 'p1' }); ecrire({ vieux: 'jamais envoyé' });
  fils = new DatabaseSync(d('codex', 'state_1.sqlite'), { timeout: 5000 }); fils.exec('CREATE TABLE threads (id TEXT, rollout_path TEXT, source TEXT, thread_source TEXT, archived INT, updated_at INT, name TEXT, title TEXT, cwd TEXT, model TEXT, originator TEXT, agent_nickname TEXT, agent_path TEXT)');
  fs.writeFileSync(d('donnees', 'taches.json'), JSON.stringify({ debut: Date.now() - 36e5, accueilVu: true, son: 'aucun', notif: false }));
  const codex = d('codex.exe'); fs.copyFileSync(process.execPath, codex); procs.push(spawn(codex, ['-e', 'setInterval(()=>{},1e9)'], { stdio: 'ignore', windowsHide: true })); // sans programme de Codex ouvert, le moteur ne regarde pas
  moteur = spawn(...MOTEUR, { cwd: path.join(import.meta.dirname, '..'), windowsHide: true, env: { ...process.env, BUREAU_APP: '1', BUREAU_NODE: process.execPath, BUREAU_DONNEES: d('donnees'), CLAUDE_CONFIG_DIR: d('claude'), CODEX_HOME: d('codex'), BUREAU_ANTIGRAVITY: d('antigravity'), APPDATA: d('roaming'), LOCALAPPDATA: d('local') }, stdio: ['pipe', 'pipe', 'inherit'] }); procs.push(moteur);
  let r = ''; moteur.stdout.setEncoding('utf8').on('data', x => { port ||= (r += x).match(/^PORT (\d+)/m)?.[1]; }); await attendre(() => port, 'le moteur ne démarre pas');
  p = await ouvrirEdge(d('edge'));
  await p.aller(`http://localhost:${port}/`);
});
test.after(async () => { await p?.fermer(); etat?.close(); fils?.close(); for (const x of procs) x.kill(); await dormir(500); fs.rmSync(D, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 }); });

test("Codex : écrire puis effacer un brouillon ne fait venir personne", { timeout: 30_000 }, async () => {
  assert.deepEqual((await lire()).agents, [], "un vieux brouillon ne fait venir personne");
  for (const texte of [SECRET, 'Bon', '']) {
    ecrire({ vieux: 'jamais envoyé', n2: texte });
    const d = await apres();
    assert.deepEqual(d.agents, []); assert.deepEqual(d.taches, []);
    await p.evaluer('relever()');
    assert.deepEqual(await p.evaluer("[persos.size, document.querySelectorAll('#listes [data-id]').length]"), [0, 0]);
  }
  p.sain('Brouillon');
});

test("Codex : seul le démarrage du travail fait apparaître un agent", { timeout: 30_000 }, async () => {
  ecrire({ n1: SECRET });
  assert.deepEqual((await apres()).agents, []);
  ecrire({}); poser('electron-owner-atoms:x', 'client-thread-bindings-v1', { 'client-new-thread:n1': 'fil1' });
  assert.deepEqual((await apres()).agents, []);
  const h = new Date().toISOString(); fs.writeFileSync(d('codex', 'fil1.jsonl'), [{ type: 'task_started' }, { type: 'message', role: 'assistant', content: [{ text: 'Je regarde.' }] }].map(payload => JSON.stringify({ timestamp: h, payload }) + '\n').join(''));
  fils.prepare('INSERT INTO threads (id, rollout_path, source, archived, updated_at, name, cwd) VALUES (?,?,?,0,?,?,?)').run('fil1', d('codex', 'fil1.jsonl'), 'vscode', Math.floor(Date.now() / 1000), 'Menu', projet);
  const { agents } = await apres();
  assert.deepEqual(agents.map(a => [a.id, a.equipe, a.projet, a.etat, a.avant, a.arrive]), [['codex:fil1', 'codex', 'Acme', 'travail', undefined, undefined]]);
  await p.voir("persos.get('codex:fil1')?.auBureau", 'il rejoint son bureau', 20_000);
  assert.equal(await p.evaluer("persos.size"), 1);
  assert.match(await p.evaluer("document.querySelector('#listes').textContent"), /Menu/);
  await p.evaluer("choisir('codex:fil1'); window.place = persos.get('codex:fil1').but");
  const tete = () => p.evaluer("(() => { const l = look(persos.get('codex:fil1').d); return [l.coiffe, l.yeux]; })()");
  const avant = await tete();
  ecrire({ n1: SECRET, n3: 'Autre brouillon' });
  assert.deepEqual((await apres()).agents.map(a => a.id), ['codex:fil1']);
  await p.evaluer('relever()');
  assert.deepEqual(await tete(), avant);
  assert.deepEqual(await p.evaluer("[persos.size, persos.get('codex:fil1').but === window.place, choisi]"), [1, true, 'codex:fil1']);
  p.sain('Codex');
});

test("Claude : la session vide reste invisible, une ancienne conversation reste en pause", { timeout: 30_000 }, async () => {
  const session = (id, plus) => { const x = spawn(process.execPath, ['-e', 'setInterval(()=>{},1e9)'], { stdio: 'ignore', windowsHide: true }); procs.push(x); const f = d('claude', 'sessions', x.pid + '.json'), s = { pid: x.pid, sessionId: id, cwd: projet, startedAt: Date.now(), entrypoint: 'claude-desktop', hostSessionId: 'local_' + id, ...plus }; fs.writeFileSync(f, JSON.stringify(s)); return x2 => fs.writeFileSync(f, JSON.stringify({ ...s, ...x2 })); };
  const moi = { type: 'user', timestamp: new Date(Date.now() - 6e4).toISOString(), message: { role: 'user', content: 'Vas-y' } }, lui = { type: 'assistant', timestamp: new Date(Date.now() - 5e4).toISOString(), message: { model: 'claude-x', stop_reason: 'end_turn', content: [{ type: 'text', text: 'Fini.' }] } };
  fs.writeFileSync(d('claude', 'projects', 'p', 'ancienne.jsonl'), [moi, lui].map(x => JSON.stringify(x) + '\n').join('')); session('ancienne', { status: 'idle', name: 'Ancienne' }); const changer = session('neuve', {});
  const claude = async () => (await apres()).agents.filter(a => a.equipe === 'claude').map(a => [a.id, a.etat, a.action]);
  assert.deepEqual(await claude(), [['claude:ancienne', 'pause', 'En pause']]);
  changer({ status: 'idle' });
  fs.writeFileSync(d('claude', 'projects', 'p', 'neuve.jsonl'), JSON.stringify({ type: 'system', timestamp: new Date().toISOString() }) + '\n');
  assert.deepEqual(await claude(), [['claude:ancienne', 'pause', 'En pause']]);
  await p.evaluer('relever()');
  assert.equal(await p.evaluer("persos.has('claude:neuve') || !!document.querySelector('#listes [data-id=\"claude:neuve\"]')"), false);
  changer({ status: 'busy', promptedAt: Date.now() });
  assert.ok((await claude()).some(([id, etat]) => id === 'claude:neuve' && etat === 'travail'));
  await p.voir("persos.get('claude:neuve')?.auBureau", 'Claude rejoint son bureau', 20_000);
  p.sain('Claude');
});
