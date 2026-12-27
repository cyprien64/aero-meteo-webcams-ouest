/* « Comparer » une webcam : l'image d'aujourd'hui à côté de celle que le pilote a gardée un jour de beau temps. L'image gardée reste sur l'appareil (cache aww-cam-beau, servi par sw.js) : jamais publiée ni envoyée. */
(function () {
  const A = window.AWW; if (!A) return;
  const { esc, store } = A, CLE = 'camBeau', cle = (u) => new URL(`cam-beau/${encodeURIComponent(u)}`, location.href).href, cache = () => caches.open('aww-cam-beau');
  const quand = (t) => new Date(t).toLocaleString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  window.AWW_beau = (z, { nom, img, page, age }) => {
    const L = () => store.get(CLE, {}), pret = 'caches' in window && navigator.serviceWorker && navigator.serviceWorker.controller; let dit = '';
    const dessine = () => { const t = L()[img];
      z.innerHTML = `<section class="p-carte c-deux"><figure><figcaption><b>Maintenant</b> ${esc(age)}</figcaption><img alt="${esc(nom)}, image actuelle" src="${esc(img)}"></figure>
        <figure><figcaption><b>Par beau temps</b> ${t ? `gardée le ${esc(quand(t))}` : 'pas encore gardée'}</figcaption>${t ? `<img alt="${esc(nom)}, image de beau temps" src="${esc(cle(img))}?t=${t}">` : '<p>Un jour où tu vois tous les repères, garde l\'image : elle servira de comparaison.</p>'}</figure></section>
        <section class="p-carte"><div class="p-actes"><button type="button" class="p-bt${t ? '' : ' p-fort'}" data-c="garde">${t ? 'Remplacer par l\'image actuelle' : 'Garder comme image de beau temps'}</button>${t ? '<button type="button" class="p-bt" data-c="ote">Supprimer l\'image gardée</button>' : ''}<a class="p-bt u-a" href="${esc(page)}" target="_blank" rel="noopener">Ouvrir le site de la webcam</a></div><p class="u-etat" role="status">${esc(dit)}</p>
        <p class="p-mot">Cherche les repères lointains que tu ne vois plus. Une caméra peut avoir bougé, et une image ne mesure pas la visibilité : lis aussi le METAR.</p></section>`; };
    z.addEventListener('error', (e) => { if (e.target.tagName === 'IMG') { const p = document.createElement('p'); p.textContent = 'Image non chargée.'; e.target.replaceWith(p); } }, true);
    z.addEventListener('click', async (e) => {
      const b = e.target.closest('[data-c]'); if (!b) return; b.disabled = true;
      try {
        if (b.dataset.c === 'ote') { await (await cache()).delete(cle(img)); const l = L(); delete l[img]; store.set(CLE, l); dit = 'Image supprimée.'; }
        else if (!pret) dit = 'Impossible pour l\'instant : recharge la page une fois avec du réseau, puis réessaie.';
        else { const r = await fetch(img, { mode: 'no-cors', cache: 'reload' }); if (!r.ok && r.type !== 'opaque') throw new Error(`HTTP ${r.status}`); await (await cache()).put(cle(img), r); store.set(CLE, { ...L(), [img]: Date.now() }); dit = 'Image gardée sur cet appareil.'; }
      } catch (x) { console.warn('webcam', x); dit = 'Rien n\'a changé : l\'image n\'a pas pu être lue ou gardée.'; }
      if (z.isConnected) dessine();
    });
    dessine();
  };
})();
