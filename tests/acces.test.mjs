// Qui peut parler au moteur : la fenêtre de l'app, avec sa clé, et personne d'autre.
import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs'; import http from 'node:http'; import net from 'node:net'; import os from 'node:os'; import path from 'node:path'; import { execFileSync, spawn } from 'node:child_process'; import { setTimeout as dormir } from 'node:timers/promises';
import { MOTEUR } from './lancer.mjs';

const D = fs.mkdtempSync(path.join(os.tmpdir(), 'open-space-acces-')), procs = [], CLE = 'a1'.repeat(32);
async function demarrer(plus, premiere) {
  const p = spawn(...MOTEUR, { env: { ...process.env, BUREAU_APP: '1', BUREAU_DONNEES: path.join(D, 'donnees'), BUREAU_FAUX_AGENT: path.join(D, 'rien.mjs'), CLAUDE_CONFIG_DIR: path.join(D, 'claude'), CODEX_HOME: path.join(D, 'codex'), BUREAU_ANTIGRAVITY: path.join(D, 'antigravity'), ...plus }, stdio: ['pipe', 'pipe', 'ignore'] }); procs.push(p);
  if (premiere !== undefined) p.stdin.write(premiere + '\n'); let r = '', code = null; p.on('exit', c => { code = c; }); p.stdout.setEncoding('utf8').on('data', d => { r += d; });
  for (;;) { const m = r.match(/^PORT (\d+)/m); if (m) return +m[1]; if (code !== null) return { code }; await dormir(30); }
}
// pas fetch : il refuse de choisir l'hôte et les en-têtes Sec-Fetch
const demander = (port, chemin, headers = {}, corps) => new Promise((oui, non) => { const q = http.request({ port, host: '127.0.0.1', path: chemin, method: corps ? 'POST' : 'GET', headers: { Host: 'localhost:' + port, ...headers } }, r => { let t = ''; r.setEncoding('utf8').on('data', d => { t += d; }).on('end', () => oui({ statut: r.statusCode, h: r.headers, t })); }); q.on('error', non); q.end(corps); });
test.after(async () => { for (const p of procs) p.kill(); await dormir(300); fs.rmSync(D, { recursive: true, force: true, maxRetries: 5 }); });

test("dans l'app, rien ne répond sans la clé, ni lecture ni geste", { timeout: 60_000 }, async () => {
  const port = await demarrer({ BUREAU_CLE: '1' }, CLE), corps = JSON.stringify({ geste: 'theme', valeur: 'office' }), poste = { Origin: 'http://localhost:' + port, 'Content-Type': 'application/json' }, cookie = { Cookie: 'cle=' + CLE };
  for (const u of ['/api/agents', '/api/projets', '/api/suivi-projets', '/api/historique-git', '/api/conversations-projet', '/api/recherche?q=x', '/api/fil?id=x', '/api/media?cle=x']) { assert.equal((await demander(port, u)).statut, 403, u); assert.equal((await demander(port, u, { Cookie: 'cle=' + CLE.slice(1) })).statut, 403, u); }
  assert.equal((await demander(port, '/api/tache', poste, corps)).statut, 403); assert.notEqual(JSON.parse((await demander(port, '/api/agents', cookie)).t).theme, 'office');
  assert.equal((await demander(port, '/api/tache', { ...poste, ...cookie }, corps)).statut, 200); assert.equal(JSON.parse((await demander(port, '/api/agents', cookie)).t).theme, 'office');
});
test('une clé attendue mais absente : le moteur ne démarre pas', { timeout: 60_000 }, async () => { assert.deepEqual(await demarrer({ BUREAU_CLE: '1' }, ''), { code: 1 }); });

test('versions : une copie d’essai, même avec la clé, ne peut jamais agir sur le dépôt', async () => {
  for (const suivi of [{}, { BUREAU_SUIVI: '1' }]) { // BUREAU_SUIVI ne donne que la lecture
    const port = await demarrer({ BUREAU_CLE: '1', ...suivi }, CLE);
    const h = { Origin: 'http://localhost:' + port, 'Content-Type': 'application/json', Cookie: 'cle=' + CLE };
    for (const geste of ['lire', 'fusionner', 'preparer', 'date']) {
      assert.equal((await demander(port, '/api/versions', h, JSON.stringify({ geste, confirme:true }))).statut, 403);
    }
    assert.ok(!(await demander(port, '/', h)).t.includes('data-versions'));
  }
});
test('sans clé, dans un navigateur : ni autre site, ni autre hôte, et des scripts seulement à nous', { timeout: 60_000 }, async () => {
  const port = await demarrer({}), etat = async (u, h) => (await demander(port, u, h)).statut;
  assert.equal(await etat('/api/agents'), 200); assert.equal(await etat('/api/agents', { 'Sec-Fetch-Site': 'same-origin' }), 200);
  for (const s of ['cross-site', 'same-site']) assert.equal(await etat('/api/agents', { 'Sec-Fetch-Site': s }), 403, s); assert.equal(await etat('/', { Host: 'evil.example:' + port }), 403);
  const a = await demander(port, '/'), b = await demander(port, '/'), nonce = r => r.h['content-security-policy'].match(/script-src 'self' 'nonce-(\w{32})';/)[1];
  assert.notEqual(nonce(a), nonce(b)); assert.ok(a.t.includes('<script nonce="' + nonce(a) + '">')); assert.ok(!a.t.includes('<script>')); assert.match(a.h['content-security-policy'], /default-src 'none'/);
});
// Un navigateur ouvre six connexions d'un coup et les garde. Juste après un démarrage, sur peu de cœurs, certaines n'étaient jamais servies : la page restait figée.
test('la première page reçoit toutes ses réponses, même sur un petit PC', { timeout: 60_000 }, async () => {
  const deja = procs.length, ports = await Promise.all(Array.from({ length: 8 }, (_, i) => demarrer({ BUREAU_DONNEES: path.join(D, 'donnees-' + i) })));
  execFileSync('powershell.exe', ['-NoProfile', '-Command', `Get-Process -Id ${procs.slice(deja).map(p => p.pid)} | ForEach-Object { $_.ProcessorAffinity = 3 }`]);
  for (const port of ports) {
    const l = [], une = () => new Promise(oui => { const s = net.connect(port, '127.0.0.1', () => s.write('GET /index.html HTTP/1.1\r\nHost: localhost\r\n\r\n')), t = setTimeout(() => oui(false), 3000); l.push(s); s.on('error', () => {}).once('data', () => { clearTimeout(t); oui(true); }); });
    const servies = await Promise.all(Array.from({ length: 6 }, une)); for (const s of l) s.destroy(); assert.deepEqual(servies, Array(6).fill(true));
  }
});
