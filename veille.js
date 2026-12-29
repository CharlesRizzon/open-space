'use strict';
// En haut à gauche : où en est Git dans chaque projet. À envoyer, à récupérer, pas encore commité.
// Chargé avant bureau.js, qui appelle veiller à chaque relevé.
let veilleDessinee = '', gitVu = []; // gitVu : l'état de chaque projet, aussi pour « Projets »
const avances = new Set(); // les projets en train de se mettre à jour
// Rend rien si le projet est à jour, sinon la raison. Aussi pour « Nouvelle tâche ».
async function avancerProjet(projet) {
  if (DEMO) return 'La démo ne touche à aucun projet.';
  try {
    const r = await (await fetch('/api/avancer', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ projet }), signal: AbortSignal.timeout(300000) })).json();
    return r.ok ? '' : r.erreur;
  } catch { return "La mise à jour n'a pas répondu. Regarde l'état du projet avant de réessayer."; }
}
// Ce qu'il y a à dire d'un projet ou d'un dépôt, en mots.
const motsGit = g => [g.commits && `${g.commits} à envoyer`, g.retard && `${g.retard} à récupérer`, g.modifs && `${pluriel(g.modifs, 'fichier')} à commiter`].filter(Boolean).join(' · ');
function veiller(d) {
  gitVu = d.git || [];
  const git = [...gitVu].sort((a, b) => (b.commits + b.retard > 0) - (a.commits + a.retard > 0) || b.commits + b.retard - a.commits - a.retard || a.projet.localeCompare(b.projet, 'fr'));
  const cle = JSON.stringify([git, CLAIR, [...avances]]); if (cle === veilleDessinee) return; veilleDessinee = cle;
  const z = parId('git'); z.hidden = !git.length;
  z.replaceChildren(elt('h2', '', 'Git'), ...git.flatMap(g => {
    const x = elt('p', '', elt('i'), elt('span', '', g.projet)), etat = elt('p', 'g-etat', elt('small', '', motsGit(g))); x.style.setProperty('--projet', nuance(teinte(g.projet)));
    x.title = etat.title = [...g.depots.flatMap(r => [`${g.depots.length > 1 ? `${r.nom}, ` : ''}${r.branche ? `branche ${r.branche}` : 'aucune branche ouverte'} : ${motsGit(r)}`, ...r.copies.map(c => `dont ${c.commits} à envoyer dans la copie ${c.branche}`)]), g.muet && "Le dépôt distant n'a pas répondu : ce qu'il y a à récupérer n'est peut-être pas à jour."].filter(Boolean).join('\n');
    if (!g.retard) return [x, etat];
    const b = elt('button', '', avances.has(g.projet) ? 'Mise à jour…' : 'Mettre à jour'); b.disabled = avances.has(g.projet); b.title = "Récupérer les commits dans ce dossier. Rien de ce que tu as modifié n'est écrasé.";
    b.addEventListener('click', async () => { avances.add(g.projet); veiller(d); const erreur = await avancerProjet(g.projet); avances.delete(g.projet); veilleDessinee = ''; if (erreur) { signaler(erreur); veiller(d); } });
    return [x, etat, b];
  }));
}

// Suivi commun à « Projets » et Réglages > Projets, y compris les dossiers à jour.
let suiviProjets = new Map(), lectureProjetsEnCours = false;
function etatsProjet(depots, git, detail = false) {
  if (!depots) return [];
  if (!depots.length) return [];
  return depots.map(d => {
    // Les envois comprennent aussi les copies des agents. Éviter de compter deux fois la branche ouverte.
    const g = git?.depots.find(r => r.nom === d.nom);
    const aEnvoyer = g?.commits && d.avance === g.commits && ['avance','diverge'].includes(d.etat);
    const avance = d.avance + (aEnvoyer ? ' à envoyer' : ' en avance');
    const v = d.publication, etat = {
      a_jour:'À jour', retard:d.retard + ' à récupérer', avance,
      diverge:d.retard + ' à récupérer · ' + avance,
      local:'Sans dépôt distant', sans_suivi:'Branche sans suivi'
    }[d.etat] || 'À vérifier';
    const reste = motsGit({commits:!aEnvoyer && g?.commits, modifs:g?.modifs || d.modifs,
      retard:d.etat === 'inconnu' && g?.retard});
    const dossier = elt('span', 'suivi-git a-git', elt('strong', '', 'Git'), [etat,reste].filter(Boolean).join(' · '));
    dossier.dataset.etat = d.etat;
    dossier.title = [d.branche || 'Sans branche', d.suivi && '→ ' + d.suivi, d.modifs && pluriel(d.modifs, 'fichier') + ' à commiter'].filter(Boolean).join(' · ');
    const version = elt('span', 'suivi-version');
    if (v?.version) {
      const position = { exacte:'même révision', incluse:'incluse dans le dossier', retard:'dossier en retard', diverge:'historique différent' }[v.etat];
      const infos = [v.version, position || 'comparaison indisponible', v.installee && 'installée ' + v.installee,
        !detail && Number.isInteger(v.pr) && (v.pr + ' PR à publier'), v.directs && (v.directs + (v.directs === 1 ? ' autre commit' : ' autres commits')),
        v.perimee && 'à vérifier'].filter(Boolean);
      version.append(elt('strong', '', 'Publiée'), infos.join(' · '));
      version.title = [v.branche && 'Branche de publication ' + v.branche, ...infos].filter(Boolean).join(' · ');
    } else {
      version.append(elt('strong', '', 'Publication'), !v ? (document.documentElement.hasAttribute('data-versions') ? 'Vérification…' : 'Non vérifiable') : v.perimee ? 'À vérifier' :
        v.aucune ? 'Aucune sur GitHub' : v.tag ? 'Non vérifiée · tag local ' + v.tag : 'Non vérifiable');
    }
    const branche = [d.branche || 'Sans branche', d.suivi && '→ ' + d.suivi].filter(Boolean).join(' ');
    return elt('span', 'suivi-depot', depots.length > 1 && elt('strong', 'suivi-nom', d.nom), dossier, version,
      detail && elt('span', 'suivi-branche', branche));
  });
}
function montrerSuiviReglages() {
  if (!reglages.open || parId('g-p-projets').hidden) return;
  for (const e of document.querySelectorAll('#g-projets [data-suivi]')) e.replaceChildren(...etatsProjet(suiviProjets.get(e.dataset.suivi), gitVu.find(g => g.projet === e.dataset.suivi)));
}
async function suivreProjets(actualiser) {
  if (lectureProjetsEnCours || document.hidden || (parId('avancement').hidden && (!reglages.open || parId('g-p-projets').hidden))) return;
  lectureProjetsEnCours = true;
  try {
    const projets = DEMO ? suiviDemo() : await (await fetch('/api/suivi-projets' + (actualiser === true ? '?actualiser=1' : ''), {signal:AbortSignal.timeout(8000)})).json();
    const precedent = suiviProjets;
    suiviProjets = new Map(projets.map(p => [p.projet, p.depots]));
    const nom = fichesProjets.nom;
    if (nom && JSON.stringify(precedent.get(nom)) !== JSON.stringify(suiviProjets.get(nom))) fichesProjets.changerDepots();
  } catch {
    for (const depots of suiviProjets.values()) for (const d of depots) {
      d.etat = 'inconnu';
      d.publication = {...d.publication, perimee:true};
    }
  } finally { lectureProjetsEnCours = false; }
  montrerSuiviReglages();
  window.suivreAvancement?.();
}
// Ce relevé local consulte le cache du moteur, sans requête GitHub à chaque passage.
setInterval(suivreProjets, 5000);
document.addEventListener('visibilitychange', suivreProjets);

// ---------- Démo ----------
function suiviDemo() {
  if (demoVersions) {
    const depot = (projet, publication, modifs=0, avance=0) => ({projet, depots:[{nom:projet, branche:'main', suivi:'origin/main',
      etat:avance ? 'avance' : 'a_jour', retard:0, avance, modifs, publication}]});
    return [
      depot('Open Space', {bureau:true,version:'v1.14.0',installee:'1.14.0',etat:'incluse',pr:2}),
      depot('ÉCHO', {version:'v2.10.16',etat:'incluse',pr:1,changements:[
        {titre:'Ajuster la portée du grappin',type:'pr',numero:83,etat:'prete'},
        {titre:'Éclairage des galeries',type:'fusion',numero:82}
      ]},2,1),
      depot('Shuren', {locale:true,tag:'v0.4.0'}), {projet:'Notes',depots:[]}
    ];
  }
  const noms = [...new Set(derniers.map(a => a.projet))].filter(p => p !== 'Hors projet');
  return noms.map((projet, i) => {
    const { retard = 0, commits:avance = 0, modifs = 0 } = gitVu.find(g => g.projet === projet) || {};
    const etat = retard ? 'retard' : avance ? 'avance' : 'a_jour';
    const publication = [
      {version:'v2.3.0', etat:'retard', pr:2}, {version:'v1.8.2', etat:'incluse', pr:3},
      {version:'v1.0.0', etat:'exacte', pr:0}, {aucune:true}, {locale:true, tag:'v0.4'}
    ][i % 5];
    return {projet, depots:[{nom:projet, branche:'main', suivi:'origin/main', etat, retard, avance, modifs, publication}]};
  });
}
function veilleDemo(agents) {
  const P = [...new Set(agents.map(x => x.projet))].filter(p => p !== 'Hors projet');
  return { git: P.map((projet, i) => { const commits = [0, 3, 0, 0, 0, 2][i % 6]; const e = { commits, retard: [2, 0, 0, 4, 0, 0][i % 6], modifs: [0, 0, 5, 1, 0, 0][i % 6] }; return { projet, ...e, muet: false, depots: [{ nom: projet, branche: 'main', copies: [], ...e }] }; }).filter(g => g.commits + g.retard + g.modifs) };
}
