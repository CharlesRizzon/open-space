// Les photos et vidéos qu'une conversation a manipulées : celles que ses outils et ses messages citent, si elles existent encore sur le disque.
// Rien n'est lu tant que la page ne le demande pas ; ensuite, seulement ce qui s'est ajouté au journal.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { randomUUID } from 'node:crypto';
import { traduire } from './antigravity.mjs';

const MAX = 60;                 // on ne montre que les plus récentes
const LISTE = 12;               // un résultat qui cite plus de fichiers que ça est une liste de dossier, pas un travail
const BLOC = 4 * 1024 * 1024, LIGNE_MAX = 512 * 1024; // au-delà, la ligne contient une image encodée : son chemin est déjà dans l'appel de l'outil
const TYPES = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif', avif: 'image/avif', bmp: 'image/bmp', svg: 'image/svg+xml', mp4: 'video/mp4', m4v: 'video/mp4', webm: 'video/webm', mov: 'video/quicktime', mkv: 'video/x-matroska', avi: '', psd: '', tif: '', tiff: '', heic: '', tga: '', exr: '' }; // '' : la page ne sait pas l'afficher
const VIDEO = /^(mp4|m4v|webm|mov|mkv|avi)$/, EXT = Object.keys(TYPES).join('|');
const CAPTURE = /^mcp-.*-blob-\d+/; // ce que l'agent a vu dans son navigateur : montré après les vrais fichiers
const extension = f => path.win32.extname(f).slice(1).toLowerCase();

// ---------- Trouver les chemins dans un texte ----------
const DEBUT = '(?<![\\w\\\\.])(?:[a-z]:|\\\\[a-z](?=\\\\))\\\\';
const MOTIFS = [
  new RegExp(`"([^"\\r\\n]{1,300}?\\.(?:${EXT}))"|'([^'\\r\\n]{1,300}?\\.(?:${EXT}))'|\`([^\`\\r\\n]{1,300}?\\.(?:${EXT}))\``, 'gi'), // entre guillemets
  new RegExp(`(${DEBUT}[^"'\`<>|*?:;,\\r\\n]{0,300}?\\.(?:${EXT}))(?![\\w.])`, 'gi'), // chemin complet, espaces compris
  new RegExp(`([^\\s"'\`<>|*?;,()=\\[\\]{}]{1,300}?\\.(?:${EXT}))(?![\\w.])`, 'gi'), // un mot
];
export function cites(texte, cwd = '') { // chemins complets possibles ; ceux qui n'existent pas seront écartés plus tard
  let t = String(texte); if (!new RegExp(`\\.(?:${EXT})(?![\\w])`, 'i').test(t)) return [];
  t = t.replace(/file:\/{2,3}[^\s"'`<>)]+/gi, u => { try { return decodeURIComponent(u.replace(/^file:\/+/i, '')); } catch { return u; } }).replace(/(?<=[<("'`])\/(?=[a-z]:\/)/gi, '');
  t = t.replace(/\\ /g, ' ').replace(/(?<!:)[\\/]+/g, '\\').replace(/(?<=\b[a-z]:)[\\/]+/gi, '\\');
  const vars = new Map([['home', os.homedir()], ['env:userprofile', os.homedir()], ['temp', os.tmpdir()], ['env:temp', os.tmpdir()]]);
  const remplir = s => s.replace(/\$\{?((?:env:)?\w+)\}?/gi, (m, n) => vars.get(n.toLowerCase()) ?? m);
  for (const m of t.matchAll(/(?:^|[\s;&(])\$?(\w+)\s?=\s?(?:"([^"\r\n]*)"|'([^'\r\n]*)'|([^\s;&"']+))/g)) vars.set(m[1].toLowerCase(), remplir(m[2] ?? m[3] ?? m[4])); // D="C:\x" puis $D\photo.png
  t = remplir(t);
  const complet = (s, base) => {
    s = s.trim().replace(/^~(?=\\)/, os.homedir()).replace(/^\\tmp(?=\\)/i, os.tmpdir()).replace(/^\\([a-z])(?=\\)/i, '$1:').replace(/^[a-z](?=:)/, l => l.toUpperCase());
    if (/^[a-z]:\\/i.test(s)) return path.win32.normalize(s);
    return s.startsWith('\\') || /[:$%]/.test(s) || !/^[a-z]:\\/i.test(base) ? '' : path.win32.join(base, s); // jamais un chemin réseau : le lire enverrait des identifiants
  };
  const bases = [cwd && path.win32.normalize(cwd)]; // le dossier de départ, puis ceux où la commande se place
  for (const m of t.matchAll(/(?:^|[\s;&(])(?:cd|pushd|Set-Location)\s+(?:-LiteralPath\s+|-Path\s+)?(?:"([^"\r\n]+)"|'([^'\r\n]+)'|([^\s;&|)]+))/gi)) { const d = complet(m[1] ?? m[2] ?? m[3], bases.at(-1)); if (d && bases.length < 6) bases.push(d); }
  const r = new Set(); for (const motif of MOTIFS) for (const m of t.matchAll(motif)) for (const b of bases) { const c = complet(m[1] ?? m[2] ?? m[3], b); if (c) r.add(c); }
  return [...r];
}

// ---------- Lire un journal ----------
const textes = v => typeof v === 'string' ? [v] : v && typeof v === 'object' ? Object.values(v).flatMap(textes) : [];
const MUETS = /^(Agent|Task|Workflow|TodoWrite|Grep|Glob|ToolSearch|AskUserQuestion)$|update_plan$|start_session$/; // ils parlent de fichiers sans y toucher
function lireLigne(e, codex, note) { // note(texte, dossier, sûr) ; sûr : cité par l'agent lui-même, pas dans le résultat d'une commande
  if (codex) {
    const i = e.payload?.item || {}, cwd = String(i.cwd || '').replace(/^file:\/+/, ''); let d = cwd; try { d = decodeURIComponent(cwd); } catch { /* tel quel */ }
    if (i.type === 'ImageView') note(`"${i.path}"`, '', true);
    else if (i.type === 'CommandExecution') { note([].concat(i.command || []).at(-1), d, true); note(i.aggregated_output || i.stdout || '', d, false); }
    else if (i.type === 'FileChange') for (const f of Array.isArray(i.changes) ? i.changes.map(c => c?.path) : Object.keys(i.changes || {})) note(`"${f}"`, '', true);
    else if (i.type === 'AgentMessage') note(textes(i.content).join('\n'), '', true);
    return;
  }
  if (!Array.isArray(e.message?.content)) return;
  for (const b of e.message.content) {
    if (e.type === 'assistant' && b.type === 'text') note(b.text, e.cwd, true);
    else if (b.type === 'tool_use' && !MUETS.test(b.name)) { const f = b.input?.file_path || b.input?.notebook_path; note(f ? `"${f}"` : textes(b.input).map(s => /^[^"\r\n]{1,300}$/.test(s) ? `"${s}"\n${s}` : s).join('\n'), e.cwd, true); }
    else if (b.type === 'tool_result') note(typeof b.content === 'string' ? b.content : (b.content || []).map(c => c.text || '').join('\n'), e.cwd, false);
  }
}
const journaux = new Map(); // journal -> { lu, debut, vus : clé -> { f, t, sur }, tour }
async function lireJournal({ fichier, codex, agy, cwd: depart }) { // agy, depart : un journal d'Antigravity, et le dossier de sa conversation
  let v = journaux.get(fichier); if (!v) { if (journaux.size > 300) journaux.clear(); journaux.set(fichier, v = { lu: 0, debut: 0, vus: new Map(), tour: Promise.resolve() }); }
  const suite = async () => {
    let h; try {
      h = await fs.promises.open(fichier, 'r'); const { size } = await h.stat(); if (size < v.lu) { v.lu = 0; v.debut = 0; v.vus.clear(); v.saute = false; }
      const b = v.lu < size ? Buffer.allocUnsafe(Math.min(BLOC, size - v.lu)) : null;
      while (v.lu < size) {
        const { bytesRead: n } = await h.read(b, 0, Math.min(b.length, size - v.lu), v.lu); if (!n) break; const fin = b.lastIndexOf(10, n - 1) + 1;
        if (!fin) { if (n < BLOC) break; v.saute = true; v.lu += n; continue; } // une ligne plus longue que le bloc
        for (let d = 0, f; d < fin; d = f + 1) {
          f = b.indexOf(10, d); if (v.saute) { v.saute = false; continue; } if (f - d > LIGNE_MAX) continue;
          const l = b.toString('utf8', d, f); if (v.debut && !agy && !(codex ? l.includes('"item_completed"') : /"(tool_use|tool_result|text)"/.test(l))) continue;
          let e; try { e = JSON.parse(l); if (agy) e = traduire(e, depart)[0]; } catch { continue; } const t = Date.parse(e.timestamp) || 0; v.debut ||= t;
          try { lireLigne(e, codex, (texte, cwd, sur) => {
            const c = cites(texte, cwd); if (!sur && new Set(c.map(f => path.win32.basename(f).toLowerCase())).size > LISTE) return;
            for (const f of c) { const k = f.toLowerCase(), a = v.vus.get(k); v.vus.delete(k); v.vus.set(k, { f: a?.f || f, t: Math.max(t, a?.t || 0), sur: sur || !!a?.sur }); } // la dernière citée passe à la fin
          }); } catch { /* ligne inattendue */ }
        }
        v.lu += fin; if (v.lu + (n - fin) >= size) break; // la dernière ligne n'est pas finie
      }
      while (v.vus.size > 3000) v.vus.delete(v.vus.keys().next().value);
    } catch { /* journal disparu */ } finally { await h?.close(); }
  };
  await (v.tour = v.tour.then(suite)); return v;
}

// ---------- Ce que voit la page ----------
const connus = new Map(), cles = new Map(); // clé tirée au hasard -> chemin, et l'inverse : la page ne peut demander que ce qu'on lui a montré
function cle(f) { const k = f.toLowerCase(); let c = cles.get(k); if (!c) { if (cles.size > 5000) { cles.clear(); connus.clear(); } cles.set(k, c = randomUUID()); connus.set(c, f); } return c; }
// sources : { journaux : [{ fichier, codex, agy, cwd }], dossiers : images fabriquées par Codex ou Antigravity }
export async function medias({ journaux: l, dossiers = [] }) {
  const vus = new Map(), ajoute = (f, t, sur, debut) => { const k = f.toLowerCase(), a = vus.get(k); if (!a) vus.set(k, { f, t, sur, debut }); else { a.t = Math.max(a.t, t); a.sur ||= sur; a.debut = Math.min(a.debut, debut); } };
  for (const j of l) { const v = await lireJournal(j); for (const x of v.vus.values()) ajoute(x.f, x.t, x.sur, v.debut); }
  for (const d of dossiers) try { for (const n of await fs.promises.readdir(d)) if (extension(n) in TYPES) { const f = path.join(d, n); ajoute(f, (await fs.promises.stat(f)).mtimeMs, true, 0); } } catch { /* rien de fabriqué */ }
  const r = []; let total = 0;
  const capture = x => CAPTURE.test(path.win32.basename(x.f));
  for (const x of [...vus.values()].sort((a, b) => capture(a) - capture(b) || b.t - a.t)) {
    let s; try { s = await fs.promises.stat(x.f); } catch { continue; } if (!s.isFile() || !s.size || !x.sur && s.mtimeMs < x.debut) continue; // vu dans un résultat : seulement s'il date de la conversation
    if (++total > MAX) continue; const e = extension(x.f);
    r.push({ cle: cle(x.f), nom: capture(x) ? 'Capture du navigateur' : path.win32.basename(x.f), dossier: path.win32.dirname(x.f), type: VIDEO.test(e) ? 'video' : 'image', ext: e, visible: !!TYPES[e], v: Math.round(s.mtimeMs), taille: s.size });
  }
  return { medias: r, total };
}
export const cheminDe = c => connus.get(String(c)) || '';

// Envoie le fichier, en entier ou par morceaux : une vidéo en a besoin pour avancer et reculer.
export function servir(c, req, res, entetes = {}) {
  const f = cheminDe(c), type = f && TYPES[extension(f)]; if (!type) { res.writeHead(404, entetes).end(); return; }
  fs.stat(f, (err, s) => {
    if (err || !s.isFile()) { res.writeHead(404, entetes).end(); return; }
    const h = { ...entetes, 'Content-Type': type, 'Accept-Ranges': 'bytes', 'Cache-Control': 'private, max-age=3600', 'Content-Security-Policy': "sandbox; default-src 'none'; style-src 'unsafe-inline'", 'Cross-Origin-Resource-Policy': 'same-origin' }; // un SVG ne peut rien exécuter
    const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || ''); let a = 0, b = s.size - 1;
    if (m && (m[1] || m[2])) {
      if (m[1]) { a = +m[1]; if (m[2]) b = Math.min(b, +m[2]); } else a = Math.max(0, s.size - +m[2]);
      if (a > b) { res.writeHead(416, { ...h, 'Content-Range': `bytes */${s.size}` }).end(); return; } h['Content-Range'] = `bytes ${a}-${b}/${s.size}`;
    }
    if (!s.size) { res.writeHead(200, { ...h, 'Content-Length': 0 }).end(); return; }
    const flux = fs.createReadStream(f, { start: a, end: b }); flux.on('error', () => res.destroy()); res.on('close', () => flux.destroy());
    flux.on('open', () => { res.writeHead(h['Content-Range'] ? 206 : 200, { ...h, 'Content-Length': b - a + 1 }); flux.pipe(res); });
  });
}
