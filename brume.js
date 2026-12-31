'use strict';
// Thèmes « Brume » et « Brume Dark » du mode Sérieux : les mêmes listes et les mêmes gestes, rangés en trois temps. À toi de jouer, ce qui avance sans toi, ce qui est à vérifier.
// Une demande s'ouvre en plein écran, et la suivante arrive dès qu'elle est traitée. Tout autre agent s'ouvre dans un volet à droite.
// Chargé après serieux.js, qui appelle rangerBrume à chaque dessin des vues. Les couleurs et la mise en page sont dans brume.css.
const enBrume = () => document.documentElement.dataset.ton?.startsWith('brume');
const MILIEU = { 'En cours': n => n ? [n > 1 ? 'avancent' : 'avance', 'sans toi'] : ['agent', 'au travail'], 'À lancer': () => ['à', 'lancer'], 'En attente': () => ['en', 'attente'], 'Plus tard': () => ['pour', 'plus tard'], 'En pause': () => ['en', 'pause'] };
const milieuBrume = () => Object.hasOwn(MILIEU, vueListe) ? vueListe : 'En cours'; // la liste montrée au centre
function blocBrume(cle, nom) {
  const nombre = elt('strong'), mots = elt('span'), corps = elt('div', 'br-corps'), zone = elt('div', 'br-bloc br-' + cle, elt('div', 'br-tete', nombre, mots), corps); zone.setAttribute('role', 'group'); zone.setAttribute('aria-label', nom);
  const b = { zone, corps, haut: 0, titrer: (n, l) => { nombre.textContent = n; mots.replaceChildren(l[0], elt('br'), l[1]); } }; corps.addEventListener('scroll', () => { b.haut = corps.scrollTop; }); return b;
}
const blocsBrume = { appel: blocBrume('appel', 'À toi de jouer'), cours: blocBrume('cours', 'Sans toi'), fini: blocBrume('fini', 'À vérifier') };
const suiteBrume = elt('aside'); suiteBrume.id = 'br-suite'; suiteBrume.setAttribute('aria-label', 'Les autres demandes'); parId('lire').prepend(suiteBrume);
let pleinBrume = '', fileBrume = [], suiteVue = '', centreVu = ''; // la demande en plein écran, et l'ordre des demandes à ce moment-là

function rangerBrume(listes) {
  const zone = parId('listes'); if (!enBrume()) { pleinBrume = suiteVue = ''; lecture.classList.remove('br-plein'); return; }
  const lignes = t => listes.find(l => l[0] === t) || [t, []], [, urgents] = lignes('À traiter'), [, faits, , nFaits = 0, aVerifier = 0] = lignes('Terminé'), milieu = milieuBrume(), nMilieu = milieu === 'À lancer' ? travailVu.file.length : nombreDe(lignes(milieu));
  const { appel, cours, fini } = blocsBrume, neuves = [...zone.children].filter(s => s.tagName === 'SECTION');
  if (neuves.length || cours.zone.parentNode !== zone) { // les listes viennent d'être redessinées
    const ranges = { appel: [], cours: [], fini: [] }; for (const s of neuves) ranges[s.dataset.liste === 'À traiter' ? 'appel' : s.dataset.liste === 'Terminé' ? 'fini' : 'cours'].push(s);
    for (const s of ranges.appel) grandir(s, urgents); for (const s of ranges.cours) if (s.dataset.liste === 'En cours') grouper(s, lignes('En cours')[1]); for (const s of ranges.fini) completer(s);
    for (const k in ranges) blocsBrume[k].corps.replaceChildren(...ranges[k], elt('p', 'br-vide')); zone.replaceChildren(appel.zone, cours.zone, fini.zone); poserBilans(zone);
    for (const k in ranges) blocsBrume[k].corps.scrollTop = blocsBrume[k].haut;
  }
  for (const s of zone.querySelectorAll('section')) s.classList.toggle('x-cache', cours.corps.contains(s) && (s.id === 'notes' ? 'À lancer' : s.dataset.liste) !== milieu);
  if (centreVu !== milieu) { centreVu = milieu; cours.corps.scrollTop = cours.haut = 0; }
  appel.titrer(urgents.length, urgents.length ? ['à toi', 'de jouer'] : ['Rien ne', "t'attend"]); cours.titrer(nMilieu, MILIEU[milieu](nMilieu)); fini.titrer(aVerifier, aVerifier || !nFaits ? ['à', 'vérifier'] : ['Tout est', 'validé']);
  const vide = (b, n, t) => { b.zone.classList.toggle('vide', !n); const p = b.corps.querySelector('.br-vide'); p.hidden = !!n; p.textContent = t; };
  vide(appel, urgents.length, 'La prochaine question apparaîtra ici.'); vide(cours, nMilieu, milieu === 'En cours' ? lignes('En attente')[1].length ? 'Personne ici. Les autres sont dans « En attente ».' : 'Personne ne travaille. « Nouvelle tâche » en lance un.' : 'Rien dans cette liste.'); vide(fini, faits.length, 'Les tâches finies arrivent ici.');
  avancerBrume(urgents, nombreDe(lignes('En cours')), aVerifier);
}
// Une demande courte se lit en grand. Plus elle est longue, plus elle se fait petite.
const tailleBrume = t => { const n = (t || '').trim().length; return n <= 60 ? 'tres-courte' : n <= 120 ? 'courte' : n <= 260 ? 'moyenne' : 'longue'; };
function grandir(s, l) { for (const li of s.querySelectorAll('li')) li.dataset.taille = tailleBrume(l.find(x => x.id === li.querySelector('.corps')?.dataset.id)?.act); }
// Ceux qui travaillent, par projet.
function grouper(s, l) {
  const ul = s.querySelector(':scope > ul'), groupes = new Map(); if (!ul) return;
  for (const li of [...ul.children]) { const p = l.find(x => x.id === li.querySelector('.corps')?.dataset.id)?.projet || ''; if (!groupes.has(p)) groupes.set(p, []); groupes.get(p).push(li); }
  ul.replaceWith(elt('div', 'br-projets', ...[...groupes].map(([p, lis]) => { const g = elt('div', 'br-projet', elt('h3', '', p), elt('ul', '', ...lis)); g.style.setProperty('--projet', lis[0].style.getPropertyValue('--projet')); return g; })));
}
// Une tâche finie montre le résultat de ses tests et ses fichiers, et se valide sans ouvrir sa fiche. Au-delà des premières, la fiche suffit : chaque bilan relit un journal.
function completer(s) {
  [...s.querySelectorAll('li')].slice(0, 4).forEach(li => {
    const id = li.querySelector('.corps')?.dataset.id, q = lesTaches.find(q => q.id === id); if (!q) return; const bref = elt('div', 'bref'); bref.dataset.id = id; li.querySelector('.corps').after(bref);
    if (rendu(q) && !q.valide) { const b = elt('button', 'br-valider', 'Valider'); b.dataset.id = id; b.title = 'Valider ce travail après ton essai'; b.setAttribute('aria-label', `Valider ${q.nom}`); li.append(b); }
  });
}
blocsBrume.fini.corps.addEventListener('click', async e => {
  const b = e.target.closest('.br-valider'); if (!b) return; e.stopPropagation(); const { id } = b.dataset, q = lesTaches.find(q => q.id === id); if (!q) return;
  if (fiches.get(id)?.bilan?.bloque?.length) return montrer(id); // une vérification bloquée se lit avant de valider
  b.disabled = true; if (await noterMission('validerResultat', id, { t: q.t, oui: true })) rafraichirBilans(id); b.disabled = false;
});

// ---------- Une à la fois ----------
function avancerBrume(urgents, nCours, nFinis) {
  const ids = urgents.map(x => x.id), vu = lecture.open ? lecture.dataset.agent : '', plein = !!vu && ids.includes(vu); lecture.classList.toggle('br-plein', plein);
  if (plein) {
    const neuf = pleinBrume !== vu; pleinBrume = vu; fileBrume = ids; const x = urgents.find(x => x.id === vu); detailVif.dataset.taille = tailleBrume(x.act); dessinerSuite(urgents.filter(y => y !== x), nCours, nFinis);
    if (neuf) queueMicrotask(() => { if (lecture.open && !document.querySelector('dialog:modal') && !zoneReponse.contains(document.activeElement)) lectureCorps.focus({ preventScroll: true }); }); // le clavier sert alors aux raccourcis
    return;
  }
  suiteVue = ''; if (!pleinBrume || envoiReponse) return; // une réponse en route : la suite attend qu'elle soit partie
  const avant = pleinBrume, i = fileBrume.indexOf(avant), suivante = [...fileBrume.slice(i + 1), ...fileBrume.slice(0, i)].find(id => ids.includes(id)) || ids[0]; pleinBrume = '';
  if (ids.includes(avant) || vu && vu !== avant || filRetenu()) return; // fermée, ou quittée pour un autre agent
  queueMicrotask(() => { if (suivante) montrer(suivante); else if (lecture.open && lecture.dataset.agent === avant) fermerLecture(); });
}
function dessinerSuite(l, nCours, nFinis) {
  const cle = JSON.stringify([l.map(x => [x.id, x.nom, x.quand, x.act, x.gestes, x.projet]), nCours, nFinis]); if (cle === suiteVue) return; suiteVue = cle; const f = suiteBrume.contains(document.activeElement) && document.activeElement.dataset;
  const pied = [nCours > 0 && `${nCours} ${nCours > 1 ? 'avancent' : 'avance'} sans toi`, nFinis > 0 && `${nFinis} à vérifier`].filter(Boolean).join(' · ');
  suiteBrume.replaceChildren(elt('h3', '', !l.length ? "C'est la dernière demande" : l.length > 1 ? `Ensuite, ${l.length} autres` : 'Ensuite, une autre'), elt('div', 'br-autres', ...l.map(x => {
    const etat = etatLigne(x), b = elt('button', 'br-autre', motIcone(etat, 'x-icone'), elt('b', '', x.nom), depuis(x, etat), elt('small', '', `${x.projet} · ${nomIA(x.equipe)}`), elt('span', 'br-dit', x.act)); b.dataset.id = x.id;
    const accords = x.gestes.filter(([g]) => /^(accepter|refuser)$/.test(g)).map(([g, t, v]) => { const y = elt('button', '', t); y.dataset.id = x.id; y.dataset.geste = g; if (v) y.dataset.valeur = v; y.setAttribute('aria-label', `${t} : ${x.nom}`); return y; });
    const d = elt('div', 'br-carte', b, accords.length > 0 && elt('div', 'br-accord', ...accords)); d.style.setProperty('--projet', nuance(teinte(x.projet))); return d;
  })), pied && elt('p', '', pied));
  if (f?.id) suiteBrume.querySelector(`[data-id="${CSS.escape(f.id)}"]${f.geste ? `[data-geste="${f.geste}"]` : ''}`)?.focus({ preventScroll: true });
}
suiteBrume.addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.geste) { b.disabled = true; geste(b.dataset.id, b.dataset.geste, Number(b.dataset.valeur) || undefined); } else montrer(b.dataset.id); });
// Dans un long message, sa question passe devant. Appelé par fil.js à chaque dessin de la fiche.
function mettreEnAvant() {
  if (!enBrume()) return; const dit = filFin.querySelector(':scope > .f-dit:first-child'), p = dit && [...dit.children].filter(x => x.tagName === 'P');
  for (const x of dit?.querySelectorAll('.br-question') || []) x.classList.remove('br-question');
  const question = p && (p.findLast(x => x.textContent.includes('?') && x.textContent.length <= 260) || (p[0] === dit.firstElementChild && p[0]?.textContent.length <= 160 ? p[0] : null)); question?.classList.add('br-question');
  for (const x of [question, ...filFin.querySelectorAll(':scope > :is(.i-question,.f-panne)')]) if (x) x.dataset.taille = tailleBrume(x.textContent);
}
// Un agent choisi dans la recherche ou une notification : sa liste vient au centre.
function devoilerBrume(li) {
  const s = li.closest('section'), t = s?.dataset.liste; if (Object.hasOwn(MILIEU, t || '') && t !== milieuBrume()) { vueListe = t; dessinerNotes(); dessinerVues(); }
  li.scrollIntoView({ block: 'nearest' });
}
function raccourcisBrume(e) {
  if (!enBrume() || ongletActif !== 'bureau' || e.defaultPrevented || e.repeat || e.isComposing || e.ctrlKey || e.altKey || e.metaKey || e.shiftKey || document.querySelector('dialog:modal')) return;
  const f = document.activeElement, plein = lecture.open && lecture.classList.contains('br-plein'), presser = g => { const b = lectureGestes.querySelector(`:scope > [data-geste=${g}]`); b?.click(); return !!b; }; if (f?.matches('input,textarea,select')) return;
  if (e.key === 'Enter') { // un bouton visé au clavier garde sa touche
    if (f && f !== document.body && f !== lecture && f !== lectureCorps) return; const premiere = blocsBrume.appel.corps.querySelector('.corps')?.dataset.id;
    if (plein ? !presser('ouvrir') : lecture.open || !premiere) return; if (!plein) montrer(premiere);
  } else if (!plein) return;
  else if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') parId(e.key === 'ArrowRight' ? 'i-apres' : 'i-avant').click();
  else if (e.key.toLowerCase() === 't') { if (!presser('vu')) return; }
  else if (e.key.toLowerCase() === 'p') { if (!presser('tardVu')) return; lectureGestes.querySelector('[data-geste=tard]')?.focus(); }
  else return; e.preventDefault();
}
for (const z of [window, parId('lire')]) z.addEventListener('keydown', raccourcisBrume); // une fenêtre garde ses touches pour elle (lanceur.js) : la page ne les voit pas
new ResizeObserver(() => document.body.style.setProperty('--br-pied', parId('tableau').offsetHeight + 'px')).observe(parId('tableau')); // les quotas, au pied du bloc central, prennent la place qu'il leur faut
