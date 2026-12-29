'use strict';
// Corps à pans coupés, voiles, verrerie et lunette du quartier des artisans.
// Le pied de chaque édifice reste au même endroit du piquet à la dernière amélioration.
function edificeVillage(type, niveau = 0, f = 0) {
  const etat = niveau >= 2 ? 2 : niveau >= 1 ? 1 : 0, pose = etat ? f & 7 : 0;
  return image('vifQuartier|' + type + '|' + etat + '|' + pose, 380, 390, 190, 325,
    () => quartierVillage(type, etat, pose));
}
function quartierVillage(type, niveau, f) {
  const luxe = niveau === 2, nuit = 1 - LUM.jour;
  const bois = selon('#773f51','#a85532','#985431'), pierre = selon('#859bd0','#ffbe82','#ecd3a7');
  const ardoise = selon('#3e4c85','#805869','#85757a'), or = '#ffb940', clair = '#fff2a1';
  const jade = selon('#179982','#3fa57e','#23bf87'), bleu = selon('#365799','#405eae','#3078b9');
  const place = (x,y,angle,dessin) => { g.save(); g.translate(x,y); g.rotate(angle); dessin(); g.restore(); };
  const pol = (k,...pts) => plein(chemin(pts,.7),k);
  const halo = (x,y,r,k,a) => {
    const d = g.createRadialGradient(x,y,0,x,y,r); d.addColorStop(0,k); d.addColorStop(1,k+'00');
    plein(rond(x,y,r),d,a);
  };
  const perle = (x,y,r=6) => {
    plein(rond(x,y,r),'#b66229'); plein(rond(x-1,y-1,r*.88),or); plein(rond(x-r*.31,y-r*.41,r*.43),clair);
  };
  const etoile = (x,y,r) => place(x,y,0,()=>{
    g.scale(r/10,r/10); plein('M0 -13 L3 -3 L11 0 L3 3 L0 13 L-3 3 L-11 0 L-3 -3Z',clair);
  });
  // Un anneau relie deux sections octogonales. Les faces du fond passent avant la façade.
  const point = (r,z,i) => [Math.sin(i*Math.PI/4)*r, -z+Math.cos(i*Math.PI/4)*r*.53];
  function anneau(bas,haut,r,s,c) {
    const tons = [-.1,-.28,-.45,-.49,-.31,-.07,.22,.11];
    for (const i of [4,3,5,2,6,1,7,0]) {
      const t=tons[i], k=melange(c,t<0?'#110e37':'#ffedb6',Math.abs(t));
      pol(k,point(r,bas,i),point(r,bas,i+1),point(s,haut,i+1),point(s,haut,i));
    }
  }
  function toit(z,r,h,k) {
    anneau(z-12,z,r*.9,r,'#39243d');
    for(let i=0;i<5;i++){
      const a=r*(1-i/5),b=r*(1-(i+1)/5),p=z+h*i/5;
      anneau(p,p+4,a,a,i===0&&luxe?or:melange(k,'#33153b',.4));
      anneau(p+4,p+h/5,a,Math.max(0,b-4),k);
    }
    if(luxe) for(const i of [-1,0,1]) ligne('M'+point(r,z,i).join(' ')+' L0 '+(-z-h),3,or);
    perle(0,-z-h,7);
  }
  function entree(z,k) {
    place(-26,z,0,()=>{
      g.transform(.93,.22,0,1,0,0);
      plein('M-25 0 V-37 A25 25 0 0 1 25 -37 V0Z',k);
      plein('M-19 0 V-36 A19 19 0 0 1 19 -36 V0Z','#32213b');
      plein('M-15 0 V-35 A15 15 0 0 1 15 -35 V0Z',bois);
      ligne('M-15 -32 H15 M-15 -10 H15 M0 -47 V-1',3,'#562b31');
      perle(9,-20,3.8);
      plein(rr(-30,-4,60,8,2),pierre);
    });
  }
  function baie(x,y,inclinaison,k='#ffb82f') {
    place(x,y,0,()=>{
      g.transform(.91,inclinaison,0,1,0,0);
      plein('M-15 18 V-5 A15 15 0 0 1 15 -5 V18Z','#31203d');
      plein('M-11 14 V-5 A11 11 0 0 1 11 -5 V14Z',k);
      plein(rr(-11,1,22,12,1),clair,.9); ligne('M0 -14 V15 M-11 0 H11',3,'#6d3942');
      plein(rr(-18,16,36,5,1),luxe?or:pierre);
    });
    halo(x,y,39,k,.2+.43*nuit);
  }
  function fanion(x,y) {
    place(x,y,0,()=>{
      ligne('M0 1 V-41',4,or);
      plein('M1 -40 Q13 -47 31 -40 L59 -38 L45 -29 L57 -20 Q34 -16 23 -21 Q12 -24 1 -19Z','#b61b39');
      plein('M1 -40 Q13 -47 31 -40 L59 -38 Q32 -30 20 -36 L18 -22 L1 -19Z','#ff4348');
      etoile(12,-32,5); perle(0,-42,4);
    });
  }
  function chantier() {
    pol('#633b2f80',[-126,-20],[0,-75],[126,-20],[0,42]);
    pol('#a0683f80',[-107,-20],[0,-66],[107,-20],[0,31]);
    for (const d of [-1,1]) {
      ligne('M0 -111 Q'+(d*60)+' -53 '+(d*118)+' -54 Q'+(d*76)+' 0 0 6',3,'#d7ad68');
    }
    for (const [x,y] of [[0,-75],[-118,-19],[118,-19],[0,40]]) {
      place(x,y,0,()=>{
        plein(rr(-7,-44,14,46,2),'#5a3030'); plein(rr(-7,-44,8,44,2),bois);
        plein(rond(0,-44,7,4),'#f5c382'); plein(rr(-8,-36,16,5,2),'#e2af6b');
      });
    }
    place(-34,-19,.4,()=>{
      for(let i=0;i<3;i++){ plein(rr(-38,-18+i*9,78,11,2),'#764129'); plein(rr(-38,-18+i*9,78,7,2),'#d89257'); }
    });
    plein('M4 -118 L43 -112 L4 -100Z',type==='moulin'?'#ff5b37':type==='laboratoire'?jade:bleu);
  }
  function moulin() {
    anneau(0,20,91,86,ardoise); anneau(20,170,86,57,pierre);
    for(const i of [-1,0,1,2]) ligne('M'+point(86,20,i).join(' ')+' L'+point(57,170,i).join(' '),6,bois);
    anneau(68,76,80,80,bois); anneau(153,168,62,70,bois);
    entree(39,ardoise); baie(29,-70,-.22);
    if(luxe){
      anneau(74,83,103,103,bois);
      for(const i of [-2,-1,0,1,2]) ligne('M'+point(97,83,i).join(' ')+' L'+point(97,106,i).join(' '),5,bois);
      anneau(104,112,101,101,or);
    }
    toit(174,89,82,luxe?'#c32941':'#d8512a');
    if(luxe) fanion(0,-257);
    // Le moyeu est devant la tour. Quatre quarts de tour identiques, sans saut à la boucle.
    place(-39,-174,0,()=>{
      g.transform(.94,.28,0,1,0,0); g.rotate((f+.5)*Math.PI/16);
      for(let i=0;i<4;i++){
        g.rotate(Math.PI/2);
        plein('M-4 -21 L-4 -131 L31 -126 L20 -37Z','#9a6843');
        plein('M1 -37 V-126 L27 -122 L18 -39Z',selon('#ccd7ed','#fff0b7','#fff6da'));
        for(let j=0;j<5;j++) ligne('M0 '+(-51-j*15)+' l'+(19+j*1.6)+' 3',2,'#d5a469');
        if(luxe) plein('M1 -125 L28 -122 L26 -103 L1 -106Z','#f33d37');
        ligne('M0 0 V-132',7,'#7c3e30'); ligne('M-1 0 V-132',2.6,'#dd9b53');
      }
      perle(0,0,16); plein(rond(0,0,6),'#7a3d33');
    });
  }
  function fiole(x,y,k,e) {
    place(x,y,0,()=>{
      g.scale(e,e);
      plein('M-9 -43 H9 V-27 L22 0 Q28 13 14 14 H-14 Q-28 13 -22 0 L-9 -27Z','#b9eff8');
      plein('M-12 -13 H12 L19 1 Q23 10 13 10 H-13 Q-23 10 -19 1Z',k);
      plein(rr(-11,-49,22,11,3),'#985039'); plein(rr(-13,-40,26,6,2),or);
      ligne('M-8 -17 L-15 -2',4,'#ffffff'); plein(rond(8,3,3),'#fff');
      halo(0,0,46,k,.33+.38*nuit);
    });
  }
  function laboratoire() {
    anneau(0,17,107,102,ardoise); anneau(17,125,102,97,pierre);
    for(const i of [-2,-1,0,1,2]) ligne('M'+point(102,17,i).join(' ')+' L'+point(97,125,i).join(' '),9,bois);
    anneau(82,90,103,102,bois); entree(49,bois); baie(36,-13,-.22,'#76ffc5');
    toit(138,124,111,jade);
    if(luxe) {
      toit(221,49,56,'#068581'); fanion(0,-276);
      etoile(0,-179,22);
      halo(0,-179,38,'#fecd44',.58);
    }
    place(83,-126,0,()=>{
      anneau(0,91,24,20,'#9b6154'); anneau(82,96,26,26,ardoise);
      plein(rond(0,-96,22,11),'#312036');
      for(let i=0;i<4;i++){
        const t=(f+2*i)%8/8;
        plein(rond(t*33+Math.sin(8*t)*10,-105-t*73,10+t*18),luxe?'#ffa1ef':'#8effcb',.7*(1-t));
      }
    });
    place(-85,-11,0,()=>{
      anneau(0,63,38,34,bois); toit(66,46,61,jade); baie(-9,-27,.22,'#60ffd1');
    });
    place(96,-6,-.39,()=>{
      plein(rr(-47,-9,94,15,3),'#603038'); plein(rr(-47,-14,94,9,3),'#c37a42');
    });
    fiole(76,-21,'#2bfbd0',.79); fiole(112,-36,'#dc44dc',luxe?1.14:.84);
    if(luxe) fiole(142,-45,'#ffc230',.67);
  }
  function observatoire() {
    anneau(0,17,110,107,ardoise); anneau(17,129,103,100,pierre);
    for(const i of [-2,-1,0,1,2]) ligne('M'+point(104,16,i).join(' ')+' L'+point(101,128,i).join(' '),11,ardoise);
    entree(49,bleu); baie(36,-15,-.22); baie(-82,-60,.67);
    anneau(105,119,104,121,ardoise); anneau(119,132,121,121,or);
    // Dôme en huit quartiers bombés. Les nervures suivent les méridiens.
    const courbe = t => [109*Math.cos(t),133+111*Math.sin(t)];
    for(let j=0;j<7;j++){
      const [r,a]=courbe(j*Math.PI/14),[s,b]=courbe((j+1)*Math.PI/14);
      anneau(a,b,r,s,melange(bleu,'#86f2ff',j*.045));
    }
    for(const i of [-2,-1,0,1,2]){
      const p=new Path2D();
      for(let j=0;j<=7;j++){
        const v=point(...courbe(j*Math.PI/14),i);
        if(j) p.lineTo(...v);else p.moveTo(...v);
      }
      ligne(p,luxe?5:3,luxe?or:'#8eb7cb');
    }
    perle(0,-245,9);
    if(luxe){
      ligne('M0 -247 V-287',5,or);
      plein('M9 -310 A24 24 0 1 0 21 -271 A23 23 0 0 1 9 -310Z',or); etoile(11,-288,11);
      halo(0,-289,35,'#ffd267',.46);
      for(const i of [-1,0,1]) etoile(...point(89,184,i+.5),9);
    }
    // Lunette en laiton, enchâssée dans le dôme sur un axe incliné.
    place(49,-170,-.56,()=>{
      plein(rond(0,0,36),'#192342'); plein(rond(0,0,29),'#b5682c');
      for(const [x,w,h] of [[0,49,16],[47,43,21],[88,36,26]]){
        plein(rr(x,-h,w,2*h,4),'#a35429'); plein(rr(x,-h,w,h*1.42,4),or);
        plein(rr(x,-h+4,w,6,3),clair); plein(rr(x-3,-h-3,9,2*h+6,3),'#7b432f');
      }
      plein(rond(124,0,12,28),or); plein(rond(125,0,8,23),'#184886'); plein(rond(126,-6,5.5,12),'#59caff');
      etoile(127,-14,7);
    });
    for(const [i,x,y] of [[0,-103,-217],[3,86,-268],[5,-61,-279],[6,145,-176]]){
      const r=7+5*Math.sin((f+i)*Math.PI/4);
      halo(x,y,2*r,'#fff291',.42); etoile(x,y,r);
    }
  }
  plein(rond(7,3,125,56),'#17132b',.28);
  if(!niveau) chantier();
  else if(type==='moulin') moulin();
  else if(type==='laboratoire') laboratoire();
  else observatoire();
}
