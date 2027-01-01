'use strict';
// Chercher dans toutes les conversations de Claude, de Codex et d'Antigravity, puis ouvrir celle qu'on cherchait.
(() => {
  const vue = parId('recherche'), saisie = parId('r-saisie'), liste = parId('r-liste'), note = parId('r-note'); let demande = 0, attente = 0, montre = '', montree = null; // montree : la question dont on voit les résultats
  const age = t => { const a = passe(Date.now() - t); return a === "à l'instant" ? a : `il y a ${a}`; };
  function ouvrir() { if (vue.open) { saisie.select(); return; } if (lanceur.open) return; vue.showModal(); saisie.select(); chercher(); }
  function extrait(s) { const x = elt('span', 'r-extrait'); for (const m of s.split('\u0001')) { const [mot, suite] = m.includes('\u0002') ? m.split('\u0002') : [null, m]; if (mot) x.append(elt('mark', '', mot)); x.append(suite); } return x; } // toujours du texte, jamais du HTML
  function dessiner(r, q) {
    liste.inert = false;
    liste.ariaBusy = 'false';
    const memeRecherche = montree === q;
    montree = q;
    const style = enSillage(), cle = JSON.stringify([style, style && document.documentElement.dataset.theme, q, r.resultats]); if (cle !== montre) {
      // La première indexation peut compléter la liste pendant la navigation au clavier.
      const actif = memeRecherche && liste.querySelector('button:focus')?.dataset.id;
      const defilement = liste.scrollTop;
      montre = cle; liste.replaceChildren(...r.resultats.map(x => {
        const b = elt('button', 'r-ligne', elt('span', 'r-nom', x.nom), elt('span', 'r-age', x.t ? age(x.t) : ''), elt('span', 'r-info', elt('span', 'proj', x.projet), ` · ${nomIA(x.equipe)}${x.n > 1 ? ` · ${x.n} passages` : ''}${x.ouvrable ? '' : ' · ne peut pas être ouverte d\'ici'}`), extrait(`${x.qui === 'toi' ? 'Toi : ' : ''}${x.extrait}`));
        b.dataset.id = x.id; b.disabled = !x.ouvrable; b.style.setProperty('--projet', nuance(x.projet === 'Hors projet' ? GRIS : teinte(x.projet)));
        if (style) illustrerResultatIris(b, x);
        return elt('li', '', b);
      }));
      liste.scrollTop = memeRecherche ? defilement : 0;
      if (actif) ([...liste.querySelectorAll('button:enabled')].find(b => b.dataset.id === actif) || saisie).focus();
      const n = r.resultats.length;
      parId('r-compte').textContent = n ? n + (n === 1 ? ' conversation' : ' conversations') : '';
    }
    const e = r.etat, lit = e?.enCours && e.total > 20 ? `Lecture des conversations : ${e.fait} sur ${e.total}` : '';
    note.textContent = [r.erreur ? 'La recherche a échoué. Réessaie dans un instant.' : !q ? 'Cherche un mot, une décision, un nom de fichier.' : !r.resultats.length ? lit ? '' : `Rien sur « ${q} ». Essaie un seul mot.` : r.large ? 'Aucun message ne contient tous ces mots. Voici ceux qui en contiennent une partie.' : '', lit].filter(Boolean).join(' ');
    clearTimeout(attente); if (vue.open && e?.enCours && q) attente = setTimeout(chercher, 1500); // les résultats arrivent pendant la première lecture
  }
  async function chercher() {
    const q = saisie.value.trim(), n = ++demande; let r = { resultats: [] };
    if (q && q !== montree) {
      liste.inert = true;
      liste.ariaBusy = 'true';
    }
    if (DEMO) r = { resultats: q ? [{ id: 'demo0', equipe: 'claude', nom: 'Écran de pause', projet: 'Projet A', qui: 'agent', t: Date.now() - 3 * 864e5, n: 4, extrait: `On garde le menu en surimpression : c'est ce que tu as \u0001choisi\u0002 pour ne pas couper la musique.`, ouvrable: true }, { id: 'demo1', equipe: 'codex', nom: 'Sauvegarde automatique', projet: 'Projet B', qui: 'toi', t: Date.now() - 9 * 864e5, n: 1, extrait: `on avait \u0001choisi\u0002 une sauvegarde par salle, pas par minute`, ouvrable: false }] : [], etat: { enCours: false } };
    else if (q) try { r = await (await fetch('/api/recherche?q=' + encodeURIComponent(q), { signal: AbortSignal.timeout(20000) })).json(); } catch { r = { resultats: [], erreur: true }; }
    if (n === demande && vue.open && saisie.value.trim() === q) dessiner(r, q);
  }
  let frappe = 0;
  saisie.addEventListener('input', () => {
    // Une ancienne réponse ne doit pas revenir entre deux frappes, même pendant le délai de 180 ms.
    demande++;
    clearTimeout(attente);
    clearTimeout(frappe);
    liste.inert = saisie.value.trim() !== montree;
    liste.ariaBusy = String(liste.inert);
    frappe = setTimeout(chercher, 180);
  });
  parId('r-form').addEventListener('submit', async e => {
    e.preventDefault(); const q = saisie.value.trim();
    if (q !== montree) { clearTimeout(frappe); await chercher(); if (!vue.open || q !== montree || q !== saisie.value.trim()) return; } // Entrée plus rapide que la recherche : jamais un résultat de la question d'avant
    liste.querySelector('button:enabled')?.click();
  });
  liste.addEventListener('click', async e => { const b = e.target.closest('button'); if (b && !b.disabled && !liste.inert && !await envoyer('ouvrirTrouve', b.dataset.id)) note.textContent = "Cette conversation n'a pas pu être ouverte. Relance la recherche."; });
  vue.addEventListener('keydown', e => { if (liste.inert || !/^Arrow(Up|Down)$/.test(e.key)) return; const l = [saisie, ...liste.querySelectorAll('button:enabled')], i = l.indexOf(document.activeElement) + (e.key === 'ArrowDown' ? 1 : -1); if (l[i]) { e.preventDefault(); l[i].focus(); } });
  vue.addEventListener('close', () => {
    if (vue.open) return;
    demande++;
    clearTimeout(attente);
    clearTimeout(frappe);
  });
  parId('ouvrir-recherche').addEventListener('click', ouvrir); parId('r-fermer').addEventListener('click', () => vue.close());
  addEventListener('keydown', e => { if (e.ctrlKey && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'k') { e.preventDefault(); ouvrir(); } });
})();
