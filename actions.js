// Les gestes sur un agent de la pièce. Un clic le met en tête de la liste et montre sa tâche (fil.js) ; un double-clic l'ouvre dans son app.
// Chargé avant bureau.js, qui dessine la liste. Un sous-agent mène à la conversation de son chef.
let enTete = null, clique = null; // enTete : l'agent cliqué dans la pièce, en haut de la liste tant qu'il est choisi ; clique : celui du dernier clic, pour le double-clic

let attenteFil = 0; // le temps de voir si un double-clic arrive
function toucherAgent(id) { montrer(id, true); document.getElementById('projets').scrollTop = 0; clearTimeout(attenteFil); if (id !== vigile?.id) attenteFil = setTimeout(suivreAgent, 280, id); }
function cliquerAgent(id) { clique = id; if (id && (id !== vigile?.id || replie || choisi !== id || enTete !== id)) toucherAgent(id); else { fermerFil(); if (choisi) choisir(choisi); } } // le même clic en Fun et en Jeu ; sans agent dessous, plus rien n'est choisi et sa fenêtre se ferme
function ouvrirAgent(id) {
  clearTimeout(attenteFil);
  const cible = ligneDe(id, derniers), q = lesTaches.find(q => q.id === cible); if (!(q ? q.lien : derniers.find(a => a.id === cible)?.ouvrable)) return;
  if (choisi) choisir(choisi); geste(cible, 'ouvrir');
}
