// Un faux agent pour vivant.rs : il parle comme claude -p et codex app-server. Repris des essais du moteur en JavaScript.
import fs from 'node:fs'; import path from 'node:path'; import readline from 'node:readline'; import { spawn } from 'node:child_process';
const [equipe, ...args] = process.argv.slice(2), D = path.dirname(process.env.CLAUDE_CONFIG_DIR), dire = o => console.log(JSON.stringify(o)), noter = o => fs.appendFileSync(path.join(D, 'recu.jsonl'), JSON.stringify({ equipe, args, cwd: process.cwd(), ...o }) + '\n');
const lignes = readline.createInterface({ input: process.stdin }); lignes.on('close', () => { if (!fs.existsSync(path.join(D, 'sourd'))) process.exit(0); });
if (equipe === 'claude') {
  const finir = text => { dire({ type: 'assistant', message: { content: [{ type: 'text', text }] } }); dire({ type: 'result', subtype: 'success', result: text }); };
  lignes.on('line', l => { const m = JSON.parse(l);
    if (m.type === 'user') { const t = m.message.content; if (t === 'panne') { console.error('Error: quota épuisé'); process.exit(1); } if (t === 'limite') { dire({ type: 'result', subtype: 'error_during_execution', errors: ['No conversation', 'found'] }); return; }
      const fils = t === 'long' ? spawn(process.execPath, ['-e', 'setInterval(() => {}, 1e6)'], { stdio: 'ignore', windowsHide: true }).pid : 0; noter({ texte: t, pid: process.pid, fils, bureau: Object.keys(process.env).filter(k => /^(BUREAU_|CLAUDECODE|PORT$)/.test(k)) });
      const flux = event => dire({ type: 'stream_event', parent_tool_use_id: null, event });
      if (t.startsWith('écris')) { flux({ type: 'content_block_start' }); for (const text of ['Je ', 'com']) flux({ type: 'content_block_delta', delta: { type: 'text_delta', text } }); const i = setInterval(() => { if (fs.existsSync(path.join(D, 'lu'))) { clearInterval(i); dire({ type: 'assistant', message: { content: [] } }); } }, 50); return; } // la suite viendra d'un autre message
      if (t === 'lance') dire({ type: 'control_request', request_id: 'r1', request: { subtype: 'can_use_tool', tool_name: 'Bash', input: { command: 'npm test' } } }); else if (t !== 'long') finir('Reçu : ' + t + '.'); }
    else if (m.type === 'control_request') { noter(m); dire({ type: 'control_response', response: { subtype: 'success', request_id: m.request_id, response: { rate_limits: { limits: [{ kind: 'session', percent: 12, resets_at: '2030-01-01T00:00:00+00:00' }] } } } }); }
    else if (m.type === 'control_response') { noter({ accord: m.response }); finir('Fini.'); } });
} else lignes.on('line', l => { const m = JSON.parse(l); noter({ id: m.id, methode: m.method, params: m.params, resultat: m.result, erreur: m.error });
  if (m.params?.input?.[0].text === 'panne') { console.error('Error: quota épuisé'); process.exit(1); }
  if (m.method === 'thread/resume' && fs.existsSync(path.join(D, 'tenue'))) dire({ id: m.id, error: { code: -1, message: 'thread x already has an active writer' } });
  else if (m.id !== undefined && m.method) dire({ id: m.id, result: m.method === 'thread/start' ? { thread: { id: '01234567-89ab-cdef-0123-456789abcdef' } } : {} });
  const texte = m.params?.input?.[0].text, { threadId } = m.params || {}, fin = () => dire({ method: 'turn/completed', params: { threadId, turn: { id: 't1', status: 'completed' } } });
  if (m.method === 'turn/steer') return fin();
  if (m.method === 'turn/start' && texte === 'long') { dire({ method: 'turn/started', params: { threadId, turn: { id: 't1' } } }); dire({ method: 'item/started', params: { threadId, item: { type: 'agentMessage' } } }); for (const delta of ['Je ', 'com']) dire({ method: 'item/agentMessage/delta', params: { threadId, delta } }); return; }
  if (m.method === 'turn/start') { const threadId = m.params.threadId; dire({ method: 'turn/started', params: { threadId, turn: {} } }); dire({ id: 88, method: 'inconnu', params: {} }); dire({ id: 90, method: 'item/commandExecution/requestApproval', params: { threadId, itemId: 'i', command: '"C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe" -Command "npm test"' } }); }
  if (m.id === 90) dire({ method: 'turn/completed', params: { threadId: 'x1', turn: { status: 'completed' } } }); });
