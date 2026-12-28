'use strict';
// « Où on en est » : une ligne par projet, un trait par tâche, et « À toi » si on t'y attend. Dessous, où tu l'as laissé : sa dernière tâche finie, ce qu'il te reste à essayer, et Git. Un clic déplie le projet. Rien à remplir : tout vient des agents et de tes notes.
// bureau.js appelle suivreAvancement à chaque relevé. Les tâches finies depuis sept jours viennent de /api/faites, relues seulement quand la liste a bougé.
(() => {
  const vue = parId('avancement'), corps = parId('a-corps'), titre = parId('a-titre'), note = parId('a-note'), cle_ = parId('a-cle'), LIGNES = 6, TRAITS = 3, FINS = 5; // FINS : les dernières tâches finies où chercher ce qu'il reste à essayer, car la toute dernière n'est souvent qu'un commit ; LIGNES : au-delà, les projets où rien ne bouge sont repliés ; TRAITS : au-delà, les tâches finies ne font qu'un trait, avec leur nombre
  const ORDRE = ['fini', 'cours', 'question', 'panne', 'attente'], NOMS = { fini: ['finie', 'finies'], cours: ['en cours', 'en cours'], question: ['à toi', 'à toi'], panne: ['en panne', 'en panne'], attente: ['en attente', 'en attente'] }; // attente : à lancer, plus tard ou en pause
  let faites = [], cleFaites = '', dessin = '', lignes = new Map(), demande = 0, ouvert = null, tous = false, lecture = false; const plis = new Set(), restes = new Map(); // restes : tâche finie et son heure -> ce qu'elle laisse à essayer ; ouvert : le projet déplié ; plis : « attente » et « fini », dépliés dans ce projet
  const visible = () => !vue.hidden, aToi = x => x.etat === 'question' || x.etat === 'panne', dire = (n, e) => `${n} ${NOMS[e][n > 1 ? 1 : 0]}`;

  function rassembler() { // une ligne par conversation ou par note, d'après ce que la page sait déjà
    const l = [], pris = new Set(), mettre = x => { l.push(x); pris.add(x.id); }, ilya = t => { const a = passe(heure() - t); return a === "à l'instant" ? a : `il y a ${a}`; };
    for (const q of lesTaches) {
      if (q.essai && q.type !== 'question') continue; // un essai jetable, lancé par un autre agent : seulement s'il t'attend
      const gestes = gestesDe(q), [g, bouton] = gestes.find(([g]) => g === 'repondre') || gestes.find(([g]) => g === 'ouvrir') || ['suivre', 'Suivre'];
      const etat = q.geste === 'tard' ? 'attente' : q.type === 'question' ? q.panne ? 'panne' : 'question' : q.enCours ? 'cours' : q.attente ? 'attente' : 'fini';
      mettre({ id: q.id, etat, nom: q.nom, projet: q.projet, t: q.t, texte: aToi({ etat }) ? (q.texte || '').replace(/\s+/g, ' ') : '', bouton, quand: etat === 'attente' ? q.geste !== 'tard' ? 'En attente' : q.rappel ? 'Revient ' + retourA(q.rappel) : 'Plus tard' : etat === 'fini' ? ilya(q.t) : '', geste: aToi({ etat }) ? g : 'suivre' });
    }
    const finies = new Set(faites.map(f => f.id));
    for (const a of derniers) {
      if (a.chef || a.essai || a.origine === 'Sous-agent' || pris.has(a.id)) continue; const actif = a.etat !== 'pause' || derniers.some(b => b.chef === a.id); if (!actif && finies.has(a.id)) continue;
      mettre({ id: a.id, etat: actif ? 'cours' : 'attente', nom: a.nom, projet: a.projet, t: a.depuis, pct: a.avancement?.pct, quand: !actif ? 'En pause' : a.avancement ? `${a.avancement.fait}/${a.avancement.total}` : '', geste: 'suivre' });
    }
    for (const n of travailVu.file) mettre({ id: n.id, etat: 'attente', nom: titreNote(n), projet: n.projet, t: n.t, quand: 'À lancer', geste: 'note' });
    for (const f of faites) if (!f.essai && !pris.has(f.id)) mettre({ ...f, etat: 'fini', texte: '', quand: ilya(f.t), geste: 'relire' });
    return l;
  }
  function parProjet(l) { // les projets où on t'attend d'abord, puis ceux où ça travaille ; par nom, pour ne pas bouger sans raison
    const m = new Map(); for (const x of l) { const p = x.projet || 'Hors projet'; if (!m.has(p)) m.set(p, []); m.get(p).push(x); }
    return [...m].map(([nom, l]) => {
      l.sort((a, b) => ORDRE.indexOf(a.etat) - ORDRE.indexOf(b.etat) || (a.etat === 'fini' ? b.t - a.t : a.t - b.t) || (a.nom < b.nom ? -1 : 1)); const de = e => l.filter(x => x.etat === e);
      const fins = de('fini').slice(0, FINS), laisse = fins.find(x => restes.get(cleReste(x))?.length);
      return { nom, l, de, fins, laisse, reste: laisse ? restes.get(cleReste(laisse)) : [], git: motsGit(gitVu.find(g => g.projet === nom) || {}), rang: l.some(aToi) ? 0 : de('cours').length ? 1 : de('attente').length ? 2 : 3 };
    }).sort((a, b) => a.rang - b.rang || a.nom.localeCompare(b.nom, 'fr'));
  }
  const cleReste = x => x.id + '|' + x.t;
  async function lireRestes(projets) { // le bilan des dernières tâches finies des projets montrés, un à la fois : un journal peut être gros
    if (lecture) return; lecture = true;
    try {
      for (const p of projets) for (const x of p.fins) {
        if (!visible()) return; if (restes.has(cleReste(x))) { if (restes.get(cleReste(x)).length) break; continue; } let l = [];
        try { l = (DEMO ? bilanDemo(x.id) : await (await fetch('/api/bilan?id=' + encodeURIComponent(x.id), { signal: AbortSignal.timeout(15000) })).json())?.reste || []; } catch { /* rien à dire de cette tâche */ }
        if (restes.size > 200) restes.clear(); restes.set(cleReste(x), l); if (l.length) { dessiner(); break; }
      }
    } finally { lecture = false; }
  }
  function suite(p) { // où tu l'as laissé
    const [x] = p.fins, essayer = s => { const e = elt('span', 'a-essayer', s); e.title = `${s}\nLaissé par « ${p.laisse.nom} », ${p.laisse.quand}`; return e; };
    const l = [x && elt('span', 'a-derniere', elt('span', '', x.nom), elt('small', '', x.quand)), ...p.reste.map(essayer), p.git && elt('span', 'a-git', p.git)].filter(Boolean);
    return l.length > 0 && elt('span', 'a-suite', ...l);
  }
  const trait = (etat, pct, texte) => { const i = elt('i', etat, texte); if (pct) i.style.setProperty('--v', pct + '%'); return i; };
  function traits(p) {
    const n = p.de('fini').length, reste = p.l.filter(x => x.etat !== 'fini'), s = elt('span', 'a-traits', ...(n > TRAITS ? [trait('fini tas', 0, String(n))] : p.de('fini').map(() => trait('fini'))), ...reste.map(x => trait(x.etat, x.pct)));
    s.title = ORDRE.map(e => [p.de(e).length, e]).filter(([n]) => n).map(([n, e]) => dire(n, e)).join(', '); s.setAttribute('role', 'img'); s.setAttribute('aria-label', s.title); return s;
  }
  function tache(x) {
    if (aToi(x)) { const b = elt('button', 'a-repondre', x.bouton); b.dataset.id = x.id; b.setAttribute('aria-label', `${x.bouton} : ${x.nom}`); return elt('li', 'a-toi ' + x.etat, elt('p', '', elt('small', '', x.nom), elt('span', '', x.texte)), b); }
    const b = elt('button', 'a-tache', elt('span', '', x.nom), x.quand && elt('small', '', x.quand)); b.dataset.id = x.id; b.title = { suivre: 'Voir sa tâche', relire: 'Voir sa tâche', note: 'Modifier ou lancer' }[x.geste]; return elt('li', '', b);
  }
  function deplie(p) { // ce qui t'attend, puis ce qui avance. Le reste ne donne que son nombre.
    const replies = ['attente', 'fini'].filter(e => p.de(e).length), choix = elt('div', 'a-plis', ...replies.map(e => { const b = elt('button', '', dire(p.de(e).length, e)); b.dataset.pli = e; b.setAttribute('aria-expanded', plis.has(e)); return b; }));
    return elt('div', 'a-pli', elt('ul', '', ...[...p.l.filter(aToi), ...p.de('cours')].map(tache)), replies.length > 0 && choix, ...replies.filter(e => plis.has(e)).map(e => elt('ul', '', ...p.de(e).map(tache))));
  }
  function projet(p) {
    const o = ouvert === p.nom, s = elt('section', o ? 'ouvert' : ''), b = elt('button', 'a-projet', elt('b', '', p.nom), traits(p), elt('span', 'a-mot r' + p.rang, ['À toi', 'En cours', 'En attente', 'Rien en cours'][p.rang]), suite(p));
    b.dataset.projet = p.nom; b.setAttribute('aria-expanded', o); s.style.setProperty('--projet', p.couleur); s.append(b); if (o) s.append(deplie(p)); return s;
  }
  function dessiner() {
    const l = rassembler(), projets = parProjet(l).map(p => ({ ...p, couleur: nuance(p.nom === 'Hors projet' ? GRIS : teinte(p.nom)) })), n = l.filter(aToi).length, garde = (p, i) => p.rang < 2 || i < LIGNES || p.nom === ouvert, montres = tous || projets.filter((p, i) => !garde(p, i)).length < 2 ? projets : projets.filter(garde), reste = projets.length - montres.length;
    lignes = new Map(l.map(x => [x.id, x])); const cle = JSON.stringify([montres, reste, ouvert, [...plis], tous]); if (cle === dessin) return; dessin = cle;
    titre.textContent = n ? `${n} ${n > 1 ? "t'attendent" : "t'attend"}` : "Rien ne t'attend"; note.textContent = l.length ? '' : "Rien en cours, et rien de fini ces sept derniers jours. Lance une tâche : elle s'affichera ici."; cle_.hidden = !l.length;
    const f = corps.contains(document.activeElement) && Object.entries(document.activeElement.dataset)[0], autres = elt('button', 'a-autres', reste ? `Voir les ${reste} autres projets` : 'Réduire'); autres.dataset.tous = '1';
    corps.replaceChildren(...montres.map(projet), ...(reste || tous && projets.filter((p, i) => !garde(p, i)).length > 1 ? [autres] : []));
    if (f) corps.querySelector(`[data-${f[0]}="${CSS.escape(f[1])}"]`)?.focus({ preventScroll: true });
    lireRestes(montres);
  }
  async function lireFaites() {
    const n = ++demande; let r; try { r = DEMO ? faitesDemo() : await (await fetch('/api/faites', { signal: AbortSignal.timeout(8000) })).json(); } catch { cleFaites = ''; return; } // réessayé au prochain relevé
    if (n !== demande) return; for (const [p, c] of r.couleurs || []) rangs.set(p, c); faites = r.faites; if (visible()) dessiner();
  }
  window.suivreAvancement = () => {
    if (!visible()) return; const cle = JSON.stringify(lesTaches.map(q => [q.id, q.type, q.geste, q.t])) + derniers.map(a => a.id + (a.etat === 'pause')).join(); if (cle !== cleFaites) { cleFaites = cle; lireFaites(); }
    dessiner();
  };
  // « Annuler » et les messages d'erreur suivent dans cette vue : ailleurs, elle les cacherait.
  VUES_ONGLETS.avancement = { arriver: () => { plier(replie); vue.append(info); suivreAvancement(); }, quitter: () => { parId('scene').append(info); queueMicrotask(() => plier(replie)); } };
  corps.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return; const { projet: p, pli, tous: t, id } = b.dataset;
    if (p !== undefined) { ouvert = ouvert === p ? null : p; plis.clear(); dessiner(); return; }
    if (pli) { plis.has(pli) ? plis.delete(pli) : plis.add(pli); dessiner(); return; }
    if (t) { tous = !tous; dessiner(); return; }
    const x = lignes.get(id); if (!x) return;
    if (x.geste === 'ouvrir') geste(x.id, 'ouvrir'); else if (/^(suivre|repondre)$/.test(x.geste)) suivreAgent(x.id, null, x.geste === 'repondre'); else if (x.geste === 'relire') suivreAgent(x.id, x); else { const n = travailVu.file.find(n => n.id === x.id); if (n) ouvrirLanceur(n); }
  });
  parId('a-nouvelle').addEventListener('click', () => ouvrirLanceur());

  // ---------- Démo ----------
  const faitesDemo = () => ({ faites: [['Écran de pause', 'Projet A', 5], ['Relecture du combat', 'Projet A', 22], ['Sons des salles', 'Projet A', 30], ['Animations de parade', 'Projet A', 49], ['Sauvegarde par salle', 'Projet B', 26], ['Page d\'accueil', 'Projet K', 70]].map(([nom, projet, h], i) => ({ id: 'faite' + i, nom, projet, equipe: i % 2 ? 'codex' : 'claude', t: Math.floor(Date.now() / 6e5) * 6e5 - h * 36e5, texte: 'Tout est prêt.', ouvrable: true })) });
})();
