// Refait les aperçus des thèmes montrés à l'accueil : la vraie page, en démo, photographiée par Edge sans fenêtre. À relancer quand un thème change.
import { execFileSync, spawn } from 'node:child_process'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { MOTEUR } from '../tests/lancer.mjs';
const racine = path.join(import.meta.dirname, '..'), tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'apercus-')), sortie = path.join(racine, 'apercus'); fs.mkdirSync(sortie, { recursive: true });
const moteur = spawn(...MOTEUR, { cwd: racine, env: { ...process.env, BUREAU_APP: '1', BUREAU_DONNEES: path.join(tmp, 'donnees'), CLAUDE_CONFIG_DIR: path.join(tmp, 'claude'), CODEX_HOME: path.join(tmp, 'codex') }, stdio: ['pipe', 'pipe', 'inherit'] });
try {
  const port = await new Promise((oui, non) => { let r = ''; moteur.stdout.setEncoding('utf8').on('data', d => { const m = (r += d).match(/^PORT (\d+)/m); if (m) oui(m[1]); }); moteur.on('exit', () => non(new Error('Le moteur s\'est arrêté'))); });
  for (const [theme, heure] of Object.entries({ geek: 22, office: 13, taverne: 13, station: 14, jardin: 13, ile: 13, usine: 14, light: 13, dark: 13 })) {
    execFileSync('C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', ['--headless=new', `--user-data-dir=${path.join(tmp, 'edge')}`, '--hide-scrollbars', ...(theme === 'taverne' ? ['--window-size=1440,900', '--force-device-scale-factor=0.4445'] : ['--window-size=960,600', '--force-device-scale-factor=0.6667']), '--virtual-time-budget=12000', `--screenshot=${path.join(sortie, theme + '.png')}`, `http://localhost:${port}/?demo=${/light|dark/.test(theme) ? 'neufs' : 'groupe'}&replie&theme=${theme}&heure=${heure}`], { stdio: 'ignore' });
    console.log(theme, Math.round(fs.statSync(path.join(sortie, theme + '.png')).size / 1024) + ' Ko');
  }
} finally { moteur.kill(); }
