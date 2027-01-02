import test from 'node:test';
import assert from 'node:assert/strict';
import { commandes } from './essais.mjs';

test('en développement, seuls les essais demandés partent', () => {
  assert.deepEqual(commandes('dev', ['sons', 'sons']), [[process.execPath, '--test', 'tests/sons.test.mjs']]);
  assert.throws(() => commandes('dev', []));
  assert.throws(() => commandes('fusion', ['inconnu']));
  assert.throws(() => commandes('publication', ['sons']));
});

test('avant fusion, les essentiels et la cible utilisent le même moteur et évitent les parcours complets', () => {
  const [compiler, rapides, fenetres, notifications] = commandes('fusion', ['notifications', 'ressources']);
  assert.deepEqual(compiler.slice(0, 2), ['cargo', 'build']);
  for (const nom of ['acces', 'essais', 'page', 'ressources', 'sons']) assert.ok(rapides.includes(`tests/${nom}.test.mjs`));
  assert.equal(rapides.length, 7);
  assert.match(fenetres[2], /^--test-name-pattern=\^chaque rubrique/);
  assert.match(notifications[2], /^--test-name-pattern=\^une fin/);
  assert.equal(commandes('fusion', ['navigateur']).length, 2, 'le parcours complet couvre déjà les fenêtres');
  assert.ok(commandes('dev', ['apparence']).at(-1).includes('--test-name-pattern=^Apparence :'));
});
