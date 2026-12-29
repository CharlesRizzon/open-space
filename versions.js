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

  const boite = elt('dialog', '');
  boite.id = 'vrs-dialogue';
  boite.setAttribute('aria-labelledby', 'vs-question');
  document.body.append(boite);
  const dansMain = x => x.type === 'fusion' || x.type === 'commit';
  const dateLocale = d => new Date(+d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const age = d => {
    if (!Number.isFinite(Date.parse(d))) return '';
    const duree = passe(Date.now() - Date.parse(d));
    return duree === '1 j' ? 'hier' : duree.startsWith('à') ? duree : 'il y a ' + duree;
  };
  const jours = date => (Date.parse(dateLocale(new Date())) - Date.parse(date)) / 86400000;
  const retard = date => jours(date) > 0 ? jours(date) + ' j de retard' : '';
  const selection = new Set();
  const minute = 60_000;
  let ouvert = false, initialise = false, lecture = null, erreur = '', charge = false, choix = '', resultat = '', brouillon, enCours;
  const cle = x => [x.type, x.numero, x.branche, x.sha].join('/');
  const selectionnees = () => lecture.changements.filter(x => selection.has(cle(x)) && x.type === 'pr' && x.etat === 'prete');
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
    } catch { /* Ne jamais renvoyer automatiquement une écriture. */ }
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
      selection.clear();
      boite.close();
      section.hidden = repere.hidden = true;
      return;
    }
    erreur = r.erreur || '';
    if (!erreur) {
      lecture = r;
      const gardees = selectionnees().map(cle);
      if (gardees.length < selection.size) resultat += ' Sélection actualisée. Vérifie les PR restantes.';
      selection.clear();
      gardees.forEach(k => selection.add(k));
    }
    section.hidden = repere.hidden = false;
    const actif = document.activeElement;
    const ligne = actif?.closest('.vs-rang')?.querySelector('[data-cle]')?.dataset.cle;
    const action = ['.vs-fusion', '.vs-preparer', '.vs-seul'].find(s => actif?.matches(s));
    dessiner();
    window.suivreAvancement?.();
    if (ligne) {
      const b = [...tableau.querySelectorAll('[data-cle]')].find(b => b.dataset.cle === ligne);
      (actif.matches('input') ? b?.parentElement.querySelector('input') : b)?.focus({preventScroll:true});
    } else if (action) tableau.querySelector(action)?.focus({preventScroll:true});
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
    message.textContent = [resultat, erreur, erreur && lecture && 'Dernier relevé conservé. Actions suspendues.'].filter(Boolean).join(' ');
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
    const lot = bouton('', 'vs-fort vs-fusion', () => confirmerFusion(selectionnees()));
    const preparer = bouton('Préparer la version', 'vs-preparer', rediger);
    const permis = lecture.ecriture && !erreur && !charge;
    const compter = () => {
      const n = selection.size;
      lot.textContent = n ? 'Fusionner ' + n + ' PR' : 'Fusionner la sélection';
      lot.disabled = !permis || !n || n > 20;
      preparer.disabled = !permis || !aPublier || !!n;
      explication.textContent = !lecture.ecriture ? 'Lecture seule sur GitHub.' : n > 20 ? '20 PR maximum par groupe.' :
        n ? 'Après fusion, relis les notes avant de préparer la version.' : !aPublier ? 'Fusionne une PR pour préparer la version.' : '';
      preparer.title = 'La préparation inclut tout ce qui est déjà dans main.';
    };
    const explication = elt('small');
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
      if (x.type === 'pr' && x.etat === 'prete') {
        const seul = bouton('Examiner la fusion', 'vs-seul', () => confirmerFusion([x]));
        seul.disabled = !permis;
        detail.append(seul);
      } else if (x.type === 'branche' || x.type === 'pr') {
        const url = 'https://github.com/CharlesRizzon/open-space/' + (x.type === 'branche' ? 'compare/main...' + encodeURIComponent(x.branche) + '?expand=1' : 'pull/' + x.numero);
        const copier = bouton(x.numero ? 'Copier le lien de la PR' : 'Copier le lien de création', '', async () => {
          if (DEMO) { copier.textContent = 'Lien simulé'; return; }
          try { await navigator.clipboard.writeText(url); copier.textContent = 'Lien copié'; } catch { copier.textContent = 'Réessaie'; }
        });
        detail.append(copier);
      }
    };
    for (const x of [...l, derniere]) {
      const pret = x.type === 'pr' && x.etat === 'prete', fusion = dansMain(x);
      const publie = x.type === 'publication', installe = futur === 'Installée';
      const etat = publie ? installe || ecart ? futur : 'Publiée' : fusion ? 'À publier' : x.type === 'branche' ? 'Sans PR' : etatsPR[x.etat] || 'À vérifier';
      const ton = publie ? installe ? 'vs-vert' : 'vs-violet' : fusion ? 'vs-violet' : ['echec','conflit'].includes(x.etat) ? 'vs-rouge' : 'vs-jaune';
      const casePr = elt('input');
      casePr.type = 'checkbox';
      casePr.checked = selection.has(cle(x));
      casePr.disabled = !permis;
      casePr.setAttribute('aria-label', 'Sélectionner la PR #' + x.numero);
      casePr.addEventListener('change', () => {
        if (casePr.checked) selection.add(cle(x)); else selection.delete(cle(x));
        compter();
      });
      const sousTitre = publie ? 'Dernière publication' : [x.numero ? 'PR #' + x.numero : x.branche || x.sha.slice(0,8), age(x.date)].filter(Boolean).join(' · ');
      const ligne = bouton(elt('span', 'vs-nom', elt('b', '', x.titre), elt('small', '', sousTitre)), 'vs-grille', () => montrer(x));
      ligne.title = x.titre + ' · ' + sousTitre;
      ligne.dataset.cle = cle(x);
      etapesVersion(ligne, publie ? installe ? 4 : 3 : fusion ? 2 : 1, ton, 4, x.type === 'commit');
      ligne.append(elt('span', 'vs-puce ' + ton, etat));
      table.append(elt('div', 'vs-rang', pret ? casePr : elt('span'), ligne));
    }
    const courant = [...l, derniere].find(x => cle(x) === choix);
    if (courant) montrer(courant);
    compter();
    tableau.append(table, detail, elt('div', 'vs-bas', explication, lot, preparer));
  }

  function confirmer(question, corps, oui, action) {
    if (charge || erreur || boite.open) return;
    const origine = lecture;
    const h = elt('h2', '', question);
    h.id = 'vs-question';
    const annuler = bouton('Annuler', 'vs-annuler', () => boite.close());
    const suite = bouton(oui, 'vs-fort vs-confirmer', () => {
      if (charge) return;
      const demande = action();
      if (!demande) return;
      boite.close();
      agir(demande, origine);
    });
    boite.replaceChildren(h, DEMO ? elt('p', 'vs-jaune', 'Simulation · aucun changement réel') : '', corps, elt('div','vs-actions',annuler,suite));
    boite.showModal();
    annuler.focus();
  }
  function confirmerFusion(l) {
    if (!l.length || l.length > 20) return;
    const liste = l.map(x => elt('li', '', elt('b', '', '#' + x.numero + ' · ' + x.titre), elt('small', '', x.branche + ' · ' + x.sha.slice(0,8) + ' · ' + x.raison)));
    const corps = elt('div', '', elt('p', '', 'CharlesRizzon/open-space → main'), elt('ul', '', ...liste),
      elt('p', '', 'Chaque PR sera revérifiée juste avant sa fusion.' + (l.length > 1 ? ' Au premier refus, les suivantes attendront. Les fusions déjà faites resteront en place.' : '') + ' Aucune publication.'));
    confirmer('Fusionner ' + l.length + ' PR sur GitHub ?', corps, 'Confirmer la fusion',
      () => ({geste:'fusionner', pr:l.map(({numero,sha}) => ({numero,sha}))}));
  }
  function rediger() {
    const [a,b,c] = lecture.publiee.split('.').map(Number), deja = lecture.changements.filter(dansMain);
    if (!deja.length || selection.size) return;
    const version = elt('select'), notes = elt('textarea');
    version.add(new Option('Nouveautés · ' + [a,b+1,0].join('.'), [a,b+1,0].join('.')));
    version.add(new Option('Corrections seules · ' + [a,b,c+1].join('.'), [a,b,c+1].join('.')));
    version.selectedIndex = deja.every(x => /^(fix|corrig|correction|répar)/i.test(x.titre)) ? 1 : 0;
    notes.rows = 6;
    notes.required = true;
    notes.maxLength = 32000;
    notes.value = deja.map(x => '- ' + x.titre).join('\n');
    if (brouillon?.main === lecture.main) { version.value = brouillon.version; notes.value = brouillon.notes; }
    const garder = () => { brouillon = { main:lecture.main, version:version.value, notes:notes.value }; };
    notes.oninput = version.onchange = garder;
    const corps = elt('div', 'vs-rediger',
      elt('p', '', 'Depuis la ' + lecture.publiee + ' · ' + deja.length + ' dans main · ' + (lecture.changements.length - deja.length) + ' hors version'),
      elt('label', '', 'Numéro proposé', version), elt('label', '', 'Notes à relire · une nouveauté par ligne', notes),
      elt('p', '', 'Crée une branche locale dédiée et son fichier NOUVEAUTES.md à partir de main (' + lecture.main.slice(0,8) + '). Aucun commit, envoi ou publication.'));
    confirmer('Préparer la prochaine version', corps, 'Créer la copie locale', () => {
      if (!notes.value.trim() || !notes.reportValidity()) { notes.focus(); return; }
      return {geste:'preparer', version:version.value, notes:notes.value};
    });
  }
  async function agir({geste, ...options}, origine) {
    // Le dialogue a pu rester ouvert pendant plusieurs relevés. Ne jamais appliquer
    // la confirmation à une autre révision, même si la PR a gardé le même numéro.
    const verification = geste === 'fusionner' || erreur || Date.now() - lecture.heure >= minute
      ? actualiser() : enCours;
    charge = true;
    resultat = 'Vérification…';
    dessiner();
    await verification;
    if (!lecture || erreur || !lecture.ecriture || (geste === 'fusionner'
      ? !options.pr.every(p => lecture.changements.some(x => x.type === 'pr' && x.numero === p.numero && x.sha === p.sha && x.etat === 'prete'))
      : lecture.main !== origine.main || lecture.publiee !== origine.publiee)) {
      charge = false;
      resultat = erreur ? 'Action annulée.' : 'Les informations ont changé. Vérifie la sélection ou les notes.';
      dessiner();
      return;
    }
    resultat = geste === 'fusionner' ? 'Fusion en cours sur GitHub…' : 'Création de la copie de travail…';
    dessiner();
    const r = await demander(geste, { ...options, confirme:true });
    const faites = (r.fusionnees || []).map(n => '#' + n).join(', ');
    resultat = [DEMO && 'Simulation.', faites && 'Fusion réussie pour ' + faites + '.',
      r.chemin && 'Notes prêtes à relire dans ' + r.chemin + ' · aucune publication.', r.erreur || (r.absent && 'Projet introuvable.')].filter(Boolean).join(' ');
    if (r.chemin) brouillon = null;
    selection.clear();
    charge = false;
    await actualiser();
  }
  // Cas de démonstration isolé. Les mêmes boutons et confirmations qu’en production.
  let exemple;
  function simuler(geste, d) {
    if (!exemple) {
      const construire = (titre,type,branche,numero,etat,raison,h) => ({titre,type,branche,numero,etat,raison,
        sha:(numero || 45).toString().repeat(20),date:new Date(Date.now()-h*3600000).toISOString()});
      exemple = demoVersions ? {
        installee:'1.14.0', publiee:'1.14.0', publication:'Nouveaux thèmes du bureau.',
        ecriture:true, main:'125fe873', echeance:'2026-12-31', changements:[
          construire('Filtres du journal','pr','filtres-journal',47,'prete','Contrôles réussis.',2),
          construire('Nouveau style des thèmes','fusion','themes',46,null,null,25),
          construire('Déplacement de la chambre','fusion','chambre',45,null,null,32)
        ]
      } : { installee:'1.0.0', publiee:'1.1.0', publication:'- Aperçu des images dans la fenêtre d’un agent.',
        ecriture:true, main:'125fe873', echeance:dateLocale(new Date(Date.now()-86400000)), changements:[
          construire('Filtres du journal','branche','filtres-journal',null,null,null,3),
          construire('Dictée vocale','pr','dictee',42,'prete','Contrôles réussis.',8),
          construire('Tri des tâches','pr','tri',43,'conflit','Résous le conflit avant la fusion.',24),
          construire('Rappels personnalisés','pr','rappels',44,'prete','Contrôles réussis.',2),
          construire('Recherche par projet','fusion','recherche',41,null,null,25),
          construire('Raccourcis personnalisés','fusion','raccourcis',40,null,null,48)
        ] };
    }
    if (geste === 'fusionner') {
      for (const p of d.pr) {
        const x = exemple.changements.find(x => x.numero === p.numero);
        x.type = 'fusion';
        x.date = new Date().toISOString();
        exemple.main = x.sha;
      }
      return {fusionnees:d.pr.map(x => x.numero)};
    }
    if (geste === 'preparer') return {chemin:'version-' + d.version + '/NOUVEAUTES.md'};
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
