/* Fond « océan doux » calculé (refonte #80) : altitude des tuiles Terrarium → couleur selon l'altitude + ombrage léger.
   Tâche de fond (Worker, appelée par redesign/relief.js) ; aussi chargé comme simple script : repli sans Worker et tests (AWW_reliefPaint).
   Palette : mer du Graphisme (charte #119, jetons --aww-carte-*) ; terre de jour : vert pâle du relief et crème des plaines de l'essai du 22/12, retenus par l'utilisateur. */
(function (root) {
  // [altitude m, r, g, b], du plus bas au plus haut. Mer : paliers de profondeur sans ombrage, reliés par une transition douce (pas de marche nette)
  const DAY = {
    sea: [[-600, 158, 188, 219], [-250, 186, 210, 234], [-80, 186, 210, 234], [-40, 189, 213, 237], [-14, 189, 213, 237], [-4, 201, 220, 235]],
    land: [[0, 246, 244, 236], [150, 240, 241, 230], [400, 226, 234, 214], [900, 214, 226, 200], [1600, 226, 226, 214], [2400, 244, 243, 238]],
    shade: 0.24, light: 0.06, floor: [168, 170, 158],   // un versant à l'ombre n'est jamais plus sombre que #A8AA9E
  };
  const NIGHT = {   // la mer est plus claire et plus bleue que la terre, plus claire encore au large
    sea: [[-600, 38, 75, 136], [-250, 30, 64, 120], [-80, 30, 64, 120], [-40, 26, 58, 112], [-14, 26, 58, 112], [-4, 24, 56, 110]],
    land: [[0, 28, 39, 72], [400, 44, 58, 86], [1200, 51, 65, 91], [2400, 57, 71, 97]],
    shade: 0.30, light: 0.16, floor: null,
  };
  const ramp = (r, h) => {
    if (h <= r[0][0]) return r[0].slice(1);
    for (let i = 1; i < r.length; i++) if (h <= r[i][0]) { const a = r[i - 1], b = r[i], t = (h - a[0]) / (b[0] - a[0]); return [a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t, a[3] + (b[3] - a[3]) * t]; }
    return r[r.length - 1].slice(1);
  };
  // terres sous le niveau de la mer (Camargue jusqu'à Arles, Moëres de Flandre) : DANS le contour de la France (data/france.js, trait de côte libre),
  // une altitude entre −3 m et 0 qui varie d'un pixel à l'autre est une terre. Une surface parfaitement plate reste de l'eau : les lacs et lagunes
  // sont aplanis dans les données (Vaccarès et Thau à 0 m, Berre à −4 m, Grand-Lieu à −1,7 m). Hors du contour (Gironde, Arcachon, large) : la mer.
  let land = null;   // [{ r : [[lat, lon], …], s, n }] : anneaux du contour et leur étendue en latitude
  const setLand = (rings) => { if (rings && (!land || land.src !== rings)) { land = rings.map((r) => ({ r, s: Math.min(...r.map((p) => p[0])), n: Math.max(...r.map((p) => p[0])) })); land.src = rings; } };
  function lowLand(e, w, h, z, tx, ty) {
    const N = 2 ** z, out = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) {
      const lat = Math.atan(Math.sinh(Math.PI - 2 * Math.PI * (ty + (y + 0.5) / h) / N)) * 180 / Math.PI, xs = [];
      for (const { r, s, n } of land) {
        if (lat < s || lat > n) continue;
        for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
          const a = r[i], b = r[j];
          if ((a[0] > lat) !== (b[0] > lat)) xs.push(((a[1] + (lat - a[0]) * (b[1] - a[1]) / (b[0] - a[0]) + 180) / 360 * N - tx) * w - 0.5);
        }
      }
      xs.sort((p, q) => p - q);   // pair / impair : dedans entre deux traversées du contour
      for (let k = 0; k + 1 < xs.length; k += 2) for (let x = Math.max(0, Math.ceil(xs[k])); x <= Math.min(w - 1, Math.floor(xs[k + 1])); x++) {
        const i = y * w + x, v = e[i];
        if (v > 0 || v <= -3) continue;
        const nb = [x > 0 ? e[i - 1] : v, x < w - 1 ? e[i + 1] : v, y > 0 ? e[i - w] : v, y < h - 1 ? e[i + w] : v];
        if (nb.some((u) => Math.abs(u - v) >= 0.01)) out[i] = 1;
      }
    }
    return out;
  }
  // a : pixels RGBA d'une tuile Terrarium (altitude = r × 256 + g + b / 256 − 32768), remplacés par la couleur du fond ; z, tx, ty : tuile
  function paint(a, w, h, z, ty, night, tx) {
    const P = night ? NIGHT : DAY, n = w * h, e = new Float32Array(n);
    let low = false;
    for (let i = 0; i < n; i++) { e[i] = a[i * 4] * 256 + a[i * 4 + 1] + a[i * 4 + 2] / 256 - 32768; if (e[i] <= 0 && e[i] > -3) low = true; }
    const ll = low && land && tx != null ? lowLand(e, w, h, z, tx, ty) : null;
    const lat = Math.atan(Math.sinh(Math.PI - 2 * Math.PI * (ty + 0.5) / 2 ** z)), res = 40075016 * Math.cos(lat) / (w * 2 ** z);
    const ex = Math.min(4, Math.max(0.6, 1.5 * 2 ** ((10 - z) / 2)));   // relief accentué aux petits zooms (pixels de plusieurs km), atténué aux grands
    const az = 315 * Math.PI / 180, alt = 45 * Math.PI / 180, flat = Math.sin(alt);   // lumière du nord-ouest, 45°
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x, hh = e[i], o = i * 4;
      let col;
      if (hh <= 0 && !(ll && ll[i])) col = ramp(P.sea, hh);
      else {
        // shortcut: pente au bord de la tuile calculée d'un seul côté (pas de tuile voisine) ; léger raccord visible seulement sur fort relief
        const x0 = Math.max(x - 1, 0), x1 = Math.min(x + 1, w - 1), y0 = Math.max(y - 1, 0), y1 = Math.min(y + 1, h - 1);
        const dx = (e[y * w + x1] - e[y * w + x0]) / ((x1 - x0) * res) * ex, dy = (e[y1 * w + x] - e[y0 * w + x]) / ((y1 - y0) * res) * ex;
        const sl = Math.atan(Math.hypot(dx, dy)), asp = Math.atan2(dy, -dx);
        const v = Math.sin(alt) * Math.cos(sl) + Math.cos(alt) * Math.sin(sl) * Math.cos(az - asp), k = (v - flat) / flat;
        col = ramp(P.land, Math.max(hh, 0)).map((c) => (k < 0 ? c * (1 + k * P.shade * 1.6) : c + (255 - c) * k * P.light));
        if (P.floor) col = col.map((c, j) => Math.max(c, P.floor[j]));
      }
      a[o] = col[0]; a[o + 1] = col[1]; a[o + 2] = col[2]; a[o + 3] = 255;
    }
    return a;
  }
  // vérifications : plaine, mer, nuit, versant à l'ombre borné
  const enc = (hs, w) => { const a = new Uint8ClampedArray(hs.length * 4); hs.forEach((m, i) => { const v = m + 32768; a[i * 4] = Math.floor(v / 256); a[i * 4 + 1] = Math.floor(v % 256); a[i * 4 + 2] = Math.round((v % 1) * 256); a[i * 4 + 3] = 255; }); return { a, w }; };
  const px = (hs, w, night, i = 4, z = 10) => { const t = enc(hs, w); paint(t.a, w, hs.length / w, z, 373, night); return [...t.a.slice(i * 4, i * 4 + 3)]; };
  console.assert(px(Array(9).fill(75), 3, false).join() === '243,242,233' && px(Array(9).fill(-100), 3, false).join() === '186,210,234'
    && px(Array(9).fill(-2), 3, true).join() === '24,56,110' && px(Array(9).fill(-1000), 3, true).join() === '38,75,136' && px(Array(9).fill(0), 3, false).join() === '201,220,235'
    && px(Array(9).fill(-425), 3, false).join() === '172,199,226',
  'relief : plaine crème, mer par paliers reliés en douceur, nuit marine (mer plus claire au large)');
  console.assert((() => { const slope = [3000, 2000, 1000, 3000, 2000, 1000, 3000, 2000, 1000];   // versant tourné vers l'est (à l'ombre d'une lumière du nord-ouest)
    const c = px(slope, 3, false, 4, 6), flat = px(Array(9).fill(2000), 3, false, 4, 6); return c.every((v, j) => v >= [168, 170, 158][j] && v < flat[j] * 0.93); })(), 'relief : versant à l\'ombre plus sombre, jamais sous #A8AA9E');
  console.assert((() => {   // tuile z10 de la Camargue (x 524, y 373), contour qui la couvre ; 3 × 3 pixels, centre testé
    const sq = [[[40, 0], [40, 10], [50, 10], [50, 0]]], far = [[[0, 0], [0, 1], [1, 1], [1, 0]]], noisy = [-1.1, -1.2, -1, -1.3, -1.1, -1.2, -1, -1.1, -1.3];
    const at = (rings, hs) => { setLand(rings); return lowLand(Float32Array.from(hs), 3, 3, 10, 524, 373)[4]; };
    const r = [at(sq, noisy), at(sq, Array(9).fill(0)), at(sq, Array(9).fill(-1.7)), at(far, noisy), at(sq, noisy.map((v) => v - 3))];
    land = null; return r.join() === '1,0,0,0,0';
  })(), 'relief : terre basse dans le contour = terre ; lac aplani (0 m, −1,7 m) = eau ; hors du contour ou sous −3 m = mer');
  root.AWW_reliefPaint = paint; root.AWW_reliefLand = setLand;
  // Worker : { rings } une fois (contour de la France), puis { id, src (ImageBitmap de la tuile d'altitude, téléchargée par la page), z, x, y, night } → { id, bmp (image calculée), ms } ou { id, err }
  if (typeof document === 'undefined' && typeof root.postMessage === 'function' && typeof root.importScripts === 'function') {
    root.onmessage = (ev) => {
      if (ev.data.rings) return setLand(ev.data.rings);
      const { id, src: bmp, z, x, y, night } = ev.data;
      try {
        const c = new OffscreenCanvas(bmp.width, bmp.height), g = c.getContext('2d');
        const t0 = performance.now(); g.drawImage(bmp, 0, 0); const d = g.getImageData(0, 0, c.width, c.height);
        paint(d.data, c.width, c.height, z, y, night, x); g.putImageData(d, 0, 0);
        const out = c.transferToImageBitmap(); root.postMessage({ id, bmp: out, ms: performance.now() - t0 }, [out]);
      } catch (e) { root.postMessage({ id, err: String(e && e.message || e), noOffscreen: typeof OffscreenCanvas === 'undefined' }); }
    };
  }
})(typeof self !== 'undefined' ? self : globalThis);
