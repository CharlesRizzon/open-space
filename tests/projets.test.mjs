// Premier lancement et projets ajoutés à la main, avec le vrai moteur dans un dossier jetable.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { DatabaseSync } from 'node:sqlite';
import { setTimeout as dormir } from 'node:timers/promises';
import { MOTEUR } from './lancer.mjs';

const motifsPropres = ['lagon', 'argile', 'fjord', 'sauge', 'velours'];
const D = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'open-space-projets-'))), claude = path.join(D, 'claude'), codex = path.join(D, 'codex'), donnees = path.join(D, 'donnees'), procs = [];
const dossier = (...l) => { const d = path.join(D, ...l); fs.mkdirSync(d, { recursive: true }); return d; };
const acme = dossier('Clients', 'Acme'), site = dossier('Clients', 'Acme', 'site'), api = dossier('Clients', 'Acme', 'api'), autre = dossier('Clients', 'Autre', 'Acme');
let moteur, port, reponses = [], choisir = 0;
async function demarrer() {
  port = 0; moteur = spawn(...MOTEUR, { windowsHide: true, cwd: path.join(import.meta.dirname, '..'), env: { ...process.env, BUREAU_NODE: process.execPath, BUREAU_APP: '1', BUREAU_DISCRET: '1', BUREAU_DONNEES: donnees, CLAUDE_CONFIG_DIR: claude, CODEX_HOME: codex, BUREAU_ANTIGRAVITY: path.join(D, 'gemini', 'antigravity') }, stdio: ['pipe', 'pipe', 'inherit'] }); procs.push(moteur);
  let r = ''; moteur.stdout.setEncoding('utf8').on('data', d => { r += d; const l = r.split('\n'); r = l.pop(); for (const x of l) if (x.startsWith('PORT ')) port = +x.slice(5); else if (x.startsWith('PROJET ')) reponses.push(JSON.parse(x.slice(7))); else if (x === 'CHOISIRPROJET') choisir++; });
  while (!port) await dormir(50);
}
const lire = async u => (await fetch(`http://localhost:${port}/api/${u}`)).json(), noms = async () => (await lire('projets')).projets.map(p => p.nom).sort();
const page = (id, geste, valeur) => fetch(`http://localhost:${port}/api/tache`, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: `http://localhost:${port}` }, body: JSON.stringify({ id, geste, valeur }) });
const app = async chemin => { const n = reponses.length; moteur.stdin.write(JSON.stringify({ geste: 'ajouterProjet', valeur: chemin }) + '\n'); while (reponses.length === n) await dormir(20); return reponses.at(-1); };
test.after(async () => { for (const p of procs) p.kill(); await dormir(500); fs.rmSync(D, { recursive: true, force: true, maxRetries: 5 }); });

test('premier lancement, sans Claude ni Codex, puis avec', { timeout: 60_000 }, async () => {
  await demarrer(); let r = await lire('agents');
  assert.equal(r.theme, 'iris', 'Sérieux au premier lancement');
  assert.match(await (await fetch(`http://localhost:${port}/`)).text(), /<html data-theme="serieux" data-ton="iris" lang/);
  await page('', 'mode', 'fun'); assert.equal((await lire('agents')).theme, 'geek');
  await page('', 'mode', 'serieux'); assert.equal((await lire('agents')).theme, 'iris');
  assert.deepEqual(r.erreurs, [], "l'absence de Codex n'est pas une erreur"); assert.deepEqual(r.accueil, { claude: false, codex: false, antigravity: false, projets: 0 });
  // des conversations arrivent : l'accueil le voit
  dossier('codex'); const b = new DatabaseSync(path.join(codex, 'state_1.sqlite')); b.exec('CREATE TABLE threads (id TEXT, rollout_path TEXT, source TEXT, thread_source TEXT, archived INT, updated_at INT, name TEXT, title TEXT, cwd TEXT)'); b.close();
  assert.equal((await page('', 'choisirProjet')).status, 200); assert.equal(choisir, 1, "l'app est appelée"); await dormir(1100);
  r = await lire('agents'); assert.equal(r.accueil.codex, true);
  // les choix faits pendant l'accueil sont gardés, et il reste ouvert
  await page('', 'theme', 'office'); await page('', 'notif'); await page('', 'son', 'harpe'); assert.equal((await page('', 'chat', 'noir')).status, 200); assert.equal((await page('', 'chat', 'chien')).status, 400); r = await lire('agents');
  assert.deepEqual([r.theme, r.notif, r.son, r.chat, !!r.accueil], ['office', false, 'harpe', 'noir', true]);
  for (const t of ['geek', 'office', 'taverne', 'station', 'jardin', 'ile', 'usine', 'labo', 'planque', 'iris', 'nacre', ...motifsPropres]) { const i = await fetch(`http://localhost:${port}/apercus/${t}.png`); assert.equal(i.status, 200, t); assert.match(i.headers.get('content-type'), /^image\/png/); }
  for (const f of ['reglages.js', 'reglages.css', 'iris.js', 'bandeaux.js', 'iris.css', 'equipes.js', 'equipes.css', 'actions.js', 'chats.js', 'papier.js', 'habits.css', 'habits.js', 'neons.js', 'neons.css', 'gens.js', 'taverne.js', 'station.js', 'jardin.js', 'ile.js', 'usine.js', 'labo.js', 'planque.js']) assert.equal((await fetch(`http://localhost:${port}/${f}`)).status, 200, f);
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
  const b = new DatabaseSync(path.join(codex, 'state_1.sqlite'), { timeout: 5000 }); t.after(() => b.close());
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
  const idee = { texte: 'Mon idée', projet: l.find(p => p.dossier === inconnu).nom, dossier: inconnu, equipe: '' };
  for (const v of [{ ...idee, dossier: deux }, { ...idee, texte: ' ' }]) assert.equal((await page('', 'noter', v)).status, 400);
  const gardee = (await (await page('', 'noter', idee)).json()).file.find(n => n.texte === idee.texte);
  assert.equal(gardee.equipe, '');
  assert.equal((await page(gardee.id, 'lancerNote')).status, 400, 'aucune IA choisie par défaut au lancement');
  assert.equal((await page('', 'lancer', idee)).status, 400);
  assert.ok((await lire('agents')).file.some(n => n.id === gardee.id));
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

test('un projet créé pendant une conversation est proposé tout de suite', { timeout: 60_000 }, async t => {
  // Le dossier temporaire de Windows n'est jamais un projet : ceux-ci vivent à côté, le temps de l'essai.
  const base = fs.mkdtempSync(path.join(process.env.ProgramData, 'open-space-essai-')), projets = path.join(base, 'Projets'); t.after(() => fs.rmSync(base, { recursive: true, force: true, maxRetries: 5 }));
  const neuf = n => { const d = path.join(projets, n); fs.mkdirSync(d, { recursive: true }); return d; }, brouillon = dossier('scratch-workspaces', 'a'), encoder = d => d.replace(/[^a-z0-9]/gi, '-');
  const [deplace, cite, codexCite, inscrit, vieux] = ['Deplace', 'Cite', 'CiteCodex', 'Inscrit', 'Vieux'].map(neuf), liste = async () => (await lire('projets')).projets, chez = async d => { const p = (await liste()).find(p => p.dossier === d); return p && [p.claude, p.codex]; };
  moteur.kill(); await dormir(300); fs.rmSync(path.join(claude, 'projects'), { recursive: true, force: true }); fs.writeFileSync(path.join(donnees, 'taches.json'), JSON.stringify({ debut: Date.now() }));
  const codexOuvert = path.join(dossier('programmes'), 'codex.exe'); fs.copyFileSync(process.execPath, codexOuvert); const cx = spawn(codexOuvert, ['-e', 'setInterval(()=>{},1e9)'], { stdio: 'ignore', windowsHide: true }); procs.push(cx); t.after(() => cx.kill()); // sans programme de Codex ouvert, le moteur ne regarde pas ses conversations
  await demarrer();
  const ligne = o => JSON.stringify(o) + '\n', heure = () => new Date().toISOString();
  // Claude range le journal dans le dossier du projet, mais sa première ligne garde le brouillon où il a commencé.
  const rangement = dossier('claude', 'projects', encoder(brouillon)), journal = path.join(rangement, 'fil.jsonl');
  fs.writeFileSync(journal, ligne({ type: 'user', timestamp: heure(), cwd: brouillon, message: { role: 'user', content: 'Crée un projet ' + 'x'.repeat(70_000) } }));
  assert.equal(await chez(deplace), undefined);
  fs.appendFileSync(journal, ligne({ type: 'user', timestamp: heure(), cwd: deplace, message: { role: 'user', content: 'Continue' } })); fs.renameSync(journal, path.join(dossier('claude', 'projects', encoder(deplace)), 'fil.jsonl'));
  assert.deepEqual(await chez(deplace), [true, false], 'conversation déplacée dans son nouveau projet');
  // Des conversations sans dossier y travaillent seulement par leurs commandes.
  const p = spawn(process.execPath, ['-e', 'setInterval(()=>{},1e9)'], { stdio: 'ignore' }); procs.push(p);
  const geste = () => ligne({ type: 'assistant', timestamp: heure(), message: { model: 'claude-x', stop_reason: 'tool_use', content: [{ type: 'tool_use', id: 't', name: 'Bash', input: { command: `cd "${cite}" && dir` } }] } }), suite = path.join(rangement, 'cite.jsonl');
  fs.rmSync(cite, { recursive: true }); fs.writeFileSync(suite, ligne({ type: 'user', timestamp: heure(), cwd: brouillon, message: { role: 'user', content: 'Vas-y' } }) + geste()); // cité juste avant d'être créé
  const session = path.join(dossier('claude', 'sessions'), p.pid + '.json'); fs.writeFileSync(session, JSON.stringify({ pid: p.pid, sessionId: 'cite', cwd: brouillon, name: 'cite', status: 'busy', startedAt: Date.now(), statusUpdatedAt: Date.now(), entrypoint: 'cli' }));
  await dormir(1100); await lire('agents'); assert.equal(await chez(cite), undefined); neuf('Cite'); await dormir(2100); fs.appendFileSync(suite, geste().repeat(5));
  const b = new DatabaseSync(path.join(codex, 'state_1.sqlite'), { timeout: 5000 }), rollout = path.join(codex, 'rollout-cite.jsonl'); t.after(() => b.close());
  fs.writeFileSync(rollout, ligne({ timestamp: heure(), type: 'event_msg', payload: { type: 'task_started' } }) + ligne({ timestamp: heure(), type: 'response_item', payload: { type: 'function_call', name: 'shell', call_id: 'c', arguments: JSON.stringify({ command: `cd "${codexCite}"` }) } }).repeat(5));
  b.prepare('INSERT INTO threads (id, rollout_path, cwd, archived, updated_at, source) VALUES (?,?,?,0,?,?)').run('cite', rollout, brouillon, Math.floor(Date.now() / 1000), 'vscode');
  await dormir(1100); const a = (await lire('agents')).agents; assert.deepEqual(a.map(x => x.projet).filter(p => p !== 'Hors projet').sort(), ['Cite', 'CiteCodex'], 'au bureau, chacun est déjà dans son projet');
  assert.deepEqual(await chez(cite), [true, false], 'créé par Claude'); assert.deepEqual(await chez(codexCite), [false, false], 'créé par Codex : visible, mais pas encore inscrit chez lui');
  // Il reste proposé une fois la conversation fermée et l'app relancée, tant que son dossier existe.
  p.kill(); fs.rmSync(session); b.prepare("DELETE FROM threads WHERE id = 'cite'").run(); await dormir(1100); await lire('agents'); moteur.kill(); await dormir(300); await demarrer();
  assert.deepEqual(await chez(cite), [true, false], 'gardé après un redémarrage'); fs.rmSync(cite, { recursive: true }); assert.equal(await chez(cite), undefined, 'dossier supprimé');
  // Ajouté à la main puis retiré : la croix suffit, même si Claude y a travaillé.
  const main = path.join(base, 'Main'); fs.mkdirSync(main); assert.deepEqual(await app(main), { nom: 'Main' });
  const q = spawn(process.execPath, ['-e', 'setInterval(()=>{},1e9)'], { stdio: 'ignore' }); procs.push(q); const ouverte = path.join(claude, 'sessions', q.pid + '.json');
  fs.writeFileSync(ouverte, JSON.stringify({ pid: q.pid, sessionId: 'main', cwd: main, name: 'main', status: 'busy', startedAt: Date.now(), entrypoint: 'cli' })); await dormir(1100); await lire('agents'); assert.deepEqual(await chez(main), [true, false], 'avant même que Claude range son journal');
  q.kill(); fs.rmSync(ouverte); await dormir(1100); await lire('agents'); assert.equal((await page('Main', 'retirerProjet')).status, 200); assert.equal(await chez(main), undefined, 'retiré');
  // Inscrit dans Codex : placé à sa date de création, pas tout en bas de la liste.
  b.exec('ALTER TABLE project_roots ADD COLUMN project_id TEXT; CREATE TABLE projects (id TEXT, created_at_ms INT)');
  for (const [d, quand] of [[vieux, 1000], [inscrit, Date.now() + 60_000]]) { b.prepare('INSERT INTO projects VALUES (?,?)').run(d, quand); b.prepare('INSERT INTO project_roots (path, project_id) VALUES (?,?)').run(d, d); }
  const l = (await liste()).map(p => p.nom); assert.equal(l[0], 'Inscrit'); assert.ok(l.indexOf('Vieux') > l.indexOf('Deplace')); assert.deepEqual(await chez(inscrit), [false, true]);
});

async function relancer(reglages) {
  if (moteur) {
    const fin = once(moteur, 'exit');
    moteur.kill();
    await fin;
  }
  if (reglages) {
    dossier('donnees');
    fs.writeFileSync(path.join(donnees, 'taches.json'), JSON.stringify({ debut: Date.now(), ...reglages }));
  }
  await demarrer();
}

test('deux modes, chacun avec son thème, et les anciens thèmes repris', { timeout: 60_000 }, async () => {
  const theme = async () => (await lire('agents')).theme, habit = async () => (await (await fetch(`http://localhost:${port}/`)).text()).match(/<html ([^>]*?) lang/)[1];
  await relancer({ theme: 'pro' }); assert.equal(await theme(), 'office'); assert.equal(await habit(), 'data-theme="office"');
  await page('', 'mode', 'serieux'); assert.equal(await theme(), 'iris');
  await page('', 'theme', 'nacre'); assert.equal(await habit(), 'data-theme="serieux" data-ton="nacre"');
  await page('', 'mode', 'fun'); assert.equal(await theme(), 'office', 'Fun retrouve son thème'); await page('', 'mode', 'serieux'); assert.equal(await theme(), 'nacre', 'Sérieux aussi');
  for (const [g, v] of [['theme', 'pro'], ['mode', 'autre'], ['mode', 'constructor']]) assert.equal((await page('', g, v)).status, 400, v); assert.equal(await theme(), 'nacre');
  for (const ton of ['iris', 'nacre', ...motifsPropres]) {
    assert.equal((await page('', 'theme', ton)).status, 200);
    await page('', 'mode', 'fun'); await relancer();
    assert.equal(await theme(), 'office', 'Fun reste sur Office au redémarrage');
    await page('', 'mode', 'serieux'); assert.equal(await theme(), ton, 'Sérieux retrouve ' + ton);
    assert.equal(await habit(), 'data-theme="serieux" data-ton="' + ton + '"', 'la bonne palette dès le premier affichage');
  }
  for (const [ancien, ton] of Object.entries({ serieux: 'iris', light: 'nacre', dark: 'iris', brume: 'nacre', 'brume-sombre': 'iris', jeu: 'iris', 'jeu-clair': 'nacre' })) {
    await relancer({ theme: ancien, themes: { fun: 'geek' } });
    assert.equal(await theme(), ton, ancien);
    assert.equal(await habit(), 'data-theme="serieux" data-ton="' + ton + '"', ancien + ' dès le premier affichage');
    await page('', 'mode', 'fun'); assert.equal(await theme(), 'geek');
    await page('', 'mode', 'serieux'); assert.equal(await theme(), ton);
  }
  await relancer({ theme: 'geek', themes: { fun: 'geek', serieux: 'light', jeu: 'jeu-clair' } });
  await page('', 'mode', 'serieux'); assert.equal(await theme(), 'nacre');
});

test('un bandeau indépendant par nouvelle palette et une vitesse commune', { timeout: 60_000 }, async () => {
  const choisir = async (geste, valeur, statut = 200) => {
    const r = await page('', geste, valeur);
    assert.equal(r.status, statut, geste + ' ' + valeur);
    return r.json();
  };
  const verifier = (r, theme, bandeau, vitesse = 'lent') => {
    assert.deepEqual([r.theme, r.bandeau, r.vitesseBandeau], [theme, bandeau, vitesse]);
    assert.ok(!('bandeauxParTheme' in r), 'la page reçoit seulement le bandeau actif');
  };
  await relancer({ theme: 'brume', bandeau: 'voile', vitesseBandeau: 'lent' });
  verifier(await lire('agents'), 'nacre', 'voile');
  for (const t of ['iris', 'nacre', 'geek']) {
    verifier(await choisir('theme', t), t, 'voile');
    verifier(await choisir('bandeau', 'theme', 400), t, 'voile');
  }
  const valeurs = ['aurore', 'lac', 'voile', 'opaline', 'theme'];
  for (const [i, t] of motifsPropres.entries()) {
    verifier(await choisir('theme', t), t, 'theme');
    verifier(await choisir('bandeau', 'inconnu', 400), t, 'theme');
    verifier(await choisir('bandeau', 'lac'), t, 'lac');
    verifier(await choisir('bandeau', valeurs[i]), t, valeurs[i]);
  }
  verifier(await choisir('vitesseBandeau', 'tres-lent'), 'velours', 'theme', 'tres-lent');
  await relancer();
  verifier(await lire('agents'), 'velours', 'theme', 'tres-lent');
  verifier(await choisir('mode', 'fun'), 'geek', 'voile', 'tres-lent');
  verifier(await choisir('bandeau', 'opaline'), 'geek', 'opaline', 'tres-lent');
  for (const [i, t] of motifsPropres.entries()) verifier(await choisir('theme', t), t, valeurs[i], 'tres-lent');
  for (const t of ['iris', 'nacre']) verifier(await choisir('theme', t), t, 'opaline', 'tres-lent');
});
