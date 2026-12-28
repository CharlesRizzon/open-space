'use strict';
// En haut à gauche : où en est Git dans chaque projet. À envoyer, à récupérer, pas encore commité.
// Chargé avant bureau.js, qui appelle veiller à chaque relevé.
let veilleDessinee = '', gitVu = []; // gitVu : l'état de chaque projet, aussi pour « Où on en est »
const avances = new Set(); // les projets en train de se mettre à jour
// Rend rien si le projet est à jour, sinon la raison. Aussi pour « Nouvelle tâche ».
async function avancerProjet(projet) {
  if (DEMO) return 'La démo ne touche à aucun projet.';
  try {
    const r = await (await fetch('/api/avancer', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ projet }), signal: AbortSignal.timeout(300000) })).json();
    return r.ok ? '' : r.erreur;
  } catch { return "La mise à jour n'a pas répondu. Regarde l'état du projet avant de réessayer."; }
}
// Ce qu'il y a à dire d'un projet ou d'un dépôt, en mots.
const motsGit = g => [g.commits && `${g.commits} à envoyer`, g.retard && `${g.retard} à récupérer`, g.modifs && `${pluriel(g.modifs, 'fichier')} à commiter`].filter(Boolean).join(' · ');
function veiller(d) {
  gitVu = d.git || [];
  const git = [...gitVu].sort((a, b) => (b.commits + b.retard > 0) - (a.commits + a.retard > 0) || b.commits + b.retard - a.commits - a.retard || a.projet.localeCompare(b.projet, 'fr'));
  const cle = JSON.stringify([git, CLAIR, [...avances]]); if (cle === veilleDessinee) return; veilleDessinee = cle;
  const z = parId('git'); z.hidden = !git.length;
  z.replaceChildren(elt('h2', '', 'Git'), ...git.flatMap(g => {
    const x = elt('p', '', elt('i'), elt('span', '', g.projet)), etat = elt('p', 'g-etat', elt('small', '', motsGit(g))); x.style.setProperty('--projet', nuance(teinte(g.projet)));
    x.title = etat.title = [...g.depots.flatMap(r => [`${g.depots.length > 1 ? `${r.nom}, ` : ''}${r.branche ? `branche ${r.branche}` : 'aucune branche ouverte'} : ${motsGit(r)}`, ...r.copies.map(c => `dont ${c.commits} à envoyer dans la copie ${c.branche}`)]), g.muet && "Le dépôt distant n'a pas répondu : ce qu'il y a à récupérer n'est peut-être pas à jour."].filter(Boolean).join('\n');
    if (!g.retard) return [x, etat];
    const b = elt('button', '', avances.has(g.projet) ? 'Mise à jour…' : 'Mettre à jour'); b.disabled = avances.has(g.projet); b.title = "Récupérer les commits dans ce dossier. Rien de ce que tu as modifié n'est écrasé.";
    b.addEventListener('click', async () => { avances.add(g.projet); veiller(d); const erreur = await avancerProjet(g.projet); avances.delete(g.projet); veilleDessinee = ''; if (erreur) { signaler(erreur); veiller(d); } });
    return [x, etat, b];
  }));
}

// ---------- Démo ----------
function veilleDemo(agents) {
  const P = [...new Set(agents.map(x => x.projet))].filter(p => p !== 'Hors projet');
  return { git: P.map((projet, i) => { const commits = [0, 3, 1, 0, 0, 2][i % 6]; const e = { commits, retard: [2, 0, 0, 4, 0, 0][i % 6], modifs: [0, 0, 5, 1, 0, 0][i % 6] }; return { projet, ...e, muet: false, depots: [{ nom: projet, branche: 'main', copies: [], ...e }] }; }).filter(g => g.commits + g.retard + g.modifs) };
}
