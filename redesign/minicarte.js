/* Carte d'un grand écran (vent animé, carte des possibles) : fond IGN assombri, sans les couches de la carte principale. */
(function () {
  const A = window.AWW, L = A && A.L; if (!L) return;
  window.AWW_minicarte = (hote, sombre) => { const m = L.map(hote, { zoomControl: false, attributionControl: true, minZoom: 5, maxZoom: 12, zoomSnap: .5 }).setView([46.6, 2.4], 5.5); m.attributionControl.setPrefix('');
    L.tileLayer(window.AWW_GEOPF.plan, { maxZoom: 12, className: sombre ? 'base-sombre' : '', attribution: 'Plan IGN © IGN (Licence Ouverte)' }).addTo(m); let vive = true; m.on('unload', () => { vive = false; }); requestAnimationFrame(() => { if (vive) m.invalidateSize(); }); return m; };
})();
