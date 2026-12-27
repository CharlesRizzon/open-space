// node --test tests/   (journaux inventés, dans un dossier jetable)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { essaisDe, juger, aEssayer, lireTour, equipeClaude, composer } from '../bilan.mjs';

const etats = (commande, code, sortie = '') => juger(essaisDe(commande), code, sortie), D = fs.mkdtempSync(path.join(os.tmpdir(), 'bilan-')), P = 'C:\\Projets\\Demo';
test.after(() => fs.rmSync(D, { recursive: true, force: true }));
const ecrire = (nom, l) => { const f = path.join(D, nom); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, l.map((x, i) => JSON.stringify({ timestamp: new Date(1_700_000_000_000 + i * 1000).toISOString(), ...x }) + '\n').join('')); return f; };

test('« réussi » demande une preuve', () => {
  assert.deepEqual(etats('npx vitest run', 0), ['reussi']); assert.deepEqual(etats('cd app && npm run build', 0), ['reussi']);
  assert.deepEqual(etats('npx vitest run | tail -5', 0, 'Duration 2s'), ['inconnu']); // le tuyau masque le code de sortie
  assert.deepEqual(etats('npx vitest run | tail -5', 0, ' Test Files  2 passed (2)\n      Tests  9 passed (9)'), ['reussi']);
  assert.deepEqual(etats('npm run build; git status', 0), ['inconnu']); // le code est celui de la dernière commande
  assert.deepEqual(etats('npm test || true', 0), ['inconnu']); assert.deepEqual(etats('for f in a b; do npx jest $f; done', 0), ['inconnu']);
  assert.deepEqual(etats('npx jest | grep "^Tests:"', 0, 'Tests: 9 passed, 9 total'), ['inconnu']); // une suite en échec serait passée inaperçue
  assert.deepEqual(etats('./Outils/Essai.ps1', 0), ['inconnu']); // un script maison peut finir à 0 sans avoir réussi
  assert.deepEqual(etats('npx vitest run', null), ['inconnu']);
});
test('un échec se voit, même derrière un tuyau', () => {
  assert.deepEqual(etats('npx jest', 1), ['echoue']); assert.deepEqual(etats('node --test tests/ | tail -9', 0, 'ℹ pass 3\nℹ fail 1'), ['echoue']);
  assert.deepEqual(etats('uv run pytest -q | tail -3', 0, '1 failed, 12 passed in 3.20s'), ['echoue']); assert.deepEqual(etats('npx tsc --noEmit | head', 0, 'a.ts(1,2): error TS2304: x'), ['echoue']);
});
test('un témoin affiché vaut un code de sortie', () => {
  assert.deepEqual(etats('npm run build > /dev/null 2>&1 && echo BUILD_OK; git status', 0, 'BUILD_OK\n'), ['reussi']); assert.deepEqual(etats('npx tsc --noEmit; echo "tsc=$?"; ls', 0, 'tsc=0\na'), ['reussi']);
  assert.deepEqual(etats('npx tsc --noEmit; echo "tsc=$?"; ls', 0, 'tsc=2\na'), ['echoue']); assert.deepEqual(etats('npx tsc | tail; echo "tsc=$?"', 0, 'tsc=0'), ['inconnu']);
});
test("parler d'un test n'est pas le lancer", () => {
  for (const c of ["cat > a.md <<'E'\nnpx jest\nE", 'git commit -m "npm test passe"', 'grep -rn "npm run build" .', 'cat tests/a.test.mjs', 'npx vitest --version']) assert.equal(essaisDe(c).length, 0, c);
});
test("plusieurs lancements dans une commande gardent chacun leur résultat", () => assert.deepEqual(etats('npx jest a | tail -5; npx jest b | tail -5', 0, 'Test Suites: 1 failed, 1 total\nTests: 1 failed, 1 total\nTest Suites: 1 passed, 1 total\nTests: 2 passed, 2 total'), ['echoue', 'reussi']));
test("ce qui reste à essayer vient des phrases de l'agent", () => {
  assert.deepEqual(aEssayer("C'est corrigé.\n\nIl reste à tester la manette. Le son n'a pas été vérifié."), ['Il reste à tester la manette.', "Le son n'a pas été vérifié."]);
  assert.deepEqual(aEssayer("J'ai compilé une copie pour vérifier. Tout passe. Rien ne reste à tester."), []); assert.deepEqual(aEssayer("C'est prêt.", 'Relance l’app pour voir le menu.'), ['Relance l’app pour voir le menu.']);
});

const moi = texte => ({ type: 'user', cwd: P, message: { role: 'user', content: texte } }), dit = texte => ({ type: 'assistant', message: { content: [{ type: 'text', text: texte }] } });
const outil = (id, name, input) => ({ type: 'assistant', message: { content: [{ type: 'tool_use', id, name, input }] } }), rendu = (id, content, x = {}, is_error = false) => ({ type: 'user', cwd: P, message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content, is_error }] }, toolUseResult: x });
test('Claude : seulement le dernier tour, sous-agents compris, sans chemin complet', () => {
  const f = ecrire('c.jsonl', [
    moi('Avant'), outil('0', 'Edit', { file_path: P + '\\vieux.js' }), rendu('0', 'ok'), dit('Fait.'),
    moi('Vas-y'), outil('1', 'Edit', { file_path: P + '\\src\\menu.js' }), rendu('1', 'ok'), outil('2', 'Write', { file_path: P + '\\refus.js' }), rendu('2', 'refusé', {}, true),
    outil('3', 'Bash', { command: 'sed -i s/a/b/ style.css' }), rendu('3', '', { bashEditDiff: { files: [], changedFiles: [P + '\\style.css'] } }),
    outil('4', 'Bash', { command: 'npx vitest run' }), rendu('4', 'Exit code 1\n Tests  1 failed (1)', {}, true), outil('5', 'Bash', { command: 'npx vitest run' }), rendu('5', 'ok'),
    outil('6', 'Bash', { command: 'npm run build', run_in_background: true }), rendu('6', 'lancé', { backgroundTaskId: 'b' }),
    { type: 'user', origin: { kind: 'task-notification' }, message: { content: '<task-notification><tool-use-id>6</tool-use-id><status>completed</status><summary>x completed (exit code 0)</summary></task-notification>' } },
    dit('Terminé. Il reste à tester la manette.')]);
  ecrire('c/subagents/agent-a1.jsonl', [...Array(6).fill(moi('Mission')), outil('9', 'Write', { file_path: P + '\\aide.js' }), rendu('9', 'ok', { type: 'create' })]);
  const r = lireTour(f, 'claude'), b = composer([r, ...equipeClaude(f, r.debut)], [P]);
  assert.deepEqual(b.fichiers.map(x => [x.nom, x.sorte]).sort(), [['aide.js', 'cree'], ['src/menu.js', 'modifie'], ['style.css', 'modifie']]);
  assert.deepEqual(b.essais.map(e => [e.nom, e.etat, e.n]), [['vitest', 'reussi', 2], ['npm run build', 'reussi', 1]]); assert.deepEqual(b.reste, ['Il reste à tester la manette.']);
  assert.equal(b.nonLance, false); assert.equal(b.equipe, 1); assert.ok(!JSON.stringify(b).includes('Projets'));
});
test("un dernier message qui ne change rien laisse voir le travail d'avant", () => {
  const l = [moi('Vas-y'), outil('1', 'Edit', { file_path: P + '\\a.js' }), rendu('1', 'ok'), moi('Teste'), outil('2', 'Bash', { command: 'npx vitest run' }), rendu('2', 'ok'), moi('Fais le commit'), outil('3', 'Bash', { command: 'git commit -m x' }), rendu('3', 'ok'), dit("D'après son rapport, que je n'ai pas vérifié :")];
  const b = composer([lireTour(ecrire('g.jsonl', l), 'claude')], [P]); assert.deepEqual([b.total, b.ancien, b.nonLance, b.reste.length], [1, true, false, 0]); // le test lancé entre-temps compte avec
});
test('une modification après le dernier test est signalée, et du code sans test aussi', () => {
  const base = [moi('Vas-y'), outil('1', 'Bash', { command: 'npx vitest run' }), rendu('1', 'ok'), outil('2', 'Edit', { file_path: P + '\\a.js' }), rendu('2', 'ok')];
  assert.equal(composer([lireTour(ecrire('d.jsonl', base), 'claude')], [P]).essais[0].avant, true);
  assert.equal(composer([lireTour(ecrire('e.jsonl', [base[0], ...base.slice(3)]), 'claude')], [P]).nonLance, true);
  assert.equal(composer([lireTour(ecrire('f.jsonl', [base[0], outil('3', 'Edit', { file_path: P + '\\LISEZ.md' }), rendu('3', 'ok')]), 'claude')], [P]).nonLance, false);
});
test('Codex : fichiers, codes de sortie et écritures par script', () => {
  const x = (payload) => ({ type: 'event_msg', payload }), fait = item => x({ type: 'item_completed', item }), commande = (c, exit_code, aggregated_output = '') => fait({ type: 'CommandExecution', command: ['pwsh', '-Command', c], cwd: 'file:///C:/Projets/Demo', exit_code, aggregated_output });
  const f = ecrire('x.jsonl', [x({ type: 'task_started' }), fait({ type: 'UserMessage' }), commande('npm test', 1), x({ type: 'task_complete' }), x({ type: 'task_started' }), fait({ type: 'UserMessage' }),
    fait({ type: 'FileChange', status: 'completed', changes: { [P + '\\a.py']: { type: 'add' }, [P + '\\b.py']: { type: 'delete' } } }), commande("Set-Content notes.txt 'x'", 0), commande('dotnet build | Select-Object -Last 3', 0, 'Build succeeded.'), commande('./Outils/Essai.ps1', 0),
    { type: 'response_item', payload: { type: 'message', role: 'assistant', content: [{ text: 'Prêt à essayer dans le jeu.' }] } }, x({ type: 'task_complete' })]);
  const b = composer([lireTour(f, 'codex')], [P]); assert.deepEqual(b.fichiers.map(y => [y.nom, y.sorte]), [['a.py', 'cree'], ['b.py', 'supprime']]); assert.equal(b.flou, true);
  assert.deepEqual(b.essais.map(e => [e.nom, e.etat]), [['dotnet build', 'reussi'], ['Essai.ps1', 'inconnu']]); assert.deepEqual(b.reste, ['Prêt à essayer dans le jeu.']);
});
