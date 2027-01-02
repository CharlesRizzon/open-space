'use strict';
// Le moteur vérifie les dossiers en lisant l’historique. Une ancienne tâche ou
// un relevé Git en cache ne doit pas faire revenir un projet supprimé.
(() => {
  const vue = parId('avancement'), filtre = parId('a-filtre'), navigation = parId('a-projets');
  let dernierMenu = '', derniereSelection = '';
  function dessiner() {
    if (vue.hidden) return;
    const q = filtre.value.trim().toLocaleLowerCase('fr');
    const tous = fichesProjets.projets, noms = tous.filter(nom => nom.toLocaleLowerCase('fr').includes(q));
    filtre.hidden = demoVersions || (!filtre.value && noms.length <= 5);
    const cle = JSON.stringify([noms, !!q]);
    if (dernierMenu !== cle) {
      dernierMenu = cle;
      const bouton = nom => {
        const b = elt('button', '', nom || 'Tous les projets');
        b.dataset.projet = nom;
        b.onclick = () => afficherProjet(nom);
        return b;
      };
      const lignes = noms.map(bouton);
      navigation.replaceChildren(bouton(''), ...(q ? lignes : regrouperProjets('a-autres', lignes, b => b.dataset.projet === fichesProjets.nom)));
      if (!noms.length && q) navigation.append(elt('span','a-indication','Aucun projet correspondant.'));
    }
    if (derniereSelection !== fichesProjets.nom) {
      derniereSelection = fichesProjets.nom;
      parId('a-autres')?.actualiser();
    }
    for (const b of navigation.querySelectorAll('[data-projet]')) {
      b.setAttribute('aria-pressed', b.dataset.projet === fichesProjets.nom);
      b.style.setProperty('--projet', couleurProjet(b.dataset.projet));
    }
    fichesProjets.montrer(tous);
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
