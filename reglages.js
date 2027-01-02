'use strict';
// La fenêtre des réglages : cinq rubriques. Le thème, les notifications et le son sont branchés par bureau.js, « Revoir l'accueil » par accueil.js.
// Ici : passer d'une rubrique à l'autre, les IA proposées, la liste des projets, et le raccourci Ctrl + virgule.
const onglets = [...document.querySelectorAll('#g-menu [role=tab]')], erreurProjets = parId('g-erreur');
function rubrique(id) {
  for (const o of onglets) { const la = o.id === id; o.setAttribute('aria-selected', la); o.tabIndex = la ? 0 : -1; parId(o.getAttribute('aria-controls')).hidden = !la; }
  parId('g-corps').scrollTop = 0; if (id === 'g-o-projets') { erreurProjets.textContent = ''; dessinerReglagesProjets(); }
  if (id === 'g-o-ia') dessinerReglagesIA();
}
for (const o of onglets) o.addEventListener('click', () => rubrique(o.id));
parId('g-menu').addEventListener('keydown', e => {
  const i = onglets.indexOf(document.activeElement), n = { ArrowDown: i + 1, ArrowRight: i + 1, ArrowUp: i - 1, ArrowLeft: i - 1, Home: 0, End: onglets.length - 1 }[e.key]; if (i < 0 || n === undefined) return;
  e.preventDefault(); const o = onglets[(n + onglets.length) % onglets.length]; rubrique(o.id); o.focus();
});

async function dessinerReglagesIA() {
  const erreur = parId('g-erreur-ia'), liste = parId('g-liste-ia');
  erreur.textContent = '';
  try {
    dessinerIA(liste, (await lireProjets()).ia, erreur, 'g-rang');
    if (enSillage()) illustrerIAIris(liste);
  } catch { erreur.textContent = "Tes IA n'ont pas pu être lues. Ferme et réessaie."; }
}
async function dessinerReglagesProjets() {
  const liste = parId('g-projets'); let l;
  try { const d = await lireProjets(); for (const [p, r] of d.couleurs || []) rangs.set(p, r); l = classerProjets(d.projets); } catch { erreurProjets.textContent = "Les projets n'ont pas pu être lus. Ferme et réessaie."; return; }
  const lignes = l.map(p => {
    const li = elt('li', '', elt('i'), elt('div', '', elt('b', '', p.nom), p.dossier && elt('small', '', p.dossier))); li.title = p.dossier || p.nom; li.style.setProperty('--projet', nuance(rangs.has(p.nom) ? teinte(p.nom) : GRIS));
    const suivi = elt('div', '', ...etatsProjet(suiviProjets.get(p.nom)));
    suivi.dataset.suivi = p.nom;
    li.querySelector('div').append(suivi);
    if (p.ajoute) { const b = elt('button', 'g-bouton', 'Retirer'); b.setAttribute('aria-label', `Retirer ${p.nom}`); b.title = "Retirer ce projet ajouté à la main. Le dossier n'est pas touché."; b.addEventListener('click', async () => { erreurProjets.textContent = ''; if (await envoyer('retirerProjet', p.nom)) { await dessinerReglagesProjets(); parId('g-o-projets').focus(); } else erreurProjets.textContent = "Le projet n'a pas pu être retiré. Réessaie."; }); li.append(b); }
    return li;
  });
  if (!lignes.length) lignes.push(elt('li', 'vide', "Aucun projet pour l'instant. Il apparaîtra dès sa première conversation."));
  liste.replaceChildren(...regrouperProjets('g-autres', lignes));
  suivreProjets();
}
function projetRegle({ nom, erreur }) { if (!reglages.open) return; erreurProjets.textContent = erreur || ''; if (nom) dessinerReglagesProjets(); } // réponse du moteur au dossier choisi
if (avecApp()) { const b = elt('button', 'g-bouton', '+ Ajouter un projet'); b.title = 'Choisir le dossier du projet'; b.addEventListener('click', () => { erreurProjets.textContent = ''; envoyer('choisirProjet'); }); parId('g-projets-bas').append(b); }

// Le raccourci de Windows n'existe que dans l'app, et seulement si aucun autre logiciel ne l'a pris.
function raccourciRegle() { const k = parId('nouvelle').querySelector('kbd'), r = parId('g-raccourci'); r.hidden = k.hidden; r.querySelector('dd').replaceChildren(...k.textContent.split(' + ').flatMap((t, i) => i ? [' ', elt('kbd', '', t)] : [elt('kbd', '', t)])); }
function ouvrirReglages() { if (reglages.open || document.querySelector('dialog:modal')) return; raccourciRegle(); rubrique('g-o-apparence'); reglages.showModal(); parId('g-o-apparence').focus(); }
regler.addEventListener('click', ouvrirReglages); parId('g-fermer').addEventListener('click', () => reglages.close());
addEventListener('keydown', e => { if (e.ctrlKey && !e.altKey && !e.shiftKey && e.key === ',') { e.preventDefault(); ouvrirReglages(); } });
