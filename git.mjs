// Les commits à envoyer, par projet. Lecture seule, et sans jamais bloquer un agent qui se sert de Git.
import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';

const MIN = 60_000, DEPOTS = 12;
const git = (dossier, ...args) => new Promise(r => execFile('git', ['--no-optional-locks', '-C', dossier, ...args], { windowsHide: true, timeout: 30_000, maxBuffer: 32e6, env: { ...process.env, GIT_OPTIONAL_LOCKS: '0', GIT_TERMINAL_PROMPT: '0' } }, (e, s) => r(e ? null : s)));
const estDepot = d => fs.existsSync(path.join(d, '.git'));
// Un projet peut réunir plusieurs dépôts, rangés côte à côte dans son dossier. Une copie de travail (.git est un fichier) appartient à un dépôt déjà compté.
export function depotsDe(dossier) {
  if (estDepot(dossier)) return [dossier]; let l = []; try { l = fs.readdirSync(dossier, { withFileTypes: true }); } catch { return []; }
  return l.filter(x => x.isDirectory()).map(x => path.join(dossier, x.name)).filter(d => { try { return fs.statSync(path.join(d, '.git')).isDirectory(); } catch { return false; } }).slice(0, DEPOTS);
}
// Les commits de la branche ouverte qu'aucun dépôt distant n'a : une branche jamais envoyée compte aussi. null : pas de dépôt distant, ou Git ne répond pas.
async function etatDe(d) {
  const distants = await git(d, 'remote'), n = distants?.trim() ? await git(d, 'rev-list', '--count', 'HEAD', '--not', '--remotes') : null;
  return { nom: path.basename(d), branche: (await git(d, 'branch', '--show-current'))?.trim() || '', commits: n === null ? null : Number(n) };
}

const connus = new Map(); let enCours = false; // nom -> { t, pause, depots }
export async function releverGit(projets, now = Date.now()) { // projets : [{ nom, dossier }] ; un dépôt à la fois, et un projet lent moins souvent
  if (enCours) return; enCours = true;
  try {
    const noms = new Set(projets.map(p => p.nom)); for (const n of connus.keys()) if (!noms.has(n)) connus.delete(n);
    for (const { nom, dossier } of projets) {
      const v = connus.get(nom); if (v && now - v.t < v.pause) continue; const debut = Date.now(), depots = [];
      for (const d of depotsDe(dossier)) depots.push(await etatDe(d));
      connus.set(nom, { t: now, pause: Math.max(MIN, 20 * (Date.now() - debut)), depots });
    }
  } finally { enCours = false; }
}
// Seulement les projets, et leurs dépôts, qui ont des commits à envoyer.
export const etatsGit = () => [...connus].map(([projet, v]) => { const depots = v.depots.filter(d => d.commits); return { projet, commits: depots.reduce((n, d) => n + d.commits, 0), depots }; }).filter(p => p.commits);

// Les commits de l'utilisateur entre deux dates, toutes branches locales confondues. Ceux des collègues, récupérés avec la branche, n'y sont pas.
export async function commitsDe(dossier, de, a) {
  const r = await Promise.all(depotsDe(dossier).map(async d => {
    const moi = (await git(d, 'config', 'user.email'))?.trim().toLowerCase(), s = moi && await git(d, 'log', '--branches', '--no-merges', `--since=${new Date(de).toISOString()}`, `--until=${new Date(a).toISOString()}`, '--format=%ct%x09%ae%x09%s');
    return String(s || '').split('\n').filter(Boolean).map(l => l.split('\t')).filter(c => c[1].toLowerCase() === moi).map(([t, , ...titre]) => ({ t: t * 1000, titre: titre.join(' ').slice(0, 160) }));
  }));
  return r.flat().sort((x, y) => y.t - x.t);
}
