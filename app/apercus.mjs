// Refait les aperçus de l'accueil dans la vraie page de démo, sans fenêtre ni son.
// Tous les thèmes, ou ceux qu'on nomme : node app/apercus.mjs iris nacre
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as dormir } from 'node:timers/promises';
import { MOTEUR } from '../tests/lancer.mjs';
import { ouvrirEdge } from '../tests/navigateur.mjs';

const racine = path.join(import.meta.dirname, '..'), tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'apercus-')), sortie = path.join(racine, 'apercus');
const env = { ...process.env, BUREAU_APP: '1', BUREAU_DISCRET: '1', BUREAU_DONNEES: path.join(tmp, 'donnees') };
for (const cle of ['BUREAU_ANTIGRAVITY', 'CLAUDE_CONFIG_DIR', 'CODEX_HOME', 'GEMINI_CLI_HOME', 'LOCALAPPDATA', 'APPDATA', 'USERPROFILE']) env[cle] = path.join(tmp, cle);
delete env.BUREAU_CLE;
const moteur = spawn(...MOTEUR, { cwd: racine, windowsHide: true, env, stdio: ['pipe', 'pipe', 'inherit'] });
let page;
try {
  const port = await new Promise((oui, non) => {
    let r = '';
    moteur.stdout.setEncoding('utf8').on('data', d => { const m = (r += d).match(/^PORT (\d+)/m); if (m) oui(m[1]); });
    moteur.on('error', non);
    moteur.on('exit', () => non(new Error("Le moteur s'est arrêté")));
  });
  const url = `http://localhost:${port}/`;
  page = await ouvrirEdge(path.join(tmp, 'edge'));
  // Les vignettes dans les réglages fermés n'existent pas encore lors de la première capture.
  await page.envoyer('Network.setBlockedURLs', { urls: [url + 'apercus/*.png'] });
  await page.aller(url + '?demo=calme');
  const themes = await page.evaluer(`[...document.querySelectorAll('#b-themes [data-theme-choix]')].map(b => b.dataset.themeChoix)`);
  page.sain('Accueil');
  if (!themes.length) throw new Error("Aucun thème à l'accueil.");
  const demandes = new Set(process.argv.slice(2));
  for (const nom of demandes) if (!themes.includes(nom)) throw new Error('Thème inconnu : ' + nom);
  fs.mkdirSync(sortie, { recursive: true });
  for (const theme of themes) {
    if (demandes.size && !demandes.has(theme)) continue;
    if (!/^[a-z-]+$/.test(theme)) throw new Error('Nom de thème incorrect : ' + theme);
    const serieux = await page.evaluer(`modeDe('${theme}') === 'serieux'`), hauteur = serieux ? 640 : 600;
    await page.envoyer('Emulation.setDeviceMetricsOverride', { width: 1440, height: hauteur * 1.5, deviceScaleFactor: 2 / 3, mobile: false });
    await page.aller(`${url}?demo=${serieux ? 'charge&choix' : 'groupe&replie'}&theme=${theme}&heure=${serieux ? 13 : 22}`);
    await page.voir(`(document.documentElement.dataset.ton || document.documentElement.dataset.theme) === '${theme}'`, theme);
    await page.voir(serieux ? "document.querySelector('#ir-focus .act')?.offsetWidth && document.querySelector('#ir-entete canvas')?.width > 300" : "persos.get('demo0')?.auBureau", theme + ' dessiné');
    await page.evaluer('document.fonts.ready.then(() => true)');
    await dormir(800); // laisser finir la transition d'ouverture
    const png = Buffer.from((await page.envoyer('Page.captureScreenshot', { format: 'png' })).data, 'base64');
    page.sain(theme);
    if (png.toString('ascii', 1, 4) !== 'PNG' || png.readUInt32BE(16) !== 960 || png.readUInt32BE(20) !== hauteur) throw new Error('Capture incorrecte : ' + theme);
    fs.writeFileSync(path.join(sortie, theme + '.png'), png);
    console.log(theme, `960 × ${hauteur}`, Math.round(png.length / 1024) + ' Ko');
  }
} finally {
  moteur.kill();
  await page?.fermer();
}
