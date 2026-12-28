'use strict';
// Les cinq premières cases correspondent aux métiers. La sixième est le coffre de validation.
// Un même relevé met à jour le stock et le journal qui empêche un deuxième paiement.
const gestionVillage = (() => {
  const ressources = ['bois', 'fer', 'savoir', 'vivres', 'influence'];
  const metiers = ['bois', 'forge', 'copie', 'peche', 'crieur'];
  const batiments = {
    chateau: { noms: ['Fortin', 'Château fort', 'Citadelle royale'], couts: [{bois:2, fer:2}, {bois:6, fer:6, influence:4}], atout: 'Plus de butin dans chaque coffre' },
    auberge: { noms: ['Taverne', 'Auberge fleurie', 'Relais des fêtes'], couts: [{vivres:2, influence:2}, {bois:4, vivres:6, savoir:4}], atout: 'Plus de vivres et d’influence par étape' },
    ateliers: { noms: ['Ateliers', 'Compagnons', 'Maîtres artisans'], couts: [{savoir:2, bois:2}, {fer:5, savoir:6, influence:4}], atout: 'Plus de bois, de fer et de savoir par étape' }
  };
  const quartier = {
    moulin: {nom:'Moulin', metier:'Meunier', prix:{bois:8, fer:4, vivres:6}, cycle:2, produits:['bois','vivres']},
    laboratoire: {nom:'Laboratoire', metier:'Alchimiste', prix:{fer:8, savoir:10, vivres:6}, cycle:3, produits:['fer','savoir']},
    observatoire: {nom:'Observatoire', metier:'Astronome', prix:{bois:10, savoir:12, influence:10}, cycle:4, produits:['influence'], quantite:3}
  };
  const parcelles = Object.keys(quartier);
  const agrandi = v => Object.keys(batiments).every(k=>v.niveaux[k]===2);
  const paliers = [
    [0,'Hameau',''],[1,'Village','Fontaine'],[3,'Bourg','Fontaine sculptée'],
    [6,'Cité','Statue dorée'],[10,'Royaume','Fanions royaux']
  ];
  // Les anciens bilans donnent un point par résultat, les nouveaux tiennent compte de l’ampleur.
  const points = exploits => exploits.points ?? exploits.valides ?? 0;
  function progression(exploits={}) {
    const n=points(exploits), stade=paliers.findLastIndex(([seuil])=>n>=seuil);
    const [seuil,titre,monument]=paliers[stade], prochain=paliers[stade+1];
    return {stade,titre,monument,xp:n*100,valides:exploits.valides || 0,aujourdhui:exploits.aujourdhui || 0,
      suivant:prochain?.[2], reste:prochain?(prochain[0]-n)*100:0, part:prochain?(n-seuil)/(prochain[0]-seuil):1};
  }
  // Les constructions antérieures aux quêtes restent acquises. Annuler ne détruit rien.
  function chantiers(v,exploits={}) {
    return Math.max(0,points(exploits)-(v.pris.chantiers || 0));
  }
  function coutTravaux(v,k) {
    const n = v.niveaux[k] || 0;
    if (Object.hasOwn(batiments,k)) return batiments[k].couts[n];
    const i = parcelles.indexOf(k);
    if (i<0 || !agrandi(v) || n>=1_000_000 || (i>0 && !v.niveaux[parcelles[i-1]])) return;
    return Object.fromEntries(Object.entries(quartier[k].prix).map(([r,q])=>[r,q*(n+1)]));
  }
  const videStock = () => Object.fromEntries(ressources.map(r => [r,0]));
  const vide = () => ({stock:videStock(), niveaux:{chateau:0, auberge:0, ateliers:0}, pris:{}});
  // En manuel les gains sont déjà calculés, mais on ne peut pas les dépenser avant la récolte.
  function recolter(v) {
    if (!v.reserve) return 0;
    let total = 0;
    for (const r of ressources) {
      total += v.reserve[r];
      v.stock[r] = Math.min(Number.MAX_SAFE_INTEGER, v.stock[r]+v.reserve[r]);
      v.reserve[r] = 0;
    }
    return total;
  }
  function automatiser(v, auto) {
    if (!auto) { v.reserve ??= videStock(); return 0; }
    const total = recolter(v);
    delete v.reserve;
    return total;
  }
  function poste(a) {
    return ({code:0, terminal:1, outil:1, lit:2, web:3, equipe:4, cafe:4})[a.genre] ?? 2;
  }
  function produire(v, agents, exploits = {}, gains = []) {
    const destination = v.reserve || v.stock;
    gains.length = 6;
    const faits = new Map();
    // À la reprise, créditer une fois les anciens lots que le joueur n'avait pas encore ramassés.
    for (let i=0; i<=5; i++) {
      const cle = 'lot' + i;
      gains[i] = v.pris[cle] || 0;
      delete v.pris[cle];
    }
    for (const a of agents) {
      if (a.essai || !a.avancement) continue;
      const av = a.avancement, id = hash(a.id).toString(36);
      const etapes = av.etapes?.length ? av.etapes : Array.from({length:Math.min(100,av.fait || 0)}, () => ({etat:'fait'}));
      etapes.forEach((e, n) => {
        if (e.etat !== 'fait') return;
        const cle = 'e.' + id + '.' + n + '.' + hash(e.titre || '').toString(36);
        faits.set(cle, poste(a));
      });
    }
    // Le moteur conserve chaque résultat validé, même après classement de la tâche.
    // Les anciens coffres en attente gardent leur valeur d'origine.
    gains[5] *= 1 + v.niveaux.chateau;
    const nouveaux = (exploits.coffres || 0) - (v.pris.coffres || 0);
    if (nouveaux>0) {
      v.pris.coffres = exploits.coffres;
      gains[5] += nouveaux * (2 + v.niveaux.chateau);
    }
    // Ne jamais évincer une étape encore affichée : elle serait de nouveau payée au prochain relevé.
    // Les anciennes clés de coffre ont été remplacées par le total du registre natif.
    for (const k of Object.keys(v.pris)) if (k.startsWith('v.')) delete v.pris[k];
    const journal = Object.keys(v.pris).filter(k=>k.startsWith('e.'));
    const anciens = journal.filter(k=>!faits.has(k));
    // Laisser de la place aux cycles, aux chantiers et aux repères de la démo.
    let place = 483 - journal.length, nouvelles = 0;
    while (place<0 && anciens.length) { delete v.pris[anciens.shift()]; place++; }
    for (const [cle,i] of faits) {
      if (Object.hasOwn(v.pris,cle)) continue;
      if (place<=0) {
        if (!anciens.length) break;
        delete v.pris[anciens.shift()];
      } else place--;
      v.pris[cle] = 1;
      nouvelles++;
      gains[i] += 2 + v.niveaux[i<3 ? 'ateliers' : 'auberge'];
    }
    ressources.forEach((r,i) => {
      destination[r] = Math.min(Number.MAX_SAFE_INTEGER, destination[r] + gains[i] + gains[5]);
    });
    // Le travail des artisans suit les étapes inédites, même après avoir rouvert l'application.
    parcelles.forEach((k,i)=>{
      const rang = v.niveaux[k];
      if (!rang || !nouvelles) return;
      const b = quartier[k], avance = (v.pris[k] || 0) + nouvelles;
      v.pris[k] = avance % b.cycle;
      const production = Math.floor(avance/b.cycle)*rang*(b.quantite || 1);
      gains[6+i] = production;
      for (const r of b.produits) destination[r] = Math.min(Number.MAX_SAFE_INTEGER,destination[r]+production);
    });
    return gains.some(n=>n>0);
  }
  function construire(v, type, exploits) {
    if (!chantiers(v,exploits)) return false;
    const cout = coutTravaux(v,type);
    if (!cout || Object.keys(cout).some(r => v.stock[r] < cout[r])) return false;
    for (const [r,n] of Object.entries(cout)) v.stock[r] -= n;
    v.pris.chantiers = (v.pris.chantiers || 0)+1;
    v.niveaux[type] = (v.niveaux[type] || 0)+1;
    return true;
  }
  function echanger(v, de, vers) {
    if (!ressources.includes(de) || !ressources.includes(vers) || de === vers || v.stock[de] < 2) return false;
    v.stock[de] -= 2; v.stock[vers]++; return true;
  }
  return { progression, chantiers, ressources, metiers, batiments, quartier, parcelles, agrandi, coutTravaux, vide, poste, produire, recolter, automatiser, construire, echanger };
})();

// Les agents fictifs avancent d'une étape chacun à tour de rôle.
function simulerVillage(agents) {
  const noms = ['Améliorer les raccourcis', 'Tester la sauvegarde', 'Documenter les métiers', 'Comparer les interfaces', 'Organiser les livraisons', 'Corriger le menu', 'Tester le démarrage'];
  const plans = [
    ['Recenser les raccourcis','Repérer les conflits','Ajouter la commande','Tester au clavier','Vérifier l’aide'],
    ['Créer une partie','Modifier le stock','Fermer le jeu','Relire la sauvegarde','Comparer les quantités'],
    ['Lister les ateliers','Relire leurs effets','Décrire la récolte','Vérifier les coûts','Relire la fiche'],
    ['Définir les usages','Chercher des exemples','Comparer les menus','Tester le contraste','Résumer les choix'],
    ['Recenser les tâches','Identifier les blocages','Répartir le travail','Regrouper les résultats','Préparer les essais'],
    ['Reproduire le défaut','Repérer la cause','Corriger le menu','Tester la souris','Vérifier le clavier'],
    ['Lancer le jeu','Mesurer le chargement','Relancer à froid','Comparer les temps','Vérifier le journal']
  ];
  const tour = (simulerVillage.depart || 0) + Math.floor(performance.now() / 4500);
  agents.forEach((a,i) => {
    a.nom = noms[i] || essaisQuetes[a.id]?.nom || a.nom; delete a.logiciels; delete a.conso; delete a.contexte; delete a.relais;
    if (a.etat === 'pause') return;
    if (i === 4) a.genre = 'equipe';
    if (i >= 5) a.genre = i === 5 ? 'code' : 'terminal';
    a.tourVillage = tour;
    const cycle = Math.floor((tour + 4 - i%5)/5);
    const fait = 1 + cycle % 4;
    const etapes = Array.from({length:5}, (_,j) => ({
      titre: plans[i][j] + (cycle>=4?' · essai '+(1+Math.floor(cycle/4)):''),
      etat: j < fait ? 'fait' : j === fait ? 'cours' : 'reste'
    }));
    a.action = etapes[fait].titre;
    a.avancement = {fait, total:5, pct:20*fait, etapes};
  });
}

// Trois résultats que le joueur peut réellement vérifier dans la fenêtre de démonstration.
const essaisQuetes = {
  demo7:{prime:1,etapesFaites:1,fichiersQuete:1,nom:'Zoomer sur le village',texte:'La molette garde le point visé sous la souris.',essai:'Vise le toit de la taverne et zoome. Double-clique dans le vide pour revenir.'},
  demo8:{prime:2,etapesFaites:3,fichiersQuete:2,nom:'Garder les tâches ouvertes',texte:'Le panneau reste ouvert quand les missions changent.',essai:'Laisse ce panneau ouvert cinq secondes. Il doit rester visible.'},
  demo9:{prime:3,etapesFaites:5,fichiersQuete:4,controlesQuete:true,nom:'Récolter à la demande',texte:'La récolte manuelle met les ressources de côté.',essai:'Désactive Récolte auto, attends un gain puis clique sur Récolter.'}
};
function essaiDeQuete(id) {
  return DEMO && new URLSearchParams(location.search).get('demo')==='village' && Object.hasOwn(essaisQuetes,id) ? essaisQuetes[id] : null;
}
function restaurerEssais(pris) {
  for (const id of Object.keys(essaisQuetes)) {
    if (!pris?.[id]) continue;
    missionsDemo.set(id,{...missionsDemo.get(id),valide:!pris['annule'+id],prime:pris['prime'+id] || 1,primeFixee:true});
  }
}
// Même comptage que le moteur, limité aux trois quêtes fictives de Valbois.
function validerEssais(pris) {
  let valides=0, points=0, coffres=0, aujourdhui=0, modifie=false;
  const jour=new Date().toDateString();
  for (const id of Object.keys(essaisQuetes)) {
    const accord=missionsDemo.get(id)?.valide;
    if (accord && !pris[id]) {
      pris[id]=Date.now();
      pris['prime'+id]=essaisQuetes[id].prime;
      missionsDemo.get(id).primeFixee=true;
      modifie=true;
    }
    if (!pris[id]) continue;
    const annulation='annule'+id;
    if (accord===false && !pris[annulation]) { pris[annulation]=1; modifie=true; }
    if (accord && pris[annulation]) { delete pris[annulation]; modifie=true; }
    const prime=pris['prime'+id] || 1;
    coffres+=prime;
    if (pris[annulation]) continue;
    valides++;
    points+=prime;
    if (new Date(pris[id]).toDateString()===jour) aujourdhui++;
  }
  return {valides,points,coffres,aujourdhui,modifie};
}
