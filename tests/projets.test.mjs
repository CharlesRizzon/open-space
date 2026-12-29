// Premier lancement et projets ajoutés à la main, avec le vrai moteur dans un dossier jetable.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { DatabaseSync } from 'node:sqlite';
import { setTimeout as dormir } from 'node:timers/promises';
import { MOTEUR } from './lancer.mjs';

const D = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'open-space-projets-'))), claude = path.join(D, 'claude'), codex = path.join(D, 'codex'), donnees = path.join(D, 'donnees'), procs = [];
const dossier = (...l) => { const d = path.join(D, ...l); fs.mkdirSync(d, { recursive: true }); return d; };
const acme = dossier('Clients', 'Acme'), site = dossier('Clients', 'Acme', 'site'), api = dossier('Clients', 'Acme', 'api'), autre = dossier('Clients', 'Autre', 'Acme');
let moteur, port, reponses = [], choisir = 0;
async function demarrer() {
  port = 0; moteur = spawn(...MOTEUR, { cwd: path.join(import.meta.dirname, '..'), env: { ...process.env, BUREAU_NODE: process.execPath, BUREAU_APP: '1', BUREAU_DONNEES: donnees, CLAUDE_CONFIG_DIR: claude, CODEX_HOME: codex, BUREAU_ANTIGRAVITY: path.join(D, 'gemini', 'antigravity') }, stdio: ['pipe', 'pipe', 'inherit'] }); procs.push(moteur);
  let r = ''; moteur.stdout.setEncoding('utf8').on('data', d => { r += d; const l = r.split('\n'); r = l.pop(); for (const x of l) if (x.startsWith('PORT ')) port = +x.slice(5); else if (x.startsWith('PROJET ')) reponses.push(JSON.parse(x.slice(7))); else if (x === 'CHOISIRPROJET') choisir++; });
  while (!port) await dormir(50);
}
const lire = async u => (await fetch(`http://localhost:${port}/api/${u}`)).json(), noms = async () => (await lire('projets')).projets.map(p => p.nom).sort();
const page = (id, geste, valeur) => fetch(`http://localhost:${port}/api/tache`, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: `http://localhost:${port}` }, body: JSON.stringify({ id, geste, valeur }) });
const app = async chemin => { const n = reponses.length; moteur.stdin.write(JSON.stringify({ geste: 'ajouterProjet', valeur: chemin }) + '\n'); while (reponses.length === n) await dormir(20); return reponses.at(-1); };
test.after(async () => { for (const p of procs) p.kill(); await dormir(500); fs.rmSync(D, { recursive: true, force: true, maxRetries: 5 }); });

test('premier lancement, sans Claude ni Codex, puis avec', { timeout: 60_000 }, async () => {
  await demarrer(); let r = await lire('agents');
  assert.deepEqual(r.erreurs, [], "l'absence de Codex n'est pas une erreur"); assert.deepEqual(r.accueil, { claude: false, codex: false, antigravity: false, projets: 0 });
  // des conversations arrivent : l'accueil le voit
  dossier('codex'); const b = new DatabaseSync(path.join(codex, 'state_1.sqlite')); b.exec('CREATE TABLE threads (id TEXT, rollout_path TEXT, source TEXT, thread_source TEXT, archived INT, updated_at INT, name TEXT, title TEXT, cwd TEXT)'); b.close();
  assert.equal((await page('', 'choisirProjet')).status, 200); assert.equal(choisir, 1, "l'app est appelée"); await dormir(1100);
  r = await lire('agents'); assert.equal(r.accueil.codex, true);
  // les choix faits pendant l'accueil sont gardés, et il reste ouvert
  await page('', 'theme', 'office'); await page('', 'notif'); await page('', 'son', 'harpe'); assert.equal((await page('', 'chat', 'noir')).status, 200); assert.equal((await page('', 'chat', 'chien')).status, 400); r = await lire('agents');
  assert.deepEqual([r.theme, r.notif, r.son, r.chat, !!r.accueil], ['office', false, 'harpe', 'noir', true]);
  for (const t of ['geek', 'office', 'taverne', 'station', 'jardin', 'ile', 'usine', 'labo', 'planque', 'light', 'dark', 'jeu', 'jeu-clair']) { const i = await fetch(`http://localhost:${port}/apercus/${t}.png`); assert.equal(i.status, 200, t); assert.match(i.headers.get('content-type'), /^image\/png/); }
  for (const f of ['reglages.js', 'reglages.css', 'actions.js', 'chats.js', 'papier.js', 'habits.css', 'habits.js', 'neons.js', 'neons.css', 'gens.js', 'taverne.js', 'station.js', 'jardin.js', 'ile.js', 'usine.js', 'labo.js', 'planque.js', 'jeu.js', 'atelier.js', 'jeu.css']) assert.equal((await fetch(`http://localhost:${port}/${f}`)).status, 200, f);
  for (const t of ['taverne', 'station', 'jardin', 'ile', 'usine', 'labo', 'planque']) { assert.equal((await page('', 'theme', t)).status, 200, t); r = await lire('agents'); assert.deepEqual([r.theme, r.themes?.fun ?? t], [t, t]); } assert.equal((await page('', 'theme', 'pirate')).status, 400);
  await page('', 'accueilVu'); assert.equal((await lire('agents')).accueil, null);
  await page('', 'revoirAccueil'); assert.ok((await lire('agents')).accueil, 'rouvert depuis les réglages'); await page('', 'accueilVu'); assert.equal((await lire('agents')).accueil, null);
});

test('« Nouvelle tâche » ne propose que les IA choisies', { timeout: 60_000 }, async () => {
  const actives = async () => (await lire('projets')).ia.filter(x => x.active).map(x => x.id).filter(x => x !== 'gemini'), choisir = async (id, v) => (await page(id, 'ia', v)).status; // Gemini dépend du PC
  if ((await lire('projets')).ia.some(x => x.id === 'gemini')) assert.equal(await choisir('gemini', false), 200);
  assert.deepEqual(await actives(), ['codex'], 'sans choix : celles trouvées'); assert.equal(await choisir('codex', false), 400, 'il en reste une');
  assert.equal(await choisir('claude', true), 200); assert.equal(await choisir('codex', false), 200); assert.deepEqual(await actives(), ['claude']);
  for (const [id, v] of [['antigravity', true], ['autre', true], ['constructor', true], ['codex', 'oui']]) assert.equal(await choisir(id, v), 400, id);
  moteur.kill(); await dormir(300); await demarrer(); assert.deepEqual(await actives(), ['claude'], 'gardé après un redémarrage'); assert.equal(await choisir('codex', true), 200); assert.deepEqual(await actives(), ['claude', 'codex']);
});

test('un projet ajouté à la main', { timeout: 60_000 }, async () => {
  assert.equal((await page('', 'ajouterProjet', acme)).status, 400, 'la page ne peut pas donner un chemin'); assert.deepEqual(await noms(), []);
  assert.deepEqual(await app(site), { nom: 'site' }); assert.deepEqual(await app(site), { nom: 'site' }, 'deux fois : un seul'); assert.deepEqual(await noms(), ['site']); assert.equal((await lire('projets')).projets[0].dossier, site, 'les réglages montrent le dossier');
  await page('', 'noter', { texte: '', projet: 'site', equipe: 'claude' }); // sans texte : il s'écrira dans l'app
  assert.deepEqual(await app(acme), { nom: 'Acme' }); assert.deepEqual(await app(autre), { nom: 'Acme (Autre)' }, 'même nom, autre dossier');
  for (const d of [path.parse(D).root, os.homedir(), path.dirname(os.homedir()), dossier('Projets'), path.join(D, 'absent'), process.env.SystemRoot]) assert.ok((await app(d)).erreur, d);
  // retiré : ses tâches gardées passent au projet qui contient son dossier
  assert.equal((await page('site', 'retirerProjet')).status, 200); assert.equal((await lire('agents')).file[0].projet, 'Acme'); assert.ok(fs.existsSync(site)); assert.equal((await page('site', 'retirerProjet')).status, 400);
  // une conversation dans un sous-dossier est à lui ; une conversation sans dossier le rejoint par ses commandes
  const vivant = (id, cwd, cmd) => { const p = spawn(process.execPath, ['-e', 'setInterval(()=>{},1e9)'], { stdio: 'ignore' }); procs.push(p); const t = s => new Date(Date.now() - s * 1000).toISOString();
    fs.writeFileSync(path.join(dossier('claude', 'projects', 'p'), id + '.jsonl'), [{ type: 'user', timestamp: t(60), cwd, message: { role: 'user', content: 'Vas-y' } }, ...Array.from({ length: 5 }, () => ({ type: 'assistant', timestamp: t(30), message: { model: 'claude-x', stop_reason: 'tool_use', content: [{ type: 'tool_use', id: 't', name: 'Bash', input: { command: cmd } }] } }))].map(x => JSON.stringify(x) + '\n').join(''));
    fs.writeFileSync(path.join(dossier('claude', 'sessions'), p.pid + '.json'), JSON.stringify({ pid: p.pid, sessionId: id, cwd, name: id, status: 'busy', startedAt: Date.now(), statusUpdatedAt: Date.now(), entrypoint: 'cli' })); };
  vivant('dedans', api, 'dir'); vivant('sans-dossier', os.homedir(), `cd ${acme} && dir`); vivant('voisin', os.homedir(), `ls "${acme}ville"`); await dormir(1100);
  const a = (await lire('agents')).agents, lieu = n => a.find(x => x.nom === n)?.projet; assert.equal(lieu('dedans'), 'Acme'); assert.equal(lieu('sans-dossier'), 'Acme'); assert.equal(lieu('voisin'), 'Hors projet');
  // gardé après un redémarrage ; un dossier supprimé n'est plus proposé
  await dormir(200); moteur.kill(); await dormir(300); fs.rmSync(autre, { recursive: true }); await demarrer(); assert.deepEqual(await noms(), ['Acme']); const r = await lire('agents'); assert.equal(r.accueil, null); assert.deepEqual(r.file.map(n => [n.texte, n.projet]), [['', 'Acme']], 'une tâche sans texte reste');
});

test("les projets de Codex sont proposés sans attendre qu'il soit ouvert, et des réglages existants ne montrent pas l'accueil", { timeout: 60_000 }, async () => {
  moteur.kill(); await dormir(300); const ici = path.join(import.meta.dirname, '..').split(path.sep + '.claude' + path.sep + 'worktrees' + path.sep)[0], b = new DatabaseSync(path.join(codex, 'state_1.sqlite')); b.prepare('INSERT INTO threads (id, cwd, archived, updated_at, source) VALUES (?,?,1,?,?)').run('x', ici, 1, 'vscode'); b.close();
  fs.writeFileSync(path.join(donnees, 'taches.json'), JSON.stringify({ debut: Date.now() })); // comme avant cette version
  await demarrer(); const l = await noms(); if (!/\\Temp\\/i.test(ici)) assert.deepEqual(l, [path.basename(ici)]); // lu avant tout relevé : la base n'est pas encore ouverte
  assert.equal((await lire('agents')).accueil, null);
});

test('disponibilité par dossier, retrait dans Codex et nouvelle vérification au départ', { timeout: 30_000 }, async t => {
  const c = dossier('Clients', 'Claude'), x = dossier('Clients', 'Codex'), deux = dossier('Clients', 'Commun'), inconnu = dossier('Autres', 'Commun');
  for (const d of [c, x, deux, inconnu]) await app(d);
  const trace = (id, cwd) => fs.writeFileSync(path.join(dossier('claude', 'projects', id), 'fil.jsonl'), JSON.stringify({ cwd }) + '\n');
  trace('c', c); trace('deux', dossier('Clients', 'Commun', 'src'));
  const b = new DatabaseSync(path.join(codex, 'state_1.sqlite')); t.after(() => b.close());
  b.prepare('INSERT INTO threads (id, cwd, updated_at, archived) VALUES (?,?,1,1)').run('ancien', c);
  const etat = async () => (await lire('projets')).projets;
  const chez = (l, d) => { const p = l.find(p => p.dossier === d); return [p.claude, p.codex]; };
  assert.deepEqual(chez(await etat(), c), [true, true], 'ancienne base sans registre');
  b.exec('CREATE TABLE project_roots (path TEXT)');
  const inscrire = d => b.prepare('INSERT INTO project_roots VALUES (?)').run(d);
  inscrire(x); inscrire(path.toNamespacedPath(deux.toUpperCase()));
  const l = await etat();
  assert.deepEqual(chez(l, c), [true, false], 'la conversation archivée ne suffit plus');
  assert.deepEqual(chez(l, x), [false, true], 'inscrit même sans conversation');
  assert.deepEqual(chez(l, deux), [true, true], 'sous-dossier Claude et autre casse Codex');
  assert.deepEqual(chez(l, inconnu), [false, false], 'homonyme ajouté à la main');
  const sous = dossier('Clients', 'Claude', 'Sous-projet');
  await app(sous); trace('sous', sous);
  const garde = await page('', 'noter', { texte: '', projet: 'Sous-projet', dossier: sous, equipe: 'claude' });
  assert.equal(garde.status, 200);
  const enfant = (await garde.json()).file.find(n => n.projet === 'Sous-projet');
  assert.equal((await page('Sous-projet', 'retirerProjet')).status, 200);
  const parent = (await lire('agents')).file.find(n => n.id === enfant.id);
  assert.deepEqual([parent.projet, parent.dossier], ['Claude', c]);
  assert.equal((await page(enfant.id, 'lancerNote')).status, 200);
  const note = { texte: '', projet: 'Codex', dossier: x, equipe: 'codex' };
  for (const geste of ['lancer', 'noter']) {
    assert.equal((await page('', geste, { ...note, equipe: 'claude' })).status, 400);
    assert.equal((await page('', geste, { ...note, dossier: deux })).status, 400);
  }
  const r = await page('', 'noter', note); assert.equal(r.status, 200);
  const id = (await r.json()).file.find(n => n.projet === note.projet).id;
  b.exec('DELETE FROM project_roots');
  assert.equal((await page('', 'lancer', note)).status, 400);
  assert.equal((await page(id, 'lancerNote')).status, 400);
  assert.ok((await lire('agents')).file.some(n => n.id === id), 'la note reste récupérable');
  inscrire(x); assert.equal((await page(id, 'lancerNote')).status, 200);
});

test('trois modes, chacun avec son thème, et les anciens thèmes repris', { timeout: 60_000 }, async () => {
  const relancer = async j => { moteur.kill(); await dormir(300); fs.writeFileSync(path.join(donnees, 'taches.json'), JSON.stringify({ debut: Date.now(), ...j })); await demarrer(); };
  const theme = async () => (await lire('agents')).theme, habit = async () => (await (await fetch(`http://localhost:${port}/`)).text()).match(/<html ([^>]*?) lang/)[1];
  await relancer({ theme: 'pro' }); assert.equal(await theme(), 'office'); assert.equal(await habit(), 'data-theme="office"');
  await page('', 'mode', 'serieux'); assert.equal(await theme(), 'dark'); await page('', 'theme', 'light'); assert.equal(await habit(), 'data-theme="serieux" data-ton="light"');
  await page('', 'mode', 'fun'); assert.equal(await theme(), 'office', 'Fun retrouve son thème'); await page('', 'mode', 'serieux'); assert.equal(await theme(), 'light', 'Sérieux aussi');
  for (const [g, v] of [['theme', 'pro'], ['mode', 'autre'], ['mode', 'constructor']]) assert.equal((await page('', g, v)).status, 400, v); assert.equal(await theme(), 'light');
  await relancer({ theme: 'serieux' }); assert.equal(await theme(), 'dark'); await page('', 'mode', 'fun'); assert.equal(await theme(), 'geek');
  await page('', 'mode', 'jeu'); assert.equal(await theme(), 'jeu'); assert.equal(await habit(), 'data-theme="jeu"'); await page('', 'mode', 'serieux'); assert.equal(await theme(), 'dark'); await page('', 'mode', 'fun'); assert.equal(await theme(), 'geek', 'Jeu ne change pas le thème de Fun');
  await page('', 'theme', 'jeu-clair'); assert.equal(await habit(), 'data-theme="jeu" data-ton="jeu-clair"'); await page('', 'mode', 'fun'); await page('', 'mode', 'jeu'); assert.equal(await theme(), 'jeu-clair', 'Jeu retrouve Light');
  await relancer({ theme: 'geek', themes: { fun: 'geek', serieux: 'light', jeu: 'jeu-clair' } }); await page('', 'mode', 'jeu'); assert.equal(await theme(), 'jeu-clair', 'même après un redémarrage'); await relancer({ theme: 'jeu', themes: { fun: 'geek', serieux: 'dark', jeu: 'jeu' } }); assert.equal(await habit(), 'data-theme="jeu"', 'les réglages d’avant restent en Dark');
  // la partie : gardée après un redémarrage, sans rien d'autre que des nombres et un équipement possible
  assert.equal((await page('', 'jeu', 'tout')).status, 400); assert.equal((await page('', 'jeu', { pierres: { Acme: 4, faux: 'x', moins: -1 }, pris: { 'codex:1': 2 }, autre: 1, atelier: { Acme: { acquis: [3, 1, 2], porte: [2, 1, 2] }, triche: { acquis: [1, 1, 1], porte: [3, 1, 1] }, faux: { acquis: [4, 1, 1], porte: [1, 1, 1] }, court: { acquis: [1], porte: [1] }, vide: null } })).status, 200);
  moteur.kill(); await dormir(300); await demarrer(); assert.deepEqual((await lire('agents')).jeu, { pierres: { Acme: 4 }, pris: { 'codex:1': 2 }, atelier: { Acme: { acquis: [3, 1, 2], porte: [2, 1, 2] } } });
});
