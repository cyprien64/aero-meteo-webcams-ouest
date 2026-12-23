/* Fond « océan doux » (refonte #80) : chargé par theme.js seulement en graphisme redesign (?skin=redesign).
   Couche calculée dans le navigateur depuis les tuiles d'altitude Terrarium (redesign/relief-worker.js, en tâche de fond),
   jour ou nuit selon le thème, noms de villes du site (data/landmarks.json). Ajoutée aux fonds de map.js sous la clé « relief ». */
(function () {
  const TERRARIUM = 'https://elevation-tiles-prod.s3.amazonaws.com/terrarium/{z}/{x}/{y}.png';
  const ATTR = 'Relief : tuiles Terrarium (<a href="https://github.com/tilezen/joerd/blob/master/docs/attribution.md" target="_blank" rel="noopener">SRTM, GMTED, ETOPO1…</a>) · villes INSEE';
  const night = () => document.documentElement.dataset.theme !== 'light';
  // lu par tests/browser_test.mjs (mesure WebKit en CI) : ms = calcul seul (couleur + ombrage), wait = attente totale (téléchargement compris)
  const stats = window.AWW_reliefStats = { asked: 0, tiles: 0, ms: 0, wait: 0, worker: false, errors: 0 };

  // images calculées gardées en mémoire (retour sur une zone, bascule jour / nuit) : les plus anciennes sortent au-delà de 300
  const cache = new Map(), MAX = 300;
  const keep = (k, v) => { cache.delete(k); cache.set(k, v); if (cache.size > MAX) cache.delete(cache.keys().next().value); return v; };

  // tâche de fond ; repli sur le fil principal si le Worker ou OffscreenCanvas manque (même calcul : AWW_reliefPaint, chargé par la page)
  let worker = null, seq = 0;
  const waiting = new Map();
  try {
    if (typeof OffscreenCanvas !== 'undefined') {
      worker = new Worker('redesign/relief-worker.js');
      worker.onmessage = (e) => { const f = waiting.get(e.data.id); waiting.delete(e.data.id); if (f) f(e.data); };
      worker.onerror = () => { worker = null; waiting.forEach((f) => f({ err: 'worker' })); waiting.clear(); };
    }
  } catch (e) { worker = null; }
  // la page télécharge (cache HTTP du navigateur, mêmes règles réseau que le reste du site), la tâche de fond calcule
  const viaWorker = (url, z, y, nt) => fetch(url).then((r) => { if (!r.ok) throw new Error('tuile d\'altitude ' + r.status); return r.blob(); }).then(createImageBitmap)
    .then((src) => new Promise((res, rej) => {
      const id = ++seq; waiting.set(id, (d) => { if (!d.bmp) return rej(new Error(d.err)); stats.ms += d.ms || 0; res(d.bmp); });
      worker.postMessage({ id, src, z, y, night: nt }, [src]);
    }));
  // repli : le calcul (redesign/relief-worker.js) chargé dans la page à la première tuile seulement
  let paintP = null;
  const paintFn = () => paintP || (paintP = window.AWW_reliefPaint ? Promise.resolve() : new Promise((ok, ko) => {
    const s = document.createElement('script'); s.src = 'redesign/relief-worker.js'; s.onload = ok; s.onerror = () => { paintP = null; ko(new Error('calcul du relief indisponible')); }; document.head.append(s);
  }));
  const viaPage = (url, z, y, nt) => paintFn().then(() => new Promise((res, rej) => {
    const im = new Image(); im.crossOrigin = 'anonymous';
    im.onerror = () => rej(new Error('tuile d\'altitude indisponible'));
    im.onload = () => {
      const c = document.createElement('canvas'); c.width = im.naturalWidth; c.height = im.naturalHeight; const g = c.getContext('2d');
      const t0 = performance.now(); g.drawImage(im, 0, 0); const d = g.getImageData(0, 0, c.width, c.height);
      window.AWW_reliefPaint(d.data, c.width, c.height, z, y, nt); g.putImageData(d, 0, 0); stats.ms += performance.now() - t0; res(c);
    };
    im.src = url;
  }));
  function tile(z, x, y, nt) {
    const n = 2 ** z, xx = ((x % n) + n) % n, k = `${nt ? 'n' : 'j'}/${z}/${xx}/${y}`;
    if (cache.has(k)) return Promise.resolve(keep(k, cache.get(k)));
    stats.asked++;
    const url = TERRARIUM.replace('{z}', z).replace('{x}', xx).replace('{y}', y), t0 = performance.now();
    const run = worker ? viaWorker(url, z, y, nt).catch(() => viaPage(url, z, y, nt)) : viaPage(url, z, y, nt);
    return run.then((img) => { stats.tiles++; stats.wait += performance.now() - t0; stats.worker = !!worker; return keep(k, img); }, (e) => { stats.errors++; throw e; });
  }

  // contour de la France sans la côte (la couleur de la mer la montre déjà) : frontières terrestres seulement,
  // de la frontière belge à Menton par l'est, et les Pyrénées de Cerbère à Hendaye. ring : [[lat, lon], …] (data/france.js)
  function landBorders(ring) {
    const near = (p) => ring.reduce((b, q, i) => { const d = (q[0] - p[0]) ** 2 + (q[1] - p[1]) ** 2; return d < b.d ? { i, d } : b; }, { i: 0, d: Infinity }).i;
    const chain = (a, b, pick) => {
      const i = near(a), j = near(b), n = ring.length, fw = [], bw = [];
      for (let k = i; ; k = (k + 1) % n) { fw.push(ring[k]); if (k === j) break; }
      for (let k = i; ; k = (k - 1 + n) % n) { bw.push(ring[k]); if (k === j) break; }
      return pick(fw, bw);
    };
    const meanLon = (c) => c.reduce((s, p) => s + p[1], 0) / c.length, maxLat = (c) => Math.max(...c.map((p) => p[0]));
    return [chain([51.09, 2.55], [43.78, 7.53], (f, b) => (meanLon(f) > meanLon(b) ? f : b)),   // Bray-Dunes → Menton : la moitié la plus à l'est
      chain([42.43, 3.17], [43.37, -1.79], (f, b) => (maxLat(f) < maxLat(b) ? f : b))];        // Cerbère → Hendaye : la moitié qui reste au sud
  }
  window.AWW_landBorders = landBorders;   // vérifié sur le vrai contour par tests/browser_test.mjs
  // limites de région sans la côte : seulement les segments communs à deux régions (data/basemap.js, k = reg ; [lon, lat])
  function regionBorders(feats) {
    const seen = new Map(), key = (a, b) => { const s = a.join() + '|' + b.join(), t = b.join() + '|' + a.join(); return s < t ? s : t; };
    feats.forEach((f) => (f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates).forEach((poly) => poly.forEach((r) => {
      for (let i = 1; i < r.length; i++) { const k = key(r[i - 1], r[i]); seen.set(k, (seen.get(k) || 0) + 1); }
    })));
    return [...seen].filter(([, n]) => n > 1).map(([k]) => k.split('|').map((p) => p.split(',').map(Number).reverse()));
  }
  console.assert(JSON.stringify(regionBorders([{ geometry: { type: 'Polygon', coordinates: [[[0, 0], [1, 0], [1, 1], [0, 0]]] } }, { geometry: { type: 'Polygon', coordinates: [[[1, 0], [2, 0], [1, 1], [1, 0]]] } }]))
    === '[[[0,1],[1,1]]]', 'regionBorders : seul le segment commun reste');
  function lightOutline(A) {
    const L = A.L, fr = A.frOutline; if (!fr) return;
    const regs = (window.BASEMAP && window.BASEMAP.features || []).filter((f) => f.properties.k === 'reg');
    fr.clearLayers();
    const opt = { pane: 'outlinePane', interactive: false, smoothFactor: 2, fill: false };
    const land = window.FRANCE && window.FRANCE[0] ? L.polyline(landBorders(window.FRANCE[0]), { ...opt, weight: 1.2, opacity: .45 }).addTo(fr) : null;
    const reg = L.polyline(regionBorders(regs), { ...opt, weight: .8, opacity: .3, dashArray: '4 4' }).addTo(fr);
    // couleur des noms de lieux du fond (charte §10) ; après le style de map.js, qui repasse au changement de thème
    const style = () => { const c = night() ? '#AFB6D0' : '#4A4A44'; if (land) land.setStyle({ color: c }); reg.setStyle({ color: c }); };
    style(); document.addEventListener('aww-theme', style);
  }

  function install() {
    const A = window.AWW; if (!A || !A.bases || !A.setBase) return false;
    const L = A.L;
    const Relief = L.GridLayer.extend({
      createTile(c, done) {
        const cv = document.createElement('canvas'); cv.width = cv.height = 256;
        tile(c.z, c.x, c.y, night()).then((img) => { cv.getContext('2d').drawImage(img, 0, 0, 256, 256); done(null, cv); }, (e) => done(e, cv));
        return cv;
      },
    });
    const tiles = new Relief({ maxNativeZoom: 15, attribution: ATTR, className: 'relief-doux' });

    // noms de villes : une trentaine au plus à l'écran, les plus peuplées d'abord, jamais deux à moins de 70 px
    let towns = null;
    const MINPOP = [[7, 100000], [8, 40000], [9, 15000], [10, 6000], [11, 2500], [99, 800]];
    const labels = L.layerGroup();
    const draw = () => {
      labels.clearLayers(); if (!towns) return;
      const z = A.map.getZoom(), b = A.map.getBounds().pad(0.05), min = MINPOP.find((m) => z <= m[0])[1], placed = [];
      for (const [nm, la, lo, pop] of towns) {
        if (placed.length >= 30) break;
        if (pop < min || !b.contains([la, lo])) continue;
        const p = A.map.latLngToContainerPoint([la, lo]);
        if (placed.some((q) => Math.abs(q.x - p.x) < 70 && Math.abs(q.y - p.y) < 22)) continue;
        placed.push(p);
        labels.addLayer(L.marker([la, lo], { interactive: false, keyboard: false, pane: 'relief-noms',
          icon: L.divIcon({ className: 'relief-ville' + (pop >= 100000 ? ' grande' : ''), html: `<span>${A.esc(nm)}</span>`, iconSize: null }) }));
      }
    };
    const Names = L.Layer.extend({
      onAdd(map) {
        if (!map.getPane('relief-noms')) map.createPane('relief-noms');
        labels.addTo(map); map.on('moveend zoomend', draw);
        if (towns) draw(); else fetch('data/landmarks.json').then((r) => r.json()).then((d) => { towns = (d.towns || []).slice().sort((a, b) => b[3] - a[3]); draw(); }).catch(() => { towns = []; });
      },
      onRemove(map) { map.off('moveend zoomend', draw); map.removeLayer(labels); },
    });
    A.bases.relief = L.layerGroup([tiles, new Names()]);
    lightOutline(A);
    // jour / nuit : nouvelle palette au changement de thème (images déjà calculées gardées en mémoire)
    document.addEventListener('aww-theme', () => tiles.redraw());

    const sel = document.getElementById('basemap');
    if (sel && !sel.querySelector('option[value=relief]')) {
      const o = document.createElement('option'); o.value = 'relief'; o.textContent = 'Relief doux (calculé)'; sel.prepend(o);
    }
    // fond par défaut du nouveau graphisme ; un fond choisi par le visiteur est gardé. Non enregistré : l'ancien graphisme retrouve son fond.
    let saved = null; try { saved = JSON.parse(localStorage.getItem('aww.base')); } catch (e) { /* stockage bloqué */ }
    if (!saved || saved === 'schema' || saved === 'relief') A.setBase('relief', saved !== 'relief');
    return true;
  }
  let tries = 0;
  const start = () => { if (document.getElementById('map') && !install() && ++tries < 100) setTimeout(start, 200); };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
