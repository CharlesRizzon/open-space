'use strict';
// « Lire » : la réponse entière de l'agent, avec ta demande au-dessus, sans ouvrir la conversation ni rien ranger.
// Chargé avant bureau.js, qui appelle lireReponse au clic. Tout passe par du texte, jamais par du HTML.
const lecture = parId('lire'), lectureCorps = parId('i-corps'), lectureGestes = parId('i-gestes'); let lue = '', lectureTard = false, lectureN = 0;

// ---------- Mise en forme ----------
function enLigne(s) {
  const r = []; let i = 0;
  for (const m of s.matchAll(/(`+)(.+?)\1(?!`)|\*\*(.+?)\*\*(?!\*)|~~(.+?)~~|(?<![\p{L}\p{N}*])\*(?![\s*])([^*]+?)(?<!\s)\*(?![\p{L}\p{N}*])|(?<![\p{L}\p{N}_])_(?![\s_])([^_]+?)(?<!\s)_(?![\p{L}\p{N}_])|!?\[([^\]]+)\]\((<[^>]+>|[^()\s]*(?:\([^()]*\)[^()\s]*)*)(?:\s+"[^"]*")?\)|\\([\\`*_{}[\]()#+.!|~>-])/gu)) {
    if (m.index > i) r.push(s.slice(i, m.index)); i = m.index + m[0].length;
    if (m[2]) r.push(elt('code', '', m[2].trim() || m[2])); else if (m[3]) r.push(elt('b', '', ...enLigne(m[3]))); else if (m[4]) r.push(elt('s', '', ...enLigne(m[4]))); else if (m[5] || m[6]) r.push(elt('em', '', ...enLigne(m[5] || m[6])));
    else if (m[7]) { const x = elt('span', 'i-lien', ...enLigne(m[7])); x.title = m[8]; r.push(x); } else r.push(m[9]); // l'app n'ouvre pas de lien : son adresse se lit au survol
  }
  if (i < s.length) r.push(s.slice(i)); return r;
}
const rangTableau = l => l.trim().replace(/^\||(?<!\\)\|$/g, '').split(/(?<!\\)\|/).map(c => c.trim().replace(/\\\|/g, '|'));
function miseEnForme(texte) {
  const lignes = String(texte).replace(/\r/g, '').replace(/\t/g, '    ').split('\n'), r = []; let i = 0;
  const PUCE = /^(\s*)([-*+]|\d{1,4}[.)])\s+(.*)$/, BLOC = /^\s*(?:```|~~~|#{1,6}\s|>|(?:[-*_]\s*){3,}$)/, tableau = n => /\|/.test(lignes[n] || '') && /-/.test(lignes[n + 1] || '') && /^\s*\|?\s*:?-+:?\s*(?:\|\s*:?-+:?\s*)*\|?\s*$/.test(lignes[n + 1]) && /\|/.test(lignes[n + 1]);
  while (i < lignes.length) {
    const l = lignes[i]; let m;
    if (!l.trim()) { i++; continue; }
    if (m = l.match(/^(\s*)(`{3,}|~{3,})/)) { const code = []; for (i++; i < lignes.length && !(lignes[i].trim().startsWith(m[2]) && !lignes[i].trim().replace(/[`~]/g, '')); i++) code.push(lignes[i].startsWith(m[1]) ? lignes[i].slice(m[1].length) : lignes[i]); i++; r.push(elt('pre', '', code.join('\n'))); continue; }
    if (m = l.match(/^\s*(#{1,6})\s+(.+?)\s*#*$/)) { r.push(elt(m[1].length < 3 ? 'h3' : 'h4', '', ...enLigne(m[2]))); i++; continue; }
    if (/^\s*(?:(?:-\s*){3,}|(?:\*\s*){3,}|(?:_\s*){3,})$/.test(l)) { r.push(elt('hr')); i++; continue; }
    if (/^\s*>/.test(l)) { const c = []; for (; i < lignes.length && /^\s*>/.test(lignes[i]); i++) c.push(lignes[i].replace(/^\s*> ?/, '')); r.push(elt('blockquote', '', ...miseEnForme(c.join('\n')))); continue; }
    if (tableau(i)) {
      const tete = rangTableau(l), corps = []; for (i += 2; i < lignes.length && /\|/.test(lignes[i]); i++) corps.push(rangTableau(lignes[i]));
      r.push(elt('div', 'i-table', elt('table', '', elt('thead', '', elt('tr', '', ...tete.map(c => elt('th', '', ...enLigne(c))))), elt('tbody', '', ...corps.map(c => elt('tr', '', ...tete.map((_, n) => elt('td', '', ...enLigne(c[n] || ''))))))))); continue;
    }
    if (m = l.match(PUCE)) { // une liste : chaque point garde ce qui est en retrait sous lui, listes et code compris
      const marge = m[1].length, numero = /\d/.test(m[2]), liste = elt(numero ? 'ol' : 'ul'); if (numero) liste.start = parseInt(m[2]);
      while (i < lignes.length && (m = lignes[i].match(PUCE)) && m[1].length < marge + 2 && m[1].length >= marge - 1 && /\d/.test(m[2]) === numero) {
        const retrait = m[1].length + m[2].length + 1, c = [m[3]];
        for (i++; i < lignes.length; i++) { const s = lignes[i], vide = !s.trim(), dedans = s.search(/\S/) > marge + 1; if (vide ? !((lignes[i + 1] || '').search(/\S/) > marge + 1) : !dedans && (PUCE.test(s) || BLOC.test(s) || !lignes[i - 1].trim())) break; c.push(s.slice(Math.min(retrait, Math.max(0, s.search(/\S/))))); }
        liste.append(elt('li', '', ...miseEnForme(c.join('\n')))); while (i < lignes.length && !lignes[i].trim() && PUCE.test(lignes[i + 1] || '')) i++;
      }
      r.push(liste); continue;
    }
    const p = elt('p'); do { if (p.childNodes.length) p.append(elt('br')); p.append(...enLigne(lignes[i].trim())); i++; } while (i < lignes.length && lignes[i].trim() && !PUCE.test(lignes[i]) && !BLOC.test(lignes[i]) && !tableau(i)); r.push(p);
  }
  return r;
}

// ---------- La fenêtre ----------
// Elle flotte : on la déplace par son titre, on l'agrandit par son coin, et le bureau reste utilisable derrière. Elle garde sa place jusqu'à la fermeture de l'app.
let placeLecture = null; // { x, y }, en pixels dans la page
const borner = (v, min, max) => Math.max(min, Math.min(max, v)), hautPage = () => document.body.getBoundingClientRect().top; // sous la barre du haut
function placerLecture(x, y) { // son titre reste toujours attrapable
  placeLecture = { x: borner(x, 96 - lecture.offsetWidth, innerWidth - 96), y: borner(y, hautPage(), innerHeight - 48) };
  lecture.style.left = placeLecture.x + 'px'; lecture.style.top = placeLecture.y + 'px';
}
function rentrerLecture() { // entière à l'écran, quand son contenu change
  if (!lecture.open) return; const { x, y } = placeLecture || { x: (innerWidth - lecture.offsetWidth) / 2, y: hautPage() + 24 };
  placerLecture(borner(x, 0, Math.max(0, innerWidth - lecture.offsetWidth)), borner(y, hautPage(), Math.max(hautPage(), innerHeight - lecture.offsetHeight - 8)));
}
function montrerLecture() { if (!lecture.open) lecture.show(); rentrerLecture(); }
addEventListener('resize', () => { if (lecture.open && placeLecture) placerLecture(placeLecture.x, placeLecture.y); });
{
  const tete = lecture.querySelector('.d-tete'); let prise = null;
  tete.addEventListener('pointerdown', e => { if (e.button || e.target.closest('button')) return; prise = { x: e.clientX - placeLecture.x, y: e.clientY - placeLecture.y }; tete.setPointerCapture(e.pointerId); });
  tete.addEventListener('pointermove', e => { if (prise) placerLecture(e.clientX - prise.x, e.clientY - prise.y); });
  tete.addEventListener('lostpointercapture', () => { prise = null; });
}
lecture.addEventListener('keydown', e => { if (e.key !== 'Escape' || e.isComposing) return; e.preventDefault(); lecture.close(); }); // le navigateur ne le fait que pour les fenêtres qui bloquent la page
function dessinerGestes() { // les boutons de la carte, sans « Lire »
  const q = lesTaches.find(q => q.id === lue), l = filDe === lue ? gestesFil(q) : q ? [...gestesDe(q).filter(([g]) => !/^(lire|accepter|refuser)$/.test(g)), ['suivre', 'Toute la conversation']] : [], bouton = ([g, t, a]) => { const b = elt('button', '', t); b.dataset.geste = g; if (a !== undefined) { b.dataset.valeur = a; if (a) b.title = 'Revient ' + retourA(a); } if (g === 'tardVu') b.setAttribute('aria-expanded', lectureTard); return b; };
  lectureGestes.replaceChildren(...l.map(bouton), ...(q && lectureTard ? [elt('div', 'gestes quand-tard', ...echeances(heure()).map(([t, a]) => bouton(['tard', t, a])))] : [])); lectureGestes.hidden = !l.length;
}
async function lireReponse(id) {
  const q = lesTaches.find(q => q.id === id), n = ++lectureN; if (!q) return; quitterFil(); lue = id; lectureTard = false; lecture.style.setProperty('--projet', nuance(teinte(q.projet)));
  parId('i-titre').textContent = q.nom; parId('i-info').replaceChildren(elt('span', 'proj', q.projet), ` · ${nomIA(q.equipe)} · ${q.verification ? 'Vérification bloquée' : q.panne ? panneDe(q) : q.type === 'question' ? 'Te demande' : q.attente ? 'En attente' : 'Fini'} · ${passe(heure() - q.t)}`);
  parId('i-demande').hidden = true; lectureCorps.replaceChildren(elt('p', 'i-note', 'Lecture…')); dessinerGestes(); montrerLecture(); poserReponse(id);
  let r; try { const x = DEMO ? null : await fetch('/api/lire?id=' + encodeURIComponent(id), { signal: AbortSignal.timeout(15000) }); r = DEMO ? lectureDemo(q) : x.ok ? await x.json() : null; } catch { r = null; } if (n !== lectureN || !lecture.open) return;
  const d = parId('i-demande'); d.hidden = !r?.demande; d.open = false; d.querySelector('summary span').textContent = (r?.demande || '').replace(/\s+/g, ' '); d.querySelector('p').textContent = r?.demande || '';
  const questions = r?.accord ? r.accord.questions : r?.questions; if (r?.accord && !questions) { dessinerAccord(r.accord); rentrerLecture(); return; }
  if (questions) { lectureCorps.replaceChildren(...miseEnForme(r.texte || ''), poserCartes(questions, r.accord?.cle)); montrerCarte(cartes.n); rentrerLecture(); if (document.activeElement !== champReponse) lectureCorps.focus({ preventScroll: true }); return; }
  lectureCorps.replaceChildren(...(r?.texte ? miseEnForme(r.texte) : [r && q.panne && elt('p', '', q.texte), elt('p', 'i-note', r ? "Il n'a rien écrit depuis ta demande." : "Le message n'a pas pu être lu. Ouvre la conversation.")].filter(Boolean))); rentrerLecture(); lectureCorps.scrollTop = 0; if (document.activeElement !== champReponse) lectureCorps.focus({ preventScroll: true });
}
lectureGestes.addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return; if (b.dataset.geste === 'tardVu') { lectureTard = !lectureTard; dessinerGestes(); lectureGestes.querySelector('[data-geste=tardVu]')?.focus(); return; }
  if (b.dataset.geste === 'suivre') { suivreAgent(lue); return; } if (filDe && /^(accepter|refuser|arreter)$/.test(b.dataset.geste)) { b.disabled = true; geste(lue, b.dataset.geste, Number(b.dataset.valeur) || undefined); return; } // le fil reste ouvert, et montre la suite
  const id = lue; lecture.close(); geste(id, b.dataset.geste, Number(b.dataset.valeur) || undefined);
});
parId('i-fermer').addEventListener('click', () => lecture.close());
lecture.addEventListener('close', () => { lectureN++; quitterFil(); document.querySelector(`#panneau [data-id="${CSS.escape(lue)}"]:is([data-geste=lire],[data-geste=suivre])`)?.focus({ preventScroll: true }); }); // la liste a pu être redessinée entre-temps

// ---------- Démo ----------
const questionsDemo = [{ titre: 'Version', question: 'Quelle version du menu je garde ?', plusieurs: false, choix: [{ nom: 'A, en plein écran', detail: 'Le jeu est caché. Plus lisible à la manette.' }, { nom: 'B, sur le côté', detail: 'Le jeu reste visible, assombri.', apercu: '┌──────┬───────────────┐\n│ Menu │      jeu      │\n└──────┴───────────────┘' }] }, { titre: 'Touches', question: 'Quelles touches ouvrent le menu ?', plusieurs: true, choix: [{ nom: 'Échap' }, { nom: 'P' }, { nom: 'Start', detail: 'Sur la manette.' }] }];
const lectureDemo = q => q.texte === questionsDemo[0].question ? { demande: 'Ajoute un menu de pause.', texte: 'Les deux versions sont prêtes. Il me manque **deux choix** pour finir.', questions: questionsDemo } : ({ demande: 'Ajoute un menu de pause, avec la manette et le clavier. Garde la musique pendant la pause.', texte: `${q.texte}\n\n## Ce qui change\n\n1. **Menu de pause** : \`Échap\` ou *Start* l'ouvre.\n2. La musique continue, plus bas :\n   - volume à 40 %\n   - retour en 0,3 s\n\n| Essai | Résultat |\n|---|---|\n| Clavier | réussi |\n| Manette | à essayer |\n\n\`\`\`js\nfunction pause() {\n  musique.volume = 0.4;\n}\n\`\`\`\n\n> La manette n'a pas été branchée pendant les essais.\n\nLe code est dans [pause.js](src/pause.js:12).` });
