'use strict';
// La fenêtre de l’agent affiche sa mission, ses étapes et ses demandes.
// Les questions posées dans son application y restent en lecture seule.
let filConnu = null, filDe = '', filVu = null, filN = 0, filGestes = '', suiteFil = '';
let bandeFil = null; // ses photos et vidéos (medias.js)
let filEchos = []; // messages retirés de l’ancienne file, consultables jusqu’à la fermeture du fil
const filNote = elt('p', 'i-note'), filTache = elt('div'), filCritere = elt('div', 'f-critere'), filBilan = elt('div', 'f-bilan'), filMedias = elt('div', 'f-medias'), filEtapes = elt('div'), filFin = elt('div', 'f-fin');

// Ce qui se lit dans la fenêtre. tache : la demande qui l'a mis au travail ; message : le sien, seulement quand tu as à y répondre. Si ses choix ne peuvent se faire que dans son app, il ne reste que ses questions.
function contenuFil(f, q, actif, relais) {
  const ailleurs = f.questions && !f.accord && !f.repondre && !q?.repondre;
  const repondre = !actif && (relais || !!q && q.type !== 'fini') && !q?.panne && !f.accord && !f.questions;
  return { tache: f.tache || f.attente || '', message: ailleurs ? f.questions.map(x => x.question).join('\n\n') : repondre && f.entrees.findLast(e => e.k === 'dit')?.texte || '' };
}
function apercuQuestions(questions) {
  return questions.flatMap(q => [
    elt('p', 'i-question', q.question),
    ...q.choix.map(c => elt('div', 'f-dit', elt('b', '', c.nom), c.detail && elt('p', '', c.detail), c.apercu && elt('pre', '', c.apercu)))
  ]);
}
function poserFil(zone, vu, faire) { if (zone.dataset.vu === vu) return; const ouvert = zone.querySelector('details')?.open; zone.dataset.vu = vu; zone.replaceChildren(...faire()); if (ouvert && zone.querySelector('details')) zone.querySelector('details').open = true; } // inchangé, il reste en place
const texteTache = t => t.length > 600 || t.split('\n').length > 9 ? elt('details', 'f-tache', elt('summary', '', elt('span', '', t))) : elt('p', 'f-tache', t); // longue : un clic la déplie
function listeEtapes(av) {
  const n = av.etapes.findIndex(e => e.etat === 'cours'), j = elt('i'); j.style.setProperty('--part', av.pct + '%');
  return [elt('p', 'f-etapes', elt('b', '', n < 0 ? `${av.fait} étapes sur ${av.total}` : `Étape ${n + 1} sur ${av.total}`), j), etapes(av)];
}
function montrerCritere(id, texte, edition = false) {
  const action = (nom, clic) => { const b = elt('button', '', nom); b.addEventListener('click', clic); return b; };
  const garder = async valeur => {
    const n = filN;
    if (!await noterMission('critere', id, valeur) || n !== filN) return;
    rafraichirBilans(filDe);
    filVu.critere = valeur;
    montrerCritere(filDe, valeur);
  };
  filCritere.dataset.vu = texte;
  const titre = elt('b', '', 'Critère de réussite');
  if (edition) {
    const champ = elt('textarea'); champ.value = texte; champ.maxLength = 500; champ.rows = 2;
    champ.setAttribute('aria-label', titre.textContent); champ.placeholder = 'Quel résultat veux-tu pouvoir vérifier ?';
    const annuler = () => montrerCritere(filDe, texte);
    const ok = action(texte ? 'Enregistrer' : 'Épingler', () => garder(champ.value.trim()));
    const verifier = () => { ok.disabled = !champ.value.trim(); };
    champ.addEventListener('input', verifier); verifier();
    champ.addEventListener('keydown', e => { if (e.key === 'Escape' && !e.isComposing) { e.stopPropagation(); annuler(); } });
    filCritere.replaceChildren(titre, champ, elt('div', 'f-actions', ok, action('Annuler', annuler), elt('small', '', 'Gardé ici, sans envoi à l’agent.')));
    champ.focus();
  } else {
    const modifier = action(texte ? 'Modifier' : 'Épingler un critère de réussite', () => montrerCritere(filDe, texte, true));
    filCritere.replaceChildren(...(texte ? [titre, texteTache(texte)] : []), elt('div', 'f-actions', modifier, texte && action('Retirer', () => garder(''))));
  }
}
// L'ordre de lecture : d'abord ce qu'il fait ou ce qu'il te demande. En Fun et en Jeu, les étapes viennent avant la demande, et le bilan remonte quand il a fini (fil.css).
function rangerFil() { const l = SERIEUX ? [filNote, detailVif, filFin, detailLong, filTache, filCritere, filEtapes, filBilan, filMedias, detailSuite] : [filNote, detailVif, filFin, filEtapes, filTache, filCritere, filBilan, filMedias, detailLong, detailSuite]; if (l.length !== lectureCorps.children.length || l.some((z, i) => z !== lectureCorps.children[i])) lectureCorps.replaceChildren(...l); }
function dessinerFil() {
  const f = filVu, q = lesTaches.find(q => q.id === filDe), posees = !filRelais && f.accord?.questions, cle = f.accord?.cle, a = derniers.find(a => a.id === filDe), actif = f.ici || a && a.etat !== 'pause';
  parId('i-info').replaceChildren(elt('span', 'proj', a?.projet || q?.projet || filConnu?.projet || ''), ` · ${nomIA(filDe.split(':')[0])} · ${f.accord?.questions ? 'Te pose une question' : f.accord ? 'Attend ton accord' : actif ? a?.etat === 'travail' && a.genre !== 'cafe' ? 'Au travail' : a?.action || 'Démarre' : q ? `${q.verification ? 'Vérification bloquée' : q.panne ? panneDe(q) : q.type === 'question' ? 'Te demande' : q.attente ? 'En attente' : 'Travail rendu'} · ${passe(heure() - q.t)}` : filConnu ? `Fini · ${passe(heure() - filConnu.t)}` : 'En pause'}`);
  if (a?.nom || q?.nom) parId('i-titre').textContent = a?.nom || q.nom;
  const { tache, message } = contenuFil(f, q, actif, filRelais), av = a?.avancement || q?.avancement;
  filNote.hidden = !!tache; filNote.textContent = "Sa demande de départ n'a pas pu être lue.";
  poserFil(filTache, JSON.stringify([tache, f.precision]), () => [
    ...(tache ? [elt('b', '', 'Demande de départ'), texteTache(tache)] : []),
    ...(f.precision ? [elt('h4', '', 'Ta dernière précision'), texteTache(f.precision)] : [])
  ]);
  filCritere.hidden = !!a?.provisoire;
  if (filCritere.dataset.vu !== (f.critere || '') && !filCritere.querySelector('textarea')) montrerCritere(filDe, f.critere || '');
  if (q && !filRelais && lecture.dataset.tache) { // une question garde son bilan : sa carte n'en montre qu'un résumé
    if (ficheFil?.id !== filDe) {
      ficheFil = nouvelleFiche(filDe, true); filBilan.replaceChildren(elt('h4', '', 'Bilan'), ficheFil.zone);
    }
    actualiserFiche(ficheFil, q);
  } else {
    ficheFil = null;
    if (filBilan.childElementCount) filBilan.replaceChildren();
    if (!actif && !q && filConnu && f.validation === filConnu.t && f.validation) filBilan.append(elt('h4', '', 'Validé par toi après essai'));
  }
  poserFil(filEtapes, av?.etapes?.length ? JSON.stringify(av) : '', () => av?.etapes?.length ? listeEtapes(av) : []);
  const apercu = !f.accord && !message && f.questions;
  const attente = f.attente !== tache && f.attente, panne = !actif && q?.panne ? q.texte : '';
  const brouillons = [...new Set([...filEchos, q?.brouillon].filter(Boolean))];
  const fin = JSON.stringify([message, attente, f.garde, f.accord, apercu, panne, brouillons]);
  if (cartes && !(posees && cartes.marque === marqueCartes(posees, cle))) quitterCartes();
  poserFil(filFin, fin, () => [
    ...(message ? [elt('div', 'f-dit', ...miseEnForme(message))] : []),
    ...(apercu ? apercuQuestions(apercu) : []),
    ...(posees ? [poserCartes(posees, cle)] : f.accord ? [elt('p', 'i-accord', f.accord.titre), elt('pre', '', f.accord.detail)] : []),
    ...(panne ? [elt('p', 'f-panne', panne)] : []),
    ...(attente ? [elt('div', 'f-moi attente', attente)] : []),
    ...(f.garde ? [elt('div', 'f-moi attente garde', f.garde), elt('div', 'f-garde', 'Partira quand il aura fini', boutonReprendre())] : []),
    ...brouillons.flatMap(t => [elt('h4', '', 'Message non envoyé'), texteTache(t)])
  ]);
  if (posees && !parId('i-cartes').childElementCount) montrerCarte(cartes.n);
  const g = JSON.stringify(gestesFil(q)); if (g !== filGestes) { filGestes = g; dessinerGestes(); } suivreReponse(); mettreEnAvant();
}
function boutonReprendre() { // Une ancienne réponse en attente peut encore être retirée.
  const b = elt('button', '', 'Retirer de la file'), id = filDe, texte = filVu.garde, n = filN;
  b.addEventListener('click', async () => {
    if (!await envoyer('reprendreMessage', id)) { signaler('Ton message vient de partir.'); return; }
    if (filN !== n) return;
    if (filVu.garde === texte) delete filVu.garde;
    filEchos.push(texte); dessinerFil();
  });
  return b;
}
function gestesFil(q) {
  const a = derniers.find(a => a.id === filDe), arret = (filVu?.ici || a?.arretable) && ['arreter', 'Arrêter'];
  if (filVu?.accord?.questions) return [arret].filter(Boolean); if (filVu?.accord) return [['accepter', 'Accepter', filVu.accord.cle], ['refuser', 'Refuser', filVu.accord.cle], arret].filter(Boolean);
  if (filVu?.ici) return [a?.ouvrable && ['ouvrir', motOuvrir(a.equipe)], arret].filter(Boolean);
  if (q) return gestesDe(q).filter(([g]) => g !== 'repondre');
  return [a?.ouvrable ? ['ouvrir', motOuvrir(a.equipe)] : !a && filConnu?.ouvrable && ['ouvrirTrouve', motOuvrir(filConnu.equipe)], arret].filter(Boolean);
}
// discret : ouverte en choisissant un agent. Le clavier reste où il est.
async function suivreAgent(id, connu = null, relayer = false, discret = false) {
  id = ligneDe(id, derniers); if (filDe !== id && retenirLecture()) return;
  if (lecture.open && filDe === id && relayer === filRelais) { (zoneReponse.hidden ? lectureCorps : champReponse).focus({ preventScroll: true }); return; }
  filRelais = relayer;
  const a = derniers.find(a => a.id === id), q = lesTaches.find(q => q.id === id), n = ++filN;
  filDe = lue = id; filConnu = connu; filVu = null; filEchos = []; filGestes = ''; lectureTard = false; for (const z of [filTache, filCritere, filEtapes, filFin, filBilan]) { z.replaceChildren(); delete z.dataset.vu; } filNote.hidden = false; filNote.textContent = 'Lecture…';
  lecture.style.setProperty('--projet', nuance(teinte((a || q || connu)?.projet || ''))); parId('i-titre').textContent = (a || q || connu)?.nom || 'Nouvel agent'; parId('i-info').textContent = ''; ficheFil = null; rangerFil(); bandeFil = nouvelleBande(); filMedias.replaceChildren(bandeFil.bande); lectureGestes.hidden = true;
  montrerLecture(discret); poserReponse(); if (!discret && choisi !== id) { choisi = id; panneau(derniers, lesTaches); }
  let premier = true, rates = 0;
  while (n === filN && lecture.open) {
    let r; try { const x = DEMO ? null : await fetch('/api/fil?id=' + encodeURIComponent(filDe), { signal: AbortSignal.timeout(15000) }); r = DEMO ? filDemo(filDe) : x.ok ? await x.json() : null; } catch { r = null; }
    if (n !== filN || !lecture.open) return;
    if (r) {
      const finit = filVu?.ici && !r.ici; rates = 0; if (r.id !== filDe) { if (choisi === filDe) choisi = r.id; filDe = lue = r.id; } // Codex vient de choisir son numéro
      filVu = r; dessinerFil(); chargerMedias(filDe, bandeFil); if (premier) { lectureCorps.scrollTop = 0; if (cartes) voirCartes(); if (!discret && document.activeElement !== champReponse) (zoneReponse.hidden ? lectureCorps : champReponse).focus({ preventScroll: true }); } premier = false;
      if (finit && !DEMO) fetch('/api/agents').then(r => r.json()).then(recevoir).catch(() => {}); // sa carte arrive sans attendre le prochain relevé
    } else if (premier && ++rates > 2) { filNote.textContent = "Cette conversation n'a pas pu être lue. Ouvre-la dans son app."; dessinerGestes(); }
    await new Promise(r => setTimeout(r, document.hidden ? 4000 : 1500));
  }
}
// Un texte commencé la retient sur son agent. Les choix des cartes, eux, sont gardés.
const filRetenu = () => { const critere = filCritere.querySelector('textarea'); return envoiReponse || filEchos.length > 0 || filRelais && champReponse.value !== DEMANDE || !!critere && critere.value.trim() !== (filVu?.critere || ''); };
const quitterFil = () => { filN++; filDe = ''; filVu = null; filRelais = false; };
// Après un départ d'ici, sa fenêtre s'ouvre. Vrai si un agent est bien parti.
function suivreDepart() { const id = suiteFil; suiteFil = ''; if (id) suivreAgent(id); return !!id; }

// ---------- Démo ----------
const questionsDemo = [{ titre: 'Version', question: 'Quelle version du menu je garde ?', plusieurs: false, choix: [{ nom: 'A, en plein écran', detail: 'Le jeu est caché. Plus lisible à la manette.' }, { nom: 'B, sur le côté', detail: 'Le jeu reste visible, assombri.', apercu: '┌──────┬───────────────┐\n│ Menu │      jeu      │\n└──────┴───────────────┘' }] }, { titre: 'Touches', question: 'Quelles touches ouvrent le menu ?', plusieurs: true, choix: [{ nom: 'Échap' }, { nom: 'P' }, { nom: 'Start', detail: 'Sur la manette.' }] }];
function filDemo(id) {
  const essai = essaiDeQuete(id);
  if (essai) return {id,...missionsDemo.get(id), tache:essai.nom, precision:essai.essai, ici:false, ecoute:false, entrees:[{k:'dit',texte:essai.texte}]};
  const a = derniers.find(a => a.id === id), q = lesTaches.find(q => q.id === id), pose = q?.texte === questionsDemo[0].question, ici = !pose && !!a && a.etat !== 'pause' && a.equipe === 'codex';
  return { id, ...missionsDemo.get(id), precision: 'La touche Échap et le bouton Start doivent ouvrir le même menu.', tache: 'Ajoute un menu de pause, avec la manette et le clavier. Garde la musique pendant la pause.', ...(q?.accord ? { accord: q.accord } : pose && { questions: questionsDemo }), ici, ecoute: ici, ...(!ici && !pose && a?.equipe !== 'claude' && { repondre: a?.equipe === 'codex' ? 'direct' : 'copie' }), entrees: [{ k: 'dit', texte: 'Le menu de pause est prêt. `Échap` et *Start* l\'ouvrent, et la musique continue plus bas.\n\nÀ essayer : la manette, qui n\'était pas branchée.' }] };
}
