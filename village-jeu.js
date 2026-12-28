'use strict';
// La carte de Taverne partage les dialogues de la Vallée.
function creerVillage(jeu) {
  const {toile, carte, fermer, parler, coffre, changer} = jeu;
  const {progression, chantiers, ressources, metiers, batiments, quartier, parcelles, agrandi, coutTravaux, vide, poste, produire, recolter, automatiser, construire, echanger} = gestionVillage;
  const {places, NX, sortie} = reliefVillage;
  let NY = reliefVillage.NY;
  const terrains = parcelles.map((k,i)=>({k,x:2.4+i*3.35,y:13.05}));
  const offres = () => agrandi(v) ? parcelles : Object.keys(batiments);
  const noms = ['Bûcheron', 'Forgeron', 'Copiste', 'Pêcheur', 'Crieur', 'Coffre'];
  const libelle = r => r[0].toUpperCase()+r.slice(1);
  const c = toile.getContext('2d'), zone = parId('scene');
  let actif = true, entre = false, pret = false, projet = '', v = vide(), liste = [], ouvriers = [];
  let dernier = 0, facteur = 1, fond, cleFond, ox = 0, oy = 0, effets = [];
  const villages = new Map(), attente = new Set();
  const choix = elt('select'), niveau = elt('small'), stocks = elt('div','v-stocks');
  choix.setAttribute('aria-label','Village du projet');
  const construireB = elt('button','v-or','Construire'), bascule = elt('button','v-carte','La Vallée');
  const barre = elt('section','v-barre',elt('div','v-nom',choix,niveau),stocks,construireB);
  const auto = elt('button','v-auto','Récolte auto'), ramasser = elt('button','v-or');
  const conseil = elt('div','v-conseil',auto,ramasser), message = elt('div','v-message'), panneau = elt('dialog','v-construction');
  message.setAttribute('role','status');
  zone.append(barre,bascule,conseil,message); document.body.append(panneau);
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
  auto.onclick = () => { effets=[]; verser(automatiser(v,!!v.reserve)); };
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
    const haut = agrandi(v) ? 14.25 : reliefVillage.NY;
    if (haut!==NY) { NY=haut; fond=null; cadrer(); }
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
    if (entre && actif && base) { dx=dy=0; vise=facteur=1; recentrage=false; cadrer(); }
    ouvriers = liste.filter(e=>e.projet===p);
    fermer(); effets = []; fond = null;
    actualiser();
  }
  choix.onchange = () => {choisir(choix.value); choix.blur(); reveiller();};
  function signalerGains(gains) {
    if (!entre || !actif || document.hidden || !zone.getClientRects().length) return;
    const t=performance.now();
    gains.forEach((n,i)=>{
      if (!n) return;
      if (i>=6) {
        const p=terrains[i-6], b=quartier[p.k];
        effets.push({x:p.x+.05,y:p.y-1.6,t,gain:b.produits.map(r=>'+'+n+' '+r).join(' · '),i:ressources.indexOf(b.produits[0])});
        return;
      }
      const p=places[i];
      effets.push({x:p.x+.9,y:p.y+.15,t,gain:i===5?'+'+n+' de chaque ressource':'+'+n+' '+ressources[i],i});
    });
    if (!CALME) compteurs.forEach(({quantite},i)=>{
      if (gains[i]+gains[5] || parcelles.some((k,j)=>gains[6+j] && quartier[k].produits.includes(ressources[i]))) quantite.animate([
        {color:'#ffcb63',transform:'scale(1.3)'},{color:'#fff1cf',transform:'scale(1)'}
      ],{duration:900,easing:'ease-out'});
    });
  }
  let chargement;
  function relever(quetes, d, arrierePlan = false) {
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
    const noms = new Set([...quetes.map(e=>e.projet),...d.taches.map(q=>q.projet||'Hors projet'),...villages.keys(),...Object.keys(d.exploits || {})]);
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
        if (ancien.stade!==apres.stade) fond=null;
        if (apres.xp>ancien.xp) {
          const gain=apres.xp-ancien.xp;
          const fin=apres.stade>ancien.stade?apres.monument:'Village en progrès';
          indiquer('Quête validée · +'+gain+' XP · '+fin);
          effets.push({x:5.5,y:2.9,t:performance.now(),construction:true});
        } else indiquer('Validation retirée · '+apres.xp+' XP');
        reveiller();
      }
    }
    if (arrierePlan) { enregistrer(); return; }
    if (!projet) choisir([...noms][0]);
    ouvriers = quetes.filter(e=>e.projet===projet);
    actualiser(); enregistrer();
  }
  function affichage() {
    document.documentElement.classList.toggle('en-village',entre && actif);
    parId('nom-nouvelle').textContent=entre && actif?'Nouvelle quête':'Nouvelle tâche';
    bascule.hidden = !entre; bascule.textContent = actif ? 'La Vallée' : 'Taverne';
    barre.hidden = conseil.hidden = message.hidden = !entre || !actif;
    if (!entre || !actif) { panneau.close(); prise=null; toile.style.cursor=''; retour.hidden=true; }
    fond = null; dernier = 0;
  }
  bascule.onclick = () => { actif=!actif; affichage(); changer(); };

  // Le coût et le gain restent visibles ensemble. Le troc débloque les projets à un seul métier.
  function ouvrir(type) {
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
        panneau.close(); modifier(); fond=null;
        const p = extension?terrains.find(p=>p.k===k):k==='auberge'?{x:2,y:2.65}:k==='chateau'?sortie:places[1];
        effets.push({...p,t:performance.now(),construction:true});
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
  // Les zones cliquables suivent la caméra.
  const proj = (x,y) => [(x-y)*AX, (x+y)*AY];
  const borne = (x,a,b) => Math.min(b,Math.max(a,x));
  const monde = (x,y) => {const [u,w]=proj(x,y); return [ox+u*K,oy+w*K];};
  const groupe = i => ouvriers.filter(e=>poste(e.a)===i && e.sorte!=='repos' && e.sorte!=='tresor');
  const actifDuPoste = i => groupe(i)[0];
  const position = e => {
    const r=toile.getBoundingClientRect();return [e.clientX-r.left,e.clientY-r.top];
  };
  function cible(e) {
    const [u,w]=position(e);
    if (agrandi(v)) for (const p of terrains) {
      const [x,y]=monde(p.x,p.y);
      if (u>x-155*K && u<x+210*K && w<=y+85*K && w>y-(v.niveaux[p.k]?300:92)*K) return {batiment:p.k};
    }
    for (const [k,p] of [['chateau',sortie],['auberge',{x:2.07,y:2.65}]]) {
      const [x,y]=monde(p.x,p.y);
      if (Math.abs(u-x)<200*K && w<=y && w>y-350*K) return {batiment:k};
    }
    for (let i=0;i<5;i++) {
      const p=places[i],[x,y]=monde(p.x,p.y);
      if(u>x-80*K && u<x+210*K && w<y+12*K && w>y-235*K) return {poste:i};
    }
    return {};
  }
  function visiter(i) {
    const e=actifDuPoste(i);
    if (e) parler(e.id); else ouvrir('ateliers');
  }
  function clic(e) {
    if (!pret || glisse || e.detail>1) return;
    const p=cible(e);
    if (p.batiment) ouvrir(p.batiment);
    else if (p.poste!==undefined) visiter(p.poste);
    else fermer();
  }
  function touche(e, libre) {
    if (e.key==='Escape') return fermer();
    if (!pret || e.repeat || !(e.code==='KeyE' || libre && e.code==='Space')) return;
    e.preventDefault();
    if (!carte.hidden) return fermer();
    ouvrir();
  }
  function tenue(a,i) {
    const id=a.id+'|'+i, h=hash(id), n=(m,d)=>Math.floor(h/d)%m;
    const tun=['#bb4752','#277d95','#935abb','#e49332','#449571'][i];
    return {id,tun,manche:melange(tun,'#fff2c2',.2),chausses:'#4e3641',cheveux:['#874324','#6c331d','#c37942','#e6bc61','#663623'][i],
      teint:['#f0cfa6','#f3d8b8','#dcae7c','#a8713f','#815137'][n(5,311)],barbe:!n(3,777),coiffe_:['bonnet','cheveux','tonsure','paille','plume'][i],chapeau:tun};
  }
  // Décor fixe à la résolution de l'écran. Les acteurs et les récompenses passent devant dans l'ordre de profondeur.
  // Le décalage se mesure sur le plateau. Le zoom conserve le point visé par la souris.
  let largeur, hauteur, base, dx=0, dy=0, vise=1, ancre=null, recentrage=false, prise=null, glisse=false;
  const retour=parId('recentrer');
  function situer() {
    dx=borne(dx,-(NX+NY)*AX/2,(NX+NY)*AX/2);
    dy=borne(dy,-(NX+NY)*AY/2,(NX+NY)*AY/2);
    ox=largeur/2+(dx-(NX-NY)*AX/2)*K;
    oy=hauteur/2+21+(dy-((NX+NY)*AY-205)/2)*K;
    retour.hidden=vise===1 && facteur===1 && Math.hypot(dx,dy)<.01;
  }
  function zoom(f,x=largeur/2,y=hauteur/2) {
    if (!base || !entre || !actif) return;
    recentrage=!f;
    vise=f?borne(vise*f,.5,Math.max(1.2,1.7/DPR/base)):1;
    ancre=f?{x:x-largeur/2,y:y-hauteur/2-21}:null;
    reveiller();
  }
  function ajuster(dt) {
    if (!recentrage && facteur===vise) return false;
    const ancien=K, pas=CALME?1:1-Math.exp(-Math.min(.05,dt)/.085);
    facteur=CALME || Math.abs(Math.log(vise/facteur))<.002 ? vise : facteur*(vise/facteur)**pas;
    K=base*facteur;
    if (recentrage) {
      dx*=1-pas; dy*=1-pas;
      if (Math.hypot(dx,dy)<.5) { dx=dy=0; recentrage=false; }
    } else if (ancre) {
      dx+=ancre.x*(1/K-1/ancien); dy+=ancre.y*(1/K-1/ancien);
    }
    situer();
    return recentrage || facteur!==vise;
  }
  toile.addEventListener('pointerdown',e=>{
    if (!actif || e.button>1 || prise) return;
    e.preventDefault(); glisse=false;
    prise={id:e.pointerId,x:e.clientX,y:e.clientY};
    toile.setPointerCapture(e.pointerId);
  });
  toile.addEventListener('pointermove',e=>{
    if (prise?.id!==e.pointerId) return;
    const x=e.clientX-prise.x,y=e.clientY-prise.y;
    if (!glisse && Math.hypot(x,y)<5) return;
    glisse=true; recentrage=false; vise=facteur; ancre=null;
    prise.x=e.clientX; prise.y=e.clientY;
    dx+=x/K; dy+=y/K;
    situer(); reveiller();
  });
  for (const nom of ['pointerup','pointercancel','lostpointercapture']) toile.addEventListener(nom,e=>{
    if (prise?.id!==e.pointerId) return;
    prise=null; toile.style.cursor='grab';
  });
  toile.addEventListener('dblclick',e=>{
    if (!actif || glisse) return;
    const p=cible(e);
    if (!p.batiment && p.poste===undefined) zoom();
  });

  function cadrer() {
    if (!entre || !actif) return;
    const w=zone.clientWidth,h=zone.clientHeight;
    if (!w || !h) return;
    const libre=w-(replie||w<780?0:386);
    largeur=libre;hauteur=h;
    base=borne(Math.min((libre-20)/((NX+NY)*AX+310),(h-127)/((NX+NY)*AY+670)),.12,1.1);
    const plafond=Math.max(1.2,1.7/(window.devicePixelRatio || 1)/base);
    facteur=Math.min(facteur,plafond); vise=Math.min(vise,plafond);
    const echelle=base*facteur;
    const dpr=window.devicePixelRatio || 1;
    if (K!==echelle || DPR!==dpr) {K=echelle;DPR=dpr;images.clear();fond=null;}
    if (toile.width!==Math.round(w*DPR)||toile.height!==Math.round(h*DPR)) {
      toile.width=Math.round(w*DPR);toile.height=Math.round(h*DPR);fond=null;
    }
    situer();
    reveiller();
  }
  function preparer() {
    const avant=[g,OX,OY];
    OX=OY=0;
    const z=K*DPR;
    const ciel=document.createElement('canvas'), sol=document.createElement('canvas');
    ciel.width=toile.width; ciel.height=toile.height;
    g=ciel.getContext('2d'); g.scale(DPR,DPR);
    const d=g.createRadialGradient(largeur*.48,hauteur*.42,0,largeur*.48,hauteur*.42,Math.max(largeur,hauteur)*.74);
    d.addColorStop(0,selon('#354568','#8c5659','#568ba1')); d.addColorStop(1,selon('#0c1128','#211831','#172e48'));
    g.fillStyle=d; g.fillRect(0,0,ciel.width,ciel.height); reliefVillage.ciel(ciel.width/DPR,hauteur);
    const gauche=NY*AX+165, haut=445;
    sol.width=Math.ceil(((NX+NY)*AX+340)*z); sol.height=Math.ceil(((NX+NY)*AY+700)*z);
    g=sol.getContext('2d');g.scale(z,z);g.translate(gauche,haut);
    reliefVillage.decor(projet,v.niveaux,NY,progression(bilan()).stade); eclairer();
    [g,OX,OY]=avant; fond={ciel,sol,gauche,haut,echelle:K};
    compteurs.forEach(({icone},i)=>{
      const ctx=icone.getContext('2d');ctx.clearRect(0,0,64,64);ctx.drawImage(butinVillage(ressources[i]).c,0,0,64,64);
    });
  }
  function poser(s,X,Y,miroir=false,taille=1) {
    c.save();c.translate(X,Y);c.scale(miroir?-taille:taille,taille);
    c.drawImage(s.c,-s.ox,-s.oy,s.w,s.h);c.restore();
  }
  function etiquette(x,y,texte,ton='#fff3d4',taille=12) {
    c.save();c.translate(x,y);c.scale(1/K,1/K);
    c.font='600 '+taille+'px Segoe UI';c.textAlign='center';c.textBaseline='middle';
    const w=c.measureText(texte).width+18;
    c.fillStyle='#191626eb';c.beginPath();c.roundRect(-w/2,-11,w,22,10);c.fill();
    c.fillStyle=ton;c.fillText(texte,0,-1);c.restore();
  }
  function dessiner(t) {
    if (!pret || !entre) return 150;
    const dt=Math.max(0,Math.min(.08,(t-dernier)/1000)); dernier=t;
    if (largeur!==zone.clientWidth-(replie||zone.clientWidth<780?0:386) || hauteur!==zone.clientHeight) cadrer();
    // Pendant le zoom, réutiliser le décor avant de le redessiner à la résolution finale.
    const transition=ajuster(dt), cle=LUM.cle+'|'+DPR;
    if (cleFond!==cle || (!transition && fond && fond.echelle!==K)) {images.clear();fond=null;cleFond=cle;}
    if (!fond) preparer();
    const z=K*DPR, tic=(ms,n)=>CALME?0:Math.floor(t/ms)%n;
    c.drawImage(fond.ciel,0,0);
    const rapport=K/fond.echelle;
    c.drawImage(fond.sol,(ox-fond.gauche*K)*DPR,(oy-fond.haut*K)*DPR,fond.sol.width*rapport,fond.sol.height*rapport);
    c.save();c.setTransform(z,0,0,z,ox*DPR,oy*DPR);
    const chute=reliefVillage.chute;
    if (chute) poser(chute.f(tic(chute.ms,chute.n)),...proj(chute.x,chute.y));
    const acteurs=[], ajouter=(y,f)=>acteurs.push({y,f});
    for (const [i,p] of places.entries()) {
      const [x,y]=proj(p.x,p.y),e=actifDuPoste(i);
      if (i===5) {
        ajouter(y,()=>{
          poser(atelierVillage('libre'),x,y);
          poser(coffre('#fac361',tic(260,4)),x+50,y,false,.78);
        });
        continue;
      }
      ajouter(y,()=>{
        const m=metiers[i], a=e?.a;
        poser(atelierVillage(m,a?.avancement,v.niveaux.ateliers),x,y);
        if (!a) return;
        const appel=e.sorte==='appel'||e.sorte==='panne';
        const cycle=[[0,0,0,1,2,3,3],[0,0,1,2,3],[0,1,0,1,1,0],[0,0,0,1,1,1],[1,0,1,1,0]][i];
        const f=cycle[tic(i<2?175:320,cycle.length)];
        poser(figurineVillage(tenue(a,i),appel?'appel':m,appel?tic(420,2):f,a.signal||''),x,y);
        if (!CALME && i<2 && f>=2) {
          c.fillStyle=i?'#ffe587':'#fedab1';
          for(let j=0;j<6;j++) {
            const h=12+24*(f-2);
            c.fillRect(x+(i?96:112)+h*Math.cos(j*.55),y-(i?82:94)-h*Math.sin(j*.55),5,7);
          }
        }
        if (K>.25 || appel) etiquette(x,y-(appel?310:256),appel?'! '+a.nom:noms[i],appel?'#ffd267':'#fff4d8');
      });
    }
    if (agrandi(v)) for (const p of terrains) {
      const [x,y]=proj(p.x,p.y), k=p.k, n=v.niveaux[k] || 0, b=quartier[k];
      ajouter(y,()=>poser(edificeVillage(k,n,tic(145,8)),x,y));
      ajouter(y+59,()=>{
        if (n) poser(artisanVillage(k,tic(210,8)),x+115,y+59,false,.88);
        if (K>.25 && (n || coutTravaux(v,k))) {
          if (n) etiquette(x+145,y-195,b.metier+(n>1?' · '+n:''),'#ffdf95');
          else etiquette(x,y-86,'+ '+b.nom,'#ffdf95');
        }
      });
    }
    acteurs.sort((a,b)=>a.y-b.y).forEach(a=>a.f());
    effets=effets.filter(e=>t-e.t<1500);
    for(const e of effets) {
      const a=(t-e.t)/1500,[x,y]=proj(e.x,e.y);
      c.save(); c.globalAlpha=borne((1-a)*3,0,1);
      if (e.gain) {
        const h = y-75-(CALME?0:a*120);
        const s = e.i===5 ? coffre('#ffce72',0) : butinVillage(ressources[e.i]);
        poser(s,x,h,false,(e.i===5 ? .18 : .34)/K);
        etiquette(x,h-31/K,e.gain,'#ffdc7f',13);
      }
      if (!CALME) for(let j=0;j<(e.construction?52:14);j++){
        const d=(e.construction?335:110)*a;
        c.fillStyle=j%3?'#ffcd55':'#fff7b1';
        c.fillRect(x+d*Math.cos(j*11),y-55-d*(1.15+Math.sin(j*11)),8,10);
      }
      c.restore();
    }
    c.restore();
    return transition || prise ? 0 : effets.length?14:CALME?300:57;
  }
  affichage();
  return {
    get actif(){return actif;},
    entrer(v){entre=v;affichage();},
    relever, image:dessiner, cadrer, touche, clic,
    zoom,
    survol(e){const p=cible(e);toile.style.cursor=prise&&glisse?'grabbing':p.batiment||p.poste!==undefined?'pointer':'grab';}
  };
}
