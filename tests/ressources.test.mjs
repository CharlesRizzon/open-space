// Les spores du mode Jeu : ce qu'on gagne, ce qu'on dépense à l'Atelier, et ce qui ne se perd pas.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

function atelier(demo = '') {
  const envois = [], rien = () => {}, zones = {}, zone = () => ({ open: false, textContent: '', addEventListener: rien });
  const c = { envois, console, performance: { now: () => 0 }, URLSearchParams, location: { search: demo }, DEMO: !!demo, missionsDemo: new Map(), looks: new Map(), portraits: new Map(), panneauVu: '', document: { querySelectorAll: () => [] }, parId: id => zones[id] ||= zone(), envoyer: async (g, id, v) => { envois.push([g, id, JSON.parse(JSON.stringify(v))]); return true; }, signaler: rien };
  vm.createContext(c); vm.runInContext(fs.readFileSync(new URL('../atelier.js', import.meta.url), 'utf8') + ';globalThis.A = { suivreBourse, equipementDe, coupDe, exploitsDemo, essaiDeQuete, equiper: (p, ...a) => { equipe = p; return equiper(...a); }, get bourse() { return bourse; } };', c);
  return Object.assign(c.A, { envois, missionsDemo: c.missionsDemo });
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
