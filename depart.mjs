// « Démarrer tout de suite » : l'agent part en arrière-plan, sans ouvrir son app. Personne ne peut lui donner d'accord : il ne modifie que le dossier du projet, et le reste est refusé.
// Il survit à la fermeture d'Open Space. Sa conversation se reprend ensuite dans son app.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';

export const FAUX = process.env.BUREAU_FAUX_AGENT || ''; // pour les essais : un script lancé à la place de Claude et de Codex
const OUBLI = 7 * 24 * 3600_000, PAQUETS = 'HKCU\\Software\\Classes\\Local Settings\\Software\\Microsoft\\Windows\\CurrentVersion\\AppModel\\Repository\\Packages';
const enVie = new Set(); // ceux que ce moteur a lancés et qui tournent

// ---------- Les programmes ----------
const dansPath = nom => (process.env.PATH || '').split(path.delimiter).map(d => d && path.join(d, nom)).find(f => f && fs.existsSync(f)) || '';
function chercherClaude() { const local = path.join(os.homedir(), '.local', 'bin', 'claude.exe'); return fs.existsSync(local) ? local : dansPath('claude.exe'); }
function chercherCodex() { // celui de l'app installée, le même que le sien ; son dossier change de nom à chaque version
  const r = spawnSync('reg', ['query', PAQUETS], { windowsHide: true, encoding: 'utf8', timeout: 3000 }), noms = (r.stdout || '').match(/OpenAI\.Codex_[\w.]+?__\w+/g) || [];
  return noms.map(n => path.join(process.env.ProgramFiles || 'C:\\Program Files', 'WindowsApps', n, 'app', 'resources', 'codex.exe')).filter(f => fs.existsSync(f)).at(-1) || dansPath('codex.exe');
}
let vus = { t: 0, claude: '', codex: '' };
export function programmes({ CLAUDE, CODEX }) { // equipe -> chemin, ou '' s'il manque ou n'est pas connecté
  if (FAUX) return { claude: process.execPath, codex: process.execPath };
  if (Date.now() - vus.t > 10 * 60_000 || vus.codex && !fs.existsSync(vus.codex)) vus = { t: Date.now(), claude: chercherClaude(), codex: chercherCodex() };
  return { claude: fs.existsSync(path.join(CLAUDE, '.credentials.json')) ? vus.claude : '', codex: fs.existsSync(path.join(CODEX, 'auth.json')) ? vus.codex : '' };
}

// ---------- Les limites ----------
// Claude : les modifications du dossier passent, et ce qui demanderait un accord est refusé. Ses réglages habituels, dont les commandes déjà autorisées, restent valables.
// Codex : son bac à sable n'écrit que dans le dossier, sans le dossier temporaire qu'il ouvre d'habitude. Ses serveurs MCP et ses extensions agissent hors du bac à sable : ils sont coupés.
export function reglages(equipe, { id, nom, config = '' }) {
  if (equipe === 'claude') return ['-p', '--session-id', id, `--name=${nom}`, '--permission-mode', 'acceptEdits', '--permission-prompts', 'none'];
  return ['exec', '-s', 'workspace-write', '--skip-git-repo-check', '-c', 'approval_policy="never"', ...sansOutils(config), '-'];
}
export function sansOutils(config) { // ni serveurs MCP, ni extensions, ni dossier en plus ; sert aussi à repondre.mjs
  const mcp = [...new Set([...config.matchAll(/^\s*\[mcp_servers\.([\w-]+|"[^"\r\n]+")/gm)].map(m => m[1]))];
  const c = ['sandbox_workspace_write.writable_roots=[]', 'sandbox_workspace_write.exclude_tmpdir_env_var=true', 'sandbox_workspace_write.exclude_slash_tmp=true', ...mcp.map(n => `mcp_servers.${n}.enabled=false`)];
  return [...['plugins', 'apps', 'browser_use', 'computer_use'].flatMap(f => ['--disable', f]), ...c.flatMap(x => ['-c', x])];
}
// Lancé depuis une session Claude ou Codex, il se croirait dedans.
export const environnement = () => Object.fromEntries(Object.entries(process.env).filter(([k]) => /^(CLAUDE_CONFIG_DIR|CODEX_HOME)$/i.test(k) || !/^(claude|anthropic|codex|bureau_)|^(NODE_TEST_CONTEXT|NODE_OPTIONS|PORT)$/i.test(k)));

// ---------- Départ, suivi, arrêt ----------
// l : { id, t, pid, nom, projet, equipe, dossier, sortie, etat }. etat : cours, fini ou arrete. id : celui de l'agent ; Codex choisit le sien, connu dès sa première ligne.
export function demarrer({ equipe, dossier, texte, nom, projet }, { CLAUDE, CODEX, DONNEES }) {
  const exe = programmes({ CLAUDE, CODEX })[equipe]; if (!exe || !dossier || !texte || !fs.existsSync(dossier)) return null;
  const n = randomUUID(), ici = path.join(DONNEES, 'departs'), sortie = path.join(ici, n + '.log'); let config = '', fd;
  try { config = fs.readFileSync(path.join(CODEX, 'config.toml'), 'utf8'); } catch { /* réglages d'origine */ }
  try {
    fs.mkdirSync(ici, { recursive: true }); for (const f of fs.readdirSync(ici)) try { const x = path.join(ici, f); if (Date.now() - fs.statSync(x).mtimeMs > OUBLI) fs.rmSync(x); } catch { /* encore ouvert */ }
    fd = fs.openSync(sortie, 'w'); const args = reglages(equipe, { id: n, nom, config });
    const p = spawn(exe, FAUX ? [FAUX, equipe, ...args] : args, { cwd: dossier, env: environnement(), detached: true, windowsHide: true, stdio: ['pipe', fd, fd] }); // un fichier, pas un tuyau : il continue si Open Space se ferme
    const l = { id: `${equipe}:${n}`, t: Date.now(), pid: p.pid || 0, nom, projet, equipe, dossier, sortie, etat: 'cours' };
    enVie.add(l); const fin = () => { enVie.delete(l); if (l.etat === 'cours') l.etat = 'fini'; };
    p.on('error', e => { try { fs.appendFileSync(sortie, e.message); } catch { /* tant pis */ } fin(); }).on('exit', fin); p.stdin.on('error', () => {}); p.stdin.end(texte); p.unref(); return l;
  } catch { return null; } finally { if (fd !== undefined) fs.closeSync(fd); }
}
const lire = l => { try { return fs.readFileSync(l.sortie, 'utf8'); } catch { return ''; } };
export function suivre(l, tourne) { // tourne(pid) : le programme est-il toujours là ? Après un redémarrage d'Open Space, seul moyen de le savoir
  if (l.equipe === 'codex' && !l.connu) { const m = lire(l).match(/^session id: ([\da-f-]{36})\s*$/m); if (m) { l.id = 'codex:' + m[1]; l.connu = true; } }
  if (l.etat === 'cours' && !enVie.has(l) && !tourne(l.pid)) l.etat = 'fini';
}
export function arreter(l) {
  if (l?.etat !== 'cours' || !l.pid) return false; l.etat = 'arrete'; // d'abord : sa fin n'est pas une panne
  spawnSync('taskkill', ['/PID', String(l.pid), '/T', '/F'], { windowsHide: true, timeout: 5000 }); return true;
}
export function panne(l) { // il n'a rien pu dire : la dernière ligne de sa sortie explique souvent pourquoi
  const t = lire(l).replace(/\x1b\[[\d;?]*[A-Za-z]/g, '').split(/\r?\n/).map(x => x.trim()).filter(Boolean); return t.findLast(x => /error|erreur|limit|login|denied/i.test(x)) || t.at(-1) || "L'agent n'a pas pu démarrer.";
}
export const lienDe = l => l.equipe === 'codex' ? l.connu ? `codex://threads/${l.id.slice(6)}` : '' : `claude://resume?session=${l.id.slice(7)}`;
