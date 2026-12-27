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
