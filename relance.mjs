// Relancer un essai depuis la fiche. Avec depart.mjs et repondre.mjs, seul endroit où Open Space lance quelque chose dans un projet, et seulement sur ton clic.
// La page n'envoie qu'une clé : la commande vient du journal, telle que l'agent l'a déjà lancée, sans ce qui l'entourait. Au moindre doute, pas de bouton.
import fs from 'node:fs';
import { spawn, spawnSync } from 'node:child_process';
import { juger } from './bilan.mjs';

const DUREE_MAX = 10 * 60_000, GARDE = 200_000, MONTRE = 4000;
const RISQUE = /[$`<>|&;(){}%!^\r\n]/, VEILLE = /watch|--(?:ui|debug|headed|inspect\S*|serve)\b/i, ECRIT = /(?:^|\s)(?:-u|--(?:update|fix|write|unsafe)\S*)(?=\s|=|$)|:(?:fix|write|update)\b/i;
export function commandeDe(e) { // { ligne, env }, ou null si on ne sait pas la relancer sans risque
  if (e.genre === 'build' || !e.connu || e.boucle || /unreal/i.test(e.nom)) return null; // Unreal et les builds sont lourds : ils restent aux agents
  let t = String(e.commande || '').replace(/\s\d?>\s*(?:&\d|\/dev\/null|\$null)(?=\s|$)/g, '').trim(); const env = {};
  for (let m; (m = t.match(/^(?:&|timeout\s+\S+|time|call|exec|command)\s+/)) || (m = t.match(/^([A-Za-z_]\w*)=("[^"]*"|'[^']*'|[^\s"']*)\s+/)); t = t.slice(m[0].length)) if (m[1]) { env[m[1]] = m[2].replace(/^(["'])(.*)\1$/, '$2'); if (RISQUE.test(env[m[1]])) return null; }
  t = t.replace(/'([^'"]*)'/g, '"$1"'); if (RISQUE.test(t) || VEILLE.test(t) || ECRIT.test(t) || /'|\\"/.test(t) || (t.match(/"/g) || []).length % 2) return null;
  if (/[*?[\]]/.test(t) && !/^node(?:\.exe)?\s/.test(t)) return null; // cmd ne développe pas les étoiles ; Node le fait lui-même
  return { ligne: t.replace(/(^|[\s"=])\/([a-z])(?=\/)/gi, '$1$2:').replace(/^"[^"]*"|^\S+/, m => m.replaceAll('/', '\\')), env };
}
export const relancable = essais => essais.length > 0 && essais.length <= 5 && essais.every(e => e.dossier && commandeDe(e) && fs.existsSync(e.dossier));

const faits = new Map(); let cours = null; // faits : id -> essais relancés, dans la forme de ceux du journal ; cours : { id, cle, pid }
export const enCours = () => cours && { id: cours.id, cle: cours.cle };
export const relances = id => faits.get(id) || [];
const tuer = pid => { if (pid) spawnSync('taskkill', ['/PID', String(pid), '/T', '/F'], { windowsHide: true }); };
process.on('exit', () => tuer(cours?.pid)); // l'app se ferme : l'essai aussi
function executer({ ligne, env }, cwd) { // { code, sortie, coupe }
  return new Promise(rendre => {
    const e = { ...process.env, CI: '1', NoDefaultCurrentDirectoryInExePath: '1', ...env }; for (const k of Object.keys(e)) if (/^BUREAU_|^NODE_TEST_CONTEXT$|^PORT$/.test(k) && !(k in env)) delete e[k]; // CI : les outils passent une fois et s'arrêtent, sans rien réécrire
    let sortie = '', coupe = false, fini = false; const rendu = code => { if (fini) return; fini = true; clearTimeout(garde); rendre({ code, sortie, coupe }); };
    const p = spawn(process.env.ComSpec || 'cmd.exe', ['/d', '/s', '/c', `"${ligne}"`], { cwd, env: e, windowsHide: true, windowsVerbatimArguments: true, stdio: ['ignore', 'pipe', 'pipe'] }), garde = setTimeout(() => { coupe = true; tuer(p.pid); }, DUREE_MAX); cours.pid = p.pid;
    for (const s of [p.stdout, p.stderr]) s.setEncoding('utf8').on('data', d => { sortie = (sortie + d).slice(-GARDE); });
    p.on('error', err => { sortie += err.message; rendu(null); }); p.on('close', rendu);
  });
}
export function relancer(id, cle, essais) { // faux si un autre essai tourne déjà : un seul à la fois, pour ne pas charger le PC
  if (cours || !relancable(essais)) return false; cours = { id, cle, pid: 0 };
  (async () => {
    const vus = new Map();
    for (const e of essais) {
      const c = commandeDe(e), k = c.ligne + '|' + e.dossier, t = Date.now(); if (!vus.has(k)) vus.set(k, await executer(c, e.dossier));
      const r = vus.get(k), y = { ...e, filtre: '', temoin: null, seul: true, code: true, t, relance: true }; y.etat = r.coupe || r.code === null ? 'inconnu' : juger([y], r.code, r.sortie)[0];
      y.sortie = (r.sortie.replace(/\x1b\[[\d;?]*[A-Za-z]/g, '').replace(/\r\n?/g, '\n').trimEnd().slice(-MONTRE) + (r.coupe ? '\nArrêté au bout de 10 minutes.' : '')).trim();
      if (faits.size > 50 && !faits.has(id)) faits.delete(faits.keys().next().value); faits.set(id, [...relances(id), y].slice(-20));
    }
  })().catch(e => console.error('relance', e)).finally(() => { cours = null; });
  return true;
}
