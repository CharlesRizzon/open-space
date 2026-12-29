// Les gestes sur un agent de la pièce. Un clic le met en tête de la liste, où « Suivi » ouvre sa fenêtre (fil.js) ; un double-clic l'ouvre dans son app.
// Chargé avant bureau.js, qui dessine la liste. Un sous-agent mène à la conversation de son chef.
let enTete = null, clique = null; // enTete : l'agent cliqué dans la pièce, en haut de la liste tant qu'il est choisi ; clique : celui du dernier clic, pour le double-clic

function toucherAgent(id) { montrer(id, true); document.getElementById('projets').scrollTop = 0; }
function cliquerAgent(id) { clique = id; if (id && (id !== vigile?.id || replie || choisi !== id || enTete !== id)) toucherAgent(id); else if (choisi) choisir(choisi); } // le même clic en Fun et en Jeu ; sans agent dessous, plus rien n'est choisi, mais la fenêtre de suivi reste
function ouvrirAgent(id) {
  const cible = ligneDe(id, derniers), q = lesTaches.find(q => q.id === cible); if (!(q ? q.lien : derniers.find(a => a.id === cible)?.ouvrable)) return;
  if (choisi) choisir(choisi); geste(cible, 'ouvrir');
}
