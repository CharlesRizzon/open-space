// La page et le paquet Windows ne doivent plus charger les ressources des modes et thèmes retirés.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const racine = path.join(import.meta.dirname, '..');
const lire = nom => fs.readFileSync(path.join(racine, nom), 'utf8');

test('les seuls aperçus livrés sont les neuf décors Fun et les sept palettes Sérieux', () => {
  const noms = ['geek', 'office', 'taverne', 'station', 'jardin', 'ile', 'usine', 'labo', 'planque', 'iris', 'nacre', 'lagon', 'argile', 'fjord', 'sauge', 'velours'];
  const fichiers = noms.map(n => n + '.png').sort();
  assert.deepEqual(fs.readdirSync(path.join(racine, 'apercus')).filter(f => f.endsWith('.png')).sort(), fichiers);
  const images = [...lire('index.html').matchAll(/src="\/apercus\/([^"]+)"/g)].map(m => m[1]).sort();
  assert.deepEqual(images, [...fichiers, ...fichiers].sort(), 'une vignette à l’accueil et une dans les réglages');
});

test('le volet Équipe est chargé par la page et livré dans le paquet Windows', () => {
  for (const f of ['equipes.js', 'equipes.css']) {
    assert.ok(lire('index.html').includes('/' + f), f);
    assert.ok(lire('app/OpenSpace.csproj').includes('..\\' + f), f);
  }
});

test('la page et le paquet Windows ne chargent ni Jeu ni Brume', () => {
  for (const f of ['jeu.js', 'sorts.js', 'clairiere.js', 'maitres.js', 'atelier.js', 'jeu.css', 'brume.js', 'brume.css']) {
    assert.ok(!lire('index.html').includes('/' + f), f);
    assert.ok(!lire('app/OpenSpace.csproj').includes('\\' + f), f);
  }
  assert.doesNotMatch(lire('index.html'), /id="(?:atelier|ouvrir-atelier)"|class="[^"]*jeu-seul/);
});
