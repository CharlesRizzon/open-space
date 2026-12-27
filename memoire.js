// Vue mémoire : les projets à gauche, l'arbre du projet au centre, la fiche choisie à droite.
(() => {
  const $ = id => document.getElementById(id), vue = $('memoire'), liste = $('m-projets'), arbre = $('m-arbre'), lecteur = $('m-fiche'), cherche = $('m-cherche');
  const e = (n, k, ...c) => { const x = document.createElement(n); if (k) x.className = k; x.append(...c.filter(v => v !== null && v !== undefined && v !== '')); return x; };
  const nb = n => n < 1000 ? String(n) : `${(n / 1000).toFixed(n < 10000 ? 1 : 0).replace('.', ',')} k`, age = t => { const a = passe(Date.now() - t); return a === "à l'instant" ? a : `il y a ${a}`; };
  const couleur = p => p.commun || p.rang === undefined ? (CLAIR ? '#5b6877' : '#aea6d6') : nuance(teinte(p.nom));
  let projets = [], nom = null, ouverte = null, plies = new Map(), demande = 0;

  async function ouvrir() {
    cherche.value = '';
    if (!projets.length) arbre.replaceChildren(e('p', 'm-vide', 'Lecture des mémoires…'));
    try { projets = DEMO ? [] : await (await fetch('/api/memoires', { signal: AbortSignal.timeout(15000) })).json(); } catch { arbre.replaceChildren(e('p', 'm-vide', "Les mémoires sont illisibles pour le moment. Change d'onglet, puis reviens.")); return; }
    if (!projets.length) { liste.replaceChildren(); arbre.replaceChildren(e('p', 'm-vide', 'Aucune mémoire trouvée pour Claude ou Codex sur ce PC.')); return; }
    const d = derniers.find(a => a.id === choisi)?.projet; choisirProjet([d, nom, projets.find(p => !p.commun)?.nom, projets[0].nom].find(n => projets.some(p => p.nom === n)));
  }

  function choisirProjet(n) { if (n !== nom) { fermerFiche(); arbre.scrollTop = 0; } nom = n; dessinerListe(); dessinerArbre(); }
  function dessinerListe() {
    liste.replaceChildren(...projets.map(p => {
      const b = e('button', 'm-projet', e('i', 'm-point'), e('span', 'm-nom', p.nom), e('span', 'm-info', `${p.total} fiche${p.total > 1 ? 's' : ''}${p.maj ? ` · ${age(p.maj)}` : ''}`)); b.type = 'button'; b.dataset.projet = p.nom; b.style.setProperty('--projet', couleur(p)); b.setAttribute('aria-current', p.nom === nom);
      if (p.alertes) b.append(e('span', 'm-alerte', String(p.alertes))); return b;
    }));
  }
  const cle = (...m) => [nom, ...m].join('|');
  function dessinerArbre() {
    const p = projets.find(p => p.nom === nom); if (!p) return; const mots = cherche.value.trim().toLowerCase().split(/\s+/).filter(Boolean), garde = f => mots.every(m => `${f.titre} ${f.desc}`.toLowerCase().includes(m));
    vue.style.setProperty('--projet', couleur(p)); const grand = p.total > 40;
    const pli = (k, defaut) => mots.length ? false : plies.get(k) ?? defaut;
    const feuille = f => { const b = e('button', 'm-feuille', e('span', 'm-titre', f.titre), f.alerte && e('span', 'm-alerte', f.alerte), f.maj ? e('span', 'm-age', passe(Date.now() - f.maj)) : ''); b.type = 'button'; b.dataset.fiche = f.id; b.title = f.desc; b.setAttribute('aria-pressed', f.id === ouverte); return e('div', 'm-noeud', b); };
    const noeud = (k, titre, note, n, enfants, plie) => { const b = e('button', 'm-branche', e('span', 'm-titre', titre), note && e('span', 'm-note', note), e('span', 'm-nombre', String(n))); b.type = 'button'; b.dataset.pli = k; b.setAttribute('aria-expanded', !plie); const d = e('div', 'm-noeud', b); if (!plie) d.append(e('div', 'm-enfants', ...enfants)); return d; };
    let trouve = 0; const branches = p.branches.map((b, i) => {
      const gs = b.groupes.map(g => ({ ...g, fiches: g.fiches.filter(garde) })).filter(g => g.fiches.length).sort((x, y) => !!x.titre - !!y.titre), n = gs.reduce((s, g) => s + g.fiches.length, 0); trouve += n; if (!n) return null; const k = cle(i, b.titre);
      return noeud(k, b.titre, b.note, n, gs.flatMap(g => g.titre ? [noeud(k + '|' + g.titre, g.titre, '', g.fiches.length, g.fiches.map(feuille), pli(k + '|' + g.titre, grand && g.fiches.length > 8))] : g.fiches.map(feuille)), pli(k, false));
    }).filter(Boolean);
    const racine = e('div', 'm-racine', e('strong', '', p.nom), e('span', '', `${p.total} fiche${p.total > 1 ? 's' : ''}`)), d = p.demarrage;
    racine.append(e('span', 'm-poids', p.commun ? 'Chargé partout' : 'Lu à chaque démarrage'), e('span', '', `Claude ≈ ${nb(d.claude)} tokens`), e('span', '', `Codex ≈ ${nb(d.codex)} tokens`)); racine.title = p.commun ? '' : 'Consignes et index lus avant ton premier message, partie commune comprise. Estimation.';
    if (p.copies) racine.append(e('span', 'm-copies', `+ ${p.copies} copie${p.copies > 1 ? 's' : ''} identique${p.copies > 1 ? 's' : ''}`));
    arbre.replaceChildren(trouve ? e('div', 'm-noeud m-tronc', racine, e('div', 'm-enfants', ...branches)) : e('p', 'm-vide', `Aucune fiche de ${p.nom} ne contient « ${cherche.value.trim()} ».`));
  }

  function fermerFiche() { ouverte = null; demande++; lecteur.hidden = true; for (const b of arbre.querySelectorAll('.m-feuille')) { b.setAttribute('aria-pressed', false); b.classList.remove('m-liee'); } }
  async function lireFiche(id) {
    if (id === ouverte) { fermerFiche(); return; } const n = ++demande; let f; try { const r = await fetch('/api/memoire?id=' + encodeURIComponent(id)); f = r.ok && await r.json(); } catch { f = null; } if (n !== demande) return;
    ouverte = id; lecteur.hidden = false; lecteur.scrollTop = 0;
    const fermeture = e('button', 'rond'); fermeture.type = 'button'; fermeture.dataset.fermer = '1'; fermeture.title = 'Fermer la fiche'; fermeture.setAttribute('aria-label', 'Fermer la fiche'); fermeture.innerHTML = '<svg viewBox="0 0 24 24"><path d="M7 7l10 10M17 7L7 17"/></svg>';
    if (!f) { lecteur.replaceChildren(e('div', 'm-tete', e('h2', '', 'Fiche introuvable'), fermeture), e('p', '', "Elle a peut-être été déplacée. Change d'onglet, puis reviens.")); return; }
    const liees = new Set(Object.values(f.refs)); for (const b of arbre.querySelectorAll('.m-feuille')) { b.setAttribute('aria-pressed', b.dataset.fiche === id); b.classList.toggle('m-liee', liees.has(b.dataset.fiche) && b.dataset.fiche !== id); }
    const chemin = e('p', 'm-chemin', f.chemin); lecteur.replaceChildren(e('div', 'm-tete', e('h2', '', f.titre), fermeture), e('p', 'm-meta', `${f.maj ? `Modifiée ${age(f.maj)} · ` : ''}≈ ${nb(f.jetons)} tokens`), f.desc ? e('p', 'm-desc', f.desc) : '', f.manque.length ? e('p', 'm-manque', `L'index cite des fiches qui n'existent plus : ${f.manque.join(', ')}`) : '', e('div', 'm-texte', ...texte(f.texte, f.refs)), chemin);
  }
  // Mise en forme simple : titres, listes, code, gras et liens entre fiches. Tout passe par du texte, jamais par du HTML.
  function enLigne(s, refs) {
    const r = []; let i = 0; for (const m of s.matchAll(/`([^`]+)`|\*\*(.+?)\*\*|\[([^\]]+)\]\(([^)]+)\)|\[\[([^\]|]+)[^\]]*\]\]/g)) {
      if (m.index > i) r.push(s.slice(i, m.index)); i = m.index + m[0].length; if (m[1]) { r.push(e('code', '', m[1])); continue; } if (m[2]) { r.push(e('b', '', ...enLigne(m[2], refs))); continue; }
      const n = (m[4] || m[5]).split('/').pop().replace(/(\.md)?$/, '.md'), id = refs[n]; if (id) { const b = e('button', 'm-lien', m[3] || m[5].replace(/-/g, ' ')); b.type = 'button'; b.dataset.fiche = id; r.push(b); } else r.push(m[3] || m[5]);
    } if (i < s.length) r.push(s.slice(i)); return r;
  }
  function texte(t, refs) {
    const r = []; let ul = null, para = null, code = null; const finir = () => { ul = para = null; };
    for (const l of t.split(/\r?\n/)) {
      if (/^\s*```/.test(l)) { if (code) code = null; else { finir(); code = e('pre', ''); r.push(code); } continue; } if (code) { code.append(l + '\n'); continue; }
      if (!l.trim()) { finir(); continue; } let m;
      if (m = l.match(/^(#+)\s+(.+)/)) { finir(); r.push(e(m[1].length < 3 ? 'h3' : 'h4', '', ...enLigne(m[2], refs))); }
      else if (/^\s*\|/.test(l)) { finir(); if (!/^[\s|:-]+$/.test(l)) r.push(e('p', 'm-ligne', ...enLigne(l.trim().replace(/^\||\|$/g, '').split('|').map(c => c.trim()).join('  ·  '), refs))); }
      else if (m = l.match(/^(\s*)(?:[-*]|\d+[.)])\s+(.+)/)) { para = null; if (!ul) r.push(ul = e('ul', '')); const li = e('li', '', ...enLigne(m[2], refs)); if (m[1].length > 1) li.style.marginLeft = '16px'; ul.append(li); }
      else if (ul && /^\s+/.test(l)) ul.lastChild.append(' ', ...enLigne(l.trim(), refs));
      else { ul = null; if (para) para.append(' ', ...enLigne(l.trim(), refs)); else r.push(para = e('p', '', ...enLigne(l.trim(), refs))); }
    } return r;
  }

  VUES_ONGLETS.memoire = { arriver: ouvrir };
  liste.addEventListener('click', ev => { const b = ev.target.closest('button'); if (b) { const n = b.dataset.projet; choisirProjet(n); liste.querySelector(`[data-projet="${CSS.escape(n)}"]`)?.focus({ preventScroll: true }); } });
  arbre.addEventListener('click', ev => { const b = ev.target.closest('button'); if (!b) return; if (b.dataset.fiche) { lireFiche(b.dataset.fiche); return; } const k = b.dataset.pli; if (cherche.value.trim()) return; plies.set(k, b.getAttribute('aria-expanded') === 'true'); dessinerArbre(); if (ouverte) for (const x of arbre.querySelectorAll('.m-feuille')) x.setAttribute('aria-pressed', x.dataset.fiche === ouverte); arbre.querySelector(`[data-pli="${CSS.escape(k)}"]`)?.focus({ preventScroll: true }); });
  lecteur.addEventListener('click', ev => { const b = ev.target.closest('button'); if (!b) return; if (b.dataset.fermer) { fermerFiche(); return; } lireFiche(b.dataset.fiche).then(() => arbre.querySelector(`[data-fiche="${b.dataset.fiche}"]`)?.scrollIntoView({ block: 'nearest' })); });
  cherche.addEventListener('input', dessinerArbre);
  addEventListener('keydown', ev => { if (vue.hidden || ev.key !== 'Escape' || !cherche.value && !ouverte || document.querySelector('dialog[open]')) return; ev.stopImmediatePropagation(); if (cherche.value) { cherche.value = ''; dessinerArbre(); } else fermerFiche(); }, true); // sinon, Échap ramène au bureau (onglets.js)
})();
