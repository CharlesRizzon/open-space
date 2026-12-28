'use strict';
// La fiche de fin de tâche, sous une carte : tests, à relancer d'un clic, fichiers changés, à ouvrir (changements.js), et ce qu'il te reste à essayer.
// Chargé avant bureau.js, qui appelle poserBilans à chaque dessin de la liste.
const fiches = new Map(); // id -> { t, vu, bilan, ouverte, sortie : l'essai dont on lit la sortie, zone }
const NOM_ESSAI = { tests: ['Tests réussis', 'Tests échoués', 'Tests lancés, résultat inconnu'], build: ['Build réussi', 'Build échoué', 'Build lancé, résultat inconnu'], controle: ['Contrôle réussi', 'Contrôle échoué', 'Contrôle lancé, résultat inconnu'] };
const pluriel = (n, mot) => `${n} ${mot}${n > 1 ? 's' : ''}`;
function ligneEssai(e, d) {
  const court = d.bilan.relance === e.cle && !!e.cle;
  const k = ['reussi', 'echoue', 'inconnu'].indexOf(e.etat), x = elt('p', e.etat === 'reussi' && e.avant ? 'inconnu' : e.etat, elt('i', '', ['✓', '✕', '?'][e.avant ? 2 : k]), elt('span', '', NOM_ESSAI[e.genre][k] + (e.avant ? ', avant les derniers changements' : ''), elt('small', '', ` ${e.nom}${e.ou ? `, ${e.ou}` : ''}${e.relance ? `, relancé ${heureEssai(e.relance)}` : ''}`)));
  const actions = [court ? elt('small', '', 'Relance en cours…') : e.relancable && bouton('relancer', e.cle, 'Relancer', d.bilan.relance ? 'Un autre essai tourne déjà' : "Relance la commande de l'agent, sur ce PC", !!d.bilan.relance), e.sortie && !court && bouton('sortie', e.cle, d.sortie === e.cle ? 'Cacher la sortie' : 'Voir la sortie')].filter(Boolean); if (actions.length) x.lastChild.append(elt('span', 'f-actions', ...actions)); if (e.sortie && d.sortie === e.cle && !court) x.append(elt('pre', '', e.sortie));
  x.title = e.etat === 'inconnu' && !e.relance ? "Le journal ne montre ni le bilan de l'outil, ni un code de sortie sûr." : e.n > 1 ? `Lancé ${e.n} fois. Seul le dernier résultat compte.` : ''; return x;
}
const bouton = (g, cle, t, titre = '', eteint = false) => { const b = elt('button', '', t); b.dataset.fiche = g; b.dataset.cle = cle; b.title = titre; b.disabled = eteint; return b; }, heureEssai = t => 'à ' + new Date(t).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
function dessinerFiche(d) {
  const b = d.bilan, l = [], simple = s => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim(), dit = simple(d.zone.parentNode?.querySelector('.act')?.textContent || ''); if (!b) { d.zone.hidden = true; return; }
  if (b.bloque?.length) l.push(elt('p', 'blocage', elt('i', '', '!'), elt('span', '', 'Vérification bloquée', ...b.bloque.map(s => elt('small', '', ' · ' + s)))));
  for (const r of b.refus || []) l.push(elt('p', 'inconnu', elt('i', '', '×'), elt('span', '', r.outil + ' · ' + r.n + ' refus', elt('small', '', ' · ' + r.motif))));
  l.push(...[...b.essais].sort((x, y) => ['echoue', 'inconnu', 'reussi'].indexOf(x.etat) - ['echoue', 'inconnu', 'reussi'].indexOf(y.etat)).slice(0, 3).map(e => ligneEssai(e, d)));
  if (b.nonLance) l.push(elt('p', 'inconnu', elt('i', '', '!'), elt('span', '', 'Code changé, aucun test lancé')));
  if (b.total) {
    const f = elt('button', '', elt('i', '', '±'), elt('span', '', pluriel(b.total, 'fichier') + (b.total > 1 ? ' changés' : ' changé'))); f.setAttribute('aria-expanded', d.ouverte); f.title = b.ancien ? "Avant ton dernier message, qui n'a rien changé" : ''; l.push(f);
    if (d.ouverte) l.push(elt('ul', '', ...b.fichiers.map(x => { return elt('li', x.sorte, bouton('voir', x.cle, x.nom, 'Voir ce qui a changé')); }), b.total > b.fichiers.length && elt('li', 'reste', `et ${b.total - b.fichiers.length} de plus`), b.flou && elt('li', 'reste', "Des commandes ont pu en changer d'autres.")));
  }
  for (const s of b.reste) if (!dit.includes(simple(s).slice(0, 60))) l.push(elt('p', 'essayer', elt('i', '', '→'), elt('span', '', s))); // déjà dit par la carte : on ne répète pas
  const foyer = d.zone.contains(document.activeElement) && document.activeElement.dataset; d.zone.replaceChildren(...l); d.zone.hidden = !l.length; if (foyer) (foyer.fiche && d.zone.querySelector(`[data-fiche="${foyer.fiche}"][data-cle="${foyer.cle}"]`) || d.zone.querySelector('button'))?.focus({ preventScroll: true });
}
async function chargerFiche(id, d) {
  if (Date.now() - d.t < (d.bilan?.relance ? 1500 : 15000)) return; d.t = Date.now(); let r;
  try { r = DEMO ? bilanDemo(id) : await (await fetch('/api/bilan?id=' + encodeURIComponent(id), { signal: AbortSignal.timeout(15000) })).json(); } catch { return; } // on garde la fiche d'avant
  const vu = JSON.stringify(r); if (vu !== d.vu) { d.vu = vu; d.bilan = r; dessinerFiche(d); }
  if (r?.relance && !DEMO) setTimeout(() => chargerFiche(id, d), 2000); // un essai relancé tourne : on suit de près
}
async function relancerFiche(id, d, cle) {
  d.sortie = ''; if (DEMO) { d.bilan = { ...d.bilan, relance: cle }; dessinerFiche(d); setTimeout(() => { d.bilan = { ...d.bilan, relance: null, essais: d.bilan.essais.map(e => e.cle === cle ? { ...e, etat: 'reussi', avant: undefined, relancable: undefined, relance: Date.now(), sortie: 'ℹ pass 12\nℹ fail 0' } : e) }; dessinerFiche(d); }, 1500); return; }
  if (!await envoyer('relancerEssai', id, cle)) { info.hidden = false; info.textContent = "L'essai n'a pas pu être relancé. Un autre tourne peut-être déjà."; } d.t = 0; chargerFiche(id, d);
}
function poserBilans(zone) {
  for (const li of zone.querySelectorAll('li.tache')) {
    const id = li.querySelector(':scope > .corps')?.dataset.id; if (!id) continue; let d = fiches.get(id);
    if (!d) {
      if (fiches.size > 60) fiches.clear(); d = { t: 0, vu: '', bilan: null, ouverte: false, sortie: '', zone: elt('div', 'fiche') }; d.zone.hidden = true; fiches.set(id, d); const f = d;
      f.zone.addEventListener('click', e => { e.stopPropagation(); const b = e.target.closest('button'), g = b?.dataset.fiche; if (!b) return; if (g === 'voir') voirChangements(id, b.dataset.cle); else if (g === 'relancer') relancerFiche(id, f, b.dataset.cle); else { if (g === 'sortie') f.sortie = f.sortie === b.dataset.cle ? '' : b.dataset.cle; else f.ouverte = !f.ouverte; dessinerFiche(f); } });
    }
    const hote = hoteDe(li); if (d.zone.parentNode !== hote) { hote.insertBefore(d.zone, hote.querySelector(':scope > :is(.medias, .relais, .gestes, .sous)')); dessinerFiche(d); }
    chargerFiche(id, d);
  }
}
setInterval(() => { if (!document.hidden) poserBilans(parId('listes')); }, 15000); // un essai lancé en fond peut finir après l'agent

// ---------- Démo ----------
function bilanDemo(id) {
  const n = +id.replace(/\D/g, '') % 4, f = (nom, sorte = 'modifie') => ({ cle: nom, nom, sorte }), vide = { fichiers: [], total: 0, essais: [], reste: [], nonLance: false, flou: false, ancien: false };
  return [{ ...vide, fichiers: [f('src/menu.js'), f('src/pause.js', 'cree'), f('vieux.js', 'supprime')], total: 3, essais: [{ genre: 'tests', nom: 'vitest', etat: 'reussi', n: 2 }, { genre: 'build', nom: 'npm run build', etat: 'reussi', n: 1 }], reste: ['Il reste à essayer la manette dans le menu.'] },
    { ...vide, fichiers: [f('Combat.cpp'), f('Combat.h')], total: 2, nonLance: true, flou: true }, { ...vide, fichiers: [f('app/page.tsx')], total: 1, essais: [{ genre: 'tests', nom: 'npm run test', etat: 'echoue', n: 3, cle: 'a', relancable: true }, { genre: 'controle', nom: 'tsc', etat: 'reussi', n: 1, avant: true, cle: 'b', relancable: true }] }, vide][n];
}
