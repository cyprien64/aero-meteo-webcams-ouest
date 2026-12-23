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
