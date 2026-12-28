'use strict';
// « Suivre » : la conversation d'un agent en direct, dans une fenêtre qui flotte (lire.js). Ta demande, où il en est et son dernier message ; le reste est replié. Tes accords et tes messages partent d'ici.
// Un agent lancé d'ici se suit mot à mot, et on peut lui écrire pendant qu'il travaille. Les autres se suivent par leur journal ; Codex reçoit aussi ton message (repondre.js) ; Claude et Antigravity se pilotent dans leur app. Son moteur : moteur/src/fil.rs.
let filConnu = null, filDe = '', filVu = null, filN = 0, filEchos = [], filGestes = '', suiteFil = ''; // filDe : la conversation suivie, ou rien ; filConnu : { nom, projet, t, ouvrable } si elle est finie et déjà rangée ; filEchos : tes messages pas encore dans son journal ; suiteFil : l'agent qui vient de partir
const filNoeuds = new Map(), filTete = elt('p', 'i-note'), filPlus = elt('button', 'f-plus'), filListe = elt('div', 'f-fil'), filFin = elt('div', 'f-fin'); let filFinVue = '', filTout = false; // filNoeuds : clé -> { vu, x }, pour ne redessiner que ce qui change ; filTout : les échanges d'avant sont montrés

// Les droits du lancement réel. Ceux d'un agent lancé ailleurs se règlent là-bas.
function droitsAgent(equipe, mode, ici, ecoute) {
  if (!ici) return [`Lancé dans ${nomIA(equipe)}`, 'Ses outils et ses accords se règlent là-bas.' + (equipe === 'codex' ? ' Tes messages, eux, partent d’ici.' : '')];
  const acces = { 'workspace-write': 'Écriture dans le projet', 'read-only': 'Lecture seule', auto: 'Autorisations automatiques', 'danger-full-access': 'Accès complet' };
  const titre = [acces[mode] || 'Mode inconnu', ecoute && 'Message possible'].filter(Boolean).join(' · ');
  const accords = { auto: ' Les autorisations se décident sans toi, comme dans son app.', 'danger-full-access': ' Rien ne t’est demandé.' };
  return [titre, 'Commandes et fichiers selon les droits Windows. Serveurs MCP, extensions et pilotage du navigateur et du PC désactivés dans Open Space.' + (accords[mode] || ' Les demandes d’autorisation apparaissent ici.')];
}
function montrerCapacites(e, direct) {
  const d = parId('l-droits');
  d.hidden = !['codex', 'claude'].includes(e);
  if (d.hidden) return;
  const [titre, texte] = droitsAgent(e, modesApps[e], direct);
  d.querySelector('summary').textContent = direct ? 'Démarrer ici · ' + titre : 'Ouvrir dans ' + nomIA(e);
  d.querySelector('p').textContent = direct ? texte : 'Les outils et les accords dépendent de l’application choisie. Ensuite, tu peux le suivre' + (e === 'codex' ? ' et lui écrire' : '') + ' d’ici.';
}
function ligneFil(e) {
  if (e.k === 'moi') return e.texte.length > 320 || e.texte.split('\n').length > 5 ? elt('details', 'f-moi', elt('summary', '', elt('span', '', e.texte))) : elt('div', 'f-moi', e.texte); // longue : un clic la déplie
  if (e.k === 'dit') return elt('div', 'f-dit' + (e.etat === 'rate' ? ' rate' : ''), ...miseEnForme(e.texte));
  const etat = e.refus || { cours: 'en cours', rate: 'raté' }[e.etat], tete = [elt('span', '', e.texte), etat && elt('small', '', etat)], k = 'f-fait ' + (e.etat || '');
  return e.detail && e.detail !== e.texte ? elt('details', k, elt('summary', '', ...tete), elt('pre', '', e.detail)) : elt('p', k, ...tete);
}
// ---------- Le tri : ce qui compte, et le reste replié ----------
// Un échange : ta demande, et tout ce que l'agent en a fait. Un message écrit pendant qu'il travaille complète la demande, il n'en commence pas une autre.
function echangesFil(entrees) {
  const r = []; let avant = null;
  for (const e of entrees) {
    if (!avant || e.k === 'moi' && avant.k !== 'moi' && !(avant.k === 'fait' && avant.genre !== 'pause')) r.push({ moi: [], suite: [] });
    r.at(-1)[e.k === 'moi' ? 'moi' : 'suite'].push(e); avant = e;
  }
  return r;
}
// dernier : son dernier message, sauf s'il en écrit un autre (vif) ; gestes : ce qu'il fait maintenant ; travail : tout le reste.
function trierEchange({ suite }, actif, vif) {
  const dernier = vif ? null : suite.findLast(e => e.k === 'dit') || null, faits = suite.filter(e => e.k === 'fait'), cours = faits.filter(e => e.etat === 'cours').slice(-3), fin = suite.at(-1);
  const gestes = actif ? cours.length ? cours : !vif && fin?.k === 'fait' ? [fin] : [] : fin?.genre === 'pause' ? [fin] : [];
  return { dernier, gestes, travail: suite.filter(e => e !== dernier && !gestes.includes(e)) };
}
function bilanTravail({ moi, suite }, jusque, coupe) { // « 12 min · 3 fichiers modifiés · 8 commandes » ; coupe : le début de l'échange manque
  const faits = suite.filter(e => e.k === 'fait' && e.genre !== 'pause'), de = (moi[0] || suite[0])?.t, a = jusque || suite.at(-1)?.t, compte = (n, un, des) => n && `${n} ${n > 1 ? des : un}`;
  const fichiers = new Set(faits.filter(e => e.genre === 'code' && !e.etat).flatMap(e => e.texte.replace(/^Écrit /, '').split(', '))).size, commandes = faits.filter(e => e.genre === 'terminal').length;
  const l = [de && a - de >= 60000 && passe(a - de), compte(fichiers, 'fichier modifié', 'fichiers modifiés'), compte(commandes, 'commande', 'commandes'), !fichiers && !commandes && compte(faits.length, 'action', 'actions')].filter(Boolean);
  return { texte: (coupe && l.length ? 'plus de ' : '') + l.join(' · '), refus: compte(faits.filter(e => e.refus).length, 'refus', 'refus') };
}
function poserFil(zone, l) { // l : [clé, ce qui se voit, comment le dessiner]. Un élément inchangé reste en place, et un détail déplié ou replié le reste.
  const xs = l.map(([cle, vu, faire]) => { const d = filNoeuds.get(cle); if (d?.vu === vu) return d.x; const x = faire(); if (d && 'open' in d.x) x.open = d.x.open; filNoeuds.set(cle, { vu, x }); return x; });
  xs.forEach((x, i) => { if (zone.children[i] !== x) zone.insertBefore(x, zone.children[i] || null); }); while (zone.children.length > xs.length) zone.lastChild.remove();
}
function poserTravail(cle, lignes, { texte, refus }) {
  let d = filNoeuds.get(cle)?.x;
  if (!d) { d = elt('details', 'f-travail', elt('summary', '', elt('b', '', 'Son travail'), elt('span'), elt('em')), elt('div', 'f-fil')); d.addEventListener('toggle', () => { if (d.open) poserFil(d.lastChild, d.lignes); }); filNoeuds.set(cle, { vu: '', x: d }); }
  const [, t, r] = d.firstChild.children; if (t.textContent !== texte) t.textContent = texte; if (r.textContent !== (refus || '')) r.textContent = refus || '';
  d.lignes = lignes; if (d.open) poserFil(d.lastChild, lignes); return [cle, '', () => d];
}
function poserEtapes(cle, av) { // la barre et toute la liste, qu'un clic replie
  const n = av.etapes.findIndex(e => e.etat === 'cours'), titre = av.etapes[n]?.titre;
  return [cle, JSON.stringify(av), () => { const j = elt('i'); j.style.setProperty('--part', av.pct + '%'); const x = elt('details', 'f-etapes', elt('summary', '', elt('b', '', titre ? `Étape ${n + 1} sur ${av.total}` : `${av.fait} étapes sur ${av.total}`), elt('span', '', titre), j), etapes(av)); x.open = true; return x; }];
}
function dessinerEchanges(f, actif, av) {
  const l = echangesFil(f.entrees), montres = filTout ? l : l.slice(-1), vues = new Map(), n = l.length - 1;
  const cles = new Map(f.entrees.map(e => { const c = `${e.k}|${e.t}|${e.texte}`, i = vues.get(c) || 0; vues.set(c, i + 1); return [e, `${c}|${i}`]; })), ligne = e => [cles.get(e), JSON.stringify(e), () => ligneFil(e)];
  filPlus.hidden = !n; filPlus.textContent = filTout ? 'Cacher les échanges précédents' : n > 1 ? `Voir les ${n} échanges précédents` : "Voir l'échange précédent"; filPlus.setAttribute('aria-expanded', filTout);
  filTete.hidden = !f.avant || montres.length < l.length; filTete.textContent = 'Le début est dans son app.';
  poserFil(filListe, montres.flatMap(x => {
    const vivant = actif && x === l.at(-1), { dernier, gestes, travail } = trierEchange(x, vivant, vivant && f.vif), cle = cles.get(x.moi[0] || x.suite[0]);
    return [...x.moi.map(ligne), ...(vivant && av?.etapes?.length ? [poserEtapes('etapes', av)] : []), ...(travail.length ? [poserTravail('travail|' + cle, travail.map(ligne), bilanTravail(x, vivant && heure(), f.avant && x === l[0]))] : []), ...[dernier, ...gestes].filter(Boolean).map(ligne)];
  }));
  return l.length ? trierEchange(l.at(-1), actif, f.vif) : { gestes: [] };
}
filPlus.addEventListener('click', () => { filTout = !filTout; if (filVu) dessinerFil(); });
function dessinerFil() {
  const posees = filVu.accord ? filVu.accord.questions : !filEchos.length && filVu.questions, cle = filVu.accord?.cle;
  const f = filVu, q = lesTaches.find(q => q.id === filDe), a = derniers.find(a => a.id === filDe), bas = lectureCorps.scrollHeight - lectureCorps.scrollTop - lectureCorps.clientHeight < 60, actif = f.ici || a && a.etat !== 'pause';
  const dits = f.entrees.filter(e => e.k === 'moi').slice(-8).map(e => e.texte.trim()); filEchos = filEchos.filter(t => !dits.includes(t) && !f.garde?.includes(t));
  const ecrivait = !!filFin.querySelector('.vif'), vue = dessinerEchanges(f, actif, a?.avancement);
  parId('i-info').replaceChildren(elt('span', 'proj', a?.projet || q?.projet || filConnu?.projet || ''), ` · ${nomIA(filDe.split(':')[0])} · ${f.accord?.questions ? 'Te pose une question' : f.accord ? 'Attend ton accord' : actif ? a?.etat === 'travail' && vue.gestes.length ? 'Au travail' : a?.action || 'Démarre' : q ? `${q.verification ? 'Vérification bloquée' : q.panne ? panneDe(q) : q.type === 'question' ? 'Te demande' : q.attente ? 'En attente' : 'Fini'} · ${passe(heure() - q.t)}` : filConnu ? `Fini · ${passe(heure() - filConnu.t)}` : 'En pause'}`);
  if (a?.nom || q?.nom) parId('i-titre').textContent = a?.nom || q.nom;
  const d = parId('i-droits'), [titre, texte] = droitsAgent(filDe.split(':')[0], f.mode, f.ici, f.ecoute);
  d.hidden = !actif;
  d.querySelector('summary').textContent = titre;
  d.querySelector('p').textContent = texte;
  const attente = [...new Set([f.attente, ...filEchos].filter(Boolean))], fin = JSON.stringify([f.vif, attente, f.garde, cle, posees, !actif && q?.panne && q.texte, !f.entrees.length && !attente.length && !f.garde && !f.vif]);
  if (fin !== filFinVue) {
    filFinVue = fin; if (cartes && !(posees && cartes.marque === marqueCartes(posees, cle))) quitterCartes(); filFin.replaceChildren(...(f.vif ? [elt('div', 'f-dit vif', ...miseEnForme(f.vif))] : []), ...attente.map(t => elt('div', 'f-moi attente', t)), ...(f.garde ? [elt('div', 'f-moi attente garde', f.garde), elt('div', 'f-garde', 'Partira quand il aura fini', boutonReprendre())] : []), ...(posees ? [poserCartes(posees, cle)] : f.accord ? [elt('p', 'i-accord', f.accord.titre), elt('pre', '', f.accord.detail)] : []), ...(!actif && q?.panne ? [elt('p', 'f-panne', q.texte)] : []), ...(!f.entrees.length && !attente.length && !f.garde && !f.vif ? [elt('p', 'i-note', 'Rien à montrer pour le moment.')] : [])); if (posees) montrerCarte(cartes.n);
  }
  if (bas && !cartes) { // on suit la fin ; un long message arrivé d'un coup se lit depuis son début
    lectureCorps.scrollTop = lectureCorps.scrollHeight; const x = filListe.querySelector(':scope>.f-dit:last-of-type'); if (x && !f.vif && !ecrivait && !attente.length && !f.garde) lectureCorps.scrollTop += Math.min(0, x.getBoundingClientRect().top - lectureCorps.getBoundingClientRect().top - 12);
  }
  if (!actif && q?.panne && !champReponse.value && (q.brouillon || filEchos.length)) { champReponse.value = q.brouillon || filEchos.join('\n\n'); filEchos = []; } // pas parti : ton texte revient dans le champ
  const g = JSON.stringify(gestesFil(q)); if (g !== filGestes) { filGestes = g; dessinerGestes(); } suivreReponse();
}
function boutonReprendre() { // le message n'est pas encore parti : il revient dans le champ
  const b = elt('button', '', 'Reprendre'), id = filDe, texte = filVu.garde;
  b.addEventListener('click', async () => { if (!await envoyer('reprendreMessage', id)) { erreurReponse.textContent = 'Ton message vient de partir.'; return; } if (filDe !== id) return; delete filVu.garde; champReponse.value = [texte, champReponse.value.trim()].filter(Boolean).join('\n\n'); dessinerFil(); champReponse.focus(); });
  return b;
}
function gestesFil(q) { // les boutons sous le fil
  const a = derniers.find(a => a.id === filDe), arret = (filVu?.ici || a?.arretable) && ['arreter', 'Arrêter'];
  if (filVu?.accord?.questions) return [arret].filter(Boolean); if (filVu?.accord) return [['accepter', 'Accepter', filVu.accord.cle], ['refuser', 'Refuser', filVu.accord.cle], arret].filter(Boolean);
  if (filVu?.ici) return [arret]; if (q) return gestesDe(q).filter(([g]) => g !== 'repondre'); return [a?.ouvrable ? ['ouvrir', motOuvrir(a.equipe)] : !a && filConnu?.ouvrable && ['ouvrirTrouve', motOuvrir(filConnu.equipe)], arret].filter(Boolean);
}
async function suivreAgent(id, connu = null) {
  id = ligneDe(id, derniers); if (lecture.open && filDe === id) { (zoneReponse.hidden ? lectureCorps : champReponse).focus({ preventScroll: true }); return; } // déjà à l'écran
  const a = derniers.find(a => a.id === id), q = lesTaches.find(q => q.id === id), n = ++filN;
  filDe = lue = id; filConnu = connu; filVu = null; filEchos = []; filGestes = filFinVue = ''; filNoeuds.clear(); filTout = false; filPlus.hidden = true; filListe.replaceChildren(); filFin.replaceChildren(); lectureTard = false; filTete.hidden = false; filTete.textContent = 'Lecture…'; parId('i-droits').hidden = true;
  lecture.style.setProperty('--projet', nuance(teinte((a || q || connu)?.projet || ''))); parId('i-titre').textContent = (a || q || connu)?.nom || 'Nouvel agent'; parId('i-info').textContent = ''; lectureCorps.replaceChildren(filPlus, filTete, filListe, filFin); lectureGestes.hidden = true;
  montrerLecture(); poserReponse(id); let premier = true, rates = 0;
  while (n === filN && lecture.open) {
    let r; try { const x = DEMO ? null : await fetch('/api/fil?id=' + encodeURIComponent(filDe), { signal: AbortSignal.timeout(15000) }); r = DEMO ? filDemo(filDe) : x.ok ? await x.json() : null; } catch { r = null; }
    if (n !== filN || !lecture.open) return;
    if (r) {
      const finit = filVu?.ici && !r.ici; rates = 0; if (r.id !== filDe) filDe = lue = reponseA = r.id; // Codex vient de choisir son numéro
      filVu = r; dessinerFil(); if (premier) { const a = derniers.find(a => a.id === filDe); lectureCorps.scrollTop = r.ici || a && a.etat !== 'pause' ? lectureCorps.scrollHeight : 0; /* fini : sa réponse se lit depuis le début */ if (cartes) voirCartes(); if (document.activeElement !== champReponse) (zoneReponse.hidden ? lectureCorps : champReponse).focus({ preventScroll: true }); } premier = false;
      if (finit && !DEMO) fetch('/api/agents').then(r => r.json()).then(recevoir).catch(() => {}); // sa carte arrive sans attendre le prochain relevé
    } else if (premier && ++rates > 2) { filTete.textContent = "Cette conversation n'a pas pu être lue. Ouvre-la dans son app."; dessinerGestes(); }
    await new Promise(r => setTimeout(r, document.hidden ? 4000 : filVu?.ici || derniers.find(a => a.id === filDe)?.etat === 'travail' ? 600 : 2000));
  }
}
const quitterFil = () => { filN++; filDe = ''; filVu = null; };
function envoyeDuFil(texte) { filEchos.push(texte); if (filVu) dessinerFil(); lectureCorps.scrollTop = lectureCorps.scrollHeight; }
// Après un départ d'ici, sa conversation s'ouvre. Vrai si un agent est bien parti.
function suivreDepart() { const id = suiteFil; suiteFil = ''; if (id) suivreAgent(id); return !!id; }

// ---------- Démo ----------
const questionsDemo = [{ titre: 'Version', question: 'Quelle version du menu je garde ?', plusieurs: false, choix: [{ nom: 'A, en plein écran', detail: 'Le jeu est caché. Plus lisible à la manette.' }, { nom: 'B, sur le côté', detail: 'Le jeu reste visible, assombri.', apercu: '┌──────┬───────────────┐\n│ Menu │      jeu      │\n└──────┴───────────────┘' }] }, { titre: 'Touches', question: 'Quelles touches ouvrent le menu ?', plusieurs: true, choix: [{ nom: 'Échap' }, { nom: 'P' }, { nom: 'Start', detail: 'Sur la manette.' }] }];
let filDemoT = 0;
function filDemo(id) {
  const a = derniers.find(a => a.id === id), pose = lesTaches.some(q => q.id === id && q.texte === questionsDemo[0].question), actif = !pose && !!a && a.etat !== 'pause', ici = actif && a.equipe === 'codex'; filDemoT ||= Date.now(); const mots = 'Le menu de pause répond au clavier. Je vérifie maintenant la **manette**, puis je relance les essais.'.split(' '), n = Math.floor((Date.now() - filDemoT) / 220) % (mots.length + 12);
  const t = filDemoT - 14 * 60000, l = [
    { k: 'moi', texte: 'Où sont les menus dans le code ?' }, { k: 'fait', genre: 'lit', texte: 'Fouille dans les fichiers', detail: '', etat: '' }, { k: 'dit', texte: 'Dans `src/menu.js`. Chaque écran y a sa fonction.' },
    { k: 'moi', texte: 'Ajoute un menu de pause, avec la manette et le clavier. Garde la musique pendant la pause.' }, { k: 'dit', texte: 'Je regarde comment les menus sont faits aujourd\'hui.' },
    { k: 'fait', genre: 'lit', texte: 'Lit menu.js', detail: 'C:\\Projets\\jeu\\src\\menu.js', etat: '' }, { k: 'fait', genre: 'code', texte: 'Écrit pause.js', detail: 'C:\\Projets\\jeu\\src\\pause.js\n\n- const pause = false;\n+ let pause = false;\n+ function basculer() { pause = !pause; musique.volume = pause ? 0.4 : 1; }', etat: '' },
    { k: 'fait', genre: 'terminal', texte: 'Lance les essais du menu', detail: 'npm test -- menu', etat: 'rate' }, { k: 'moi', texte: 'Pense aussi au bouton Start' }, { k: 'dit', texte: 'Un essai échoue : `Échap` était déjà pris par la carte. Je corrige.' },
    { k: 'fait', genre: 'code', texte: 'Écrit carte.js', detail: 'C:\\Projets\\jeu\\src\\carte.js', etat: '' }, { k: 'fait', genre: 'terminal', texte: 'Relance les essais', detail: 'npm test', etat: actif ? 'cours' : '' },
    ...(actif ? [] : [{ k: 'dit', texte: 'Le menu de pause est prêt. `Échap` et *Start* l\'ouvrent, et la musique continue plus bas.\n\nÀ essayer : la manette, qui n\'était pas branchée.' }])];
  return { id, avant: false, ...(pose && { questions: questionsDemo }), ici, ecoute: ici, vif: ici ? mots.slice(0, n).join(' ') : '', entrees: l.map((e, i) => ({ ...e, t: t + i * 60000 })) };
}
