// Le moteur natif conserve les récoltes de chaque projet et la partie du mode Jeu.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createInterface } from 'node:readline';
import { MOTEUR } from './lancer.mjs';

test('le jeu retiré reste intact sur disque, inaccessible depuis la page, même après relance', { timeout: 30_000 }, async t => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'open-space-villages-'));
  const fichier = path.join(d, 'taches.json');
  const env = { ...process.env, BUREAU_APP: '1', BUREAU_DISCRET: '1', BUREAU_CLE: '', BUREAU_MAJ: '', BUREAU_DONNEES: d,
    CLAUDE_CONFIG_DIR: path.join(d, 'claude'), CODEX_HOME: path.join(d, 'codex'), BUREAU_ANTIGRAVITY: path.join(d, 'gemini', 'antigravity') };
  let moteur, origine;
  async function demarrer() {
    moteur = spawn(...MOTEUR, { env, windowsHide: true, stdio: ['pipe', 'pipe', 'inherit'] });
    for await (const ligne of createInterface({ input: moteur.stdout })) {
      if (ligne.startsWith('PORT ')) { origine = 'http://localhost:' + ligne.slice(5); return; }
    }
    assert.fail('Le moteur ne donne aucun port');
  }
  async function arreter() {
    if (moteur?.exitCode !== null) return;
    const fini = once(moteur, 'exit');
    moteur.stdin.end();
    await fini;
  }
  t.after(async () => { await arreter(); fs.rmSync(d, { recursive: true, force: true, maxRetries: 5 }); });
  const lire = async () => (await fetch(origine + '/api/agents')).json();
  async function sauver(geste, valeur, statut = 200) {
    const r = await fetch(origine + '/api/tache', { method: 'POST', headers: { Origin: origine, 'Content-Type': 'application/json' }, body: JSON.stringify({ geste, valeur }) });
    assert.equal(r.status, statut);
    return r.json();
  }
  const Acme = { stock: { bois: 6, fer: 2, savoir: 1, vivres: 5, influence: 0 }, niveaux: { chateau: 0, auberge: 2, ateliers: 1 }, pris: { 'codex:1': 0 } };
  // Acme garde le format d'origine, Écho construit progressivement les nouveaux bâtiments.
  const Écho = { ...Acme, niveaux: { ...Acme.niveaux, moulin: 0 }, pris: { 'codex:1': 4 } };
  Écho.niveaux.laboratoire = 42;
  Écho.niveaux.observatoire = 1_000_000;
  Écho.reserve = { bois: 0, fer: 7, savoir: 1, vivres: 3, influence: Number.MAX_SAFE_INTEGER };
  const jeu = { pierres: { Acme: 3 }, pris: { 'codex:1': 2 }, atelier: { Acme: { acquis: [3, 1, 2], porte: [2, 1, 2] } }, saison: 'hiver' };
  const villages = { Acme, Écho };
  fs.writeFileSync(fichier, JSON.stringify({ jeu, villages }));
  const intact = () => { const suivi = JSON.parse(fs.readFileSync(fichier, 'utf8')); assert.deepEqual(suivi.jeu, jeu); assert.deepEqual(suivi.villages, villages); };
  const sansJeu = retour => { for (const cle of ['jeu', 'villages', 'exploits']) assert.ok(!Object.hasOwn(retour, cle), cle); };
  await demarrer(); sansJeu(await lire());
  await sauver('jeu', { ...jeu, saison: 'automne' }, 400);
  await sauver('villages', { Acme: Écho }, 400);
  for (const reserve of [null, [], { ...Écho.reserve, fer: undefined }, { ...Écho.reserve, or: 1 }, { ...Écho.reserve, bois: -1 }, { ...Écho.reserve, savoir: 1.5 }, { ...Écho.reserve, influence: Number.MAX_SAFE_INTEGER + 1 }]) {
    await sauver('villages', { Écho: { ...Écho, reserve } }, 400);
  }
  await sauver('villages', { Acme: { ...Acme, autre: Acme.stock } }, 400);
  for (const ajout of [{ moulin: -1 }, { laboratoire: 1.5 }, { observatoire: 1_000_001 }, { mine: 1 }, { chateau: undefined }, { ateliers: 3 }]) {
    await sauver('villages', { Écho: { ...Écho, niveaux: { ...Écho.niveaux, ...ajout } } }, 400);
  }
  await sauver('villages', [], 400);
  await sauver('villages', { Acme: Écho, ['__proto__']: Acme }, 400);
  // La place de la fenêtre d’un agent, refusée si elle est abîmée.
  const fenetre = { cote: 'droite', x: 396, y: 40 };
  assert.equal((await lire()).fenetre, null);
  assert.deepEqual((await sauver('fenetre', fenetre)).fenetre, fenetre);
  await sauver('fenetre', { ...fenetre, cote: 'haut' }, 400);
  await arreter(); intact();
  await demarrer();
  const retour = await lire();
  sansJeu(retour);
  assert.deepEqual(retour.fenetre, fenetre);
  assert.equal((await sauver('fenetre', null)).fenetre, null);
  await arreter(); intact();
});
