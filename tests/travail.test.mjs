// node --test tests/
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { file, suivante, lourdePrete, noter, propre, lienNeuf } from '../travail.mjs';

const note = (id, projet, lourd = false) => ({ id, projet, lourd, texte: id }), etats = (l, agents, occupe) => file({ file: l }, agents, occupe).map(n => n.pret ? 'prete' : n.attend ? 'pc' : 'projet');
test("une tâche lourde attend Unreal, quel que soit le projet, et une seule est proposée", () => {
  const l = [note('a', 'Golem', true), note('b', 'Phare', true), note('c', '')];
  assert.deepEqual(etats(l, [], true), ['pc', 'pc', 'prete']); assert.deepEqual(etats(l, [], false), ['prete', 'pc', 'prete']);
  assert.deepEqual(etats(l, [{ projet: 'Golem', etat: 'travail' }], false), ['projet', 'prete', 'prete']); // Golem est occupé : la suivante passe
});
test('pendant ce temps, la tâche légère du même projet passe devant', () => {
  const l = [note('a', 'Golem', true), note('b', 'Golem'), note('c', 'Golem')];
  assert.deepEqual(etats(l, [], true), ['pc', 'prete', 'projet']); assert.deepEqual(etats(l, [], false), ['prete', 'projet', 'projet']);
});
test('les notifications rappellent la bonne tâche', () => { // sans Unreal ouvert dans ces essais
  const S = { file: [note('a', 'Golem'), note('b', 'Phare', true)] }; assert.equal(suivante(S, 'Golem', []).id, 'a'); assert.equal(lourdePrete(S, []).id, 'b'); assert.equal(suivante(S, 'Golem', [{ projet: 'Golem', etat: 'travail' }]), null);
});
test('« Tâche lourde » se garde et se retire', () => {
  const S = { file: [] }; noter(S, { texte: 'Compile', projet: 'Golem', lourd: true }, 1); assert.equal(S.file[0].lourd, true); noter(S, { ...S.file[0], lourd: false }, 2); assert.equal(S.file[0].lourd, false);
});
test('sans texte, une conversation s\'ouvre vide, mais une note ne se garde pas', () => {
  const v = { texte: ' ', projet: 'Golem', equipe: 'claude' }, dossier = process.cwd(); assert.equal(propre(v), null); assert.equal(noter({ file: [] }, v, 1), false);
  assert.equal(lienNeuf({ ...propre(v, true), dossier }), 'claude://code/new?folder=' + encodeURIComponent(dossier)); assert.equal(lienNeuf({ ...propre({ equipe: 'codex' }, true) }), 'codex://threads/new');
});
test("l'app emporte tous les fichiers de la page, et le moteur fabriqué, pas celui en JavaScript", () => {
  const ici = path.join(import.meta.dirname, '..'), projet = fs.readFileSync(path.join(ici, 'app', 'OpenSpace.csproj'), 'utf8');
  assert.deepEqual(fs.readdirSync(ici).filter(f => /\.(js|css|html)$/.test(f) && !projet.includes(`..\\${f};`) && !projet.includes(`..\\${f}"`)), []);
  assert.ok(projet.includes('bin\\fabrique\\**')); assert.ok(!projet.includes('.mjs;') && !projet.includes('.mjs"'));
});
