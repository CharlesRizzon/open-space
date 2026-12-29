// Mode « Sérieux » : ni pièce ni personnages. Un poste de contrôle : les vues à gauche, ce qui t'attend en cartes, le reste dans un tableau.
// Chargé avant bureau.js, qui garde la main : mêmes listes, mêmes gestes. Ici, seulement la forme des lignes, les vues et les mesures. Les couleurs et la mise en page sont dans serieux.css.
let SERIEUX = false, veilleVue = [], vueListe = '', listesVues = [], vuesDessinees = '';
const COLONNES = ['', 'Conversation', 'Projet', 'Activité', 'Avancement', 'Charge', 'Depuis'], VUES = ['À traiter', 'En cours', 'À lancer', 'En attente', 'Terminé', 'Plus tard', 'En pause'];
const navVues = elt('nav', 'x-seul'), entetes = elt('div', 'x-seul', ...COLONNES.map(t => elt('span', '', t))), videVue = elt('p', 'x-seul', 'Rien dans cette liste.'), grille = elt('div', ''), detail = elt('section', 'x-seul'), detailCorps = elt('div', 'x-d-corps');
navVues.id = 'x-vues'; navVues.setAttribute('aria-label', 'Listes'); entetes.id = 'x-entetes'; entetes.setAttribute('aria-hidden', 'true'); videVue.id = 'x-vide'; videVue.hidden = true; grille.id = 'x-table'; detail.id = 'x-detail'; detail.hidden = true; detail.setAttribute('aria-label', 'Détail');
const dessinIcone = d => { const m = document.createElement('template'); m.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`; return m.content.firstChild; }, CERCLE = 'M12 4a8 8 0 1 0 0 16a8 8 0 0 0 0-16z';
const ICONES_VUES = { '': 'M4 7h16M4 12h16M4 17h10', 'À traiter': 'M4 13.500L6.500 5.500h11L20 13.500v5H4zM4 13.500h5a3 3 0 0 0 6 0h5', 'En cours': CERCLE + 'M10.500 9v6l4.500-3z', 'À lancer': 'M5 5l15 7-15 7 2-7zM7 12h6', 'En attente': 'M7 4h10M7 20h10M8 4c0 5 8 6 8 16M16 4c0 5-8 6-8 16', 'Terminé': CERCLE + 'M8.500 12.200l2.500 2.500 4.500-5', 'Plus tard': CERCLE + 'M12 8v4.500l3 2', 'En pause': CERCLE + 'M10 9.500v5M14 9.500v5' };
// L'état d'une ligne : son nom, et son dessin.
const ETATS = { question: ['Te demande', 'M5 5.500h14v10.500h-7.500L8 19.500V16H5zM10.400 9.200a1.700 1.700 0 1 1 2.400 1.500c-.5.250-.8.550-.8 1.050M12 13.800v.1'], panne: ['En panne', 'M12 4.500L20.500 19h-17zM12 10v4M12 16.500v.1'], cours: ['En cours', 'M9 6.500v11l8.500-5.500z'], attente: ['En attente', 'M7 4h10M7 20h10M8 4c0 5 8 6 8 16M16 4c0 5-8 6-8 16'], fini: ['Terminé', 'M6 12.500l4 4 8-9'], tard: ['Plus tard', 'M12 7v5.500l3.500 2' + CERCLE], pause: ['En pause', 'M9 7v10M15 7v10'] };
const etatLigne = x => / panne$/.test(x.k) ? 'panne' : x.gestes.some(([g]) => g === 'annuler') ? 'tard' : x.mode === 'appel' ? 'question' : /attente/.test(x.k) ? 'attente' : /fini|fait/.test(x.k) ? 'fini' : x.mode === 'ouverts' ? 'cours' : 'pause';
const ICONES_GESTES = { repondre: 'M5 5.500h14v10.500h-7.500L8 19.500V16H5z', tardVu: ETATS.tard[1], vu: ETATS.fini[1], retirer: 'M7 7l10 10M17 7L7 17', annuler: 'M9 5L5 9l4 4M5 9h9a5 5 0 0 1 0 10h-3' };
const boutonChercher = elt('button', 'x-seul', dessinIcone('M11 5a6 6 0 1 0 0 12a6 6 0 0 0 0-12zM15.500 15.500L20 20'), elt('span', '', 'Chercher dans les conversations'), elt('kbd', '', 'Ctrl + K')); boutonChercher.id = 'x-chercher';
boutonChercher.addEventListener('click', () => parId('ouvrir-recherche').click()); 
const titreVue = elt('p', 'x-seul'); titreVue.id = 'x-titre'; titreVue.hidden = true; parId('bilan').after(titreVue); parId('panneau').querySelector('header').append(boutonChercher); // la vue choisie prend la place du titre
parId('camera').append(navVues); parId('absence').before(grille); grille.append(parId('absence'), entetes, parId('listes'), videVue); parId('projets').append(detail);

// Les cellules d'une ligne. Toutes les lignes ont la même forme ; le reste est dans le détail, à droite.
const motIcone = (etat, classe) => { const i = elt('span', `${classe} e-${etat}`, dessinIcone(ETATS[etat][1])); i.title = ETATS[etat][0]; return i; };
function activite(x, etat) { // « En panne » et le rappel se lisent ici : la colonne du temps ne garde que le temps
  const texte = x.act || (x.k === 'fait' && lesTaches.find(q => q.id === x.id)?.texte) || '', act = elt('span', 'act', (etat === 'panne' || x.verification && etat === 'question') && elt('b', 'x-panne', x.quand.split(' · ')[0]), etat === 'tard' && elt('b', 'x-rappel', x.quand), elt('span', '', texte), elt('span', 'x-log')); act.title = texte; return act;
}
const depuis = (x, etat) => elt('span', 'quand', etat === 'tard' || /^(Claude|Codex|Antigravity)$/.test(x.quand) ? '' : x.quand.split(' · ').pop());
function cellules(x) {
  const etat = etatLigne(x), n = x.sous.length + x.reste, nom = elt('span', 'nom', x.neuf && elt('span', 'neuf', 'Nouveau'), x.neuf && ' ', x.nom); nom.title = x.nom;
  const longue = x.ctx?.niveau > 0 && elt('span', 'x-longue n' + x.ctx.niveau, 'Longue'); if (longue) longue.title = longueur(x.ctx, x.relais).textContent;
  return [motIcone(etat, 'x-icone'), elt('span', 'x-conv', nom, elt('span', 'x-info', elt('span', 'proj', x.projet), elt('span', '', nomIA(x.equipe)), n > 0 && elt('span', '', `${n} liée${n > 1 ? 's' : ''}`), longue)), activite(x, etat), elt('span', 'x-mesure'), depuis(x, etat)];
}
// Le détail de la conversation choisie. Ses boutons sont ceux de sa ligne : bureau.js les écoute pareil.
const hoteDe = li => SERIEUX && !detail.hidden && li.classList.contains('vise') && li.querySelector(':scope > .corps')?.dataset.id === detail.dataset.id ? detailCorps : li; // où vont ses images et sa fiche de fin
function detailler(listes) {
  const zone = parId('listes'), li = zone.querySelector('li.vise'), id = li?.querySelector(':scope > .corps').dataset.id, x = id && listes.flatMap(l => l[1]).find(x => x.id === id), actif = document.activeElement, foyer = detail.contains(actif) && { ...actif.dataset }, copie = s => li.querySelector(`:scope > ${s}`)?.cloneNode(true);
  detail.hidden = !x; document.body.classList.toggle('x-ouvert', !!x); if (!x) { detail.replaceChildren(); delete detail.dataset.id; return; }
  const haut = detail.dataset.id === id ? detailCorps.scrollTop : 0, etat = etatLigne(x), fermer = elt('button', 'rond', dessinIcone(ICONES_GESTES.retirer)); fermer.title = 'Fermer le détail (Échap)'; fermer.setAttribute('aria-label', 'Fermer le détail'); fermer.dataset.x = 'fermer';
  detail.dataset.id = id; detail.dataset.tache = li.classList.contains('tache') || ''; detail.style.setProperty('--projet', li.style.getPropertyValue('--projet'));
  const gestes = copie('.gestes:not(.relais, .quand-tard)') || elt('div', 'gestes'), ouvrir = copie('.ouvres > .ouvre'); if (!gestes.querySelector('[data-geste=repondre],[data-geste=suivre]')) { const b = elt('button', '', 'Suivi'), o = gestes.querySelector('[data-geste=ouvrir]'); b.type = 'button'; b.dataset.id = id; b.dataset.geste = 'suivre'; b.setAttribute('aria-label', `Suivi de ${x.nom}`); o ? o.after(b) : gestes.prepend(b); } if (ouvrir) { ouvrir.className = ''; gestes.append(ouvrir); } // « Suivi » est ici, pas sur la ligne
  const long = /^(relais|envoye|pret)$/.test(x.relais) ? elt('div', 'x-long n' + x.ctx?.niveau, relais(x)) : x.ctx?.niveau > 0 && elt('div', 'x-long n' + x.ctx.niveau, longueur(x.ctx, x.relais), elt('p', '', longueur(x.ctx).title));
  detailCorps.replaceChildren(...[activite({ ...x, quand: etat === 'panne' ? '' : x.quand }, etat === 'panne' ? '' : etat), elt('div', 'x-mesure'), x.av && etapes(x.av), long, copie('.sous')].filter(Boolean));
  detail.replaceChildren(elt('header', '', motIcone(etat, 'x-icone'), elt('p', 'x-etat e-' + etat, elt('span', '', etat === 'panne' || x.verification && etat === 'question' ? x.quand.split(' · ')[0] : ETATS[etat][0]), depuis(x, etat)), fermer), elt('h2', '', x.nom), elt('p', 'x-info', elt('span', 'proj', x.projet), elt('span', '', nomIA(x.equipe))), ...(gestes.children.length ? [gestes] : []), ...[copie('.quand-tard')].filter(Boolean), detailCorps);
  poserMedias(zone); poserBilans(zone); mesurer(derniers); detailCorps.scrollTop = haut;
  if (foyer) queueMicrotask(() => ((foyer.geste && detail.querySelector(`[data-geste="${foyer.geste}"]`)) || fermer).focus({ preventScroll: true })); // bureau.js rend d'abord le focus à la liste
}
// Dans les lignes, « Plus tard » et « Fait » sont des icônes, avec leur nom au survol.
function alleger() {
  for (const b of parId('listes').querySelectorAll('li:not(.note) > :is(.gestes:not(.relais, .quand-tard) button, .ouvres > .ouvre), li:not(.note) > .gestes:not(.relais, .quand-tard) > button')) {
    const t = b.textContent, d = ICONES_GESTES[t === 'Retirer' ? 'retirer' : b.dataset.geste]; b.title = t; if (!d || t === 'Voir sa demande') { if (b.dataset.geste === 'repondre') continue; if (!/^(arreter|suivre)$/.test(b.dataset.geste)) b.textContent = 'Ouvrir'; continue; } b.classList.add('x-geste'); b.setAttribute('aria-label', t); b.replaceChildren(dessinIcone(d));
  }
}
const fermerDetail = () => { const id = detail.dataset.id; choisir(choisi); parId('listes').querySelector(`.corps[data-id="${CSS.escape(id)}"]`)?.focus({ preventScroll: true }); }, fermerMenu = () => { tardVu = null; panneau(derniers, lesTaches); };
detail.addEventListener('click', e => { if (e.target.closest('[data-x=fermer]')) { e.stopPropagation(); fermerDetail(); } });
addEventListener('click', e => { if (SERIEUX && tardVu && !e.target.closest('.quand-tard, [data-geste=tardVu]')) fermerMenu(); });
addEventListener('keydown', e => { if (e.key !== 'Escape' || !SERIEUX || document.querySelector('dialog:modal') || ongletActif !== 'bureau') return; if (tardVu) fermerMenu(); else if (!detail.hidden) fermerDetail(); });
// Avancement, charge, logiciels et durée bougent sans cesse : on les écrit en place, sans redessiner la liste.
function mesurer(agents) {
  const ecrire = (z, cle, l) => { if (z && z.dataset.vu !== cle) { z.dataset.vu = cle; z.replaceChildren(...l()); } };
  for (const b of [...parId('listes').querySelectorAll('.corps'), ...(detail.hidden ? [] : [detail])]) {
    const a = agents.find(a => a.id === b.dataset.id), actif = a && a.etat !== 'pause', v = actif && a.avancement, c = actif && a.conso, charge = c ? [c.cpu && `CPU ${c.cpu} %`, c.gpu && `GPU ${c.gpu} %`].filter(Boolean).join(' · ') : '', log = actif ? (a.logiciels || []).map(l => l.nom + (l.quoi ? ` : ${l.quoi.toLowerCase()}` : '')).join(', ') : '';
    ecrire(b.querySelector('.x-mesure'), JSON.stringify([v, charge]), () => {
      const r = []; if (v) { const j = elt('i'); j.style.setProperty('--part', v.pct + '%'); if (v.total <= 12) j.style.setProperty('--n', v.total); const x = elt('span', 'x-avance', j, `${v.fait}/${v.total}`); x.title = [`${v.fait} étapes finies sur ${v.total}`, ...(v.etapes || []).map(e => `${{ fait: "✓", cours: "▸" }[e.etat] || "·"} ${e.titre}`)].join("\n"); r.push(x); }
      if (charge) { const x = elt('span', 'x-charge' + (c.premier ? ' premier' : ''), charge); x.title = c.quoi || ''; r.push(x); } return r;
    });
    ecrire(b.querySelector('.x-log'), log, () => [log]);
    if (actif && !b.closest('.tache') && !b.dataset.tache && a.depuis) { const t = passe(heure() - a.depuis), q = b.querySelector('.quand'); if (q.textContent !== t) q.textContent = t; }
  }
}
// Les vues : une par liste, avec son nombre. Celle qu'on choisit cache les autres.
function dessinerVues(listes = listesVues) {
  const neuves = listes !== listesVues; listesVues = listes; if (!SERIEUX) return; if (neuves) { detailler(listes); alleger(); }
  const nombres = new Map(listes.map(([t, l, , n = l.length]) => [t, n])); nombres.set('À lancer', travailVu.file.length);
  for (const s of parId('listes').querySelectorAll(':scope > section')) s.classList.toggle('x-cache', !!vueListe && (s.id === 'notes' ? 'À lancer' : s.dataset.liste) !== vueListe);
  entetes.hidden = /^À (lancer|traiter)$/.test(vueListe) || !listes.some(([t, l]) => t !== 'À traiter' && l.length); grille.classList.toggle('x-une', !!vueListe); titreVue.hidden = !vueListe; titreVue.replaceChildren(vueListe, elt('span', '', String(nombres.get(vueListe) || '')));
  videVue.hidden = vueListe ? nombres.get(vueListe) > 0 : [...nombres.values()].some(n => n);
  const cle = JSON.stringify([vueListe, [...nombres]]); if (cle === vuesDessinees) return; vuesDessinees = cle; const foyer = navVues.contains(document.activeElement) && document.activeElement.dataset.vue;
  navVues.replaceChildren(...['', ...VUES].map(t => { const b = elt('button', t === 'À traiter' && nombres.get(t) ? 'appel' : '', dessinIcone(ICONES_VUES[t]), elt('span', '', t || 'Tout'), t && elt('b', '', String(nombres.get(t) || ''))); b.dataset.vue = t; b.setAttribute('aria-pressed', t === vueListe); return b; }));
  if (foyer !== false) navVues.querySelector(`[data-vue="${foyer}"]`)?.focus();
}
function voirListe(t) { vueListe = t; choisi = null; if (t === 'Terminé') toutFini = true; panneau(derniers, lesTaches); dessinerVues(); parId('projets').scrollTop = 0; }
navVues.addEventListener('click', e => { const b = e.target.closest('button'); if (b) voirListe(b.dataset.vue); });
const devoiler = li => { if (SERIEUX && vueListe && li.closest('.x-cache')) { vueListe = ''; dessinerVues(); } }; // choisi depuis la recherche ou une notification, dans une liste cachée
