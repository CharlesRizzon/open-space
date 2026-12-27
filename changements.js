'use strict';
// Les changements d'un agent, fichier par fichier, et tes remarques à lui renvoyer. Un clic sur un fichier de la fiche les ouvre (bilan.js).
// Chargé avant bureau.js. L'app n'envoie rien : tes remarques sont copiées, à coller dans la conversation.
const vueChangements = parId('changements'), feuilleC = parId('c-feuille'), listeC = parId('c-liste'), noteC = parId('c-note');
const remarques = new Map(); // id + tour -> [{ cle, nom, rang, signe, texte, ligne, mot }] ; gardées jusqu'à la fermeture de l'app, oubliées quand l'agent a retravaillé
let regarde = null, demandeC = 0; // { id, r, i, l : les remarques }
const NOTES_C = {
  inconnu: f => f.cache?.plus || f.cache?.moins ? `Une commande a aussi changé ce fichier (+${f.cache.plus} −${f.cache.moins}), sans laisser le détail.` : 'Une commande a changé ce fichier, sans laisser le détail.',
  autre: () => "Ce fichier a aussi changé autrement pendant ce temps : ses changements sont montrés en plusieurs parties.", reecrit: () => "Fichier réécrit en entier : son ancien contenu n'est pas dans le journal.",
  efface: () => "Fichier supprimé. Son contenu n'est pas dans le journal.", deplace: () => 'Fichier déplacé ou renommé.', partout: () => 'Le même remplacement a pu être fait à plusieurs endroits. Un seul est montré.',
};
async function voirChangements(id, cle) {
  const n = ++demandeC; regarde = null; listeC.replaceChildren(); listeC.hidden = true; feuilleC.replaceChildren(elt('p', 'c-vide', 'Lecture…')); parId('c-nom').textContent = 'Changements'; parId('c-rang').textContent = ''; noteC.textContent = ''; basC(); if (!vueChangements.open) vueChangements.showModal();
  let r = null; try { r = DEMO ? changementsDemo(id) : await (await fetch('/api/changements?id=' + encodeURIComponent(id), { signal: AbortSignal.timeout(20000) })).json(); } catch { /* dit plus bas */ }
  if (n !== demandeC || !vueChangements.open) return; if (!r?.fichiers?.length) { feuilleC.replaceChildren(elt('p', 'c-vide', "Les changements n'ont pas pu être lus. Ferme et réessaie.")); return; }
  const k = `${id}|${r.tour}`; for (const x of remarques.keys()) if (x.startsWith(id + '|') && x !== k) remarques.delete(x); if (!remarques.has(k)) remarques.set(k, []);
  for (const x of remarques.get(k)) { const l = r.fichiers.find(f => f.cle === x.cle)?.parties.flat(2) || []; if (l[x.rang]?.[1] !== x.texte) x.rang = l.findIndex(y => y[0] === x.signe && y[1] === x.texte); } // l'agent a continué : la remarque suit sa ligne ; ligne disparue, elle reste dans le message
  regarde = { id, r, i: 0, l: remarques.get(k) }; listeC.hidden = r.fichiers.length < 2;
  listeC.replaceChildren(...[...r.fichiers.map((f, i) => { const b = elt('button', f.sorte, elt('span', '', f.nom), elt('small', '', compteC(f)), elt('b')); b.dataset.i = i; b.title = f.nom; return b; }), r.total > r.fichiers.length && elt('p', '', `et ${r.total - r.fichiers.length} de plus`), r.flou && elt('p', '', "Des commandes ont pu en changer d'autres.")].filter(Boolean));
  montrerFichier(Math.max(0, r.fichiers.findIndex(f => f.cle === cle)));
}
const compteC = f => [f.plus && `+${f.plus}`, f.moins && `−${f.moins}`].filter(Boolean).join(' ');
function montrerFichier(i) {
  const { r } = regarde, f = r.fichiers[regarde.i = (i + r.fichiers.length) % r.fichiers.length]; let rang = 0;
  parId('c-nom').textContent = f.nom; parId('c-nom').title = f.nom; parId('c-rang').textContent = [{ cree: 'Créé', supprime: 'Supprimé' }[f.sorte], compteC(f), r.fichiers.length > 1 && `${regarde.i + 1} sur ${r.fichiers.length}`].filter(Boolean).join(' · ');
  noteC.textContent = f.notes.map(n => NOTES_C[n]?.(f)).filter(Boolean).join(' ');
  const ligne = ([s, x, ancien, neuf]) => {
    const b = elt('button', 'c-ligne ' + ({ '+': 'c-plus', '-': 'c-moins' }[s] || ''), elt('i', '', ancien || ''), elt('i', '', neuf || ''), elt('i', '', s === '-' ? '−' : s.trim()), elt('code', '', x || ' ')); b.dataset.rang = rang++; b.title = 'Écrire une remarque';
    b.setAttribute('aria-label', `${{ '+': 'Ajoutée', '-': 'Retirée' }[s] || 'Inchangée'}${neuf || ancien ? `, ligne ${neuf || ancien}` : ''} : ${x}`); Object.assign(b, { ligne: { signe: s, texte: x, ligne: s === '-' ? ancien : neuf } }); return b;
  };
  feuilleC.replaceChildren(...[...f.parties.map(p => elt('section', '', ...p.map(b => elt('div', 'c-bloc', ...b.map(ligne))))), !f.parties.length && elt('p', 'c-vide', f.notes.length ? 'Rien à montrer pour ce fichier.' : "Ses changements s'annulent : le fichier est revenu à son point de départ."), f.reste > 0 && elt('p', 'c-vide', `${pluriel(f.reste, 'ligne')} de plus, non montrée${f.reste > 1 ? 's' : ''}.`)].filter(Boolean));
  feuilleC.scrollTop = 0; feuilleC.scrollLeft = 0; for (const x of regarde.l.filter(x => x.cle === f.cle)) poserRemarque(x);
  for (const b of listeC.querySelectorAll('button')) b.setAttribute('aria-current', +b.dataset.i === regarde.i); listeC.children[regarde.i]?.scrollIntoView({ block: 'nearest' }); basC();
}

// ---------- Remarques ----------
const ligneC = rang => feuilleC.querySelector(`.c-ligne[data-rang="${rang}"]`);
function poserRemarque(x) { const l = ligneC(x.rang); if (!l) return; if (l.nextSibling?.matches?.('.c-mot')) l.nextSibling.remove(); const b = elt('button', 'c-mot', x.mot); b.dataset.mot = x.rang; b.title = 'Modifier la remarque'; l.after(b); }
function ecrireRemarque(rang) {
  const l = ligneC(rang); if (!l) return; const ouvert = feuilleC.querySelector('.c-saisie'); if (ouvert) { if (+ouvert.dataset.rang === rang) return ouvert.querySelector('textarea').focus(); garderRemarque(ouvert); }
  const f = regarde.r.fichiers[regarde.i], x = regarde.l.find(x => x.cle === f.cle && x.rang === rang); if (l.nextSibling?.matches?.('.c-mot')) l.nextSibling.remove();
  const t = elt('textarea'), z = elt('div', 'c-saisie', t, elt('div', '', elt('button', 'oui', 'Garder'), elt('button', 'non', x ? 'Supprimer' : 'Annuler'))); z.dataset.rang = rang; t.rows = 2; t.maxLength = 2000; t.value = x?.mot || ''; t.placeholder = 'Ta remarque sur cette ligne'; t.setAttribute('aria-label', t.placeholder); l.after(z); t.focus(); z.scrollIntoView({ block: 'nearest' });
}
function garderRemarque(z, garder = true) { // une remarque vide s'efface
  const rang = +z.dataset.rang, f = regarde.r.fichiers[regarde.i], mot = garder ? z.querySelector('textarea').value.trim() : '', i = regarde.l.findIndex(x => x.cle === f.cle && x.rang === rang), l = ligneC(rang); z.remove();
  if (i >= 0) regarde.l.splice(i, 1); if (mot) { const x = { cle: f.cle, nom: f.nom, rang, ...l.ligne, mot }; regarde.l.push(x); poserRemarque(x); } basC();
}
const garderOuverte = () => { const z = regarde && feuilleC.querySelector('.c-saisie'); if (z) garderRemarque(z); }; // changer de fichier ou fermer ne perd pas ce que tu écrivais
function basC() {
  const n = regarde?.l.length || 0, q = regarde && (lesTaches.find(q => q.id === regarde.id) || derniers.find(a => a.id === regarde.id)), ouvrable = !!(q?.lien || q?.ouvrable);
  parId('c-compte').textContent = n ? pluriel(n, 'remarque') : 'Clique sur une ligne pour écrire une remarque.'; for (const id of ['c-copier', 'c-effacer']) parId(id).hidden = !n; parId('c-ouvrir').hidden = !n || !ouvrable; parId('c-ouvrir').textContent = `Copier et ${motOuvrir(q?.equipe).replace(/^O/, 'o')}`;
  for (const b of listeC.querySelectorAll('button')) { const m = regarde.l.filter(x => x.cle === regarde.r.fichiers[b.dataset.i].cle).length; b.lastChild.textContent = m || ''; b.lastChild.title = m ? pluriel(m, 'remarque') : ''; }
}
function messageRemarques() { // ce que tu colles dans la conversation
  const { l, r } = regarde, ordre = f => r.fichiers.findIndex(x => x.cle === f.cle), t = [...l].sort((a, b) => ordre(a) - ordre(b) || a.rang - b.rang);
  return `${t.length > 1 ? 'Voici mes remarques' : 'Voici ma remarque'} sur tes derniers changements.\n\n${t.map((x, i) => { const cite = x.texte.trim().slice(0, 200), ou = x.signe === '-' ? `ligne retirée${x.ligne ? `, ancienne ligne ${x.ligne}` : ''}` : x.ligne ? `ligne ${x.ligne}` : ''; return `${i + 1}. ${x.nom}${ou ? `, ${ou}` : ''}${cite ? `\n   > ${cite}` : ''}\n   ${x.mot.replace(/\n/g, '\n   ')}`; }).join('\n\n')}`;
}
async function copierRemarques(b) { garderOuverte(); if (!regarde.l.length) return false; const avant = b.textContent; try { await navigator.clipboard.writeText(messageRemarques()); return true; } catch { b.textContent = 'Pas copié. Réessaie'; setTimeout(() => { b.textContent = avant; }, 2500); return false; } }
feuilleC.addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return; const z = b.closest('.c-saisie'); if (z) { const rang = +z.dataset.rang; garderRemarque(z, b.className === 'oui'); ligneC(rang)?.focus({ preventScroll: true }); return; }
  ecrireRemarque(+(b.dataset.mot ?? b.dataset.rang));
});
feuilleC.addEventListener('keydown', e => {
  const z = e.target.closest('.c-saisie'); if (!z || e.target.tagName !== 'TEXTAREA') return; const rang = +z.dataset.rang;
  if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); garderRemarque(z); ligneC(rang)?.focus({ preventScroll: true }); }
  else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); const x = regarde.l.find(x => x.cle === regarde.r.fichiers[regarde.i].cle && x.rang === rang); z.remove(); if (x) poserRemarque(x); ligneC(rang)?.focus({ preventScroll: true }); } // Échap abandonne la saisie, pas la fenêtre
});
listeC.addEventListener('click', e => { const b = e.target.closest('button'); if (b) { garderOuverte(); montrerFichier(+b.dataset.i); } });
vueChangements.addEventListener('keydown', e => { const d = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (d && regarde?.r.fichiers.length > 1 && e.target.tagName !== 'TEXTAREA') { e.preventDefault(); garderOuverte(); montrerFichier(regarde.i + d); } });
parId('c-fermer').addEventListener('click', () => vueChangements.close());
vueChangements.addEventListener('close', () => { garderOuverte(); demandeC++; regarde = null; feuilleC.replaceChildren(); listeC.replaceChildren(); });
parId('c-effacer').addEventListener('click', () => { regarde.l.length = 0; montrerFichier(regarde.i); });
parId('c-copier').addEventListener('click', async e => { const b = e.currentTarget; if (await copierRemarques(b)) { b.textContent = 'Copié'; setTimeout(() => { b.textContent = 'Copier'; }, 2500); } });
parId('c-ouvrir').addEventListener('click', async e => { const { id } = regarde; if (await copierRemarques(e.currentTarget)) { vueChangements.close(); geste(id, 'ouvrir'); } });

// ---------- Démo ----------
function changementsDemo(id) {
  const b = bilanDemo(id), code = [[' ', 'export function ouvrirMenu(jeu) {', 11, 11], ['-', "  jeu.pause = true;", 12, 0], ['+', "  if (jeu.pause) return;", 0, 12], ['+', "  jeu.mettreEnPause('menu');", 0, 13], [' ', "  dessiner(jeu.menu);", 13, 14], [' ', '}', 14, 15]], loin = [[' ', "const TOUCHES = {", 40, 41], ['+', "  Escape: 'menu', // la même touche ouvre et ferme, et cette ligne est volontairement longue pour voir ce que devient un texte qui dépasse la largeur de la fenêtre", 0, 42], [' ', "  Enter: 'valider',", 41, 43]];
  return { tour: 1, total: b.total, flou: b.flou, fichiers: b.fichiers.map((f, i) => f.sorte === 'supprime' ? { ...f, parties: [[[['-', '// ancien menu', 1, 0], ['-', 'export default null;', 2, 0]]]], plus: 0, moins: 2, reste: 0, notes: [] } : i === 1 ? { ...f, parties: [[Array.from({ length: 60 }, (_, n) => ['+', n % 7 ? `  ligne(${n});` : '', 0, n + 1])]], plus: 60, moins: 0, reste: 0, notes: [] } : { ...f, parties: [[code, loin]], plus: 3, moins: 1, reste: 0, notes: b.flou ? ['inconnu'] : [], cache: { plus: 12, moins: 3 } }) };
}
