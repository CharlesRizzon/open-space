// Les photos et vidéos d'une conversation : lesquelles on retient, et ce que la page peut lire.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { cites, medias, servir } from '../medias.mjs';

const D = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'open space-medias-'))); let n = 0;
test.after(() => fs.rmSync(D, { recursive: true, force: true }));
const T = Date.now() - 60_000, ici = (...p) => path.join(D, ...p), fichier = (nom, age = 0) => { const f = ici(nom); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, 'contenu ' + nom); if (age) { const t = new Date(T - age); fs.utimesSync(f, t, t); } return f; };
const e = (type, content, s = 0) => ({ type, timestamp: new Date(T + s * 1000).toISOString(), cwd: D, message: { content } }), outil = (name, input, s) => e('assistant', [{ type: 'tool_use', name, input }], s), resultat = (content, s) => e('user', [{ type: 'tool_result', content }], s);
const ligne = l => l.map(x => JSON.stringify(x) + '\n').join(''), journal = (...l) => { const f = ici(`${++n}.jsonl`); fs.writeFileSync(f, ligne(l)); return f; };
const noms = async (f, codex) => (await medias({ journaux: [{ fichier: f, codex }] })).medias.map(m => m.nom);

test('les chemins sont reconnus sous toutes leurs écritures', () => {
  const a = (t, attendu, cwd = 'C:\\p') => assert.ok(cites(t, cwd).includes(attendu), `${t} -> ${cites(t, cwd)}`);
  a('cp "D:\\Mes Images\\a b.png" x', 'D:\\Mes Images\\a b.png'); a('ffmpeg -i /d/film/x.mp4', 'D:\\film\\x.mp4'); a('![vue](</D:/Jeux/ma vue.png>)', 'D:\\Jeux\\ma vue.png'); a('"file:///D:/Mes%20Jeux/a.png"', 'D:\\Mes Jeux\\a.png');
  a('S="D:/x y"; magick $S/a.png b.jpg', 'D:\\x y\\a.png'); a('S="D:/x y"; magick $S/a.png b.jpg', 'C:\\p\\b.jpg'); a('cd D:/film && ffmpeg -i in.mov', 'D:\\film\\in.mov'); a('cat /c/Open\\ Space/i.webp', 'C:\\Open Space\\i.webp');
});
test('ni adresse web, ni chemin réseau, ni motif', () => {
  const tous = ['curl https://site.fr/a.png', 'type \\\\serveur\\partage\\a.png', 'cat "//serveur/partage/a.png"', 'ls *.png'].flatMap(t => cites(t, 'C:\\p'));
  assert.ok(tous.every(f => /^C:\\p\\|^[A-Z]:\\/i.test(f)), String(tous)); assert.ok(!tous.some(f => f.startsWith('\\'))); assert.deepEqual(cites('rien ici', 'C:\\p'), []);
});
test('Claude : on garde ce qui existe et que l\'agent a touché, le plus récent d\'abord', async () => {
  const lue = fichier('lue.png', 9e6); fichier('neuve.png'); fichier('vieille.png', 9e6); fichier('logo.svg', 9e6); fichier('film.mp4'); fichier('mcp-Claude_Browser-blob-1-a.png');
  const f = journal(outil('Read', { file_path: lue }), outil('Bash', { command: 'python rendu.py' }, 1), resultat('neuve.png vieille.png disparue.png', 2), outil('Write', { file_path: ici('page.html'), content: '<img src="logo.svg">' }, 3), outil('Bash', { command: `cp a "${D}\\film.mp4"` }, 4), resultat(`vu ${ici('mcp-Claude_Browser-blob-1-a.png')}`, 5));
  assert.deepEqual(await noms(f), ['film.mp4', 'neuve.png', 'lue.png', 'Capture du navigateur']);
  fichier('suite.jpg'); fs.appendFileSync(f, ligne([outil('SendUserFile', { files: ['suite.jpg'] }, 9)])); assert.equal((await noms(f))[0], 'suite.jpg', 'la suite du journal est lue');
  fs.rmSync(ici('film.mp4')); assert.ok(!(await noms(f)).includes('film.mp4'));
});
test('une liste de dossier ne compte pas', async () => {
  const l = Array.from({ length: 20 }, (_, i) => path.basename(fichier(`img${i}.png`))); assert.deepEqual(await noms(journal(outil('Bash', { command: 'ls' }), resultat(l.join('\n'), 1))), []);
});
test('Codex : images regardées, commandes, messages et images fabriquées', async () => {
  const x = (item, s) => ({ type: 'event_msg', timestamp: new Date(T + s * 1000).toISOString(), payload: { type: 'item_completed', item } }), url = f => 'file:///' + f.replace(/\\/g, '/').replace(/ /g, '%20');
  const vue = fichier('vue.png', 9e6), dite = fichier('dite.png', 9e6); fichier('sous/rendu.webm'); fichier('fabrique/exec-1.png');
  const f = journal(x({ type: 'ImageView', path: url(vue) }, 1), x({ type: 'CommandExecution', command: ['pwsh', '-Command', 'ffmpeg -i a sous/rendu.webm'], cwd: url(D) }, 2), x({ type: 'AgentMessage', content: [{ type: 'Text', text: `Voici [la vue](</${dite.replace(/\\/g, '/')}>)` }] }, 3));
  assert.deepEqual(await noms(f, true), ['dite.png', 'rendu.webm', 'vue.png']); assert.ok((await medias({ journaux: [{ fichier: f, codex: true }], dossiers: [ici('fabrique')] })).medias.some(m => m.nom === 'exec-1.png'));
});
test('la page ne lit que ce qu\'on lui a montré, en entier ou par morceaux', async () => {
  const f = fichier('a.mp4'), s = http.createServer((q, r) => servir(new URL(q.url, 'http://x').searchParams.get('cle'), q, r)); await new Promise(r => s.listen(0, '127.0.0.1', r));
  const lire = (cle, range) => fetch(`http://127.0.0.1:${s.address().port}/?cle=${encodeURIComponent(cle)}`, { headers: range ? { Range: range } : {} });
  try {
    const { medias: [m] } = await medias({ journaux: [{ fichier: journal(outil('Read', { file_path: f })) }] }); let r = await lire(m.cle); assert.equal(r.status, 200); assert.equal(r.headers.get('content-type'), 'video/mp4'); assert.equal(await r.text(), 'contenu a.mp4');
    r = await lire(m.cle, 'bytes=8-'); assert.equal(r.status, 206); assert.equal(r.headers.get('content-range'), 'bytes 8-12/13'); assert.equal(await r.text(), 'a.mp4'); r = await lire(m.cle, 'bytes=-3'); assert.equal(await r.text(), 'mp4');
    assert.equal((await lire(m.cle, 'bytes=99-')).status, 416); assert.equal((await lire(f)).status, 404); assert.equal((await lire('')).status, 404);
  } finally { s.close(); s.closeAllConnections(); }
});
