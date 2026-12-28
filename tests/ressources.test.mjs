import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const lire = nom => fs.readFileSync(new URL('../'+nom,import.meta.url), 'utf8');
const hash = lire('dessin.js').match(/^const hash = .*$/m)[0];
const economie = vm.runInNewContext(hash+'\n'+lire('village-gestion.js')+'\ngestionVillage');
const {vide, produire, construire, echanger, ressources, chantiers, progression} = economie;
const exploits = (valides, coffres = valides, aujourdhui = 0) => ({valides, coffres, aujourdhui});
const agent = (genre,id=genre) => ({id,genre,avancement:{etapes:[{etat:'fait',titre:'Démarrer'},{etat:'cours',titre:'Finir'}]}});
test('les cinq métiers alimentent le stock sans clic, une seule fois par étape',()=>{
  const v=vide(), a=['code','terminal','lit','web','equipe'].map(g=>agent(g));
  assert.equal(produire(v,a),true);
  assert.equal(produire(v,a),false);
  assert.equal(produire(v,[agent('web','code')]),false);
  for(const r of ressources) assert.equal(v.stock[r],2);
  assert.equal(construire(v,'chateau',exploits(2)),true);
  assert.equal(construire(v,'ateliers',exploits(2)),false);
  assert.equal(chantiers(v,exploits(2)),1);
  assert.equal(v.stock.savoir,2);
  assert.equal(echanger(v,'vivres','bois'),true);
  assert.equal(echanger(v,'vivres','fer'),false);
  assert.equal(echanger(v,'savoir','savoir'),false);
  assert.equal(v.stock.bois,1);
});
test('annuler et revalider une quête, même après relance, ne redonne pas son coffre',()=>{
  const v=vide(), gains=[];
  assert.equal(produire(v,[],exploits(0)),false);
  assert.equal(v.stock.fer,0);
  assert.ok(produire(v,[],exploits(1,1,1),gains));
  assert.equal(gains[5],2);
  assert.equal(v.pris.coffres,1);
  const copie=structuredClone(v);
  for(const q of [exploits(0,1),exploits(1,1),{},exploits(1,1,1)]) {
    assert.equal(produire(copie,[],q,gains),false);
    assert.equal(gains[5],0);
    assert.equal(copie.pris.coffres,1);
    for (const r of ressources) assert.equal(copie.stock[r],2);
  }
  assert.ok(produire(copie,[],exploits(2,4)));
  assert.equal(copie.pris.coffres,4);
  for (const r of ressources) assert.equal(copie.stock[r],8);
});
test('chaque chantier donne droit à un achat réussi, jamais à deux après une annulation',()=>{
  const v=vide();
  for (const r of ressources) v.stock[r]=100;
  const avant=structuredClone(v);
  assert.equal(construire(v,'chateau',{}),false);
  assert.equal(construire(v,'chateau',exploits(0,3)),false);
  assert.deepEqual(structuredClone(v),avant);
  assert.ok(construire(v,'chateau',exploits(1)));
  const suite=structuredClone(v), achete=structuredClone(v);
  assert.equal(suite.pris.chantiers,1);
  for(const q of [exploits(0,1),exploits(1,1)]) {
    assert.equal(chantiers(suite,q),0);
    assert.equal(construire(suite,'auberge',q),false);
    assert.deepEqual(suite,achete);
  }
  assert.equal(chantiers(suite,exploits(2)),1);
  assert.ok(construire(suite,'auberge',exploits(2)));
  assert.equal(suite.pris.chantiers,2);
});
test('les validations actives déterminent les cinq stades, même quand tous les droits ont été dépensés',()=>{
  for(const [valides, stade, titre] of [
    [0,0,'Hameau'],[1,1,'Village'],[2,1,'Village'],[3,2,'Bourg'],[5,2,'Bourg'],
    [6,3,'Cité'],[9,3,'Cité'],[10,4,'Royaume'],[25,4,'Royaume']
  ]) {
    const p=progression(exploits(valides,30,0));
    assert.deepEqual([p.xp,p.stade,p.titre],[valides*100,stade,titre]);
  }
  const v=vide(), q=exploits(1);
  produire(v,[],q);
  assert.ok(construire(v,'chateau',q));
  assert.equal(chantiers(v,q),0);
  assert.equal(progression(q).xp,100);
});
test('les six améliorations initiales produisent leurs bonus et ouvrent le quartier',()=>{
  const v=vide();
  for(const r of ressources)v.stock[r]=100;
  for(const k of Object.keys(v.niveaux)) {
    assert.ok(construire(v,k,exploits(7))); assert.ok(construire(v,k,exploits(7))); assert.ok(!construire(v,k,exploits(7)));
  }
  assert.equal(v.pris.chantiers,6);
  assert.equal(economie.agrandi(v),true);
  const avant={...v.stock};
  v.pris.coffres=6;
  produire(v,[agent('code'),agent('web')],exploits(7));
  assert.equal(v.stock.bois-avant.bois,8);assert.equal(v.stock.vivres-avant.vivres,8);
  assert.equal(v.stock.fer-avant.fer,4);
});
test('un long relevé répété ne régénère pas le butin',()=>{
  const v=vide(), a=Array.from({length:510},(_,i)=>agent('code',String(i)));
  const q=exploits(1);
  produire(v,a,q);const bois=v.stock.bois; assert.equal(produire(v,a,q),false);
  assert.equal(v.stock.bois,bois); assert.ok(Object.keys(v.pris).length<=500);
  assert.equal(v.pris.coffres,1);
});
test('les lots de la version manuelle et les coffres en attente sont versés une seule fois',()=>{
  const v=vide();v.niveaux.chateau=1;
  v.pris={lot0:4,lot1:0,lot2:3,lot5:2,'e.deja':1};
  assert.equal(produire(v,[]),true);
  assert.deepEqual({...v.stock},{bois:8,fer:4,savoir:7,vivres:4,influence:4});
  assert.deepEqual(v.pris,{'e.deja':1});
  assert.equal(produire(v,[]),false);
});
test('ancien lot et nouvelle quête au même relevé conservent leurs deux tarifs',()=>{
  const v=vide(), q=exploits(2,3);
  v.niveaux.chateau=1;
  v.pris={lot5:2,coffres:1};
  assert.ok(produire(v,[],q));
  for(const r of ressources) assert.equal(v.stock[r],2*2+2*3);
  assert.equal(v.pris.coffres,3);
  assert.equal(v.pris.lot5,undefined);
  assert.equal(produire(v,[],q),false);
});
test('les nouveaux gains rendent une amélioration abordable sans déplacement',()=>{
  const v=vide(), a=agent('terminal');
  const q=exploits(1);
  v.pris.coffres=1;
  produire(v,[agent('code')],q);
  assert.equal(construire(v,'chateau',q),false);
  assert.equal(chantiers(v,q),1);
  produire(v,[a],q);
  assert.equal(construire(v,'chateau',q),true);
  assert.equal(v.stock.fer,0);
  produire(v,[a],q);
  assert.equal(v.stock.fer,0);
});
test('un ancien village ouvre les terrains dans l’ordre sans perdre ses réserves',()=>{
  const v=vide();
  v.niveaux={chateau:2,auberge:2,ateliers:1};
  for (const r of ressources) v.stock[r]=100;
  const avant=structuredClone(v), q=exploits(6);
  assert.equal(chantiers(v,q),6);
  for(const k of economie.parcelles) assert.equal(construire(v,k,q),false);
  assert.deepEqual(structuredClone(v),avant);
  assert.ok(construire(v,'ateliers',q));
  assert.ok(!construire(v,'laboratoire',q));
  assert.ok(construire(v,'moulin',q));
  assert.ok(!construire(v,'observatoire',q));
  assert.ok(construire(v,'laboratoire',q));
  assert.ok(construire(v,'observatoire',q));
  assert.deepEqual({...v.stock},{bois:82,fer:83,savoir:72,vivres:88,influence:86});
  assert.ok(construire(v,'moulin',q));
  assert.equal(v.stock.bois,66);
  assert.equal(v.niveaux.moulin,2);
  v.stock.bois=23;
  assert.ok(!construire(v,'moulin',q));
  assert.equal(chantiers(v,q),1);
  assert.equal(v.stock.bois,23);
});
test('les cycles des trois métiers survivent à une relance sans compter deux fois une étape ou un coffre',()=>{
  const v=vide();
  v.niveaux={chateau:2,auberge:2,ateliers:2,moulin:2,laboratoire:3,observatoire:4};
  const a=Array.from({length:4},(_,i)=>agent('code',String(i)));
  const q=exploits(1);
  produire(v,a.slice(0,1),q);
  assert.deepEqual({...v.stock},{bois:8,fer:4,savoir:4,vivres:4,influence:4});
  const suite=structuredClone(v);
  assert.ok(!produire(suite,a.slice(0,1),q));
  produire(suite,a,q);
  assert.deepEqual(suite.stock,{bois:24,fer:7,savoir:7,vivres:8,influence:16});
  assert.equal(produire(suite,a,q),false);
  const lot=vide();
  lot.niveaux={...v.niveaux}; produire(lot,a,q);
  assert.deepEqual(structuredClone(lot),suite);
});
test('une nouvelle recrue commence à la prochaine étape et les rangs progressent au-delà des ornements',()=>{
  const v=vide(), a=agent('lit');
  v.niveaux={chateau:2,auberge:2,ateliers:2};
  for(const r of ressources) v.stock[r]=10000;
  const q=exploits(60);
  produire(v,[a],q);
  for (const k of economie.parcelles) for(let j=0;j<20;j++)assert.ok(construire(v,k,q));
  assert.equal(chantiers(v,q),0);
  const avant=structuredClone(v);
  assert.ok(!produire(v,[a],q));
  assert.deepEqual(structuredClone(v),avant);
  produire(v,[a,agent('lit','b')],q);
  assert.equal(v.stock.bois,avant.stock.bois);
  produire(v,[agent('lit','c')],q);
  assert.equal(v.stock.bois,avant.stock.bois+20);
  v.niveaux.moulin=1_000_000;
  assert.equal(economie.coutTravaux(v,'moulin'),undefined);
});
test('la réserve garde les gains des agents, artisans et coffres sans les rendre disponibles avant la récolte',()=>{
  const v=vide(), autre=vide();
  v.niveaux={chateau:2,auberge:2,ateliers:2,moulin:1};
  economie.automatiser(v,false);
  const a=[agent('code'),agent('terminal')], q=exploits(1);
  produire(v,a,q); produire(autre,a,q);
  assert.deepEqual({...v.reserve},{bois:9,fer:8,savoir:4,vivres:5,influence:4});
  assert.equal(v.stock.bois,0);
  assert.equal(autre.stock.bois,4);
  assert.ok(!echanger(v,'bois','fer'));
  const reprise=structuredClone(v);
  assert.ok(!produire(reprise,a,q));
  assert.equal(economie.recolter(reprise),30);
  assert.deepEqual(reprise.stock,{...v.reserve});
  assert.equal(economie.recolter(reprise),0);
  assert.ok(!produire(reprise,a,q));
  assert.equal(reprise.stock.bois,9);
});
test('réactiver la récolte automatique verse la réserve une seule fois, puis les gains arrivent directement',()=>{
  const v=vide();
  economie.automatiser(v,false);
  produire(v,[agent('code')]);
  economie.automatiser(v,false);
  assert.equal(economie.automatiser(v,true),2);
  assert.equal(economie.automatiser(v,true),0);
  assert.equal(v.reserve,undefined);
  produire(v,[agent('code'),agent('terminal')]);
  assert.equal(v.stock.bois,2); assert.equal(v.stock.fer,2);
});
test('en démonstration le coffre reste acquis après annulation, classement et restauration',()=>{
  const missionsDemo=new Map();
  const {validerEssais,restaurerEssais}=vm.runInNewContext(lire('village-gestion.js')+'\n({validerEssais,restaurerEssais})',{missionsDemo});
  const v=vide();
  missionsDemo.set('demo7',{valide:true});
  missionsDemo.set('hors-village',{valide:true});
  let q=validerEssais(v.pris);
  assert.deepEqual([q.valides,q.coffres,q.modifie],[1,1,true]);
  assert.ok(produire(v,[],q));
  missionsDemo.set('demo7',{valide:false});
  q=validerEssais(v.pris);
  assert.deepEqual([q.valides,q.coffres,q.aujourdhui],[0,1,0]);
  missionsDemo.clear();
  const suite=structuredClone(v);
  restaurerEssais(suite.pris);
  assert.equal(missionsDemo.get('demo7').valide,false);
  assert.ok(!produire(suite,[],validerEssais(suite.pris)));
  missionsDemo.set('demo7',{valide:true});
  q=validerEssais(suite.pris);
  assert.deepEqual([q.valides,q.coffres],[1,1]);
  assert.ok(!produire(suite,[],q));
  missionsDemo.delete('demo7');
  q=validerEssais(suite.pris);
  assert.deepEqual([q.valides,q.coffres,q.modifie],[1,1,false]);
  assert.equal(suite.stock.bois,2);
});
test('une grosse mission ouvre trois chantiers et ne compte qu’une fois pour le jour',()=>{
  const v=vide(), accord={valides:1,points:3,coffres:3,aujourdhui:1};
  const p=progression(accord);
  assert.deepEqual([p.xp,p.stade,p.titre,p.reste,p.valides,p.aujourdhui],[300,2,'Bourg',300,1,1]);
  assert.equal(chantiers(v,accord),3);
  assert.ok(produire(v,[],accord));
  for (const r of ressources) assert.equal(v.stock[r],6);
  assert.ok(construire(v,'chateau',accord));
  const retrait={valides:0,points:0,coffres:3,aujourdhui:0};
  assert.equal(chantiers(v,retrait),0);
  assert.equal(progression(retrait).xp,0);
  assert.ok(!produire(v,[],retrait));
  assert.ok(!produire(v,[],accord));
  assert.equal(chantiers(v,accord),2);
});
test('les trois quêtes de la démo rapportent six coffres et respectent les anciennes primes',()=>{
  const missionsDemo=new Map();
  const {validerEssais,restaurerEssais}=vm.runInNewContext(lire('village-gestion.js')+'\n({validerEssais,restaurerEssais})',{missionsDemo});
  const v=vide();
  for(const id of ['demo7','demo8','demo9']) missionsDemo.set(id,{valide:true});
  const q=validerEssais(v.pris);
  assert.deepEqual([q.valides,q.points,q.coffres,q.aujourdhui],[3,6,6,3]);
  assert.equal(progression(q).titre,'Cité');
  assert.equal(chantiers(v,q),6);
  assert.ok(produire(v,[],q));
  missionsDemo.clear();
  restaurerEssais(v.pris);
  assert.ok(!produire(v,[],validerEssais(v.pris)));
  missionsDemo.clear();
  const ancien={demo9:Date.now(),coffres:1};
  restaurerEssais(ancien);
  const a=validerEssais(ancien);
  assert.deepEqual([a.points,a.coffres,a.modifie,missionsDemo.get('demo9').prime],[1,1,false,1]);
});
