// Les spores du mode Jeu : ce qu'on gagne, ce qu'on dépense à l'Atelier, et ce qui ne se perd pas.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

function atelier(demo = '') {
  const envois = [], rien = () => {}, zones = {}, zone = () => ({ open: false, textContent: '', addEventListener: rien });
  const c = { envois, console, performance: { now: () => 0 }, URLSearchParams, location: { search: demo }, DEMO: !!demo, missionsDemo: new Map(), looks: new Map(), portraits: new Map(), panneauVu: '', document: { querySelectorAll: () => [] }, parId: id => zones[id] ||= zone(), envoyer: async (g, id, v) => { envois.push([g, id, JSON.parse(JSON.stringify(v))]); return true; }, signaler: rien, CLAIR: false, fond: null, enJeu: () => true };
  vm.createContext(c); vm.runInContext(fs.readFileSync(new URL('../clairiere.js', import.meta.url), 'utf8') + ';globalThis.C = { etatArbre, PALIERS, SAISONS, ouverteA, choisirSaison, get arbre() { return arbre; }, get saison() { return saison; }, get croissance() { return croissance; } };', c); vm.runInContext(fs.readFileSync(new URL('../maitres.js', import.meta.url), 'utf8') + ';globalThis.M = { etatMaitre, forceDe, MAITRES, get maitre() { return maitreLa; }, get coup() { return coupMaitre; } };', c); vm.runInContext(fs.readFileSync(new URL('../atelier.js', import.meta.url), 'utf8') + ';globalThis.A = { suivreBourse, equipementDe, coupDe, exploitsDemo, essaiDeQuete, equiper: (p, ...a) => { equipe = p; return equiper(...a); }, get bourse() { return bourse; } };', c);
  return Object.assign(c.A, { C: c.C, M: c.M, envois, missionsDemo: c.missionsDemo });
}
const points = n => ({ Acme: { valides: n, points: n } }), clair = x => JSON.parse(JSON.stringify(x));

test('une validation rapporte 20 spores par point de prime, tous projets confondus', () => {
  const a = atelier(); a.suivreBourse({}); assert.equal(a.bourse, 0);
  a.suivreBourse({ exploits: { Acme: { valides: 2, points: 4 }, Bois: { valides: 1 } } }); assert.equal(a.bourse, 100, 'une ancienne validation sans prime compte pour un point');
  assert.equal(a.coupDe({ prime: 3 }), 'Coup final · +60 spores'); assert.equal(a.coupDe({}), 'Coup final · +20 spores'); assert.equal(a.coupDe({ prime: 3, estimationEnCours: true }), 'Coup final');
});

test('l’équipement s’achète dans l’ordre, avec assez de spores, et reste acquis', async () => {
  const a = atelier(), ancien = { pierres: { Acme: 4 }, pris: { x: 2 } }; a.suivreBourse({ exploits: points(12), jeu: ancien }); assert.equal(a.bourse, 240);
  await a.equiper('Acme', 0, 3); assert.equal(a.envois.length, 0, 'pas de niveau sauté');
  await a.equiper('Acme', 0, 2); assert.deepEqual(a.envois[0], ['jeu', '', { ...ancien, atelier: { Acme: { acquis: [2, 1, 1], porte: [2, 1, 1] } } }], 'la progression de la Vallée est gardée');
  a.suivreBourse({ exploits: points(12), jeu: a.envois[0][2] }); assert.equal(a.bourse, 160); await a.equiper('Acme', 0, 3); assert.equal(a.envois.length, 1, 'pas assez de spores');
  await a.equiper('Acme', 0, 1); assert.deepEqual(a.envois[1][2].atelier.Acme, { acquis: [2, 1, 1], porte: [1, 1, 1] }); a.suivreBourse({ exploits: points(12), jeu: a.envois[1][2] }); assert.equal(a.bourse, 160, 'changer de tenue ne coûte rien');
  assert.deepEqual(clair(a.equipementDe('Bois')), { acquis: [1, 1, 1], porte: [1, 1, 1] }, 'une équipe neuve');
});

test('annuler une validation retire ses spores sans jamais reprendre l’équipement', async () => {
  const a = atelier(), jeu = { atelier: { Acme: { acquis: [2, 1, 1], porte: [2, 1, 1] } } };
  a.suivreBourse({ exploits: points(4), jeu }); assert.equal(a.bourse, 0); a.suivreBourse({ exploits: points(0), jeu }); assert.equal(a.bourse, 0, 'jamais de dette affichée'); assert.deepEqual(clair(a.equipementDe('Acme').porte), [2, 1, 1]);
  await a.equiper('Acme', 1, 2); assert.equal(a.envois.length, 0, 'plus rien à dépenser');
});

test('en démonstration, le coup final rapporte la prime annoncée', () => {
  const a = atelier('?demo=clairiere'), avant = a.exploitsDemo().Atlas.points; assert.equal(a.essaiDeQuete('demo9').prime, 3); assert.equal(a.essaiDeQuete('demo1'), null);
  a.missionsDemo.set('demo9', { valide: true }); assert.equal(a.exploitsDemo().Atlas.points, avant + 3); a.missionsDemo.set('demo9', { valide: false }); assert.equal(a.exploitsDemo().Atlas.points, avant);
});

test('l’Arbre-cœur grandit avec les spores gagnées, même dépensées, et annonce chaque étape', () => {
  const a = atelier(), jeu = { atelier: { Acme: { acquis: [3, 1, 1], porte: [3, 1, 1] } } }; a.suivreBourse({ exploits: points(49), jeu }); assert.equal(a.bourse, 720);
  assert.deepEqual([a.C.arbre.age, clair(a.C.arbre.ornes), a.C.croissance], [2, ['lampions'], null], 'les validations d’avant comptent, sans annonce à l’ouverture');
  a.suivreBourse({ exploits: points(50), jeu }); assert.equal(a.C.arbre.age, 3, '1 000 spores gagnées, dont 260 dépensées'); assert.deepEqual(clair(a.C.croissance.l), ['Le refuge !', 'Nouvelle saison : Hiver']);
  assert.deepEqual([0, 199, 200, 999, 1000, 3000, 7999, 8000, 1e6].map(n => a.C.etatArbre(n).age), [1, 1, 2, 2, 3, 4, 4, 5, 5]); assert.equal(a.C.etatArbre(8000).suite, undefined, 'il a fini de grandir');
});

test('les maîtres se suivent, et l’équipement donne la force de les vaincre', async () => {
  const a = atelier(), jeu = { atelier: { Acme: { acquis: [3, 2, 1], porte: [1, 1, 1] }, Bois: { acquis: [3, 3, 3], porte: [3, 3, 3] } } }, degats = n => ({ Acme: { valides: 100, points: 100, degats: n } });
  a.suivreBourse({ exploits: degats(14), jeu }); assert.deepEqual([a.M.forceDe('Acme'), a.M.forceDe('Bois'), a.M.forceDe('Neuf')], [4, 7, 1], 'ce qui est acheté compte, même sans le porter');
  assert.deepEqual([a.M.maitre.cle, a.M.maitre.reste, a.M.coup], ['ancien', 20, null], 'rien ne vole à l’ouverture'); const avant = a.bourse;
  a.suivreBourse({ exploits: degats(16), jeu }); assert.deepEqual([a.M.maitre.cle, a.M.maitre.reste, a.M.coup.n, a.M.coup.vaincu], ['braise', 880, 40, true], 'le reste du coup blesse le suivant'); assert.equal(a.bourse, avant + 60, 'le butin s’ajoute aux spores');
  a.suivreBourse({ exploits: degats(14), jeu }); assert.equal(a.bourse, avant, 'annuler reprend le butin');
  const tour = a.M.MAITRES.reduce((t, m) => t + m.vie, 0), m = a.M.etatMaitre(tour); assert.deepEqual([m.nom, m.vie, m.butin, m.vaincus], ['Truffe ancestrale II', 900, 120, 4], 'ils reviennent plus solides'); assert.ok(a.M.etatMaitre(1e12).reste > 0, 'jamais de fin');
});

test('une validation d’avant les maîtres compte sans équipement', () => {
  const a = atelier(); a.suivreBourse({ exploits: { Acme: { valides: 3, points: 9 } } }); assert.deepEqual([a.bourse, a.M.maitre.reste], [180, 300], 'un moteur d’avant ne rend pas de dégâts');
});

test('une saison s’ouvre avec sa taille d’arbre, se garde à l’achat, et reste choisie après une annulation', async () => {
  const a = atelier(), jeu = { pierres: { Acme: 4 }, atelier: {} }; a.suivreBourse({ exploits: points(12), jeu }); assert.equal(a.C.saison, '', 'la forêt par défaut');
  await a.C.choisirSaison('hiver'); assert.equal(a.envois.length, 0, 'pas encore ouverte'); await a.C.choisirSaison('automne'); const choisi = a.envois[0][2]; assert.deepEqual(choisi, { pierres: { Acme: 4 }, pris: {}, atelier: {}, saison: 'automne' });
  a.suivreBourse({ exploits: points(12), jeu: choisi }); assert.equal(a.C.saison, 'automne'); await a.equiper('Acme', 0, 2); assert.equal(a.envois[1][2].saison, 'automne', 'acheter ne change pas le décor');
  a.suivreBourse({ exploits: points(2), jeu: choisi }); assert.deepEqual([a.C.arbre.age, a.C.saison], [1, 'automne']); await a.C.choisirSaison(''); assert.equal('saison' in a.envois[2][2], false, 'retour à la forêt');
  a.suivreBourse({ exploits: points(2), jeu: { saison: 'constructor' } }); assert.equal(a.C.saison, '', 'une saison inconnue rend la forêt');
});

test('chaque saison a son étape, et le moteur les connaît toutes', () => {
  const { C } = atelier(), rust = fs.readFileSync(new URL('../moteur/src/suivi.rs', import.meta.url), 'utf8').match(/const SAISONS: .*?= \[(.*?)\]/)[1], noms = Object.keys(C.SAISONS);
  assert.deepEqual([...rust.matchAll(/"(\w+)"/g)].map(m => m[1]), noms); assert.deepEqual(clair(C.PALIERS.filter(p => p.saison).map(p => p.saison)), noms); assert.ok(C.PALIERS.every((p, i, l) => !i || p.a > l[i - 1].a));
});
