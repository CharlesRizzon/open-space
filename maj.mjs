// Mise à jour : la dernière version publiée sur GitHub est téléchargée en silence, vérifiée avec son empreinte, puis rangée dans les réglages.
// L'app Windows la pose à sa prochaine ouverture, ou tout de suite sur ton clic (MiseAJour, dans app/Programme.cs).
// Le numéro de version et les notes viennent de NOUVEAUTES.md, et de lui seul.
import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { telecharger } from './dictee.mjs';

const DEPOT = 'CharlesRizzon/open-space', FICHIER = 'Open-Space.zip'; // le même nom que dans app/publier.mjs
export const PAGE = `https://github.com/${DEPOT}/releases/latest`; // la même adresse que dans app/Programme.cs
const API = `https://api.github.com/repos/${DEPOT}/releases/latest`;
const PREMIERE = 30_000, ENSUITE = 4 * 3600_000; // première vérification après l'ouverture, puis toutes les quatre heures

// « ## 1.2.0 · 27 décembre 2026 », puis le texte : la plus récente en haut.
export function lireNotes(texte) {
  return String(texte).replace(/\r/g, '').split(/^(?=## \d+\.\d+\.\d+)/m).map(b => b.match(/^## (\d+\.\d+\.\d+)(?: · (.+))?\n([\s\S]*)$/)).filter(Boolean).map(([, version, date = '', t]) => ({ version, date, texte: t.trim() }));
}
export function comparer(a, b) { const x = a.split('.').map(Number), y = b.split('.').map(Number); return x[0] - y[0] || x[1] - y[1] || x[2] - y[2]; }
// Ce que GitHub répond -> la version à prendre, ou null si rien n'est sûr : sans empreinte, ou rangée ailleurs que dans notre dépôt.
export function lirePublication(j, base = `https://github.com/${DEPOT}/releases/download/`) {
  const version = /^v(\d+\.\d+\.\d+)$/.exec(j?.tag_name || '')?.[1], f = Array.isArray(j?.assets) && j.assets.find(a => a?.name === FICHIER), sha = /^sha256:([0-9a-f]{64})$/.exec(f?.digest || '')?.[1];
  return version && sha && f.size > 0 && String(f.browser_download_url).startsWith(base) && !j.draft && !j.prerelease ? { version, url: f.browser_download_url, taille: f.size, sha, texte: String(j.body || '').trim() } : null;
}

export function miseAJour(DONNEES, ICI, { actif = false, api = API, base } = {}) {
  const D = path.join(DONNEES, 'maj'), PRETE = path.join(D, 'prete.txt'), ECHEC = path.join(D, 'echec.txt');
  let notes = []; try { notes = lireNotes(fs.readFileSync(path.join(ICI, 'NOUVEAUTES.md'), 'utf8')); } catch { /* sans notes, pas de version : rien ne se met à jour */ }
  const version = notes[0]?.version || ''; actif &&= !!version;
  const lire = f => { try { return fs.readFileSync(f, 'utf8').trim(); } catch { return ''; } }, exe = v => path.join(D, v, 'Open Space', 'Open Space.exe');
  const prete = () => { const v = lire(PRETE); return /^\d+\.\d+\.\d+$/.test(v) && version && comparer(v, version) > 0 && fs.existsSync(exe(v)) ? v : ''; };
  const echouee = () => { const v = lire(ECHEC).split('\n')[0]; return /^\d+\.\d+\.\d+$/.test(v) && version && comparer(v, version) > 0 ? v : ''; }; // l'app n'a pas réussi à la poser, et a gardé l'ancienne
  let neuve = null, etape = '', pct = 0, erreur = '', vue = 0, enCours = null, minuteur;

  // Reste d'une version déjà posée, ou d'un téléchargement dépassé.
  function nettoyer(garder) {
    let l = []; try { l = fs.readdirSync(D); } catch { return; }
    for (const n of l) { const v = n.match(/^\d+\.\d+\.\d+/)?.[0]; if (v ? v === garder : n === 'prete.txt' ? prete() : echouee()) continue; try { fs.rmSync(path.join(D, n), { recursive: true, force: true }); } catch { /* encore ouvert : à la prochaine vérification */ } }
  }
  async function chercher(encore) {
    const r = await fetch(api, { headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'Open-Space' }, signal: AbortSignal.timeout(20_000) });
    if (r.status === 404) { neuve = null; vue = Date.now(); return; } // rien de publié
    if (!r.ok) throw new Error(`GitHub a répondu ${r.status}`);
    const p = lirePublication(await r.json(), base); vue = Date.now(); neuve = p && comparer(p.version, version) > 0 ? p : null;
    if (encore) fs.rmSync(ECHEC, { force: true });
    nettoyer(neuve?.version || prete()); if (!neuve || prete() === neuve.version || echouee() === neuve.version) return;
    etape = 'telechargement'; pct = 0; fs.mkdirSync(D, { recursive: true });
    const { version: v, sha } = neuve, zip = path.join(D, `${v}-${sha.slice(0, 12)}.zip`), essai = path.join(D, v + '.tmp');
    await telecharger(neuve, zip, n => { pct = Math.floor(n / p.taille * 100); });
    fs.rmSync(essai, { recursive: true, force: true }); fs.mkdirSync(essai);
    await promisify(execFile)(path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe'), ['-xf', zip, '-C', essai], { windowsHide: true });
    for (const f of ['Open Space.exe', 'moteur/node.exe', 'moteur/serveur.mjs']) if (!fs.existsSync(path.join(essai, 'Open Space', f))) throw new Error('la version reçue est incomplète');
    fs.rmSync(path.join(D, v), { recursive: true, force: true }); fs.renameSync(essai, path.join(D, v)); fs.rmSync(zip, { force: true });
    fs.writeFileSync(PRETE + '.tmp', v); fs.renameSync(PRETE + '.tmp', PRETE); // en dernier : l'app ne regarde que lui
  }
  function verifier(encore = false) { // la promesse se termine avec la vérification, réussie ou non : etat() dit ce qu'il en est
    if (!actif) return Promise.resolve(); clearTimeout(minuteur);
    return enCours ||= chercher(encore).then(() => { erreur = ''; }, e => { erreur = /ENOTFOUND|EAI_AGAIN/.test(e.cause?.code) ? 'pas de connexion à Internet' : e.name === 'TimeoutError' ? 'GitHub ne répond pas' : e.message; }).finally(() => { etape = ''; enCours = null; minuteur = setTimeout(verifier, ENSUITE); minuteur.unref(); });
  }
  if (actif) { minuteur = setTimeout(verifier, PREMIERE); minuteur.unref(); }

  return {
    version, verifier, prete,
    etat() { const p = prete(), e = !p && echouee(); return { version, actif, etat: etape || (p ? 'prete' : e ? 'echec' : enCours ? 'verification' : ''), neuve: etape ? neuve?.version || '' : p || e || '', pct, erreur, vue }; },
    notes() { const v = prete(); return { version, notes, neuve: v ? { version: v, texte: neuve?.version === v && neuve.texte || (lireNotes(lire(path.join(D, v, 'Open Space', 'moteur', 'NOUVEAUTES.md')))[0]?.texte ?? '') } : null }; },
  };
}
