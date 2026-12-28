/* Préparation de vol — vol en vallée : la place pour un demi-tour, lue dans le relief de chaque côté de la route, la montée avant chaque passage,
 * et la route de mauvais temps gardée avec le trajet. Chargé après prep-montagne.js ; écran : redesign/vallee.js. */
(() => {
  'use strict';
  const A = window.AWW, PV = A && A.prep;
  if (!PV) return;
  const { destPt, distNm, store, tuilesAlt } = PV;
  const NM = 1852, PAS = .25, COTE = 2, DL = .08, VOISIN = 3, SOL = 500;   // NM : pas le long de la route, portée et pas de chaque côté, voisinage des terrains non jugé ; ft gardés au-dessus du relief
  const nb = (x) => Math.round(x).toLocaleString('fr-FR');

  // ---------- largeur d'un demi-tour (m) : diamètre du virage + dérive pendant le demi-tour (vent dans le mauvais sens) + 150 m du versant
  // vitesse vraie en kt ; au moins 10 kt de travers comptés (vent de vallée non prévu), 20 kt si le vent est inconnu
  function demiTour(tas, incl, travers) {
    const V = tas * .5144, r = V * V / (9.81 * Math.tan(incl * Math.PI / 180)), w = travers == null ? 20 : Math.max(10, Math.abs(travers));
    return { r, w, besoin: Math.ceil((2 * r + w * .5144 * Math.PI * r / V + 150) / 10) * 10 };
  }
  console.assert(Math.round(demiTour(90, 30, 0).r) === 378 && demiTour(90, 30, 0).besoin === 1040 && demiTour(90, 30, null).besoin > 1160 && demiTour(90, 45, 0).besoin < demiTour(90, 30, 0).besoin && demiTour(120, 30, 0).besoin === 1680, 'demiTour', demiTour(90, 30, 0));
  const reglage = () => { const r = store.get('vallee', {}); return { incl: r.incl >= 20 && r.incl <= 45 ? r.incl : 30, vit: r.vit >= 50 && r.vit <= 160 ? r.vit : null }; };

  // altitude prévue à une distance du départ, montée et descente comprises
  function altiPrevue(b, along) {
    const L = b._chemin || (b._chemin = PV.flightPath(b, b.legs.map((l) => l.ft || b.f.ft)));
    for (let i = 1; i < L.length; i++) if (along <= L[i][0]) { const [x0, y0] = L[i - 1], [x1, y1] = L[i]; return x1 > x0 ? y0 + (y1 - y0) * (along - x0) / (x1 - x0) : y1; }
    return L[L.length - 1][1];
  }

  // place libre de chaque côté (m) à une altitude : jusqu'au premier relief qui monte à moins de 500 ft ; S : altitudes du sol (ft) de gauche à droite, le milieu est la route
  function libre(S, alt) {
    const c = (S.length - 1) / 2, cote = (s) => { for (let k = 0; k <= c; k++) if (S[c + s * k] + SOL > alt) return { d: Math.max(0, k - 1) * DL * NM, mur: true }; return { d: c * DL * NM, mur: false }; };
    if (S[c] + SOL > alt) return { g: 0, d: 0, mur: 2, bloque: true };
    const g = cote(-1), d = cote(1); return { g: g.d, d: d.d, mur: +g.mur + +d.mur, bloque: false };
  }
  console.assert((() => { const S = [9e3, 9e3, 1e3, 1e3, 1e3, 1e3, 1e3, 1e3, 9e3], q = libre(S, 5000), o = libre([1e3, 1e3, 1e3, 1e3, 9e3], 5000), z = libre([1e3, 1e3, 4600, 1e3, 1e3], 5000); return q.mur === 2 && Math.round(q.g / DL / NM) === 2 && Math.round(q.d / DL / NM) === 3 && o.mur === 1 && z.bloque && z.g === 0; })(), 'libre');

  /* juge la route : P = [{ along, alt, S, w (vent de travers, kt), tas }] ; rend les endroits où le demi-tour ne passe pas, et le dernier point où il passe encore.
     Un passage court (1,5 NM au plus), franchi avec la marge d'une crête, est un col : on décide avant, ce n'est pas un piège. */
  // dernier point, à `but` NM ou avant, où le demi-tour passe. Un trou dans les points lus : relief bas, on peut y tourner, sauf autour d'un terrain (`pres`), non jugé. null : aucun
  function recule(X, i, but) {
    for (let j = i; j >= 0; j--) {
      if (X[j].along <= but && X[j].ok) return X[j].along;
      const av = j ? X[j - 1].along : -1, t = Math.min(but, X[j].along - PAS);
      if (X[j].along - av > PAS * 1.5 && t > av) { if (X[j].pres) return null; if (t >= 0) return t; }
    }
    return null;
  }
  // col : passage court franchi avec sa marge ; des cols qui s'enchaînent sont une vallée étroite. L : [{ from, to }] dans l'ordre, reçoit `col`
  function cols(L, marge) {
    L.forEach((k) => { k.col = k.to - k.from <= 1.5 && marge(k); });
    for (let i = 0; i < L.length;) { let j = i; while (L[j + 1] && L[j + 1].from - L[j].to <= 1) j++; if (L[j].to - L[i].from > 1.5) for (let n = i; n <= j; n++) L[n].col = false; i = j + 1; }
  }
  function juge(P, R, marge = 2000) {
    const X = P.map((p) => { const t = demiTour(R.vit || p.tas, R.incl, p.w), l = libre(p.S, p.alt); return { ...p, ...l, L: l.g + l.d, besoin: t.besoin, devant: (t.r + (R.vit || p.tas) * .5144 * 5) / NM }; });   // devant : place pour réagir (5 s) et tourner
    X.forEach((x, i) => { let m = x.L; for (let j = i + 1; j < X.length && X[j].along <= x.along + x.devant && X[j].along - X[j - 1].along < 1; j++) m = Math.min(m, X[j].L); x.mini = m; x.ok = m >= x.besoin; });
    const ko = []; let cur = null;
    for (const [i, x] of X.entries()) {
      if (cur && x.along - cur.to > 1) cur = null;
      if (x.ok) { cur = null; continue; }
      const av = ko[ko.length - 1], v30 = (R.vit || x.tas) / 120;
      if (!cur) ko.push(cur = { from: x.along, to: x.along, L: x.mini, besoin: x.besoin, alt: x.alt, sousPied: 1e9, bloque: false, dernier: recule(X, i, x.along - PAS - v30) });
      if (cur !== av && av && cur.dernier != null && cur.dernier < av.from && cur.dernier > av.from - PAS - v30) cur.dernier = av.dernier;   // à moins de 30 s du passage d'avant : c'est le même dernier demi-tour   // 30 s de vol pour décider
      cur.to = x.along; cur.L = Math.min(cur.L, x.mini); cur.besoin = Math.max(cur.besoin, x.besoin); cur.alt = Math.min(cur.alt, x.alt); cur.bloque = cur.bloque || x.bloque; cur.sousPied = Math.min(cur.sousPied, x.alt - x.S[(x.S.length - 1) / 2]);
    }
    cols(ko, (k) => !k.bloque && k.sousPied >= marge);
    return { P: X, ko, vallee: X.filter((x) => x.mur === 2).length * PAS };
  }
  console.assert((() => {
    const N = 51, large = Array(N).fill(1000), etroit = Array.from({ length: N }, (_, i) => (Math.abs(i - 25) > 3 ? 9000 : 1000)), col = etroit.map((x) => (x === 1000 ? 2500 : x)), p = (S, i) => ({ along: i * .25, alt: 5000, S, w: 0, tas: 100 }), R = { incl: 30, vit: null };
    const a = juge(Array.from({ length: 40 }, (_, i) => p(large, i)), R), b = juge(Array.from({ length: 40 }, (_, i) => p(i >= 20 ? etroit : large, i)), R), c = juge(Array.from({ length: 40 }, (_, i) => p(i >= 20 && i < 22 ? col : large, i)), R), d = juge(Array.from({ length: 40 }, (_, i) => p(i >= 20 && i < 22 ? col : large, i)), R, 3000);
    return !a.ko.length && a.vallee === 0 && b.ko.length === 1 && !b.ko[0].col && b.ko[0].from < 5 && b.ko[0].dernier < b.ko[0].from && b.vallee === 5 && c.ko.length === 1 && c.ko[0].col && !d.ko[0].col
      && (() => { const m = (rouge, q) => juge(Array.from({ length: 40 }, (_, i) => ({ ...p(rouge(i) ? etroit : large, i), ...(q && !i ? q : {}) })), R).ko, e = m((i) => (i >= 16 && i < 20) || i > 21), f = m((i) => i < 2 || i > 4, { pres: true }), g = m((i) => i > 1), h = m((i) => i > 1, { pres: true }), s = juge(Array.from({ length: 40 }, (_, i) => p(i > 9 && i < 34 && i % 4 < 2 ? col : large, i)), R).ko;
        return e.length === 2 && e[1].dernier < e[0].from && e[1].dernier === e[0].dernier && f[1].dernier === null && g[0].dernier === null && h[0].dernier === null && s.length > 3 && s.every((k) => !k.col); })();
  })(), 'juge : large, vallée étroite, col');

  // lit le relief de chaque côté de la route, seulement sur les branches où il monte à hauteur du vol
  async function lis(b, lit = tuilesAlt) {
    const Q = [], autour = [], bouts = [b.legs[0].a, b.legs[b.legs.length - 1].b]; let acc = 0;
    for (const lg of b.legs) {
      const ft = lg.ft || b.f.ft, bas = Math.min(altiPrevue(b, acc), altiPrevue(b, acc + lg.dist), ft), sommet = lg.safe ? lg.safe.terrain : 1e9;
      if (sommet + SOL > bas && sommet >= 1500) for (let d = 0; d < lg.dist; d += PAS) {
        const p = destPt(lg.a, lg.tc, d); const pres = bouts.some((q) => distNm(p, q) < VOISIN), dernier = Q[Q.length - 1];
        const alt = altiPrevue(b, acc + d); if (sommet + SOL <= alt) continue;
        const w = lg.wind && lg.wind.spd != null ? lg.wind.spd * Math.sin((lg.wind.dir - lg.tc) * Math.PI / 180) : null;
        if (pres) autour.push({ along: acc + d, p, tc: lg.tc, alt }); else Q.push({ along: acc + d, p, tc: lg.tc, alt, w, tas: b.f.tas, pres: !!autour.length && autour[autour.length - 1].along > (dernier ? dernier.along : -1) });
      }
      acc += lg.dist;
    }
    const T = [...Q, ...autour]; if (!T.length) return { brut: [], autour: 0 };
    const n = Math.round(COTE / DL), pts = T.flatMap((q) => Array.from({ length: 2 * n + 1 }, (_, i) => (i === n ? q.p : destPt(q.p, q.tc + (i < n ? -90 : 90), Math.abs(i - n) * DL)))), el = await lit(pts, 1);
    const L = T.map((q, k) => ({ ...q, S: el.slice(k * (2 * n + 1), (k + 1) * (2 * n + 1)).map((m) => Math.round(m * 3.281)) }));
    return { brut: L.slice(0, Q.length), autour: L.slice(Q.length).filter((q) => libre(q.S, Math.max(q.alt, q.S[n] + 1000)).mur === 2).length * PAS };   // autour : NM près des terrains, entre deux versants (vus à 1000 ft sol au moins), non jugés
  }
  const ventMax = (b) => { const m = (b.mountain && b.mountain.legs) || []; return m.length && m.every((x) => x.wind) ? Math.max(...m.map((x) => x.wind.spd)) : null; };
  const rejuge = (b, R = reglage()) => juge(b.vallee.brut, R, PV.margeCrete(ventMax(b)));
  async function vallee(b, lit) {
    b.bis = bisDe(b);
    try { const { brut, autour } = await lis(b, lit); b.vallee = brut.length || autour ? { brut, autour, reglage: reglage() } : null; if (b.vallee) Object.assign(b.vallee, rejuge(b, b.vallee.reglage)); }
    catch (e) { console.warn('relief de chaque côté de la route', e); b.vallee = { err: true, ko: [], P: [] }; }
  }
  const mTxt = (m) => `${nb(Math.round(m / 50) * 50)} m`;
  function valleeAlerts(b) {
    const v = b.vallee, al = [];
    if (v && v.err) al.push('Vallée : relief de chaque côté de la route non lu, place pour un demi-tour non vérifiée.');
    for (const k of (v && v.ko) || []) {
      const ou = `entre ${k.from.toFixed(0)} et ${Math.ceil(k.to + .01)} NM`, fin = k.dernier != null ? ` Dernier point de demi-tour : ${k.dernier.toFixed(1)} NM.` : ' Aucun point de demi-tour avant.';
      if (k.col) al.push(`Vallée : passage étroit ${ou} (${mTxt(k.L)} libres). Décide avant de t'y engager.${fin}`);
      else if (k.bloque) al.push(`⛔ Vallée : ${ou}, le relief sous ta route ${k.sousPied < 0 ? 'est plus haut que' : `monte à moins de ${SOL} ft de`} ton altitude prévue (${nb(k.alt)} ft).${fin}`);
      else al.push(`⛔ Vallée : demi-tour impossible ${ou} à ${nb(k.alt)} ft : ${mTxt(k.L)} libres, il en faut ${mTxt(k.besoin)} (${v.reglage.incl}° d'inclinaison).${fin}`);
    }
    if (v && !v.err && v.vallee >= 1 && !v.ko.some((k) => !k.col)) al.push(`Vol en vallée sur ${Math.round(v.vallee)} NM : possible, à surveiller. Le demi-tour y passe à ${v.reglage.incl}° d'inclinaison ; garde toujours une sortie.`);
    if (v && v.autour) al.push(`Vallée : départ ou arrivée entre deux versants. À moins de ${VOISIN} NM des terrains, la place pour un demi-tour n'est pas jugée : vois la carte VAC.`);
    // montée : la croisière suffit, mais l'avion n'y est pas encore au passage
    for (const m of (b.mountain && b.mountain.legs) || []) { const a = altiPrevue(b, m.hi.along), ft = m.lg.ft || b.f.ft; if (ft >= m.minAlt && a < m.minAlt - 50) al.push(`Montée trop courte : au point haut de ${m.lg.from}→${m.lg.to} (${m.hi.along.toFixed(0)} NM), tu serais vers ${nb(Math.round(a / 100) * 100)} ft et il faut ${nb(m.minAlt)} ft. Prends l'altitude avant de t'engager.`); }
    return al;
  }

  // ---------- route de mauvais temps : gardée sur l'appareil pour le trajet départ → arrivée, reprise à chaque préparation
  const cleBis = (b) => `${b.f.dep}-${b.f.arr}`;
  const bisDe = (b) => store.get('bis', {})[cleBis(b)] || null;
  function gardeBis(b, r) { const L = store.get('bis', {}); delete L[cleBis(b)]; if (r) L[cleBis(b)] = r; const K = Object.keys(L); while (K.length > 30) delete L[K.shift()]; store.set('bis', L); b.bis = r; }
  const resumeBis = (x) => ({ pts: x.pts.map((p) => [+p[0].toFixed(4), +p[1].toFixed(4)]), noms: x.ids.map((id) => { const q = PV.resolvePt(id); return /^VL/.test(id) && q ? q.name : id; }), wps: x.pts.slice(1, -1).map((p) => `${p[0].toFixed(4)}/${p[1].toFixed(4)}`).join(' '), nm: Math.round(x.totDist), min: Math.round(x.totMin), fuel: x.totFuel, relief: x.vprofile ? x.vprofile.maxTer : null, le: Date.now() });
  /* chemin le plus bas dans une grille de relief (H : ft, rangée par rangée, nv colonnes) : d'abord le col le plus bas qu'il faut passer, puis, sans jamais dépasser ce col de plus de 300 ft,
     le chemin court qui reste dans les fonds. Rend les cases, simplifiées en lignes droites qui ne montent pas plus de 300 ft au-dessus du chemin ; null : pas de chemin. */
  function chemin(H, nv, de, vers) {
    const nu = H.length / nv, vois = [-1, 0, 1].flatMap((i) => [-1, 0, 1].map((j) => [i, j])).filter(([i, j]) => i || j);
    const cherche = (cle) => {   // Dijkstra, tas binaire
      const K = new Float64Array(H.length).fill(Infinity), P = new Int32Array(H.length).fill(-1), T = [[cle(0, H[de], 0), de]]; K[de] = T[0][0];
      const pose = (x) => { let i = T.push(x) - 1; while (i) { const p = (i - 1) >> 1; if (T[p][0] <= x[0]) break; T[i] = T[p]; i = p; } T[i] = x; };
      const tire = () => { const r = T[0], x = T.pop(); if (T.length) { let i = 0; for (;;) { let c = 2 * i + 1; if (c >= T.length) break; if (c + 1 < T.length && T[c + 1][0] < T[c][0]) c++; if (T[c][0] >= x[0]) break; T[i] = T[c]; i = c; } T[i] = x; } return r; };
      while (T.length) { const [k, c] = tire(); if (k > K[c]) continue; if (c === vers) break; const u = Math.floor(c / nv), v = c % nv;
        for (const [i, j] of vois) { const a = u + i, b = v + j; if (a < 0 || b < 0 || a >= nu || b >= nv) continue; const q = a * nv + b, x = cle(k, H[q], i && j ? Math.SQRT2 : 1); if (x < K[q]) { K[q] = x; P[q] = c; pose([x, q]); } } }
      if (K[vers] === Infinity) return null; const L = [vers]; while (L[0] !== de) L.unshift(P[L[0]]); return { k: K[vers], L };
    };
    const col = cherche((k, h) => Math.max(k, h)); if (!col) return null;
    const max = col.k, r = cherche((k, h, d) => (h > max + 300 ? Infinity : k + d * (1 + Math.max(0, h) / 1000))), C = r.L, ligne = (a, b) => { const u0 = Math.floor(a / nv), v0 = a % nv, du = Math.floor(b / nv) - u0, dv = b % nv - v0, n = 2 * Math.max(Math.abs(du), Math.abs(dv), 1); let m = 0; for (let i = 0; i <= n; i++) m = Math.max(m, H[Math.round(u0 + du * i / n) * nv + Math.round(v0 + dv * i / n)]); return m; };
    const S = [0]; while (S[S.length - 1] < C.length - 1) { const i = S[S.length - 1]; let m = H[C[i]], bon = i + 1; for (let j = i + 1; j < C.length; j++) { m = Math.max(m, H[C[j]]); if (ligne(C[i], C[j]) <= m + 300) bon = j; } S.push(bon); }
    return { max, C: S.map((i) => C[i]) };
  }
  console.assert((() => { const nv = 7, H = Array(49).fill(1000); for (let v = 0; v < 7; v++) H[21 + v] = v === 6 ? 2500 : 6000; const q = chemin(H, nv, 3, 45), d = chemin(Array(49).fill(1000), nv, 3, 45); return q.max === 2500 && q.C.length >= 3 && q.C.some((c) => c % 7 === 6) && d.C.length === 2; })(), 'chemin : contourne la crête par le col le plus bas');
  // route la plus basse par les vallées, à 15 NM au plus de chaque côté ; relief lu sans trou (toute la case, pas un point au milieu)
  async function valleyRoute(a, b, lit = tuilesAlt) {
    const D = distNm(a, b), tc = PV.bearing(a, b), pas = Math.max(.3, Math.sqrt((D + 10) * 30 / 18000)), nv = 2 * Math.round(15 / pas) + 1, m = (nv - 1) / 2, n0 = Math.round(5 / pas), n1 = Math.round(D / pas), pu = D / n1, P = [];
    for (let u = -n0; u <= n1 + n0; u++) { const c = destPt(a, tc, u * pu); for (let v = -m; v <= m; v++) P.push(v ? destPt(c, tc + (v < 0 ? -90 : 90), Math.abs(v) * pas) : c); }
    const r = chemin((await lit(P, Math.ceil(Math.max(pas, pu) * NM / 110))).map((x) => x * 3.281), nv, n0 * nv + m, (n0 + n1) * nv + m); if (!r) return null;   // 55 m par pixel à nos latitudes : la case entière est lue
    return { pts: r.C.slice(1, -1).map((i) => P[i]), maxFt: Math.round(r.max) };
  }
  // cherche la route de mauvais temps ; null si elle ne passe pas plus bas que la route prévue
  async function chercheBis(b) {
    const P = b.pts, vr = await PV.valleyRoute(P[0], P[P.length - 1]); if (!vr || (!vr.pts.length && P.length < 3)) return null;   // ligne directe : seulement si la route prévue fait un détour
    const x = await PV.compute({ ...b.f, _valley: true, legft: '', exit: 'none', entry: 'none' }, [b.f.dep, ...vr.pts.map((p) => PV.pointVallee(p)), b.f.arr]); if (x.vprofile && b.vprofile && x.vprofile.maxTer >= b.vprofile.maxTer) return null; return resumeBis(x);
  }

  // carte : passages sans demi-tour, dernier point de demi-tour, route de mauvais temps en pointillés
  function dessineVallee(b, couche) {
    const L = A.L, tip = { className: 'tip', sticky: true }, C = L.layerGroup().addTo(couche); (couches = couches.filter((x) => x.b !== b && A.map.hasLayer(x.couche))).push({ b, C, couche });
    if (b.bis) L.polyline(b.bis.pts, { color: '#fff', weight: 7, opacity: .8, interactive: false }).addTo(C) && L.polyline(b.bis.pts, { color: '#1f3a8a', weight: 4, dashArray: '2 9' }).bindTooltip(`Route de mauvais temps : ${b.bis.nm} NM, par les vallées. Non vérifiée.`, tip).addTo(C);
    ((b.vallee && b.vallee.ko) || []).forEach((k) => {
      const q = []; for (let a = k.from; a < k.to + PAS; a += PAS) q.push(PV.routePosAt(b, a).p); q.push(PV.routePosAt(b, k.to + PAS).p);
      L.polyline(q, { color: k.col ? '#ff9f0a' : '#c62828', weight: 20, opacity: .6 }).bindTooltip(k.col ? `Passage étroit : ${mTxt(k.L)} libres` : k.bloque ? `Relief à moins de ${SOL} ft sous l'altitude prévue` : `Demi-tour impossible : ${mTxt(k.L)} libres, il en faut ${mTxt(k.besoin)}`, tip).addTo(C);
      if (k.dernier != null) L.circleMarker(PV.routePosAt(b, k.dernier).p, { radius: 8, color: '#fff', weight: 2, fillColor: '#14202e', fillOpacity: 1 }).bindTooltip('Dernier demi-tour', { permanent: true, direction: 'bottom', offset: [0, 8], className: 'tip wp-lbl' }).addTo(C);
    });
  }
  let couches = [];
  const redessine = () => couches.slice().forEach((x) => { x.couche.removeLayer(x.C); dessineVallee(x.b, x.couche); });

  Object.assign(PV, { placeLibre: libre, recule, cols, margeVallee: (b) => PV.margeCrete(ventMax(b)), dessineVallee, redessine, altiPrevue, chercheBis, demiTour, gardeBis, rejuge, reglageVallee: reglage, valleyRoute, resumeBis, vallee, valleeAlerts });
})();
