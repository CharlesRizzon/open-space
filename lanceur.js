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
    if (g === 'repondre') gestesDemo.set(id, 'vu');
    const i = fileDemo.findIndex(n => n.id === (id || valeur?.id));
    if (g === 'noter') i >= 0 ? Object.assign(fileDemo[i], valeur) : fileDemo.push({ ...valeur, id: 'note' + noteDemo++, t: Date.now() }); else if (/^(lancerNote|oublierNote)$/.test(g) || /^(lancer|demarrer)$/.test(g) && valeur.id) envoyer.retiree = fileDemo.splice(i, 1)[0]; else if (g === 'remettreNote') fileDemo.push(envoyer.retiree); else if (g === 'absenceVue') envoyer.absenceVue = true; else if (g === 'revoirAccueil') envoyer.accueil = true; else if (g === 'accueilVu') envoyer.accueil = false; else if (g === 'ia') iaDemo.find(x => x.id === id).active = valeur;
    if (g === 'demarrer' || g === 'lancerNote' && envoyer.retiree?.projet && envoyer.retiree.equipe === 'codex') suiteFil = derniers.find(a => a.etat === 'travail' && a.equipe === 'codex')?.id || '';
    recevoir(demo()); return true;
  }
  try {
    const r = await fetch('/api/tache', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id, geste: g, valeur }), signal: AbortSignal.timeout(8000) });
    if (r.status === 409 && conflit) { await conflit(await r.json()); return false; }
    recevoir(await r.json()); return r.ok;
  } catch { return false; }
}

// ---------- Nouvelle tâche ----------
const lanceur = parId('lanceur'), champ = parId('l-texte'), choixProjet = parId('l-projet'), erreurLanceur = parId('l-erreur');
let equipes = {}, iaActives = ['claude', 'codex'], demarrables = [], modesApps = {}, noteOuverte = null, parRaccourci = false, chezAntigravity = new Set(); // chezAntigravity : les projets qu'il connaît déjà ; modesApps : le mode choisi dans l'app de chacun
const equipeChoisie = () => lanceur.querySelector('[data-equipe][aria-pressed=true]')?.dataset.equipe || 'claude';
const projetChoisi = () => choixProjet.querySelector('input:checked')?.value ?? '';
// Si la branche du projet est en retard, on le dit, et on propose ses copies à jour. Rien ne bloque : sans choix, l'agent part du projet tel qu'il est.
const encartBase = parId('l-base');
let bases = [], baseN = 0, envoiEnCours = false;
function oublierBase() { baseN++; bases = []; encartBase.hidden = true; encartBase.replaceChildren(); }
async function chercherBase() {
  oublierBase(); const n = baseN, projet = projetChoisi(); if (!projet || DEMO) return;
  let r = null; try { r = await (await fetch('/api/base?projet=' + encodeURIComponent(projet), { signal: AbortSignal.timeout(15000) })).json(); } catch {}
  if (n !== baseN || !r) return;
  const { courant, copies, manque, reference, avancer } = r; bases = copies;
  encartBase.append(elt('span', '', `Ce projet est sur « ${courant.branche} », en retard de ${manque} commit${manque > 1 ? 's' : ''} sur ${reference}. L'agent partira de là${copies.length ? ', sauf si tu choisis une copie à jour' : ''}.`));
  if (avancer) {
    const b = elt('button', '', 'Mettre le projet à jour'); b.title = "Rien de ce que tu as modifié n'est écrasé";
    b.addEventListener('click', async () => { b.disabled = true; b.textContent = 'Mise à jour…'; erreurLanceur.textContent = ''; const erreur = await avancerProjet(projet); if (n !== baseN) return; if (!erreur) return chercherBase(); b.disabled = false; b.textContent = 'Mettre le projet à jour'; erreurLanceur.textContent = erreur; });
    encartBase.append(b);
  }
  if (copies.length) {
    const select = elt('select'); select.setAttribute('aria-label', 'Dossier de départ'); select.add(new Option(`Rester sur ${courant.branche}`, ''));
    copies.forEach(({ dossier, branche }, i) => { const o = new Option(`${dossier.slice(courant.dossier.length + 1)} · ${branche}`, i); o.title = dossier; select.add(o); });
    encartBase.append(select);
  }
  montrerBase();
}
const montrerBase = () => { encartBase.hidden = !encartBase.firstChild || !['claude', 'codex'].includes(equipeChoisie()); };
// Une pastille par projet, à sa couleur, du plus récent au plus ancien. Au-delà de huit, les autres attendent derrière un bouton.
const PROJETS_VUS = 8;
const avecApp = () => !!window.chrome?.webview; // le sélecteur de dossier est celui de Windows : l'app l'ouvre, un navigateur ne peut pas
function boutonAjouter(id) {
  const b = elt('button', 'ajouter', '+ Ajouter un projet'); if (id) b.id = id; b.title = 'Choisir le dossier du projet'; b.addEventListener('click', () => envoyer('choisirProjet')); return b;
}
function dessinerProjets(noms, choix, ajoutes = new Set()) {
  const pastille = (nom, i) => {
    const o = elt('input'), l = elt('label', '', o, elt('i'), elt('span', '', nom || 'Sans projet')); o.type = 'radio'; o.name = 'projet'; o.value = nom; o.checked = nom === choix;
    l.title = nom; l.hidden = i >= PROJETS_VUS && nom !== choix; l.style.setProperty('--projet', nuance(rangs.has(nom) ? teinte(nom) : GRIS));
    if (ajoutes.has(nom)) { const x = elt('button', 'retirer', '×'); x.title = "Retirer ce projet ajouté à la main. Le dossier n'est pas touché."; x.setAttribute('aria-label', `Retirer ${nom}`); x.addEventListener('click', async e => { e.preventDefault(); erreurLanceur.textContent = ''; if (await envoyer('retirerProjet', nom)) await chargerProjets(nom === projetChoisi() ? null : projetChoisi()); else erreurLanceur.textContent = "Le projet n'a pas pu être retiré. Réessaie."; }); l.append(x); }
    return l;
  };
  const l = noms.map(pastille), caches = l.filter(x => x.hidden), plus = caches.length > 0 && elt('button', '', caches.length > 1 ? `${caches.length} autres` : '1 autre');
  if (plus) { plus.id = 'l-autres'; plus.addEventListener('click', () => { for (const x of caches) x.hidden = false; plus.remove(); caches[0].querySelector('input').focus(); }); }
  choixProjet.replaceChildren(...l, ...(plus ? [plus] : []), pastille('', 0), ...(avecApp() ? [boutonAjouter('l-ajouter')] : []));
}
// Seules les IA choisies à l'accueil ou dans les réglages sont proposées, plus celle d'une note déjà écrite. S'il n'y en a qu'une, la ligne disparaît : le bouton du bas la nomme.
function choisirEquipe(e) {
  const l = [...lanceur.querySelectorAll('[data-equipe]')]; for (const b of l) { b.setAttribute('aria-pressed', b.dataset.equipe === e); b.hidden = b.dataset.equipe !== e && !iaActives.includes(b.dataset.equipe); }
  parId('l-avec').hidden = l.filter(b => !b.hidden).length < 2; expliquer();
}
const iaDuProjet = p => iaActives.includes(equipes[p]) ? equipes[p] : iaActives[0]; // la dernière utilisée dans ce projet, si elle est toujours choisie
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
// Ce qui va se passer, selon l'app choisie. Gemini ne reçoit rien d'une autre app : le texte est copié, à coller soi-même.
function expliquer() {
  const e = equipeChoisie(), p = projetChoisi(), gemini = e === 'gemini', inconnu = e === 'antigravity' && p && !chezAntigravity.has(p), direct = !!p && demarrables.includes(e); parId('l-demarrer').hidden = !direct;
  parId('l-lancer').textContent = gemini ? 'Copier et ouvrir Gemini' : `Ouvrir dans ${nomIA(e)}`;
  const aide = gemini ? "Colle ton texte dans Gemini avec Ctrl + V. Cette conversation n'apparaîtra pas ici."
    : inconnu ? `Antigravity ne connaît pas encore ${p} : choisis son dossier là-bas avant d'envoyer.`
    : champ.value.trim() ? (direct ? `Tu peux suivre ${nomIA(e)} et lui écrire ici. Fermer Open Space l’arrête.` : "Ton texte sera déjà écrit : il ne restera qu'à l'envoyer.")
    : e === 'antigravity' ? "Sans texte, Antigravity s'ouvre sur son accueil." : `Sans texte, la conversation s'ouvre vide : tu peux y dicter avec le micro de ${nomIA(e)}.`;
  parId('l-demarrer').textContent = `Démarrer ${nomIA(e)}`; parId('l-lancer').title = direct ? "Ton texte y est déjà écrit : à toi de l'envoyer. Le modèle se choisit là-bas." : 'Entrée';
  if (parId('l-aide').textContent !== aide) parId('l-aide').textContent = aide; // relu à voix haute seulement s'il change
  montrerBase();
  if (typeof montrerModeles === 'function') montrerModeles(e, direct);
  if (typeof montrerCapacites === 'function') montrerCapacites(e, direct);
}
async function copierPourGemini(texte) { try { await navigator.clipboard.writeText(texte); return true; } catch { return false; } }
const boutonLourd = parId('l-lourd'), marquerLourd = v => boutonLourd.setAttribute('aria-pressed', v), estLourd = () => boutonLourd.getAttribute('aria-pressed') === 'true';
boutonLourd.addEventListener('click', () => marquerLourd(!estLourd()));
async function ouvrirLanceur(note = null) {
  if (lanceur.open && !note) { champ.focus(); return; }
  if (note || noteOuverte) champ.value = note?.texte || ''; // sinon, un texte pas encore lancé est toujours là
  if (note || noteOuverte) marquerLourd(!!note?.lourd);
  const neuve = !!(note || noteOuverte); noteOuverte = note; erreurLanceur.textContent = ''; parId('l-titre').textContent = note ? 'Modifier la tâche' : 'Nouvelle tâche'; parId('l-garder').textContent = note ? 'Enregistrer' : 'Garder pour plus tard';
  if (!lanceur.open) lanceur.showModal(); champ.focus(); chargerModeles(note, neuve);
  await chargerProjets(note ? note.projet : null); choisirEquipe(note?.equipe || iaDuProjet(projetChoisi()));
}
const lireProjets = async () => DEMO ? { dernier: 'Projet A', ia: iaDemo, demarrables: ['codex'], modes: { codex: 'auto' }, projets: [...new Set(derniers.map(a => a.projet))].filter(p => p !== 'Hors projet').map((nom, i) => ({ nom, equipe: '', antigravity: !(i % 2) })) } : (await fetch('/api/projets', { signal: AbortSignal.timeout(8000) })).json();
// voulu : le projet à choisir ; null pour celui de l'agent choisi dans le bureau, ou le dernier utilisé
async function chargerProjets(voulu) {
  oublierBase();
  let d = { dernier: '', projets: [] };
  try { d = await lireProjets(); } catch { erreurLanceur.textContent = "Les projets n'ont pas pu être lus. Ferme et réessaie."; }
  equipes = Object.fromEntries(d.projets.map(p => [p.nom, p.equipe])); chezAntigravity = new Set(d.projets.filter(p => p.antigravity).map(p => p.nom));
  demarrables = d.demarrables || []; modesApps = d.modes || {}; if (d.ia) iaActives = d.ia.filter(x => x.active).map(x => x.id);
  for (const [p, r] of d.couleurs || []) rangs.set(p, r);
  const noms = d.projets.map(p => p.nom);
  const ajoutes = new Set(d.projets.filter(p => p.ajoute).map(p => p.nom)), vise = [...derniers, ...lesTaches].find(a => a.id === choisi)?.projet; // l'agent choisi dans le bureau donne le projet
  dessinerProjets(noms, (voulu !== null ? [voulu] : [vise, d.dernier, noms[0]]).find(n => noms.includes(n)) ?? '', ajoutes); choisirEquipe(equipeChoisie()); chercherBase();
}
async function valider(g) {
  if (envoiEnCours) return;
  const texte = champ.value.trim(); if (!texte && (g !== 'lancer' || noteOuverte)) { erreurLanceur.textContent = 'Écris d\'abord ta demande.'; champ.focus(); return; } // sans texte, une nouvelle conversation s'ouvre vide
  if (g === 'lancer' && texte && equipeChoisie() === 'gemini' && !await copierPourGemini(texte)) { erreurLanceur.textContent = "Le texte n'a pas pu être copié. Réessaie."; return; }
  const select = g !== 'noter' && !encartBase.hidden && encartBase.querySelector('select');
  const projet = projetChoisi(), equipe = equipeChoisie(), base = select?.value ? bases[select.value] : undefined;
  let conflit = false;
  envoiEnCours = true;
  const ok = await envoyer(g, '', { id: noteOuverte?.id, texte, projet, equipe, lourd: estLourd(), base, ...modeleTache() }, () => { conflit = true; });
  envoiEnCours = false;
  if (conflit) { chercherBase(); erreurLanceur.textContent = 'Cette copie a changé entre-temps. Choisis de nouveau, ou reste sur la branche du projet.'; return; }
  if (ok) { champ.value = ''; choixTache = {}; marquerLourd(false); noteOuverte = null; const ailleurs = parRaccourci; parRaccourci = g !== 'lancer' && parRaccourci; lanceur.close(); ailleurs ? suiteFil = '' : suivreDepart(); } // depuis une autre app, on te la rend : l'agent se suit au bureau
  else erreurLanceur.textContent = texte.length > 13000 ? 'Ce texte est trop long : 13 000 caractères au plus.' : g === 'demarrer' ? `${nomIA(equipeChoisie())} n'a pas pu démarrer. Vérifie que le dossier du projet existe encore.` : g === 'lancer' ? "La conversation n'a pas pu être ouverte. Vérifie que le dossier du projet existe encore." : "Ça n'a pas été enregistré. Réessaie.";
}
parId('l-form').addEventListener('submit', e => { e.preventDefault(); valider(principal()); });
const principal = () => parId('l-demarrer').hidden ? 'lancer' : 'demarrer'; // celui d'Entrée
parId('l-lancer').addEventListener('click', () => valider('lancer')); parId('l-garder').addEventListener('click', () => valider('noter')); parId('l-demarrer').addEventListener('click', () => valider('demarrer')); parId('l-fermer').addEventListener('click', () => lanceur.close());
champ.addEventListener('keydown', e => { if (e.key !== 'Enter' || e.shiftKey || e.isComposing) return; e.preventDefault(); valider(e.ctrlKey ? 'noter' : principal()); });
champ.addEventListener('input', expliquer);
parId('l-saisie').addEventListener('click', e => { if (e.target === e.currentTarget) champ.focus(); }); // le vide à côté de « Dicter » fait partie du champ
choixProjet.addEventListener('change', () => { chercherBase(); const e = equipes[projetChoisi()]; iaActives.includes(e) ? choisirEquipe(e) : expliquer(); });
for (const b of lanceur.querySelectorAll('[data-equipe]')) b.addEventListener('click', () => choisirEquipe(b.dataset.equipe));
for (const d of document.querySelectorAll('dialog')) { d.addEventListener('keydown', e => { if (d !== lecture || !e.ctrlKey && e.key !== 'F11') e.stopPropagation(); }); d.addEventListener('mousedown', e => { if (e.target === d && d !== accueil && d !== lecture) d.close(); }); } // les touches de la caméra ne réagissent pas à ce qu'on écrit
lanceur.addEventListener('close', () => { if (parRaccourci) window.chrome?.webview?.postMessage('fini'); parRaccourci = false; }); // l'app rend la main à la fenêtre d'avant
parId('nouvelle').addEventListener('click', () => ouvrirLanceur());
window.chrome?.webview?.addEventListener('message', e => {
  if (e.data === 'nouvelle') { parRaccourci = true; document.querySelectorAll('dialog:modal').forEach(d => { if (d !== lanceur) d.close(); }); ouvrirLanceur(); }
  else if (String(e.data).startsWith('projet ')) projetAjoute(JSON.parse(e.data.slice(7)));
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
  const l = travailVu.file.map((n, i) => ({ n, i })).sort((a, b) => b.n.pret - a.n.pret || a.i - b.i).map(x => x.n), montres = notesToutes ? l : l.slice(0, 3); zoneNotes.hidden = !l.length; if (!l.length) { zoneNotes.replaceChildren(); return; }
  const h = elt('h2', '', 'À lancer'); h.append(elt('span', '', String(l.length)));
  zoneNotes.replaceChildren(h, elt('ul', '', ...montres.map(n => { // prête : une carte. En attente : une ligne, qui se déplie d'un clic
    const ouverte = n.pret || noteVue === n.id, li = elt('li', 'note' + (n.pret ? ' prete' : ouverte ? ' ouverte' : ' ligne')), etat = n.pret ? n.lourd ? 'PC libre' : n.projet ? 'Projet libre' : 'Prête' : n.attend ? 'Attend que le PC soit libre' : 'Après ce qui est en cours';
    const b = elt('button', 'n-corps', elt('span', 'proj', n.projet || 'Sans projet'), ouverte && elt('span', 'n-etat', etat), elt('span', 'n-texte', n.texte));
    li.style.setProperty('--projet', nuance(n.projet ? teinte(n.projet) : GRIS)); b.dataset.note = n.id; b.dataset.fait = n.pret ? 'modifier' : 'voir'; b.title = n.pret ? 'Modifier' : ouverte ? '' : `${n.texte}\n${etat}`; if (!n.pret) b.setAttribute('aria-expanded', ouverte);
    li.append(b); if (!ouverte) return li;
    const bouton = (fait, t) => { const x = elt('button', '', t); x.dataset.note = n.id; x.dataset.fait = fait; return x; };
    li.append(elt('div', 'gestes', bouton('lancerNote', `${n.direct ? 'Lancer avec' : 'Ouvrir dans'} ${nomIA(n.equipe)}`), !n.pret && bouton('modifier', 'Modifier'), bouton('oublierNote', 'Retirer'))); return li;
  })));
  if (l.length > 3) { const r = l.length - 3, b = elt('button', 'plus', notesToutes ? 'Réduire' : r > 1 ? `Voir les ${r} autres` : "Voir l'autre"); b.dataset.fait = 'plus'; zoneNotes.append(b); }
}
zoneNotes.addEventListener('click', async e => {
  const b = e.target.closest('button'); if (!b) return; e.stopPropagation(); const { note: id, fait } = b.dataset, n = travailVu.file.find(n => n.id === id);
  if (fait === 'plus') { notesToutes = !notesToutes; dessinerNotes(); zoneNotes.querySelector('.plus')?.focus({ preventScroll: true }); } else if (fait === 'voir') { noteVue = noteVue === id ? null : id; dessinerNotes(); zoneNotes.querySelector(`[data-note="${id}"][data-fait=voir]`)?.focus({ preventScroll: true }); } else if (fait === 'modifier') ouvrirLanceur(n);
  else if (n && fait === 'lancerNote' && n.equipe === 'gemini' && !await copierPourGemini(n.texte)) { signaler("Le texte n'a pas pu être copié. Réessaie."); }
  else if (n && await envoyer(fait, id)) { if (suivreDepart()) return; defaire.hidden = false; defaire.dataset.id = id; defaire.dataset.note = '1'; defaire.querySelector('span').textContent = `${fait !== 'lancerNote' ? 'Retirée' : n.equipe === 'gemini' ? 'Copiée, à coller dans Gemini' : 'Ouverte'} : ${n.texte}`; clearTimeout(minuteur); minuteur = setTimeout(() => { defaire.hidden = true; }, 8000); }
  else if (n) { signaler(fait === 'lancerNote' ? `${n.direct ? `${nomIA(n.equipe)} n'a pas pu démarrer` : "La conversation n'a pas pu s'ouvrir"}. Vérifie que le dossier de ${n.projet} existe encore.` : "Ça n'a pas été enregistré. Réessaie."); }
});
function poserNotes(zone) { const u = zone.querySelector(':scope > .cours') || zone.querySelector(':scope > .urgent') || zone.querySelector(':scope > .en-tete'); u ? u.after(zoneNotes) : zone.prepend(zoneNotes); } // juste après ce qui est en cours

// ---------- Pendant ton absence ----------
// Une ligne : combien de pannes, de questions et de tâches finies. Chaque nombre mène à la première ; les cartes concernées portent « Nouveau ».
const zoneAbsence = parId('absence'), hm = t => new Date(t).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
function dessinerAbsence(x) {
  zoneAbsence.hidden = !x; if (!x) { zoneAbsence.replaceChildren(); return; }
  const ok = elt('button', 'rond'); ok.title = "C'est lu"; ok.setAttribute('aria-label', "C'est lu"); ok.dataset.fait = 'absenceVue'; ok.innerHTML = '<svg viewBox="0 0 24 24"><path d="M7 7l10 10M17 7L7 17"/></svg>';
  const veille = new Date(x.de).toDateString() !== new Date().toDateString(), nombres = [['panne', 'panne'], ['question', 'question'], ['fini', 'finie']].flatMap(([etat, mot]) => {
    const l = x.lignes.filter(l => l.etat === etat); if (!l.length) return [];
    const b = elt('button', etat, `${l.length} ${mot}${l.length > 1 ? 's' : ''}`); b.dataset.id = l[0].id; b.title = l.map(l => l.nom).join('\n'); return [b];
  });
  zoneAbsence.replaceChildren(elt('p', '', `Depuis ${veille ? 'hier, ' : ''}${hm(x.de)} : `, ...nombres.flatMap((b, i) => i ? [', ', b] : [b])), ok);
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
  const cle = JSON.stringify([d.file, d.absence, d.machine, d.quotas, CLAIR]); if (cle === travailDessine) return; travailDessine = cle; // rien n'a bougé : on garde le focus et la sélection
  const f = document.activeElement, r = f?.dataset && (zoneNotes.contains(f) ? `[data-note="${f.dataset.note}"][data-fait="${f.dataset.fait}"]` : '');
  dessinerNotes(); dessinerAbsence(d.absence); dessinerEtat(d); dessinerQuotas(d.quotas || []); if (r) zoneNotes.querySelector(r)?.focus({ preventScroll: true });
}

// ---------- Démo ----------
function travailDemo(agents, taches) {
  if (!noteDemo) for (const [texte, projet, equipe, lourd] of [['Ajoute un écran de pause avec le volume et la sensibilité de la souris', 'Projet A', 'claude'], ['Relis le système de sauvegarde et cherche les cas où on perd la progression', 'Projet B', 'codex'], ['Compare trois idées de nom pour le jeu', '', 'claude'], ['Compile le jeu et lance les tests Unreal', '', 'claude', true], ['Range les sons par catégorie', 'Projet A', 'claude']]) fileDemo.push({ id: 'note' + noteDemo++, t: Date.now(), texte, projet, equipe, lourd });
  const vus = new Set(), now = Date.now(), l = taches.filter(q => q.geste !== 'tard').slice(0, 3).map(q => ({ id: q.id, nom: q.nom, projet: q.projet, etat: q.panne ? 'panne' : q.type, texte: q.texte, lien: true }));
  return { file: fileDemo.map(n => { const p = !vus.has(n.projet); vus.add(n.projet); if (n.lourd && now % 60000 < 40000) return { ...n, pret: false, attend: true }; return { ...n, direct: !!n.projet && n.equipe === 'codex', pret: !n.projet || p && !agents.some(a => a.projet === n.projet && a.etat !== 'pause') }; }), absence: envoyer.absenceVue || !l.length ? null : { de: now - 52 * 60000, a: now - 60000, lignes: l }, machine: now % 60000 < 40000 ? [{ quoi: 'Éditeur', projet: agents[0]?.projet, t: now - 240000 }] : [], quotas: [{ equipe: 'claude', minutes: 300, reste: 72, fin: now + 2 * 36e5, temps: 40, vide: 0, niveau: '' }, { equipe: 'claude', minutes: 10080, reste: 46, fin: now + 22 * 36e5, temps: 13, vide: 0, niveau: '' }, { equipe: 'claude', nom: 'Fable', minutes: 10080, reste: 84, fin: now + 22 * 36e5, temps: 13, vide: 0, niveau: '' }, { equipe: 'codex', minutes: 10080, reste: 28, fin: now + 3.5 * 864e5, temps: 50, vide: now + 1.4 * 864e5, niveau: 'moyen' }].map(q => ({ ...q, t: now - 180000 })) };
}
