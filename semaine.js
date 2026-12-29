'use strict';
// Le journal de la semaine : par projet, le temps des agents, les conversations et les commits. À lire, ou à copier pour l'équipe.
function bilanReprises(conversations) {
  const reprises = conversations.filter(c => Object.hasOwn(motifsReprise, c.motif));
  const parts = Object.keys(motifsReprise).map(m => [m, reprises.filter(c => c.motif === m).length]).filter(([, n]) => n).sort((a, b) => b[1] - a[1]);
  const connus = parts.filter(([m]) => m !== 'sans');
  const dominant = connus.length && connus[0][1] !== connus[1]?.[1] ? connus[0][0] : '';
  return { reprises, parts, dominant };
}
(() => {
  const vue = parId('semaine'), corps = parId('s-corps'), titre = parId('s-dates'), suivante = parId('s-apres'), copier = parId('s-copier'), note = parId('s-note'); let decalage = 0, demande = 0, attente = 0, montre = null; const ouverts = new Set(), VUES = 4;
  const duree = ms => { const m = Math.round(ms / 60000); return m < 1 ? "moins d'1 min" : m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${String(m % 60).padStart(2, '0')}` : ''}`; };
  const jour = t => new Date(t).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' }), dates = r => `Du ${new Date(r.de).getMonth() === new Date(r.a - 1).getMonth() ? new Date(r.de).getDate() : jour(r.de)} au ${jour(r.a - 1)}`;
  const chiffres = p => [duree(p.temps), pluriel(p.demandes, 'demande'), p.pannes && pluriel(p.pannes, 'panne'), p.commits.length && pluriel(p.commits.length, 'commit')].filter(Boolean).join(' · ');
  const total = l => ({ temps: l.reduce((n, p) => n + p.temps, 0), demandes: l.reduce((n, p) => n + p.demandes, 0), pannes: l.reduce((n, p) => n + p.pannes, 0), commits: l.flatMap(p => p.commits) });
  function liste(cle, l, ligne) { // les premières, puis tout d'un clic
    const tout = ouverts.has(cle), n = l.length - VUES, b = n > 0 && elt('button', 'plus', tout ? 'Réduire' : n > 1 ? `Voir les ${n} autres` : "Voir l'autre"); if (b) b.dataset.plus = cle;
    return [elt('ul', '', ...(tout ? l : l.slice(0, VUES)).map(x => elt('li', '', ligne(x)))), b];
  }
  const couleur = p => nuance(p.nom === 'Hors projet' ? GRIS : teinte(p.nom)), peindre = (x, p, part) => { x.style.setProperty('--projet', couleur(p)); if (part !== undefined) x.style.setProperty('--part', part); return x; };
  const court = ms => ms < 3570000 ? `${Math.max(1, Math.round(ms / 60000))} min` : `${Math.round(ms / 3600000)} h`, chevron = () => { const m = document.createElement('template'); m.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg>'; return m.content; };
  function enTete(l) {
    const t = total(l), d = elt('dl', ''); d.id = 's-chiffres'; const mot = (n, m) => m + (n > 1 ? 's' : ''), convs = l.reduce((n, p) => n + p.conversations.length, 0);
    d.append(...[[duree(t.temps), 'de travail des agents'], [t.demandes, mot(t.demandes, 'demande')], [convs, mot(convs, 'conversation')], [t.commits.length, mot(t.commits.length, 'commit')], t.pannes && [t.pannes, mot(t.pannes, 'panne')]].filter(Boolean).map(([n, m]) => elt('div', '', elt('dt', '', m), elt('dd', '', n.toLocaleString('fr-FR'))))); return d;
  }
  function semaineEnBarres(r) { // une barre par jour, une couche par projet, dans l'ordre de la liste dessous
    const jours = Array.from({ length: 7 }, (_, i) => { const d = new Date(r.de); d.setDate(d.getDate() + i); return { d, l: r.projets.filter(p => p.jours[i]), t: r.projets.reduce((n, p) => n + p.jours[i], 0) }; }), max = Math.max(1, ...jours.map(j => j.t)), auj = new Date().toDateString();
    const g = elt('div', '', ...jours.map(({ d, l, t }, i) => {
      const nom = d.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric' }), x = elt('div', `s-jour${d.toDateString() === auj ? ' ici' : ''}${t ? '' : ' vide'}`, elt('b', '', !!t && court(t)), elt('div', 's-pile', ...l.map(p => { const c = peindre(elt('i'), p, p.jours[i] / max); c.dataset.p = p.nom; return c; })), elt('span', '', d.toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric' })));
      if (t) { x.tabIndex = 0; x.setAttribute('role', 'img'); x.setAttribute('aria-label', `${nom} : ${duree(t)}. ${l.map(p => `${p.nom} ${duree(p.jours[i])}`).join(', ')}`); x.append(elt('div', 's-bulle', elt('strong', '', `${nom[0].toUpperCase()}${nom.slice(1)} · ${duree(t)}`), elt('ul', '', ...[...l].sort((a, b) => b.jours[i] - a.jours[i]).map(p => elt('li', '', peindre(elt('i', 's-point'), p), elt('em', '', p.nom), duree(p.jours[i])))))); }
      return x;
    })); g.id = 's-jours'; return g;
  }
  const conseils = {
    test: 'Dès le départ, indique le geste à tester et demande le résultat après le dernier changement.',
    objectif: 'Donne un exemple du résultat attendu et épingle-le comme critère de réussite.',
    regression: 'Précise ce qui doit continuer à fonctionner et demande un test qui le vérifie.',
    autre: 'Décris ce qui a manqué avec un exemple avant de relancer la tâche.'
  };
  function ligneConversation(c) {
    const b = elt('button', 's-conv', elt('span', '', c.nom), elt('small', '', [c.pannes && pluriel(c.pannes, 'panne'), duree(c.temps)].filter(Boolean).join(' · ')));
    b.dataset.id = c.id; b.disabled = !c.ouvrable;
    b.title = [c.nom, nomIA(c.equipe), pluriel(c.demandes, 'demande'), !c.ouvrable && "ne peut pas être ouverte d’ici"].filter(Boolean).join(' · ');
    const r = montre;
    const choix = choixReprise(c, motif => {
      if (montre !== r || r.etat?.enCours) { if (!vue.hidden) charger(); return; }
      c.motif = motif; dessiner();
      for (const x of corps.querySelectorAll('select')) if (x.dataset.id === c.id) { x.focus({ preventScroll: true }); break; }
    });
    choix.dataset.id = c.id;
    return elt('div', 's-reprise', b, choix);
  }
  function suiviReprises(p, bilan) {
    const { reprises, parts, dominant } = bilan, n = reprises.length;
    const titre = n === 1 ? '1 tâche reprise' : n + ' tâches reprises';
    const zone = elt('div', 's-motifs', elt('b', '', titre + ' sur ' + p.conversations.length),
      elt('small', '', 'Une tâche par conversation de la semaine. Seules tes reprises marquées comptent.'));
    for (const [motif, nombre] of parts) {
      const barre = peindre(elt('i', 's-barre'), p, nombre / n);
      zone.append(elt('div', 's-motif', elt('span', '', motifsReprise[motif]), barre, elt('b', '', nombre)));
    }
    if (dominant) zone.append(elt('div', '', elt('b', '', 'Pour la prochaine tâche · '), conseils[dominant]));
    const cle = 'reprises|' + p.nom, filtre = n && ouverts.has(cle);
    if (n) {
      const b = elt('button', 'plus', filtre ? 'Toutes les conversations' : n === 1 ? 'Voir la reprise' : 'Voir les ' + n + ' reprises');
      b.dataset.plus = cle; b.setAttribute('aria-pressed', !!filtre); zone.append(b);
    }
    return [zone, ...liste(filtre ? 'liste|' + cle : p.nom, filtre ? reprises : p.conversations, ligneConversation).filter(Boolean)];
  }
  function projet(p, max) { // une ligne ; ses conversations et ses commits d'un clic
    const bilan = bilanReprises(p.conversations), n = bilan.reprises.length;
    const cle = 'projet|' + p.nom, ouvert = ouverts.has(cle), b = elt('button', 's-projet', elt('i', 's-point'), elt('b', '', p.nom), elt('small', '', [pluriel(p.demandes, 'demande'), pluriel(p.conversations.length, 'conversation'), n && pluriel(n, 'reprise'), p.commits.length && pluriel(p.commits.length, 'commit'), p.pannes && pluriel(p.pannes, 'panne')].filter(Boolean).join(' · ')), elt('i', 's-barre'), elt('span', 's-temps', duree(p.temps)), chevron());
    b.dataset.plus = cle; b.setAttribute('aria-expanded', ouvert); const s = peindre(elt('section', '', b), p, p.temps / max); s.dataset.p = p.nom; if (!ouvert) return s;
    const d = elt('div', 's-detail', ...suiviReprises(p, bilan));
    if (p.commits.length) d.append(elt('h4', '', 'Commits'), ...liste(p.nom + '|commits', p.commits, c => { const x = elt('span', 's-commit', c.titre); x.title = c.titre; return x; }).filter(Boolean)); s.append(d); return s;
  }
  function dessiner() {
    const r = montre, l = r.projets; titre.textContent = dates(r).toLowerCase(); suivante.disabled = !decalage; copier.disabled = !l.length || !!r.etat?.enCours;
    note.textContent = r.erreur ? "Le journal n'a pas pu être lu. Réessaie dans un instant." : r.etat?.enCours ? `Lecture des conversations : ${r.etat.fait} sur ${r.etat.total}. Chiffres provisoires.` : l.length ? '' : 'Aucune conversation cette semaine-là.';
    corps.replaceChildren(...(l.length ? [enTete(l), elt('h3', '', 'Jour par jour', elt('small', '', "Le temps des agents s'additionne quand ils travaillent ensemble")), semaineEnBarres(r), elt('h3', '', 'Par projet'), ...l.map(p => projet(p, Math.max(1, l[0].temps)))] : []));
  }
  function viser(e) { // le projet survolé ressort dans les barres
    const n = e.type === 'pointerleave' ? undefined : e.target.closest('section')?.dataset.p, g = parId('s-jours'); if (!g) return;
    g.classList.toggle('vise', !!n); for (const i of g.querySelectorAll('i[data-p]')) i.classList.toggle('vu', i.dataset.p === n);
  }
  async function charger() {
    const n = ++demande; clearTimeout(attente); let r;
    try { const x = DEMO ? semaineDemo() : await (await fetch('/api/semaine?decalage=' + decalage, { signal: AbortSignal.timeout(40000) })).json(); r = x; } catch { r = { projets: [], de: montre?.de || Date.now(), a: montre?.a || Date.now(), erreur: true }; }
    if (n !== demande || vue.hidden) return; for (const [p, c] of r.couleurs || []) rangs.set(p, c); montre = r; dessiner();
    if (r.etat?.enCours) attente = setTimeout(charger, r.etat.total > 20 ? 3000 : 500); // même un seul journal peut arriver par morceaux
  }
  const changer = n => { decalage = Math.min(0, decalage + n); ouverts.clear(); copier.disabled = true; note.textContent = 'Lecture…'; charger(); };
  function enTexte() { // pour un message d'équipe
    return [`Semaine ${dates(montre).toLowerCase()}`, ...montre.projets.map(p => [`\n${p.nom} (${chiffres(p)})`, ...p.conversations.map(c => `- ${c.nom}`), ...(p.commits.length ? ['Commits :', ...p.commits.map(c => `- ${c.titre}`)] : [])].join('\n'))].join('\n');
  }
  VUES_ONGLETS.semaine = { arriver: () => { if (!montre) note.textContent = 'Lecture…'; charger(); }, quitter: () => { clearTimeout(attente); demande++; } }; // on retrouve la semaine et les projets ouverts, avec les chiffres du moment
  document.addEventListener('visibilitychange', () => { if (!document.hidden && !vue.hidden) charger(); });
  parId('s-avant').addEventListener('click', () => changer(-1)); suivante.addEventListener('click', () => changer(1));
  copier.addEventListener('click', async () => { try { await navigator.clipboard.writeText(enTexte()); copier.textContent = 'Copié'; } catch { copier.textContent = 'Réessaie'; } setTimeout(() => { copier.textContent = 'Copier'; }, 2500); });
  corps.addEventListener('click', async e => {
    const b = e.target.closest('button'); if (!b) return; const k = b.dataset.plus;
    if (k) { ouverts.has(k) ? ouverts.delete(k) : ouverts.add(k); dessiner(); corps.querySelector(`[data-plus="${CSS.escape(k)}"]`)?.focus({ preventScroll: true }); }
    else if (!await envoyer('ouvrirTrouve', b.dataset.id)) note.textContent = "Cette conversation n'a pas pu être ouverte.";
  });
  for (const t of ['pointerover', 'pointerleave', 'focusin']) corps.addEventListener(t, viser);

  // ---------- Démo ----------
  function semaineDemo() {
    const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - (d.getDay() + 6) % 7 + 7 * decalage); const de = d.getTime(), c = (i, nom, min, pannes = 0) => ({ id: 'demo' + i, nom, equipe: i % 2 ? 'codex' : 'claude', temps: min * 60000, jours: [.3, .1, .25, .2, .15, 0, 0].map((_, j, l) => l[(j + i) % 5] * (j < 5) * min * 60000), demandes: 2 + i, pannes, ouvrable: true });
    const projets = [['Projet A', [c(0, 'Écran de pause', 210), c(1, 'Relecture du combat', 95, 1), c(2, 'Sons des salles', 40), c(3, 'Animations de parade', 32), c(4, 'Corrections du menu', 12)], ['Ajoute le menu pause', 'Corrige le volume après une cinématique']], ['Projet B', [c(5, 'Sauvegarde par salle', 74)], []]].map(([nom, conversations, l]) => ({ nom, conversations, commits: l.map(titre => ({ t: de, titre })), temps: conversations.reduce((n, x) => n + x.temps, 0), jours: Array.from({ length: 7 }, (_, j) => conversations.reduce((n, x) => n + x.jours[j], 0)), demandes: conversations.reduce((n, x) => n + x.demandes, 0), pannes: conversations.reduce((n, x) => n + x.pannes, 0) }));
    for (const p of projets) for (const x of p.conversations) {
      x.t = de;
      x.motif = reprisesDemo.get(de + '|' + x.id) ?? (!decalage && ({ demo0: 'test', demo1: 'objectif', demo3: 'test' })[x.id]);
    }
    return { de, a: de + 7 * 864e5, projets };
  }
})();
