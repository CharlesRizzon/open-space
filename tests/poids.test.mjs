// La pièce rend sa mémoire : une image remplacée ne reste pas dans la carte graphique jusqu'au prochain ramassage, qui peut tarder.
// Toutes les images créées par la page sont retenues ici : seul un rendu explicite fait baisser leur poids, jamais le hasard du ramassage.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as dormir } from 'node:timers/promises';
import { ouvrirEdge } from './navigateur.mjs';

const D = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'open-space-poids-'))), ici = path.join(import.meta.dirname, '..'), types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png' };
const serveur = http.createServer((q, r) => { const u = decodeURIComponent(new URL(q.url, 'http://x').pathname), f = path.join(ici, u === '/' ? 'index.html' : u); if (!f.startsWith(ici) || !fs.existsSync(f)) { r.statusCode = 404; return r.end(); } r.setHeader('content-type', types[path.extname(f)] || 'application/octet-stream'); fs.createReadStream(f).pipe(r); });
let p;
test.before(async () => { await new Promise(r => serveur.listen(0, '127.0.0.1', r)); p = await ouvrirEdge(path.join(D, 'edge')); await p.envoyer('Page.addScriptToEvaluateOnNewDocument', { source: `{ const faire = Document.prototype.createElement, toutes = []; Document.prototype.createElement = function (n, ...a) { const c = faire.call(this, n, ...a); if (String(n).toLowerCase() === 'canvas') toutes.push(c); return c; }; window.poids = () => toutes.reduce((s, c) => s + c.width * c.height * 4, 0) / 1048576; window.faites = () => toutes.length; }` }); });
test.after(async () => { await p?.fermer(); serveur.closeAllConnections(); serveur.close(); fs.rmSync(D, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 }); });

const taille = (width, height) => p.envoyer('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1.5, mobile: false });
for (const theme of ['geek', 'station', 'office']) test(`${theme} : redessinée, la pièce ne garde pas ses anciennes images`, { timeout: 90_000 }, async () => {
  await taille(1500, 860); await p.aller(`http://127.0.0.1:${serveur.address().port}/?demo&theme=${theme}`); await p.voir('!!fond && !tr && images.size > 20', theme); await dormir(1500);
  const depart = await p.evaluer('poids()'), releves = {}, noter = async quoi => { await dormir(400); releves[quoi] = Math.round(await p.evaluer('poids()')); };
  for (let i = 0; i < 12; i++) { await p.evaluer(`LUM = { ...LUM, jour: ${i / 12}, cle: 'essai${i}' }; dimensionner(); 0`); await dormir(120); } await noter('lumière');
  for (let i = 0; i < 12; i++) { await taille(1500 - i * 10, 860 - i * 5); await dormir(120); } await taille(1500, 860); await noter('fenêtre');
  for (let i = 0; i < 12; i++) { await p.evaluer(`zoomer(${i % 2 ? 1 / 1.35 : 1.35}); 0`); await dormir(500); } await p.evaluer('recentrer(); 0'); await dormir(1200); await noter('zoom');
  for (let i = 0; i < 3; i++) { await p.evaluer(`{ const d = demo(), l = d.agents.filter((a, i) => ${i % 2 === 0} ? i < 3 : true); d.agents = l; placer([]); calme = 0; placer(aLeurPoste(l, d.taches)); } 0`); await p.voir('!tr', 'la pièce a changé', 10_000); } await noter('agents');
  p.sain(theme); console.log(theme, 'Mo au départ', Math.round(depart), 'puis', JSON.stringify(releves));
  for (const [quoi, mo] of Object.entries(releves)) assert.ok(mo < depart * 2.2 + 25, `${quoi} : ${mo} Mo retenus, contre ${Math.round(depart)} au départ`);
});
test('un changement de taille ne redessine la pièce qu’une fois', { timeout: 30_000 }, async () => {
  await taille(1500, 860); await p.aller(`http://127.0.0.1:${serveur.address().port}/?demo&theme=geek`); await p.voir('!!fond && !tr', 'geek'); await dormir(500);
  await p.evaluer('{ const f = decor; window.decors = 0; decor = () => { if (!eteinte) decors++; return f(); }; } 0'); await taille(1400, 800); await dormir(600); assert.equal(await p.evaluer('decors'), 1); p.sain('taille');
});
