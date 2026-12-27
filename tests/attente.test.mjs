// Ce qu'un agent attend après avoir rendu la main.
import test from 'node:test';
import assert from 'node:assert/strict';
import { suivreAttente, attendu, serveur, patiente, LIMITE } from '../attente.mjs';
import { demandeEnAttendant } from '../annonces.mjs';

const lance = (name, input, id = 'a') => ({ type: 'assistant', message: { content: [{ type: 'tool_use', id, name, input }] } }), rendu = (toolUseResult, id = 'a') => ({ type: 'user', toolUseResult, message: { content: [{ type: 'tool_result', tool_use_id: id, content: 'ok' }] } });
const avis = (id, statut) => `<task-notification>\n<task-id>${id}</task-id>\n${statut ? `<status>${statut}</status>\n` : ''}</task-notification>`, fin = { type: 'assistant', message: { content: [{ type: 'text', text: 'Je reviens.' }] } };
const suivre = (...l) => l.reduce((f, [t, e]) => suivreAttente(f, e, t), null), fond = (x = {}) => [[1000, lance('Bash', { command: 'npm test', description: 'Run the tests', run_in_background: true, ...x })], [2000, rendu({ backgroundTaskId: 'b1' })], [3000, fin]];

test('une commande en arrière-plan est attendue jusqu\'à sa fin', () => {
  assert.equal(attendu(suivre(...fond()), 60_000).quoi, 'Run the tests');
  for (const e of [{ type: 'queue-operation', operation: 'enqueue', content: avis('b1', 'completed') }, { type: 'user', message: { content: avis('b1', 'failed') } }, { type: 'attachment', attachment: { type: 'queued_command', prompt: avis('b1', 'completed') } }]) {
    const f = suivre(...fond(), [60_000, e]); assert.ok(attendu(f, 61_000), 'il va reprendre la main'); assert.equal(attendu(f, 90_000), null); assert.equal(attendu(suivreAttente(f, fin, 62_000), 62_500), null);
  }
  assert.ok(attendu(suivre(...fond(), [60_000, { type: 'queue-operation', content: avis('autre', 'completed') }]), 90_000));
  assert.equal(attendu(suivre(...fond(), [4000, rendu({ message: 'Stopped', task_id: 'b1', task_type: 'local_bash' }, 'z')]), 5000), null, "arrêtée par l'agent");
  assert.equal(attendu(suivre(...fond()), 60_000, 50_000), null, 'morte avec la session précédente'); assert.equal(attendu(suivre(...fond()), 3000 + LIMITE), null);
});
test('surveillance et réveil', () => {
  const m = [[1000, lance('Monitor', { command: 'tail -f x', description: 'CI' })], [2000, rendu({ taskId: 'm1', timeoutMs: 600_000, persistent: false })], [3000, fin]];
  assert.ok(attendu(suivre(...m, [4000, { type: 'user', message: { content: avis('m1') } }], [5000, fin]), 60_000), 'une nouvelle ne la termine pas'); assert.equal(attendu(suivre(...m), 700_000), null, 'expirée');
  const r = [[1000, lance('ScheduleWakeup', { delaySeconds: 600, reason: 'CI' })], [3000, fin]]; assert.ok(attendu(suivre(...r), 500_000).reveil); assert.equal(attendu(suivre(...r), 800_000), null); assert.equal(attendu(suivre(...r, [4000, lance('ScheduleWakeup', { stop: true })]), 5000), null);
});
test('un serveur laissé allumé n\'est pas attendu', () => {
  assert.equal(attendu(suivre(...fond({ command: 'npm run dev -- -p 3001', description: '' })), 60_000), null);
  for (const [c, d] of [['npx next dev -p 3012', ''], ['PORT=3333 node dist/main > n.log', ''], ['python -m uvicorn src.main:app', ''], ['bash start.sh', 'Restart local LiteLLM proxy'], ['node serveur.mjs', '']]) assert.ok(serveur(c, d), c);
  for (const [c, d] of [['npm test', 'Run the tests'], ['until curl localhost:8000; do sleep 2; done', 'Wait for the server on port 8000'], ['gh pr checks 12 --watch --interval 30', ''], ['powershell -File Build.ps1', 'Build the editor'], ['npx vitest run --watch=false', '']]) assert.ok(!serveur(c, d), c);
});
test('attendre au premier plan', () => {
  assert.ok(patiente('sleep 300; tail x.log')); assert.ok(patiente('Start-Sleep -Seconds 90')); assert.ok(patiente('until grep ok x; do sleep 5; done', 'Wait for the build'));
  assert.ok(!patiente('node x.js & sleep 5; curl localhost', 'Check the page')); assert.ok(!patiente('npm test', 'Run the tests'));
});
test('attendre un travail n\'est pas une question', () => {
  assert.ok(!demandeEnAttendant("Tout est poussé.\n\nJ'attends la fin de la CI.")); assert.ok(demandeEnAttendant("La CI tourne.\n\nJ'attends ton accord pour publier.")); assert.ok(demandeEnAttendant('La CI tourne.\n\nJe publie ensuite ?'));
});
