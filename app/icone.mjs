// Fabrique icone.ico à partir de icone.html (le robot dessiné par dessin.js), via Edge sans fenêtre.
import { execFileSync } from 'node:child_process'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
const profil = fs.mkdtempSync(path.join(os.tmpdir(), 'icone-'));
const dom = execFileSync('C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', ['--headless=new', `--user-data-dir=${profil}`, '--dump-dom', new URL('icone.html', import.meta.url).href], { encoding: 'utf8', maxBuffer: 1e8, stdio: ['ignore', 'pipe', 'ignore'] });
const im = [...dom.matchAll(/^(?:.*>)?(\d+) data:image\/png;base64,([A-Za-z0-9+/=]+)/gm)].map(m => [+m[1], Buffer.from(m[2], 'base64')]);
if (im.length !== 6) throw new Error(`${im.length} images au lieu de 6`);
const tete = Buffer.alloc(6 + 16 * im.length); tete.writeUInt16LE(1, 2); tete.writeUInt16LE(im.length, 4);
let o = tete.length; im.forEach(([n, d], i) => { const p = 6 + i * 16; tete[p] = tete[p + 1] = n % 256; tete.writeUInt16LE(1, p + 4); tete.writeUInt16LE(32, p + 6); tete.writeUInt32LE(d.length, p + 8); tete.writeUInt32LE(o, p + 12); o += d.length; });
fs.writeFileSync(new URL('icone.ico', import.meta.url), Buffer.concat([tete, ...im.map(q => q[1])]));
if (process.argv[2]) for (const [n, d] of im) fs.writeFileSync(path.join(process.argv[2], `icone-${n}.png`), d);
