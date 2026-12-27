// Le journal de la semaine : par projet, le temps des agents, tes demandes et les pannes. Tout vient de l'index de recherche, les journaux pèsent trop lourd.
import { extrait } from './annonces.mjs';

const TROU = 60 * 60_000; // un agent muet plus d'une heure : on ne compte que la première, le PC dormait peut-être
export function bornes(decalage, now = Date.now()) { // du lundi au lundi suivant ; decalage : 0 cette semaine, -1 la précédente
  const d = new Date(now); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - (d.getDay() + 6) % 7 + 7 * decalage); const de = d.getTime(); d.setDate(d.getDate() + 7); return { de, a: d.getTime() };
}
// messages : { id, qui, t, texte }, du plus ancien au plus récent dans chaque conversation.
// Le temps d'un agent va de ton message à sa dernière réponse. L'attente entre sa réponse et ton message suivant ne compte pas.
// jours : ce temps du lundi au dimanche, rangé au jour de la réponse.
export function resumer(messages) {
  const m = new Map();
  for (const x of messages) {
    if (!x.t) continue; let c = m.get(x.id); if (!c) m.set(x.id, c = { id: x.id, demandes: 0, temps: 0, jours: Array(7).fill(0), pannes: 0, t: 0, avant: 0 });
    if (x.qui === 'toi') c.demandes++; else { if (c.avant) { const d = Math.min(TROU, Math.max(0, x.t - c.avant)); c.temps += d; c.jours[(new Date(x.t).getDay() + 6) % 7] += d; } if (extrait(x.texte).panne) c.pannes++; }
    c.avant = c.t = x.t;
  }
  return [...m.values()].map(({ avant, ...c }) => c);
}
export function parProjet(conversations) {
  const m = new Map();
  for (const c of conversations) { const p = m.get(c.projet) || { nom: c.projet, temps: 0, jours: Array(7).fill(0), demandes: 0, pannes: 0, conversations: [], commits: [] }; m.set(c.projet, p); for (const k of ['temps', 'demandes', 'pannes']) p[k] += c[k]; c.jours.forEach((v, i) => { p.jours[i] += v; }); p.conversations.push(c); }
  for (const p of m.values()) p.conversations.sort((x, y) => y.temps - x.temps);
  return [...m.values()].sort((x, y) => y.temps - x.temps);
}
