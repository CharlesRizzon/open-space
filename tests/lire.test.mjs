// node --test tests/   (journaux inventés, dans un dossier jetable)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { derniereReponse } from '../lire.mjs';

const D = fs.mkdtempSync(path.join(os.tmpdir(), 'lire-')); test.after(() => fs.rmSync(D, { recursive: true, force: true }));
const lire = (l, equipe = 'claude') => { const f = path.join(D, 'j.jsonl'); fs.writeFileSync(f, l.map((x, i) => (typeof x === 'string' ? x : JSON.stringify({ timestamp: new Date(1_700_000_000_000 + i * 1000).toISOString(), ...x })) + '\n').join('')); const r = derniereReponse(f, equipe); return r && [r.demande, r.texte]; };
const moi = (content, x) => ({ type: 'user', message: { content }, ...x }), dit = (...l) => ({ type: 'assistant', message: { content: l.map(b => typeof b === 'string' ? { type: 'text', text: b } : b) } }), outil = (id, name = 'Bash', input = {}) => ({ type: 'tool_use', id, name, input }), rendu = id => moi([{ type: 'tool_result', tool_use_id: id, content: 'ok' }]);

test('Claude : la dernière demande et la réponse entière', () => {
  const long = 'Fini.\n\n' + 'x'.repeat(5000);
  assert.deepEqual(lire([moi('Avant'), dit('Vieux'), moi('Fais le menu'), dit('Je regarde.', outil('a')), rendu('a'), dit(long)]), ['Fais le menu', long]);
  assert.deepEqual(lire([moi('Va'), dit('Un'), dit('Deux')]), ['Va', 'Un\n\nDeux'], 'coupée en deux');
  assert.deepEqual(lire([moi('Va'), dit('Fini'), moi('<task-notification>x</task-notification>', { origin: { kind: 'task-notification' } }), moi('rappel', { isMeta: true }), moi('[Request interrupted by user]')]), ['Va', 'Fini']);
  assert.deepEqual(lire([moi('Va'), dit('Fini'), moi('Et ça ?')]), ['Et ça ?', ''], 'pas encore de réponse');
  assert.deepEqual(lire([moi('<system-reminder>secret</system-reminder>\n<pasted_content id="1">Collé</pasted_content>'), dit('Oui')]), ['Collé', 'Oui']);
  assert.deepEqual(lire([moi('<command-message>revue</command-message>\n<command-name>/revue</command-name>\n<command-args>vite</command-args>'), 'ligne abîmée', dit('Oui')]), ['/revue vite', 'Oui']);
});
test('un message de l’app seule ne remplace pas la demande', () => {
  assert.deepEqual(lire([moi('Pousse-les'), dit('Fait.'), moi('<system-reminder>\nLa session a fini.\n</system-reminder>'), dit('Tout est prêt.')]), ['Pousse-les', 'Tout est prêt.']);
  assert.deepEqual(lire([moi('Avant'), dit('Oui'), moi([{ type: 'image' }]), dit('Je vois.')]), ['Une image', 'Je vois.']);
});
test('une question posée par un outil se lit avec ses choix, jusqu’à la réponse', () => {
  const q = outil('q', 'AskUserQuestion', { questions: [{ question: 'Quelle version ?', options: [{ label: 'A', description: 'sobre' }, { label: 'B' }] }] });
  assert.deepEqual(lire([moi('Va'), dit('Deux pistes.', q)]), ['Va', 'Deux pistes.\n\n**Quelle version ?**\n- A : sobre\n- B']);
  assert.deepEqual(lire([moi('Va'), dit(q), rendu('q'), dit('Merci')]), ['Va', 'Merci']); assert.deepEqual(lire([moi('Va'), dit(outil('p', 'ExitPlanMode', { plan: '# Plan' }))]), ['Va', '# Plan']);
});
test('Codex et Antigravity', () => {
  const m = (role, text) => ({ type: 'response_item', payload: { type: 'message', role, content: [{ text }] } });
  assert.deepEqual(lire([m('user', 'Fais-le'), m('user', '# AGENTS.md instructions'), m('user', '<environment_context>x</environment_context>'), m('assistant', 'Je lis.'), m('assistant', 'Fait.')], 'codex'), ['Fais-le', 'Fait.']);
  assert.deepEqual(lire([m('user', 'Va'), { payload: { type: 'function_call', name: 'request_user_input', call_id: 'c', arguments: '{"questions":[{"question":"On y va ?"}]}' } }], 'codex'), ['Va', '**On y va ?**']);
  assert.deepEqual(lire([{ type: 'USER_INPUT', content: '<USER_REQUEST>\nUn menu\n</USER_REQUEST>' }, { type: 'PLANNER_RESPONSE', content: 'Voilà.' }], 'antigravity'), ['Un menu', 'Voilà.']);
});
test('un long journal est remonté jusqu’à la demande ; sans journal, rien', () => {
  const gros = Array.from({ length: 30 }, (_, i) => [dit(outil('g' + i)), moi([{ type: 'tool_result', tool_use_id: 'g' + i, content: 'z'.repeat(50_000) }])]).flat();
  assert.deepEqual(lire([moi('Loin'), ...gros, dit('Fini')]), ['Loin', 'Fini']); assert.equal(derniereReponse(path.join(D, 'absent'), 'claude'), null);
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
