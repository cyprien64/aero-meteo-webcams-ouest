/* Aéro Météo Webcams — France métropolitaine
 * Carte interactive inspirée de international.aero.free.fr/webcams/lfdt.html
 * étendue à tout l'Ouest de la France.
 */
(() => {
  'use strict';

  const BBOX = { s: 41.3, w: -5.6, n: 51.2, e: 9.7 };   // France métropolitaine
  const REFRESH_MS = 10 * 60 * 1000;
  const $ = (s, el = document) => el.querySelector(s);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  // valeur lue d'un autre type que la valeur par défaut (sauvegarde abîmée ou piégée) : on garde la valeur par défaut, la carte démarre toujours
  const sameType = (p, d) => d === undefined || (p !== null && typeof p === typeof d && Array.isArray(p) === Array.isArray(d));
  console.assert(sameType({}, {}) && sameType(5, undefined) && !sameType(null, {}) && !sameType('x', {}) && !sameType({}, []) && !sameType([1], {}) && sameType('a', 'b'), 'store : type de la valeur par défaut');
  const store = {
    get(k, d) { try { const v = localStorage.getItem('aww.' + k); if (v === null) return d; const p = JSON.parse(v); return sameType(p, d) ? p : d; } catch { return d; } },
    set(k, v) { try { localStorage.setItem('aww.' + k, JSON.stringify(v)); } catch { window.AWW_plein && window.AWW_plein(); } },
  };

  // ---------- Fenêtres webcam (comme les window.open du site d'origine) ----------
  let winOffset = 0;
  // adresses venues des données : web seulement (adresse relative du site comprise ; base fixe : marche aussi dans l'app Claude), jamais javascript: ni data:
  const webUrl = (u) => { try { return /^https?:$/.test(new URL(u, 'https://site.invalid/').protocol); } catch (e) { return false; } };
  console.assert(webUrl('https://a.fr/x') && webUrl('data/vac/LFBP.pdf') && !webUrl('javascript:alert(1)') && !webUrl(' javascript:alert(1)') && !webUrl('data:text/html,x'), 'openWin : adresses web seulement');
  function openWin(url, w = 1280, h = 800) {
    if (!webUrl(url)) { console.warn('adresse refusée', String(url).slice(0, 40)); return; }
    const sw = screen.availWidth, sh = screen.availHeight;
    const width = Math.min(w > 0 ? w : sw - 70, sw);
    const height = Math.min(h > 0 ? h : sh - 100, sh);
    winOffset = (winOffset + 30) % 240;
    const left = 10 + winOffset, top = 10 + winOffset;
    if (window.chrome && chrome.windows && chrome.windows.create) {
      chrome.windows.create({ url, type: 'popup', width: Math.round(width), height: Math.round(height), left, top });
    } else {
      const w = window.open(url, '_blank', `resizable=1,scrollbars=1,width=${width},height=${height},left=${left},top=${top}`);
      if (w) w.opener = null;   // la page ouverte (webcam, site externe) ne peut pas rediriger l'onglet du site vers une fausse page
    }
  }

  // ---------- Horloge UTC ----------
  const clock = $('#clock');
  const tick = () => { clock.textContent = new Date().toISOString().slice(11, 19) + ' UTC'; };
  tick(); setInterval(tick, 1000);

  // ---------- Carte ----------
  const v0 = store.get('view', { c: [46.6, 2.4], z: 6 }), view = Array.isArray(v0.c) && v0.c.length === 2 && v0.c.every(Number.isFinite) && Number.isFinite(v0.z) ? v0 : { c: [46.6, 2.4], z: 6 };
  const map = L.map('map', { zoomSnap: 0.5, minZoom: 5, maxZoom: 15, worldCopyJump: false, preferCanvas: true })
    .setView(view.c, view.z);
  map.on('moveend', () => {
    const c = map.getCenter();
    store.set('view', { c: [+c.lat.toFixed(3), +c.lng.toFixed(3)], z: map.getZoom() });
  });
  map.zoomControl.setPosition('bottomright');
  // verre dépoli coupé pendant les déplacements de la carte (le flou recalculé à chaque image saccade sur tablette)
  // pendant un mouvement : panneaux sans flou et marqueurs sans ombre (Safari repeint chaque ombre à chaque image) ; 400 ms de plus pour l'animation des regroupements
  let movingT; map.on('movestart zoomstart', () => { clearTimeout(movingT); document.body.classList.add('moving'); }).on('moveend zoomend', () => { clearTimeout(movingT); movingT = setTimeout(() => document.body.classList.remove('moving'), 400); });
  map.attributionControl.setPrefix('<a href="http://international.aero.free.fr/" target="_blank">Inspiré d\'Inter Aéro</a>');
  // licences CC BY 4.0 : citer la source à côté des données affichées
  map.attributionControl.addAttribution('Météo <a href="https://open-meteo.com/" target="_blank" rel="noopener">Open-Meteo.com</a> · METAR/TAF <a href="https://api.met.no/" target="_blank" rel="noopener">MET Norway</a>, NOAA AWC');
  // SIA et SOFIA (Licence Ouverte 2.0) : réutilisation libre si la source et la date de dernière mise à jour sont mentionnées
  let siaCredit = '';
  const setSiaCredit = (notamAt, supAt) => {
    const d = (t) => (t ? fmtT(t) : 'date inconnue');
    if (siaCredit) map.attributionControl.removeAttribution(siaCredit);
    siaCredit = `NOTAM (SOFIA-Briefing) collectés le ${d(notamAt)}, SUP AIP le ${d(supAt)}, VAC : <a href="https://www.sia.aviation-civile.gouv.fr/" target="_blank" rel="noopener">SIA</a>`;
    map.attributionControl.addAttribution(siaCredit);
  };

  map.createPane('basePane').style.zIndex = 150;
  const radarPane = map.createPane('radarPane');
  radarPane.style.zIndex = 350; radarPane.style.opacity = 0.75;
  map.createPane('maskPane').style.zIndex = 360; map.getPane('maskPane').style.pointerEvents = 'none';
  map.createPane('outlinePane').style.zIndex = 395; map.getPane('outlinePane').style.pointerEvents = 'none';
  map.createPane('haloPane').style.zIndex = 590; map.getPane('haloPane').style.pointerEvents = 'none';

  // couleurs du fond « Schéma » : bleu nuit (thème sombre) ou terre claire / mer bleu pâle façon Plans (thème clair)
  const light = () => document.documentElement.dataset.theme === 'light';
  function schemaStyle(k) {
    const L0 = light();
    if (k === 'nb') return L0 ? { color: '#b8b5ab', weight: 1, opacity: .9, fillColor: '#e4e2da', fillOpacity: 1 } : { color: '#ffffff', weight: 1, opacity: .7, fillColor: '#0a6a9c', fillOpacity: 1 };
    if (k === 'reg') return L0 ? { color: '#8e8e93', weight: 1.2, opacity: .8, fill: false } : { color: '#ffffff', weight: 1.4, opacity: .9, fill: false };
    return L0 ? { color: '#a9a69c', weight: .5, opacity: .5, fillColor: '#f5f3ec', fillOpacity: 1 } : { color: '#ffffff', weight: .5, opacity: .25, fillColor: '#0b74aa', fillOpacity: 1 };
  }
  const schema = L.geoJSON(window.BASEMAP, {
    pane: 'basePane', interactive: false, smoothFactor: 2,
    style: (f) => schemaStyle(f.properties.k),
  });
  const tileOpt = { maxZoom: 15 };
  const geopf = (layer, tms, style, priv) => `https://data.geopf.fr/${priv ? `private/wmts?apikey=${encodeURIComponent((window.AWW_CONFIG || {}).ignKey || 'ign_scan_ws')}&` : 'wmts?'}SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=${layer}&STYLE=${style}&TILEMATRIXSET=${tms}&TILEMATRIX={z}&TILEROW={y}&TILECOL={x}&FORMAT=image/${/PLANIGN/.test(layer) ? 'png' : 'jpeg'}`;
  const GEOPF = window.AWW_GEOPF = {
    oaci: geopf('GEOGRAPHICALGRIDSYSTEMS.MAPS.SCAN-OACI', 'PM_6_11', 'normal', true),
    scan1000: geopf('IGNF_CARTES_SCAN-1000', 'PM_0_10', 'SCAN1000'),
    scanreg: geopf('IGNF_CARTES_SCAN-REGIONAL', 'PM_0_12', 'SCANREG'),
    plan: geopf('GEOGRAPHICALGRIDSYSTEMS.PLANIGNV2', 'PM', 'normal'),
    ortho: geopf('ORTHOIMAGERY.ORTHOPHOTOS', 'PM', 'normal'),
  };
  // photos aériennes : IGN (Licence Ouverte 2.0) ; hors de France l'IGN s'arrête au zoom 12 et renvoie des tuiles blanches : Sentinel-2 cloudless 2016 (EOX, CC BY 4.0) dessous
  const S2 = window.AWW_S2 = 'https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless_3857/default/g/{z}/{y}/{x}.jpg';
  const S2_ATTR = '<a href="https://cloudless.eox.at" target="_blank" rel="noopener">Sentinel-2 cloudless 2016</a> © EOX (données Copernicus modifiées), CC BY 4.0';   // forme courte : tient sur un écran étroit
  // partie sans photo d'une tuile IGN (blanc, hors de France) rendue transparente : null si la tuile n'en a pas (ou n'est pas lisible), 'all' si elle n'a que cela, sinon un canevas
  const clearBlank = window.AWW_clearBlank = (img) => {
    try {
      const c = document.createElement('canvas'); c.width = img.naturalWidth || 256; c.height = img.naturalHeight || 256; const x = c.getContext('2d'); x.drawImage(img, 0, 0);
      const d = x.getImageData(0, 0, c.width, c.height), a = d.data; let n = 0;
      for (let i = 0; i < a.length; i += 4) if (a[i] >= 250 && a[i + 1] >= 250 && a[i + 2] >= 250) n++;
      if (n < a.length / 4 * 0.02) return null;   // moins de 2 % de blanc (≥ 250, bords JPEG compris) : vraie photo (toits, neige), gardée telle quelle
      if (n === a.length / 4) return 'all';
      for (let i = 0; i < a.length; i += 4) if (a[i] >= 250 && a[i + 1] >= 250 && a[i + 2] >= 250) a[i + 3] = 0;
      // bord JPEG presque blanc (≥ 230) collé à la partie effacée : effacé aussi, sur 2 pixels (sinon liseré blanc à la limite de la photo)
      const w = c.width, h = c.height, near = (v) => v >= 230;
      for (let pass = 0; pass < 2; pass++) {
        const gone = []; for (let i = 0; i < a.length; i += 4) gone.push(a[i + 3] === 0);
        for (let y = 0; y < h; y++) for (let xx = 0; xx < w; xx++) {
          const k = y * w + xx, i = k * 4; if (gone[k] || !near(a[i]) || !near(a[i + 1]) || !near(a[i + 2])) continue;
          if ((xx > 0 && gone[k - 1]) || (xx < w - 1 && gone[k + 1]) || (y > 0 && gone[k - w]) || (y < h - 1 && gone[k + w])) a[i + 3] = 0;
        }
      }
      x.putImageData(d, 0, 0); return c;
    } catch { return null; }
  };
  const orthoLayer = () => L.tileLayer(GEOPF.ortho, { ...tileOpt, maxNativeZoom: 19, crossOrigin: 'anonymous', attribution: 'Photos aériennes © IGN (Licence Ouverte)' })
    .on('tileload', (e) => { if (e.tile.dataset.clear) return; const c = clearBlank(e.tile); if (c === 'all') e.tile.style.visibility = 'hidden'; else if (c) { e.tile.dataset.clear = 1; e.tile.src = c.toDataURL(); } });
  const bases = {
    schema,
    // carte sombre : Plan IGN (Licence Ouverte) assombri par un filtre CSS (map.css, .base-sombre) ; CARTO exige une clé (#112), Esri un abonnement ArcGIS
    // clé « carto » gardée : c'est le choix enregistré des visiteurs
    carto: L.tileLayer(GEOPF.plan, { ...tileOpt, className: 'base-sombre', attribution: 'Plan IGN © IGN (Licence Ouverte), assombri' }),
    topo: L.tileLayer('https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png',
      { ...tileOpt, maxNativeZoom: 15, attribution: 'Données : © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">contributeurs OpenStreetMap</a>, SRTM | rendu : © <a href="https://opentopomap.org/" target="_blank" rel="noopener">OpenTopoMap</a> (<a href="https://creativecommons.org/licenses/by-sa/3.0/" target="_blank" rel="noopener">CC-BY-SA</a>)' }),
    sat: L.layerGroup([L.tileLayer(S2, { ...tileOpt, maxNativeZoom: 15, attribution: S2_ATTR }), orthoLayer()]),
    // Cartes IGN (Géoplateforme) : OACI-VFR 1/500 000, SCAN 1000 (1/1 000 000), SCAN Régional (1/250 000)
    oaci: L.tileLayer(GEOPF.oaci, { minZoom: 5, minNativeZoom: 6, maxNativeZoom: 11, maxZoom: 13, attribution: 'Carte OACI-VFR © IGN / SIA' }),
    scan1000: L.tileLayer(GEOPF.scan1000, { maxNativeZoom: 10, maxZoom: 13, attribution: 'SCAN 1000 © IGN' }),
    scanreg: L.tileLayer(GEOPF.scanreg, { maxNativeZoom: 12, maxZoom: 14, attribution: 'SCAN Régional © IGN' }),
  };
  let currentBase = null;
  function setBase(k, temp) {   // temp : repli automatique, non retenu pour la visite suivante
    if (!Object.hasOwn(bases, k)) k = 'schema';   // « constructor » ou « __proto__ » venus d'une sauvegarde : fond par défaut, jamais d'erreur au démarrage
    if (currentBase) map.removeLayer(currentBase);
    currentBase = bases[k].addTo(map);
    $('#basemap').value = k;
    if (!temp) store.set('base', k);
  }
  $('#basemap').addEventListener('change', (e) => setBase(e.target.value));
  // v1 du repli (nov. 2026) basculait à tort sur le SCAN 1000 et l'enregistrait : carte OACI rendue une fois
  if (store.get('base') === 'scan1000' && !store.get('oaciBack')) store.set('base', 'oaci');
  store.set('oaciBack', 1);
  setBase(store.get('base', 'schema'));
  // carte OACI refusée (clé IGN changée ou bloquée) : les tuiles hors couverture (mer, étranger) répondent aussi en erreur,
  // donc on vérifie une tuile sur la France (Pau, niveau 8) avant de basculer sur le SCAN 1000 (sans clé)
  { let probing = false, probed = false;
    bases.oaci.on('tileerror', () => {
      if (probing || probed || !navigator.onLine || currentBase !== bases.oaci) return;
      probing = true;
      const img = new Image();
      img.onload = () => { probing = false; probed = true; };
      img.onerror = () => {
        probing = false; probed = true;
        if (!navigator.onLine || currentBase !== bases.oaci) return;
        setBase('scan1000', true);
        const s = $('#status2'); if (s) { s.textContent = 'Carte OACI indisponible (tuiles refusées par l\'IGN) : carte IGN 1/1 000 000 affichée à la place. La carte gardée hors ligne et celle du PDF peuvent manquer aussi.'; s.style.color = 'var(--warn-text)'; }
        console.warn('OACI : tuile de contrôle refusée, repli SCAN 1000');
      };
      img.src = GEOPF.oaci.replace('{z}', 8).replace('{y}', 93).replace('{x}', 127);
    }); }

  // ---------- Contour de la France, régions, masque hors France ----------
  const frOutline = L.layerGroup();
  (window.FRANCE || []).forEach((poly) => L.polygon(poly, { pane: 'outlinePane', interactive: false, smoothFactor: 2, color: '#00e5ff', weight: 2.6, opacity: .95, fill: false }).addTo(frOutline));
  (window.BASEMAP && window.BASEMAP.features || []).filter((f) => f.properties.k === 'reg').forEach((f) => L.geoJSON(f, { pane: 'outlinePane', interactive: false, smoothFactor: 2, style: { color: '#ffffff', weight: 1.2, opacity: .55, dashArray: '6 4', fill: false } }).addTo(frOutline));
  const outlineStyle = () => { const L0 = light(); frOutline.eachLayer((l) => l.setStyle(l instanceof L.GeoJSON ? { color: L0 ? '#8e8e93' : '#ffffff' } : { color: L0 ? '#007aff' : '#00e5ff' })); };
  outlineStyle();
  document.addEventListener('aww-theme', () => { schema.setStyle((f) => schemaStyle(f.properties.k)); outlineStyle(); });
  const frMask = L.polygon([[[60, -30], [60, 30], [30, 30], [30, -30]], ...(window.FRANCE || [])], { pane: 'maskPane', interactive: false, stroke: false, fillColor: '#000814', fillOpacity: .38 });
  const syncFr = () => {
    const o = $('#fr-outline').checked, m = $('#fr-mask').checked;
    if (o) frOutline.addTo(map); else map.removeLayer(frOutline);
    if (m) frMask.addTo(map); else map.removeLayer(frMask);
    store.set('fr', { o, m });
  };
  { const s = store.get('fr', { o: true, m: false }); $('#fr-outline').checked = s.o; $('#fr-mask').checked = s.m; }
  $('#fr-outline').addEventListener('change', syncFr); $('#fr-mask').addEventListener('change', syncFr); syncFr();

  // Noms des aérodromes visibles seulement à partir d'un certain zoom
  const updateZoomClass = () => {
    const z = map.getZoom();
    map.getContainer().classList.toggle('z-lo', z < 7);
    map.getContainer().classList.toggle('z-mid', z < 8.5);
    map.getContainer().classList.toggle('z-hi', z >= 10);
  };
  map.on('zoomend', updateZoomClass); updateZoomClass();
  const zs = document.createElement('style');
  zs.textContent = `.z-lo .apt-plain .apt-label{display:none}.z-mid .apt-label small{display:none}.z-lo .apt-metar .apt-label{font-size:10px}.z-hi .apt-label{font-size:15px}.z-hi .apt-label small{font-size:12.5px}.leaflet-container:not(.z-hi) .apt-plain .apt-label small{display:none}.leaflet-container:not(.z-hi) .mk-obs svg{opacity:.45;scale:.75}`;
  document.head.appendChild(zs);

  // ---------- Icônes ----------
  // webcam : pastille ronde (jaune = aérodrome), pictogramme bleu nuit, ombre douce
  const svgCam = (fill) => `<svg width="22" height="22" viewBox="0 0 24 24" style="filter:drop-shadow(0 1px 2px rgba(0,0,0,.45))"><circle cx="12" cy="12" r="10.5" fill="${fill}" stroke="#fff" stroke-width="1.6"/><path d="M6.6 9.4c0-.6.5-1.1 1.1-1.1h1.5l.9-1.4h3.8l.9 1.4h1.5c.6 0 1.1.5 1.1 1.1v5.4c0 .6-.5 1.1-1.1 1.1H7.7c-.6 0-1.1-.5-1.1-1.1z" fill="#0b2a44"/><circle cx="12" cy="12.1" r="2.2" fill="${fill}"/></svg>`;
  const svgFlag = `<svg width="18" height="22" viewBox="0 0 18 22"><path d="M3 21V2" stroke="#fff" stroke-width="1.6"/><path d="M3.8 2.5h11l-3 3.5 3 3.5h-11z" fill="#ff4b3e" stroke="#7a0f08" stroke-width=".6"/></svg>`;
  // METAR : pastille de la catégorie de vol, trait de vent vers la direction d'où il vient (longueur selon la force)
  const svgMetar = (cat, m) => {
    const d = m.wdir != null && m.wdir !== 'VRB' && (m.wspd || 0) >= 3 ? +m.wdir : null, len = Math.min(10, 3 + (m.wspd || 0) / 3), y = (17 - 7 - len).toFixed(1);
    const g = (m.wgst || 0) >= 25 ? '<circle cx="17" cy="17" r="10.5" fill="none" stroke="#ff9500" stroke-width="1.6" stroke-dasharray="3 2"/>' : '';
    return `<svg width="34" height="34" viewBox="0 0 34 34" style="filter:drop-shadow(0 1px 2px rgba(0,0,0,.45))">${d != null ? `<g transform="rotate(${d} 17 17)"><path d="M17 10V${y}" stroke="#0b2a44" stroke-width="3.4" stroke-linecap="round"/><path d="M17 10V${y}" stroke="#fff" stroke-width="1.6" stroke-linecap="round"/></g>` : ''}${g}<circle cx="17" cy="17" r="7" style="fill:var(--${cat})" stroke="#fff" stroke-width="2.2"/></svg>`;
  };
  const skinCol = window.AWW_col;   // couleur du nouveau graphisme (variable CSS --aww-…) ou celle d'origine (theme.js)
  const windColor = (kmh) => kmh == null ? skinCol('--aww-vent-inconnu', '#9aa') : kmh < 10 ? skinCol('--aww-vent-1', '#3cdc6c') : kmh < 20 ? skinCol('--aww-vent-2', '#c7f03c') : kmh < 30 ? skinCol('--aww-vent-3', '#ffb21e') : kmh < 40 ? skinCol('--aww-vent-4', '#ff5a1e') : skinCol('--aww-vent-5', '#d11fd1');
  // balises (#125) : vitesses reçues en km/h, affichées en kt. Même dessin que les METAR : un point et un trait SANS POINTE, du point vers d'où vient le vent
  // (une pointe se lit « le vent va par là », donc à l'envers). OpenWindMap : « wind_heading … 0° means the wind is blowing from North ».
  // Direction absente : le point seul, jamais un trait vers le nord. Comme les METAR, pas de trait sous 3 kt (la bulle écrit la direction et « vent faible »).
  // La force moyenne en kt est écrite à côté, lisible sans survol.
  const kt = (kmh) => (kmh == null ? null : Math.round(kmh / 1.852));
  const deg360 = (d) => (Math.round(d) % 360 + 360) % 360 || 360;   // cap écrit comme en aviation : 360°, jamais 0°
  const windTip = (deg, r) => [19 + r * Math.sin(deg * Math.PI / 180), 19 - r * Math.cos(deg * Math.PI / 180)].map((v) => +v.toFixed(1));   // point à r px du centre, vers deg
  const windMark = (hd, kmh) => {
    const col = windColor(kmh), k = kt(kmh), len = Math.min(10, 4 + (k || 0) / 2), dir = hd != null && !(k != null && k < 3), a = dir ? windTip(hd, 6) : null, b = dir ? windTip(hd, 6 + len) : null;
    const line = a ? `<path d="M${a[0]} ${a[1]}L${b[0]} ${b[1]}" stroke="#002a40" stroke-width="4" stroke-linecap="round"/><path d="M${a[0]} ${a[1]}L${b[0]} ${b[1]}" stroke="${col}" stroke-width="2" stroke-linecap="round"/>` : '';
    const t = dir ? windTip(hd + 180, 11) : [29, 32];   // force écrite du côté opposé au trait, pour ne jamais le couvrir
    const txt = k == null ? '' : `<text x="${t[0]}" y="${(t[1] + 4).toFixed(1)}" text-anchor="middle" font-size="11" font-weight="700" fill="#fff" stroke="#002a40" stroke-width="3" paint-order="stroke" font-family="system-ui,sans-serif">${k}</text>`;
    return `<svg width="38" height="38" viewBox="0 0 38 38">${line}<circle cx="19" cy="19" r="5" fill="${col}" stroke="#002a40" stroke-width="1.2"/>${txt}</svg>`;
  };
  console.assert(kt(40) === 22 && kt(null) === null && deg360(0) === 360 && deg360(359.6) === 360 && deg360(90) === 90 && deg360(-90) === 270
    && windTip(270, 10)[0] === 9 && windTip(270, 10)[1] === 19 && windTip(360, 10)[1] === 9
    && !/<path/.test(windMark(null, 20)) && /<circle/.test(windMark(undefined, 20)) && !/z"/i.test(windMark(270, 20)) && /M13 19L/.test(windMark(270, 20)) && />11</.test(windMark(270, 20)) && !/<path/.test(windMark(270, 4)) && />3</.test(windMark(270, 5.6)) && /<path/.test(windMark(270, 5.6)),
  'balises : 40 km/h = 22 kt ; 360° jamais 0° ; direction absente ou moins de 3 kt = point seul ; vent du 270° = trait sans pointe vers l\'ouest, force écrite');

  const divIcon = (html, size, anchor, cls = 'mk') => L.divIcon({ html, className: cls, iconSize: size, iconAnchor: anchor });

  function tipHtml(title, img) {
    return `<b>${esc(title)}</b>${img ? `<img src="${esc(img)}" loading="lazy" alt="">` : ''}<div style="opacity:.7;font-size:11px">Clic : ouvrir</div>`;
  }

  // ---------- Éléments superposés : un clic sur un point entouré d'autres points propose la liste ----------
  const PICK_PX = 16;
  let pickOff = false;   // désactivé pendant les modes coupe / mesure / choix d'un terrain
  function bindPick(mk, label, action) {
    mk._pick = { label, action };
    mk.on('add', () => { const e = mk.getElement && mk.getElement(); if (e && e.getAttribute('role') === 'button') e.setAttribute('aria-label', label); });   // repère dessiné : sans ce nom, un lecteur d'écran ne dit que « bouton »
    mk.on('click', (e) => {
      L.DomEvent.stop(e);
      if (pickOff || window.AWW_PICKING) { map.fire('click', { latlng: e.latlng, layerPoint: e.layerPoint, containerPoint: e.containerPoint, originalEvent: e.originalEvent }); return; }
      const near = pickNear(e.latlng);
      if (near.length > 1) showChooser(near, e.latlng); else action();
    });
    return mk;
  }
  function visiblePickables() {
    const out = [];
    const walk = (g) => g.eachLayer((l) => { if (l._pick && l.getLatLng) { if (l._map) out.push(l); } else if (l.eachLayer) walk(l); });
    Object.entries(layers).forEach(([, g]) => { if (map.hasLayer(g)) walk(g); });
    return out;
  }
  function pickNear(ll) {
    const z = map.getZoom(), c = map.project(ll, z);
    return visiblePickables().map((l) => ({ l, d: map.project(l.getLatLng(), z).distanceTo(c) })).filter((x) => x.d <= PICK_PX).sort((a, b) => a.d - b.d).map((x) => x.l);
  }
  function showChooser(list, ll) {
    showList(`${list.length} éléments superposés ici`, `<p class="meta">Plusieurs points se chevauchent à cet endroit : choisis celui à ouvrir (ou zoome sur la carte).</p>
      <div class="chooser">${list.map((l, i) => `<button class="btn wide" data-pick="${i}">${esc(l._pick.label)}</button>`).join('')}</div>
      <div class="row"><button class="btn" id="pick-zoom">Zoomer ici</button><button class="btn" id="pick-stack">Espaces aériens au-dessus</button></div>`);
    detailBody.querySelectorAll('[data-pick]').forEach((b) => b.addEventListener('click', () => list[+b.dataset.pick]._pick.action()));
    $('#pick-zoom').addEventListener('click', () => map.flyTo(ll, Math.min(map.getZoom() + 2, 14), { duration: .5 }));
    $('#pick-stack').addEventListener('click', () => showStack(ll.lat, ll.lng));
  }
  // Halo jaune avec le nombre d'éléments là où des points se chevauchent (recalculé au zoom / déplacement)
  const haloLayer = L.layerGroup().addTo(map);
  let haloTimer = null;
  function drawHalos() {
    clearTimeout(haloTimer);
    haloTimer = setTimeout(() => {
      haloLayer.clearLayers();
      const z = map.getZoom(), b = map.getBounds().pad(.1);
      if (z < 10) return;   // vue large : tout se touche, les halos n'apporteraient que du bruit (le clic propose quand même la liste)
      const pts = visiblePickables().filter((l) => b.contains(l.getLatLng())).map((l) => ({ l, p: map.project(l.getLatLng(), z) }));
      const cell = {}, key = (x, y) => `${x},${y}`;
      pts.forEach((o) => { const k = key(Math.floor(o.p.x / PICK_PX), Math.floor(o.p.y / PICK_PX)); (cell[k] = cell[k] || []).push(o); });
      const used = new Set();
      for (const o of pts) {
        if (used.has(o)) continue;
        const cx = Math.floor(o.p.x / PICK_PX), cy = Math.floor(o.p.y / PICK_PX), grp = [];
        for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) (cell[key(cx + dx, cy + dy)] || []).forEach((q) => { if (!used.has(q) && q.p.distanceTo(o.p) <= PICK_PX) grp.push(q); });
        if (grp.length < 2) continue;
        grp.forEach((q) => used.add(q));
        const c = map.unproject(L.point(grp.reduce((s, q) => s + q.p.x, 0) / grp.length, grp.reduce((s, q) => s + q.p.y, 0) / grp.length), z);
        L.marker(c, { pane: 'haloPane', interactive: false, icon: L.divIcon({ className: 'halo', html: `<b>${grp.length}</b>`, iconSize: [40, 40], iconAnchor: [20, 20] }) }).addTo(haloLayer);
      }
    }, 120);
  }
  map.on('zoomend moveend', drawHalos);

  // ---------- Couches de points (webcams, observations, balises) ----------
  // Regroupement des points en vue large : pastilles numérotées qui s'ouvrent quand on zoome (dès le zoom 9 tout est détaillé)
  const KIND = { '📷': 'webcam', '✈️': 'terrain', '🚩': 'observation', '💨': 'balise vent', '📄': 'SUP AIP' };
  const ptsCluster = L.markerClusterGroup({
    disableClusteringAtZoom: 9, maxClusterRadius: 46, showCoverageOnHover: false, spiderfyOnMaxZoom: false, chunkedLoading: true,
    iconCreateFunction: (c) => {
      const kids = c.getAllChildMarkers(), cnt = {};
      kids.forEach((m) => { const k = KIND[((m._pick && m._pick.label) || '').split(' ')[0]] || 'point'; cnt[k] = (cnt[k] || 0) + 1; });
      const n = kids.length, sz = n < 10 ? 30 : n < 40 ? 36 : 42;
      const title = Object.entries(cnt).map(([k, v]) => `${v} ${k}${v > 1 ? 's' : ''}`).join(', ');
      return L.divIcon({ className: cnt.terrain || cnt['SUP AIP'] ? 'clu' : 'clu clu-calm', iconSize: [sz, sz], html: `<b title="${title} — clic pour zoomer">${n}</b>` });
    },
  }).addTo(map);
  const sub = () => L.featureGroup.subGroup(ptsCluster);
  const layers = {
    metar: L.layerGroup(), apt: sub(), camAero: sub(), cam: sub(),
    obs: sub(), wind: sub(), radar: L.layerGroup(), vig: L.layerGroup(), foudre: L.layerGroup(), trafic: L.layerGroup(), altitude: L.layerGroup(), cables: L.layerGroup(),
    notam: L.layerGroup(), supaip: sub(),
    asp: L.layerGroup(), siv: L.layerGroup(), zones: L.layerGroup(), rtba: L.layerGroup(), vfr: L.layerGroup(),
  };
  // licence communautaire Pioupiou : crédit et lien vers openwindmap.org exigés, dans une partie visible (affiché tant que la couche est visible)
  layers.wind.options.attribution = 'Vent : (c) contributeurs du réseau <a href="https://openwindmap.org" target="_blank" rel="noopener">OpenWindMap</a>';
  let AIR = null, airLoading = null;   // calques espaces aériens (chargés à la demande)
  const searchIndex = []; // {label, sub, lat, lon, action}
  const SOURCES = window.SOURCES || [];
  const fcstByIcao = {};

  for (const s of SOURCES) {
    if (s.t === 'fcst') {
      const m = s.n.match(/LF[A-Z]{2}/g);
      (m || []).forEach((icao) => { fcstByIcao[icao] = s; });
      continue;
    }
    let icon, layer;
    if (s.t === 'cam') {
      layer = s.a ? layers.camAero : layers.cam;
      icon = divIcon(svgCam(s.a ? '#ffd34d' : '#e8f6ff'), [22, 22], [11, 11]);
    } else if (s.t === 'obs') {
      layer = layers.obs; icon = divIcon(svgFlag, [18, 22], [3, 21], 'mk mk-obs');
    } else if (s.t === 'wind') {
      layer = layers.wind;
      icon = divIcon(`<svg width="18" height="18" viewBox="0 0 18 18"><circle cx="9" cy="9" r="6.5" fill="#7fffd4" stroke="#003a5c" stroke-width="2"/></svg>`, [18, 18], [9, 9]);
    } else continue;
    const mk = s._mk = L.marker([s.la, s.lo], { icon, title: '', riseOnHover: true })
      .bindTooltip(tipHtml(s.n, s.img), { className: 'tip', direction: 'top', offset: [0, -10] });
    bindPick(mk, (s.t === 'cam' ? '📷 ' : s.t === 'obs' ? '🚩 ' : '💨 ') + s.n, () => openWin(s.u, s.w, s.h));
    mk.addTo(layer);
    searchIndex.push({ label: s.n, sub: s.t === 'cam' ? 'Webcam' : s.t === 'obs' ? 'Observations' : 'Vent', lat: s.la, lon: s.lo, action: () => openWin(s.u, s.w, s.h) });
  }

  // ---------- Aérodromes ----------
  const APTS = (window.AERODROMES || []).map(([icao, name, la, lo, elev, size]) => ({ icao, name, la, lo, elev, size }));
  const aptByIcao = Object.fromEntries(APTS.map((a) => [a.icao, a]));
  const metars = {}, tafs = {}, metHist = {};   // metHist : METAR des ~24 h passées (met.no), pour la tendance
  const aptMarkers = {};

  function aptIcon(a) {
    const m = metars[a.icao];
    const nN = (NOTAM.ad[a.icao] || []).length, nNew = (NOTAM.ad[a.icao] || []).filter((n) => n.isNew).length;
    const badge = nN ? `<b class="nbadge${nNew ? ' nnew' : ''}" title="${nN} NOTAM${nNew ? ` dont ${nNew} nouveau(x)` : ''}">${nN}</b>` : '';
    if (m && window.AWW_aptIcon) return divIcon(window.AWW_aptIcon(a, m, badge), [44, 44], [22, 22], 'mk apt-metar');   // nouveau graphisme (redesign/shell.js)
    const lbl = `<span class="apt-label" style="position:absolute;left:${m ? 27 : 9}px;top:${m ? 5 : -7}px">${a.icao}${badge}<small>${esc(a.name)}</small></span>`;
    if (m) return divIcon(`<div style="position:relative">${svgMetar(m.fltCat || 'UNK', m)}${lbl}</div>`, [34, 34], [17, 17], 'mk apt-metar');
    return divIcon(`<div style="position:relative"><svg width="14" height="14" viewBox="0 0 14 14"><circle cx="7" cy="7" r="5" fill="#073450" stroke="#6fe000" stroke-width="2.6"/></svg>${lbl}</div>`, [14, 14], [7, 7], 'mk apt-plain');
  }
  function aptTip(a) {
    const m = metars[a.icao];
    const e = escaleOf(a.icao), fee = feeFor(a.icao);
    const esc2 = e ? `<br>⛽ ${e.none ? 'pas de carburant' : (e.fuel && e.fuel.length ? esc(e.fuel.join(' · ')) + (e.fuel_season ? ' ⚠️ pas toute l\'année' : '') : '?')}${fee ? ` · taxe ${esc(fee.tarif)}` : ''}` : (fee ? `<br>Taxe ${esc(fee.tarif)}` : '');
    return `<b>${a.icao}</b> ${esc(a.name)}${m ? `<br><span class="cat c-${m.fltCat || 'UNK'}">${m.fltCat || '?'}</span> <code style="font-size:11px">${esc(m.rawOb)}</code>` : ''}${esc2}`;
  }
  // Redessin incrémental : au démarrage la fonction est appelée 4 fois (base, METAR, NOTAM, fiches escale) ;
  // seuls les marqueurs dont l'icône, l'infobulle ou la couche ont changé sont mis à jour (avant : tout supprimé puis recréé à chaque appel)
  function aptSig(a) { return `${metars[a.icao] ? 1 : 0}|${aptIcon(a).options.html}|${aptTip(a)}`; }
  function drawAerodromes() {
    // Stations METAR absentes de la base (ex. Espagne) : ajout à la liste des aérodromes
    for (const m of Object.values(metars)) {
      if (aptByIcao[m.icaoId]) continue;
      const a = { icao: m.icaoId, name: (m.name || '').replace(/,.*$/, ''), la: m.lat, lo: m.lon, elev: Math.round((m.elev || 0) * 3.281) };
      APTS.push(a); aptByIcao[a.icao] = a;
      searchIndex.push({ label: `${a.icao} ${a.name}`, sub: 'Aérodrome', lat: a.la, lon: a.lo, action: () => showAerodrome(a.icao) });
    }
    for (const a of APTS) {
      const sig = aptSig(a), onMetar = !!metars[a.icao];
      let mk = aptMarkers[a.icao];
      if (mk && mk._sig === sig) continue;
      if (!mk) {
        mk = aptMarkers[a.icao] = bindPick(L.marker([a.la, a.lo], { icon: aptIcon(a), zIndexOffset: onMetar ? 500 : 0 })
          .bindTooltip(aptTip(a), { className: 'tip', direction: 'top', offset: [0, -12] }), `✈️ ${a.icao} ${a.name}`, () => showAerodrome(a.icao));
        mk._onMetar = onMetar; mk.addTo(onMetar ? layers.metar : layers.apt);
      } else {
        mk.setIcon(aptIcon(a)); mk.setTooltipContent(aptTip(a)); mk.setZIndexOffset(onMetar ? 500 : 0);
        if (mk._onMetar !== onMetar) { (mk._onMetar ? layers.metar : layers.apt).removeLayer(mk); mk._onMetar = onMetar; mk.addTo(onMetar ? layers.metar : layers.apt); }
      }
      mk._sig = sig;
    }
    drawHalos(); drawFavs();
  }
  for (const a of APTS) searchIndex.push({ label: `${a.icao} ${a.name}`, sub: 'Aérodrome', lat: a.la, lon: a.lo, action: () => showAerodrome(a.icao) });

  // ---------- Données en direct ----------
  const status = $('#status');
  const setStatus = (t) => { status.textContent = t; };
  const bboxParam = `${BBOX.s},${BBOX.w},${BBOX.n},${BBOX.e}`;

  // copies locales servies par sw.js : jamais en silence (pastille sous l'état des METAR, et journal)
  const copies = {};
  function copyText(c, now = Date.now()) {
    const l = Object.entries(c); if (!l.length) return '';
    const t = (ms) => (Number.isFinite(ms) ? `${new Date(ms).toISOString().slice(11, 16)} UTC, il y a ${agoMin(now - ms)}` : 'heure inconnue');
    const g = {}; l.forEach(([n, ms]) => (g[t(ms)] ||= []).push(n.replace(/\.json$/, '')));   // regroupées par heure de copie
    return `📦 Copie gardée sur l'appareil (hors ligne ou réseau lent) : ${Object.entries(g).map(([w, ns]) => `${ns.join(', ')} de ${w}`).join(' · ')}`;
  }
  const agoMin = (ms) => (ms < 72e5 ? `${Math.max(0, Math.round(ms / 6e4))} min` : ms < 1728e5 ? `${Math.round(ms / 36e5)} h` : `${Math.round(ms / 864e5)} jours`);
  console.assert(agoMin(-5) === '0 min' && agoMin(91 * 6e4) === '91 min' && agoMin(5 * 36e5) === '5 h' && agoMin(63679 * 6e4) === '44 jours', 'agoMin');
  console.assert(copyText({}) === '' && copyText({ 'metar.json': Date.parse('2026-11-26T10:05:00Z') }, Date.parse('2026-11-26T12:05:00Z')) === '📦 Copie gardée sur l\'appareil (hors ligne ou réseau lent) : metar de 10:05 UTC, il y a 2 h'
    && /taf de heure inconnue/.test(copyText({ 'taf.json': NaN })) && /: metar, taf de 10:05/.test(copyText({ 'metar.json': 1795687500000, 'taf.json': 1795687500000 }, 1795687500000)), 'copyText');
  function noteCopy(url, cp) {
    const n = url.replace(/[?#].*$/, '').split('/').pop();
    if (cp == null) { if (!(n in copies)) return; delete copies[n]; } else { copies[n] = Date.parse(cp); console.warn(`copie locale servie (hors ligne ou réseau lent) : ${n}, enregistrée ${cp}`); }
    let el = document.getElementById('copies');
    if (!el && status && status.parentElement) { el = document.createElement('span'); el.id = 'copies'; el.className = 'copies'; status.parentElement.appendChild(el); }
    if (el) el.textContent = copyText(copies);
  }
  // délai maximum : une requête bloquée (réseau mobile, GitHub lent) ne laisse plus le chargement tourner sans fin
  async function getJSON(url, cache = 'no-store', ms = 25000, lire = 'json') {
    const c = new AbortController(), t = setTimeout(() => c.abort(), ms);
    try {
      const r = await fetch(url, { cache, signal: c.signal });
      if (!r.ok) throw Object.assign(new Error(r.status + ' ' + url), { http: true });
      const cp = r.headers && r.headers.get ? r.headers.get('X-AWW-Copie') : null;   // sw.js : réponse servie depuis la copie de l'appareil (hors ligne ou réseau lent)
      noteCopy(url, cp);
      return await r[lire]();
    } catch (e) {
      throw e.name === 'AbortError' ? new Error(`délai dépassé (${ms / 1000} s) : ${url}`) : e;
    } finally { clearTimeout(t); }
  }

  // Extension : appels directs (permissions d'hôte). Site web (GitHub Pages) : fichiers data/live/
  // rafraîchis automatiquement par la GitHub Action (les API officielles bloquent le CORS).
  const IS_EXT = !!(window.chrome && chrome.runtime && chrome.runtime.id);
  const CFG = window.AWW_CONFIG || {};
  const STATIC_LIVE = ['zones.json', 'circuits.json', 'airspaces.json', 'vac.json', 'escale.json', 'escale_idx.json', 'cams_status.json', 'vfr_points.json', 'runways.json'];
  async function getLive(name) {
    const bases = IS_EXT && CFG.liveUrl ? [CFG.liveUrl.replace(/\/$/, '') + '/', ''] : [''];
    let last;
    for (const b of bases) {
      const fresh = !STATIC_LIVE.includes(name);
      const get = () => getJSON(`${b}data/live/${name}${fresh ? `?t=${Date.now()}` : ''}`, fresh ? 'no-store' : 'default');
      // réseau coupé ou délai dépassé : un nouvel essai ; fichier absent (404) : pas la peine
      try { return await get().catch((e) => { if (e.http) throw e; return get(); }); } catch (e) { last = e; }
    }
    throw last;
  }

  // ---------- METAR / TAF en direct sur le site (met.no, CORS ouvert) : la GitHub Action peut avoir plusieurs heures de retard ----------
  const toUnix = (dd, hh, mm) => {
    const n = new Date(); let y = n.getUTCFullYear(), mo = n.getUTCMonth();
    if (+dd > n.getUTCDate() + 1) { mo--; if (mo < 0) { mo = 11; y--; } }
    return Date.UTC(y, mo, +dd, +hh, +mm) / 1000;
  };
  function parseMetar(raw) {
    const s = raw.replace(/=\s*$/, '').replace(/\s+/g, ' ').trim();
    const tok = s.split(' ');
    let i = 0, type = 'METAR';
    if (/^(METAR|SPECI)$/.test(tok[0])) type = tok[i++];
    const icao = tok[i++], tm = /^(\d\d)(\d\d)(\d\d)Z$/.exec(tok[i++] || '');
    if (!tm || !/^[A-Z]{4}$/.test(icao)) return null;
    const m = { icaoId: icao, rawOb: s, obsTime: toUnix(tm[1], tm[2], tm[3]), clouds: [], metarType: type };
    let vis = null; const wx = [];
    for (; i < tok.length; i++) {
      const x = tok[i]; let r;
      if (/^(TEMPO|BECMG|NOSIG|RMK)$/.test(x)) break;
      if ((r = /^(\d{3}|VRB)(\d{2,3})(G(\d{2,3}))?(KT|MPS)$/.exec(x))) { const k = r[5] === 'MPS' ? 1.944 : 1; m.wdir = r[1] === 'VRB' ? 'VRB' : +r[1]; m.wspd = Math.round(+r[2] * k); if (r[4]) m.wgst = Math.round(+r[4] * k); continue; }
      if ((r = /^(\d{3})V(\d{3})$/.exec(x))) { m.wvar = [+r[1], +r[2]]; continue; }   // direction variable (secteur dans le sens horaire)
      if (x === 'CAVOK') { vis = 10000; continue; }
      if ((r = /^(\d{4})(NDV)?$/.exec(x)) && vis == null) { vis = +r[1]; continue; }
      if ((r = /^(FEW|SCT|BKN|OVC|VV)(\d{3}|\/\/\/)/.exec(x))) { m.clouds.push({ cover: r[1] === 'VV' ? 'OVX' : r[1], base: r[2] === '///' ? null : +r[2] * 100 }); continue; }
      if ((r = /^(M?\d\d)\/(M?\d\d)?$/.exec(x))) { const f = (v) => v == null ? null : v[0] === 'M' ? -+v.slice(1) : +v; m.temp = f(r[1]); m.dewp = f(r[2]); continue; }
      if ((r = /^Q(\d{4})$/.exec(x))) { m.altim = +r[1]; continue; }
      if (/^[-+]?(VC)?(MI|BC|PR|DR|BL|SH|TS|FZ)?(DZ|RA|SN|SG|PL|GR|GS|UP|BR|FG|FU|VA|DU|SA|HZ|PO|SQ|FC|SS|DS)+$/.test(x) || /^[-+]?(VC)?(TS|SH)$/.test(x)) wx.push(x);
    }
    if (vis != null) m.visib = vis >= 9999 ? '10+' : +(vis / 1609.34).toFixed(2);
    const unknown = vis == null || m.clouds.some((c) => ['BKN', 'OVC', 'OVX'].includes(c.cover) && c.base == null);   // capteur en panne (////)
    if (wx.length) m.wxString = wx.join(' ');
    const ceil = m.clouds.filter((c) => ['BKN', 'OVC', 'OVX'].includes(c.cover) && c.base != null).reduce((a, c) => Math.min(a, c.base), 99999);
    const vkm = vis == null ? 99 : vis / 1000;
    m.fltCat = unknown && ceil >= 3000 && vkm > 8 ? 'UNK' : ceil < 500 || vkm < 1.6 ? 'LIFR' : ceil < 1000 || vkm < 4.8 ? 'IFR' : ceil <= 3000 || vkm <= 8 ? 'MVFR' : 'VFR';
    return m;
  }
  console.assert(['LFBP 171200Z 24010KT CAVOK 12/10 Q1012', 'LFBP 171200Z 24010KT 9999 OVC003 12/10 Q1012', 'LFBP 171200Z AUTO 24010KT //// BKN/// 12/10 Q1012', 'LFBP 171200Z 24010KT 3000 BKN/// 12/10 Q1012']
    .map((r) => parseMetar(r).fltCat).join() === 'VFR,LIFR,UNK,IFR', 'parseMetar : catégories de vol');
  console.assert(parseMetar('LFBP 171200Z 24012G25KT 200V280 9999 FEW030 12/10 Q1012').wvar.join() === '200,280' && parseMetar('LFBP 171200Z 24012KT 9999 12/10 Q1012').wvar === undefined, 'parseMetar : secteur dddVddd');
  // secteur variable dddVddd relu dans le texte brut : les METAR au format aviationweather (collecte) n'ont pas de champ wvar
  function wvarOf(raw) { const v = /\s(\d{3})V(\d{3})(?=\s|$)/.exec(raw || ''); return v ? [+v[1], +v[2]] : undefined; }
  console.assert(wvarOf('LFBP 211200Z 28012KT 240V320 9999 FEW030 12/10 Q1012').join() === '240,320' && wvarOf('LFBP 211200Z 28012KT 9999 12/10 Q1012') === undefined && wvarOf(undefined) === undefined, 'wvarOf');
  // période de validité d'un TAF (groupe JJHH/JJHH après l'heure d'émission), en secondes Unix ; la fin se compte depuis le début (TAF de 30 h, fin de mois)
  const tafValid = (raw, start = (d, h) => toUnix(d, h, 0)) => {
    const v = /\b(\d\d)(\d\d)\/(\d\d)(\d\d)\b/.exec(String(raw).replace(/^.*?\d{6}Z/, '')); if (!v) return {};
    const f = start(v[1], v[2]), d0 = new Date(f * 1000); let days = +v[3] - +v[1];
    if (days < 0) days += new Date(Date.UTC(d0.getUTCFullYear(), d0.getUTCMonth() + 1, 0)).getUTCDate();
    return { validTimeFrom: f, validTimeTo: f + (days * 24 + +v[4] - +v[2]) * 3600 };
  };
  console.assert((() => { const st = (d, h) => Date.UTC(2026, 11, +d, +h) / 1000, a = tafValid('TAF LFBP 171700Z 1718/1818 24010KT 9999', st), b = tafValid('TAF LFBP 311700Z 3118/0124 24010KT', st);
    return a.validTimeFrom === Date.UTC(2026, 11, 17, 18) / 1000 && a.validTimeTo === Date.UTC(2026, 11, 18, 18) / 1000 && b.validTimeTo === Date.UTC(2027, 0, 2, 0) / 1000 && !tafValid('TAF LFBP 171700Z NIL', st).validTimeFrom; })(), 'tafValid');
  // relais du Worker (connector/worker.js, GET /metar) : le navigateur n'appelle plus met.no ; réponse non conforme -> erreur (jamais « aucun METAR »)
  const metarRelayUrl = (u, ids) => (u ? `${u.replace(/\/+$/, '')}/metar?ids=${ids.join(',')}` : '');
  console.assert(metarRelayUrl('https://a.workers.dev/', ['LFBP', 'LFBZ']) === 'https://a.workers.dev/metar?ids=LFBP,LFBZ' && metarRelayUrl('', ['LFBP']) === '', 'metarRelayUrl');
  async function viaRelay(ids) {
    const url = metarRelayUrl(IA_URL, ids); if (!url) throw new Error('pas de relais');
    const r = await fetch(url, AbortSignal.timeout ? { signal: AbortSignal.timeout(8000) } : {});
    if (!r.ok) throw new Error(`relais HTTP ${r.status}`);
    const d = await r.json(); if (!d || typeof d.metar !== 'string') throw new Error('relais : réponse inattendue');
    return [d.metar, typeof d.taf === 'string' ? d.taf : ''];
  }
  async function liveMetNo(ids) {
    const q = ids.join(',');
    // shortcut: appel direct à met.no si le relais manque (route /metar pas encore déployée, Worker en panne) ; à retirer une fois le relais vérifié en ligne
    const [mt, tf] = await viaRelay(ids).catch((e) => { console.warn('relais METAR indisponible, appel direct à met.no :', e.message); return Promise.all([
      fetch(`https://api.met.no/weatherapi/tafmetar/1.0/metar.txt?icao=${q}`).then((r) => r.ok ? r.text() : ''),
      fetch(`https://api.met.no/weatherapi/tafmetar/1.0/taf.txt?icao=${q}`).then((r) => r.ok ? r.text() : '').catch(() => ''),
    ]); });
    const met = [], taf = [];
    mt.split(/=\s*\n?/).map((l) => l.trim()).filter(Boolean).forEach((l) => { const m = parseMetar(l); if (m) met.push(m); });
    tf.split(/=\s*\n?/).map((l) => l.replace(/\s+/g, ' ').trim()).filter(Boolean).forEach((l) => {
      const r = /^(?:TAF )?(?:AMD |COR )?([A-Z]{4}) (\d\d)(\d\d)(\d\d)Z/.exec(l);
      if (r) taf.push({ icaoId: r[1], rawTAF: 'TAF ' + l.replace(/^TAF /, ''), issueTime: new Date(toUnix(r[2], r[3], r[4]) * 1000).toISOString(), ...tafValid(l) });
    });
    return { met, taf };
  }
  let metarSrc = '';

  async function loadMetarTaf() {
    try {
      const [mt, tf] = IS_EXT ? await Promise.all([
        getJSON(`https://aviationweather.gov/api/data/metar?bbox=${bboxParam}&format=json`),
        getJSON(`https://aviationweather.gov/api/data/taf?bbox=${bboxParam}&format=json`).catch(() => []),
      ]) : await Promise.all([
        getLive('metar.json').then((d) => d.data),
        getLive('taf.json').then((d) => d.data).catch(() => []),
      ]);
      for (const k of Object.keys(metars)) delete metars[k];
      for (const m of mt) {
        const keep = aptByIcao[m.icaoId] || /^LE/.test(m.icaoId);
        if (!keep) continue;
        if (!/^(VFR|MVFR|IFR|LIFR|UNK)$/.test(m.fltCat)) delete m.fltCat;   // catégorie inconnue : jamais insérée telle quelle dans le HTML (classe, texte)
        if (!m.wvar) m.wvar = wvarOf(m.rawOb);
        if (!metars[m.icaoId] || metars[m.icaoId].obsTime < m.obsTime) metars[m.icaoId] = m;
      }
      for (const t of tf) if (!tafs[t.icaoId] || tafs[t.icaoId].issueTime < t.issueTime) tafs[t.icaoId] = t;
      metarSrc = IS_EXT ? 'direct' : 'collecte';
      if (!IS_EXT) {   // site : on complète par les observations en direct
        try {
          const ids = [...new Set([...Object.keys(metars), ...STATIONS])].filter((k) => /^(LF|LE)/.test(k));
          const live = await liveMetNo(ids);
          for (const k of Object.keys(metHist)) delete metHist[k]; live.met.forEach((m) => (metHist[m.icaoId] ||= []).push(m));
          for (const m of live.met) {
            const old = metars[m.icaoId], a = aptByIcao[m.icaoId];
            if (!old && !a) continue;
            if (old && old.obsTime >= m.obsTime) continue;
            metars[m.icaoId] = { lat: old ? old.lat : a.la, lon: old ? old.lon : a.lo, elev: old ? old.elev : Math.round((+a.elev || 0) / 3.281), name: old ? old.name : a.name, ...m };
          }
          for (const t of live.taf) if (!tafs[t.icaoId] || tafs[t.icaoId].issueTime < t.issueTime) tafs[t.icaoId] = t;
          metarSrc = 'direct';   // source directe consultée (même si elle n'avait rien de plus récent que la collecte)
        } catch (e) { console.warn('METAR direct (met.no) indisponibles, données de la collecte', e); }
      }
      Object.keys(metars).forEach((k) => STATIONS.add(k)); store.set('stations', [...STATIONS]);
      drawAerodromes();
      if (!Object.keys(metars).length) { setStatus('Aucun METAR reçu (collecte vide ?) — nouvel essai dans 10 min'); status.style.color = 'var(--warn-text)'; return; }
      const newest = Math.max(...Object.values(metars).map((m) => m.obsTime || 0));
      const age = Math.round((Date.now() / 1000 - newest) / 60);
      const hhmm = (d) => d.toISOString().slice(11, 16);
      const nxt = new Date(Math.floor(newest / 1800) * 1800e3 + 1800e3 + 5 * 6e4);   // METAR toutes les 30 min, publiés ~5 min après
      setStatus(`${Object.keys(metars).length} METAR · ${Object.keys(tafs).length} TAF · ${metarSrc === 'direct' ? 'en direct' : 'collecte'} · dernier METAR ${hhmm(new Date(newest * 1000))} UTC (il y a ${age} min), prochain vers ${hhmm(nxt)}`);
      status.style.color = age > 45 ? 'var(--warn-text)' : '';
      if (openedIcao) showAerodrome(openedIcao, false);
    } catch (e) {
      console.warn(e);
      drawAerodromes();
      setStatus('METAR indisponibles (connexion ?) — nouvel essai dans 10 min');
      throw e;
    }
  }
  const STATIONS = new Set(store.get('stations', []));

  let windLive = [];
  async function loadPiouPiou() {
    try {
      const d = (await getJSON('https://api.pioupiou.fr/v1/live/all')).data || [];
      windLive.forEach((m) => layers.wind.removeLayer(m)); windLive = [];
      const now = Date.now();
      const num = (v) => (Number.isFinite(v) ? v : undefined);   // service tiers : nombres seulement (du texte passerait en HTML dans l'infobulle et la flèche)
      for (const p of d) {
        const loc = p.location || {}, me = p.measurements || {};
        if (loc.latitude == null || loc.longitude == null) continue;
        if (loc.latitude < BBOX.s || loc.latitude > BBOX.n || loc.longitude < BBOX.w || loc.longitude > BBOX.e) continue;
        if (!me.date || now - Date.parse(me.date) > 3 * 3600e3 || (p.status && p.status.state !== 'on')) continue;
        const avg = num(me.wind_speed_avg), max = num(me.wind_speed_max), hd = num(me.wind_heading);
        const icon = divIcon(windMark(hd, avg), [38, 38], [19, 19]);
        const name = (p.meta && p.meta.name) || 'PiouPiou ' + p.id;
        const age = Math.round((now - Date.parse(me.date)) / 60000);
        const wm = bindPick(L.marker([loc.latitude, loc.longitude], { icon })
          .bindTooltip(`<b>${esc(name)}</b> (OpenWindMap)<br>Vent ${hd == null ? '(direction non indiquée)' : `du ${deg360(hd)}°${kt(avg) != null && kt(avg) < 3 ? ' (vent faible)' : ''}`} · moy ${kt(avg) ?? '?'} kt · rafales ${kt(max) ?? '?'} kt<br><span style="opacity:.7">il y a ${age} min${hd == null || (kt(avg) != null && kt(avg) < 3) ? '' : ' · le trait montre d\'où vient le vent'}</span>`, { className: 'tip', direction: 'top' }),
        `💨 ${name}`, () => openWin(`https://www.openwindmap.org/PP${p.id}`, 800, 0));
        layers.wind.addLayer(wm); windLive.push(wm);
      }
    } catch (e) { console.warn('pioupiou', e); throw e; }
  }

  // ---------- Images météo (radar, éclairs) : jamais d'image sans heure ni de plus de 30 min (seuil du site). Sinon rien n'est dessiné et c'est écrit sur la carte : une carte vide ne doit pas se lire « pas d'orage »
  const imageOk = (t, now = Date.now()) => Number.isFinite(t) && now - t <= 30 * 60e3 && t - now < 5 * 60e3;
  console.assert(imageOk(0, 30 * 60e3) && !imageOk(0, 31 * 60e3) && !imageOk(NaN, 0) && !imageOk(10 * 60e3, 0), 'imageOk : ancienne, sans heure ou future, refusée');
  const imgEtat = {}, imgCtl = L.control({ position: 'bottomright' });
  imgCtl.onAdd = () => { const d = document.createElement('div'); d.className = 'img-etat'; d.setAttribute('role', 'status'); return d; };
  function direImage(k, txt) {
    if ((imgEtat[k] || '') === txt) return;
    imgEtat[k] = txt; const t = Object.values(imgEtat).filter(Boolean); if (!t.length) { imgCtl.remove(); return; }
    if (!imgCtl._map) imgCtl.addTo(map);
    const d = imgCtl.getContainer(); d.setAttribute('aria-live', t.some((x) => x.startsWith('⚠️')) ? 'polite' : 'off'); d.innerHTML = t.map(esc).join('<br>');   // l'heure du radar change à chaque image : seules les alertes sont lues à voix haute
  }
  // ---------- Radar pluie (RainViewer) ----------
  let radarFrames = [], radarIdx = 0, radarTimer = null, radarLayers = [], radarPlaying = true, radarTrou = false;
  function videRadar() {   // l'ancienne image est retirée : elle passerait pour la pluie de maintenant
    radarLayers.forEach((l) => layers.radar.removeLayer(l)); radarLayers = []; radarFrames = [];
    $('#radar-time').textContent = 'non disponible, à vérifier'; if (map.hasLayer(layers.radar)) direImage('radar', '⚠️ Radar non disponible, à vérifier');
  }
  async function loadRadar() {
    showRadarFrame();   // images d'une ouverture précédente ou d'avant la veille : vérifiées sans attendre le réseau
    try {
      const d = await getJSON('https://api.rainviewer.com/public/weather-maps.json');
      const past = ((d.radar && d.radar.past) || []).slice(-6); // 1 h, limite le nombre de tuiles
      if (!past.length || !imageOk(past[past.length - 1].time * 1000)) throw new Error('dernière image absente ou trop ancienne');
      radarLayers.forEach((l) => layers.radar.removeLayer(l));
      radarFrames = past; radarTrou = false;
      radarLayers = radarFrames.map((f) => L.tileLayer(`${d.host}${f.path}/256/{z}/{x}/{y}/2/1_1.png`, {
        pane: 'radarPane', opacity: 0, maxNativeZoom: 7, maxZoom: 15, attribution: 'Radar © RainViewer',
      }).on('tileerror', () => { radarTrou = true; showRadarFrame(); }));
      radarLayers.forEach((l) => layers.radar.addLayer(l));
      radarIdx = radarFrames.length - 1;
      showRadarFrame();
    } catch (e) { console.warn('radar', e); videRadar(); }
  }
  function showRadarFrame() {
    if (!radarFrames.length) return;
    if (!imageOk(radarFrames[radarFrames.length - 1].time * 1000)) { videRadar(); return; }   // page endormie : la boucle repart avant la relecture
    radarLayers.forEach((l, i) => l.setOpacity(i === radarIdx ? 1 : 0));
    const h = new Date(radarFrames[radarIdx].time * 1000).toISOString().slice(11, 16) + ' UTC'; $('#radar-time').textContent = h;
    if (map.hasLayer(layers.radar)) direImage('radar', radarTrou ? `⚠️ Radar incomplet, à vérifier (image de ${h})` : `Radar : image de ${h}`);
  }
  function radarLoop(on) {
    clearInterval(radarTimer);
    if (on && radarPlaying) radarTimer = setInterval(() => {
      radarIdx = (radarIdx + 1) % Math.max(radarLayers.length, 1); showRadarFrame();
    }, 900);
  }
  $('#radar-play').addEventListener('click', () => {
    radarPlaying = !radarPlaying; $('#radar-play').textContent = radarPlaying ? '⏸' : '▶';
    radarLoop(map.hasLayer(layers.radar));
  });

  // ---------- Vigilance Météo-France (flux MeteoAlarm, collecté avec le reste) et éclairs (satellite MTG, EUMETSAT) ----------
  let VIG = null;
  const VIG_COL = ['', skinCol('--aww-vigilance-jaune', '#ffd60a'), skinCol('--aww-vigilance-orange', '#ff8a00'), skinCol('--aww-vigilance-rouge', '#e3001b')], VIG_TXT = ['', 'jaune', 'orange', 'rouge'];
  const normDep = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[-'’]/g, ' ');
  const DEPS = (window.BASEMAP && window.BASEMAP.features || []).filter((f) => f.properties.k === 'dep');
  const vigOf = (name, a = Date.now(), b = a) => ((VIG && VIG.byNorm[normDep(name)]) || []).filter((w) => Date.parse(w.from) <= b && Date.parse(w.to) >= a);
  async function loadVig() {
    const d = await getLive('vigilance.json');
    VIG = { ...d, byNorm: Object.fromEntries(Object.entries(d.deps || {}).map(([k, v]) => [normDep(k), v])) };
    if (map.hasLayer(layers.vig)) drawVig();
  }
  function drawVig() {
    layers.vig.clearLayers();
    if (!VIG) return;
    for (const f of DEPS) {
      const w = vigOf(f.properties.n, Date.now(), Date.now() + 24 * 3600e3);
      if (!w.length) continue;
      const lvl = Math.max(...w.map((x) => x.lvl));
      const hm = (s) => new Date(s).toLocaleString('fr-FR', { weekday: 'short', hour: '2-digit', minute: '2-digit' });
      L.geoJSON(f, { smoothFactor: 2, style: { color: VIG_COL[lvl], weight: 2, fillColor: VIG_COL[lvl], fillOpacity: lvl > 1 ? .32 : .16 } })
        .bindTooltip(`<b>${esc(f.properties.n)}</b> — vigilance ${VIG_TXT[lvl]}<br>${w.sort((x, y) => y.lvl - x.lvl).map((x) => `<span style="color:${VIG_COL[x.lvl]}">●</span> ${esc(x.ph)} (${VIG_TXT[x.lvl]}) : ${hm(x.from)} → ${hm(x.to)}`).join('<br>')}<br><span style="opacity:.7">Météo-France via MeteoAlarm — prochaines 24 h</span>`, { className: 'tip', sticky: true })
        .addTo(layers.vig);
    }
  }
  // Vigilance sur un point (pour la préparation de vol)
  const inRing = (lo, la, ring) => { let c = false; for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) { const [xi, yi] = ring[i], [xj, yj] = ring[j]; if ((yi > la) !== (yj > la) && lo < (xj - xi) * (la - yi) / (yj - yi) + xi) c = !c; } return c; };
  function depAt(la, lo) {
    return DEPS.find((f) => { const g = f.geometry, polys = g.type === 'Polygon' ? [g.coordinates] : g.coordinates; return polys.some((p) => inRing(lo, la, p[0])); });
  }
  // éclairs : l'heure est toujours demandée. Sans elle, EUMETSAT peut rendre une image gardée en mémoire depuis des mois, différente selon le zoom (constaté le 24/12/2026)
  const heureFoudre = (xml) => Date.parse((/<Dimension[^>]*name="time"[^>]*default="([^"]+)"/.exec(xml) || [])[1] || '');
  console.assert(heureFoudre('<Dimension name="time" default="2026-12-24T19:10:00Z" units="ISO8601">') === Date.UTC(2026, 11, 24, 19, 10) && Number.isNaN(heureFoudre('<html>')), 'heureFoudre');
  let foudreLayer = null, foudreT = 0, foudreTimer = null, foudreNo = 0;
  const videFoudre = () => { layers.foudre.clearLayers(); foudreLayer = null; foudreT = 0; };
  const direFoudre = (txt) => direImage('foudre', txt);
  function setFoudre(on) { clearTimeout(foudreTimer); foudreNo++; if (on) majFoudre(foudreNo); else { videFoudre(); direFoudre(''); } }
  async function majFoudre(no) {   // no : une réponse arrivée après un changement de la case est ignorée
    const suite = (ms) => { clearTimeout(foudreTimer); foudreTimer = setTimeout(() => majFoudre(no), ms); };
    const ko = (e) => { if (no !== foudreNo) return; console.warn('éclairs', e); videFoudre(); direFoudre('⚠️ Éclairs non disponibles, à vérifier'); suite(60e3); };
    if (!foudreLayer) direFoudre('Éclairs : chargement…');
    try {
      const t = heureFoudre(await getJSON('https://view.eumetsat.int/geoserver/mtg_fd/li_afa/wms?service=WMS&version=1.3.0&request=GetCapabilities', 'no-store', 25000, 'text'));
      if (no !== foudreNo) return;
      if (!imageOk(t)) throw new Error('heure de la dernière image inconnue ou trop ancienne');
      if (t !== foudreT) {
        videFoudre(); foudreT = t; const h = new Date(t).toISOString();
        const l = foudreLayer = L.tileLayer.wms('https://view.eumetsat.int/geoserver/wms', { layers: 'mtg_fd:li_afa', format: 'image/png', transparent: true, version: '1.3.0', time: h.replace('.000', ''), opacity: .9, attribution: 'Éclairs : EUMETSAT MTG Lightning Imager' });
        direFoudre('Éclairs : chargement…');
        l.on('tileerror', () => { if (l === foudreLayer) ko(new Error('image incomplète')); }).on('load', () => { if (l === foudreLayer) direFoudre(`Éclairs : image de ${h.slice(11, 16)} UTC`); }).addTo(layers.foudre);
      }
      if (foudreLayer) suite(5 * 60e3);
    } catch (e) { ko(e); }
  }
  document.addEventListener('visibilitychange', () => { if (document.hidden) return; if (map.hasLayer(layers.foudre)) setFoudre(true); if (map.hasLayer(layers.radar)) loadRadar(); });   // tablette rallumée : l'image d'avant la veille est vérifiée tout de suite

  // ---------- Gestion des calques ----------
  const layerState = store.get('layers', {});
  document.querySelectorAll('input[data-layer]').forEach((cb) => {
    const k = cb.dataset.layer;
    if (k in layerState) cb.checked = layerState[k];
    const apply = (ev) => {   // ev absent : appel de démarrage, avant la déclaration de NOTAM (chargés ensuite par loadNotamSup)
      if (cb.checked) layers[k].addTo(map); else map.removeLayer(layers[k]);
      drawHalos();
      if (cb.checked && ['asp', 'siv', 'zones', 'rtba', 'vfr'].includes(k)) {   // au démarrage (ev absent) : après METAR / NOTAM, pour ne pas leur disputer le réseau (RTBA cochée par défaut)
        if (ev) loadAirLayers().catch(() => {}); else (window.requestIdleCallback ? (f) => requestIdleCallback(f, { timeout: 2500 }) : (f) => setTimeout(f, 1500))(() => loadAirLayers().catch(() => {}));
      }
      if (ev && cb.checked && k === 'notam' && NOTAM.partial) loadNotamFull().catch((e) => console.warn('notam', e));
      layerState[k] = cb.checked; store.set('layers', layerState);
      if (k === 'foudre') setFoudre(cb.checked);
      if (k === 'vig' && cb.checked) drawVig();
      if (k === 'altitude' && cb.checked) { if (window.AWW_altitude) window.AWW_altitude.maj(); else setTimeout(() => { if (window.AWW_altitude) return; const s = document.createElement('script'); s.src = 'redesign/altitude.js'; s.onerror = () => { s.remove(); $('#altitude-dit').textContent = 'Couche non chargée : réessaie avec du réseau.'; }; document.head.append(s); }); }   // après la fin de map.js : la couche lit window.AWW
      if (k === 'cables' && cb.checked) { if (window.AWW_cables) window.AWW_cables.maj(); else setTimeout(() => { if (window.AWW_cables) return; const s = document.createElement('script'); s.src = 'redesign/cables.js'; s.onerror = () => { s.remove(); $('#cables-dit').textContent = 'Couche non chargée : réessaie avec du réseau.'; }; document.head.append(s); }); }
      if (k === 'radar') {
        $('#radar-ctrl').hidden = !cb.checked;
        if (cb.checked) loadRadar().then(() => radarLoop(map.hasLayer(layers.radar))); else { radarLoop(false); direImage('radar', ''); }   // relu à chaque ouverture : des images d'une ouverture précédente peuvent dater
      }
    };
    cb.addEventListener('change', apply); apply();
  });

  // ---------- Fiche aérodrome ----------
  const detail = $('#detail'), detailBody = $('#detail-body');
  let openedIcao = null;
  // Assistant IA gratuit (connector/worker.js, route /explain) : adresse du Worker déployé ; vide = bouton caché, aucune requête
  const IA_URL = 'https://aero-meteo-mcp.aero-meteo-ouest.workers.dev';   // offre gratuite : au-delà du quota du jour, l'IA répond par une erreur (jamais facturé)
  const iaEndpoint = (u) => (u ? u.replace(/\/+$/, '') + '/explain' : '');
  const iaMsg = (j) => (j && (j.text || j.error)) || 'Réponse vide : lis les messages d\'origine.';
  console.assert(iaEndpoint('') === '' && iaEndpoint('https://a.workers.dev/') === 'https://a.workers.dev/explain' && iaMsg({ error: 'x' }) === 'x' && iaMsg(null).startsWith('Réponse vide'), 'iaEndpoint / iaMsg');
  let iaOk = false;   // devient vrai si GET /explain répond { ok: true }
  if (iaEndpoint(IA_URL)) fetch(iaEndpoint(IA_URL)).then((r) => r.ok && r.json()).then((j) => { iaOk = !!(j && j.ok); if (iaOk && openedIcao) showAerodrome(openedIcao, false); }).catch(() => {});
  $('#detail-close').addEventListener('click', () => { detail.hidden = true; openedIcao = null; });

  const toRad = (d) => d * Math.PI / 180;
  function distKm(a, b, c, d) {
    const x = toRad(d - b) * Math.cos(toRad((a + c) / 2)), y = toRad(c - a);
    return Math.sqrt(x * x + y * y) * 6371;
  }
  console.assert(distKm(43, 0, 43, 0) === 0 && Math.abs(distKm(43, 0, 44, 0) - 111.2) < 0.5 && Math.abs(distKm(43.38, -0.42, 43.47, -1.52) - 89.3) < 1, 'distKm');
  const fmtCoord = (v, p, n) => `${Math.abs(v).toFixed(3)}${v >= 0 ? p : n}`;

  function decodeMetar(m) {
    const rows = [];
    if (m.obsTime) {
      const age = Math.round((Date.now() / 1000 - m.obsTime) / 60);
      rows.push(['Observé', `${new Date(m.obsTime * 1000).toISOString().slice(11, 16)} UTC (il y a ${agoMin(age * 6e4)})`]);
    }
    if (m.wdir != null) rows.push(['Vent', `${m.wdir === 'VRB' ? 'Variable' : m.wdir + '°'} ${m.wspd ?? 0} kt${m.wgst ? ' rafales ' + m.wgst + ' kt' : ''}`]);
    if (m.visib != null) {
      const v = String(m.visib).includes('+') ? '≥ 10 km' : `${Math.round(parseFloat(m.visib) * 1.609 * 10) / 10} km`;
      rows.push(['Visibilité', v]);
    }
    if (m.wxString) rows.push(['Temps', m.wxString.split(' ').map(tafToken).join(', ')]);
    if (m.clouds && m.clouds.length) rows.push(['Nuages', m.clouds.map((c) => (c.cover === 'OVX' ? 'ciel invisible' : SKY_FR[c.cover] || c.cover) + (c.base != null ? ` à ${c.base} ft` : ' (hauteur inconnue)')).join(', ')]);
    if (m.temp != null) rows.push(['Temp / Rosée', `${m.temp} °C / ${m.dewp ?? '?'} °C`]);
    if (m.altim != null) rows.push(['QNH', `${Math.round(m.altim)} hPa`]);
    return `<dl class="decoded">${rows.map(([k, v]) => `<dt>${k}</dt><dd>${esc(v)}</dd>`).join('')}</dl>`;
  }

  // ---------- TAF en clair : une ligne par période (base, BECMG, TEMPO, PROB, FM) ----------
  const WX_FR = { MI: 'mince', BC: 'en bancs', PR: 'partiel', DR: 'chasse basse', BL: 'chasse haute', SH: 'averses', TS: 'orage', FZ: 'se congelant',
    DZ: 'bruine', RA: 'pluie', SN: 'neige', SG: 'neige en grains', PL: 'granules de glace', GR: 'grêle', GS: 'grésil', UP: 'précipitations',
    BR: 'brume', FG: 'brouillard', FU: 'fumée', VA: 'cendres', DU: 'poussière', SA: 'sable', HZ: 'brume sèche', PO: 'tourbillons', SQ: 'grains', FC: 'trombe', SS: 'tempête de sable', DS: 'tempête de poussière' };
  const SKY_FR = { FEW: 'quelques nuages', SCT: 'nuages épars', BKN: 'nuages fragmentés', OVC: 'ciel couvert' };
  const tafH = (dd, hh, mm) => `${+dd} à ${+hh} h${mm && mm !== '00' ? ' ' + mm : ''}`;
  const tafSpan = (s) => { const r = /^(\d\d)(\d\d)\/(\d\d)(\d\d)$/.exec(s); return r && (r[1] === r[3] ? `le ${+r[1]} de ${+r[2]} h à ${+r[4]} h` : `du ${tafH(r[1], r[2])} au ${tafH(r[3], r[4])}`); };
  function tafToken(t) {
    let r;
    if ((r = /^(VRB|\d{3})(\d{2,3})(?:G(\d{2,3}))?KT$/.exec(t))) return +r[2] === 0 ? 'vent calme' : `vent ${r[1] === 'VRB' ? 'variable' : r[1] + '°'} ${+r[2]} kt${r[3] ? ` rafales ${+r[3]} kt` : ''}`;
    if ((r = /^(\d{3})V(\d{3})$/.exec(t))) return `direction variant de ${r[1]}° à ${r[2]}°`;
    if (/^\d{4}$/.test(t)) return t === '9999' ? 'visibilité ≥ 10 km' : `visibilité ${+t < 1000 ? +t + ' m' : (+t / 1000).toLocaleString('fr') + ' km'}`;
    if (t === 'CAVOK') return 'CAVOK (visibilité ≥ 10 km, pas de nuage sous 5000 ft, pas de CB)';
    if (t === 'NSW') return 'fin du temps significatif';
    if (t === 'NSC' || t === 'SKC') return 'pas de nuage significatif';
    if ((r = /^(FEW|SCT|BKN|OVC|VV)(\d{3}|\/\/\/)(CB|TCU)?$/.exec(t))) {
      const h = r[2] === '///' ? '?' : +r[2] * 100;
      return r[1] === 'VV' ? `ciel invisible, visibilité verticale ${h} ft` : `${SKY_FR[r[1]]} à ${h} ft${r[3] ? (r[3] === 'CB' ? ' (cumulonimbus)' : ' (cumulus bourgeonnants)') : ''}`;
    }
    if ((r = /^T([XN])(M?\d\d)\/(\d\d)(\d\d)Z$/.exec(t))) return `température ${r[1] === 'X' ? 'max' : 'min'} ${r[2].replace('M', '-')} °C le ${tafH(r[3], r[4])}`;
    if ((r = /^(\+|-|VC)?((?:MI|BC|PR|DR|BL|SH|TS|FZ)*)((?:DZ|RA|SN|SG|PL|GR|GS|UP|BR|FG|FU|VA|DU|SA|HZ|PO|SQ|FC|SS|DS)*)$/.exec(t)) && (r[2] || r[3])) {
      const words = (r[2] + r[3]).match(/../g).map((c) => WX_FR[c]);
      return `${r[1] === '+' ? 'fort(e) ' : r[1] === '-' ? 'faible ' : ''}${words.join(' ')}${r[1] === 'VC' ? ' au voisinage' : ''}`;
    }
    return `(${t})`;
  }
  function tafPlain(raw) {
    const toks = raw.replace(/=\s*$/, '').trim().split(/\s+/);
    const out = [];
    let cur = null, i = 0;
    while (i < toks.length && !/^\d{4}\/\d{4}$/.test(toks[i])) i++;   // saute TAF, AMD, code OACI, heure d'émission
    if (i < toks.length) { cur = { k: `Valable ${tafSpan(toks[i])} (heures UTC)`, v: [] }; out.push(cur); i++; }
    const isProb = () => cur && /^Probabilité/.test(cur.k) && !cur.v.length;
    for (; i < toks.length; i++) {
      const t = toks[i]; let r;
      if (t === 'RMK') break;
      if ((r = /^PROB(\d\d)$/.exec(t))) { cur = { k: `Probabilité ${r[1]} %`, v: [] }; out.push(cur); continue; }
      if (t === 'BECMG' || t === 'TEMPO') {
        const lab = t === 'BECMG' ? 'Évolution progressive' : 'Temporairement';
        if (isProb() && !/,/.test(cur.k)) cur.k += ', ' + lab.toLowerCase(); else { cur = { k: lab, v: [] }; out.push(cur); }
        if (tafSpan(toks[i + 1] || '')) cur.k += ' ' + tafSpan(toks[++i]);
        continue;
      }
      if ((r = /^FM(\d\d)(\d\d)(\d\d)$/.exec(t))) { cur = { k: `À partir du ${tafH(r[1], r[2], r[3])}`, v: [] }; out.push(cur); continue; }
      if (isProb() && tafSpan(t)) { cur.k += ' ' + tafSpan(t); continue; }
      if (cur) cur.v.push(tafToken(t));
    }
    return out;
  }
  {
    const p = tafPlain('TAF LFBP 171100Z 1712/1812 24010KT 9999 SCT030 BECMG 1714/1716 27015G25KT TEMPO 1718/1722 4000 SHRA BKN012CB PROB30 TEMPO 1800/1806 0800 FG=');
    console.assert(p.length === 4 && p[0].k === 'Valable du 17 à 12 h au 18 à 12 h (heures UTC)' && p[0].v.join('|') === 'vent 240° 10 kt|visibilité ≥ 10 km|nuages épars à 3000 ft', 'tafPlain base', p[0]);
    console.assert(!tafPlain('TAF LFXX 171100Z NIL=').length, 'tafPlain NIL -> TAF brut affiché');
    console.assert(p[1].k === 'Évolution progressive le 17 de 14 h à 16 h' && p[1].v[0] === 'vent 270° 15 kt rafales 25 kt', 'tafPlain becmg', p[1]);
    console.assert(p[2].v.join('|') === 'visibilité 4 km|averses pluie|nuages fragmentés à 1200 ft (cumulonimbus)', 'tafPlain tempo', p[2]);
    console.assert(p[3] && p[3].k === 'Probabilité 30 %, temporairement le 18 de 0 h à 6 h' && p[3].v.join('|') === 'visibilité 800 m|brouillard', 'tafPlain prob', p[3]);
  }
  // frise TAF : catégorie de vol heure par heure (mêmes seuils que parseMetar) ; TEMPO / PROB en liseré au-dessus.
  // Lecture simplifiée (BECMG compté dès le début de son créneau) : le TAF en clair et codé reste la référence.
  function tafHours(raw, ref = Date.now()) {
    const R = new Date(ref), at = (dd, hh) => {
      let d = Date.UTC(R.getUTCFullYear(), R.getUTCMonth(), +dd, +hh);
      if (d - ref > 15 * 864e5) d = Date.UTC(R.getUTCFullYear(), R.getUTCMonth() - 1, +dd, +hh);
      else if (ref - d > 15 * 864e5) d = Date.UTC(R.getUTCFullYear(), R.getUTCMonth() + 1, +dd, +hh);
      return d;
    };
    const span = (t) => { const r = /^(\d\d)(\d\d)\/(\d\d)(\d\d)$/.exec(t); return r && [at(r[1], r[2]), at(r[3], r[4])]; };
    const read = (toks, s0) => {
      const s = { ...s0 }; let cl = null;
      for (const t of toks) {
        let r;
        if (t === 'CAVOK') { s.vis = 10; cl = cl ?? 99999; } else if (/^(NSC|SKC|NCD|CLR)$/.test(t)) cl = cl ?? 99999;
        else if (/^\d{4}$/.test(t)) s.vis = +t / 1000;
        else if ((r = /^P?(\d+)SM$/.exec(t))) s.vis = +r[1] * 1.6;   // 1 SM compté 1,6 km : 5 SM = MVFR comme dans parseMetar
        else if ((r = /^M?(\d)\/(\d)SM$/.exec(t))) s.vis = (r[1] / r[2]) * 1.6;
        else if ((r = /^(FEW|SCT|BKN|OVC|VV)(\d{3})/.exec(t))) cl = Math.min(cl ?? 99999, /^(BKN|OVC|VV)$/.test(r[1]) ? +r[2] * 100 : 99999);
      }
      if (cl != null) s.ceil = cl;
      return s;
    };
    const cat = (s) => (s.ceil < 500 || s.vis < 1.6 ? 'LIFR' : s.ceil < 1000 || s.vis < 4.8 ? 'IFR' : s.ceil <= 3000 || s.vis <= 8 ? 'MVFR' : 'VFR');
    const RANK = { VFR: 0, MVFR: 1, IFR: 2, LIFR: 3 }, toks = raw.replace(/=\s*$/, '').trim().split(/\s+/);
    let i = toks.findIndex((t) => span(t)); if (i < 0 || toks.includes('CNL') || toks.includes('NIL')) return [];
    const [v0, v1] = span(toks[i]), groups = [];
    let g = { k: 'B', t: [v0, v1], toks: [] };
    for (i++; i < toks.length && toks[i] !== 'RMK'; i++) {
      const t = toks[i]; let r;
      if (/^(BECMG|TEMPO|PROB\d\d)$/.test(t)) { if (t === 'TEMPO' && g.k === 'T' && !g.t) continue; groups.push(g); g = { k: t === 'BECMG' ? 'B' : 'T', toks: [] }; continue; }
      if ((r = /^FM(\d\d)(\d\d)\d\d$/.exec(t))) { groups.push(g); g = { k: 'B', fm: true, t: [at(r[1], r[2]), v1], toks: [] }; continue; }
      if (!g.t && span(t)) { g.t = span(t); continue; }
      g.toks.push(t);
    }
    groups.push(g);
    // p : pluie, neige, averses, orage écrits dans le TAF à cette heure (« NSW » ou FM les effacent) ; vide ne veut pas dire « sec »
    const eau = (x) => x.toks.filter((t) => /^(?:[-+]|VC)?(?:[A-Z]{2}){0,2}(?:DZ|RA|SN|SG|PL|GR|GS|UP|TS|SH)(?:[A-Z]{2}){0,2}$/.test(t));
    const out = [];
    for (let h = v0; h < v1 && out.length < 36; h += 36e5) {
      let s = { vis: 10, ceil: 99999 }, w = null, p = [];
      for (const x of groups) if (x.t && x.k === 'B' && h >= x.t[0]) { s = read(x.toks, s); const e = eau(x); if (e.length || x.fm || x.toks.includes('NSW')) p = e; }   // état de base à cette heure, puis TEMPO / PROB par-dessus
      for (const x of groups) if (x.t && x.k === 'T' && h >= x.t[0] && h < x.t[1]) { const c = cat(read(x.toks, s)); if (!w || RANK[c] > RANK[w]) w = c; p = p.concat(eau(x)); }
      const c = cat(s); out.push({ h, c, t: w && RANK[w] > RANK[c] ? w : null, p: [...new Set(p)].join(' ') });
    }
    return out;
  }
  {
    const H = tafHours('TAF LFBP 171100Z 1712/1812 24010KT 9999 SCT030 BECMG 1714/1716 27015G25KT TEMPO 1718/1722 4000 SHRA BKN012CB PROB30 TEMPO 1800/1806 0800 FG=', Date.UTC(2026, 11, 17, 11));
    console.assert(H.length === 24 && H[0].c === 'VFR' && !H[0].t && H[6].t === 'IFR' && !H[10].t && H[12].t === 'LIFR' && new Date(H[12].h).getUTCDate() === 18, 'tafHours', H);
    console.assert(H[6].p === 'SHRA' && !H[0].p && !H[12].p && tafHours('TAF LFXX 171100Z 1712/1812 9999 -RA BKN030 BECMG 1714/1715 NSW TEMPO 1716/1717 TSRA FM171800 9999 FEW040=', Date.UTC(2026, 11, 17, 11)).map((x) => x.p).slice(0, 7).join('|') === '-RA|-RA|||TSRA||', 'tafHours : pluie');
    console.assert(tafHours('TAF LFXX 171100Z 1712/1812 VRB03KT 3000 BR OVC004 FM171800 25010KT 9999 FEW040=', Date.UTC(2026, 11, 17, 11)).map((x) => x.c).join('').startsWith('LIFR'.repeat(6) + 'VFR'), 'tafHours FM');
    console.assert(!tafHours('TAF LFXX 171100Z NIL=').length && !tafHours('TAF AMD LFXX 171500Z 1712/1812 CNL=').length, 'tafHours NIL / CNL');
    console.assert(tafHours('TAF KXXX 171100Z 1712/1714 24010KT 5SM BR OVC050', Date.UTC(2026, 11, 17, 11))[0].c === 'MVFR', 'tafHours 5SM');
  }
  const CAT_WORD = { VFR: 'bonnes conditions (VFR)', MVFR: 'VFR marginal (MVFR)', IFR: 'mauvaises conditions (IFR)', LIFR: 'très mauvaises conditions (LIFR)' };
  // la frise en phrases (lecteur d'écran et écran tactile, sans info-bulle) : « de 12 h à 6 h UTC : VFR marginal (liseré IFR) »
  function tafBarText(H) {
    const out = []; let a = null;
    H.forEach((x, k) => {
      if (!a || a.c !== x.c || a.t !== x.t) { a = { c: x.c, t: x.t, from: x.h, to: x.h + 36e5 }; out.push(a); } else a.to = x.h + 36e5;
      if (k === H.length - 1) a.to = x.h + 36e5;
    });
    const d0 = H.length ? Math.floor(H[0].h / 864e5) : 0, hh = (t) => `${new Date(t).getUTCHours()} h UTC${Math.floor(t / 864e5) === d0 ? '' : Math.floor(t / 864e5) === d0 + 1 ? ' le lendemain' : ` (J+${Math.floor(t / 864e5) - d0})`}`;
    return out.map((g) => `de ${hh(g.from)} à ${hh(g.to)} : ${CAT_WORD[g.c] || g.c}${g.t ? `, temporairement ${CAT_WORD[g.t] || g.t}` : ''}`).join(' ; ');
  }
  console.assert(tafBarText([{ h: 12 * 36e5, c: 'MVFR', t: null }, { h: 13 * 36e5, c: 'MVFR', t: null }, { h: 14 * 36e5, c: 'VFR', t: 'IFR' }]) === 'de 12 h UTC à 14 h UTC : VFR marginal (MVFR) ; de 14 h UTC à 15 h UTC : bonnes conditions (VFR), temporairement mauvaises conditions (IFR)' && /à 0 h UTC le lendemain/.test(tafBarText([{ h: 23 * 36e5, c: 'VFR', t: null }])), 'tafBarText');
  function tafBarHtml(raw) {
    const H = tafHours(raw), now = Date.now(); if (!H.length) return '';
    return `<div class="taf-bar" role="img" aria-label="Prévision TAF heure par heure : ${esc(tafBarText(H))}">${H.map((x) => {
      const hh = new Date(x.h).getUTCHours();
      return `<div class="c-${x.c}${x.h + 36e5 <= now ? ' past' : ''}" title="${hh} h UTC : ${x.c}${x.t ? ` (temporairement ${x.t})` : ''}">${x.t ? `<i class="c-${x.t}"></i>` : ''}${hh % 3 ? '' : `<small>${hh}</small>`}</div>`;
    }).join('')}</div><p class="meta taf-leg">Heures UTC. <b class="lg c-VFR"></b> vert : bonnes conditions (VFR) · <b class="lg c-MVFR"></b> bleu : VFR marginal (MVFR) · <b class="lg c-IFR"></b> rouge : mauvaises conditions (IFR) · <b class="lg c-LIFR"></b> violet : très mauvaises (LIFR) · liseré en haut = TEMPO / PROB (temporaire) · lecture simplifiée, le TAF fait foi.</p>`;
  }
  const tafHtml = (raw) => { const p = tafPlain(raw); return p.length ? `<ul class="taf-plain">${p.map((g) => `<li><b>${esc(g.k)}</b>${g.v.length ? ' : ' + esc(g.v.join(', ')) : ''}</li>`).join('')}</ul>` : `<p class="taf-plain">${esc(raw)}</p>`; };

  // Rubrique repliable de la fiche terrain : le titre <h4> du bloc devient la ligne cliquable
  // retours d'expérience d'un terrain (redesign/rex.js) : les miens et ceux que le groupe partage, les points d'attention d'abord, puis les plus récents
  const rexRecus = () => { const g = store.get('groupe', null), r = store.get('rexRecu', null); return g && r && r.code === g.code && Array.isArray(r.l) ? r.l : []; };
  const rexDe = (id) => { const m = store.get('rex', {}); return [...Object.entries(m).map(([k, x]) => ({ ...x, k })), ...rexRecus().filter((x) => !(x.k in m))].filter((x) => x.ad === id).sort((a, b) => !!b.grave - !!a.grave || b.t - a.t); };
  const rexHtml = (id) => { const L = rexDe(id); return `<h4>Retours d'expérience (${L.length})</h4>${L.slice(0, 5).map((x) => `<p class="meta"><b>${x.grave ? 'Attention, ' : ''}${esc(x.th)}</b> : ${esc(x.txt)} <small>(${esc(x.nom || 'moi')}, ${new Date(x.t).toLocaleDateString('fr-FR')})</small></p>`).join('')}<button type="button" class="btn" data-rex="${esc(id)}">${L.length ? 'Tout voir ou ajouter' : 'Noter ce que tu as appris ici'}</button>`; };
  function fold(key, html) {
    const m = /^\s*<h4>([\s\S]*?)<\/h4>/.exec(html || ''); if (!m) return html || '';
    return `<details class="ad-sec" data-sec="${key}"${store.get('adOpen', []).includes(key) ? ' open' : ''}><summary>${m[1]}</summary>${html.slice(m[0].length)}</details>`;
  }
  console.assert(fold('x', '') === '' && /^<details class="ad-sec" data-sec="x"><summary>NOTAM \(2\)<\/summary> corps<\/details>$/.test(fold('x', '<h4>NOTAM (2)</h4> corps')), 'fold');
  // Fréquences du terrain (VAC) en tête de fiche
  const freqList = (lines) => {
    const out = new Map();
    for (const l of lines || []) for (const m of l.matchAll(/(?:^|\s-\s)\s*(ATIS|APP|TWR|GND|SOL|AFIS|A\/A|DEL)\b[^0-9|]*?(1[1-3]\d\.\d{2,3})/g)) out.set(`${m[1]} ${m[2]}`, [m[1] === 'SOL' ? 'GND' : m[1], m[2]]);
    return [...out.values()];
  };
  console.assert(freqList(['APP : PYRENEES Approche / Approach 128.805 - 135.880 (s)', 'TWR : 124.155 - GND (SOL) : 121.755']).map((x) => x.join(' ')).join('|') === 'APP 128.805|TWR 124.155|GND 121.755'
    && freqList(['AFIS : 119.080. Absence ATS : A/A (119.080) FR seulement /only.']).length === 1
    && freqList(['TWR : 118.105 AFIS (St Martin Info) 121.830 (HOR voir/see AD 2.18)']).map((x) => x.join(' ')).join('|') === 'TWR 118.105', 'freqList');
  function freqHtml(icao) {
    const f = freqList((escaleOf(icao) || {}).freqs);
    return f.length ? `<div class="ad-freqs">${f.slice(0, 6).map(([k, v]) => `<span><small>${esc(k)}</small>${esc(v)}</span>`).join('')}</div>` : '';
  }
  // icônes des boutons de la fiche (même trait que la barre d'outils)
  const ico = (d) => `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
  const ICO = { dep: ico('M3 20h18M6 16 18 6M11 6h7v7'), arr: ico('M3 20h18M6 6l12 10M18 9v7h-7'), cmp: ico('M4 7h15M15 3l4 4-4 4M20 17H5M9 13l-4 4 4 4'),
    vac: ico('M6 3h8l5 5v13H6zM14 3v5h5'), tdp: ico('M12 3l8 4.5v9L12 21l-8-4.5v-9zM12 12l8-4.5M12 12v9M12 12L4 7.5'), ia: ico('M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z') };
  // ---------- Fiche terrain : l'essentiel d'abord (conditions en clair, pistes, fréquences), puis les rubriques dans l'ordre d'usage ----------
  const CAT_TXT = {   // seuils de parseMetar ci-dessus
    VFR: ['Bonnes conditions', 'plafond au-dessus de 3000 ft et visibilité de plus de 8 km'],
    MVFR: ['VFR marginal', 'plafond à 3000 ft ou moins, ou visibilité de 8 km ou moins'],
    IFR: ['Mauvaises conditions', 'plafond sous 1000 ft ou visibilité sous 4,8 km'],
    LIFR: ['Très mauvaises conditions', 'plafond sous 500 ft ou visibilité sous 1,6 km'],
    UNK: ['Catégorie inconnue', 'un capteur ne répond pas (////) : lire le METAR'],
  };
  const CARD = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSO', 'SO', 'OSO', 'O', 'ONO', 'NO', 'NNO'];
  // tuiles « maintenant » : valeurs du METAR en clair ; ce que le METAR ne donne pas reste absent (ou « non indiqué »)
  // altitude-densité, règles du manuel PPL : 1 hPa ≈ 28 ft, 120 ft par °C d'écart à l'atmosphère standard (ordre de grandeur, le manuel de vol fait foi)
  const densAlt = (elev, qnh, t) => { const pa = elev + (1013 - qnh) * 28; return { pa: Math.round(pa / 10) * 10, da: Math.round((pa + 120 * (t - (15 - 2 * pa / 1000))) / 50) * 50 }; };
  console.assert(densAlt(0, 1013, 15).da === 0 && densAlt(616, 1013, 35).da === 3150 && densAlt(616, 1003, 15).pa === 900, 'densAlt');
  // lever, coucher et nuit aéronautique (coucher + 30 min jusqu'à lever − 30 min) au terrain, en heure de Paris
  function sunHtml(la, lo, now = Date.now(), st = window.AWW && window.AWW.sunTimes) {
    const s = st && st(new Date(now), la, lo); if (!s) return '';
    const hm = (d) => new Date(d).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Paris' });
    const night = now > +s.set + 18e5 || now < +s.rise - 18e5;
    return `<p class="meta ad-sun">☀️ Lever ${hm(s.rise)} · coucher ${hm(s.set)} · nuit aéronautique dès ${hm(+s.set + 18e5)} (heure de Paris)${night ? ' · <b class="warn-txt">nuit aéronautique en cours : VFR de nuit = qualification requise</b>' : ''}</p>`;
  }
  console.assert((() => { const st = () => ({ rise: new Date(Date.UTC(2026, 11, 17, 7, 27)), set: new Date(Date.UTC(2026, 11, 17, 16, 26)) });
    const d = sunHtml(43, 0, Date.UTC(2026, 11, 17, 12), st), n = sunHtml(43, 0, Date.UTC(2026, 11, 17, 17), st);
    return /Lever 08:27/.test(d) && /nuit aéronautique dès 17:56/.test(d) && !/en cours/.test(d) && /en cours/.test(n); })(), 'sunHtml');
  function nowTiles(m, elev) {
    const t = [], cl = m.clouds || [];
    if (m.wdir != null) {
      t.push(['Vent', m.wdir === 'VRB' ? `variable ${m.wspd ?? 0} kt` : m.wspd ? `${String(m.wdir).padStart(3, '0')}° ${m.wspd} kt` : 'calme',
        m.wgst ? `rafales ${m.wgst} kt` : m.wdir !== 'VRB' && m.wspd ? `secteur ${CARD[Math.round(m.wdir / 22.5) % 16]}` : '']);
    }
    if (m.visib != null) t.push(['Visibilité', String(m.visib).includes('+') ? '≥ 10 km' : `${(Math.round(parseFloat(m.visib) * 16.09) / 10).toLocaleString('fr')} km`, '']);
    const ceil = cl.filter((c) => ['BKN', 'OVC', 'OVX'].includes(c.cover)).sort((x, y) => (x.base ?? -1) - (y.base ?? -1))[0];
    t.push(['Plafond', ceil ? (ceil.base != null ? `${ceil.base} ft` : 'inconnu') : cl.length || /\b(CAVOK|NSC|SKC|CLR|NCD)\b/.test(m.rawOb) ? 'aucun' : 'non indiqué',
      ceil ? (ceil.cover === 'OVX' ? 'ciel invisible' : SKY_FR[ceil.cover]) : '']);
    if (m.altim != null) t.push(['QNH', String(Math.round(m.altim)), 'hPa']);
    if (m.temp != null) t.push(['Température', `${m.temp} °C`, m.dewp != null ? `rosée ${m.dewp} °C` : '']);
    if (m.wxString) t.push(['Temps', m.wxString.split(' ').map(tafToken).join(', '), '']);
    if (elev != null && elev !== '' && Number.isFinite(+elev) && m.altim != null && m.temp != null) {
      const d = densAlt(+elev, m.altim, m.temp), hot = d.da - elev >= 1500;
      t.push(['Alt. densité', `≈ ${d.da} ft`, hot ? 'performances réduites : vérifier les distances' : `pression ${d.pa} ft`, hot]);
    }
    return `<div class="ad-tiles">${t.map(([k, v, s, hot]) => `<div${hot ? ' class="hot"' : ''}><small>${k}</small><b>${esc(v)}</b>${s ? `<span>${esc(s)}</span>` : ''}</div>`).join('')}</div>`;
  }
  console.assert((() => {
    const h = nowTiles(parseMetar('LFBP 171200Z 24010G20KT 9999 -RA BKN012 12/10 Q1012')), c = nowTiles(parseMetar('LFBP 171200Z 24010KT CAVOK 12/10 Q1012'));
    return /240° 10 kt/.test(h) && /rafales 20 kt/.test(h) && /≥ 10 km/.test(h) && /1200 ft/.test(h) && /faible pluie/.test(h) && /1012/.test(h) && /<b>aucun<\/b>/.test(c) && /secteur OSO/.test(c);
  })(), 'nowTiles : METAR en clair');
  // catégorie expliquée et âge du METAR (« ancien » au-delà de 90 min)
  function nowHead(icao, m) {
    const cat = CAT_TXT[m.fltCat] ? m.fltCat : 'UNK', age = m.obsTime ? Math.max(0, Math.round((Date.now() / 1000 - m.obsTime) / 60)) : null;
    const ago = age == null ? '' : agoMin(age * 6e4);
    return `<div class="ad-now"><span class="ad-cat c-${cat}">${cat === 'UNK' ? '?' : cat}</span><div><b>${CAT_TXT[cat][0]}</b><small>${CAT_TXT[cat][1]}</small>
      ${age == null ? '' : `<small${age > 90 ? ' class="old"' : ''}>METAR de ${new Date(m.obsTime * 1000).toISOString().slice(11, 16)} UTC, il y a ${ago}${age > 90 ? ' : ancien, à vérifier' : ''}</small>`}</div>${rwyDiagram(icao, m)}</div>`;
  }
  // minimums personnels du pilote (plafond, visibilité, vent, travers sur la meilleure piste) : ce qui dépasse, en clair
  function minimaCheck(m, mins, qfus = []) {
    const out = [], n = (v) => (v === '' || v == null || !Number.isFinite(+v) ? null : +v);
    const c = (m.clouds || []).filter((x) => ['BKN', 'OVC', 'OVX'].includes(x.cover) && x.base != null).sort((x, y) => x.base - y.base)[0];
    if (n(mins.ceil) != null && c && c.base < n(mins.ceil)) out.push(`plafond ${c.base} ft < ${n(mins.ceil)} ft`);
    else if (n(mins.ceil) != null && (m.clouds || []).some((x) => ['BKN', 'OVC', 'OVX'].includes(x.cover) && x.base == null)) out.push('plafond inconnu (capteur) : non vérifié');
    const vis = m.visib == null ? null : String(m.visib).includes('+') ? 10 : Math.round(parseFloat(m.visib) * 16.09) / 10;
    if (n(mins.vis) != null && vis != null && vis < n(mins.vis)) out.push(`visibilité ${String(vis).replace('.', ',')} km < ${n(mins.vis)} km`);
    if (n(mins.vis) != null && vis == null) out.push('visibilité inconnue (capteur) : non vérifiée');
    const w = Math.max(m.wspd || 0, m.wgst || 0);
    if (n(mins.wind) != null && w > n(mins.wind)) out.push(`vent ${w} kt > ${n(mins.wind)} kt`);
    if (n(mins.xw) != null && qfus.length && (Number.isFinite(m.wdir) || m.wdir === 'VRB')) {   // pire cas de la meilleure piste (xwWorst) : vent variable compté entièrement de travers
      const x = Math.min(...qfus.map((h) => xwWorst(m, h).xw));
      if (x > n(mins.xw)) out.push(`travers ${x} kt > ${n(mins.xw)} kt (meilleure piste, pire cas)`);
    }
    return out;
  }
  console.assert(minimaCheck(parseMetar('LFBP 171200Z 24015G25KT 9999 BKN012 12/10 Q1012'), { ceil: 1500, vis: 5, wind: 20, xw: 10 }, [270, 90]).join('|') === 'plafond 1200 ft < 1500 ft|vent 25 kt > 20 kt|travers 16 kt > 10 kt (meilleure piste, pire cas)'
    && !minimaCheck(parseMetar('LFBP 171200Z 24005KT CAVOK 12/10 Q1012'), { ceil: 1500, vis: 5, wind: 20, xw: 10 }, [270]).length
    && !minimaCheck(parseMetar('LFBP 171200Z 24030KT 2000 OVC003 12/10 Q1012'), {}, [270]).length
    && minimaCheck(parseMetar('LFBP 171200Z VRB08KT CAVOK 12/10 Q1012'), { xw: 5 }, [270]).join() === 'travers 8 kt > 5 kt (meilleure piste, pire cas)'
    && minimaCheck(parseMetar('LFBP 171200Z AUTO 24005KT //// BKN/// 12/10 Q1012'), { ceil: 1500, vis: 5 }, [270]).join('|') === 'plafond inconnu (capteur) : non vérifié|visibilité inconnue (capteur) : non vérifiée', 'minimaCheck');
  // texte de l'en-tête des minimums : sans METAR on ne peut rien vérifier (et on le dit)
  function minsSummary(set, bad, hasMetar) {
    if (!set) return '🎯 Définir mes minimums personnels';
    if (!hasMetar) return '❔ Pas de METAR : minimums non vérifiés';
    return bad.length ? `⚠️ Hors de mes minimums : ${bad.join(', ')}` : '✅ Dans mes minimums personnels (METAR actuel)';
  }
  console.assert(minsSummary(false, [], false) === '🎯 Définir mes minimums personnels' && minsSummary(true, [], false) === '❔ Pas de METAR : minimums non vérifiés'
    && minsSummary(true, ['vent 25 kt > 20 kt'], true) === '⚠️ Hors de mes minimums : vent 25 kt > 20 kt' && minsSummary(true, [], true).startsWith('✅'), 'minsSummary');
  function minsHtml(m, icao) {
    const mins = store.get('minima', {}), set = ['ceil', 'vis', 'wind', 'xw'].some((k) => mins[k] !== '' && mins[k] != null);
    const e = escaleOf(icao), bad = set && m ? minimaCheck(m, mins, ((e && e.qfu) || []).map(Number).filter((x) => x > 0)) : [];
    const f = (k, lab, unit) => `<label>${lab}<span><input type="number" min="0" step="${k === 'vis' ? 'any' : '1'}" inputmode="decimal" data-min="${k}" value="${esc(mins[k] ?? '')}"> ${unit}</span></label>`;
    return `<details class="ad-mins${bad.length ? ' bad' : ''}" data-sec="mins"${store.get('adOpen', []).includes('mins') ? ' open' : ''}><summary>${esc(minsSummary(set, bad, !!m))}</summary>
      <div class="ad-mins-f">${f('ceil', 'Plafond mini', 'ft')}${f('vis', 'Visibilité mini', 'km')}${f('wind', 'Vent maxi (rafales)', 'kt')}${f('xw', 'Travers maxi', 'kt')}</div>
      <p class="meta">Tes limites à toi, souvent plus prudentes que la réglementation et que le manuel de vol. Laisser vide = pas de limite. Comparées au METAR seulement (sans METAR, rien n'est vérifié) : regarde aussi le TAF.</p></details>`;
  }
  // tendance du METAR : le plus ancien des 3 dernières heures comparé au plus récent (met.no donne ~24 h de METAR ; sans historique : rien)
  // seuils choisis par le site (pas une règle) : plafond ±500 ft sous 5000 ft, visibilité ±2 km sous 8 km, vent (rafales comprises) ±8 kt dès 15 kt
  function metarTrend(list) {
    const obs = (list || []).filter((m, i, l) => m && m.obsTime && l.findIndex((z) => z && z.obsTime === m.obsTime) === i).sort((x, y) => x.obsTime - y.obsTime), b = obs[obs.length - 1];
    const a = b && obs.find((m) => m.obsTime >= b.obsTime - 3 * 3600);
    if (!a || b.obsTime - a.obsTime < 3600) return null;   // moins d'une heure d'écart : pas de tendance
    const R = { VFR: 0, MVFR: 1, IFR: 2, LIFR: 3 }, items = [], s = new Set();
    const ceil = (m) => (m.clouds || []).filter((c) => ['BKN', 'OVC', 'OVX'].includes(c.cover) && c.base != null).reduce((v, c) => Math.min(v, c.base), 99999);
    const vis = (m) => m.visib == null ? null : String(m.visib).includes('+') ? 10 : Math.min(10, Math.round(parseFloat(m.visib) * 16.09) / 10);
    const km = (v) => (v >= 10 ? '≥ 10' : String(v).replace('.', ',')), wind = (m) => Math.max(m.wspd || 0, m.wgst || 0);
    if (a.fltCat in R && b.fltCat in R && a.fltCat !== b.fltCat) { items.push(`${a.fltCat} → ${b.fltCat}`); s.add(R[b.fltCat] < R[a.fltCat] ? 1 : -1); }
    const c0 = ceil(a), c1 = ceil(b), v0 = vis(a), v1 = vis(b), w0 = wind(a), w1 = wind(b);
    if (Math.abs(c1 - c0) >= 500 && Math.min(c0, c1) < 5000) { items.push(c0 === 99999 ? `plafond apparu à ${c1} ft` : c1 === 99999 ? `plus de plafond (${c0} ft avant)` : `plafond ${c0} → ${c1} ft`); s.add(c1 > c0 ? 1 : -1); }
    if (v0 != null && v1 != null && Math.abs(v1 - v0) >= 2 && Math.min(v0, v1) < 8) { items.push(`visibilité ${km(v0)} → ${km(v1)} km`); s.add(v1 > v0 ? 1 : -1); }
    if (Math.abs(w1 - w0) >= 8 && Math.max(w0, w1) >= 15) { items.push(`vent ${w0} → ${w1} kt`); s.add(w1 < w0 ? 1 : -1); }
    return { v: s.size === 2 ? 'variable' : s.has(1) ? 'amélioration' : s.has(-1) ? 'dégradation' : 'stable', items, h: Math.round((b.obsTime - a.obsTime) / 3600), n: obs.filter((m) => m.obsTime >= a.obsTime).length };
  }
  console.assert((() => {
    const up = metarTrend(['LFBP 170600Z 00000KT 0800 FG VV002 05/05 Q1015', 'LFBP 170730Z 00000KT 3000 BR BKN006 06/05 Q1015', 'LFBP 170900Z 24008KT 9999 SCT020 10/05 Q1015'].map(parseMetar));
    const dn = metarTrend(['LFBP 171200Z 24010KT 9999 SCT040 15/05 Q1012', 'LFBP 171400Z 25018G30KT 6000 -RA BKN012 12/08 Q1008'].map(parseMetar));
    const st = metarTrend(['LFBP 171200Z 24010KT CAVOK 15/05 Q1012', 'LFBP 171400Z 25012KT CAVOK 16/05 Q1011'].map(parseMetar));
    return up.v === 'amélioration' && up.h === 3 && up.n === 3 && up.items.join('|') === 'LIFR → VFR|plus de plafond (200 ft avant)|visibilité 0,8 → ≥ 10 km'
      && dn.v === 'dégradation' && dn.items.join('|') === 'VFR → MVFR|plafond apparu à 1200 ft|visibilité ≥ 10 → 6 km|vent 10 → 30 kt'
      && metarTrend([...[ 'LFBP 171200Z 24010KT CAVOK 15/05 Q1012', 'LFBP 171400Z 24010KT CAVOK 15/05 Q1012'].map(parseMetar), parseMetar('LFBP 171400Z 24010KT CAVOK 15/05 Q1012')]).n === 2
      && st.v === 'stable' && !st.items.length && !metarTrend([]) && !metarTrend(['LFBP 171200Z 24010KT CAVOK 15/05 Q1012', 'LFBP 171230Z 24010KT CAVOK 15/05 Q1012'].map(parseMetar));
  })(), 'metarTrend');
  function trendHtml(t) {
    if (!t) return '';
    return `<p class="meta ad-trend"${t.v === 'dégradation' ? ' style="color:var(--warn-text)"' : ''}>${{ amélioration: '↗', dégradation: '↘', variable: '↕', stable: '→' }[t.v]} Tendance sur ${t.h} h (${t.n} METAR) : <b>${t.v}</b>${t.items.length ? ' — ' + esc(t.items.join(', ')) : ''}</p>`;
  }
  // vent dans l'axe de chaque piste (QFU) : face (+) / arrière (−), travers (+ de droite), travers en rafale ; la plus face au vent en premier
  // wx / wt : pire travers et pire vent arrière (xwWorst), à côté des composantes classiques qu'un pilote calcule à la main
  function rwyComps(m, q) {
    return q.map((h) => {
      const r = (m.wdir - h) * Math.PI / 180, w = xwWorst(m, h);
      return { h, hw: Math.round(m.wspd * Math.cos(r)), xw: Math.round(m.wspd * Math.sin(r)), gx: m.wgst ? Math.abs(Math.round(m.wgst * Math.sin(r))) : null, wx: w.xw, wt: w.tail };
    }).sort((x, y) => y.hw - x.hw);
  }
  console.assert(JSON.stringify(rwyComps({ wdir: 240, wspd: 10, wgst: 20 }, [130, 310])) === '[{"h":310,"hw":3,"xw":-9,"gx":19,"wx":20,"wt":0},{"h":130,"hw":-3,"xw":9,"gx":19,"wx":20,"wt":10}]', 'rwyComps');
  // Pire cas sur une piste de QFU h : direction ±10° (marge choisie par le site, pas une règle) et secteur dddVddd du METAR, à la vitesse des rafales.
  // Vent variable (VRB) : tout peut être de travers ou arrière. Renvoie des kt arrondis : xw (travers), tail (arrière, 0 si jamais arrière).
  function xwWorst(m, h) {
    const v = Math.max(m.wspd || 0, m.wgst || 0), XW_MARGIN = 10;   // dans la fonction : minimaCheck l'appelle avant cette ligne (assert)
    if (m.wdir === 'VRB') return { xw: v, tail: v };
    if (typeof m.wdir !== 'number' || !Number.isFinite(m.wdir)) return { xw: null, tail: null };
    const ranges = [[m.wdir - XW_MARGIN, m.wdir + XW_MARGIN]];
    if (m.wvar) ranges.push([m.wvar[0], m.wvar[1] < m.wvar[0] ? m.wvar[1] + 360 : m.wvar[1]]);   // 350V030 : de 350 à 390°
    let xw = 0, tail = 0;
    for (const [a, b] of ranges) for (let d = a; d <= b; d++) { const r = (d - h) * Math.PI / 180; xw = Math.max(xw, Math.abs(v * Math.sin(r))); tail = Math.max(tail, -v * Math.cos(r)); }
    return { xw: Math.round(xw), tail: Math.round(tail) };
  }
  console.assert((() => {
    const s = xwWorst({ wdir: 240, wspd: 12, wgst: 20, wvar: [200, 280] }, 310), wrap = xwWorst({ wdir: 10, wspd: 16, wvar: [350, 30] }, 90), plain = xwWorst({ wdir: 240, wspd: 10 }, 270);
    return s.xw === 20 && s.tail === 7 && wrap.xw === 16 && xwWorst({ wdir: 10, wspd: 16, wvar: [350, 30] }, 360).xw === 8 && plain.xw === 6 && plain.tail === 0
      && JSON.stringify(xwWorst({ wdir: 'VRB', wspd: 8 }, 270)) === '{"xw":8,"tail":8}' && xwWorst({}, 270).xw === null && xwWorst({ wdir: '', wspd: 10 }, 270).xw === null;
  })(), 'xwWorst : secteur dddVddd, passage par le nord, VRB');
  // comparaison de terrains : textes d'une colonne (METAR, meilleure piste, TAF des 6 h, minimums de minimaCheck, tendance)
  function cmpCells(m, rawTaf, qfus, mins, trend, now = Date.now()) {
    const R = { VFR: 0, MVFR: 1, IFR: 2, LIFR: 3 }, set = ['ceil', 'vis', 'wind', 'xw'].some((k) => mins[k] !== '' && mins[k] != null);
    const h6 = rawTaf ? tafHours(rawTaf, now).filter((x) => x.h + 36e5 > now && x.h < now + 6 * 36e5) : [];
    const worst = h6.flatMap((x) => [x.c, x.t]).reduce((a, y) => (R[y] > R[a] ? y : a), 'VFR'), bad = set && m ? minimaCheck(m, mins, qfus) : [];
    const o = { cat: m ? m.fltCat || 'UNK' : '', taf: !rawTaf ? 'pas de TAF' : !h6.length ? 'TAF hors période' : worst === 'VFR' ? 'VFR' : `${worst} au pire`,
      mins: !set ? 'non réglés' : !m ? 'non vérifiés (pas de METAR)' : bad.length ? `hors : ${bad.join(', ')}` : 'dans mes minimums', bad: bad.length > 0,
      trend: trend ? trend.v + (trend.items.length ? ` (${trend.items.join(', ')})` : '') : '—' };
    if (!m) return { ...o, age: 'pas de METAR', wind: '—', vis: '—', ceil: '—', rwy: '—' };
    const age = Math.round((now / 1000 - m.obsTime) / 60), cl = m.clouds || [];
    const c = cl.filter((x) => ['BKN', 'OVC', 'OVX'].includes(x.cover)).sort((x, y) => (x.base ?? -1) - (y.base ?? -1))[0];
    o.age = `${new Date(m.obsTime * 1000).toISOString().slice(11, 16)} UTC, il y a ${agoMin(age * 6e4)}${age > 90 ? ' (ancien)' : ''}`;
    o.wind = m.wdir == null ? 'non indiqué' : m.wdir === 'VRB' ? `variable ${m.wspd ?? 0} kt` : !m.wspd ? 'calme' : `${String(m.wdir).padStart(3, '0')}° ${m.wspd} kt${m.wgst ? ` rafales ${m.wgst}` : ''}`;
    o.vis = m.visib == null ? 'non indiquée' : String(m.visib).includes('+') ? '≥ 10 km' : `${String(Math.round(parseFloat(m.visib) * 16.09) / 10).replace('.', ',')} km`;
    o.ceil = c ? (c.base != null ? `${c.base} ft` : 'inconnu') : cl.length || /\b(CAVOK|NSC|SKC|CLR|NCD)\b/.test(m.rawOb) ? 'aucun' : 'non indiqué';
    const b = qfus.length && Number.isFinite(m.wdir) && m.wspd ? rwyComps(m, qfus)[0] : null;
    o.rwy = !qfus.length ? 'pistes non connues' : b ? `QFU ${String(b.h).padStart(3, '0')} : ${b.hw >= 0 ? 'face' : 'arrière'} ${Math.abs(b.hw)}, travers ${Math.abs(b.xw)} kt${b.gx ? ` (rafales ${b.gx})` : ''}, pire cas ${b.wx} kt` : 'toutes les pistes (vent faible ou variable)';
    return o;
  }
  console.assert((() => {
    const now = Date.UTC(2026, 11, 17, 12, 10), m = { ...parseMetar('LFBP 171200Z 24015G25KT 9999 BKN012 12/10 Q1012'), obsTime: Date.UTC(2026, 11, 17, 12) / 1000 };
    const o = cmpCells(m, 'TAF LFBP 171100Z 1712/1812 24010KT 9999 SCT030 TEMPO 1714/1716 3000 BR', [130, 310], { ceil: 1500, xw: 10 }, null, now);
    const n = cmpCells(null, '', [], {}, null, now);
    return o.cat === 'MVFR' && o.age === '12:00 UTC, il y a 10 min' && o.wind === '240° 15 kt rafales 25' && o.vis === '≥ 10 km' && o.ceil === '1200 ft' && o.rwy === 'QFU 310 : face 5, travers 14 kt (rafales 23), pire cas 25 kt'
      && o.taf === 'IFR au pire' && o.bad && o.mins === 'hors : plafond 1200 ft < 1500 ft, travers 25 kt > 10 kt (meilleure piste, pire cas)' && o.trend === '—'
      && n.cat === '' && n.age === 'pas de METAR' && n.taf === 'pas de TAF' && n.mins === 'non réglés';
  })(), 'cmpCells');
  function cmpHtml(ids) {
    if (!ids.length) return '<p class="meta">Tape 2 ou 3 codes OACI (ex. LFBP, LFBT, LFBZ).</p>';
    const mins = store.get('minima', {}), cols = ids.map((i) => aptByIcao[i] && cmpCells(metars[i], (tafs[i] || {}).rawTAF, (((escaleOf(i) || {}).qfu) || []).map(Number).filter((x) => x > 0), mins, metarTrend([...(metHist[i] || []), metars[i]])));
    const rows = [['METAR', 'age'], ['Vent', 'wind'], ['Visibilité', 'vis'], ['Plafond', 'ceil'], ['Meilleure piste', 'rwy'], ['TAF 6 h', 'taf'], ['Mes minimums', 'mins'], ['Tendance', 'trend']];
    return `<table class="rwy-w cmp"><tr><td></td>${ids.map((i, k) => `<th scope="col">${esc(i)}${cols[k] ? ` <span class="cat c-${cols[k].cat || 'NONE'}">${esc(cols[k].cat || '—')}</span><br><small>${esc(aptByIcao[i].name)}</small>` : '<br><small>terrain inconnu</small>'}</th>`).join('')}</tr>
      ${rows.map(([lab, k]) => `<tr><th scope="row">${lab}</th>${cols.map((c) => `<td${c && k === 'mins' && c.bad ? ' style="color:var(--warn-text)"' : ''}>${c ? esc(c[k]) : ''}</td>`).join('')}</tr>`).join('')}</table>`;
  }
  function showCompare(list) {
    showList('Comparer des terrains', `<div class="row">${[0, 1, 2].map((i) => `<input data-cmp="${i}" value="${esc(list[i] || '')}" maxlength="4" size="5" placeholder="LFxx" autocapitalize="characters" autocomplete="off" spellcheck="false" aria-label="Terrain ${i + 1} (code OACI)">`).join('')}</div>
      <div id="cmp-t"></div><p class="meta">METAR et TAF actuels ; piste la plus face au vent (QFU de la VAC) ; minimums réglés dans la fiche d'un terrain. Le TAF et la VAC font foi.</p>`);
    const ins = [...detailBody.querySelectorAll('[data-cmp]')];
    const draw = () => { $('#cmp-t').innerHTML = cmpHtml(ins.map((x) => x.value.trim().toUpperCase()).filter((x) => /^[A-Z]{4}$/.test(x))); };
    ins.forEach((x) => x.addEventListener('input', draw));
    draw();
  }
  function showAerodrome(icao, fly = true) {
    const a = aptByIcao[icao]; if (!a) return;
    detail.classList.remove('wide');
    openedIcao = icao;
    if (escLite) loadEscaleFull().catch((e) => console.warn('escale', e));   // la fiche se redessine à l'arrivée du détail
    const m = metars[icao], t = tafs[icao];
    const near = SOURCES.filter((s) => s.t !== 'fcst').map((s) => ({ s, d: distKm(a.la, a.lo, s.la, s.lo) }))
      .filter((x) => x.d <= 25).sort((x, y) => x.d - y.d);
    const cams = near.filter((x) => x.s.t === 'cam').slice(0, 12);
    const others = near.filter((x) => x.s.t !== 'cam').slice(0, 8);
    const lat = fmtCoord(a.la, 'N', 'S'), lon = fmtCoord(a.lo, 'E', 'W');
    const hero = (cams.find((x) => x.s.img && !x.s.oldPreview && !x.s.dead && !x.s.frozen && x.d <= 10) || {}).s?.img;   // image de webcam proche en bandeau
    // format reconnu par meteoblue : lat N, longitude signée E, altitude en m, fuseau (sinon il renvoie vers Paris)
    const mb = `${a.la.toFixed(3)}N${a.lo.toFixed(3)}E${Math.round((+a.elev || 0) / 3.281)}_Europe%2FParis`;
    const links = [
      ['Météogramme meteoblue', `https://www.meteoblue.com/fr/meteo/prevision/meteogramweb/${mb}`, 1200, 0],
      ['Meteoblue 7 jours', `https://www.meteoblue.com/fr/meteo/semaine/${mb}`, 1200, 0],
      ['Windy', `https://www.windy.com/?${a.la},${a.lo},10`, 1200, 0],
      ['METAR/TAF 12 h', `https://aviationweather.gov/api/data/metar?ids=${icao}&hours=12&sep=true&taf=true`, 1100, 0],
      ['Fiche Aerobreak', `https://map.aerobreak.com/aerodrome-${icao}.html`, 1280, 0],
      ['Carte OACI Géoportail', `https://www.geoportail.gouv.fr/carte?c=${a.lo},${a.la}&z=11&l0=GEOGRAPHICALGRIDSYSTEMS.MAPS.SCAN-OACI::GEOPORTAIL:OGC:WMTS(1)&permalink=yes`, 1400, 0],
      ['Trafic SafeSky', `https://live.safesky.app/map?lat=${a.la}&lng=${a.lo}&zoom=10`, 1400, 0],
    ];
    if (fcstByIcao[icao]) links.unshift(['Prévisions Inter Aéro', fcstByIcao[icao].u, 1174, 984]);
    const nN = (NOTAM.ad[icao] || []).length, fq = freqHtml(icao);
    // rubriques repliables dans l'ordre d'usage : [clé, raccourci, contenu] ; une rubrique vide n'apparaît pas
    const secs = [
      ['notam', nN ? `NOTAM ${nN}` : notamAsked(icao) ? 'NOTAM 0' : 'NOTAM ⚠', fold('notam', notamAdHtml(icao))],
      ['taf', 'TAF', t ? fold('taf', `<h4>Prévisions (TAF)</h4><span class="seg" id="taf-mode"><button data-m="clair">En clair</button><button data-m="code">Codé</button></span>
        <div class="taf-box" data-m="${store.get('tafMode', 'clair')}">${tafHtml(t.rawTAF)}<pre>${esc(t.rawTAF.replace(/\s(?=(BECMG|TEMPO|PROB\d\d|FM\d{6}))/g, '\n  '))}</pre></div>`) : ''],
      ['metar', 'METAR', m ? fold('metar', `<h4>METAR complet et décodé</h4><pre>${esc(m.rawOb)}</pre>${decodeMetar(m)}`) : ''],
      ['escale', 'Escale', fold('escale', escaleHtml(icao))],
      ['sup', 'SUP AIP', fold('sup', supNearHtml(a))],
      ['stack', 'Espaces', fold('stack', '<h4>Espaces aériens au-dessus du terrain</h4><button class="btn" id="ad-stack">Coupe des espaces (règles, fréquences)</button>')],
      ['cams', `Webcams ${cams.length}`, fold('cams', `<h4>Webcams à moins de 25 km (${cams.length})</h4>
        ${cams.length ? `<div class="cams">${cams.map((x, i) => `
          <div class="cam" data-cam="${i}" title="${esc(x.s.n)}">
            ${x.s.img && !x.s.oldPreview ? `<img src="${esc(x.s.img)}" loading="lazy" alt="">` : '<div class="noimg">📷</div>'}
            <span>${x.s.dead ? '⛔ ' : x.s.frozen ? '⚠️ figée · ' : ''}${esc(x.s.n)} · ${x.d.toFixed(0)} km</span>
          </div>`).join('')}</div>` : '<p class="meta">Aucune webcam référencée à proximité.</p>'}`)],
      ['obs', 'Balises', others.length ? fold('obs', `<h4>Balises et observations à proximité (${others.length})</h4><div class="row">${others.map((x, i) => `<button class="btn" data-other="${i}">${x.s.t === 'obs' ? '🚩' : '💨'} ${esc(x.s.n.replace(/\s*\(.*$/, ''))} · ${x.d.toFixed(0)} km</button>`).join('')}</div>`) : ''],
      ['rex', `Expérience ${rexDe(icao).length || ''}`.trim(), window.AWW_kit ? fold('rex', rexHtml(icao)) : ''],
      ['pratique', 'Pratique', pratiqueHtml(icao, a)],
      ['liens', 'Liens', fold('liens', `<h4>Autres sites météo</h4><div class="row">${links.map((l, i) => `<button class="btn" data-link="${i}">${esc(l[0])}</button>`).join('')}</div>`)],
    ].filter((s) => s[2]);
    const html = `
      <div class="ad-hero${hero ? '' : ' noimg'}"${hero ? ` style="background-image:url('${esc(hero)}')"` : ''}>
        <div class="ad-hero-txt"><h3><span class="icao">${icao}</span> ${esc(a.name)} <button class="fav-star${favs().includes(icao) ? ' on' : ''}" id="fav-star" title="Ajouter / retirer des favoris">${favs().includes(icao) ? '★' : '☆'}</button></h3>
        <p>${a.elev !== '' && a.elev != null ? `Altitude ${esc(a.elev)} ft · ` : ''}${lat} ${lon}</p></div></div>
      <div class="ad-acts"><button class="btn" data-prep="dep">${ICO.dep}Partir d'ici</button><button class="btn" data-prep="arr">${ICO.arr}Y aller</button><button class="btn" id="ad-cmp">${ICO.cmp}Comparer</button>${VACD[icao] ? `<button class="btn" data-doc="data/vac/${esc(icao)}.pdf">${ICO.vac}Carte VAC</button>` : ''}${window.AWW_kit ? `<button class="btn" id="ad-3d">${ICO.tdp}Tour de piste 3D</button>` : ''}${iaOk && /^[A-Z]{4}$/.test(icao) ? `<button class="btn" id="ad-ia">${ICO.ia}Expliquer (IA)</button>` : ''}</div>
      <div id="ad-ia-out" hidden><p class="meta">Aide IA, pas une source officielle : vérifie les messages d'origine ci-dessous</p><div style="white-space:pre-line"></div></div>
      ${sunHtml(a.la, a.lo)}
      ${m ? nowHead(icao, m) + nowTiles(m, a.elev) + trendHtml(metarTrend([...(metHist[icao] || []), m])) + minsHtml(m, icao) + rwyWindHtml(icao, m) : `<p class="meta">Pas de METAR pour cet aérodrome : voir les stations les plus proches.</p>${minsHtml(null, icao)}${nearestMetarHtml(a)}`}
      ${t && tafHours(t.rawTAF).length ? `<h4>Prévision TAF heure par heure</h4>${tafBarHtml(t.rawTAF)}` : ''}
      ${fq ? `<h4>Fréquences (VAC)</h4>${fq}` : ''}
      <nav class="ad-nav" aria-label="Rubriques de la fiche">${secs.map(([k, l]) => `<button type="button" data-jump="${k}">${esc(l)}</button>`).join('')}</nav>
      ${secs.map((s) => s[2]).join('')}
    `;
    detailBody.innerHTML = html;
    detailBody.querySelectorAll('details[data-sec]').forEach((d) => d.addEventListener('toggle', () => {   // rubriques ouvertes : retenues d'une fiche à l'autre
      const o = new Set(store.get('adOpen', [])); if (d.open) o.add(d.dataset.sec); else o.delete(d.dataset.sec); store.set('adOpen', [...o]);
    }));
    detailBody.querySelectorAll('img').forEach((img) => img.addEventListener('error', () => { img.replaceWith(Object.assign(document.createElement('div'), { className: 'noimg', textContent: '📷' })); }));
    detailBody.querySelectorAll('[data-link]').forEach((b) => b.addEventListener('click', () => { const l = links[+b.dataset.link]; openWin(l[1], l[2], l[3]); }));
    detailBody.querySelectorAll('[data-cam]').forEach((b) => b.addEventListener('click', () => { const s = cams[+b.dataset.cam].s; openWin(s.u, s.w, s.h); }));
    detailBody.querySelectorAll('[data-other]').forEach((b) => b.addEventListener('click', () => { const s = others[+b.dataset.other].s; openWin(s.u, s.w, s.h); }));
    detailBody.querySelectorAll('[data-goto]').forEach((b) => b.addEventListener('click', () => showAerodrome(b.dataset.goto)));
    bindEscale(detailBody, icao);
    bindPratique(detailBody, icao, a);
    $('#fav-star').addEventListener('click', () => { const f = favs(); store.set('favs', f.includes(icao) ? f.filter((x) => x !== icao) : [...f, icao]); drawFavs(); showAerodrome(icao, false); });
    bindDocLinks(detailBody);
    detailBody.querySelectorAll('[data-min]').forEach((i) => i.addEventListener('change', () => {   // minimums : enregistrés puis fiche recalculée
      store.set('minima', { ...store.get('minima', {}), [i.dataset.min]: i.value === '' ? '' : Math.max(0, +i.value) || 0 });
      const d = i.closest('details'), t = document.createElement('div'); t.innerHTML = minsHtml(metars[icao], icao);   // seul l'en-tête change : le curseur reste dans le formulaire
      d.className = t.firstElementChild.className; d.querySelector('summary').innerHTML = t.querySelector('summary').innerHTML; drawFavs();
    }));
    const tafBox = detailBody.querySelector('.taf-box');
    if (tafBox) detailBody.querySelectorAll('#taf-mode button').forEach((b) => b.addEventListener('click', () => { tafBox.dataset.m = b.dataset.m; store.set('tafMode', b.dataset.m); }));
    $('#ad-stack').addEventListener('click', () => showStack(a.la, a.lo, `Espaces au-dessus de ${icao}`));
    $('#ad-cmp').addEventListener('click', () => showCompare([icao, ...favs().filter((x) => x !== icao)]));   // ce terrain + les favoris
    const b3 = $('#ad-3d', detailBody); if (b3) b3.addEventListener('click', () => window.AWW_kit.ouvre('tdp', icao));
    const iaB = $('#ad-ia', detailBody);
    if (iaB) iaB.addEventListener('click', async () => {   // réponse du modèle affichée en texte brut (textContent), jamais en HTML
      const box = $('#ad-ia-out', detailBody), out = box.lastElementChild;
      box.hidden = false; out.textContent = 'Réponse en cours…'; iaB.disabled = true;
      try {
        const r = await fetch(iaEndpoint(IA_URL), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ icao }) });
        out.textContent = iaMsg(await r.json());
      } catch (e) { out.textContent = 'Assistant IA injoignable : lis les messages d\'origine.'; }
      iaB.disabled = false;
    });
    // raccourcis : ouvrent la rubrique et l'amènent en haut de la fiche
    detailBody.querySelectorAll('[data-jump]').forEach((b) => b.addEventListener('click', () => {
      const d = detailBody.querySelector(`details[data-sec="${b.dataset.jump}"]`); if (!d) return;
      d.open = true; d.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }));
    // « Partir d'ici » / « Y aller » : le terrain va dans le formulaire enregistré (point de sortie / d'entrée remis à « auto »),
    // puis la préparation s'ouvre ; marche aussi au premier clic, quand prepavol.js n'est pas encore chargé (même façon que l'outil Mesurer)
    detailBody.querySelectorAll('[data-prep]').forEach((b) => b.addEventListener('click', () => {
      const k = b.dataset.prep;
      store.set('prep2.form', { ...store.get('prep2.form', {}), [k]: icao, [k === 'dep' ? 'exit' : 'entry']: undefined });
      $('#btn-prep').click();
    }));
    if (window.AWW_fiche) window.AWW_fiche(icao);   // nouveau graphisme : fermeture par NOTAM et horaires du service en haut de la fiche (redesign/carte.js)
    detail.hidden = false;
    if (fly) map.flyTo([a.la, a.lo], Math.max(map.getZoom(), 9), { duration: .6 });
  }

  // Schéma de la piste la mieux orientée avec la flèche du vent (vue du dessus, nord en haut)
  function rwyDiagram(icao, m) {
    const e = escaleOf(icao), q = ((e && e.qfu) || []).map(Number).filter((x) => x > 0);
    if (!q.length || m.wdir == null || m.wdir === 'VRB' || !m.wspd) return '';
    const h = q.sort((x, y) => Math.cos((m.wdir - y) * Math.PI / 180) - Math.cos((m.wdir - x) * Math.PI / 180))[0];
    const r = (m.wdir - h) * Math.PI / 180, hw = Math.round(m.wspd * Math.cos(r)), xw = Math.abs(Math.round(m.wspd * Math.sin(r)));
    const rn = String(Math.round(h / 10) % 36 || 36).padStart(2, '0'), wx = xwWorst(m, h).xw;
    return `<div class="rwy-box"><svg class="rwy-dia" viewBox="0 0 64 64" aria-hidden="true">
      <g transform="rotate(${h} 32 32)"><rect x="27" y="8" width="10" height="48" rx="2" class="rd-rwy"/><path d="M32 12v40" class="rd-axis"/></g>
      ${(m.wvar || []).map((d) => `<g transform="rotate(${d} 32 32)"><path d="M32 2v12" class="rd-var"/></g>`).join('')}<g transform="rotate(${m.wdir} 32 32)"><path d="M32 2v14M27.5 11 32 17l4.5-6" class="rd-wind"/></g>
      </svg><small>Piste ${rn}<br>${hw >= 0 ? 'face' : 'arrière'} ${Math.abs(hw)} kt<br>travers ${xw} kt${wx > xw ? `<br>pire cas ${wx} kt${m.wgst ? ' (rafales)' : ''}` : ''}</small></div>`;
  }
  // Vent dans l'axe de chaque piste (QFU de la VAC) : face / arrière et travers, rafales comprises
  // ---------- Analyse des pistes : VAC du SIA (font foi) croisées avec OurAirports (domaine public, collecte de nuit), vent du METAR
  let RWYS = null, rwysP = null, rwysErr = false;
  const loadRunways = () => rwysP || (rwysP = getLive('runways.json').then((d) => { RWYS = (d && d.data) || {}; }).catch((e) => { RWYS = {}; rwysErr = true; console.warn('pistes OurAirports', e); })
    .then(() => { if (openedIcao) showAerodrome(openedIcao, false); return RWYS; }));
  // ---------- pente des pistes : profil en long (data/pistes.json, fait par scripts/pistes.py : bouts OpenStreetMap, altitudes IGN)
  let PROFILS = null, profilsP = null;
  const loadProfils = () => profilsP || (profilsP = getJSON('data/pistes.json', 'default').then((d) => (PROFILS = d.data || {})).catch((e) => { console.warn('profils des pistes', e); profilsP = null; return {}; }));   // rien n'est gardé après un échec : nouvel essai plus tard
  // pente dans le sens de la piste `nom`, en % (positive : ça monte). haut / bas : la plus défavorable de la droite moyenne et de l'écart entre les deux bouts ; loc : la plus forte sur un cinquième de la piste. null : inconnue
  // long : deux pistes de même nom (dur et herbe) se distinguent par leur longueur
  function pente(L, nom, long) {
    const M = (L || []).filter((x) => x.n.includes(nom)), r = M.length > 1 && long ? M.reduce((a, b) => (Math.abs(b.l - long) < Math.abs(a.l - long) ? b : a)) : M[0]; if (!r || !r.z || (long && Math.abs(r.l - long) > Math.max(60, .15 * long))) return null;
    const z = r.n[0] === nom ? r.z : [...r.z].reverse(), n = z.length, m = (n - 1) / 2, k = 100 * (n - 1) / r.l, mz = z.reduce((s, x) => s + x, 0) / n;
    const moy = k * z.reduce((s, x, i) => s + (i - m) * (x - mz), 0) / z.reduce((s, x, i) => s + (i - m) ** 2, 0), bouts = k * (z[n - 1] + z[n - 2] - z[0] - z[1]) / 2 / (n - 2), p = Math.round((n - 1) / 5);
    const loc = z.slice(p).map((x, i) => k * (x - z[i]) / p).reduce((a, b) => (Math.abs(b) > Math.abs(a) ? b : a), 0);
    return { moy, haut: Math.max(moy, bouts), bas: Math.min(moy, bouts), loc, z, l: r.l };
  }
  // UK CAA, Safety Sense 09 : +10 % pour 2 % de pente montante au décollage, ou descendante à l'atterrissage ; une pente favorable ne raccourcit rien
  const facteurPente = (p, k) => (p ? 1 + .05 * Math.max(0, k === 'tod' ? p.haut : -p.bas) : 1);
  const penteTxt = (p) => (!p ? 'pente inconnue : voir la VAC' : Math.abs(p.moy) < .3 && Math.abs(p.loc) < 1 ? 'piste plate' : `pente ${p.moy < 0 ? '−' : '+'}${Math.abs(p.moy).toFixed(1).replace('.', ',')} %${Math.abs(p.loc) > Math.abs(p.moy) + .7 ? ` (${p.loc < 0 ? '−' : '+'}${Math.abs(p.loc).toFixed(1).replace('.', ',')} % par endroits)` : ''}`);
  // profil dessiné dans le sens de la piste, hauteurs agrandies : l'échelle est écrite à côté
  const profilSvg = (p) => { const a = Math.min(...p.z), e = Math.max(4, Math.max(...p.z) - a), P = p.z.map((z, i) => `${(i * 100 / (p.z.length - 1)).toFixed(1)},${(26 - (z - a) / e * 22).toFixed(1)}`).join(' '); return `<svg class="rwy-p" viewBox="0 0 100 30" preserveAspectRatio="none" aria-hidden="true"><polygon points="0,30 ${P} 100,30"/><polyline points="${P}"/></svg>`; };
  console.assert((() => { const L = [{ n: ['09', '27'], l: 1000, z: Array.from({ length: 21 }, (_, i) => 100 + i) }, { n: ['18', '36'], l: 800, z: null }], a = pente(L, '09'), b = pente(L, '27');
    return Math.abs(a.moy - 2) < 1e-9 && Math.abs(a.haut - 2) < 1e-9 && Math.abs(b.bas + 2) < 1e-9 && Math.abs(facteurPente(a, 'tod') - 1.1) < 1e-9 && facteurPente(a, 'ldg') === 1 && facteurPente(b, 'tod') === 1 && Math.abs(facteurPente(b, 'ldg') - 1.1) < 1e-9
      && pente(L, '09', 600) === null && pente([...L, { ...L[0], l: 600 }], '09', 590).l === 600 && pente(L, '18') === null && pente(L, '02') === null && facteurPente(null, 'tod') === 1 && penteTxt(a) === 'pente +2,0 %' && penteTxt(b) === 'pente −2,0 %'; })(), 'pente de piste');
  // qualité : vert = pistes de la VAC et d'OurAirports qui se correspondent (orientation, longueur) ; orange = une seule source ou désaccord ; rouge = rien
  // oaSt : 'ok' (fichier lu), 'wait' (en chargement), 'err' (indisponible)
  function rwyQuality(qfus, dims, oa, oaSt = 'ok') {
    const all = oa || [], open = all.filter((r) => !r.closed);
    if (!qfus.length && !open.length) return all.length ? { q: 'mid', why: 'OurAirports : pistes fermées, pas de QFU lu dans la VAC : à vérifier sur la VAC' } : { q: 'bad', why: 'aucune donnée de piste' };
    if (!open.length) return { q: 'mid', why: all.length ? 'VAC seule : OurAirports donne ces pistes fermées, à vérifier sur la VAC' : oaSt === 'wait' ? 'VAC seule (OurAirports en chargement)' : oaSt === 'err' ? 'VAC seule (OurAirports indisponible)' : 'VAC seule (terrain absent d\'OurAirports)' };
    if (!qfus.length) return { q: 'mid', why: 'OurAirports seul, pas de QFU lu dans la VAC : à vérifier sur la VAC' };
    const hd = (r, i) => r.h[i] ?? ((parseInt(r.id.split('/')[i], 10) * 10) || null), dif = (a, b) => Math.abs(((a - b + 540) % 360) - 180);
    const match = (q, r) => [0, 1].some((i) => hd(r, i) != null && dif(q, hd(r, i)) <= 10);
    const headOk = qfus.every((q) => open.some((r) => match(q, r))) && open.every((r) => qfus.some((q) => match(q, r)));   // dans les deux sens
    const lens = dims.map((d) => +(/^\s*(\d{3,4})/.exec(String(d).replace(/(\d)[\s.\u202f\u00a0](?=\d{3}\b)/g, '$1')) || [])[1]).filter(Boolean);   // « 1 200 x 30 »
    const lenOk = !lens.length || !open.some((r) => r.l) || lens.every((l) => open.some((r) => r.l && Math.abs(r.l - l) <= 0.1 * l));
    return headOk && lenOk ? { q: 'ok', why: 'VAC du SIA confirmée par OurAirports' } : { q: 'mid', why: `VAC et OurAirports en désaccord (${headOk ? 'longueur' : 'orientation ou nombre de pistes'}) : à vérifier sur la VAC` };
  }
  console.assert((() => { const oa = [{ id: '13/31', h: [125, 305], l: 2500, w: 45, s: 'ASP' }];
    return rwyQuality([125, 305], ['2500 x 45'], oa).q === 'ok' && rwyQuality([125, 305], ['1800 x 30'], oa).q === 'mid' && /longueur/.test(rwyQuality([125, 305], ['1800 x 30'], oa).why)
      && rwyQuality([125, 305], ['1 800 x 30'], oa).q === 'mid' && rwyQuality([125, 305], ['2 500 x 45'], oa).q === 'ok'
      && rwyQuality([90, 270], [], oa).q === 'mid' && rwyQuality([125], [], []).q === 'mid' && rwyQuality([], [], []).q === 'bad' && /chargement/.test(rwyQuality([125], [], [], 'wait').why)
      && rwyQuality([5, 185], [], [{ id: '36/18', h: [null, null], l: null }]).q === 'ok' && /fermées/.test(rwyQuality([125], [], [{ ...oa[0], closed: true }]).why)
      && rwyQuality([125, 305], [], [...oa, { id: '04/22', h: [40, 220], l: 800 }]).q === 'mid'; })(), 'rwyQuality');
  // rose : pistes (meilleure en vert), flèche du vent, secteur variable dddVddd, vent et rafales
  function rwyRose(q, m, best) {
    const C = 50, R = 42, pt = (a, r = R) => `${(C + r * Math.sin(a * Math.PI / 180)).toFixed(1)},${(C - r * Math.cos(a * Math.PI / 180)).toFixed(1)}`;
    const axes = [...new Set(q.map((h) => h % 180))];
    let sec = '';
    if (m.wvar) { const a0 = m.wvar[0], a1 = m.wvar[1] < a0 ? m.wvar[1] + 360 : m.wvar[1]; sec = `<path class="rr-var" d="M${C},${C} L${pt(a0)} A${R},${R} 0 ${a1 - a0 > 180 ? 1 : 0} 1 ${pt(a1)} Z"/>`; }
    const wind = Number.isFinite(m.wdir) && m.wspd ? `<g transform="rotate(${m.wdir} ${C} ${C})"><path class="rd-wind" d="M${C} 4v22M${C - 5} 19l5 7 5-7"/></g>` : '';
    return `<svg class="rwy-rose" viewBox="0 0 100 100" role="img" aria-label="Rose des pistes et du vent"><circle cx="${C}" cy="${C}" r="${R}" class="rr-c"/>${sec}
      ${axes.map((a) => `<rect x="${C - 3}" y="${C - 34}" width="6" height="68" rx="1" transform="rotate(${a} ${C} ${C})" class="${best != null && best % 180 === a ? 'rr-best' : 'rr-rwy'}"/>`).join('')}
      ${wind}<text x="${C}" y="98" text-anchor="middle" class="rd-t">${m.wdir === 'VRB' ? 'VRB' : Number.isFinite(m.wdir) ? String(m.wdir).padStart(3, '0') + '°' : ''} ${m.wspd ?? '?'}${m.wgst ? 'G' + m.wgst : ''} kt</text></svg>`;
  }
  console.assert(/rr-var/.test(rwyRose([125, 305], { wdir: 240, wspd: 12, wvar: [200, 280] }, 305)) && /rr-best/.test(rwyRose([125, 305], { wdir: 240, wspd: 12 }, 305))
    && /A42,42 0 0 1/.test(rwyRose([90], { wdir: 10, wspd: 8, wvar: [350, 30] }, 90)) && !/rd-wind/.test(rwyRose([90], { wdir: 'VRB', wspd: 3 }, null)), 'rwyRose');
  function rwyWindHtml(icao, m) {
    const e = escaleOf(icao), q = ((e && e.qfu) || []).map(Number).filter((x) => x > 0);
    if (RWYS === null) loadRunways();
    if (!PROFILS) loadProfils().then(() => { if (PROFILS && openedIcao === icao) showAerodrome(icao, false); });
    const oa = (RWYS || {})[icao] || [], dims = (e && e.rwy) || [], qa = rwyQuality(q, dims, oa, RWYS === null ? 'wait' : rwysErr ? 'err' : 'ok'), mins = store.get('minima', {}), lim = mins.xw !== '' && mins.xw != null && Number.isFinite(+mins.xw) ? +mins.xw : null;
    const src = `<p class="meta"><span class="q q-${qa.q}">${esc(qa.why)}</span>${dims.length || (e && e.surface || []).length ? ` · VAC : ${esc([dims.join(', '), ((e && e.surface) || []).join(' / ')].filter(Boolean).join(' · '))}` : ''}${oa.length ? ` · OurAirports : ${oa.map((r) => esc(`${r.id} ${r.l ? `${r.l} × ${r.w || '?'} m` : ''} ${r.s}${r.closed ? ' (fermée)' : ''}`)).join(', ')}` : ''}</p>`;
    const dist = ((e && e.dist) || []).length ? `<table class="rwy-w"><caption>Distances déclarées, lues dans la VAC (m)</caption><tr><th>Piste</th><th>Longueur</th><th>TODA</th><th>ASDA</th><th>LDA</th>${PROFILS ? '<th>Pente</th>' : ''}</tr>${[...e.dist, ...Object.entries(e.nuit || {}).map(([p, x]) => [p, null, null, ...x, 0, 1])].map((d) => `<tr><td>${esc(d[0])}${d[6] ? ' <small>herbe</small>' : ''}${d[7] ? ' <small>de nuit</small>' : ''}</td>${[2, 3, 4, 5].map((i) => `<td>${d[i] == null ? '–' : +d[i]}</td>`).join('')}${PROFILS ? ((p) => `<td>${p ? `${profilSvg(p)}${esc(penteTxt(p).replace('pente ', ''))}` : '–'}</td>`)(pente(PROFILS[icao], d[0], d[2])) : ''}</tr>`).join('')}</table>${PROFILS && PROFILS[icao] ? '<p class="meta">Pente dans le sens de la piste, calculée avec les altitudes IGN et les bouts de piste OpenStreetMap ; dessin aux hauteurs agrandies. Elle ne remplace pas la VAC.</p>' : ''}` : '';
    const head = `<h4>Analyse des pistes</h4>${src}${dist}`;
    if (!q.length || m.wdir == null) return q.length || oa.length ? head : '';
    const note = `<p class="meta">Vent du METAR en degrés vrais, QFU magnétiques (écart de déclinaison couvert par la marge de ±10°). Vent traversier démontré de ton avion : information du manuel de vol, pas une limite réglementaire.${lim != null ? ` Ta limite personnelle : ${lim} kt.` : ''}</p>`;
    if (m.wdir === 'VRB' || !m.wspd) return head + `<div class="rwy-an">${rwyRose(q, m, null)}<p class="meta">Vent ${m.wdir === 'VRB' ? 'variable' : 'calme'} ${m.wspd || 0} kt${m.wgst ? ` rafales ${m.wgst}` : ''} : toutes les pistes${m.wdir === 'VRB' ? `, travers ou arrière possible jusqu'à ${xwWorst(m, 0).xw} kt` : ''}${lim != null && m.wdir === 'VRB' && xwWorst(m, 0).xw > lim ? ` : <b style="color:#ff6b6b">au-delà de ta limite</b>` : ''}.</p></div>` + note;
    const rows = rwyComps(m, q), why = ['direction ±10° (marge du site)', m.wvar && `secteur ${String(m.wvar[0]).padStart(3, '0')}–${String(m.wvar[1]).padStart(3, '0')}°`, m.wgst && 'rafales'].filter(Boolean).join(', ');
    return head + `<div class="rwy-an">${rwyRose(q, m, rows[0].h)}<table class="rwy-w"><caption>Vent dans l'axe des pistes (la plus face au vent en premier) · pire cas : ${why}</caption>${rows.map((x, i) => `<tr${i === 0 ? ' class="best"' : ''}><td>QFU ${String(x.h).padStart(3, '0')}</td><td>${x.hw >= 0 ? 'face' : '<b style="color:#ff6b6b">arrière</b>'} ${Math.abs(x.hw)} kt${x.wt > Math.max(0, -x.hw) ? ` (arrière jusqu'à ${x.wt})` : ''}</td><td>travers ${Math.abs(x.xw)} kt ${x.xw ? (x.xw > 0 ? 'de droite' : 'de gauche') : ''}${x.gx ? ` (rafales ${x.gx})` : ''} · pire cas ${lim != null && x.wx > lim ? `<b style="color:#ff6b6b">${x.wx} kt &gt; ta limite</b>` : `${x.wx} kt`}</td></tr>`).join('')}</table></div>` + note;
  }
  // Terrains favoris : boutons en haut du panneau (catégorie de vol + vent)
  const favs = () => store.get('favs', ['LFBP']).filter((i) => /^[A-Z0-9]{4}$/.test(i));   // codes OACI seulement : un favori venu d'une sauvegarde piégée n'entre pas dans le HTML
  // favoris en MVFR ou pire, avec des NOTAM nouveaux depuis la dernière visite, ou que le TAF dégrade dans les 6 h : bandeau sous les favoris
  const favAlerts = (list, M, AD, T = {}, now = Date.now()) => list.flatMap((i) => {
    const R = { VFR: 0, MVFR: 1, IFR: 2, LIFR: 3 }, c = (M[i] || {}).fltCat, n = (AD[i] || []).filter((x) => x.isNew).length;
    const w = (T[i] ? tafHours(T[i], now) : []).filter((x) => x.h + 36e5 > now && x.h < now + 6 * 36e5)
      .flatMap((x) => [x.c, x.t]).reduce((a, y) => (R[y] > R[a] ? y : a), 'VFR');
    return [/^(MVFR|IFR|LIFR)$/.test(c) ? `${i} en ${c}` : '', R[w] > (R[c] ?? 0) ? `${i} : passage en ${CAT_WORD[w] || w} prévu d'ici 6 h (TAF)` : '',
      n ? `${i} : ${n} NOTAM nouveau${n > 1 ? 'x' : ''}` : ''].filter(Boolean);
  });
  console.assert(favAlerts(['LFBP', 'LFBZ', 'LFXX'], { LFBP: { fltCat: 'IFR' }, LFBZ: { fltCat: 'VFR' } }, { LFBZ: [{ isNew: true }, { isNew: true }, {}] }).join('|') === 'LFBP en IFR|LFBZ : 2 NOTAM nouveaux', 'favAlerts');
  console.assert(favAlerts(['LFBP'], { LFBP: { fltCat: 'VFR' } }, {}, { LFBP: 'TAF LFBP 171100Z 1712/1812 24010KT 9999 SCT030 TEMPO 1714/1716 3000 BR' }, Date.UTC(2026, 11, 17, 12)).join('|') === 'LFBP : passage en mauvaises conditions (IFR) prévu d\'ici 6 h (TAF)'
    && !favAlerts(['LFBP'], { LFBP: { fltCat: 'VFR' } }, {}, { LFBP: 'TAF LFBP 171100Z 1712/1812 24010KT 9999 SCT030 TEMPO 1720/1722 3000 BR' }, Date.UTC(2026, 11, 17, 12)).length, 'favAlerts TAF 6 h');
  // favoris sans METAR quand des minimums personnels sont réglés : on ne peut rien vérifier, on le dit
  const favsNoMetar = (list, M, mins) => ['ceil', 'vis', 'wind', 'xw'].some((k) => mins && mins[k] !== '' && mins[k] != null) ? list.filter((i) => !M[i]) : [];
  console.assert(favsNoMetar(['LFBP', 'LFXX'], { LFBP: {} }, { ceil: 1500 }).join() === 'LFXX' && !favsNoMetar(['LFXX'], {}, {}).length
    && !favsNoMetar(['LFXX'], {}, { ceil: '' }).length && !favsNoMetar(['LFXX'], {}, null).length, 'favsNoMetar');
  function favAlertList() {
    let ad = {}; try { ad = NOTAM.ad || {}; } catch { /* NOTAM pas encore déclaré au tout premier dessin */ }
    const al = favAlerts(favs(), metars, ad, Object.fromEntries(favs().filter((i) => tafs[i]).map((i) => [i, tafs[i].rawTAF])));
    const mins = store.get('minima', {}), qfu = (i) => (((escaleOf(i) || {}).qfu) || []).map(Number).filter((x) => x > 0);
    al.push(...favs().filter((i) => metars[i] && minimaCheck(metars[i], mins, qfu(i)).length).map((i) => `${i} hors de mes minimums`));
    al.push(...favsNoMetar(favs(), metars, mins).map((i) => `${i} : pas de METAR, minimums non vérifiés`));
    return al;
  }
  function favAlertHtml() { const al = favAlertList(); return al.length ? `<div class="warn fav-alert">⚠️ ${esc(al.join(' · '))}</div>` : ''; }
  function drawFavs() {
    const el = $('#favs'); if (!el) return;
    el.innerHTML = favs().map((i) => {
      const m = metars[i];
      return `<button data-fav="${i}" title="${esc((aptByIcao[i] || {}).name || '')}${m ? ' — ' + esc(m.rawOb) : ''}"><i class="dot c-${m ? m.fltCat || 'UNK' : 'NONE'}"></i>${i}${m && m.wdir != null ? `<small>${m.wdir === 'VRB' ? 'VRB' : String(m.wdir).padStart(3, '0')}/${m.wspd}${m.wgst ? 'G' + m.wgst : ''}</small>` : ''}</button>`;
    }).join('') + '<span class="meta fav-hint">★ dans une fiche pour ajouter</span>' + favAlertHtml();
    el.querySelectorAll('[data-fav]').forEach((b) => b.addEventListener('click', () => { highlight((aptByIcao[b.dataset.fav] || {}).la, (aptByIcao[b.dataset.fav] || {}).lo, b.dataset.fav); showAerodrome(b.dataset.fav); }));
  }

  function nearestMetarHtml(a) {
    const list = Object.values(metars).map((m) => ({ m, d: distKm(a.la, a.lo, m.lat, m.lon) })).sort((x, y) => x.d - y.d).slice(0, 3);
    if (!list.length) return '';
    return `<h4>METAR les plus proches</h4>${list.map(({ m, d }) => `
      <p style="margin:4px 0"><button class="btn" data-goto="${esc(m.icaoId)}">${esc(m.icaoId)} · ${d.toFixed(0)} km</button>
      <span class="cat c-${m.fltCat || 'UNK'}">${m.fltCat || '?'}</span></p><pre>${esc(m.rawOb)}</pre>`).join('')}`;
  }

  // ---------- Outils (équivalents des boutons du site d'origine) ----------
  const metarIds = () => Object.keys(metars).filter((k) => k.startsWith('LF')).sort().join(',');
  const TOOLS = [
    ['Satellite France', 'https://neige.meteociel.fr/satellite/anim_vis_fr.gif', 778, 778],
    ['Satellite Europe', 'https://modeles20.meteociel.fr/satellite/animsatviscolmtgeu.gif', 778, 778],
    ['Radar Sud-Ouest', 'http://international.aero.free.fr/xxx_weather/radar_south-west.html', 839, 601],
    ['Radar Espagne N.', 'http://international.aero.free.fr/xxx_weather/radar_spain_north.html', 961, 721],
    ['Foudre', 'https://map.blitzortung.org/#6.5/46.2/-1.5', 1300, 0],
    ['Windy Ouest', 'https://www.windy.com/?46.0,-1.5,6', 1300, 0],
    ['METAR/TAF zone', () => `https://aviationweather.gov/api/data/metar?ids=${metarIds()}&hours=6&sep=true&taf=true`, 1400, 0],
    ['Aeroweb', 'https://aviation.meteo.fr/', 1300, 0],
    ['SIA (VAC)', 'https://www.sia.aviation-civile.gouv.fr/', 1300, 0],
    ['NOTAM SOFIA', 'https://sofia-briefing.aviation-civile.gouv.fr/', 1300, 0],
    ['Carte OACI', 'https://www.geoportail.gouv.fr/carte?c=-1.5,46.2&z=7&l0=GEOGRAPHICALGRIDSYSTEMS.MAPS.SCAN-OACI::GEOPORTAIL:OGC:WMTS(1)&permalink=yes', 1400, 0],
    ['SafeSky', 'https://live.safesky.app/map?lat=46.2&lng=-1.5&zoom=6.5', 1440, 0],
    ['Planeurs (Flarm)', 'https://live.glidernet.org/#c=46.2,-1.5&z=7&s=1', 1440, 0],
    ['Flightradar24', 'https://www.flightradar24.com/46.2,-1.5/7', 1440, 0],
    ['Site Inter Aéro', 'http://international.aero.free.fr/webcams/lfdt.html', 0, 0],
    ['NOTAM carte (notaminfo)', 'https://www.notaminfo.com/francemap', 1400, 0],
    ['Suivi NOTAM (Amenai)', 'https://notam.amenai.net/mobile/tracking', 1200, 0],
    ['Assistant IA Info-Pilote', 'https://info-pilote.ela.amenai.net/', 1200, 0],
    ['Spotair (trafic)', 'https://www.spotair.mobi/', 1400, 0],
    ['Balises Holfuy', 'https://holfuy.com/fr/map', 1300, 0],
    ['Webcams Infoclimat', 'https://www.infoclimat.fr/annuaire-webcams-meteo.html', 1300, 0],
    ['Webcams aéroports (Worldcam)', 'https://fr.worldcam.eu/webcams/category/airports', 1300, 0],
    ['Webcams aéroports (OpenCCTV)', 'https://opencctv.org/cameras/category/airport', 1300, 0],
    ['Webcams Catalogne (FAC)', 'https://federacioaeria.cat/serveis/meteo/webcams/', 1300, 0],
    ['Caméras « all-sky »', 'https://www.thomasjacquin.com/allsky-map/', 1300, 0],
    ['Sécurité des vols (VFR-pilote)', 'https://vfr-pilote.fr/security/', 1200, 0],
  ];
  const toolsEl = $('#tools');
  for (const [label, url, w, h] of TOOLS) {
    const b = document.createElement('button');
    b.textContent = label;
    b.addEventListener('click', () => openWin(typeof url === 'function' ? url() : url, w, h));
    toolsEl.appendChild(b);
  }

  // ---------- Recherche ----------
  const norm = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const results = $('#results');
  // recherche : aérodromes d'abord ; puis code exact, nom qui commence par la saisie, mot entier, début de mot, le reste
  function rankHits(list, q) {
    const words = q.split(/\s+/), qq = q.replace(/-/g, ' ');
    const score = (l) => { const t = l.split(' '), ico = /^[a-z]{2}[a-z0-9]{2}$/.test(t[0]), n = (ico ? t.slice(1).join(' ') : l).replace(/-/g, ' '), pad = ` ${l.replace(/-/g, ' ')}`;
      return ico && t[0] === q ? 0 : `${n} `.startsWith(`${qq} `) ? 1 : `${pad} `.includes(` ${qq} `) ? 2 : n.startsWith(qq) ? 3 : pad.includes(` ${qq}`) ? 4 : 5; };
    return list.map((x) => ({ x, l: norm(x.label) })).filter(({ l }) => words.every((w) => l.includes(w)))
      .map((o) => ({ ...o, k: (o.x.sub === 'Aérodrome' ? 0 : 10) + score(o.l) })).sort((a, b) => a.k - b.k).map((o) => o.x);
  }
  console.assert((() => { const L = (label, sub = 'Aérodrome') => ({ label, sub }), r = rankHits([L('LFHE Romans - Saint-Paul'), L('Pau (webcam)', 'Webcam'), L('LFBP Pau Pyrénées'), L('LFOG Flers Saint-Paul')], 'pau');
    return r.map((x) => x.label.slice(0, 4)).join() === 'LFBP,LFHE,LFOG,Pau ' && rankHits([L('LFBPX Autre'), L('LFBP Pau Pyrénées')], 'lfbp')[0].label === 'LFBP Pau Pyrénées'
      && rankHits([L('Tarbes Lourdes', 'Webcam'), L('Lourdes-Centre', 'Webcam')], 'lourdes')[0].label === 'Lourdes-Centre' && rankHits([L('LFXX Saint-Pauline'), L('LFYY Saint-Paul')], 'saint-paul')[0].label === 'LFYY Saint-Paul'; })(), 'rankHits');
  $('#search').addEventListener('input', (e) => {
    const q = norm(e.target.value.trim());
    results.innerHTML = '';
    if (q.length < 2) return;
    const hits = rankHits(searchIndex, q).slice(0, 40);
    for (const h of hits) {
      const li = document.createElement('li');
      li.innerHTML = `<b>${esc(h.label)}</b> <span style="opacity:.6">· ${h.sub}</span>`;
      li.addEventListener('click', () => {
        map.flyTo([h.lat, h.lon], Math.max(map.getZoom(), h.sub === 'Aérodrome' ? 12 : 11), { duration: .6 });
        h.action();
        highlight(h.lat, h.lon, h.label);
      });
      results.appendChild(li);
    }
  });

  // Entrée ouvre le premier résultat, comme un clic
  $('#search').addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) { const li = results.querySelector('li'); if (li) { e.preventDefault(); li.click(); e.target.blur(); } } });

  // Repère bien visible sur le résultat choisi (cercle pulsant + nom en grand pendant 10 s)
  const hiLayer = L.layerGroup().addTo(map);
  let hiTimer = null;
  function highlight(lat, lon, label) {
    hiLayer.clearLayers(); clearTimeout(hiTimer);
    L.marker([lat, lon], { interactive: false, zIndexOffset: 2000, icon: L.divIcon({ className: 'hi-pulse', html: `<i></i><b>${esc(label)}</b>`, iconSize: [60, 60], iconAnchor: [30, 30] }) }).addTo(hiLayer);
    hiTimer = setTimeout(() => hiLayer.clearLayers(), 10000);
  }

  // ---------- Panneau repliable ----------
  const panel = $('#panel');
  const setCollapsed = (c) => { panel.classList.toggle('collapsed', c); $('#collapse').textContent = c ? '+' : '–'; $('#btn-layers')?.classList.toggle('on', !c); store.set('collapsed', c); };
  $('#collapse').addEventListener('click', () => setCollapsed(!panel.classList.contains('collapsed')));
  // barre de gauche : sur ordinateur, un seul panneau à la fois (la fiche ouverte cache les couches) ; « Couches » referme la fiche
  $('#btn-layers')?.addEventListener('click', () => { if (!detail.hidden) { $('#detail-close').click(); setCollapsed(false); } else setCollapsed(!panel.classList.contains('collapsed')); });
  setCollapsed(store.get('collapsed', false));
  // clavier : « / » cherche un terrain, Échap ferme la fiche (sauf pendant le choix d'un terrain sur la carte)
  document.addEventListener('keydown', (e) => {
    if (/^(INPUT|SELECT|TEXTAREA)$/.test(document.activeElement.tagName) || e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.key === 'Escape' && !detail.hidden && !map.getContainer().classList.contains('picking')) $('#detail-close').click();
    else if (e.key === '/') { e.preventDefault(); if (!detail.hidden) $('#detail-close').click(); setCollapsed(false); $('#search').focus(); }
  });

  // ---------- NOTAM (SOFIA) et SUP AIP (SIA) ----------
  let NOTAM = { fir: [], ad: {} }, SUP = [], SUPGEN = null;
  const fmtT = (s) => {
    if (!s) return 'PERM';
    const d = new Date(s);
    if (isNaN(d)) return esc(s);
    return `${String(d.getUTCDate()).padStart(2, '0')}/${String(d.getUTCMonth() + 1).padStart(2, '0')} ${d.toISOString().slice(11, 16)}Z`;
  };
  const isActive = (n) => {
    const now = Date.now();
    const to = Date.parse(n.to);
    return (!n.from || Date.parse(n.from) <= now) && (isNaN(to) || to >= now); // "PERM" => permanent
  };
  // Fenêtre « mon vol » : NOTAM actifs entre deux heures (sinon : maintenant)
  const flightWin = () => {
    const a = Date.parse($('#notam-from').value), b = Date.parse($('#notam-to').value);
    return isNaN(a) ? null : { a, b: isNaN(b) || b < a ? a + 2 * 3600e3 : b };
  };
  const inWin = (n, w) => {
    const from = n.from ? Date.parse(n.from) : -Infinity, to = Date.parse(n.to);
    return from <= w.b && (isNaN(to) || to >= w.a);
  };
  const altSel = () => +($('#alt-filter') && $('#alt-filter').value) || 0;
  const darken = (hex, k = .35) => {
    const n = parseInt(hex.slice(1), 16), f = (v) => Math.round(v * (1 - k));
    return '#' + [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => f(v).toString(16).padStart(2, '0')).join('');
  };
  const fl = (v) => v == null ? '?' : v === 0 ? 'SFC' : v >= 999 ? 'UNL' : `FL${String(v).padStart(3, '0')}`;
  function notamColor(q) {
    const c = (q || '').slice(0, 2);
    if (/^R[ARDPT]/.test(c)) return skinCol('--aww-notam-r', '#ff3b30');      // zones réglementées / dangereuses / interdites
    if (c[0] === 'W') return skinCol('--aww-notam-w', '#ff9f0a');              // avertissements (drones, para, voltige, tirs…)
    if (c[0] === 'O') return skinCol('--aww-notam-o', '#ffd60a');              // obstacles
    if (c[0] === 'A') return skinCol('--aww-notam-a', '#bf5af2');              // organisation de l'espace
    if (/^[NIGCL]/.test(c)) return skinCol('--aww-notam-nav', '#64d2ff');        // radionav, communications, balisage
    return skinCol('--aww-notam-autre', '#e5e5ea');
  }
  // NOTAM apparus depuis la visite précédente : vus pour la première fois sur cet appareil pendant la visite en cours
  const SESSION_START = (() => {
    try { let s = sessionStorage.getItem('awwSession'); if (!s) { s = String(Date.now()); sessionStorage.setItem('awwSession', s); } return +s; } catch { return Date.now(); }
  })();
  let newCount = 0;
  function markNewNotams() {
    const seen = store.get('notamSeen', {}), now = Date.now(), first = !Object.keys(seen).length, cur = {};
    const all = [...NOTAM.fir, ...Object.values(NOTAM.ad).flat()];
    newCount = 0;
    for (const n of all) {
      cur[n.ref] = seen[n.ref] || (first ? 1 : now);
      n.isNew = cur[n.ref] >= SESSION_START;   // 1re visite : tout est marqué « déjà vu » (1)
    }
    newCount = Object.values(cur).filter((ts) => ts >= SESSION_START).length;   // un NOTAM peut figurer en route et sur un terrain
    store.set('notamSeen', NOTAM.partial ? { ...seen, ...cur } : cur);   // les NOTAM disparus sont oubliés (seulement avec la liste complète)
  }
  function notamHtml(n, withA = false) {
    const txt = n.efr || n.e || '';
    const act = isActive(n);
    return `<div class="notam${act ? '' : ' future'}" style="border-left-color:${notamColor(n.q)}">
      <div class="nh">${n.isNew ? '<i class="new">NOUVEAU</i> ' : ''}<b>${esc(n.ref)}</b>${withA && n.a ? ` · ${esc(n.a)}` : ''} · Q ${esc(n.q || '')}
        <span>${act ? '<i class="on">ACTIF</i>' : '<i>à venir</i>'}</span></div>
      <div class="nv">${fmtT(n.from)} → ${fmtT(n.to)} · ${fl(n.lower)} – ${fl(n.upper)}${n.d ? ` · ${esc(n.d)}` : ''}</div>
      <pre>${esc(txt)}</pre></div>`;
  }
  // ---------- Escale : carburant, paiement, taxe d'atterrissage ----------
  let VACD = {}, FEES = {}, escLite = false, escFullP = null;
  const escaleOf = (icao) => (VACD[icao] && VACD[icao].escale) || null;
  function feeFor(icao) {
    try { const loc = JSON.parse(localStorage.getItem('aww.fee.' + icao) || 'null'); if (loc && loc.tarif) return { ...loc, source: 'saisie personnelle' }; } catch { /* ignore */ }
    return FEES[icao] && FEES[icao].tarif ? FEES[icao] : null;
  }
  let camSt = null;   // dernier contrôle des webcams (heure des images : imgs[url].lm), lu par le tableau de bord
  async function loadCamStatus() {
    try {
      const st = camSt = await getLive('cams_status.json');
      const dead = st.dead || {}, when = (st.checked || '').slice(0, 10), frozen = st.frozen || {};
      const fd = (iso) => new Date(iso).toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: '2-digit' });
      const svgFrozen = (fill) => svgCam(fill).replace('<svg ', '<svg style="filter:sepia(1) saturate(4) hue-rotate(-20deg)" ');
      for (const s of SOURCES) {
        if (s.t !== 'cam' || !s._mk) continue;
        if (dead[s.u]) {
          s._mk.setIcon(divIcon(svgCam('#8a8f94'), [22, 22], [11, 11]));
          s._mk.setOpacity(0.6);
          s._mk.setTooltipContent(tipHtml(s.n + ` — hors service lors du contrôle du ${when} (${dead[s.u]})`, null));
          s.dead = true;
          continue;
        }
        const img = s.img || (/\.(jpe?g|png|webp)(\?|$)/i.test(s.u) ? s.u : null);
        if (!img || !frozen[img]) continue;
        if (img === s.u) {   // la webcam n'est qu'une image, et elle ne change plus
          s._mk.setIcon(divIcon(svgFrozen('#e8f6ff'), [22, 22], [11, 11]));
          s._mk.setOpacity(0.75);
          s._mk.setTooltipContent(tipHtml(s.n, img) + `<div class="cam-old">⚠️ Image figée : inchangée depuis le ${fd(frozen[img])} — webcam probablement arrêtée.</div>`);
          s.frozen = frozen[img];
        } else {             // seul l'aperçu est ancien : on le masque, la webcam elle-même peut fonctionner
          s._mk.setTooltipContent(tipHtml(s.n, null) + `<div class="cam-old">Aperçu ancien (${fd(frozen[img])}) masqué — clic pour l'image en direct.</div>`);
          s.oldPreview = true;
        }
      }
    } catch (e) { /* pas encore de contrôle */ }
  }
  async function loadEscale() {
    // démarrage : index (carburant, QFU : ~3 Ko au lieu de ~160 Ko compressés) ; le détail à l'ouverture d'une fiche ou d'une préparation
    try { const d = await getLive('escale_idx.json').catch(() => getLive('escale.json')).catch(() => getLive('vac.json')); VACD = d.data || {}; escLite = !!d.lite; } catch (e) { console.warn('vac', e); drawAerodromes(); throw e; }
    try { const r = await fetch('data/fees.json', { cache: 'no-store' }); FEES = (await r.json()).aerodromes || {}; } catch (e) { console.warn('fees', e); }
    try { const club = (await getLive('fees_club.json')).aerodromes || {}; FEES = { ...FEES, ...club }; } catch (e) { /* pas encore de tarif partagé */ }
    try { PRAT = (await getLive('pratique_club.json')).aerodromes || {}; } catch (e) { /* pas encore d'info partagée */ }
    drawAerodromes();
  }
  function loadEscaleFull() {
    if (!escLite) return Promise.resolve();
    return escFullP || (escFullP = getLive('escale.json').then((d) => { VACD = d.data || {}; escLite = false; drawAerodromes(); if (openedIcao) showAerodrome(openedIcao, false); })
      .catch((e) => { escFullP = null; throw e; }));
  }
  function escaleHtml(icao) {
    if (escLite) return '<h4>Escale</h4><p class="meta">Chargement des informations d\'escale…</p>';
    const e = escaleOf(icao), fee = feeFor(icao);
    const fuel = !e ? '<span class="meta">non renseigné (pas de VAC)</span>'
      : e.none ? '<b>Pas de carburant</b>'
        : (e.fuel && e.fuel.length ? e.fuel.map((f) => `<span class="fuel">${esc(f)}</span>`).join(' ') + (e.fuel_season ? ' <span class="meta">⚠️ pas d\'avitaillement une partie de l\'année : dates sur la VAC</span>' : '') : '<span class="meta">voir VAC</span>');
    const pay = e && e.pay && e.pay.length ? e.pay.map(esc).join(' · ') : '<span class="meta">non précisé</span>';
    const tels = [...((e && e.tel) || []), ...((e && e.tel_ad) || [])];
    return `<h4>Escale : carburant, paiement, taxe, PPR</h4>
      <dl class="decoded">
        <dt>Carburant</dt><dd>${fuel}</dd>
        <dt>Paiement</dt><dd>${pay}</dd>
        ${e && e.texte ? `<dt>Détail (VAC)</dt><dd style="font-size:11px">${esc(e.texte)}</dd>` : ''}
        ${e && e.exploitant ? `<dt>Exploitant</dt><dd style="font-size:11px">${esc(e.exploitant)}</dd>` : ''}
        ${tels.length ? `<dt>Téléphone</dt><dd>${[...new Set(tels)].map((t) => `<a href="tel:${esc(t.replace(/\s/g, ''))}" style="color:inherit">${esc(t)}</a>`).join(' · ')}</dd>` : ''}
        <dt>Taxe d'atterrissage</dt><dd>${fee ? `<b>${esc(fee.tarif)}</b>${fee.note ? ' — ' + esc(fee.note) : ''} <span class="meta">(${esc(fee.source || 'tableau du club')}${fee.maj ? ', ' + esc(fee.maj) : ''})</span>` : '<span class="meta">non renseignée</span>'}</dd>
      </dl>
      <div class="row" style="margin-top:4px">
        <input id="fee-in" placeholder="ex. 10 € TTC, gratuit…" value="${fee && fee.source === 'saisie personnelle' ? esc(fee.tarif) : ''}" style="flex:1;min-width:140px;margin:0">
        <button class="btn" id="fee-save">Enregistrer la taxe</button>
      </div>
      ${CFG.contact ? `<div class="row" style="margin-top:4px"><button class="btn" id="fee-share">Proposer ce tarif au club</button><span class="meta" style="flex:1">envoyé par e-mail, publié après vérification</span></div>` : ''}
      ${pprHtml(icao, e)}
      <div class="row" style="margin-top:4px">
        <button class="btn" data-ext="https://airfield.directory/airfield/${icao}">Tarifs (airfield.directory)</button>
        <button class="btn" data-ext="https://www.aerops.com/fr/airports-1/fee-info/${icao}/">Tarifs (aeroPS)</button>
        ${e && e.site ? `<button class="btn" data-ext="${esc(/^https?:/.test(e.site) ? e.site : 'https://' + e.site)}">Site de l'aérodrome</button>` : ''}
      </div>`;
  }
  // ---------- Vie pratique : VAC (transports, hôtels), infos du club, notes perso, liens et OpenStreetMap autour du terrain ----------
  let PRAT = {};
  function pratiqueHtml(icao, a) {
    const e = escaleOf(icao) || {}, p = e.pratique || {}, ville = p.ville || a.name.split(/[ -]/)[0];
    let note = ''; try { note = localStorage.getItem('aww.prat.' + icao) || ''; } catch { /* ignore */ }
    const enc = encodeURIComponent, pj = (q) => `https://www.pagesjaunes.fr/annuaire/chercherlespros?quoiqui=${enc(q)}&ou=${enc(ville)}`;
    const links = [
      ['Taxis', pj('taxi')], ['Location de voiture', pj('location de voitures')],
      ['Bus / train vers ' + ville, `https://www.google.com/maps/dir/?api=1&origin=${a.la},${a.lo}&destination=${enc(ville)}&travelmode=transit`],
      ['Hébergement', `https://www.google.com/maps/search/h%C3%B4tel/@${a.la},${a.lo},13z`], ['Restaurants', `https://www.google.com/maps/search/restaurant/@${a.la},${a.lo},14z`],
    ];
    const vac = [['Situation', p.situation], ['Transports', p.transports], ['Hôtels, restaurants', p.hotels], ['ℹ️ Divers', p.divers]].filter((x) => x[1]);
    return `<details class="pratique ad-sec" data-sec="pratique"${store.get('adOpen', []).includes('pratique') ? ' open' : ''}><summary>Vie pratique : taxis, transports, restos</summary>
      ${vac.length ? `<dl class="decoded">${vac.map(([k, v]) => `<dt>${k}</dt><dd>${esc(v)}</dd>`).join('')}</dl><p class="meta small-print">D'après la VAC.</p>` : ''}
      ${(PRAT[icao] || []).map((x) => `<div class="okk">👥 ${esc(x.txt)} <span class="meta">(club, ${esc(x.maj)})</span></div>`).join('')}
      <div class="row">${links.map(([l, u]) => `<button class="btn" data-ext="${esc(u)}">${esc(l)}</button>`).join('')}</div>
      ${osmHtml(a, e.osm || {})}
      <h4>Mes contacts pour ce terrain</h4>
      <textarea id="prat-note" rows="3" placeholder="Taxi : 06 … · Code portail … · Restaurant …">${esc(note)}</textarea>
      <div class="row"><button class="btn" id="prat-save">Enregistrer sur cet appareil</button>${CFG.contact ? '<button class="btn" id="prat-share">Proposer au club</button>' : ''}</div>
    </details>`;
  }
  // taxis, gares, loueurs collectés une fois par cycle dans OpenStreetMap (les serveurs publics sont trop lents pour une requête en direct)
  function osmHtml(a, o) {
    const T = [['taxi', '🚕 Stations de taxi'], ['gare', '🚆 Gares'], ['loc', '🚗 Location de voiture'], ['velo', '🚲 Vélos en libre-service']];
    const html = T.filter(([k]) => (o[k] || []).length).map(([k, title]) => `<p class="osm-cat">${title}</p><ul class="osm">${o[k].map((x) =>
      `<li><b>${esc(x.n || (k === 'taxi' ? 'Station de taxi' : 'Sans nom'))}</b> · ${x.d < 1 ? Math.round(x.d * 1000) + ' m' : x.d + ' km'}${x.tel ? ` · <a href="tel:${esc(x.tel.replace(/[^+\d]/g, ''))}">📞 ${esc(x.tel)}</a>` : ''}${x.web ? ` · <a class="lnk" data-ext="${esc(/^https?:/.test(x.web) ? x.web : 'https://' + x.web)}">site</a>` : ''}
        · <a class="lnk" data-ext="https://www.google.com/maps/dir/?api=1&origin=${a.la},${a.lo}&destination=${x.la},${x.lo}">itinéraire</a></li>`).join('')}</ul>`).join('');
    return `<h4>Autour du terrain</h4>${html || '<p class="meta">Rien de référencé à proximité dans OpenStreetMap.</p>'}<p class="meta small-print">© contributeurs OpenStreetMap — données libres, parfois incomplètes.</p>`;
  }
  // e-mail pré-rempli vers l'adresse de config.js (aucun lien vers le dépôt GitHub dans le site partagé)
  const mailTo = (subject, body) => { location.href = `mailto:${CFG.contact}?subject=${encodeURIComponent('[Aéro Météo] ' + subject)}&body=${encodeURIComponent(body)}`; };
  function bindPratique(el, icao, a) {
    const save = el.querySelector('#prat-save');
    if (save) save.addEventListener('click', () => {
      try { const v = el.querySelector('#prat-note').value.trim(); if (v) localStorage.setItem('aww.prat.' + icao, v); else localStorage.removeItem('aww.prat.' + icao); save.textContent = '✅ Enregistré'; } catch { window.AWW_plein && window.AWW_plein(); }
    });
    const share = el.querySelector('#prat-share');
    if (share) share.addEventListener('click', () => {
      mailTo(`Infos pratiques ${icao}`, `Terrain : ${icao}\nInfos :\n${el.querySelector('#prat-note').value.trim()}`);
    });
  }

  // ---------- PPR / stationnement : contacts relevés dans la VAC + demande pré-remplie ----------
  function pprHtml(icao, e) {
    if (!e) return '';
    const mails = e.mails || [], web = (e.web || []).map((u) => (/^https?:/.test(u) ? u : 'https://' + u));
    const tels = [...new Set([...(e.tel_ad || []), ...(e.tel || [])])];
    return `<h4>PPR / stationnement</h4>
      ${(e.ppr || []).length ? `<ul class="ppr">${e.ppr.map((s) => `<li>${esc(s)}</li>`).join('')}</ul>` : '<p class="meta">Pas de consigne PPR relevée dans la VAC.</p>'}
      ${e.exploitant ? `<p class="meta">Exploitant : ${esc(e.exploitant)}</p>` : ''}
      ${e.mail_escale ? `<p style="margin:4px 0"><b>Contact pour l'escale :</b> <button class="btn primary" data-ppr-mail="${esc(e.mail_escale)}">${esc(e.mail_escale)}</button>
        <span class="meta">${esc(((e.contacts || []).find((c) => c.m === e.mail_escale) || {}).r || '')}${((e.contacts || []).find((c) => c.m === e.mail_escale) || {}).src ? ' · relevé hors VAC, à vérifier' : ' · VAC'}</span></p>`
        : '<p class="meta">Pas d\'e-mail d\'escale publié : appeler le terrain (numéros ci-dessous).</p>'}
      <div class="row">
        ${(e.contacts || mails.map((m) => ({ m }))).filter((c) => c.m !== e.mail_escale).map((c) => `<button class="btn" data-ppr-mail="${esc(c.m)}">${esc(c.m)}${c.r ? ` <small>(${esc(c.r)})</small>` : ''}</button>`).join('')}
        ${tels.map((t) => `<a class="btn" href="tel:${esc(t.replace(/\s/g, ''))}">📞 ${esc(t)}</a>`).join('')}
        ${web.map((u) => `<button class="btn" data-ext="${esc(u)}">${esc(u.replace(/^https?:\/\/(www\.)?/, '').slice(0, 40))}</button>`).join('')}
        <button class="btn" data-ppr-copy="1">Copier une demande type</button>
      </div>
      <p class="meta small-print">Contacts recopiés automatiquement de la VAC (ils peuvent concerner la douane, le carburant ou l'exploitant) : choisir le bon interlocuteur et vérifier sur la VAC.</p>`;
  }
  function pprText(icao) {
    const a = aptByIcao[icao] || { name: '' };
    let f = {}; try { f = JSON.parse(localStorage.getItem('aww.prep2.form') || '{}'); } catch { /* ignore */ }
    const st = (window.AWW_LASTTRIP || []).find((b) => b.f && b.f.arr === icao);
    const fmt = (d) => d.toLocaleString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
    const arr = st ? fmt(st.eta) : 'le … vers …h…';
    const dep = st && st.trip && st.trip[st.stage] ? fmt(st.trip[st.stage].depT) : '…';
    const reg = f.immat || f.reg || '…';
    return {
      subject: `Demande PPR / stationnement ${icao} — ${reg}`,
      body: `Bonjour,\n\nJe souhaiterais me poser à ${a.name} (${icao}) ${st ? 'le ' + arr : arr} (heure locale), départ prévu ${dep}.\n`
        + `Avion : ${reg}${f.reg && f.immat && f.immat !== f.reg ? ' (' + f.reg + ')' : ''}, aviation générale, vol privé VFR, avion léger.\n\n`
        + `Pourriez-vous me confirmer l'accord (PPR si nécessaire) et une place de stationnement, ainsi que les informations d'escale : horaires d'ouverture, carburant disponible${st && st.trip && st.trip[st.stage] ? ` (besoin d'environ ${Math.max(0, Math.round(st.trip[st.stage].loaded - Math.max(0, st.loaded - st.totFuel)))} L de ${st.f.T.fuel.name.split(' (')[0]})` : ''} et moyens de paiement, taxe d'atterrissage, accès et restauration ?\n\n`
        + `Pilote : …\nTéléphone : …\n\nMerci par avance, cordialement.`,
    };
  }
  function bindEscale(el, icao) {
    el.querySelectorAll('[data-ppr-mail]').forEach((b) => b.addEventListener('click', () => {
      const t = pprText(icao);
      location.href = `mailto:${b.dataset.pprMail}?subject=${encodeURIComponent(t.subject)}&body=${encodeURIComponent(t.body)}`;
    }));
    el.querySelectorAll('[data-ppr-copy]').forEach((b) => b.addEventListener('click', async () => {
      const t = pprText(icao), txt = `${t.subject}\n\n${t.body}`;
      try { await navigator.clipboard.writeText(txt); b.textContent = '✅ Demande copiée'; } catch { window.AWW_ask('Copie ce texte :', txt); }
    }));
    el.querySelectorAll('[data-ext]').forEach((b) => b.addEventListener('click', () => openWin(b.dataset.ext, 1200, 0)));
    const save = el.querySelector('#fee-save');
    if (save) save.addEventListener('click', () => {
      const v = el.querySelector('#fee-in').value.trim();
      try {
        if (v) localStorage.setItem('aww.fee.' + icao, JSON.stringify({ tarif: v, maj: new Date().toISOString().slice(0, 7) }));
        else localStorage.removeItem('aww.fee.' + icao);
      } catch { window.AWW_plein && window.AWW_plein(); }
      showAerodrome(icao, false); drawAerodromes();
    });
    const share = el.querySelector('#fee-share');
    if (share) share.addEventListener('click', () => {
      const v = el.querySelector('#fee-in').value.trim();
      mailTo(`Taxe ${icao}`, `Terrain : ${icao}\nTarif : ${v}\nRelevé : ${new Date().toISOString().slice(0, 7)}`);
    });
  }

  // « aucun NOTAM » seulement si la collecte a bien interrogé ce terrain (liste « ok ») ; sinon on ne sait pas : « à vérifier »
  const notamAsked = (icao, N = NOTAM) => Array.isArray(N.ok) && N.ok.includes(icao);
  const notamNoneHtml = (icao, N = NOTAM) => (!N.generated ? '<div class="warn">NOTAM pas encore chargés : à vérifier sur SOFIA avant le vol.</div>'
    : notamAsked(icao, N) ? `<p class="meta">Aucun NOTAM pour les prochaines ${N.horizon || 24} h.</p>`
      : `<div class="warn">NOTAM non récupérés pour ce terrain${!/^LF/.test(icao) ? ' (hors France : non collectés)' : (N.skip || {})[icao] ? ' (SOFIA n\'a pas répondu)' : ''} : à vérifier avant le vol.</div>`);
  console.assert(/Aucun/.test(notamNoneHtml('LFBP', { generated: 'x', ok: ['LFBP'] })) && /SOFIA n'a pas/.test(notamNoneHtml('LFPC', { generated: 'x', ok: ['LFBP'], skip: { LFPC: 1 } }))
    && /hors France/.test(notamNoneHtml('LEBB', { generated: 'x', ok: [] })) && /non récupérés/.test(notamNoneHtml('LFBP', { generated: 'x' })) && /pas encore/.test(notamNoneHtml('LFBP', {})), 'NOTAM : « aucun » seulement si interrogés');
  function notamAdHtml(icao) {
    const list = NOTAM.ad[icao] || [];
    if (!list.length) return `<h4>NOTAM aérodrome</h4>${notamNoneHtml(icao)}`;
    if (NOTAM.lite) {   // seulement les références : le texte arrive, puis la section se remplit (ouverte ou non)
      const fill = (html) => { const d = openedIcao === icao && detailBody.querySelector('details[data-sec="notam"]'); if (!d) return; const t = document.createElement('div'); t.innerHTML = html; d.innerHTML = t.firstElementChild.innerHTML; };
      loadNotamAd().then(() => fill(fold('notam', notamAdHtml(icao))),
        () => fill(fold('notam', `<h4>NOTAM aérodrome (${list.length})</h4><div class="warn">Texte des NOTAM non chargé (réseau) : vérifier sur SOFIA avant le vol.</div>`)));
      return `<h4>NOTAM aérodrome (${list.length})</h4><p class="meta">Chargement du texte des NOTAM…</p>`;
    }
    return `<h4>NOTAM aérodrome (${list.length})</h4>${list.map((n) => notamHtml(n)).join('')}
      <p class="meta small-print">Source SOFIA-Briefing (SIA) · collecte ${fmtT(NOTAM.generated)} · vérifier sur SOFIA avant le vol.</p>`;
  }
  function supNearHtml(a) {
    const near = SUP.filter((s) => s.places.some((p) => distKm(a.la, a.lo, p.la, p.lo) <= 40));
    if (!near.length) return '';
    return `<h4>SUP AIP à proximité (${near.length})</h4>${near.map(supHtml).join('')}`;
  }
  function supHtml(s) {
    return `<div class="sup"><button class="btn" data-doc="${esc(s.url)}">SUP ${esc(s.num)}</button>
      <span>${esc(s.title)}</span><div class="nv">du ${esc(s.from || '?')} au ${esc(s.to || '?')}${s.vfr ? ' · VFR' : ''}${s.ifr ? ' · IFR' : ''}</div></div>`;
  }
  function bindDocLinks(el) {
    el.querySelectorAll('[data-doc]').forEach((b) => b.addEventListener('click', () => openWin(b.dataset.doc, 1000, 0)));
  }

  const svgSup = `<svg width="24" height="26" viewBox="0 0 24 26"><path d="M3 1h12l6 6v18H3z" fill="#fff" stroke="#b34700" stroke-width="1.6"/><path d="M15 1v6h6" fill="#ffd0a8" stroke="#b34700" stroke-width="1.2"/><text x="12" y="20" font-size="7.5" font-weight="700" text-anchor="middle" fill="#b34700" font-family="system-ui,sans-serif">SUP</text></svg>`;
  const svgObst = `<svg width="14" height="14" viewBox="0 0 14 14"><path d="M7 1l6 12H1z" fill="#ffd60a" stroke="#5a4500" stroke-width="1.2"/></svg>`;

  function drawNotam() {
    layers.notam.clearLayers();
    const hideObst = $('#notam-obst') && !$('#notam-obst').checked;
    const maxFl = +($('#notam-fl') ? $('#notam-fl').value : 999);
    const w = flightWin(), alt = altSel();
    const wv = w || { a: Date.now(), b: Date.now() + 24 * 3600e3 };   // sans « mon vol » : les prochaines 24 h
    let shown = 0;
    for (const n of NOTAM.fir) {
      if (n.la == null || n.lo == null) continue;
      if (n.lower != null && n.lower > maxFl) continue;
      if (!inWin(n, wv)) continue;
      if (alt && ((n.lower != null && n.lower * 100 > alt) || (n.upper != null && n.upper * 100 < alt))) continue;
      shown++;
      const isObst = (n.q || '')[0] === 'O';
      if (isObst && hideObst) continue;
      const tip = `${n.isNew ? '🆕 ' : ''}<b>NOTAM ${esc(n.ref)}</b> · ${fl(n.lower)}–${fl(n.upper)}<br>${fmtT(n.from)} → ${fmtT(n.to)}<br>${esc((n.efr || n.e || '').slice(0, 220))}${(n.efr || n.e || '').length > 220 ? '…' : ''}`;
      const open = () => showList(`NOTAM ${n.ref}`, notamHtml(n, true));
      const act = w ? true : isActive(n);
      if (isObst || !n.r || n.r <= 1) {
        bindPick(L.marker([n.la, n.lo], { icon: divIcon(isObst ? svgObst : `<svg width="16" height="16"><circle cx="8" cy="8" r="6" fill="${notamColor(n.q)}" stroke="#000" stroke-width="1.6"/></svg>`, [16, 16], [8, 8]) })
          .bindTooltip(tip, { className: 'tip', direction: 'top' }), `⚠️ NOTAM ${n.ref}`, open).addTo(layers.notam);
      } else if (n.r <= 30) {
        const col = notamColor(n.q);
        L.circle([n.la, n.lo], { radius: n.r * 1852, color: darken(col, .3), weight: act ? 3 : 1.5, dashArray: act ? null : '6 5', fillColor: col, fillOpacity: act ? .2 : .1 })
          .bindTooltip(tip, { className: 'tip', sticky: true }).on('click', (e) => { if (!pickOff && !window.AWW_PICKING) open(); }).addTo(layers.notam);
      }
    }
    const info = $('#notam-win-info');
    if (info) info.textContent = w ? `${shown} NOTAM localisés actifs entre ${new Date(w.a).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })} et ${new Date(w.b).toLocaleTimeString('fr-FR', { timeStyle: 'short' })}${NOTAM.generated && w.b > Date.parse(NOTAM.generated) + (NOTAM.horizon || 24) * 3600e3 ? ` — attention : la collecte ne couvre que ${NOTAM.horizon || 24} h, vérifier sur SOFIA` : ''}.` : '';
    drawHalos();
  }
  function drawSup() {
    layers.supaip.clearLayers();
    for (const s of SUP) {
      s.places.forEach((p) => {
        bindPick(L.marker([p.la, p.lo], { icon: divIcon(svgSup, [24, 26], [12, 13]), zIndexOffset: 300 })
          .bindTooltip(`<b>SUP AIP ${esc(s.num)}</b> (${esc(p.n)})<br>${esc(s.title)}<br>du ${esc(s.from || '?')} au ${esc(s.to || '?')}`, { className: 'tip', direction: 'top' }),
        `📄 SUP AIP ${s.num} — ${s.title.slice(0, 60)}`, () => openWin(s.url, 1000, 0))
          .addTo(layers.supaip);
      });
    }
  }

  function showList(title, html) {
    openedIcao = null; detail.classList.remove('wide');   // « wide » : tableau de bord (sec-dash.js), remis après
    detailBody.innerHTML = `<h3>${esc(title)}</h3>${html}`;
    bindDocLinks(detailBody);
    detailBody.querySelectorAll('[data-flyto]').forEach((b) => b.addEventListener('click', () => {
      const [la, lo] = b.dataset.flyto.split(',').map(Number); map.flyTo([la, lo], 10, { duration: .6 });
    }));
    detail.hidden = false;
  }
  function showSupList() {
    const inZone = SUP.filter((s) => s.places.length), other = SUP.filter((s) => !s.places.length && !s.outside);
    showList('SUP AIP Métropole', `
      <p class="meta">${SUP.length} SUP AIP en vigueur ou à venir · ${inZone.length} localisés dans la zone (d'après leur titre — vérifier le PDF).</p>
      <h4>Dans la zone (${inZone.length})</h4>${inZone.map((s) => supHtml(s) + `<div class="row">${s.places.map((p) => `<button class="btn small-btn" data-flyto="${p.la},${p.lo}">${esc(p.n)}</button>`).join('')}</div>`).join('')}
      <h4>Non localisés / national (${other.length})</h4>${other.map(supHtml).join('')}
      <p class="meta small-print">Source SIA, collecte du ${SUPGEN ? fmtT(SUPGEN) : '?'} · liste complète : <button class="btn" data-doc="https://www.sia.aviation-civile.gouv.fr/documents/supaip/aip/id/6">site du SIA</button></p>`);
  }
  function showNotamList() {
    const v = map.getBounds();
    const w = flightWin();
    const wv = w || { a: Date.now(), b: Date.now() + 24 * 3600e3 };
    const inView = NOTAM.fir.filter((n) => n.la != null && v.contains([n.la, n.lo]) && inWin(n, wv));
    const noPos = NOTAM.fir.filter((n) => n.la == null);
    const byCat = (a, b) => (a.q || '').localeCompare(b.q || '');
    showList('NOTAM en route — FIR Brest & Bordeaux', `
      <p class="meta">${NOTAM.fir.length} NOTAM (${NOTAM.horizon || 24} h, SFC–FL195) · ${inView.length} dans la vue actuelle${w ? ' et actifs pendant ton vol' : ' et actifs dans les 24 h'} · collecte ${fmtT(NOTAM.generated)}.</p>
      ${inView.sort((a, b) => (b.isNew ? 1 : 0) - (a.isNew ? 1 : 0) || byCat(a, b)).map((n) => notamHtml(n, true) + `<div class="row"><button class="btn small-btn" data-flyto="${n.la},${n.lo}">voir</button></div>`).join('')}
      ${NOTAM.fir.some((n) => n.r > 30) ? `<p class="meta small-print">Les NOTAM de rayon &gt; 30 NM ne sont pas dessinés sur la carte mais figurent dans cette liste.</p>` : ''}
      ${noPos.length ? `<h4>Sans position (${noPos.length})</h4>${noPos.map((n) => notamHtml(n, true)).join('')}` : ''}
      <p class="meta small-print">Données SOFIA-Briefing (SIA/DGAC). Outil d'aide : faire un dossier de vol officiel sur SOFIA.</p>`);
  }

  // NOTAM complets (en route) : couche NOTAM affichée ou préparation de vol
  let notamFullP = null;
  function loadNotamFull() {
    if (!NOTAM.partial) return Promise.resolve(NOTAM);
    return notamFullP || (notamFullP = getLive('notam.json').then((d) => { NOTAM = d; markNewNotams(); drawFavs(); drawNotam(); drawAerodromes(); return d; }).catch((e) => { notamFullP = null; throw e; }));
  }
  // texte des NOTAM d'aérodromes (fiche terrain) quand seul l'index est chargé ; notam.json complet le remplace s'il arrive avant
  let notamAdP = null;
  function loadNotamAd() {
    if (!NOTAM.lite) return Promise.resolve(NOTAM);
    return notamAdP || (notamAdP = getLive('notam_ad.json').then((d) => { if (NOTAM.lite) { NOTAM = d; markNewNotams(); drawFavs(); drawAerodromes(); } return NOTAM; })
      .catch((e) => { notamAdP = null; throw e; }));
  }
  async function loadNotamSup() {
    const st = [];
    try {
      // démarrage : références des NOTAM d'aérodromes (badges, « nouveaux ») + RTBA ; le texte à l'ouverture d'une fiche, le reste à la demande
      NOTAM = await getLive('notam_idx.json').catch(() => getLive('notam_ad.json')).catch(() => getLive('notam.json'));
      if (layerState.notam) loadNotamFull().catch(() => {});
      markNewNotams(); drawFavs();
      drawNotam(); drawAerodromes();
      const nAd = Object.values(NOTAM.ad).reduce((s, l) => s + l.length, 0);
      st.push(`${(NOTAM.partial ? NOTAM.fir_count : NOTAM.fir.length) + nAd} NOTAM${newCount ? ` dont ${newCount} nouveaux depuis ta dernière visite` : ''}`);
    } catch (e) { console.warn('notam', e); st.push('NOTAM indisponibles'); }
    try {
      { const sj = await getLive('supaip.json'); SUP = sj.data || []; SUPGEN = sj.generated || null; }
      drawSup();
      drawAirLayers();
      st.push(`${SUP.length} SUP AIP`);
    } catch (e) { console.warn('sup', e); st.push('SUP AIP indisponibles'); }
    setSiaCredit(NOTAM.generated, SUPGEN);
    const ageH = NOTAM.generated ? (Date.now() - Date.parse(NOTAM.generated)) / 3600e3 : 0;
    $('#status2').textContent = st.join(' · ') + (NOTAM.generated ? ` (collecte il y a ${ageH < 1 ? Math.round(ageH * 60) + ' min' : ageH.toFixed(1).replace('.', ',') + ' h'})` : '') + (ageH > 2 ? ' ⚠️ collecte en retard : vérifier sur SOFIA' : '');
    $('#status2').style.color = ageH > 2 ? 'var(--warn-text)' : '';
    if (openedIcao) showAerodrome(openedIcao, false);
    if (st.some((x) => /indisponibles/.test(x))) throw new Error(st.join(' · '));
  }
  $('#notam-obst').addEventListener('change', drawNotam);
  $('#notam-fl').addEventListener('change', drawNotam);
  ['#notam-from', '#notam-to'].forEach((s) => $(s).addEventListener('change', () => {
    if (s === '#notam-from' && $('#notam-from').value && !$('#notam-to').value) {
      const d = new Date(Date.parse($('#notam-from').value) + 2 * 3600e3);
      $('#notam-to').value = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}T${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
    }
    drawNotam();
  }));
  $('#notam-win-clear').addEventListener('click', () => { $('#notam-from').value = ''; $('#notam-to').value = ''; drawNotam(); });
  $('#btn-notam-list').addEventListener('click', showNotamList);
  $('#btn-sup-list').addEventListener('click', showSupList);

  // ---------- Calques espaces aériens, zones, RTBA du jour, points VFR ----------
  function loadAirLayers() {
    if (!airLoading) airLoading = window.AWW_LOG.task('Espaces aériens et zones', async () => {
      const miss = [];
      const [asp, zones, vfr] = await Promise.all([
        getLive('airspaces.json').catch(() => { miss.push('espaces aériens non chargés'); return { data: [] }; }),
        getLive('zones.json').catch(() => { miss.push('zones P / R / D non chargées'); return { data: [] }; }),
        getLive('vfr_points.json').catch(() => fetch('data/vfr_points.json').then((r) => r.json())).catch(() => ({ data: {} })),
      ]);
      AIR = { asp: asp.data || [], zones: zones.data || [], vfr: vfr.data || {}, vfrDate: vfr.effDate };
      drawAirLayers();
      if (!AIR.asp.length && !AIR.zones.length && !miss.length) throw new Error('fichiers espaces / zones vides');
      // carte incomplète : le journal l'affiche avec « Réessayer » (sinon on croirait qu'il n'y a aucune zone)
      if (miss.length) throw new Error(`${miss.join(' ; ')} : manquent sur la carte, à vérifier`);
    }).catch((e) => { airLoading = null; throw e; });   // échec (réseau) : nouvel essai à la prochaine coche
    return airLoading;
  }
  // créneaux RTBA « 0900-1100 » d'un NOTAM → heures réelles, la veille, le jour et le lendemain de day0 (ms, 0 h UTC), dans la seule validité du NOTAM : un NOTAM de la veille fini à 00:59 n'active rien le lendemain à 9 h
  function rtbaFenetres(slots, from, to, day0) {
    const a = Date.parse(from), z = Date.parse(to), mn = (x) => (+x.slice(0, 2) * 60 + +x.slice(2, 4)) * 6e4, L = [];
    for (const s of slots) for (const k of [-1, 0, 1]) { const d = day0 + k * 864e5, de = mn(s), fin = mn(s.slice(5)), t0 = Math.max(d + de, isNaN(a) ? -Infinity : a), t1 = Math.min(d + fin + (fin <= de ? 864e5 : 0), isNaN(z) ? Infinity : z); if (t0 < t1) L.push({ s, k, t0, t1 }); }
    return L;
  }
  console.assert((() => { const j = Date.UTC(2026, 10, 13), f = (S, a, b) => rtbaFenetres(S, a, b, j).map((x) => x.k + x.s).join(), h = '2026-11-12T09:00:00Z', n = '2026-11-13T00:59:00Z';
    return f(['0900-1100', '1619-0059'], h, n) === '-10900-1100,-11619-0059' && f(['0830-1100'], '2026-11-13T08:30:00Z', '2026-11-13T11:00:00Z') === '00830-1100' && f(['0900-1100'], '2026-11-13T09:15:00Z', undefined) === '00900-1100,10900-1100'; })(), 'rtbaFenetres : créneaux rattachés au bon jour');
  function rtbaToday() {
    const out = {}, now = new Date(), day0 = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
    for (const n of (NOTAM && NOTAM.fir) || []) {
      const t = (n.e || '') + ' ' + (n.efr || '');
      if (!/RTBA/.test(t)) continue;
      const re = /ZONE\s+(R\s?\d+\s?[A-Z]?\d?)\s+([A-Z' .-]+?)\s+((?:\d{4}-\d{4}:ACTIVE\s*)+)/g;
      let m; while ((m = re.exec(t))) { const k = m[1].replace(/\s/g, ''); const V = rtbaFenetres(m[3].match(/\d{4}-\d{4}/g), n.from, n.to, day0).filter((w) => w.k === 0 || (w.k < 0 && w.t1 > +now)).map((w) => w.s); if (V.length) out[k] = [...new Set([...(out[k] || []), ...V])]; }
    }
    return out;
  }
  // Un clic sur un espace ou une zone affiche tout ce qui est empilé à cet endroit (espaces superposés, règles, fréquences)
  const stackOnClick = (e) => { if (pickOff || window.AWW_PICKING) return; L.DomEvent.stop(e); showStack(e.latlng.lat, e.latlng.lng); };
  const atAlt = (lowerS, upperS, alt) => {
    if (!alt) return true;
    const lo = altFt(lowerS), hi = altFt(upperS);
    return (lo == null || lo <= alt) && (hi == null || hi >= alt);
  };
  function drawAirLayers() {
    if (!AIR) return;
    ['asp', 'siv', 'zones', 'rtba', 'vfr'].forEach((k) => layers[k].clearLayers());
    const alt = altSel();
    for (const s of AIR.asp) {
      if (!atAlt(s.lower, s.upper, alt)) continue;
      const siv = s.kind === 'SIV', ctr = s.kind === 'CTR';
      const col = siv ? skinCol('--aww-siv', '#2e9e3e') : ctr ? skinCol('--aww-ctr', '#0d5bd6') : skinCol('--aww-espace', '#2f7fe0');
      L.polygon(s.poly, { color: col, weight: siv ? 1.6 : ctr ? 2.4 : 1.8, dashArray: siv ? '3 5' : ctr ? null : '8 5', fillColor: col, fillOpacity: ctr ? .16 : siv ? .03 : .06, smoothFactor: 1.5 })
        .bindTooltip(`<b>${esc(s.name)}</b> (classe ${esc(s.cls)})<br>${esc(s.lower)} – ${esc(s.upper)}<br>${esc(s.call)} <b>${esc(s.freq)}</b><br><span style="opacity:.7">Clic : espaces superposés ici et règles</span>`, { className: 'tip', sticky: true })
        .on('click', stackOnClick)
        .addTo(siv ? layers.siv : layers.asp);
    }
    const act = rtbaToday();
    for (const z of AIR.zones) {
      if (!atAlt(z.lower, z.upper, alt)) continue;
      const key = z.id.replace(/\s/g, ''), slots = act[key];
      const col = z.type === 'P' ? skinCol('--aww-zone-p', '#e0105a') : z.type === 'D' ? skinCol('--aww-zone-d', '#ff8a00') : skinCol('--aww-zone-r', '#9c27b0');
      const tip = `<b>${esc(z.id)} ${esc(z.name)}</b><br>${esc(z.lower)} – ${esc(z.upper)}${slots ? `<br><b style="color:#ff6b6b">RTBA active aujourd'hui : ${esc(slots.join(', '))} UTC</b>` : ''}<br><span style="opacity:.75">${esc((z.rmk || '').slice(0, 180))}</span><br><span style="opacity:.7">Clic : espaces superposés ici et règles</span>`;
      if (z.rtba && slots) L.polygon(z.poly, { color: skinCol('--aww-rtba-trait', '#c4001a'), weight: 3, fillColor: skinCol('--aww-rtba', '#ff3b30'), fillOpacity: .3 }).bindTooltip(tip, { className: 'tip', sticky: true }).on('click', stackOnClick).addTo(layers.rtba);
      L.polygon(z.poly, { zone: z, smoothFactor: 1.5, color: darken(col, .25), weight: 2, fillColor: col, fillOpacity: z.type === 'P' ? .3 : .14 }).bindTooltip(tip, { className: 'tip', sticky: true }).on('click', stackOnClick).addTo(layers.zones);
    }
    for (const [ad, pts] of Object.entries(AIR.vfr)) {
      for (const p of pts) {
        bindPick(L.marker([p.la, p.lo], { icon: L.divIcon({ className: 'mk', iconSize: [12, 12], iconAnchor: [6, 6], html: `<div style="position:relative"><svg width="12" height="12"><path d="M6 0l6 12H0z" fill="#fff" stroke="#002a40" stroke-width="1.4"/></svg><span class="vfr-label" style="position:absolute;left:13px;top:-2px">${esc(p.id)}</span></div>` }) })
          .bindTooltip(`<b>${ad.slice(2)}-${esc(p.id)}</b> (${ad})<br>${esc(p.desc)}<br><span style="opacity:.7">${p.old ? `Point de l'export SIA du ${esc(p.old)} (absent du tableau de la VAC actuelle)` : `VAC du cycle ${esc(AIR.vfrDate || '')}`} — vérifier sur la VAC</span>`, { className: 'tip', direction: 'top' }),
        `🔺 Point VFR ${ad.slice(2)}-${p.id} (${ad})`, () => showAerodrome(ad))
          .addTo(layers.vfr);
      }
    }
    drawHalos();
  }
  $('#alt-filter').value = store.get('altFilter', '');
  $('#alt-filter').addEventListener('change', (e) => {
    store.set('altFilter', e.target.value);
    if (e.target.value) ['asp', 'zones'].forEach((k) => { const cb = document.querySelector(`input[data-layer="${k}"]`); if (cb && !cb.checked) { cb.checked = true; cb.dispatchEvent(new Event('change')); } });
    drawAirLayers(); drawNotam();
  });


  // ---------- Coupe des espaces aériens (clic sur la carte) + règles de pénétration ----------
  const inPolyM = (p, poly) => {
    let c = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const [ya, xa] = poly[i], [yb, xb] = poly[j];
      if ((ya > p[0]) !== (yb > p[0]) && p[1] < (xb - xa) * (p[0] - ya) / (yb - ya) + xa) c = !c;
    }
    return c;
  };
  const altFt = (s) => {
    if (!s) return null;
    if (/^\s*(SFC|GND)\s*$/i.test(s)) return 0;
    if (/UNL/i.test(s)) return 99999;
    let m = s.match(/FL\s?(\d{2,3})/i); if (m) return +m[1] * 100;
    m = s.match(/(\d{3,5})\s?FT/i); if (m) return +m[1];
    if (/SFC|GND/i.test(s)) return 0;
    return null;
  };
  const isAglS = (s) => /ASFC|AGL/i.test(s || '');
  const CLS_RULES = {
    A: ['VFR interdit (sauf dérogation particulière).'],
    B: ['Clairance obligatoire avant d\'entrer.', 'Contact radio bilatéral permanent.'],
    C: ['Clairance obligatoire avant d\'entrer.', 'Contact radio bilatéral permanent.', 'Transpondeur (mode A+C ou S) obligatoire.', 'Séparation VFR / IFR assurée, information de trafic VFR / VFR.', 'VMC : visibilité 5 km (8 km au-dessus du FL100), 1 500 m horizontalement et 1 000 ft verticalement des nuages.'],
    D: ['Clairance obligatoire avant d\'entrer.', 'Contact radio bilatéral permanent.', 'Transpondeur allumé (mode C ou S) — vérifier sur la VAC / l\'AIP s\'il est exigé.', 'Information de trafic VFR / IFR et VFR / VFR (pas de séparation).', 'VMC : 5 km, 1 500 m horizontalement et 1 000 ft verticalement des nuages ; 250 kt max sous le FL100.'],
    E: ['Pas de clairance pour le VFR.', 'Contact radio non obligatoire (sauf RMZ / TMZ ou mention contraire) mais recommandé.', 'VMC : 5 km (8 km au-dessus du FL100), 1 500 m et 1 000 ft des nuages.'],
    G: ['Pas de clairance.', 'Au-dessus de 3 000 ft AMSL / 1 000 ft ASFC : 5 km, 1 500 m et 1 000 ft des nuages.', 'En dessous : 5 km (1 500 m si ≤ 140 kt), hors nuages et en vue du sol.', 'Auto-information 123.500 hors fréquence publiée.'],
  };
  const KIND_RULES = {
    CTR: 'Zone de contrôle d\'aérodrome : contacter la tour avant la limite, entrer / sortir par les points de report VFR de la VAC.',
    TMA: 'Région de contrôle terminale : contacter l\'approche avant la limite avec une demande de transit (indicatif, type, position, altitude, intentions).',
    CTA: 'Région de contrôle : contacter l\'organisme avant la limite avec une demande de transit.',
    RMZ: 'Zone à utilisation obligatoire de radio : annoncer indicatif, type, position, niveau et intentions avant d\'entrer, puis garder l\'écoute.',
    TMZ: 'Zone à utilisation obligatoire de transpondeur : transpondeur allumé (mode A+C ou S) obligatoire.',
    SIV: 'Secteur d\'information de vol : contact recommandé (information de vol, trafic, alerte), code transpondeur attribué.',
    P: 'Zone interdite : pénétration interdite.',
    R: 'Zone réglementée : pénétration interdite pendant l\'activité sauf autorisation (horaires, conditions et contact dans les remarques / AIP ENR 5.1, SUP AIP, NOTAM).',
    D: 'Zone dangereuse : pénétration non interdite mais à éviter pendant l\'activité ; se renseigner auprès de l\'organisme indiqué.',
    RTBA: 'RTBA (réseau très basse altitude défense) : pénétration interdite pendant l\'activité — consulter l\'AZBA (créneaux de la veille / du jour).',
  };
  function aspColor(v) {
    if (v.rtba) return skinCol('--aww-esp-rtba', '#ff3b30');
    if (v.kind === 'P') return skinCol('--aww-esp-zone-p', '#d81b60');
    if (v.kind === 'R') return skinCol('--aww-esp-zone-r', '#8e24aa');
    if (v.kind === 'D') return skinCol('--aww-esp-zone-d', '#fb8c00');
    if (v.kind === 'SIV') return skinCol('--aww-esp-siv', '#66bb6a');
    if (v.kind === 'RMZ') return skinCol('--aww-esp-rmz', '#00acc1');
    if (v.kind === 'TMZ') return skinCol('--aww-esp-tmz', '#7e57c2');
    return { A: skinCol('--aww-esp-a', '#c62828'), B: skinCol('--aww-esp-b', '#ad1457'), C: skinCol('--aww-esp-c', '#6a1b9a'), D: skinCol('--aww-esp-d', '#1e88e5'), E: skinCol('--aww-esp-e', '#43a047') }[v.cls] || skinCol('--aww-esp-autre', '#64b5f6');
  }
  function aspVolumes() {
    const out = [];
    const act = rtbaToday();
    for (const s of AIR.asp) out.push({ name: s.name, kind: s.kind, cls: s.cls, lowerS: s.lower, upperS: s.upper, freq: s.freq, call: s.call, poly: s.poly });
    for (const z of AIR.zones) {
      const slots = act[z.id.replace(/\s/g, '')];
      out.push({ name: `${z.id} ${z.name}`, kind: z.type, cls: z.type, lowerS: z.lower, upperS: z.upper, rmk: z.rmk, poly: z.poly, rtba: !!z.rtba, slots });
    }
    return out.map((v) => ({ ...v, lo: altFt(v.lowerS), hi: Math.min(altFt(v.upperS) ?? 19500, 66000), loAgl: isAglS(v.lowerS), hiAgl: isAglS(v.upperS), color: aspColor(v) }))
      .filter((v) => v.lo !== null && v.poly && v.poly.length > 2);
  }
  function rulesOf(v) {
    const r = [];
    if (v.rtba) r.push(KIND_RULES.RTBA);
    else if (KIND_RULES[v.kind]) r.push(KIND_RULES[v.kind]);
    if (!['P', 'R', 'D'].includes(v.kind)) {
      const c = (v.cls || '').split('/')[0];
      if (CLS_RULES[c] && !(v.kind === 'SIV' && c === 'G')) r.push(...CLS_RULES[c].map((x) => `Classe ${c} : ${x}`));
      if (v.kind === 'SIV') r.push('Classe G/E selon la tranche : voir la carte OACI.');
    }
    return r;
  }
  function aspCard(v, extra = '') {
    return `<div class="asp-card" style="border-left-color:${v.color}">
      <div class="asp-h"><b>${esc(v.name)}</b> <span class="asp-cls" style="background:${v.color}">${esc(['P', 'R', 'D'].includes(v.kind) ? (v.rtba ? 'RTBA' : 'Zone ' + v.kind) : `${v.kind} · classe ${v.cls}`)}</span></div>
      <div class="asp-lim">⬇ ${esc(v.lowerS)} &nbsp; ⬆ ${esc(v.upperS)}${extra}</div>
      ${v.freq ? `<div class="asp-f">📻 ${esc(v.call || '')} <b>${esc(v.freq)}</b></div>` : ''}
      ${v.slots ? `<div class="asp-f" style="color:#ff6b6b"><b>Active aujourd'hui : ${esc(v.slots.join(', '))} UTC</b></div>` : ''}
      <ul>${rulesOf(v).map((x) => `<li>${esc(x)}</li>`).join('')}</ul>
      ${v.rmk ? `<details><summary>Remarques AIP</summary><p class="meta">${esc(v.rmk)}</p></details>` : ''}
    </div>`;
  }
  async function elevFt(points) {
    try {   // tuiles d'altitude de prepavol.js (sans quota) ; Open-Meteo seulement si elles manquent
      if (!window.AWW_elevations && window.AWW_loadPrep) await window.AWW_loadPrep().catch(() => {});
      const m = window.AWW_elevations ? await window.AWW_elevations(points) : (await (await fetch(`https://api.open-meteo.com/v1/elevation?latitude=${points.map((p) => p[0].toFixed(4)).join(',')}&longitude=${points.map((p) => p[1].toFixed(4)).join(',')}`)).json()).elevation;
      return m.map((x) => Math.max(0, Math.round(x * 3.281)));
    } catch { return points.map(() => 0); }
  }
  // échelle verticale : 0–6 000 ft sur 55 % de la hauteur, puis jusqu'au FL195
  const vScale = (ft, top, bot) => { const f = Math.min(ft, 19500); const k = f <= 6000 ? f / 6000 * .55 : .55 + (f - 6000) / 13500 * .45; return bot - k * (bot - top); };
  const vTicks = [[0, 'SOL'], [1000, '1000'], [2000, '2000'], [3000, '3000'], [4000, '4000'], [5000, '5000'], [6500, 'FL065'], [10000, 'FL100'], [11500, 'FL115'], [14500, 'FL145'], [19500, 'FL195']];
  async function showStack(lat, lon, title) {
    await loadAirLayers();
    const p = [lat, lon];
    const [ter] = await elevFt([p]);
    const vols = aspVolumes().filter((v) => inPolyM(p, v.poly)).map((v) => ({ ...v, a: v.lo + (v.loAgl ? ter : 0), b: v.hi + (v.hiAgl ? ter : 0) }))
      .sort((x, y) => x.a - y.a || y.b - x.b);
    const W = 430, H = 380, top = 10, bot = H - 14, x0 = 52;
    const lanes = [];
    vols.forEach((v) => { let i = lanes.findIndex((e) => e <= v.a); if (i < 0) { i = lanes.length; lanes.push(0); } lanes[i] = v.b; v.lane = i; });
    const nl = Math.max(1, lanes.length), lw = (W - x0 - 6) / nl;
    const rects = vols.map((v) => {
      const y1 = vScale(v.b, top, bot), y2 = vScale(v.a, top, bot), x = x0 + v.lane * lw + 2;
      const lbl = y2 - y1 > 22 ? `<text x="${x + 4}" y="${y1 + 12}" font-size="10" font-weight="700" fill="#fff">${esc(v.name.slice(0, Math.floor(lw / 6.2)))}</text><text x="${x + 4}" y="${y1 + 23}" font-size="9" fill="#dfe">${esc(v.freq || (v.kind === 'P' ? 'INTERDITE' : ''))}</text>` : '';
      return `<g><title>${esc(v.name)} — ${esc(v.lowerS)} / ${esc(v.upperS)}${v.freq ? ' — ' + esc(v.call || '') + ' ' + esc(v.freq) : ''}</title><rect x="${x}" y="${y1}" width="${lw - 4}" height="${Math.max(2, y2 - y1)}" rx="4" fill="${v.color}" fill-opacity=".45" stroke="${v.color}" stroke-width="1.5"/>${lbl}</g>`;
    }).join('');
    const ticks = vTicks.map(([f, t]) => `<line x1="${x0 - 4}" x2="${W}" y1="${vScale(f, top, bot)}" y2="${vScale(f, top, bot)}" stroke="#fff" stroke-opacity=".08"/><text x="2" y="${vScale(f, top, bot) + 3}" font-size="9" fill="#9bd">${t}</text>`).join('');
    const ground = `<rect x="${x0 - 4}" y="${vScale(ter, top, bot)}" width="${W - x0 + 4}" height="${bot - vScale(ter, top, bot) + 14}" fill="${skinCol('--aww-relief', '#8d6e63')}" fill-opacity=".9"/><text x="${W - 4}" y="${bot + 10}" font-size="9" fill="#fff" text-anchor="end">sol ${ter} ft</text>`;
    const svg = `<svg viewBox="0 0 ${W} ${H}" width="100%" class="cut-svg">${ticks}${rects}${ground}</svg>`;
    const below = vols.length ? '' : '<div class="okk">Aucun espace contrôlé ni zone : classe G jusqu\'au FL065 au moins (auto-information 123.500, SIV conseillé).</div>';
    showList(title || `Coupe des espaces — ${lat.toFixed(3)}, ${lon.toFixed(3)}`, `
      <p class="meta">Empilement des espaces au-dessus de ce point, du sol au FL195 (échelle dilatée sous 6 000 ft). Les limites « ASFC » sont ramenées au relief (${ter} ft). Survole un bloc pour le détail.</p>
      ${svg}${below}
      <h4>Règles de pénétration et fréquences</h4>
      ${vols.map((v) => aspCard(v, ` <span class="meta">(${Math.round(v.a)}–${v.b >= 19500 ? 'FL195+' : Math.round(v.b)} ft)</span>`)).join('')}
      <p class="legend small-print">Espaces : fichier OpenAir FFVP (non officiel), zones P/R/D : eAIP ENR 5.1. Vérifier sur la carte OACI en vigueur, l'AIP et les NOTAM / SUP AIP.</p>`);
  }
  async function showSection(a, b) {
    await loadAirLayers();
    const n = 80, pts = [];
    for (let i = 0; i <= n; i++) pts.push([a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n]);
    const totNm = distKm(a[0], a[1], b[0], b[1]) / 1.852;
    const ter = await elevFt(pts);
    const vols = [];
    for (const v of aspVolumes()) {
      if (v.lo > 19000) continue;
      let cur = null;
      pts.forEach((p, i) => {
        const ins = inPolyM(p, v.poly);
        if (ins && !cur) cur = { i0: i, i1: i, tmax: 0 };
        if (ins) { cur.i1 = i; cur.tmax = Math.max(cur.tmax, ter[i]); }
        if ((!ins || i === n) && cur) { vols.push({ ...v, i0: cur.i0, i1: cur.i1, a: v.lo + (v.loAgl ? cur.tmax : 0), b: v.hi + (v.hiAgl ? cur.tmax : 0) }); cur = null; }
      });
    }
    const W = 460, H = 300, top = 8, bot = H - 22, x0 = 46, X = (i) => x0 + i / n * (W - x0 - 6);
    vols.sort((x, y) => (y.b - y.a) - (x.b - x.a));
    const rects = vols.map((v) => {
      const xa = X(Math.max(0, v.i0 - .5)), xb = X(Math.min(n, v.i1 + .5)), y1 = vScale(v.b, top, bot), y2 = vScale(v.a, top, bot);
      const lbl = xb - xa > 46 && y2 - y1 > 14 ? `<text x="${xa + 3}" y="${y1 + 11}" font-size="9" font-weight="700" fill="#fff">${esc(v.name.slice(0, Math.floor((xb - xa) / 5.6)))}</text>` : '';
      return `<g><title>${esc(v.name)} — ${esc(v.lowerS)} / ${esc(v.upperS)}${v.freq ? ' — ' + esc(v.call || '') + ' ' + esc(v.freq) : ''}</title><rect x="${xa}" y="${y1}" width="${Math.max(2, xb - xa)}" height="${Math.max(2, y2 - y1)}" fill="${v.color}" fill-opacity=".3" stroke="${v.color}" stroke-width="1.2"/>${lbl}</g>`;
    }).join('');
    const ticks = vTicks.map(([f, t]) => `<line x1="${x0 - 4}" x2="${W}" y1="${vScale(f, top, bot)}" y2="${vScale(f, top, bot)}" stroke="#fff" stroke-opacity=".08"/><text x="2" y="${vScale(f, top, bot) + 3}" font-size="9" fill="#9bd">${t}</text>`).join('');
    const terPath = `M${X(0)},${bot} ` + ter.map((t, i) => `L${X(i).toFixed(1)},${vScale(t, top, bot).toFixed(1)}`).join(' ') + ` L${X(n)},${bot} Z`;
    const nmTicks = [0, .25, .5, .75, 1].map((k) => `<text x="${X(n * k)}" y="${H - 6}" font-size="9" fill="#9bd" text-anchor="${k === 0 ? 'start' : k === 1 ? 'end' : 'middle'}">${Math.round(totNm * k)} NM</text>`).join('');
    const svg = `<svg viewBox="0 0 ${W} ${H}" width="100%" class="cut-svg">${ticks}${rects}<path d="${terPath}" fill="${skinCol('--aww-relief', '#8d6e63')}" fill-opacity=".9"/>${nmTicks}<text x="${X(0) + 2}" y="${bot - 4}" font-size="10" font-weight="700" fill="#fff">A</text><text x="${X(n) - 10}" y="${bot - 4}" font-size="10" font-weight="700" fill="#fff">B</text></svg>`;
    const uniq = [...new Map(vols.sort((x, y) => x.i0 - y.i0 || x.a - y.a).map((v) => [v.name + v.lowerS, v])).values()];
    showList(`Coupe A → B (${totNm.toFixed(0)} NM)`, `
      <p class="meta">Coupe verticale des espaces aériens et du relief le long du segment, du sol au FL195 (échelle dilatée sous 6 000 ft). Survole un bloc pour le détail. Clique ailleurs sur la carte pour une nouvelle coupe.</p>
      ${svg}
      <h4>Espaces traversés (${uniq.length}) — règles et fréquences</h4>
      ${uniq.map((v) => aspCard(v, ` <span class="meta">· de ${Math.round(v.i0 / n * totNm)} à ${Math.round(v.i1 / n * totNm)} NM</span>`)).join('') || '<div class="okk">Aucun espace contrôlé ni zone : classe G.</div>'}
      <p class="legend small-print">Espaces : fichier OpenAir FFVP (non officiel), zones P/R/D : eAIP ENR 5.1. Vérifier sur la carte OACI en vigueur, l'AIP et les NOTAM / SUP AIP.</p>`);
  }
  const cutLayer = L.layerGroup().addTo(map);
  let cutMode = false, cutA = null;
  const cutBtn = $('#btn-cut'), cutHint = $('#cut-hint');
  function setCut(on) {
    cutMode = on; cutA = null; cutLayer.clearLayers(); pickOff = on;
    cutBtn.classList.toggle('on', on);
    cutHint.hidden = !on;
    map.getContainer().style.cursor = on ? 'crosshair' : '';
    if (on) cutHint.textContent = '1er clic : empilement au-dessus du point · 2e clic : coupe A → B.';
  }
  cutBtn.addEventListener('click', () => setCut(!cutMode));
  map.on('click', (e) => {
    if (!cutMode) return;
    const p = [e.latlng.lat, e.latlng.lng];
    if (!cutA) {
      cutLayer.clearLayers(); cutA = p;
      L.circleMarker(p, { radius: 6, color: '#fff', weight: 2, fillColor: skinCol('--aww-coupe-trait', '#ffd34d'), fillOpacity: 1 }).bindTooltip('A', { permanent: true, direction: 'right', className: 'tip' }).addTo(cutLayer);
      cutHint.textContent = 'Clique le point B pour la coupe A → B (ou Échap).';
      showStack(p[0], p[1]);
    } else {
      L.polyline([cutA, p], { color: skinCol('--aww-coupe-trait', '#ffd34d'), weight: 3, dashArray: '8 6' }).addTo(cutLayer);
      L.circleMarker(p, { radius: 6, color: '#fff', weight: 2, fillColor: skinCol('--aww-coupe-trait', '#ffd34d'), fillOpacity: 1 }).bindTooltip('B', { permanent: true, direction: 'right', className: 'tip' }).addTo(cutLayer);
      showSection(cutA, p); cutA = null;
      cutHint.textContent = 'Nouveau clic : nouvelle coupe. Re-clique sur le bouton pour quitter.';
    }
  });
  map.on('contextmenu', (e) => showStack(e.latlng.lat, e.latlng.lng));
  window.addEventListener('aww-clear', () => { if (cutMode) setCut(false); cutLayer.clearLayers(); hiLayer.clearLayers(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && cutMode) setCut(false); });

  // ---------- API interne pour le module de préparation de vol (flightprep.js) ----------
  // modèles de prévision comparés partout (Mesurer, confiance de la préparation, tableau par branche) : [id Open-Meteo, nom court, nom long]
  const MODELS = [['meteofrance_seamless', 'Météo-France', 'Météo-France (AROME / ARPEGE)'], ['ecmwf_ifs025', 'ECMWF', 'ECMWF (européen)'],
    ['icon_seamless', 'ICON', 'ICON (DWD, allemand)'], ['gfs_seamless', 'GFS', 'GFS (NOAA, américain)']];
  // niveaux de pression et altitude standard approchée (ft) ; levelFor : niveau le plus proche d'une altitude
  const PLEVELS = [[1000, 360], [975, 1050], [950, 1770], [925, 2500], [900, 3240], [850, 4780], [800, 6400], [700, 9880]];
  const levelFor = (ft) => PLEVELS.reduce((b, l) => (Math.abs(l[1] - ft) < Math.abs(b[1] - ft) ? l : b))[0];
  console.assert(levelFor(2500) === 925 && levelFor(4500) === 850 && levelFor(0) === 1000 && MODELS.length === 4, 'levelFor / MODELS');
  window.AWW = {
    bases, setBase, frOutline,   // fonds de carte et contour de la France : le nouveau graphisme ajoute son fond et allège le contour (redesign/relief.js)
    map, L, esc, rankHits, agoMin, openWin, getLive, getJSON, distKm, IS_EXT, fmtT, fl, isActive, notamColor, altFt,
    metars, tafs, metHist, parseMetar, decodeMetar, tafHours, layers, drawAerodromes, aptByIcao, APTS, SOURCES, minimaCheck, xwWorst, airac, MODELS, PLEVELS, levelFor, cmpCells, metarTrend, tafBarHtml, tafHtml, favs, drawFavs, favAlertList, showAerodrome: (i) => showAerodrome(i),
    get camStatus() { return camSt; },
    get vigilance() { return VIG; }, depOf: (la, lo) => (depAt(la, lo) || { properties: {} }).properties.n,
    showStack: (la, lo, t) => showStack(la, lo, t),
    get NOTAM() { return NOTAM; }, notamAsked: (icao) => notamAsked(icao), loadNotamFull, loadNotamAd, rtbaToday, rtbaFenetres, vacOf: (icao) => VACD[icao] || null, pistes: () => loadRunways(), profils: () => loadProfils(), get profilsLus() { return PROFILS; }, pente, facteurPente, penteTxt, profilSvg, loadMetarTaf, get SUP() { return SUP; }, get SUPGEN() { return SUPGEN; }, escaleOf, loadEscaleFull, feeFor, pprText,
    showPanel(title, html) { showList(title, html); },
    detailBody, detail, store, highlight, rexDe, tafToken, rexRecus,
    setPickOff(v) { pickOff = v; },
    get AIR() { return AIR; }, loadAirLayers,
    vigOnRoute(pts, a, b, min = 2) {   // départements traversés en vigilance orange / rouge pendant le vol
      if (!VIG) return [];
      const out = new Map();
      pts.forEach(([la, lo]) => { const f = depAt(la, lo); if (f && !out.has(f.properties.n)) out.set(f.properties.n, vigOf(f.properties.n, a, b).filter((w) => w.lvl >= min)); });
      return [...out].filter(([, w]) => w.length).map(([dep, w]) => ({ dep, w }));
    },
    setNotamWindow(a, b) {
      const f = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}T${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
      $('#notam-from').value = f(a); $('#notam-to').value = f(b); drawNotam(); document.dispatchEvent(new Event('aww-notam'));
    },
  };

  // ---------- Application hors ligne (tablette) : service worker + dernier briefing ----------
  if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
    // copie hors ligne (~2,5 Mo) téléchargée après l'affichage de la carte, pour ne pas ralentir le premier chargement
    addEventListener('load', () => setTimeout(() => navigator.serviceWorker.register('sw.js')
      .then((reg) => setInterval(() => reg.update().catch(() => {}), 30 * 60 * 1000))   // tablette restée ouverte : vérifie toutes les 30 min
      .catch((e) => console.warn('sw', e)), 4000));
    // nouveau sw.js (VERSION changée) qui prend la main : la page tourne encore avec l'ancien code -> proposer de recharger
    const hadCtrl = !!navigator.serviceWorker.controller;   // sinon c'est la toute première installation, rien à proposer
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!hadCtrl || $('#update-bar')) return;
      document.body.insertAdjacentHTML('beforeend', '<div id="update-bar" class="glass">Nouvelle version du site disponible <button id="upd-go">Recharger</button><button class="x" id="upd-x" title="Plus tard">✕</button></div>');
      $('#upd-go').addEventListener('click', () => location.reload());
      $('#upd-x').addEventListener('click', () => $('#update-bar').remove());
    });
  }
  async function showLastBriefing() {
    if (!window.caches) return;
    const c = await caches.open('aww-briefings');
    const keys = await c.keys();
    const metaR = await c.match('meta.json');
    const meta = metaR ? await metaR.json() : {};
    const items = [];
    for (const k of keys) {
      const n = new URL(k.url).pathname.split('/').pop();
      if (n === 'meta.json') continue;
      items.push(n);
    }
    showList('Dernier briefing', items.length ? `<p class="meta">Enregistré le ${esc(meta.date || '?')} — consultable sans réseau.</p>`
      + items.map((n) => `<p><button class="btn" data-lastfile="${esc(n)}">${n.endsWith('.pdf') ? '📄' : '📊'} ${esc(n)}</button></p>`).join('')
      : '<p class="meta">Aucun briefing enregistré.</p>');
    detailBody.querySelectorAll('[data-lastfile]').forEach((b) => b.addEventListener('click', async () => {
      const r = await c.match(b.dataset.lastfile); if (!r) return;
      const url = URL.createObjectURL(await r.blob());
      const a = document.createElement('a'); a.href = url; a.download = b.dataset.lastfile; a.target = '_blank'; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60e3);
    }));
  }
  window.AWW_saveBriefing = async (name, blob) => {
    try {
      if (!window.caches) return;
      const c = await caches.open('aww-briefings');
      if (name.endsWith('.pdf')) { for (const k of await c.keys()) await c.delete(k); }
      await c.put(name, new Response(blob));
      await c.put('meta.json', new Response(JSON.stringify({ date: new Date().toLocaleString('fr-FR') })));
      $('#btn-last').hidden = false;
    } catch (e) { console.warn('cache briefing', e); }
  };
  $('#btn-last').addEventListener('click', showLastBriefing);
  if (window.caches) caches.open('aww-briefings').then((c) => c.keys()).then((k) => { if (k.length) $('#btn-last').hidden = false; }).catch(() => {});

  // ---------- Démarrage (chaque chargement est suivi : indicateur en haut de la carte + journal) ----------
  // cycle AIRAC calculé (cycles de 28 jours depuis le 25/01/2024), le même que scripts/collect.py (airac) ; le SIA fait foi
  function airac(t = Date.now()) {
    const ref = Date.UTC(2024, 0, 25), D = 864e5, n = Math.floor((t - ref) / (28 * D)), iso = (x) => new Date(x).toISOString().slice(0, 10);
    return { debut: iso(ref + n * 28 * D), fin: iso(ref + (n * 28 + 27) * D), suivant: iso(ref + (n + 1) * 28 * D) };
  }
  console.assert(JSON.stringify(airac(Date.parse('2026-12-21T12:00:00Z'))) === '{"debut":"2026-11-26","fin":"2026-12-23","suivant":"2026-12-24"}'
    && airac(Date.parse('2026-12-24T00:00:00Z')).debut === '2026-12-24', 'airac');
  // ---------- état des sources (data/live/status.json écrit par la collecte) : source en échec, suspecte ou trop ancienne
  // seuils : data/quality.json (les mêmes que l'alerte e-mail de scripts/health.py)
  const hAgo = (h) => (h < 48 ? `${Math.round(h)} h` : `${Math.round(h / 24)} jours`);
  function staleSources(st, q, now = Date.now()) {
    const out = [], files = (st && st.files) || {};
    if (st && st.run && (now - Date.parse(st.run)) / 36e5 > 2) out.push(`collecte arrêtée depuis ${hAgo((now - Date.parse(st.run)) / 36e5)}`);
    for (const [name, { h: lim, nom: lbl }] of Object.entries((q && q.fichiers) || {})) {
      const f = files[name]; if (!f) continue;
      const age = f.last_ok ? (now - Date.parse(f.last_ok)) / 36e5 : Infinity;
      if (age > lim) out.push(`${lbl} : ${f.last_ok ? `dernière collecte réussie il y a ${hAgo(age)}` : 'jamais collecté'}${f.state && !/^(ok|repris)/.test(f.state) ? `, dernier essai : ${f.state}` : ''}`);
      else if (/^suspect/.test(f.state || '')) out.push(`${lbl} : ${f.state}`);
    }
    return out;
  }
  console.assert((() => { const now = Date.parse('2026-11-26T12:00:00Z'), q = { fichiers: { 'metar.json': { nom: 'METAR', h: 3, principal: true }, 'taf.json': { nom: 'TAF', h: 8 } } };
    const r = staleSources({ run: '2026-11-26T11:45:00Z', files: { 'metar.json': { state: 'échec', last_ok: '2026-11-26T06:00:00Z' }, 'taf.json': { state: 'ok', last_ok: '2026-11-26T11:45:00Z' } } }, q, now);
    return r.length === 1 && /METAR : dernière collecte réussie il y a 6 h, dernier essai : échec/.test(r[0]); })(), 'staleSources');
  async function loadSourceStatus() {
    const [st, q] = await Promise.all([getLive('status.json'), getJSON('data/quality.json', 'default')]);
    const main = Object.values(q.fichiers).filter((x) => x.principal).map((x) => x.nom + ' :');
    const bad = staleSources(st, q), key = bad.filter((x) => main.some((p) => x.startsWith(p)));
    bad.filter((x) => !key.includes(x)).forEach((x) => console.warn('donnée ancienne (secondaire) :', x));   // visible dans le journal seulement
    if (key.length) throw new Error(`météo ou NOTAM anciens, à vérifier sur les sites officiels — ${key.join(' ; ')}`);
  }
  const T = window.AWW_LOG.task;
  drawAerodromes();
  console.assert((() => { const a = APTS[0], s1 = aptSig(a); return s1 === aptSig(a) && /^[01]\|/.test(s1) && s1.includes(a.icao); })(), 'aptSig stable et contient l\'OACI');
  T('METAR / TAF', loadMetarTaf);
  T('NOTAM / SUP AIP', loadNotamSup); T('Sources de données', loadSourceStatus);
  T('Balises vent', loadPiouPiou);
  // fichiers lourds (VAC 700 ko) chargés une fois la carte affichée
  const idle = window.requestIdleCallback || ((f) => setTimeout(f, 1500));
  idle(() => { T('Fiches escale (VAC)', loadEscale); loadCamStatus(); T('Vigilance', loadVig); T('Sources de données', loadSourceStatus); });
  setInterval(() => T('METAR / TAF', loadMetarTaf), 5 * 60 * 1000);
  setInterval(() => { T('Balises vent', loadPiouPiou); T('NOTAM / SUP AIP', loadNotamSup); if (map.hasLayer(layers.radar)) loadRadar(); }, REFRESH_MS);
  $('#btn-log').addEventListener('click', () => {
    showList('Signaler un problème', `<p>Le <b>journal</b> est un petit fichier texte qui liste ce qui a chargé ou échoué sur cet appareil. Il aide à trouver la panne.</p>
      <p><b>Le plus simple :</b> copie le rapport (version, navigateur, erreurs) et colle-le dans ton message avec deux mots sur ce que tu faisais.</p>
      <div class="row"><button class="btn primary" id="rep-copy">Copier le rapport</button><button class="btn" id="rep-log">Télécharger le journal complet</button>${CFG.contact ? '<button class="btn" id="rep-mail">Écrire un e-mail</button>' : ''}</div>
      <p class="meta">${esc(window.AWW_LOG.omText())}</p>
      <p class="meta">${CFG.contact ? 'L\'e-mail contient déjà les dernières erreurs. Décris ce que tu faisais et, si possible, joins le journal.' : 'Envoie ce fichier, avec deux mots sur ce que tu faisais, à la personne qui t\'a partagé le site.'}</p>`);
    $('#rep-log').addEventListener('click', () => window.AWW_LOG.download());
    $('#rep-copy').addEventListener('click', (e) => window.AWW_LOG.copyReport(e.currentTarget));
    if (CFG.contact) $('#rep-mail').addEventListener('click', () => {
      const L = window.AWW_LOG, errs = L.lines.filter((l) => /\[(ERREUR|error|warn|http|réseau|lent)/.test(l)).slice(-12).join('\n');
      mailTo('Problème', `Ce que je faisais / ce qui ne marche pas :\n\n\n---\nNavigateur : ${navigator.userAgent}\nÉcran : ${innerWidth}×${innerHeight}\n${errs || 'aucune erreur notée'}`.slice(0, 1800));
    });
  });
  $('#btn-zip').addEventListener('click', () => {
    showList('Télécharger le site', `<p>Archive complète du site (carte, préparation de vol, données du moment) :</p>
      <p><a class="btn primary" href="${IS_EXT ? CFG.liveUrl : ''}site.zip" download>⬇️ Télécharger le zip</a></p>
      <h4>Utiliser la copie téléchargée</h4>
      <ol class="meta"><li>Décompresser le zip.</li><li>Chrome / Edge / Brave : <code>chrome://extensions</code> → activer le <b>Mode développeur</b> → <b>Charger l'extension non empaquetée</b> → choisir le dossier.</li>
      <li>L'extension lit les NOTAM / SUP AIP à jour sur le site et les METAR en direct.</li></ol>
      <p class="meta">Ouvrir directement <code>map.html</code> depuis le disque ne suffit pas : le navigateur bloque la lecture des fichiers de données. Sur tablette, utiliser plutôt « Ajouter à l'écran d'accueil » (fonctionne hors ligne).</p>`);
  });
})();
