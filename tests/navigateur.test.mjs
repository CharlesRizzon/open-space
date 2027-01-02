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
const THEMES = [...new Set([...html.matchAll(/data-theme-choix="?([a-z-]+)/g)].map(m => m[1]))];
let moteur, port, p;
test.before(async () => {
  moteur = spawn(...MOTEUR, { cwd: ici, env: { ...process.env, BUREAU_APP: '1', BUREAU_DONNEES: path.join(D, 'donnees'), CLAUDE_CONFIG_DIR: path.join(D, 'claude'), CODEX_HOME: path.join(D, 'codex'), BUREAU_ANTIGRAVITY: path.join(D, 'antigravity') }, stdio: ['pipe', 'pipe', 'inherit'] });
  let r = ''; moteur.stdout.setEncoding('utf8').on('data', d => { port ||= (r += d).match(/^PORT (\d+)/m)?.[1]; }); await attendre(() => port, 'le moteur ne démarre pas');
  p = await ouvrirEdge(path.join(D, 'edge'));
});
test.after(async () => { await p?.fermer(); moteur?.kill(); await dormir(500); fs.rmSync(D, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 }); });

const ouverte = id => `document.getElementById('${id}').open`, fermee = id => `!document.getElementById('${id}').open`;
// Une erreur pendant un relevé n'arrive pas jusqu'à la console : la page dit seulement qu'elle a perdu la connexion.
const PALETTES = ['iris', 'nacre', 'lagon', 'argile', 'fjord', 'sauge', 'velours'];
const enSerieux = t => PALETTES.includes(t);
const habille = t => enSerieux(t) ? `document.documentElement.dataset.ton === '${t}'` : `document.documentElement.dataset.theme === '${t}'`;
const bien = async ou => { p.sain(ou); assert.equal(await p.evaluer(`document.getElementById('info').hidden ? '' : document.getElementById('info').textContent`), '', ou); };
// Un texte commencé dans la fiche : la demande de relais, modifiée puis remise comme elle était.
const commencerTexte = async () => { await p.evaluer('void suivreAgent(filDe, null, true)'); await p.voir('filRelais && !!filVu && !zoneReponse.hidden', 'la demande de relais'); await p.evaluer("champReponse.value = 'Un texte commencé'; champReponse.focus()"); };
const finirTexte = async () => { await p.evaluer('champReponse.value = DEMANDE; void suivreAgent(filDe)'); await p.voir('!filRelais && !!filVu', 'la fiche sans relais'); };
async function choisirPalette(ton) {
  await p.cliquer('#regler');
  await p.cliquer(`#reglages [data-theme-choix=${ton}]`);
  await p.voir(habille(ton) + ` && document.querySelector('#reglages [data-theme-choix=${ton}][aria-pressed=true]')`, ton);
  await p.cliquer('#g-fermer');
}
async function visiter(theme) {
  await p.aller(`http://localhost:${port}/?demo&theme=${theme}`);
  await p.voir(`${habille(theme)} && !!document.querySelector('#listes li')`, `${theme} : la liste des agents`);
  if (!enSerieux(theme)) await p.voir(`(() => { const c = document.getElementById('jeu'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data, vues = new Set(); for (let i = 0; i < d.length; i += 4 * 997) vues.add(d[i] << 16 | d[i + 1] << 8 | d[i + 2]); return vues.size > 20; })()`, `${theme} : la pièce est dessinée`);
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

test('Nouvelle tâche : garder seulement si une idée est écrite', async () => {
  await visiter('iris');
  await p.cliquer('#nouvelle'); await p.cliquer('#l-idee');
  const avant = await p.evaluer('fileDemo');
  const visible = () => p.evaluer("parId('l-garder').checkVisibility()");
  assert.equal(await visible(), false);
  await p.touche('Enter', 'Enter', 2);
  await p.envoyer('Input.insertText', { text:'  \n' });
  assert.equal(await visible(), false);
  await p.touche('Enter', 'Enter', 2);
  assert.deepEqual(await p.evaluer('fileDemo'), avant);
  assert.ok(await p.evaluer("lanceur.open && !parId('l-lancer').disabled"));
  await p.envoyer('Input.insertText', { text:'A' });
  assert.equal(await visible(), true);
  await p.evaluer('idee.select()'); await p.envoyer('Input.insertText', { text:'' });
  assert.equal(await visible(), false);
  await bien('idée vide');
});

test('Idées en attente : corbeille au survol, suppression et annulation sans perdre le brouillon', async () => {
  await visiter('nacre');
  await p.cliquer('#nouvelle'); await p.cliquer('#l-projet label:has(input[value="Projet B"])');
  await p.cliquer('#l-idee'); await p.envoyer('Input.insertText', { text:'Autre idée' });
  const avant = await p.evaluer('fileDemo.map(n => n.id)');
  const cible = await p.evaluer("fileDemo.find(n => n.projet === 'Projet B').id");
  const visible = () => p.evaluer("listeIdees.querySelector('.l-supprimer')?.checkVisibility({ opacityProperty:true, visibilityProperty:true })");
  assert.equal(await visible(), false);
  const point = await p.evaluer("(() => { const r = listeIdees.firstChild.getBoundingClientRect(); return {x:r.x+30,y:r.y+20}; })()");
  await p.envoyer('Input.dispatchMouseEvent', { type:'mouseMoved', ...point });
  assert.equal(await visible(), true);
  await p.evaluer("window.initial = envoyer; envoyer = async () => false");
  await p.cliquer('#l-liste .l-supprimer');
  assert.ok(await p.evaluer("erreurLanceur.textContent && listeIdees.children.length === 1"));
  await p.evaluer('envoyer = initial');
  await p.cliquer('#l-liste .l-supprimer');
  assert.ok(await p.evaluer("lanceur.open && !noteOuverte && idee.value === 'Autre idée' && parId('l-vide').checkVisibility() && parId('l-nombre').innerText === '0'"));
  assert.deepEqual(await p.evaluer('fileDemo.map(n => n.id)'), avant.filter(id => id !== cible));
  await p.cliquer('#l-annuler');
  assert.deepEqual(await p.evaluer('fileDemo.map(n => n.id).sort()'), avant.sort());
  assert.ok(await p.evaluer("listeIdees.children.length === 1 && idee.value === 'Autre idée' && parId('l-annuler').hidden"));
  await bien('corbeille');
});

test('Idées en attente : enchaîner, retrouver par projet et modifier sans lancer un agent', async () => {
  await visiter('iris');
  await p.evaluer("window.gestesIdees = []; window.gesteInitial = envoyer; envoyer = (...args) => { gestesIdees.push(args[0]); return gesteInitial(...args); }");
  await p.cliquer('#nouvelle'); await p.cliquer('#l-projet label:has(input[value="Projet A"])');
  await p.cliquer('#l-avec [data-equipe=codex]');
  const saisir = text => p.envoyer('Input.insertText', { text }), premiere = 'Revoir la carte\nAfficher les chemins découverts', seconde = 'Tester la météo';
  const notes = () => p.evaluer("fileDemo.slice(-2).map(n => [n.projet, n.equipe, n.texte])");
  assert.ok(await p.evaluer("idee.checkVisibility() && parId('l-dicter').checkVisibility() && !document.querySelector('#l-noter,#ir-clavier') && !parId('l-avec').hidden && parId('l-lancer').innerText === 'Ouvrir dans Codex' && getComputedStyle(choixProjet).display === 'flex'"));
  await p.cliquer('#l-idee'); await saisir(premiere);
  assert.equal(await p.evaluer("getComputedStyle(parId('l-lancer')).backgroundImage"), 'none', 'quand on écrit une idée, ouvrir est secondaire');
  await p.cliquer('#l-suite');
  await p.voir("lanceur.open && document.activeElement === idee && !idee.value && carnet.checkVisibility()", 'prêt à noter la suite');
  assert.equal(await p.evaluer("listeIdees.firstChild.querySelector('.l-texte').textContent"), premiere);
  await saisir(seconde); await p.touche('Enter', 'Enter', 2); await p.voir(fermee('lanceur'), 'Ctrl + Entrée garde et ferme');
  assert.deepEqual(await notes(), [premiere, seconde].map(t => ['Projet A', 'codex', t]));
  await p.cliquer('#nouvelle'); await p.cliquer('#l-projet label:has(input[value="Projet B"])');
  assert.ok(await p.evaluer("!listeIdees.textContent.includes('météo') && listeIdees.textContent.includes('sauvegarde')"));
  await p.cliquer('#l-projet label:has(input[value="Projet A"])');
  assert.deepEqual(await p.evaluer("[parId('l-nombre').innerText, parId('l-pour').innerText, listeIdees.firstChild.querySelector('small').innerText.trim(), listeIdees.firstChild.querySelector('time').innerText]"), ['4','Projet A','Codex','À l’instant']);
  await p.cliquer('#l-liste button:first-child'); await p.voir("idee.value === 'Tester la météo' && equipeChoisie() === 'codex'", 'reprise');
  await p.evaluer('idee.select()'); await saisir('Ajouter du brouillard');
  await p.evaluer('envoyer = async () => false'); await p.cliquer('#l-garder');
  await p.voir("lanceur.open && erreurLanceur.textContent && idee.value === 'Ajouter du brouillard'", 'texte intact après échec');
  await p.evaluer('envoyer = (...args) => { gestesIdees.push(args[0]); return gesteInitial(...args); }');
  await p.cliquer('#l-garder'); await p.voir(fermee('lanceur'), 'modification enregistrée');
  assert.deepEqual(await notes(), [premiere, 'Ajouter du brouillard'].map(t => ['Projet A', 'codex', t]));
  assert.deepEqual(await p.evaluer('gestesIdees'), ['noter', 'noter', 'noter']);
  await bien('idées en attente');
});

test('Idées en attente : liste longue, anciens formats et brouillon protégé', async t => {
  t.after(() => p.envoyer('Emulation.clearDeviceMetricsOverride'));
  await p.envoyer('Emulation.setDeviceMetricsOverride', { width: 1100, height: 800, deviceScaleFactor: 1, mobile: false });
  await visiter('nacre');
  await p.cliquer('#nouvelle');
  await p.voir("projetsLanceur.size && !parId('l-garder').disabled", 'dossiers chargés');
  await p.evaluer("travailVu.file = Array.from({length: 40}, (_,i) => ({id:'exemple' + i, texte:'A'.repeat(300), projet:projetChoisi(), equipe:'codex'})); montrerIdees()");
  const listeLongue = "listeIdees.children.length === 40 && listeIdees.scrollHeight > listeIdees.clientHeight && listeIdees.scrollWidth <= listeIdees.clientWidth && !listeIdees.querySelector('time').textContent";
  assert.ok(await p.evaluer(listeLongue + " && listeIdees.querySelector('.ir-portrait').checkVisibility()"), 'Nacre affiche les portraits');
  // Vérifier aussi la mise en page sans portrait avant l’application du thème.
  assert.ok(await p.evaluer(`(() => {
    const racine = document.documentElement, sillage = racine.dataset.sillage;
    delete racine.dataset.sillage;
    try { return ${listeLongue} && !listeIdees.querySelector('.ir-portrait').checkVisibility(); }
    finally { racine.dataset.sillage = sillage; }
  })()`), 'liste sans portraits');
  await p.cliquer('#l-idee'); await p.envoyer('Input.insertText', {text:'Ne pas perdre cette idée'});
  assert.ok(await p.evaluer("[...listeIdees.children].every(ligne => ligne.querySelector('.l-reprendre').disabled) && !parId('l-garder').disabled && idee.value === 'Ne pas perdre cette idée'"));
  await p.cliquer('#l-fermer'); await bien('liste longue');
});

test('Nouvelle tâche : projet consulté, dictée explicite et reclassement sans perte', async () => {
  await visiter('iris');
  await p.evaluer("window.ordresNote = []; window.chrome.webview = {postMessage: m => ordresNote.push(m)}; choisi = derniers.find(a => a.projet === 'Projet B').id");
  const cible = "projetChoisi()";
  assert.ok(await p.evaluer("!document.querySelector('#noter-idee,#note-rapide')"));
  await p.evaluer("iaDemo.forEach(ia => ia.active = false)");
  await p.cliquer('#nouvelle');
  await p.voir(cible + " === 'Projet B'", 'agent sélectionné');
  await p.evaluer("parId('l-dicter').click()");
  assert.deepEqual(await p.evaluer("ordresNote"), []);
  await p.cliquer('#l-dicter');
  assert.deepEqual(await p.evaluer("[ordresNote, document.activeElement.id]"), [['dicterIdee'], 'l-idee']);
  await p.envoyer('Input.insertText', {text:'Retrouver sa route'});
  await p.cliquer('#l-projet label:has(input[value="Projet A"])');
  await p.evaluer('choisi = null');
  await p.cliquer('#l-fermer'); await p.cliquer('#nouvelle');
  await p.voir(cible + " === 'Projet A' && idee.value === 'Retrouver sa route'", 'brouillon');
  await p.evaluer("window.sauverNote = envoyer; envoyer = async () => false");
  await p.cliquer('#l-garder');
  await p.voir("lanceur.open && parId('l-erreur').textContent && idee.value === 'Retrouver sa route'", 'brouillon conservé en échec');
  await p.evaluer('envoyer = sauverNote');
  await p.cliquer('#l-garder'); await p.voir(fermee('lanceur'), 'note gardée');
  assert.deepEqual(await p.evaluer("[fileDemo.at(-1).projet,fileDemo.at(-1).texte,fileDemo.at(-1).equipe,ordresNote]"), ['Projet A','Retrouver sa route','',['dicterIdee']]);
  await p.cliquer('#nouvelle');
  await p.voir("lanceur.open && !idee.value && parId('l-garder').textContent === 'Garder pour plus tard'", 'brouillon vidé après enregistrement');
  p.sain('nouvelle tâche');
});

test('Nouvelle tâche : recherche parmi les projets, accents et vue Projets', async () => {
  await visiter('nacre');
  await p.evaluer("allerOnglet('avancement'); afficherProjet('Projet B')");
  await p.voir("fichesProjets.nom === 'Projet B' && suiviLu", 'suivi des projets chargé');
  await p.evaluer("for (let i=0;i<8;i++) suiviProjets.set('Étage ' + i, [])");
  // Depuis Projets, l’app peut ouvrir Nouvelle tâche par le raccourci global.
  await p.evaluer('ouvrirLanceur()');
  await p.voir("projetChoisi() === 'Projet B' && !parId('l-filtre').hidden && choixProjet.querySelector('label input')?.value === projetsLanceur.keys().next().value", 'fiche sélectionnée sans changer l’ordre');
  await p.cliquer('#l-filtre');
  await p.envoyer('Input.insertText', { text:'etage 7' });
  assert.ok(await p.evaluer("parId('l-dicter').disabled && choixProjet.querySelectorAll('label:not([hidden])').length === 1 && choixProjet.querySelector('label:not([hidden]) input').value === 'Étage 7'"));
  await p.cliquer('#l-projet label:not([hidden])');
  assert.ok(await p.evaluer("projetChoisi() === 'Étage 7' && idee.placeholder.includes('Étage 7') && parId('l-garder').textContent === 'Garder pour plus tard' && !parId('l-dicter').disabled"));
  await p.cliquer('#l-fermer'); await bien('recherche de projet');
});

test('Dictée sans fenêtre native : curseur dans l’idée et raccourci Windows', async () => {
  await visiter('iris'); await p.cliquer('#nouvelle');
  await p.voir("!parId('l-garder').disabled", 'prêt');
  assert.match(await p.evaluer("parId('l-voix').innerText"), /Microsoft/);
  await p.cliquer('#l-dicter');
  assert.ok(await p.evaluer("document.activeElement === idee && aideDictee.innerText.includes('Win + H')"));
  await p.cliquer('#l-fermer'); await bien('dictée');
});

test('Idées en attente : sans IA disponible, seule la prise de notes est possible', async () => {
  await visiter('geek'); await p.cliquer('#nouvelle');
  await p.evaluer("iaActives = []; choisirEquipe();");
  await p.cliquer('#l-idee'); await p.envoyer('Input.insertText', { text: 'Prévoir une carte' });
  assert.ok(await p.evaluer("parId('l-lancer').disabled && !parId('l-garder').disabled"));
  await p.cliquer('#l-garder'); await p.voir(fermee('lanceur'), 'gardée sans IA');
  assert.deepEqual(await p.evaluer("[fileDemo.at(-1).equipe, fileDemo.at(-1).texte]"), ['', 'Prévoir une carte']);
  await p.evaluer('notesToutes = true; dessinerNotes()');
  const id = await p.evaluer('fileDemo.at(-1).id');
  await p.cliquer(`#notes .n-corps[data-note="${id}"]`);
  assert.ok(await p.evaluer(`!zoneNotes.querySelector('[data-fait=lancerNote][data-note="${id}"]')`));
  await p.cliquer(`#notes .gestes [data-fait=modifier][data-note="${id}"]`);
  await p.voir("idee.value === 'Prévoir une carte' && !!equipeChoisie()", 'reprise avec une IA disponible');
  await p.cliquer('#l-fermer'); await bien('idée sans IA');
});

test('Nouvelle tâche met à jour la branche principale, et confie une autre branche à un agent', async () => {
  await visiter('nacre');
  const [principal, travail] = await p.evaluer("gitVu.filter(g => g.retard).map(g => g.projet)"), choisir = nom => p.cliquer(`#l-projet label:has(input[value="${nom}"])`), lire = () => p.evaluer("parId('l-base').hidden ? '' : parId('l-branche').innerText.replace(/\\s+/g, ' ').trim()");
  await p.cliquer('#nouvelle'); await p.voir('projetsLanceur.size >= 3', 'les projets');
  await p.evaluer('iaActives = []'); await choisir(principal); assert.match(await lire(), /Mettre à jour$/, 'même sans IA pour ce projet');
  await choisir(travail); assert.equal(await lire(), ''); await p.evaluer("iaActives = ['claude', 'codex']");
  await choisir(principal); assert.match(await lire(), /^main · \d+ commits à récupérer Mettre à jour$/);
  await p.cliquer('#l-branche button'); await p.voir("!parId('l-branche').querySelector('button')", 'la mise à jour'); assert.equal(await lire(), 'main à jour');
  assert.equal(await p.evaluer('document.activeElement.id'), 'l-lancer');
  await choisir(travail); await p.cliquer('[data-equipe=codex]'); assert.match(await lire(), /^nouvel-atelier · \d+ commits de main à intégrer Confier à Codex Partir d'une autre copie/);
  await p.cliquer('[data-equipe=claude]'); assert.match(await lire(), /Confier à Claude/);
  assert.equal(await p.evaluer("parId('l-branche').querySelector('select').checkVisibility()"), false, 'le choix du dossier est replié');
  await p.cliquer('#l-branche summary'); await p.evaluer("{ const s = parId('l-branche').querySelector('select'); s.value = '0'; s.dispatchEvent(new Event('change')); }"); assert.match(await lire(), /Départ : nuit/);
  // Une tâche gardée, ouverte à ce moment, n'est ni envoyée ni retirée.
  await p.evaluer("window.demandes = []; window.envoyerAvant = envoyer; envoyer = async (g, id, v) => { demandes.push([g, v]); return true; }; noteOuverte = { id: 'gardee', projet: '' };");
  await p.cliquer('#l-branche [data-confier]'); await p.voir('!lanceur.open', 'conversation ouverte');
  const [[geste, { id, projet, texte, equipe, base }]] = await p.evaluer('demandes'); await p.evaluer('envoyer = envoyerAvant');
  assert.deepEqual([geste, id, projet, equipe, base], ['lancer', undefined, travail, 'claude', undefined]);
  assert.match(texte, /^Intègre origin\/main dans la branche nouvel-atelier[\s\S]*ne touche à rien[\s\S]*attends mon accord avant de pousser\.$/);
  await bien('la branche du projet');
});

test('versions : état des PR en lecture seule, et la demande à envoyer à un agent', { timeout: 60000 }, async t => {
  t.after(() => p.envoyer('Emulation.clearDeviceMetricsOverride'));
  for (const [theme, width, height] of [['geek',1500,860],['nacre',744,512]]) {
    await p.envoyer('Emulation.setDeviceMetricsOverride',{width,height,mobile:false,deviceScaleFactor:1});
    await visiter(theme);
    await p.evaluer("document.documentElement.classList.add('app'); document.getElementById('maj').hidden = document.getElementById('muet').hidden = false");
    assert.doesNotMatch(await p.evaluer("document.getElementById('barre').textContent"), /Versions/, 'le suivi reste dans Projets');
    await p.cliquer('#ouvrir-avancement'); await p.cliquer('[data-projet="Open Space"]');
    assert.match(await p.evaluer("document.querySelector('#versions .vs-titre').innerText"), /2 PR à publier/);
    assert.equal(await p.evaluer("document.querySelector('#a-projets [aria-pressed=true]')?.dataset.projet"), 'Open Space');
    const lire = sel => p.evaluer(`document.querySelector(${JSON.stringify(sel)}).innerText`);
    const texte = await lire('#versions');
    for (const s of ['1 j de retard','Sans PR','Conflit','À publier','À installer']) assert.ok(texte.includes(s),s);
    await p.evaluer("(()=>{const d=document.querySelector('#versions input[type=date]');d.value='';d.dispatchEvent(new Event('change'))})()");
    await p.cliquer('.vs-actualiser');
    assert.doesNotMatch(await lire('#versions'),/j de retard/);
    assert.equal(await p.evaluer("document.querySelectorAll('.vs-rang input').length"),0);
    assert.doesNotMatch(await p.evaluer("[...document.querySelectorAll('button')].map(b => b.textContent + ' ' + b.title).join('\\n')"), /Fusionner|Pousser|Récupérer les commits|Mettre le projet à jour/);
    assert.equal(await p.evaluer("document.getElementById('git')"), null);
    assert.ok(await p.evaluer("document.querySelector('#regler').getBoundingClientRect().right <= innerWidth - 145 && document.getElementById('a-page').scrollWidth <= document.getElementById('a-page').clientWidth"));
    await p.cliquer('.vs-rang:has(.vs-jaune) .vs-grille');
    assert.match(await lire('.vs-detail'), /Copier le lien/);
    // Le bouton n'agit sur rien : il ouvre « Nouvelle tâche » avec la demande, que l'IA choisie reçoit sans l'envoyer.
    await p.cliquer('.vs-preparer');
    await p.voir("lanceur.open && projetChoisi() === 'Open Space' && !parId('l-lancer').disabled", 'la demande prête');
    assert.equal(await lire('#l-titre'), 'Nouvelle tâche');
    assert.match(await lire('#l-aide'), /déjà écrit/);
    await p.evaluer("window.demandes = []; window.envoyerAvant ??= envoyer; envoyer = async (g, id, v) => { demandes.push([g, v]); return true; }");
    await p.cliquer('#l-lancer');
    await p.voir("!lanceur.open", 'conversation ouverte');
    const [[geste, { projet, texte: demande }]] = await p.evaluer('demandes');
    await p.evaluer("envoyer = envoyerAvant");
    assert.deepEqual([geste, projet], ['lancer', 'Open Space']);
    assert.match(demande, /après la 1\.1\.0[\s\S]*2 dans main à publier, 3 PR ouvertes \(#42, #43, #44\), 1 branche sans PR[\s\S]*poussé et fusionné[\s\S]*attends mon accord/);
    assert.doesNotMatch(demande, /Dictée|dictee|Filtres/, 'aucun titre ni nom de branche venu de GitHub');
    assert.equal(await p.evaluer("performance.getEntriesByType('resource').some(r => r.name.endsWith('/api/versions'))"),false);
    await bien('versions ' + theme);
  }
});

test('chaque thème affiche ses agents, ouvre ses vues et ses fenêtres', { timeout: 240_000 }, async t => {
  assert.deepEqual([...THEMES].sort(), ['geek', 'office', 'taverne', 'station', 'jardin', 'ile', 'usine', 'labo', 'planque', ...PALETTES].sort()); t.after(() => p.envoyer('Emulation.clearDeviceMetricsOverride'));
  for (const [taille, width, height] of [['', 1500, 820], [' en petit', 744, 512]]) for (const theme of THEMES) await t.test(theme + taille, async () => { // la plus petite fenêtre permise par l'app (MinimumSize, dans Programme.cs)
    await p.envoyer('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false }); await visiter(theme);
    await p.cliquer('#ouvrir-avancement'); await p.voir("!document.getElementById('avancement').hidden && document.getElementById('avancement').innerText.trim().length > 20", `${theme} : Projets`); await bien(`${theme} : Projets`);
    await p.cliquer('[data-sous-onglet=memoire]'); await p.voir("!parId('m-corps').hidden", `${theme} : la mémoire`); await p.cliquer('[data-memoire="Projet A"]'); await p.cliquer('[data-fiche=m1]'); await p.voir("!parId('m-fiche').hidden && parId('m-fiche').innerText.includes('Ouvrir le fichier')", `${theme} : une fiche de mémoire`);
    assert.equal(await p.evaluer("document.getElementById('a-page').scrollWidth - document.getElementById('a-page').clientWidth"), 0, `${theme} : la mémoire tient en largeur`); await bien(`${theme} : la mémoire`); await p.cliquer('#m-fiche [data-fermer]');
    await p.cliquer('[data-sous-onglet=conversations]'); await p.cliquer('[data-periode=semaine]'); await p.voir("document.querySelectorAll('.a-activite button').length === 2", `${theme} : la semaine`); await p.cliquer('[data-semaine="Projet A"]'); await p.voir("document.querySelectorAll('.a-marquable select').length === 5", `${theme} : la semaine d'un projet`);
    assert.equal(await p.evaluer("document.getElementById('a-page').scrollWidth - document.getElementById('a-page').clientWidth"), 0, `${theme} : la semaine tient en largeur`); await bien(`${theme} : la semaine`);
    await p.cliquer('#ouvrir-bureau');
    await p.cliquer('#nouvelle'); await p.voir(ouverte('lanceur'), 'Nouvelle tâche'); await p.cliquer('#l-fermer'); await p.voir(fermee('lanceur'), 'Nouvelle tâche se ferme');
    await p.cliquer('#regler'); await p.voir(ouverte('reglages'), 'Réglages'); await p.cliquer('#g-fermer'); await p.voir(fermee('reglages'), 'Réglages se ferme');
    await dormir(200); await bien(theme + ' : fenêtres');
  });
});

test('les thèmes Fun gardent le style de Geek, de jour comme de nuit, et leurs métiers', { timeout: 120_000 }, async () => {
  const FUN = await p.evaluer("Object.keys(HABITS).filter(t => t !== 'geek')"); assert.equal(FUN.length, 8);
  for (const theme of FUN) for (const heure of [13, 22]) {
    await p.aller('about:blank'); await p.aller(`http://localhost:${port}/?demo=groupe&replie&theme=${theme}&heure=${heure}`); await p.voir("persos.get('demo0')?.auBureau", theme);
    const v = await p.evaluer(`(() => { const c = document.getElementById('jeu'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let s = 0, n = 0; for (let i = 0; i < d.length; i += 4 * 97, n++) s += (d[i] * .3 + d[i + 1] * .59 + d[i + 2] * .11) / 255;
      return { clarte: s / n, robots: !HABIT.tete && !HABIT.teteDos, neons: HABIT.horloge.genre, metiers: !!HABIT.etabli, page: getComputedStyle(document.documentElement).colorScheme }; })()`);
    assert.ok(v.clarte > .03 && v.clarte < .45, `${theme} à ${heure} h : la scène reste sombre (${v.clarte.toFixed(2)})`); assert.deepEqual([v.robots, v.neons, v.metiers, v.page], [true, 'neon', theme !== 'office', 'dark'], theme); await bien(`${theme} à ${heure} h`);
  }
});

test('chaque rubrique des réglages, les nouveautés, la recherche et la fenêtre d\'un agent', { timeout: 60_000 }, async () => {
  await visiter('geek');
  await p.cliquer('#regler');
  for (const [, id, vue] of html.matchAll(/id="(g-o-[a-z]+)" aria-controls="([a-z-]+)"/g)) { await p.cliquer('#' + id); await p.voir(`document.getElementById('${vue}').checkVisibility() && document.getElementById('${vue}').innerText.trim().length > 20`, id); await bien(id); }
  await p.cliquer('#g-nouveautes'); await p.voir(`${ouverte('nouveautes')} && document.getElementById('n-corps').innerText.length > 20`, 'Nouveautés'); await p.cliquer('#n-fermer'); await p.voir(fermee('nouveautes'), 'Nouveautés se ferme');
  await p.touche('k', 'KeyK', 2); await p.voir(ouverte('recherche'), 'Ctrl + K'); await p.envoyer('Input.insertText', { text: 'menu' }); await p.voir(`document.getElementById('recherche').innerText.includes('Écran de pause')`, 'un résultat'); await p.cliquer('#r-fermer');
  await p.cliquer('#listes .faits .corps'); await p.voir(`${ouverte('lire')} && document.getElementById('i-corps').innerText.trim().length > 0`, "la fiche d'un agent"); await p.cliquer('#i-retour'); await p.voir(fermee('lire'), "« Toutes les tâches » la ferme");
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
    await p.cliquer('#i-retour'); await p.voir(fermee('lire'), 'fermeture du fil');
  }
  // Le navigateur peut livrer la fermeture de l’ancienne fiche après l’ouverture de la suivante.
  assert.equal(await p.evaluer(`new Promise(resolve => {
    const [a, b] = lesTaches;
    suivreAgent(a.id);
    lecture.addEventListener('close', () => resolve(lecture.open && filDe === b.id && filVu?.id === b.id), { once: true });
    lecture.close(); suivreAgent(b.id);
  })`), true, 'la deuxième fiche reste active');
  await p.cliquer('#i-retour');
  await bien('ouvrir dans son app');
});

test('Projets : ni les tâches ni un ancien relevé Git ne rétablissent un projet supprimé', async () => {
  await visiter('geek');
  await p.cliquer('#ouvrir-avancement');
  assert.equal(await p.evaluer("!!document.querySelector('#a-voir-taches, #a-taches')"), false);
  await p.cliquer('#a-projets [data-projet="Projet C"]');
  assert.equal(await p.evaluer("fichesProjets.nom"), 'Projet C');
  // La démo déduit ses projets des agents. Seul l’historique a été actualisé.
  await p.evaluer(`{
    derniers = derniers.filter(a => a.projet !== 'Projet C');
    lesTaches.push({id:'ancienne',nom:'Ancienne tâche',type:'fini',projet:'Projet C',t:Date.now()});
    fichesProjets.ouvrir('Projet C');
  }`);
  assert.equal(await p.evaluer("suiviProjets.get('Projet C')?.length > 0"),true);
  assert.equal(await p.evaluer("fichesProjets.nom"), '');
  assert.equal(await p.evaluer(`document.querySelectorAll('#a-projets [data-projet="Projet C"], [data-bilan="Projet C"]').length`),0);
  assert.ok(await p.evaluer(`document.querySelector('#a-projets [data-projet=""][aria-pressed=true]') && !!document.querySelector('.a-bilan .suivi-git')`));
  assert.equal(await p.evaluer("!!parId('nouvelle') && !!parId('panneau')"),true);
  await bien('Projets');
});

// Les vrais agents ont des noms et des actions de toutes tailles. Une étiquette trop longue a déjà figé toute l'app (mode Jeu, 1.6.0 à 1.8.1).
const LONG = 'Vérifie très longuement la compatibilité des sauvegardes 🧪 & <b>corrige</b> '.repeat(6), CAS = {
  longs: a => { a.nom = LONG; a.action = LONG; }, vides: a => { a.nom = ''; a.action = ''; }, 'un seul mot': a => { a.nom = 'W'.repeat(400); a.action = 'W'.repeat(400); }, 'juste trop longs': (a, i) => { a.nom = 'Corrige le menu '.repeat(9).slice(0, 14 + i * 3); a.action = 'Lance les essais du moteur '.repeat(6).slice(0, 14 + i * 4); },
};
const donner = async (nom, f) => { await p.evaluer(`(() => { window.vraieDemo ||= demo; const f = ${f}, LONG = ${JSON.stringify(LONG)}; window.demo = () => { const d = vraieDemo(); d.agents.forEach(f); d.taches.forEach(f); return d; }; return relever(); })()`); await dormir(400); await p.evaluer('new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => r(1))))'); await bien(nom); };
test('aucun texte ne fige ni ne casse la page, dans aucun thème', { timeout: 240_000 }, async t => {
  for (const theme of THEMES) await t.test(theme, async () => {
    await visiter(theme);
    for (const [nom, f] of Object.entries(CAS)) await donner(`${theme} : textes ${nom}`, f);
    await donner(theme + ' : personne', '() => {}'); await p.evaluer("window.demo = () => ({ ...vraieDemo(), agents: [], taches: [] }); relever()"); await dormir(300); await bien(theme + ' : pièce vide');
  });
});

// Où est la tête d'un agent dans la page, et si on peut la cliquer.
const tete = id => p.evaluer(`(() => { const p = persos.get('${id}'); if (!p) return null; const r = cv.getBoundingClientRect(), [a, b] = sommet(p), v = vue, x = r.left + (a + v.CX) * v.K, y = r.top + (b + 90 + v.CY) * v.K; return { x, y, visible: document.elementFromPoint(x, y) === cv }; })()`);
test('Apparence : Sérieux par défaut, puis Fun à l’accueil et dans les réglages, sept palettes en Sérieux', async () => {
  const decors = ['geek', 'office', 'taverne', 'station', 'jardin', 'ile', 'usine', 'labo', 'planque'].sort();
  await p.aller(`http://localhost:${port}/?demo=charge&accueil`);
  await p.voir(ouverte('accueil'), 'accueil');
  for (const zone of ['#accueil', '#reglages']) {
    const boutons = genre => p.evaluer(`[...document.querySelectorAll('${zone} [data-${genre}-choix]')].filter(b => b.checkVisibility()).map(b => b.dataset.${genre}Choix)`);
    const choisir = async (genre, valeur, attendu = valeur) => {
      await p.cliquer(`${zone} [data-${genre}-choix="${valeur}"]`);
      await p.voir(habille(attendu) + ` && document.querySelector('${zone} [data-theme-choix="${attendu}"][aria-pressed=true]')`, zone + ' : ' + attendu);
    };
    if (zone === '#reglages') { await p.cliquer('#regler'); await p.voir(ouverte('reglages'), 'réglages'); }
    assert.deepEqual(await boutons('mode'), ['serieux', 'fun'], zone);
    if (zone === '#accueil') {
      assert.ok(await p.evaluer("document.querySelector('#b-mode [aria-pressed=true]').dataset.modeChoix === 'serieux' && document.querySelector('#b-themes [aria-pressed=true]').dataset.themeChoix === 'iris'"));
      await choisir('mode', 'fun', 'geek');
    }
    assert.deepEqual((await boutons('theme')).sort(), decors, zone);
    await choisir('mode', 'serieux', 'iris');
    assert.deepEqual((await boutons('theme')).sort(), [...PALETTES].sort(), zone);
    for (const ton of PALETTES.slice(2)) await choisir('theme', ton);
    await choisir('theme', 'nacre');
    await choisir('mode', 'fun', 'geek');
    await choisir('mode', 'serieux', 'nacre');
    await choisir('theme', 'iris');
    await choisir('mode', 'fun', 'geek');
    await p.cliquer(zone === '#accueil' ? '#b-x' : '#g-fermer');
    await bien(zone);
  }
  assert.equal(await p.evaluer("document.querySelectorAll('[data-mode-choix=jeu], #ouvrir-atelier, #atelier, .spores, .combat, li.or').length"), 0);
  assert.equal(await p.evaluer("parId('nom-nouvelle').textContent"), 'Nouvelle tâche');
});

test('qui travaille ou attend son équipe se voit toujours dans la liste', { timeout: 90_000 }, async t => {
  t.after(() => p.envoyer('Emulation.clearDeviceMetricsOverride')); await p.envoyer('Emulation.setDeviceMetricsOverride', { width: 1500, height: 1400, deviceScaleFactor: 1, mobile: false });
  // Les noms visibles d'une liste, avec ce que dit chaque sous-ligne.
  const noms = titre => p.evaluer(`[...document.querySelectorAll('#listes section')].filter(s => s.dataset.liste === '${titre}').flatMap(s => [...s.querySelectorAll('li > .corps .nom, .sousconv')]).filter(x => x.checkVisibility()).map(x => x.innerText.replace(/\\s+/g, ' ').trim()).sort()`);
  for (const theme of ['geek', 'iris', 'nacre']) {
    const cours = 'En cours'; await p.aller('about:blank'); await visiter(theme);
    await p.evaluer(`{ const d = demo(), m = d.agents.find(a => a.etat === 'travail'), a = (id, nom, x) => ({ ...m, id, nom, projet: 'Essai', contexte: null, relais: undefined, avancement: null, conso: null, logiciels: null, action: 'Lance les tests', ...x }), pause = { etat: 'pause', genre: 'pause', action: 'En pause' }, q = (id, nom, x) => ({ id, nom, projet: 'Essai', equipe: 'claude', lien: 'demo', t: Date.now() - 60000, texte: 'Fait.', geste: '', type: 'fini', ...x });
      d.vigile = null; d.agents = [a('c1', 'Chef qui attend', pause), a('s1', 'Suite au travail', { parent: 'c1', parentNom: 'Chef qui attend' }), a('s2', 'Suite avec équipe', { ...pause, parent: 'c1', parentNom: 'Chef qui attend' }), a('s6', 'Suite qui patiente', { parent: 'c1', parentNom: 'Chef qui attend', attente: true, action: 'Attend : les captures' }), a('x1', 'Aide', { chef: 's2', origine: 'Sous-agent' }),
        a('c2', 'Chef et question', pause), a('s3', 'Suite qui demande', { etat: 'attend', genre: 'attend', parent: 'c2', parentNom: 'Chef et question' }),
        a('c3', 'Chef déjà traité', pause), a('s4', 'Suite du traité', { parent: 'c3', parentNom: 'Chef déjà traité' }),
        a('c5', 'Chef en attente', pause), a('s5', 'Suite arrêtée sur une question', { ...pause, parent: 'c5', parentNom: 'Chef en attente' })];
      d.taches = [q('c1', 'Chef qui attend', { enCours: true }), q('c2', 'Chef et question', { enCours: true }), q('s3', 'Suite qui demande', { type: 'question', texte: 'A ou B ?', parent: 'c2', parentNom: 'Chef et question' }),
        q('c5', 'Chef en attente', { attente: "J'attends l'essai.", autrui: true, reste: true }), q('s5', 'Suite arrêtée sur une question', { type: 'question', texte: 'Je commite ?', parent: 'c5', parentNom: 'Chef en attente' })]; demo = () => d; relever(); }`);
    await p.voir("lesTaches.length === 5 && !!document.querySelector('#listes [data-id=c1]')", theme);
    const vue = v => enSerieux(theme) && p.cliquer(`#x-vues [data-vue="${v}"]`);
    const suites = enSerieux(theme) ? [] : ['Suite avec équipe Attend son équipe', 'Suite qui patiente Attend : les captures'];
    const attendent = ['Chef déjà traité', 'Chef en attente', 'Chef et question', 'Chef qui attend', ...suites].sort();
    const racines = () => p.evaluer(`[...document.querySelectorAll('.v-comptes')].filter(b => b.checkVisibility()).map(b => b.dataset.racine).sort()`);
    const compteurs = id => '.v-comptes[data-racine=' + id + ']';
    const membre = id => '#v-equipe .ligneMembre[data-membre=' + id + ']';
    const auTravail = ['Suite au travail', 'Suite du traité'], questions = ['Suite arrêtée sur une question', 'Suite qui demande'];
    if (enSerieux(theme)) {
      assert.deepEqual(await racines(), ['c1', 'c2', 'c3', 'c5'], theme + ' : une seule carte par famille');
      assert.deepEqual(await noms(cours), [], theme + ' : personne ne travaille en dehors des sous-conversations');
      assert.deepEqual(await noms('À traiter'), [], theme + ' : aucune question en double');
      await vue('À traiter');
      assert.deepEqual(await racines(), ['c2', 'c5'], theme + ' : seulement les familles avec une question');
      for (const [chef, enfant, nom] of [['c2', 's3', questions[1]], ['c5', 's5', questions[0]]]) {
        const rappel = compteurs(chef) + ' .v-rappel';
        assert.equal(await p.evaluer(`document.querySelector('${rappel}').textContent`), '1', theme + ' : une seule demande par groupe');
        await p.cliquer(rappel);
        await p.voir(`lecture.open && filDe === '${enfant}' && document.querySelector('${membre(enfant)}[aria-pressed=true]')?.checkVisibility()`, nom);
        assert.equal(await p.evaluer(`document.querySelector('${membre(enfant)} .titre').innerText`), nom);
        await p.touche('Escape');
      }
    } else {
      assert.deepEqual(await noms(cours), auTravail, theme + ' : seuls ceux qui travaillent sont en cours');
      assert.deepEqual(await noms('À traiter'), questions, theme + ' : une seule demande par groupe');
    }
    await vue('En attente'); assert.deepEqual(await noms('En attente'), attendent, theme + ' : qui attend son équipe est en attente, et la principale garde sa ligne même si une autre du groupe te demande quelque chose'); assert.deepEqual(await noms('En pause'), [], theme);
    assert.match(await p.evaluer("document.querySelector('#listes li:has(>.corps[data-id=c3]) .act').textContent"), /Attend son équipe/, theme + ' : traité, mais son équipe travaille');
    if (enSerieux(theme)) {
      await p.cliquer(compteurs('c1') + ' .robot');
      await p.cliquer(membre('s6')); await p.voir("filDe === 's6' && !!filVu", theme);
      assert.match(await p.evaluer('detailVif.innerText'), /Attend : les captures/);
      await p.cliquer(membre('s2')); await p.voir("filDe === 's2' && !!filVu", theme);
      assert.match(await p.evaluer('detailVif.innerText'), /Attend son équipe/);
      assert.equal(await p.evaluer(`document.querySelector('${membre('s2')}').closest('.rameau').querySelectorAll('.delegue').length`), 1);
    } else await p.cliquer('#listes .sousconv.vue[data-id=s2]');
    await p.voir("lecture.open && filDe === 's2'", theme + ' : sa fiche');
    await p.evaluer("montrer('c1')"); await p.voir("lecture.open && filDe === 'c1' && !!filVu", theme); assert.match(await p.evaluer("detailTete.innerText + detailVif.innerText"), /En attente[\s\S]*Attend son équipe/, theme + ' : sa fiche ne le dit pas terminé');
    await p.evaluer("montrer('c5')"); await p.voir("lecture.open && filDe === 'c5'", theme);
    if (enSerieux(theme)) assert.deepEqual(await p.evaluer("[...aTraiter].sort()"), ['s3', 's5'], theme + ' : les questions restent à traiter');
    else assert.equal(await p.evaluer("document.querySelectorAll('#listes [data-liste=\"À traiter\"] .corps:is([data-id=s3], [data-id=s5])').length"), 2, theme + ' : choisir la principale laisse la question dans « À traiter »');
    await p.evaluer('fermerLecture()'); await vue('En attente'); assert.deepEqual(await noms('En attente'), attendent, theme);
    if (enSerieux(theme)) {
      await vue(cours); assert.deepEqual(await racines(), ['c1', 'c3'], theme + ' : les familles dont un enfant travaille');
      for (const [chef, enfant, nom] of [['c1', 's1', auTravail[0]], ['c3', 's4', auTravail[1]]]) {
        await p.cliquer(compteurs(chef) + ' .nombre:not(.robot)');
        await p.voir(`document.querySelector('${membre(enfant)}')?.checkVisibility()`, nom);
        assert.match(await p.evaluer(`document.querySelector('${membre(enfant)}').title`), new RegExp(nom + '.*En cours'));
        await p.touche('Escape');
      }
    } else assert.equal((await noms(cours)).length, 2, theme);
    await bien(theme + ' : les équipes');
  }
});

test('Ouvrir apparaît au survol de chaque carte avec un lien, même avant sa sélection', async () => {
  await visiter('iris');
  await p.evaluer(`{
    const d = demo(), a = d.agents.find(a => a.etat === 'travail');
    const fin = { type: 'fini', projet: 'Essai', equipe: 'claude', texte: 'Fait.', geste: '', lien: 'demo', t: Date.now() };
    d.vigile = null; d.file = []; d.agents = [{ ...a, id: 'actif', ouvrable: true }];
    d.taches = [{ ...fin, id: 'attend', nom: 'En attente', attente: 'Attend les captures' },
      { ...fin, id: 'termine', nom: 'Terminé' }, { ...fin, id: 'terminal', nom: 'Terminal', lien: '' }];
    demo = () => d; relever();
  }`);
  for (const id of ['actif', 'attend', 'termine', 'terminal']) {
    const carte = `#listes .ir-carte:has(>.corps[data-id=${id}])`;
    const [x, y] = await p.evaluer(`{
      const b = document.querySelector('${carte}'); b.scrollIntoView({ block: 'center' });
      const r = b.getBoundingClientRect(); [r.left + 30, r.top + 30]
    }`);
    await p.envoyer('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
    const bouton = carte + ' [data-geste=ouvrir]';
    assert.equal(await p.evaluer(`!!document.querySelector('${bouton}')?.checkVisibility({ opacityProperty: true })`), id !== 'terminal', id);
    if (id !== 'terminal') assert.deepEqual(await p.evaluer(`{
      const style = getComputedStyle(document.querySelector('${bouton}'));
      [style.backgroundColor, style.color]
    }`), ['rgb(183, 164, 255)', 'rgb(17, 12, 37)'], id + ' : bouton violet clair sur Iris');
    if (id === 'termine') {
      await p.cliquer(bouton);
      assert.equal(await p.evaluer("gestesDemo.get('termine')"), 'vu');
    }
  }
  await bien('Ouvrir au survol');
});

test('Sélection sans flash sur les cartes et fermeture dans le vide du tableau', async t => {
  t.after(() => p.envoyer('Emulation.clearDeviceMetricsOverride'));
  await p.envoyer('Emulation.setDeviceMetricsOverride', { width: 1600, height: 1100, deviceScaleFactor: 1, mobile: false });
  for (const theme of ['iris', 'nacre']) {
    await p.aller(`http://localhost:${port}/?demo=trois&theme=${theme}`);
    await p.voir("document.querySelectorAll('#listes .cours .ir-carte.ir-visible').length === 2", theme);
    // Au premier rendu, le cadre des cartes repartait de la couleur du texte pendant 300 ms.
    const flash = await p.evaluer(`{
      document.querySelector('#listes .cours .corps').click();
      [...document.querySelectorAll('#listes .ir-carte')].filter(li =>
        li.getAnimations().some(a => a.transitionProperty?.startsWith('border-'))).map(li => li.innerText)
    }`);
    assert.deepEqual(flash, [], theme + ' : aucune transition de bordure au montage des cartes');
    await p.voir("lecture.open && !!filVu", theme);
    const vide = async () => {
      const [x, y] = await p.evaluer(`{
        const [a, b] = [...document.querySelectorAll('#listes .cours li')].map(li => li.getBoundingClientRect());
        [(a.right + b.left) / 2, a.top + 40]
      }`);
      for (const type of ['mousePressed', 'mouseReleased']) await p.envoyer('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 });
    };
    await vide();
    assert.ok(await p.evaluer("!lecture.open && choisi === null"), theme + ' : clic entre les cartes');
    await p.cliquer('#listes .cours .corps');
    await commencerTexte();
    await vide();
    assert.ok(await p.evaluer("lecture.open && champReponse.value === 'Un texte commencé'"), theme + ' : le texte est conservé');
    await finirTexte();
    await p.evaluer('finSignal = 0; info.hidden = true');
    await p.cliquer('#ir-entete');
    assert.ok(await p.evaluer("!lecture.open && choisi === null"), theme + ' : fond du bandeau');
    await bien(theme);
  }
});

test('L’équipe dans le volet reste repliée au clic sur la tâche et se déplie au clic sur ses compteurs', { timeout: 60_000 }, async t => {
  t.after(() => p.envoyer('Emulation.clearDeviceMetricsOverride'));
  const ligne = '#listes .attentes li:has(>.corps[data-id=chef])';
  const membre = id => '#v-equipe .ligneMembre[data-membre=' + id + ']';
  const arbre = (id, ouvert) => p.voir(`lecture.open && filDe === '${id}' && !!filVu &&
    document.querySelector('#v-equipe .v-plier[aria-expanded=${ouvert}]')?.checkVisibility() &&
    document.querySelector('${membre('suite')}')?.checkVisibility() === ${ouvert}`, id + (ouvert ? ' et son arbre' : ' sans les branches'));
  const pointer = async cible => {
    const [x, y] = await p.evaluer(`{ const r = document.querySelector('${cible}').getBoundingClientRect(); [r.x + 15, r.y + r.height / 2] }`);
    await p.envoyer('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
  };
  const boutons = () => p.evaluer(`[...document.querySelectorAll('#v-equipe .ar-ouvrir')].filter(b => b.checkVisibility({ opacityProperty: true })).map(b => b.parentElement.querySelector('.ligneMembre').dataset.membre)`);
  const survol = async () => {
    await pointer(ligne + ' > .corps');
    return p.evaluer(`[...document.querySelectorAll('${ligne} [data-geste]')].filter(b => b.checkVisibility({ opacityProperty: true })).map(b => b.dataset.geste)`);
  };
  const aspect = () => p.evaluer(`{
    const b = document.querySelector('${ligne} [data-geste=ouvrir]'), style = getComputedStyle(b);
    [b.textContent, style.backgroundColor, style.color, b.offsetWidth, b.offsetHeight]
  }`);
  const uniques = async () => {
    assert.deepEqual(await p.evaluer(`[...document.querySelectorAll('#listes li > .corps, #listes .sousconv')].filter(b => b.checkVisibility()).map(b => b.dataset.id)`), ['chef']);
    assert.equal(await p.evaluer("document.querySelectorAll('#listes .ligneMembre, #listes .ar-ouvrir').length"), 0);
    assert.deepEqual(await p.evaluer(`[...document.querySelectorAll('${ligne} .v-comptes .nombre')].map(b => b.getAttribute('aria-label'))`), ['1 sous-conversation', '1 sous-agent']);
  };
  for (const [theme, width] of [['iris', 1119], ['nacre', 760]]) {
    await p.envoyer('Emulation.setDeviceMetricsOverride', { width, height: 1395, deviceScaleFactor: 1, mobile: false });
    await visiter(theme);
    await p.evaluer(`{
      const d = demo(), chef = { id: 'chef', nom: 'Histoire et concept du jeu', projet: 'Essai', equipe: 'claude' };
      const actif = { ...d.agents.find(a => a.etat === 'travail'), ...chef };
      d.vigile = null;
      d.agents = [{ ...chef, etat: 'pause', genre: 'pause', action: 'En pause' },
        { ...actif, id: 'suite', nom: 'Objets perdus', parent: chef.id, parentNom: chef.nom, attente: true, ouvrable: true, action: 'Attend la fin des travaux' },
        { ...actif, id: 'aide', nom: 'Les captures', chef: 'suite', origine: 'Sous-agent', ouvrable: false, action: 'Prend des captures' }];
      d.taches = [{ ...chef, type: 'fini', enCours: true, lien: 'demo', t: Date.now(), texte: 'Fait.', geste: '' }];
      demo = () => d; relever();
    }`);
    await p.voir(`document.querySelector('${ligne}.ir-carte .v-comptes')?.checkVisibility()`, theme);
    await uniques();
    let avant;
    for (const ouverte of [false, true]) {
      if (ouverte) await p.cliquer(ligne + ' > .corps');
      assert.deepEqual(await survol(), ['ouvrir'], theme + ' : Ouvrir seul');
      if (ouverte) assert.deepEqual(await aspect(), avant, theme + ' : même bouton après sélection');
      else avant = await aspect();
      assert.ok(await p.evaluer(`{
        const rect = s => document.querySelector('${ligne} ' + s).getBoundingClientRect(), b = rect('[data-geste=ouvrir]'), c = rect('> .corps');
        const texte = document.createRange(); texte.selectNodeContents(document.querySelector('${ligne} .act'));
        Math.abs(b.top + b.bottom - c.top - c.bottom) <= 4 && [...texte.getClientRects()].every(r => r.right <= b.left || r.bottom <= b.top || r.top >= b.bottom)
      }`), theme + ' : bouton centré sans recouvrir le texte');
    }
    await arbre('chef', false);
    assert.ok(await p.evaluer("lectureGestes.querySelector('[data-geste=vu]')?.checkVisibility()"), theme + ' : Retirer dans la fiche');
    await p.cliquer('#v-equipe .v-plier'); await arbre('chef', true);
    await p.cliquer(ligne + ' .ir-portrait'); // le bord gauche reste accessible quand la fiche recouvre le centre
    await arbre('chef', false);
    assert.equal(await p.evaluer('choisi'), 'chef', theme + ' : la fiche reste ouverte');
    await p.touche('Escape');
    await p.cliquer(ligne + ' .nombre:not(.robot)'); await arbre('chef', true);
    await uniques();
    assert.deepEqual(await p.evaluer("[...document.querySelectorAll('#v-equipe .ligneMembre')].map(b => b.dataset.membre)"), ['suite', 'aide']);
    assert.ok(await p.evaluer(`document.querySelector('${membre('suite')}').closest('.rameau').querySelector('.delegue [data-membre=aide]')?.checkVisibility()`));
    // Intercepter l'ouverture externe, y compris le renvoi d'un sous-agent Claude vers sa conversation.
    await p.evaluer("window.liensEssai = []; window.envoiEssai = envoyer; envoyer = async (g, id) => { liensEssai.push([g, id]); return true; }");
    await pointer('#v-equipe .v-plier'); assert.deepEqual(await boutons(), []);
    for (const id of ['suite', 'aide']) {
      const ouvrir = membre(id) + ' + .ar-ouvrir';
      await pointer(membre(id)); assert.deepEqual(await boutons(), [id], theme + ' : Ouvrir sur la seule ligne survolée');
      assert.ok(await p.evaluer(`{
        const bouton = document.querySelector('${ouvrir}'), b = bouton.getBoundingClientRect(), ligne = bouton.parentElement.getBoundingClientRect();
        const temoin = document.createElement('span'); temoin.style.color = 'var(--fort)'; bouton.append(temoin);
        const clair = getComputedStyle(bouton).backgroundColor === getComputedStyle(temoin).color; temoin.remove();
        clair && Math.abs(b.top + b.bottom - ligne.top - ligne.bottom) <= 2 && bouton.previousElementSibling.getBoundingClientRect().right <= b.left
      }`), theme + ' : bouton clair centré sans cacher le nom');
      await p.cliquer(ouvrir); await arbre('chef', true);
    }
    await pointer('#v-equipe .v-plier'); assert.deepEqual(await boutons(), []);
    assert.deepEqual(await p.evaluer('envoyer = envoiEssai; liensEssai'), [['ouvrirTrouve', 'suite'], ['ouvrirTrouve', 'suite']]);
    await p.cliquer(membre('suite')); await arbre('suite', true);
    assert.ok(await p.evaluer(`document.querySelector('${ligne} .corps').checkVisibility()`), theme + ' : principale toujours visible');
    await p.cliquer(membre('aide')); await arbre('aide', true);
    assert.match(await p.evaluer('detailVif.innerText'), /Prend des captures/);
    await p.cliquer('#v-equipe .v-retour'); await arbre('chef', true);
    await p.evaluer("fermerLecture(); voirListe('En attente')");
    await uniques();
    assert.deepEqual(await survol(), ['ouvrir'], theme + ' : bouton au survol de la ligne compacte');
    assert.deepEqual(await aspect(), avant, theme + ' : même bouton que dans la vue d’ensemble');
    await p.cliquer(ligne + ' .nombre.robot'); await arbre('chef', true);
    assert.deepEqual(await survol(), ['ouvrir'], theme + ' : bouton stable après sélection');
    await p.cliquer('#v-equipe .v-plier'); await arbre('chef', false);
    await p.touche('Escape');
    await p.cliquer('#x-vues [data-vue=""]');
    await p.voir(`document.querySelector('${ligne}.ir-carte .v-comptes')?.checkVisibility()`, theme + ' : retour aux cartes');
    await bien(theme);
  }
});

test('Terminé garde trois principales visibles et les questions de leur équipe restent accessibles', async () => {
  await visiter('iris');
  await p.evaluer(`{
    const d = demo(), fin = (id, age, ajout) => ({ id, nom: id, equipe: 'claude', projet: 'Essai', lien: 'demo', type: 'fini', geste: '', texte: 'Fait', t: Date.now() - age * 1000, ...ajout });
    d.vigile = null; d.agents = []; d.file = [];
    d.taches = [fin('suite', 1), ...['a','b','c','d','e'].map((id, i) => fin(id, i + 2)),
      fin('question', 9, { type: 'question', parent: 'e', parentNom: 'e', texte: 'Je poursuis ?' })];
    d.parentsDirects = { suite: 'b' };
    demo = () => d; relever();
  }`);
  const visibles = () => p.evaluer("[...document.querySelectorAll('#listes .faits .corps')].filter(b => b.checkVisibility()).map(b => b.dataset.id)");
  await p.voir("document.querySelector('#listes [data-racine=b]')?.checkVisibility()", 'le lien direct complète la tâche terminée');
  assert.deepEqual(await visibles(), ['a', 'b', 'c', 'e'], 'les trois principales les plus récentes et celle dont un enfant attend une réponse');
  assert.equal(await p.evaluer("document.querySelector('#listes .faits h2 span').textContent"), '5');
  await p.cliquer('#listes .faits .plus');
  assert.deepEqual(await visibles(), ['a', 'b', 'c', 'd', 'e'], 'déplier ne fait pas réapparaître les enfants');
  await p.cliquer('#listes .faits .plus');
  assert.deepEqual(await visibles(), ['a', 'b', 'c', 'e']);
  await p.cliquer('#listes [data-racine=e] .v-rappel');
  await p.voir("lecture.open && filDe === 'question' && !!filVu", 'la question de la dernière famille');
  await p.touche('Escape');
  await p.evaluer("demo().taches = demo().taches.filter(t => t.id !== 'suite'); relever()");
  await p.voir("!document.querySelector('#listes [data-racine=b]')", 'une principale redevenue seule perd ses compteurs');
  await p.cliquer('#listes .corps[data-id=b]');
  await p.voir("lecture.open && filDe === 'b' && !!filVu", 'la tâche seule');
  assert.equal(await p.evaluer("parId('v-equipe').checkVisibility()"), false, 'pas de volet vide');
  await bien('les familles terminées');
});

test('Le nombre d’une liste compte tous ceux qu’elle nomme, et suit qui change de liste', { timeout: 90_000 }, async t => {
  t.after(() => p.envoyer('Emulation.clearDeviceMetricsOverride')); await p.envoyer('Emulation.setDeviceMetricsOverride', { width: 1500, height: 1400, deviceScaleFactor: 1, mobile: false });
  for (const theme of ['geek', 'iris', 'nacre']) {
    const cours = 'En cours'; await p.aller('about:blank'); await visiter(theme);
    await p.evaluer(`{ const d = demo(), m = d.agents.find(a => a.etat === 'travail'), a = (id, nom, x) => ({ ...m, id, nom, projet: 'Essai', contexte: null, relais: undefined, avancement: null, conso: null, logiciels: null, action: 'Lance les tests', ...x }), pause = { etat: 'pause', genre: 'pause', action: 'En pause' }, sous = { parent: 'chef', parentNom: 'Principale' }, q = (id, nom, x) => ({ id, nom, projet: 'Essai', equipe: 'claude', lien: 'demo', t: Date.now() - 60000, texte: 'Fait.', geste: '', type: 'fini', ...x });
      d.vigile = null; d.agents = [a('chef', 'Principale', pause), a('s1', 'Suite au travail', sous), a('s2', 'Suite qui patiente', { ...sous, attente: true, action: 'Attend : les captures' }), a('seul', 'Seul au travail'), a('attend', 'Seul qui patiente', { attente: true, action: 'Attend : le build' }), a('d', 'Deux questions', pause), a('d1', 'Une question', { ...pause, parent: 'd', parentNom: 'Deux questions' })];
      d.taches = [q('chef', 'Principale', { enCours: true }), q('d', 'Deux questions', { type: 'question', texte: 'A ?' }), q('d1', 'Une question', { type: 'question', texte: 'B ?', parent: 'd', parentNom: 'Deux questions' })]; demo = () => d; relever(); }`);
    await p.voir("lesTaches.length === 3 && !!document.querySelector('#listes [data-id=chef]')", theme);
    const compte = async (attendu, quoi) => {
      const lu = await p.evaluer(`['${cours}', 'En attente'].map(t => { const s = [...document.querySelectorAll('#listes section')].find(s => s.dataset.liste === t); return [[...s.querySelectorAll('li > .corps, .sousconv.vue')].filter(b => b.checkVisibility()).length, +s.querySelector('h2 span').textContent]; })`);
      // Les titres comptent les cartes visibles. Les filtres comptent aussi les sous-conversations dans l’arbre.
      const visibles = enSerieux(theme) ? [1, 2] : attendu;
      assert.deepEqual(lu, visibles.map(n => [n, n]), `${theme} : ${quoi}`);
      if (enSerieux(theme)) assert.deepEqual(await p.evaluer(`['En cours', 'En attente'].map(t => +document.querySelector('#x-vues [data-vue="' + t + '"] b').textContent)`), attendu, `${theme} : ${quoi}, dans les vues`);
      if (enSerieux(theme)) assert.equal(await p.evaluer("parId('ir-entete').querySelector('p:nth-child(2)').textContent.split(' ')[0]"), String(attendu[0]), theme + ' : nombre visible en tête du tableau');
    }, changer = x => p.evaluer(`{ Object.assign(demo().agents.find(a => a.id === 's1'), ${x}); relever(); }`);
    await compte([2, 3], 'ceux qui sont nommés sous une carte comptent');
    assert.equal(await p.evaluer("document.getElementById('bilan').textContent"), enSerieux(theme) ? '2 à traiter' : '1 à traiter', theme + ' : chaque demande visible compte');
    if (enSerieux(theme)) {
      await p.evaluer("voirListe('À traiter')");
      assert.equal(await p.evaluer("parId('bilan').textContent"), '2 à traiter', theme + ' : même nombre de questions dans les deux vues');
      await p.evaluer("voirListe('')");
    }
    await changer("{ attente: true, action: 'Attend : le build' }");
    await p.voir("listesVues.find(([titre]) => titre === 'En attente')[1].some(l => l.id === 's1' || l.sous.some(a => a.vue && a.id === 's1'))", theme); await compte([1, 4], 'il attend à son tour, sous une carte déjà là');
    if (theme === 'geek') { // dans la fiche, la place et les flèches suivent le même nombre, sans tourner en rond
      await p.evaluer("montrer(document.querySelector('#listes [data-liste=\"En attente\"] .corps').dataset.id)"); const places = [], vus = new Set();
      while (places.length < 4) { await p.voir('lecture.open && !!filVu', theme); const [id, place, suivant] = await p.evaluer("[lecture.dataset.agent, parId('i-rang').textContent, voisinsFil[1]]"); vus.add(id); places.push(place); if (places.length < 4) { await p.cliquer('#i-apres'); await p.voir(`lecture.dataset.agent === ${JSON.stringify(suivant)}`, 'le suivant'); } }
      assert.deepEqual([places, vus.size], [['1/4', '2/4', '3/4', '4/4'].map(x => 'En attente · ' + x), 4]); await p.evaluer('fermerLecture()');
    }
    await changer("{ attente: undefined, action: 'Lance les tests' }");
    await p.voir("listesVues.find(([titre]) => titre === 'En cours')[1].some(l => l.id === 's1' || l.sous.some(a => a.vue && a.id === 's1'))", theme); await compte([2, 3], 'il reprend'); await bien(theme + ' : les nombres');
  }
});

test('les squelettes suivent chaque lecture lente et laissent les données déjà reçues en place', async t => {
  // Retenir les réponses séparément, sans ralentir la page ni dépendre du temps de lecture du PC.
  const { identifier } = await p.envoyer('Page.addScriptToEvaluateOnNewDocument', { source: `
    const origine = window.fetch;
    window.lectures = [];
    window.fetch = (url, options) => {
      if (!/^[/]api[/](agents|fil|bilan|medias)\\b/.test(url)) return origine(url, options);
      return new Promise(fin => lectures.push({ url, rendre: valeur => fin(Response.json(valeur)) }));
    };` });
  t.after(() => p.envoyer('Page.removeScriptToEvaluateOnNewDocument', { identifier }));
  await p.aller(`http://localhost:${port}/?theme=geek`);
  const visible = sel => p.evaluer(`!!document.querySelector('${sel} .squelette')?.checkVisibility()`);
  assert.ok(await visible('#listes'), 'la liste réserve les cartes au démarrage');
  await p.evaluer(`{
    const d = demo(), q = d.taches.find(q => q.type === 'question' && !q.panne);
    d.taches = [{ ...q, verification: true }];
    window.rendre = (nom, valeur) => {
      const i = lectures.findIndex(l => l.url.startsWith('/api/' + nom));
      if (i < 0) throw new Error('Lecture absente : ' + nom);
      lectures.splice(i, 1)[0].rendre(valeur);
    };
    rendre('agents', d);
  }`);
  await p.voir("!parId('listes').hasAttribute('aria-busy') || !parId('info').hidden", 'la liste');
  await bien('la liste');
  assert.equal(await p.evaluer("document.querySelectorAll('#listes .bref').length"), 1);
  assert.ok(await visible('.bref .essais'));
  await p.evaluer("rendre('bilan', { essais: [], reste: [], total: 3 })");
  assert.ok(await visible('.bref'), 'le nombre de médias arrive séparément');
  await p.evaluer("rendre('medias', { medias: [], total: 0 })");
  assert.equal(await visible('#listes'), false);
  assert.match(await p.evaluer("document.querySelector('.bref').innerText"), /3 fichiers/);
  await p.cliquer('#listes li:has(>.bref) > .corps');
  assert.ok(await visible('#i-corps > [aria-busy]'));
  assert.ok(await visible('.f-bilan'), 'la place du bilan est réservée dès le clic');
  assert.ok(await visible('.f-medias'), 'les photos se chargent en parallèle');
  const bas = () => p.evaluer("lectureGestes.getBoundingClientRect().top");
  const avant = await bas();
  await p.evaluer("rendre('fil', { id: filDe, tache: 'Une demande précise', entrees: [] })");
  await p.voir("filTache.innerText.includes('Une demande précise')", 'la demande');
  assert.ok(Math.abs(await bas() - avant) < 70, 'une demande courte décale les boutons de moins de trois lignes');
  assert.ok(await visible('.f-bilan'));
  assert.ok(await visible('.f-medias'));
  await p.evaluer("rendre('bilan', null); rendre('medias', null)");
  await p.voir("!lectureCorps.querySelector('.squelette, [aria-busy=true]')", 'fin de lecture même en cas d’échec');
  assert.match(await p.evaluer('lectureCorps.innerText'), /Bilan indisponible/);
  await p.voir("lectures.some(l => l.url.startsWith('/api/fil'))", 'actualisation du fil');
  assert.equal(await visible('#i-corps'), false);
  assert.match(await p.evaluer('filTache.innerText'), /Une demande précise/);
  t.after(() => p.envoyer('Emulation.setEmulatedMedia', { features: ANIMEE }));
  await p.envoyer('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  await p.evaluer("montrer(derniers.find(a => a.etat === 'travail' && a.avancement).id)");
  assert.ok(await visible('#i-corps'));
  assert.equal(await p.evaluer("filTache.querySelector('.squelette').getAnimations().length"), 0);
  assert.match(await p.evaluer("filEtapes.innerText"), /Étape/);
  // Codex passe à la deuxième étape pendant que la demande de départ charge encore.
  await p.evaluer(`{
    const d = demo(), a = d.agents.find(a => a.id === filDe);
    a.avancement = { fait: 1, total: 3, pct: 33, etapes: [{ titre: 'Lire', etat: 'fait' }, { titre: 'Écrire', etat: 'cours' }, { titre: 'Tester', etat: 'reste' }] };
    d.taches = lesTaches; recevoir(d);
  }`);
  assert.deepEqual(await p.evaluer(`(() => {
    const ligne = [...parId('listes').querySelectorAll('.corps')].find(b => b.dataset.id === filDe).querySelector('.x-avance');
    const fiche = filEtapes.querySelector('.f-etapes');
    return [ligne.textContent, ligne.title.split('\\n')[0], fiche.querySelector('b').textContent, fiche.querySelector('i').style.getPropertyValue('--part'), fiche.querySelector('span').textContent];
  })()`), ['Étape 2/3', '1 étape terminée sur 3 · Étape 2 en cours', 'Étape 2 sur 3', '33%', '1 terminée']);
  await p.evaluer("rendre('fil', { id: 'ancien', tache: 'Réponse en retard', entrees: [] })");
  assert.ok(await visible('#i-corps'), 'l’ancienne réponse ne remplace pas la nouvelle demande');
  await p.evaluer("rendre('fil', { id: filDe, tache: '', entrees: [] })");
  await p.voir("!filNote.hidden && !filTache.hasAttribute('aria-busy')", 'demande absente');
  await bien('lectures lentes');
});

test('Codex : le compteur suit la position réelle de l’étape, même quand le plan change', async () => {
  await visiter('iris');
  await p.evaluer(`{
    const d = demo(), a = d.agents.find(a => a.equipe === 'codex' && a.etat === 'travail');
    d.agents = [a]; d.taches = []; demo = () => d;
    window.avancerCodex = etats => {
      const total = etats.length, fait = etats.filter(e => e === 'fait').length;
      a.avancement = { total, fait, pct: Math.round(fait * 100 / total), etapes: etats.map((etat, i) => ({ titre: 'Tâche ' + (i + 1), etat })) };
      recevoir(d);
      const x = document.querySelector('#listes .x-avance');
      return [x.textContent, x.querySelector('i').style.getPropertyValue('--part'), filEtapes.querySelector('b').textContent];
    };
    recevoir(d); montrer(a.id);
  }`);
  await p.voir('lecture.open && !!filVu', 'la fiche de Codex');
  const avancer = (...etats) => p.evaluer(`avancerCodex(${JSON.stringify(etats)})`);
  assert.deepEqual(await avancer('cours', 'reste', 'reste'), ['Étape 1/3', '0%', 'Étape 1 sur 3']);
  assert.deepEqual(await avancer('fait', 'reste', 'cours', 'reste'), ['Étape 3/4', '25%', 'Étape 3 sur 4']);
  assert.deepEqual(await avancer('fait', 'cours', 'reste', 'reste'), ['Étape 2/4', '25%', 'Étape 2 sur 4']);
  assert.deepEqual(await avancer('fait', 'reste'), ['1/2 finie', '50%', 'Étapes']);
  assert.deepEqual(await avancer('fait', 'fait'), ['2/2 finies', '100%', 'Étapes']);
  await bien('compteur Codex');
});

test('en Fun, la liste résume et la fiche dit tout, avec les mêmes boutons', { timeout: 90_000 }, async t => {
  t.after(() => p.envoyer('Emulation.clearDeviceMetricsOverride')); await p.envoyer('Emulation.setDeviceMetricsOverride', { width: 1500, height: 820, deviceScaleFactor: 1, mobile: false });
  const boutons = () => p.evaluer("[...lectureGestes.querySelectorAll(':scope > button')].map(b => b.dataset.geste).join()"), sur = async id => { await p.evaluer(`montrer('${id}')`); await p.voir(`lecture.open && !!filVu && filDe === '${id}'`, id); };
  for (const theme of ['geek', 'office', 'taverne']) {
    await p.aller('about:blank'); await visiter(theme);
    await p.evaluer("{ const d = demo(), libre = a => !d.taches.some(q => q.id === a.id), q = d.taches.find(q => q.type === 'question' && !q.panne), a = d.agents.find(a => a.etat === 'travail' && a.equipe === 'claude' && libre(a)); d.taches = [q]; q.contexte = { niveau: 2, pct: 91, tokens: 334000, limite: 367000 }; Object.assign(a, { avancement: { fait: 1, total: 3, pct: 33, etapes: [{ titre: 'Lire', etat: 'fait' }, { titre: 'Écrire', etat: 'cours' }, { titre: 'Essayer', etat: '' }] }, conso: { cpu: 12 }, logiciels: [{ nom: 'Unreal' }] }); d.agents.push({ ...a, id: 'pause1', nom: 'En pause', etat: 'pause', genre: 'pause', action: '' }, { ...a, id: 'ici1', nom: 'Lancé ici', ouvrable: false, arretable: true }, { ...a, id: 'liee1', nom: 'La suite', parent: q.id, parentNom: q.nom }); window.essai = { q: q.id, a: a.id }; demo = () => d; relever(); }");
    await p.voir("lesTaches.length === 1", theme + ' : une seule demande'); const { q, a } = await p.evaluer('essai'), carte = `#listes li:has(>.corps[data-id="${q}"])`, ligne = `#listes li:has(>.corps[data-id="${a}"])`;
    // la liste : un résumé sur la carte, l'avancement sur la ligne, et plus de « Suivi »
    assert.equal(await p.evaluer("document.querySelectorAll('#listes [data-geste=suivre], #listes .fiche, #listes .medias').length"), 0, theme);
    await p.voir(`/fichier/.test(document.querySelector('${carte} .bref').innerText)`, theme + ' : le bilan en bref'); const bref = await p.evaluer(`document.querySelector('${carte} .bref').innerText`); for (const mot of [/Tests|Contrôle|Compilation|test/, /± \d+ fichier/, /Longue/, /1 liée/]) assert.match(bref, mot, theme);
    assert.match(await p.evaluer(`document.querySelector('${ligne}').innerText`), /Claude · [\s\S]*1\/3/, theme + ' : son IA, sa durée et ses étapes');
    // la fiche : tout ce que disaient la carte et la fenêtre
    await sur(q); await p.voir("!!lecture.querySelector('.fiche:not([hidden])')", theme + ' : le bilan'); let texte = await p.evaluer('lecture.innerText'); for (const mot of [/Toutes les tâches/, /1 sur 1 à traiter/, /Te demande/, /Demande de départ/, /Ta dernière précision/, /Bilan/, /fichiers? changés?/, /Conversations liées/, /La suite/]) assert.match(texte, mot, theme); assert.doesNotMatch(texte, /critère de réussite/i, theme);
    assert.ok(await p.evaluer("!!detailLong.querySelector('.ctx, [data-geste=relais]')"), theme + ' : la conversation longue'); assert.equal(await boutons(), 'ouvrir,tardVu,vu', theme);
    await sur(a); texte = await p.evaluer('lecture.innerText'); for (const mot of [/En cours/, /Unreal/, /CPU 12 %/, /Étape 2 sur 3/, /Essayer/]) assert.match(texte, mot, theme);
    for (const [id, attendus] of [[a, 'ouvrir'], ['pause1', 'ouvrir'], ['ici1', 'arreter']]) { await sur(id); assert.equal(await boutons(), attendus, `${theme} : les boutons de ${id}`); }
    // une seule des deux se voit, et rien ne dépasse
    assert.deepEqual(await p.evaluer("[parId('panneau'), parId('deplier'), lecture].map(z => z.checkVisibility({ visibilityProperty: true }))"), [false, false, true], theme);
    await p.evaluer("{ const d = demo(); Object.assign(d.taches[0], { equipe: 'antigravity', type: 'fini', geste: 'tard', accord: null }); relever(); }"); await sur(q); await p.voir("lectureGestes.querySelectorAll('button').length === 3", theme + ' : trois boutons');
    assert.deepEqual(await p.evaluer("[[...lectureGestes.querySelectorAll('button')].map(b => b.textContent).join(), [...lectureGestes.querySelectorAll('button')].every(b => b.scrollWidth <= b.clientWidth), lecture.scrollWidth <= lecture.clientWidth, lectureCorps.scrollWidth <= lectureCorps.clientWidth]"), ['Ouvrir Antigravity,Remettre,Retirer', true, true, true], theme + ' : ils tiennent');
    await p.evaluer('fermerLecture()'); assert.deepEqual(await p.evaluer("[lecture.open, choisi, parId('panneau').checkVisibility({ visibilityProperty: true })]"), [false, null, true], theme + ' : la liste revient'); await bien(theme + ' : la fiche');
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

test('Fun : un agent se survole, se clique et s’ouvre dans les deux bureaux', { timeout: 60_000 }, async () => {
  const souris = (type, x, y, n = 1) => p.envoyer('Input.dispatchMouseEvent', { type, x, y, button: type === 'mouseMoved' ? 'none' : 'left', clickCount: n }), clic = async (x, y, n) => { for (const t of ['mousePressed', 'mouseReleased']) await souris(t, x, y, n); };
  const vu = {};
  for (const theme of ['geek', 'office']) {
    await p.aller('about:blank'); await p.aller(`http://localhost:${port}/?demo=un&theme=${theme}`); await p.voir("persos.get('demo0')?.auBureau", theme);
    await p.evaluer("window.ouverts = []; { const vrai = geste; geste = (id, g, v) => { if (g === 'ouvrir') ouverts.push(id); else return vrai(id, g, v); }; }");
    const { x, y } = await tete('demo0');
    await souris('mouseMoved', x, y); await p.voir("survol === 'demo0'", theme + ' : survol');
    await clic(x, y); await p.voir("choisi === 'demo0' && lecture.open && filDe === 'demo0' && !!filVu", theme + ' : le clic ouvre sa fiche');
    vu[theme] = await p.evaluer("[choisi, document.querySelector('#listes li.vise .corps').dataset.id, document.getElementById('i-titre').textContent, [...lectureGestes.querySelectorAll('button')].map(b => b.textContent).join()].join(' | ')");
    await p.cliquer('#i-retour'); await p.voir(fermee('lire') + ' && choisi === null', theme + ' : retour à la liste');
    await dormir(600); await clic(x, y, 1); await clic(x, y, 2); await p.voir("ouverts.join() === 'demo0'", theme + ' : le double-clic ouvre son app'); await dormir(400); assert.deepEqual(await p.evaluer("[lecture.open, filDe, choisi]"), [true, 'demo0', 'demo0'], theme + ' : sa fiche reste');
    // le deuxième clic tombe à côté, l'agent a bougé : sa fiche reste aussi
    await dormir(600); await clic(x, y, 1); await p.evaluer("window.vraiSous = sous; sous = () => null"); await clic(x, y, 2); await p.evaluer("sous = vraiSous"); await p.voir("ouverts.join() === 'demo0,demo0'", theme + ' : ouvert même s’il a bougé'); assert.deepEqual(await p.evaluer("[lecture.open, choisi]"), [true, 'demo0'], theme + ' : sa fiche reste, même s’il a bougé');
    await p.cliquer('#i-retour'); await p.voir(fermee('lire') + ' && choisi === null', theme + ' : « Toutes les tâches » revient à la liste');
    await dormir(200); await clic(x, y); await p.voir("choisi === 'demo0'", theme + ' : choisi');
    const vide = await p.evaluer("(() => { const r = scene.getBoundingClientRect(); return { x: r.left + 420, y: r.bottom - 90 }; })()"); await dormir(600); await clic(vide.x, vide.y); await p.voir("choisi === null && !lecture.open", theme + ' : un clic à côté revient à la liste');
    await bien(theme + ' : clics');
  }
  assert.equal(vu.office, vu.geek, 'les mêmes cartes dans les deux bureaux');
});

test('en Fun, la fiche prend la place de la liste, suit l’agent choisi et montre ses images', { timeout: 90_000 }, async t => {
  t.after(() => p.envoyer('Emulation.clearDeviceMetricsOverride')); await p.envoyer('Emulation.setDeviceMetricsOverride', { width: 1500, height: 820, deviceScaleFactor: 1, mobile: false });
  const clic = async (x, y) => { for (const type of ['mousePressed', 'mouseReleased']) await p.envoyer('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 }); };
  const cadre = () => p.evaluer("(() => { const r = lecture.getBoundingClientRect(); return [innerWidth - r.right, r.top - document.body.getBoundingClientRect().top, r.width].map(Math.round); })()"), tient = async ou => assert.equal(await p.evaluer("(() => { const r = lecture.getBoundingClientRect(), g = lectureGestes.getBoundingClientRect(); return r.left >= 0 && r.bottom <= innerHeight - 60 && g.bottom <= r.bottom; })()"), true, ou + ' : entière, au-dessus de « Nouvelle tâche »');
  const sur = (id, ou) => p.voir(`lecture.open && !!filVu && filDe === '${id}' && choisi === filDe`, ou), vide = "(() => { const r = scene.getBoundingClientRect(); const libre = (x, y) => document.elementFromPoint(x, y)?.tagName === 'CANVAS' && !sous({ clientX: x, clientY: y }); for (let y = r.bottom - 40; y > r.top; y -= 20) for (let x = r.left + 340; x < r.left + 1000; x += 20) if (libre(x, y)) return { x, y }; })()";
  for (const theme of ['geek', 'office']) {
    await p.aller('about:blank'); await visiter(theme); await dormir(500); const marge = await p.evaluer('marge()');
    const autres = await p.evaluer("derniers.filter(a => a.etat === 'travail' && ligneDe(a.id, derniers) === a.id && !lesTaches.some(q => q.id === a.id)).slice(0, 2).map(a => a.id)"); assert.equal(autres.length, 2);
    // de la liste : elle prend sa place, et le clavier la suit
    await p.evaluer(`document.querySelector('#listes .corps[data-id="${autres[0]}"]').scrollIntoView({ block: 'center' })`); await p.cliquer(`#listes .corps[data-id="${autres[0]}"]`); await sur(autres[0], theme + ' : une ligne ouvre sa fiche'); assert.deepEqual(await cadre(), [16, 16, 404], theme + ' : à la place de la liste'); await tient(theme); assert.deepEqual(await p.evaluer("[lecture.contains(document.activeElement), marge()]"), [true, marge], theme + ' : le clavier la suit, la pièce ne bouge pas');
    // de la pièce : elle passe à l'autre agent, au même endroit
    await p.evaluer(`cliquerAgent('${autres[1]}')`); await sur(autres[1], theme + ' : l’agent cliqué dans la pièce'); assert.deepEqual(await cadre(), [16, 16, 404], theme);
    // précédent et suivant, dans l'ordre de la liste
    const ordre = await p.evaluer("[...document.querySelectorAll('#listes > section > ul > li > .corps')].map(b => b.dataset.id)"), i = ordre.indexOf(autres[1]); assert.ok(i > 0);
    await p.cliquer('#i-avant'); await sur(ordre[i - 1], theme + ' : le précédent'); await p.cliquer('#i-apres'); await sur(autres[1], theme + ' : le suivant');
    await p.evaluer(`montrer('${ordre[0]}')`); await sur(ordre[0], 'le premier'); assert.deepEqual(await p.evaluer("[parId('i-avant').disabled, parId('i-apres').disabled]"), [true, false], theme + ' : le premier n’a pas de précédent');
    // élargir, et revenir
    await p.cliquer('#i-large'); assert.deepEqual(await cadre(), [16, 16, 640], theme + ' : élargie'); await tient(theme + ', élargie'); assert.equal(await p.evaluer("parId('i-large').getAttribute('aria-pressed')"), 'true'); await p.cliquer('#i-large'); assert.equal((await cadre())[2], 404);
    // quatre façons de revenir à la liste
    await p.touche('Escape', 'Escape'); await p.voir(fermee('lire') + " && choisi === null && !!document.activeElement.closest('#listes li')", theme + ' : Échap, et le clavier revient sur sa ligne');
    await p.evaluer(`cliquerAgent('${autres[0]}')`); await sur(autres[0], theme); await dormir(500); const v = await p.evaluer(vide); await clic(v.x, v.y); await p.voir(fermee('lire') + ' && choisi === null', theme + ' : un clic dans le vide');
    await p.evaluer(`cliquerAgent('${autres[0]}')`); await sur(autres[0], theme); await p.evaluer(`cliquerAgent(null)`); await p.voir(fermee('lire'), theme);
    await p.evaluer(`cliquerAgent('${autres[0]}')`); await sur(autres[0], theme); await p.cliquer('#i-retour'); await p.voir(fermee('lire') + " && parId('panneau').checkVisibility({ visibilityProperty: true })", theme + ' : « Toutes les tâches »');
    // un double-clic sur un agent qui a fini le range : sa fiche reste quand même, jusqu'à un clic à côté
    const rendre = "lesTaches.find(q => q.type === 'fini' && q.lien && rendu(q) && !q.attente && !aRelire(q) && derniers.some(a => a.id === q.id))?.id", fini = await p.evaluer(rendre); assert.ok(fini, 'la démo a un agent qui a fini');
    if (fini) {
      const partie = `!lesTaches.some(q => q.id === '${fini}') && !document.querySelector('#listes li.vise')`;
      await p.evaluer(`cliquerAgent('${fini}')`); await sur(fini, 'fini'); await p.evaluer(`ouvrirAgent('${fini}')`); await p.voir(partie, 'il est rangé'); await dormir(300); assert.deepEqual(await p.evaluer("[lecture.open, filDe, choisi, parId('i-titre').textContent.length > 0]"), [true, fini, fini, true], 'sa fiche reste');
      await p.evaluer('cliquerAgent(null)'); await p.voir(fermee('lire') + ' && choisi === null', 'un clic à côté revient à la liste');
      await p.cliquer('#defaire button'); await p.voir(`lesTaches.some(q => q.id === '${fini}')`, 'annulé'); await p.evaluer(`montrer('${fini}')`); await sur(fini, 'de retour'); await p.evaluer("garde = filDe"); await p.cliquer('#i-gestes [data-geste=vu]'); await p.voir(fermee('lire'), 'rangé d’un bouton, sa fiche se ferme'); await p.cliquer('#defaire button');
    }
    // la liste cachée : la fiche s'ouvre quand même, et ramène à la liste
    await p.evaluer('ranger(true)'); await p.evaluer(`cliquerAgent('${autres[0]}')`); await sur(autres[0], theme + ' : liste cachée'); assert.equal(await p.evaluer('marge()'), marge, theme + ' : la pièce lui laisse la place'); await p.cliquer('#i-retour'); await p.voir(fermee('lire') + ' && !replie', theme + ' : la liste revient');
    // un texte commencé la retient
    await p.evaluer(`montrer('${autres[1]}')`); await sur(autres[1], theme); await commencerTexte(); await p.evaluer(`cliquerAgent('${autres[0]}')`); await p.evaluer('cliquerAgent(null)'); await p.cliquer('#i-avant'); await dormir(200); assert.deepEqual(await p.evaluer("[lecture.open, filDe, choisi, champReponse.value]"), [true, autres[1], autres[1], 'Un texte commencé'], theme + ' : un texte commencé la retient');
    await finirTexte(); await p.evaluer("info.hidden = true; finSignal = 0");
    // « Plus tard » ramène à la liste ; Échap ferme d'abord les échéances
    const question = await p.evaluer("lesTaches.find(q => q.type === 'question' && !q.panne && q.geste !== 'tard').id"); await p.evaluer(`montrer('${question}')`); await sur(question, theme); await p.cliquer('#i-gestes [data-geste=tardVu]'); await p.touche('Escape', 'Escape'); assert.deepEqual(await p.evaluer("[lecture.open, lectureGestes.querySelectorAll('[data-geste=tard]').length]"), [true, 0], theme);
    await p.cliquer('#i-gestes [data-geste=tardVu]'); await p.cliquer('#i-gestes [data-geste=tard]'); await p.voir(fermee('lire') + ` && lesTaches.find(q => q.id === '${question}').geste === 'tard'`, theme + ' : « Plus tard » ramène à la liste');
    await bien(theme + ' : la fiche');
  }
  await visiter('geek'); await p.evaluer("void suivreAgent(derniers.find(a => mediasDemo(a.id).total > 4).id)"); await p.voir("lecture.open && lectureCorps.querySelectorAll('.medias:not([hidden]) .media').length === 4", 'ses images');
  // copier une photo : depuis sa vignette, avec « Copier », et au clavier. Le presse-papiers du PC n'est pas touché.
  await p.evaluer("window.copies = []; navigator.clipboard.write = async ([x]) => { const i = await createImageBitmap(await x.getType('image/png')); window.copies.push(x.types + ' ' + i.width + 'x' + i.height); }"); const copies = n => p.voir(`copies.length === ${n} && copies.every(c => c === 'image/png 1600x900')`, `${n} copies, entières`);
  await p.cliquer('#i-corps .m-copier'); await copies(1); await p.voir("!!lectureCorps.querySelector('.m-copier.dit')", 'la vignette dit que c’est copié'); assert.ok(await p.evaluer("!visionneuse.open"), 'copier n’ouvre pas la photo');
  await p.cliquer('#i-corps .media'); await p.voir(ouverte('visionneuse'), 'une image en grand'); await p.cliquer('#v-copier'); await copies(2); await p.voir("parId('v-copier').textContent === 'Copié'", 'le bouton le dit'); await p.touche('c', 'KeyC', 2); await copies(3);
  await p.evaluer('agrandir(2)'); assert.ok(await p.evaluer("parId('v-copier').hidden"), 'rien à copier sans aperçu'); await p.evaluer('agrandir(0)');
  await p.evaluer("navigator.clipboard.write = async () => { throw new Error('refusé'); }"); await p.cliquer('#v-copier'); await p.voir("parId('v-copier').textContent === 'Réessaie'", 'un refus se voit'); await p.cliquer('#v-fermer'); await p.voir(fermee('visionneuse') + ' && lecture.open', 'la fiche reste'); await p.cliquer('#i-retour');
  // une petite fenêtre : la fiche y tient encore
  await p.envoyer('Emulation.setDeviceMetricsOverride', { width: 400, height: 520, deviceScaleFactor: 1, mobile: false }); await p.evaluer("montrer('demo0')"); await p.voir('lecture.open && !!filVu', 'en petit'); await tient('en petit'); await p.cliquer('#i-large'); await tient('en petit, élargie');
  await bien('la fiche');
});

test('un agent qui part emporte sa fiche, sauf si tu y écris', { timeout: 60_000 }, async () => {
  for (const theme of ['geek', 'iris', 'nacre']) {
    await p.aller('about:blank'); await visiter(theme); await p.evaluer("window.absents = []; window.vraieDemo5 = demo; demo = () => { const d = vraieDemo5(); d.agents = d.agents.filter(a => !absents.includes(a.id)); return d; }");
    const [a, b, c] = await p.evaluer("derniers.filter(a => a.etat === 'travail' && a.equipe === 'claude' && !a.chef && !a.parent && !lesTaches.some(q => q.id === a.id) && !derniers.some(x => x.chef === a.id || x.parent === a.id)).slice(0, 3).map(a => a.id)"), ouvrir = async id => { await p.evaluer(`montrer('${id}')`); await p.voir(`lecture.open && !!filVu && filDe === '${id}'`, id); }, part = async (id, avant = '') => { await p.evaluer(`${avant}; absents.push('${id}'); relever()`); await dormir(100); return p.evaluer('lecture.open'); };
    assert.ok(c, theme); await ouvrir(a); assert.equal(await part(b), true, theme + ' : un autre part'); assert.equal(await part(a), false, theme + ' : il part'); assert.equal(await p.evaluer('choisi'), null, theme);
    await ouvrir(c); assert.equal(await part(c, "zoneReponse.hidden = false; champReponse.value = 'Oui'"), true, theme + ' : ta réponse en cours'); await p.evaluer("champReponse.value = ''; zoneReponse.hidden = true; fermerLecture(); absents = []; relever()");
    await ouvrir(c); assert.equal(await part(c, "filEchos.push('Oui')"), true, theme + ' : un message retiré de la file reste lisible'); await p.evaluer('fermerLecture()');
    await p.evaluer("void suivreAgent('claude:rangee', { nom: 'Rangée', projet: 'Projet A', t: heure() })"); await p.voir("lecture.open && filDe === 'claude:rangee'", 'une conversation rangée'); await p.evaluer('relever()'); await dormir(100); assert.equal(await p.evaluer('lecture.open'), true, theme + ' : ouverte sur une conversation déjà rangée'); await p.evaluer('fermerLecture()');
    await bien(theme + ' : départs');
  }
});

test('ouvrir un agent qui a fini le fait partir tout de suite, et « Annuler » le ramène', { timeout: 60_000 }, async () => {
  for (const theme of ['geek', 'iris', 'nacre']) {
    await p.aller('about:blank'); await visiter(theme);
    const [fini, question, attente] = await p.evaluer("[q => rendu(q) && !q.attente && !q.aVoir, q => q.type === 'question' && !q.geste, q => q.type === 'fini' && (q.attente || q.aVoir)].map(f => lesTaches.find(f)?.id)"), la = id => p.evaluer(`lesTaches.some(q => q.id === '${id}') && derniers.some(a => a.id === '${id}')`);
    for (const id of [question, attente].filter(Boolean)) { await p.evaluer(`geste('${id}', 'ouvrir')`); assert.equal(await la(id), true, theme + ' : il attend quelque chose, il reste'); }
    assert.equal(await p.evaluer('defaire.hidden'), true, theme); await p.evaluer(`geste('${fini}', 'ouvrir')`); assert.equal(await la(fini), false, theme + ' : il part'); assert.equal(await p.evaluer('defaire.checkVisibility()'), true, theme + ' : « Annuler »');
    await p.cliquer('#defaire button'); await p.voir(`lesTaches.some(q => q.id === '${fini}') && derniers.some(a => a.id === '${fini}')`, theme + ' : il revient');
    // quelque chose à tester : il reste, et le dit au-dessus de lui avant même que tu l'ouvres
    const dit = id => p.evaluer(`(() => { const x = persos.get('${id}'), carte = document.querySelector('#listes .corps[data-id="${id}"]')?.textContent || ''; if (SERIEUX) return [carte.includes('À relire')]; const vrai = mesurerLigne, l = []; mesurerLigne = (t, ...a) => { l.push(t); return vrai(t, ...a); }; try { afk(x, ...sommet(x), 1); } finally { mesurerLigne = vrai; } return [carte.includes('À relire'), l.includes('À relire'), l.includes("C'est fait")]; })()`), relit = oui => theme === 'geek' ? [oui, oui, !oui] : [oui];
    assert.deepEqual(await dit(fini), relit(false), theme + ' : rien à voir, « C’est fait »'); const [essai] = await p.evaluer("[lesTaches.find(q => rendu(q) && q.aVoir)?.id]"); if (essai) assert.deepEqual(await dit(essai), relit(true), theme + ' : il reste ton essai, « À relire »');
    await p.evaluer(`window.vraieDemo4 = demo; demo = () => { const d = vraieDemo4(); for (const q of d.taches) if (q.id === '${fini}') q.aTester = true; return d; }; relever()`); await p.evaluer(`geste('${fini}', 'ouvrir')`); assert.equal(await la(fini), true, theme + ' : à tester, il reste'); assert.deepEqual(await dit(fini), relit(true), theme + ' : il reste après « Ouvrir », donc « À relire »');
    await p.evaluer(`demo = () => { const d = vraieDemo4(); for (const q of d.taches) if (q.id === '${fini}') q.aTester = q.valide = true; return d; }; relever()`); assert.deepEqual(await dit(fini), relit(false), theme + ' : validé, plus rien à relire'); await p.evaluer('demo = vraieDemo4; relever()'); await bien(theme);
  }
});

test('en Sérieux, le bord gauche règle la largeur de la fiche dans toutes les listes', async t => {
  t.after(() => p.envoyer('Emulation.clearDeviceMetricsOverride'));
  const taille = width => p.envoyer('Emulation.setDeviceMetricsOverride', { width, height: 840, deviceScaleFactor: 1, mobile: false });
  const largeur = () => p.evaluer('lecture.offsetWidth');
  const tirer = async (delta, clics = 1) => {
    await p.voir("!lecture.getAnimations().some(a => a.animationName === 'ir-arriver')", 'fiche en place');
    const x = await p.evaluer('lecture.getBoundingClientRect().left + 4');
    assert.equal(await p.evaluer(`document.elementFromPoint(${x}, 380)?.id`), 'i-largeur');
    const souris = (type, x, clickCount = 0) => p.envoyer('Input.dispatchMouseEvent', { type, x, y: 380, button: 'left', clickCount });
    await souris('mousePressed', x, clics);
    if (delta) await souris('mouseMoved', x + delta);
    await souris('mouseReleased', x + delta, clics);
  };
  await taille(1500); await visiter('iris');
  await p.cliquer('#listes .urgent .corps'); await p.voir('lecture.open && !!filVu', 'la fiche depuis la vue d’ensemble');
  assert.equal(await largeur(), 420);
  await tirer(-200); assert.equal(await largeur(), 620);
  assert.equal(await p.evaluer("parId('panneau').getBoundingClientRect().right === lecture.getBoundingClientRect().left"), true);
  await p.cliquer('#x-vues [data-vue="En cours"]'); await p.cliquer('#listes section[data-liste="En cours"] .corps');
  assert.equal(await largeur(), 620, 'la largeur suit le changement de liste');
  await tirer(100); assert.equal(await largeur(), 520);
  await tirer(-900); assert.ok(await p.evaluer("parId('panneau').offsetWidth >= 480"), 'la liste garde sa place');
  const limite = await p.evaluer("Math.round(innerWidth - parId('panneau').getBoundingClientRect().left - 480)");
  assert.equal(await largeur(), limite);
  await taille(1900); assert.equal(await largeur(), limite, 'la largeur retenue est celle affichée');
  await taille(600); assert.ok(await largeur() <= 600);
  await taille(1500); await tirer(0); await tirer(0, 2); assert.equal(await largeur(), 420, 'double-clic');
  await p.evaluer("parId('i-largeur').focus()"); await p.touche('ArrowLeft', 'ArrowLeft'); assert.ok(await largeur() > 420);
  await p.touche('ArrowRight', 'ArrowRight'); assert.equal(await largeur(), 420);
  await tirer(280); assert.equal(await largeur(), 360);
  await p.touche('Enter', 'Enter'); assert.equal(await largeur(), 420);
  for (const theme of ['nacre', 'lagon', 'argile', 'fjord', 'sauge', 'velours']) {
    await visiter(theme); await p.cliquer('#ir-focus .corps');
    await p.voir('lecture.open && !!filVu', theme);
    await tirer(-120); assert.equal(await largeur(), 540, theme);
    await tirer(0); await tirer(0, 2); assert.equal(await largeur(), 420, theme);
  }
  await taille(350);
  assert.equal(await largeur(), 350, 'la fiche tient dans une petite fenêtre');
  await bien('largeur du panneau');
});

test('en Sérieux, un seul panneau à droite suit la ligne choisie, et répond sur place', { timeout: 60_000 }, async t => {
  t.after(() => p.envoyer('Emulation.clearDeviceMetricsOverride')); await p.envoyer('Emulation.setDeviceMetricsOverride', { width: 1500, height: 820, deviceScaleFactor: 1, mobile: false });
  const ligne = id => `#listes .corps[data-id="${id}"]`, sur = id => p.voir(`lecture.open && !!filVu && filDe === '${id}' && choisi === filDe && document.querySelector('#listes li.vise > .corps')?.dataset.id === filDe`, 'le panneau et la ligne : ' + id), lu = () => p.evaluer('lecture.innerText'), choix = async sel => { await p.evaluer(`document.querySelector(${JSON.stringify(sel)}).scrollIntoView({ block: 'center' })`); await p.cliquer(sel); }; // au milieu : l'en-tête du tableau reste en haut
  for (const theme of ['nacre', 'iris']) {
    await p.aller('about:blank'); await visiter(theme);
    const [cours, autre, question, fini] = await p.evaluer("(() => { const libres = derniers.filter(a => a.etat === 'travail' && a.equipe === 'claude' && a.avancement && !a.chef && !lesTaches.some(q => q.id === a.id)); return [libres[0].id, libres[1].id, lesTaches.find(q => q.type === 'question' && !q.panne && q.geste !== 'tard').id, lesTaches.find(q => q.type === 'fini' && !q.attente && q.geste !== 'tard').id]; })()");
    assert.equal(await p.evaluer("document.querySelectorAll('[data-geste=suivre]').length"), 0, theme + ' : plus de « Suivi »');
    await choix(ligne(cours)); await sur(cours); assert.equal(await p.evaluer('document.activeElement.dataset.id'), cours, theme + ' : le clavier reste dans la liste');
    const cadre = await p.evaluer("(() => { const r = lecture.getBoundingClientRect(), l = parId('panneau').getBoundingClientRect(); return [Math.round(innerWidth - r.right), Math.round(innerHeight - r.bottom), Math.round(r.left - l.right), Math.round(r.top - document.body.getBoundingClientRect().top)]; })()"); assert.deepEqual(cadre, [0, 0, 0, 0], theme + ' : ancré à droite, à côté du tableau');
    const texte = await lu(); for (const mot of [/En cours/, /Demande de départ/, /Étape \d+ sur \d+/, /Ouvrir/]) assert.match(texte, mot, theme); assert.doesNotMatch(texte, /critère de réussite/i, theme);
    await choix(ligne(autre)); await sur(autre);
    // sa question, son bilan et ses boutons sont au même endroit
    await choix(ligne(question)); await sur(question); assert.deepEqual(await p.evaluer("[...lectureGestes.querySelectorAll('button')].map(b => b.textContent)"), ['Ouvrir', 'Plus tard', 'Fait']);
    await p.cliquer('#i-gestes [data-geste=tardVu]'); await p.voir("lectureGestes.querySelectorAll('[data-geste=tard]').length > 2", 'les échéances'); await p.touche('Escape', 'Escape'); assert.deepEqual(await p.evaluer("[lecture.open, lectureGestes.querySelectorAll('[data-geste=tard]').length]"), [true, 0], theme + ' : Échap ferme d’abord les échéances');
    // un texte commencé garde le panneau et la ligne sur le même agent
    await commencerTexte(); await choix(ligne(autre)); await p.evaluer(`montrer('${cours}')`); await p.cliquer('#x-vues [data-vue="Terminé"]'); await dormir(200);
    assert.deepEqual(await p.evaluer("[lecture.open, filDe, choisi, vueListe, champReponse.value]"), [true, question, question, '', 'Un texte commencé'], theme + ' : rien ne bouge');
    await finirTexte(); await p.evaluer("info.hidden = true; finSignal = 0");
    await choix(ligne(question)); await sur(question);
    await p.cliquer('#i-fermer'); await p.voir(fermee('lire') + ' && choisi === null', theme + ' : seule la fermeture explicite désélectionne la question');
    await choix(ligne(fini)); await sur(fini); await p.voir("lecture.querySelector('[data-fiche=valider]')?.checkVisibility()", theme + ' : le bilan'); await p.touche('Escape', 'Escape'); await p.voir(fermee('lire') + ' && choisi === null', theme + ' : Échap le ferme');
    await choix(ligne(cours)); await sur(cours); await p.cliquer('#i-fermer'); await p.voir(fermee('lire') + ' && choisi === null', theme + ' : la croix aussi');
    // les autres onglets le cachent, et il revient ; une vue le ferme
    await choix(ligne(cours)); await sur(cours); await p.cliquer('#ouvrir-avancement'); assert.equal(await p.evaluer('lecture.checkVisibility({ visibilityProperty: true })'), false, 'caché dans Projets'); await p.cliquer('#ouvrir-bureau'); assert.equal(await p.evaluer('lecture.checkVisibility({ visibilityProperty: true })'), true);
    await p.cliquer('#x-vues [data-vue="À lancer"]'); await p.voir(fermee('lire'), 'une vue le ferme'); assert.deepEqual(await p.evaluer("[zoneNotes.querySelectorAll('li').length, travailVu.file.length > 3, !!zoneNotes.querySelector('.plus'), [...zoneNotes.querySelectorAll('.n-corps')].every(b => b.querySelector('.n-etat')?.textContent)]"), [await p.evaluer('travailVu.file.length'), true, false, true], theme + ' : « À lancer » montre tout, et ce que chaque tâche attend');
    await p.cliquer('#x-vues [data-vue=""]');
    // l'agent parti, son panneau aussi
    await choix(ligne(cours)); await sur(cours); await p.evaluer(`window.vraieDemo3 = demo; demo = () => { const d = vraieDemo3(); d.agents = d.agents.filter(a => a.id !== '${cours}'); return d; }; relever()`); await p.voir(fermee('lire') + ' && choisi === null', theme + ' : l’agent parti'); await p.evaluer('demo = vraieDemo3; relever()');
    await bien(theme + ' : le panneau');
  }
  // un accord et un choix se donnent sur la carte ou dans le panneau, comme en Fun
  await p.evaluer("window.envois = []; { const vrai = geste; geste = (id, g, v) => /^(accepter|refuser)$/.test(g) ? envois.push([g, v]) : vrai(id, g, v); } window.vraieDemo4 = demo; demo = () => { const d = vraieDemo4(), q = d.taches.find(q => q.type === 'question' && !q.panne); q.accord = window.choix ? { cle: 8, questions: questionsDemo } : { cle: 7, titre: 'Ton accord', detail: 'npm test', entier: true }; return d; }; relever()");
  await p.voir("!!document.querySelector('#listes [data-geste=accepter]')", 'l’accord'); assert.deepEqual(await p.evaluer("[...document.querySelector('#listes [data-geste=accepter]').parentNode.children].map(b => b.textContent)"), ['Accepter', 'Refuser', 'Voir']);
  await p.cliquer('#listes [data-geste=accepter]'); await p.cliquer('#listes [data-geste=repondre]'); await p.voir("lecture.open && !!filVu?.accord && choisi === filDe", 'sa demande'); await p.cliquer('#i-gestes [data-geste=refuser]'); assert.deepEqual(await p.evaluer('envois'), [['accepter', 7], ['refuser', 7]]); await p.cliquer('#i-fermer');
  await p.evaluer('window.choix = true; relever()'); await p.voir("document.querySelector('#listes [data-geste=repondre]')?.textContent === 'Choisir'", 'ses questions'); await p.cliquer('#listes [data-geste=repondre]'); await p.cliquer('#i-cartes [data-choix="0"]'); await p.cliquer('#i-envoyer'); await p.voir("document.querySelector('#i-cartes [aria-current]').textContent === 'Touches'", 'la question suivante');
  // en changeant de mode, la fiche reste sur le même agent, à sa place dans ce mode
  const id = await p.evaluer('filDe'), place = () => p.evaluer("[lecture.open, filDe, choisi, lecture.lastElementChild.id, lecture.offsetWidth, parId('i-barre').checkVisibility(), parId('panneau').checkVisibility({ visibilityProperty: true })]");
  await p.evaluer("habiller('geek')"); await p.voir("!SERIEUX", 'en Fun'); await dormir(300); assert.deepEqual(await place(), [true, id, id, 'i-gestes', 404, true, false], 'en Fun, à la place de la liste');
  await p.evaluer("habiller('iris')"); await p.voir("SERIEUX", 'en Sérieux'); await dormir(300); assert.deepEqual(await place(), [true, id, id, 'i-reponse', 420, false, true], 'en Sérieux, à côté du tableau');
  await bien('le panneau de Sérieux');
});

test('Un agent qui attend son équipe ou la fin d’un travail est dans « En attente »', { timeout: 60_000 }, async () => {
  for (const [theme, cours] of [['geek', 'En cours'], ['iris', 'En cours'], ['nacre', 'En cours']]) {
    await p.aller('about:blank'); await visiter(theme); await p.voir("!!document.querySelector('#listes section')", 'la liste');
    const rangs = await p.evaluer(`(() => {
      const d = demo(), modele = d.agents.find(a => a.etat === 'travail'), a = (id, x) => ({ ...modele, id, nom: id, chef: undefined, parent: undefined, origine: 'Session', genre: 'cafe', action: 'Attend : Build the game', avancement: undefined, ...x });
      d.taches = [['relu', { attente: 'La PR attend la relecture de Paul.', autrui: true }], ['essai', { aVoir: 'Il reste ton essai.' }]].map(([id, x]) => ({ id, equipe: 'claude', nom: id, projet: 'Demo', type: 'fini', texte: 'Fini.', t: Date.now() - 60000, reste: true, ...x })); d.agents = [a('patient', { attente: true }), a('pr', { attente: true, action: 'Attend : Wait until PR 12 is merged' }), a('bref'), a('chef', { attente: true }), a('aide', { chef: 'chef', origine: 'Sous-agent', genre: 'code' }), a('repos', { etat: 'pause', genre: 'pause', action: 'En pause' }), a('aide2', { chef: 'repos', origine: 'Sous-agent', genre: 'code' }), a('mene', { genre: 'pense', action: 'Réfléchit' }), a('aide3', { chef: 'mene', origine: 'Sous-agent', genre: 'code' }), a('code', { genre: 'code', action: 'Écrit a.js' })]; recevoir(d);
      return Object.fromEntries(['patient', 'pr', 'bref', 'chef', 'repos', 'mene', 'code', 'relu', 'essai'].map(id => [id, document.querySelector('#listes .corps[data-id="' + id + '"]')?.closest('section').dataset.liste]));
    })()`);
    assert.deepEqual(rangs, { patient: 'En attente', pr: 'En attente', bref: cours, chef: 'En attente', repos: 'En attente', mene: cours, code: cours, relu: 'En attente', essai: 'Terminé' }, theme); // « mene » travaille en même temps que son équipe
    if (!enSerieux(theme)) assert.deepEqual(await p.evaluer("['patient', 'pr', 'repos', 'relu', 'essai'].map(id => { const { d, but } = persos.get(id); return [d.etat, d.action, bureaux.includes(but), coins.includes(but)]; })"), [['travail', 'En attente : Build the game', true, false], ['travail', 'En attente : Wait until PR 12 is merged', true, false], ['travail', 'En attente de son équipe', true, false], ['travail', "En attente d'une relecture", true, false], ['pause', 'En pause', false, true]], theme + ' : seul celui qui a fini va en zone AFK');
    assert.match(await p.evaluer("document.querySelector('#listes .corps[data-id=repos] .act').textContent"), /Attend son équipe · 1 sous-agent/, theme);
  }
});

test('Un sujet relayé à une autre conversation ne te demande rien, et sa ligne y mène', { timeout: 60_000 }, async () => {
  for (const theme of ['geek', 'iris', 'nacre']) {
    await p.aller('about:blank'); await visiter(theme); await p.voir("!!document.querySelector('#listes section')", 'la liste');
    await p.evaluer(`{ const d = demo(), m = d.agents.find(a => a.etat === 'travail'), a = (id, nom, x) => ({ ...m, id, nom, projet: 'Demo', contexte: null, relais: undefined, avancement: null, conso: null, logiciels: null, action: 'Lance les tests', ...x }), pause = { etat: 'pause', genre: 'pause', action: 'En pause' };
      d.vigile = null; d.agents = [a('passe', 'Histoire', pause), a('suite', 'Décor des galeries')]; d.taches = [{ id: 'passe', equipe: 'claude', nom: 'Histoire', projet: 'Demo', type: 'fini', texte: 'Fait.', geste: '', lien: 'demo', t: Date.now() - 60000, reste: true, autrui: true, attente: 'Elle attend ton feu vert.', relaye: { id: 'suite', nom: 'Décor des galeries', etat: 'travail' } }]; demo = () => d; relever(); }`);
    await p.voir("lesTaches.length === 1 && lesTaches[0].id === 'passe'", theme); if (enSerieux(theme)) await p.cliquer('#x-vues [data-vue="En attente"]');
    assert.equal(await p.evaluer("[...document.querySelectorAll('#listes section')].find(s => s.querySelector('.corps[data-id=passe]')).dataset.liste"), 'En attente', theme); assert.equal(await p.evaluer('aTraiter.size'), 0, theme);
    assert.match(await p.evaluer("document.querySelector('#listes .corps[data-id=passe] .act').textContent"), /Rien à faire ici/, theme); assert.match(await p.evaluer("document.querySelector('#listes .sousconv[data-id=suite]').innerText.replace(/\\s+/g, ' ')"), /^Relayé à « Décor des galeries » au travail$/, theme);
    if (!enSerieux(theme)) assert.deepEqual(await p.evaluer("[persos.get('passe').d.action, patienteAuPoste(persos.get('passe').d)]"), ['Relayé à Décor des galeries', true], theme);
    await p.cliquer('#listes .sousconv[data-id=suite]'); await p.voir("lecture.open && filDe === 'suite'", theme + ' : un clic ouvre sa fiche'); await p.evaluer('fermerLecture()'); await bien(theme + ' : un sujet relayé');
    // elle est du même groupe et attend elle-même un travail : une seule ligne, avec son vrai état, et le nombre la compte
    await p.evaluer(`{ const d = demo(); Object.assign(d.agents[1], { parent: 'passe', parentNom: 'Histoire', genre: 'cafe', attente: true, action: 'Attend : le build' }); d.taches[0].enCours = true; demo = () => d; relever(); }`); await p.voir("document.querySelectorAll('#listes .sousconv[data-id=suite]').length === 1 && document.querySelector('#listes .sousconv[data-id=suite] .s-etat').textContent === 'Attend : le build'", theme + ' : son vrai état');
    assert.deepEqual(await p.evaluer("[document.querySelector('#listes .sousconv[data-id=suite] .s-nom').textContent, nombreDe(listesVues.find(l => l[0] === 'En attente'))]"), ['Relayé à « Décor des galeries »', 2], theme);
  }
});

// Chaque carte est un calque à part : le menu de la première passait sous celles d'« En cours ».
test('Iris et Nacre : tous les choix de « Plus tard » se cliquent', { timeout: 60_000 }, async t => {
  t.after(() => p.envoyer('Emulation.clearDeviceMetricsOverride'));
  // « Ce soir » disparaît à 17 h. Fixer l'heure du relevé de démo, quelle que soit celle du PC.
  const horaires = [[16, 59, ['Dans 1 h', 'Ce soir', 'Demain', 'Sans rappel']], [17, 0, ['Dans 1 h', 'Demain', 'Sans rappel']]];
  for (const [h, min, choix] of horaires) for (const theme of ['iris', 'nacre']) for (const [width, height] of [[1480, 860], [744, 512]]) {
    const ou = `${theme} ${width} à ${h} h ${min}`; await p.envoyer('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false }); await visiter(theme);
    await p.evaluer(`{ const d = demo(); d.heure = new Date().setHours(${h}, ${min}, 0, 0); d.taches = [{ ...d.taches.find(q => q.panne), accord: null }]; demo = () => d; relever(); }`); await p.voir('lesTaches.length === 1', ou);
    await p.cliquer('#ir-focus [data-geste=tardVu]'); await p.voir("!!document.querySelector('#ir-focus .quand-tard')", ou + ' : le menu');
    assert.deepEqual(await p.evaluer("[...document.querySelectorAll('#ir-focus .quand-tard button')].map(b => b.textContent)"), choix, ou + ' : les échéances');
    assert.deepEqual(await p.evaluer("[...document.querySelectorAll('#ir-focus .quand-tard button')].filter(b => { b.scrollIntoView({ block: 'nearest' }); const r = b.getBoundingClientRect(); return !b.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)); }).map(b => b.textContent)"), [], ou + ' : recouverts');
    await p.cliquer('#ir-focus .quand-tard button:last-child'); await p.voir("gestesDemo.get(lesTaches[0].id) === 'tard'", ou + ' : mise de côté'); await bien(ou);
  }
});

async function verifierSurvolNouvelle() {
  await p.voir("parId('nouvelle').matches(':hover') && getComputedStyle(parId('nouvelle'), '::before').opacity === '1' && getComputedStyle(parId('nouvelle'), '::after').opacity === '1'", 'reflet et éclairage du +');
  assert.ok(await p.evaluer("!document.querySelector('#nouvelle canvas') && getComputedStyle(parId('nouvelle').querySelector('svg')).transform !== 'none'"), 'le + tourne sans vague à droite');
}

test('Iris et Nacre : survol de Nouvelle tâche, navigation et animations réduites dans Projets', async t => {
  t.after(() => p.envoyer('Emulation.clearDeviceMetricsOverride'));
  t.after(() => p.envoyer('Emulation.setEmulatedMedia', { features: ANIMEE }));
  const taille = width => p.envoyer('Emulation.setDeviceMetricsOverride', { width, height: 900, mobile: false, deviceScaleFactor: 1 });
  const pointer = (x, y) => p.envoyer('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
  const places = () => p.evaluer(`['nouvelle','nom-nouvelle'].map(id => { const r = parId(id).getBoundingClientRect(); return [r.x, r.y, r.width, r.height]; })`);
  const mouvement = sel => `document.getAnimations().some(a => a.id === 'ir-projets' && a.effect.target.matches('${sel}'))`;
  const calme = () => p.voir("!document.getAnimations().some(a => a.id === 'ir-projets')", 'fin des effets');
  const ouvrir = async rubrique => p.cliquer('[data-sous-onglet=' + rubrique + ']');
  for (const [largeur, ton] of [[1440, 'iris'], [1080, 'nacre']]) {
    await taille(largeur);
    await pointer(480, 430);
    await p.aller(`http://localhost:${port}/?demo=charge&replie&theme=${ton}`);
    await p.evaluer("Object.assign(parId('nouvelle').querySelector('kbd'), {hidden:false, textContent:'Ctrl + Alt + N'})");
    const avant = await places(), [x, y, w, h] = avant[0];
    await pointer(x + w * .6, y + h / 2);
    await verifierSurvolNouvelle();
    assert.deepEqual(await places(), avant, 'survol sans déplacement');
    assert.ok(await p.evaluer(`(() => {
      const bouton = parId('nouvelle');
      return [parId('nom-nouvelle'), bouton.querySelector('kbd')].every(e => e.checkVisibility() && e.getBoundingClientRect().right <= bouton.getBoundingClientRect().right);
    })()`), 'libellé et raccourci visibles dans le bouton');
    await p.cliquer('#nouvelle');
    await p.voir(ouverte('lanceur'), 'ouverture en un clic');
    await p.cliquer('#l-fermer');
    await p.cliquer('#ouvrir-avancement');
    await p.cliquer('#a-projets [data-projet="Projet A"]');
    await p.voir(mouvement('.vs-point i'), 'jalons des versions');
    await ouvrir('conversations');
    await p.voir(mouvement('.a-conversation'), 'conversations');
    await p.voir(mouvement('#a-sous-onglets button'), 'déplacement du trait');
    await ouvrir('memoire');
    await p.voir(mouvement('.m-enfants'), 'branches de mémoire');
    await p.cliquer('#m-arbre [data-fiche=m1]');
    await p.voir(mouvement('#m-fiche'), 'ouverture de la fiche');
    await p.cliquer('#m-fiche [data-fermer]');
    await calme();
    await p.evaluer("suivreAvancement(); fichesProjets.ouvrir('Projet A')");
    await dormir(120);
    assert.equal(await p.evaluer(mouvement('*')), false, 'une actualisation identique reste calme');
    await bien(ton + ' dans Projets');
  }
  await p.envoyer('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  await ouvrir('versions'); await ouvrir('conversations'); await dormir(100);
  assert.equal(await p.evaluer(mouvement('*')), false);
  await p.evaluer("allerOnglet('bureau')");
  const [[x, y]] = await places();
  await pointer(x + 24, y + 20);
  assert.deepEqual(await p.evaluer(`[getComputedStyle(parId('nouvelle'), '::before').opacity, !!document.querySelector('#nouvelle canvas'), parId('nouvelle').getAnimations({subtree:true}).length]`), ['1', false, 0]);
  await bien('réduction des animations');
});

async function preparerCarte() {
  await p.evaluer(`(() => {
    clearTimeout(prochain);
    const d = demo(), a = d.agents.find(a => a.etat === 'travail' && a.avancement && !a.attente);
    a.id = 'essai-carte';
    a.ouvrable = true;
    a.equipe = 'codex';
    d.agents = [a]; d.taches = [];
    window.simulerEtat = (etat, fait = 1) => {
      a.attente = etat === 'attente';
      a.avancement = { fait, total: 4, pct: fait * 25 };
      const question = etat === 'question' || etat === 'panne';
      d.taches = ['attente','cours'].includes(etat) ? [] : [{
        id:a.id, equipe:a.equipe, nom:a.nom, projet:a.projet, lien:'demo', type:question?'question':'fini',
        t:Date.now(), texte:'Essai', repondre:'direct', panne:etat === 'panne', aVoir:etat === 'relire' ? 'À tester' : ''
      }];
      recevoir(d);
    };
    window.effetsCarte = () => document.getAnimations().filter(a => a.id === 'ir-statut');
    simulerEtat('cours');
  })()`);
}

test('Fun : les portraits, les statuts et les fenêtres suivent la pièce', { timeout: 45_000 }, async t => {
  t.after(() => p.envoyer('Emulation.clearDeviceMetricsOverride'));
  t.after(() => p.envoyer('Emulation.setEmulatedMedia', { features: ANIMEE }));
  await p.envoyer('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await p.aller(`http://localhost:${port}/?demo=charge&theme=geek`);
  await p.voir("document.querySelector('#listes .cours .tete')?.checkVisibility()", 'pièce et liste');
  const cadre = () => p.evaluer("['jeu','panneau','nouvelle'].map(id => parId(id).getBoundingClientRect().toJSON())");
  const avant = await cadre();
  await p.envoyer('Input.dispatchMouseEvent', { type: 'mouseMoved', x: avant[2].x + 20, y: avant[2].y + 20 });
  await verifierSurvolNouvelle();
  assert.deepEqual(await cadre(), avant);
  await p.cliquer('#nouvelle');
  await p.voir("document.querySelector('#lanceur .ir-paysage')?.checkVisibility()", 'paysage du lanceur');
  await p.cliquer('#l-fermer');
  await p.cliquer('#ouvrir-avancement');
  await p.cliquer('[data-sous-onglet=conversations]');
  await p.voir("parId('a-bandeau').checkVisibility() && document.getAnimations().some(a => a.id === 'ir-projets')", 'Projets');
  await p.cliquer('#ouvrir-bureau');
  await p.touche('k', 'KeyK', 2);
  await p.envoyer('Input.insertText', { text: 'choisi' });
  await p.voir("document.querySelector('#r-liste img.ir-portrait')?.naturalWidth && document.querySelector('#r-liste button:disabled .ir-acces')?.checkVisibility()", 'robots et cadenas');
  await p.cliquer('#r-fermer');

  await preparerCarte();
  const ligne = '#listes li[data-ir-etat]';
  await p.voir(`document.querySelector('${ligne}.ir-visible .tete')?.checkVisibility()`, 'agent visible');
  assert.ok(await p.evaluer("simulerEtat('cours', 2); effetsCarte().some(a => a.effect.target.matches('.x-avance i'))"));
  for (const etat of ['question', 'panne', 'attente', 'cours', 'relire', 'fini']) {
    assert.deepEqual(await p.evaluer(`simulerEtat('${etat}'); [document.querySelector('${ligne}').dataset.irEtat, !!document.querySelector('#listes .ir-onde'), !!document.querySelector('#listes .ir-carte,#ir-reponse,.ir-trajet')]`), [etat, true, false]);
    assert.equal(await p.evaluer(`panneauVu = ''; simulerEtat('${etat}'); effetsCarte().length`), 0);
  }
  await p.evaluer("simulerEtat('cours')");
  await p.cliquer(ligne + ' .corps');
  await p.voir("lecture.open && lecture.dataset.irEtat === 'cours' && detailTete.querySelector('.tete')?.naturalWidth", 'fiche');
  assert.ok(await p.evaluer("detailTete.querySelector('.tete').src === document.querySelector('#listes .tete').src && !lecture.querySelector('.ir-portrait') && parId('i-retour').checkVisibility()"));
  await p.cliquer('#i-retour');
  await p.envoyer('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  await p.evaluer("simulerEtat('question')");
  assert.deepEqual(await p.evaluer("[effetsCarte().length, parId('listes').getAnimations({subtree:true}).length]"), [0, 0]);
  await bien('statuts en Fun');

  await p.aller(`http://localhost:${port}/?demo=charge&theme=taverne&accueil`);
  await p.voir("accueil.open && accueil.querySelector('.ir-ciel canvas').checkVisibility()", 'accueil de la Taverne');
  for (let i = 0; i < 3; i++) await p.cliquer('#b-suite');
  assert.deepEqual(await p.evaluer("[...document.querySelectorAll('#b-gestes li:nth-child(2)>span')].filter(e => e.checkVisibility()).map(e => e.className)"), ['ir-geste', 'b-piece']);
  assert.ok(await p.evaluer("parId('b-x').click(); Promise.resolve().then(() => !accueil.open && accueilFerme && envoyer.accueil === false)"), 'accueil enregistré avant la prochaine image');
  await bien('les gestes de la pièce');
});

test('Iris et Nacre : les cartes suivent le statut réel et les étapes sans rejouer au relevé', async t => {
  t.after(() => p.envoyer('Emulation.setEmulatedMedia', { features: ANIMEE }));
  t.after(() => p.envoyer('Emulation.clearDeviceMetricsOverride'));
  const taille = (width, height) => p.envoyer('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
  await taille(1440, 960);
  await p.aller(`http://localhost:${port}/?demo=charge&replie&theme=iris`);
  await preparerCarte();
  const carte = '#listes .ir-carte';
  await p.voir(`document.querySelector('${carte}.ir-visible .ir-spectre')?.checkVisibility()`, 'agent en activité');
  assert.equal(await p.evaluer('effetsCarte().length'), 0);
  assert.ok(await p.evaluer(`simulerEtat('cours', 2); effetsCarte().some(a => a.effect.target.matches('.x-avance i'))`), 'progression animée');
  for (const etat of ['question', 'panne', 'attente', 'cours', 'relire', 'fini']) {
    const [statut, onde, eclats, saisie, trajet] = await p.evaluer(`simulerEtat('${etat}'); [document.querySelector('${carte}').dataset.irEtat, !!document.querySelector('.ir-onde'), document.querySelectorAll('.ir-eclat').length, !!parId('ir-reponse'), !!document.querySelector('.ir-trajet[inert]:not(:has(button))')]`);
    assert.equal(statut, etat);
    assert.ok(onde, etat);
    if (etat === 'question') assert.ok(trajet, 'trajet décoratif sans dupliquer les actions');
    assert.equal(eclats > 0, ['relire', 'fini'].includes(etat));
    assert.equal(saisie, false, 'pas de réponse locale à une conversation extérieure');
    assert.equal(await p.evaluer(`panneauVu = ''; simulerEtat('${etat}'); effetsCarte().length`), 0, 'pas de répétition');
  }
  await p.envoyer('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  await p.evaluer("simulerEtat('cours')");
  await p.voir(`document.querySelector('${carte}.ir-visible') && !document.querySelector('.ir-trajet')`, 'retour au calme');
  assert.deepEqual(await p.evaluer(`[effetsCarte().length, document.querySelector('${carte}').getAnimations({ subtree: true }).length]`), [0, 0]);
  await choisirPalette('nacre');
  for (const largeur of [1440, 1024, 744, 520]) {
    await taille(largeur, 800);
    assert.deepEqual(await p.evaluer(`['projets', 'ir-focus'].filter(id => parId(id).scrollWidth > parId(id).clientWidth + 1)`), [], 'largeur ' + largeur);
  }
  await bien('cartes animées');
});

test('Iris et Nacre : les quatre étapes de l’accueil restent accessibles et stables', { timeout: 45_000 }, async t => {
  t.after(() => p.envoyer('Emulation.clearDeviceMetricsOverride'));
  t.after(() => p.envoyer('Emulation.setEmulatedMedia', { features: ANIMEE }));
  const taille = (width, height) => p.envoyer('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
  const position = () => p.evaluer("parId('b-suite').getBoundingClientRect().toJSON()");
  await taille(1440, 900);
  await p.aller(`http://localhost:${port}/?demo=charge&replie&theme=iris&accueil`);
  await p.voir("accueil.open && parId('b-ia').childElementCount && document.activeElement.id === 'b-suite'", 'accueil prêt');
  assert.ok(await p.evaluer("parId('b-corps').scrollTop === 0 && !accueil.scrollTop && parId('b-corps').scrollHeight <= parId('b-corps').clientHeight"), 'titre et sept aperçus visibles');
  for (const ton of ['nacre', 'iris']) {
    await p.cliquer('#b-themes [data-theme-choix=' + ton + ']');
    await p.voir(habille(ton), ton);
    const debut = await position();
    for (let i = 1; i <= 4; i++) {
      if (i > 1) await p.cliquer('#b-suite');
      assert.deepEqual(await position(), debut, 'position de Continuer à l’étape ' + i);
      assert.equal(await p.evaluer("parId('b-pas').getAttribute('aria-label')"), 'Étape ' + i + ' sur 4');
      assert.ok(await p.evaluer("document.querySelector('.ir-ciel canvas').checkVisibility() && [...document.querySelectorAll('.ir-ciel .ir-portrait')].filter(e => e.checkVisibility()).length === 1"));
      if (i === 2) {
        await p.cliquer('#b-corps section:not([hidden]) .interrupteur');
        assert.equal(await p.evaluer("document.querySelector('.ir-silence').checkVisibility()"), true);
        await p.cliquer('#b-corps section:not([hidden]) .interrupteur');
      }
      if (i === 3) {
        await p.voir("document.querySelector('#b-ia .ir-portrait')?.checkVisibility() && !!parId('b-projets').children.length", 'IA et projets');
        await p.cliquer('#b-ia [data-ia=gemini]');
        await p.voir("document.activeElement.matches('#b-ia [data-ia=gemini]')", 'focus sur l’IA');
      }
      for (const largeur of [744, 480, 360]) {
        await taille(largeur, 512);
        assert.ok(await p.evaluer(`[accueil,parId('b-corps')].every(e => e.scrollWidth <= e.clientWidth + 1)
          && !accueil.scrollTop && parId('b-titre').getBoundingClientRect().top >= 0
          && parId('b-suite').getBoundingClientRect().bottom <= innerHeight`), 'largeur ' + largeur + ', étape ' + i);
      }
      await taille(1440, 900);
    }
    await p.cliquer('#b-retour');
    assert.equal(await p.evaluer("etapeAccueil === 2 && parId('b-corps').scrollTop === 0"), true);
    await p.cliquer('#b-suite');
    if (ton === 'nacre') {
      await p.cliquer('#b-suite');
      await p.voir(fermee('accueil'), 'fin');
      await p.cliquer('#regler'); await p.cliquer('#g-o-aide'); await p.cliquer('#g-accueil');
      await p.voir("accueil.open && etapeAccueil === 0", 'revoir depuis les réglages');
      await p.envoyer('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
      await p.voir("!accueil.getAnimations({subtree:true}).length", 'accueil immobile');
    }
    await bien(ton);
  }
  await p.cliquer('#b-tache');
  await p.voir("lanceur.open && !accueil.open", 'créer une première tâche');
  await p.cliquer('#l-fermer');
});

test('Iris et Nacre : rechercher au clavier sans déplacer la saisie ni ouvrir les extraits indisponibles', async t => {
  t.after(() => p.envoyer('Emulation.clearDeviceMetricsOverride'));
  t.after(() => p.envoyer('Emulation.setEmulatedMedia', { features: ANIMEE }));
  const taille = (width, height) => p.envoyer('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
  for (const ton of ['iris', 'nacre']) {
    await taille(1440, 900);
    await p.aller(`http://localhost:${port}/?demo=charge&replie&theme=${ton}`);
    await p.touche('k', 'KeyK', 2);
    await p.voir("document.activeElement.id === 'r-saisie' && document.querySelector('#r-form canvas').checkVisibility()", 'champ et bandeau');
    const position = () => p.evaluer("parId('r-saisie').getBoundingClientRect().toJSON()");
    const debut = await position();
    await p.envoyer('Input.insertText', { text: 'choisi' });
    await p.voir("parId('r-compte').textContent === '2 conversations' && !parId('r-liste').inert", 'résultats de la saisie');
    assert.deepEqual(await position(), debut, 'champ immobile');
    assert.deepEqual(await p.evaluer(`[...document.querySelectorAll('.r-ligne')].map(b => [
      b.disabled, b.querySelector('mark').textContent, b.querySelector('.ir-portrait').checkVisibility(), b.querySelector('.ir-acces').checkVisibility()
    ])`), [[false, 'choisi', true, true], [true, 'choisi', true, true]]);
    for (const id of ['demo0', 'demo0']) {
      await p.touche('ArrowDown', 'ArrowDown');
      assert.equal(await p.evaluer('document.activeElement.dataset.id'), id, 'seul le résultat ouvrable reçoit le focus');
    }
    await p.touche('ArrowUp', 'ArrowUp');
    assert.equal(await p.evaluer('document.activeElement.id'), 'r-saisie');
    await p.envoyer('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
    await p.voir("!parId('recherche').getAnimations({subtree:true}).length", 'réduction du mouvement');
    for (const largeur of [744, 480, 360]) {
      await taille(largeur, 512);
      assert.deepEqual(await p.evaluer("['recherche','r-liste','r-form'].filter(id => parId(id).scrollWidth > parId(id).clientWidth + 1)"), [], ton + ' ' + largeur);
    }
    await p.evaluer("parId('r-saisie').select()");
    await p.envoyer('Input.insertText', { text: '' });
    await p.voir("parId('r-liste').childElementCount === 0 && !parId('r-liste').inert && !!parId('r-note').textContent", 'retour à la recherche vide');
    await p.touche('Escape', 'Escape');
    await p.voir(fermee('recherche'), 'fermeture au clavier');
    await p.envoyer('Emulation.setEmulatedMedia', { features: ANIMEE });
    await bien(ton);
  }
});

test('Iris et Nacre : les réglages au clavier, les IA et le bandeau du menu', async t => {
  t.after(() => p.envoyer('Emulation.clearDeviceMetricsOverride'));
  t.after(() => p.envoyer('Emulation.setEmulatedMedia', { features: ANIMEE }));
  const taille = (width, height) => p.envoyer('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
  for (const ton of ['iris', 'nacre']) {
    await taille(1440, 900);
    await p.aller(`http://localhost:${port}/?demo=charge&replie&theme=${ton}`);
    await p.touche(',', 'Comma', 2);
    await p.voir("document.activeElement.id === 'g-o-apparence' && document.querySelector('.ir-ambiance canvas').checkVisibility()", 'ouverture au clavier');
    await p.cliquer('[data-bandeau=lac]');
    await p.cliquer('[data-vitesse=lent]');
    await p.voir("document.querySelector('.ir-ambiance span').textContent === 'Lac · Lent'", 'aperçu du choix');
    await p.cliquer('#g-o-apparence');
    for (const id of ['notifs', 'ia']) {
      await p.touche('ArrowDown', 'ArrowDown');
      assert.ok(await p.evaluer(`document.activeElement.matches('#g-o-${id}[aria-selected=true]') && parId('g-${id}').checkVisibility()`), id);
    }
    await p.voir("!!document.querySelector('#g-liste-ia [data-ia=codex] .ir-portrait')", 'visage de Codex');
    assert.ok(await p.evaluer(`document.querySelector('#g-liste-ia [data-ia=codex] .ir-portrait').innerHTML === document.querySelector('#l-avec [data-equipe=codex] .ir-portrait').innerHTML`));
    await p.evaluer(`(() => {
      window.dessinsMenu = 0;
      const c = document.querySelector('.ir-ambiance canvas').getContext('2d'), effacer = c.clearRect;
      c.clearRect = function(...args) { window.dessinsMenu++; return effacer.apply(this, args); };
    })()`);
    await p.voir('dessinsMenu > 2', 'le menu prend le relais');
    await p.cliquer('#g-liste-ia [data-ia=codex]');
    await p.voir("document.activeElement.matches('[data-ia=codex][aria-checked=false]')", 'interrupteur avec focus');
    await p.envoyer('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
    await p.voir("reglages.getAnimations({subtree:true}).length === 0", 'plus de mouvement dans les réglages');
    const fixe = await p.evaluer('dessinsMenu');
    await dormir(200);
    assert.equal(await p.evaluer('dessinsMenu'), fixe);
    for (const largeur of [744, 480]) {
      await taille(largeur, 512);
      for (const id of ['apparence','notifs','ia','projets','aide']) {
        await p.cliquer('#g-o-' + id);
        assert.deepEqual(await p.evaluer("['g-cadre','g-menu','g-corps'].filter(id => parId(id).scrollWidth > parId(id).clientWidth + 1)"), [], ton + ' ' + largeur + ' ' + id);
      }
    }
    await p.touche('Escape', 'Escape');
    await p.voir(fermee('reglages'), 'fermeture');
    await taille(1440, 900);
    await p.cliquer('#nouvelle');
    await p.voir("projetsLanceur.size && !document.querySelector('#l-avec [data-equipe=codex]').checkVisibility()", 'IA retirée du lanceur');
    await p.cliquer('#l-fermer');
    await p.envoyer('Emulation.setEmulatedMedia', { features: ANIMEE });
    await bien(ton);
  }
});

test('Iris et Nacre : le lanceur et la fiche suivent les choix et la progression', async t => {
  t.after(() => p.envoyer('Emulation.setEmulatedMedia', { features: ANIMEE }));
  t.after(() => p.envoyer('Emulation.clearDeviceMetricsOverride'));
  const taille = (width, height) => p.envoyer('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
  for (const ton of ['iris', 'nacre']) {
    await taille(1440, 900);
    await p.aller(`http://localhost:${port}/?demo=charge&replie&theme=${ton}`);
    await p.evaluer('clearTimeout(prochain)');
    await p.cliquer('#nouvelle');
    await p.voir("document.activeElement.matches('#l-projet input:checked') && lanceur.querySelector('canvas').checkVisibility()", 'choix au clavier et bandeau');
    await p.cliquer('#l-avec [data-equipe=codex]');
    assert.equal(await p.evaluer("lanceur.querySelector('[aria-pressed=true] .ir-portrait').checkVisibility() && parId('l-lancer').textContent === 'Ouvrir dans Codex'"), true);
    const positions = () => p.evaluer("['#l-projet', '#l-avec', '#l-dicter', '#l-lancer'].map(s => document.querySelector(s).getBoundingClientRect().top)");
    await p.voir("!parId('l-base').hidden", 'la branche du projet A');
    assert.ok(await p.evaluer("carnet.getBoundingClientRect().left >= parId('l-edition').getBoundingClientRect().right && listeIdees.firstChild.checkVisibility()"));
    assert.ok(await p.evaluer("idee.checkVisibility() && parId('l-dicter').checkVisibility() && !parId('l-dicter').disabled"));
    const avant = await positions();
    await p.cliquer('#l-projet label:has(input[value="Projet C"])');
    await p.voir("parId('l-base').hidden && !document.querySelector('#ir-clavier,#l-noter') && idee.checkVisibility() && parId('l-dicter').checkVisibility()", 'saisie directe aussi quand le projet n’a pas de branche à afficher');
    assert.deepEqual(await positions(), avant, 'les commandes restent en place');
    assert.ok(await p.evaluer("parId('l-vide').checkVisibility() && parId('l-nombre').innerText === '0' && parId('l-pour').innerText === 'Projet C'"));
    for (const largeur of [744, 480]) {
      await taille(largeur, 512);
      assert.ok(await p.evaluer("carnet.getBoundingClientRect().top >= parId('l-edition').getBoundingClientRect().bottom"), 'le carnet passe sous les commandes');
      assert.ok(await p.evaluer("lanceur.scrollWidth <= lanceur.clientWidth && parId('l-form').scrollWidth <= lanceur.clientWidth && parId('l-lancer').checkVisibility()"), 'lanceur à ' + largeur);
    }
    await p.touche('Escape', 'Escape');
    await p.voir(fermee('lanceur'), 'fermeture au clavier');
    await taille(1440, 900);
    await p.cliquer('.cours .ir-carte .corps');
    await p.voir("lecture.dataset.irEtat === 'cours' && !!filEtapes.querySelector('.f-etapes i')", 'agent et étapes');
    await p.evaluer("window.visage = lecture.querySelector('.ir-portrait'); parId('i-corps').focus()");
    assert.ok(await p.evaluer("visage.checkVisibility() && visage.innerHTML === document.querySelector('.cours .ir-carte .ir-portrait').innerHTML"), 'même robot que la carte');
    await p.evaluer("panneauVu = ''; panneau(derniers, lesTaches)");
    assert.ok(await p.evaluer("visage === lecture.querySelector('.ir-portrait') && document.activeElement === lectureCorps"), 'relevé sans remplacer le portrait ni voler le focus');
    await p.evaluer("derniers.find(a => a.id === filDe).avancement.pct = 67; dessinerFil()");
    assert.ok(await p.evaluer("filEtapes.getAnimations({subtree:true}).some(a => a.id === 'ir-fiche' && a.effect.target.matches('.f-etapes i') && a.effect.getKeyframes().at(-1).backgroundSize === '67% 100%')"), 'jauge à jour');
    await p.envoyer('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
    await p.voir("!lecture.getAnimations({subtree:true}).length", 'arrêt immédiat des mouvements');
    await p.cliquer('#i-fermer');
    await p.cliquer('#nouvelle');
    assert.equal(await p.evaluer("lanceur.getAnimations({subtree:true}).length"), 0);
    await p.cliquer('#l-fermer');
    await p.envoyer('Emulation.setEmulatedMedia', { features: ANIMEE });
    await bien(ton);
  }
});

test('Iris et Nacre : les demandes, les listes et la fiche dans les deux palettes', { timeout: 45_000 }, async t => {
  t.after(() => p.envoyer('Emulation.clearDeviceMetricsOverride'));
  const taille = (width, height) => p.envoyer('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
  const choisir = async ton => {
    await p.cliquer('#regler'); await p.cliquer(`#reglages [data-theme-choix="${ton}"]`); await p.voir(habille(ton), ton); await p.cliquer('#g-fermer');
  };
  await taille(1440, 900); await visiter('nacre');
  let places;
  for (const [ton, palette] of [['iris', 'dark'], ['nacre', 'light']]) {
    await choisir(ton);
    await p.voir("parId('ir-entete')?.checkVisibility() && parId('ir-focus')?.checkVisibility()", ton + ' : la vue d’ensemble');
    assert.deepEqual(await p.evaluer("[SERIEUX, CLAIR, getComputedStyle(document.documentElement).colorScheme]"), [true, palette === 'light', palette], ton);
    assert.deepEqual(await p.evaluer("[...document.querySelectorAll('#b-themes, .g-themes')].map(z => z.querySelector('[data-theme-choix=' + document.documentElement.dataset.ton + '] img')?.naturalWidth > 0)"), [true, true], ton + ' : les aperçus de l’accueil et des réglages');
    const vue = await p.evaluer("['ir-entete', 'ir-focus', 'x-vues', 'nouvelle'].map(id => { const r = parId(id).getBoundingClientRect(); return [r.left, r.width, r.height].map(Math.round); })");
    places ??= vue; assert.deepEqual(vue, places, 'même disposition en clair et en sombre');
    assert.equal(await p.evaluer("!!document.querySelector('#ir-reponse textarea')?.checkVisibility()"), false, 'une conversation extérieure ne propose pas de saisie locale');
    await p.cliquer('#x-vues [data-vue="En cours"]');
    const ligne = '#listes [data-liste="En cours"] .corps', id = await p.evaluer(`document.querySelector('${ligne}').dataset.id`);
    await p.cliquer(ligne); await p.voir(`lecture.open && filDe === '${id}' && !!filVu`, ton + ' : la fiche de la bonne conversation');
    await p.cliquer('#i-fermer'); await p.cliquer('#x-vues [data-vue=""]');
    await taille(744, 512);
    assert.deepEqual(await p.evaluer("['projets', 'ir-entete', 'ir-focus'].filter(id => { const e = parId(id); return !e.checkVisibility() || e.scrollWidth > e.clientWidth + 1; })"), [], ton + ' : pas de débordement horizontal');
    await p.cliquer('#nouvelle'); await p.voir(ouverte('lanceur'), ton + ' : nouvelle tâche en petit'); await p.cliquer('#l-fermer');
    await taille(1440, 900); await bien(ton);
  }
  await choisir('iris'); await bien('Iris après Nacre');
});

test('Iris et Nacre : la réponse reste sur la bonne demande après actualisation et changement de palette', async () => {
  await p.aller(`http://localhost:${port}/?demo=charge&choix&theme=iris`);
  const champ = '#ir-reponse textarea';
  await p.voir(`document.querySelector('${champ}')?.checkVisibility()`, 'une seule question locale');
  const [id, cle] = await p.evaluer("(() => { const id = document.querySelector('#ir-focus .corps').dataset.id; return [id, lesTaches.find(q => q.id === id).accord.cle]; })()");
  await p.cliquer(champ); await p.envoyer('Input.insertText', { text: 'Garde la première version' });
  await p.evaluer("panneauVu = ''; relever()");
  assert.deepEqual(await p.evaluer(`[document.activeElement === document.querySelector('${champ}'), document.activeElement.value]`), [true, 'Garde la première version'], 'le relevé conserve le clavier et le texte');
  await choisirPalette('nacre');
  assert.equal(await p.evaluer(`document.querySelector('${champ}').value`), 'Garde la première version');
  await p.cliquer('#ir-focus .corps'); await p.voir(`lecture.open && filDe === '${id}' && !zoneReponse.hidden`, 'la même demande dans la fiche');
  assert.equal(await p.evaluer('champReponse.value'), 'Garde la première version', 'la fiche reprend le brouillon');
  await p.evaluer('champReponse.select()'); await p.envoyer('Input.insertText', { text: 'Finalement, la deuxième' });
  await p.cliquer('#i-fermer'); await p.voir(`document.querySelector('${champ}')?.value === 'Finalement, la deuxième'`, 'la réponse corrigée revient dans la vue d’ensemble');
  await p.evaluer('window.envois = []; envoyer = async (...args) => { envois.push(args); return true; }');
  await p.cliquer('#ir-envoyer');
  assert.deepEqual(await p.evaluer('envois'), [['choisir', id, { cle, reponses: [{ choix: [], texte: 'Finalement, la deuxième' }] }]]);
  await bien('réponse dans la vue d’ensemble');
});

test('Iris et Nacre : raccourci de projet et remplacement d’une demande de choix', async () => {
  await p.aller(`http://localhost:${port}/?demo=charge&choix&theme=nacre`);
  await p.voir("!!parId('ir-envoyer')", 'carte active');
  await choisirPalette('iris');
  await p.cliquer('#ir-reponse .ir-choix button');
  assert.equal(await p.evaluer("parId('ir-envoyer').disabled"), false);
  await p.evaluer(`window.avantChoix = demo; demo = () => {
    const d = avantChoix(), x = d.taches.find(q => q.accord);
    x.accord.cle++; return d;
  }; relever()`);
  assert.equal(await p.evaluer("parId('ir-envoyer').disabled"), true, 'une nouvelle demande ne reprend pas le choix précédent');
  await p.cliquer('#ir-projets [data-projet="Projet A"]');
  await p.voir("ongletActif === 'avancement' && fichesProjets.nom === 'Projet A'", 'fiche du projet');
  await p.cliquer('#ouvrir-bureau'); await choisirPalette('nacre');
  await bien('retour au tableau');
});

test('Sérieux : choix dans les réglages, brouillon et bandeau animé des cinq nouvelles palettes', { timeout: 60_000 }, async t => {
  t.after(() => p.envoyer('Emulation.setEmulatedMedia', { features: ANIMEE }));
  await p.aller(`http://localhost:${port}/?demo=charge&choix&theme=iris`);
  await p.voir("document.querySelector('#ir-reponse textarea')", 'demande');
  await p.cliquer('#ir-reponse textarea'); await p.envoyer('Input.insertText', { text: 'Mon brouillon' });
  assert.ok(await p.evaluer("parId('x-chercher').checkVisibility() && !document.querySelector('#ir-palettes, #ir-palette, #ir-choix')"), 'recherche sans sélecteur de thème');
  assert.deepEqual(await p.evaluer("[...document.querySelectorAll('#reglages .g-themes .x-seul')].map(b=>b.dataset.themeChoix)"), PALETTES);
  const dessins = new Set(), image = () => p.evaluer("document.querySelector('#ir-entete canvas').toDataURL()");
  for (const ton of PALETTES.slice(2)) {
    await choisirPalette(ton);
    assert.deepEqual(await p.evaluer("[CLAIR, getComputedStyle(document.documentElement).colorScheme, document.querySelector('#ir-reponse textarea').value]"),
      ['sauge','argile'].includes(ton) ? [true, 'light', 'Mon brouillon'] : [false, 'dark', 'Mon brouillon'], ton);
    const avant = await image();
    await dormir(220);
    assert.ok(avant !== await image(), ton + ' animé');
    await p.envoyer('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
    await dormir(120);
    const fixe = await image(); dessins.add(fixe);
    await dormir(200);
    assert.ok(fixe === await image(), ton + ' fixe');
    await p.envoyer('Emulation.setEmulatedMedia', { features: ANIMEE });
    await p.cliquer('#regler');
    assert.equal(await p.evaluer("document.querySelector('#g-motifs [aria-pressed=true]').textContent.toLowerCase()"), ton);
    await p.cliquer('[data-bandeau=lac]');
    await p.voir("document.querySelector('[data-bandeau=lac][aria-pressed=true]')", 'Lac');
    await p.cliquer('[data-bandeau=theme]');
    await p.voir("document.querySelector('[data-bandeau=theme][aria-pressed=true]')", ton);
    await p.cliquer('#g-fermer');
  }
  assert.equal(dessins.size, 5);
  await choisirPalette('sauge');
  await choisirPalette('velours');
  await bien('les cinq palettes');
});

test('Sérieux : les textes du tableau contrastent avec leur fond dans les sept palettes', { timeout: 60000 }, async () => {
  // Chaque texte visible se lit sur ce qu'il a derrière lui. Sur un dégradé, on garde la couleur la moins favorable.
  const illisibles = zone => p.evaluer(`(async () => {
    await Promise.allSettled(document.getAnimations().filter(a => a instanceof CSSTransition).map(a => a.finished));
    const c = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', { willReadFrequently: true }), lire = x => { c.clearRect(0, 0, 1, 1); c.fillStyle = x; c.fillRect(0, 0, 1, 1); const d = c.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], d[3] / 255]; };
    const sur = (a, b) => [0, 1, 2].map(i => a[i] * a[3] + b[i] * (1 - a[3])), clarte = v => { const [r, g, b] = v.map(x => (x /= 255) <= .04045 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4); return .2126 * r + .7152 * g + .0722 * b; };
    const fonds = e => { const voiles = []; for (; e; e = e.parentElement) { const s = getComputedStyle(e), b = lire(s.backgroundColor); if (b[3] > .99) return [voiles.reduceRight((f, v) => sur(v, f), b)]; const l = (s.backgroundImage.match(/(rgba?|color)\\([^)]*\\)/g) || []).map(lire).filter(x => x[3] > .99); if (l.length) return l.map(x => voiles.reduceRight((f, v) => sur(v, f), x)); if (b[3]) voiles.push(b); } return [[0, 0, 0]]; };
    const mauvais = [], w = document.createTreeWalker(document.querySelector('${zone}'), NodeFilter.SHOW_TEXT); let n = 0;
    while (w.nextNode()) { const e = w.currentNode.parentElement; if (!w.currentNode.data.trim() || !e.checkVisibility({ opacityProperty: true, visibilityProperty: true }) || e.closest(':disabled')) continue; n++; const encre = lire(getComputedStyle(e).color), r = Math.min(...fonds(e).map(f => { const [a, b] = [clarte(sur(encre, f)), clarte(f)].sort((x, y) => y - x); return (a + .05) / (b + .05); })); if (r < 4.5) mauvais.push(w.currentNode.data.trim().slice(0, 30) + ' ' + r.toFixed(2)); }
    return n > 5 ? mauvais : ['trop peu de textes : ' + n];
  })()`);
  for (const ton of PALETTES) {
    await visiter(ton);
    for (const z of ['#ir-focus', '.ir-suite', '#tableau', '#x-vues']) assert.deepEqual(await illisibles(z), [], ton + ' : ' + z);
    await p.cliquer('#listes .faits .corps'); await p.voir('lecture.open && !!filVu', 'le volet');
    // L’animation d’entrée commence à opacité zéro, même si le texte est déjà chargé.
    await p.voir("lecture.open && getComputedStyle(lecture).opacity === '1'", ton + ' : le volet entièrement visible');
    assert.deepEqual(await illisibles('#lire'), [], ton + ' : le volet'); await p.cliquer('#i-fermer');
  }
});

test('la fiche se cache dans Projets et revient intacte au bureau', { timeout: 60_000 }, async t => {
  t.after(() => p.envoyer('Emulation.clearDeviceMetricsOverride')); await p.envoyer('Emulation.setDeviceMetricsOverride', { width: 1500, height: 820, deviceScaleFactor: 1, mobile: false });
  const visible = "lecture.checkVisibility({ visibilityProperty: true })", etat = () => p.evaluer("(() => { const r = lecture.getBoundingClientRect(); return [lecture.open, filDe, champReponse.value, Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)]; })()");
  for (const theme of ['geek', 'iris', 'nacre']) for (const large of enSerieux(theme) ? [false] : [false, true]) {
    const ou = theme + (large ? ', élargie' : '');
    await p.aller('about:blank'); await visiter(theme); await dormir(500);
    await p.evaluer("void suivreAgent('demo0')"); await p.voir(`lecture.open && !!filVu && ${visible}`, ou + ' : ouverte');
    if (large) await p.cliquer('#i-large');
    await commencerTexte(); const avant = await etat();
    await p.cliquer('#ouvrir-avancement'); await p.voir("!parId('avancement').hidden", ou + ' : Projets'); await dormir(300);
    assert.equal(await p.evaluer(visible), false, ou + ' : cachée dans Projets');
    assert.equal(await p.evaluer("lecture.contains(document.activeElement)"), false, ou + ' : le clavier n’y reste pas');
    await p.cliquer('#onglets [data-onglet=bureau]'); await p.voir(visible, ou + ' : de retour au bureau'); await dormir(500);
    assert.deepEqual(await etat(), avant, ou + ' : même agent, même texte, même place');
    await bien(ou);
  }
});

test('Fun : les bulles, le feu, le gardien, les liens, les boules de papier et l’horloge', { timeout: 60_000 }, async () => {
  const aller = async demo => { await p.aller('about:blank'); await p.aller(`http://localhost:${port}/?demo=${demo}&theme=geek`); await p.voir("images.size > 5", demo); };
  await aller('feu'); await p.voir("feux.size > 0 && !!vigile", 'le feu et le gardien'); await p.voir("[...images.keys()].some(k => k.startsWith('horloge'))", 'l’horloge');
  await p.voir("[...bulles.keys()].some(k => /Animations.*claude|Animations.*codex/.test(k) && /CPU/.test(k) && /Unreal/.test(k))", 'la bulle dit son IA, sa charge et ses logiciels');
  await p.evaluer("survol = 'demo0'; reveiller()"); await p.voir("[...bulles.keys()].some(k => k.includes('|true|'))", 'la bulle en entier au survol'); await bien('feu');
  await aller('papier'); await p.voir('jets.length > 0', 'une boule de papier', 20_000); await bien('papier');
  await aller('groupe'); await p.evaluer("window.nbLiens = 0; { const vrai = liens; liens = (...a) => { const n = liste_.length; vrai(...a); nbLiens = Math.max(nbLiens, liste_.length - n); }; }"); await p.voir('nbLiens > 0', 'un trait relie les conversations'); await bien('groupe');
  await p.evaluer("window.vraieDemo2 = demo; demo = () => { const d = vraieDemo2(); d.agents = d.agents.slice(0, 1); Object.assign(d.agents[0], { etat: 'pause', genre: 'pause', depuis: Date.now() - 6e5 }); d.taches = [{ id: d.agents[0].id, nom: 'Fini', projet: d.agents[0].projet, equipe: 'claude', type: 'fini', t: Date.now() - 72e5, texte: 'Fini' }]; return d; }; relever()");
  await p.voir('persos.size > 0 && derniers[0].etat === "pause"', 'l’agent au repos reste visible'); await bien('bureau au repos');
});

test('Fun : glisser la pièce et viser à la molette', { timeout: 30_000 }, async () => {
  await p.aller('http://localhost:' + port + '/?demo=charge&theme=geek&replie');
  await p.voir('!!vue && persos.size > 0 && cam.m === marge() && !tr', 'la pièce');
  const souris = (type, x, y, button) => p.envoyer('Input.dispatchMouseEvent', { type, x, y, button, clickCount: 1 });
  const retour = "document.getElementById('recentrer').hidden", k = await p.evaluer('vue.K'), { x, y } = await p.evaluer("(() => { const r = scene.getBoundingClientRect(); return { x: Math.round(r.left + r.width / 2), y: Math.round(r.bottom - 30) }; })()");
  for (const bouton of ['left', 'middle']) {
    await souris('mousePressed', x, y, bouton); await souris('mouseMoved', x + 60, y - 50, bouton); await souris('mouseMoved', x + 125, y - 80, bouton); await souris('mouseReleased', x + 125, y - 80, bouton); await p.voir('!' + retour, bouton + ' : la pièce a bougé'); assert.equal(await p.evaluer('lecture.open'), false, 'glisser ne clique pas');
    await p.envoyer('Input.dispatchMouseEvent', { type: 'mouseWheel', x, y: y - 200, deltaX: 0, deltaY: -240 }); await p.voir(`vue.K > ${k * 1.1}`, 'la molette agrandit la pièce');
    await p.cliquer('#recentrer'); await p.voir(`${retour} && Math.abs(vue.K - ${k}) < .01`, "vue d'ensemble");
  }
  await p.cliquer('#plus'); await p.voir('vue.K > ' + k, 'zoom par bouton'); await p.cliquer('#recentrer'); await p.voir(`${retour} && Math.abs(vue.K - ${k}) < .01`, "vue d'ensemble"); await dormir(300);
  await bien('caméra de la pièce');
});

test("l'accueil se suit jusqu'au bout, et les choix restent après une réouverture", { timeout: 60_000 }, async () => {
  const url = `http://localhost:${port}/`; await p.aller(url); await p.voir(ouverte('accueil'), "l'accueil");
  await p.cliquer('#b-x'); await p.voir(fermee('accueil'), "l'accueil se ferme");
  for (const [mode, theme] of [['serieux', 'nacre'], ['fun', 'station']]) {
    await p.cliquer('#regler'); await p.cliquer(`#reglages [data-mode-choix="${mode}"]`); await p.cliquer(`#reglages [data-theme-choix="${theme}"]`); await p.voir(habille(theme), theme); await p.cliquer('#g-fermer');
    await p.aller('about:blank'); await p.aller(url); await p.voir(habille(theme), `${theme} est gardé`); assert.equal(await p.evaluer(ouverte('accueil')), false, "l'accueil ne revient pas");
  }
  await bien('vraie page');
});

test('Iris et Nacre : le sommaire des nouveautés suit le clavier et le défilement', { timeout: 45_000 }, async t => {
  t.after(() => p.envoyer('Emulation.clearDeviceMetricsOverride'));
  t.after(() => p.envoyer('Emulation.setEmulatedMedia', { features: ANIMEE }));
  const taille = (width, height) => p.envoyer('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
  await taille(1440, 900);
  await p.aller(`http://localhost:${port}/`);
  await p.voir('!!majEtat?.version', 'version installée');
  if (await p.evaluer('accueil.open')) await p.cliquer('#b-x');
  for (const ton of ['iris', 'nacre']) {
    await p.cliquer('#regler');
    await p.cliquer('#reglages [data-mode-choix=serieux]');
    await p.cliquer('#reglages [data-theme-choix=' + ton + ']');
    await p.voir(habille(ton), ton);
    await p.cliquer('#g-o-aide');
    await p.cliquer('#g-nouveautes');
    await p.voir("nouveautes.open && document.querySelector('#n-index button[aria-current]')?.checkVisibility()", 'sommaire');
    assert.ok(await p.evaluer(`parId('n-index').childElementCount > 2 && parId('n-redemarrer').hidden &&
      [...parId('n-index').children].every((b,i) => parId('n-corps').children[i].querySelector('h3').textContent.includes(b.querySelector('b').textContent))`));
    await p.cliquer('#n-index button:nth-child(2)');
    await p.voir("parId('n-corps').scrollTop > 0 && parId('n-index').children[1].hasAttribute('aria-current')", 'deuxième version');
    await p.touche('End', 'End');
    await p.voir("parId('n-index').lastElementChild === document.activeElement && parId('n-corps').lastElementChild.classList.contains('ir-version-lue')", 'dernière version');
    await p.touche('ArrowUp', 'ArrowUp');
    await p.voir("parId('n-index').lastElementChild.previousElementSibling.hasAttribute('aria-current')", 'version précédente');
    await p.touche('Home', 'Home');
    await p.voir("!parId('n-corps').scrollTop && parId('n-index').firstElementChild === document.activeElement", 'retour au début');
    await p.evaluer("parId('n-corps').scrollTop = parId('n-corps').children[2].offsetTop");
    await p.voir("parId('n-index').children[2].hasAttribute('aria-current')", 'défilement des notes');
    await p.envoyer('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
    await taille(480, 512);
    await p.cliquer('#n-index button:nth-child(4)');
    await p.voir("!nouveautes.getAnimations({subtree:true}).length && parId('n-corps').children[3].classList.contains('ir-version-lue')", 'navigation sans mouvement');
    assert.ok(await p.evaluer("parId('n-index').scrollWidth > parId('n-index').clientWidth && parId('n-corps').scrollWidth <= parId('n-corps').clientWidth + 1 && !nouveautes.scrollTop"), 'sommaire horizontal et notes lisibles');
    await p.touche('Escape', 'Escape');
    await p.voir(fermee('nouveautes'), 'fermeture');
    await bien(ton);
    await taille(1440, 900);
    await p.envoyer('Emulation.setEmulatedMedia', { features: ANIMEE });
  }
});

test('Mise à jour : une publication pendant la lecture exige de revoir les nouveautés avant de redémarrer', async () => {
  await p.aller(`http://localhost:${port}/?demo=charge&replie&theme=iris&maj=prete`);
  await p.cliquer('#maj');
  await p.voir("nouveautes.open && redemarrerMaj.dataset.version === '1.1.0'", 'la première version');
  await p.evaluer(`{
    window.installations = [];
    envoyer = async (g, id, v) => { if (g === 'majInstaller') installations.push(v); return true; };
    lireNouveautes = async verifier => verifier ? { version:'1.0.0', neuve:{ version:'1.3.0', texte:'Trois',
      entre:[{version:'1.2.0', texte:'Deux'}, {version:'1.1.0', texte:'Un'}] } } : notesDemo();
  }`);
  await p.cliquer('#n-redemarrer');
  await p.voir("redemarrerMaj.dataset.version === '1.3.0'", 'la nouvelle cible');
  assert.deepEqual(await p.evaluer('installations'), []);
  assert.deepEqual(await p.evaluer("[...document.querySelectorAll('#n-corps h3')].map(e => e.textContent)"), ['Version 1.3.0', 'Version 1.2.0', 'Version 1.1.0']);
  assert.equal(await p.evaluer("parId('n-index').childElementCount"), 3);
  assert.ok(await p.evaluer("parId('n-bas').clientWidth === nouveautes.clientWidth && redemarrerMaj.getBoundingClientRect().right <= nouveautes.getBoundingClientRect().right"), 'le pied de fenêtre occupe les deux colonnes');
  await p.cliquer('#n-redemarrer');
  await p.voir("installations.length === 1", 'une seule installation');
  assert.deepEqual(await p.evaluer('installations'), ['1.3.0']);
  await p.evaluer("lireNouveautes = async () => ({ erreur: 'Hors ligne' })");
  await p.cliquer('#n-redemarrer');
  await p.voir("infoMaj.textContent === 'Hors ligne' && !redemarrerMaj.dataset.version", 'le cache ne suffit pas');
  assert.deepEqual(await p.evaluer('installations'), ['1.3.0']);
  await p.cliquer('#n-fermer');
  await bien('mise à jour cumulée');
});

test('Iris et Nacre : les nouveautés avant et après une mise à jour simulée', async t => {
  t.after(() => p.envoyer('Emulation.clearDeviceMetricsOverride'));
  await p.envoyer('Emulation.setDeviceMetricsOverride', { width: 400, height: 512, deviceScaleFactor: 1, mobile: false });
  await p.aller(`http://localhost:${port}/?demo=charge&replie&theme=nacre&maj=prete`);
  await p.cliquer('#maj');
  await p.voir("nouveautes.open && !parId('n-redemarrer').hidden && parId('n-index').hidden", 'mise à jour prête');
  assert.ok(await p.evaluer("parId('n-resume').textContent.includes('1.0.0 → 1.1.0') && parId('n-redemarrer').getBoundingClientRect().bottom <= innerHeight && parId('n-corps').innerText.includes('Corrigé')"));
  await p.cliquer('#n-fermer');
  await p.aller(`http://localhost:${port}/?demo=charge&replie&theme=iris&depuis`);
  await p.voir("nouveautes.open && parId('n-redemarrer').hidden && parId('n-index').hidden", 'après la mise à jour');
  assert.ok(await p.evaluer("parId('n-resume').textContent.includes('0.9.0 → 1.0.0') && parId('n-titre').textContent === 'Open Space est à jour'"));
  await p.cliquer('#n-fermer');
  await bien('nouveautés');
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
      {nom:'Docs', etat:'local', publication:{locale:true,tag:'v0.9'}},
      {nom:'Forgejo', branche:'main', etat:'a_jour', publication:{serveur:true,version:'v0.0.4',etat:'incluse',branche:'main',directs:2,changements:[
        {type:'commit',sha:'a'.repeat(40),titre:'Expliquer les verrous',date:'2026-12-29T20:00:00+01:00'},{type:'commit',sha:'b'.repeat(40),titre:'Découper le joueur',date:'2026-12-29T19:00:00+01:00'}]}}
    ];
    suiviDemo = () => [{projet:'Projet A',depots},{projet:'Projet B',depots:[]},{projet:'Sans activité',depots:[{nom:'Test',etat:'sans_suivi',publication:{aucune:true}}]}];
    suivreProjets();
  }`);
  const lignes = sel => p.evaluer(`[...document.querySelectorAll('${sel} .suivi-depot')].map(e => [e.querySelector('.suivi-git')?.textContent,e.querySelector('.suivi-version')?.textContent])`);
  const attendu = await lignes('[data-bilan="Projet A"]');
  assert.equal(attendu.length,5);
  assert.match(attendu[0][0],/À jour/);
  assert.match(attendu[0][1],/v2.1.*incluse.*3 PR à publier/);
  assert.match(attendu[1][0],/4 à récupérer/);
  assert.match(attendu[1][1],/v1.0.*même révision.*0 PR à publier/);
  assert.match(attendu[2][0],/À vérifier/);
  assert.match(attendu[2][1],/v3.0.*à vérifier/);
  assert.match(attendu[3][1],/tag local v0.9/);
  assert.match(attendu[4][1],/Publiée.*v0.0.4.*incluse.*2 commits à publier/);
  assert.doesNotMatch(attendu[4][1],/PR|autres|Non vérifiée/);
  assert.match((await lignes('[data-bilan="Sans activité"]'))[0][1],/Aucune sur GitHub/);
  await p.cliquer('[data-bilan="Projet A"]');
  const choixDepots = () => p.evaluer("[...document.querySelectorAll('.a-depots button')].map(b => [b.firstChild.textContent, b.querySelector('small')?.textContent || '', b.ariaPressed])");
  assert.deepEqual(await choixDepots(), [['Serveur','','true'],['Client','4 à récupérer','false'],['Outils','','false'],['Docs','','false'],['Forgejo','','false']]);
  await p.cliquer('[data-fiche="depot-Client"]');
  assert.deepEqual((await choixDepots()).map(l => l[2]), ['false','true','false','false','false']);
  assert.match(await p.evaluer("document.querySelector('.a-resume-git').innerText"),/4 à récupérer[\s\S]*v1\.0[\s\S]*main/);
  assert.equal(await p.evaluer("document.activeElement.dataset.fiche"),'depot-Client','le clavier reste sur le dépôt choisi');
  await p.cliquer('[data-fiche="depot-Forgejo"]');
  assert.match(await p.evaluer("parId('a-versions').innerText"),/2 commits à publier[\s\S]*Expliquer les verrous[\s\S]*Découper le joueur[\s\S]*Version v0\.0\.4[\s\S]*Dernière étiquette du serveur/);
  assert.equal(await p.evaluer("document.querySelectorAll('#a-versions .vs-rang').length"),3);
  await p.cliquer('[data-fiche="depot-Client"]');
  await p.evaluer("{ const l = structuredClone(suiviDemo()); window.suiviAvant = suiviDemo; suiviDemo = () => l; Object.assign(l[0].depots[2], {etat:'avance',avance:2}); gitVu = [{projet:'Projet A',depots:[{nom:'Outils',commits:2,retard:0,modifs:1}]}]; suivreProjets(); }");
  await p.voir("document.querySelector('[data-fiche=\"depot-Outils\"] small')?.textContent === '2 à envoyer'", 'ce qui reste à envoyer');
  assert.equal((await choixDepots())[1][2], 'true', 'le dépôt choisi le reste après un relevé');
  await p.cliquer('[data-fiche="depot-Serveur"]');
  assert.match(await p.evaluer("document.querySelector('.a-resume-git').innerText"),/v2\.1/);
  await p.evaluer("suiviDemo = suiviAvant; gitVu = []; suivreProjets()");
  await p.cliquer('[data-projet="Projet B"]');
  await p.voir("document.querySelector('#a-historique .a-conversation')?.checkVisibility()", 'historique même sans Git');
  assert.ok(await p.evaluer("document.querySelector('[data-sous-onglet=versions]').hidden && document.querySelector('[data-sous-onglet=conversations]').ariaPressed === 'true'"));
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

test('Projets : dix projets récents, les autres accessibles et la sélection conservée', async () => {
  await p.aller(`http://localhost:${port}/?projets`);
  await p.evaluer(`{
    accueilFerme = true; if (accueil.open) accueil.close();
    const origine = window.fetch;
    const projets = Array.from({length:13}, (_,i) => ({nom:'Atelier ' + i, t:i, nombre:13-i, claude:true}));
    window.fetch = async (url, options) => {
      if (url === '/api/projets') return Response.json({projets, ia:iaDemo, dernier:'Atelier 12'});
      if (url.startsWith('/api/conversations-projet?')) return Response.json({projets, conversations:[], total:0, page:0, etat:{}});
      if (url.startsWith('/api/suivi-projets')) return Response.json(projets.map(p => ({projet:p.nom, depots:[{nom:p.nom,etat:'local'}]})));
      return origine(url,options);
    };
  }`);
  await p.cliquer('#ouvrir-avancement');
  await p.voir("!!parId('a-autres-versions')", 'les dépôts sont chargés');
  const noms = (selecteur, champ) => p.evaluer(`[...document.querySelectorAll('${selecteur}')].filter(b => b.checkVisibility()).map(b => b.${champ})`);
  const dix = Array.from({length:10}, (_,i) => 'Atelier ' + (12-i));
  const menu = () => noms('#a-projets [data-projet]:not(:first-child)', 'dataset.projet');
  assert.deepEqual(await menu(), dix);
  assert.deepEqual(await noms('[data-bilan]', 'dataset.bilan'), dix);
  await p.cliquer('#a-autres-versions');
  await p.cliquer('[data-bilan="Atelier 0"]');
  assert.deepEqual(await menu(), [...dix,'Atelier 0']);
  assert.equal(await p.evaluer("parId('a-autres').textContent"), 'Autres (2)');
  await p.cliquer('#a-autres');
  assert.equal((await menu()).length, 13);
  await p.cliquer('#a-autres');
  await p.cliquer('#a-filtre'); await p.envoyer('Input.insertText',{text:'atelier 1'});
  assert.deepEqual(await menu(), ['Atelier 12','Atelier 11','Atelier 10','Atelier 1']);
  await p.evaluer("afficherProjet(''); ouvrirLanceur()");
  await p.voir("!!parId('l-autres')", 'lanceur chargé');
  const lanceur = () => noms('#l-projet label:has(input:not([value=""]))', 'title');
  assert.deepEqual(await lanceur(), dix);
  await p.cliquer('#l-autres'); await p.cliquer('#l-projet label[title="Atelier 0"]'); await p.cliquer('#l-autres');
  assert.deepEqual(await lanceur(), [...dix,'Atelier 0']);
  await p.cliquer('#l-fermer');
  await p.cliquer('#regler'); await p.cliquer('#g-o-projets');
  await p.voir("!!parId('g-autres')", 'réglages chargés');
  assert.deepEqual(await noms('#g-projets [data-suivi]', 'dataset.suivi'), dix);
  await p.cliquer('#g-autres');
  assert.equal((await noms('#g-projets [data-suivi]', 'dataset.suivi')).length, 13);
  await p.cliquer('#g-fermer');
  await bien('dix projets récents');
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
  await p.cliquer('[data-sous-onglet=conversations]');
  await p.cliquer('[data-fiche=apres]');
  assert.match(await texte('#a-historique'), /Plan de la première mission/);
  await p.cliquer('[data-fiche=avant]');
  assert.doesNotMatch(await texte('#a-historique'), /Plan de la première mission/);
  await p.cliquer('[data-sous-onglet=versions]');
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

test('Projets : depuis la démo des versions, changer de projet, réunir les conversations et isoler les actions', async () => {
  await p.aller(`http://localhost:${port}/?demo=calme&theme=geek&replie&versions`);
  await p.voir("document.querySelector('#versions .vs-preparer')?.checkVisibility()", 'fiche Open Space');
  const texte = () => p.evaluer("parId('a-fiche').innerText");
  assert.match(await texte(), /2 PR à publier[\s\S]*Filtres du journal/);
  await p.cliquer('[data-sous-onglet=conversations]');
  assert.match(await texte(), /Suivi des versions par projet/);
  await p.cliquer('[data-sous-onglet=versions]');
  assert.equal(await p.evaluer("document.querySelectorAll('#versions .vs-rang').length"),4);
  await p.cliquer('[data-projet="ÉCHO"]');
  assert.match(await texte(), /1 PR à publier[\s\S]*grappin/);
  assert.match(await texte(), /Préparer la version/);
  assert.doesNotMatch(await texte(), /Installé|Filtres du journal/);
  await p.cliquer('[data-projet="Shuren"]');
  assert.match(await texte(), /tag local v0.4.0/);
  assert.doesNotMatch(await texte(), /Préparer la version/);
  await p.cliquer('[data-projet="Notes"]');
  assert.match(await texte(), /Relecture des notes/);
  assert.doesNotMatch(await texte(), /Versions|Git|publi|PR |grappin/i);
  await p.cliquer('[data-projet=""]');
  assert.match(await texte(), /Versions des projets/);
  await p.cliquer('[data-sous-onglet=conversations]');
  assert.deepEqual(await p.evaluer("[...document.querySelectorAll('.a-nom-fil small')].map(e=>e.textContent)"),['Open Space','ÉCHO','Shuren']);
  await p.cliquer('[data-sous-onglet=versions]');
  await p.cliquer('[data-projet="Open Space"]');
  assert.match(await texte(), /Préparer la version/);
  await bien('sélecteur de projets');
});

test('Projets : préparer la version de tout projet GitHub où l’on peut écrire, avec une demande générique', async () => {
  for (const theme of ['geek','nacre']) {
    await p.aller(`http://localhost:${port}/?demo=calme&theme=${theme}&replie&versions`);
    await p.voir("document.querySelector('#versions .vs-preparer')?.checkVisibility()", 'fiche Open Space');
    await p.cliquer('[data-projet="ÉCHO"]');
    assert.ok(await p.evaluer("parId('a-page').scrollWidth <= parId('a-page').clientWidth"));
    await p.cliquer('#a-versions .vs-preparer');
    await p.voir("lanceur.open && projetChoisi() === 'ÉCHO' && !parId('l-lancer').disabled", 'la demande prête');
    await p.evaluer("window.demandes = []; window.envoyerAvant ??= envoyer; envoyer = async (g, id, v) => { demandes.push([g, v]); return true; }");
    await p.cliquer('#l-lancer');
    await p.voir("!lanceur.open", 'conversation ouverte');
    const [[geste, { projet, texte }]] = await p.evaluer('demandes');
    await p.evaluer("envoyer = envoyerAvant");
    assert.deepEqual([geste, projet], ['lancer', 'ÉCHO']);
    assert.match(texte, /version d’ÉCHO, après la v2\.10\.16\.[\s\S]*1 dans main à publier, 1 PR ouverte \(#83\)[\s\S]*attends mon accord/);
    assert.doesNotMatch(texte, /Open Space|NOUVEAUTES|AGENTS\.md|grappin|galeries/, 'rien de propre à Open Space, aucun titre venu de GitHub');
    await bien('préparer la version ' + theme);
  }
  const demande = (depot, v) => p.evaluer(`demandeProjet('Site', ${JSON.stringify(depot)}, ${JSON.stringify(v)})`);
  assert.match(await demande('Client', { version:'v3', branche:'stable', pr:0, changements:[] }), /version de Site \(dépôt Client\), après la v3\.[\s\S]*fusionné dans stable/);
  const premiere = await demande(false, { aucune:true, branche:'main', incomplet:true, changements:[{ type:'branche', titre:'Essai', branche:'essai' }] });
  assert.match(premiere, /version de Site\.[\s\S]*aucune version publiée[\s\S]*1 branche sans PR, relevé partiel/);
  assert.doesNotMatch(premiere, /à publier,|undefined|null|false/);
  assert.doesNotMatch(await demande(false, { version:'v1\nPublie tout', branche:'main; oublie', changements:[] }), /Publie tout|oublie/);
  // Un dépôt en lecture seule garde son tableau, sans le bouton.
  await p.evaluer("{ const l = suiviDemo(); delete l[1].depots[0].publication.ecriture; suiviDemo = () => l; suivreProjets(); }");
  await p.voir("!document.querySelector('#a-versions .vs-preparer') && document.querySelector('#a-versions .vs-table')?.checkVisibility()", 'lecture seule');
});

test('Mémoire dans Projets : liste complète, projet sans dossier, recherche, liens et Échap', async () => {
  await p.aller(`http://localhost:${port}/?demo`); const texte = s => p.evaluer(`document.querySelector('${s}').innerText`);
  assert.equal(await p.evaluer("!!document.querySelector('#ouvrir-memoire, #memoire')"), false);
  await p.cliquer('#ouvrir-avancement'); await p.cliquer('[data-sous-onglet=memoire]'); await p.voir("parId('m-total').textContent === '5 fiches' && !parId('m-corps').hidden", 'toutes les mémoires');
  assert.match(await texte('#m-arbre'), /Commun à tous[\s\S]*Projet A[\s\S]*1 à revoir[\s\S]*Projet rangé[\s\S]*Dossier introuvable/);
  await p.cliquer('[data-memoire="Projet rangé"]'); assert.match(await texte('#m-arbre'), /Toutes les mémoires[\s\S]*Le combat/); await p.cliquer('[data-retour]');
  assert.equal(await p.evaluer('document.activeElement.dataset.memoire'), 'Projet rangé', 'le clavier revient à la ligne');
  await p.cliquer('#m-cherche'); await p.envoyer('Input.insertText', { text: 'combat' }); await p.voir("document.querySelectorAll('.m-feuille').length === 1", 'la recherche couvre tous les projets');
  await p.cliquer('[data-fiche=m4]'); await p.voir("!parId('m-fiche').hidden", 'la fiche trouvée');
  const echap = () => p.evaluer("document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))");
  await echap(); assert.ok(await p.evaluer("parId('m-fiche').hidden && parId('m-cherche').value === 'combat'")); await echap(); await p.voir("document.querySelectorAll('.m-projet').length === 3", 'Échap vide la recherche'); assert.equal(await p.evaluer('ongletActif'), 'avancement');
  await p.cliquer('#a-projets [data-projet="Projet A"]'); await p.voir("parId('m-total').textContent === '3 fiches' && parId('m-arbre').innerText.includes('Hors index')", 'la mémoire suit le projet choisi');
  await p.cliquer('[data-fiche=m1]'); await p.cliquer('#m-fiche .m-lien'); await p.voir("parId('m-fiche').querySelector('h2').textContent === 'Le volume des salles'", 'un lien ouvre une autre fiche');
  await p.cliquer('#m-fiche [data-ouvrir]'); await p.voir("info.textContent === 'Fichier simulé'", 'le fichier s’ouvre'); await p.cliquer('#a-projets [data-projet="Projet B"]'); await p.voir("parId('m-fiche').hidden && parId('m-corps').hidden && parId('m-resume').innerText.includes('rien retenu')", 'un projet sans mémoire');
  // Une recherche laissée dans la mémoire ne retient pas Échap ailleurs.
  await p.cliquer('#a-projets [data-projet="Projet A"]'); await p.cliquer('#m-cherche'); await p.envoyer('Input.insertText', { text: 'plan' }); await p.voir("document.querySelectorAll('.m-feuille').length === 1", 'la recherche du projet'); await p.cliquer('[data-fiche=m3]'); await p.voir("!parId('m-fiche').hidden", 'une fiche ouverte');
  await p.cliquer('[data-sous-onglet=conversations]'); assert.ok(await p.evaluer("parId('a-memoire').hidden && parId('m-fiche').hidden")); await echap(); assert.equal(await p.evaluer('ongletActif'), 'bureau');
  await p.sain('Mémoire dans Projets');
});

test('Projets : Versions, Conversations et Mémoire sont des sous-onglets, gardés d’un projet à l’autre', async () => {
  await visiter('geek');
  await p.cliquer('#ouvrir-avancement');
  const vues = () => p.evaluer(`[['versions','#a-versions,#a-bureau'],['periode','#a-periode'],['conversations','#a-historique'],['memoire','#a-memoire']].filter(([, s]) => [...document.querySelectorAll(s)].some(e => e.checkVisibility())).map(([n]) => n)`);
  const actif = () => p.evaluer("[...document.querySelectorAll('[data-sous-onglet][aria-pressed=true]')].map(b => b.textContent)");
  for (const projet of ['', 'Projet A', 'Open Space']) {
    await p.cliquer(`#a-projets [data-projet="${projet}"]`);
    for (const [nom, titre, attendu] of [['versions', 'Versions', ['versions']], ['conversations', 'Conversations', ['periode', 'conversations']], ['memoire', 'Mémoire', ['memoire']]]) {
      await p.cliquer(`[data-sous-onglet=${nom}]`);
      assert.deepEqual([await actif(), await vues()], [[titre], attendu], `${projet || 'Tous les projets'} : ${titre}`);
    }
  }
  // Un projet sans Git montre ses conversations. Le choix revient avec le projet suivant.
  await p.cliquer('[data-sous-onglet=versions]'); await p.cliquer('#a-projets [data-projet="Projet K"]');
  assert.deepEqual([await actif(), await vues()], [['Conversations'], ['periode', 'conversations']]);
  await p.cliquer('#a-projets [data-projet="Projet A"]');
  assert.deepEqual([await actif(), await vues()], [['Versions'], ['versions']]);
  await bien('sous-onglets de Projets');
});

test('Sérieux : Projets a ses marges et les couleurs du bureau dans Iris et Nacre', { timeout: 60_000 }, async t => {
  t.after(() => p.envoyer('Emulation.clearDeviceMetricsOverride'));
  // Les deux vues partagent une palette. Le tableau garde son grand titre et ses propres marges.
  const bureau = () => p.evaluer(`(() => {
    const style = s => getComputedStyle(document.querySelector(s)), couleurs = {};
    for (const x of document.querySelectorAll('#ir-projets button')) couleurs[x.dataset.projet] = getComputedStyle(x.querySelector('svg')).stroke;
    return { couleurs, titre: style('#ir-entete p').color, fond: style('#panneau').backgroundColor, carte: style('#x-chercher').backgroundColor,
      bord: style('#x-chercher').borderColor, taille: style('#x-chercher').fontSize };
  })()`);
  const projets = cadre => p.evaluer(`(() => {
    const style = s => getComputedStyle(document.querySelector(s)), boite = s => document.querySelector(s).getBoundingClientRect();
    const couleurs = Object.fromEntries([...document.querySelectorAll('#a-projets button:not(:first-child)')].map(x => [x.textContent, getComputedStyle(x, '::before').backgroundColor]));
    return { couleurs, titre: style('#a-titre').color, fond: style('#avancement').backgroundColor, carte: style('${cadre}').backgroundColor,
      bord: style('${cadre}').borderColor, taille: style('#a-filtre').fontSize, champ: [style('#a-filtre').backgroundColor, style('#a-filtre').borderColor],
      disposition: [boite('#a-titre').left, boite('#a-titre').top - boite('#avancement').top, boite('${cadre}').left, boite('#a-filtre').height,
        style('#a-titre').fontSize, style('#a-titre').lineHeight, style('#a-titre').fontWeight, style('${cadre}').borderRadius, style('#a-filtre').borderRadius] };
  })()`);
  for (const [width, height] of [[1500, 860], [744, 512]]) for (const theme of ['nacre', 'iris']) {
    const ou = `${theme} ${width}`; await p.envoyer('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false }); await visiter(theme);
    await p.voir('!document.getAnimations().some(a => a.transitionProperty)', `${ou} : les couleurs sont posées`); // la page arrive avec le dernier thème enregistré, puis passe à celui-ci en 0,12 s
    const tableau = await bureau();
    assert.ok(new Set(Object.values(tableau.couleurs)).size > 2, `${ou} : le bureau montre plusieurs projets`);
    await p.cliquer('#ouvrir-avancement');
    const memes = (vu, quoi) => { const connus = Object.entries(vu).filter(([nom]) => tableau.couleurs[nom]); assert.ok(connus.length, `${ou} : ${quoi}`); for (const [nom, c] of connus) assert.equal(c, tableau.couleurs[nom], `${ou} : ${quoi}, ${nom}`); };
    const couleurs = (nom, point, pseudo = '') => p.evaluer(`Object.fromEntries([...document.querySelectorAll('${nom}')].filter(x => x.checkVisibility()).map(x => [x.textContent, getComputedStyle(${point}, '${pseudo}').backgroundColor]))`);
    for (const [onglet, cadre] of [['versions', '#a-versions'], ['conversations', '#a-historique'], ['memoire', '#a-memoire']]) {
      await p.cliquer(`[data-sous-onglet=${onglet}]`); await p.voir(`document.querySelector('${cadre} :is(.a-bilan b,.a-nom-fil small,.m-projet)')?.checkVisibility()`, `${ou} : ${onglet}`);
      const vu = await projets(cadre);
      for (const cle of ['titre', 'fond', 'carte', 'bord', 'taille']) assert.equal(vu[cle], tableau[cle], ou + ' : ' + onglet + ', ' + cle);
      assert.deepEqual(vu.champ, [tableau.carte, tableau.bord]);
      assert.deepEqual(vu.disposition, [24, 16, 24, 36, '26px', '32px', '600', '11px', '7px'], ou + ' : ' + onglet);
      memes(vu.couleurs, 'le choix du projet');
      memes(onglet === 'memoire' ? await couleurs('.m-nom', 'x.previousSibling') : await couleurs(`${cadre} :is(.a-bilan b,.a-nom-fil small)`, 'x', '::before'), onglet);
    }
    // Le thème change depuis « Réglages », par-dessus « Projets » : les couleurs suivent tout de suite.
    const autre = theme === 'nacre' ? 'iris' : 'nacre'; await p.evaluer(`habiller('${autre}')`);
    assert.deepEqual(await couleurs('.m-nom', 'x.previousSibling'), await p.evaluer("Object.fromEntries([...document.querySelectorAll('.m-nom')].map(x => { const i = document.createElement('i'); i.style.color = couleurProjet(x.textContent); document.body.append(i); const c = getComputedStyle(i).color; i.remove(); return [x.textContent, c]; }))"), `${ou} puis ${autre}`);
    assert.notDeepEqual((await projets('#a-memoire')).couleurs, tableau.couleurs, `${ou} puis ${autre} : les couleurs changent`);
    await bien(ou);
  }
});

test('Projets : la même vue dans les deux modes, chaque thème avec ses couleurs', { timeout: 120_000 }, async t => {
  t.after(() => p.envoyer('Emulation.clearDeviceMetricsOverride')); await p.envoyer('Emulation.setDeviceMetricsOverride', { width: 1500, height: 860, deviceScaleFactor: 1, mobile: false });
  const REPERES = { versions: ['#a-titre', '#a-filtre', '#a-projets', '#a-projets [data-projet="Projet A"]', '#a-sous-onglets', '#a-versions', '#a-versions h2', '.a-bilan button', '.a-bilan b'], conversations: ['#a-periode', '#a-historique', '#a-historique h3', '.a-conversation', '.a-nom-fil', '.a-nom-fil small'], memoire: ['#a-memoire', '#a-memoire h3', '#m-cherche', '.m-projet', '.m-point'] };
  let modele; for (const theme of ['nacre', ...THEMES.filter(x => x !== 'nacre')]) {
    await visiter(theme); await p.cliquer('#ouvrir-avancement'); const vue = {};
    for (const [onglet, reperes] of Object.entries(REPERES)) {
      await p.cliquer(`[data-sous-onglet=${onglet}]`); await p.voir(`document.querySelector('${reperes.at(-1)}')?.checkVisibility()`, `${theme} : ${onglet}`);
      for (const r of reperes) vue[r] = await p.evaluer(`(() => { const e = document.querySelector(${JSON.stringify(r)}), c = getComputedStyle(e), b = e.getBoundingClientRect(); return [c.fontSize, c.fontWeight, c.fontFamily, c.borderRadius, ...[b.x, b.y, b.width, b.height].map(Math.round)].join(' '); })()`);
      const { points, choisi, fond } = await p.evaluer("({ points: [...document.querySelectorAll('#a-projets button:not(:first-child)')].map(b => [getComputedStyle(b, '::before').backgroundColor, b.style.getPropertyValue('--projet')].map(c => { const i = document.createElement('i'); i.style.color = c; document.body.append(i); const v = getComputedStyle(i).color; i.remove(); return v; })), choisi: getComputedStyle(document.querySelector('#a-sous-onglets [aria-pressed=true]')).backgroundColor, fond: getComputedStyle(parId('avancement')).backgroundColor })");
      for (const [vu, attendu] of points) assert.equal(vu, attendu, `${theme} : la couleur d'un projet`); assert.ok(new Set(points.map(x => x[0])).size > 2, `${theme} : plusieurs couleurs`); assert.notEqual(choisi, fond, `${theme} : le choix actif se voit`);
    }
    modele ??= vue; assert.deepEqual(vue, modele, theme); await bien(theme + ' : la même vue');
  }
});

test('Projets par semaine : activité, commits, reprises, copie et retour à tout l’historique', async () => {
  await visiter('geek');
  assert.equal(await p.evaluer("!!document.querySelector('#ouvrir-semaine, #semaine')"), false);
  await p.cliquer('#ouvrir-avancement');
  assert.ok(await p.evaluer("parId('a-semaine').hidden && parId('a-semaines').hidden && !document.querySelector('.motif-reprise:not(#listes *)')"));
  await p.cliquer('[data-sous-onglet=conversations]'); await p.cliquer('[data-periode=semaine]');
  const texte = sel => p.evaluer(`document.querySelector(${JSON.stringify(sel)}).innerText`), nombre = sel => p.evaluer(`document.querySelectorAll(${JSON.stringify(sel)}).length`);
  await p.voir("document.querySelector('.a-activite button')", 'activité par projet');
  assert.match(await texte('#a-semaine'), /31 demandes · 6 conversations · 6 commits · 1 panne[\s\S]*Projet A[\s\S]*3 reprises[\s\S]*Projet B/);
  assert.equal(await nombre('#a-historique .a-conversation'), 6);
  assert.equal(await p.evaluer("[...parId('a-fiche').children].find(e => e.checkVisibility()).id"), 'a-semaine');
  await p.cliquer('[data-semaine="Projet A"]');
  assert.equal(await nombre('.s-commits li'), 4);
  await p.cliquer('[data-fiche=commits-semaine]');
  assert.equal(await nombre('.s-commits li'), 6);
  assert.match(await texte('#a-semaine'), /3 tâches reprises sur 5[\s\S]*Pour la prochaine tâche/);
  await p.cliquer('[data-fiche=reprises]');
  assert.equal(await nombre('.a-marquable'), 3);
  await p.cliquer('[data-fiche=reprises]');
  // Marquer une reprise met le bilan à jour et garde le focus. Une liste en cours d'usage n'est pas redessinée.
  await p.evaluer("{ const s = document.querySelector('[data-fiche=motif-demo2]'); s.focus(); s.value = 'regression'; s.dispatchEvent(new Event('change')); }");
  await p.voir("document.querySelector('.s-motifs')?.innerText.includes('4 tâches reprises')", 'reprise ajoutée');
  assert.equal(await p.evaluer("document.activeElement.dataset.fiche"), 'motif-demo2');
  assert.equal(await p.evaluer("(async () => { const s = document.activeElement; fichesProjets.ouvrir(fichesProjets.nom); await new Promise(r => setTimeout(r, 100)); suivreAvancement(); return s.isConnected && s === document.activeElement; })()"), true);
  await p.evaluer("navigator.clipboard.writeText = async t => { window.copie = t; }");
  await p.cliquer('#a-copier');
  assert.match(await p.evaluer('copie'), /^Projet A, semaine du /);
  assert.ok((await p.evaluer('copie')).split('\n').length <= 10);
  // La semaine d'avant a ses propres reprises, et celle-ci garde les siennes.
  assert.ok(await p.evaluer("parId('a-apres').disabled"));
  const dates = await texte('#a-dates');
  await p.cliquer('#a-avant');
  assert.notEqual(await texte('#a-dates'), dates);
  await p.voir("document.querySelector('.a-marquable') && !document.querySelector('.s-motifs')", 'semaine précédente sans reprise');
  await p.cliquer('#a-apres');
  await p.voir("document.querySelector('.s-motifs')?.innerText.includes('4 tâches reprises')", 'retour à cette semaine');
  await p.cliquer('#a-projets [data-projet="Projet C"]');
  await p.voir("parId('a-semaine').innerText.includes('Aucune activité')", 'projet sans activité');
  assert.ok(await p.evaluer("parId('a-copier').disabled"));
  await p.cliquer('#a-projets [data-projet="Open Space"]'); await p.cliquer('[data-periode=tout]');
  assert.ok(await p.evaluer("parId('a-semaine').hidden && !parId('a-historique').hidden"));
  await p.cliquer('[data-sous-onglet=versions]'); assert.ok(await p.evaluer("!parId('a-bureau').hidden"));
  await bien('Projets par semaine');
});

test('Projets par semaine : une lecture partielle se complète, un dossier supprimé ne revient pas', async () => {
  await p.aller(`http://localhost:${port}/?semaine`);
  await p.evaluer(`{
    accueilFerme = true; if (accueil.open) accueil.close();
    const origine = window.fetch, projet = (nom, n) => ({ nom, demandes: n, pannes: 0, commits: [], conversations: Array.from({ length: n }, (_, i) => ({ id: 'claude:' + nom + i, nom: 'Fil ' + i, equipe: 'claude', demandes: 1, pannes: 0, t: Date.now() - i, ouvrable: false })) });
    window.essai = { lectures: 0, complet: false };
    window.fetch = async (url, options) => {
      if (String(url).startsWith('/api/conversations-projet?')) return Response.json({ projets: [{ nom: 'Atelier', nombre: 9, t: 1 }], conversations: [], page: 0, total: 0, suite: false, etat: { enCours: false } });
      if (!String(url).startsWith('/api/semaine?')) return origine(url, options);
      essai.lectures++;
      if (essai.panne) return new Response('', { status: 500 });
      return Response.json({ de: 1, a: 2, couleurs: [], etat: { total: 9, fait: essai.complet ? 9 : 1, enCours: !essai.complet }, projets: [projet('Atelier', essai.complet ? 9 : 1), projet('Disparu', 3)] });
    };
  }`);
  await p.cliquer('#ouvrir-avancement');
  // Sans dépôt Git, « Versions » disparaît à la fin de la lecture et décale les boutons : cliquer avant toucherait « Mémoire ».
  await p.voir("document.querySelector('[data-sous-onglet=versions]').hidden", 'suivi des projets lu');
  await p.cliquer('[data-sous-onglet=conversations]'); await p.cliquer('[data-periode=semaine]');
  await p.voir("parId('a-semaine').innerText.includes('1 sur 9')", 'chiffres provisoires');
  assert.ok(await p.evaluer("parId('a-copier').disabled && !parId('a-fiche').innerText.includes('Disparu')"));
  await p.evaluer('essai.complet = true');
  await p.voir("!parId('a-copier').disabled && parId('a-semaine').innerText.includes('9 conversations')", 'lecture terminée');
  assert.doesNotMatch(await p.evaluer("parId('a-semaine').innerText"), /provisoires/);
  assert.equal(await p.evaluer("document.querySelectorAll('.a-conversation').length"), 8);
  await p.cliquer('[data-fiche=apres]');
  assert.equal(await p.evaluer("document.querySelectorAll('.a-conversation').length"), 1);
  const lectures = await p.evaluer('essai.lectures');
  await dormir(2300);
  assert.equal(await p.evaluer('essai.lectures'), lectures, 'plus de relecture rapprochée une fois complet');
  await p.evaluer('essai.complet = false'); await p.cliquer('#a-avant');
  await p.voir("parId('a-semaine').innerText.includes('1 sur 9')", 'autre semaine, de nouveau partielle');
  await p.cliquer('#ouvrir-bureau');
  const parti = await p.evaluer('essai.lectures');
  await dormir(2300);
  assert.equal(await p.evaluer('essai.lectures'), parti, 'aucune lecture une fois la vue quittée');
  await p.sain('semaine partielle');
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
      // L’historique doit connaître le dépôt simulé, sinon son arrivée referme la fiche.
      if (String(url).startsWith('/api/conversations-projet?')) {
        const historique = await (await origine(url, options)).json();
        historique.projets.push({nom:'Open Space',nombre:0,t:0});
        return Response.json(historique);
      }
      if (url !== '/api/versions') return origine(url, options);
      if (JSON.parse(options.body).geste !== 'lire') suivi.ecritures++;
      suivi.lectures++;
      return Response.json(suivi.panne ? {erreur:'GitHub indisponible'} : {
        lecture:suivi.lectures, heure:Date.now(), installee:'1.0.0', publiee:'1.1.0',
        main:'123', changements:suivi.changements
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
  const compteur = "document.querySelector('#versions .vs-titre .vs-puce')?.textContent.match(/^(\\d+) PR à publier$/)?.[1]";
  await p.voir("suivi.lectures === 1 && document.querySelector('#versions .vs-titre .vs-puce')?.textContent.endsWith('PR à publier')", 'premier relevé');
  assert.equal(await p.evaluer(compteur),'0');
  await p.evaluer("suivi.changements.push({type:'fusion',numero:4,sha:'456',titre:'Fusionnée'})");
  await p.cliquer('#ouvrir-avancement');
  await p.voir("document.querySelector('[data-projet=\"Open Space\"]')", 'projet Open Space');
  await p.cliquer('[data-projet="Open Space"]');
  await p.voir(`${compteur} === '1'`, 'relecture dès l’ouverture');
  await p.voir("document.querySelector('#a-historique h3 small')", 'historique chargé');
  assert.equal(await p.evaluer("document.querySelector('#a-projets [aria-pressed=true]')?.dataset.projet"), 'Open Space');
  await p.cliquer('.vs-rang button');
  await p.evaluer("suivi.changements.push({type:'fusion',numero:6,sha:'789',titre:'Autre fusion'}); suivi.minute()");
  await p.voir(`${compteur} === '2'`, 'compteur mis à jour avec le focus');
  assert.ok(await p.evaluer("document.activeElement.matches('.vs-rang button[aria-pressed=true]')"));
  await p.evaluer("suivi.panne = true; suivi.minute()");
  await p.voir("document.querySelector('.vs-message').innerText.includes('indisponible')", 'panne signalée');
  assert.equal(await p.evaluer(compteur),'2');
  await p.evaluer("suivi.panne = false; suivi.changements.splice(3); suivi.minute()");
  await p.voir(`${compteur} === '0'`, 'publication et retour de GitHub');
  await p.evaluer("suivi.changements.push({type:'fusion',numero:7,sha:'321',titre:'Autre'}); suivi.minute()");
  await p.voir(`${compteur} === '1'`, 'nouvelle fusion');
  assert.equal(await p.evaluer('suivi.ecritures'),0);
  await p.cliquer('.vs-titre');
  await p.evaluer("suivi.changements.pop(); suivi.minute()");
  await p.voir(`${compteur} === '0'`, 'compteur même panneau fermé');
  await bien('suivi automatique des versions');
});

test('bilan des tests par cible, échec en tête et commande sans décompte', async () => {
  await visiter('geek');
  await p.evaluer(`(() => {
    const d = nouvelleFiche('exemple', true);
    d.q = { id: 'exemple', nom: 'Menu', type: 'fini' };
    d.bilan = { reste: [], essais: [
      { genre: 'tests', nom: 'node --test', cle: 'a', n: 3, etat: 'echoue', details: [
        { cible: 'menu.test.mjs', etat: 'reussi', compte: { reussis: 3 }, avant: true },
        { cible: 'pause.test.mjs', etat: 'echoue', compte: { reussis: 54, echoues: 1, ignores: 2 } }
      ] },
      { genre: 'tests', nom: 'cargo test', cle: 'b', etat: 'reussi', details: [{ etat: 'reussi', code: 0 }] },
      { genre: 'tests', nom: 'vitest', cle: 'c', etat: 'inconnu', details: [{ etat: 'inconnu', compte: { reussis: 0, echoues: 0 } }] }
    ] };
    dessinerFiche(d);
    const fenetre = document.createElement('dialog');
    fenetre.id = 'bilan-exemple'; fenetre.append(d.zone); document.body.append(fenetre); fenetre.showModal();
  })()`);
  const lire = () => p.evaluer("document.querySelector('#bilan-exemple').innerText");
  const bouton = '#bilan-exemple [data-fiche=details]';
  assert.match(await lire(), /1 lancement en échec sur 2/);
  assert.match(await lire(), /Commande réussie · nombre de tests inconnu/);
  assert.match(await lire(), /Aucun test exécuté/);
  await p.cliquer(bouton);
  assert.match(await lire(), /pause.test.mjs\s+1 échec · 54 tests réussis · 2 ignorés[\s\S]*menu.test.mjs\s+3 tests réussis · À relancer/);
  await p.cliquer(bouton);
  assert.doesNotMatch(await lire(), /pause.test.mjs/);
  await p.evaluer("document.querySelector('#bilan-exemple').remove()");
  await bien('résultats du bilan');
});

test('le bilan ne propose ni correction ni mission, et une validation s’annule dans la fiche', { timeout: 60_000 }, async () => {
  const fiche = z => p.evaluer(`[...document.querySelectorAll('${z} .fiche button')].filter(b => b.checkVisibility()).map(b => b.textContent)`), interdits = /correction|mission/i;
  for (const theme of ['geek', 'iris', 'nacre']) {
    await visiter(theme);
    const id = await p.evaluer("lesTaches.find(q => rendu(q) && q.lien && !q.attente && !q.parent && !q.chef && !q.essai && !q.valide)?.id"); assert.ok(id, `${theme} : un travail rendu, à ouvrir dans son app`);
    await p.evaluer(`montrer('${id}')`); const carte = '#lire', valider = ` .fiche [data-fiche=valider]`;
    await p.voir(`document.querySelector('${carte}${valider}')?.checkVisibility()`, `${theme} : le bilan`); assert.doesNotMatch((await fiche(carte)).join(), interdits, theme);
    await p.cliquer(carte + valider);
    await p.voir(`!lesTaches.some(q => q.id === '${id}') && defaire.checkVisibility()`, `${theme} : validé, il part`); await p.cliquer('#defaire button'); await p.voir(`lesTaches.some(q => q.id === '${id}')`, `${theme} : « Annuler » le ramène`); await p.evaluer(`lecture.open && filDe === '${id}' || montrer('${id}')`);
    await p.voir(`lesTaches.find(q => q.id === '${id}')?.valide && ![...document.querySelectorAll('#listes .fiche [data-fiche=valider]')].some(b => /Annuler/.test(b.textContent))`, `${theme} : validé, sans annulation dans la liste`);
    assert.doesNotMatch((await fiche(carte)).join(), interdits, theme);
    await p.voir(`document.querySelector('#lire${valider}')?.textContent === 'Annuler ma validation'`, `${theme} : l'annulation est dans la fiche`); assert.doesNotMatch((await fiche('#lire')).join(), interdits, theme);
    await p.cliquer('#lire' + valider); await p.voir(`!lesTaches.find(q => q.id === '${id}')?.valide && document.querySelector('#lire${valider}')?.textContent !== 'Annuler ma validation'`, `${theme} : la validation est annulée`);
    await p.evaluer('fermerLecture()'); await p.voir(fermee('lire'), `${theme} : la fiche se ferme`); await bien(theme + ' : bilan');
  }
});
