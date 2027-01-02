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
// Ancrée à droite, elle suit l'agent choisi (detailler, dans serieux.js). En Sérieux, elle est à côté du tableau. En Fun et en Jeu, elle prend la place de la liste, et « Toutes les tâches » y ramène.
function montrerLecture(discret) {
  if (lecture.open) return; const avant = document.activeElement; lecture.show();
  if (discret) avant && avant !== document.body && avant.isConnected ? avant.focus({ preventScroll: true }) : document.activeElement?.blur();
}
lecture.addEventListener('keydown', e => { if (e.key !== 'Escape' || e.isComposing) return; e.preventDefault(); if (lectureTard) { lectureTard = false; dessinerGestes(); lectureGestes.querySelector('[data-geste=tardVu]')?.focus(); } else fermerLecture(); }); // le navigateur ne le fait que pour les fenêtres qui bloquent la page
// En Sérieux, la fiche et le tableau se partagent la largeur. Le CSS borne le choix selon la fenêtre et le thème.
{
  const bord = parId('i-largeur'), style = document.documentElement.style;
  const regler = largeur => style.setProperty('--l-choisie', largeur + 'px');
  const retablir = () => style.removeProperty('--l-choisie');
  let depart, pointeur;
  bord.addEventListener('pointerdown', e => {
    if (e.button || !e.isPrimary || pointeur !== undefined) return;
    pointeur = e.pointerId;
    depart = e.clientX + lecture.offsetWidth;
    bord.setPointerCapture(pointeur);
  });
  bord.addEventListener('pointermove', e => {
    if (e.pointerId === pointeur) regler(depart - e.clientX);
  });
  bord.addEventListener('lostpointercapture', e => {
    if (e.pointerId !== pointeur) return;
    pointeur = undefined;
    // Au-delà d’une butée, retenir la largeur affichée, même si la fenêtre grandit ensuite.
    if (bord.offsetWidth && style.getPropertyValue('--l-choisie')) regler(lecture.offsetWidth);
  });
  bord.addEventListener('dblclick', retablir);
  bord.addEventListener('keydown', e => {
    if (e.key === 'Enter') retablir();
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') regler(lecture.offsetWidth + (e.key === 'ArrowLeft' ? 20 : -20));
    else return;
    e.preventDefault(); e.stopPropagation();
  });
  function annoncerLargeur() {
    if (!bord.offsetWidth) return;
    bord.setAttribute('aria-valuenow', Math.round(100 * lecture.offsetWidth / innerWidth));
    bord.setAttribute('aria-valuetext', lecture.offsetWidth + ' pixels');
  }
  new ResizeObserver(annoncerLargeur).observe(lecture);
  window.addEventListener('resize', annoncerLargeur);
}

// En Fun et en Jeu : la place de l'agent dans sa liste, le précédent, le suivant, et la largeur.
let voisinsFil = [null, null];
function situerFil(listes = [], id = '') {
  const l = listes.flatMap(liste => nommes(liste).map((x, i) => ({ id: x.id, titre: liste[0], rang: [i + 1, nombreDe(liste)] }))), i = l.findIndex(x => x.id === id), ici = l[i], z = parId('i-rang');
  z.textContent = !ici ? '' : ici.titre === 'À traiter' ? `${ici.rang.join(' sur ')} à traiter` : `${ici.titre} · ${ici.rang.join('/')}`; z.title = z.textContent;
  voisinsFil = [i > 0 ? l[i - 1].id : null, i >= 0 && l[i + 1]?.id || null]; ['i-avant', 'i-apres'].forEach((b, n) => { parId(b).disabled = !voisinsFil[n]; });
}
['i-avant', 'i-apres'].forEach((b, n) => parId(b).addEventListener('click', () => { if (voisinsFil[n]) montrer(voisinsFil[n]); }));
parId('i-retour').addEventListener('click', () => { if (replie) ranger(false); fermerLecture(); });
parId('i-large').addEventListener('click', e => { const large = lecture.classList.toggle('large'), b = e.currentTarget; b.setAttribute('aria-pressed', large); b.title = large ? 'Réduire' : 'Élargir'; b.setAttribute('aria-label', b.title); });
function dessinerGestes() {
  const q = lesTaches.find(q => q.id === lue), l = gestesFil(q), bouton = ([g, t, a]) => { const b = elt('button', '', t); b.dataset.geste = g; if (a !== undefined) { b.dataset.valeur = a; if (a && g === 'tard') b.title = 'Revient ' + retourA(a); } if (g === 'tardVu') b.setAttribute('aria-expanded', lectureTard); return b; };
  lectureGestes.replaceChildren(...l.map(bouton), ...(q && lectureTard ? [elt('div', 'gestes quand-tard', ...echeances(heure()).map(([t, a]) => bouton(['tard', t, a])))] : [])); lectureGestes.hidden = !l.length;
}
lectureGestes.addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return; if (b.dataset.geste === 'tardVu') { lectureTard = !lectureTard; dessinerGestes(); lectureGestes.querySelector('[data-geste=tardVu]')?.focus(); return; }
  const id = lue, g = b.dataset.geste, valeur = Number(b.dataset.valeur) || undefined;
  if (/^(accepter|refuser|arreter)$/.test(g)) b.disabled = true; else { lectureTard = false; dessinerGestes(); }
  if (g === 'tard' && !SERIEUX) fermerLecture(); // remis à plus tard : retour à la liste. Sinon la fiche reste, et part avec sa ligne
  geste(id, g, valeur);
});
parId('i-fermer').addEventListener('click', fermerLecture);
lecture.addEventListener('close', () => {
  if (lecture.open) return; // une autre fiche est déjà ouverte quand l’événement arrive
  quitterFil(); if (document.activeElement === document.body) parId('listes').querySelector(`.corps[data-id="${CSS.escape(lue)}"]`)?.focus({ preventScroll: true }); // la liste a pu être redessinée entre-temps
});
