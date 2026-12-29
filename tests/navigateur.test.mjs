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
  if (!/^(light|dark)$/.test(theme)) await p.voir(`(() => { const c = document.getElementById('${theme === 'jeu' ? 'j-carte' : 'jeu'}'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data, vues = new Set(); for (let i = 0; i < d.length; i += 4 * 997) vues.add(d[i] << 16 | d[i + 1] << 8 | d[i + 2]); return vues.size > 20; })()`, `${theme} : la pièce est dessinée`);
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
    assert.equal(await p.evaluer("document.querySelector('#vrs-repere b').textContent"), '2');
    await p.cliquer('#vrs-repere');
    const lire = sel => p.evaluer(`document.querySelector(${JSON.stringify(sel)}).innerText`);
    const texte = await lire('#versions');
    for (const s of ['1 j de retard','Sans PR','Conflit','À publier','À installer']) assert.ok(texte.includes(s),s);
    await p.evaluer("(()=>{const d=document.querySelector('#versions input[type=date]');d.value='';d.dispatchEvent(new Event('change'))})()");
    await p.cliquer('.vs-actualiser');
    assert.doesNotMatch(await lire('#versions'),/j de retard/);
    assert.equal(await p.evaluer("document.querySelectorAll('.vs-rang input').length"),2);
    assert.ok(await p.evaluer("document.querySelector('#regler').getBoundingClientRect().right <= innerWidth - 145 && document.getElementById('a-page').scrollWidth <= document.getElementById('a-page').clientWidth"));
    await p.cliquer('.vs-rang:has(input) .vs-grille');
    await p.cliquer('.vs-seul'); await p.cliquer('.vs-annuler');
    assert.equal(await p.evaluer("document.querySelectorAll('.vs-rang input').length"),2);
    await p.cliquer('.vs-rang input'); await p.cliquer('.vs-rang input:not(:checked)');
    assert.ok(await p.evaluer("document.querySelector('.vs-preparer').disabled"));
    await p.cliquer('.vs-fusion');
    assert.match(await lire('#vrs-dialogue'), /#42[\s\S]*#44/);
    assert.doesNotMatch(await lire('#vrs-dialogue'), /#43/);
    await p.cliquer('.vs-confirmer');
    await p.voir("document.querySelector('.vs-message').textContent.includes('#42, #44')",'fusions');
    assert.equal(await lire('#vrs-repere b'), '4');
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
  assert.deepEqual(await p.evaluer("[!!HABITS.jeu.da, HABITS.jeu.claire, !!HABITS.jeu.tete]"), [false, true, true], 'la Vallée garde ses villageois');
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

// Les vrais agents ont des noms et des actions de toutes tailles. Une étiquette trop longue a déjà figé toute l'app (Vallée, 1.6.0 à 1.8.1).
test('« Projets » dit où chaque projet en est resté, sans les essais jetables', { timeout: 60_000 }, async () => {
  await visiter('geek'); await p.cliquer('#ouvrir-avancement');
  await p.cliquer('#a-voir-taches');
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
  for (const theme of [...THEMES, 'la Vallée agrandie']) await t.test(theme, async () => {
    await visiter(theme === 'la Vallée agrandie' ? 'jeu' : theme); if (theme === 'la Vallée agrandie') await p.cliquer('#plus');
    for (const [nom, f] of Object.entries(CAS)) await donner(`${theme} : textes ${nom}`, f);
    await donner(theme + ' : personne', '() => {}'); await p.evaluer("window.demo = () => ({ ...vraieDemo(), agents: [], taches: [] }); relever()"); await dormir(300); await bien(theme + ' : pièce vide');
  });
});

// Relever une image réellement dessinée, en coordonnées de la page.
// Les pieds de chaque agent et du panneau doivent rester sur la carte visible.
async function positionsVallee() {
  await p.voir("document.querySelector('.j-score').offsetWidth && images.has('panneauMissions')", 'La Vallée est dessinée');
  return p.evaluer(`(() => {
    const toile = document.getElementById('j-carte'), r = toile.getBoundingClientRect(), c = toile.getContext('2d');
    const dessiner = c.drawImage, objets = {};
    c.drawImage = function (source, ...args) {
      dessiner.call(c, source, ...args);
      const sprite = [...images.values()].find(s => s.c === source);
      if (!sprite) return;
      const nom = sprite.cle === 'panneauMissions' ? 'panneau' : /^(b|d|ko)\\|/.test(sprite.cle) ? sprite.cle.split('|')[1] : '';
      if (!nom) return;
      const {e, f} = c.getTransform(), x = r.left + e / DPR, y = r.top + f / DPR;
      objets[nom] = { x, y, visible: document.elementFromPoint(x, y) === toile };
    };
    try { imageJeu(performance.now()); } finally { c.drawImage = dessiner; }
    return objets;
  })()`);
}

test('Jeu : tous les agents restent dans la Vallée quand on change de projet ou construit', { timeout: 60_000 }, async t => {
  // Comparer les positions au pixel près sans le balancement des combattants.
  await p.envoyer('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  t.after(() => p.envoyer('Emulation.setEmulatedMedia', { features: ANIMEE }));
  await p.aller(`http://localhost:${port}/?demo=village&theme=jeu`);
  const ici = await positionsVallee();
  assert.equal(await p.evaluer("document.querySelector('.v-carte')"), null);
  for (let i=0; i<10; i++) assert.ok(ici['demo'+i]?.visible, 'agent '+i+' sur la carte');
  const choisir = nom => p.evaluer(`(() => {
    const choix = document.querySelector('.v-nom select');
    choix.value = ${JSON.stringify(nom)};
    choix.dispatchEvent(new Event('change'));
    return choix.value;
  })()`);
  const xp = "document.querySelector('.v-nom small').textContent";
  assert.equal(await choisir('Clairière'), 'Clairière');
  assert.deepEqual(await positionsVallee(), ici);
  await p.cliquer('.v-auto');
  assert.equal(await choisir('Valbois'), 'Valbois');
  assert.equal(await p.evaluer("document.querySelector('.v-auto').getAttribute('aria-checked')"), 'true');
  await p.cliquer('.v-quete');
  await p.cliquer('#listes [data-fiche=valider]');
  await p.voir(xp + ".endsWith('100 XP')", 'La première quête donne 100 XP à Valbois');
  await p.cliquer('.v-barre > .v-or');
  await p.voir("document.querySelector('.v-construction').open && document.querySelector('.v-construction').innerText.trim().length > 20", 'Construire');
  await p.cliquer('[data-batiment=chateau]');
  await p.voir("[...images.keys()].some(k=>k.startsWith('chateauVallee|1'))", 'Château amélioré sur la carte');
  await p.cliquer('.v-barre > .v-or');
  await p.cliquer('.v-construction .v-fermer');
  await p.voir("!document.querySelector('.v-construction').open", 'Construire se ferme');
  await choisir('Clairière');
  assert.equal(await p.evaluer(xp), 'Hameau · 0 XP');
  assert.equal(await p.evaluer("document.querySelector('.v-auto').getAttribute('aria-checked')"), 'false');
  assert.deepEqual(await positionsVallee(), ici);
  await choisir('Valbois');
  assert.equal(await p.evaluer(xp), 'Village · 100 XP');
  assert.deepEqual(await positionsVallee(), ici);
  await bien('La Vallée et ses deux projets');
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
    await p.aller('about:blank'); await p.aller(`http://localhost:${port}/?demo=un&theme=${theme}`); await p.voir(theme === 'jeu' ? "images.has('panneauMissions')" : "persos.get('demo0')?.auBureau", theme);
    await p.evaluer("window.ouverts = []; { const vrai = geste; geste = (id, g, v) => { if (g === 'ouvrir') ouverts.push(id); else return vrai(id, g, v); }; }");
    const { x, y } = theme === 'jeu' ? await positionsVallee().then(o => ({ x: o.demo0.x, y: o.demo0.y - 60 })) : await p.evaluer("(() => { const r = cv.getBoundingClientRect(), [a, b] = sommet(persos.get('demo0')), v = vue; return { x: r.left + (a + v.CX) * v.K, y: r.top + (b + 90 + v.CY) * v.K }; })()");
    await souris('mouseMoved', x, y); await p.voir("survol === 'demo0'", theme + ' : survol');
    await clic(x, y); await p.voir("lecture.open && filDe === 'demo0'", theme + ' : la fenêtre de l’agent');
    vu[theme] = await p.evaluer("[choisi, enTete, document.querySelector('#listes li.vise .corps').dataset.id, document.getElementById('i-titre').textContent, [...lectureGestes.querySelectorAll('button')].map(b => b.textContent).join(), !!document.getElementById('j-dialogue')?.checkVisibility()].join(' | ')");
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
  const ouvrir = async () => { await p.evaluer("void suivreAgent('demo0')"); await p.voir("lecture.open && !!filVu", 'la fenêtre'); }, vide = "(() => { const r = scene.getBoundingClientRect(); const libre = (x, y) => document.elementFromPoint(x, y)?.tagName === 'CANVAS' && (!JEU ? !sous({ clientX: x, clientY: y }) : (parId('j-carte').dispatchEvent(new PointerEvent('pointermove', { clientX: x, clientY: y })), parId('j-carte').style.cursor === 'grab')); for (let y = r.bottom - 40; y > r.top; y -= 20) for (let x = r.left + 340; x < r.left + 1000; x += 20) if (libre(x, y)) return { x, y }; })()";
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
  const image = d => `[...images.keys()].some(k => k.startsWith('${d}'))`, aller = async demo => { await p.aller('about:blank'); await p.aller(`http://localhost:${port}/?demo=${demo}&theme=jeu`); await p.voir("images.has('panneauMissions')", demo); };
  await aller('feu'); for (const d of ['feu|', 'horloge|', 'd|gardien']) await p.voir(image(d), d);
  await p.voir("[...bulles.keys()].some(k => /Animations.*claude|Animations.*codex/.test(k) && /CPU/.test(k) && /Unreal/.test(k))", 'la bulle dit son IA, sa charge et ses logiciels');
  await p.evaluer("survol = 'demo0'; reveiller()"); await p.voir("[...bulles.keys()].some(k => k.includes('|true|'))", 'la bulle en entier au survol'); await bien('feu');
  await aller('papier'); await p.voir(image('vifpapier'), 'une boule de papier', 20_000); await bien('papier');
  await aller('groupe'); await p.evaluer("window.nbLiens = 0; { const vrai = liens; liens = (...a) => { const n = liste_.length; vrai(...a); nbLiens = Math.max(nbLiens, liste_.length - n); }; }"); await p.voir('nbLiens > 0', 'un trait relie les conversations'); await bien('groupe');
  await p.evaluer("window.vraieDemo2 = demo; demo = () => { const d = vraieDemo2(); d.agents = d.agents.slice(0, 1); Object.assign(d.agents[0], { etat: 'pause', genre: 'pause', depuis: Date.now() - 6e5 }); d.taches = [{ id: d.agents[0].id, nom: 'Fini', projet: d.agents[0].projet, equipe: 'claude', type: 'fini', t: Date.now() - 6e5, texte: 'Fini' }]; return d; }; images.clear(); relever()");
  await p.voir(image('tenteCamp') + ' && !' + image('chateau|'), 'plus de château quand plus personne ne travaille, mais le coffre reste'); await bien('coffre sans château');
});

test('Jeu : glisser la Vallée, viser avec la molette et cliquer sans faire marcher de héros', { timeout: 30_000 }, async () => {
  await p.aller(`http://localhost:${port}/?demo=un&theme=jeu`);
  const { panneau } = await positionsVallee();
  assert.equal(await p.evaluer("[...images.keys()].some(k => k.includes('heros'))"), false);
  const k = await p.evaluer('K'), x = Math.round(panneau.x), y = Math.round(panneau.y - 100*k);
  const souris = (type, x, y, button = 'left', clickCount = 1) => p.envoyer('Input.dispatchMouseEvent', { type, x, y, button, clickCount });
  const clic = async (x, y, n = 1) => { for (const type of ['mousePressed', 'mouseReleased']) await souris(type, x, y, 'left', n); };
  const retour = "document.getElementById('recentrer').hidden", ferme = "document.getElementById('j-dialogue').hidden";
  for (const bouton of ['left', 'middle']) {
    await souris('mousePressed', x, y, bouton);
    await souris('mouseMoved', x - 125, y + 80, bouton);
    await souris('mouseReleased', x - 125, y + 80, bouton);
    await p.voir('!' + retour, 'La carte a bougé');
    assert.ok(await p.evaluer(ferme), 'Le glissement ne déclenche pas de clic');
    await p.envoyer('Input.dispatchMouseEvent', { type: 'mouseWheel', x: x - 125, y: y + 80, deltaX: 0, deltaY: -240 });
    await p.voir(`K > ${k * 1.46}`, 'La molette agrandit la carte');
    await clic(x - 125, y + 80);
    await p.voir(`!${ferme} && document.querySelector('#j-dialogue h2').textContent === 'Panneau des missions'`, 'Le panneau reste sous la souris');
    await p.touche('Escape', 'Escape');
    if (bouton === 'left') await p.touche('0', 'Digit0');
    else { await clic(x, y - 180); await clic(x, y - 180, 2); }
    await p.voir(`${retour} && K === ${k}`, 'Retour à la vue initiale');
  }
  await bien('Caméra de la Vallée');
  const initial = await p.evaluer('K');
  await souris('mousePressed', x, y);
  await souris('mouseMoved', x + 80, y);
  await souris('mouseReleased', x + 80, y);
  await p.voir('!' + retour, 'Glissement avant le zoom par bouton');
  await p.cliquer('#plus');
  await p.voir('K > ' + initial, 'Zoom par bouton');
  await p.cliquer('#recentrer');
  await p.voir(`${retour} && K === ${initial}`, 'Vue d’ensemble de la Vallée');
  await bien('Boutons de la caméra');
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

test('versions : Git et la publication restent distincts par projet et par dépôt', async t => {
  t.after(() => p.envoyer('Emulation.clearDeviceMetricsOverride'));
  await p.envoyer('Emulation.setDeviceMetricsOverride',{width:744,height:512,mobile:false,deviceScaleFactor:1});
  await visiter('geek');
  await p.cliquer('#ouvrir-avancement');
  await p.voir("document.querySelector('.a-bilan .suivi-git')", 'état de la branche');
  await p.evaluer(`{
    const depots = [
      {nom:'Serveur', branche:'dev', suivi:'origin/dev', etat:'a_jour', publication:{version:'v2.1',etat:'incluse',pr:3}},
      {nom:'Client', branche:'main', etat:'retard', retard:4, publication:{version:'v1.0',etat:'exacte',pr:0}},
      {nom:'Outils', branche:'test', etat:'inconnu', publication:{version:'v3.0',perimee:true}},
      {nom:'Docs', etat:'local', publication:{locale:true,tag:'v0.9'}}
    ];
    suiviDemo = () => [{projet:'Projet A',depots},{projet:'Projet B',depots:[]},{projet:'Sans activité',depots:[{nom:'Test',etat:'sans_suivi',publication:{aucune:true}}]}];
    suivreProjets();
  }`);
  const lignes = sel => p.evaluer(`[...document.querySelectorAll('${sel} .suivi-depot')].map(e => [e.querySelector('.suivi-git')?.textContent,e.querySelector('.suivi-version')?.textContent])`);
  const attendu = await lignes('[data-bilan="Projet A"]');
  assert.equal(attendu.length,4);
  assert.match(attendu[0][0],/À jour/);
  assert.match(attendu[0][1],/v2.1.*incluse.*3 PR à publier/);
  assert.match(attendu[1][0],/4 à récupérer/);
  assert.match(attendu[1][1],/v1.0.*même révision.*0 PR à publier/);
  assert.match(attendu[2][0],/À vérifier/);
  assert.match(attendu[2][1],/v3.0.*à vérifier/);
  assert.match(attendu[3][1],/tag local v0.9/);
  assert.match((await lignes('[data-bilan="Sans activité"]'))[0][1],/Aucune sur GitHub/);
  await p.cliquer('[data-bilan="Projet A"]');
  assert.equal(await p.evaluer("document.querySelector('.a-depots').options.length"),4);
  await p.evaluer("document.querySelector('.a-depots').selectedIndex=1;document.querySelector('.a-depots').dispatchEvent(new Event('change'))");
  assert.match(await p.evaluer("parId('a-versions').innerText"),/4 à récupérer/);
  await p.cliquer('[data-projet="Projet B"]');
  await p.voir("document.querySelector('#a-historique .a-conversation')", 'historique même sans Git');
  assert.doesNotMatch(await p.evaluer("parId('a-fiche').innerText"), /Git|commiter|récupérer|envoyer|publier|publication/i);
  assert.equal(await p.evaluer("document.querySelectorAll('#a-fiche :is(.a-git,.a-depot,.suivi-depot)').length"),0);
  assert.ok(await p.evaluer("parId('a-page').scrollWidth <= parId('a-page').clientWidth"));
  await p.cliquer('#regler'); await p.cliquer('#g-o-projets');
  await p.voir("document.querySelector('#g-projets .suivi-depot')", 'états dans les réglages');
  assert.deepEqual(await lignes('[data-suivi="Projet A"]'), attendu);
  assert.ok(await p.evaluer("parId('g-corps').scrollWidth <= parId('g-corps').clientWidth"));
  assert.equal(await p.evaluer("performance.getEntriesByType('resource').some(r => r.name.endsWith('/api/suivi-projets'))"),false);
  await p.cliquer('#g-fermer');
  await bien('versions par projet');
});

test('Projets : filtrer, parcourir les conversations et distinguer commits, fichiers et arrivées', async () => {
  await p.aller(`http://localhost:${port}/?demo=calme&theme=geek&replie`);
  await p.voir("gitVu.some(g => g.projet === 'Projet C' && g.modifs === 1)", 'projets de la démo Windows');
  assert.equal(await p.evaluer("parId('ouvrir-avancement').textContent.trim()"), 'Projets');
  await p.cliquer('#ouvrir-avancement');
  const choisir = lettre => p.cliquer('[data-projet="Projet ' + lettre + '"]');
  await choisir('A');
  await p.cliquer('[data-fiche=detail]');
  await p.voir("document.querySelector('.a-conversation') && document.querySelector('.a-envoye')", 'conversations et historique du dépôt');
  const texte = sel => p.evaluer(`document.querySelector('${sel}').textContent`);
  assert.equal(await p.evaluer("document.querySelectorAll('.a-conversation').length"), 8);
  await p.cliquer('[data-fiche=apres]');
  assert.match(await texte('#a-historique'), /Plan de la première mission/);
  await p.cliquer('[data-fiche=avant]');
  assert.doesNotMatch(await texte('#a-historique'), /Plan de la première mission/);
  await p.cliquer('[data-fiche=entrants]');
  assert.equal(await p.evaluer("document.querySelectorAll('.a-entrant').length"), 2);
  await choisir('C');
  await p.cliquer('[data-fiche=detail]');
  await p.cliquer('[data-fiche=modifs]');
  assert.match(await texte('.a-journal'), /Source\/Menu.cpp/);
  await choisir('B');
  await p.cliquer('[data-fiche=detail]');
  assert.equal(await p.evaluer("document.querySelectorAll('.a-journal .a-local').length"),3);
  await p.evaluer("parId('a-filtre').value = 'projet k'; parId('a-filtre').dispatchEvent(new Event('input'))");
  assert.equal(await p.evaluer("document.querySelectorAll('#a-projets [data-projet]:not([data-projet=\"\"])').length"),1);
  await choisir('K');
  assert.ok(await p.evaluer("document.querySelector('.a-conversation') && !document.querySelector('.a-depot')"));
  await bien('Projets');
  await p.cliquer('.a-conversation');
  assert.match(await texte('#info'), /Conversation simulée/);
  assert.equal(await p.evaluer("performance.getEntriesByType('resource').some(r => /api\\/(historique-git|conversations-projet)/.test(r.name))"), false);
  p.sain('conversation simulée');
});

test('Projets : depuis Versions, changer de projet, réunir les conversations et isoler les actions', async () => {
  await p.aller(`http://localhost:${port}/?demo=calme&theme=geek&replie&versions`);
  await p.voir("document.querySelector('#versions .vs-preparer')?.checkVisibility()", 'fiche Open Space');
  const texte = () => p.evaluer("parId('a-fiche').innerText");
  assert.match(await texte(), /2 PR à publier[\s\S]*Filtres du journal[\s\S]*Suivi des versions par projet/);
  assert.equal(await p.evaluer("document.querySelectorAll('#versions .vs-rang').length"),4);
  await p.cliquer('[data-projet="ÉCHO"]');
  assert.match(await texte(), /1 PR à publier[\s\S]*grappin[\s\S]*Éclairage/);
  assert.doesNotMatch(await texte(), /Fusionner la sélection|Préparer la version|Installé|Filtres du journal/);
  await p.cliquer('[data-projet="Shuren"]');
  assert.match(await texte(), /tag local v0.4.0/);
  await p.cliquer('[data-projet="Notes"]');
  assert.match(await texte(), /Relecture des notes/);
  assert.doesNotMatch(await texte(), /Versions|Git|publi|PR |grappin/i);
  await p.cliquer('[data-projet=""]');
  assert.match(await texte(), /Versions des projets[\s\S]*Conversations/);
  assert.deepEqual(await p.evaluer("[...document.querySelectorAll('.a-nom-fil small')].map(e=>e.textContent)"),['Open Space','ÉCHO','Shuren']);
  await p.cliquer('#vrs-repere');
  assert.match(await texte(), /Fusionner la sélection/);
  await bien('sélecteur de projets');
});

test('versions : le compteur suit uniquement les PR fusionnées, même avec le focus dans le panneau', async () => {
  await p.aller(`http://localhost:${port}/?suivi`);
  // Le moteur d'essai interdit /api/versions. Simuler ses réponses et les minutes dans cette page seule.
  await p.evaluer(`{
    accueilFerme = true; if (accueil.open) accueil.close();
    const origine = window.fetch, intervalle = window.setInterval;
    window.suivi = { lectures:0, ecritures:0, changements:[
      { type:'pr', numero:5, branche:'essai', sha:'abc', titre:'Ouverte', etat:'prete' },
      { type:'branche', branche:'autre', sha:'def', titre:'Sans PR' },
      { type:'commit', sha:'123', titre:'Envoi direct' }
    ] };
    window.fetch = async (url, options) => {
      if (url !== '/api/versions') return origine(url, options);
      if (JSON.parse(options.body).geste !== 'lire') suivi.ecritures++;
      suivi.lectures++;
      return Response.json(suivi.panne ? {erreur:'GitHub indisponible'} : {
        lecture:suivi.lectures, heure:Date.now(), installee:'1.0.0', publiee:'1.1.0',
        ecriture:true, main:'123', changements:suivi.changements
      });
    };
    window.setInterval = (f, ms, ...args) => {
      if (ms === 60000) { suivi.minute = f; return 0; }
      return intervalle(f, ms, ...args);
    };
    document.documentElement.setAttribute('data-versions','');
    const script = document.createElement('script');
    script.src = '/versions.js';
    script.onload = () => { window.setInterval = intervalle; };
    document.body.append(script);
  }`);
  const compteur = "document.querySelector('#vrs-repere b')?.textContent";
  await p.voir("suivi.lectures === 1 && document.querySelector('#vrs-repere b')", 'premier relevé');
  assert.equal(await p.evaluer(compteur),'0');
  await p.evaluer("suivi.changements.push({type:'fusion',numero:4,sha:'456',titre:'Fusionnée'})");
  await p.cliquer('#vrs-repere');
  await p.voir(`${compteur} === '1'`, 'relecture dès l’ouverture');
  await p.cliquer('.vs-rang input');
  await p.evaluer("suivi.changements.push({type:'fusion',numero:6,sha:'789',titre:'Autre fusion'}); suivi.minute()");
  await p.voir(`${compteur} === '2'`, 'compteur mis à jour avec le focus');
  assert.ok(await p.evaluer("document.activeElement.matches('.vs-rang input:checked')"));
  await p.evaluer("suivi.panne = true; suivi.minute()");
  await p.voir("document.querySelector('.vs-message').innerText.includes('indisponible')", 'panne signalée');
  assert.equal(await p.evaluer(compteur),'2');
  assert.ok(await p.evaluer("document.querySelector('.vs-fusion').disabled"));
  await p.evaluer("suivi.panne = false; suivi.changements.splice(3); suivi.minute()");
  await p.voir(`${compteur} === '0'`, 'publication et retour de GitHub');
  await p.cliquer('.vs-fusion');
  await p.evaluer("suivi.changements[0].sha = 'nouveau'");
  await p.cliquer('.vs-confirmer');
  await p.voir("!document.querySelector('#vrs-dialogue').open && document.querySelector('.vs-message').textContent.includes('changé')", 'révision obsolète refusée');
  assert.equal(await p.evaluer('suivi.ecritures'),0);
  await p.cliquer('.vs-preparer');
  await p.evaluer(`document.querySelector('#vrs-dialogue textarea').value = 'Notes en cours';
    suivi.changements.push({type:'fusion',numero:7,sha:'321',titre:'Pendant la rédaction'}); suivi.minute()`);
  await p.voir(`${compteur} === '1'`, 'compteur pendant la rédaction');
  assert.equal(await p.evaluer("document.querySelector('#vrs-dialogue textarea').value"),'Notes en cours');
  await p.cliquer('.vs-annuler');
  await p.cliquer('.vs-titre');
  await p.evaluer("suivi.changements.pop(); suivi.minute()");
  await p.voir(`${compteur} === '0'`, 'compteur même panneau fermé');
  await bien('suivi automatique des versions');
});
