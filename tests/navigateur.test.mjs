// La vraie page, dans un vrai navigateur, avec le vrai moteur : chaque thème s'affiche, et chaque vue et chaque fenêtre s'ouvrent à la souris.
// Une nouvelle vue, fenêtre ou rubrique s'ajoute ici : c'est ce qui empêche une version de la rendre inaccessible.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { setTimeout as dormir } from 'node:timers/promises';
import { MOTEUR } from './lancer.mjs';
import { attendre, ouvrirEdge } from './navigateur.mjs';

const D = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'open-space-navigateur-'))), ici = path.join(import.meta.dirname, '..'), html = fs.readFileSync(path.join(ici, 'index.html'), 'utf8');
const THEMES = [...new Set([...html.matchAll(/data-theme-choix="?([a-z]+)/g)].map(m => m[1]))].concat('jeu');
let moteur, port, p;
test.before(async () => {
  moteur = spawn(...MOTEUR, { cwd: ici, env: { ...process.env, BUREAU_APP: '1', BUREAU_DONNEES: path.join(D, 'donnees'), CLAUDE_CONFIG_DIR: path.join(D, 'claude'), CODEX_HOME: path.join(D, 'codex'), BUREAU_ANTIGRAVITY: path.join(D, 'antigravity') }, stdio: ['pipe', 'pipe', 'inherit'] });
  let r = ''; moteur.stdout.setEncoding('utf8').on('data', d => { port ||= (r += d).match(/^PORT (\d+)/m)?.[1]; }); await attendre(() => port, 'le moteur ne démarre pas');
  p = await ouvrirEdge(path.join(D, 'edge'));
});
test.after(async () => { await p?.fermer(); moteur?.kill(); await dormir(500); fs.rmSync(D, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 }); });

const ouverte = id => `document.getElementById('${id}').open`, fermee = id => `!document.getElementById('${id}').open`;
// Une erreur pendant un relevé n'arrive pas jusqu'à la console : la page dit seulement qu'elle a perdu la connexion.
const habille = t => /^(light|dark)$/.test(t) ? `document.documentElement.dataset.ton === '${t}'` : `document.documentElement.dataset.theme === '${t}'`;
const bien = async ou => { p.sain(ou); assert.equal(await p.evaluer(`document.getElementById('info').hidden ? '' : document.getElementById('info').textContent`), '', ou); };
async function visiter(theme) {
  await p.aller(`http://localhost:${port}/?demo&theme=${theme}`);
  await p.voir(`${habille(theme)} && !!document.querySelector('#listes li')`, `${theme} : la liste des agents`);
  if (!/^(light|dark)$/.test(theme)) await p.voir(`(() => { const c = document.getElementById('${theme === 'jeu' ? 'j-carte' : 'jeu'}'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data, vues = new Set(); for (let i = 0; i < d.length; i += 4 * 997) vues.add(d[i] << 16 | d[i + 1] << 8 | d[i + 2]); return vues.size > 20; })()`, `${theme} : la pièce est dessinée`);
  await bien(theme);
}

test('chaque thème affiche ses agents, ouvre ses vues et ses fenêtres', { timeout: 240_000 }, async t => {
  assert.ok(THEMES.length >= 10, THEMES.join()); t.after(() => p.envoyer('Emulation.clearDeviceMetricsOverride'));
  for (const [taille, width, height] of [['', 1500, 820], [' en petit', 744, 512]]) for (const theme of THEMES) await t.test(theme + taille, async () => { // la plus petite fenêtre permise par l'app (MinimumSize, dans Programme.cs)
    await p.envoyer('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false }); await visiter(theme);
    for (const v of ['avancement', 'semaine', 'memoire']) { await p.cliquer('#ouvrir-' + v); await p.voir(`!document.getElementById('${v}').hidden && document.getElementById('${v}').innerText.trim().length > 20`, `${theme} : ${v}`); await bien(`${theme} : ${v}`); }
    await p.cliquer('#ouvrir-bureau');
    await p.cliquer('#nouvelle'); await p.voir(ouverte('lanceur'), 'Nouvelle tâche'); await p.cliquer('#l-fermer'); await p.voir(fermee('lanceur'), 'Nouvelle tâche se ferme');
    await p.cliquer('#regler'); await p.voir(ouverte('reglages'), 'Réglages'); await p.cliquer('#g-fermer'); await p.voir(fermee('reglages'), 'Réglages se ferme');
    await dormir(200); await bien(theme + ' : fenêtres');
  });
});

test('chaque rubrique des réglages, les nouveautés, la recherche et la fenêtre d\'un agent', { timeout: 60_000 }, async () => {
  await visiter('geek');
  await p.cliquer('#regler');
  for (const [, id, vue] of html.matchAll(/id="(g-o-[a-z]+)" aria-controls="([a-z-]+)"/g)) { await p.cliquer('#' + id); await p.voir(`document.getElementById('${vue}').checkVisibility() && document.getElementById('${vue}').innerText.trim().length > 20`, id); await bien(id); }
  await p.cliquer('#g-nouveautes'); await p.voir(`${ouverte('nouveautes')} && document.getElementById('n-corps').innerText.length > 20`, 'Nouveautés'); await p.cliquer('#n-fermer'); await p.voir(fermee('nouveautes'), 'Nouveautés se ferme');
  await p.touche('k', 'KeyK', 2); await p.voir(ouverte('recherche'), 'Ctrl + K'); await p.envoyer('Input.insertText', { text: 'menu' }); await p.voir(`document.getElementById('recherche').innerText.includes('Écran de pause')`, 'un résultat'); await p.cliquer('#r-fermer');
  await p.cliquer('#listes [data-geste="repondre"]'); await p.voir(`${ouverte('lire')} && document.getElementById('i-corps').innerText.trim().length > 0`, "la fenêtre d'un agent"); await p.cliquer('#i-fermer'); await p.voir(fermee('lire'), "la fenêtre d'un agent se ferme");
  await bien('fenêtres');
});

// Les vrais agents ont des noms et des actions de toutes tailles. Une étiquette trop longue a déjà figé toute l'app (Vallée, 1.6.0 à 1.8.1).
const LONG = 'Vérifie très longuement la compatibilité des sauvegardes 🧪 & <b>corrige</b> '.repeat(6), CAS = {
  longs: a => { a.nom = LONG; a.action = LONG; }, vides: a => { a.nom = ''; a.action = ''; }, 'un seul mot': a => { a.nom = 'W'.repeat(400); a.action = 'W'.repeat(400); }, 'juste trop longs': (a, i) => { a.nom = 'Corrige le menu '.repeat(9).slice(0, 14 + i * 3); a.action = 'Lance les essais du moteur '.repeat(6).slice(0, 14 + i * 4); },
};
const donner = async (nom, f) => { await p.evaluer(`(() => { window.vraieDemo ||= demo; const f = ${f}, LONG = ${JSON.stringify(LONG)}; window.demo = () => { const d = vraieDemo(); d.agents.forEach(f); d.taches.forEach(f); return d; }; return relever(); })()`); await dormir(400); await p.evaluer('new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => r(1))))'); await bien(nom); };
test('aucun texte ne fige ni ne casse la page, dans aucun thème', { timeout: 240_000 }, async t => {
  for (const theme of [...THEMES, 'la Vallée']) await t.test(theme, async () => {
    await visiter(theme === 'la Vallée' ? 'jeu' : theme); if (theme === 'la Vallée') await p.cliquer('.v-carte');
    for (const [nom, f] of Object.entries(CAS)) await donner(`${theme} : textes ${nom}`, f);
    await donner(theme + ' : personne', '() => {}'); await p.evaluer("window.demo = () => ({ ...vraieDemo(), agents: [], taches: [] }); relever()"); await dormir(300); await bien(theme + ' : pièce vide');
  });
});

test('Jeu : construire, et passer de la Taverne à la Vallée', { timeout: 60_000 }, async () => {
  await visiter('jeu');
  await p.cliquer('.v-barre > .v-or'); await p.voir(`document.querySelector('.v-construction').open && document.querySelector('.v-construction').innerText.trim().length > 20`, 'Construire'); await p.cliquer('.v-construction .v-fermer'); await p.voir(`!document.querySelector('.v-construction').open`, 'Construire se ferme');
  for (const la of [false, true]) { await p.cliquer('.v-carte'); await p.voir(`document.documentElement.classList.contains('en-village') === ${la}`, la ? 'Taverne' : 'La Vallée'); await dormir(300); await bien(la ? 'Taverne' : 'La Vallée'); }
});

test("l'accueil se suit jusqu'au bout, et les choix restent après une réouverture", { timeout: 60_000 }, async () => {
  const url = `http://localhost:${port}/`; await p.aller(url); await p.voir(ouverte('accueil'), "l'accueil");
  await p.cliquer('#b-x'); await p.voir(fermee('accueil'), "l'accueil se ferme");
  for (const [mode, theme] of [['serieux', 'light'], ['fun', 'station']]) {
    await p.cliquer('#regler'); await p.cliquer(`#reglages [data-mode-choix="${mode}"]`); await p.cliquer(`#reglages [data-theme-choix="${theme}"]`); await p.voir(habille(theme), theme); await p.cliquer('#g-fermer');
    await p.aller('about:blank'); await p.aller(url); await p.voir(habille(theme), `${theme} est gardé`); assert.equal(await p.evaluer(ouverte('accueil')), false, "l'accueil ne revient pas");
  }
  await bien('vraie page');
});
