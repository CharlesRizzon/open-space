'use strict';
// « Répondre », sous le message entier de l'agent : écris ou dicte, et la réponse part dans sa conversation. Son moteur : repondre.rs.
// Quand l'app de Claude tient déjà la conversation, elle continue ici, à part, avec tout son contexte. Seul Antigravity ne reçoit rien d'ici : la réponse est copiée, à toi de la coller.
const zoneReponse = parId('i-reponse'), champReponse = parId('i-texte'), envoyerReponse = parId('i-envoyer'), erreurReponse = parId('i-erreur'), brouillons = new Map(); // brouillons : id -> { t, texte } pas encore parti, oublié quand l'agent a reparlé
let reponseA = '', envoiReponse = false;
const tacheLue = () => lesTaches.find(q => q.id === reponseA);
// « choix » : il attend tes choix ici même ; « ici » : il travaille ici, ton message le rejoint tout de suite ; « bientot » : il n'a pas encore lu le premier ; sinon, celui du moteur (`mode_reponse`).
const modeReponse = () => { const f = filDe && filDe === reponseA ? filVu : null, q = tacheLue(); if (cartes?.cle) return (f || q)?.accord?.cle === cartes.cle ? 'choix' : ''; return f?.accord || q?.accord ? '' : f?.ici ? f.ecoute ? 'ici' : 'bientot' : f?.repondre || q?.repondre || ''; };

function poserReponse(id) { // à l'ouverture de la fenêtre
  if (id !== reponseA) abandonnerDictee(lecture); // ce qui se dictait était pour l'autre conversation
  reponseA = id; cartes = null; oublierModele(); const q = tacheLue(); erreurReponse.textContent = ''; const b = brouillons.get(id); champReponse.value = (b?.t === q?.t ? b?.texte : null) ?? q?.brouillon ?? ''; suivreReponse(); if (!zoneReponse.hidden && (q?.type === 'question' || champReponse.value)) champReponse.focus({ preventScroll: true });
}
function suivreReponse() { // à chaque relevé : la conversation a pu s'ouvrir ou se fermer ailleurs
  if (!lecture.open) return; const q = tacheLue(), mode = modeReponse(), copie = mode === 'copie', equipe = reponseA.split(':')[0]; zoneReponse.hidden = !mode; montrerModeleReponse(reponseA, mode); if (cartes) suivreCartes(q); if (!mode) return;
  const vide = cartes ? cartes.questions[cartes.n].choix.length ? 'Autre réponse, ou une précision' : 'Ta réponse' : /^(ici|bientot|apres)$/.test(mode) ? "Écris-lui pendant qu'il travaille" : 'Ta réponse'; if (champReponse.placeholder !== vide) champReponse.placeholder = vide; envoyerReponse.disabled = mode === 'bientot';
  const t = cartes && resteCarte() >= 0 ? 'Suivante' : copie ? `Copier et ${motOuvrir(equipe).replace('Ouvrir', 'ouvrir')}` : 'Envoyer', aide = mode === 'bientot' ? 'Il démarre : tu pourras lui écrire dans un instant.' : mode === 'apres' ? `Il travaille dans ${nomIA(equipe)}. Ton message partira dès qu'il aura fini.` : mode === 'suite' ? "Il continue ici, avec tout ce qu'il sait déjà. La conversation ouverte dans Claude s'arrête là." : !copie ? '' : equipe === 'antigravity' ? 'Antigravity ne reçoit pas de texte d\'ici : colle ta réponse avec Ctrl + V.' : equipe === 'codex' && !cartes ? 'Le programme de Codex est introuvable : colle ta réponse dans son app avec Ctrl + V.' : `Cette conversation est ouverte dans ${nomIA(equipe)} : colle ta réponse là-bas avec Ctrl + V.`;
  if (envoyerReponse.textContent !== t) envoyerReponse.textContent = t; if (parId('i-aide').textContent !== aide) parId('i-aide').textContent = aide;
}
async function partirReponse() {
  const mode = modeReponse(), c = cartes, id = reponseA; if (envoiReponse || !mode || mode === 'bientot') return;
  if (c && !faite(c.reponses[c.n])) { erreurReponse.textContent = "Fais d'abord un choix, ou écris ta réponse."; return; } if (c && resteCarte() >= 0) { montrerCarte(resteCarte()); return; }
  const texte = c ? enMessage(c) : champReponse.value.trim(); if (!texte) { erreurReponse.textContent = "Écris d'abord ta réponse."; champReponse.focus(); return; }
  envoiReponse = true; erreurReponse.textContent = '';
  const n = lectureN, la = () => n === lectureN || reponseA === id, rater = t => { if (la()) erreurReponse.textContent = t; }; // la fenêtre a pu passer à un autre agent pendant l'envoi
  try {
    if (mode === 'choix') { // ils lui reviennent comme s'il les avait posés dans son app
      if (await envoyer('choisir', id, { cle: c.cle, reponses: c.reponses })) { cartesGardees.delete(id); brouillons.delete(id); if (filDe !== id && reponseA === id) lecture.close(); } else rater("Ta réponse n'est pas partie. Il n'attend peut-être plus de réponse."); return;
    }
    if (mode === 'copie') {
      try { await navigator.clipboard.writeText(texte); } catch { erreurReponse.textContent = "Ta réponse n'a pas pu être copiée. Réessaie."; return; }
      const range = filConnu && !tacheLue() && !derniers.some(a => a.id === id); lecture.close(); range ? envoyer('ouvrirTrouve', id) : geste(id, 'ouvrir'); return; // le brouillon reste, au cas où
    }
    const choix = modeleReponse(); if (await envoyer('repondre', id, choix.modele || choix.effort ? { texte, ...choix } : texte)) { if (la()) { champReponse.value = ''; oublierModele(); } brouillons.delete(id); cartesGardees.delete(id); if (filDe === id) envoyeDuFil(texte); else if (reponseA === id) lecture.close(); }
    else if (mode === 'ici') rater("Il vient de finir. Renvoie ton message dans un instant.");
    else rater("Ta réponse n'est pas partie. Le dossier de la conversation n'existe peut-être plus.");
  } finally { envoiReponse = false; }
}
envoyerReponse.addEventListener('click', partirReponse);
champReponse.addEventListener('input', () => { if (cartes) { cartes.reponses[cartes.n].texte = champReponse.value; suivreReponse(); } else brouillons.set(reponseA, { t: tacheLue()?.t, texte: champReponse.value }); erreurReponse.textContent = ''; });
champReponse.addEventListener('keydown', e => { if (e.key !== 'Enter' || e.shiftKey || e.isComposing) return; e.preventDefault(); partirReponse(); });
parId('i-saisie').addEventListener('click', e => { if (e.target === e.currentTarget) champReponse.focus(); });
brancherDictee({ fenetre: lecture, champ: champReponse, dicter: parId('i-dicter'), dit: parId('i-voix'), saisie: parId('i-saisie'), boutons: ['i-envoyer'] });

// ---------- Cartes de choix ----------
// Une question posée avec des choix se montre comme dans son app : une carte par choix, une question à la fois. Le champ sert à répondre autre chose, ou à préciser.
// cle : il attend tes choix ici même. Sans clé, la question est posée ailleurs : tes choix deviennent un message.
const cartesGardees = new Map(); let cartes = null; // id -> { marque, cle, questions, reponses: [{ choix, texte }], n }, gardé si tu fermes la fenêtre
const faite = r => r.choix.length > 0 || !!r.texte.trim();
const resteCarte = () => { const { reponses: l, n } = cartes; for (let i = 1; i < l.length; i++) if (!faite(l[(n + i) % l.length])) return (n + i) % l.length; return -1; }; // la prochaine sans réponse
const enMessage = c => c.questions.map((q, i) => { const r = c.reponses[i], t = [...r.choix, r.texte.trim()].filter(Boolean).join(', '); return c.questions.length > 1 ? `${q.question.trim()}\n${t}` : t; }).join('\n\n');
const marqueCartes = (questions, cle) => JSON.stringify([cle, questions]);
function poserCartes(questions, cle) { // la zone à mettre sous son message
  const marque = marqueCartes(questions, cle), ecrit = champReponse.value; let c = cartesGardees.get(reponseA);
  if (c?.marque !== marque) { c = { marque, cle, questions, reponses: questions.map(() => ({ choix: [], texte: '' })), n: 0 }; c.reponses[0].texte = ecrit; cartesGardees.set(reponseA, c); }
  cartes = c; const zone = elt('section', 'i-cartes'); zone.id = 'i-cartes'; zone.setAttribute('aria-label', 'Ses questions'); return zone;
}
function quitterCartes() { // il a eu ta réponse, ou n'en attend plus : le champ redevient celui des messages
  if (!cartes) return; cartes = null; champReponse.value = brouillons.get(reponseA)?.texte ?? '';
}
function montrerCarte(n) {
  const c = cartes, zone = parId('i-cartes'); c.n = n; const q = c.questions[n], r = c.reponses[n];
  const onglets = c.questions.length > 1 && elt('div', 'i-questions', ...c.questions.map((x, i) => { const b = elt('button', '', x.titre || `Question ${i + 1}`); b.dataset.question = i; if (i === n) b.setAttribute('aria-current', 'step'); return b; }));
  const choix = q.choix.map((x, i) => { const b = elt('button', 'i-carte', elt('i'), elt('span', '', elt('b', '', x.nom), x.detail && elt('span', '', x.detail), x.apercu && elt('pre', '', x.apercu))); b.dataset.choix = i; return b; });
  zone.replaceChildren(...[onglets, elt('p', 'i-question', q.question), q.plusieurs && elt('p', 'i-note', 'Plusieurs choix possibles.'), elt('div', 'i-choix' + (q.plusieurs ? ' plusieurs' : ''), ...choix), elt('p', 'i-note i-ailleurs')].filter(Boolean));
  champReponse.value = r.texte; erreurReponse.textContent = ''; suivreReponse(); voirCartes();
}
const voirCartes = () => { const z = parId('i-cartes'); z.scrollIntoView({ block: z.offsetHeight > lectureCorps.clientHeight ? 'start' : 'nearest' }); }; // trop longues, elles se lisent depuis la question
function suivreCartes(q) { // à chaque relevé, et après chaque choix : sans rien redessiner, le clavier reste où il est
  const zone = parId('i-cartes'), { questions, reponses, n } = cartes; if (!zone) return;
  for (const b of zone.querySelectorAll('[data-choix]')) { b.setAttribute('aria-pressed', reponses[n].choix.includes(questions[n].choix[b.dataset.choix].nom)); b.disabled = zoneReponse.hidden; }
  for (const b of zone.querySelectorAll('[data-question]')) b.classList.toggle('faite', faite(reponses[b.dataset.question]));
  const t = !zoneReponse.hidden ? '' : cartes.cle || !q ? "Cette question n'attend plus de réponse." : 'Réponds là où cette conversation est ouverte.', p = zone.querySelector('.i-ailleurs'); if (p.textContent !== t) p.textContent = t;
}
lectureCorps.addEventListener('click', e => {
  const b = e.target.closest('#i-cartes button'); if (!b || !cartes || dicteeEnCours()) return; // une dictée en cours s'écrit dans la question affichée
  if (b.dataset.question) { montrerCarte(+b.dataset.question); parId('i-cartes').querySelector('[aria-current]')?.focus(); return; }
  const q = cartes.questions[cartes.n], r = cartes.reponses[cartes.n], nom = q.choix[b.dataset.choix].nom, pris = r.choix.includes(nom);
  r.choix = q.plusieurs ? q.choix.map(x => x.nom).filter(x => x === nom ? !pris : r.choix.includes(x)) : pris ? [] : [nom]; erreurReponse.textContent = ''; suivreReponse();
});

// ---------- Accords ----------
// La fenêtre montre tout ce qu'il veut faire. Tes boutons portent la clé de cette demande-là : si une autre l'a remplacée, rien n'est accepté.
function dessinerAccord(a) {
  const bouton = (g, t) => { const b = elt('button', '', t); b.dataset.geste = g; b.dataset.valeur = a.cle; return b; };
  lectureCorps.replaceChildren(elt('p', 'i-accord', a.titre), elt('pre', '', a.detail)); lectureGestes.replaceChildren(bouton('accepter', 'Accepter'), bouton('refuser', 'Refuser')); lectureGestes.hidden = false;
}
