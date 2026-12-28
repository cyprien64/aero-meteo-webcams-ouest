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
  console.assert(Math.round(demiTour(90, 30, 0).r) === 378 && demiTour(90, 30, 0).besoin === 1040 && demiTour(90, 30, null).besoin > 1160 && demiTour(90, 45, 0).besoin < demiTour(90, 30, 0).besoin && demiTour(120, 30, 0).besoin > 1700, 'demiTour', demiTour(90, 30, 0));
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
  console.assert((() => { const S = [9e3, 9e3, 1e3, 1e3, 1e3, 1e3, 1e3, 1e3, 9e3], q = libre(S, 5000), o = libre([1e3, 1e3, 1e3, 1e3, 9e3], 5000), z = libre([1e3, 1e3, 4600, 1e3, 1e3], 5000); return q.mur === 2 && Math.round(q.g / DL / NM) === 1 && Math.round(q.d / DL / NM) === 3 && o.mur === 1 && z.bloque && z.g === 0; })(), 'libre');

  /* juge la route : P = [{ along, alt, S, croisiere, w (vent de travers, kt), tas }] ; rend les endroits où le demi-tour ne passe pas, et le dernier point où il passe encore.
     Un passage court (1,5 NM au plus), franchi avec la marge d'une crête, est un col : on décide avant, ce n'est pas un piège. */
  function juge(P, R, marge = 2000) {
    const X = P.map((p) => { const t = demiTour(R.vit || p.tas, R.incl, p.w), l = libre(p.S, p.alt); return { ...p, ...l, L: l.g + l.d, besoin: t.besoin, devant: (t.r + (R.vit || p.tas) * .5144 * 5) / NM }; });   // devant : place pour réagir (5 s) et tourner
    X.forEach((x, i) => { let m = x.L; for (let j = i + 1; j < X.length && X[j].along <= x.along + x.devant && X[j].along - X[j - 1].along < 1; j++) m = Math.min(m, X[j].L); x.mini = m; x.ok = m >= x.besoin; });
    const ko = []; let cur = null, bon = null;
    for (const x of X) {
      if (cur && x.along - cur.to > 1) cur = null;
      if (x.ok) { cur = null; bon = x; continue; }
      if (!cur) ko.push(cur = { from: x.along, to: x.along, L: x.mini, besoin: x.besoin, alt: x.alt, sousPied: 1e9, bloque: false, croisiere: true, dernier: bon && x.along - bon.along <= 1 ? Math.max(0, bon.along - (R.vit || x.tas) / 120) : null });   // 30 s de vol pour décider
      cur.to = x.along; cur.L = Math.min(cur.L, x.mini); cur.besoin = Math.max(cur.besoin, x.besoin); cur.alt = Math.min(cur.alt, x.alt); cur.bloque = cur.bloque || x.bloque; cur.croisiere = cur.croisiere && x.croisiere; cur.sousPied = Math.min(cur.sousPied, x.alt - x.S[(x.S.length - 1) / 2]);
    }
    ko.forEach((k) => { k.col = !k.bloque && k.to - k.from <= 1.5 && k.sousPied >= marge; });
    return { P: X, ko, vallee: X.filter((x) => x.mur === 2).length * PAS };
  }
  console.assert((() => {
    const N = 51, large = Array(N).fill(1000), etroit = Array.from({ length: N }, (_, i) => (Math.abs(i - 25) > 3 ? 9000 : 1000)), col = etroit.map((x) => (x === 1000 ? 2500 : x)), p = (S, i) => ({ along: i * .25, alt: 5000, S, croisiere: true, w: 0, tas: 100 }), R = { incl: 30, vit: null };
    const a = juge(Array.from({ length: 40 }, (_, i) => p(large, i)), R), b = juge(Array.from({ length: 40 }, (_, i) => p(i >= 20 ? etroit : large, i)), R), c = juge(Array.from({ length: 40 }, (_, i) => p(i >= 20 && i < 22 ? col : large, i)), R), d = juge(Array.from({ length: 40 }, (_, i) => p(i >= 20 && i < 22 ? col : large, i)), R, 3000);
    return !a.ko.length && a.vallee === 0 && b.ko.length === 1 && !b.ko[0].col && b.ko[0].from < 5 && b.ko[0].dernier < b.ko[0].from && b.vallee === 5 && c.ko.length === 1 && c.ko[0].col && !d.ko[0].col;
  })(), 'juge : large, vallée étroite, col');

  // lit le relief de chaque côté de la route, seulement sur les branches où il monte à hauteur du vol
  async function lis(b, lit = tuilesAlt) {
    const Q = [], bouts = [b.legs[0].a, b.legs[b.legs.length - 1].b]; let acc = 0;
    for (const lg of b.legs) {
      const ft = lg.ft || b.f.ft, bas = Math.min(altiPrevue(b, acc), altiPrevue(b, acc + lg.dist), ft), sommet = lg.safe ? lg.safe.terrain : 1e9;
      if (sommet + SOL > bas && sommet >= 1500) for (let d = 0; d < lg.dist; d += PAS) {
        const p = destPt(lg.a, lg.tc, d); if (bouts.some((q) => distNm(p, q) < VOISIN)) continue;
        const alt = altiPrevue(b, acc + d); if (sommet + SOL <= alt) continue;
        const w = lg.wind && lg.wind.spd != null ? lg.wind.spd * Math.sin((lg.wind.dir - lg.tc) * Math.PI / 180) : null;
        Q.push({ along: acc + d, p, tc: lg.tc, alt, croisiere: alt >= ft - 50, w, tas: b.f.tas });
      }
      acc += lg.dist;
    }
    if (!Q.length) return [];
    const n = Math.round(COTE / DL), pts = Q.flatMap((q) => Array.from({ length: 2 * n + 1 }, (_, i) => (i === n ? q.p : destPt(q.p, q.tc + (i < n ? -90 : 90), Math.abs(i - n) * DL)))), el = await lit(pts, 1);
    return Q.map((q, k) => ({ ...q, S: el.slice(k * (2 * n + 1), (k + 1) * (2 * n + 1)).map((m) => Math.round(m * 3.281)) }));
  }
  const ventMax = (b) => { const m = (b.mountain && b.mountain.legs) || []; return m.length && m.every((x) => x.wind) ? Math.max(...m.map((x) => x.wind.spd)) : null; };
  const rejuge = (b, R = reglage()) => juge(b.vallee.brut, R, PV.margeCrete(ventMax(b)));
  async function vallee(b, lit) {
    b.bis = bisDe(b);
    try { const brut = await lis(b, lit); b.vallee = brut.length ? { brut, reglage: reglage() } : null; if (b.vallee) Object.assign(b.vallee, rejuge(b, b.vallee.reglage)); }
    catch (e) { console.warn('relief de chaque côté de la route', e); b.vallee = { err: true, ko: [], P: [] }; }
  }
  const mTxt = (m) => `${nb(Math.round(m / 50) * 50)} m`;
  function valleeAlerts(b) {
    const v = b.vallee, al = [];
    if (v && v.err) al.push('Vallée : relief de chaque côté de la route non lu, place pour un demi-tour non vérifiée.');
    for (const k of (v && v.ko) || []) {
      const ou = `entre ${k.from.toFixed(0)} et ${Math.ceil(k.to + .01)} NM`, fin = k.dernier != null ? ` Dernier point de demi-tour : ${k.dernier.toFixed(1)} NM.` : ' Aucun point de demi-tour avant.';
      if (k.col) al.push(`Vallée : passage étroit ${ou} (${mTxt(k.L)} libres). Décide avant de t'y engager.${fin}`);
      else if (k.bloque) al.push(`${k.croisiere ? '⛔ ' : ''}Vallée : ${ou}, le relief sous ta route monte à moins de ${SOL} ft de ton altitude prévue (${nb(k.alt)} ft).${fin}`);
      else al.push(`${k.croisiere ? '⛔ ' : ''}Vallée : demi-tour impossible ${ou} à ${nb(k.alt)} ft : ${mTxt(k.L)} libres, il en faut ${mTxt(k.besoin)} (${v.reglage.incl}° d'inclinaison).${fin}`);
    }
    if (v && !v.err && v.vallee >= 1 && !v.ko.some((k) => !k.col)) al.push(`Vol en vallée sur ${Math.round(v.vallee)} NM : possible, à surveiller. Le demi-tour y passe à ${v.reglage.incl}° d'inclinaison ; garde toujours une sortie.`);
    // montée : la croisière suffit, mais l'avion n'y est pas encore au passage
    for (const m of (b.mountain && b.mountain.legs) || []) { const a = altiPrevue(b, m.hi.along), ft = m.lg.ft || b.f.ft; if (ft >= m.minAlt && a < m.minAlt - 50) al.push(`Montée trop courte : au point haut de ${m.lg.from}→${m.lg.to} (${m.hi.along.toFixed(0)} NM), tu serais vers ${nb(Math.round(a / 100) * 100)} ft et il faut ${nb(m.minAlt)} ft. Prends l'altitude avant de t'engager.`); }
    return al;
  }

  // ---------- route de mauvais temps : gardée sur l'appareil pour le trajet départ → arrivée, reprise à chaque préparation
  const cleBis = (b) => `${b.f.dep}-${b.f.arr}`;
  const bisDe = (b) => store.get('bis', {})[cleBis(b)] || null;
  function gardeBis(b, r) { const L = store.get('bis', {}); delete L[cleBis(b)]; if (r) L[cleBis(b)] = r; const K = Object.keys(L); while (K.length > 30) delete L[K.shift()]; store.set('bis', L); b.bis = r; }
  const resumeBis = (x) => ({ pts: x.pts.map((p) => [+p[0].toFixed(4), +p[1].toFixed(4)]), noms: x.ids.map((id) => { const q = PV.resolvePt(id); return /^VL/.test(id) && q ? q.name : id; }), wps: x.pts.slice(1, -1).map((p) => `${p[0].toFixed(4)}/${p[1].toFixed(4)}`).join(' '), nm: Math.round(x.totDist), min: Math.round(x.totMin), fuel: x.totFuel, relief: x.vprofile ? x.vprofile.maxTer : null, le: Date.now() });
  // cherche la route la plus basse par les vallées, à 15 NM au plus de chaque côté
  async function chercheBis(b) {
    const P = b.pts, vr = await PV.valleyRoute(P[0], P[P.length - 1]); if (!vr || !vr.pts.length) return null;
    const x = await PV.compute({ ...b.f, _valley: true, legft: '', exit: 'none', entry: 'none' }, [b.f.dep, ...vr.pts.map((p) => PV.pointVallee(p)), b.f.arr]); return resumeBis(x);
  }

  Object.assign(PV, { altiPrevue, chercheBis, demiTour, gardeBis, rejuge, reglageVallee: reglage, resumeBis, vallee, valleeAlerts });
})();
