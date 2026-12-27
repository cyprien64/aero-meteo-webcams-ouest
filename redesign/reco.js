/* « Reconnaître le terrain » : vue locale calculée depuis les tuiles d'altitude Terrarium. */
(function () {
  const URL_TILE = 'https://elevation-tiles-prod.s3.amazonaws.com/terrarium/{z}/{x}/{y}.png';
  const NM = 1852, GRID = 65, MAX_TILES = 16, cache = new Map();
  const rad = (v) => v * Math.PI / 180;
  const terrarium = (r, g, b) => r * 256 + g + b / 256 - 32768;
  const monde = (la, lo, z) => {
    const n = 2 ** z, lat = Math.max(-85.05112878, Math.min(85.05112878, la));
    return { x: (lo + 180) / 360 * n, y: (1 - Math.log(Math.tan(rad(lat)) + 1 / Math.cos(rad(lat))) / Math.PI) / 2 * n };
  };
  function tilesForSquare(la, lo, z, halfNm = 4) {
    const dLa = halfNm / 60, dLo = halfNm / (60 * Math.max(.01, Math.cos(rad(la))));
    const pts = [monde(la - dLa, lo - dLo, z), monde(la - dLa, lo + dLo, z), monde(la + dLa, lo - dLo, z), monde(la + dLa, lo + dLo, z)];
    const n = 2 ** z, minX = Math.floor(Math.min(...pts.map((p) => p.x))), maxX = Math.floor(Math.max(...pts.map((p) => p.x)));
    const minY = Math.max(0, Math.floor(Math.min(...pts.map((p) => p.y)))), maxY = Math.min(n - 1, Math.floor(Math.max(...pts.map((p) => p.y))));
    const out = [];
    for (let y = minY; y <= maxY; y++) for (let x = minX; x <= maxX; x++) out.push({ z, x: (x % n + n) % n, y });
    return out;
  }
  function tilePlan(la, lo) {
    for (let z = 12; z >= 8; z--) {
      const tiles = tilesForSquare(la, lo, z);
      if (tiles.length <= MAX_TILES) return { z, tiles };
    }
    return { z: 8, tiles: tilesForSquare(la, lo, 8).slice(0, MAX_TILES) };
  }
  console.assert(tilePlan(43.38, -.4186).tiles.length <= MAX_TILES, 'reco : 16 tuiles d’altitude au plus pour une vue');
  function altitude(data, width, height, x, y) {
    if (!data || data.length < width * height * 4 || !Number.isInteger(width) || !Number.isInteger(height) || x < 0 || x >= 1 || y < 0 || y >= 1) return null;
    const px = Math.min(width - 1, Math.floor(x * width)), py = Math.min(height - 1, Math.floor(y * height)), i = (py * width + px) * 4;
    return terrarium(data[i], data[i + 1], data[i + 2]);
  }
  const pente = (eyeFt) => .35 + Math.max(0, eyeFt) / 5000 * .6;   // vue plongeante : 24° à 500 ft, 54° à 5 000 ft
  function project(east, north, elevation, bearing, eyeFt, scale, cx, cy, fieldAlt) {
    const a = rad(bearing), pitch = pente(eyeFt), c = Math.cos(pitch), s = Math.sin(pitch);
    const x = east * Math.cos(a) - north * Math.sin(a), y = east * Math.sin(a) + north * Math.cos(a);
    return { x: cx + x * scale, y: cy - y * s * scale - (elevation - fieldAlt) * c * scale * 2 };
  }
  console.assert(Math.round(terrarium(128, 188, 0)) === 188 && tilesForSquare(0, 0, 1).length <= MAX_TILES
    && tilesForSquare(43.38, -.42, 12).length > 0 && project(0, 0, 100, 0, 1000, 1, 0, 0, 0).x === 0
    && project(NM, 0, 0, 0, 1000, 1, 0, 0, 0).x > 0 && altitude(Uint8Array.from([128, 188, 0, 255]), 1, 1, .5, .5) === 188,
  'reco : altitude Terrarium, tuiles bornées, projection et point terrain');

  const echappe = (s) => (window.AWW && window.AWW.esc ? window.AWW.esc(String(s == null ? '' : s)) : String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])));
  function chargeTuile(t) {
    const k = `${t.z}/${t.x}/${t.y}`;
    if (cache.has(k)) { const hit = cache.get(k); cache.delete(k); cache.set(k, hit); return hit; }
    const url = URL_TILE.replace('{z}', t.z).replace('{x}', t.x).replace('{y}', t.y);
    const p = fetch(url).then((r) => { if (!r.ok) throw new Error('tuile indisponible'); return r.blob(); }).then(createImageBitmap).then((im) => {
      const c = document.createElement('canvas'); c.width = im.width; c.height = im.height;
      const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(im, 0, 0);
      const image = g.getImageData(0, 0, im.width, im.height); if (im.close) im.close();
      return { data: image.data, width: image.width, height: image.height };
    }).catch((e) => { cache.delete(k); throw e; });
    cache.set(k, p);
    while (cache.size > MAX_TILES) cache.delete(cache.keys().next().value);
    return p;
  }
  function makeGrid(la, lo, z, tileSet) {
    const coords = [], heights = new Float32Array(GRID * GRID), dLa = 4 / 60, dLo = 4 / (60 * Math.max(.01, Math.cos(rad(la))));
    for (let j = 0; j < GRID; j++) for (let i = 0; i < GRID; i++) {
      const lat = la + dLa * (1 - 2 * j / (GRID - 1)), lon = lo + dLo * (2 * i / (GRID - 1) - 1), w = monde(lat, lon, z);
      const n = 2 ** z, x = Math.floor(w.x), y = Math.max(0, Math.min(n - 1, Math.floor(w.y)));
      const t = tileSet.get(`${z}/${(x % n + n) % n}/${y}`);
      const h = t && altitude(t.data, t.width, t.height, w.x - x, w.y - y);
      if (h == null || !Number.isFinite(h)) throw new Error('altitude indisponible');
      heights[j * GRID + i] = h; coords.push({ east: (lon - lo) * 60 * Math.cos(rad(la)) * NM, north: (lat - la) * 60 * NM });
    }
    return { coords, heights };
  }
  console.assert((() => {
    const plan = tilePlan(43.38, -.4186), image = { data: Uint8Array.from([128, 200, 0, 255]), width: 1, height: 1 };
    const tiles = new Map(plan.tiles.map((t) => [`${t.z}/${t.x}/${t.y}`, image])), grid = makeGrid(43.38, -.4186, plan.z, tiles);
    return grid.coords.length === GRID * GRID && grid.heights.every((h) => h === 200);
  })(), 'reco : grille complète depuis les échantillons de tuiles');
  const validCap = (h) => h != null && h !== '' && Number.isFinite(+h) && +h >= 0 && +h < 360;
  function nord(g, ratio, view, cx) {
    const na = rad(view.bearing), nx = cx - Math.sin(na) * 27 * ratio, ny = 31 * ratio;
    g.strokeStyle = getComputedStyle(g.canvas).getPropertyValue('--reco-text').trim() || '#fff';
    g.fillStyle = g.strokeStyle; g.lineWidth = 2 * ratio;
    g.beginPath(); g.moveTo(nx, ny + 11 * ratio); g.lineTo(nx - Math.sin(na) * 14 * ratio, ny - Math.cos(na) * 14 * ratio); g.stroke();
    g.beginPath(); g.arc(nx - Math.sin(na) * 14 * ratio, ny - Math.cos(na) * 14 * ratio, 2.5 * ratio, 0, Math.PI * 2); g.fill();
    g.font = `700 ${12 * ratio}px system-ui, sans-serif`; g.fillText('N', nx - 4 * ratio, ny + 27 * ratio);
    g.canvas.dataset.bearing = String(Math.round(view.bearing * 10) / 10);
  }
  function nordSeul(canvas, view) {
    const rect = canvas.getBoundingClientRect(), ratio = Math.min(2, window.devicePixelRatio || 1), w = Math.max(1, Math.round(rect.width * ratio)), h = Math.max(1, Math.round(rect.height * ratio));
    canvas.width = w; canvas.height = h;
    const g = canvas.getContext('2d'); if (g) { g.clearRect(0, 0, w, h); nord(g, ratio, view, w / 2); }
  }
  function render(canvas, grid, opts, view) {
    const rect = canvas.getBoundingClientRect(), ratio = Math.min(2, window.devicePixelRatio || 1), w = Math.max(1, Math.round(rect.width * ratio)), h = Math.max(1, Math.round(rect.height * ratio));
    canvas.width = w; canvas.height = h;
    canvas.dataset.bearing = String(Math.round(view.bearing * 10) / 10);
    const g = canvas.getContext('2d'); if (!g) return;
    const css = getComputedStyle(canvas), color = (key, fallback) => css.getPropertyValue(key).trim() || fallback;
    const low = color('--reco-terrain-low', '#607b5a'), high = color('--reco-terrain-high', '#c4b998'), runway = color('--reco-runway', '#fff');
    const rgb = (s) => { const m = s.match(/^#([0-9a-f]{6})$/i); return m ? [parseInt(m[1].slice(0, 2), 16), parseInt(m[1].slice(2, 4), 16), parseInt(m[1].slice(4, 6), 16)] : [96, 123, 90]; };
    const a = rgb(low), b = rgb(high), min = Math.min(...grid.heights), max = Math.max(...grid.heights);
    const sc = Math.min(w * 1.1 / (8 * NM), h * .8 / (8 * NM * Math.sin(pente(view.eyeFt)))), cx = w / 2, cy = h * .56, fieldAlt = (+opts.alt || 0) * .3048;
    const pts = grid.coords.map((p, i) => project(p.east, p.north, grid.heights[i], view.bearing, view.eyeFt, sc, cx, cy, fieldAlt));
    const cells = [];
    for (let j = 0; j < GRID - 1; j++) for (let i = 0; i < GRID - 1; i++) {
      const n = j * GRID + i, ids = [n, n + 1, n + GRID + 1, n + GRID], avg = ids.reduce((s, k) => s + grid.heights[k], 0) / 4;
      const t = max === min ? .25 : Math.max(0, Math.min(1, (avg - min) / (max - min))), ombre = Math.max(.6, Math.min(1.25, 1 + (grid.heights[ids[1]] - grid.heights[n] + grid.heights[ids[3]] - grid.heights[n]) / (8 * NM / (GRID - 1)) * -.9)), col = a.map((v, k) => Math.min(255, Math.round((v + (b[k] - v) * t) * ombre)));   // lumière venue de l'ouest et du sud, pour lire les pentes
      const depth = ids.reduce((s, k) => s + grid.coords[k].north * Math.cos(rad(view.bearing)) + grid.coords[k].east * Math.sin(rad(view.bearing)), 0) / 4;
      cells.push({ ids, col, depth, mer: ids.every((k) => grid.heights[k] <= 0) });
    }
    cells.sort((x, y) => y.depth - x.depth);
    g.clearRect(0, 0, w, h);
    for (const cell of cells) {
      const p = cell.ids.map((k) => pts[k]); g.beginPath(); g.moveTo(p[0].x, p[0].y); p.slice(1).forEach((q) => g.lineTo(q.x, q.y)); g.closePath();
      g.fillStyle = g.strokeStyle = cell.mer ? '#5C7FA3' : `rgb(${cell.col.join(',')})`; g.lineWidth = 1; g.stroke(); g.fill();
    }
    const toPoint = (east, north, elev = fieldAlt) => project(east, north, elev, view.bearing, view.eyeFt, sc, cx, cy, fieldAlt);
    for (const r of opts.pistes || []) {
      if (!r || !Array.isArray(r.h) || !r.h.some(validCap) || !Number.isFinite(+r.l) || +r.l <= 0) continue;
      const axis = validCap(r.h[0]) ? +r.h[0] : (+r.h[1] + 180) % 360, bearing = rad(axis), len = +r.l / 2;
      const p1 = toPoint(-Math.sin(bearing) * len, -Math.cos(bearing) * len), p2 = toPoint(Math.sin(bearing) * len, Math.cos(bearing) * len);
      g.beginPath(); g.moveTo(p1.x, p1.y); g.lineTo(p2.x, p2.y); g.lineWidth = Math.max(3 * ratio, Math.min(9 * ratio, (+r.w || 18) * sc)); g.lineCap = 'butt';
      g.strokeStyle = runway; g.globalAlpha = .9; g.stroke(); g.globalAlpha = 1;
    }
    for (const o of opts.obstacles || []) {
      if (!o || !Number.isFinite(+o.la) || !Number.isFinite(+o.lo) || !Number.isFinite(+o.ft)) continue;
      const east = (+o.lo - opts.lo) * 60 * Math.cos(rad(opts.la)) * NM, north = (+o.la - opts.la) * 60 * NM;
      if (Math.abs(east) > 4 * NM || Math.abs(north) > 4 * NM) continue;
      const p = toPoint(east, north, +o.ft * .3048);
      g.beginPath(); g.arc(p.x, p.y, 4 * ratio, 0, Math.PI * 2); g.fillStyle = color('--reco-obstacle', '#a23b32'); g.fill();
      g.fillStyle = color('--reco-text', '#fff'); g.font = `${12 * ratio}px system-ui, sans-serif`; g.fillText(`${Math.round(+o.ft)} ft`, p.x + 7 * ratio, p.y - 5 * ratio);
    }
    nord(g, ratio, view, cx);
    canvas.dataset.altitudeMin = String(Math.round(min)); canvas.dataset.altitudeMax = String(Math.round(max));
  }
  function finale(r) {
    if (!r || !Array.isArray(r.h)) return [];
    const caps = r.id ? String(r.id).split('/') : [];
    return r.h.flatMap((h, i) => validCap(h) ? [{ cap: caps[i] || String(Math.round(+h / 10) % 36 || 36).padStart(2, '0'), bearing: +h }] : []);   // en finale 13 on regarde vers le 130, piste devant soi
  }
  console.assert(finale({ id: '13/31', h: [125, 305] }).map((x) => x.cap).join() === '13,31'
    && finale({ id: '08/26', h: [null, null] }).length === 0 && finale({ id: '09/27', h: [90, 270] })[0].bearing === 90,
  'reco : deux vues finales selon cap connu, aucune piste inventée');

  window.AWW_reco = function (boite, options) {
    const opts = { ...options, la: +options.la, lo: +options.lo, alt: +options.alt || 0 };
    if (!boite || !Number.isFinite(opts.la) || !Number.isFinite(opts.lo)) return;
    const esc = echappe, pistes = Array.isArray(opts.pistes) ? opts.pistes : [], known = pistes.flatMap((r) => finale(r).map((f) => ({ ...f, id: r.id })));
    boite.innerHTML = `<section class="reco"><header><h2>Reconnaître le terrain</h2><p>${esc(opts.icao || 'Terrain')} · ${esc(opts.nom || 'Nom non indiqué')}</p></header>
      <div class="reco-scene"><canvas class="reco-canvas" tabindex="0" role="img" aria-label="Vue en relief orientable : flèches gauche et droite pour tourner, haut et bas pour régler la hauteur de l’œil"></canvas></div>
      <p class="reco-status" role="status" aria-live="polite">Chargement du relief…</p>
      <div class="reco-finals" aria-label="Vues en finale">${known.map((f) => `<button type="button" class="i-btn" data-bearing="${f.bearing}" aria-label="Vue en finale ${esc(f.cap)}">Vue en finale ${esc(f.cap)}</button>`).join('')}</div>
      ${pistes.some((r) => !finale(r).length) ? '<p class="i-note">Cap de piste non indiqué : piste non dessinée.</p>' : ''}
      <div class="reco-controls"><button type="button" class="i-btn" data-turn="-1" aria-label="Tourner à gauche">←</button><button type="button" class="i-btn" data-turn="1" aria-label="Tourner à droite">→</button>
      <label>Hauteur de l’œil <output>1&nbsp;000 ft</output><input type="range" min="500" max="5000" step="100" value="1000" aria-label="Hauteur de l’œil en pieds"></label></div>
      <p class="i-note">Relief × 2. Image pour se repérer. Obstacles incomplets : la VAC fait foi.</p>
      <p class="reco-credit"><a href="https://github.com/tilezen/joerd/blob/master/docs/attribution.md" target="_blank" rel="noopener">Tuiles d’altitude Terrarium · SRTM, GMTED, ETOPO1, EU-DEM (Copernicus, Union européenne)…</a></p>
      ${Array.isArray(opts.obstacles) && opts.obstacles.length ? `<ul class="reco-obstacles" aria-label="Obstacles connus">${opts.obstacles.filter((o) => o && Number.isFinite(+o.ft)).map((o) => `<li>${esc(o.nom || 'Obstacle')} · ${esc(Math.round(+o.ft))} ft</li>`).join('')}</ul>` : ''}</section>`;
    const canvas = boite.querySelector('canvas'), state = boite.querySelector('.reco-status'), range = boite.querySelector('input[type=range]'), output = boite.querySelector('output');
    const view = { bearing: 0, eyeFt: +range.value }, tileCache = new Map(); let seq = 0, grid = null;
    const draw = () => { if (grid) render(canvas, grid, opts, view); else nordSeul(canvas, view); };
    const load = async () => {
      const id = ++seq;
      state.textContent = 'Chargement du relief…';
      try {
        const plan = tilePlan(opts.la, opts.lo), tiles = await Promise.all(plan.tiles.map(chargeTuile));
        if (id !== seq) return;
        plan.tiles.forEach((t, i) => tileCache.set(`${t.z}/${t.x}/${t.y}`, tiles[i]));
        grid = makeGrid(opts.la, opts.lo, plan.z, tileCache); tileCache.clear(); draw();
        state.textContent = `Relief chargé · altitude des tuiles Terrarium${pistes.some((r) => !finale(r).length) ? ' · cap de piste non indiqué' : ''}`;
      } catch {
        if (id === seq) { grid = null; draw(); state.textContent = 'Relief indisponible : vérifie ta connexion. Aucun terrain plat n’est affiché.'; }
      }
    };
    boite.querySelectorAll('[data-bearing]').forEach((b) => b.addEventListener('click', () => { view.bearing = +b.dataset.bearing; draw(); canvas.focus(); }));
    boite.querySelectorAll('[data-turn]').forEach((b) => b.addEventListener('click', () => { view.bearing = (view.bearing + +b.dataset.turn * 15 + 360) % 360; draw(); canvas.focus(); }));
    range.addEventListener('input', () => { view.eyeFt = +range.value; output.innerHTML = `${esc(view.eyeFt.toLocaleString('fr-FR'))}&nbsp;ft`; draw(); });
    canvas.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); view.bearing = (view.bearing + (e.key === 'ArrowRight' ? 15 : -15) + 360) % 360; draw(); }
      if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); range.value = String(Math.max(+range.min, Math.min(+range.max, view.eyeFt + (e.key === 'ArrowUp' ? 100 : -100)))); range.dispatchEvent(new Event('input', { bubbles: true })); }
    });
    let drag = null;
    canvas.addEventListener('pointerdown', (e) => { drag = { x: e.clientX, bearing: view.bearing }; canvas.setPointerCapture(e.pointerId); });
    canvas.addEventListener('pointermove', (e) => { if (!drag) return; view.bearing = (drag.bearing + (drag.x - e.clientX) * .6 + 360) % 360; draw(); });
    canvas.addEventListener('pointerup', () => { drag = null; });
    if (typeof ResizeObserver !== 'undefined') new ResizeObserver(draw).observe(canvas);
    else window.addEventListener('resize', draw);
    draw();
    load();
  };
})();
