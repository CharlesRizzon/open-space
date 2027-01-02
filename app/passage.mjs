// Essaie la mise à jour comme chez toi, avec les vraies apps, avant de publier : l'ancienne télécharge la nouvelle, la pose sur ton clic, et la nouvelle s'ouvre avec tes réglages.
// Puis avec une nouvelle version en panne : l'ancienne doit revenir seule. Appelé par publier.mjs ; à la main : node app/passage.mjs <dossier de l'ancienne> <zip de la nouvelle>, ou <dossier de l'app> seul pour les pannes.
// essayerSecours casse ensuite la vraie app de quatre façons : elle doit se débloquer seule, sans couper un agent au travail.
// Les fenêtres d'essai s'ouvrent hors de l'écran (BUREAU_DISCRET), sauf celles d'une ancienne version qui ne sait pas le faire. Tout reste dans un dossier jetable : ni tes réglages ni ton app installée ne sont touchés.
import assert from 'node:assert/strict'; import crypto from 'node:crypto'; import fs from 'node:fs'; import http from 'node:http'; import os from 'node:os'; import path from 'node:path'; import { execFile, execFileSync, spawn } from 'node:child_process'; import { setTimeout as dormir } from 'node:timers/promises'; import { promisify } from 'node:util';
import { attendre, rejoindre } from '../tests/navigateur.mjs';
const tar = path.join(process.env.SystemRoot, 'System32', 'tar.exe'), versionDe = app => fs.readFileSync(path.join(app, 'moteur', 'NOUVEAUTES.md'), 'utf8').match(/^## (\d+\.\d+\.\d+)/m)[1];
const fichiers = d => fs.readdirSync(d, { recursive: true, withFileTypes: true }).filter(f => f.isFile()).map(f => path.relative(d, path.join(f.parentPath, f.name))).sort();
const empreinte = f => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');

export async function essayerPassage(ancienne, zip, dire = console.log) {
  const D = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'open-space-passage-')));
  try {
    execFileSync(tar, ['-xf', zip, '-C', D]); const neuve = path.join(D, 'Open Space');
    await passer(path.join(D, 'bonne'), ancienne, neuve, zip, true); dire(`${versionDe(ancienne)} devient ${versionDe(neuve)}, réglages gardés`);
    const casse = path.join(D, 'casse'), app = path.join(casse, 'Open Space'); fs.cpSync(neuve, app, { recursive: true }); fs.copyFileSync(path.join(process.env.SystemRoot, 'System32', 'where.exe'), path.join(app, 'moteur', 'moteur.exe')); // un moteur qui s'arrête aussitôt
    execFileSync(tar, ['-a', '-cf', path.join(casse, 'casse.zip'), 'Open Space'], { cwd: casse });
    await passer(path.join(D, 'mauvaise'), ancienne, app, path.join(casse, 'casse.zip'), false); dire(`une version en panne laisse sa place à la ${versionDe(ancienne)}`);
    const figee = path.join(D, 'figee'), page = path.join(figee, 'Open Space'); fs.cpSync(neuve, page, { recursive: true }); fs.appendFileSync(path.join(page, 'moteur', 'bureau.js'), '\nsetTimeout(() => { for (;;); }, 3000);\n'); // elle s'ouvre, puis se fige
    execFileSync(tar, ['-a', '-cf', path.join(figee, 'figee.zip'), 'Open Space'], { cwd: figee });
    await passer(path.join(D, 'gelee'), ancienne, page, path.join(figee, 'figee.zip'), false); dire(`une version qui se fige laisse sa place à la ${versionDe(ancienne)}`);
  } finally { arreter(D); fs.rmSync(D, { recursive: true, force: true, maxRetries: 20, retryDelay: 300 }); }
}

export async function essayerSecours(app, dire = console.log) {
  const D = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'open-space-secours-')));
  const casse = path.join(D, 'casse'); fs.cpSync(app, casse, { recursive: true }); fs.appendFileSync(path.join(casse, 'moteur', 'station.js'), '\nHABITS.station.decor = () => { for (;;); };\n'); // le dessin de Station se fige
  const preparer = (nom, source, theme) => {
    const d = path.join(D, nom), donnees = path.join(d, 'donnees'), ou = path.join(d, 'app'); fs.cpSync(source, ou, { recursive: true }); fs.mkdirSync(donnees); fs.writeFileSync(path.join(donnees, 'taches.json'), JSON.stringify({ accueilVu: true, theme }));
    const env = { ...process.env, BUREAU_DONNEES: donnees, CLAUDE_CONFIG_DIR: path.join(d, 'claude'), CODEX_HOME: path.join(d, 'codex'), BUREAU_ANTIGRAVITY: path.join(d, 'antigravity'), BUREAU_NODE: process.execPath, BUREAU_FAUX_AGENT: path.join(d, 'faux.mjs'), BUREAU_DISCRET: '1', WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: '--remote-debugging-port=0 --mute-audio' }; delete env.BUREAU_MOTEUR;
    return { d, ouvrir: () => spawn(path.join(ou, 'Open Space.exe'), [], { cwd: ou, env, stdio: 'ignore' }), theme: () => { try { return JSON.parse(fs.readFileSync(path.join(donnees, 'taches.json'), 'utf8')).theme; } catch { return ''; } }, ouvertures: () => { try { return +fs.readFileSync(path.join(donnees, 'ouverture.txt'), 'utf8'); } catch { return 0; } },
      joindre: theme => attendre(async () => { let p; try { p = await rejoindre(path.join(donnees, 'WebView2', 'EBWebView')); await p.voir(`document.readyState === 'complete' && (document.documentElement.dataset.ton || document.documentElement.dataset.theme) === '${theme}'`, theme, 3000); return p; } catch { p?.quitter(); return null; } }, 'la page en ' + theme, 60_000) }; // l'app est peut-être en train de remplacer la page
  };
  const message = "document.getElementById('info').hidden ? '' : document.getElementById('info').textContent";
  try {
    await Promise.all([
      (async () => { const a = preparer('figee', casse, 'station'); a.ouvrir(); await attendre(() => a.theme() === 'iris', 'une page figée repart seule', 90_000); const p = await a.joindre('iris'); await p.voir(`(${message}).includes('bloqué') && (${message}).includes('Iris')`, 'elle dit pourquoi'); await attendre(() => !a.ouvertures(), 'elle va bien', 30_000); p.quitter(); dire('une page qui se fige repart seule, sur un thème sobre'); })(),
      (async () => { const a = preparer('fermee', casse, 'station'); for (const n of [1, 2]) { const f = a.ouvrir(); await attendre(() => a.ouvertures() === n, 'ouverture ' + n, 30_000); await dormir(5000); couper(f.pid); await attendre(() => !programmes(a.d).length, 'fermée'); } assert.deepEqual([a.theme(), a.ouvertures()], ['station', 2], "l'essai a fermé l'app trop tard : elle s'était déjà débloquée"); a.ouvrir(); await attendre(() => a.theme() === 'iris', 'la troisième ouverture marche tout de suite', 15_000); (await a.joindre('iris')).quitter(); dire('fermée deux fois pendant le blocage, elle se rouvre débloquée'); })(),
      (async () => { const a = preparer('plantee', app, 'station'); a.ouvrir(); let p = await a.joindre('station'); p.envoyer('Page.crash').catch(() => {}); await dormir(4000); p.quitter(); p = await a.joindre('station'); assert.equal(await p.evaluer(message), ''); p.sain('après un plantage'); assert.match(fs.readFileSync(path.join(a.d, 'donnees', 'pannes.txt'), 'utf8'), /RenderProcessExited, raison \w+, code/, 'la raison du plantage est gardée'); p.quitter(); dire('une page qui plante revient, avec le même thème'); })(),
      (async () => { const a = preparer('muette', app, 'station'); a.ouvrir(); const p = await a.joindre('station'); await discrete(a.d, p); await dormir(4000); const moteur = () => programmes(a.d).find(x => x.nom.endsWith('moteur.exe'))?.id, avant = moteur(); suspendre(avant); await attendre(() => { const m = moteur(); return m && m !== avant; }, 'un moteur bloqué est relancé', 90_000); p.quitter(); const q = await a.joindre('station'); await q.voir(`(${message}) === ''`, 'la page retrouve le moteur'); q.quitter(); dire('un moteur bloqué est relancé'); })(),
      (async () => {
        const a = preparer('occupee', app, 'station'); fauxAgent(a.d);
        const fenetre = a.ouvrir(), p = await a.joindre('station'), fichier = path.join(a.d, 'au-travail');
        await p.voir(`fetch('/api/tache', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: '', geste: 'demarrer', valeur: { projet: 'Atelier', equipe: 'codex', texte: 'Travaille' } }) }).then(r => r.ok)`, 'un agent part', 20_000);
        await attendre(() => fs.existsSync(fichier), 'il travaille', 20_000); await dormir(3000); p.quitter();
        const agent = Number(fs.readFileSync(fichier, 'utf8'));
        const moteur = () => programmes(a.d).find(x => x.nom.endsWith('moteur.exe'))?.id, avant = moteur();
        assert.ok(avant && Number.isInteger(agent) && agent > 0, 'moteur et agent identifiés');
        const verifier = () => {
          assert.equal(fenetre.exitCode, null, "la fenêtre d’essai s’est fermée pendant la suspension");
          assert.equal(moteur(), avant, 'un moteur muet est relancé trop tôt : son agent est coupé');
          assert.doesNotThrow(() => process.kill(agent, 0), 'le même agent doit rester en vie');
        };
        verifier(); suspendre(avant); await dormir(75_000); verifier(); reprendre(avant);
        const q = await a.joindre('station');
        await q.voir("fetch('/api/agents').then(r => r.ok)", 'le moteur répond de nouveau', 20_000);
        q.quitter(); await dormir(5000); verifier(); dire("un moteur lent garde ses agents au travail");
      })(),
    ]);
  } finally { arreter(D); await dormir(500); fs.rmSync(D, { recursive: true, force: true, maxRetries: 20, retryDelay: 300 }); }
}
// Un agent Codex qui travaille sans fin, dans un projet ajouté à la main.
function fauxAgent(d) {
  const projet = path.join(d, 'Atelier'), reglages = path.join(d, 'donnees', 'taches.json'); fs.mkdirSync(projet); fs.mkdirSync(path.join(d, 'codex'), { recursive: true });
  fs.writeFileSync(reglages, JSON.stringify({ ...JSON.parse(fs.readFileSync(reglages, 'utf8')), ajoutes: [{ nom: 'Atelier', dossier: projet, t: Date.now() }] }));
  fs.writeFileSync(path.join(d, 'faux.mjs'), `import fs from 'node:fs'; import readline from 'node:readline'; const dire = o => console.log(JSON.stringify(o)); for await (const l of readline.createInterface({ input: process.stdin })) { const m = JSON.parse(l); if (m.id != null) dire({ id: m.id, result: m.method === 'thread/start' ? { thread: { id: 'essai-1' } } : {} }); if (m.method === 'turn/start') { dire({ method: 'turn/started', params: { threadId: 'essai-1', turn: { id: 'tour' } } }); fs.writeFileSync(${JSON.stringify(path.join(d, 'au-travail'))}, String(process.pid)); } }`);
}
const suspendre = id => geler(id, 'NtSuspendProcess'), reprendre = id => geler(id, 'NtResumeProcess');
const geler = (id, quoi) => execFileSync('powershell.exe', ['-NoProfile', '-Command', "Add-Type -Name N -Namespace E -MemberDefinition '[DllImport(\"ntdll.dll\")] public static extern int " + quoi + "(IntPtr h);'; [void][E.N]::" + quoi + "((Get-Process -Id $env:ESSAI).Handle)"], { env: { ...process.env, ESSAI: String(id) } });

// Aucune fenêtre d'essai à l'écran, ni devant ton travail, et la page dessine quand même : sinon l'essai ne vaudrait rien.
async function discrete(d, p) {
  const l = JSON.parse((await promisify(execFile)('powershell.exe', ['-NoProfile', '-Command', FENETRES], { env: { ...process.env, ESSAI: programmes(d).map(x => x.id).join(' ') } })).stdout); // sans bloquer les autres essais, qui comptent les secondes
  assert.ok(l.length, "la fenêtre d'essai est introuvable"); assert.deepEqual(l.filter(f => f.vue || f.devant), [], "une fenêtre d'essai gêne à l'écran"); assert.deepEqual(l.filter(f => f.activable), [], "Windows peut mettre une fenêtre d'essai au premier plan quand une autre se ferme");
  const images = await p.evaluer("new Promise(r => { let n = 0; const i = () => { n++; requestAnimationFrame(i); }; requestAnimationFrame(i); setTimeout(() => r(document.visibilityState === 'visible' ? n : 0), 2000); })"); assert.ok(images > 10, `hors de l'écran, la page ne dessine plus (${images} images en 2 s)`);
}
const FENETRES = `Add-Type -AssemblyName System.Windows.Forms, System.Drawing; Add-Type -ReferencedAssemblies System.Drawing -TypeDefinition 'using System; using System.Collections.Generic; using System.Runtime.InteropServices;
public static class F { delegate bool R(IntPtr h, IntPtr l); public struct C { public int G, H, D, B; } [DllImport("user32.dll")] static extern bool EnumWindows(R r, IntPtr l); [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h); [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr h, out C c); [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint p); [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow(); [DllImport("user32.dll")] static extern int GetWindowLong(IntPtr h, int n);
public static List<int[]> Toutes() { var l = new List<int[]>(); EnumWindows((h, x) => { C c; uint p; if (IsWindowVisible(h) && GetWindowRect(h, out c) && c.D > c.G && c.B > c.H) { GetWindowThreadProcessId(h, out p); l.Add(new[] { (int)p, c.G, c.H, c.D, c.B, h == GetForegroundWindow() ? 1 : 0, (GetWindowLong(h, -20) & 0x08000000) == 0 ? 1 : 0 }); } return true; }, IntPtr.Zero); return l; } }'
$e = [System.Windows.Forms.SystemInformation]::VirtualScreen; $ids = $env:ESSAI -split ' '; ConvertTo-Json @([F]::Toutes() | Where-Object { $ids -contains $_[0] } | ForEach-Object { @{ place = "$($_[1..4])"; vue = $e.IntersectsWith([System.Drawing.Rectangle]::FromLTRB($_[1], $_[2], $_[3], $_[4])); devant = $_[5] -eq 1; activable = $_[6] -eq 1 } })`;

// Les programmes lancés depuis ce dossier, et eux seuls. « doucement » demande à la fenêtre de se fermer, comme la croix.
const programmes = d => JSON.parse(execFileSync('powershell.exe', ['-NoProfile', '-Command', "ConvertTo-Json @(Get-Process | Where-Object { $_.Path -and $_.Path.StartsWith($env:ESSAI, 'OrdinalIgnoreCase') } | ForEach-Object { @{ id = $_.Id; nom = $_.Path } })"], { env: { ...process.env, ESSAI: d + path.sep }, encoding: 'utf8' }) || '[]');
const couper = id => execFileSync('taskkill.exe', ['/PID', String(id), '/T', '/F'], { stdio: 'ignore' }); // tout de suite, sans chercher ses programmes : un PC chargé y met des secondes
function arreter(d, doucement) { for (const p of programmes(d)) if (!doucement || p.nom.endsWith('Open Space.exe')) try { execFileSync('taskkill.exe', ['/PID', String(p.id), ...(doucement ? [] : ['/T', '/F'])], { stdio: 'ignore' }); } catch { /* déjà fermé */ } }

async function passer(D, ancienne, neuve, zip, bonne) {
  const app = path.join(D, 'app'), donnees = path.join(D, 'donnees'), vue = path.join(donnees, 'WebView2', 'EBWebView'), [avant, apres] = [versionDe(ancienne), versionDe(neuve)], corps = fs.readFileSync(zip);
  fs.cpSync(ancienne, app, { recursive: true }); const origine = new Map(fichiers(app).map(f => [f, empreinte(path.join(app, f))]));
  const site = http.createServer((q, r) => q.url === '/api' ? r.end(JSON.stringify({ tag_name: 'v' + apres, body: 'Essai', assets: [{ name: 'Open-Space.zip', size: corps.length, digest: 'sha256:' + empreinte(zip), browser_download_url: `http://127.0.0.1:${site.address().port}/zip` }] })) : r.end(corps));
  await new Promise(r => site.listen(0, '127.0.0.1', r));
  const env = { ...process.env, BUREAU_DONNEES: donnees, BUREAU_MAJ: `http://127.0.0.1:${site.address().port}/api`, CLAUDE_CONFIG_DIR: path.join(D, 'claude'), CODEX_HOME: path.join(D, 'codex'), BUREAU_ANTIGRAVITY: path.join(D, 'antigravity'), BUREAU_DISCRET: '1', WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: '--remote-debugging-port=0 --mute-audio' }; delete env.BUREAU_MOTEUR;
  const etat = p => p.evaluer("fetch('/api/agents').then(r => r.json())"), geste = (p, g, valeur) => p.evaluer(`fetch('/api/tache', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: '', geste: ${JSON.stringify(g)}, valeur: ${JSON.stringify(valeur)} }) }).then(r => r.status)`);
  const joindre = async quoi => { const p = await rejoindre(vue, 60_000); await p.voir("document.readyState === 'complete' && location.hostname === 'localhost' && !!document.getElementById('info')?.hidden && document.documentElement.dataset.theme", quoi, 30_000); return p; };
  const gardes = r => ({ theme: r.theme, notif: r.notif, son: r.son, chat: r.chat, accueil: r.accueil, file: r.file.map(x => x.texte) });
  try {
    spawn(path.join(app, 'Open Space.exe'), [], { cwd: app, env, stdio: 'ignore' }); let p = await joindre(`la ${avant} s'ouvre`);
    await p.cliquer('#b-x');
    // L'ancienne app joue la préécoute même hors écran. « Aucun » diffère du réglage initial « Windows ».
    for (const [g, v] of [['theme', 'station'], ['son', 'aucun'], ['chat', 'noir'], ['noter', { texte: 'une tâche gardée', projet: '', equipe: 'claude' }], ['majVerifier']]) assert.equal(await geste(p, g, v), 200, g);
    await attendre(async () => (await etat(p)).maj.etat === 'prete', `la ${avant} télécharge la ${apres}`, 90_000); const choix = gardes(await etat(p)); assert.deepEqual([choix.theme, choix.son, choix.file], ['station', 'aucun', ['une tâche gardée']]);
    await p.cliquer('#maj'); await p.voir("document.getElementById('nouveautes').open", 'les nouveautés');
    await p.cliquer('#n-redemarrer');
    await attendre(() => fs.existsSync(path.join(donnees, 'maj', bonne ? 'prete.txt' : 'echec.txt')) !== bonne, `la ${apres} ${bonne ? 'se pose' : 'est refusée'}`, 120_000);
    p = await joindre(`la ${bonne ? apres : avant} s'ouvre après la mise à jour`); const r = await etat(p);
    assert.deepEqual([r.maj.version, r.maj.etat], bonne ? [apres, ''] : [avant, 'echec']); assert.deepEqual(gardes(r), choix, 'les réglages et les tâches gardées'); p.sain("la page après la mise à jour"); if (bonne) await discrete(D, p);
    await attendre(() => !fs.existsSync(path.join(app, '.maj')), "l'ancienne version est rangée", 30_000);
    if (bonne) for (const f of fichiers(neuve)) assert.equal(empreinte(path.join(app, f)), empreinte(path.join(neuve, f)), f); else assert.deepEqual(new Map(fichiers(app).map(f => [f, empreinte(path.join(app, f))])), origine, "l'ancienne version revient entière");
    p.quitter(); arreter(D, true); await attendre(() => !programmes(D).length, "l'app se ferme", 20_000);
  } catch (e) { // où elle en était, pour comprendre sans tout relancer
    const voir = d => { try { return fs.readdirSync(d).join(', '); } catch { return 'absent'; } }; e.message += `\nmaj : ${voir(path.join(donnees, 'maj'))}\n.maj : ${voir(path.join(app, '.maj'))}\nouverts : ${programmes(D).map(p => path.relative(D, p.nom)).join(', ')}`; throw e;
  } finally { arreter(D); site.close(); site.closeAllConnections(); }
}

if (process.argv[1] === import.meta.filename) { if (process.argv[3]) await essayerPassage(path.resolve(process.argv[2]), path.resolve(process.argv[3])); else await essayerSecours(path.resolve(process.argv[2])); }
