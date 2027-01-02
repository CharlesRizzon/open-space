// Pilote une vraie page, sans dépendance : dans Edge, livré avec Windows, ou dans la fenêtre de l'app (même moteur d'affichage).
// Tout ce qui casse dans la page est retenu dans « erreurs » : exception, fichier introuvable, demande refusée.
import assert from 'node:assert/strict'; import fs from 'node:fs'; import path from 'node:path'; import { execFileSync, spawn } from 'node:child_process'; import { setTimeout as dormir } from 'node:timers/promises';

export async function attendre(f, quoi, ms = 15_000) { const fin = Date.now() + ms; for (;;) { const r = await f(); if (r) return r; if (Date.now() > fin) throw new Error(`Rien après ${ms / 1000} s : ${quoi}`); await dormir(50); } }

const EDGE = [process.env['ProgramFiles(x86)'], process.env.ProgramFiles].filter(Boolean).map(d => path.join(d, 'Microsoft', 'Edge', 'Application', 'msedge.exe')).find(f => fs.existsSync(f));
export const ANIMEE = [{ name: 'prefers-reduced-motion', value: 'no-preference' }];
/** Edge, sans fenêtre, avec un profil jetable dans « dossier ». */
export async function ouvrirEdge(dossier) {
  if (!EDGE) throw new Error("Edge est introuvable : la page ne peut pas être essayée.");
  const edge = spawn(EDGE, ['--headless=new', '--mute-audio', '--remote-debugging-port=0', `--user-data-dir=${dossier}`, '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--disable-sync', '--disable-background-networking', '--disable-component-update', '--window-size=1500,860', 'about:blank'], { stdio: 'ignore' });
  const page = await rejoindre(dossier); await page.envoyer('Emulation.setEmulatedMedia', { features: ANIMEE }); // Windows Server coupe les animations : la page se jouerait autrement qu'ici
  return { ...page, fermer: async () => {
    // Edge peut relancer son processus au démarrage. Fermer la page connectée même si le premier processus est déjà sorti.
    const fini = edge.exitCode !== null || edge.signalCode !== null ? Promise.resolve() : new Promise(r => edge.once('exit', r));
    await page.envoyer('Browser.close').catch(() => {});
    // Le délai de secours ne doit pas retenir Node cinq secondes si Edge a déjà quitté.
    await Promise.race([fini, dormir(5000, undefined, { ref: false })]);
    if (edge.exitCode === null) try { execFileSync('taskkill.exe', ['/PID', String(edge.pid), '/T', '/F'], { stdio: 'ignore' }); } catch { /* fermé entre-temps */ } // avec ses programmes, qui garderaient son dossier
  } };
}
/** La page d'un navigateur déjà lancé avec « --remote-debugging-port=0 », qui écrit son port dans son dossier. */
export async function rejoindre(dossier, ms = 30_000) {
  const cible = await attendre(async () => { try { const port = fs.readFileSync(path.join(dossier, 'DevToolsActivePort'), 'utf8').split('\n')[0]; return (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find(x => x.type === 'page'); } catch { return null; } }, 'le navigateur ne démarre pas', ms);
  const ws = new WebSocket(cible.webSocketDebuggerUrl), attentes = new Map(), erreurs = []; let n = 0;
  await new Promise((oui, non) => { ws.onopen = oui; ws.onerror = () => non(new Error('le navigateur ne répond pas')); });
  ws.onclose = () => { for (const [, non] of attentes.values()) non(new Error("le navigateur s'est fermé")); attentes.clear(); };
  ws.onmessage = ({ data }) => {
    const m = JSON.parse(data), p = m.params; if (m.id) { const [oui, non] = attentes.get(m.id) || []; attentes.delete(m.id); return m.error ? non?.(new Error(m.error.message)) : oui?.(m.result); }
    if (m.method === 'Runtime.exceptionThrown') erreurs.push(p.exceptionDetails.exception?.description || p.exceptionDetails.text);
    if (m.method === 'Runtime.consoleAPICalled' && p.type === 'error') erreurs.push('console : ' + p.args.map(a => a.value ?? a.description).join(' '));
    if (m.method === 'Network.responseReceived' && p.response.status >= 400) erreurs.push(`${p.response.status} : ${p.response.url}`);
  };
  const envoyer = (method, params = {}) => new Promise((oui, non) => {
    const id = ++n, fige = setTimeout(() => { attentes.delete(id); non(new Error(`la page est figée : aucune réponse à ${method} en 20 s`)); }, 20_000), finir = f => v => { clearTimeout(fige); f(v); };
    attentes.set(id, [finir(oui), finir(non)]); ws.send(JSON.stringify({ id, method, params }));
  });
  await envoyer('Runtime.enable'); await envoyer('Network.enable'); await envoyer('Page.enable');
  const evaluer = async expression => { const r = await envoyer('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, userGesture: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text); return r.result.value; };
  // Un clic de souris, comme toi : il échoue si le bouton est absent, caché, hors de l'écran ou recouvert.
  const cliquer = async sel => {
    let vu; try { await attendre(async () => { vu = await evaluer(`(() => { const b = document.querySelector(${JSON.stringify(sel)}); if (!b) return { non: 'absent' }; b.scrollIntoView({ block: 'nearest' }); const r = b.getBoundingClientRect(), x = r.x + r.width / 2, y = r.y + r.height / 2; if (!r.width || !r.height || !b.checkVisibility({ visibilityProperty: true })) return { non: 'caché' }; if (b.disabled) return { non: 'désactivé' }; const d = document.elementFromPoint(x, y); return b.contains(d) ? { x, y } : { non: d ? 'recouvert par ' + (d.id || d.className || d.tagName) : "hors de l'écran", x, y }; })()`); if (vu.non && vu.x) await envoyer('Input.dispatchMouseEvent', { type: 'mouseMoved', x: vu.x, y: vu.y }); return !vu.non; }, sel, 5000); } catch (e) { throw new Error(`${sel} ne se clique pas : ${vu?.non || e.message}`); }
    for (const type of ['mousePressed', 'mouseReleased']) await envoyer('Input.dispatchMouseEvent', { type, x: vu.x, y: vu.y, button: 'left', clickCount: 1 });
  };
  const touche = async (key, code, modifiers = 0) => { for (const type of ['rawKeyDown', 'keyUp']) await envoyer('Input.dispatchKeyEvent', { type, key, code, modifiers, windowsVirtualKeyCode: key === 'Escape' ? 27 : key.toUpperCase().charCodeAt(0) }); };
  const aller = async url => { await envoyer('Page.navigate', { url }); await attendre(() => evaluer(`location.href === ${JSON.stringify(url)} && document.readyState === 'complete'`).catch(() => false), url); };
  const sain = ou => { assert.deepEqual(erreurs, [], ou); };
  return { envoyer, evaluer, cliquer, touche, aller, sain, erreurs, voir: (expression, quoi, ms) => attendre(() => evaluer(expression), quoi, ms), quitter: () => ws.close() };
}
