// Quoi annoncer, quand, et avec quel bruit. Sans horloge ni disque : tout arrive en paramètre, pour pouvoir l'essayer.
const MIN = 60_000;
export const court = (s, n = 90) => { s = String(s ?? '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1) + '…' : s; };

// ---------- Ce que dit un message ----------
// Un message attend-il quelque chose de l'utilisateur ? On regarde ses deux derniers paragraphes, phrase par phrase.
const ATTENTE = /j['’]attends\b|\battend(?:ent)? (?:(?:toujours|encore|maintenant) )?(?:ton|ta|tes|que tu)\b|\bdis[- ]moi\b|(?<!\p{L})à toi de\b|\btu dois\b|\bil reste (?:donc )?(?:ton|ta) (?:essai|test|réponse|avis|accord|validation)|\b(?:avant|sur|avec|donnes?|jusqu['’]à|besoin de|il me faut|il me manque|en attente de|donne-moi|donner|demande) (?:ton|ta) (?:avis|accord|feu vert|réponse|décision|choix|validation|signal|retour|go|oui)\b|\b(?:ton|ta) (?:avis|accord|feu vert|réponse|décision|choix|validation)\b[^.]*\b(?:reste|manque|attend)|\bj['’]ai besoin (?:de toi|que tu)|\b(?:reste|restent) à (?:valider|confirmer|choisir) (?:avec|par) toi|^(?:choisis|confirme|valide|réponds)\b|\blet me know (?:which|if you want me|how|what)|\bwaiting (?:for|on) (?:you|your)|\bneeds? your (?:approval|decision|input|review)/iu;
// « Sans ton accord » est le plus souvent une règle ou un rappel : « rien n'est installé sans ton accord ». Il n'attend quelque chose qu'en tête de phrase, ou dans « je ne publie pas sans ton accord ».
const SANS = /^sans (?:ton|ta) |^(?!.*\bai\b).*\bje n(?:e |['’]).*\bsans (?:ton|ta) (?:avis|accord|feu vert|réponse|décision|choix|validation|signal|go|oui)\b/iu;
const FACULTATIF = /^(?:si|s['’]ils?|quand|dès que|lorsque|if|when)\b/i; // « Si ça te plaît, dis-le-moi » n'oblige à rien
const PANNE = /^(?:API Error|You['’]ve (?:hit|reached) your|Claude (?:AI )?usage limit|Prompt is too long|Credit balance|Invalid API key|Please run \/login)/i;
export function extrait(texte, panne = false) { // ce qu'il attend de toi ; sinon le premier paragraphe, là où se trouve le résultat
  const net = String(texte || '').replace(/```[\s\S]*?(```|$)/g, '').split(/\n\s*\n/).map(p => p.replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/^\s*(#+|[-*>]|\d+\.)\s+/gm, '').replace(/[*`]|__/g, '').trim()).filter(p => p && !p.startsWith('|') && !p.startsWith('::') && !p.startsWith('<'));
  const fin = net.at(-1) || ''; if (panne) return { question: true, panne: true, texte: court(net[0] || 'Claude a renvoyé une erreur.', 220) }; if (/\?\s*$/.test(fin)) return { question: true, texte: court(fin, 220) };
  if (PANNE.test(net[0] || '')) return { question: true, panne: true, texte: court(net[0], 220) };
  for (const p of net.slice(-2).reverse()) for (const s of p.split(/\n|(?<=[.!?…])\s+(?![\s»”])/)) { const nu = s.replace(/«[^»]*»|"[^"]*"|“[^”]*”/g, '').trim(); if (/\?$/.test(nu) || (ATTENTE.test(nu) || SANS.test(nu)) && !FACULTATIF.test(nu)) return { question: true, texte: court(s.trim(), 220) }; }
  return { question: false, texte: court(net[0] || '', 220) };
}
// Un travail tourne encore : « j'attends la fin des tests » parle de lui, pas de l'utilisateur.
export const demandeEnAttendant = (texte, panne) => extrait(String(texte || '').replace(/\bj['’]attends\b(?! (?:(?:toujours|encore|maintenant|juste|donc) )?(?:ton|ta|tes|que tu)\b)/gi, 'je patiente'), panne).question;

// ---------- Annonces ----------
// Une question ou une panne part tout de suite, avec le son. Une fin attend les autres quand des agents travaillent encore, et arrive sans bruit ;
// quand plus personne ne travaille, elle part tout de suite et sonne : c'est à l'utilisateur de relancer.
export const CALME = 6000;        // certains agents repartent tout seuls
export const GROUPE = 2 * MIN;    // le temps laissé aux autres fins pour se joindre à la première
export const RAPPEL = 30 * MIN;   // un seul rappel par question, jamais pendant une absence
export const ECART = 15_000;      // deux notifications de suite se recouvriraient ; seule une urgence passe devant
export function annonceur() {
  let vues = null, dernier = -Infinity; const fins = new Map(); // vues : id + heure -> { vu, dit, rappele } ; fins : pas encore annoncées -> depuis quand
  return (liste, { now, occupe = false, absent = false }) => { // renvoie { sorte, son, taches }, ou null
    const premier = !vues; vues ??= new Map(); const cles = new Set(), urgent = [], rappels = [], pretes = [];
    for (const q of liste) {
      const cle = q.id + '@' + q.t, fini = q.type === 'fini' && q.relais !== 'pret'; cles.add(cle);
      if (q.type === 'fini' && q.enCours) { fins.delete(cle); vues.delete(cle); continue; } // rien n'est fini tant que ses sous-conversations travaillent
      if (q.geste) { fins.delete(cle); vues.set(cle, { dit: now, rappele: true }); continue; }
      let v = vues.get(cle); if (!v) vues.set(cle, v = premier || q.type === 'fini' && q.parent ? { dit: q.t, rappele: now - q.t >= RAPPEL } : { vu: now, dit: 0, rappele: false }); // au lancement, la liste suffit
      if (q.revenu) { if (!absent) rappels.push([q, v]); }
      else if (!v.dit) { if (now - v.vu < CALME) continue; if (!fini) { v.dit = now; urgent.push(q); } else { if (!fins.has(cle)) fins.set(cle, now); pretes.push([q, v, cle]); } }
      else if (q.type === 'question' && !v.rappele && !absent && now - v.dit >= RAPPEL) rappels.push([q, v]);
    }
    for (const m of [vues, fins]) for (const c of m.keys()) if (!cles.has(c)) m.delete(c);
    const envoi = (sorte, son, taches) => { dernier = now; return { sorte, son, taches }; };
    if (urgent.length) return envoi('urgent', true, urgent);
    if (now - dernier < ECART) return null;
    if (rappels.length) { for (const [, v] of rappels) { v.dit ||= now; v.rappele = true; } return envoi('rappel', true, rappels.map(([q]) => q)); }
    if (!pretes.length || occupe && now - Math.min(...fins.values()) < GROUPE) return null;
    for (const [, v, c] of pretes) { v.dit = now; fins.delete(c); } return envoi('fini', !occupe, pretes.map(([q]) => q));
  };
}
const depuis = ms => { const m = Math.max(1, Math.round(ms / MIN)); return m < 60 ? `${m} min` : m < 1440 ? `${Math.floor(m / 60)} h` : `${Math.floor(m / 1440)} j`; };
export const TITRES = { urgent: n => `${n} tâches à traiter`, rappel: n => `${n} tâches t'attendent toujours`, fini: n => `${n} tâches finies` };
export function phrase(q, sorte, now) {
  if (q.relais === 'pret') return 'Le résumé est prêt. Ouvre Open Space pour continuer dans une conversation neuve.';
  if (q.revenu) return `Tu l'avais mis de côté : ${q.texte}`;
  if (sorte === 'rappel') return `T'attend depuis ${depuis(now - q.t)} : ${q.texte}`;
  return q.coupe ? q.texte : `${q.panne ? 'En panne' : q.type === 'question' ? 'Te demande' : "C'est fait"} : ${q.texte}`;
}
