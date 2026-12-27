'use strict';
// Les onglets du haut : Bureau, Semaine, Mémoire. Une seule vue à la fois, la même barre dans tous les modes. Chaque vue dit ici quoi faire quand on y arrive et quand on la quitte.
let ongletActif = 'bureau'; const VUES_ONGLETS = { bureau: { arriver: () => reveiller() } };
(() => {
  const onglets = [...parId('onglets').children], marque = parId('marque'); // le nom de l'app ramène au bureau ; sur le bureau, il sert à saisir la fenêtre
  window.allerOnglet = nom => {
    if (nom === ongletActif) return; VUES_ONGLETS[ongletActif].quitter?.(); ongletActif = nom; document.body.dataset.onglet = nom; marque.disabled = nom === 'bureau';
    for (const o of onglets) { const la = o.dataset.onglet === nom, v = o.dataset.onglet; o.setAttribute('aria-selected', la); o.tabIndex = la ? 0 : -1; if (v !== 'bureau') parId(v).hidden = !la; }
    VUES_ONGLETS[nom].arriver?.();
  };
  for (const o of onglets) o.addEventListener('click', () => allerOnglet(o.dataset.onglet)); marque.addEventListener('click', () => allerOnglet('bureau'));
  parId('onglets').addEventListener('keydown', e => {
    const i = onglets.indexOf(document.activeElement), n = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: onglets.length - 1 }[e.key]; if (n === undefined || i < 0) return;
    e.preventDefault(); const o = onglets[(n + onglets.length) % onglets.length]; allerOnglet(o.dataset.onglet); o.focus();
  });
  addEventListener('keydown', e => { if (e.key !== 'Escape' || ongletActif === 'bureau' || document.querySelector('dialog[open]')) return; allerOnglet('bureau'); onglets[0].focus({ preventScroll: true }); });
})();
