// Fabrique une copie de l'app depuis ta branche, à faire essayer à côté de l'app installée : node app/essayer.mjs suivi
// Rien ne s'ouvre ici. Le script affiche la commande à donner. Relancé après une correction, il met à jour la même copie et garde ses réglages.
import { execFileSync } from 'node:child_process'; import fs from 'node:fs'; import path from 'node:path';
const racine = path.join(import.meta.dirname, '..'), copie = path.join(racine, 'Open Space'), programme = path.join(copie, 'Open Space.exe'), reglages = path.join(copie, 'essai-reglages');
const arreter = m => { console.error('ARRÊT : ' + m); process.exit(1); }, sujet = process.argv.slice(2).join(' ').trim();
if (!/^[\p{L}\p{N} -]{1,40}$/u.test(sujet)) arreter('donne un nom court à ce que tu fais essayer, par exemple « node app/essayer.mjs suivi ».');
if (!fs.statSync(path.join(racine, '.git')).isFile()) arreter('à lancer depuis le dossier de ta branche, dans .claude/worktrees/. Le dossier principal sert à publier.');
if (fs.existsSync(programme)) try { fs.closeSync(fs.openSync(programme, 'r+')); } catch { arreter("la copie est encore ouverte. Demande qu'on la ferme, puis relance."); } // Windows retient un programme ouvert

const faire = (p, ...a) => { try { execFileSync(p, a, { cwd: import.meta.dirname, windowsHide: true, stdio: 'inherit' }); } catch { arreter('la fabrication a échoué, voir au-dessus.'); } };
faire(process.execPath, 'moteur.mjs'); faire('dotnet', 'publish', 'OpenSpace.csproj', '-c', 'Release', '-o', copie);

// Ses réglages sont à part, sans accueil ni notifications. BUREAU_SUIVI lui laisse lire les versions des projets, sans pouvoir agir dessus. BUREAU_DISCRET est vidé : c'est la seule copie d'essai qui se montre, quand on la lance.
fs.mkdirSync(reglages, { recursive: true }); const f = path.join(reglages, 'taches.json');
if (!fs.existsSync(f)) fs.writeFileSync(f, JSON.stringify({ accueilVu: true, notif: false, theme: 'geek' }));
for (const x of fs.readdirSync(copie)) if (/^Essayer .*\.cmd$/.test(x)) fs.rmSync(path.join(copie, x));
const lanceur = path.join(copie, `Essayer ${sujet}.cmd`); fs.writeFileSync(lanceur, ['@echo off', 'set "BUREAU_DISCRET="', 'set "BUREAU_DONNEES=%~dp0essai-reglages"', 'set "BUREAU_SUIVI=1"', 'start "" "%~dp0Open Space.exe"', ''].join('\r\n'));
console.log(`\nLa copie est prête. À donner telle quelle :\n\n& "${lanceur}"\n`);
