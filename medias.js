'use strict';
// Photos et vidéos d'un agent : quelques vignettes sous sa ligne, et une fenêtre pour les voir en grand.
// Chargé avant bureau.js, qui appelle poserMedias à chaque dessin de la liste. La fiche d'un agent les montre (fil.js) ; sa carte, en Fun et en Jeu, dit seulement combien il y en a.
const VIGNETTES = 4, bandes = new Map(); // id -> { t, vu, medias, total, bande }
const adresse = m => m.url || `/api/media?cle=${m.cle}&v=${m.v}`;
const combien = l => { const v = l.filter(m => m.type === 'video').length, p = l.length - v, mot = (n, x) => n && `${n} ${x}${n > 1 ? 's' : ''}`; return [mot(p, 'photo'), mot(v, 'vidéo')].filter(Boolean).join(' et '); };
function vignette(m, i) {
  const b = elt('button', 'media ' + m.type); b.dataset.media = i; b.title = m.nom; b.setAttribute('aria-label', `Voir ${m.nom}`);
  const sans = () => b.replaceChildren(elt('span', 'm-ext', m.ext.toUpperCase())); if (!m.visible) { sans(); return b; }
  const x = elt(m.type === 'video' ? 'video' : 'img'); x.addEventListener('error', sans);
  if (m.type === 'video') { x.muted = true; x.preload = 'metadata'; x.tabIndex = -1; x.src = adresse(m) + '#t=0.1'; } else { x.loading = 'lazy'; x.decoding = 'async'; x.alt = ''; x.draggable = false; x.src = adresse(m); }
  b.append(x); return b;
}
// Copier une photo, pour la coller dans Discord ou ailleurs. Windows n'accepte que du PNG : les autres formats sont convertis. Une vidéo ne se copie pas.
const copiable = m => m.type === 'image' && m.visible, COPIE_ICI = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 9h11v11H9zM5 15H4V4h11v1"/></svg>', COPIE_OUI = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>', COPIE_NON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 7l10 10M17 7L7 17"/></svg>';
async function enPng(m) {
  const x = new Image(); x.src = adresse(m); await x.decode(); const c = elt('canvas'); c.width = x.naturalWidth; c.height = x.naturalHeight; c.getContext('2d').drawImage(x, 0, 0, c.width, c.height);
  return new Promise((oui, non) => c.toBlob(b => { c.width = c.height = 0; b ? oui(b) : non(new Error('photo trop grande')); }, 'image/png'));
}
async function copierPhoto(m) { try { await navigator.clipboard.write([new ClipboardItem({ 'image/png': enPng(m) })]); return true; } catch { return false; } } // la promesse part telle quelle : attendre avant perdrait le clic, et le droit de copier
function boutonCopier(m, i) {
  const b = elt('button', 'm-copier'); b.dataset.copier = i; b.innerHTML = COPIE_ICI; b.title = "Copier l'image"; b.setAttribute('aria-label', `Copier ${m.nom}`); return b;
}
async function copierVignette(m, b) {
  const ok = await copierPhoto(m); b.innerHTML = ok ? COPIE_OUI : COPIE_NON; b.title = ok ? 'Image copiée' : "L'image n'a pas pu être copiée"; b.setAttribute('aria-label', b.title); b.classList.add('dit');
  clearTimeout(b.minuteur); b.minuteur = setTimeout(() => { b.innerHTML = COPIE_ICI; b.title = "Copier l'image"; b.setAttribute('aria-label', `Copier ${m.nom}`); b.classList.remove('dit'); }, 1800);
}
function dessinerBande(d) {
  const l = d.medias.slice(0, VIGNETTES), reste = d.total - l.length, actif = d.bande.contains(document.activeElement) && document.activeElement.dataset, cours = actif && (actif.copier ? `[data-copier="${actif.copier}"]` : `[data-media="${actif.media}"]`);
  d.bande.hidden = !l.length; d.bande.replaceChildren(...l.map((m, i) => elt('div', 'm-case', vignette(m, i), copiable(m) && !(reste && i === l.length - 1) && boutonCopier(m, i)))); d.bande.setAttribute('aria-label', combien(d.medias));
  if (reste) { const b = d.bande.lastChild.firstChild; b.append(elt('span', 'm-reste', `+${reste}`)); b.title = 'Tout voir'; b.setAttribute('aria-label', `Voir les ${reste} autres`); }
  if (d.compte) d.compte.textContent = d.total > d.medias.length ? `${d.total} photos et vidéos` : combien(d.medias);
  if (cours) d.bande.querySelector(cours)?.focus({ preventScroll: true });
}
async function chargerMedias(id, d) {
  if (Date.now() - d.t < 9000) return;
  const zone = d.compte || d.bande;
  if (!d.t) poserSquelette(zone, d.compte ? 'sq-compte' : 'sq-images', d.compte ? 1 : VIGNETTES);
  d.t = Date.now(); let r;
  try { r = DEMO ? mediasDemo(id) : await (await fetch('/api/medias?id=' + encodeURIComponent(id), { signal: AbortSignal.timeout(20000) })).json(); } catch { r = null; } // au prochain passage
  retirerSquelette(zone);
  if (!r?.medias && !d.vu) d.bande.hidden = true;
  const vu = JSON.stringify(r); if (!r?.medias || vu === d.vu) return; Object.assign(d, r, { vu }); dessinerBande(d);
}
function nouvelleBande() {
  const d = { t: 0, vu: '', medias: [], total: 0, bande: elt('div', 'medias') }; d.bande.hidden = true; d.bande.setAttribute('role', 'group');
  d.bande.addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; e.stopPropagation(); if (b.dataset.copier) copierVignette(d.medias[+b.dataset.copier], b); else voir(d.medias, +b.dataset.media, d.total); }); return d;
}
function poserMedias(zone) {
  for (const bref of zone.querySelectorAll('.bref')) {
    const { id } = bref.dataset; let d = bandes.get(id);
    if (!d) { if (bandes.size > 60) bandes.clear(); d = nouvelleBande(); d.compte = elt('span'); bandes.set(id, d); }
    if (d.compte.parentNode !== bref) bref.append(d.compte);
    chargerMedias(id, d);
  }
}
setInterval(() => { if (!document.hidden) poserMedias(parId('listes')); }, 10000); // un agent au travail en fabrique d'autres

// ---------- En grand ----------
const visionneuse = parId('visionneuse'), planche = parId('v-image'), rangee = parId('v-rangee'), copieur = parId('v-copier'); let montres = [], ici = 0, finCopie = 0;
function voir(l, i, total = l.length) {
  montres = l; rangee.replaceChildren(...l.map(vignette)); rangee.hidden = l.length < 2; parId('v-plus').textContent = total > l.length ? `Les ${l.length} plus récentes, sur ${total}.` : '';
  if (!visionneuse.open) visionneuse.showModal(); agrandir(i);
}
function agrandir(i) {
  ici = (i + montres.length) % montres.length; const m = montres[ici], rate = () => { copieur.hidden = true; planche.replaceChildren(elt('p', '', m.visible ? "Ce fichier a disparu, ou son format ne peut pas s'afficher ici." : `Un fichier ${m.ext.toUpperCase()} ne peut pas s'afficher ici. Ouvre son dossier pour le voir.`)); };
  parId('v-nom').textContent = m.nom; parId('v-nom').title = `${m.dossier}\\${m.nom}`; parId('v-rang').textContent = montres.length > 1 ? `${ici + 1} sur ${montres.length}` : ''; parId('v-info').textContent = m.dossier; tenue = null; Object.assign(loupe, { z: 1, x: 0, y: 0 }); planche.classList.remove('zoom', 'tenue');
  clearTimeout(finCopie); copieur.textContent = 'Copier'; copieur.hidden = !copiable(m);
  for (const id of ['v-avant', 'v-apres']) parId(id).hidden = montres.length < 2;
  if (!m.visible) rate(); else {
    const x = elt(m.type === 'video' ? 'video' : 'img'); x.addEventListener('error', rate); if (m.type === 'video') { x.controls = x.autoplay = x.loop = true; } else { x.alt = m.nom; x.draggable = false; } x.src = adresse(m); planche.replaceChildren(x);
  }
  for (const b of rangee.children) b.setAttribute('aria-current', +b.dataset.media === ici); rangee.children[ici]?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}
// Molette : zoomer là où pointe la souris. Clic gauche maintenu : déplacer la photo. Simple clic : taille réelle, ou ajustée.
const loupe = { z: 1, x: 0, y: 0 }; let tenue = null; // z : 1 quand la photo tient dans la fenêtre ; x, y : son décalage depuis le centre
const photo = () => planche.firstChild?.tagName === 'IMG' ? planche.firstChild : null, reelle = p => p.naturalWidth / p.offsetWidth || 1; // reelle : le zoom où un pixel de la photo en vaut un de la page
function placerPhoto() { // la photo ne quitte jamais la fenêtre
  const p = photo(); if (!p) return; const borne = (v, taille, place) => { const m = Math.max(0, (taille * loupe.z - place) / 2); return Math.max(-m, Math.min(m, v)); };
  loupe.x = borne(loupe.x, p.offsetWidth, planche.clientWidth); loupe.y = borne(loupe.y, p.offsetHeight, planche.clientHeight);
  p.style.transform = loupe.z === 1 ? '' : `translate(${loupe.x}px, ${loupe.y}px) scale(${loupe.z})`; planche.classList.toggle('zoom', loupe.z > 1);
}
function zoomerPhoto(z, e) { // e : la souris, ou rien pour le centre
  const p = photo(); if (!p?.offsetWidth) return; const r = planche.getBoundingClientRect(), u = e ? e.clientX - r.left - r.width / 2 : 0, v = e ? e.clientY - r.top - r.height / 2 : 0;
  z = Math.max(1, Math.min(Math.max(8, reelle(p) * 4), z)); if (z < 1.01) z = 1; const k = z / loupe.z; loupe.x = u - (u - loupe.x) * k; loupe.y = v - (v - loupe.y) * k; loupe.z = z; placerPhoto();
}
planche.addEventListener('wheel', e => { if (!photo()) return; e.preventDefault(); zoomerPhoto(loupe.z * Math.exp(-Math.max(-240, Math.min(240, e.deltaY * (e.deltaMode ? 32 : 1))) * .002), e); }, { passive: false });
planche.addEventListener('pointerdown', e => { if (e.button || !photo()) return; tenue = { x: e.clientX, y: e.clientY, bouge: false, sur: e.target === photo() }; planche.setPointerCapture(e.pointerId); });
planche.addEventListener('pointermove', e => {
  if (!tenue) return; const dx = e.clientX - tenue.x, dy = e.clientY - tenue.y; if (!tenue.bouge && Math.hypot(dx, dy) < 5) return;
  tenue.bouge = true; tenue.x = e.clientX; tenue.y = e.clientY; planche.classList.add('tenue'); loupe.x += dx; loupe.y += dy; placerPhoto();
});
planche.addEventListener('pointerup', e => { if (tenue && !tenue.bouge && tenue.sur) { const p = photo(), n = p && reelle(p); if (p) zoomerPhoto(loupe.z > 1 ? 1 : n > 1.05 ? n : 2, e); } });
for (const n of ['pointerup', 'pointercancel']) planche.addEventListener(n, () => { tenue = null; planche.classList.remove('tenue'); });
new ResizeObserver(placerPhoto).observe(planche);
rangee.addEventListener('click', e => { const b = e.target.closest('button'); if (b) agrandir(+b.dataset.media); });
parId('v-avant').addEventListener('click', () => agrandir(ici - 1)); parId('v-apres').addEventListener('click', () => agrandir(ici + 1));
parId('v-fermer').addEventListener('click', () => visionneuse.close()); visionneuse.addEventListener('close', () => { planche.replaceChildren(); rangee.replaceChildren(); }); // la vidéo s'arrête
parId('v-dossier').addEventListener('click', async () => { if (!await envoyer('montrerMedia', montres[ici].cle)) parId('v-info').textContent = "Le dossier n'a pas pu être ouvert."; });
async function copierIci() { const m = montres[ici]; if (!m || !copiable(m)) return; const ok = await copierPhoto(m); if (montres[ici] !== m) return; copieur.textContent = ok ? 'Copié' : 'Réessaie'; clearTimeout(finCopie); finCopie = setTimeout(() => { copieur.textContent = 'Copier'; }, 1800); }
copieur.addEventListener('click', copierIci);
visionneuse.addEventListener('keydown', e => { if (e.target.tagName === 'VIDEO') return; if (e.ctrlKey && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'c') { if (e.repeat || String(getSelection())) return; e.preventDefault(); void copierIci(); return; } const d = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (d && montres.length > 1) { e.preventDefault(); agrandir(ici + d); } else if (/^[+=0-]$/.test(e.key) && !e.ctrlKey) zoomerPhoto(e.key === '0' ? 1 : loupe.z * (e.key === '-' ? 1 / 1.35 : 1.35)); });

// ---------- Démo ----------
function mediasDemo(id) {
  if (new URLSearchParams(location.search).get('demo')==='clairiere') return {medias:[],total:0};
  const n = +id.replace(/\D/g, '') % 7, l = Array.from({ length: n }, (_, i) => ({ cle: '', nom: `Vue-${i + 1}.png`, dossier: 'D:\\Démo', type: 'image', ext: 'png', visible: i !== 2, v: 0, url: `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="900"><rect width="1600" height="900" fill="hsl(${(n * 50 + i * 40) % 360} 50% 45%)"/><circle cx="${300 + i * 200}" cy="420" r="220" fill="hsl(${(n * 50 + i * 40 + 60) % 360} 70% 70%)"/></svg>`)}` }));
  return { medias: l, total: l.length };
}
