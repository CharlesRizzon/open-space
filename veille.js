'use strict';
// Où en est Git dans chaque projet, pour « Projets » et Réglages. Lecture seule : envoyer et fusionner se demandent à un agent, récupérer se fait dans « Nouvelle tâche ».
// Chargé avant bureau.js, qui appelle veiller à chaque relevé.
let gitVu = [];
// Ce qu'il y a à dire d'un projet ou d'un dépôt, en mots.
const motsGit = g => [g.commits && `${g.commits} à envoyer`, g.retard && `${g.retard} à récupérer`, g.modifs && `${pluriel(g.modifs, 'fichier')} à commiter`].filter(Boolean).join(' · ');
function veiller(d) { gitVu = d.git || []; }

// Suivi commun à « Projets » et Réglages > Projets, y compris les dossiers à jour.
let suiviProjets = new Map(), lectureProjetsEnCours = false, suiviLu = false;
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
        !detail && Number.isInteger(v.pr) && (v.pr + ' PR à publier'),
        v.directs && (Number.isInteger(v.pr) ? v.directs + (v.directs === 1 ? ' autre commit' : ' autres commits') : !detail && pluriel(v.directs, 'commit') + ' à publier'),
        v.perimee && 'à vérifier'].filter(Boolean);
      version.append(elt('strong', '', 'Publiée'), infos.join(' · '));
      version.title = [v.serveur && 'Étiquette lue sur le serveur Git', v.branche && 'Branche de publication ' + v.branche, ...infos].filter(Boolean).join(' · ');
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
  } finally { lectureProjetsEnCours = false; suiviLu = true; }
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
      depot('ÉCHO', {version:'v2.10.16',etat:'incluse',branche:'main',ecriture:true,pr:1,changements:[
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
      {version:'v2.3.0', etat:'retard', pr:2}, {version:'v1.8.2', etat:'incluse', branche:'main', ecriture:true, pr:3},
      {version:'v1.0.0', etat:'exacte', pr:0}, {aucune:true}, {locale:true, tag:'v0.4'}
    ][i % 5];
    return {projet, depots:[{nom:projet, branche:'main', suivi:'origin/main', etat, retard, avance, modifs, publication}]};
  });
}
function veilleDemo(agents) {
  const P = [...new Set(agents.map(x => x.projet))].filter(p => p !== 'Hors projet');
  return { git: P.map((projet, i) => { const commits = [0, 3, 0, 0, 0, 2][i % 6]; const e = { commits, retard: [2, 0, 0, 4, 0, 0][i % 6], modifs: [0, 0, 5, 1, 0, 0][i % 6] }; return { projet, ...e, muet: false, depots: [{ nom: projet, branche: 'main', copies: [], ...e }] }; }).filter(g => g.commits + g.retard + g.modifs) };
}
