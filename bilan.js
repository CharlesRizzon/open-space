'use strict';
// Le bilan de fin de tâche, dans la fiche d'un agent (fil.js), et son résumé sur sa carte, en Fun et en Jeu : tests, à relancer d'un clic, fichiers changés, à ouvrir (changements.js), et ce qu'il te reste à essayer.
// Chargé avant bureau.js, qui appelle poserBilans à chaque dessin de la liste.
const fiches = new Map(); // id -> { t, vu, bilan, ouverte, sortie : l'essai dont on lit la sortie, zone }
const NOM_ESSAI = { tests: ['Tests réussis', 'Tests échoués', 'Tests lancés, résultat inconnu'], build: ['Compilation réussie', 'Compilation échouée', 'Compilation lancée, résultat inconnu'], controle: ['Contrôle réussi', 'Contrôle échoué', 'Contrôle lancé, résultat inconnu'] };
const A_RELANCER = { tests: 'Tests à relancer', controle: 'Contrôle à relancer', build: 'Compilation à relancer' }, A_VERIFIER = { tests: 'Tests à vérifier', controle: 'Contrôle à vérifier', build: 'Compilation à vérifier' };
const pluriel = (n, mot) => `${n} ${mot}${n > 1 ? 's' : ''}`;
function resultatTest(r) {
  const c = r.compte, morceaux = [];
  if (c) {
    if (!c.reussis && !c.echoues && !c.annules) morceaux.push('Aucun test exécuté');
    if (c.echoues) morceaux.push(pluriel(c.echoues, 'échec'));
    if (c.reussis) morceaux.push(c.reussis === 1 ? '1 test réussi' : c.reussis + ' tests réussis');
    if (c.ignores) morceaux.push(pluriel(c.ignores, 'ignoré'));
    if (c.annules) morceaux.push(pluriel(c.annules, 'annulé'));
  }
  if (r.etat === 'echoue' && !c?.echoues) morceaux.unshift(r.code ? 'Commande en échec (code ' + r.code + ')' : 'Échec signalé par l’outil');
  if (r.etat === 'reussi' && !c) morceaux.push(r.code === 0 ? 'Commande réussie · nombre de tests inconnu' : 'Tests réussis · nombre inconnu');
  if (r.etat === 'inconnu' && (!c || c.reussis)) morceaux.push(r.raison || 'Résultat inconnu');
  if (r.avant) morceaux.push('À relancer');
  return morceaux.join(' · ');
}
function ligneEssai(e, d) {
  const court = d.bilan.relance === e.cle && !!e.cle;
  const k = ['reussi', 'echoue', 'inconnu'].indexOf(e.etat), perime = e.avant && k === 0;
  const details = e.details || [], plusieurs = details.length > 1, ouvert = d.details === e.cle;
  let titre = perime ? A_RELANCER[e.genre] : NOM_ESSAI[e.genre][k];
  if (details.length === 1) titre = resultatTest(details[0]);
  if (plusieurs) {
    const n = details.filter(r => r.etat === e.etat && (!perime || r.avant)).length;
    const etat = perime ? 'à relancer' : ['sans erreur', 'en échec', 'sans résultat certain'][k];
    titre = 'Tests · ' + pluriel(n, 'lancement') + ' ' + etat + (n < details.length ? ' sur ' + details.length : '');
  }
  const quand = e.avant ? (plusieurs && !details.every(r => r.avant) ? 'certains essais précèdent les changements' : 'avant les derniers changements') : e.apres ? 'après les derniers changements' : '';
  const origine = [e.nom, e.ou, !plusieurs && details[0]?.cible, quand, e.relance && 'relancé ' + heureEssai(e.relance)].filter(Boolean);
  const texte = elt('span', '', titre, elt('small', details.length ? 'f-source' : '', (details.length ? '' : ' ') + origine.join(' · ')));
  const x = elt('p', perime ? 'inconnu' : e.etat, elt('i', '', ['✓', '✕', '?'][perime ? 2 : k]), texte);
  const actions = [];
  if (plusieurs) {
    const b = bouton('details', e.cle, ouvert ? 'Masquer les résultats' : 'Voir les ' + details.length + ' résultats');
    b.setAttribute('aria-expanded', ouvert);
    actions.push(b);
    if (ouvert) {
      const ordre = r => r.etat === 'echoue' ? 0 : r.etat === 'inconnu' ? 1 : r.avant ? 2 : 3;
      for (const r of [...details].sort((a, b) => ordre(a) - ordre(b))) {
        const source = [r.cible || 'Lancement ' + (details.indexOf(r) + 1), r.t && heureEssai(r.t)].filter(Boolean);
        texte.append(elt('span', 'f-resultat ' + r.etat, elt('small', 'f-source', source.join(' ')), resultatTest(r)));
      }
    }
  }
  if (court) actions.push(elt('small', '', 'Relance en cours…'));
  else {
    if (e.relancable) actions.push(bouton('relancer', e.cle, 'Relancer', d.bilan.relance ? 'Un autre essai tourne déjà' : "Relance la commande de l'agent, sur ce PC", !!d.bilan.relance));
    if (e.sortie) actions.push(bouton('sortie', e.cle, d.sortie === e.cle ? 'Cacher la sortie' : 'Voir la sortie'));
  }
  if (actions.length) texte.append(elt('span', 'f-actions', ...actions));
  if (e.sortie && d.sortie === e.cle && !court) x.append(elt('pre', '', e.sortie));
  if (e.n > 1) x.title = 'Lancé ' + e.n + ' fois. Dernier résultat conservé pour chaque cible.';
  return x;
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
    if (g === 'validerResultat') m.valide = valeur.oui;
    if (g === 'motifReprise') reprisesDemo.set(lundiDe(valeur.t) + '|' + id, valeur.motif);
    missionsDemo.set(id, m);
  }
  const adieu = g === 'validerResultat' && valeur.oui && preparerAdieu(id), ok = await envoyer(g, id, valeur); if (ok && adieu) adieu(); // en Jeu, le champignon tombe
  if (!ok) signaler("Impossible d’enregistrer ce choix. Vérifie que le rendu est toujours le même.");
  else if (g === 'validerResultat' && valeur.oui && !enJeu() && !/^(envoye|pret)$/.test(lesTaches.find(q => q.id === id)?.relais)) await geste(id, 'vu'); // testé et validé : il part. « Annuler » le ramène, et sa fiche annule la validation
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
  return q?.type === 'fini' && !q.enCours && !q.autrui && !q.accord && !q.verification && !q.panne && !q.geste;
}
// Il a fini, mais il te reste quelque chose à voir : l'essai ou l'avis qu'il te demande (`aVoir`), ou des fichiers qu'il a pu changer (`aTester`), sauf s'il a déclaré avoir fini.
// Ce sont ceux qu'« Ouvrir » laisse en place : `part_ouvert`, dans moteur/src/gestes.rs, suit la même règle.
function aRelire(q) {
  return rendu(q) && !q.attente && !q.valide && !!(q.aVoir || q.aTester);
}
function actionsBilan(d, q, valide) {
  const l = [];
  if (q.motif || !q.lien) l.push(choixReprise(q, () => rafraichirBilans(q.id)));
  if (valide) { const coup = !q.valide && enJeu() && quetePrincipale(q), b = bouton('valider', '', q.valide ? 'Annuler ma validation' : coup ? coupDe(q) : 'Valider après essai', coup ? 'Valider ce travail après ton essai' : ''); b.classList.toggle('coup', coup); l.push(b); }
  return l.length ? [elt('div', 'f-actions', ...l)] : [];
}
// Sur la carte : ce qui a raté ou reste à vérifier, sinon le premier contrôle réussi, puis les fichiers et l'essai à faire. Le détail est dans la fiche.
function resumerFiche(d) {
  const b = d.bilan, mot = (etat, ...t) => elt('span', etat, ...t), l = [];
  if (b) {
    const rang = e => e.etat === 'echoue' ? 0 : e.etat === 'inconnu' ? 1 : e.avant ? 2 : 3, dits = new Set(), essais = [...b.essais].sort((x, y) => rang(x) - rang(y)), rates = essais.filter(e => rang(e) < 3);
    for (const e of rates.length ? rates : essais.slice(0, 1)) {
      const k = rang(e), t = k === 0 ? '✕ ' + NOM_ESSAI[e.genre][1] : k === 3 ? '✓ ' + NOM_ESSAI[e.genre][0] : '? ' + (k === 2 ? A_RELANCER : A_VERIFIER)[e.genre];
      if (!dits.has(t)) { dits.add(t); l.push(mot(['echoue', 'inconnu', 'inconnu', 'reussi'][k], t)); }
    }
    if (b.nonLance) l.push(mot('inconnu', '! Aucun test repéré'));
    if (b.total) l.push(mot('', '± ' + pluriel(b.total, 'fichier')));
    if (b.reste.length) { const x = mot('', '→ À essayer'); x.title = b.reste.join('\n'); l.push(x); }
  }
  d.zone.replaceChildren(...l); d.zone.hidden = !l.length;
}
function dessinerFiche(d) {
  if (!d.fil) return resumerFiche(d);
  const q = d.q, b = d.bilan, l = [], simple = s => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim(), dit = simple(detailVif.querySelector('.act')?.textContent || ''); const fin = rendu(q) && !b?.bloque?.length, corrigeable = fin || q?.verification || (rendu(q) && b?.bloque?.length);
  if (fin) l.push(elt('b', '', 'Travail rendu' + (aRelire(q) ? ' · À relire' : '')));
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
    const quete = enJeu() && quetePrincipale(q);
    l.push(elt('span', '', !q.valide ? 'Ton essai reste à valider' : quete ? `Validé par toi · ${sporesDe(q)} spores` : 'Validé par toi après essai'));
  }
  if (corrigeable) l.push(...actionsBilan(d, q, fin));
  const foyer = d.zone.contains(document.activeElement) && document.activeElement.dataset; d.zone.replaceChildren(...l); d.zone.hidden = !l.length; if (foyer) (foyer.fiche && d.zone.querySelector(`[data-fiche="${foyer.fiche}"][data-cle="${foyer.cle}"]`) || d.zone.querySelector('button'))?.focus({ preventScroll: true });
}
async function chargerFiche(id, d) {
  if (Date.now() - d.t < (d.bilan?.relance ? 1500 : 15000)) return; d.t = Date.now(); let r;
  const tour = d.tour;
  try { r = DEMO ? bilanDemo(id) : await (await fetch('/api/bilan?id=' + encodeURIComponent(id), { signal: AbortSignal.timeout(15000) })).json(); } catch { r = null; }
  if (tour !== d.tour) return;
  retirerSquelette(d.zone);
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
    if (g === 'valider') {
      b.disabled = true;
      await noterMission('validerResultat', id, { t: q.t, oui: !q.valide });
      b.disabled = false; rafraichirBilans(id); return;
    }
    if (g === 'tous') d.tous = !d.tous;
    else if (g === 'details') d.details = d.details === b.dataset.cle ? '' : b.dataset.cle;
    else if (g === 'sortie') d.sortie = d.sortie === b.dataset.cle ? '' : b.dataset.cle;
    else d.ouverte = !d.ouverte;
    dessinerFiche(d);
  });
  return d;
}
function actualiserFiche(d, q) {
  const tour = DEMO ? q.id : q.t, vue = JSON.stringify([enJeu(), tour, q.type, q.verification, q.attente, q.autrui, q.geste, q.enCours, q.valide, q.prime, q.primeFixee, q.estimationEnCours, q.etapesFaites, q.fichiersQuete, q.controlesQuete, q.motif, q.accord, q.panne, q.lien]);
  if (d.tour !== tour) {
    if (d.fil) poserSquelette(d.zone, 'sq-bilan', 3);
    else poserSquelette(d.zone, 'sq-resume');
    Object.assign(d, { tour, t: 0, vu: '', bilan: null, ouverte: false, sortie: '', details: '', tous: false });
  }
  d.q = q;
  if (vue !== d.vue && d.vu) dessinerFiche(d);
  d.vue = vue; chargerFiche(q.id, d);
}
function poserBilans(zone) {
  for (const bref of zone.querySelectorAll('.bref')) {
    const { id } = bref.dataset, q = lesTaches.find(x => x.id === id);
    if (!q) continue;
    let d = fiches.get(id);
    if (!d) {
      if (fiches.size > 60) for (const [cle, f] of fiches) if (!f.zone.isConnected) fiches.delete(cle);
      d = nouvelleFiche(id); d.zone.className = 'essais'; fiches.set(id, d);
    }
    if (d.zone.parentNode !== bref) bref.prepend(d.zone);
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
