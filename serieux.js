// Mode « Sérieux » : ni pièce ni personnages. Un poste de contrôle : les vues à gauche, ce qui t'attend en cartes, le reste dans un tableau.
// Chargé avant bureau.js, qui garde la main : mêmes listes, mêmes gestes. Ici, seulement la forme des lignes, les vues et les mesures. Les couleurs et la mise en page sont dans serieux.css.
let SERIEUX = false, veilleVue = [], vueListe = '', listesVues = [], vuesDessinees = '';
const COLONNES = ['', 'Conversation', 'Projet', 'Activité', 'Avancement', 'Charge', 'Depuis'], VUES = ['À traiter', 'En cours', 'À lancer', 'En attente', 'Terminé', 'Plus tard', 'En pause'];
const navVues = elt('nav', 'x-seul'), entetes = elt('div', 'x-seul', ...COLONNES.map(t => elt('span', '', t))), videVue = elt('p', 'x-seul', 'Rien dans cette liste.'), grille = elt('div', '');
navVues.id = 'x-vues'; navVues.setAttribute('aria-label', 'Listes'); entetes.id = 'x-entetes'; entetes.setAttribute('aria-hidden', 'true'); videVue.id = 'x-vide'; videVue.hidden = true; grille.id = 'x-table';
const dessinIcone = d => { const m = document.createElement('template'); m.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`; return m.content.firstChild; }, CERCLE = 'M12 4a8 8 0 1 0 0 16a8 8 0 0 0 0-16z';
const ICONES_VUES = { '': 'M4 7h16M4 12h16M4 17h10', 'À traiter': 'M4 13.500L6.500 5.500h11L20 13.500v5H4zM4 13.500h5a3 3 0 0 0 6 0h5', 'En cours': CERCLE + 'M10.500 9v6l4.500-3z', 'À lancer': 'M5 5l15 7-15 7 2-7zM7 12h6', 'En attente': 'M7 4h10M7 20h10M8 4c0 5 8 6 8 16M16 4c0 5-8 6-8 16', 'Terminé': CERCLE + 'M8.500 12.200l2.500 2.500 4.500-5', 'Plus tard': CERCLE + 'M12 8v4.500l3 2', 'En pause': CERCLE + 'M10 9.500v5M14 9.500v5' };
// L'état d'une ligne : son nom, et son dessin.
const ETATS = { question: ['Te demande', 'M5 5.500h14v10.500h-7.500L8 19.500V16H5zM10.400 9.200a1.700 1.700 0 1 1 2.400 1.500c-.5.250-.8.550-.8 1.050M12 13.800v.1'], panne: ['En panne', 'M12 4.500L20.500 19h-17zM12 10v4M12 16.500v.1'], cours: ['En cours', 'M9 6.500v11l8.500-5.500z'], attente: ['En attente', 'M7 4h10M7 20h10M8 4c0 5 8 6 8 16M16 4c0 5-8 6-8 16'], fini: ['Terminé', 'M6 12.500l4 4 8-9'], tard: ['Plus tard', 'M12 7v5.500l3.500 2' + CERCLE], pause: ['En pause', 'M9 7v10M15 7v10'] };
const etatLigne = x => / panne$/.test(x.k) ? 'panne' : x.gestes.some(([g]) => g === 'annuler') ? 'tard' : x.mode === 'appel' ? 'question' : /attente/.test(x.k) ? 'attente' : /fini|fait| or/.test(x.k) ? 'fini' : x.mode === 'ouverts' ? 'cours' : 'pause';
const ICONES_GESTES = { repondre: 'M5 5.500h14v10.500h-7.500L8 19.500V16H5z', tardVu: ETATS.tard[1], vu: ETATS.fini[1], retirer: 'M7 7l10 10M17 7L7 17', annuler: 'M9 5L5 9l4 4M5 9h9a5 5 0 0 1 0 10h-3' };
const boutonChercher = elt('button', 'x-seul', dessinIcone('M11 5a6 6 0 1 0 0 12a6 6 0 0 0 0-12zM15.500 15.500L20 20'), elt('span', '', 'Chercher dans les conversations'), elt('kbd', '', 'Ctrl + K')); boutonChercher.id = 'x-chercher';
boutonChercher.addEventListener('click', () => parId('ouvrir-recherche').click()); 
const titreVue = elt('p', 'x-seul'); titreVue.id = 'x-titre'; titreVue.hidden = true; parId('bilan').after(titreVue); parId('panneau').querySelector('header').append(boutonChercher); // la vue choisie prend la place du titre
parId('camera').append(navVues); parId('absence').before(grille); grille.append(parId('absence'), entetes, parId('listes'), videVue);

// Les cellules d'une ligne. Toutes les lignes ont la même forme ; le reste est dans le détail, à droite.
const motIcone = (etat, classe) => { const i = elt('span', `${classe} e-${etat}`, dessinIcone(ETATS[etat][1])); i.title = ETATS[etat][0]; return i; };
function activite(x, etat) { // « En panne » et le rappel se lisent ici : la colonne du temps ne garde que le temps
  const texte = x.act || (x.k === 'fait' && lesTaches.find(q => q.id === x.id)?.texte) || '', act = elt('span', 'act', (etat === 'panne' || x.verification && etat === 'question') && elt('b', 'x-panne', x.quand.split(' · ')[0]), etat === 'tard' && elt('b', 'x-rappel', x.quand), elt('span', '', texte), elt('span', 'x-log')); act.title = texte; return act;
}
const depuis = (x, etat) => elt('span', 'quand', etat === 'tard' || /^(Claude|Codex|Antigravity)$/.test(x.quand) ? '' : x.quand.split(' · ').pop());
function cellules(x) {
  const etat = etatLigne(x), n = x.sous.length + x.reste, nom = elt('span', 'nom', x.neuf && elt('span', 'neuf', 'Nouveau'), x.neuf && ' ', x.nom); nom.title = x.nom;
  const longue = x.ctx?.niveau > 0 && elt('span', 'x-longue n' + x.ctx.niveau, 'Longue'); if (longue) longue.title = longueur(x.ctx, x.relais).textContent;
  return [motIcone(etat, 'x-icone'), elt('span', 'x-conv', nom, elt('span', 'x-info', elt('span', 'proj', x.projet), elt('span', '', nomIA(x.equipe)), n > 0 && elt('span', 'v-texte-lie', `${n} liée${n > 1 ? 's' : ''}`), longue)), activite(x, etat), elt('span', 'x-mesure'), depuis(x, etat)];
}
// La fiche d'un agent, à droite dans les deux modes (lire.js, fil.js). Elle s'ouvre avec la ligne choisie et se ferme avec elle.
// S'y ajoutent ici : son état en tête, ce qu'il fait ou ce qu'il a rendu, sa charge, son relais, et ses conversations liées.
let ligneVue = ''; // l'agent du panneau dont on a déjà vu la ligne : si elle disparaît, le panneau se ferme. Un agent qui vient de partir n'en a pas encore
const detailTete = elt('div'), detailInfo = elt('p', 'x-info'), detailVif = elt('div'), detailLong = elt('div'), detailSuite = elt('div');
detailTete.id = 'x-tete'; detailInfo.id = 'x-projet'; detailVif.id = 'x-vif'; detailSuite.id = 'x-suite';
parId('i-titre').before(detailTete); parId('i-info').after(detailInfo);
function detailler(listes) {
  if (filConnu?.branche && lecture.open && choisi === filDe) return; // La fiche du sous-agent ne dépend pas d’une carte.
  const zone = parId('listes'), li = zone.querySelector('li.vise'), id = li?.querySelector(':scope > .corps').dataset.id, x = id && listes.flatMap(l => l[1]).find(x => x.id === id);
  if (!x && lecture.open && choisi && choisi !== vigile?.id && filDe === garde) return; // ouvert d'un double-clic, puis rangé : sa fiche reste telle quelle
  const etat = x && etatLigne(x); for (const e in ETATS) lecture.classList.toggle('e-' + e, e === etat); situerFil(listes, id);
  if (!x) {
    lecture.classList.remove('x-ligne'); delete lecture.dataset.agent; for (const z of [detailTete, detailInfo, detailVif, detailLong, detailSuite]) z.replaceChildren();
    const ecrit = !filRelais && !zoneReponse.hidden && champReponse.value.trim(); // une réponse commencée retient la fiche d'un agent qui part
    if (lecture.open && !filRetenu() && (!choisi || ligneVue === filDe && !ecrit)) { if (choisi === ligneVue) choisi = null; lecture.close(); } return;
  }
  ligneVue = id; if (!lecture.open || filDe !== id) suivreAgent(id, null, false, true);
  const actif = document.activeElement, foyer = detailLong.contains(actif) && actif.dataset.geste, liees = li.querySelector(':scope > .sous')?.cloneNode(true);
  lecture.classList.add('x-ligne'); lecture.dataset.agent = id; lecture.dataset.tache = li.classList.contains('tache') || '';
  const long = /^(relais|envoye|pret)$/.test(x.relais) ? elt('div', 'x-long n' + x.ctx?.niveau, relais(x)) : x.ctx?.niveau > 0 && elt('div', 'x-long n' + x.ctx.niveau, longueur(x.ctx, x.relais), elt('p', '', longueur(x.ctx).title));
  const mot = elt('p', 'x-etat e-' + etat, elt('span', '', etat === 'panne' || x.verification && etat === 'question' ? x.quand.split(' · ')[0] : ETATS[etat][0]), depuis(x, etat));
  if (SERIEUX) { detailTete.replaceChildren(motIcone(etat, 'x-icone'), mot); detailInfo.replaceChildren(elt('span', 'proj', x.projet), elt('span', '', nomIA(x.equipe))); }
  else { const im = elt('img', 'tete'); im.src = portrait(x); im.alt = ''; detailTete.replaceChildren(im, elt('p', 'i-qui', elt('span', 'proj', `${x.projet} · ${nomIA(x.equipe)}`), x.neuf && elt('span', 'neuf', 'Nouveau')), mot); detailInfo.replaceChildren(); }
  presenterAgentIris(id, etat);
  detailVif.classList.toggle('repond', /^(question|panne)$/.test(etat)); // son message est alors plus bas, mis en forme, avec de quoi répondre
  detailVif.replaceChildren(...[activite({ ...x, quand: etat === 'panne' ? '' : x.quand }, etat === 'panne' ? '' : etat), elt('div', 'x-mesure')]); detailLong.replaceChildren(...(long ? [long] : []));
  detailSuite.replaceChildren(...(liees ? [elt('h4', '', 'Conversations liées'), liees] : []));
  if (filVu) dessinerFil();
  else {
    dessinerGestes();
    // Les étapes arrivent avec la liste, même pendant la première lecture du journal.
    const q = lesTaches.find(q => q.id === id);
    poserEtapesFil(derniers.find(a => a.id === id)?.avancement || q?.avancement);
    if (q && !filRelais && lecture.dataset.tache) {
      poserBilanFil(q);
      chargerMedias(id, bandeFil);
    }
  }
  mesurer(derniers);
  if (foyer) queueMicrotask(() => (detailLong.querySelector(`[data-geste="${foyer}"]`) || lectureCorps).focus({ preventScroll: true })); // bureau.js rend d'abord le focus à la liste
}
for (const z of [detailLong, detailSuite]) z.addEventListener('click', e => { const b = e.target.closest('button'); if (b) b.dataset.geste ? geste(b.dataset.id, b.dataset.geste) : choisir(b.dataset.id); });
// Le mode change : la fiche reste sur le même agent. Ses boutons sont en haut en Sérieux, en bas ailleurs.
function ancrerLecture() {
  rangerFil(); lecture.insertBefore(lectureGestes, SERIEUX ? lectureCorps : null); dessinerNotes(); if (lecture.open) choisi = filDe;
}
// Un texte commencé dans le panneau le garde sur son agent, et la ligne choisie aussi : les deux montrent toujours le même.
function retenirLecture() {
  if (!lecture.open || !filRetenu()) return false;
  signaler("Tu as un texte en cours dans le panneau. Envoie-le ou ferme le panneau."); (zoneReponse.hidden ? lectureCorps : champReponse).focus({ preventScroll: true }); return true;
}
function fermerLecture() {
  choisi = null; lecture.close(); panneau(derniers, lesTaches);
}
// Le fond du tableau et les espaces entre les cartes ferment la fiche, jamais le contenu d’une carte.
parId('projets').addEventListener('click', e => {
  if (!SERIEUX || !lecture.open || e.target.closest('li')) return;
  const fond = e.target.matches('#projets, #x-table, #ir-entete, #x-vide, #listes, #listes :is(.ir-haut, .ir-suite, section, ul, h2)');
  if (fond && !retenirLecture()) fermerLecture();
});
// Dans les lignes, « Plus tard » et « Fait » sont des icônes, avec leur nom au survol.
function alleger() {
  for (const b of parId('listes').querySelectorAll('li:not(.note) > :is(.gestes:not(.relais, .quand-tard) button, .ouvres > .ouvre), li:not(.note) > .gestes:not(.relais, .quand-tard) > button')) {
    const t = b.textContent, d = ICONES_GESTES[t === 'Retirer' ? 'retirer' : b.dataset.geste]; b.title = t; if (!d || /^(Voir|Voir sa demande|Choisir)$/.test(t)) { if (b.dataset.geste === 'repondre') continue; if (!/^(arreter|accepter|refuser)$/.test(b.dataset.geste)) b.textContent = 'Ouvrir'; continue; } b.classList.add('x-geste'); b.setAttribute('aria-label', t); b.replaceChildren(dessinIcone(d));
  }
}
const fermerMenu = () => { tardVu = null; panneau(derniers, lesTaches); };
addEventListener('click', e => { if (SERIEUX && tardVu && !e.target.closest('.quand-tard, [data-geste=tardVu]')) fermerMenu(); });
addEventListener('keydown', e => { if (e.key !== 'Escape' || document.querySelector('dialog:modal') || ongletActif !== 'bureau') return; if (tardVu) fermerMenu(); else if (lecture.open) fermerLecture(); });
// Avancement, charge, logiciels et durée bougent sans cesse : on les écrit en place, sans redessiner la liste.
function mesurer(agents) {
  const ecrire = (z, cle, l) => { if (z && z.dataset.vu !== cle) { z.dataset.vu = cle; z.replaceChildren(...l()); } };
  for (const b of [...parId('listes').querySelectorAll('.corps'), ...(lecture.open && lecture.dataset.agent ? [lecture] : [])]) {
    const a = agents.find(a => a.id === (b.dataset.id || b.dataset.agent)), actif = a && a.etat !== 'pause', v = actif && a.avancement, c = actif && a.conso, charge = c ? [c.cpu && `CPU ${c.cpu} %`, c.gpu && `GPU ${c.gpu} %`].filter(Boolean).join(' · ') : '', log = actif ? (a.logiciels || []).map(l => l.nom + (l.quoi ? ` : ${l.quoi.toLowerCase()}` : '')).join(', ') : '';
    ecrire(b.querySelector('.x-mesure'), JSON.stringify([v, charge]), () => {
      const r = [];
      if (v) {
        const j = elt('i'); j.style.setProperty('--part', v.pct + '%'); if (v.total <= 12) j.style.setProperty('--n', v.total);
        const n = etapeEnCours(v), compte = `${v.fait}/${v.total}`;
        const numero = n ? `Étape ${n}/${v.total}` : `${compte} finie${v.fait > 1 ? 's' : ''}`;
        const x = elt('span', 'x-avance', j, a.equipe === 'codex' ? numero : compte);
        const bilan = `${v.fait} étape${v.fait > 1 ? 's terminées' : ' terminée'} sur ${v.total}`;
        x.title = [n ? `${bilan} · Étape ${n} en cours` : bilan, ...(v.etapes || []).map(e => `${{ fait: "✓", cours: "▸" }[e.etat] || "·"} ${e.titre}`)].join("\n");
        r.push(x);
      }
      if (charge) { const x = elt('span', 'x-charge' + (c.premier ? ' premier' : ''), charge); x.title = c.quoi || ''; r.push(x); } return r;
    });
    ecrire(b.querySelector('.x-log'), log, () => [log]);
    if (actif && !b.closest('.tache') && !b.dataset.tache && a.depuis) { const t = passe(heure() - a.depuis), q = b.querySelector('.quand'); const dit = SERIEUX || b === lecture ? t : `${nomIA(a.equipe)} · ${t}`; if (q && q.textContent !== dit) q.textContent = dit; }
  }
}
// Les vues : une par liste, avec son nombre. Celle qu'on choisit cache les autres.
function dessinerVues(listes = listesVues) {
  const neuves = listes !== listesVues; listesVues = listes; if (neuves) detailler(listes); if (!SERIEUX) return; if (neuves) alleger();
  const nombres = new Map(listes.map(l => [l[0], nombreDe(l)])); nombres.set('À lancer', travailVu.file.length);
  for (const s of parId('listes').querySelectorAll('section')) s.classList.toggle('x-cache', !!vueListe && (s.id === 'notes' ? 'À lancer' : s.dataset.liste) !== vueListe);
  entetes.hidden = /^À (lancer|traiter)$/.test(vueListe) || !listes.some(([t, l]) => t !== 'À traiter' && l.length); grille.classList.toggle('x-une', !!vueListe); titreVue.hidden = !vueListe; titreVue.replaceChildren(vueListe, elt('span', '', String(nombres.get(vueListe) || '')));
  videVue.hidden = vueListe ? nombres.get(vueListe) > 0 : [...nombres.values()].some(n => n);
  rangerIris(nombres);
  const cle = JSON.stringify([vueListe, [...nombres]]); if (cle === vuesDessinees) return; vuesDessinees = cle; const foyer = navVues.contains(document.activeElement) && document.activeElement.dataset.vue;
  navVues.replaceChildren(...['', ...VUES].map(t => { const b = elt('button', t === 'À traiter' && nombres.get(t) ? 'appel' : '', dessinIcone(ICONES_VUES[t]), elt('span', '', t || 'Vue d’ensemble'), t && elt('b', '', String(nombres.get(t) || ''))); b.dataset.vue = t; b.setAttribute('aria-pressed', t === vueListe); return b; }));
  if (foyer !== false) navVues.querySelector(`[data-vue="${foyer}"]`)?.focus();
}
function voirListe(t) { if (retenirLecture()) return; vueListe = t; choisi = null; if (t === 'Terminé') toutFini = true; dessinerNotes(); panneau(derniers, lesTaches); dessinerVues(); parId('projets').scrollTop = 0; }
navVues.addEventListener('click', e => { const b = e.target.closest('button'); if (b) voirListe(b.dataset.vue); });
const devoiler = li => { if (SERIEUX && vueListe && li.closest('.x-cache')) { vueListe = ''; dessinerNotes(); dessinerVues(); } }; // choisi depuis la recherche ou une notification, dans une liste cachée
