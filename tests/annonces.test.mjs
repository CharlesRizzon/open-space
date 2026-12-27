// node --test tests/   (les phrases imitent de vrais messages, sans en recopier)
import test from 'node:test';
import assert from 'node:assert/strict';
import { extrait, annonceur, phrase, RAPPEL, GROUPE, CALME, ECART } from '../annonces.mjs';

const T = 1_800_000_000_000, q = (id, type = 'question', x = {}) => ({ id, t: T, type, texte: id, geste: '', ...x });
const lance = () => { const a = annonceur(); a([], { now: T - 1000 }); return (l, dt, o) => a(l, { now: T + dt, ...o }); }; // l'app est déjà ouverte
const ids = m => m?.taches.map(x => x.id);

test('reconnaît une question, une fin et une panne', () => {
  for (const x of ['Les tests passent.\n\nJe publie la version ?', "C'est installé.\n\nDis-moi si la vitesse te convient.", 'Le plan est prêt.\n\nJ’attends ton accord avant de supprimer.', 'Reste une étape.\n\nIl reste ton essai en jeu.', 'La PR est verte.\n\nJe ne fusionne pas sans ton feu vert.', 'Tout est prêt.\n\nSans ton accord ce soir, la mise en ligne attendra lundi.']) assert.equal(extrait(x).question, true, x);
  for (const x of ['Les tests passent. Deux fichiers modifiés.', "C'est corrigé.\n\nSi ça ne te plaît pas, dis-moi.", 'Le menu demande « Continuer ? » avant de quitter.', "C'est transmis.\n\nJe lui ai rappelé de ne rien installer ni publier sans ton accord.", "C'est corrigé.\n\nAucun commit sans ton accord.", "C'est corrigé.\n\nJe n'ai rien téléchargé sans ton accord."]) assert.equal(extrait(x).question, false, x);
  assert.equal(extrait('API Error: 500').panne, true);
  assert.deepEqual(extrait('Failed to authenticate: OAuth session expired.', true), { question: true, panne: true, texte: 'Failed to authenticate: OAuth session expired.' }); // signalée par Claude, quelle que soit la phrase
});
test('une question part après le délai de calme, avec le son, une seule fois', () => {
  const a = lance(), l = [q('a')]; assert.equal(a(l, 0), null); assert.equal(a(l, CALME - 1), null);
  const m = a(l, CALME); assert.deepEqual([m.sorte, m.son, ids(m)], ['urgent', true, ['a']]); assert.equal(a(l, CALME + 60_000), null);
});
test("un agent reparti aussitôt n'est pas annoncé", () => { const a = lance(); a([q('a')], 0); a([], 3000); assert.equal(a([], CALME), null); });
test('les fins se groupent et se taisent quand des agents travaillent', () => {
  const a = lance(), o = { occupe: true }, l = [q('a', 'fini')]; a(l, 0, o); assert.equal(a(l, CALME, o), null);
  l.push(q('b', 'fini')); a(l, 60_000, o); assert.equal(a(l, 70_000, o), null);
  const m = a(l, CALME + GROUPE, o); assert.deepEqual([m.sorte, m.son, ids(m)], ['fini', false, ['a', 'b']]); assert.equal(a(l, 10 * 60_000, o), null);
});
test('la fin du dernier agent part tout de suite, avec le son', () => { const a = lance(), l = [q('a', 'fini')]; a(l, 0); const m = a(l, CALME); assert.deepEqual([m.sorte, m.son], ['fini', true]); });
test("une question n'attend pas les fins, qui suivent sans la recouvrir", () => {
  const a = lance(), l = [q('a', 'fini'), q('b')]; a(l, 0); assert.deepEqual(ids(a(l, CALME)), ['b']); assert.equal(a(l, CALME + 5000), null); assert.deepEqual(ids(a(l, CALME + ECART)), ['a']);
});
test('une fin rangée ou reprise entre-temps est oubliée', () => {
  const o = { occupe: true }, a = lance(), l = [q('a', 'fini'), q('b', 'fini')]; a(l, 0, o); a(l, CALME, o); assert.equal(a([{ ...l[0], geste: 'vu' }], CALME + GROUPE, o), null);
});
test('un seul rappel au bout de 30 minutes', () => {
  const a = lance(), l = [q('a')]; a(l, 0); a(l, CALME); assert.equal(a(l, RAPPEL), null); const m = a(l, CALME + RAPPEL); assert.equal(m.sorte, 'rappel'); assert.equal(phrase(m.taches[0], 'rappel', T + RAPPEL), "T'attend depuis 30 min : a"); assert.equal(a(l, 3 * RAPPEL), null);
});
test("pas de rappel pendant l'absence : il part au retour, groupé", () => {
  const a = lance(), l = [q('a'), q('b')]; a(l, 0); a(l, CALME); assert.equal(a(l, 5 * RAPPEL, { absent: true }), null); assert.deepEqual(ids(a(l, 5 * RAPPEL + 5000)), ['a', 'b']);
});
test('ni rappel pour une fin, ni pour ce qui est mis de côté', () => {
  const a = lance(), l = [q('a', 'fini'), q('b')]; a(l, 0); a(l, CALME); a(l, CALME + ECART); assert.equal(a([l[0], { ...l[1], geste: 'tard' }], 3 * RAPPEL), null);
});
test('« Plus tard » revient à son heure, une fois', () => {
  const a = lance(), l = [q('a')]; a(l, 0); a(l, CALME); a([{ ...l[0], geste: 'tard' }], 60_000); const m = a([{ ...l[0], revenu: true }], 3_600_000); assert.equal(m.sorte, 'rappel'); assert.match(phrase(m.taches[0], m.sorte, T), /mis de côté/); assert.equal(a(l, 9_000_000), null);
});
test("au lancement, rien n'est annoncé, sauf une question mise de côté dont l'heure est passée", () => {
  const a = annonceur(), l = [q('a'), q('b', 'fini'), q('c', 'question', { revenu: true })]; assert.deepEqual(ids(a(l, { now: T + 5 * RAPPEL })), ['c']); assert.equal(a([l[0], l[1], q('c')], { now: T + 6 * RAPPEL }), null);
});
