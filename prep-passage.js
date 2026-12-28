/* Mode en vol — montagne : le passage qui vient, le dernier demi-tour, la montée réelle face à la montée prévue, le message radio et la descente vers la vallée.
 * Préparé au sol (montVol, descentes), gardé avec la route du mode en vol, jugé en vol sur l'altitude du GPS. Chargé après prep-reel.js ; écran : redesign/envol.js. */
(() => {
  'use strict';
  const A = window.AWW, PV = A && A.prep;
  if (!PV) return;
  const { distNm, bearing, tuilesAlt } = PV, nb = (x) => Math.round(x).toLocaleString('fr-FR'), r1 = (x) => Math.round(x * 10) / 10, cent = (x) => Math.ceil(x / 100) * 100;
  const SOL = 500, GPS = 200, RAYON = 25;   // GPS : ft enlevés à l'altitude reçue, au moins (certains appareils donnent la hauteur sur l'ellipsoïde, environ 160 ft de trop dans les Pyrénées)

  // ---------- au sol
  // terrains rejoints tout droit depuis la route, et le relief le plus haut sur le chemin : un point par NM, là où le relief compte
  async function descentes(b, lit = tuilesAlt) {
    b.descentes = null; const V = b.vprofile && b.vprofile.profile; if (!V || !(b.mountain || b.vallee)) return;
    const Q = [];
    for (const x of PV.routeSamples(b, 1)) {
      const haut = V.reduce((m, q) => (Math.abs(q.along - x.along) <= 5 ? Math.max(m, q.ft) : m), 0); if (haut < 2500) continue;
      const T = (A.APTS || []).filter((a) => a.la != null && a.elev !== '' && a.elev != null && +a.elev <= haut - 1000 && !PV.ALTIPORTS[a.icao]).map((a) => ({ a, d: distNm(x.p, [+a.la, +a.lo]) })).filter((t) => t.d <= RAYON).sort((s, t) => s.d - t.d).slice(0, 5);
      if (T.length) Q.push({ nm: x.along, T: T.map((t) => ({ a: t.a, L: PV.ligneRelief(x.p, [+t.a.la, +t.a.lo]) })) });
    }
    try {
      const el = await lit(Q.flatMap((q) => q.T.flatMap((t) => t.L.map((x) => x.p))), 1); let j = 0;
      b.descentes = Q.map((q) => [r1(q.nm), q.T.map((t) => { const c = t.L.reduce((s) => Math.max(s, el[j++]), +t.a.elev / 3.281) * 3.281 + SOL; return [t.a.icao, +t.a.la, +t.a.lo, cent(c + PV.perteDe(b, c))]; })]);
    } catch (e) { console.warn('relief vers la vallée', e); }   // non lu : l'écran le dit
  }
  // altitude la plus basse où le demi-tour passe, à chaque point de la vallée et jusqu'à la place qu'il faut pour réagir et tourner
  function planchers(brut, R) {
    const lib = (S, x) => { const c = S[(S.length - 1) / 2]; for (let a = cent(c + SOL); a <= 16000; a += 100) { const l = PV.placeLibre(S, a); if (l.g + l.d >= x) return a; } return 99999; };
    return brut.map((p, i) => {
      const v = R.vit || p.tas, t = PV.demiTour(v, R.incl, p.w), loin = p.along + (t.r + v * .5144 * 5) / 1852; let a = 0;
      for (let j = i; j < brut.length && brut[j].along <= loin + (j === i ? 1 : 0) && (j === i || brut[j].along - brut[j - 1].along < 1); j++) a = Math.max(a, lib(brut[j].S, t.besoin));
      return [Math.round(p.along * 100) / 100, a, p.S[(p.S.length - 1) / 2], +!!p.pres];
    });
  }
  // tout le relief de la route : P les crêtes (1000 ft de creux de chaque côté), avec leur marge ; R le point le plus haut de chaque mille, avec 500 ft. [nm, ft, altitude qu'il faut, marque]
  // près des deux terrains, un point de R que la montée ou la descente prévue passe déjà plus bas est marqué 1 : montré, sans alerte
  function reliefs(V, faut, plan, fin) {
    const creux = (i, s) => { let m = V[i].ft; for (let j = i + s; V[j] && V[j].ft <= V[i].ft; j += s) m = Math.min(m, V[j].ft); return m; }, B = {};
    for (const q of V) { const k = Math.floor(q.along); if (q.ft >= 1500 && !(B[k] && B[k].ft >= q.ft)) B[k] = q; }
    const pt = (q, sol) => ({ nm: r1(q.along), ft: Math.round(q.ft), min: faut(q, sol) });
    return { P: V.filter((q, i) => q.ft >= 2500 && q.ft - Math.max(creux(i, -1), creux(i, 1)) >= 1000).map((q) => pt(q, false)),
      R: Object.values(B).map((q) => pt(q, true)).sort((x, y) => x.nm - y.nm).map((q) => [q.nm, q.ft, q.min, +(Math.min(q.nm, fin - q.nm) <= 5 && plan(q.nm) < q.min + GPS)]) };
  }
  console.assert((() => { const V = [500, 3000, 6000, 4000, 4500, 7000, 5500, 7200, 900].map((ft, i) => ({ along: i * 4, ft })), f = reliefs(V, (q, sol) => q.ft + (sol ? 500 : 1000), () => 0, 32); return f.P.map((x) => x.nm).join() === '8,20,28' && f.P[0].min === 7000 && f.R.filter((x) => !x[3]).map((x) => x[0]).join() === '8,12,16,20,24' && f.R.length === 7 && f.R[1][2] === 6500; })(), 'reliefs : crêtes et point haut de chaque mille');
  // ce que le mode en vol garde : P points hauts, R relief de toute la route, T planchers de demi-tour, Z altitude prévue, V descentes ; null : pas de montagne
  function montVol(b) {
    if (!b.mountain && !b.vallee) return null;
    const M = ((b.mountain && b.mountain.legs) || []).map((m) => ({ nm: r1(m.hi.along), ft: Math.round(m.hi.ft), min: m.minAlt })), v = b.vallee, Z = PV.flightPath(b, b.legs.map((l) => l.ft || b.f.ft)).map(([x, y]) => [Math.round(x * 100) / 100, Math.round(y)]);
    const etape = (nm) => { let s = 0; return b.legs.find((l) => (s += l.dist) >= nm - .01) || b.legs[b.legs.length - 1]; }, vent = (nm) => { const l = etape(nm), m = ((b.mountain && b.mountain.legs) || []).find((x) => x.lg === l), w = (m && m.wind) || l.wind; return w ? w.spd : null; };
    const F = reliefs((b.vprofile && b.vprofile.profile) || [], (q, sol) => { const h = q.ft + (sol ? SOL : PV.margeCrete(vent(q.along))); return cent(h + PV.perteDe(b, h)); }, (nm) => prevue(Z, nm), b.legs.reduce((s, l) => s + l.dist, 0)); M.push(...F.P);
    return { P: M.filter((x, i) => !M.some((y, j) => j !== i && Math.abs(y.nm - x.nm) < 1 && (y.min > x.min || (y.min === x.min && j < i)))).sort((x, y) => x.nm - y.nm), R: F.R,
      T: v && v.brut ? planchers(v.brut, v.reglage) : [], err: !!(v && v.err), incl: v && v.reglage ? v.reglage.incl : 30, marge: PV.margeVallee(b),
      Z, V: b.descentes || null };
  }

  // ---------- en vol. x : NM depuis le départ de l'étape ; o : { alt (GPS, ft ou null), vs (ft/min), gs (kt), prec (ft) }
  const prevue = (Z, x) => { for (let i = 1; i < Z.length; i++) if (x <= Z[i][0]) { const [a, y] = Z[i - 1], [c, w] = Z[i]; return c > a ? y + (w - y) * Math.max(0, x - a) / (c - a) : w; } return Z.length ? Z[Z.length - 1][1] : null; };
  const duree = (m) => (m < 1 ? 'moins d\'une minute' : `${Math.round(m)} min`), pieds = (n) => `${nb(Math.round(n / 50) * 50)} ft`;
  function juge(M, x, o) {
    const c = o.alt == null ? null : o.alt - Math.max(GPS, o.prec || 0), gs = Math.max(o.gs, 40), dans = (nm) => (nm - x) / gs * 60, plafond = Math.max(c ?? 0, ...M.Z.map((z) => z[1])), al = [], r = { c, al, passage: null, tour: null, sous: null };
    const z = prevue(M.Z, x), suit = o.alt != null && z != null && z - o.alt <= 400;   // suit : l'avion est sur son profil prévu, la montée qui reste est comptée comme prévu ; sinon, seulement la montée en cours
    const a = (nm) => (c == null ? null : Math.min(plafond, Math.max(c + (o.vs || 0) * Math.max(0, dans(nm)), suit && nm > x ? c + prevue(M.Z, nm) - z : 0)));   // jamais au-dessus de l'altitude prévue
    // le point haut qui vient ; d'abord celui où l'avion serait trop bas, crête ou simple relief, dans les 15 minutes
    const pt = (q) => { const min = Math.max(0, dans(q.nm)), y = a(q.nm); return { ...q, dans: min, y, faut: c == null || c >= q.min ? 0 : min > 0 ? (q.min - c) / min : Infinity, lv: y != null && y < q.min ? 2 : 1 }; };
    const P = M.P.filter((q) => q.nm > x - .1).map(pt), R = (M.R || []).filter((q) => q[0] > x - .1).map(([nm, ft, min, vu]) => ({ ...pt({ nm, ft, min }), vu })), W = [...P, ...R].filter((q) => q.lv === 2 && !q.vu).sort((q, s) => q.nm - s.nm), bas = []; r.reste = Math.max(0, ...R.map((q) => q.ft));
    for (const q of W) { if (bas.length && q.nm - bas[bas.length - 1].nm > 2.5) break; bas.push(q); }
    const trop = bas.length && bas[0].dans <= 15 ? { ...bas.reduce((m, q) => (q.min > m.min ? q : m)), dans: bas[0].dans, faut: Math.max(...bas.map((q) => q.faut)) } : null, p = trop && trop.dans <= 5 ? trop : P[0] && P[0].dans <= 5 ? P[0] : null;
    r.passage = trop || P[0] || null;
    if (p) al.push({ k: 'passage', nm: p.nm, lv: p.lv, dans: p.dans, mot: 'Relief', t: p.lv === 2 ? `Trop bas pour le relief dans ${duree(p.dans)}` : `Relief dans ${duree(p.dans)}`,
      f: `Il faut ${nb(p.min)} ft`, d: `Relief ${nb(p.ft)} ft · ${p.y == null ? 'altitude GPS inconnue : lis ton altimètre' : `tu y serais vers ${pieds(p.y)} au GPS`}`,
      dit: `Relief ${nb(p.ft)} pieds dans ${duree(p.dans).replace('min', 'minutes')}. Il faut ${nb(p.min)} pieds. ${p.y == null ? 'Altitude inconnue.' : p.lv === 2 ? 'Tu es trop bas.' : 'Altitude suffisante.'}` });
    // le demi-tour : parties de la vallée où il ne passe pas à ton altitude
    const alt = (nm) => a(nm) ?? prevue(M.Z, nm), X = M.T.map(([along, plan, , pres]) => ({ along, ok: alt(along) >= plan, pres })), K = [];
    for (const [i, [nm, plan, sol]] of M.T.entries()) {
      if (X[i].ok) continue; let s = K[K.length - 1];
      if (!s || X[i - 1].ok || nm - s.to > 1) K.push(s = { from: nm, to: nm, sous: Infinity, faut: 0, dernier: PV.recule(X, i, nm - .25 - gs / 120) });   // 30 s de vol pour décider
      s.to = nm; s.sous = Math.min(s.sous, alt(nm) - sol); s.faut = Math.max(s.faut, plan);
    }
    PV.cols(K, (s) => s.sous >= M.marge);   // un col franchi avec sa marge : on décide avant, ce n'est pas un piège
    const devantK = K.filter((s) => s.to >= x - .2), piege = devantK.find((s) => !s.col); r.tour = piege || devantK[0] || null;
    for (const s of new Set([devantK[0], piege].filter(Boolean))) {
      s.dedans = s.from <= x + .15;
      const lv = s.col ? 1 : 2, m = s.dernier == null ? null : dans(s.dernier), reste = s.faut > 16000 ? 'aucune altitude utile ne le permet' : `il passe à partir de ${nb(s.faut)} ft`, base = { k: s.col ? 'col' : 'tour', nm: s.from, lv, mot: 'Demi-tour', d: `Demi-tour impossible de ${r1(Math.max(0, s.from - x))} à ${r1(s.to - x)} NM devant · ${reste}` };
      if (s.dedans) { if (!s.col) al.push({ ...base, t: 'Demi-tour impossible ici', f: `Encore ${r1(Math.max(0, s.to - x))} NM`, dit: 'Demi-tour impossible ici.' }); }
      else if (m != null && m > 0 && m <= 2) al.push({ ...base, t: `Dernier demi-tour dans ${duree(m)}`, f: 'Décide maintenant', dit: `Dernier demi-tour dans ${duree(m).replace(/min$/, 'minutes')}. Décide maintenant.` });
      else if ((m != null && m <= 0) || (m == null && dans(s.from) <= 3)) al.push({ ...base, t: m == null ? 'Vallée sans demi-tour devant' : 'Dernier demi-tour : maintenant', f: `Dans ${r1(s.from - x)} NM, il ne passe plus`, dit: 'Dernier demi-tour, maintenant.' });
    }
    // sous l'altitude prévue : la préparation n'a regardé la vallée qu'à cette altitude
    const loin = x + gs / 6, devant = M.P.some((q) => q.nm > x && q.nm <= loin) || M.T.some((q) => q[0] > x && q[0] <= loin); r.prevue = z;
    if (o.alt != null && z != null && z - o.alt > 400) { r.sous = z - o.alt; if (devant) al.push({ k: 'retard', nm: 0, lv: 1, mot: 'Montée', t: `${pieds(r.sous)} sous l'altitude prévue`, f: 'Relief devant', d: `Prévu ici : ${pieds(z)}. La préparation n'a vérifié la vallée qu'à cette altitude`, dit: `Tu es ${nb(Math.round(r.sous / 100) * 100)} pieds sous l'altitude prévue, relief devant.` }); }
    const y1 = prevue(M.Z, x + gs / 60); r.vsPrevu = z == null ? null : Math.round((y1 - z) / 10) * 10;
    return r;
  }
  // ce qui doit sonner et ce qui s'affiche ; E : alertes déjà données [{ k, nm, lv, ok }], modifié ici. Sonne de nouveau : plus grave, encore trop bas à 2 min du relief, ou danger revenu après 20 s sans lui
  function alerte(al, E, now) {
    const neuves = [], meme = (x) => (y) => y.k === x.k && Math.abs(y.nm - x.nm) < 2;
    for (const e of E) { const x = al.find(meme(e)), lv = x ? x.lv : 0; if (lv >= e.lv) { e.bas = 0; continue; } if (!e.bas) e.bas = now; else if (now - e.bas >= 2e4) { e.lv = lv; e.bas = 0; e.pres = false; if (!x) e.ok = false; } }
    for (const x of al) { let e = E.find(meme(x)); if (!e) E.push(e = { k: x.k, nm: x.nm, lv: 0, ok: false }); const pres = x.lv === 2 && x.dans <= 2 && !e.pres; if (x.lv > e.lv || pres) { e.lv = x.lv; e.ok = false; neuves.push(x); } if (pres) e.pres = true; x.e = e; }
    return { neuves, une: al.filter((x) => !x.e.ok).sort((x, y) => y.lv - x.lv || x.nm - y.nm)[0] || null };
  }
  // oxygène (NCO.OP.190) : temps passé au-dessus de 10 000 ft depuis le début du vol. o : { ms, t }, modifié ici ; altitude GPS perdue entre deux points hauts : le temps compte quand même
  // nm 999 : à gravité égale, le relief s'affiche avant l'oxygène
  function oxygene(o, alt, now) {
    if (alt != null) { if (alt > (o.t ? 9800 : 1e4)) {   // 200 ft d'écart : une altitude qui oscille ne fait pas sonner sans cesse
      if (o.t) o.ms += now - o.t; o.t = now; } else o.t = 0; }
    const m = Math.floor(o.ms / 6e4), D = 'Maux de tête, euphorie, ongles bleus : descends', al = [];
    if (alt > 13000) al.push({ k: 'o2h', nm: 999, lv: 2, mot: 'Oxygène', t: 'Au-dessus de 13 000 ft', f: 'Oxygène pour tous, ou descends', d: D, dit: 'Au-dessus de treize mille pieds. Oxygène pour tous à bord, ou descends.' });
    else if (alt > 1e4 || (alt != null && o.t)) al.push(m >= 30 ? { k: 'o2', nm: 999, lv: 2, mot: 'Oxygène', t: `${m} min au-dessus de 10 000 ft`, f: 'Oxygène, ou descends', d: D, dit: 'Trente minutes au-dessus de dix mille pieds. Oxygène, ou descends.' } : { k: 'o2', nm: 999, lv: 1, mot: 'Oxygène', t: 'Au-dessus de 10 000 ft', f: `${30 - m} min au plus sans oxygène`, d: D, dit: `Au-dessus de dix mille pieds. ${30 - m} minutes au plus sans oxygène.` });
    return { m, al };
  }
  console.assert((() => { const o = { ms: 0, t: 0 }, a = oxygene(o, 9000, 1e6), b = oxygene(o, 10500, 2e6), c = oxygene(o, null, 2.5e6), d = oxygene(o, 10500, 2e6 + 18e5), e = oxygene(o, 13500, 2e6 + 18e5), f = oxygene(o, 9000, 5e6); return !a.al.length && oxygene({ ms: 0, t: 1 }, 9900, 2).al.length === 1 && !oxygene({ ms: 0, t: 0 }, 9900, 2).al.length && b.al[0].lv === 1 && b.m === 0 && !c.al.length && d.m === 30 && d.al[0].lv === 2 && e.al[0].k === 'o2h' && !f.al.length && o.t === 0 && f.m === 30; })(), 'oxygène en vol');
  // terrains de la vallée qu'on rejoint tout droit au-dessus du relief : libres depuis les deux points de la route qui encadrent l'avion. null : non calculé ici
  function vallee(M, x, ecart, c, p) {
    if (!M.V || c == null || ecart > .25) return null;
    const i = M.V.findIndex((v) => v[0] >= x), a = M.V[i - 1], b = M.V[i]; if (!a || !b || b[0] - a[0] > 1.6) return null;
    return a[1].map((t) => { const u = b[1].find((y) => y[0] === t[0]); return u && { i: t[0], d: distNm(p, [t[1], t[2]]), cap: bearing(p, [t[1], t[2]]), plancher: Math.max(t[3], u[3]) }; }).filter((t) => t && t.plancher <= c).sort((s, t) => s.d - t.d).slice(0, 3);
  }
  const ROSE = ['au nord', 'au nord-est', 'à l\'est', 'au sud-est', 'au sud', 'au sud-ouest', 'à l\'ouest', 'au nord-ouest'];
  // message d'auto-information proposé ; L : repères [{ nom, p }]. L'altitude n'est jamais remplie : celle du GPS n'est pas celle de l'altimètre
  function message(p, reg, L, suite) {
    const q = L.map((x) => ({ ...x, d: distNm(p, x.p) })).sort((x, y) => x.d - y.d)[0], ou = !q ? '[ta position]' : q.d < 1 ? `verticale ${q.nom}` : `${Math.round(q.d)} NM ${ROSE[Math.round(bearing(q.p, p) / 45) % 8]} de ${q.nom}`, qui = reg || '[ton immatriculation]';
    return `Trafic montagne, ${qui}, ${ou}, altitude [lis ton altimètre], ${suite}, ${qui}.`;
  }

  console.assert((() => {
    const M = { P: [{ nm: 30, ft: 7000, min: 8000 }], T: Array.from({ length: 41 }, (_, i) => [20 + i * .25, i >= 20 && i < 32 ? 9000 : 5000, 3000]), Z: [[0, 1000], [10, 8500], [50, 8500]], marge: 1000, incl: 30 }, o = { alt: 8700, vs: 0, gs: 120, prec: 30 };
    const k = (x, q) => juge(M, x, { ...o, ...q }).al.map((y) => y.k + y.lv).join(), E = [], un = juge(M, 12, o), bas = juge(M, 22, { ...o, alt: 7000 });
    return k(12) === '' && k(21) === 'passage1,tour2' && k(21, { alt: 7900 }) === 'passage2,tour2,retard1' && k(21, { alt: 7500, vs: 300 }) === 'passage1,tour2,retard1' && k(21, { alt: null }) === 'passage1,tour2' && k(23) === 'passage1,tour2' && k(26) === 'passage1,tour2' && /impossible ici/.test(juge(M, 26, o).al[1].t) && k(34) === '' && Math.round(un.passage.dans) === 9 && un.sous === null && Math.round(bas.passage.faut) === 300
      && alerte(juge(M, 21, o).al, E, 0).neuves.length === 2 && !alerte(juge(M, 21.1, o).al, E, 0).neuves.length && alerte(juge(M, 21.2, { ...o, alt: 7900 }).al, E, 0).neuves[0].lv === 2 && un.vsPrevu === 0 && juge({ ...M, P: [{ nm: 9, ft: 4000, min: 5000 }] }, 2, { ...o, alt: 2500 }).al[0].lv === 1 && juge({ ...M, P: [{ nm: 9, ft: 4000, min: 5000 }] }, 2, { ...o, alt: 1500 }).al[0].lv === 2 && juge(M, 5, { ...o, alt: 4800 }).vsPrevu === 1500;
  })(), 'juge : passage, dernier demi-tour, altitude inconnue, montée comptée');
  console.assert((() => {
    const o = { alt: 8500, vs: 0, gs: 120, prec: 30 }, Z = [[0, 10500], [60, 10500]], M = { P: [{ nm: 5, ft: 6000, min: 7000 }], R: [[5, 6000, 6500], [20, 7000, 7500], [25, 8800, 9300], [26, 9000, 9500], [32, 9200, 9700]], T: [], Z, marge: 1000 }, un = juge(M, 16, o), E = [], son = (x, q, t) => alerte(juge(M, x, { ...o, ...q }).al.filter((y) => y.k === 'passage'), E, t).neuves.length;
    // un col, puis un piège 0,5 NM plus loin : pas de demi-tour entre les deux ; un col seul reste un col
    const T = (L) => Array.from({ length: 61 }, (_, i) => { const nm = 20 + i * .25; return [nm, L.some(([p, q]) => nm >= p && nm <= q) ? 12000 : 5000, 3000]; }), t = (L, x) => juge({ P: [], T: T(L), Z: [[0, 9000], [60, 9000]], marge: 1000 }, x, { ...o, alt: 9000 }).al.map((y) => y.lv).join();
    return un.al[0].lv === 2 && un.passage.nm === 26 && Math.round(un.passage.dans * 10) === 45 && !juge(M, 12, o).al.some((y) => y.k === 'passage') && juge(M, 33, o).reste === 0 && juge(M, 16, { ...o, alt: 10500 }).passage === null
      && son(16, {}, 0) === 1 && (E[0].ok = true) && son(16.2, { alt: 10500 }, 1e3) === 0 && son(16.4, {}, 5e3) === 0 && son(16.6, { alt: 10500 }, 1e4) === 0 && son(17, { alt: 10500 }, 31e3) === 0 && son(17.2, {}, 4e4) === 1 && son(17.4, {}, 5e4) === 0 && son(21.5, {}, 9e4) === 1 && son(21.6, {}, 91e3) === 0
      && t([[25, 26]], 23.4) === '1' && t([[25, 26], [26.75, 29]], 23.4).includes('2') && t([[25, 29]], 28.5) === '2';
  })() && alerte([{ k: 'o2', nm: 999, lv: 2 }, { k: 'passage', nm: 30, lv: 2, dans: 4 }], [], 0).une.k === 'passage', 'juge : toutes les crêtes, danger revenu, col suivi d\'un piège');
  console.assert((() => { const M = { V: [[10, [['LFAA', 44, 0, 5000], ['LFBB', 44.2, 0, 7000]]], [11, [['LFAA', 44, 0, 5500]]]] }, p = [43.9, 0]; return vallee(M, 10.5, 0, 6000, p).map((x) => `${x.i}${x.plancher}`).join() === 'LFAA5500' && !vallee(M, 10.5, 0, 5400, p).length && vallee(M, 10.5, 1, 9000, p) === null && vallee(M, 14, 0, 9000, p) === null && vallee(M, 10.5, 0, null, p) === null; })(), 'vallee : libre des deux côtés de l\'avion');
  console.assert(/^Trafic montagne, F-TEST, 6 NM au sud de Luchon, altitude \[lis ton altimètre\], vers l'Espagne, F-TEST\.$/.test(message([42.7, .6], 'F-TEST', [{ nom: 'Luchon', p: [42.8, .6] }], 'vers l\'Espagne')) && /\[ton immatriculation\]/.test(message([42, 0], '', [], 'x')), 'message');

  Object.assign(PV, { descentes, montVol, passage: { juge, alerte, oxygene, vallee, message, planchers } });
})();
