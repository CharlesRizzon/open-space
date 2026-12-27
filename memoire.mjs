// Mémoire des projets : ce que Claude et Codex relisent d'une conversation à l'autre. Lecture seule.
// Projet -> source (consignes, mémoire Claude, mémoire Codex, documents) -> groupe -> fiche.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';

const COMMUN = 'Commun à tous', TYPES = { feedback: 'Tes règles', project: 'Avancement', reference: 'Repères', user: 'Toi' };
const lire = f => { try { return fs.readFileSync(f, 'utf8'); } catch { return null; } };
const lister = d => { try { return fs.readdirSync(d, { withFileTypes: true }); } catch { return []; } };
const jetons = t => Math.round((t || '').length / 3.6); // ordre de grandeur, pas un compte exact
const encoder = p => p.replace(/[^a-z0-9]/gi, '-').toLowerCase();

const dossiers = new Map(); // dossier de Claude -> dossier de travail, lu dans une de ses conversations
export function travailDe(dir) {
  if (dossiers.has(dir)) return dossiers.get(dir);
  for (const f of lister(dir).filter(f => f.name.endsWith('.jsonl')).slice(0, 5)) {
    let fd; try { fd = fs.openSync(path.join(dir, f.name), 'r'); const b = Buffer.alloc(65536), m = b.toString('utf8', 0, fs.readSync(fd, b, 0, b.length, 0)).match(/"cwd":("(?:[^"\\]|\\.)*")/); if (m) { const c = JSON.parse(m[1]); dossiers.set(dir, c); return c; } } catch { /* conversation suivante */ } finally { if (fd !== undefined) fs.closeSync(fd); }
  }
  return null;
}
function entete(texte) { // les quelques lignes entre deux « --- » en tête de fiche
  const m = texte.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?/); if (!m) return { corps: texte };
  const v = c => m[1].match(new RegExp(`^\\s*${c}:\\s*(.+)$`, 'm'))?.[1].trim().replace(/^["']|["']$/g, '');
  return { alias: v('name'), desc: v('description'), type: v('type'), corps: texte.slice(m[0].length) };
}
const propre = s => String(s || '').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/[*`]|__/g, '').trim();
const titreDe = (corps, nom) => propre(corps.match(/^#\s+(.+)$/m)?.[1]) || nom.replace(/\.md$/, '').replace(/[-_]/g, ' ').replace(/^./, c => c.toUpperCase());

// Une mémoire Claude : l'index MEMORY.md décide des groupes. Une fiche que rien ne relie à l'index ne sera pas retrouvée par l'agent.
function memoireClaude(dir, ajouter) {
  const fiches = new Map();
  for (const f of lister(dir)) if (f.isFile() && f.name.endsWith('.md')) { const t = lire(path.join(dir, f.name)); if (t !== null) fiches.set(f.name, { nom: f.name, texte: t, ...entete(t), refs: [] }); }
  if (!fiches.size) return null;
  const cible = r => { const n = decodeURIComponent(r).split('/').pop().replace(/(\.md)?$/, '.md'); return fiches.has(n) ? n : [...fiches.values()].find(f => f.alias + '.md' === n)?.nom; };
  const manque = new Set(), index = fiches.get('MEMORY.md'), groupes = new Map(), noms = new Map();
  const suivre = (f, estIndex) => { let titre = null; for (const l of f.corps.split('\n')) { const h = l.match(/^##+\s+(.+)/); if (h) titre = propre(h[1]); for (const m of l.matchAll(/\[([^\]]*)\]\((?!https?:|#)([^)]+\.md)\)|\[\[([^\]|]+)[^\]]*\]\]/g)) { const c = cible(m[2] || m[3]); if (!c) { if (estIndex && m[2] && !/[\\/]/.test(m[2])) manque.add(m[2]); continue; } f.refs.push(c); if (m[1] && !noms.has(c)) noms.set(c, propre(m[1])); if (c !== 'MEMORY.md' && c !== f.nom && !groupes.has(c)) { groupes.set(c, { de: f.nom, titre: estIndex ? titre : null, lien: !!m[3] }); file.push(c); } } } };
  const file = []; if (index) suivre(index, true); while (file.length) { const f = fiches.get(file.shift()); suivre(f, /^details/.test(f.nom)); }
  for (const f of fiches.values()) if (!f.refs.length && f !== index && !groupes.has(f.nom)) suivre(f, false);
  const relies = new Set(), pile = index ? ['MEMORY.md'] : []; while (pile.length) { const n = pile.pop(); if (relies.has(n)) continue; relies.add(n); pile.push(...fiches.get(n).refs); }
  const sortie = new Map(), poser = (g, f) => { if (!sortie.has(g)) sortie.set(g, []); sortie.get(g).push(f); };
  for (const f of fiches.values()) {
    const g = groupes.get(f.nom), hors = !!index && !relies.has(f.nom), chef = g && fiches.get(g.de), type = f.type || f.texte.match(/^\s+type:\s*(\w+)/m)?.[1];
    const id = ajouter({ chemin: path.join(dir, f.nom), texte: f.corps, titre: f === index ? 'Index' : noms.get(f.nom) || titreDe(f.corps, f.nom), desc: f === index ? 'Lu au démarrage de chaque conversation Claude' : f.desc || '', alerte: hors ? 'Hors index' : f === index && manque.size ? `${manque.size} lien${manque.size > 1 ? 's' : ''} mort${manque.size > 1 ? 's' : ''}` : '', manque: f === index ? [...manque] : [], refs: () => Object.fromEntries(f.refs.map(r => [r, ids.get(r)])) });
    f.id = id; poser(f === index ? '' : hors ? 'Hors index' : g?.titre || (chef && /^details/.test(chef.nom) ? noms.get(chef.nom) || titreDe(chef.corps, chef.nom) : null) || TYPES[type] || 'Autres', id);
  }
  const ids = new Map([...fiches].map(([n, f]) => [n, f.id]));
  return { groupes: [...sortie].map(([titre, fiches]) => ({ titre, fiches })), signature: [...fiches].map(([n, f]) => n + f.texte.length).sort().join(), index: index?.texte || '' };
}

let fiches = new Map(), scan = { t: 0, projets: [] };
export function memoires({ CLAUDE, CODEX, projet, racine, colorer }) {
  if (Date.now() - scan.t < 5000) return scan.projets;
  const neuves = new Map(), projets = new Map(), vus = new Set(), home = os.homedir();
  const ajouter = f => { const id = 'm' + neuves.size; let maj = f.maj ?? 0; if (f.maj === undefined) try { maj = fs.statSync(f.chemin).mtimeMs; } catch { /* date inconnue */ } neuves.set(id, { ...f, id, maj, jetons: jetons(f.texte) }); return id; };
  const de = nom => { if (!projets.has(nom)) projets.set(nom, { nom, racines: new Set(), branches: [], claude: 0, codex: 0, signatures: new Set() }); return projets.get(nom); };
  const branche = (p, titre, note, groupes) => { groupes = groupes.filter(g => g.fiches.length); if (groupes.length) p.branches.push({ titre, note, groupes }); };
  const fichier = (chemin, titre, desc) => { const c = chemin.toLowerCase(); if (vus.has(c)) return null; const texte = lire(chemin); if (!texte?.trim()) return null; vus.add(c); return ajouter({ chemin, texte: entete(texte).corps, titre, desc }); };

  // Où travaille chaque dossier de Claude ; à défaut de conversation, on le reconnaît parmi les voisins des projets déjà trouvés.
  const base = path.join(CLAUDE, 'projects'), lieux = [], perdus = [], parents = new Set();
  for (const d of lister(base)) {
    if (!d.isDirectory()) continue; const dir = path.join(base, d.name), cwd = travailDe(dir), mem = lister(path.join(dir, 'memory')).length > 0;
    if (cwd) { lieux.push({ dir, cwd, mem }); const r = racine(cwd); if (r) parents.add(path.win32.dirname(r)); } else if (mem) perdus.push({ dir, nom: d.name.toLowerCase(), mem });
  }
  const voisins = [...parents].flatMap(p => lister(p).filter(d => d.isDirectory()).map(d => path.win32.join(p, d.name)));
  for (const x of perdus) {
    let cwd = voisins.find(v => encoder(v) === x.nom);
    if (!cwd) { const p = [...parents].filter(p => x.nom.startsWith(encoder(p) + '-')).sort((a, b) => b.length - a.length)[0]; if (p) { const n = path.basename(x.dir).slice(p.length + 1).replace(/-\d+(-\d+)*$/, ''); cwd = path.win32.join(p, n); } } // copie versionnée d'un projet
    if (cwd) lieux.push({ ...x, cwd });
  }
  for (const l of lieux) {
    const nom = projet(l.cwd), r = racine(l.cwd); if (!l.mem && (nom === 'Hors projet' || !projets.has(nom))) { if (nom !== 'Hors projet' && r && fs.existsSync(path.join(r, 'CLAUDE.md'))) de(nom).racines.add(r); continue; }
    const p = de(nom); if (r) p.racines.add(r); if (!l.mem) continue;
    const avant = neuves.size, m = memoireClaude(path.join(l.dir, 'memory'), ajouter); if (!m) continue;
    if (p.signatures.has(m.signature)) { for (const id of [...neuves.keys()].slice(avant)) neuves.delete(id); p.copies = (p.copies || 0) + 1; continue; } // même mémoire sous un ancien emplacement
    p.signatures.add(m.signature); p.claude = Math.max(p.claude, jetons(m.index.slice(0, 25000))); branche(p, 'Mémoire Claude', nom === 'Hors projet' || p.signatures.size > 1 ? path.basename(l.cwd) : '', m.groupes);
  }
  // Mémoire Codex : un seul fichier, découpé par sujet, chaque sujet nomme son dossier.
  const fc = path.join(CODEX, 'memories', 'MEMORY.md'), tc = lire(fc), sujets = new Map();
  for (const s of (tc || '').split(/^(?=# Task Group: )/m)) {
    const titre = s.match(/^# Task Group: (.+)/)?.[1].trim(); if (!titre) continue; const cwd = s.match(/^applies_to:\s*cwd=([^;\n]+)/m)?.[1].trim() || '';
    const nom = !cwd || /^all/i.test(cwd) ? COMMUN : projet(cwd); if (!sujets.has(nom)) sujets.set(nom, []);
    sujets.get(nom).push(ajouter({ chemin: fc, texte: s, titre, desc: propre(s.match(/^scope:\s*(.+)$/m)?.[1]), maj: Math.max(0, ...[...s.matchAll(/updated_at=([\dT:.+-]+Z?)/g)].map(m => Date.parse(m[1]) || 0)) })); // la date du fichier vaut pour tous les sujets : on prend celle du sujet
  }
  for (const [nom, l] of sujets) branche(de(nom), 'Mémoire Codex', '', [{ titre: '', fiches: l }]);

  const commun = de(COMMUN), g1 = lire(path.join(CLAUDE, 'CLAUDE.md')), g2 = lire(path.join(CODEX, 'AGENTS.md')), resume = lire(path.join(CODEX, 'memories', 'memory_summary.md'));
  commun.claude = jetons(g1); commun.codex = jetons(g2) + jetons(resume);
  const partage = path.join(home, '.agents', 'memoire');
  commun.branches.unshift(...[['Consignes', [fichier(path.join(CLAUDE, 'CLAUDE.md'), 'Claude, partout', 'Lu au démarrage de chaque conversation Claude'), fichier(path.join(CODEX, 'AGENTS.md'), 'Codex, partout', 'Lu au démarrage de chaque conversation Codex'), fichier(path.join(CODEX, 'memories', 'memory_summary.md'), 'Résumé de la mémoire Codex', '')]], ['Mémoire partagée', lister(partage).filter(f => f.name.endsWith('.md')).map(f => fichier(path.join(partage, f.name), titreDe('', f.name), ''))]].map(([titre, l]) => ({ titre, note: '', groupes: [{ titre: '', fiches: l.filter(Boolean) }] })).filter(b => b.groupes[0].fiches.length));

  for (const p of projets.values()) {
    if (p === commun) continue; const consignes = [], docs = [];
    for (const r of p.racines) {
      if (vus.has(r.toLowerCase() + '|')) continue; vus.add(r.toLowerCase() + '|');
      for (const [f, qui] of [['CLAUDE.md', 'Claude'], ['AGENTS.md', 'Codex']]) { const id = fichier(path.join(r, f), f, `Lu au démarrage de chaque conversation ${qui} dans ce projet`); if (id) { consignes.push(id); p[qui.toLowerCase()] += neuves.get(id).jetons; } }
      for (const d of lister(r)) {
        if (d.isFile() && /\.md$/i.test(d.name)) docs.push(fichier(path.join(r, d.name), titreDe('', d.name), ''));
        else if (d.isDirectory() && /^docs?$/i.test(d.name)) for (const f of lister(path.join(r, d.name))) { if (f.isFile() && /\.md$/i.test(f.name)) docs.push(fichier(path.join(r, d.name, f.name), titreDe('', f.name), d.name)); }
        else if (d.isDirectory() && !/-wt-|^[.]|node_modules/i.test(d.name)) for (const f of ['CLAUDE.md', 'AGENTS.md']) consignes.push(fichier(path.join(r, d.name, f), `${d.name} · ${f}`, 'Lu seulement quand un agent travaille dans ce dossier'));
      }
    }
    p.branches.unshift(...[['Consignes', consignes]].map(([titre, l]) => ({ titre, note: '', groupes: [{ titre: '', fiches: l.filter(Boolean) }] })).filter(b => b.groupes[0].fiches.length));
    branche(p, 'Documents du projet', '', [{ titre: '', fiches: docs.filter(Boolean) }]);
  }
  const rangs = new Map(colorer([...projets.keys()].filter(n => n !== COMMUN)));
  const res = [...projets.values()].filter(p => p.branches.length).map(p => {
    const l = p.branches.flatMap(b => b.groupes.flatMap(g => g.fiches)).map(id => neuves.get(id));
    const vue = id => { const { titre, desc, maj, jetons, alerte } = neuves.get(id); return { id, titre, desc, maj, jetons, alerte: alerte || '' }; };
    return { nom: p.nom, rang: rangs.get(p.nom), commun: p === commun, copies: p.copies || 0, total: l.length, maj: Math.max(...l.map(f => f.maj)), alertes: l.filter(f => f.alerte).length, demarrage: { claude: p.claude + (p === commun ? 0 : commun.claude), codex: p.codex + (p === commun ? 0 : commun.codex) }, branches: p.branches.map(b => ({ ...b, groupes: b.groupes.map(g => ({ titre: g.titre, fiches: g.fiches.map(vue) })) })) };
  }).sort((a, b) => (a.nom === 'Hors projet') - (b.nom === 'Hors projet') || b.commun - a.commun || b.maj - a.maj);
  fiches = neuves; scan = { t: Date.now(), projets: res }; return res;
}
export function fiche(id) { // seulement une fiche déjà trouvée : la page ne peut pas demander un autre fichier
  const f = fiches.get(id); return f && { id, titre: f.titre, desc: f.desc, chemin: f.chemin, maj: f.maj, jetons: f.jetons, texte: f.texte.slice(0, 200000), manque: f.manque || [], refs: f.refs?.() || {} };
}
