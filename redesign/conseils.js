/* Un conseil par écran, montré une seule fois, à la première ouverture. Posé dans la page, jamais par-dessus : il ne cache rien.
   Jamais pendant un vol ni pendant un petit tuto. Lu après la carte (redesign/carte.js). */
(function () {
  const A = window.AWW, K = window.AWW_kit; if (!A || !K) return;
  const { store } = A, $ = (s) => document.querySelector(s), vu = (s) => { const x = $(s); return !!x && x.getClientRects().length > 0; };
  // écran : [ce qui doit être visible, où poser le conseil, le texte] ; le premier écran visible gagne, la carte est toujours dessous
  const C = {
    resultat: ['#pf-out .r-verdict', (c) => $('#pf-out .r-verdict > div').after(c), 'Lis d\'abord la phrase du haut, puis chaque point signalé. Un mot souligné ? Touche-le pour son sens.'],
    preparer: ['#detail #pf-dep', (c) => $('#pf-formwrap').before(c), 'Écris le départ et l\'arrivée. Le reste a déjà une valeur : vérifie surtout les masses et le carburant.'],
    moi: ['#aww-moi', (c) => $('#i-corps').before(c), 'Commence par ton profil et ton avion : les alertes du site en dépendent.'],
    meteo: ['#aww-meteo', (c) => $('#aww-meteo .m-tete').after(c), 'Regarde toujours l\'heure du message : une météo ancienne ne dit plus le temps qu\'il fait.'],
    carte: ['#panel-body', (c) => $('#panel-body').prepend(c), 'Touche un terrain pour voir son temps. « +3 h » montre le temps prévu dans trois heures.'],
  };
  let la = null;   // conseil affiché : retiré dès qu'on quitte son écran
  const passe = () => {
    if (la && !vu(C[la.k][0])) { la.c.remove(); la = null; }
    const F = store.get('conseils', []); if (!la && Object.keys(C).every((k) => F.includes(k))) { clearInterval(h); return; }
    if (store.get('aide', '') === 'court' || !store.get('tourDone', 0) || document.hidden || vu('.t-bulle') || vu('.p-cadre') || vu('#envol') || vu('#aww-accueil') || vu('#aww-aide') || (vu('#detail') && !vu(C.resultat[0]) && !vu(C.preparer[0]))) return;
    const k = Object.keys(C).find((x) => vu(C[x][0])); if (!k || F.includes(k)) return;
    const c = K.el('aside', 'c-conseil', `<span><b>Conseil.</b> ${C[k][2]}</span><button type="button">Compris</button>`); c.lastChild.addEventListener('click', () => c.remove());
    store.set('conseils', [...F, k]); C[k][1](c); la = { k, c };
  };
  const h = setInterval(passe, 1500);
})();
