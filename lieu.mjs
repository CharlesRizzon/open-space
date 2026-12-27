// Où travaille vraiment une conversation ouverte sans choisir de dossier : le projet dont ses commandes et ses fichiers citent les chemins.
import fs from 'node:fs';
import { traduire } from './antigravity.mjs';

const MINI = 5, PART = 2 / 3, TOUS = .1; // pour rattacher : au moins cinq gestes, deux tiers de ceux qui citent un projet, et un dixième de tous (un projet seulement consulté ne compte pas)
const BLOC = 4 * 1024 * 1024, PAR_RELEVE = 64 * 1024 * 1024, LIGNE_MAX = 32 * 1024 * 1024;

// Les chemins complets d'une commande, qu'ils soient écrits à la façon de Windows ou de Git Bash.
export function chemins(texte) {
  const t = String(texte).replace(/[\\/]+/g, '\\');
  return [...t.matchAll(/(?<![\w\\.])(?:([a-z]):|\\([a-z])(?=\\))(\\[^"'`<>|*?:;,\r\n]{2,200})/gi)].map(m => `${(m[1] || m[2]).toUpperCase()}:${m[3]}`);
}
// comptes : projet -> gestes ; gestes : tous, avec ou sans projet. Une conversation déjà rattachée le reste tant que son projet garde la moitié : elle ne change pas d'îlot à chaque geste.
export function dominant(comptes, gestes, actuel = '') {
  let total = 0, nom = '', n = 0; for (const [p, k] of comptes) { total += k; if (k > n && p !== '?') { nom = p; n = k; } }
  const a = comptes.get(actuel) || 0; if (a && a * 2 >= total && a >= gestes * TOUS / 2) return actuel;
  return n >= MINI && n >= total * PART && n >= gestes * TOUS ? nom : '';
}
function outils(ligne, codex, agy) { // les textes de chaque outil lancé dans cette ligne
  let e = JSON.parse(ligne); if (agy) e = traduire(e)[0];
  if (codex) return /^(function_call|custom_tool_call)$/.test(e.payload?.type) ? [String(e.payload.arguments || e.payload.input || '')] : [];
  if (e.type !== 'assistant' || !Array.isArray(e.message?.content)) return [];
  const textes = v => typeof v === 'string' ? [v] : v && typeof v === 'object' ? Object.values(v).flatMap(textes) : [];
  return e.message.content.filter(b => b.type === 'tool_use').map(b => textes(b.input).join('\n'));
}

// projetDe : chemin -> projet, '?' s'il a disparu ou changé de place (il compte dans le total, sans être choisi), ou ''
export function detective(projetDe) {
  const vus = new Map(); let reste = PAR_RELEVE; // journal -> { lu, comptes, gestes, projet, saute }
  return {
    nouveauReleve() { reste = PAR_RELEVE; },
    oublier() { vus.clear(); }, // les projets ont changé : tout est à relire
    lieu(fichier, codex, agy) { // '' tant qu'on ne sait pas
      let v = vus.get(fichier), fd; if (!v) { if (vus.size > 500) vus.clear(); vus.set(fichier, v = { lu: 0, comptes: new Map(), gestes: 0, projet: '', saute: false }); }
      try {
        fd = fs.openSync(fichier, 'r'); const { size } = fs.fstatSync(fd); if (size < v.lu) { v.lu = 0; v.comptes.clear(); v.gestes = 0; v.saute = false; }
        for (let taille = BLOC; v.lu < size && reste > 0;) {
          const b = Buffer.allocUnsafe(Math.min(taille, size - v.lu)), n = fs.readSync(fd, b, 0, b.length, v.lu); if (!n) break; reste -= n; const fin = b.lastIndexOf(10, n - 1) + 1;
          if (!fin) { if (v.lu + n >= size && !v.saute && n < LIGNE_MAX) break; if (v.saute || n >= LIGNE_MAX) { v.saute = true; v.lu += n; taille = BLOC; } else taille *= 2; continue; } // une ligne plus longue que le bloc, souvent une image
          for (let d = 0, f; d < fin; d = f + 1) {
            f = b.indexOf(10, d); if (v.saute) { v.saute = false; continue; }
            const l = b.subarray(d, f); if (!l.includes(codex ? '_call"' : agy ? '"tool_calls"' : '"tool_use"')) continue;
            let g = []; try { g = outils(l.toString(), codex, agy); } catch { /* ligne illisible */ }
            for (const t of g) { v.gestes++; const s = new Set(chemins(t).map(projetDe)); s.delete(''); if (s.size > 1) s.delete('?'); for (const p of s) v.comptes.set(p, (v.comptes.get(p) || 0) + 1); }
          }
          v.lu += fin; taille = BLOC; if (fin < n && v.lu + (n - fin) >= size) break; // la dernière ligne n'est pas finie
        }
        if (reste > 0) v.projet = dominant(v.comptes, v.gestes, v.projet); // tout est lu : on peut trancher
      } catch { /* au prochain relevé */ } finally { if (fd !== undefined) fs.closeSync(fd); }
      return v.projet;
    },
  };
}
