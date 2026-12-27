/* Préparation de vol — minima VFR, frontière, givrage, eau, agglomérations, obstacles, zones particulières, SIGMET.
 * Chargé après prepavol.js (extras.js), dont il reprend les outils par AWW.prep (PV). Ce qui vit dans un autre fichier s'appelle par PV.nom, au moment de l'appel. */
(() => {
  'use strict';
  const A = window.AWW, PV = A && A.prep;
  if (!PV) return;
  const {
    bearing, deg, destPt, distNm, esc, ETAT, hhmm, inPoly, inPolyXY, isClosure, lvl, omFetch, parseAlt, rad, resolvePt, roundHour, routeDist, runwayFor,
    utc, vacAt, what, wxDays,
  } = PV;

  // ================================================================== sécurité : minima VFR, frontière, zones particulières, givrage
  // points de la route tous les ~step NM, avec la branche et la distance depuis le départ
  function routeSamples(b, step = 3) {
    const out = []; let acc = 0;
    b.legs.forEach((lg, i) => { const n = Math.max(1, Math.ceil(lg.dist / step)); for (let k = (i ? 1 : 0); k <= n; k++) out.push({ p: destPt(lg.a, lg.tc, lg.dist * k / n), lg, along: acc + lg.dist * k / n }); acc += lg.dist; });
    return out;
  }
  const ftOf = (s) => { const v = parseAlt(s); return v == null ? null : v; };

  // ---------- minima VFR (SERA) selon la classe d'espace à l'altitude de croisière
  function vfrMinima(b) {
    if (!b.wxRoute || !b.wxRoute.pts) return [];
    const asp = (ETAT.ASP && ETAT.ASP.data) || [], out = [], seen = new Set();
    for (const p of b.wxRoute.pts) {
      const inside = asp.filter((s) => s.kind !== 'SIV' && inPoly(p.p, s.poly) && (ftOf(s.lower) ?? 0) <= b.f.ft && (ftOf(s.upper) ?? 99999) + (/ASFC|AGL/i.test(s.upper || '') ? p.elevFt : 0) >= b.f.ft);
      const ctl = inside.find((s) => /^[ABCDE]$/.test(s.cls || '') || s.kind === 'CTR');
      const low = b.f.ft <= Math.max(3000, (p.elevFt || 0) + 1000);
      const req = ctl ? { vis: b.f.ft >= 10000 ? 8000 : 5000, sep: 1000, lbl: `classe ${ctl.cls || 'D'} (${ctl.name})` }
        : low ? { vis: 1500, sep: 0, lbl: 'classe G sous 3000 ft / 1000 ft sol' } : { vis: 5000, sep: 1000, lbl: 'classe G au-dessus de 3000 ft' };
      const cloudy = p.low != null && p.low >= 50 && p.baseAmsl != null;
      const why = [];
      if (p.vis != null && p.vis < req.vis) why.push(`visibilité ${Math.floor(p.vis / 100) / 10} km`);
      if (cloudy && p.baseAmsl < b.f.ft + req.sep) why.push(`base ~${p.baseAmsl} ft`);
      if (!why.length) continue;
      const key = `${p.leg}|${req.lbl}`; if (seen.has(key)) continue; seen.add(key);
      const lg = b.legs[p.leg];
      out.push(`Minima VFR ${lg.from}→${lg.to} vers ${utc(p.at)} : en ${req.lbl} il faut ${req.vis / 1000} km${req.sep ? ` et ${req.sep} ft sous les nuages (1500 m horizontalement)` : ' et rester hors des nuages en vue du sol'} ; prévu ${why.join(', ')} pour une croisière à ${b.f.ft} ft.`);
    }
    // CTR au départ / à l'arrivée : plafond 1500 ft et 5 km au sol (METAR, vol dans les 2 h)
    for (const t of [b.depInfo, b.arrInfo]) {
      if (!t.m || Math.abs(t.when - Date.now()) > 2 * 3600e3 || !asp.some((s) => s.kind === 'CTR' && t.a && inPoly([t.a.la, t.a.lo], s.poly))) continue;
      const ceil = Math.min(...(t.m.clouds || []).filter((c) => /BKN|OVC|VV/.test(c.cover) && c.base != null).map((c) => c.base), 99999);
      const vis = t.m.visib != null ? (String(t.m.visib).includes('+') ? 10000 : parseFloat(t.m.visib) * 1609) : 10000;
      if (ceil < 1500 || vis < 5000) out.push(`CTR de ${t.id} : plafond ${ceil < 99999 ? ceil + ' ft' : '?'} / visibilité ${Math.round(vis / 100) / 10} km sous les minima VFR (1500 ft et 5 km) — VFR spécial sur autorisation seulement.`);
    }
    return out;
  }

  // ---------- passage de frontière
  const inFrance = (p) => (window.FRANCE || []).some((ring) => inPolyXY(p[1], p[0], ring.map(([la, lo]) => [lo, la])));
  if (window.FRANCE) console.assert(inFrance([43.38, -0.42]) && !inFrance([43.36, -1.79]) && !inFrance([42.55, 1.6]), 'inFrance (Pau, Saint-Sébastien, Andorre)');
  if (window.FRANCE) console.assert(!borderInfo({ f: { dep: 'LFBZ', arr: 'LFBZ' }, legs: [{ a: [43.47, -1.53], tc: 225, dist: 8 }] }), 'pas de frontière au large de Saint-Jean-de-Luz');
  function borderInfo(b) {
    if (!window.FRANCE) return null;
    const ids = [b.f.dep, b.f.arr, b.f.alt].filter(Boolean), foreignAd = ids.filter((id) => !id.startsWith('LF'));
    const out = routeSamples(b, 3).filter((x) => x.p[0] < 43.5 && x.p[1] < 3.35 && !inFrance(x.p) && !(x.p[0] > 43.35 && x.p[1] > -1.79));   // à l'est de 3,35° E (cap de Creus) : la Méditerranée, pas l'Espagne   // seules frontières : Espagne et Andorre ; la mer devant la côte basque (à l'est de la Bidassoa) reste française
    if (!out.length && !foreignAd.length) return null;
    const andorra = out.some((x) => x.p[0] > 42.42 && x.p[0] < 42.66 && x.p[1] > 1.4 && x.p[1] < 1.79);
    const customs = ids.filter((id) => id.startsWith('LF')).map((id) => { const t = (vacAt(id) || {}).infos || '', m = t.split(/MET :8 -/)[1]; return m ? [id, m.split(/Douanes, Police/)[0].replace(/\s+/g, ' ').trim().slice(0, 220)] : null; }).filter(Boolean);
    return { out, andorra, foreignAd, customs, first: out[0] };
  }
  function borderAlerts(b) {
    const x = borderInfo(b); if (!x) return [];
    const al = [`Vol transfrontalier (${x.andorra ? 'Andorre / Espagne' : 'Espagne'}${x.first ? `, à partir de ${x.first.along.toFixed(0)} NM` : ''}) : plan de vol obligatoire (SOFIA, au moins 1 h avant), transpondeur, cartes et fréquences ENAIRE / Andorre.`];
    if (x.foreignAd.length) al.push(`Terrain hors de France (${x.foreignAd.join(', ')}) : espace Schengen pour l'Espagne (pas de contrôle aux frontières), mais PPR / horaires et plan de vol à vérifier sur l'AIP espagnole.`);
    if (x.andorra) al.push('Andorre hors espace Schengen et hors union douanière : pas d\'atterrissage possible en Andorre, survol avec plan de vol.');
    if (x.foreignAd.some((id) => !/^LE/.test(id))) x.customs.forEach(([id, t]) => t && /douane|PPR|police/i.test(t) && al.push(`${id} douane / police (VAC) : ${t}`));
    return al;
  }

  // ---------- givrage carburateur (diagramme CAA « carburettor icing », approché) : 0 nul, 1 faible, 2 modéré, 3 fort ; moteur réduit (descente) : un cran de plus
  const CARB = ['nul', 'faible', 'modéré', 'fort'], CARBCOL = ['#2ecc40', '#2ecc40', '#ff9f0a', '#ff3b30'];
  function carbIce(T, Td, descent) {
    if (T == null || Td == null || T < -10 || T > 35) return 0;
    const sp = Math.max(0, T - Td), c = sp <= 3 && T >= -5 && T <= 20 ? 3 : sp <= 7 && T <= 25 ? 2 : sp <= 13 && T <= 30 ? 1 : 0;
    return descent ? (c ? Math.min(3, c + 1) : sp <= 18 && T <= 30 ? 1 : 0) : c;
  }
  console.assert(carbIce(10, 8) === 3 && carbIce(15, 10) === 2 && carbIce(25, 13) === 1 && carbIce(30, 5) === 0 && carbIce(15, 10, true) === 3 && carbIce(-15, -16) === 0, 'carbIce');
  function carbOf(b) {   // T / Td au sol (prévision le long de la route) ramenés à l'altitude : -2 °C et -0,6 °C par 1000 ft
    const ok = ((b.wxRoute && b.wxRoute.pts) || []).filter((p) => p.T != null && p.Td != null); if (!ok.length) return null;
    const at = (p, ft) => { const h = Math.max(0, ft - p.elevFt) / 1000; return { T: Math.round(p.T - 2 * h), Td: Math.round(p.Td - 0.6 * h) }; };
    const pick = (arr) => arr.reduce((m, x) => (x.lv > m.lv ? x : m), arr[0]);
    const cruise = pick(ok.map((p) => { const ft = (b.legs[p.leg] || b.legs[0]).ft || b.f.ft, v = at(p, ft); return { ...v, ft, lv: carbIce(v.T, v.Td) }; }));
    const last = ok[ok.length - 1], top = b.legs[b.legs.length - 1].ft || b.f.ft;
    const descent = pick([last.elevFt + 1000, (top + last.elevFt) / 2, top].map((ft) => { const v = at(last, ft); return { ...v, ft: Math.round(ft / 100) * 100, lv: carbIce(v.T, v.Td, true) }; }));
    return { cruise, descent };
  }

  // ---------- branches au-dessus de l'eau : distance à la côte comparée au plané (NCO.IDE.A.175 : gilets au-delà de la distance de plané)
  function waterOf(b) {
    if (!window.FRANCE) return null;
    const fin = b.f.T.glide || 9, land = window.FRANCE.flat();
    // hors de France = mer, sauf terre étrangère voisine : Espagne (sud de 43,4° et ouest de 3,2° E) et Italie (nord de 43,75° et est de 7,5° E)
    const sea = routeSamples(b, 1).filter((x) => !inFrance(x.p) && !(x.p[0] < 43.4 && x.p[1] < 3.2) && !(x.p[0] > 43.75 && x.p[1] > 7.5))
      .map((x) => { const ft = x.lg.ft || b.f.ft; return { ...x, ft, d: Math.min(...land.map((q) => distNm(x.p, q))), glide: ft * fin / 6076 }; });
    if (!sea.length) return null;
    const worst = sea.reduce((m, x) => (x.d - x.glide > m.d - m.glide ? x : m));
    return { sea, worst, beyond: sea.filter((x) => x.d > x.glide) };
  }
  if (window.FRANCE) console.assert((() => { const w = waterOf({ f: { T: {}, ft: 2000 }, legs: [{ a: [46.0, -2.6], tc: 270, dist: 4, ft: 2000 }] }); return w && w.beyond.length > 0 && w.worst.d > 10; })() && !waterOf({ f: { T: {}, ft: 2000 }, legs: [{ a: [43.38, -0.42], tc: 90, dist: 10, ft: 2000 }] }), 'waterOf');

  // ---------- survol des agglomérations : SERA 1000 ft au-dessus de l'obstacle le plus haut ; en France, monomoteur : hauteur plus grande selon la taille
  // (arrêté du 10/10/1957) ; taille estimée ici d'après la population — shortcut: pas de contour des agglomérations, à remplacer par les zones bâties OSM si besoin
  function townsLow(b) {
    const towns = (ETAT.LANDM && ETAT.LANDM.towns) || [], prof = b.profile || [], smp = routeSamples(b, 0.5), out = [];
    for (const [n, la, lo, pop] of towns) {
      if (pop < 2000) continue;
      const r = pop >= 50000 ? 2 : pop >= 10000 ? 1 : 0.5, hit = smp.find((x) => Math.abs(x.p[0] - la) < .05 && distNm(x.p, [la, lo]) <= r);
      if (!hit || hit.along < 10 || hit.along > b.totDist - 10) continue;   // départ / arrivée : trajectoires et hauteurs fixées par la VAC et le contrôle
      const g = prof.length ? prof.reduce((m, q) => (distNm(q.p, [la, lo]) < distNm(m.p, [la, lo]) ? q : m)).ft : 0, need = pop >= 50000 ? 5000 : pop >= 10000 ? 3300 : 1650, h = (hit.lg.ft || b.f.ft) - g;
      if (h < need) out.push({ n, pop, along: hit.along, h, need });
    }
    return out.sort((x, y) => x.along - y.along);
  }
  // ---------- position du soleil (hauteur et azimut vrai, degrés) — formules simplifiées (précision ~1°)
  function sunPos(t, la, lo) {
    const d = (+t - 946728000000) / 864e5, g = rad((357.529 + 0.98560028 * d) % 360), q = (280.459 + 0.98564736 * d) % 360;
    const L0 = rad(q + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)), e = rad(23.439 - 0.00000036 * d);
    const ra = Math.atan2(Math.cos(e) * Math.sin(L0), Math.cos(L0)), dec = Math.asin(Math.sin(e) * Math.sin(L0));
    const H = rad(((18.697374558 + 24.06570982441908 * d) % 24) * 15 + lo) - ra, ph = rad(la);
    const el = Math.asin(Math.sin(ph) * Math.sin(dec) + Math.cos(ph) * Math.cos(dec) * Math.cos(H));
    return { el: deg(el), az: (deg(Math.atan2(-Math.sin(H), Math.tan(dec) * Math.cos(ph) - Math.sin(ph) * Math.cos(H))) + 360) % 360 };
  }
  console.assert((() => { const a = sunPos(Date.UTC(2026, 5, 21, 12, 3), 43.38, -0.42), b = sunPos(Date.UTC(2026, 11, 21, 15, 30), 43.38, -0.42);
    return a.el > 68 && a.el < 71 && a.az > 165 && a.az < 195 && b.el > 2 && b.el < 12 && b.az > 218 && b.az < 240; })(), 'sunPos');
  const angDiff = (a, b) => Math.abs(((a - b + 540) % 360) - 180);
  // soleil bas (0-15°) à moins de 25° de l'axe : en croisière (milieu de chaque branche) et en finale (piste probable à l'arrivée)
  function glareOf(b) {
    const out = [];
    b.legs.forEach((lg) => { const t = lg.eto.getTime() - lg.min * 3e4, p = destPt(lg.a, lg.tc, lg.dist / 2), sp = sunPos(t, p[0], p[1]);
      if (sp.el > 0 && sp.el <= 15 && angDiff(sp.az, lg.tc) <= 25) out.push({ what: `branche ${lg.from}→${lg.to}`, t: new Date(t), sp, off: angDiff(sp.az, lg.tc) }); });
    const rw = b.arrInfo && b.arrInfo.rw, a = A.aptByIcao[b.f.arr];
    if (rw && a) { const qfu = rw.best.qfu, sp = sunPos(b.eta, +a.la, +a.lo); if (sp.el > 0 && sp.el <= 15 && angDiff(sp.az, qfu) <= 25) out.push({ what: `finale piste ${PV.rwyNum(qfu)} à ${b.f.arr}`, t: b.eta, sp, off: angDiff(sp.az, qfu) }); }
    return out;
  }
  // ---------- QNH des METAR dans l'ordre du passage (départ, route, arrivée)
  function qnhList(b) {
    const ad = (id) => (b.wx.find((x) => x.id === id) || {}).metar;
    const l = [[b.f.dep, ad(b.f.dep)], ...b.wxNear.map((x) => [x.m.icaoId, x.m]), [b.f.arr, ad(b.f.arr)]].filter(([, m]) => m && m.altim).map(([id, m]) => ({ id, q: Math.round(m.altim) }));
    return l.filter((x, i) => !i || x.id !== l[i - 1].id);
  }
  // ---------- côte : directions (8) où l'on trouve la mer à 5 NM ; null si terrain à l'intérieur des terres
  function seaDir(p) {
    if (!window.FRANCE) return null;
    const w = [0, 45, 90, 135, 180, 225, 270, 315].filter((az) => { const q = destPt(p, az, 5); return q[0] >= 43.4 && !inFrance(q); });
    if (!w.length) return null;
    return (deg(Math.atan2(w.reduce((s, a) => s + Math.sin(rad(a)), 0), w.reduce((s, a) => s + Math.cos(rad(a)), 0))) + 360) % 360;
  }
  if (window.FRANCE) console.assert(seaDir([43.38, -0.42]) === null && seaDir([44.596, -1.111]) != null && angDiff(seaDir([47.76, -3.44]), 200) < 45, 'seaDir (Pau, Arcachon)');
  // ---------- brise de mer à l'arrivée : terrain côtier, printemps / été, après-midi, chaud, vent général faible
  function seaBreeze(b) {
    const t = b.arrInfo, a = A.aptByIcao[b.f.arr]; if (!t || !a) return null;
    const loc = new Date(b.eta), mo = loc.getMonth() + 1, h = loc.getHours();
    if (mo < 4 || mo > 9 || h < 11 || h > 19 || !(t.temp >= 18) || (t.wspd != null && t.wspd > 12)) return null;
    const sd = seaDir([+a.la, +a.lo]); if (sd == null) return null;
    const rw = runwayFor(t.v, sd, 12);
    return { from: Math.round(sd / 10) * 10, rwy: rw ? PV.rwyNum(rw.best.qfu) : null };
  }
  // ---------- thermiques : été, après-midi, chaud et sec en surface -> turbulence sous la base des cumulus (~400 ft par °C d'écart T / Td)
  function thermals(b) {
    const P = ((b.wxRoute && b.wxRoute.pts) || []).filter((p) => { const d = new Date(p.at), mo = d.getMonth() + 1, h = d.getHours(); return mo >= 5 && mo <= 9 && h >= 11 && h <= 18 && p.T >= 22 && p.Td != null && p.T - p.Td >= 8; });
    if (!P.length) return null;
    const x = P.reduce((m, p) => (p.T > m.T ? p : m));
    return { T: Math.round(x.T), base: Math.round((x.T - x.Td) * 4) * 100, along: x.along };
  }
  // ---------- vitesse d'approche : Vapp de la fiche avion × √(masse / masse max) + la moitié de l'écart de rafale ; sans Vapp : 1,3 VSO (à vérifier)
  function vappOf(b) {
    const sp = b.f.T.speeds || {}, k = Object.keys(sp).find((x) => /^Vapp/.test(x)), base = k ? +sp[k] : sp.VSO ? Math.round(1.3 * sp.VSO) : null;
    if (!base) return null;
    const t = b.arrInfo || {}, mass = Math.max(0.5, Math.min(1, (b.landMass || b.f.T.mtow) / b.f.T.mtow)), gust = t.gust != null && t.wspd != null ? Math.max(0, Math.round((t.gust - t.wspd) / 2)) : 0;
    return { v: Math.round(base * Math.sqrt(mass)) + gust, base, src: k || '1,3 × VSO (à vérifier, pas de Vapp dans la fiche avion)', mass: Math.round(b.landMass || 0), gust };
  }
  console.assert((() => { const v = vappOf({ f: { T: { mtow: 900, speeds: { VSO: 45, 'Vapp (1,45) volets 1': 75 } } }, landMass: 729, arrInfo: { wspd: 10, gust: 20 } }); return v.v === 68 + 5 && v.gust === 5; })(), 'vappOf');
  // ---------- webcams à moins de 5 NM de la route, dans l'ordre du passage (hors départ / arrivée, déjà proposées)
  // image de la webcam : aperçu connu, sinon l'adresse elle-même si c'est une image ; rien si l'aperçu est trop vieux
  const camImg = (s) => (s.oldPreview ? null : s.img || (/\.(jpe?g|png|webp)(\?|$)/i.test(s.u || '') ? s.u : null));
  console.assert(camImg({ u: 'https://x/a.jpg?t=1' }) === 'https://x/a.jpg?t=1' && camImg({ u: 'https://x/live.php' }) === null && camImg({ img: 'i.jpg', u: 'p' }) === 'i.jpg' && camImg({ img: 'i.jpg', oldPreview: true }) === null, 'camImg');
  function routeCams(b) {
    return (A.SOURCES || []).filter((s) => s.t === 'cam' && !s.dead).map((s) => ({ s, r: routeDist([s.la, s.lo], b.pts) })).filter((x) => x.r.d <= 5 && x.r.along > 3 && x.r.along < b.totDist - 3)
      .sort((x, y) => x.r.along - y.r.along).slice(0, 30).map((x) => ({ ...x, at: PV.routePosAt(b, x.r.along).at }));
  }
  // ---------- panne radio : espaces contrôlés traversés + consignes « panne radio » des VAC (départ, arrivée, dégagement)
  function radioFail(b) {
    const ctl = [...new Set(b.legs.flatMap((lg) => lg.airspaces.filter((s) => s.kind === 'CTR' || /^[CD]$/.test(s.cls || '')).map((s) => s.name)))];
    const vac = [b.f.dep, b.f.arr, b.f.alt].filter(Boolean).map((id) => { const v = vacAt(id) || {}, t = `${v.consignes || ''} ${v.infos || ''}`.replace(/\s+/g, ' '), m = t.match(/[^.]{0,160}(?:panne (?:de )?radio|radio[- ]?(?:communication )?failure|COM failure)[^.]{0,260}\.?/i); return m ? [id, m[0].trim()] : null; }).filter(Boolean);
    return { ctl, vac };
  }
  // ---------- poussières / brume sèche : épaisseur optique des aérosols (AOD 550 nm) et poussières au sol, Open-Meteo qualité de l'air (prévision 5 jours)
  async function airQuality(P) {
    const days = wxDays(P.map((x) => x.at));
    let d = await omFetch(`https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${P.map((x) => x.p[0].toFixed(2)).join(',')}&longitude=${P.map((x) => x.p[1].toFixed(2)).join(',')}`
      + `&hourly=dust,aerosol_optical_depth&timezone=UTC&start_date=${days[0]}&end_date=${days[days.length - 1]}`);
    if (!Array.isArray(d)) d = [d];
    const v = P.map((x, i) => { const h = d[i].hourly, k = h.time.indexOf(roundHour(x.at)); return k < 0 ? null : { along: x.along, aod: h.aerosol_optical_depth[k], dust: h.dust[k] }; }).filter((x) => x && x.aod != null);
    return v.length ? v.reduce((m, x) => (x.aod > m.aod ? x : m)) : null;
  }
  const hazeLevel = (q) => (!q ? 0 : q.aod >= 0.5 || q.dust >= 100 ? 2 : q.aod >= 0.3 || q.dust >= 50 ? 1 : 0);
  console.assert(hazeLevel({ aod: 0.6, dust: 20 }) === 2 && hazeLevel({ aod: 0.35, dust: 10 }) === 1 && hazeLevel({ aod: 0.1, dust: 5 }) === 0, 'hazeLevel');

  // ---------- feux détectés par satellite (24 h) à moins de 5 NM de la route
  function firesNear(b) {
    return ((ETAT.FIRES && ETAT.FIRES.data) || []).map(([la, lo, frp, t]) => ({ p: [la, lo], frp, t, r: routeDist([la, lo], b.pts) })).filter((x) => x.r.d <= 5 && x.r.along >= -2 && x.r.along <= b.totDist + 2).sort((x, y) => x.r.along - y.r.along);
  }

  // ---------- tronçons sans terrain à portée de plané : hauteur au-dessus du terrain - 500 ft, finesse de l'avion (relief entre les deux non compté)
  // plané jusqu'à un terrain à d NM, arrivée 500 ft au-dessus de el : à portée depuis ft ? n : altitude qu'il faut
  const planeVers = (ft, el, d, fin) => ({ ok: d <= Math.max(0, ft - el - 500) * fin / 6076, n: el + 500 + d * 6076 / fin });
  console.assert(planeVers(2500, 500, 2.2, 9).ok && !planeVers(2500, 500, 2.3, 9).ok && Math.round(planeVers(0, 500, 9, 9).n) === 7076, 'planeVers');
  function glideGaps(b) {
    const fin = b.f.T.glide || 9, apts = (A.APTS || []).filter((a) => a.la != null), out = [];
    let cur = null;
    for (const x of routeSamples(b, 1)) {
      const ft = x.lg.ft || b.f.ft;
      let best = null;
      for (const a of apts) {
        const d = distNm(x.p, [+a.la, +a.lo]); if (d > 40) continue;
        const { ok, n } = planeVers(ft, +a.elev || 0, d, fin);
        if (!best || (ok && !best.ok) || (ok === best.ok && n < best.n)) best = { a, d, ok, n };
      }
      if (best && best.ok) { cur = null; continue; }
      const need = best ? best.n : 99999;
      if (!cur) out.push(cur = { from: x.along, to: x.along, need, near: best && best.a.icao }); else { cur.to = x.along; if (need > cur.need) { cur.need = need; cur.near = best && best.a.icao; } }
    }
    return out.map((g) => ({ ...g, need: Math.ceil(g.need / 100) * 100 }));
  }

  // ---------- NOTAM en français simple : abréviations OACI courantes, puis tri par importance
  const NOTAM_FR = [['NOT AVBL', 'indisponible'], ['U/S', 'hors service'], ['CLSD', 'fermé'], ['CLOSED', 'fermé'], ['AVBL', 'disponible'], ['ACT', 'active'], ['ACTIVE', 'active'], ['DUE', 'en raison de'],
    ['WIP', 'travaux en cours'], ['RWY', 'piste'], ['TWY', 'voie de circulation'], ['APN', 'aire de stationnement'], ['AD', 'aérodrome'], ['OBST', 'obstacle'], ['CRANE', 'grue'], ['MAST', 'mât'],
    ['WIND TURBINES?', 'éolienne(s)'], ['LGTD', 'balisé'], ['LGT', 'balisage'], ['ACFT', 'aéronef'], ['PJE', 'parachutage'], ['UAS', 'drone'], ['UAV', 'drone'], ['AEROBATICS?', 'voltige'],
    ['GLIDING', 'vol à voile'], ['BALLOONS?', 'ballon(s)'], ['FIREWORKS', 'feux d\'artifice'], ['MIL', 'militaire'], ['EXER', 'exercice'], ['BTN', 'entre'], ['EXC', 'sauf'], ['DLY', 'tous les jours'],
    ['ABV', 'au-dessus de'], ['BLW', 'au-dessous de'], ['HGT', 'hauteur'], ['ELEV', 'altitude'], ['SFC', 'sol'], ['GND', 'sol'], ['AMSL', 'au-dessus de la mer'], ['AGL', 'au-dessus du sol'],
    ['ASFC', 'au-dessus du sol'], ['RADIUS', 'rayon'], ['CENTRED ON', 'centré sur'], ['PSN', 'position'], ['FREQ', 'fréquence'], ['SVC', 'service'], ['OPS', 'opérations'], ['OPR', 'en service'],
    ['TEMPO', 'temporaire'], ['REF', 'voir'], ['TFC', 'trafic'], ['INFO', 'information'], ['AREA', 'zone'], ['FLW', 'suivant'], ['THR', 'seuil'], ['DTHR', 'seuil décalé'], ['RESTRICTED', 'réglementé'],
    ['PROHIBITED', 'interdit'], ['DANGER', 'dangereux'], ['AIRSPACE', 'espace aérien'], ['MON', 'lun'], ['TUE', 'mar'], ['WED', 'mer'], ['THU', 'jeu'], ['FRI', 'ven'], ['SAT', 'sam'], ['SUN', 'dim'],
    ['SR', 'lever du soleil'], ['SS', 'coucher du soleil'], ['FUEL', 'carburant'], ['AVGAS', 'AVGAS'], ['PPR', 'autorisation préalable']];
  const NOTAM_RE = NOTAM_FR.map(([k, v]) => [new RegExp(`(^|[^A-Z/])${k.replace('/', '\\/')}(?![A-Z/])`, 'g'), v]);
  const notamPlain = (t) => NOTAM_RE.reduce((s, [re, v]) => s.replace(re, `$1${v}`), String(t || '').replace(/\s+/g, ' ').trim());
  console.assert(notamPlain('RWY 13/31 CLSD DUE WIP') === 'piste 13/31 fermé en raison de travaux en cours' && notamPlain('TWY B LGT U/S') === 'voie de circulation B balisage hors service' && notamPlain('PJE ACT') === 'parachutage active', 'notamPlain');
  const notamKind = (n) => (isClosure(n) ? 0 : (n.q || '')[0] === 'R' || /\b(ACT|ACTIVE|PJE|AEROBATIC|UAS|UAV|RTBA)\b/.test(n.e || '') ? 1 : (n.q || '')[0] === 'O' || /\b(OBST|CRANE|WIND TURBINE)/.test(n.e || '') ? 2 : 3);
  const NOTAM_KIND = ['⛔ Fermeture', '🟣 Zone active', '🗼 Obstacle', 'ℹ️ Information'];
  function notamsHtml(b) {
    const L0 = [...b.adNotams.flatMap((x) => x.list.map((n) => ({ n, where: x.id }))), ...b.enroute.concat(b.obst).map((x) => ({ n: x.n, where: `en route, ${x.along.toFixed(0)} NM` })), ...b.general.map((n) => ({ n, where: 'FIR' }))]
      .filter((x) => x.n && x.n.ref).map((x) => ({ ...x, k: notamKind(x.n) })).sort((x, y) => x.k - y.k);
    // terrains dont les NOTAM n'ont pas été interrogés (SOFIA sans réponse, hors France) : jamais présentés comme « sans NOTAM »
    const miss = b.adNotams.map((x) => x.id).filter((id) => !(A.notamAsked && A.notamAsked(id)));
    const warnMiss = miss.length ? `<div class="warn">NOTAM non récupérés pour ${esc(miss.join(', '))} : à vérifier sur SOFIA avant le vol.</div>` : '';
    if (!L0.length) return warnMiss;
    return `${warnMiss}<details><summary><b>NOTAM de la nav en français simple</b> (${L0.length}, triés : fermetures, zones actives, obstacles, informations)</summary>
      ${L0.map((x) => `<p class="meta" style="margin:3px 0" title="${esc(x.n.e || '')}">${NOTAM_KIND[x.k]} · <b>${esc(x.n.ref)}</b> (${esc(x.where)}, ${fmtNotamT(x.n)}) : ${esc(notamPlain(x.n.efr || x.n.e).slice(0, 300))}</p>`).join('')}
      <p class="meta">Abréviations traduites automatiquement (texte d'origine au survol) : le NOTAM officiel fait foi (SOFIA).</p></details>`;
  }
  const fmtNotamT = (n) => `${n.from ? new Date(n.from).toLocaleString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '?'} → ${n.to && !isNaN(Date.parse(n.to)) ? new Date(n.to).toLocaleString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : 'PERM / EST'}`;

  // ---------- OpenStreetMap (Overpass) : serveurs publics souvent chargés, on essaie les suivants
  async function osmQuery(q) {
    for (const ep of ['https://overpass-api.de/api/interpreter', 'https://maps.mail.ru/osm/tools/overpass/api/interpreter', 'https://overpass.kumi.systems/api/interpreter']) {
      try { const r = await fetch(ep, { method: 'POST', body: 'data=' + encodeURIComponent(q), signal: AbortSignal.timeout(20000) }); if (r.ok) return await r.json(); } catch (e) { /* serveur suivant */ }
    }
    throw new Error('serveurs OpenStreetMap indisponibles, réessayer plus tard');
  }
  const corridorPoly = (b, nm) => { const smp = routeSamples(b, 5), side = (k) => smp.map((x) => destPt(x.p, x.lg.tc + k, nm)); return [...side(-90), ...side(90).reverse()].map((p) => `${p[0].toFixed(4)} ${p[1].toFixed(4)}`).join(' '); };
  // parcelles (rectangle englobant) : longueur / largeur en m
  const bbSize = (bb) => { const c = [(bb.minlat + bb.maxlat) / 2, (bb.minlon + bb.maxlon) / 2], h = (bb.maxlat - bb.minlat) * 111e3, w = (bb.maxlon - bb.minlon) * 111e3 * Math.cos(rad(c[0])); return { c, L: Math.max(h, w), W: Math.min(h, w) }; };
  // pistes OSM autour d'un terrain : [{ ref, a, b }] (extrémités)
  async function osmRunways(ap) {
    const j = await osmQuery(`[out:json][timeout:25];way["aeroway"="runway"](around:2500,${(+ap.la).toFixed(5)},${(+ap.lo).toFixed(5)});out geom;`);
    return (j.elements || []).filter((e) => e.geometry && e.geometry.length > 1).map((e) => ({ ref: (e.tags && e.tags.ref) || '', a: [e.geometry[0].lat, e.geometry[0].lon], b: [e.geometry[e.geometry.length - 1].lat, e.geometry[e.geometry.length - 1].lon] }));
  }
  // piste dans le sens hdg (vrai) : seuil t et extrémité e ; sinon la première, dans son sens
  const runwayDir = (rws, hdg) => { for (const r of rws) for (const [t, e] of [[r.a, r.b], [r.b, r.a]]) if (hdg == null || angDiff(bearing(t, e), hdg) <= 25) return { r, t, e, hdg: bearing(t, e) }; return rws.length ? { r: rws[0], t: rws[0].a, e: rws[0].b, hdg: bearing(rws[0].a, rws[0].b) } : null; };
  console.assert((() => { const d = runwayDir([{ a: [43, 0], b: [43, 0.02] }], 270); return d && d.t[1] === 0.02 && angDiff(d.hdg, 270) < 1; })(), 'runwayDir');

  // ---------- panne moteur au décollage : champs dans l'axe de la piste de départ (± 30°, jusqu'à 2 NM)
  async function efatoPlan(b) {
    const ap = A.aptByIcao[b.f.dep], v = b.depInfo.v || {}, rw = b.depInfo.rw, hdg0 = rw ? (rw.best.qfu + (v.var || 0) + 360) % 360 : null;
    const rws = await osmRunways(ap).catch(() => []), dir = runwayDir(rws, hdg0);
    const hdg = dir ? dir.hdg : hdg0; if (hdg == null) throw new Error('piste de départ inconnue');
    const end = dir ? dir.e : destPt([+ap.la, +ap.lo], hdg, (b.depInfo.len || 800) / 2 / 1852);
    const poly = [end, destPt(end, hdg - 30, 2), destPt(end, hdg, 2.2), destPt(end, hdg + 30, 2)].map((p) => `${p[0].toFixed(4)} ${p[1].toFixed(4)}`).join(' ');
    const j = await osmQuery(`[out:json][timeout:25];way["landuse"~"^(meadow|farmland|grass)$"](poly:"${poly}");out bb qt;`).catch(() => null);   // OSM indisponible : la photo suffit
    const fields = ((j && j.elements) || []).filter((e) => e.bounds).map((e) => ({ ...bbSize(e.bounds), kind: e.tags && e.tags.landuse })).filter((x) => x.L >= 350 && x.W >= 80 && x.L <= 2500)
      .map((x) => ({ ...x, d: distNm(end, x.c), off: Math.round(((bearing(end, x.c) - hdg + 540) % 360) - 180) })).filter((x) => Math.abs(x.off) <= 35)
      .sort((x, y) => Math.abs(x.off) - Math.abs(y.off) || x.d - y.d).slice(0, 5);
    let img = null;
    try {   // photo de l'axe : cône ± 30° sur 2 NM, piste, champs OSM éventuels
      const W = 960, H = 640, { cv, ctx, P, txt } = await satImage(destPt(end, hdg, 0.9), 14, W, H);
      ctx.fillStyle = 'rgba(0,200,83,.16)'; ctx.strokeStyle = '#00e676'; ctx.lineWidth = 2.5; ctx.setLineDash([10, 6]); ctx.beginPath(); ctx.moveTo(...P(end));
      for (let a = -30; a <= 30; a += 5) ctx.lineTo(...P(destPt(end, hdg + a, 2))); ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.setLineDash([]);
      if (dir) { ctx.strokeStyle = '#ffd60a'; ctx.lineWidth = 6; ctx.beginPath(); ctx.moveTo(...P(dir.t)); ctx.lineTo(...P(dir.e)); ctx.stroke(); }
      [0.5, 1, 1.5, 2].forEach((d) => txt(`${d} NM`, P(destPt(end, hdg, d)), '#b9f6ca', 13));
      fields.forEach((f, k) => { const q = P(f.c); ctx.strokeStyle = '#00e5ff'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(q[0], q[1], 14, 0, 7); ctx.stroke(); txt(String(k + 1), [q[0] - 4, q[1] + 5], '#00e5ff'); });
      txt(`${b.f.dep} — décollage piste ${dir && dir.r.ref ? dir.r.ref : ''} : secteur ± 30° sur 2 NM`, [10, 24], '#fff', 16);
      txt('Repère les champs dégagés dans le secteur vert (photo satellite, date inconnue)', [10, H - 12], '#ffd60a', 13);
      img = cv.toDataURL('image/jpeg', .85);
    } catch (e) { console.warn('photo axe', e); }
    return { hdg, end, fields, img, osm: !!j, rwy: dir ? dir.r.ref : rw ? PV.rwyNum(rw.best.qfu) : '' };
  }

  // ---------- éoliennes et lignes haute tension (OSM) à moins de 1,5 NM de la route
  const segX = (p1, p2, q1, q2) => { const d = (p2[1] - p1[1]) * (q2[0] - q1[0]) - (p2[0] - p1[0]) * (q2[1] - q1[1]); if (!d) return null;
    const t = ((q1[1] - p1[1]) * (q2[0] - q1[0]) - (q1[0] - p1[0]) * (q2[1] - q1[1])) / d, u = ((q1[1] - p1[1]) * (p2[0] - p1[0]) - (q1[0] - p1[0]) * (p2[1] - p1[1])) / d;
    return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? [p1[0] + t * (p2[0] - p1[0]), p1[1] + t * (p2[1] - p1[1])] : null; };
  console.assert((() => { const x = segX([0, 0], [0, 2], [-1, 1], [1, 1]); return x && x[0] === 0 && x[1] === 1 && !segX([0, 0], [0, 2], [1, 1], [2, 1]); })(), 'segX');
  async function osmObstacles(b) {
    const poly = corridorPoly(b, 1.5);
    const j = await osmQuery(`[out:json][timeout:30];(node["generator:source"="wind"](poly:"${poly}");way["power"="line"](poly:"${poly}"););out geom qt;`);
    const prof = (b.vprofile && b.vprofile.profile) || [], ground = (al) => (prof.length ? prof.reduce((m, q) => (Math.abs(q.along - al) < Math.abs(m.along - al) ? q : m)).ft : 0);
    const turbines = [], lines = [];
    for (const e of j.elements || []) {
      if (e.type === 'node') {
        const t = e.tags || {}, hm = parseFloat(t.height) || (parseFloat(t['height:hub']) + parseFloat(t['rotor:diameter']) / 2) || null, r = routeDist([e.lat, e.lon], b.pts);
        turbines.push({ p: [e.lat, e.lon], ft: hm ? Math.round(hm * 3.281) : null, along: r.along, d: r.d });
      } else if (e.geometry) {
        const g = e.geometry.map((x) => [x.lat, x.lon]);
        b.legs.forEach((lg, i) => { const acc = b.legs.slice(0, i).reduce((s, l) => s + l.dist, 0);
          for (let k = 0; k < g.length - 1; k++) { const x = segX(lg.a, lg.b, g[k], g[k + 1]); if (x) lines.push({ p: x, along: acc + distNm(lg.a, x), kv: e.tags && e.tags.voltage ? Math.round(+String(e.tags.voltage).split(';')[0] / 1000) : null }); } });
      }
    }
    const tb = turbines.sort((x, y) => x.along - y.along).map((x) => ({ ...x, top: x.ft ? ground(x.along) + x.ft : null }));
    return { turbines: tb, lines: lines.sort((x, y) => x.along - y.along).map((x) => ({ ...x, gnd: ground(x.along) })) };
  }

  // ---------- photo aérienne centrée sur ctr, zoom z : IGN (Licence Ouverte), Sentinel-2 cloudless 2016 (EOX, CC BY 4.0) là où l'IGN n'a pas de photo (tuile blanche, hors de France) ; renvoie { cv, ctx, P } pour dessiner par-dessus
  async function satImage(ctr, z, W, H) {
    const X = (lo) => (lo + 180) / 360 * 256 * 2 ** z, Y = (la) => (1 - Math.log(Math.tan(rad(la)) + 1 / Math.cos(rad(la))) / Math.PI) / 2 * 256 * 2 ** z;
    const x0 = X(ctr[1]) - W / 2, y0 = Y(ctr[0]) - H / 2, P = (p) => [X(p[1]) - x0, Y(p[0]) - y0];
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H; const ctx = cv.getContext('2d'); ctx.fillStyle = '#334'; ctx.fillRect(0, 0, W, H);
    const jobs = []; let s2Seen = false;
    for (let tx = Math.floor(x0 / 256); tx <= Math.floor((x0 + W) / 256); tx++) for (let ty = Math.floor(y0 / 256); ty <= Math.floor((y0 + H) / 256); ty++) jobs.push(new Promise((res) => {
      // Sentinel-2 dessous, photo IGN par-dessus (sa partie blanche, sans photo, rendue transparente) ; l'une des deux suffit
      const url = (t) => t.replace('{z}', z).replace('{y}', ty).replace('{x}', tx), clear = window.AWW_clearBlank || (() => null);
      const get = (src) => new Promise((ok) => { const im = new Image(); im.crossOrigin = 'anonymous'; im.onload = () => ok(im); im.onerror = () => ok(null); im.src = src; });
      Promise.all([get(url(window.AWW_S2 || '')), get(url((window.AWW_GEOPF || {}).ortho || ''))]).then(([s2, ign]) => {
        const c = ign && clear(ign), top = c === 'all' ? null : c || ign;
        if (s2 && (!top || c)) s2Seen = true;   // Sentinel-2 visible sur une partie de l'image
        [s2, top].forEach((im) => im && ctx.drawImage(im, tx * 256 - x0, ty * 256 - y0)); res(!!(s2 || top)); }); }));
    if (!(await Promise.all(jobs)).some(Boolean)) throw new Error('photo aérienne indisponible');
    const txt = (s2, p, col = '#fff', sz = 15) => { ctx.font = `bold ${sz}px Helvetica, Arial, sans-serif`; ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(0,0,0,.85)'; ctx.strokeText(s2, p[0], p[1]); ctx.fillStyle = col; ctx.fillText(s2, p[0], p[1]); };
    ctx.lineCap = 'round';
    if (s2Seen) txt('Photo satellite 2016, précision 10 m : pistes et bâtiments ont pu changer', [12, H - 34], '#ffd27a', 13);
    return { cv, ctx, P, txt, s2: s2Seen };
  }
  // ---------- photo du terrain d'arrivée (photo aérienne IGN ou Sentinel-2) + pistes OSM + schéma du tour de piste + point d'entrée
  async function airfieldPhoto(b) {
    const ap = A.aptByIcao[b.f.arr], v = b.arrInfo.v || {}, rw = b.arrInfo.rw, x0p = PV.arrivalPlan(b);
    const rws = await osmRunways(ap).catch(() => []), dir = runwayDir(rws, rw ? (rw.best.qfu + (v.var || 0) + 360) % 360 : null);
    const right = /droite/.test(x0p.side), sg = right ? 90 : -90, off = 0.7;
    let circ = null;
    if (dir) { const h = dir.hdg, c1 = destPt(dir.e, h, 0.5), c4 = destPt(dir.t, h + 180, 0.8); circ = [dir.t, dir.e, c1, destPt(c1, h + sg, off), destPt(c4, h + sg, off), c4, dir.t]; }
    const ctr = circ ? [circ.reduce((s, p) => s + p[0], 0) / circ.length, circ.reduce((s, p) => s + p[1], 0) / circ.length] : [+ap.la, +ap.lo];
    const W = 960, H = 680, { cv, ctx, P, txt } = await satImage(ctr, 14, W, H);
    rws.forEach((r) => { ctx.strokeStyle = r === (dir && dir.r) ? '#ffd60a' : 'rgba(255,255,255,.8)'; ctx.lineWidth = 5; ctx.beginPath(); ctx.moveTo(...P(r.a)); ctx.lineTo(...P(r.b)); ctx.stroke(); });
    if (circ) {
      ctx.strokeStyle = '#ff2bd6'; ctx.lineWidth = 3.5; ctx.setLineDash([14, 8]); ctx.beginPath(); circ.slice(1).forEach((p, i) => (i ? ctx.lineTo(...P(p)) : ctx.moveTo(...P(p)))); ctx.stroke(); ctx.setLineDash([]);
      for (let i = 1; i < circ.length - 1; i++) {   // flèches de sens au milieu de chaque côté
        const a = P(circ[i]), c = P(circ[i + 1]), m = [(a[0] + c[0]) / 2, (a[1] + c[1]) / 2], ang = Math.atan2(c[1] - a[1], c[0] - a[0]);
        ctx.fillStyle = '#ff2bd6'; ctx.beginPath(); ctx.moveTo(m[0] + 12 * Math.cos(ang), m[1] + 12 * Math.sin(ang)); ctx.lineTo(m[0] + 10 * Math.cos(ang + 2.5), m[1] + 10 * Math.sin(ang + 2.5)); ctx.lineTo(m[0] + 10 * Math.cos(ang - 2.5), m[1] + 10 * Math.sin(ang - 2.5)); ctx.fill();
      }
      const mid = (p, q) => [(P(p)[0] + P(q)[0]) / 2, (P(p)[1] + P(q)[1]) / 2];
      txt('vent arrière', mid(circ[3], circ[4]), '#ffb3f0'); txt('base', mid(circ[4], circ[5]), '#ffb3f0'); txt(`finale ${dir.r.ref ? `(${dir.r.ref})` : ''}`, mid(circ[5], circ[6]), '#ffd60a');
    }
    const vp = x0p.entry ? resolvePt(x0p.entry) : null;
    if (vp) { const q = P([vp.la, vp.lo]), inside = q[0] > 20 && q[0] < W - 20 && q[1] > 20 && q[1] < H - 20;
      if (inside) { ctx.fillStyle = '#00e5ff'; ctx.beginPath(); ctx.arc(q[0], q[1], 7, 0, 7); ctx.fill(); txt(`entrée ${x0p.entry}`, [q[0] + 10, q[1] - 8], '#00e5ff'); }
      else { const c = [W / 2, H / 2], ang = Math.atan2(q[1] - c[1], q[0] - c[0]), k = Math.min((W / 2 - 40) / Math.abs(Math.cos(ang) || 1e-9), (H / 2 - 30) / Math.abs(Math.sin(ang) || 1e-9)), e = [c[0] + k * Math.cos(ang), c[1] + k * Math.sin(ang)];
        txt(`➜ entrée ${x0p.entry} (${distNm(ctr, [vp.la, vp.lo]).toFixed(1)} NM)`, [Math.min(W - 230, Math.max(8, e[0] - 60)), Math.min(H - 10, Math.max(22, e[1]))], '#00e5ff'); } }
    txt(`${b.f.arr} — tour de piste ${x0p.tdpTxt || x0p.tdpFt + ' ft'} ${right ? 'main droite' : 'main gauche'}${/VAC/.test(x0p.side) ? ' (VAC)' : ' (côté non trouvé dans la VAC : standard à gauche, à vérifier)'}`, [10, 24], '#fff', 16);
    txt('Schéma indicatif — le circuit exact (points, altitudes, zones à éviter) est sur la VAC', [10, H - 12], '#ffd60a', 13);
    return { url: cv.toDataURL('image/jpeg', .85), w: W, h: H, runway: !!dir };
  }
  function safetyAlerts(b) {
    const al = [], c = carbOf(b), w = waterOf(b), tl = townsLow(b), seen = new Set(), q = qnhList(b), th = thermals(b), fz = firesNear(b), gg = glideGaps(b);
    if (hazeLevel(b.aq) >= 2) al.push(`Brume sèche / poussières prévues vers ${b.aq.along.toFixed(0)} NM (épaisseur optique ${b.aq.aod.toFixed(2)}, poussières ${Math.round(b.aq.dust || 0)} µg/m³) : visibilité en vol réduite, horizon flou surtout face au soleil — vérifier les METAR (HZ, DU) et la visibilité en route.`);
    if (fz.length) al.push(`Feu détecté par satellite dans les dernières 24 h à ${fz[0].r.d.toFixed(1)} NM de la route vers ${fz[0].r.along.toFixed(0)} NM${fz.length > 1 ? ` (${fz.length} détections)` : ''} : fumée, Canadair ou hélicoptères possibles, zone interdite temporaire possible (NOTAM). Peut aussi être un brûlage agricole ou un site industriel.`);
    if (gg.length) { const pct = Math.round(gg.reduce((t, g) => t + g.to - g.from + 1, 0) / Math.max(1, b.totDist) * 100), mx = Math.max(...gg.map((g) => g.need));
      al.push(`Hors de portée de plané d'un terrain sur ~${Math.min(100, pct)} % de la route (en rouge sur la coupe et la carte) : en cas de panne moteur, atterrissage en campagne. Pour rester toujours à portée d'un terrain, il faudrait jusqu'à ${mx} ft${mx > 9500 ? ' (irréaliste ici : prévoir les champs)' : ''}. Relief entre la route et le terrain non compté.`); }
    glareOf(b).forEach((g) => al.push(`Soleil bas face à vous en ${g.what} vers ${utc(g.t)} (hauteur ${Math.round(g.sp.el)}°, à ${Math.round(g.off)}° de l'axe) : éblouissement, trafic et relief difficiles à voir — lunettes de soleil, pare-soleil, pare-brise propre, ou changer d'horaire.`));
    if (q.length > 1 && Math.max(...q.map((x) => x.q)) - Math.min(...q.map((x) => x.q)) >= 3) { const lo = q.reduce((m, x) => (x.q < m.q ? x : m)), hi = q.reduce((m, x) => (x.q > m.q ? x : m)); al.push(`QNH de ${hi.q} hPa (${hi.id}) à ${lo.q} hPa (${lo.id}) le long de la route : écart ${hi.q - lo.q} hPa, soit ~${(hi.q - lo.q) * 28} ft d'erreur — recaler l'altimètre en route (QNH du SIV ou du terrain le plus proche).`); }
    if (th) al.push(`Turbulence thermique probable (${th.T} °C, base des cumulus vers ${th.base} ft sol) : ceintures serrées, vitesse réduite en air agité, au-dessus de la base si possible, ou voler le matin.`);
    if (c && Math.max(c.cruise.lv, c.descent.lv) >= 3) al.push(`Givrage carburateur fort probable ${c.cruise.lv >= 3 ? `en croisière (T ${c.cruise.T} °C, point de rosée ${c.cruise.Td} °C vers ${c.cruise.ft} ft)` : `en descente moteur réduit (T ${c.descent.T} °C, point de rosée ${c.descent.Td} °C)`} : réchauffage carburateur régulier, plein chaud avant de réduire.`);
    if (w && w.beyond.length) al.push(`Au-dessus de l'eau vers ${w.worst.along.toFixed(0)} NM : ${w.worst.d.toFixed(0)} NM de la côte pour un plané d'environ ${w.worst.glide.toFixed(0)} NM à ${w.worst.ft} ft — gilets de sauvetage obligatoires pour chaque occupant (NCO.IDE.A.175). Monter plus haut si possible, contact SIV.`);
    if (tl.length) al.push(`Survol d'agglomération trop bas : ${tl.slice(0, 5).map((t) => `${t.n} vers ${t.along.toFixed(0)} NM (~${Math.round(t.h / 100) * 100} ft sol, minimum estimé ${t.need} ft sol)`).join(', ')}${tl.length > 5 ? '…' : ''}. Monomoteur en France : hauteur minimale selon la taille de l'agglomération (arrêté du 10/10/1957, valeurs estimées, à vérifier) et au moins 1000 ft au-dessus de l'obstacle le plus haut (SERA) — contourner ou monter.`);
    b.legs.forEach((lg) => lg.airspaces.filter((s) => /^(RMZ|TMZ)$/.test(s.kind || '') && !seen.has(s.name) && seen.add(s.name)).forEach((s) => al.push(s.kind === 'RMZ'
      ? `${s.name} (RMZ, ${s.lower} – ${s.upper}) traversée : contact radio obligatoire avant d'entrer${s.freq ? ` (${String(s.freq).split(' / ')[0]})` : ''}.`
      : `${s.name} (TMZ, ${s.lower} – ${s.upper}) traversée : transpondeur mode S obligatoire.`)));
    return al;
  }
  function safetyHtml(b) {
    const c = carbOf(b), w = waterOf(b), out = [];
    if (c) out.push(`🧊 Givrage carburateur (estimation, diagramme CAA) : croisière <b style="color:${CARBCOL[c.cruise.lv]}">${CARB[c.cruise.lv]}</b> (T ${c.cruise.T} °C, rosée ${c.cruise.Td} °C vers ${c.cruise.ft} ft) · descente moteur réduit <b style="color:${CARBCOL[c.descent.lv]}">${CARB[c.descent.lv]}</b>. ${Math.max(c.cruise.lv, c.descent.lv) >= 2 ? 'Réchauffage carburateur : contrôle régulier en croisière, plein chaud avant de réduire.' : 'Essai du réchauffage au point d\'arrêt, plein chaud en descente.'}`);
    if (w && !w.beyond.length) out.push(`🌊 Au-dessus de l'eau : au plus ${w.worst.d.toFixed(0)} NM de la côte, plané ≈ ${w.worst.glide.toFixed(0)} NM : gilets non obligatoires, mais conseillés.`);
    const q = qnhList(b), sb = seaBreeze(b), va = vappOf(b);
    if (q.length > 1) out.push(`🧭 QNH le long de la route (METAR actuels) : ${q.map((x) => `${esc(x.id)} ${x.q}`).join(' → ')} hPa.`);
    if (sb) out.push(`🌬️ Brise de mer probable à ${esc(b.f.arr)} l'après-midi : vent de mer ~10-15 kt venant du ${sb.from}° environ${sb.rwy ? `, piste ${sb.rwy} probable` : ''} — la piste en service peut changer par rapport au vent prévu.`);
    if (va) out.push(`🛬 Vitesse d'approche à ${esc(b.f.arr)} : <b>${va.v} kt</b> (${esc(va.src)} ${va.base} kt${va.mass ? `, corrigée pour ${va.mass} kg` : ''}${va.gust ? `, +${va.gust} kt de rafales` : ''}).`);
    return out.map((x) => `<p class="meta">${x}</p>`).join('');
  }
  const routeCamsHtml = (b) => { const cams = routeCams(b); return `
      ${cams.length ? `<h4 style="margin:8px 0 4px">📷 Webcams le long de la route <small class="meta">(${cams.length}, dans l'ordre du trajet, heure de passage prévue)</small></h4>
        <div class="route-cams">${cams.map((x) => { const img = camImg(x.s); return `<a class="rcam" href="${esc(x.s.u)}" target="_blank" rel="noopener" title="${esc(x.s.n)}">${img ? `<img src="${esc(img)}" loading="lazy" alt="">` : '<div class="noimg">📷</div>'}<span><b>${utc(x.at)}</b> · ${x.s.frozen ? '⚠️ figée · ' : ''}${esc(x.s.n)}</span><small>${x.r.along.toFixed(0)} NM · à ${x.r.d.toFixed(1)} NM</small></a>`; }).join('')}</div>` : ''}`; };
  function moreHtml(b, sfx) {
    const rf = radioFail(b);
    const aq = b.aq, hz = hazeLevel(aq);
    return `${hz === 1 ? `<p class="meta">🌫️ Légère brume sèche possible (épaisseur optique ${aq.aod.toFixed(2)}) : visibilité un peu réduite, horizon moins net.</p>` : ''}
      ${notamsHtml(b)}
      <details><summary><b>Panne radio</b>${rf.ctl.length ? ` — ${rf.ctl.length} espace(s) contrôlé(s) traversé(s)` : ''}</summary><p class="meta">Transpondeur <b>7600</b>. En conditions VMC : rester VMC, atterrir sur l'aérodrome approprié le plus proche et prévenir l'organisme ATS de l'arrivée (SERA.14083). Continuer à émettre « en aveugle ». Feux de la tour : vert fixe = autorisé à atterrir, vert clignotant = revenir pour atterrir, rouge fixe = céder le passage et continuer à tourner, rouge clignotant = terrain dangereux, ne pas atterrir.</p>
        ${rf.ctl.length ? `<p class="meta">Espaces contrôlés traversés : ${esc(rf.ctl.join(', '))} — sans clairance, ne pas y entrer ; si déjà dedans, suivre la dernière clairance reçue et en sortir par le chemin le plus court prévu.</p>` : ''}
        ${rf.vac.map(([id, t]) => `<p class="meta"><b>${esc(id)}</b> (VAC) : ${esc(t)}</p>`).join('') || '<p class="meta">Pas de consigne « panne radio » trouvée dans les VAC des terrains : vérifier la carte.</p>'}</details>
      <p class="meta"><button class="btn" id="pf-back${sfx}">Préparer le retour</button> <button class="btn" id="pf-pax${sfx}">Fiche briefing passagers</button> <button class="btn" id="pf-fields${sfx}">Chercher les champs de secours</button> <button class="btn" id="pf-efato${sfx}">Panne au décollage</button> <button class="btn" id="pf-obst${sfx}">Éoliennes et lignes HT</button> <span id="pf-fields-st${sfx}"></span><br><button class="btn primary" id="pf-go${sfx}">Bon vol !</button> <button class="btn" id="pf-offline${sfx}">Garder la carte OACI du trajet (vol sans réseau)</button> <span id="pf-offline-st${sfx}"></span></p>
      <div id="pf-fields-out${sfx}"></div><div id="pf-efato-out${sfx}"></div><div id="pf-obst-out${sfx}"></div>
      <details id="pf-photo-box${sfx}"><summary><b>Photo du terrain d'arrivée et schéma du tour de piste</b></summary><div id="pf-photo${sfx}" class="meta">Ouvrir pour charger la photo…</div></details>`;
  }
  // ---------- fiche briefing passagers (page à imprimer)
  function paxBrief(b) {
    const f = b.f, front = f.m2 > 0, rear = f.m3 > 0, w = waterOf(b), canopy = /DR ?4|Robin/i.test(f.T.label);
    const items = [
      ['Ceintures', 'Comment les boucler et les ouvrir. Serrées au roulage, au décollage, à l\'atterrissage et dès que l\'air est agité.'],
      [canopy ? 'Verrière' : 'Portes', `Comment ${canopy ? 'la' : 'les'} ouvrir et fermer (montré au sol). On n'y touche pas en vol sauf si le pilote le demande.`],
      ['Extincteur', 'Où il se trouve et comment s\'en servir (montré au sol).'],
      ['Atterrissage d\'urgence', `Ceinture très serrée, tête protégée, objets rangés. ${canopy ? 'Verrière' : 'Porte'} entrouverte avant l'impact si le pilote le demande. Après l'arrêt : sortir vite, s'éloigner de l'avion, au vent.`],
      ['Interdit', 'Fumer ; toucher les commandes, le palonnier et les manettes ; objets libres dans la cabine ; parler pendant les messages radio, au décollage et à l\'atterrissage.'],
      ['Bagages', 'Rangés et attachés, dans la limite de masse annoncée par le pilote. Rien sur la tablette arrière qui pourrait tomber.'],
      ['Mal de l\'air', 'Sacs à portée de main ; regarder l\'horizon, prévenir le pilote tôt.'],
      ['Trafic', 'Signaler au pilote tout avion ou planeur vu (« avion à 2 heures, plus haut »).'],
      ...(w && w.beyond.length ? [['Gilets de sauvetage', 'Obligatoires sur ce vol : les mettre avant le départ, ne les gonfler qu\'à la sortie de l\'avion.']] : []),
    ];
    return `<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>Briefing passagers</title><style>body{font:15px/1.45 system-ui,sans-serif;max-width:720px;margin:24px auto;padding:0 16px;color:#111}h1{font-size:20px}dt{font-weight:bold;margin-top:10px}dd{margin:2px 0 0 0}.m{color:#555}</style></head><body>
      <h1>Briefing passagers — ${esc(f.ac.reg)} ${esc(f.T.label)}</h1><p class="m">${esc(b.ids.filter((x) => !/^(DT|VL)/.test(x)).join(' → '))} · ${b.depT.toLocaleString('fr-FR', { dateStyle: 'full', timeStyle: 'short' })} · ${front ? 'passager avant' : ''}${front && rear ? ' et ' : ''}${rear ? 'passagers arrière' : ''}${!front && !rear ? 'sans passager' : ''} · durée prévue ${hhmm(b.totMin)}</p>
      <dl>${items.map(([t, d]) => `<dt>${esc(t)}</dt><dd>${esc(d)}</dd>`).join('')}</dl><p class="m">À lire avec le pilote avant la mise en route. Emplacements exacts : voir l'avion et son manuel de vol.</p></body></html>`;
  }
  // ---------- champs de secours : prairies / cultures OpenStreetMap à moins de 1,5 NM, le plus grand par tranche de 5 NM (taille d'après la boîte englobante)
  // shortcut: taille = rectangle englobant de la zone OSM (souvent plusieurs parcelles), à remplacer par la géométrie réelle (out geom) si les pilotes s'y fient
  async function rescueFields(b) {
    const j = await osmQuery(`[out:json][timeout:25];way["landuse"~"^(meadow|farmland|grass)$"](poly:"${corridorPoly(b, 1.5)}");out bb qt;`);
    const bins = new Map();
    for (const e of j.elements || []) {
      if (!e.bounds) continue;
      const { c, L: L1, W: W1 } = bbSize(e.bounds); if (L1 < 600 || W1 < 200 || L1 > 2500) continue;   // > 2,5 km : grande zone « cultures » d'OSM (routes, haies, maisons), pas une parcelle
      const r = routeDist(c, b.pts), k = Math.floor(r.along / 5), cur = bins.get(k), sc = (x, y) => Math.min(x, 1500) * Math.min(y, 500);
      if (r.d > 1.5) continue;
      if (!cur || sc(L1, W1) > sc(cur.L, cur.W)) bins.set(k, { c, L: Math.round(L1 / 10) * 10, W: Math.round(W1 / 10) * 10, along: r.along, d: r.d, kind: e.tags && e.tags.landuse });
    }
    return [...bins.values()].sort((x, y) => x.along - y.along);
  }


  // ---------- zones particulières : ZSM gypaète (STAC), parachutage / voltige (ENR 5.5), cœur du Parc national des Pyrénées
  // cœur du Parc national des Pyrénées : contour INPN (via OpenStreetMap, relation 1024513), simplifié à ~400 m
  const PNP_CORE = [[42.882,-0.7],[42.888,-0.699],[42.905,-0.675],[42.906,-0.671],[42.906,-0.666],[42.904,-0.662],[42.895,-0.651],[42.896,-0.631],[42.894,-0.624],[42.887,-0.614],[42.881,-0.613],[42.883,-0.609],[42.883,-0.602],[42.881,-0.596],[42.879,-0.595],[42.875,-0.587],[42.871,-0.586],[42.867,-0.59],[42.865,-0.586],[42.86,-0.585],[42.859,-0.581],[42.854,-0.579],[42.849,-0.572],[42.842,-0.573],[42.84,-0.577],[42.834,-0.579],[42.834,-0.574],[42.82,-0.569],[42.819,-0.561],[42.835,-0.559],[42.839,-0.56],[42.848,-0.552],[42.848,-0.543],[42.84,-0.534],[42.845,-0.527],[42.849,-0.525],[42.849,-0.522],[42.857,-0.518],[42.857,-0.515],[42.859,-0.517],[42.864,-0.517],[42.867,-0.52],[42.872,-0.53],[42.877,-0.53],[42.882,-0.516],[42.887,-0.511],[42.883,-0.504],[42.883,-0.493],[42.879,-0.485],[42.874,-0.487],[42.873,-0.49],[42.861,-0.49],[42.856,-0.487],[42.85,-0.487],[42.848,-0.484],[42.842,-0.484],[42.84,-0.487],[42.843,-0.475],[42.85,-0.472],[42.851,-0.468],[42.857,-0.462],[42.858,-0.459],[42.863,-0.458],[42.867,-0.454],[42.875,-0.453],[42.878,-0.45],[42.88,-0.443],[42.883,-0.439],[42.883,-0.433],[42.89,-0.428],[42.892,-0.422],[42.891,-0.413],[42.886,-0.4],[42.865,-0.388],[42.859,-0.388],[42.857,-0.386],[42.845,-0.384],[42.843,-0.381],[42.843,-0.372],[42.846,-0.366],[42.849,-0.348],[42.851,-0.346],[42.856,-0.345],[42.862,-0.338],[42.868,-0.338],[42.876,-0.341],[42.879,-0.34],[42.882,-0.331],[42.882,-0.32],[42.888,-0.321],[42.9,-0.319],[42.904,-0.309],[42.908,-0.304],[42.908,-0.282],[42.906,-0.275],[42.903,-0.273],[42.899,-0.273],[42.897,-0.271],[42.891,-0.271],[42.889,-0.273],[42.885,-0.271],[42.887,-0.254],[42.889,-0.251],[42.889,-0.245],[42.886,-0.242],[42.886,-0.239],[42.89,-0.233],[42.89,-0.228],[42.886,-0.223],[42.877,-0.223],[42.877,-0.215],[42.879,-0.213],[42.879,-0.207],[42.882,-0.199],[42.88,-0.196],[42.871,-0.19],[42.869,-0.183],[42.866,-0.182],[42.869,-0.177],[42.874,-0.174],[42.876,-0.169],[42.875,-0.151],[42.884,-0.145],[42.887,-0.138],[42.887,-0.134],[42.893,-0.121],[42.888,-0.114],[42.884,-0.113],[42.883,-0.111],[42.874,-0.11],[42.874,-0.105],[42.869,-0.1],[42.857,-0.095],[42.853,-0.095],[42.848,-0.092],[42.845,-0.093],[42.824,-0.092],[42.816,-0.095],[42.805,-0.094],[42.801,-0.097],[42.801,-0.099],[42.798,-0.099],[42.796,-0.098],[42.794,-0.093],[42.794,-0.082],[42.79,-0.078],[42.783,-0.075],[42.776,-0.076],[42.771,-0.082],[42.771,-0.081],[42.767,-0.082],[42.765,-0.086],[42.76,-0.09],[42.757,-0.079],[42.758,-0.077],[42.752,-0.071],[42.751,-0.068],[42.75,-0.05],[42.748,-0.048],[42.74,-0.049],[42.733,-0.044],[42.73,-0.044],[42.723,-0.048],[42.716,-0.038],[42.715,-0.031],[42.719,-0.025],[42.719,-0.014],[42.721,-0.011],[42.725,-0.009],[42.726,0.001],[42.733,0.005],[42.736,0.012],[42.736,0.018],[42.738,0.018],[42.741,0.023],[42.745,0.026],[42.748,0.036],[42.748,0.045],[42.745,0.048],[42.737,0.051],[42.738,0.055],[42.733,0.065],[42.732,0.073],[42.736,0.084],[42.74,0.085],[42.746,0.092],[42.751,0.089],[42.755,0.09],[42.757,0.087],[42.764,0.086],[42.767,0.08],[42.774,0.082],[42.78,0.081],[42.781,0.066],[42.785,0.059],[42.791,0.053],[42.79,0.042],[42.792,0.04],[42.799,0.04],[42.803,0.044],[42.812,0.035],[42.814,0.024],[42.82,0.023],[42.827,0.024],[42.831,0.027],[42.831,0.039],[42.834,0.043],[42.833,0.052],[42.835,0.055],[42.834,0.067],[42.836,0.068],[42.839,0.074],[42.836,0.094],[42.846,0.092],[42.853,0.094],[42.856,0.098],[42.854,0.107],[42.845,0.117],[42.842,0.119],[42.837,0.119],[42.832,0.126],[42.826,0.127],[42.824,0.13],[42.82,0.132],[42.808,0.133],[42.81,0.145],[42.807,0.148],[42.805,0.148],[42.804,0.151],[42.806,0.153],[42.808,0.16],[42.809,0.174],[42.805,0.179],[42.801,0.18],[42.796,0.175],[42.787,0.176],[42.784,0.174],[42.783,0.17],[42.785,0.167],[42.785,0.155],[42.781,0.145],[42.776,0.14],[42.769,0.14],[42.768,0.148],[42.766,0.15],[42.768,0.164],[42.767,0.169],[42.765,0.171],[42.76,0.171],[42.756,0.169],[42.753,0.17],[42.745,0.167],[42.74,0.174],[42.732,0.176],[42.73,0.175],[42.726,0.166],[42.725,0.167],[42.721,0.166],[42.719,0.163],[42.721,0.152],[42.719,0.148],[42.718,0.138],[42.712,0.135],[42.709,0.12],[42.707,0.119],[42.706,0.106],[42.708,0.099],[42.713,0.091],[42.712,0.084],[42.711,0.08],[42.707,0.076],[42.7,0.073],[42.699,0.068],[42.695,0.064],[42.692,0.047],[42.699,0.022],[42.698,0.019],[42.693,0.019],[42.689,0.015],[42.681,0.001],[42.681,-0.018],[42.684,-0.022],[42.684,-0.028],[42.688,-0.037],[42.688,-0.046],[42.69,-0.048],[42.688,-0.056],[42.691,-0.064],[42.7,-0.069],[42.704,-0.068],[42.706,-0.07],[42.709,-0.069],[42.714,-0.07],[42.713,-0.082],[42.717,-0.089],[42.718,-0.099],[42.717,-0.109],[42.72,-0.11],[42.725,-0.116],[42.728,-0.116],[42.731,-0.113],[42.736,-0.121],[42.738,-0.122],[42.741,-0.121],[42.747,-0.127],[42.749,-0.127],[42.75,-0.13],[42.755,-0.133],[42.76,-0.14],[42.764,-0.141],[42.764,-0.148],[42.766,-0.153],[42.768,-0.154],[42.775,-0.153],[42.779,-0.158],[42.783,-0.16],[42.79,-0.159],[42.792,-0.16],[42.792,-0.162],[42.788,-0.164],[42.781,-0.178],[42.783,-0.183],[42.783,-0.191],[42.787,-0.193],[42.789,-0.198],[42.792,-0.2],[42.794,-0.208],[42.792,-0.211],[42.792,-0.215],[42.793,-0.218],[42.798,-0.222],[42.797,-0.226],[42.802,-0.232],[42.804,-0.239],[42.807,-0.243],[42.816,-0.243],[42.817,-0.245],[42.815,-0.258],[42.822,-0.267],[42.825,-0.277],[42.833,-0.281],[42.835,-0.29],[42.835,-0.301],[42.838,-0.309],[42.843,-0.313],[42.84,-0.317],[42.835,-0.318],[42.831,-0.322],[42.83,-0.333],[42.833,-0.335],[42.833,-0.345],[42.83,-0.35],[42.825,-0.352],[42.823,-0.356],[42.821,-0.356],[42.818,-0.36],[42.813,-0.362],[42.81,-0.366],[42.805,-0.38],[42.801,-0.379],[42.797,-0.382],[42.795,-0.393],[42.795,-0.396],[42.798,-0.399],[42.803,-0.41],[42.803,-0.414],[42.791,-0.442],[42.796,-0.451],[42.798,-0.451],[42.8,-0.454],[42.8,-0.461],[42.806,-0.48],[42.807,-0.482],[42.81,-0.482],[42.813,-0.486],[42.813,-0.495],[42.819,-0.502],[42.824,-0.504],[42.821,-0.509],[42.815,-0.512],[42.814,-0.516],[42.809,-0.521],[42.797,-0.519],[42.793,-0.522],[42.788,-0.528],[42.788,-0.536],[42.79,-0.541],[42.775,-0.548],[42.774,-0.554],[42.776,-0.557],[42.775,-0.559],[42.777,-0.562],[42.777,-0.569],[42.78,-0.574],[42.791,-0.575],[42.8,-0.569],[42.803,-0.571],[42.804,-0.576],[42.801,-0.581],[42.801,-0.586],[42.799,-0.588],[42.799,-0.594],[42.801,-0.596],[42.801,-0.601],[42.804,-0.604],[42.807,-0.605],[42.816,-0.603],[42.819,-0.606],[42.83,-0.608],[42.832,-0.617],[42.837,-0.625],[42.846,-0.635],[42.849,-0.636],[42.851,-0.65],[42.855,-0.658],[42.862,-0.665],[42.869,-0.666],[42.873,-0.67],[42.877,-0.679],[42.879,-0.68],[42.877,-0.692],[42.875,-0.693],[42.876,-0.697],[42.882,-0.7]];
  function specialZones(b) {
    const S = ETAT.SPECIAL || {}, smp = routeSamples(b, 1), al = [], seen = new Set();
    for (const z of S.zsm || []) {
      const hit = smp.find((x) => inPoly(x.p, z.poly));
      if (hit && b.f.ft < z.ft && !seen.has(z.name)) { seen.add(z.name); al.push(`ZSM gypaète « ${z.name} » traversée à ${b.f.ft} ft (vers ${hit.along.toFixed(0)} NM) : survol motorisé au-dessus de ${z.ft} ft, ou contourner (zones de sensibilité majeure du STAC, en période de reproduction).`); }
    }
    for (const a of S.act || []) {
      const d = Math.min(...smp.map((x) => distNm(x.p, [a.la, a.lo])));
      const ground = /ASFC|AGL/i.test(a.upper) ? ((b.profile || []).reduce((m, q) => (!m || distNm(q.p, [a.la, a.lo]) < distNm(m.p, [a.la, a.lo]) ? q : m), null) || { ft: 0 }).ft : 0;
      const up = /^FL/.test(a.upper) ? +a.upper.replace(/\D/g, '') * 100 : parseInt(a.upper, 10) + ground;
      if (d <= 3 && b.f.ft <= up + 500) al.push(`Zone de ${a.kind} ${a.num} ${a.name} à ${d.toFixed(1)} NM de la route (jusqu'à ${a.upper}, ${a.hours}) — ${a.rmk.slice(0, 120)}`);
    }
    const pnp = smp.find((x) => inPoly(x.p, PNP_CORE));
    if (pnp) { const ground = Math.max(0, ...(b.profile || []).filter((p) => inPoly(p.p, PNP_CORE)).map((p) => p.ft)); if (b.f.ft < ground + 3300) al.push(`Cœur du Parc national des Pyrénées (vers ${pnp.along.toFixed(0)} NM) : survol à moins de 1000 m (3300 ft) au-dessus du sol interdit — relief jusqu'à ${ground} ft, croisière ${b.f.ft} ft. Vérifier sur la carte OACI.`); }
    return al;
  }

  // ---------- nuages et givrage à l'altitude de croisière (GRAMET)
  // nébulosité et température d'une colonne GRAMET à une altitude (interpolées entre niveaux de pression)
  const grametAt = (c, ft) => { const lv = c.lv; for (let k = 0; k < lv.length - 1; k++) if (lv[k].z <= ft && lv[k + 1].z >= ft) { const r = (ft - lv[k].z) / (lv[k + 1].z - lv[k].z); return { cc: lv[k].cc + (lv[k + 1].cc - lv[k].cc) * r, T: lv[k].T + (lv[k + 1].T - lv[k].T) * r }; } return null; };
  function cruiseIcing(b) {
    const g = b.gramet; if (!g || g.err || !g.cols) return [];
    return g.cols.map((c) => { const v = grametAt(c, b.f.ft); return v && { along: c.along, cc: v.cc, T: v.T, cloud: v.cc >= 50, icing: v.cc >= 50 && v.T <= 0 && v.T >= -15, iso0: c.iso0 }; }).filter(Boolean);
  }
  function icingAlerts(b) {
    const pts = cruiseIcing(b), al = [];
    const spans = (pred) => { const r = []; let cur = null; pts.forEach((p) => { if (pred(p)) { if (!cur) cur = { a: p.along, z: p.along }; cur.z = p.along; } else if (cur) { r.push(cur); cur = null; } }); if (cur) r.push(cur); return r; };
    const fmt = (s) => s.map((x) => `${x.a.toFixed(0)}-${x.z.toFixed(0)} NM`).join(', ');
    const ic = spans((p) => p.icing), cl = spans((p) => p.cloud && !p.icing), iso = pts.filter((p) => p.iso0 != null && p.iso0 < b.f.ft);
    if (ic.length) al.push(`Givrage probable à ${b.f.ft} ft (nuage entre 0 et -15 °C) sur ${fmt(ic)} — descendre sous l'isotherme 0 °C (${Math.round(Math.min(...pts.map((p) => p.iso0 ?? 99999)) / 100) * 100} ft) ou reporter.`);
    if (cl.length) al.push(`Croisière à ${b.f.ft} ft dans les nuages prévus sur ${fmt(cl)} (couverture ≥ 50 % au niveau de vol) — VFR impossible à cette altitude.`);
    if (iso.length && !ic.length) al.push(`Croisière au-dessus de l'isotherme 0 °C sur ${iso.length} point(s) du GRAMET : risque de givrage en cas de nuage ou de précipitations.`);
    return al;
  }

  // ---------- SIGMET (orages, givrage fort, turbulence forte…) touchant la route à l'heure de passage, entre leurs niveaux (marge 1000 ft, 30 min)
  // smp : [{ p, along, ft, t (s) }] ; renvoie la première rencontre de chaque SIGMET
  function sigmetHits(list, smp) {
    const out = [];
    for (const s of list) {
      const hit = smp.find((x) => (s.base == null || x.ft >= s.base - 1000) && (s.top == null || x.ft <= s.top + 1000)
        && (!s.from || x.t >= s.from - 1800) && (!s.to || x.t <= s.to + 1800) && s.polys.some((pl) => inPoly(x.p, pl)));
      if (hit) out.push({ s, along: hit.along, t: hit.t });
    }
    return out;
  }
  console.assert((() => { const sq = [[43, -1], [44, -1], [44, 0], [43, 0]], s = { polys: [sq], base: 0, top: 6000, from: 1000, to: 5000 }, at = (p, ft, t) => ({ p, along: 1, ft, t });
    return sigmetHits([s], [at([43.5, -0.5], 3000, 2000)]).length === 1 && !sigmetHits([s], [at([43.5, -0.5], 8000, 2000)]).length
      && !sigmetHits([s], [at([43.5, -0.5], 3000, 9000)]).length && !sigmetHits([s], [at([45, -0.5], 3000, 2000)]).length; })(), 'sigmetHits');
  function sigmetAlerts(b) {
    if (!ETAT.SIGMET || !ETAT.SIGMET.data) return ['SIGMET non disponibles sur le site : les lire sur aviation.meteo.fr avant le vol.'];
    const vieux = !(Date.now() - Date.parse(ETAT.SIGMET.generated || '') <= 2 * 36e5);   // même limite que les NOTAM (sourcesOf) ; heure absente = trop vieux
    const smp = routeSamples(b, 2).map((x) => ({ ...x, ft: x.lg.ft || b.f.ft, t: PV.routePosAt(b, x.along).at / 1e3 })), t0 = b.depT / 1e3, t1 = b.eta / 1e3;
    const al = sigmetHits(ETAT.SIGMET.data.filter((s) => s.polys.length), smp).map((h) => `⛔ SIGMET ${h.s.fir} : ${what(h.s)} ${lvl(h.s)}, sur la route vers ${h.along.toFixed(0)} NM (passage ${utc(new Date(h.t * 1e3))}, valable jusqu'à ${utc(new Date(h.s.to * 1e3))}) — reporter ou changer de route. ${h.s.raw.replace(/\s+/g, ' ').slice(0, 220)}`);
    ETAT.SIGMET.data.filter((s) => !s.polys.length && /^LF/.test(s.fir || '') && s.from <= t1 && s.to >= t0).forEach((s) => al.push(`SIGMET ${s.fir} sans zone lisible : ${what(s)} — lire le texte. ${s.raw.replace(/\s+/g, ' ').slice(0, 220)}`));
    if (vieux) al.push('SIGMET : collecte de plus de 2 h, à relire sur aviation.meteo.fr avant le vol.');
    return al;
  }

  Object.assign(PV, { sunPos,
    airfieldPhoto, airQuality, borderAlerts, borderInfo, efatoPlan, firesNear, glideGaps, grametAt, icingAlerts, moreHtml, osmObstacles, paxBrief, planeVers, PNP_CORE,
    rescueFields, routeCamsHtml, routeSamples, safetyAlerts, safetyHtml, sigmetAlerts, specialZones, vfrMinima, waterOf,
  });
})();
