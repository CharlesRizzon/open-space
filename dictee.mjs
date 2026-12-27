// Dicter : Whisper transcrit la voix sur ce PC. Elle n'en sort pas et n'est jamais écrite sur le disque.
// Le moteur et le modèle sont téléchargés une seule fois, pendant l'installation d'Open Space, puis vérifiés avec leur empreinte.
// « node dictee.mjs installer » : ce que lance app/installer.ps1.
import fs from 'node:fs';
import path from 'node:path';
import net from 'node:net';
import { spawn, execFile } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { promisify } from 'node:util';

const lancer = promisify(execFile), SYSTEME = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32');
const MOTEURS = 'https://github.com/ggml-org/whisper.cpp/releases/download/b5907/', MODELES = 'https://huggingface.co/ggerganov/whisper.cpp/resolve/main/';
const VAD = { nom: 'silence.bin', url: 'https://huggingface.co/ggml-org/whisper-vad/resolve/main/ggml-silero-v5.1.2.bin', taille: 885_098, sha: '29940d98d42b91fbd05ce489f3ecf7c72f0a42f027e4875919a28fb4c04ea2cf' }; // repère la voix : sans lui, Whisper invente des phrases dans les silences
export const VERSIONS = {
  nvidia: { id: 'b5907-nvidia', disque: 4.5e9, options: ['-bs', '5'], fichiers: [
    { nom: 'moteur.zip', url: MOTEURS + 'whisper-bin-win-cuda-12.4.0-x64.zip', taille: 735_571_214, sha: '34f872ce724ca1ff0a4afca481853e5ee74250f8cb22153e499f953562846039' },
    { nom: 'modele.bin', url: MODELES + 'ggml-large-v3-turbo.bin', taille: 1_624_555_275, sha: '1fc70f774d38eb169993ac391eea357ef47c88757ef72ee5943879b7e8e2bc69' }, VAD] },
  processeur: { id: 'b5907-processeur', disque: 1e9, options: ['-ng', '-t', '8'], fichiers: [ // même modèle, allégé : plus lent, presque aussi précis
    { nom: 'moteur.zip', url: MOTEURS + 'whisper-bin-x64.zip', taille: 9_168_428, sha: 'ecca07b277d943e9b9f4712856a144b857271a6b333104e511e1988e80db582b' },
    { nom: 'modele.bin', url: MODELES + 'ggml-large-v3-turbo-q5_0.bin', taille: 574_041_195, sha: '394221709cd5ad1f40c46e6031ca61bce88931e6e088c188294c6d5a55ffa7e2' }, VAD] },
};
// « 16303, 621.40 » : mémoire en Mo et pilote. Le moteur demande un pilote récent et environ 2 Go libres.
export const versionPour = sortie => String(sortie).split('\n').some(l => { const [mo, pilote] = l.split(',').map(parseFloat); return mo >= 4000 && pilote >= 551; }) ? VERSIONS.nvidia : VERSIONS.processeur;

const empreinte = f => new Promise((ok, non) => { const h = createHash('sha256'); fs.createReadStream(f).on('data', d => h.update(d)).on('error', non).on('end', () => ok(h.digest('hex'))); });
const taille = f => { try { return fs.statSync(f).size; } catch { return 0; } };
// Reprend là où un téléchargement coupé s'était arrêté.
export async function telecharger({ url, taille: attendue, sha }, cible, avancer = () => {}) {
  if (taille(cible) === attendue) { avancer(attendue); return; } // déjà vérifié : il ne prend son nom qu'après
  const partiel = cible + '.partiel'; if (taille(partiel) > attendue) fs.rmSync(partiel);
  let recu = taille(partiel);
  if (recu < attendue) {
    const coupe = new AbortController(); let garde; const veiller = () => { clearTimeout(garde); garde = setTimeout(() => coupe.abort(new Error('la connexion ne répond plus')), 60_000); }; veiller();
    try {
      const r = await fetch(url, { headers: recu ? { Range: `bytes=${recu}-` } : {}, signal: coupe.signal }); if (!r.ok) throw new Error(`le site a répondu ${r.status}`);
      if (r.status !== 206) recu = 0; const f = await fs.promises.open(partiel, recu ? 'a' : 'w');
      try { for await (const d of r.body) { veiller(); await f.write(d); avancer(recu += d.length); if (recu > attendue) break; } } finally { await f.close(); }
    } finally { clearTimeout(garde); }
  }
  if (await empreinte(partiel) !== sha) { fs.rmSync(partiel); throw new Error('le fichier reçu est abîmé'); }
  fs.renameSync(partiel, cible); avancer(attendue);
}

const wav = pcm => { const h = Buffer.alloc(44); h.write('RIFF', 0); h.writeUInt32LE(36 + pcm.length, 4); h.write('WAVEfmt ', 8); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22); h.writeUInt32LE(16_000, 24); h.writeUInt32LE(32_000, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34); h.write('data', 36); h.writeUInt32LE(pcm.length, 40); return Buffer.concat([h, pcm]); };

// « petit robot » redevient « PetitRobot ». Un nom d'un seul mot est laissé tel quel : « tempo » n'est pas toujours le projet TEMPO.
export function recoller(texte, noms) {
  for (const nom of noms) {
    const l = nom.replace(/(\p{Ll})(\p{Lu})/gu, '$1 $2').split(/[\s_-]+/).filter(Boolean); if (l.length < 2) continue;
    texte = texte.replace(new RegExp(`(?<![\\p{L}\\p{N}])${l.map(m => m.replace(/[^\p{L}\p{N}]/gu, '\\$&')).join('[\\s_-]?')}(?![\\p{L}\\p{N}])`, 'giu'), () => nom);
  }
  return texte;
}

export function dictee(DONNEES, REPOS = 60_000) { // sans dictée pendant ce temps, Whisper rend la mémoire de la carte graphique. Il se recharge en une seconde environ, pendant qu'on parle
  const D = path.join(DONNEES, 'dictee'), PRET = path.join(D, 'pret.txt'), PID = path.join(D, 'pid.txt'), VERROU = path.join(D, 'installation.txt'), MOTS = path.join(DONNEES, 'mots.txt');
  let version = null, etape = '', recu = 0, erreur = '', ouvert = null, repos, enCours = Promise.resolve(), tenir;
  const choisir = async () => version ||= versionPour(await lancer(path.join(SYSTEME, 'nvidia-smi.exe'), ['--query-gpu=memory.total,driver_version', '--format=csv,noheader,nounits'], { windowsHide: true, timeout: 10_000 }).then(r => r.stdout, () => ''));
  const installee = () => { try { return Object.values(VERSIONS).find(v => v.id === fs.readFileSync(PRET, 'utf8')) || null; } catch { return null; } };
  const total = v => v.fichiers.reduce((s, f) => s + f.taille, 0), surDisque = v => v.fichiers.reduce((s, f) => s + (taille(path.join(D, f.nom)) || taille(path.join(D, f.nom + '.partiel'))), 0);
  // L'installeur et l'app ne téléchargent pas les mêmes fichiers en même temps : le premier tient le verrou et le rafraîchit. Laissé par un arrêt brutal, il expire.
  const ailleurs = () => { try { return !tenir && Date.now() - fs.statSync(VERROU).mtimeMs < 20_000; } catch { return false; } };
  const verrouiller = () => { fs.rmSync(VERROU, { force: true }); fs.writeFileSync(VERROU, '', { flag: 'wx' }); tenir = setInterval(() => { try { fs.utimesSync(VERROU, new Date(), new Date()); } catch { /* au prochain coup */ } }, 5000); tenir.unref(); };
  const liberer = () => { if (!tenir) return; clearInterval(tenir); tenir = null; try { fs.rmSync(VERROU, { force: true }); } catch { /* il expirera */ } };

  async function etat() {
    if (etape) return { etat: etape, pct: version ? Math.floor(recu / total(version) * 100) : 0, octets: version ? total(version) : 0 };
    if (installee()) return { etat: 'prete' };
    const v = await choisir(), octets = total(v); if (!ailleurs()) return { etat: 'absente', octets, erreur };
    const pct = Math.min(100, Math.floor(surDisque(v) / octets * 100)); return { etat: pct === 100 ? 'preparation' : 'telechargement', pct, octets };
  }

  function installer() { // la promesse se termine avec l'installation, réussie ou non : etat() dit ce qu'il en est
    if (etape || installee() || ailleurs()) return enCours; etape = 'telechargement'; recu = 0; erreur = '';
    return enCours = (async () => {
      fs.mkdirSync(D, { recursive: true }); verrouiller(); const v = await choisir();
      const { bavail, bsize } = fs.statfsSync(D);
      if (bavail * bsize + surDisque(v) < v.disque) throw new Error(`il faut ${(v.disque / 1e9).toLocaleString('fr')} Go libres sur le disque`);
      let avant = 0; for (const f of v.fichiers) { await telecharger(f, path.join(D, f.nom), n => { recu = avant + n; }); avant += f.taille; }
      etape = 'preparation'; const zip = path.join(D, 'moteur.zip');
      await lancer(path.join(SYSTEME, 'tar.exe'), ['-xf', 'moteur.zip', 'Release/whisper-server.exe', 'Release/*.dll'], { cwd: D, windowsHide: true });
      await demarrer(v); await demander(Buffer.alloc(32_000), 'Claude.', false); // la carte graphique prépare le moteur une fois pour toutes : jusqu'à une minute
      fs.writeFileSync(PRET, v.id); fs.rmSync(zip, { force: true });
    })().catch(e => { arreter(); erreur = e.cause?.code === 'ENOTFOUND' ? 'pas de connexion à Internet' : e.message; }).finally(() => { liberer(); etape = ''; });
  }

  // Un petit serveur, sur ce PC seulement, à une adresse que nous seuls connaissons.
  function demarrer(v = installee()) {
    clearTimeout(repos); if (!v) return Promise.reject(new Error('Whisper manque')); if (ouvert) return ouvert.pret;
    const moi = ouvert = {}; moi.pret = (async () => {
      try { const n = Number(fs.readFileSync(PID, 'utf8')); if (n) await lancer(path.join(SYSTEME, 'taskkill.exe'), ['/F', '/FI', `PID eq ${n}`, '/FI', 'IMAGENAME eq whisper-server.exe'], { windowsHide: true }); } catch { /* rien n'est resté d'un arrêt brutal */ }
      const port = await new Promise((ok, non) => { const s = net.createServer().on('error', non).listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => ok(port)); }); });
      if (ouvert !== moi) throw new Error('dictée arrêtée');
      const secret = '/' + randomUUID(); moi.adresse = `http://127.0.0.1:${port}${secret}`;
      const p = moi.p = spawn(path.join(D, 'Release', 'whisper-server.exe'), ['-m', 'modele.bin', '-l', 'fr', '-nt', '--vad', '-vm', 'silence.bin', '--host', '127.0.0.1', '--port', String(port), '--request-path', secret, ...v.options], { cwd: D, windowsHide: true, stdio: 'ignore' }); // noms relatifs : le moteur lit mal les accents d'un chemin
      let fini = false; const partir = () => { fini = true; if (ouvert === moi) ouvert = null; }; p.on('error', partir).on('exit', partir);
      if (p.pid) fs.writeFileSync(PID, String(p.pid));
      for (const fin = Date.now() + 120_000; ;) {
        if (fini) throw new Error("Whisper s'est arrêté"); if (Date.now() > fin) { arreter(); throw new Error('Whisper ne répond pas'); }
        try { if ((await fetch(moi.adresse + '/health', { signal: AbortSignal.timeout(2000) })).ok) break; } catch { /* le modèle se charge */ }
        await new Promise(r => setTimeout(r, 50));
      }
      reposer();
    })(); moi.pret.catch(() => { if (ouvert === moi) ouvert = null; }); return moi.pret;
  }
  function reposer() { clearTimeout(repos); repos = setTimeout(arreter, REPOS); repos.unref(); }
  function arreter() { clearTimeout(repos); const o = ouvert; ouvert = null; try { o?.p?.kill(); } catch { /* déjà arrêté */ } }
  process.on('exit', () => { arreter(); liberer(); });

  async function demander(pcm, mots, voix = true) {
    await demarrer(voix ? undefined : version); clearTimeout(repos);
    const f = new FormData(); f.append('file', new Blob([wav(pcm)]), 'voix.wav'); f.append('response_format', 'json'); f.append('prompt', mots); if (!voix) f.append('vad', 'false');
    try { const r = await fetch(ouvert.adresse + '/inference', { method: 'POST', body: f, signal: AbortSignal.timeout(290_000) }); if (!r.ok) throw new Error(`Whisper a répondu ${r.status}`); return String((await r.json()).text || '').replace(/\s+/g, ' ').trim(); } finally { if (ouvert) reposer(); }
  }
  const mesMots = () => { try { return fs.readFileSync(MOTS, 'utf8').split(/\r?\n/).map(m => m.trim()).filter(Boolean).slice(0, 40); } catch { return []; } }; // facultatif : un mot par ligne
  async function transcrire(pcm, noms = []) { const l = [...new Set([...noms, ...mesMots()])]; return recoller(await demander(pcm, l.length ? l.join(', ') + '.' : ''), l); }
  // pcm : 16 000 échantillons de 16 bits par seconde. mots : les noms propres à reconnaître.
  return { etat, installer, preparer: () => demarrer().catch(e => console.error('dictée', e)), transcrire, arreter };
}

// ---------- Pendant l'installation d'Open Space ----------
if (process.argv[2] === 'installer' && path.basename(process.argv[1]) === 'dictee.mjs') {
  process.on('SIGINT', () => { console.log("\nDictée remise à plus tard : « Dicter », dans l'app, reprendra là où elle en est."); process.exit(1); });
  const d = dictee(process.env.BUREAU_DONNEES || path.join(process.env.LOCALAPPDATA, 'LeBureau')), avant = await d.etat();
  if (avant.etat === 'prete') console.log('Dictée : déjà installée.');
  else if (avant.etat !== 'absente') console.log("Dictée : une autre fenêtre l'installe déjà.");
  else {
    console.log(`Dictée : ${(avant.octets / 1e9).toLocaleString('fr', { maximumFractionDigits: 1 })} Go à télécharger, une seule fois. Ctrl + C la remet à plus tard.`);
    let vu = ''; const direct = process.stdout.isTTY, dire = async () => { // une ligne qui se met à jour, ou une tous les 10 % dans un fichier
      const e = await d.etat(), t = e.etat === 'preparation' ? 'Préparation, une minute environ…' : e.etat === 'telechargement' ? `Téléchargement : ${direct ? e.pct : Math.floor(e.pct / 10) * 10} %` : '';
      if (t && t !== vu) { vu = t; process.stdout.write(direct ? '\r' + t.padEnd(40) : t + '\n'); }
    }, suivre = setInterval(dire, 500);
    await d.installer(); clearInterval(suivre); const { etat, erreur } = await d.etat(); if (direct) console.log('');
    if (etat !== 'prete') { console.log(`La dictée n'est pas installée : ${erreur}. Le reste de l'app marche. « Dicter », dans l'app, reprendra là où elle en est.`); process.exitCode = 1; } else console.log('Dictée : prête.');
  }
  d.arreter();
}
