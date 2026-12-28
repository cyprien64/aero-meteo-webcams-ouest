/* Couche « Relief par rapport à mon altitude » : rouge si le relief est à moins de 500 ft sous toi (ou plus haut), orange à moins de 1000 ft.
   Altitude : « Mon altitude de vol » de la carte, sinon la croisière du vol préparé. Relief Terrarium, sans obstacles. Lu par map.js au premier coché.
   Rien sous le zoom 10 : les tuiles y rabotent les sommets (l'Ossau, 9 462 ft, y est lu 6 739 ft au zoom 6). */
(function () {
  const A = window.AWW, L = A.L, URL = 'https://elevation-tiles-prod.s3.amazonaws.com/terrarium/';
  // pixels RGBA d'une tuile Terrarium remplacés par la couleur ; alt en ft
  function teinte(d, alt) { for (let i = 0; i < d.length; i += 4) { const m = alt - (d[i] * 256 + d[i + 1] + d[i + 2] / 256 - 32768) * 3.281, c = m < 500 ? [205, 38, 38, 135] : m < 1000 ? [255, 145, 20, 120] : [0, 0, 0, 0]; d[i] = c[0]; d[i + 1] = c[1]; d[i + 2] = c[2]; d[i + 3] = c[3]; } return d; }
  console.assert((() => { const px = (m) => { const v = m + 32768; return [v >> 8, v & 255, 0, 255]; }, d = teinte([...px(1500), ...px(1250), ...px(300)], 5000); return d[3] === 135 && d[7] === 120 && d[11] === 0; })(), 'altitude : teinte');
  const choix = () => { const s = document.querySelector('#alt-filter'), t = window.AWW_LASTTRIP; return s && +s.value ? { ft: +s.value, de: 'choisie sur la carte' } : t && t[0] ? { ft: t[0].f.ft, de: 'croisière de ton vol' } : null; };
  const MINI = 10; let vu = null, rates = 0;
  const C = L.GridLayer.extend({ createTile(p, fin) {
    const c = document.createElement('canvas'), im = new Image(), alt = vu.ft; c.width = c.height = 256; im.crossOrigin = 'anonymous';
    im.onload = () => { const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(im, 0, 0); const d = g.getImageData(0, 0, 256, 256); teinte(d.data, alt); g.putImageData(d, 0, 0); fin(null, c); };
    im.onerror = () => { rates++; dire(); fin(new Error('relief non lu'), c); }; const n = 2 ** p.z; im.src = `${URL}${p.z}/${((p.x % n) + n) % n}/${p.y}.png`; return c;
  } });
  const couche = new C({ maxNativeZoom: 12, minZoom: MINI, zIndex: 40, opacity: .85, attribution: 'Relief : Terrarium' }), dit = document.querySelector('#altitude-dit');
  function dire() { if (dit) dit.textContent = !vu ? 'Choisis « Mon altitude de vol » dans « Espaces aériens », ou prépare un vol.' : `${vu.ft.toLocaleString('fr-FR')} ft, ${vu.de}. Rouge : relief à moins de 500 ft sous toi, ou plus haut. Orange : moins de 1 000 ft. Sans les obstacles.${A.map.getZoom() < MINI ? ' Zoome pour voir les couleurs : de plus loin, les sommets seraient lus trop bas.' : ''}${rates ? ' Une partie du relief n\'a pas pu être lue : là, l\'absence de couleur ne veut rien dire.' : ''}`; }
  function maj() { const x = choix(), a = vu; vu = x; rates = 0; if (!x) A.layers.altitude.removeLayer(couche); else if (!A.layers.altitude.hasLayer(couche)) A.layers.altitude.addLayer(couche); else if (!a || a.ft !== x.ft) couche.redraw(); dire(); }
  const s = document.querySelector('#alt-filter'); if (s) s.addEventListener('change', maj); document.addEventListener('aww-route', maj); A.map.on('zoomend', dire); window.AWW_altitude = { maj }; maj();
})();
