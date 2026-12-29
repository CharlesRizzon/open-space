// Les gestes sur un agent de la pièce. Un clic ouvre sa fiche à droite (detailler, dans serieux.js) ; un double-clic l'ouvre dans son app.
// Chargé avant bureau.js, qui dessine la liste. Un sous-agent mène à la conversation de son chef.
let clique = null; // l'agent du dernier clic, pour le double-clic

function cliquerAgent(id) { clique = id; if (id && (id !== vigile?.id || choisi !== id)) montrer(id); else if (choisi) choisir(choisi); } // le même clic en Fun et en Jeu : sa fiche s'ouvre ; sans agent dessous, on revient à la liste
function ouvrirAgent(id) {
  const cible = ligneDe(id, derniers), q = lesTaches.find(q => q.id === cible); if (!(q ? q.lien : derniers.find(a => a.id === cible)?.ouvrable)) return;
  if (choisi) choisir(choisi); geste(cible, 'ouvrir');
}
