'use strict';
// Organiser le travail, côté page : nouvelle tâche, notes à lancer, résumé d'absence, voyant Unreal et quotas.
// Chargé avant bureau.js, qui appelle suivreTravail à chaque relevé et poserNotes à chaque dessin de la liste.
const parId = id => document.getElementById(id);
const elt = (n, k, ...c) => { const x = document.createElement(n); if (k) x.className = k; if (n === 'button') x.type = 'button'; x.append(...c.filter(v => v !== null && v !== undefined && v !== false && v !== '')); return x; };
const NOMS_IA = { claude: 'Claude', codex: 'Codex', antigravity: 'Antigravity', gemini: 'Gemini' }, nomIA = e => NOMS_IA[e] || 'Claude';
const motOuvrir = e => e === 'antigravity' ? 'Ouvrir Antigravity' : 'Ouvrir'; // Antigravity n'a pas de lien vers une conversation : on ouvre l'app

let travailVu = { file: [], absence: null }, notesToutes = false, noteDemo = 0;
const fileDemo = [], iaDemo = Object.keys(NOMS_IA).map(id => ({ id, la: true, active: true }));
// Un geste sur une note ou une nouvelle tâche. Vrai si le serveur l'a accepté.
async function envoyer(g, id = '', valeur, conflit) {
  if (DEMO) {
    if (g === 'choisir') gestesDemo.set(id, 'vu');
    const i = fileDemo.findIndex(n => n.id === (id || valeur?.id));
    if (g === 'noter') i >= 0 ? Object.assign(fileDemo[i], valeur) : fileDemo.push({ ...valeur, id: 'note' + noteDemo++, t: Date.now() }); else if (/^(lancerNote|oublierNote)$/.test(g) || g === 'lancer' && valeur.id) envoyer.retiree = fileDemo.splice(i, 1)[0]; else if (g === 'remettreNote') fileDemo.push(envoyer.retiree); else if (g === 'absenceVue') envoyer.absenceVue = true; else if (g === 'revoirAccueil') envoyer.accueil = true; else if (g === 'accueilVu') envoyer.accueil = false; else if (g === 'ia') iaDemo.find(x => x.id === id).active = valeur;
    if (g === 'lancerNote' && envoyer.retiree?.texte && envoyer.retiree.projet && envoyer.retiree.equipe === 'codex') suiteFil = derniers.find(a => a.etat === 'travail' && a.equipe === 'codex')?.id || '';
    recevoir(demo()); return true;
  }
  try {
    const r = await fetch('/api/tache', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id, geste: g, valeur }), signal: AbortSignal.timeout(8000) });
    if (r.status === 409 && conflit) { await conflit(await r.json()); return false; }
    recevoir(await r.json()); return r.ok;
  } catch { return false; }
}

// ---------- Nouvelle tâche ----------
// On peut ouvrir une conversation vide et reprendre les anciennes notes sans texte.
const titreNote = n => n.texte || `Nouvelle tâche avec ${nomIA(n.equipe)}`;
const lanceur = parId('lanceur'), choixProjet = parId('l-projet'), erreurLanceur = parId('l-erreur');
let projetsLanceur = new Map(), iaActives = [], noteOuverte = null, parRaccourci = false;
const equipeChoisie = () => lanceur.querySelector('[data-equipe][aria-pressed=true]')?.dataset.equipe;
const projetChoisi = () => choixProjet.querySelector('input:checked')?.value ?? '';
const idee = parId('l-idee'), carnet = parId('l-idees'), listeIdees = parId('l-liste'), suiteIdee = parId('l-suite');
const filtreProjet = parId('l-filtre');
let brouillon = null;
function dateIdee(t, maintenant = Date.now()) {
  if (!Number.isFinite(t) || t <= 0) return '';
  const minutes = Math.floor((maintenant - t) / 60000);
  if (minutes < 1) return 'À l’instant';
  if (minutes < 60) return 'Il y a ' + minutes + ' min';
  const date = new Date(t), debut = new Date(maintenant);
  debut.setHours(0, 0, 0, 0);
  if (date >= debut) return 'Il y a ' + Math.floor(minutes / 60) + ' h';
  debut.setDate(debut.getDate() - 1);
  if (date >= debut) return 'Hier';
  return date.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: date.getFullYear() === new Date(maintenant).getFullYear() ? undefined : 'numeric' });
}
const annulerIdee = parId('l-annuler');
let minuteIdees = 0, delaiAnnulation;
async function retirerIdee(id, annuler = false) {
  if (envoiEnCours) return;
  const lecture = lectureProjets;
  erreurLanceur.textContent = '';
  envoiEnCours = parId('l-form').inert = true;
  const ok = await envoyer(annuler ? 'remettreNote' : 'oublierNote', id);
  envoiEnCours = parId('l-form').inert = false;
  if (!lanceur.open || lecture !== lectureProjets) return;
  if (!ok) {
    erreurLanceur.textContent = annuler ? 'Impossible de rétablir cette idée.' : 'Impossible de supprimer cette idée. Réessaie.';
    return;
  }
  if (!annuler && noteOuverte?.id === id) {
    // Une modification non enregistrée reste dans le champ comme nouvelle idée.
    const saisie = idee.value !== idee.defaultValue ? idee.value : '';
    remplirIdee(null);
    idee.value = saisie;
    if (saisie) retenirBrouillon();
    expliquer(); chercherBase();
  }
  montrerIdees();
  clearTimeout(delaiAnnulation);
  annulerIdee.hidden = annuler;
  if (!annuler) {
    annulerIdee.onclick = () => retirerIdee(id, true);
    delaiAnnulation = setTimeout(() => { annulerIdee.hidden = true; }, 8000);
  }
}
function montrerIdees() {
  const projet = projetChoisi(), notes = travailVu.file.filter(n => n.projet === projet).reverse();
  idee.placeholder = projet ? 'Écrire une idée pour ' + projet + '…' : 'Dicte ou écris une idée…';
  const pour = parId('l-pour');
  if (pour.textContent !== (projet || 'Sans projet')) { listeIdees.scrollTop = 0; annulerIdee.hidden = true; }
  pour.textContent = projet || 'Sans projet';
  pour.style.setProperty('--projet', nuance(rangs.has(projet) ? teinte(projet) : GRIS));
  parId('l-nombre').textContent = String(notes.length);
  parId('l-vide').hidden = !!notes.length;
  minuteIdees = Math.floor(Date.now() / 60000);
  listeIdees.replaceChildren(...notes.map(n => {
    const agent = elt('small', '', n.equipe === '' ? 'Sans IA' : nomIA(n.equipe));
    const portrait = n.equipe && parId('l-avec').querySelector('[data-equipe="' + CSS.escape(n.equipe) + '"] .ir-portrait');
    if (portrait) agent.prepend(portrait.cloneNode(true));
    const date = elt('time', '', dateIdee(n.t));
    if (date.textContent) {
      date.dataset.t = n.t;
      date.title = new Date(n.t).toLocaleString('fr-FR');
    }
    const b = elt('button', 'l-reprendre', elt('span', 'l-texte', titreNote(n)), dessinIcone('M9 6l6 6-6 6'), agent, date);
    b.title = titreNote(n);
    if (n.id === noteOuverte?.id) b.setAttribute('aria-current', 'true');
    b.addEventListener('click', () => ouvrirLanceur(n));
    const supprimer = elt('button', 'l-supprimer', dessinIcone('M3 6h18M9 6V3h6v3M5 6l1 14q0 1 1 1h10q1 0 1-1l1-14M10 10v7m4-7v7'));
    supprimer.title = 'Supprimer cette idée';
    supprimer.setAttribute('aria-label', 'Supprimer l’idée « ' + titreNote(n) + ' »');
    supprimer.addEventListener('click', () => retirerIdee(n.id));
    return elt('div', 'l-note', b, supprimer);
  }));
  actualiserIdee();
}
function actualiserIdee() {
  const texte = idee.value.trim(), modifiee = idee.value !== idee.defaultValue;
  lanceur.classList.toggle('avec-idee', !!texte && (!noteOuverte || !!noteOuverte.id || modifiee));
  suiteIdee.hidden = !texte;
  parId('l-garder').hidden = !texte && !noteOuverte?.id;
  const destination = choixProjet.querySelector('label:not([hidden]) input:checked');
  parId('l-dicter').disabled = !destination;
  parId('l-lancer').disabled = !destination || !equipeChoisie();
  suiteIdee.disabled = parId('l-garder').disabled = !destination || !equipeChoisie() && !(texte && projetChoisi());
  // Ne jamais remplacer un brouillon par une autre note ou une demande de fusion.
  for (const b of listeIdees.querySelectorAll('.l-reprendre')) b.disabled = modifiee || b.hasAttribute('aria-current');
  const fusion = corpsBase.querySelector('[data-confier]');
  if (fusion) fusion.disabled = !!texte;
}
idee.addEventListener('input', () => { erreurLanceur.textContent = ''; actualiserIdee(); expliquer(); });
// La saisie vocale Windows écrit au curseur, comme le clavier. Seul Windows gère le micro.
const aideDictee = parId('l-confidentialite'), avantDictee = aideDictee.textContent;
function raccourciDictee() { aideDictee.textContent = 'Appuie sur Win + H dans le champ Idée. ' + avantDictee; }
parId('l-dicter').addEventListener('click', e => {
  if (!e.isTrusted || !lanceur.open || envoiEnCours) return;
  idee.focus();
  if (!avecApp() || document.activeElement !== idee) return raccourciDictee();
  aideDictee.textContent = 'Attends « Écoute », puis parle. Dis « Arrêter la dictée » pour finir.';
  window.chrome.webview.postMessage('dicterIdee');
});
// Où en est la branche du projet, seulement s'il lui manque des commits de la branche principale. Rien ne bloque : sans choix, l'agent part du projet tel qu'il est.
// Sur la branche principale, un clic suffit. Ailleurs il faut fusionner, donc peut-être trancher un conflit : c'est le travail d'un agent.
const encartBase = parId('l-base'), corpsBase = parId('l-branche');
let bases = [], baseN = 0, envoiEnCours = false;
const misAJourDemo = new Set();
function oublierBase() { baseN++; bases = []; encartBase.hidden = true; corpsBase.replaceChildren(); }
const nommerBranche = b => b === 'HEAD détachée' ? 'Sans branche' : b;
async function chercherBase(faite = '') {
  oublierBase(); const n = baseN, projet = projetChoisi(); if (!projet) return;
  let r = null; if (DEMO) r = baseDemo(projet); else try { r = await (await fetch('/api/base?projet=' + encodeURIComponent(projet), { signal: AbortSignal.timeout(15000) })).json(); } catch {}
  if (n !== baseN) return;
  if (!r) { if (faite) { corpsBase.append(elt('p', '', elt('b', '', faite), ' à jour')); montrerBase(); } return; }
  const { courant, copies, manque, avance, principale, avancer } = r, commits = pluriel(manque, 'commit'), sans = courant.branche === 'HEAD détachée'; bases = copies;
  const etat = courant.branche === principale ? commits + ' à récupérer' + (avance ? ', ' + avance + ' à envoyer' : '') : sans ? commits + ' de ' + principale + ' en moins' : commits + ' de ' + principale + ' à intégrer';
  corpsBase.append(elt('p', '', elt('b', '', nommerBranche(courant.branche)), ' · ' + etat));
  if (avancer) {
    const b = elt('button', '', 'Mettre à jour'); b.title = "Rien de ce que tu as modifié n'est écrasé";
    b.addEventListener('click', async () => {
      if (envoiEnCours) return;
      envoiEnCours = b.disabled = true; b.textContent = 'Mise à jour…'; erreurLanceur.textContent = '';
      const erreur = await avancerProjet(projet); envoiEnCours = false; if (n !== baseN) return;
      await chercherBase(erreur ? '' : principale); erreurLanceur.textContent = erreur; if (!erreur) parId('l-lancer').focus();
    });
    corpsBase.append(b);
  } else if (!sans && !noteOuverte?.texte) { // une demande déjà écrite garde la place
    const b = elt('button'); b.dataset.confier = ''; b.title = "Ouvre une conversation avec la demande déjà écrite. Il ne reste qu'à l'envoyer.";
    b.addEventListener('click', () => { erreurLanceur.textContent = ''; valider('lancer', demandeFusion(projet, r)); });
    corpsBase.append(b); actualiserIdee();
  }
  if (copies.length) {
    const select = elt('select'), resume = elt('summary', '', "Partir d'une autre copie"); select.setAttribute('aria-label', 'Dossier de départ'); select.add(new Option(nommerBranche(courant.branche) + ' · dossier du projet', ''));
    copies.forEach(({ dossier, branche }, i) => { const o = new Option(nommerBranche(branche) + ' · ' + dossier.slice(courant.dossier.length + 1), i); o.title = dossier; select.add(o); });
    select.addEventListener('change', () => { resume.textContent = select.value ? 'Départ : ' + nommerBranche(copies[select.value].branche) : "Partir d'une autre copie"; });
    corpsBase.append(elt('details', '', resume, select, elt('small', '', 'Un autre agent y travaille peut-être déjà.')));
  }
  montrerBase();
}
const avecCopie = () => ['claude', 'codex'].includes(equipeChoisie());
// Mettre à jour ne demande aucune IA. Confier la fusion ou choisir une copie n'a de sens qu'avec Claude ou Codex.
function montrerBase() {
  const e = equipeChoisie(), b = corpsBase.querySelector('[data-confier]');
  encartBase.hidden = !corpsBase.firstChild || !!b && !avecCopie(); for (const d of corpsBase.querySelectorAll('details')) d.hidden = !avecCopie(); if (b) b.textContent = 'Confier à ' + nomIA(e);
}
// Rend rien si la branche a avancé, sinon la raison.
async function avancerProjet(projet) {
  if (DEMO) { misAJourDemo.add(projet); return ''; }
  try {
    const r = await (await fetch('/api/avancer', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ projet }), signal: AbortSignal.timeout(300000) })).json();
    return r.ok ? '' : r.erreur;
  } catch { return "La mise à jour n'a pas répondu. Regarde l'état du projet avant de réessayer."; }
}
// La fusion, demandée à un agent. Les noms viennent du dépôt : un nom inhabituel n'entre pas dans la demande.
function demandeFusion(projet, { courant, principale, reference, manque }) {
  const net = s => /^[\w./-]{1,100}$/.test(s || '') ? s : '', branche = net(courant.branche), source = net(reference) || 'la branche principale', distante = source.startsWith('origin/');
  const cible = !branche ? 'la branche ouverte' : 'la branche ' + branche;
  return `Intègre ${source} dans ${cible} ${deProjet(projet)}.

Vu dans l’app : ${pluriel(manque, 'commit')} de ${source} ${manque > 1 ? 'manquent' : 'manque'} à cette branche. Vérifie l’état réel, il a pu changer.

1. Lis les consignes du projet et regarde git status. Si une fusion est en cours, si des fichiers ne sont pas commités ou si un autre agent travaille dans ce dossier, ne touche à rien et dis-le-moi.
2. ${distante ? 'Fais git fetch origin, puis fusionne' : 'Fusionne'} ${source} dans ${cible}, sans rebase.
3. En cas de conflit, garde le travail des deux côtés. Si un choix change le résultat, demande-moi.
4. Lance les contrôles du projet utiles à ce qui a changé.
5. Dis-moi ce qui est arrivé et comment les conflits ont été réglés, puis attends mon accord avant de pousser.`;
}
// En démo : le premier projet est sur sa branche principale, les autres sur une branche de travail.
function baseDemo(projet) {
  const l = gitVu.filter(g => g.retard), i = l.findIndex(g => g.projet === projet); if (i < 0 || misAJourDemo.has(projet)) return null;
  const dossier = 'C:\\Projets\\' + projet, courant = { branche: i ? 'nouvel-atelier' : 'main', dossier };
  return { reference: 'origin/main', principale: 'main', manque: l[i].retard, avance: i ? 2 : 0, avancer: !i, courant, copies: i ? [{ branche: 'nuit', dossier: dossier + '\\Essais\\nuit' }] : [] };
}
// Seuls les agents au travail passent devant les derniers échanges des conversations.
// Ni l'âge d'un dossier ni une ancienne tâche du bureau ne font remonter un projet.
const PROJETS_VUS = 10;
function classerProjets(projets) {
  const enCours = new Map();
  for (const a of derniers) if (a.etat === 'travail' && !a.essai && !a.chef)
    enCours.set(a.projet, (enCours.get(a.projet) || 0) + 1);
  return [...projets].sort((a, b) => (enCours.get(b.nom) || 0) - (enCours.get(a.nom) || 0)
    || (b.t || 0) - (a.t || 0) || (b.nombre || 0) - (a.nombre || 0) || a.nom.localeCompare(b.nom, 'fr'));
}
// Chaque liste conserve son état lors d'une actualisation. La sélection reste accessible une fois repliée.
const listesDepliees = new Set();
function regrouperProjets(id, lignes, choisi = () => false) {
  const suite = lignes.slice(PROJETS_VUS);
  if (!suite.length) return lignes;
  const b = elt('button', 'autres-projets');
  b.type = 'button'; b.id = id;
  const commande = lignes[0].matches('li') ? elt('li', 'g-autres', b) : b;
  function montrer() {
    const ouvert = listesDepliees.has(id), autres = suite.filter(x => !choisi(x));
    commande.hidden = !autres.length && !ouvert;
    b.setAttribute('aria-expanded', ouvert);
    b.textContent = ouvert ? 'Réduire' : `Autres (${autres.length})`;
    for (const x of suite) x.hidden = !ouvert && !choisi(x);
  }
  b.onclick = () => { if (listesDepliees.has(id)) listesDepliees.delete(id); else listesDepliees.add(id); montrer(); };
  b.actualiser = montrer;
  montrer();
  return [...lignes.slice(0, PROJETS_VUS), commande, ...suite];
}
const avecApp = () => !!window.chrome?.webview; // le sélecteur de dossier est celui de Windows : l'app l'ouvre, un navigateur ne peut pas
function boutonAjouter(id) {
  const b = elt('button', 'ajouter', '+ Ajouter un projet'); if (id) b.id = id; b.title = 'Choisir le dossier du projet'; b.addEventListener('click', () => envoyer('choisirProjet')); return b;
}
function dessinerProjets(noms, choix, ajoutes = new Set()) {
  const pastille = nom => {
    const o = elt('input'), l = elt('label', '', o, elt('i'), elt('span', '', nom || 'Sans projet')); o.type = 'radio'; o.name = 'projet'; o.value = nom; o.checked = nom === choix;
    l.title = nom; l.style.setProperty('--projet', nuance(rangs.has(nom) ? teinte(nom) : GRIS));
    if (ajoutes.has(nom)) { const x = elt('button', 'retirer', '×'); x.title = "Retirer ce projet ajouté à la main. Le dossier n'est pas touché."; x.setAttribute('aria-label', `Retirer ${nom}`); x.addEventListener('click', async e => { e.preventDefault(); erreurLanceur.textContent = ''; if (await envoyer('retirerProjet', nom)) await chargerProjets(nom === projetChoisi() ? null : projetChoisi()); else erreurLanceur.textContent = "Le projet n'a pas pu être retiré. Réessaie."; }); l.append(x); }
    return l;
  };
  listesDepliees.delete('l-autres');
  filtreProjet.value = ''; filtreProjet.hidden = noms.length <= 6;
  const cartes = regrouperProjets('l-autres', noms.map(pastille), x => x.querySelector('input').checked);
  choixProjet.replaceChildren(...cartes, pastille(''), ...(avecApp() ? [boutonAjouter('l-ajouter')] : []));
  choixProjet.scrollTop = 0;
}
function filtrerProjets() {
  const normaliser = t => t.toLocaleLowerCase('fr').normalize('NFD').replace(/\p{M}/gu, '');
  const recherche = normaliser(filtreProjet.value.trim());
  const plus = parId('l-autres');
  if (plus) plus.hidden = !!recherche;
  const cartes = [...choixProjet.querySelectorAll('label')];
  for (const carte of cartes) {
    const radio = carte.querySelector('input');
    carte.hidden = !normaliser(radio.value || 'Sans projet').includes(recherche);
  }
  if (!recherche) plus?.actualiser();
  choixProjet.querySelector('p')?.remove();
  if (!cartes.some(c => !c.hidden)) choixProjet.prepend(elt('p', '', 'Aucun projet correspondant.'));
  actualiserIdee();
}
filtreProjet.addEventListener('input', filtrerProjets);
filtreProjet.addEventListener('keydown', e => {
  if (e.key !== 'Enter' || e.isComposing) return;
  e.preventDefault(); e.stopPropagation();
  const premier = choixProjet.querySelector('label:not([hidden]) input');
  if (premier) { premier.click(); premier.focus(); }
});
// Une note peut garder une IA désactivée dans les réglages, si elle connaît encore ce projet.
function choisirEquipe(voulue) {
  const nom = projetChoisi(), p = projetsLanceur.get(nom), note = noteOuverte?.projet === nom ? noteOuverte : null;
  const possibles = [...new Set([...iaActives, note?.equipe])].filter(e => e && p && (!nom || !['claude', 'codex'].includes(e) || p[e]));
  const e = [voulue, p?.equipe, equipeChoisie(), ...possibles].find(x => possibles.includes(x));
  for (const b of lanceur.querySelectorAll('[data-equipe]')) {
    b.hidden = !possibles.includes(b.dataset.equipe); b.setAttribute('aria-pressed', b.dataset.equipe === e);
  }
  parId('l-avec').hidden = possibles.length < 2;
  parId('l-lancer').disabled = !e;
  montrerIdees();
  expliquer();
}
// La liste des IA à choisir, à l'accueil et dans les réglages.
function dessinerIA(liste, l, erreur, classe = '') {
  liste.replaceChildren(...l.map(({ id, la, active }) => {
    const b = elt('button', 'interrupteur ' + classe, elt('span', '', elt('b', '', nomIA(id)), elt('small', '', la ? 'Trouvé sur ce PC' : 'Aucune conversation sur ce PC')), elt('i')); b.dataset.ia = id; b.setAttribute('role', 'switch'); b.setAttribute('aria-checked', active);
    b.addEventListener('click', async () => {
      const oui = b.getAttribute('aria-checked') !== 'true'; erreur.textContent = ''; if (!oui && liste.querySelectorAll('[aria-checked=true]').length === 1) { erreur.textContent = 'Garde au moins une IA.'; return; }
      if (await envoyer('ia', id, oui)) b.setAttribute('aria-checked', oui); else erreur.textContent = "Ça n'a pas été enregistré. Réessaie.";
    });
    return elt('li', '', b);
  }));
}
// Ce qui va se passer, selon l'app choisie. Pour Gemini, le texte est copié, à coller soi-même.
function expliquer() {
  const e = equipeChoisie(), p = projetChoisi(), texte = !!idee.value.trim();
  parId('l-lancer').textContent = !e ? 'Ouvrir' : e === 'gemini' && texte ? 'Copier et ouvrir Gemini' : `Ouvrir dans ${nomIA(e)}`;
  const aide = !e ? "Aucune IA activée ne reconnaît ce projet. Tu peux noter une idée et choisir l’IA plus tard."
    : e === 'gemini' ? `${texte ? 'Colle ton texte dans Gemini avec Ctrl + V. ' : ''}Cette conversation n'apparaîtra pas ici.`
    : e === 'antigravity' && p && !projetsLanceur.get(p)?.antigravity ? `Antigravity ne connaît pas encore ${p} : choisis son dossier là-bas.`
    : !p && e === 'claude' && avecApp() && !texte ? 'Claude s’ouvre sur « Partir de zéro », sans dossier.'
    : !p && e === 'codex' && !texte ? avecApp() ? 'Une conversation indépendante s’ouvre sans dossier.' : 'Dans Codex, fais Ctrl + Alt + O pour ouvrir une conversation sans dossier.'
    : texte ? "Garder ne lance aucun agent. Si tu ouvres la conversation, le texte sera déjà écrit."
    : e === 'antigravity' ? "Antigravity s'ouvre sur son accueil." : `Une conversation vide s'ouvre${p ? ` dans ${p}` : ''} : tu écris ta demande dans ${nomIA(e)}.`;
  if (parId('l-aide').textContent !== aide) parId('l-aide').textContent = aide; // relu à voix haute seulement s'il change
  montrerBase();
}
async function copierPourGemini(texte) { try { await navigator.clipboard.writeText(texte); return true; } catch { return false; } }
function remplirIdee(note) {
  noteOuverte = note; erreurLanceur.textContent = '';
  aideDictee.textContent = avantDictee;
  parId('l-titre').textContent = note?.id ? 'Modifier l’idée' : enJeu() ? 'Nouvelle quête' : 'Nouvelle tâche';
  parId('l-garder').querySelector('span').textContent = note?.id ? 'Enregistrer' : 'Garder pour plus tard';
  idee.value = idee.defaultValue = note?.texte || '';
}
async function ouvrirLanceur(note = null) {
  if (lanceur.open && !note) return;
  const reprise = !note && brouillon;
  remplirIdee(note);
  if (reprise) idee.value = reprise.texte;
  if (!lanceur.open) lanceur.showModal();
  if (!await chargerProjets(note ? note.projet : reprise ? reprise.projet : null)) return;
  if (reprise && reprise.projet === projetChoisi()) choisirEquipe(reprise.equipe);
  if (note?.id || reprise) idee.focus();
  else choixProjet.querySelector('input:checked')?.focus(); // les flèches changent de projet, Entrée ouvre
}
const lireProjets = async () => DEMO ? { dernier: 'Projet A', ia: iaDemo, projets: [...new Set([...derniers.map(a => a.projet), 'Open Space', ...suiviProjets.keys()])].filter(p => p !== 'Hors projet').map((nom, i) => ({ nom, equipe: '', claude: true, codex: true, antigravity: !(i % 2) })) } : (await fetch('/api/projets', { signal: AbortSignal.timeout(8000) })).json();
function projetInitial(voulu, vise, d, noms) {
  if (voulu !== null) return noms.includes(voulu) ? voulu : '';
  if (vise === 'Hors projet' || vise === '' || (d.dernier === '' && d.iaSansProjet)) return '';
  return [vise, d.dernier, noms[0]].find(n => noms.includes(n)) ?? '';
}
let lectureProjets = 0;
async function chargerProjets(voulu) {
  const lecture = ++lectureProjets;
  oublierBase(); choixProjet.replaceChildren();
  filtreProjet.hidden = true; parId('l-dicter').disabled = true;
  projetsLanceur.clear(); parId('l-avec').hidden = true; parId('l-aide').textContent = '';
  parId('l-lancer').textContent = 'Ouvrir';
  for (const b of lanceur.querySelectorAll('[data-equipe]')) b.setAttribute('aria-pressed', false);
  parId('l-lancer').disabled = parId('l-garder').disabled = suiteIdee.disabled = true;
  listeIdees.replaceChildren(); parId('l-pour').textContent = ''; parId('l-nombre').textContent = '0';
  parId('l-vide').hidden = annulerIdee.hidden = true;
  actualiserIdee();
  let d;
  try { d = await lireProjets(); } catch { if (lecture === lectureProjets) erreurLanceur.textContent = "Les projets n'ont pas pu être lus. Ferme et réessaie."; return; }
  if (lecture !== lectureProjets || !lanceur.open) return;
  d.projets = classerProjets(d.projets);
  projetsLanceur = new Map(d.projets.map(p => [p.nom, p])); projetsLanceur.set('', { equipe: d.iaSansProjet });
  iaActives = d.ia.filter(x => x.active).map(x => x.id);
  for (const [p, r] of d.couleurs || []) rangs.set(p, r);
  const noms = d.projets.map(p => p.nom);
  const ajoutes = new Set(d.projets.filter(p => p.ajoute).map(p => p.nom));
  const fiche = ongletActif === 'avancement' && fichesProjets.nom;
  const vise = ongletActif === 'bureau' ? [...derniers, ...lesTaches].find(a => a.id === choisi)?.projet : undefined;
  const actif = projetInitial(voulu ?? (fiche && noms.includes(fiche) ? fiche : null), vise, d, noms);
  dessinerProjets(noms, actif, ajoutes);
  if (voulu && !projetsLanceur.has(voulu)) {
    choixProjet.querySelector('input:checked').checked = false;
    erreurLanceur.textContent = `Le projet « ${voulu} » est introuvable. Choisis un dossier.`;
  } else { choisirEquipe(noteOuverte?.projet === voulu ? noteOuverte.equipe : undefined); chercherBase(); }
  return true;
}
// Conserver la saisie au fil des changements. L’événement close peut arriver après une réouverture.
function retenirBrouillon() {
  if (noteOuverte || envoiEnCours) return;
  brouillon = idee.value.trim() ? { texte: idee.value, projet: choixProjet.querySelector('input:checked')?.value ?? brouillon?.projet ?? null, equipe: equipeChoisie() } : null;
}
idee.addEventListener('input', retenirBrouillon);
// demande : un texte à lancer à la place de la tâche ouverte, qui reste gardée.
async function valider(g, demande, continuer = false) {
  if (envoiEnCours || parId(g === 'noter' ? 'l-garder' : 'l-lancer').disabled) return;
  const note = demande ? null : noteOuverte, texte = demande || idee.value.trim();
  if (g === 'noter' && !note?.id && !texte) return;
  if (g === 'noter' && !note?.id && travailVu.file.length >= 200) { erreurLanceur.textContent = 'Les 200 places sont prises. Retire une tâche dans « À lancer » pour en garder une autre.'; return; }
  if (!texte && (continuer || idee.value || note?.texte)) { erreurLanceur.textContent = 'Écris ton idée avant de continuer.'; idee.focus(); return; }
  if (texte.length > 13000 || encodeURIComponent(texte.toWellFormed()).length >= 27000) { erreurLanceur.textContent = 'Ce texte est trop long. Répartis-le en plusieurs idées.'; idee.focus(); return; }
  if (g === 'lancer' && texte && equipeChoisie() === 'gemini' && !await copierPourGemini(texte)) { erreurLanceur.textContent = "Le texte n'a pas pu être copié. Réessaie."; return; }
  const select = !demande && g !== 'noter' && avecCopie() && corpsBase.querySelector('select');
  const projet = projetChoisi(), equipe = equipeChoisie() || '', base = select?.value ? bases[select.value] : undefined;
  let conflit = false;
  const lecture = lectureProjets;
  envoiEnCours = true; parId('l-form').inert = true;
  const ok = await envoyer(g, '', { id: note?.id, texte, projet, dossier: projetsLanceur.get(projet)?.dossier, equipe, lourd: !!note?.lourd, base }, () => { conflit = true; });
  envoiEnCours = false; parId('l-form').inert = false;
  if (!lanceur.open || lecture !== lectureProjets) return;
  if (conflit) { chercherBase(); erreurLanceur.textContent = 'Cette copie a changé entre-temps. Choisis de nouveau, ou reste sur la branche du projet.'; return; }
  if (ok && !noteOuverte) brouillon = null;
  if (ok && continuer) {
    remplirIdee(null); montrerIdees(); expliquer(); listeIdees.scrollTop = 0;
    parId('l-aide').textContent = 'Idée enregistrée dans « À lancer ». Tu peux en noter une autre.';
    idee.focus();
  } else if (ok) { noteOuverte = null; idee.value = ''; if (g === 'lancer') parRaccourci = false; lanceur.close(); } // gardée depuis une autre app, on te la rend
  else if (projet && ['claude', 'codex'].includes(equipe) && await chargerProjets(projet) && !projetsLanceur.get(projet)?.[equipe]) erreurLanceur.textContent = `Vérifie que « ${projet} » est toujours disponible dans ${nomIA(equipe)}.`;
  else erreurLanceur.textContent = g === 'lancer' ? "La conversation n'a pas pu être ouverte. Vérifie que le dossier du projet existe encore." : "Ça n'a pas été enregistré. Réessaie.";
}
parId('l-form').addEventListener('submit', e => { e.preventDefault(); valider('lancer'); });
parId('l-form').addEventListener('keydown', e => { if (e.key === 'Enter' && e.ctrlKey && !e.isComposing) { e.preventDefault(); if (!e.repeat) valider('noter', null, e.shiftKey); } });
suiteIdee.addEventListener('click', () => valider('noter', null, true));
parId('l-garder').addEventListener('click', () => valider('noter')); parId('l-fermer').addEventListener('click', () => lanceur.close());
choixProjet.addEventListener('change', () => {
  if (filtreProjet.value) {
    filtreProjet.value = ''; filtrerProjets();
    choixProjet.querySelector('input:checked')?.closest('label').scrollIntoView({ block: 'nearest' });
  } else parId('l-autres')?.actualiser();
  erreurLanceur.textContent = ''; choisirEquipe(); retenirBrouillon(); chercherBase();
});
for (const b of lanceur.querySelectorAll('[data-equipe]')) b.addEventListener('click', () => { choisirEquipe(b.dataset.equipe); retenirBrouillon(); });
for (const d of document.querySelectorAll('dialog')) { d.addEventListener('keydown', e => { if (d !== lecture || !e.ctrlKey && e.key !== 'F11') e.stopPropagation(); }); d.addEventListener('mousedown', e => { if (e.target === d && d !== accueil && d !== lecture) d.close(); }); } // les touches de la caméra ne réagissent pas à ce qu'on écrit
lanceur.addEventListener('close', () => { if (parRaccourci) window.chrome?.webview?.postMessage('fini'); parRaccourci = false; }); // l'app rend la main à la fenêtre d'avant
parId('nouvelle').addEventListener('click', () => ouvrirLanceur());
window.chrome?.webview?.addEventListener('message', e => {
  if (e.data === 'dicteeManuelle' && lanceur.open) return raccourciDictee();
  if (e.data === 'nouvelle') { parRaccourci = true; document.querySelectorAll('dialog:modal').forEach(d => { if (d !== lanceur) d.close(); }); ouvrirLanceur(); }
  else if (String(e.data).startsWith('projet ')) projetAjoute(JSON.parse(e.data.slice(7)));
  else if (String(e.data).startsWith('debloque ')) { signaler(`L'affichage s'était bloqué. Open Space est passé en « ${e.data.slice(9) === 'light' ? 'Light' : 'Geek'} » pour repartir. Ton thème d'avant est toujours dans les réglages.`); finSignal = Date.now() + 60_000; }
  else if (String(e.data).startsWith('raccourci ')) { const k = parId('nouvelle').querySelector('kbd'); k.textContent = e.data.slice(10); k.hidden = false; const r = parId('b-raccourci'); r.querySelector('kbd').textContent = e.data.slice(10); r.hidden = false; }
});

async function projetAjoute({ nom, erreur }) { // réponse du moteur au dossier choisi
  if (lanceur.open) { erreurLanceur.textContent = erreur || ''; if (nom) { await chargerProjets(nom); choixProjet.querySelector('input:checked')?.focus(); } }
  projetRegle({ nom, erreur });
  if (accueil.open) { parId('b-erreur').textContent = erreur || ''; if (nom) dessinerAccueil(); }
}

// ---------- Notes à lancer ----------
const zoneNotes = elt('section'); zoneNotes.id = 'notes';
let noteVue = null; // la note en attente qu'on a dépliée
function dessinerNotes() {
  const l = travailVu.file.map((n, i) => ({ n, i })).sort((a, b) => b.n.pret - a.n.pret || a.i - b.i).map(x => x.n), seule = SERIEUX && vueListe === 'À lancer', montres = notesToutes || seule ? l : l.slice(0, 3); zoneNotes.hidden = !l.length; if (!l.length) { zoneNotes.replaceChildren(); return; }
  const h = elt('h2', '', 'À lancer'); h.append(elt('span', '', String(l.length)));
  zoneNotes.replaceChildren(h, elt('ul', '', ...montres.map(n => { // prête : une carte. En attente : une ligne, qui se déplie d'un clic
    const ouverte = n.pret || noteVue === n.id, li = elt('li', 'note' + (n.pret ? ' prete' : ouverte ? ' ouverte' : ' ligne')), etat = n.pret ? n.lourd ? 'PC libre' : n.projet ? 'Projet libre' : 'Prête' : n.attend ? 'Attend que le PC soit libre' : 'Après ce qui est en cours';
    const b = elt('button', 'n-corps', elt('span', 'proj', n.projet || 'Sans projet'), (ouverte || SERIEUX) && elt('span', 'n-etat', etat), elt('span', 'n-texte', titreNote(n)));
    li.style.setProperty('--projet', nuance(n.projet ? teinte(n.projet) : GRIS)); b.dataset.note = n.id; b.dataset.fait = n.pret ? 'modifier' : 'voir'; b.title = n.pret ? 'Modifier' : ouverte ? '' : `${titreNote(n)}\n${etat}`; if (!n.pret) b.setAttribute('aria-expanded', ouverte);
    li.append(b); if (!ouverte) return li;
    const bouton = (fait, t) => { const x = elt('button', '', t); x.dataset.note = n.id; x.dataset.fait = fait; return x; };
    const reprise = n.equipe === '' ? bouton('modifier', 'Reprendre l’idée') : bouton('lancerNote', `${n.direct ? 'Lancer avec' : 'Ouvrir dans'} ${nomIA(n.equipe)}`);
    li.append(elt('div', 'gestes', reprise, !n.pret && n.equipe !== '' && bouton('modifier', 'Modifier'), bouton('oublierNote', 'Retirer'))); return li;
  })));
  if (l.length > 3 && !seule) { const r = l.length - 3, b = elt('button', 'plus', notesToutes ? 'Réduire' : r > 1 ? `Voir les ${r} autres` : "Voir l'autre"); b.dataset.fait = 'plus'; zoneNotes.append(b); }
}
zoneNotes.addEventListener('click', async e => {
  const b = e.target.closest('button'); if (!b) return; e.stopPropagation(); const { note: id, fait } = b.dataset, n = travailVu.file.find(n => n.id === id);
  if (fait === 'plus') { notesToutes = !notesToutes; dessinerNotes(); zoneNotes.querySelector('.plus')?.focus({ preventScroll: true }); } else if (fait === 'voir') { noteVue = noteVue === id ? null : id; dessinerNotes(); zoneNotes.querySelector(`[data-note="${id}"][data-fait=voir]`)?.focus({ preventScroll: true }); } else if (fait === 'modifier') ouvrirLanceur(n);
  else if (n && fait === 'lancerNote' && n.texte && n.equipe === 'gemini' && !await copierPourGemini(n.texte)) { signaler("Le texte n'a pas pu être copié. Réessaie."); }
  else if (n && await envoyer(fait, id)) { if (suivreDepart()) return; defaire.hidden = false; defaire.dataset.id = id; defaire.dataset.note = '1'; defaire.querySelector('span').textContent = `${fait !== 'lancerNote' ? 'Retirée' : n.texte && n.equipe === 'gemini' ? 'Copiée, à coller dans Gemini' : 'Ouverte'} : ${titreNote(n)}`; clearTimeout(minuteur); minuteur = setTimeout(() => { defaire.hidden = true; }, 8000); }
  else if (n) { signaler(fait === 'lancerNote' ? `${n.direct ? `${nomIA(n.equipe)} n'a pas pu démarrer` : "La conversation n'a pas pu s'ouvrir"}.${n.projet ? ` Vérifie que « ${n.projet} » est disponible dans ${nomIA(n.equipe)}.` : ''}` : "Ça n'a pas été enregistré. Réessaie."); }
});
function poserNotes(zone) { const u = zone.querySelector(':scope > .cours') || zone.querySelector(':scope > .urgent'); u ? u.after(zoneNotes) : zone.prepend(zoneNotes); } // juste après ce qui est en cours

// ---------- Pendant ton absence ----------
// Une ligne : combien de pannes, de questions et de tâches finies. Chaque nombre mène à la première ; les cartes concernées portent « Nouveau ».
const zoneAbsence = parId('absence'), hm = t => new Date(t).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
function dessinerAbsence(x) {
  zoneAbsence.hidden = !x; if (!x) { zoneAbsence.replaceChildren(); return; }
  const ok = elt('button', 'rond'); ok.title = "C'est lu"; ok.setAttribute('aria-label', "C'est lu"); ok.dataset.fait = 'absenceVue'; ok.innerHTML = '<svg viewBox="0 0 24 24"><path d="M7 7l10 10M17 7L7 17"/></svg>';
  const j = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(x.de).setHours(0, 0, 0, 0)) / 864e5), jour = !j ? '' : j === 1 ? 'hier, ' : new Date(x.de).toLocaleDateString('fr-FR', j < 7 ? { weekday: 'long' } : { day: 'numeric', month: 'long' }) + ', ', nombres = [['panne', 'panne'], ['question', 'question'], ['fini', 'finie']].flatMap(([etat, mot]) => {
    const l = x.lignes.filter(l => l.etat === etat); if (!l.length) return [];
    const b = elt('button', etat, `${l.length} ${mot}${l.length > 1 ? 's' : ''}`); b.dataset.id = l[0].id; b.title = l.map(l => l.nom).join('\n'); return [b];
  });
  zoneAbsence.replaceChildren(elt('p', '', `Depuis ${j < 7 ? '' : 'le '}${jour}${hm(x.de)} : `, ...nombres.flatMap((b, i) => i ? [', ', b] : [b])), ok);
}
zoneAbsence.addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; e.stopPropagation(); b.dataset.fait ? envoyer('absenceVue') : montrer(b.dataset.id); });

// ---------- Voyant Unreal et quotas ----------
// Unreal s'affiche sur la bulle de l'agent qui l'a lancé. Ici, seulement celui qu'aucun agent n'a lancé.
function dessinerEtat(d) {
  const r = [], m = d.machine || [];
  if (m.length) { const nom = t => (t.quoi + (t.projet ? ` de ${t.projet}` : '')).replace(/^./, c => c.toLowerCase()), x = elt('span', 'occupe', elt('i'), `Unreal : ${nom(m[0])}${m.length > 1 ? ` +${m.length - 1}` : ''}`); x.title = m.map(t => `${t.quoi}${t.projet ? ` de ${t.projet}` : ''}, depuis ${hm(t.t)}`).join('\n') + "\nUne seule tâche lourde à la fois : attends la fin avant d'en lancer une autre."; r.push(x); }
  parId('etat').replaceChildren(...r); parId('etat').hidden = !r.length;
}
// Une ligne par quota : la barre donne ce qu'il reste, le trait ce qu'il resterait en l'étalant jusqu'à la remise à zéro. Barre plus courte que le trait : ça part trop vite.
function dessinerQuotas(l) {
  const z = parId('quotas'); z.hidden = !l.length; if (!l.length) { z.replaceChildren(); return; }
  const jour = (t, long) => { const n = Math.round((new Date(t).setHours(0, 0, 0, 0) - new Date().setHours(0, 0, 0, 0)) / 864e5); return !n ? (long ? "aujourd'hui" : '') : n === 1 ? 'demain' : new Date(t).toLocaleDateString('fr-FR', long ? { weekday: 'long', day: 'numeric', month: 'long' } : n > 0 && n < 7 ? { weekday: 'short' } : { day: 'numeric', month: 'short' }); };
  const ia = q => nomIA(q.equipe), nom = q => (q.nom || ia(q)) + (q.minutes && q.minutes < 1440 ? ` ${Math.round(q.minutes / 60)} h` : ''), periode = q => !q.minutes ? '' : q.minutes === 10080 ? ' de la semaine' : q.minutes >= 1440 ? ` sur ${Math.round(q.minutes / 1440)} jours` : ` sur ${Math.round(q.minutes / 60)} h`;
  const lignes = l.map(q => {
    const barre = elt('i', q.temps != null ? 'rythme' : ''), vieux = q.equipe === 'claude' && Date.now() - q.t > 36e5; // Claude est relevé toutes les dix minutes ; Codex ne bouge pas tant qu'il ne répond pas
    const x = elt('p', [q.niveau, q.nom && 'modele', vieux && 'vieux'].filter(Boolean).join(' '), elt('span', '', nom(q)), barre, elt('b', '', `${q.reste} %`), elt('small', '', q.fin ? `${jour(q.fin)} ${hm(q.fin)}`.trim() : 'reparti'));
    barre.style.setProperty('--part', q.reste + '%'); if (q.temps != null) barre.style.setProperty('--temps', q.temps + '%');
    x.title = [`${ia(q)}${q.nom ? `, ${q.nom}` : ''} : il reste ${q.reste} % du quota${periode(q)}.`, q.fin ? `Il repart à zéro ${jour(q.fin, true)} à ${hm(q.fin)}.` : `Il est reparti à zéro ${jour(q.repartie, true)} à ${hm(q.repartie)}.`, q.temps != null && `Le trait marque ${q.temps} % : ce qu'il resterait avec un usage régulier.`, `Relevé ${q.equipe === 'codex' ? 'à la dernière réponse de Codex, ' : ''}${jour(q.t, true)} à ${hm(q.t)}.`].filter(Boolean).join('\n'); return x;
  });
  const alertes = l.filter(q => q.vide || !q.reste).map(q => elt('p', 'alerte ' + q.niveau, !q.reste ? `${nom(q)} : quota épuisé` : q.vide <= Date.now() ? `${nom(q)} : bientôt épuisé à ce rythme` : `${nom(q)} : épuisé ${jour(q.vide, true)} vers ${new Date(q.vide).getHours()} h à ce rythme`));
  if (enJeu()) return z.replaceChildren(...mana(l, lignes, alertes)); // en Jeu, des fioles de mana (atelier.js)
  z.replaceChildren(elt('p', 'titre', elt('span', '', 'Quotas restants'), elt('small', '', 'Repart à zéro')), ...lignes, ...alertes);
}
// Le PC entier. Au survol, qui le fait travailler le plus : un agent, ou un autre programme.
let pcDessine = '';
function dessinerPc(d) {
  const z = parId('pc'), pc = d.pc; z.hidden = !pc; if (!pc) return;
  const fort = x => Math.max(x.cpu || 0, x.gpu || 0), part = x => [x.cpu && `CPU ${x.cpu} %`, x.gpu && `GPU ${x.gpu} %`].filter(Boolean).join(', '), l = [...d.agents.filter(a => a.conso).map(a => ({ id: a.id, nom: a.nom, ...a.conso })), ...pc.autres].sort((a, b) => fort(b) - fort(a));
  const cle = JSON.stringify([pc, l]); if (cle === pcDessine) return; pcDessine = cle;
  const jauge = (nom, n) => { const b = elt('i'); b.style.setProperty('--part', n + '%'); return elt('span', nom.toLowerCase(), nom, b, elt('b', '', `${n} %`)); };
  z.replaceChildren(jauge('CPU', pc.cpu), ...(pc.gpuVu ? [jauge('GPU', pc.gpu)] : [])); z.title = l.slice(0, 6).map(x => `${x.nom} : ${part(x)}${x.id && x.quoi ? ` (${x.quoi})` : ''}`).join('\n');
}
let travailDessine = '';
function suivreTravail(d) {
  dessinerPc(d); suivreAccueil(d.accueil); // l'accueil est dans accueil.js
  travailVu = { file: d.file || [], absence: d.absence || null };
  if (lanceur.open && minuteIdees !== Math.floor(Date.now() / 60000)) {
    minuteIdees = Math.floor(Date.now() / 60000);
    for (const date of listeIdees.querySelectorAll('time[data-t]')) date.textContent = dateIdee(Number(date.dataset.t));
  }
  const cle = JSON.stringify([d.file, d.absence, d.machine, d.quotas, CLAIR]); if (cle === travailDessine) return; travailDessine = cle; // rien n'a bougé : on garde le focus et la sélection
  const f = document.activeElement, r = f?.dataset && (zoneNotes.contains(f) ? `[data-note="${f.dataset.note}"][data-fait="${f.dataset.fait}"]` : '');
  dessinerNotes(); dessinerAbsence(d.absence); dessinerEtat(d); dessinerQuotas(d.quotas || []); if (r) zoneNotes.querySelector(r)?.focus({ preventScroll: true });
}

// ---------- Démo ----------
function travailDemo(agents, taches) {
  const clairiere=new URLSearchParams(location.search).get('demo')==='clairiere';
  if (!clairiere && !noteDemo) for (const [texte, projet, equipe, lourd] of [['Ajoute un écran de pause avec le volume et la sensibilité de la souris', 'Projet A', 'claude'], ['Relis le système de sauvegarde et cherche les cas où on perd la progression', 'Projet B', 'codex'], ['', '', 'claude'], ['Compile le jeu et lance les tests Unreal', '', 'claude', true], ['', 'Projet A', 'claude']]) fileDemo.push({ id: 'note' + noteDemo++, t: Date.now(), texte, projet, equipe, lourd });
  const vus = new Set(), now = Date.now(), l = taches.filter(q => q.geste !== 'tard').slice(0, 3).map(q => ({ id: q.id, nom: q.nom, projet: q.projet, etat: q.panne ? 'panne' : q.type, texte: q.texte, lien: true }));
  return { file: fileDemo.map(n => { const p = !vus.has(n.projet); vus.add(n.projet); if (n.lourd && now % 60000 < 40000) return { ...n, pret: false, attend: true }; return { ...n, direct: !!n.texte && !!n.projet && n.equipe === 'codex', pret: !n.projet || p && !agents.some(a => a.projet === n.projet && a.etat !== 'pause') }; }), absence: clairiere || envoyer.absenceVue || !l.length ? null : { de: now - 52 * 60000, a: now - 60000, lignes: l }, machine: now % 60000 < 40000 ? [{ quoi: 'Éditeur', projet: agents[0]?.projet, t: now - 240000 }] : [], quotas: [{ equipe: 'claude', minutes: 300, reste: 72, fin: now + 2 * 36e5, temps: 40, vide: 0, niveau: '' }, { equipe: 'claude', minutes: 10080, reste: 46, fin: now + 22 * 36e5, temps: 13, vide: 0, niveau: '' }, { equipe: 'claude', nom: 'Fable', minutes: 10080, reste: 84, fin: now + 22 * 36e5, temps: 13, vide: 0, niveau: '' }, { equipe: 'codex', minutes: 10080, reste: 28, fin: now + 3.5 * 864e5, temps: 50, vide: now + 1.4 * 864e5, niveau: 'moyen' }].map(q => ({ ...q, t: now - 180000 })) };
}
