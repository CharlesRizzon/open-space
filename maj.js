'use strict';
// La mise à jour prête, dans la barre du haut, et la fenêtre « Nouveautés » : avant de redémarrer, une fois à jour, ou depuis les réglages.
// Chargé avant bureau.js, qui appelle suivreMaj à chaque relevé. Les notes sont mises en forme par lire.js.
const nouveautes = parId('nouveautes'), majBarre = parId('maj'), majLigne = parId('g-version'), majVerifier = parId('g-verifier'); let majEtat = null, majMontree = false;
const redemarrerMaj = parId('n-redemarrer'), infoMaj = parId('n-info'), corpsMaj = parId('n-corps');
let lectureMaj = 0;
const majAge = t => { const m = Math.floor((Date.now() - t) / 60_000); return m < 1 ? "à l'instant" : m < 60 ? `il y a ${m} min` : `il y a ${Math.floor(m / 60)} h`; };

function suivreMaj(m) {
  if (!m?.version) return; majEtat = m;
  if (nouveautes.open && redemarrerMaj.disabled && m.etat === 'telechargement') infoMaj.textContent = `Téléchargement de la version ${m.neuve} · ${m.pct} %`;
  majBarre.hidden = m.etat !== 'prete'; majBarre.title = `Open Space ${m.neuve} est prêt : voir les nouveautés et redémarrer`;
  majLigne.querySelector('b').textContent = `Version ${m.version}`; majVerifier.hidden = !m.actif; majVerifier.disabled = /^(verification|telechargement)$/.test(m.etat);
  majVerifier.textContent = m.etat === 'prete' ? 'Mettre à jour' : m.etat === 'echec' ? 'Réessayer' : 'Vérifier';
  majLigne.querySelector('small').textContent = !m.actif ? "Cette copie ne se met pas à jour toute seule." : m.etat === 'prete' ? (m.erreur ? "La dernière version reste à vérifier." : `La version ${m.neuve} est prête. Vérification avant installation à la prochaine ouverture.`) : m.etat === 'telechargement' ? `Télécharge la version ${m.neuve} : ${m.pct} %` : m.etat === 'verification' ? 'Vérification…'
    : m.etat === 'echec' ? `La version ${m.neuve} n'a pas pu s'installer. Celle-ci marche toujours.` : m.erreur ? `Mise à jour impossible : ${m.erreur}. Nouvel essai plus tard.` : m.vue ? `À jour, vérifié ${majAge(m.vue)}.` : 'Se met à jour toute seule.';
  parId('g-page').hidden = m.etat !== 'echec';
  if (m.depuis && !majMontree && !document.querySelector('dialog[open]')) { majMontree = true; ouvrirNouveautes(m.depuis); } // première ouverture après une mise à jour
}
async function lireNouveautes(verifier) {
  if (DEMO) return notesDemo();
  try {
    const options = verifier ? { method: 'POST', headers: { 'Content-Type': 'application/json' } } : {};
    const r = await fetch('/api/nouveautes', { ...options, signal: AbortSignal.timeout(verifier ? 120000 : 8000) });
    if (r.ok) return await r.json();
  } catch { /* Le téléchargement peut continuer dans le moteur. */ }
  return { erreur: "Impossible de joindre le moteur." };
}
// Depuis la version installée avant le redémarrage, ou depuis celle qui vient d'être remplacée après.
function afficherNouveautes(r, depuis = '') {
  const plus = (a, b) => { const x = a.split('.').map(Number), y = b.split('.').map(Number); return (x[0] - y[0] || x[1] - y[1] || x[2] - y[2]) > 0; };
  const neuve = !depuis && r?.neuve, l = (r?.notes || []).filter(n => !depuis || plus(n.version, depuis)), bloc = n => elt('section', '', elt('h3', '', `Version ${n.version}`, n.date && elt('small', '', n.date)), ...miseEnForme(n.texte || 'Corrections et améliorations.'));
  parId('n-titre').textContent = depuis ? 'Open Space est à jour' : neuve ? 'Une mise à jour est prête' : 'Nouveautés';
  const visibles = neuve ? [neuve, ...(neuve.entre || [])] : l;
  parId('n-corps').replaceChildren(...(visibles.length ? visibles.map(bloc) : [elt('p', '', "Les nouveautés n'ont pas pu être lues.")]));
  presenterVersionsIris(visibles, r?.version, depuis, neuve);
  redemarrerMaj.hidden = infoMaj.hidden = !neuve;
  redemarrerMaj.disabled = false;
  redemarrerMaj.dataset.version = neuve?.version || '';
  redemarrerMaj.textContent = 'Redémarrer et mettre à jour';
  infoMaj.textContent = "Sinon, la dernière version sera vérifiée à la prochaine ouverture.";
  nouveautes.dataset.vue = depuis ? '1' : '';
  if (!nouveautes.open) nouveautes.showModal();
  corpsMaj.scrollTop = 0;
  (neuve ? redemarrerMaj : corpsMaj).focus();
}
async function ouvrirNouveautes(depuis = '') {
  if (document.querySelector('dialog:modal')) return;
  if (!depuis && majEtat?.etat === 'prete') {
    nouveautes.dataset.vue = '';
    parId('n-titre').textContent = 'Mise à jour';
    corpsMaj.replaceChildren();
    presenterVersionsIris([], majEtat.version);
    nouveautes.showModal();
    return verifierNouveautes();
  }
  const lecture = ++lectureMaj, r = await lireNouveautes(false);
  if (lecture !== lectureMaj || document.querySelector('dialog:modal')) return;
  afficherNouveautes(r, depuis);
}
// Si la cible change pendant la lecture, montrer les nouvelles notes avant tout redémarrage.
async function verifierNouveautes(acceptee = '') {
  const lecture = ++lectureMaj;
  redemarrerMaj.disabled = true;
  redemarrerMaj.hidden = infoMaj.hidden = false;
  redemarrerMaj.textContent = 'Vérification…';
  infoMaj.textContent = 'Recherche de la dernière version…';
  const r = await lireNouveautes(true);
  if (lecture !== lectureMaj || !nouveautes.open) return;
  if (r.erreur) {
    infoMaj.textContent = r.erreur;
    redemarrerMaj.dataset.version = '';
    redemarrerMaj.textContent = 'Réessayer';
    redemarrerMaj.disabled = false;
    return;
  }
  if (acceptee && r.neuve?.version === acceptee) {
    const ok = await envoyer('majInstaller', '', acceptee);
    if (lecture !== lectureMaj || !nouveautes.open) return;
    redemarrerMaj.disabled = false;
    redemarrerMaj.textContent = 'Redémarrer et mettre à jour';
    infoMaj.textContent = ok ? "Sinon, la dernière version sera vérifiée à la prochaine ouverture." : "Impossible de redémarrer. Vérifie à nouveau.";
    return;
  }
  afficherNouveautes(r);
  if (!r.neuve) parId('n-titre').textContent = 'Aucune mise à jour disponible';
  else if (acceptee) infoMaj.textContent = 'Une version plus récente est disponible. Voici ses nouveautés.';
}
nouveautes.addEventListener('close', () => { lectureMaj++; if (nouveautes.dataset.vue) envoyer('nouveautesVues'); });
parId('n-fermer').addEventListener('click', () => nouveautes.close()); majBarre.addEventListener('click', () => ouvrirNouveautes());
redemarrerMaj.addEventListener('click', () => verifierNouveautes(redemarrerMaj.dataset.version));
parId('g-nouveautes').addEventListener('click', () => { parId('reglages').close(); ouvrirNouveautes(); });
majVerifier.addEventListener('click', () => { if (majEtat?.etat === 'prete') { parId('reglages').close(); ouvrirNouveautes(); } else envoyer('majVerifier'); });
parId('g-page').addEventListener('click', () => envoyer('majPage'));

// ---------- Démo ----------
const majDemo = () => { const q = new URLSearchParams(location.search); return { maj: { version: '1.0.0', actif: true, etat: q.get('maj') || '', neuve: '1.1.0', pct: 42, erreur: '', vue: Date.now() - 300_000, depuis: q.has('depuis') ? '0.9.0' : '' } }; };
const notesDemo = () => ({ version: '1.0.0', notes: [{ version: '1.0.0', date: '27 décembre 2026', texte: '- **Première version.** Tes agents au bureau.' }], neuve: new URLSearchParams(location.search).get('maj') === 'prete' ? { version: '1.1.0', texte: "- **Mises à jour automatiques.** Open Space se met à jour tout seul.\n- **Nouveautés.** Cette fenêtre dit ce qui change.\n\n### Corrigé\n\n- La barre du haut ne déborde plus." } : null });
