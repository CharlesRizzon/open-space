'use strict';
// Le bouton du bureau et le détail partagent le même relevé. Les clics de la démo
// ne passent jamais par le moteur, même dans une vraie fenêtre Windows.
(() => {
  const section = parId('versions');
  if (!DEMO && !document.documentElement.hasAttribute('data-versions')) return;
  const bouton = (texte, classe, action) => {
    const b = elt('button', classe, texte);
    b.addEventListener('click', action);
    return b;
  };
  const repere = bouton('', '', () => {
    allerOnglet('avancement');
    fichesProjets.choisirPeriode(false);
    afficherProjet('Open Space');
    section.scrollIntoView({ block: 'nearest' });
    titre.focus({ preventScroll: true });
  });
  repere.id = 'vrs-repere';
  repere.hidden = true;
  parId('ouvrir-recherche').before(repere);
  const titre = bouton('', 'vs-titre', () => deplier(!ouvert));
  titre.setAttribute('aria-controls', 'vs-contenu');
  const message = elt('p', 'vs-message'), contenu = elt('div', 'vs-contenu');
  message.setAttribute('role', 'status');
  contenu.id = 'vs-contenu';

  const dansMain = x => x.type === 'fusion' || x.type === 'commit';
  const dateLocale = d => new Date(+d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const age = d => {
    if (!Number.isFinite(Date.parse(d))) return '';
    const duree = passe(Date.now() - Date.parse(d));
    return duree === '1 j' ? 'hier' : duree.startsWith('à') ? duree : 'il y a ' + duree;
  };
  const jours = date => (Date.parse(dateLocale(new Date())) - Date.parse(date)) / 86400000;
  const retard = date => jours(date) > 0 ? jours(date) + ' j de retard' : '';
  const minute = 60_000;
  let ouvert = false, initialise = false, lecture = null, erreur = '', charge = false, choix = '', resultat = '', enCours;
  const cle = x => [x.type, x.numero, x.branche, x.sha].join('/');
  function deplier(oui) {
    ouvert = oui;
    initialise = true;
    dessiner();
    if (oui) actualiser();
  }
  async function demander(geste, options = {}) {
    if (DEMO) return simuler(geste, options);
    try {
      const r = await fetch('/api/versions', {
        method:'POST', headers:{ 'Content-Type':'application/json' },
        body: JSON.stringify({ geste, lecture:lecture?.lecture, ...options })
      });
      if (r.status === 403) return { absent:true };
      if (r.ok) return await r.json();
    } catch { /* Le prochain relevé réessaie. */ }
    return { erreur:'Réponse du moteur perdue. Actualise pour vérifier le résultat.' };
  }
  function actualiser() {
    if (charge) return;
    // Partager le relevé entre le minuteur, l'ouverture et le bouton, sans bloquer la lecture du tableau.
    return enCours ??= relever().finally(() => { enCours = null; });
  }
  async function relever() {
    const r = await demander('lire');
    if (r.absent) {
      lecture = null;
      section.hidden = repere.hidden = true;
      return;
    }
    erreur = r.erreur || '';
    if (!erreur) lecture = r;
    section.hidden = repere.hidden = false;
    const actif = document.activeElement;
    const ligne = actif?.closest('.vs-rang')?.querySelector('[data-cle]')?.dataset.cle;
    const action = actif?.matches('.vs-preparer');
    dessiner();
    window.suivreAvancement?.();
    if (ligne) {
      [...tableau.querySelectorAll('[data-cle]')].find(b => b.dataset.cle === ligne)?.focus({preventScroll:true});
    } else if (action) tableau.querySelector('.vs-preparer')?.focus({preventScroll:true});
  }
  // Garder les champs en place pendant la saisie et la lecture des notes.
  const niveau = elt('div', 'vs-ligne'), quand = elt('span'), tableau = elt('div');
  const relire = bouton('↻', 'vs-actualiser', async () => {
    relire.disabled = true;
    relire.classList.add('vs-tourne');
    await actualiser();
    relire.classList.remove('vs-tourne');
    relire.disabled = charge;
  });
  relire.title = 'Actualiser';
  relire.setAttribute('aria-label','Actualiser');
  const date = elt('input');
  date.type = 'date';
  date.addEventListener('change', async () => {
    if (!date.validity.valid || charge) return;
    const valeur = date.value, base = lecture.publiee;
    const verification = Date.now() - lecture.heure >= minute ? actualiser() : enCours;
    charge = true;
    date.disabled = true;
    await verification;
    if (lecture && !erreur && lecture.publiee === base) {
      const r = await demander('date', {date:valeur});
      if (r.erreur || r.absent) resultat = r.erreur || 'Date non enregistrée.';
      else lecture.echeance = r.echeance;
    } else resultat = 'La date n’a pas été enregistrée.';
    charge = false;
    dessiner();
  });
  const notes = elt('div', 'vs-publication');
  const dossier = elt('div','vs-dossier');
  dossier.id = 'vs-dossier';
  const branche = elt('div');
  branche.id = 'vs-branche';
  const publication = elt('div', 'vs-ligne vs-haut', elt('div','vs-ligne', niveau, branche), elt('label', 'vs-ligne', 'Publication prévue', date));
  section.append(elt('div','vs-ligne vs-haut',titre,elt('div','vs-ligne',quand,relire)),contenu);
  contenu.append(message, publication, dossier, tableau);
  function dessiner() {
    const l = lecture?.changements || [], attente = l.filter(x => x.type === 'pr').length;
    const fusions = l.filter(x => x.type === 'fusion').length, directs = l.filter(x => x.type === 'commit').length;
    const aPublier = fusions + directs, sans = l.length - attente - aPublier;
    const delai = retard(lecture?.echeance);
    const resume = [
      erreur && 'À vérifier', !lecture && !erreur && 'Vérification…',
      lecture && (fusions + ' PR à publier'), directs && (directs + (directs === 1 ? ' commit direct' : ' commits directs')),
      attente && (attente + (attente === 1 ? ' PR ouverte' : ' PR ouvertes')), sans && (sans + ' sans PR')
    ].filter(Boolean).join(' · ');
    const ecart = lecture?.installee && lecture.installee.localeCompare(lecture.publiee, 'fr', {numeric:true}) < 0;
    repere.replaceChildren(elt('span', '', 'Versions'), elt('b', '', lecture ? String(fusions) : erreur ? '?' : '…'));
    if (erreur && lecture) repere.append('!');
    else if (ecart) repere.append('↓');
    if (!erreur && delai) repere.append(elt('span', 'vs-rouge', delai));
    repere.className = erreur || delai ? 'vs-retard' : fusions ? 'vs-attente' : '';
    repere.title = ['Versions d’Open Space', resume, delai, ecart && lecture.publiee + ' à installer', 'Ouvrir le suivi'].filter(Boolean).join(' · ');
    repere.setAttribute('aria-label', repere.title);
    titre.setAttribute('aria-expanded', ouvert);
    titre.title = resume;
    titre.replaceChildren(elt('b', '', 'Versions d’Open Space'), elt('span', 'vs-puce vs-violet', lecture ? fusions + ' PR à publier' : resume),
      delai ? elt('small','vs-puce vs-rouge',delai) : '', !ouvert ? '+' : '');
    contenu.hidden = !ouvert;
    if (!ouvert) return;
    relire.disabled = charge;
    quand.textContent = lecture ? 'Vérifié ' + majAge(lecture.heure) : '';
    niveau.replaceChildren();
    if (lecture) niveau.append('Sur ce PC', elt('b', '', lecture.installee || 'inconnue'), 'Publiée', elt('b', 'vs-vert', lecture.publiee));
    message.textContent = [resultat, erreur, erreur && lecture && 'Dernier relevé conservé.'].filter(Boolean).join(' ');
    message.classList.toggle('vs-rouge', !!erreur);
    tableau.replaceChildren();
    publication.hidden = !lecture;
    if (!lecture) return;
    if (document.activeElement !== date) date.value = lecture.echeance || '';
    date.disabled = charge || !!erreur;
    const futur = !lecture.installee ? 'Installation inconnue' : lecture.installee === lecture.publiee ? 'Installée' :
      lecture.installee.localeCompare(lecture.publiee, 'fr', { numeric:true }) < 0 ? 'À installer' : 'Version locale plus récente';
    notes.replaceChildren(elt('b', '', 'Version ' + lecture.publiee + ' · ' + futur),
      elt('p', '', lecture.publication || 'Aucune note de publication.'));
    if (!DEMO && futur === 'À installer' && majEtat?.actif) {
      notes.append(bouton(majEtat.etat === 'prete' ? 'Voir la mise à jour' : 'Vérifier la mise à jour', '', () => majVerifier.click()));
    }

    const table = elt('div', 'vs-table', elt('div', 'vs-grille vs-entete', ...['Changement', 'Poussé', 'Fusionné', 'Publié', 'Installé', 'État'].map(t => elt('span', '', t))));
    const detail = elt('div', 'vs-detail');
    const preparer = bouton('Préparer la version', 'vs-fort vs-preparer', () => ouvrirLanceur({ projet:'Open Space', texte:demandeVersion() }));
    const explication = elt('small', '', 'Ouvre une conversation avec la demande déjà écrite. Un agent vérifie que tout est poussé et fusionné, puis attend ton accord pour publier.');
    const derniere = {type:'publication', sha:lecture.publiee, titre:'Version ' + lecture.publiee};
    const montrer = x => {
      choix = cle(x);
      for (const b of table.querySelectorAll('button')) b.setAttribute('aria-pressed', b.dataset.cle === choix);
      if (x.type === 'publication') {
        detail.replaceChildren(notes);
        return;
      }
      const ref = x.numero ? 'PR #' + x.numero : x.sha.slice(0, 8);
      const info = dansMain(x) ? 'Dans main, absent de la version ' + lecture.publiee + '.' :
        x.type === 'branche' ? 'Branche poussée sans demande de fusion vers main.' : x.raison;
      detail.replaceChildren(elt('div', '', elt('b', '', ref + ' · ' + x.titre), elt('small', '', [x.branche, info].filter(Boolean).join(' · '))));
      if (x.type === 'branche' || x.type === 'pr') {
        const url = 'https://github.com/CharlesRizzon/open-space/' + (x.type === 'branche' ? 'compare/main...' + encodeURIComponent(x.branche) + '?expand=1' : 'pull/' + x.numero);
        const copier = bouton(x.numero ? 'Copier le lien de la PR' : 'Copier le lien de création', '', async () => {
          if (DEMO) { copier.textContent = 'Lien simulé'; return; }
          try { await navigator.clipboard.writeText(url); copier.textContent = 'Lien copié'; } catch { copier.textContent = 'Réessaie'; }
        });
        detail.append(copier);
      }
    };
    for (const x of [...l, derniere]) {
      const fusion = dansMain(x);
      const publie = x.type === 'publication', installe = futur === 'Installée';
      const etat = publie ? installe || ecart ? futur : 'Publiée' : fusion ? 'À publier' : x.type === 'branche' ? 'Sans PR' : etatsPR[x.etat] || 'À vérifier';
      const ton = publie ? installe ? 'vs-vert' : 'vs-violet' : fusion ? 'vs-violet' : ['echec','conflit'].includes(x.etat) ? 'vs-rouge' : 'vs-jaune';
      const sousTitre = publie ? 'Dernière publication' : [x.numero ? 'PR #' + x.numero : x.branche || x.sha.slice(0,8), age(x.date)].filter(Boolean).join(' · ');
      const ligne = bouton(elt('span', 'vs-nom', elt('b', '', x.titre), elt('small', '', sousTitre)), 'vs-grille', () => montrer(x));
      ligne.title = x.titre + ' · ' + sousTitre;
      ligne.dataset.cle = cle(x);
      etapesVersion(ligne, publie ? installe ? 4 : 3 : fusion ? 2 : 1, ton, 4, x.type === 'commit');
      ligne.append(elt('span', 'vs-puce ' + ton, etat));
      table.append(elt('div', 'vs-rang', elt('span'), ligne));
    }
    const courant = [...l, derniere].find(x => cle(x) === choix);
    if (courant) montrer(courant);
    tableau.append(table, detail, elt('div', 'vs-bas', explication, preparer));
  }

  // La demande donne l'état vu ici, en nombres et numéros seulement : le titre d'une PR peut venir de n'importe qui.
  // L'agent revérifie tout, et rien n'est publié sans un nouvel accord.
  function demandeVersion() {
    const l = lecture.changements, prs = l.filter(x => x.type === 'pr'), sans = l.filter(x => x.type === 'branche').length;
    const vu = [l.filter(dansMain).length + ' dans main à publier',
      prs.length && prs.length + (prs.length === 1 ? ' PR ouverte (' : ' PR ouvertes (') + prs.slice(0, 20).map(x => '#' + x.numero).join(', ') + (prs.length > 20 ? '…' : '') + ')',
      sans && sans + (sans === 1 ? ' branche sans PR' : ' branches sans PR')].filter(Boolean).join(', ');
    return `Prépare la prochaine version d’Open Space, après la ${lecture.publiee}.

Vu dans l’app : ${vu}. Vérifie-le, cela a pu changer.

1. Vérifie que tout le travail terminé est commité, poussé et fusionné dans main, copies de travail comprises.
2. Termine ce qui manque en suivant AGENTS.md. Laisse de côté ce qui est encore en cours ou demande un choix, et dis-le-moi.
3. Propose le numéro, écris les notes dans NOUVEAUTES.md et lance les vérifications de publication, sans publier.
4. Montre-moi le numéro, les notes et ce qui reste de côté, puis attends mon accord.
5. Après mon accord, publie en suivant « Publier une version » dans README.md et vérifie que la version est en ligne.`;
  }
  // Cas de démonstration isolé. Les mêmes boutons qu’en production.
  let exemple;
  function simuler(geste, d) {
    if (!exemple) {
      const construire = (titre,type,branche,numero,etat,raison,h) => ({titre,type,branche,numero,etat,raison,
        sha:(numero || 45).toString().repeat(20),date:new Date(Date.now()-h*3600000).toISOString()});
      exemple = demoVersions ? {
        installee:'1.14.0', publiee:'1.14.0', publication:'Nouveaux thèmes du bureau.',
        echeance:'2026-12-31', changements:[
          construire('Filtres du journal','pr','filtres-journal',47,'prete','Contrôles réussis.',2),
          construire('Nouveau style des thèmes','fusion','themes',46,null,null,25),
          construire('Déplacement de la chambre','fusion','chambre',45,null,null,32)
        ]
      } : { installee:'1.0.0', publiee:'1.1.0', publication:'- Aperçu des images dans la fenêtre d’un agent.',
        echeance:dateLocale(new Date(Date.now()-86400000)), changements:[
          construire('Filtres du journal','branche','filtres-journal',null,null,null,3),
          construire('Dictée vocale','pr','dictee',42,'prete','Contrôles réussis.',8),
          construire('Tri des tâches','pr','tri',43,'conflit','Résous le conflit avant la fusion.',24),
          construire('Rappels personnalisés','pr','rappels',44,'prete','Contrôles réussis.',2),
          construire('Recherche par projet','fusion','recherche',41,null,null,25),
          construire('Raccourcis personnalisés','fusion','raccourcis',40,null,null,48)
        ] };
    }
    if (geste === 'date') exemple.echeance = d.date;
    return {...exemple, heure:Date.now()};
  }
  window.versionsBureau = { ouvrir:() => deplier(true), get initialise() { return initialise; } };
  actualiser();
  if (demoVersions) addEventListener('load', () => repere.click(), {once:true});
  const verifier = () => { if (!document.hidden) actualiser(); };
  setInterval(verifier, minute);
  document.addEventListener('visibilitychange', verifier);
})();
