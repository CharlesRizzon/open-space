// Recherche dans les conversations de Claude, de Codex et d'Antigravity. Tourne à part du serveur, pour ne jamais ralentir le bureau.
// Les journaux pèsent des gigaoctets, surtout à cause des outils : on n'en garde que ce que l'utilisateur et l'agent se sont écrit, dans un index sur ce PC.
// L'index suit les journaux : il ne lit que ce qui a été ajouté, et oublie une conversation supprimée.
import fs from 'node:fs';
import path from 'node:path';
import { parentPort, workerData } from 'node:worker_threads';
import { DatabaseSync } from 'node:sqlite';
import { resumer } from './semaine.mjs';
import { conversations, traduire, LIEN } from './antigravity.mjs';
import { sansCollage, sansRappels } from './lire.mjs';

const { CLAUDE, CODEX, DONNEES } = workerData, VERSION = 1, BLOC = 4 * 1024 * 1024, LIGNE_MAX = 8 * 1024 * 1024;
const lister = d => { try { return fs.readdirSync(d, { withFileTypes: true }); } catch { return []; } };

let db; const FICHIER = path.join(DONNEES, 'recherche.sqlite');
function ouvrir() {
  fs.mkdirSync(DONNEES, { recursive: true }); db = new DatabaseSync(FICHIER); db.exec('PRAGMA journal_mode=WAL; PRAGMA synchronous=OFF; PRAGMA busy_timeout=3000');
  if (db.prepare('PRAGMA user_version').get().user_version !== VERSION) {
    db.exec(`DROP TABLE IF EXISTS journaux; DROP TABLE IF EXISTS messages; DROP TABLE IF EXISTS liens;
      CREATE TABLE journaux(id TEXT PRIMARY KEY, fichier TEXT, lu INTEGER, cwd TEXT, nom TEXT, maj INTEGER);
      CREATE VIRTUAL TABLE messages USING fts5(texte, id UNINDEXED, qui UNINDEXED, t UNINDEXED, tokenize='unicode61 remove_diacritics 2');
      CREATE TABLE liens(fichier TEXT PRIMARY KEY, mtime REAL, cli TEXT, titre TEXT);
      PRAGMA user_version=${VERSION}`);
  }
}
try { ouvrir(); } catch { try { db?.close(); } catch { /* déjà fermé */ } for (const s of ['', '-wal', '-shm']) fs.rmSync(FICHIER + s, { force: true }); ouvrir(); } // index abîmé : on le refait

// ---------- Quels journaux ----------
function journauxClaude() {
  const r = [], base = path.join(CLAUDE, 'projects');
  for (const d of lister(base)) if (d.isDirectory()) for (const f of lister(path.join(base, d.name))) if (f.isFile() && f.name.endsWith('.jsonl')) r.push({ id: 'claude:' + f.name.slice(0, -6), fichier: path.join(base, d.name, f.name) });
  return r;
}
function journauxCodex() { // sans les sous-agents ni le gardien
  const f = lister(CODEX).map(x => x.name).filter(n => /^state_\d+\.sqlite$/.test(n)).sort((a, b) => parseInt(b.slice(6)) - parseInt(a.slice(6)))[0]; if (!f) return [];
  const b = new DatabaseSync(path.join(CODEX, f), { readOnly: true });
  try { return b.prepare("SELECT * FROM threads WHERE source NOT LIKE '%subagent%' AND COALESCE(thread_source, '') <> 'guardian_review'").all().filter(t => t.rollout_path).map(t => ({ id: 'codex:' + t.id, fichier: t.rollout_path, cwd: t.cwd, nom: sansCollage(String(t.name || t.title || '')).replace(/<([\w-]+)>[\s\S]*?(<\/\1>|$)/g, '').replace(/\s+/g, ' ').trim().slice(0, 120) })); }
  finally { b.close(); }
}
const journauxAntigravity = () => conversations().filter(c => !c.chef).map(c => ({ id: 'antigravity:' + c.id, fichier: c.journal, cwd: c.cwd, nom: c.nom }));
// L'app Claude range chaque conversation sous un autre nom que celui du journal : c'est ce nom qui permet de l'ouvrir.
function lierClaude() {
  const bases = [process.env.APPDATA && path.join(process.env.APPDATA, 'Claude', 'claude-code-sessions'), ...(process.env.LOCALAPPDATA ? lister(path.join(process.env.LOCALAPPDATA, 'Claude-Data')).map(d => path.join(process.env.LOCALAPPDATA, 'Claude-Data', d.name, 'claude-code-sessions')) : [])].filter(Boolean);
  const vu = new Map(db.prepare('SELECT fichier, mtime FROM liens').all().map(l => [l.fichier, l.mtime])), poser = db.prepare('INSERT OR REPLACE INTO liens VALUES(?,?,?,?)');
  for (const b of bases) for (const u of lister(b)) for (const v of lister(path.join(b, u.name))) for (const f of lister(path.join(b, u.name, v.name))) {
    if (!/^local_[\w-]+\.json$/.test(f.name)) continue; const p = path.join(b, u.name, v.name, f.name);
    try { const m = fs.statSync(p).mtimeMs; if (vu.get(p) === m) continue; const j = JSON.parse(fs.readFileSync(p, 'utf8')); poser.run(p, m, String(j.cliSessionId || ''), String(j.title || '')); } catch { /* en cours d'écriture : au prochain passage */ }
  }
}

// ---------- Lecture d'un journal ----------
const a = (l, mot) => l.includes(mot);
function lireClaude(l, j) {
  if (l.length < 4000 && a(l, '"type":"custom-title"') || l.length < 4000 && a(l, '"type":"ai-title"')) { const e = JSON.parse(l.toString()); const n = e.customTitle || e.aiTitle; if (n && (e.customTitle || !j.nomSur)) { j.nom = n; j.nomSur = !!e.customTitle; } return null; }
  const moi = a(l, '"type":"user"') && !a(l, '"tool_use_id"'); if (!moi && !(a(l, '"type":"assistant"') && a(l, '"type":"text"'))) return null;
  const e = JSON.parse(l.toString()); if (e.cwd && !j.cwd) j.cwd = e.cwd; if (e.isMeta || e.isSidechain || e.isCompactSummary || e.origin?.kind === 'task-notification' || !/^(user|assistant)$/.test(e.type)) return null;
  const c = e.message?.content, t = typeof c === 'string' ? c : Array.isArray(c) ? c.filter(b => b.type === 'text').map(b => b.text).join('\n') : '';
  return { qui: e.type === 'user' ? 'toi' : 'agent', t: Date.parse(e.timestamp) || 0, texte: e.type === 'user' ? sansRappels(t) : sansCollage(t).trim() };
}
function lireCodex(l, j) {
  const tete = l.toString('latin1', 0, 400);
  if (tete.includes('"type":"task_started"')) { j.importe = tete.includes('"external-import'); return null; } // une conversation de Claude recopiée par Codex : déjà dans l'index
  if (j.importe || !tete.includes('"type":"message"') || !/"role":"(user|assistant)"/.test(tete)) return null;
  const e = JSON.parse(l.toString()), p = e.payload; if (p?.type !== 'message') return null; const moi = p.role === 'user'; let t = (p.content || []).map(c => c.text || '').join('\n');
  if (moi) { t = sansRappels(t); if (/^# AGENTS\.md/.test(t)) return null; } if (t.startsWith('[external_agent')) return null; // un outil de Claude, recopié
  return { qui: moi ? 'toi' : 'agent', t: Date.parse(e.timestamp) || 0, texte: sansCollage(t).trim() };
}

function lireAntigravity(l) {
  if (!a(l, '"type":"USER_INPUT"') && !(a(l, '"type":"PLANNER_RESPONSE"') && a(l, '"content":'))) return null;
  const [e] = traduire(JSON.parse(l.toString())), c = e.message?.content, moi = e.type === 'user'; if (!moi && e.type !== 'assistant' || moi && typeof c !== 'string') return null;
  return { qui: moi ? 'toi' : 'agent', t: Date.parse(e.timestamp) || 0, texte: moi ? sansRappels(c) : c.filter(b => b.type === 'text').map(b => b.text).join('\n').trim() };
}
const equipeDe = id => id.slice(0, id.indexOf(':'));

let etat = { fait: 0, total: 0, enCours: false, pret: false }, encore = false;
const souffler = () => new Promise(r => setImmediate(r));
async function indexer() {
  if (etat.enCours) { encore = true; return; } etat = { ...etat, fait: 0, total: 0, enCours: true };
  try {
    try { lierClaude(); } catch { /* les liens manqueront */ }
    let codex = null; try { codex = journauxCodex(); } catch { /* base occupée : on garde ce qu'on a */ }
    let agy = null; try { agy = journauxAntigravity(); } catch { /* pareil */ }
    const claude = journauxClaude(), liste = [...claude, ...(codex || []), ...(agy || [])], lus = { claude: claude.length, codex, antigravity: agy?.length }, ici = new Set(liste.map(x => x.id)), vus = new Map(db.prepare('SELECT * FROM journaux').all().map(x => [x.id, x]));
    for (const id of vus.keys()) if (!ici.has(id) && lus[equipeDe(id)]) oublier(id);
    const aLire = []; for (const x of liste) { try { const s = fs.statSync(x.fichier); x.taille = s.size; x.maj = s.mtimeMs; } catch { if (vus.has(x.id)) oublier(x.id); continue; } const v = vus.get(x.id); if (v && x.nom && x.nom !== v.nom) db.prepare('UPDATE journaux SET nom=? WHERE id=?').run(x.nom, x.id); if (!v || v.lu < x.taille || v.lu > x.taille) aLire.push([x, v]); }
    aLire.sort((p, q) => q[0].maj - p[0].maj); etat.total = aLire.length; // les plus récentes d'abord : on peut chercher avant la fin
    for (const [x, v] of aLire) { try { await lire(x, v); } catch { if (db.isTransaction) db.exec('ROLLBACK'); } etat.fait++; }
    etat.pret = true;
  } finally { etat.enCours = false; if (encore) { encore = false; indexer(); } }
}
function oublier(id) { db.prepare('DELETE FROM messages WHERE id=?').run(id); db.prepare('DELETE FROM journaux WHERE id=?').run(id); }
async function lire(x, v) {
  if (v && v.lu > x.taille) { oublier(x.id); v = null; } // journal réécrit
  const j = { cwd: x.cwd || v?.cwd || '', nom: x.nom || v?.nom || '', nomSur: !!v?.nom, importe: false }, analyser = { claude: lireClaude, codex: lireCodex, antigravity: lireAntigravity }[equipeDe(x.id)];
  const poser = db.prepare('INSERT INTO messages(texte, id, qui, t) VALUES(?,?,?,?)'), noter = db.prepare('INSERT OR REPLACE INTO journaux VALUES(?,?,?,?,?,?)');
  const fd = fs.openSync(x.fichier, 'r'); let lu = v?.lu || 0, maj = v?.maj || 0, reste = null, saute = false;
  try {
    for (let pos = lu; pos < x.taille;) {
      const b = Buffer.allocUnsafe(Math.min(BLOC, x.taille - pos)), n = fs.readSync(fd, b, 0, b.length, pos); if (!n) break; pos += n;
      let bloc = b.subarray(0, n), d = 0; if (saute) { const f = bloc.indexOf(10); if (f < 0) { lu = pos; continue; } d = f + 1; saute = false; } else if (reste) bloc = Buffer.concat([reste, bloc]); reste = null;
      db.exec('BEGIN');
      for (let f; (f = bloc.indexOf(10, d)) >= 0; d = f + 1) {
        if (f - d < 20 || f - d > LIGNE_MAX) continue; let m = null; try { m = analyser(bloc.subarray(d, f), j); } catch { /* ligne illisible */ }
        if (m?.texte) { poser.run(m.texte.slice(0, 30_000), x.id, m.qui, m.t); maj = Math.max(maj, m.t); }
      }
      if (d < bloc.length) { reste = Buffer.from(bloc.subarray(d)); if (reste.length > LIGNE_MAX) { reste = null; saute = true; } } // une image géante : on passe à la ligne suivante
      lu = pos - (reste?.length || 0); noter.run(x.id, x.fichier, saute ? pos : lu, j.cwd, j.nom, maj); db.exec('COMMIT'); await souffler();
    }
  } finally { fs.closeSync(fd); }
}

// ---------- Recherche ----------
const lienDe = (id, k) => id.startsWith('antigravity:') ? LIEN : id.startsWith('codex:') ? `codex://threads/${id.slice(6)}` : k ? `claude://claude.ai/epitaxy/${path.basename(k.fichier, '.json')}` : ''; // k : la ligne de « liens »
const JOUR = 864e5, DEBUT = '\u0001', FIN = '\u0002';
function chercher(q) {
  const mots = String(q).normalize('NFC').match(/[\p{L}\p{N}]+/gu)?.slice(0, 12) || []; if (!mots.length) return { mots: 0, resultats: [] };
  const phrase = lien => mots.map((m, i) => `"${m}"${m.length > 2 || i === mots.length - 1 ? '*' : ''}`).join(lien), sql = db.prepare(`SELECT id, qui, t, bm25(messages) AS note, snippet(messages, 0, '${DEBUT}', '${FIN}', '…', 30) AS extrait FROM messages WHERE messages MATCH ? ORDER BY note LIMIT 600`);
  let l = sql.all(phrase(' AND ')), large = false; if (!l.length && mots.length > 1) { l = sql.all(phrase(' OR ')); large = true; }
  const g = new Map(), now = Date.now();
  for (const m of l) { const note = m.note * (1 + 1 / (1 + Math.max(0, now - m.t) / JOUR / 14)), v = g.get(m.id); if (!v) g.set(m.id, { ...m, note, n: 1 }); else { v.n++; if (note < v.note) Object.assign(v, m, { note, n: v.n }); } } // à pertinence égale, le récent passe devant
  const fiche = db.prepare('SELECT * FROM journaux WHERE id=?'), lien = db.prepare("SELECT fichier, titre FROM liens WHERE cli=? ORDER BY mtime DESC LIMIT 1");
  return { mots: mots.length, large, resultats: [...g.values()].sort((x, y) => x.note - y.note).slice(0, 40).map(m => {
    const f = fiche.get(m.id) || {}, claude = m.id.startsWith('claude:'), k = claude ? lien.get(m.id.slice(7)) : null;
    return { id: m.id, equipe: equipeDe(m.id), nom: k?.titre || f.nom || 'Conversation sans titre', cwd: f.cwd || '', qui: m.qui, t: m.t, n: m.n, extrait: m.extrait.replace(/\*\*|`|^#+ /gm, '').replace(/\s+/g, ' '), lien: lienDe(m.id, k) };
  }) };
}
// ---------- Semaine ----------
// Les conversations actives entre deux dates : temps des agents, demandes et pannes (semaine.mjs).
function semaine({ de, a }) {
  const fiche = db.prepare('SELECT * FROM journaux WHERE id=?'), lien = db.prepare('SELECT fichier, titre FROM liens WHERE cli=? ORDER BY mtime DESC LIMIT 1');
  return { conversations: resumer(db.prepare('SELECT id, qui, t, substr(texte, 1, 200) AS texte FROM messages WHERE t >= ? AND t < ? ORDER BY id, t, rowid').all(de, a)).filter(c => c.demandes || c.temps).map(c => {
    const f = fiche.get(c.id) || {}, claude = c.id.startsWith('claude:'), k = claude ? lien.get(c.id.slice(7)) : null;
    return { ...c, equipe: equipeDe(c.id), nom: k?.titre || f.nom || 'Conversation sans titre', cwd: f.cwd || '', lien: lienDe(c.id, k) };
  }) };
}
parentPort.on('message', ({ n, type, q }) => {
  if (type === 'indexer') { indexer(); return; }
  let r; try { r = type === 'chercher' ? chercher(q) : type === 'semaine' ? semaine(q) : {}; } catch (e) { r = { mots: 0, resultats: [], conversations: [], erreur: e.message }; }
  parentPort.postMessage({ n, ...r, etat: { ...etat } });
});
