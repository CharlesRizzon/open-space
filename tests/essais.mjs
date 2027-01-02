// Depuis la racine : node tests/essais.mjs dev sons | node tests/essais.mjs fusion sons
// La publication lance toujours tous les fichiers .test.mjs, indépendamment de ce choix.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const racine = path.dirname(import.meta.dirname);
const suites = fs.readdirSync(import.meta.dirname).filter(f => f.endsWith('.test.mjs')).map(f => f.split('.')[0]);
const fichier = nom => `tests/${nom}.test.mjs`;
const raccourcis = new Map([
  ['interface', ['navigateur', 'chaque rubrique des réglages']],
  ['apparence', ['navigateur', 'Apparence :']],
  ['notifications', ['moteur', 'une fin et une question']],
]);
const essentiels = ['page', 'sons', 'essais', 'acces', 'interface'];

export function commandes(niveau, cibles) {
  if (!['dev', 'fusion'].includes(niveau) || (niveau === 'dev' && !cibles.length))
    throw new Error('Précise le niveau et les essais, par exemple « node tests/essais.mjs dev sons » ou « node tests/essais.mjs fusion ».');
  const choix = new Set(niveau === 'fusion' ? [...essentiels, ...cibles] : cibles);
  for (const nom of choix) if (!suites.includes(nom) && !raccourcis.has(nom) && !['app', 'rust'].includes(nom))
    throw new Error(`Essai inconnu « ${nom} ». Choisis parmi ${[...suites, ...raccourcis.keys(), 'app', 'rust'].join(', ')}.`);

  const faire = [], complets = suites.filter(n => choix.has(n)), filtres = new Map();
  for (const [nom, [suite, debut]] of raccourcis) {
    if (!choix.has(nom) || choix.has(suite)) continue;
    const source = fs.readFileSync(path.join(racine, fichier(suite)), 'utf8');
    if (!source.includes(`test('${debut}`)) throw new Error(`Le raccourci « ${nom} » ne trouve plus son essai dans ${suite}.`);
    if (!filtres.has(suite)) filtres.set(suite, []);
    filtres.get(suite).push('--test-name-pattern=^' + debut);
  }
  if (choix.has('app')) faire.push(['dotnet', 'build', 'app/OpenSpace.csproj', '-c', 'Release']);
  if (choix.has('rust')) faire.push(['cargo', 'test', '--locked', '--workspace', '--manifest-path', 'moteur/Cargo.toml']);
  if (filtres.size || complets.some(n => !['page', 'sons', 'ressources', 'essais', 'poids'].includes(n)))
    faire.push(['cargo', 'build', '--locked', '--release', '--manifest-path', 'moteur/Cargo.toml']);
  if (complets.length) faire.push([process.execPath, '--test', ...complets.map(fichier)]);
  for (const [nom, motifs] of filtres) faire.push([process.execPath, '--test', ...motifs, fichier(nom)]);
  return faire;
}

if (process.argv[1] === import.meta.filename) {
  process.env.PATH += path.delimiter + path.join(process.env.CARGO_HOME || path.join(os.homedir(), '.cargo'), 'bin');
  // Le moteur local sert les fichiers de cette branche.
  delete process.env.BUREAU_MOTEUR;
  try {
    for (const [programme, ...args] of commandes(process.argv[2], process.argv.slice(3))) {
      console.log('›', path.basename(programme), ...args);
      execFileSync(programme, args, { cwd: racine, windowsHide: true, stdio: 'inherit' });
    }
  } catch (e) { console.error(e.message); process.exitCode = e.status || 1; }
}
