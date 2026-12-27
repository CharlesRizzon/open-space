// La fiche de fin de tâche : ce que le dernier tour d'un agent a modifié, ce qu'il a testé, et ce qu'il laisse à essayer. Lecture seule.
// Règle : « réussi » demande une preuve dans le journal, le bilan écrit par l'outil de test ou un code de sortie que rien ne masque. Sinon, « inconnu ».
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { court } from './annonces.mjs';
import { traduire } from './antigravity.mjs';
import { hunksDe, resultat } from './changements.mjs';

// ---------- Commandes ----------
// Découpe une commande en morceaux, sans les textes collés dedans (heredoc), qui parlent souvent de tests sans en lancer.
function decouper(commande) {
  const s = String(commande || '').replace(/\r/g, '').replace(/<<-?\s*(['"]?)(\w+)\1([^\n]*)\n[\s\S]*?\n[ \t]*\2[ \t]*(?=\n|$|\))/g, '$3').replace(/@(['"])[ \t]*\n[\s\S]*?\n\1@/g, "''").replace(/[\\`]\n/g, ' ');
  const l = []; let debut = 0, guillemet = '', avant = '';
  const couper = (i, sep) => { l.push({ texte: s.slice(debut, i).trim(), avant, apres: sep }); avant = sep; debut = i + sep.length; };
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (guillemet) { if (c === '\\' && guillemet === '"' && /["\\$`]/.test(s[i + 1] || '')) i++; else if (c === guillemet) guillemet = ''; continue; }
    if (c === '"' || c === "'") { if (c === '"' || !/\w/.test(s[i - 1] || '')) guillemet = c; }
    else if (c === '#' && (!i || /\s/.test(s[i - 1]))) { const fin = s.indexOf('\n', i); couper(i, ''); i = debut = fin < 0 ? s.length : fin; if (fin >= 0) debut = i--; }
    else if (/^(&&|\|\|)/.test(s.slice(i, i + 2))) { couper(i, s.slice(i, i + 2)); i++; }
    else if (c === '&' && (s[i - 1] === '>' || s[i + 1] === '>' || !s.slice(debut, i).trim())) continue; // 2>&1, ou l'appel « & programme » de PowerShell
    else if (/[;\n|&]/.test(c)) couper(i, c);
  }
  couper(s.length, ''); return l.filter(x => x.texte);
}

// Ce que chaque outil écrit quand il a fini. Sans l'une de ces phrases ni code de sortie sûr, on ne conclut pas.
const SIGNES = {
  node: [/^\s*(?:ℹ|#) fail 0\b/m, /^\s*(?:ℹ|#) fail [1-9]/m],
  jest: [/^\s*Test Suites:.*\bpassed\b/m, /^\s*(?:Test Suites|Tests):.*\b[1-9]\d* failed|^\s*FAIL\s/m],
  vitest: [/^\s*Test Files\s.*\bpassed\b/m, /^\s*(?:Test Files|Tests)\s.*\b[1-9]\d* failed|^\s*Errors\s+[1-9]|^\s*FAIL\s/m],
  playwright: [/^\s*[1-9]\d* passed \(/m, /^\s*[1-9]\d* (?:failed|flaky|interrupted)\b/m],
  pytest: [/^=*\s*(?:[1-9]\d* \w+, )*[1-9]\d* passed\b.*\bin [\d.]+s/m, /\b[1-9]\d* (?:failed|errors?)\b.*\bin [\d.]+s|^(?:FAILED|ERROR) /m],
  cargo: [/^\s*test result: ok\./m, /^\s*test result: FAILED|^error(?:\[E\d+\])?:/m],
  go: [/^ok\s+\S+\s+[\d.]+s/m, /^(?:FAIL\b|--- FAIL)/m],
  dotnet: [/^\s*(?:Build succeeded|La génération a réussi|Passed!\s+-|Réussi!\s+-)/m, /^\s*(?:Build FAILED|(?:La génération|Échec de la) .*(?:échoué|génération)|Failed!\s+-|Échec!\s+-)|: error [A-Z]+\d+:/m],
  unreal: [/^\s*Result: Succeeded|TEST COMPLETE\. EXIT CODE: 0\b|BUILD SUCCESSFUL/m, /^\s*Result: Failed|TEST COMPLETE\. EXIT CODE: -?[1-9]|BUILD FAILED|Result=\{?Fail|: (?:fatal )?error (?:C|LNK)\d+:/m],
  vite: [/✓ built in/, /error during build/],
  next: [/✓ Compiled successfully[\s\S]*(?:Generating static pages|Route \()/, /Failed to compile|Build error occurred/],
  tsc: [/^Found 0 errors/m, /\berror TS\d+:|^Found [1-9]\d* errors?/m],
  eslint: [/(?!)/, /✖ \d+ problems? \([1-9]/],
  python: [/^All checks passed!|^Success: no issues/m, /^Found [1-9]\d* errors?/m],
  npm: [/(?!)/, /^npm (?:ERR!|error) /m],
  maison: [/\b[1-9]\d* (?:passed|réussis?|ok)\b,? (?:and |et )?0 (?:failed|échecs?|échoués?|ko)\b|^\s*ok [1-9]\d* failed 0\b/im, /\b[1-9]\d* (?:failed|échecs?|échoués?)\b|\bfailed [1-9]|\bTESTS? (?:FAIL|KO|ÉCHOUÉS?)/i],
};
const RELAIS_NPM = String.raw`(?:npm|pnpm|yarn|bun)(?:\s+(?:--?(?:prefix|C|filter|w|workspace)[= ]\S+|--silent|-s))*\s+(?:run\s+)?`;
const TOUS_TESTS = ['node', 'jest', 'vitest', 'playwright', 'npm'], TOUS_BUILDS = ['vite', 'next', 'tsc', 'npm'];
const OUTILS = [ // genre, ce qui le lance, où lire son bilan ; sans quatrième valeur, un code de sortie 0 suffit
  ['tests', /^node(?:\.exe)?\s+(?:\S+\s+)*?(--test)(?![-\w])/, ['node'], 'node --test'],
  ['tests', /^(vitest|jest|playwright test)\b(?!.*--(?:version|help|list))/, null], ['tests', /^(pytest|unittest)\b/, ['pytest']],
  ['tests', new RegExp(`^${RELAIS_NPM}(test[\\w:.-]*)`), TOUS_TESTS], ['tests', /^(cargo (?:test|nextest))\b/, ['cargo']], ['tests', /^(dotnet test)\b/, ['dotnet']], ['tests', /^(go test)\b/, ['go']],
  ['tests', /^(UnrealEditor(?:-Cmd)?)(?:\.exe)?\b(?=.*RunTests?)/i, ['unreal'], 'tests Unreal', true],
  ['build', new RegExp(`^${RELAIS_NPM}(build[\\w:.-]*)`), TOUS_BUILDS], ['build', /^((?:vite|next) build)\b/, ['vite', 'next']], ['build', /^(cargo build)\b/, ['cargo']], ['build', /^(dotnet (?:build|publish)|msbuild(?:\.exe)?)\b/i, ['dotnet']],
  ['build', /^(Build\.bat|UnrealBuildTool(?:\.exe)?|RunUAT(?:\.bat|\.cmd)?)(?=\s|$)/i, ['unreal'], 'build Unreal'],
  ['controle', /^(tsc|eslint)\b(?!.*--(?:version|init))/, null], ['controle', new RegExp(`^${RELAIS_NPM}((?:lint|typecheck|type-check|check)[\\w:.-]*)`), ['tsc', 'eslint', 'npm']], ['controle', /^(cargo (?:check|clippy))\b/, ['cargo']], ['controle', /^(ruff check|mypy)\b/, ['python']], ['controle', /^node(?:\.exe)?\s+\S*[\\/](tsc|eslint)\b/, null],
];
const MAISON = [['tests', /(?:^|[^a-z])(?:tests?|essais?|specs?)(?:[^a-z]|$)/i], ['build', /(?:^|[^a-z])(?:build|compiler?|construire|cook|package)(?:[^a-z]|$)/i]]; // un script du projet : son code 0 ne prouve rien, on attend son bilan
const PASSAGER = /[\\/](?:Temp|tmp|scratchpad)[\\/]|\$(?:S|TEMP|env:TEMP|TMP)\b|^\/tmp\//i; // brouillons
const MOT = /^(?:\(|\{|!|do|then|else|time|call|exec|&|timeout \S+|npx(?: --?[\w-]+)*|bunx|pnpm exec|uv run(?: (?:-q|--(?:with(?:-editable)?|extra|group|python)[ =]\S+|--[\w-]+))*|poetry run|cross-env|(?:\S*[\\/])?(?:python[\d.]*|py)(?:\.exe)? -m|[A-Za-z_]\w*=(?:"[^"]*"|'[^']*'|\$\(|[^\s"'$]\S*)?)(?:\s+|(?<=[({]))/;
function outilDe(texte) {
  let t = texte.replace(/^(\$?\w+)\s*=\s*(?=[&\w$(])/, (m, v) => v.startsWith('$') ? '' : m); for (let i = 0; i < 8 && MOT.test(t); i++) t = t.replace(MOT, '');
  t = t.replace(/^cmd(?:\.exe)?(?:\s+\/\/?[a-z])+\s+"?/i, '').replace(/^"([^"]+)"/, (m, p) => p.split(/[\\/]/).pop()).replace(/^'([^']+)'/, (m, p) => p.split(/[\\/]/).pop()).replace(/^[^\s"']*[\\/](?=[^\s\\/]+)/, '');
  for (const [genre, motif, signes, nom, muet] of OUTILS) { const m = t.match(motif); if (m) return { genre, nom: nom || (motif.source.includes('npm|pnpm') ? m[0].match(/^\w+/)[0] + ' run ' + m[1] : m[1]), signes: signes || [m[1].split(' ')[0]], reste: t.slice(m[0].length), code: !muet }; }
  const s = t.match(/^(?:bash|sh|pwsh|powershell|node|python[\d.]*|py)(?:\.exe)?\s+(?:-(?:File|NoProfile|NonInteractive|ExecutionPolicy \w+|[a-zA-Z])\s+)*["']?([^\s"']*?[\w.-]+\.(?:ps1|cmd|bat|sh|m?js|cjs|ts|py))\b["']?/i) || t.match(/^["']?([^\s"']*?[\w.-]+\.(?:ps1|cmd|bat|sh))\b["']?/i); if (!s || PASSAGER.test(s[1])) return null;
  const nom = s[1].split(/[\\/]/).pop(), genre = /\bRunTests?\b/i.test(t) ? 'tests' : MAISON.find(([, r]) => r.test(nom.replace(/([a-z])([A-Z])/g, '$1-$2')))?.[0]; return genre ? { genre, nom, signes: ['maison', 'unreal'], reste: t.slice(s[0].length), code: false } : null;
}
// Une écriture par commande : on sait qu'elle a eu lieu, rarement dans quel fichier.
const ECRIT = /\bsed\s+(?:-\w+\s+)*-i|\b(?:Set-Content|Add-Content|Out-File|Copy-Item|Move-Item)\b|WriteAll(?:Text|Lines|Bytes)|\bwrite_text\(|\bwriteFileSync\(|(?:^|[^-=0-9&>])>>?\s*(?!\s*(?:\/dev\/null|\$null|&|NUL\b))["']?[\w$./~-]|open\([^)]*['"][wa]b?['"]/im;
export const ecrit = c => String(c || '').split('\n').some(l => ECRIT.test(l) && !PASSAGER.test(l));

export function essaisDe(commande) {
  const l = decouper(commande), boucle = l.some(x => /^(?:for|while|until|foreach|function)\b|^[\w-]+\s*\(\)\s*\{/.test(x.texte)), strict = l.some(x => /^set\s+-\w*e/.test(x.texte)), tube = l.some(x => /^set\s+.*pipefail/.test(x.texte)), res = [];
  let dossier = ''; l.forEach((x, i) => {
    const d = x.texte.match(/^(?:cd|Set-Location|pushd)\s+(?:-LiteralPath\s+)?["']?([^"']+?)["']?$/i); if (d) { dossier = d[1]; return; }
    const o = outilDe(x.texte); if (!o) return;
    let j = i; while (l[j]?.apres === '|') j++; // jusqu'au bout du tuyau
    const tuyau = l.slice(i + 1, j + 1).map(y => y.texte).join(' | '), suite = l.slice(j + 1), franc = !tuyau || tube;
    const dernier = suite.every(y => y.avant === '&&') || strict && l[j].apres !== '||', arret = suite[0] && /\$LASTEXITCODE/.test(suite[0].texte + (suite[1]?.texte || '')) && /\b(?:throw|exit)\b/.test(suite.slice(0, 3).map(y => y.texte).join(' '));
    // « && echo OK » ou « ; echo sortie $? » : un témoin affiché vaut un code de sortie
    const e = suite[0]?.texte.match(/^echo\s+(["']?)(.*?)\1\s*(?:\)|$)/), dit = e?.[2] || ''; let temoin = null;
    if (e && suite[0].avant === '&&' && franc && /^[\w .:=-]{2,}$/.test(dit)) temoin = { texte: dit };
    else if (e && /^[;\n]$/.test(suite[0].avant) && (franc && /\$\?/.test(dit) || /\$\{PIPESTATUS\[0\]\}/.test(dit)) && !/\$(?!\?|\{PIPESTATUS\[0\]\})/.test(dit)) temoin = { code: dit.replace(/[.*+()[\]\\^|]/g, m => /PIPESTATUS\[0\]/.test(dit) && /[[\]]/.test(m) ? m : '\\' + m).replace(/\$\\?\?|\$\{PIPESTATUS\[0\]\}/, '(\\d+)') };
    const cible = o.signes[0] === 'maison' && o.genre === 'build' ? [] : /\$\(/.test(o.reste) ? [o.reste] : (o.reste.replace(/\s[\d*]?>.*$/, '').replace(/\s(?:-[a-zA-Z]|--output-format|--config|--project)\s+[^\s-]\S*/g, '').match(/"[^"]*"|'[^']*'|\S+/g) || []).filter(m => !/^["']?[-$)\d]/.test(m)).map(m => m.replace(/["')]/g, '')).filter(m => m !== 'run'); // un script de build maison reçoit souvent un nom d'essai, pas une cible
    res.push({ genre: o.genre, nom: o.nom, commande: x.texte, connu: o.signes[0] !== 'maison', signes: o.signes, dossier, cible, boucle, filtre: tuyau, code: franc && !boucle && x.apres !== '||' && (dernier || arret) && x.apres !== '&', prouve: o.code, seul: l.slice(0, i).every(y => /^(?:cd|Set-Location|export|set|\w+=|\$[\w:]+\s*=|\[Console\])/i.test(y.texte)), temoin });
  });
  return res;
}
// code : 0, un autre nombre, ou null quand le journal ne le dit pas.
export function verdict(e, code, sortie = '') {
  const s = String(sortie).replace(/\x1b\[[\d;]*m/g, ''), vu = k => e.signes.some(n => SIGNES[n]?.[k].test(s)); let c = e.code && (code === 0 || e.seul) ? code : null;
  if (e.temoin?.code) { const m = s.match(new RegExp('^\\s*' + e.temoin.code + '\\s*$', 'm')); if (m) c = +m[1]; } else if (e.temoin && s.split('\n').some(l => l.trim() === e.temoin.texte)) c = 0;
  if (c) return 'echoue'; if (vu(1)) return 'echoue';
  if (e.boucle) return 'inconnu'; if (vu(0)) return 'reussi';
  if (/^(?:jest|vitest)$/.test(e.signes[0]) && /FAIL|●|failed/.test(e.filtre) && /^\s*Tests:?\s.*\bpassed\b/m.test(s)) return 'reussi'; // le filtre aurait montré un échec
  return c === 0 && e.prouve ? 'reussi' : 'inconnu';
}

// Le même outil lancé plusieurs fois dans une commande : chacun son bilan, dans l'ordre, si le compte y est. Sinon, un échec au milieu de succès ne dit pas lequel compte.
const BILAN = { jest: /^\s*Tests:.*$/m, vitest: /^\s*Tests\s.*\d.*$/m, pytest: /^.*\b\d+ (?:passed|failed|errors?)\b.*\bin [\d.]+s.*$/m, node: /^\s*(?:ℹ|#) fail \d+.*$/m, unreal: /^\s*Result: \w+.*$/m };
export function juger(l, code, sortie = '') {
  const memes = e => l.filter(x => x.signes[0] === e.signes[0]);
  return l.map(e => {
    const m = memes(e), b = BILAN[e.signes[0]]; if (m.length < 2) return verdict(e, code, sortie);
    const morceaux = []; let reste = String(sortie).replace(/\x1b\[[\d;]*m/g, ''); for (let x; b && (x = reste.match(b));) { const fin = x.index + x[0].length; morceaux.push(reste.slice(0, fin)); reste = reste.slice(fin); }
    if (morceaux.length === m.length && !e.boucle) return verdict(e, e === m.at(-1) ? code : null, morceaux[m.indexOf(e)]);
    const v = verdict(e, code, sortie); return v === 'echoue' && e.signes.some(n => SIGNES[n]?.[0].test(sortie)) ? 'inconnu' : v;
  });
}

// ---------- Le dernier tour ----------
const CODE = /\.(?:[cm]?[jt]sx?|vue|svelte|py|cs|cpp|cc|c|h|hpp|inl|rs|go|java|kt|swift|rb|php|sql|prisma|html?|s?css|ps1|cmd|bat|sh|csproj|uplugin|uproject|usf|ush|hlsl|gd|lua)$/i;
export const HORS = /[\\/](?:AppData[\\/]Local[\\/]Temp|scratchpad|side-session-notes|\.gemini[\\/]antigravity[\\/]brain[\\/][\w-]+[\\/](?:scratch|\.\w+))[\\/]/i;
export const cheminNet = (p, cwd) => { let s = String(p || '').replace(/^\/([a-z])(?=\/|$)/i, '$1:').replace(/\//g, '\\').replace(/^\\\\\?\\/, ''); if (!s || /[$~%*]/.test(s)) return ''; if (!/^(?:[a-z]:)?\\/i.test(s) && cwd) s = path.win32.join(cwd, s); return path.win32.normalize(s); };
const neuf = () => ({ fichiers: new Map(), essais: [], flou: 0, texte: '', recap: '', equipe: new Set(), debut: 0, t: 0 });
const toucher = (r, p, cwd, sorte, t, retouche = { inconnu: true }, avant = []) => { const c = cheminNet(p, cwd); if (!c || HORS.test(c)) return; const k = c.toLowerCase(), v = r.fichiers.get(k); r.fichiers.set(k, { chemin: c, cwd: v?.cwd || cwd || '', sorte: sorte === 'supprime' ? sorte : v?.sorte === 'cree' ? 'cree' : sorte, t, suite: [...v?.suite || [], ...avant, { ...retouche, t }] }); }; // suite : ses retouches, pour en montrer le résultat (changements.mjs)
const fondre = (...l) => { const m = new Map(); for (const [k, f] of l.flatMap(x => [...x])) { const v = m.get(k); m.set(k, v ? { ...(v.t > f.t ? v : f), suite: [...v.suite, ...f.suite] } : f); } return m; };
// Ce que Claude dit d'une retouche. Un sous-agent ne laisse que sa demande, sans numéros de ligne.
function retoucheClaude(nom, i, x) {
  if (x?.structuredPatch?.length) return { hunks: x.structuredPatch };
  if (nom === 'Write') return typeof i.content === 'string' ? { contenu: i.content, reecrit: x?.type !== 'create' } : { inconnu: true };
  const l = nom === 'Edit' && !i.edits ? [i] : Array.isArray(i.edits) ? i.edits : []; return l.length && l.every(e => typeof e?.new_string === 'string') ? { morceaux: l.map(e => [e.old_string, e.new_string, !!e.replace_all]) } : { inconnu: true };
}
// « Fais le commit » ou « Réinstalle » ne change aucun fichier : le bilan utile est alors celui du dernier message qui en a changé, avec les essais faits depuis.
const cumuler = (plein, r) => r.fichiers.size ? r : plein && { ...plein, essais: [...plein.essais, ...r.essais], flou: plein.flou + r.flou, equipe: new Set([...plein.equipe, ...r.equipe]) };
const reprendre = (r, plein) => r.fichiers.size || !plein ? r : { ...r, fichiers: plein.fichiers, essais: [...plein.essais, ...r.essais], flou: plein.flou + r.flou, equipe: new Set([...plein.equipe, ...r.equipe]), debut: plein.debut, ancien: true };
const enTexte = c => typeof c === 'string' ? c : Array.isArray(c) ? c.map(b => b.text || '').join('\n') : '';
const duSysteme = e => e.isMeta || e.isCompactSummary || e.origin?.kind === 'task-notification';

function lireClaude(evts) {
  let r = neuf(), entier = false, plein = null; const outils = new Map(), fond = new Map();
  for (const e of evts) {
    const t = Date.parse(e.timestamp) || r.t, c = e.message?.content; if (e.type !== 'assistant' && e.type !== 'user') continue; r.t = t;
    if (e.type === 'assistant') { for (const b of Array.isArray(c) ? c : []) { if (b.type === 'tool_use') { outils.set(b.id, b); if (b.name === 'mcp__ccd_turn__wrap_up') r.recap = String(b.input?.recap || ''); } else if (b.type === 'text' && b.text?.trim()) r.texte = b.text; } continue; }
    const resultats = (Array.isArray(c) ? c : []).filter(b => b.type === 'tool_result');
    if (!resultats.length) {
      const s = enTexte(c);
      if (e.origin?.kind === 'task-notification') { const id = s.match(/<tool-use-id>([\w-]+)/)?.[1], x = fond.get(id); if (x) { const n = s.match(/\(exit code (\d+)\)|failed with exit code (\d+)/); if (/<status>/.test(s)) for (const y of x) Object.assign(y, { etat: verdict(y, n ? +(n[1] ?? n[2]) : null), t }); } }
      else if (!duSysteme(e) && !/^\[Request interrupted/.test(s)) { plein = cumuler(plein, r); r = neuf(); r.t = r.debut = t; entier = true; outils.clear(); }
      continue;
    }
    for (const b of resultats) {
      const u = outils.get(b.tool_use_id), i = u?.input || {}, x = e.toolUseResult; if (!u) continue; outils.delete(b.tool_use_id);
      if (/^(?:Edit|MultiEdit|Write|NotebookEdit)$/.test(u.name)) { if (!b.is_error) toucher(r, i.file_path || i.notebook_path, e.cwd, u.name === 'Write' && x?.type === 'create' ? 'cree' : 'modifie', t, retoucheClaude(u.name, i, x)); }
      else if (/^(?:Bash|PowerShell)$/.test(u.name)) {
        const s = enTexte(b.content), d = x?.bashEditDiff; if (/^(?:<tool_use_error>|Permission for this|The user doesn['’]t want)/.test(s)) continue; // refusée : rien n'a tourné
        const fait = new Set(d?.createdFiles), parti = new Set(d?.deletedFiles), vues = new Map((d?.files || []).map(f => [f.filePath, f.hunks])); for (const f of d?.changedFiles || []) if (!d.shared) toucher(r, f, e.cwd, parti.has(f) ? 'supprime' : fait.has(f) ? 'cree' : 'modifie', t, vues.get(f)?.length ? { hunks: vues.get(f) } : parti.has(f) ? { efface: null } : { inconnu: true, compte: d.changedLines?.[d.changedFiles.indexOf(f)] });
        if (d?.unavailable || d?.shared && d.changedFiles || !d && ecrit(i.command)) r.flou++;
        const code = b.is_error ? +(s.match(/^Exit code (\d+)/)?.[1] ?? NaN) : x?.interrupted ? NaN : 0, l = essaisDe(i.command).map(y => ({ ...y, dossier: cheminNet(y.dossier, e.cwd) || e.cwd || '', t, etat: 'inconnu' }));
        if (x?.backgroundTaskId || i.run_in_background) fond.set(b.tool_use_id, l); else juger(l, Number.isNaN(code) ? null : code, s).forEach((v, n) => { l[n].etat = v; });
        r.essais.push(...l);
      }
    }
  }
  return { ...reprendre(r, plein), entier };
}
const local = u => { const s = String(u || '').replace(/^file:\/\/\/?/, ''); try { return /%[\da-f]{2}/i.test(s) ? decodeURIComponent(s) : s; } catch { return s; } };
function lireCodex(evts) {
  let r = neuf(), avant = null, entier = false, plein = null;
  for (const e of evts) {
    const p = e.payload || {}, i = p.item || {}, t = Date.parse(e.timestamp) || r.t; r.t = t;
    if (p.type === 'task_started') { avant = r; r = neuf(); r.t = r.debut = t; }
    else if (i.type === 'UserMessage' || p.type === 'user_message') { if (avant) plein = cumuler(plein, avant); avant = null; entier = true; }
    else if (p.type === 'message' && p.role === 'assistant') { const s = enTexte(p.content); if (s.trim()) r.texte = s; }
    else if (i.type === 'FileChange' && i.status === 'completed') { for (const [f, c] of Array.isArray(i.changes) ? i.changes.map(c => [c.path, c]) : Object.entries(i.changes || {})) { const hunks = hunksDe(c?.unified_diff), avant = r.fichiers.get(cheminNet(f, '').toLowerCase())?.suite, retouche = c?.type === 'add' ? { contenu: c.content } : c?.type === 'delete' ? { efface: c.content ?? null } : hunks.length ? { hunks } : undefined; toucher(r, f, '', { add: 'cree', delete: 'supprime' }[c?.type] || 'modifie', t, c?.move_path ? { deplace: true } : retouche); if (c?.move_path) toucher(r, c.move_path, '', 'cree', t, hunks.length ? retouche : { deplace: true }, avant); } }
    else if (i.type === 'SubAgentActivity' && i.agent_thread_id && i.agent_path !== '/root') r.equipe.add(i.agent_thread_id);
    else if (i.type === 'CommandExecution') {
      const c = Array.isArray(i.command) ? i.command.at(-1) : i.command, cwd = local(i.cwd); if (ecrit(c)) r.flou++;
      const l = essaisDe(c), v = juger(l, Number.isInteger(i.exit_code) ? i.exit_code : null, i.aggregated_output); r.essais.push(...l.map((y, n) => ({ ...y, dossier: cheminNet(y.dossier, cwd) || cwd, t, etat: v[n] })));
    }
  }
  if (avant) { r = { ...r, texte: r.texte || avant.texte, debut: avant.debut || r.debut, essais: [...avant.essais, ...r.essais], fichiers: fondre(avant.fichiers, r.fichiers), flou: avant.flou + r.flou, equipe: new Set([...avant.equipe, ...r.equipe]) }; } // un tour sans message de l'utilisateur prolonge le précédent
  return { ...reprendre(r, plein), entier };
}
// On remonte le journal depuis la fin, jusqu'au dernier message de l'utilisateur.
const PAS = [512 * 1024, 8 * 1024 * 1024, 64 * 1024 * 1024];
export function lireTour(fichier, equipe, toutLire = false, cwd = '') { // toutLire : le journal d'un sous-agent, une seule mission
  let fd; try {
    fd = fs.openSync(fichier, 'r'); const { size } = fs.fstatSync(fd); let r = null;
    for (const n of toutLire ? [PAS[1]] : PAS) {
      const de = Math.max(0, size - n), b = Buffer.alloc(size - de); fs.readSync(fd, b, 0, b.length, de); const evts = [];
      for (let d = de ? b.indexOf(10) + 1 : 0, f; (f = b.indexOf(10, d)) >= 0; d = f + 1) { const tete = b.toString('latin1', d, Math.min(f, d + 40)); if (/^\{"type":"(?!assistant|user|event_msg|response_item)/.test(tete)) continue; try { evts.push(JSON.parse(b.toString('utf8', d, f))); } catch { /* ligne illisible */ } }
      r = equipe === 'codex' ? lireCodex(evts) : lireClaude(equipe === 'antigravity' ? evts.flatMap(e => traduire(e, cwd)) : evts); if (!de) r.entier = true; if (r.entier && (r.fichiers.size || n >= PAS[1])) break; // rien de changé : on remonte un peu plus haut
    }
    return r;
  } catch { return null; } finally { if (fd !== undefined) fs.closeSync(fd); }
}

// Les sous-agents de Claude écrivent à part, dans un dossier voisin. On ne garde que ce qu'ils ont fait pendant ce tour.
export const depuis = (r, debut) => ({ ...r, fichiers: new Map([...r.fichiers].filter(([, f]) => f.t >= debut).map(([k, f]) => [k, { ...f, suite: f.suite.filter(g => g.t >= debut) }])), essais: r.essais.filter(e => e.t >= debut) });
export function equipeClaude(journal, debut) {
  const dir = path.join(journal.replace(/\.jsonl$/, ''), 'subagents'); let noms = []; try { noms = fs.readdirSync(dir, { recursive: true }); } catch { return []; }
  return noms.filter(n => /agent-\w+\.jsonl$/.test(n)).map(n => path.join(dir, n)).filter(f => { try { return fs.statSync(f).mtimeMs >= debut; } catch { return false; } }).slice(0, 40).map(f => lireTour(f, 'claude', true)).filter(Boolean).map(r => depuis(r, debut));
}

// ---------- Ce qui reste à essayer ----------
// On reprend les phrases de l'agent, sans les réécrire : ce qu'il te demande d'essayer, et ce qu'il dit n'avoir pas vérifié.
const mots = r => new RegExp(r.source.replaceAll('\\b', '(?:(?<=\\p{L})(?!\\p{L})|(?<!\\p{L})(?=\\p{L}))'), 'iu'); // \b ne connaît pas les lettres accentuées
const RESTE = mots(/\b(?:reste|restent|à toi de|prête?s? (?:à|pour)|attend(?:ent)?|pour|pendant|après|peux(?: déjà)?|dois|faut) (?:\S+ ){0,4}?(?:ton essai|ton test|essayer|tester|vérifier|relire)\b|(?:^|: |\bpuis )(?:essaie|teste|vérifie|relance|recharge|redémarre|relis|rejoue)(?= )(?! (?:de|du|des|d['’]))|\bà (?:essayer|tester|vérifier|relire|contrôler) (?:par toi|toi-même|en jeu|à l['’]écran|à la main|sur|dans|avec|avant)\b|(?:pas|jamais|non) (?:encore |été |pu |être |jamais )*(?:testée?s?|vérifiée?s?|essayée?s?|mesurée?s?|contrôlée?s?|validée?s? en jeu|relue?s?|tester|vérifier|essayer|entendre)\b|\b(?:tests?|suite)\b[^.]{0,40}\b(?:pas|jamais|non) (?:été )?(?:relancée?s?|lancée?s?|jouée?s?)\b/iu);
const NIE = mots(/^pour [^,]*, j['’]ai |\b(?:rien|aucun\w*)\b[^.]*\b(?:à|ne) (?:essayer|tester|vérifier|relire|reste)|\bpas besoin de\b|\b(?:j['’]ai|a été|ont été) (?:pu )?(?:testé|vérifié|essayé)|\b(?:ai|vais) .*\bpour (?:l[ae]s? |l['’])?(?:vérifier|tester|essayer)/iu);
export function aEssayer(texte, recap = '') {
  const l = [], vus = new Set(), net = s => s.replace(/```[\s\S]*?(?:```|$)/g, '').split('\n').filter(x => !/^\s*(?:\||::|<|#|>)/.test(x)).map(x => x.replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/^\s*(?:[-*>]|\d+\.)\s+/, '').replace(/[*`]|__/g, '').trim()).filter(Boolean);
  for (const source of [texte, recap]) { for (const p of net(String(source || ''))) for (const s of p.split(/(?<=[.!?…])\s+(?![\s»”])/)) { const k = s.toLowerCase().replace(/\W+/g, ' ').trim(); if (!/:$/.test(s) && RESTE.test(s) && (/[.!?…]$/.test(s) || s.length > 40) && !NIE.test(s) && !vus.has(k)) { vus.add(k); l.push(court(s, 200)); } } if (l.length) break; }
  return l.slice(-3);
}

// ---------- La fiche ----------
const memeOuPlusLarge = (a, b) => !a.length || b.length > 0 && b.every(x => a.some(y => x.toLowerCase().startsWith(y.toLowerCase()))); // a couvre-t-il tout ce que b visait ?
const cleDe = s => createHash('sha1').update(s.toLowerCase()).digest('hex').slice(0, 12); // la page désigne un fichier ou un essai par sa clé, jamais par son chemin
function resumerEssais(essais, dernierCode) {
  const groupes = new Map();
  for (const e of [...essais].sort((a, b) => a.t - b.t)) {
    const k = [e.genre, e.nom, e.dossier.toLowerCase().replace(/\\+$/, '')].join('|'), g = groupes.get(k) || { genre: e.genre, nom: e.nom, dossier: e.dossier, n: 0, restes: [] };
    groupes.set(k, g); g.n += !e.relance; g.restes = [...g.restes.filter(x => !memeOuPlusLarge(e.cible, x.cible)), e]; // relancé : seul le dernier résultat compte
  }
  return [...groupes.values()].map(g => {
    const pire = ['echoue', 'inconnu', 'reussi'].find(s => g.restes.some(x => x.etat === s)), t = Math.max(...g.restes.map(x => x.t));
    const relance = g.restes.filter(x => x.relance).at(-1);
    return { genre: g.genre, nom: g.nom, dossier: g.dossier, etat: pire, n: g.n, avant: pire === 'reussi' && dernierCode > t || undefined, relance: relance?.t, sortie: relance?.sortie, cle: cleDe([g.genre, g.nom, g.dossier].join('|')), restes: g.restes };
  });
}
const MEMOIRE = /[\\/]\.claude[\\/]projects[\\/][^\\/]+[\\/]memory[\\/]/i, rang = f => CODE.test(f.chemin) ? 0 : MEMOIRE.test(f.chemin) ? 2 : 1; // le code d'abord, les notes de l'agent à la fin
const affiche = (f, racines) => { // jamais le chemin complet : à partir du projet, sinon les deux derniers morceaux
  if (MEMOIRE.test(f.chemin)) return 'mémoire/' + path.win32.basename(f.chemin);
  for (const r of racines) if (r && f.chemin.toLowerCase().startsWith(r.toLowerCase().replace(/\\+$/, '') + '\\')) return f.chemin.slice(r.replace(/\\+$/, '').length + 1).replace(/\\/g, '/');
  return f.chemin.split('\\').filter(x => !/^[a-z]:$/i.test(x)).slice(-2).join('/');
};
const MAX = 30, MAX_VUS = 100;
const tousFichiers = tours => [...fondre(...tours.map(r => r.fichiers)).values()].sort((a, b) => rang(a) - rang(b) || b.t - a.t), estCode = f => CODE.test(f.chemin), essaisDes = tours => resumerEssais(tours.flatMap(r => r.essais), Math.max(0, ...tousFichiers(tours).filter(estCode).map(f => f.t)));
export const essaisDuGroupe = (tours, cle) => essaisDes(tours).find(e => e.cle === cle)?.restes || []; // les commandes derrière une ligne d'essai
export function changements(tours, racines = []) { // ce qui a changé dans chaque fichier, dans l'ordre de la fiche
  const l = tousFichiers(tours); return { tour: tours[0].debut, total: l.length, fichiers: l.slice(0, MAX_VUS).map(f => ({ cle: cleDe(f.chemin), nom: affiche(f, [f.cwd, ...racines]), sorte: f.sorte, ...resultat(f.suite) })), flou: tours.some(r => r.flou > 0) };
}
export function composer(tours, racines = [], relancable = () => false) { // tours : celui de l'agent, puis ceux de ses sous-agents
  const [moi, ...autres] = tours, l = tousFichiers(tours), code = l.filter(estCode), e = essaisDes(tours), dossiers = new Set(e.map(x => x.dossier.toLowerCase()));
  return {
    tour: moi.debut, fichiers: l.slice(0, MAX).map(f => ({ cle: cleDe(f.chemin), nom: affiche(f, [f.cwd, ...racines]), sorte: f.sorte })), total: l.length, flou: tours.some(r => r.flou > 0),
    essais: e.map(({ dossier, restes, ...x }) => ({ ...x, relancable: (x.etat !== 'reussi' || !!x.avant) && relancable(restes) || undefined, ou: dossiers.size > 1 ? path.win32.basename(dossier) : undefined })), nonLance: code.length > 0 && !e.some(x => x.genre === 'tests'),
    reste: aEssayer(moi.texte, moi.recap), equipe: autres.length, partiel: !moi.entier, ancien: !!moi.ancien,
  };
}
