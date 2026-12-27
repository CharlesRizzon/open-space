// Organiser le travail : projets connus, liens préremplis, file d'attente, résumé d'absence, gros logiciels ouverts.
import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { estLogiciel, reconnaitre } from './logiciels.mjs';

const MIN = 60_000, HEURE = 60 * MIN;
const JOURNEE = 12 * HEURE;

// ---------- Projets où lancer une conversation ----------
// Le dossier vient toujours des traces de Claude, de Codex et d'Antigravity, ou du sélecteur de Windows : la page ne donne qu'un nom, jamais un chemin.
let connus = { t: 0, liste: [] };
export const oublierProjets = () => { connus.t = 0; };
export function projets(lieux, { projet, racine }) { // lieux : () => [{ cwd, t, ajoute }]
  if (Date.now() - connus.t < 30_000) return connus.liste;
  const m = new Map();
  for (const { cwd, t, ajoute } of lieux()) {
    const dossier = racine(cwd), nom = projet(cwd); if (!dossier || nom === 'Hors projet' || /^[a-z]:\\windows(\\|$)/i.test(dossier)) continue;
    const v = m.get(nom); if (v && v.t >= t) continue;
    let s; try { if (!fs.statSync(dossier).isDirectory()) continue; s = fs.statSync(path.join(dossier, '.git'), { throwIfNoEntry: false }); } catch { continue; }
    if (s?.isFile() && !ajoute) continue; // une copie de travail de Git : on lance dans le projet lui-même
    m.set(nom, { nom, dossier, t });
  }
  connus = { t: Date.now(), liste: [...m.values()].sort((a, b) => b.t - a.t) };
  return connus.liste;
}

// ---------- Liens ----------
// Claude, Codex et Antigravity remplissent la zone de message sans l'envoyer. Claude coupe vers 14 000 caractères, et Windows a accepté 28 000 caractères de lien à l'essai.
const TEXTE_MAX = 13_000, LIEN_MAX = 28_000;
// L'app Gemini ne reçoit ni texte ni dossier : la page copie la demande, et ce lien ouvre l'app (Programme.cs) ou son site.
export const GEMINI = 'https://gemini.google.com/app', geminiLa = () => fs.existsSync(path.join(process.env.LOCALAPPDATA || '', 'Google', 'Gemini', 'Gemini.exe'));
const EQUIPES = ['claude', 'codex', 'antigravity', 'gemini'];
export const equipeDe = e => EQUIPES.includes(e) ? e : 'claude';
export function lienNeuf({ equipe, dossier, texte, numero }) { // numero : celui du projet chez Antigravity
  if (equipe === 'gemini') return GEMINI;
  if (equipe === 'antigravity') { const p = [texte && `prompt=${encodeURIComponent(texte)}`, numero && `project=${encodeURIComponent(numero)}`].filter(Boolean); return 'antigravity://open' + (p.length ? '?' + p.join('&') : ''); }
  const [base, cle, message] = equipe === 'codex' ? ['codex://threads/new', 'path', 'prompt'] : ['claude://code/new', 'folder', 'q'], p = [];
  if (texte) p.push(`${message}=${encodeURIComponent(texte)}`);
  if (dossier && fs.existsSync(dossier)) p.push(`${cle}=${encodeURIComponent(dossier)}`);
  return p.length ? `${base}?${p.join('&')}` : base;
}
export const tient = texte => { try { return texte.length <= TEXTE_MAX && encodeURIComponent(texte).length < LIEN_MAX - 1000; } catch { return false; } }; // un caractère coupé en deux est refusé

// ---------- Relais ----------
// Le résumé demandé à l'ancienne conversation est lu dans sa réponse : plus besoin de le copier.
export function resumeDe(texte) {
  const t = String(texte || ''), i = t.search(/Relais d['’]une conversation précédente/i), o = i < 0 ? null : [...t.slice(0, i).matchAll(/^(`{3,})[^\n`]*\n/gm)].at(-1); if (!o) return null;
  const debut = o.index + o[0].length, fin = [...t.slice(debut).matchAll(/^(`{3,})\s*$/gm)].at(-1); if (!fin) return null; // jusqu'à la dernière clôture : le résumé peut contenir ses propres blocs de code
  const r = t.slice(debut, debut + fin.index).trim(); return r && tient(r) ? r : null;
}

// ---------- File d'attente ----------
// Une note est une tâche écrite mais pas lancée. La première d'un projet est proposée dès que plus aucun agent n'y travaille.
let retiree = null; // la dernière note retirée, pour « Annuler »
export function propre(v, vide = false) { // vide : accepte une demande sans texte
  const texte = String(v?.texte ?? '').trim(); if (!texte && !vide || !tient(texte)) return null;
  return { texte, projet: typeof v.projet === 'string' ? v.projet : '', equipe: equipeDe(v.equipe), lourd: v.lourd === true };
}
export function noter(S, v, now) {
  const n = propre(v); if (!n) return false; const i = S.file.findIndex(x => x.id === v.id);
  if (i >= 0) S.file[i] = { ...S.file[i], ...n }; else if (S.file.length >= 200) return false; else S.file.push({ id: 'note' + now.toString(36) + Math.random().toString(36).slice(2, 5), t: now, ...n });
  return true;
}
export function retirer(S, id) {
  const i = S.file.findIndex(x => x.id === id); if (i < 0) return null; retiree = { i, note: S.file[i] }; S.file.splice(i, 1); return retiree.note;
}
export function remettre(S, id) {
  if (retiree?.note.id !== id) return false; S.file.splice(Math.min(retiree.i, S.file.length), 0, retiree.note); retiree = null; return true;
}
export const libre = (projet, agents) => !agents.some(a => a.projet === projet && a.etat !== 'pause');
// Une tâche lourde attend aussi qu'Unreal ait fini, quel que soit le projet, et une seule est proposée à la fois. Pendant ce temps, les tâches légères du projet passent devant.
export function file(S, agents, occupe = travaux.length > 0) {
  const vus = new Set();
  return S.file.map(n => { const place = !n.projet || !vus.has(n.projet) && libre(n.projet, agents), attend = place && !!n.lourd && occupe; if (!attend) vus.add(n.projet); if (n.lourd && place) occupe = true; return { ...n, pret: place && !attend, attend: attend || undefined }; });
}
export const suivante = (S, projet, agents) => file(S, agents).find(n => n.projet === projet && n.pret) || null;
export const lourdePrete = (S, agents) => file(S, agents).find(n => n.lourd && n.pret) || null;

// ---------- Absence ----------
// L'app Windows signale un retour après dix minutes sans clavier ni souris. Le résumé se vide à mesure que tu traites ses lignes.
export function retour(S, v, now) {
  const de = Number(v?.de), a = Number(v?.a); if (!(de > 0 && a > de && a <= now + MIN)) return false;
  S.absence = { de: S.absence && now - S.absence.a < JOURNEE ? Math.min(S.absence.de, de) : de, a }; return true; // un résumé pas encore lu est prolongé
}
export function absence(S, taches, now) {
  const x = S.absence; if (!x) return null; if (now - x.a > JOURNEE) { S.absence = null; return null; }
  const l = taches.filter(q => q.t >= x.de && q.t <= x.a && q.geste !== 'tard' && !(q.type === 'fini' && (q.parent || q.enCours)));
  const rang = q => q.panne ? 0 : q.type === 'question' ? 1 : 2;
  return l.length ? { ...x, lignes: l.sort((p, q) => rang(p) - rang(q) || q.t - p.t).map(q => ({ id: q.id, nom: q.nom, projet: q.projet, etat: ['panne', 'question', 'fini'][rang(q)], texte: q.texte, lien: !!q.lien })) } : null;
}

// ---------- Machine ----------
// Les gros logiciels ouverts, reconnus à leur ligne de commande (logiciels.mjs). Une seule tâche Unreal lourde à la fois sur ce PC : sa fin s'annonce.
let ouverts = new Map(), travaux = [], vuPids = '', vide = 0, depuis = 0, bilan = null; // ouverts : pid -> { nom, quoi, projet, t }, ou null si ce n'en est pas un
function lignes(pids) { // ligne de commande et heure de départ, demandées seulement quand les processus changent
  const c = `[Console]::OutputEncoding=[Text.Encoding]::UTF8;Get-CimInstance Win32_Process -Filter "${pids.map(p => `ProcessId=${Number(p)}`).join(' or ')}"|%{[pscustomobject]@{p=$_.ProcessId;n=$_.Name;l=$_.CommandLine;t=([DateTimeOffset]$_.CreationDate).ToUnixTimeMilliseconds()}}|ConvertTo-Json -Compress`;
  return new Promise(r => execFile('powershell', ['-NoProfile', '-NonInteractive', '-Command', c], { windowsHide: true, timeout: 20_000, maxBuffer: 4e6 }, (e, s) => { try { r(e ? null : [JSON.parse(s || '[]')].flat()); } catch { r(null); } }));
}
export async function surveillerMachine(processus, now = Date.now()) { // renvoie ce qu'Unreal vient de finir, sinon null
  const l = [...processus].filter(([, n]) => estLogiciel(n)), cle = l.map(([p]) => p).sort().join();
  if (cle !== vuPids || vide) {
    const d = l.length ? await lignes(l.map(([p]) => p)) : [], m = new Map(l.map(([p]) => [p, null]));
    for (const x of d || l.map(([p, n]) => ({ p, n }))) { const q = reconnaitre(x.n, x.l || ''); if (q) m.set(x.p, { ...q, t: Number(x.t) || now }); }
    ouverts = m; vuPids = d ? cle : '';
  }
  const m = new Map(); for (const [pid, x] of ouverts) { if (x?.nom !== 'Unreal') continue; const k = x.quoi + '|' + x.projet, v = m.get(k); m.set(k, { quoi: x.quoi || 'Éditeur', projet: x.projet, t: Math.min(x.t, v?.t ?? x.t), pids: [...(v?.pids || []), pid] }); }
  const actuels = [...m.values()].sort((a, b) => a.t - b.t);
  if (actuels.length) { if (!travaux.length) depuis = now; travaux = bilan = actuels; vide = 0; return null; }
  if (!travaux.length) return null; vide ||= now; if (now - vide < 10_000) return null; // entre deux étapes d'un même script, Unreal disparaît quelques secondes
  const fini = now - depuis > MIN ? bilan : null; travaux = []; vide = 0; return fini;
}
export const logiciels = () => ouverts;
export const nouveau = progs => progs.some(p => estLogiciel(p[3]) && !ouverts.has(p[0])); // progs : ceux de conso.mjs
export const machine = seuls => travaux.filter(t => !seuls || t.pids.some(p => seuls.has(p))).map(({ pids, ...t }) => t); // seuls : les programmes qu'aucun agent n'a lancés
export const titreTravail = t => t.projet ? `${t.quoi} de ${t.projet}` : `${t.quoi} Unreal`;
