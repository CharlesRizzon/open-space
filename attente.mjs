// Ce qu'un agent Claude attend après avoir rendu la main : une commande laissée en arrière-plan, une surveillance, un réveil programmé.
// Claude note le départ et la fin de chacun dans son journal, et reprend tout seul à la fin : d'ici là, sa tâche n'est pas finie.
const MIN = 60_000;
export const LIMITE = 6 * 60 * MIN; // au-delà, on ne l'attend plus : mieux vaut annoncer une fin trop tôt que jamais
const REPRISE = 15_000;             // le temps qu'il reprenne la main, une fois le travail fini
const net = s => String(s ?? '').replace(/\s+/g, ' ').trim();

// Un serveur laissé allumé ne finit jamais : l'agent ne l'attend pas. Une attente annoncée comme telle passe avant (« Wait for the server »).
const GUETTE = /^(?:keep |continue (?:à|de |d['’]))?(?:wait|watch|await|attend|surveill|guett|poll)/i, SUIVI = /\bgh (?:run watch|pr checks)\b.*--watch|\bgh run watch\b/;
const SERVEUR = /\b(?:npm|pnpm|yarn|bun)(?: run)? (?:dev|start|serve|preview)\b|\b(?:next|vite|nuxt|astro|wrangler|expo)(?:\.cmd)? (?:dev|start|serve|preview)\b|\b(?:vite|nodemon|uvicorn|gunicorn|hypercorn|livekit-server|litellm|ngrok|cloudflared|http-server|json-server|live-server|webpack-dev-server|storybook)\b|\bhttp\.server\b|\b(?:runserver|flask run|rails s|php -S|docker compose up|kubectl port-forward|ssh -[LNR])\b|\b(?:PORT|_PORT)=\d+|--port[ =]\d+|\b(?:serveur|server)\.(?:mjs|cjs|js|ts|py)\b|\bdist[\\/]main\b|\.worker (?:start|dev)\b|--watch(?:All)?\b(?!=false)/i;
const NOMME = /\b(?:serveurs?|servers?|proxy|tunnel|workers?|localhost|dev server|port \d{4,5}|(?:sur|on|:)\s?\d{4,5})\b/i, LANCE = /^(?:(?:re)?(?:start|launch|lanc|serv|open|ouvr|boot)|démarr|redémarr|retry|run\b.*\bport\b|allum)/i;
export const serveur = (commande, quoi = '') => !GUETTE.test(net(quoi)) && !SUIVI.test(commande) && (SERVEUR.test(commande) || LANCE.test(net(quoi)) && NOMME.test(quoi));

// Au premier plan, l'agent garde la main mais ne fait rien d'autre qu'attendre : « Wait for the build », « sleep 300 ».
export const patiente = (commande, quoi = '') => /^(?:keep |continue (?:à|de |d['’]))?(?:wait|await|attend)/i.test(net(quoi)) || SUIVI.test(commande) || [...String(commande).matchAll(/\b(?:start-sleep(?: -s\w*)?|sleep) (\d+)\b/gi)].some(m => +m[1] >= 60);

// f : { appels : id d'appel -> ce qu'il lance, travaux : id -> { t, fin, quoi, finie } }
const texteDe = c => typeof c === 'string' ? c : Array.isArray(c) ? c.filter(b => b?.type === 'text').map(b => b.text).join('\n') : '';
export function suivreAttente(f, e, t) {
  f ||= { appels: new Map(), travaux: new Map() }; const c = e.message?.content;
  if (e.type === 'assistant') {
    for (const [id, x] of f.travaux) if (x.finie) f.travaux.delete(id); // il a repris
    for (const b of Array.isArray(c) ? c : []) if (b.type === 'tool_use') {
      const i = b.input || {}; if (/^(Bash|PowerShell|Monitor)$/.test(b.name)) f.appels.set(b.id, { quoi: net(i.description), serveur: b.name !== 'Monitor' && (i.demeure === true || serveur(String(i.command || ''), i.description)) }); // demeure : Antigravity dit lui-même que c'est fait pour rester ouvert
      else if (b.name === 'ScheduleWakeup') { f.travaux.delete('reveil'); if (!i.stop && i.delaySeconds) f.travaux.set('reveil', { t, fin: t + Math.min(3600, Math.max(60, i.delaySeconds)) * 1000 + MIN, quoi: net(i.reason), reveil: true }); }
      else if (b.name === 'CronCreate') f.appels.set(b.id, { quoi: '', reveil: true });
    }
    return f;
  }
  const annonce = e.type === 'queue-operation' ? e.content : e.type === 'attachment' ? texteDe(e.attachment?.prompt) : e.type === 'user' ? texteDe(c) : '';
  if (typeof annonce === 'string' && annonce.includes('<task-notification>')) for (const n of annonce.split('<task-notification>').slice(1)) {
    const x = /<status>\w+/.test(n) && f.travaux.get(n.match(/<task-id>([^<]+)/)?.[1]); if (x) x.finie ||= t; // sans statut : une simple nouvelle d'une surveillance
  }
  if (e.type !== 'user') return f;
  if (!e.isMeta && annonce) f.travaux.delete('reveil'); // réveillé, ou relancé par l'utilisateur
  const r = e.toolUseResult; for (const b of Array.isArray(c) ? c : []) if (b.type === 'tool_result') {
    const a = f.appels.get(b.tool_use_id); f.appels.delete(b.tool_use_id); if (!r || typeof r !== 'object') continue;
    if (r.task_type && r.task_id) f.travaux.delete(r.task_id); // arrêté par l'agent
    else if (r.backgroundTaskId) { if (!a?.serveur) f.travaux.set(r.backgroundTaskId, { t, fin: t + LIMITE, quoi: a?.quoi || '' }); }
    else if (a && r.taskId && 'timeoutMs' in r) f.travaux.set(r.taskId, { t, fin: t + (r.persistent ? LIMITE : Math.min(LIMITE, (r.timeoutMs || LIMITE) + MIN)), quoi: a.quoi });
    else if (a?.reveil && r.nextFireAt && !r.recurring) f.travaux.set('cron ' + r.id, { t, fin: r.nextFireAt + MIN, quoi: '', reveil: true });
  }
  return f;
}
// Le travail attendu, le dernier lancé d'abord, ou null. depuis : le départ de sa session ; ce qu'elle avait lancé avant est mort avec la précédente.
export function attendu(f, now, depuis = 0) {
  let r = null; for (const x of f?.travaux.values() || []) if (x.t >= depuis && now < (x.finie ? x.finie + REPRISE : x.fin) && (!r || x.t >= r.t)) r = x; return r;
}
