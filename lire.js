'use strict';
// La fenêtre d'un agent (fil.js) : la mise en forme de son message, sa place et ses boutons.
// Chargé avant bureau.js. Tout passe par du texte, jamais par du HTML.
const lecture = parId('lire'), lectureCorps = parId('i-corps'), lectureGestes = parId('i-gestes'); let lue = '', lectureTard = false;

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
// Elle flotte : on la déplace par son titre, on l'agrandit par son coin, et le bureau reste utilisable derrière.
// En Sérieux, elle est ancrée à droite et suit la ligne choisie (serieux.js). Ailleurs, sans place choisie, elle se colle à gauche de la liste. Déplacée, elle garde sa place, même après un redémarrage (« fenetre », dans suivi.rs).
let placeLecture = null; // { x, y }, en pixels dans la page
let placeGardee; // { cote, x, y } : x depuis le bord gauche ou droit, le plus proche, et y sous la barre du haut ; null : collée à la liste ; undefined : pas encore lue
const borner = (v, min, max) => Math.max(min, Math.min(max, v)), hautPage = () => document.body.getBoundingClientRect().top; // sous la barre du haut
function placerLecture(x, y) { // son titre reste toujours attrapable
  placeLecture = { x: borner(x, 96 - lecture.offsetWidth, innerWidth - 96), y: borner(y, hautPage(), innerHeight - 48) };
  lecture.style.left = placeLecture.x + 'px'; lecture.style.top = placeLecture.y + 'px';
}
function placeParDefaut() { // offsetLeft : la place de la liste une fois son animation finie
  const voisin = document.body.dataset.onglet && document.body.dataset.onglet !== 'bureau' ? null : parId(replie ? 'deplier' : 'panneau');
  const bord = !voisin?.offsetWidth ? innerWidth : voisin.offsetParent.getBoundingClientRect().left + voisin.offsetLeft;
  return { x: Math.max(8, bord - 16 - lecture.offsetWidth), y: hautPage() + 16 };
}
const placeVoulue = () => !placeGardee ? placeParDefaut() : { x: placeGardee.cote === 'droite' ? innerWidth - placeGardee.x - lecture.offsetWidth : placeGardee.x, y: hautPage() + placeGardee.y };
function garderPlace() { // lâchée tout près de la liste, elle s'y recolle
  const { x, y } = placeLecture, d = placeParDefaut(), droite = innerWidth - x - lecture.offsetWidth;
  placeGardee = Math.abs(x - d.x) <= 24 && Math.abs(y - d.y) <= 24 ? null : { cote: droite < x ? 'droite' : 'gauche', x: Math.round(Math.min(x, droite)), y: Math.round(y - hautPage()) };
  if (!placeGardee) rentrerLecture(); envoyer('fenetre', '', placeGardee);
}
function rentrerLecture() { // entière à l'écran, quand son contenu change
  if (!lecture.open) return; const { x, y } = placeVoulue();
  placerLecture(borner(x, 0, Math.max(0, innerWidth - lecture.offsetWidth)), borner(y, hautPage(), Math.max(hautPage(), innerHeight - lecture.offsetHeight - 8)));
}
function montrerLecture(discret) { if (!lecture.open) { const avant = document.activeElement; lecture.show(); if (discret) avant && avant !== document.body && avant.isConnected ? avant.focus({ preventScroll: true }) : document.activeElement?.blur(); } rentrerLecture(); }
addEventListener('resize', rentrerLecture);
{
  const tete = lecture.querySelector('.d-tete'); let prise = null, bouge = false;
  tete.addEventListener('pointerdown', e => { if (SERIEUX || e.button || e.target.closest('button')) return; prise = { x: e.clientX - placeLecture.x, y: e.clientY - placeLecture.y, x0: e.clientX, y0: e.clientY }; bouge = false; tete.setPointerCapture(e.pointerId); });
  tete.addEventListener('pointermove', e => { if (!prise || !bouge && Math.hypot(e.clientX - prise.x0, e.clientY - prise.y0) < 5) return; bouge = true; placerLecture(e.clientX - prise.x, e.clientY - prise.y); });
  tete.addEventListener('lostpointercapture', () => { prise = null; if (bouge && lecture.open) garderPlace(); bouge = false; });
}
lecture.addEventListener('keydown', e => { if (e.key !== 'Escape' || e.isComposing) return; e.preventDefault(); if (SERIEUX && lectureTard) { lectureTard = false; dessinerGestes(); lectureGestes.querySelector('[data-geste=tardVu]')?.focus(); } else fermerLecture(); }); // le navigateur ne le fait que pour les fenêtres qui bloquent la page
function dessinerGestes() {
  const q = lesTaches.find(q => q.id === lue), l = gestesFil(q), bouton = ([g, t, a]) => { const b = elt('button', '', t); b.dataset.geste = g; if (a !== undefined) { b.dataset.valeur = a; if (a && g === 'tard') b.title = 'Revient ' + retourA(a); } if (g === 'tardVu') b.setAttribute('aria-expanded', lectureTard); return b; };
  lectureGestes.replaceChildren(...l.map(bouton), ...(q && lectureTard ? [elt('div', 'gestes quand-tard', ...echeances(heure()).map(([t, a]) => bouton(['tard', t, a])))] : [])); lectureGestes.hidden = !l.length;
}
lectureGestes.addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return; if (b.dataset.geste === 'tardVu') { lectureTard = !lectureTard; dessinerGestes(); lectureGestes.querySelector('[data-geste=tardVu]')?.focus(); return; }
  if (/^(accepter|refuser|arreter)$/.test(b.dataset.geste)) { b.disabled = true; geste(lue, b.dataset.geste, Number(b.dataset.valeur) || undefined); return; } // la fenêtre reste ouverte, et montre la suite
  const id = lue; if (SERIEUX) { lectureTard = false; dessinerGestes(); } else lecture.close(); // ancrée, elle suit sa ligne
  geste(id, b.dataset.geste, Number(b.dataset.valeur) || undefined);
});
parId('i-fermer').addEventListener('click', fermerLecture);
lecture.addEventListener('close', () => {
  if (lecture.open) return; // une autre fiche est déjà ouverte quand l’événement arrive
  quitterFil(); if (SERIEUX) { if (document.activeElement === document.body) parId('listes').querySelector(`.corps[data-id="${CSS.escape(lue)}"]`)?.focus({ preventScroll: true }); return; }
  document.querySelector(`#panneau [data-id="${CSS.escape(lue)}"]:is([data-geste=repondre],[data-geste=suivre])`)?.focus({ preventScroll: true }); // la liste a pu être redessinée entre-temps
});
