'use strict';
// L’arbre complète les cartes après leur mise en page. Les lignes enfants restent
// disponibles pour la fiche, qui conserve toutes les actions de la tâche.
const afficherEquipes = (() => {
  const complement = document.createElement('div');
  complement.id = 'equipes-recentes';
  grille.append(complement);
  const echapper = (valeur) =>
    String(valeur ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

  const chemins = {
    bulle: 'M6 4h12a3 3 0 0 1 3 3v8a3 3 0 0 1-3 3h-7l-6 4v-4a3 3 0 0 1-2-3V7a3 3 0 0 1 3-3z M8 9h8 M8 13h5',
    droite: 'm9 6 6 6-6 6',
    bas: 'm6 9 6 6 6-6',
    lien: 'M14 4h6v6M20 4 9 15M10 5H6a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2v-4',
    robot: 'M6 7h12q3 0 3 3v7q0 3-3 3H6q-3 0-3-3v-7q0-3 3-3M12 7V3M9 12v3m6-3v3',
    arbre: 'M12 8v4M5 16v-4h14v4M9 3h6v5H9zM2 16h6v5H2zm14 0h6v5h-6z',
    q: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M9 9q0-3 3-3c4 0 4 4 2 5l-2 1v1.5M12 17v.1',
  };
  const ico = (n) =>
    `<svg class="sym" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${chemins[n]}"/></svg>`;

  const mots = {
    panne: 'En panne',
    question: 'À toi de répondre',
    cours: 'En cours',
    attente: 'En attente',
    pause: 'En pause',
    fini: 'Terminé',
    tard: 'Plus tard',
    relire: 'À relire',
    absent: 'Hors du suivi',
    historique: 'Historique',
    stoppe: 'Arrêté',
  };
  const rang = ['panne', 'question', 'cours', 'attente', 'relire', 'pause', 'fini', 'tard', 'stoppe', 'historique', 'absent'];
  const urgence = (n) => n.etat === 'question' || n.etat === 'panne';
  const niveau = (n) => rang.indexOf(n.etat);
  const date = (t) => (t ? new Date(t).toLocaleString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '');
  const role = (n) => (n.aide ? 'Sous-agent' : n.parent ? 'Sous-conversation' : 'Principale');

  const symbole = (n) =>
    n.parent && !n.aide
      ? `<span class="icone">${ico('bulle')}</span>`
      : `<span class="visage ${n.aide ? 'mini' : ''}">${portraitsIris.robot(n.etat, portraitsIris.graine(n.id) % 3).innerHTML}</span>`;
  const pluriel = (v, s) => (v ? v + ' ' + s + (v > 1 ? 's' : '') : '');
  const egal = (a, b) => a.id.localeCompare(b.id);
  const notices = new WeakMap();
  let dernier,
    groupeLu,
    racineDepliee = null;
  const anciens = new Map();
  function etatMembre(a, ligne) {
    if (a.archive) return 'historique';
    if (a.stoppe) return 'stoppe';
    if (ligne) {
      const etat = etatLigne(ligne);
      return etat === 'fini' && relectures.has(a.id) ? 'relire' : etat;
    }
    if (!a.type) {
      if (a.etat === 'attend') return 'question';
      if (a.attente) return 'attente';
      return a.etat === 'pause' ? 'pause' : 'cours';
    }
    if (a.geste === 'tard') return 'tard';
    if (a.panne) return 'panne';
    if (a.type === 'question') return 'question';
    return a.enCours || a.attente ? 'attente' : 'fini';
  }

  function familles(liste, source = {}) {
    const tous = new Map();
    const ouvrables = new Set(dernier.ouvrablesEquipe);
    const lignes = new Map(listesVues.flatMap(([, l]) => l.map((r) => [r.id, r])));
    for (const a of liste) {
      if (!a.id) continue;
      const q = a.type ? a : null;
      const etat = etatMembre(a, lignes.get(a.id));
      const aide = !!a.chef || a.origine === 'Sous-agent';
      const parent = a.chef || source[a.id] || a.parent || anciens.get(a.id)?.parent || '';
      const t = a.t || a.depuis || 0;
      const texte = a.archive
        ? 'Dernière activité enregistrée' + (t ? ' le ' + date(t) : '')
        : q?.attente || q?.aVoir || q?.texte || a.action || mots[etat];
      tous.set(a.id, {
        id: a.id,
        nom: a.nom || (aide ? 'Sous-agent' : 'Conversation'),
        projet: a.projet,
        ia: a.equipe,
        ouvrable: !!a.ouvrable || !!anciens.get(a.id)?.ouvrable || ouvrables.has(a.id),
        parent,
        parentNom: a.parent === parent ? a.parentNom : '',
        aide,
        etat,
        texte,
        t,
        enfants: [],
      });
    }
    for (const n of [...tous.values()]) {
      if (!n.parent || tous.has(n.parent)) continue;
      const ancien = anciens.get(n.parent);
      tous.set(n.parent, {
        id: n.parent,
        nom: n.parentNom || ancien?.nom || 'Conversation principale',
        ia: n.ia,
        projet: n.projet,
        parent: '',
        etat: 'absent',
        texte: 'Cette conversation ne figure plus dans le relevé actuel.',
        enfants: [],
        t: 0,
      });
    }
    for (const n of tous.values()) {
      const visites = new Set([n.id]);
      for (let p = tous.get(n.parent); p; p = tous.get(p.parent)) {
        if (visites.has(p.id)) {
          n.parent = '';
          break;
        }
        visites.add(p.id);
      }
      if (n.parent) tous.get(n.parent).enfants.push(n);
    }
    const groupes = [];
    for (const racine of tous.values()) {
      if (racine.parent || racine.aide) continue;
      const famille = [];
      function ajouter(n) {
        n.index = famille.length;
        famille.push(n);
        n.enfants.sort(
          (a, b) =>
            Number(urgence(b)) - Number(urgence(a)) ||
            Number(a.etat === 'historique') - Number(b.etat === 'historique') ||
            Number(a.aide) - Number(b.aide) ||
            egal(a, b)
        );
        for (const enfant of n.enfants) ajouter(enfant);
      }
      ajouter(racine);
      const demandes = famille.filter((n) => n.parent && urgence(n));
      const conv = famille.filter((n) => !!n.parent && !n.aide).length,
        agents = famille.filter((n) => n.aide).length;
      groupes.push({ racine, famille, demandes, conv, agents, ordre: Math.min(...famille.map(niveau)), t: Math.max(...famille.map((n) => n.t)) });
    }
    return groupes.sort((a, b) => a.ordre - b.ordre || b.t - a.t || egal(a.racine, b.racine));
  }

  // Une ligne ouvre la tâche, son bouton seul peut quitter Open Space.
  function cible(g, n) {
    if (n.ouvrable) return n;
    if (!n.aide) return null;
    let p = n;
    while (p?.parent) {
      p = g.famille.find((a) => a.id === p.parent);
      if (p?.ouvrable) return p;
    }
    return null;
  }

  function contenu(g, replie) {
    function arbre(n) {
      const cibleApp = cible(g, n);
      const qui =
        cibleApp && cibleApp !== n
          ? 'Ouvrir la conversation de rattachement dans ' + nomIA(cibleApp.ia) + ' · ' + cibleApp.nom
          : cibleApp
            ? 'Ouvrir dans ' + nomIA(n.ia) + ' · ' + n.nom
            : 'Ouvrir la tâche à droite · ' + n.nom;
      const titre = [role(n), n.nom, n.etat === 'historique' ? date(n.t) : mots[n.etat]].join(' · ');
      const active = lecture.open && filDe === n.id;
      return `<div class="rameau ${n.aide ? 'delegue' : ''}">
    <div class="ar-ligne ${active ? 'choisie' : ''} ${urgence(n) ? 'urgence' : ''}">
     <button type="button" class="ligneMembre" data-eq="n${n.index}" data-membre="${echapper(n.id)}" aria-pressed="${active}" aria-label="${echapper('Voir la tâche à droite · ' + titre)}" title="${echapper(titre)}">
      ${symbole(n)}<span class="titre">${echapper(n.nom)}</span>${urgence(n) ? ico('q') : ''}
     </button>
     <button type="button" class="ar-ouvrir" data-eq="o${n.index}" title="${echapper(qui)}" aria-label="${echapper(qui)}">Ouvrir${ico(cibleApp ? 'lien' : 'droite')}</button>
    </div>
    ${n.enfants.map(arbre).join('')}</div>`;
    }
    const n = g.racine;
    const retour =
      filDe === n.id || n.etat === 'absent'
        ? ''
        : `<button type="button" class="v-retour" data-eq="n0" title="${echapper(n.nom)}">${ico('droite')}Conversation principale</button>`;
    return `<div class="v-entete">
    <button type="button" class="v-plier" data-eq="plier" aria-controls="v-branches" aria-expanded="${!replie}">
     ${ico('arbre')}<span>Équipe</span>${quantites(g)}<span class="ecart"></span>${ico('bas')}
    </button>
    ${retour}
   </div>
   <div id="v-branches" class="defile"${replie ? ' hidden' : ''}><div class="tronc">${n.enfants.map(arbre).join('')}</div></div>`;
  }
  function quantites(g) {
    return `${g.conv ? `<span class="nombre" title="${pluriel(g.conv, 'sous-conversation')}" aria-label="${pluriel(g.conv, 'sous-conversation')}">${ico('bulle')}${g.conv}</span>` : ''}${g.agents ? `<span class="nombre robot" title="${pluriel(g.agents, 'sous-agent')}" aria-label="${pluriel(g.agents, 'sous-agent')}">${ico('robot')}${g.agents}</span>` : ''}`;
  }
  function dessinerVolet(g) {
    const zone = voletEquipe;
    if (!g) {
      groupeLu = null;
      racineDepliee = null;
      zone.cle = '';
      zone.hidden = true;
      if (zone.childElementCount) zone.replaceChildren();
      return;
    }
    const meme = groupeLu?.racine.id === g.racine.id;
    const replie = racineDepliee !== g.racine.id;
    if (replie) racineDepliee = null;
    groupeLu = g;
    const cle = JSON.stringify([replie, filDe, g.famille.map((n) => [n.id, n.parent, n.nom, n.etat, n.ouvrable, n.etat === 'historique' ? n.t : 0])]);
    if (cle === zone.cle) return;
    const focus = zone.contains(document.activeElement) ? document.activeElement.dataset.eq : null;
    const position = meme ? zone.querySelector('.defile')?.scrollTop : 0;
    zone.hidden = false;
    zone.cle = cle;
    zone.innerHTML = contenu(g, replie);
    const defile = zone.querySelector('.defile');
    defile.scrollTop = position || 0;
    const courant = defile.querySelector('.choisie');
    if (courant && !replie) {
      const b = defile.getBoundingClientRect(),
        r = courant.getBoundingClientRect();
      if (r.top < b.top || r.bottom > b.bottom) defile.scrollTop += r.top - b.top - (b.height - r.height) / 2;
    }
    if (focus) zone.querySelector('[data-eq="' + focus + '"]')?.focus({ preventScroll: true });
  }
  function lireTache(g, n) {
    if (!n.aide && n.etat !== 'historique') {
      choisir(n.id);
      return;
    }
    // Les sous-agents et les anciennes conversations n’ont pas de ligne native.
    const parent = g.famille.find((p) => p.id === n.parent);
    const connu = {
      id: n.id,
      nom: n.nom,
      projet: n.projet || parent?.projet,
      equipe: n.ia,
      t: n.t,
      branche: true,
      delegue: n.aide && n.ia === 'claude' ? n.parent : '',
      aide: n.aide,
      ouvrable: n.ouvrable,
    };
    choisi = n.id;
    suivreAgent(n.id, connu, false, true);
    ligneVue = n.id;
    lecture.classList.add('x-ligne');
    lecture.dataset.agent = n.id;
    lecture.dataset.tache = '';
    for (const z of [detailLong, detailSuite]) z.replaceChildren();
    const etat = n.etat === 'historique' ? 'fini' : n.etat;
    for (const cle in ETATS) lecture.classList.toggle('e-' + cle, cle === etat);
    detailTete.replaceChildren(
      motIcone(ETATS[etat] ? etat : 'fini', 'x-icone'),
      elt('p', 'x-etat e-' + etat, elt('span', '', role(n)), elt('span', 'quand', mots[n.etat]))
    );
    detailInfo.replaceChildren(elt('span', 'proj', connu.projet || ''), elt('span', '', nomIA(n.ia)));
    detailVif.classList.remove('repond');
    detailVif.replaceChildren(activite({ act: n.texte, quand: '' }, ''), elt('span', 'x-mesure'));
    presenterAgentIris(n.id, ETATS[etat] ? etat : 'fini');
    panneau(derniers, lesTaches);
  }

  async function selectionner(g, n, action = 'arbre') {
    if (!n) return;
    const dest = action === 'ouvrir' && cible(g, n);
    if (dest) {
      if (!(await envoyer('ouvrirTrouve', dest.id))) signaler('Impossible d’ouvrir cette conversation dans son application.');
      return;
    }
    if (retenirLecture()) return;
    racineDepliee = action === 'tache' ? null : g.racine.id;
    lireTache(g, n);
    associer();
    lectureCorps.scrollTop = 0;
  }
  voletEquipe.addEventListener('click', (ev) => {
    const b = ev.target.closest('button[data-eq]');
    if (!b || !groupeLu) return;
    const cle = b.dataset.eq;
    if (cle === 'plier') {
      racineDepliee = racineDepliee === groupeLu.racine.id ? null : groupeLu.racine.id;
      dessinerVolet(groupeLu);
      return;
    }
    selectionner(groupeLu, groupeLu.famille[Number(cle.slice(1))], cle[0] === 'o' ? 'ouvrir' : 'arbre');
  });
  lecture.addEventListener('close', () => {
    if (!lecture.open) dessinerVolet(null);
  });
  // Un clic sur les compteurs est déjà traité par leur propre gestionnaire.
  parId('listes').addEventListener('click', (ev) => {
    const b = ev.target.closest('button.corps');
    const g = b && notices.get(b.querySelector('.v-comptes'));
    if (!g || !enIris()) return;
    ev.stopPropagation();
    selectionner(g, g.racine, 'tache');
  });
  // Les compteurs font partie du bouton de la tâche. Aucun dépliage dans la grille.
  function attacher(carte, g) {
    const b = carte.querySelector(':scope > .corps,:scope > .ar-entete');
    if (!b) return;
    let zone = b.querySelector('.v-comptes');
    if (!g) {
      zone?.remove();
      const pied = b.querySelector('.v-pied');
      if (pied) pied.replaceWith(pied.querySelector('.x-mesure'));
      carte.classList.remove('v-selection');
      return;
    }
    carte.classList.toggle('v-selection', lecture.open && g.famille.some((n) => n.id === filDe));
    if (!zone) {
      zone = elt('span', 'v-comptes');
      const mesure = b.querySelector('.x-mesure');
      if (mesure && carte.matches('#listes > section:is(.cours,.attentes,.faits) li.ir-carte')) {
        const pied = elt('span', 'v-pied');
        mesure.before(pied);
        pied.append(zone, mesure);
      } else if (b.matches('.ar-entete')) b.append(zone);
      else (b.querySelector('.x-info') || b).prepend(zone);
      zone.addEventListener('click', (ev) => {
        ev.stopPropagation();
        const groupe = notices.get(zone);
        const cible = ev.target.closest('.v-rappel') ? groupe.demandes[0] : groupe.racine;
        selectionner(groupe, cible.etat === 'absent' ? groupe.famille[1] : cible);
      });
    }
    notices.set(zone, g);
    const demande = g.demandes[0];
    const cle = JSON.stringify([g.racine.id, g.conv, g.agents, g.demandes.length, demande?.nom]);
    if (zone.cle === cle) return;
    zone.cle = cle;
    zone.dataset.racine = g.racine.id;
    zone.innerHTML =
      quantites(g) +
      (demande
        ? `<span class="v-rappel" title="${echapper(demande.nom)}" aria-label="${g.demandes.length} à traiter">${ico('q')}${g.demandes.length}</span>`
        : '');
  }

  function associer() {
    if (!dernier || !enIris()) {
      dessinerVolet(null);
      return;
    }
    const tous = new Map(anciens);
    for (const a of derniers) tous.set(a.id, a);
    for (const q of lesTaches) tous.set(q.id, { ...tous.get(q.id), ...q, archive: false });
    const groupes = familles(tous.values(), dernier.parentsDirects);
    const racines = new Map(),
      enfants = new Set();
    for (const g of groupes) {
      // Les archives complètent un arbre suivi, sans créer de cartes à elles seules.
      if (g.famille.length === 1 || g.famille.every((n) => n.etat === 'historique' || n.etat === 'absent')) {
        continue;
      }
      racines.set(g.racine.id, g);
      for (const n of g.famille.slice(1)) enfants.add(n.id);
    }
    const zone = parId('listes'),
      montres = new Set(),
      retenus = new Set();
    // La fiche native utilise la ligne sélectionnée, même quand son arbre est replié.
    // Seule la carte de la conversation principale participe à la mise en page.
    for (const section of zone.querySelectorAll('section[data-liste]:not(#notes)')) {
      const visible = !vueListe || section.dataset.liste === vueListe;
      const principales = [];
      for (const b of section.querySelectorAll('ul > li > .corps[data-id]')) {
        const li = b.parentElement,
          id = b.dataset.id,
          g = racines.get(id);
        if (visible) retenus.add(id);
        li.classList.toggle('ar-enfant', enfants.has(id));
        if (!enfants.has(id)) principales.push(li);
        if (visible && g && !montres.has(id)) {
          attacher(li, g);
          montres.add(id);
        } else attacher(li, null);
      }
      const n = principales.length;
      section.classList.toggle('ar-vide', !n);
      const compteur = section.querySelector('h2 span');
      if (compteur && compteur.textContent !== String(n)) compteur.textContent = n;
      if (section.classList.contains('faits')) {
        let caches = 0;
        for (const [i, li] of principales.entries()) {
          const cacher =
            !toutFini && i >= 3 && !li.classList.contains('vise') && !li.querySelector('.v-rappel') && !li.classList.contains('v-selection');
          li.classList.toggle('ar-rangée', cacher);
          if (cacher) caches++;
        }
        const plus = section.querySelector('.plus');
        if (plus) {
          plus.classList.toggle('ar-vide', toutFini ? n <= 3 : !caches);
          const texte = toutFini ? 'Réduire' : caches > 1 ? 'Voir les ' + caches + ' autres' : 'Voir l’autre';
          if (plus.textContent !== texte) plus.textContent = texte;
        }
      }
    }
    // Une rubrique peut contenir uniquement un enfant. On y montre alors son parent avec l’arbre.
    const actifs = [...racines.values()].filter((g) => !montres.has(g.racine.id) && (!vueListe || g.famille.some((n) => retenus.has(n.id))));
    const cle = JSON.stringify([vueListe, ...actifs.map(({ racine: n, t }) => [n.id, n.nom, n.etat, n.projet, n.ia, t])]);
    if (complement.cle !== cle) {
      complement.cle = cle;
      const bloc = (titre, l) =>
        !l.length
          ? ''
          : `<section class="ar-ensemble"><h2>${titre}<span>${l.length}</span></h2>
    <div class="ar-grille">${l
      .map((g) => {
        const n = g.racine;
        return `<article class="ar-famille">
      <button type="button" class="ar-entete">${symbole(n)}<div class="ar-id"><div class="ar-nom" title="${echapper(n.nom)}">${echapper(n.nom)}</div>
       <div class="ar-projet">${echapper([n.projet, nomIA(n.ia), n.etat === 'historique' ? date(g.t) : mots[n.etat]].filter(Boolean).join(' · '))}</div></div></button>
     </article>`;
      })
      .join('')}</div></section>`;
      complement.innerHTML = bloc(vueListe ? 'Conversations principales' : 'Autres conversations liées', actifs);
    }
    const cartes = complement.querySelectorAll('.ar-famille');
    actifs.forEach((g, i) => {
      const carte = cartes[i];
      attacher(carte, g);
      carte.querySelector('.ar-entete').onclick = (ev) => {
        ev.stopPropagation();
        const n = g.famille.find((n) => retenus.has(n.id)) || g.famille[1];
        selectionner(g, n, 'tache');
      };
    });
    const lu = lecture.open && [...racines.values()].find((g) => g.famille.some((n) => n.id === filDe));
    dessinerVolet(lu);
  }
  async function historique() {
    try {
      const r = await fetch('/api/equipes');
      if (!r.ok) throw Error();
      const l = await r.json();
      anciens.clear();
      for (const a of l) anciens.set(a.id, { ...a, archive: true });
    } catch {
      console.warn('Les liens récents n’ont pas pu être actualisés.');
    }
    associer();
  }

  // Un relevé peut redessiner plusieurs listes. N’associer leurs cartes qu’une fois.
  let prevu = false,
    derniereLecture = 0;
  return (d) => {
    if (d) dernier = d;
    if (prevu) return;
    prevu = true;
    queueMicrotask(() => {
      prevu = false;
      associer();
      if (enIris() && !DEMO && dernier?.parentsDirects && !document.hidden && Date.now() - derniereLecture >= 120000) {
        derniereLecture = Date.now();
        historique();
      }
    });
  };
})();
