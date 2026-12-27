// Quel gros logiciel tourne, ce qu'il fait, et sur la bulle de qui il s'affiche.
import test from 'node:test';
import assert from 'node:assert/strict';
import { reconnaitre, estLogiciel } from '../logiciels.mjs';
import { repartir, afficheur } from '../conso.mjs';

const dit = (n, l) => { const x = reconnaitre(n, l); return x && [x.nom, x.quoi].filter(Boolean).join(' ') + (x.projet ? ` de ${x.projet}` : ''); };
test("l'activité se lit dans la ligne de commande", () => {
  assert.equal(dit('dotnet.exe', 'dotnet "..\\UnrealBuildTool\\UnrealBuildTool.dll" Golem Win64 "-Project=D:\\Unreal Projects\\GOLEM\\Golem.uproject"'), 'Unreal Build de Golem');
  assert.equal(dit('dotnet.exe', 'dotnet run'), null); assert.equal(dit('dotnet.exe'), null);
  assert.equal(dit('UnrealEditor.exe', '"UnrealEditor.exe" "D:\\Phare.uproject"'), 'Unreal Éditeur de Phare'); assert.equal(dit('UnrealEditor.exe'), 'Unreal');
  assert.equal(dit('UnrealEditor-Cmd.exe', 'x -ExecCmds="Automation RunTests Phare"'), 'Unreal Tests'); assert.equal(dit('UnrealEditor-Cmd.exe', 'x -run=Cook'), 'Unreal Cook');
  assert.equal(dit('blender.exe', '"C:\\Blender\\blender.exe"'), 'Blender'); assert.equal(dit('blender.exe', 'blender -b scene.blend -a'), 'Blender Rendu'); assert.equal(dit('blender.exe', 'blender -b -P scene.py -- x'), 'Blender Script');
  assert.equal(dit('Adobe Premiere Pro.exe'), 'Premiere');
});
test('la passerelle blender-mcp et les programmes courants ne comptent pas', () => { for (const n of ['blender-mcp.exe', 'node.exe', 'claude.exe', 'resolver.exe']) assert.equal(estLogiciel(n), false, n); });

const A = 'claude:a', B = 'codex:b', p = (pid, pere, nom, cpu = 0, marque = '') => [pid, pere, pid, nom, marque, cpu], ids = new Set([A, B]), sessions = new Map([[10, A]]);
const voir = (f, progs, ouverts, now, charge) => { const r = repartir(progs, sessions, ids), v = f(progs, r.maitres, new Map(ouverts), charge || r.agents, now); return { seuls: [...v.seuls], de: id => (v.logiciels.get(id) || []).map(x => [x.nom, x.quoi].filter(Boolean).join(' ')).join(', ') }; };
const U = (quoi, t = 1) => ({ nom: 'Unreal', quoi, projet: '', t }), base = [p(10, 1, 'claude.exe')];
test("chaque logiciel va à l'agent qui l'a lancé, les autres restent à part", () => {
  const v = voir(afficheur(), [...base, p(11, 10, 'dotnet.exe'), p(12, 0, 'blender.exe', 0, B), p(13, 0, 'UnrealEditor.exe'), p(14, 10, 'blender.exe'), p(15, 10, 'dotnet.exe')], [[11, U('Build')], [13, U('Éditeur')], [15, null]], 0);
  assert.equal(v.de(A), 'Blender, Unreal Build'); assert.equal(v.de(B), 'Blender'); assert.deepEqual(v.seuls, [13]);
});
test("l'étiquette tient entre deux étapes, puis s'en va", () => {
  const f = afficheur(), l = [...base, p(11, 10, 'dotnet.exe')]; assert.equal(voir(f, l, [[11, U('Build')]], 0).de(A), 'Unreal Build');
  assert.equal(voir(f, base, [], 6000).de(A), 'Unreal Build'); assert.equal(voir(f, [...base, p(12, 10, 'UnrealEditor-Cmd.exe')], [[12, U('Tests')]], 9000).de(A), 'Unreal Tests');
  assert.equal(voir(f, base, [], 18000).de(A), 'Unreal Tests'); assert.equal(voir(f, base, [], 20000).de(A), '');
});
test("un programme inconnu s'affiche s'il charge le PC, jamais l'outillage", () => {
  const f = afficheur(), c = (quoi, cpu) => new Map([[A, { quoi, cpu }]]), de = (q, n, t) => voir(f, base, [], t, c(q, n)).de(A);
  assert.equal(de('python', 9, 0), ''); assert.equal(de('python', 12, 1), 'python'); assert.equal(de('python', 6, 2), 'python'); assert.equal(de('python', 1, 20000), ''); assert.equal(de('claude', 40, 40000), '');
  assert.equal(voir(f, [...base, p(11, 10, 'dotnet.exe')], [[11, U('Build')]], 60000, c('cl', 60)).de(A), 'Unreal Build');
});
