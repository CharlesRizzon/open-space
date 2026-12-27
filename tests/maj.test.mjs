import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { lireNotes, comparer, lirePublication, miseAJour, PAGE } from '../maj.mjs';

test('les notes : la plus récente d\'abord, avec sa date', () => {
  assert.deepEqual(lireNotes('# Nouveautés\r\n\r\nIntro.\r\n\r\n## 1.10.0 · 2 janvier 2027\r\n\r\n- Un\r\n\r\n### Corrigé\r\n\r\n- Deux\r\n\r\n## 1.9.0\r\n\r\nTrois\r\n'), [{ version: '1.10.0', date: '2 janvier 2027', texte: '- Un\n\n### Corrigé\n\n- Deux' }, { version: '1.9.0', date: '', texte: 'Trois' }]);
  assert.ok(comparer('1.10.0', '1.9.9') > 0); assert.equal(comparer('1.0.0', '1.0.0'), 0); assert.ok(comparer('1.9.9', '2.0.0') < 0);
  const vraies = lireNotes(fs.readFileSync(new URL('../NOUVEAUTES.md', import.meta.url), 'utf8')); assert.ok(vraies.length && vraies.every((n, i) => n.texte && (!i || comparer(vraies[i - 1].version, n.version) > 0)), 'NOUVEAUTES.md bien rangé');
  assert.ok(fs.readFileSync(new URL('../app/Programme.cs', import.meta.url), 'utf8').includes(`Page = "${PAGE}"`), 'la même page dans l\'app');
});

test('une publication sans empreinte, ou rangée ailleurs, est refusée', () => {
  const f = { name: 'Open-Space.zip', size: 5, digest: 'sha256:' + 'a'.repeat(64), browser_download_url: 'https://github.com/CharlesRizzon/open-space/releases/download/v1.2.0/Open-Space.zip' }, j = (x = {}, y = {}) => ({ tag_name: 'v1.2.0', body: ' Notes ', assets: [{ ...f, ...x }], ...y });
  assert.deepEqual(lirePublication(j()), { version: '1.2.0', url: f.browser_download_url, taille: 5, sha: 'a'.repeat(64), texte: 'Notes' });
  for (const x of [j({ digest: null }), j({ browser_download_url: 'https://exemple.test/Open-Space.zip' }), j({ name: 'autre.zip' }), j({}, { tag_name: 'v1.2.0-beta' }), j({}, { tag_name: '../..' }), j({}, { prerelease: true }), {}, null]) assert.equal(lirePublication(x), null);
});

test('la nouvelle version est téléchargée, vérifiée, et rangée pour l\'app', { timeout: 60_000 }, async t => {
  const T = fs.mkdtempSync(path.join(os.tmpdir(), 'maj-')), D = path.join(T, 'donnees'), ICI = path.join(T, 'ici'), M = path.join(D, 'maj'), ecrire = (f, x) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, x); };
  ecrire(path.join(ICI, 'NOUVEAUTES.md'), '## 1.0.0\n\nAvant\n');
  const zipper = (v, complet = true) => { const s = path.join(T, 'zip', v, 'Open Space'); fs.rmSync(s, { recursive: true, force: true }); ecrire(path.join(s, 'Open Space.exe'), v); if (complet) ecrire(path.join(s, 'moteur', 'node.exe'), v); ecrire(path.join(s, 'moteur', 'serveur.mjs'), v); ecrire(path.join(s, 'moteur', 'NOUVEAUTES.md'), `## ${v}\n\nNotes ${v}\n`); execFileSync(path.join(process.env.SystemRoot, 'System32', 'tar.exe'), ['-a', '-cf', path.join(T, v + '.zip'), 'Open Space'], { cwd: path.dirname(s) }); return fs.readFileSync(path.join(T, v + '.zip')); };
  let reponse = null, corps = null, prises = 0; const s = http.createServer((q, r) => { if (q.url === '/api') { if (!reponse) r.writeHead(404).end(); else r.end(JSON.stringify(reponse)); } else { prises++; r.end(corps); } }); await new Promise(r => s.listen(0, '127.0.0.1', r)); const site = `http://127.0.0.1:${s.address().port}/`;
  t.after(() => { s.close(); fs.rmSync(T, { recursive: true, force: true, maxRetries: 5 }); });
  const publier = (v, zip, sha = createHash('sha256').update(zip).digest('hex')) => { corps = zip; reponse = { tag_name: 'v' + v, body: 'Du site ' + v, assets: [{ name: 'Open-Space.zip', size: zip.length, digest: 'sha256:' + sha, browser_download_url: site + v }] }; };
  const m = miseAJour(D, ICI, { actif: true, api: site + 'api', base: site }), etat = () => (({ etat, neuve, erreur }) => [etat, neuve, erreur])(m.etat());

  await m.verifier(); assert.deepEqual(etat(), ['', '', '']); assert.ok(m.etat().vue, 'rien de publié');
  publier('1.0.0', zipper('1.0.0')); await m.verifier(); assert.deepEqual([...etat(), prises], ['', '', '', 0]); // la même
  publier('1.1.0', zipper('1.1.0'), 'b'.repeat(64)); await m.verifier(); assert.match(m.etat().erreur, /abîmé/); assert.equal(m.prete(), '');
  publier('1.1.0', zipper('1.1.0', false)); await m.verifier(); assert.match(m.etat().erreur, /incomplète/); assert.equal(m.prete(), '');
  publier('1.1.0', zipper('1.1.0')); await m.verifier(); assert.deepEqual(etat(), ['prete', '1.1.0', '']); assert.equal(m.notes().neuve.texte, 'Du site 1.1.0'); assert.ok(['1.1.0', 'prete.txt'].every(n => fs.readdirSync(M).includes(n)));
  const avant = prises; await m.verifier(); assert.equal(prises, avant, 'déjà là'); assert.equal(miseAJour(D, ICI).notes().neuve.texte, 'Notes 1.1.0', 'sans réseau');
  publier('1.2.0', zipper('1.2.0')); await m.verifier(); assert.equal(m.prete(), '1.2.0'); assert.deepEqual(fs.readdirSync(M).sort(), ['1.2.0', 'prete.txt'], 'la version dépassée est effacée');
  // l'app n'a pas réussi à la poser : pas de nouvel essai sans clic
  fs.rmSync(path.join(M, 'prete.txt')); fs.writeFileSync(path.join(M, 'echec.txt'), '1.2.0\nAccès refusé'); await m.verifier(); assert.deepEqual(etat(), ['echec', '1.2.0', '']); await m.verifier(true); assert.deepEqual(etat(), ['prete', '1.2.0', '']);
  // posée : il ne reste rien
  fs.writeFileSync(path.join(ICI, 'NOUVEAUTES.md'), '## 1.2.0\n\nNeuf\n\n## 1.0.0\n\nAvant\n'); const n = miseAJour(D, ICI, { actif: true, api: site + 'api', base: site }); assert.equal(n.prete(), ''); await n.verifier(); assert.deepEqual(fs.readdirSync(M), []); assert.equal(n.notes().neuve, null);
});
