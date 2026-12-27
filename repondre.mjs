// « Répondre » : ta réponse part dans la conversation de l'agent, sans ouvrir son app. S'il veut dépasser ses limites, il demande ton accord sur sa carte.
// L'agent vit avec Open Space, qui lui transmet tes accords : fermer l'app l'arrête. Codex déjà ouvert ailleurs reçoit la réponse par sa file ; Claude, jamais, car les deux copies divergeraient (serveur.mjs le vérifie).
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';
import { court } from './annonces.mjs';
import { FAUX, environnement, sansOutils } from './depart.mjs';

const DELAI = 60_000, TITRE = 110, DETAIL = 60_000;
const enCours = new Map(); // id -> { l, p, accords }
let numero = Date.now(); // celui d'un accord : jamais le même, même après un redémarrage
export const enVie = l => enCours.get(l.id)?.l === l;
process.on('exit', () => { for (const { p } of enCours.values()) if (p.pid) spawnSync('taskkill', ['/PID', String(p.pid), '/T', '/F'], { windowsHide: true, timeout: 5000 }); });

// ---------- Limites ----------
// Claude garde le mode de la conversation, « plan » compris. Codex garde son bac à sable. Sans limites dans l'app, ils en retrouvent ici : ce qui dépasse le dossier passe par un accord.
export const modeClaude = m => ({ default: 'manual', manual: 'manual', acceptEdits: 'acceptEdits', auto: 'auto', plan: 'plan', dontAsk: 'dontAsk', bypassPermissions: 'acceptEdits' })[m] || 'manual';
export const bacCodex = politique => /"access":"write"|workspace-write|danger-full-access|"type":"disabled"/.test(politique || '') ? 'workspace-write' : 'read-only';
export function enTeteClaude(journal) { // { cwd : celui du début, où la conversation est rangée ; mode : le dernier choisi }
  let fd; try {
    fd = fs.openSync(journal, 'r'); const { size } = fs.fstatSync(fd), lire = (n, de) => { const b = Buffer.alloc(Math.min(n, size)); return b.toString('utf8', 0, fs.readSync(fd, b, 0, b.length, de)); };
    const cwd = lire(1 << 20, 0).match(/"cwd":("(?:[^"\\]|\\.)*")/)?.[1], fin = lire(8 << 20, Math.max(0, size - (8 << 20)));
    return { cwd: cwd ? JSON.parse(cwd) : '', mode: modeClaude([...fin.matchAll(/^\{.*?"permissionMode":"(\w+)"/gm)].at(-1)?.[1]) };
  } catch { return { cwd: '', mode: 'manual' }; } finally { if (fd !== undefined) fs.closeSync(fd); }
}

// ---------- Accords ----------
// titre : ce que montre la carte. entier : tout y est, on peut accepter sans ouvrir le détail.
const coupe = s => s.length > DETAIL ? `${s.slice(0, DETAIL)}\n\n[${(s.length - DETAIL).toLocaleString('fr')} caractères de plus, non montrés]` : s;
const pourLancer = (commande, nue, notes = []) => { const n = nue.trim(), t = `Ton accord pour lancer : ${n}`; return { titre: court(t, TITRE), entier: n === commande.trim() && !/\s*\n\s*/.test(n) && t.length <= TITRE && !notes.some(Boolean), detail: coupe([commande, ...notes.filter(Boolean)].join('\n\n')) }; };
export function demandeClaude(outil, i = {}) {
  const f = i.file_path || i.notebook_path, nom = f && path.win32.basename(f);
  if (/^(Bash|PowerShell)$/.test(outil) && typeof i.command === 'string') return pourLancer(i.command, i.command, [i.run_in_background && 'En arrière-plan.', i.dangerouslyDisableSandbox && 'Sans bac à sable.']);
  if (outil === 'ExitPlanMode') return { titre: 'Ton accord pour exécuter son plan', entier: false, detail: coupe(String(i.plan || 'Le plan est dans son dernier message.')) };
  if (outil === 'Write' && f) return { titre: court(`Ton accord pour écrire ${nom}`, TITRE), entier: false, detail: coupe(`${f}\n\n${i.content ?? ''}`) };
  if (outil === 'Edit' && f) return { titre: court(`Ton accord pour modifier ${nom}`, TITRE), entier: false, detail: coupe(`${f}${i.replace_all ? '\nPartout dans le fichier' : ''}\n\n${String(i.old_string ?? '').split('\n').map(l => '- ' + l).join('\n')}\n${String(i.new_string ?? '').split('\n').map(l => '+ ' + l).join('\n')}`) };
  return { titre: court(`Ton accord pour utiliser ${outil.replace(/^mcp__/, '').replaceAll('__', ' : ')}`, TITRE), entier: false, detail: coupe(JSON.stringify(i, null, 2)) };
}
export function demandeCodex(methode, p = {}, objet) { // objet : ce que Codex a annoncé juste avant, avec les changements
  if (methode === 'item/fileChange/requestApproval') { const l = objet?.changes || []; return { titre: court(l.length ? `Ton accord pour modifier ${l.map(c => path.win32.basename(c.path)).join(', ')}` : 'Ton accord pour modifier des fichiers', TITRE), entier: false, detail: coupe([p.reason, p.grantRoot && `Tout le dossier : ${p.grantRoot}`, ...l.map(c => `${c.path}\n${c.diff}`)].filter(Boolean).join('\n\n')) }; }
  if (methode === 'item/permissions/requestApproval') return { titre: 'Ton accord pour dépasser ses limites', entier: false, detail: coupe([p.reason, JSON.stringify(p.permissions, null, 2)].filter(Boolean).join('\n\n')) };
  if (!p.command) return { titre: court(`Ton accord pour se connecter à ${p.networkApprovalContext?.host || 'Internet'}`, TITRE), entier: false, detail: coupe([p.reason, JSON.stringify(p.networkApprovalContext || {}, null, 2)].filter(Boolean).join('\n\n')) };
  const nue = p.command.replace(/^"?[^"]*?\b(?:powershell|pwsh|cmd|bash)(?:\.exe)?"?\s+(?:-NoProfile\s+)?(?:-Command|-lc|\/c)\s+/i, '').replace(/^(["'])([\s\S]*)\1$/, '$2'), droits = p.additionalPermissions && `Droits en plus : ${JSON.stringify(p.additionalPermissions, null, 2)}`;
  const d = pourLancer(p.command, nue, [p.reason && `Raison : ${p.reason}`, p.networkApprovalContext && `Réseau : ${p.networkApprovalContext.host}`, droits]); return { ...d, entier: !droits && !p.networkApprovalContext && !/\n/.test(nue) && `Ton accord pour lancer : ${nue.trim()}`.length <= TITRE }; // le programme qui la lance n'apprend rien
}
export function accordDe(id, detail = false) { const a = enCours.get(id)?.accords[0]; return a && { cle: a.cle, t: a.t, titre: a.titre, entier: a.entier, ...(detail ? { detail: a.detail } : {}) }; }
export function trancher(id, cle, oui) { // la clé est celle que tu as vue : une autre demande a pu prendre sa place
  const c = enCours.get(id), a = c?.accords[0]; if (!a || a.cle !== cle) return false; c.accords.shift(); a.rendre(oui); return true;
}

// ---------- Envoi ----------
// l : la même forme que dans depart.mjs, avec reponse, texte (gardé tant qu'il n'est pas arrivé), echec : pourquoi il n'est pas arrivé ou s'est arrêté. etat « file » : chez Codex, dans sa file.
export function envoyer({ id, nom, projet, equipe, dossier, lien, texte, mode, config = '' }, { exe, DONNEES }) {
  if (!exe || enCours.has(id)) return null; const sortie = path.join(DONNEES, 'departs', randomUUID() + '.log'), l = { id, t: Date.now(), pid: 0, nom, projet, equipe, dossier, lien, sortie, etat: 'cours', connu: true, reponse: true, texte };
  const args = equipe === 'claude' ? ['-p', '--resume', id.slice(7), '--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose', '--permission-mode', mode, '--permission-prompts', 'host', '--permission-prompt-tool', 'stdio', '--disallowedTools', 'AskUserQuestion'] // il pose ses questions dans son message, où « Répondre » les attend
    : ['app-server', ...sansOutils(config)];
  let p; try { fs.mkdirSync(path.dirname(sortie), { recursive: true }); p = spawn(exe, FAUX ? [FAUX, equipe, ...args] : args, { cwd: dossier, env: environnement(), windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] }); } catch { return null; }
  const c = { l, p, accords: [] }; l.pid = p.pid || 0; enCours.set(id, c); let erreurs = '', reste = '', ferme = false;
  const dire = o => p.stdin.write(JSON.stringify(o) + '\n'), demander = (d, rendre, ref) => c.accords.push({ ...d, cle: ++numero, t: Date.now(), rendre, ref }), finir = () => { p.stdin.end(); if (equipe === 'codex') setTimeout(() => p.kill(), 10_000).unref(); }; // Claude finit d'abord ce qu'il a laissé tourner
  const recu = (equipe === 'claude' ? parlerClaude : parlerCodex)({ l, c, dire, demander, finir, mode });
  p.stdin.on('error', () => {}); p.stderr.setEncoding('utf8').on('data', d => { erreurs = (erreurs + d).slice(-4000); });
  p.stdout.setEncoding('utf8').on('data', d => { const x = (reste + d).split('\n'); reste = x.pop(); for (const s of x) { let m; try { m = JSON.parse(s); } catch { continue; } try { recu(m); } catch (e) { console.error('répondre', e); } } });
  const fin = e => {
    if (ferme) return; ferme = true; if (enCours.get(id) === c) enCours.delete(id); if (l.etat !== 'cours') return; l.etat = 'fini';
    if (l.texte && !l.echec) { const x = `${erreurs}\n${e?.message || ''}`.replace(/\x1b\[[\d;?]*[A-Za-z]/g, '').split(/\r?\n/).map(s => s.trim()).filter(Boolean); l.echec = `Ta réponse n'est pas partie : ${court(x.findLast(s => /error|erreur|limit|login|denied|not found/i.test(s)) || x.at(-1) || "l'agent s'est fermé sans rien dire", 180)}`; }
  };
  p.on('error', fin).on('close', () => fin()); return l;
}

function parlerClaude({ l, c, dire, demander, finir }) {
  dire({ type: 'user', message: { role: 'user', content: l.texte } });
  return m => {
    if (m.type === 'assistant') delete l.texte; // il l'a lue
    else if (m.type === 'control_request' && m.request?.subtype === 'can_use_tool') { const { tool_name, input } = m.request; demander(demandeClaude(tool_name, input), oui => dire({ type: 'control_response', response: { subtype: 'success', request_id: m.request_id, response: oui ? { behavior: 'allow', updatedInput: input } : { behavior: 'deny', message: "Refusé par l'utilisateur." } } }), m.request_id); }
    else if (m.type === 'control_cancel_request') c.accords = c.accords.filter(a => a.ref !== m.request_id);
    else if (m.type === 'result') { if (l.texte && m.subtype !== 'success') l.echec = `Ta réponse n'est pas partie : ${court(m.errors?.join(' ') || m.result || m.subtype, 180)}`; else delete l.texte; finir(); }
  };
}

function parlerCodex({ l, c, dire, demander, finir, mode }) {
  const threadId = l.id.slice(6), attente = new Map(), objets = new Map(); let n = 0, tours = 0;
  const appeler = (method, params) => new Promise((ok, non) => { const id = ++n, garde = setTimeout(() => { attente.delete(id); non(new Error('Codex ne répond pas')); }, DELAI); attente.set(id, { ok, non, garde }); dire({ id, method, params }); });
  const input = [{ type: 'text', text: l.texte, text_elements: [] }];
  (async () => {
    await appeler('initialize', { clientInfo: { name: 'open-space', title: 'Open Space', version: '1' }, capabilities: { experimentalApi: true } }); dire({ method: 'initialized' });
    try { await appeler('thread/resume', { threadId, sandbox: mode, approvalPolicy: 'on-request', approvalsReviewer: 'user', excludeTurns: true }); }
    catch (e) { if (!/active writer/i.test(e.message)) throw e; await appeler('thread/queue/add', { threadId, clientUserMessageId: randomUUID(), input }); l.etat = 'file'; delete l.texte; finir(); return; } // ouverte ailleurs : elle partira de là-bas
    await appeler('turn/start', { threadId, input }); delete l.texte;
  })().catch(e => { l.echec = `Ta réponse n'est pas partie : ${court(e.message, 180)}`; finir(); });
  return m => {
    if (m.id !== undefined && !m.method) { const a = attente.get(m.id); if (!a) return; attente.delete(m.id); clearTimeout(a.garde); m.error ? a.non(new Error(m.error.message)) : a.ok(m.result); return; }
    const p = m.params || {};
    if (m.id !== undefined) {
      const rendre = result => dire({ id: m.id, result });
      if (/^item\/(commandExecution|fileChange)\/requestApproval$/.test(m.method)) demander(demandeCodex(m.method, p, objets.get(p.itemId)), oui => rendre({ decision: oui ? 'accept' : 'decline' }), m.id);
      else if (m.method === 'item/permissions/requestApproval') demander(demandeCodex(m.method, p), oui => rendre({ permissions: oui ? p.permissions : {}, scope: 'turn' }), m.id);
      else if (m.method === 'mcpServer/elicitation/request') rendre({ action: 'decline', content: null, _meta: null });
      else dire({ id: m.id, error: { code: -32601, message: 'Impossible depuis Open Space.' } });
      return;
    }
    if (m.method === 'serverRequest/resolved') c.accords = c.accords.filter(a => a.ref !== p.requestId);
    if (p.threadId !== threadId) return; // un sous-agent
    if (m.method === 'item/started' && p.item?.type === 'fileChange') objets.set(p.item.id, p.item);
    else if (m.method === 'turn/started') tours++;
    else if (m.method === 'turn/completed') { if (p.turn?.status === 'failed') l.echec = court(p.turn.error?.message || "Codex s'est arrêté sur une erreur.", 220); const t = tours; setTimeout(() => { if (t === tours) finir(); }, 1500); } // un objectif en cours peut relancer un tour aussitôt
  };
}
