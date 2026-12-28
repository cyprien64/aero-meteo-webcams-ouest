/* Tour de piste et arrivée en 3D, partie calculs (aucun affichage) : trajectoires types, relief de l'IGN, champs utilisables autour du terrain et plané moteur coupé.
   Tout est en mètres dans un plan local centré sur le terrain (x vers l'est, y vers le nord). L'écran est dans redesign/tdp.js. */
(function () {
  const G3 = window.AWW_3d; if (!G3) return;
  const R = Math.PI / 180, RT = 6378137, KT = .5144, FT = .3048, NB = 255;
  const merc = (la, lo) => [RT * lo * R, RT * Math.log(Math.tan(Math.PI / 4 + la * R / 2))], cap = (x, y) => (Math.atan2(x, y) / R + 360) % 360, ecart = (a, b) => ((a - b + 540) % 360) - 180;
  // plan local tiré du Mercator des cartes : photo, relief et tracés tombent au même endroit
  function plan(la0, lo0) {
    const c = Math.cos(la0 * R), [mx, my] = merc(la0, lo0);
    return { la0, lo0, c, va: (la, lo) => { const m = merc(la, lo); return [(m[0] - mx) * c, (m[1] - my) * c]; }, geo: (x, y) => [(2 * Math.atan(Math.exp((y / c + my) / RT)) - Math.PI / 2) / R, (x / c + mx) / RT / R] };
  }

  // ---------- trajectoires : un pilote suit des branches droites avec des virages au rayon r
  function suit(W, r, dir0, pas = 12) {
    let [x, y] = W[0], k = 0, h = dir0 ?? Math.atan2(W[1][1] - y, W[1][0] - x); const P = [];
    for (let i = 0; i < 6000; i++) {
      const a = W[k], b = W[k + 1], L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, u = [(b[0] - a[0]) / L, (b[1] - a[1]) / L], s = (x - a[0]) * u[0] + (y - a[1]) * u[1], c = W[k + 2]; P.push({ x, y, cap: (90 - h / R + 720) % 360, k });
      if (c) { const d = Math.abs(Math.atan2(u[0] * (c[1] - b[1]) - u[1] * (c[0] - b[0]), u[0] * (c[0] - b[0]) + u[1] * (c[1] - b[1]))); if (L - s < Math.min(1.6 * r, r * Math.tan(Math.min(1.2, d / 2)))) { k++; continue; } } else if (s >= L) break;
      const v = s + .8 * r; let e = Math.atan2(a[1] + u[1] * v - y, a[0] + u[0] * v - x) - h; e = Math.atan2(Math.sin(e), Math.cos(e)); h += Math.max(-pas / r, Math.min(pas / r, e)); x += Math.cos(h) * pas; y += Math.sin(h) * pas;
    }
    return P;
  }
  const ECART = 1500, RAYON = 450, FINALE = .05;   // vent arrière à 0,8 NM, virages à 20° d'inclinaison environ, descente à 5 %
  /* o : t début de piste, e bout, l longueur, lda, h hauteur du tour de piste (m), cote 1 à gauche ou -1 à droite, vz montée (ft/min), v (kt).
     genre 'tdp' : décollage puis tour complet ; 'verticale' : terrain sans contrôle, verticale à h + 500 ft, descente du côté opposé ; 'direct' : début de vent arrière. d0 : direction d'où l'avion arrive. z : hauteur au-dessus du terrain */
  function trajet(genre, o) {
    const u = [(o.e[0] - o.t[0]) / o.l, (o.e[1] - o.t[1]) / o.l], n = [-u[1] * o.cote, u[0] * o.cote], M = (s, w) => [o.t[0] + u[0] * s + n[0] * w, o.t[1] + u[1] * s + n[1] * w];
    const seuil = o.lda && o.lda < o.l ? o.l - o.lda : 0, Lf = Math.max(1200, Math.min(4000, (o.h / FINALE - ECART) / 2)), roul = Math.min(.6 * (o.l - seuil), 600), pm = (o.vz || 600) / 60 * FT / ((o.v || 75) * KT), leve = Math.min(.55 * o.l, 500);
    const fin = [M(seuil - Lf, ECART), M(seuil - Lf, 0), M(seuil + roul, 0)]; let W, noms, dir = null;
    if (genre === 'tdp') { const x = Math.max(leve + 500 * FT / pm, o.l + 300) + RAYON; W = [M(0, 0), M(x, 0), M(x, ECART), ...fin]; noms = ['Montée initiale', 'Vent traversier', 'Vent arrière', 'Étape de base', 'Finale']; dir = Math.atan2(u[1], u[0]); }
    else {
      const d = [Math.sin(o.d0 * R), Math.cos(o.d0 * R)], m = M(o.l / 2, 0), S = [m[0] + d[0] * 8000, m[1] + d[1] * 8000], w = d[0] * n[0] + d[1] * n[1];
      if (genre === 'verticale') { W = [S, m, M(o.l / 2 - 600, -1800), M(o.l + 400, -1800), M(o.l + 400, ECART), ...fin]; noms = ['Arrivée à la verticale', 'Côté opposé au circuit', 'Descente côté opposé', 'Traversée de l\'axe', 'Vent arrière', 'Étape de base', 'Finale']; }
      else { W = [S, ...(w * 8000 < ECART ? [M(o.l + 600, -1200)] : []), M(o.l + 600, ECART), ...fin]; noms = [...(W.length === 6 ? ['Arrivée', 'Traversée de l\'axe'] : ['Arrivée']), 'Vent arrière', 'Étape de base', 'Finale']; }
    }
    const P = suit(W, RAYON, dir); let d = 0, sv = null, pire = Infinity; const T = M(seuil, 0), mi = M(o.l / 2, 0), z0 = genre === 'verticale' ? o.h + 500 * FT : o.h; let vert = 0, pv = Infinity;
    P.forEach((p, i) => { if (i) d += Math.hypot(p.x - P[i - 1].x, p.y - P[i - 1].y); p.d = d; if (p.k === W.length - 2) { const q = Math.hypot(p.x - T[0], p.y - T[1]); if (q < pire) { pire = q; sv = d; } } if (genre === 'verticale' && p.k < 2) { const q = Math.hypot(p.x - mi[0], p.y - mi[1]); if (q < pv) { pv = q; vert = d; } } });
    P.forEach((p) => { p.z = Math.max(0, Math.min(genre === 'tdp' ? Math.min(o.h, Math.max(0, p.d - leve) * pm) : Math.max(o.h, z0 - Math.max(0, p.d - vert) * .058), p.d < sv ? (sv - p.d) * FINALE : 0)); p.sol = p.z <= 0; p.n = p.sol ? (p.d < leve + 1 && genre === 'tdp' ? 'Décollage' : 'Atterrissage') : noms[p.k]; });
    return { P, long: d, seuil: T, pire };
  }
  console.assert((() => {
    const o = { t: [0, 0], e: [0, 1000], l: 1000, lda: 800, h: 305, cote: 1 }, a = trajet('tdp', o), x = a.P.map((p) => p.x), vb = a.P.filter((p) => p.n === 'Vent arrière'), dr = trajet('tdp', { ...o, cote: -1 });
    const bon = (q) => q.pire < 8 && q.P.length < 5000 && q.P[q.P.length - 1].z === 0 && Math.abs(ecart(q.P[q.P.length - 1].cap, 0)) < 3;
    return bon(a) && Math.min(...x) < -1400 && Math.max(...x) < 60 && Math.max(...dr.P.map((p) => p.x)) > 1400 && Math.max(...a.P.map((p) => p.z)) === 305 && Math.abs(ecart(vb[vb.length >> 1].cap, 180)) < 3
      && Math.abs(Math.hypot(a.seuil[0], a.seuil[1] - 200)) < 1e-6 && [0, 45, 90, 135, 180, 225, 270, 315].every((d0) => bon(trajet('verticale', { ...o, d0 })) && bon(trajet('direct', { ...o, d0 })) && trajet('verticale', { ...o, d0 }).P[0].z > 450);
  })(), 'trajet : circuit à gauche ou à droite, axe tenu en finale, arrivée de tous les côtés');

  // ---------- relief : grilles de l'IGN ; hors de France ou en mer, tuiles d'altitude mondiales (moins fines)
  async function lisGrille(pl, demi) {
    const [mx, my] = merc(pl.la0, pl.lo0), d = demi / pl.c, g = { demi, H: new Float32Array(NB * NB).fill(NaN), ign: false };
    try {
      const r = await fetch(`https://data.geopf.fr/wms-r/wms?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&STYLES=&CRS=EPSG:3857&BBOX=${mx - d},${my - d},${mx + d},${my + d}&LAYERS=ELEVATION.ELEVATIONGRIDCOVERAGE.HIGHRES&WIDTH=${NB}&HEIGHT=${NB}&FORMAT=image/x-bil;bits=32`, { signal: AbortSignal.timeout(20000) });
      const b = r.ok ? await r.arrayBuffer() : null; if (b && b.byteLength === NB * NB * 4) { const v = new DataView(b); for (let i = 0; i < NB * NB; i++) { const z = v.getFloat32(i * 4, true); if (z > -500 && z < 9000) g.H[i] = z; } g.ign = true; }
    } catch (e) { console.warn('relief IGN', e.message); }
    if (g.H.some(Number.isNaN)) await comble(pl, g);
    return g;
  }
  const centre = (g, i) => ((i + .5) / NB * 2 - 1) * g.demi;
  async function comble(pl, g) {
    const { lisTuile, tx, ty } = G3, z = g.demi > 8000 ? 11 : 12, N = 64, besoin = new Set(), V = [];
    for (let j = 0; j < NB; j++) for (let i = 0; i < NB; i++) if (Number.isNaN(g.H[j * NB + i])) { const [la, lo] = pl.geo(centre(g, i), -centre(g, j)), X = tx(lo, z) * N - .5, Y = ty(la, z) * N - .5; V.push([j * NB + i, X, Y]); for (const a of [0, 1]) for (const b of [0, 1]) besoin.add(`${Math.floor((Math.floor(X) + a) / N)}/${Math.floor((Math.floor(Y) + b) / N)}`); }
    const T = new Map(); await Promise.all([...besoin].map(async (k) => { const [x, y] = k.split('/'); try { T.set(k, await lisTuile(z, +x, +y)); } catch (e) { console.warn('relief', e.message); } }));
    const h = (X, Y) => { const t = T.get(`${Math.floor(X / N)}/${Math.floor(Y / N)}`); return t ? Math.max(0, t[(Y - Math.floor(Y / N) * N) * N + X - Math.floor(X / N) * N]) : NaN; };
    V.forEach(([k, X, Y]) => { const x = Math.floor(X), y = Math.floor(Y), a = X - x, b = Y - y; g.H[k] = (h(x, y) * (1 - a) + h(x + 1, y) * a) * (1 - b) + (h(x, y + 1) * (1 - a) + h(x + 1, y + 1) * a) * b; });
  }
  // altitude du sol (m) dans la grille la plus fine ; NaN : inconnue
  const lit = (g, x, y) => { const X = (x / g.demi + 1) / 2 * NB - .5, Y = (1 - y / g.demi) / 2 * NB - .5, i = Math.floor(X), j = Math.floor(Y); if (i < 0 || j < 0 || i >= NB - 1 || j >= NB - 1) return null; const a = X - i, b = Y - j, H = g.H, k = j * NB + i; return (H[k] * (1 - a) + H[k + 1] * a) * (1 - b) + (H[k + NB] * (1 - a) + H[k + NB + 1] * a) * b; };
  const solDe = (G) => (x, y) => { for (const g of G) { const z = lit(g, x, y); if (z != null) return z; } return NaN; };
  // maillage d'une grille ; creux : demi-côté de la grille plus fine posée au milieu
  function maille(g, creux) {
    const P = new Float32Array(NB * NB * 3), Q = new Float32Array(NB * NB * 3), I = [], p2 = 4 * g.demi / NB, H = g.H, z = (i, j, v) => { const q = H[Math.max(0, Math.min(NB - 1, j)) * NB + Math.max(0, Math.min(NB - 1, i))]; return Number.isNaN(q) ? v : q; };
    for (let j = 0; j < NB; j++) for (let i = 0; i < NB; i++) { const k = (j * NB + i) * 3, v = H[j * NB + i]; P[k] = centre(g, i); P[k + 1] = -centre(g, j); P[k + 2] = v; const q = G3.norme([(z(i - 1, j, v) - z(i + 1, j, v)) / p2, (z(i, j + 1, v) - z(i, j - 1, v)) / p2, 1]); Q[k] = q[0]; Q[k + 1] = q[1]; Q[k + 2] = q[2]; }
    const pas = 2 * g.demi / NB, dedans = (i, j) => creux && Math.max(Math.abs(centre(g, i)), Math.abs(centre(g, i + 1)), Math.abs(centre(g, j)), Math.abs(centre(g, j + 1))) < creux - pas * 1.2;
    for (let j = 0; j < NB - 1; j++) for (let i = 0; i < NB - 1; i++) { const a = j * NB + i; if (dedans(i, j) || Number.isNaN(H[a] + H[a + 1] + H[a + NB] + H[a + NB + 1])) continue; I.push(a, a + NB, a + 1, a + 1, a + NB, a + NB + 1); }
    return { P, Q, I: new Uint16Array(I) };
  }
  console.assert((() => { const g = { demi: 2550, H: Float32Array.from({ length: NB * NB }, (_, k) => 100 + (k % NB)) }, m = maille(g, 0), t = maille(g, 1000), pl = plan(43.38, -.42), q = pl.geo(...pl.va(43.5, -.3)), e = pl.va(43.38 + 1 / 60, -.42);
    return Math.abs(lit(g, centre(g, 100), 0) - 200) < 1e-3 && Math.abs(lit(g, centre(g, 100) + 10, 50) - 200.5) < 1e-3 && lit(g, 9000, 0) === null && m.I.length === 254 * 254 * 6 && t.I.length < m.I.length && m.Q[0] < 0 && Math.abs(q[0] - 43.5) < 1e-9 && Math.abs(q[1] + .3) < 1e-9 && Math.abs(e[1] - 1855) < 4; })(), 'relief : lecture, maillage, plan local');

  // ---------- champs : parcelles agricoles déclarées (IGN, RPG), plus longue bande droite de 40 m de large
  const LARGE = 40, COURT = 350;
  function bande(A) {
    let best = null;
    for (let d = 0; d < 180; d += 10) {
      const c = Math.cos(d * R), s = Math.sin(d * R), B = A.map(([x, y]) => [x * c + y * s, y * c - x * s]), ys = B.map((p) => p[1]), y0 = Math.min(...ys), y1 = Math.max(...ys), pas = Math.max(15, (y1 - y0 - LARGE) / 12);
      const coupe = (y) => { const X = []; for (let i = 0, j = B.length - 1; i < B.length; j = i++) if ((B[i][1] > y) !== (B[j][1] > y)) X.push(B[i][0] + (y - B[i][1]) * (B[j][0] - B[i][0]) / (B[j][1] - B[i][1])); return X.sort((p, q) => p - q); };
      for (let y = y0 + LARGE / 2 + 1; y <= y1 - LARGE / 2 - 1; y += pas) {
        let I = [[-1e9, 1e9]]; for (const v of [y - LARGE / 2, y - LARGE / 4, y, y + LARGE / 4, y + LARGE / 2]) { const X = coupe(v), N = []; for (const [a, b] of I) for (let k = 0; k + 1 < X.length; k += 2) { const p = Math.max(a, X[k]), q = Math.min(b, X[k + 1]); if (q > p) N.push([p, q]); } I = N; if (!I.length) break; }
        for (const [a, b] of I) if (!best || b - a > best.L) best = { L: b - a, a: [a * c - y * s, a * s + y * c], b: [b * c - y * s, b * s + y * c] };
      }
    }
    return best && best.L < 1e6 ? best : null;
  }
  // rang 0 : le plus sûr ; 2 : culture sans doute haute à cette saison ; null : à éviter (vigne, verger, serre, lande…). La culture est celle déclarée une année passée : elle a pu changer
  function culture(groupe, mois) {
    const g = +groupe, ete = (a, b) => mois >= a && mois <= b;
    if (g === 18) return [0, 'prairie permanente']; if (g === 19) return [0, 'prairie semée']; if (g === 11) return [1, 'jachère']; if (g === 16 || g === 15) return [1, 'fourrage'];
    if (g === 2) return ete(6, 10) ? [2, 'maïs, sans doute haut'] : [1, 'maïs, sans doute ras']; if (g === 6) return ete(6, 9) ? [2, 'tournesol, sans doute haut'] : [1, 'tournesol, sans doute ras'];
    if (g === 5) return ete(3, 7) ? [2, 'colza, sans doute haut'] : [1, 'colza, sans doute ras']; if (g === 1 || g === 3 || g === 4) return ete(5, 7) ? [2, 'céréales, sans doute hautes'] : [1, 'céréales, sans doute basses'];
    return g >= 7 && g <= 9 ? [1, 'culture basse'] : null;
  }
  // un segment passe dans le rectangle [-m, L+m] × [-l, l] de la bande
  function coupeBande(c, p, q, m = 150, l = 60) {
    const u = [(c.b[0] - c.a[0]) / c.L, (c.b[1] - c.a[1]) / c.L], T = ([x, y]) => [(x - c.a[0]) * u[0] + (y - c.a[1]) * u[1], (y - c.a[1]) * u[0] - (x - c.a[0]) * u[1]], a = T(p), b = T(q); let t0 = 0, t1 = 1;
    for (const [i, lo, hi] of [[0, -m, c.L + m], [1, -l, l]]) { const d = b[i] - a[i]; if (!d) { if (a[i] < lo || a[i] > hi) return false; continue; } const x = (lo - a[i]) / d, y = (hi - a[i]) / d; t0 = Math.max(t0, Math.min(x, y)); t1 = Math.min(t1, Math.max(x, y)); }
    return t0 <= t1;
  }
  console.assert((() => { const r = bande([[0, 0], [600, 0], [600, 100], [0, 100]]), L = bande([[0, 0], [500, 0], [500, 60], [60, 60], [60, 500], [0, 500]]), c = { a: [0, 0], b: [500, 0], L: 500 };
    return Math.abs(r.L - 600) < 30 && Math.abs(L.L - 500) < 25 && bande([[0, 0], [600, 0], [600, 20], [0, 20]]).L < 50 && coupeBande(c, [250, -300], [250, 300]) && coupeBande(c, [-100, -300], [-100, 300]) && !coupeBande(c, [900, -300], [900, 300]) && !coupeBande(c, [0, 200], [500, 200])
      && culture('2', 8)[0] === 2 && culture('2', 1)[0] === 1 && culture('18', 8)[0] === 0 && culture('21', 1) === null; })(), 'champs : bande utile, cultures, ligne électrique en travers');

  const wfs = async (pl, nom, demi, max = 5000) => {
    const [la0, lo0] = pl.geo(-demi, -demi), [la1, lo1] = pl.geo(demi, demi), r = await fetch(`https://data.geopf.fr/wfs/ows?SERVICE=WFS&VERSION=2.0.0&REQUEST=GetFeature&TYPENAMES=${nom}&OUTPUTFORMAT=application/json&SRSNAME=EPSG:4326&COUNT=${max}&BBOX=${la0.toFixed(5)},${lo0.toFixed(5)},${la1.toFixed(5)},${lo1.toFixed(5)},urn:ogc:def:crs:EPSG::4326`, { signal: AbortSignal.timeout(25000) });
    if (!r.ok) throw new Error(`IGN ${r.status}`); const F = (await r.json()).features; if (!Array.isArray(F)) throw new Error('réponse IGN illisible'); return F;
  };
  // lignes à haute tension : [[x, y, altitude du câble ou null]…] ; mâts et cheminées signalés par l'IGN
  async function obstacles(pl, demi) {
    const [l, c] = await Promise.all([wfs(pl, 'BDTOPO_V3:ligne_electrique', demi), wfs(pl, 'BDTOPO_V3:construction_ponctuelle', demi)]), pts = (C) => C.map(([lo, la, z]) => [...pl.va(la, lo), z > -100 ? z : null]);
    return { lignes: l.flatMap((f) => (f.geometry.type === 'MultiLineString' ? f.geometry.coordinates : [f.geometry.coordinates]).map(pts)), mats: c.filter((f) => /antenne|cheminée|éolienne|autre construction élevée|torchère/i.test(f.properties.nature || '')).map((f) => { const g = f.geometry.type === 'MultiPoint' ? f.geometry.coordinates[0] : f.geometry.coordinates; return { p: pl.va(g[1], g[0]), n: f.properties.nature, h: +f.properties.hauteur || null }; }) };
  }
  async function champs(pl, demi, sol, lignes, mois = new Date().getMonth() + 1) {
    const F = await wfs(pl, 'RPG.LATEST:parcelles_graphiques', demi), out = [];
    for (const f of F) {
      const k = culture(f.properties.code_group, mois); if (!k || !(f.properties.surf_parc >= 1.4)) continue;
      const g = f.geometry; for (const po of g.type === 'MultiPolygon' ? g.coordinates : [g.coordinates]) {
        const tour = po[0].map(([lo, la]) => pl.va(la, lo)), b = bande(tour); if (!b || b.L < COURT) continue;
        const za = sol(...b.a), zb = sol(...b.b), pente = (zb - za) / b.L * 100; if (Number.isNaN(pente) || Math.abs(pente) > 8) continue;
        if (lignes.some((l) => l.some((q, i) => i && coupeBande(b, l[i - 1], q)))) continue;
        out.push({ ...b, tour, za, zb, pente, rang: k[0], txt: k[1], c: [(b.a[0] + b.b[0]) / 2, (b.a[1] + b.b[1]) / 2], cap: cap(b.b[0] - b.a[0], b.b[1] - b.a[1]) });
      }
    }
    return out;
  }

  // ---------- plané moteur coupé : hauteur qui reste (m) en arrivant sur c ; négatif : hors de portée
  // o : x, y, z (altitude, m), cap, v (m/s), fin (finesse), vent [vers l'est, vers le nord] (m/s) ; max : virage permis (°) ; capF : cap d'atterrissage
  const RV = 250, PERTE = .85;   // virage à 30° d'inclinaison environ, finesse réduite en virage
  function plane(o, c, zc, sol, max = 360, capF = null) {
    const th = (90 - o.cap) * R; let best = null;
    for (const s of [1, -1]) {   // virage à gauche, puis à droite
      const C = [o.x - s * Math.sin(th) * RV, o.y + s * Math.cos(th) * RV], dx = c[0] - C[0], dy = (c[1] - C[1]) * s, D = Math.hypot(dx, dy); if (D <= RV) continue;
      const arc = ((Math.atan2(dy, dx) - Math.acos(RV / D) - (s * th - Math.PI / 2)) % (2 * Math.PI) + 4 * Math.PI) % (2 * Math.PI), a = arc > 2 * Math.PI - 1e-6 ? 0 : arc; if (!best || a < best.a) best = { a, s, T: Math.sqrt(D * D - RV * RV), C, th };
    }
    if (!best || best.a / R > max) return -Infinity;
    const b = best.s * best.th - Math.PI / 2 + best.a, q = [best.C[0] + RV * Math.cos(b), best.C[1] + best.s * RV * Math.sin(b)], u = [(c[0] - q[0]) / (best.T || 1), (c[1] - q[1]) / (best.T || 1)], k = Math.max(.3, (o.v + o.vent[0] * u[0] + o.vent[1] * u[1]) / o.v);
    const z1 = o.z - 4 * o.v / o.fin - best.a * RV / (o.fin * PERTE), p = 1 / (o.fin * k);   // quatre secondes pour réagir
    for (let i = 0; i < 8; i++) { const d = best.T * i / 8, z = sol(q[0] + u[0] * d, q[1] + u[1] * d); if (Number.isNaN(z) || z1 - d * p < z + 15) return -Infinity; }
    return z1 - best.T * p - (capF == null ? 0 : Math.abs(ecart(cap(u[0], u[1]), capF)) * R * RV / (o.fin * PERTE)) - zc;
  }
  // limite atteignable au sol, tous les 10°
  function portee(o, sol, max) {
    const P = []; for (let a = 0; a < 360; a += 10) { if (Math.abs(ecart(a, o.cap)) > max) continue; const d = [Math.sin(a * R), Math.cos(a * R)]; let lo = 0, hi = 12000; for (let i = 0; i < 9; i++) { const m = (lo + hi) / 2, c = [o.x + d[0] * m, o.y + d[1] * m], z = sol(...c); if (!Number.isNaN(z) && plane(o, c, z, sol, 360) > 0) lo = m; else hi = m; } P.push([o.x + d[0] * lo, o.y + d[1] * lo, a]); }
    return P.sort((p, q) => ecart(p[2], o.cap) - ecart(q[2], o.cap)).map((p) => p.slice(0, 2));
  }
  /* où se poser d'ici. L : champs ; pistes : [{ a, b, cap, nom }] proposées seulement si piste est vrai. Sous 500 ft : droit devant, 45° au plus de chaque côté, jamais de demi-tour, et pas de champ que l'on survolerait trop haut. */
  // besoin : distance d'atterrissage de l'avion sur herbe depuis 15 m ; null : inconnue
  // trop : arrivée trop haute sans pouvoir tourner. Volets et glissade ramènent la finesse vers 65 % au mieux. shortcut: 65 % est une hypothèse commune, à remplacer par la finesse volets sortis du manuel si elle est saisie un jour
  const trop = (o, p, m) => m > 15 + Math.max(0, Math.hypot(p[0] - o.x, p[1] - o.y) - 4 * o.v) * (1 / .65 - 1) / o.fin;
  function secours(o, L, sol, { hauteur, pistes = [], piste = false, besoin = null }) {
    const max = hauteur < 500 * FT ? 45 : 360, out = [];
    for (const f of L) {
      if (Math.hypot(f.c[0] - o.x, f.c[1] - o.y) > o.fin * hauteur * 1.6 + 600) continue;
      for (const [a, b, z, k] of [[f.a, f.b, f.za, f.cap], [f.b, f.a, f.zb, (f.cap + 180) % 360]]) {
        const monte = k === f.cap ? f.pente : -f.pente; if (monte < -3 || (max < 90 && Math.abs(ecart(k, o.cap)) > 60)) continue;   // jamais en descente
        // le début du champ d'abord ; trop loin, on entre plus avant, tant qu'il reste une longueur utile
        let m = -Infinity, L = f.L, p = a, vert = 0; for (const e of [0, .25, .5]) { L = f.L * (1 - e); if (L < COURT) break; p = [a[0] + (b[0] - a[0]) * e, a[1] + (b[1] - a[1]) * e]; vert = Math.abs(ecart(cap(p[0] - o.x, p[1] - o.y), o.cap)); m = vert > max ? -Infinity : plane(o, p, z, sol, max, k); if (max < 90 && trop(o, p, m)) m = -Infinity; if (m >= 15) break; }
        if (!(m >= 15) || L < COURT) continue;   // 50 ft au moins en y entrant
        const face = -(o.vent[0] * Math.sin(k * R) + o.vent[1] * Math.cos(k * R)) / KT, court = besoin != null && L < besoin * (1 - Math.min(0, monte) * .05);
        out.push({ f, a: p, b, L, cap: k, m, face, monte, court, note: Math.min(L, 900) - (court ? 500 : 0) - 250 * f.rang + 12 * Math.max(-15, Math.min(15, face)) + Math.min(m, 150) * .8 + 25 * Math.max(-6, Math.min(4, monte)) - (max < 90 ? 4 * vert : 0) });
      }
    }
    const vus = new Set(), C = out.sort((x, y) => y.note - x.note).filter((x) => !vus.has(x.f) && vus.add(x.f));
    // le vent arrière allonge l'atterrissage et pousse hors de la piste : longueur ramenée de 5 % par nœud, plus de 10 kt en dernier
    const utile = (p) => p.L / (1 + .05 * Math.max(0, -p.face)) - (p.face < -10 ? 1e5 : 0);
    // piste longue : on peut toucher plus loin que le seuil, s'il reste 600 m
    const Pi = piste ? pistes.flatMap((p) => { const l = Math.hypot(p.b[0] - p.a[0], p.b[1] - p.a[1]); for (const e of [0, .25, .5, .75]) { if (e && l * (1 - e) < 600) break; const a = [p.a[0] + (p.b[0] - p.a[0]) * e, p.a[1] + (p.b[1] - p.a[1]) * e], z = sol(...a), m = plane(o, a, z, sol, 360, p.cap); if (m >= 30) { const face = -(o.vent[0] * Math.sin(p.cap * R) + o.vent[1] * Math.cos(p.cap * R)) / KT; return [{ ...p, a, m, face, L: l * (1 - e) }]; } } return []; }).sort((x, y) => utile(y) - utile(x)) : [];
    return { champs: C, pistes: Pi, max };
  }
  console.assert((() => {
    const sol = () => 0, o = { x: 0, y: 0, z: 300, cap: 0, v: 38, fin: 9, vent: [0, 0] }, dev = plane(o, [0, 1500], 0, sol), der = plane(o, [0, -1500], 0, sol), f = { a: [0, 900], b: [0, 1500], c: [0, 1200], L: 600, cap: 0, za: 0, zb: 0, pente: 0, rang: 0 }, g = { ...f, a: [0, -900], b: [0, -1500], c: [0, -1200], cap: 180 };
    const bas = secours({ ...o, z: 140 }, [f, g], sol, { hauteur: 140, pistes: [{ a: [0, -900], b: [0, -1700], cap: 180 }] }), haut = secours(o, [f, g], sol, { hauteur: 300 });
    return Math.abs(dev - (300 - 4 * 38 / 9 - 1500 / 9)) < 1 && der < dev - 80 && plane({ ...o, vent: [0, -10] }, [0, 1500], 0, sol) < dev && plane(o, [0, 1500], 0, (x, y) => (y > 600 && y < 900 ? 400 : 0)) === -Infinity
      && bas.champs.length === 1 && bas.champs[0].f === f && !bas.pistes.length && haut.champs.length === 2 && secours(o, [], sol, { hauteur: 300, piste: true, pistes: [{ a: [0, 3400], b: [0, 600], cap: 180 }] }).pistes.map((p) => Math.round(p.L)).join() === '700' && secours({ ...o, vent: [0, 12] }, [], sol, { hauteur: 300, piste: true, pistes: [{ a: [0, 1200], b: [0, 3200], cap: 0, nom: 'arr' }, { a: [800, 900], b: [800, 100], cap: 180, nom: 'face' }] }).pistes[0].nom === 'face'
      && !secours({ ...o, z: 140 }, [{ ...f, a: [0, 100], b: [0, 500], c: [0, 300], L: 400 }], sol, { hauteur: 140 }).champs.length && haut.champs.every((x) => !x.court) && secours(o, [f], sol, { hauteur: 300, besoin: 740 }).champs[0].court && !secours(o, [{ ...f, pente: -6 }], sol, { hauteur: 300 }).champs.some((x) => x.monte < 0)
      && secours({ ...o, z: 20 }, [f, g], sol, { hauteur: 20 }).champs.length === 0 && portee(o, sol, 360).length === 36;
  })(), 'panne : plané, vent, relief, pas de demi-tour en dessous de 500 ft');

  window.AWW_piste3d = { plan, trajet, lisGrille, solDe, maille, obstacles, champs, secours, portee, cap, ecart, KT, FT, merc, COURT };
})();
