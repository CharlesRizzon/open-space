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
import { ANIMEE, attendre, ouvrirEdge } from './navigateur.mjs';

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
  if (!/^(light|dark)$/.test(theme)) await p.voir(`(() => { const c = document.getElementById('jeu'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data, vues = new Set(); for (let i = 0; i < d.length; i += 4 * 997) vues.add(d[i] << 16 | d[i + 1] << 8 | d[i + 2]); return vues.size > 20; })()`, `${theme} : la pièce est dessinée`);
  await bien(theme);
}

test('Nouvelle tâche adapte les IA au projet et écarte un choix mémorisé indisponible', async () => {
  await visiter('geek');
  await p.evaluer("iaDemo.forEach(x => x.active = ['claude', 'codex'].includes(x.id))");
  await p.cliquer('#nouvelle'); await p.voir("projetsLanceur.size >= 3", 'deux projets de démonstration');
  await p.evaluer(`{
    const [a, b] = [...projetsLanceur.values()];
    Object.assign(a, { claude: true, codex: false, equipe: 'codex' });
    Object.assign(b, { claude: false, codex: true, equipe: 'claude' });
  }`);
  const choisir = i => p.cliquer(`#l-projet label:nth-child(${i})`);
  const etat = () => p.evaluer("[equipeChoisie() || '', parId('l-avec').hidden, parId('l-lancer').textContent, parId('l-lancer').disabled, parId('l-garder').disabled]");
  await choisir(2); assert.deepEqual(await etat(), ['codex', true, 'Ouvrir dans Codex', false, false]);
  await choisir(1); assert.deepEqual(await etat(), ['claude', true, 'Ouvrir dans Claude', false, false]);
  await p.evaluer("iaActives = ['claude']");
  await choisir(2); assert.deepEqual(await etat(), ['', true, 'Ouvrir', true, true]);
  const avant = await p.evaluer('fileDemo');
  await p.evaluer("parId('l-form').requestSubmit(); parId('l-form').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', ctrlKey: true }))");
  assert.ok(await p.evaluer("lanceur.open && parId('l-aide').textContent.includes('Aucune IA')"));
  assert.deepEqual(await p.evaluer('fileDemo'), avant);
  await p.evaluer("iaActives = ['claude', 'codex']");
  await p.cliquer('#l-projet label:has(input[value=""])'); await p.cliquer('[data-equipe=codex]');
  assert.deepEqual(await etat(), ['codex', false, 'Ouvrir dans Codex', false, false]);
  await p.cliquer('#l-fermer'); await bien('Nouvelle tâche');
});

test('versions : état des PR, sélection, confirmation et préparation isolée', { timeout: 60000 }, async t => {
  t.after(() => p.envoyer('Emulation.clearDeviceMetricsOverride'));
  for (const [theme, width, height] of [['geek',1500,860],['light',744,512]]) {
    await p.envoyer('Emulation.setDeviceMetricsOverride',{width,height,mobile:false,deviceScaleFactor:1});
    await visiter(theme);
    await p.evaluer("document.documentElement.classList.add('app'); document.getElementById('maj').hidden = false");
    await p.cliquer('#vrs-repere');
    const lire = sel => p.evaluer(`document.querySelector(${JSON.stringify(sel)}).innerText`);
    const texte = await lire('#versions');
    for (const s of ['1 j de retard','Sans PR','Conflit','À publier','À installer']) assert.ok(texte.includes(s),s);
    await p.evaluer("(()=>{const d=document.querySelector('#versions input[type=date]');d.value='';d.dispatchEvent(new Event('change'))})()");
    await p.cliquer('.vs-actualiser');
    assert.doesNotMatch(await lire('#versions'),/j de retard/);
    assert.equal(await p.evaluer("document.querySelectorAll('.vs-rang input').length"),2);
    assert.ok(await p.evaluer("document.querySelector('#regler').getBoundingClientRect().right <= innerWidth - 145 && document.getElementById('a-page').scrollWidth <= document.getElementById('a-page').clientWidth"));
    await p.cliquer('.vs-seul'); await p.cliquer('.vs-annuler');
    assert.equal(await p.evaluer("document.querySelectorAll('.vs-rang input').length"),2);
    await p.cliquer('.vs-rang input'); await p.cliquer('.vs-rang input:not(:checked)');
    assert.ok(await p.evaluer("document.querySelector('.vs-preparer').disabled"));
    await p.cliquer('.vs-fusion');
    assert.match(await lire('#vrs-dialogue'), /#42[\s\S]*#44/);
    assert.doesNotMatch(await lire('#vrs-dialogue'), /#43/);
    await p.cliquer('.vs-confirmer');
    await p.voir("document.querySelector('.vs-message').textContent.includes('#42, #44')",'fusions');
    await p.cliquer('.vs-preparer');
    const notes = await p.evaluer("document.querySelector('#vrs-dialogue textarea').value");
    assert.match(notes,/Dictée vocale[\s\S]*Rappels personnalisés[\s\S]*Recherche par projet/);
    assert.doesNotMatch(notes,/Tri des tâches|Filtres du journal/);
    await p.cliquer('.vs-confirmer');
    assert.match(await lire('.vs-message'), /version-1.2.0\/NOUVEAUTES.md/);
    assert.equal(await p.evaluer("performance.getEntriesByType('resource').some(r => r.name.endsWith('/api/versions'))"),false);
    await bien('versions ' + theme);
  }
});

test('chaque thème affiche ses agents, ouvre ses vues et ses fenêtres', { timeout: 240_000 }, async t => {
  assert.ok(THEMES.length >= 12, THEMES.join()); t.after(() => p.envoyer('Emulation.clearDeviceMetricsOverride'));
  for (const [taille, width, height] of [['', 1500, 820], [' en petit', 744, 512]]) for (const theme of THEMES) await t.test(theme + taille, async () => { // la plus petite fenêtre permise par l'app (MinimumSize, dans Programme.cs)
    await p.envoyer('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false }); await visiter(theme);
    for (const v of ['avancement', 'semaine', 'memoire']) { await p.cliquer('#ouvrir-' + v); await p.voir(`!document.getElementById('${v}').hidden && document.getElementById('${v}').innerText.trim().length > 20`, `${theme} : ${v}`); await bien(`${theme} : ${v}`); }
    await p.cliquer('#ouvrir-bureau');
    await p.cliquer('#nouvelle'); await p.voir(ouverte('lanceur'), 'Nouvelle tâche'); await p.cliquer('#l-fermer'); await p.voir(fermee('lanceur'), 'Nouvelle tâche se ferme');
    await p.cliquer('#regler'); await p.voir(ouverte('reglages'), 'Réglages'); await p.cliquer('#g-fermer'); await p.voir(fermee('reglages'), 'Réglages se ferme');
    await dormir(200); await bien(theme + ' : fenêtres');
  });
});

test('les thèmes Fun gardent le style de Geek, de jour comme de nuit, et leurs métiers', { timeout: 120_000 }, async () => {
  const FUN = await p.evaluer("Object.keys(HABITS).filter(t => !/^(geek|jeu)$/.test(t))"); assert.equal(FUN.length, 8);
  for (const theme of FUN) for (const heure of [13, 22]) {
    await p.aller('about:blank'); await p.aller(`http://localhost:${port}/?demo=groupe&replie&theme=${theme}&heure=${heure}`); await p.voir("persos.get('demo0')?.auBureau", theme);
    const v = await p.evaluer(`(() => { const c = document.getElementById('jeu'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let s = 0, n = 0; for (let i = 0; i < d.length; i += 4 * 97, n++) s += (d[i] * .3 + d[i + 1] * .59 + d[i + 2] * .11) / 255;
      return { clarte: s / n, robots: !HABIT.tete && !HABIT.teteDos, neons: HABIT.horloge.genre, metiers: !!HABIT.etabli, page: getComputedStyle(document.documentElement).colorScheme }; })()`);
    assert.ok(v.clarte > .03 && v.clarte < .45, `${theme} à ${heure} h : la scène reste sombre (${v.clarte.toFixed(2)})`); assert.deepEqual([v.robots, v.neons, v.metiers, v.page], [true, 'neon', theme !== 'office', 'dark'], theme); await bien(`${theme} à ${heure} h`);
  }
  assert.deepEqual(await p.evaluer("[HABITS.jeu.page === 'claire', !!HABITS.jeu.tete, !!HABITS.jeu.teteDos]"), [false, false, false], 'le mode Jeu a le style de Geek, lui aussi');
});

test('chaque rubrique des réglages, les nouveautés, la recherche et la fenêtre d\'un agent', { timeout: 60_000 }, async () => {
  await visiter('geek');
  await p.cliquer('#regler');
  for (const [, id, vue] of html.matchAll(/id="(g-o-[a-z]+)" aria-controls="([a-z-]+)"/g)) { await p.cliquer('#' + id); await p.voir(`document.getElementById('${vue}').checkVisibility() && document.getElementById('${vue}').innerText.trim().length > 20`, id); await bien(id); }
  await p.cliquer('#g-nouveautes'); await p.voir(`${ouverte('nouveautes')} && document.getElementById('n-corps').innerText.length > 20`, 'Nouveautés'); await p.cliquer('#n-fermer'); await p.voir(fermee('nouveautes'), 'Nouveautés se ferme');
  await p.touche('k', 'KeyK', 2); await p.voir(ouverte('recherche'), 'Ctrl + K'); await p.envoyer('Input.insertText', { text: 'menu' }); await p.voir(`document.getElementById('recherche').innerText.includes('Écran de pause')`, 'un résultat'); await p.cliquer('#r-fermer');
  await p.cliquer('#listes .faits .corps'); await p.cliquer('#listes .faits [data-fiche="mission"]'); await p.voir(`${ouverte('lire')} && document.getElementById('i-corps').innerText.trim().length > 0`, "la fenêtre d'un agent"); await p.cliquer('#i-fermer'); await p.voir(fermee('lire'), "la fenêtre d'un agent se ferme");
  await bien('fenêtres');
});

test('les conversations ordinaires renvoient à leur application sans composer de réponse', async () => {
  await visiter('geek');
  await p.voir("!!document.querySelector('#listes .urgent [data-geste=ouvrir]')", 'Ouvrir sur la carte');
  assert.equal(await p.evaluer("!!document.querySelector('#listes [data-geste=repondre]')"), false);
  for (const mode of ['copie', 'direct', 'apres']) {
    await p.evaluer(`(() => {
      const q = lesTaches.find(x => x.type === 'question' && !x.panne);
      q.repondre = '${mode}';
      suivreAgent(q.id);
    })()`);
    await p.voir("lecture.open && !!filVu && !!lectureGestes.querySelector('[data-geste=ouvrir]')", 'le bouton Ouvrir dans le fil');
    assert.equal(await p.evaluer("zoneReponse.hidden && !lecture.querySelector('[data-geste=repondre],button.i-carte') && !lecture.innerText.includes('Copier et ouvrir')"), true, mode);
    await p.cliquer('#i-fermer'); await p.voir(fermee('lire'), 'fermeture du fil');
  }
  // Le navigateur peut livrer la fermeture de l’ancienne fiche après l’ouverture de la suivante.
  assert.equal(await p.evaluer(`new Promise(resolve => {
    const [a, b] = lesTaches;
    suivreAgent(a.id);
    lecture.addEventListener('close', () => resolve(lecture.open && filDe === b.id && filVu?.id === b.id), { once: true });
    lecture.close(); suivreAgent(b.id);
  })`), true, 'la deuxième fiche reste active');
  await p.cliquer('#i-fermer');
  await bien('ouvrir dans son app');
});

// Les vrais agents ont des noms et des actions de toutes tailles. Une étiquette trop longue a déjà figé toute l'app (mode Jeu, 1.6.0 à 1.8.1).
test('« Où on en est » dit où chaque projet en est resté, sans les essais jetables', { timeout: 60_000 }, async () => {
  await visiter('geek'); await p.cliquer('#ouvrir-avancement');
  for (const [c, quoi] of [['a-derniere', 'la dernière tâche finie'], ['a-essayer', 'ce qu\'il reste à essayer'], ['a-git', "l'état de Git"]]) await p.voir(`[...document.querySelectorAll('#a-corps .${c}')].some(e => e.checkVisibility() && e.textContent.trim())`, quoi);
  await p.evaluer(`{ const vraie = demo; demo = () => { const d = vraie(), q = (id, type, essai) => ({ id, nom: 'Tâche ' + id, projet: 'Projet ' + id, equipe: 'claude', type, essai, t: Date.now() - 6e5, texte: 'Je continue ?' }); d.agents = []; d.taches = [q('garde', 'fini'), q('jetable', 'fini', true), q('attendu', 'question', true)]; return d; }; } relever()`);
  const projets = "[...document.querySelectorAll('#a-corps [data-projet]')].map(b => b.dataset.projet)"; await p.voir(`${projets}.includes('Projet garde')`, 'la tâche finie ordinaire');
  assert.deepEqual(await p.evaluer(`${projets}.filter(n => /jetable|attendu/.test(n))`), ['Projet attendu'], "un essai jetable ne se montre que s'il attend une réponse"); await bien('où on en est');
});

const LONG = 'Vérifie très longuement la compatibilité des sauvegardes 🧪 & <b>corrige</b> '.repeat(6), CAS = {
  longs: a => { a.nom = LONG; a.action = LONG; }, vides: a => { a.nom = ''; a.action = ''; }, 'un seul mot': a => { a.nom = 'W'.repeat(400); a.action = 'W'.repeat(400); }, 'juste trop longs': (a, i) => { a.nom = 'Corrige le menu '.repeat(9).slice(0, 14 + i * 3); a.action = 'Lance les essais du moteur '.repeat(6).slice(0, 14 + i * 4); },
};
const donner = async (nom, f) => { await p.evaluer(`(() => { window.vraieDemo ||= demo; const f = ${f}, LONG = ${JSON.stringify(LONG)}; window.demo = () => { const d = vraieDemo(); d.agents.forEach(f); d.taches.forEach(f); return d; }; return relever(); })()`); await dormir(400); await p.evaluer('new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => r(1))))'); await bien(nom); };
test('aucun texte ne fige ni ne casse la page, dans aucun thème', { timeout: 240_000 }, async t => {
  for (const theme of [...THEMES, 'la clairière agrandie']) await t.test(theme, async () => {
    await visiter(theme === 'la clairière agrandie' ? 'jeu' : theme); if (theme === 'la clairière agrandie') await p.cliquer('#plus');
    for (const [nom, f] of Object.entries(CAS)) await donner(`${theme} : textes ${nom}`, f);
    await donner(theme + ' : personne', '() => {}'); await p.evaluer("window.demo = () => ({ ...vraieDemo(), agents: [], taches: [] }); relever()"); await dormir(300); await bien(theme + ' : pièce vide');
  });
});

// Où est la tête d'un agent dans la page, et si on peut la cliquer.
const tete = id => p.evaluer(`(() => { const p = persos.get('${id}'); if (!p) return null; const r = cv.getBoundingClientRect(), [a, b] = sommet(p), v = vue, x = r.left + (a + v.CX) * v.K, y = r.top + (b + 90 + v.CY) * v.K; return { x, y, visible: document.elementFromPoint(x, y) === cv }; })()`);
const clairiere = async (suite = '') => { await p.aller('about:blank'); await p.aller(`http://localhost:${port}/?demo=clairiere&theme=jeu${suite}`); await p.voir("persos.get('demo0')?.auBureau && champis.size >= 4", 'la clairière'); };

test('Jeu : tous les agents sont dans la clairière, chaque projet devant son champignon', { timeout: 60_000 }, async () => {
  await p.envoyer('Emulation.setDeviceMetricsOverride', { width: 1500, height: 860, deviceScaleFactor: 1, mobile: false });
  try {
    await clairiere(); const ids = await p.evaluer('derniers.map(a => a.id)'); assert.ok(ids.length >= 10);
    for (const id of ids) assert.ok((await tete(id))?.visible, id + ' est visible et cliquable');
    assert.deepEqual(await p.evaluer("[...champis].map(([p, c]) => [p, c.ko]).sort()"), [['Atlas', false], ['Boréal', false], ['Comète', false], ['Delta', true]]);
    assert.equal(await p.evaluer("grosseur(champis.get('Atlas'), 9) > grosseur(champis.get('Comète'), 9)"), true, 'le plus long travail a le plus gros champignon');
    // Aucune étiquette sur le nom d'une équipe.
    assert.deepEqual(await p.evaluer("(() => { const n = HABIT.reserves().map(b => b.map(Math.round)), l = placesBulles.flatMap(p => p.blocs.map(([a, b, c, d]) => [a + p.decalage[0], b + p.decalage[1], c + p.decalage[0], d + p.decalage[1]])); return [n.length > 1, l.length > 5, n.some(o => l.some(b => b[0] < o[2] && b[2] > o[0] && b[1] < o[3] && b[3] > o[1]))]; })()"), [true, true, false]);
    assert.deepEqual(await p.evaluer("[document.querySelectorAll('#quotas .fiole').length > 2, document.querySelectorAll('#listes .combat').length, document.getElementById('nom-nouvelle').textContent]"), [true, 3, 'Nouvelle quête']);
    await bien('clairière');
  } finally { await p.envoyer('Emulation.clearDeviceMetricsOverride'); }
});

test('Jeu : le coup final rapporte des spores, l’Atelier les dépense, et rien ne reste en Fun', { timeout: 60_000 }, async () => {
  await clairiere(); const spores = () => p.evaluer("+document.querySelector('#panneau .bourse').textContent"), avant = await spores();
  await p.cliquer('#listes li.or [data-geste=coupFinal]'); await p.voir(`+document.querySelector('#panneau .bourse').textContent === ${avant + 60}`, '60 spores de plus'); await p.voir("!champis.has('Delta')", 'le champignon est parti');
  assert.equal(await p.evaluer("lesTaches.find(q => q.id === 'demo9')?.valide ?? true"), true);
  await p.cliquer('#ouvrir-atelier'); await p.voir(`${ouverte('atelier')} && document.querySelectorAll('#atelier [data-at^=piece]').length === 9`, "l'Atelier");
  await p.cliquer('#atelier [data-at="equipe|Atlas"]'); await p.cliquer('#atelier [data-at="metier|heaume"]'); await p.voir("document.querySelector('#atelier [data-at=\"metier|heaume\"]').getAttribute('aria-pressed') === 'true'", 'le guerrier');
  await p.cliquer('#atelier [data-at="piece|0|3"]'); await p.voir(`equipementDe('Atlas').porte[0] === 3 && +document.querySelector('#atelier .bourse').textContent === ${avant + 60 - 180}`, 'le bâton est acheté et porté');
  await p.cliquer('#atelier [data-at="piece|0|1"]'); await p.voir("equipementDe('Atlas').porte[0] === 1 && equipementDe('Atlas').acquis[0] === 3", 'une pièce acquise se remet');
  assert.equal(await p.evaluer("document.querySelector('#atelier [data-at=\"piece|2|3\"]').disabled"), true, 'trop cher');
  await p.cliquer('#at-fermer'); await p.voir(fermee('atelier'), "l'Atelier se ferme"); await bien('Atelier');
  await visiter('geek'); assert.deepEqual(await p.evaluer("[document.getElementById('ouvrir-atelier').checkVisibility(), document.querySelectorAll('.fiole, .combat, li.or').length, document.getElementById('nom-nouvelle').textContent]"), [false, 0, 'Nouvelle tâche']);
});

test('un agent choisi, en cours ou en pause, a la même carte qu\'une demande', { timeout: 60_000 }, async () => {
  const allure = sel => p.evaluer(`(() => { const li = document.querySelector(${JSON.stringify(sel)}), L = li.getBoundingClientRect(), css = (e, ...k) => k.map(k => getComputedStyle(e)[k]).join(' '), place = s => { const r = li.querySelector(s).getBoundingClientRect(); return [r.left - L.left, r.top - L.top].map(Math.round).join(); };
    return { largeur: Math.round(L.width), carte: css(li, 'backgroundColor', 'borderRadius', 'paddingBottom'), corps: css(li.querySelector('.corps'), 'backgroundColor', 'padding'), nom: css(li.querySelector('.nom'), 'fontSize', 'fontWeight', 'color'), tete: place('.tete') + ' ' + css(li.querySelector('.tete'), 'opacity'), projet: place('.proj') + ' ' + css(li.querySelector('.proj'), 'fontSize'), titre: place('.nom'), act: css(li.querySelector('.act'), 'fontSize', 'color') }; })()`);
  for (const theme of ['geek', 'office', 'jeu']) {
    await p.aller('about:blank'); await visiter(theme);
    await p.evaluer("{ const d = demo(), libre = a => !d.taches.some(q => q.id === a.id), q = d.taches.find(q => q.type === 'question'), a = d.agents.find(a => a.etat === 'travail' && libre(a)); d.taches = [q]; d.agents.push({ ...a, id: 'pause1', nom: 'En pause', etat: 'pause', genre: 'pause', action: '' }, { ...a, id: 'ici1', nom: 'Lancé ici', ouvrable: false, arretable: true }); window.essai = { q: q.id, a: a.id }; demo = () => d; relever(); }");
    await p.voir("lesTaches.length === 1", theme + ' : une seule demande'); const { q, a } = await p.evaluer('essai');
    await p.evaluer(`montrer('${q}', true)`); const demande = await allure('#listes li.vise');
    for (const [id, bouton] of [[a, 'ouvrir'], ['pause1', 'ouvrir'], ['ici1', 'arreter']]) {
      await p.evaluer(`montrer('${id}', true)`); await p.voir(`document.querySelector('#listes .en-tete li.vise > .corps')?.dataset.id === '${id}'`, theme + ' : en tête');
      assert.deepEqual(await allure('#listes li.vise'), demande, `${theme} : ${id}`);
      assert.equal(await p.evaluer("[...document.querySelectorAll('#listes li.vise > .gestes button')].map(b => b.dataset.geste).join()"), bouton, `${theme} : le bouton de ${id}`); assert.equal(await p.evaluer("!!document.querySelector('#listes li.vise > .ouvres')"), false);
    }
    await p.evaluer('choisir(choisi)'); assert.equal(await p.evaluer(`document.querySelector('#listes [data-id="${a}"]').closest('li').classList.contains('tache')`), false, theme + ' : il redevient une ligne'); await bien(theme + ' : la carte choisie');
  }
});

test('la chambre déplacée ne laisse pas de carré dans le ciel, avec ou sans agent', { timeout: 60_000 }, async t => {
  t.after(() => p.envoyer('Emulation.clearDeviceMetricsOverride'));
  for (const [demo, echelle] of [['zero', 1], ['zero', 1.25], ['un', 1]]) {
    const ou = `${demo}, écran à ${echelle * 100} %`; await p.envoyer('Emulation.setDeviceMetricsOverride', { width: 1500, height: 860, mobile: false, deviceScaleFactor: echelle });
    await p.aller('about:blank'); await p.aller(`http://localhost:${port}/?demo=${demo}&theme=geek`); await p.voir("!!fond && !tr && forme_.type === 'chambre' && !!pannes.get('guirlande0') && !!pannes.get('guirlande1')", ou + ' : la guirlande alterne');
    // Le coin éteint de la guirlande déborde du mur : là où il n'y a pas de pièce, on doit voir le ciel, exactement.
    const r = await p.evaluer(`(() => {
      cam.x = 180.4 / K; cam.y = -60.3 / K; touche = performance.now(); image_(touche); const e = liste_.find(o => o.cle.startsWith('panne|guirlande')); if (!e || !decale(vue)) return null;
      const toiles = [0, 1].map(() => { const c = document.createElement('canvas'); c.width = cv.width; c.height = cv.height; return c.getContext('2d'); }), [cielSeul, piece] = toiles, k = vue.K * DPR;
      cielSeul.fillStyle = ciel; cielSeul.fillRect(0, 0, cv.width, cv.height); for (const [n, im] of [[apercu, apercu.c], [{ K, CX, CY }, fond]]) { const q = vue.K / n.K; piece.setTransform(q, 0, 0, q, (vue.CX - n.CX) * k, (vue.CY - n.CY) * k); piece.drawImage(im, 0, 0); }
      const [vu, attendu, mur] = [toile, ...toiles].map(c => c.getImageData(0, 0, cv.width, cv.height).data); let ciels = 0, faux = 0;
      const X = e.x + (vue.CX - CX) * k, Y = e.y + (vue.CY - CY) * k; for (let y = Math.max(0, Math.ceil(Y)); y < Y + e.Y - e.y - 1; y++) for (let x = Math.ceil(X); x < X + 14 * DPR; x++) { const i = (y * cv.width + x) * 4; if (mur[i + 3]) continue; ciels++; if ([0, 1, 2].some(j => Math.abs(vu[i + j] - attendu[i + j]) > 1)) faux++; }
      return { ciels, faux };
    })()`);
    assert.ok(r?.ciels > 1000, `${ou} : le coin éteint déborde sur le ciel ${JSON.stringify(r)}`); assert.equal(r.faux, 0, `${ou} : un carré se voit dans le ciel ${JSON.stringify(r)}`); await bien(ou);
  }
});

test('Jeu : un agent se survole, se clique et s’ouvre comme en Fun', { timeout: 60_000 }, async () => {
  const souris = (type, x, y, n = 1) => p.envoyer('Input.dispatchMouseEvent', { type, x, y, button: type === 'mouseMoved' ? 'none' : 'left', clickCount: n }), clic = async (x, y, n) => { for (const t of ['mousePressed', 'mouseReleased']) await souris(t, x, y, n); };
  const vu = {};
  for (const theme of ['geek', 'jeu']) {
    await p.aller('about:blank'); await p.aller(`http://localhost:${port}/?demo=un&theme=${theme}`); await p.voir("persos.get('demo0')?.auBureau", theme);
    await p.evaluer("window.ouverts = []; { const vrai = geste; geste = (id, g, v) => { if (g === 'ouvrir') ouverts.push(id); else return vrai(id, g, v); }; }");
    const { x, y } = await tete('demo0');
    await souris('mouseMoved', x, y); await p.voir("survol === 'demo0'", theme + ' : survol');
    await clic(x, y); await p.voir("lecture.open && filDe === 'demo0'", theme + ' : la fenêtre de l’agent');
    vu[theme] = await p.evaluer("[choisi, enTete, document.querySelector('#listes li.vise .corps').dataset.id, document.getElementById('i-titre').textContent, [...lectureGestes.querySelectorAll('button')].map(b => b.textContent).join()].join(' | ')");
    await p.cliquer('#i-fermer'); await p.voir(fermee('lire'), theme + ' : elle se ferme');
    await dormir(600); await clic(x, y, 1); await clic(x, y, 2); await p.voir("ouverts.join() === 'demo0'", theme + ' : le double-clic ouvre son app'); await dormir(400); assert.equal(await p.evaluer(ouverte('lire')), false, theme);
    await dormir(200); await clic(x, y); await p.voir("choisi === 'demo0' && lecture.open", theme + ' : choisi'); await p.cliquer('#i-fermer'); await p.voir(fermee('lire'), 'fermée');
    const vide = await p.evaluer("(() => { const r = scene.getBoundingClientRect(); return { x: r.left + 420, y: r.bottom - 90 }; })()"); await dormir(600); await clic(vide.x, vide.y); await p.voir('choisi === null', theme + ' : un clic à côté ne choisit plus personne');
    await bien(theme + ' : clics');
  }
  assert.equal(vu.jeu, vu.geek, 'les mêmes cartes dans les deux modes');
});

test('la fenêtre d’un agent se colle à la liste, garde la place choisie, montre ses images et se ferme d’un clic dans le vide', { timeout: 90_000 }, async t => {
  t.after(() => p.envoyer('Emulation.clearDeviceMetricsOverride')); await p.envoyer('Emulation.setDeviceMetricsOverride', { width: 1500, height: 820, deviceScaleFactor: 1, mobile: false });
  const souris = (type, x, y) => p.envoyer('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1 }), clic = async (x, y) => { for (const t of ['mousePressed', 'mouseReleased']) await souris(t, x, y); };
  const cadre = () => p.evaluer("(() => { const r = lecture.getBoundingClientRect(), l = parId('panneau').offsetLeft, h = hautPage(); return { x: r.left, y: r.top - h, droite: r.right, bas: r.bottom, ecart: l - r.right }; })()");
  const glisser = async (dx, dy) => { const { x, y } = await p.evaluer("(() => { const r = parId('i-titre').getBoundingClientRect(); return { x: r.left + 5, y: r.top + 8 }; })()"); await souris('mousePressed', x, y); await souris('mouseMoved', x + dx / 2, y + dy / 2); await souris('mouseMoved', x + dx, y + dy); await souris('mouseReleased', x + dx, y + dy); await dormir(100); };
  const ouvrir = async () => { await p.evaluer("void suivreAgent('demo0')"); await p.voir("lecture.open && !!filVu", 'la fenêtre'); }, vide = "(() => { const r = scene.getBoundingClientRect(); const libre = (x, y) => document.elementFromPoint(x, y)?.tagName === 'CANVAS' && !sous({ clientX: x, clientY: y }); for (let y = r.bottom - 40; y > r.top; y -= 20) for (let x = r.left + 340; x < r.left + 1000; x += 20) if (libre(x, y)) return { x, y }; })()";
  for (const theme of ['geek', 'jeu']) {
    await p.aller('about:blank'); await visiter(theme); await dormir(500);
    await ouvrir(); let r = await cadre(); assert.deepEqual([Math.round(r.ecart), Math.round(r.y)], [16, 16], theme + ' : collée à la liste');
    await p.evaluer("choisir('demo0')"); const v = await p.evaluer(vide); await clic(v.x, v.y); await p.voir(fermee('lire') + ' && choisi === null', theme + ' : un clic dans le vide la ferme et ne choisit plus personne');
    // un clic sur un agent puis aussitôt dans le vide : elle ne s'ouvre pas après coup
    await p.evaluer("cliquerAgent('demo0'); cliquerAgent(null)"); await dormir(500); assert.equal(await p.evaluer(ouverte('lire')), false, theme + ' : pas après coup');
    await ouvrir(); await glisser(-300, 150); r = await cadre(); assert.ok(r.ecart > 300 && r.y > 150, theme + ' : déplacée ' + JSON.stringify(r)); assert.equal(await p.evaluer(ouverte('lire')), true, theme + ' : la déplacer ne la ferme pas');
    await p.cliquer('#i-fermer'); await p.voir(fermee('lire'), 'fermée'); await ouvrir(); assert.deepEqual(await cadre(), r, theme + ' : elle revient à sa place');
    await glisser(r.ecart - 16 - 10, 16 - r.y + 10); r = await cadre(); assert.deepEqual([Math.round(r.ecart), Math.round(r.y), await p.evaluer('placeGardee')], [16, 16, null], theme + ' : lâchée près de la liste, elle s’y recolle');
    await p.evaluer('plier(true)'); r = await cadre(); assert.ok(r.ecart < 0 && r.droite < 1500, theme + ' : elle suit la liste repliée'); await p.evaluer('plier(false)'); await dormir(500);
    // l'agrandir par son coin, et relâcher hors de la fenêtre, ne la ferme pas
    r = await cadre(); await souris('mousePressed', r.droite - 4, r.bas - 4); await souris('mouseMoved', r.droite - 80, r.bas + 40); await souris('mouseReleased', r.droite - 120, r.bas + 60); await dormir(100); assert.equal(await p.evaluer(ouverte('lire')), true, theme + ' : agrandie');
    await p.evaluer("montrerCritere(filDe, '', true); filCritere.querySelector('textarea').value = 'Un texte commencé'"); await clic(v.x, v.y); await dormir(100); assert.equal(await p.evaluer(ouverte('lire')), true, theme + ' : un texte commencé la retient');
    await p.cliquer('#i-fermer'); await bien(theme + ' : fenêtre');
  }
  await visiter('geek'); await p.evaluer("void suivreAgent(derniers.find(a => mediasDemo(a.id).total > 4).id)"); await p.voir("lecture.open && lectureCorps.querySelectorAll('.medias:not([hidden]) .media').length === 4", 'ses images');
  await p.cliquer('#i-corps .media'); await p.voir(ouverte('visionneuse'), 'une image en grand'); await p.cliquer('#v-fermer'); await p.voir(fermee('visionneuse') + ' && lecture.open', 'la fenêtre de suivi reste'); await p.cliquer('#i-fermer');
  await visiter('light'); await p.evaluer("void suivreAgent('demo0')"); await p.voir('lecture.open && !!filVu', 'en Sérieux'); await p.evaluer("document.querySelector('#panneau > header').id = 'essai-vide'"); const h = await p.evaluer("(() => { const r = parId('essai-vide').getBoundingClientRect(); return { x: r.left + r.width / 3, y: r.top + 12 }; })()"); await clic(h.x, h.y); await p.voir(fermee('lire'), 'en Sérieux : un clic dans le vide');
  await bien('fenêtre de suivi');
});

test('Jeu : les bulles, le feu, le gardien, les liens, les boules de papier et l’horloge de Fun', { timeout: 60_000 }, async () => {
  const image = d => `[...images.keys()].some(k => k.startsWith('${d}'))`, aller = async demo => { await p.aller('about:blank'); await p.aller(`http://localhost:${port}/?demo=${demo}&theme=jeu`); await p.voir("champis.size > 0 && images.size > 5", demo); };
  await aller('feu'); await p.voir("feux.size > 0 && !!vigile", 'le feu et le gardien'); await p.voir("[...pannes.keys()].some(k => k.startsWith('horloge')) || images.size > 0 && !!HABIT.placeHorloge", 'l’horloge');
  await p.voir("[...bulles.keys()].some(k => /Animations.*claude|Animations.*codex/.test(k) && /CPU/.test(k) && /Unreal/.test(k))", 'la bulle dit son IA, sa charge et ses logiciels');
  await p.evaluer("survol = 'demo0'; reveiller()"); await p.voir("[...bulles.keys()].some(k => k.includes('|true|'))", 'la bulle en entier au survol'); await bien('feu');
  await aller('papier'); await p.voir('jets.length > 0', 'une boule de papier', 20_000); await bien('papier');
  await aller('groupe'); await p.evaluer("window.nbLiens = 0; { const vrai = liens; liens = (...a) => { const n = liste_.length; vrai(...a); nbLiens = Math.max(nbLiens, liste_.length - n); }; }"); await p.voir('nbLiens > 0', 'un trait relie les conversations'); await bien('groupe');
  await p.evaluer("window.vraieDemo2 = demo; demo = () => { const d = vraieDemo2(); d.agents = d.agents.slice(0, 1); Object.assign(d.agents[0], { etat: 'pause', genre: 'pause', depuis: Date.now() - 6e5 }); d.taches = [{ id: d.agents[0].id, nom: 'Fini', projet: d.agents[0].projet, equipe: 'claude', type: 'fini', t: Date.now() - 72e5, texte: 'Fini' }]; return d; }; relever()");
  await p.voir('champis.size === 0 && persos.size > 0', 'plus de champignon quand plus personne ne travaille, mais l’agent reste au feu'); await bien('clairière au repos');
});

test('Jeu : glisser la clairière, viser à la molette, et ouvrir l’Atelier par son établi', { timeout: 30_000 }, async () => {
  await clairiere('&replie'); const souris = (type, x, y, button = 'left', clickCount = 1) => p.envoyer('Input.dispatchMouseEvent', { type, x, y, button, clickCount }), clic = async (x, y, n = 1) => { for (const type of ['mousePressed', 'mouseReleased']) await souris(type, x, y, 'left', n); };
  const retour = "document.getElementById('recentrer').hidden", k = await p.evaluer('K'), { x, y } = await p.evaluer("(() => { const r = scene.getBoundingClientRect(); return { x: Math.round(r.left + r.width / 2), y: Math.round(r.bottom - 30) }; })()");
  for (const bouton of ['left', 'middle']) {
    await souris('mousePressed', x, y, bouton); await souris('mouseMoved', x + 60, y - 50, bouton); await souris('mouseMoved', x + 125, y - 80, bouton); await souris('mouseReleased', x + 125, y - 80, bouton); await p.voir('!' + retour, bouton + ' : la carte a bougé'); assert.equal(await p.evaluer(ouverte('atelier') + ' || lecture.open'), false, 'glisser ne clique pas');
    await p.envoyer('Input.dispatchMouseEvent', { type: 'mouseWheel', x, y: y - 200, deltaX: 0, deltaY: -240 }); await p.voir(`vue.K > ${k * 1.1}`, 'la molette agrandit la carte');
    await p.cliquer('#recentrer'); await p.voir(`${retour} && Math.abs(vue.K - ${k}) < .01`, "vue d'ensemble");
  }
  await p.cliquer('#plus'); await p.voir('vue.K > ' + k, 'zoom par bouton'); await p.cliquer('#recentrer'); await p.voir(`${retour} && Math.abs(vue.K - ${k}) < .01`, "vue d'ensemble"); await dormir(300);
  const etabli = await p.evaluer("(() => { const r = scene.getBoundingClientRect(); for (let y = r.bottom - 20; y > r.top + 200; y -= 8) for (let x = r.left + 330; x < r.right - 20; x += 8) if (document.elementFromPoint(x, y) === cv && HABIT.lieu((x - r.left) / vue.K - vue.CX, (y - r.top) / vue.K - vue.CY) === ouvrirAtelier) return { x: x + 4, y: y - 4 }; return null; })()"); assert.ok(etabli, "l'établi est sur la carte");
  await clic(etabli.x, etabli.y); await p.voir(ouverte('atelier'), "un clic sur l'établi ouvre l'Atelier"); await p.touche('Escape', 'Escape'); await p.voir(fermee('atelier'), 'Échap le ferme'); await bien('caméra de la clairière');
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
