'use strict';
// Le moteur vérifie les dossiers en lisant l’historique. Une ancienne tâche ou
// un relevé Git en cache ne doit pas faire revenir un projet supprimé.
(() => {
  const vue = parId('avancement'), filtre = parId('a-filtre'), navigation = parId('a-projets');
  let dernierMenu = '';
  function dessiner() {
    if (vue.hidden) return;
    const q = filtre.value.trim().toLocaleLowerCase('fr');
    const noms = [...fichesProjets.projets].filter(nom => nom.toLocaleLowerCase('fr').includes(q));
    if (!demoVersions) noms.sort((a,b) => a.localeCompare(b,'fr'));
    filtre.hidden = demoVersions || (!filtre.value && noms.length <= 5);
    const cle = JSON.stringify([noms, !!q]);
    if (dernierMenu !== cle) {
      dernierMenu = cle;
      navigation.replaceChildren(...['',...noms].map(nom => {
        const b = elt('button', '', nom || 'Tous les projets');
        b.dataset.projet = nom;
        b.onclick = () => afficherProjet(nom);
        return b;
      }));
      if (!noms.length && q) navigation.append(elt('span','a-indication','Aucun projet correspondant.'));
    }
    for (const b of navigation.querySelectorAll('button')) {
      b.setAttribute('aria-pressed', b.dataset.projet === fichesProjets.nom);
      b.style.setProperty('--projet', couleurProjet(b.dataset.projet));
    }
    fichesProjets.montrer();
  }
  window.afficherProjet = nom => {
    if (filtre.value && !nom.toLocaleLowerCase('fr').includes(filtre.value.trim().toLocaleLowerCase('fr'))) filtre.value = '';
    fichesProjets.ouvrir(nom);
    dessiner();
    if (!parId('a-bureau').hidden) window.versionsBureau?.ouvrir();
    parId('a-page').scrollTop = 0;
  };
  window.suivreAvancement = dessiner;
  filtre.addEventListener('input', dessiner);
  VUES_ONGLETS.avancement = {
    arriver: () => { plier(replie); vue.append(info); dessiner(); suivreProjets(); fichesProjets.ouvrir(fichesProjets.nom); },
    quitter: () => { parId('scene').append(info); queueMicrotask(() => plier(replie)); }
  };
})();
