// La fenêtre d'un agent retrouve son journal, avec le vrai moteur dans un dossier jetable. Ni Claude ni Codex ne sont lancés.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { DatabaseSync } from 'node:sqlite';
import { zstdCompressSync } from 'node:zlib';
import { setTimeout as dormir } from 'node:timers/promises';
import { MOTEUR } from './lancer.mjs';

const D = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'open-space-fil-'))), claude = path.join(D, 'claude'), codex = path.join(D, 'codex'), projets = path.join(claude, 'projects'), projet = path.join(D, 'Acme');
for (const d of [path.join(claude, 'sessions'), path.join(projets, 'avant'), path.join(projets, 'apres'), codex, projet]) fs.mkdirSync(d, { recursive: true });
const t = new Date(Date.now() - 60_000).toISOString(), lignes = l => l.map(x => JSON.stringify(x)).join('\n') + '\n', moi = texte => ({ type: 'user', timestamp: t, cwd: projet, message: { role: 'user', content: texte } });
fs.writeFileSync(path.join(projets, 'avant', 'c1.jsonl'), lignes([moi('Corrige le menu')]));
fs.writeFileSync(path.join(claude, 'sessions', 'c1.json'), JSON.stringify({ pid: process.pid, sessionId: 'c1', cwd: projet, name: 'c1', status: 'busy', startedAt: Date.now() - 60_000 }));
const roulement = path.join(codex, 'x1.jsonl'), vieux = path.join(codex, 'x2.jsonl'), long = path.join(codex, 'x3.jsonl');
const mot = (role, text) => ({ timestamp: t, type: 'response_item', payload: { type: 'message', role, content: [{ type: 'input_text', text }] } }), bruit = lignes([{ timestamp: t, type: 'response_item', payload: { type: 'bruit', texte: 'x'.repeat(1e6) } }]);
fs.writeFileSync(vieux + '.zst', zstdCompressSync(lignes([mot('user', 'Classe les images'), mot('assistant', 'Classé.')])));
fs.writeFileSync(long + '.zst', zstdCompressSync(lignes([mot('user', 'Refais le moteur')]) + bruit.repeat(40) + lignes([mot('user', 'Et la doc'), mot('assistant', 'Écrite.')])));
const illustre = path.join(codex, 'x4.jsonl'), regarde = nom => { const f = path.join(projet, nom); fs.writeFileSync(f, 'image'); return lignes([{ timestamp: t, type: 'event_msg', payload: { type: 'item_completed', item: { type: 'ImageView', path: f } } }]); };
fs.writeFileSync(illustre + '.zst', zstdCompressSync(lignes([mot('user', 'Dessine')]) + regarde('debut.png') + bruit.repeat(20) + regarde('milieu.png') + bruit.repeat(20)));
fs.writeFileSync(roulement, lignes([{ timestamp: t, type: 'response_item', payload: { type: 'message', role: 'user', content: [{ type: 'input_text', text: 'Range le code' }] } }]));
{ const b = new DatabaseSync(path.join(codex, 'state_1.sqlite')); b.exec('CREATE TABLE threads (id TEXT, rollout_path TEXT, cwd TEXT, source TEXT, thread_source TEXT, updated_at INTEGER, archived INTEGER)');
  for (const [id, f] of [['x1', roulement], ['x2', vieux], ['x3', long], ['x4', illustre]]) b.prepare("INSERT INTO threads VALUES (?, ?, ?, 'vscode', 'user', ?, 0)").run(id, f, projet, Math.floor(Date.now() / 1000)); b.close(); }

let port = 0, r = '';
const moteur = spawn(...MOTEUR, { env: { ...process.env, BUREAU_APP: '1', BUREAU_FAUX_AGENT: path.join(D, 'rien.mjs'), BUREAU_DONNEES: path.join(D, 'donnees'), CLAUDE_CONFIG_DIR: claude, CODEX_HOME: codex, BUREAU_ANTIGRAVITY: path.join(D, 'gemini'), APPDATA: path.join(D, 'roaming'), LOCALAPPDATA: path.join(D, 'local') }, stdio: ['pipe', 'pipe', 'inherit'] });
moteur.stdout.setEncoding('utf8').on('data', d => { r += d; port ||= +(/^PORT (\d+)\r?\n/m.exec(r)?.[1] ?? 0); });
const lire = async u => { while (!port) await dormir(20); return (await fetch(`http://localhost:${port}/api/${u}`)).json(); };
test.after(async () => { moteur.kill(); await dormir(500); fs.rmSync(D, { recursive: true, force: true, maxRetries: 5 }); });

// Avant tout relevé, la base de Codex n'a pas encore servi : comme quand son app est fermée.
test('une conversation de Codex se lit même si son app est fermée', { timeout: 30_000 }, async () => {
  assert.equal((await lire('fil?id=codex:x1'))?.tache, 'Range le code');
});

test('une vieille conversation de Codex, compressée, se lit aussi', { timeout: 30_000 }, async () => {
  const dits = async id => { const r = await lire('fil?id=codex:' + id); return [r?.tache, r?.entrees.map(e => e.texte)]; };
  assert.deepEqual(await dits('x2'), ['Classe les images', ['Classe les images', 'Classé.']]);
  assert.deepEqual(await dits('x3'), ['Refais le moteur', ['Et la doc', 'Écrite.']], 'trop longue pour être gardée entière');
  assert.ok(await lire('bilan?id=codex:x3'), 'sa fiche aussi'); assert.deepEqual(fs.readdirSync(codex).filter(f => /x[23]/.test(f)), ['x2.jsonl.zst', 'x3.jsonl.zst'], 'rien n\'est écrit chez Codex');
});

test('les images citées par une conversation compressée s\'affichent', { timeout: 30_000 }, async () => {
  const noms = async () => (await lire('medias?id=codex:x4')).medias.map(m => m.nom).sort();
  assert.deepEqual(await noms(), ['debut.png', 'milieu.png'], 'même au milieu, hors des deux bouts gardés');
  assert.deepEqual(await noms(), ['debut.png', 'milieu.png'], 'pareil la seconde fois');
});

test('la recherche garde une conversation de Codex après sa compression', { timeout: 60_000 }, async () => {
  const chercher = async (q, pret) => { for (const fin = Date.now() + 50_000; Date.now() < fin; await dormir(200)) { const r = await lire('recherche?q=' + encodeURIComponent(q)); if (pret(r)) return r.resultats.map(x => x.id); } assert.fail('rien pour ' + q); }, fini = r => r.etat.pret && !r.etat.enCours;
  assert.deepEqual(await chercher('Classe images', fini), ['codex:x2']); assert.deepEqual(await chercher('Refais moteur', fini), ['codex:x3']); assert.deepEqual(await chercher('Écrite doc', fini), ['codex:x3'], 'lue jusqu\'au bout');
});

test('une conversation de Claude se lit encore quand son journal change de dossier', { timeout: 30_000 }, async () => {
  assert.ok((await lire('agents')).agents.some(a => a.id === 'claude:c1')); assert.equal((await lire('fil?id=claude:c1'))?.tache, 'Corrige le menu');
  fs.renameSync(path.join(projets, 'avant', 'c1.jsonl'), path.join(projets, 'apres', 'c1.jsonl')); // ce que fait Claude Code quand il passe dans un worktree
  assert.equal((await lire('fil?id=claude:c1'))?.tache, 'Corrige le menu');
});
