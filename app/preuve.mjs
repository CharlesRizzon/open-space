// Retient la version que publier.mjs vient de vérifier en entier, pour que « --publier » envoie ce fichier-là sans tout refaire.
// Elle ne vaut que pour le même contenu, essayé depuis la même version publiée, et pendant un jour. Sinon publier.mjs recommence tout.
import { createHash } from 'node:crypto'; import fs from 'node:fs'; import path from 'node:path';
const JOUR = 24 * 3600e3, noms = d => ({ zip: path.join(d, 'Open-Space.zip'), fiche: path.join(d, 'preuve.json') }), empreinte = f => createHash('sha256').update(fs.readFileSync(f)).digest('hex');

export function oublier(dossier) { fs.rmSync(dossier, { recursive: true, force: true }); }

// La fiche s'écrit en dernier : une copie coupée en route ne compte pas.
export function garder(dossier, zip, { arbre, depuis }, quand = Date.now()) {
  oublier(dossier); fs.mkdirSync(dossier, { recursive: true }); const n = noms(dossier); fs.copyFileSync(zip, n.zip);
  fs.writeFileSync(n.fiche, JSON.stringify({ arbre, depuis, quand, empreinte: empreinte(n.zip) }));
}

// Le fichier vérifié, ou null au moindre doute.
export function retrouver(dossier, { arbre, depuis }, maintenant = Date.now()) {
  try {
    const n = noms(dossier), p = JSON.parse(fs.readFileSync(n.fiche, 'utf8')), age = maintenant - p.quand;
    return arbre && depuis && p.arbre === arbre && p.depuis === depuis && age >= 0 && age < JOUR && p.empreinte === empreinte(n.zip) ? n.zip : null;
  } catch { return null; }
}
