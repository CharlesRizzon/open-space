// Le vrai moteur, avec de faux journaux dans un dossier jetable. Ne touche ni aux réglages ni aux conversations. Dure environ une minute.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { spawn } from 'node:child_process';
import { DatabaseSync } from 'node:sqlite';
import { setTimeout as dormir } from 'node:timers/promises';
import { MOTEUR } from './lancer.mjs';

const D = fs.mkdtempSync(path.join(os.tmpdir(), 'open-space-')), claude = path.join(D, 'claude'), codex = path.join(D, 'codex'), appli = path.join(D, 'appdata'), local = path.join(D, 'local'), boites = path.join(appli, 'Claude', 'claude-code-sessions', 'compte', 'orga'), donnees = path.join(D, 'donnees'), projet = path.join(D, 'x'), procs = [];
for (const d of [path.join(claude, 'sessions'), path.join(claude, 'projects', 'p'), codex, donnees, boites]) fs.mkdirSync(d, { recursive: true });
const h = (s = 0) => new Date(Date.now() - s * 1000).toISOString(), ecrire = (f, l) => fs.writeFileSync(f, l.map(x => JSON.stringify(x) + '\n').join('')), journal = id => path.join(claude, 'projects', 'p', id + '.jsonl');
const vivant = () => { const p = spawn(process.execPath, ['-e', 'setInterval(()=>{},1e9)'], { windowsHide: true, stdio: 'ignore' }); procs.push(p); return p; };
const session = (id, p, status) => fs.writeFileSync(path.join(claude, 'sessions', p.pid + '.json'), JSON.stringify({ pid: p.pid, sessionId: id, cwd: projet, name: id, status, startedAt: Date.now(), statusUpdatedAt: Date.now(), entrypoint: 'claude-desktop', hostSessionId: 'local_' + id }));
const moi = (texte, s) => ({ type: 'user', timestamp: h(s), message: { role: 'user', content: texte } }), dit = (texte, s, stop = 'end_turn', x = {}) => ({ type: 'assistant', timestamp: h(s), message: { model: 'claude-x', stop_reason: stop, content: [{ type: 'text', text: texte }] }, ...x }), outil = s => ({ type: 'assistant', timestamp: h(s), message: { model: 'claude-x', stop_reason: 'tool_use', content: [{ type: 'tool_use', id: 't', name: 'Bash', input: { description: 'Teste' } }] } });

const boite = (id, ask, apres = id) => fs.writeFileSync(path.join(boites, `local_${id}.json`), JSON.stringify({ answerBox: { afterUuid: apres, ask, actions: [{ label: 'Oui' }, { label: 'Non' }] } })); // les boutons que l'app Claude dessine sous une réponse

let moteur, port, notifs = [];
async function demarrer() {
  notifs = []; port = 0; moteur = spawn(...MOTEUR, { windowsHide: true, cwd: path.join(import.meta.dirname, '..'), env: { ...process.env, BUREAU_NODE: process.execPath, BUREAU_APP: '1', BUREAU_DISCRET: '1', BUREAU_DONNEES: donnees, APPDATA: appli, LOCALAPPDATA: local, CLAUDE_CONFIG_DIR: claude, CODEX_HOME: codex, BUREAU_ANTIGRAVITY: path.join(D, 'gemini', 'antigravity') }, stdio: ['pipe', 'pipe', 'inherit'] }); procs.push(moteur);
  let r = ''; moteur.stdout.setEncoding('utf8').on('data', d => { r += d; const l = r.split('\n'); r = l.pop(); for (const x of l) if (x.startsWith('PORT ')) port = +x.slice(5); else if (x.startsWith('NOTIF ')) notifs.push(JSON.parse(x.slice(6))); });
  while (!port) await dormir(50);
}
const releve = async () => (await fetch(`http://localhost:${port}/api/agents`)).json(), envoyer = (id, geste, valeur) => fetch(`http://localhost:${port}/api/tache`, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: `http://localhost:${port}` }, body: JSON.stringify({ id, geste, valeur }) }), geste = (id, geste, valeur) => envoyer(id, geste, valeur).then(r => r.json());
const tache = async id => (await releve()).taches.find(t => t.nom === id), jusque = async (f, s = 45) => { for (const fin = Date.now() + s * 1000; Date.now() < fin; await dormir(500)) { const r = await f(); if (r) return r; } };
const viderCodex = () => { for (const f of fs.readdirSync(codex)) fs.rmSync(path.join(codex, f), { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); }; // Windows garde parfois un fichier un instant après la fermeture du moteur ; sans « recursive », Node ne réessaie pas
const annonce = nom => notifs.flatMap(n => n.taches).find(t => t.titre.endsWith('· ' + nom));
test.after(async () => { for (const p of procs) p.kill(); await dormir(500); fs.rmSync(D, { recursive: true, force: true, maxRetries: 5 }); });

test('une fin et une question sont annoncées en quelques secondes, même si un autre agent travaille', { timeout: 60000 }, async () => {
  fs.writeFileSync(path.join(donnees, 'taches.json'), JSON.stringify({ notif: true, son: 'bulle' }));
  const l = ['vite-fini', 'vite-question', 'vite-occupe', 'vite-attend'].map(id => { const p = vivant(); ecrire(journal(id), [moi('Vas-y', 60), outil(5)]); session(id, p, 'busy'); return [id, p]; });
  await demarrer(); await dormir(6000); assert.deepEqual(notifs, []);
  const arreter = async (i, texte) => {
    const [id, p] = l[i], t = Date.now(); fs.appendFileSync(journal(id), JSON.stringify(dit(texte, 0, 'end_turn', { uuid: id })) + '\n'); session(id, p, 'idle');
    while (!annonce(id) && Date.now() - t < 30000) await dormir(50);
    const s = (Date.now() - t) / 1000; console.log(id, 'annoncé en', s, 's'); assert.ok(s < 6, id + ' : ' + s + ' s');
  };
  // il attend une autre conversation : dans « En attente », sans notification
  fs.appendFileSync(journal('vite-attend'), JSON.stringify(dit("J'attends la réponse de l'autre session.\n\n[statut]: # \"attente\"", 0, 'end_turn', { uuid: 'vite-attend' })) + '\n'); session('vite-attend', l[3][1], 'idle'); assert.ok((await jusque(() => tache('vite-attend'), 10))?.attente);
  await arreter(0, 'Tout est fait.'); assert.equal(notifs.at(-1).son, 'bulle', 'une fin garde le son choisi même si un autre travaille');
  await arreter(1, 'Je publie ?'); assert.equal(notifs.at(-1).son, 'bulle'); assert.equal(annonce('vite-attend'), undefined, 'une attente ne prévient pas');
  moteur.kill(); for (const [id, p] of l) { p.kill(); fs.rmSync(journal(id)); fs.rmSync(path.join(claude, 'sessions', p.pid + '.json')); } await dormir(500); fs.rmSync(path.join(donnees, 'taches.json'), { force: true });
});

test('les fins et les attentes restent toutes visibles jusqu’au traitement, même après redémarrage', { timeout: 30000 }, async () => {
  const gardees = {}, jour = 864e5, maintenant = Date.now();
  for (let i = 0; i < 36; i++) {
    const equipe = i % 2 ? 'codex' : 'claude', nom = 'ancien-' + i, id = equipe + ':' + nom;
    const attente = i < 12 ? undefined : i < 24 ? 'Il reste ton essai.' : "J'attends la réponse de l'autre session.";
    gardees[id] = { id, equipe, nom, projet: 'Demo', t: maintenant - (i + 2) * jour, type: 'fini', texte: attente || 'Fini.', attente, lien: equipe + '://secret' };
  }
  // Une session est encore ouverte avec exactement le même dernier message.
  const p = vivant(), fin = dit('Fini.', 10 * 86400);
  gardees['claude:ancien-8'].t = Date.parse(fin.timestamp);
  ecrire(journal('ancien-8'), [moi('Vas-y', 11 * 86400), fin]); session('ancien-8', p, 'idle');
  fs.writeFileSync(path.join(donnees, 'taches.json'), JSON.stringify({ debut: maintenant - 40 * jour, gardees }));
  const verifier = r => {
    const visibles = r.taches.filter(q => q.reste);
    assert.deepEqual(visibles.map(q => q.id).sort(), Object.keys(gardees).sort());
    assert.equal(visibles.filter(q => q.autrui && q.attente).length, 12); assert.equal(visibles.filter(q => q.aVoir === 'Il reste ton essai.' && !q.attente && !q.autrui).length, 12);
  };
  await demarrer(); verifier(await releve());
  verifier(await geste('codex:ancien-17', 'ouvrir')); // il te reste un essai : l'ouvrir le laisse là
  delete gardees['claude:ancien-8']; verifier(await geste('claude:ancien-8', 'vu'));
  delete gardees['codex:ancien-1']; verifier(await geste('codex:ancien-1', 'ouvrir')); // fini : l'ouvrir le fait partir
  verifier(await geste('codex:ancien-25', 'ouvrir')); // il attend une autre session : il reste
  moteur.kill(); await dormir(500); await demarrer(); verifier(await releve());
  moteur.kill(); p.kill(); await dormir(500);
});

test('une conversation archivée quitte le bureau, même si elle s’archive elle-même en plein tour', { timeout: 90000 }, async () => {
  const base = new DatabaseSync(path.join(codex, 'state_1.sqlite'), { timeout: 5000 }); base.exec('CREATE TABLE threads (id TEXT, rollout_path TEXT, source TEXT, thread_source TEXT, archived INT, updated_at INT, name TEXT, title TEXT, cwd TEXT, model TEXT, originator TEXT, agent_nickname TEXT, agent_path TEXT)');
  for (const id of ['cx-range', 'cx-garde']) { const f = path.join(codex, id + '.jsonl'); ecrire(f, [[60, { type: 'task_started' }], [50, { type: 'message', role: 'assistant', content: [{ text: 'Je publie ?' }] }], [40, { type: 'task_complete' }]].map(([s, payload]) => ({ timestamp: h(s), payload }))); base.prepare('INSERT INTO threads (id, rollout_path, source, archived, updated_at, name, cwd) VALUES (?,?,?,0,?,?,?)').run(id, f, 'vscode', Math.floor(Date.now() / 1000), id, projet); }
  fs.mkdirSync(path.join(D, 'faux')); fs.copyFileSync(process.execPath, path.join(D, 'faux', 'codex.exe')); const cx = spawn(path.join(D, 'faux', 'codex.exe'), ['-e', 'setInterval(()=>{},1e9)'], { stdio: 'ignore' }); procs.push(cx);
  const archiver = (id, oui = true) => fs.writeFileSync(path.join(boites, `local_${id}.json`), JSON.stringify({ isArchived: oui }));
  const l = Object.fromEntries(['range-seul', 'coupe-seul', 'range-question', 'range-fini', 'garde-fini'].map(id => [id, vivant()])), range = outil(5); range.message.content[0] = { type: 'tool_use', id: 't', name: 'mcp__ccd_session_mgmt__archive_session', input: { session_id: 'self' } };
  ecrire(journal('range-seul'), [moi('Archive', 60), range]); ecrire(journal('coupe-seul'), [moi('Vas-y', 60), outil(5)]); ecrire(journal('range-question'), [moi('Vas-y', 60), dit('Je publie ?', 50)]);
  for (const id of ['range-fini', 'garde-fini']) ecrire(journal(id), [moi('Vas-y', 60), dit('Tout est fait.', 50)]);
  for (const [id, p] of Object.entries(l)) { session(id, p, id.endsWith('seul') ? 'busy' : 'idle'); archiver(id, false); }
  fs.writeFileSync(path.join(donnees, 'taches.json'), JSON.stringify({ debut: Date.now() - 3600_000, notif: true }));
  await demarrer(); const noms = async () => (await releve()).taches.map(t => t.nom).sort(); await dormir(1500);
  assert.deepEqual(await noms(), ['cx-garde', 'cx-range', 'garde-fini', 'range-fini', 'range-question']);
  // l'app ferme la conversation avant que l'agent ait rendu la main
  for (const id of ['range-seul', 'range-question', 'range-fini']) archiver(id);
  base.exec("UPDATE threads SET archived = 1 WHERE id = 'cx-range'"); base.close(); for (const p of Object.values(l)) p.kill();
  assert.ok(await jusque(() => tache('coupe-seul')), 'une vraie coupure se voit toujours');
  const r = await releve(); assert.deepEqual(r.taches.map(t => t.nom).sort(), ['coupe-seul', 'cx-garde', 'garde-fini']); assert.ok(!r.agents.some(a => a.nom.includes('range')));
  await jusque(() => annonce('coupe-seul'), 15); assert.ok(annonce('coupe-seul')); assert.equal(annonce('range-seul'), undefined, 'rien à annoncer');
  moteur.kill(); await dormir(500); const garde = JSON.parse(fs.readFileSync(path.join(donnees, 'taches.json'))); assert.ok(garde.faites['claude:range-fini'], 'ce qui est fini reste dans « Où on en est »');
  cx.kill(); await dormir(500); for (const id of Object.keys(l)) { fs.rmSync(journal(id)); fs.rmSync(path.join(claude, 'sessions', l[id].pid + '.json')); fs.rmSync(path.join(boites, `local_${id}.json`)); }
  viderCodex(); fs.rmSync(path.join(donnees, 'taches.json'), { force: true });
});

test('le bureau suit les suppressions et désarchivages sans classer une tâche ni perdre un brouillon', { timeout: 45000 }, async () => {
  const b = new DatabaseSync(path.join(codex, 'state_1.sqlite'), { timeout: 5000 });
  b.exec("CREATE TABLE threads (id TEXT, archived INT, source TEXT, thread_source TEXT, updated_at INT, cwd TEXT); INSERT INTO threads VALUES ('retour', 0, 'vscode', '', 1, ''), ('efface', 0, 'vscode', '', 1, '')");
  const t = Date.now() - 60000, gardees = {};
  for (const nom of ['retour', 'efface', 'relais', 'brouillon', 'echec']) {
    const id = 'codex:' + nom;
    gardees[id] = { id, equipe: 'codex', nom, projet: 'Demo', t, type: 'fini', texte: 'Fini.', lien: nom === 'echec' ? '' : 'codex://threads/' + nom };
  }
  const fichier = path.join(donnees, 'taches.json');
  fs.writeFileSync(fichier, JSON.stringify({ debut: t - 60000, notif: false, gardees,
    relais: { 'codex:relais': { direct: true, t } }, messages: { 'codex:brouillon': { rate: true, texte: 'À envoyer', t } } }));
  const p = vivant(), boite = path.join(boites, 'local_ouverte.json');
  session('ouverte', p, 'idle'); ecrire(journal('ouverte'), [moi('Vas-y', 60), dit('Fini.', 50)]);
  const archiver = isArchived => fs.writeFileSync(boite, JSON.stringify({ isArchived }));
  archiver(false);
  const noms = async () => (await releve()).taches.map(q => q.nom).sort().join();
  await demarrer();
  assert.equal(await noms(), 'brouillon,echec,efface,ouverte,relais,retour');
  b.exec("UPDATE threads SET archived=1 WHERE id='retour'; DELETE FROM threads WHERE id='efface'");
  archiver(true);
  assert.ok(await jusque(async () => await noms() === 'brouillon,echec,relais', 10), 'archivées ou supprimées, même si Claude tourne encore');
  assert.ok(!(await releve()).agents.some(a => a.nom === 'ouverte'));
  b.exec("UPDATE threads SET archived=0 WHERE id='retour'");
  archiver(false);
  assert.ok(await jusque(async () => await noms() === 'brouillon,echec,ouverte,relais,retour', 10), 'le même échange revient après désarchivage');
  fs.rmSync(boite);
  assert.ok(await jusque(async () => await noms() === 'brouillon,echec,relais,retour', 12), 'session Claude supprimée dans un dossier toujours accessible');
  assert.equal(JSON.parse(fs.readFileSync(fichier)).gestes['codex:retour'], undefined);
  b.close(); moteur.kill(); p.kill(); await dormir(500);
  fs.rmSync(journal('ouverte')); fs.rmSync(path.join(claude, 'sessions', p.pid + '.json')); viderCodex(); fs.rmSync(fichier, { force: true });
});

test('un agent stoppé se voit arrêté dès le relevé suivant, avec ou sans équipe ni commande de fond', { timeout: 60000 }, async () => {
  const page = fs.readFileSync(path.join(import.meta.dirname, '..', 'bureau.js'), 'utf8').replaceAll('\r\n', '\n'), aLeurPoste = vm.runInNewContext(page.match(/^function aLeurPoste[\s\S]*?^}/m)[0] + ';aLeurPoste');
  const base = new DatabaseSync(path.join(codex, 'state_1.sqlite'), { timeout: 5000 }); base.exec('CREATE TABLE threads (id TEXT, rollout_path TEXT, source TEXT, thread_source TEXT, archived INT, updated_at INT, name TEXT, title TEXT, cwd TEXT, model TEXT, originator TEXT, agent_nickname TEXT, agent_path TEXT)');
  const cx = (id, chef) => { const f = path.join(codex, id + '.jsonl'); ecrire(f, [[60, { type: 'task_started' }], [50, { type: 'message', role: 'assistant', content: [{ text: 'Je regarde.' }] }], [5, { type: 'function_call', name: 'exec', call_id: 'c', input: '' }]].map(([s, payload]) => ({ timestamp: h(s), payload }))); base.prepare('INSERT INTO threads (id, rollout_path, source, archived, updated_at, name, cwd) VALUES (?,?,?,0,?,?,?)').run(id, f, chef ? JSON.stringify({ subagent: { thread_spawn: { parent_thread_id: chef } } }) : 'vscode', Math.floor(Date.now() / 1000), id, projet); };
  cx('cx-stop'); cx('cx-stop-equipe'); cx('cx-stop-aide', 'cx-stop-equipe'); cx('cx-stop-suit'); cx('cx-stop-suit-aide', 'cx-stop-suit'); base.close();
  fs.mkdirSync(path.join(D, 'faux2')); fs.copyFileSync(process.execPath, path.join(D, 'faux2', 'codex.exe')); const app = spawn(path.join(D, 'faux2', 'codex.exe'), ['-e', 'setInterval(()=>{},1e9)'], { stdio: 'ignore' }); procs.push(app);
  const o = outil(50); o.message.content[0].input = { command: 'build.cmd', description: 'Build the game', run_in_background: true };
  const fond = [o, { type: 'user', timestamp: h(49), toolUseResult: { backgroundTaskId: 'b1' }, message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 't', content: 'Command running in background with ID: b1.' }] } }], aides = id => path.join(claude, 'projects', 'p', id, 'subagents', `agent-${id.replaceAll('-', '')}.jsonl`);
  const l = Object.fromEntries(['stop-seul', 'stop-fond', 'stop-equipe', 'attend-fond', 'attend-equipe'].map(id => [id, vivant()]));
  for (const [id, p] of Object.entries(l)) {
    ecrire(journal(id), [moi('Vas-y', 60), ...(id.endsWith('fond') ? fond : [outil(5)])]); session(id, p, 'busy'); const s = path.join(claude, 'sessions', p.pid + '.json'); fs.writeFileSync(s, JSON.stringify({ ...JSON.parse(fs.readFileSync(s)), startedAt: Date.now() - 120_000 }));
    if (id.endsWith('equipe')) { fs.mkdirSync(path.dirname(aides(id)), { recursive: true }); ecrire(aides(id), [moi('Mission', 50), outil(5)]); }
  }
  const etat = (id, status) => { const s = path.join(claude, 'sessions', l[id].pid + '.json'); fs.writeFileSync(s, JSON.stringify({ ...JSON.parse(fs.readFileSync(s)), status, statusUpdatedAt: Date.now() })); }, ajouter = (f, ...x) => fs.appendFileSync(f, x.map(e => JSON.stringify(e) + '\n').join(''));
  fs.writeFileSync(path.join(donnees, 'taches.json'), JSON.stringify({ debut: Date.now() - 3600_000, notif: true })); await demarrer();
  const voir = async () => { const r = await releve(), piece = aLeurPoste(r.agents, r.taches); return { ...r, lieu: n => { const a = piece.find(a => a.nom === n || a.id === n); return a && [a.etat, a.genre, a.action]; } }; }, stoppes = ['stop-seul', 'stop-fond', 'stop-equipe', 'cx-stop', 'cx-stop-equipe'];
  let r = await jusque(async () => { const r = await voir(); return r.lieu('cx-stop') && r; }, 10); for (const n of [...stoppes, 'claude:stopequipe', 'codex:cx-stop-aide']) assert.equal(r.lieu(n)?.[0], 'travail', n);
  // ce que Claude Code 2.1.358 écrit vraiment : le texte commencé et l'arrêt portent parfois la même heure
  const t = h(), texte = { ...dit('Je commence par', 0, null), timestamp: t }, arret = (quoi = '') => ({ type: 'user', timestamp: t, message: { role: 'user', content: [{ type: 'text', text: `[Request interrupted by user${quoi}]` }] } });
  ajouter(aides('stop-equipe'), { type: 'user', timestamp: t, message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 't', is_error: true, content: "The user doesn't want to proceed with this tool use." }] } }, arret(' for tool use'));
  ajouter(journal('stop-equipe'), { type: 'queue-operation', operation: 'enqueue', timestamp: t, content: '<task-notification>\n<task-id>stopequipe</task-id>\n<status>killed</status>\n</task-notification>' });
  for (const n of stoppes.slice(0, 3)) { ajouter(journal(n), texte, arret()); etat(n, 'idle'); } for (const n of ['attend-fond', 'attend-equipe']) { ajouter(journal(n), dit('Je te dirai.', 0)); etat(n, 'idle'); }
  for (const n of ['cx-stop', 'cx-stop-equipe', 'cx-stop-aide', 'cx-stop-suit']) ajouter(path.join(codex, n + '.jsonl'), { timestamp: t, payload: { type: 'turn_aborted', reason: 'interrupted' } });
  await dormir(1500); r = await voir();
  assert.deepEqual(stoppes.map(n => [n, ...r.lieu(n) || ['parti'], !!r.agents.find(a => a.nom === n)?.stoppe, r.taches.find(q => q.nom === n)?.type || 'rien à traiter']), stoppes.map(n => [n, 'pause', 'pause', 'En pause', true, 'rien à traiter']));
  assert.equal(r.lieu('claude:stopequipe'), undefined, "son sous-agent s'est arrêté avec lui"); assert.equal(r.lieu('codex:cx-stop-aide'), undefined);
  // ceux qui attendent vraiment ne bougent pas
  assert.deepEqual([r.lieu('attend-fond'), r.lieu('attend-equipe'), r.lieu('cx-stop-suit')], [['travail', 'cafe', 'En attente : Build the game'], ['travail', 'cafe', 'En attente de son équipe'], ['travail', 'cafe', 'En attente de son équipe']]);
  // Aucun résultat à classer : le retrait porte seulement sur cet arrêt.
  const stop = r.agents.find(a => a.nom === 'cx-stop'), retirer = a => envoyer(a.id, 'vu', a.depuis);
  assert.equal((await retirer(r.agents.find(a => a.nom === 'cx-stop-suit'))).status, 400, 'son équipe travaille encore');
  assert.equal((await retirer(stop)).status, 200);
  assert.equal((await voir()).lieu(stop.id), undefined);
  assert.ok((await geste(stop.id, 'annuler', stop.depuis)).agents.some(a => a.id === stop.id && a.stoppe));
  assert.equal((await retirer(stop)).status, 200);
  assert.equal((await retirer(r.agents.find(a => a.nom === 'stop-fond'))).status, 200);
  await dormir(8000); assert.deepEqual(notifs.flatMap(n => n.taches).map(t => t.titre), [], 'un arrêt voulu ne sonne pas');
  assert.equal((await voir()).lieu(stop.id), undefined, 'la carte reste retirée');
  ajouter(path.join(codex, 'cx-stop.jsonl'), { timestamp: h(), payload: { type: 'task_started' } }, { timestamp: h(), payload: { type: 'turn_aborted', reason: 'interrupted' } });
  assert.ok(await jusque(async () => (await releve()).agents.some(a => a.id === stop.id && a.stoppe), 10), 'un nouvel arrêt rend sa carte');
  assert.equal((await retirer(stop)).status, 400, 'un ancien clic ne range pas le nouvel arrêt');
  // la commande de fond survit à l'arrêt : à sa fin, Claude reprend la main tout seul
  const rendu = '<task-notification>\n<task-id>b1</task-id>\n<status>completed</status>\n</task-notification>'; ajouter(journal('stop-fond'), { type: 'queue-operation', operation: 'enqueue', timestamp: h(), content: rendu }, { ...moi(rendu, 0), origin: { kind: 'task-notification' } }); etat('stop-fond', 'busy');
  await dormir(1500); r = await voir(); assert.equal(r.lieu('stop-fond')[0], 'travail', 'il a repris'); assert.ok(!r.agents.find(a => a.nom === 'stop-fond').stoppe);
  ajouter(journal('stop-fond'), dit('Le build est fini.', 0)); etat('stop-fond', 'idle'); assert.equal((await jusque(() => tache('stop-fond'), 10))?.type, 'fini');
  moteur.kill(); app.kill(); for (const p of Object.values(l)) p.kill(); await dormir(500); for (const id of Object.keys(l)) { fs.rmSync(journal(id)); fs.rmSync(path.join(claude, 'sessions', l[id].pid + '.json')); fs.rmSync(path.join(claude, 'projects', 'p', id), { recursive: true, force: true }); }
  viderCodex(); fs.rmSync(path.join(donnees, 'taches.json'), { force: true });
});

test('le moteur distingue fin, interruption, erreur et arrêt brutal', { timeout: 240_000 }, async () => {
  fs.writeFileSync(path.join(donnees, 'taches.json'), JSON.stringify({ debut: Date.now() - 3600_000, theme: 'jeu', faites: Object.fromEntries([['hier', 2], ['oubliee', 8]].map(([n, j]) => ['claude:' + n, { id: 'claude:' + n, nom: n, projet: 'Demo', equipe: 'claude', lien: 'claude://secret', t: Date.now() - j * 864e5, texte: 'Fait.' }])) }));
  // Codex : la table et les journaux que l'app lit
  const base = new DatabaseSync(path.join(codex, 'state_1.sqlite'), { timeout: 5000 }); base.exec('CREATE TABLE threads (id TEXT, rollout_path TEXT, source TEXT, thread_source TEXT, archived INT, updated_at INT, name TEXT, title TEXT, cwd TEXT, model TEXT, originator TEXT, agent_nickname TEXT, agent_path TEXT)');
  const cx = (id, l) => { const f = path.join(codex, id + '.jsonl'); ecrire(f, l.map(([s, payload]) => ({ timestamp: h(s), payload }))); base.prepare('INSERT INTO threads (id, rollout_path, source, archived, updated_at, name, cwd) VALUES (?,?,?,0,?,?,?)').run(id, f, 'vscode', Math.floor(Date.now() / 1000), id, projet); };
  const debut = s => [s, { type: 'task_started' }], message = s => [s, { type: 'message', role: 'assistant', content: [{ text: 'Je regarde les fichiers.' }] }];
  cx('cx-interrompu', [debut(60), message(50), [40, { type: 'turn_aborted', reason: 'interrupted' }]]);
  cx('cx-coupe', [debut(60), message(50), [40, { type: 'turn_aborted', reason: 'budget_limited' }]]);
  cx('cx-muet', [debut(2400), message(2300)]);
  // Codex attend une autorisation dans son app : son journal se tait, seul celui de l'app le dit
  cx('cx-accord', [debut(2400), message(2300)]);
  const logs = path.join(local, 'Packages', 'OpenAI.Codex_x', 'LocalCache', 'Local', 'Codex', 'Logs', '2026', '12', '28'), app = p => path.join(logs, `codex-desktop-cb8d9005-eea3-4ea8-9b44-22ac7fa9ba8b-${p}-0.log`); fs.mkdirSync(logs, { recursive: true });
  fs.writeFileSync(app('1-t0-i1-000029'), `${h(2290)} info [electron-message-handler] [windows-review-request] reveal requested conversationId=cx-accord hostId=local method=mcpServer/elicitation/request requestId=26 wasMinimized=true\n`);
  cx('cx-fini', [debut(60), message(50), [40, { type: 'task_complete' }]]);
  cx('cx-suite', [debut(60), [50, { type: 'message', role: 'assistant', content: [{ text: 'Version validée.\n\nLe suivi est à jour. La phase 2 reste en attente de ton feu vert.' }] }], [40, { type: 'task_complete' }]]);
  // une carte de Codex n'arrête pas son travail : elle compte jusqu'à ta réponse, même une fois le tour fini
  const carte = (s, n) => [[s, { type: 'function_call', name: 'request_user_input_async', call_id: n, arguments: JSON.stringify({ questions: [{ title: `Carte ${n} ?`, options: ['A', 'B'] }] }) }], [s, { type: 'function_call_output', call_id: n, output: '{"accepted":true}' }]], reponse = (s, n) => [s, { type: 'message', role: 'user', content: [{ text: `<send_user_message_question_reply>\n[{"questionItemId":"${n}"}]\n</send_user_message_question_reply>` }] }];
  cx('cx-carte', [debut(60), ...carte(50, 'c1'), message(5)]); cx('cx-carte-fin', [debut(60), ...carte(50, 'c1'), message(45), [40, { type: 'task_complete' }]]);
  cx('cx-repondu', [debut(60), ...carte(50, 'c1'), reponse(45, 'c1'), message(44), [40, { type: 'task_complete' }]]); cx('cx-texte', [debut(60), [50, { type: 'message', role: 'assistant', content: [{ text: 'Je publie ?' }] }], [40, { type: 'task_complete' }]]); base.close();
  // Claude
  const a = vivant(), b = vivant(), c = vivant(), d = vivant(), e = vivant();
  ecrire(journal('erreur'), [moi('Vas-y', 60), dit('Failed to authenticate: OAuth session expired.', 50, 'stop_sequence', { isApiErrorMessage: true })]); session('erreur', a, 'idle');
  ecrire(journal('stoppe'), [moi('Vas-y', 60), dit('Je commence.', 50, 'tool_use'), moi('[Request interrupted by user]', 40)]); session('stoppe', b, 'idle');
  ecrire(journal('plante'), [moi('Vas-y', 60), outil(30)]); session('plante', c, 'busy');
  ecrire(journal('ferme'), [moi('Vas-y', 60), outil(50)]); session('ferme', d, 'busy');
  ecrire(journal('question'), [moi('Vas-y', 60), dit('Je publie ?', 50, 'end_turn', { uuid: 'question' })]); session('question', e, 'idle'); boite('question', 'Je publie la version ?');
  // la même question sans boutons compte aussi. Des boutons d'avant sa dernière réponse, ou qui viennent d'arriver, ne trompent pas
  for (const [id, s] of [['sans-boutons', 50], ['vieux-boutons', 50], ['bientot', 0]]) { ecrire(journal(id), [moi('Vas-y', 60), dit(id === 'bientot' ? 'Tu veux tester ?' : 'Je publie ?', s, 'end_turn', { uuid: id })]); session(id, vivant(), 'idle'); } boite('vieux-boutons', 'Avant ?', 'autre');
  const cloture = (id, input, rendu = 'Shown in the next-step box.') => { const o = outil(55); o.message.content[0] = { type: 'tool_use', id: 'w', name: 'mcp__ccd_turn__wrap_up', input }; ecrire(journal(id), [moi('Vas-y', 60), o, { type: 'user', timestamp: h(54), message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'w', content: [{ type: 'text', text: rendu }] }] } }, dit('Tout est prêt.', 50)]); session(id, vivant(), 'idle'); }, choix = [{ label: 'Oui' }];
  cloture('bilan-carte', { recap: 'Prêt.', ask: 'Je lance ?', actions: choix }); cloture('bilan-seul', { recap: 'Prêt.' }); cloture('bilan-archive', { recap: 'Prêt.', ask: "J'archive ?", actions: [{ action: 'archive' }] }); cloture('bilan-refuse', { recap: 'Prêt.', ask: 'Je lance ?', actions: choix }, 'Not shown: x');
  ecrire(journal('archive-boutons'), [moi('Vas-y', 60), dit("C'est publié.\n\nJ'archive cette session ?", 50, 'end_turn', { uuid: 'archive-boutons' })]); session('archive-boutons', vivant(), 'idle'); fs.writeFileSync(path.join(boites, 'local_archive-boutons.json'), JSON.stringify({ answerBox: { afterUuid: 'archive-boutons', ask: "J'archive cette session ?", actions: [{ action: 'archive' }] } })); // proposer d'archiver : il a fini
  ecrire(journal('en-attente'), [moi('Vas-y', 60), dit("C'est prêt.\n\nJ'attends la réponse de l'autre session.\n\n[statut]: # \"attente\"", 50)]); session('en-attente', vivant(), 'idle');
  ecrire(journal('attend-toi'), [moi('Vas-y', 60), dit("C'est prêt.\n\nJ'attends ton retour avant d'aller plus loin.\n\n[statut]: # \"toi\"", 50)]); session('attend-toi', vivant(), 'idle');
  // sans marque ni question, ses phrases ne décident de rien : il a fini
  ecrire(journal('sans-marque'), [moi('Vas-y', 60), dit("C'est prêt.\n\nJ'attends ton accord avant de publier. La CI tourne encore.", 50)]); session('sans-marque', vivant(), 'idle');
  // un sous-agent travaille encore : sa question passe quand même, mais il n'a pas fini pour autant. Un sous-agent de workflow qui a rendu son résultat ne le retient pas
  { const rendu = outil(45), aide = (id, l) => { const p = path.join(claude, 'projects', 'p', id, 'subagents'); fs.mkdirSync(p, { recursive: true }); ecrire(path.join(p, `agent-${id.replaceAll('-', '')}.jsonl`), l); }; rendu.message.content[0].name = 'StructuredOutput';
    for (const [id, texte, l] of [['equipe-question', 'Je publie ?', [outil(20)]], ['equipe-cours', 'Les relecteurs travaillent.', [outil(20)]], ['equipe-rendue', 'Tout est relu.', [rendu, { type: 'user', timestamp: h(44), message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 't', content: 'ok' }] } }]]]) { ecrire(journal(id), [moi('Vas-y', 60), dit(texte, 40)]); session(id, vivant(), 'idle'); aide(id, [moi('Mission', 50), ...l]); } }
  ecrire(journal('relecture'), [moi('Vas-y', 60), dit("C'est poussé.\n\nLa PR est en attente de relecture.\n\n[statut]: # \"attente\"", 50)]); session('relecture', vivant(), 'idle');
  ecrire(journal('ton-essai'), [moi('Vas-y', 60), dit("C'est poussé.\n\nIl reste ton essai.\n\n[statut]: # \"relecture\"", 50)]); session('ton-essai', vivant(), 'idle');
  // il déclare lui-même son statut : sa marque décide, ses phrases disent le contraire
  const declares = { 'dit-attente': ['Tout est prêt.', 'attente'], 'dit-relecture': ["La copie est là.", 'relecture'], 'dit-fini': ["J'attends ton accord avant de publier.", 'fini'], 'dit-toi': ["L'éditeur est resté ouvert.", 'toi'], 'dit-relaye': ['La conversation [ecoute](#local_ecoute) attend ton feu vert.', 'toi'] };
  for (const [id, [texte, statut]] of Object.entries(declares)) { ecrire(journal(id), [moi('Vas-y', 60), dit(`C'est écrit.\n\n${texte}\n\n[statut]: # "${statut}"`, 50)]); session(id, vivant(), 'idle'); }
  ecrire(journal('fini-vieux'), [moi('Vas-y', 1300), dit('Tout est fait.', 1200)]); session('fini-vieux', vivant(), 'idle');
  // arrêtés sur l'utilisateur : une question, un plan, et une commande qui attend son accord
  for (const [id, nom] of [['pose', 'AskUserQuestion'], ['planifie', 'ExitPlanMode'], ['demande', 'Bash']]) { const o = outil(30); o.message.content[0].name = nom; ecrire(journal(id), [moi('Vas-y', 60), o]); session(id, vivant(), 'waiting'); }
  // sans dossier : l'une travaille dans ce projet, avec un sous-agent, et en a lancé une autre ; la dernière ne touche à aucun projet
  const ici = path.join(import.meta.dirname, '..').split(path.sep + '.claude' + path.sep + 'worktrees' + path.sep)[0], g = vivant(), i = vivant(), k = vivant(), geste5 = Array.from({ length: 5 }, () => { const o = outil(30); o.message.content[0].input.command = `ls "${ici}"`; return o; });
  ecrire(journal('ailleurs'), [moi('Vas-y', 60), ...geste5]); session('ailleurs', g, 'busy'); fs.mkdirSync(path.join(claude, 'projects', 'p', 'ailleurs', 'subagents'), { recursive: true }); ecrire(path.join(claude, 'projects', 'p', 'ailleurs', 'subagents', 'agent-aide.jsonl'), [moi('Mission', 50), outil(20)]);
  ecrire(journal('fille'), [{ type: 'derived-from', sessions: [{ id: 'ailleurs', via: 'launch' }] }, moi('Vas-y', 60), outil(30)]); session('fille', i, 'busy'); ecrire(journal('generale'), [moi('Vas-y', 60), outil(30)]); session('generale', k, 'busy');
  // action refusée à Claude : chez un agent au travail, chez un sous-agent, chez un agent arrêté ; ni un vieux refus, ni un texte qui en parle
  const refus = (s, x = {}) => ({ type: 'user', timestamp: h(s), message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 't', is_error: true, content: 'Permission for this action was denied by the Claude Code auto mode classifier. Reason: [Unauthorized Access].', ...x }] } });
  for (const [id, l, etat] of [['refuse', [refus(5)], 'busy'], ['refuse-arrete', [refus(60), dit('Je publie ?', 50)], 'idle'], ['refuse-vieux', [refus(400)], 'busy'], ['refuse-cite', [refus(5, { is_error: false })], 'busy'], ['refuse-chef', [], 'busy']]) { ecrire(journal(id), [moi('Vas-y', 500), outil(450), ...l]); session(id, vivant(), etat); }
  fs.mkdirSync(path.join(claude, 'projects', 'p', 'refuse-chef', 'subagents'), { recursive: true }); ecrire(path.join(claude, 'projects', 'p', 'refuse-chef', 'subagents', 'agent-second.jsonl'), [moi('Mission', 90), outil(80), refus(70, { content: [{ type: 'text', text: 'Permission for this command was denied by a built-in Claude Code safety check, not by the user.' }] })]);
  // ses étapes, avec leur titre : au travail, et arrêté sur une question
  for (const [id, etat, fin] of [['etapes', 'busy', []], ['etapes-question', 'idle', [dit('Je publie ?', 50, 'end_turn', { uuid: 'etapes-question' })]]]) { const o = outil(55); o.message.content[0] = { type: 'tool_use', id: 'e', name: 'mcp__ccd_turn__update_plan', input: { items: [{ content: 'Lire', status: 'completed' }, { content: 'Écrire', status: 'in_progress' }, { content: 'Publier', status: 'pending' }] } }; ecrire(journal(id), [moi('Vas-y', 60), o, ...fin]); session(id, vivant(), etat); } boite('etapes-question', 'Je publie ?');
  // une conversation qui a changé un fichier
  // fini, avec quelque chose à tester : un fichier changé, ou un essai demandé
  for (const [id, fin] of [['fini-code', ''], ['fini-dit', '\n\n[statut]: # "fini"']]) { const o = outil(1250); o.message.content[0] = { type: 'tool_use', id: 't', name: 'Edit', input: { file_path: 'C:\\Projets\\Demo\\menu.js' } }; ecrire(journal(id), [moi('Corrige', 1300), o, { type: 'user', timestamp: h(1240), message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 't', content: 'ok' }] } }, dit('Tout est fait.' + fin, 1200)]); session(id, vivant(), 'idle'); }
  ecrire(journal('fini-essai'), [moi('Vas-y', 1300), dit('Le menu est prêt.\n\nEssaie le menu dans le jeu.', 1200)]); session('fini-essai', vivant(), 'idle');
  for (const id of ['duo-un']) { const o = outil(20); o.message.content[0] = { type: 'tool_use', id: 't', name: 'Edit', input: { file_path: 'C:\\Projets\\Demo\\menu.js' } }; ecrire(journal(id), [moi('Vas-y', 60), o, { type: 'user', timestamp: h(19), message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 't', content: 'ok' }] } }]); session(id, vivant(), 'busy'); }
  // deux conversations se parlent : la page saura qui lance une boule de papier à qui, jamais ce qu'il dit
  { const o = outil(3); o.message.content[0] = { type: 'tool_use', id: 'm', name: 'SendMessage', input: { to: 'local_ecoute', message: 'Un secret' } }; ecrire(journal('parle'), [moi('Vas-y', 60), o]); session('parle', vivant(), 'busy'); ecrire(journal('ecoute'), [moi('Vas-y', 60), outil(30)]); session('ecoute', vivant(), 'busy'); }
  // il a rendu la main, mais un travail tourne en arrière-plan : il l'attend à son bureau. Un serveur laissé allumé, ou une question, ne le retient pas
  const fond = (quoi, commande, texte) => { const o = outil(50); o.message.content[0].input = { command: commande, description: quoi, run_in_background: true }; return [moi('Vas-y', 60), o, { type: 'user', timestamp: h(49), toolUseResult: { backgroundTaskId: 'b1' }, message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 't', content: 'Command running in background with ID: b1.' }] } }, dit(texte, 40)]; }, attentes = { patient: fond('Build the game', 'build.cmd', "J'attends la fin du build."), 'patient-coupe': fond('Build the game', 'build.cmd', 'Le build tourne.'), 'patient-serveur': fond('', 'npm run dev', 'Le site est prêt.'), 'patient-question': fond('Build the game', 'build.cmd', 'Je publie ensuite ?'), 'patient-toi': fond('Build the game', 'build.cmd', "J'attends ton accord avant de publier.\n\n[statut]: # \"toi\""), 'patient-pr': fond('Wait until PR 12 is merged', 'guette.cmd', 'Je te dirai.'), 'patient-promesse': fond('Build the game', 'build.cmd', "Le projet commun n'a pas changé, et je ne ferai pas de commit avant ton accord."), 'patient-autre': fond('Build the game', 'build.cmd', "J'attends la réponse de l'autre session.") }, patients = {}; boite('patient-question', 'Je publie ensuite ?');
  for (const [id, l] of Object.entries(attentes)) { const p = patients[id] = vivant(); l.at(-1).uuid = id; ecrire(journal(id), l); session(id, p, 'idle'); const s = path.join(claude, 'sessions', p.pid + '.json'); fs.writeFileSync(s, JSON.stringify({ ...JSON.parse(fs.readFileSync(s)), startedAt: Date.now() - 120_000 })); }
  // après un redémarrage du PC, un autre programme a repris le numéro de cette session : elle n'est pas là
  const repris = vivant(); session('repris', repris, 'busy'); { const s = path.join(claude, 'sessions', repris.pid + '.json'); fs.writeFileSync(s, JSON.stringify({ ...JSON.parse(fs.readFileSync(s)), procStart: String((Date.now() - 3600_000 + 11_644_473_600_000) * 1e4) })); }
  fs.copyFileSync(process.execPath, path.join(D, 'codex.exe')); procs.push(spawn(path.join(D, 'codex.exe'), ['-e', 'setInterval(()=>{},1e9)'], { stdio: 'ignore' })); // ses conversations ne se lisent que si Codex est ouvert
  await demarrer(); let r = await releve(); const codexVu = r.agents.some(x => x.equipe === 'codex') || r.taches.some(x => x.equipe === 'codex');
  assert.deepEqual(r.vigile.surveille.map(s => [s.id, s.verifie, s.refus]), [['claude:refuse', true, true], ['claude:refuse-arrete', false, true], ['claude:second', false, true]]);
  assert.deepEqual(r.paroles.map(p => [p.de, p.a]), [['claude:parle', 'claude:ecoute']]); assert.ok(!JSON.stringify(r).includes('Un secret'));
  const T = n => r.taches.find(t => t.nom === n);
  assert.equal(T('erreur').panne, true); assert.equal(T('stoppe'), undefined); assert.deepEqual([T('question').type, T('question').texte], ['question', 'Je publie la version ?']); assert.equal(T('plante'), undefined);
  for (const n of ['en-attente', 'bilan-seul', 'bilan-refuse', 'bilan-archive', 'archive-boutons', 'cx-repondu']) assert.equal(T(n).type, 'fini', n);
  for (const [n, texte] of [['bilan-carte', 'Je lance ?'], ['sans-boutons', 'Je publie ?'], ['vieux-boutons', 'Je publie ?'], ['cx-texte', 'Je publie ?'], ['cx-carte', 'Carte c1 ?'], ['cx-carte-fin', 'Carte c1 ?']]) assert.deepEqual([T(n).type, T(n).texte], ['question', texte], n);
  assert.equal(r.agents.find(x => x.nom === 'cx-carte').etat, 'attend'); assert.equal(T('bientot'), undefined, "on laisse à l'app le temps de dessiner ses boutons"); boite('bientot', 'Je publie donc ?');
  assert.ok(await jusque(async () => (await tache('bientot'))?.texte === 'Je publie donc ?', 10), 'ses boutons arrivent');
  assert.deepEqual([T('sans-marque').type, T('sans-marque').attente, T('sans-marque').aVoir], ['fini', undefined, undefined], 'aucune phrase devinée');
  // ce qu'il déclare dépendre de toi est à traiter, même sans point d'interrogation, et même si un travail ou un sous-agent tourne encore
  for (const [n, texte] of [['attend-toi', "J'attends ton retour avant d'aller plus loin."], ['patient-toi', "J'attends ton accord avant de publier."], ['equipe-question', 'Je publie ?']]) assert.deepEqual([T(n)?.type, T(n)?.texte], ['question', texte], n);
  assert.equal(T('equipe-cours'), undefined, 'son équipe travaille encore'); assert.equal(T('equipe-rendue')?.type, 'fini', 'son équipe a rendu son résultat');
  // il attend autre chose que toi : « En attente », pas « C'est fait ». L'ouvrir ne le retire pas ; sa réponse suivante met le statut à jour
  assert.deepEqual([T('en-attente').attente, T('cx-fini').attente], ["J'attends la réponse de l'autre session.", undefined]);
  assert.deepEqual([T('cx-suite').type, T('cx-suite').attente, T('cx-suite').texte], ['fini', undefined, 'Version validée.']);
  // il attend quelqu'un d'autre, même une relecture : « En attente », à son poste. Il ne manque que ton essai : il a fini
  assert.deepEqual(['en-attente', 'relecture', 'ton-essai', 'fini-vieux', 'question'].map(n => [T(n).autrui, T(n).aVoir, T(n).reste]), [[true, undefined, true], [true, undefined, true], [undefined, 'Il reste ton essai.', true], [undefined, undefined, true], [undefined, undefined, undefined]]);
  assert.deepEqual(Object.keys(declares).map(n => [T(n).type, T(n).attente, T(n).aVoir, T(n).autrui, T(n).reste]), [['fini', 'Tout est prêt.', undefined, true, true], ['fini', undefined, 'La copie est là.', undefined, true], ['fini', undefined, undefined, undefined, true], ['question', undefined, undefined, undefined, undefined], ['fini', 'La conversation ecoute attend ton feu vert.', undefined, true, true]], 'son statut déclaré passe avant ses phrases, sauf si la demande est chez une autre conversation, déjà repartie');
  assert.deepEqual(T('dit-relaye').relaye, { id: 'claude:ecoute', nom: 'ecoute', etat: 'travail' }); assert.equal(T('dit-toi').relaye, undefined);
  assert.equal(T('dit-toi').texte, "L'éditeur est resté ouvert."); assert.ok(!JSON.stringify(r).includes('[statut]'), 'la marque ne se montre pas');
  const fiche = JSON.stringify(await (await fetch(`http://localhost:${port}/api/fil?id=claude:dit-attente`)).json()); assert.ok(fiche.includes('Tout est prêt.') && !fiche.includes('[statut]'), 'ni dans la fiche');
  for (const n of Object.keys(declares)) await geste('claude:' + n, 'vu');
  await geste('claude:en-attente', 'ouvrir'); assert.ok((await tache('en-attente'))?.attente, 'ouvert, il attend toujours');
  for (const n of ['sans-boutons', 'en-attente']) { fs.appendFileSync(journal(n), [moi('Oui', 0), dit('Publié.', 0)].map(x => JSON.stringify(x) + '\n').join('')); assert.ok(await jusque(async () => { const q = await tache(n); return q?.type === 'fini' && q.texte === 'Publié.' && !q.attente && !q.autrui; }, 10), 'il a répondu : fait'); }
  for (const n of ['sans-boutons', 'en-attente', 'vieux-boutons', 'bilan-seul', 'bilan-archive', 'archive-boutons', 'bilan-refuse']) await geste('claude:' + n, 'vu'); r = await releve();
  assert.deepEqual(['pose', 'planifie', 'demande', 'refuse'].map(n => { const a = r.agents.find(x => x.nom === n); return [a.etat, a.demande, n === 'refuse' ? '' : a.action]; }), [['attend', 'question', 'Te pose une question'], ['attend', 'plan', 'Attend ta validation du plan'], ['attend', 'accord', 'Attend ton accord'], ['travail', undefined, '']]);
  assert.ok(codexVu, 'Codex lu'); assert.equal(T('cx-fini').type, 'fini'); assert.equal(T('cx-interrompu'), undefined); assert.equal(T('cx-coupe').coupe, true); assert.match(T('cx-muet').texte, /Aucun signe/);
  { const x = r.agents.find(x => x.nom === 'cx-accord'), q = T('cx-accord'); assert.deepEqual([x.etat, x.demande, q.type, q.panne, q.texte, q.repondre], ['attend', 'accord', 'question', undefined, "Attend ton autorisation dans l'app Codex", undefined]); assert.ok(Math.abs(q.t - (Date.now() - 2290_000)) < 60_000, 'depuis la demande'); }
  fs.writeFileSync(app('2-t0-i1-000030'), `${h()} info [host-app-server-manager] Sending server response id=26 method=mcpServer/elicitation/request response={"action":"accept"}\n`); assert.ok(await jusque(async () => (await tache('cx-accord'))?.type !== 'question' || (await tache('cx-accord'))?.panne, 10), 'répondu : il n\'attend plus');
  assert.ok(r.agents.every(x => !('journal' in x) && !('coupe' in x)), 'aucun chemin envoyé à la page');
  assert.ok(!JSON.stringify(r).includes('Projets'));
  const pas = x => x.avancement.etapes.map(e => `${e.titre} ${e.etat}`); for (const x of [r.agents.find(x => x.nom === 'etapes'), T('etapes-question')]) assert.deepEqual(pas(x), ['Lire fait', 'Écrire cours', 'Publier reste']);
  { const f = (await (await fetch(`http://localhost:${port}/api/faites`)).json()).faites, a = n => f.find(q => q.nom === n); assert.ok(a('hier') && a('sans-boutons') && a('fini-vieux'), 'finies, même traitées'); assert.ok(!a('oubliee') && !a('question') && !a('erreur') && !a('etapes')); assert.ok(f.every(q => !('lien' in q)) && a('hier').ouvrable); if (/\\AppData\\Local\\Temp\\/i.test(projet)) assert.ok(a('sans-boutons').essai && !a('hier').essai, 'un essai dans le dossier temporaire se reconnaît'); }
  const lire = async u => (await fetch(`http://localhost:${port}${u}`)).json(), bilan = await lire('/api/bilan?id=claude:duo-un'); assert.deepEqual([bilan.total, bilan.fichiers[0].sorte, bilan.nonLance], [1, 'modifie', true]); assert.equal(await lire('/api/bilan?id=claude:inconnu'), null); assert.ok(Array.isArray((await lire('/api/semaine')).projets));
  const dits = f => f.entrees.filter(e => e.k !== 'fait').map(e => e.texte), pose = await lire('/api/fil?id=claude:question'); assert.deepEqual(dits(pose).slice(-2), ['Vas-y', 'Je publie ?']); assert.equal(pose.tache, dits(pose)[0]); assert.deepEqual(pose.questions.map(q => [q.question, q.choix.map(c => c.nom)]), [['Je publie la version ?', ['Oui', 'Non']]], "les boutons dessinés par l'app"); assert.equal(dits(await lire('/api/fil?id=codex:cx-fini')).at(-1), 'Je regarde les fichiers.'); for (const id of ['claude:inconnu', '', 'claude:../x']) assert.equal(await lire('/api/fil?id=' + id), null);
  // fini : il reste en zone AFK jusqu'au geste, même longtemps après ; une question n'y va pas
  const la = r => r.agents.some(x => x.nom === 'fini-vieux'); assert.ok(la(r));
  for (const g of ['ouvrir', 'vu']) { assert.ok(!la(await geste('claude:fini-vieux', g)), g + ' : il part'); assert.ok(la(await geste('claude:fini-vieux', 'annuler')), 'annulé : il revient'); }
  // quelque chose à tester : l'ouvrir le laisse là, pour le retrouver après l'essai. Validé, il part.
  assert.ok(!(await geste('claude:fini-dit', 'ouvrir')).agents.some(x => x.nom === 'fini-dit'), 'il a déclaré avoir fini : rien à relire, malgré ses fichiers');
  for (const n of ['fini-code', 'fini-essai']) { const id = 'claude:' + n, ici = r => r.agents.some(x => x.nom === n) && r.taches.some(x => x.nom === n); assert.equal((await tache(n)).type, 'fini', n); assert.ok(ici(await geste(id, 'ouvrir')), n + ' : il reste'); await geste(id, 'validerResultat', { t: (await tache(n)).t, oui: true }); await releve(); assert.ok(!ici(await geste(id, 'ouvrir')), n + ' : validé, il part'); }
  // Un ancien joueur retrouve Iris. Il peut ouvrir un travail terminé sans devoir le valider.
  assert.equal(r.theme, 'iris');
  for (const [action, choix] of [['mode', 'jeu'], ...['jeu', 'jeu-clair', 'light', 'dark', 'brume', 'brume-sombre'].map(t => ['theme', t])]) {
    const reponse = await envoyer('', action, choix);
    assert.equal(reponse.status, 400, choix);
    assert.equal((await reponse.json()).theme, 'iris');
  }
  assert.ok(!la(await geste('claude:fini-vieux', 'ouvrir')), 'rien à tester : il part même sans validation');
  await geste('claude:fini-vieux', 'annuler');
  await geste('claude:fini-vieux', 'validerResultat', { t: T('fini-vieux').t, oui: true }); await releve();
  assert.ok(!la(await geste('claude:fini-vieux', 'ouvrir')), 'validé : il part'); await geste('claude:fini-vieux', 'annuler'); await geste('claude:fini-vieux', 'validerResultat', { t: T('fini-vieux').t, oui: false }); await geste('', 'theme', 'geek');
  const lieu = id => r.agents.find(x => x.id === 'claude:' + id).projet; assert.equal(lieu('generale'), 'Hors projet');
  if (!/\\Temp\\/i.test(ici)) { assert.notEqual(lieu('ailleurs'), 'Hors projet'); assert.equal(lieu('aide'), lieu('ailleurs')); assert.equal(lieu('fille'), lieu('ailleurs')); } // le dossier temporaire n'est jamais un projet
  const V = id => r.agents.find(x => x.id === 'claude:' + id); assert.deepEqual([V('patient').etat, V('patient').genre, V('patient').action, V('patient').attente], ['travail', 'cafe', 'Attend : Build the game', true]); assert.deepEqual([V('patient-promesse').attente, T('patient-promesse')], [true, undefined], 'sans marque, son travail en cours décide'); for (const n of ['patient-pr', 'patient-autre']) assert.deepEqual([V(n).etat, V(n).attente], ['travail', true], n + " : il guette quelqu'un d'autre"); assert.equal(T('patient'), undefined, 'pas terminé'); assert.ok(!('lance' in V('patient')));
  assert.equal(T('patient-serveur').type, 'fini'); assert.equal(T('patient-question').type, 'question');
  fs.appendFileSync(journal('patient'), [{ type: 'queue-operation', operation: 'enqueue', timestamp: h(), content: '<task-notification>\n<task-id>b1</task-id>\n<status>completed</status>\n</task-notification>' }, dit('Le build est bon.', 0)].map(x => JSON.stringify(x) + '\n').join('')); assert.equal((await jusque(() => tache('patient'), 10)).type, 'fini', 'le travail attendu est fini, et il a répondu'); assert.ok(!notifs.flatMap(n => n.taches).some(t => t.titre.endsWith('· patient-coupe')));
  const present = async n => (await releve()).agents.some(x => x.nom === n); assert.ok(await jusque(async () => !await present('repris')), 'numéro repris par un autre programme');
  patients['patient-coupe'].kill(); assert.ok(await jusque(async () => !await present('patient-coupe'), 10)); { const s = path.join(claude, 'sessions', patients['patient-coupe'].pid + '.json'); fs.writeFileSync(s, JSON.stringify({ ...JSON.parse(fs.readFileSync(s)), pid: vivant().pid })); } // Windows redonne aussitôt son numéro : il ne revient pas pour autant
  assert.equal((await jusque(() => tache('patient-coupe'))).coupe, true, 'fermé avant la fin du travail attendu');
  // l'une finit puis se ferme ; l'autre est tuée en plein travail
  ecrire(journal('ferme'), [moi('Vas-y', 60), outil(50), dit('Tout est fait.', 0)]); d.kill(); c.kill();
  const p = await jusque(() => tache('plante')); assert.equal(p.coupe, true); assert.ok(await jusque(() => annonce('plante'), 20)); assert.equal(await tache('ferme'), undefined);
  // « Plus tard » : retirée, puis de retour à l'heure, avec une notification
  const id = 'claude:question', l = await geste(id, 'tard', Date.now() + 8000); const mise = l.taches.find(t => t.id === id); assert.equal(mise.geste, 'tard'); assert.ok(mise.rappel); assert.ok(!l.agents.some(a => a.id === id), 'mis de côté : il quitte le bureau');
  assert.match((await jusque(() => annonce('question'), 40)).texte, /mis de côté/); assert.equal((await tache('question')).geste, '');
  // PC redémarré : l'agent au travail au moment de la coupure est signalé à la réouverture
  const f = vivant(); ecrire(journal('coupure'), [moi('Vas-y', 60), outil(40)]); session('coupure', f, 'busy'); await jusque(async () => (await releve()).agents.some(x => x.nom === 'coupure')); await dormir(1500);
  moteur.kill(); f.kill(); await dormir(500); await demarrer(); assert.ok(await jusque(() => annonce('coupure'), 60), 'coupure annoncée'); // 35 s d'ordinaire, 5 de plus chaque fois que son numéro est repris avant d'avoir été vu libre
});
