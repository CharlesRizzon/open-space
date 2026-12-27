// À qui revient chaque programme, et quel agent est le plus gourmand.
import test from 'node:test';
import assert from 'node:assert/strict';
import { repartir, lisseur } from '../conso.mjs';

const A = 'claude:a', B = 'codex:b', E0 = 'luid_0_phys_0_eng_0', E1 = 'luid_0_phys_0_eng_1', ids = new Set([A, B]), sessions = new Map([[10, A]]);
const p = (pid, pere, nom, cpu = 0, gpu, marque = '', t = pid) => [pid, pere, t, nom, marque, cpu, gpu];

test("les programmes reviennent à l'agent dont ils descendent, ou dont ils portent le numéro", () => {
  const r = repartir([p(1, 0, 'claude.exe', 1), p(10, 1, 'claude.exe', 1), p(11, 10, 'bash.exe', 2), p(12, 11, 'node.exe', 20), p(20, 1, 'codex.exe', 1), p(21, 20, 'pwsh.exe', 5, undefined, B), p(22, 21, 'python.exe', 1, { [E0]: 40 }), p(30, 999, 'UnrealEditor.exe', 10, { [E0]: 50 }, A), p(40, 0, 'chrome.exe', 3, { [E1]: 4 })], sessions, ids);
  assert.equal(r.agents.get(A).cpu, 33); assert.equal(r.agents.get(A).gpu, 50); assert.equal(r.agents.get(A).quoi, 'UnrealEditor');
  assert.equal(r.agents.get(B).cpu, 6); assert.equal(r.agents.get(B).gpu, 40);
  assert.equal(r.autres.get('chrome').gpu, 4); assert.equal(r.pc.cpu, 44); assert.equal(r.pc.gpu, 90);
});
test('le GPU compte la partie la plus chargée, comme le Gestionnaire des tâches', () => {
  const r = repartir([p(10, 1, 'claude.exe'), p(11, 10, 'a.exe', 0, { [E0]: 30, [E1]: 20 }), p(12, 10, 'b.exe', 0, { [E0]: 10, [E1]: 40 })], sessions, ids); assert.equal(r.agents.get(A).gpu, 60);
});
test("un numéro repris, un agent parti et Open Space ne chargent personne", () => {
  const r = repartir([p(10, 1, 'claude.exe', 0, undefined, '', 500), p(11, 10, 'vieux.exe', 9, undefined, '', 100), p(12, 0, 'UnrealEditor.exe', 8, undefined, 'claude:parti'), p(13, 0, 'Open Space.exe', 7, undefined, A), p(14, 13, 'node.exe', 7, undefined, A, 14), p(15, 16, 'x.exe', 1), p(16, 15, 'y.exe', 1, undefined, '', 15)], sessions, ids);
  assert.equal(r.agents.get(A).cpu, 0); // Open Space relancé par un agent reste Open Space
  assert.equal(r.autres.get('vieux').cpu, 9); assert.equal(r.autres.get('UnrealEditor').cpu, 8); assert.equal(r.autres.get('Open Space').cpu, 14);
});
test('un seul plus gourmand, qui ne change pas pour un rien', () => {
  const l = lisseur(), r = (a, b) => ({ pc: { cpu: a + b, gpu: 0 }, autres: new Map(), agents: new Map([[A, { cpu: a, gpu: 0, quoi: 'x' }], [B, { cpu: b, gpu: 0, quoi: 'y' }]]) }), fin = (a, b) => { let v; for (let i = 0; i < 12; i++) v = l(r(a, b)); return v.agents; };
  assert.equal(fin(1, 1).size, 0); assert.equal(fin(5, 0).get(A).premier, undefined); assert.equal(fin(30, 5).get(A).premier, true); assert.equal(fin(30, 33).get(A).premier, true);
  const v = fin(30, 50); assert.equal(v.get(B).premier, true); assert.equal(v.get(A).premier, undefined); assert.equal(fin(0, 0).size, 0);
});
