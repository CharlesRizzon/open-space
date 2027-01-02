'use strict';
// La semaine choisie dans « Projets » : l'activité par projet, les commits, les reprises et le résumé à copier. historique.js la charge et la place.
function bilanReprises(conversations) {
  const reprises = conversations.filter(c => Object.hasOwn(motifsReprise, c.motif));
  const parts = Object.keys(motifsReprise).map(m => [m, reprises.filter(c => c.motif === m).length]).filter(([, n]) => n).sort((a, b) => b[1] - a[1]);
  const connus = parts.filter(([m]) => m !== 'sans');
  const dominant = connus.length && connus[0][1] !== connus[1]?.[1] ? connus[0][0] : '';
  return { reprises, parts, dominant };
}
const semaineProjets = (() => {
  const VUS = 4, PROJETS_COPIES = 8;
  const conseils = {
    test: 'Dès le départ, indique le geste à tester et demande le résultat après le dernier changement.',
    objectif: 'Donne dès le départ un exemple du résultat attendu.',
    regression: 'Précise ce qui doit continuer à fonctionner et demande un test qui le vérifie.',
    autre: 'Décris ce qui a manqué avec un exemple avant de relancer la tâche.'
  };
  function bornes(decalage) {
    const d = new Date(lundiDe(Date.now()));
    d.setDate(d.getDate() + 7 * decalage);
    const de = +d;
    d.setDate(d.getDate() + 7);
    return { de, a: +d };
  }
  function dates(decalage) {
    const { de, a } = bornes(decalage), debut = new Date(de), fin = new Date(a - 1);
    const jour = d => d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' });
    return `du ${debut.getMonth() === fin.getMonth() ? debut.getDate() : jour(debut)} au ${jour(fin)}`;
  }
  const chiffres = (p, reprises = 0) => [pluriel(p.demandes, 'demande'), pluriel(p.conversations.length, 'conversation'),
    p.commits.length && pluriel(p.commits.length, 'commit'), reprises && pluriel(reprises, 'reprise'),
    p.pannes && pluriel(p.pannes, 'panne')].filter(Boolean).join(' · ');
  const parActivite = l => [...l].sort((a, b) => b.demandes - a.demandes);
  function barre(projet, part) {
    const x = elt('i', 's-barre');
    x.style.setProperty('--projet', nuance(projet === 'Hors projet' ? GRIS : teinte(projet)));
    x.style.setProperty('--part', part);
    return x;
  }
  function plus(texte, action, actif) {
    const b = elt('button', 'plus', texte);
    b.dataset.fiche = action;
    b.setAttribute('aria-pressed', actif);
    return b;
  }

  // Tous les projets : une ligne chacun, le plus sollicité d'abord.
  function activite(l) {
    const max = Math.max(1, ...l.map(p => p.demandes));
    const total = { demandes: 0, pannes: 0, conversations: [], commits: [] };
    const lignes = parActivite(l).map(p => {
      total.demandes += p.demandes; total.pannes += p.pannes;
      total.conversations.push(...p.conversations); total.commits.push(...p.commits);
      const b = elt('button', '', elt('b', '', p.nom), elt('span', '', chiffres(p, bilanReprises(p.conversations).reprises.length)),
        barre(p.nom, p.demandes / max), elt('span', '', '›'));
      b.dataset.semaine = p.nom;
      b.style.setProperty('--projet', couleurProjet(p.nom));
      b.onclick = () => afficherProjet(p.nom);
      return b;
    });
    return [elt('h3', '', 'Activité par projet'), elt('p', 'a-indication', chiffres(total)), elt('div', 'a-bilan a-activite', ...regrouperProjets('a-autres-semaine', lignes))];
  }
  // Un projet : ses commits de la semaine, puis les reprises que tu as marquées.
  function fiche(p, tousCommits, seulesReprises) {
    const l = [elt('h3', '', 'Activité de la semaine'), elt('p', 'a-indication', chiffres(p))];
    if (p.commits.length) {
      l.push(elt('h4', '', 'Commits'), elt('ul', 's-commits', ...(tousCommits ? p.commits : p.commits.slice(0, VUS)).map(c => {
        const x = elt('li', '', c.titre); x.title = c.titre; return x;
      })));
      const n = p.commits.length - VUS;
      if (n > 0) l.push(plus(tousCommits ? 'Réduire' : n > 1 ? `Voir les ${n} autres` : "Voir l'autre", 'commits-semaine', tousCommits));
    }
    const { reprises, parts, dominant } = bilanReprises(p.conversations), n = reprises.length;
    if (!n) return l;
    const zone = elt('div', 's-motifs', elt('b', '', `${n === 1 ? '1 tâche reprise' : n + ' tâches reprises'} sur ${p.conversations.length}`),
      elt('small', '', 'Une tâche par conversation de la semaine. Seules tes reprises marquées comptent.'));
    for (const [motif, nombre] of parts) zone.append(elt('div', 's-motif', elt('span', '', motifsReprise[motif]), barre(p.nom, nombre / n), elt('b', '', nombre)));
    if (dominant) zone.append(elt('div', '', elt('b', '', 'Pour la prochaine tâche · '), conseils[dominant]));
    zone.append(plus(seulesReprises ? 'Toutes les conversations' : n === 1 ? 'Voir la reprise' : `Voir les ${n} reprises`, 'reprises', seulesReprises));
    return [...l, zone];
  }

  // Un message d'équipe : dix lignes au plus, un titre compris.
  function texte(l, decalage, nom) {
    const court = s => { const t = String(s || 'Sans titre').replace(/\s+/g, ' ').trim(); return t.length > 90 ? t.slice(0, 89).trimEnd() + '…' : t; };
    const extrait = (titres, n) => {
      const vus = titres.slice(0, n).map(court), reste = titres.length - vus.length;
      if (reste) vus[vus.length - 1] += ` (et ${reste} ${reste > 1 ? 'autres' : 'autre'})`;
      return vus;
    };
    const conversations = p => parActivite(p.conversations).map(c => c.nom), commits = p => [...new Set(p.commits.map(c => c.titre))];
    if (nom) {
      const [p] = l, faits = extrait(commits(p), VUS);
      return [`${nom}, semaine ${dates(decalage)} (${chiffres(p)})`, ...extrait(conversations(p), VUS).map(x => '- ' + x),
        ...(faits.length ? ['Commits :', ...faits.map(x => '- ' + x)] : [])].join('\n');
    }
    const reste = l.length - PROJETS_COPIES;
    return [`Semaine ${dates(decalage)}`, ...parActivite(l).slice(0, PROJETS_COPIES).map(p => {
      const faits = extrait(commits(p), 2);
      return `- ${p.nom} (${chiffres(p)}) : ${extrait(conversations(p), 2).join(' ; ')}${faits.length ? '. Commits : ' + faits.join(' ; ') : ''}`;
    }), ...(reste > 0 ? [`- Et ${pluriel(reste, 'autre')} ${reste > 1 ? 'projets' : 'projet'}`] : [])].join('\n');
  }

  function demo(decalage) {
    const { de, a } = bornes(decalage), noms = demoVersions ? ['Open Space', 'ÉCHO'] : ['Projet A', 'Projet B'];
    const c = (i, nom, demandes, pannes = 0) => {
      const id = 'demo' + i, connu = { demo0: 'test', demo1: 'objectif', demo3: 'test' }[id];
      return { id, nom, equipe: i % 2 ? 'codex' : 'claude', demandes, pannes, ouvrable: true, t: Math.max(de, Math.min(Date.now(), a - 1) - (i + 1) * 5 * 36e5),
        motif: reprisesDemo.get(de + '|' + id) ?? (decalage ? undefined : connu) };
    };
    const projets = [
      [noms[0], [c(0, 'Écran de pause', 9), c(1, 'Relecture du combat', 6, 1), c(2, 'Sons des salles', 4), c(3, 'Animations de parade', 3), c(4, 'Corrections du menu', 2)],
        ['Ajoute le menu pause', 'Corrige le volume après une cinématique', 'Accorde les sons de chaque salle', 'Adoucit la parade', 'Range le menu', 'Relit les textes']],
      [noms[1], [c(5, 'Sauvegarde par salle', 7)], []]
    ].map(([nom, conversations, commits]) => ({ nom, conversations, commits: commits.map(titre => ({ t: de, titre })),
      demandes: conversations.reduce((n, x) => n + x.demandes, 0), pannes: conversations.reduce((n, x) => n + x.pannes, 0) }));
    return { de, a, projets, etat: { enCours: false } };
  }
  return { dates, activite, fiche, texte, demo };
})();
