// La vraie page sur de vraies conversations, pas la démo : longs noms, longues commandes, fichiers, images et mémoire. Dans chaque thème, puis chaque fonction qui lit un journal.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { execFileSync, spawn } from 'node:child_process';
import { DatabaseSync } from 'node:sqlite';
import { setTimeout as dormir } from 'node:timers/promises';
import { MOTEUR } from './lancer.mjs';
import { attendre, ouvrirEdge } from './navigateur.mjs';

const D = fs.realpathSync.native(fs.mkdtempSync(path.join(os.homedir(), '.open-space-essai-'))), d = (...l) => path.join(D, ...l), projet = d('Mon très long nom de projet pour voir ce qui déborde'), procs = [], h = s => new Date(Date.now() - s * 1000).toISOString();
const LONG = "Me dis, qu'est-ce qu'on peut améliorer dans l'ensemble, dans la page, dans le moteur, dans les essais et partout ailleurs <b>sans rien casser</b> ? 🧪";
let moteur, port, p, sortie = ''; // D est effacé à la fin. Il n'est pas dans Temp, où le moteur voit des brouillons, ni dans le dépôt, dont le faux projet prendrait le nom
const ecrire = (f, l) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, l.map(x => JSON.stringify(x) + '\n').join('')); };
const moi = (content, s) => ({ type: 'user', timestamp: h(s), cwd: projet, message: { role: 'user', content } }), lui = (content, s, stop) => ({ type: 'assistant', timestamp: h(s), cwd: projet, message: { model: 'claude-x', stop_reason: stop, content } });
const outil = (id, name, input, s, toolUseResult) => [lui([{ type: 'tool_use', id, name, input }], s, 'tool_use'), { ...moi([{ type: 'tool_result', tool_use_id: id, content: 'ok' }], s - 1), toolUseResult }];
function session(id, nom, lignes, status) {
  ecrire(d('claude', 'projects', 'p', id + '.jsonl'), lignes); const x = spawn(process.execPath, ['-e', 'setInterval(()=>{},1e9)'], { stdio: 'ignore' }); procs.push(x);
  fs.mkdirSync(d('claude', 'sessions'), { recursive: true }); fs.writeFileSync(d('claude', 'sessions', x.pid + '.json'), JSON.stringify({ pid: x.pid, sessionId: id, cwd: projet, name: nom, status, startedAt: Date.now() - 6e5, statusUpdatedAt: Date.now(), entrypoint: 'claude-desktop', hostSessionId: 'local_' + id }));
}
function png() { const bloc = (t, b) => { const x = Buffer.concat([Buffer.from(t), b]), r = Buffer.alloc(8 + x.length); r.writeUInt32BE(b.length, 0); x.copy(r, 4); r.writeUInt32BE(zlib.crc32(x) >>> 0, 4 + x.length); return r; }, tete = Buffer.alloc(13); tete.writeUInt32BE(8, 0); tete.writeUInt32BE(8, 4); tete[8] = 8; tete[9] = 2; return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), bloc('IHDR', tete), bloc('IDAT', zlib.deflateSync(Buffer.alloc(8 * 25, 120))), bloc('IEND', Buffer.alloc(0))]); }
const lire = async u => { const r = await fetch(`http://localhost:${port}/api/${u}`); assert.equal(r.status, 200, u); return r.json(); };
const geste = async (g, valeur, id = '', code = 200) => { const r = await fetch(`http://localhost:${port}/api/tache`, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: `http://localhost:${port}` }, body: JSON.stringify({ id, geste: g, valeur }) }); assert.equal(r.status, code, g); return r.json(); };
const ouvrir = async () => { await p.aller(`http://localhost:${port}/`); await p.voir("document.querySelectorAll('#listes li').length >= 4", 'les quatre conversations'); };
const bien = async ou => { p.sain(ou); assert.deepEqual(await p.evaluer("[etatPage(), document.getElementById('info').hidden ? '' : document.getElementById('info').textContent]"), [0, ''], ou); };

test.before(async () => {
  fs.mkdirSync(projet); const git = (...a) => execFileSync('git', ['-C', projet, '-c', 'user.name=Essai', '-c', 'user.email=essai@example.test', '-c', 'commit.gpgsign=false', ...a], { windowsHide: true, stdio: 'ignore' }); git('init', '-b', 'main'); git('commit', '--allow-empty', '-m', 'Initial');
  const page = path.join(projet, 'page.js'), image = path.join(projet, 'capture.png'); fs.writeFileSync(page, 'const a = 2;\n'); fs.writeFileSync(image, png());
  session('fini', LONG, [moi('Corrige la page', 300), ...outil('t1', 'Write', { file_path: page, content: 'const a = 1;\n' }, 280, { type: 'create', filePath: page, content: 'const a = 1;\n', structuredPatch: [] }), ...outil('t2', 'Edit', { file_path: page, old_string: 'a = 1', new_string: 'a = 2' }, 260, { filePath: page, structuredPatch: [{ oldStart: 1, oldLines: 1, newStart: 1, newLines: 1, lines: ['-const a = 1;', '+const a = 2;'] }] }), lui([{ type: 'text', text: "C'est corrigé." }], 240, 'end_turn')], 'idle');
  session('question', 'Question ' + LONG, [moi('Vas-y', 200), lui([{ type: 'text', text: `Voici la capture : ${image}\n\nJe garde la version A, ou tu préfères la B ?` }], 180, 'end_turn')], 'idle');
  session('travail', LONG, [moi('Lance tout', 100), lui([{ type: 'tool_use', id: 't3', name: 'Bash', input: { command: 'cargo test --workspace ' + 'x'.repeat(300), description: LONG } }], 5, 'tool_use')], 'busy');
  fs.mkdirSync(d('claude', 'projects', 'p', 'memory'), { recursive: true }); fs.writeFileSync(d('claude', 'projects', 'p', 'memory', 'MEMORY.md'), '- [Le menu](menu.md) — comment il marche\n'); fs.writeFileSync(d('claude', 'projects', 'p', 'memory', 'menu.md'), '---\nname: menu\ndescription: comment il marche\n---\nLe menu garde la manette.\n');
  fs.mkdirSync(d('codex')); const b = new DatabaseSync(d('codex', 'state_1.sqlite')); b.exec('CREATE TABLE threads (id TEXT, rollout_path TEXT, source TEXT, thread_source TEXT, archived INT, updated_at INT, name TEXT, title TEXT, cwd TEXT, model TEXT, originator TEXT, agent_nickname TEXT, agent_path TEXT)');
  ecrire(d('codex', 'cx.jsonl'), [[60, { type: 'task_started' }], [20, { type: 'message', role: 'assistant', content: [{ text: LONG }] }]].map(([s, payload]) => ({ timestamp: h(s), payload }))); b.prepare('INSERT INTO threads (id, rollout_path, source, archived, updated_at, name, cwd) VALUES (?,?,?,0,?,?,?)').run('cx', d('codex', 'cx.jsonl'), 'vscode', Math.floor(Date.now() / 1000), LONG, projet); b.close();
  fs.mkdirSync(d('donnees')); fs.writeFileSync(d('donnees', 'taches.json'), JSON.stringify({ debut: Date.now() - 36e5, accueilVu: true }));
  fs.writeFileSync(d('faux.mjs'), ''); fs.copyFileSync(process.execPath, d('codex.exe')); procs.push(spawn(d('codex.exe'), ['-e', 'setInterval(()=>{},1e9)'], { stdio: 'ignore' })); // ses conversations ne se montrent que si Codex est ouvert
  moteur = spawn(...MOTEUR, { cwd: path.join(import.meta.dirname, '..'), env: { ...process.env, BUREAU_APP: '1', BUREAU_NODE: process.execPath, BUREAU_FAUX_AGENT: d('faux.mjs'), BUREAU_DONNEES: d('donnees'), CLAUDE_CONFIG_DIR: d('claude'), CODEX_HOME: d('codex'), BUREAU_ANTIGRAVITY: d('antigravity'), APPDATA: d('roaming'), LOCALAPPDATA: d('local') }, stdio: ['pipe', 'pipe', 'inherit'] }); procs.push(moteur);
  moteur.stdout.setEncoding('utf8').on('data', x => { sortie += x; port ||= sortie.match(/^PORT (\d+)/m)?.[1]; }); await attendre(() => port, 'le moteur ne démarre pas');
  p = await ouvrirEdge(d('edge'));
});
test.after(async () => { await p?.fermer(); for (const x of procs) x.kill(); await dormir(500); fs.rmSync(D, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 }); });

test('chaque thème montre les vraies conversations', { timeout: 180_000 }, async t => {
  await ouvrir();
  for (const theme of ['geek', 'office', 'taverne', 'station', 'jardin', 'ile', 'usine', 'labo', 'planque', 'iris', 'nacre', 'lagon', 'argile', 'fjord', 'sauge', 'velours']) await t.test(theme, async () => {
    await geste('theme', theme);
    await p.evaluer('relever()'); // lire le choix sans attendre le prochain relevé périodique
    await p.voir(`(document.documentElement.dataset.ton || document.documentElement.dataset.theme) === '${theme}'`, theme);
    await p.evaluer('new Promise(r => requestAnimationFrame(() => r(1)))');
    await p.voir("document.getElementById('listes').textContent.includes(\"qu'est-ce qu'on peut améliorer\")", theme + ' : la question');
    await bien(theme);
  });
  await geste('theme', 'geek');
});

test('changements, images, mémoire, recherche et semaine, avec la vraie page', { timeout: 90_000 }, async () => {
  await ouvrir(); const id = 'claude:fini', c = await lire('changements?id=' + id); assert.deepEqual(c.fichiers.map(f => f.nom.split(/[\\/]/).at(-1)), ['page.js']);
  await p.evaluer(`voirChangements('${id}')`); await p.voir("document.getElementById('c-feuille').innerText.includes('const a = 2')", 'le code changé'); await p.cliquer('#c-fermer');
  const m = await lire('medias?id=claude:question'); assert.equal((m.medias || m).length, 1, JSON.stringify(m).slice(0, 200)); await p.voir("/1 photo/.test(document.querySelector('#listes .bref')?.closest('section').innerText)", 'la carte dit combien'); await p.evaluer("montrer('claude:question')"); await p.voir("lectureCorps.querySelector('.fiche')?.textContent || !filBilan.checkVisibility()", 'pas de « Bilan » seul'); await p.cliquer('#i-corps .medias button'); await p.voir("document.getElementById('visionneuse').open && [...document.querySelectorAll('#v-image img, img#v-image, #visionneuse img')].some(i => i.naturalWidth === 8)", "l'image s'affiche"); await p.evaluer("navigator.clipboard.write = async ([x]) => { window.copie = (await createImageBitmap(await x.getType('image/png'))).width; }"); await p.cliquer('#v-copier'); await p.voir('window.copie === 8', 'le vrai fichier se copie'); await p.cliquer('#v-fermer');
  assert.match(JSON.stringify(await lire('memoires')), /Le menu/); await p.cliquer('#ouvrir-avancement'); await p.cliquer('[data-sous-onglet=memoire]'); await p.voir("!parId('m-corps').hidden", 'la mémoire du PC'); await p.cliquer('#m-cherche'); await p.envoyer('Input.insertText', { text: 'menu' }); await p.voir("[...document.querySelectorAll('.m-feuille')].some(b => b.innerText.includes('Le menu'))", 'la mémoire'); await p.cliquer('#ouvrir-bureau');
  await p.cliquer('#ouvrir-avancement'); await p.cliquer('[data-sous-onglet=conversations]'); await p.cliquer('[data-periode=semaine]'); await p.voir("document.getElementById('a-historique').innerText.includes('Mon très long nom') && document.querySelector('.a-activite button')", 'la semaine', 40_000); await p.cliquer('#ouvrir-bureau');
  await p.cliquer('#ouvrir-recherche'); await p.envoyer('Input.insertText', { text: 'version' }); await p.voir("document.getElementById('r-liste').innerText.includes('tu préfères la B')", 'la recherche trouve la conversation', 30_000); await p.cliquer('#r-fermer'); await bien('fenêtres');
});

test("le bandeau d'absence nomme le bon jour", { timeout: 60_000 }, async () => {
  await ouvrir(); const dit = j => p.evaluer(`(() => { const d = new Date(); d.setDate(d.getDate() - ${j}); d.setHours(5, 20, 0, 0); dessinerAbsence({ de: +d, lignes: [{ id: 'x', nom: 'x', etat: 'fini' }] }); const t = zoneAbsence.innerText.trim(); dessinerAbsence(null); return [t, d.toLocaleDateString('fr-FR', { weekday: 'long' })]; })()`);
  assert.match((await dit(0))[0], /^Depuis 05:20 : 1 finie/); assert.match((await dit(1))[0], /^Depuis hier, 05:20 : 1 finie/); const [t, jour] = await dit(3); assert.ok(t.startsWith(`Depuis ${jour}, 05:20 : 1 finie`), t);
});
test('notes, absence, barre cachée : ce que tu fais reste après une réouverture', { timeout: 60_000 }, async () => {
  const note = { texte: 'une note', projet: '', equipe: 'claude' }, textes = r => r.file.map(x => x.texte); let r = await geste('noter', note); assert.deepEqual(textes(r), ['une note']); const id = r.file[0].id;
  assert.deepEqual(textes(await geste('oublierNote', undefined, id)), []); assert.deepEqual(textes(await geste('remettreNote', undefined, id)), ['une note']); await geste('oublierNote', undefined, 'inconnue', 400);
  await geste('retour', { de: Date.now() - 36e5, a: Date.now() }); await geste('absenceVue'); assert.ok(!(await lire('agents')).absence);
  for (const g of ['ouvrirTrouve', 'montrerMedia', 'ouvrirFiche', 'relancerEssai']) await geste(g, 'x', 'inconnu', 400);
  await ouvrir(); await p.cliquer('#replier'); await attendre(async () => (await lire('agents')).panneau === false, 'la barre cachée est retenue'); await p.aller('about:blank'); await p.aller(`http://localhost:${port}/`); await p.voir("document.body.classList.contains('replie')", 'elle reste cachée'); await p.cliquer('#deplier'); await attendre(async () => (await lire('agents')).panneau === true, 'elle revient');
  await bien('après réouverture');
});

test('retirer puis rétablir une carte arrêtée avant la première réponse', async () => {
  session('arret', 'Essai interrompu', [moi('Commence', 3), moi('[Request interrupted by user]', 2)], 'idle');
  await ouvrir();
  const carte = '#listes .corps[data-id="claude:arret"]';
  await p.voir("derniers.some(a => a.id === 'claude:arret' && a.stoppe)", 'agent arrêté');
  await p.cliquer(carte);
  await p.voir("lecture.open && !!filVu && filDe === 'claude:arret'", 'fiche ouverte');
  assert.equal(await p.evaluer("lectureGestes.querySelector('[data-geste=vu]')?.textContent"), 'Retirer');
  await p.cliquer('#i-gestes [data-geste=vu]');
  await p.voir(`!lecture.open && !document.querySelector('${carte}') && !defaire.hidden`, 'la carte et la fiche disparaissent');
  assert.match(await p.evaluer('defaire.innerText'), /Essai interrompu/);
  await p.cliquer('#defaire button');
  await p.voir(`!!document.querySelector('${carte}') && defaire.hidden`, 'la carte revient');
  await bien('retrait après arrêt');
});
