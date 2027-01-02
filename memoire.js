'use strict';
// La mémoire des agents, dans le sous-onglet « Mémoire » de « Projets » : l'arbre du projet choisi, ou toutes les mémoires du PC. La fiche ouverte se lit à droite.
const memoiresProjets = (() => {
  const vue = parId('a-memoire'), corps = parId('m-corps'), arbre = parId('m-arbre'), lecteur = parId('m-fiche'), cherche = parId('m-cherche');
  const e = (n, k, ...c) => { const x = document.createElement(n); if (k) x.className = k; x.append(...c.filter(v => v !== null && v !== undefined && v !== '' && v !== false)); return x; };
  const bouton = (k, action, valeur, ...c) => { const b = e('button', k, ...c); b.type = 'button'; b.dataset[action] = valeur; return b; };
  const nb = n => n < 1000 ? String(n) : `${(n / 1000).toFixed(n < 10000 ? 1 : 0).replace('.', ',')} k`, age = t => { const a = passe(Date.now() - t); return a === "à l'instant" ? a : `il y a ${a}`; };
  const nbFiches = n => `${n} fiche${n > 1 ? 's' : ''}`, couleur = p => couleurProjet(p.commun ? '' : p.nom);
  // `projet` : celui de la page, vide pour « Tous les projets ». `choisie` : la mémoire ouverte depuis la liste complète, y compris celle d'un projet dont le dossier a disparu.
  let projets = null, projet = '', choisie = '', ouverte = null, trouvees = null, panne = false, plies = new Map(), demande = 0, lecture = 0, recherche = 0, delai, clair = null;

  async function ouvrir(nom) {
    if (nom !== projet) { projet = nom; choisie = ''; cherche.value = ''; trouvees = null; fermerFiche(); }
    dessiner();
    if (projets && ouverte) return; // une nouvelle lecture renumérote les fiches
    const n = ++lecture;
    try { const l = DEMO ? demoMemoires() : await lire('memoires', 15000); if (n !== lecture || ouverte) return; projets = l; panne = false; } catch { if (n !== lecture) return; panne = !projets; }
    if (cherche.value.trim()) chercher(); else dessiner();
  }
  async function lire(url, ms = 15000) { const r = await fetch('/api/' + url, { signal: AbortSignal.timeout(ms) }); if (!r.ok) throw new Error(); return r.json(); }

  let ordre = '', rang = new Map();
  const alertes = p => [p.introuvable && e('span', 'm-alerte', 'Dossier introuvable'), p.alertes > 0 && e('span', 'm-alerte', `${p.alertes} à revoir`)];
  function dessiner() {
    const p = projets?.find(p => p.nom === (projet || choisie)), focus = arbre.contains(document.activeElement) && { ...document.activeElement.dataset };
    vue.style.setProperty('--projet', p ? couleur(p) : 'var(--doux)');
    parId('m-total').textContent = projet ? p ? nbFiches(p.total) : '' : projets?.length ? nbFiches(projets.reduce((s, p) => s + p.total, 0)) : '';
    const resume = parId('m-resume'); resume.title = '';
    if (panne) resume.replaceChildren('Les mémoires sont illisibles pour le moment.');
    else if (!projets) resume.replaceChildren('Lecture…');
    else if (projet && !p) resume.replaceChildren('Claude et Codex n’ont rien retenu sur ce projet.');
    else if (!projets.length) resume.replaceChildren('Aucune mémoire trouvée pour Claude ou Codex sur ce PC.');
    else if (projet) { resume.replaceChildren(...poids(p), ...alertes(p).filter(Boolean)); resume.title = AIDE; }
    else resume.replaceChildren('Ce que Claude et Codex relisent d’une conversation à l’autre.');
    corps.hidden = !projets?.length || !!projet && !p;
    if (corps.hidden || vue.hidden) return;
    cherche.placeholder = projet || choisie ? 'Chercher dans cette mémoire' : 'Chercher dans toutes les mémoires'; cherche.setAttribute('aria-label', cherche.placeholder);
    const q = cherche.value.trim();
    if (q && !trouvees) return;
    const liste = p ? [] : [...projets].sort((a, b) => (rang.get(a.nom) ?? Infinity) - (rang.get(b.nom) ?? Infinity) || b.maj - a.maj);
    const contenu = p ? branches(p) : q ? liste.map(p => { const l = branches(p); return l.length && noeud(p.nom + '|', p.nom, '', compter(p), l, false); }).filter(Boolean) :
      [...liste.filter(x => x.commun).map(ligne), ...regrouperProjets('m-autres', liste.filter(x => !x.commun).map(ligne))];
    const retour = !projet && p && e('div', 'm-choisie', bouton('', 'retour', '1', '‹ Toutes les mémoires'), e('strong', '', p.nom), ...poids(p), ...alertes(p));
    arbre.replaceChildren(...[retour, ...(contenu.length ? contenu : [e('p', 'a-indication', `Aucune fiche ne contient « ${q} ».`)])].filter(Boolean));
    marquer();
    if (focus) for (const k of ['pli', 'fiche', 'memoire']) if (focus[k]) arbre.querySelector(`[data-${k}="${CSS.escape(focus[k])}"]`)?.focus({ preventScroll: true });
  }
  const AIDE = 'Consignes et index lus avant ton premier message, partie commune comprise. Estimation.';
  const poids = p => [e('span', '', `${p.commun ? 'Chargé partout' : 'Lu à chaque démarrage'} : Claude ≈ ${nb(p.demarrage.claude)} tokens · Codex ≈ ${nb(p.demarrage.codex)}`), p.copies > 0 && e('span', '', `+ ${p.copies} copie${p.copies > 1 ? 's' : ''} identique${p.copies > 1 ? 's' : ''}`)].filter(Boolean);
  function ligne(p) {
    const b = bouton('m-projet', 'memoire', p.nom, e('i', 'm-point'), e('span', 'm-nom', p.nom), e('span', 'm-etats', ...alertes(p)), e('span', 'm-info', `${nbFiches(p.total)}${p.maj ? ` · ${age(p.maj)}` : ''}`), e('span', '', '›'));
    b.style.setProperty('--projet', couleur(p)); return b;
  }
  const garde = f => !trouvees || trouvees.has(f.id), compter = p => p.branches.reduce((s, b) => s + b.groupes.reduce((s, g) => s + g.fiches.filter(garde).length, 0), 0);
  function noeud(k, titre, note, n, enfants, plie, alerte) {
    const b = bouton('m-branche', 'pli', k, e('span', 'm-titre', titre), note && e('span', 'm-note', note), alerte && e('span', 'm-alerte', alerte), e('span', 'm-nombre', String(n))); b.setAttribute('aria-expanded', !plie);
    const d = e('div', 'm-noeud', b); if (!plie) d.append(e('div', 'm-enfants', ...enfants)); return d;
  }
  function feuille(f) { const b = bouton('m-feuille', 'fiche', f.id, e('span', 'm-titre', f.titre), f.alerte && e('span', 'm-alerte', f.alerte), f.maj ? e('span', 'm-age', passe(Date.now() - f.maj)) : ''); b.title = f.desc; return e('div', 'm-noeud', b); }
  function branches(p) {
    const grand = p.total > 40, pli = (k, defaut) => trouvees ? false : plies.get(k) ?? defaut;
    return p.branches.map((b, i) => {
      const gs = b.groupes.map(g => ({ ...g, fiches: g.fiches.filter(garde) })).filter(g => g.fiches.length).sort((x, y) => !!x.titre - !!y.titre), n = gs.reduce((s, g) => s + g.fiches.length, 0); if (!n) return null; const k = [p.nom, i, b.titre].join('|');
      return noeud(k, b.titre, b.note, n, gs.flatMap(g => g.titre ? [noeud(k + '|' + g.titre, g.titre, '', g.fiches.length, g.fiches.map(feuille), pli(k + '|' + g.titre, grand && g.fiches.length > 8))] : g.fiches.map(feuille)), pli(k, grand && n > 30), b.ancien && 'Ancien emplacement');
    }).filter(Boolean);
  }

  // Le moteur cherche dans le titre, la description et le texte de toutes les fiches.
  async function chercher() {
    const q = cherche.value.trim(), n = ++recherche; if (!q) { trouvees = null; dessiner(); return; }
    let l; try { l = DEMO ? chercherDemo(q) : await lire('memoire-cherche?q=' + encodeURIComponent(q)); } catch { if (n === recherche) signaler('La recherche dans les mémoires n’a pas répondu.'); return; }
    if (n === recherche) { trouvees = new Set(l); dessiner(); }
  }

  function marquer(liees = new Set()) { for (const b of arbre.querySelectorAll('.m-feuille')) { b.setAttribute('aria-pressed', b.dataset.fiche === ouverte); b.classList.toggle('m-liee', liees.has(b.dataset.fiche) && b.dataset.fiche !== ouverte); } }
  function fermerFiche() { const id = ouverte, dedans = lecteur.contains(document.activeElement); ouverte = null; demande++; lecteur.hidden = true; marquer(); if (dedans) arbre.querySelector(`[data-fiche="${id}"]`)?.focus({ preventScroll: true }); }
  async function lireFiche(id) {
    if (id === ouverte) { fermerFiche(); return; } const n = ++demande; let f; try { f = DEMO ? ficheDemo(id) : await lire('memoire?id=' + encodeURIComponent(id)); } catch { f = null; } if (n !== demande) return;
    ouverte = id; lecteur.hidden = false; lecteur.scrollTop = 0;
    const fermeture = bouton('rond', 'fermer', '1'); fermeture.title = 'Fermer la fiche'; fermeture.setAttribute('aria-label', 'Fermer la fiche'); fermeture.innerHTML = '<svg viewBox="0 0 24 24"><path d="M7 7l10 10M17 7L7 17"/></svg>';
    if (!f) { marquer(); lecteur.replaceChildren(e('div', 'm-tete', e('h2', '', 'Fiche introuvable'), fermeture), e('p', '', "Elle a peut-être été déplacée. Change d'onglet, puis reviens.")); return; }
    marquer(new Set(Object.values(f.refs)));
    lecteur.replaceChildren(e('div', 'm-tete', e('h2', '', f.titre), fermeture), e('p', 'm-meta', `${f.maj ? `Modifiée ${age(f.maj)} · ` : ''}≈ ${nb(f.jetons)} tokens`), bouton('m-ouvrir', 'ouvrir', id, 'Ouvrir le fichier'), f.desc ? e('p', 'm-desc', f.desc) : '', f.manque.length ? e('p', 'm-manque', `L'index cite des fiches qui n'existent plus : ${f.manque.join(', ')}`) : '', e('div', 'm-texte', ...texte(f.texte, f.refs)), e('p', 'm-chemin', f.chemin));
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

  arbre.addEventListener('click', ev => {
    const d = ev.target.closest('button')?.dataset; if (!d) return;
    if (d.fiche) lireFiche(d.fiche);
    else if (d.memoire || d.retour) { const avant = choisie; choisie = d.memoire || ''; fermerFiche(); dessiner(); arbre.querySelector(d.retour ? `[data-memoire="${CSS.escape(avant)}"]` : '[data-retour]')?.focus({ preventScroll: true }); parId('a-page').scrollTop = 0; }
    else if (d.pli && !trouvees) { plies.set(d.pli, ev.target.closest('button').getAttribute('aria-expanded') === 'true'); dessiner(); }
  });
  lecteur.addEventListener('click', async ev => {
    const d = ev.target.closest('button')?.dataset; if (!d) return;
    if (d.fermer) fermerFiche();
    else if (d.ouvrir) { if (DEMO) signaler('Fichier simulé'); else if (!await envoyer('ouvrirFiche', d.ouvrir)) signaler('Impossible d’ouvrir ce fichier.'); }
    else if (d.fiche) { await lireFiche(d.fiche); arbre.querySelector(`[data-fiche="${d.fiche}"]`)?.scrollIntoView({ block: 'nearest' }); }
  });
  cherche.addEventListener('input', () => { clearTimeout(delai); if (cherche.value.trim()) delai = setTimeout(chercher, 150); else chercher(); });
  addEventListener('keydown', ev => { if (parId('avancement').hidden || vue.hidden || ev.key !== 'Escape' || !cherche.value && !ouverte || document.querySelector('dialog:modal')) return; ev.stopImmediatePropagation(); if (ouverte) fermerFiche(); else { cherche.value = ''; chercher(); } }, true); // sinon, Échap ramène au bureau (onglets.js)
  function montrer(oui, noms) {
    const cle = oui ? JSON.stringify(noms) : '';
    if (vue.hidden !== oui && (!oui || clair === CLAIR && ordre === cle)) return;
    clair = CLAIR; vue.hidden = !oui;
    if (!oui) return fermerFiche();
    ordre = cle;
    rang = new Map(noms.map((nom, i) => [nom, i]));
    dessiner();
  }
  return { ouvrir, montrer };

  // La démonstration ne lit aucune mémoire du PC.
  function demoMemoires() {
    const f = (id, titre, desc, alerte = '') => ({ id, titre, desc, alerte, maj: Date.now() - 864e5, jetons: 240 }), g = (titre, ...fiches) => ({ titre, fiches });
    const p = (nom, total, branches, plus) => ({ nom, total, alertes: 0, copies: 0, maj: Date.now() - 864e5, introuvable: false, commun: false, demarrage: { claude: 1200, codex: 1800 }, branches, ...plus });
    return [p('Commun à tous', 1, [{ titre: 'Consignes', note: '', groupes: [g('', f('m0', 'Claude, partout', 'Lu au démarrage de chaque conversation Claude'))] }], { commun: true }),
      p('Projet A', 3, [{ titre: 'Mémoire Claude', note: '', groupes: [g('', f('m1', 'Index', 'Lu au démarrage de chaque conversation Claude')), g('Son', f('m2', 'Le volume des salles', 'Réglages choisis')), g('Hors index', f('m3', 'Ancien plan', '', 'Hors index'))] }], { alertes: 1 }),
      p('Projet rangé', 1, [{ titre: 'Mémoire Codex', note: '', groupes: [g('', f('m4', 'Le combat', 'Décisions prises'))] }], { introuvable: true })];
  }
  function ficheDemo(id) { const f = demoMemoires().flatMap(p => p.branches).flatMap(b => b.groupes).flatMap(g => g.fiches).find(f => f.id === id); return { ...f, chemin: 'Démonstration', texte: id === 'm1' ? '# Index\n- [Le volume des salles](son.md)' : '## À retenir\n- Une fiche de démonstration.', manque: [], refs: id === 'm1' ? { 'son.md': 'm2' } : {} }; }
  function chercherDemo(q) { return demoMemoires().flatMap(p => p.branches).flatMap(b => b.groupes).flatMap(g => g.fiches).filter(f => `${f.titre} ${f.desc}`.toLowerCase().includes(q.toLowerCase())).map(f => f.id); }
})();
