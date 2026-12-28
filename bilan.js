'use strict';
// La fiche de fin de tâche, sous une carte : tests, à relancer d'un clic, fichiers changés, à ouvrir (changements.js), et ce qu'il te reste à essayer.
// Chargé avant bureau.js, qui appelle poserBilans à chaque dessin de la liste.
const fiches = new Map(); // id -> { t, vu, bilan, ouverte, sortie : l'essai dont on lit la sortie, zone }
const NOM_ESSAI = { tests: ['Tests réussis', 'Tests échoués', 'Tests lancés, résultat inconnu'], build: ['Compilation réussie', 'Compilation échouée', 'Compilation lancée, résultat inconnu'], controle: ['Contrôle réussi', 'Contrôle échoué', 'Contrôle lancé, résultat inconnu'] };
const pluriel = (n, mot) => `${n} ${mot}${n > 1 ? 's' : ''}`;
function ligneEssai(e, d) {
  const court = d.bilan.relance === e.cle && !!e.cle;
  const k = ['reussi', 'echoue', 'inconnu'].indexOf(e.etat), x = elt('p', e.etat === 'reussi' && e.avant ? 'inconnu' : e.etat, elt('i', '', ['✓', '✕', '?'][e.avant && k === 0 ? 2 : k]), elt('span', '', (e.avant && k === 0 ? { tests: 'Tests à relancer', controle: 'Contrôle à relancer', build: 'Compilation à relancer' }[e.genre] : NOM_ESSAI[e.genre][k]) + (e.avant ? ' · avant les derniers changements' : e.apres ? ' · après les derniers changements' : ''), elt('small', '', ` ${e.nom}${e.ou ? `, ${e.ou}` : ''}${e.relance ? `, relancé ${heureEssai(e.relance)}` : ''}`)));
  const actions = [court ? elt('small', '', 'Relance en cours…') : e.relancable && bouton('relancer', e.cle, 'Relancer', d.bilan.relance ? 'Un autre essai tourne déjà' : "Relance la commande de l'agent, sur ce PC", !!d.bilan.relance), e.sortie && !court && bouton('sortie', e.cle, d.sortie === e.cle ? 'Cacher la sortie' : 'Voir la sortie')].filter(Boolean); if (actions.length) x.lastChild.append(elt('span', 'f-actions', ...actions)); if (e.sortie && d.sortie === e.cle && !court) x.append(elt('pre', '', e.sortie));
  x.title = e.etat === 'inconnu' && !e.relance ? "Le journal ne montre ni le bilan de l'outil, ni un code de sortie sûr." : e.n > 1 ? `Lancé ${e.n} fois. Seul le dernier résultat compte.` : ''; return x;
}
const bouton = (g, cle, t, titre = '', eteint = false) => { const b = elt('button', '', t); b.dataset.fiche = g; b.dataset.cle = cle; b.title = titre; b.disabled = eteint; return b; }, heureEssai = t => 'à ' + new Date(t).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
// Une mission par conversation. La validation porte sur une fin précise.
const motifsReprise = { sans: 'Sans précision', test: 'Test oublié', objectif: 'Objectif mal compris', regression: 'Régression', autre: 'Autre' };
const missionsDemo = new Map(), reprisesDemo = new Map();
function lundiDe(t) {
  const d = new Date(t); d.setDate(d.getDate() - (d.getDay() + 6) % 7); d.setHours(0, 0, 0, 0); return +d;
}
async function noterMission(g, id, valeur) {
  if (DEMO) {
    const m = missionsDemo.get(id) || {};
    if (g === 'critere') m.critere = valeur;
    if (g === 'validerResultat') m.valide = valeur.oui;
    if (g === 'motifReprise') reprisesDemo.set(lundiDe(valeur.t) + '|' + id, valeur.motif);
    missionsDemo.set(id, m);
  }
  const ok = await envoyer(g, id, valeur);
  if (!ok) signaler("Impossible d’enregistrer ce choix. Vérifie que le rendu est toujours le même.");
  return ok;
}
function choixReprise(q, apres) {
  const choix = elt('select', 'motif-reprise');
  choix.setAttribute('aria-label', 'Reprise de ' + q.nom);
  for (const [k, texte] of Object.entries({ '': q.motif ? 'Retirer la reprise' : 'Marquer une reprise…', ...motifsReprise })) {
    const o = elt('option', '', k === 'sans' ? 'Reprise sans motif' : texte); o.value = k; choix.append(o);
  }
  choix.value = q.motif || '';
  choix.addEventListener('change', async () => {
    const motif = choix.value; choix.disabled = true;
    if (await noterMission('motifReprise', q.id, { t: q.t, motif })) apres(motif);
    else choix.value = q.motif || '';
    choix.disabled = false;
  });
  return choix;
}
function quetePrincipale(q) {
  return !q.essai && !q.chef && !q.parent && q.origine!=='Sous-agent';
}
function rendu(q) {
  return q?.type === 'fini' && !q.enCours && !q.poste && !q.accord && !q.verification && !q.panne && !q.geste;
}
function actionsBilan(d, q, valide) {
  const l = [], peutCorriger = q.repondre || q.lien;
  if (!peutCorriger && !q.motif) l.push(choixReprise(q, () => rafraichirBilans(q.id)));
  if (peutCorriger) l.push(bouton('corriger', '', 'Demander une correction', q.repondre ? 'Préparer une réponse' : 'Ouvrir dans ' + nomIA(q.equipe)));
  if (valide) l.push(bouton('valider', '', q.valide ? 'Annuler ma validation' : 'Valider après essai'));
  const actions = [elt('div', 'f-actions', ...l)];
  if (d.correction || q.motif) {
    actions.push(elt('div', 'f-actions', choixReprise(q, () => rafraichirBilans(q.id)),
      d.correction && bouton('continuer', '', q.repondre ? 'Préparer ma réponse' : 'Ouvrir dans ' + nomIA(q.equipe)),
      d.correction && bouton('annuler', '', 'Annuler')));
    if (d.correction) actions.push(elt('small', '', 'Motif facultatif, gardé ici. Aucun message envoyé.'));
  }
  return actions;
}
function dessinerFiche(d) {
  const q = d.q, b = d.bilan, l = [], simple = s => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim(), dit = simple(d.zone.parentNode?.querySelector('.act')?.textContent || ''); const fin = rendu(q) && !b?.bloque?.length, corrigeable = fin || q?.verification || (rendu(q) && b?.bloque?.length);
  if (fin) l.push(elt('b', '', 'Travail rendu' + (q.attente ? ' · À relire' : '')));
  if (!d.fil && q?.critere && corrigeable) l.push(elt('span', 'f-critere', 'Critère de réussite · ' + q.critere));
  if (b) {
  if (b.ancien) l.push(elt('small', '', 'Changements antérieurs à ta dernière demande'));
  if (b.partiel) l.push(elt('small', '', 'Journal incomplet'));
  if (b.bloque?.length) l.push(elt('p', 'blocage', elt('i', '', '!'), elt('span', '', 'Vérification bloquée', ...b.bloque.map(s => elt('small', '', ' · ' + s)))));
  for (const r of b.refus || []) l.push(elt('p', 'inconnu', elt('i', '', '×'), elt('span', '', r.outil + ' · ' + r.n + ' refus', elt('small', '', ' · ' + r.motif))));
  if (b.nonLance) l.push(elt('p', 'inconnu', elt('i', '', '!'), elt('span', '', 'Code changé · aucun test repéré')));
  const ordre = e => e.etat === 'echoue' ? 0 : e.etat === 'inconnu' ? 1 : e.avant ? 2 : 3;
  const essais = [...b.essais].sort((a, b) => ordre(a) - ordre(b));
  const n = Math.max(3, essais.filter(e => ordre(e) < 3).length);
  l.push(...essais.slice(0, d.tous ? undefined : n).map(e => ligneEssai(e, d)));
  if (essais.length > n) l.push(elt('div', 'f-actions', bouton('tous', '', d.tous ? 'Réduire' : 'Voir les ' + essais.length + ' contrôles')));
  if (b.total) {
    const f = elt('button', '', elt('i', '', '±'), elt('span', '', pluriel(b.total, 'fichier') + (b.total > 1 ? ' changés' : ' changé'))); f.setAttribute('aria-expanded', d.ouverte); f.title = b.ancien ? "Avant ton dernier message, qui n'a rien changé" : ''; l.push(f);
    if (d.ouverte) l.push(elt('ul', '', ...b.fichiers.map(x => { return elt('li', x.sorte, bouton('voir', x.cle, x.nom, 'Voir ce qui a changé')); }), b.total > b.fichiers.length && elt('li', 'reste', `et ${b.total - b.fichiers.length} de plus`), b.flou && elt('li', 'reste', "Des commandes ont pu en changer d'autres.")));
  }
  for (const s of b.reste) if (!dit.includes(simple(s).slice(0, 60))) l.push(elt('p', 'essayer', elt('i', '', '→'), elt('span', '', elt('b', '', 'À essayer · '), s))); // déjà dit par la carte : on ne répète pas
  } else if (corrigeable) l.push(elt('small', '', 'Bilan indisponible'));
  if (fin) {
    const quete=document.documentElement.classList.contains('en-village') && quetePrincipale(q);
    let texte=q.valide?'Validé par toi après essai':'Ton essai reste à valider';
    if (quete) {
      const n=q.prime || 1, xp=n*100+' XP';
      if (q.valide) texte='Quête validée · '+xp;
      else if (q.primeFixee) texte='Rétablir '+xp+' · '+(n>1?'coffres déjà reçus':'coffre déjà reçu');
      else if (q.estimationEnCours) texte='Estimation en cours…';
      else {
        const indices=[];
        if (q.etapesFaites) indices.push(pluriel(q.etapesFaites,'étape'));
        if (q.fichiersQuete) indices.push(pluriel(q.fichiersQuete,'fichier'));
        if (q.controlesQuete) indices.push('contrôles réussis');
        l.push(elt('small','',indices.length?'Estimation · '+indices.join(' · '):'Peu d’indices · récompense de base'));
        texte=xp+' · '+pluriel(n,'coffre')+' · '+pluriel(n,'chantier');
      }
    }
    l.push(elt('span',quete?(q.valide?'v-prime':'v-prime offre'):'',texte));
  }
  if (corrigeable) l.push(...actionsBilan(d, q, fin));
  if (!d.fil && (corrigeable || q?.type === 'fini')) l.push(elt('div', 'f-actions', bouton('mission', '', 'Voir la mission')));
  const foyer = d.zone.contains(document.activeElement) && document.activeElement.dataset; d.zone.replaceChildren(...l); d.zone.hidden = !l.length; if (foyer) (foyer.fiche && d.zone.querySelector(`[data-fiche="${foyer.fiche}"][data-cle="${foyer.cle}"]`) || d.zone.querySelector('button'))?.focus({ preventScroll: true });
}
async function chargerFiche(id, d) {
  if (Date.now() - d.t < (d.bilan?.relance ? 1500 : 15000)) return; d.t = Date.now(); let r;
  const tour = d.tour;
  try { r = DEMO ? bilanDemo(id) : await (await fetch('/api/bilan?id=' + encodeURIComponent(id), { signal: AbortSignal.timeout(15000) })).json(); } catch { r = null; }
  if (tour !== d.tour) return;
  const vu = JSON.stringify(r); if (vu !== d.vu) { d.vu = vu; d.bilan = r; dessinerFiche(d); }
  if (r?.relance && !DEMO) setTimeout(() => { if (d.zone.isConnected && tour === d.tour) chargerFiche(id, d); }, 2000); // un essai relancé tourne : on suit de près
}
async function relancerFiche(id, d, cle) {
  d.sortie = ''; if (DEMO) { d.bilan = { ...d.bilan, relance: cle }; dessinerFiche(d); setTimeout(() => { d.bilan = { ...d.bilan, relance: null, essais: d.bilan.essais.map(e => e.cle === cle ? { ...e, etat: 'reussi', avant: undefined, relancable: undefined, relance: Date.now(), sortie: 'ℹ pass 12\nℹ fail 0' } : e) }; dessinerFiche(d); }, 1500); return; }
  if (!await envoyer('relancerEssai', id, cle)) { signaler("L'essai n'a pas pu être relancé. Un autre tourne peut-être déjà."); } d.t = 0; chargerFiche(id, d);
}
let ficheFil = null;
function rafraichirBilans(id) {
  const q = lesTaches.find(x => x.id === id);
  for (const d of [fiches.get(id), ficheFil]) if (q && d?.id === id) actualiserFiche(d, q);
}
function nouvelleFiche(id, fil = false) {
  const d = { id, fil, zone: elt('div', 'fiche') }; d.zone.hidden = true;
  d.zone.addEventListener('click', async e => {
    e.stopPropagation();
    const b = e.target.closest('button'), g = b?.dataset.fiche, q = d.q;
    if (!b || !q) return;
    if (g === 'voir') return voirChangements(id, b.dataset.cle);
    if (g === 'relancer') return relancerFiche(id, d, b.dataset.cle);
    if (g === 'mission') return suivreAgent(id);
    if (g === 'valider') {
      b.disabled = true;
      await noterMission('validerResultat', id, { t: q.t, oui: !q.valide });
      b.disabled = false; rafraichirBilans(id); return;
    }
    if (g === 'continuer') {
      d.correction = false; dessinerFiche(d);
      if (q.repondre) return suivreAgent(id, null, true);
      if (!await envoyer('corriger', id, { t: q.t })) signaler("La conversation n’a pas pu être ouverte.");
      return;
    }
    if (g === 'corriger' || g === 'annuler') d.correction = g === 'corriger';
    else if (g === 'tous') d.tous = !d.tous;
    else if (g === 'sortie') d.sortie = d.sortie === b.dataset.cle ? '' : b.dataset.cle;
    else d.ouverte = !d.ouverte;
    dessinerFiche(d);
    if (d.correction) d.zone.querySelector('select')?.focus();
  });
  return d;
}
function actualiserFiche(d, q) {
  const tour = DEMO ? q.id : q.t, vue = JSON.stringify([document.documentElement.classList.contains('en-village'), tour, q.type, q.verification, q.attente, q.poste, q.geste, q.enCours, q.valide, q.prime, q.primeFixee, q.estimationEnCours, q.etapesFaites, q.fichiersQuete, q.controlesQuete, q.critere, q.motif, q.repondre, q.accord, q.panne, q.lien]);
  if (d.tour !== tour) {
    d.zone.hidden = true; d.zone.replaceChildren();
    Object.assign(d, { tour, t: 0, vu: '', bilan: null, ouverte: false, sortie: '', correction: false, tous: false });
  }
  d.q = q;
  if (vue !== d.vue && d.vu) dessinerFiche(d);
  d.vue = vue; chargerFiche(q.id, d);
}
function poserBilans(zone) {
  for (const li of zone.querySelectorAll('li.tache')) {
    const id = li.querySelector(':scope > .corps')?.dataset.id, q = lesTaches.find(x => x.id === id);
    if (!q) continue;
    let d = fiches.get(id);
    if (!d) {
      if (fiches.size > 60) for (const [cle, f] of fiches) if (!f.zone.isConnected) fiches.delete(cle);
      d = nouvelleFiche(id); fiches.set(id, d);
    }
    const hote = hoteDe(li);
    if (d.zone.parentNode !== hote) hote.insertBefore(d.zone, hote.querySelector(':scope > :is(.medias, .relais, .gestes, .sous)'));
    actualiserFiche(d, q);
  }
}
setInterval(() => { if (!document.hidden) poserBilans(parId('listes')); }, 15000); // un essai lancé en fond peut finir après l'agent

// ---------- Démo ----------
function bilanDemo(id) {
  const n = +id.replace(/\D/g, '') % 4, f = (nom, sorte = 'modifie') => ({ cle: nom, nom, sorte }), vide = { fichiers: [], total: 0, essais: [], reste: [], nonLance: false, flou: false, ancien: false };
  const essai = essaiDeQuete(id);
  if (essai) return vide;
  return [{ ...vide, fichiers: [f('src/menu.js'), f('src/pause.js', 'cree'), f('vieux.js', 'supprime')], total: 3, essais: [{ genre: 'tests', nom: 'vitest', etat: 'reussi', n: 2 }, { genre: 'build', nom: 'npm run build', etat: 'reussi', n: 1 }], reste: ['Il reste à essayer la manette dans le menu.'] },
    { ...vide, fichiers: [f('Combat.cpp'), f('Combat.h')], total: 2, nonLance: true, flou: true }, { ...vide, fichiers: [f('app/page.tsx')], total: 1, essais: [{ genre: 'tests', nom: 'npm run test', etat: 'echoue', n: 3, cle: 'a', relancable: true }, { genre: 'controle', nom: 'tsc', etat: 'reussi', n: 1, avant: true, cle: 'b', relancable: true }] }, vide][n];
}
