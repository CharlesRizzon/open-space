'use strict';
// Chaque projet garde sa progression. Le choix du projet ne filtre jamais la carte.
function creerVillage({fermer, signaler}) {
  const {progression, chantiers, ressources, batiments, quartier, parcelles, agrandi, coutTravaux, vide, produire, recolter, automatiser, construire, echanger} = gestionVillage;
  const zone = parId('scene');
  let entre = false, pret = false, projet = '', v = vide(), liste = [], ouvriers = [];
  const offres = () => agrandi(v) ? parcelles : Object.keys(batiments);
  const libelle = r => r[0].toUpperCase()+r.slice(1);
  const villages = new Map(), attente = new Set();
  const choix = elt('select'), niveau = elt('small'), stocks = elt('div','v-stocks');
  choix.setAttribute('aria-label','Projet pour les ressources et les constructions');
  const construireB = elt('button','v-or','Construire');
  const barre = elt('section','v-barre',elt('div','v-nom',choix,niveau),stocks,construireB);
  const auto = elt('button','v-auto','Récolte auto'), ramasser = elt('button','v-or');
  const conseil = elt('div','v-conseil',auto,ramasser), message = elt('div','v-message'), panneau = elt('dialog','v-construction');
  message.setAttribute('role','status');
  zone.append(barre,message); parId('j-haut').append(conseil); document.body.append(panneau);
  const compteurs = ressources.map(r => {
    const icone = elt('canvas'), quantite = elt('b','','0');
    icone.width = icone.height = 64;
    const case_ = elt('span','',icone,quantite,elt('small','',libelle(r)));
    case_.title = libelle(r); stocks.append(case_); return {icone,quantite};
  });
  auto.setAttribute('role','switch');
  auto.setAttribute('aria-label','Récolte automatique');
  auto.disabled = true;
  function verser(total) {
    if (total) indiquer('Récolte · +'+total+' en stock');
    modifier();
  }
  auto.onclick = () => verser(automatiser(v,!!v.reserve));
  ramasser.onclick = () => verser(recolter(v));
  let rafraichirCouts;
  const exploits = new Map(), bilan = () => exploits.get(projet) || {};
  let rendus=[];
  const but=elt('b'), detail=elt('span'), etape=elt('i'), journal=elt('button','v-quete',but,detail,etape);
  barre.append(journal);
  const quotidien=elt('p','v-jour');
  parId('bilan').after(quotidien);
  function objectif() {
    const p=progression(bilan()), droits=chantiers(v,bilan());
    const ici=rendus.filter(q=>(q.projet||'Hors projet')===projet && quetePrincipale(q) && !q.geste);
    const demande=ici.find(q=>q.type==='question');
    const fin=ici.find(q=>rendu(q) && !q.valide);
    const enCours=ouvriers.find(e=>e.sorte==='combat' && quetePrincipale(e.a));
    const cible=demande || fin || enCours?.a;
    const jour=p.aujourdhui ? `${p.aujourdhui} validation${p.aujourdhui>1?'s':''} aujourd’hui` : 'Objectif du jour · 1 validation';
    const prochain=p.suivant ? `${p.suivant} dans ${p.reste} XP` : 'Royaume · améliore tes métiers';
    niveau.textContent=p.titre+' · '+p.xp+' XP';
    niveau.title=p.valides+' quête'+(p.valides>1?'s validées':' validée')+' · '+prochain;
    construireB.textContent=droits?'Construire · '+droits:'Construire';
    construireB.title=droits?'Tes chantiers disponibles':'Valide une quête pour ouvrir un chantier';
    const action=demande?'À traiter':fin?'À tester':enCours?'En cours':'';
    const xp=!demande && fin && !fin.estimationEnCours ? ' · '+(fin.prime || 1)*100+' XP' : '';
    but.textContent=cible?`${action} · ${cible.nom}${xp}`:'Nouvelle quête';
    detail.textContent=prochain;
    quotidien.textContent=projet+' · '+jour;
    journal.title=jour+' · '+(cible?cible.nom+' · Voir la quête':'Créer une tâche');
    etape.style.width=(p.part*100)+'%';
    journal.onclick=()=>{if (cible) montrer(cible.id,true); else parId('nouvelle').click();};
  }

  function actualiser() {
    auto.disabled = !pret || !projet;
    auto.setAttribute('aria-checked',String(!v.reserve));
    auto.title = v.reserve ? 'Activer la récolte automatique et vider la réserve dans le stock' : 'Passer en récolte manuelle pour ce village';
    ramasser.hidden = !v.reserve;
    if (v.reserve) {
      const total = Object.values(v.reserve).reduce((a,b)=>a+b,0);
      ramasser.disabled = !total;
      ramasser.textContent = total ? 'Récolter · '+total : 'Rien à récolter';
      ramasser.title = ressources.filter(r=>v.reserve[r]).map(r=>v.reserve[r]+' '+r).join(' · ');
    }
    objectif();
    compteurs.forEach(({quantite},i) => {quantite.textContent = v.stock[ressources[i]];});
    if (panneau.open) rafraichirCouts?.();
    construireB.classList.toggle('possible',chantiers(v,bilan())>0 && offres().some(k=>{
      const cout = coutTravaux(v,k);
      return cout && Object.entries(cout).every(([r,n])=>v.stock[r]>=n);
    }));
  }
  let minuterie;
  function indiquer(t) {
    message.textContent = t;
    clearTimeout(minuterie); minuterie = setTimeout(()=>message.textContent='',2600);
  }
  // Une écriture à la fois, sans écraser un village resté en arrière-plan.
  let ecriture = false;
  async function enregistrer() {
    if (DEMO && !window.essaiVillageNatif) { attente.clear(); return; }
    if (ecriture || !attente.size) return;
    ecriture = true;
    try {
      while (attente.size) {
        const p = attente.values().next().value;
        attente.delete(p);
        try {
          const r = await fetch('/api/tache',{method:'POST',headers:{'Content-Type':'application/json'},
            body:JSON.stringify({geste:'villages',valeur:{[p]:villages.get(p)}}),keepalive:true,signal:AbortSignal.timeout(6000)});
          if (!r.ok) throw Error();
        } catch {
          attente.add(p); indiquer('Sauvegarde en attente · nouvel essai automatique'); break;
        }
      }
    } finally { ecriture = false; }
  }
  function modifier() { attente.add(projet); actualiser(); enregistrer(); }
  function choisir(p) {
    projet = p; choix.value = p;
    if (!villages.has(p)) villages.set(p,vide());
    v = villages.get(p);
    ouvriers = liste.filter(e=>e.projet===p);
    fermer();
    actualiser();
  }
  choix.onchange = () => {choisir(choix.value); choix.blur(); reveiller();};
  function signalerGains(gains) {
    if (!entre || document.hidden || !zone.getClientRects().length) return;
    const lots = gains.slice(0,5).map((n,i)=>n+gains[5]+parcelles.reduce((s,k,j)=>
      s + (quartier[k].produits.includes(ressources[i]) ? gains[6+j] || 0 : 0),0));
    const texte = lots.map((n,i)=>n?'+'+n+' '+ressources[i]:'').filter(Boolean).join(' · ');
    if (texte) signaler(projet, texte);
    if (!CALME) compteurs.forEach(({quantite},i)=>{
      if (lots[i]) quantite.animate([
        {color:'#ffcb63',transform:'scale(1.3)'},{color:'#fff1cf',transform:'scale(1)'}
      ],{duration:900,easing:'ease-out'});
    });
  }
  let chargement;
  function relever(quetes, d, arrierePlan = false, chateaux = []) {
    if (!pret && window.essaiVillageNatif && !d.villages) {
      if (!chargement) chargement = fetch('/api/agents').then(r=>r.json()).then(data=>{
        if (window.essaiQuartier && !data.villages?.Valbois) {
          data.villages ??= {};
          data.villages.Valbois = {stock:{bois:40,fer:38,savoir:48,vivres:34,influence:30},
            niveaux:{chateau:2,auberge:2,ateliers:2,moulin:1},pris:{}};
        }
        const partie = data.villages?.Valbois?.pris;
        restaurerEssais(partie);
        simulerVillage.depart = partie?.tourDemo || 0;
        simulerVillage.dateMission = partie?.dateMission || Math.floor(performance.timeOrigin);
        // Recréer les missions fictives au dernier tour enregistré avant tout premier gain.
        const reprise = demo();
        recevoir({...reprise,villages:data.villages||{}});
      }).catch(()=>{chargement=null;indiquer('Lecture du village en attente');});
      return;
    }
    if (!pret) {
      for (const [p,etat] of Object.entries(d.villages||{})) villages.set(p,etat);
      pret = true;
    }
    rendus=d.taches;
    liste = quetes;
    const noms = new Set([...quetes.map(e=>e.projet),...d.taches.map(q=>q.projet||'Hors projet'),...villages.keys(),...Object.keys(d.exploits || {}),...chateaux]);
    if (!noms.size) noms.add('Hors projet');
    if (JSON.stringify([...noms]) !== JSON.stringify([...choix.options].map(o=>o.value))) {
      choix.replaceChildren(...[...noms].map(p=>new Option(p,p))); choix.value = projet;
    }
    for (const p of noms) {
      const etat = villages.get(p) || vide(), gains = [];
      const avant=exploits.get(p);
      const resultat=DEMO && p==='Valbois' ? validerEssais(etat.pris)
        : Object.hasOwn(d.exploits||{},p) ? d.exploits[p] : {};
      exploits.set(p,resultat);
      if (arrierePlan && !villages.has(p) && !resultat.coffres) continue;
      const agents = quetes.filter(e=>e.projet===p).map(e=>e.a);
      if (produire(etat,agents,resultat,gains) || resultat.modifie) {
        if (window.essaiVillageNatif && p==='Valbois') {
          etat.pris.tourDemo = agents[0]?.tourVillage || 0;
          etat.pris.dateMission = simulerVillage.dateMission;
        }
        villages.set(p,etat); attente.add(p);
        if (!arrierePlan && projet===p && !etat.reserve) signalerGains(gains);
      }
      if (!arrierePlan && projet===p && avant && progression(avant).xp!==progression(resultat).xp) {
        const ancien=progression(avant), apres=progression(resultat);
        if (apres.xp>ancien.xp) {
          const gain=apres.xp-ancien.xp;
          const fin=apres.stade>ancien.stade?apres.monument:'Village en progrès';
          indiquer('Quête validée · +'+gain+' XP · '+fin);
          signaler(projet);
        } else indiquer('Validation retirée · '+apres.xp+' XP');
        reveiller();
      }
    }
    if (arrierePlan) { enregistrer(); return; }
    if (!projet) choisir([...noms][0]);
    ouvriers = quetes.filter(e=>e.projet===projet);
    actualiser(); enregistrer();
  }
  function entrer(actif) {
    entre = actif;
    document.documentElement.classList.toggle('en-village',entre);
    parId('nom-nouvelle').textContent=entre?'Nouvelle quête':'Nouvelle tâche';
    barre.hidden = conseil.hidden = message.hidden = !entre;
    if (!entre) { panneau.close(); parId('recentrer').hidden=true; return; }
    // Les icônes du bandeau ont une résolution fixe, indépendante du zoom de la carte.
    const avant = [K,DPR];
    try {
      K = DPR = 1;
      compteurs.forEach(({icone},i)=>{
        const ctx=icone.getContext('2d');ctx.clearRect(0,0,64,64);ctx.drawImage(butinVillage(ressources[i]).c,0,0,64,64);
      });
    } finally { [K,DPR] = avant; }
  }

  // Le coût et le gain restent visibles ensemble. Le troc débloque les projets à un seul métier.
  function ouvrir(type) {
    if (!pret || !projet) return;
    fermer();
    const titre = elt('h2','',projet), croix = elt('button','v-fermer','×');
    croix.setAttribute('aria-label','Fermer'); croix.onclick=()=>panneau.close();
    const misesAJour = [];
    const extension=agrandi(v), prochain=parcelles.find(k=>!v.niveaux[k]);
    const objectif=!extension ? 'Améliore les trois bâtiments au maximum pour ouvrir le quartier.'
      : prochain ? `Prochain métier à débloquer · ${quartier[prochain].metier}`
      : 'Chaque rang augmente la production de son artisan.';
    const resume=elt('p','v-explication');
    misesAJour.push(()=>{
      const n=chantiers(v,bilan()), jour=bilan().aujourdhui||0;
      const reste=n?n+' chantier'+(n>1?'s disponibles':' disponible'):'Valide une quête pour ouvrir un chantier';
      resume.textContent=reste+' · '+(jour?jour+' validation'+(jour>1?'s':'')+' aujourd’hui':'Objectif du jour · 1 validation');
    });
    panneau.replaceChildren(elt('header','',titre,croix),resume,elt('p','',objectif));
    for (const k of offres()) {
      const n=v.niveaux[k] || 0, cout=coutTravaux(v,k), b=extension?quartier[k]:batiments[k];
      const nom = extension?b.nom:b.noms[n], ligne=elt('div','v-couts');
      const verrou=extension && !n && !cout;
      const suite=extension ? ' · '+b.metier+(n?' · rang '+n:'') : cout?' → '+b.noms[n+1]:'';
      const gain = (cout?n+1:n)*(b.quantite || 1);
      const atout = verrou ? 'Après la construction du '+quartier[parcelles[parcelles.indexOf(k)-1]].nom.toLowerCase()
        : extension ? `${n && cout?'Rang suivant · ':''}${b.produits.map(r=>'+'+gain+' '+r).join(', ')} toutes les ${b.cycle} étapes`
        : b.atout;
      const action=elt('button','v-or',verrou?'Verrouillé':!cout?'Au maximum':extension && !n?'Construire':'Améliorer');
      action.dataset.batiment=k;
      misesAJour.push(()=>{
        action.disabled=!cout || !chantiers(v,bilan());
        ligne.replaceChildren();
        if (cout) for (const [r,q] of Object.entries(cout)) {
          const manque = v.stock[r]<q;
          ligne.append(elt('span',manque?'manque':'',`${libelle(r)} ${v.stock[r]}/${q}`));
          if (manque) action.disabled=true;
        }
      });
      action.onclick=()=>{
        if (!construire(v,k,bilan())) return;
        panneau.close(); modifier(); signaler(projet);
        indiquer(extension ? b.metier+' · rang '+(n+1)
          : agrandi(v) ? 'Nouveau quartier ouvert · construis le moulin' : b.noms[n+1]+' · niveau '+(n+2)); reveiller();
      };
      panneau.append(elt('section',k===type?'v-selection':'',
        elt('div','',elt('b','',nom),elt('span','v-apres',suite),elt('p','',atout),ligne), action));
    }
    const de=elt('select'), vers=elt('select'), troc=elt('button','v-or','Échanger');
    de.setAttribute('aria-label','Ressource donnée');vers.setAttribute('aria-label','Ressource reçue');
    for (const r of ressources) {de.add(new Option('2 '+r,r));vers.add(new Option('1 '+r,r));}
    de.value=ressources.find(r=>v.stock[r]>=2)||'bois'; vers.value=ressources.find(r=>r!==de.value && !v.stock[r]) || (de.value==='bois'?'fer':'bois');
    const regler=()=>{troc.disabled=de.value===vers.value||v.stock[de.value]<2;};
    de.onchange=vers.onchange=regler;
    rafraichirCouts=()=>{ for(const f of misesAJour) f(); regler(); };
    rafraichirCouts();
    troc.onclick=()=>{if(echanger(v,de.value,vers.value)) { modifier(); ouvrir(); }};
    panneau.append(elt('footer','',elt('b','','Troc'),de,'→',vers,troc));
    if (!panneau.open) panneau.showModal();
  }
  construireB.onclick=()=>ouvrir();
  panneau.onclick=e=>{
    if(e.target!==panneau) return;
    const r=panneau.getBoundingClientRect();
    if(e.clientX<r.left || e.clientX>r.right || e.clientY<r.top || e.clientY>r.bottom) panneau.close();
  };

  entrer(false);
  return {
    entrer, relever, ouvrir, choisir, barre,
    get basBandeau() { return barre.offsetTop + journal.offsetTop + journal.offsetHeight; },
    get projet() { return projet; },
    get niveaux() { return v.niveaux; },
    get quartier() { return agrandi(v); },
    progression: nom => progression(exploits.get(nom))
  };
}
