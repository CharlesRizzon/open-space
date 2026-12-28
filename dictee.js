'use strict';
// Dicter, dans « Nouvelle tâche » et dans « Répondre » : un clic pour parler, un autre pour finir. Whisper transcrit sur ce PC (dictee.rs).
const DUREE_MAX = 10 * 60; // en secondes
const zoneTache = { fenetre: lanceur, champ, dicter: parId('l-dicter'), dit: parId('l-voix'), saisie: parId('l-saisie'), boutons: ['l-lancer', 'l-garder', 'l-demarrer'] };
let zoneVoix = zoneTache; // là où l'on dicte : une seule à la fois
let ecoute = null, transcrit = null; // ecoute : le micro ouvert ; transcrit : la transcription en cours
const direVoix = (...c) => zoneVoix.dit.replaceChildren(...c), nommerDicter = t => { zoneVoix.dicter.lastElementChild.textContent = t; };
const apiDictee = async (url, corps, type) => { const r = await fetch(url, corps === undefined ? {} : { method: 'POST', headers: { 'Content-Type': type || 'application/json' }, body: type ? corps : JSON.stringify(corps) }); if (!r.ok) throw new Error((await r.json().catch(() => null))?.erreur || 'le moteur ne répond pas'); return r.json(); };
const enGo = o => (o / 1e9).toLocaleString('fr', { maximumFractionDigits: 1 }) + ' Go';

async function commencerDictee() {
  if (DEMO) { ecrireDictee('Corrige le bug de la barre de vie.'); return; }
  const moi = ecoute = { morceaux: [] }; direVoix();
  try {
    const e = await apiDictee('/api/dictee'); if (ecoute !== moi) return;
    if (e.etat !== 'prete') { ecoute = null; montrerInstallation(e); return; }
    apiDictee('/api/dictee', { geste: 'preparer' }).catch(() => {}); // le modèle se charge pendant qu'on parle
    const flux = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: false, noiseSuppression: false, autoGainControl: true } }); // Whisper comprend mieux une voix non filtrée
    if (ecoute !== moi) { flux.getTracks().forEach(p => p.stop()); return; }
    moi.flux = flux; moi.micro = new MediaRecorder(flux); moi.micro.ondataavailable = d => moi.morceaux.push(d.data); moi.micro.onerror = () => finirDictee(); flux.getTracks()[0].onended = () => { if (ecoute === moi) finirDictee(); }; // micro débranché : on garde ce qui est dit
    moi.micro.start(1000); const debut = Date.now(), dire = () => { const s = Math.floor((Date.now() - debut) / 1000); nommerDicter(`Terminer ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`); if (s >= DUREE_MAX) finirDictee(); };
    zoneVoix.dicter.classList.add('ecoute'); dire(); moi.minuteur = setInterval(dire, 250);
  } catch (e) {
    if (ecoute !== moi) return; fermerMicro();
    direVoix(e.name === 'NotAllowedError' ? 'Windows bloque le micro : Paramètres, Confidentialité et sécurité, Microphone, puis autorise les applications de bureau.' : e.name === 'NotFoundError' ? 'Aucun micro trouvé. Branche-en un et réessaie.' : e.name === 'NotReadableError' ? 'Le micro ne répond pas. Une autre app le garde peut-être.' : `La dictée n'a pas démarré : ${e.message}.`);
  }
}
function fermerMicro() { const e = ecoute; ecoute = null; if (!e) return; clearInterval(e.minuteur); e.flux?.getTracks().forEach(p => { p.onended = null; p.stop(); }); zoneVoix.dicter.classList.remove('ecoute'); nommerDicter('Dicter'); }

// La promesse se termine quand le texte est dans le champ.
function finirDictee() {
  const e = ecoute; if (!e) return transcrit?.fin; if (!e.micro) { fermerMicro(); return; }
  const moi = transcrit = {}; zoneVoix.dicter.setAttribute('aria-busy', 'true');
  return moi.fin = (async () => {
    try {
      if (e.micro.state !== 'inactive') await new Promise(r => { e.micro.onstop = r; e.micro.stop(); });
      fermerMicro(); nommerDicter('Transcription…');
      const texte = (await apiDictee('/api/dictee/voix', await enPcm(new Blob(e.morceaux, { type: e.micro.mimeType })), 'application/octet-stream')).texte; if (transcrit !== moi) return;
      if (texte) ecrireDictee(texte); else direVoix("Je n'ai rien entendu. Vérifie le micro choisi dans Windows : Paramètres, Système, Son.");
    } catch (x) { if (transcrit === moi) direVoix(`La dictée n'a pas pu être transcrite : ${x.message}.`); }
    finally { if (transcrit === moi) { transcrit = null; reposerDicter(); } }
  })();
}
function reposerDicter() { zoneVoix.dicter.removeAttribute('aria-busy'); nommerDicter('Dicter'); }
async function enPcm(blob) { // 16 000 échantillons par seconde, une voie : ce que Whisper attend
  const c = new OfflineAudioContext(1, 1, 16_000), son = (await c.decodeAudioData(await blob.arrayBuffer())).getChannelData(0), pcm = new Int16Array(son.length);
  for (let i = 0; i < son.length; i++) pcm[i] = Math.max(-1, Math.min(1, son[i])) * 32767; return pcm.buffer;
}
function ecrireDictee(texte) { // à la place du curseur, comme si on l'avait tapé : Ctrl + Z l'enlève
  const { champ } = zoneVoix; champ.focus(); const avant = champ.value.slice(0, champ.selectionStart), apres = champ.value.slice(champ.selectionEnd);
  const t = (/\S$/.test(avant) ? ' ' : '') + texte + (/^[^\s.,;:!?)]/.test(apres) ? ' ' : ''); if (document.activeElement !== champ || !document.execCommand('insertText', false, t)) { champ.setRangeText(t, champ.selectionStart, champ.selectionEnd, 'end'); champ.dispatchEvent(new Event('input')); }
}

// ---------- La première fois ----------
let suiviDictee = 0;
function montrerInstallation(e) {
  clearTimeout(suiviDictee);
  if (e.etat === 'absente') {
    const b = elt('button', '', `Télécharger (${enGo(e.octets)})`); b.addEventListener('click', () => { apiDictee('/api/dictee', { geste: 'installer' }).then(montrerInstallation, x => direVoix(`Le téléchargement n'a pas démarré : ${x.message}.`)); zoneVoix.champ.focus(); });
    direVoix(e.erreur ? `L'installation s'est arrêtée : ${e.erreur}. Elle reprendra où elle en était.` : "Ta voix sera transcrite sur ce PC, sans en sortir. Il faut d'abord télécharger Whisper, une seule fois.", b); return;
  }
  if (e.etat === 'prete') { direVoix('La dictée est prête : clique sur « Dicter » et parle.'); return; }
  direVoix(e.etat === 'preparation' ? 'Préparation de la dictée, une minute environ…' : `Téléchargement de la dictée : ${e.pct} %. Tu peux fermer cette fenêtre.`);
  suiviDictee = setTimeout(() => { if (zoneVoix.fenetre.open) apiDictee('/api/dictee').then(montrerInstallation, x => direVoix(`Le téléchargement ne répond plus : ${x.message}.`)); }, 1000);
}

// Au premier accueil, l'installation part toute seule et se suit en bas de la fenêtre. « Revoir l'accueil » ne télécharge rien.
async function installerAccueil(premier) {
  const dit = parId('b-voix'); dit.textContent = ''; if (DEMO) { direAccueil({ etat: 'telechargement', pct: 42, octets: 2.4e9 }); return; }
  try {
    let e = await apiDictee('/api/dictee'); if (e.etat === 'prete' || e.etat === 'absente' && !premier) return;
    if (e.etat === 'absente') e = await apiDictee('/api/dictee', { geste: 'installer' });
    for (; accueil.open; e = await apiDictee('/api/dictee')) { direAccueil(e); if (e.etat === 'prete' || e.etat === 'absente') return; await new Promise(r => setTimeout(r, 1000)); }
  } catch (x) { dit.textContent = `La dictée ne s'installe pas : ${x.message}. « Dicter », dans « Nouvelle tâche », réessaiera.`; }
}
function direAccueil(e) {
  parId('b-voix').textContent = e.etat === 'prete' ? 'Dictée prête : « Dicter », dans « Nouvelle tâche », écrit ce que tu dis.' : e.etat === 'preparation' ? 'Dictée : préparation, une minute environ…'
    : e.etat === 'absente' ? `La dictée n'est pas installée : ${e.erreur || 'arrêt inattendu'}. « Dicter », dans « Nouvelle tâche », reprendra là où elle en est.`
    : `Dictée : téléchargement${e.octets ? ` de ${enGo(e.octets)}` : ''}, ${e.pct} %. Il continue si tu fermes l'accueil, pas si tu quittes l'app.`;
}

// ---------- Avec le reste de la fenêtre ----------
const dicteeEnCours = () => !!(ecoute || transcrit);
function abandonnerDictee(fenetre) { if (zoneVoix.fenetre !== fenetre) return; fermerMicro(); transcrit = null; reposerDicter(); direVoix(); clearTimeout(suiviDictee); }
// Entrée finit la dictée, pour relire avant d'ouvrir. Un clic sur « Ouvrir » ou « Garder » attend le texte.
function brancherDictee(z) {
  z.dicter.addEventListener('mousedown', e => e.preventDefault()); // le curseur reste où il est dans le champ
  const ici = () => dicteeEnCours() && zoneVoix === z; // la conversation suivie reste ouverte derrière « Nouvelle tâche »
  z.dicter.addEventListener('click', async () => { z.champ.focus(); if (dicteeEnCours() && zoneVoix !== z) { await finirDictee(); if (!z.fenetre.open) return; z.champ.focus(); } if (transcrit) return; if (ecoute) finirDictee(); else { zoneVoix = z; commencerDictee(); } });
  z.saisie.addEventListener('keydown', e => { if (e.key !== 'Enter' || e.shiftKey || !ici()) return; e.preventDefault(); e.stopPropagation(); finirDictee(); }, true);
  for (const id of z.boutons) parId(id).addEventListener('click', async e => { if (!ici()) return; e.preventDefault(); e.stopImmediatePropagation(); await finirDictee(); if (z.fenetre.open && !z.dit.textContent) parId(id).click(); }, true);
  z.fenetre.addEventListener('close', () => abandonnerDictee(z.fenetre));
}
brancherDictee(zoneTache);
