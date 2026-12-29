// Publie une version : « node app/publier.mjs » fabrique et vérifie tout sans rien envoyer, « node app/publier.mjs --publier » l'envoie ensuite sur GitHub.
// Si le même contenu vient d'être vérifié, « --publier » envoie ce fichier tout de suite (preuve.mjs). Sinon il vérifie tout d'abord.
// Part du dernier commit, dans un dossier à part : ce qui n'est pas commité n'est pas publié. Le numéro et les notes viennent de NOUVEAUTES.md.
import { execFileSync, spawn } from 'node:child_process'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { essayerPassage, essayerSecours } from './passage.mjs'; import { garder, oublier, retrouver } from './preuve.mjs';
process.env.PATH += ';' + path.join(process.env.CARGO_HOME || path.join(os.homedir(), '.cargo'), 'bin'); // Rust n'y est pas toujours
const racine = path.join(import.meta.dirname, '..'), envoyer = process.argv.includes('--publier'), aPart = process.argv.includes('--essais-a-part'), dire = t => console.log('\n' + t), arreter = t => { console.error('\nARRÊT : ' + t); process.exit(1); };
const lire = (...a) => execFileSync(a[0], a.slice(1), { cwd: racine, encoding: 'utf8' }).trim(), faire = (cwd, ...a) => execFileSync(a[0], a.slice(1), { cwd, stdio: 'inherit' });

// « ## 1.2.0 · 27 décembre 2026 », puis le texte : la plus récente en haut. Le moteur les lit pareil (moteur/reseau/src/maj.rs).
function lireNotes(texte) {
  return String(texte).replace(/\r/g, '').split(/^(?=## \d+\.\d+\.\d+)/m).map(b => b.match(/^## (\d+\.\d+\.\d+)(?: · (.+))?\n([\s\S]*)$/)).filter(Boolean).map(([, version, date = '', t]) => ({ version, date, texte: t.trim() }));
}
if (aPart && (envoyer || !process.env.GITHUB_ACTIONS)) arreter('« --essais-a-part » ne sert que sur GitHub, où fabrication.yml lance les mêmes essais sur d\'autres machines.');
const commit = lire('git', 'rev-parse', 'HEAD'), [note] = lireNotes(lire('git', 'show', 'HEAD:NOUVEAUTES.md')); if (!note?.texte) arreter('NOUVEAUTES.md, dans le dernier commit, ne commence pas par une version et ses notes.');
const etiquette = 'v' + note.version; if (lire('git', 'ls-remote', '--tags', 'origin', 'refs/tags/' + etiquette)) arreter(`la version ${note.version} est déjà publiée. Ajoute la suivante en haut de NOUVEAUTES.md.`);
if (envoyer && lire('git', 'ls-remote', 'origin', 'refs/heads/main').split(/\s/)[0] !== commit) arreter("le dernier commit d'ici n'est pas celui de main sur GitHub. Envoie-le d'abord.");
if (lire('git', 'status', '--porcelain')) dire('Attention : des changements ne sont pas commités. Ils ne seront pas dans cette version.');

// Commune à toutes les copies de travail : une version vérifiée sur sa branche se publie depuis main, une fois fusionnée sans autre changement.
const verifiee = path.join(lire('git', 'rev-parse', '--path-format=absolute', '--git-common-dir'), 'version-verifiee'), derniere = lire('gh', 'release', 'view', '--json', 'tagName', '--jq', '.tagName'), vu = { arbre: lire('git', 'rev-parse', 'HEAD^{tree}'), depuis: derniere };
function envoyerVersion(fichier) {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'publier-notes-')), notes = path.join(d, 'notes.md');
  try { fs.writeFileSync(notes, note.texte); faire(racine, 'gh', 'release', 'create', etiquette, fichier, '--target', commit, '--title', `Open Space ${note.version}`, '--notes-file', notes); } finally { fs.rmSync(d, { recursive: true, force: true }); }
  dire('Publiée. Les apps ouvertes la prendront dans les quatre heures.');
}
const pret = envoyer && retrouver(verifiee, vu);
if (pret) { dire(`La ${note.version} a déjà tout réussi, avec ce contenu exact : envoi du fichier vérifié.`); try { envoyerVersion(pret); } catch (e) { arreter(e.message); } process.exit(0); }
if (!aPart) oublier(verifiee);

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'publier-')), source = path.join(tmp, 'source'), zip = path.join(racine, 'app', 'bin', 'Open-Space.zip'); let moteur;
try {
  lire('git', 'worktree', 'add', '--detach', source, commit);
  if (!aPart) { dire('Essais des règles'); faire(source, 'cargo', 'test', '--locked', '--workspace', '--manifest-path', path.join('moteur', 'Cargo.toml')); }
  dire(`Fabrication de la version ${note.version}`); faire(source, 'cmd.exe', '/d', '/c', path.join('app', 'construire.cmd')); const app = path.join(source, 'Open Space');
  const vraie = lire('powershell.exe', '-NoProfile', '-Command', `(Get-Item -LiteralPath '${path.join(app, 'Open Space.exe').replaceAll("'", "''")}').VersionInfo.FileVersion`); if (vraie !== note.version + '.0') throw new Error(`l'app porte la version ${vraie}`);
  for (const l of ['Open Space', 'Moteur - bibliotheques Rust', 'WebView2', 'WebView2 - composants', 'Microsoft.NETCore.App', 'Microsoft.NETCore.App - composants', 'Microsoft.WindowsDesktop.App']) if (!fs.existsSync(path.join(app, 'licences', l + '.txt'))) throw new Error(`la licence « ${l} » manque dans l'app`);
  for (const f of ['moteur.exe', 'node.exe', 'serveur.mjs']) if (!fs.existsSync(path.join(app, 'moteur', f))) throw new Error(`« moteur/${f} » manque : sans lui, une app installée refuserait la mise à jour`);
  if (!aPart) { dire('Essais du moteur fabriqué, et de la page'); process.env.BUREAU_MOTEUR = path.join(app, 'moteur', 'moteur.exe'); faire(source, process.execPath, '--test', '--test-timeout=600000', 'tests/'); }
  // Le moteur fabriqué démarre et sert toute la page : un fichier oublié dans OpenSpace.csproj se voit ici.
  const env = { ...process.env, BUREAU_APP: '1', BUREAU_DONNEES: path.join(tmp, 'donnees'), CLAUDE_CONFIG_DIR: path.join(tmp, 'claude'), CODEX_HOME: path.join(tmp, 'codex') };
  moteur = spawn(path.join(app, 'moteur', 'moteur.exe'), [], { cwd: path.join(app, 'moteur'), env, stdio: ['pipe', 'pipe', 'inherit'] });
  const port = await new Promise((oui, non) => { let r = ''; moteur.stdout.setEncoding('utf8').on('data', d => { const m = (r += d).match(/^PORT (\d+)/m); if (m) oui(m[1]); }); moteur.on('exit', () => non(new Error("le moteur fabriqué s'est arrêté"))); });
  const u = x => fetch(`http://localhost:${port}${x}`), page = await (await u('/')).text(); for (const [, f] of page.matchAll(/(?:src|href)="(\/[^"]+)"/g)) { const r = await u(f); if (!r.ok) throw new Error(`${f} manque dans l'app (${r.status})`); }
  if ((await (await u('/api/nouveautes')).json()).version !== note.version) throw new Error('les notes manquent dans l\'app'); moteur.kill(); moteur = null;
  fs.mkdirSync(path.dirname(zip), { recursive: true }); fs.rmSync(zip, { force: true }); faire(source, path.join(process.env.SystemRoot, 'System32', 'tar.exe'), '-a', '-cf', zip, 'Open Space');
  // La mise à jour telle que chacun la vivra, depuis la version que GitHub donne aujourd'hui. Sans elle, rien ne part.
  dire(`Essai de la mise à jour depuis ${derniere} : une fenêtre de l'ancienne version peut s'ouvrir, laisse-la faire`);
  const avant = path.join(tmp, 'avant'); lire('gh', 'release', 'download', derniere, '--pattern', 'Open-Space.zip', '--dir', avant); lire(path.join(process.env.SystemRoot, 'System32', 'tar.exe'), '-xf', path.join(avant, 'Open-Space.zip'), '-C', avant);
  await essayerPassage(path.join(avant, 'Open Space'), zip); dire("Essai des pannes : l'app doit se débloquer seule"); await essayerSecours(app);
  if (!aPart) garder(verifiee, zip, vu);
  dire(`Prête : ${zip} (${Math.round(fs.statSync(zip).size / 1e6)} Mo)`);
  if (envoyer) envoyerVersion(zip);
  else dire('Rien n\'a été envoyé. « node app/publier.mjs --publier » la publie, sans refaire les essais si rien ne change d\'ici demain.');
} catch (e) { console.error('\nARRÊT : ' + e.message); process.exitCode = 1; }
finally { moteur?.kill(); try { lire('git', 'worktree', 'remove', '--force', source); } catch { lire('git', 'worktree', 'prune'); } fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 }); }
