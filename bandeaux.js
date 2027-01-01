'use strict';
// Dessins paramétriques. Toutes les fréquences sont entières pour refermer la boucle sans raccord.
const Paysages=(()=>{
 const noms=['Aurore','Lac','Voile','Opaline'];
 const {PI,sin,cos,abs,pow}=Math,tour=PI*2;
 const hasard=i=>{const x=sin(i*132.73+12.743)*26243.12;return x-Math.floor(x)};
 function peindre(c,mode,seconds,clair,w,h){
  const t=(seconds%24)*tour/24,fond=clair?'#f7f8fe':'#0c0d14';
  c.save();c.clearRect(0,0,w,h);c.globalAlpha=1;c.globalCompositeOperation='source-over';
  const peindreFond=(g,cols)=>{cols.forEach((v,i)=>Array.isArray(v)?g.addColorStop(v[0],v[1]):g.addColorStop(i/(cols.length-1),v));return g};
  const ligne=(x,y,X,Y,...cols)=>peindreFond(c.createLinearGradient(x,y,X,Y),cols);
  function tache(x,y,a,b,couleur,alpha,angle=0){
   c.save();c.translate(x,y);c.rotate(angle);c.scale(a,b);c.globalAlpha=alpha;
   c.fillStyle=peindreFond(c.createRadialGradient(0,0,0,0,0,1),[couleur,[.45,couleur+'77'],couleur+'00']);
   c.fillRect(-1,-1,2,2);c.restore();
  }
  function disque(x,y,r,col,a=1){
   c.globalAlpha=a;c.beginPath();c.arc(x,y,r,0,tour);c.fillStyle=col;c.fill();
  }
  function poussiere(n,hauteur){
   for(let i=0;i<n;i++){
    const u=hasard(i+3),x=w*(u+.008*sin(t+i)),y=h*(.04+hauteur*hasard(i+67)+.022*cos(i*.53+t));
    disque(x,y,.23+.8*hasard(9*i),clair?'#6c63c8':'#d5e4ff',(.34+.22*cos(t+i*4))*(clair?.6:1));
   }
  }
  function aurore(){
   const couleurs=clair?['#ea82c7','#9260ed','#547bff','#00b9cc','#5c8cf4']:['#e686df','#9c76ff','#508dff','#3ce6dd','#7d9dff'];
   tache(.55*w,.53*h,w*.58,h*.52,clair?'#d9d4fa':'#242051',.7);
   tache(w*(.34+.055*cos(t)),h*.53,.26*w,.53*h,couleurs[1],.32);
   tache(w*(.77+.065*sin(t)),h*.42,.29*w,.51*h,couleurs[3],clair?.22:.29);
   poussiere(116,.82);
   // Les voiles sont tracés par couches, depuis les traînées diffuses jusqu'à la crête.
   for(let k=1;k>=0;k--){
    const crete=[];
    const m=Math.ceil(w/2);
    for(let i=0;i<=m;i++){
     const x=i/m;
     crete.push(h*(.55+.05*k+.105*sin(6.5*x-.78+sin(t)*.67+k*2.7)+.096*sin(13*x+.56*cos(t)+k*1.7)+.037*cos(x*23-t+2*k)+.042*sin(16*x+t*2+k)));
    }
    const grad=ligne(0,0,w,0,couleurs[0],[.31+.054*sin(t),couleurs[1]],[.54+.044*cos(t),couleurs[2]],[.78+.055*sin(t),couleurs[3]],couleurs[4]);
    c.globalCompositeOperation=clair?'source-over':'lighter';
    for(let p=0;p<42;p++){
     let f=p/41;
     c.beginPath();
     for(let i=0;i<=m;i++){
      const u=i/m,dy=h*f*(.36+.14*sin(12*u-t+k*2)+.052*cos(17*u+t));
      c.lineTo(u*w+dy*(.44+.34*cos(u*5+k)),crete[i]-dy);
     }
     c.strokeStyle=grad;c.lineWidth=h/36;c.globalAlpha=(k?.042:.078)*pow(1-f,1.65);c.stroke();
    }
    c.lineWidth=.85;c.globalAlpha=k?.029:.045;c.strokeStyle=grad;
    for(let i=0;i<m;i++){
     const u=i/m,q=(.035+.16*hasard(i+16*k))*(1+.62*sin(u*66+t*2)+.22*cos(u*98-t)),dy=q*h;
     c.beginPath();c.moveTo(u*w,crete[i]);c.lineTo(u*w+dy*(.44+.34*cos(u*5+k)),crete[i]-dy);c.stroke();
    }
    for(const [r,a] of [[.11,.023],[.055,.046],[.022,.135],[.008,.29]]){
     c.lineWidth=Math.max(.65,h*r);c.globalAlpha=a*(k?.56:1);c.beginPath();
     for(let i=0;i<=m;i++)c.lineTo(i/m*w,crete[i]);
     c.stroke();
    }
   }
   c.globalCompositeOperation='source-over';
  }
  function lac(){
   const soleil=w*(.62+.016*sin(t)),horizon=h*.635,y=h*(.407+.027*cos(t));
   const ciel=clair?['#d9e8ff00','#c4d6ff','#f0c4e7','#ffd3b4']:['#21204400','#34356d','#a3709e','#f59c91'];
   c.fillStyle=ligne(0,0,0,horizon,...ciel);c.fillRect(0,0,w,horizon+.3);
   tache(soleil,horizon,w*.33,h*.65,clair?'#fffbd9':'#ffaf8a',.82);
   if(!clair)poussiere(61,.39);
   tache(soleil,y,h*.35,h*.35,'#ffd7af',.65);
   disque(soleil,y,h*.121,ligne(0,y-h*.13,0,y+h*.13,'#fffde5','#ffc699'));
   for(let i=0;i<13;i++){
    const x=(hasard(i+534)+.038*sin(t+i))*w;
    tache(x,h*(.18+.36*hasard(i+12)),w*(.04+.13*hasard(i+25)),h*.015,clair?'#fffdff':'#fed2ce',.38);
   }
   const montagnes=clair?['#aeafdc','#868fcf','#5b76b6','#435896']:['#856fa2','#514c85','#303767','#1c234b'];
   for(let k=0;k<4;k++){
    const base=horizon+k*.025*h;
    c.beginPath();c.moveTo(0,base);
    for(let i=0;i<=300;i++){
     const u=i/300,x=u+.004*(k+1)*sin(t+k);
     const z=.53+.21*cos(12*x+k*3.4)+.097*cos(29*x+k*2)+.059*cos(57*x-k*2.3)+.025*sin(152*x+7*k)+.012*cos(217*x+k);
     const pente=Math.min(1.15,abs(u-.62)*(2.2+.63*k)+.17-.16*k);
     const v=horizon-h*(.105+z*.455)*pente+h*(k*.052-.018);
     c.lineTo(u*w,Math.min(v,base));
    }
    c.lineTo(w,base);c.closePath();c.globalAlpha=.95;
    c.fillStyle=ligne(0,h*.35,0,base,montagnes[k],k>1?montagnes[k]:clair?'#ddd1ed':'#cb919f');c.fill();
   }
   c.globalAlpha=1;
   c.fillStyle=ligne(0,horizon,0,h,clair?'#b4bfe2':'#484978',clair?'#829fda':'#242e57',fond);
   c.fillRect(0,horizon,w,h-horizon);
   tache(soleil,horizon,w*.21,h*.45,clair?'#fff0c8':'#ffb19a',.89);
   for(let i=0;i<230;i++){
    const d=hasard(i+84),x=soleil+(hasard(i*54)-.5)*w*(.035+d*.16)+h*.023*cos(2*t+i),Y=horizon+(d*.337+.008*sin(i+2*t))*h;
    c.globalAlpha=(.2+.53*hasard(i+31))*(1-d*.75);c.fillStyle='#ffedcd';c.fillRect(x,Y,h*(.015+.105*hasard(i+62)),.5+.72*hasard(4*i));
   }
   for(let i=0;i<106;i++){
    const u=hasard(242+i),d=hasard(243+i);
    c.globalAlpha=.19;c.fillStyle=clair?'#eef2ff':'#90afe9';c.fillRect((u+.012*sin(t*2+i))*w,horizon+.34*d*h,w*(.007+.06*hasard(i+501)),.75);
   }
   // Deux promontoires au premier plan.
   c.globalAlpha=1;
   for(let cote=0;cote<2;cote++){
    c.save();if(cote){c.translate(w,0);c.scale(-1,1)}
    const limite=cote?.256:.447;
    c.fillStyle=clair?'#52679d':'#171e3c';c.beginPath();c.moveTo(0,h);
    for(let i=0;i<=150;i++){const u=i/150;c.lineTo(u*w*limite,h*(.535+.348*u+(.052*cos(8*u)+.025*sin(16*u)+.012*sin(47*u))*(1-u)))}
    c.lineTo(0,h*.96);c.fill();
    c.strokeStyle=c.fillStyle;c.lineWidth=.75;
    for(let i=0;i<90;i++){
     const u=hasard(81*i+cote)*.85,x=u*w*limite,Y=h*(.546+.348*u+(.052*cos(8*u)+.025*sin(16*u)+.012*sin(47*u))*(1-u)),a=h*(1-u)*(.025+.14*hasard(i+13));
     c.beginPath();c.moveTo(x,Y-a);c.lineTo(x+a*.2,Y+a*.1);c.lineTo(x-a*.2,Y+a*.1);c.fill();
    }
    c.restore();
   }
   c.strokeStyle=clair?'#675e91':'#33294e';c.lineWidth=1.18;c.lineCap='round';
   for(let i=0;i<3;i++){
    const x=w*(.405+i*.037+.028*sin(t)),y=h*(.239+.045*cos(t+i)+.046*sin(i*3.7)),r=h*(.024+i*.004);
    c.beginPath();c.moveTo(x-r,y-r*.27);c.quadraticCurveTo(x-r*.5,y-r*.4,x,y+r*.25);c.quadraticCurveTo(x+r*.36,y-r*.57,x+r,y-r*.56);c.stroke();
   }
  }
  function voile(){
   const teintes=clair?['#d662aa','#8854ea','#3069e9','#079eac']:['#f598ca','#ac78ff','#6395ff','#59d9f9'];
   for(let i=0;i<3;i++)tache((.24+i*.31+.05*cos(t+i))*w,(.47+.09*sin(i+t))*h,.235*w,h*.38,teintes[i+1],clair?.14:.18);
   c.globalCompositeOperation='source-over';
   const g=ligne(0,0,w,0,teintes[0],[.36+.06*sin(t),teintes[1]],[.67+.05*cos(t),teintes[2]],teintes[3]);
   for(let i=0;i<51;i++){
    const f=i/50,v=f*2-1;
    c.beginPath();c.moveTo(-.04*w,h*(.63+.12*v));
    c.bezierCurveTo(w*(.26+.047*cos(t)),h*(.72-.93*v+.15*sin(t)),w*(.365+.028*cos(t+1)),h*(.62+.52*v+.19*cos(t+v)),w*.535,h*(.52+.08*v+.11*sin(t+.35*v)));
    c.bezierCurveTo(w*(.705-.028*cos(t+1)),h*(.42-.36*v+.22*sin(t+.35*v)-.19*cos(t+v)),w*(.805+.045*cos(t)),h*(.65+.78*v+.24*cos(t+v)),w*1.05,h*(.39-.108*v));
    c.strokeStyle=g;c.lineWidth=i%10===0?1.35:1.04;c.globalAlpha=(clair?.48:.40)*(.33+.67*pow(cos(7*f+t),2));
    c.stroke();
   }
   c.globalCompositeOperation='source-over';
  }
  function opaline(){
   const teintes=clair?['#9780ff','#5b99ff','#e790dc','#35b9c9']:['#9b69f5','#458aff','#e677cb','#59cede'];
   for(let i=0;i<3;i++)tache((.3+.21*i+.05*sin(t+i))*w,(.57-.15*cos(i+t))*h,w*.22,h*.46,teintes[i],.23);
   for(let i=0;i<39;i++){
    const x=(hasard(i*19)+.022*sin(t+i))*w,y=(hasard(i+74)+.05*cos(t+i))*h,r=(.012+.027*hasard(i+23))*h;
    tache(x,y,r,r,teintes[i%4],.34);
   }
   const corps=[[.18,.54,.092,2],[.395,.35,.157,1],[.688,.45,.20,3],[.857,.51,.264,1],[.757,.71,.078,2],[.511,.49,.385,0],[.302,.67,.211,2],[.635,.69,.132,1],[.938,.32,.058,3]];
   const s=Math.min(h,w/4.15);
   for(let i=0;i<corps.length;i++){
    const [u,v,r,k]=corps[i],x=(u+.021*sin(t+i*1.85))*w,y=(v+.074*cos(t+i*1.28))*h,R=s*r,teinte=teintes[k],bord=clair?'#ffffff':'#c3dfff';
    c.save();c.translate(x,y);c.rotate(.14*sin(t+i));
    tache(0,0,R*1.36,R*1.36,teinte,.27);
    c.beginPath();c.arc(0,0,R,0,tour);
    c.fillStyle=peindreFond(c.createRadialGradient(-R*.17,-R*.27,0,0,0,R),[bord+'14',[.57,teinte+'36'],[.82,teinte+'59'],[.95,bord+'75'],teinte+'99']);
    c.globalAlpha=1;c.fill();c.save();c.clip();
    tache(-R*.28,-R*.8,R*.97,R*.54,'#ffffff',.54,-.54);
    tache(R*.24,R*.78,R*.91,R*.35,teintes[(k+2)%4],.96,-.44);
    tache(-R*.55,R*.45,R*.75,R*.33,teintes[(k+1)%4],.76,.99);
    tache(R*.72,-R*.49,R*.66,R*.25,teintes[3],.8,1.27);
    tache(0,R*.15,R*.84,R*.64,clair?'#f7f8fe':'#11132c',.66);
    c.restore();
    c.strokeStyle=ligne(-R,-R,R,R,'#ffffff',teinte+'ba',bord+'55',teintes[(k+2)%4],'#ffffff');c.lineWidth=1.02;c.stroke();
    c.beginPath();c.arc(0,0,R*.93,3.54,4.76);c.lineWidth=Math.max(.8,R*.033);c.strokeStyle=ligne(-R,0,0,0,'#ffffff00','#ffffffed','#ffffff00');c.stroke();
    c.beginPath();c.arc(0,0,R*.89,.41,1.66);c.lineWidth=R*.026;c.strokeStyle=ligne(0,0,R,0,bord+'00',bord,bord+'00');c.stroke();
    c.restore();
   }
  }
  [aurore,lac,voile,opaline][mode]();
  c.globalAlpha=1;c.globalCompositeOperation='destination-in';
  c.fillStyle=ligne(0,0,w,0,'#0000',[mode===1?.26:.17,'#000'],[.94,'#000'],'#000c');c.fillRect(0,0,w,h);
  c.fillStyle=ligne(0,0,0,h,'#0000',[.145,'#000'],[.84,'#000'],'#0000');c.fillRect(0,0,w,h);
  c.restore();
 }
 return {noms,peindre};
})();
// Une seule animation à la fois, avec la même phase sur le bureau, dans Projets et dans les réglages.
const montrerBandeau = (() => {
  const motifs = parId('g-motifs'), vitesses = parId('g-vitesse'), reglages = parId('reglages');
  const bureau = document.createElement('canvas'), projets = parId('a-bandeau');
  bureau.setAttribute('aria-hidden', 'true');
  parId('ir-entete').append(bureau);
  const enteteLanceur = elt('canvas', 'ir-paysage');
  enteteLanceur.setAttribute('aria-hidden', 'true');
  parId('l-titre').after(enteteLanceur);
  const notes = parId('nouveautes'), cielNotes = notes.querySelector('.ir-ciel canvas');
  const cielAccueil = accueil.querySelector('.ir-ciel canvas');
  const recherche = parId('recherche'), paysageRecherche = recherche.querySelector('canvas');
  const paysageMenu = elt('canvas'), resume = elt('span');
  paysageMenu.setAttribute('aria-hidden', 'true');
  parId('g-menu').append(elt('aside', 'ir-ambiance', paysageMenu, resume));
  const apercus = Paysages.noms.map(nom => {
    const bouton = document.createElement('button'), toile = document.createElement('canvas');
    bouton.type = 'button';
    bouton.dataset.bandeau = nom.toLowerCase();
    toile.setAttribute('aria-hidden', 'true');
    bouton.append(toile, nom);
    bouton.onclick = () => geste('', 'bandeau', bouton.dataset.bandeau);
    motifs.append(bouton);
    return toile;
  });
  const choixVitesse = [...vitesses.querySelectorAll('button')];
  for (const b of choixVitesse) b.onclick = () => geste('', 'vitesseBandeau', b.dataset.vitesse);

  const reduire = matchMedia('(prefers-reduced-motion: reduce)'), visibles = new Set();
  let motif = 0, vitesse = .5, temps = 0, precedent = 0, image, active, clair;
  function peindre(toile, i, seconde) {
    const w = toile.clientWidth, h = toile.clientHeight;
    if (!w || !h) return;
    const echelle = Math.min(1.65, Math.max(1.25, devicePixelRatio), 1800 / w);
    const largeur = Math.round(w * echelle), hauteur = Math.round(h * echelle);
    if (toile.width !== largeur || toile.height !== hauteur) {
      toile.width = largeur;
      toile.height = hauteur;
    }
    const c = toile.getContext('2d');
    c.setTransform(largeur / w, 0, 0, hauteur / h, 0, 0);
    Paysages.peindre(c, i, seconde, clair, w, h);
  }
  function animer(maintenant) {
    if (maintenant - precedent >= 1000 / 25) {
      temps = (temps + Math.min(100, maintenant - precedent) * vitesse / 1000) % 24;
      precedent = maintenant;
      peindre(active, motif, temps);
    }
    image = requestAnimationFrame(animer);
  }
  function actualiser() {
    cancelAnimationFrame(image);
    if (document.hidden || !enSillage()) return;
    clair = document.documentElement.dataset.ton === 'nacre';
    if (recherche.open) active = paysageRecherche;
    else if (notes.open) active = cielNotes;
    else if (accueil.open) active = cielAccueil;
    else if (lanceur.open) active = enteteLanceur;
    else if (reglages.open) {
      apercus.forEach((toile, i) => {
        if (visibles.has(toile) && i !== motif) peindre(toile, i, 0);
      });
      // Quand la vignette quitte l’écran, le menu prend le relais au même instant.
      active = visibles.has(apercus[motif]) ? apercus[motif] : paysageMenu;
      if (active !== paysageMenu && visibles.has(paysageMenu)) peindre(paysageMenu, motif, temps);
    } else active = parId('avancement').hidden ? bureau : projets;
    if (!visibles.has(active)) return;
    peindre(active, motif, temps);
    if (!reduire.matches) {
      precedent = performance.now();
      image = requestAnimationFrame(animer);
    }
  }
  const vue = new IntersectionObserver(entrees => {
    for (const e of entrees) e.isIntersecting ? visibles.add(e.target) : visibles.delete(e.target);
    actualiser();
  });
  const taille = new ResizeObserver(actualiser);
  for (const toile of [bureau, projets, enteteLanceur, paysageMenu, paysageRecherche, cielAccueil, cielNotes, ...apercus]) {
    vue.observe(toile);
    taille.observe(toile);
  }
  const changements = new MutationObserver(actualiser);
  changements.observe(document.documentElement, { attributeFilter: ['data-ton', 'data-theme'] });
  changements.observe(notes, { attributeFilter: ['open'] });
  changements.observe(accueil, { attributeFilter: ['open'] });
  changements.observe(recherche, { attributeFilter: ['open'] });
  changements.observe(lanceur, { attributeFilter: ['open'] });
  changements.observe(reglages, { attributeFilter: ['open'] });
  changements.observe(parId('avancement'), { attributeFilter: ['hidden'] });
  document.addEventListener('visibilitychange', actualiser);
  reduire.addEventListener('change', actualiser);

  let initialise = false;
  return d => {
    const suivant = Math.max(0, apercus.findIndex(t => t.parentElement.dataset.bandeau === d.bandeau));
    const rythme = d.vitesseBandeau === 'lent' ? 1 : .5;
    if (initialise && motif === suivant && vitesse === rythme) return;
    initialise = true;
    motif = suivant;
    vitesse = rythme;
    resume.textContent = Paysages.noms[motif] + ' · ' + (vitesse === 1 ? 'Lent' : 'Très lent');
    apercus.forEach((t, i) => t.parentElement.setAttribute('aria-pressed', i === motif));
    for (const b of choixVitesse) b.setAttribute('aria-pressed', b.dataset.vitesse === (vitesse === 1 ? 'lent' : 'tres-lent'));
    actualiser();
  };
})();


// L'onde de Nouvelle tâche reste indépendante du paysage choisi pour le bandeau.
(() => {
  const bouton = parId('nouvelle'), ruban = elt('canvas', 'ir-ruban');
  const reduire = matchMedia('(prefers-reduced-motion: reduce)');
  ruban.width = 200;
  ruban.height = 80;
  ruban.setAttribute('aria-hidden', 'true');
  bouton.append(ruban);
  const c = ruban.getContext('2d'), motif = Paysages.noms.indexOf('Voile');
  let image, depart, dernier;
  function peindre(t) {
    if (!enSillage() || document.hidden || !parId('avancement').hidden || !bouton.matches(':hover,:focus-visible')) return;
    if (!dernier || t - dernier >= 32) {
      dernier = t;
      Paysages.peindre(c, motif, (t - depart) / 220, document.documentElement.dataset.ton === 'nacre', ruban.width, ruban.height);
    }
    if (!reduire.matches) image = requestAnimationFrame(peindre);
  }
  function reprendre() {
    cancelAnimationFrame(image);
    depart = performance.now();
    dernier = 0;
    peindre(depart);
  }
  for (const evenement of ['pointerenter', 'focus']) bouton.addEventListener(evenement, reprendre);
  bouton.addEventListener('click', () => {
    if (!enSillage() || reduire.matches) return;
    bouton.animate([{ boxShadow: '0 0 0 0 var(--violet)' }, { boxShadow: '0 0 0 13px transparent' }],
      { pseudoElement: '::after', duration: 460, easing: 'ease-out' });
  });
  reduire.addEventListener('change', reprendre);
  document.addEventListener('visibilitychange', reprendre);
  new MutationObserver(reprendre).observe(document.documentElement, { attributeFilter: ['data-ton', 'data-theme'] });
})();
