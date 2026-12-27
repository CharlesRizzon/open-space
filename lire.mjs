// « Lire » : ta dernière demande et la réponse entière de l'agent, prises à la fin de son journal. Lecture seule.
import fs from 'node:fs';
import { traduire } from './antigravity.mjs';

export const sansCollage = s => s.replace(/<\/?pasted_content[^>]*>/g, ' '); // le texte collé compte, pas ses balises
export const sansRappels = s => { const t = sansCollage(String(s || '')).replace(/<([a-z][\w-]*)>[\s\S]*?<\/\1>/g, ' ').trim(); return t.startsWith('This session is being continued from a previous conversation') ? '' : t; }; // ni les rappels de l'app, ni ses résumés automatiques
const enTexte = c => typeof c === 'string' ? c : Array.isArray(c) ? c.filter(b => typeof b.text === 'string').map(b => b.text).join('\n') : '';
const demandeDe = s => { const c = s.match(/<command-name>([^<]+)<\/command-name>/); return c ? `${c[1]} ${s.match(/<command-args>([^<]*)/)?.[1] || ''}`.trim() : sansRappels(s); }; // « /revue » : la commande, sans ce qu'elle contient

// Une question posée par un outil n'est pas dans son message : on l'ajoute, avec ses choix. Un plan à valider aussi.
function questionDe(i) {
  if (typeof i === 'string') try { i = JSON.parse(i); } catch { return ''; }
  if (typeof i?.plan === 'string') return i.plan;
  return (Array.isArray(i?.questions) ? i.questions : []).map(q => [`**${String(q.question || '').trim()}**`, ...(Array.isArray(q.options) ? q.options : []).map(o => `- ${o.label}${o.description ? ` : ${o.description}` : ''}`)].join('\n')).join('\n\n');
}
const POSE = /^(?:AskUserQuestion|ExitPlanMode)$|request_user_input/;

function suivre(r, e, codex) { // r : { demande, texte, t, question, trouve }
  const t = Date.parse(e.timestamp) || r.t, neuve = (s, c) => { const d = demandeDe(s) || (Array.isArray(c) && c.some(b => /image/.test(b.type)) ? 'Une image' : ''); Object.assign(r, { demande: d || r.demande, texte: '', t, question: null, suite: false, trouve: r.trouve || !!d }); }; // un message de l'app seule relance l'agent, mais ta demande reste la tienne
  if (codex) {
    const p = e.payload || {};
    if (p.type === 'message' && p.role === 'user') { const s = enTexte(p.content); if (sansRappels(s) && !/^\s*# AGENTS\.md/.test(s)) neuve(s); }
    else if (p.type === 'message' && p.role === 'assistant') { const s = enTexte(p.content); if (s.trim()) Object.assign(r, { texte: s, t }); }
    else if (p.type === 'function_call' && POSE.test(p.name)) r.question = { id: p.call_id, texte: questionDe(p.arguments) };
    else if (/_call_output$/.test(p.type) && p.call_id === r.question?.id) r.question = null;
    return;
  }
  const c = e.message?.content; if (e.isSidechain || e.isMeta || e.isCompactSummary || e.origin?.kind === 'task-notification') return;
  if (e.type === 'assistant') for (const b of Array.isArray(c) ? c : []) {
    if (b.type === 'tool_use') { r.suite = false; if (POSE.test(b.name)) r.question = { id: b.id, texte: questionDe(b.input) }; }
    else if (b.type === 'text' && b.text?.trim()) { r.texte = r.suite ? `${r.texte}\n\n${b.text}` : b.text; r.t = t; r.suite = true; } // coupée en deux sans outil entre les deux : c'est la même réponse
  } else if (e.type === 'user') {
    const rendus = Array.isArray(c) ? c.filter(b => b.type === 'tool_result') : []; if (rendus.length) { if (rendus.some(b => b.tool_use_id === r.question?.id)) r.question = null; return; }
    const s = enTexte(c); if (!/^\[Request interrupted/.test(s)) neuve(s, c);
  }
}

// On remonte depuis la fin, jusqu'à la dernière demande.
const PAS = [512 * 1024, 8 * 1024 * 1024, 64 * 1024 * 1024];
export function derniereReponse(fichier, equipe) {
  let fd; try {
    fd = fs.openSync(fichier, 'r'); const { size } = fs.fstatSync(fd); let r;
    for (const n of PAS) {
      const de = Math.max(0, size - n), b = Buffer.alloc(size - de); fs.readSync(fd, b, 0, b.length, de); r = { demande: '', texte: '', t: 0, question: null, suite: false, trouve: false };
      for (let d = de ? b.indexOf(10) + 1 : 0, f; (f = b.indexOf(10, d)) >= 0; d = f + 1) { let e; try { e = JSON.parse(b.toString('utf8', d, f)); } catch { continue; } for (const x of equipe === 'antigravity' ? traduire(e) : [e]) suivre(r, x, equipe === 'codex'); }
      if (r.trouve || !de) break;
    }
    return { demande: r.demande, texte: [sansCollage(r.texte).trim(), r.question?.texte].filter(Boolean).join('\n\n'), t: r.t };
  } catch { return null; } finally { if (fd !== undefined) fs.closeSync(fd); }
}
