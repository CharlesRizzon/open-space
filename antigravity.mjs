// Antigravity, l'app d'agents de Google : ses conversations, lues sur le disque, sans jamais y écrire.
// Chaque ligne de son journal est traduite dans la forme de ceux de Claude : le suivi, la fiche, les fichiers partagés, les photos et la recherche la lisent alors sans rien savoir d'Antigravity.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

export const FAUX = !!process.env.BUREAU_ANTIGRAVITY; // un dossier d'essai
export const RACINE = process.env.BUREAU_ANTIGRAVITY || path.join(os.homedir(), '.gemini', 'antigravity');
export const LIEN = 'antigravity://focus'; // il n'existe pas de lien vers une conversation : celui-ci amène l'app devant, sans changer ce qu'elle affiche
const ID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
export const journalDe = id => ID.test(id) ? path.join(RACINE, 'brain', id, '.system_generated', 'logs', 'transcript_full.jsonl') : '';
export const fabriques = id => path.join(RACINE, 'brain', id); // les images et documents qu'il a produits hors du projet
export const present = () => fs.existsSync(path.join(RACINE, 'conversation_summaries.db'));

// ---------- Traduire son journal ----------
const ETAPES = { done: 'completed', completed: 'completed', in_progress: 'in_progress' };
function outil(nom, a = {}) { // [nom, réglages] à la façon de Claude ; null : rien à montrer
  if (nom === 'run_command') return ['PowerShell', { command: String(a.CommandLine || ''), description: a.toolSummary, demeure: a.IsDaemon === true || undefined }];
  if (nom === 'read_file') return ['Read', { file_path: a.Path }];
  if (nom === 'edit_file') return ['Edit', { file_path: a.Path, edits: (Array.isArray(a.Edits) ? a.Edits : []).map(x => ({ old_string: String(x?.Target ?? ''), new_string: String(x?.Replacement ?? '') })) }];
  if (nom === 'write_file') return ['Write', { file_path: a.Path, content: typeof a.Content === 'string' ? a.Content : undefined }];
  if (nom === 'search_web') return ['WebSearch', { query: a.query }];
  if (nom === 'call_mcp_tool') return [`mcp__${a.ServerName}__${a.ToolName}`, a.Arguments && typeof a.Arguments === 'object' ? a.Arguments : {}];
  if (nom === 'update_steps') return ['mcp__ccd_turn__update_plan', { items: (Array.isArray(a.steps) ? a.steps : []).map(x => ({ content: x?.title, status: ETAPES[x?.status] || 'pending' })) }];
  if (/^(update_focus|manage_task)$/.test(nom)) return null;
  if (/subagent/.test(nom)) return ['Agent', { description: a.toolSummary }];
  if (/^(grep|find|list|search)/.test(nom)) return ['Grep', a];
  return [nom, a];
}
const sansHeures = s => String(s || '').replace(/^Created At: .*\n(?:Completed At: .*\n)?/, '');
const demande = s => { const t = String(s || ''), m = t.match(/<USER_REQUEST>\n?([\s\S]*?)\n?<\/USER_REQUEST>/); return (m ? m[1] : t).replace(/<voice_instructions>[\s\S]*?<\/voice_instructions>/g, '').trim(); }; // sans les consignes que l'app ajoute
export function traduire(e, cwd = '') { // une ligne de son journal -> une ou deux lignes de Claude
  const base = { timestamp: e.created_at, cwd }, resultat = (id, x, plus = {}) => ({ ...base, type: 'user', ...plus, message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, ...x }] } });
  if (e.type === 'USER_INPUT') return [{ ...base, type: 'user', message: { role: 'user', content: demande(e.content) } }];
  if (e.type === 'PLANNER_RESPONSE') {
    const appels = Array.isArray(e.tool_calls) ? e.tool_calls : [], content = [];
    if (e.thinking && !e.content && !appels.length) content.push({ type: 'thinking' }); if (e.content) content.push({ type: 'text', text: String(e.content) });
    appels.forEach((a, i) => { const o = outil(a.name, a.args); if (o) content.push({ type: 'tool_use', id: String(e.step_index + 1 + i), name: o[0], input: o[1] }); }); // le résultat de son énième outil est le énième pas suivant
    const r = [{ ...base, type: 'assistant', message: { role: 'assistant', model: e.model || '', stop_reason: appels.length ? 'tool_use' : 'end_turn', usage: { input_tokens: e.input_tokens, cache_read_input_tokens: e.cache_read_tokens, output_tokens: e.output_tokens }, content } }];
    for (const a of appels) if (a.name === 'manage_task' && a.args?.Action === 'kill') r.push(resultat('arret', { content: '' }, { isMeta: true, toolUseResult: { task_type: 'commande', task_id: a.args.TaskId } })); // il n'attend plus cette commande
    return r;
  }
  if (e.type === 'GENERIC') {
    const s = sansHeures(e.content), fond = e.status === 'RUNNING' && s.match(/task id: (\S+)/)?.[1], rate = e.exit_code > 0;
    return [resultat(String(e.step_index), { is_error: rate || e.status === 'ERROR' || undefined, content: rate ? `Exit code ${e.exit_code}\n${s}` : s }, { toolUseResult: fond ? { backgroundTaskId: fond } : /^Created file\b/.test(s) ? { type: 'create' } : {} })];
  }
  if (e.type === 'SYSTEM_MESSAGE') { // une commande laissée en arrière-plan a fini
    const m = String(e.content || '').match(/Task id "([^"]+?task-(\d+))" (\w+)/); if (!m) return [{ ...base, type: 'system' }]; const code = String(e.content).match(/Command exited with code (\d+)/)?.[1];
    return [{ ...base, type: 'user', origin: { kind: 'task-notification' }, message: { role: 'user', content: `<task-notification><task-id>${m[1]}</task-id><tool-use-id>${m[2]}</tool-use-id><status>${m[3] === 'finished' ? 'completed' : 'killed'}</status>${code ? `(exit code ${code})` : ''}</task-notification>` } }];
  }
  return [{ ...base, type: 'system' }]; // un nouvel essai après une panne du serveur, par exemple
}

// ---------- Ses conversations ----------
const local = u => { try { return fileURLToPath(u, { windows: true }); } catch { return ''; } };
const dossier = l => { const d = (Array.isArray(l) ? l : []).map(local).find(Boolean) || ''; return /[\\/]\.gemini[\\/]/i.test(d) ? '' : d; }; // sans projet, il travaille dans son propre dossier
const lire = (fichier, f) => { const b = new DatabaseSync(fichier, { readOnly: true }); try { return f(b); } finally { b.close(); } }; // refermée aussitôt : rien ne gêne Antigravity
const quand = s => Date.parse(String(s || '').replace(' ', 'T').replace(/(\.\d{3})\d*/, '$1')) || 0;
export function conversations() { // { id, nom, cwd, maj, pose : l'app la dit au repos, fond : un travail tourne derrière, chef, journal }
  if (!present()) return [];
  const l = lire(path.join(RACINE, 'conversation_summaries.db'), b => b.prepare('SELECT conversation_id, title, preview, workspace_uris, status, not_fully_idle, killed, parent_conversation_id, last_modified_time FROM conversation_summaries').all()).filter(c => ID.test(c.conversation_id)).map(c => {
    let u = []; try { u = JSON.parse(c.workspace_uris); } catch { /* sans dossier */ }
    return { id: c.conversation_id, nom: c.title || c.preview || '', cwd: dossier(u), maj: quand(c.last_modified_time), pose: !!c.killed || !/RUNNING|BUSY|CANCELING/.test(c.status), fond: !!c.not_fully_idle && !c.killed, chef: c.parent_conversation_id || '', journal: journalDe(c.conversation_id) };
  });
  const vus = new Set(l.map(c => c.id)); let noms = []; try { noms = fs.readdirSync(path.join(RACINE, 'conversations')); } catch { /* aucune */ }
  for (const n of noms) { // toute neuve : pas encore dans le sommaire
    const id = n.slice(0, -3); if (!n.endsWith('.db') || !ID.test(id) || vus.has(id)) continue;
    try { const maj = fs.statSync(journalDe(id)).mtimeMs, d = lire(path.join(RACINE, 'conversations', n), b => b.prepare('SELECT data FROM trajectory_metadata_blob').get()?.data), u = d && Buffer.from(d).toString('latin1').match(/file:\/\/\/[\w%:/.-]+/)?.[0]; l.push({ id, nom: '', cwd: dossier(u ? [u] : []), maj, pose: false, fond: false, chef: '', journal: journalDe(id) }); } catch { /* pas encore écrite */ }
  }
  return l;
}
// Ce que le journal ne dit pas : il attend un accord ou une réponse, ou une panne l'a arrêté.
const ATTEND = 9, ERREUR = 17; // l'état et la sorte d'un pas, dans sa base
export function dernierPas(id) {
  try {
    const l = lire(path.join(RACINE, 'conversations', `${id}.db`), b => b.prepare('SELECT step_type, status, CASE WHEN step_type = ? THEN step_payload END AS texte FROM steps ORDER BY idx DESC LIMIT 12').all(ERREUR));
    const erreur = l[0]?.step_type === ERREUR ? message(l[0].texte) : ''; return { attend: l.some(p => p.status === ATTEND), erreur };
  } catch { return { attend: false, erreur: '' }; }
}
function* phrases(b) { // les textes d'un message protobuf, dans l'ordre
  const nombre = () => { let n = 0, p = 1, o; do { o = b[i++]; n += (o & 127) * p; p *= 128; } while (o > 127 && i < b.length); return n; };
  let i = 0; while (i < b.length) {
    const sorte = nombre() & 7; if (sorte === 0) nombre(); else if (sorte === 1) i += 8; else if (sorte === 5) i += 4; else if (sorte !== 2) return; else {
      const n = nombre(), x = b.subarray(i, i += n); if (i > b.length) return; const t = x.toString('utf8'); if (/^[^\x00-\x08\x0e-\x1f\ufffd]{20,}$/.test(t) && / /.test(t)) yield t; else yield* phrases(x);
    }
  }
}
function message(b) { // la panne, en clair ; si la première phrase ne dit rien, la suivante donne la raison
  const [un, deux] = phrases(Buffer.from(b || [])); return (/terminated due to error/i.test(un) && deux || un || 'Antigravity a rencontré une erreur.').split('\n')[0].replace(/^[A-Z_]+ \(code \d+\): /, '');
}

// ---------- Ses projets ----------
export function projets() { // [{ id, dossier }] ; une conversation neuve s'ouvre dans un projet par son numéro
  const d = path.join(RACINE, '..', 'config', 'projects'); let noms = []; try { noms = fs.readdirSync(d).filter(n => n.endsWith('.json')); } catch { return []; }
  return noms.flatMap(n => { try { const j = JSON.parse(fs.readFileSync(path.join(d, n), 'utf8')); return ID.test(j.id) ? (j.projectResources?.resources || []).map(r => local(Object.values(r || {}).map(x => x?.folderUri).find(Boolean))).filter(Boolean).map(dossier => ({ id: j.id, dossier })) : []; } catch { return []; } });
}
