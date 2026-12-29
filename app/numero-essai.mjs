// Pour la fabrication à blanc sur GitHub : publier.mjs refuse un numéro déjà publié, alors un commit jetable ajoute la version suivante en haut de NOUVEAUTES.md.
import { execFileSync } from 'node:child_process'; import fs from 'node:fs'; import path from 'node:path';
if (!process.env.GITHUB_ACTIONS) { console.error('ARRÊT : seulement sur GitHub. Ici, ce commit resterait dans ta branche.'); process.exit(1); }
const racine = path.join(import.meta.dirname, '..'), f = path.join(racine, 'NOUVEAUTES.md'), texte = fs.readFileSync(f, 'utf8'), [, a, b, c] = texte.match(/^## (\d+)\.(\d+)\.(\d+)/m), version = `${a}.${b}.${+c + 1}`;
fs.writeFileSync(f, texte.replace(/^(?=## \d)/m, `## ${version} · essai\n\n- Fabrication à blanc.\n\n`));
execFileSync('git', ['-c', 'user.name=Essai', '-c', 'user.email=essai@example.test', 'commit', '-q', '-m', `Essai à blanc ${version}`, '--', 'NOUVEAUTES.md'], { cwd: racine, stdio: 'inherit' });
console.log(`Numéro d'essai : ${version}`);
