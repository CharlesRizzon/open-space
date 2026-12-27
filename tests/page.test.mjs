// La page et ce que l'app emporte. Les règles du moteur sont essayées dans moteur/ (cargo test).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

test("l'app emporte tous les fichiers de la page, et le moteur fabriqué", () => {
  const ici = path.join(import.meta.dirname, '..'), projet = fs.readFileSync(path.join(ici, 'app', 'OpenSpace.csproj'), 'utf8');
  assert.deepEqual(fs.readdirSync(ici).filter(f => /\.(js|css|html)$/.test(f) && !projet.includes(`..\\${f};`) && !projet.includes(`..\\${f}"`)), []);
  assert.ok(projet.includes('bin\\fabrique\\**'));
});

test('le jour et la nuit suivent le soleil, été comme hiver', () => {
  const avant = process.env.TZ; process.env.TZ = 'Europe/Paris';
  try {
    const source = fs.readFileSync(path.join(import.meta.dirname, '..', 'dessin.js'), 'utf8'), lumiere = vm.runInNewContext(source.match(/^function lumiere[\s\S]*?^}/m)[0] + ';lumiere'), a = (m, j, h, min = 0) => lumiere(new Date(2026, m - 1, j, h, min).getTime());
    for (const [m, j] of [[6, 21], [12, 21], [3, 29], [10, 25]]) { assert.equal(a(m, j, 13).jour, 1); assert.equal(a(m, j, 13).dore, 0); assert.equal(a(m, j, 1).jour, 0); assert.equal(a(m, j, 1).dore, 0); }
    assert.ok(a(6, 21, 20).jour > .9, 'encore plein jour en juin'); assert.equal(a(12, 21, 20).jour, 0, 'nuit noire en décembre');
    assert.ok(a(12, 21, 17).dore > .8 && !a(12, 21, 17).matin, 'coucher en hiver'); assert.ok(a(6, 21, 6).dore > .8 && a(6, 21, 6).matin, 'lever en été');
    const crans = new Set(Array.from({ length: 1440 }, (_, i) => a(12, 21, 0, i).cle)); assert.ok(crans.size < 150, `${crans.size} crans dans la journée`);
  } finally { if (avant === undefined) delete process.env.TZ; else process.env.TZ = avant; }
});

// La mise en forme de la page, avec de faux éléments : ce qu'on teste est l'arbre produit.
const elt = (n, k, ...c) => { const x = { n, childNodes: [], append(...l) { this.childNodes.push(...l); } }; x.append(...c.filter(v => v !== null && v !== undefined && v !== false && v !== '')); return x; };
const code = fs.readFileSync(path.join(import.meta.dirname, '..', 'lire.js'), 'utf8').split('// ---------- La fenêtre')[0].replace(/^const lecture = .*$/m, ''), { miseEnForme } = vm.runInNewContext(code + ';({ miseEnForme })', { elt });
const html = x => typeof x === 'string' ? x : `<${x.n}>${x.childNodes.map(html).join('')}</${x.n}>`, rendre = s => miseEnForme(s).map(html).join('');
test('mise en forme', () => {
  assert.equal(rendre('# Titre\nUn **gras** et `a*b*c`\nsuite'), '<h3>Titre</h3><p>Un <b>gras</b> et <code>a*b*c</code><br></br>suite</p>');
  assert.equal(rendre('Voici :\n- un\n  - deux\n- trois\n\nFin'), '<p>Voici :</p><ul><li><p>un</p><ul><li><p>deux</p></li></ul></li><li><p>trois</p></li></ul><p>Fin</p>');
  assert.equal(rendre('1. a\n\n   ```js\n   x = 1;\n   ```\n\n2. b'), '<ol><li><p>a</p><pre>x = 1;</pre></li><li><p>b</p></li></ol>');
  assert.equal(rendre('| A | B |\n|---|:-:|\n| 1 | `x` |\nFin'), '<div><table><thead><tr><th>A</th><th>B</th></tr></thead><tbody><tr><td>1</td><td><code>x</code></td></tr></tbody></table></div><p>Fin</p>');
  assert.equal(rendre('> cité\n\n---\n[lien](https://x.fr/a_b) snake_case_nom 2 * 3 * 4'), '<blockquote><p>cité</p></blockquote><hr></hr><p><span>lien</span> snake_case_nom 2 * 3 * 4</p>');
  assert.equal(rendre('<img src=x onerror=alert(1)>'), '<p><img src=x onerror=alert(1)></p>', 'du texte, jamais du HTML');
  for (const s of ['```\nsans fin', '- ', '-', '|', '**', '1.', '>', '#', '- a\n -b\n   - c\n1) d', '|a|\n|-|', '***x***', '_ _', '-\n-', '```', '* * *', '  - a\n- b']) assert.ok(Array.isArray([...miseEnForme(s)]), s); // ne se bloque jamais
});
