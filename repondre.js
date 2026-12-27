'use strict';
// « Répondre », sous le message entier de l'agent : écris ou dicte, et la réponse part dans sa conversation. Son moteur : repondre.mjs.
// Quand l'app de Claude tient déjà la conversation, la réponse est copiée et la conversation s'ouvre : à toi de la coller.
const zoneReponse = parId('i-reponse'), champReponse = parId('i-texte'), envoyerReponse = parId('i-envoyer'), erreurReponse = parId('i-erreur'), brouillons = new Map(); // brouillons : id -> { t, texte } pas encore parti, oublié quand l'agent a reparlé
let reponseA = '', envoiReponse = false;
const tacheLue = () => lesTaches.find(q => q.id === reponseA);
// « ici » : il travaille ici, ton message le rejoint tout de suite ; « bientot » : il n'a pas encore lu le premier ; sinon, celui de sa carte.
const modeReponse = () => { const f = filDe && filDe === reponseA ? filVu : null, q = tacheLue(); return f?.accord || q?.accord ? '' : f?.ici ? f.ecoute ? 'ici' : 'bientot' : q?.repondre || ''; };

function poserReponse(id) { // à l'ouverture de la fenêtre
  reponseA = id; const q = tacheLue(); erreurReponse.textContent = ''; const b = brouillons.get(id); champReponse.value = (b?.t === q?.t ? b?.texte : null) ?? q?.brouillon ?? ''; suivreReponse(); if (!zoneReponse.hidden && (q?.type === 'question' || champReponse.value)) champReponse.focus({ preventScroll: true });
}
function suivreReponse() { // à chaque relevé : la conversation a pu s'ouvrir ou se fermer ailleurs
  if (!lecture.open) return; const q = tacheLue(), mode = modeReponse(), copie = mode === 'copie'; zoneReponse.hidden = !mode; if (!mode) return;
  const vide = mode === 'ici' || mode === 'bientot' ? "Écris-lui pendant qu'il travaille" : 'Ta réponse'; if (champReponse.placeholder !== vide) champReponse.placeholder = vide; envoyerReponse.disabled = mode === 'bientot';
  const t = copie ? `Copier et ${motOuvrir(q.equipe).replace('Ouvrir', 'ouvrir')}` : 'Envoyer', aide = mode === 'bientot' ? 'Il démarre : tu pourras lui écrire dans un instant.' : !copie ? '' : q.equipe === 'antigravity' ? 'Antigravity ne reçoit pas de texte d\'ici : colle ta réponse avec Ctrl + V.' : q.equipe === 'codex' ? 'Le programme de Codex est introuvable : colle ta réponse dans son app avec Ctrl + V.' : `Cette conversation est ouverte dans ${nomIA(q.equipe)} : colle ta réponse là-bas avec Ctrl + V.`;
  if (envoyerReponse.textContent !== t) envoyerReponse.textContent = t; if (parId('i-aide').textContent !== aide) parId('i-aide').textContent = aide;
}
async function partirReponse() {
  const q = tacheLue(), mode = modeReponse(), texte = champReponse.value.trim(), id = reponseA; if (envoiReponse || !mode || mode === 'bientot') return; if (!texte) { erreurReponse.textContent = "Écris d'abord ta réponse."; champReponse.focus(); return; }
  envoiReponse = true; erreurReponse.textContent = '';
  try {
    if (mode === 'copie') {
      try { await navigator.clipboard.writeText(texte); } catch { erreurReponse.textContent = "Ta réponse n'a pas pu être copiée. Réessaie."; return; }
      lecture.close(); geste(id, 'ouvrir'); return; // le brouillon reste, au cas où
    }
    if (await envoyer('repondre', id, texte)) { champReponse.value = ''; brouillons.delete(id); if (filDe === id) envoyeDuFil(texte); else if (reponseA === id) lecture.close(); }
    else if (mode === 'ici') erreurReponse.textContent = "Il vient de finir. Renvoie ton message dans un instant.";
    else erreurReponse.textContent = "Ta réponse n'est pas partie. La conversation vient peut-être de s'ouvrir ailleurs, ou son dossier n'existe plus.";
  } finally { envoiReponse = false; }
}
envoyerReponse.addEventListener('click', partirReponse);
champReponse.addEventListener('input', () => { brouillons.set(reponseA, { t: tacheLue()?.t, texte: champReponse.value }); erreurReponse.textContent = ''; });
champReponse.addEventListener('keydown', e => { if (e.key !== 'Enter' || e.shiftKey || e.isComposing) return; e.preventDefault(); partirReponse(); });
parId('i-saisie').addEventListener('click', e => { if (e.target === e.currentTarget) champReponse.focus(); });
brancherDictee({ fenetre: lecture, champ: champReponse, dicter: parId('i-dicter'), dit: parId('i-voix'), saisie: parId('i-saisie'), boutons: ['i-envoyer'] });

// ---------- Accords ----------
// La fenêtre montre tout ce qu'il veut faire. Tes boutons portent la clé de cette demande-là : si une autre l'a remplacée, rien n'est accepté.
function dessinerAccord(a) {
  const bouton = (g, t) => { const b = elt('button', '', t); b.dataset.geste = g; b.dataset.valeur = a.cle; return b; };
  lectureCorps.replaceChildren(elt('p', 'i-accord', a.titre), elt('pre', '', a.detail)); lectureGestes.replaceChildren(bouton('accepter', 'Accepter'), bouton('refuser', 'Refuser')); lectureGestes.hidden = false;
}
