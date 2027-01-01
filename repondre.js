'use strict';
// Seuls le relais et les choix d’un agent lancé ici passent par ce formulaire.
// Les conversations des autres applications s’ouvrent directement, sans saisie ni copie.
const zoneReponse = parId('i-reponse'), champReponse = parId('i-texte'), envoyerReponse = parId('i-envoyer'), erreurReponse = parId('i-erreur');
let envoiReponse = false, filRelais = false;
const cartesGardees = new Map(); let cartes = null;

function poserReponse() {
  cartes = null;
  erreurReponse.textContent = '';
  champReponse.value = filRelais ? DEMANDE : '';
  suivreReponse();
}
function suivreReponse() {
  if (!lecture.open) return;
  const q = lesTaches.find(q => q.id === filDe);
  const choix = cartes && filVu?.accord?.cle === cartes.cle;
  zoneReponse.hidden = !filRelais && !choix;
  if (cartes) suivreCartes();
  if (zoneReponse.hidden) return;
  if (filRelais) {
    envoyerReponse.disabled = q?.repondre !== 'direct' || q.relais !== 'relais' || !!filVu?.accord;
    envoyerReponse.textContent = 'Demander le résumé';
    champReponse.placeholder = 'Demande de résumé';
    parId('i-aide').textContent = envoyerReponse.disabled ? 'Le relais n’est plus disponible.' : 'La suite s’ouvrira avec le résumé. Tu pourras le relire avant l’envoi.';
  } else {
    envoyerReponse.disabled = false;
    envoyerReponse.textContent = resteCarte() >= 0 ? 'Suivante' : 'Envoyer';
    champReponse.placeholder = cartes.questions[cartes.n].choix.length ? 'Autre réponse, ou une précision' : 'Ta réponse';
    parId('i-aide').textContent = '';
  }
}
async function partirReponse() {
  if (envoiReponse || zoneReponse.hidden || envoyerReponse.disabled) return;
  const c = cartes, id = filDe, n = filN, texte = champReponse.value.trim();
  if (filRelais) {
    if (!texte) { erreurReponse.textContent = 'Écris la demande de résumé.'; champReponse.focus(); return; }
  } else {
    if (!c || filVu?.accord?.cle !== c.cle) return;
    if (!faite(c.reponses[c.n])) { erreurReponse.textContent = "Fais d'abord un choix, ou écris ta réponse."; return; }
    if (resteCarte() >= 0) { montrerCarte(resteCarte()); return; }
  }
  envoiReponse = true; erreurReponse.textContent = '';
  try {
    if (filRelais) {
      if (DEMO) { relaisDemo.add(id); recevoir(demo()); }
      else if (await envoyer('relaisDirect', id, texte)) relaisDemandes.add(id);
      else { if (n === filN) erreurReponse.textContent = 'Le relais n’a pas pu démarrer. Réessaie.'; return; }
      if (n === filN) { champReponse.value = DEMANDE; fermerLecture(); }
    } else if (await envoyer('choisir', id, { cle: c.cle, reponses: c.reponses })) {
      if (cartesGardees.get(id) === c) cartesGardees.delete(id);
    } else if (n === filN) erreurReponse.textContent = "Ta réponse n'est pas partie. Il n'attend peut-être plus de réponse.";
  } finally { envoiReponse = false; }
}
envoyerReponse.addEventListener('click', partirReponse);
champReponse.addEventListener('input', () => { if (cartes) { cartes.reponses[cartes.n].texte = champReponse.value; suivreReponse(); } erreurReponse.textContent = ''; });
champReponse.addEventListener('keydown', e => { if (e.key !== 'Enter' || e.shiftKey || e.isComposing) return; e.preventDefault(); partirReponse(); });
parId('i-saisie').addEventListener('click', e => { if (e.target === e.currentTarget) champReponse.focus(); });

// ---------- Cartes de choix ----------
const faite = r => r.choix.length > 0 || !!r.texte.trim();
const resteCarte = () => { const { reponses: l, n } = cartes; for (let i = 1; i < l.length; i++) if (!faite(l[(n + i) % l.length])) return (n + i) % l.length; return -1; }; // la prochaine sans réponse
const marqueCartes = (questions, cle) => JSON.stringify([cle, questions]);
function brouillonCartes(id, questions, cle) { // partagé entre la fiche et la demande en avant
  const marque = marqueCartes(questions, cle); let c = cartesGardees.get(id);
  if (c?.marque !== marque) { c = { marque, cle, questions, reponses: questions.map(() => ({ choix: [], texte: '' })), n: 0 }; cartesGardees.set(id, c); }
  return c;
}
function poserCartes(questions, cle) { // la zone à mettre sous son message
  cartes = brouillonCartes(filDe, questions, cle); const zone = elt('section', 'i-cartes'); zone.id = 'i-cartes'; zone.setAttribute('aria-label', 'Ses questions'); return zone;
}
function quitterCartes() {
  cartes = null; champReponse.value = ''; erreurReponse.textContent = '';
}
function montrerCarte(n) {
  const c = cartes, zone = parId('i-cartes'); c.n = n; const q = c.questions[n], r = c.reponses[n];
  const onglets = c.questions.length > 1 && elt('div', 'i-questions', ...c.questions.map((x, i) => { const b = elt('button', '', x.titre || `Question ${i + 1}`); b.dataset.question = i; if (i === n) b.setAttribute('aria-current', 'step'); return b; }));
  const choix = q.choix.map((x, i) => { const b = elt('button', 'i-carte', elt('i'), elt('span', '', elt('b', '', x.nom), x.detail && elt('span', '', x.detail), x.apercu && elt('pre', '', x.apercu))); b.dataset.choix = i; return b; });
  zone.replaceChildren(...[onglets, elt('p', 'i-question', q.question), q.plusieurs && elt('p', 'i-note', 'Plusieurs choix possibles.'), elt('div', 'i-choix' + (q.plusieurs ? ' plusieurs' : ''), ...choix), elt('p', 'i-note i-ailleurs')].filter(Boolean));
  champReponse.value = r.texte; erreurReponse.textContent = ''; suivreReponse(); voirCartes();
}
const voirCartes = () => { const z = parId('i-cartes'); z.scrollIntoView({ block: z.offsetHeight > lectureCorps.clientHeight ? 'start' : 'nearest' }); }; // trop longues, elles se lisent depuis la question
function suivreCartes() { // à chaque relevé, et après chaque choix : sans rien redessiner, le clavier reste où il est
  const zone = parId('i-cartes'), { questions, reponses, n } = cartes; if (!zone) return;
  for (const b of zone.querySelectorAll('[data-choix]')) { b.setAttribute('aria-pressed', reponses[n].choix.includes(questions[n].choix[b.dataset.choix].nom)); b.disabled = zoneReponse.hidden; }
  for (const b of zone.querySelectorAll('[data-question]')) b.classList.toggle('faite', faite(reponses[b.dataset.question]));
  const t = zoneReponse.hidden ? "Cette question n'attend plus de réponse." : '', p = zone.querySelector('.i-ailleurs'); if (p.textContent !== t) p.textContent = t;
}
lectureCorps.addEventListener('click', e => {
  const b = e.target.closest('#i-cartes button'); if (!b || !cartes) return;
  if (b.dataset.question) { montrerCarte(+b.dataset.question); parId('i-cartes').querySelector('[aria-current]')?.focus(); return; }
  const q = cartes.questions[cartes.n], r = cartes.reponses[cartes.n], nom = q.choix[b.dataset.choix].nom, pris = r.choix.includes(nom);
  r.choix = q.plusieurs ? q.choix.map(x => x.nom).filter(x => x === nom ? !pris : r.choix.includes(x)) : pris ? [] : [nom]; erreurReponse.textContent = ''; suivreReponse();
});
