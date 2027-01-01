'use strict';
const demoVersions = DEMO && new URLSearchParams(location.search).has('versions');
const etatsPR = { prete:'Prête', conflit:'Conflit', attente:'En attente', brouillon:'Brouillon', echec:'Échec', retard:'À actualiser' };
function etapesVersion(ligne, niveau, ton, nombre=4, direct=false) {
  for (let i=0; i<nombre; i++) {
    const fait = i < niveau, ici = i === niveau;
    const point = elt('span', 'vs-point ' + (fait ? 'vs-vert' : ici ? ton === 'vs-rouge' ? ton : 'vs-jaune' : ''),
      elt('i', '', direct && i === 1 ? '–' : fait ? '✓' : ici ? ton === 'vs-rouge' ? '!' : '◷' : ''));
    point.setAttribute('aria-hidden', 'true');
    ligne.append(point);
  }
}
const deProjet = nom => (/^[aeiouyéèê]/i.test(nom) ? 'd’' : 'de ') + nom;
// L’état vu dans l’app, en nombres et numéros seulement : le titre d’une PR peut venir de n’importe qui.
function vuVersion(l, branche, comparee=true) {
  const prs = l.filter(x => x.type === 'pr'), sans = l.filter(x => x.type === 'branche').length;
  return [comparee && l.filter(x => x.type === 'fusion' || x.type === 'commit').length + ' dans ' + branche + ' à publier',
    prs.length && prs.length + (prs.length === 1 ? ' PR ouverte (' : ' PR ouvertes (') + prs.slice(0, 20).map(x => '#' + x.numero).join(', ') + (prs.length > 20 ? '…' : '') + ')',
    sans && sans + (sans === 1 ? ' branche sans PR' : ' branches sans PR')].filter(Boolean).join(', ');
}
// La demande de « Préparer la version » pour tout projet. Elle ne suppose ni fichier ni méthode : l’agent les cherche dans le projet.
// Celle d’Open Space, plus précise, est dans versions.js.
function demandeProjet(nom, depot, v) {
  const net = s => /^[\w./-]{1,60}$/.test(s || '') ? s : '';
  const branche = net(v.branche) || 'la branche principale', version = net(v.version);
  const vu = vuVersion(v.changements || [], branche, Number.isInteger(v.pr));
  return `Prépare la prochaine version ${deProjet(nom)}${depot ? ' (dépôt ' + depot + ')' : ''}${version ? ', après la ' + version : ''}.

${v.aucune ? 'GitHub n’a encore aucune version publiée. ' : ''}${vu ? 'Vu dans l’app : ' + vu + (v.incomplet ? ', relevé partiel' : '') + '. ' : ''}Vérifie l’état réel, il a pu changer.

1. Cherche comment ce projet se publie : consignes pour les agents, README, notes de version, scripts et publications passées. Si rien ne le dit, propose-moi une méthode et attends ma réponse.
2. Vérifie que le travail terminé est commité, poussé et fusionné dans ${branche}, copies de travail comprises. Termine ce qui manque en suivant les consignes du projet. Laisse de côté ce qui est en cours, demande un choix ou vient de quelqu’un d’autre, et dis-le-moi.
3. Propose le numéro, écris les notes là où le projet les garde et lance ses vérifications, sans publier.
4. Montre-moi le numéro, les notes et ce qui reste de côté, puis attends mon accord.
5. Après mon accord, publie avec la méthode du projet et vérifie que la version est en ligne.`;
}
// Deux lectures indépendantes. Un dépôt lent ne retarde pas les conversations.
// Les réponses d’un projet refermé ne doivent jamais apparaître dans le suivant.
const fichesProjets = (() => {
  let nom = '', page = 0, fils, depots, projets, attente, prochain, numero = 0, lectureGit = 0;
  let depot = 0, rubrique = 'commits', panne = false, erreurGit = false, revision = 0;
  // Le sous-onglet choisi reste le même d’un projet à l’autre. Sans dépôt Git, « Versions » laisse la place aux conversations.
  let sousOnglet = 'versions';
  // La période des conversations : tout l’historique, ou une semaine. `decalage` vaut 0 pour celle en cours, -1 pour la précédente.
  let semaine = false, decalage = 0, journal = null, tousCommits = false, seulesReprises = false;
  const actif = () => !parId('avancement').hidden && !document.hidden;
  // En cas d’échec de la première lecture, le suivi Git reste accessible.
  const disponibles = () => projets ?? (panne ? suiviProjets : new Set());
  const ordre = () => projets ? classerProjets(projets.values()).map(p => p.nom) : [...disponibles().keys()];
  const redessiner = () => { revision++; if (actif()) suivreAvancement(); };
  const date = t => t ? new Date(t).toLocaleDateString('fr-FR', {day:'numeric', month:'short', year:new Date(t).getFullYear() === new Date().getFullYear() ? undefined : 'numeric'}) : '';
  const bouton = (texte, classe, action) => {
    const b = elt('button', classe, texte);
    b.dataset.fiche = action;
    return b;
  };
  async function lire(url, delai=25000) {
    const r = await fetch('/api/' + url, {signal:AbortSignal.timeout(delai)});
    if (!r.ok) throw new Error();
    return r.json();
  }
  async function conversations() {
    clearTimeout(attente);
    const n = ++numero;
    try {
      // L’historique dit aussi quels projets ont encore leur dossier : la semaine ne montre que ceux-là.
      const [r, s] = await Promise.all([
        DEMO ? filsDemo(nom, page) : lire('conversations-projet?projet=' + encodeURIComponent(nom) + '&page=' + (semaine ? 0 : page)),
        semaine && (DEMO ? semaineProjets.demo(decalage) : lire('semaine?decalage=' + decalage, 40000))
      ]);
      if (n !== numero) return;
      projets = new Map(r.projets.map(p => [p.nom, p]));
      if (nom && !projets.has(nom)) return afficherProjet('');
      fils = r;
      if (s) {
        for (const [p, c] of s.couleurs || []) rangs.set(p, c);
        journal = s;
      } else page = r.page;
      panne = false;
    } catch { if (n !== numero) return; panne = true; }
    redessiner();
    attente = setTimeout(() => { if (actif()) conversations(); }, (fils?.etat.enCours || semaine && journal?.etat?.enCours) && !panne ? 2000 : 60000);
  }
  async function revisions() {
    clearTimeout(prochain);
    const n = ++lectureGit;
    if (!details || !nom || !suiviProjets.get(nom)?.length) { depots = null; return; }
    try {
      const l = DEMO ? gitDemo(nom) : await lire('historique-git?projet=' + encodeURIComponent(nom));
      if (n !== lectureGit) return;
      depots = l;
      if (depot >= suiviProjets.get(nom).length) depot = 0;
      if (rubrique === 'entrants' && !l[depot]?.suivi) rubrique = 'commits';
      erreurGit = false;
    } catch { if (n !== lectureGit) return; erreurGit = true; }
    redessiner();
    prochain = setTimeout(() => { if (actif()) revisions(); }, 30000);
  }
  function ouvrir(projet) {
    if (nom !== projet) {
      nom = projet;
      page = depot = 0;
      details = tousCommits = seulesReprises = false;
      fils = depots = null;
      panne = erreurGit = false;
      rubrique = 'commits';
    }
    conversations();
    revisions();
    memoiresProjets.ouvrir(nom);
  }
  function choisirPeriode(parSemaine, pas=0) {
    const suivant = Math.min(0, decalage + pas);
    if (semaine === parSemaine && suivant === decalage) return;
    semaine = parSemaine;
    decalage = suivant;
    journal = null;
    page = 0;
    panne = tousCommits = seulesReprises = false;
    conversations();
    redessiner();
  }
  // Les projets de la semaine qui ont encore leur dossier, ou seulement celui choisi.
  const actifs = () => (journal?.projets || []).filter(p => nom ? p.nom === nom : disponibles().has(p.nom));
  function filsSemaine() {
    const taille = 8, l = actifs().flatMap(p => (nom && seulesReprises ? bilanReprises(p.conversations).reprises : p.conversations).map(c => ({...c, projet:p.nom}))).sort((a,b) => b.t - a.t);
    page = Math.max(0, Math.min(page, Math.ceil(l.length / taille) - 1));
    return {total:l.length, conversations:l.slice(page * taille, (page + 1) * taille), page, suite:l.length > (page + 1) * taille, etat:journal.etat || {}};
  }
  function marquerReprise(c) {
    const ici = decalage, choix = choixReprise(c, motif => {
      if (!semaine || decalage !== ici) return;
      for (const p of journal?.projets || []) for (const x of p.conversations) if (x.id === c.id) x.motif = motif;
      if (document.activeElement === choix) choix.blur();
      redessiner();
      parId('a-historique').querySelector('[data-fiche="' + CSS.escape('motif-' + c.id) + '"]')?.focus({preventScroll:true});
      conversations(); // une lecture partie avant ce choix ne doit pas l’effacer
    });
    choix.dataset.fiche = 'motif-' + c.id;
    return choix;
  }
  function montrerSemaine(visible) {
    const zone = parId('a-semaine'), l = actifs(), enCours = !!journal?.etat?.enCours;
    for (const b of parId('a-periode').querySelectorAll('[data-periode]')) b.setAttribute('aria-pressed', (b.dataset.periode === 'semaine') === semaine);
    parId('a-periode').hidden = !visible;
    parId('a-semaines').hidden = !semaine;
    zone.hidden = !semaine || !visible;
    if (!semaine) return zone.replaceChildren();
    parId('a-dates').textContent = semaineProjets.dates(decalage);
    parId('a-apres').disabled = !decalage;
    parId('a-copier').disabled = !l.length || enCours;
    zone.replaceChildren(...(l.length ? nom ? semaineProjets.fiche(l[0], tousCommits, seulesReprises) : semaineProjets.activite(l) : []));
    const note = panne ? 'La semaine n’a pas pu être lue. Nouvel essai dans une minute.' : !journal ? 'Lecture…' :
      enCours ? 'Lecture des conversations : ' + journal.etat.fait + ' sur ' + journal.etat.total + '. Chiffres provisoires.' : l.length ? '' : 'Aucune activité cette semaine-là.';
    if (note) zone.append(elt('p', 'a-indication', note));
  }
  function changerDepots() {
    if (!nom || !actif()) return;
    revisions();
  }
  function quand(t) {
    if (!t) return '';
    const jour = new Date(t), hier = new Date();
    hier.setDate(hier.getDate()-1);
    const prefixe = jour.toDateString() === new Date().toDateString() ? 'Aujourd’hui' : jour.toDateString() === hier.toDateString() ? 'Hier' : date(t);
    return prefixe + ', ' + jour.toLocaleTimeString('fr-FR',{hour:'2-digit',minute:'2-digit'}).replace(':',' h ');
  }
  function listeFils() {
    const vus = semaine ? journal && filsSemaine() : fils;
    const cadre = elt('div', 'a-historique');
    const titre = elt('h3', '', 'Conversations', vus && elt('small', '', String(vus.total)));
    const pagination = elt('div', 'a-pages');
    if (vus && (page || vus.suite)) {
      const avant = bouton('‹', '', 'avant'), apres = bouton('›', '', 'apres');
      avant.disabled = !page; apres.disabled = !vus.suite;
      avant.setAttribute('aria-label', 'Conversations plus récentes');
      apres.setAttribute('aria-label', 'Conversations plus anciennes');
      pagination.append(avant, apres);
    }
    cadre.append(elt('div', 'a-entete', titre, pagination));
    const message = panne ? 'Historique indisponible.' : !vus ? 'Lecture…' : vus.etat.enCours ? 'Indexation en cours…' :
      !vus.total ? semaine ? 'Aucune conversation cette semaine-là.' : 'Aucune conversation enregistrée.' : '';
    if (message) cadre.append(elt('p', 'a-indication', message));
    const lignes = (vus?.conversations || []).map(c => {
      const b = bouton('', 'a-conversation', 'fil-' + c.id);
      b.disabled = !c.ouvrable;
      b.title = [c.nom, c.t && new Date(c.t).toLocaleString('fr-FR'), c.demandes && pluriel(c.demandes, 'demande'), c.ouvrable ? 'Ouvrir dans ' + nomIA(c.equipe) : 'Ouverture indisponible'].filter(Boolean).join(' · ');
      b.style.setProperty('--projet', couleurProjet(c.projet));
      b.append(elt('span','a-bulle'),elt('span', 'a-nom-fil', c.nom || 'Sans titre', !nom && elt('small','',c.projet)), elt('small', '', [nomIA(c.equipe), c.pannes && pluriel(c.pannes, 'panne')].filter(Boolean).join(' · ')), elt('time', '', quand(c.t)), elt('span', 'a-fleche', c.ouvrable ? '↗' : ''));
      return semaine && nom ? elt('li', 'a-marquable', b, marquerReprise(c)) : elt('li', '', b);
    });
    cadre.append(elt('ul', '', ...lignes));
    return cadre;
  }
  function depotGit() {
    const cadre = elt('div', 'a-historique a-depot'), d = depots?.find(g => g.nom === suiviProjets.get(nom)?.[depot]?.nom);
    cadre.append(elt('div', 'a-entete', elt('h3', '', 'Activité Git'), d && elt('span', 'a-branche', d.branche || 'Sans branche')));
    if (erreurGit || d?.erreur) cadre.append(elt('p', 'a-indication', erreurGit ? 'Détail Git indisponible.' : d.erreur));
    if (!d) {
      if (!erreurGit) cadre.append(elt('p', 'a-indication', depots ? 'Dépôt inaccessible.' : 'Lecture…'));
      return cadre;
    }
    const onglets = elt('div', 'a-choix');
    const choix = [['commits','Commits'],['modifs','Fichiers'],['entrants','À récupérer']];
    for (const [k, texte] of choix) {
      if (k === 'entrants' && !d.suivi && !d.entrants.length) continue;
      const plus = d['plus' + k[0].toUpperCase() + k.slice(1)];
      const b = bouton(texte + (k === 'commits' ? '' : ' ' + d[k].length + (plus ? '+' : '')), '', k);
      b.setAttribute('aria-pressed', rubrique === k);
      onglets.append(b);
    }
    cadre.append(onglets);
    const legende = rubrique === 'modifs' ? 'Fichiers non commités' :
      d.suivi ? 'Branche suivie · ' + d.suivi : 'Aucune branche distante suivie';
    cadre.append(elt('p', 'a-indication', legende));
    const liste = elt('ul', 'a-journal');
    liste.dataset.journal = JSON.stringify([nom,d.nom,rubrique]);
    for (const x of d[rubrique]) {
      if (rubrique === 'modifs') {
        liste.append(elt('li', '', elt('span', 'a-fichier', x.chemin), elt('small', 'a-local', x.etat)));
        continue;
      }
      const etat = { envoye:'Sur le distant', local:'Non envoyé', entrant:'À récupérer', inconnu:'Non vérifié' }[x.etat];
      const ligne = elt('li', '', elt('span', 'a-sujet', x.titre || 'Sans titre'), elt('time', '', date(x.t)),
        elt('small', '', elt('code', '', x.sha.slice(0,7)), ' · ', x.auteur), elt('small', 'a-' + x.etat, etat));
      ligne.title = [x.sha, x.titre, new Date(x.t).toLocaleString('fr-FR')].join(' · ');
      liste.append(ligne);
    }
    if (!liste.childElementCount && !d.erreur && !erreurGit) cadre.append(elt('p', 'a-indication', {
      commits:'Aucun commit sur cette branche.', modifs:'Aucune modification.', entrants:'Rien à récupérer.'
    }[rubrique]));
    cadre.append(liste);
    if (d['plus' + rubrique[0].toUpperCase() + rubrique.slice(1)]) cadre.append(elt('p', 'a-indication', 'Liste limitée aux ' + d[rubrique].length + ' premiers éléments.'));
    return cadre;
  }
  // Le tableau est en lecture seule. La version installée n'est connue que pour Open Space.
  function tableau(d) {
    const v = d.publication || {};
    const l = [...(v.changements || [])];
    if (v.version) l.push({type:'publication',titre:'Version ' + v.version});
    if (!l.length) return null;
    const table = elt('div','vs-table vs-lecture',elt('div','vs-grille vs-entete',
      ...['Changement','Poussé','Fusionné','Publié','État'].map(t => elt('span','',t))));
    for (const x of l) {
      const pub = x.type === 'publication', fusion = x.type === 'fusion' || x.type === 'commit';
      const etat = pub ? 'Publiée' : fusion ? 'À publier' : x.type === 'branche' ? 'Sans PR' : etatsPR[x.etat] || 'À vérifier';
      const ton = pub ? 'vs-vert' : fusion ? 'vs-violet' : ['echec','conflit'].includes(x.etat) ? 'vs-rouge' : 'vs-jaune';
      const ref = pub ? v.serveur ? 'Dernière étiquette du serveur' : 'Dernière publication' : [x.numero ? 'PR #' + x.numero : x.branche || x.sha?.slice(0,8),
        x.date && date(Date.parse(x.date))].filter(Boolean).join(' · ');
      const ligne = elt('div','vs-grille',elt('span','vs-nom',elt('b','',x.titre),elt('small','',ref)));
      ligne.title = [x.titre,ref,x.raison].filter(Boolean).join(' · ');
      etapesVersion(ligne, pub ? 3 : fusion ? 2 : 1, ton, 3, x.type === 'commit');
      ligne.append(elt('span','vs-puce ' + ton,etat));
      table.append(elt('div','vs-rang',elt('span'),ligne));
    }
    return table;
  }
  function entete(titre, v) {
    const actualiser = bouton('↻', 'vs-actualiser','relire');
    actualiser.title = 'Actualiser';
    actualiser.setAttribute('aria-label',actualiser.title);
    const compteur = Number.isInteger(v?.pr) ? elt('span','vs-puce vs-violet', v.pr + ' PR à publier') :
      v?.directs ? elt('span','vs-puce vs-violet', pluriel(v.directs, 'commit') + ' à publier') : null;
    return elt('div','vs-ligne vs-haut',elt('h2','vs-ligne',titre,compteur),
      elt('div','vs-ligne', v?.perimee ? 'À vérifier' : v?.heure ? 'Vérifié ' + majAge(v.heure) : '', actualiser));
  }
  function bilan(noms) {
    const liste = elt('div','a-bilan'), lignes = [];
    for (const projet of noms) {
      const depots = suiviProjets.get(projet);
      if (!depots?.length) continue;
      const b = elt('button','',elt('b','',projet),elt('span','',...etatsProjet(depots,gitVu.find(g=>g.projet===projet))),elt('span','','›'));
      b.dataset.bilan = projet;
      b.style.setProperty('--projet', couleurProjet(projet));
      b.onclick = () => afficherProjet(projet);
      lignes.push(b);
    }
    liste.append(...regrouperProjets('a-autres-versions', lignes));
    return liste.childElementCount ? [entete('Versions des projets'),liste] : [];
  }
  let dernier = '', details = false;
  function montrer(noms = ordre()) {
    const versions = parId('a-versions'), historique = parId('a-historique'), bureau = parId('a-bureau');
    const liste = suiviProjets.get(nom) || [];
    // Le moteur n’affiche ce module qu’après vérification du dépôt « Open Space ».
    const special = nom === 'Open Space' && !parId('versions').hidden;
    const cle = JSON.stringify([revision,CLAIR,nom,special,suiviLu,nom ? liste : [noms, ...suiviProjets],gitVu]);
    if (cle === dernier) return;
    if (document.activeElement?.matches('#a-historique .motif-reprise')) return; // une liste ouverte ne se referme pas toute seule
    dernier = cle;
    const focus = document.activeElement?.dataset.fiche;
    const avant = parId('a-fiche').querySelector('.a-journal'), position = avant?.scrollTop;
    const resumes = nom ? [] : bilan(noms), lectureSuivi = !nom && !resumes.length && !(suiviLu && (projets || panne));
    const avecVersions = special || !!liste.length || !!resumes.length || lectureSuivi;
    const vu = sousOnglet === 'versions' && !avecVersions ? 'conversations' : sousOnglet;
    for (const b of parId('a-sous-onglets').children) {
      b.setAttribute('aria-pressed', b.dataset.sousOnglet === vu);
      if (b.dataset.sousOnglet === 'versions') b.hidden = !avecVersions;
    }
    bureau.hidden = !special || vu !== 'versions';
    historique.hidden = vu !== 'conversations';
    memoiresProjets.montrer(vu === 'memoire', noms);
    if (special && !window.versionsBureau?.initialise) window.versionsBureau?.ouvrir();
    montrerSemaine(vu === 'conversations');
    historique.replaceChildren(listeFils());
    versions.replaceChildren();
    parId('vs-dossier')?.replaceChildren();
    parId('vs-branche')?.replaceChildren();
    if (!nom) versions.append(...(lectureSuivi ? [elt('p','a-indication','Lecture…')] : resumes));
    else if (liste.length) {
      const d = liste[depot] || liste[0], v = d.publication;
      const cadre = special ? parId('vs-dossier') : versions;
      if (!special) cadre.append(entete('Versions ' + deProjet(nom), v));
      if (liste.length > 1) {
        const choix = elt('nav','a-depots'), releve = gitVu.find(g=>g.projet===nom);
        choix.setAttribute('aria-label','Choisir le dépôt');
        for (const g of liste) {
          // Ce qui attend se voit sans ouvrir chaque dépôt.
          const git = releve?.depots.find(r=>r.nom===g.nom), retard = g.etat === 'inconnu' ? git?.retard : g.retard;
          const reste = motsGit({commits:git?.commits, retard}), b = bouton(g.nom,'','depot-' + g.nom);
          if (reste) b.append(elt('small', retard ? 'a-entrant' : '', reste));
          b.setAttribute('aria-pressed',g === d);
          choix.append(b);
        }
        cadre.append(choix);
      }
      const [etat] = etatsProjet([d],gitVu.find(g=>g.projet===nom),true);
      const resume = bouton('', special ? 'vs-git' : 'a-resume-git','detail');
      const texte = details ? 'Réduire ↑' : 'Détail ↓';
      resume.append(special ? etat.querySelector('.suivi-git') : etat, elt('span','',texte));
      resume.setAttribute('aria-expanded',details);
      (special ? parId('vs-branche') : cadre).append(resume);
      if (!special && v?.incomplet) cadre.append(elt('p','a-indication',v.serveur ? 'Liste des changements indisponible pour le moment.' : 'Relevé GitHub partiel.'));
      if (!special) {
        const table = tableau(d);
        if (table) cadre.append(table);
        // Réservé aux dépôts GitHub où le compte connecté peut écrire.
        if (v?.ecriture) cadre.append(elt('div','vs-bas',
          elt('small','','Ouvre une conversation avec la demande déjà écrite. Un agent suit la méthode du projet, puis attend ton accord pour publier.'),
          bouton('Préparer la version','vs-fort vs-preparer','preparer')));
      }
      if (details) cadre.append(depotGit());
    }
    versions.hidden = vu !== 'versions' || !versions.childElementCount;
    if (enSillage()) mouvementsProjetsIris(nom, vu, vu === 'versions' ? [depot, details, rubrique].join(':') : vu === 'conversations' ? [semaine, decalage, page].join(':') : '');
    const apres = parId('a-fiche').querySelector('.a-journal');
    if (position && apres?.dataset.journal === avant.dataset.journal) apres.scrollTop = position;
    if (focus) parId('a-fiche').querySelector('[data-fiche="' + CSS.escape(focus) + '"]')?.focus({preventScroll:true});
  }
  parId('a-fiche').addEventListener('click', async e => {
    const action = e.target.closest('button')?.dataset.fiche;
    if (!action) return;
    if (action.startsWith('fil-')) {
      if (DEMO) signaler('Conversation simulée · ' + (nom || 'Tous les projets'));
      else if (!await envoyer('ouvrirTrouve', action.slice(4))) { signaler('Impossible d’ouvrir cette conversation.'); conversations(); }
    } else if (action === 'avant' || action === 'apres') {
      page += action === 'avant' ? -1 : 1;
      if (semaine) redessiner(); else conversations();
    } else if (action.startsWith('depot-')) {
      depot = Math.max(0, (suiviProjets.get(nom) || []).findIndex(g => g.nom === action.slice(6)));
      rubrique = 'commits';
      redessiner();
    } else if (action === 'commits-semaine') {
      tousCommits = !tousCommits;
      redessiner();
    } else if (action === 'reprises') {
      seulesReprises = !seulesReprises;
      page = 0;
      redessiner();
    } else if (action === 'relire') {
      await suivreProjets(true);
      revisions();
    } else if (action === 'preparer') {
      const l = suiviProjets.get(nom) || [], d = l[depot] || l[0];
      if (d?.publication) ouvrirLanceur({projet:nom, texte:demandeProjet(nom, l.length > 1 && d.nom, d.publication)});
    } else if (action === 'detail') {
      details = !details;
      revisions();
      redessiner();
    } else { rubrique = action; redessiner(); }
  });
  document.addEventListener('visibilitychange', () => { if (actif()) ouvrir(nom); });
  parId('a-sous-onglets').addEventListener('click', e => {
    const choisi = e.target.closest('button')?.dataset.sousOnglet;
    if (!choisi) return;
    sousOnglet = choisi;
    redessiner();
    if (!parId('a-bureau').hidden) window.versionsBureau?.ouvrir();
  });
  parId('a-periode').addEventListener('click', async e => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.periode) return choisirPeriode(b.dataset.periode === 'semaine');
    if (b.id !== 'a-copier') return choisirPeriode(true, b.id === 'a-avant' ? -1 : 1);
    try { await navigator.clipboard.writeText(semaineProjets.texte(actifs(), decalage, nom)); b.textContent = 'Copié'; }
    catch { b.textContent = 'Réessaie'; }
    setTimeout(() => { b.textContent = 'Copier'; }, 2500);
  });
  return { ouvrir, montrer, get nom() { return nom; }, changerDepots, get projets() { return ordre(); } };

  // La démonstration n'ouvre aucun logiciel et ne lit aucun dépôt.
  function filsDemo(projet, page) {
    const noms = ['Écran de pause','Relecture du combat','Sons des salles','Animations de parade','Options de difficulté','Essai du tutoriel','Réglages de la caméra','Options graphiques','Décor de la vallée','Plan de la première mission'];
    const nomsProjets = demoVersions ? ['Open Space','ÉCHO','Shuren','Notes'] : [...new Set(['Projet A','Projet B','Projet K',...derniers.filter(a => !a.essai).map(a => a.projet)])];
    const projets = nomsProjets.map((nom,i) => ({nom,nombre:i===0 ? demoVersions ? 12 : 10 : i===1 ? 3 : 2,t:Date.now()-(i+1)*3600000}));
    // Le bouton Versions de la démo ouvre Open Space, même sans conversation.
    if (!demoVersions) projets.push({nom:'Sans activité',nombre:0,t:0}, {nom:'Open Space',nombre:0,t:0});
    const sujets = {
      'Open Space':['Suivi des versions par projet','Ajuster les thèmes du bureau','Déplacement de la chambre','Filtres du journal','Organiser les onglets','Conversations archivées','Mode silencieux','Paramètres des agents','Recherche rapide','Raccourcis du bureau','Barre de titre','Préparer la version'],
      'ÉCHO':['Éclairage des galeries','Portée du grappin','Décor de la vallée'],
      'Shuren':['Animations de parade','Relecture du combat'],
      'Notes':['Relecture des notes','Première présentation'],'Projet A':noms
    };
    const l = projets.filter(p=>!projet || p.nom===projet).flatMap(p=>Array.from({length:p.nombre},(_,i) => ({
      id:'fictif-'+p.nom+'-'+i, equipe:i%2 ? 'claude':'codex', ouvrable:true,projet:p.nom,
      t:p.t-([0,19,27][i] ?? i*24)*3600000, nom:sujets[p.nom]?.[i] || 'Préparer les prochaines étapes'
    }))).sort((a,b)=>b.t-a.t);
    const taille = demoVersions ? 3 : 8;
    return {projets,total:l.length,conversations:l.slice(page*taille,(page+1)*taille),page,suite:l.length>(page+1)*taille,etat:{enCours:false}};
  }
  function gitDemo(projet) {
    const commit = (titre,etat,i) => ({titre,etat,sha:(etat==='entrant' ? ['1e20b78','427f3ef','abc5d21','c6f22a1'] : ['d31a0eb','a812ce2','18f609b','780ed12'])[i],auteur:i%2?'Camille':'Alex',t:Date.now()-(i+1)*86400000});
    return suiviProjets.get(projet).map(d => ({
      nom:d.nom,branche:d.branche,suivi:d.suivi,
      modifs:['Source/Menu.cpp','Source/Options.cpp','README.md','Tests/Menu.cpp','Notes.txt'].slice(0,d.modifs).map((chemin,i)=>({chemin,etat:i?'Modifié':'Nouveau'})),
      commits:['Ajuster le menu de pause','Corriger le volume des effets','Préparer le tutoriel','Revoir les raccourcis'].map((titre,i)=>commit(titre, i<d.avance?'local':'envoye',i)),
      entrants:['Ajouter une option de contraste','Afficher les commandes','Corriger la sauvegarde','Revoir le panneau'].slice(0,d.retard).map((titre,i)=>commit(titre,'entrant',i))
    }));
  }
})();
