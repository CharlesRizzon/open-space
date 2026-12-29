// « --publier » ne saute les vérifications que pour le fichier exact qui vient de les réussir.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { garder, oublier, retrouver } from '../app/preuve.mjs';

test('une version vérifiée ne ressert que si rien n’a changé', t => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'open-space-preuve-')), preuve = path.join(d, 'preuve'), zip = path.join(d, 'app.zip');
  t.after(() => fs.rmSync(d, { recursive: true, force: true }));
  const vu = { arbre: 'a1', depuis: 'v1.0.0' }, H = 3600e3;
  assert.equal(retrouver(preuve, vu), null, 'rien de vérifié');
  fs.writeFileSync(zip, 'version vérifiée'); garder(preuve, zip, vu, 0);
  fs.writeFileSync(zip, 'fabriquée après'); // seule la copie gardée compte
  assert.equal(fs.readFileSync(retrouver(preuve, vu, 2 * H), 'utf8'), 'version vérifiée');
  assert.equal(path.basename(retrouver(preuve, vu, 2 * H)), 'Open-Space.zip', 'le nom que les apps téléchargent');
  assert.equal(retrouver(preuve, { ...vu, arbre: 'a2' }, H), null, 'le contenu a changé');
  assert.equal(retrouver(preuve, { ...vu, depuis: 'v1.0.1' }, H), null, 'une autre version est sortie entre-temps');
  assert.equal(retrouver(preuve, { arbre: '', depuis: '' }, H), null);
  assert.equal(retrouver(preuve, vu, 25 * H), null, 'trop ancienne');
  fs.appendFileSync(path.join(preuve, 'Open-Space.zip'), '!');
  assert.equal(retrouver(preuve, vu, H), null, 'le fichier a été touché');
  garder(preuve, zip, vu, 0); oublier(preuve);
  assert.equal(retrouver(preuve, vu, H), null, 'une vérification relancée efface la précédente');
});

test('publier.mjs garde la preuve après le dernier essai, et jamais sur GitHub', () => {
  const s = fs.readFileSync(path.join(import.meta.dirname, '..', 'app', 'publier.mjs'), 'utf8'), ou = m => { const i = s.indexOf(m); assert.ok(i > 0, m); return i; };
  assert.ok(ou('oublier(verifiee)') < ou("'cargo', 'test'"), 'un échec ne laisse pas une ancienne preuve');
  assert.ok(ou('if (!aPart) garder(verifiee') > ou('await essayerSecours(app)'), 'tout est essayé avant');
});
