/* Nouveaux menus (refonte #80) : chargé par theme.js seulement en graphisme redesign (?skin=redesign), après la lecture de la page. */
(function () {
  // adresse de retour : la même page avec ?skin=legacy (autres paramètres et vol partagé #vol= gardés)
  const backHref = (href) => { const u = new URL(href); u.searchParams.set('skin', 'legacy'); return u.pathname + u.search + u.hash; };
  console.assert(backHref('http://x/a/map.html?p=1&skin=redesign#vol=ab') === '/a/map.html?p=1&skin=legacy#vol=ab' && backHref('http://x/map.html') === '/map.html?skin=legacy', 'backHref');
  const start = () => {
    if (!document.getElementById('map')) return;   // carte seulement : guide.html charge aussi theme.js
    // retour à l'ancien graphisme, toujours accessible : même effet que ?skin=legacy, choix retenu sur l'appareil (aww.skin)
    // bouton (Safari Mac saute les liens à la touche Tab), dans l'en-tête du panneau : à sa place dans la page, il ne recouvre aucun autre bouton
    // (un bouton flottant en recouvre toujours un : bandeaux en bas, fiche de terrain ouverte) ; tabindex 1 : premier appui sur Tab (sinon après des centaines de repères de la carte)
    const head = document.querySelector('#panel .brand-txt'); if (!head) return;
    const b = document.createElement('button');
    b.type = 'button'; b.id = 'skin-back'; b.tabIndex = 1; b.textContent = 'Revenir à l\'ancien graphisme';
    b.addEventListener('click', () => { try { localStorage.setItem('aww.skin', 'legacy'); } catch (e) { /* stockage bloqué : ?skin=legacy vaut pour cette page */ } location.assign(backHref(location.href)); });
    head.append(b);
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
