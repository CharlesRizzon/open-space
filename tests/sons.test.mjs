// Un son se nomme à deux endroits, et a son fichier : un oubli le rendrait muet, ou refusé par le moteur. node --test tests/sons.test.mjs
import assert from 'node:assert/strict'; import fs from 'node:fs'; import path from 'node:path'; import test from 'node:test';
const racine = path.join(import.meta.dirname, '..'), lire = f => fs.readFileSync(path.join(racine, f), 'utf8'), noms = (f, r) => [...lire(f).match(r)[1].matchAll(/["']([a-z]+)["']/g)].map(m => m[1]);
const rust = noms('moteur/src/suivi.rs', /SONS: \[&str; \d+\] = \[(.*?)\];/), page = [...lire('bureau.js').match(/const SONS = \[(\[.*?\])\], /)[1].matchAll(/\['([a-z]+)', /g)].map(m => m[1]);

test('la page et le moteur proposent les mêmes sons', () => { assert.deepEqual(page, rust.filter(s => s !== 'perso')); });
test('chaque son a son fichier', () => { for (const s of page) if (!/^(windows|aucun)$/.test(s)) assert.equal(lire(`sons/${s}.wav`).slice(0, 4), 'RIFF', s); });

test('les essais restent muets, y compris la préécoute de l’ancienne version', () => {
  const app = lire('app/Programme.cs'), passage = lire('app/passage.mjs');
  assert.match(app, /bool JouerFichier\([^)]*\)\s*\{\s*if \(Discretion\.Active\) return false/);
  assert.match(app, /if \(Discretion\.Active\) c\.IsMuted = true/);
  assert.match(lire('tests/navigateur.mjs'), /'--mute-audio'/);
  assert.deepEqual([...passage.matchAll(/\['son', '([^']+)'\]/g)].map(m => m[1]), ['aucun']);
  assert.ok(page.includes('aucun'));
});
