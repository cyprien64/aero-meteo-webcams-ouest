/* Préparation de vol — coupes de la route : coupe verticale (relief, espaces, nuages) et GRAMET (coupe météo Open-Meteo).
 * Chargé juste après prepavol.js (extras.js), dont il reprend les outils par AWW.prep (PV). */
(() => {
  'use strict';
  const A = window.AWW, PV = A && A.prep;
  if (!PV) return;
  const { map } = A;
  const { $, callPoints, esc, glideGaps, hhmm, inPoly, omFetch, parseAlt, pnrEtp, polyRouteDist, rad, routePosAt, store, sunTimes, turnBacks, utc, WXCOL, WXTXT, wxDays } = PV;

  // ================================================================== coupe verticale
  // couleurs des espaces par classe, proches des cartes OACI / applications de navigation
  const skinCol = window.AWW_col;   // couleur du nouveau graphisme (variable CSS --aww-…) ou celle d'origine (theme.js)
  // couleurs d'origine des classes d'espace, gardées dans les données du profil (sg.color) : le PDF les dessine telles quelles et prep-docs.js les lit en hexadécimal
  const ASP_COL = { A: '#d32f2f', C: '#3949ab', D: '#1e88e5', E: '#43a047', G: '#9e9e9e', UNC: '#9e9e9e' };
  // à l'écran seulement : couleur du nouveau graphisme (--aww-coupe-a, -c, -d, -e, -g) si elle est définie, choisie au dessin
  const aspCol = (k) => skinCol(`--aww-coupe-${k === 'UNC' ? 'g' : k.toLowerCase()}`, ASP_COL[k]);
  console.assert(document.documentElement.dataset.skin === 'redesign' || aspCol('D') === '#1e88e5' && aspCol('UNC') === '#9e9e9e', 'aspCol : couleurs d\'origine sans nouveau graphisme');
  function verticalProfile(profile, asp, zones, cruiseFt) {
    if (!profile.length) return null;
    const segs = [], ligne = profile.map((x) => x.p);
    const add = (name, kind, lower, upper, color, cls = null) => {
      let cur = null;
      profile.forEach((pp, i) => {
        const inside = inPoly(pp.p, kind.poly);
        if (inside && !cur) cur = { name, from: pp.along, to: pp.along, lower, upper, color, cls, aglL: /ASFC|AGL/i.test(String(kind.lowerS)), aglU: /ASFC|AGL/i.test(String(kind.upperS)), ter: [], pts: [], zone: kind.zone, lowerS: kind.lowerS, upperS: kind.upperS, freq: kind.freq };
        if (inside) { cur.to = pp.along; cur.ter.push(pp.ft); cur.pts.push([pp.along, pp.ft]); }
        if ((!inside || i === profile.length - 1) && cur) { segs.push(cur); cur = null; }
      });
    };
    for (const s of asp) {
      if (s.kind === 'SIV') continue;
      const lo = parseAlt(s.lower), up = parseAlt(s.upper);
      if (lo === null || lo > 12000) continue;
      if (polyRouteDist(s.poly, ligne) > 0) continue;
      add(`${s.name} (${s.cls})`, { poly: s.poly, lowerS: s.lower, upperS: s.upper, freq: s.freq }, lo, Math.min(up ?? 12000, 12000), ASP_COL[s.cls] || '#9e9e9e', ASP_COL[s.cls] ? s.cls : null);
    }
    for (const x of zones) {
      if (!x.crossed) continue;
      const lo = parseAlt(x.z.lower), up = parseAlt(x.z.upper);
      if (lo === null || lo > 12000) continue;
      add(`${x.z.id} ${x.z.name}`, { poly: x.z.poly, lowerS: x.z.lower, upperS: x.z.upper, zone: !x.hors }, lo, Math.min(up ?? 12000, 12000), x.z.rtba ? '#ff3b30' : x.z.type === 'P' ? '#d81b60' : x.z.type === 'D' ? '#fb8c00' : x.z.type === 'ZRT' ? '#e65100' : '#8e24aa');
    }
    const maxTer = Math.max(...profile.map((x) => x.ft));
    const total = profile[profile.length - 1].along;
    return { profile, segs, maxTer, total, conflicts: conflictsOf(segs, total, cruiseFt) };
  }
  // espaces et zones pénétrés à une altitude (hors départ et arrivée) : repris par les boutons + / − de la coupe, sans nouveau calcul
  // cruiseFt : une altitude, ou (espace) => altitudes des branches qui le touchent
  function conflictsOf(segs, total, cruiseFt) {
    return segs.filter((sg) => {
      if (sg.cls !== 'A' && !sg.zone && (sg.to <= 8 || sg.from >= total - 8)) return false;   // CTR et TMA au départ ou à l'arrivée : attendues ; la classe A et les zones P, R, D, ZRT, jamais
      const tmax = Math.max(0, ...sg.ter);
      const lo = sg.lower + (sg.aglL ? tmax : 0), up = sg.upper + (sg.aglU ? tmax : 0);
      return (typeof cruiseFt === 'function' ? cruiseFt(sg) : [cruiseFt]).some((ft) => ft >= lo && ft <= up);
    });
  }
  // altitudes prévues (ft) entre deux distances de la route : celles des branches touchées (« Altitudes par branche »), sinon la croisière
  function ftsEntre(legs, ft, de, a = de) {
    let acc = 0; const S = new Set();
    for (const l of legs) { if (acc <= a && acc + l.dist >= de) S.add(l.ft || ft); acc += l.dist; }
    return S.size ? [...S] : [ft];
  }
  const altsTxt = (b) => `${[...new Set(b.legs.map((l) => l.ft || b.f.ft))].join(' / ')} ft`;
  console.assert((() => { const L = [{ dist: 30, ft: 3000 }, { dist: 30, ft: 5500 }], tma = { name: 'TMA', from: 40, to: 50, lower: 4500, upper: 6500, ter: [] }, a = { ...tma, from: 0, to: 6, lower: 1500, cls: 'A' }, f = (sg) => ftsEntre(L, 3000, sg.from, sg.to);
    return conflictsOf([tma], 60, f).length === 1 && !conflictsOf([{ ...tma, from: 10, to: 20 }], 60, f).length && conflictsOf([a], 60, 3000).length === 1 && !conflictsOf([{ ...a, cls: 'D' }], 60, 3000).length && conflictsOf([{ ...a, cls: null, zone: true }], 60, 3000).length === 1 && !conflictsOf([{ ...a, cls: null, zone: false }], 60, 3000).length
      && ftsEntre(L, 3000, 20, 40).join() === '3000,5500' && ftsEntre([{ dist: 9 }], 2500, 4).join() === '2500' && altsTxt({ f: { ft: 3000 }, legs: L }) === '3000 / 5500 ft'; })(), 'altitudes par branche : espaces de chaque branche, classe A même près du départ');
  console.assert((() => { const sg = { name: 'TMA', from: 20, to: 40, lower: 1500, upper: 6500, ter: [300], aglL: false, aglU: false }, ctr = { ...sg, from: 0, to: 6 };
    return conflictsOf([sg, ctr], 60, 2500).length === 1 && !conflictsOf([sg], 60, 1000).length && !conflictsOf([sg], 60, 7000).length; })(), 'conflictsOf');
  // profil de vol : altitude par branche avec montée (~400 ft/NM) et descente (~300 ft/NM) jusqu'au tour de piste d'arrivée
  // montée : distance du tableau du manuel, sinon 400 ft par NM
  function monteeEn(b, de, a) {
    const t = b.f && b.f.T && b.f.T.climb && b.f.T.climb.table; if (!t) return (a - de) / 400;
    const n = t.length - 1, at = (x) => { for (let i = 1; i <= n; i++) if (x <= t[i][0] || i === n) return t[i - 1][3] + (t[i][3] - t[i - 1][3]) * (Math.max(0, x) - t[i - 1][0]) / (t[i][0] - t[i - 1][0]); };
    return at(a) - at(de);
  }
  console.assert(monteeEn({}, 0, 2000) === 5 && monteeEn({ f: { T: { climb: { table: [[0, 0, 0, 0], [2000, 3, 2, 4], [4000, 6, 3, 9]] } } } }, 1000, 5000) === 9.5, 'monteeEn');
  function flightPath(b, alts) {
    const arr = (b.arrInfo ? b.arrInfo.elev : 0) + 1000, out = [[0, b.depElev || 0]];
    let cur = b.depElev || 0, acc = 0;
    b.legs.forEach((lg, i) => {
      const a = alts[i], x1 = acc + lg.dist, next = i < b.legs.length - 1 ? alts[i + 1] : arr;
      let h = a;   // altitude atteinte : plus basse que prévu si la branche est trop courte pour finir la montée, qui continue sur la suivante
      if (a > cur) { const n = monteeEn(b, cur, a); if (n > lg.dist) h = Math.round(cur + (a - cur) * lg.dist / n); out.push([Math.min(x1, acc + n), h]); }
      if (next < h) { out.push([Math.max(out[out.length - 1][0], x1 - (h - next) / 300), h]); out.push([x1, next]); cur = next; } else { out.push([x1, h]); cur = h; }
      acc = x1;
    });
    return out;
  }
  console.assert(flightPath({ depElev: 0, arrInfo: { elev: 0 }, legs: [{ dist: 30 }] }, [2000]).map(([x, f]) => `${Math.round(x)}/${f}`).join(' ') === '0/0 5/2000 27/2000 30/1000'
    && flightPath({ depElev: 0, arrInfo: { elev: 0 }, legs: [{ dist: 5 }, { dist: 40 }] }, [6000, 6000]).map(([x, f]) => `${Math.round(x)}/${f}`).join(' ') === '0/0 5/2000 5/2000 15/6000 28/6000 45/1000', 'flightPath');
  // dessin de la coupe ; opts : light (impression), pos { nm, ft } (avion en mode GPS), id
  const CUT = { W: 1000, H: 330, L: 44, R: 10, T: 14, B: 34 };
  function cutGeom(v, b) {
    const o = b.optAlt, opt = o && !o.plan.some((c) => c.hard.length) ? o.plan.map((c) => c.alt) : null;
    const top = Math.min(12500, Math.max(4000, b.f.ft + 2500, ...b.legs.map((l) => (l.ft || 0) + 2500), v.maxTer + 2500, ...(opt || []).map((a) => a + 2000)));
    const { W, H, L, R, T, B } = CUT;
    return { opt, top, X: (nm) => L + nm / v.total * (W - L - R), Y: (ft) => H - B - Math.max(0, Math.min(ft, top)) / top * (H - B - T) };
  }
  // début de la nuit aéronautique le long de la route (NM), ou null si tout le vol est de jour
  function nightAlong(b) {
    const v = b.vprofile; if (!v || !b.night) return null;
    const q = v.profile.find((p) => { const r = routePosAt(b, p.along), st = sunTimes(r.at, r.p[0], r.p[1]); return st && r.at > new Date(st.set.getTime() + 30 * 6e4); });
    return q ? q.along : null;
  }
  function cutSvg(v, b, opts = {}) {
    if (!v) return '';
    const { W, H, L, R, T, B } = CUT, { opt, top, X, Y } = cutGeom(v, b), lt = opts.light;
    // light : version du PDF (prep-docs.js), sans graphisme : couleurs fixes ; à l'écran, couleurs du nouveau graphisme s'il les définit
    const C = lt ? { bg: '#fff', txt: '#222', ax: '#456', grid: '#000' } : { bg: skinCol('--aww-coupe-fond', '#0d1b2a'), txt: skinCol('--aww-coupe-texte', '#fff'), ax: skinCol('--aww-coupe-axe', '#9bd'), grid: skinCol('--aww-coupe-grille', '#fff') };
    const pad = v.total / Math.max(1, v.profile.length - 1) / 2;
    // espaces : polygone qui suit le relief quand la limite est en ASFC
    const conf = new Set(v.conflicts);
    const asp = v.segs.filter((sg) => sg.lower < top).map((sg) => {
      const col = !lt && sg.cls ? aspCol(sg.cls) : sg.color;   // PDF (light) : couleur d'origine
      const pts = sg.pts.length > 1 ? sg.pts : [[sg.from - pad, sg.pts[0][1]], [sg.from + pad, sg.pts[0][1]]];
      const xs = pts.map(([a], k) => (k === 0 ? Math.max(0, a - pad) : k === pts.length - 1 ? Math.min(v.total, a + pad) : a));
      const up = pts.map(([, g], k) => `${X(xs[k]).toFixed(1)},${Y(sg.upper + (sg.aglU ? g : 0)).toFixed(1)}`), lo = pts.map(([, g], k) => `${X(xs[k]).toFixed(1)},${Y(sg.lower + (sg.aglL ? g : 0)).toFixed(1)}`).reverse();
      const x0 = X(xs[0]), x1 = X(xs[xs.length - 1]), lim = `${sg.lowerS || sg.lower} – ${sg.upperS || sg.upper}`;
      const lbl = x1 - x0 > 60 ? `<text x="${(x0 + 3).toFixed(1)}" y="${(Y(Math.min(sg.upper + (sg.aglU ? Math.max(...sg.ter) : 0), top)) + 10).toFixed(1)}" font-size="9" fill="${col}" font-weight="bold">${esc(sg.name.slice(0, Math.floor((x1 - x0) / 5.5)))}</text>`
        + (x1 - x0 > 90 ? `<text x="${(x0 + 3).toFixed(1)}" y="${(Y(Math.min(sg.upper + (sg.aglU ? Math.max(...sg.ter) : 0), top)) + 20).toFixed(1)}" font-size="8" fill="${col}">${esc(lim)}</text>` : '') : '';
      return `<polygon points="${[...up, ...lo].join(' ')}" fill="${col}" fill-opacity="${conf.has(sg) ? .3 : .14}" stroke="${conf.has(sg) ? '#ff3b30' : col}" stroke-width="${conf.has(sg) ? 2 : 1}"><title>${esc(sg.name)} : ${esc(lim)}${sg.freq ? ' · ' + esc(sg.freq) : ''}</title></polygon>${lbl}`;
    }).join('');
    // nuages (GRAMET : couches à plus de 50 %, en rouge clair si entre 0 et -15 °C) et isotherme 0 °C
    const g = b.gramet && !b.gramet.err ? b.gramet.cols : [];
    const cw = g.length > 1 ? (g[1].along - g[0].along) / 2 : 4;
    const clouds = g.map((c) => c.lv.slice(0, -1).map((x, k) => { const y2 = c.lv[k + 1], cc = (x.cc + y2.cc) / 2, t = (x.T + y2.T) / 2; if (cc < 50 || x.z > top) return '';
      return `<rect x="${X(Math.max(0, c.along - cw)).toFixed(1)}" y="${Y(y2.z).toFixed(1)}" width="${(X(Math.min(v.total, c.along + cw)) - X(Math.max(0, c.along - cw))).toFixed(1)}" height="${Math.max(1, Y(x.z) - Y(y2.z)).toFixed(1)}" fill="${t <= 0 && t >= -15 ? '#ffb4b4' : lt ? '#90a4ae' : '#eceff1'}" fill-opacity="${(cc / 100 * .55).toFixed(2)}"><title>nuages ${Math.round(cc)} %, ${Math.round(t)} °C${t <= 0 && t >= -15 ? ' — givrage possible' : ''}</title></rect>`; }).join('')).join('');
    const g0 = g.filter((c) => c.iso0 != null);
    const iso = g0.length > 1 ? `<polyline points="${g0.map((c) => `${X(c.along).toFixed(1)},${Y(c.iso0).toFixed(1)}`).join(' ')}" fill="none" stroke="#4fc3f7" stroke-dasharray="5 4"><title>isotherme 0 °C</title></polyline>` : '';
    const ter = `M${X(0)},${Y(0)} ` + v.profile.map((p) => `L${X(p.along).toFixed(1)},${Y(p.ft).toFixed(1)}`).join(' ') + ` L${X(v.total)},${Y(0)} Z`;
    const line = (pts) => pts.map(([a, f]) => `${X(a).toFixed(1)},${Y(f).toFixed(1)}`).join(' ');
    const planned = b.legs.map((l) => l.ft || b.f.ft);
    const cruise = `<polyline points="${line(flightPath(b, planned))}" fill="none" stroke="#ff2bd6" stroke-width="2.5"><title>profil prévu ${[...new Set(planned)].join(' / ')} ft</title></polyline>`;
    const best = opt && opt.some((a, i) => a !== planned[i]) ? `<polyline points="${line(flightPath(b, opt))}" fill="none" stroke="#2ecc40" stroke-width="2" stroke-dasharray="6 4"><title>profil conseillé ${opt.join(' → ')} ft</title></polyline>` : '';
    const step = top > 8000 ? 2000 : 1000, grid = [];
    for (let f = 0; f <= top; f += step) grid.push(`<line x1="${L}" x2="${W - R}" y1="${Y(f)}" y2="${Y(f)}" stroke="${C.grid}" stroke-opacity=".08"/><text x="${L - 4}" y="${Y(f) + 3}" font-size="9" fill="${C.ax}" text-anchor="end">${f}</text>`);
    const nmStep = v.total > 120 ? 20 : v.total > 50 ? 10 : 5;
    for (let n = 0; n <= v.total; n += nmStep) grid.push(`<text x="${X(n)}" y="${H - B + 11}" font-size="8" fill="${C.ax}" text-anchor="middle">${n}</text>`);
    let acc = 0, lastX = -99; const mk = [];
    // nom des points : sauté s'il chevauche le précédent ou l'arrivée (branches très courtes)
    b.legs.forEach((lg, i) => { const x = X(acc), show = x - lastX > 45 && X(v.total) - x > 45; if (show) lastX = x;
      mk.push(`<line x1="${x}" x2="${x}" y1="${T}" y2="${H - B}" stroke="${C.grid}" stroke-opacity="${i ? .3 : 0}"/>${show ? `<text x="${x + (i ? 0 : 2)}" y="${H - 6}" font-size="9" fill="${C.txt}" text-anchor="${i ? 'middle' : 'start'}">${esc(lg.from)}</text>` : ''}`); acc += lg.dist; });
    mk.push(`<text x="${X(v.total) - 2}" y="${H - 6}" font-size="9" fill="${C.txt}" text-anchor="end">${esc(b.ids[b.ids.length - 1])}</text>`);
    const wx = b.wxRoute && b.wxRoute.pts ? b.wxRoute.pts.map((p) => `<circle cx="${X(p.along).toFixed(1)}" cy="${H - B + 20}" r="3.5" fill="${WXCOL[p.level]}"><title>${esc(utc(p.at))} ${esc(WXTXT[p.level])} ${esc(p.why.join(', '))}</title></circle>`).join('') : '';
    const calls = callPoints(b).map((c) => `<g><line x1="${X(c.nm).toFixed(1)}" x2="${X(c.nm).toFixed(1)}" y1="${T}" y2="${H - B}" stroke="#ffd60a" stroke-dasharray="2 3" stroke-opacity=".7"/><text x="${(X(c.nm) + 2).toFixed(1)}" y="${T + 22}" font-size="10">📞</text><title>Appeler ${esc(c.sg.name)}${c.sg.freq ? ' ' + esc(c.sg.freq) : ''} vers ${c.nm.toFixed(0)} NM (${utc(c.at)}) pour la clairance</title></g>`).join('');
    const tb = turnBacks(b).map((x) => `<g><line x1="${X(x.at).toFixed(1)}" x2="${X(x.at).toFixed(1)}" y1="${T}" y2="${H - B}" stroke="#ff9f0a" stroke-width="2" stroke-dasharray="6 3"/><text x="${(X(x.at) + 3).toFixed(1)}" y="${T + 36}" font-size="11" fill="#ff9f0a">↩ ${esc(x.back.icao)}</text><title>Demi-tour au plus tard ici si la base est sous ${x.need} ft (prévu ~${x.bad.baseAmsl} ft plus loin) : repli ${esc(x.back.icao)}</title></g>`).join('');
    const va = ((b.vallee && b.vallee.ko) || []).map((k) => `<g><rect x="${X(k.from).toFixed(1)}" y="${T}" width="${Math.max(3, X(Math.min(v.total, k.to + .25)) - X(k.from)).toFixed(1)}" height="${H - B - T}" fill="${k.col ? '#ff9f0a' : '#ff3b30'}" fill-opacity=".28"><title>${k.col ? 'Passage étroit' : 'Demi-tour impossible'}</title></rect>${k.dernier != null ? `<line x1="${X(k.dernier).toFixed(1)}" x2="${X(k.dernier).toFixed(1)}" y1="${T}" y2="${H - B}" stroke="#ff3b30" stroke-width="2"/><text x="${(X(k.dernier) - 3).toFixed(1)}" y="${T + 64}" font-size="10" font-weight="bold" fill="#ff3b30" text-anchor="end">↩ dernier demi-tour</text>` : ''}</g>`).join('');
    const cab = PV.cablesGenants(b).filter((c) => c.ft != null).map((c) => `<g><path d="M${X(c.along).toFixed(1)},${H - B} V${Y(c.ft).toFixed(1)} m-5,4 h10" stroke="#ff3b30" stroke-width="2" fill="none"/><title>${esc(c.nom || c.nature)} : câble jusqu'à ${c.ft} ft</title></g>`).join('');
    const pp = pnrEtp(b), ppm = pp ? [[pp.etp, 'ETP', '#64d2ff', 'Point équitemps : au-delà, continuer est plus rapide que revenir au départ'], [pp.pnr, 'PNR', '#ff6b6b', 'Point de non-retour : au-delà, plus assez de carburant pour revenir au départ avec la réserve finale']]
      .filter(([nm]) => nm > 0 && nm < v.total).map(([nm, l, c, t]) => `<g><line x1="${X(nm).toFixed(1)}" x2="${X(nm).toFixed(1)}" y1="${T}" y2="${H - B}" stroke="${c}" stroke-width="1.5" stroke-dasharray="3 3"/><text x="${(X(nm) + 3).toFixed(1)}" y="${T + 50}" font-size="10" font-weight="bold" fill="${c}">${l}</text><title>${t} (${nm.toFixed(0)} NM)</title></g>`).join('') : '';
    // nuit aéronautique : zone sombre à partir du point où l'on passerait après coucher + 30 min
    const nA = nightAlong(b), night = nA != null ? `<rect x="${X(nA)}" y="${T}" width="${X(v.total) - X(nA)}" height="${H - B - T}" fill="#1a237e" fill-opacity=".35"><title>nuit aéronautique à partir de ${nA.toFixed(0)} NM</title></rect><text x="${X(nA) + 3}" y="${T + 10}" font-size="9" fill="#9fa8da">🌙 nuit aéro</text>` : '';
    // vent du modèle (GRAMET) au niveau le plus proche de l'altitude prévue, une flèche sur deux colonnes : la flèche va où le vent pousse
    const wind = g.filter((c, k) => k % 2 === 0 && c.lv && c.lv.length).map((c) => {
      const lv = c.lv.reduce((m, x) => (Math.abs(x.z - b.f.ft) < Math.abs(m.z - b.f.ft) ? x : m), c.lv[0]); if (lv.ws == null || lv.wd == null) return '';
      const x = X(c.along).toFixed(1), y = (Y(b.f.ft) - 14).toFixed(1);
      return `<g transform="translate(${x},${y})"><g transform="rotate(${(lv.wd + 180) % 360})"><path d="M0,7 V-7 M-3,-3 L0,-7 L3,-3" stroke="#ffd60a" stroke-width="1.6" fill="none"/></g><text y="-10" font-size="8" fill="#ffd60a" text-anchor="middle">${Math.round(lv.ws)}</text><title>Vent ${String(Math.round(lv.wd)).padStart(3, '0')}° ${Math.round(lv.ws)} kt vers ${Math.round(lv.z / 100) * 100} ft (modèle, ${esc(utc(c.at))})</title></g>`;
    }).join('');
    const rain = g.filter((c) => c.rr >= 0.1).map((c) => `<rect x="${(X(c.along) - 3).toFixed(1)}" y="${(H - B - Math.min(30, c.rr * 8)).toFixed(1)}" width="6" height="${Math.min(30, c.rr * 8).toFixed(1)}" fill="#40a9ff" fill-opacity=".75"><title>Précipitations ${c.rr} mm/h (modèle, ${esc(utc(c.at))})</title></rect>`).join('');
    // observé : nuages des METAR du départ, de l'arrivée (un point par couche, base au-dessus du terrain)
    const obs = [[b.depInfo, 0], [b.arrInfo, v.total]].filter(([t]) => t && A.metars[t.id] && A.aptByIcao[t.id]).flatMap(([t, nm]) => {
      const m = A.metars[t.id], el = +A.aptByIcao[t.id].elev || 0, hhm = m.obsTime ? new Date(m.obsTime * 1000).toISOString().slice(11, 16) + 'Z' : '?';
      return (m.clouds || []).filter((c) => c.base != null && el + c.base <= top).map((c) => `<circle cx="${(X(nm) + (nm ? -6 : 6)).toFixed(1)}" cy="${Y(el + c.base).toFixed(1)}" r="4.5" fill="#fff" stroke="#000" stroke-width="1.2"><title>Observé (METAR ${esc(t.id)} ${hhm}) : ${esc(c.cover)} à ${c.base} ft sol, soit ~${el + c.base} ft</title></circle>`);
    }).join('');
    const ac = opts.pos ? `<g transform="translate(${X(opts.pos.nm).toFixed(1)},${Y(opts.pos.ft).toFixed(1)})"><circle r="6" fill="#00e5ff" stroke="#000"/><line x1="0" x2="0" y1="6" y2="${(H - B - Y(opts.pos.ft)).toFixed(1)}" stroke="#00e5ff" stroke-dasharray="2 2"/></g>` : '';
    return `<svg ${opts.id ? `id="${opts.id}" data-h="${esc(store.get('vpHide', []).join(' '))}"` : ''} viewBox="0 0 ${W} ${H}" width="100%" xmlns="http://www.w3.org/2000/svg" style="background:${C.bg};border-radius:6px;display:block;touch-action:pan-y" font-family="Helvetica, Arial, sans-serif">
      <rect width="${W}" height="${H}" fill="${C.bg}"/>${grid.join('')}${night}<g class="L-cld">${clouds}</g><g class="L-asp">${asp}</g><g class="L-cld">${iso}</g><g class="L-rr">${rain}</g><path d="${ter}" fill="#8d6e63"/>${cruise}${best}<g class="L-wind">${wind}</g><g class="L-obs">${obs}</g>${calls}${tb}${va}${cab}${ppm}${(b.fields || []).map((x) => `<path d="M${X(x.along).toFixed(1)},${H - B - 1} l-5,-9 h10 z" fill="#2ecc40"><title>Champ ${x.L} × ${x.W} m à ${x.along.toFixed(0)} NM</title></path>`).join('')}${glideGaps(b).map((g) => `<rect x="${X(g.from).toFixed(1)}" y="${H - B - 4}" width="${Math.max(2, X(g.to) - X(g.from)).toFixed(1)}" height="4" fill="#ff3b30"><title>Hors de portée de plané d'un terrain de ${g.from.toFixed(0)} à ${g.to.toFixed(0)} NM (il faudrait ${g.need} ft)</title></rect>`).join('')}${b.osmObst ? b.osmObst.turbines.filter((t) => t.top).map((t) => `<line x1="${X(t.along).toFixed(1)}" x2="${X(t.along).toFixed(1)}" y1="${Y(t.top - t.ft).toFixed(1)}" y2="${Y(t.top).toFixed(1)}" stroke="#00e5ff" stroke-width="2"><title>Éolienne ${t.ft} ft (sommet ~${t.top} ft) : OpenStreetMap, non officiel</title></line>`).join('') + b.osmObst.lines.map((l) => `<text x="${X(l.along).toFixed(1)}" y="${(Y(l.gnd) - 4).toFixed(1)}" font-size="13" text-anchor="middle">⚡<title>Ligne haute tension${l.kv ? ' ' + l.kv + ' kV' : ''} à ${l.along.toFixed(0)} NM : OpenStreetMap, non officiel</title></text>`).join('') : ''}${mk.join('')}<g class="L-wx">${wx}</g>${ac}
      <line class="vp-cur" x1="0" x2="0" y1="${T}" y2="${H - B}" stroke="#ffd60a" stroke-width="1" visibility="hidden"/></svg>`;
  }
  function profileSvg(v, b, sfx = '') {
    if (!v) return '';
    const conf = new Set(v.conflicts), pad = v.total / Math.max(1, v.profile.length - 1) / 2, best = cutGeom(v, b).opt;
    const nA = nightAlong(b), nt = b.night, marg = nt ? Math.round((nt.night - b.eta) / 6e4) : null;
    const hide = new Set(store.get('vpHide', []));
    return `<div class="vp-wrap">${cutSvg(v, b, { id: 'pf-vp' + sfx })}
      <div class="vp-ctl row"><span class="vp-alt" role="group" aria-label="Altitude de croisière à essayer"><button type="button" class="btn" data-alt="-500" aria-label="500 ft plus bas">−</button> <b data-alt-v>${b.f.ft} ft</b> <button type="button" class="btn" data-alt="500" aria-label="500 ft plus haut">+</button></span>
        ${VP_LAYERS.map(([k, l]) => `<label class="vp-l"><input type="checkbox" data-vpl="${k}"${hide.has(k) ? '' : ' checked'}> ${l}</label>`).join('')}</div>
      <p class="meta" data-alt-msg${sfx}></p>
      <div class="meta" id="pf-vpinfo${sfx}" style="min-height:2.6em">Survole ou touche la coupe pour voir le relief et les espaces à cet endroit (le point s'affiche aussi sur la carte). <button class="btn" id="pf-vp-big${sfx}">Agrandir</button></div>
      ${nt ? `<p class="meta">${nA != null ? `🌙 <b>Nuit aéronautique à partir de ${nA.toFixed(0)} NM</b>` : `☀️ Vol de jour : arrivée ${utc(b.eta)}, nuit aéro à ${esc(b.f.arr)} ${utc(nt.night)}`}${marg != null && marg > 0 ? ` — marge ${hhmm(marg)} : départ au plus tard ${utc(nt.latestDep)}` : ''}.</p>` : ''}
      <p class="meta"><span style="color:#ff2bd6">━</span> profil prévu${best ? ` · <span style="color:#2ecc40">╌</span> profil conseillé` : ''} · <span style="color:#4fc3f7">╌</span> isotherme 0 °C · nuages en gris (rouge clair : givrage possible) ·
        espaces : <span style="color:${aspCol('A')}">A</span> <span style="color:${aspCol('C')}">C</span> <span style="color:${aspCol('D')}">D</span> <span style="color:${aspCol('E')}">E</span>, zones <span style="color:#ff3b30">AZBA</span> <span style="color:#d81b60">P</span> <span style="color:#8e24aa">R</span> <span style="color:#fb8c00">D</span> · contour rouge = traversé à l'altitude prévue · 📞 = appeler pour la clairance (5 NM avant). · <b>styles</b> : trait plein = prévu (modèle), pointillé = interpolé ou conseillé, ⚪ = observé (METAR) · <span style="color:#ffd60a">↑</span> vent du modèle à l'altitude prévue (kt) · <span style="color:#40a9ff">▮</span> précipitations (modèle)</p></div>
      ${v.segs.length ? `<details><summary><b>Espaces et zones traversés</b> (${v.segs.length})</summary><table class="legs"><tr><th>Espace</th><th>De – à (NM)</th><th>Limites</th><th>Fréquence</th></tr>
        ${[...v.segs].sort((x, y) => x.from - y.from).map((sg) => `<tr${conf.has(sg) ? ' style="color:#ff6b6b;font-weight:bold"' : ''}><td style="text-align:left">${esc(sg.name)}</td><td>${Math.max(0, sg.from - pad).toFixed(0)} – ${Math.min(v.total, sg.to + pad).toFixed(0)}</td><td>${esc(sg.lowerS || sg.lower)} – ${esc(sg.upperS || sg.upper)}</td><td>${esc(sg.freq || '–')}</td></tr>`).join('')}</table></details>` : ''}`;
  }
  // calques de la coupe (masqués : retenus sur l'appareil) ; trait plein = prévu, pointillé = interpolé, point = observé
  const VP_LAYERS = [['asp', 'Espaces et zones'], ['cld', 'Nuages et 0 °C'], ['wind', 'Vent'], ['rr', 'Précipitations'], ['obs', 'Observé (METAR)'], ['wx', 'Météo de route']];
  // altitude essayée avec + / − : espaces pénétrés et marge sur le relief recalculés sur place ; temps, carburant et vent ne changent pas
  function altTry(v, b, ft) {
    const conf = conflictsOf(v.segs, v.total, ft), marg = ft - v.maxTer;
    return { v: { ...v, conflicts: conf }, b: { ...b, f: { ...b.f, ft }, legs: b.legs.map((l) => ({ ...l, ft })) },
      msg: `À ${ft} ft : ${conf.length ? `pénètre ${conf.map((c) => c.name).slice(0, 4).join(', ')}${conf.length > 4 ? ` et ${conf.length - 4} autre(s)` : ''} (espace contrôlé : clairance ; zone P, R ou RTBA : à éviter ou activité à vérifier)` : 'aucun espace ni zone pénétré hors départ et arrivée'} · marge sur le point le plus haut sous la route ${marg} ft${marg < 1000 ? ' (moins de 1000 ft)' : ''}.` };
  }
  console.assert((() => { const v = { segs: [{ name: 'TMA', from: 20, to: 40, lower: 3500, upper: 6500, ter: [300] }], total: 60, maxTer: 1800, conflicts: [] }, b = { f: { ft: 2500 }, legs: [{ ft: 2500 }] };
    const lo = altTry(v, b, 3000), hi = altTry(v, b, 4000);
    return !lo.v.conflicts.length && /marge .* 1200 ft\./.test(lo.msg) && hi.v.conflicts.length === 1 && /pénètre TMA/.test(hi.msg) && hi.b.legs[0].ft === 4000 && b.f.ft === 2500 && /moins de 1000 ft/.test(altTry(v, b, 2500).msg); })(), 'altTry');
  // curseur sur la coupe : relief et espaces à la position survolée
  function bindProfile(b, sfx) {
    const sv0 = $('#pf-vp' + sfx); if (!sv0 || !b.vprofile) return;
    cursorOn(b, sv0, $('#pf-vpinfo' + sfx));
    const wrap = sv0.closest('.vp-wrap');
    wrap.querySelectorAll('[data-vpl]').forEach((c) => c.addEventListener('change', () => {
      const h = new Set(store.get('vpHide', [])); if (c.checked) h.delete(c.dataset.vpl); else h.add(c.dataset.vpl);
      store.set('vpHide', [...h]); const sv = $('#pf-vp' + sfx); if (sv) sv.setAttribute('data-h', [...h].join(' '));
    }));
    let ft = b.f.ft;
    wrap.querySelectorAll('[data-alt]').forEach((bt) => bt.addEventListener('click', () => {
      ft = Math.max(500, Math.min(12000, ft + parseInt(bt.dataset.alt, 10)));
      const t = altTry(b.vprofile, b, ft), sv = $('#pf-vp' + sfx);
      if (sv) sv.outerHTML = cutSvg(t.v, t.b, { id: 'pf-vp' + sfx });
      const sv2 = $('#pf-vp' + sfx); if (sv2) cursorOn({ ...t.b, vprofile: t.v }, sv2, $('#pf-vpinfo' + sfx));
      wrap.querySelector('[data-alt-v]').textContent = `${ft} ft`;
      wrap.querySelector(`[data-alt-msg${sfx}]`).textContent = ft === b.f.ft ? '' : `${t.msg} Temps, carburant, vent et tableau des espaces ci-dessous restent ceux de ${b.f.ft} ft : relance le calcul à cette altitude.`;
    }));
    // en grand : bandeau en bas de l'écran, sur toute la largeur (comme les applications de navigation)
    $('#pf-vp-big' + sfx).addEventListener('click', () => {
      document.getElementById('vp-big')?.remove();
      const d = document.createElement('div'); d.id = 'vp-big';
      d.innerHTML = `<button class="btn" style="float:right">Fermer</button><b>✈️ Coupe ${esc(b.ids.join(' → '))}</b><div class="meta vp-info">Survole ou touche la coupe.</div>`;
      const c = ($('#pf-vp' + sfx) || sv0).cloneNode(true); c.removeAttribute('id'); d.insertBefore(c, d.querySelector('.vp-info'));
      d.querySelector('button').addEventListener('click', () => d.remove());
      document.body.appendChild(d); cursorOn(b, c, d.querySelector('.vp-info'));
    });
  }
  let cutMark = null;
  function cursorOn(b, sv, info) {
    const v = b.vprofile;
    const cur = sv.querySelector('.vp-cur'), { W, L: Lm, R } = CUT;
    const show = (e) => {
      const pt = sv.createSVGPoint(); pt.x = e.clientX; pt.y = e.clientY; const x = pt.matrixTransform(sv.getScreenCTM().inverse()).x;
      const nm = Math.max(0, Math.min(v.total, (x - Lm) / (W - Lm - R) * v.total));
      const p = v.profile.reduce((m, q) => (Math.abs(q.along - nm) < Math.abs(m.along - nm) ? q : m), v.profile[0]);
      const sp = v.segs.filter((sg) => nm >= sg.from - 1.5 && nm <= sg.to + 1.5).map((sg) => `${sg.name} ${sg.lower + (sg.aglL ? p.ft : 0)}–${sg.upper + (sg.aglU ? p.ft : 0)} ft`);
      let acc = 0; const lg = b.legs.find((l) => (acc += l.dist) >= nm) || b.legs[b.legs.length - 1];
      cur.setAttribute('x1', x); cur.setAttribute('x2', x); cur.setAttribute('visibility', 'visible');
      // météo : point de calcul le plus proche (prévu s'il est à moins de 2 NM, sinon le plus proche, entre deux points) et niveau GRAMET le plus proche de l'altitude
      const wp = ((b.wxRoute && b.wxRoute.pts) || []).reduce((m, q) => (!m || Math.abs(q.along - nm) < Math.abs(m.along - nm) ? q : m), null);
      const gc = b.gramet && !b.gramet.err ? b.gramet.cols.reduce((m, q) => (!m || Math.abs(q.along - nm) < Math.abs(m.along - nm) ? q : m), null) : null;
      const gl = gc && gc.lv.length ? gc.lv.reduce((m, x) => (Math.abs(x.z - b.f.ft) < Math.abs(m.z - b.f.ft) ? x : m), gc.lv[0]) : null;
      const met = [wp && `${WXTXT[wp.level]}${wp.why.length ? ` (${wp.why.join(', ')})` : ''}, ${Math.abs(wp.along - nm) <= 2 ? 'prévu' : `point de calcul le plus proche à ${Math.abs(wp.along - nm).toFixed(0)} NM`} ${utc(wp.at)}`,
        gl && gl.ws != null && `vent ${String(Math.round(gl.wd)).padStart(3, '0')}°/${Math.round(gl.ws)} kt et ${Math.round(gl.T)} °C vers ${Math.round(gl.z / 100) * 100} ft (modèle)`].filter(Boolean);
      info.innerHTML = `<b>${nm.toFixed(0)} NM</b> (${esc(lg.from)}→${esc(lg.to)}) · relief ${p.ft} ft <small>(modèle de terrain)</small> · ${sp.length ? esc(sp.join(' · ')) : 'classe G (hors espaces et zones)'} <small>(SIA)</small>${met.length ? `<br>Météo : ${esc(met.join(' · '))} <small>(Open-Meteo)</small>` : ''}`;
    };
    sv.addEventListener('pointermove', show); sv.addEventListener('pointerdown', show);
    // lien avec la carte : le point survolé s'affiche sur la route ; un clic centre la carte dessus
    const mk = (nm) => { const p = routePosAt(b, nm).p; if (!cutMark) cutMark = L.circleMarker(p, { radius: 7, color: '#000', weight: 2, fillColor: '#ffd60a', fillOpacity: 1, interactive: false }).addTo(map); else cutMark.setLatLng(p); return p; };
    const nmOf = (e) => { const pt = sv.createSVGPoint(); pt.x = e.clientX; pt.y = e.clientY; return Math.max(0, Math.min(v.total, (pt.matrixTransform(sv.getScreenCTM().inverse()).x - Lm) / (W - Lm - R) * v.total)); };
    sv.addEventListener('pointermove', (e) => mk(nmOf(e)));
    sv.addEventListener('click', (e) => map.panTo(mk(nmOf(e))));
    sv.addEventListener('pointerleave', () => { if (cutMark) { map.removeLayer(cutMark); cutMark = null; } });
  }



  // ================================================================== GRAMET (coupe météo le long de la route)
  // Modèle Open-Meteo (AROME / ARPEGE / ECMWF selon disponibilité) par niveau de pression, à l'heure de passage :
  // nuages par niveau, givrage probable (0 à -15 °C dans le nuage ou HR ≥ 85 %), isothermes 0 / -10 °C, vent, précipitations.
  const GLV = [1000, 950, 900, 850, 800, 700, 600, 500];
  const grametCache = new Map();
  async function gramet(b) {
    const horizon = (b.depT - Date.now()) / 864e5;
    if (horizon < -1 || horizon > 15) return { err: 'prévisions disponibles à 16 jours' };
    const total = b.totDist, n = Math.min(24, Math.max(8, Math.round(total / 8)));
    const cols = [];
    for (let k = 0; k <= n; k++) cols.push({ along: total * k / n, ...routePosAt(b, total * k / n) });
    const days = wxDays(cols.map((c) => c.at));
    const vars = GLV.flatMap((l) => ['temperature', 'relative_humidity', 'cloud_cover', 'wind_speed', 'wind_direction', 'geopotential_height'].map((v) => `${v}_${l}hPa`));
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${cols.map((c) => c.p[0].toFixed(3)).join(',')}&longitude=${cols.map((c) => c.p[1].toFixed(3)).join(',')}`
      + `&hourly=${vars.join(',')},freezing_level_height,precipitation,cape,weather_code`
      + `&wind_speed_unit=kn&timezone=UTC&start_date=${days[0]}&end_date=${days[days.length - 1]}`;
    let d = grametCache.get(url);
    if (!d) {
      d = await omFetch(url); if (!Array.isArray(d)) d = [d];
      grametCache.set(url, d);
    }
    // prévision au point i de la route, à l'heure t ; null hors des jours demandés
    const lis = (i, t) => {
      const h = d[i].hourly, idx = h.time.indexOf(new Date(Math.round(t / 36e5) * 36e5).toISOString().slice(0, 13) + ':00'); return idx < 0 ? null : lisIdx(i, idx);
    };
    const lisIdx = (i, idx) => {
      const h = d[i].hourly, c = {}, g = (k) => (h[k] ? h[k][idx] : null);
      c.lv = GLV.map((l) => {
        const rh = g(`relative_humidity_${l}hPa`); let cc = g(`cloud_cover_${l}hPa`);
        if (cc == null && rh != null) cc = Math.max(0, Math.min(100, (rh - 75) / 25 * 100));
        return { l, z: g(`geopotential_height_${l}hPa`) != null ? g(`geopotential_height_${l}hPa`) * 3.281 : null, T: g(`temperature_${l}hPa`), rh, cc: cc ?? 0, ccLu: cc, ws: g(`wind_speed_${l}hPa`), wd: g(`wind_direction_${l}hPa`) };
      }).filter((x) => x.z != null && !isNaN(x.z) && x.T != null);
      c.frz = g('freezing_level_height') != null ? g('freezing_level_height') * 3.281 : null;
      c.rr = g('precipitation'); c.cape = g('cape'); c.wc = g('weather_code');
      c.elev = (d[i].elevation || 0) * 3.281;
      const iso = (t) => { for (let k = 0; k < c.lv.length - 1; k++) { const a = c.lv[k], z = c.lv[k + 1]; if (a.T >= t && z.T < t) return a.z + (z.z - a.z) * (a.T - t) / (a.T - z.T); } return c.lv.length && c.lv[0].T < t ? 0 : null; };
      c.iso0 = iso(0) ?? c.frz; c.iso10 = iso(-10);
      c.icing = c.lv.some((x) => x.T <= 0 && x.T >= -15 && (x.cc >= 50 || x.rh >= 90) && ftsEntre(b.legs, b.f.ft, c.along).some((ft) => Math.abs(x.z - ft) < 1500));
      return c;
    };
    cols.forEach((c, i) => Object.assign(c, lis(i, c.at) || lisIdx(i, 0)));
    const ex = cols.flatMap((c) => c.lv.filter((x) => ftsEntre(b.legs, b.f.ft, c.along).some((ft) => Math.abs(x.z - ft) < 1200))).map((x) => x.cc);
    return { cols, total, lis, maxCcCruise: ex.length ? Math.max(...ex) : 0, icing: cols.some((c) => c.icing), storm: cols.some((c) => (c.wc ?? 0) >= 95 || (c.cape ?? 0) >= 800), minIso0: Math.min(...cols.map((c) => c.iso0 ?? 99999)) };
  }
  function ogimetUrl(b) {
    const ids = b.ids.filter((x) => /^[A-Z]{4}$/.test(x) && A.aptByIcao[x]);
    const fl = String(Math.max(10, Math.round(b.f.ft / 100))).padStart(3, '0');
    return `https://www.ogimet.com/display_gramet.php?lang=fr&icao=${ids.join('_')}&hini=0&tref=${Math.floor(b.depT / 1000)}&hfin=${Math.max(1, Math.ceil(b.totMin / 60))}&fl=${fl}&submit=submit`;
  }
  function drawGramet(cv, g, b) {
    const ctx = cv.getContext('2d'), W = cv.width, H = cv.height, u = W / 1000;
    const L0 = 52 * u, R0 = W - 14 * u, T0 = 34 * u, B0 = H - 62 * u;
    const top = Math.min(18000, Math.max(10000, Math.ceil((b.f.ft + 5000) / 1000) * 1000));
    const X = (nm) => L0 + nm / g.total * (R0 - L0), Y = (ft) => B0 - Math.max(0, Math.min(ft, top)) / top * (B0 - T0);
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, W, H);
    const sky = ctx.createLinearGradient(0, T0, 0, B0); sky.addColorStop(0, '#d9ecff'); sky.addColorStop(1, '#f4f9ff');
    ctx.fillStyle = sky; ctx.fillRect(L0, T0, R0 - L0, B0 - T0);
    ctx.save(); ctx.beginPath(); ctx.rect(L0, T0, R0 - L0, B0 - T0); ctx.clip();
    // hachures givrage
    const pc = document.createElement('canvas'); pc.width = pc.height = Math.round(10 * u);
    const px = pc.getContext('2d'); px.strokeStyle = 'rgba(214,0,90,.8)'; px.lineWidth = 1.6 * u;
    px.beginPath(); px.moveTo(0, pc.height); px.lineTo(pc.width, 0); px.stroke();
    const hatch = ctx.createPattern(pc, 'repeat');
    const cols = g.cols;
    cols.forEach((c, i) => {
      const xa = i ? (X(cols[i - 1].along) + X(c.along)) / 2 : L0, xb = i < cols.length - 1 ? (X(c.along) + X(cols[i + 1].along)) / 2 : R0;
      const lv = [{ ...c.lv[0], z: Math.min(0, c.lv[0] ? c.lv[0].z : 0) }, ...c.lv];
      for (let k = 0; k < lv.length - 1; k++) {
        const a = lv[k], z = lv[k + 1], cc = (a.cc + z.cc) / 2, T = (a.T + z.T) / 2, rh = (a.rh + z.rh) / 2;
        const ya = Y(a.z), yz = Y(z.z);
        if (cc > 5) { ctx.fillStyle = `rgba(80,92,110,${Math.min(.85, cc / 100 * .85).toFixed(2)})`; ctx.fillRect(xa, yz, xb - xa + .6, ya - yz + .6); }
        if (T <= 0 && T >= -15 && (cc >= 50 || rh >= 90)) { ctx.fillStyle = hatch; ctx.fillRect(xa, yz, xb - xa + .6, ya - yz + .6); }
      }
    });
    // isothermes
    const isoLine = (k, col, w, dash) => {
      ctx.strokeStyle = col; ctx.lineWidth = w * u; ctx.setLineDash(dash.map((x) => x * u)); ctx.beginPath(); let on = false;
      cols.forEach((c) => { const v = c[k]; if (v == null) { on = false; return; } const x = X(c.along), y = Y(v); if (on) ctx.lineTo(x, y); else { ctx.moveTo(x, y); on = true; } });
      ctx.stroke(); ctx.setLineDash([]);
    };
    isoLine('iso0', '#0057d9', 3, [10, 6]); isoLine('iso10', '#00a2c7', 1.8, [4, 5]);
    // relief
    const prof = b.vprofile && b.vprofile.profile && b.vprofile.profile.length ? b.vprofile.profile.map((p) => [p.along, p.ft]) : cols.map((c) => [c.along, c.elev]);
    ctx.fillStyle = skinCol('--aww-relief', '#8d6e63'); ctx.beginPath(); ctx.moveTo(X(0), B0);
    prof.forEach(([a, f]) => ctx.lineTo(X(a), Y(f))); ctx.lineTo(X(g.total), B0); ctx.closePath(); ctx.fill();
    // altitude de croisière
    ctx.strokeStyle = '#ff2bd6'; ctx.lineWidth = 3 * u; ctx.beginPath(); ctx.moveTo(L0, Y(b.f.ft)); ctx.lineTo(R0, Y(b.f.ft)); ctx.stroke();
    // vent (barbules)
    const barb = (x, y, dir, spd) => {
      if (spd == null || dir == null) return;
      const L = 24 * u, th = rad(dir), dx = Math.sin(th), dy = -Math.cos(th);
      ctx.strokeStyle = '#1b2a3a'; ctx.fillStyle = '#1b2a3a'; ctx.lineWidth = 1.4 * u;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + dx * L, y + dy * L); ctx.stroke();
      ctx.beginPath(); ctx.arc(x, y, 2 * u, 0, 7); ctx.fill();
      let s = Math.round(spd / 5) * 5, pos = L;
      const nx = -dy, ny = dx, fl = 10 * u;
      const ex = (p) => [x + dx * p, y + dy * p];
      while (s >= 50) { const [a1, b1] = ex(pos), [a2, b2] = ex(pos - 6 * u); ctx.beginPath(); ctx.moveTo(a1, b1); ctx.lineTo(a1 + nx * fl, b1 + ny * fl); ctx.lineTo(a2, b2); ctx.fill(); pos -= 8 * u; s -= 50; }
      while (s >= 10) { const [a1, b1] = ex(pos); ctx.beginPath(); ctx.moveTo(a1, b1); ctx.lineTo(a1 + nx * fl + dx * 4 * u, b1 + ny * fl + dy * 4 * u); ctx.stroke(); pos -= 4.5 * u; s -= 10; }
      if (s >= 5) { if (pos === L) pos -= 4.5 * u; const [a1, b1] = ex(pos); ctx.beginPath(); ctx.moveTo(a1, b1); ctx.lineTo(a1 + nx * fl / 2 + dx * 2 * u, b1 + ny * fl / 2 + dy * 2 * u); ctx.stroke(); }
    };
    const step = Math.max(1, Math.round(cols.length / 9));
    cols.forEach((c, i) => { if (i % step) return; c.lv.forEach((x) => { if ([900, 850, 700, 600, 500].includes(x.l) && x.z > (c.elev || 0) + 300 && x.z < top - 400) barb(X(c.along), Y(x.z), x.wd, x.ws); }); });
    ctx.restore();
    // points tournants
    ctx.font = `700 ${12 * u}px Helvetica, Arial`; ctx.fillStyle = '#1b2a3a'; ctx.strokeStyle = 'rgba(27,42,58,.35)'; ctx.lineWidth = 1 * u;
    let acc = 0, lastR = -1e9;
    const endName = b.legs[b.legs.length - 1].to, endL = R0 - ctx.measureText(endName).width - 8 * u;
    ctx.textAlign = 'right'; ctx.fillText(endName, R0, T0 - 6 * u);
    b.legs.forEach((lg, i) => {
      const x = X(acc), w = ctx.measureText(lg.from).width;
      if (i) { ctx.beginPath(); ctx.moveTo(x, T0); ctx.lineTo(x, B0); ctx.stroke(); }
      const xl = i ? x - w / 2 : x;
      if (xl > lastR + 6 * u && xl + w < endL) { ctx.textAlign = 'left'; ctx.fillText(lg.from, xl, T0 - 6 * u); lastR = xl + w; }
      acc += lg.dist;
    });
    // axe vertical
    ctx.font = `${11 * u}px Helvetica, Arial`; ctx.textAlign = 'right'; ctx.fillStyle = '#334';
    for (let f = 0; f <= top; f += 2000) { ctx.fillText(f ? `${f / 1000}k ft` : 'MSL', L0 - 5 * u, Y(f) + 4 * u); ctx.strokeStyle = 'rgba(0,0,0,.07)'; ctx.beginPath(); ctx.moveTo(L0, Y(f)); ctx.lineTo(R0, Y(f)); ctx.stroke(); }
    ctx.strokeStyle = '#334'; ctx.lineWidth = 1.2 * u; ctx.strokeRect(L0, T0, R0 - L0, B0 - T0);
    // bandeau précipitations / orages + heures
    const P0 = B0 + 6 * u, PH = 20 * u;
    ctx.fillStyle = '#f0f4f8'; ctx.fillRect(L0, P0, R0 - L0, PH);
    cols.forEach((c, i) => {
      const xa = i ? (X(cols[i - 1].along) + X(c.along)) / 2 : L0, xb = i < cols.length - 1 ? (X(c.along) + X(cols[i + 1].along)) / 2 : R0;
      if (c.rr > 0.05) { const h = Math.min(1, c.rr / 4) * PH; ctx.fillStyle = c.rr >= 1 ? '#1565c0' : '#64b5f6'; ctx.fillRect(xa, P0 + PH - h, xb - xa, h); }
      if ((c.wc ?? 0) >= 95 || (c.cape ?? 0) >= 800) { ctx.fillStyle = '#e65100'; ctx.font = `700 ${14 * u}px Helvetica, Arial`; ctx.textAlign = 'center'; ctx.fillText('ϟ', (xa + xb) / 2, P0 + 15 * u); }
    });
    ctx.font = `${10 * u}px Helvetica, Arial`; ctx.fillStyle = '#334'; ctx.textAlign = 'right'; ctx.fillText('pluie', L0 - 5 * u, P0 + 14 * u);
    ctx.textAlign = 'center';
    let lastT = -1e9;
    cols.forEach((c, i) => {
      if (i % step && i !== cols.length - 1) return;
      const t = `${utc(c.at)} · ${Math.round(c.along)} NM`, w = ctx.measureText(t).width;
      const x = Math.min(R0 - w / 2, Math.max(L0 + w / 2, X(c.along)));
      if (x - w / 2 < lastT + 8 * u) return;
      ctx.fillText(t, x, P0 + PH + 14 * u); lastT = x + w / 2;
    });
    // légende
    const lg = [['rgba(80,92,110,.7)', 'Nuages (par niveau)'], [null, 'Givrage probable'], ['#0057d9', 'Isotherme 0 °C'], ['#00a2c7', '-10 °C'], ['#ff2bd6', `Croisière ${b.f.ft} ft`], ['#8d6e63', 'Relief']];
    let lx = L0; const ly = H - 12 * u; ctx.font = `${11 * u}px Helvetica, Arial`; ctx.textAlign = 'left';
    lg.forEach(([col, t]) => { if (col) { ctx.fillStyle = col; ctx.fillRect(lx, ly - 9 * u, 16 * u, 10 * u); } else { ctx.fillStyle = hatch; ctx.fillRect(lx, ly - 9 * u, 16 * u, 10 * u); ctx.strokeStyle = '#d6005a'; ctx.strokeRect(lx, ly - 9 * u, 16 * u, 10 * u); } ctx.fillStyle = '#223'; ctx.fillText(t, lx + 20 * u, ly); lx += ctx.measureText(t).width + 38 * u; });
    ctx.fillStyle = '#556'; ctx.fillText('Vent : barbules (kt) · ϟ orage / instabilité', lx, ly);
  }
  function grametSummary(g, b) {
    if (!g || g.err) return `Indisponible (${esc((g && g.err) || '?')}).`;
    const t = [];
    t.push(`Nébulosité max à l'altitude de croisière ~${Math.round(g.maxCcCruise)} %`);
    if (g.minIso0 < 99999) t.push(`isotherme 0 °C au plus bas ~${Math.round(g.minIso0 / 100) * 100} ft`);
    if (g.icing) t.push('risque de givrage près de l\'altitude de croisière');
    if (g.storm) t.push('instabilité / orages possibles');
    return t.join(' · ') + '.';
  }

  Object.assign(PV, { drawGramet, flightPath, gramet, grametSummary, ogimetUrl, bindProfile, cursorOn, cutGeom, cutSvg, ftsEntre, altsTxt, nightAlong, profileSvg, verticalProfile });
})();
