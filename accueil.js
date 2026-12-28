'use strict';
// Accueil, au premier lancement : quatre étapes pour installer son bureau. Chaque choix s'applique et s'enregistre tout de suite, donc fermer en route ne perd rien.
// Le thème, les notifications et le son sont ceux des réglages (bureau.js). « Revoir l'accueil », dans les réglages, le rouvre.
const accueil = parId('accueil'), etapesAccueil = [...accueil.querySelectorAll('[data-etape]')];
let etapeAccueil = 0, accueilDessine = '', accueilFerme = false, accueilRevu = false, etatAccueil = null, tacheEnsuite = false;

function suivreAccueil(a) {
  if (!a || accueilFerme) return; etatAccueil = a;
  if (!accueil.open) { if (document.querySelector('dialog:modal')) return; allerEtape(0); accueil.showModal(); parId('b-suite').focus(); installerAccueil(!accueilRevu); } // la dictée : dictee.js
  const cle = JSON.stringify(a); if (cle !== accueilDessine) { accueilDessine = cle; dessinerAccueil(); } // une des apps vient de servir : la fenêtre se met à jour
}
function allerEtape(n) {
  etapeAccueil = Math.max(0, Math.min(etapesAccueil.length - 1, n)); const fin = etapeAccueil === etapesAccueil.length - 1;
  etapesAccueil.forEach((x, i) => { x.hidden = i !== etapeAccueil; });
  parId('b-titre').textContent = etapesAccueil[etapeAccueil].dataset.etape; parId('b-pas').setAttribute('aria-label', `Étape ${etapeAccueil + 1} sur ${etapesAccueil.length}`);
  parId('b-pas').replaceChildren(...etapesAccueil.map((_, i) => elt('i', i <= etapeAccueil ? 'fait' : '')));
  parId('b-retour').hidden = !etapeAccueil; parId('b-suite').textContent = fin ? "C'est parti" : 'Continuer'; montrerPremiere();
  accueil.scrollTop = 0; if (accueil.open) parId('b-suite').focus();
}
// Sans Claude, Codex ni Antigravity, rien ne pourrait ouvrir la conversation.
function montrerPremiere() { parId('b-tache').hidden = etapeAccueil !== etapesAccueil.length - 1 || !etatAccueil?.claude && !etatAccueil?.codex && !etatAccueil?.antigravity; }
async function dessinerAccueil() {
  const { claude, codex, antigravity } = etatAccueil; montrerPremiere();
  let l = []; try { const d = await lireProjets(); for (const [p, r] of d.couleurs || []) rangs.set(p, r); l = d.projets.map(p => p.nom); dessinerIA(parId('b-ia'), d.ia, parId('b-erreur')); } catch { parId('b-erreur').textContent = "Les projets n'ont pas pu être lus. Nouvel essai dans quelques secondes."; accueilDessine = ''; }
  parId('b-titre-projets').textContent = l.length > 1 ? `${l.length} projets trouvés` : l.length ? '1 projet trouvé' : 'Aucun projet pour l\'instant';
  parId('b-projets').replaceChildren(...l.slice(0, PROJETS_VUS).map(nom => { const x = elt('span', '', elt('i'), elt('span', '', nom)); x.title = nom; x.style.setProperty('--projet', nuance(rangs.has(nom) ? teinte(nom) : GRIS)); return x; }), ...(l.length > PROJETS_VUS ? [elt('span', 'reste', `et ${l.length - PROJETS_VUS} de plus`)] : []));
  parId('b-aide').textContent = !claude && !codex && !antigravity ? "Pour commencer, ouvre une conversation dans l'app Claude, Codex ou Antigravity. Ton agent apparaîtra ici tout seul." : `Un projet apparaît tout seul dès sa première conversation.${avecApp() ? " Tu peux aussi l'ajouter avant." : ''}`;
}
parId('b-ajouter').addEventListener('click', () => { parId('b-erreur').textContent = ''; envoyer('choisirProjet'); }); parId('b-ajouter').hidden = !avecApp();
parId('b-retour').addEventListener('click', () => allerEtape(etapeAccueil - 1));
parId('b-suite').addEventListener('click', () => etapeAccueil === etapesAccueil.length - 1 ? accueil.close() : allerEtape(etapeAccueil + 1));
parId('b-tache').addEventListener('click', () => { tacheEnsuite = true; accueil.close(); });
parId('b-x').addEventListener('click', () => accueil.close());
accueil.addEventListener('close', () => { accueilFerme = true; envoyer('accueilVu'); if (tacheEnsuite) ouvrirLanceur(); tacheEnsuite = false; });
parId('g-accueil').addEventListener('click', () => { parId('reglages').close(); accueilFerme = false; accueilRevu = true; accueilDessine = ''; envoyer('revoirAccueil'); });
