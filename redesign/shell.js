/* Nouveaux menus (refonte #80) : chargé par theme.js seulement en graphisme redesign (?skin=redesign), après la lecture de la page. */
(function () {
  // adresse de retour : la même page avec ?skin=legacy (autres paramètres et vol partagé #vol= gardés)
  const backHref = (href) => { const u = new URL(href); u.searchParams.set('skin', 'legacy'); return u.pathname + u.search + u.hash; };
  console.assert(backHref('http://x/a/map.html?p=1&skin=redesign#vol=ab') === '/a/map.html?p=1&skin=legacy#vol=ab' && backHref('http://x/map.html') === '/map.html?skin=legacy', 'backHref');
  const start = () => {
    if (!document.getElementById('map')) return;   // carte seulement : guide.html charge aussi theme.js
    // retour à l'ancien graphisme, toujours accessible : même effet que ?skin=legacy, choix retenu sur l'appareil (aww.skin)
    const a = document.createElement('a');
    a.id = 'skin-back'; a.href = backHref(location.href); a.textContent = 'Revenir à l\'ancien graphisme';
    a.addEventListener('click', () => { try { localStorage.setItem('aww.skin', 'legacy'); } catch (e) { /* stockage bloqué : ?skin=legacy vaut pour cette page */ } });
    document.body.append(a);
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
