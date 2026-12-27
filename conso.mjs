// Qui fait travailler le PC : la part de CPU et de GPU de chaque agent, et le plus gourmand. Les mesures viennent de mesure.ps1.
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { reconnaitre } from './logiciels.mjs';

const VEILLE = 30_000;            // plus personne ne regarde le bureau : la mesure s'arrête
const LISSAGE = .5;               // part du dernier relevé dans la moyenne : les chiffres ne sautent pas
const MONTRE = 2, CACHE = 1;      // en %, seuils pour apparaître et disparaître. Un cœur à fond sur 32 fait 3 %
const GOURMAND = 10, AVANCE = 5;  // en %, le minimum pour être « le plus gourmand », et l'écart qu'il faut pour prendre la place
const TENUE = 10_000;             // un logiciel relancé entre deux étapes garde sa place : l'étiquette ne clignote pas
const NOUS = /^open space\.exe$/i, OUTILLAGE = /^(claude|codex|antigravity|language_server|node_repl|bash|sh|pwsh|powershell|cmd|conhost|git|rg)$/i; // jamais annoncés comme un gros logiciel

// Un programme appartient à la conversation dont il descend, ou dont il porte le numéro quand celui qui l'a lancé est déjà parti (un éditeur, un serveur).
// progs : [pid, père, départ, nom, marque, cpu, { moteur du GPU : part }] ; sessions : pid -> id de l'agent ; ids : agents présents
export function repartir(progs, sessions, ids, moi = 0) {
  const la = new Map(progs.map(p => [p[0], p])), connus = new Map();
  const maitre = p => {
    if (connus.has(p[0])) return connus.get(p[0]); connus.set(p[0], ''); // une boucle s'arrête là
    const x = la.get(p[1]), pere = x && x[2] <= p[2] ? maitre(x) : ''; // un père plus jeune que son fils : le numéro a été repris par un autre
    const r = p[0] === moi || NOUS.test(p[3]) ? '*' : sessions.get(p[0]) || (pere === '*' ? pere : ids.has(p[4]) ? p[4] : pere); // * : Open Space lui-même, même relancé par un agent
    connus.set(p[0], r); return r;
  };
  const agents = new Map(), autres = new Map(), pc = { cpu: 0, gpu: new Map() }, ajouter = (m, k, p) => {
    if (!m.has(k)) m.set(k, { cpu: 0, gpu: new Map(), noms: new Map() }); const c = m.get(k); c.cpu += p[5]; let g = 0;
    for (const [e, v] of Object.entries(p[6] || {})) { c.gpu.set(e, (c.gpu.get(e) || 0) + v); g = Math.max(g, v); }
    const n = nomProg(p[3]); c.noms.set(n, (c.noms.get(n) || 0) + p[5] + g);
  };
  for (const p of progs) {
    pc.cpu += p[5]; for (const [e, v] of Object.entries(p[6] || {})) pc.gpu.set(e, (pc.gpu.get(e) || 0) + v);
    const m = maitre(p); m && m !== '*' ? ajouter(agents, m, p) : ajouter(autres, m ? 'Open Space' : nomProg(p[3]), p);
  }
  const finir = c => ({ cpu: Math.min(100, c.cpu), gpu: Math.min(100, Math.max(0, ...c.gpu.values())), quoi: c.noms && [...c.noms].sort((a, b) => b[1] - a[1])[0][0] }), tout = m => new Map([...m].map(([k, c]) => [k, finir(c)]));
  return { pc: finir(pc), agents: tout(agents), autres: tout(autres), maitres: connus };
}
const nomProg = n => n.replace(/\.exe$/i, '') || 'Windows';

export function lisseur() { // moyenne glissante, puis ce qui mérite d'être montré
  let pc = null, agents = new Map(), autres = new Map(), vus = new Set(), premier = '';
  const suivre = (avant, apres) => { const m = new Map(); for (const k of new Set([...avant.keys(), ...apres.keys()])) { const a = avant.get(k), b = apres.get(k) || { cpu: 0, gpu: 0, quoi: a.quoi }, c = a ? { cpu: a.cpu + (b.cpu - a.cpu) * LISSAGE, gpu: a.gpu + (b.gpu - a.gpu) * LISSAGE, quoi: b.quoi } : b; if (apres.has(k) || c.cpu + c.gpu > .5) m.set(k, c); } return m; };
  const fort = c => c ? Math.max(c.cpu, c.gpu) : 0, tete = m => [...m].sort((a, b) => fort(b[1]) - fort(a[1]))[0];
  return r => {
    pc = suivre(pc ? new Map([['', pc]]) : new Map(), new Map([['', r.pc]])).get(''); agents = suivre(agents, r.agents); autres = suivre(autres, r.autres);
    const montres = new Set(), l = new Map(); for (const [id, c] of agents) { const x = { quoi: c.quoi }; for (const k of ['cpu', 'gpu']) { const cle = k + id; if (c[k] >= (vus.has(cle) ? CACHE : MONTRE)) { montres.add(cle); x[k] = Math.round(c[k]); } } if (x.cpu || x.gpu) l.set(id, x); }
    vus = montres; const t = tete(agents); if (!t || fort(t[1]) < GOURMAND) premier = ''; else if (fort(agents.get(premier)) < GOURMAND || fort(t[1]) >= fort(agents.get(premier)) + AVANCE) premier = t[0];
    if (premier) l.get(premier).premier = true;
    return { agents: l, pc: { cpu: Math.round(pc.cpu), gpu: Math.round(pc.gpu), autres: [...autres].filter(([, c]) => fort(c) >= MONTRE).sort((a, b) => fort(b[1]) - fort(a[1])).slice(0, 4).map(([nom, c]) => ({ nom, cpu: Math.round(c.cpu), gpu: Math.round(c.gpu) })) } };
  };
}

// Les gros logiciels de chaque agent, un par nom, le dernier lancé d'abord. Sans aucun de connu, le programme qui charge vraiment le PC.
// ouverts : pid -> { nom, quoi, t }, tenu par travail.mjs ; charge : id -> { cpu, gpu, quoi } ; seuls : les logiciels qu'aucun agent n'a lancés
export function afficheur() {
  let tenus = new Map();
  return (progs, maitres, ouverts, charge, now = Date.now()) => {
    const vus = new Map(), seuls = new Set(), noter = (id, x) => { if (!vus.has(id)) vus.set(id, new Map()); const m = vus.get(id), v = m.get(x.nom); if (!v || x.t >= v.t) m.set(x.nom, { ...x, vu: now }); };
    for (const p of progs) { const x = ouverts.has(p[0]) ? ouverts.get(p[0]) : reconnaitre(p[3]), id = maitres.get(p[0]); if (x) id && id !== '*' ? noter(id, { nom: x.nom, quoi: x.quoi, t: p[2] }) : seuls.add(p[0]); }
    for (const [id, c] of charge) if (!vus.has(id) && c.quoi && !OUTILLAGE.test(c.quoi) && Math.max(c.cpu || 0, c.gpu || 0) >= (tenus.get(id)?.has(c.quoi) ? AVANCE : GOURMAND)) noter(id, { nom: c.quoi, quoi: '', t: 0 });
    for (const [id, m] of tenus) for (const [n, x] of m) if (now - x.vu < TENUE && !vus.get(id)?.has(n) && (x.t || !vus.has(id))) { if (!vus.has(id)) vus.set(id, new Map()); vus.get(id).set(n, x); }
    tenus = vus; return { seuls, logiciels: new Map([...vus].map(([id, m]) => [id, [...m.values()].sort((a, b) => b.t - a.t).map(({ nom, quoi }) => ({ nom, quoi }))])) };
  };
}

// ---------- Mesure en continu ----------
let sonde = null, regarde = 0, echecs = 0, brut = null, vue = null, lisser = lisseur(), afficher = afficheur();
export function regarder(now = Date.now()) { // la page est affichée : on mesure
  regarde = now; if (sonde || echecs >= 3) return; let reste = '';
  const p = sonde = spawn('powershell', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', path.join(path.dirname(fileURLToPath(import.meta.url)), 'mesure.ps1'), '-Moteur', String(process.pid)], { windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] });
  p.stdout.setEncoding('utf8').on('data', d => { reste += d; const l = reste.split('\n'); reste = l.pop(); for (const x of l) try { brut = JSON.parse(x); vue = null; echecs = 0; } catch { /* ligne illisible */ } if (Date.now() - regarde > VEILLE) p.kill(); });
  let fini = false; const fin = () => { if (fini) return; fini = true; if (Date.now() - regarde <= VEILLE) echecs++; sonde = null; brut = vue = null; lisser = lisseur(); afficher = afficheur(); }; p.on('error', fin).on('exit', fin); // refusée trois fois de suite sur ce PC : on s'en passe
}
export const programmes = () => brut?.p || [];
export function conso(agents, ouverts = new Map()) { // agents : [{ id, pid }]. Rien tant que rien n'est mesuré
  if (!brut) return null; if (!vue) { const r = repartir(brut.p, new Map(agents.filter(a => a.pid).map(a => [a.pid, a.id])), new Set(agents.map(a => a.id)), process.pid); vue = lisser(r); vue.pc.gpuVu = brut.gpu; Object.assign(vue, afficher(brut.p, r.maitres, ouverts, vue.agents)); } return vue;
}
