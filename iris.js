'use strict';
// Un même tableau pour les sept palettes. Les noms suivent les vignettes des réglages.
const palettes = new Map([...document.querySelectorAll('.g-themes .x-seul')].map(b => [b.dataset.themeChoix, b.querySelector('b').textContent]));
const tonActif = () => document.documentElement.dataset.ton;
const paletteClaire = ton => ['nacre', 'argile', 'sauge'].includes(ton);
const motifPropre = ton => palettes.has(ton) && ton !== 'iris' && ton !== 'nacre';
const enIris = () => palettes.has(tonActif());
const enSillage = () => document.documentElement.dataset.sillage;
// Le moteur pose déjà le thème avant le premier relevé. Fun garde la pièce et sa liste.
function accorderSillage() {
  const page = document.documentElement.dataset;
  if (enIris()) page.sillage = 'tableau';
  else if (page.theme && page.theme !== 'serieux') page.sillage = 'fun';
  else delete page.sillage;
}
accorderSillage();
const rangerIris = (() => {
  const titre = elt('p'), total = elt('p'), entete = elt('div', '', elt('div', '', titre, total));
  entete.id = 'ir-entete'; grille.append(entete);
  const palette = elt('button'); palette.id = 'ir-palette';
  const choix = elt('select'); choix.id = 'ir-choix';
  choix.title = 'Choisir un thème'; choix.setAttribute('aria-label', choix.title);
  for (const [ton, nom] of palettes) choix.add(new Option(nom, ton));
  const groupe = elt('span', '', palette, choix); groupe.id = 'ir-palettes';
  boutonChercher.after(groupe);
  // Le nom alterne entre les deux dernières palettes claire et sombre, la flèche donne accès à toutes.
  const recentes = { claire: 'nacre', sombre: 'iris' };
  const autre = () => CLAIR ? recentes.sombre : recentes.claire;
  palette.addEventListener('click', () => geste('', 'theme', autre()));
  choix.addEventListener('change', () => geste('', 'theme', choix.value));
  const projets = elt('div'); projets.id = 'ir-projets'; navVues.after(projets);
  projets.addEventListener('click', e => {
    const b = e.target.closest('button[data-projet]');
    if (b) { allerOnglet('avancement'); afficherProjet(b.dataset.projet); }
  });

  let dernierMenu = '';
  function menu() {
    const compte = new Map();
    for (const a of [...derniers, ...lesTaches]) {
      if (!a.projet || a.projet === 'Hors projet') continue;
      if (!compte.has(a.projet)) compte.set(a.projet, { nom: a.projet, ids: new Set(), t: 0 });
      const p = compte.get(a.projet);
      p.ids.add(a.id);
      p.t = Math.max(p.t, a.t || a.depuis || 0);
    }
    const noms = classerProjets(compte.values()).map(({ nom, ids }) => [nom, ids.size, nuance(teinte(nom))]);
    const cle = JSON.stringify(noms); if (dernierMenu === cle) return; dernierMenu = cle;
    projets.hidden = !noms.length;
    const lignes = noms.map(([nom, n, couleur]) => {
      const b = elt('button', '', dessinIcone('M2 6Q2 4 4 4H9L12 7H20Q22 7 22 9V18Q22 20 20 20H4Q2 20 2 18Z'), elt('span', '', nom), elt('b', '', String(n)));
      b.dataset.projet = nom; b.title = 'Voir le projet ' + nom; b.style.setProperty('--projet', couleur); return b;
    });
    projets.replaceChildren(elt('p', '', 'Projets'), ...regrouperProjets('ir-autres', lignes));
  }

  // Une seule question locale tient dans la carte. Pour un questionnaire complet,
  // « Choisir » garde la navigation et les aperçus de la fiche.
  let edition, positionSuite = 0;
  function reponse(q, aide) {
    const { questions, cle } = q.accord, question = questions[0], id = q.id;
    const c = brouillonCartes(id, questions, cle), r = c.reponses[0];
    if (edition?.c === c && edition.id === id) { edition.aide = aide; edition.actualiser(); return edition.zone; }
    const choix = elt('div', 'ir-choix'), champ = elt('textarea'), envoi = elt('button', '', dessinIcone('M12 19V5M5 12L12 5L19 12'));
    champ.placeholder = 'Répondre à ' + nomIA(q.equipe) + '…'; champ.setAttribute('aria-label', 'Réponse ou précision');
    envoi.id = 'ir-envoyer'; envoi.title = 'Envoyer la réponse'; envoi.setAttribute('aria-label', envoi.title);
    const erreur = elt('span', 'ir-erreur'), zone = elt('div', '', choix, elt('div', 'ir-saisie', champ, elt('div', 'ir-envoi', erreur, envoi)));
    zone.id = 'ir-reponse'; erreur.setAttribute('role', 'status');
    const actualiser = () => {
      if (champ.value !== r.texte) champ.value = r.texte;
      for (const [i, b] of [...choix.children].entries()) b.setAttribute('aria-pressed', r.choix.includes(question.choix[i].nom));
      const details = question.choix.filter(x => r.choix.includes(x.nom)).map(x => x.detail).filter(Boolean).join(' · ');
      edition.aide.hidden = !details; edition.aide.textContent = details;
      envoi.disabled = !faite(r) || envoiReponse;
    };
    for (const x of question.choix) {
      const b = elt('button', '', x.nom); b.title = [x.detail, x.apercu].filter(Boolean).join('\n');
      b.addEventListener('click', () => {
        if (envoiReponse) return;
        const pris = r.choix.includes(x.nom);
        r.choix = question.plusieurs ? question.choix.map(y => y.nom).filter(n => n === x.nom ? !pris : r.choix.includes(n)) : pris ? [] : [x.nom];
        erreur.textContent = ''; actualiser();
      });
      choix.append(b);
    }
    champ.addEventListener('input', () => { r.texte = champ.value; erreur.textContent = ''; actualiser(); });
    zone.addEventListener('click', e => e.stopPropagation()); // ces boutons ne sont pas des lignes d’agent
    envoi.addEventListener('click', async () => {
      if (envoiReponse || !faite(r) || !zone.isConnected || lesTaches.find(x => x.id === id)?.accord?.cle !== cle) return;
      envoiReponse = true; champ.readOnly = true; actualiser();
      try {
        if (await envoyer('choisir', id, { cle, reponses: c.reponses })) {
          if (cartesGardees.get(id) === c) cartesGardees.delete(id);
        } else erreur.textContent = 'Réponse non envoyée. Vérifie la demande.';
      } finally { envoiReponse = false; champ.readOnly = false; actualiser(); }
    });
    edition = { id, c, zone, actualiser, aide }; actualiser(); return zone;
  }

  function organiser(zone, section) {
    const ul = section.querySelector('ul'), premiere = ul.firstElementChild, autres = ul.children.length - 1;
    const focus = elt('section', 'urgent', elt('ul', '', premiere)); focus.id = 'ir-focus'; focus.dataset.liste = 'À traiter';
    focus.setAttribute('aria-label', 'Première demande');
    const haut = elt('div', 'ir-haut', focus), suite = elt('div', 'ir-suite');
    section.before(haut);
    if (autres) {
      section.querySelector('h2').replaceChildren(autres === 1 ? 'Autre demande' : 'Autres demandes', elt('span', '', autres));
      suite.append(section);
    } else section.remove();
    const faits = zone.querySelector(':scope > .faits');
    if (faits) suite.append(faits);
    if (suite.childElementCount) {
      haut.append(suite);
      suite.scrollTop = positionSuite;
      suite.addEventListener('scroll', () => { positionSuite = suite.scrollTop; });
    }
    const id = premiere.querySelector('.corps').dataset.id;
    const q = lesTaches.find(x => x.id === id);
    if (q?.accord?.questions?.length === 1 && !(lecture.open && filDe === id)) {
      const question = q.accord.questions[0];
      const texte = premiere.querySelector('.act');
      texte.replaceChildren(question.question); texte.title = question.question;
      const aide = elt('p', 'ir-note'); aide.hidden = true;
      premiere.append(aide);
      if (question.plusieurs) premiere.append(elt('p', 'ir-note', 'Plusieurs choix possibles.'));
      premiere.append(reponse(q, aide));
    }
  }

  return nombres => {
    const n = nombres.get('À traiter'), cours = nombres.get('En cours'), finis = nombres.get('Terminé');
    const texte = vueListe || (n ? n + (n === 1 ? ' demande à traiter' : ' demandes à traiter') : 'Vue d’ensemble');
    const sous = vueListe ? String(nombres.get(vueListe)) + (nombres.get(vueListe) === 1 ? ' élément' : ' éléments')
      : [cours + (cours === 1 ? ' agent en cours' : ' agents en cours'), finis + (finis === 1 ? ' tâche terminée' : ' tâches terminées')].join('   ·   ');
    const chemin = vueListe || 'Vue d’ensemble';
    if (titreVue.parentElement.dataset.vue !== chemin) titreVue.parentElement.dataset.vue = chemin;
    if (titre.textContent !== texte) titre.textContent = texte;
    if (total.textContent !== sous) total.textContent = sous;
    const ton = tonActif(), nom = palettes.get(ton);
    recentes[CLAIR ? 'claire' : 'sombre'] = ton;
    if (choix.value !== ton) choix.value = ton;
    if (palette.textContent !== nom) {
      palette.textContent = nom; palette.title = 'Passer à ' + palettes.get(autre()); palette.setAttribute('aria-label', palette.title);
    }
    menu();
    const zone = parId('listes'), demandes = zone.querySelector(':scope > .urgent');
    if (demandes) organiser(zone, demandes);
    if (!n) positionSuite = 0;
    const haut = zone.querySelector('.ir-haut');
    if (haut) {
      haut.hidden = !!vueListe && !['À traiter', 'Terminé'].includes(vueListe);
      haut.classList.toggle('ir-sans-suite', !haut.querySelector('.ir-suite section:not(.x-cache)'));
    }
  };
})();


// La carte, la fiche et le choix d’IA utilisent les mêmes visages.
const portraitsIris = (() => {
  // Ces tracés ne contiennent aucune donnée des conversations.
  const yeux = {
    cours: 'M18 23v4M30 23v4', question: 'M17 25v3m13-7v6', panne: 'm16 23 4 4m-4 0 4-4m8 0 4 4m-4 0 4-4',
    attente: 'M16 26h4m8 0h4', fini: 'M15 27q3-6 6 0m6 0q3-6 6 0', relire: 'M16 24v3m12-2h5'
  };
  const antennes = [
    '<path d="M24 13V8"/><circle cx="24" cy="6" r="2" fill="currentColor"/>',
    '<path d="M14 14 10 8M34 14l4-6"/><circle cx="10" cy="8" r="1.6" fill="currentColor"/><circle cx="38" cy="8" r="1.6" fill="currentColor"/>',
    '<path d="M30 14 34 8"/><circle cx="35" cy="6" r="2" fill="currentColor"/>'
  ];
  function robot(etat, variante) {
    const cadre = elt('span', 'ir-portrait');
    cadre.setAttribute('aria-hidden', 'true');
    cadre.innerHTML = `<svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
      <g class="ir-tete">${antennes[variante]}<path opacity=".8" d="M5 22v7m38-7v7" stroke-width="3"/>
      <rect x="8" y="13" width="32" height="25" rx="${[10,7,13][variante]}" fill="currentColor" stroke="none"/>
      <rect x="11" y="17" width="26" height="16" rx="7" stroke="none" fill="#121328"/>
      <path class="ir-regard" d="${yeux[etat] || yeux.attente}" stroke-width="2.8" stroke="var(--ir-yeux)"/></g></svg>`;
    return cadre;
  }
  const gestes = {
    panne: ['none', 'translateX(-4px)', 'translateX(4px)', 'translateX(-2px)', 'none'],
    question: ['scale(.78)', 'rotate(-13deg) scale(1.16)', 'rotate(5deg)', 'none'],
    fini: ['scale(.85)', 'translateY(-7px) rotate(9deg)', 'scale(1.06)', 'none'],
    relire: ['rotate(-9deg)', 'scale(1.15)', 'none']
  };
  const graine = id => [...id].reduce((n, c) => (31 * n + c.charCodeAt(0)) >>> 0, 0);
  const oeil = () => dessinIcone('M2 12Q12 -3 22 12Q12 27 2 12ZM9 12a3 3 0 1 0 6 0a3 3 0 1 0 -6 0');
  return { robot, graine, yeux, gestes, oeil };
})();

// Les cartes gardent les boutons du tableau. Les animations comparent les deux relevés par conversation.
const cartesIris = (() => {
  const { robot, yeux, gestes } = portraitsIris;
  const reduire = matchMedia('(prefers-reduced-motion: reduce)'), zone = parId('listes');
  const animations = new Set();
  const visibles = new IntersectionObserver(entrees => {
    for (const e of entrees) e.target.classList.toggle('ir-visible', e.isIntersecting);
  });
  const calme = () => reduire.matches || document.hidden || !parId('avancement').hidden || !!document.querySelector('dialog[open]');
  function interrompre() {
    for (const a of animations) a.cancel();
    animations.clear();
  }
  reduire.addEventListener('change', interrompre);
  document.addEventListener('visibilitychange', interrompre);
  parId('projets').addEventListener('scroll', interrompre, { passive: true });
  window.addEventListener('resize', interrompre);
  function jouer(el, cles, duree, delai = 0, retirer = false, courbe = 'cubic-bezier(.22,.74,.24,1)') {
    const a = el.animate(cles, { id: 'ir-statut', duration: duree, delay: delai, easing: courbe, fill: 'backwards' });
    animations.add(a);
    a.oncancel = a.onfinish = () => {
      animations.delete(a);
      if (retirer) el.remove();
    };
  }

  function habillerCarte(li, b, etat, x) {
    const graine = portraitsIris.graine(x.id);
    const icone = b.querySelector('.x-icone'), temps = b.querySelector('.quand');
    const nom = etat === 'relire' ? 'À relire' : etat === 'question' ? (x.verification ? 'Vérification' : 'Question') : ETATS[etat][0];
    const signe = elt('span', 'ir-statut', icone, nom);
    if (etat === 'relire') icone.replaceChildren(portraitsIris.oeil());
    icone.title = nom;
    b.prepend(robot(etat, graine % 3));
    b.append(elt('span', 'ir-meta', signe, temps));
    li.classList.add('ir-carte');
    li.style.setProperty('--ir-cycle', (4 + graine % 24 / 10) + 's');
    li.style.setProperty('--ir-phase', -(performance.now() + graine % 6300) + 'ms');
    if (etat === 'cours') {
      const onde = elt('span', 'ir-spectre');
      onde.setAttribute('aria-hidden', 'true');
      for (let i = 0; i < 12; i++) {
        const barre = elt('i');
        barre.style.height = (4 + Math.round(12 * Math.sin(i * .89 + graine) ** 2)) + 'px';
        barre.style.setProperty('--ir-retard', -((i * 37 + graine) % 130) * 10 + 'ms');
        onde.append(barre);
      }
      b.append(onde);
    }
    visibles.observe(li);
  }
  zone.addEventListener('pointermove', e => {
    const li = e.target.closest('.ir-carte');
    if (!li || reduire.matches || e.pointerType === 'touch') return;
    const r = li.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
    li.style.setProperty('--ir-x', x + 'px');
    li.style.setProperty('--ir-y', y + 'px');
    li.style.setProperty('--ir-dx', Math.max(-1.7, Math.min(1.7, (x - 42) / 70)) + 'px');
    li.style.setProperty('--ir-dy', Math.max(-1, Math.min(1, (y - 42) / 70)) + 'px');
  }, { passive: true });

  // Pendant le trajet, seuls le portrait et le titre voyagent. La vraie carte reste à sa place et cliquable.
  function trajet(li, de, vers, nom) {
    const dx = de.left - vers.left, dy = de.top - vers.top;
    if (Math.hypot(dx, dy) < 12) return 0;
    const cadre = elt('div', 'ir-trajet', li.querySelector('.ir-portrait').cloneNode(true), elt('b', '', nom), li.querySelector('.ir-statut').cloneNode(true));
    cadre.inert = true;
    cadre.setAttribute('aria-hidden', 'true');
    cadre.dataset.irEtat = li.dataset.irEtat;
    cadre.style.setProperty('--projet', li.style.getPropertyValue('--projet'));
    Object.assign(cadre.style, { left: vers.left + 'px', top: vers.top + 'px' });
    document.body.append(cadre);
    for (const partie of li.querySelectorAll('.ir-portrait,.ir-meta,.x-conv')) jouer(partie, [{ opacity: 0 }, { opacity: 1 }], 190, 625);
    jouer(cadre, [
      { transform: 'translate(' + dx + 'px,' + dy + 'px)', opacity: 1, width: de.width + 'px', easing: 'cubic-bezier(.36,.02,.15,1)' },
      { transform: 'none', opacity: .96, width: vers.width + 'px', offset: .76 },
      { transform: 'none', opacity: 0, width: vers.width + 'px' }
    ], 670, 0, true, 'linear');
    return 590;
  }
  function signalerEtat(li, etat, delai) {
    const fun = enSillage() === 'fun';
    const visage = li.querySelector(fun ? '.corps > .tete' : '.ir-portrait'), badge = li.querySelector(fun ? '.corps > .quand' : '.ir-statut');
    if (!visage) {
      jouer(li.querySelector('.x-icone'), [{ transform: 'scale(.7)' }, { transform: 'scale(1.2)' }, { transform: 'none' }], 510);
      return;
    }
    const onde = elt('span', 'ir-onde');
    li.append(onde);
    jouer(onde, [{ clipPath: 'circle(0% at 38px 38px)', opacity: 1 }, { clipPath: 'circle(145% at 38px 38px)', opacity: 0 }], 1050, delai, true);
    jouer(visage, (gestes[etat] || ['scale(.78)', 'scale(1.12)', 'none']).map(transform => ({ transform })), 600, delai);
    jouer(badge, [{ opacity: .3, transform: 'translateY(5px) scale(.85)' }, { opacity: 1, transform: 'scale(1.06)' }, { transform: 'none' }], 510, delai);
    if (fun) return;
    const glyphe = badge.querySelector('path');
    glyphe.setAttribute('pathLength', 1);
    jouer(glyphe, [{ strokeDasharray: '1', strokeDashoffset: 1 }, { strokeDasharray: '1', strokeDashoffset: 0 }], 500, delai + 70);
    if (etat !== 'fini' && etat !== 'relire') return;
    for (let i = 0; i < 10; i++) {
      const point = elt('i', 'ir-eclat'), a = i * 2.4, r = 28 + 13 * (i % 3);
      visage.append(point);
      jouer(point, [{ opacity: 0 }, { opacity: 1, offset: .14 },
        { transform: 'translate(' + Math.cos(a) * r + 'px,' + Math.sin(a) * r + 'px) rotate(130deg) scale(.3)', opacity: 0 }], 760 + i * 18, delai + 60, true);
    }
  }

  function position(li) {
    const r = li.getBoundingClientRect(), suite = li.closest('.ir-suite')?.getBoundingClientRect();
    return suite && (r.top >= suite.bottom || r.bottom <= suite.top) ? null : r;
  }
  return listes => {
    visibles.disconnect();
    interrompre();
    if (!enSillage()) return;
    const lignes = new Map(listes.flatMap(([, l]) => l.map(x => [x.id, x])));
    const etats = new Map();
    for (const [id, x] of lignes) {
      const etat = etatLigne(x);
      etats.set(id, etat === 'fini' && relectures.has(id) ? 'relire' : etat);
    }
    const fun = enSillage() === 'fun', avant = new Map(), autorise = !calme() && !(fun && replie);
    const compteurs = () => fun ? [] : [...navVues.querySelectorAll('button[data-vue] b')];
    const nombres = new Map(autorise ? compteurs().map(b => [b.parentElement.dataset.vue, b.textContent]) : []);
    if (autorise) {
      for (const b of zone.querySelectorAll('li[data-ir-etat] > .corps')) {
        const id = b.dataset.id, li = b.parentElement, etat = li.dataset.irEtat;
        if (!lignes.has(id)) continue;
        const change = etat !== etats.get(id);
        const part = b.querySelector('.x-avance i')?.style.getPropertyValue('--part');
        if (change || part) avant.set(id, { change, part, rect: change && !fun ? position(li) : null });
      }
    }
    return () => {
      const effets = [];
      for (const b of zone.querySelectorAll('li > .corps')) {
        const id = b.dataset.id, x = lignes.get(id), li = b.parentElement, etat = etats.get(id);
        if (!x) continue;
        li.dataset.irEtat = etat;
        if (fun && (etat === 'cours' || etat === 'question')) {
          li.style.setProperty('--ir-phase', -(performance.now() + portraitsIris.graine(id) % 6300) + 'ms');
          visibles.observe(li);
        }
        if (!fun && yeux[etat] && (li.closest('.ir-haut') || !vueListe && li.closest('.cours,.attentes,.faits'))) habillerCarte(li, b, etat, x);
        if (x.principale) {
          const origine = elt('span', 'ir-parent', '↳ ' + x.principale);
          origine.title = 'Sous-conversation de « ' + x.principale + ' »';
          if (li.classList.contains('ir-carte')) b.querySelector('.act').prepend(origine);
          else b.querySelector('.nom').append(origine);
        }
        const precedent = avant.get(id), jauge = b.querySelector('.x-avance i');
        const part = jauge?.style.getPropertyValue('--part');
        if (precedent?.change || (precedent?.part && part && part !== precedent.part)) effets.push({ li, x, etat, precedent, jauge, part });
      }
      // Grouper les mesures après les écritures. Au plus un trajet en cas de fins simultanées.
      const cadre = effets.length && parId('projets').getBoundingClientRect();
      const aVue = r => r && r.width && r.bottom > cadre.top && r.top < cadre.bottom;
      let voyage = false;
      for (const e of effets) e.rect = position(e.li);
      if (effets.some(e => e.precedent.change)) {
        for (const b of compteurs()) {
          if (nombres.get(b.parentElement.dataset.vue) !== b.textContent) {
            jouer(b, [{ opacity: .3, transform: 'translateY(5px)' }, { transform: 'translateY(-2px)' }, { transform: 'none' }], 380);
          }
        }
      }
      for (const { li, x, etat, precedent, jauge, part, rect } of effets) {
        if (!aVue(rect)) continue;
        let delai = 0;
        if (precedent.change) {
          if (!voyage && aVue(precedent.rect) && li.classList.contains('ir-carte')) {
            delai = trajet(li, precedent.rect, rect, x.nom);
            voyage = !!delai;
          }
          signalerEtat(li, etat, delai);
        }
        if (part && precedent.part && part !== precedent.part) {
          jouer(jauge, [precedent.part, part].map(p => ({ backgroundSize: p + ' 100%' })), 680, delai);
        }
      }
    };
  };
})();


// Projets. Seuls les choix de navigation et les jalons qui changent déclenchent un effet.
const mouvementsProjetsIris = (() => {
  const vue = parId('avancement'), onglets = parId('a-sous-onglets');
  const reduire = matchMedia('(prefers-reduced-motion: reduce)'), animations = new Set();
  let dernier, image, jalons = new Map(), attente = false;
  const actif = () => enSillage() && !document.hidden && !vue.hidden && !reduire.matches;
  function arreter() {
    cancelAnimationFrame(image);
    for (const a of animations) a.cancel();
    animations.clear();
  }
  function jouer(el, cles, duree, delai = 0, pseudoElement = null) {
    if (!el) return;
    const a = el.animate(cles, { id: 'ir-projets', duration: duree, delay: delai, fill: 'backwards',
      easing: 'cubic-bezier(.2,.8,.25,1)', pseudoElement });
    animations.add(a);
    a.oncancel = a.onfinish = () => animations.delete(a);
  }
  function reflet(el, e) {
    if (reduire.matches || !enSillage() || e.pointerType === 'touch') return;
    const r = el.getBoundingClientRect();
    el.style.setProperty('--ir-x', (e.clientX - r.left) + 'px');
    el.style.setProperty('--ir-y', (e.clientY - r.top) + 'px');
  }
  parId('nouvelle').addEventListener('pointermove', e => reflet(e.currentTarget, e));
  vue.addEventListener('pointermove', e => {
    const ligne = e.target.closest('.a-bilan button,.a-conversation,.m-projet,.a-resume-git,.vs-rang');
    if (ligne) reflet(ligne, e);
  }, { passive: true });

  function apparaitre(lignes) {
    // L’opacité laisse les zones cliquables en place, même sur des listes très longues.
    for (let i = 0; i < Math.min(8, lignes.length); i++) {
      const ligne = lignes[i], delai = 42 * i;
      jouer(ligne, [{ opacity: .62 }, { opacity: 1 }], 430, delai);
      const signe = ligne.querySelector('.a-bulle');
      if (signe) jouer(signe, [{ transform: 'scale(.6) rotate(-8deg)' }, { transform: 'scale(1.09)' }, { transform: 'none' }], 480, delai);
      if (ligne.matches('.m-projet')) jouer(ligne.querySelector('.m-point'), [{ boxShadow: '0 0 0 0 var(--projet)' }, { boxShadow: '0 0 0 8px transparent' }], 620, delai);
      if (ligne.matches('.m-noeud')) {
        for (const [j, branche] of [...ligne.querySelectorAll('.m-enfants')].slice(0, 7).entries()) {
          jouer(branche, [{ transform: 'scaleX(0)' }, { transform: 'none' }], 320, delai + j * 65, '::before');
          apparaitreBranche(branche, delai + 85 + j * 65);
        }
      }
    }
  }
  function apparaitreBranche(branche, delai) {
    for (const enfant of [...branche.children].slice(0, 6)) {
      jouer(enfant.firstElementChild, [{ opacity: .52 }, { opacity: 1 }], 390, delai);
      delai += 38;
    }
  }
  function souligner(ancien) {
    const b = onglets.querySelector('[aria-pressed=true]');
    if (!b) return;
    const de = ancien?.getBoundingClientRect(), vers = b.getBoundingClientRect();
    const memeLigne = de?.width && vers.width && Math.abs(de.top - vers.top) < 2;
    const origine = memeLigne ? 'translateX(' + (de.left - vers.left) + 'px) scaleX(' + de.width / vers.width + ')' : 'scaleX(.12)';
    jouer(b, [{ transform: origine }, { transform: 'none' }], 470, 0, '::after');
  }
  function versions() {
    const etats = new Map();
    for (const ligne of vue.querySelectorAll('#a-versions .vs-rang,#versions .vs-rang')) {
      const cle = ligne.querySelector('.vs-nom')?.textContent;
      const points = [...ligne.querySelectorAll('.vs-point')];
      const suite = points.map(p => p.className + p.textContent);
      etats.set(cle, suite);
      if (etats.size > 10 || !ligne.getClientRects().length) continue;
      points.forEach((point, i) => {
        if (jalons.get(cle)?.[i] === suite[i] || !point.textContent) return;
        const delai = 95 * i + 35 * (etats.size - 1);
        jouer(point.querySelector('i'), [{ transform: 'scale(.5)', opacity: .3 }, { transform: 'scale(1.12)' }, { transform: 'none' }], 490, delai);
        if (point.matches('.vs-vert:has(+.vs-vert)')) jouer(point, [{ transform: 'scaleX(0)' }, { transform: 'none' }], 350, delai + 100, '::after');
      });
    }
    jalons = etats;
  }
  function changer(nom, rubrique, precision) {
    if (!actif()) return;
    // Le choix et la réponse du moteur peuvent arriver dans la même image.
    cancelAnimationFrame(image);
    image = requestAnimationFrame(() => {
      if (!actif()) return;
      const onglet = onglets.querySelector('[aria-pressed=true]');
      if (dernier?.nom !== nom || dernier.rubrique !== rubrique || dernier.precision !== precision) {
        arreter();
        if (dernier?.rubrique !== rubrique) souligner(dernier?.onglet);
        if (dernier?.nom !== nom) {
          const projet = parId('a-projets').querySelector('[aria-pressed=true]');
          jouer(projet, [{ boxShadow: 'inset 0 0 0 2px var(--inter-on)' }, { boxShadow: getComputedStyle(projet || vue).boxShadow }], 620);
        }
        dernier = { nom, rubrique, precision, onglet };
        jalons.clear();
        attente = true;
        const zone = rubrique === 'memoire' ? parId('a-memoire') : parId('a-fiche');
        jouer(zone, [{ opacity: .74 }, { opacity: 1 }], 360);
      }
      if (rubrique === 'versions') versions();
      if (!attente) return;
      const lignes = rubrique === 'memoire' ? '#m-arbre > :is(.m-noeud,.m-projet)' :
        rubrique === 'conversations' ? '.a-conversation,#a-semaine .a-bilan button' : '#a-versions .a-bilan button,.a-journal li,.vs-rang';
      const liste = [];
      for (const ligne of vue.querySelectorAll(lignes)) {
        if (ligne.checkVisibility()) liste.push(ligne);
        if (liste.length === 8) break;
      }
      if (liste.length) { apparaitre(liste); attente = false; }
    });
  }

  // Les fiches de mémoire et les versions d’Open Space arrivent indépendamment de l’historique.
  new MutationObserver(() => {
    if (actif() && dernier?.rubrique === 'versions' && !parId('a-bureau').hidden) versions(); // Le module Windows reçoit ses propres relevés.
  }).observe(parId('versions'), { childList: true });
  const fiche = parId('m-fiche');
  new MutationObserver(() => {
    if (!actif() || fiche.hidden) return;
    jouer(fiche, [{ opacity: .65, clipPath: 'inset(0 0 0 18%)' }, { opacity: 1, clipPath: 'inset(0)' }], 410);
  }).observe(fiche, { childList: true });
  parId('a-memoire').addEventListener('click', e => {
    if (!actif()) return;
    const d = e.target.closest('button')?.dataset, arbre = parId('m-arbre');
    if (d?.pli) {
      const enfants = arbre.querySelector('[data-pli="' + CSS.escape(d.pli) + '"] + .m-enfants');
      if (enfants) apparaitreBranche(enfants, 0);
    } else if (d?.memoire || d?.retour) apparaitre(arbre.children);
  });
  function quitter() {
    arreter();
    dernier = null;
    jalons.clear();
    attente = false;
  }
  new MutationObserver(() => { if (vue.hidden) quitter(); }).observe(vue, { attributeFilter: ['hidden'] });
  new MutationObserver(quitter).observe(document.documentElement, { attributeFilter: ['data-ton', 'data-theme'] });
  reduire.addEventListener('change', quitter);
  document.addEventListener('visibilitychange', quitter);
  return changer;
})();


// L’animation de la fiche suit l’agent et les étapes, sans remplacer la saisie ni les actions.
const presenterAgentIris = (() => {
  const reduire = matchMedia('(prefers-reduced-motion: reduce)');
  const tete = lecture.querySelector('.d-tete'), animations = new Set();
  const insigne = elt('span', 'ir-insigne');
  detailTete.before(insigne);
  let agent, etat, progression, presentation;
  function jouer(el, cles, duree, delai = 0) {
    if (!el || reduire.matches || document.hidden || !parId('avancement').hidden || document.querySelector('dialog:modal')) return;
    const a = el.animate(cles, { id: 'ir-fiche', duration: duree, delay: delai, fill: 'backwards', easing: 'cubic-bezier(.22,.74,.24,1)' });
    animations.add(a);
    a.onfinish = a.oncancel = () => animations.delete(a);
  }
  function interrompre() {
    for (const a of animations) a.cancel();
    animations.clear();
  }
  function oublier() {
    interrompre();
    agent = etat = progression = undefined;
    delete lecture.dataset.irEtat;
    insigne.replaceChildren();
  }
  reduire.addEventListener('change', interrompre);
  document.addEventListener('visibilitychange', interrompre);
  new MutationObserver(() => { if (!lecture.open) oublier(); }).observe(lecture, { attributeFilter: ['open'] });
  new MutationObserver(() => {
    if (!enSillage() || !lecture.open || !agent || agent !== filDe) return;
    const jauge = filEtapes.querySelector('.f-etapes i');
    const part = jauge?.style.getPropertyValue('--part');
    if (part && part !== progression) {
      jouer(jauge, [progression || '0%', part].map(p => ({ backgroundSize: p + ' 100%' })), 700, progression ? 0 : 140);
      jouer(filEtapes.querySelector('.etapes .cours'), [{ opacity: .46 }, { opacity: 1 }], 470);
    }
    progression = part;
  }).observe(filEtapes, { childList: true });

  return (id, statut) => {
    if (!enSillage() || !id || !lecture.open) { if (agent) oublier(); return; }
    const suivant = statut === 'fini' && relectures.has(id) ? 'relire' : statut;
    const badge = detailTete.querySelector('.x-etat > span');
    const icone = detailTete.querySelector('.x-icone');
    if (suivant === 'relire') {
      badge.textContent = 'À relire';
      if (icone) {
        icone.title = badge.textContent;
        icone.replaceChildren(portraitsIris.oeil());
      }
    }
    if (icone) badge.prepend(icone);
    if (agent === id && etat === suivant && presentation === enSillage()) return;
    presentation = enSillage();
    const changement = id !== agent;
    interrompre();
    if (changement) progression = undefined;
    agent = id;
    etat = suivant;
    lecture.dataset.irEtat = etat;
    // Le portrait de la pièce est déjà dans l’en-tête de la fiche Fun.
    const portrait = presentation === 'fun' ? detailTete.querySelector('.tete') : portraitsIris.robot(etat, portraitsIris.graine(id) % 3);
    if (presentation === 'fun') insigne.replaceChildren();
    else insigne.replaceChildren(portrait);
    const gestes = portraitsIris.gestes[etat] || ['scale(.8)', 'scale(1.09)', 'none'];
    jouer(portrait, gestes.map(transform => ({ transform })), 570, 60);
    jouer(tete, [{ backgroundPosition: '110% 0' }, { backgroundPosition: '0% 0' }], 720);
    jouer(badge, [{ opacity: .4, transform: 'scale(.9)' }, { opacity: 1, transform: 'none' }], 420);
    if (changement) jouer(lectureCorps, [{ opacity: .62 }, { opacity: 1 }], 380);
  };
})();

// Les pictogrammes complètent les noms déjà présents, y compris si une seule IA est disponible.
(() => {
  const equipes = [...lanceur.querySelectorAll('#l-avec [data-equipe]')];
  for (const [i, bouton] of equipes.entries()) bouton.prepend(portraitsIris.robot('cours', i % 3));
  const titre = parId('l-titre');
  titre.before(elt('span', 'ir-plus', dessinIcone('M12 5v14M5 12h14')));
  parId('l-base').querySelector('span').after(dessinIcone('M6 4v11m0 0a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5ZM18 9v1c0 3-3 3-6 3s-6 1-6 2m12-6a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Z'));
})();

// Repères visuels des réglages. Les titres et libellés restent ceux des commandes.
(() => {
  const symboles = [
    ['#g-titre', 'M4 7h3m4 0h9M4 17h9m4 0h3M7 7a2 2 0 1 0 4 0 2 2 0 1 0-4 0M13 17a2 2 0 1 0 4 0 2 2 0 1 0-4 0'],
    ['[data-mode-choix=fun] b', 'M3 10V4h6v6zM15 4h6v6h-6zM3 15h6v6H3zM15 18a3 3 0 1 0 6 0 3 3 0 1 0-6 0'],
    ['[data-mode-choix=serieux] b', 'M3 4h18v16H3zM3 9h18M9 9v11']
  ];
  for (const [selecteur, trace] of symboles) {
    const icone = dessinIcone(trace);
    icone.classList.add('ir-symbole');
    parId('reglages').querySelector(selecteur).prepend(icone);
  }
})();

// Une conversation garde le visage et la couleur de sa carte. Le résultat ne préjuge pas de son statut.
function illustrerResultatIris(bouton, { id, projet }) {
  const fun = enSillage() === 'fun';
  const visage = fun ? elt('img', 'ir-portrait') : portraitsIris.robot('cours', portraitsIris.graine(id) % 3);
  if (fun) {
    visage.alt = '';
    visage.src = portrait({ id, projet, mode: 'ouverts' });
  }
  const signe = dessinIcone(bouton.disabled
    ? 'M6 10h12v10H6zM8 10V7a4 4 0 0 1 8 0v3M12 14v2'
    : 'M6 18 18 6M7 6h11v11');
  signe.classList.add('ir-acces');
  bouton.prepend(visage);
  bouton.append(signe);
}

// Même identité visuelle dans Nouvelle tâche, l’accueil et les réglages.
function illustrerIAIris(liste) {
  for (const bouton of liste.querySelectorAll('[data-ia]')) {
    const visage = parId('l-avec').querySelector('[data-equipe="' + CSS.escape(bouton.dataset.ia) + '"] .ir-portrait');
    if (visage) bouton.prepend(visage.cloneNode(true));
  }
}

(() => {
  const ciel = elt('div', 'ir-ciel', elt('canvas'));
  ciel.setAttribute('aria-hidden', 'true');
  parId('b-titre').after(ciel);
  // Les expressions changent avec les étapes, sans redessiner le bandeau.
  for (const etat of ['fini', 'question', 'cours', 'relire']) ciel.append(portraitsIris.robot(etat, 0));
  const symboles = [
    dessinIcone('M12 5v14M5 12h14'),
    dessinIcone('M3 12c6-10 12-10 18 0-6 10-12 10-18 0ZM9 12a3 3 0 1 0 6 0 3 3 0 1 0-6 0'),
    parId('g-titre').querySelector('svg').cloneNode(true)
  ];
  for (const [i, ligne] of [...parId('b-gestes').children].entries()) ligne.prepend(elt('span', 'ir-geste', symboles[i]));
  const silence = dessinIcone('M4 4l16 16M6 8a9 9 0 0 0-.5 3c0 3-2 4-2 5h12M9 5a6 6 0 0 1 9 5c0 2 .3 3 1 4M10 19q2 3 4 0');
  parId('b-son').after(elt('div', 'ir-silence', silence, elt('b', '', 'Notifications désactivées'),
    elt('span', '', 'Tu peux les réactiver à tout moment dans Réglages › Notifications.')));
})();

// Historique des versions. La liste de droite conserve toutes les notes, dans leur ordre d’origine.
const presenterVersionsIris = (() => {
  const fenetre = parId('nouveautes'), corps = parId('n-corps'), index = parId('n-index');
  const ciel = fenetre.querySelector('.ir-ciel'), reduire = matchMedia('(prefers-reduced-motion: reduce)');
  let courant = -1, cible = -1;
  function indiquer(i) {
    if (courant === i) return;
    const avant = index.children[courant], bouton = index.children[i];
    if (avant) { avant.removeAttribute('aria-current'); avant.tabIndex = -1; }
    corps.children[courant]?.classList.remove('ir-version-lue');
    courant = i;
    corps.children[i].classList.add('ir-version-lue');
    bouton.setAttribute('aria-current', 'location');
    bouton.tabIndex = 0;
    bouton.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' });
  }
  function consulter(i) {
    const haut = corps.children[i].offsetTop - corps.firstElementChild.offsetTop;
    const proche = Math.abs(haut - corps.scrollTop) < corps.clientHeight * 2;
    cible = i;
    indiquer(i);
    corps.scrollTo({ top: haut, behavior: proche && !reduire.matches ? 'smooth' : 'instant' });
  }
  index.addEventListener('keydown', e => {
    const i = Array.prototype.indexOf.call(index.children, e.target);
    const dernier = index.childElementCount - 1;
    const suivant = { ArrowUp: i - 1, ArrowLeft: i - 1, ArrowDown: i + 1, ArrowRight: i + 1, Home: 0, End: dernier }[e.key];
    if (suivant === undefined) return;
    e.preventDefault();
    const rang = Math.max(0, Math.min(dernier, suivant));
    index.children[rang].focus({ preventScroll: true });
    consulter(rang);
  });
  function suivre() {
    if (index.hidden || !fenetre.open) return;
    const fin = corps.scrollTop + corps.clientHeight >= corps.scrollHeight - 1;
    // Deux petites versions peuvent tenir ensemble en bas de liste. Garde le choix explicite.
    if (fin && cible >= 0 && corps.children[cible].offsetTop >= corps.scrollTop) { cible = -1; return; }
    cible = -1;
    const seuil = corps.scrollTop + corps.firstElementChild.offsetTop + 1;
    let i = courant;
    if (fin) i = corps.childElementCount - 1;
    else {
      while (i > 0 && corps.children[i].offsetTop > seuil) i--;
      while (i + 1 < corps.childElementCount && corps.children[i + 1].offsetTop <= seuil) i++;
    }
    indiquer(i);
  }
  corps.addEventListener('scroll', () => { if (cible < 0) suivre(); }, { passive: true });
  corps.addEventListener('scrollend', suivre);
  for (const evenement of ['wheel', 'touchstart', 'pointerdown', 'keydown']) {
    corps.addEventListener(evenement, () => { cible = -1; }, { passive: true });
  }

  return (notes, version, depuis, neuve) => {
    courant = cible = -1;
    index.replaceChildren();
    index.hidden = !enSillage() || notes.length < 2;
    if (!enSillage()) return;
    const avant = depuis || version, apres = neuve?.version || version;
    const resume = parId('n-resume');
    resume.textContent = avant && apres && avant !== apres ? 'Version ' + avant + ' → ' + apres : version ? 'Version installée · ' + version : '';
    const visage = portraitsIris.robot(!notes.length ? 'question' : depuis ? 'fini' : neuve ? 'relire' : 'cours', 0);
    ciel.querySelector('.ir-portrait')?.remove();
    ciel.append(visage);
    if (index.hidden) return;
    index.scrollTop = index.scrollLeft = 0;
    index.append(...notes.map((n, i) => {
      const bouton = elt('button', '', elt('b', '', n.version), n.date && elt('small', '', n.date));
      bouton.tabIndex = i === 0 ? 0 : -1;
      bouton.addEventListener('click', () => consulter(i));
      return bouton;
    }));
    indiquer(0);
  };
})();
