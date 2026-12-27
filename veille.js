'use strict';
// En haut à gauche : les projets qui ont des commits à envoyer.
// Chargé avant bureau.js, qui appelle veiller à chaque relevé.
let veilleDessinee = '';
function veiller(d) {
  const git = [...(d.git || [])].sort((a, b) => b.commits - a.commits || a.projet.localeCompare(b.projet, 'fr'));
  const cle = JSON.stringify([git, CLAIR]); if (cle === veilleDessinee) return; veilleDessinee = cle;
  const z = parId('git'); z.hidden = !git.length;
  z.replaceChildren(elt('h2', '', 'Commits à envoyer'), ...git.map(g => {
    const x = elt('p', '', elt('i'), elt('span', '', g.projet), elt('small', '', g.commits)); x.style.setProperty('--projet', nuance(teinte(g.projet)));
    x.title = g.depots.map(r => `${g.depots.length > 1 ? `${r.nom}, ` : ''}${r.branche ? `branche ${r.branche}` : 'aucune branche ouverte'} : ${pluriel(r.commits, 'commit')} à envoyer`).join('\n'); return x;
  }));
}

// ---------- Démo ----------
function veilleDemo(agents) {
  const P = [...new Set(agents.map(x => x.projet))].filter(p => p !== 'Hors projet');
  return { git: P.map((projet, i) => { const commits = [0, 3, 1, 0, 0, 2][i % 6]; return { projet, commits, depots: [{ nom: projet, branche: 'main', commits }] }; }).filter(g => g.commits) };
}
