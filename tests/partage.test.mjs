// node --test tests/
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { depotsDe, releverGit, etatsGit, commitsDe } from '../git.mjs';
import { bornes, resumer, parProjet } from '../semaine.mjs';

const MIN = 60_000, T = 1_700_000_000_000;

test('Git : seulement les projets qui ont des commits à envoyer, dépôts côte à côte', async t => {
  const D = fs.mkdtempSync(path.join(os.tmpdir(), 'git-')); t.after(() => fs.rmSync(D, { recursive: true, force: true, maxRetries: 5 }));
  const git = (d, ...a) => execFileSync('git', ['-C', d, '-c', 'commit.gpgsign=false', ...a], { stdio: 'pipe', env: { ...process.env, GIT_CONFIG_GLOBAL: path.join(D, 'aucun'), GIT_CONFIG_NOSYSTEM: '1' } });
  for (const n of ['un', 'deux']) { const d = path.join(D, n); fs.mkdirSync(d); git(d, 'init', '-b', 'main'); git(d, 'config', 'user.email', 'moi@exemple.test'); git(d, 'config', 'user.name', 'Moi'); fs.writeFileSync(path.join(d, 'a.txt'), 'a'); git(d, 'add', '.'); git(d, 'commit', '-m', `Ajoute ${n}`); }
  git(path.join(D, 'deux'), 'commit', '--allow-empty', '--author', 'Autre <autre@exemple.test>', '-m', "D'un collègue");
  assert.deepEqual(depotsDe(D).map(d => path.basename(d)).sort(), ['deux', 'un']);
  const un = path.join(D, 'un'), rien = path.join(D, 'rien'), voir = async t => { await releverGit([{ nom: 'Demo', dossier: D }, { nom: 'Seul', dossier: path.join(D, 'deux') }, { nom: 'Sans', dossier: rien }], t); return etatsGit().map(g => [g.projet, g.commits, g.depots.map(d => d.commits)]); };
  fs.mkdirSync(rien); assert.deepEqual(await voir(T), []); // sans dépôt distant ou sans Git : absent
  git(D, 'init', '--bare', 'distant.git'); git(un, 'remote', 'add', 'origin', path.join(D, 'distant.git')); assert.deepEqual(await voir(T + 60 * MIN), [['Demo', 1, [1]]]); // jamais envoyée ; le dépôt sans distant n'est pas listé
  git(un, 'push', 'origin', 'main'); assert.deepEqual(await voir(T + 120 * MIN), []); // tout est envoyé : absent
  git(un, 'commit', '--allow-empty', '-m', 'Ajoute encore'); assert.equal((await voir(T + 180 * MIN))[0][1], 1);
  assert.deepEqual((await commitsDe(D, Date.now() - 60 * MIN, Date.now() + 60 * MIN)).map(c => c.titre).sort(), ['Ajoute deux', 'Ajoute encore', 'Ajoute un']);
});

test('semaine : du lundi au lundi, et le temps des agents sans ton temps de réponse', () => {
  const dimanche = new Date(2026, 11, 27, 15).getTime(), b = bornes(0, dimanche); assert.equal(new Date(b.de).getDate(), 21); assert.equal(new Date(b.a).getDate(), 28); assert.equal(bornes(-1, dimanche).a, b.de);
  const m = (id, qui, min, texte = '') => ({ id, qui, t: T + min * MIN, texte });
  const r = resumer([m('a', 'agent', 0), m('a', 'toi', 10), m('a', 'agent', 14), m('a', 'agent', 20), m('a', 'toi', 300), m('a', 'agent', 600, 'API Error: 500'), m('b', 'toi', 5)]);
  assert.deepEqual(r.map(c => [c.id, c.demandes, c.temps / MIN, c.pannes]), [['a', 2, 70, 1], ['b', 1, 0, 0]]);
  const lundi = new Date(2026, 11, 21, 23, 50).getTime(), n = (id, qui, min) => ({ id, qui, t: lundi + min * MIN, texte: '' }); // à cheval sur minuit
  const j = resumer([n('a', 'toi', 0), n('a', 'agent', 5), n('a', 'agent', 25), n('b', 'toi', 0), n('b', 'agent', 6)]); assert.deepEqual(j[0].jours.map(x => x / MIN), [5, 20, 0, 0, 0, 0, 0]);
  assert.deepEqual(parProjet(j.map(c => ({ ...c, projet: 'p' })))[0].jours.map(x => x / MIN), [11, 20, 0, 0, 0, 0, 0]);
  assert.deepEqual(parProjet(r.map(c => ({ ...c, projet: c.id }))).map(p => [p.nom, p.temps / MIN]), [['a', 70], ['b', 0]]);
});
