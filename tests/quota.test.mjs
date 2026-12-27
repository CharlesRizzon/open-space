// Ce qu'il reste des quotas de Claude et de Codex, et si le rythme tient jusqu'à la remise à zéro.
import test from 'node:test';
import assert from 'node:assert/strict';
import { quotaClaude, quotaCodex, quotas } from '../quota.mjs';

const H = 3600_000, J = 24 * H, now = Date.parse('2026-12-27T08:00:00Z'), un = (reste, fin, minutes = 10080, t = now) => quotas({ codex: { t, f: [{ nom: '', minutes, reste, fin }] } }, now)[0];

test('la réponse de Claude donne la session, la semaine et les limites par modèle', () => {
  const fin = '2026-12-28T06:00:00+00:00', q = quotaClaude({ rate_limits: { limits: [{ kind: 'session', group: 'session', percent: 12, resets_at: fin }, { kind: 'weekly_all', group: 'weekly', percent: 54, resets_at: fin, scope: null }, { kind: 'weekly_scoped', group: 'weekly', percent: 16, resets_at: fin, scope: { model: { display_name: 'Fable' } } }, { kind: 'weekly_all', group: 'weekly', percent: 3, resets_at: null }] } }, now);
  assert.deepEqual(q.f.map(x => [x.nom, x.minutes, x.reste]), [['', 300, 88], ['', 10080, 46], ['Fable', 10080, 84]]);
  assert.equal(quotaClaude({ rate_limits: null }, now), null); assert.equal(quotaClaude(undefined, now), null);
});
test('Codex : ses fenêtres, sans les quotas des autres produits', () => {
  assert.deepEqual(quotaCodex({ limit_id: 'codex', primary: { used_percent: 5, window_minutes: 10080, resets_at: 1798931439 }, secondary: null }, now), { t: now, f: [{ nom: '', minutes: 10080, reste: 95, fin: 1798931439000 }] });
  assert.equal(quotaCodex({ limit_id: 'autre', primary: { used_percent: 5, resets_at: 1 } }, now), null);
});
test("l'alerte dépend du rythme, pas seulement de ce qu'il reste", () => {
  const vite = un(30, now + 3.5 * J); assert.equal(vite.temps, 50); assert.equal(vite.niveau, 'moyen'); assert.equal(vite.vide, now + 1.5 * J); // 70 % en 3,5 jours : 30 % de plus en 1,5 jour
  const tient = un(30, now + J); assert.equal(tient.vide, 0); assert.equal(tient.niveau, '');
  assert.equal(un(10, now + 3 * J).niveau, 'bas'); assert.equal(un(10, now + H).niveau, 'moyen'); assert.equal(un(0, now + H).niveau, 'bas');
  assert.equal(un(80, now + 6.2 * J).vide, 0, 'pas de prévision tant que plus de la moitié reste');
});
test('un quota reparti à zéro est plein, et un relevé trop vieux disparaît', () => {
  const r = un(3, now - H, 300, now - 2 * H); assert.equal(r.reste, 100); assert.equal(r.fin, 0); assert.equal(r.niveau, '');
  assert.equal(un(3, now - 31 * J), undefined); assert.deepEqual(quotas({ claude: null, codex: { t: 1 } }, now), []);
});
