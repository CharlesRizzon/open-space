'use strict';
// Le modèle et l'effort, dans « Nouvelle tâche » et sous « Répondre » : ceux que propose l'app de Codex, seul à partir d'ici. Sans choix, l'agent prend ceux de son app, ou garde ceux de sa conversation. Son moteur : modeles.rs.
const EFFORTS = { low: 'Faible', medium: 'Moyen', high: 'Élevé', xhigh: 'Très élevé', max: 'Max', ultra: 'Ultra', persistent: 'Persistant' }, nomEffort = e => EFFORTS[e] || e;
const MODELES_DEMO = { codex: { modele: 'gpt-6.3-astra', effort: 'medium', modeles: [{ id: 'gpt-6.3-astra', nom: 'GPT-6.3-Astra', defaut: 'medium', efforts: ['low', 'medium', 'high', 'xhigh', 'max', 'ultra'] }] } };
const lireModeles = async (id = '') => DEMO ? MODELES_DEMO : (await fetch('/api/modeles' + (id && '?id=' + encodeURIComponent(id)), { signal: AbortSignal.timeout(8000) })).json();

// Deux listes côte à côte. sans : le nom du premier choix, celui qui ne change rien.
function listesModele(zone, sans) {
  const m = elt('select'), e = elt('select'); m.setAttribute('aria-label', 'Modèle'); e.setAttribute('aria-label', 'Effort'); m.title = 'Modèle'; e.title = 'Effort : plus il est élevé, plus il réfléchit, et plus il consomme'; zone.append(m, e);
  let d = { modeles: [], modele: '', effort: '' };
  const de = id => d.modeles.find(x => x.id === id), rien = x => sans + (x ? ` (${x})` : '');
  function efforts(voulu) {
    const x = de(m.value || d.modele), l = x?.efforts || [], garde = !m.value || !d.effort || l.includes(d.effort); // l'effort de l'app n'existe pas pour tous les modèles
    e.replaceChildren(...(garde ? [new Option(rien(d.effort && nomEffort(d.effort)), '')] : []), ...l.map(v => new Option(nomEffort(v), v)));
    e.value = l.includes(voulu) ? voulu : garde ? '' : [x?.defaut, 'high'].find(v => l.includes(v)) || l.at(-1) || ''; e.hidden = !l.length;
  }
  m.addEventListener('change', () => efforts(e.value));
  return {
    poser(donnees, voulu = {}) {
      d = donnees;
      m.replaceChildren(new Option(rien(d.modele && (de(d.modele)?.nom || modele(d.modele))), ''), ...d.modeles.map(x => new Option(x.nom, x.id)), ...(voulu.modele && !d.modeles.some(x => x.id === voulu.modele) ? [new Option(modele(voulu.modele), voulu.modele)] : []));
      m.value = voulu.modele || ''; efforts(voulu.effort);
    },
    lire: () => ({ modele: m.value, effort: e.hidden ? '' : e.value }),
  };
}

// ---------- Nouvelle tâche ----------
const rangModele = parId('l-modele'), listesTache = listesModele(rangModele.querySelector('.m-choix'), "Comme dans l'app");
let modelesApps = {}, choixTache = {}, modelesDe = ''; // choixTache : ce que tu as choisi, pour chaque IA ; modelesDe : celle à l'écran
rangModele.addEventListener('change', () => { choixTache[modelesDe] = listesTache.lire(); });
function montrerModeles(equipe, direct) { // seulement si l'agent part d'ici : ailleurs, ils se choisissent dans l'app
  const d = modelesApps[equipe], la = direct && !!d?.modeles.length; rangModele.hidden = !la; if (!la) { modelesDe = ''; return; }
  if (modelesDe !== equipe) { modelesDe = equipe; listesTache.poser(d, choixTache[equipe]); }
}
const modeleTache = () => rangModele.hidden ? choixTache[equipeChoisie()] || {} : listesTache.lire();
async function chargerModeles(note, neuve) { // une note garde son choix, un texte pas encore lancé aussi ; une nouvelle tâche repart de celui de l'app
  if (neuve) choixTache = note?.modele || note?.effort ? { [note.equipe]: { modele: note.modele, effort: note.effort } } : {}; modelesDe = '';
  try { modelesApps = await lireModeles(); } catch { return; }
  modelesDe = ''; expliquer();
}

// ---------- Répondre ----------
const zoneModele = parId('i-modele'), listesReponse = listesModele(zoneModele, 'Comme avant');
let modeleDe = '', modeleVu = ''; // la conversation dont les listes sont à l'écran, ou en route ; modeleVu : où elle en était, car une réponse change « Comme avant »
function oublierModele() { modeleDe = modeleVu = ''; zoneModele.hidden = true; }
async function montrerModeleReponse(id, mode) { // un agent qui travaille ici garde le sien jusqu'à la fin
  if (!/^(direct|apres)$/.test(mode) || !id.startsWith('codex:')) return oublierModele();
  const l = filDe === id && filVu?.entrees, vu = `${id} ${l ? `${l.length} ${l.at(-1)?.t}` : tacheLue()?.t}`; if (modeleVu === vu) return;
  if (modeleDe !== id) zoneModele.hidden = true; modeleDe = id; modeleVu = vu;
  let d; try { d = (await lireModeles(id)).codex; } catch {} if (modeleDe !== id || !d?.modeles.length) return;
  listesReponse.poser(d, modeleReponse()); zoneModele.hidden = false; // un choix pas encore envoyé reste
}
const modeleReponse = () => zoneModele.hidden ? {} : listesReponse.lire();
