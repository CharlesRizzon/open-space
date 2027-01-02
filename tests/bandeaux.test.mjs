// Préférences partagées par les deux palettes, avec le vrai moteur et des journaux vides.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { setTimeout as dormir } from 'node:timers/promises';
import { MOTEUR } from './lancer.mjs';
import { ANIMEE, attendre, ouvrirEdge } from './navigateur.mjs';

test('Iris et Nacre partagent le bandeau, sa vitesse et le respect des animations réduites', async () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'open-space-bandeaux-')), donnees = path.join(d, 'donnees');
  fs.mkdirSync(donnees);
  const fichier = path.join(donnees, 'taches.json');
  fs.writeFileSync(fichier, JSON.stringify({ theme: 'iris', notif: false, accueilVu: true, vitesseBandeau: 'inconnue' }));
  const env = { ...process.env, BUREAU_APP: '1', BUREAU_DISCRET: '1', BUREAU_DONNEES: donnees,
    CLAUDE_CONFIG_DIR: path.join(d, 'claude'), CODEX_HOME: path.join(d, 'codex'), BUREAU_ANTIGRAVITY: path.join(d, 'antigravity') };
  let moteur, p;
  async function demarrer() {
    moteur = spawn(...MOTEUR, { cwd: path.join(import.meta.dirname, '..'), env, windowsHide: true, stdio: ['pipe', 'pipe', 'inherit'] });
    let r = '', port;
    moteur.stdout.setEncoding('utf8').on('data', s => { port ||= (r += s).match(/^PORT (\d+)/m)?.[1]; });
    await attendre(() => port, 'démarrage du moteur');
    await p.aller('http://localhost:' + port + '/');
  }
  async function fermer() {
    if (moteur && moteur.exitCode === null && !moteur.signalCode) {
      const fin = new Promise(ok => moteur.once('exit', ok));
      moteur.kill();
      await fin;
    }
  }
  const choix = async (nom, vitesse) => p.voir(`document.querySelector('[data-bandeau="${nom}"][aria-pressed=true]') && !!document.querySelector('[data-vitesse="${vitesse}"][aria-pressed=true]')`, nom + ' ' + vitesse);
  // Compter les dessins, même quand deux images se ressemblent à l'œil nu.
  const compter = selecteur => p.evaluer(`(() => {
    const c = document.querySelector('${selecteur}').getContext('2d'), effacer = c.clearRect;
    window.dessins = 0;
    c.clearRect = function(...args) { window.dessins++; return effacer.apply(this, args); };
  })()`);
  try {
    p = await ouvrirEdge(path.join(d, 'edge'));
    await demarrer();
    await choix('aurore', 'tres-lent');
    await p.cliquer('#regler');
    for (const nom of ['lac', 'voile', 'aurore', 'opaline']) {
      await p.cliquer('[data-bandeau=' + nom + ']');
      await choix(nom, 'tres-lent');
    }
    await p.cliquer('[data-vitesse=lent]');
    await choix('opaline', 'lent');
    await compter('[data-bandeau=opaline] canvas');
    await p.voir('window.dessins > 2', 'aperçu actif');
    await p.cliquer('#reglages [data-theme-choix=nacre]');
    await p.voir("document.documentElement.dataset.ton === 'nacre'", 'palette claire');
    await p.cliquer('#g-fermer');
    await choix('opaline', 'lent');
    await p.cliquer('#ouvrir-avancement');
    await compter('#a-bandeau');
    await p.voir('window.dessins > 2', 'bandeau dans Projets');
    await p.envoyer('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
    await dormir(180);
    const fixe = await p.evaluer('window.dessins');
    await dormir(320);
    assert.equal(await p.evaluer('window.dessins'), fixe, 'bandeau immobile');
    await p.envoyer('Emulation.setEmulatedMedia', { features: ANIMEE });
    await p.voir('window.dessins > ' + (fixe + 2), 'reprise');
    const origine = await p.evaluer('location.origin');
    for (const geste of ['bandeau', 'vitesseBandeau']) {
      const rep = await fetch(origine + '/api/tache', { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: origine },
        body: JSON.stringify({ id: '', geste, valeur: 'inconnu' }) });
      assert.equal(rep.ok, false);
    }
    await p.aller('about:blank');
    await fermer();
    await demarrer();
    await choix('opaline', 'lent');
    assert.equal(await p.evaluer('document.documentElement.dataset.ton'), 'nacre');
    await p.cliquer('#regler');
    await p.cliquer('#reglages [data-theme-choix=iris]');
    await p.voir("document.documentElement.dataset.ton === 'iris' && parId('g-bandeau').checkVisibility()", 'Iris garde le bandeau');
    await choix('opaline', 'lent');
    await p.cliquer('#reglages [data-mode-choix=fun]');
    await p.voir("parId('g-bandeau').checkVisibility() && parId('g-chat').checkVisibility()", 'Geek garde ses chats et son bandeau');
    await choix('opaline', 'lent');
    await p.cliquer('#reglages [data-theme-choix=taverne]');
    await p.voir("document.documentElement.dataset.theme === 'taverne' && !parId('g-chat').checkVisibility()", 'Taverne');
    await p.cliquer('[data-bandeau=aurore]');
    await choix('aurore', 'lent');
    await p.cliquer('#g-fermer');
    await p.cliquer('#ouvrir-avancement');
    await compter('#a-bandeau');
    await p.voir('window.dessins > 2', 'bandeau en Fun');
    await p.cliquer('#ouvrir-bureau');
    await dormir(180);
    const ferme = await p.evaluer('window.dessins');
    await dormir(320);
    assert.equal(await p.evaluer('window.dessins'), ferme, 'aucun bandeau dans la pièce');
    p.sain('Bandeaux');
  } finally {
    await p?.fermer();
    await fermer();
    fs.rmSync(d, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
  }
});
