// node --test tests/   (journaux inventés, dans un dossier jetable)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { comparer, hunksDe, resultat } from '../changements.mjs';
import { essaisDe, lireTour, equipeClaude, changements, composer, essaisDuGroupe } from '../bilan.mjs';
import { commandeDe, relancer, relances, relancable, enCours } from '../relance.mjs';

const D = fs.mkdtempSync(path.join(os.tmpdir(), 'chg-')), P = 'C:\\Projets\\Demo'; test.after(() => fs.rmSync(D, { recursive: true, force: true, maxRetries: 5 }));
const ecrire = (nom, l) => { const f = path.join(D, nom); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, l.map((x, i) => JSON.stringify({ timestamp: new Date(1_700_000_000_000 + i * 1000).toISOString(), ...x }) + '\n').join('')); return f; };
const suite = (...l) => resultat(l.map((g, t) => ({ ...g, t }))), vu = r => r.parties.map(p => p.map(b => b.map(([s, x, a, n]) => `${s}${x}|${a}|${n}`)));
const h = (oldStart, newStart, ...lines) => ({ oldStart, newStart, lines });

test('la plus courte différence', () => {
  assert.deepEqual(comparer(['a', 'b', 'c'], ['a', 'x', 'c', 'd']).map(e => e.s + e.x), [' a', '-b', '+x', ' c', '+d']); assert.deepEqual(comparer([], ['a']).map(e => e.s + e.x), ['+a']); assert.deepEqual(comparer(['a'], ['a']).map(e => e.s), [' ']);
});
test('des retouches successives ne montrent que le résultat', () => {
  const un = { hunks: [h(10, 10, ' a', '-b', '+B', ' c')] };
  assert.deepEqual(vu(suite(un, { hunks: [h(11, 11, '-B', '+BB')] })), [[[' a|10|10', '-b|11|0', '+BB|0|11', ' c|12|12']]]);
  assert.deepEqual(suite(un, { hunks: [h(10, 10, ' a', '-B', '+b', ' c')] }).parties, [], 'défait : plus rien'); assert.equal(suite(un, { hunks: [h(11, 11, '-B')] }).moins, 1);
  assert.deepEqual(vu(suite({ hunks: [h(1, 1, '+z', ' a')] }, un)), [[['+z|0|1', ' a|1|2'], [' a|9|10', '-b|10|0', '+B|0|11', ' c|11|12']]], 'les numéros suivent les lignes ajoutées plus haut');
  assert.deepEqual(vu(suite({ hunks: [h(5, 5, '-x', '+y', '+z'), h(20, 21, '-m')] })), [[['-x|5|0', '+y|0|5', '+z|0|6'], ['-m|20|0']]]); assert.deepEqual(vu(suite({ hunks: [h(4, 5, '+n')] })), [[['+n|0|5']]], 'un ajout sans contexte se place après la ligne citée');
});
test("ce que le journal ne sait pas est dit, jamais deviné", () => {
  const a = { hunks: [h(3, 3, '-a', '+b')] }, autre = suite(a, { hunks: [h(3, 3, '-c', '+d')] }); assert.equal(autre.parties.length, 2, 'le fichier a changé autrement entre-temps'); assert.deepEqual(autre.notes, ['autre']);
  const cache = suite(a, { inconnu: true, compte: { added: 7, removed: 2 } }, a); assert.deepEqual([cache.parties.length, cache.notes, cache.cache], [2, ['inconnu'], { plus: 7, moins: 2 }]);
  assert.deepEqual(suite({ inconnu: true }).parties, []); assert.deepEqual(suite({ contenu: 'a\nb\n', reecrit: true }).notes, ['reecrit']); assert.deepEqual(suite({ efface: null }).notes, ['efface']);
  const long = suite({ contenu: 'x\n'.repeat(4000) }); assert.deepEqual([long.plus, long.reste, long.parties[0][0].length], [4000, 2500, 1500]);
});
test('sans numéro de ligne, le texte retrouve sa place', () => {
  assert.deepEqual(vu(suite({ contenu: 'un\ndeux\n' }, { morceaux: [['deu', 'DEU']] })), [[['+un|0|1', '+DEUx|0|2']]]); assert.deepEqual(vu(suite({ hunks: [h(8, 8, ' a', '+b')] }, { morceaux: [['b', 'c']] })), [[[' a|8|8', '+c|0|9']]]);
  assert.deepEqual(vu(suite({ morceaux: [['a\nb', 'a\nc']] }, { morceaux: [['c', 'd']] })), [[[' a|0|0', '-b|0|0', '+d|0|0']]]);
});
test('Claude, sous-agents compris', () => {
  const moi = texte => ({ type: 'user', cwd: P, message: { role: 'user', content: texte } }), outil = (id, name, input) => ({ type: 'assistant', message: { content: [{ type: 'tool_use', id, name, input }] } }), rendu = (id, x) => ({ type: 'user', cwd: P, message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content: 'ok' }] }, toolUseResult: x });
  const f = ecrire('c.jsonl', [moi('Vas-y'), outil('1', 'Edit', { file_path: P + '\\a.js', old_string: 'x', new_string: 'y' }), rendu('1', { structuredPatch: [{ oldStart: 4, oldLines: 1, newStart: 4, newLines: 1, lines: ['-x', '+y'] }] }),
    outil('2', 'Bash', { command: 'sed -i s/y/z/ a.js' }), rendu('2', { bashEditDiff: { changedFiles: [P + '\\a.js', P + '\\gros.js'], changedLines: [{ added: 1, removed: 1 }, { added: 703, removed: 700 }], files: [{ filePath: P + '\\a.js', hunks: [{ oldStart: 4, oldLines: 1, newStart: 4, newLines: 1, lines: ['-y', '+z'] }] }] } }), ...Array(6).fill({ type: 'system' })]);
  ecrire('c/subagents/agent-a1.jsonl', [...Array(6).fill(moi('Mission')), outil('9', 'Edit', { file_path: P + '\\a.js', old_string: 'z', new_string: 'fin' }), rendu('9')]);
  const r = lireTour(f, 'claude'), tours = [r, ...equipeClaude(f, r.debut)], c = changements(tours, [P]), [a, gros] = ['a.js', 'gros.js'].map(n => c.fichiers.find(x => x.nom === n));
  assert.deepEqual(vu(a), [[['-x|4|0', '+fin|0|4']]]); assert.deepEqual([gros.parties, gros.cache], [[], { plus: 703, moins: 700 }]); assert.deepEqual(c.fichiers.map(x => x.cle), composer(tours, [P]).fichiers.map(x => x.cle)); assert.ok(!JSON.stringify(c).includes('Projets'));
});
test('Codex : création, retouche, déplacement, suppression', () => {
  const x = payload => ({ type: 'event_msg', payload }), fait = changes => x({ type: 'item_completed', item: { type: 'FileChange', status: 'completed', changes } }), f = n => P + '\\' + n;
  assert.deepEqual(hunksDe('@@ -2 +2,2 @@\n a\n+b\n'), [{ oldStart: 2, newStart: 2, lines: [' a', '+b'] }]);
  const c = changements([lireTour(ecrire('x.jsonl', [x({ type: 'task_started' }), x({ type: 'item_completed', item: { type: 'UserMessage' } }), fait({ [f('a.py')]: { type: 'add', content: 'un\ndeux\n' }, [f('b.py')]: { type: 'delete', content: 'vieux\n' }, [f('c.py')]: { type: 'update', unified_diff: '@@ -7 +7 @@\n-p\n+q\n', move_path: f('d.py') } }), fait({ [f('a.py')]: { type: 'update', unified_diff: '@@ -2 +2 @@\n-deux\n+trois\n' } })]), 'codex')], [P]), v = n => c.fichiers.find(y => y.nom === n);
  assert.deepEqual(vu(v('a.py')), [[['+un|0|1', '+trois|0|2']]]); assert.deepEqual(vu(v('b.py')), [[['-vieux|1|0']]]); assert.deepEqual(vu(v('d.py')), [[['-p|7|0', '+q|0|7']]]); assert.deepEqual(v('c.py').notes, ['deplace']);
});
test('Antigravity : ses retouches passent par la même porte', () => {
  const T = '2026-12-27T10:00:0', l = [{ type: 'USER_INPUT', content: 'Vas-y' }, { type: 'PLANNER_RESPONSE', step_index: 1, tool_calls: [{ name: 'edit_file', args: { Path: P + '\\a.h', Edits: [{ Target: 'a\nb', Replacement: 'a\nc' }] } }] }, { type: 'GENERIC', step_index: 2, content: 'Applied 1 edits' }].map((e, i) => ({ created_at: T + i + 'Z', ...e }));
  const f = path.join(D, 'g.jsonl'); fs.writeFileSync(f, l.map(e => JSON.stringify(e) + '\n').join('')); assert.deepEqual(vu(changements([lireTour(f, 'antigravity', false, P)], [P]).fichiers[0]), [[[' a|0|0', '-b|0|0', '+c|0|0']]]);
});

// ---------- Relancer ----------
const ligne = c => essaisDe(c).map(e => commandeDe(e)?.ligne ?? null);
test('seules les commandes sûres se relancent, sans ce qui les entoure', () => {
  assert.deepEqual(ligne('cd app && rm -rf out && timeout 60 npx vitest run a.test.ts 2>&1 | tail -5; git push'), ['npx vitest run a.test.ts']); assert.deepEqual(ligne("./node_modules/.bin/jest 'mon test' tests/a"), ['.\\node_modules\\.bin\\jest "mon test" tests/a']); assert.deepEqual(ligne('node --test tests/*.mjs'), ['node --test tests/*.mjs']);
  assert.deepEqual(commandeDe(essaisDe('TZ=UTC npx jest')[0]), { ligne: 'npx jest', env: { TZ: 'UTC' } });
  for (const c of ['npm run build', 'npx vitest run $CIBLE', 'npx jest $(git ls-files)', 'for f in a b; do npx jest $f; done', './Outils/Essai.ps1', 'npm run test:watch', 'npx vitest --ui', 'npx jest -u', 'npx eslint . --fix', 'npm run lint:fix', 'UnrealEditor-Cmd.exe X -ExecCmds="Automation RunTests A"', 'npx jest %PATH%', 'pytest tests/*.py']) assert.deepEqual(ligne(c).filter(Boolean), [], c);
});
const attendre = async () => { for (let i = 0; i < 300 && enCours(); i++) await new Promise(r => setTimeout(r, 100)); assert.equal(enCours(), null); };
test('un essai relancé remplace le résultat du journal, un seul à la fois', { timeout: 60_000 }, async () => {
  const d = path.join(D, 'projet avec espaces'); fs.mkdirSync(d); const essai = path.join(d, 'a.test.mjs'), ecrireEssai = n => fs.writeFileSync(essai, `import test from 'node:test'; import assert from 'node:assert'; test('t', () => assert.equal(1, ${n})); console.log('BUREAU=' + process.env.BUREAU_SECRET);`);
  const debut = Date.now() - 60_000, tour = () => ({ fichiers: new Map(), essais: [...essaisDe('node --test a.test.mjs | tail -1').map(e => ({ ...e, dossier: d, t: debut, etat: 'inconnu' })), ...relances('claude:x')], flou: 0, texte: '', recap: '', debut, t: debut });
  const voir = () => composer([tour()], [], relancable).essais[0], [avant] = [voir()]; assert.deepEqual([avant.etat, avant.relancable, avant.n], ['inconnu', true, 1]); assert.ok(!JSON.stringify(avant).includes('espaces'), 'ni dossier, ni commande pour la page');
  process.env.BUREAU_SECRET = 'non'; ecrireEssai(1); const l = essaisDuGroupe([tour()], avant.cle); assert.equal(essaisDuGroupe([tour()], 'inventee').length, 0); assert.equal(relancer('claude:x', 'inventee', []), false);
  assert.equal(relancer('claude:x', avant.cle, l), true); assert.equal(relancer('claude:y', avant.cle, l), false, 'un autre tourne'); await attendre();
  const reussi = voir(); assert.deepEqual([reussi.etat, reussi.relancable, reussi.n], ['reussi', undefined, 1]); assert.ok(reussi.relance > debut); assert.match(reussi.sortie, /pass 1/); assert.match(reussi.sortie, /BUREAU=undefined/);
  ecrireEssai(2); assert.equal(relancer('claude:x', avant.cle, l), true); await attendre(); assert.deepEqual([voir().etat, voir().relancable], ['echoue', true]);
  fs.rmSync(d, { recursive: true, force: true, maxRetries: 5 }); assert.equal(relancable(l), false, 'dossier disparu');
});
