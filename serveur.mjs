// Bureau des agents : petit serveur local, sans dépendance, en lecture seule sur ces traces.
// Il lit les traces que Claude, Codex et Antigravity laissent sur le disque et les expose à la page.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { Worker } from 'node:worker_threads';
import { memoires, fiche, travailDe } from './memoire.mjs';
import * as A from './antigravity.mjs';
import * as W from './travail.mjs';
import * as C from './conso.mjs';
import { detective } from './lieu.mjs';
import * as Q from './quota.mjs';
import * as M from './medias.mjs';
import * as B from './bilan.mjs';
import * as R from './relance.mjs';
import * as D from './depart.mjs';
import * as P from './repondre.mjs';
import { releverGit, etatsGit, commitsDe } from './git.mjs';
import { suivreAttente, attendu, patiente } from './attente.mjs';
import { bornes, parProjet } from './semaine.mjs';
import { court, extrait, demandeEnAttendant, annonceur, phrase, TITRES } from './annonces.mjs';
import { derniereReponse } from './lire.mjs';
import { dictee } from './dictee.mjs';
import { miseAJour, comparer as comparerVersions, PAGE as PAGE_MAJ } from './maj.mjs';

const APP = process.env.BUREAU_APP === '1'; // lancé par l'app Windows : port libre, et arrêt avec elle
const PORT = APP ? 0 : Number(process.env.PORT) || 4848;
const ICI = path.dirname(fileURLToPath(import.meta.url));
const DONNEES = process.env.BUREAU_DONNEES || path.join(process.env.LOCALAPPDATA || os.tmpdir(), 'LeBureau'); // BUREAU_DONNEES : pour essayer sans toucher aux vrais réglages
const CLAUDE = process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude');
const CODEX = process.env.CODEX_HOME || path.join(os.homedir(), '.codex');

const MIN = 60_000;
const DEPART_FINI = 5 * MIN;        // fini, et rien ne te demande de t'en occuper (sous-conversation, « Plus tard ») : il part plus tôt
const SALON = 9;                    // les agents qui ont fini restent en zone AFK jusqu'à ton geste ; au-delà, les plus anciens laissent la place
const DEPART = 15 * MIN;            // après un quart d'heure sans rien faire, un agent quitte le bureau
const CODEX_VISIBLE = 3 * 60 * MIN; // sous-agents et conversations récentes ; les tâches finies sont cherchées plus loin, jusqu'au premier lancement de l'app
const SILENCE_MAX = 30 * MIN;       // au-delà, un tour sans aucun événement est jugé interrompu
const FILE_MAX = 90_000;            // une réponse mise dans la file de Codex part en dix secondes environ
const DISPARU = 20_000;             // une session relancée revient en quelques secondes ; au-delà, elle est vraiment fermée

// ---------- Processus ----------
let processus = null, enReleve = 0; // Map pid -> nom d'image ; null tant qu'inconnu
function releverProcessus() {
  enReleve = Date.now(); execFile('tasklist', ['/FO', 'CSV', '/NH'], { windowsHide: true, maxBuffer: 8e6 }, (err, out) => {
    if (err) return;
    const m = new Map();
    for (const l of out.split('\n')) {
      const c = l.match(/^"([^"]+)","(\d+)"/);
      if (c) m.set(Number(c[2]), c[1].toLowerCase());
    }
    if (m.size) processus = m;
    W.surveillerMachine(m).then(fini => { if (fini && suivi?.notif) prevenir([{ id: '', titre: 'Machine libre', texte: `Unreal a fini : ${fini.map(W.titreTravail).join(', ')}.${(n => n ? `\nEnsuite : ${court(n.texte, 80)}` : '')(W.lourdePrete(suivi, dernier.agents))}` }]); }, () => {});
  });
}
// Windows redonne vite le numéro d'un programme fermé. Une session vue fermée le reste donc, même si son numéro revit ; relancée, elle a une autre heure de départ.
const fermees = new Set();
function pidVivant({ pid, sessionId, procStart, startedAt }) {
  const cle = sessionId + '@' + (procStart || startedAt); if (fermees.has(cle)) return false;
  try { process.kill(pid, 0); } catch (e) { if (e.code === 'ESRCH') fermees.add(cle); if (e.code !== 'EPERM') return false; }
  const p = procStart && C.programmes().find(p => p[0] === pid); if (p && p[2] > procStart / 1e4 + 1000) return false; // parti après elle, comme après un redémarrage du PC : ce n'est pas elle
  const nom = processus?.get(pid);
  return !nom || /claude|node|bun|electron/.test(nom); // écarte un pid recyclé par un autre programme
}
const ouvert = nom => !processus || [...processus.values()].some(n => n.startsWith(nom)), codexOuvert = () => ouvert('codex'), antigravityOuvert = () => A.FAUX || ouvert('antigravity');

// ---------- Lecture de fin de fichier ----------
// Windows met la date de modification à jour avec retard sur un fichier ouvert :
// on se fie donc à la taille et aux horodatages contenus dans le journal.
// Un journal déjà connu n'est relu qu'à partir de ce qui a été ajouté depuis.
const cache = new Map();
function lireFin(fichier, analyser) {
  let fd;
  try {
    fd = fs.openSync(fichier, 'r');
    const { size } = fs.fstatSync(fd), vu = cache.get(fichier);
    if (vu?.size === size) return vu.res;
    const lire = (debut, prec) => { // debut : octet de départ ; la dernière ligne, si elle est incomplète, attendra
      const buf = Buffer.alloc(size - debut); fs.readSync(fd, buf, 0, buf.length, debut);
      const fin = buf.lastIndexOf(10) + 1, lignes = buf.toString('utf8', 0, fin).split('\n'), evts = [];
      if (debut && !prec) lignes.shift();
      for (const l of lignes) if (l) try { evts.push(JSON.parse(l)); } catch { /* ligne illisible */ }
      return { size, lu: debut + fin, res: analyser(evts, !debut, prec) };
    };
    let r = null;
    if (vu?.res && size > vu.size && size - vu.lu < 4 * 1024 * 1024) r = lire(vu.lu, vu.res);
    else for (const n of [128 * 1024, 4 * 1024 * 1024]) { r = lire(Math.max(0, size - n)); if (r.res && r.res.ctx !== 0 && r.res.plan !== undefined || n >= size) break; } // sans mesure de contexte ou sans début de liste d'étapes, on remonte plus loin
    if (cache.size > 500) cache.clear();
    cache.set(fichier, r); return r.res;
  } catch { return null; } finally { if (fd !== undefined) fs.closeSync(fd); }
}

const fichierDe = p => p ? path.win32.basename(String(p)) : '';
// Le projet est le premier dossier sous un dossier de rangement ; un sous-dossier ou une copie de travail reste dans son projet.
const RANGEMENT = /^(documents|desktop|bureau|dev|unreal|unreal projects|chatgpt|projects|projets|repos|code|github)$/i;
const memes = new Map(); // même projet écrit avec une autre casse : une seule équipe
const net = cwd => String(cwd || '').replace(/^\\\\\?\\/, '').replace(/\//g, '\\').replace(/\\+$/, '');
// Un projet ajouté à la main : tout ce que contient son dossier est à lui, même sous un dossier de rangement. Le plus précis gagne.
function ajoutDe(cwd) {
  const p = net(cwd).toLowerCase(); let r = null; if (p) for (const a of suivi?.ajoutes || []) { const d = a.dossier.toLowerCase(); if ((p === d || p.startsWith(d + '\\')) && d.length > (r?.dossier.length || 0)) r = a; } return r;
}
function racine(cwd) { // le dossier du projet lui-même, sans ses sous-dossiers
  const a = ajoutDe(cwd); if (a) return a.dossier;
  if (projet(cwd) === 'Hors projet') return null; const l = net(cwd).split('\\'); let i = l.findIndex(d => RANGEMENT.test(d)); if (i < 0) return l.join('\\'); while (i < l.length && RANGEMENT.test(l[i])) i++; return l.slice(0, i + 1).join('\\');
}
function projet(cwd) {
  const p = net(cwd), a = ajoutDe(p); if (a) return a.nom;
  if (!p || /\\(scratch-workspaces|Temp|AppData)\\|\\Documents\\Codex(\\|$)/i.test(p + '\\') || p.toLowerCase() === os.homedir().toLowerCase()) return 'Hors projet';
  const l = p.split('\\'); let i = l.findIndex(d => RANGEMENT.test(d)); if (i < 0) i = l.length - 1; else while (i < l.length && RANGEMENT.test(l[i])) i++;
  if (!l[i] || /^[a-z]:$/i.test(l[i])) return 'Hors projet';
  const nom = /^pro$/i.test(l[i]) && /^dev$/i.test(l[i - 1]) ? `${l[i - 1].toUpperCase()} Pro` : l[i]; const k = nom.toLowerCase(); if (!memes.has(k)) memes.set(k, nom); return memes.get(k);
}

// ---------- Conversations sans dossier ----------
// Ouverte sans choisir de dossier, une conversation démarre « Hors projet ». On la rattache au projet dont elle touche les fichiers ; à défaut, à celui de la conversation qui l'a lancée.
const cites = new Map(); // dossier cité -> projet, ou '' s'il n'existe plus là
function projetCite(chemin) {
  if (/\\[.](claude|codex|gemini)(\\|$)/i.test(chemin)) return '';
  const c = net(chemin).toLowerCase(), a = (suivi?.ajoutes || []).filter(a => c.startsWith(a.dossier.toLowerCase()) && /^(\\|$|\s+([&-]|\d?>|$))/.test(c.slice(a.dossier.length))).sort((a, b) => b.dossier.length - a.dossier.length)[0]; if (a) return a.nom; // la suite de la commande a pu coller au chemin
  if (!net(chemin).split('\\').some(d => RANGEMENT.test(d))) return ''; let vu = ''; // un chemin de Windows, d'un programme ou des réglages d'une IA ne dit rien
  for (let r = racine(chemin); r; r = r.includes(' ') ? racine(r.slice(0, r.lastIndexOf(' '))) : null) { // la fin d'une phrase a pu coller au chemin
    const k = r.toLowerCase(); if (!cites.has(k)) { if (cites.size > 2000) cites.clear(); let p = ''; try { if (fs.statSync(r).isDirectory()) p = projet(fs.realpathSync.native(r)); } catch { /* n'existe pas */ } cites.set(k, p === 'Hors projet' ? '' : p); }
    if (cites.get(k)) return cites.get(k); vu = '?';
  }
  return vu;
}
const enquete = detective(projetCite), partis = new Map(); // partis : conversation fermée qui en a lancé une autre -> { t, projet }
function projetDuParti(id, now) {
  const v = partis.get(id); if (v && now - v.t < MIN) return v.projet; const codex = id.startsWith('codex:'); let p = 'Hors projet', f, fd;
  try {
    if (codex) { const t = base?.prepare('SELECT cwd, rollout_path FROM threads WHERE id = ?').get(id.slice(6)); p = projet(t?.cwd); f = t?.rollout_path; }
    else if (f = journalClaude(id.slice(7))) { fd = fs.openSync(f, 'r'); const { size } = fs.fstatSync(fd), b = Buffer.alloc(Math.min(size, 256 * 1024)); fs.readSync(fd, b, 0, b.length, size - b.length); const c = [...b.toString().matchAll(/"cwd":("(?:[^"\\]|\\.)*")/g)].at(-1); if (c) p = projet(JSON.parse(c[1])); }
    if (p === 'Hors projet' && f) p = enquete.lieu(f, codex) || p;
  } catch { /* au prochain relevé */ } finally { if (fd !== undefined) fs.closeSync(fd); }
  if (partis.size > 500) partis.clear(); partis.set(id, { t: now, projet: p }); return p;
}
function rattacher(agents, now) {
  const la = new Map(agents.map(a => [a.id, a])), perdu = a => a.projet === 'Hors projet', sous = a => a.chef || a.origine === 'Sous-agent'; enquete.nouveauReleve();
  for (const a of agents) if (perdu(a) && !sous(a) && a.journal) a.projet = enquete.lieu(a.journal, a.equipe === 'codex', a.equipe === 'antigravity') || a.projet;
  for (const a of agents) if (perdu(a) && !sous(a)) for (let id = a.id, i = 0; i < 10 && perdu(a) && (id = lanceePar(id)) && id !== a.id; i++) a.projet = la.get(id)?.projet || projetDuParti(id, now);
  for (const a of agents) if (perdu(a) && a.chef) for (let c = la.get(a.chef), i = 0; c && i < 10 && perdu(a); c = la.get(c.chef), i++) a.projet = c.projet; // un sous-agent suit son chef
}

// ---------- Contexte ----------
// Claude résume tout seul une conversation vers 367 000 tokens (médiane de plus de 450 résumés relevés sur ce poste en décembre 2026). Codex annonce sa propre limite.
const SEUIL_CLAUDE = 367_000;
const resumes = new Map(); let budget = 0; // journal -> { lu, n } ; un gros journal est compté en plusieurs relevés
function compter(fichier, motif) {
  const v = resumes.get(fichier) || { lu: 0, n: 0 }; resumes.set(fichier, v); let fd;
  try {
    fd = fs.openSync(fichier, 'r'); const { size } = fs.fstatSync(fd); if (size < v.lu) v.lu = v.n = 0;
    while (size - v.lu >= motif.length && budget > 0) {
      const b = Buffer.alloc(Math.min(4 * 1024 * 1024, size - v.lu)); fs.readSync(fd, b, 0, b.length, v.lu); budget -= b.length;
      for (let i = b.indexOf(motif); i >= 0; i = b.indexOf(motif, i + motif.length)) v.n++;
      v.lu += b.length - motif.length + 1;
    }
  } catch { /* au prochain relevé */ } finally { if (fd !== undefined) fs.closeSync(fd); }
  return v.n;
}
// niveau : 0 à l'aise, 1 commence à faire beaucoup, 2 à changer. Volontairement tôt, bien avant le résumé automatique : il s'agit d'inciter à repartir d'une conversation neuve.
// Chaque résumé perd des détails, donc les résumés comptent aussi.
function contexte(tokens, limite, n) {
  if (!tokens || !limite) return null; const pct = Math.min(100, Math.round(tokens / limite * 100));
  return { tokens, limite, pct, resumes: n, niveau: pct >= 70 || n >= 2 ? 2 : pct >= 50 || n >= 1 ? 1 : 0 };
}

// ---------- Claude ----------
function actionClaude(nom, i = {}) {
  const f = fichierDe(i.file_path || i.notebook_path);
  if (/^(Edit|Write|NotebookEdit)$/.test(nom)) return ['code', `Écrit ${f}`];
  if (nom === 'Read') return ['lit', `Lit ${f}`];
  if (/^(Grep|Glob|ToolSearch)$/.test(nom)) return ['lit', 'Fouille dans les fichiers'];
  if (/^(Bash|PowerShell)$/.test(nom)) return !i.run_in_background && patiente(i.command, i.description) ? ['cafe', court(i.description) || "Attend la fin d'un travail"] : ['terminal', court(i.description) || 'Lance une commande'];
  if (nom === 'TaskOutput') return ['cafe', "Attend la fin d'un travail"];
  if (/^(WebSearch|WebFetch)$/.test(nom)) return ['web', 'Cherche sur le web'];
  if (/^(Agent|Task|Workflow)$/.test(nom)) return ['equipe', court(`Délègue : ${i.description || 'une tâche'}`)];
  if (nom === 'AskUserQuestion') return ['attend', 'Te pose une question'];
  if (nom === 'ExitPlanMode') return ['attend', 'Attend ta validation du plan'];
  if (/browser|chrome/i.test(nom)) return ['web', 'Pilote le navigateur'];
  if (/computer-use/i.test(nom)) return ['terminal', "Pilote l'ordinateur"];
  if (/^mcp__/.test(nom)) return ['outil', `Utilise ${nom.split('__').pop().replace(/_/g, ' ')}`];
  return ['outil', `Utilise ${nom}`];
}
// L'app Claude fait tenir à l'agent une liste d'étapes : { etapes : statuts, vieux }. Un nouveau message de l'utilisateur la périme jusqu'à ce que l'agent y retouche.
function suivrePlan(plan, i = {}) {
  if (Array.isArray(i.items)) return { etapes: i.items.map(x => x?.status || 'pending'), vieux: false };
  if (!plan) return plan; // le début de la liste est plus haut dans le journal
  const e = [...plan.etapes], lancer = n => { if (e[n]) { const c = e.indexOf('in_progress'); if (c >= 0) e[c] = 'pending'; e[n] = 'in_progress'; } };
  if (i.advance) { const c = e.indexOf('in_progress'); if (c >= 0) e[c] = 'completed'; lancer(e.indexOf('pending')); }
  for (const n of Array.isArray(i.done) ? i.done : []) if (e[n - 1]) e[n - 1] = 'completed';
  if (i.start) lancer(i.start - 1);
  return { etapes: e, vieux: false };
}
function avancement(plan) {
  if (!plan?.etapes.length || plan.vieux) return null; const total = plan.etapes.length, fait = plan.etapes.filter(x => x === 'completed').length;
  return { fait, total, pct: Math.round(fait / total * 100) };
}
// Le mode auto de Claude, ou sa sécurité intégrée, a refusé une action. Seuls les refus laissent une trace : un contrôle réussi ne se voit pas.
const REFUS = /^(Error: )?Permission for this (action|command) was denied by (the Claude Code auto mode classifier|a built-in Claude Code safety check)/;
const refuse = b => b.is_error && REFUS.test(typeof b.content === 'string' ? b.content : b.content?.find?.(x => x.type === 'text')?.text || '');
const duSysteme = e => e.isMeta || e.isCompactSummary || e.origin?.kind === 'task-notification'; // pas un message de l'utilisateur : la tâche continue
function analyserClaude(evts, complet, prec) {
  let { plan = complet ? null : undefined, ts = 0, action = null, modele = '', enCours = new Set(), dit = null, demande = 0, ctx = 0, tour = 0, muette = 0, refus = 0, fond = null } = prec || {}; // fond : ce qu'il a laissé tourner en arrière-plan ; refus : heure de la dernière action refusée ; tour : heure du dernier pas d'une réponse pas encore finie ; muette : heure d'un message resté sans réponse
  for (const e of evts) {
    const t = Date.parse(e.timestamp); if (t) ts = Math.max(ts, t); fond = suivreAttente(fond, e, t || ts);
    const c = e.message?.content;
    if (e.type === 'assistant') {
      const s = e.message.stop_reason; tour = !s || s === 'tool_use' || s === 'pause_turn' ? t || ts : 0; muette = 0;
      if (e.message.model && !e.message.model.startsWith('<')) { modele = e.message.model; const u = e.message.usage; if (u) ctx = (u.input_tokens || 0) + (u.cache_read_input_tokens || 0) + (u.cache_creation_input_tokens || 0) + (u.output_tokens || 0) || ctx; }
      for (const b of Array.isArray(c) ? c : []) {
        if (b.type === 'tool_use') { action = actionClaude(b.name, b.input); enCours.add(b.id); if (b.name === 'mcp__ccd_turn__update_plan') plan = suivrePlan(plan, b.input); }
        else if (b.type === 'text') { action = ['parle', 'Rédige sa réponse']; if (b.text?.trim()) dit = { t: t || ts, texte: b.text, panne: !!e.isApiErrorMessage }; }
        else if (b.type === 'thinking') action = ['pense', 'Réfléchit'];
      }
    } else if (e.subtype === 'compact_boundary') ctx = e.compactMetadata?.postTokens || ctx;
    else if (e.type === 'user') {
      let resultat = false;
      for (const b of Array.isArray(c) ? c : []) if (b.type === 'tool_result') { enCours.delete(b.tool_use_id); resultat = true; if (refuse(b)) refus = t || ts; }
      if (!resultat && !duSysteme(e)) plan = plan ? { ...plan, vieux: true } : null;
      if (!resultat && !e.isMeta) { action = ['pense', 'Lit ton message']; demande = muette = t || ts; if (/^\[Request interrupted/.test(typeof c === 'string' ? c : c?.find?.(b => b.type === 'text')?.text || '')) tour = muette = 0; } // arrêté par l'utilisateur : rien à lui apprendre
      else if (action?.[0] === 'attend' && !enCours.size) action = ['pense', 'Réfléchit'];
    }
  }
  return action ? { ts, action, modele, enCours, dit, demande, ctx, plan, tour, muette, refus, fond } : null;
}

const chemins = new Map();
function journalClaude(id) {
  if (chemins.has(id)) return chemins.get(id);
  const racine = path.join(CLAUDE, 'projects');
  let dossiers = []; try { dossiers = fs.readdirSync(racine); } catch { return null; }
  for (const d of dossiers) {
    const p = path.join(racine, d, id + '.jsonl');
    if (fs.existsSync(p)) { chemins.set(id, p); return p; }
  }
  return null;
}
const COUPE = "S'est arrêté avant d'avoir fini.";
const attente = x => x.reveil ? 'Attend avant de reprendre' : !x.quoi ? "Attend la fin d'un travail" : /^(attend|wait)/i.test(x.quoi) ? court(x.quoi) : court(`Attend : ${x.quoi}`);
const ORIGINE = { 'claude-desktop': 'App Claude', cli: 'Terminal', 'claude-vscode': 'VS Code', 'sdk-ts': 'SDK Anthropic', 'sdk-py': 'SDK Anthropic', 'sdk-cli': 'SDK Anthropic' };

function agentsClaude(now) {
  const dir = path.join(CLAUDE, 'sessions');
  const agents = [], vus = new Set();
  let noms = []; try { noms = fs.readdirSync(dir).filter(f => f.endsWith('.json')); } catch { return agents; }
  for (const n of noms) {
    let s; try { s = JSON.parse(fs.readFileSync(path.join(dir, n), 'utf8')); } catch { continue; }
    if (!s.sessionId || vus.has(s.sessionId) || !pidVivant(s) || Q.estReleve(s.pid)) continue;
    vus.add(s.sessionId);
    const journal = journalClaude(s.sessionId);
    if (!journal && s.status === 'idle') continue; // session préchauffée par l'app, jamais utilisée
    const fin = journal && lireFin(journal, analyserClaude);
    let etat = s.status === 'idle' || !s.status ? 'pause' : /wait|perm|input|block/i.test(s.status) ? 'attend' : 'travail';
    if (etat === 'travail' && fin?.action[0] === 'attend') etat = 'attend';
    // Il a rendu la main, mais un travail lancé en arrière-plan tourne encore et le fera reprendre : il n'a pas fini. Une question ou une panne passe avant.
    const attend = etat === 'pause' && !fin?.tour && attendu(fin?.fond, now, s.startedAt), dit = fin?.dit && fin.dit.t >= fin.demande ? fin.dit : null; if (attend && !(dit && demandeEnAttendant(dit.texte, dit.panne))) etat = 'travail';
    garder(fin, ['claude:' + s.sessionId], now);
    const depuis = s.statusUpdatedAt || s.updatedAt || s.startedAt;
    agents.push({
      id: 'claude:' + s.sessionId, pid: s.pid, equipe: 'claude', nom: s.name || 'Session Claude', etat,
      genre: etat !== 'travail' ? etat : attend ? 'cafe' : fin?.action[0] || 'pense',
      action: etat === 'pause' ? 'En pause' : etat === 'travail' && attend ? attente(attend) : etat === 'attend' ? (fin?.action[0] === 'attend' ? fin.action[1] : 'Attend ta réponse') : fin?.action[1] || 'Réfléchit',
      projet: projet(s.cwd), modele: fin?.modele || '', origine: ORIGINE[s.entrypoint] || s.entrypoint || 'Claude', depuis, lance: s.startedAt,
      dit, journal, coupe: etat === 'pause' && fin?.tour ? { t: fin.tour, texte: COUPE } : null, lien: s.entrypoint === 'claude-desktop' && /^local_[\w-]+$/.test(s.hostSessionId || '') ? `claude://claude.ai/epitaxy/${s.hostSessionId}` : '', dossier: net(s.cwd),
      avancement: etat === 'pause' ? null : avancement(fin?.plan),
      contexte: fin && contexte(fin.ctx, SEUIL_CLAUDE, compter(journal, '"subtype":"compact_boundary"')),
    });
    if (journal) agents.push(...sousAgentsClaude(journal.slice(0, -6), s, now));
  }
  return agents;
}
const finis = new Map(); // journal de sous-agent terminé ou muet -> moment où le revérifier
function sousAgentsClaude(base, s, now) {
  const dir = path.join(base, 'subagents'), res = [];
  let fichiers = []; try { fichiers = fs.readdirSync(dir, { recursive: true }); } catch { return res; }
  for (const f of fichiers) {
    const m = path.basename(f).match(/^agent-(\w+)\.jsonl$/); if (!m) continue;
    const p = path.join(dir, f); if (finis.get(p) > now) continue;
    let meta = {}; try { meta = JSON.parse(fs.readFileSync(p.replace(/\.jsonl$/, '.meta.json'), 'utf8')); } catch { /* facultatif */ }
    if (meta.finished) { finis.set(p, now + 5 * MIN); continue; }
    const fin = lireFin(p, analyserClaude);
    if (!fin) continue;
    if (now - fin.ts > SILENCE_MAX) { finis.set(p, now + 30_000); continue; }
    garder(fin, ['claude:' + m[1], 'claude:' + s.sessionId], now);
    res.push({
      id: 'claude:' + m[1], equipe: 'claude', nom: meta.description || meta.agentType || 'Sous-agent', etat: 'travail',
      genre: fin.action[0], action: fin.action[1], projet: projet(s.cwd), modele: fin.modele, origine: 'Sous-agent',
      depuis: 0, chef: 'claude:' + s.sessionId,
    });
  }
  return res;
}

// ---------- Codex ----------
function analyserCodex(evts, complet, prec) {
  let { ts = 0, action = null, debut = 0, fin = 0, appel: question = null, dit = null, ctx = 0, limite = 0, quota = null, arret = 0 } = prec || {}; if (prec) complet = prec.complet;
  for (const e of evts) {
    const t = Date.parse(e.timestamp) || ts; ts = Math.max(ts, t);
    const p = e.payload || {}, it = p.item || {};
    if (p.type === 'token_count') { quota = Q.quotaCodex(p.rate_limits, t) || quota; const i = p.info; if (i?.model_context_window && i.last_token_usage?.total_tokens) { ctx = i.last_token_usage.total_tokens; limite = i.model_context_window; } }
    else if (p.type === 'task_started') { debut = t; fin = 0; action = ['pense', 'Lit ton message']; question = null; dit = null; arret = 0; }
    else if (/^(task_complete|turn_aborted|turn_complete)$/.test(p.type)) { fin = t; question = null; if (p.type === 'turn_aborted') { if (p.reason === 'interrupted') dit = null; else arret = t; } } // « interrupted » : arrêté par l'utilisateur, rien à lui apprendre
    else if (p.type === 'message' && p.role === 'assistant') { const texte = (p.content || []).map(c => c.text || '').join('\n'); if (texte.trim()) dit = { t, texte }; }
    else if (p.type === 'function_call' || p.type === 'custom_tool_call') {
      if (/request_user_input/.test(p.name)) question = p.call_id;
      else if (/spawn_agent/.test(p.name)) action = ['equipe', 'Lance un sous-agent'];
      else if (/send_message|followup/.test(p.name)) action = ['equipe', 'Parle à son équipe'];
      else if (/^(wait|sleep)$/.test(p.name)) action = ['cafe', "Attend la fin d'une commande"];
      else if (/^wait/.test(p.name)) action = ['equipe', 'Attend son équipe'];
      else action = ['terminal', 'Lance des commandes'];
    } else if (/_call_output$/.test(p.type)) { if (p.call_id === question) question = null; }
    else if (p.type === 'reasoning' || it.type === 'Reasoning') action = ['pense', 'Réfléchit'];
    else if (it.type === 'AgentMessage') action = ['parle', 'Donne des nouvelles'];
    else if (it.type === 'FileChange') {
      const f = fichierDe(Array.isArray(it.changes) ? it.changes[0]?.path : Object.keys(it.changes || {})[0]);
      action = ['code', f ? `Écrit ${f}` : 'Modifie des fichiers'];
    } else if (it.type === 'WebSearch') action = ['web', 'Cherche sur le web'];
    else if (it.type === 'McpToolCall') action = ['outil', court(`Utilise ${String(it.tool || 'un outil').replace(/_/g, ' ')}`)];
  }
  if (!action && !fin && !complet) return null;
  const enTour = !fin && (debut > 0 || !complet);
  return { plan: null, ts, enTour, debut, fin, complet, dit, ctx, limite, quota, arret, appel: question, question: !!question, action: action || ['pense', 'Réfléchit'] };
}

let veille = { de: 0, a: 0 }; // dernière mise en veille du PC : elle ne compte pas comme un silence
let base = null, gardes = []; // gardes : contrôles de sécurité récents, faits par le gardien de Codex, et actions refusées à Claude
const RONDE = 3 * MIN, ALERTE = MIN / 2, surveilles = new Map(); // le gardien reste un moment après son dernier contrôle
function surveillePar(t) { // la première ligne du journal dit quelle conversation est contrôlée
  if (surveilles.has(t.id)) return surveilles.get(t.id);
  let fd, r = []; try { fd = fs.openSync(t.rollout_path, 'r'); const b = Buffer.alloc(8192), l = b.toString('utf8', 0, fs.readSync(fd, b, 0, 8192, 0)); r = ['parent_thread_id', 'session_id'].map(c => l.match(new RegExp(`"${c}":"([\\w-]+)"`))?.[1]).filter(Boolean).map(i => 'codex:' + i); } catch { return r; } finally { if (fd !== undefined) fs.closeSync(fd); }
  if (surveilles.size > 500) surveilles.clear(); if (r.length) surveilles.set(t.id, r); return r;
}
function garder(fin, qui, now) { if (fin?.refus && now - fin.refus < RONDE) gardes.push({ qui, verifie: now - fin.refus < ALERTE, refus: true, t: fin.refus }); } // un refus tout frais passe avant la ronde
// Un seul gardien dans la pièce, sans projet ni bureau : ceux qu'il a contrôlés récemment, contrôle en cours d'abord.
function vigile(agents) {
  const la = new Map(agents.map(a => [a.id, a])), vus = new Map();
  for (const g of gardes) { const id = g.qui.find(i => la.has(i)); if (!id || la.get(id).etat === 'pause' && !g.refus) continue; const v = vus.get(id); vus.set(id, { id, verifie: g.verifie || !!v?.verifie, refus: g.refus || v?.refus, t: Math.max(g.t, v?.t || 0) }); }
  return gardes.length ? { surveille: [...vus.values()].sort((a, b) => b.verifie - a.verifie || b.t - a.t) } : null;
}
// Codex recopie les conversations de Claude. Tant qu'il n'y a pas travaillé lui-même, la copie ferait double emploi.
let imports = { t: 0, ids: new Set() };
function importe(id) {
  const f = path.join(CODEX, 'external_agent_session_imports.json');
  try { const t = fs.statSync(f).mtimeMs; if (t !== imports.t) imports = { t, ids: new Set(JSON.parse(fs.readFileSync(f, 'utf8')).records.map(r => 'codex:' + r.imported_thread_id)) }; } catch { /* aucun import */ }
  return imports.ids.has(id);
}
// La base de Codex, ou null s'il n'a jamais servi sur ce PC.
function ouvrirCodex() {
  if (base) return base;
  let l; try { l = fs.readdirSync(CODEX); } catch (e) { if (e.code === 'ENOENT') return null; throw e; }
  const f = l.filter(n => /^state_\d+\.sqlite$/.test(n)).sort((a, b) => parseInt(b.slice(6)) - parseInt(a.slice(6)))[0];
  return base = f ? new DatabaseSync(path.join(CODEX, f), { readOnly: true }) : null;
}
function agentsCodex(now) {
  if (!codexOuvert()) return [];
  let lignes;
  try {
    if (!ouvrirCodex()) return [];
    lignes = base.prepare("SELECT * FROM threads WHERE archived = 0 AND (updated_at > ? OR updated_at > ? AND source NOT LIKE '%subagent%') ORDER BY updated_at DESC LIMIT 100").all(Math.floor((now - CODEX_VISIBLE) / 1000), Math.floor(Math.max(lireSuivi(now).debut + 24 * 60 * MIN, now - OUBLI) / 1000));
  } catch (e) { try { base?.close(); } catch { /* déjà fermée */ } base = null; throw e; }
  const agents = [];
  for (const t of lignes) {
    let src = {}; try { src = JSON.parse(t.source); } catch { /* "vscode", "cli"… */ }
    const gardien = t.thread_source === 'guardian_review' || src.subagent?.other === 'guardian';
    const sous = !!src.subagent;
    const fin = lireFin(t.rollout_path, analyserCodex);
    if (fin?.quota && fin.quota.t > (suivi.quota?.t || 0) && fin.quota.t <= now + MIN) suivi.quota = fin.quota;
    if (!fin || !fin.ctx && importe('codex:' + t.id)) continue;
    const actif = fin.enTour && now - fin.ts - (fin.ts <= veille.de ? veille.a - veille.de : 0) < SILENCE_MAX;
    if (gardien) { if (actif || now - fin.ts < RONDE) gardes.push({ qui: surveillePar(t), verifie: actif, t: fin.ts }); continue; }
    if (!actif && sous) continue; // un sous-agent qui a fini rentre chez lui
    const etat = !actif ? 'pause' : fin.question ? 'attend' : 'travail';
    const role = (t.agent_path || '').split('/').pop().replace(/_/g, ' ');
    agents.push({
      id: 'codex:' + t.id, equipe: 'codex', etat,
      nom: t.agent_nickname ? t.agent_nickname + (role ? ` · ${role}` : '') : court(String(t.name || t.title || '').replace(/<([\w-]+)>[\s\S]*?(<\/\1>|$)/g, '') || 'Session Codex', 70),
      genre: etat === 'travail' ? fin.action[0] : etat,
      action: etat === 'pause' ? 'En pause' : etat === 'attend' ? 'Te pose une question' : fin.action[1],
      projet: projet(t.cwd), modele: t.model || '', origine: sous ? 'Sous-agent' : t.originator || 'Codex',
      depuis: etat === 'pause' ? fin.fin || fin.ts : etat === 'attend' ? fin.ts : 0,
      dit: fin.dit && { t: fin.fin || fin.dit.t, texte: fin.dit.texte }, lien: sous ? '' : `codex://threads/${t.id}`, dossier: net(t.cwd),
      journal: t.rollout_path, coupe: actif ? null : fin.enTour ? { t: fin.ts, muet: true, texte: 'Aucun signe depuis 30 minutes : il est peut-être bloqué.' } : fin.arret ? { t: fin.arret, texte: COUPE } : null,
      contexte: sous ? null : contexte(fin.ctx, fin.limite, compter(t.rollout_path, '"type":"compacted"')), debut: fin.debut,
      chef: sous && src.subagent.thread_spawn ? 'codex:' + src.subagent.thread_spawn.parent_thread_id : undefined,
    });
  }
  return agents;
}

// ---------- Antigravity ----------
// Son journal se lit comme celui de Claude, une fois traduit. S'il s'arrête en plein tour, le sommaire de l'app dit si c'est voulu, et sa base si c'est une panne.
const analyserAntigravity = (evts, complet, prec) => analyserClaude(evts.flatMap(e => A.traduire(e)), complet, prec);
const analyseurDe = equipe => ({ claude: analyserClaude, codex: analyserCodex, antigravity: analyserAntigravity })[equipe];
function agentsAntigravity(now) {
  if (!antigravityOuvert()) return [];
  const recent = now - CODEX_VISIBLE, limite = Math.max(lireSuivi(now).debut + 24 * 60 * MIN, now - OUBLI), agents = [];
  for (const c of A.conversations()) {
    if (c.maj < recent && (c.chef || c.maj < limite)) continue;
    const fin = lireFin(c.journal, analyserAntigravity); if (!fin) continue;
    const milieu = !!(fin.tour || fin.muette), pose = c.pose && c.maj >= fin.ts, pas = milieu ? A.dernierPas(c.id) : null, vu = Math.max(fin.ts, c.maj); // pose : arrêté par l'app ou par l'utilisateur, pas en cours
    const actif = milieu && !pose && now - vu - (vu <= veille.de ? veille.a - veille.de : 0) < SILENCE_MAX, attend = !milieu && c.fond && attendu(fin.fond, now), demande = fin.dit && fin.dit.t >= fin.demande ? fin.dit : null;
    const etat = milieu && !pose && pas.attend ? 'attend' : actif || attend && !(demande && demandeEnAttendant(demande.texte)) ? 'travail' : 'pause';
    if (c.chef && etat === 'pause') continue; // un sous-agent qui a fini rentre chez lui
    const panne = etat === 'pause' && pas?.erreur;
    agents.push({
      id: 'antigravity:' + c.id, equipe: 'antigravity', nom: court(c.nom || 'Session Antigravity', 70), etat, genre: etat !== 'travail' ? etat : attend ? 'cafe' : fin.action[0],
      action: etat === 'pause' ? 'En pause' : etat === 'attend' ? 'Attend ton accord ou ta réponse' : attend ? attente(attend) : fin.action[1],
      projet: projet(c.cwd), modele: fin.modele, origine: c.chef ? 'Sous-agent' : 'Antigravity', depuis: etat === 'travail' ? 0 : fin.ts,
      dit: panne ? { t: vu, texte: panne, panne: true } : milieu ? null : demande, lien: c.chef ? '' : A.LIEN, dossier: net(c.cwd), journal: c.journal,
      coupe: etat === 'pause' && milieu && !pose && !panne ? { t: fin.ts, muet: true, texte: 'Aucun signe depuis 30 minutes : il est peut-être bloqué.' } : null,
      avancement: etat === 'pause' ? null : avancement(fin.plan), chef: c.chef ? 'antigravity:' + c.chef : undefined,
    });
  }
  return agents;
}

// ---------- Code couleur ----------
// Le premier projet vu prend la première couleur libre et la garde, même après un redémarrage.
// Quand tout est pris, on reprend la couleur du projet absent depuis le plus longtemps.
const NUANCES = 10; // nombre de couleurs de PALETTE, dans dessin.js
const FICHIER_COULEURS = path.join(DONNEES, 'couleurs.json');
let couleurs = null; // Map projet -> { rang, vu : jour }
function colorer(projets, jour) {
  if (!couleurs) { try { couleurs = new Map(Object.entries(JSON.parse(fs.readFileSync(FICHIER_COULEURS, 'utf8'))).filter(([, c]) => Number.isInteger(c?.rang))); } catch { couleurs = new Map(); } }
  let change = false; const noms = [...new Set(projets)].filter(p => p && p !== 'Hors projet').sort();
  for (const p of noms) { const c = couleurs.get(p); if (c && c.vu !== jour) { c.vu = jour; change = true; } }
  for (const p of noms) if (!couleurs.has(p)) {
    const pris = new Set([...couleurs.values()].map(c => c.rang)); let rang = 0; while (pris.has(rang)) rang++;
    if (rang >= NUANCES) { const v = [...couleurs].filter(([n]) => !noms.includes(n)).sort((a, b) => a[1].vu - b[1].vu)[0]; if (v) { rang = v[1].rang; couleurs.delete(v[0]); } }
    couleurs.set(p, { rang, vu: jour }); change = true;
  }
  if (change) try { fs.mkdirSync(path.dirname(FICHIER_COULEURS), { recursive: true }); fs.writeFileSync(FICHIER_COULEURS, JSON.stringify(Object.fromEntries(couleurs))); } catch { /* les couleurs restent justes jusqu'à la fermeture */ }
  return noms.map(p => [p, couleurs.get(p).rang]);
}

// ---------- Tâches ----------
// Une tâche demande ton attention quand son agent pose une question ou a fini. Elle reste dans la liste tant que tu ne l'as pas traitée,
// même si l'agent a quitté le bureau. Lui répondre la retire toute seule.
const FICHIER_TACHES = path.join(DONNEES, 'taches.json');
const OUBLI = 7 * 24 * 60 * MIN, RANGE = 24 * 60 * MIN; // une tâche finie qui n'attend rien disparaît toute seule au bout d'un jour
const SONS = ['windows', 'bulle', 'verre', 'pulse', 'neon', 'orbite', 'declic', 'marimba', 'bol', 'nuage', 'vague', 'goutte', 'carillon', 'piano', 'harpe', 'flute', 'hibou', 'perso', 'aucun']; // perso : le fichier choisi, copié par l'app dans son dossier de données
const CHATS = ['siamois', 'roux', 'noir', 'tigre', 'tricolore', 'chartreux', 'smoking']; // le chat de la zone AFK ; dessinés dans chats.js
const MODES = { fun: ['geek', 'office'], serieux: ['light', 'dark'] }, THEMES = Object.values(MODES).flat(), modeDe = t => MODES.serieux.includes(t) ? 'serieux' : 'fun';
const habit = t => modeDe(t) === 'serieux' ? `data-theme="serieux" data-ton="${t}"` : `data-theme="${t}"`;
const lireTheme = t => THEMES.includes(t) ? t : { pro: 'office', serieux: 'dark' }[t] || 'geek'; // « pro » et « serieux » : les noms d'avant les deux modes
const lireThemes = j => { const l = { fun: 'geek', serieux: 'dark' }; for (const t of [j.themes?.fun, j.themes?.serieux, lireTheme(j.theme)]) if (THEMES.includes(t)) l[modeDe(t)] = t; return l; }; // le dernier thème de chaque mode
let suivi = null, suiviEcrit = ''; // { file : notes à lancer, absence, quota : celui de Codex, quotaClaude, choix : projet -> équipe, debut, notif, gestes : id -> { t, geste }, gardees : id -> tâche, actifs : agents vus au travail, relais : id -> { t, equipe, dossier }, ajoutes : projets ajoutés à la main, { nom, dossier, t }, departs : agents démarrés d'ici (depart.mjs) ou à qui on a répondu d'ici (repondre.mjs), ia : celles choisies ou écartées, accueilVu, versionVue : celle dont tu connais les nouveautés }
function lireSuivi(now) {
  if (suivi) return suivi;
  let j = {}; try { suiviEcrit = fs.readFileSync(FICHIER_TACHES, 'utf8'); j = JSON.parse(suiviEcrit) || {}; } catch { /* premier lancement */ }
  return suivi = { file: Array.isArray(j.file) ? j.file.filter(n => n?.id && n.texte) : [], absence: j.absence || null, quota: j.quota || null, quotaClaude: j.quotaClaude || null, choix: j.choix || {}, dernierProjet: j.dernierProjet || '', ia: j.ia && typeof j.ia === 'object' ? j.ia : {}, ajoutes: Array.isArray(j.ajoutes) ? j.ajoutes.filter(a => a?.nom && a.dossier) : [], departs: Array.isArray(j.departs) ? j.departs.filter(l => l?.id && l.sortie) : [], accueilVu: suiviEcrit ? j.accueilVu !== false : false, versionVue: /^\d+\.\d+\.\d+$/.test(j.versionVue) ? j.versionVue : maj.version, debut: Number(j.debut) || now - 24 * 60 * MIN, notif: j.notif !== false, panneau: j.panneau !== false, theme: lireTheme(j.theme), themes: lireThemes(j), son: SONS.includes(j.son) ? j.son : 'windows', nomSon: typeof j.nomSon === 'string' ? j.nomSon : '', chat: CHATS.includes(j.chat) ? j.chat : CHATS[0], gestes: new Map(Object.entries(j.gestes || {})), gardees: new Map(Object.entries(j.gardees || {})), actifs: new Map(Object.entries(j.actifs || {})), relais: new Map(Object.entries(j.relais || {})) };
}
function ecrireSuivi() {
  const t = JSON.stringify({ ...suivi, gestes: Object.fromEntries(suivi.gestes), gardees: Object.fromEntries(suivi.gardees), actifs: Object.fromEntries(suivi.actifs), relais: Object.fromEntries(suivi.relais) }); if (t === suiviEcrit) return;
  try { fs.mkdirSync(path.dirname(FICHIER_TACHES), { recursive: true }); fs.writeFileSync(FICHIER_TACHES + '.tmp', t); fs.renameSync(FICHIER_TACHES + '.tmp', FICHIER_TACHES); suiviEcrit = t; } catch { /* réessayé au prochain changement */ }
}
// Une session au travail qui disparaît, app fermée, plantage ou PC redémarré, ne dira plus rien : son journal montre si elle avait fini.
const disparus = new Map(); // id -> depuis quand
function chercherDisparus(S, presents, now) {
  for (const id of disparus.keys()) if (presents.has(id) || !S.actifs.has(id)) disparus.delete(id);
  for (const [id, a] of S.actifs) {
    if (presents.has(id)) continue; if (!disparus.has(id)) disparus.set(id, now); if (now - disparus.get(id) < DISPARU) continue;
    const fin = lireFin(a.journal, analyseurDe(a.equipe)); if (fin && now - fin.ts < DISPARU) continue; // elle écrit encore
    S.actifs.delete(id); const t = !fin ? 0 : a.equipe !== 'codex' ? fin.tour || fin.muette || (attendu(fin.fond, fin.ts, a.lance) ? fin.ts : 0) : fin.enTour ? fin.ts : 0;
    if (t) S.gardees.set(id, { id, nom: a.nom, projet: a.projet, equipe: a.equipe, lien: a.lien, type: 'question', panne: true, coupe: true, t, texte: COUPE });
  }
}
// ---------- Agents démarrés d'ici ----------
// Leur programme se ferme dès qu'ils ont fini : c'est ici qu'on garde ce qu'ils ont dit. Tant qu'ils travaillent, leur app refuse de les ouvrir : « Arrêter » remplace « Ouvrir ».
const lienDe = l => l.lien || D.lienDe(l), tourne = pid => { try { process.kill(pid, 0); } catch (e) { if (e.code !== 'EPERM') return false; } const nom = processus?.get(pid); return !nom || /^(claude|codex|node)/.test(nom); };
function suivreDeparts(agents, now) {
  const S = lireSuivi(now); S.departs = S.departs.filter(l => now - l.t < OUBLI);
  for (const l of S.departs) {
    if (l.etat === 'cours' && !P.enVie(l)) D.suivre(l, tourne); let a = agents.find(a => a.id === l.id);
    if (l.reponse && a?.debut > l.t) delete l.texte; // Codex l'a lue
    if (l.reponse && l.etat !== 'fini' && a?.etat === 'pause' && (a.dit?.t || a.coupe?.t || a.depuis || 0) <= l.t) { // son journal ne montre pas encore la réponse
      if (l.etat === 'file' && now - l.t > FILE_MAX) { l.etat = 'fini'; l.echec = 'Ta réponse attend dans la file de Codex. Ouvre la conversation pour la faire partir.'; }
      else Object.assign(a, { etat: 'travail', genre: 'pense', action: l.etat === 'file' ? 'Dans la file de Codex' : 'Lit ta réponse', depuis: l.t, dit: null, coupe: null });
    }
    if (l.etat === 'file') { if (a ? a.debut > l.t : now - l.t > FILE_MAX) l.etat = 'recue'; continue; } // l'app de Codex s'en occupe
    if (l.etat === 'recue') continue;
    if (l.etat === 'cours') { if (a) { a.arretable = true; a.lien = a.etat === 'pause' ? lienDe(l) : ''; } else agents.push(a = { id: l.id, equipe: l.equipe, nom: l.nom, etat: 'travail', genre: 'pense', action: l.reponse ? 'Lit ta réponse' : 'Démarre', projet: l.projet, modele: '', origine: 'Open Space', depuis: l.t, lance: l.t, lien: '', dossier: l.dossier, journal: null, arretable: true, contexte: null }); const d = P.accordDe(l.id); if (d) Object.assign(a, { etat: 'attend', genre: 'attend', action: d.titre, depuis: d.t }); else if (l.reponse && a.etat === 'attend') Object.assign(a, { etat: 'travail', genre: 'pense', action: 'Lit ton choix' }); continue; } // sa session dit encore qu'il attend
    if (!l.fin) { l.fin = now; l.mot = l.echec || (l.reponse ? COUPE : D.panne(l)); S.actifs.delete(l.id); if (!a && l.etat === 'fini') conclure(S, l, now); try { fs.rmSync(l.sortie, { force: true }); } catch { /* effacé plus tard */ } }
    if (a?.equipe === 'codex' && a.debut <= l.fin && (a.etat !== 'pause' || !a.dit || l.echec)) Object.assign(a, { etat: 'pause', genre: 'pause', action: 'En pause', depuis: l.fin, dit: null, coupe: l.etat === 'arrete' ? null : { t: l.fin, texte: l.mot } }); // son journal ne dit pas qu'il s'est arrêté ; repris dans l'app, il a un nouveau début
  }
}
function conclure(S, l, now) {
  let journal = null; try { journal = l.equipe === 'claude' ? journalClaude(l.id.slice(7)) : ouvrirCodex()?.prepare('SELECT rollout_path FROM threads WHERE id = ?').get(l.id.slice(6))?.rollout_path; } catch { /* base occupée : sa sortie suffira */ }
  const fin = journal && lireFin(journal, analyseurDe(l.equipe)), base = { id: l.id, nom: l.nom, projet: l.projet, equipe: l.equipe, lien: journal ? lienDe(l) : '' };
  if (l.reponse && l.texte && !l.echec) if ((l.equipe === 'claude' ? fin?.demande : fin?.debut) > l.t - 2000) delete l.texte; else l.echec = "Ta réponse n'est pas partie : Open Space s'est fermé trop tôt.";
  const coupe = fin && (l.equipe === 'claude' ? fin.tour || fin.muette : fin.enTour), dit = fin?.dit && !(l.equipe === 'claude' && fin.dit.t < fin.demande) ? fin.dit : null, e = !coupe && dit && extrait(dit.texte, dit.panne);
  S.gardees.set(l.id, l.echec ? { ...base, type: 'question', panne: true, coupe: true, t: now, texte: l.echec } : e ? { ...base, type: e.question ? 'question' : 'fini', t: fin.fin || dit.t, texte: e.texte, panne: e.panne } : { ...base, type: 'question', panne: true, coupe: true, t: now, texte: coupe ? COUPE : court(l.mot, 220) });
}
function taches(agents, now) {
  const S = lireSuivi(now), chefs = new Set(agents.map(a => a.chef).filter(Boolean)), presents = new Set();
  for (const a of agents) {
    if (a.chef || a.origine === 'Sous-agent') continue; presents.add(a.id); let q = null;
    const base = { id: a.id, nom: a.nom, projet: a.projet, equipe: a.equipe, lien: a.lien || '' };
    if (a.etat === 'attend') q = { ...base, type: 'question', t: a.depuis || now, texte: a.action };
    else if (a.etat === 'pause' && !chefs.has(a.id)) { if (a.coupe) { if (a.coupe.t > S.debut && now - a.coupe.t < OUBLI) q = { ...base, type: 'question', panne: true, coupe: true, t: a.coupe.t, texte: a.coupe.texte }; } else if (a.dit && a.dit.t > S.debut && now - a.dit.t < OUBLI) { const e = extrait(a.dit.texte, a.dit.panne); q = { ...base, type: e.question ? 'question' : 'fini', t: a.dit.t, texte: e.texte, panne: e.panne }; } }
    if (a.etat === 'travail' && a.journal) S.actifs.set(a.id, { nom: a.nom, projet: a.projet, equipe: a.equipe, lien: a.lien || '', journal: a.journal, lance: a.lance }); else S.actifs.delete(a.id);
    if (q) S.gardees.set(a.id, q); else { S.gardees.delete(a.id); if (a.etat === 'travail') S.gestes.delete(a.id); }
  }
  chercherDisparus(S, presents, now);
  for (const [id, q] of S.gardees) if (now - q.t > (q.type === 'fini' && S.gestes.get(id)?.geste !== 'tard' ? RANGE : OUBLI) || !presents.has(id) && importe(id) || !presents.has(id) && S.gestes.get(id)?.geste === 'vu') S.gardees.delete(id);
  for (const m of [S.gestes, S.relais]) for (const [id, g] of m) if (now - g.t > OUBLI) m.delete(id);
  ecrireSuivi();
  return [...S.gardees.values()].map(q => { const g = S.gestes.get(q.id); if (!g || g.t < q.t) return { ...q, geste: '' }; const revenu = g.geste === 'tard' && g.a > 0 && g.a <= now; return { ...q, geste: revenu ? '' : g.geste, revenu: revenu || undefined, rappel: g.geste === 'tard' && !revenu && g.a || undefined }; }).filter(q => q.geste !== 'vu');
}
// Traité par l'utilisateur : l'agent n'a plus rien à faire ici. Un relais commencé le retient, sinon l'étape « Conversation neuve » disparaîtrait avec lui.
const traite = id => { const q = suivi.gardees.get(id), g = suivi.gestes.get(id); return !!q && g?.geste === 'vu' && g.t >= q.t && !suivi.relais.has(id); };
// ---------- Sous-conversations ----------
// Une conversation lancée par une autre le note au début de son journal. On remonte jusqu'à la plus haute encore connue ici : c'est elle qui tient le groupe.
const lancees = new Map(); // id -> id de celle qui l'a lancée, ou null
function lanceePar(id) {
  if (id.startsWith('antigravity:')) return null; if (lancees.has(id)) return lancees.get(id); let r = null, sur = true, fd;
  try {
    const codex = id.startsWith('codex:'), t = codex ? base?.prepare('SELECT rollout_path, thread_source FROM threads WHERE id = ?').get(id.slice(6)) : null, f = codex ? t?.thread_source === 'agent_created_thread' && t.rollout_path : journalClaude(id.slice(7));
    if (f) {
      fd = fs.openSync(f, 'r'); const b = Buffer.alloc(codex ? 1024 * 1024 : 65536), n = fs.readSync(fd, b, 0, b.length, 0), s = b.toString('utf8', 0, n); sur = n === b.length;
      if (codex) r = s.match(/<source_thread_id>([\w-]+)/)?.[1]; else { const l = s.split('\n').find(l => l.startsWith('{"type":"derived-from"')); r = l && JSON.parse(l).sessions?.find(x => x.via === 'launch' && x.id)?.id; }
      r = r ? id.slice(0, id.indexOf(':') + 1) + r : null;
    }
  } catch { sur = false; } finally { if (fd !== undefined) fs.closeSync(fd); }
  if (r || sur) lancees.set(id, r || null); return r || null; // un journal tout neuf sera relu
}
function tete(id, noms) { let r = null; for (let x = id, i = 0; i < 10 && (x = lanceePar(x)) && x !== id; i++) if (noms.has(x)) r = x; return r; }
// ---------- Relais ----------
// Remplacer une conversation surchargée se fait en deux gestes : « relais » ouvre l'ancienne, où coller la demande de résumé copiée par la page ;
// le résumé est lu dans sa réponse, puis « neuve » ouvre une conversation dans le même dossier, déjà remplie avec lui. Entre les deux, le relais est gardé, même si l'app est relancée.
// « fraiche » ouvre tout de suite une conversation vide dans le même dossier, sans résumé : pour un nouveau sujet.
// On ne le propose qu'à l'arrêt : en plein travail, le résumé serait faux et deux agents toucheraient les mêmes fichiers.
let connus = new Map(); // id -> { equipe, lien, dossier, arrete }, au dernier relevé
const etapeRelais = (id, c) => suivi.relais.has(id) ? suivi.relais.get(id).resume ? 'pret' : 'neuve' : !c?.niveau || !connus.has(id) ? undefined : connus.get(id).arrete ? 'relais' : c.niveau === 2 ? 'attendre' : undefined;
function lireResumes(agents) {
  for (const [id, r] of suivi.relais) { const a = agents.find(a => a.id === id); if (a?.etat === 'pause' && a.dit?.t > r.t) { const t = W.resumeDe(a.dit.texte); if (t && t !== r.resume) { r.resume = t; ecrireSuivi(); } } }
}
let aOuvrir = ''; // sans l'app, c'est la page qui ouvre le lien
const ouvrirLien = l => { if (APP) console.log('OUVRIR ' + l); else aOuvrir = l; };
function relayer(id, geste, now) {
  const S = suivi, a = connus.get(id), r = S.relais.get(id);
  if (geste === 'relais') { if (!a?.arrete) return false; S.relais.set(id, { t: now, equipe: a.equipe, dossier: a.dossier }); if (a.lien) ouvrirLien(a.lien); }
  else if (geste === 'fraiche') { if (!a?.arrete) return false; ouvrirLien(W.lienNeuf(a)); if (S.gardees.get(id)?.type === 'fini') S.gestes.set(id, { t: now, geste: 'vu' }); }
  else if (!r) return false;
  else { S.relais.delete(id); if (geste === 'neuve') { ouvrirLien(W.lienNeuf({ ...r, texte: r.resume })); if (S.gardees.get(id)?.type === 'fini') S.gestes.set(id, { t: now, geste: 'vu' }); } }
  ecrireSuivi(); return true;
}
// Lancer une tâche : la conversation s'ouvre avec le message déjà écrit, l'utilisateur n'a plus qu'à l'envoyer.
const listeProjets = () => W.projets(() => {
  const l = [], dir = path.join(CLAUDE, 'projects'); let noms = []; try { noms = fs.readdirSync(dir); } catch { /* sans Claude */ }
  for (const n of noms) { const d = path.join(dir, n), cwd = travailDe(d); if (cwd) try { l.push({ cwd, t: fs.statSync(d).mtimeMs }); } catch { /* disparu */ } }
  try { for (const x of ouvrirCodex()?.prepare('SELECT cwd, MAX(updated_at) AS t FROM threads GROUP BY cwd').all() || []) l.push({ cwd: net(x.cwd), t: x.t * 1000 }); } catch { /* sans Codex */ }
  try { l.push(...A.projets().map(p => ({ cwd: net(p.dossier), t: 0 })), ...A.conversations().filter(c => c.cwd).map(c => ({ cwd: net(c.cwd), t: c.maj }))); } catch { /* sans Antigravity */ }
  return [...l, ...lireSuivi(Date.now()).ajoutes.map(a => ({ cwd: a.dossier, t: a.t, ajoute: true }))];
}, { projet, racine });
// ---------- Projets ajoutés à la main ----------
// Le chemin vient du sélecteur de dossier de Windows, ouvert par l'app, jamais de la page.
function changerAjouts(f) { // un dossier peut changer de projet : les tâches gardées le suivent, et ce qu'on avait déduit des chemins est oublié
  const S = suivi, avant = new Map(listeProjets().map(p => [p.nom, p.dossier])); f(S);
  cites.clear(); partis.clear(); enquete.oublier(); W.oublierProjets();
  const suivre = nom => { const d = avant.get(nom), n = d && projet(d); return n && n !== 'Hors projet' ? n : nom; };
  for (const n of S.file) n.projet = suivre(n.projet); S.dernierProjet = suivre(S.dernierProjet);
}
function ajouterProjet(chemin) { // { nom } ou { erreur }
  const d = net(path.resolve(String(chemin))), k = d.toLowerCase(), base = path.win32.basename(d); let ok = false; try { ok = fs.statSync(d + '\\').isDirectory(); } catch { /* introuvable */ }
  if (!ok) return { erreur: 'Ce dossier est introuvable.' };
  const deja = listeProjets().find(p => p.dossier.toLowerCase() === k); if (deja) { suivi.dernierProjet = deja.nom; return { nom: deja.nom }; }
  if (/^[a-z]:$/i.test(d) || (os.homedir().toLowerCase() + '\\').startsWith(k + '\\') || /^[a-z]:\\windows(\\|$)/i.test(d) || RANGEMENT.test(base) && !racine(d)) return { erreur: `« ${base || d} » contient plusieurs projets. Choisis le dossier d'un seul projet.` };
  const pris = new Set(['hors projet', ...listeProjets().map(p => p.nom.toLowerCase()), ...suivi.ajoutes.map(a => a.nom.toLowerCase())]), libre = n => !pris.has(n.toLowerCase());
  let nom = base; if (!libre(nom)) nom = `${base} (${path.win32.basename(path.win32.dirname(d)) || d.slice(0, 2)})`; for (let i = 2, n = nom; !libre(nom); i++) nom = `${n} ${i}`; // deux dossiers du même nom restent deux projets
  changerAjouts(S => { S.ajoutes.push({ nom, dossier: d, t: Date.now() }); }); suivi.dernierProjet = nom; return { nom };
}
function retirerProjet(nom) { // de la liste seulement : le dossier n'est pas touché
  if (!suivi.ajoutes.some(a => a.nom === nom)) return false; changerAjouts(S => { S.ajoutes = S.ajoutes.filter(a => a.nom !== nom); }); return true;
}
// Au premier lancement, jusqu'à ce qu'on ferme la fenêtre d'accueil, ou quand on la redemande dans les réglages.
const iaTrouvees = () => { let codex = false; try { codex = !!ouvrirCodex(); } catch { codex = true; /* illisible pour l'instant, mais là */ } return { claude: fs.existsSync(path.join(CLAUDE, 'projects')), codex, antigravity: A.present() }; };
function accueil() { return suivi.accueilVu ? null : { ...iaTrouvees(), projets: listeProjets().length }; }
// Les IA que « Nouvelle tâche » propose : celles trouvées sur ce PC, sauf choix contraire à l'accueil ou dans les réglages. Antigravity et Gemini ne sont au choix que si l'app est là.
function lesIA() {
  const vues = { ...iaTrouvees(), gemini: W.geminiLa() }, l = Object.entries(vues).filter(([id, la]) => la || id === 'claude' || id === 'codex').map(([id, la]) => ({ id, la, active: suivi.ia[id] ?? la }));
  if (!l.some(x => x.active)) l[0].active = l[1].active = true; // rien de trouvé, ou la seule choisie n'est plus là
  return l;
}
function choisirIA(id, active) { // il en reste toujours une
  const l = lesIA(), x = l.find(x => x.id === id); if (!x || typeof active !== 'boolean') return false; x.active = active; if (!l.some(x => x.active)) return false;
  for (const y of l) if (y.active || y === x) suivi.ia[y.id] = y.active; return true;
}
// Antigravity ouvre une conversation dans un de ses projets, désigné par son numéro. Celui qu'il ne connaît pas encore se choisit chez lui.
const numeroAntigravity = p => { const l = p ? A.projets() : []; return (l.find(x => net(x.dossier).toLowerCase() === p.dossier.toLowerCase()) || l.find(x => projet(x.dossier) === p.nom))?.id; };
function lancer(v) {
  const n = W.propre(v, !v?.id); if (!n) return false; const p = listeProjets().find(p => p.nom === n.projet); if (n.projet && !p) return false; // projet disparu : on ne lance pas ailleurs sans le dire
  suivi.dernierProjet = n.projet; suivi.choix[n.projet] = n.equipe; ouvrirLien(W.lienNeuf({ ...n, dossier: p?.dossier, numero: n.equipe === 'antigravity' ? numeroAntigravity(p) : '' })); return true;
}
function demarrer(v) { // sans ouvrir d'app. Un projet est obligatoire : c'est le seul dossier que l'agent peut modifier
  const n = W.propre(v), p = n && listeProjets().find(p => p.nom === n.projet); if (!p || !/^(claude|codex)$/.test(n.equipe)) return false;
  const l = D.demarrer({ equipe: n.equipe, dossier: p.dossier, texte: n.texte, nom: court(n.texte, 60), projet: p.nom }, { CLAUDE, CODEX, DONNEES }); if (!l) return false;
  suivi.dernierProjet = n.projet; suivi.choix[n.projet] = n.equipe; suivi.departs.push(l); setTimeout(releverProcessus, 1500); return true;
}
// Répondre d'ici. « direct » : la réponse part seule. « copie » : la page la copie et ouvre l'app, quand Claude y tient déjà la conversation, ou pour Antigravity.
function modeReponse(q, agents) { // sans agents, juste avant l'envoi : on relit le disque
  if (suivi.departs.some(l => l.id === q.id && /^(cours|file)$/.test(l.etat))) return undefined;
  const n = q.id.slice(q.id.indexOf(':') + 1), direct = /^(claude|codex)$/.test(q.equipe) && D.programmes({ CLAUDE, CODEX })[q.equipe] && (q.equipe === 'codex' || journalClaude(n) && !(agents ? agents.some(a => a.id === q.id) : claudeOuvert(n)));
  return direct ? 'direct' : q.lien ? 'copie' : undefined;
}
function claudeOuvert(n) { // relu sur le disque : deux programmes dans la même conversation la couperaient en deux
  const dir = path.join(CLAUDE, 'sessions'); let l; try { l = fs.readdirSync(dir).filter(f => f.endsWith('.json')); } catch { return false; }
  return l.some(f => { let s; try { s = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')); process.kill(s.pid, 0); } catch (e) { if (e.code !== 'EPERM') return false; } return s.sessionId === n && pidVivant(s); });
}
function repondre(id, v, now) {
  const S = suivi, q = S.gardees.get(id), texte = String(v || '').trim(); if (!q || !texte || texte.length > 13000 || modeReponse(q) !== 'direct') return false;
  let dossier, mode, config = '';
  if (q.equipe === 'claude') { const e = P.enTeteClaude(journalClaude(id.slice(7))); dossier = e.cwd; mode = e.mode; }
  else { const t = ouvrirCodex()?.prepare('SELECT cwd, sandbox_policy FROM threads WHERE id = ?').get(id.slice(6)); if (!t) return false; dossier = net(t.cwd); mode = P.bacCodex(t.sandbox_policy); try { config = fs.readFileSync(path.join(CODEX, 'config.toml'), 'utf8'); } catch { /* réglages d'origine */ } }
  if (!dossier || !fs.existsSync(dossier)) return false;
  const l = P.envoyer({ id, nom: q.nom, projet: q.projet, equipe: q.equipe, dossier, lien: q.lien, texte, mode, config }, { exe: D.programmes({ CLAUDE, CODEX })[q.equipe], DONNEES }); if (!l) return false;
  S.departs = [...S.departs.filter(x => x.id !== id), l]; S.gardees.delete(id); S.gestes.delete(id); ecrireSuivi(); setTimeout(releverProcessus, 1500); return true;
}
function organiser(id, geste, v, now) {
  const S = suivi; let ok = false;
  if (geste === 'lancer' || geste === 'demarrer') { ok = geste === 'lancer' ? lancer(v) : demarrer(v); if (ok && v.id) W.retirer(S, String(v.id)); }
  else if (geste === 'noter') { ok = W.noter(S, v || {}, now); if (ok) { S.dernierProjet = String(v.projet || ''); S.choix[S.dernierProjet] = W.equipeDe(v.equipe); } }
  else if (geste === 'lancerNote') { const n = S.file.find(n => n.id === id); ok = !!n && lancer(n); if (ok) W.retirer(S, id); }
  else if (geste === 'oublierNote') ok = !!W.retirer(S, id);
  else if (geste === 'arreter') ok = D.arreter(S.departs.find(l => l.id === id));
  else if (geste === 'remettreNote') ok = W.remettre(S, id);
  else if (geste === 'retour') ok = W.retour(S, v, now);
  else if (geste === 'absenceVue') { S.absence = null; ok = true; }
  else if (geste === 'ouvrirTrouve') { const l = trouves.get(id); if (l) { ouvrirLien(l); ok = true; } }
  if (ok) ecrireSuivi(); return ok;
}
// geste : ceux d'organiser ; ouvrir, vu, tard (valeur : l'heure du rappel, ou rien), annuler ; absent, envoyé par l'app ; fraiche, relais, neuve, sansRelais ; ou notif et panneau, pour couper ou remettre les notifications et la barre de droite
function traiter({ id, geste, valeur }, now = Date.now(), app = false) { // app : le geste vient de l'app, pas de la page
  const S = lireSuivi(now); dernier.t = 0;
  if (geste === 'notif' || geste === 'panneau') { S[geste] = !S[geste]; ecrireSuivi(); return true; }
  if (geste === 'absent') return absent = true; if (geste === 'retour') absent = false; // les rappels attendent le retour
  if (geste === 'theme' || geste === 'mode') { const t = geste === 'mode' ? Object.hasOwn(MODES, valeur) && S.themes[valeur] : valeur; if (!THEMES.includes(t)) return false; S.theme = S.themes[modeDe(t)] = t; ecrireSuivi(); if (APP) console.log('THEME ' + t); return true; } // l'app accorde sa barre de titre
  if (geste === 'son') { if (!SONS.includes(valeur) || valeur === 'perso' && !S.nomSon) return false; S.son = valeur; ecrireSuivi(); if (APP) console.log('SON ' + valeur); return true; } // l'app le fait écouter
  if (geste === 'chat') { if (!CHATS.includes(valeur)) return false; S.chat = valeur; ecrireSuivi(); return true; }
  if (geste === 'choisirSon') { if (APP) console.log('CHOISIRSON'); return true; }
  if (geste === 'choisirProjet') { if (APP) console.log('CHOISIRPROJET'); return APP; }
  if (geste === 'ajouterProjet') { if (!app) return false; const r = ajouterProjet(valeur); ecrireSuivi(); console.log('PROJET ' + JSON.stringify(r)); return !r.erreur; }
  if (geste === 'retirerProjet') { const ok = retirerProjet(String(id)); ecrireSuivi(); return ok; }
  if (geste === 'ia') { const ok = choisirIA(id, valeur); if (ok) ecrireSuivi(); return ok; }
  if (geste === 'accueilVu' || geste === 'revoirAccueil') { S.accueilVu = geste === 'accueilVu'; ecrireSuivi(); return true; }
  if (/^(majVerifier|majInstaller|majPage|nouveautesVues)$/.test(geste)) return gesteMaj(geste);
  if (geste === 'fichierSon') { S.nomSon = court(valeur, 80); S.son = 'perso'; ecrireSuivi(); return true; }
  if (/^(lancer|demarrer|arreter|noter|lancerNote|oublierNote|remettreNote|retour|absenceVue|ouvrirTrouve)$/.test(geste)) return organiser(String(id ?? ''), geste, valeur, now);
  if (geste === 'montrerMedia') return montrerMedia(id);
  if (geste === 'repondre') return !app && repondre(String(id), valeur, now);
  if (geste === 'accepter' || geste === 'refuser') return !app && P.trancher(String(id), valeur, geste === 'accepter');
  if (geste === 'relancerEssai') return !app && relancerEssai(String(id), valeur);
  if (/^(fraiche|relais|neuve|sansRelais)$/.test(geste)) return relayer(String(id), geste, now);
  if (geste === 'ouvrir' && !S.gardees.has(String(id))) { const lien = connus.get(String(id))?.lien; if (!lien) return false; ouvrirLien(lien); return true; } // en cours ou en pause : on l'ouvre, sans rien ranger
  const q = S.gardees.get(String(id)); if (!q || !['ouvrir', 'vu', 'tard', 'annuler'].includes(geste)) return false;
  const a = geste === 'tard' && valeur > now && valeur - now < OUBLI ? Number(valeur) : undefined;
  // Ranger une conversation range aussi ce que ses sous-conversations avaient dit avant elle : elle en a déjà rendu compte.
  if (geste !== 'ouvrir') for (const [i, s] of S.gardees) if (i !== q.id && s.t <= q.t && tete(i, S.gardees) === q.id) geste === 'annuler' ? S.gestes.delete(i) : S.gestes.set(i, { t: now, geste, a });
  if (geste === 'annuler') S.gestes.delete(q.id);
  else if (geste === 'ouvrir') { if (!q.lien) return false; ouvrirLien(q.lien); if (q.type === 'fini' && !dernier.taches?.some(x => x.id === q.id && x.enCours)) S.gestes.set(q.id, { t: now, geste: 'vu' }); } // une question reste là tant que tu n'as pas répondu, et une conversation tant que les siennes travaillent
  else S.gestes.set(q.id, { t: now, geste, a });
  ecrireSuivi(); return true;
}
let absent = false; // plus de clavier ni de souris depuis dix minutes
const prevenir = (taches, titre = '', son = true) => { if (APP) console.log('NOTIF ' + JSON.stringify({ son: son ? suivi.son : 'aucun', titre, taches })); };
const conseil = q => {
  const n = q.type === 'fini' && W.suivante(suivi, q.projet, dernier.agents); if (n) return `\nEnsuite : ${court(n.texte, 80)}`; // la suite s'ouvre dans une conversation neuve : le conseil d'en changer est déjà suivi
  return q.relais !== 'relais' ? '' : q.contexte?.niveau === 2 ? '\nChange de conversation pour la suite.' : '\nÇa commence à faire beaucoup : pense à une conversation neuve.';
};
const annonces = annonceur();
function annoncer(liste, now) {
  const m = annonces(liste, { now, absent, occupe: dernier.agents.some(a => a.etat === 'travail') }); if (!m) return;
  for (const q of m.taches) if (q.revenu) suivi.gestes.delete(q.id); ecrireSuivi(); // de retour dans « À traiter », et déjà rappelée
  if (suivi.notif) prevenir(m.taches.map(q => ({ id: q.relais === 'pret' ? '' : q.id, titre: `${q.projet} · ${q.nom}`, texte: phrase(q, m.sorte, now) + (q.relais === 'pret' || q.coupe ? '' : conseil(q)) })), TITRES[m.sorte](m.taches.length), m.son);
}

// ---------- HTTP ----------
let dernier = { t: 0, corps: '', agents: [] };
function releve() {
  const now = Date.now();
  if (now - dernier.t < 1000) return dernier.corps;
  let agents = []; const erreurs = []; gardes = []; budget = 48 * 1024 * 1024;
  for (const [nom, f] of [['Claude', agentsClaude], ['Codex', agentsCodex], ['Antigravity', agentsAntigravity]]) {
    try { agents.push(...f(now)); } catch (e) { erreurs.push(`${nom} : ${e.message}`); }
  }
  suivreDeparts(agents, now); rattacher(agents, now);
  const noms = new Map([...lireSuivi(now).gardees.values(), ...agents.filter(a => !a.chef && a.origine !== 'Sous-agent')].map(a => [a.id, a.nom])), grouper = a => { const p = tete(a.id, noms); if (p) { a.parent = p; a.parentNom = noms.get(p); } return a; };
  for (const a of agents) if (!a.chef && a.origine !== 'Sous-agent') grouper(a);
  connus = new Map(agents.filter(a => !a.chef && a.origine !== 'Sous-agent').map(a => [a.id, { equipe: a.equipe, lien: a.lien, dossier: a.dossier, arrete: a.etat === 'pause' && !a.coupe?.muet && !agents.some(b => (b.chef === a.id || b.parent === a.id) && b.etat !== 'pause') }]));
  lireResumes(agents); const finis = new Map(); // id -> fin : arrêté, sous-agents compris, sans rien demander. Même une vieille conversation rouverte, absente de la liste.
  for (const a of agents) if (connus.get(a.id)?.arrete && a.dit && !a.coupe && !extrait(a.dit.texte, a.dit.panne).question) { finis.set(a.id, a.dit.t); if (!suivi.relais.has(a.id)) a.contexte = null; } // il a fini : rien à renouveler, sauf relais déjà commencé
  const charge = new Map(agents.map(a => [a.id, a.contexte])), aFaire = taches(agents, now).map(q => grouper({ ...q, contexte: charge.get(q.id), relais: etapeRelais(q.id, charge.get(q.id)) })); for (const a of agents) { a.relais = etapeRelais(a.id, a.contexte); a.ouvrable = !!a.lien; for (const c of ['dit', 'lien', 'dossier', 'journal', 'coupe', 'lance', 'debut']) delete a[c]; }
  for (const q of aFaire) { q.accord = P.accordDe(q.id); q.repondre = q.accord ? undefined : modeReponse(q, agents); q.brouillon = suivi.departs.find(l => l.id === q.id && l.etat === 'fini')?.texte; }
  const chefs = new Set(agents.map(a => a.chef || a.etat !== 'pause' && a.parent)); // un chef dont l'équipe travaille encore reste là
  for (const q of aFaire) q.enCours = agents.some(a => a.parent === q.id && a.etat !== 'pause'); // ses sous-conversations travaillent encore
  // Fini, et tu ne t'en es pas encore occupé : il t'attend en zone AFK, même si sa conversation est fermée. Une sous-conversation n'est pas annoncée : elle n'attend rien.
  const salon = new Set(aFaire.filter(q => q.type === 'fini' && !q.geste && !q.parent && !q.enCours).sort((a, b) => b.t - a.t).slice(0, SALON).map(q => q.id)); for (const q of aFaire) if (salon.has(q.id)) q.salon = true;
  const tous = agents, absence = W.absence(suivi, aFaire, now);
  agents = agents.filter(a => a.etat !== 'pause' || chefs.has(a.id) || salon.has(a.id) || !traite(a.id) && !(finis.has(a.id) ? now - finis.get(a.id) > DEPART_FINI : now - a.depuis > DEPART)); // traité : il part tout de suite ; fini : il attend ton geste au salon, sinon le délai compte depuis sa fin, que rouvrir la conversation ne change pas
  const conso = C.conso(agents, W.logiciels()); for (const a of tous) { a.conso = conso?.agents.get(a.id); a.logiciels = conso?.logiciels.get(a.id); delete a.pid; } // après les départs : un programme laissé par un agent parti compte à part
  if (now - enReleve > 5000 && W.nouveau(C.programmes())) releverProcessus(); // un gros logiciel vient de s'ouvrir : on lit tout de suite ce qu'il fait
  dernier = { t: now, taches: aFaire, agents: tous, corps: JSON.stringify({ heure: now, agents, erreurs, git: etatsGit(), file: W.file(suivi, tous), absence, machine: W.machine(conso?.seuls), pc: conso?.pc, quotas: Q.quotas({ claude: suivi.quotaClaude, codex: suivi.quota }, now), vigile: vigile(agents), taches: aFaire, notif: suivi.notif, panneau: suivi.panneau, theme: suivi.theme, son: suivi.son, nomSon: suivi.nomSon, chat: suivi.chat, accueil: accueil(), maj: etatMaj(), couleurs: colorer([...agents, ...aFaire, ...suivi.file].map(a => a.projet), Math.floor(now / 864e5)) }) };
  return dernier.corps;
}

// ---------- Recherche ----------
let chercheur = null, demandes = new Map(), numero = 0, indexe = 0; const trouves = new Map(); // trouves : conversations déjà montrées -> lien, les seules que la page peut ouvrir
function demander(type, q) {
  if (!chercheur) {
    chercheur = new Worker(new URL('./recherche.mjs', import.meta.url), { workerData: { CLAUDE, CODEX, DONNEES } });
    chercheur.on('message', r => { demandes.get(r.n)?.(r); demandes.delete(r.n); });
    chercheur.on('error', e => { console.error('recherche', e); chercheur = null; indexe = 0; for (const f of demandes.values()) f({ resultats: [], erreur: e.message }); demandes.clear(); });
  }
  if (Date.now() - indexe > MIN) { indexe = Date.now(); chercheur.postMessage({ type: 'indexer' }); }
  if (type === 'indexer') return null;
  return new Promise(r => { demandes.set(++numero, r); chercheur.postMessage({ n: numero, type, q }); });
}
async function chercher(q) {
  const r = await demander('chercher', String(q || '').slice(0, 300)); if (trouves.size > 2000) trouves.clear();
  for (const x of r.resultats) { x.projet = projet(x.cwd); if (x.lien) trouves.set(x.id, x.lien); x.ouvrable = !!x.lien; delete x.lien; delete x.cwd; } delete r.n; return r;
}

// ---------- Semaine ----------
async function semaine(decalage) {
  const { de, a } = bornes(decalage), r = await demander('semaine', { de, a }), ici = listeProjets(); if (r.erreur) throw new Error(r.erreur); if (trouves.size > 2000) trouves.clear();
  const l = parProjet(r.conversations.map(({ cwd, lien, ...c }) => { if (lien) trouves.set(c.id, lien); return { ...c, projet: projet(cwd), ouvrable: !!lien }; }));
  await Promise.all(l.map(async p => { const d = ici.find(x => x.nom === p.nom)?.dossier; if (d) p.commits = await commitsDe(d, de, a); }));
  const vus = [...(dernier.agents || []), ...(dernier.taches || [])].map(x => x.projet); // les projets à l'écran d'abord : ils gardent leur couleur
  return { de, a, etat: r.etat, projets: l, couleurs: colorer([...new Set([...vus, ...l.map(p => p.nom)])].filter(p => p !== 'Hors projet').slice(0, NUANCES), Math.floor(Date.now() / 864e5)) };
}

// ---------- Bilan ----------
const bilans = new Map(); // id -> { taille, bilan } ; relu seulement quand un journal a grandi
function toursDe(id) { // son dernier tour et celui de ses sous-agents, relus dans leurs journaux ; les essais relancés d'ici comptent avec
  const s = sourcesMedias(id); if (!s?.journaux.length) return null; const [, equipe, n] = id.match(/^(\w+):(.+)$/);
  const moi = s.journaux.find(j => j.fichier.includes(n)) || s.journaux[0], r = B.lireTour(moi.fichier, equipe, false, moi.cwd); if (!r) return null;
  const autres = equipe === 'antigravity' ? [] : equipe === 'claude' ? B.equipeClaude(moi.fichier, r.debut) : s.journaux.filter(j => j !== moi).slice(0, 40).map(j => B.lireTour(j.fichier, 'codex')).filter(x => x && x.t >= r.debut).map(x => B.depuis(x, r.debut));
  const cwd = moi.cwd || equipe === 'codex' && base?.prepare('SELECT cwd FROM threads WHERE id = ?').get(n)?.cwd, dossiers = new Set([cwd && net(cwd), ...[...r.fichiers.values()].map(f => f.cwd)].filter(Boolean)); // le chemin s'affiche à partir du projet
  r.essais = [...r.essais, ...R.relances(id).filter(e => e.t >= r.debut)];
  return { tours: [r, ...autres], racines: [...dossiers].flatMap(d => [d, racine(d)]).filter(Boolean) };
}
function bilanDe(id) {
  const s = sourcesMedias(id); if (!s?.journaux.length) return null; const taille = [...s.journaux.map(j => { try { return fs.statSync(j.fichier).size; } catch { return 0; } }), R.relances(id).length, R.relances(id).at(-1)?.t].join(); let v = bilans.get(id);
  if (v?.taille !== taille) { const x = toursDe(id); v = { taille, bilan: x && B.composer(x.tours, x.racines, R.relancable) }; if (bilans.size > 100) bilans.clear(); bilans.set(id, v); }
  return v.bilan && { ...v.bilan, relance: R.enCours() && (R.enCours().id === id ? R.enCours().cle : 'ailleurs') }; // relance : l'essai qui tourne en ce moment
}
const changementsDe = id => { const x = toursDe(id); return x && B.changements(x.tours, x.racines); };
const relancerEssai = (id, cle) => { const x = toursDe(id); return !!x && R.relancer(id, cle, B.essaisDuGroupe(x.tours, String(cle))); };

// ---------- Lire ----------
function lireDe(id) { // le journal de la conversation elle-même, pas ceux de ses sous-agents
  const j = sourcesMedias(id)?.journaux, n = id.slice(id.indexOf(':') + 1), moi = j?.find(j => j.fichier.includes(n)) || j?.[0]; return moi ? derniereReponse(moi.fichier, id.split(':')[0]) : null;
}

// ---------- Photos et vidéos ----------
// Les journaux d'une conversation et de ses sous-agents, même finis : ce qu'ils ont fabriqué compte pour elle.
function sourcesMedias(id) {
  const [, equipe, n] = /^(claude|codex|antigravity):([\w-]+)$/.exec(id || '') || []; if (!n) return null;
  if (equipe === 'antigravity') { const c = A.conversations().find(c => c.id === n); return c ? { journaux: [{ fichier: c.journal, agy: true, cwd: c.cwd }], dossiers: [A.fabriques(n)] } : null; }
  if (equipe === 'claude') {
    let f = journalClaude(n); if (!f) { const chef = dernier.agents.find(a => a.id === id)?.chef; f = chef && journalClaude(chef.slice(7)); } if (!f) return null; // un sous-agent montre ce qu'a fait son équipe
    const d = path.join(f.slice(0, -6), 'subagents'); let l = []; try { l = fs.readdirSync(d, { recursive: true }).filter(x => /agent-\w+\.jsonl$/.test(x)); } catch { /* sans sous-agent */ }
    return { journaux: [f, ...l.map(x => path.join(d, x))].map(fichier => ({ fichier })) };
  }
  const l = base?.prepare("SELECT id, rollout_path FROM threads WHERE id = ? OR source LIKE '%subagent%' AND instr(source, ?) > 0").all(n, `"parent_thread_id":"${n}"`) || [];
  return { journaux: l.map(t => ({ fichier: t.rollout_path, codex: true })), dossiers: l.map(t => path.join(CODEX, 'generated_images', t.id)) };
}
// L'Explorateur s'ouvre sur le fichier, sans le lancer.
function montrerMedia(cle) { const f = M.cheminDe(cle); if (!f || f.includes('"') || !fs.existsSync(f)) return false; execFile('explorer.exe', [`/select,"${f}"`], { windowsVerbatimArguments: true }, () => {}); return true; }

// ---------- Mise à jour ----------
// Une copie d'essai (BUREAU_DONNEES) ne se met à jour que si on lui donne un faux GitHub (BUREAU_MAJ).
const FAUX_GITHUB = process.env.BUREAU_DONNEES && process.env.BUREAU_MAJ;
const maj = miseAJour(DONNEES, ICI, { actif: APP && (!process.env.BUREAU_DONNEES || !!FAUX_GITHUB), ...(FAUX_GITHUB ? { api: FAUX_GITHUB, base: new URL(FAUX_GITHUB).origin + '/' } : {}) });
const etatMaj = () => ({ ...maj.etat(), depuis: suivi.versionVue && maj.version && comparerVersions(maj.version, suivi.versionVue) > 0 ? suivi.versionVue : '' }); // depuis : l'app vient d'être mise à jour, et tu n'as pas encore vu ce qui change
function gesteMaj(geste) {
  if (geste === 'nouveautesVues') { suivi.versionVue = maj.version; ecrireSuivi(); return true; }
  if (!APP) return false; if (geste === 'majPage') { ouvrirLien(PAGE_MAJ); return true; }
  if (geste === 'majInstaller') { if (!maj.prete()) return false; console.log('REDEMARRER'); return true; } // l'app se ferme, pose la version prête et se rouvre
  maj.verifier(true); return true;
}

// ---------- Dicter ----------
const voix = dictee(DONNEES);
const motsDictee = () => [...new Set(['Claude', 'Codex', 'Unreal', 'GitHub', 'pull request', 'commit', ...listeProjets().slice(0, 30).map(p => p.nom)])]; // Whisper écrit bien les noms qu'on lui donne
async function repondreDictee(url, req, corps) {
  if (url === '/api/dictee/voix') return { texte: await voix.transcrire(corps, motsDictee()) };
  if (req.method === 'POST') { const { geste } = JSON.parse(corps); if (geste === 'installer') voix.installer().then(() => voix.etat()).then(e => { if (e.erreur) console.error('dictée', e.erreur); }); else if (geste === 'preparer') voix.preparer(); }
  return voix.etat();
}

const serveur = http.createServer((req, res) => {
  // Seule cette machine peut lire la page, y compris face à un site qui se ferait passer pour localhost.
  if (!/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(req.headers.host || '')) { res.writeHead(403).end(); return; }
  const url = req.url.split('?')[0];
  const entetes = { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'SAMEORIGIN' };
  if (url === '/api/agents') { if (!req.url.includes('?cache')) { C.regarder(); Q.releverClaude(CLAUDE, q => { lireSuivi(Date.now()).quotaClaude = q; }); releverGit(listeProjets()).catch(e => console.error('git', e)); } res.writeHead(200, { ...entetes, 'Content-Type': 'application/json; charset=utf-8' }).end(releve()); return; }
  if (url === '/api/projets') {
    const S = lireSuivi(Date.now()), l = listeProjets(), vus = [...(dernier?.agents || []), ...(dernier?.taches || []), ...S.file].map(a => a.projet).filter(p => p && p !== 'Hors projet'); // les projets à l'écran d'abord : ils gardent leur couleur
    const couleurs = colorer([...new Set([...vus, ...l.map(p => p.nom)])].slice(0, NUANCES), Math.floor(Date.now() / 864e5));
    res.writeHead(200, { ...entetes, 'Content-Type': 'application/json; charset=utf-8' }).end(JSON.stringify({ dernier: S.dernierProjet, couleurs, ia: lesIA(), demarrables: Object.entries(D.programmes({ CLAUDE, CODEX })).filter(([, f]) => f).map(([id]) => id), projets: l.map(p => ({ nom: p.nom, dossier: p.dossier, equipe: S.choix[p.nom] || '', antigravity: !!numeroAntigravity(p), ajoute: S.ajoutes.some(a => a.nom === p.nom) })) })); return;
  }
  if (url === '/api/recherche') { chercher(new URLSearchParams(req.url.split('?')[1]).get('q')).catch(e => ({ resultats: [], erreur: e.message })).then(r => res.writeHead(200, { ...entetes, 'Content-Type': 'application/json; charset=utf-8' }).end(JSON.stringify(r))); return; }
  if (url === '/api/memoires' || url === '/api/memoire') {
    let r = null; try { r = url === '/api/memoires' ? memoires({ CLAUDE, CODEX, projet, racine, colorer: l => colorer(l, Math.floor(Date.now() / 864e5)) }) : fiche(new URLSearchParams(req.url.split('?')[1]).get('id')); } catch (e) { console.error('memoire', e); }
    res.writeHead(r ? 200 : 404, { ...entetes, 'Content-Type': 'application/json; charset=utf-8' }).end(JSON.stringify(r)); return;
  }
  if (url === '/api/medias') { const id = new URLSearchParams(req.url.split('?')[1]).get('id'); Promise.resolve().then(() => sourcesMedias(id)).then(s => s ? M.medias(s) : { medias: [], total: 0 }).then(r => res.writeHead(200, { ...entetes, 'Content-Type': 'application/json; charset=utf-8' }).end(JSON.stringify(r)), e => { console.error('medias', e); res.writeHead(500, entetes).end(); }); return; }
  if (url === '/api/bilan' || url === '/api/changements' || url === '/api/semaine') {
    const q = new URLSearchParams(req.url.split('?')[1]); Promise.resolve().then(() => url === '/api/bilan' ? bilanDe(q.get('id') || '') : url === '/api/changements' ? changementsDe(q.get('id') || '') : semaine(Math.max(-520, Math.min(0, Math.trunc(Number(q.get('decalage'))) || 0)))).then(r => res.writeHead(200, { ...entetes, 'Content-Type': 'application/json; charset=utf-8' }).end(JSON.stringify(r)), e => { console.error(url, e); res.writeHead(500, entetes).end(); }); return;
  }
  if (url === '/api/lire') { let r = null; try { const id = new URLSearchParams(req.url.split('?')[1]).get('id') || '', accord = P.accordDe(id, true); r = lireDe(id); if (accord) r = { demande: '', texte: '', ...r, accord }; } catch (e) { console.error('lire', e); } res.writeHead(r ? 200 : 404, { ...entetes, 'Content-Type': 'application/json; charset=utf-8' }).end(JSON.stringify(r)); return; }
  if (url === '/api/nouveautes') { res.writeHead(200, { ...entetes, 'Content-Type': 'application/json; charset=utf-8' }).end(JSON.stringify(maj.notes())); return; }
  if (url === '/api/media') { M.servir(new URLSearchParams(req.url.split('?')[1]).get('cle'), req, res, entetes); return; }
  if (url === '/api/dictee' || url === '/api/dictee/voix' && req.method === 'POST') { // agir : seulement depuis notre page
    if (req.method === 'POST' && req.headers.origin !== 'http://' + req.headers.host) { res.writeHead(403).end(); return; }
    const l = []; let n = 0; req.on('data', d => { l.push(d); if ((n += d.length) > 25e6) req.destroy(); }); // dix minutes de voix : 19 Mo
    req.on('end', () => repondreDictee(url, req, Buffer.concat(l)).then(r => [200, r], e => { console.error('dictée', e); return [500, { erreur: e.message }]; }).then(([c, r]) => res.writeHead(c, { ...entetes, 'Content-Type': 'application/json; charset=utf-8' }).end(JSON.stringify(r)))); return;
  }
  if (url === '/api/tache' && req.method === 'POST') { // seulement depuis notre page
    if (req.headers.origin !== 'http://' + req.headers.host || !/^application\/json/.test(req.headers['content-type'] || '')) { res.writeHead(403).end(); return; }
    let corps = ''; req.on('data', d => { corps += d; if (corps.length > 100_000) req.destroy(); });
    req.on('end', () => { let ok = false; try { ok = traiter(JSON.parse(corps)); } catch { /* demande illisible */ } res.writeHead(ok ? 200 : 400, { ...entetes, 'Content-Type': 'application/json; charset=utf-8' }).end(aOuvrir ? JSON.stringify({ ...JSON.parse(releve()), ouvrir: aOuvrir }) : releve()); aOuvrir = ''; }); return;
  }
  const f = { '/': ['index.html', 'text/html'], '/bureau.js': ['bureau.js', 'text/javascript'], '/dessin.js': ['dessin.js', 'text/javascript'], '/chats.js': ['chats.js', 'text/javascript'], '/office.js': ['office.js', 'text/javascript'], '/actions.js': ['actions.js', 'text/javascript'], '/memoire.js': ['memoire.js', 'text/javascript'], '/lanceur.js': ['lanceur.js', 'text/javascript'], '/accueil.js': ['accueil.js', 'text/javascript'], '/dictee.js': ['dictee.js', 'text/javascript'], '/repondre.js': ['repondre.js', 'text/javascript'], ...Object.fromEntries(THEMES.map(t => [`/apercus/${t}.png`, [`apercus/${t}.png`, 'image/png']])), '/recherche.js': ['recherche.js', 'text/javascript'], '/medias.js': ['medias.js', 'text/javascript'], '/bilan.js': ['bilan.js', 'text/javascript'], '/changements.js': ['changements.js', 'text/javascript'], '/lire.js': ['lire.js', 'text/javascript'], '/veille.js': ['veille.js', 'text/javascript'], '/maj.js': ['maj.js', 'text/javascript'], '/maj.css': ['maj.css', 'text/css'], '/semaine.js': ['semaine.js', 'text/javascript'], '/onglets.js': ['onglets.js', 'text/javascript'], '/serieux.js': ['serieux.js', 'text/javascript'], '/serieux.css': ['serieux.css', 'text/css'], '/reglages.js': ['reglages.js', 'text/javascript'], '/reglages.css': ['reglages.css', 'text/css'] }[url];
  if (!f) { res.writeHead(404).end(); return; }
  fs.readFile(path.join(ICI, f[0]), (e, d) => e ? res.writeHead(500).end() : res.writeHead(200, { ...entetes, 'Content-Type': f[1] + '; charset=utf-8' }).end(url === '/' ? String(d).replace('<html ', `<html ${habit(lireSuivi(Date.now()).theme)} `) : d)); // le thème est dans la page dès l'ouverture, sans éclair sombre
});
serveur.on('error', e => {
  console.error(e.code === 'EADDRINUSE' ? `Open Space est déjà ouvert : http://localhost:${PORT}` : e.message);
  process.exit(1);
});
(function ronde() { releverProcessus(); setTimeout(ronde, W.machine().length ? 15_000 : 30_000); })(); // tasklist est lourd : on ne serre que quand Unreal travaille, pour annoncer vite la fin
serveur.listen(PORT, '127.0.0.1', () => console.log(APP ? `THEME ${lireSuivi(Date.now()).theme}\nPORT ${serveur.address().port}` : `Open Space est ouvert : http://localhost:${PORT}`));
if (APP) {
  setTimeout(() => demander('indexer'), 20_000); // l'index est prêt avant la première recherche
  let battement = Date.now(); setInterval(() => { const t = Date.now(); if (t - battement > MIN) veille = { de: battement, a: t }; battement = t; releve(); annoncer(dernier.taches, t); }, 5000); // les notifications ne dépendent pas de la page, ralentie par Windows quand elle est cachée
  let recu = ''; process.stdin.setEncoding('utf8').on('data', d => { // l'app transmet les clics sur les notifications
    recu += d; const l = recu.split('\n'); recu = l.pop().slice(-2000); for (const x of l) try { traiter(JSON.parse(x), Date.now(), true); } catch { /* ligne illisible */ }
  }).on('end', () => process.exit(0)).on('error', () => process.exit(0));
}
