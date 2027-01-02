/* Préparation de vol — Aéro Météo Webcams Ouest
 *  - avions du club (DR400 Rotax 912iS, DR401 CDI 155) : performances, masse et centrage
 *  - route directe entre les terrains, avec contournement automatique des zones interdites (P)
 *    et des zones RTBA actives pendant le vol
 *  - espaces aériens traversés et fréquences (CTR/TMA/CTA/SIV), altitude de sécurité (relief)
 *  - briefing départ / arrivée établi d'après la carte VAC (piste probable, vent, distances, consignes)
 *  - log de navigation au format du log ACB + briefing PDF (météo, NOTAM, SUP AIP, AZBA, VAC)
 * Outil d'aide : ne remplace pas la préparation réglementaire (SOFIA, SIA, aviation.meteo.fr).
 */
(() => {
  'use strict';
  const A = window.AWW;
  if (!A) return;
  const { map, L, esc } = A;
  const ETAT = { ZONES: null, VAC: null, ASP: null, SPECIAL: null, LANDM: null, FIRES: null, ADWX: null, SIGMET: null, PARCS: null, lastTrip: null, lastForm: null, watch: null };   // données lues et dernier calcul, partagés entre les fichiers prep-*.js
  const PV = A.prep = {};   // partagé avec prep-docs.js (documents : Excel, PDF, GPX)
  const $ = (s, el = document) => el.querySelector(s);
  const rad = (d) => d * Math.PI / 180, deg = (r) => r * 180 / Math.PI;
  const TYPES = window.AIRCRAFT_TYPES || {}, FLEET = window.AIRCRAFT || [];
  const store = {
    get(k, d) { try { const v = localStorage.getItem('aww.prep2.' + k); return v === null ? d : JSON.parse(v); } catch { return d; } },
    set(k, v) { try { localStorage.setItem('aww.prep2.' + k, JSON.stringify(v)); } catch { window.AWW_plein && window.AWW_plein(); } },
  };
  const pad = (n) => String(n).padStart(2, '0');
  const hhmm = (min) => { const m = Math.round(min); return `${Math.floor(m / 60)}h${pad(m % 60)}`; };
  console.assert(hhmm(59.8) === '1h00' && hhmm(61) === '1h01' && hhmm(0) === '0h00', 'hhmm : arrondi avant découpage');
  const utc = (d) => `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}Z`;
  const r3 = (x) => String(Math.round(x) % 360 || 360).padStart(3, '0');
  // texte -> caractères acceptés par les polices de base des PDF
  const latin = (s) => String(s ?? '').replace(/→/g, '->').replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[–—]/g, '-')
    .replace(/…/g, '...').replace(/≥/g, '>=').replace(/≤/g, '<=').replace(/•/g, '-').replace(/œ/g, 'oe').replace(/Œ/g, 'OE').replace(/ /g, ' ')
    .replace(/←/g, '').replace(/⛔\s*/g, 'BLOQUANT : ').replace(/[^\x09\x0A\x0D\x20-\x7E\xA0-\xFF€]/g, '');

  console.assert(latin('⛔ Zone R1 active') === 'BLOQUANT : Zone R1 active', 'latin : ⛔ lisible dans le PDF');

  // ================================================================== géométrie
  const { distNm, bearing } = A;   // définis dans extras.js (aussi utilisés par l'outil « Mesurer »)
  function destPt(p, brg, nm) {
    const d = nm / 3440.065, la1 = rad(p[0]), lo1 = rad(p[1]), b = rad(brg);
    const la2 = Math.asin(Math.sin(la1) * Math.cos(d) + Math.cos(la1) * Math.sin(d) * Math.cos(b));
    const lo2 = lo1 + Math.atan2(Math.sin(b) * Math.sin(d) * Math.cos(la1), Math.cos(d) - Math.sin(la1) * Math.sin(la2));
    return [deg(la2), deg(lo2)];
  }
  let PROJ_LAT = 46;
  const P = (p) => [p[1] * 60 * Math.cos(rad(PROJ_LAT)), p[0] * 60];
  // personnes à bord : pilote + passager avant + passagers arrière estimés à 75 kg chacun (même calcul que le plan de vol)
  const pobOf = (f) => 1 + (f.m2 > 0 ? 1 : 0) + (f.m3 > 0 ? Math.max(1, Math.round(f.m3 / 75)) : 0);
  console.assert(pobOf({ m2: 0, m3: 0 }) === 1 && pobOf({ m2: 70, m3: 150 }) === 4 && pobOf({ m2: 0, m3: 30 }) === 2, 'pobOf');
  console.assert((() => { const s = segDistXY(1, 1, 0, 0, 2, 0), e = segDistXY(5, 0, 0, 0, 2, 0), d = destPt([43, 0], 90, 60), r = routeDist([43, 0.5], [[43, 0], [43, 1]]);
    return Math.abs(s.d - 1) < 1e-9 && Math.abs(s.t - 0.5) < 1e-9 && e.t === 1 && Math.abs(d[0] - 43) < 0.01 && d[1] > 0.9 && d[1] < 1.5 && r.d < 0.01 && r.leg === 0; })(), 'segDistXY / destPt / routeDist');
  const UNP = (q) => [q[1] / 60, q[0] / (60 * Math.cos(rad(PROJ_LAT)))];
  function segDistXY(px, py, ax, ay, bx, by) {
    const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
    let t = l2 ? ((px - ax) * dx + (py - ay) * dy) / l2 : 0;
    t = Math.max(0, Math.min(1, t));
    return { d: Math.hypot(px - ax - t * dx, py - ay - t * dy), t };
  }
  function segDist(p, a, b) { const [px, py] = P(p), [ax, ay] = P(a), [bx, by] = P(b); return segDistXY(px, py, ax, ay, bx, by); }
  function routeDist(p, pts) {
    let best = { d: Infinity, along: 0 }, acc = 0;
    for (let i = 0; i < pts.length - 1; i++) {
      const len = distNm(pts[i], pts[i + 1]); const r = segDist(p, pts[i], pts[i + 1]);
      if (r.d < best.d) best = { d: r.d, along: acc + r.t * len, leg: i };
      acc += len;
    }
    return best;
  }
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  function properX(a, b, c, d) {   // intersection stricte de [ab] et [cd] (plan projeté)
    const d1 = cross(c, d, a), d2 = cross(c, d, b), d3 = cross(a, b, c), d4 = cross(a, b, d);
    return ((d1 > 1e-9 && d2 < -1e-9) || (d1 < -1e-9 && d2 > 1e-9)) && ((d3 > 1e-9 && d4 < -1e-9) || (d3 < -1e-9 && d4 > 1e-9));
  }
  function inPolyXY(x, y, q) {
    let ins = false;
    for (let i = 0, j = q.length - 1; i < q.length; j = i++) {
      if ((q[i][1] > y) !== (q[j][1] > y) && x < (q[j][0] - q[i][0]) * (y - q[i][1]) / (q[j][1] - q[i][1]) + q[i][0]) ins = !ins;
    }
    return ins;
  }
  const inPoly = (p, poly) => { const [x, y] = P(p); return inPolyXY(x, y, poly.map(P)); };

  // ---------- distances 15 m d'après les tableaux du manuel de vol (data/aircraft.js : takeoff.table / landing.table)
  // interpolation linéaire dans une suite [[x, y]…] triée, prolongée au-delà des bords
  const lerp = (pts, x) => { let i = 1; while (i < pts.length - 1 && x > pts[i][0]) i++; const [x0, y0] = pts[i - 1], [x1, y1] = pts[i]; return y0 + (y1 - y0) * (x - x0) / (x1 - x0); };
  function perfDist(tb, { elev, temp, mass, head, grass }) {
    const alts = Object.keys(tb.rows).map(Number).sort((a, b) => a - b);
    // température : pas d'extrapolation vers le froid (raccourcirait la distance) ; masse : pas en dessous de la plus légère du tableau
    const at = (k) => lerp(alts.map((a) => [a, lerp(tb.rows[a].map((r) => [r[0], r[k]]), Math.max(temp, tb.rows[a][0][0]))]), Math.max(0, elev));
    let d = lerp([[tb.m[1], at(2)], [tb.m[0], at(1)]], Math.max(tb.m[1], mass));
    d *= head >= 0 ? lerp(tb.wind, Math.min(head, tb.wind[tb.wind.length - 1][0])) : 1 - tb.tail * head;
    if (grass) d *= tb.grass;
    return Math.round(d / 10) * 10;
  }
  if (TYPES['R3000-180']) {   // contrôles : valeurs lues directement dans le manuel R3000
    const to = TYPES['R3000-180'].takeoff.table, ld = TYPES['R3000-180'].landing.table, chk = (v, e, m) => console.assert(v === e, `perfDist ${m} : ${v} ≠ ${e}`);
    chk(perfDist(to, { elev: 0, temp: 15, mass: 1150, head: 0 }), 570, 'déc. std');   // 565 arrondi à 10 m
    chk(perfDist(to, { elev: 4000, temp: 7, mass: 950, head: 0 }), 670, 'déc. 4000 ft 950 kg');
    chk(perfDist(to, { elev: 2000, temp: 11, mass: 1150, head: 0 }), 690, 'déc. 2000 ft interpolé');   // (565+810)/2 = 687,5
    chk(perfDist(to, { elev: 0, temp: 15, mass: 1150, head: 10 }), 450, 'déc. vent de face 10 kt');
    chk(perfDist(to, { elev: 0, temp: 15, mass: 1150, head: -4 }), 680, 'déc. vent arrière 4 kt');
    chk(perfDist(ld, { elev: 0, temp: 15, mass: 1150, head: 0, grass: true }), 740, 'att. herbe');
  }

  // ---------- montée : tableau du manuel si disponible (surplus par rapport à la croisière sur la même distance), sinon règle du log ACB
  const TAXI_L = 2;   // mise en route + roulage, ajouté à la 1re branche de chaque étape
  function climbExtra(T, ft, elev, tas, ff) {
    const tb = T.climb.table;
    if (!tb) return { min: T.climb.extraMin, fuel: T.climb.extraFuel + TAXI_L, src: `${T.perso ? 'montée saisie pour cet avion' : 'règle du log ACB'} +${T.climb.extraMin} min / +${T.climb.extraFuel} L, + ${TAXI_L} L de roulage` };
    const at = (k, x) => lerp(tb.map((r) => [r[0], r[k]]), Math.max(0, x));
    const t = Math.max(0, at(1, ft) - at(1, elev)), fu = Math.max(0, at(2, ft) - at(2, elev)), d = Math.max(0, at(3, ft) - at(3, elev)), cr = d / tas * 60;
    return { min: Math.max(0, Math.round(t - cr)), fuel: Math.max(0, Math.round(fu - cr * ff / 60)) + TAXI_L,
      src: `manuel : montée ${Math.round(t)} min / ${fu.toFixed(1)} L jusqu'à ${ft} ft, + ${TAXI_L} L de roulage` };
  }
  if (TYPES['DR401-CDI']) console.assert(perfDist(TYPES['DR401-CDI'].takeoff.table, { elev: 2000, temp: 21, mass: 1100, head: 0 }) === 480, 'perfDist CDI 2000 ft ISA+10');   // manuel F-HCOY : 483
  console.assert((() => { const e = [[0.2, 0], [0.2, 800], [0.5, 800], [0.5, 0]]; return cgStatus(null, e, 700) === 'unknown' && cgStatus(0.3, null, 700) === 'unknown' && cgStatus(0.3, e, 700) === 'ok' && cgStatus(0.6, e, 700) === 'out'; })(), 'cgStatus : centrage ou enveloppe absents = inconnu, jamais ok');
  if (TYPES['R3000-180']) { const c = climbExtra(TYPES['R3000-180'], 5500, 0, 121, 38); console.assert(c.min === 2 && c.fuel === 6, 'climbExtra R3000', c); }

  // régime « 5500 ft - 2500 t/mn » -> 5500 (null si le nom ne donne pas d'altitude)
  const regFt = (name) => { const m = /^(\d{3,5}) ft/.exec(name || ''); return m ? +m[1] : null; };

  // ---------- TAF : conditions prévues autour d'une heure donnée (groupe de base / FM / BECMG en cours + TEMPO / PROB qui la recouvrent)
  // découpage d'un TAF en groupes (base, FM, BECMG, TEMPO, PROB) avec leurs heures de début et de fin (ms UTC)
  function tafGroups(taf) {
    if (!taf || !taf.rawTAF || !taf.validTimeFrom) return null;
    const v0 = new Date(taf.validTimeFrom * 1000), vEnd = taf.validTimeTo * 1000;
    const dt = (dd, hh, mm = 0) => { let d = Date.UTC(v0.getUTCFullYear(), v0.getUTCMonth(), dd, hh, mm); if (d < v0.getTime() - 2 * 864e5) d = Date.UTC(v0.getUTCFullYear(), v0.getUTCMonth() + 1, dd, hh, mm); return d; };
    const toks = taf.rawTAF.replace(/=\s*$/, '').split(/\s+/), groups = [];
    let cur = { kind: 'TAF', from: v0.getTime(), to: vEnd, toks: [] };
    for (let i = 0; i < toks.length; i++) {
      const x = toks[i]; let m;
      if ((m = /^FM(\d\d)(\d\d)(\d\d)$/.exec(x))) {
        groups.push(cur); const from = dt(+m[1], +m[2], +m[3]);
        groups.filter((g) => g.kind === 'TAF' || g.kind === 'FM' || g.kind === 'BECMG').forEach((g) => { if (g.to > from) g.to = from; });
        cur = { kind: 'FM', from, to: vEnd, toks: [] }; continue;
      }
      if (/^(BECMG|TEMPO|PROB\d\d)$/.test(x)) {
        let kind = x; if (/^PROB/.test(x) && toks[i + 1] === 'TEMPO') { kind += ' TEMPO'; i++; }
        const p = /^(\d\d)(\d\d)\/(\d\d)(\d\d)$/.exec(toks[i + 1] || ''); if (p) i++;
        groups.push(cur);
        cur = { kind, from: p ? dt(+p[1], +p[2]) : v0.getTime(), to: kind === 'BECMG' ? vEnd : p ? dt(+p[3], +p[4]) : vEnd, fin: p ? dt(+p[3], +p[4]) : Infinity, toks: [] };   // BECMG : persiste après la transition
        continue;
      }
      cur.toks.push(x);
    }
    groups.push(cur);
    return groups;
  }
  // stop : un groupe interdit le VFR (orage, brouillard, givrage au sol, ou sous les minima du VFR spécial, SERA.5010 : 1500 m et 600 ft). PROB : possible, pas prévu, donc jamais stop
  const TAF_CIEL = /^(CAVOK|NSC|SKC|(FEW|SCT|BKN|OVC|VV)(\d{3}|\/\/\/))/, TAF_TEMPS = /^[+-]?(VC)?(BC|PR|DR|BL|SH|RA|DZ)*(TS|FZ|FG|SN|GR|GS|SQ|FC|PL)|^\+/;
  function tafAt(taf, when) {
    const groups = tafGroups(taf); if (!groups) return null;
    const t = when.getTime();
    if (t < taf.validTimeFrom * 1000 - 1800e3 || t > taf.validTimeTo * 1000 + 1800e3) return { out: true };
    const bad = []; let stop = false;
    const G = groups.filter((g) => g.from <= t + 1800e3 && g.to >= t - 1800e3);
    for (const [i, g] of G.entries()) {
      let vis = null, ceil = null; const wx = [];
      // BECMG terminé : il remplace ce qu'il redonne (visibilité, ciel, temps) dans les groupes d'avant ; un brouillard levé n'est plus prévu
      const neuf = /^(TAF|FM|BECMG)$/.test(g.kind) ? G.slice(i + 1).filter((h) => h.kind === 'BECMG' && h.fin <= t - 1800e3).flatMap((h) => h.toks) : [];
      const nVis = neuf.some((x) => /^(CAVOK|\d{4})$/.test(x)), nCiel = neuf.some((x) => TAF_CIEL.test(x)), nTemps = neuf.some((x) => /^(CAVOK|NSW)$/.test(x) || TAF_TEMPS.test(x)), nClair = neuf.some((x) => /^\d{4}$/.test(x) && +x >= 5000);   // 5 km sans NSW : le brouillard est levé, pas l'orage ni la pluie verglaçante
      for (const x of g.toks.filter((x) => !(nVis && /^\d{4}$/.test(x)) && !(nCiel && TAF_CIEL.test(x)) && !(nTemps && TAF_TEMPS.test(x)) && !(nClair && /^(BC|PR)?FG$/.test(x)))) {
        let m;
        if (x === 'CAVOK') vis = 9999;
        else if (/^\d{4}$/.test(x)) vis = +x;
        else if ((m = /^(BKN|OVC|VV)(\d{3})/.exec(x))) ceil = Math.min(ceil ?? 1e9, +m[2] * 100);
        if (/^(FEW|SCT|BKN|OVC)\d{3}(CB|TCU)$/.test(x)) wx.push(x.slice(-3).replace(/^\d/, ''));
        else if (x === 'VV///') wx.push('ciel invisible');
        else if (TAF_TEMPS.test(x)) wx.push(x);
      }
      const why = [vis != null && vis < 5000 && `visibilité ${vis} m`, ceil != null && ceil < 1500 && `plafond ${ceil} ft`, wx.length && wx.join(' ')].filter(Boolean);
      if (why.length) bad.push(`${g.kind === 'TAF' ? 'prévision de base' : g.kind} : ${why.join(', ')}`);
      if (!/^PROB/.test(g.kind) && ((vis != null && vis < 1500) || (ceil != null && ceil < 600) || wx.some((x) => /^[+-]?(TS|FZ|FG|SQ|FC)/.test(x)))) stop = true;
    }
    return { bad, stop };
  }
  console.assert((() => { const r = tafAt({ rawTAF: 'TAF LFBO 121455Z 1214/1318 27010G20KT 9999 BKN020 PROB40 TEMPO 1214/1218 4000 -RADZ BKN007 BKN025CB BECMG 1300/1302 0800 FG', validTimeFrom: Date.UTC(2026, 10, 12, 14) / 1000, validTimeTo: Date.UTC(2026, 10, 13, 18) / 1000 }, new Date(Date.UTC(2026, 10, 12, 16)));
    return r.bad.length === 1 && /PROB40 TEMPO : visibilité 4000 m, plafond 700 ft, CB/.test(r.bad[0]); })(), 'tafAt TEMPO');
  console.assert(tafAt({ rawTAF: 'TAF LFBO 121455Z 1214/1318 27010KT 9999 BKN020 BECMG 1212/1214 0800 FG FM121800 9999 SCT030', validTimeFrom: Date.UTC(2026, 10, 12, 12) / 1000, validTimeTo: Date.UTC(2026, 10, 13, 18) / 1000 }, new Date(Date.UTC(2026, 10, 12, 20))).bad.length === 0, 'tafAt FM arrête le BECMG');
  console.assert(tafAt({ rawTAF: 'TAF LFBO 121455Z 1214/1318 27010KT 9999 BKN020 BECMG 1300/1302 0800 FG', validTimeFrom: Date.UTC(2026, 10, 12, 14) / 1000, validTimeTo: Date.UTC(2026, 10, 13, 18) / 1000 }, new Date(Date.UTC(2026, 10, 13, 10))).bad.length === 1, 'tafAt BECMG persistant');
  // METAR au départ ou à l'arrivée d'un vol dans les 2 h, jugé avec la règle des TAF, tendance de 2 h comprise (le pire des deux) : { bad, stop } ; null : vol plus tard, ou METAR de plus de 90 min
  const METAR_VIEUX = 90 * 6e4;
  function metarAt(m, when, now = Date.now()) {
    if (!m || !m.rawOb || !m.obsTime || Math.abs(+when - now) > 2 * 36e5 || now - m.obsTime * 1000 > METAR_VIEUX) return null;
    const j = (t) => new Date(t).toISOString().replace(/^.{8}(\d\d)T(\d\d).*$/, '$1$2'), rawTAF = m.rawOb.replace(/^(METAR|SPECI)\s+/, '').split(/\s(?:NOSIG|RMK)\b/)[0].replace(/\b(\d{4})NDV\b/g, '$1').replace(/\b(?:FM|TL|AT)\d{4}\b/g, '').replace(/\b(?:TEMPO|BECMG)\b/g, `TEMPO ${j(+when - 36e5)}/${j(+when + 72e5)}`), r = tafAt({ rawTAF, validTimeFrom: +when / 1000, validTimeTo: +when / 1000 }, new Date(+when));
    return { stop: r.stop, bad: r.bad.map((x) => x.replace(/^prévision de base : /, '')) };
  }
  console.assert((() => { const t = Date.UTC(2027, 0, 5, 12), f = (s, h = 1, age = 20) => { const r = metarAt({ rawOb: `METAR LFBP 051140Z AUTO 24005KT ${s} 08/08 Q1015`, obsTime: t / 1000 - age * 60 }, new Date(t + h * 36e5), t); return !r ? 'x' : (r.stop ? 2 : r.bad.length ? 1 : 0) + r.bad.join(); };
    return f('0200 R31/0350 FG VV///') === '2visibilité 200 m, FG ciel invisible' && f('0100NDV // ///') .startsWith('2visibilité 100 m') && f('3000 BR OVC012') === '1visibilité 3000 m, plafond 1200 ft' && f('9999 OVC005') === '2plafond 500 ft' && f('CAVOK') === '0' && f('9999 FEW030 15/10 Q1015 NOSIG') === '0' && f('9999 FEW030 15/10 Q1015 TEMPO 0300 FG')[0] === '2' && f('0300 FG VV001 04/04 Q1015 BECMG TL1230 9999 NSW')[0] === '2' && f('0200 FG', 3) === 'x' && f('0200 FG', 1, 100) === 'x' && f('9999 VCTS SCT040CB')[0] === '1'; })(), 'metarAt : même règle que le TAF');
  console.assert((() => { const h = (x) => Date.UTC(2026, 10, 12, x), f = (s, x = 15) => { const r = tafAt({ rawTAF: `TAF LFBO 121100Z 1212/1312 ${s}`, validTimeFrom: h(12) / 1000, validTimeTo: h(36) / 1000 }, new Date(h(x))); return r.stop ? 2 : r.bad.length ? 1 : 0; };
    return f('24020G40KT 1500 +TSRA BKN004CB') === 2 && f('00000KT 0300 FG VV001') === 2 && f('9999 SCT030 TEMPO 1214/1216 TSRA') === 2 && f('9999 SCT030 PROB30 TEMPO 1214/1216 TSRA') === 1 && f('4000 BR BKN012') === 1 && f('9999 VCTS SCT030') === 1 && f('9999 BKN020') === 0
      && f('1500 BR BKN006') === 1 && f('1400 BR BKN006') === 2 && f('1500 BR BKN005') === 2 && f('0300 FG VV001 BECMG 1213/1214 9999 NSW SCT030') === 0 && f('0300 FG VV001 BECMG 1213/1215 9999 NSW SCT030') === 2 && f('0300 FG VV001 BECMG 1213/1214 25010KT') === 2 && f('9999 BKN020 BECMG 1213/1214 0800 FG') === 2
      && f('9999 TSRA BKN030CB BECMG 1213/1214 9999 SCT040') === 2 && f('9999 -FZRA BKN030 BECMG 1213/1214 9999 SCT040') === 2 && f('0300 FG VV001 BECMG 1213/1214 9999 SCT030') === 0 && ['SHGR', 'SHSN', 'BCFG', 'VV///', 'RASN'].every((x) => f(`9999 ${x}`) === 1) && f('9999 -SHRA BKN020') === 0; })(), 'tafAt : rouge, orange ou rien');

  // ---------- NOTAM de fermeture (terrain QFALC, piste QMRLC, ou texte « AD/RWY … CLSD / FERME »)
  const { isClosure, isSummer, autrePiste, atsHours, hoursCheck, outsideHours, adwxHourly, sigmetWhat: what, sigmetLvl: lvl } = window.AWW_outils;   // outils-vol.js, chargé juste avant : partagé avec la carte du nouveau graphisme

  // ---------- horaires ATS publiés (VAC, rubrique ATS) : fenêtre la plus large de la saison, ignorée si H24 ou introuvable
  // fuseau de l'appareil différent de Paris (tablette en UTC, téléphone à l'étranger) : toutes les « heures locales » saisies seraient décalées
  const parisOffset = (d) => { const m = /GMT([+-]\d+)(?::(\d+))?/.exec(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Paris', timeZoneName: 'shortOffset' }).format(d)) || []; return -((+m[1] || 0) * 60 + Math.sign(+m[1] || 1) * (+m[2] || 0)); };
  const tzMismatch = (d = new Date()) => d.getTimezoneOffset() !== parisOffset(d);
  console.assert(parisOffset(new Date(Date.UTC(2026, 0, 15))) === -60 && parisOffset(new Date(Date.UTC(2026, 6, 15))) === -120, 'parisOffset');
  const tzWarn = () => (tzMismatch() ? `L'appareil n'est pas à l'heure de Paris (fuseau UTC${-new Date().getTimezoneOffset() >= 0 ? '+' : ''}${-new Date().getTimezoneOffset() / 60}) : les heures « locales » saisies et affichées sont celles de l'appareil, pas celles de la France.` : '');
  // ---------- carburant à une heure donnée (rubrique « Carburant / Fuel » de la VAC) : automate, horaires par jour / saison, O/R
  const MON = { JAN: '01', FEB: '02', MAR: '03', APR: '04', MAY: '05', JUN: '06', JUL: '07', AUG: '08', SEP: '09', OCT: '10', NOV: '11', DEC: '12' };
  function fuelSection(v) { const m = /Carburants? \/ Fuel([\s\S]*?)(?:AVT :10|RFFS :11|$)/.exec((v && v.infos) || ''); return m ? m[1] : ''; }
  function fuelAt(v, when) {   // -> null (pas de rubrique) | { auto, open: true / false / null (inconnu), txt }
    const sec = fuelSection(v); if (!sec) return null;
    const auto = /automate|automatic|distributeur automatique|libre[- ]service|self[- ]service/i.test(sec), autoH24 = auto && /automate H24|H24/i.test(sec);
    const summer = isSummer(when);
    const blk = sec.split('\n').filter((l) => !/^(SUM|WIN)\b|Paiement|Payment|Lubrifiant|Lubricant|\b(TEL|FAX)\b/i.test(l.trim()))
      .map((l) => l.replace(/(\d\d) (JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|OCT|NOV|DEC) ?- ?(\d\d) (JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|OCT|NOV|DEC)/, (m, d1, m1, d2, m2) => `du ${d1}/${MON[m1]} au ${d2}/${MON[m2]}`)
        .replace(/\((?:ETE|SUM)[^)]*-1 ?HR\)/i, ''))
      .map((l) => { const e = l.search(/\b(ETE|SUM)\b/), h = l.search(/\b(HIV|WIN)\b/); if (e < 0 || h < 0) return l.replace(/^\s*(ETE|HIV)\b[^:]*:/, (m) => (/(ETE)/.test(m) === summer ? '' : '#')); return summer ? l.slice(e, h) : l.slice(h); })
      .filter((l) => !l.startsWith('#')).map((l) => l.replace(/^\s*(ETE|SUM|HIV|WIN)\b[^:]*:\s*/, '')).join('\n');
    const shift = /\((?:ETE|SUM)[^)]*-1 ?HR\)/i.test(sec);
    const r = /\d{4}\s*-\s*\d{4}|O\/R/.test(blk) ? hoursCheck(blk, shift, when) : undefined;
    const open = r === null ? true : r === undefined ? null : r.ppr ? null : false;
    const txt = r && !r.ppr && autoH24 ? `pompe avec personnel fermée (${r.win}), automate H24` : r === null ? 'pompe ouverte à cette heure' : r === undefined ? 'horaires de la pompe non précisés dans la VAC' : r.ppr ? `pompe ${r.win} (sur demande)` : `pompe fermée à cette heure (${r.win})`;
    return { auto, open: open === false && autoH24 ? true : open, txt: txt + (auto && !(r && !r.ppr && autoH24) ? ` · automate${autoH24 ? ' H24' : ''} (carte, voir VAC)` : '') };
  }
  console.assert((() => {
    const V = (sec) => ({ infos: `Carburant / Fuel ${sec}\nAVT :10 -` }), at = (iso) => new Date(iso);
    const bf = V(': Jet A1 : LUN-VEN / MON-FRI : 0700-1630, SAM-DIM-JF / SAT-SUN-HOL : O/R');
    const be = V(': 100 LL : automate H24 - JET A1 (CIV-MIL) :\nETE / SUM : 0700-1600, HIV / WIN : 0800-1600.\nTEL : 05 53 22 25 23');
    const ch = V(': UL AERO SUPER+, 100LL.\nNon porteurs de carte, contacter la TWR :\n15 APR - 15 SEP : 0830-1045, 1300-1700\n16 SEP - 14 APR : 0800-1045, 1315-1530.');
    return fuelAt(bf, at('2026-12-02T10:00Z')).open === true && fuelAt(bf, at('2026-12-02T17:00Z')).open === false && fuelAt(bf, at('2026-12-05T10:00Z')).open === null
      && fuelAt(be, at('2026-12-02T07:30Z')).open === true && /automate H24/.test(fuelAt(be, at('2026-12-02T07:30Z')).txt)
      && fuelAt(ch, at('2026-07-01T12:00Z')).open === false && fuelAt(ch, at('2026-07-01T13:30Z')).open === true && fuelAt(ch, at('2026-12-02T16:00Z')).open === false && fuelAt(ch, at('2026-12-02T15:00Z')).open === true
      && fuelAt({ infos: 'rien' }, at('2026-12-02T10:00Z')) === null;
  })(), 'fuelAt (LFBF, LFBE, LFCH)');

  // ---------- route au format plan de vol OACI (case 15) : coordonnées des points tournants
  const icaoCoord = ([la, lo]) => {
    const dm = (x) => { const a = Math.abs(x); let d = Math.floor(a), m = Math.round((a - d) * 60); if (m === 60) { d++; m = 0; } return [d, m]; };
    const [ld, lm] = dm(la), [od, om] = dm(lo);
    return `${pad(ld)}${pad(lm)}${la >= 0 ? 'N' : 'S'}${String(od).padStart(3, '0')}${pad(om)}${lo >= 0 ? 'E' : 'W'}`;
  };
  const icaoRoute = (b) => [`N${String(Math.round(b.f.tas)).padStart(4, '0')}VFR`, ...b.pts.slice(1, -1).map((p) => 'DCT ' + icaoCoord(p))].join(' ') + (b.pts.length > 2 ? '' : ' DCT');
  console.assert(icaoCoord([43.3833, -0.4167]) === '4323N00025W', 'icaoCoord');
  // « Envoyer vers mon appli » : format lu par chaque appli de vol (SDVFR Next : GPX, KML, PLN, FPL d'après sa fiche App Store ;
  // Mach7 n'annonce aucun import de fichier : on copie la liste des points à ressaisir)
  const APPS = [['sdvfr', 'SDVFR Next', 'gpx'], ['skydemon', 'SkyDemon', 'gpx'], ['mach7', 'Mach7 (route copiée)', 'text'], ['foreflight', 'ForeFlight', 'fpl'], ['garmin', 'Garmin Pilot', 'fpl'], ['autre', 'Autre appli (GPX)', 'gpx']];
  const appFormat = (k) => (APPS.find((a) => a[0] === k) || APPS[0])[2];
  const routeText = (b) => `${b.ids.join(' ')}\n${b.ids.map((id, i) => `${id} ${icaoCoord(b.pts[i])}`).join('\n')}`;
  console.assert(appFormat('sdvfr') === 'gpx' && appFormat('foreflight') === 'fpl' && appFormat('mach7') === 'text' && appFormat('inconnue') === 'gpx'
    && routeText({ ids: ['LFBP', 'LFBZ'], pts: [[43.3833, -0.4167], [43.4683, -1.5233]] }).startsWith('LFBP LFBZ\nLFBP 4323N00025W\nLFBZ 4328N'), 'appFormat / routeText');

  // plan de vol OACI pré-rempli (9) : cases à recopier dans SOFIA ; ce qui ne se déduit pas des données reste « à compléter »
  function fplFields(b) {
    const f = b.f, hm = (min) => `${String(Math.floor(min / 60)).padStart(2, '0')}${String(Math.round(min % 60)).padStart(2, '0')}`;
    const endu = Math.floor((b.loaded - TAXI_L) / f.ff * 60), pob = pobOf(f);
    const des = f.T.icao || null, z = new Date(b.depT), dof = z.toISOString().slice(2, 10).replace(/-/g, '');
    const lvl = `A${String(Math.round((b.legs[0].ft || f.ft) / 100)).padStart(3, '0')}`;
    const rte = icaoRoute(b).replace(/^N\d{4}VFR/, '').trim();
    return [
      ['7 Identification', f.ac.reg.replace(/-/g, '')], ['8 Règles / type de vol', 'V / G'],
      ['9 Nombre / type / turbulence', `1 / ${des || 'ZZZZ'} / L`], ['10 Équipement', 'à compléter selon l\'avion (ex. radio VHF, transpondeur : voir le carnet de route)'],
      ['13 Départ / heure (EOBT UTC)', `${f.dep} / ${hm(z.getUTCHours() * 60 + z.getUTCMinutes())}`],
      ['15 Vitesse / niveau / route', `N${String(Math.round(f.tas)).padStart(4, '0')} / ${lvl} / ${rte || 'DCT'}`],
      ['16 Destination / durée / dégagement', `${f.arr} / ${hm(b.totMin)}${f.alt ? ' / ' + f.alt : ''}`],
      ['18 Renseignements divers', [`DOF/${dof}`, des ? '' : `TYP/${f.T.label.replace(/[^A-Za-z0-9 /-]+/g, ' ').replace(/\s+/g, ' ').trim().toUpperCase()}`, 'RMK/VFR'].filter(Boolean).join(' ')],
      ['19 Autonomie / personnes', `E/${hm(endu)} · P/${pob}${f.m3 > 0 ? ' (passagers arrière estimés à 75 kg chacun : à corriger)' : ''}`],
      ['19 Équipement de survie, gilets, couleur', 'à compléter'], ['19 Pilote', f.pil || 'à compléter'],
    ];
  }
  console.assert((() => { const r = fplFields({ f: { ac: { reg: 'F-HAFF' }, T: { label: 'DR400 Rotax 912iS' }, dep: 'LFBP', arr: 'LFCH', alt: '', tas: 100, ff: 20, ft: 3500, m2: 0, m3: 0, pil: 'X' }, depT: new Date(Date.UTC(2026, 10, 26, 9, 5)), legs: [{ ft: 3500 }], loaded: 62, totMin: 65, pts: [[43, 0], [44, 0]] });
    return r[0][1] === 'FHAFF' && /1 \/ ZZZZ \/ L/.test(r[2][1]) && /LFBP \/ 0905/.test(r[4][1]) && /N0100 \/ A035/.test(r[5][1]) && /0105/.test(r[6][1]) && /E\/0300 · P\/1/.test(r[8][1]) && /TYP\/DR400 ROTAX 912IS/.test(r[7][1]); })(), 'fplFields');
  function fplHtml(b, sfx) {
    const F = fplFields(b);
    return `<details><summary><b>Plan de vol pré-rempli</b> (cases OACI à recopier dans SOFIA)</summary><table class="legs">${F.map((r) => `<tr><td style="text-align:left;white-space:nowrap">${esc(r[0])}</td><td style="text-align:left"><code>${esc(r[1])}</code></td></tr>`).join('')}</table>
      <p class="meta">Type d'avion : code OACI non saisi dans la fiche avion, d'où ZZZZ + TYP/ (accepté). Heure : décollage prévu, à ajuster en heure de départ du parking. Vérifier chaque case avant le dépôt.</p></details>`;
  }

  // carburant au départ de l'étape suivante : plein du réservoir principal (limité par la masse max) ou carburant restant
  function nextFuel({ rem, cap, aux, refuel, dry, mtow, density }) {
    if (!refuel) { const fuel = Math.round(Math.min(rem, cap)); return { fuel, aux: Math.round(rem - fuel), add: 0, limited: false }; }
    const byMass = Math.floor((mtow - dry) / density) - aux, fuel = Math.max(Math.round(Math.min(rem, cap)), Math.min(cap, byMass));
    return { fuel, aux, add: Math.max(0, Math.round(fuel + aux - rem)), limited: byMass < cap };
  }
  console.assert(nextFuel({ rem: 40, cap: 160, aux: 0, refuel: true, dry: 1000, mtow: 1150, density: 0.72 }).fuel === 160, 'nextFuel plein complet');
  console.assert((() => { const x = nextFuel({ rem: 40, cap: 160, aux: 0, refuel: true, dry: 1100, mtow: 1150, density: 0.72 }); return x.fuel === 69 && x.limited && x.add === 29; })(), 'nextFuel limité par la masse');   // (1150-1100)/0,72 = 69 L
  console.assert(nextFuel({ rem: 50, cap: 160, aux: 0, refuel: false, dry: 1000, mtow: 1150, density: 0.72 }).fuel === 50, 'nextFuel sans plein');

  // terrain de la zone le plus proche ayant un METAR (dégagement automatique des escales)
  function nearestMetarAd(id) {
    const a = A.aptByIcao[id]; if (!a) return null;
    const c = Object.keys(A.metars).filter((k) => k !== id && k.startsWith('LF') && A.aptByIcao[k]).map((k) => ({ k, d: distNm([a.la, a.lo], [A.aptByIcao[k].la, A.aptByIcao[k].lo]) })).filter((x) => x.d > 2).sort((x, y) => x.d - y.d)[0];
    return c ? c.k : null;
  }
  // ---------- carburant disponible à une escale (VAC) : true / false / null (inconnu)
  const fuelNorm = (x) => String(x).toUpperCase().replace(/[\s-]/g, '');
  function fuelAvail(es, T) {
    const want = (T.fuel.name.match(/100\s?LL|UL\s?91|SP\s?98|JET\s?A-?1/gi) || []).map(fuelNorm);
    if (!es) return null;
    if (es.none) return false;
    const have = (es.fuel || []).map(fuelNorm);
    if (!have.length || !want.length) return null;
    return want.some((w) => have.some((h) => h.includes(w)));
  }
  console.assert(fuelAvail({ fuel: ['100LL', 'Jet A1'] }, { fuel: { name: 'AVGAS 100LL (0,72)' } }) === true && fuelAvail({ fuel: ['Jet A1'] }, { fuel: { name: 'SP98 / UL91 (0,72)' } }) === false, 'fuelAvail');
  function polyRouteDist(poly, pts) {
    const q = poly.map(P);
    for (let i = 0; i < pts.length - 1; i++) {
      const a = P(pts[i]), b = P(pts[i + 1]);
      if (inPolyXY(a[0], a[1], q)) return 0;
      for (let k = 0; k < q.length - 1; k++) if (properX(a, b, q[k], q[k + 1])) return 0;
    }
    const e = P(pts[pts.length - 1]); if (inPolyXY(e[0], e[1], q)) return 0;
    let m = Infinity;
    for (const v of poly) m = Math.min(m, routeDist(v, pts).d);
    for (const p of pts) { const [x, y] = P(p); for (let k = 0; k < q.length - 1; k++) m = Math.min(m, segDistXY(x, y, q[k][0], q[k][1], q[k + 1][0], q[k + 1][1]).d); }
    return m;
  }
  function hull(points) {   // enveloppe convexe (monotone chain) en coordonnées projetées
    const p = points.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    if (p.length < 3) return p;
    const lo = [], up = [];
    for (const q of p) { while (lo.length >= 2 && cross(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop(); lo.push(q); }
    for (let i = p.length - 1; i >= 0; i--) { const q = p[i]; while (up.length >= 2 && cross(up[up.length - 2], up[up.length - 1], q) <= 0) up.pop(); up.push(q); }
    up.pop(); lo.pop(); return lo.concat(up);
  }

  // ================================================================== soleil
  const sunTimes = A.sunTimes;   // défini dans extras.js (carte jour / nuit au démarrage)

  // ================================================================== données
  
  async function loadAip() {
    if (A.loadNotamFull) await A.loadNotamFull().catch((e) => console.warn('NOTAM complets', e));   // en route : absents du fichier léger d'ouverture
    if (A.loadEscaleFull) await A.loadEscaleFull().catch((e) => console.warn('escale', e));   // ouverture de la carte : index seulement
    // échec réseau : liste vide marquée « failed » (alerte dans le dossier), nouvel essai à la préparation suivante
    if (!ETAT.ZONES || ETAT.ZONES.failed) ETAT.ZONES = await A.getLive('zones.json').catch(() => ({ data: [], failed: true }));
    if (!ETAT.VAC) ETAT.VAC = await A.getLive('vac.json').catch(() => ({ data: {} }));
    if (!ETAT.ASP || ETAT.ASP.failed) ETAT.ASP = await A.getLive('airspaces.json').catch(() => ({ data: [], failed: true }));
    if (!ETAT.SPECIAL) ETAT.SPECIAL = await A.getLive('special.json').catch(() => ({ act: [], zsm: [] }));
    if (!ETAT.LANDM) ETAT.LANDM = await A.getJSON('data/landmarks.json', 'default').catch(() => ({ towns: [], mw: {}, rv: {}, lk: [] }));
    if (!ETAT.PARCS || ETAT.PARCS.failed) ETAT.PARCS = await A.getJSON('data/parcs.json', 'default').catch(() => ({ data: [], failed: true }));
    for (const [id, x] of Object.entries(PV.ALTIPORTS)) if (ETAT.VAC.data[id] && ETAT.VAC.data[id].alt == null) ETAT.VAC.data[id].alt = x.ft;   // altitude absente du texte de leur VAC
    if (!ETAT.FIRES) ETAT.FIRES = await A.getLive('fires.json').catch(() => ({ data: [] }));
    if (!ETAT.ADWX) ETAT.ADWX = await A.getLive('adwx.json').catch(() => ({ data: {} }));
    ETAT.SIGMET = await A.getLive('sigmet.json').catch(() => null);   // relu à chaque calcul : valables quelques heures
    await loadVfr();
  }
  // ---- Points de report VFR (export XML SIA) : "BP-N" = point N de LFBP
  let VFR = null;
  async function loadVfr() {
    if (!VFR) VFR = await A.getLive('vfr_points.json').catch(() => fetch('data/vfr_points.json').then((r) => r.json())).catch(() => ({ data: {} }));
    return VFR;
  }
  function vfrOf(icao) { return (VFR && VFR.data && VFR.data[icao]) || []; }
  function resolvePt(id) {
    if (CUSTOM[id]) return { ...CUSTOM[id], id, kind: 'pt' };
    const c = id.match(/^(-?\d{1,2}\.\d+)\/(-?\d{1,3}\.\d+)$/);
    if (c) {
      const lab = Object.keys(CUSTOM).find((k) => CUSTOM[k].token === id) || `PT${++customN}`;   // même point -> même libellé (calculs simultanés, comparaison)
      CUSTOM[lab] = { la: +c[1], lo: +c[2], name: `Point libre ${(+c[1]).toFixed(3)} ${(+c[2]).toFixed(3)}`, token: id };
      return { ...CUSTOM[lab], id: lab, kind: 'pt' };
    }
    const a = A.aptByIcao[id];
    if (a) return { id, la: a.la, lo: a.lo, name: a.name, kind: 'ad', ad: id };
    const m = id.match(/^(?:LF)?([A-Z]{2})-([A-Z0-9]{1,5})$/);
    if (m) {
      const ad = 'LF' + m[1], p = vfrOf(ad).find((x) => x.id === m[2]);
      if (p) return { id: `${m[1]}-${p.id}`, la: p.la, lo: p.lo, name: `${p.id} (${p.desc})`, desc: p.desc, kind: 'vfr', ad };
    }
    return null;
  }
  function bestVfr(ad, other, isExit) {   // point qui rallonge le moins le trajet
    const pts = vfrOf(ad).filter((p) => !/HEL|hélicoptère|réservé/i.test(p.desc));
    if (!pts.length || !other) return null;
    const a = A.aptByIcao[ad];
    let best = null, bd = Infinity;
    for (const p of pts) {
      const d = distNm([a.la, a.lo], [p.la, p.lo]) + distNm([p.la, p.lo], other);
      if (d < bd) { bd = d; best = p; }
    }
    return best ? `${ad.slice(2)}-${best.id}` : null;
  }
  window.AWW_VFR = { loadVfr, vfrOf };
  // Open-Meteo : chaque point demandé compte comme un appel (limites par connexion : 600 / min, 5 000 / h, 10 000 / jour).
  // Réponses gardées 30 min sur l'appareil (recalcul, retour, PDF : aucun nouvel appel) ; limite minute : un seul nouvel essai après 6 s, puis secours pour tout le calcul (défaut 10 de l'audit : 160 s d'attente) ;
  // limite heure / jour : pas d'essai inutile, ancienne copie si elle existe, sinon message clair.
  const omCache = new Map(), OM_TTL = 30 * 60e3;
  const omLimit = (reason) => (/daily/i.test(reason || '') ? 'jour' : /hourly/i.test(reason || '') ? 'heure' : /minutely/i.test(reason || '') ? 'minute' : null);
  console.assert(omLimit('Daily API request limit exceeded. Please try again tomorrow.') === 'jour' && omLimit('Hourly API request limit exceeded') === 'heure' && omLimit('') === null, 'omLimit');
  const omSat = new Map();   // service saturé (429 sans limite horaire) → fin de sa pause ; un service saturé n'arrête pas les autres
  let omPause = 0, omPauseMsg = '';   // après un refus « limite heure / jour » : plus d'appel pendant 30 min (secours tout de suite)
  // réponses resservies depuis le cache pendant un calcul : la plus ancienne est affichée (« Données »), jamais en silence ;
  // omStale : servie après une erreur ou pendant une pause (son âge n'est plus borné à 30 min). Relief (elevation) : ne change pas, non compté
  let omOldest = 0, omStale = false;
  const omSeen = (url, j, t, stale) => { if (!/\/v1\/elevation/.test(url)) { if (!omOldest || t < omOldest) omOldest = t; if (stale) omStale = true; } return j; };
  async function omFetch(url) {
    const mem = omCache.get(url);
    if (mem && Date.now() - mem.t < OM_TTL) return omSeen(url, mem.j, mem.t, false);
    const store = window.caches ? await caches.open('aww-om').catch(() => null) : null;
    const hit = store ? await store.match(url).catch(() => null) : null;
    const hitT = hit ? +(hit.headers.get('x-aww-t') || 0) : 0;
    if (hit && Date.now() - hitT < OM_TTL) { const j = await hit.json(); omCache.set(url, { j, t: hitT }); return omSeen(url, j, hitT, false); }
    const serv = url.split('?')[0], sat = Date.now() < (omSat.get(serv) || 0);
    if (sat || Date.now() < omPause) { if (hit) { const j = await hit.json(); omCache.set(url, { j, t: hitT }); return omSeen(url, j, hitT, true); } throw new Error(sat ? 'serveur météo saturé, réessayer dans une minute' : omPauseMsg); }
    let r, lim = null;
    for (const wait of [0, 6000]) {
      if (wait) { const p = document.getElementById('pf-prog'); if (p && !/patiente/.test(p.textContent)) p.textContent += ' (serveur météo saturé, patiente…)'; await new Promise((ok) => setTimeout(ok, wait)); }
      r = await fetch(url);
      const oc = document.getElementById('pf-omcount'); if (oc) oc.textContent = window.AWW_LOG.omText();
      if (r.status !== 429) break;
      lim = omLimit((await r.clone().json().catch(() => ({}))).reason);
      if (lim === 'jour' || lim === 'heure') break;
    }
    if (!r.ok) {
      if (lim === 'jour' || lim === 'heure') { omPause = Date.now() + 30 * 60e3; omPauseMsg = `limite ${lim === 'jour' ? 'quotidienne' : 'horaire'} du service météo (Open-Meteo) atteinte pour cette connexion`; }
      else if (r.status === 429) omSat.set(serv, Date.now() + 60e3);
      if (hit) { console.warn('Open-Meteo', r.status, ': copie locale du', new Date(hitT).toLocaleTimeString('fr-FR')); const j = await hit.json(); omCache.set(url, { j, t: hitT }); return omSeen(url, j, hitT, true); }
      throw new Error(lim === 'jour' ? 'limite quotidienne du service météo (Open-Meteo) atteinte pour cette connexion : réessayer demain, ou depuis une autre connexion (4G du téléphone)'
        : lim === 'heure' ? 'limite horaire du service météo (Open-Meteo) atteinte pour cette connexion : réessayer dans une heure, ou depuis une autre connexion'
        : r.status === 429 ? 'serveur météo saturé, réessayer dans une minute' : 'open-meteo ' + r.status);
    }
    const j = await r.json(), now = Date.now();
    if (omCache.size > 40) omCache.clear();
    omCache.set(url, { j, t: now });
    if (store) store.put(url, new Response(JSON.stringify(j), { headers: { 'content-type': 'application/json', 'x-aww-t': String(now) } }))
      .then(() => store.keys()).then((k) => k.length > 200 && Promise.all(k.slice(0, k.length - 200).map((x) => store.delete(x)))).catch(() => {});
    return omSeen(url, j, now, false);
  }
  // série du terrain si elle couvre toutes les heures demandées (sinon null : Open-Meteo)
  const adH = (id, ...ts) => { const h = adwxHourly(ETAT.ADWX, id); return h && ts.every((t) => h.time.includes(roundHour(new Date(t)))) ? h : null; };
  // ---------- météo de secours quand Open-Meteo refuse cette connexion (limite atteinte, panne) : prévision des terrains publiée
  // par la collecte GitHub (adwx.json, autre connexion), terrain le plus proche du point ; vent en altitude approché par niveaux standard
  let omFallback = null;   // heure de la prévision de secours utilisée pendant le dernier calcul (affichée dans les alertes)
  const adNear = (p, t, max = 25) => {
    let best = null, bd = max;
    for (const a of A.APTS) { if (!ETAT.ADWX || !ETAT.ADWX.data || !ETAT.ADWX.data[a.icao]) continue; const d = distNm(p, [+a.la, +a.lo]); if (d < bd) { const h = adH(a.icao, t); if (h) { bd = d; best = { a, h, k: h.time.indexOf(roundHour(new Date(t))), elevFt: +a.elev || 0 }; } } }
    if (best) omFallback = ETAT.ADWX.generated || '?';
    return best;
  };
  // vent (kt) à ft d'après les niveaux publiés : 180 m sol, 925 / 850 / 700 hPa en atmosphère standard (2500 / 4800 / 9900 ft)
  function adwxWindAt(h, k, elevFt, ft) {
    const lv = [[elevFt + 590, 'wind_speed_180m', 'wind_direction_180m'], [2500, 'wind_speed_925hPa', 'wind_direction_925hPa'], [4800, 'wind_speed_850hPa', 'wind_direction_850hPa'], [9900, 'wind_speed_700hPa', 'wind_direction_700hPa']]
      .filter(([z, s, d]) => h[s] && h[s][k] != null && h[d][k] != null && z >= elevFt + 590).map(([z, s, d]) => ({ z, s: h[s][k], dir: h[d][k] }));
    if (!lv.length) return null;
    let a = lv[0], b = lv[lv.length - 1];
    for (let i = 0; i < lv.length - 1; i++) if (lv[i].z <= ft && lv[i + 1].z >= ft) { a = lv[i]; b = lv[i + 1]; break; }
    const q = b.z === a.z ? 0 : Math.max(0, Math.min(1, (ft - a.z) / (b.z - a.z)));
    const uv = (v) => [-v.s * Math.sin(rad(v.dir)), -v.s * Math.cos(rad(v.dir))];
    const [ua, va] = uv(a), [ub, vb] = uv(b), u = ua + (ub - ua) * q, v = va + (vb - va) * q;
    return { dir: (deg(Math.atan2(-u, -v)) + 360) % 360, spd: Math.hypot(u, v) };
  }
  console.assert((() => { const h = { wind_speed_180m: [10], wind_direction_180m: [270], wind_speed_925hPa: [20], wind_direction_925hPa: [270], wind_speed_850hPa: [30], wind_direction_850hPa: [290] };
    const w1 = adwxWindAt(h, 0, 0, 2500), w2 = adwxWindAt(h, 0, 0, 3650), w3 = adwxWindAt(h, 0, 0, 20000), w0 = adwxWindAt({ wind_speed_180m: [8], wind_direction_180m: [90] }, 0, 0, 4000);
    return Math.round(w1.spd) === 20 && Math.round(w1.dir) === 270 && w2.spd > 24 && w2.spd < 26 && w2.dir > 275 && w2.dir < 285 && Math.round(w3.spd) === 30 && Math.round(w0.dir) === 90 && w0.spd === 8; })(), 'adwxWindAt');
  function adwxWinds(points, ft, times) {
    return points.map((p, i) => {
      const n = adNear(p, times[i], 40), w = n && adwxWindAt(n.h, n.k, n.elevFt, ft);
      if (!w) return { dir: 0, spd: null, at: times[i] };
      const T2 = n.h.temperature_2m[n.k];   // température : -2 °C par 1000 ft ; isotherme 0 °C estimée de même
      return { ...w, t: T2 == null ? null : T2 - 1.98 * (ft - n.elevFt) / 1000, iso: T2 == null ? null : Math.max(0, (n.elevFt + Math.max(0, T2) / 1.98 * 1000) / 3.281), lv: 'secours', at: times[i] };
    });
  }
  // ---------- 2e secours, indépendant d'Open-Meteo : MET Norway (api.met.no, gratuit, sans clé, autorise les pages web).
  // Au sol seulement (pas de visibilité ni de vent en altitude) ; utilisé si la prévision publiée ne couvre pas l'heure du vol.
  let metnoUsed = false;
  const metnoP = new Map();
  const metnoCode = (sym) => (/thunder/.test(sym) ? 95 : /fog/.test(sym) ? 45 : /heavysnow|heavysleet/.test(sym) ? 75 : /snow|sleet/.test(sym) ? 71 : /heavyrain/.test(sym) ? 65 : /lightrain/.test(sym) ? 61 : /rain/.test(sym) ? 63 : /cloudy/.test(sym) ? 3 : /partlycloudy|fair/.test(sym) ? 2 : sym ? 1 : null);
  console.assert(metnoCode('rainshowersandthunder_day') === 95 && metnoCode('fog') === 45 && metnoCode('lightrain') === 61 && metnoCode('cloudy') === 3 && metnoCode('clearsky_day') === 1, 'metnoCode');
  // réponse MET Norway -> séries horaires au format Open-Meteo (vent en kt)
  function metnoHourly(j) {
    const ts = ((j.properties || {}).timeseries || []).filter((x, i, a) => !i || Date.parse(x.time) - Date.parse(a[i - 1].time) === 36e5 || i === 0);
    const h = { time: [], temperature_2m: [], dew_point_2m: [], cloud_cover_low: [], visibility: [], precipitation: [], weather_code: [], wind_speed_10m: [], wind_direction_10m: [], wind_gusts_10m: [] };
    for (const x of ts) {
      const d = x.data.instant.details, n1 = x.data.next_1_hours || {}, kt = (v) => (v == null ? null : Math.round(v * 1.94384));
      h.time.push(x.time.slice(0, 13) + ':00'); h.temperature_2m.push(d.air_temperature ?? null); h.dew_point_2m.push(d.dew_point_temperature ?? null);
      h.cloud_cover_low.push(d.cloud_area_fraction_low ?? null); h.visibility.push(d.fog_area_fraction >= 50 ? 800 : null);
      h.precipitation.push((n1.details || {}).precipitation_amount ?? null); h.weather_code.push(metnoCode((n1.summary || {}).symbol_code || ''));
      h.wind_speed_10m.push(kt(d.wind_speed)); h.wind_direction_10m.push(d.wind_from_direction ?? null); h.wind_gusts_10m.push(kt(d.wind_speed_of_gust));
    }
    ['wind_speed_180m', 'wind_direction_180m', 'cape'].forEach((v) => { h[v] = h.time.map(() => null); });   // absents de MET Norway (lus par wxAt)
    return h;
  }
  console.assert((() => { const h = metnoHourly({ properties: { timeseries: [{ time: '2026-11-27T13:00:00Z', data: { instant: { details: { air_temperature: 12.7, dew_point_temperature: 5.2, cloud_area_fraction_low: 0, fog_area_fraction: 60, wind_from_direction: 300, wind_speed: 5 } }, next_1_hours: { summary: { symbol_code: 'fog' }, details: { precipitation_amount: 0 } } } }] } });
    return h.time[0] === '2026-11-27T13:00' && h.wind_speed_10m[0] === 10 && h.visibility[0] === 800 && h.weather_code[0] === 45 && h.wind_gusts_10m[0] === null && h.cape.length === 1; })(), 'metnoHourly');
  function metnoAt(p, t) {
    const k = `${p[0].toFixed(2)},${p[1].toFixed(2)}`;
    if (!metnoP.has(k)) metnoP.set(k, fetch(`https://api.met.no/weatherapi/locationforecast/2.0/complete?lat=${p[0].toFixed(2)}&lon=${p[1].toFixed(2)}`)
      .then((r) => { if (!r.ok) throw new Error('MET Norway ' + r.status); return r.json(); })
      .then((j) => ({ h: metnoHourly(j), elevFt: Math.round((((j.geometry || {}).coordinates || [])[2] || 0) * 3.281) }))
      .catch((e) => { metnoP.delete(k); console.warn(e); return null; }));
    return metnoP.get(k).then((x) => { if (!x) return null; const i = x.h.time.indexOf(roundHour(new Date(t))); if (i < 0) return null; metnoUsed = true; return { h: x.h, k: i, elevFt: x.elevFt, a: { icao: 'MET Norway' } }; });
  }
  const WLV = [1000, 975, 950, 925, 900, 850, 800, 700, 600];
  const roundHour = (d) => new Date(Math.round(d.getTime() / 36e5) * 36e5).toISOString().slice(0, 13) + ':00';
  // jours à demander au service météo pour lire ces heures rondes : 23:40Z se lit à 00:00 le lendemain
  const wxDays = (ts) => [...new Set(ts.map((t) => roundHour(t).slice(0, 10)))].sort();
  console.assert(wxDays([new Date('2026-12-31T23:40Z'), new Date('2026-12-31T23:20Z')]).join() === '2026-12-31,2027-01-01', 'wxDays');
  // Vent à l'altitude exacte (interpolé entre les niveaux de pression encadrants, via leur géopotentiel)
  // et à l'heure de passage de chaque point.
  async function windsAloft(points, ft, times) {
    const days = wxDays(times);
    const vars = WLV.flatMap((l) => [`wind_speed_${l}hPa`, `wind_direction_${l}hPa`, `temperature_${l}hPa`, `geopotential_height_${l}hPa`]);
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${points.map((p) => p[0].toFixed(3)).join(',')}`
      + `&longitude=${points.map((p) => p[1].toFixed(3)).join(',')}`
      + `&hourly=${vars.join(',')},freezing_level_height&wind_speed_unit=kn&timezone=UTC&start_date=${days[0]}&end_date=${days[days.length - 1]}`;
    let d;
    try { d = await omFetch(url); } catch (e) {
      const w = adwxWinds(points, ft, times);
      if (w.some((x) => x.spd != null)) return w.map((x) => (x.spd == null ? { ...x, spd: 0 } : x));
      throw e;
    }
    if (!Array.isArray(d)) d = [d];
    return d.map((x, i) => {
      const h = x.hourly, idx = Math.max(0, h.time.indexOf(roundHour(times[i])));
      const lv = WLV.map((l) => ({ l, z: h[`geopotential_height_${l}hPa`][idx] * 3.281, s: h[`wind_speed_${l}hPa`][idx], dir: h[`wind_direction_${l}hPa`][idx], t: h[`temperature_${l}hPa`][idx] }))
        .filter((v) => v.z != null && !isNaN(v.z) && v.s != null).sort((a, b) => a.z - b.z);
      let a = lv[0], b = lv[lv.length - 1];
      for (let k = 0; k < lv.length - 1; k++) if (lv[k].z <= ft && lv[k + 1].z >= ft) { a = lv[k]; b = lv[k + 1]; break; }
      const k = b.z === a.z ? 0 : Math.max(0, Math.min(1, (ft - a.z) / (b.z - a.z)));
      const uv = (v) => [-v.s * Math.sin(rad(v.dir)), -v.s * Math.cos(rad(v.dir))];
      const [ua, va] = uv(a), [ub, vb] = uv(b), u = ua + (ub - ua) * k, v = va + (vb - va) * k;
      return { dir: (deg(Math.atan2(-u, -v)) + 360) % 360, spd: Math.hypot(u, v), t: a.t + (b.t - a.t) * k, iso: h.freezing_level_height[idx], lv: `${a.l}/${b.l}`, at: times[i] };
    });
  }
  // température et vent à 10 m prévus, un point par terrain à son heure
  async function surfaceForecast(list) {
    const H = list.map(([id, t]) => adH(id, t));
    if (H.every(Boolean)) return list.map(([, t], i) => { const h = H[i], k = h.time.indexOf(roundHour(t)); return { temp: h.temperature_2m[k], wdir: h.wind_direction_10m[k], wspd: h.wind_speed_10m[k], gust: h.wind_gusts_10m[k] }; });
    const ap = list.map(([id]) => A.aptByIcao[id]), days = wxDays(list.map(([, t]) => t));
    let d = await omFetch(`https://api.open-meteo.com/v1/forecast?latitude=${ap.map((a) => (+a.la).toFixed(3)).join(',')}&longitude=${ap.map((a) => (+a.lo).toFixed(3)).join(',')}`
      + `&hourly=temperature_2m,wind_speed_10m,wind_direction_10m,wind_gusts_10m&wind_speed_unit=kn&timezone=UTC&start_date=${days[0]}&end_date=${days[days.length - 1]}`);
    if (!Array.isArray(d)) d = [d];
    return list.map(([, t], i) => { const h = d[i].hourly, k = h.time.indexOf(roundHour(t)); return k < 0 ? null : { temp: h.temperature_2m[k], wdir: h.wind_direction_10m[k], wspd: h.wind_speed_10m[k], gust: h.wind_gusts_10m[k] }; });
  }
  // Relief (m) : tuiles d'altitude publiques « Terrarium » (AWS Open Data, sans quota, ~75 m par pixel au zoom 11) ;
  // Open-Meteo en secours (chaque point y compte comme un appel : 2/3 du quota d'une préparation y passaient)
  const ELEV_Z = 11, elevTiles = new Map();
  const terrarium = (r, g, b) => r * 256 + g + b / 256 - 32768;
  console.assert(terrarium(128, 0, 0) === 0 && Math.round(terrarium(128, 188, 0)) === 188, 'terrarium');
  function elevTile(x, y) {
    const k = `${x}/${y}`;
    if (!elevTiles.has(k)) elevTiles.set(k, fetch(`https://elevation-tiles-prod.s3.amazonaws.com/terrarium/${ELEV_Z}/${x}/${y}.png`).then((r) => { if (!r.ok) throw new Error('tuile ' + r.status); return r.blob(); })
      .then((b) => createImageBitmap(b)).then((im) => { const c = document.createElement('canvas'); c.width = im.width; c.height = im.height; const x2 = c.getContext('2d', { willReadFrequently: true }); x2.drawImage(im, 0, 0); return x2.getImageData(0, 0, im.width, im.height); })
      .catch((e) => { elevTiles.delete(k); throw e; }));
    if (elevTiles.size > 300) elevTiles.delete(elevTiles.keys().next().value);
    return elevTiles.get(k);
  }
  // plus haut des pixels à moins de r pixels de chaque point (r = 1 : ~225 m de côté ; r = 3 : ~525 m)
  async function tuilesAlt(points, r = 1) {
      const n = 2 ** ELEV_Z;
      const px = points.map(([la, lo]) => { const x = (lo + 180) / 360 * n, s2 = Math.log(Math.tan(Math.PI / 4 + rad(la) / 2)), y = (1 - s2 / Math.PI) / 2 * n; return [Math.floor(x), Math.floor(y), Math.min(255, Math.floor((x % 1) * 256)), Math.min(255, Math.floor((y % 1) * 256))]; });
      const tiles = await Promise.all(px.map(([x, y]) => elevTile(x, y)));
      // le plus haut autour du point : les sommets pointus ne sont pas sous-estimés (marge de sécurité)
      return px.map(([, , i, j], k) => { const { data: d, width: w, height: h } = tiles[k]; let m = -1e9;
        for (let dj = -r; dj <= r; dj++) for (let di = -r; di <= r; di++) { const x = Math.min(w - 1, Math.max(0, i + di)), y = Math.min(h - 1, Math.max(0, j + dj)), o = (y * w + x) * 4; m = Math.max(m, terrarium(d[o], d[o + 1], d[o + 2])); }
        return Math.max(0, m); });
  }
  async function elevations(points) {
    try { return await tuilesAlt(points); } catch (e) {
      console.warn('tuiles d\'altitude indisponibles, Open-Meteo en secours', e);
      const out = [];
      for (let i = 0; i < points.length; i += 100) {
        const ch = points.slice(i, i + 100);
        const j = await omFetch(`https://api.open-meteo.com/v1/elevation?latitude=${ch.map((p) => p[0].toFixed(4)).join(',')}&longitude=${ch.map((p) => p[1].toFixed(4)).join(',')}`);
        out.push(...j.elevation);
      }
      return out;
    }
  }
  window.AWW_elevations = elevations;
  /* relief de la route : plus haut point du couloir de ± 5 NM de chaque branche, et 5 NM autour de ses deux bouts, tous les 0,2 NM (370 m) avec 390 m au moins lus autour de chaque point ;
     profil sous la route tous les 1 NM, chaque point gardant le plus haut des 0,5 NM autour de lui. lit : points → altitudes (m) */
  async function reliefFin(pts, lit = tuilesAlt) {
    const S = [], C = [], F = []; let acc = 0;
    for (let i = 0; i < pts.length - 1; i++) {
      const dst = distNm(pts[i], pts[i + 1]), tc = bearing(pts[i], pts[i + 1]), n = Math.max(2, Math.ceil(dst / .2)), N = Math.max(2, Math.ceil(dst));
      for (let k = 0; k <= n; k++) { const c = destPt(pts[i], tc, dst * k / n); for (let q = -25; q <= 25; q++) { S.push(q ? destPt(c, tc + 90, q / 5) : c); F.push(i); } C.push({ i, x: dst * k / n, j: S.length - 26 }); }
      for (let k = 1; k <= 25; k++) for (let q = -25; q <= 25; q++) if (k * k + q * q <= 625) { S.push(destPt(destPt(pts[i], tc + 180, k / 5), tc + 90, q / 5), destPt(destPt(pts[i + 1], tc, k / 5), tc + 90, q / 5)); F.push(i, i); }   // demi-cercles des deux bouts
      for (let k = 0; k <= N; k++) C.push({ i, bac: true, x: dst * k / N, demi: dst / N / 2 + .001, along: acc + dst * k / N, p: destPt(pts[i], tc, dst * k / N) });
      acc += dst;
    }
    const el = await lit(S, 3), max = pts.slice(1).map(() => 0); el.forEach((m, j) => { max[F[j]] = Math.max(max[F[j]], m * 3.281); });
    const profile = C.filter((c) => c.bac).map((c) => ({ along: c.along, p: c.p, ft: Math.round(Math.max(0, ...C.filter((q) => !q.bac && q.i === c.i && Math.abs(q.x - c.x) <= c.demi).map((q) => el[q.j])) * 3.281) }));
    return { max, profile };
  }
  // un pic de 500 m de large entre deux anciens points (à 1,4 NM du départ, 3,7 NM à droite) est vu ; sous la route, son altitude n'entre pas dans le profil
  reliefFin([[43, 0], [43.1, 0]], async (P) => P.map((p) => (distNm(p, destPt([43, 3.7 / 60 / Math.cos(rad(43))], 0, 1.4)) < .2 ? 2000 : distNm(p, [43.05, 0]) < .2 ? 1000 : 100)))
    .then((r) => console.assert(Math.round(r.max[0]) === 6562 && Math.max(...r.profile.map((p) => p.ft)) === 3281 && r.profile[0].ft === 328 && r.profile.length === 8, 'reliefFin', r.max, r.profile.map((p) => p.ft)));
  reliefFin([[43, 0], [43.1, 0]], async (P) => P.map((p) => (distNm(p, destPt([43.1, 0], 30, 4)) < .2 ? 2000 : 100))).then((r) => console.assert(Math.round(r.max[0]) === 6562, 'reliefFin : au-delà du bout de la branche'));
  const parseAlt = A.altFt;   // -> ft ; ASFC / AGL : valeur brute, le sol est ajouté par l'appelant
  console.assert(parseAlt('3300ft ASFC') === 3300 && parseAlt('( LFRJ ARP ) 500ft ASFC') === 500 && parseAlt('SFC') === 0 && parseAlt('FL 65') === 6500 && parseAlt('UNL') === 99999, 'parseAlt ASFC');
  const isAgl = (s) => /ASFC|AGL|SFC\b(?! *-)/i.test(s || '') && !/^SFC$|^GND$/i.test((s || '').trim());

  // RTBA : NOTAM "ZONES AIRFORCE RTBA ACT ZONE R57 BRETAGNE 0900-1100:ACTIVE ..."
  function rtbaActivations(notams) {
    const out = [];
    for (const n of notams) {
      const t = (n.e || '') + ' ' + (n.efr || '');
      if (!/RTBA/.test(t)) continue;
      const re = /ZONE\s+(R\s?\d+\s?[A-Z]?\d?)\s+([A-Z' .-]+?)\s+((?:\d{4}-\d{4}:ACTIVE\s*)+)/g;
      let m;
      while ((m = re.exec(t))) out.push({ zone: m[1].replace(/\s/g, ''), name: m[2].trim(), slots: m[3].match(/\d{4}-\d{4}/g), from: n.from, to: n.to });
    }
    return out;
  }  console.assert((() => { const r = rtbaActivations([{ e: 'ZONES AIRFORCE RTBA ACT ZONE R45A PYRENEES 0900-1100:ACTIVE 1300-1500:ACTIVE ZONE R 46 E CORBIERES 0800-0930:ACTIVE' }]);
    return r.length === 2 && r[0].zone === 'R45A' && r[0].slots.join() === '0900-1100,1300-1500' && r[1].zone === 'R46E' && r[1].slots.join() === '0800-0930'; })(), 'rtbaActivations');

  // heure d'été de l'Union européenne : du dernier dimanche de mars au dernier dimanche d'octobre, à 01:00 UTC
  function euSummer(ms) {
    const y = new Date(ms).getUTCFullYear(), last = (m) => { const d = new Date(Date.UTC(y, m + 1, 0, 1)); d.setUTCDate(d.getUTCDate() - d.getUTCDay()); return d.getTime(); };
    return ms >= last(2) && ms < last(9);
  }
  const shiftHhmm = (x, min) => { const t = (+x.slice(0, 2) * 60 + +x.slice(2, 4) + min + 1440) % 1440; return String(Math.floor(t / 60)).padStart(2, '0') + String(t % 60).padStart(2, '0'); };
  console.assert(euSummer(Date.UTC(2027, 6, 1)) && !euSummer(Date.UTC(2027, 0, 15)) && !euSummer(Date.UTC(2027, 2, 28, 0, 59)) && euSummer(Date.UTC(2027, 2, 28, 1)) && !euSummer(Date.UTC(2027, 9, 31, 1))
    && shiftHhmm('0800', -60) === '0700' && shiftHhmm('0030', -60) === '2330', 'heure d\'été européenne');
  // ZRT d'un SUP AIP : un de ses créneaux, rattaché à un jour de validité (veille et lendemain compris), touche-t-il [t0, t1] ?
  function supTouche(hours, from, to, t0, t1) {
    for (let j = Math.floor(t0 / 864e5) * 864e5 - 864e5; j <= t1; j += 864e5) { const d = new Date(j).toISOString().slice(0, 10); if ((!from || from <= d) && (!to || to >= d) && hours.some((h) => slotOverlap(h.join('-'), j, t0, t1))) return true; }
    return false;
  }
  console.assert((() => { const t = (x) => Date.parse(`2026-11-${x}Z`), n = [['2200', '0300']], f = (a, b, de, au) => supTouche(n, de, au, t(a), t(b));
    return f('11T00:00', '11T02:00', '2026-11-01', '2026-11-30') && f('11T00:00', '11T02:00', null, '2026-11-10') && !f('11T00:00', '11T02:00', '2026-11-11', null) && f('10T22:30', '11T00:30', '2026-11-10', null) && !f('11T04:00', '11T06:00', null, null) && f('10T21:00', '11T00:10', null, null); })(), 'supTouche : créneau qui passe minuit');
  function slotOverlap(slot, dayStartMs, t0, t1) {
    const s = +slot.slice(0, 2) * 60 + +slot.slice(2, 4), e = +slot.slice(5, 7) * 60 + +slot.slice(7, 9);
    const a = dayStartMs + s * 6e4, b = dayStartMs + (e <= s ? e + 1440 : e) * 6e4;
    return a < t1 && b > t0;
  }

  // ---------- activité d'une zone R / D à l'heure du vol, d'après sa remarque AIP et les NOTAM
  // 'active' (H24, horaire publié couvrant le vol ou NOTAM d'activation), 'inactive' (horaire publié hors du vol), 'activable' (sur NOTAM / AUP, inconnu). pendant : faux si l'horaire ne touche que la demi-heure d'avant ou d'après le vol ; lire : horaires fermes que le site n'a pas su lire
  const DAYS = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];
  // horaires publiés en tête d'une remarque AIP : { L: [{ J jours, a, b minutes }], ete, ferme, txt } ; null : texte qui ne se lit pas en entier (dates, saisons, SR / SS, exceptions), jamais deviné
  function horairesZone(r) {
    const s0 = r.toUpperCase(), D = '(?:(?:PUBLIC\\s+)?HOL|MON|TUE|WED|THU|FRI|SAT|SUN)', d = s0.search(new RegExp(`\\b${D.replace('(?:PUBLIC\\s+)?HOL|', '')}\\b|\\d{4}\\s*-\\s*\\d{4}`));
    if (d < 0 || /\d|\b(SUM|WIN|ETE)\b/.test(s0.slice(0, d))) return null;
    const rang = (x) => DAYS.indexOf(x), ferme = /^(ACTIVITY|ACTIVATION|ACTIVE)?[\s:.,-]*$/.test(s0.slice(0, d)), L = [], sauf = []; let s = s0.slice(d), J = null, ete = false, m;
    const lit = (re) => ((m = re.exec(s)) ? ((s = s.slice(m[0].length)), true) : false);
    for (;;) {
      if (lit(/^[\s:.,;/-]+|^AND\b/)) continue;
      if (lit(new RegExp(`^\\(?EXC(?:EPT)?\\s+(${D}(?:\\s*(?:,|AND)\\s*${D})*)\\)?`))) { sauf.push(...(m[1].match(/[A-Z]{3}/g) || []).map(rang)); continue; }
      if (lit(new RegExp(`^${D}(?:\\s*(?:-|TO|,|AND)?\\s*${D})*`))) {
        const T = m[0].replace(/PUBLIC\s+/g, '').match(/HOL|MON|TUE|WED|THU|FRI|SAT|SUN|-|TO/g); J = new Set();
        T.forEach((x, i) => { if (/^(-|TO)$/.test(x)) { const b = rang(T[i + 1]); for (let q = rang(T[i - 1]), n = 0; n < 8 && b >= 0 && q >= 0; n++, q = (q + 1) % 7) { J.add(q); if (q === b) break; } } else if (x !== 'HOL') J.add(rang(x)); }); continue;
      }
      if (lit(/^(\d\d)(\d\d)\s*-\s*(\d\d)(\d\d)(?!\d)/)) { const a = +m[1] * 60 + +m[2], b = +m[3] * 60 + +m[4]; L.push({ J, a, b: b === 1439 ? 1440 : b <= a ? b + 1440 : b }); continue; }
      if (lit(/^\(?\s*(?:SUM|ETE)\s*:?\s*-\s*1\s*HR?\b\s*\)?/)) { ete = true; continue; }
      break;
    }
    if (!L.length || /\d{4}\s*-\s*\d{4}|\d{4}\s+TO\b/.test(s) || /^\W*(EXC|SAUF|FROM|DU\b|SS\b|SR\b|TO\b|WIN|SUM|\d)/.test(s)) return null;
    return { L: L.map((x) => ({ ...x, J: [0, 1, 2, 3, 4, 5, 6].filter((q) => (!x.J || x.J.has(q)) && !sauf.includes(q)) })), ete: ete || /\b(SUM|ETE)\s*:?\s*-\s*1\s*HR?\b/.test(s), ferme, txt: r.slice(0, r.length - s.length).replace(/[\s:.,;-]+$/, '').slice(0, 110) };
  }
  // un créneau publié touche-t-il [a, b] ? SUM -1HR : tout le créneau recule d'une heure pendant l'heure d'été
  function horaireTouche(h, a, b) {
    for (let j = Math.floor(a / 864e5) * 864e5 - 864e5; j <= b + 864e5; j += 864e5) for (const x of h.L) { const r = h.ete && isSummer(new Date(j + 432e5)) ? 60 : 0; if (x.J.includes(new Date(j).getUTCDay()) && j + (x.a - r) * 6e4 < b && j + (x.b - r) * 6e4 > a) return true; }
    return false;
  }
  // NOTAM qui active plusieurs parties d'une zone (« LF-R49 A1 A2 D ACT ») : { n, on } ; on faux : le numéro est cité sans liste claire ; null : rien, ou une liste claire sans cette partie
  function notamListe(z, t0, t1, notams) {
    const [, l, num, part] = /^([A-Z]+)\s*(\d+)\s*(.*)$/.exec(z.id) || []; if (!num || !part) return null;
    for (const n of notams) { if ((n.q || '')[0] !== 'R' || !(Date.parse(n.from) < t1) || Date.parse(n.to) < t0) continue;
      const m = new RegExp(`\\b${l}\\s?${num}((?:[\\s,/&+]*(?:AND\\s|ET\\s)?\\s*[A-Z]\\d?\\b)*)(\\s*(?:-|TO\\b|THRU\\b|A\\b))?(?!\\d)`).exec(n.e || ''); if (!m) continue;
      const L = m[1].match(/\b[A-Z]\d?\b/g) || []; if (L.includes(part)) return { n, on: true }; if (!L.length || m[2]) return { n, on: false }; }
    return null;
  }
  function zoneStatus(z, t0, t1, notams = []) {
    const r = (z.rmk || '').replace(/\s+/g, ' '), key = z.id.replace(/\s/g, '');
    const nt = notams.find((n) => (n.q || '')[0] === 'R' && new RegExp(`\\b${key.replace(/(\D)(\d)/g, '$1 ?$2').replace(/(\d)([A-Z])/g, '$1 ?$2')}\\b`).test(n.e || '') && Date.parse(n.from) < t1 && !(Date.parse(n.to) < t0));
    if (nt) return { st: 'active', why: `NOTAM ${nt.ref}` };
    const cite = notamListe(z, t0, t1, notams); if (cite) return cite.on ? { st: 'active', why: `NOTAM ${cite.n.ref}` } : { st: 'activable', why: `le NOTAM ${cite.n.ref} cite cette zone ou ses voisines, à lire`, lire: true };
    if (/^(?:Activity\s*:?\s*)?H24\b/i.test(r)) return { st: 'active', why: 'H24' };
    const h = horairesZone(r);
    if (h) {
      const on = horaireTouche(h, t0, t1), m = Math.min(25 * 6e4, (t1 - t0) / 2);
      if (h.ferme) return { st: on ? 'active' : 'inactive', why: `horaire AIP ${h.txt}${on ? '' : ' (hors horaire, sauf NOTAM)'}`, pendant: horaireTouche(h, t0 + m, t1 - m + 1) };
      return { st: 'activable', why: on ? `activation possible, horaires AIP : ${h.txt}` : `hors des horaires AIP (${h.txt}), activation possible par NOTAM` };
    }
    if (/\d{4}\s*-\s*\d{4}|\bSR\b.{0,9}\bSS\b|\b(MON|LUN)\b/i.test(r)) return { st: 'activable', why: `horaires publiés, à lire : ${r.slice(0, 110)}`, lire: !/possible|activable|NOTAM|annonc/i.test(r.slice(0, 70)) };   // « activation possible » : bon à savoir, comme avant ; horaire ferme non lu : à surveiller
    return { st: 'activable', why: /NOTAM/i.test(r) ? 'activation par NOTAM' : /AUP|UUP/.test(r) ? 'activation AUP/UUP' : 'activation possible' };
  }
  console.assert((() => { const wed10 = Date.UTC(2026, 10, 25, 10), sun10 = Date.UTC(2026, 10, 29, 10), z = { id: 'R 13 A1', rmk: 'Activity: MON-THU except HOL: 0700- 2359. FRI: 0700- 1600.Other times, possible activation by NOTAM. SUM:-1HR.' };
    return zoneStatus(z, wed10, wed10 + 36e5).st === 'active' && zoneStatus(z, sun10, sun10 + 36e5).st === 'inactive' && zoneStatus({ id: 'R 9 A', rmk: 'H24 Activités' }, wed10, wed10).st === 'active'
      && zoneStatus({ id: 'R 2', rmk: 'Possible activation H24' }, wed10, wed10).st === 'activable' && zoneStatus({ id: 'R 46 G', rmk: 'Possible activation' }, wed10, wed10 + 36e5, [{ q: 'RRCA', e: 'R46 G ACTIVE', ref: 'X', from: '2026-11-25T08:00Z', to: '2026-11-25T12:00Z' }]).st === 'active'
      && ((f) => f('A2', 'AREAS LF-R13 A1 A2 D ACT') === 'active' && f('D', 'AREAS LF-R13 A1 A2 D ACT') === 'active' && f('B1', 'AREAS LF-R13 A1 A2 D ACT') === 'inactive' && f('B1', 'LF-R13 A1, A2 AND B1 ACT') === 'active' && f('B1', 'LF-R13 ACT') === 'activable' && f('B1', 'LF-R13 A1 TO D ACT') === 'activable' && f('A2', 'LF-R13 A1 ACT') === 'inactive' && f('A2', 'LF-R135 A2 ACT') === 'inactive')((p, e) => zoneStatus({ id: `R 13 ${p}`, rmk: z.rmk }, sun10, sun10 + 36e5, [{ q: 'RRCA', e, ref: 'X', from: '2026-11-29T08:00Z', to: '2026-11-29T12:00Z' }]).st); })(), 'zoneStatus');
  console.assert((() => { const z = (rmk) => (j, h, n = 1) => { const t = Date.parse(`${j}T${h}Z`), s = zoneStatus({ id: 'R 42', rmk }, t - 18e5, t + n * 36e5 + 18e5); return s.st[0] + (s.lire ? 'l' : '') + (s.pendant === false ? '-' : ''); };   // semaine du lundi 23 novembre 2026
    const pau = z('MON, TUE, THU: 0900-1100, 1200-1600 WED: 0700-1100 FRI: 0900-1100 SUM -1HR Activités spécifiques Défense.'), nuit = z('MON-THU : 0700-1100 1300-1600 1900-0200 FRI : 0700-1100 (SUM : -1HR) Activités'), sauf = z('0700-1700 (SUM : -1HR) except SUN and public HOL. Possible activation at night by NOTAM.'), poss = z('Possible activation : - MON-FRI except HOL : 0700-2300, - SAT: 0700-1100. SUM : - 1HR Other hours : activity announced by NOTAM.');
    const loin = z('Activity: MON-THU except HOL: 0700- 2359. FRI: 0700- 1600.Other times, possible activation by NOTAM. SUM:-1HR.'), date = z('MON-THU except public HOL From 01st OCT to 31st MAR 0700- 1900 (SUM -1HR) From 01st APR to 30th SEP 0700- 2100 Tirs'), four = z('MON-FRI : 0800- 1700 Except from 24th DEC to 01st JAN SUM : -1HR'), notam = z('Activation by NOTAM : TUE and THU : 1100-2300 SUM : - 1 HR'), to = z('MON toFRI except HOL : 0800-2359. TUE-SAT except HOL: 0000-0059 SUM : -1HR. Activités'), soleil = z('MON-FRI except public HOL : SR- SS Tirs');
    return pau('2026-11-23', '10:15') === 'a' && pau('2026-11-25', '12:30') === 'i-' && pau('2026-11-23', '11:20', .2) === 'a-' && pau('2026-11-28', '10:00') === 'i-' && pau('2026-07-06', '08:10', .5) === 'a' && loin('2026-07-06', '05:50', .5) === 'a' && loin('2026-11-23', '05:50', .5) === 'i-' && nuit('2026-11-25', '00:30', .5) === 'a' && nuit('2026-11-23', '00:30', .5) === 'i-' && sauf('2026-11-29', '10:00') === 'i-' && sauf('2026-11-28', '10:00') === 'a'
      && poss('2026-11-23', '10:00') === 'a' && poss('2026-11-29', '10:00') === 'a' && date('2026-11-23', '10:00') === 'al' && four('2026-11-23', '10:00') === 'al' && notam('2026-11-24', '12:00') === 'a' && z('MON-FRI possible activation H24 Except public HOL')('2026-11-24', '12:00') === 'a' && to('2026-11-28', '00:10', .5) === 'a' && to('2026-11-29', '00:10', .5) === 'i-' && soleil('2026-11-23', '10:00') === 'al'; })(), 'horaires AIP : plusieurs plages par jour, nuit, heure d\'été, exceptions, texte non lu');

  // ================================================================== évitement des zones interdites
  // Graphe de visibilité autour des enveloppes convexes (marge 2 NM) des zones à éviter, puis plus court chemin.
  // enveloppe d'une zone élargie de m NM (octogone autour de chaque sommet)
  function marginHull(poly, m) { const pts = []; for (const v of poly) { const [x, y] = P(v); for (let a = 0; a < 360; a += 45) pts.push([x + m * Math.cos(rad(a)), y + m * Math.sin(rad(a))]); } return hull(pts); }
  const hullDist = (q, h) => (inPolyXY(q[0], q[1], h) ? 0 : Math.min(...h.map((a, k) => { const b = h[(k + 1) % h.length]; return segDistXY(q[0], q[1], a[0], a[1], b[0], b[1]).d; })));
  // bout de branche dans la marge d'une zone (#111) : zone gardée, marge réduite à 80 % de la distance du bout à l'enveloppe des sommets, pour cette zone et cette branche ;
  // bout dans la zone elle-même ou à moins de 0,5 NM de son enveloppe : pas de détour promis (l'alerte ⛔ « zone interdite traversée » prend le relais)
  function legMargin(raw, h0, ends, margin) {
    if (ends.some((q) => inPolyXY(q[0], q[1], raw))) return { skip: true, d: 0 };
    const d = Math.min(...ends.map((q) => hullDist(q, h0)));
    return d < 0.5 ? { skip: true, d } : { m: Math.min(margin, 0.8 * d), d };
  }
  console.assert((() => { const sq = [[0, 0], [0, 4], [4, 4], [4, 0]], cv = [[0, 0], [0, 4], [1, 4], [1, 1], [3, 1], [3, 4], [4, 4], [4, 0]];
    const a = legMargin(sq, sq, [[-1, 2], [-9, 2]], 2), b = legMargin(cv, hull(cv), [[2, 3], [2, 9]], 2), c = legMargin(sq, sq, [[-0.1, 2], [-9, 2]], 2), d = legMargin(sq, sq, [[1, 1], [-9, 2]], 2);
    return Math.abs(a.m - 0.8) < 1e-9 && !a.skip && b.skip && b.d === 0 && c.skip && d.skip && d.d === 0; })(), 'legMargin : 1 NM → 0,8 NM ; creux d\'une zone concave ; 0,1 NM ; dans la zone');
  function avoidRoute(userPts, userIds, obstacles, margin = 2) {
    const polys = obstacles.map((o) => { const raw = o.z.poly.map(P); return { o, raw, h0: hull(raw), h: marginHull(o.z.poly, margin) }; });
    const outPts = [userPts[0]], outIds = [userIds[0]], detours = [], near = [];
    let dt = 0;
    for (let i = 0; i < userPts.length - 1; i++) {
      const s = P(userPts[i]), e = P(userPts[i + 1]);
      const rel = polys.map((p) => {
        const ends = [s, e].filter((q) => inPolyXY(q[0], q[1], p.h)); if (!ends.length) return p;
        const lm = legMargin(p.raw, p.h0, ends, margin), at = inPolyXY(s[0], s[1], p.h) && hullDist(s, p.h0) <= lm.d ? userIds[i] : userIds[i + 1];
        near.push({ z: p.o.z, at, d: lm.d, m: lm.m ?? null });
        return lm.skip ? null : { ...p, h: marginHull(p.o.z.poly, lm.m) };
      }).filter(Boolean);
      const blocked = (a, b, skip) => rel.some((p, pi) => {
        if (pi === skip.poly) { // même enveloppe : seuls les côtés adjacents sont autorisés
          const n = p.h.length, ia = skip.ia, ib = skip.ib;
          if (ia >= 0 && ib >= 0) return !(Math.abs(ia - ib) === 1 || Math.abs(ia - ib) === n - 1);
        }
        const m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
        if (inPolyXY(m[0], m[1], p.h)) return true;
        for (let k = 0; k < p.h.length; k++) if (properX(a, b, p.h[k], p.h[(k + 1) % p.h.length])) return true;
        return false;
      });
      const direct = !rel.some((p) => {
        const m = [(s[0] + e[0]) / 2, (s[1] + e[1]) / 2];
        if (inPolyXY(m[0], m[1], p.h)) return true;
        for (let k = 0; k < p.h.length; k++) if (properX(s, e, p.h[k], p.h[(k + 1) % p.h.length])) return true;
        return false;
      });
      if (direct) { outPts.push(userPts[i + 1]); outIds.push(userIds[i + 1]); continue; }
      // nœuds : départ, arrivée, sommets des enveloppes proches
      const nodes = [{ xy: s }, { xy: e }];
      rel.forEach((p, pi) => p.h.forEach((xy, k) => nodes.push({ xy, poly: pi, k })));
      const n = nodes.length, dist = Array(n).fill(Infinity), prev = Array(n).fill(-1), done = Array(n).fill(false);
      dist[0] = 0;
      for (let it = 0; it < n; it++) {
        let u = -1; for (let j = 0; j < n; j++) if (!done[j] && (u < 0 || dist[j] < dist[u])) u = j;
        if (u < 0 || dist[u] === Infinity) break;
        done[u] = true; if (u === 1) break;
        for (let v = 0; v < n; v++) {
          if (done[v] || v === u) continue;
          const nu = nodes[u], nv = nodes[v];
          const same = nu.poly !== undefined && nu.poly === nv.poly ? { poly: nu.poly, ia: nu.k, ib: nv.k } : { poly: -1 };
          const dd = Math.hypot(nu.xy[0] - nv.xy[0], nu.xy[1] - nv.xy[1]);
          if (dist[u] + dd >= dist[v]) continue;
          if (blocked(nu.xy, nv.xy, same)) continue;
          dist[v] = dist[u] + dd; prev[v] = u;
        }
      }
      if (dist[1] === Infinity) { outPts.push(userPts[i + 1]); outIds.push(userIds[i + 1]); continue; }
      const path = []; for (let v = prev[1]; v > 0; v = prev[v]) path.unshift(v);
      for (const v of path) {
        dt += 1; const p = UNP(nodes[v].xy);
        outPts.push(p); outIds.push(`DT${dt}`);
        detours.push({ id: `DT${dt}`, p, around: rel[nodes[v].poly].o.z.id + ' ' + rel[nodes[v].poly].o.z.name });
      }
      outPts.push(userPts[i + 1]); outIds.push(userIds[i + 1]);
    }
    return { pts: outPts, ids: outIds, detours, near };
  }
  // #111 : bout à 1 NM de la zone A → A contournée à 0,8 NM ; la zone B plus loin sur la même branche garde ses 2 NM ; aucun point de la route dans A ni B
  console.assert((() => { const sq = (x0, y0) => [[x0, y0], [x0, y0 + 4], [x0 + 4, y0 + 4], [x0 + 4, y0]].map(UNP), A = sq(0, 0), B = sq(14, 0.7), ob = [{ z: { id: 'A', name: 'a', poly: A } }, { z: { id: 'B', name: 'b', poly: B } }];
    const r = avoidRoute([UNP([-1, 2]), UNP([30, 2.6])], ['S', 'E'], ob, 2), dA = r.detours.filter((d) => d.around === 'A a'), dB = r.detours.filter((d) => d.around === 'B b');
    const hd = (d, Z) => hullDist(P(d.p), hull(Z.map(P))), inside = r.pts.slice(1).some((p, i) => { for (let k = 0; k <= 50; k++) { const a = P(r.pts[i]), b = P(p), q = [a[0] + (b[0] - a[0]) * k / 50, a[1] + (b[1] - a[1]) * k / 50]; if ([A, B].some((Z) => inPolyXY(q[0], q[1], Z.map(P)))) return true; } return false; });
    return dA.length && dB.length && dA.every((d) => Math.abs(hd(d, A) - 0.8) < 0.05) && dB.every((d) => hd(d, B) > 1.9) && !inside && r.near.length === 1 && r.near[0].z.id === 'A'; })(), 'avoidRoute : marge réduite pour la seule zone proche du bout de branche');
  function townNear(p, towns) {   // ville la plus proche (cadre de ~6 NM)
    let t = null;
    for (const [n, la, lo] of towns) { if (Math.abs(la - p[0]) > .1 || Math.abs(lo - p[1]) > .14) continue; const d = distNm(p, [la, lo]); if (!t || d < t.d) t = { n, d }; }
    return t;
  }
  // route facile : point de contournement remplacé par un point VFR publié à ≤ 3 NM si la route reste hors des zones évitées, sinon nommé d'après la ville la plus proche
  function nameDetours(r, obs, vfr, towns) {
    const clear = (a, b) => { const d = distNm(a, b), tc = bearing(a, b), n = Math.max(2, Math.ceil(d / 0.5));
      for (let k = 1; k <= n; k++) { const p = destPt(a, tc, d * k / n); if (obs.some((o) => inPoly(p, o.z.poly))) return false; } return true; };
    r.ids.forEach((id, i) => {
      const d = r.detours.find((x) => x.id === id); if (!d) return;
      const v = vfr.map((x) => ({ ...x, d: distNm(r.pts[i], x.p) })).filter((x) => x.d <= 3).sort((x, y) => x.d - y.d)
        .find((x) => clear(r.pts[i - 1], x.p) && clear(x.p, r.pts[i + 1]));
      if (v) { r.pts[i] = d.p = v.p; r.ids[i] = d.id = v.tok; d.name = v.desc; return; }
      const t = townNear(r.pts[i], towns);
      if (t && t.d <= 5) d.name = t.d < 1.5 ? `sur ${t.n}` : `près ${/^[AEIOUYÉÈÂÎH]/i.test(t.n) ? "d'" : 'de '}${t.n}`;
    });
    return r;
  }
  console.assert((() => { const sq = [[0, -0.1], [0.1, -0.1], [0.1, 0.1], [0, 0.1]], mk = () => ({ pts: [[-0.2, 0], [0.05, 0.13], [0.3, 0]], ids: ['A', 'DT1', 'B'], detours: [{ id: 'DT1', p: [0.05, 0.13] }] });
    const r1 = nameDetours(mk(), [{ z: { poly: sq } }], [{ tok: 'XX-W', p: [0.05, 0.08], desc: 'dedans' }, { tok: 'XX-E', p: [0.05, 0.16], desc: 'pont' }], []);
    const r2 = nameDetours(mk(), [{ z: { poly: sq } }], [], [['Ville', 0.05, 0.14, 3000]]);
    return r1.ids[1] === 'XX-E' && r1.detours[0].name === 'pont' && r2.ids[1] === 'DT1' && r2.detours[0].name === 'sur Ville'; })(), 'nameDetours');

  const pointVallee = (p) => { const id = `VL${++customN}`, t = townNear(p, (ETAT.LANDM && ETAT.LANDM.towns) || []); CUSTOM[id] = { la: p[0], lo: p[1], name: t && t.d <= 5 ? `vallée, vers ${t.n}` : 'vallée', token: `${p[0].toFixed(4)}/${p[1].toFixed(4)}` }; return id; };
  // clairances de la route facile : pour chaque espace C / D / CTR (ou A) coupé à l'altitude prévue, passer dessous si le relief le permet, sinon appeler à 5 NM
  function clearancesOf(b) {
    const v = b.vprofile; if (!v) return [];
    const seen = new Set();
    return v.conflicts.filter((sg) => /\((?:A|C|D)\)|CTR/.test(sg.name) && !seen.has(sg.name) && seen.add(sg.name)).sort((x, y) => x.from - y.from).map((sg) => {
      const under = !sg.aglL && sg.lower > 0 ? Math.floor((sg.lower - 500) / 100) * 100 : null;
      return { name: sg.name, a: /\(A\)/.test(sg.name), under: under != null && under >= Math.max(0, ...sg.ter) + 1000 ? under : null, freq: sg.freq ? String(sg.freq).split(' / ')[0] : null, nm: Math.max(0, sg.from - 5) };
    });
  }
  const clearHtml = (b) => clearancesOf(b).map((c) => `<b>${esc(c.name)}</b> : ${c.a ? 'classe A, interdite en VFR' : `${c.under ? `passer sous ${c.under} ft ou ` : ''}appeler ${c.freq ? esc(c.freq) : '(fréquence : voir carte)'} ${c.nm < 1 ? 'dès le départ' : `à ${c.nm.toFixed(0)} NM`}`}`).join(' · ');
  console.assert((() => { const c = clearancesOf({ vprofile: { conflicts: [{ name: 'TMA X (D)', from: 59, ter: [500], lower: 3500, aglL: false, freq: '123.930 / 120.000' }, { name: 'TMA X (D)', from: 70, ter: [], lower: 3500 }, { name: 'CTR Y (D)', from: 20, ter: [800], lower: 0, aglL: false }] } });
    return c.length === 2 && c[0].name === 'CTR Y (D)' && c[0].under === null && c[1].under === 3000 && c[1].freq === '123.930' && c[1].nm === 54; })(), 'clearancesOf');

  // ================================================================== VAC : consignes triées
  const EN_WORDS = /\b(the|is|are|with|for|of|to|must|shall|prohibited|runway|aircraft|only|when|be|by|on|at|and|outside|within|except|advised|recommended|airfield|pilots?|should|landing|take-?off|traffic pattern|hours?)\b/gi;
  const FR_WORDS = /\b(le|la|les|des|du|de|est|sont|pour|avec|au|aux|en|à|interdit|interdite|obligatoire|piste|pilotes?|uniquement|sauf|hors|tour|vent|arrière|survol|terrain|activité|aérodrome|réservé|attention)\b/gi;
  function frenchSentences(txt) {
    if (!txt) return [];
    const flat = txt.replace(/\r/g, '').replace(/←/g, '').replace(/([a-z])-\n([a-z])/g, '$1$2').replace(/\n(?=[a-zà-ÿ(])/g, ' ');
    const parts = flat.split(/\n|(?<=[.:;])(?=[A-ZÉÈÀ])|(?<=[a-z])(?=[A-ZÉ][a-zé])/).map((s) => s.trim()).filter((s) => s.length > 3);
    const out = [];
    for (const s of parts) {
      const fr = (s.match(FR_WORDS) || []).length, en = (s.match(EN_WORDS) || []).length;
      if (fr > en || (fr === en && /[éèàùâêîôûç]/i.test(s))) out.push(s.replace(/\s+/g, ' '));
    }
    return [...new Set(out)];
  }
  function classifyConsignes(v) {
    const S = frenchSentences(v && v.consignes);
    const dep = [], arr = [], gen = [];
    for (const s of S) {
      if (/^(Conditions d|Dangers à la|Procédures et consignes|Activités diverses|Consignes particulières)/i.test(s)) continue;
      if (/\bDEP\b|départ|décoll|sortie|montée initiale|après le décollage/i.test(s)) dep.push(s);
      else if (/\bARR\b|arrivée|intégration|vent arrière|atterriss|tour de piste|tours de piste|circuit|finale|entrée|approche|verticale/i.test(s)) arr.push(s);
      else gen.push(s);
    }
    return { dep, arr, gen };
  }
  function infosVac(v) {
    const S = frenchSentences(v && v.infos);
    return S.filter((s) => /Situation|Exploitant|ATS|Carbur|AVT|Douane|Hangar|Péril|SSLIA|RFFS|Restaurant|Transport|TEL|PPR|ACB|horaire/i.test(s)).slice(0, 14);
  }

  // Piste probable et composantes de vent
  function runwayFor(v, wdir, wspd) {
    const q = ((v && v.qfu) || []).map(Number).filter((x) => x > 0 && x <= 360);
    if (!q.length) return null;
    const opts = q.map((qfu) => {
      // vent sans direction (VRB) : aucun vent de face compté, tout en travers (comme minimaCheck) ; avant, il était mis dans l'axe : décollage 28 % trop court
      if (wdir == null) return { qfu, head: wspd != null ? 0 : null, cross: wspd ?? null };
      const a = rad(wdir - qfu);
      return { qfu, head: wspd != null ? wspd * Math.cos(a) : null, cross: wspd != null ? Math.abs(wspd * Math.sin(a)) : null };
    });
    opts.sort((a, b) => (b.head ?? 0) - (a.head ?? 0));
    return { best: opts[0], all: opts };
  }
  console.assert((() => { const r = runwayFor({ qfu: [270, 90] }, null, 15), d = runwayFor({ qfu: [270, 90] }, 270, 15);
    return r.best.head === 0 && r.best.cross === 15 && Math.round(d.best.head) === 15 && runwayFor({ qfu: [270] }, null, null).best.head === null; })(), 'runwayFor : vent variable sans vent de face');
  const longueurs = (v) => ((v && v.rwy) || []).map((s) => +String(s).split(/\s*x\s*/)[0]).filter(Boolean);
  const rwyLength = (v) => { const m = longueurs(v); return m.length ? Math.max(...m) : null; };
  const isGrass = (v) => { const s = (v && v.surface) || []; return s.length > 0 && !s.some((x) => /^(Revêtue|Paved)$/i.test(x)); };
  // v.dist (lu dans la VAC, sens par sens : [piste, QFU, longueur, TODA, ASDA, LDA, herbe]) passe avant tout le reste ; jamais plus que la longueur, même avec un prolongement dégagé.
  // Sinon : longueur et revêtement de la piste d'axe qfu (défaut 7 de l'audit) : la VAC ne dit pas quelle longueur va avec quel axe, OurAirports (oa) fait le lien.
  // Deux pistes parallèles : la plus longue. Axe non relié alors que le terrain en a plusieurs, ou plus de 10 % d'écart avec OurAirports : la plus courte, et doute = true
  const distMin = (...x) => (x.some((y) => y == null) ? null : Math.min(...x));   // une distance non publiée reste inconnue
  // v.nuit : distances propres à la nuit (Aix), { piste: [TODA, ASDA, LDA] } ; la plus courte est gardée, de nuit seulement
  function pisteDe(v, qfu, oa, noir) {
    const tableau = (v && v.dist) || [], D = tableau.filter((x) => x[2] && qfu != null && Math.abs(((qfu - x[1] + 540) % 360) - 180) <= 12).sort((a, b) => a[6] - b[6] || b[2] - a[2])[0];   // parallèles : la piste revêtue (LFEL : l'herbe plus longue est réservée aux planeurs)
    const N = D && noir && v.nuit && v.nuit[D[0]];
    if (D) return { len: D[2], grass: !!D[6], doute: false, toda: distMin(D[2], D[3], D[4], ...(N ? [N[0], N[1]] : [])), lda: distMin(D[2], D[5], ...(N ? [N[2]] : [])), nom: D[0], nuit: !!N };
    if (tableau.length) return { ...pisteDe({ ...v, dist: null }, qfu, oa, noir), doute: true };   // sens absent ou illisible dans le tableau
    const L = longueurs(v), herbe = isGrass(v), S = (v && v.surface) || [], mixte = !herbe && S.some((x) => /^(Non revêtue|Unpaved)$/i.test(x)), ecart = (a, b) => Math.abs(((a - b + 540) % 360) - 180);
    if (!L.length) return { len: null, grass: herbe, doute: false };
    const P = (oa || []).filter((x) => !x.closed && x.l >= 200);
    if (qfu == null) {   // QFU illisible dans la VAC : aucune longueur n'est reliée
      const l = Math.min(...L), loin = P.length > 0 && !P.some((x) => Math.abs(l - x.l) <= 0.1 * x.l);
      return { len: loin ? Math.min(l, Math.max(...P.map((x) => x.l))) : l, grass: herbe || mixte, doute: L.length > 1 || loin };
    }
    const cap = (r, i) => (r.h || [])[i] ?? (parseInt(String(r.id).split('/')[i], 10) * 10 || null);
    const r = P.filter((x) => [0, 1].some((i) => cap(x, i) != null && ecart(qfu, cap(x, i)) <= 12)).sort((a, b) => b.l - a.l)[0];
    if (r) {
      const m = L.reduce((a, b) => (Math.abs(b - r.l) < Math.abs(a - r.l) ? b : a)), ok = Math.abs(m - r.l) <= 0.1 * r.l;
      return { len: ok ? m : Math.min(m, r.l), grass: herbe || (mixte && !/^(asp|con|pav|pem|mac|hard)/i.test(r.s || '')), doute: !ok };
    }
    const unAxe = L.length < 2 || (v.qfu || []).every((q) => ecart(2 * qfu, 2 * q) <= 24);
    return { len: unAxe ? Math.max(...L) : Math.min(...L), grass: herbe || (mixte && !unAxe), doute: !unAxe };
  }
  console.assert((() => { const v = { qfu: [21, 201, 132, 312], rwy: ['1250 x 23', '900 x 100', '570 x 80'], surface: ['Revêtue', 'Non revêtue'] }, oa = [{ id: '02/20', h: [22, 202], l: 1250, s: 'CON' }, { id: '02L/20R', h: [24, 204], l: 899, s: 'Grass' }, { id: '13/31', h: [null, null], l: 573, s: 'Grass' }], f = (...x) => { const p = pisteDe(...x); return `${p.len}${p.grass ? 'h' : ''}${p.doute ? '?' : ''}`; };
    return f(v, 201, oa) === '1250' && f(v, 312, oa) === '570h' && f(v, 312, []) === '570h?' && f({ ...v, qfu: [21, 201] }, 21, []) === '1250' && f({ qfu: [90], rwy: ['800 x 30'], surface: ['Non revêtue'] }, 90, null) === '800h' && f(v, 21, [{ id: '02/20', h: [22, 202], l: 1500, s: 'ASP' }]) === '1250?' && f({}, null, null) === 'null'
      && f({ qfu: [77, 257], rwy: ['2962 x 60'] }, 77, [{ id: '08/26', h: [null, null], l: 950 }]) === '950?' && f({ rwy: ['1036 x 100', '692 x 100'] }, null, []) === '692?' && f({ rwy: ['900 x 30'] }, null, []) === '900' && f({ rwy: ['1801 x 30'] }, null, [{ id: '14/32', l: 1500 }]) === '1500?'; })(), 'pisteDe : longueur de l\'axe retenu');

  console.assert((() => { const v = { qfu: [77, 257], rwy: ['962 x 60'], dist: [['08', 77, 962, 962, 962, 962, 1], ['26', 257, 962, 1100, 962, 778, 1]] }, a = pisteDe(v, 257, []), b = pisteDe(v, 77, []), c = pisteDe({ ...v, dist: [v.dist[0]] }, 257, []);
    return a.toda === 962 && a.lda === 778 && a.grass && b.lda === 962 && c.len === 962 && c.lda === undefined; })(), 'pisteDe : distances déclarées');
  console.assert((() => { const f = (d, q) => pisteDe({ rwy: ['700 x 60'], dist: d }, q, []), a = f([['11', 110, 650, 511, 511, null, 1]], 110), b = f([['04', 40, 800, 800, 800, 800, 0], ['04L', 40, 1050, 1050, 1050, 1050, 1]], 40), c = f([['07', 70, null, null, null, null, 0]], 70);
    return a.toda === 511 && a.lda === null && b.len === 800 && b.nom === '04' && c.len === 700 && c.doute && c.lda === undefined; })(), 'pisteDe : sens sans distance publiée, parallèles, sens illisible');
  console.assert((() => { const v = { dist: [['14', 143, 1481, 1372, 1475, 1248, 0], ['32', 323, 1481, 1481, 1481, 1124, 0]], nuit: { 14: [1248, 1248, 1248], 32: [1124, 1124, 1124] } }, j = pisteDe(v, 323, []), n = pisteDe(v, 323, [], true); return j.toda === 1481 && !j.nuit && n.toda === 1124 && n.lda === 1124 && n.nuit; })(), 'pisteDe : distances de nuit');
  // plus grandes distances utilisables du terrain, tous sens confondus (listes de terrains, avant de connaître la piste)
  // L : profils du terrain, si lus : chaque sens est ramené à ce qu'il vaudrait à plat
  const pisteMax = (v, L) => { const plat = (d, k, m) => (m == null || !L ? m : Math.round(m / A.facteurPente(A.pente(L, d[0], d[2]), k))); const D = (v && v.dist) || [], l = rwyLength(v); const mx = (L) => { const k = L.filter((x) => x != null); return k.length ? Math.max(...k) : l; }; return { toda: mx(D.map((x) => plat(x, 'tod', distMin(x[2], x[3], x[4])))), lda: mx(D.map((x) => plat(x, 'ldg', distMin(x[2], x[5])))) }; };
  console.assert(pisteMax({ dist: [['08', 77, 962, 962, 962, 700, 1], ['26', 257, 962, 900, 962, 778, 1]] }).lda === 778 && pisteMax({ rwy: ['900 x 30'] }).toda === 900 && pisteMax({}).lda === null, 'pisteMax');

  // ================================================================== formulaire
  const aptOptions = () => A.APTS.map((a) => `<option value="${a.icao}">${esc(a.name)}</option>`).join('');
  const localInput = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  // raccourcis de date du formulaire : même heure, jour = aujourd'hui, demain ou le prochain samedi (aujourd'hui s'il est samedi)
  function shiftDay(val, kind, now = new Date()) {
    const m = /^\d{4}-\d\d-\d\dT(\d\d:\d\d)/.exec(val || ''), d = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    d.setDate(d.getDate() + (kind === 'tomorrow' ? 1 : kind === 'sat' ? (6 - d.getDay() + 7) % 7 : 0));
    const out = `${localInput(d).slice(0, 10)}T${m ? m[1] : '09:00'}`;
    if (out >= localInput(now)) return out;
    const nx = new Date(now.getFullYear(), now.getMonth(), now.getDate(), now.getHours() + 1);   // heure déjà passée aujourd'hui : l'heure pleine suivante (23:59 au plus tard)
    return nx.getDate() === now.getDate() ? localInput(nx) : `${localInput(now).slice(0, 10)}T23:59`;
  }
  console.assert(shiftDay('2026-12-21T14:30', 'sat', new Date(2026, 11, 21)) === '2026-12-26T14:30' && shiftDay('2026-12-26T08:00', 'sat', new Date(2026, 11, 26)) === '2026-12-26T08:00'
    && shiftDay('2026-12-21T14:30', 'tomorrow', new Date(2026, 11, 31)) === '2027-01-01T14:30' && shiftDay('', 'today', new Date(2026, 11, 21)) === '2026-12-21T09:00'
    && shiftDay('2026-12-26T09:30', 'today', new Date(2026, 11, 21, 15, 20)) === '2026-12-21T16:00' && shiftDay('2026-12-26T09:30', 'today', new Date(2026, 11, 21, 23, 40)) === '2026-12-21T23:59'
    && shiftDay('2026-12-26T18:00', 'today', new Date(2026, 11, 21, 15, 20)) === '2026-12-21T18:00', 'shiftDay');

  function regimeOptions(reg, sel) {
    const ac = FLEET.find((x) => x.reg === reg) || FLEET[0]; const T = TYPES[ac.type];
    return T.regimes.map((r, i) => `<option value="${i}" ${i === (sel ?? T.defaultRegime) ? 'selected' : ''}>${esc(r.name)} — ${r.tas} kt, ${r.ff} L/h</option>`).join('');
  }
  const avionConnu = (reg) => FLEET.some((x) => x.reg === reg);
  // un avion inconnu ici (vol reçu par lien, fiche retirée) reste affiché tel quel : jamais remplacé en silence par un autre
  function avionOptions(reg) {
    return (reg && !avionConnu(reg) ? `<option value="${esc(reg)}" selected>${esc(reg)} — pas enregistré sur cet appareil</option>` : '')
      + FLEET.map((a) => `<option value="${a.reg}" ${a.reg === reg ? 'selected' : ''}>${a.reg} — ${esc(TYPES[a.type].label)}</option>`).join('');
  }
  const avionInconnu = (reg) => `${reg} n'est pas enregistré sur cet appareil : choisis un avion de la liste, ou ajoute-le dans « Moi », « Mes avions ».`;
  function openForm() {
    if (window.AWW_AVIONS) window.AWW_AVIONS.applique();   // fiche arrivée d'un autre appareil depuis l'ouverture de la page
    const f = store.get('form', {});
    const next = new Date(Date.now() + 3600e3); next.setMinutes(0, 0, 0);
    const reg = f.reg || FLEET[0].reg;
    A.showPanel('Préparation de vol', `
      <p class="meta">Route directe entre les terrains (codes OACI), contournement automatique des zones interdites et des RTBA actives.</p>
      <datalist id="apt-list">${aptOptions()}</datalist>
      ${store.get('favs', []).length ? `<div class="row" style="margin:4px 0"><label>⭐ Mes navs <select id="pf-fav"><option value="">— choisir —</option>${store.get('favs', []).map((x, i) => `<option value="${i}">${esc(x.name)}</option>`).join('')}</select></label><button type="button" class="btn" id="pf-fav-del" title="Supprimer la nav choisie">Supprimer</button></div>` : ''}
      <div id="pf-sumbar" class="pf-sumbar" hidden></div>
      <div id="pf-formwrap">
      <div class="steps" role="tablist"><button type="button" class="step on" data-step="1"><i>1</i>Trajet</button><button type="button" class="step" data-step="2"><i>2</i>Avion et chargement</button><button type="button" class="step" data-step="3"><i>3</i>Pilote</button></div>
      <div class="prep-form pf-step on" data-stepp="1">
        <label>Départ <button type="button" class="pick-btn" data-pick="pf-dep" title="Choisir sur la carte">📍</button><input id="pf-dep" list="apt-list" value="${esc(f.dep || '')}" placeholder="LFBP" autocomplete="off"></label>
        <label>Arrivée <button type="button" class="pick-btn" data-pick="pf-arr" title="Choisir sur la carte">📍</button><input id="pf-arr" list="apt-list" value="${esc(f.arr || '')}" placeholder="LFRN" autocomplete="off"></label>
        <label class="full"><input id="pf-rt" type="checkbox" ${f.rt ? 'checked' : ''}> Avec retour au départ (aller-retour)</label>
        <label class="full">Points tournants (terrains OACI ou points VFR comme BP-N, optionnel) <button type="button" class="pick-btn" data-pick="pf-wps" title="Choisir sur la carte">📍</button> <span class="meta">📍 puis clic sur la carte pour ajouter un point</span><input id="pf-wps" aria-label="Points tournants" value="${esc(f.wps || '')}" placeholder="LFBX BI-N"></label>
        <label>Point de sortie (départ)<select id="pf-exit"><option value="auto">Auto (le plus direct)</option><option value="none">Aucun (direct)</option></select></label>
        <label>Point d'entrée (arrivée)<select id="pf-entry"><option value="auto">Auto (le plus direct)</option><option value="none">Aucun (direct)</option></select></label>
        <label>Départ (heure locale)<input id="pf-time" type="datetime-local" value="${localInput(next)}">${tzWarn() ? `<span class="warn" style="display:block">${esc(tzWarn())}</span>` : ''}</label>
        <div class="full row pf-days" role="group" aria-label="Choisir le jour du départ"><button type="button" class="btn" data-day="today">Aujourd'hui</button><button type="button" class="btn" data-day="tomorrow">Demain</button><button type="button" class="btn" data-day="sat">Samedi</button><span class="meta" id="pf-days-note" role="status"></span></div>
        <label>Dégagement (destination finale) <button type="button" class="pick-btn" data-pick="pf-alt" title="Choisir sur la carte">📍</button><input id="pf-alt" aria-label="Dégagement" list="apt-list" value="${esc(f.alt || '')}" placeholder="LFRD" autocomplete="off"></label>
        <div class="full" id="pf-adcheck"></div>
        <label>Couloir (NM de part et d'autre)<input id="pf-cor" type="number" min="2" max="30" value="${esc(f.cor || 10)}"></label>
        <label>Éviter<select id="pf-avoid">
          <option value="p+rtba" ${!['p', 'none', 'easy'].includes(f.avoid) ? 'selected' : ''}>Zones P + RTBA actives</option>
          <option value="easy" ${f.avoid === 'easy' ? 'selected' : ''}>Route « VFR facile » : P, RTBA, ZRT, R / D actives et espaces C / D</option>
          <option value="p" ${f.avoid === 'p' ? 'selected' : ''}>Zones P seulement</option>
          <option value="none" ${f.avoid === 'none' ? 'selected' : ''}>Ne rien contourner</option></select></label>
        <details class="full more"><summary>Escales, vol local, options</summary><div class="prep-form">
        <label class="full">Escales suivantes (aller-retour, voyage : ex. « LFCH LFBP »)<input id="pf-stages" value="${esc(f.stages || '')}" placeholder="vide = vol simple ; LFBP pour revenir au départ" autocomplete="off"></label>
        <label><input id="pf-local" type="checkbox" ${f.local ? 'checked' : ''}> Vol local (pas d'arrivée ailleurs)</label>
        <label>Vol local : durée (min) / rayon (NM)<span class="row"><input id="pf-ldur" type="number" min="10" max="300" step="10" value="${esc(f.ldur || 60)}" style="width:70px"><input id="pf-lrad" aria-label="Rayon du vol local, en milles nautiques" type="number" min="3" max="40" value="${esc(f.lrad || 15)}" style="width:60px"></span></label>
        <label>Prix du carburant aux escales (€/L, option)<input id="pf-fuelprice" type="number" min="0" max="10" step="0.01" value="${esc(f.fuelPrice || '')}"></label>
        <label class="full" title="Pour chaque escale : passager avant / passagers arrière / bagages (kg) au départ de cette escale. Ex. « LFCH:0/0/15 » = on dépose le passager à Arcachon">Charges différentes au départ des escales (option)<input id="pf-stload" value="${esc(f.stload || '')}" placeholder="ex. LFCH:0/0/15 LFBP:75/0/10"></label>
        <label>Temps d'escale (min)<input id="pf-turn" type="number" min="0" max="600" step="5" value="${esc(f.turn ?? 45)}"></label>
        <label>Avitaillement aux escales<select id="pf-refuel"><option value="0" ${f.refuel ? '' : 'selected'}>Non (carburant restant)</option><option value="1" ${f.refuel ? 'selected' : ''}>Oui (plein du réservoir principal)</option></select></label>
        <label>Dégagements des escales (dans l'ordre, vide = auto)<input id="pf-stalts" value="${esc(f.stalts || '')}" placeholder="auto : terrain à METAR le plus proche" autocomplete="off"></label>
        </div></details>
        <div class="full step-nav"><button type="button" class="btn" data-goto-step="2">Suivant : avion et chargement ›</button></div>
      </div>
      <div class="prep-form pf-step" data-stepp="2">
        <label>Avion<select id="pf-reg">${avionOptions(reg)}</select></label>
        <label>Régime<select id="pf-regime">${regimeOptions(reg, f.regime)}</select></label>
        <label>Immatriculation (si différente)<input id="pf-immat" value="${esc(f.immat || '')}" placeholder="${esc(reg)}"></label>
        <label>Masse à vide (kg)<input id="pf-empty" type="number" min="100" max="2000" value="${(FLEET.find((x) => x.reg === reg) || {}).empty || ''}"></label>
        <p class="meta full" id="pf-acnote" style="grid-column:1/-1;margin:0"></p>
        <label>Altitude croisière (ft)<input id="pf-ft" type="number" min="500" max="12000" step="500" value="${esc(f.ft || 2500)}"></label>
        <label title="Une altitude par branche de la 1re étape (ex. 3000 5500 2000) ; vide = altitude de croisière partout">Altitudes par branche (ft, option)<input id="pf-legft" placeholder="ex. 3000 5500 2000" value="${esc(f.legft || '')}"></label>
        <label>Pilote (kg)<input id="pf-m1" type="number" min="0" max="150" value="${esc(f.m1 ?? 80)}"></label>
        <label>Copilote / passager avant (kg)<input id="pf-m2" type="number" min="0" max="150" value="${esc(f.m2 ?? 0)}"></label>
        <label>Passagers arrière (kg)<input id="pf-m3" type="number" min="0" max="250" value="${esc(f.m3 ?? 0)}"></label>
        <label>Bagages (kg)<input id="pf-m4" type="number" min="0" max="60" value="${esc(f.m4 ?? 10)}"></label>
        <label>Carburant au départ (L)<input id="pf-fuel" type="number" min="0" max="200" value="${esc(f.fuel ?? 100)}"></label>
        <label id="pf-aux-l">Réservoir supp. (L)<input id="pf-aux" type="number" min="0" max="50" value="${esc(f.aux ?? 0)}"></label>
        <label>Réserve finale (min)<input id="pf-res" type="number" min="0" max="120" value="${esc(f.res ?? 30)}"></label>
        <label>Réserve météo (% si vent de face > 15 kt ou météo marginale)<input id="pf-wxres" type="number" min="0" max="50" step="5" value="${esc(f.wxres ?? 10)}"></label>
        <div class="full step-nav"><button type="button" class="btn" data-goto-step="1">‹ Trajet</button><button type="button" class="btn" data-goto-step="3">Suivant : pilote ›</button></div>
      </div>
      <div class="prep-form pf-step" data-stepp="3">
        <datalist id="pil-list">${Object.keys(store.get('pilots', {})).map((n) => `<option value="${esc(n)}">`).join('')}</datalist>
        <label>Partage du coût entre (personnes)<input id="pf-share" type="number" min="1" max="4" value="${esc(f.share || 1)}"></label>
        <label>Pilote (nom, profil mémorisé sur cet appareil)<input id="pf-pil" list="pil-list" value="${esc(f.pil || '')}" autocomplete="off"></label>
        <label>Licence / prorogation SEP valable jusqu'au<input id="pf-lic" type="date"></label>
        <label>Certificat médical valable jusqu'au<input id="pf-med" type="date"></label>
        <label><input id="pf-nuit" type="checkbox"> Qualification vol de nuit</label>
        <details class="full" id="pf-logbox"><summary>Carnet de vol récent (expérience récente, prorogation SEP)</summary>
          <div id="pf-log"></div>
          <div class="row"><input id="pf-log-d" type="date"><input id="pf-log-n" type="number" min="1" max="20" value="1" style="width:60px" title="atterrissages"> atterrissage(s)
            <label><input id="pf-log-i" type="checkbox"> avec instructeur</label><button type="button" class="btn" id="pf-log-add">Ajouter</button></div>
          <p class="meta">Gardé seulement sur cet appareil (Safari l'efface après 7 jours sans visite). <button type="button" class="btn" id="pf-backup">Sauvegarder mes données</button> <button type="button" class="btn" id="pf-restore">Restaurer</button></p>
        </details>
        <details class="full arms-box" id="pf-arms-box"><summary>Bras de levier et enveloppe de centrage (fiche de pesée)</summary>
          <p class="meta">Valeurs en mètres depuis la référence du manuel de vol. Vide = valeur par défaut (indiquée en grisé). Mémorisé pour chaque avion sur cet appareil.</p>
          <div class="prep-form" id="pf-arms"></div>
        </details>
        <div class="full step-nav"><button type="button" class="btn" data-goto-step="2">‹ Avion et chargement</button></div>
      </div>
      </div>
      <p class="meta pf-defaults" id="pf-defaults"></p>
      <div class="prep-actions">
        <button class="btn primary" id="pf-calc">Calculer la route</button>
        <button class="btn" id="pf-pdf">Briefing PDF + log Excel</button>
      </div>
      <details class="more-act" id="pf-more"><summary>Plus d'options : log Excel seul, nav d'entraînement, où voler, comparer…</summary>
        <div class="prep-actions">
          <button class="btn" id="pf-xlsx">Log Excel seul</button>
          <button class="btn" id="pf-train">Nav d'entraînement</button>
          <button class="btn" id="pf-fav-save">Enregistrer cette nav</button>
        </div>
        <div class="row" style="margin:4px 0"><label>🧭 Où voler ? Temps aller max (min) <input id="pf-where-min" type="number" min="15" max="240" step="5" value="60"></label><button class="btn" id="pf-where">Chercher les destinations</button></div>
        <div class="row" style="margin:4px 0"><label>⚖️ Comparer avec un autre départ <input id="pf-cmp-time" type="datetime-local"></label><button class="btn" id="pf-cmp">Comparer</button></div>
        <p class="meta small-print" id="pf-omcount">${esc(window.AWW_LOG.omText())}</p>
      </details>
      <div class="prep-progress" id="pf-prog"></div>
      <div id="pf-out"></div>`);
    const ARM_FIELDS = [['empty', 'Avion vide'], ['pilot', 'Pilote'], ['copilot', 'Passager avant'], ['pax', 'Passagers arrière'], ['bag', 'Bagages'], ['tank0', 'Réservoir principal'], ['tank1', 'Réservoir supp.']];
    const fillArms = () => {
      const ac = FLEET.find((x) => x.reg === $('#pf-reg').value) || FLEET[0], T = TYPES[ac.type], o = store.get('arms.' + ac.reg, {});
      const def = { empty: ac.arm, pilot: T.arms.pilot, copilot: T.arms.copilot, pax: T.arms.pax, bag: ac.bagArm || T.arms.bag, tank0: T.fuel.tanks[0].arm, tank1: T.fuel.tanks[1] && T.fuel.tanks[1].arm };
      $('#pf-arms').innerHTML = ARM_FIELDS.filter(([k]) => k !== 'tank1' || T.fuel.tanks[1]).map(([k, l]) => `<label>${l}<input data-arm="${k}" type="number" step="0.001" value="${o[k] ?? ''}" placeholder="${def[k] ?? 'inconnu'}"></label>`).join('')
        + `<label class="full">Enveloppe (bras:masse séparés par des espaces)<input data-arm="env" value="${esc(o.env || '')}" placeholder="${esc(T.envelope ? T.envelope.map(([a, m]) => `${a}:${m}`).join(' ') : 'ex. 0.205:0 0.205:750 0.428:900 0.564:900 0.564:0')}"></label>`;
      if (!T.arms.pilot || ac.arm == null) $('#pf-arms-box').open = true;
      $('#pf-arms').querySelectorAll('input').forEach((i) => i.addEventListener('change', () => {
        const cur = store.get('arms.' + ac.reg, {}); const v = i.value.trim();
        if (v === '') delete cur[i.dataset.arm]; else cur[i.dataset.arm] = i.dataset.arm === 'env' ? v : +v;
        store.set('arms.' + ac.reg, cur);
      }));
    };
    let seen2 = store.get('loadSeen', false);   // une fois l'étape 2 ouverte sur cet appareil, on ne signale plus le chargement comme « par défaut »
    const charge = PV.charge = () => { const g = (i) => +($(i).value || 0), ac = FLEET.find((x) => x.reg === $('#pf-reg').value); return loadText({ reg: $('#pf-reg').value, m1: g('#pf-m1'), m2: g('#pf-m2'), m3: g('#pf-m3'), m4: g('#pf-m4'), fuel: g('#pf-fuel'), aux: ac && TYPES[ac.type].fuel.tanks.length < 2 ? 0 : g('#pf-aux') }); };   // ce que le calcul prendra, lu dans les champs au moment de l'appel
    const defs = () => { const p = $('#pf-defaults'); if (!p) return; const t = charge();
      p.innerHTML = `Chargement utilisé : <b>${esc(t)}</b>${seen2 ? '' : ' <span class="warn">(valeurs par défaut, non vérifiées)</span>'} <button type="button" class="btn" data-goto-step="2">Changer</button>`; };
    $('#pf-formwrap').addEventListener('click', (e) => { if (e.target.closest('[data-step="2"], [data-goto-step="2"]')) { seen2 = true; store.set('loadSeen', true); defs(); } });   // délégué : le bouton « Changer » est recréé à chaque mise à jour
    ['#pf-reg', '#pf-m1', '#pf-m2', '#pf-m3', '#pf-m4', '#pf-fuel', '#pf-aux'].forEach((i) => $(i).addEventListener('input', defs)); $('#pf-reg').addEventListener('change', defs); defs();
    const syncAux = () => {
      fillArms();
      const reg = $('#pf-reg').value, ac = FLEET.find((x) => x.reg === reg) || FLEET[0], T = TYPES[ac.type];
      $('#pf-aux-l').style.display = T.fuel.tanks.length > 1 ? '' : 'none';
      $('#pf-immat').placeholder = reg;
      $('#pf-acnote').textContent = !avionConnu(reg) ? avionInconnu(reg) : ac.note || T.source ? `ℹ️ ${[ac.note, T.source && 'Données : ' + T.source].filter(Boolean).join(' — ')}` : '';
    };
    document.querySelectorAll('.pf-days [data-day]').forEach((b) => b.addEventListener('click', () => { const i = $('#pf-time'), was = i.value; i.value = shiftDay(was, b.dataset.day); const nt = $('#pf-days-note'); if (nt) nt.textContent = was && was.slice(11, 16) !== i.value.slice(11, 16) ? `Heure déjà passée : départ à ${i.value.slice(11, 16)}.` : ''; i.dispatchEvent(new Event('change', { bubbles: true })); }));
    $('#pf-reg').addEventListener('change', (e) => {
      $('#pf-regime').innerHTML = regimeOptions(e.target.value);
      $('#pf-empty').value = (FLEET.find((x) => x.reg === e.target.value) || {}).empty || '';
      syncAux();
    });
    syncAux();
    // profil pilote : masse et dates de validité mémorisées localement (jamais dans le lien de partage)
    const showLog = () => {
      const name = $('#pf-pil').value.trim(), log = (pilotOf(name).log || []).slice().sort((x, y) => y.d.localeCompare(x.d)), d90 = Date.now() - 90 * 864e5;
      $('#pf-log').innerHTML = !name ? '<p class="meta">Indique d\'abord le nom du pilote.</p>' : `<p class="meta">${log.filter((e) => Date.parse(e.d) >= d90).reduce((s, e) => s + (+e.n || 0), 0)} atterrissage(s) dans les 90 derniers jours.</p>`
        + log.slice(0, 30).map((e, i) => `<div class="meta">${e.d.split('-').reverse().join('/')} · ${e.n} att.${e.i ? ' · instructeur' : ''}${e.reg ? ' · ' + esc(e.reg) : ''}${e.r ? ' · ' + esc(e.r) : ''} <button type="button" class="btn" data-del="${esc(e.d + '|' + i)}">✕</button></div>`).join('');
      $('#pf-log').querySelectorAll('[data-del]').forEach((x) => x.addEventListener('click', () => {
        const all = store.get('pilots', {}), pr = all[name] || {}, k = log[+x.dataset.del.split('|')[1]];
        pr.log = (pr.log || []).filter((e) => (k.id ? e.id !== k.id : !(e.d === k.d && e.n === k.n && e.r === k.r && !e.id))); all[name] = pr; store.set('pilots', all); showLog();
      }));
    };
    const loadPilot = () => { const pr = store.get('pilots', {})[$('#pf-pil').value.trim()]; showLog(); if (!pr) return; if (pr.m) { $('#pf-m1').value = pr.m; defs(); } $('#pf-lic').value = pr.lic || ''; $('#pf-med').value = pr.med || ''; $('#pf-nuit').checked = !!pr.nuit; };
    $('#pf-backup').addEventListener('click', () => window.AWW_backup());
    $('#pf-restore').addEventListener('click', () => window.AWW_restore());
    $('#pf-log-add').addEventListener('click', () => {
      const name = $('#pf-pil').value.trim(), d = $('#pf-log-d').value; if (!name || !d) return;
      addLog(name, { d, n: +$('#pf-log-n').value || 1, i: $('#pf-log-i').checked }); showLog();
    });
    $('#pf-pil').addEventListener('change', loadPilot); loadPilot();
    // régime : prendre celui dont l'altitude est la plus proche de la croisière (même régime moteur si possible)
    $('#pf-ft').addEventListener('change', () => {
      const T = TYPES[(FLEET.find((x) => x.reg === $('#pf-reg').value) || FLEET[0]).type], ft = +$('#pf-ft').value;
      const rs = T.regimes.map((r, i) => ({ i, ft: regFt(r.name), rpm: r.name.split(' - ')[1] })).filter((r) => r.ft != null);
      if (!rs.length) return;
      const best = Math.min(...rs.map((r) => Math.abs(r.ft - ft))), near = rs.filter((r) => Math.abs(r.ft - ft) === best);
      const cur = rs.find((r) => r.i === +$('#pf-regime').value);
      $('#pf-regime').value = (near.find((r) => cur && r.rpm === cur.rpm) || near[0]).i;
    });
    $('#pf-calc').addEventListener('click', () => { showNext = true; run(false); });
    $('#pf-pdf').addEventListener('click', pdfChoix);
    $('#pf-xlsx').addEventListener('click', () => { showNext = true; run('xlsx'); });
    $('#pf-train').addEventListener('click', PV.trainingStart);
    $('#pf-where').addEventListener('click', async () => {
      const prog = $('#pf-prog'), my = ++runSeq, dep = $('#pf-dep');
      // premier essai, formulaire vide : départ = terrain de l'accueil (1er terrain ★, LFBP sinon), comme la carte « Bonjour »
      if (!A.aptByIcao[dep.value.trim().toUpperCase()]) dep.value = whereHome(A.store.get('favs', []), A.aptByIcao);
      prog.textContent = 'Recherche des destinations…'; prog.scrollIntoView({ block: 'center', behavior: window.AWW_ou ? 'auto' : 'smooth' });   // nouveau graphisme : un défilement encore en cours couperait le haut de la liste
      try {
        const f = readForm(), min = +$('#pf-where-min').value || 60, w = await PV.whereToFly(f, min, (t) => { if (my === runSeq) prog.textContent = t; });
        if (my === runSeq) { $('#pf-out').innerHTML = w.html; prog.textContent = ''; $('#pf-more').open = false; showResult({ ...f, where: min }, true); if (window.AWW_ou) window.AWW_ou({ ...w, f }, $('#pf-out')); }   // nouveau graphisme : même liste, présentée par redesign/ou.js
      } catch (e) { if (my === runSeq) { prog.textContent = '⚠️ ' + e.message; showForm(); } }
    });
    $('#pf-out').addEventListener('click', (e) => {
      const dy = e.target.closest('[data-where-day]'); if (dy) { $('#pf-time').value = shiftDay($('#pf-time').value, dy.dataset.whereDay); $('#pf-where').click(); return; }
      const m = e.target.closest('[data-where-min]'); if (m) { $('#pf-where-min').value = m.dataset.whereMin; $('#pf-where').click(); return; }
      const x = e.target.closest('[data-goto]'); if (!x) return; $('#pf-arr').value = x.dataset.goto; $('#pf-wps').value = ''; $('#pf-stages').value = ''; $('#pf-alt').value = ''; showNext = true; run(false); });
    $('#pf-out').addEventListener('change', (e) => { if (e.target.id === 'where-hour' && /^\d\d:\d\d$/.test(e.target.value)) { $('#pf-time').value = `${$('#pf-time').value.slice(0, 10)}T${e.target.value}`; $('#pf-where').click(); } });   // l'heure choisie dans « Où voler ? » relance la recherche
    ['#pf-dep', '#pf-arr', '#pf-alt', '#pf-stages', '#pf-wps', '#pf-reg'].forEach((x) => $(x) && $(x).addEventListener('change', PV.adCheckHtml));
    const aip = Promise.all([loadAip(), A.profils()]).then(PV.adCheckHtml).catch(() => {});
    // navs enregistrées (sur cet appareil) : tout le formulaire sauf l'heure
    $('#pf-fav-save').addEventListener('click', async () => {
      const f = readForm(), name = await window.AWW_ask('Nom de la nav :', [f.dep, f.arr, ...(f.stages || '').split(/\s+/).filter(Boolean)].join(' → ') + (f.rt ? ' (A/R)' : ''));
      if (!name) return;
      const favs = store.get('favs', []).filter((x) => x.name !== name);
      favs.unshift({ name, form: Object.fromEntries(PV.FORM_KEYS.filter((k) => k !== 'time').map((k) => [k, f[k]])) });
      store.set('favs', favs.slice(0, 40)); $('#pf-prog').textContent = `⭐ « ${name} » enregistrée.`;
    });
    if ($('#pf-fav')) {
      $('#pf-fav').addEventListener('change', (e) => { const x = store.get('favs', [])[+e.target.value]; if (!x) return; const t = $('#pf-time').value; store.set('form', { ...store.get('form', {}), ...x.form }); openForm(); $('#pf-time').value = t; $('#pf-fav').value = e.target.value; });   // la nav reste choisie : « Supprimer » agit sur elle
      $('#pf-fav-del').addEventListener('click', async () => { const i = $('#pf-fav').value; if (i === '') return; const favs = store.get('favs', []); if (!(await window.AWW_confirm(`Supprimer « ${favs[+i].name} » ?`))) return; favs.splice(+i, 1); store.set('favs', favs); openForm(); });
    }
    $('#pf-cmp').addEventListener('click', compareTimes);
    ['#pf-dep', '#pf-arr', '#pf-alt', '#pf-wps', '#pf-stages', '#pf-stalts'].forEach((s) => $(s).addEventListener('input', (e) => { e.target.value = e.target.value.toUpperCase(); }));
    const fillVfr = (sel, ad, keep) => {
      const pts = vfrOf(ad);
      $(sel).innerHTML = `<option value="auto">${pts.length ? 'Auto (le plus direct)' : 'Aucun point publié'}</option><option value="none">Aucun (direct)</option>`
        + pts.map((p) => `<option value="${esc(`${ad.slice(2)}-${p.id}`)}">${esc(p.id)} — ${esc(p.desc.slice(0, 50))}</option>`).join('');
      if (keep && [...$(sel).options].some((o) => o.value === keep)) $(sel).value = keep;
    };
    loadVfr().then(() => { fillVfr('#pf-exit', $('#pf-dep').value, f.exit); fillVfr('#pf-entry', $('#pf-arr').value, f.entry); });
    $('#pf-dep').addEventListener('change', (e) => fillVfr('#pf-exit', e.target.value));
    $('#pf-arr').addEventListener('change', (e) => fillVfr('#pf-entry', e.target.value));
    $('#pf-dep').addEventListener('input', (e) => { if (A.aptByIcao[e.target.value]) fillVfr('#pf-exit', e.target.value); });
    $('#pf-arr').addEventListener('input', (e) => { if (A.aptByIcao[e.target.value]) fillVfr('#pf-entry', e.target.value); });
    // Saisie par le nom de la ville (« pau », « arcachon ») → code OACI
    ['#pf-dep', '#pf-arr', '#pf-alt'].forEach((s) => $(s).addEventListener('change', (e) => {
      const v = e.target.value.trim(); if (!v || A.aptByIcao[v]) return;
      const n = normTxt(v), hit = A.APTS.filter((a) => normTxt(a.name).includes(n));
      if (hit.length) { e.target.value = hit[0].icao; e.target.dispatchEvent(new Event('change')); if (hit.length > 1) $('#pf-prog').textContent = `« ${v} » : ${hit.slice(0, 4).map((a) => a.icao + ' ' + a.name).join(', ')}${hit.length > 4 ? '…' : ''} — ${hit[0].icao} retenu.`; }
    }));
    document.querySelectorAll('.pick-btn[data-pick]').forEach((b) => b.addEventListener('click', (e) => { e.preventDefault(); startPick(b.dataset.pick, b); }));
    if (window.AWW_preparer) window.AWW_preparer(aip);   // nouveau graphisme : range ces mêmes champs (redesign/preparer.js)
  }
  const normTxt = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase();

  // ---------------------------------------------------------------- choix d'un terrain / d'un point directement sur la carte
  let pick = null;
  function startPick(id, btn) {
    stopPick();
    pick = { id, btn };
    window.AWW_PICKING = true;
    map.getContainer().classList.add('picking');
    btn.classList.add('on');
    const lbl = { 'pf-dep': 'le terrain de départ', 'pf-arr': 'le terrain d\'arrivée', 'pf-alt': 'le terrain de dégagement', 'pf-wps': 'un point tournant (terrain, point VFR ou point libre)' }[id];
    const ban = document.createElement('div'); ban.id = 'pick-banner';
    ban.innerHTML = `Clique sur la carte : ${lbl}<button type="button">Annuler</button>`;
    ban.querySelector('button').addEventListener('click', stopPick);
    document.body.appendChild(ban);
  }
  function stopPick() {
    if (!pick) return;
    pick.btn.classList.remove('on'); pick = null;
    window.AWW_PICKING = false;
    map.getContainer().classList.remove('picking');
    const b = $('#pick-banner'); if (b) b.remove();
  }
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') stopPick(); });
  map.on('click', (e) => {
    if (!pick) return;
    const el = $('#' + pick.id); if (!el) { stopPick(); return; }
    const p = map.latLngToContainerPoint(e.latlng);
    const near = (la, lo) => map.latLngToContainerPoint([la, lo]).distanceTo(p);
    let best = null, bd = 30;
    for (const a of A.APTS) { const d = near(a.la, a.lo); if (d < bd) { bd = d; best = a.icao; } }
    if (pick.id === 'pf-wps') {
      let tok = bd <= 16 ? best : null;   // point tournant : accroche seulement si on clique vraiment sur le terrain
      if (!tok) bd = 16;
      if (!tok && VFR) for (const [ad, pts] of Object.entries(VFR.data || {})) for (const v of pts) { const d = near(v.la, v.lo); if (d < Math.min(bd, 20)) { bd = d; tok = `${ad.slice(2)}-${v.id}`; } }
      if (!tok) tok = `${e.latlng.lat.toFixed(4)}/${e.latlng.lng.toFixed(4)}`;
      el.value = (el.value.trim() + ' ' + tok).trim();
      ['#pf-exit', '#pf-entry'].forEach((s) => { const x = $(s); if (x && x.value === 'auto') x.value = 'none'; });
      $('#pf-prog').textContent = `Point ajouté : ${tok}. Clique 📍 à nouveau pour en ajouter un autre.`;
    } else {
      if (!best) { $('#pf-prog').textContent = 'Aucun aérodrome à cet endroit : clique plus près d\'un terrain (zoome si besoin).'; return; }
      el.value = best; el.dispatchEvent(new Event('change'));
      $('#pf-prog').textContent = `${best} ${A.aptByIcao[best].name} sélectionné.`;
    }
    stopPick();
  });
  $('#btn-prep').addEventListener('click', openForm);

  function readForm() {
    const v = (s) => ($(s).value || '').trim();
    const f = {
      dep: v('#pf-dep').toUpperCase(), arr: v('#pf-arr').toUpperCase(), alt: v('#pf-alt').toUpperCase(), wps: v('#pf-wps').toUpperCase(),
      time: v('#pf-time'), reg: v('#pf-reg'), regime: +v('#pf-regime'), ft: +v('#pf-ft'), res: +v('#pf-res'),
      m1: +v('#pf-m1'), m2: +v('#pf-m2'), m3: +v('#pf-m3'), m4: +v('#pf-m4'), fuel: +v('#pf-fuel'), aux: +v('#pf-aux') || 0,
      cor: +v('#pf-cor'), avoid: v('#pf-avoid'), pil: v('#pf-pil'), immat: v('#pf-immat').toUpperCase(), empty: +v('#pf-empty'),
      exit: v('#pf-exit') || 'auto', entry: v('#pf-entry') || 'auto',
      stages: v('#pf-stages').toUpperCase(), turn: +v('#pf-turn') || 0, refuel: v('#pf-refuel') === '1',
      stalts: v('#pf-stalts').toUpperCase(), legft: v('#pf-legft'), stload: v('#pf-stload').toUpperCase(), fuelPrice: +v('#pf-fuelprice') || 0, local: !!($('#pf-local') && $('#pf-local').checked), ldur: +v('#pf-ldur') || 60, lrad: +v('#pf-lrad') || 15, rt: !!($('#pf-rt') && $('#pf-rt').checked), lic: v('#pf-lic'), med: v('#pf-med'), share: +v('#pf-share') || 1, wxres: +v('#pf-wxres') || 0,
    };
    ['res', 'm1', 'm2', 'm3', 'm4', 'fuel', 'aux', 'turn', 'wxres', 'fuelPrice'].forEach((k) => { if (k in f) f[k] = Math.max(0, f[k] || 0); });   // -300 kg ou réserve négative faussaient masse et carburant
    f.immat = f.immat.replace(/[^A-Z0-9-]/g, '').slice(0, 10);   // case 7 du plan de vol, nom de feuille Excel et de fichier
    store.set('form', { ...f, time: undefined, lic: undefined, med: undefined });
    if (f.pil) { const all = store.get('pilots', {}); all[f.pil] = { ...(all[f.pil] || {}), m: f.m1, lic: f.lic, med: f.med, nuit: $('#pf-nuit').checked }; store.set('pilots', all); }
    return avecAvion(f);
  }
  // avion, bras de levier de l'appareil et régime du formulaire ; ne garde rien (sert aussi au centrage en direct de redesign/preparer.js)
  function avecAvion(f) {
    const base = FLEET.find((x) => x.reg === f.reg) || FLEET[0]; f.inconnu = f.reg && !avionConnu(f.reg) ? avionInconnu(f.reg) : '';
    const ac = { ...base, baseReg: base.reg, reg: f.immat || base.reg, empty: f.empty || base.empty };
    const T0 = TYPES[ac.type], o = store.get('arms.' + base.reg, {});
    const num = (x) => (typeof x === 'number' && isFinite(x) && x !== 0 ? x : null);
    const env = typeof o.env === 'string' ? o.env.trim().split(/\s+/).map((t) => t.split(':').map(Number)).filter((x) => x.length === 2 && x.every(isFinite)) : null;
    const T = {
      ...T0,
      arms: { pilot: num(o.pilot) ?? T0.arms.pilot, copilot: num(o.copilot) ?? T0.arms.copilot, pax: num(o.pax) ?? T0.arms.pax, bag: num(o.bag) ?? T0.arms.bag },
      fuel: { ...T0.fuel, tanks: T0.fuel.tanks.map((t, i) => ({ ...t, arm: num(o['tank' + i]) ?? t.arm })) },
      envelope: env && env.length >= 3 ? env : T0.envelope,
    };
    if (num(o.empty) != null) ac.arm = num(o.empty);
    if (num(o.bag) != null) ac.bagArm = null;
    const rg = T.regimes[f.regime] || T.regimes[T.defaultRegime];
    if (T.fuel.tanks.length < 2) f.aux = 0;
    return { ...f, ac, T, rg, tas: rg.tas, ff: rg.ff };
  }

  let routeLayer = null;
  // Points libres (déplacés sur la carte) : jeton "43.2050/-0.4570" -> PT1, PT2…
  let CUSTOM = {}, customN = 0;
  const tokenOf = (id) => (CUSTOM[id] ? CUSTOM[id].token : id);

  function buildUserIds(fk) {
    const wps = fk.wps.split(/[\s,;]+/).filter(Boolean).map((id) => (resolvePt(id) || { id, bad: true }));
    const bad = wps.filter((w) => w.bad).map((w) => w.id);
    if (bad.length) throw new Error(`Point inconnu : ${bad.join(', ')} (terrain OACI de la zone, point VFR publié comme BP-N, ou coordonnées 43.2050/-0.4570).`);
    const firstNext = wps[0] ? [wps[0].la, wps[0].lo] : [A.aptByIcao[fk.arr].la, A.aptByIcao[fk.arr].lo];
    const lastPrev = wps.length ? [wps[wps.length - 1].la, wps[wps.length - 1].lo] : [A.aptByIcao[fk.dep].la, A.aptByIcao[fk.dep].lo];
    const exit = fk.exit === 'none' ? null : fk.exit === 'auto' ? bestVfr(fk.dep, firstNext, true) : fk.exit;
    const entry = fk.entry === 'none' ? null : fk.entry === 'auto' ? bestVfr(fk.arr, lastPrev, false) : fk.entry;
    return [fk.dep, exit, ...wps.map((w) => w.id), entry, fk.arr].filter(Boolean);
  }

  // Bibliothèques PDF / Excel (1 Mo) chargées seulement quand on génère un document : la carte s'ouvre plus vite
  let libsP = null;
  function needLibs() {
    if (window.jspdf && window.PDFLib && window.JSZip) return Promise.resolve();
    if (!libsP) libsP = ['lib/pdf/jspdf.umd.min.js', 'lib/pdf/jspdf.plugin.autotable.min.js', 'lib/pdf/pdf-lib.min.js', 'lib/pdf/jszip.min.js']
      .reduce((p, src) => p.then(() => new Promise((ok, ko) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => ko(new Error('chargement de ' + src)); document.head.appendChild(s); })), Promise.resolve())
      .catch((e) => { libsP = null; throw e; });
    return libsP;
  }

  // ---------- comparaison de deux départs (même nav, autre date / heure) : vent, météo, AZBA, carburant, alertes
  function tripSummary(trip) {
    const b0 = trip[0], bN = trip[trip.length - 1], al = trip.flatMap((b) => PV.alertsOf(b));
    const head = trip.reduce((s, b) => s + b.legs.reduce((t, lg) => t + (lg.wind ? lg.wind.spd * Math.cos(rad(lg.wind.dir - lg.tc)) : 0) * lg.dist, 0), 0) / Math.max(1, trip.reduce((s, b) => s + b.totDist, 0));
    return { dep: b0.depT, eta: bN.eta, min: trip.reduce((s, b) => s + b.totMin, 0), fuel: trip.reduce((s, b) => s + b.totFuel, 0), head: Math.round(head),
      wx: Math.max(...trip.map((b) => (b.wxRoute && b.wxRoute.worst) || 0)), azba: trip.some((b) => b.rtba.some((r) => r.conflict && r.crossed && r.below)),
      imp: trip.reduce((s, b) => s + (b.optAlt ? b.optAlt.plan.filter((c) => c.hard.length).length : 0), 0), stop: al.filter((x) => /^⛔/.test(x)).length, al: al.length,
      night: trip.some((b) => b.night && (b.night.late || b.night.firstDark)), gust: Math.max(0, ...trip.flatMap((b) => ((b.wxRoute && b.wxRoute.pts) || []).map((p) => p.gust || 0))) };
  }
  async function compareTimes() {
    const t2 = $('#pf-cmp-time').value, prog = $('#pf-prog');
    if (!t2) { prog.textContent = 'Choisis la date et l\'heure à comparer.'; return; }
    try {
      const f = readForm(); if (!f.dep || !f.arr) throw new Error('Indique un départ et une arrivée.');
      prog.textContent = 'Comparaison : calcul des deux départs…';
      const a = await buildTrip(f, (t) => { prog.textContent = 'Départ 1 : ' + t; }), b = await buildTrip({ ...f, time: t2 }, (t) => { prog.textContent = 'Départ 2 : ' + t; });
      const A1 = tripSummary(a), B1 = tripSummary(b), row = (l, x, y, better) => `<tr><td style="text-align:left">${l}</td><td${better === 1 ? ' style="color:#2ecc40;font-weight:bold"' : ''}>${x}</td><td${better === 2 ? ' style="color:#2ecc40;font-weight:bold"' : ''}>${y}</td></tr>`;
      const cmp = (x, y) => (x < y ? 1 : y < x ? 2 : 0);
      const score = (s) => s.stop * 100 + s.imp * 50 + s.wx * 20 + (s.azba ? 30 : 0) + (s.night ? 20 : 0) + s.fuel + Math.max(0, s.head);
      const best = cmp(score(A1), score(B1));
      $('#pf-out').insertAdjacentHTML('afterbegin', `<h4>Comparaison de deux départs</h4><table class="legs"><tr><th></th><th>Départ 1</th><th>Départ 2</th></tr>
        ${row('Départ → arrivée (UTC)', `${utc(A1.dep)} → ${utc(A1.eta)}`, `${utc(B1.dep)} → ${utc(B1.eta)}`)}
        ${row('Temps de vol', hhmm(A1.min), hhmm(B1.min), cmp(A1.min, B1.min))}${row('Carburant', A1.fuel + ' L', B1.fuel + ' L', cmp(A1.fuel, B1.fuel))}
        ${row('Vent de face moyen', A1.head + ' kt', B1.head + ' kt', cmp(A1.head, B1.head))}${row('Météo en route', PV.WXTXT[A1.wx], PV.WXTXT[B1.wx], cmp(A1.wx, B1.wx))}
        ${row('Rafales max', Math.round(A1.gust) + ' kt', Math.round(B1.gust) + ' kt', cmp(A1.gust, B1.gust))}${row('AZBA active traversée', A1.azba ? 'oui' : 'non', B1.azba ? 'oui' : 'non', cmp(+A1.azba, +B1.azba))}
        ${row('Branches sans altitude possible', A1.imp, B1.imp, cmp(A1.imp, B1.imp))}${row('Alertes bloquantes (⛔) / total', `${A1.stop} / ${A1.al}`, `${B1.stop} / ${B1.al}`, cmp(A1.stop * 100 + A1.al, B1.stop * 100 + B1.al))}
        ${row('Nuit aéronautique', A1.night ? 'oui' : 'non', B1.night ? 'oui' : 'non', cmp(+A1.night, +B1.night))}</table>
        <p class="meta">${best ? `<b>Plutôt le départ ${best}</b> (moins d'alertes, meilleure météo, moins de carburant).` : 'Les deux départs se valent.'} Prévisions modèle : confirmer avec TAF, TEMSI et AZBA du jour.</p>`);
      prog.textContent = '';
    } catch (e) { console.error(e); prog.textContent = e.message || String(e); }
  }
  // « LFCH:0/0/15 LFBP:75/0/10 » -> charges au départ de l'escale demandée { m2, m3, m4 } (kg), ou null
  function stageLoad(txt, id) {
    const m = new RegExp(`\\b${id}:(\\d+)/(\\d+)/(\\d+)\\b`).exec(txt || '');
    return m ? { m2: +m[1], m3: +m[2], m4: +m[3] } : null;
  }
  console.assert(JSON.stringify(stageLoad('LFCH:0/0/15 LFBP:75/0/10', 'LFBP')) === '{"m2":75,"m3":0,"m4":10}' && stageLoad('LFCH:0/0/15', 'LFBP') === null, 'stageLoad');
  // construction du voyage (toutes les étapes) sans affichage : sert au calcul, à la comparaison de deux horaires et à la surveillance
  const revLeg = (f) => ({ wps: (f.wps || '').split(/[\s,;]+/).filter(Boolean).reverse().join(' '), exit: f.entry || 'auto', entry: f.exit || 'auto' });
  console.assert((() => { const r = revLeg({ wps: 'A B,C', exit: 'LFBP-N', entry: 'auto' }); return r.wps === 'C B A' && r.exit === 'auto' && r.entry === 'LFBP-N'; })(), 'revLeg');
  async function buildTrip(f, say = () => {}) {
    if (f.inconnu) throw new Error(f.inconnu);
    const stops = f.stages.split(/[\s,;]+/).filter(Boolean);
    if (stops.length > 6) throw new Error('6 escales au plus : découper le voyage.');
    if (f.rt && (stops[stops.length - 1] || f.arr) !== f.dep) stops.push(f.dep);   // aller-retour : retour au terrain de départ
    const stAlts = (f.stalts || '').split(/[\s,;]+/).filter(Boolean);
    const unknown = [f.dep, f.arr, f.alt, ...stops, ...stAlts].filter((x) => x && !A.aptByIcao[x]);
    if (unknown.length) throw new Error(`Terrain inconnu : ${unknown.join(', ')} (zone couverte : France métropolitaine).`);
    say('Chargement des données AIP, espaces aériens…');
    await loadAip();
    // Étapes : départ → arrivée (points tournants du formulaire), puis escales suivantes en direct (points VFR auto)
    const legsDef = [{ dep: f.dep, arr: f.arr, wps: f.wps, exit: f.exit, entry: f.entry }];
    stops.forEach((s) => legsDef.push({ dep: legsDef[legsDef.length - 1].arr, arr: s, wps: '', exit: 'auto', entry: 'auto' }));
    // aller-retour simple : le retour reprend la route de l'aller à l'envers (points tournants et points VFR inversés)
    if (f.rt && legsDef.length === 2 && legsDef[1].arr === f.dep) Object.assign(legsDef[1], revLeg(f));
    // dégagement : celui du formulaire pour la dernière étape ; escales : saisi dans « Dégagements des escales » ou terrain à METAR le plus proche
    legsDef.forEach((L, k) => { L.alt = k === legsDef.length - 1 ? f.alt : (stAlts[k] || nearestMetarAd(L.arr) || ''); });
    const trip = [];
    let time = new Date(f.time), fuel = f.fuel, aux = f.aux;
    const cap0 = f.T.fuel.tanks[0].cap;
    for (let k = 0; k < legsDef.length; k++) {
      const ld = k ? stageLoad(f.stload, legsDef[k].dep) : null;   // charges propres à cette escale (passagers déposés / pris, bagages)
      const fk = { ...f, ...legsDef[k], ...(ld || {}), legft: k ? '' : f.legft, time: time.toISOString(), fuel, aux };
      const userIds = buildUserIds(fk);
      say(`${legsDef.length > 1 ? `Étape ${k + 1}/${legsDef.length} : ` : ''}calcul de la route, du vent et du relief…`);
      const b = await compute(fk, userIds);
      say(`${legsDef.length > 1 ? `Étape ${k + 1}/${legsDef.length} : ` : ''}GRAMET, coupe météo de la route…`);
      b.gramet = await PV.gramet(b).catch((e) => ({ err: e.message }));
      b.stage = k + 1; b.nStages = legsDef.length;
      b.night = nightInfo(b);
      try {   // échantillonne la route tous les ~5 NM pour trouver les départements traversés
        const sp = []; b.legs.forEach((lg) => { const n = Math.max(1, Math.ceil(lg.dist / 5)); for (let i = 0; i <= n; i++) sp.push(destPt(lg.a, lg.tc, lg.dist * i / n)); });
        b.vigil = A.vigOnRoute(sp, b.depT.getTime(), b.eta.getTime());
      } catch (e) { console.warn('vigilance', e); }
      await lisCols(b); b.mountain = mountainOf(b); await PV.complete(b);
      await PV.vallee(b); await PV.cables(b); await PV.descentes(b);   // après le calcul du vent et du relief
      b.altCmp = await PV.altitudeCompare(b, b.mids, b.depElev).catch((e) => { console.warn('altitudes', e); return null; });
      b.optAlt = await PV.optimalAltitudes(b).catch((e) => { console.warn('altitude optimale', e); return null; });
      trip.push(b);
      time = new Date(b.eta.getTime() + f.turn * 6e4);
      const rem = Math.max(0, b.loaded - b.totFuel), d = f.T.fuel.density;
      const can = f.refuel && k < legsDef.length - 1 ? fuelAvail(b.arrInfo.v && b.arrInfo.v.escale, f.T) : null;
      const nx = nextFuel({ rem, cap: cap0 || f.fuel, aux: f.aux, refuel: f.refuel && can !== false, dry: b.mb.mass - b.loaded * d, mtow: f.T.mtow, density: d });
      fuel = nx.fuel; aux = nx.aux;
      b.refuelL = f.refuel && can !== false && k < legsDef.length - 1 ? nx.add : 0;
      if (f.refuel && can !== false && k < legsDef.length - 1) b.fuelNote = { ok: can !== null, txt: `À ${b.f.arr} : mettre ${nx.add} L (${fuel + aux} L à bord au départ)${nx.limited ? ` — plein limité par la masse max ${f.T.mtow} kg` : ''}${can === null ? ` — carburant ${f.T.fuel.name.split(' (')[0]} non confirmé par la VAC, appeler le terrain` : ''}.` };
      if (can === false) b.fuelNote = { ok: false, txt: `Pas de ${f.T.fuel.name.split(' (')[0]} à ${b.f.arr} (VAC) : pas de plein possible, l'étape suivante part avec ${Math.round(rem)} L.` };
    }
    trip.forEach((b) => { b.trip = trip; });
    say('Météo de la journée (terrains, route, déroutements)…');
    const dw = await PV.dayWx(trip).catch((e) => { console.warn('météo du jour', e); return null; });
    trip.forEach((b) => { b.dayWx = dw; b.changes = PV.snapshotDiff(b); });   // comparé après la météo du jour : sinon un brouillard nouveau n'est pas dit, et un ancien passe pour levé
    return trip;
  }
  let runSeq = 0, showNext = false;
  // résultat montré tout de suite : formulaire replié en une ligne « LFBP → LFBZ · 2500 ft · 14:00 ✎ Modifier », puis défilement jusqu'au verdict.
  // Seulement après un clic sur Calculer / PDF / Excel ou un premier résultat (lien partagé, rappel) : jamais pendant un recalcul en arrière-plan
  // (« Mettre à jour », « Surveiller », curseur du départ simulé), qui ne doit pas faire perdre sa place à l'utilisateur.
  const whereHome = (favs, apts) => favs.find((x) => typeof x === 'string' && apts[x]) || 'LFBP';
  console.assert(whereHome([], { LFBP: 1 }) === 'LFBP' && whereHome(['XXXX', 'LFCP'], { LFCP: 1 }) === 'LFCP' && whereHome([{ name: 'nav' }], {}) === 'LFBP', 'whereHome');
  // chargement utilisé pour le calcul, montré avant « Calculer » (les valeurs par défaut ne doivent pas passer inaperçues)
  const loadText = (f) => `${f.reg} · pilote ${f.m1} kg · avant ${f.m2} kg · arrière ${f.m3} kg · bagages ${f.m4} kg · carburant ${f.fuel} L${f.aux ? ` + ${f.aux} L supplémentaires` : ''}`;
  console.assert(loadText({ reg: 'F-HAFF', m1: 80, m2: 0, m3: 0, m4: 10, fuel: 100, aux: 50 }).endsWith('carburant 100 L + 50 L supplémentaires') && loadText({ reg: 'F-HAFF', m1: 80, m2: 0, m3: 0, m4: 10, fuel: 100 }) === 'F-HAFF · pilote 80 kg · avant 0 kg · arrière 0 kg · bagages 10 kg · carburant 100 L', 'loadText');
  const sumText = (f) => f.where ? `Où voler ? depuis ${f.dep} · ${f.where} min max · départ ${String(f.time || '').slice(11, 16) || '?'}` : `${f.dep || '?'} → ${f.local ? 'vol local' : [f.arr, ...String(f.stages || '').split(/\s+/).filter(Boolean)].join(' → ')} · ${f.ft} ft · départ ${String(f.time || '').slice(11, 16) || '?'}${f.reg ? ` · ${f.reg} · chargement ${(+f.m1 || 0) + (+f.m2 || 0) + (+f.m3 || 0) + (+f.m4 || 0)} kg (pilote, passagers, bagages) · carburant ${+f.fuel || 0} L` : ''}`;
  console.assert(sumText({ dep: 'LFBP', arr: 'LFBZ', stages: '', ft: 2500, time: '2026-12-20T14:00' }) === 'LFBP → LFBZ · 2500 ft · départ 14:00'
    && sumText({ dep: 'LFBP', arr: 'LFBZ', ft: 2500, time: '2026-12-20T14:00', reg: 'F-HAFF', m1: 80, m2: 0, m3: 0, m4: 10, fuel: 100 }) === 'LFBP → LFBZ · 2500 ft · départ 14:00 · F-HAFF · chargement 90 kg (pilote, passagers, bagages) · carburant 100 L'
    && sumText({ dep: 'LFBP', local: true, ft: 1500, time: '' }) === 'LFBP → vol local · 1500 ft · départ ?'
    && sumText({ dep: 'LFBP', where: 60, time: '2026-12-20T14:00' }) === 'Où voler ? depuis LFBP · 60 min max · départ 14:00', 'sumText');
  function showForm() { const wrap = $('#pf-formwrap'), bar = $('#pf-sumbar'); if (wrap) wrap.hidden = false; if (bar) bar.hidden = true; }
  function showResult(f, show) {
    const wrap = $('#pf-formwrap'), bar = $('#pf-sumbar'); if (!wrap || !bar || (!show && bar.hidden)) return;
    bar.innerHTML = `<b>${esc(sumText(f))}</b><button type="button" class="btn" id="pf-edit">✎ Modifier</button>`;
    $('#pf-edit').addEventListener('click', () => { showForm(); wrap.scrollIntoView({ block: 'start', behavior: 'smooth' }); });
    if (!show) return;
    bar.hidden = false; wrap.hidden = true;
    bar.scrollIntoView({ block: 'start', behavior: 'smooth' });
  }
  // briefing court ou complet : demandé à chaque création du PDF (posé sur la page : le formulaire est caché quand le résultat est affiché)
  function pdfChoix() {
    const d = document.createElement('dialog'); d.id = 'pf-pdfchoix'; d.className = 'box glass'; d.setAttribute('aria-label', 'Choix du briefing PDF');
    d.style.cssText = 'margin:auto;width:min(420px,92vw);padding:16px;color:inherit';
    d.innerHTML = `<form method="dialog" style="display:grid;gap:10px"><h3 style="margin:0">Quel briefing PDF ?</h3>
      <button class="btn primary" value="pdf-court" style="min-height:44px">Briefing court</button>
      <p class="meta" style="margin:0">Alertes bloquantes, log de nav, carte, météo, NOTAM et SUP AIP du trajet, sources.</p>
      <button class="btn" value="pdf" style="min-height:44px">Complet</button>
      <p class="meta" style="margin:0">Tout le dossier : aussi les terrains, les cartes VAC, les coupes et les compléments.</p>
      <button class="btn" value="" style="min-height:44px">Annuler</button></form>`;
    d.addEventListener('close', () => { const v = d.returnValue; d.remove(); if (v) { showNext = true; run(v); } });
    document.body.append(d); d.showModal();
  }
  async function run(makePdf) {
    const prog = $('#pf-prog'), out = $('#pf-out'), my = ++runSeq;
    const show = showNext || !out.querySelector('.verdict, .warn'); showNext = false;
    stopPick();
    try {
      if (makePdf) { prog.textContent = 'Chargement des outils PDF / Excel…'; await needLibs(); }
      const f = readForm();
      ETAT.lastForm = f;
      if (f.local && f.dep && A.aptByIcao[f.dep]) { prog.textContent = 'Vol local : météo, espaces et carburant…'; const h = await PV.localPrep(f); if (my === runSeq) { out.innerHTML = h; prog.textContent = ''; showResult(f, show); } return; }
      if (!f.dep || !f.arr) throw new Error('Indique un terrain de départ et un terrain d\'arrivée.');
      const trip = await buildTrip(f, (t) => { if (my === runSeq) prog.textContent = t; });
      if (my === runSeq) prog.textContent = 'Créneaux de départ…';
      trip[0].slots = await PV.departureSlots(trip).catch((e) => { console.warn('créneaux', e); return null; });
      if ((trip[0].depT - Date.now()) / 864e5 > 15) trip[0].clim = await PV.climatology(trip).catch((e) => { console.warn('climatologie', e); return null; });
      if (my !== runSeq) return;   // un calcul plus récent a été lancé entre-temps : on n'affiche pas l'ancien
      // VAC des terrains de la route : mises en cache pour être consultables hors ligne
      saveVac(trip).catch(() => {});
      drawTrip(trip);
      timeSlider(trip);
      try {
        A.setNotamWindow(new Date(trip[0].depT.getTime() - 30 * 6e4), new Date(trip[trip.length - 1].eta.getTime() + 30 * 6e4));
        if (window.AWW_setFlightTimes) window.AWW_setFlightTimes(trip[0].depT, trip[trip.length - 1].eta);
      } catch (e) { console.warn(e); }
      // vol simple : météo du jour, créneaux, coût et liste de contrôle rangés dans les onglets ; voyage : au-dessus des étapes
      const top = { wx: PV.wxStripHtml(trip) + PV.slotsHtml(trip) + PV.planBHtml(trip) + PV.climHtml(trip), res: PV.costHtml(trip) + PV.rulesHtml(trip) + PV.checkHtml(trip[0], '') };
      out.innerHTML = PV.verdictHtml(trip) + (trip.length > 1
        ? top.wx + tripHtml(trip) + PV.refuelHtml(trip) + top.res + trip.map((b, i) => `<details class="stage" ${i === 0 ? 'open' : ''}><summary>Étape ${b.stage} : ${esc(b.f.dep)} → ${esc(b.f.arr)} · ${utc(b.depT)} → ${utc(b.eta)}</summary>${PV.summaryHtml(b, '-' + i)}</details>`).join('')
        : PV.summaryHtml(trip[0], '-0', top));
      trip.forEach((b, i) => bindSummary(b, '-' + i));
      const csv = $('#pf-cost-csv'); if (csv) csv.addEventListener('click', () => PV.download(new Blob(['\ufeff' + PV.costCsv(trip)], { type: 'text/csv;charset=utf-8' }), `cout_${trip[0].f.dep}-${trip[trip.length - 1].f.arr}_${trip[0].depT.toISOString().slice(0, 10)}.csv`));
      const ck = $('#pf-check'); if (ck) ck.addEventListener('change', (e) => { const st = store.get(PV.checkKey(trip[0]), []); st[+e.target.dataset.i] = e.target.checked; store.set(PV.checkKey(trip[0]), st); });
      ETAT.lastTrip = trip; window.AWW_LASTTRIP = trip;
      prog.textContent = '';
      showResult(f, show);
      if (window.AWW_resultat) window.AWW_resultat(trip, out);   // nouveau graphisme : même résultat, autre présentation (redesign/resultat.js)
      const histId = makePdf ? Date.now() : null;
      if (makePdf) PV.histStart(histId, trip);
      if (makePdf === 'pdf' || makePdf === 'pdf-court' || makePdf === true) {
        const court = makePdf === 'pdf-court';
        prog.textContent = 'Génération du PDF…';
        if (trip.length === 1) await PV.buildPdf(trip[0], (t) => { prog.textContent = t; }, { histId, court });
        else await PV.buildTripPdf(trip, (t) => { prog.textContent = t; }, histId, court);
        prog.textContent = 'Génération du log Excel…';
        try { for (const b of trip) await PV.buildXlsx(b, { histId }); prog.textContent = 'PDF + log Excel générés ✔'; } catch (e) { console.warn(e); prog.textContent = 'PDF généré ✔ (log Excel : ' + e.message + ')'; }
      } else if (makePdf === 'xlsx') {
        prog.textContent = 'Génération du log Excel…';
        for (const b of trip) await PV.buildXlsx(b, { histId });
        prog.textContent = 'Log Excel généré ✔';
      }
      trip.forEach(PV.snapshotSave);   // chaque calcul garde une photo (tendance d'un briefing à l'autre)
    } catch (e) {
      console.error(e); prog.textContent = `⚠️ ${e.message || e}`;   // « Préparer » cache #pf-out : l'erreur y restait invisible
      out.innerHTML = `<div class="warn">${esc(e.message || e)}</div>`;
    }
  }
  // ---------------------------------------------------------------- carte OACI du trajet gardée pour le vol sans réseau
  const TILE_CACHE = 'aww-tiles';   // lu par sw.js
  function routeTiles(pts, nm = 10, zs = [6, 7, 8, 9, 10, 11]) {   // morceaux de carte (z/x/y) à moins de nm NM de la route
    const out = new Set(), P = pts.length > 1 ? pts : [pts[0], pts[0]];
    for (const z of zs) {
      const n = 2 ** z, tx = (lo) => Math.floor((lo + 180) / 360 * n), ty = (la) => Math.floor((1 - Math.log(Math.tan(rad(la)) + 1 / Math.cos(rad(la))) / Math.PI) / 2 * n);
      for (let i = 0; i < P.length - 1; i++) {
        const a = P[i], c = P[i + 1], k = Math.max(1, Math.ceil(distNm(a, c) / (nm / 2)));
        for (let j = 0; j <= k; j++) {
          const la = a[0] + (c[0] - a[0]) * j / k, lo = a[1] + (c[1] - a[1]) * j / k, dLa = nm / 60, dLo = nm / 60 / Math.cos(rad(la));
          for (let x = tx(lo - dLo); x <= tx(lo + dLo); x++) for (let y = ty(la + dLa); y <= ty(la - dLa); y++) out.add(`${z}/${x}/${y}`);
        }
      }
    }
    return [...out];
  }
  console.assert((() => { const t = routeTiles([[43.38, -0.42], [43.47, -1.52]], 10, [11]); return t.length > 10 && t.length < 80 && t.every((s) => /^11\/\d+\/\d+$/.test(s)) && routeTiles([[43.38, -0.42]], 10, [11]).length > 0; })(), 'routeTiles');
  // adresses des morceaux de carte OACI du trajet (dégagements compris) : ce que « Garder la carte » enregistre et ce que « Prêt sans réseau » contrôle (redesign/depart.js)
  function offlineTiles(trip) {
    const f = trip[0].f, pts = trip.flatMap((x) => x.pts.concat(x.f.alt && A.aptByIcao[x.f.alt] ? [[A.aptByIcao[x.f.alt].la, A.aptByIcao[x.f.alt].lo]] : []));
    return routeTiles(pts, f.local ? Math.max(10, f.lrad || 15) : 10).slice(0, 1500).map((t) => { const [z, x, y] = t.split('/'); return window.AWW_GEOPF.oaci.replace('{z}', z).replace('{x}', x).replace('{y}', y); });
  }
  const saveVac = async (trip) => { if (!window.caches) return; const c = await caches.open('aww-offline-vac'); await Promise.all([...new Set(trip.flatMap((b) => [b.f.dep, b.f.arr, b.f.alt]).filter(Boolean))].map((id) => fetch(`data/vac/${id}.pdf`).then((r) => r.ok && c.put(`data/vac/${id}.pdf`, r)).catch(() => {}))); };
  async function saveOfflineMap(b, sfx, say = (t) => { const st = $('#pf-offline-st' + sfx); if (st) st.textContent = t; }) {
    if (!window.caches) { say('Ce navigateur ne permet pas de garder la carte.'); return; }
    const tiles = offlineTiles(window.AWW_LASTTRIP || [b]);
    await caches.delete(TILE_CACHE);   // shortcut: une seule route gardée à la fois (quelques Mo) ; garder plusieurs routes si le club le demande
    const c = await caches.open(TILE_CACHE);
    let ok = 0, bad = 0, i = 0;
    const worker = async () => {
      while (i < tiles.length) {
        const u = tiles[i++];
        try { const r = await fetch(u, { mode: 'cors' }); if (r.ok) { await c.put(u, r); ok++; } else bad++; } catch { bad++; }
        say(`Carte OACI : ${ok + bad} / ${tiles.length} morceaux…`);
      }
    };
    await Promise.all([1, 2, 3, 4].map(worker));
    say(bad ? `⚠️ ${ok} / ${tiles.length} morceaux gardés, ${bad} manquants (réseau ?). Clique à nouveau pour compléter.`
      : `✔ Carte OACI du trajet gardée sur cet appareil (${ok} morceaux, environ ${Math.max(1, Math.round(ok * 0.025))} Mo). Sans réseau, choisis le fond « Carte OACI-VFR ».`);
  }
  // ---------------------------------------------------------------- écran « Bon vol ! » : l'essentiel en gros caractères, écran gardé allumé
  // même fréquence radio ? canal 8,33 kHz « 124.155 » = 124,150 MHz, « 124.160 » = 124,158 MHz… (VAC en canaux, OpenAir parfois en MHz)
  const freqKey = (f) => { const k = Math.round(parseFloat(f) * 1000), base = Math.floor(k / 25) * 25, r = k - base; return base * 3 + ({ 0: 0, 5: 0, 10: 1, 15: 2 }[r] ?? 9); };
  console.assert(freqKey('124.155') === freqKey('124.150') && freqKey('124.160') !== freqKey('124.150') && freqKey('121.755') === freqKey('121.750') && freqKey('118.105') === freqKey('118.100') && freqKey('118.110') !== freqKey('118.100'), 'freqKey 8,33');
  const is833 = (f) => Math.round(parseFloat(f) * 1000) % 25 !== 0;
  function goFreqs(b) {   // fréquences dans l'ordre du vol, sans doublon ; deux écritures d'une même fréquence -> le canal 8,33 (celui de la VAC)
    return mergeFreqs(PV.radioCard(b).map((r) => ({ k: r[0].replace(/ · .*$/, ''), f: (String(r[1]).match(/\d{3}\.\d{2,3}/) || [])[0] })).filter((r) => r.f));
  }
  function mergeFreqs(rows) {
    const pref = new Map();
    rows.forEach((r) => { const key = freqKey(r.f), cur = pref.get(key); if (!cur || (!is833(cur) && is833(r.f))) pref.set(key, r.f); });
    const out = new Map();
    rows.forEach((r) => { const key = freqKey(r.f); if (out.has(key)) { const o = out.get(key); if (!o[0].includes(r.k)) o[0] += ' / ' + r.k; } else out.set(key, [r.k, pref.get(key)]); });
    return [...out.values()];
  }
  console.assert(JSON.stringify(mergeFreqs([{ k: 'CTR PAU', f: '124.150' }, { k: 'SOL Pau', f: '121.755' }, { k: 'TWR Pau', f: '124.155' }, { k: 'Pyrénées Info', f: '124.160' }]))
    === JSON.stringify([['CTR PAU / TWR Pau', '124.155'], ['SOL Pau', '121.755'], ['Pyrénées Info', '124.160']]), 'mergeFreqs Pau');
  async function goCard(b) {
    const f = b.f, F = PV.fuelLines(b), loc = (d) => d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
    const rw = (i) => (i && i.rw ? PV.rwyNum(i.rw.best.qfu) : '—'), qnh = (A.metars[f.dep] || {}).altim;
    const box = document.createElement('div'); box.id = 'gocard'; box.setAttribute('role', 'dialog'); box.setAttribute('aria-label', 'Bon vol');
    box.innerHTML = `<div class="go-in">
      <header><div><small>${esc(f.ac.reg)} · ${esc(f.T.label)}</small><h2>${esc(f.dep)} → ${esc(f.arr)}</h2></div><button class="btn" id="go-x">Fermer</button></header>
      <div class="go-grid">
        <div><small>Décollage</small><b>${loc(b.depT)}</b><span>${utc(b.depT)}</span></div>
        <div><small>Arrivée</small><b>${loc(b.eta)}</b><span>${utc(b.eta)} · ${hhmm(Math.round((b.eta - b.depT) / 6e4))} de vol</span></div>
        <div><small>Carburant à bord</small><b>${F.loaded} L</b><span class="${F.margin < 0 ? 'bad' : ''}">nécessaire ${F.total} L · marge ${F.margin} L</span></div>
        <div><small>Croisière</small><b>${f.ft} ft</b><span>${b.night ? `nuit aéro ${utc(b.night.night)}` : ''}</span></div>
        <div><small>Piste départ</small><b>${rw(b.depInfo)}</b><span>${qnh ? `QNH actuel ${Math.round(qnh)}` : 'QNH : écouter l\'ATIS / la tour'}</span></div>
        <div><small>Piste arrivée</small><b>${rw(b.arrInfo)}</b><span>${f.alt ? `dégagement ${esc(f.alt)}` : ''}</span></div>
      </div>
      <h3>Fréquences dans l'ordre</h3>
      <ol class="go-freq">${goFreqs(b).map(([k, v]) => `<li><span>${esc(k)}</span><b>${esc(v)}</b></li>`).join('') || '<li>Voir la VAC</li>'}</ol>
      <p class="go-note">Piste conseillée d'après le vent prévu. Vérifie l'ATIS, les NOTAM du jour et la VAC. Bon vol !</p></div>`;
    document.body.appendChild(box);
    let lock = null; try { lock = navigator.wakeLock ? await navigator.wakeLock.request('screen') : null; } catch { /* refusé : l'écran peut se mettre en veille */ }
    const close = () => { box.remove(); if (lock) lock.release().catch(() => {}); document.removeEventListener('keydown', key); };
    const key = (e) => { if (e.key === 'Escape') close(); };
    document.addEventListener('keydown', key);
    $('#go-x').addEventListener('click', close); $('#go-x').focus();
  }
  function bindSummary(b, sfx) {
    const on = (id, fn) => { const el = $('#' + id + sfx); if (el) el.addEventListener('click', fn); };
    on('pf-offline', () => saveOfflineMap(b, sfx));
    on('pf-go', () => goCard(b));
    on('pf-back', () => {   // vol retour : route inversée, départ à l'arrivée prévue + durée d'escale
      const f = b.f, t = new Date(b.eta.getTime() + (f.turn || 45) * 6e4);
      store.set('form', { ...store.get('form', {}), dep: f.arr, arr: f.dep, ...revLeg(f), stages: '', rt: false, alt: '' });
      openForm(); $('#pf-time').value = localInput(t); run(false);
    });
    on('pf-pax', () => { const w = window.open('', '_blank'); if (!w) { alert('Fenêtre bloquée : autoriser les fenêtres de ce site.'); return; } w.document.write(PV.paxBrief(b)); w.document.close(); w.focus(); setTimeout(() => w.print(), 300); });
    on('pf-efato', async () => {
      const st = $('#pf-fields-st' + sfx), out = $('#pf-efato-out' + sfx); st.textContent = 'Recherche des champs dans l\'axe…';
      try {
        const x = await PV.efatoPlan(b); st.textContent = '';
        out.innerHTML = `<p class="meta">🛫 <b>Panne moteur au décollage</b> (piste ${esc(x.rwy || '?')} à ${esc(b.f.dep)}, axe ${Math.round(x.hdg)}° vrai) : ${!x.osm ? 'OpenStreetMap indisponible, champs non listés : repère-les sur la photo' : x.fields.length ? x.fields.map((f, k) => `${k + 1}. à ${f.d.toFixed(1)} NM, ${f.off ? `${Math.abs(f.off)}° ${f.off > 0 ? 'à droite' : 'à gauche'}` : 'dans l\'axe'} (${f.L} × ${f.W} m, ${esc(f.kind || '')})`).join(' · ') : 'aucun champ cartographié sur OpenStreetMap dans l\'axe (les parcelles ne sont pas toutes dessinées) : repère-les sur la photo'}.</p>
          ${x.img ? `<img src="${x.img}" alt="Axe de décollage" style="width:100%;border-radius:6px">` : ''}
          <p class="meta">🗣️ Briefing à dire avant l'alignement : « Panne avant la rotation : réduction, freinage. Panne après le décollage en dessous de la hauteur fixée avec mon instructeur : pas de demi-tour, je me pose droit devant, au plus à 30° de part et d'autre${x.fields.length ? `, champ repéré à ${x.fields[0].d.toFixed(1)} NM` : ''}. Au-dessus : selon la hauteur, terrain ou champ choisi. » Champs OSM : nature du sol, clôtures et lignes électriques à vérifier en vol.</p>`;
        if (routeLayer) { x.fields.forEach((f) => L.circleMarker(f.c, { radius: 6, color: '#fff', weight: 2, fillColor: '#00c853', fillOpacity: .95 }).bindTooltip(`Panne au décollage : champ ${f.L} × ${f.W} m`, { className: 'tip' }).addTo(routeLayer));
          L.polygon([x.end, destPt(x.end, x.hdg - 30, 2), destPt(x.end, x.hdg, 2.2), destPt(x.end, x.hdg + 30, 2)], { color: '#00c853', weight: 1, fillOpacity: .08, dashArray: '4 4' }).addTo(routeLayer); }
      } catch (e) { st.textContent = '⚠️ ' + (e.message || e); }
    });
    on('pf-obst', async () => {
      const st = $('#pf-fields-st' + sfx), out = $('#pf-obst-out' + sfx); st.textContent = 'Recherche des éoliennes et lignes HT…';
      try {
        const o = await PV.osmObstacles(b); st.textContent = ''; b.osmObst = o;
        const hi = o.turbines.filter((t) => t.top && t.top > Math.min(...b.legs.map((l) => l.ft || b.f.ft)) - 1000);
        out.innerHTML = `<p class="meta">⚡ <b>Éoliennes</b> à moins de 1,5 NM : ${o.turbines.length ? `${o.turbines.length}${o.turbines.some((t) => t.ft) ? `, jusqu'à ${Math.max(...o.turbines.map((t) => t.ft || 0))} ft de haut` : ''} (${[...new Set(o.turbines.map((t) => Math.round(t.along / 5) * 5))].map((a) => `vers ${a} NM`).join(', ')})` : 'aucune sur OpenStreetMap'}${hi.length ? ` — <b style="color:#ff6b6b">${hi.length} à moins de 1000 ft sous la croisière</b>` : ''} · <b>Lignes haute tension</b> croisées : ${o.lines.length ? o.lines.map((l) => `${l.along.toFixed(0)} NM${l.kv ? ` (${l.kv} kV)` : ''}`).join(', ') : 'aucune'}.</p>
          <p class="meta">Données OpenStreetMap incomplètes (hauteur des pylônes rarement connue) : compléter avec la carte OACI et les NOTAM d'obstacles. Turbulence de sillage derrière les éoliennes.</p>`;
        if (routeLayer) { o.turbines.forEach((t) => L.circleMarker(t.p, { radius: 3, color: '#fff', weight: 1, fillColor: '#00e5ff', fillOpacity: 1 }).bindTooltip(`Éolienne${t.ft ? ` ${t.ft} ft` : ''}`, { className: 'tip' }).addTo(routeLayer));
          o.lines.forEach((l) => L.circleMarker(l.p, { radius: 6, color: '#ffd60a', weight: 3, fillOpacity: 0 }).bindTooltip(`Ligne haute tension${l.kv ? ` ${l.kv} kV` : ''}`, { className: 'tip' }).addTo(routeLayer)); }
        const sv = $('#pf-vp' + sfx); if (sv && b.vprofile) { sv.outerHTML = PV.cutSvg(b.vprofile, b, { id: 'pf-vp' + sfx }); PV.cursorOn(b, $('#pf-vp' + sfx), $('#pf-vpinfo' + sfx)); }
      } catch (e) { st.textContent = '⚠️ ' + (e.message || e); }
    });
    const pb = $('#pf-photo-box' + sfx);
    if (pb) pb.addEventListener('toggle', async () => {
      if (!pb.open || b.arrPhoto) return;
      const box = $('#pf-photo' + sfx); box.textContent = 'Chargement de la photo et des pistes (OpenStreetMap)…';
      try { b.arrPhoto = await PV.airfieldPhoto(b); box.innerHTML = `<img src="${b.arrPhoto.url}" alt="Photo du terrain ${esc(b.f.arr)}" style="width:100%;border-radius:6px">${b.arrPhoto.runway ? '' : '<br>Pistes non trouvées sur OpenStreetMap : pas de schéma de circuit.'}<br>Photo © Esri World Imagery · pistes © OpenStreetMap · schéma calculé (côté et altitude d\'après la VAC) : le circuit officiel est sur la VAC. Image reprise dans le PDF.`; }
      catch (e) { box.textContent = '⚠️ ' + (e.message || e); }
    });
    on('pf-fields', async () => {
      const st = $('#pf-fields-st' + sfx), out = $('#pf-fields-out' + sfx); st.textContent = 'Recherche OpenStreetMap…';
      try {
        b.fields = await PV.rescueFields(b); st.textContent = '';
        out.innerHTML = `<p class="meta">🌾 ${b.fields.length ? `${b.fields.length} champs (le plus grand par tranche de 5 NM, à moins de 1,5 NM de la route) : ${b.fields.map((x) => `${x.along.toFixed(0)} NM (${x.L} × ${x.W} m, ${x.d.toFixed(1)} NM)`).join(' · ')}` : 'aucun grand champ trouvé près de la route'}. Repérés sur OpenStreetMap (prairies, cultures) : clôtures, lignes électriques, pente et cultures hautes inconnues — à reconnaître en vol. Taille d'après le rectangle englobant.</p>`;
        if (routeLayer) b.fields.forEach((x) => L.circleMarker(x.c, { radius: 5, color: '#fff', weight: 1, fillColor: '#2ecc40', fillOpacity: .9 }).bindTooltip(`Champ ${x.L} × ${x.W} m (${esc(x.kind || '')}) — ${x.along.toFixed(0)} NM`, { className: 'tip' }).addTo(routeLayer));
        const sv = $('#pf-vp' + sfx); if (sv && b.vprofile) { sv.outerHTML = PV.cutSvg(b.vprofile, b, { id: 'pf-vp' + sfx }); PV.cursorOn(b, $('#pf-vp' + sfx), $('#pf-vpinfo' + sfx)); }
      } catch (e) { st.textContent = '⚠️ ' + (e.message || e); }
    });
    on('pf-gpx', () => PV.exportGpx(b));
    on('pf-send', (e) => PV.sendToApp(b, ($('#pf-app' + sfx) || {}).value, e.currentTarget));
    const appSel = $('#pf-app' + sfx); if (appSel) appSel.addEventListener('change', () => store.set('sendApp', appSel.value));
    on('pf-fpl', () => PV.exportFpl(b));
    on('pf-update', () => run(false));
    on('pf-knee', () => PV.kneeboard(b).catch((e) => { console.error(e); $('#pf-prog').textContent = 'Fiche de genou : ' + e.message; }));
    document.querySelectorAll('#pf-out [data-note]:not([data-b])').forEach((el) => (el.dataset.b = 1) && el.addEventListener('click', () => { const id = el.dataset.note, ta = document.getElementById('pf-note-' + id + sfx); const all = store.get('adnotes', {}); if (ta.value.trim()) all[id] = ta.value.trim().slice(0, 600); else delete all[id]; store.set('adnotes', all); el.textContent = 'Enregistré ✔'; }));
    document.querySelectorAll('#pf-out [data-propose]:not([data-b])').forEach((el) => (el.dataset.b = 1) && el.addEventListener('click', async () => { const id = el.dataset.propose, cfg = window.AWW_CONFIG || {}; if (!cfg.contact) return;
      const tarif = await window.AWW_ask(`Taxe d'atterrissage à ${id} (ex. « 12 € TTC, gratuit FFA ») :`, ''); if (tarif === null) return; const info = (await window.AWW_ask('Autre info utile (accueil, carburant, taxi, restaurant…) :', '')) || '';
      location.href = `mailto:${cfg.contact}?subject=${encodeURIComponent(`[Aéro Météo] Escale ${id}`)}&body=${encodeURIComponent(`Terrain : ${id}\nTaxe : ${tarif}\nInfo : ${info}\nRelevé : ${new Date().toISOString().slice(0, 10)}`)}`; }));
    ['pf-lmk1', 'pf-lmk2'].forEach((id) => on(id, (e) => { $('#pf-wps').value = e.target.dataset.wps; $('#pf-exit').value = 'none'; run(false); }));
    on('pf-routes', PV.compareRoutes);
    document.querySelectorAll('#pf-out [data-setalt]:not([data-b])').forEach((el) => (el.dataset.b = 1) && el.addEventListener('click', () => { if (b.stage && b.stage < b.nStages) { const st = ($('#pf-stalts').value || '').split(/\s+/); st[b.stage - 1] = el.dataset.setalt; $('#pf-stalts').value = st.join(' ').trim(); } else $('#pf-alt').value = el.dataset.setalt; run(false); }));
    on('pf-watch', (e) => PV.watchToggle(b.trip || [b], e.target));
    document.querySelectorAll('#pf-out [data-esc-mail]:not([data-b])').forEach((el) => (el.dataset.b = 1) && el.addEventListener('click', (e) => {
      e.preventDefault(); const id = el.dataset.escMail, m = A.escaleOf(id).mail_escale, t = A.pprText(id);
      location.href = `mailto:${m}?subject=${encodeURIComponent(t.subject)}&body=${encodeURIComponent(t.body)}`;
    }));
    on('pf-optleg', (e) => { $('#pf-legft').value = e.target.dataset.legft; run(false); });
    on('pf-optalt', (e) => { $('#pf-legft').value = ''; $('#pf-ft').value = e.target.dataset.ft; $('#pf-ft').dispatchEvent(new Event('change')); run(false); });
    on('pf-ics', () => PV.exportIcs(b));
    on('pf-gps', () => PV.flightMode(b.trip || [b]));
    on('pf-share', () => PV.shareFlight(sfx));
    on('pf-logit', (e) => {
      const trip = b.trip || [b];
      addLog(b.f.pil, { d: localInput(b.depT).slice(0, 10), n: trip.length, nu: trip.every((x) => x.night) ? trip.filter((x) => x.night.late && (nightAt(x.depT, ...x.legs[0].a) || {}).dark).length : undefined, i: false, reg: b.f.ac.reg, r: [trip[0].f.dep, ...trip.map((x) => x.f.arr)].join('-') });
      e.target.textContent = '📓 Ajouté au carnet ✔'; e.target.disabled = true;
    });
    on('pf-icao-copy', (e) => { navigator.clipboard.writeText(icaoRoute(b)).then(() => { e.target.textContent = 'Copié ✔'; }, () => { e.target.textContent = 'Copie impossible : sélectionner le texte'; }); });
    if (b.gramet && !b.gramet.err && $('#pf-gramet' + sfx)) PV.drawGramet($('#pf-gramet' + sfx), b.gramet, b);
    PV.bindProfile(b, sfx);
    PV.bindWhatIf(b, sfx);
    on('pf-gramet-big', () => {
      const cv = document.createElement('canvas'); cv.width = 1800; cv.height = 860; PV.drawGramet(cv, b.gramet, b);
      const w = window.open(''); if (w) { w.document.title = 'GRAMET ' + b.ids.join(' - '); w.document.body.style.margin = 0; const im = w.document.createElement('img'); im.src = cv.toDataURL('image/png'); im.style.width = '100%'; w.document.body.appendChild(im); }
    });
  }

  // ---------------------------------------------------------------- nuit aéronautique (6)
  // nuit aéronautique à l'instant t : après coucher + 30 min OU avant lever − 30 min (dates UTC : en France, minuit UTC tombe toujours de nuit).
  // night : début de la nuit en cours (coucher + 30 min de la veille si t est après minuit UTC)
  function nightAt(t, la, lo) {
    const st = sunTimes(new Date(+t), la, lo); if (!st) return null;
    const m30 = 30 * 6e4, before = +t < st.rise.getTime() - m30, ref = before ? sunTimes(new Date(+t - 864e5), la, lo) || st : st;
    return { night: new Date(ref.set.getTime() + m30), dark: before || +t > st.set.getTime() + m30 };
  }
  // NOTAM en vigueur (outils-vol.js) ; « SS PLUS30-SR MINUS30 » : seulement la nuit, si la position du terrain est connue
  function notamAt(n, when, id) {
    if (!window.AWW_outils.notamAt(n, when)) return false; const m = /^SS(?:\s*(PLUS|MINUS)\s*(\d+))?\s*-\s*SR(?:\s*(PLUS|MINUS)\s*(\d+))?$/.exec((n.d || '').trim()), a = m && id && A.aptByIcao[id], dec = (s, x) => (s ? (s === 'PLUS' ? 1 : -1) * x : 0);   // autre écriture (« SS-SR SAT SUN H24 ») : compté fermé
    return !a || [-60 - dec(m[3], m[4]), 0, 60 - dec(m[1], m[2])].some((k) => (nightAt(+when + k * 6e4, +a.la, +a.lo) || { dark: true }).dark);   // la nuit aéro commence à SS + 30 ; marge de 30 min
  }
  console.assert((() => { const a = nightAt(new Date('2026-06-21T00:30Z'), 43.38, -0.42), b = nightAt(new Date('2026-06-21T12:00Z'), 43.38, -0.42), c = nightAt(new Date('2026-06-20T21:00Z'), 43.38, -0.42);
    return a.dark && a.night.toISOString().startsWith('2026-06-20T20') && !b.dark && c.dark; })(), 'nightAt : arrivée après minuit UTC = nuit');
  function nightInfo(b) {
    const s = b.sun; if (!s) return null;
    const end = (b.legs[b.legs.length - 1] || {}).b, nE = end && nightAt(b.eta, end[0], end[1]);
    const night = nE ? nE.night : new Date(s.set.getTime() + 30 * 6e4), day = b.sunDep ? new Date(b.sunDep.rise.getTime() - 30 * 6e4) : null;
    // nuit aéronautique point par point (à l'endroit où l'on passe)
    const pts = b.legs.map((lg) => { const x = nightAt(lg.eto, lg.b[0], lg.b[1]); return { id: lg.to, eta: lg.eto, night: x ? x.night : null, dark: !!(x && x.dark) }; });
    const firstDark = pts.find((x) => x.dark);
    return { set: s.set, night, day, latestDep: new Date(night.getTime() - b.totMin * 6e4), late: nE ? nE.dark : b.eta > night, early: day && b.depT < day, depDark: (nightAt(b.depT, ...b.legs[0].a) || {}).dark, pts, firstDark };
  }
  function tripHtml(trip) {
    const cgCell = (cg, m) => { const st = trip[0].mb.status(cg, m); return cg == null ? '<span style="color:#ff9f0a">non calculé</span>' : `<span style="color:${st === 'ok' ? '#2ecc40' : st === 'unknown' ? '#ff9f0a' : '#ff6b6b'}">${Math.round(m)} kg · ${cg.toFixed(3)}${st === 'unknown' ? ' (enveloppe inconnue)' : ''}</span>`; };
    const rows = trip.map((b) => {
      const rem = b.loaded - b.totFuel, ok = b.loaded >= b.reqFuel;
      return `<tr><td>${b.stage}</td><td>${esc(b.f.dep)}→${esc(b.f.arr)}</td><td>${utc(b.depT)}</td><td>${utc(b.eta)}</td><td>${hhmm(b.totMin)}</td><td>${b.loaded} L</td><td>${b.totFuel} L</td>
        <td style="color:${ok ? '#2ecc40' : '#ff6b6b'}"><b>${Math.round(rem)} L</b></td><td>${b.night ? utc(b.night.latestDep) : '–'}</td>
        <td>${cgCell(b.mb.cg, b.mb.mass)}</td><td>${cgCell(b.mb.ldgCg, b.landMass)}</td></tr>`;
    }).join('');
    const totMin = trip.reduce((s, b) => s + b.totMin, 0), totFuel = trip.reduce((s, b) => s + b.totFuel, 0), totDist = trip.reduce((s, b) => s + b.totDist, 0);
    const last = trip[trip.length - 1];
    const warn = trip.filter((b) => b.night && b.night.early).map((b) => `Étape ${b.stage} : départ ${utc(b.depT)} avant le jour aéronautique (${utc(b.night.day)}).`).concat(trip.filter((b) => b.night && b.night.late).map((b) => `Étape ${b.stage} : arrivée ${utc(b.eta)} après la nuit aéronautique (${utc(b.night.night)}) — ${b.night.early ? 'départ et arrivée de nuit : attendre le jour aéronautique' : `décoller au plus tard à ${utc(b.night.latestDep)}`}.`)
      .concat(trip.filter((b) => (b.mb.cg != null && !b.mb.inEnv(b.mb.cg, b.mb.mass)) || (b.mb.ldgCg != null && !b.mb.inEnv(b.mb.ldgCg, b.landMass))).map((b) => `Étape ${b.stage} : centrage hors limites (${b.f.dep} → ${b.f.arr}).`))
      .concat(trip.filter((b) => b.loaded - b.totFuel < b.resFuel + (b.altLeg ? b.altLeg.fuel : 0)).map((b) => `Étape ${b.stage} : carburant restant à l'arrivée inférieur à dégagement + réserve finale — prévoir un avitaillement à ${b.f.dep}.`)));
    const notes = trip.filter((b) => b.fuelNote).map((b) => `<div class="${b.fuelNote.ok ? 'okk' : 'warn'}">⛽ Étape ${b.stage} — ${esc(b.fuelNote.txt)}</div>`).join('')
      + `<p class="meta">Dégagements : ${trip.map((b) => `étape ${b.stage} ${b.f.alt ? esc(b.f.alt) : 'aucun'}`).join(' · ')}.</p>`;
    return `<h4>Voyage en ${trip.length} étapes</h4>
      <table class="legs trip"><tr><th>#</th><th>Étape</th><th>Départ</th><th>Arrivée</th><th>Durée</th><th>À bord</th><th>Conso</th><th>Reste</th><th>Dernier déc.</th><th>Masse · centrage déc.</th><th>à l'atterr.</th></tr>${rows}
      <tr><th></th><th>Total</th><th></th><th></th><th>${hhmm(totMin)}</th><th></th><th>${totFuel} L</th><th></th><th></th><th></th><th></th></tr></table>
      <p class="meta">${totDist.toFixed(0)} NM · escale ${last.f.turn} min · ${last.f.refuel ? 'plein à chaque escale' : 'sans avitaillement aux escales'} · « Dernier déc. » = dernier décollage pour arriver avant la nuit aéronautique (coucher du soleil + 30 min).</p>
      ${notes}${warn.map((w) => `<div class="warn">${esc(w)}</div>`).join('') || '<div class="okk">Carburant, centrage et horaires compatibles sur toutes les étapes.</div>'}`;
  }
  window.addEventListener('aww-clear', () => { if (routeLayer) { map.removeLayer(routeLayer); routeLayer = null; } stopPick(); timeSlider(null); });
  // ---------- curseur horaire : départ simulé, avis VFR et vent à l'heure de passage de chaque point de la route (données de dayWx, sans nouvel appel)
  // points de la journée dans l'ordre du vol, avec leur décalage par rapport au départ
  function slidePts(trip) {
    const W = trip[0].dayWx; if (!W) return [];
    const by = (id) => W.pts.find((x) => x.id === id), t0 = trip[0].depT.getTime(), out = [];
    trip.forEach((b) => {
      const d0 = b.depT - t0, dur = b.eta - b.depT;
      if (b.stage === 1 || trip.length === 1) out.push({ pt: by(b.f.dep), off: d0 });
      [1 / 6, 2 / 6, 3 / 6, 4 / 6, 5 / 6].forEach((k) => out.push({ pt: by(`R${b.stage}-${k}`), off: d0 + dur * k }));
      out.push({ pt: by(b.f.arr), off: d0 + dur });
    });
    return out.filter((x) => x.pt);
  }
  console.assert((() => { const P = (id) => ({ id, p: [0, 0] }), trip = [{ stage: 1, f: { dep: 'A', arr: 'B' }, depT: new Date(0), eta: new Date(6e5), dayWx: { pts: [P('A'), P('B'), ...[1, 2, 3, 4, 5].map((k) => P(`R1-${k / 6}`))] } }];
    const r = slidePts(trip); return r.length === 7 && r[0].off === 0 && r[6].off === 6e5 && r[3].off === 3e5; })(), 'slidePts');
  let tsLayer = null;
  // grille autour de la route (≤ 56 points) : pluie, orage, vent au niveau de pression le plus proche de la croisière, heure par heure
  const gridLevel = (ft) => (ft <= 3500 ? 925 : ft <= 7000 ? 850 : 700);
  console.assert(gridLevel(2500) === 925 && gridLevel(5500) === 850 && gridLevel(9500) === 700, 'gridLevel');
  function gridDims(dLa, dLo, max = 56) {   // cellules à peu près carrées (en NM), au plus max points
    const r = dLo * Math.cos(rad(46)) / Math.max(.01, dLa); let ny = Math.max(2, Math.round(Math.sqrt(max / r))), nx = Math.max(2, Math.floor(max / ny));
    while (nx * ny > max) nx--; return [nx, ny];
  }
  console.assert((() => { const [nx, ny] = gridDims(1, 3); return nx * ny <= 56 && nx > ny; })(), 'gridDims');
  async function gridWx(trip) {
    const P = trip.flatMap((b) => b.pts), la = P.map((p) => p[0]), lo = P.map((p) => p[1]);
    const la0 = Math.min(...la) - .4, la1 = Math.max(...la) + .4, lo0 = Math.min(...lo) - .5, lo1 = Math.max(...lo) + .5, [nx, ny] = gridDims(la1 - la0, lo1 - lo0);
    const pts = []; for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) pts.push([la0 + (j + .5) * (la1 - la0) / ny, lo0 + (i + .5) * (lo1 - lo0) / nx]);
    const L0 = gridLevel(trip[0].f.ft), d0 = trip[0].depT.toISOString().slice(0, 10), d1 = trip[trip.length - 1].eta.toISOString().slice(0, 10);
    let d = await omFetch(`https://api.open-meteo.com/v1/forecast?latitude=${pts.map((p) => p[0].toFixed(2)).join(',')}&longitude=${pts.map((p) => p[1].toFixed(2)).join(',')}`
      + `&hourly=precipitation,weather_code,cape,wind_speed_${L0}hPa,wind_direction_${L0}hPa&wind_speed_unit=kn&timezone=UTC&start_date=${d0}&end_date=${d1}`);
    if (!Array.isArray(d)) d = [d];
    return { pts: pts.map((p, k) => ({ p, h: d[k].hourly })), dLa: (la1 - la0) / ny, dLo: (lo1 - lo0) / nx, L0 };
  }
  // couleur de la pluie (mm/h) et des orages, comme un radar
  const rainCol = (rr, storm) => (storm ? '#ff2d55' : rr >= 4 ? '#7b2ff7' : rr >= 1.5 ? '#2f6bff' : rr >= .4 ? '#3aa0ff' : rr >= .1 ? '#8fd3ff' : null);
  console.assert(rainCol(0, false) === null && rainCol(.2, false) === '#8fd3ff' && rainCol(5, false) === '#7b2ff7' && rainCol(0, true) === '#ff2d55', 'rainCol');
  // avion léger vu de dessus, nez vers le haut (le curseur horaire le tourne selon la route)
  const PLANE_SVG = '<svg width="30" height="30" viewBox="0 0 24 24" aria-hidden="true"><path d="M11 2.4h2l.5 4.6H22v3h-8.4l-.5 7.2H16v2h-3.3L12 21.6l-.7-2.4H8v-2h2.9l-.5-7.2H2V7h8.5z" fill="#fff" stroke="#0b2a44" stroke-width="1.3" stroke-linejoin="round"/></svg>';
  function timeSlider(trip) {
    document.getElementById('tslider')?.remove(); if (tsLayer) { map.removeLayer(tsLayer); tsLayer = null; }
    const P = trip ? slidePts(trip) : []; if (P.length < 2) return;
    const b0 = trip[0], dur = trip[trip.length - 1].eta - b0.depT, day = new Date(b0.depT); day.setHours(0, 0, 0, 0);
    const lo = 6 * 60, hi = Math.max(lo + 60, 20 * 60 - Math.ceil(dur / 6e4)), cur = Math.round((b0.depT - day) / 6e4 / 15) * 15;
    const el = document.createElement('div'); el.id = 'tslider'; el.className = 'glass';
    el.innerHTML = `<div class="ts-row"><b>Départ simulé</b><output id="ts-out"></output><button type="button" class="btn" id="ts-use" title="Recalculer la préparation avec cette heure">Utiliser</button><button type="button" class="btn" id="ts-play" title="Faire parcourir la route à l'avion, à l'heure choisie">Voir le vol</button><button type="button" class="icon-btn" id="ts-x" title="Fermer" aria-label="Fermer le curseur horaire">✕</button></div>
      <input type="range" id="ts-r" min="${lo}" max="${hi}" step="15" value="${Math.min(hi, Math.max(lo, cur))}" aria-label="Heure de départ simulée">
      <div class="ts-bar" id="ts-bar" aria-hidden="true"></div><p class="ts-why" id="ts-why"></p><p class="ts-why" id="ts-grid">Bouge le curseur pour afficher aussi la pluie et le vent sur la carte.</p>`;
    document.body.appendChild(el);
    tsLayer = L.layerGroup().addTo(map);
    const hm = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
    const at = (m) => P.map((x) => { const t = day.getTime() + m * 6e4 + x.off; return { ...x, t, w: PV.wxAt(x.pt, t) }; });
    // bande du haut : avis le plus défavorable de la route pour chaque départ possible
    $('#ts-bar').innerHTML = Array.from({ length: (hi - lo) / 15 + 1 }, (_, i) => { const r = at(lo + i * 15).map((x) => x.w).filter(Boolean); const lv = r.length ? Math.max(...r.map((w) => w.lv)) : null;
      return `<i style="background:${lv == null ? 'transparent' : PV.WXCOL[lv]}"></i>`; }).join('');
    let G = null, gLayer = L.layerGroup().addTo(tsLayer);
    const drawGrid = (m) => {   // pluie et vent à mi-parcours de l'heure choisie
      gLayer.clearLayers(); if (!G) return;
      const t = roundHour(new Date(day.getTime() + m * 6e4 + dur / 2));
      G.pts.forEach((g) => { const k = g.h.time.indexOf(t); if (k < 0) return;
        const rr = g.h.precipitation[k] || 0, wc = g.h.weather_code[k] || 0, storm = wc >= 95 || ((g.h.cape[k] || 0) >= 800 && rr >= 1), col = rainCol(rr, storm);
        if (col) L.rectangle([[g.p[0] - G.dLa / 2, g.p[1] - G.dLo / 2], [g.p[0] + G.dLa / 2, g.p[1] + G.dLo / 2]], { stroke: false, fillColor: col, fillOpacity: .32, interactive: false }).addTo(gLayer);
        const ws = g.h[`wind_speed_${G.L0}hPa`][k], wd = g.h[`wind_direction_${G.L0}hPa`][k]; if (ws == null || wd == null) return;
        L.marker(g.p, { interactive: false, icon: L.divIcon({ className: 'ts-wind', iconSize: [30, 30], iconAnchor: [15, 15],
          html: `<svg width="30" height="30" viewBox="0 0 30 30" style="transform:rotate(${(wd + 180) % 360}deg)"><path d="M15 25V7M10 12l5-5 5 5" fill="none" stroke="#0b2a44" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round"/><path d="M15 25V7M10 12l5-5 5 5" fill="none" stroke="${ws >= 30 ? '#ff9500' : '#fff'}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg><b>${Math.round(ws)}</b>` }) }).addTo(gLayer); });
      $('#ts-grid').textContent = `Carte : pluie / orages et vent à ~${{ 925: '2 500', 850: '5 000', 700: '10 000' }[G.L0]} ft (${G.L0} hPa) vers ${hm(Math.round((day.getTime() + m * 6e4 + dur / 2 - day) / 6e4))}, milieu du vol.`;
    };
    // grille chargée au premier mouvement du curseur seulement (≈ 55 appels Open-Meteo)
    let gLoad = null;
    const loadGrid = () => { if (gLoad) return; $('#ts-grid').textContent = 'Chargement de la pluie et du vent…';
      gLoad = gridWx(trip).then((g) => { G = g; drawGrid(+$('#ts-r').value); }).catch((e) => { $('#ts-grid').textContent = 'Pluie et vent sur la carte indisponibles (' + e.message + ').'; }); };
    const draw = () => {
      const m = +$('#ts-r').value, R = at(m); tsLayer.eachLayer((l) => { if (l !== gLayer) tsLayer.removeLayer(l); }); drawGrid(m);
      for (let i = 1; i < R.length; i++) { const lv = Math.max(R[i - 1].w ? R[i - 1].w.lv : 0, R[i].w ? R[i].w.lv : 0);
        // bande météo SOUS la route (calque à part, plus bas que les tracés) : par-dessus, elle délavait le trait magenta
        if (!map.getPane('wxband')) map.createPane('wxband').style.zIndex = 390;
        L.polyline([R[i - 1].pt.p, R[i].pt.p], { color: PV.WXCOL[lv], weight: 18, opacity: .5, interactive: false, pane: 'wxband' }).addTo(tsLayer); }
      R.forEach((x) => { if (!x.w) return; const w = x.w, d = w.ws >= 3 ? w.wd : null, len = Math.min(12, 4 + w.ws / 2.5);
        L.marker(x.pt.p, { icon: L.divIcon({ className: 'ts-mk', iconSize: [34, 34], iconAnchor: [17, 17],
          html: `<svg width="34" height="34" viewBox="0 0 34 34">${d != null ? `<g transform="rotate(${d} 17 17)"><path d="M17 11V${(11 - len).toFixed(1)}" stroke="#0b2a44" stroke-width="3.4" stroke-linecap="round"/><path d="M17 11V${(11 - len).toFixed(1)}" stroke="#fff" stroke-width="1.6" stroke-linecap="round"/></g>` : ''}<circle cx="17" cy="17" r="6.5" fill="${PV.WXCOL[w.lv]}" stroke="#fff" stroke-width="2"/>${w.storm ? '<text x="17" y="21" text-anchor="middle" font-size="9">⚡</text>' : ''}</svg>` }) })
          .bindTooltip(`${esc(x.pt.lbl)} · passage ${hm(Math.round((x.t - day) / 6e4))} (heure locale)<br>${esc(PV.WXTXT[w.lv])}${w.why.length ? ' : ' + esc(w.why.join(', ')) : ''}<br>vent ${Math.round(w.wd)}° ${Math.round(w.ws)} kt${w.gust >= 20 ? ` rafales ${Math.round(w.gust)}` : ''} · nuages bas ${w.low ?? '?'} %${w.base != null ? ` base ~${w.base} ft sol` : ''}`, { className: 'tip' }).addTo(tsLayer); });
      const ws = R.map((x) => x.w).filter(Boolean), lv = ws.length ? Math.max(...ws.map((w) => w.lv)) : 0, why = [...new Set(ws.flatMap((w) => w.why))];
      $('#ts-out').innerHTML = `<b style="color:${PV.WXCOL[lv]}">●</b> ${hm(m)} → ${hm(m + Math.round(dur / 6e4))} · ${esc(PV.WXTXT[lv])}`;
      $('#ts-why').textContent = why.slice(0, 4).join(', ') || 'météo seule : rien de signalé. Le verdict complet est dans « Mon vol ».';
    };
    // avion qui parcourt la route à l'heure choisie (6 s), avec l'heure de passage et la météo du point le plus proche
    let anim = null;
    const total = trip.reduce((x, b) => x + b.totDist, 0), still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const plane = L.marker(P[0].pt.p, { interactive: false, zIndexOffset: 900, icon: L.divIcon({ className: 'ts-plane', iconSize: [30, 30], iconAnchor: [15, 15], html: PLANE_SVG }) });
    const stop = () => { if (anim) cancelAnimationFrame(anim); anim = null; $('#ts-play').textContent = 'Voir le vol'; };
    const fly = () => {
      if (anim) { stop(); plane.remove(); draw(); return; }
      const m = +$('#ts-r').value, shift = day.getTime() + m * 6e4 - b0.depT.getTime(), R = at(m), t0 = performance.now(), D = still ? 1 : 6000;
      plane.addTo(tsLayer); $('#ts-play').textContent = 'Arrêter';
      const step = (now) => {
        const f = Math.min(1, (now - t0) / D); let along = f * total, b = trip[0];
        for (const x of trip) { b = x; if (along <= x.totDist) break; along -= x.totDist; }
        along = Math.min(along, b.totDist);
        const here = PV.routePosAt(b, along), hd = along < 1 ? bearing(here.p, PV.routePosAt(b, 1).p) : bearing(PV.routePosAt(b, along - 1).p, here.p), t = here.at.getTime() + shift;
        plane.setLatLng(here.p); const svg = plane.getElement() && plane.getElement().firstChild; if (svg) svg.style.transform = `rotate(${hd}deg)`;
        const near = R.reduce((a, x) => (Math.abs(x.t - t) < Math.abs(a.t - t) ? x : a), R[0]);
        $('#ts-why').textContent = `En vol ${hm(Math.round((t - day) / 6e4))} · ${Math.round(f * total)} / ${Math.round(total)} NM${near.w ? ` · ${PV.WXTXT[near.w.lv]}, vent ${String(Math.round(near.w.wd)).padStart(3, '0')}° ${Math.round(near.w.ws)} kt` : ''}`;
        anim = f < 1 ? requestAnimationFrame(step) : null;
        if (!anim) $('#ts-play').textContent = 'Revoir le vol';
      };
      anim = requestAnimationFrame(step);
    };
    $('#ts-play').addEventListener('click', fly);
    $('#ts-r').addEventListener('input', () => { stop(); loadGrid(); draw(); }); draw();
    $('#ts-x').addEventListener('click', () => { stop(); timeSlider(null); });
    $('#ts-use').addEventListener('click', () => { const t = new Date(day.getTime() + +$('#ts-r').value * 6e4), i = $('#pf-time'); if (!i) return; i.value = localInput(t); timeSlider(null); run(false); });
  }
  function drawTrip(trip) {
    if (routeLayer) map.removeLayer(routeLayer);
    routeLayer = L.layerGroup().addTo(map);
    trip.forEach((b) => PV.drawRoute(b, routeLayer, trip.length === 1 || b.stage === 1)); document.dispatchEvent(new Event('aww-route'));
    trip.forEach((b) => PV.activeZones(b).forEach((z) => L.polygon(z.poly, { color: z.col, weight: 2, fillColor: z.col, fillOpacity: .22, dashArray: z.sure ? null : '6 4' })
      .bindTooltip(`${esc(z.name)}<br>${esc(z.lim)}<br>${esc(z.why)}`, { sticky: true }).addTo(routeLayer)));
    const phone = innerWidth <= 700;   // route visible entre le panneau (gauche), la fiche (droite), la barre (haut) et le curseur horaire (bas)
    // marges = place réellement prise par le panneau et la fiche ouverts (360 px fixes laissaient la route sous le panneau de préparation)
    const box = (sel) => { const e = document.querySelector(sel), r = e && !e.hidden && e.getClientRects().length ? e.getBoundingClientRect() : null; return r && r.width ? r : null; };
    const side = ['#panel', '#detail'].map(box).filter(Boolean), mid = innerWidth / 2;   // la fiche (#detail) peut être à gauche ou à droite selon l'écran
    const left = Math.max(120, ...side.filter((r) => r.left + r.width / 2 < mid).map((r) => r.right + 30)), right = Math.max(60, ...side.filter((r) => r.left + r.width / 2 >= mid).map((r) => innerWidth - r.left + 30));
    const fit = innerWidth - left - right >= 260 ? [[left, 80], [right, 170]] : [[360, 80], [480, 170]];
    map.fitBounds(L.latLngBounds(trip.flatMap((b) => b.pts)).pad(0.1), { paddingTopLeft: phone ? [20, 170] : fit[0], paddingBottomRight: phone ? [20, 220] : fit[1], maxZoom: 10 });
  }

  // ================================================================== calculs
  // état du centrage : 'unknown' si le centrage n'est pas calculé (bras de levier manquants) ou si l'avion n'a pas d'enveloppe
  // (jamais « bon » par défaut : rien n'est vérifié), sinon 'ok' / 'out' selon l'enveloppe masse-centrage
  function cgStatus(cg, env, m) { return cg == null || !env ? 'unknown' : inPolyXY(cg, m, env) ? 'ok' : 'out'; }
  function massBalance(f) {
    const T = f.T, ac = f.ac, d = T.fuel.density;
    const rows = [
      ['Avion vide', ac.empty, ac.arm],
      ['Pilote', f.m1, T.arms.pilot],
      ['Copilote / pax avant', f.m2, T.arms.copilot],
      ['Passagers arrière', f.m3, T.arms.pax],
      ['Bagages', f.m4, ac.bagArm || T.arms.bag],
      [`Carburant ${T.fuel.tanks[0].name} (${f.fuel} L)`, f.fuel * d, T.fuel.tanks[0].arm],
    ];
    if (T.fuel.tanks[1] && f.aux) rows.push([`Carburant ${T.fuel.tanks[1].name} (${f.aux} L)`, f.aux * d, T.fuel.tanks[1].arm]);
    const mass = rows.reduce((s, r) => s + r[1], 0);
    const known = rows.every((r) => r[1] === 0 || typeof r[2] === 'number');
    const mom = known ? rows.reduce((s, r) => s + r[1] * (r[2] || 0), 0) : null;
    const env = T.envelope ? T.envelope.map(([arm, m]) => [arm, m]) : null;
    // centrage non calculable si des bras de levier manquent (avions ajoutés : à compléter avec le manuel de vol)
    const inEnv = (cg, m) => (cg == null || !env ? true : inPolyXY(cg, m, env));
    return { rows, mass, cg: known ? mom / mass : null, mom, inEnv, env, known, status: (cg, m) => cgStatus(cg, env, m) };
  }

  // ---------- branches : temps, carburant (1re branche : surplus de montée + roulage), dégagement et réserve finale ; sans réseau (testé dans tests/test_site.js)
  function legsPlan({ f, ids, pts, winds, legFt, depT, varDeg, safe, climb, altPt }) {
    const legs = [];
    let t = depT.getTime(), totDist = 0, totMin = 0, totFuel = 0;
    for (let i = 0; i < pts.length - 1; i++) {
      const dist = distNm(pts[i], pts[i + 1]), tc = bearing(pts[i], pts[i + 1]);
      const w = winds && winds[i] && winds[i].spd != null ? winds[i] : { dir: 0, spd: 0 };
      const { wca, gs } = windTriangle(tc, w, f.tas);
      const th = (tc + wca + 360) % 360;
      let min = Math.round(dist / gs * 60);
      let fuel = Math.round(min * f.ff / 60);
      if (i === 0) { min += climb.min; fuel += climb.fuel; }
      const ft = legFt ? legFt[i] : f.ft;
      if (i > 0 && legFt && ft > legFt[i - 1]) { const c = climbExtra(f.T, ft, legFt[i - 1], f.tas, f.ff); min += c.min; fuel += Math.max(0, c.fuel - TAXI_L); }   // remontée en route
      legs.push({ from: ids[i], to: ids[i + 1], a: pts[i], b: pts[i + 1], dist, tc, tm: (tc - varDeg + 360) % 360, th, hm: (th - varDeg + 360) % 360, wca, gs, min, fuel, wind: winds ? w : null, eto: new Date(t + min * 6e4), safe: safe && safe[i], ft });
      t += min * 6e4; totDist += dist; totMin += min; totFuel += fuel;
    }
    const eta = new Date(t);
    let altLeg = null;
    if (f.alt && altPt) {
      const bpt = pts[pts.length - 1], d = distNm(bpt, altPt);
      const tc = bearing(bpt, altPt);
      const min = Math.round(legMinutes(d, tc, winds && winds[winds.length - 1], f.tas)) + 2;   // vent de la dernière branche : le plus proche de l'arrivée
      altLeg = { to: f.alt, dist: d, tc, tm: (tc - varDeg + 360) % 360, min, fuel: Math.round(min * f.ff / 60) + 2 };
    }
    const resFuel = Math.round(f.res / 60 * f.ff);
    return { legs, eta, totDist, totMin, totFuel, altLeg, resFuel };
  }

  async function compute(f, userIds) {
    const userPts = userIds.map((id) => { const r = resolvePt(id); return [r.la, r.lo]; });
    PROJ_LAT = userPts.reduce((s, p) => s + p[0], 0) / userPts.length;
    const depT = new Date(f.time);
    if (isNaN(depT)) throw new Error('Heure de départ invalide.');
    if (!f._valley) { omFallback = null; metnoUsed = false; omOldest = 0; omStale = false; }
    const vacOf = (id) => (ETAT.VAC && ETAT.VAC.data && ETAT.VAC.data[id]) || null;
    const N = A.NOTAM || { fir: [], ad: {} };
    const horizon = (depT - Date.now()) / 864e5;

    // --- Zones à éviter (verticalement concernées)
    const acts = rtbaActivations(N.fir || []);
    const dayStart = Date.UTC(depT.getUTCFullYear(), depT.getUTCMonth(), depT.getUTCDate());
    const roughDur = userPts.slice(1).reduce((s, p, i) => s + distNm(userPts[i], p), 0) / f.tas * 3600e3;
    const t0 = depT.getTime() - 1800e3, t1 = depT.getTime() + roughDur * 1.3 + 1800e3;
    const zoneGround = new Map();   // zone -> relief max sous la zone (ft), null si le relief n'a pas pu être lu
    const vBounds = (z) => {
      const lo = parseAlt(z.lower), up = parseAlt(z.upper), g = zoneGround.get(z);
      return { lo, upFt: up === null ? 99999 : !/ASFC|AGL/i.test(z.upper) ? up : g === undefined ? up + 1500 : g === null ? 99999 : up + g };
    };
    const vOverlap = (z, ft = f.ft) => { const { lo, upFt } = vBounds(z); return (lo === null || lo <= ft + 500) && upFt >= ft - 500; };
    // écart vertical pour le texte des alertes : > 0 au-dessus de la zone, < 0 en dessous, 0 dedans (le calcul garde sa marge de 500 ft)
    const vGap = (z, ft) => { const { lo, upFt } = vBounds(z); return ft > upFt ? ft - upFt : lo !== null && ft < lo ? ft - lo : 0; };
    const rtbaW = (z) => { const key = z.id.replace(/\s/g, ''); return acts.filter((a) => a.zone === key).flatMap((a) => A.rtbaFenetres(a.slots, a.from, a.to, dayStart)); }, touche = (W, a, b) => W.some((w) => w.t0 < b && w.t1 > a);
    // zones temporaires des SUP AIP en vigueur le jour du vol (contour et limites lus dans le PDF) ; créneaux en UTC, réunis sur toute la période
    const supDay = depT.toISOString().slice(0, 10), supFin = new Date(t1).toISOString().slice(0, 10);
    // « Horaires d'été -01h00 » dans le SUP (z.ete) : créneaux décalés pendant l'heure d'été
    const summer = euSummer(depT.getTime()), supHours = (z) => (z.ete && summer ? z.hours.map((h) => h.map((x) => shiftHhmm(x, z.ete))) : z.hours);
    const supZones = (A.SUP || []).filter((s) => s.zones && s.zones.length).flatMap((s) => s.zones.map((z) => ({ z, on: z.hours.length ? supTouche(supHours(z), s.from, s.to, t0, t1) : null })).filter(({ on }) => on || ((!s.from || s.from <= supFin) && (!s.to || s.to >= supDay))).map(({ z, on }) => ({
      id: `SUP ${s.num}`, type: 'ZRT', name: z.name, lower: z.lower, upper: z.upper, poly: z.poly, rtba: false,
      rmk: `${s.title} — ${z.hours.length ? 'activable ' + supHours(z).map((h) => h.join('-')).join(', ') + ` UTC${z.ete && summer ? ' (horaires d\'été)' : ''}` : z.h24 ? 'activable H24' : 'horaires : voir le SUP'}`,
      sup: { num: s.num, url: s.url, active: on } })));
    const allZones = [...((ETAT.ZONES && ETAT.ZONES.data) || []), ...supZones];
    // sommet réel des zones limitées « au-dessus du sol » : relief le plus haut sous la zone (points du contour + centre), une requête pour toutes ;
    // relief illisible -> sommet inconnu, la zone est considérée comme gênante
    const aglZones = allZones.filter((z) => /ASFC|AGL/i.test(z.upper || '') && polyRouteDist(z.poly, userPts) <= 40);
    const aglPts = aglZones.map((z) => { const st = Math.max(1, Math.ceil(z.poly.length / 12)); return [...z.poly.filter((_, i) => i % st === 0), z.poly.reduce((c, p) => [c[0] + p[0] / z.poly.length, c[1] + p[1] / z.poly.length], [0, 0])]; });
    const aglEl = aglZones.length ? await elevations(aglPts.flat()).catch(() => null) : [];
    let aglK = 0;
    aglZones.forEach((z, i) => { const n = aglPts[i].length; zoneGround.set(z, aglEl ? Math.round(Math.max(0, ...aglEl.slice(aglK, aglK + n).map((x) => x || 0)) * 3.281) : null); aglK += n; });
    const obstacles = [];
    if (f.avoid !== 'none') {
      for (const z of allZones) {
        if (!vOverlap(z)) continue;
        if (polyRouteDist(z.poly, userPts) > 40) continue;
        if (z.type === 'P') obstacles.push({ z, why: 'zone interdite' });
        else if (f.avoid === 'p+rtba' && z.rtba && touche(rtbaW(z), t0, t1)) obstacles.push({ z, why: 'RTBA active' });
        else if (f.avoid === 'p+rtba' && z.sup && z.sup.active) obstacles.push({ z, why: `ZRT active (SUP ${z.sup.num})` });
        else if (f.avoid === 'easy' && ((z.rtba && touche(rtbaW(z), t0, t1)) || (z.sup && z.sup.active !== false)
          || (/^[RD]$/.test(z.type) && !z.rtba && zoneStatus(z, t0, t1, N.fir || []).st === 'active'))) obstacles.push({ z, why: z.sup ? 'ZRT' : z.rtba ? 'RTBA active' : 'zone active' });
      }
      // route « VFR facile » : contourne seulement ce qu'on ne peut pas survoler par-dessous : classe A, CTR et espaces C / D qui partent
      // du sol (≤ 1000 ft), hors ceux du départ et de l'arrivée ; les TMA à plancher se passent dessous (altitude optimale)
      if (f.avoid === 'easy') {
        const ends = [userPts[0], userPts[userPts.length - 1]];
        for (const s of (ETAT.ASP && ETAT.ASP.data) || []) {
          const low = (parseAlt(s.lower) ?? 0) <= 1000 || isAgl(s.lower);
          if (!(s.cls === 'A' || (/^[CD]$/.test(s.cls || '') && (s.kind === 'CTR' || low)))) continue;
          if (ends.some((p) => inPoly(p, s.poly)) || !vOverlap(s) || polyRouteDist(s.poly, userPts) > 15) continue;
          obstacles.push({ z: { ...s, id: s.name, name: `(classe ${s.cls})`, type: s.kind || 'TMA' }, why: `classe ${s.cls}`, comfort: s.cls !== 'A' });
        }
      }
    }
    const directNm = userPts.slice(1).reduce((t, p, i) => t + distNm(userPts[i], p), 0);
    const mg = f.avoid === 'easy' ? 1 : 2;   // route facile : on longe le bord à 1 NM
    let routed = obstacles.length ? avoidRoute(userPts, userIds, obstacles, mg) : { pts: userPts, ids: userIds, detours: [], near: [] };
    // détour plafonné : au-delà de max(8 NM, 12 %), on renonce aux contournements « de confort » (CTR, C / D), les plus grands d'abord
    const lenOf = (r) => r.pts.slice(1).reduce((t, p, i) => t + distNm(r.pts[i], p), 0), cap = Math.max(8, directNm * 0.12), kept = [];
    let obs = obstacles.slice();
    while (f.avoid === 'easy' && lenOf(routed) - directNm > cap && obs.some((o) => o.comfort)) {
      const big = obs.filter((o) => o.comfort).sort((x, y) => y.z.poly.length - x.z.poly.length)[0];
      kept.push(big.z.id); obs = obs.filter((o) => o !== big);
      routed = obs.length ? avoidRoute(userPts, userIds, obs, mg) : { pts: userPts, ids: userIds, detours: [], near: [] };
    }
    if (f.avoid === 'easy') nameDetours(routed, obs, Object.entries((VFR && VFR.data) || {}).flatMap(([ad, l]) => l.filter((v) => !/HEL|hélicoptère|réservé/i.test(v.desc))
      .map((v) => ({ tok: `${ad.slice(2)}-${v.id}`, p: [v.la, v.lo], desc: v.desc }))), (ETAT.LANDM && ETAT.LANDM.towns) || []);
    const pts = routed.pts, ids = routed.ids;
    const adIds = [...new Set([...userIds, f.alt].filter((id) => id && A.aptByIcao[id]))];
    // variation magnétique lue sur les VAC du départ et de l'arrivée ; aucune VAC : 0 et caps VRAIS, dit dans les alertes et le PDF
    const varVals = [vacOf(f.dep), vacOf(f.arr)].map((x) => x && x.var).filter((x) => typeof x === 'number');
    const varKnown = varVals.length > 0, varDeg = varKnown ? varVals.reduce((a, b) => a + b, 0) / varVals.length : 0;

    // --- Vent en altitude
    // altitudes par branche (1re étape seulement, si leur nombre correspond aux branches de la route calculée)
    const lf = (f.legft || '').split(/[\s,;→>-]+/).filter(Boolean).map(Number), legFt = lf.length === pts.length - 1 && lf.every((x) => x >= 500 && x <= 12500) ? lf : null;
    const legftNon = lf.length && !legFt ? `Altitudes par branche non utilisées : ${lf.length !== pts.length - 1 ? `${lf.length} donnée${lf.length > 1 ? 's' : ''} pour ${pts.length - 1} branche${pts.length > 2 ? 's' : ''} (contournements compris)` : 'chacune doit être un nombre entre 500 et 12500 ft'}. Tout est calculé à ${f.ft} ft.` : null;
    // une zone se juge à l'altitude de la branche qui la touche ; plusieurs branches : la pire
    const vZone = (z) => { const L = legFt ? [...new Set(legFt.filter((_, i) => polyRouteDist(z.poly, [pts[i], pts[i + 1]]) === 0))] : []; return (L.length ? L : [f.ft]).map((ft) => ({ ft, below: vOverlap(z, ft), gap: vGap(z, ft) })).sort((x, y) => y.below - x.below || Math.abs(x.gap) - Math.abs(y.gap))[0]; };
    const mids = []; for (let i = 0; i < pts.length - 1; i++) mids.push([(pts[i][0] + pts[i + 1][0]) / 2, (pts[i][1] + pts[i + 1][1]) / 2]);
    let winds = null, windErr = null;
    if (horizon < -1 || horizon > 15) windErr = 'Vent non disponible pour cette date (prévisions à 16 jours).';
    else {
      const times = []; let accD = 0;
      for (let i = 0; i < pts.length - 1; i++) { const dd = distNm(pts[i], pts[i + 1]); times.push(new Date(depT.getTime() + (accD + dd / 2) / f.tas * 3600e3)); accD += dd; }
      try {   // altitudes par branche : un tirage de vent par altitude (même requête Open-Meteo, en cache)
        winds = await windsAloft(mids, f.ft, times);
        for (const a of new Set(legFt || [])) if (a !== f.ft) { const w = await windsAloft(mids, a, times); legFt.forEach((x, i) => { if (x === a) winds[i] = w[i]; }); }
      } catch (e) { windErr = 'Vent en altitude indisponible (' + e.message + ').'; } }

    // --- Relief : altitude de sécurité par branche (relief max ±5 NM + 1000 ft)
    let safe = null, elevErr = null, profile = [], reliefGros = false;
    try {
      const samples = [], owner = [], centre = [];
      let accNm = 0;
      for (let i = 0; i < pts.length - 1; i++) {
        const dst = distNm(pts[i], pts[i + 1]), tc = bearing(pts[i], pts[i + 1]);
        const n = Math.max(2, Math.ceil(dst / 3));
        for (let k = 0; k <= n; k++) {
          const c = destPt(pts[i], tc, dst * k / n);
          for (const off of [-5, -2.5, 0, 2.5, 5]) { if (!off) centre.push({ j: samples.length, along: accNm + dst * k / n, p: c }); samples.push(off ? destPt(c, tc + 90, off) : c); owner.push(i); }
        }
        accNm += dst;
      }
      const fin = await reliefFin(pts).catch((e) => { console.warn('relief fin indisponible', e); return null; });
      if (fin) { profile = fin.profile; safe = fin.max; }
      else {   // secours Open-Meteo, un appel par point : cinq points tous les 3 NM seulement, un sommet peut passer entre deux
        const el = await elevations(samples); reliefGros = true;
        profile = centre.map((c) => ({ along: c.along, p: c.p, ft: Math.round((el[c.j] || 0) * 3.281) }));
        safe = pts.slice(1).map(() => 0);
        el.forEach((m, j) => { if (m != null) safe[owner[j]] = Math.max(safe[owner[j]], m * 3.281); });
      }
      safe = safe.map((maxFt) => ({ terrain: Math.round(maxFt), alt: Math.ceil((maxFt + 1000) / 100) * 100 }));
      if (reliefGros) elevErr = 'Relief lu tous les 3 NM seulement (source de secours) : un sommet peut manquer, vérifie l\'altitude de sécurité sur la carte.';
    } catch (e) { elevErr = 'Relief indisponible (' + e.message + ') : altitude de sécurité, espaces traversés et classe A à vérifier sur la carte.'; }

    // --- Branches (1re branche : surplus de montée + roulage)
    const elevOf = (id) => { const v = vacOf(id), a = A.aptByIcao[id]; return v && v.alt != null ? v.alt : (a && +a.elev) || 0; };
    const climb = climbExtra(f.T, legFt ? legFt[0] : f.ft, elevOf(f.dep), f.tas, f.ff);
    const altPt = f.alt && A.aptByIcao[f.alt] ? [A.aptByIcao[f.alt].la, A.aptByIcao[f.alt].lo] : null;
    const { legs, eta, totDist, totMin, totFuel, altLeg, resFuel } = legsPlan({ f, ids, pts, winds, legFt, depT, varDeg, safe, climb, altPt });
    let reqFuel = totFuel + (altLeg ? altLeg.fuel : 0) + resFuel;
    const loaded = f.fuel + f.aux;

    // --- Espaces aériens traversés + fréquences par branche
    const aspAll = (ETAT.ASP && ETAT.ASP.data) || [];
    for (const lg of legs) {
      const n = Math.max(2, Math.ceil(lg.dist / 1.5)), seen = new Map();
      for (let k = 0; k <= n; k++) {
        const p = destPt(lg.a, lg.tc, lg.dist * k / n);
        for (const s of aspAll) {
          if (seen.has(s)) continue;
          const lo = parseAlt(s.lower), up = parseAlt(s.upper);
          const isFirst = lg === legs[0] && k <= 1, isLast = lg === legs[legs.length - 1] && k >= n - 1;
          const vert = (lo === null || lo <= lg.ft + 300 || ((isFirst || isLast) && s.kind === 'CTR')) && (up === null || up + (/AGL|ASFC/i.test(s.upper) ? 1500 : 0) >= lg.ft - 300 || ((isFirst || isLast) && s.kind === 'CTR'));
          if (!vert) continue;
          if (inPoly(p, s.poly)) seen.set(s, k / n);
        }
      }
      lg.airspaces = [...seen.entries()].sort((x, y) => x[1] - y[1]).map(([s]) => s);
      // espaces dont le plancher est juste au-dessus (risque d'y pénétrer en montée)
      lg.ceilings = aspAll.filter((s) => !seen.has(s) && s.kind !== 'SIV' && polyRouteDist(s.poly, [lg.a, lg.b]) === 0)
        .map((s) => ({ s, lo: parseAlt(s.lower) })).filter((x) => x.lo !== null && x.lo > lg.ft && x.lo - lg.ft <= 1500)
        .sort((x, y) => x.lo - y.lo).slice(0, 3).map((x) => x.s);
    }

    // --- Météo
    const wxNear = Object.values(A.metars).map((m) => ({ m, r: routeDist([m.lat, m.lon], pts) }))
      .filter((x) => x.r.d <= f.cor + 15 && !adIds.includes(x.m.icaoId)).sort((a, b) => a.r.along - b.r.along);
    const nearestMetar = (id) => {
      const a = A.aptByIcao[id];
      return Object.values(A.metars).map((m) => ({ m, d: distNm([a.la, a.lo], [m.lat, m.lon]) })).sort((x, y) => x.d - y.d)[0];
    };
    const wx = adIds.map((id) => ({ id, metar: A.metars[id], taf: A.tafs[id], near: A.metars[id] ? null : nearestMetar(id) }));

    // --- NOTAM
    const T1 = eta.getTime() + 3600e3 + (altLeg ? altLeg.min * 6e4 : 0), T0 = depT.getTime() - 3600e3;
    const overlaps = (n) => (!n.from || Date.parse(n.from) <= T1) && (isNaN(Date.parse(n.to)) || Date.parse(n.to) >= T0);
    const adNotams = adIds.map((id) => ({ id, list: (N.ad[id] || []).filter(overlaps) }));
    const ceil = Math.max(f.ft, ...(legFt || [])) / 100 + 15, enroute = [], general = [], obst = [];
    for (const n of N.fir || []) {
      if (n.la == null || !overlaps(n) || /RTBA/.test(n.e || '')) continue;
      if (n.lower != null && n.lower > ceil) continue;
      const r = routeDist([n.la, n.lo], pts);
      if (r.d - (n.r || 0) > f.cor) continue;
      if ((n.r || 0) >= 100) general.push(n);
      else if ((n.q || '')[0] === 'O') obst.push({ n, along: r.along, d: r.d });
      else enroute.push({ n, along: r.along, d: r.d });
    }
    enroute.sort((a, b) => a.along - b.along); obst.sort((a, b) => a.along - b.along);

    // --- SUP AIP
    const flightDay = depT.toISOString().slice(0, 10);
    const sups = (A.SUP || []).filter((s) => ((!s.from || s.from <= flightDay) && (!s.to || s.to >= flightDay)) || supZones.some((z) => z.sup.num === s.num))
      .map((s) => ({ s, d: Math.min(...s.places.map((p) => routeDist([p.la, p.lo], pts).d), Infinity) }))
      .filter((x) => x.d <= f.cor + 10).sort((a, b) => a.d - b.d);

    // --- Zones P/R/D + AZBA sur la route finale
    const zones = [];
    for (const z of allZones) {
      const d = polyRouteDist(z.poly, pts);
      if (d > f.cor) continue;
      zones.push({ z, d, crossed: d === 0, ...vZone(z), noGround: /ASFC|AGL/i.test(z.upper || '') && zoneGround.get(z) === null, act: /^[RD]$/.test(z.type) && !z.rtba ? zoneStatus(z, t0, t1, N.fir || []) : null });
    }
    zones.sort((a, b) => (a.z.type + a.z.id).localeCompare(b.z.type + b.z.id));
    const rtba = zones.filter((x) => x.z.rtba).map((x) => {
      const W = rtbaW(x.z), slots = [...new Set(W.filter((w) => w.k === 0 || (w.t0 < T1 && w.t1 > T0)).map((w) => w.s))];   // ceux du jour, et de la veille ou du lendemain s'ils touchent le vol
      return { ...x, slots, conflict: touche(W, T0, T1), pendant: touche(W, depT.getTime() - 18e5, eta.getTime() + 18e5) };
    });
    const azbaKnown = Math.abs(horizon) < 1.5 && acts.some((a) => A.rtbaFenetres(a.slots, a.from, a.to, dayStart).some((w) => w.k === 0 || (w.t0 < T1 && w.t1 > T0)));   // publiés pour CE jour, pas seulement pour la veille

    zones.forEach((x) => { x.hors = x.z.rtba ? azbaKnown && !(rtba.find((r) => r.z === x.z) || {}).conflict : x.z.sup ? x.z.sup.active === false : !!x.act && x.act.st === 'inactive'; });   // sans activité pendant le vol : pas d'alerte près du départ ou de l'arrivée (conflictsOf)

    // --- Terrains : briefing départ / arrivée
    // réserve météo : +x % du carburant d'étape si vent de face moyen > 15 kt ou météo en route marginale
    const wxRoute = await PV.routeWeather(pts, legs, depT, f.ft).catch((e) => ({ err: e.message }));
    const ens = horizon <= 14 && wxRoute && wxRoute.pts && wxRoute.pts.length ? await PV.ensembleProb(wxRoute.pts).catch((e) => ({ err: e.message })) : null;
    const conf = horizon <= 10 && wxRoute && wxRoute.pts && wxRoute.pts.length ? await PV.modelConfidence(wxRoute.pts, f.ft).catch((e) => ({ err: e.message })) : null;
    const aq = horizon < 4 && wxRoute && wxRoute.pts ? await PV.airQuality(wxRoute.pts).catch((e) => { console.warn('qualité de l\'air', e); return null; }) : null;
    const head = totDist ? legs.reduce((s, lg) => s + (lg.wind ? lg.wind.spd * Math.cos(rad(lg.wind.dir - lg.tc)) : 0) * lg.dist, 0) / totDist : 0;
    const wxWhy = [head > 15 && `vent de face moyen ${Math.round(head)} kt`, wxRoute && wxRoute.worst >= 1 && `météo « ${PV.WXTXT[wxRoute.worst]} »`].filter(Boolean);
    const wxRes = f.wxres > 0 && wxWhy.length ? { L: Math.ceil(totFuel * f.wxres / 100), why: wxWhy, pct: f.wxres } : null;
    if (wxRes) reqFuel += wxRes.L;
    const sun = sunTimes(eta, pts[pts.length - 1][0], pts[pts.length - 1][1]);
    const sunDep = sunTimes(depT, pts[0][0], pts[0][1]);
    const mb = massBalance(f);
    const landMass = mb.mass - totFuel * f.T.fuel.density;
    // centrage à l'atterrissage : carburant consommé pris dans le réservoir principal
    mb.ldgCg = mb.cg == null ? null : (mb.mom - totFuel * f.T.fuel.density * f.T.fuel.tanks[0].arm) / landMass;
    const fcList = [[f.dep, depT], [f.arr, eta], ...(f.alt ? [[f.alt, eta]] : [])];
    const fc = await surfaceForecast(fcList).catch((e) => { console.warn('prévision au sol', e); return []; });
    const [pistesOA, profils] = await Promise.all([A.pistes().catch(() => null), A.profils()]);
    const terrain = (id, role) => {
      const v = vacOf(id), a = A.aptByIcao[id];
      const w = wx.find((x) => x.id === id);
      const m0 = (w && w.metar) || (w && w.near && w.near.m) || null, vieux = !!(m0 && m0.obsTime && Date.now() - m0.obsTime * 1000 > METAR_VIEUX), m = vieux ? null : m0;   // METAR de plus de 90 min : jamais le vent ni la température du moment
      // vol dans les 2 h : METAR ; plus tard (ou sans METAR) : prévision Open-Meteo à l'heure du décollage / de l'arrivée
      const when = role === 'DÉPART' ? depT : eta, soon = Math.abs(when - Date.now()) < 2 * 3600e3;
      const p = fc[{ 'DÉPART': 0, 'ARRIVÉE': 1, 'DÉGAGEMENT': 2 }[role]], useFc = !!p && (!soon || !m);
      const wdir = useFc ? p.wdir : m && m.wdir !== 'VRB' ? +m.wdir : null, wspd = useFc ? p.wspd : m ? m.wspd : null;
      const rw = runwayFor(v, wdir, wspd);
      const noir = !!(a && (nightAt(when, a.la, a.lo) || {}).dark), oa = (pistesOA || {})[id], lon = (q) => { const { len: l, toda: a = l, lda: b = l } = pisteDe(v, q, oa, noir); return distMin(a, b) || 0; };
      // vent sans direction (VRB, calme) : la piste la plus longue ; aucun vent connu : la plus courte
      if (rw && wdir == null) rw.best = rw.all.reduce((x, y) => ((wspd == null ? lon(y.qfu) < lon(x.qfu) : lon(y.qfu) > lon(x.qfu)) ? y : x));
      const { len, grass, doute, toda = len, lda = len, nom, nuit } = pisteDe(v, rw && rw.best.qfu, oa, noir), decl = !!nom;   // decl : distances déclarées lues dans la VAC
      const elev = elevOf(id);
      const tIsa = 15 - 2 * elev / 1000, temp = useFc && p.temp != null ? p.temp : m && m.temp != null ? m.temp : tIsa;
      const pa = elev + (!useFc && m && m.altim ? (1013.25 - m.altim) * 27 : 0), da = Math.round((pa + 118.8 * (temp - (15 - 2 * pa / 1000))) / 100) * 100;
      // tableaux du manuel en altitude-pression (à vérifier dans le manuel de vol) : on garde la plus haute des deux, jamais une distance raccourcie par un QNH fort
      const zp = Math.max(elev, Math.round(pa));
      const factor = (1 + 0.10 * zp / 1000) * (1 + 0.10 * Math.max(0, temp - tIsa) / 10);
      const base = f.T.takeoff ? (grass ? (f.T.takeoff.grass || f.T.takeoff.hard * 1.15) : f.T.takeoff.hard) : null;
      // vent : rien si VRB ; vent de face compté seulement avec le METAR d'un vol dans les 2 h (prévision : seule la pénalité de vent arrière reste)
      const head0 = wdir != null && rw ? rw.best.head || 0 : 0;
      const pc = { elev: zp, temp, grass, head: soon && !useFc ? head0 : Math.min(0, head0), mass: role === 'DÉPART' ? mb.mass : landMass };
      const pente = A.pente(profils[id], nom, len), enPente = (d, k) => (d ? Math.round(d * A.facteurPente(pente, k) / 10) * 10 : d);   // inconnue : null, dite dans le résultat
      const tod = enPente(f.T.takeoff && f.T.takeoff.table ? perfDist(f.T.takeoff.table, pc) : base ? Math.round(base * factor / 10) * 10 : null, 'tod');
      const ldg = enPente(f.T.landing && f.T.landing.table ? perfDist(f.T.landing.table, pc) : null, 'ldg');
      const cons = classifyConsignes(v);
      return { id, role, a, v, m: m0, vieux: vieux && soon, rw, len, grass, doute, decl, nom, toda, lda, nuit, pente, elev, zp, temp, tempIsa: !(useFc && p.temp != null) && !(m && m.temp != null), da, wdir, wspd, gust: useFc ? p.gust : m ? m.wgst : null, wxSrc: useFc || vieux ? 'prévision' : 'METAR', when, tod, ldg, factor, cons, infos: infosVac(v), notams: (adNotams.find((x) => x.id === id) || {}).list || [] };
    };
    const depInfo = terrain(f.dep, 'DÉPART'), arrInfo = terrain(f.arr, 'ARRIVÉE'), altInfo = f.alt ? terrain(f.alt, 'DÉGAGEMENT') : null;

    const cams = (id) => {
      const a = A.aptByIcao[id];
      return A.SOURCES.filter((s) => s.t === 'cam').map((s) => ({ s, d: distNm([a.la, a.lo], [s.la, s.lo]) * 1.852 })).filter((x) => x.d <= 15).sort((x, y) => x.d - y.d).slice(0, 5);
    };

    const res = {
      f, userIds, userPts, ids, pts, detours: routed.detours, near: routed.near, obstacles, legs, climb, totDist, totMin, totFuel, eta, depT, altLeg, resFuel, reqFuel, loaded,
      sun, sunDep, varDeg, varKnown, winds, windErr, elevErr, wxFallback: omFallback, wxMetno: metnoUsed,
      dataAt: { metar: ((A.metars[f.dep] || {}).obsTime || 0) * 1000, metarId: f.dep, taf: Date.parse((A.tafs[f.arr] || {}).issueTime || '') || 0, tafId: f.arr,
        notam: Date.parse((A.NOTAM || {}).generated || '') || 0, sup: Date.parse(A.SUPGEN || '') || 0, calc: omOldest || Date.now(), copy: omStale }, wx, wxNear, adNotams, enroute, general, obst, sups, zones, rtba, azbaKnown,
      mb, landMass, depInfo, arrInfo, altInfo, cams: { dep: cams(f.dep), arr: cams(f.arr) },
      profile, mids, depElev: elevOf(f.dep), wxRoute, conf, ens, aq, wxRes, directNm, avoided: [...new Set(routed.detours.map((d) => d.around))], crossedOk: kept,
      vprofile: PV.verticalProfile(profile, (ETAT.ASP && ETAT.ASP.data) || [], zones, (sg) => PV.ftsEntre(legs, f.ft, sg.from, sg.to)),
      legftNon, generated: new Date(), notamGenerated: N.generated, vacCycle: ETAT.VAC && ETAT.VAC.cycle, aspSource: ETAT.ASP && ETAT.ASP.source,
    };
    PV.applyRes(res); PV.ajusteSecu(res);
    // route facile en montagne : si la base des nuages passe sous l'altitude de sécurité, on cherche un passage plus bas par les vallées
    const lowWx = !f._valley && f.avoid === 'easy' && wxRoute && wxRoute.pts
      ? wxRoute.pts.filter((x) => x.low >= 50 && x.baseAmsl != null && legs[x.leg] && legs[x.leg].safe && legs[x.leg].safe.terrain >= 1500 && legs[x.leg].safe.alt > x.baseAmsl) : [];
    if (lowWx.length && res.vprofile) {
      const k = userPts.slice(1).reduce((m, p, i) => (distNm(userPts[i], p) > distNm(userPts[m], userPts[m + 1]) ? i : m), 0);   // branche principale (hors points d'entrée / sortie)
      const vr = await PV.valleyRoute(userPts[k], userPts[k + 1]).catch(() => null);
      if (vr && vr.pts.length && vr.maxFt < res.vprofile.maxTer - 500) {
        const vids = vr.pts.map(pointVallee);
        const alt = await compute({ ...f, _valley: true }, [...userIds.slice(0, k + 1), ...vids, ...userIds.slice(k + 1)]).catch(() => null);
        if (alt && alt.vprofile && alt.vprofile.maxTer < res.vprofile.maxTer - 500 && alt.totDist <= res.totDist * 1.4) {
          return Object.assign(alt, { userPts, directNm, valley: { base: Math.min(...lowWx.map((x) => x.baseAmsl)), from: res.vprofile.maxTer, to: alt.vprofile.maxTer, nm: res.totDist } });
        }
      }
    }
    return res;
  }

  // ================================================================== AZBA (4) et vol montagne (5)
  function azbaHtml(b) {
    if (!b.rtba.length) return '';
    return `<h4>AZBA — zones RTBA à proximité</h4>
      ${b.rtba.map((r) => `<div class="${r.conflict && r.crossed ? 'warn' : 'okk'}"><b>${esc(r.z.id)} ${esc(r.z.name)}</b> (${esc(r.z.lower)} – ${esc(r.z.upper)}) ${r.crossed ? '· <b>traversée</b>' : `· à ${r.d.toFixed(0)} NM`}<br>
        ${r.slots.length ? `Créneaux ${esc(r.slots.join(', '))} UTC${r.conflict ? ' — <b>active pendant le vol</b>' : ''}` : 'Aucun créneau publié pour cette date'}</div>`).join('')}
      <p class="meta">Les créneaux AZBA du lendemain sont publiés la veille (en fin d'après-midi) : ${b.azbaKnown && (b.depT.toISOString().slice(0, 10) <= new Date().toISOString().slice(0, 10) || b.rtba.some((r) => r.slots.length)) ? 'créneaux publiés pris en compte.' : '<b>pas encore publiés pour cette date</b> — mettre à jour le briefing la veille au soir (bouton 📅 Rappels).'}
        Consulter <a href="https://sofia-briefing.aviation-civile.gouv.fr/" target="_blank" rel="noopener" style="color:var(--link)">SOFIA-Briefing</a> (rubrique AZBA).</p>`;
  }
  // Cols et passages des Pyrénées : nom, altitude (m), position. Position OpenStreetMap, altitude contrôlée une par une avec le relief de l'IGN (écart de 30 m au plus, la plus haute est gardée ;
  // Ibañeta, en Espagne, où le relief IGN est grossier : altitude OpenStreetMap). Ports de Monrepós et de Cotefablo, col d'Ares : relief non contrôlable, absents.
  const COLS = [
    ['Col de Lizarrieta', 443, 43.2606, -1.6191], ["Col d'Ispéguy", 672, 43.1757, -1.4021], ['Col de Burdincurutcheta', 1092, 43.0308, -1.3653],
    ["Col d'Ibañeta (Roncevaux)", 1057, 43.0197, -1.324], ['Col de Bagargui', 1327, 43.0381, -1.0267], ["Col d'Osquich", 502, 43.2006, -1.0003],
    ['Col de la Pierre-Saint-Martin', 1766, 42.969, -0.7683], ['Col de Lie', 602, 43.06, -0.6932], ['Col du Somport', 1632, 42.7958, -0.5248],
    ['Col de Marie-Blanque', 1035, 43.0705, -0.5075], ['Col du Pourtalet', 1794, 42.8059, -0.4185], ["Col d'Aubisque", 1709, 42.9766, -0.3398],
    ['Col du Soulor', 1474, 42.9606, -0.2611], ['Col de Couraduque', 1367, 42.9913, -0.2031], ['Port de Boucharo (Gavarnie)', 2273, 42.7039, -0.0641],
    ['Col de Pierrefitte', 2468, 42.8311, 0.0697], ['Col du Tourmalet', 2116, 42.9084, 0.1453], ["Port d'Ourdissetou", 2403, 42.6795, 0.2856],
    ["Hourquette d'Ancizan", 1566, 42.8999, 0.3058], ["Col d'Aspin", 1489, 42.9423, 0.3274], ["Col d'Azet", 1580, 42.7919, 0.381],
    ['Col de Peyresourde', 1569, 42.8023, 0.4631], ['Port de Balès', 1756, 42.8742, 0.5006], ['Port de Vénasque', 2457, 42.6928, 0.641],
    ['Col du Portillon', 1296, 42.7691, 0.6601], ['Col des Ares', 798, 42.9909, 0.6938], ['Col de Menté', 1349, 42.9193, 0.7618],
    ["Col de Portet-d'Aspet", 1070, 42.9448, 0.8537], ['Port de la Bonaigua', 2102, 42.6635, 0.9825], ['Col de la Core', 1395, 42.8589, 1.105],
    ['Port de Salau', 2086, 42.7395, 1.1305], ['Col de Latrape', 1111, 42.7955, 1.314], ["Col d'Agnes", 1570, 42.794, 1.3741],
    ['Port de Lers', 1517, 42.8064, 1.4116], ['Port de Cabús', 2311, 42.5464, 1.4197], ['Col de Port', 1250, 42.899, 1.4528],
    ["Port d'Envalira", 2408, 42.5402, 1.7194], ['Col de Puymorens', 1916, 42.5596, 1.8108], ['Col de Tosses', 1797, 42.336, 1.9911],
    ['Port de Pailhères', 2001, 42.7336, 1.9925], ['Col de la Perche', 1579, 42.4965, 2.0923], ['Col du Pradel', 1680, 42.7478, 1.9392],
    ['Col de la Quillane', 1714, 42.5488, 2.1137], ['Col de Jau', 1506, 42.6879, 2.2507], ['Col de Mantet', 1760, 42.4813, 2.314],
    ['Col de Panissars (Le Perthus)', 325, 42.4545, 2.8576], ['Col de Banyuls', 357, 42.4501, 3.0541],
  ];
  // cols des autres massifs (data/cols.json, fait par scripts/cols.py) : lus à la première route de montagne hors des Pyrénées
  let colsLus = false;
  async function lisCols(b) {
    if (colsLus || !b.vprofile || b.vprofile.maxTer < 3000 || b.pts.every(([la, lo]) => la < 43.4 && lo < 3.3)) return;
    try { const q = await fetch('data/cols.json'); if (!q.ok) throw new Error(q.status); COLS.push(...await q.json()); colsLus = true; } catch (e) { console.warn('cols', e.message); b.colsErr = true; }
  }
  // marge à garder au-dessus d'une crête : 1000 ft, 2000 ft dès 20 kt de vent (FAA-P-8740-60 ; OFAC suisse : 1000 ft, 2000 ft par vent fort)
  const margeCrete = (kt) => (kt != null && kt < 20 ? 1000 : 2000);   // vent inconnu : la plus grande
  function mountainOf(b) {
    const v = b.vprofile; if (!v || !v.profile.length || v.maxTer < 3000) return null;
    let acc = 0;
    const legs = b.legs.map((lg) => {
      const seg = v.profile.filter((p) => p.along >= acc - 0.01 && p.along <= acc + lg.dist + 0.01);
      const hi = seg.reduce((m, p) => (p.ft > m.ft ? p : m), { ft: -1 });
      const along0 = acc; acc += lg.dist;
      if (hi.ft < 2500) return null;
      // vent et isotherme à hauteur des crêtes (GRAMET)
      let wind = lg.wind ? { dir: lg.wind.dir, spd: lg.wind.spd, src: `à ${lg.ft || b.f.ft} ft` } : null, iso0 = null;
      const g = b.gramet && !b.gramet.err ? b.gramet : null;
      if (g) {
        const c = g.cols.reduce((m, x) => (Math.abs(x.along - hi.along) < Math.abs(m.along - hi.along) ? x : m), g.cols[0]);
        const target = hi.ft + 1000, lvl = c.lv.reduce((m, x) => (Math.abs(x.z - target) < Math.abs(m.z - target) ? x : m), c.lv[0]);
        if (lvl && lvl.ws != null) wind = { dir: lvl.wd, spd: lvl.ws, src: `~${Math.round(lvl.z / 100) * 100} ft (${lvl.l} hPa)` };
        iso0 = c.iso0;
      }
      const cand = A.APTS.filter((a) => a.elev !== '' && a.elev != null && +a.elev <= hi.ft - 1500 && !PV.ALTIPORTS[a.icao])   // tri par le relief : PV.replis
        .map((a) => ({ a, d: distNm(hi.p, [a.la, a.lo]), brg: bearing(hi.p, [a.la, a.lo]) })).filter((x) => x.d <= 30).sort((x, y) => x.d - y.d).slice(0, 10), valley = cand.slice(0, 3);
      const cols = COLS.map(([n, m, la, lo]) => ({ n, ft: Math.round(m * 3.281), d: routeDist([la, lo], [lg.a, lg.b]).d })).filter((x) => x.d <= 8).sort((x, y) => x.d - y.d).slice(0, 8);
      const mini = hi.ft + margeCrete(wind ? wind.spd : null), perte = PV.perteDe(b, mini), minAlt = Math.ceil((mini + perte) / 100) * 100;   // perte : air froid, pression basse
      return { lg, hi, along0, wind, iso0, valley, cand, cols, perte, minAlt };
    }).filter(Boolean);
    if (!legs.length) return null;
    const warn = [];
    legs.forEach((m) => {
      const n = `${m.lg.from}→${m.lg.to}`;
      const ft = m.lg.ft || b.f.ft; if (ft < m.minAlt) warn.push(`${n} : croisière ${ft} ft sous l'altitude de franchissement conseillée ${m.minAlt} ft (relief ${m.hi.ft} ft).`);
      if (m.wind && m.wind.spd > 25) warn.push(`${n} : vent ${Math.round(m.wind.spd)} kt sur les crêtes — vol montagne déconseillé (turbulence, rotors, fortes descendances).`);
      else if (m.wind && m.wind.spd >= 20) warn.push(`${n} : vent ${Math.round(m.wind.spd)} kt sur les crêtes — turbulence et descendances sous le vent.`);
      const wv = waveRisk(m);
      if (wv) warn.push(`${n} : ${wv}`);
      if (m.iso0 != null && m.iso0 < m.minAlt + 1000) warn.push(`${n} : isotherme 0 °C (~${Math.round(m.iso0 / 100) * 100} ft) proche de l'altitude de franchissement — givrage en cas de nuages.`);
    });
    return { legs, warn };
  }
  // onde de relief et rotors : composante du vent perpendiculaire à la chaîne (Pyrénées : axe ~110°/290°) à hauteur des crêtes
  function waveRisk(m) {
    if (!m.wind || m.wind.spd < 15 || m.hi.ft < 4000) return null;
    const pyr = m.hi.p[0] < 43.4 && m.hi.p[1] < 3.3, perp = pyr ? Math.abs(m.wind.spd * Math.sin(rad(m.wind.dir - 110))) : m.wind.spd;
    if (perp < 20) return null;
    const lee = pyr ? (Math.cos(rad(m.wind.dir - 200)) > 0 ? 'côté français (nord, effet de foehn)' : 'côté espagnol (sud)') : `sous le vent des crêtes, côté ${['nord', 'nord-est', 'est', 'sud-est', 'sud', 'sud-ouest', 'ouest', 'nord-ouest'][Math.round(m.wind.dir / 45 + 4) % 8]}`;
    return `${perp >= 30 ? 'onde de relief forte probable' : 'onde de relief possible'} — vent ${r3(m.wind.dir)}°/${Math.round(m.wind.spd)} kt, ${Math.round(perp)} kt perpendiculaire à la chaîne : rotors et descendances (jusqu'à 1000-2000 ft/min) ${lee}, turbulence sévère près du relief.${perp >= 30 ? ' Vol déconseillé à proximité des crêtes.' : ' Passer bien plus haut que les crêtes (≥ 3000 ft) ou éviter.'}`;
  }
  console.assert(/forte/.test(waveRisk({ wind: { dir: 200, spd: 35 }, hi: { ft: 8000, p: [42.8, 0] } }) || '') && /nord/.test(waveRisk({ wind: { dir: 200, spd: 35 }, hi: { ft: 8000, p: [42.8, 0] } })) && !waveRisk({ wind: { dir: 110, spd: 35 }, hi: { ft: 8000, p: [42.8, 0] } }) && /sous le vent des crêtes, côté nord/.test(waveRisk({ wind: { dir: 200, spd: 35 }, hi: { ft: 8000, p: [42.3, 9] } })), 'waveRisk : Pyrénées, et Corse sans axe connu');
  // au point haut d'une branche, heure par heure le jour du vol (5 h à 21 h UTC) : vent, nuages, température ; null : non prévu, jamais supposé bon
  function creteHeures(b, m, passe = +b.depT) {   // passe : heure prévue du passage ; après 21 h UTC, la journée s'allonge jusqu'à elle
    const j = Date.UTC(b.depT.getUTCFullYear(), b.depT.getUTCMonth(), b.depT.getUTCDate()), g = b.gramet && !b.gramet.err && b.gramet.lis ? b.gramet : null, vise = m.hi.ft + 1000, haut = Math.max(m.hi.ft + 2500, b.f.ft + 500), hp = Math.round((passe - j) / 36e5), avant = omFallback, out = [];
    const k = g ? g.cols.reduce((q, c, i) => (Math.abs(c.along - m.hi.along) < Math.abs(g.cols[q].along - m.hi.along) ? i : q), 0) : 0;
    for (let h = Math.min(5, hp); h <= Math.max(21, hp); h++) {
      const t = j + h * 36e5, r = { t, wind: null, nuage: null, iso0: null, T: null, ft: null }, c = g && g.lis(k, t);
      if (c && c.lv.length) {
        const l = c.lv.reduce((q, x) => (Math.abs(x.z - vise) < Math.abs(q.z - vise) ? x : q)), D = c.lv.filter((x) => x.z >= m.hi.ft - 500 && x.z <= haut);
        if (l.ws != null && l.wd != null) r.wind = { dir: l.wd, spd: l.ws }; r.T = l.T; r.ft = l.z; r.iso0 = c.iso0; r.nuage = D.some((x) => x.cc >= 50) ? true : !D.length || D.some((x) => x.ccLu == null) ? null : false;
      } else if (!g) {
        const n = adNear(m.hi.p, t, 40), w = n && adwxWindAt(n.h, n.k, n.elevFt, vise);
        if (n) { const T = n.h.temperature_2m[n.k], d = n.h.dew_point_2m[n.k], cl = n.h.cloud_cover_low[n.k]; if (w) r.wind = { dir: w.dir, spd: w.spd }; if (T != null) { r.T = T - 1.98 * (vise - n.elevFt) / 1000; r.ft = vise; r.iso0 = Math.max(0, n.elevFt + T / 1.98 * 1000); if (d != null && cl != null) r.nuage = cl >= 50 && n.elevFt + (T - d) * 400 < haut ? true : haut > 6500 ? null : false; } }   // nuages bas seulement (sous 6500 ft) : plus haut, rien n'est prouvé
      }
      out.push(r);
    }
    omFallback = avant; return out;
  }
  const MOUNTAIN_RULES = [
    'Franchir crêtes et cols avec au moins 1 000 ft de marge (2 000 ft dès 20 kt de vent), en abordant la crête à 45° pour garder le demi-tour possible.',
    'Toujours garder une échappatoire vers la vallée ; ne pas s\'engager dans une vallée qui se rétrécit et monte plus vite que l\'avion.',
    'Côté au vent : ascendances ; côté sous le vent : descendances et rotors. Au-delà de 20 kt sur les crêtes : 2 000 ft de marge ; au-delà de 25 kt : renoncer.',
    'Nuages accrochés aux crêtes ou base qui baisse : demi-tour. Brises de vallée l\'après-midi, de montagne le matin.',
    'Circuler à droite dans les vallées, sauf dans la vallée de Chamonix et le massif du Mont-Blanc (à gauche). Voler plutôt le matin.',
    'Par temps froid, l\'avion est plus bas que l\'altitude affichée. Régler souvent le QNH.',
    'Fréquence montagne 123.065 MHz : obligatoire autour des altiports et altisurfaces sans fréquence propre, recommandée si l\'information de vol ne répond pas.',
    'Performances réduites en altitude (densité) : surveiller la vitesse de montée et prévoir la montée avant d\'entrer dans la vallée.',
  ];
  function mountainHtml(b) {
    const m = b.mountain; if (!m) return '';
    return `<h4>Vol en montagne</h4>
      ${m.warn.map((w) => `<div class="warn">${esc(w)}</div>`).join('')}${b.colsErr ? '<p class="meta">Liste des cols non lue : regarde la carte OACI.</p>' : ''}
      <table class="legs"><tr><th>Branche</th><th>Relief max</th><th>Franchir à</th><th>Vent crêtes</th><th>0 °C</th></tr>
      ${m.legs.map((x) => `<tr><td>${esc(x.lg.from)}→${esc(x.lg.to)}</td><td>${x.hi.ft} ft (${Math.round(x.hi.along - x.along0)} NM)</td><td><b>${x.minAlt} ft</b></td><td>${x.wind ? `${r3(x.wind.dir)}/${Math.round(x.wind.spd)} kt` : '–'}</td><td>${x.iso0 != null ? Math.round(x.iso0 / 100) * 100 + ' ft' : '–'}</td></tr>`).join('')}</table>
      ${m.legs.map((x) => `${x.cols.length ? `<p class="meta"><b>Cols près de ${esc(x.lg.from)}→${esc(x.lg.to)}</b> : ${x.cols.map((c) => `${esc(c.n)} ${c.ft} ft`).join(' · ')}</p>` : ''}
        <p class="meta"><b>Dégagements en vallée</b> depuis le point haut${x.verifie ? ', joignables tout droit en palier' : ' (en ligne droite, relief non vérifié)'} : ${x.valley.map((v) => `${esc(v.a.icao)} ${esc(v.a.name)} (${v.a.elev} ft) ${r3(v.brg)}° ${v.d.toFixed(0)} NM${x.verifie ? `, relief ${v.crete} ft` : ''}`).join(' · ') || (x.verifie ? 'aucun à moins de 30 NM' : 'aucun terrain bas à moins de 30 NM')}</p>`).join('')}
      <details><summary class="meta">Règles de base du vol en montagne</summary><ul class="meta">${MOUNTAIN_RULES.map((r) => `<li>${esc(r)}</li>`).join('')}</ul></details>
      <div class="row"><button type="button" class="btn" data-montagne>Voir le passage du relief, heure par heure</button> <button type="button" class="btn" data-vallee>Vallée et demi-tour</button></div>
      <p class="meta small-print">Cols : OpenStreetMap et IGN, à vérifier sur la carte OACI. Fréquence montagne : ${PV.FREQ_MONTAGNE} MHz si l'information de vol ne répond pas. Une formation montagne est fortement recommandée (DGAC) ; la qualification est obligatoire pour les altisurfaces, et pour les altiports sans autorisation d'accès.</p>`;
  }

  // ---------- carnet de vol (profil pilote, sur l'appareil) et expérience récente
  const pilotOf = (name) => (store.get('pilots', {})[name] || {});
  function addLog(name, e) { const all = store.get('pilots', {}), pr = all[name] || {}; pr.log = [...(pr.log || []), { ...e, id: Date.now() + Math.random() }].slice(-300); all[name] = pr; store.set('pilots', all); }
  function recentAlerts(b) {
    const f = b.f, p = pilotOf(f.pil), log = p.log || [], al = [];
    if (!f.pil) return al;
    const day = 864e5, t = b.depT.getTime();
    const ldg = log.filter((e) => t - Date.parse(e.d) <= 90 * day && Date.parse(e.d) <= t).reduce((s, e) => s + (+e.n || 0), 0);
    if ((f.m2 > 0 || f.m3 > 0) && ldg < 3) al.unshift(`⛔ Expérience récente : ${ldg} atterrissage(s) dans les 90 jours d'après le carnet (3 décollages, approches et atterrissages aux commandes, sur un avion du même type ou de la même classe, requis pour emporter des passagers) — voler seul ou avec un instructeur avant.`);
    else if (!log.length) al.push('Expérience récente non vérifiée : carnet de vol vide sur cet appareil (3 décollages, approches et atterrissages dans les 90 jours, sur un avion du même type ou de la même classe, requis pour emporter des passagers).');
    // de nuit, avec des passagers : 1 décollage, approche et atterrissage de nuit dans les 90 jours, sauf qualification IR (FCL.060 b 2)
    if ((f.m2 > 0 || f.m3 > 0) && b.night && (b.night.late || b.night.firstDark || b.night.early) && !p.ir) {
      const nu = A.nuit90(log, t);
      if (nu === 0) al.unshift('⛔ Expérience de nuit : aucun décollage et atterrissage de nuit dans les 90 jours d\'après le carnet (1 décollage, 1 approche et 1 atterrissage de nuit requis pour emporter des passagers de nuit, sauf qualification IR).');
      else if (nu == null) al.push('Expérience de nuit non vérifiée : aucun décollage et atterrissage de nuit noté au carnet dans les 90 jours (1 de chaque requis pour emporter des passagers de nuit, sauf qualification IR).');
    }
    if (f.lic) {
      const end = Date.parse(f.lic + 'T23:59:59Z');
      if (end - t < 365 * day && !log.some((e) => e.i && Date.parse(e.d) > end - 365 * day)) al.push(`Prorogation SEP avant le ${f.lic.split('-').reverse().join('/')} : dans les 12 mois avant cette date, 12 h de vol dont 6 h comme commandant de bord, 12 décollages, 12 atterrissages et 1 h avec un instructeur ; ou un contrôle avec un examinateur dans les 3 derniers mois. Aucun vol avec instructeur noté au carnet dans cette période.`);
    }
    if (b.night && (b.night.late || b.night.firstDark || b.night.early) && !p.nuit) al.unshift(`⛔ Vol de nuit prévu et qualification de nuit non indiquée dans le profil de ${f.pil}.`);
    return al;
  }
  // VFR de nuit : terrain agréé d'après la VAC (true, false, 'limite' = sous conditions, null = non trouvé), et avion apte
  const nuitTexte = (t) => { const s = (t.split(/ATS :2 -/)[1] || '').split(/VFR de nuit \/ Night VFR :3/)[0]; return /Non agréé|Not approved|\bNIL\b/i.test(s) ? false : /limitation|restriction|réservé|reserved/i.test(s.replace(/\s/g, '')) ? 'limite' : /Agréé|Approved/i.test(s) ? true : null; };   // espaces ôtés : le PDF coupe les mots
  console.assert((() => { const f = (s) => nuitTexte(`ATS :2 -${s}VFR de nuit / Night VFR :3`); return f('Agréé') === true && f('Non agréé') === false && f('Agréé a vec limita tions (réser vé)') === 'limite' && f('Réservé aux aéronefs basés.') === 'limite' && f('') === null && nuitTexte('') === null; })(), 'nuitTexte');
  const nuitAgreee = (id) => nuitTexte((vacAt(id) || {}).infos || '');
  function nightAlerts(b) {
    if (!b.night || !(b.night.late || b.night.firstDark || b.night.early || b.night.depDark)) return [];
    const al = [];
    for (const [id, quoi] of [(b.night.early || b.night.depDark) && [b.f.dep, 'départ'], [b.f.arr, 'arrivée'], [b.f.alt, 'arrivée']].filter((x) => x && x[0])) {
      const ok = nuitAgreee(id);
      if (ok === false) al.push(`⛔ ${id} n'est pas agréé VFR de nuit (VAC) : ${quoi} de nuit impossible.`);
      else if (ok === 'limite') al.push(`${id} : agréé VFR de nuit avec limitations : lis la VAC, il est peut-être réservé à certains pilotes ou aéronefs.`);
      else if (ok === null) al.push(`${id} : agrément VFR de nuit non trouvé dans la VAC, à vérifier (balisage, horaires).`);
    }
    al.push(`Vol de nuit : vérifier que ${b.f.ac.reg} est apte au VFR de nuit (équipements, CDN) et que le balisage des terrains est en service (NOTAM).`);
    return al;
  }

  // ================================================================== compléments de préparation
  const vacAt = (id) => (ETAT.VAC && ETAT.VAC.data && ETAT.VAC.data[id]) || null;
  // temps (min) d'une branche pour une vitesse propre et un vent donnés (même formule que le calcul des branches)
  // dérive (°) et vitesse sol (kt) pour une route vraie, un vent et une vitesse propre
  function windTriangle(tc, w, tas) {
    const ws = w && w.spd != null ? w : { dir: 0, spd: 0 }, wa = rad(ws.dir - tc);
    const wca = deg(Math.asin(Math.max(-1, Math.min(1, (ws.spd / tas) * Math.sin(wa)))));
    return { wca, gs: Math.max(20, tas * Math.cos(rad(wca)) - ws.spd * Math.cos(wa)) };
  }
  function legMinutes(dist, tc, w, tas) { return dist / windTriangle(tc, w, tas).gs * 60; }
  console.assert((() => { const n = windTriangle(90, null, 100), h = windTriangle(90, { dir: 90, spd: 20 }, 100), c = windTriangle(90, { dir: 0, spd: 20 }, 100);
    return Math.abs(n.gs - 100) < 1e-6 && Math.abs(n.wca) < 1e-6 && Math.abs(h.gs - 80) < 1e-6 && Math.abs(c.wca + 11.54) < 0.05 && Math.abs(legMinutes(100, 90, { dir: 90, spd: 20 }, 100) - 75) < 1e-6; })(), 'windTriangle / legMinutes');
  // régime le plus proche d'une altitude (types dont les régimes sont nommés « 5500 ft - … »), sinon celui choisi
  function regimeFor(T, alt, rg) {
    const rs = T.regimes.filter((r) => regFt(r.name) != null);
    if (!rs.length) return rg;
    const best = Math.min(...rs.map((r) => Math.abs(regFt(r.name) - alt))), near = rs.filter((r) => Math.abs(regFt(r.name) - alt) === best);
    return near.find((r) => rg && r.name.split(' - ')[1] === rg.name.split(' - ')[1]) || near[0];
  }

  // ---------- règle semi-circulaire (au-dessus de 3000 ft sol) : Rm 000-179 -> milliers impairs + 500, 180-359 -> pairs + 500
  const semiOk = (ft, tm) => (ft - 500) % 1000 === 0 && ((ft - 500) / 1000) % 2 === (tm < 180 ? 1 : 0);
  console.assert(semiOk(3500, 90) && semiOk(4500, 270) && !semiOk(4500, 90) && !semiOk(5000, 90), 'semiOk');
  function semiCircular(b) {
    const out = []; let acc = 0;
    for (const lg of b.legs) {
      const seg = (b.profile || []).filter((p) => p.along >= acc - .5 && p.along <= acc + lg.dist + .5);
      const lowGround = seg.length ? Math.min(...seg.map((p) => p.ft)) : 0;
      acc += lg.dist;
      const ft = lg.ft || b.f.ft;
      if (ft - lowGround <= 3000 || semiOk(ft, lg.tm)) continue;
      const floor = Math.max(lg.safe ? lg.safe.alt : 0, 3500);
      let sug = null; for (let a = 3500; a <= 12500; a += 1000) if (a >= floor && semiOk(a, lg.tm)) { sug = a; break; }
      out.push({ lg, sug, east: lg.tm < 180 });
    }
    return out;
  }

  A.prepCalc = { legsPlan, climbExtra, massBalance, fuelLines: (...a) => PV.fuelLines(...a), outsideHours, fuelAt, whereOublie: () => PV.wherePts.clear() };   // pour le vol de référence de tests/test_site.js
  // outils repris par prep-coupes.js, prep-envol.js et prep-docs.js (chargés juste après) ; VAC est chargé plus tard, d'où une fonction
  Object.assign(PV, {
    tuilesAlt, pilotOf, compute, pointVallee,   // prep-montagne.js, prep-vallee.js
    avecAvion, avionOptions, pisteDe, massBalance, nightAt, recentAlerts, rwyLength, pisteMax, localInput, shiftDay,   // redesign/preparer.js, redesign/ou.js
    $, bearing, destPt, distNm, esc, hhmm, icaoRoute, inPoly, isGrass, latin, MOUNTAIN_RULES, omFetch, parseAlt, polyRouteDist, r3, rad, resolvePt, routeDist, semiCircular, store, sunTimes, tafGroups, TAXI_L, utc, vacAt, vfrOf, 
    vac: () => ETAT.VAC, offlineTiles, saveOfflineMap, saveVac,   // offlineTiles… : redesign/depart.js
  });
  // pour les fichiers issus du découpage : prep-meteo.js, prep-resultat.js, prep-securite.js, prep-ou.js, prep-complements.js, prep-suivi.js
  Object.assign(PV, {
    $, addLog, adH, adNear, adwxHourly, adwxWindAt, appFormat, APPS, atsHours, azbaHtml, bearing, buildTrip, clearHtml, clearancesOf, climbExtra, CUSTOM, deg, destPt, distNm, esc,
    ETAT, FLEET, fplHtml, fuelAt, fuelAvail, hhmm, icaoRoute, inPoly, inPolyXY, isAgl, autrePiste, isClosure, isGrass, L, latin, legMinutes, loadAip, localInput, lvl,
    massBalance, metnoAt, COLS, creteHeures, margeCrete, mountainHtml, mountainOf, needLibs, nightAlerts, nightAt, nightInfo, notamAt, nuitAgreee, OM_TTL, omCache, omFetch, omSeen, openForm,
    outsideHours, pad, parseAlt, perfDist, pobOf, polyRouteDist, r3, rad, readForm, recentAlerts, regFt, regimeFor, resolvePt, roundHour, routeDist,
    routeText, run, runwayFor, rwyLength, pisteMax, semiCircular, semiOk, showForm, slotOverlap, store, sunTimes, tafAt, tafGroups, TAXI_L, tokenOf, tripSummary,
    TYPES, metarAt, tzMismatch, tzWarn, utc, vacAt, waveRisk, what, windsAloft, wxDays, zoneStatus,
  });
})();
