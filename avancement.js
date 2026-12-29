'use strict';
// La vue principale regroupe versions et conversations. Les tâches restent accessibles à part.
// bureau.js appelle suivreAvancement à chaque relevé. Les tâches finies depuis sept jours viennent de /api/faites, relues seulement quand la liste a bougé.
(() => {
  const vue = parId('avancement'), corps = parId('a-corps'), note = parId('a-note'), cle_ = parId('a-cle'), LIGNES = 6, TRAITS = 3, FINS = 5; // FINS : les dernières tâches finies où chercher ce qu'il reste à essayer, car la toute dernière n'est souvent qu'un commit ; LIGNES : au-delà, les projets où rien ne bouge sont repliés ; TRAITS : au-delà, les tâches finies ne font qu'un trait, avec leur nombre
  const ORDRE = ['fini', 'cours', 'question', 'panne', 'attente'], NOMS = { fini: ['finie', 'finies'], cours: ['en cours', 'en cours'], question: ['à toi', 'à toi'], panne: ['en panne', 'en panne'], attente: ['en attente', 'en attente'] }; // attente : à lancer, plus tard ou en pause
  const filtre = parId('a-filtre'), resume = parId('a-resume');
  let faites = [], cleFaites = '', dessin = '', lignes = new Map(), demande = 0, ouvert = null, tous = true, lecture = false; const plis = new Set(), restes = new Map();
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
    for (const nom of [...suiviProjets.keys(), ...fichesProjets.resumes.keys()]) if (!m.has(nom)) m.set(nom, []);
    return [...m].map(([nom, l]) => {
      l.sort((a, b) => ORDRE.indexOf(a.etat) - ORDRE.indexOf(b.etat) || (a.etat === 'fini' ? b.t - a.t : a.t - b.t) || (a.nom < b.nom ? -1 : 1)); const de = e => l.filter(x => x.etat === e);
      const fins = de('fini').slice(0, FINS), laisse = fins.find(x => restes.get(cleReste(x))?.length);
      return { nom, l, de, fins, laisse, reste: laisse ? restes.get(cleReste(laisse)) : [], depots:suiviProjets.get(nom), git:gitVu.find(g => g.projet === nom), rang: l.some(aToi) ? 0 : de('cours').length ? 1 : de('attente').length ? 2 : 3 };
    }).sort((a, b) => a.rang - b.rang || Number(!a.l.length) - Number(!b.l.length) || a.nom.localeCompare(b.nom, 'fr'));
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
    const l = [x && elt('span', 'a-derniere', elt('span', '', x.nom), elt('small', '', x.quand)), ...p.reste.map(essayer)].filter(Boolean);
    if (!p.depots && p.git) l.push(elt('span', 'a-git', motsGit(p.git)));
    l.push(...etatsProjet(p.depots, p.git, ouvert === p.nom));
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
    const o = ouvert === p.nom, s = elt('section', o ? 'ouvert' : '');
    const r = fichesProjets.resumes.get(p.nom);
    const identite = elt('span', 'a-identite', elt('b', '', p.nom), r && elt('small', '', pluriel(r.nombre,'conversation')));
    identite.title = p.nom;
    const activite = p.l.length ? traits(p) : elt('span', 'a-dernier-fil', r?.t ? 'Dernier échange · ' + fichesProjets.date(r.t) : '');
    const b = elt('button', 'a-projet', identite, activite, elt('span', 'a-mot r' + p.rang, ['À toi', 'En cours', 'En attente', 'Rien en cours'][p.rang]), suite(p));
    b.dataset.projet = p.nom; b.setAttribute('aria-expanded', o); s.style.setProperty('--projet', p.couleur); s.append(b); if (o) s.append(deplie(p)); return s;
  }
  const navigation = parId('a-projets'), taches = parId('a-taches'), bascule = parId('a-voir-taches');
  let dernierMenu = '';
  function menu(projets) {
    const noms = demoVersions ? [...suiviProjets.keys()] : projets.map(p => p.nom).sort((a,b) => a.localeCompare(b,'fr'));
    if (parId('vrs-repere')?.hidden === false && !noms.includes('Open Space') && !filtre.value) noms.unshift('Open Space');
    filtre.hidden = demoVersions || (!filtre.value && noms.length <= 5 && taches.hidden);
    const cle = JSON.stringify(noms);
    if (dernierMenu !== cle) {
      dernierMenu = cle;
      navigation.replaceChildren(...['',...noms].map(nom => {
        const b = elt('button', '', nom || 'Tous les projets');
        b.dataset.projet = nom;
        b.onclick = () => afficherProjet(nom);
        return b;
      }));
      if (!noms.length && filtre.value) navigation.append(elt('span','a-indication','Aucun projet correspondant.'));
    }
    for (const b of navigation.querySelectorAll('button')) b.setAttribute('aria-pressed', b.dataset.projet === fichesProjets.nom);
    fichesProjets.montrer();
  }
  function voirTaches(oui) {
    taches.hidden = !oui;
    bascule.setAttribute('aria-expanded',oui);
    bascule.textContent = oui ? 'Retour aux projets' : 'Tâches';
    navigation.hidden = parId('a-fiche').hidden = oui;
    dessin = '';
    dessiner();
  }
  bascule.onclick = () => voirTaches(taches.hidden);
  window.afficherProjet = nom => {
    if (!taches.hidden) voirTaches(false);
    if (filtre.value && !nom.toLocaleLowerCase('fr').includes(filtre.value.trim().toLocaleLowerCase('fr'))) filtre.value = '';
    fichesProjets.ouvrir(nom);
    dessiner();
    if (!parId('a-bureau').hidden) window.versionsBureau?.ouvrir();
    parId('a-page').scrollTop = 0;
  };
  function dessiner() {
    const l = rassembler(), ensemble = parProjet(l), q = filtre.value.trim().toLocaleLowerCase('fr');
    const projets = ensemble.filter(p => p.nom.toLocaleLowerCase('fr').includes(q)).map(p => ({ ...p, couleur: nuance(p.nom === 'Hors projet' ? GRIS : teinte(p.nom)) }));
    if (taches.hidden) { menu(projets); return; }
    filtre.hidden = false;
    const n = l.filter(aToi).length, garde = (p, i) => p.rang < 2 || i < LIGNES || p.nom === ouvert;
    const montres = tous || q || projets.filter((p, i) => !garde(p, i)).length < 2 ? projets : projets.filter(garde), reste = projets.length - montres.length;
    lignes = new Map(l.map(x => [x.id, x])); const cle = JSON.stringify([montres, reste, ouvert, [...plis], tous, q, ensemble.length, n, fichesProjets.revision]); if (cle === dessin) return; dessin = cle;
    resume.textContent = [pluriel(ensemble.filter(p => p.nom !== 'Hors projet').length, 'projet'), n ? pluriel(n, 'réponse') + ' en attente' : 'Rien ne t’attend'].join(' · ');
    note.textContent = projets.length ? '' : q ? 'Aucun projet correspondant.' : 'Aucun projet pour le moment.';
    cle_.hidden = !montres.some(p => p.l.length);
    const f = corps.contains(document.activeElement) && Object.entries(document.activeElement.dataset)[0], autres = elt('button', 'a-autres', reste ? `Voir les ${reste} autres projets` : 'Réduire'); autres.dataset.tous = '1';
    const avant = corps.querySelector('.a-journal');
    const position = avant?.scrollTop;
    corps.replaceChildren(...montres.map(projet), ...(!q && (reste || tous && projets.filter((p, i) => !garde(p, i)).length > 1) ? [autres] : []));
    const apres = corps.querySelector('.a-journal');
    if (position && apres?.dataset.journal === avant.dataset.journal) apres.scrollTop = position;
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
  filtre.addEventListener('input', dessiner);
  VUES_ONGLETS.avancement = { arriver: () => { plier(replie); vue.append(info); suivreAvancement(); suivreProjets(); fichesProjets.ouvrir(fichesProjets.nom); }, quitter: () => { parId('scene').append(info); queueMicrotask(() => plier(replie)); } };
  corps.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return; const { projet: p, pli, tous: t, id } = b.dataset;
    if (p !== undefined) {
      ouvert = ouvert === p ? null : p; plis.clear(); dessiner();
      const ligne = corps.querySelector('.ouvert .a-projet');
      if (ligne) ligne.scrollIntoView({block:'nearest'});
      return;
    }
    if (pli) { plis.has(pli) ? plis.delete(pli) : plis.add(pli); dessiner(); return; }
    if (t) { tous = !tous; dessiner(); return; }
    const x = lignes.get(id); if (!x) return;
    if (x.geste === 'ouvrir') geste(x.id, 'ouvrir'); else if (/^(suivre|repondre)$/.test(x.geste)) suivreAgent(x.id); else if (x.geste === 'relire') suivreAgent(x.id, x); else { const n = travailVu.file.find(n => n.id === x.id); if (n) ouvrirLanceur(n); }
  });
  parId('a-nouvelle').addEventListener('click', () => ouvrirLanceur());

  // ---------- Démo ----------
  const faitesDemo = () => ({ faites: [['Écran de pause', 'Projet A', 5], ['Relecture du combat', 'Projet A', 22], ['Sons des salles', 'Projet A', 30], ['Animations de parade', 'Projet A', 49], ['Sauvegarde par salle', 'Projet B', 26], ['Page d\'accueil', 'Projet K', 70]].map(([nom, projet, h], i) => ({ id: 'faite' + i, nom, projet, equipe: i % 2 ? 'codex' : 'claude', t: Math.floor(Date.now() / 6e5) * 6e5 - h * 36e5, texte: 'Tout est prêt.', ouvrable: true })) });
})();
