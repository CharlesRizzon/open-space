'use strict';
// Plateau et lumière du village. Même projection que Geek, décor statique redessiné au changement de cadrage.
const reliefVillage = (() => {
  const NX = 12.1, hauteurInitiale = 10.1;
  const allees = [3.96, 6.96, 9.79], sortie = { x: NX - 2.7, y: 3.2 };
  const places = Array.from({length:6}, (_, i) => ({x:1.9+(i%3)*3.15, y:allees[1+Math.floor(i/3)]-.24,n:i}));
  let chute;
  const animer = (ms,n,f,x,y) => { chute={ms,n,f,x,y}; };
  const alea = (i,j=0) => hash(`val|${i}:${j}`)%65536/65536;
  const pres = (x,y,z,f) => {g.save();g.translate(...P(x,y,z));f();g.restore();};
  const poly = (k,...p) => plein(chemin(p,.25),k);
  function lueur(x,y,r,k,a){
    const d=g.createRadialGradient(x,y,0,x,y,r);d.addColorStop(0,k);d.addColorStop(1,k+'00');plein(rond(x,y,r),d,a);
  }
  function lanterne(x,y) {
    const bois=['#cf945d','#874c32','#442c2e'];
    boite(x-.11,x+.11,y-.11,y+.11,0,.28,'#a89990','#79675e','#43384a');
    boite(x-.05,x+.05,y-.05,y+.05,.28,1,...bois);
    boite(x-.12,x+.12,y-.12,y+.12,.95,1,...bois);
    boite(x-.09,x+.09,y-.09,y+.09,1,1.24,'#ffeabc','#fff6a4','#ffbc51');
    boite(x-.13,x+.13,y-.13,y+.13,1.24,1.3,'#99674a','#503a37','#352737');
    pres(x,y,1.12,()=>{lueur(0,0,94,'#ff7822',.43);lueur(0,0,37,'#ffdc71',.68);});
    flaque('SOL',x,y,.01,165,'#ff9e44',.6-.4*LUM.jour);
  }
  function sapin(x,y,h,graine) {
    const k=selon('#286469','#447062','#4b9468');
    pres(x,y,0,()=>{
      ombre(10,4,h*47,h*23,.42);g.scale(h,h);
      boite(-.06,.06,-.06,.06,0,.53,'#bf9159','#945538','#422b34');
      for(let i=0;i<3;i++){
        const r=43-7*i,z=-45-i*31,haut=z-65+i*5,c=melange(k,'#78ae80',.065*i+.15*alea(graine));
        const p=[[-r,z],[-.46*r,z+13],[.22*r,z+18],[.72*r,z+11],[r,z-1]];
        const facettes=[melange(c,'#f3db8b',.27),c,melange(c,'#081d32',.39),melange(c,'#101f39',.61)];
        for(let j=0;j<4;j++) poly(facettes[j],p[j],p[j+1],[1,haut]);
      }
    });
  }
  function roche(x,y,s){
    pres(x,y,0,()=>{
      g.scale(s,s);ombre(0,0,43,17,.4);
      poly('#5c6275',[-38,-15],[0,-30],[33,-15],[31,2],[4,14],[-30,7]);
      poly('#414660',[5,-4],[33,-15],[31,2],[4,14]);
      poly('#8ca7a4',[-38,-15],[-9,-33],[19,-27],[33,-15],[5,-4],[-20,-6]);
    });
  }
  // La falaise et l'herbe sont mises en cache avec le décor.
  function ilot(NY){
    const L=NX+.35,H=NY+.43,marge=-.45;
    const gazon=selon('#346064','#7c875d','#7ea561'),bas=selon('#223e50','#586647','#497757');
    boite(marge,L,marge,H,-1.03,-.08,'#434357','#4e4350','#2c273b',6);
    for(const cote of [0,1]){
      const fin=cote?H:L;
      for(let n=0,a=marge;a<fin;n++){
        const b=Math.min(fin,a+.3+alea(n,cote)*.63);
        const bloc=(z,h,ep,c,d,e)=>boite(...(cote?[L-.12,L+ep,a,b]:[a,b,H-.12,H+ep]),z,h,c,d,e,3);
        const v=alea(n,12),k=melange('#48415a','#88727a',v*.7);
        bloc(-1.04-alea(n,13)*.25,-.16,.04+v*.1,k,k,melange(k,'#180f2d',.5));
        bloc(-.49-alea(n,41)*.32,-.1,.11+v*.08,'#b29983',melange(k,'#e99865',.21),melange(k,'#251935',.31));
        bloc(-.27-alea(n,17)*.09,.005,.14,gazon,melange(gazon,'#2c393f',.34),bas);
        a=b;
      }
    }
    const dessus=boite(marge,L,marge,H,-.15,0,gazon,bas,bas,4);
    g.save();g.clip(dessus);
    for(let i=0;i<Math.min(1300,L*H*5);i++){
      const x=alea(i,18)*(L+.5)-.5,y=alea(i,26)*(H+.5)-.5;
      pres(x,y,0,()=>{
        plein(rond(0,0,38+alea(i,27)*50,24),i%3?'#0d303c':'#f6da6e',.085);
        for(let j=0;j<3;j++) plein(rond(j*5,j%2*4,2,4,-.3+j*.3),j===2?'#203638':'#cbd567',.46);
        if(i%7===0)for(let j=0;j<4;j++)plein(rond(5+j*8,6*Math.sin(j*4),3.7),['#fbe995','#ff8a76','#a6afff'][i%3]);
      });
    }
    g.restore();
    // Le ruisseau traverse les chemins avant de tomber entre les roches.
    face([[.05,3.8],[.86,3.8],[.86,H],[.05,H]],'#183d53');
    face([[.14,4],[.81,4],[.81,H+.15],[.14,H+.15]],selon('#227792','#43869a','#45b5bf'));
    for(let i=0;i<(H-4)*9;i++){
      const x=.22+alea(i,91)*.44,y=4+alea(i,92)*(H-4);
      ligne(trace([[x,y,0],[x+.13,y+.035,0]]),2,'#b6fffa90');
    }
    for(let i=0;i<7;i++){
      const j=.12+i*.1;
      face([[j,H+.16,0],[j+.1,H+.16,0],[j+.1,H+.16,-1.55],[j,H+.16,-1.55]],['#379cbb','#69daeb','#9ae3e8','#5ecedd'][i%4],0);
    }
    pres(.47,H+.16,-1.55,()=>{lueur(0,0,92,'#59e8ff',.24);for(let i=0;i<27;i++)plein(rond((alea(i,2)-.5)*103,(alea(i,3)-.5)*40,5+alea(i,4)*10),'#9cfcff',.58);});
    animer(135,8,i=>image('vifchute'+i,174,278,85,32,()=>{
      for(let j=0;j<19;j++){const x=alea(j,51)*68-34,y=((j*7+i)%8)*22+x*.56;
        ligne(`M${x} ${y}v${6+alea(j,53)*20}`,2+alea(j,54)*4,'#dbffff98');
        plein(rond(x*1.25,183-15*Math.sin(j+i*.79),3+alea(j,77)*6),'#edffff',.72);}
    }),.47,H+.17);
    for(let i=0;i<(H-4)*2;i++)roche(i%2?-.02:.94,4.2+i*.49,.45+alea(i,5)*.51);
  }
  function pave(x,y,largeur,hauteur) {
    const ton=selon('#7c7474','#b5946f','#d4b68b');
    face([[x,y],[x+largeur,y],[x+largeur,y+hauteur],[x,y+hauteur]],melange(ton,'#382741',.38),6);
    const cols=Math.max(2,Math.round(largeur/.31)),rangs=Math.max(2,Math.round(hauteur/.28)),l=largeur/cols,h=hauteur/rangs;
    for(let j=0;j<rangs;j++)for(let i=0;i<cols;i++){
      const a=x+l*i,b=y+h*j,k=melange(ton,alea(i,j)>.48?'#ffdeae':'#443d4f',alea(i,j+1)*.27);
      face([[a,b],[a+l-.008,b],[a+l-.008,b+h-.009],[a,b+h-.009]],k,4);
    }
  }
  function pont(y) {
    for(let i=0;i<9;i++){
      const x=-.22+i*.17;
      boite(x,x+.16,y-.47,y+.47,.01,.095,'#ba8350','#875340','#4f3737',2);
    }
    for(const bord of [y-.43,y+.43]) {
      for(const x of [-.18,.45,1.22]) boite(x-.05,x+.05,bord-.05,bord+.05,0,.44,'#e6b479','#965735','#593535');
      boite(-.25,1.27,bord-.03,bord+.03,.31,.39,'#e1a966','#894931','#34273e');
    }
  }
  function enseigne(x,y,nom){
    const c=teinte(nom);
    boite(x-.04,x+.04,y-.04,y+.04,0,1.05,'#e2af6c','#86533d','#553241');
    plan('YR',x,y+.58,.99,()=>{
      plein(rr(-3,-8,129,51,7),'#37243a'); plein(rr(0,-6,123,45,5),melange(c,'#190f26',.63));
      plein(rr(3,-5,117,6,2),c); g.fillStyle='#fffae7';g.font='bold 20px "Segoe UI"';g.textAlign='center';g.fillText(nom||'Village',62,27,110);
    });
  }
  function decor(projet, niveaux, NY = hauteurInitiale, stade = 0) {
    const bandes = NY>hauteurInitiale ? [...allees, NY-.31] : allees;
    ilot(NY);
    const chemin=NX-.62;
    pave(chemin-.45,bandes[0],.9,bandes.at(-1)-bandes[0]+.43);
    for(const y of bandes) { pave(.88,y-.41,chemin-.41,.82); pont(y); }
    pave(sortie.x-.78,sortie.y-.3,1.56,1.34); pave(1.38,2.2,1.34,1.51);
    for(const b of places) {
      const c=teinte(projet);
      pres(b.x+.28,b.y-.52,0,()=>ombre(10,0,163,66,.32));
      boite(b.x-.53,b.x+1.49,b.y-1.42,b.y+.24,0,.065,'#706467','#473b42','#352f42',5);
      boite(b.x-.53,b.x+1.49,b.y-1.42,b.y+.24,.06,.085,melange(c,'#573e39',.74),c,melange(c,'#19162c',.4),4);
      for(let i=0;i<9;i++){
        const a=b.x-.52+.223*i;
        boite(a,a+.216,b.y-1.4,b.y+.22,.08,.105,melange('#ae7347',c,.11+alea(i,b.n)*.16),'#6b4537','#623d31',2);
      }
    }
    const objets=[];
    const arbre=(x,y,h)=>objets.push([x+y,()=>sapin(x,y,h,x+y)]);
    for(let i=0;i<NX;i++) arbre(i-.26,-.25,1.25+alea(i,38)*1.25);
    for(let i=0;i<NY;i++) arbre(-.43,i+.1,.9+alea(i,39)*1.15);
    for(let i=5;i<NY;i++) arbre(NX+.23,i,.48+alea(i,40)*.74);
    for(let i=0;i<NX-1;i+=3) arbre(1.37+i,NY+.49,.36+alea(i,45)*.44);
    for(let x=4;x<NX-5.3;x+=.87) arbre(x,1,1.52+alea(x,48)*.54);
    const maison=(x,y,f)=>objets.push([x+y,()=>pres(x,y,0,()=>{ombre(56,-28,267,125,.53);f();})]);
    maison(2.07,2.65,()=>aubergeVillage(niveaux.auberge)); maison(sortie.x,sortie.y,()=>chateauVillage(niveaux.chateau));
    if (stade) objets.push([8.4,()=>pres(5.5,2.9,0,()=>monumentVillage(stade))]);
    objets.push([7,()=>enseigne(1.02,6.16,projet)]);
    for(const [i,y] of bandes.entries()){
      for(const x of [1.32,chemin-.67]) objets.push([x+y-.6,()=>lanterne(x,y-.6)]);
      for(let x=2;x<NX-2;x+=.56) if(i===bandes.length-1) {
        const z=NY+.26;
        boite(x,x+.08,z,z+.08,0,.4,'#dda566','#9f6846','#58353d');
        for(const h of [.11,.28]) boite(x,x+.55,z,z+.05,h,h+.055,'#dfae6c','#935a3a','#47333b');
      }
    }
    objets.sort(([a],[b])=>a-b).forEach(([,f])=>f());
  }
  function ciel(w,h){
    const jour=LUM.jour;
    for(let i=0;i<130;i++){
      const x=alea(i,'c')*w,y=alea(i,'y')*h;
      plein(rond(x,y,.4+alea(i,'r')*1.35),'#ffedb9',.68-.45*jour);
      if(i%11===0)lueur(x,y,9,'#ffb758',.45);
    }
    for(let i=0;i<4;i++){
      const l=100+i*35,Y=h*(.62+i*.115);
      const points=[[-10,h],[0,Y]];
      for(let j=0;j<w/l+1;j++)points.push([j*l,Y-h*alea(j,i)*.18],[j*l+l*.6,Y+h*.03]);
      points.push([w+120,h]);
      plein(chemin(points,15),selon('#080e22','#211934','#182a46'),.16+i*.1);
    }
  }
  function cadran(h,j){
    return image('horloge-bourg'+h+j,326,144,163,72,()=>{
      const k='#f3c384';
      plein(rr(-135,-52,270,115,17),'#2d1f2c');
      plein(rr(-135,-60,270,115,17),'#6b4334');
      plein(rr(-126,-52,252,99,13),'#231e30');ligne(rr(-126,-52,252,99,13),3,k);
      for(const x of [-111,111])for(const y of [-37,32])plein(rond(x,y,4),k);
      g.textAlign='center';g.fillStyle='#ffdda6';g.font='bold 59px Georgia';g.fillText(h,0,4);
      g.font='600 25px Segoe UI';g.fillStyle='#dab487';g.fillText(j,0,34);
    });
  }
  return {decor,ciel,cadran,lueur,places,sortie,NX,NY:hauteurInitiale,get chute(){return chute;}};
})();
