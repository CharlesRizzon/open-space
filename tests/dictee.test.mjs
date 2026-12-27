// node --test tests/
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { telecharger, versionPour, recoller, VERSIONS, dictee } from '../dictee.mjs';

const dossier = t => { const D = fs.mkdtempSync(path.join(os.tmpdir(), 'dictee-')); t.after(() => fs.rmSync(D, { recursive: true, force: true })); return D; };

test('dictée : la carte NVIDIA sert si elle a assez de mémoire et un pilote récent', () => {
  assert.equal(versionPour('16303, 621.40\n'), VERSIONS.nvidia); assert.equal(versionPour('2048, 400.10\n16303, 621.40\n'), VERSIONS.nvidia);
  for (const s of ['', '2048, 621.40', '16303, 472.12', 'erreur']) assert.equal(versionPour(s), VERSIONS.processeur);
});

test('dictée : les noms de projets retrouvent leur écriture', () => {
  const noms = ['PetitRobot', 'LAB Nord', 'TEMPO', 'pull request', 'C++ Outils'];
  assert.equal(recoller('Dans petit robot et Lab-Nord, un tempo. Petit robotique.', noms), 'Dans PetitRobot et LAB Nord, un tempo. Petit robotique.');
  assert.equal(recoller('Le petit robot a froid', ['Autre Nom']), 'Le petit robot a froid');
});

test('dictée : un téléchargement coupé reprend, un fichier abîmé est refusé', async t => {
  const D = dossier(t), contenu = Buffer.from('0123456789'.repeat(1000)), plages = [];
  const s = http.createServer((req, res) => { plages.push(req.headers.range || ''); const de = Number(/=(\d+)-/.exec(req.headers.range || '')?.[1] || 0); res.writeHead(de ? 206 : 200).end(contenu.subarray(de)); });
  await new Promise(r => s.listen(0, '127.0.0.1', r)); t.after(() => s.close());
  const f = { url: `http://127.0.0.1:${s.address().port}/f`, taille: contenu.length, sha: createHash('sha256').update(contenu).digest('hex') }, cible = path.join(D, 'f.bin');
  fs.writeFileSync(cible + '.partiel', contenu.subarray(0, 4000)); let vu = 0; await telecharger(f, cible, n => { vu = n; });
  assert.deepEqual(fs.readFileSync(cible), contenu); assert.equal(vu, contenu.length); assert.deepEqual(plages, ['bytes=4000-']); assert.equal(fs.existsSync(cible + '.partiel'), false);
  await telecharger(f, cible); assert.equal(plages.length, 1); // déjà là
  const autre = path.join(D, 'g.bin'); await assert.rejects(telecharger({ ...f, sha: '0' }, autre), /abîmé/); assert.deepEqual(fs.readdirSync(D), ['f.bin']);
});

test("dictée : rien ne démarre tant que Whisper n'est pas installé", async t => {
  const d = dictee(dossier(t)); const e = await d.etat(); assert.equal(e.etat, 'absente'); assert.ok(e.octets > 5e8); await assert.rejects(d.transcrire(Buffer.alloc(10)), /Whisper manque/);
});

// Ce que lance app/installer.ps1.
const enLigne = D => new Promise(ok => execFile(process.execPath, [path.join(import.meta.dirname, '..', 'dictee.mjs'), 'installer'], { env: { ...process.env, BUREAU_DONNEES: D } }, (e, sortie) => ok({ code: e?.code || 0, sortie })));

test("dictée : l'installeur ne télécharge rien si elle est déjà là", async t => {
  const D = dossier(t); fs.mkdirSync(path.join(D, 'dictee')); fs.writeFileSync(path.join(D, 'dictee', 'pret.txt'), VERSIONS.nvidia.id);
  const r = await enLigne(D); assert.equal(r.code, 0); assert.match(r.sortie, /déjà installée/); assert.deepEqual(fs.readdirSync(path.join(D, 'dictee')), ['pret.txt']);
});

test("dictée : une seule installation à la fois, et un verrou abandonné n'empêche rien", async t => {
  const D = dossier(t), V = path.join(D, 'dictee', 'installation.txt'); fs.mkdirSync(path.dirname(V)); fs.writeFileSync(V, '');
  const d = dictee(D); assert.equal((await d.etat()).etat, 'telechargement'); await d.installer(); assert.deepEqual(fs.readdirSync(path.dirname(V)), ['installation.txt']);
  const r = await enLigne(D); assert.equal(r.code, 0); assert.match(r.sortie, /une autre fenêtre/);
  const vieux = new Date(Date.now() - 60_000); fs.utimesSync(V, vieux, vieux); assert.equal((await d.etat()).etat, 'absente');
});

test("dictée : une installation ratée dit pourquoi et rend la place", async t => {
  const D = dossier(t), s = http.createServer((req, res) => res.writeHead(503).end()); await new Promise(r => s.listen(0, '127.0.0.1', r)); t.after(() => s.close());
  const urls = Object.values(VERSIONS).map(v => [v.fichiers[0], v.fichiers[0].url]); for (const [f] of urls) f.url = `http://127.0.0.1:${s.address().port}/`; t.after(() => { for (const [f, u] of urls) f.url = u; });
  const d = dictee(D), fin = d.installer(); assert.equal((await d.etat()).etat, 'telechargement'); assert.ok(fs.existsSync(path.join(D, 'dictee', 'installation.txt'))); await fin;
  const e = await d.etat(); assert.equal(e.etat, 'absente'); assert.match(e.erreur, /503/); assert.deepEqual(fs.readdirSync(path.join(D, 'dictee')), []);
});
