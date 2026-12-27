/* Fond « océan doux » (refonte #80) : chargé par theme.js seulement en graphisme redesign (?skin=redesign).
   Couche calculée dans le navigateur depuis les tuiles d'altitude Terrarium (redesign/relief-worker.js, en tâche de fond),
   jour ou nuit selon le thème, noms de villes du site (data/landmarks.json). Ajoutée aux fonds de map.js sous la clé « relief ». */
(function () {
  const TERRARIUM = 'https://elevation-tiles-prod.s3.amazonaws.com/terrarium/{z}/{x}/{y}.png';
  const ATTR = 'Relief : tuiles Terrarium (<a href="https://github.com/tilezen/joerd/blob/master/docs/attribution.md" target="_blank" rel="noopener">SRTM, GMTED, ETOPO1, EU-DEM (Copernicus, Union européenne)…</a>) · villes INSEE';
  const night = () => document.documentElement.dataset.theme !== 'light';
  // lu par tests/browser_test.mjs (mesure WebKit en CI) : ms = calcul seul (couleur + ombrage), wait = attente totale (téléchargement compris)
  const stats = window.AWW_reliefStats = { asked: 0, tiles: 0, ms: 0, wait: 0, worker: false, errors: 0 };

  // images calculées gardées en mémoire (retour sur une zone) : les plus anciennes sortent au-delà de MAX ; 256 Ko par image,
  // donc ≈ 15 Mo sur téléphone (Safari recharge la page sous forte pression mémoire), ≈ 50 Mo ailleurs. Le thème non affiché est vidé.
  const cache = new Map(), MAX = matchMedia('(max-width: 700px)').matches ? 60 : 200;
  const keep = (k, v) => { cache.delete(k); cache.set(k, v); if (cache.size > MAX) cache.delete(cache.keys().next().value); return v; };

  // tâche de fond ; repli sur le fil principal si le Worker ou OffscreenCanvas manque (même calcul : AWW_reliefPaint, chargé par la page)
  let worker = null, seq = 0, landSent = false;
  const waiting = new Map();
  try {
    if (typeof OffscreenCanvas !== 'undefined') {
      worker = new Worker('redesign/relief-worker.js');
      worker.onmessage = (e) => { const f = waiting.get(e.data.id); waiting.delete(e.data.id); if (f) f(e.data); };
      worker.onerror = () => { worker = null; waiting.forEach((f) => f({ err: 'worker' })); waiting.clear(); };
    }
  } catch (e) { worker = null; }
  // la page télécharge (cache HTTP du navigateur, mêmes règles réseau que le reste du site), la tâche de fond calcule
  const viaWorker = (url, z, x, y, nt) => fetch(url).then((r) => { if (!r.ok) throw new Error('tuile d\'altitude ' + r.status); return r.blob(); }).then(createImageBitmap)
    .then((src) => new Promise((res, rej) => {
      const id = ++seq; waiting.set(id, (d) => { if (!d.bmp) return rej(new Error(d.err)); stats.ms += d.ms || 0; res(d.bmp); });
      if (!landSent && window.FRANCE) { worker.postMessage({ rings: window.FRANCE }); landSent = true; }   // trait de côte : terres basses peintes en terre
      worker.postMessage({ id, src, z, x, y, night: nt }, [src]);
    }));
  // repli : le calcul (redesign/relief-worker.js) chargé dans la page à la première tuile seulement
  let paintP = null;
  const paintFn = () => paintP || (paintP = window.AWW_reliefPaint ? Promise.resolve() : new Promise((ok, ko) => {
    const s = document.createElement('script'); s.src = 'redesign/relief-worker.js'; s.onload = ok; s.onerror = () => { paintP = null; ko(new Error('calcul du relief indisponible')); }; document.head.append(s);
  }));
  const viaPage = (url, z, x, y, nt) => paintFn().then(() => new Promise((res, rej) => {
    const im = new Image(); im.crossOrigin = 'anonymous';
    im.onerror = () => rej(new Error('tuile d\'altitude indisponible'));
    im.onload = () => {
      const c = document.createElement('canvas'); c.width = im.naturalWidth; c.height = im.naturalHeight; const g = c.getContext('2d');
      const t0 = performance.now(); g.drawImage(im, 0, 0); const d = g.getImageData(0, 0, c.width, c.height);
      window.AWW_reliefLand(window.FRANCE); window.AWW_reliefPaint(d.data, c.width, c.height, z, y, nt, x); g.putImageData(d, 0, 0); stats.ms += performance.now() - t0; res(c);
    };
    im.src = url;
  }));
  function tile(z, x, y, nt) {
    const n = 2 ** z, xx = ((x % n) + n) % n, k = `${nt ? 'n' : 'j'}/${z}/${xx}/${y}`;
    if (cache.has(k)) return Promise.resolve(keep(k, cache.get(k)));
    stats.asked++;
    const url = TERRARIUM.replace('{z}', z).replace('{x}', xx).replace('{y}', y), t0 = performance.now();
    const run = worker ? viaWorker(url, z, xx, y, nt).catch(() => viaPage(url, z, xx, y, nt)) : viaPage(url, z, xx, y, nt);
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
    const land = window.FRANCE && window.FRANCE[0] ? L.polyline(landBorders(window.FRANCE[0]), { ...opt, weight: 1.2 }).addTo(fr) : null;
    const reg = L.polyline(regionBorders(regs), { ...opt, weight: .8, dashArray: '4 4' }).addTo(fr);
    // bleu gris du Graphisme (23/12), jamais turquoise ; frontière un peu plus lisible que les limites de région. Après le style de map.js, qui repasse au changement de thème
    const style = () => { const n = night(), c = n ? '#7F92C0' : '#6F8FB8', o = n ? .7 : .8; if (land) land.setStyle({ color: c, opacity: o }); reg.setStyle({ color: c, opacity: o * .5 }); };
    style(); document.addEventListener('aww-theme', style);
  }

  // tuile (z, x, y) → [sud, ouest, nord, est] ; touche-t-elle la France (à 0,05° près, le contour est simplifié) ?
  const tuileBords = (z, x, y) => { const n = 2 ** z, la = (k) => Math.atan(Math.sinh(Math.PI * (1 - 2 * k / n))) * 180 / Math.PI, lo = (k) => k / n * 360 - 180; return [la(y + 1), lo(x), la(y), lo(x + 1)]; };
  const enFrance = (rings, [s, o, n, e]) => rings.some((R) => {
    let c = false; const y = (s + n) / 2, x = (o + e) / 2;
    for (let i = 0, j = R.length - 1; i < R.length; j = i++) {
      if (R[i][0] > s - .05 && R[i][0] < n + .05 && R[i][1] > o - .05 && R[i][1] < e + .05) return true;
      if ((R[i][0] > y) !== (R[j][0] > y) && x < (R[j][1] - R[i][1]) * (y - R[i][0]) / (R[j][0] - R[i][0]) + R[i][1]) c = !c;
    }
    return c;
  });
  console.assert(enFrance([[[42, 0], [42, 5], [47, 5], [47, 0]]], [44, 2, 44.1, 2.1]) && !enFrance([[[42, 0], [42, 5], [47, 5], [47, 0]]], [40, 2, 40.1, 2.1]) && enFrance([[[42, 0], [42, 5], [47, 5], [47, 0]]], [41.9, -.1, 42.1, .1]), 'enFrance : dedans, dehors, à cheval');

  // noms : largeur estimée (≈ 7 px par lettre en 12 px, 8 px en 14 px), deux noms se touchent s'ils sont à moins de leur demi-largeur cumulée + 8 px
  const labelW = (nm, big) => nm.length * (big ? 8 : 7) + 12;
  const overlap = (q, p) => Math.abs(q.x - p.x) < (q.w + p.w) / 2 + 8 && Math.abs(q.y - p.y) < 22;
  console.assert(overlap({ x: 0, y: 0, w: labelW('Bordeaux', true) }, { x: 80, y: 6, w: labelW('Artigues-près-Bordeaux') })
    && !overlap({ x: 0, y: 0, w: labelW('Pau', true) }, { x: 70, y: 0, w: labelW('Lescar') }) && !overlap({ x: 0, y: 0, w: 60 }, { x: 0, y: 30, w: 60 }),
  'noms de villes : un nom long près de Bordeaux est écarté, deux noms courts à 70 px restent');
  function install() {
    const A = window.AWW; if (!A || !A.bases || !A.setBase) return false;
    const L = A.L;
    const Relief = L.GridLayer.extend({
      createTile(c, done) {
        const cv = document.createElement('canvas'); cv.width = cv.height = 256;
        tile(c.z, c.x, c.y, this.options.nuit || night()).then((img) => { cv.getContext('2d').drawImage(img, 0, 0, 256, 256); done(null, cv); }, (e) => done(e, cv));
        return cv;
      },
    });
    const tiles = new Relief({ maxNativeZoom: 15, attribution: ATTR, className: 'relief-doux' });

    // noms de villes : une trentaine au plus à l'écran, les plus peuplées d'abord, jamais deux qui se touchent (largeur estimée selon la longueur du nom)
    let towns = null;
    const MINPOP = [[7, 100000], [8, 40000], [9, 15000], [10, 6000], [11, 2500], [99, 800]];
    const labels = L.layerGroup();
    const draw = () => {
      labels.clearLayers(); if (!towns) return;
      const z = A.map.getZoom(), b = A.map.getBounds().pad(0.05), min = MINPOP.find((m) => z <= m[0])[1], placed = [];
      for (const [nm, la, lo, pop] of towns) {
        if (placed.length >= 30) break;
        if (pop < min || !b.contains([la, lo])) continue;
        // marqueurs et étiquettes de terrains (redesign/shell.js) : le nom passe juste dessous, sinon juste dessus, sinon il n'est pas écrit
        const c = A.map.latLngToContainerPoint([la, lo]), w = labelW(nm, pop >= 100000);
        const p = [0, 24, -24, 42].map((dy) => ({ x: c.x, y: c.y + dy, w })).find((q) => !placed.some((o) => overlap(o, q)) && !(window.AWW_occupe || []).some((r) => r.x < q.x + w / 2 && r.x + r.w > q.x - w / 2 && r.y < q.y + 9 && r.y + r.h > q.y - 9));
        if (!p) continue;
        placed.push(p);
        labels.addLayer(L.marker(A.map.containerPointToLatLng([p.x, p.y]), { interactive: false, keyboard: false, pane: 'relief-noms',
          icon: L.divIcon({ className: 'relief-ville' + (pop >= 100000 ? ' grande' : ''), html: `<span>${A.esc(nm)}</span>`, iconSize: null }) }));
      }
    };
    const bouge = () => { if (!window.AWW_occupe) draw(); };   // marqueurs placés par shell.js : on attend leur nouvelle place (« aww-marqueurs »)
    // repli : après 6 tuiles d'altitude en échec de suite (hors ligne, service en panne), retour au fond schéma, sans l'enregistrer
    let fails = 0;
    tiles.on('add tileload', () => { fails = 0; });
    tiles.on('tileerror', () => {
      if (++fails !== 6 || !A.map.hasLayer(tiles)) return;
      console.warn('fond « océan doux » : tuiles d\'altitude indisponibles, retour au fond schéma');
      A.setBase('schema', true);
      const o = document.querySelector('#basemap option[value=relief]'); if (o) o.textContent = 'Relief doux (indisponible, réessayer)';
    });
    // 180 Ko : lus quand la page a fini de charger, pour ne pas retarder la carte
    const depart = document.readyState === 'complete' ? Promise.resolve() : new Promise((ok) => { addEventListener('load', () => setTimeout(ok, 1500), { once: true }); });
    const Names = L.Layer.extend({
      onAdd(map) {
        if (!map.getPane('relief-noms')) map.createPane('relief-noms');
        labels.addTo(map); map.on('moveend zoomend', bouge); document.addEventListener('aww-marqueurs', draw);
        if (towns) draw(); else depart.then(() => fetch('data/landmarks.json').then((r) => r.json()).then((d) => { towns = (d.towns || []).slice().sort((a, b) => b[3] - a[3]); draw(); })).catch(() => { towns = []; });
      },
      onRemove(map) { map.off('moveend zoomend', bouge); document.removeEventListener('aww-marqueurs', draw); map.removeLayer(labels); },
    });
    A.bases.relief = L.layerGroup([tiles, new Names()]);
    // carte sombre (#130) : le Plan IGN est presque vide hors de France ; ses tuiles étrangères laissent voir le relief de nuit
    { const ign = A.bases.carto, valide = ign._isValidTile, F = window.FRANCE || [];
      ign._isValidTile = (c) => valide.call(ign, c) && (!F.length || enFrance(F, tuileBords(c.z, c.x, c.y)));
      const porte = A.map.hasLayer(ign); A.bases.carto = L.layerGroup([new Relief({ maxNativeZoom: 15, attribution: ATTR, nuit: true }), ign]); if (porte) A.setBase('carto', true); }
    lightOutline(A);
    // jour / nuit : nouvelle palette au changement de thème (images déjà calculées gardées en mémoire)
    document.addEventListener('aww-theme', () => { const t = night() ? 'n' : 'j'; for (const k of [...cache.keys()]) if (k[0] !== t) cache.delete(k); tiles.redraw(); });

    const sel = document.getElementById('basemap');
    if (sel && !sel.querySelector('option[value=relief]')) {
      const o = document.createElement('option'); o.value = 'relief'; o.textContent = 'Relief doux (calculé)'; sel.prepend(o);
    }
    // fond par défaut du nouveau graphisme ; un fond choisi par le visiteur est gardé. Non enregistré : l'ancien graphisme retrouve son fond.
    let saved = null; try { saved = JSON.parse(localStorage.getItem('aww.base')); } catch (e) { /* stockage bloqué */ }
    if ((!saved || saved === 'schema' || saved === 'relief') && navigator.onLine !== false) A.setBase('relief', saved !== 'relief');
    return true;
  }
  let tries = 0;
  const start = () => { if (document.getElementById('map') && !install() && ++tries < 100) setTimeout(start, 200); };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
