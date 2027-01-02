// Un son se nomme à deux endroits, et a son fichier : un oubli le rendrait muet, ou refusé par le moteur. node --test tests/sons.test.mjs
import assert from 'node:assert/strict'; import fs from 'node:fs'; import path from 'node:path'; import test from 'node:test';
const racine = path.join(import.meta.dirname, '..'), lire = f => fs.readFileSync(path.join(racine, f), 'utf8'), noms = (f, r) => [...lire(f).match(r)[1].matchAll(/["']([a-z]+)["']/g)].map(m => m[1]);
const rust = noms('moteur/src/suivi.rs', /SONS: \[&str; \d+\] = \[(.*?)\];/), page = [...lire('bureau.js').match(/const SONS = \[(\[.*?\])\], /)[1].matchAll(/\['([a-z]+)', /g)].map(m => m[1]);

test('la page et le moteur proposent les mêmes sons', () => { assert.deepEqual(page, rust.filter(s => s !== 'perso')); });
test('chaque son a son fichier', () => { for (const s of page) if (!/^(windows|aucun)$/.test(s)) assert.equal(lire(`sons/${s}.wav`).slice(0, 4), 'RIFF', s); });

test('les neuf sons graves sont disponibles en WAV stéréo sans saturation', () => {
  for (const nom of ['velours', 'noyer', 'sonar', 'bronze', 'satin', 'cedre', 'radar', 'cuivre', 'ambre']) {
    assert.ok(page.includes(nom), nom);
    const wav = fs.readFileSync(path.join(racine, 'sons', nom + '.wav'));
    assert.equal(wav.toString('ascii', 8, 16), 'WAVEfmt ', nom);
    assert.equal(wav.readUInt16LE(20), 1, nom); // PCM
    assert.equal(wav.readUInt16LE(22), 2, nom);
    assert.equal(wav.readUInt32LE(24), 44100, nom);
    assert.equal(wav.readUInt16LE(34), 16, nom);
    assert.equal(wav.readUInt32LE(40), wav.length - 44, nom);
    let pic = 0;
    for (let i = 44; i < wav.length; i += 2) pic = Math.max(pic, Math.abs(wav.readInt16LE(i)));
    assert.ok(pic > 0 && pic < 32767, nom);
  }
});

test('une alerte d’agent passe aussi au premier plan, sauf en mode discret', () => {
  const app = lire('app/Programme.cs').split('void Notifier(string json)')[1].split('// ---------- Sons')[0];
  assert.match(app, /if \(Discretion\.Active\) return;/);
  assert.doesNotMatch(app, /ActiveForm/);
  assert.match(app, /BulleMuette\(titre, texte\)/);
});

test('la surveillance d’Unreal continue sans envoyer d’alerte Windows', () => {
  const suivi = lire('moteur/src/releve.rs').split('pub fn surveiller_machine()')[1].split('\n}')[0];
  assert.match(suivi, /travail::surveiller_machine\(/);
  assert.doesNotMatch(suivi, /prevenir\(|NOTIF |Machine libre|Unreal a fini/);
});

test('les essais restent muets, y compris la préécoute de l’ancienne version', () => {
  const app = lire('app/Programme.cs'), passage = lire('app/passage.mjs');
  assert.match(app, /bool JouerFichier\([^)]*\)\s*\{\s*if \(Discretion\.Active\) return false/);
  assert.match(app, /if \(Discretion\.Active\) c\.IsMuted = true/);
  assert.match(lire('tests/navigateur.mjs'), /'--mute-audio'/);
  assert.deepEqual([...passage.matchAll(/\['son', '([^']+)'\]/g)].map(m => m[1]), ['aucun']);
  assert.ok(page.includes('aucun'));
});

test('aucune fenêtre d’une copie d’essai ne passe au premier plan quand une autre se ferme', () => {
  const app = lire('app/Programme.cs');
  assert.match(app, /CreateParams Retenir\(CreateParams p\) \{ if \(Active\) p\.ExStyle \|= 0x08000000; return p; \}/);
  assert.equal(app.match(/CreateParams CreateParams => Discretion\.Retenir\(base\.CreateParams\);/g)?.length, app.match(/class \w+ : Form\b/g).length);
});
