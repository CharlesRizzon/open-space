// Dans quel projet travaille une conversation ouverte sans choisir de dossier.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chemins, dominant, detective } from '../lieu.mjs';

const D = fs.mkdtempSync(path.join(os.tmpdir(), 'open-space-lieu-')); let n = 0;
test.after(() => fs.rmSync(D, { recursive: true, force: true }));
const projetDe = c => c.match(/^D:\\Jeux\\(\w+)/)?.[1] || '';
const claude = (...cmds) => cmds.map(command => JSON.stringify({ type: 'assistant', message: { content: [{ type: 'tool_use', name: 'Bash', input: { command } }] } }) + '\n').join('');
const codex = (...l) => l.map(input => JSON.stringify({ type: 'response_item', payload: { type: 'custom_tool_call', name: 'exec', input } }) + '\n').join('');
const journal = texte => { const f = path.join(D, `${++n}.jsonl`); fs.writeFileSync(f, texte); return f; }, fois = (k, x) => Array(k).fill(x), lire = (f, c) => detective(projetDe).lieu(f, c);

test('les chemins sont reconnus sous toutes leurs écritures', () => {
  assert.deepEqual(chemins('cd "D:\\Jeux\\Golem" && ls /d/Jeux/Golem; cat D:/Jeux/Golem/a.txt'), ['D:\\Jeux\\Golem', 'D:\\Jeux\\Golem', 'D:\\Jeux\\Golem\\a.txt']);
  assert.deepEqual(chemins('await eval(`ls D:\\\\\\\\Jeux\\\\\\\\Golem`)'), ['D:\\Jeux\\Golem']); assert.deepEqual(chemins('https://a.fr/d/Jeux/x src/d/Jeux'), []);
});
test('on ne rattache que si un projet domine nettement, et on ne change pas pour un rien', () => {
  assert.equal(dominant(new Map([['A', 4]]), 20), ''); assert.equal(dominant(new Map([['A', 5]]), 20), 'A'); assert.equal(dominant(new Map([['A', 7], ['B', 6]]), 20), '');
  assert.equal(dominant(new Map([['A', 7], ['B', 6]]), 20, 'A'), 'A'); assert.equal(dominant(new Map([['A', 5], ['B', 12]]), 20, 'A'), 'B');
  assert.equal(dominant(new Map([['A', 18]]), 950), '', 'seulement consulté'); assert.equal(dominant(new Map([['A', 18]]), 180), 'A');
});
test('un projet disparu empêche de trancher, sans être choisi', () => {
  assert.equal(dominant(new Map([['?', 9]]), 20), ''); assert.equal(dominant(new Map([['A', 6], ['?', 6]]), 20), ''); assert.equal(dominant(new Map([['A', 6], ['?', 2]]), 20), 'A');
});
test('Claude et Codex : les gestes comptent, pas les messages', () => {
  assert.equal(lire(journal(claude(...fois(5, 'ls D:/Jeux/Golem')))), 'Golem'); assert.equal(lire(journal(codex(...fois(5, 'ls D:\\Jeux\\Golem'))), true), 'Golem');
  assert.equal(lire(journal(fois(9, JSON.stringify({ type: 'user', message: { content: 'regarde D:\\Jeux\\Golem, "tool_use"' } }) + '\n').join(''))), '');
  assert.equal(lire(journal(claude(fois(9, 'D:/Jeux/Golem/a').join(' ; ')))), '', 'un seul geste, même répété');
});
test('un journal qui grandit, une ligne coupée, une ligne énorme', () => {
  const e = detective(projetDe), l = claude('ls D:/Jeux/Golem'), f = journal(l.repeat(4) + l.slice(0, 30)); assert.equal(e.lieu(f), '');
  fs.appendFileSync(f, l.slice(30)); assert.equal(e.lieu(f), 'Golem');
  const gros = JSON.stringify({ type: 'user', image: 'x'.repeat(9 * 1024 * 1024) }) + '\n'; assert.equal(lire(journal(l.repeat(3) + gros + l.repeat(2))), 'Golem');
  const geant = JSON.stringify({ type: 'user', image: 'x'.repeat(34 * 1024 * 1024) }) + '\n', g = journal(l.repeat(3) + geant + l.repeat(2)), d = detective(projetDe); for (let i = 0; i < 4; i++) { d.nouveauReleve(); d.lieu(g); } assert.equal(d.lieu(g), 'Golem');
});
