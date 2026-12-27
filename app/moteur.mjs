// Fabrique le moteur en Rust pour l'app, avec ses licences, dans app/bin/fabrique. Appelé par construire.cmd ; OpenSpace.csproj l'ajoute à l'app.
import { execFileSync } from 'node:child_process'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
const racine = path.join(import.meta.dirname, '..'), rust = path.join(racine, 'moteur'), sortie = path.join(import.meta.dirname, 'bin', 'fabrique'), cible = path.join(rust, 'target', 'app');
const bin = path.join(process.env.CARGO_HOME || path.join(os.homedir(), '.cargo'), 'bin'), env = { ...process.env, PATH: `${process.env.PATH};${bin}` };
// Rien à installer sur le PC (crt-static), et aucun chemin d'ici dans le programme : Rust y écrit sinon l'endroit de chaque fichier.
env.CARGO_ENCODED_RUSTFLAGS = ['-Ctarget-feature=+crt-static', `--remap-path-prefix=${os.homedir()}=~`, `--remap-path-prefix=${racine}=.`].join('\x1f');
const lire = (...a) => execFileSync(a[0], a.slice(1), { cwd: rust, env, encoding: 'utf8', maxBuffer: 1e8 }), ecrire = (f, t) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, t); };
execFileSync('cargo', ['build', '--release', '--locked', '-p', 'moteur', '--target-dir', cible], { cwd: rust, env, stdio: 'inherit' });

const programme = fs.readFileSync(path.join(cible, 'release', 'moteur.exe')), texte = programme.toString('latin1').toLowerCase();
for (const [mot, quoi] of [[os.homedir(), 'le dossier de ton compte'], [os.homedir().replaceAll('\\', '/'), 'le dossier de ton compte'], ['vcruntime140', 'une bibliothèque absente de certains PC']]) if (texte.includes(Buffer.from(mot.toLowerCase()).toString('latin1'))) throw new Error(`moteur.exe contient ${quoi} : ${mot}`);
fs.rmSync(sortie, { recursive: true, force: true }); ecrire(path.join(sortie, 'moteur', 'moteur.exe'), programme);
// La 1.0.0 refuse une mise à jour sans ces deux fichiers (maj.mjs). Vides, ils prennent aussi la place des anciens, devenus inutiles.
ecrire(path.join(sortie, 'moteur', 'node.exe'), ''); ecrire(path.join(sortie, 'moteur', 'serveur.mjs'), "// Le moteur est maintenant moteur.exe. Ce fichier reste pour la mise à jour depuis la 1.0.0.\n");

// Les bibliothèques prises dans le programme, sans celles des essais ni de la fabrication
const m = JSON.parse(lire('cargo', 'metadata', '--format-version', '1', '--locked', '--filter-platform', 'x86_64-pc-windows-msvc')), noeuds = new Map(m.resolve.nodes.map(n => [n.id, n])), vus = new Set();
(function suivre(id) { if (vus.has(id)) return; vus.add(id); for (const d of noeuds.get(id).deps) if (d.dep_kinds.some(k => k.kind === null)) suivre(d.pkg); })(m.packages.find(p => p.name === 'moteur').id);
const sans = [], trait = '\n' + '='.repeat(80) + '\n', parties = m.packages.filter(p => vus.has(p.id) && p.source).sort((a, b) => a.name < b.name ? -1 : 1).map(p => {
  const d = path.dirname(p.manifest_path), l = fs.readdirSync(d).filter(f => /^(licen[cs]e|copying|copyright|notice|unlicense)/i.test(f) && fs.statSync(path.join(d, f)).isFile()); if (!l.length) sans.push(p);
  return `${p.name} ${p.version} · ${p.license}\n${p.repository || ''}\n${p.authors.join(', ')}\n\n` + l.map(f => fs.readFileSync(path.join(d, f), 'utf8').trim()).join('\n\n');
});
const inconnues = sans.filter(p => !/\b(MIT|Apache-2\.0)\b/.test(p.license)); if (inconnues.length) throw new Error('licence à ajouter à la main : ' + inconnues.map(p => p.name).join(', '));
if (sans.length) parties.push(`Texte de la licence MIT, pour ${sans.map(p => p.name).join(', ')}, qui ne la joignent pas\n\n` + fs.readFileSync(path.join(racine, 'LICENSE'), 'utf8').split(/\r?\n/).filter(l => !/^(MIT License|Copyright)/.test(l)).join('\n').trim());
ecrire(path.join(sortie, 'licences', 'Moteur - bibliotheques Rust.txt'), 'Bibliothèques Rust contenues dans moteur.exe. SQLite, pris par libsqlite3-sys, est dans le domaine public.\n' + trait + parties.join('\n' + trait) + '\n');
fs.copyFileSync(path.join(lire('rustc', '--print', 'sysroot').trim(), 'share', 'doc', 'rust', 'COPYRIGHT-library.html'), path.join(sortie, 'licences', 'Rust.html'));
console.log(`Moteur prêt : ${(programme.length / 1e6).toFixed(1)} Mo, ${parties.length - !!sans.length} bibliothèques${sans.length ? `, dont sans texte joint : ${sans.map(p => `${p.name} (${p.license})`).join(', ')}` : ''}`);
