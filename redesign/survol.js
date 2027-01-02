/* Survoler la route : le relief réel (tuiles d'altitude Terrarium, comme redesign/relief.js) sous la photo de l'IGN, la route à l'altitude prévue, les points et les espaces traversés, en 3D (WebGL, sans bibliothèque ; décor : redesign/decor3d.js).
   Hauteurs à l'échelle, sans étirement. Calculs en NM et en pieds, dessin en mètres.
   Image pour se repérer avant le vol. Un morceau de relief manquant reste vide et il est dit : jamais un sol plat qui ferait croire à un terrain dégagé. */
(function () {
  const A = window.AWW, PV = A && A.prep; if (!PV) return;
  const { esc } = A, R = Math.PI / 180, FT = 1 / 6076.12, M_FT = 3.28084, CASE = 2, N = 256 / CASE, MIL = 1852, PIED = .3048;   // CASE : pixels d'altitude par maille ; la plus haute altitude de la maille est gardée, un sommet n'est jamais raboté
  const URL_T = 'https://elevation-tiles-prod.s3.amazonaws.com/terrarium/{z}/{x}/{y}.png', TUILES = 42;

  // ---------- fonctions pures : tuiles, altitude, plan local, hauteur prévue
  const tx = (lo, z) => (lo + 180) / 360 * 2 ** z, ty = (la, z) => (1 - Math.asinh(Math.tan(la * R)) / Math.PI) / 2 * 2 ** z, lon = (x, z) => x / 2 ** z * 360 - 180, lat = (y, z) => Math.atan(Math.sinh(Math.PI * (1 - 2 * y / 2 ** z))) / R;
  const alt = (r, g, b) => r * 256 + g + b / 256 - 32768;   // mètres
  // tuiles à moins de `nm` NM de la route, au zoom le plus fin qui tient dans la limite
  function tuiles(pts, nm = 7, max = TUILES) {
    for (let z = 11; z >= 6; z--) {
      const S = new Map(); for (const [la, lo] of pts) { const dy = nm / 60, dx = dy / Math.cos(la * R); for (let x = Math.floor(tx(lo - dx, z)); x <= Math.floor(tx(lo + dx, z)); x++) for (let y = Math.floor(ty(la + dy, z)); y <= Math.floor(ty(la - dy, z)); y++) S.set(`${x}/${y}`, [x, y]); }
      if (S.size <= max || z === 6) return { z, T: [...S.values()] };
    }
    return null;
  }
  const plan = (la0, lo0) => { const c = Math.cos(la0 * R); return (la, lo) => [(lo - lo0) * 60 * c, (la - la0) * 60]; };   // NM vers l'est et le nord
  // altitude prévue à x NM du départ : montée et descente à 500 ft/min, 1 000 ft au-dessus du terrain en arrivant
  console.assert(alt(128, 200, 0) === 200 && Math.abs(lat(ty(43.38, 10), 10) - 43.38) < 1e-9 && Math.abs(lon(tx(-.42, 10), 10) + .42) < 1e-9 && tuiles([[43.38, -.42]]).z === 11 && tuiles([[43.38, -.42], [48.7, 2.4]]).T.length <= TUILES && tuiles(Array.from({ length: 200 }, (_, i) => [43 + i * .03, -1 + i * .02])).T.length <= TUILES
    && Math.abs(plan(43, 0)(44, 0)[1] - 60) < 1e-9, 'survol : tuiles, altitudes, plan local');

  // ---------- matrices 4 × 4 (colonnes, comme WebGL)
  const mul = (a, b) => { const o = new Float32Array(16); for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + j] * b[i * 4 + k]; o[i * 4 + j] = s; } return o; };
  const persp = (fov, asp, n, f) => { const t = 1 / Math.tan(fov / 2); return new Float32Array([t / asp, 0, 0, 0, 0, t, 0, 0, 0, 0, (f + n) / (n - f), -1, 0, 0, 2 * f * n / (n - f), 0]); };
  const norme = (v) => { const l = Math.hypot(...v) || 1; return v.map((x) => x / l); }, croix = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], scal = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const regarde = (o, c) => { const f = norme([c[0] - o[0], c[1] - o[1], c[2] - o[2]]), s = norme(croix(f, [0, 0, 1])), u = croix(s, f); return new Float32Array([s[0], u[0], -f[0], 0, s[1], u[1], -f[1], 0, s[2], u[2], -f[2], 0, -scal(s, o), -scal(u, o), scal(f, o), 1]); };
  const projette = (M, p) => { const w = M[3] * p[0] + M[7] * p[1] + M[11] * p[2] + M[15]; return w <= 0 ? null : [(M[0] * p[0] + M[4] * p[1] + M[8] * p[2] + M[12]) / w, (M[1] * p[0] + M[5] * p[1] + M[9] * p[2] + M[13]) / w, w]; };
  console.assert((() => { const M = mul(persp(1, 1, .1, 100), regarde([0, -10, 0], [0, 0, 0])), c = projette(M, [0, 0, 0]), d = projette(M, [1, 0, 0]), h = projette(M, [0, 0, 1]); return Math.abs(c[0]) < 1e-6 && Math.abs(c[1]) < 1e-6 && d[0] > 0 && h[1] > 0 && projette(M, [0, -20, 0]) === null; })(), 'survol : la droite est à droite, le haut en haut, rien derrière');

  // ---------- noms des espaces
  const limite = (t) => String(t || '').replace(/\s*AMSL/i, '').replace(/(\d)\s*FT/i, '$1 ft').replace(/^FL\s*0*/i, 'FL ').replace(/^(GND|SFC)$/i, 'sol') || '?';
  const nomEsp = (s) => ({ n: s.name, l: `${/^[A-G]$/.test(s.cls) ? `${s.cls}, ` : ''}${limite(s.lower)} à ${limite(s.upper)}` });
  // premier point libre de P ([x, y] à l'écran) pour une boîte l × h posée au-dessus du point, gardée dans la largeur W et au-dessus de H ; B : boîtes prises [centre x, centre y, l, h].
  // Rien de libre : un étage plus haut, à gauche, à droite, puis plus bas (k étages, c côté) ; un trait la relie alors à son point. der : place de l'image d'avant
  const ESSAIS = [0, 1, 2, 3, 4, 5, 6, -2, -3, -4, -5, -6].flatMap((k) => [0, -1, 1].map((c) => ({ k, c })));
  function place(P, l, h, W, H, B, der) {
    for (const { k, c } of der ? [der, ...ESSAIS] : ESSAIS) for (let i = 0; i < P.length; i++) {
      const x = Math.max(l / 2 + 4, Math.min(W - l / 2 - 4, P[i][0] + c * (l * .75 + 30))), y = P[i][1] - h / 2 - 4 - k * (h + 4);
      if (y > h / 2 + 2 && y < H - h / 2 - 2 && !B.some((b) => Math.abs(b[0] - x) < (b[2] + l) / 2 + 4 && Math.abs(b[1] - y) < (b[3] + h) / 2 + 3)) return { i, k, c, x, y };
    }
    return null;
  }
  console.assert((() => { const s = nomEsp({ name: 'TMA PAU 1', cls: 'D', lower: '1500FT AMSL', upper: 'FL085' }), B = [[100, 86, 80, 20]], p = place([[100, 100], [100, 200]], 80, 20, 390, 600, B); return s.n === 'TMA PAU 1' && s.l === 'D, 1500 ft à FL 85' && nomEsp({ name: 'TMZ A', cls: 'UNC', lower: 'GND', upper: '500FT ASFC' }).l === 'sol à 500 ft ASFC' && p.i === 1 && p.y === 186 && place([[5, 100]], 80, 20, 390, 600, []).x === 44 && place([[100, 100]], 80, 20, 390, 600, B).c === 1 && place([[60, 100]], 80, 20, 120, 600, [[60, 86, 120, 20]]).k === 1 && place([[60, 30]], 80, 20, 120, 600, [[60, 16, 120, 20]]).k === -2 && place([[60, 30]], 80, 20, 120, 40, [[60, 16, 120, 20]]) === null; })(), 'survol : noms des espaces');

  // ---------- relief : une maille par tuile, sommet = plus haute altitude de sa case
  async function lisTuile(z, x, y, n = N) {
    const r = await fetch(URL_T.replace('{z}', z).replace('{x}', x).replace('{y}', y)); if (!r.ok) throw new Error(`altitude ${r.status}`);
    const im = await createImageBitmap(await r.blob()), c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(im, 0, 0, 256, 256); const d = g.getImageData(0, 0, 256, 256).data, H = new Float32Array(n * n).fill(-1e4), c0 = 256 / n;
    for (let i = 0, j = 0; i < d.length; i += 4, j++) { const k = Math.floor((j >> 8) / c0) * n + Math.floor((j & 255) / c0), v = alt(d[i], d[i + 1], d[i + 2]); if (v > H[k]) H[k] = v; }
    return H;
  }
  // assemble : un sommet à chaque coin de case, à la plus haute altitude des cases qui le touchent (un sommet n'est jamais raboté, deux tuiles voisines se rejoignent) ; pas de triangle là où une tuile manque
  function maille(G, z, T, loc) {
    const h = (X, Y) => { const x = Math.floor(X / N), y = Math.floor(Y / N), H = G.get(`${x}/${y}`); return H ? H[(Y - y * N) * N + X - x * N] : -1e4; }, out = [], n1 = N + 1;
    for (const [x, y] of T) {
      if (!G.get(`${x}/${y}`)) continue; const P = new Float32Array(n1 * n1 * 3), Q = new Float32Array(n1 * n1 * 3), I = [], Z = new Float32Array((N + 3) * (N + 3)); const v = (i, j) => Z[(j + 1) * (N + 3) + i + 1];
      for (let j = -1; j <= N + 1; j++) for (let i = -1; i <= N + 1; i++) { const X = x * N + i, Y = y * N + j, m = Math.max(h(X - 1, Y - 1), h(X, Y - 1), h(X - 1, Y), h(X, Y)); Z[(j + 1) * (N + 3) + i + 1] = m < -9e3 ? NaN : Math.max(0, m); }
      const a = loc(lat(y, z), lon(x, z)), b = loc(lat(y + 1, z), lon(x + 1, z)), pas = (b[0] - a[0]) * MIL / N;
      for (let j = 0; j <= N; j++) { const py = loc(lat(y + j / N, z), 0)[1] * MIL; for (let i = 0; i <= N; i++) { const k = (j * n1 + i) * 3, c = v(i, j), d = (q) => (Number.isNaN(q) ? c : q); P[k] = (a[0] + (b[0] - a[0]) * i / N) * MIL; P[k + 1] = py; P[k + 2] = c; const q = norme([(d(v(i - 1, j)) - d(v(i + 1, j))) / (2 * pas), (d(v(i, j + 1)) - d(v(i, j - 1))) / (2 * pas), 1]); Q[k] = q[0]; Q[k + 1] = q[1]; Q[k + 2] = q[2]; } }
      for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const e = j * n1 + i; I.push(e, e + n1, e + 1, e + 1, e + n1, e + n1 + 1); }
      const cote = [a[0] * MIL, b[1] * MIL, 1 / ((b[0] - a[0]) * MIL), 1 / ((a[1] - b[1]) * MIL)]; out.push({ x, y, P, Q, I: new Uint16Array(I), cote, c: [(a[0] + b[0]) / 2 * MIL, (a[1] + b[1]) / 2 * MIL] });
    }
    return out;
  }
  console.assert((() => { const z = 11, x = 1021, y = 750, H = (v) => new Float32Array(N * N).fill(v), G = new Map([[`${x}/${y}`, H(100)], [`${x + 1}/${y}`, H(300)]]), loc = plan(lat(y, z), lon(x, z)), m = maille(G, z, [[x, y], [x + 1, y], [x + 2, y]], loc); return m.length === 2 && m[0].P[2] === 100 && m[0].P[N * 3 + 2] === 300 && Math.abs(m[0].P[N * 3] - m[1].P[0]) < 1 && m[0].Q[2] === 1 && m[0].cote[2] > 0; })(), 'survol : tuiles jointes, relief jamais raboté');

  // ---------- moteur coupé : distance (NM) rejointe vers l'azimut az, jusqu'au premier relief à moins de GARDE ft sous l'avion. sol(d) : relief (ft) à d NM, null s'il n'est pas lu (arrêt)
  const PAS_P = .06, GARDE = 200, plane = (h, fin, sol, max = 40) => { for (let d = PAS_P; d <= max; d += PAS_P) { const s = sol(d); if (s == null || h - d * 6076 / fin < s + GARDE) return { d: d - PAS_P, bord: s == null }; } return { d: max, bord: false }; };
  // finesse par rapport au sol vers az : le vent de face et de travers la réduit, le vent de dos n'est jamais compté
  const finSol = (fin, v, w, az) => { if (!w || w.spd == null) return fin; const a = (w.dir - az) * R, t = w.spd * Math.sin(a); return fin * Math.max(.05, Math.min(1, (Math.sqrt(Math.max(0, v * v - t * t)) - w.spd * Math.cos(a)) / v)); };
  console.assert(Math.abs(plane(5000, 9, () => 1000).d - 3800 * 9 / 6076) < .07 && plane(5000, 9, (d) => (d > 2 ? 4500 : 0)).d < 2.01 && plane(5000, 9, (d) => (d > 1 ? null : 0)).bord && finSol(9, 70, null, 0) === 9 && Math.abs(finSol(9, 70, { dir: 0, spd: 35 }, 0) - 4.5) < 1e-9 && finSol(9, 70, { dir: 180, spd: 35 }, 0) === 9 && finSol(9, 70, { dir: 90, spd: 35 }, 0) < 8, 'survol : plané');

  // ---------- dessin
  function programme(gl, v, f) { const p = gl.createProgram(); [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]].forEach(([t, s]) => { const x = gl.createShader(t); gl.shaderSource(x, s); gl.compileShader(x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(x)); gl.attachShader(p, x); }); gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p)); return p; }
  const tampon = (gl, d, t = gl.ARRAY_BUFFER) => { const b = gl.createBuffer(); gl.bindBuffer(t, b); gl.bufferData(t, d, gl.STATIC_DRAW); return b; };

  window.AWW_3d = { mul, persp, norme, regarde, projette, programme, tampon, lisTuile, tx, ty };   // repris par redesign/piste3d.js et redesign/tdp.js
  window.AWW_survol = async (z, trip, vers) => {   // vers : { et, nm } : ouvrir la vue du pilote à cet endroit de l'étape ; { film } : trace d'un vol fait, filmée par redesign/film.js, sans commandes
    const b = { legs: trip.flatMap((x) => x.legs) }, film = vers && vers.film; let fini = false, raf = 0;
    z.innerHTML = `<div class="s-vue" tabindex="0" role="img" aria-label="Vue en relief de la route. Flèches : tourner la vue."><canvas></canvas><div class="s-tab" hidden></div><div class="s-noms"></div><p class="s-etat" role="status">Chargement du relief…</p><div class="s-info"></div></div>
      <div class="s-bas"><div class="s-ligne"><button type="button" class="p-bt p-fort" data-s="lire">Lire</button><input type="range" min="0" max="1000" value="0" aria-label="Avancement sur la route"><button type="button" class="p-bt" data-s="vitesse" aria-label="Vitesse : 20 fois le temps réel. Changer">× 20</button></div>
      <div class="s-ligne s-opt" role="group" aria-label="Vue"><button type="button" data-v="suite" aria-pressed="true">Suivre</button><button type="button" data-v="poste" aria-pressed="false">Cockpit</button><button type="button" data-v="haut" aria-pressed="false">Route</button><button type="button" data-v="panne" aria-pressed="false">Panne</button><button type="button" data-s="espaces" aria-pressed="true">Zones</button><button type="button" data-s="photo" aria-pressed="true">Photo</button></div>
      <div class="s-ligne s-met"><button type="button" data-s="meteo" aria-pressed="false">Météo</button><span class="s-h"><input type="range" aria-label="Heure de départ"><i aria-hidden="true"></i></span><b></b></div>
      <p class="s-alerte" role="status" hidden></p><p class="s-mot">Orange : relief à moins de 1 000 ft sous ton altitude prévue. Rouge : au-dessus. Relief simplifié à l'échelle, sans obstacles. <span class="s-ciel">Le ciel est une illustration, pas la météo.</span>${trip.some((x) => x.vallee && x.vallee.ko.length) ? ' Mur rouge : le demi-tour ne passe pas.' : ''}</p><p class="s-mot s-panne" hidden>Zone verte : rejointe en plané depuis l'altitude prévue, sans passer une crête, à 200 ft au moins du relief. Terrain à portée : arrivée 500 ft au-dessus. Le vent de dos n'est pas compté. Ni les câbles, ni les arbres, ni les rabattants ne sont vus. Déplace le curseur pour changer d'endroit.</p></div>`;
    const V = z.querySelector('.s-vue'), cv = z.querySelector('canvas'), etat = z.querySelector('.s-etat'), info = z.querySelector('.s-info'), noms = z.querySelector('.s-noms'), tab = z.querySelector('.s-tab'), curs = z.querySelector('input'), $ = (s) => z.querySelector(s);
    const gl = cv.getContext('webgl', { antialias: true, alpha: false, stencil: true }); if (!gl) { z.innerHTML = '<p class="p-vide" role="alert">Cet appareil ne permet pas la vue en 3D.</p>'; return null; }

    // route : un point tous les 0,25 NM, avec l'altitude prévue
    const elev = (id) => { const v = PV.vacAt(id) || {}, a = A.aptByIcao[id] || {}; return +v.alt || +a.elev || 0; }, milieu = film ? film.milieu : b.legs[Math.floor(b.legs.length / 2)].a, loc = plan(milieu[0], milieu[1]), S = [], PTS = [], BOUTS = [], DEPART = [], MARQ = [], NON = [];
    let base = 0; trip.forEach((x) => { const tot = x.legs.reduce((s, l) => s + l.dist, 0), e0 = elev(x.f.dep), e1 = elev(x.f.arr); let a = 0; DEPART.push(base); ((x.vallee && x.vallee.ko) || []).filter((k) => !k.col).forEach((k) => { NON.push([base + k.from, base + k.to]); if (k.dernier != null) MARQ.push({ n: 'Dernier demi-tour', x: base + k.dernier, v: 1 }); });
      x.legs.forEach((l, i) => { const n = Math.max(1, Math.ceil(l.dist / .25)); for (let k = i || S.length ? 1 : 0; k <= n; k++) { const d = l.dist * k / n, p = PV.destPt(l.a, l.tc, d), h = Math.max(a + d < .3 ? e0 : 0, a + d > tot - .3 ? e1 : 0, PV.altiPrevue(x, a + d)), q = loc(p[0], p[1]); S.push({ x: base + a + d, p: [q[0], q[1], h], la: p[0], lo: p[1], tc: l.tc, l, ft: l.ft || x.f.ft }); }
        if (!i && !PTS.length) PTS.push({ n: l.from, x: 0, t: 1 }); a += l.dist; PTS.push({ n: l.to, x: base + a, t: i === x.legs.length - 1 }); }); BOUTS.push([x.f.dep, e0], [x.f.arr, e1]); base += tot; });
    if (film) { film.S.forEach((q) => { const e = loc(q.la, q.lo); S.push({ ...q, p: [e[0], e[1], q.h ?? 0] }); }); PTS.push(...film.lieux); base = film.TOT; }
    const TOT = base, en = (x) => { const i = Math.min(S.length - 1, Math.max(0, S.findIndex((q) => q.x >= x - 1e-6))); if (i <= 0) return S[Math.max(0, i)]; const a = S[i - 1], c = S[i], f = Math.min(1, Math.max(0, (x - a.x) / (c.x - a.x || 1))); return { ...c, x, p: a.p.map((v, k) => v + (c.p[k] - v) * f) }; };
    PTS.concat(MARQ).forEach((q) => { q.p = en(q.x).p; });

    const { z: zm, T } = tuiles(S.filter((_, i) => i % 6 === 0 || i === S.length - 1).map((q) => [q.la, q.lo]), ...(film ? [13, 64] : [])), G = new Map(); let manque = 0, lus = 0;
    const file = T.slice(), ouvrier = async () => { while (file.length && !fini) { const [x, y] = file.shift(); try { G.set(`${x}/${y}`, await lisTuile(zm, x, y)); } catch (e) { manque++; } lus++; if (!fini) etat.textContent = `Chargement du relief… ${Math.round(lus / T.length * 100)} %`; } };
    // position lissée : virages arrondis aux points tournants, cap et inclinaison qui en découlent
    const vol = (x) => { const O = [-.35, -.2, 0, .2, .35].map((e) => en(Math.max(0, Math.min(TOT, x + e))).p), m = [0, 1].map((k) => O.reduce((s, q) => s + q[k], 0) / O.length); return [m[0] * MIL, m[1] * MIL, en(x).p[2] * PIED]; };
    const D3 = window.AWW_decor3d, avion = (x) => { const q = en(x), a = vol(Math.max(0, x - .06)), c = vol(Math.min(TOT, x + .06)), d = vol(Math.max(0, x - .3)), e = vol(Math.min(TOT, x + .3)), p = vol(x), cp = (u, v) => Math.atan2(v[0] - u[0], v[1] - u[1]) / R, ec = (u, v) => ((v - u + 540) % 360) - 180, pt = (c[2] - a[2]) / (Math.hypot(c[0] - a[0], c[1] - a[1]) || 1); return { ...q, m: p, cap: cp(a, c), roulis: Math.max(-22, Math.min(22, ec(cp(d, p), cp(p, e)) * .9)), ass: Math.atan(pt) / R + 1.5, vz: pt * q.l.gs * 101.27 }; };
    let W3 = null, rouge = [], P0 = null, sols = [], ruban = null, trace = null, mur = null, esp = [], pistes = [], tableau = null, M = null, X = 0, lit = false, vit = 20, vue = 'suite', az = 0, inc = 0, zoom = 1, avecEsp = true, avecPhoto = A.store.get('tdpPhoto', true), dernier = 0; const calme = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const t0 = film ? new Date(film.t) : trip[0].f.time ? new Date(trip[0].f.time) : new Date(), sunFixe = (() => { const s = D3.soleil(t0, milieu[0], milieu[1]); if (s[2] < -.07 || s[2] > .17) return s; const m = new Date(t0); m.setUTCHours(s[0] < 0 ? 13 : 10, 0, 0, 0); return D3.soleil(m, milieu[0], milieu[1]); })();   // lever et coucher : lumière de jour, plus lisible ; nuit : nuit
    // ciel prévu : heures possibles, heure choisie, couches de nuages à l'instant où passe l'avion
    const CIEL = window.AWW_ciel3d, PM = film ? [] : CIEL.points(trip), HM = film ? [] : CIEL.heures(trip, PM), ROUTE = S.filter((q, i) => i % 2 === 0); let hm = HM.find((h) => !h.k) || null, avecMeteo = !!hm && A.store.get('survolMeteo', true), couchesA = null, peintre = null, goutte = 0;
    const passe = (x) => { const i = Math.max(1, PM.findIndex((q) => q.x >= x)), a = PM[i - 1], c = PM[i]; return hm.t + a.off + (c.off - a.off) * Math.max(0, Math.min(1, (x - a.x) / (c.x - a.x || 1))); };
    const couches = (x) => { const t = passe(x), k = Math.round(t / 36e5); if (!couchesA || couchesA.k !== k) couchesA = { k, C: CIEL.couches(PM, t, loc) }; return couchesA.C; };

    const solA = (la, lo) => { const X0 = tx(lo, zm), Y0 = ty(la, zm), H = G.get(`${Math.floor(X0)}/${Math.floor(Y0)}`); return H ? Math.max(0, H[Math.floor((Y0 % 1) * N) * N + Math.floor((X0 % 1) * N)]) * M_FT : null; };
    // sol dessiné (m) au point [x, y] en mètres : même surface que l'image
    const solM = (x, y) => { const la = milieu[0] + y / MIL / 60, lo = milieu[1] + x / MIL / 60 / Math.cos(milieu[0] * R), m = parTuile.get(`${Math.floor(tx(lo, zm))}/${Math.floor(ty(la, zm))}`); if (!m) return NaN; const u = (tx(lo, zm) % 1) * N, v = (ty(la, zm) % 1) * N, i = Math.min(N - 1, Math.floor(u)), j = Math.min(N - 1, Math.floor(v)), a = u - i, b = v - j, k = j * (N + 1) + i, h = (e) => m.P[e * 3 + 2]; return (h(k) * (1 - a) + h(k + 1) * a) * (1 - b) + (h(k + N + 1) * (1 - a) + h(k + N + 2) * a) * b; }, parTuile = new Map();
    async function construit() {
      W3 = D3.pinceau(gl); if (hm) peintre = CIEL.dessinateur(gl); sols = maille(G, zm, T, loc).map((m) => { parTuile.set(`${m.x}/${m.y}`, m); return { ...m, p: tampon(gl, m.P), q: tampon(gl, m.Q), i: tampon(gl, m.I, gl.ELEMENT_ARRAY_BUFFER), n: m.I.length, tex: [null, null, null, null] }; });
      S.forEach((q) => { q.sol = solA(q.la, q.lo); if (film) q.p[2] = q.h == null ? (q.sol || 0) + 1500 : Math.max(q.h, (q.sol || 0) + 40); }); if (film) PTS.forEach((q) => { q.p = en(q.x).p; }); const L = [], pas = Math.max(.05, TOT / 2500); for (let x = 0; x <= TOT; x += pas) { const p = vol(x), a = vol(Math.max(0, x - pas)), c = vol(Math.min(TOT, x + pas)); L.push({ x: p[0], y: p[1], a: p[2], cap: Math.atan2(c[0] - a[0], c[1] - a[1]) / R, d: x * MIL, g: solM(p[0], p[1]) }); }
      ruban = W3.tracer(L); ruban.pas = pas; trace = W3.tracer(L.map((p) => ({ ...p, a: (Number.isNaN(p.g) ? 0 : p.g) + 14 }))); mur = W3.voile(L.flatMap((p) => [p.x, p.y, p.a, .5, p.x, p.y, Number.isNaN(p.g) ? p.a : p.g, .06]));
      rouge = NON.map(([u, v]) => W3.voile(L.filter((p) => p.d >= u * MIL && p.d <= v * MIL).flatMap((p) => [p.x, p.y, p.a, .8, p.x, p.y, Number.isNaN(p.g) ? p.a : p.g, .35])));
      // espaces de la préparation dont le plancher est sous 6 000 ft au-dessus de l'altitude prévue : murs transparents, du plancher au plafond
      const haut = Math.max(...S.map((q) => q.ft)); esp = [...new Set(b.legs.flatMap((l) => l.airspaces || []))].filter((s) => s.poly && s.poly.length > 2 && s.kind !== 'SIV' && (PV.parseAlt(s.lower) ?? 0) < haut + 6000).slice(0, 24).map((s) => {
        const lo = (PV.parseAlt(s.lower) ?? 0) * PIED, up = Math.min(PV.parseAlt(s.upper) ?? haut + 4000, haut + 4000) * PIED, v = [], h = []; [...s.poly, s.poly[0]].forEach(([la, l2]) => { const q = loc(la, l2).map((e) => e * MIL); v.push(q[0], q[1], up, 1, q[0], q[1], lo, .5); h.push(q[0], q[1], up, 1); });
        // points du bord haut où accrocher le nom, tous les 2 NM au plus, et le milieu quand il est dans l'espace
        const T0 = s.poly.map(([la, l2]) => loc(la, l2)), L = T0.flatMap((p, i) => { const e = T0[(i + 1) % T0.length], n = Math.max(1, Math.ceil(Math.hypot(e[0] - p[0], e[1] - p[1]) / 2)); return Array.from({ length: n }, (_, k) => [(p[0] + (e[0] - p[0]) * k / n) * MIL, (p[1] + (e[1] - p[1]) * k / n) * MIL, up]); }), pas = Math.ceil(L.length / 80), bord = L.filter((_, i) => i % pas === 0), m = s.poly.reduce((t, p) => [t[0] + p[0] / s.poly.length, t[1] + p[1] / s.poly.length], [0, 0]);
        return { s, ...nomEsp(s), pts: [...(PV.inPoly(m, s.poly) ? [[...loc(...m).map((e) => e * MIL), up]] : []), ...bord], milieu: PV.inPoly(m, s.poly), k: /^[CD]$/.test(s.cls) ? 's-cd' : s.kind === 'RMZ' || s.kind === 'TMZ' ? 's-mz' : 's-au', v: W3.voile(v), h: W3.voile(h), c: /^[CD]$/.test(s.cls) ? [.12, .42, .92] : s.kind === 'RMZ' || s.kind === 'TMZ' ? [.45, .25, .75] : [.35, .5, .65] }; });
      const PR = await A.profils().catch(() => null) || {}; if (fini) return; pistes = [...new Map(BOUTS).keys()].flatMap((id) => (PR[id] || []).map((q) => { const t = loc(...q.a).map((e) => e * MIL), e = loc(...q.b).map((k) => k * MIL), h = Math.max(solM(...t), solM(...e)); return Number.isNaN(h) ? null : D3.piste(W3, { t, e, l: Math.hypot(e[0] - t[0], e[1] - t[1]), w: Math.max(30, q.w || 30), nom: q.n[0], nom2: q.n[1], herbe: q.herbe, d0: 0, d1: 0 }, (x, y) => solM(x, y) + 2, (d) => tampon(gl, d)); }).filter(Boolean)); redessine();
    }
    // photo : une image moyenne sur chaque tuile du relief, puis fine autour de l'avion (cinq au plus en mémoire)
    const fines = []; let enCours = 0;
    async function image(m, k, e) { const n = 2 ** e, c = document.createElement('canvas'); c.width = c.height = 256 * n; const g = c.getContext('2d'); g.fillStyle = '#5d6b4c'; g.fillRect(0, 0, c.width, c.width); let vus = 0; const L = Array.from({ length: n * n }, (_, i) => [i % n, Math.floor(i / n)]);
      await Promise.all(Array.from({ length: e > 1 ? 6 : 2 }, async () => { while (L.length && !fini) { const [i, j] = L.shift(); try { await D3.tuile(g, zm + e, m.x * n + i, m.y * n + j, i * 256, j * 256, 256); vus++; } catch (x) { manquePhoto++; } } })); if (fini || !W3 || gl.isContextLost() || !vus) { c.width = 0; return false; } m.tex[k] = { t: W3.texture(c), c: m.cote }; c.width = 0; V.dataset.photo = String(+(V.dataset.photo || 0) + 1); redessine(); return true; }
    let manquePhoto = 0, basses = false;
    async function photos() { if (!avecPhoto || basses || !W3) return; basses = true; const o = vol(X), L = sols.slice().sort((a, c) => Math.hypot(a.c[0] - o[0], a.c[1] - o[1]) - Math.hypot(c.c[0] - o[0], c.c[1] - o[1])); await Promise.all(Array.from({ length: 4 }, async () => { while (L.length && !fini) { const m = L.shift(); if (!m.tex[1]) await image(m, 1, 1); } })); if (!fini && !sols.some((m) => m.tex[1])) $('.s-mot').insertAdjacentText('beforeend', ' Photo de l\'IGN non disponible : relief dessiné.'); }
    async function affine() {   // tuile sous l'avion, puis celles qu'il voit devant
      if (enCours) return; const m = manquante(); if (!m) return;
      enCours = 1; const ok = await image(m, 0, film ? 2 : 3); enCours = 0; if (fini) return; if (!ok) { m.rate = true; return; } fines.push(m); while (fines.length > (film ? 9 : 5)) { const v = fines.shift(); gl.deleteTexture(v.tex[0].t); v.tex[0] = null; } if (!film) affine();
    }
    function manquante() {
      if (!avecPhoto || vue === 'haut' || !W3) return null; const q = avion(X), d = [Math.sin(q.cap * R), Math.cos(q.cap * R)], cible = [0, 7000, 14000].map((a) => [q.m[0] + d[0] * a, q.m[1] + d[1] * a]), m = cible.map((c) => sols.find((s) => c[0] >= s.cote[0] && c[1] >= s.cote[1] && (c[0] - s.cote[0]) * s.cote[2] < 1 && (c[1] - s.cote[1]) * s.cote[3] < 1)).find((s) => s && !s.tex[0] && !s.rate); return m || null;
    }
    function camera(q, asp) {
      const auSol = (o, m) => { const h = solM(o[0], o[1]); return (Number.isNaN(h) ? 0 : h) + m; }, large = asp < 1 ? 1.12 : 1, p = q.m, focale = 52 * large;
      if (vue === 'panne') { const m = panne(q).m, l = Math.max(2500, m * (asp < 1 ? 3.4 : 2.5)) * zoom, c = (q.cap + az) * R, i = Math.min(88, Math.max(12, 48 + inc)) * R, g = solM(p[0], p[1]), o = [p[0] - Math.sin(c) * l * Math.cos(i), p[1] - Math.cos(c) * l * Math.cos(i), (Number.isNaN(g) ? 0 : g) + l * Math.sin(i)]; o[2] = Math.max(o[2], auSol(o, 50)); return { o, c: [p[0], p[1], (p[2] + (Number.isNaN(g) ? 0 : g)) / 2], roulis: 0, fov: focale, pres: l / 60, loin: l * 5, vis: Math.max(9e4, l * 2.2) }; }
      if (vue === 'haut') {   // toute la route dans l'image : dans la longueur sur téléphone, de côté sur grand écran ; on recule jusqu'à ce que chaque point y soit
        const E = PTS.map((y) => [y.p[0] * MIL, y.p[1] * MIL, y.p[2] * PIED]), xs = E.map((y) => y[0]), ys = E.map((y) => y[1]), m = [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2, 0], u = S[0].p, v = S[S.length - 1].p, cap = Math.hypot(v[0] - u[0], v[1] - u[1]) > 2 ? Math.atan2(v[0] - u[0], v[1] - u[1]) : 0;
        const a = (asp < 1 ? cap : cap - Math.sign(Math.sin(cap) || 1) * Math.PI / 2) + az * R, i = Math.min(88, Math.max(8, 38 + inc)) * R, oeil = (l) => [m[0] - Math.sin(a) * l * Math.cos(i), m[1] - Math.cos(a) * l * Math.cos(i), l * Math.sin(i)];
        let l = 11000; while (l < 7e6 && E.some((y) => { const s = projette(mul(persp(focale * R, asp, l / 200, l * 20), regarde(oeil(l), m)), y); return !s || Math.abs(s[0]) > .78 || Math.abs(s[1]) > .62; })) l *= 1.08; return { o: oeil(l * zoom), c: m, roulis: 0, fov: focale, pres: l * zoom / 60, loin: l * zoom * 5, vis: Math.max(9e4, l * zoom * 2.2) }; }
      if (vue === 'poste') { const c = (q.cap + az) * R, o = [p[0], p[1], Math.max(p[2] + .5, auSol(p, 2))]; return { o, c: [o[0] + Math.sin(c), o[1] + Math.cos(c), o[2] + Math.tan((inc - 9 + Math.max(-5, Math.min(5, q.ass))) * R)], roulis: calme ? 0 : q.roulis, fov: 62 * large, pres: 3, loin: 9e4, vis: 25000 }; }
      const c = (q.cap - (calme || film ? 0 : q.roulis * .35) + az) * R, d = [Math.sin(c), Math.cos(c)], l = 26 * zoom, i = Math.min(80, Math.max(-6, 13 + inc)) * R, o = [p[0] - d[0] * l * Math.cos(i), p[1] - d[1] * l * Math.cos(i), p[2] + l * Math.sin(i)]; o[2] = Math.max(o[2], auSol(o, film ? 180 : 2)); return { o, c: [p[0] + d[0] * 14, p[1] + d[1] * 14, p[2] + 1.2], roulis: calme || film ? 0 : q.roulis * .25, fov: focale, pres: film ? 30 : 4, loin: 9e4, vis: film ? 38000 : 25000 };
    }
    // moteur coupé à l'endroit X : contour rejoint en plané, terrains à portée ou derrière une crête
    function panne(q) {
      if (P0 && P0.x === X) return P0; const [e0, n0, h] = q.p, f = trip.reduce((m, x, i) => (DEPART[i] <= X ? x : m), trip[0]).f, fin = +f.T.glide || 9, v = +(f.T.speeds || {})['V finesse max'] || 70, w = q.l.wind, D = [], F = []; let bord = false;
      const vers1 = (az, but) => plane(h, finSol(fin, v, w, az), (d) => solA(milieu[0] + (n0 + Math.cos(az * R) * d) / 60, milieu[1] + (e0 + Math.sin(az * R) * d) / 60 / Math.cos(milieu[0] * R)), but);
      for (let az = 0; az < 360; az += 5) { const r = vers1(az); if (r.bord) bord = true; D.push(r.d); }
      for (const a of A.APTS || []) { if (a.la == null) continue; const [e, n] = loc(+a.la, +a.lo), d = Math.hypot(e - e0, n - n0); if (d > 15) continue; const az = Math.atan2(e - e0, n - n0) / R, el = +a.elev || 0, haut = h - d * 6076 / finSol(fin, v, w, az) >= el + 500, r = vers1(az, Math.max(PAS_P, d - .3)); if (haut || d < 6) F.push({ id: a.icao, d, ok: haut && r.d >= d - .3 - 2 * PAS_P, non: !haut ? 'trop loin' : r.bord ? 'relief non lu' : 'derrière une crête', p: [e, n, el] }); }
      const t = [], B = [], pt = (i, k) => { const az = i * 5 * R, d = D[i % 72] * k, x = (e0 + Math.sin(az) * d) * MIL, y = (n0 + Math.cos(az) * d) * MIL, g = solM(x, y); return [x, y, Number.isNaN(g) ? 0 : g]; }, K = 20;
      for (let i = 0; i < 72; i++) for (let k = 0; k < K; k++) { const [a, b1, c, d] = [pt(i, k / K), pt(i + 1, k / K), pt(i, (k + 1) / K), pt(i + 1, (k + 1) / K)]; for (const s of [a, b1, c, b1, d, c]) t.push(s[0], s[1], s[2] + 25, 1); }
      const m = Math.max(...D) * MIL; for (let i = 0; i <= 72; i++) { const s = pt(i, 1); B.push(s[0], s[1], s[2] + 40 + m * .025, .9, s[0], s[1], s[2], .5); }
      return P0 = { x: X, D, F: F.sort((a, c) => c.ok - a.ok || a.d - c.d), t, B, m, bord, fin, vent: !!(w && w.spd != null), h };
    }
    function dessine() {
      raf = 0; if (fini || !W3 || gl.isContextLost()) return; const r = V.getBoundingClientRect(), dp = Math.min(2, devicePixelRatio || 1), W = film ? film.L : Math.round(r.width * dp), H = film ? film.H : Math.round(r.height * dp); if (!W || !H) return; if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
      const q = avion(X), C = camera(q, W / H), haut = vue === 'haut' || vue === 'panne', pn = vue === 'panne' ? panne(q) : null, met = avecMeteo && hm && !pn, LC = met ? couches(X) : null, ml = met ? CIEL.melange(LC, C.o[0], C.o[1]) : null; let sun = sunFixe;
      if (met) {   // à l'œil : sous les nuages la lumière baisse, dedans on ne voit plus rien, au-dessus le soleil revient
        sun = D3.soleil(new Date(passe(X)), milieu[0], milieu[1]); const z = C.o[2] / PIED, dessus = z >= ml.base + ml.ep, dedans = !dessus && z > ml.base && ml.couv >= .5; if (!haut) { C.gris = dessus ? 0 : Math.max(0, Math.min(1, (ml.couv - .35) / .5)); C.cirrus = 0; const vis = dessus ? Math.max(3e4, ml.vis || 0) : ml.vis ?? 3e4; C.vis = Math.max(40, dedans ? Math.min(150, vis / 2.3) : Math.min(3e4, vis / 2.3)); C.bouche = dedans ? 1 : Math.max(0, Math.min(1, 1 - vis / 6000)); }   // 2,3 : à la visibilité prévue, il reste 5 % de contraste
      }
      M = W3.debut({ ...C, W, H, sun });
      const vus = haut ? sols : sols.filter((m) => Math.hypot(m.c[0] - q.m[0], m.c[1] - q.m[1]) < 75000); W3.sol(vus.map((m) => (!avecPhoto ? { ...m, tex: [] } : haut ? { ...m, tex: [null, m.tex[1]] } : m)), { vol: q.ft * PIED, bande: 1000 * PIED, teinte: film ? 0 : haut ? 1 : .7, base: 0, fondu: 0 }); if (!haut) pistes.forEach((p) => W3.peint(p));
      if (vue === 'suite') { const g = solM(q.m[0], q.m[1]), dist = 26 * zoom, k = Math.max(1, dist / 60); W3.vole(W3.pose(...q.m, q.cap, q.roulis, q.ass, k), { solz: g }); if (!Number.isNaN(g)) W3.mouvant([...q.m, .7, q.m[0], q.m[1], g, .7], gl.LINES, [1, 1, 1, .7]); }
      if (met) { const nu = { ...W3.vue() }; peintre.nuages(LC, nu, ml, haut ? { force: .8, centre: vol(TOT / 2), rayon: Math.max(4e4, TOT * MIL * .75) } : {}); if (!haut && C.o[2] / PIED < ml.base + ml.ep) peintre.pluie(W3, C.o, ml.rr, LC.some((c) => c.neige && c.rr > .1), goutte); }
      if (haut) W3.teinte(mur, gl.TRIANGLE_STRIP, [.93, .16, .62, .4]); W3.ruban(trace, { larg: haut ? Math.max(40, TOT * 5) : 22, col: haut ? [.05, .06, .15] : [.93, .16, .62], pas: 900, fort: haut ? .45 : film ? 0 : .75 }); const i = Math.ceil((X + .25) / ruban.pas) * 2; if (haut) W3.ruban(ruban, { larg: Math.max(60, TOT * 9), X: X * MIL, pas: TOT * 60 }); else if (film) W3.ruban(ruban, { larg: 26 * zoom / 150, fin: Math.floor(X / ruban.pas) * 2, pas: 1e5 }); else W3.ruban(ruban, { larg: 7, de: i, fort: .55, pas: 260 });
      rouge.forEach((f) => W3.teinte(f, gl.TRIANGLE_STRIP, [.85, .1, .08, .6]));
      if (pn) { W3.mouvant(pn.t, gl.TRIANGLES, [.1, .75, .35, .3]); W3.mouvant(pn.B, gl.TRIANGLE_STRIP, [.1, .85, .4, .8]); }
      if (avecEsp && !pn) esp.forEach((e) => { W3.teinte(e.v, gl.TRIANGLE_STRIP, [...e.c, .16]); W3.teinte(e.h, gl.LINE_STRIP, [...e.c, .9]); });
      tab.hidden = vue !== 'poste'; if (vue === 'poste') { tableau = tableau || D3.poste(tab); tableau({ alt: q.p[2], cap: q.cap - (q.l.tc - q.l.tm), roulis: q.roulis, ass: q.ass, vz: q.vz }); }
      if (film) { film.apres(q, M, W, H); return; }
      etiquettes(q, r); const h = q.p[2], s = q.sol, reste = PTS.find((y) => y.x > X + .05), proche = s == null ? '' : `<span>Sol ${Math.round(s / 10) * 10} ft, ${Math.max(0, Math.round((h - s) / 10) * 10)} ft plus bas</span>`;
      const OK = pn ? pn.F.filter((f) => f.ok) : []; $('.s-mot').hidden = !!pn; $('.s-panne').hidden = !pn;
      if (pn && s != null && h < s + GARDE) info.innerHTML = `<b>Altitude prévue trop basse ici</b><span>${Math.round(h / 10) * 10} ft prévus, sol à ${Math.round(s / 10) * 10} ft : aucun plané possible. Corrige d'abord l'altitude du vol.</span>`;
      else if (pn) info.innerHTML = `<b>Moteur coupé ici, à ${Math.round(h / 10) * 10} ft</b><span>${OK.length ? `À portée : ${OK.slice(0, 3).map((f) => `${esc(f.id)} (${f.d.toFixed(1)} NM)`).join(', ')}` : 'Aucun terrain à portée : choisis un champ dans la zone verte'}</span><span>Finesse ${String(pn.fin).replace('.', ',')}, ${pn.vent ? 'vent prévu compté' : 'vent inconnu, non compté'}${pn.bord ? '. Zone coupée au bord du relief chargé' : ''}</span>`;
      else info.innerHTML = `<b>${esc(q.l.from)} → ${esc(q.l.to)}</b><span>Altitude prévue ${Math.round(h / 10) * 10} ft</span>${proche || '<span>Sol inconnu ici</span>'}${reste ? `<span>${esc(reste.n)} dans ${(reste.x - X).toFixed(reste.x - X < 10 ? 1 : 0)} NM</span>` : ''}${avecEsp ? dedans(q) : ''}${met ? ciel(q) : ''}`; V.dataset.meteo = met ? hm.k : ''; V.dataset.x = X.toFixed(2); affine();
    }
    // nuages, visibilité et pluie prévus au point de route le plus proche, à l'heure de passage : les mêmes valeurs que dans le résultat
    const nb = (v) => Math.round(v / 100) * 100;
    function ciel(q) {
      const i = PM.reduce((m, y, k) => (Math.abs(y.x - X) < Math.abs(PM[m].x - X) ? k : m), 0), w = hm.W[i], base = nb((PM[i].pt.elev || 0) + (w.base || 0)), t = new Date(passe(X)).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
      const n = w.fog ? 'brouillard ou nuages au sol' : w.low == null || (w.low >= 10 && w.base == null) ? 'nuages bas non prévus, à vérifier' : w.low < 10 ? 'pas de nuage bas' : `nuages bas ${Math.round(w.low)} %, base vers ${base} ft`, v = w.vis == null ? 'visibilité non prévue, à vérifier' : `visibilité ${w.vis >= 1e4 ? '10 km ou plus' : `${(w.vis / 1000).toFixed(1).replace('.', ',')} km`}`;
      return `<span class="s-prevu">À ${t} : ${n}, ${v}${w.storm ? ', orage' : w.rr >= .1 ? `, ${w.T != null && w.T <= 1 ? 'neige' : 'pluie'} ${String(w.rr).replace('.', ',')} mm/h` : ''}</span>`;
    }
    // heure de départ choisie : couleur de chaque heure, et ce que la route rencontre
    const NIV = ['favorable', 'à surveiller', 'défavorable'];
    function heure() {
      const g = $('.s-met'), c = g.querySelector('input'), t = $('.s-ciel'), al = $('.s-alerte'); al.hidden = true; $('[data-s="meteo"]').setAttribute('aria-pressed', String(avecMeteo)); g.classList.toggle('s-sans', !avecMeteo);
      if (!hm) { g.querySelector('button').disabled = true; g.querySelector('b').textContent = 'Prévision de la route absente : ciel dessiné sans météo'; return; }
      c.min = 0; c.max = HM.length - 1; c.value = HM.indexOf(hm); const H = new Date(hm.t).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }), txt = `Départ ${H}, ${NIV[hm.lv]}`; g.querySelector('b').innerHTML = `Départ ${H}<small class="s-n${hm.lv}">${NIV[hm.lv]}</small>`; c.setAttribute('aria-valuetext', txt);
      g.querySelector('i').style.background = HM.length < 2 ? '' : `linear-gradient(90deg,${HM.map((h, i) => { const k = ['var(--s-v)', 'var(--s-o)', 'var(--s-r)'][h.lv], n = HM.length - 1, p = (v) => `${Math.max(0, Math.min(100, v / n * 100)).toFixed(1)}%`; return `${k} ${p(i - .5)},${k} ${p(i + .5)}`; }).join(',')})`;
      if (!avecMeteo) { t.textContent = 'Le ciel est une illustration, pas la météo.'; return; }
      const Z = CIEL.route(ROUTE.map((q) => ({ x: q.x, h: q.p[2], sol: q.sol })), PM, hm), lieu = (L) => L.slice(0, 2).map(([u, v]) => (v - u < 1 ? `vers ${Math.round(u)} NM` : `de ${Math.round(u)} à ${Math.round(v)} NM`)).join(', ') + (L.length > 2 ? '…' : ''), trou = hm.W.some((w) => w.vis == null || w.low == null || (w.low >= 10 && w.base == null));
      const D = [Z.relief.length && `Le relief touche les nuages ${lieu(Z.relief)}.`, Z.dans.length && `Ton altitude prévue est dans les nuages ou au-dessus ${lieu(Z.dans)}.`, Z.pres.length && `Moins de 500 ft sous les nuages ${lieu(Z.pres)}.`, trou && 'Prévision incomplète sur la route : à vérifier.'].filter(Boolean);
      al.hidden = !D.length; al.textContent = D.join(' '); t.textContent = 'Nuages bas et visibilité d\'après la prévision ; l\'épaisseur des nuages est dessinée, pas prévue.';
    }
    // espaces où se trouve l'avion à l'altitude prévue : leurs murs sont autour, leur nom peut être hors de l'écran
    const dedans = (q) => { const ft = (t, d) => { const a = PV.parseAlt(t); return a == null ? d : a + (/ASFC|AGL/i.test(t) ? q.sol || 0 : 0); }, L = esp.filter(({ s }) => q.p[2] >= ft(s.lower, 0) && q.p[2] <= ft(s.upper, 1e5) && PV.inPoly([q.la, q.lo], s.poly)); return L.length ? `<span>Dans ${L.map((e) => esc(e.n)).join(' ; ')}</span>` : ''; };
    function etiquettes(q, r) {   // noms des points : les plus proches d'abord, jamais l'un sur l'autre
      const E = (p) => projette(M, [p[0] * MIL, p[1] * MIL, p[2] * PIED]), vus = []; (vue === 'panne' ? panne(q).F.slice(0, 8).map((f) => ({ n: f.ok ? f.id : `${f.id}, ${f.non}`, p: f.p, x: X, c: f.ok ? 's-ok' : 's-rg' })) : PTS.concat(MARQ)).filter((y) => vue === 'haut' || Math.abs(y.x - X) < 16).map((y) => ({ y, s: E(y.p) })).filter((e) => e.s && Math.abs(e.s[0]) < 1 - 80 / r.width && Math.abs(e.s[1]) < .92).sort((a, c) => !!c.y.t - !!a.y.t || a.s[2] - c.s[2])
        .forEach((e) => { const px = (e.s[0] + 1) / 2 * r.width, py = (1 - e.s[1]) / 2 * r.height; if (!vus.some((v) => Math.abs(v[0] - px) < 74 && Math.abs(v[1] - py) < 30)) vus.push([px, py, e.y]); });
      const a = vue === 'haut' || vue === 'panne' ? projette(M, q.m) : null;
      const trait = ([x, y], o) => `<em style="transform:translate(${o.x.toFixed(1)}px,${o.y.toFixed(1)}px) rotate(${Math.atan2(y - o.y, x - o.x).toFixed(3)}rad);width:${Math.hypot(x - o.x, y - o.y).toFixed(1)}px"></em>`;
      // espaces : du plus proche au plus loin, chacun à son premier point libre ; la place d'avant d'abord, pour ne pas sauter d'une image à l'autre
      const bas = r.height - (vue === 'poste' ? tab.offsetHeight : 0), B = [[info.offsetLeft + info.offsetWidth / 2, info.offsetTop + info.offsetHeight / 2, info.offsetWidth, info.offsetHeight], ...vus.map(([x, y, n]) => [x, y - 20, n.n.length * 8 + 20, 26]), ...(a ? [[(a[0] + 1) / 2 * r.width, (1 - a[1]) / 2 * r.height, 18, 18]] : [])];
      V.dataset.espaces = esp.length; const eq = !avecEsp || vue === 'panne' ? [] : esp.map((e) => { const P = e.pts.map((p, i) => { const s = projette(M, p); return s && Math.abs(s[0]) < .98 && s[1] < .98 && (1 - s[1]) / 2 * r.height < bas - 4 ? { i, w: s[2], p: [(s[0] + 1) / 2 * r.width, (1 - s[1]) / 2 * r.height] } : null; }).filter(Boolean), rang = (x) => (e.der && x.i === e.der.n ? -2 : vue === 'haut' && e.milieu && !x.i ? -1 : x.w); return { e, P: P.sort((a, c) => rang(a) - rang(c)), w: Math.min(...P.map((x) => x.w)) }; }).sort((a, c) => a.w - c.w)
        .map(({ e, P }) => { const l = Math.max(e.n.length * 7.6, e.l.length * 5.8) + 18, o = place(P.map((x) => x.p), l, 36, r.width, bas, B, P[0] && e.der && P[0].i === e.der.n ? e.der : null); e.der = o ? { n: P[o.i].i, k: o.k, c: o.c } : null; if (!o) return ''; B.push([o.x, o.y, l, 36]); return `${o.k || o.c ? trait(P[o.i].p, o) : ''}<span class="s-es ${e.k}" style="transform:translate(${o.x.toFixed(1)}px,${o.y.toFixed(1)}px) translate(-50%,-50%)">${esc(e.n)}<small>${esc(e.l)}</small></span>`; }).join('');
      noms.innerHTML = eq + vus.map(([x, y, n]) => `<span class="${n.c || (n.t ? 's-ad' : n.v ? 's-rg' : '')}" style="transform:translate(${x.toFixed(1)}px,${y.toFixed(1)}px) translate(-50%,-130%)">${esc(n.n)}</span>`).join('') + (a ? `<i style="transform:translate(${((a[0] + 1) / 2 * r.width).toFixed(1)}px,${((1 - a[1]) / 2 * r.height).toFixed(1)}px) translate(-50%,-50%)"></i>` : '');
    }
    const redessine = () => { if (!raf && !fini) raf = requestAnimationFrame(boucle); };
    function boucle(t) { raf = 0; if (lit) { const d = dernier ? Math.min(.1, (t - dernier) / 1000) : 0; dernier = t; goutte += d; X = Math.min(TOT, X + d * vit * en(X).l.gs / 3600); curs.value = X / TOT * 1000; if (X >= TOT) lecture(false); } dessine(); if (lit) redessine(); }   // image fixe quand rien ne bouge : pas de batterie dépensée
    const lecture = (on) => { lit = on; dernier = 0; if (on && X >= TOT) X = 0; $('[data-s="lire"]').textContent = on ? 'Pause' : 'Lire'; redessine(); };

    z.addEventListener('click', (e) => { const c = e.target.closest('button'); if (!c) return;
      if (c.dataset.v) { vue = c.dataset.v; if (vue === 'panne') lecture(false); az = inc = 0; zoom = 1; z.querySelectorAll('[data-v]').forEach((y) => y.setAttribute('aria-pressed', String(y === c))); redessine(); }
      else if (c.dataset.s === 'lire') lecture(!lit); else if (c.dataset.s === 'vitesse') { vit = { 5: 20, 20: 60, 60: 150, 150: 5 }[vit]; c.textContent = `× ${vit}`; c.setAttribute('aria-label', `Vitesse : ${vit} fois le temps réel. Changer`); }
      else if (c.dataset.s === 'photo') { avecPhoto = !avecPhoto; A.store.set('tdpPhoto', avecPhoto); c.setAttribute('aria-pressed', String(avecPhoto)); photos(); redessine(); } else if (c.dataset.s === 'espaces') { avecEsp = !avecEsp; c.setAttribute('aria-pressed', String(avecEsp)); redessine(); }
      else if (c.dataset.s === 'meteo') { avecMeteo = !avecMeteo; A.store.set('survolMeteo', avecMeteo); heure(); redessine(); } });
    $('.s-met input').addEventListener('input', (e) => { hm = HM[+e.target.value] || hm; couchesA = null; if (!avecMeteo) avecMeteo = true; heure(); redessine(); });
    curs.addEventListener('input', () => { X = curs.value / 1000 * TOT; redessine(); });
    const doigts = new Map(); let ecart = 0;
    V.addEventListener('pointerdown', (e) => { doigts.set(e.pointerId, [e.clientX, e.clientY]); V.setPointerCapture(e.pointerId); ecart = 0; });
    V.addEventListener('pointermove', (e) => { const p = doigts.get(e.pointerId); if (!p) return; const n = [e.clientX, e.clientY]; doigts.set(e.pointerId, n);
      if (doigts.size === 2) { const [u, w] = [...doigts.values()], d = Math.hypot(u[0] - w[0], u[1] - w[1]); if (ecart) zoom = Math.min(vue === 'suite' ? 14 : 4, Math.max(.35, zoom * ecart / d)); ecart = d; } else { az += (n[0] - p[0]) * (vue === 'poste' ? -.15 : .3); inc = Math.max(-40, Math.min(60, inc + (n[1] - p[1]) * (vue === 'poste' ? .15 : .25))); } redessine(); });
    ['pointerup', 'pointercancel'].forEach((k) => V.addEventListener(k, (e) => { doigts.delete(e.pointerId); ecart = 0; }));
    V.addEventListener('wheel', (e) => { e.preventDefault(); zoom = Math.min(vue === 'suite' ? 14 : 4, Math.max(.35, zoom * Math.exp(e.deltaY * .0015))); redessine(); }, { passive: false });
    V.addEventListener('keydown', (e) => { const k = { ArrowLeft: [-8, 0], ArrowRight: [8, 0], ArrowUp: [0, 5], ArrowDown: [0, -5] }[e.key]; if (!k) return; e.preventDefault(); az += k[0]; inc = Math.max(-40, Math.min(60, inc + k[1])); redessine(); });
    cv.addEventListener('webglcontextlost', (e) => { e.preventDefault(); lecture(false); W3 = null; etat.hidden = false; etat.textContent = 'La vue s\'est arrêtée (mémoire de l\'appareil). Ferme cet écran, puis rouvre-le.'; });
    const RO = new ResizeObserver(redessine); RO.observe(V);

    (async () => {
      await Promise.all(Array.from({ length: 6 }, ouvrier)); if (fini) return;
      if (manque > T.length / 2) { etat.textContent = 'Relief non chargé : vérifie le réseau, puis rouvre cet écran.'; etat.classList.add('s-non'); return; }
      $('[data-s="photo"]').setAttribute('aria-pressed', String(avecPhoto)); try { await construit(); } catch (e) { console.error('survol', e); etat.textContent = 'La vue en 3D n\'a pas pu démarrer sur cet appareil.'; return; }
      if (manque) { etat.classList.add('s-non'); etat.textContent = `Relief incomplet : ${manque} morceau${manque > 1 ? 'x' : ''} sur ${T.length} manque${manque > 1 ? 'nt' : ''} (zones vides).`; } else etat.hidden = true;
      if (fini) return; V.dataset.pret = '1'; if (film) { film.pret({ TOT, en, avion, photos, besoin: () => manquante(), charge: affine, va: (x, o) => { X = x; ({ vue = vue, az = az, inc = inc, zoom = zoom } = o); dessine(); }, cv, fini: () => fini }); return; } heure(); photos(); if (vers) { X = Math.max(0, Math.min(TOT, DEPART[vers.et] + vers.nm)); curs.value = X / TOT * 1000; $('[data-v="poste"]').click(); } else if (matchMedia('(prefers-reduced-motion: reduce)').matches) redessine(); else lecture(true);
    })();
    return () => { fini = true; cancelAnimationFrame(raf); RO.disconnect(); const x = gl.getExtension('WEBGL_lose_context'); if (x) x.loseContext(); };
  };
})();
