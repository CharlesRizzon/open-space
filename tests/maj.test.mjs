// Avant l'ouverture de la fenêtre, le moteur ne doit désigner que la dernière version vérifiée.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createServer } from 'node:http';
import { createHash } from 'node:crypto';
import { execFile, execFileSync } from 'node:child_process';
import { promisify } from 'node:util';
import { once } from 'node:events';
import { MOTEUR } from './lancer.mjs';

test('ouverture avec une mise à jour dépassée, puis réseau indisponible et publication retirée', async t => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'open-space-maj-'));
  const maj = path.join(d, 'maj'), prete = path.join(maj, 'prete.txt');
  const ancienne = '999.1.0', cible = '999.4.0';
  const ecrire = (f, texte) => {
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, texte);
  };
  ecrire(path.join(maj, ancienne, 'Open Space', 'Open Space.exe'), ancienne);
  ecrire(prete, ancienne);
  ecrire(path.join(d, 'Open Space', 'Open Space.exe'), cible);
  ecrire(path.join(d, 'Open Space', 'moteur', 'moteur.exe'), cible);
  execFileSync('tar.exe', ['-a', '-cf', 'neuve.zip', 'Open Space'], { cwd: d, windowsHide: true });
  const zip = fs.readFileSync(path.join(d, 'neuve.zip'));
  let statut = 200, prises = 0;
  const site = createServer((q, r) => {
    if (q.url === '/zip') { prises++; r.end(zip); return; }
    r.statusCode = statut;
    r.end(JSON.stringify({ tag_name: 'v' + cible, assets: [{ name: 'Open-Space.zip', size: zip.length,
      digest: 'sha256:' + createHash('sha256').update(zip).digest('hex'), browser_download_url: base + '/zip' }] }));
  });
  t.after(() => {
    site.close();
    fs.rmSync(d, { recursive: true, force: true, maxRetries: 5 });
  });
  site.listen(0, '127.0.0.1');
  await once(site, 'listening');
  const base = 'http://127.0.0.1:' + site.address().port;
  const env = { ...process.env, BUREAU_APP: '1', BUREAU_DISCRET: '1', BUREAU_DONNEES: d, BUREAU_MAJ: base + '/api',
    CODEX_HOME: path.join(d, 'codex'), CLAUDE_CONFIG_DIR: path.join(d, 'claude'), BUREAU_ANTIGRAVITY: path.join(d, 'antigravity') };
  const verifier = async () => (await promisify(execFile)(MOTEUR[0], ['--verifier-maj'], { env, windowsHide: true, timeout: 12000 })).stdout.trim();
  assert.equal(await verifier(), cible);
  assert.equal(fs.readFileSync(prete, 'utf8'), cible);
  assert.equal(fs.existsSync(path.join(maj, ancienne)), false);
  statut = 503;
  assert.equal(await verifier(), '', 'le cache seul ne déclenche pas la pose');
  statut = 200;
  assert.equal(await verifier(), cible, 'la connexion est revenue');
  assert.equal(prises, 1, 'une seule archive, sans téléchargement intermédiaire');
  statut = 404;
  assert.equal(await verifier(), '');
  assert.equal(fs.existsSync(prete), false);
});
