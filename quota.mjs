// Les quotas de Claude et de Codex : ce qu'il reste, quand ça repart, et si le rythme tient jusque-là.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';

const MIN = 60_000, JOUR = 24 * 60 * MIN;
const RELEVE = 10 * MIN;  // Claude : un relevé toutes les dix minutes, fenêtre affichée
const DELAI = 30_000;     // au-delà, la commande est bloquée
const BAS = 15, MOYEN = 35, RYTHME = 50; // % restants : rouge, orange, et seuil sous lequel on parle du rythme

const borne = n => Math.max(0, Math.min(100, Math.round(n)));

// ---------- Codex ----------
// Codex note son quota à chaque réponse.
export function quotaCodex(r, t) {
  if (!r || r.limit_id && r.limit_id !== 'codex') return null;
  const f = [r.primary, r.secondary].filter(x => x && Number.isFinite(x.used_percent) && x.resets_at).map(x => ({ nom: '', minutes: x.window_minutes || 0, reste: borne(100 - x.used_percent), fin: x.resets_at * 1000 }));
  return f.length ? { t, f } : null;
}

// ---------- Claude ----------
// Claude n'écrit pas de quota à jour sur le disque. Son programme le donne si on le lui demande (`get_usage`, ce que montre `/usage`).
// Aucun message n'est envoyé : ni conversation créée, ni quota consommé. Open Space ne lit pas la connexion, c'est le programme de Claude qui s'en sert.
export function quotaClaude(r, t) {
  const f = (r?.rate_limits?.limits || []).filter(x => Number.isFinite(x?.percent) && Date.parse(x.resets_at)).map(x => ({ nom: String(x.scope?.model?.display_name || '').slice(0, 20), minutes: x.group === 'weekly' ? 10080 : x.kind === 'session' || x.group === 'session' ? 300 : 0, reste: borne(100 - x.percent), fin: Date.parse(x.resets_at) }));
  return f.length ? { t, f } : null;
}
let demande = null, demandeA = 0;
export const estReleve = pid => !!demande && demande.pid === pid; // ce programme n'est pas un agent
export function releverClaude(dossier, recu, now = Date.now()) { // dossier : celui de Claude
  if (demande || now - demandeA < RELEVE) return; demandeA = now;
  if (!fs.existsSync(path.join(dossier, '.credentials.json'))) return; // Claude Code n'est pas connecté : rien à demander
  const local = path.join(os.homedir(), '.local', 'bin', 'claude.exe'), env = Object.fromEntries(Object.entries(process.env).filter(([k]) => k === 'CLAUDE_CONFIG_DIR' || !/^(claude|anthropic)/i.test(k))); // lancé depuis une session Claude, il se croirait dedans
  const p = demande = spawn(fs.existsSync(local) ? local : 'claude.exe', ['-p', '--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose', '--no-session-persistence', '--setting-sources', '', '--tools', '', '--strict-mcp-config'], { env, cwd: os.tmpdir(), windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] });
  const fin = () => { clearTimeout(garde); if (demande === p) demande = null; }, garde = setTimeout(() => p.kill(), DELAI); let reste = '';
  p.on('error', fin).on('close', fin); p.stdin.on('error', () => {});
  p.stdout.setEncoding('utf8').on('data', d => {
    const l = (reste + d).split('\n'); reste = l.pop();
    for (const x of l) { let m; try { m = JSON.parse(x); } catch { continue; } if (m.type !== 'control_response') continue; const q = quotaClaude(m.response?.response, Date.now()); if (q) recu(q); p.stdin.end(); }
  });
  p.stdin.write(JSON.stringify({ type: 'control_request', request_id: 'quota', request: { subtype: 'get_usage' } }) + '\n');
}

// ---------- Ce que la page affiche ----------
export function quotas({ claude, codex }, now) {
  return [['claude', claude], ['codex', codex]].flatMap(([equipe, q]) => (Array.isArray(q?.f) ? q.f : []).filter(x => now - x.fin < 30 * JOUR).map(x => {
    const base = { equipe, nom: x.nom || '', minutes: x.minutes, t: q.t };
    if (x.fin <= now) return { ...base, reste: 100, fin: 0, repartie: x.fin, temps: null, vide: 0, niveau: '' }; // reparti à zéro depuis le dernier relevé
    const duree = x.minutes * MIN, passe = q.t - (x.fin - duree), pris = 100 - x.reste;
    const epuise = duree && passe >= duree / 10 && pris ? x.fin - duree + passe * 100 / pris : 0; // au rythme moyen depuis le début de la période
    const vide = x.reste <= RYTHME && epuise && epuise < x.fin ? Math.round(epuise / MIN) * MIN : 0;
    return { ...base, reste: x.reste, fin: x.fin, temps: duree ? borne((x.fin - now) / duree * 100) : null, vide, niveau: x.reste <= BAS ? vide || !x.reste ? 'bas' : 'moyen' : vide && x.reste <= MOYEN ? 'moyen' : '' };
  }));
}
