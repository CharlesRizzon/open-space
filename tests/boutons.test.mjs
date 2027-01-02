// Clique sur tous les boutons de la page, avec une vraie souris, en démo : ceux du départ, puis tous ceux que chaque clic fait apparaître.
// Après chaque clic, la page doit répondre, sans erreur. Un bouton de index.html que rien n'atteint fait échouer l'essai : une fonction ne peut pas devenir inaccessible sans bruit.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { setTimeout as dormir } from 'node:timers/promises';
import { MOTEUR } from './lancer.mjs';
import { attendre, ouvrirEdge } from './navigateur.mjs';

const D = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'open-space-boutons-'))), ici = path.join(import.meta.dirname, '..');
const IDS = [...fs.readFileSync(path.join(ici, 'index.html'), 'utf8').matchAll(/<button\b[^>]*\bid="([^"]+)"/g)].map(m => m[1]), atteints = new Set();
// Ceux que la démo ne peut pas montrer, et pourquoi.
const AILLEURS = { 'b-ajouter': "seulement dans l'app : essayé plus bas" };
let moteur, port;
test.before(async () => {
  fs.writeFileSync(path.join(D, 'faux.mjs'), ''); // si un clic lançait un agent, ce serait celui-ci
  moteur = spawn(...MOTEUR, { cwd: ici, env: { ...process.env, BUREAU_APP: '1', BUREAU_NODE: process.execPath, BUREAU_FAUX_AGENT: path.join(D, 'faux.mjs'), BUREAU_DONNEES: path.join(D, 'donnees'), CLAUDE_CONFIG_DIR: path.join(D, 'claude'), CODEX_HOME: path.join(D, 'codex'), BUREAU_ANTIGRAVITY: path.join(D, 'antigravity') }, stdio: ['pipe', 'pipe', 'inherit'] });
  let r = ''; moteur.stdout.setEncoding('utf8').on('data', d => { port ||= (r += d).match(/^PORT (\d+)/m)?.[1]; }); await attendre(() => port, 'le moteur ne démarre pas');
});
test.after(async () => { moteur?.kill(); await dormir(500); fs.rmSync(D, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 }); });

// Les boutons qu'on peut cliquer maintenant. Deux boutons de même rôle au même endroit n'en font qu'un : un par agent n'apprendrait rien de plus.
const VOIR = `(() => {
  const modale = [...document.querySelectorAll('dialog:modal')].at(-1); let n = 0; document.querySelectorAll('[data-essai]').forEach(b => delete b.dataset.essai);
  return [...(modale || document).querySelectorAll('button, [role=button], summary')].filter(b => !b.disabled && !b.closest('[inert]') && b.checkVisibility({ visibilityProperty: true }) && b.getBoundingClientRect().width).map(b => {
    const zone = b.closest('dialog, aside, [role=tabpanel], section[id], div[id]')?.id || '', d = b.dataset, role = b.id || [b.className.replace(/\\b(vise|lache|actif|neuf|choisi)\\b/g, '').trim(), d.geste, d.son, d.themeChoix, d.modeChoix, d.chat, d.valeur && 'valeur', b.id || d.geste || d.son || d.id || b.className === 'n-corps' ? '' : b.textContent.replace(/[\\d\\s]+/g, ' ').trim().slice(0, 24)].filter(Boolean).join('.');
    return { cle: zone + ' > ' + role, id: b.id, n: b.dataset.essai = ++n };
  });
})()`;
async function explorer(nom, theme, demo = '') {
  const p = await ouvrirEdge(path.join(D, 'edge-' + nom)), vus = new Set(), rates = []; let faits = 0;
  const partir = async () => { await p.aller('about:blank'); await p.aller(`http://localhost:${port}/?demo${demo}&maj=prete&theme=${theme}`); await p.voir("!!document.querySelector('#listes li')", 'la liste'); };
  const voir = () => p.evaluer(VOIR), aller = async cle => { let b; await attendre(async () => (b = (await voir()).find(x => x.cle === cle)), 'introuvable', 3000); if (b.id) atteints.add(b.id); await p.cliquer(`[data-essai="${b.n}"]`); };
  try {
    await partir(); const file = (await voir()).filter(b => !vus.has(b.cle) && vus.add(b.cle)).map(b => [b.cle]);
    while (file.length) {
      const chemin = file.shift(); faits++; p.erreurs.length = 0;
      try {
        // aller attend déjà que le prochain bouton soit visible et cliquable.
        await partir(); for (const c of chemin) await aller(c);
        await dormir(120); // laisser apparaître les boutons à découvrir après le dernier clic
        await p.evaluer('new Promise(r => requestAnimationFrame(() => r(1)))'); assert.deepEqual(p.erreurs, []); const info = await p.evaluer("typeof etatPage === 'function' && !/figée|perdue|échoué|enregistré|n'a pas pu/.test(document.getElementById('info').hidden ? '' : document.getElementById('info').textContent) ? etatPage() : document.getElementById('info').textContent"); assert.equal(info, 0);
        if (chemin.length < 5) for (const b of await voir()) if (!vus.has(b.cle)) { vus.add(b.cle); file.push([...chemin, b.cle]); }
      } catch (e) { rates.push(`${chemin.join('  →  ')} : ${e.message.split('\n').slice(0, 3).join(' ')}`); if (/figée|fermé/.test(e.message)) break; }
    }
  } finally { await p.fermer(); }
  if (process.env.BUREAU_BAVARD) console.log(nom, faits, [...vus].join('\n  '));
  assert.deepEqual(rates, [], `${nom} : ${rates.length} sur ${faits}`); assert.ok(faits > 40, `${nom} : seulement ${faits} boutons`);
}

// Ceux qui demandent un vrai parcours.
test('accueil, notifications coupées, remarques sur les changements', { timeout: 120_000 }, async () => {
  const p = await ouvrirEdge(path.join(D, 'edge-parcours')), clic = async (...l) => { for (const s of l) { await p.cliquer(s); if (s[0] === '#') atteints.add(s.slice(1)); } }, ouvrir = async q => { await p.aller('about:blank'); await p.aller(`http://localhost:${port}/?demo&theme=geek${q}`); await p.voir("!!document.querySelector('#listes li')", 'la liste'); };
  try {
    await p.envoyer('Page.addScriptToEvaluateOnNewDocument', { source: 'window.chrome ||= {}; window.chrome.webview = { addEventListener() {}, postMessage() {} };' }); // comme dans l'app
    await ouvrir('&maj=echec'); await clic('#regler', '#g-o-notifs', '#g-notifs .interrupteur', '#g-o-aide', '#g-page', '#g-fermer', '#muet'); await p.voir("document.getElementById('muet').hidden", 'les notifications reviennent');
    await clic('#regler', '#g-o-aide', '#g-accueil'); for (let i = 0; i < 12 && await p.evaluer("document.getElementById('b-tache').hidden"); i++) { if (await p.evaluer("document.getElementById('b-ajouter').checkVisibility()")) await clic('#b-ajouter'); await clic('#b-suite'); await dormir(100); }
    await clic('#b-tache'); await p.voir("document.getElementById('lanceur').open", "l'accueil mène à une première tâche");
    // Fenêtre simulée : la dictée écrit à la sélection, aucun micro ni agent réel.
    assert.ok(await p.evaluer("idee.checkVisibility() && parId('l-dicter').checkVisibility()"));
    await p.voir('!parId("l-garder").disabled', 'projet prêt');
    await p.evaluer("window.voix = []; window.chrome.webview.postMessage = m => voix.push(m); idee.value = 'Créer une carte'; idee.setSelectionRange(10, 15); parId('l-dicter').click()");
    assert.deepEqual(await p.evaluer('voix'), [], 'pas de dictée sur un clic de script');
    const avant = await p.evaluer('fileDemo.length');
    await clic('#l-dicter');
    assert.deepEqual(await p.evaluer('[voix, document.activeElement === idee, idee.selectionStart, idee.selectionEnd]'), [['dicterIdee'], true, 10, 15]);
    await p.envoyer('Input.insertText', { text: 'boussole' });
    assert.deepEqual(await p.evaluer('[idee.value, fileDemo.length]'), ['Créer une boussole', avant]);
    await clic('#l-suite'); await p.voir("idee.value === '' && fileDemo.at(-1).texte === 'Créer une boussole'", 'idée gardée');
    assert.deepEqual(await p.evaluer('voix'), ['dicterIdee'], 'aucun redémarrage du micro');
    await p.evaluer("listeIdees.querySelector('.l-supprimer').focus()");
    await clic('#l-liste .l-supprimer');
    await p.voir("fileDemo.length === " + avant, 'idée supprimée');
    await clic('#l-annuler');
    await p.voir("fileDemo.at(-1).texte === 'Créer une boussole'", 'suppression annulée');
    await clic('#l-fermer', '#nouvelle', '#l-dicter');
    assert.deepEqual(await p.evaluer("voix"), ['dicterIdee', 'dicterIdee']);
    await p.envoyer('Input.insertText', { text: 'Afficher une boussole' });
    await clic('#l-garder');
    await p.voir("!lanceur.open && fileDemo.at(-1).texte === 'Afficher une boussole'", 'garder pour plus tard');
    await ouvrir(''); await clic('#listes .urgent .corps'); await p.voir("!!(window.ch = [...lecture.querySelectorAll('.fiche button')].find(b => /fichiers? changés?/.test(b.textContent)))", 'le bilan'); await p.evaluer("ch.dataset.essai = 'ch'"); await clic('[data-essai=ch]', '#lire [data-fiche=voir]'); await p.voir("document.getElementById('changements').open && document.querySelectorAll('#c-feuille button, #c-feuille [data-rang]').length > 0", 'les changements');
    const remarque = async () => { await clic('#c-feuille [data-rang]'); await p.voir("!!document.querySelector('.c-saisie textarea')", 'la remarque'); await p.envoyer('Input.insertText', { text: 'À revoir' }); await clic('.c-saisie .oui'); };
    await remarque(); await clic('#c-copier', '#c-effacer'); await p.voir("document.getElementById('c-effacer').hidden", 'les remarques sont effacées'); await remarque();
    await p.evaluer("window.copies = 0; navigator.clipboard.writeText = async () => { window.copies++; }");
    assert.equal(await p.evaluer("document.getElementById('c-ouvrir').innerText"), 'Ouvrir');
    await clic('#c-ouvrir'); assert.equal(await p.evaluer('window.copies'), 0, 'Ouvrir ne copie pas les remarques');
    await ouvrir('');
    await p.evaluer(`(() => {
      const origine = demo;
      demo = () => { const d = origine(); d.taches.find(q => q.type === 'question' && !q.panne).accord = { cle: 7, questions: questionsDemo }; return d; };
      recevoir(demo());
    })()`);
    await clic('#listes [data-geste=repondre]', '#i-cartes [data-choix="0"]', '#i-envoyer');
    await p.voir("document.querySelector('#i-cartes [aria-current]').textContent === 'Touches'", 'les choix locaux restent disponibles');
    assert.deepEqual(p.erreurs, []);
  } finally { await p.fermer(); }
});

test('copier le bilan de la semaine de tous les projets', async () => {
  const p = await ouvrirEdge(path.join(D, 'edge-semaine'));
  try {
    await p.aller(`http://localhost:${port}/?demo&theme=iris`);
    await p.voir("!!document.querySelector('#listes li')", 'la liste');
    await p.cliquer('#ouvrir-avancement');
    await p.cliquer('[data-sous-onglet=conversations]');
    await p.cliquer('[data-periode=semaine]');
    // La copie ne devient disponible qu'une fois le bilan chargé. Ne pas toucher au presse-papiers du PC.
    await p.voir("!parId('a-copier').disabled && !!document.querySelector('.a-activite button')", 'bilan prêt');
    await p.evaluer("navigator.clipboard.writeText = async texte => { window.bilanCopie = texte; }");
    await p.cliquer('#a-copier');
    await p.voir("parId('a-copier').textContent === 'Copié'", 'confirmation de la copie');
    const bilan = await p.evaluer('window.bilanCopie');
    assert.match(bilan, /^Semaine du /);
    assert.match(bilan, /Projet A/);
    assert.match(bilan, /Projet B/);
    p.sain('copie du bilan');
    atteints.add('a-copier');
  } finally { await p.fermer(); }
});

const PETITE = !!process.env.GITHUB_ACTIONS; // la machine de GitHub n'a pas de carte graphique : deux Edge à la fois, et plus de temps en tout
test('tous les boutons répondent', { timeout: PETITE ? 1_800_000 : 900_000, concurrency: PETITE ? 2 : 5 }, async t => {
  await Promise.all([['Fun', 'geek'], ['Nacre', 'nacre'], ['Iris', 'iris', '=charge&choix']].map(([nom, theme, demo]) => t.test(nom, () => explorer(nom, theme, demo))));
  assert.deepEqual(IDS.filter(id => !atteints.has(id) && !AILLEURS[id]), [], 'boutons que rien n\'atteint');
});
