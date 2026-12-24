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
  const PV = A.prep = {};   // partagé avec prep-docs.js (documents : Excel, PDF, GPX)
  const $ = (s, el = document) => el.querySelector(s);
  const rad = (d) => d * Math.PI / 180, deg = (r) => r * 180 / Math.PI;
  const TYPES = window.AIRCRAFT_TYPES || {}, FLEET = window.AIRCRAFT || [];
  const store = {
    get(k, d) { try { const v = localStorage.getItem('aww.prep2.' + k); return v === null ? d : JSON.parse(v); } catch { return d; } },
    set(k, v) { try { localStorage.setItem('aww.prep2.' + k, JSON.stringify(v)); } catch { /* ignore */ } },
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
    if (!tb) return { min: T.climb.extraMin, fuel: T.climb.extraFuel + TAXI_L, src: `règle du log ACB +${T.climb.extraMin} min / +${T.climb.extraFuel} L, + ${TAXI_L} L de roulage` };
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
        cur = { kind, from: p ? dt(+p[1], +p[2]) : v0.getTime(), to: kind === 'BECMG' ? vEnd : p ? dt(+p[3], +p[4]) : vEnd, toks: [] };   // BECMG : persiste après la transition
        continue;
      }
      cur.toks.push(x);
    }
    groups.push(cur);
    return groups;
  }
  function tafAt(taf, when) {
    const groups = tafGroups(taf); if (!groups) return null;
    const t = when.getTime();
    if (t < taf.validTimeFrom * 1000 - 1800e3 || t > taf.validTimeTo * 1000 + 1800e3) return { out: true };
    const bad = [];
    for (const g of groups.filter((g) => g.from <= t + 1800e3 && g.to >= t - 1800e3)) {
      let vis = null, ceil = null; const wx = [];
      for (const x of g.toks) {
        let m;
        if (x === 'CAVOK') vis = 9999;
        else if (/^\d{4}$/.test(x)) vis = +x;
        else if ((m = /^(BKN|OVC|VV)(\d{3})/.exec(x))) ceil = Math.min(ceil ?? 1e9, +m[2] * 100);
        if (/^(FEW|SCT|BKN|OVC)\d{3}(CB|TCU)$/.test(x)) wx.push(x.slice(-3).replace(/^\d/, ''));
        else if (/^[+-]?(VC)?(TS|FZ|FG|SN|GR|GS|SQ|FC|PL)|^\+/.test(x)) wx.push(x);
      }
      const why = [vis != null && vis < 5000 && `visibilité ${vis} m`, ceil != null && ceil < 1500 && `plafond ${ceil} ft`, wx.length && wx.join(' ')].filter(Boolean);
      if (why.length) bad.push(`${g.kind === 'TAF' ? 'prévision de base' : g.kind} : ${why.join(', ')}`);
    }
    return { bad };
  }
  console.assert((() => { const r = tafAt({ rawTAF: 'TAF LFBO 121455Z 1214/1318 27010G20KT 9999 BKN020 PROB40 TEMPO 1214/1218 4000 -RADZ BKN007 BKN025CB BECMG 1300/1302 0800 FG', validTimeFrom: Date.UTC(2026, 10, 12, 14) / 1000, validTimeTo: Date.UTC(2026, 10, 13, 18) / 1000 }, new Date(Date.UTC(2026, 10, 12, 16)));
    return r.bad.length === 1 && /PROB40 TEMPO : visibilité 4000 m, plafond 700 ft, CB/.test(r.bad[0]); })(), 'tafAt TEMPO');
  console.assert(tafAt({ rawTAF: 'TAF LFBO 121455Z 1214/1318 27010KT 9999 BKN020 BECMG 1212/1214 0800 FG FM121800 9999 SCT030', validTimeFrom: Date.UTC(2026, 10, 12, 12) / 1000, validTimeTo: Date.UTC(2026, 10, 13, 18) / 1000 }, new Date(Date.UTC(2026, 10, 12, 20))).bad.length === 0, 'tafAt FM arrête le BECMG');
  console.assert(tafAt({ rawTAF: 'TAF LFBO 121455Z 1214/1318 27010KT 9999 BKN020 BECMG 1300/1302 0800 FG', validTimeFrom: Date.UTC(2026, 10, 12, 14) / 1000, validTimeTo: Date.UTC(2026, 10, 13, 18) / 1000 }, new Date(Date.UTC(2026, 10, 13, 10))).bad.length === 1, 'tafAt BECMG persistant');

  // ---------- NOTAM de fermeture (terrain QFALC, piste QMRLC, ou texte « AD/RWY … CLSD / FERME »)
  const isClosure = (n) => /^(FA|MR)LC$/.test(n.q || '') || (!/^MX/.test(n.q || '') && /\b(AD|RWY|AERODROME|PISTE)\b/i.test(n.e || '') && /\b(CLSD|CLOSED|FERMEE?|FERMÉE?)\b/i.test(n.e || ''));
  const notamAt = (n, when) => { const a = Date.parse(n.from), z = Date.parse(n.to), t = when.getTime(); return !(a > t + 1800e3) && !(z < t - 1800e3); };

  // ---------- horaires ATS publiés (VAC, rubrique ATS) : fenêtre la plus large de la saison, ignorée si H24 ou introuvable
  // fuseau de l'appareil différent de Paris (tablette en UTC, téléphone à l'étranger) : toutes les « heures locales » saisies seraient décalées
  const parisOffset = (d) => { const m = /GMT([+-]\d+)(?::(\d+))?/.exec(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Paris', timeZoneName: 'shortOffset' }).format(d)) || []; return -((+m[1] || 0) * 60 + Math.sign(+m[1] || 1) * (+m[2] || 0)); };
  const tzMismatch = (d = new Date()) => d.getTimezoneOffset() !== parisOffset(d);
  console.assert(parisOffset(new Date(Date.UTC(2026, 0, 15))) === -60 && parisOffset(new Date(Date.UTC(2026, 6, 15))) === -120, 'parisOffset');
  const tzWarn = () => (tzMismatch() ? `L'appareil n'est pas à l'heure de Paris (fuseau UTC${-new Date().getTimezoneOffset() >= 0 ? '+' : ''}${-new Date().getTimezoneOffset() / 60}) : les heures « locales » saisies et affichées sont celles de l'appareil, pas celles de la France.` : '');
  const isSummer = (d) => /\+2/.test(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Paris', timeZoneName: 'shortOffset' }).format(d));
  console.assert(isSummer(new Date(Date.UTC(2026, 6, 1))) && !isSummer(new Date(Date.UTC(2026, 0, 1))), 'isSummer');
  function atsHours(v) {
    const txt = (v && v.infos) || '', blk = (txt.split(/Location :1 -/)[1] || '').split(/ATS :2 -/)[0];
    if (!blk || /\bH\s?24\b/.test(blk)) return null;
    return { blk, shift: /HOR ETE : -1HR/.test(txt), ppr: /PPR/.test(blk) };
  }
  function outsideHoursWide(v, when) {   // ancien calcul (plage la plus large de la saison) : secours si le texte n'est pas compris par jour
    const h = atsHours(v); if (!h) return null;
    const summer = isSummer(when), lines = h.blk.split('\n').filter((l) => !/^MIL\b/.test(l.trim()));
    const seasonal = lines.some((l) => /^(ETE|HIV)\b/.test(l.trim()));
    const use = seasonal ? lines.filter((l) => l.trim().startsWith(summer ? 'ETE' : 'HIV')) : lines;
    const rg = use.flatMap((l) => [...l.matchAll(/\b([0-2]\d)([0-5]\d)-([0-2]\d)([0-5]\d)\b/g)].map((m) => [+m[1] * 60 + +m[2], +m[3] * 60 + +m[4]]));
    if (!rg.length) return null;
    const off = !seasonal && h.shift && summer ? -60 : 0, lo = Math.min(...rg.map((r) => r[0])) + off, hi = Math.max(...rg.map((r) => r[1])) + off;
    const t = when.getUTCHours() * 60 + when.getUTCMinutes(), hm = (x) => `${pad(Math.floor(x / 60))}${pad(x % 60)}`;
    return t < lo || t > hi ? { win: `${hm(lo)}-${hm(hi)} UTC`, ppr: h.ppr, wide: true } : null;
  }

  // ---------- horaires selon le jour : LUN-VEN / SAM, DIM et JF / sauf JF / non assuré / du 15/04 au 15/09 / 01/01 et 25/12 fermé
  // jours fériés français (fixes + Pâques, Ascension, Pentecôte) -> Set de 'MM-DD'
  function frHolidays(y) {
    const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30,
      i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451), mo = Math.floor((h + l - 7 * m + 114) / 31), da = ((h + l - 7 * m + 114) % 31) + 1;
    const easter = Date.UTC(y, mo - 1, da), md = (t) => new Date(t).toISOString().slice(5, 10);
    return new Set(['01-01', '05-01', '05-08', '07-14', '08-15', '11-01', '11-11', '12-25', md(easter + 864e5), md(easter + 39 * 864e5), md(easter + 50 * 864e5)]);
  }
  console.assert(frHolidays(2026).has('04-06') && frHolidays(2026).has('05-14') && frHolidays(2026).has('05-25') && frHolidays(2027).has('03-29') && !frHolidays(2026).has('04-05'), 'frHolidays (Pâques 2026 = 5 avril, 2027 = 28 mars)');
  const DAY_RE = /\b(LUN|MAR|MER|JEU|VEN|SAM|DIM|MON|TUE|WED|THU|FRI|SAT|SUN)\b(?:\s*-\s*\b(LUN|MAR|MER|JEU|VEN|SAM|DIM|MON|TUE|WED|THU|FRI|SAT|SUN)\b)?/g;
  const dayIdx = (t) => { const i = ['LUN', 'MAR', 'MER', 'JEU', 'VEN', 'SAM', 'DIM'].indexOf(t); return i >= 0 ? i : ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'].indexOf(t); };
  function daysIn(txt) {   // 0 = lundi … 6 = dimanche, 7 = jour férié
    const out = new Set(), core = txt.replace(/(sauf|except)\s+(public\s+)?(JF|HOL)\b/gi, '');
    for (const m of core.matchAll(DAY_RE)) { const a = dayIdx(m[1]), b = m[2] ? dayIdx(m[2]) : a; for (let k = a; ; k = (k + 1) % 7) { out.add(k); if (k === b) break; } }
    if (/\b(JF|HOL)\b/.test(core)) out.add(7);
    return out;
  }
  console.assert([...daysIn('SAM, DIM et JF / SAT, SUN and HOL')].sort().join() === '5,6,7' && [...daysIn('LUN-VEN sauf JF')].sort().join() === '0,1,2,3,4' && [...daysIn('VEN-LUN')].sort().join() === '0,4,5,6', 'daysIn');
  // texte ATS -> { R: {jour: [[début, fin] min UTC]}, C: {jour: 'fermé' | 'PPR'}, shut: Set 'MM-DD', any } pour la date « when »
  // « ETE / SUM : … HIV / WIN : … » sur une ligne : ne garder que la saison de « when » (null = ligne de l'autre saison) ; « (ETE : -1 HR) » ignoré
  function seasonPart(line, summer) {
    const iE = line.search(/\b(?:ETE|SUM)\b[^:()]{0,8}:(?!\s*-\s*1)/), iH = line.search(/\b(?:HIV|WIN)\b[^:()]{0,8}:(?!\s*-\s*1)/);
    if (iE < 0 && iH < 0) return line;
    if (iE >= 0 && iH >= 0) return summer ? line.slice(iE, iH > iE ? iH : undefined) : line.slice(iH, iE > iH ? iE : undefined);
    return iE >= 0 ? (summer ? line.slice(iE) : null) : (summer ? null : line.slice(iH));
  }
  console.assert(seasonPart('AFIS : ETE / SUM : VEN-DIM : 0800-1000', false) === null && seasonPart(' HIV / WIN : SAM-DIM : 1200-1530.', false).startsWith('HIV')
    && seasonPart('ETE / SUM : 0700-1600, HIV / WIN : 0800-1600.', true) === 'ETE / SUM : 0700-1600, ' && seasonPart('HOR : 0400-2200 (ETE / SUM : -1 HR)', true) === 'HOR : 0400-2200 (ETE / SUM : -1 HR)', 'seasonPart');
  function hoursByDay(blk, when) {
    const R = {}, C = {}, shut = new Set(), md = when.toISOString().slice(5, 10), mdv = (x) => x.slice(3, 5) + '-' + x.slice(0, 2);
    const closedRe = /non assuré|not provided|fermé|closed/i, SEG = /(?<=\d{4}\s*)[,;.]?\s*(?=(?:LUN|MAR|MER|JEU|VEN|SAM|DIM|MON|TUE|WED|THU|FRI|SAT|SUN)\b)/;
    let inPeriod = true, any = false;
    for (const raw of blk.split('\n')) {
      const line = (seasonPart(raw, isSummer(when)) || '').trim(); if (!line || /^MIL\b|\b(TEL|FAX|E-?mail)\b|bureau|office hours/i.test(line)) continue;
      const per = line.match(/du (\d\d\/\d\d) au (\d\d\/\d\d)/);
      if (per) { const a = mdv(per[1]), b = mdv(per[2]); inPeriod = a <= b ? md >= a && md <= b : md >= a || md <= b; }
      if (!inPeriod) continue;
      const paren = [...line.matchAll(/\(([^)]*)\)/g)].map((m) => m[1]);
      let lastDays = new Set();
      // « LUN-VEN : 0700-1700, SAM-DIM et JF : 0800-1100 » : un segment par groupe de jours placé après des heures
      for (const seg of line.replace(/\([^)]*\)/g, ' ').split(SEG)) {
        const times = [...seg.matchAll(/\b([0-2]\d)([0-5]\d)\s*-\s*([0-2]\d)([0-5]\d)\b/g)].map((m) => [+m[1] * 60 + +m[2], +m[3] * 60 + +m[4]]);
        const dates = [...seg.matchAll(/\b(\d\d)\/(\d\d)\b/g)];
        if (!times.length && dates.length && closedRe.test(seg) && !per) { dates.forEach((m) => shut.add(`${m[2]}-${m[1]}`)); any = true; continue; }
        let days = daysIn(per ? seg.split(':').slice(1).join(':') : seg);
        if (!days.size && times.length) days = new Set([0, 1, 2, 3, 4, 5, 6, 7]);
        if (!days.size) continue;
        any = true; lastDays = days;
        if (times.length) days.forEach((d) => { if (!C[d]) (R[d] = R[d] || []).push(...times); });
        else if (closedRe.test(seg)) days.forEach((d) => { C[d] = 'fermé'; delete R[d]; });
        else if (/PPR|sur demande|on request|O\/R/i.test(seg)) days.forEach((d) => { if (!R[d]) C[d] = 'sur PPR'; });
      }
      // « (HIV / WIN , JF / public HOL : non assuré) » : jours entre parenthèses fermés ; HIV en hiver -> les jours de la ligne aussi
      for (const p of paren) if (closedRe.test(p)) {
        const pd = daysIn(p); if (/\b(HIV|WIN)\b/.test(p) && !isSummer(when)) lastDays.forEach((d) => pd.add(d));
        pd.forEach((d) => { C[d] = 'fermé'; delete R[d]; });
      }
    }
    return { R, C, shut, any };
  }
  const LBL_DAY = ['lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi', 'dimanche', 'jour férié'];
  // texte d'horaires -> null si « when » est dedans, sinon { win, ppr, day, closed } ; undefined si le texte n'est pas compris par jour
  function hoursCheck(blk, shift, when, ppr = false) {
    const P = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Paris', weekday: 'short', month: '2-digit', day: '2-digit' }).formatToParts(when), get = (t) => (P.find((x) => x.type === t) || {}).value;
    const wd = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].indexOf(get('weekday')), mdd = `${get('month')}-${get('day')}`, hol = frHolidays(when.getUTCFullYear()).has(mdd);
    const D = hoursByDay(blk, when); if (!D.any) return undefined;
    const cls = hol && (D.R[7] || D.C[7]) ? 7 : wd, label = hol ? `${LBL_DAY[7]} (${LBL_DAY[wd]})` : LBL_DAY[wd];
    if (D.shut.has(mdd)) return { win: `fermé le ${mdd.slice(3)}/${mdd.slice(0, 2)}`, ppr: false, day: label, closed: true };
    if (D.C[cls]) return { win: `${D.C[cls]} le ${label}`, ppr: D.C[cls] === 'sur PPR', day: label, closed: D.C[cls] === 'fermé' };
    const rg = D.R[cls] || (cls === 7 ? D.R[wd] : null);
    if (!rg) return undefined;
    const off = shift && isSummer(when) ? -60 : 0, t = when.getUTCHours() * 60 + when.getUTCMinutes(), hm = (x) => `${pad(Math.floor(((x % 1440) + 1440) % 1440 / 60))}${pad(((x % 60) + 60) % 60)}`;
    const inside = rg.some(([a, b]) => (b >= a ? t >= a + off && t <= b + off : t >= a + off || t <= b + off));
    return inside ? null : { win: `${rg.map(([a, b]) => `${hm(a + off)}-${hm(b + off)}`).join(', ')} UTC le ${label}`, ppr, day: label };
  }
  function outsideHours(v, when) {
    const h = atsHours(v); if (!h) return null;
    if (/^\s*HX\b/.test(h.blk)) return { win: 'horaires irréguliers (HX), se renseigner', ppr: true, day: '' };
    const r = hoursCheck(h.blk, h.shift, when, h.ppr);
    return r === undefined ? outsideHoursWide(v, when) : r;
  }
  console.assert((() => {
    const V = (blk) => ({ infos: `Location :1 -\n${blk}\nATS :2 -` }), at = (iso) => new Date(iso);
    const ba = V('LUN-VEN : 0700-1700, SAM-DIM et JF : 0800-1100 1215-1700.\nMON-FRI : 0700-1700, SAT-SUN and public HOL: 0800-1100 1215-1700.');
    const ci = V('LUN-JEU / MON-THU : 0700-1700.\nVEN / FRI : 0700-1100, 1300-1700.\nSAM et DIM / SAT and SUN : 1300-1700 (HIV / WIN , JF / public HOL : non assuré / not provided).');
    const dh = V('AFIS - LUN-VEN / MON-FRI : 0830-1100, 1300-1630 sauf JF / except public HOL.\nSAM, DIM et JF : assuré uniquement avec PPR le jour ouvrable précédent avant 1500.');
    const ch = V('AFIS du 15/04 au 15/09 / from 15 APR to 15 SEP : LUN-DIM / MON-SUN : 0800-1800,\ndu 16/09 au 14/04 / from 16 SEP to 14 APR : LUN-VEN / MON-FRI : 0800-1100, 1315-1600,\nSAM, DIM et JF / SAT, SUN and HOL : 0800-1130, 1245-1600.\n01/01 et 25/12 AFIS fermé / 01 JAN and 25 DEC AFIS closed.');
    return !outsideHours(ba, at('2026-11-25T07:30Z')) && outsideHours(ba, at('2026-11-29T07:30Z'))   // mercredi 0730 ouvert, dimanche 0730 fermé
      && outsideHours(ba, at('2026-11-29T11:30Z')) && !outsideHours(ba, at('2026-11-29T13:00Z'))   // pause de midi le dimanche
      && outsideHours(ci, at('2026-11-28T14:00Z')).closed && !outsideHours(ci, at('2026-06-27T14:00Z'))   // samedi : fermé l'hiver, ouvert l'été
      && outsideHours(ci, at('2026-07-14T09:00Z')).closed && !outsideHours(ci, at('2026-07-15T09:00Z'))   // 14 juillet (mardi) fermé, lendemain ouvert
      && outsideHours(dh, at('2026-11-28T10:00Z')).ppr && !outsideHours(dh, at('2026-11-27T10:00Z')) && outsideHours(dh, at('2026-11-11T10:00Z')).ppr   // samedi et 11 novembre : PPR
      && outsideHours(V(' AFIS : ETE / SUM : VEN-DIM/ FRI-SUN : 0800-1000 ; 1130-1630,\n HIV / WIN : SAM-DIM/ SAT-SUN : 1200-1530.'), at('2026-11-28T09:00Z'))   // LFNB : samedi d'hiver 9 h fermé
      && !outsideHours(V(' AFIS : ETE / SUM : VEN-DIM/ FRI-SUN : 0800-1000 ; 1130-1630,\n HIV / WIN : SAM-DIM/ SAT-SUN : 1200-1530.'), at('2026-07-04T09:00Z'))   // samedi d'été 9 h ouvert
      && !outsideHours(ch, at('2026-07-05T17:00Z')) && outsideHours(ch, at('2026-11-29T12:00Z')) && !outsideHours(ch, at('2026-11-29T13:00Z')) && outsideHours(ch, at('2026-12-25T10:00Z')).closed;
  })(), 'outsideHours par jour (LFBA, LFCI, LFDH, LFCH)');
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
  let ZONES = null, VAC = null, ASP = null, SPECIAL = null, LANDM = null, FIRES = null, ADWX = null, SIGMET = null;
  async function loadAip() {
    if (A.loadNotamFull) await A.loadNotamFull().catch((e) => console.warn('NOTAM complets', e));   // en route : absents du fichier léger d'ouverture
    if (A.loadEscaleFull) await A.loadEscaleFull().catch((e) => console.warn('escale', e));   // ouverture de la carte : index seulement
    // échec réseau : liste vide marquée « failed » (alerte dans le dossier), nouvel essai à la préparation suivante
    if (!ZONES || ZONES.failed) ZONES = await A.getLive('zones.json').catch(() => ({ data: [], failed: true }));
    if (!VAC) VAC = await A.getLive('vac.json').catch(() => ({ data: {} }));
    if (!ASP || ASP.failed) ASP = await A.getLive('airspaces.json').catch(() => ({ data: [], failed: true }));
    if (!SPECIAL) SPECIAL = await A.getLive('special.json').catch(() => ({ act: [], zsm: [] }));
    if (!LANDM) LANDM = await A.getJSON('data/landmarks.json', 'default').catch(() => ({ towns: [], mw: {}, rv: {}, lk: [] }));
    if (!FIRES) FIRES = await A.getLive('fires.json').catch(() => ({ data: [] }));
    if (!ADWX) ADWX = await A.getLive('adwx.json').catch(() => ({ data: {} }));
    SIGMET = await A.getLive('sigmet.json').catch(() => null);   // relu à chaque calcul : valables quelques heures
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
  // Réponses gardées 30 min sur l'appareil (recalcul, retour, PDF : aucun nouvel appel) ; limite minute : nouvel essai après 6 puis 20 s ;
  // limite heure / jour : pas d'essai inutile, ancienne copie si elle existe, sinon message clair.
  const omCache = new Map(), OM_TTL = 30 * 60e3;
  const omLimit = (reason) => (/daily/i.test(reason || '') ? 'jour' : /hourly/i.test(reason || '') ? 'heure' : /minutely/i.test(reason || '') ? 'minute' : null);
  console.assert(omLimit('Daily API request limit exceeded. Please try again tomorrow.') === 'jour' && omLimit('Hourly API request limit exceeded') === 'heure' && omLimit('') === null, 'omLimit');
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
    if (Date.now() < omPause) { if (hit) { const j = await hit.json(); omCache.set(url, { j, t: hitT }); return omSeen(url, j, hitT, true); } throw new Error(omPauseMsg); }
    let r, lim = null;
    for (const wait of [0, 6000, 20000]) {
      if (wait) { const p = document.getElementById('pf-prog'); if (p && !/patiente/.test(p.textContent)) p.textContent += ' (serveur météo saturé, patiente…)'; await new Promise((ok) => setTimeout(ok, wait)); }
      r = await fetch(url);
      const oc = document.getElementById('pf-omcount'); if (oc) oc.textContent = window.AWW_LOG.omText();
      if (r.status !== 429) break;
      lim = omLimit((await r.clone().json().catch(() => ({}))).reason);
      if (lim === 'jour' || lim === 'heure') break;
    }
    if (!r.ok) {
      if (lim === 'jour' || lim === 'heure') { omPause = Date.now() + 30 * 60e3; omPauseMsg = `limite ${lim === 'jour' ? 'quotidienne' : 'horaire'} du service météo (Open-Meteo) atteinte pour cette connexion`; }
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
  // prévision horaire des terrains publiée par la collecte GitHub (adwx.json, toutes les 3 h) : même forme qu'une réponse Open-Meteo,
  // pour ne demander à Open-Meteo que les points propres à la route (le quota est par connexion)
  function adwxHourly(file, id) {
    const d = file && file.data && file.data[id]; if (!d) return null;
    const t0 = Date.parse(file.start + 'Z'), h = { time: d[0].map((_, k) => new Date(t0 + k * 36e5).toISOString().slice(0, 13) + ':00') };
    file.vars.forEach((v, i) => { if (v === 'visibility_hm') h.visibility = d[i].map((x) => (x == null ? null : x * 100)); else h[v] = d[i]; });   // visibilité publiée en hectomètres (fichier allégé)
    return h;
  }
  console.assert(adwxHourly({ start: '2026-11-26T00:00', vars: ['visibility_hm'], data: { LFBP: [[95, null]] } }, 'LFBP').visibility.join() === '9500,', 'adwxHourly visibility_hm');
  console.assert((() => { const h = adwxHourly({ start: '2026-11-26T00:00', vars: ['temperature_2m', 'cape'], data: { LFBP: [[5, 6], [0, 10]] } }, 'LFBP'); return h.time[1] === '2026-11-26T01:00' && h.cape[1] === 10 && h.temperature_2m[0] === 5; })(), 'adwxHourly');
  // série du terrain si elle couvre toutes les heures demandées (sinon null : Open-Meteo)
  const adH = (id, ...ts) => { const h = adwxHourly(ADWX, id); return h && ts.every((t) => h.time.includes(roundHour(new Date(t)))) ? h : null; };
  // ---------- météo de secours quand Open-Meteo refuse cette connexion (limite atteinte, panne) : prévision des terrains publiée
  // par la collecte GitHub (adwx.json, autre connexion), terrain le plus proche du point ; vent en altitude approché par niveaux standard
  let omFallback = null;   // heure de la prévision de secours utilisée pendant le dernier calcul (affichée dans les alertes)
  const adNear = (p, t, max = 25) => {
    let best = null, bd = max;
    for (const a of A.APTS) { if (!ADWX || !ADWX.data || !ADWX.data[a.icao]) continue; const d = distNm(p, [+a.la, +a.lo]); if (d < bd) { const h = adH(a.icao, t); if (h) { bd = d; best = { a, h, k: h.time.indexOf(roundHour(new Date(t))), elevFt: +a.elev || 0 }; } } }
    if (best) omFallback = ADWX.generated || '?';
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
  // Vent à l'altitude exacte (interpolé entre les niveaux de pression encadrants, via leur géopotentiel)
  // et à l'heure de passage de chaque point.
  async function windsAloft(points, ft, times) {
    const days = [...new Set(times.map((t) => t.toISOString().slice(0, 10)))].sort();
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
    const ap = list.map(([id]) => A.aptByIcao[id]), days = list.map(([, t]) => t.toISOString().slice(0, 10)).sort();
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
  async function elevations(points) {
    try {
      const n = 2 ** ELEV_Z;
      const px = points.map(([la, lo]) => { const x = (lo + 180) / 360 * n, s2 = Math.log(Math.tan(Math.PI / 4 + rad(la) / 2)), y = (1 - s2 / Math.PI) / 2 * n; return [Math.floor(x), Math.floor(y), Math.min(255, Math.floor((x % 1) * 256)), Math.min(255, Math.floor((y % 1) * 256))]; });
      const tiles = await Promise.all(px.map(([x, y]) => elevTile(x, y)));
      // plus haut des 3 × 3 pixels autour du point (~225 m) : les sommets pointus ne sont pas sous-estimés (marge de sécurité)
      return px.map(([, , i, j], k) => { const { data: d, width: w, height: h } = tiles[k]; let m = -1e9;
        for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) { const x = Math.min(w - 1, Math.max(0, i + di)), y = Math.min(h - 1, Math.max(0, j + dj)), o = (y * w + x) * 4; m = Math.max(m, terrarium(d[o], d[o + 1], d[o + 2])); }
        return Math.max(0, m); });
    } catch (e) {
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
  function slotOverlap(slot, dayStartMs, t0, t1) {
    const s = +slot.slice(0, 2) * 60 + +slot.slice(2, 4), e = +slot.slice(5, 7) * 60 + +slot.slice(7, 9);
    const a = dayStartMs + s * 6e4, b = dayStartMs + (e <= s ? e + 1440 : e) * 6e4;
    return a < t1 && b > t0;
  }

  // ---------- activité d'une zone R / D à l'heure du vol, d'après sa remarque AIP et les NOTAM
  // 'active' (H24, horaire publié couvrant le vol ou NOTAM d'activation), 'inactive' (horaire publié hors du vol), 'activable' (sur NOTAM / AUP, inconnu)
  const DAYS = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];
  function zoneStatus(z, t0, t1, notams = []) {
    const r = (z.rmk || '').replace(/\s+/g, ' '), key = z.id.replace(/\s/g, '');
    const nt = notams.find((n) => (n.q || '')[0] === 'R' && new RegExp(`\\b${key.replace(/(\D)(\d)/g, '$1 ?$2').replace(/(\d)([A-Z])/g, '$1 ?$2')}\\b`).test(n.e || '') && Date.parse(n.from) < t1 && !(Date.parse(n.to) < t0));
    if (nt) return { st: 'active', why: `NOTAM ${nt.ref}` };
    if (/^(?:Activity\s*:?\s*)?H24\b/i.test(r)) return { st: 'active', why: 'H24' };
    const m = /^Activity\s*:?\s*(.*?)(?:Other times|Activités|$)/i.exec(r);
    if (m && !/possible|NOTAM\b.*announced|announced/i.test(m[1].slice(0, 30))) {
      const sum = /SUM\s*:?\s*-\s*1\s*H/i.test(r) && isSummer(new Date(t0)) ? 60 : 0;
      const slots = [...m[1].matchAll(/((?:MON|TUE|WED|THU|FRI|SAT|SUN)(?:\s*-\s*(?:MON|TUE|WED|THU|FRI|SAT|SUN))?)[^:]*:\s*(\d{4})\s*-\s*(\d{4})/g)];
      if (slots.length) {
        const on = (t) => { const d = new Date(t), dow = d.getUTCDay(), mn = d.getUTCHours() * 60 + d.getUTCMinutes() + sum;
          return slots.some(([, days, a, b]) => { const [d0, d1 = d0] = days.split(/\s*-\s*/).map((x) => DAYS.indexOf(x)), inDay = d0 <= d1 ? dow >= d0 && dow <= d1 : dow >= d0 || dow <= d1;
            return inDay && mn >= +a.slice(0, 2) * 60 + +a.slice(2) && mn <= +b.slice(0, 2) * 60 + +b.slice(2); }); };
        const act = [t0, (t0 + t1) / 2, t1].some(on);
        return { st: act ? 'active' : 'inactive', why: `horaire AIP ${m[1].slice(0, 70).trim()}${act ? '' : ' (hors horaire, sauf NOTAM)'}` };
      }
    }
    return { st: 'activable', why: /NOTAM/i.test(r) ? 'activation par NOTAM' : /AUP|UUP/.test(r) ? 'activation AUP/UUP' : 'activation possible' };
  }
  console.assert((() => { const wed10 = Date.UTC(2026, 10, 25, 10), sun10 = Date.UTC(2026, 10, 29, 10), z = { id: 'R 13 A1', rmk: 'Activity: MON-THU except HOL: 0700- 2359. FRI: 0700- 1600.Other times, possible activation by NOTAM. SUM:-1HR.' };
    return zoneStatus(z, wed10, wed10 + 36e5).st === 'active' && zoneStatus(z, sun10, sun10 + 36e5).st === 'inactive' && zoneStatus({ id: 'R 9 A', rmk: 'H24 Activités' }, wed10, wed10).st === 'active'
      && zoneStatus({ id: 'R 2', rmk: 'Possible activation H24' }, wed10, wed10).st === 'activable' && zoneStatus({ id: 'R 46 G', rmk: 'Possible activation' }, wed10, wed10 + 36e5, [{ q: 'RRCA', e: 'R46 G ACTIVE', ref: 'X', from: '2026-11-25T08:00Z', to: '2026-11-25T12:00Z' }]).st === 'active'; })(), 'zoneStatus');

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

  // route de vallée : dans un couloir de ±15 NM (grille 3 NM), chemin dont le point le plus haut est le plus bas possible ; départ et arrivée au centre
  function lowPath(el, V) {   // el[colonne][j] en ft
    const c0 = V.indexOf(0);
    let best = V.map((_, j) => (j === c0 ? { max: el[0][c0], d: 0, path: [c0] } : null));
    for (let u = 1; u < el.length; u++) best = V.map((_, j) => {
      let o = null;
      for (const k of [j - 1, j, j + 1]) { const p = best[k]; if (!p) continue; const m = Math.max(p.max, el[u][j]), d = p.d + Math.abs(V[j] - V[k]); if (!o || m < o.max - 50 || (m <= o.max + 50 && d < o.d)) o = { max: m, d, path: [...p.path, j] }; }
      return o;
    });
    return best[c0];
  }
  console.assert((() => { const r = lowPath([[0, 0, 0], [0, 0, 0], [100, 5000, 9000], [0, 0, 0], [0, 0, 0]], [-3, 0, 3]); return r.max === 100 && r.path[2] === 0 && r.path[4] === 1; })(), 'lowPath');
  async function valleyRoute(a, b) {
    const D = distNm(a, b), tc = bearing(a, b), nu = Math.max(4, Math.round(D / 3)), V = [-15, -12, -9, -6, -3, 0, 3, 6, 9, 12, 15];
    const grid = []; for (let u = 0; u <= nu; u++) { const c = destPt(a, tc, D * u / nu); grid.push(V.map((v) => (v ? destPt(c, tc + 90, v) : c))); }
    const flat = await elevations(grid.flat()), r = lowPath(grid.map((row, u) => row.map((_, j) => (flat[u * V.length + j] || 0) * 3.281)), V);
    if (!r) return null;
    const pts = [];   // points tournants : changements de direction du chemin, espacés d'au moins 6 NM
    for (let u = 1; u < nu; u++) { const [p0, p1, p2] = r.path.slice(u - 1, u + 2), q = grid[u][p1]; if (p1 - p0 !== p2 - p1 && (!pts.length || distNm(q, pts[pts.length - 1]) >= 6)) pts.push(q); }
    return { pts: pts.slice(0, 10), maxFt: Math.round(r.max) };
  }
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
  function rwyLength(v) {
    const m = ((v && v.rwy) || []).map((s) => +String(s).split(/\s*x\s*/)[0]).filter(Boolean);
    return m.length ? Math.max(...m) : null;
  }
  const isGrass = (v) => { const s = (v && v.surface) || []; return s.length > 0 && !s.some((x) => /^(Revêtue|Paved)$/i.test(x)); };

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
  function openForm() {
    const f = store.get('form', {});
    const next = new Date(Date.now() + 3600e3); next.setMinutes(0, 0, 0);
    const reg = f.reg && FLEET.some((x) => x.reg === f.reg) ? f.reg : FLEET[0].reg;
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
        <label class="full">Points tournants (terrains OACI ou points VFR comme BP-N, optionnel) <button type="button" class="pick-btn" data-pick="pf-wps" title="Choisir sur la carte">📍</button> <span class="meta">📍 puis clic sur la carte pour ajouter un point</span><input id="pf-wps" value="${esc(f.wps || '')}" placeholder="LFBX BI-N"></label>
        <label>Point de sortie (départ)<select id="pf-exit"><option value="auto">Auto (le plus direct)</option><option value="none">Aucun (direct)</option></select></label>
        <label>Point d'entrée (arrivée)<select id="pf-entry"><option value="auto">Auto (le plus direct)</option><option value="none">Aucun (direct)</option></select></label>
        <label>Départ (heure locale)<input id="pf-time" type="datetime-local" value="${localInput(next)}">${tzWarn() ? `<span class="warn" style="display:block">${esc(tzWarn())}</span>` : ''}</label>
        <div class="full row pf-days" role="group" aria-label="Choisir le jour du départ"><button type="button" class="btn" data-day="today">Aujourd'hui</button><button type="button" class="btn" data-day="tomorrow">Demain</button><button type="button" class="btn" data-day="sat">Samedi</button><span class="meta" id="pf-days-note" role="status"></span></div>
        <label>Dégagement (destination finale) <button type="button" class="pick-btn" data-pick="pf-alt" title="Choisir sur la carte">📍</button><input id="pf-alt" list="apt-list" value="${esc(f.alt || '')}" placeholder="LFRD" autocomplete="off"></label>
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
        <label>Vol local : durée (min) / rayon (NM)<span class="row"><input id="pf-ldur" type="number" min="10" max="300" step="10" value="${esc(f.ldur || 60)}" style="width:70px"><input id="pf-lrad" type="number" min="3" max="40" value="${esc(f.lrad || 15)}" style="width:60px"></span></label>
        <label>Prix du carburant aux escales (€/L, option)<input id="pf-fuelprice" type="number" min="0" max="10" step="0.01" value="${esc(f.fuelPrice || '')}"></label>
        <label class="full" title="Pour chaque escale : passager avant / passagers arrière / bagages (kg) au départ de cette escale. Ex. « LFCH:0/0/15 » = on dépose le passager à Arcachon">Charges différentes au départ des escales (option)<input id="pf-stload" value="${esc(f.stload || '')}" placeholder="ex. LFCH:0/0/15 LFBP:75/0/10"></label>
        <label>Temps d'escale (min)<input id="pf-turn" type="number" min="0" max="600" step="5" value="${esc(f.turn ?? 45)}"></label>
        <label>Avitaillement aux escales<select id="pf-refuel"><option value="0" ${f.refuel ? '' : 'selected'}>Non (carburant restant)</option><option value="1" ${f.refuel ? 'selected' : ''}>Oui (plein du réservoir principal)</option></select></label>
        <label>Dégagements des escales (dans l'ordre, vide = auto)<input id="pf-stalts" value="${esc(f.stalts || '')}" placeholder="auto : terrain à METAR le plus proche" autocomplete="off"></label>
        </div></details>
        <div class="full step-nav"><button type="button" class="btn" data-goto-step="2">Suivant : avion et chargement ›</button></div>
      </div>
      <div class="prep-form pf-step" data-stepp="2">
        <label>Avion<select id="pf-reg">${FLEET.map((a) => `<option value="${a.reg}" ${a.reg === reg ? 'selected' : ''}>${a.reg} — ${esc(TYPES[a.type].label)}</option>`).join('')}</select></label>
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
      const ac = FLEET.find((x) => x.reg === $('#pf-reg').value), T = TYPES[ac.type], o = store.get('arms.' + ac.reg, {});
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
    const defs = () => { const p = $('#pf-defaults'); if (!p) return; const g = (i) => +($(i).value || 0); const t = loadText({ reg: $('#pf-reg').value, m1: g('#pf-m1'), m2: g('#pf-m2'), m3: g('#pf-m3'), m4: g('#pf-m4'), fuel: g('#pf-fuel') });
      p.innerHTML = `Chargement utilisé : <b>${esc(t)}</b>${seen2 ? '' : ' <span class="warn">(valeurs par défaut, non vérifiées)</span>'} <button type="button" class="btn" data-goto-step="2">Changer</button>`; };
    $('#pf-formwrap').addEventListener('click', (e) => { if (e.target.closest('[data-step="2"], [data-goto-step="2"]')) { seen2 = true; store.set('loadSeen', true); defs(); } });   // délégué : le bouton « Changer » est recréé à chaque mise à jour
    ['#pf-reg', '#pf-m1', '#pf-m2', '#pf-m3', '#pf-m4', '#pf-fuel'].forEach((i) => $(i).addEventListener('input', defs)); $('#pf-reg').addEventListener('change', defs); defs();
    const syncAux = () => {
      fillArms();
      const ac = FLEET.find((x) => x.reg === $('#pf-reg').value), T = TYPES[ac.type];
      $('#pf-aux-l').style.display = T.fuel.tanks.length > 1 ? '' : 'none';
      $('#pf-immat').placeholder = ac.reg;
      $('#pf-acnote').textContent = ac.note || T.source ? `ℹ️ ${[ac.note, T.source && 'Données : ' + T.source].filter(Boolean).join(' — ')}` : '';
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
    const loadPilot = () => { const pr = store.get('pilots', {})[$('#pf-pil').value.trim()]; showLog(); if (!pr) return; if (pr.m) $('#pf-m1').value = pr.m; $('#pf-lic').value = pr.lic || ''; $('#pf-med').value = pr.med || ''; $('#pf-nuit').checked = !!pr.nuit; };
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
    $('#pf-train').addEventListener('click', trainingStart);
    $('#pf-where').addEventListener('click', async () => {
      const prog = $('#pf-prog'), my = ++runSeq, dep = $('#pf-dep');
      // premier essai, formulaire vide : départ = terrain de l'accueil (1er terrain ★, LFBP sinon), comme la carte « Bonjour »
      if (!A.aptByIcao[dep.value.trim().toUpperCase()]) dep.value = whereHome(A.store.get('favs', []), A.aptByIcao);
      prog.textContent = 'Recherche des destinations…'; prog.scrollIntoView({ block: 'center', behavior: window.AWW_ou ? 'auto' : 'smooth' });   // nouveau graphisme : un défilement encore en cours couperait le haut de la liste
      try {
        const f = readForm(), min = +$('#pf-where-min').value || 60, w = await whereToFly(f, min, (t) => { if (my === runSeq) prog.textContent = t; });
        if (my === runSeq) { $('#pf-out').innerHTML = w.html; prog.textContent = ''; $('#pf-more').open = false; showResult({ ...f, where: min }, true); if (window.AWW_ou) window.AWW_ou({ ...w, f }, $('#pf-out')); }   // nouveau graphisme : même liste, présentée par redesign/ou.js
      } catch (e) { if (my === runSeq) { prog.textContent = '⚠️ ' + e.message; showForm(); } }
    });
    $('#pf-out').addEventListener('click', (e) => {
      const dy = e.target.closest('[data-where-day]'); if (dy) { $('#pf-time').value = shiftDay($('#pf-time').value, dy.dataset.whereDay); $('#pf-where').click(); return; }
      const m = e.target.closest('[data-where-min]'); if (m) { $('#pf-where-min').value = m.dataset.whereMin; $('#pf-where').click(); return; }
      const x = e.target.closest('[data-goto]'); if (!x) return; $('#pf-arr').value = x.dataset.goto; $('#pf-wps').value = ''; $('#pf-stages').value = ''; $('#pf-alt').value = ''; showNext = true; run(false); });
    $('#pf-out').addEventListener('change', (e) => { if (e.target.id === 'where-hour' && /^\d\d:\d\d$/.test(e.target.value)) { $('#pf-time').value = `${$('#pf-time').value.slice(0, 10)}T${e.target.value}`; $('#pf-where').click(); } });   // l'heure choisie dans « Où voler ? » relance la recherche
    ['#pf-dep', '#pf-arr', '#pf-alt', '#pf-stages', '#pf-wps', '#pf-reg'].forEach((x) => $(x) && $(x).addEventListener('change', adCheckHtml));
    const aip = loadAip().then(adCheckHtml).catch(() => {});
    // navs enregistrées (sur cet appareil) : tout le formulaire sauf l'heure
    $('#pf-fav-save').addEventListener('click', async () => {
      const f = readForm(), name = await window.AWW_ask('Nom de la nav :', [f.dep, f.arr, ...(f.stages || '').split(/\s+/).filter(Boolean)].join(' → ') + (f.rt ? ' (A/R)' : ''));
      if (!name) return;
      const favs = store.get('favs', []).filter((x) => x.name !== name);
      favs.unshift({ name, form: Object.fromEntries(FORM_KEYS.filter((k) => k !== 'time').map((k) => [k, f[k]])) });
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
    const base = FLEET.find((x) => x.reg === f.reg) || FLEET[0];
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

  let routeLayer = null, lastTrip = null, lastForm = null;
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
    const b0 = trip[0], bN = trip[trip.length - 1], al = trip.flatMap((b) => alertsOf(b));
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
        ${row('Vent de face moyen', A1.head + ' kt', B1.head + ' kt', cmp(A1.head, B1.head))}${row('Météo en route', WXTXT[A1.wx], WXTXT[B1.wx], cmp(A1.wx, B1.wx))}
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
      b.mountain = mountainOf(b);
      b.altCmp = await altitudeCompare(b, b.mids, b.depElev).catch((e) => { console.warn('altitudes', e); return null; });
      b.optAlt = await optimalAltitudes(b).catch((e) => { console.warn('altitude optimale', e); return null; });
      b.changes = snapshotDiff(b);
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
    const dw = await dayWx(trip).catch((e) => { console.warn('météo du jour', e); return null; });
    trip.forEach((b) => { b.dayWx = dw; });
    return trip;
  }
  let runSeq = 0, showNext = false;
  // résultat montré tout de suite : formulaire replié en une ligne « LFBP → LFBZ · 2500 ft · 14:00 ✎ Modifier », puis défilement jusqu'au verdict.
  // Seulement après un clic sur Calculer / PDF / Excel ou un premier résultat (lien partagé, rappel) : jamais pendant un recalcul en arrière-plan
  // (« Mettre à jour », « Surveiller », curseur du départ simulé), qui ne doit pas faire perdre sa place à l'utilisateur.
  const whereHome = (favs, apts) => favs.find((x) => typeof x === 'string' && apts[x]) || 'LFBP';
  console.assert(whereHome([], { LFBP: 1 }) === 'LFBP' && whereHome(['XXXX', 'LFCP'], { LFCP: 1 }) === 'LFCP' && whereHome([{ name: 'nav' }], {}) === 'LFBP', 'whereHome');
  // chargement utilisé pour le calcul, montré avant « Calculer » (les valeurs par défaut ne doivent pas passer inaperçues)
  const loadText = (f) => `${f.reg} · pilote ${f.m1} kg · avant ${f.m2} kg · arrière ${f.m3} kg · bagages ${f.m4} kg · carburant ${f.fuel} L`;
  console.assert(loadText({ reg: 'F-HAFF', m1: 80, m2: 0, m3: 0, m4: 10, fuel: 100 }) === 'F-HAFF · pilote 80 kg · avant 0 kg · arrière 0 kg · bagages 10 kg · carburant 100 L', 'loadText');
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
      lastForm = f;
      if (f.local && f.dep && A.aptByIcao[f.dep]) { prog.textContent = 'Vol local : météo, espaces et carburant…'; const h = await localPrep(f); if (my === runSeq) { out.innerHTML = h; prog.textContent = ''; showResult(f, show); } return; }
      if (!f.dep || !f.arr) throw new Error('Indique un terrain de départ et un terrain d\'arrivée.');
      const trip = await buildTrip(f, (t) => { if (my === runSeq) prog.textContent = t; });
      if (my === runSeq) prog.textContent = 'Créneaux de départ…';
      trip[0].slots = await departureSlots(trip).catch((e) => { console.warn('créneaux', e); return null; });
      if ((trip[0].depT - Date.now()) / 864e5 > 15) trip[0].clim = await climatology(trip).catch((e) => { console.warn('climatologie', e); return null; });
      if (my !== runSeq) return;   // un calcul plus récent a été lancé entre-temps : on n'affiche pas l'ancien
      // VAC des terrains de la route : mises en cache pour être consultables hors ligne
      if (window.caches) caches.open('aww-offline-vac').then((c) => Promise.all([...new Set(trip.flatMap((b) => [b.f.dep, b.f.arr, b.f.alt]).filter(Boolean))]
        .map((id) => fetch(`data/vac/${id}.pdf`).then((r) => r.ok && c.put(`data/vac/${id}.pdf`, r)).catch(() => {})))).catch(() => {});
      drawTrip(trip);
      timeSlider(trip);
      try {
        A.setNotamWindow(new Date(trip[0].depT.getTime() - 30 * 6e4), new Date(trip[trip.length - 1].eta.getTime() + 30 * 6e4));
        if (window.AWW_setFlightTimes) window.AWW_setFlightTimes(trip[0].depT, trip[trip.length - 1].eta);
      } catch (e) { console.warn(e); }
      // vol simple : météo du jour, créneaux, coût et liste de contrôle rangés dans les onglets ; voyage : au-dessus des étapes
      const top = { wx: wxStripHtml(trip) + slotsHtml(trip) + planBHtml(trip) + climHtml(trip), res: costHtml(trip) + rulesHtml(trip) + checkHtml(trip[0], '') };
      out.innerHTML = verdictHtml(trip) + (trip.length > 1
        ? top.wx + tripHtml(trip) + refuelHtml(trip) + top.res + trip.map((b, i) => `<details class="stage" ${i === 0 ? 'open' : ''}><summary>Étape ${b.stage} : ${esc(b.f.dep)} → ${esc(b.f.arr)} · ${utc(b.depT)} → ${utc(b.eta)}</summary>${summaryHtml(b, '-' + i)}</details>`).join('')
        : summaryHtml(trip[0], '-0', top));
      trip.forEach((b, i) => bindSummary(b, '-' + i));
      const csv = $('#pf-cost-csv'); if (csv) csv.addEventListener('click', () => download(new Blob(['\ufeff' + costCsv(trip)], { type: 'text/csv;charset=utf-8' }), `cout_${trip[0].f.dep}-${trip[trip.length - 1].f.arr}_${trip[0].depT.toISOString().slice(0, 10)}.csv`));
      const ck = $('#pf-check'); if (ck) ck.addEventListener('change', (e) => { const st = store.get(checkKey(trip[0]), []); st[+e.target.dataset.i] = e.target.checked; store.set(checkKey(trip[0]), st); });
      lastTrip = trip; window.AWW_LASTTRIP = trip;
      prog.textContent = '';
      showResult(f, show);
      if (window.AWW_resultat) window.AWW_resultat(trip, out);   // nouveau graphisme : même résultat, autre présentation (redesign/resultat.js)
      const histId = makePdf ? Date.now() : null;
      if (makePdf) histStart(histId, trip);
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
      trip.forEach(snapshotSave);   // chaque calcul garde une photo (tendance d'un briefing à l'autre)
    } catch (e) {
      console.error(e); prog.textContent = '';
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
  async function saveOfflineMap(b, sfx) {
    const st = $('#pf-offline-st' + sfx), say = (t) => { if (st) st.textContent = t; };
    if (!window.caches) { say('Ce navigateur ne permet pas de garder la carte.'); return; }
    const pts = (window.AWW_LASTTRIP || [b]).flatMap((x) => x.pts.concat(x.f.alt && A.aptByIcao[x.f.alt] ? [[A.aptByIcao[x.f.alt].la, A.aptByIcao[x.f.alt].lo]] : []));
    const tiles = routeTiles(pts, b.f.local ? Math.max(10, b.f.lrad || 15) : 10).slice(0, 1500);
    await caches.delete(TILE_CACHE);   // shortcut: une seule route gardée à la fois (quelques Mo) ; garder plusieurs routes si le club le demande
    const c = await caches.open(TILE_CACHE), tpl = window.AWW_GEOPF.oaci;
    let ok = 0, bad = 0, i = 0;
    const worker = async () => {
      while (i < tiles.length) {
        const [z, x, y] = tiles[i++].split('/'), u = tpl.replace('{z}', z).replace('{x}', x).replace('{y}', y);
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
    return mergeFreqs(radioCard(b).map((r) => ({ k: r[0].replace(/ · .*$/, ''), f: (String(r[1]).match(/\d{3}\.\d{2,3}/) || [])[0] })).filter((r) => r.f));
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
    const f = b.f, F = fuelLines(b), loc = (d) => d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
    const rw = (i) => (i && i.rw ? rwyNum(i.rw.best.qfu) : '—'), qnh = (A.metars[f.dep] || {}).altim;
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
    on('pf-pax', () => { const w = window.open('', '_blank'); if (!w) { alert('Fenêtre bloquée : autoriser les fenêtres de ce site.'); return; } w.document.write(paxBrief(b)); w.document.close(); w.focus(); setTimeout(() => w.print(), 300); });
    on('pf-efato', async () => {
      const st = $('#pf-fields-st' + sfx), out = $('#pf-efato-out' + sfx); st.textContent = 'Recherche des champs dans l\'axe…';
      try {
        const x = await efatoPlan(b); st.textContent = '';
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
        const o = await osmObstacles(b); st.textContent = ''; b.osmObst = o;
        const hi = o.turbines.filter((t) => t.top && t.top > (b.f.ft - 1000));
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
      try { b.arrPhoto = await airfieldPhoto(b); box.innerHTML = `<img src="${b.arrPhoto.url}" alt="Photo du terrain ${esc(b.f.arr)}" style="width:100%;border-radius:6px">${b.arrPhoto.runway ? '' : '<br>Pistes non trouvées sur OpenStreetMap : pas de schéma de circuit.'}<br>Photo © Esri World Imagery · pistes © OpenStreetMap · schéma calculé (côté et altitude d\'après la VAC) : le circuit officiel est sur la VAC. Image reprise dans le PDF.`; }
      catch (e) { box.textContent = '⚠️ ' + (e.message || e); }
    });
    on('pf-fields', async () => {
      const st = $('#pf-fields-st' + sfx), out = $('#pf-fields-out' + sfx); st.textContent = 'Recherche OpenStreetMap…';
      try {
        b.fields = await rescueFields(b); st.textContent = '';
        out.innerHTML = `<p class="meta">🌾 ${b.fields.length ? `${b.fields.length} champs (le plus grand par tranche de 5 NM, à moins de 1,5 NM de la route) : ${b.fields.map((x) => `${x.along.toFixed(0)} NM (${x.L} × ${x.W} m, ${x.d.toFixed(1)} NM)`).join(' · ')}` : 'aucun grand champ trouvé près de la route'}. Repérés sur OpenStreetMap (prairies, cultures) : clôtures, lignes électriques, pente et cultures hautes inconnues — à reconnaître en vol. Taille d'après le rectangle englobant.</p>`;
        if (routeLayer) b.fields.forEach((x) => L.circleMarker(x.c, { radius: 5, color: '#fff', weight: 1, fillColor: '#2ecc40', fillOpacity: .9 }).bindTooltip(`Champ ${x.L} × ${x.W} m (${esc(x.kind || '')}) — ${x.along.toFixed(0)} NM`, { className: 'tip' }).addTo(routeLayer));
        const sv = $('#pf-vp' + sfx); if (sv && b.vprofile) { sv.outerHTML = PV.cutSvg(b.vprofile, b, { id: 'pf-vp' + sfx }); PV.cursorOn(b, $('#pf-vp' + sfx), $('#pf-vpinfo' + sfx)); }
      } catch (e) { st.textContent = '⚠️ ' + (e.message || e); }
    });
    on('pf-gpx', () => PV.exportGpx(b));
    on('pf-send', (e) => sendToApp(b, ($('#pf-app' + sfx) || {}).value, e.currentTarget));
    const appSel = $('#pf-app' + sfx); if (appSel) appSel.addEventListener('change', () => store.set('sendApp', appSel.value));
    on('pf-fpl', () => PV.exportFpl(b));
    on('pf-update', () => run(false));
    on('pf-knee', () => kneeboard(b).catch((e) => { console.error(e); $('#pf-prog').textContent = 'Fiche de genou : ' + e.message; }));
    document.querySelectorAll('#pf-out [data-note]:not([data-b])').forEach((el) => (el.dataset.b = 1) && el.addEventListener('click', () => { const id = el.dataset.note, ta = document.getElementById('pf-note-' + id + sfx); const all = store.get('adnotes', {}); if (ta.value.trim()) all[id] = ta.value.trim().slice(0, 600); else delete all[id]; store.set('adnotes', all); el.textContent = 'Enregistré ✔'; }));
    document.querySelectorAll('#pf-out [data-propose]:not([data-b])').forEach((el) => (el.dataset.b = 1) && el.addEventListener('click', async () => { const id = el.dataset.propose, cfg = window.AWW_CONFIG || {}; if (!cfg.contact) return;
      const tarif = await window.AWW_ask(`Taxe d'atterrissage à ${id} (ex. « 12 € TTC, gratuit FFA ») :`, ''); if (tarif === null) return; const info = (await window.AWW_ask('Autre info utile (accueil, carburant, taxi, restaurant…) :', '')) || '';
      location.href = `mailto:${cfg.contact}?subject=${encodeURIComponent(`[Aéro Météo] Escale ${id}`)}&body=${encodeURIComponent(`Terrain : ${id}\nTaxe : ${tarif}\nInfo : ${info}\nRelevé : ${new Date().toISOString().slice(0, 10)}`)}`; }));
    ['pf-lmk1', 'pf-lmk2'].forEach((id) => on(id, (e) => { $('#pf-wps').value = e.target.dataset.wps; $('#pf-exit').value = 'none'; run(false); }));
    on('pf-routes', compareRoutes);
    document.querySelectorAll('#pf-out [data-setalt]:not([data-b])').forEach((el) => (el.dataset.b = 1) && el.addEventListener('click', () => { if (b.stage && b.stage < b.nStages) { const st = ($('#pf-stalts').value || '').split(/\s+/); st[b.stage - 1] = el.dataset.setalt; $('#pf-stalts').value = st.join(' ').trim(); } else $('#pf-alt').value = el.dataset.setalt; run(false); }));
    on('pf-watch', (e) => watchToggle(b.trip || [b], e.target));
    document.querySelectorAll('#pf-out [data-esc-mail]:not([data-b])').forEach((el) => (el.dataset.b = 1) && el.addEventListener('click', (e) => {
      e.preventDefault(); const id = el.dataset.escMail, m = A.escaleOf(id).mail_escale, t = A.pprText(id);
      location.href = `mailto:${m}?subject=${encodeURIComponent(t.subject)}&body=${encodeURIComponent(t.body)}`;
    }));
    on('pf-optleg', (e) => { $('#pf-legft').value = e.target.dataset.legft; run(false); });
    on('pf-optalt', (e) => { $('#pf-legft').value = ''; $('#pf-ft').value = e.target.dataset.ft; $('#pf-ft').dispatchEvent(new Event('change')); run(false); });
    on('pf-ics', () => exportIcs(b));
    on('pf-gps', () => PV.flightMode(b.trip || [b]));
    on('pf-share', () => shareFlight(sfx));
    on('pf-logit', (e) => {
      const trip = b.trip || [b];
      addLog(b.f.pil, { d: localInput(b.depT).slice(0, 10), n: trip.length, i: false, reg: b.f.ac.reg, r: [trip[0].f.dep, ...trip.map((x) => x.f.arr)].join('-') });
      e.target.textContent = '📓 Ajouté au carnet ✔'; e.target.disabled = true;
    });
    on('pf-icao-copy', (e) => { navigator.clipboard.writeText(icaoRoute(b)).then(() => { e.target.textContent = 'Copié ✔'; }, () => { e.target.textContent = 'Copie impossible : sélectionner le texte'; }); });
    if (b.gramet && !b.gramet.err && $('#pf-gramet' + sfx)) PV.drawGramet($('#pf-gramet' + sfx), b.gramet, b);
    PV.bindProfile(b, sfx);
    bindWhatIf(b, sfx);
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
  console.assert((() => { const a = nightAt(new Date('2026-06-21T00:30Z'), 43.38, -0.42), b = nightAt(new Date('2026-06-21T12:00Z'), 43.38, -0.42), c = nightAt(new Date('2026-06-20T21:00Z'), 43.38, -0.42);
    return a.dark && a.night.toISOString().startsWith('2026-06-20T20') && !b.dark && c.dark; })(), 'nightAt : arrivée après minuit UTC = nuit');
  function nightInfo(b) {
    const s = b.sun; if (!s) return null;
    const end = (b.legs[b.legs.length - 1] || {}).b, nE = end && nightAt(b.eta, end[0], end[1]);
    const night = nE ? nE.night : new Date(s.set.getTime() + 30 * 6e4), day = b.sunDep ? new Date(b.sunDep.rise.getTime() - 30 * 6e4) : null;
    // nuit aéronautique point par point (à l'endroit où l'on passe)
    const pts = b.legs.map((lg) => { const x = nightAt(lg.eto, lg.b[0], lg.b[1]); return { id: lg.to, eta: lg.eto, night: x ? x.night : null, dark: !!(x && x.dark) }; });
    const firstDark = pts.find((x) => x.dark);
    return { set: s.set, night, day, latestDep: new Date(night.getTime() - b.totMin * 6e4), late: nE ? nE.dark : b.eta > night, early: day && b.depT < day, pts, firstDark };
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
    const at = (m) => P.map((x) => { const t = day.getTime() + m * 6e4 + x.off; return { ...x, t, w: wxAt(x.pt, t) }; });
    // bande du haut : avis le plus défavorable de la route pour chaque départ possible
    $('#ts-bar').innerHTML = Array.from({ length: (hi - lo) / 15 + 1 }, (_, i) => { const r = at(lo + i * 15).map((x) => x.w).filter(Boolean); const lv = r.length ? Math.max(...r.map((w) => w.lv)) : null;
      return `<i style="background:${lv == null ? 'transparent' : WXCOL[lv]}"></i>`; }).join('');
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
        L.polyline([R[i - 1].pt.p, R[i].pt.p], { color: WXCOL[lv], weight: 18, opacity: .5, interactive: false, pane: 'wxband' }).addTo(tsLayer); }
      R.forEach((x) => { if (!x.w) return; const w = x.w, d = w.ws >= 3 ? w.wd : null, len = Math.min(12, 4 + w.ws / 2.5);
        L.marker(x.pt.p, { icon: L.divIcon({ className: 'ts-mk', iconSize: [34, 34], iconAnchor: [17, 17],
          html: `<svg width="34" height="34" viewBox="0 0 34 34">${d != null ? `<g transform="rotate(${d} 17 17)"><path d="M17 11V${(11 - len).toFixed(1)}" stroke="#0b2a44" stroke-width="3.4" stroke-linecap="round"/><path d="M17 11V${(11 - len).toFixed(1)}" stroke="#fff" stroke-width="1.6" stroke-linecap="round"/></g>` : ''}<circle cx="17" cy="17" r="6.5" fill="${WXCOL[w.lv]}" stroke="#fff" stroke-width="2"/>${w.storm ? '<text x="17" y="21" text-anchor="middle" font-size="9">⚡</text>' : ''}</svg>` }) })
          .bindTooltip(`${esc(x.pt.lbl)} · passage ${hm(Math.round((x.t - day) / 6e4))} (heure locale)<br>${esc(WXTXT[w.lv])}${w.why.length ? ' : ' + esc(w.why.join(', ')) : ''}<br>vent ${Math.round(w.wd)}° ${Math.round(w.ws)} kt${w.gust >= 20 ? ` rafales ${Math.round(w.gust)}` : ''} · nuages bas ${w.low ?? '?'} %${w.base != null ? ` base ~${w.base} ft sol` : ''}`, { className: 'tip' }).addTo(tsLayer); });
      const ws = R.map((x) => x.w).filter(Boolean), lv = ws.length ? Math.max(...ws.map((w) => w.lv)) : 0, why = [...new Set(ws.flatMap((w) => w.why))];
      $('#ts-out').innerHTML = `<b style="color:${WXCOL[lv]}">●</b> ${hm(m)} → ${hm(m + Math.round(dur / 6e4))} · ${esc(WXTXT[lv])}`;
      $('#ts-why').textContent = why.slice(0, 4).join(', ') || 'rien de signalé sur la route';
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
        const here = routePosAt(b, along), hd = along < 1 ? bearing(here.p, routePosAt(b, 1).p) : bearing(routePosAt(b, along - 1).p, here.p), t = here.at.getTime() + shift;
        plane.setLatLng(here.p); const svg = plane.getElement() && plane.getElement().firstChild; if (svg) svg.style.transform = `rotate(${hd}deg)`;
        const near = R.reduce((a, x) => (Math.abs(x.t - t) < Math.abs(a.t - t) ? x : a), R[0]);
        $('#ts-why').textContent = `En vol ${hm(Math.round((t - day) / 6e4))} · ${Math.round(f * total)} / ${Math.round(total)} NM${near.w ? ` · ${WXTXT[near.w.lv]}, vent ${String(Math.round(near.w.wd)).padStart(3, '0')}° ${Math.round(near.w.ws)} kt` : ''}`;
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
    trip.forEach((b) => drawRoute(b, routeLayer, trip.length === 1 || b.stage === 1));
    trip.forEach((b) => activeZones(b).forEach((z) => L.polygon(z.poly, { color: z.col, weight: 2, fillColor: z.col, fillOpacity: .22, dashArray: z.sure ? null : '6 4' })
      .bindTooltip(`${esc(z.name)}<br>${esc(z.lim)}<br>${esc(z.why)}`, { sticky: true }).addTo(routeLayer)));
    const phone = innerWidth <= 700;   // route visible entre le panneau (gauche), la fiche (droite), la barre (haut) et le curseur horaire (bas)
    // marges = place réellement prise par le panneau et la fiche ouverts (360 px fixes laissaient la route sous le panneau de préparation)
    const box = (sel) => { const e = document.querySelector(sel), r = e && !e.hidden && e.getClientRects().length ? e.getBoundingClientRect() : null; return r && r.width ? r : null; };
    const side = ['#panel', '#detail'].map(box).filter(Boolean), mid = innerWidth / 2;   // la fiche (#detail) peut être à gauche ou à droite selon l'écran
    const left = Math.max(120, ...side.filter((r) => r.left + r.width / 2 < mid).map((r) => r.right + 30)), right = Math.max(60, ...side.filter((r) => r.left + r.width / 2 >= mid).map((r) => innerWidth - r.left + 30));
    const fit = innerWidth - left - right >= 260 ? [[left, 80], [right, 170]] : [[360, 80], [480, 170]];
    map.fitBounds(L.latLngBounds(trip.flatMap((b) => b.pts)).pad(0.1), { paddingTopLeft: phone ? [20, 170] : fit[0], paddingBottomRight: phone ? [20, 220] : fit[1], maxZoom: 10 });
  }

  // ---------------------------------------------------------------- mise à jour J-1 / J : comparaison avec le briefing précédent (3)
  const snapKey = (b) => `${b.userIds.join('-')}|${b.depT.toISOString().slice(0, 10)}`;
  function makeSnap(b) {
    const nt = (n) => ({ ref: n.ref, t: (n.efr || n.e || '').replace(/\s+/g, ' ').slice(0, 110) });
    return {
      at: Date.now(), dep: b.depT.toISOString(),
      notams: [...b.enroute.map((x) => x.n), ...b.obst.map((x) => x.n), ...b.general, ...b.adNotams.flatMap((x) => x.list)].filter((n) => n && n.ref).map(nt),
      rtba: b.rtba.map((r) => ({ id: r.z.id, slots: r.slots.join(','), conflict: r.conflict })),
      wx: b.wxRoute && b.wxRoute.pts ? b.wxRoute.worst : null,
      alerts: alertsOf(b), min: b.totMin, sum: (() => { const x = tripSummary([b]); return { stop: x.stop, imp: x.imp, wx: x.wx, gust: Math.round(x.gust), fuel: x.fuel, head: x.head }; })(), gramet: b.gramet && !b.gramet.err ? PV.grametSummary(b.gramet, b) : null,
      sups: b.sups.map((x) => x.s.num || x.s.title),
      // pour le rappel à l'ouverture du site (sans recalcul) : TAF et NOTAM des terrains, NOTAM RTBA, formulaire
      ids: [b.f.dep, b.f.arr, b.f.alt].filter(Boolean), title: `${b.f.dep} → ${b.f.arr}`,
      tafs: Object.fromEntries([b.f.dep, b.f.arr, b.f.alt].filter(Boolean).map((id) => [id, (A.tafs[id] || {}).rawTAF || ''])),
      adn: b.adNotams.flatMap((x) => x.list.map((n) => n.ref)), rtban: ((A.NOTAM || {}).fir || []).filter((n) => /RTBA/.test(n.e || '')).map((n) => n.ref),
      form: lastForm ? Object.fromEntries(FORM_KEYS.filter((k) => k !== 'time').map((k) => [k, lastForm[k]])) : null,
    };
  }
  function snapshotSave(b) {
    try {
      const all = store.get('snaps', {}), k = snapKey(b);
      const prev = (all[k] || []).filter((x, i, l) => !(i === l.length - 1 && Date.now() - x.at < 30 * 6e4));   // recalculs rapprochés : on remplace la dernière photo
      all[k] = [...prev, makeSnap(b)].slice(-4);
      const keys = Object.keys(all); if (keys.length > 30) keys.sort((x, y) => all[x].slice(-1)[0].at - all[y].slice(-1)[0].at).slice(0, keys.length - 30).forEach((x) => delete all[x]);
      store.set('snaps', all);
    } catch (e) { console.warn('snap', e); }
  }
  // rappel : à l'ouverture du site puis toutes les 30 min, compare les navs des 36 prochaines heures (briefing PDF généré) aux données du moment
  function savedChanges() {
    const N = A.NOTAM || {}, out = [];
    if (!Object.keys(A.tafs).length || !((N.fir || []).length || Object.keys(N.ad || {}).length)) return null;   // données pas encore chargées
    for (const [k, list] of Object.entries(store.get('snaps', {}))) {
      const s = list[list.length - 1], dep = Date.parse(s.dep);
      if (!s.tafs || !s.form || !(dep > Date.now() && dep - Date.now() < 36 * 3600e3)) continue;
      const ch = [];
      for (const id of s.ids) if ((A.tafs[id] || {}).rawTAF && (A.tafs[id] || {}).rawTAF !== s.tafs[id]) {
        const bad = (tafAt(A.tafs[id], new Date(dep)) || {}).bad || [];   // heure de départ : approximation pour l'arrivée (même demi-journée)
        ch.push(`TAF ${id} ${s.tafs[id] ? 'modifié' : 'publié'}${bad.length ? ` — défavorable : ${bad.slice(0, 2).join(', ')}` : ''}`);
      }
      const adn = new Set(s.adn), nAd = s.ids.flatMap((id) => (N.ad[id] || []).map((n) => n.ref)).filter((r) => !adn.has(r));
      if (nAd.length) ch.push(`${nAd.length} nouveau(x) NOTAM aux terrains (${nAd.slice(0, 3).join(', ')})`);
      const rt = new Set(s.rtban), nRt = (N.fir || []).filter((n) => /RTBA/.test(n.e || '') && !rt.has(n.ref));
      if (nRt.length) ch.push(`${nRt.length} nouvelle(s) activation(s) AZBA`);
      if (ch.length) out.push({ k, s, ch, dep });
    }
    return out;
  }
  function remindCheck() {
    const res = savedChanges(); if (!res) { setTimeout(remindCheck, 20000); return; }
    setTimeout(remindCheck, 30 * 6e4);
    const seen = store.get('remindSeen', {});
    const fresh = res.filter((x) => seen[x.k] !== x.ch.join('|'));
    if (!fresh.length) return;
    const x = fresh[0], txt = `Ta nav ${x.s.title} (${new Date(x.dep).toLocaleString('fr-FR', { weekday: 'short', hour: '2-digit', minute: '2-digit' })}) : ${x.ch.join(', ')}.`;
    document.getElementById('remind-bar')?.remove();
    document.body.insertAdjacentHTML('beforeend', `<div id="remind-bar" class="glass">🔔 ${esc(txt)} <button id="rm-go">Recalculer</button>${'Notification' in window && Notification.permission === 'default' ? '<button id="rm-notif">Me prévenir aussi par notification</button>' : ''}<button class="x" id="rm-x" title="Vu">✕</button></div>`);
    const done = () => { fresh.forEach((y) => { seen[y.k] = y.ch.join('|'); }); store.set('remindSeen', seen); document.getElementById('remind-bar')?.remove(); };
    $('#rm-x').onclick = done;
    $('#rm-go').onclick = () => { done(); store.set('form', { ...store.get('form', {}), ...x.s.form }); openForm(); $('#pf-time').value = localInput(new Date(x.dep)); run(false); };
    if ($('#rm-notif')) $('#rm-notif').onclick = () => Notification.requestPermission().then(() => $('#rm-notif')?.remove());
    if ('Notification' in window && Notification.permission === 'granted' && document.hidden) try { new Notification('Aéro Météo', { body: txt, icon: 'icons/icon192.png' }); } catch { /* navigateur sans notification hors service worker */ }
  }
  setTimeout(remindCheck, 15000);
  // surveillance jusqu'au départ : nav recalculée en arrière-plan toutes les 30 min (page ouverte), alerte si la situation se dégrade
  let watch = null;
  function watchDiff(a, b) {
    const d = [];
    if (b.stop > a.stop) d.push(`${b.stop - a.stop} nouvelle(s) alerte(s) bloquante(s) ⛔`);
    if (b.imp > a.imp) d.push(`${b.imp - a.imp} branche(s) devenue(s) impossible(s) (aucune altitude)`);
    if (b.wx > a.wx) d.push(`météo en route : ${WXTXT[a.wx]} → ${WXTXT[b.wx]}`);
    if (b.azba && !a.azba) d.push('AZBA active sur la route');
    if (b.gust >= 25 && b.gust > a.gust + 5) d.push(`rafales ${Math.round(b.gust)} kt`);
    if (b.fuel > a.fuel + 3) d.push(`carburant +${b.fuel - a.fuel} L (vent)`);
    return d;
  }
  console.assert(watchDiff({ stop: 0, imp: 0, wx: 0, azba: false, gust: 10, fuel: 20 }, { stop: 1, imp: 0, wx: 0, azba: true, gust: 12, fuel: 21 }).length === 2, 'watchDiff');   // sans WXTXT (défini plus bas)
  async function watchTick() {
    if (!watch) return;
    if (Date.now() > watch.dep) { watch = null; return; }
    try {
      const t = await buildTrip(watch.f), s2 = tripSummary(t), d = watchDiff(watch.base, s2);
      watch.base = s2; watch.last = new Date();
      if (d.length) {
        const txt = `Ta nav ${watch.title} : ${d.join(', ')}.`;
        document.getElementById('remind-bar')?.remove();
        document.body.insertAdjacentHTML('beforeend', `<div id="remind-bar" class="glass">⚠️ ${esc(txt)} <button id="rm-go">Voir</button><button class="x" id="rm-x" title="Vu">✕</button></div>`);
        $('#rm-x').onclick = () => document.getElementById('remind-bar')?.remove();
        $('#rm-go').onclick = () => { document.getElementById('remind-bar')?.remove(); store.set('form', { ...store.get('form', {}), ...watch.form }); openForm(); $('#pf-time').value = localInput(new Date(watch.dep)); run(false); };
        if ('Notification' in window && Notification.permission === 'granted') try { new Notification('Aéro Météo — météo dégradée', { body: txt, icon: 'icons/icon192.png' }); } catch { /* navigateur sans notifications */ }
      }
    } catch (e) { console.warn('surveillance', e); }
    if (watch) watch.timer = setTimeout(watchTick, 30 * 6e4);
  }
  function watchToggle(trip, btn) {
    if (watch) { clearTimeout(watch.timer); watch = null; btn.textContent = '🔔 Surveiller jusqu\'au départ'; return; }
    const f = lastForm, b0 = trip[0];
    watch = { f, form: Object.fromEntries(FORM_KEYS.filter((k) => k !== 'time').map((k) => [k, f[k]])), base: tripSummary(trip), dep: b0.depT.getTime(), title: [b0.f.dep, ...trip.map((x) => x.f.arr)].join(' → ') };
    watch.timer = setTimeout(watchTick, 30 * 6e4);
    if ('Notification' in window && Notification.permission === 'default') Notification.requestPermission();
    btn.textContent = '🔕 Arrêter la surveillance';
  }
  function snapshotDiff(b) {
    const list = store.get('snaps', {})[snapKey(b)] || [];
    const old = [...list].reverse().find((x) => Date.now() - x.at > 45 * 6e4);
    if (!old) return null;
    const cur = makeSnap(b), refs = new Set(old.notams.map((n) => n.ref)), now = new Set(cur.notams.map((n) => n.ref));
    const ch = [];
    cur.notams.filter((n) => !refs.has(n.ref)).forEach((n) => ch.push({ k: 'add', t: `Nouveau NOTAM ${n.ref} : ${n.t}` }));
    const gone = old.notams.filter((n) => !now.has(n.ref)).map((n) => n.ref);
    if (gone.length) ch.push({ k: 'del', t: `NOTAM annulés ou expirés : ${gone.join(', ')}` });
    const or = Object.fromEntries(old.rtba.map((r) => [r.id, r]));
    cur.rtba.forEach((r) => { const o = or[r.id]; if (!o || o.slots !== r.slots) ch.push({ k: r.conflict ? 'add' : 'info', t: `AZBA ${r.id} : ${o && o.slots ? o.slots : 'aucun créneau'} → ${r.slots || 'aucun créneau'}${r.conflict ? ' (ACTIVE pendant le vol)' : ''}` }); });
    if (old.wx != null && cur.wx != null && old.wx !== cur.wx) ch.push({ k: cur.wx > old.wx ? 'add' : 'info', t: `Météo en route : ${WXTXT[old.wx]} → ${WXTXT[cur.wx]}` });
    if (old.gramet && cur.gramet && old.gramet !== cur.gramet) ch.push({ k: 'info', t: `GRAMET : ${cur.gramet}` });
    const oa = new Set(old.alerts); cur.alerts.filter((a) => !oa.has(a)).forEach((a) => ch.push({ k: 'add', t: `Nouvelle alerte : ${a}` }));
    const na = new Set(cur.alerts); old.alerts.filter((a) => !na.has(a)).forEach((a) => ch.push({ k: 'info', t: `Alerte levée : ${a}` }));
    const os = new Set(old.sups); cur.sups.filter((x) => !os.has(x)).forEach((x) => ch.push({ k: 'add', t: `Nouveau SUP AIP près de la route : ${x}` }));
    if (Math.abs(cur.min - old.min) >= 3) ch.push({ k: 'info', t: `Temps de vol : ${hhmm(old.min)} → ${hhmm(cur.min)} (vent)` });
    // tendance globale (35) : score du plus grave au moins grave (alertes bloquantes, branches impossibles, météo, rafales, carburant)
    let trend = null;
    if (old.sum && cur.sum) {
      const sc = (x) => x.stop * 100 + x.imp * 50 + x.wx * 20 + Math.max(0, x.gust - 15) * 2 + x.fuel, d = sc(cur.sum) - sc(old.sum);
      trend = d > 5 ? 'dégradation' : d < -5 ? 'amélioration' : 'stable';
      if (cur.sum.gust !== old.sum.gust && Math.abs(cur.sum.gust - old.sum.gust) >= 5) ch.push({ k: cur.sum.gust > old.sum.gust ? 'add' : 'info', t: `Rafales max sur la route : ${old.sum.gust} → ${cur.sum.gust} kt` });
      if (cur.sum.imp !== old.sum.imp) ch.push({ k: cur.sum.imp > old.sum.imp ? 'add' : 'info', t: `Branches sans altitude possible : ${old.sum.imp} → ${cur.sum.imp}` });
    }
    return { since: new Date(old.at), list: ch, trend };
  }
  function changesHtml(b) {
    if (!b.changes) return '';
    const c = b.changes, when = c.since.toLocaleString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
    return `<h4>Changements depuis le briefing du ${esc(when)}</h4>${c.trend ? `<div class="${c.trend === 'dégradation' ? 'warn' : 'okk'}">${c.trend === 'dégradation' ? '📉 La situation se dégrade' : c.trend === 'amélioration' ? '📈 La situation s\'améliore' : '➡️ Situation stable'} depuis cette préparation.</div>` : ''}${c.list.length ? c.list.map((x) => `<div class="${x.k === 'add' ? 'warn' : 'okk'}">${x.k === 'add' ? '🆕' : x.k === 'del' ? '🗑️' : 'ℹ️'} ${esc(x.t)}</div>`).join('') : '<div class="okk">Aucun changement détecté (NOTAM, AZBA, météo, alertes).</div>'}`;
  }
  // Rappels calendrier J-1 / J (4)
  function exportIcs(b) {
    const route = b.ids.filter((x) => !x.startsWith('DT')).join(' - ');
    const z = (d) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
    const ev = [];
    const veille = new Date(b.depT); veille.setDate(veille.getDate() - 1); veille.setHours(18, 0, 0, 0);
    if (veille > new Date()) ev.push([veille, `Prépa vol ${route} : AZBA + NOTAM + météo (J-1)`, 'Les créneaux AZBA (RTBA) du lendemain sont publiés la veille. Mettre à jour le briefing : bouton Mettre à jour.']);
    const jour = new Date(b.depT.getTime() - 90 * 6e4);
    if (jour > new Date()) ev.push([jour, `Briefing ${route} : mise à jour (J)`, 'METAR/TAF, TEMSI, NOTAM du jour, AZBA, carburant, masse et centrage.']);
    if (!ev.length) { alert('Le vol est trop proche pour programmer des rappels.'); return; }
    const url = location.href.split('#')[0];
    const ics = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Aero Meteo Webcams//FR', ...ev.flatMap(([d, t, desc], i) => ['BEGIN:VEVENT', `UID:${z(d)}-${i}@aero-ouest`, `DTSTAMP:${z(new Date())}`, `DTSTART:${z(d)}`, `DTEND:${z(new Date(d.getTime() + 30 * 6e4))}`,
      `SUMMARY:${t}`, `DESCRIPTION:${desc} ${url}`, 'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${t}`, 'TRIGGER:-PT0M', 'END:VALARM', 'END:VEVENT']), 'END:VCALENDAR'].join('\r\n');
    download(new Blob([ics], { type: 'text/calendar' }), `rappels_${b.userIds[0]}-${b.userIds[b.userIds.length - 1]}.ics`);
  }
  // partage direct (feuille de partage iPhone / iPad) quand le navigateur accepte ce fichier, sinon téléchargement ;
  // navigator.share est appelé sans attente depuis le clic (sinon Safari refuse : geste de l'utilisateur perdu)
  function sendToApp(b, k, btn) {
    const app = APPS.find((a) => a[0] === k) || APPS[0], fmt = appFormat(k), lbl = btn.textContent;
    const say = (t) => { btn.textContent = t; setTimeout(() => { btn.textContent = lbl; }, 5000); };
    if (fmt === 'text') { navigator.clipboard.writeText(routeText(b)).then(() => say('Route copiée ✔ : à ressaisir dans Mach7'), () => say('Copie impossible : recopie la route de l\'onglet Route')); return; }
    const f = fmt === 'fpl' ? PV.fplFile(b) : PV.gpxFile(b), file = new File([f.text], f.name, { type: f.type });
    const save = () => { download(new Blob([f.text], { type: f.type }), f.name); say(`Fichier ${fmt.toUpperCase()} téléchargé : ouvre-le avec ${app[1]}`); };
    if (navigator.canShare && navigator.canShare({ files: [file] })) navigator.share({ files: [file], title: f.name }).then(() => say('Envoyé ✔'), (e) => { if (!e || e.name !== 'AbortError') save(); });
    else save();
  }
  function download(blob, name) {
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 60e3);   // libère la mémoire du fichier une fois le téléchargement lancé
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
      const min = Math.round(d / f.tas * 60) + 2;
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
    const vacOf = (id) => (VAC && VAC.data && VAC.data[id]) || null;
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
    const vOverlap = (z) => { const { lo, upFt } = vBounds(z); return (lo === null || lo <= f.ft + 500) && upFt >= f.ft - 500; };
    // écart vertical pour le texte des alertes : > 0 au-dessus de la zone, < 0 en dessous, 0 dedans (le calcul garde sa marge de 500 ft)
    const vGap = (z) => { const { lo, upFt } = vBounds(z); return f.ft > upFt ? f.ft - upFt : lo !== null && f.ft < lo ? f.ft - lo : 0; };
    const rtbaSlots = (z) => {
      const key = z.id.replace(/\s/g, '');
      return [...new Set(acts.filter((a) => a.zone === key && (!a.from || Date.parse(a.from) <= dayStart + 864e5) && (isNaN(Date.parse(a.to)) || Date.parse(a.to) >= dayStart)).flatMap((a) => a.slots))];
    };
    // zones temporaires des SUP AIP en vigueur le jour du vol (contour et limites lus dans le PDF) ; créneaux en UTC, réunis sur toute la période
    const supDay = depT.toISOString().slice(0, 10);
    // « Horaires d'été -01h00 » dans le SUP (z.ete) : créneaux décalés pendant l'heure d'été
    const summer = euSummer(depT.getTime()), supHours = (z) => (z.ete && summer ? z.hours.map((h) => h.map((x) => shiftHhmm(x, z.ete))) : z.hours);
    const supZones = (A.SUP || []).filter((s) => s.zones && s.zones.length && (!s.from || s.from <= supDay) && (!s.to || s.to >= supDay)).flatMap((s) => s.zones.map((z) => ({
      id: `SUP ${s.num}`, type: 'ZRT', name: z.name, lower: z.lower, upper: z.upper, poly: z.poly, rtba: false,
      rmk: `${s.title} — ${z.hours.length ? 'activable ' + supHours(z).map((h) => h.join('-')).join(', ') + ` UTC${z.ete && summer ? ' (horaires d\'été)' : ''}` : z.h24 ? 'activable H24' : 'horaires : voir le SUP'}`,
      sup: { num: s.num, url: s.url, active: z.hours.length ? supHours(z).some((h) => slotOverlap(h.join('-'), dayStart, t0, t1)) : null } })));
    const allZones = [...((ZONES && ZONES.data) || []), ...supZones];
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
        else if (f.avoid === 'p+rtba' && z.rtba && rtbaSlots(z).some((s) => slotOverlap(s, dayStart, t0, t1))) obstacles.push({ z, why: 'RTBA active' });
        else if (f.avoid === 'p+rtba' && z.sup && z.sup.active) obstacles.push({ z, why: `ZRT active (SUP ${z.sup.num})` });
        else if (f.avoid === 'easy' && ((z.rtba && rtbaSlots(z).some((s) => slotOverlap(s, dayStart, t0, t1))) || (z.sup && z.sup.active !== false)
          || (/^[RD]$/.test(z.type) && !z.rtba && zoneStatus(z, t0, t1, N.fir || []).st === 'active'))) obstacles.push({ z, why: z.sup ? 'ZRT' : z.rtba ? 'RTBA active' : 'zone active' });
      }
      // route « VFR facile » : contourne seulement ce qu'on ne peut pas survoler par-dessous : classe A, CTR et espaces C / D qui partent
      // du sol (≤ 1000 ft), hors ceux du départ et de l'arrivée ; les TMA à plancher se passent dessous (altitude optimale)
      if (f.avoid === 'easy') {
        const ends = [userPts[0], userPts[userPts.length - 1]];
        for (const s of (ASP && ASP.data) || []) {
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
      .map((v) => ({ tok: `${ad.slice(2)}-${v.id}`, p: [v.la, v.lo], desc: v.desc }))), (LANDM && LANDM.towns) || []);
    const pts = routed.pts, ids = routed.ids;
    const adIds = [...new Set([...userIds, f.alt].filter((id) => id && A.aptByIcao[id]))];
    // variation magnétique lue sur les VAC du départ et de l'arrivée ; aucune VAC : 0 et caps VRAIS, dit dans les alertes et le PDF
    const varVals = [vacOf(f.dep), vacOf(f.arr)].map((x) => x && x.var).filter((x) => typeof x === 'number');
    const varKnown = varVals.length > 0, varDeg = varKnown ? varVals.reduce((a, b) => a + b, 0) / varVals.length : 0;

    // --- Vent en altitude
    // altitudes par branche (1re étape seulement, si leur nombre correspond aux branches de la route calculée)
    const lf = (f.legft || '').split(/[\s,;→>-]+/).filter(Boolean).map(Number), legFt = lf.length === pts.length - 1 && lf.every((x) => x >= 500 && x <= 12500) ? lf : null;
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
    let safe = null, elevErr = null, profile = [];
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
      const el = await elevations(samples);
      profile = centre.map((c) => ({ along: c.along, p: c.p, ft: Math.round((el[c.j] || 0) * 3.281) }));
      safe = pts.slice(1).map(() => 0);
      el.forEach((m, j) => { if (m != null) safe[owner[j]] = Math.max(safe[owner[j]], m * 3.281); });
      safe = safe.map((maxFt) => ({ terrain: Math.round(maxFt), alt: Math.ceil((maxFt + 1000) / 100) * 100 }));
    } catch (e) { elevErr = 'Relief indisponible (' + e.message + ').'; }

    // --- Branches (1re branche : surplus de montée + roulage)
    const elevOf = (id) => { const v = vacOf(id), a = A.aptByIcao[id]; return v && v.alt != null ? v.alt : (a && +a.elev) || 0; };
    const climb = climbExtra(f.T, legFt ? legFt[0] : f.ft, elevOf(f.dep), f.tas, f.ff);
    const altPt = f.alt && A.aptByIcao[f.alt] ? [A.aptByIcao[f.alt].la, A.aptByIcao[f.alt].lo] : null;
    const { legs, eta, totDist, totMin, totFuel, altLeg, resFuel } = legsPlan({ f, ids, pts, winds, legFt, depT, varDeg, safe, climb, altPt });
    let reqFuel = totFuel + (altLeg ? altLeg.fuel : 0) + resFuel;
    const loaded = f.fuel + f.aux;

    // --- Espaces aériens traversés + fréquences par branche
    const aspAll = (ASP && ASP.data) || [];
    for (const lg of legs) {
      const n = Math.max(2, Math.ceil(lg.dist / 1.5)), seen = new Map();
      for (let k = 0; k <= n; k++) {
        const p = destPt(lg.a, lg.tc, lg.dist * k / n);
        for (const s of aspAll) {
          if (seen.has(s)) continue;
          const lo = parseAlt(s.lower), up = parseAlt(s.upper);
          const isFirst = lg === legs[0] && k <= 1, isLast = lg === legs[legs.length - 1] && k >= n - 1;
          const vert = (lo === null || lo <= f.ft + 300 || ((isFirst || isLast) && s.kind === 'CTR')) && (up === null || up + (/AGL|ASFC/i.test(s.upper) ? 1500 : 0) >= f.ft - 300 || ((isFirst || isLast) && s.kind === 'CTR'));
          if (!vert) continue;
          if (inPoly(p, s.poly)) seen.set(s, k / n);
        }
      }
      lg.airspaces = [...seen.entries()].sort((x, y) => x[1] - y[1]).map(([s]) => s);
      // espaces dont le plancher est juste au-dessus (risque d'y pénétrer en montée)
      lg.ceilings = aspAll.filter((s) => !seen.has(s) && s.kind !== 'SIV' && polyRouteDist(s.poly, [lg.a, lg.b]) === 0)
        .map((s) => ({ s, lo: parseAlt(s.lower) })).filter((x) => x.lo !== null && x.lo > f.ft && x.lo - f.ft <= 1500)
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
    const ceil = f.ft / 100 + 15, enroute = [], general = [], obst = [];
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
    const sups = (A.SUP || []).filter((s) => (!s.from || s.from <= flightDay) && (!s.to || s.to >= flightDay))
      .map((s) => ({ s, d: Math.min(...s.places.map((p) => routeDist([p.la, p.lo], pts).d), Infinity) }))
      .filter((x) => x.d <= f.cor + 10).sort((a, b) => a.d - b.d);

    // --- Zones P/R/D + AZBA sur la route finale
    const zones = [];
    for (const z of allZones) {
      const d = polyRouteDist(z.poly, pts);
      if (d > f.cor) continue;
      zones.push({ z, d, crossed: d === 0, below: vOverlap(z), gap: vGap(z), noGround: /ASFC|AGL/i.test(z.upper || '') && zoneGround.get(z) === null, act: /^[RD]$/.test(z.type) && !z.rtba ? zoneStatus(z, t0, t1, N.fir || []) : null });
    }
    zones.sort((a, b) => (a.z.type + a.z.id).localeCompare(b.z.type + b.z.id));
    const rtba = zones.filter((x) => x.z.rtba).map((x) => {
      const slots = rtbaSlots(x.z);
      return { ...x, slots, conflict: slots.some((s) => slotOverlap(s, dayStart, T0, T1)) };
    });
    const azbaKnown = acts.length > 0 && Math.abs(horizon) < 1.5;

    // --- Terrains : briefing départ / arrivée
    // réserve météo : +x % du carburant d'étape si vent de face moyen > 15 kt ou météo en route marginale
    const wxRoute = await routeWeather(pts, legs, depT, f.ft).catch((e) => ({ err: e.message }));
    const ens = horizon <= 14 && wxRoute && wxRoute.pts && wxRoute.pts.length ? await ensembleProb(wxRoute.pts).catch((e) => ({ err: e.message })) : null;
    const conf = horizon <= 10 && wxRoute && wxRoute.pts && wxRoute.pts.length ? await modelConfidence(wxRoute.pts, f.ft).catch((e) => ({ err: e.message })) : null;
    const aq = horizon < 4 && wxRoute && wxRoute.pts ? await airQuality(wxRoute.pts).catch((e) => { console.warn('qualité de l\'air', e); return null; }) : null;
    const head = totDist ? legs.reduce((s, lg) => s + (lg.wind ? lg.wind.spd * Math.cos(rad(lg.wind.dir - lg.tc)) : 0) * lg.dist, 0) / totDist : 0;
    const wxWhy = [head > 15 && `vent de face moyen ${Math.round(head)} kt`, wxRoute && wxRoute.worst >= 1 && `météo « ${WXTXT[wxRoute.worst]} »`].filter(Boolean);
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
    const terrain = (id, role) => {
      const v = vacOf(id), a = A.aptByIcao[id];
      const w = wx.find((x) => x.id === id);
      const m = (w && w.metar) || (w && w.near && w.near.m) || null;
      // vol dans les 2 h : METAR ; plus tard (ou sans METAR) : prévision Open-Meteo à l'heure du décollage / de l'arrivée
      const when = role === 'DÉPART' ? depT : eta, soon = Math.abs(when - Date.now()) < 2 * 3600e3;
      const p = fc[{ 'DÉPART': 0, 'ARRIVÉE': 1, 'DÉGAGEMENT': 2 }[role]], useFc = !!p && (!soon || !m);
      const wdir = useFc ? p.wdir : m && m.wdir !== 'VRB' ? +m.wdir : null, wspd = useFc ? p.wspd : m ? m.wspd : null;
      const rw = runwayFor(v, wdir, wspd);
      const len = rwyLength(v), grass = isGrass(v);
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
      const tod = f.T.takeoff && f.T.takeoff.table ? perfDist(f.T.takeoff.table, pc) : base ? Math.round(base * factor / 10) * 10 : null;
      const ldg = f.T.landing && f.T.landing.table ? perfDist(f.T.landing.table, pc) : null;
      const cons = classifyConsignes(v);
      return { id, role, a, v, m, rw, len, grass, elev, zp, temp, da, wdir, wspd, gust: useFc ? p.gust : m ? m.wgst : null, wxSrc: useFc ? 'prévision' : 'METAR', when, tod, ldg, factor, cons, infos: infosVac(v), notams: (adNotams.find((x) => x.id === id) || {}).list || [] };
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
      vprofile: PV.verticalProfile(profile, (ASP && ASP.data) || [], zones, f.ft),
      generated: new Date(), notamGenerated: N.generated, vacCycle: VAC && VAC.cycle, aspSource: ASP && ASP.source,
    };
    applyRes(res);
    // route facile en montagne : si la base des nuages passe sous l'altitude de sécurité, on cherche un passage plus bas par les vallées
    const lowWx = !f._valley && f.avoid === 'easy' && wxRoute && wxRoute.pts
      ? wxRoute.pts.filter((x) => x.low >= 50 && x.baseAmsl != null && legs[x.leg] && legs[x.leg].safe && legs[x.leg].safe.terrain >= 1500 && legs[x.leg].safe.alt > x.baseAmsl) : [];
    if (lowWx.length && res.vprofile) {
      const k = userPts.slice(1).reduce((m, p, i) => (distNm(userPts[i], p) > distNm(userPts[m], userPts[m + 1]) ? i : m), 0);   // branche principale (hors points d'entrée / sortie)
      const vr = await valleyRoute(userPts[k], userPts[k + 1]).catch(() => null);
      if (vr && vr.pts.length && vr.maxFt < res.vprofile.maxTer - 500) {
        const vids = vr.pts.map((p) => { const id = `VL${++customN}`, t = townNear(p, (LANDM && LANDM.towns) || []); CUSTOM[id] = { la: p[0], lo: p[1], name: t && t.d <= 5 ? `vallée, vers ${t.n}` : 'vallée', token: `${p[0].toFixed(4)}/${p[1].toFixed(4)}` }; return id; });
        const alt = await compute({ ...f, _valley: true }, [...userIds.slice(0, k + 1), ...vids, ...userIds.slice(k + 1)]).catch(() => null);
        if (alt && alt.vprofile && alt.vprofile.maxTer < res.vprofile.maxTer - 500 && alt.totDist <= res.totDist * 1.4) {
          return Object.assign(alt, { userPts, directNm, valley: { base: Math.min(...lowWx.map((x) => x.baseAmsl)), from: res.vprofile.maxTer, to: alt.vprofile.maxTer, nm: res.totDist } });
        }
      }
    }
    return res;
  }

  // ================================================================== météo le long de la route
  // Prévision modèle (Open-Meteo) à l'heure de passage : plafond estimé (écart T/Td), nuages bas, visibilité, pluie, orages.
  // avis VFR d'un point de prévision : 0 favorable, 1 marginal, 2 défavorable (plafond estimé par l'écart T / Td)
  function wxLevel(w, cruiseFt) {
    const { T, Td, low, vis, rr, wc, gust, elevFt } = w;
    const baseAgl = T != null && Td != null ? Math.max(0, Math.round((T - Td) * 400 / 100) * 100) : null;
    const baseAmsl = baseAgl != null ? Math.round((baseAgl + elevFt) / 100) * 100 : null;
    let level = 0; const why = [];
    if (vis != null && vis < 5000) { level = 2; why.push(`visi ${Math.round(vis / 100) / 10} km`); } else if (vis != null && vis < 8000) { level = Math.max(level, 1); why.push(`visi ${Math.round(vis / 100) / 10} km`); }
    if (low != null && low >= 70 && baseAgl != null && baseAgl < 1000) { level = 2; why.push(`plafond ~${baseAgl} ft sol`); }
    else if (low != null && low >= 50 && baseAgl != null && baseAgl < 2000) { level = Math.max(level, 1); why.push(`nuages bas ~${baseAgl} ft sol`); }
    if (low != null && low >= 50 && baseAmsl != null && baseAmsl < cruiseFt + 500) { level = Math.max(level, 1); why.push(`base ~${baseAmsl} ft < croisière`); }
    if (wc != null && wc >= 95) { level = 2; why.push('orages'); } else if (rr != null && rr >= 1) { level = Math.max(level, 1); why.push(`pluie ${rr} mm/h`); }
    if (gust != null && gust >= 25) { level = Math.max(level, 1); why.push(`rafales ${Math.round(gust)} kt`); }
    // visibilité, nuages bas ou base absents de la prévision : jamais « favorable » par défaut, compté comme marginal (même règle que « météo inconnue »)
    const manque = [vis == null && 'visibilité', (low == null || (low >= 50 && baseAgl == null)) && 'nuages bas'].filter(Boolean), incomplet = manque.length > 0;
    if (incomplet) { level = Math.max(level, 1); why.push(`${manque.join(' et ')} non prévu${manque.length > 1 ? 's' : manque[0] === 'visibilité' ? 'e' : 's'}, à vérifier`); }
    return { ...w, baseAgl, baseAmsl, level, why, incomplet };
  }
  console.assert((() => { const w = { T: 15, Td: 5, low: 10, vis: 30000, rr: 0, wc: 1, gust: 10, elevFt: 0 }, v = (o) => wxLevel({ ...w, ...o }, 2500);
    return v({}).level === 0 && !v({}).incomplet && v({ vis: null }).level === 1 && v({ vis: undefined, low: undefined, T: undefined, Td: undefined }).level === 1 && v({ low: null }).level === 1 && v({ low: 80, T: null }).level === 1
      && v({ low: 10, T: null }).level === 0 && v({ low: null, vis: 3000 }).level === 2 && v({ vis: null }).why.join() === 'visibilité non prévue, à vérifier'; })(), 'wxLevel : prévision vide ou incomplète jamais favorable');
  console.assert(wxLevel({ T: 10, Td: 9, low: 90, vis: 20000, rr: 0, wc: 3, gust: 10, elevFt: 0 }, 2500).level === 2 && wxLevel({ T: 15, Td: 5, low: 10, vis: 30000, rr: 0, wc: 1, gust: 10, elevFt: 0 }, 2500).level === 0, 'wxLevel');
  async function routeWeather(pts, legs, depT, cruiseFt) {
    const horizon = (depT - Date.now()) / 864e5;
    if (horizon < -1 || horizon > 15) return { err: 'prévisions disponibles à 16 jours' };
    const samp = [];   // un point tous les ~12 NM avec son heure de passage
    let t = depT.getTime(), acc = 0;
    legs.forEach((lg, i) => {
      const n = Math.max(1, Math.round(lg.dist / 12));
      const dt = (lg.min * 6e4) / n;
      for (let k = (i === 0 ? 0 : 1); k <= n; k++) samp.push({ p: destPt(lg.a, lg.tc, lg.dist * k / n), at: new Date(t + dt * k), along: acc + lg.dist * k / n, leg: i });
      t += lg.min * 6e4; acc += lg.dist;
    });
    const days = [...new Set(samp.map((x) => x.at.toISOString().slice(0, 10)))].sort();
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${samp.map((x) => x.p[0].toFixed(3)).join(',')}&longitude=${samp.map((x) => x.p[1].toFixed(3)).join(',')}`
      + '&hourly=temperature_2m,dew_point_2m,cloud_cover_low,cloud_cover_mid,visibility,precipitation,weather_code,wind_gusts_10m'
      + `&wind_speed_unit=kn&timezone=UTC&start_date=${days[0]}&end_date=${days[days.length - 1]}`;
    let d;
    try { d = await omFetch(url); } catch (e) {
      // secours : terrain publié le plus proche (25 NM) ; point sans prévision de secours : gardé, valeurs absentes = « non prévus, à vérifier » (wxLevel), jamais retiré du verdict
      const near = await Promise.all(samp.map((x) => adNear(x.p, x.at) || metnoAt(x.p, x.at)));
      const pts2 = samp.map((x, i) => { const n = near[i], g = (v) => (n ? n.h[v][n.k] : null);
        return { ...x, ...wxLevel({ T: g('temperature_2m'), Td: g('dew_point_2m'), low: g('cloud_cover_low'), vis: g('visibility'), rr: g('precipitation'), wc: g('weather_code'), gust: g('wind_gusts_10m'), elevFt: n ? n.elevFt : 0 }, cruiseFt), near: n ? n.a.icao : null }; });
      if (!near.some(Boolean)) throw e;
      return { pts: pts2, worst: Math.max(0, ...pts2.map((x) => x.level)), fallback: true };
    }
    if (!Array.isArray(d)) d = [d];
    const pts2 = samp.map((x, i) => {
      const h = d[i].hourly, idx = h.time.indexOf(x.at.toISOString().slice(0, 13) + ':00');
      const g = (k) => (idx >= 0 ? h[k][idx] : null);
      const T = g('temperature_2m'), Td = g('dew_point_2m'), low = g('cloud_cover_low'), vis = g('visibility'), rr = g('precipitation'), wc = g('weather_code'), gust = g('wind_gusts_10m');
      return { ...x, ...wxLevel({ T, Td, low, vis, rr, wc, gust, elevFt: Math.round((d[i].elevation || 0) * 3.281) }, cruiseFt) };
    });
    return { pts: pts2, worst: Math.max(0, ...pts2.map((x) => x.level)) };
  }
  const WXCOL = ['#2ecc40', '#ff9f0a', '#ff3b30'], WXTXT = ['VFR favorable', 'VFR marginal', 'VFR défavorable'];
  // ---------- indice de confiance : mêmes points / heures vus par 3 modèles (Open-Meteo « seamless » : AROME/ARPEGE, ICON, GFS)
  const MODELS = Object.fromEntries(A.MODELS.map(([id, short]) => [id, short]));   // la même liste que « Mesurer » (map.js)
  // v : [{ m, base (ft sol, null = pas de couche basse ≥ 50 %), wind (kt), vis (m) }] -> raisons du désaccord
  function modelSpread(v) {
    const why = [], ft = (x) => (x.base == null ? 'pas de plafond bas' : `~${x.base} ft`);
    const ce = v.map((x) => (x.base == null ? 99999 : x.base)), lo = Math.min(...ce), hi = Math.max(...ce);
    if (lo < 2000 && hi - lo >= 1000) why.push(`plafond : ${v.map((x) => `${MODELS[x.m]} ${ft(x)}`).join(', ')}`);
    const ws = v.filter((x) => x.wind != null);
    if (ws.length > 1 && Math.max(...ws.map((x) => x.wind)) - Math.min(...ws.map((x) => x.wind)) >= 10) why.push(`vent : ${ws.map((x) => `${MODELS[x.m]} ${Math.round(x.wind)} kt`).join(', ')}`);
    const vs = v.filter((x) => x.vis != null);
    if (vs.length > 1 && Math.min(...vs.map((x) => x.vis)) < 5000 && Math.max(...vs.map((x) => x.vis)) >= 8000) why.push(`visibilité : ${vs.map((x) => `${MODELS[x.m]} ${Math.round(x.vis / 1000)} km`).join(', ')}`);
    return why;
  }
  console.assert(modelSpread([{ m: 'gfs_seamless', base: 600, wind: 8 }, { m: 'icon_seamless', base: null, wind: 10 }]).length === 1 && !modelSpread([{ m: 'gfs_seamless', base: 2400, wind: 8 }, { m: 'icon_seamless', base: null, wind: 12 }]).length
    && modelSpread([{ m: 'gfs_seamless', base: null, wind: 5, vis: 3000 }, { m: 'icon_seamless', base: null, wind: 18, vis: 20000 }]).length === 2, 'modelSpread');
  async function modelConfidence(wpts, ft = 2500) {
    const n = Math.min(8, wpts.length), S = Array.from({ length: n }, (_, i) => wpts[Math.round(i * (wpts.length - 1) / Math.max(1, n - 1))]);
    // niveau de pression commun aux 4 modèles (ECMWF n'a pas 975, 950, 900 ni 800 hPa : à vérifier sur Open-Meteo)
    const days = [...new Set(S.map((x) => x.at.toISOString().slice(0, 10)))].sort(), M = Object.keys(MODELS), lv = A.PLEVELS.filter(([p]) => [1000, 925, 850, 700].includes(p)).reduce((a, l) => (Math.abs(l[1] - ft) < Math.abs(a[1] - ft) ? l : a))[0];
    let d = await omFetch(`https://api.open-meteo.com/v1/forecast?latitude=${S.map((x) => x.p[0].toFixed(3)).join(',')}&longitude=${S.map((x) => x.p[1].toFixed(3)).join(',')}`
      + `&hourly=temperature_2m,dew_point_2m,cloud_cover_low,wind_speed_10m,visibility,precipitation,wind_speed_${lv}hPa,wind_direction_${lv}hPa&models=${M.join(',')}&wind_speed_unit=kn&timezone=UTC&start_date=${days[0]}&end_date=${days[days.length - 1]}`);
    if (!Array.isArray(d)) d = [d];
    const pts = S.map((x, i) => {
      const h = d[i].hourly, k = h.time.indexOf(roundHour(x.at)), g = (v, m) => (k < 0 ? null : (h[`${v}_${m}`] || [])[k] ?? null);
      const v = M.map((m) => { const T = g('temperature_2m', m), Td = g('dew_point_2m', m), low = g('cloud_cover_low', m);
        return { m, base: low != null && low >= 50 && T != null && Td != null ? Math.max(0, Math.round((T - Td) * 4) * 100) : null, wind: g('wind_speed_10m', m), vis: g('visibility', m),
          rr: g('precipitation', m), ws: g(`wind_speed_${lv}hPa`, m), wd: g(`wind_direction_${lv}hPa`, m), ok: T != null }; }).filter((y) => y.ok);
      return { along: x.along, at: x.at, leg: x.leg, v, lv, n: v.length, why: v.length > 1 ? modelSpread(v) : [] };
    });
    const bad = pts.filter((x) => x.why.length);
    return { pts, bad, n: Math.max(0, ...pts.map((x) => x.n)) };
  }
  // ---------- probabilité (ensemble ECMWF, 51 scénarios) : part des scénarios où toute la route a un plafond > 1500 ft sol et des rafales < 25 kt
  // M : [scénario][point] = { T, Td, low, gust }
  function ensStats(M) {
    const lowCeil = (x) => x.low != null && x.low >= 50 && x.T != null && x.Td != null && (x.T - x.Td) * 400 < 1500, windy = (x) => x.gust != null && x.gust >= 25;
    const n = M.length, pc = (k) => Math.round(100 * k / n);
    const ceil = M.filter((m) => !m.some(lowCeil)).length, gust = M.filter((m) => !m.some(windy)).length, both = M.filter((m) => !m.some((x) => lowCeil(x) || windy(x))).length;
    const pts = (M[0] || []).map((_, i) => pc(M.filter((m) => !lowCeil(m[i])).length));
    return { n, ceil: pc(ceil), gust: pc(gust), both: pc(both), pts };
  }
  console.assert((() => { const ok = { T: 15, Td: 5, low: 80, gust: 10 }, bas = { T: 8, Td: 7, low: 90, gust: 10 }, vent = { T: 15, Td: 5, low: 0, gust: 30 };
    const r = ensStats([[ok, ok], [ok, bas], [vent, ok], [ok, ok]]); return r.n === 4 && r.ceil === 75 && r.gust === 75 && r.both === 50 && r.pts.join() === '100,75'; })(), 'ensStats');
  async function ensembleProb(wpts) {
    const n = Math.min(6, wpts.length), S = Array.from({ length: n }, (_, i) => wpts[Math.round(i * (wpts.length - 1) / Math.max(1, n - 1))]);
    const days = [...new Set(S.map((x) => x.at.toISOString().slice(0, 10)))].sort();
    let d = await omFetch(`https://ensemble-api.open-meteo.com/v1/ensemble?latitude=${S.map((x) => x.p[0].toFixed(2)).join(',')}&longitude=${S.map((x) => x.p[1].toFixed(2)).join(',')}`
      + `&hourly=temperature_2m,dew_point_2m,cloud_cover_low,wind_gusts_10m&models=ecmwf_ifs025&wind_speed_unit=kn&timezone=UTC&start_date=${days[0]}&end_date=${days[days.length - 1]}`);
    if (!Array.isArray(d)) d = [d];
    const keys = Object.keys(d[0].hourly).filter((k) => /^temperature_2m(_member\d+)?$/.test(k)).map((k) => k.slice('temperature_2m'.length));
    const M = keys.map((sfx) => S.map((x, i) => { const h = d[i].hourly, k = h.time.indexOf(roundHour(x.at)), g = (v) => (k < 0 ? null : (h[v + sfx] || [])[k] ?? null);
      return { T: g('temperature_2m'), Td: g('dew_point_2m'), low: g('cloud_cover_low'), gust: g('wind_gusts_10m') }; })).filter((m) => m.every((x) => x.T != null));
    if (M.length < 10) throw new Error('ensemble incomplet');
    return { ...ensStats(M), at: S.map((x) => ({ along: x.along, at: x.at })) };
  }
  const ensHtml = (b) => { const e = b.ens; if (!e || e.err) return '';
    const worst = e.pts.map((v, i) => ({ v, x: e.at[i] })).sort((a, c) => a.v - c.v)[0];
    return `<div class="${e.both >= 80 ? 'okk' : 'warn'}">📊 <b>Probabilité VFR</b> (${e.n} scénarios ECMWF) : <b>${e.both} %</b> de chances d'avoir partout un plafond au-dessus de 1500 ft sol et des rafales sous 25 kt à l'heure de passage
      (plafond seul : ${e.ceil} %, rafales seules : ${e.gust} %)${worst && worst.v < 90 ? ` · point le plus incertain vers ${worst.x.along.toFixed(0)} NM (${utc(worst.x.at)}) : ${worst.v} %` : ''}. Plafond estimé par l'écart température / point de rosée, indicatif.</div>`; };
  // modèles par branche : pire valeur de chaque modèle sur les points comparés de la branche (vent au niveau le plus fort, base la plus basse, pluie la plus forte)
  function legModels(c, nLegs) {
    return Array.from({ length: nLegs }, (_, i) => {
      const ps = ((c && c.pts) || []).filter((p) => p.leg === i);
      return Object.keys(MODELS).map((m) => {
        const xs = ps.map((p) => (p.v || []).find((y) => y.m === m)).filter(Boolean); if (!xs.length) return { m, none: true };
        const w = xs.filter((y) => y.ws != null).reduce((a, y) => (!a || y.ws > a.ws ? y : a), null), bs = xs.map((y) => y.base).filter((y) => y != null);
        const rs = xs.map((y) => y.rr).filter((y) => y != null);
        return { m, ws: w ? Math.round(w.ws) : null, wd: w && w.wd != null ? Math.round(w.wd) : null, base: bs.length ? Math.min(...bs) : null, rr: rs.length ? Math.max(...rs) : null };
      });
    });
  }
  console.assert((() => { const c = { pts: [{ leg: 0, v: [{ m: 'gfs_seamless', ws: 12, wd: 270, base: 1800, rr: 0 }, { m: 'icon_seamless', ws: 20, wd: 250, base: null, rr: 0.4 }] }, { leg: 0, v: [{ m: 'gfs_seamless', ws: 18, wd: 280, base: 900, rr: 1.2 }] }] };
    const r = legModels(c, 2), g = r[0].find((x) => x.m === 'gfs_seamless'), i = r[0].find((x) => x.m === 'icon_seamless');
    return g.ws === 18 && g.wd === 280 && g.base === 900 && g.rr === 1.2 && i.base === null && i.rr === 0.4 && r[0].find((x) => x.m === 'ecmwf_ifs025').none && r[1].every((x) => x.none)
      && legModels({ pts: [{ leg: 0, v: [{ m: 'gfs_seamless', ws: 10, wd: null, rr: null }] }] }, 1)[0].find((x) => x.m === 'gfs_seamless').rr === null; })(), 'legModels');
  const legModelsHtml = (b) => { const c = b.conf; if (!c || c.err || !c.pts || !c.pts.some((p) => p.v && p.v.length)) return '';
    const rows = legModels(c, b.legs.length), M = Object.keys(MODELS), lv = c.pts[0].lv;
    const cell = (x) => (x.none ? '<td class="meta">–</td>' : `<td${(x.base != null && x.base < 1500) || x.rr >= 1 ? ' style="color:#ff9f0a"' : ''}>${x.ws != null ? `${x.wd != null ? String(x.wd).padStart(3, '0') + '°' : '?'}/${x.ws} kt` : '?'}<br><small>${x.base != null ? `base ~${x.base} ft sol` : 'pas de plafond bas'} · ${x.rr == null ? 'pluie ?' : x.rr >= 0.1 ? `pluie ${x.rr} mm/h` : 'sec'}</small></td>`);
    return `<details><summary><b>Modèles par branche</b> (${M.length} modèles, vent à ${lv} hPa)</summary><table class="legs"><tr><th>Branche</th>${M.map((m) => `<th>${esc(MODELS[m])}</th>`).join('')}</tr>
      ${rows.map((r, i) => `<tr><td>${esc(b.legs[i].from)}→${esc(b.legs[i].to)}</td>${r.map(cell).join('')}</tr>`).join('')}</table>
      <p class="meta">Pire valeur de chaque modèle sur les points comparés de la branche (heure de passage). En orange : base sous 1500 ft sol ou pluie d'au moins 1 mm/h. « – » : pas de point comparé sur cette branche ou modèle sans donnée.</p></details>`; };
  const confHtml = (b) => { const c = b.conf; if (!c || c.err || c.n < 2) return '';
    return c.bad.length ? `<div class="warn">🎲 <b>Prévision incertaine</b> : les modèles (${Object.values(MODELS).join(', ')}) ne sont pas d'accord sur ${c.bad.length} des ${c.pts.length} points comparés — ${esc(c.bad.slice(0, 3).map((x) => `vers ${x.along.toFixed(0)} NM (${utc(x.at)}) : ${x.why.join(' ; ')}`).join(' · '))}. Prévoir une marge, regarder les webcams et la TEMSI avant de partir.</div>`
      : `<p class="meta">🎲 Confiance : ${c.n} modèles (${Object.values(MODELS).join(', ')}) d'accord sur le plafond, le vent et la visibilité aux ${c.pts.length} points comparés.</p>`; };

  // position et heure le long de la route à une distance donnée (NM) depuis le départ
  function routePosAt(b, along) {
    let acc = 0, tmin = 0;
    for (const lg of b.legs) {
      if (along <= acc + lg.dist + 1e-6 || lg === b.legs[b.legs.length - 1]) {
        const d = Math.max(0, Math.min(lg.dist, along - acc));
        return { p: destPt(lg.a, lg.tc, d), at: new Date(b.depT.getTime() + (tmin + d / lg.gs * 60) * 6e4) };
      }
      acc += lg.dist; tmin += lg.dist / lg.gs * 60;
    }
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
  // Cols et passages des Pyrénées (altitude en m, position approximative ± 1 km)
  const COLS = [
    ["Col d'Ibañeta (Roncevaux)", 1057, 43.020, -1.325], ['Col de la Pierre-Saint-Martin', 1760, 42.976, -0.766], ['Col du Somport', 1632, 42.800, -0.527],
    ['Col du Pourtalet', 1794, 42.807, -0.418], ['Col de Marie-Blanque', 1035, 43.066, -0.507], ["Col d'Aubisque", 1709, 42.976, -0.340],
    ['Col du Soulor', 1474, 42.959, -0.262], ['Col du Tourmalet', 2115, 42.909, 0.145], ["Col d'Aspin", 1489, 42.944, 0.327],
    ['Col de Peyresourde', 1569, 42.797, 0.452], ['Col du Portillon', 1293, 42.794, 0.598], ['Col de Menté', 1349, 42.913, 0.750],
    ['Col de Port', 1249, 42.880, 1.463], ['Col de Puymorens', 1915, 42.546, 1.823], ["Port d'Envalira", 2408, 42.541, 1.721],
  ];
  function mountainOf(b) {
    const v = b.vprofile; if (!v || !v.profile.length || v.maxTer < 3000) return null;
    let acc = 0;
    const legs = b.legs.map((lg) => {
      const seg = v.profile.filter((p) => p.along >= acc - 0.01 && p.along <= acc + lg.dist + 0.01);
      const hi = seg.reduce((m, p) => (p.ft > m.ft ? p : m), { ft: -1 });
      const along0 = acc; acc += lg.dist;
      if (hi.ft < 2500) return null;
      // vent et isotherme à hauteur des crêtes (GRAMET)
      let wind = lg.wind ? { dir: lg.wind.dir, spd: lg.wind.spd, src: `à ${b.f.ft} ft` } : null, iso0 = null;
      const g = b.gramet && !b.gramet.err ? b.gramet : null;
      if (g) {
        const c = g.cols.reduce((m, x) => (Math.abs(x.along - hi.along) < Math.abs(m.along - hi.along) ? x : m), g.cols[0]);
        const target = hi.ft + 1000, lvl = c.lv.reduce((m, x) => (Math.abs(x.z - target) < Math.abs(m.z - target) ? x : m), c.lv[0]);
        if (lvl && lvl.ws != null) wind = { dir: lvl.wd, spd: lvl.ws, src: `~${Math.round(lvl.z / 100) * 100} ft (${lvl.l} hPa)` };
        iso0 = c.iso0;
      }
      const valley = A.APTS.filter((a) => a.elev !== '' && a.elev != null && +a.elev < 1500)
        .map((a) => ({ a, d: distNm(hi.p, [a.la, a.lo]), brg: bearing(hi.p, [a.la, a.lo]) })).filter((x) => x.d <= 30).sort((x, y) => x.d - y.d).slice(0, 3);
      const cols = COLS.map(([n, m, la, lo]) => ({ n, ft: Math.round(m * 3.281), d: routeDist([la, lo], [lg.a, lg.b]).d })).filter((x) => x.d <= 8).sort((x, y) => x.d - y.d);
      const minAlt = Math.ceil((hi.ft + (wind && wind.spd >= 20 ? 1500 : 1000)) / 100) * 100;
      return { lg, hi, along0, wind, iso0, valley, cols, minAlt };
    }).filter(Boolean);
    if (!legs.length) return null;
    const warn = [];
    legs.forEach((m) => {
      const n = `${m.lg.from}→${m.lg.to}`;
      if (b.f.ft < m.minAlt) warn.push(`${n} : croisière ${b.f.ft} ft sous l'altitude de franchissement conseillée ${m.minAlt} ft (relief ${m.hi.ft} ft).`);
      if (m.wind && m.wind.spd >= 30) warn.push(`${n} : vent ${Math.round(m.wind.spd)} kt sur les crêtes — vol montagne déconseillé (turbulence, rotors, fortes descendances).`);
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
    const pyr = m.hi.p[0] < 43.4, perp = pyr ? Math.abs(m.wind.spd * Math.sin(rad(m.wind.dir - 110))) : m.wind.spd;
    if (perp < 20) return null;
    const lee = pyr ? (Math.cos(rad(m.wind.dir - 200)) > 0 ? 'côté français (nord, effet de foehn)' : 'côté espagnol (sud)') : 'sous le vent des crêtes';
    return `${perp >= 30 ? 'onde de relief forte probable' : 'onde de relief possible'} — vent ${r3(m.wind.dir)}°/${Math.round(m.wind.spd)} kt, ${Math.round(perp)} kt perpendiculaire à la chaîne : rotors et descendances (jusqu'à 1000-2000 ft/min) ${lee}, turbulence sévère près du relief.${perp >= 30 ? ' Vol déconseillé à proximité des crêtes.' : ' Passer bien plus haut que les crêtes (≥ 3000 ft) ou éviter.'}`;
  }
  console.assert(/forte/.test(waveRisk({ wind: { dir: 200, spd: 35 }, hi: { ft: 8000, p: [42.8, 0] } }) || '') && /nord/.test(waveRisk({ wind: { dir: 200, spd: 35 }, hi: { ft: 8000, p: [42.8, 0] } })) && !waveRisk({ wind: { dir: 110, spd: 35 }, hi: { ft: 8000, p: [42.8, 0] } }), 'waveRisk');
  const MOUNTAIN_RULES = [
    'Franchir crêtes et cols avec au moins 1 000 ft de marge (1 500 ft par vent fort), en abordant la crête à 45° pour garder le demi-tour possible.',
    'Toujours garder une échappatoire vers la vallée ; ne pas s\'engager dans une vallée qui se rétrécit et monte plus vite que l\'avion.',
    'Côté au vent : ascendances ; côté sous le vent : descendances et rotors. Au-delà de 20 kt sur les crêtes : prudence ; 30 kt : renoncer.',
    'Nuages accrochés aux crêtes ou base qui baisse : demi-tour. Brises de vallée l\'après-midi, de montagne le matin.',
    'Performances réduites en altitude (densité) : surveiller la vitesse de montée et prévoir la montée avant d\'entrer dans la vallée.',
  ];
  function mountainHtml(b) {
    const m = b.mountain; if (!m) return '';
    return `<h4>Vol en montagne</h4>
      ${m.warn.map((w) => `<div class="warn">${esc(w)}</div>`).join('')}
      <table class="legs"><tr><th>Branche</th><th>Relief max</th><th>Franchir à</th><th>Vent crêtes</th><th>0 °C</th></tr>
      ${m.legs.map((x) => `<tr><td>${esc(x.lg.from)}→${esc(x.lg.to)}</td><td>${x.hi.ft} ft (${Math.round(x.hi.along - x.along0)} NM)</td><td><b>${x.minAlt} ft</b></td><td>${x.wind ? `${r3(x.wind.dir)}/${Math.round(x.wind.spd)} kt` : '–'}</td><td>${x.iso0 != null ? Math.round(x.iso0 / 100) * 100 + ' ft' : '–'}</td></tr>`).join('')}</table>
      ${m.legs.map((x) => `${x.cols.length ? `<p class="meta"><b>Cols près de ${esc(x.lg.from)}→${esc(x.lg.to)}</b> : ${x.cols.map((c) => `${esc(c.n)} ${c.ft} ft`).join(' · ')}</p>` : ''}
        <p class="meta"><b>Dégagements en vallée</b> depuis le point haut : ${x.valley.map((v) => `${esc(v.a.icao)} ${esc(v.a.name)} (${v.a.elev} ft) ${r3(v.brg)}° ${v.d.toFixed(0)} NM`).join(' · ') || 'aucun terrain bas à moins de 30 NM'}</p>`).join('')}
      <details><summary class="meta">Règles de base du vol en montagne</summary><ul class="meta">${MOUNTAIN_RULES.map((r) => `<li>${esc(r)}</li>`).join('')}</ul></details>
      <p class="meta small-print">Positions des cols approximatives : vérifier sur la carte OACI. Le vol en montagne hors qualification se limite aux itinéraires de transit.</p>`;
  }

  // ================================================================== carte + résumé
  // Repères toutes les 5 min de vol (vitesse sol de chaque branche) et cartouche par branche (temps, cap, distance)
  function routeMarks(b, every = 5) {
    const ticks = [], boxes = [];
    let t0 = 0;
    b.legs.forEach((lg, i) => {
      const dur = lg.dist / lg.gs * 60;
      for (let m = Math.ceil((t0 + 0.01) / every) * every; m < t0 + dur - 0.5; m += every) {
        ticks.push({ p: destPt(lg.a, lg.tc, (m - t0) / 60 * lg.gs), tc: lg.tc, min: m, major: m % 10 === 0 });
      }
      boxes.push({ p: destPt(lg.a, lg.tc, lg.dist / 2), tc: lg.tc, leg: i, l1: `${lg.from} > ${lg.to}`, l2: `${lg.min}'  Cm ${r3(lg.hm)}°`, l3: `${lg.dist.toFixed(0)} NM  Vs ${Math.round(lg.gs)} kt` });
      t0 += dur;
    });
    return { ticks, boxes };
  }

  const ptLabel = (b, id) => { const d = (b.detours || []).find((x) => x.id === id), n = d ? d.name : /^VL/.test(id) && CUSTOM[id] ? CUSTOM[id].name : null; return n ? `${id} (${n})` : id; };
  function drawRoute(b, layer, editable) {
    const routeLayer = layer;
    const shown = new Set();
    b.legs.forEach((lg) => lg.airspaces.forEach((s) => {
      if (shown.has(s) || s.kind === 'SIV') return; shown.add(s);
      L.polygon(s.poly, { color: '#64d2ff', weight: 1, fillOpacity: .05, dashArray: '4 4' })
        .bindTooltip(`<b>${esc(s.name)}</b> (${esc(s.cls)})<br>${esc(s.lower)} – ${esc(s.upper)}<br>${esc(s.call)} ${esc(s.freq)}`, { className: 'tip', sticky: true }).addTo(routeLayer);
    }));
    b.zones.filter((x) => x.crossed || x.z.rtba || x.z.type === 'P').forEach((x) => {
      L.polygon(x.z.poly, { color: x.z.rtba ? '#ff3b30' : x.z.type === 'P' ? '#ff2d55' : x.z.type === 'D' ? '#ff9f0a' : '#bf5af2', weight: 1.5, fillOpacity: .14 })
        .bindTooltip(`<b>${esc(x.z.id)} ${esc(x.z.name)}</b><br>${esc(x.z.lower)} – ${esc(x.z.upper)}`, { className: 'tip', sticky: true }).addTo(routeLayer);
    });
    if (b.userPts && (b.detours.length || b.valley)) L.polyline(b.userPts, { color: '#40c4ff', weight: 3, opacity: .9, dashArray: '8 7' })
      .bindTooltip(`Route directe : ${b.directNm.toFixed(0)} NM (route facile en magenta : ${b.totDist.toFixed(0)} NM)`, { className: 'tip', sticky: true }).addTo(routeLayer);
    const mo = mountainOf(b);   // onde / rotors : zone sous le vent (approximative, 12 NM de part et d'autre du point haut, 20 NM sous le vent)
    if (mo) mo.legs.forEach((m) => { if (!waveRisk(m)) return; const dn = (m.wind.dir + 180) % 360, ax = m.hi.p[0] < 43.4 ? 110 : (m.wind.dir + 90) % 360, e1 = destPt(m.hi.p, ax, 12), e2 = destPt(m.hi.p, ax + 180, 12);
      L.polygon([e1, e2, destPt(e2, dn, 20), destPt(e1, dn, 20)], { color: '#ff9f0a', weight: 1, fillOpacity: .18, dashArray: '3 4' })
        .bindTooltip(`Sous le vent (${r3(m.wind.dir)}°/${Math.round(m.wind.spd)} kt) : descendances et rotors probables — zone approximative à éviter`, { className: 'tip', sticky: true }).addTo(routeLayer); });
    glideGaps(b).forEach((g) => { const q = []; for (let a = g.from; a <= g.to + 0.01; a += 1) q.push(routePosAt(b, a).p);
      if (q.length > 1) L.polyline(q, { color: '#ff3b30', weight: 10, opacity: .4 }).bindTooltip(`Hors de portée de plané d'un terrain (${g.from.toFixed(0)}-${g.to.toFixed(0)} NM) : il faudrait ${g.need} ft`, { className: 'tip', sticky: true }).addTo(routeLayer); });
    firesNear(b).forEach((x) => L.circleMarker(x.p, { radius: 6, color: '#fff', weight: 1, fillColor: '#ff6d00', fillOpacity: .95 }).bindTooltip(`🔥 Feu détecté par satellite (${esc(x.t)} UTC, ${x.frp} MW)`, { className: 'tip' }).addTo(routeLayer));
    // trait cerclé (sombre, puis blanc, puis magenta) : lisible sur la carte OACI, déjà pleine de magenta et de bleu, comme sur fond sombre
    [['#000', 12, .45], ['#fff', 9, 1], ['#ff2bd6', 5, 1]].forEach(([color, weight, opacity]) => L.polyline(b.pts, { color, weight, opacity, interactive: false }).addTo(routeLayer));
    const mk = routeMarks(b);
    mk.ticks.forEach((t) => {
      const half = t.major ? 1.6 : 1;
      const tk = [destPt(t.p, t.tc - 90, half), destPt(t.p, t.tc + 90, half)];
      [['#fff', t.major ? 6 : 5], ['#ff2bd6', t.major ? 3 : 2]].forEach(([color, weight]) => L.polyline(tk, { color, weight, interactive: false }).addTo(routeLayer));
      if (t.major) L.marker(destPt(t.p, t.tc + 90, 2.6), { interactive: false, icon: L.divIcon({ className: 'tick-label', html: `${t.min}'`, iconSize: [26, 12], iconAnchor: [13, 6] }) }).addTo(routeLayer);
    });
    mk.boxes.forEach((x) => L.marker(destPt(x.p, x.tc + 90, 4), { icon: L.divIcon({ className: 'leg-box', html: `<b>${esc(x.l2)}</b><br>${esc(x.l3)}`, iconSize: null }) })
      .bindTooltip(esc(x.l1), { className: 'tip', direction: 'top' }).addTo(routeLayer));
    if (b.altLeg) { const a = A.aptByIcao[b.altLeg.to]; [['#fff', 6, .9, null], ['#ff2bd6', 3, 1, '8 6']].forEach(([color, weight, opacity, dashArray]) => L.polyline([b.pts[b.pts.length - 1], [a.la, a.lo]], { color, weight, opacity, dashArray, interactive: false }).addTo(routeLayer)); }
    const last = b.pts.length - 1;
    b.pts.forEach((p, i) => {
      const dt = b.ids[i].startsWith('DT'), fixed = i === 0 || i === last;
      if (editable && !fixed) {
        // étiquettes courtes au-dessus du point : les bulles de 240 px à droite recouvraient le trait de la route
        L.marker(p, { draggable: true, title: 'Glisser pour déplacer ce point', icon: L.divIcon({ className: 'wp-drag', html: '', iconSize: [16, 16], iconAnchor: [8, 8] }), zIndexOffset: 500 })
          .bindTooltip(esc(ptLabel(b, b.ids[i])), { permanent: true, direction: 'top', offset: [0, -8], className: 'tip wp-lbl' })
          .on('dragend', (e) => editRoute(b, i, e.target.getLatLng(), false)).addTo(routeLayer);
      } else {
        L.circleMarker(p, { radius: dt ? 4 : 6, color: '#fff', weight: 2, fillColor: dt ? '#ffd34d' : '#ff2bd6', fillOpacity: 1 })
          .bindTooltip(esc(ptLabel(b, b.ids[i])), { permanent: true, direction: 'top', offset: [0, -6], className: 'tip wp-lbl' }).addTo(routeLayer);
      }
    });
    if (editable) b.legs.forEach((lg, i) => {   // poignées au milieu des branches : glisser pour ajouter un point
      L.marker(destPt(lg.a, lg.tc, lg.dist / 2), { draggable: true, icon: L.divIcon({ className: 'wp-add', html: '+', iconSize: [14, 14], iconAnchor: [7, 7] }) })
        .bindTooltip('Glisser pour ajouter un point tournant', { className: 'tip', direction: 'top' })
        .on('dragend', (e) => editRoute(b, i, e.target.getLatLng(), true)).addTo(routeLayer);
    });
  }
  // Modification de la route à la souris (8) : le point déplacé devient un point libre « lat/lon » dans les points tournants
  function editRoute(b, i, ll, insert) {
    const tok = `${ll.lat.toFixed(4)}/${ll.lng.toFixed(4)}`;
    const user = b.userIds.map(tokenOf);
    // position dans la liste utilisateur : dernier point utilisateur à l'indice <= i
    let u = 0; for (let k = 0; k <= i; k++) { const j = b.userIds.indexOf(b.ids[k]); if (j >= 0) u = j; }
    const isUser = !insert && b.userIds.includes(b.ids[i]);
    if (isUser) user[u] = tok; else user.splice(u + 1, 0, tok);
    const mid = user.slice(1, -1);
    const go = () => {
      $('#pf-wps').value = mid.join(' ');
      ['#pf-exit', '#pf-entry'].forEach((sel) => { const el = $(sel); if (el) el.value = 'none'; });
      run(false);
    };
    if (!$('#pf-wps')) {
      store.set('form', { ...store.get('form', {}), wps: mid.join(' '), exit: 'none', entry: 'none' });
      openForm();
      if (lastForm) $('#pf-time').value = lastForm.time;
      setTimeout(go, 400);
    } else go();
  }

  // alertes du PDF : les bloquantes (⛔) d'abord et jamais coupées ; les autres jusqu'à `max` lignes en tout, le reste compté
  function pdfAlerts(al, max = Infinity) {
    const stop = al.filter((x) => /^⛔/.test(x)), rest = al.filter((x) => !/^⛔/.test(x)), keep = rest.slice(0, Math.max(0, max - stop.length));
    return { lines: [...stop.map((x) => ({ t: x.replace(/^⛔\s*/, ''), stop: true })), ...keep.map((t) => ({ t, stop: false }))], more: rest.length - keep.length };
  }
  console.assert((() => { const r = pdfAlerts(['vent fort', '⛔ R1', '⛔ R2', '⛔ ZRT', '⛔ P5'], 3); return r.lines.map((l) => l.t + (l.stop ? '!' : '')).join() === 'R1!,R2!,ZRT!,P5!' && r.more === 1; })(), 'pdfAlerts : 4 ⛔ sur 5 → les 4 d\'abord, aucune coupée');
  // PDF : ce qui rend le verdict rouge (verdict().all[0..red[) écrit BLOQUANT, en premier, jamais coupé ; puis le reste des raisons et les alertes sans ⛔
  const pdfVerdictAlerts = (V, al, max) => pdfAlerts([...V.all.map((r, i) => (i < V.red ? '⛔ ' : '') + r), ...al.filter((x) => !/^⛔/.test(x))], max);
  console.assert((() => { const r = pdfVerdictAlerts({ all: ['R1', 'carburant insuffisant', 'masse > MTOW', 'vent traversier'], red: 3 }, ['⛔ R1', 'relief indisponible', 'vent indisponible'], 4);
    return r.lines.map((l) => l.t + (l.stop ? '!' : '')).join() === 'R1!,carburant insuffisant!,masse > MTOW!,vent traversier' && r.more === 2; })(), 'pdfVerdictAlerts : rouges du verdict d\'abord, jamais coupées');
  function alertsOf(b) {
    const al = [];
    if (ZONES && ZONES.failed) al.push('⛔ Zones P / R / D non chargées (réseau) : contournement et traversées NON vérifiés. Relancer la préparation, ou vérifier sur la carte OACI.');
    if (ASP && ASP.failed) al.push('⛔ Espaces aériens non chargés (réseau) : classes, fréquences et plafonds de la route NON vérifiés. Relancer la préparation.');
    // terrains fermés par NOTAM, TAF et horaires à l'heure de passage
    for (const t of [b.depInfo, b.arrInfo, b.altInfo].filter(Boolean)) {
      t.notams.filter((n) => isClosure(n) && notamAt(n, t.when)).forEach((n) => al.unshift(`⛔ NOTAM ${n.ref} ${t.id} : ${/^MR/.test(n.q || '') ? 'piste fermée' : /^FA/.test(n.q || '') ? 'terrain fermé' : 'fermeture'} à l'heure ${t.role === 'DÉPART' ? 'du départ' : "d'arrivée"} (${utc(t.when)})${n.d ? `, créneaux ${n.d}` : ''} — ${(n.efr || n.e || '').slice(0, 140)}`));
      const tf = tafAt(A.tafs[t.id], t.when);
      if (tf && tf.bad && tf.bad.length) al.push(`TAF ${t.id} vers ${utc(t.when)} : ${tf.bad.join(' ; ')}.`);
      const oh = outsideHours(t.v, t.when), fa = t.role === 'ARRIVÉE' && (b.f.refuel || b.f.rt || b.f.stages) ? fuelAt(t.v, t.when) : null;
      if (fa && fa.open === false) al.push(`${t.id} : carburant — ${fa.txt} à l'arrivée ${utc(t.when)}. Prévoir un autre terrain pour l'avitaillement ou appeler.`);
      if (oh) al.push(`${t.id} : ${t.role === 'DÉPART' ? 'départ' : t.role === 'DÉGAGEMENT' ? 'dégagement éventuel' : 'arrivée'} ${utc(t.when)} ${oh.closed ? `: service ATS non assuré (${oh.win})` : `en dehors des horaires ATS publiés (${oh.win}${oh.wide ? ', fenêtre la plus large de la saison' : ''})`}, à vérifier sur la VAC${oh.ppr ? ' — PPR mentionné' : ''}.`);
    }
    al.push(...vfrMinima(b), ...icingAlerts(b), ...specialZones(b), ...borderAlerts(b), ...nightAlerts(b), ...safetyAlerts(b));
    sigmetAlerts(b).forEach((x) => (x.startsWith('⛔') ? al.unshift(x) : al.push(x)));
    dayAlerts(b).forEach((x) => (x.startsWith('⛔') ? al.unshift(x) : al.push(x)));
    { const F = fuelLines(b); if (F.short) al.push(resRaisedTxt(F.R, b.f.res)); }
    perfWorst(b).filter((x) => !x.ok).forEach((x) => al.push(`${x.t.id} : ${x.k === 'tod' ? 'décollage' : 'atterrissage'} au plus défavorable ${x.worst} m, ${x.need} m avec la marge recommandée, pour ${x.t.len} m de piste — vérifier les performances.`));
    perfWorst(b).filter((x) => x.da - x.t.elev >= 2000).forEach((x) => al.push(`${x.t.id} : altitude-densité ${x.da} ft au plus chaud (terrain à ${x.t.elev} ft) — performances nettement réduites (décollage plus long, montée plus faible).`));
    recentAlerts(b).forEach((x) => (x.startsWith('⛔') ? al.unshift(x) : al.push(x)));
    semiCircular(b).forEach((x) => al.push(`Règle semi-circulaire : ${x.lg.from}→${x.lg.to} (Rm ${r3(x.lg.tm)}°, vers l'${x.east ? 'est' : 'ouest'}) à ${b.f.ft} ft, à plus de 3000 ft sol — prendre ${x.east ? 'un millier impair' : 'un millier pair'} + 500 ft${x.sug ? `, par exemple ${x.sug} ft` : ''}.`));
    const rf = regFt(b.f.rg.name);
    if (rf != null && Math.abs(rf - b.f.ft) > 1500) al.push(`Régime « ${b.f.rg.name} » prévu pour ${rf} ft alors que la croisière est à ${b.f.ft} ft : vitesse et consommation à revoir.`);
    for (const [k, lbl] of [['lic', 'Licence / prorogation'], ['med', 'Certificat médical']]) {
      const dv = b.f[k] ? new Date(b.f[k] + 'T23:59:59Z') : null;
      if (dv && dv < b.eta) al.unshift(`⛔ ${lbl} de ${b.f.pil || 'pilote'} expiré(e) le ${b.f[k].split('-').reverse().join('/')}.`);
      else if (dv && dv - b.depT < 30 * 864e5) al.push(`${lbl} de ${b.f.pil || 'pilote'} valable jusqu'au ${b.f[k].split('-').reverse().join('/')} : à renouveler.`);
    }
    if (tzMismatch(b.depT)) al.push(tzWarn() + ' Vérifier l\'heure de départ ; les heures UTC du briefing restent justes.');
    if (b.windErr) al.push(b.windErr + ' Temps calculés sans vent.');
    if (b.wxFallback) al.push(`Service météo Open-Meteo indisponible depuis cette connexion : vent et météo de route pris dans la prévision des terrains publiée par le site (${b.wxFallback === '?' ? 'heure inconnue' : 'calculée à ' + utc(new Date(b.wxFallback))}), terrain le plus proche de chaque point, vent en altitude approché. Vérifier avec aviation.meteo.fr (TEMSI, WINTEM).`);
    if (b.wxMetno) al.push('Météo de route complétée par MET Norway (institut météorologique norvégien) : pas de visibilité ni de vent en altitude dans cette source, plafond estimé d\'après la température et le point de rosée.');
    if (b.elevErr) al.push(b.elevErr);
    if (b.detours.length) al.push(`Route modifiée pour contourner : ${[...new Set(b.detours.map((d) => d.around))].join(', ')} (points ${b.detours.map((d) => (d.name ? `${d.id} ${d.name}` : d.id)).join(', ')}).`);
    if (b.sun && b.eta > new Date(b.sun.set.getTime() + 30 * 6e4)) al.push(`Arrivée après la nuit aéronautique (coucher ${utc(b.sun.set)} + 30 min).`);
    if (b.sunDep && b.depT < new Date(b.sunDep.rise.getTime() - 30 * 6e4)) al.push('Départ avant le jour aéronautique.');
    (b.vigil || []).forEach((v) => al.push(`Vigilance Météo-France ${v.w.some((x) => x.lvl === 3) ? 'ROUGE' : 'ORANGE'} sur ${v.dep} pendant le vol : ${[...new Set(v.w.map((x) => x.ph))].join(', ')}.`));
    if (b.night && b.night.firstDark) al.push(`Nuit aéronautique à partir de ${b.night.firstDark.id} (passage ${utc(b.night.firstDark.eta)}, nuit ${utc(b.night.firstDark.night)}).`);
    if (b.loaded < b.reqFuel) al.push(`Carburant insuffisant : ${b.loaded} L à bord pour ${b.reqFuel} L requis (étape + dégagement + réserve).`);
    if (b.mb.mass > b.f.T.mtow) al.push(`Masse au décollage ${Math.round(b.mb.mass)} kg > MTOW ${b.f.T.mtow} kg.`);
    if (b.mb.cg == null) al.push(`Centrage non calculé : bras de levier ${b.f.T.label} à compléter (manuel de vol / fiche de pesée).`);
    else if (!b.mb.env) al.push(`Centrage non vérifié : enveloppe masse-centrage de ${b.f.T.label} à compléter (manuel de vol).`);
    else if (!b.mb.inEnv(b.mb.cg, b.mb.mass)) al.push(`Centrage hors limites au décollage (${b.mb.cg.toFixed(3)} m).`);
    if (b.mb.ldgCg != null && !b.mb.inEnv(b.mb.ldgCg, b.landMass)) al.push(`Centrage hors limites à l'atterrissage à ${b.f.arr} (${b.mb.ldgCg.toFixed(3)} m, ${Math.round(b.landMass)} kg).`);
    if (b.varKnown === false) al.push('Variation magnétique inconnue (pas de VAC au départ ni à l\'arrivée) : Rm et Cm sont des routes et caps VRAIS ; corriger avec la carte OACI.');
    if (b.f.ac.note) al.push(`${b.f.ac.reg} : ${b.f.ac.note}. Performances : ${b.f.T.source || 'log ACB'}.`);
    const tanks = b.f.T.fuel.tanks;
    if ((tanks[0].cap && b.f.fuel > tanks[0].cap) || (tanks[1] && b.f.aux > tanks[1].cap)) al.push('Quantité de carburant supérieure à la capacité des réservoirs.');
    for (const x of crossWinds(b)) {   // démontré = information du manuel de vol, jamais une limite ; seule ta limite personnelle arrête la préparation
      const g = Math.round(x.crossG), w = Math.round(x.worst), how = `${Math.round(x.cross)} kt${x.gust ? `, ${g} kt en rafale` : ''}${w > g ? `, jusqu'à ${w} kt au pire cas (direction ±10°, secteur variable, rafales)` : ''} sur la piste ${x.qfu} (${x.t.wxSrc})`;
      if (x.pmax != null && g > x.pmax) al.unshift(`⛔ ${x.t.id} : vent traversier ${how} > ta limite personnelle de ${x.pmax} kt.`);
      else if (x.pmax != null && w > x.pmax) al.push(`${x.t.id} : vent traversier ${how} : le pire cas dépasse ta limite personnelle de ${x.pmax} kt.`);
      if (x.max && w > x.max) al.push(`${x.t.id} : vent traversier ${how}, au-delà du vent traversier démontré de l'avion (${x.max} kt, manuel de vol). Ce n'est pas une limite réglementaire : à juger selon ton expérience, l'état de la piste et tes minimums.`);
      else if (x.max && w >= x.max * .8) al.push(`${x.t.id} : vent traversier ${how}, proche du vent traversier démontré de l'avion (${x.max} kt, manuel de vol, pas une limite réglementaire).`);
      if (x.head != null && x.head < -5) al.push(`${x.t.id} : vent arrière ${Math.round(-x.head)} kt même sur la meilleure piste (${x.qfu}).`);
    }
    for (const t of [b.depInfo, b.arrInfo]) {
      if (t.len && t.tod && t.tod > t.len * 0.85) al.push(`${t.id} : distance de décollage estimée ${t.tod} m pour une piste de ${t.len} m — vérifier les performances.`);
    }
    [b.depInfo, b.arrInfo, b.altInfo].filter(Boolean).forEach((t) => { if (!t.len) al.push(`${t.id} : longueur de piste inconnue (pas de VAC lue) — performances non vérifiées, voir la VAC.`); });
    if (b.depInfo && b.depInfo.tod == null) al.push(`Distances de décollage et d'atterrissage non calculables pour ${b.f.ac.reg || 'cet avion'} (pas de tableau de performances) — voir le manuel de vol.`);
    const slow = b.legs.filter((lg) => lg.gs != null && lg.gs <= 0.5 * b.f.tas);
    if (slow.length) al.push(`Vitesse sol très faible (${slow.map((lg) => `${lg.from}→${lg.to} ${Math.round(lg.gs)} kt`).join(', ')}) : vent de face très fort annoncé, vérifier le vent et la durée.`);
    for (const t of [b.arrInfo, b.altInfo].filter(Boolean)) if (t.len && t.ldg && t.ldg > t.len * 0.85) al.push(`${t.id} : distance d'atterrissage ${t.ldg} m pour une piste de ${t.len} m — vérifier les performances.`);
    atsAlerts(b).forEach((x) => al.push(x));
    b.rtba.filter((r) => r.conflict && r.below && r.crossed).forEach((r) => al.push(`AZBA : ${r.z.id} ${r.z.name} active pendant le vol (${r.slots.join(', ')} UTC).`));
    if (b.rtba.length && !b.azbaKnown) al.push('Créneaux AZBA non publiés pour cette date : consulter l\'AZBA la veille / le jour même.');
    // zone P encore traversée à l'altitude prévue après le contournement : bloquant (#111), avec sa cause
    b.zones.filter((x) => x.crossed && x.below && x.z.type === 'P').forEach((x) => {
      const inside = [b.pts[0], b.pts[b.pts.length - 1]].some((q) => inPoly(q, x.z.poly)), n = (b.near || []).find((y) => y.z.id === x.z.id && y.m == null && y.d > 0);
      if (x.noGround) return al.push(pZoneUnknown(x.z));   // sol inconnu sous une limite ASFC/AGL : on ne sait pas si le vol passe au-dessus (#111, Audit)
      al.push(`⛔ Zone interdite ${x.z.id} ${x.z.name} (${x.z.lower} – ${x.z.upper}) ${zoneCross(b.f.ft, x.gap, x.z.lower, x.z.upper)}${n ? ` (point ${n.at} à ${n.d.toFixed(1).replace('.', ',')} NM de la zone : trop près pour la contourner)` : ''} — ${inside ? 'départ ou arrivée dans la zone : accord du gestionnaire nécessaire' : n ? 'changer d\'altitude ou de point de sortie' : 'contourner ou changer d\'altitude'}.`);
    });
    // contournement à marge réduite (point de la route à moins de 2 NM de la zone) : le dire, la marge habituelle est 2 NM
    const nm1 = (x) => x.toFixed(1).replace('.', ',');
    [...new Map((b.near || []).filter((y) => y.m != null && (b.detours || []).some((d) => d.around === `${y.z.id} ${y.z.name}`)).map((y) => [y.z.id + y.at, y])).values()]
      .forEach((y) => al.push(`${y.z.id} ${y.z.name} contournée à ${nm1(y.m)} NM seulement (point ${y.at} à ${nm1(y.d)} NM de la zone).`));
    b.zones.filter((x) => x.crossed && x.below && x.act && x.act.st === 'active').forEach((x) => al.push(`⛔ Zone ${x.z.id} ${x.z.name} (${x.z.lower} – ${x.z.upper}) active pendant le vol (${x.act.why}) et ${zoneCross(b.f.ft, x.gap, x.z.lower, x.z.upper)} — contourner ou passer au-dessus / en dessous, ou obtenir l'accord du gestionnaire.`));
    b.zones.filter((x) => x.crossed && x.below && x.z.sup && x.z.sup.active !== false).forEach((x) => al.push(`${x.z.sup.active ? '⛔ ZRT active pendant le vol' : 'ZRT activable'} : ${x.z.name} (${x.z.id}, ${x.z.lower} – ${x.z.upper}) ${zoneCross(b.f.ft, x.gap, x.z.lower, x.z.upper)} — ${x.z.sup.active ? 'contournement obligatoire sauf accord du gestionnaire' : 'vérifier son activation (NOTAM, SIV)'} ; ${x.z.rmk.split(' — ')[1] || ''}.`));
    if (b.wxRoute && b.wxRoute.worst) al.push(`Météo en route : ${WXTXT[b.wxRoute.worst]} (${[...new Set(b.wxRoute.pts.flatMap((p) => p.why))].slice(0, 4).join(', ')}).`);
    if (b.ens && !b.ens.err && b.ens.both < 50) al.push(`Probabilité VFR faible : ${b.ens.both} % des scénarios ECMWF donnent un plafond au-dessus de 1500 ft sol et des rafales sous 25 kt sur toute la route.`);
    if (b.conf && b.conf.bad && b.conf.bad.length) al.push(`Prévision incertaine : les modèles météo divergent sur ${b.conf.bad.length} des ${b.conf.pts.length} points comparés (${b.conf.bad[0].why[0]}).`);
    if (b.gramet && !b.gramet.err && b.gramet.icing) al.push(`GRAMET : givrage probable près de ${b.f.ft} ft (nuage entre 0 et -15 °C) — vol VFR hors nuages impératif, prévoir une altitude plus basse.`);
    if (b.gramet && !b.gramet.err && b.gramet.storm) al.push('GRAMET : instabilité / orages possibles sur le trajet (voir TEMSI).');
    if (b.mountain) b.mountain.warn.forEach((w) => al.push('Montagne : ' + w));
    if (b.vprofile && b.vprofile.conflicts.length) al.push(`Coupe verticale : à ${b.f.ft} ft la route pénètre ${b.vprofile.conflicts.map((c) => c.name).slice(0, 4).join(', ')} — clairance ou changement d'altitude.`);
    if (b.legs.some((l) => l.safe && l.safe.alt > b.f.ft)) al.push(`Altitude de croisière ${b.f.ft} ft inférieure à l'alti sécu de ${b.legs.filter((l) => l.safe && l.safe.alt > b.f.ft).map((l) => `${l.from}-${l.to} (${l.safe.alt} ft)`).join(', ')}.`);
    return al;
  }

  // distances 15 m comparées à la piste (tableaux du manuel si disponibles, sinon estimation)
  function perfLine(b, sfx = '') {
    const it = (t, k, lbl) => t && t[k] ? `${lbl} ${esc(t.id)} <b>${t[k]} m</b>${t.len ? ` / piste ${t.len} m` : ''}${t.grass ? ' (herbe)' : ''} <span class="meta">(${Math.round(t.temp)} °C ${t.wxSrc}, altitude densité ${t.da} ft)</span>` : '';
    const s = [it(b.depInfo, 'tod', 'Décollage'), it(b.arrInfo, 'ldg', 'Atterrissage'), it(b.altInfo, 'ldg', 'Dégagement')].filter(Boolean);
    if (!s.length) return '';
    const tab = b.f.T.takeoff && b.f.T.takeoff.table;
    return `<p class="meta">🛫 ${s.join(' · ')} — ${tab ? 'tableaux du manuel de vol (altitude, température, masse, herbe ; vent de face compté seulement avec le METAR d\'un vol dans les 2 h)' : 'estimation'}, passage 15 m. Montée : ${esc(b.climb.src)}.</p>
      <p class="meta">📝 Route plan de vol (case 15) : <code id="pf-icao${sfx}">${esc(icaoRoute(b))}</code> <button class="btn" id="pf-icao-copy${sfx}">Copier</button></p>`;
  }
  // ---------- réserve finale comptée (#123) : la plus grande entre le choix du pilote (pf-res) et le minimum réglementaire
  // AMC1 NCO.OP.125(b), avion VFR : 30 min de jour, 45 min de nuit. Le cas « 10 min, vol local en vue du terrain » n'est pas appliqué : plus prudent.
  const isNightFlight = (n) => !!(n && (n.late || n.firstDark || n.early));
  function finalRes(res, night) {
    const legal = night ? 45 : 30, min = Math.max(+res || 0, legal);
    return { min, legal, raised: min > (+res || 0), night: !!night };
  }
  const resRaisedTxt = (R, set) => `Réserve finale relevée à ${R.min} min (${R.night ? 'vol de nuit' : 'vol de jour'}) : minimum réglementaire, AMC1 NCO.OP.125(b) ; réglage ${set} min.`;
  console.assert(finalRes(20, false).min === 30 && finalRes(30, true).min === 45 && finalRes(60, true).min === 60 && !finalRes(60, true).raised && finalRes(30, true).raised
    && finalRes(45, false).min === 45 && finalRes('', false).min === 30, 'finalRes : jour 20 → 30, nuit 30 → 45, nuit 60 → 60');
  // ---------- carburant minimal détaillé (30) : étape + dégagement + réserve finale (comptée par finalRes)
  function fuelLines(b) {
    const R = finalRes(b.f.res, isNightFlight(b.night)), night = R.night, legal = R.legal;
    const taxi = TAXI_L, climb = Math.max(0, (b.climb ? b.climb.fuel : taxi) - taxi), cruise = b.totFuel - taxi - climb;
    const rows = [['Roulage', taxi, 'mise en route, roulage, essais moteur'], ['Surplus de montée', climb, b.climb ? b.climb.src : ''], ['Croisière', cruise, `${b.totDist.toFixed(0)} NM au vent prévu`]];
    if (b.altLeg) rows.push([`Dégagement ${b.altLeg.to}`, b.altLeg.fuel, `${b.altLeg.dist.toFixed(0)} NM + approche`]);
    rows.push([`Réserve finale (${R.min} min)`, b.resFuel, `${R.raised ? `relevée (réglage ${b.f.res} min) au ` : ''}minimum réglementaire ${legal} min ${night ? 'de nuit' : 'de jour'} (AMC1 NCO.OP.125(b))`]);
    if (b.wxRes) rows.push([`Réserve météo (${b.wxRes.pct} %)`, b.wxRes.L, b.wxRes.why.join(' et ')]);
    return { rows, total: b.reqFuel, loaded: b.loaded, margin: b.loaded - b.reqFuel, legal, short: R.raised, R };
  }
  console.assert((() => { const r = fuelLines({ night: null, climb: { fuel: 6, src: '' }, totFuel: 30, totDist: 80, altLeg: null, f: { res: 20 }, resFuel: 9, wxRes: null, reqFuel: 39, loaded: 60 });
    return r.rows[1][1] === 4 && r.rows[2][1] === 24 && r.short && r.margin === 21 && /Réserve finale \(30 min\)/.test(r.rows[3][0]); })(), 'fuelLines');
  // ---------- performances au plus défavorable (31) et altitude-densité (32)
  // marges recommandées : UK CAA Safety Sense 7 (×1,33 au décollage, ×1,43 à l'atterrissage ; herbe mouillée +10 % au décollage, +15 % à l'atterrissage par rapport à l'herbe sèche)
  function perfWorst(b) {
    const W = b.dayWx;
    return [[b.depInfo, 'tod', 'takeoff', b.mb.mass, 1.33, 1.10], [b.arrInfo, 'ldg', 'landing', b.landMass, 1.43, 1.15], [b.altInfo, 'ldg', 'landing', b.landMass, 1.43, 1.15]].filter(([t]) => t).map(([t, k, tk, mass, fac, wet]) => {
      const pt = W && W.pts.find((x) => x.id === t.id && x.h), day = new Date(t.when);   // point sans prévision (aucune source joignable) : on garde la température du terrain
      const tMax = pt ? Math.max(t.temp, ...pt.h.time.map((x, i) => (x.slice(0, 10) === day.toISOString().slice(0, 10) ? pt.h.temperature_2m[i] : -99))) : t.temp;
      const rainy = pt ? pt.h.time.some((x, i) => Math.abs(Date.parse(x + 'Z') - t.when) <= 6 * 3600e3 && pt.h.precipitation[i] >= 0.3) : false;
      const tb = b.f.T[tk] && b.f.T[tk].table, pc = { elev: t.elev, temp: tMax, grass: t.grass, head: Math.min(0, t.rw ? t.rw.best.head || 0 : 0), mass };
      const base = tb ? perfDist(tb, pc) : t[k] ? Math.round(t[k] * (1 + 0.01 * Math.max(0, tMax - t.temp))) : null;
      const worst = base ? Math.round(base * (t.grass && rainy ? wet : 1) / 5) * 5 : null, need = worst ? Math.round(worst * fac / 5) * 5 : null;
      const isa = 15 - 2 * t.elev / 1000, da = Math.round((t.elev + 118.8 * (tMax - isa)) / 100) * 100;
      return { t, k, normal: t[k], worst, need, fac, tMax: Math.round(tMax), wet: t.grass && rainy, da, daNow: t.da, ok: need == null || !t.len || need <= t.len };
    });
  }
  function perfFuelHtml(b) {
    const F = fuelLines(b), P = perfWorst(b);
    return `<details><summary><b>Carburant minimal détaillé</b> — requis ${F.total} L, à bord ${F.loaded} L, marge <span style="color:${F.margin < 0 ? '#ff6b6b' : 'inherit'}">${F.margin} L</span></summary>
      <table class="legs"><tr><th>Poste</th><th>Litres</th><th>Détail</th></tr>${F.rows.map((r) => `<tr><td style="text-align:left">${esc(r[0])}</td><td>${r[1]}</td><td style="text-align:left">${esc(r[2])}</td></tr>`).join('')}
      <tr><th>Total requis</th><th>${F.total}</th><th></th></tr></table>
      ${F.short ? `<p class="meta">${esc(resRaisedTxt(F.R, b.f.res))}</p>` : ''}
      <p class="meta">Carburant inutilisable non compté : voir le manuel de vol. Pas d'imprévus de 5 % imposés en NCO, mais une marge reste prudente.</p></details>
      ${P.length ? `<details><summary><b>Performances au plus défavorable et altitude-densité</b></summary>
      <table class="legs"><tr><th>Terrain</th><th>Prévu</th><th>Défavorable</th><th>Avec marge</th><th>Piste</th><th>Alt.-densité</th></tr>
      ${P.map((x) => `<tr${x.ok ? '' : ' style="color:#ff6b6b;font-weight:bold"'}><td>${esc(x.t.id)} ${x.k === 'tod' ? 'décollage' : 'atterrissage'}</td>${x.normal ? `<td>${x.normal} m</td><td>${x.worst} m <small>(${x.tMax} °C${x.wet ? ', herbe mouillée' : ''}, sans vent de face)</small></td><td>${x.need} m <small>(×${String(x.fac).replace('.', ',')})</small></td>` : '<td colspan="3">pas de tableau dans le manuel saisi : voir le manuel de vol</td>'}<td>${x.t.len ?? '?'} m</td><td>${x.daNow ?? '–'} ft <small>(${x.da} ft au plus chaud)</small></td></tr>`).join('')}</table>
      <p class="meta">Défavorable : température maximale du jour au terrain, pas de vent de face, herbe mouillée s'il pleut dans les 6 h (+10 % au décollage, +15 % à l'atterrissage). Marges recommandées par l'UK CAA (Safety Sense 7). Pente de piste non comptée : voir la VAC.
      Altitude utilisée pour les distances : ${[...new Set(P.map((x) => x.t))].filter((t) => t.zp != null).map((t) => `${esc(t.id)} ${t.zp} ft`).join(', ')} (la plus haute entre l'altitude du terrain et l'altitude-pression ; tableaux du manuel à vérifier).</p></details>` : ''}`;
  }

  // ---------- arrivée (24, 25) : début de descente, vario, intégration, tour de piste, piste probable
  function arrivalPlan(b) {
    const lN = b.legs[b.legs.length - 1], v = b.arrInfo.v || {}, tdpTxt = (v.tdp || [])[0] || '', tdpFt = +((/(\d{3,4})\s*ft/i.exec(tdpTxt) || [])[1] || 0) || (b.arrInfo.elev + 1000);
    const cruise = lN.ft || b.f.ft, drop = Math.max(0, cruise - tdpFt), gs = lN.gs || b.f.tas, vs3 = Math.round(gs * 5 / 50) * 50, vs = Math.min(500, vs3);
    const nm = drop / vs * gs / 60, entry = /^[A-Z]{1,3}-[A-Z0-9]+$/.test(lN.from) ? lN.from : null, ref = entry ? b.legs.reduce((s, l, i) => s + (i < b.legs.length - 1 ? l.dist : 0), 0) : b.totDist - 3;
    const todAlong = Math.max(0, ref - nm), tod = routePosAt(b, todAlong);
    const rw = b.arrInfo.rw, side = /main droite|right[- ]hand|RH\b|à droite/i.test(v.consignes || '') ? 'à droite (VAC)' : /main gauche|left[- ]hand|LH\b|à gauche/i.test(v.consignes || '') ? 'à gauche (VAC)' : 'côté : voir la VAC';
    return { tdpFt, tdpTxt, cruise, drop, vs, vs3, nm, todAlong, tod, entry, rw, side };
  }
  console.assert((() => { const b = { legs: [{ from: 'A', ft: 4500, gs: 100, dist: 30 }], f: { ft: 4500, tas: 100 }, totDist: 30, arrInfo: { elev: 0, v: { tdp: ['1000 ft (1000 ft AAL)'] }, rw: null }, depT: new Date(0) };
    b.legs[0].a = [43, 0]; b.legs[0].tc = 90; const r = arrivalPlan(b); return r.tdpFt === 1000 && r.vs === 500 && Math.round(r.nm * 10) === 117; })(), 'arrivalPlan');
  function arrivalHtml(b) {
    const x = arrivalPlan(b), vp = x.entry ? resolvePt(x.entry) : null;
    return `<details><summary><b>Arrivée à ${esc(b.f.arr)}</b> — descente vers ${x.todAlong.toFixed(0)} NM (${utc(x.tod.at)}), tour de piste ${x.tdpFt} ft</summary>
      <p class="meta">📉 <b>Début de descente</b> : ${x.drop ? `à ${x.nm.toFixed(1)} NM ${x.entry ? `avant ${esc(x.entry)}` : 'du terrain (3 NM avant)'}, soit vers ${x.todAlong.toFixed(0)} NM du départ (${utc(x.tod.at)}), de ${x.cruise} à ${x.tdpFt} ft à ${x.vs} ft/min (pente de 3° : ${x.vs3} ft/min à cette vitesse sol)` : 'pas de descente : croisière déjà à l\'altitude du tour de piste'}.</p>
      <p class="meta">🧭 <b>Intégration</b> : ${x.entry ? `par ${esc(x.entry)}${vp && vp.desc ? ` (${esc(vp.desc)})` : ''}` : 'en direct (pas de point d\'entrée publié choisi)'} · tour de piste <b>${esc(x.tdpTxt || x.tdpFt + ' ft')}</b> · ${esc(x.side)}
        · piste probable <b>${x.rw ? x.rw.best.qfu : '?'}</b>${x.rw && x.rw.best.head != null ? ` (vent ${x.rw.best.head >= 0 ? 'de face' : 'arrière'} ${Math.abs(Math.round(x.rw.best.head))} kt, travers ${Math.round(x.rw.best.cross)} kt)` : ''}.
        Fréquence : ${esc(((b.arrInfo.v || {}).freqs || [])[0] || 'A/A 123.500')}.</p>
      <p class="meta">Consignes particulières et circuit exact : <a href="data/vac/${esc(b.f.arr)}.pdf" target="_blank" rel="noopener" style="color:var(--link)">VAC ${esc(b.f.arr)}</a>.</p></details>`;
  }
  // ---------- fiche escale (26) : horaires du jour, PPR, carburant, paiement, taxe, contact, vie pratique
  function escaleCardHtml(b, sfx = '') {
    const id = b.f.arr, v = b.arrInfo.v || {}, e = (A.escaleOf && A.escaleOf(id)) || {}, fee = A.feeFor ? A.feeFor(id) : null, oh = outsideHours(v, b.eta), h = atsHours(v);
    const pr = e.pratique || {}, c = (e.contacts || []).find((x) => x.m === e.mail_escale) || {};
    const rows = [
      ['Horaires', h ? (oh ? `⚠️ arrivée ${utc(b.eta)} hors horaires (${oh.win})` : `arrivée ${utc(b.eta)} dans les horaires publiés`) + (h.ppr ? ' · PPR mentionné' : '') : 'H24 ou non précisé dans la VAC'],
      ...(fuelAt(v, b.eta) ? [['Carburant à l\'arrivée', `${fuelAt(v, b.eta).open === false ? '⚠️ ' : ''}${fuelAt(v, b.eta).txt} (arrivée ${utc(b.eta)}, à confirmer par téléphone)`]] : []),
      ['PPR / stationnement', (e.ppr || []).slice(0, 2).join(' — ') || 'pas de consigne relevée'],
      ['Carburant', e.none ? 'aucun' : ((e.fuel || []).join(', ') || 'voir VAC') + (e.fuel_season ? ' (pas d\'avitaillement une partie de l\'année : dates sur la VAC)' : '')], ['Paiement', (e.pay || []).join(', ') || 'non précisé'],
      ['Taxe d\'atterrissage', fee ? `${fee.tarif}${fee.note ? ' — ' + fee.note : ''}` : 'non renseignée'],
      ['Contact', e.mail_escale ? `${e.mail_escale} (${c.r || 'VAC'})` : ''] , ['Téléphone', (e.tel_ad || []).join(' / ')],
      ['Situation', pr.situation], ['Transports', pr.transports], ['Hôtels, restaurants', pr.hotels], ['Divers', pr.divers],   // noms de escale.json « pratique »
    ].filter((r) => r[1]);
    return `<details><summary><b>Fiche escale ${esc(id)}</b> ${esc((A.aptByIcao[id] || {}).name || '')}</summary><table class="legs">${rows.map((r) => `<tr><td style="text-align:left;white-space:nowrap">${esc(r[0])}</td><td style="text-align:left">${esc(r[1])}</td></tr>`).join('')}</table>
      <p class="meta">Relevé automatique de la VAC et des fiches du site : vérifier sur la VAC et auprès du terrain.
        ${(window.AWW_CONFIG || {}).contact ? `<button class="btn" data-propose="${esc(id)}">Proposer la taxe / une info au club</button> (publiée pour tous les pilotes après vérification)` : ''}</p>
      <label class="meta">📝 Mes notes sur ${esc(id)} (gardées sur cet appareil, rappelées à chaque préparation)<textarea id="pf-note-${esc(id)}${sfx}" rows="2" style="width:100%">${esc(adNote(id))}</textarea></label><button class="btn" data-note="${esc(id)}">Enregistrer la note</button></details>`;
  }
  // ---------- meilleur dégagement (28) : terrains à moins de 40 NM de l'arrivée, ouverts, sans fermeture NOTAM, TAF correct, piste assez longue, carburant
  function bestAlternates(b) {
    const arr = A.aptByIcao[b.f.arr], when = new Date(b.eta.getTime() + 20 * 6e4), need = b.arrInfo.ldg ? Math.round(b.arrInfo.ldg * 1.43) : 600;
    return A.APTS.filter((a) => a.icao !== b.f.arr && a.icao !== b.f.dep && a.icao.startsWith('LF') && vacAt(a.icao)).map((a) => {
      const d = distNm([+arr.la, +arr.lo], [+a.la, +a.lo]); if (d > 40) return null;
      const v = vacAt(a.icao), len = rwyLength(v), why = [], good = [];
      if (outsideHours(v, when)) why.push('fermé à cette heure');
      if (((A.NOTAM || {}).ad || {})[a.icao] && A.NOTAM.ad[a.icao].some((n) => isClosure(n) && notamAt(n, when))) why.push('fermé par NOTAM');
      const tf = tafAt(A.tafs[a.icao], when); if (tf && tf.bad && tf.bad.length) why.push('TAF défavorable'); else if (tf && !tf.out) good.push('TAF correct');
      if (len && len < need) why.push(`piste ${len} m < ${need} m`);
      const fu = fuelAvail(v.escale, b.f.T); if (fu) good.push('carburant'); else if (fu === false) why.push('pas de carburant');
      if (/militaire|MIL\b/i.test((v.infos || '').slice(0, 300)) && !v.cap) why.push('militaire');
      return { a, d, len, why, good, score: why.length * 100 + d - good.length * 5 };
    }).filter(Boolean).sort((x, y) => x.score - y.score).slice(0, 3);
  }
  function altHtml(b, sfx) {
    const L0 = bestAlternates(b); if (!L0.length) return '';
    return `<p class="meta">🔀 Dégagements possibles pour ${esc(b.f.arr)} (${utc(b.eta)} + 20 min) : ${L0.map((x) => `<b>${esc(x.a.icao)}</b> ${esc(x.a.name)} (${x.d.toFixed(0)} NM${x.len ? `, ${x.len} m` : ''}${x.good.length ? ', ' + x.good.join(', ') : ''}${x.why.length ? ` — <span style="color:#ff9f0a">${esc(x.why.join(', '))}</span>` : ''})${x.a.icao !== b.f.alt ? ` <button class="btn" data-setalt="${esc(x.a.icao)}">choisir</button>` : ' ✅ choisi'}`).join(' · ')}</p>`;
  }
  // ---------- avitaillement conseillé en voyage (29)
  function refuelPlan(trip) {
    if (trip.length < 2) return null;
    const out = [];
    trip.forEach((b, k) => { const nx = trip[k + 1]; if (!nx) return;
      const left = Math.round(b.loaded - b.totFuel), needNext = nx.reqFuel, can = fuelAvail((b.arrInfo.v || {}).escale, b.f.T);
      out.push({ id: b.f.arr, left, needNext, must: left < needNext, can, dist: b.totDist }); });
    return out;
  }
  function refuelHtml(trip) {
    const P = refuelPlan(trip); if (!P) return '';
    return `<p class="meta">⛽ <b>Avitaillement conseillé</b> : ${P.map((x) => `${esc(x.id)} : ${x.must ? `<b style="color:${x.can === false ? '#ff6b6b' : '#ff9f0a'}">plein nécessaire</b> (reste ${x.left} L, il faut ${x.needNext} L pour l'étape suivante)${x.can === false ? ' — ⛔ pas de carburant sur place (VAC)' : x.can === null ? ' — carburant non confirmé' : ''}` : `pas nécessaire (reste ${x.left} L, besoin ${x.needNext} L)`}`).join(' · ')}.</p>`;
  }

  function turnBackHtml(b) {
    const T = turnBacks(b); if (!T.length) return '';
    return `<div class="warn">↩️ <b>Points de demi-tour météo</b> : ${T.map((x) => `${esc(x.lg.from)}→${esc(x.lg.to)} : base prévue ~${x.bad.baseAmsl} ft vers ${x.bad.along.toFixed(0)} NM, il faut au moins ${x.need} ft (relief + 1000 ft + 500 ft sous les nuages) — décider au plus tard vers <b>${x.at.toFixed(0)} NM</b> (${utc(routePosAt(b, x.at).at)}), repli <b>${esc(x.back.icao)}</b> ${esc(x.back.name || '')}`).join(' ; ')}. Marqués ↩ sur la coupe.</div>`;
  }
  // ---------- zones actives à l'heure de passage (44) : P, AZBA active, ZRT dans ses créneaux, R / D actives (plein) ; parachutage et R / D à vérifier (pointillés)
  function activeZones(b) {
    const out = [];
    for (const x of b.zones || []) {
      if (!x.crossed && x.d > 3) continue;
      const r = x.z.rtba && (b.rtba || []).find((y) => y.z === x.z), lim = `${x.z.lower} – ${x.z.upper}`, name = `${x.z.id} ${x.z.name}`;
      if (x.z.type === 'P') out.push({ poly: x.z.poly, col: '#d81b60', name, lim, why: 'zone interdite', sure: true });
      else if (x.z.rtba) { if (r && r.conflict) out.push({ poly: x.z.poly, col: '#ff3b30', name, lim, why: `AZBA active ${r.slots.join(', ')} UTC`, sure: true }); }
      else if (x.z.sup) { if (x.z.sup.active !== false) out.push({ poly: x.z.poly, col: '#e65100', name, lim, why: x.z.sup.active ? `ZRT active pendant le vol (SUP ${x.z.sup.num})` : `ZRT activable (SUP ${x.z.sup.num})`, sure: !!x.z.sup.active }); }
      else if (x.act && x.act.st !== 'inactive') out.push({ poly: x.z.poly, col: x.act.st === 'active' ? '#ff3b30' : '#fb8c00', name, lim, why: x.act.st === 'active' ? `active : ${x.act.why}` : `à vérifier : ${x.act.why}`, sure: x.act.st === 'active' });
    }
    const smp = routeSamples(b, 2);
    for (const a of (SPECIAL || {}).act || []) {
      if (Math.min(...smp.map((x) => distNm(x.p, [a.la, a.lo]))) > 3) continue;
      const r = /^FL/.test(a.upper) ? 2.5 : 1.5, poly = []; for (let k = 0; k < 360; k += 30) poly.push(destPt([a.la, a.lo], k, r));
      out.push({ poly, col: '#8e24aa', name: `${a.kind} ${a.name}`, lim: `jusqu'à ${a.upper}`, why: `${a.hours || 'horaires : voir AIP / NOTAM'} — cercle indicatif autour du site (ENR 5.5)`, sure: false });
    }
    return out;
  }
  // ---------- tours et SIV à l'heure de passage : CTR dont la tour est fermée ; SIV assuré seulement hors des horaires ATS d'un aérodrome (remarque ENR 2.2)
  const nz = (x) => String(x || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/[^A-Z]/g, '');
  const sivOnlyOutside = (rmk) => { const m = /(?:hors|en dehors des) (?:HOR|horaires) ATS (?:de l'a[ée]rodrome de |d'|de )?([A-ZÀ-Ü][A-ZÀ-Ü' -]{2,30}?)(?=\s*[.(]|\s+(?:Only|Outside)\b|$)/i.exec(rmk || ''); return m ? m[1].trim() : null; };
  console.assert(sivOnlyOutside('Uniquement Hors HOR ATS LA ROCHELLE. Only outside LA ROCHELLE ATS SKED.') === 'LA ROCHELLE' && sivOnlyOutside("(1) H24 (1) En dehors des horaires ATS de l'aérodrome de BIARRITZ (1) Outside") === 'BIARRITZ' && sivOnlyOutside('H24 Le contact radio n\'est pas garanti') === null, 'sivOnlyOutside');
  function atsAlerts(b) {
    const out = [], seen = new Set(), smp = routeSamples(b, 2);
    b.legs.forEach((lg) => lg.airspaces.forEach((s) => {
      if (!s.poly || seen.has(s.name) || !/^(CTR|SIV)$/.test(s.kind)) return; seen.add(s.name);
      const e = smp.find((x) => inPoly(x.p, s.poly)); if (!e) return;
      const at = routePosAt(b, e.along).at;
      if (s.kind === 'CTR') {
        const ap = A.APTS.find((a) => /^LF/.test(a.icao) && vacAt(a.icao) && /TWR/.test((vacAt(a.icao).freqs || []).join(' ')) && inPoly([+a.la, +a.lo], s.poly));
        const oh = ap && outsideHours(vacAt(ap.icao), at);
        if (oh) out.push(`${s.name} : tour de ${ap.icao} fermée à l'heure de passage (${utc(at)}, horaires ${oh.win}) — hors horaires la CTR n'est en général plus contrôlée (voir VAC / AIP) : auto-information ou SIV.`);
      } else {
        const n = sivOnlyOutside(s.rmk), ap = n && A.APTS.find((a) => /^LF/.test(a.icao) && vacAt(a.icao) && nz(a.name).includes(nz(n)));
        if (ap && atsHours(vacAt(ap.icao)) && !outsideHours(vacAt(ap.icao), at)) out.push(`${s.name} (${s.freq}) : assuré seulement hors des horaires ATS de ${ap.icao}, ouvert à ${utc(at)} — contacter les services de ${ap.icao} (fréquences sur la VAC) plutôt que le SIV.`);
      }
    }));
    return out;
  }
  // ---------- fréquences dans l'ordre du vol (43)
  function freqTimeline(b) {
    const out = [], fq = (id) => ((vacAt(id) || {}).freqs || []);
    out.push({ nm: 0, at: b.depT, where: `${b.f.dep} (départ)`, freq: fq(b.f.dep).join(' · ') || 'A/A 123.500', what: 'ATIS puis sol / tour / AFIS ou auto-information' });
    const v = b.vprofile, seen = new Set();
    let acc = 0;
    b.legs.forEach((lg) => { lg.airspaces.filter((s) => s.kind === 'SIV' && s.freq).forEach((s) => { if (seen.has(s.freq)) return; seen.add(s.freq); out.push({ nm: acc, at: routePosAt(b, acc).at, where: `${s.name} (SIV)`, freq: s.freq, what: 'information de vol, écoute conseillée' }); }); acc += lg.dist; });
    const conf = new Set(v ? v.conflicts : []);
    ((v && v.segs) || []).filter((sg) => sg.freq && !/CTR/.test(sg.name) && sg.from > 3).sort((x, y) => x.from - y.from).forEach((sg) => {
      if (seen.has(sg.freq)) return; seen.add(sg.freq);
      const nm = Math.max(0, sg.from - (conf.has(sg) ? 5 : 1));
      out.push({ nm, at: routePosAt(b, nm).at, where: sg.name, freq: sg.freq, what: conf.has(sg) ? 'traversé à l\'altitude prévue : demander le transit 5 NM avant' : 'au-dessus / en dessous : écoute ou contact recommandé' });
    });
    const ap = typeof arrivalPlan === 'function' ? arrivalPlan(b) : null;
    out.push({ nm: ap ? ap.todAlong : b.totDist - 10, at: ap ? ap.tod.at : routePosAt(b, b.totDist - 10).at, where: `${b.f.arr} (arrivée)`, freq: fq(b.f.arr).join(' · ') || 'A/A 123.500', what: 'ATIS / information, puis tour ou AFIS ou auto-information avant le début de descente' });
    return out.sort((x, y) => x.nm - y.nm);
  }
  function freqHtml(b) {
    const F = freqTimeline(b);
    return `<details><summary><b>Fréquences dans l'ordre du vol</b> (${F.length})</summary><table class="legs"><tr><th>Heure</th><th>NM</th><th>Où</th><th>Fréquence</th><th>Quoi</th></tr>
      ${F.map((x) => `<tr><td>${utc(x.at)}</td><td>${x.nm.toFixed(0)}</td><td style="text-align:left">${esc(x.where)}</td><td style="text-align:left">${esc(x.freq)}</td><td style="text-align:left">${esc(x.what)}</td></tr>`).join('')}</table>
      <p class="meta">Ordre calculé sur la route et l'altitude prévues. Fréquences des espaces : données OpenAir FFVP et VAC, à vérifier sur la carte.</p></details>`;
  }
  // ---------- terrains à éviter pour l'avion (46) : piste trop courte (distance du manuel à la masse max, ISA + 15 °C, avec marge), dès la saisie
  function adCheck(id, T) {
    const v = vacAt(id), a = A.aptByIcao[id]; if (!v || !a) return null;
    const len = rwyLength(v), grass = isGrass(v), elev = v.alt != null ? +v.alt : +a.elev || 0, pc = { elev, temp: 30, grass, head: 0, mass: T.mtow };
    const to = T.takeoff && T.takeoff.table ? perfDist(T.takeoff.table, pc) : null, ld = T.landing && T.landing.table ? perfDist(T.landing.table, pc) : null;
    const need = Math.max(to ? to * 1.33 : 0, ld ? ld * 1.43 : 0), why = [];
    if (len && need && len < need) why.push(`piste ${len} m${grass ? ' (herbe)' : ''} : il faut ~${Math.round(need / 10) * 10} m à la masse max par 30 °C avec la marge recommandée`);
    else if (len && need && len < need * 1.15) why.push(`piste ${len} m${grass ? ' en herbe (herbe mouillée : +10 à 15 %)' : ''}, juste à la masse max par forte chaleur`);
    if (/interdit[^.]{0,60}(?:avions?|ACFT|aéronefs?) (?:non |de plus|>)|réservé aux (?:hélicoptères|ULM|planeurs)/i.test(v.consignes || '')) why.push('restrictions d\'usage dans la VAC (à lire)');
    if (v.prive || v.restreint) why.push(v.prive ? 'usage privé : autorisation nécessaire' : 'usage restreint : autorisation nécessaire');
    return why.length ? { id, why } : null;
  }
  function adCheckHtml() {
    const box = $('#pf-adcheck'); if (!box) return;
    const ac = FLEET.find((x) => x.reg === $('#pf-reg').value) || FLEET[0], T = TYPES[ac.type];
    const ids = [...new Set([$('#pf-dep').value, $('#pf-arr').value, $('#pf-alt').value, ...$('#pf-stages').value.split(/[\s,;]+/), ...$('#pf-wps').value.split(/[\s,;]+/)].map((x) => (x || '').trim().toUpperCase()).filter((x) => /^LF[A-Z]{2}$/.test(x)))];
    const bad = ids.map((id) => adCheck(id, T)).filter(Boolean);
    box.innerHTML = bad.length ? bad.map((x) => `<div class="warn" style="margin:2px 0">${esc(x.id)} pour ${esc(ac.reg)} : ${esc(x.why.join(' ; '))}</div>`).join('') : '';
  }
  // ---------- notes personnelles par terrain (47), gardées sur l'appareil
  const adNote = (id) => (store.get('adnotes', {})[id] || '');
  function notesHtml(b) {
    const ids = [...new Set([b.f.dep, b.f.arr, b.f.alt].filter(Boolean))].filter((id) => adNote(id));
    return ids.length ? `<div class="okk">📝 <b>Tes notes</b> : ${ids.map((id) => `<b>${esc(id)}</b> ${esc(adNote(id))}`).join(' · ')}</div>` : '';
  }
  // réserve finale du vol : connue une fois la nuit calculée (heures de passage) ; le requis suit (#123)
  function applyRes(b, night = nightInfo(b)) {
    b.night = night;
    const R = finalRes(b.f.res, isNightFlight(night)), rf = Math.round(R.min / 60 * b.f.ff);
    b.reqFuel += rf - b.resFuel; b.resFuel = rf; b.resMin = R.min;
    return b;
  }
  console.assert((() => {   // 56 L à bord, 55 L requis avec 30 min de réserve : juste de jour, insuffisant de nuit (réserve 45 min) → verdict rouge (marge < 0)
    const v = () => ({ f: { res: 30, ff: 30 }, resFuel: 15, reqFuel: 55, loaded: 56 }), d = applyRes(v(), null), n = applyRes(v(), { late: true });
    return d.reqFuel === 55 && d.resMin === 30 && n.resMin === 45 && n.reqFuel === 63 && n.loaded - n.reqFuel < 0;
  })(), 'applyRes : vol de nuit juste en carburant → insuffisant');
  // ---------- vol local (45) : pas de route, une zone de travail autour du terrain, durée, carburant, espaces, météo
  async function localPrep(f) {
    await loadAip();
    const a = A.aptByIcao[f.dep], c = [+a.la, +a.lo], R = f.lrad || 15, dur = f.ldur || 60, t0 = new Date(f.time), t1 = new Date(t0.getTime() + dur * 6e4);
    const dark = [t0, t1].some((t) => (nightAt(t, c[0], c[1]) || {}).dark), RS = finalRes(f.res, dark);
    const fuelNeed = Math.round(dur * f.ff / 60) + TAXI_L, res = Math.round(RS.min / 60 * f.ff), loaded = f.fuel + f.aux, mb = massBalance(f);
    const near = (poly) => poly.some((p) => distNm(c, p) <= R) || inPoly(c, poly);
    const asp = ((ASP && ASP.data) || []).filter((s) => s.kind !== 'SIV' && near(s.poly) && (parseAlt(s.lower) ?? 0) < 6000).sort((x, y) => (parseAlt(x.lower) ?? 0) - (parseAlt(y.lower) ?? 0));
    const zs = ((ZONES && ZONES.data) || []).filter((z) => near(z.poly) && (parseAlt(z.lower) ?? 0) < 6000).map((z) => ({ z, act: /^[RD]$/.test(z.type) && !z.rtba ? zoneStatus(z, t0.getTime(), t1.getTime(), (A.NOTAM || {}).fir || []) : null }));
    const para = ((SPECIAL || {}).act || []).filter((x) => distNm(c, [x.la, x.lo]) <= R);
    let wx = [];
    try {
      const d = await omFetch(`https://api.open-meteo.com/v1/forecast?latitude=${c[0].toFixed(3)}&longitude=${c[1].toFixed(3)}&hourly=temperature_2m,dew_point_2m,cloud_cover_low,visibility,precipitation,weather_code,wind_speed_10m,wind_direction_10m,wind_gusts_10m,wind_speed_180m,wind_direction_180m,cape&wind_speed_unit=kn&timezone=UTC&start_date=${t0.toISOString().slice(0, 10)}&end_date=${t1.toISOString().slice(0, 10)}`);
      for (let t = t0.getTime(); t <= t1.getTime(); t += 3600e3) { const r = wxAt({ h: d.hourly }, t); if (r) wx.push([t, r]); }
    } catch (e) { console.warn('météo vol local', e); }
    const ad = vacAt(f.dep) || {}, notes = adNote(f.dep);
    const vis = (x) => `${x.lower} – ${x.upper}`;
    // mêmes garde-fous que la préparation d'un trajet : nuit, réserve légale, masse maximale
    const warns = [dark && 'Vol de nuit aéronautique (après coucher + 30 min ou avant lever − 30 min) : qualification de nuit exigée.',
      RS.raised && resRaisedTxt(RS, f.res),
      loaded < fuelNeed + res && `Carburant insuffisant : ${loaded} L à bord pour ${fuelNeed + res} L requis (vol + réserve finale ${RS.min} min).`,
      mb.mass > f.T.mtow && `Masse ${Math.round(mb.mass)} kg au-dessus de la masse maximale (${f.T.mtow} kg).`].filter(Boolean);
    return `<h4>Vol local au départ de ${esc(f.dep)} ${esc(a.name)} — ${hhmm(dur)}, zone de ${R} NM</h4>
      ${warns.map((w) => `<div class="warn">⚠️ ${esc(w)}</div>`).join('')}
      ${notes ? `<div class="okk">📝 ${esc(notes)}</div>` : ''}
      <p class="meta">⛽ Carburant : vol ${fuelNeed} L (roulage compris) + réserve finale ${res} L = <b>${fuelNeed + res} L</b> ; à bord ${loaded} L, marge <b style="color:${loaded - fuelNeed - res < 0 ? '#ff6b6b' : 'inherit'}">${loaded - fuelNeed - res} L</b>, autonomie ${hhmm(Math.floor((loaded - TAXI_L) / f.ff * 60))}.
        ⚖️ Masse ${Math.round(mb.mass)} / ${f.T.mtow} kg${mb.cg != null ? `, centrage ${mb.cg.toFixed(3)} m ${mb.status(mb.cg, mb.mass) === 'ok' ? '✅' : mb.status(mb.cg, mb.mass) === 'unknown' ? '⚠️ enveloppe inconnue, non vérifié' : '❌ hors limites'}` : ', ⚠️ centrage non calculé'}.</p>
      ${wx.length ? `<p class="meta">🌤️ Météo heure par heure : ${wx.map(([t, r]) => `<span style="color:${WXCOL[r.lv]}">●</span> ${hLoc(t)} ${r.why.length ? esc(r.why.join(', ')) : 'VFR favorable'} (vent ${r3(r.wd)}/${Math.round(r.ws)}${r.gust > r.ws + 5 ? 'G' + Math.round(r.gust) : ''})`).join(' · ')}</p>` : ''}
      <p class="meta">📻 Fréquences du terrain : ${esc((ad.freqs || []).join(' · ') || 'A/A 123.500')} · tour de piste ${esc((ad.tdp || [])[0] || 'voir VAC')}.</p>
      <table class="legs"><tr><th>Espaces et zones à moins de ${R} NM (sous 6000 ft)</th><th>Limites</th><th>Fréquence / état</th></tr>
      ${asp.map((s) => `<tr><td style="text-align:left">${esc(s.name)} (${esc(s.cls || s.kind)})</td><td>${esc(vis(s))}</td><td>${esc(s.freq || '')}</td></tr>`).join('')}
      ${zs.map((x) => `<tr${x.z.type === 'P' || (x.act && x.act.st === 'active') ? ' style="color:#ff6b6b"' : ''}><td style="text-align:left">${esc(x.z.id)} ${esc(x.z.name)}</td><td>${esc(vis(x.z))}</td><td>${x.z.type === 'P' ? 'interdite' : x.act ? esc(x.act.st + ' : ' + x.act.why) : x.z.rtba ? 'AZBA : voir créneaux' : ''}</td></tr>`).join('')}
      ${para.map((x) => `<tr><td style="text-align:left">${esc(x.kind)} ${esc(x.name)}</td><td>jusqu'à ${esc(x.upper)}</td><td>${esc(x.hours || 'voir NOTAM')}</td></tr>`).join('')}</table>
      <p class="meta">Zone de travail : choisir un secteur hors espaces contrôlés et zones actives, au-dessus de 1000 ft sol (500 ft en campagne), en gardant le terrain à portée de plané. NOTAM et AZBA du jour : SOFIA.</p>`;
  }
  // ---------- fiche de genou A5 (49) : l'essentiel sur une page, avec cases pour les heures réelles
  async function kneeboard(b) {
    await needLibs();
    const { jsPDF } = window.jspdf, doc = new jsPDF({ unit: 'mm', format: 'a5', orientation: 'portrait' }), W = 148, M = 6;
    const ap = arrivalPlan(b), F = freqTimeline(b);
    doc.setFont('helvetica', 'bold'); doc.setFontSize(11);
    doc.text(latin(`${b.ids[0]} -> ${b.ids[b.ids.length - 1]}  ${b.f.ac.reg}  ${b.depT.toISOString().slice(0, 10)}`), M, 9);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(7.5);
    doc.text(latin(`Départ ${utc(b.depT)} · arrivée ${utc(b.eta)} · ${b.totDist.toFixed(0)} NM · ${hhmm(b.totMin)} · carburant à bord ${b.loaded} L (requis ${b.reqFuel} L) · réserve ${b.resFuel} L`), M, 13.5);
    doc.text('QNH : ______   ATIS : ______   Décollage réel : ______   Carbu départ : ______', M, 18);
    let fuel = b.loaded;
    const rows = b.legs.map((lg) => { fuel -= lg.fuel; return [`${lg.from} > ${lg.to}`, r3(lg.hm), String(lg.ft || b.f.ft), lg.safe ? String(lg.safe.alt) : '', lg.dist.toFixed(0), `${lg.min}'`, utc(lg.eto).replace('Z', ''), '', `${Math.round(fuel)}`]; });
    doc.autoTable({ startY: 21, margin: { left: M, right: M }, head: [['Branche', 'Cm', 'Alt', 'Sécu', 'NM', 'Tps', 'HE', 'HR', 'Carbu']], body: rows.map((r) => r.map(latin)),
      styles: { fontSize: 8, cellPadding: 1.1, lineWidth: .2, lineColor: 120 }, headStyles: { fillColor: [0, 90, 140] }, columnStyles: { 0: { cellWidth: 38 }, 7: { cellWidth: 14 } }, theme: 'grid' });
    let y = doc.lastAutoTable.finalY + 4;
    doc.setFont('helvetica', 'bold'); doc.text('Fréquences', M, y); doc.setFont('helvetica', 'normal'); y += 3.5;
    F.forEach((x) => { const t = doc.splitTextToSize(latin(`${utc(x.at)} ${x.nm.toFixed(0)} NM  ${x.where} : ${x.freq}`), W - 2 * M); doc.text(t, M, y); y += 3.2 * t.length; });
    y += 2; doc.setFont('helvetica', 'bold'); doc.text(latin(`Arrivée ${b.f.arr}`), M, y); doc.setFont('helvetica', 'normal'); y += 3.5;
    const arrTxt = doc.splitTextToSize(latin(`Descente vers ${ap.todAlong.toFixed(0)} NM (${utc(ap.tod.at)}) à ${ap.vs} ft/min · ${ap.entry ? 'entrée ' + ap.entry + ' · ' : ''}TDP ${ap.tdpTxt || ap.tdpFt + ' ft'} · ${ap.side} · piste probable ${ap.rw ? ap.rw.best.qfu : '?'} · dégagement ${b.f.alt || '-'}`), W - 2 * M);
    doc.text(arrTxt, M, y); y += 3.2 * arrTxt.length + 2;
    const lm = landmarksOf(b).filter((x) => x.list.length);
    if (lm.length && y < 185) { doc.setFont('helvetica', 'bold'); doc.text('Repères', M, y); doc.setFont('helvetica', 'normal'); y += 3.5;
      lm.forEach((x) => { const t = doc.splitTextToSize(latin(`${x.lg.from}>${x.lg.to} : ${x.list.slice(0, 5).map((c) => `${c.min}' ${c.n}`).join(', ')}`), W - 2 * M); if (y < 195) { doc.text(t, M, y); y += 3.2 * t.length; } }); }
    doc.setFontSize(6.5); doc.setTextColor(100); doc.text(latin('Aide à la préparation : vérifier sur la carte, les VAC et SOFIA.'), M, 205); doc.setTextColor(0);
    const blob = doc.output('blob'), name = `fiche_genou_${b.ids[0]}-${b.ids[b.ids.length - 1]}_${b.depT.toISOString().slice(0, 10)}.pdf`;
    if (window.AWW_saveBriefing) await window.AWW_saveBriefing(name, blob); else download(blob, name);
  }
  // ---------- verdict global (39) : rouge = au moins une alerte bloquante, orange = points à surveiller, vert sinon
  function verdict(b) {
    const al = alertsOf(b), stop = al.filter((x) => /^⛔/.test(x)), why = [], warn = [];
    const imp = b.optAlt ? b.optAlt.plan.filter((c) => c.hard.length) : [];
    if (imp.length) why.push(`${imp.length} branche${imp.length > 1 ? 's' : ''} sans altitude possible (${imp[0].lg.from}→${imp[0].lg.to} : ${imp[0].hard[0].why})`);
    const F = fuelLines(b); if (F.margin < 0) why.push(`carburant insuffisant (${F.margin} L)`);
    perfWorst(b).filter((x) => !x.ok).forEach((x) => warn.push(`${x.t.id} : piste juste au plus défavorable (${x.need} m pour ${x.t.len} m)`));
    crossWinds(b).filter((x) => (x.max && x.worst >= x.max * .8) || (x.pmax != null && x.worst > x.pmax)).forEach((x) => warn.push(`vent traversier jusqu'à ${Math.round(x.worst)} kt à ${x.t.id}`));
    const wx = (b.wxRoute && b.wxRoute.worst) || 0; if (wx === 2) why.push('météo défavorable sur la route'); else if (wx === 1) warn.push('météo marginale sur la route');
    if (b.mb.mass > b.f.T.mtow) why.push(`masse ${Math.round(b.mb.mass)} kg > ${b.f.T.mtow} kg`);
    const cg = cgVerdict(b.mb.status(b.mb.cg, b.mb.mass), b.mb.ldgCg != null ? b.mb.status(b.mb.ldgCg, b.landMass) : 'ok');
    if (cg === 'out') why.push('centrage hors limites'); else if (cg === 'unknown') warn.push('centrage non vérifié');
    const reasons = [...stop.map((x) => x.replace(/^⛔\s*/, '')), ...why, ...warn];
    const lv = stop.length || why.length ? 2 : warn.length || al.length > 12 ? 1 : 0;
    return { lv, reasons: reasons.slice(0, 3), all: reasons, stop: stop.length, red: stop.length + why.length, n: reasons.length };   // PDF : les `red` premières de all rendent le verdict rouge
  }
  // centrage pour le verdict : hors limites (décollage ou atterrissage) → déconseillé, non vérifié → prudence
  function cgVerdict(dep, ldg) { return dep === 'out' || ldg === 'out' ? 'out' : dep === 'unknown' ? 'unknown' : 'ok'; }
  console.assert(cgVerdict('out', 'ok') === 'out' && cgVerdict('ok', 'out') === 'out' && cgVerdict('unknown', 'ok') === 'unknown' && cgVerdict('ok', 'ok') === 'ok', 'cgVerdict');
  console.assert((() => { const pick = (st, wh, wa, n) => (st || wh ? 2 : wa || n > 12 ? 1 : 0); return pick(1, 0, 0, 1) === 2 && pick(0, 0, 1, 1) === 1 && pick(0, 0, 0, 3) === 0; })(), 'verdict niveaux');
  // zone dans la marge de 500 ft du calcul : dire « survolée » ou « passée dessous », pas « traversée » (le niveau d'alerte ne change pas, #108)
  const pZoneUnknown = (z) => `⛔ Zone interdite ${z.id} ${z.name} (${z.lower} – ${z.upper}) : relief indisponible, impossible de vérifier si le vol passe au-dessus — relancer la préparation.`;
  console.assert(pZoneUnknown({ id: 'P 204', name: 'L PAU', lower: 'SFC', upper: '500ft ASFC' }) === '⛔ Zone interdite P 204 L PAU (SFC – 500ft ASFC) : relief indisponible, impossible de vérifier si le vol passe au-dessus — relancer la préparation.', 'pZoneUnknown');
  function zoneCross(ft, gap, lower, upper) {
    if (gap > 0) return `survolée à ${ft} ft, ${gap} ft seulement au-dessus de sa limite (${upper})`;
    if (gap < 0) return `passée dessous à ${ft} ft, ${-gap} ft seulement sous sa base (${lower})`;
    return `traversée à ${ft} ft`;
  }
  console.assert(zoneCross(1500, 0, 'SFC', '2000ft AMSL') === 'traversée à 1500 ft'
    && zoneCross(2500, 500, 'SFC', '2000ft AMSL') === 'survolée à 2500 ft, 500 ft seulement au-dessus de sa limite (2000ft AMSL)'
    && zoneCross(2500, -300, '2800ft AMSL', 'FL65') === 'passée dessous à 2500 ft, 300 ft seulement sous sa base (2800ft AMSL)'
    && zoneCross(3000, 200, 'SFC', '1500ft ASFC') === 'survolée à 3000 ft, 200 ft seulement au-dessus de sa limite (1500ft ASFC)', 'zoneCross : dedans, au-dessus, dessous, ASFC');
  // phrase de tête du briefing : avis, deux raisons principales, durée
  function oneLine(lv, reasons, min, nAll, tot = min) {
    const head = ['Vol faisable', 'Vol possible avec prudence', 'Vol déconseillé en l\'état'][lv];
    const r = reasons.slice(0, 2).map((x) => x.replace(/\s+—.*$/, '').replace(/\s*\((?:[^()]|\([^()]*\))*\)/g, '').replace(/[.\s]+$/, ''));   // phrase courte : détails dans les onglets
    const more = nAll > 2 ? ` (${nAll - 2} autre${nAll > 3 ? 's' : ''} point${nAll > 3 ? 's' : ''} dans les onglets)` : '';
    const none = lv === 1 ? ' : aucune alerte précise, mais beaucoup de points à lire dans l\'onglet Sécurité' : ', aucune alerte importante';   // orange sans raison : le dire
    return `${head}${r.length ? ' : ' + r.join(' et ') + more : none}. ${hhmm(Math.round(min))} de vol${tot - min >= 1 ? ` (${hhmm(Math.round(tot))} en tout avec l'escale)` : ''}.`;
  }
  console.assert(oneLine(1, ['vent traversier 14 kt à LFBZ', 'météo marginale sur la route'], 65, 4) === 'Vol possible avec prudence : vent traversier 14 kt à LFBZ et météo marginale sur la route (2 autres points dans les onglets). 1h05 de vol.'
    && oneLine(2, ['Zone R 40 A DAX (SFC – 2000ft AMSL) active pendant le vol (NOTAM R354/26) et traversée à 2500 ft — contourner.'], 38, 1) === 'Vol déconseillé en l\'état : Zone R 40 A DAX active pendant le vol et traversée à 2500 ft. 0h38 de vol.'
    && oneLine(2, ['2 branches sans altitude possible (LFBP→BP-W : nuages (base ~1400 ft))', 'météo défavorable sur la route'], 30, 2).startsWith('Vol déconseillé en l\'état : 2 branches sans altitude possible et météo défavorable sur la route.')
    && oneLine(0, [], 40, 0) === 'Vol faisable, aucune alerte importante. 0h40 de vol.' && oneLine(1, [], 62, 0, 107) === 'Vol possible avec prudence : aucune alerte précise, mais beaucoup de points à lire dans l\'onglet Sécurité. 1h02 de vol (1h47 en tout avec l\'escale).' && oneLine(2, ['carburant insuffisant (-3 L)'], 60, 1).startsWith('Vol déconseillé en l\'état : carburant insuffisant.'), 'oneLine');
  function verdictHtml(trip) {
    const V = trip.map(verdict), lv = Math.max(...V.map((v) => v.lv)), r = V.flatMap((v, i) => v.reasons.map((x) => (trip.length > 1 ? `étape ${i + 1} : ` : '') + x)).slice(0, 3);
    const lbl = ['On peut partir', 'À surveiller', 'Ne pas partir en l\'état'][lv], col = ['#34c759', '#ff9500', '#ff3b30'][lv];
    const b0 = trip[0], bN = trip[trip.length - 1], e = b0.ens && !b0.ens.err ? b0.ens.both : null;
    const C = 2 * Math.PI * 34, pc = e != null ? e : [100, 66, 33][lv];
    const ring = `<svg class="vring" viewBox="0 0 80 80" aria-hidden="true"><circle cx="40" cy="40" r="34" class="vr-bg"/><circle cx="40" cy="40" r="34" stroke="${col}" class="vr-fg" stroke-dasharray="${(C * pc / 100).toFixed(1)} ${C.toFixed(1)}"/>
      <text x="40" y="${e != null ? 44 : 49}" text-anchor="middle" class="vr-t">${e != null ? e + '%' : ['✓', '!', '✕'][lv]}</text>${e != null ? '<text x="40" y="57" text-anchor="middle" class="vr-s">VFR</text>' : ''}</svg>`;
    const dist = trip.reduce((x, b) => x + b.totDist, 0), nt = bN.night;
    const fl = trip.reduce((x, b) => x + (b.eta - b.depT) / 6e4, 0), tot = (bN.eta - b0.depT) / 6e4, lt = (d) => d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });   // vol seul, puis total avec les escales
    const facts = [['Départ (locale · Z)', `${lt(b0.depT)} · ${utc(b0.depT)}`], ['Arrivée (locale · Z)', `${lt(bN.eta)} · ${utc(bN.eta)}`], ['Trajet', `${dist.toFixed(0)} NM · ${hhmm(Math.round(fl))} de vol`], ...(tot - fl >= 1 ? [['En tout, escales comprises', hhmm(Math.round(tot))]] : []), ...(nt ? [['Nuit aéro', utc(nt.night)]] : [])];
    const nAll = V.reduce((x, v) => x + v.n, 0);
    return `<div class="verdict v${lv}">${ring}<div class="vd-txt"><b style="color:${col}">${lbl}</b>
        <p class="vd-line">${esc(oneLine(lv, r, fl, nAll, tot))}</p>
        <div class="vd-facts">${facts.map(([k, v]) => `<span><small>${k}</small>${esc(v)}</span>`).join('')}</div></div></div>
      <p class="meta"><button type="button" class="btn" data-brief-go>Voir la synthèse du briefing ↓</button></p>
      <p class="meta">Synthèse automatique des alertes${e != null ? ` · anneau : probabilité VFR (${b0.ens.n} scénarios ECMWF)` : ''} : la décision reste celle du pilote (TEMSI, TAF, NOTAM du jour).</p>`;
  }
  // ---------- scénario « et si » (41) : départ décalé, passager en plus, vent plus fort ; recalcul local sans réseau
  function whatIf(b, { delay = 0, kg = 0, wind = 0 }) {
    let min = 0;
    b.legs.forEach((lg) => { const w = lg.wind ? { dir: lg.wind.dir, spd: lg.wind.spd + wind } : wind ? { dir: (lg.tc + 180) % 360, spd: wind } : null; min += legMinutes(lg.dist, lg.tc, w, b.f.tas); });
    min += b.climb ? b.climb.min : 0;
    const fuel = Math.round(min * b.f.ff / 60) + (b.climb ? b.climb.fuel : 0), req = b.reqFuel - b.totFuel + fuel, eta = new Date(b.depT.getTime() + (delay + min) * 6e4);
    const mass = b.mb.mass + kg, arm = b.f.T.arms.pax, cg = b.mb.cg != null && arm != null ? (b.mb.mom + kg * arm) / mass : null;
    const night = b.night ? b.night.night : null, tod = b.f.T.takeoff && b.f.T.takeoff.table ? perfDist(b.f.T.takeoff.table, { elev: b.depInfo.elev, temp: b.depInfo.temp, grass: b.depInfo.grass, head: 0, mass }) : null;
    const cw = crossWinds(b).find((x) => x.t.role === 'ARRIVÉE'), ws = cw ? Math.hypot(cw.head || 0, cw.cross || 0) : 0;
    return { min: Math.round(min), fuel, margin: b.loaded - req, eta, night, dark: night && eta > night, mass, over: mass > b.f.T.mtow, cg, cgState: b.mb.status(cg, mass), cgOk: b.mb.status(cg, mass) === 'ok', tod, len: b.depInfo.len, cross: cw ? Math.round(ws ? cw.crossG * (ws + wind) / ws : cw.crossG) : null, max: cw ? cw.max : null };
  }
  function whatIfHtml(b, sfx) {
    if (b.stage > 1) return '';
    return `<details><summary><b>Et si…</b> (départ retardé, passager en plus, vent plus fort)</summary>
      <div class="row" style="gap:8px;flex-wrap:wrap"><label>Départ retardé de <select data-wi="delay"><option>0</option><option>30</option><option>60</option><option>90</option><option>120</option></select> min</label>
      <label>Masse en plus <select data-wi="kg"><option>0</option><option>20</option><option>75</option><option>150</option></select> kg</label>
      <label>Vent plus fort de <select data-wi="wind"><option>0</option><option>5</option><option>10</option><option>15</option><option>20</option></select> kt</label></div>
      <div id="pf-wi${sfx}" class="meta"></div></details>`;
  }
  function bindWhatIf(b, sfx) {
    const box = $('#pf-wi' + sfx); if (!box) return;
    const sels = box.parentElement.querySelectorAll('[data-wi]');
    const upd = () => { const o = {}; sels.forEach((x) => { o[x.dataset.wi] = +x.value; }); const r = whatIf(b, o);
      const c = (ok, warn) => `style="color:${ok ? 'inherit' : warn ? '#ff9f0a' : '#ff6b6b'};font-weight:${ok ? 'normal' : 'bold'}"`;
      box.innerHTML = `Temps ${hhmm(r.min)} · carburant d'étape ${r.fuel} L · <span ${c(r.margin >= 0)}>marge ${r.margin} L</span><br>
        <span ${c(!r.dark)}>arrivée ${utc(r.eta)}${r.night ? ` (nuit aéro ${utc(r.night)})` : ''}${r.dark ? ' : DE NUIT' : ''}</span> ·
        <span ${c(!r.over && r.cgOk, !r.over && r.cgState === 'unknown')}>masse ${Math.round(r.mass)} / ${b.f.T.mtow} kg${r.cgState === 'unknown' ? ', centrage non calculé' : `, centrage ${r.cg.toFixed(3)} m${r.cgOk ? '' : ' HORS LIMITES'}`}</span>
        ${r.tod ? ` · <span ${c(!r.len || r.tod * 1.33 <= r.len)}>décollage ${r.tod} m (${Math.round(r.tod * 1.33)} m avec marge, piste ${r.len || '?'} m)</span>` : ''}
        ${r.cross != null ? ` · <span ${c(!r.max || r.cross <= r.max, true)}>travers à l'arrivée ${r.cross} kt${r.max ? ` (démontré ${r.max} kt, pas une limite)` : ''}</span>` : ''}`; };
    sels.forEach((x) => x.addEventListener('change', upd)); upd();
  }
  // ---------- points de demi-tour météo (42) : base minimale = alti sécu de la branche + 500 ft ; décision 5 NM avant, repli = dernier terrain passé
  function turnBacks(b) {
    const out = []; let acc = 0;
    const dv = diversions(b);
    b.legs.forEach((lg, i) => {
      const need = (lg.safe ? lg.safe.alt : 1500) + 500, pts = ((b.wxRoute && b.wxRoute.pts) || []).filter((p) => p.leg === i);
      const bad = pts.find((p) => p.low >= 50 && p.baseAmsl != null && p.baseAmsl < need);
      if (bad) {
        const at = Math.max(acc, bad.along - 5), back = dv.slice(0, i + 1).flatMap((x, k) => x.list.map((t) => ({ ...t, abs: dv.slice(0, k).reduce((s, y) => s + y.lg.dist, 0) + t.along }))).filter((t) => t.abs <= at).pop();
        out.push({ lg, need, at, bad, back: back ? back.a : A.aptByIcao[b.f.dep] });
      }
      acc += lg.dist;
    });
    return out;
  }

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
    const asp = (ASP && ASP.data) || [], out = [], seen = new Set();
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
    const towns = (LANDM && LANDM.towns) || [], prof = b.profile || [], smp = routeSamples(b, 0.5), out = [];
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
    if (rw && a) { const qfu = rw.best.qfu, sp = sunPos(b.eta, +a.la, +a.lo); if (sp.el > 0 && sp.el <= 15 && angDiff(sp.az, qfu) <= 25) out.push({ what: `finale piste ${rwyNum(qfu)} à ${b.f.arr}`, t: b.eta, sp, off: angDiff(sp.az, qfu) }); }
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
    return { from: Math.round(sd / 10) * 10, rwy: rw ? rwyNum(rw.best.qfu) : null };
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
      .sort((x, y) => x.r.along - y.r.along).slice(0, 30).map((x) => ({ ...x, at: routePosAt(b, x.r.along).at }));
  }
  // ---------- panne radio : espaces contrôlés traversés + consignes « panne radio » des VAC (départ, arrivée, dégagement)
  function radioFail(b) {
    const ctl = [...new Set(b.legs.flatMap((lg) => lg.airspaces.filter((s) => s.kind === 'CTR' || /^[CD]$/.test(s.cls || '')).map((s) => s.name)))];
    const vac = [b.f.dep, b.f.arr, b.f.alt].filter(Boolean).map((id) => { const v = vacAt(id) || {}, t = `${v.consignes || ''} ${v.infos || ''}`.replace(/\s+/g, ' '), m = t.match(/[^.]{0,160}(?:panne (?:de )?radio|radio[- ]?(?:communication )?failure|COM failure)[^.]{0,260}\.?/i); return m ? [id, m[0].trim()] : null; }).filter(Boolean);
    return { ctl, vac };
  }
  // ---------- poussières / brume sèche : épaisseur optique des aérosols (AOD 550 nm) et poussières au sol, Open-Meteo qualité de l'air (prévision 5 jours)
  async function airQuality(P) {
    const days = [...new Set(P.map((x) => x.at.toISOString().slice(0, 10)))].sort();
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
    return ((FIRES && FIRES.data) || []).map(([la, lo, frp, t]) => ({ p: [la, lo], frp, t, r: routeDist([la, lo], b.pts) })).filter((x) => x.r.d <= 5 && x.r.along >= -2 && x.r.along <= b.totDist + 2).sort((x, y) => x.r.along - y.r.along);
  }

  // ---------- tronçons sans terrain à portée de plané : hauteur au-dessus du terrain - 500 ft, finesse de l'avion (relief entre les deux non compté)
  function glideGaps(b) {
    const fin = b.f.T.glide || 9, apts = (A.APTS || []).filter((a) => a.la != null), out = [];
    let cur = null;
    for (const x of routeSamples(b, 1)) {
      const ft = x.lg.ft || b.f.ft;
      let best = null;
      for (const a of apts) {
        const d = distNm(x.p, [+a.la, +a.lo]); if (d > 40) continue;
        const el = +a.elev || 0, ok = d <= Math.max(0, ft - el - 500) * fin / 6076, n = el + 500 + d * 6076 / fin;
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
    return { hdg, end, fields, img, osm: !!j, rwy: dir ? dir.r.ref : rw ? rwyNum(rw.best.qfu) : '' };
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
    const ap = A.aptByIcao[b.f.arr], v = b.arrInfo.v || {}, rw = b.arrInfo.rw, x0p = arrivalPlan(b);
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
    const S = SPECIAL || {}, smp = routeSamples(b, 1), al = [], seen = new Set();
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
  const HZ = { TS: 'orages', ICE: 'givrage fort', TURB: 'turbulence forte', MTW: 'ondes orographiques fortes', VA: 'cendres volcaniques', TC: 'cyclone', DS: 'tempête de poussière', SS: 'tempête de sable', RDOACT: 'nuage radioactif' };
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
    if (!SIGMET || !SIGMET.data) return ['SIGMET non disponibles sur le site : les lire sur aviation.meteo.fr avant le vol.'];
    const smp = routeSamples(b, 2).map((x) => ({ ...x, ft: x.lg.ft || b.f.ft, t: routePosAt(b, x.along).at / 1e3 })), t0 = b.depT / 1e3, t1 = b.eta / 1e3;
    const lvl = (s) => `${s.base ? `de ${s.base} ft` : 'du sol'} à ${s.top ? `${s.top} ft` : 'un niveau non précisé'}`, what = (s) => `${HZ[s.hz] || s.hz}${s.q ? ` (${s.q})` : ''}`;
    const al = sigmetHits(SIGMET.data.filter((s) => s.polys.length), smp).map((h) => `⛔ SIGMET ${h.s.fir} : ${what(h.s)} ${lvl(h.s)}, sur la route vers ${h.along.toFixed(0)} NM (passage ${utc(new Date(h.t * 1e3))}, valable jusqu'à ${utc(new Date(h.s.to * 1e3))}) — reporter ou changer de route. ${h.s.raw.replace(/\s+/g, ' ').slice(0, 220)}`);
    SIGMET.data.filter((s) => !s.polys.length && /^LF/.test(s.fir || '') && s.from <= t1 && s.to >= t0).forEach((s) => al.push(`SIGMET ${s.fir} sans zone lisible : ${what(s)} — lire le texte. ${s.raw.replace(/\s+/g, ' ').slice(0, 220)}`));
    return al;
  }

  // ---------- carnet de vol (profil pilote, sur l'appareil) et expérience récente
  const pilotOf = (name) => (store.get('pilots', {})[name] || {});
  function addLog(name, e) { const all = store.get('pilots', {}), pr = all[name] || {}; pr.log = [...(pr.log || []), { ...e, id: Date.now() + Math.random() }].slice(-300); all[name] = pr; store.set('pilots', all); }
  function recentAlerts(b) {
    const f = b.f, p = pilotOf(f.pil), log = p.log || [], al = [];
    if (!f.pil) return al;
    const day = 864e5, t = b.depT.getTime();
    const ldg = log.filter((e) => t - Date.parse(e.d) <= 90 * day && Date.parse(e.d) <= t).reduce((s, e) => s + (+e.n || 0), 0);
    if ((f.m2 > 0 || f.m3 > 0) && ldg < 3) al.unshift(`⛔ Expérience récente : ${ldg} atterrissage(s) dans les 90 jours d'après le carnet (3 décollages et 3 atterrissages requis pour emporter des passagers) — voler seul ou avec un instructeur avant.`);
    else if (!log.length) al.push('Expérience récente non vérifiée : carnet de vol vide sur cet appareil (3 atterrissages dans les 90 jours requis pour emporter des passagers).');
    if (f.lic) {
      const end = Date.parse(f.lic + 'T23:59:59Z');
      if (end - t < 365 * day && !log.some((e) => e.i && Date.parse(e.d) > end - 365 * day)) al.push(`Prorogation SEP avant le ${f.lic.split('-').reverse().join('/')} : 12 h de vol dans les 12 derniers mois dont 1 h avec un instructeur — aucun vol avec instructeur noté au carnet dans cette période.`);
    }
    if (b.night && (b.night.late || b.night.firstDark || b.night.early) && !p.nuit) al.unshift(`⛔ Vol de nuit prévu et qualification de nuit non indiquée dans le profil de ${f.pil}.`);
    return al;
  }
  // VFR de nuit : terrain d'arrivée agréé (VAC) et avion apte
  function nightAlerts(b) {
    if (!b.night || !(b.night.late || b.night.firstDark || b.night.early)) return [];
    const al = [], nightOk = (id) => { const t = (vacAt(id) || {}).infos || '', s = (t.split(/ATS :2 -/)[1] || '').split(/VFR de nuit \/ Night VFR :3/)[0]; return /Non agréé|Not approved|\bNIL\b/i.test(s) ? false : /Agréé|Approved/i.test(s) ? true : null; };
    for (const id of [...(b.night.early ? [b.f.dep] : []), b.f.arr, b.f.alt].filter(Boolean)) {
      const ok = nightOk(id);
      if (ok === false) al.push(`⛔ ${id} n'est pas agréé VFR de nuit (VAC) : arrivée de nuit impossible.`);
      else if (ok === null) al.push(`${id} : agrément VFR de nuit non trouvé dans la VAC, à vérifier (balisage, horaires).`);
    }
    al.push(`Vol de nuit : vérifier que ${b.f.ac.reg} est apte au VFR de nuit (équipements, CDN) et que le balisage des terrains est en service (NOTAM).`);
    return al;
  }

  // ================================================================== « Où voler ? » : terrains atteignables, classés par météo (milieu de route + arrivée), horaires, piste, zones P
  // hors de mes minimums : +40, toujours derrière les terrains dans les minimums (34 au plus sans eux)
  function whereScore(x) { return Math.max(x.wm.level, x.wa.level) * 10 + (x.closed ? 6 : 0) + (x.pz ? 5 : 0) + (x.rwy ? 3 : 0) + (x.mins && x.mins.length ? 40 : 0); }
  console.assert(whereScore({ wm: { level: 0 }, wa: { level: 1 }, closed: true }) === 16 && whereScore({ wm: { level: 0 }, wa: { level: 0 } }) === 0
    && whereScore({ wm: { level: 0 }, wa: { level: 0 }, mins: ['arrivée : vent 25 kt > 20 kt'] }) > whereScore({ wm: { level: 2 }, wa: { level: 2 }, closed: true, pz: true, rwy: true }), 'whereScore');
  // minimums personnels (réglés dans la fiche d'un terrain) comparés à la prévision, mis en forme de METAR pour minimaCheck (map.js) :
  // plafond = base estimée (écart T / Td) des nuages bas ≥ 63 % (5/8, BKN), visibilité en milles, vent à 10 m ; plafond et visibilité aussi au milieu de la route
  const fcMetar = (w) => ({ clouds: w.low >= 63 && w.baseAgl != null ? [{ cover: 'BKN', base: w.baseAgl }] : [], visib: w.vis == null ? null : w.vis / 1609.34,
    wspd: Math.round(w.wspd || 0), wgst: Math.round(w.gust || 0), wdir: w.wdir });
  function whereMinima(x, mins, qfus) {
    if (!A.minimaCheck || x.wm.unknown || x.wa.unknown) return null;   // météo inconnue (ou map.js d'avant la v70 encore en cache) : non vérifié, jamais « dans les minimums »
    const r = A.minimaCheck(fcMetar(x.wm), { ceil: mins.ceil, vis: mins.vis }), a = A.minimaCheck(fcMetar(x.wa), mins, qfus);
    const out = [r.length && `route : ${r.join(', ')}`, a.length && `arrivée : ${a.join(', ')}`].filter(Boolean);
    return out.length || !(x.wm.incomplet || x.wa.incomplet) ? out : null;   // prévision incomplète sans dépassement connu : non vérifié
  }
  if (A.minimaCheck) console.assert(whereMinima({ wm: { low: 80, baseAgl: 1200, vis: 20000 }, wa: { low: 10, baseAgl: 600, vis: 3000, wspd: 12, gust: 22, wdir: 240 } }, { ceil: 1500, vis: 5, wind: 20, xw: 10 }, [270]).join('|')
    === 'route : plafond 1200 ft < 1500 ft|arrivée : visibilité 3 km < 5 km, vent 22 kt > 20 kt, travers 14 kt > 10 kt (meilleure piste, pire cas)'
    && !whereMinima({ wm: { low: 80, baseAgl: 3000, vis: 5000 }, wa: { low: 90, baseAgl: 2000, vis: 30000, wspd: 8, gust: 12, wdir: 270 } }, { ceil: 1500, vis: 5, wind: 20, xw: 10 }, [270]).length
    && whereMinima({ wm: { level: 1, unknown: true }, wa: { vis: 30000 } }, { vis: 5 }, []) === null
    && whereMinima({ wm: { low: null, vis: 30000, incomplet: true }, wa: { low: 10, vis: 30000 } }, { ceil: 1500, vis: 5 }, []) === null
    && whereMinima({ wm: { low: null, vis: 30000, incomplet: true }, wa: { low: 10, vis: 3000 } }, { ceil: 1500, vis: 5 }, []).length === 1, 'whereMinima');
  // minutes d'aller : distance / vitesse sol (vent de face retranché, 30 kt au moins) + 10 min de départ et d'arrivée
  const whereMin = (d, tas, wspd, wdir, trk) => d / Math.max(30, tas - wspd * Math.cos(rad(wdir - trk))) * 60 + 10;
  console.assert(Math.round(whereMin(105, 105, 0, 0, 90)) === 70 && Math.round(whereMin(100, 105, 25, 90, 90)) === 85, 'whereMin : vent de face compté');
  // raisons météo d'un terrain : une seule par sorte, la pire valeur (plafond et nuages bas comptent ensemble)
  function whyShort(list) {
    const K = [['orages', /orage/], ['plafond', /^(plafond|nuages bas) ~(\d+)/], ['visi', /^visi ([\d.]+)/], ['rafales', /^rafales (\d+)/], ['pluie', /^pluie ([\d.]+)/], ['base', /^base ~(\d+)/]], best = {};
    for (const t of list) { const k = K.find(([, re]) => re.test(t)); if (!k) { best[t] = [t, 0]; continue; }
      const n = +(/([\d.]+)/.exec(t) || [0, 0])[1], low = k[0] === 'plafond' || k[0] === 'visi' || k[0] === 'base';
      if (!best[k[0]] || (low ? n < best[k[0]][1] : n > best[k[0]][1])) best[k[0]] = [t, n]; }
    return [...K.map(([k]) => best[k]), ...Object.keys(best).filter((k) => !K.some(([n]) => n === k)).map((k) => best[k])].filter(Boolean).map((x) => x[0]);
  }
  console.assert(whyShort(['nuages bas ~1200 ft sol', 'base ~1600 ft < croisière', 'nuages bas ~1600 ft sol', 'plafond ~800 ft sol', 'base ~1400 ft < croisière', 'visi 6.5 km', 'visi 4.2 km']).join('|') === 'plafond ~800 ft sol|visi 4.2 km|base ~1400 ft < croisière'
    && whyShort(['rafales 25 kt', 'rafales 31 kt', 'météo inconnue']).join('|') === 'rafales 31 kt|météo inconnue' && whyShort([]).length === 0, 'whyShort');
  async function whereToFly(f, maxMin, say) {
    const a0 = A.aptByIcao[f.dep]; if (!a0) throw new Error('Indique un terrain de départ connu.');
    const depT = new Date(f.time); if (isNaN(depT)) throw new Error('Heure de départ invalide.');
    say('Chargement des terrains et des zones…'); await loadAip();
    const maxNm = f.tas * Math.max(0, maxMin - 10) / 60, P0 = [+a0.la, +a0.lo];   // les 10 min de départ et d'arrivée comptent dans la durée choisie
    const cand = A.APTS.filter((a) => /^LF[A-Z]{2}$/.test(a.icao) && a.icao !== f.dep && vacAt(a.icao)).map((a) => ({ a, d: distNm(P0, [+a.la, +a.lo]) }))
      .filter((x) => x.d >= 15 && x.d <= maxNm).sort((x, y) => y.d - x.d).slice(0, 40);   // 80 points météo : Open-Meteo compte chaque point comme un appel
    if (!cand.length) throw new Error(`Aucun terrain avec VAC entre 15 et ${Math.round(maxNm)} NM.`);
    cand.forEach((x) => { x.min = x.d / f.tas * 60 + 10; x.eta = new Date(depT.getTime() + x.min * 6e4); x.mid = destPt(P0, bearing(P0, [+x.a.la, +x.a.lo]), x.d / 2); });
    say(`Météo sur ${cand.length} destinations…`);
    // prévision publiée des terrains (adwx.json) : arrivée = le terrain ; milieu = terrain le plus proche à moins de 20 NM ; le reste à Open-Meteo
    const near = (p) => { let best = null, bd = 20; for (const a of A.APTS) { if (!ADWX || !ADWX.data || !ADWX.data[a.icao]) continue; const d = distNm(p, [+a.la, +a.lo]); if (d < bd) { bd = d; best = a; } } return best; };
    const pts = cand.flatMap((x) => [{ p: x.mid, at: new Date((depT.getTime() + x.eta.getTime()) / 2), ad: near(x.mid) }, { p: [+x.a.la, +x.a.lo], at: x.eta, ad: x.a }]);
    const W = new Array(pts.length), rest = [];
    const lvl = (h, k, elevFt) => wxLevel({ T: h.temperature_2m[k], Td: h.dew_point_2m[k], low: h.cloud_cover_low[k], vis: h.visibility[k], rr: h.precipitation[k], wc: h.weather_code[k], gust: h.wind_gusts_10m[k], wspd: (h.wind_speed_10m || [])[k], wdir: (h.wind_direction_10m || [])[k], elevFt }, f.ft);
    pts.forEach((x, i) => { const h = x.ad && adH(x.ad.icao, x.at); if (h) W[i] = lvl(h, h.time.indexOf(roundHour(x.at)), +x.ad.elev || 0); else rest.push(i); });
    const days = [...new Set(pts.map((x) => x.at.toISOString().slice(0, 10)))].sort();
    for (let i = 0; i < rest.length; i += 100) {
      const ch = rest.slice(i, i + 100).map((k) => pts[k]);
      let d = await omFetch(`https://api.open-meteo.com/v1/forecast?latitude=${ch.map((x) => x.p[0].toFixed(3)).join(',')}&longitude=${ch.map((x) => x.p[1].toFixed(3)).join(',')}`
        + `&hourly=temperature_2m,dew_point_2m,cloud_cover_low,visibility,precipitation,weather_code,wind_gusts_10m,wind_speed_10m,wind_direction_10m&wind_speed_unit=kn&timezone=UTC&start_date=${days[0]}&end_date=${days[days.length - 1]}`).catch(() => null);
      // secours : terrain publié le plus proche (40 NM), sinon « météo inconnue » comptée comme marginale
      if (!d) { ch.forEach((x, j) => { const n = adNear(x.p, x.at, 40); W[rest[i + j]] = n ? lvl(n.h, n.k, n.elevFt) : { level: 1, unknown: true, why: ['météo inconnue (service météo indisponible)'] }; }); continue; }
      if (!Array.isArray(d)) d = [d];
      ch.forEach((x, j) => { const h = d[j].hourly; W[rest[i + j]] = lvl(h, h.time.indexOf(roundHour(x.at)), Math.round((d[j].elevation || 0) * 3.281)); });
    }
    const pz = ((ZONES && ZONES.data) || []).filter((z) => z.type === 'P' && (parseAlt(z.lower) ?? 0) < f.ft);
    const mins = A.store.get('minima', {}), minsSet = ['ceil', 'vis', 'wind', 'xw'].some((k) => mins[k] !== '' && mins[k] != null);
    cand.forEach((x, i) => {
      x.wm = W[2 * i]; x.wa = W[2 * i + 1];
      const e = (A.escaleOf && A.escaleOf(x.a.icao)) || {};
      x.mins = minsSet ? whereMinima(x, mins, (e.qfu || []).map(Number).filter((q) => q > 0)) : [];
      const line = Array.from({ length: Math.ceil(x.d / 2) + 1 }, (_, k) => destPt(P0, bearing(P0, [+x.a.la, +x.a.lo]), Math.min(x.d, k * 2)));
      x.pz = pz.find((z) => line.some((p) => inPoly(p, z.poly)));
      x.closed = outsideHours(vacAt(x.a.icao), x.eta); x.rwy = adCheck(x.a.icao, f.T); x.fee = A.feeFor ? A.feeFor(x.a.icao) : null; x.piste = rwyLength(vacAt(x.a.icao)); x.herbe = isGrass(vacAt(x.a.icao));
      x.score = whereScore(x);
      // temps d'aller avec le vent prévu au milieu de la route (composante de face), s'il est connu
      if (x.wm && Number.isFinite(x.wm.wspd) && Number.isFinite(x.wm.wdir)) x.min = whereMin(x.d, f.tas, x.wm.wspd, x.wm.wdir, bearing(P0, [+x.a.la, +x.a.lo]));
    });
    const keep = cand.filter((x) => x.min <= maxMin);
    if (!keep.length) throw new Error(`Aucun terrain à moins de ${maxMin} min avec le vent prévu.`);
    keep.sort((x, y) => x.score - y.score || y.d - x.d);
    const dot = (l) => `<span style="color:${WXCOL[l.level]}">●</span>`;
    return { keep, depT, maxMin, minsSet, html: `<h4>Où voler au départ de ${esc(f.dep)} (${utc(depT)}, ${maxMin} min aller au plus, ${Math.round(f.tas)} kt)</h4>
      <p class="meta">Du plus favorable au moins favorable, selon la météo prévue pour un départ <b>${depT.toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'numeric' })} à ${localInput(depT).slice(11)}</b> (heure locale, ${utc(depT)}). <b>Touche un terrain</b> pour préparer ce vol.</p>
      <div class="row where-day" role="group" aria-label="Jour et heure du départ">Départ : ${[['today', "Aujourd'hui"], ['tomorrow', 'Demain'], ['sat', 'Samedi']].map(([k, l]) => `<button type="button" class="btn" data-where-day="${k}">${l}</button>`).join('')} <input type="time" id="where-hour" value="${localInput(depT).slice(11)}" aria-label="Heure locale du départ"></div>
      <div class="row where-min">Temps aller max : ${[30, 45, 60, 90, 120].map((m) => `<button type="button" class="btn${m === maxMin ? ' primary' : ''}" data-where-min="${m}">${m} min</button>`).join('')}</div>
      <ul class="where-list">
      ${keep.slice(0, 25).map((x) => { const why = whyShort([...x.wm.why, ...x.wa.why]), note = [x.mins === null ? 'minimums non vérifiés (météo inconnue), à vérifier' : x.mins.length && `⚠️ hors de mes minimums (prévision) : ${x.mins.join(' ; ')}`, x.closed && `fermé à ${utc(x.eta)} (${x.closed.win})`, x.pz && `zone P ${x.pz.id} sur la ligne directe`, x.rwy && x.rwy.why[0], x.fee && x.fee.tarif && `taxe ${x.fee.tarif}`].filter(Boolean);
        return `<li><button type="button" class="btn" data-goto="${esc(x.a.icao)}" title="Préparer ce vol">${esc(x.a.icao)} ›</button> <b>${esc(x.a.name)}</b>
          <span class="where-meta"><span title="Météo au milieu de la route : ${esc(x.wm.why.join(', ') || 'rien de signalé')}">${dot(x.wm)}</span> <span title="Météo à l'arrivée : ${esc(x.wa.why.join(', ') || 'rien de signalé')}">${dot(x.wa)}</span> ${Math.round(x.min)} min · ${x.d.toFixed(0)} NM</span>
          <span class="where-note">${esc([...why, ...note].join(' · ') || 'rien de signalé')}</span></li>`; }).join('')}</ul>
      <p class="meta">Ligne directe, vent prévu au milieu de la route compté quand il est connu, 10 min ajoutées pour le départ et l'arrivée. Météo : prévision Open-Meteo au milieu de la route et à l'arrivée (● vert favorable, orange marginal, rouge défavorable ; premier point = milieu de la route, second = arrivée). Zones R / D, AZBA et NOTAM sont vérifiés en cliquant « Préparer ».${minsSet ? ' Mes minimums personnels sont comparés à cette prévision (plafond estimé d\'après l\'écart température / point de rosée, vent à 10 m), pas au TAF : à vérifier. Hors minimums = classé en dernier.' : ''}</p>` };
  }

  // ================================================================== mode entraînement : nav tirée au hasard, à préparer seul puis à comparer
  function trainingStart() {
    const dep = A.aptByIcao[$('#pf-dep').value.trim().toUpperCase()] ? $('#pf-dep').value.trim().toUpperCase() : 'LFBP', a0 = A.aptByIcao[dep];
    const cand = A.APTS.filter((a) => a.icao.startsWith('LF') && a.icao !== dep && VAC && VAC.data && VAC.data[a.icao]).map((a) => ({ a, d: distNm([a0.la, a0.lo], [a.la, a.lo]) })).filter((x) => x.d >= 35 && x.d <= 80);
    if (!cand.length) { $('#pf-prog').textContent = 'Aucun terrain entre 35 et 80 NM.'; return; }
    const pick = cand[Math.floor(Math.random() * cand.length)].a, t = new Date(); t.setDate(t.getDate() + 1); t.setHours(10, 0, 0, 0);
    $('#pf-dep').value = dep; $('#pf-arr').value = pick.icao; $('#pf-wps').value = ''; $('#pf-stages').value = ''; $('#pf-alt').value = '';
    $('#pf-exit').value = 'none'; $('#pf-entry').value = 'none'; $('#pf-time').value = localInput(t); showForm();
    const F = [['rm', 'Route magnétique (°)'], ['dist', 'Distance (NM)'], ['cm', 'Cap magnétique (°)'], ['min', 'Temps de vol (min)'], ['fuel', 'Carburant d\'étape (L)'], ['safe', 'Altitude de sécurité (ft)']];
    $('#pf-out').innerHTML = `<div class="okk">🎲 <b>Exercice</b> : nav en direct <b>${esc(dep)} → ${esc(pick.icao)}</b> (${esc(pick.name)}), départ demain 10 h, avion et altitude du formulaire.
      Prépare-la seul (carte, vent prévu, tables), puis saisis tes valeurs et compare avec le calcul du site.</div>
      <div class="prep-form" id="tr-in">${F.map(([k, l]) => `<label>${l}<input data-k="${k}" type="number"></label>`).join('')}</div>
      <div class="prep-actions"><button class="btn primary" id="tr-go">Comparer avec le calcul</button></div>`;
    $('#tr-go').addEventListener('click', async () => {
      const mine = Object.fromEntries([...document.querySelectorAll('#tr-in input')].map((i) => [i.dataset.k, i.value === '' ? null : +i.value]));
      await run(false);
      const b = lastTrip && lastTrip[0]; if (!b) return;
      const lg = b.legs[0], ref = { rm: lg.tm, dist: lg.dist, cm: lg.hm, min: b.totMin, fuel: b.totFuel, safe: lg.safe ? lg.safe.alt : null };
      const tol = { rm: 5, dist: 2, cm: 5, min: 3, fuel: 3, safe: 200 }, ang = (x, y) => Math.abs(((x - y + 540) % 360) - 180);
      const rows = F.map(([k, l]) => { const m = mine[k], r = ref[k]; if (r == null) return null; const e = m == null ? null : (k === 'rm' || k === 'cm' ? ang(m, r) : Math.abs(m - r));
        return `<tr><td style="text-align:left">${l}</td><td>${m ?? '–'}</td><td>${k === 'rm' || k === 'cm' ? r3(r) : Math.round(r)}</td><td>${e == null ? '–' : e <= tol[k] ? '✅' : `❌ (${Math.round(e)})`}</td></tr>`; }).filter(Boolean);
      const ok = F.filter(([k]) => mine[k] != null && ref[k] != null && (k === 'rm' || k === 'cm' ? ang(mine[k], ref[k]) : Math.abs(mine[k] - ref[k])) <= tol[k]).length;
      $('#pf-out').insertAdjacentHTML('afterbegin', `<h4>Résultat de l'exercice : ${ok}/${F.length}</h4><table class="legs"><tr><th>Valeur</th><th>Toi</th><th>Calcul</th><th>Écart</th></tr>${rows.join('')}</table>
        <p class="meta">Tolérances : ±5° pour la route et le cap, ±2 NM, ±3 min, ±3 L, ±200 ft. Temps et carburant du site : roulage, montée et vent prévu compris.</p>`);
    });
  }

  // ================================================================== compléments de préparation
  const vacAt = (id) => (VAC && VAC.data && VAC.data[id]) || null;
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

  // ---------- comparaison d'altitudes de croisière (vent Open-Meteo déjà téléchargé : même requête, en cache)
  async function altitudeCompare(b, mids, depElev) {
    if (!b.winds) return null;
    const times = b.winds.map((w) => w.at), maxSafe = Math.max(0, ...b.legs.map((l) => (l.safe ? l.safe.alt : 0)));
    const rows = [];
    for (const alt of [...new Set([2500, 3500, 4500, 5500, 6500, 7500, b.f.ft])].sort((x, y) => x - y)) {
      const ws = await windsAloft(mids, alt, times), rg = regimeFor(b.f.T, alt, b.f.rg), cl = climbExtra(b.f.T, alt, depElev, rg.tas, rg.ff);
      const cruise = b.legs.reduce((s, lg, i) => s + legMinutes(lg.dist, lg.tc, ws[i], rg.tas), 0);
      const min = Math.round(cruise) + cl.min;
      rows.push({ alt, min, fuel: Math.round(cruise * rg.ff / 60) + cl.fuel, low: alt < maxSafe, semi: b.legs.every((lg) => semiOk(alt, lg.tm)), rg: rg.name, cur: alt === b.f.ft });
    }
    const ok = rows.filter((r) => !r.low), best = ok.sort((x, y) => x.fuel - y.fuel || x.min - y.min)[0], cur = rows.find((r) => r.cur);
    return { rows: rows.sort((x, y) => x.alt - y.alt), best, cur, maxSafe };
  }

  // ---------- altitude optimale par branche : contraintes (relief, zones, espaces, NOTAM, nuages, givrage, règle semi-circulaire) puis moindre carburant
  const OPT_ALTS = []; for (let a = 1500; a <= 9500; a += 500) OPT_ALTS.push(a);
  // contraintes d'une branche : fonctions altitude -> null ou { why, hard } (hard = interdit / impossible, sinon point d'attention)
  function legConstraints(b, i, acc) {
    const lg = b.legs[i], end = acc + lg.dist, total = b.totDist, S = SPECIAL || {}, ck = [];
    const smp = routeSamples(b, 2).filter((x) => x.lg === lg);
    const prof = (b.profile || []).filter((p) => p.along >= acc - .5 && p.along <= end + .5);
    const groundIn = (poly) => Math.max(0, ...prof.filter((p) => inPoly(p.p, poly)).map((p) => p.ft));
    const lowGround = prof.length ? Math.min(...prof.map((p) => p.ft)) : 0;
    const band = (lo, up, why, hard, w, ph) => ck.push((a) => (a >= lo && a <= up ? { why, hard, w, ph } : null));
    if (lg.safe) band(-1e9, lg.safe.alt - 1, `relief ${lg.safe.terrain} ft (+1000 ft)`, true, 1e5);   // le relief passe avant tout le reste
    // montée (~400 ft/NM depuis le départ) et descente (~300 ft/NM, 3°, jusqu'à l'arrivée) ; 1500-2000 ft (intégration) toujours possibles
    const arr = b.legs[b.legs.length - 1].to, ae = A.aptByIcao[arr] ? +A.aptByIcao[arr].elev || 0 : 0;
    band(Math.max(2000, (b.depElev || 0) + 1000 + 400 * end) + 1, 1e9, `montée trop courte depuis ${b.legs[0].from}`, true, 0, true);
    band(Math.max(2000, ae + 1000 + 300 * (total - acc)) + 1, 1e9, `descente trop courte vers ${arr}`, true, 0, true);
    const mt = b.mountain && b.mountain.legs.find((x) => x.lg === lg);
    if (mt) band(-1e9, mt.minAlt - 1, `crêtes ${mt.hi.ft} ft${mt.wind && mt.wind.spd >= 20 ? ` avec vent ${Math.round(mt.wind.spd)} kt (+1500 ft)` : ''}`, true, 1e5);
    if (smp.some((x) => inPoly(x.p, PNP_CORE))) { const g = groundIn(PNP_CORE); band(-1e9, g + 3299, `cœur du Parc national (1000 m au-dessus de ${g} ft)`, true); }
    for (const z of S.zsm || []) if (smp.some((x) => inPoly(x.p, z.poly))) band(-1e9, z.ft - 1, `ZSM gypaète ${z.name} (survol au-dessus de ${z.ft} ft)`, true);
    for (const a of S.act || []) if (Math.min(...smp.filter((x) => x.along > 8 && x.along < total - 8).map((x) => distNm(x.p, [a.la, a.lo]))) <= 3) { const up = /^FL/.test(a.upper) ? +a.upper.replace(/\D/g, '') * 100 : parseInt(a.upper, 10) + (/ASFC|AGL/i.test(a.upper) ? groundIn([[a.la - .05, a.lo - .07], [a.la + .05, a.lo - .07], [a.la + .05, a.lo + .07], [a.la - .05, a.lo + .07]]) : 0); if (up) band(0, up + 500, `${a.kind} ${a.name} (jusqu'à ${a.upper})`, false); }
    // espaces contrôlés (classe A interdite au VFR, C / D / CTR sur clairance), hors 8 NM autour du départ et de l'arrivée de l'étape
    for (const s of (ASP && ASP.data) || []) {
      const cls = s.cls || '', ctl = /^[ACD]$/.test(cls) || s.kind === 'CTR'; if (!ctl) continue;
      const inside = smp.filter((x) => x.along > 8 && x.along < total - 8 && inPoly(x.p, s.poly)); if (!inside.length) continue;
      const g = isAgl(s.lower) || isAgl(s.upper) ? groundIn(s.poly) : 0, lo = (parseAlt(s.lower) ?? 0) + (isAgl(s.lower) ? g : 0), up = (parseAlt(s.upper) ?? 99999) + (isAgl(s.upper) ? g : 0);
      band(lo, up, `${s.name} classe ${cls || 'D'}${cls === 'A' ? ' (interdite au VFR)' : ' (clairance)'}`, cls === 'A');
    }
    // zones P / R / D traversées par la branche : P interdite, RTBA active interdite, R / D à vérifier
    for (const x of b.zones || []) {
      if (polyRouteDist(x.z.poly, [lg.a, lg.b]) > 0) continue;
      const r = x.z.rtba && (b.rtba || []).find((y) => y.z === x.z); if (x.z.rtba && !(r && r.conflict)) continue;
      if (x.z.sup && x.z.sup.active === false) continue;   // ZRT hors de ses créneaux
      if (x.act && x.act.st === 'inactive') continue;   // R / D hors de son horaire publié
      const g = isAgl(x.z.upper) ? groundIn(x.z.poly) : 0;
      band(parseAlt(x.z.lower) ?? 0, (parseAlt(x.z.upper) ?? 99999) + g, `${x.z.id} ${x.z.name}${x.z.rtba ? ' (AZBA active)' : x.z.type === 'P' ? ' (interdite)' : x.z.sup && x.z.sup.active ? ' (ZRT active)' : x.act && x.act.st === 'active' ? ` (active : ${x.act.why})` : ` (${x.act ? x.act.why : 'vérifier l\'activité'})`}`, x.z.type === 'P' || !!x.z.rtba || !!(x.z.sup && x.z.sup.active) || !!(x.act && x.act.st === 'active'));
    }
    // NOTAM qui touchent la branche : zones réglementées / ZRT (code Q « R… ») interdites, activités (« W… » : parachutage, drones, voltige…) et obstacles à noter ;
    // les autres (fréquences, services) n'ont rien à voir avec l'altitude, et ceux de la surface à l'illimité ne se contournent pas verticalement
    for (const e of [...(b.enroute || []), ...(b.obst || [])]) {
      const n = e.n, q = (n.q || '')[0]; if (!/[RWO]/.test(q) || e.along < acc - 1 || e.along > end + 1 || e.d > (n.r || 0) + 1 || n.lower == null || n.upper == null || (n.lower <= 0 && n.upper >= 999)) continue;
      band(n.lower * 100, n.upper * 100, `NOTAM ${n.ref} ${n.q === 'RTTT' ? 'renvoi à un SUP AIP (zones à lire)' : q === 'R' ? 'zone réglementée' : q === 'O' ? 'obstacle' : 'activité'} (${A.fl(n.lower)}-${A.fl(n.upper)})`, q === 'R' && n.q !== 'RTTT');
    }
    // nuages bas prévus (Open-Meteo) : 500 ft sous la base à basse altitude, 1000 ft au-dessus de 3000 ft / 1000 ft sol
    for (const p of (b.wxRoute && b.wxRoute.pts) || []) if (p.leg === i && p.low >= 50 && p.baseAmsl != null) ck.push((a) => (a > p.baseAmsl - (a <= Math.max(3000, (p.elevFt || 0) + 1000) ? 500 : 1000) ? { why: `nuages (base ~${p.baseAmsl} ft)`, hard: true } : null));
    // GRAMET : dans les nuages, givrage
    const cols = b.gramet && !b.gramet.err ? b.gramet.cols.filter((c) => c.along >= acc - 4 && c.along <= end + 4) : [];
    ck.push((a) => { for (const c of cols) { const v = grametAt(c, a); if (v && v.cc >= 50) return { why: v.T <= 0 && v.T >= -15 ? 'givrage (GRAMET)' : 'dans les nuages (GRAMET)', hard: true }; } return null; });
    ck.push((a) => (a - lowGround > 3000 && !semiOk(a, lg.tm) ? { why: 'règle semi-circulaire', hard: true } : null));
    return ck;
  }
  async function optimalAltitudes(b) {
    const T = b.f.T, times = b.winds ? b.winds.map((w) => w.at) : null;
    let acc = 0; const C = b.legs.map((lg, i) => { const c = legConstraints(b, i, acc); acc += lg.dist; return c; });
    // coût de chaque branche à chaque altitude : carburant (vent à l'altitude) + 1000 par interdiction + 6 par point d'attention
    const tab = [];
    for (const alt of OPT_ALTS) {
      const ws = times ? await windsAloft(b.mids, alt, times) : [], rg = regimeFor(T, alt, b.f.rg);
      tab.push(b.legs.map((lg, i) => {
        const hits = C[i].map((f) => f(alt)).filter(Boolean), hard = hits.filter((h) => h.hard), min = legMinutes(lg.dist, lg.tc, ws[i], rg.tas);
        const wt = (hs) => hs.reduce((s, h) => s + (h.w || (h.hard ? 1000 : 6)), 0), cruise = hits.filter((h) => !h.ph);
        return { alt, w: ws[i], min, fuel: min * rg.ff / 60, hard, soft: hits.filter((h) => !h.hard), cost: min * rg.ff / 60 + wt(hits), costU: min * rg.ff / 60 + wt(cruise), hardU: cruise.filter((h) => h.hard).length, whyU: cruise.filter((h) => h.hard).map((h) => `${lg.from}→${lg.to} ${h.why}`), rg };
      }));
    }
    const climbL = (from, to) => (to > from ? climbExtra(T, to, from, b.f.tas, b.f.ff).fuel - TAXI_L : 0);
    // programmation dynamique sur les branches : montée comptée, 1 L de pénalité par changement d'altitude (évite les escaliers)
    let best = OPT_ALTS.map((a, j) => ({ cost: tab[j][0].cost + climbL(b.depElev || 0, a), path: [j] }));
    for (let i = 1; i < b.legs.length; i++) best = OPT_ALTS.map((a, j) => { const p = best.map((x, k) => ({ x, c: x.cost + climbL(OPT_ALTS[k], a) + (k === j ? 0 : 1) })).sort((u, v) => u.c - v.c)[0]; return { cost: p.c + tab[j][i].cost, path: [...p.x.path, j] }; });
    const plan = best.sort((u, v) => u.cost - v.cost)[0].path.map((j, i) => tab[j][i]);
    // plancher : contraintes qui interdisent l'altitude la plus basse (relief…) ; plafond : celles qui interdisent la plus haute (nuages…) ;
    // une contrainte qui interdit les deux ne borne rien (elle est seulement signalée)
    const limits = (i) => {
      const col = tab.map((r) => r[i]), ws = (c) => c.hard.map((h) => h.why).filter((w) => w !== 'règle semi-circulaire');
      const lo = ws(col[0]), hi = ws(col[col.length - 1]), fl = lo.filter((w) => !hi.includes(w)), ce = hi.filter((w) => !lo.includes(w));
      const f = col.filter((c) => ws(c).some((w) => fl.includes(w))).pop(), c = col.find((x) => ws(x).some((w) => ce.includes(w)));
      return { floor: f && { alt: f.alt + 500, why: ws(f).find((w) => fl.includes(w)) }, ceil: c && { alt: c.alt - 500, why: ws(c).find((w) => ce.includes(w)) } };
    };
    const total = (cs) => ({ fuel: Math.round(cs.reduce((s, c) => s + c.fuel, 0)), min: Math.round(cs.reduce((s, c) => s + c.min, 0)), hard: cs.reduce((s, c) => s + c.hardU, 0), why: cs.flatMap((c) => c.whyU) });
    // altitude unique (celle du formulaire) : montée et descente déjà comptées par le log, donc ignorées ici
    const uni = OPT_ALTS.map((a, j) => ({ alt: a, cs: tab[j], cost: tab[j].reduce((s, c) => s + c.costU, 0) + climbL(b.depElev || 0, a) })).sort((u, v) => u.cost - v.cost)[0];
    const curJ = OPT_ALTS.indexOf(b.f.ft);
    return { plan: plan.map((c, i) => ({ ...c, lg: b.legs[i], ...limits(i) })), tot: total(plan), uni: { alt: uni.alt, ...total(uni.cs) }, cur: curJ >= 0 ? total(tab[curJ]) : null, noWind: !times };
  }
  if (TYPES['R3000-180']) { const T = TYPES['R3000-180'], rg = T.regimes[T.defaultRegime];
    optimalAltitudes({ f: { T, rg, tas: rg.tas, ff: rg.ff, ft: 4500 }, legs: [{ from: 'A', to: 'B', dist: 20, tc: 90, tm: 90, a: [43, -0.5], b: [43, -0.06], safe: { alt: 3000, terrain: 2000 } }], totDist: 20, winds: null, profile: [], zones: [], mids: [], depElev: 600 })
      .then((o) => console.assert(o.plan[0].alt === 3000 && o.plan[0].floor.alt === 3000 && /relief/.test(o.plan[0].floor.why) && o.uni.alt === 3000, 'optimalAltitudes : relief puis le plus bas', o)); }
  function optAltHtml(b, sfx = '') {
    const o = b.optAlt; if (!o) return '';
    const d = o.cur ? o.cur.fuel - o.uni.fuel : null;
    return `<h4>Altitude optimale par branche</h4>
      <table class="legs"><tr><th>Branche</th><th>Altitude</th><th>Vent</th><th>Plancher</th><th>Plafond</th><th>À noter</th></tr>
      ${o.plan.map((c) => `<tr${c.hard.length ? ' style="color:#ff6b6b"' : ''}><td>${esc(c.lg.from)}→${esc(c.lg.to)}</td><td><b>${c.hard.length ? '⛔ impossible' : c.alt + ' ft'}</b></td><td>${c.w ? `${r3(c.w.dir)}/${Math.round(c.w.spd)}` : '–'}</td>
        <td style="text-align:left">${c.floor ? `${c.floor.alt} ft : ${esc(c.floor.why)}` : '–'}</td><td style="text-align:left">${c.ceil ? `${c.ceil.alt} ft : ${esc(c.ceil.why)}` : '9500 ft'}</td>
        <td style="text-align:left">${[...c.hard.map((h) => '⛔ ' + h.why), ...c.soft.map((h) => h.why)].map(esc).join(' · ') || '✅'}</td></tr>`).join('')}</table>
      ${o.plan.filter((c) => c.hard.length).map((c) => `<div class="warn">⛔ ${esc(c.lg.from)}→${esc(c.lg.to)} : aucune altitude entre 1500 et 9500 ft ne respecte toutes les contraintes (${esc(c.hard.map((h) => h.why).join(', '))}) — modifier la route pour contourner, ou reporter.</div>`).join('')}
      <p class="meta">Profil conseillé : <b>${o.plan.map((c) => (c.hard.length ? '⛔' : c.alt)).join(' → ')} ft</b> (${o.tot.fuel} L de croisière, ${hhmm(o.tot.min)}).
        ${o.uni.hard ? `Altitude unique la moins contrainte : <b>${o.uni.alt} ft</b>, mais ⛔ ${esc(o.uni.why.join(' ; '))} — préférer le profil par branche.` : `Altitude unique conseillée : <b>${o.uni.alt} ft</b> (${o.uni.fuel} L, ${hhmm(o.uni.min)})${o.cur && o.uni.alt !== b.f.ft ? `, contre ${o.cur.fuel} L à ${b.f.ft} ft${d > 0 ? ` (−${d} L)` : ''}${o.cur.hard ? ` et ${o.cur.hard} contrainte(s) non respectée(s) à ${b.f.ft} ft` : ''}` : ''}.
        ${o.uni.alt !== b.f.ft ? `<button class="btn" id="pf-optalt${sfx}" data-ft="${o.uni.alt}">Recalculer à ${o.uni.alt} ft</button>` : ''}`}
        ${!o.plan.some((c) => c.hard.length) && (!b.stage || b.stage === 1) && o.plan.some((c) => c.alt !== (c.lg.ft || b.f.ft)) ? `<button class="btn" id="pf-optleg${sfx}" data-legft="${o.plan.map((c) => c.alt).join(' ')}">Appliquer le profil par branche</button>` : ''}</p>
      <p class="meta">Calcul : relief +1000 ft, crêtes et vent, cœur du Parc national, ZSM, parachutage / voltige, espaces contrôlés (hors abords du départ et de l'arrivée), zones P / R / D, AZBA active, NOTAM à limites verticales, base des nuages prévue, GRAMET (nuages, givrage), règle semi-circulaire, puis le moins de carburant avec le vent${o.noWind ? ' (vent indisponible à cette date : sans vent)' : ''}, montée comprise.
        Les SUP AIP n'ont pas de limites verticales dans les données : les lire dans la liste. Choix final au pilote (TEMSI, WINTEM, carte OACI).</p>`;
  }

  // ---------- vent traversier aux terrains (meilleure piste), rafales comprises : METAR si vol dans les 2 h, sinon prévision le long de la route
  // max : vent traversier démontré (manuel de vol, information) ; pmax : limite personnelle (minimums de la fiche terrain) ; worst : pire cas (A.xwWorst)
  function crossWinds(b) {
    const pts = ((b.wxRoute && b.wxRoute.pts) || []).filter((p) => p.gust != null),   // rafale du point le plus proche qui en a une (un point sans prévision ne vaut pas « pas de rafale »)
      max = (b.f.T.speeds || {})['Vw 90° max'] || null, mins = A.store ? A.store.get('minima', {}) : {};
    const pmax = mins.xw !== '' && mins.xw != null && Number.isFinite(+mins.xw) ? +mins.xw : null;
    return [b.depInfo, b.arrInfo, b.altInfo].filter((t) => t && t.rw && t.rw.best.cross != null).map((t) => {
      const fcG = t.role === 'DÉPART' ? (pts[0] || {}).gust : (pts[pts.length - 1] || {}).gust, wspd = Math.hypot(t.rw.best.head || 0, t.rw.best.cross || 0);
      const gust = t.wxSrc === 'METAR' && t.m && t.m.wgst ? +t.m.wgst : fcG && fcG > wspd + 5 ? fcG : null;
      const crossG = gust && wspd ? t.rw.best.cross * gust / wspd : t.rw.best.cross;
      const w = A.xwWorst && t.wdir != null ? A.xwWorst({ wdir: t.wdir, wspd: t.wspd, wgst: gust, wvar: t.wxSrc === 'METAR' && t.m ? t.m.wvar : null }, t.rw.best.qfu) : null;
      return { t, qfu: t.rw.best.qfu, head: t.rw.best.head, cross: t.rw.best.cross, gust, crossG, worst: w && w.xw != null ? Math.max(w.xw, crossG) : crossG, max, pmax };
    });
  }
  console.assert((() => { const t = { id: 'X', role: 'ARRIVÉE', wxSrc: 'prévision', rw: { best: { qfu: 90, head: 10, cross: 10 } } };
    const r = crossWinds({ f: { T: { speeds: { 'Vw 90° max': 22 } } }, wxRoute: { pts: [{ gust: 28 }] }, depInfo: { rw: null }, arrInfo: t })[0]; const v = crossWinds({ f: { T: { speeds: {} } }, wxRoute: { pts: [{ gust: 28 }] }, depInfo: { rw: null }, arrInfo: { ...t, wdir: 135, wspd: 14.14 } })[0];
    return Math.round(r.crossG) === 20 && r.gust === 28 && r.worst === r.crossG && (!A.xwWorst || Math.round(v.worst) === 23) && v.max === null; })(), 'crossWinds rafales et pire cas');
  function crossHtml(b) {
    const xs = crossWinds(b); if (!xs.length) return '';
    const col = (x) => (x.pmax != null && x.crossG > x.pmax ? '#ff6b6b' : (x.pmax != null && x.worst > x.pmax) || (x.max && x.worst >= x.max * .8) ? '#ff9f0a' : 'inherit');
    return `<p class="meta">💨 Vent traversier : ${xs.map((x) => `<span style="color:${col(x)}">${esc(x.t.id)} piste ${x.qfu} : ${Math.round(x.cross)} kt${x.gust ? ` (${Math.round(x.crossG)} en rafale)` : ''}${Math.round(x.worst) > Math.round(x.crossG) ? `, pire cas ${Math.round(x.worst)} kt` : ''}${x.head != null ? `, ${x.head >= 0 ? 'face' : 'arrière'} ${Math.abs(Math.round(x.head))} kt` : ''}</span>`).join(' · ')}${xs[0].max ? ` — vent traversier démontré ${xs[0].max} kt (manuel de vol, pas une limite réglementaire)` : ' — vent traversier démontré non renseigné pour cet avion'}${xs[0].pmax != null ? ` · ta limite personnelle ${xs[0].pmax} kt` : ''}. Pire cas : direction ±10° (marge du site), secteur variable du METAR, rafales.</p>`;
  }

  // ---------- repères visuels par branche : villes, autoroutes, rivières, lacs, avec la minute de passage et le côté
  function landmarksOf(b) {
    const D = LANDM || { towns: [], mw: {}, rv: {}, lk: [] };
    return b.legs.map((lg) => {
      const la0 = Math.min(lg.a[0], lg.b[0]) - .1, la1 = Math.max(lg.a[0], lg.b[0]) + .1, lo0 = Math.min(lg.a[1], lg.b[1]) - .14, lo1 = Math.max(lg.a[1], lg.b[1]) + .14;
      const near = (la, lo) => la >= la0 && la <= la1 && lo >= lo0 && lo <= lo1;
      const at = (p) => { const r = routeDist(p, [lg.a, lg.b]); return r.along >= -0.5 && r.along <= lg.dist + 0.5 ? r : null; };
      const side = (p) => (((bearing(lg.a, p) - lg.tc + 540) % 360) - 180 > 0 ? 'à droite' : 'à gauche');
      const out = [];
      for (const [n, la, lo, pop] of D.towns) { if (!near(la, lo)) continue; const r = at([la, lo]); if (r && r.d <= (pop >= 20000 ? 4 : pop >= 5000 ? 2.5 : 1.2)) out.push({ k: '🏘️', n, along: r.along, d: r.d, side: r.d < .4 ? 'dessous' : side([la, lo]), w: Math.log10(pop) }); }
      const lines = (set, icon, w) => Object.entries(set).forEach(([n, pts]) => {
        const hits = pts.filter(([la, lo]) => near(la, lo)).map((p) => ({ p, r: at(p) })).filter((x) => x.r && x.r.d <= 1);
        if (!hits.length) return;
        const h = hits.sort((x, y) => x.r.d - y.r.d)[0];
        out.push({ k: icon, n: hits.length > 4 ? `${n} (longée)` : n, along: h.r.along, d: h.r.d, side: hits.length > 4 ? side(h.p) : 'croisée', w });
      });
      lines(D.mw, '🛣️', 5); lines(D.rv, '🌊', 4.6);
      for (const [n, la, lo, km2] of D.lk) { if (!near(la, lo)) continue; const r = at([la, lo]); if (r && r.d <= 3) out.push({ k: '💧', n, along: r.along, d: r.d, side: side([la, lo]), w: 4 + km2 / 50 }); }
      const top = out.sort((x, y) => y.w - x.w).slice(0, 8).sort((x, y) => x.along - y.along);
      return { lg, list: top.map((x) => ({ ...x, min: Math.max(0, Math.round(x.along / lg.gs * 60)) })) };
    });
  }
  function landmarksHtml(b) {
    const L0 = landmarksOf(b); if (!L0.some((x) => x.list.length)) return '';
    return `<details><summary><b>Repères visuels par branche</b> (minute depuis le début de la branche)</summary>
      ${L0.map((x) => `<p class="meta" style="margin:2px 0"><b>${esc(x.lg.from)}→${esc(x.lg.to)}</b> : ${x.list.map((t) => `${t.k} ${t.min}' ${esc(t.n)} <small>(${t.side}${t.side === 'croisée' || t.side === 'dessous' ? '' : `, ${t.d.toFixed(1)} NM`})</small>`).join(' · ') || 'peu de repères (campagne)'}</p>`).join('')}
      <p class="meta">Villes de plus de 1500 habitants, autoroutes, rivières principales et lacs (OpenStreetMap). À compléter avec la carte OACI (châteaux d'eau, lignes HT, voies ferrées).</p></details>`;
  }

  // ---------- repères évidents le long de la route directe -> points tournants suggérés (22) ou itinéraire « élève » (6)
  // pas : un point tous les ~step NM, à moins de dev NM de la route ; priorité aux grandes villes, lacs, croisements d'autoroutes
  function landmarkRoute(b, step = 17, dev = 3) {
    const D = LANDM || { towns: [] }, a = b.pts[0], z = b.pts[b.pts.length - 1], tot = distNm(a, z);
    if (tot < step * 1.4) return [];
    const cands = [];
    for (const [n, la, lo, pop] of D.towns) { if (pop < 3000) continue; const r = routeDist([la, lo], [a, z]); if (r.d <= dev && r.along > 5 && r.along < tot - 5) cands.push({ n, p: [la, lo], along: r.along, d: r.d, w: Math.log10(pop) - r.d * .15 }); }
    for (const [n, la, lo, km2] of D.lk || []) { const r = routeDist([la, lo], [a, z]); if (r.d <= dev + 1 && r.along > 5 && r.along < tot - 5) cands.push({ n, p: [la, lo], along: r.along, d: r.d, w: 4.5 + km2 / 40 }); }
    const out = [];
    for (let k = 1; k * step < tot - step * 0.5; k++) {
      const c = cands.filter((x) => Math.abs(x.along - k * step) <= step * 0.4 && !out.includes(x)).sort((x, y) => y.w - x.w)[0];
      if (c) out.push(c);
    }
    return out.map((c) => ({ ...c, tok: `${c.p[0].toFixed(4)}/${c.p[1].toFixed(4)}` }));
  }
  function landmarkHtml(b, sfx) {
    if (b.stage > 1 || b.legs.length > 4) return '';
    const L1 = landmarkRoute(b), L2 = landmarkRoute(b, 12, 6);
    if (!L1.length && !L2.length) return '';
    const one = (L0, id, lbl) => L0.length ? `<p class="meta">${lbl} : ${L0.map((c) => `<b>${esc(c.n)}</b> (${c.along.toFixed(0)} NM)`).join(' → ')} <button class="btn" data-wps="${esc(L0.map((c) => c.tok).join(' '))}" id="${id}${sfx}">Utiliser</button></p>` : '';
    return `<details><summary><b>Points tournants sur des repères évidents</b></summary>
      ${one(L1, 'pf-lmk1', '22 · Repères tous les ~17 NM, à moins de 3 NM de la route directe')}
      ${one(L2, 'pf-lmk2', 'Itinéraire « élève » : un repère tous les ~12 NM, quitte à s\'écarter jusqu\'à 6 NM')}
      <p class="meta">Villes de plus de 3000 habitants et grands lacs. « Utiliser » remplace les points tournants du formulaire et recalcule (points libres PT1, PT2… dans le log).</p></details>`;
  }
  // ---------- contrôle de l'estime par branche (23)
  function deadReckoning(b) {
    return landmarksOf(b).map((x) => {
      const t0 = x.lg.eto.getTime() - x.lg.min * 6e4, cps = x.list.filter((t) => t.min >= 3).reduce((l, t) => (l.length < 3 && (!l.length || t.min - l[l.length - 1].min >= 4) ? [...l, t] : l), []);   // repères espacés d'au moins 4 min
      return { lg: x.lg, t0, cps: cps.map((c, i) => ({ ...c, at: new Date(t0 + c.min * 6e4), next: cps[i + 1] })) };
    });
  }
  function drHtml(b) {
    const R = deadReckoning(b); if (!R.some((x) => x.cps.length)) return '';
    return `<details><summary><b>Contrôle de l'estime</b> (repères attendus et conduite à tenir)</summary>
      ${R.map((x) => `<p class="meta" style="margin:3px 0"><b>${esc(x.lg.from)}→${esc(x.lg.to)}</b> · Cm ${r3(x.lg.hm)}° · ${x.lg.min} min${x.cps.length ? '<br>' + x.cps.map((c) => `${utc(c.at)} (+${c.min}') : ${c.k} ${esc(c.n)} ${esc(c.side)} — si rien à +2 min : vérifier cap, conservateur et vent ; à +5 min : ${c.next ? `chercher ${esc(c.next.n)} (+${c.next.min}')` : `revenir au dernier repère sûr`} ou demander l'aide du SIV`).join('<br>') : ' — peu de repères : tenir le cap et le temps, demander l\'aide du SIV en cas de doute'}</p>`).join('')}
      <p class="meta">Heures UTC calculées au vent prévu. Garder la carte en main : ces repères complètent l'estime, ils ne la remplacent pas.</p></details>`;
  }
  // ---------- comparaison de 2 ou 3 routes (21) : directe, VFR facile, par repères
  async function compareRoutes() {
    const prog = $('#pf-prog');
    try {
      const f = readForm(), b0 = lastTrip && lastTrip[0]; if (!b0) { prog.textContent = 'Calcule d\'abord la route.'; return; }
      const L0 = landmarkRoute(b0, 12, 6), variants = [['Directe', { ...f, wps: '', avoid: 'p+rtba', stages: '', rt: false }], ['VFR facile', { ...f, wps: '', avoid: 'easy', stages: '', rt: false }]];
      if (L0.length) variants.push(['Par repères', { ...f, wps: L0.map((c) => c.tok).join(' '), avoid: 'p+rtba', stages: '', rt: false, exit: 'none', entry: 'auto' }]);
      const res = [[lastTrip.length > 1 ? 'Préparée (1re étape)' : 'Préparée', f, b0]];   // la route du formulaire (personnalisée ou non), déjà calculée
      for (const [n, fv] of variants) { prog.textContent = `Comparaison des routes : ${n}…`; const t = await buildTrip(fv); res.push([n, fv, t[0]]); }
      const row = (l, f2) => `<tr><td style="text-align:left">${l}</td>${res.map(([, , b]) => `<td>${f2(b)}</td>`).join('')}</tr>`;
      $('#pf-out').insertAdjacentHTML('afterbegin', `<h4>Comparaison des routes</h4><table class="legs"><tr><th></th>${res.map(([n]) => `<th>${esc(n)}</th>`).join('')}</tr>
        ${row('Distance', (b) => b.totDist.toFixed(0) + ' NM')}${row('Temps', (b) => hhmm(b.totMin))}${row('Carburant', (b) => b.totFuel + ' L')}
        ${row('Espaces traversés à l\'altitude prévue', (b) => (b.vprofile ? b.vprofile.conflicts.length : '?'))}${row('Zones R / D / ZRT traversées', (b) => b.zones.filter((x) => x.crossed && x.below && x.z.type !== 'P').length)}
        ${row('Relief max', (b) => (b.vprofile ? b.vprofile.maxTer + ' ft' : '?'))}${row('Plus loin d\'un terrain', (b) => Math.max(...diversions(b).map((x) => x.worst.d)).toFixed(0) + ' NM')}
        ${row('Branches sans altitude possible', (b) => (b.optAlt ? b.optAlt.plan.filter((c) => c.hard.length).length : '?'))}
        ${row('Vent moyen dans l\'axe', (b) => { const h = meanHead(b); return h == null ? '?' : h >= 0 ? `face ${h} kt` : `arrière ${-h} kt`; })}
        ${row('Météo de route (modèle)', (b) => (b.wxRoute && b.wxRoute.pts ? `<span style="color:${WXCOL[b.wxRoute.worst]}">${WXTXT[b.wxRoute.worst]}</span>` : '?'))}
        ${row('Alertes bloquantes (⛔) / autres', (b) => { const al = alertsOf(b), k = al.filter((x) => x.startsWith('⛔')).length; return `${k} / ${al.length - k}`; })}
        ${row('NOTAM en route / obstacles', (b) => `${(b.enroute || []).length} / ${(b.obst || []).length}`)}${row('SUP AIP près de la route', (b) => (b.sups || []).length)}
        <tr><td></td>${res.map(([n], i) => `<td><button class="btn" data-route="${i}">Choisir</button></td>`).join('')}</tr></table>
        <p class="meta">Même avion, même altitude, même heure. « Choisir » remplit le formulaire avec cette route et recalcule.</p>`);
      document.querySelectorAll('#pf-out [data-route]').forEach((el) => el.addEventListener('click', () => { const fv = res[+el.dataset.route][1]; $('#pf-wps').value = fv.wps; $('#pf-avoid').value = fv.avoid; if (fv.exit === 'none') $('#pf-exit').value = 'none'; run(false); }));
      prog.textContent = '';
    } catch (e) { console.error(e); prog.textContent = e.message || String(e); }
  }

  // vent moyen dans l'axe (kt, + = de face), pondéré par la distance de chaque branche ; null si une branche n'a pas de vent prévu (jamais « 0 kt » par défaut)
  function meanHead(b) {
    if (!b.legs.length || b.legs.some((l) => !l.wind) || !b.totDist) return null;
    return Math.round(b.legs.reduce((s, l) => s + l.wind.spd * Math.cos(rad(l.wind.dir - l.tc)) * l.dist, 0) / b.totDist);
  }
  console.assert(meanHead({ totDist: 30, legs: [{ wind: { dir: 270, spd: 15 }, tc: 270, dist: 20 }, { wind: { dir: 90, spd: 15 }, tc: 270, dist: 10 }] }) === 5
    && meanHead({ totDist: 10, legs: [{ wind: null, tc: 90, dist: 10 }] }) === null, 'meanHead');

  // ---------- terrains de déroutement le long de la route
  const DIVERT_NM = 15;
  function diversions(b) {
    const finesse = b.f.T.glide || 9;
    return b.legs.map((lg) => {
      const n = Math.max(2, Math.ceil(lg.dist / 2)), near = new Map(); let worst = { d: 0, at: 0 };
      for (let k = 0; k <= n; k++) {
        const p = destPt(lg.a, lg.tc, lg.dist * k / n);
        let best = null;
        for (const a of A.APTS) { const d = distNm(p, [a.la, a.lo]); if (!best || d < best.d) best = { a, d }; if (d <= 10 && (!near.has(a.icao) || near.get(a.icao).d > d)) near.set(a.icao, { a, d, along: lg.dist * k / n }); }
        if (best && best.d > worst.d) worst = { d: best.d, at: lg.dist * k / n, a: best.a };
      }
      const glide = lg.safe ? Math.max(0, (b.f.ft - lg.safe.terrain) * finesse / 6076) : null;
      return { lg, list: [...near.values()].filter((x) => x.a.icao !== lg.from && x.a.icao !== lg.to).sort((x, y) => x.along - y.along), worst, glide };
    });
  }
  // météo d'un terrain de déroutement à l'heure où l'on passe à côté (10)
  function divWx(b, t) {
    const pt = b.dayWx && b.dayWx.pts.find((x) => x.id === t.a.icao); if (!pt) return null;
    const lgStart = b.legs.slice(0, b.legs.indexOf(t.lg)).reduce((s, l) => s + l.dist, 0);
    return wxAt(pt, routePosAt(b, lgStart + t.along).at);
  }
  function diversionsHtml(b) {
    const dv = diversions(b);
    let ok = 0, all = 0;
    const tag = (x, t) => { const w = divWx(b, { ...t, lg: x.lg }); if (!w) return ''; all++; if (w.lv < 2) ok++;
      return ` <span title="${esc(WXTXT[w.lv])}${w.why.length ? ' : ' + esc(w.why.join(', ')) : ''}" style="color:${WXCOL[w.lv]}">●</span>`; };
    const html = dv.map((x) => `<p class="meta" style="margin:2px 0"><b>${esc(x.lg.from)}→${esc(x.lg.to)}</b> : ${x.list.length ? x.list.slice(0, 6).map((t) => `${esc(t.a.icao)} ${esc(t.a.name)} (${t.d.toFixed(0)} NM, à ${t.along.toFixed(0)} NM)${tag(x, t)}`).join(' · ') : 'aucun terrain à moins de 10 NM'}
        — terrain le plus éloigné : <b>${x.worst.d.toFixed(0)} NM</b>${x.glide != null ? ` (plané ≈ ${x.glide.toFixed(0)} NM depuis ${b.f.ft} ft)` : ''}</p>
        ${x.worst.d > DIVERT_NM ? `<div class="warn">${esc(x.lg.from)}→${esc(x.lg.to)} : jusqu'à ${x.worst.d.toFixed(0)} NM de tout terrain (à ${x.worst.at.toFixed(0)} NM de ${esc(x.lg.from)}) — repérer les champs utilisables sur la carte.</div>` : ''}`).join('');
    return `<h4>Terrains de déroutement le long de la route</h4>${html}
      ${all ? `<p class="meta">● météo prévue au terrain à l'heure de passage (vert favorable, orange marginal, rouge défavorable) : <b>${ok} sur ${all}</b> restent utilisables. Survole le point pour le détail.</p>` : ''}`;
  }


  // ---------- charge restante et graphique de centrage
  function loadMargins(b) {
    const mb = b.mb, T = b.f.T, d = T.fuel.density, arm0 = T.fuel.tanks[0].arm, bagArm = b.f.ac.bagArm || T.arms.bag;
    const margin = T.mtow - mb.mass, capLeft = Math.max(0, (T.fuel.tanks[0].cap || 0) - b.f.fuel);
    const ok = (dm, arm) => mb.cg == null || arm == null || mb.inEnv((mb.mom + dm * arm) / (mb.mass + dm), mb.mass + dm);
    let fuel = 0; while (fuel + 1 <= capLeft && (fuel + 1) * d <= margin && ok((fuel + 1) * d, arm0)) fuel++;
    let bag = 0; while (bag + 1 <= margin && ok(bag + 1, bagArm)) bag++;
    return { margin: Math.round(margin), fuel, bag, limitFuel: fuel < capLeft ? ((fuel + 1) * d > margin ? 'masse max' : 'centrage') : 'réservoir plein', limitBag: bag < Math.floor(margin) ? 'centrage' : 'masse max' };
  }
  function cgSvg(b) {
    const env = b.mb.env; if (!env || b.mb.cg == null) return '';
    const xs = env.map((p) => p[0]), ms = env.map((p) => p[1]).filter((m) => m > 0);
    const x0 = Math.min(...xs) - .02, x1 = Math.max(...xs) + .02, m0 = Math.min(...ms, b.landMass) - 60, m1 = b.f.T.mtow + 40, W = 320, H = 170;
    const X = (x) => 30 + (x - x0) / (x1 - x0) * (W - 40), Y = (m) => H - 20 - (Math.max(m, m0) - m0) / (m1 - m0) * (H - 30);
    const pt = (cg, m, l, c) => `<circle cx="${X(cg)}" cy="${Y(m)}" r="4" fill="${c}"/><text x="${X(cg) + 6}" y="${Y(m) + 4}" font-size="10" fill="currentColor">${l}</text>`;
    const col = (cg, m) => (b.mb.inEnv(cg, m) ? '#2ecc40' : '#ff4136');
    return `<svg viewBox="0 0 ${W} ${H}" style="width:100%;max-width:360px;display:block" role="img" aria-label="Enveloppe de centrage">
      <polygon points="${env.map(([x, m]) => `${X(x)},${Y(m)}`).join(' ')}" fill="rgba(0,150,220,.15)" stroke="#39c" />
      ${b.mb.ldgCg != null ? `<line x1="${X(b.mb.cg)}" y1="${Y(b.mb.mass)}" x2="${X(b.mb.ldgCg)}" y2="${Y(b.landMass)}" stroke="currentColor" stroke-dasharray="3 3"/>` : ''}
      ${pt(b.mb.cg, b.mb.mass, 'Déc.', col(b.mb.cg, b.mb.mass))}${b.mb.ldgCg != null ? pt(b.mb.ldgCg, b.landMass, 'Att.', col(b.mb.ldgCg, b.landMass)) : ''}
      <text x="30" y="${H - 5}" font-size="9" fill="currentColor">${x0.toFixed(2)} m</text><text x="${W - 40}" y="${H - 5}" font-size="9" fill="currentColor">${x1.toFixed(2)} m</text>
      <text x="2" y="${Y(b.f.T.mtow) + 3}" font-size="9" fill="currentColor">${b.f.T.mtow}</text></svg>`;
  }
  function loadHtml(b) {
    const L = loadMargins(b);
    return `<h4>Masse, centrage et charge restante</h4>
      <p class="meta">Marge sous la masse max : <b>${L.margin} kg</b>. On peut encore ajouter <b>${L.fuel} L</b> de carburant (limite : ${L.limitFuel}) ou <b>${L.bag} kg</b> de bagages (limite : ${L.limitBag}${b.mb.cg == null ? ', centrage non calculé' : ''} ; vérifier aussi la charge max de la soute).</p>
      ${cgSvg(b)}`;
  }

  // ---------- check-list avant départ (mémorisée sur l'appareil, imprimée dans le PDF)
  const CHECK_ITEMS = ['Documents avion : CEN / CDN, certificat d\'immatriculation, assurance, licence station, carnet de route, manuel de vol',
    'Documents pilote : licence et qualification valides, certificat médical, pièce d\'identité', 'Avion réservé, potentiel et carnet de route vérifiés',
    'Météo consultée (TEMSI, WINTEM, SIGMET, METAR / TAF, aviation.meteo.fr)', 'NOTAM, SUP AIP et AZBA consultés (SOFIA)', 'Carburant vérifié (quantité, purge) et huile',
    'Masse et centrage vérifiés', 'Terrains : VAC à jour, PPR / horaires, carburant disponible', 'Plan de vol déposé (si requis) ou prévenu quelqu\'un', 'Visite pré-vol faite'];
  const checkKey = (b) => { const b0 = (b.trip || [b])[0]; return `check.${b0.f.ac.reg}.${b0.f.dep}.${b0.depT.toISOString().slice(0, 10)}`; };
  // ---------- règles du voyage, d'après la route de toutes les étapes (rappels : la référence fait foi, à vérifier)
  const PARIS = [48.857, 2.352];
  function travelRules(trip) {
    const R = [], add = (k, txt) => R.push({ k, txt });
    const ids = [...new Set(trip.flatMap((b) => [b.f.dep, b.f.arr, b.f.alt]).filter(Boolean))];
    const border = trip.map(borderInfo).find(Boolean), water = trip.map(waterOf).filter(Boolean), night = trip.some((b) => b.night && (b.night.late || b.night.firstDark || b.night.early));
    const corse = ids.filter((id) => /^LFK/.test(id)), paris = trip.some((b) => routeSamples(b, 5).some((x) => distNm(x.p, PARIS) < 40)), mount = trip.some((b) => b.mountain);
    if (border) add('Plan de vol', `obligatoire : la route franchit une frontière (${border.andorra ? 'Andorre / Espagne' : 'Espagne'}) — SERA.4001, dépôt sur SOFIA.`);
    else if (night || corse.length || water.some((w) => w.beyond.length)) add('Plan de vol', `conseillé, peut être obligatoire : ${[night && 'vol de nuit', corse.length && 'traversée vers la Corse', water.some((w) => w.beyond.length) && 'survol maritime'].filter(Boolean).join(', ')} — vérifier l'AIP ENR 1.10.`);
    else add('Plan de vol', 'pas d\'obligation détectée sur cette route (ni frontière, ni nuit, ni mer) — prévenir quelqu\'un de l\'heure d\'arrivée prévue ; vérifier l\'AIP ENR 1.10 en cas de doute.');
    const sea = water.flatMap((w) => w.beyond);
    if (sea.length) add('Gilets', `un gilet de sauvetage porté ou accessible par occupant : ${Math.round(Math.max(...sea.map((x) => x.d)))} NM de la côte au plus loin, au-delà de la distance de plané (NCO.IDE.A.175) ; plus loin, canot et moyens de signalisation selon la distance (même règle, à vérifier).`);
    if (corse.length) add('Corse', `traversée maritime vers ${corse.join(', ')} : gilets, route la plus courte au-dessus de l'eau, altitude permettant de garder le contact radio (SIV / information de vol), plan de vol fortement conseillé (AIP ENR 1.10 et VAC).`);
    if (paris) add('Région parisienne', 'espaces très denses (CTR / TMA, zones P et R dont la zone interdite de Paris) : carte VFR région parisienne, SUP AIP et NOTAM du jour, AIP ENR 5.1 ; transpondeur exigé dans certains espaces (à vérifier).');
    if (night) add('Nuit', 'qualification de vol de nuit, réserve finale 45 min (NCO.OP.125), équipement et éclairage de l\'avion, terrains balisés et ouverts de nuit (VAC).');
    if (mount) add('Montagne', 'voir « Vol en montagne » : marges sur les crêtes, échappatoires ; vol en montagne hors pratique habituelle : formation conseillée.');
    if (trip.some((b) => b.f.arr !== trip[0].f.dep) || trip.length > 1) add('Documents à bord', 'certificat d\'immatriculation, CEN / CDN, assurance, licence de station radio, carnet de route, manuel de vol, devis de masse et centrage ; licence, certificat médical et pièce d\'identité du pilote (NCO.GEN.135).');
    return R;
  }
  if (window.FRANCE) console.assert((() => {
    const b = { f: { dep: 'LFMN', arr: 'LFKJ', alt: null, T: { glide: 9 }, ft: 5500 }, legs: [{ a: [43.66, 7.21], b: [41.92, 8.8], tc: 145, dist: 120, ft: 5500 }], night: null };
    const r = travelRules([b]), k = r.map((x) => x.k);
    return !borderInfo(b) && k.includes('Corse') && k.includes('Gilets') && /conseillé/.test(r.find((x) => x.k === 'Plan de vol').txt) && !k.includes('Région parisienne') && k.includes('Documents à bord');
  })(), 'travelRules Nice → Ajaccio');
  function rulesHtml(trip) {
    const R = travelRules(trip); if (!R.length) return '';
    return `<details open class="ad-sec"><summary><b>Règles du voyage</b> (d'après la route ; la réglementation publiée fait foi)</summary><ul class="rules">${R.map((r) => `<li><b>${esc(r.k)}</b> : ${esc(r.txt)}</li>`).join('')}</ul></details>`;
  }
  function checkHtml(b, sfx) {
    const st = store.get(checkKey(b), []);
    return `<h4>Check-list avant départ</h4><div class="checklist" id="pf-check${sfx}">${CHECK_ITEMS.map((t, i) => `<label style="display:block;margin:2px 0"><input type="checkbox" data-i="${i}" ${st[i] ? 'checked' : ''}> ${esc(t)}</label>`).join('')}</div>`;
  }

  // ---------- coût du vol et comparaison des avions du club
  const feeNum = (id) => { const f = A.feeFor ? A.feeFor(id) : null, m = f && String(f.tarif).replace(',', '.').match(/(\d+(?:\.\d+)?)/); return m ? +m[1] : 0; };
  const seatsOf = (T) => T.seats || 4;
  function tripCost(trip) {
    const f = trip[0].f, min = trip.reduce((s, b) => s + b.totMin, 0), fees = trip.reduce((s, b) => s + feeNum(b.f.arr), 0);
    const price = f.ac.price || (FLEET.find((x) => x.reg === f.ac.baseReg) || {}).price;
    const occ = 1 + (f.m2 > 0 ? 1 : 0) + (f.m3 > 0 ? 2 : 0);
    const cmp = FLEET.filter((ac) => ac.price).map((ac) => {
      const T = TYPES[ac.type], rg = regimeFor(T, f.ft, T.regimes[T.defaultRegime]);
      let tot = 0, maxNeed = 0;
      for (const b of trip) {
        const cl = climbExtra(T, f.ft, 0, rg.tas, rg.ff), m = b.legs.reduce((s, lg) => s + legMinutes(lg.dist, lg.tc, lg.wind, rg.tas), 0) + cl.min;
        tot += m; maxNeed = Math.max(maxNeed, Math.round(m * rg.ff / 60) + cl.fuel + Math.round(finalRes(f.res, isNightFlight(b.night)).min / 60 * rg.ff) + (b.altLeg ? Math.round(b.altLeg.min * rg.ff / 60) : 0));
      }
      const cap = T.fuel.tanks.reduce((s, t) => s + (t.cap || 0), 0), why = [];
      if (occ > seatsOf(T)) why.push(`${seatsOf(T)} places`);
      if (maxNeed > cap) why.push(`autonomie (${maxNeed} L requis, ${cap} L)`);
      const mass = (ac.empty || 0) + f.m1 + f.m2 + f.m3 + f.m4 + Math.min(cap, maxNeed) * T.fuel.density;
      if (mass > T.mtow) why.push(`masse ${Math.round(mass)} kg > ${T.mtow} kg`);
      return { ac, T, min: Math.round(tot), cost: Math.round(tot / 60 * ac.price + fees), why };
    }).sort((x, y) => (x.why.length - y.why.length) || x.cost - y.cost);
    return { min, fees, price, cost: price ? Math.round(min / 60 * price + fees) : null, occ, cmp };
  }
  function costHtml(trip) {
    const c = tripCost(trip), n = Math.max(1, trip[0].f.share || 1), best = c.cmp.find((x) => !x.why.length);
    return `<h4>Coût du vol</h4>
      <p class="meta">${esc(trip[0].f.ac.reg)} : ${hhmm(c.min)} de vol${c.price ? ` × ${c.price} €/h` : ' (tarif horaire non renseigné)'}${c.fees ? ` + ${c.fees} € de taxes d'atterrissage` : ''} = <b>${c.cost != null ? c.cost + ' €' : '?'}</b>${c.cost != null && n > 1 ? `, soit <b>${Math.round(c.cost / n)} € par personne</b> (${n})` : ''}. Temps de vol estimé (hors roulage), taxes connues seulement.</p>
      ${best ? `<div class="okk">💶 Avion le moins cher pour ce vol : <b>${esc(best.ac.reg)}</b> (${esc(best.T.label)}) — ${hhmm(best.min)}, ${best.cost} €${c.cost != null && best.ac.reg !== trip[0].f.ac.baseReg ? `, soit ${c.cost - best.cost} € de moins` : ''}.</div>` : ''}
      <table class="legs"><tr><th>Avion</th><th>Temps</th><th>Coût</th><th>Possible ?</th></tr>
      ${c.cmp.map((x) => `<tr><td>${esc(x.ac.reg)} ${esc(x.T.label)}</td><td>${hhmm(x.min)}</td><td>${x.cost} €</td><td>${x.why.length ? '❌ ' + esc(x.why.join(', ')) : '✅'}</td></tr>`).join('')}</table>
      <p class="meta">Comparaison au régime le plus proche de ${trip[0].f.ft} ft, avec le vent prévu ; centrage et carburant disponible aux escales non vérifiés pour les autres avions.</p>
      ${costDetailHtml(trip)}`;
  }
  // coût détaillé par étape (8) : heures de vol, taxes relevées, carburant acheté aux escales, partage ; export pour le club
  function costRows(trip) {
    const f = trip[0].f, c = tripCost(trip), lp = +(f.fuelPrice || 0);
    return trip.map((b) => { const fee = A.feeFor ? A.feeFor(b.f.arr) : null, fn = feeNum(b.f.arr), fl = b.refuelL || 0;
      return { b, min: b.totMin, fly: c.price ? Math.round(b.totMin / 60 * c.price) : null, fee: fn, feeTxt: fee ? fee.tarif : 'non renseignée', fuelL: fl, fuelEur: lp && fl ? Math.round(fl * lp) : null }; });
  }
  function costDetailHtml(trip) {
    const R = costRows(trip), n = Math.max(1, trip[0].f.share || 1), tot = R.reduce((s, r) => s + (r.fly || 0) + r.fee + (r.fuelEur || 0), 0);
    return `<details><summary><b>Coût détaillé par étape</b> — total ${tot} €${n > 1 ? `, ${Math.round(tot / n)} € par personne (${n})` : ''}</summary>
      <table class="legs"><tr><th>Étape</th><th>Temps</th><th>Heures de vol</th><th>Taxe à l'arrivée</th><th>Carburant pris</th></tr>
      ${R.map((r) => `<tr><td>${esc(r.b.f.dep)}→${esc(r.b.f.arr)}</td><td>${hhmm(r.min)}</td><td>${r.fly != null ? r.fly + ' €' : '?'}</td><td>${r.fee ? r.fee + ' €' : esc(r.feeTxt)}</td><td>${r.fuelL ? `${r.fuelL} L${r.fuelEur != null ? ` · ${r.fuelEur} €` : ''}` : '–'}</td></tr>`).join('')}</table>
      <p class="meta">Carburant acheté aux escales : avancé par le pilote, remboursement selon les règles du club (tarif horaire « carburant compris »). Prix au litre : champ « Prix du carburant aux escales ». Taxes : tableau du club ou relevé sur le site, sinon à demander au terrain.
        <button class="btn" id="pf-cost-csv">Export pour le club (CSV)</button></p></details>`;
  }
  function costCsv(trip) {
    const f = trip[0].f, rows = [['Date', 'Avion', 'Pilote', 'Étape', 'Départ UTC', 'Arrivée UTC', 'Temps (min)', 'Heures de vol (€)', "Taxe d'atterrissage (€)", 'Carburant pris (L)', 'Carburant (€)']];
    costRows(trip).forEach((r) => rows.push([r.b.depT.toISOString().slice(0, 10), f.ac.reg, f.pil || '', `${r.b.f.dep}-${r.b.f.arr}`, utc(r.b.depT), utc(r.b.eta), r.min, r.fly ?? '', r.fee || '', r.fuelL || '', r.fuelEur ?? '']));
    return rows.map((r) => r.map((x) => `"${String(x).replace(/"/g, '""')}"`).join(';')).join('\r\n');
  }

  // ---------- fiche radio par étape (messages types, à adapter)
  const rwyNum = (qfu) => String(Math.round(qfu / 10) % 36 || 36).padStart(2, '0');   // QFU 128° -> piste 13
  const cityOf = (id) => ((A.aptByIcao[id] || {}).name || id).split(/ (?:Pyrénées|Pays|Île|Ile|Atlantique|Bretagne|Val|Le Sequestre|Dordogne|Brie|Seyresse)\b|[-–(]/)[0].trim();
  // points d'appel pour la clairance : 5 NM avant l'entrée dans un espace C / D / CTR traversé à l'altitude prévue
  function callPoints(b) {
    const v = b.vprofile; if (!v) return [];
    const pad = v.total / Math.max(1, v.profile.length - 1) / 2, seen = new Set();
    return v.conflicts.filter((sg) => /\((?:C|D)\)|CTR/.test(sg.name)).sort((x, y) => x.from - y.from).filter((sg) => { const k = sg.freq || sg.name; if (seen.has(k)) return false; seen.add(k); return true; })
      .map((sg) => { const entry = Math.max(0, sg.from - pad); return { sg, entry, nm: Math.max(0, entry - 5), at: routePosAt(b, Math.max(0, entry - 5)).at }; });
  }
  function radioCard(b) {
    const f = b.f, reg = f.ac.reg, typ = f.T.label.replace(/^Robin /, '').split(/[ /]/)[0], pob = pobOf(f);
    const svc = (id) => { const l = ((vacAt(id) || {}).freqs || []).join(' | '), fr = (re) => { const m = l.match(re); return m ? m[1] : ''; };
      return { twr: fr(/TWR[^|]*?(\d{3}\.\d{2,3})/), gnd: fr(/(?:GND|SOL)[^|]*?(\d{3}\.\d{2,3})/), afis: fr(/AFIS[^|]*?(\d{3}\.\d{2,3})/), aa: fr(/A\/A[^|]*?(\d{3}\.\d{2,3})/) || '123.500', atis: /ATIS/.test(l) }; };
    const d = svc(f.dep), a = svc(f.arr), cd = cityOf(f.dep), ca = cityOf(f.arr), l0 = b.legs[0], lN = b.legs[b.legs.length - 1];
    const rows = [], add = (nm, phase, fq, msg) => rows.push({ nm, r: [`${phase} · ${utc(routePosAt(b, Math.min(nm, b.totDist)).at)}`, fq, msg] });
    if (d.gnd || d.twr) add(0, 'Mise en route / roulage', `${d.gnd || d.twr}`, `${cd} ${d.gnd ? 'Sol' : 'Tour'}, ${reg}, ${typ}, ${pob} POB, au parking${d.atis ? ", avec l'information" : ''}, VFR à destination de ${ca}, demandons le roulage.`);
    else add(0, 'Roulage', d.afis || d.aa, `${cd} ${d.afis ? 'Info' : 'auto-information'}, ${reg}, ${typ}, roule vers le point d'arrêt piste ${b.depInfo.rw ? rwyNum(b.depInfo.rw.best.qfu) : '..'}${d.afis ? ', pour un vol VFR à destination de ' + ca : ''}.`);
    if (d.twr) add(0.5, 'Sortie', d.twr, `${cd} Tour, ${reg}, ${/^[A-Z]{1,3}-[A-Z]+/.test(l0.to) ? `au point ${l0.to}` : 'quittons la zone'}, ${f.ft} ft, quittons la fréquence.`);
    const seen = new Set(), smp = routeSamples(b, 2);
    let acc = 0;
    b.legs.forEach((lg) => { lg.airspaces.filter((s) => s.call && s.freq && /TMA|CTR|CTA|SIV|RMZ|TMZ/.test(s.kind || '')).forEach((s) => {
      if (seen.has(s.call)) return; seen.add(s.call);
      const ent = (smp.find((x) => x.lg === lg && s.poly && inPoly(x.p, s.poly)) || { along: acc }).along;   // entrée dans l'espace ; appel 5 NM avant (SIV : à l'entrée)
      add(Math.max(lg.from === f.dep ? 1 : 0, ent - (/SIV/.test(s.kind) ? 0 : 5)), `En route (${s.name})`, String(s.freq).split(' / ')[0], `${s.call}, ${reg}, ${typ}, VFR de ${cd} à ${ca}, ${lg.from === f.dep ? 'au départ de ' + cd : 'à proximité de ' + lg.from}, ${f.ft} ft, transpondeur 7000, ${/SIV|INFO/i.test(s.call + s.kind) ? "demandons l'information de vol" : 'demandons le transit'}.`);
    }); acc += lg.dist; });
    callPoints(b).forEach((c) => add(c.nm, `Clairance ${c.sg.name} (vers ${c.nm.toFixed(0)} NM)`, String(c.sg.freq || 'voir carte').split(' / ')[0],
      `${reg}, ${typ}, ${pob} POB, VFR de ${cd} à ${ca}, à 5 NM de la limite de ${c.sg.name.replace(/ \(.\)$/, '')}, ${f.ft} ft, demandons le transit (entrée vers ${c.entry.toFixed(0)} NM).`));
    const ap = arrivalPlan(b), qfu = b.arrInfo.rw ? rwyNum(b.arrInfo.rw.best.qfu) : '..', main = /droite/.test(ap.side) ? ' main droite' : /gauche/.test(ap.side) ? ' main gauche' : '';
    if (a.twr) add(b.totDist - 5, 'Arrivée', a.twr, `${ca} Tour, ${reg}, ${typ}, ${/^[A-Z]{1,3}-[A-Z]+/.test(lN.from) ? `au point ${lN.from}` : `à 5 NM de ${ca}`}, ${f.ft} ft${a.atis ? ", avec l'information" : ''}, pour intégration.`);
    else {
      const who = `${ca} ${a.afis ? 'Info' : ''}`.trim();
      add(b.totDist - 5, 'Arrivée', a.afis || a.aa, `${who}${a.afis ? '' : ' (auto-information)'}, ${reg}, ${typ}, à 5 NM du terrain, ${ap.tdpFt} ft, pour intégration piste ${qfu}.`);
      add(b.totDist, 'Vent arrière', a.afis || a.aa, `${who}, ${reg}, vent arrière${main} piste ${qfu}, ${ap.tdpFt} ft${main ? '' : ' (côté du tour de piste : voir la VAC)'}.`);
      add(b.totDist, 'Finale', a.afis || a.aa, `${who}, ${reg}, en finale piste ${qfu} pour un complet.`);
    }
    return rows.sort((x, y) => x.nm - y.nm).map((x) => x.r);   // tri stable : à NM égal, l'ordre d'ajout reste
  }
  const radioHtml = (b) => `<details><summary><b>Fiche radio de l'étape</b> (messages types, à adapter aux consignes de la VAC)</summary>
      <table class="legs"><tr><th>Phase</th><th>Fréq.</th><th>Message</th></tr>${radioCard(b).map((r) => `<tr><td>${esc(r[0])}</td><td>${esc(r[1])}</td><td style="text-align:left">${esc(r[2])}</td></tr>`).join('')}</table><p class="meta">S'entraîner à ces messages : <a href="https://cyprien64.github.io/phraseo/" target="_blank" rel="noopener">site de phraséologie</a>.</p></details>`;

  // ---------- meilleur créneau de départ (même nav, départ de 7 h à 17 h locales)
  // créneaux de départ 7 h - 17 h locales, pour le jour du vol et les jours suivants (une requête ; AZBA connue pour le jour du vol seulement)
  async function departureSlots(trip) {
    const b0 = trip[0], bN = trip[trip.length - 1];
    const horizon = (b0.depT - Date.now()) / 864e5, nd = Math.max(1, Math.min(7, Math.floor(15 - horizon)));
    const day = b0.depT.toISOString().slice(0, 10), last = new Date(b0.depT.getTime() + nd * 864e5).toISOString().slice(0, 10);
    // séries horaires aux terrains de départ / arrivée de chaque étape : Open-Meteo, sinon prévision publiée des terrains (3 jours)
    const ids = [...new Set(trip.flatMap((b) => [b.f.dep, b.f.arr]))].filter((id) => A.aptByIcao[id]), aps = ids.map((id) => A.aptByIcao[id]);
    let H;
    try {
      let d = await omFetch(`https://api.open-meteo.com/v1/forecast?latitude=${aps.map((x) => (+x.la).toFixed(3)).join(',')}&longitude=${aps.map((x) => (+x.lo).toFixed(3)).join(',')}`
        + `&hourly=temperature_2m,dew_point_2m,wind_speed_10m,wind_direction_10m,wind_gusts_10m,visibility,precipitation&wind_speed_unit=kn&timezone=UTC&start_date=${day}&end_date=${last}`);
      if (!Array.isArray(d)) d = [d];
      H = Object.fromEntries(ids.map((id, i) => [id, d[i].hourly]));
    } catch (e) {
      H = Object.fromEntries(ids.map((id) => [id, adwxHourly(ADWX, id)]));
      if (!ids.every((id) => H[id])) throw e;
      H._fallback = true;
    }
    const week = slotWeek(b0, bN, H, nd, trip, true);
    if (!week.length) return null;
    const d0 = week.find((w) => w.day.toDateString() === b0.depT.toDateString()) || { slots: [], best: null };   // jour du vol
    const stages = trip.length > 1 ? trip.map((b) => ({ b, week: slotWeek(b, b, H, nd, [b], false) })) : null;
    return { slots: d0.slots, best: d0.best, week, bestDay: week.slice().sort((x, y) => x.best.score - y.best.score)[0], stages, fallback: !!H._fallback };
  }
  // créneaux 7 h - 17 h locales sur nd jours pour un trajet b0 (départ) -> bN (arrivée) ; AZBA comptée seulement le jour prévu
  function slotWeek(b0, bN, H, nd, trip, azba) {
    const dur = bN.eta - b0.depT, dep = A.aptByIcao[b0.f.dep], arr = A.aptByIcao[bN.f.arr];
    const at = (id, t) => { const h = H[id], k = h ? h.time.indexOf(roundHour(t)) : -1; return k < 0 ? null : { t: h.temperature_2m[k], td: h.dew_point_2m[k], ws: h.wind_speed_10m[k], wd: h.wind_direction_10m[k], g: h.wind_gusts_10m[k], vis: h.visibility[k], rr: h.precipitation[k] }; };
    const mx = A.store ? A.store.get('minima', {}).xw : null, vw = (mx !== '' && mx != null && +mx >= 0 ? +mx : null) ?? ((b0.f.T.speeds || {})['Vw 90° max'] || 20), dayStart = Date.UTC(b0.depT.getUTCFullYear(), b0.depT.getUTCMonth(), b0.depT.getUTCDate());
    const cross = (x, id) => { const rw = runwayFor(vacAt(id), x.wd, x.ws); return rw ? Math.round(rw.best.cross) : null; };
    const week = [];
    for (let off = 0; off < nd; off++) {
      const loc = new Date(b0.depT.getTime() + off * 864e5), slots = [];
      for (let h = 7; h <= 17; h++) {
        loc.setHours(h, 0, 0, 0); const t0 = new Date(loc), t1 = new Date(t0.getTime() + dur);
        const p = at(b0.f.dep, t0), q = at(bN.f.arr, t1); if (!p || !q) continue;
        const why = [];
        for (const [x, id, lbl] of [[p, b0.f.dep, 'au départ'], [q, bN.f.arr, 'à l\'arrivée']]) {
          const c = cross(x, id), base = Math.round((x.t - x.td) * 400 / 100) * 100;
          if (c != null && c > vw) why.push(`travers ${c} kt ${lbl}`);
          if (x.g > 25) why.push(`rafales ${Math.round(x.g)} kt ${lbl}`);
          if (x.vis != null && x.vis < 5000) why.push(`visi ${Math.round(x.vis / 100) / 10} km ${lbl}`);
          if (base < 1500) why.push(`base ~${base} ft ${lbl}`);
          if (x.rr >= 1) why.push(`pluie ${x.rr} mm ${lbl}`);
        }
        const sd = sunTimes(t0, +dep.la, +dep.lo), sa = sunTimes(t1, +arr.la, +arr.lo);   // nuit aéronautique : coucher + 30 min, lever - 30 min
        if (sd && t0 < sd.rise.getTime() - 18e5) why.push('avant le jour aéronautique');
        if (sa && t1 > sa.set.getTime() + 18e5) why.push('arrivée de nuit');
        if (azba && !off && trip.some((b) => b.rtba.some((r) => r.crossed && r.below && r.slots.some((s) => slotOverlap(s, dayStart, t0.getTime(), t1.getTime()))))) why.push('AZBA active sur la route');
        const oh = outsideHours(vacAt(bN.f.arr), t1); if (oh && (oh.closed || !oh.ppr)) why.push(`${bN.f.arr} ${oh.closed ? 'fermé' : 'hors horaires'} (${oh.day || 'horaires'})`);
        slots.push({ t0, h, p, q, why, score: why.length * 100 + Math.max(p.ws, q.ws) });
      }
      if (slots.length) week.push({ day: new Date(loc), slots, best: slots.slice().sort((x, y) => x.score - y.score)[0] });
    }
    return week;
  }
  // climatologie (vol au-delà des prévisions) : jours « VFR possible » à ± 7 jours de la date, sur 10 ans, au départ, au milieu et à l'arrivée
  // code météo journalier = phénomène le plus fort de la journée : estimation prudente
  const climDay = (code, rr, g) => (code <= 3 && rr < 1 && g < 25 ? 0 : (code <= 3 || [45, 48, 51, 53, 61, 80].includes(code)) && rr < 5 && g < 35 ? 1 : 2);
  console.assert(climDay(2, 0, 15) === 0 && climDay(61, 2, 20) === 1 && climDay(95, 0, 20) === 2 && climDay(1, 0, 40) === 2, 'climDay');
  async function climatology(trip) {
    const b0 = trip[0], bN = trip[trip.length - 1], dep = A.aptByIcao[b0.f.dep], arr = A.aptByIcao[bN.f.arr], y = b0.depT.getUTCFullYear();
    const pts = [[+dep.la, +dep.lo], [(+dep.la + +arr.la) / 2, (+dep.lo + +arr.lo) / 2], [+arr.la, +arr.lo]];
    let d = await omFetch(`https://archive-api.open-meteo.com/v1/archive?latitude=${pts.map((p) => p[0].toFixed(2)).join(',')}&longitude=${pts.map((p) => p[1].toFixed(2)).join(',')}`
      + `&start_date=${y - 10}-01-01&end_date=${y - 1}-12-31&daily=weather_code,precipitation_sum,wind_gusts_10m_max&wind_speed_unit=kn&timezone=UTC`);
    if (!Array.isArray(d)) d = [d];
    const doy = (t) => Math.floor((t - Date.UTC(new Date(t).getUTCFullYear(), 0, 1)) / 864e5), target = doy(b0.depT.getTime()), n = [0, 0, 0];
    d[0].daily.time.forEach((t, k) => {
      const dd = Math.abs(doy(Date.parse(t)) - target); if (Math.min(dd, 365 - dd) > 7) return;
      n[Math.max(...d.map((x) => climDay(x.daily.weather_code[k] ?? 99, x.daily.precipitation_sum[k] ?? 0, x.daily.wind_gusts_10m_max[k] ?? 0)))]++;
    });
    const tot = n[0] + n[1] + n[2]; if (!tot) return null;
    return { ok: Math.round(n[0] / tot * 100), marg: Math.round(n[1] / tot * 100), bad: Math.round(n[2] / tot * 100), days: tot, years: `${y - 10}-${y - 1}` };
  }
  const climHtml = (trip) => { const c = trip[0].clim; return c ? `<p class="meta">📊 Climatologie (vol au-delà des prévisions) : à cette période (± 7 jours, ${c.years}), <b>${c.ok} %</b> des jours VFR possibles sur la route, ${c.marg} % marginaux, ${c.bad} % défavorables (pluie, orages, brouillard, vent fort ; ${c.days} jours, départ / milieu / arrivée). Archives Open-Meteo, indicatif.</p>` : ''; };
  function slotsHtml(trip) {
    const s = trip[0].slots; if (!s || !s.slots.length) return '';
    const hl = (x) => `${String(x.h).padStart(2, '0')} h`;
    return `<h4>Meilleur créneau de départ (${trip[0].depT.toLocaleDateString('fr-FR')})</h4>
      <div class="${s.best.why.length ? 'warn' : 'okk'}">🕐 Meilleur départ <b>${hl(s.best)}</b> (heure locale) : ${s.best.why.length ? esc(s.best.why.join(', ')) : `vent ${Math.round(s.best.p.ws)} kt au départ, ${Math.round(s.best.q.ws)} kt à l'arrivée, sans contrainte détectée`}.</div>
      <table class="legs trip"><tr><th>Départ</th><th>Vent dép.</th><th>Vent arr.</th><th>Base est.</th><th>Visi</th><th>Contraintes</th></tr>
      ${s.slots.map((x) => `<tr${x === s.best ? ' style="font-weight:bold"' : ''}><td>${hl(x)}</td><td>${r3(x.p.wd)}/${Math.round(x.p.ws)}${x.p.g > x.p.ws + 5 ? 'G' + Math.round(x.p.g) : ''}</td><td>${r3(x.q.wd)}/${Math.round(x.q.ws)}</td>
        <td>${Math.round(Math.min(x.p.t - x.p.td, x.q.t - x.q.td) * 4) * 100} ft</td><td>${Math.round(Math.min(x.p.vis, x.q.vis) / 1000)} km</td><td style="text-align:left">${x.why.length ? esc(x.why.join(', ')) : '✅'}</td></tr>`).join('')}</table>
      ${s.week.length > 1 ? `<h4>Meilleur jour (${s.week.length} jours)</h4><table class="legs trip"><tr><th>Jour</th><th>Meilleur départ</th><th>Contraintes</th></tr>
        ${s.week.map((w) => `<tr${w === s.bestDay ? ' style="font-weight:bold"' : ''}><td>${w.day.toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' })}${w === s.bestDay ? ' ⭐' : ''}</td><td>${hl(w.best)}</td><td style="text-align:left">${w.best.why.length ? esc(w.best.why.join(', ')) : '✅'}</td></tr>`).join('')}</table>
        <p class="meta">AZBA : publiée la veille, comptée pour le jour du vol seulement.</p>` : ''}
      ${stagesWeekHtml(s)}
      <p class="meta">Prévision ${s.fallback ? 'publiée des terrains (secours : Open-Meteo indisponible, 3 jours au plus)' : 'Open-Meteo'} au départ et à l'arrivée (base estimée par l'écart température / point de rosée). Indicatif : confirmer avec TAF, TEMSI et AZBA du jour.</p>`;
  }
  // ---------- plan B à chaque escale : où dormir, terrains voisins ouverts avec carburant à l'heure prévue, prochain jour favorable pour repartir
  function planB(trip) {
    const st = (trip[0].slots || {}).stages;
    return trip.map((b, k) => {
      const id = b.f.arr, ap = A.aptByIcao[id], e = (A.escaleOf && A.escaleOf(id)) || {}, pr = e.pratique || {};
      const sleep = [pr.hotels, pr.situation || pr.ville].filter(Boolean).join(' · ');
      const near = !ap ? [] : A.APTS.filter((a) => a.icao !== id && /^LF/.test(a.icao)).map((a) => ({ a, d: distNm([+ap.la, +ap.lo], [+a.la, +a.lo]) })).filter((x) => x.d <= 30)
        .map((x) => { const es = (A.escaleOf && A.escaleOf(x.a.icao)) || {}, v = vacAt(x.a.icao), when = new Date(b.eta.getTime() + x.d / b.f.tas * 36e5), oh = outsideHours(v, when), fa = fuelAt(v, when);
          return { ...x, fuel: !es.none && (es.fuel || []).length ? es.fuel : null, open: !oh || (oh.ppr && !oh.closed), fa }; })
        .filter((x) => x.fuel && x.open && (!x.fa || x.fa.open !== false)).sort((x, y) => x.d - y.d).slice(0, 3);
      let next = null;
      if (st && st[k + 1]) {
        const plan = trip[k + 1].depT.toDateString(), w = st[k + 1].week, i0 = w.findIndex((x) => x.day.toDateString() === plan);
        const ok = w.slice(Math.max(0, i0)).find((x) => !x.best.why.length);
        const d0 = (d) => new Date(d.toDateString()).getTime();   // minuit local : écart en jours entiers
        next = { leg: `${trip[k + 1].f.dep} → ${trip[k + 1].f.arr}`, ok, wait: ok ? Math.round((d0(ok.day) - d0(trip[k + 1].depT)) / 864e5) : null, days: w.length - Math.max(0, i0) };
      }
      return { b, id, sleep, near, next };
    });
  }
  function planBHtml(trip) {
    const P = planB(trip); if (!P.length) return '';
    const day = (d) => d.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
    return `<details class="ad-sec"><summary><b>Plan B aux escales</b> (si la météo se dégrade)</summary>${P.map((x) => `<p class="meta" style="margin:4px 0"><b>${esc(x.id)}</b> ${esc((A.aptByIcao[x.id] || {}).name || '')}<br>
      Dormir : ${esc(x.sleep || 'pas d\'information relevée (voir « Vie pratique » sur la fiche du terrain)')}<br>
      Terrains à 30 NM ouverts avec carburant à l'heure prévue : ${x.near.length ? x.near.map((n) => `${esc(n.a.icao)} ${esc(n.a.name)} (${n.d.toFixed(0)} NM, ${esc(n.fuel.join('/'))}${n.fa && n.fa.open === true ? ', pompe ouverte' : ''})`).join(' · ') : 'aucun trouvé (horaires ou carburant inconnus : appeler)'}
      ${x.next ? `<br>Repartir (${esc(x.next.leg)}) : ${x.next.ok ? (x.next.wait > 0 ? `prochain jour sans contrainte : <b>${day(x.next.ok.day)}</b> (${x.next.wait} jour${x.next.wait > 1 ? 's' : ''} d'attente), départ vers ${String(x.next.ok.best.h).padStart(2, '0')} h` : `le jour prévu convient (départ vers ${String(x.next.ok.best.h).padStart(2, '0')} h)`) : `aucun jour sans contrainte sur les ${x.next.days} jours de prévision`}` : ''}</p>`).join('')}
      <p class="meta">Carburant et horaires relevés automatiquement dans les VAC : appeler le terrain pour confirmer.</p></details>`;
  }
  // voyage : chaque étape, chaque jour -> meilleure heure de départ (vert : rien de signalé, orange : 1 contrainte, rouge : plus)
  function stagesWeekHtml(s) {
    if (!s.stages || !s.stages.length) return '';
    const days = [...new Map(s.stages.flatMap((x) => x.week.map((w) => [w.day.toDateString(), w.day]))).values()].sort((x, y) => x - y);
    const col = (n) => (n === 0 ? '#2ecc40' : n === 1 ? '#ff9f0a' : '#ff3b30');
    return `<h4>Voyage jour par jour</h4><div style="overflow-x:auto"><table class="legs trip"><tr><th>Étape</th>${days.map((d) => `<th>${d.toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric' })}</th>`).join('')}</tr>
      ${s.stages.map(({ b, week }) => `<tr><td style="text-align:left;white-space:nowrap">${esc(b.f.dep)} → ${esc(b.f.arr)}</td>${days.map((d) => { const w = week.find((x) => x.day.toDateString() === d.toDateString());
        return w ? `<td title="${esc(w.best.why.join(', ') || 'rien de signalé')}" style="background:${col(w.best.why.length)};color:#000">${String(w.best.h).padStart(2, '0')} h</td>` : '<td>—</td>'; }).join('')}</tr>`).join('')}</table></div>
      <p class="meta">Meilleure heure de départ (locale) de chaque étape pour chaque jour, étudiée seule ; survole une case pour les contraintes (vent de travers, rafales, visibilité, base, pluie, nuit, terrain fermé).</p>`;
  }

  // ================================================================== météo de la journée (une requête Open-Meteo : départ, route, arrivée, déroutements)
  // TAF / METAR en phrases (34)
  const WXW = { RA: 'pluie', DZ: 'bruine', SN: 'neige', SG: 'neige en grains', GR: 'grêle', GS: 'grésil', PL: 'granules de glace', FG: 'brouillard', BR: 'brume', HZ: 'brume sèche', FU: 'fumée', SQ: 'grains', FC: 'trombe', UP: 'précipitations' };
  function tokWords(toks) {
    const out = [];
    for (const x of toks) {
      let m;
      if ((m = /^(\d{3}|VRB)(\d{2,3})(?:G(\d{2,3}))?KT$/.exec(x))) out.push(+m[2] === 0 ? 'vent calme' : `vent ${m[1] === 'VRB' ? 'variable' : m[1] + '°'} ${+m[2]} kt${m[3] ? ` (rafales ${+m[3]})` : ''}`);
      else if (x === 'CAVOK') out.push('CAVOK (visibilité > 10 km, pas de nuage bas)');
      else if (/^\d{4}$/.test(x)) out.push(+x >= 9999 ? 'visibilité > 10 km' : +x >= 5000 ? `visibilité ${+x / 1000} km` : `visibilité ${+x} m`);
      else if ((m = /^(FEW|SCT|BKN|OVC)(\d{3})(CB|TCU)?$/.exec(x))) out.push(`${{ FEW: 'quelques nuages', SCT: 'nuages épars', BKN: 'nuageux', OVC: 'couvert' }[m[1]]} à ${+m[2] * 100} ft${m[3] === 'CB' ? ' avec cumulonimbus' : m[3] ? ' avec cumulus bourgeonnants' : ''}`);
      else if ((m = /^VV(\d{3})$/.exec(x))) out.push(`ciel invisible, visibilité verticale ${+m[1] * 100} ft`);
      else if (x === 'NSC' || x === 'NCD') out.push('pas de nuage significatif');
      else if (x === 'NSW') out.push('fin du temps significatif');
      else if ((m = /^(M?\d\d)\/(M?\d\d)$/.exec(x))) out.push(`température ${m[1].replace('M', '-')} °C, rosée ${m[2].replace('M', '-')} °C`);
      else if ((m = /^Q(\d{4})$/.exec(x))) out.push(`QNH ${m[1]}`);
      else if ((m = /^([+-]|VC)?(MI|BC|PR|DR|BL|SH|TS|FZ)?((?:RA|DZ|SN|SG|GR|GS|PL|FG|BR|HZ|FU|SQ|FC|UP)+)?$/.exec(x)) && (m[2] || m[3])) {
        const ph = (m[3] || '').match(/../g) || [], base = ph.map((c) => WXW[c]).join(' et ');
        const desc = m[2] === 'TS' ? `orage${base ? ' avec ' + base : ''}` : m[2] === 'SH' ? `averses${base ? ' de ' + base : ''}` : m[2] === 'FZ' ? `${base} verglaçant${/pluie|bruine/.test(base) ? 'e' : ''}` : m[2] === 'BC' ? `bancs de ${base}` : m[2] === 'MI' ? `${base} mince` : base;
        const pl = m[2] === 'SH' || m[2] === 'BC';   // « averses », « bancs » : pluriel
        out.push(`${m[1] === '-' ? (pl ? 'faibles ' : 'faible ') : m[1] === '+' ? (pl ? 'fortes ' : 'fort(e) ') : ''}${desc}${m[1] === 'VC' ? ' au voisinage' : ''}`);
      }
    }
    return out.join(', ');
  }
  console.assert(tokWords(['27010G20KT', '4000', '-SHRA', 'BKN015CB']) === 'vent 270° 10 kt (rafales 20), visibilité 4000 m, faibles averses de pluie, nuageux à 1500 ft avec cumulonimbus', 'tokWords');
  const hLoc = (ms, withDay) => new Date(ms).toLocaleString('fr-FR', { timeZone: 'Europe/Paris', hour: '2-digit', ...(withDay ? { weekday: 'short' } : {}) }).replace(':00', '').replace(/(\d\d)$/, '$1 h');
  function tafWords(taf) {
    const G = tafGroups(taf); if (!G) return [];
    const d0 = new Date(G[0].from).getDate(), lh = (t) => hLoc(t, new Date(t).getDate() !== d0);
    return G.filter((g) => g.toks.length).map((g) => {
      const w = tokWords(g.toks) || 'sans changement notable';
      if (g.kind === 'TAF') return `De ${lh(g.from)} à ${lh(g.to)} : ${w}.`;
      if (g.kind === 'FM') return `À partir de ${lh(g.from)} : ${w}.`;
      if (g.kind === 'BECMG') return `Entre ${lh(g.from)} et ${lh(g.from + 2 * 3600e3)}, devenant : ${w}.`;
      const p = /PROB(\d\d)/.exec(g.kind);
      return `${p ? `Risque ${p[1]} %` : 'Temporairement'} entre ${lh(g.from)} et ${lh(g.to)} : ${w}.`;
    });
  }
  // METAR : observation seule (la tendance TEMPO / BECMG et les remarques sont coupées)
  const metarWords = (m) => (m && m.rawOb ? tokWords(m.rawOb.replace(/^(METAR|SPECI)\s+/, '').split(/\s+(?:TEMPO|BECMG|NOSIG|RMK)\b/)[0].split(/\s+/).slice(2).filter((x) => !/^(AUTO|COR)$/.test(x))) : '');
  function tafHtml(b) {
    const ids = [...new Set([b.f.dep, b.f.arr, b.f.alt].filter(Boolean))];
    const rows = ids.map((id) => { const m = A.metars[id], t = A.tafs[id], tw = tafWords(t);
      return (m || tw.length) ? `<p class="meta" style="margin:3px 0"><b>${esc(id)}</b>${m ? ` — observé à ${hLoc(m.obsTime * 1000)} : ${esc(metarWords(m))}.` : ''}${tw.length ? `<br>${tw.map(esc).join('<br>')}` : ' — pas de TAF.'}</p>` : ''; }).join('');
    return rows ? `<details><summary><b>METAR et TAF en clair</b> (heures locales)</summary>${rows}<p class="meta">Traduction automatique : en cas de doute, le texte brut fait foi.</p></details>` : '';
  }

  // prévision horaire du jour aux terrains, le long de la route et aux déroutements
  async function dayWx(trip) {
    const b0 = trip[0], pts = [];
    const add = (id, lbl, p, kind) => { if (p && !pts.some((x) => x.id === id)) pts.push({ id, lbl, p, kind }); };
    const ap = (id) => { const a = A.aptByIcao[id]; return a ? [+a.la, +a.lo] : null; };
    add(b0.f.dep, b0.f.dep, ap(b0.f.dep), 'dep');
    trip.forEach((b) => { [1 / 6, 2 / 6, 3 / 6, 4 / 6, 5 / 6].forEach((k) => add(`R${b.stage}-${k}`, `route ${b.f.dep}→${b.f.arr}`, routePosAt(b, b.totDist * k).p, 'route')); add(b.f.arr, b.f.arr, ap(b.f.arr), 'arr'); if (b.f.alt) add(b.f.alt, b.f.alt, ap(b.f.alt), 'alt'); });
    trip.forEach((b) => diversions(b).forEach((x) => x.list.slice(0, 4).forEach((t) => add(t.a.icao, t.a.icao, [+t.a.la, +t.a.lo], 'div'))));
    const P = pts.slice(0, 40), days = [...new Set([b0.depT, trip[trip.length - 1].eta].map((d) => d.toISOString().slice(0, 10)))].sort();
    // terrains : prévision publiée (adwx.json) si elle couvre la journée ; seuls les points de route (et terrains non couverts) vont à Open-Meteo
    const dayEnd = Date.parse(days[days.length - 1] + 'T23:00Z'), dayStart = Date.parse(days[0] + 'T00:00Z');
    P.forEach((x) => { if (x.kind !== 'route') { const h = adH(x.id, Math.max(dayStart, Date.now() - 36e5), Math.min(dayEnd, Date.now() + 60 * 36e5)); if (h) { x.h = h; x.elev = +((A.aptByIcao[x.id] || {}).elev) || 0; } } });
    const Q = P.filter((x) => !x.h);
    if (!Q.length) return { pts: P };
    let d = await omFetch(`https://api.open-meteo.com/v1/forecast?latitude=${Q.map((x) => x.p[0].toFixed(3)).join(',')}&longitude=${Q.map((x) => x.p[1].toFixed(3)).join(',')}`
      + '&hourly=temperature_2m,dew_point_2m,cloud_cover_low,visibility,precipitation,weather_code,wind_speed_10m,wind_direction_10m,wind_gusts_10m,wind_speed_180m,wind_direction_180m,cape'
      + `&wind_speed_unit=kn&timezone=UTC&start_date=${days[0]}&end_date=${days[days.length - 1]}`).catch(() => null);
    if (!d) {   // secours : terrain publié le plus proche, sinon MET Norway
      const near = await Promise.all(Q.map((x) => adNear(x.p, b0.depT) || metnoAt(x.p, b0.depT)));
      Q.forEach((x, i) => { if (near[i]) { x.h = near[i].h; x.elev = near[i].elevFt; } });
      return { pts: P, fallback: true };
    }
    if (!Array.isArray(d)) d = [d];
    Q.forEach((x, i) => { x.h = d[i].hourly; x.elev = (d[i].elevation || 0) * 3.281; });
    return { pts: P };
  }
  // conditions à une heure donnée en un point : niveau 0 favorable / 1 marginal / 2 défavorable, et le détail
  function wxAt(pt, t) {
    const h = pt && pt.h; if (!h) return null;
    const k = h.time.indexOf(roundHour(new Date(t))); if (k < 0) return null;
    const g = (n) => h[n][k], T = g('temperature_2m'), Td = g('dew_point_2m'), low = g('cloud_cover_low'), vis = g('visibility'), rr = g('precipitation'), wc = g('weather_code');
    const ws = g('wind_speed_10m'), wd = g('wind_direction_10m'), gust = g('wind_gusts_10m'), w180 = g('wind_speed_180m'), d180 = g('wind_direction_180m'), cape = g('cape');
    const base = T != null && Td != null ? Math.max(0, Math.round((T - Td) * 4) * 100) : null, why = []; let lv = 0;
    const fog = (vis != null && vis < 1000) || (low >= 80 && base != null && base < 300) || wc === 45 || wc === 48;
    if (fog) { lv = 2; why.push('brouillard / stratus'); }
    if (vis != null && vis < 5000 && !fog) { lv = 2; why.push(`visi ${Math.round(vis / 100) / 10} km`); } else if (vis != null && vis < 8000) { lv = Math.max(lv, 1); why.push(`visi ${Math.round(vis / 100) / 10} km`); }
    if (low >= 70 && base != null && base < 1000 && !fog) { lv = 2; why.push(`plafond ~${base} ft`); } else if (low >= 50 && base != null && base < 2000) { lv = Math.max(lv, 1); why.push(`nuages bas ~${base} ft`); }
    const storm = wc >= 95 || (cape >= 500 && wc >= 80 && rr >= 1);
    if (storm) { lv = 2; why.push('orage'); } else if (rr >= 1) { lv = Math.max(lv, 1); why.push(`pluie ${rr} mm/h`); }
    if (gust >= 25) { lv = Math.max(lv, 1); why.push(`rafales ${Math.round(gust)} kt`); }
    const u = (s, dir) => [s * Math.sin(rad(dir)), s * Math.cos(rad(dir))], shear = w180 != null && ws != null ? Math.hypot(u(w180, d180)[0] - u(ws, wd)[0], u(w180, d180)[1] - u(ws, wd)[1]) : 0;
    return { lv, why, T, Td, base, vis, low, rr, wc, ws, wd, gust, cape, fog, storm, shear, spread: T != null && Td != null ? T - Td : null };
  }
  console.assert((() => { const h = { time: ['2026-11-26T08:00'], temperature_2m: [5], dew_point_2m: [5], cloud_cover_low: [100], visibility: [300], precipitation: [0], weather_code: [45], wind_speed_10m: [2], wind_direction_10m: [0], wind_gusts_10m: [4], wind_speed_180m: [20], wind_direction_180m: [180], cape: [0] };
    const r = wxAt({ h }, Date.UTC(2026, 10, 26, 8)); return r.fog && r.lv === 2 && Math.round(r.shear) === 22; })(), 'wxAt brouillard + cisaillement');

  // frise heure par heure (33)
  function wxStripHtml(trip) {
    const W = trip[0].dayWx; if (!W) return '';
    const b0 = trip[0], bN = trip[trip.length - 1], day = new Date(b0.depT); day.setHours(6, 0, 0, 0);
    const hours = []; for (let k = 0; k <= 15; k++) hours.push(day.getTime() + k * 3600e3);
    const rows = [['Départ ' + b0.f.dep, W.pts.filter((x) => x.kind === 'dep')], ['Route', W.pts.filter((x) => x.kind === 'route')], ['Arrivée ' + bN.f.arr, W.pts.filter((x) => x.id === bN.f.arr)]];
    const cell = (ps, t) => { const r = ps.map((x) => wxAt(x, t)).filter(Boolean); if (!r.length) return '<td></td>'; const lv = Math.max(...r.map((x) => x.lv)), why = [...new Set(r.flatMap((x) => x.why))];
      const mark = t <= b0.depT.getTime() && b0.depT.getTime() < t + 3600e3 ? '🛫' : t <= bN.eta.getTime() && bN.eta.getTime() < t + 3600e3 ? '🛬' : '';
      return `<td title="${esc(hLoc(t))} : ${esc(WXTXT[lv])}${why.length ? ' — ' + esc(why.join(', ')) : ''}" style="background:${WXCOL[lv]};color:#000;min-width:20px">${mark}</td>`; };
    return `<h4>Fenêtre météo du jour (heure locale)</h4><div style="overflow-x:auto"><table class="legs" style="font-size:11px"><tr><th></th>${hours.map((t) => `<th>${new Date(t).toLocaleTimeString('fr-FR', { hour: '2-digit', timeZone: 'Europe/Paris' }).replace(/\D.*$/, '')}</th>`).join('')}</tr>
      ${rows.filter((r) => r[1].length).map(([l, ps]) => `<tr><td style="text-align:left;white-space:nowrap">${esc(l)}</td>${hours.map((t) => cell(ps, t)).join('')}</tr>`).join('')}</table></div>
      ${W.fallback ? '<p class="warn">Service Open-Meteo indisponible : ligne « Route » d\'après le terrain publié le plus proche de chaque point (ou MET Norway).</p>' : ''}
      <p class="meta">Vert : VFR favorable · orange : marginal · rouge : défavorable (visibilité, plafond, brouillard, orage, pluie, rafales). 🛫 départ prévu, 🛬 arrivée. Survole une case pour le détail. Modèle Open-Meteo : confirmer avec TAF et TEMSI.</p>`;
  }
  // alertes de la journée pour une étape : brouillard / stratus (12), orages (13), cisaillement et turbulence (11)
  function dayAlerts(b) {
    const W = b.dayWx; if (!W) return [];
    const al = [], day0 = new Date(b.depT); day0.setHours(5, 0, 0, 0);
    const hrs = []; for (let k = 0; k < 18; k++) hrs.push(day0.getTime() + k * 3600e3);
    for (const [id, when, lbl] of [[b.f.dep, b.depT.getTime(), 'départ'], [b.f.arr, b.eta.getTime(), 'arrivée']]) {
      const pt = W.pts.find((x) => x.id === id); if (!pt) continue;
      const f0 = hrs.find((t) => (wxAt(pt, t) || {}).fog);
      if (f0) {
        const end = hrs.find((t) => t > f0 && !(wxAt(pt, t) || {}).fog) || null, vfr = end && hrs.find((t) => t >= end && (wxAt(pt, t) || {}).lv < 2);
        const atTime = (wxAt(pt, when) || {}).fog;
        al.push(`${atTime ? '⛔ ' : ''}Brouillard / stratus prévu à ${id} à partir de ${hLoc(f0)}${end ? `, levée vers ${hLoc(end)}` : ' (pas de levée prévue dans la journée)'}${vfr && vfr > end ? `, plafond encore bas jusque vers ${hLoc(vfr)}` : ''}${atTime ? ` — y compris à l'heure d'${lbl} (${utc(new Date(when))})` : ''}.`);
      } else {
        const eve = hrs.filter((t) => new Date(t).getHours() >= 16).find((t) => { const r = wxAt(pt, t); return r && r.spread != null && r.spread <= 1.5 && r.ws <= 5; });
        if (eve && when > eve - 3600e3) al.push(`${id} : air presque saturé et vent faible en fin de journée (écart température / rosée ≤ 1,5 °C vers ${hLoc(eve)}) — risque de brouillard, ne pas rentrer tard.`);
      }
      const r = wxAt(pt, when);
      if (r && r.shear >= 15) al.push(`${id} : cisaillement près du sol à l'${lbl} (vent ${Math.round(r.ws)} kt au sol, ${Math.round(r.shear)} kt d'écart à 600 ft) — turbulence et variations de vitesse en montée / finale, garder de la marge (Vapp + ½ rafale).`);
      if (r && r.gust - r.ws >= 15) al.push(`${id} : rafales irrégulières à l'${lbl} (${Math.round(r.ws)} kt, rafales ${Math.round(r.gust)} kt) — turbulence près du sol.`);
    }
    // orages : première heure à risque sur la journée, n'importe où sur la route
    const st = hrs.map((t) => ({ t, p: W.pts.filter((x) => x.kind !== 'div').find((x) => (wxAt(x, t) || {}).storm) })).find((x) => x.p);
    if (st) al.push(`${b.eta.getTime() > st.t - 3600e3 ? '⛔ ' : ''}Orages possibles à partir de ${hLoc(st.t)} (${st.p.lbl}) — être posé avant ${hLoc(st.t - 3600e3)}${b.eta.getTime() > st.t - 3600e3 ? ` ; arrivée prévue ${utc(b.eta)} : trop tard` : ''}.`);
    // turbulence près des crêtes : rafales fortes sur relief
    const rough = ((b.wxRoute && b.wxRoute.pts) || []).filter((p) => p.gust >= 25 && p.elevFt >= 2000);
    if (rough.length) al.push(`Turbulence mécanique probable près du relief (rafales ${Math.round(Math.max(...rough.map((p) => p.gust)))} kt sur ${rough.length} point(s) au-dessus de 2000 ft) — passer haut au-dessus des crêtes.`);
    return al;
  }

  // point équitemps (ETP) et point de non-retour (PNR) sur la route, avec le vent prévu
  function pnrEtp(b) {
    if (!b.legs.length) return null;
    const D = b.totDist, out = b.legs.reduce((s, lg) => s + legMinutes(lg.dist, lg.tc, lg.wind, b.f.tas), 0), back = b.legs.reduce((s, lg) => s + legMinutes(lg.dist, (lg.tc + 180) % 360, lg.wind, b.f.tas), 0);
    const go = D / out * 60, gb = D / back * 60, etp = D * gb / (go + gb);
    const usable = b.loaded - b.resFuel - TAXI_L - (b.climb ? b.climb.fuel - TAXI_L : 0), E = Math.max(0, usable / b.f.ff);
    const pnr = E * go * gb / (go + gb);
    const where = (x) => { let acc = 0; for (const lg of b.legs) { if (x <= acc + lg.dist) return `${(x - acc).toFixed(0)} NM après ${lg.from}`; acc += lg.dist; } return b.f.arr; };
    return { etp, pnr, D, go: Math.round(go), gb: Math.round(gb), etpAt: where(etp), pnrAt: pnr < D ? where(pnr) : null };
  }
  console.assert((() => { const x = pnrEtp({ legs: [{ dist: 100, tc: 90, wind: null, from: 'A' }], totDist: 100, f: { tas: 100, ff: 30, arr: 'B' }, loaded: 62, resFuel: 0, climb: null });
    return Math.round(x.etp) === 50 && Math.round(x.pnr) === 100; })(), 'pnrEtp sans vent');   // 60 L utiles à 30 L/h = 2 h -> PNR 100 NM
  function pnrHtml(b) {
    const x = pnrEtp(b); if (!x) return '';
    return `<p class="meta">⚖️ Point équitemps à <b>${x.etp.toFixed(0)} NM</b> du départ (${esc(x.etpAt)}) : au-delà, continuer vers ${esc(b.f.arr)} est plus court que revenir (Vs aller ${x.go} kt, retour ${x.gb} kt). ${x.pnrAt ? `Point de non-retour à <b>${x.pnr.toFixed(0)} NM</b> (${esc(x.pnrAt)}) avec le carburant prévu, réserve finale gardée.` : `Pas de point de non-retour : l'autonomie permet de revenir depuis ${esc(b.f.arr)} en gardant la réserve.`}</p>`;
  }
  function altCmpHtml(b) {
    const c = b.altCmp; if (!c || !c.best) return '';
    const d = c.cur ? { min: c.cur.min - c.best.min, fuel: c.cur.fuel - c.best.fuel } : null;
    return `<details><summary><b>Altitude de croisière selon le vent</b> — ${c.best.alt === b.f.ft ? `${b.f.ft} ft est déjà la meilleure` : `à ${c.best.alt} ft${d ? ` tu gagnes ${d.min} min et ${d.fuel} L` : ''}`}</summary>
      <table class="legs"><tr><th>Altitude</th><th>Temps</th><th>Carburant</th><th>Régime</th><th>Remarque</th></tr>
      ${c.rows.map((r) => `<tr${r === c.best ? ' style="font-weight:bold"' : ''}><td>${r.alt} ft${r.cur ? ' (prévue)' : ''}</td><td>${hhmm(r.min)}</td><td>${r.fuel} L</td><td>${esc(r.rg.name || r.rg)}</td><td style="text-align:left">${[r.low && `sous l'alti sécu (${c.maxSafe} ft)`, !r.semi && 'hors règle semi-circulaire au-dessus de 3000 ft sol'].filter(Boolean).join(', ') || '✅'}</td></tr>`).join('')}</table>
      <p class="meta">Vent Open-Meteo à l'heure de passage, montée comprise. Choisir aussi selon les espaces aériens, la base des nuages et le givrage.</p></details>`;
  }
  // contact d'escale (e-mail relevé dans la VAC, ou à la main) avec la demande d'informations pré-remplie
  function escaleMailHtml(b) {
    const ids = [...new Set([b.f.arr, b.f.alt].filter(Boolean))];
    return `<p class="meta">✉️ Infos d'escale : ${ids.map((id) => { const e = (A.escaleOf && A.escaleOf(id)) || {}, c = (e.contacts || []).find((x) => x.m === e.mail_escale) || {};
      return e.mail_escale ? `<a href="#" data-esc-mail="${esc(id)}" style="color:var(--link)">${esc(id)} : ${esc(e.mail_escale)}</a> <small>(${esc(c.r || 'VAC')})</small>` : `${esc(id)} : pas d'e-mail publié${(e.tel_ad || []).length ? `, 📞 ${esc(e.tel_ad[0])}` : ''}`; }).join(' · ')}</p>`;
  }
  const vacLinks = (b) => escaleMailHtml(b) + `<p class="meta">📄 VAC (copie du cycle en cours, consultable hors ligne après le calcul) : ${[...new Set([b.f.dep, b.f.arr, b.f.alt].filter(Boolean))].map((id) => `<a href="data/vac/${id}.pdf" target="_blank" rel="noopener">${id}</a>`).join(' · ')}</p>`;
  // ---------- briefing en onglets (un panneau visible à la fois ; tout reste dans la page pour l'impression et les boutons)
  // icônes fines (traits, couleur du texte) à la place des émojis
  const ico = (d) => `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
  const ICONS = {
    list: 'M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01', cloud: 'M7 18a4.5 4.5 0 0 1-.6-8.96A6 6 0 0 1 17.8 8.2 4.9 4.9 0 0 1 17 18Z',
    route: 'M5 19a2 2 0 1 0 0-.01M19 5a2 2 0 1 0 0-.01M6.5 17.5 11 13M13 11l4.5-4.5M11 13c1-1 1-1 2-2', runway: 'M10 3 7 21M14 3l3 18M12 5v2M12 10v2M12 15v2M12 20v1',
    radio: 'M12 13v8M9 21h6M8.5 9.5a5 5 0 0 1 7 0M5.6 6.6a9 9 0 0 1 12.8 0M12 13a1.5 1.5 0 1 0 0-.01', shield: 'M12 3 19 6v6c0 4.4-2.9 7.6-7 9-4.1-1.4-7-4.6-7-9V6Z M9 12l2 2 4-4',
  };
  const TAB_ICON = { res: ico(ICONS.list), wx: ico(ICONS.cloud), route: ico(ICONS.route), ad: ico(ICONS.runway), radio: ico(ICONS.radio), sec: ico(ICONS.shield) };
  const TABS = [['res', 'Résumé'], ['wx', 'Météo'], ['route', 'Route'], ['ad', 'Terrains'], ['radio', 'Radio'], ['sec', 'Sécurité']];
  function tabsHtml(parts, badge = {}) {
    const ks = TABS.filter(([k]) => (parts[k] || '').trim());
    return `<div class="tabwrap"><div class="tabs" role="tablist">${ks.map(([k, l], i) => `<button type="button" role="tab" aria-selected="${!i}" tabindex="${i ? -1 : 0}" class="tab${i ? '' : ' on'}" data-tab="${k}">${TAB_ICON[k] || ''}${l}${badge[k] ? ` <i class="tbadge">${badge[k]}</i>` : ''}</button>`).join('')}</div>
      ${ks.map(([k], i) => `<div class="tabp${i ? '' : ' on'}" data-tabp="${k}" role="tabpanel">${parts[k]}</div>`).join('')}</div>`;
  }
  document.addEventListener('keydown', (e) => {   // flèches gauche / droite entre les onglets (comme un sélecteur iOS au clavier)
    const t = e.target.closest && e.target.closest('.tabs .tab'); if (!t || !/^Arrow(Left|Right)$/.test(e.key)) return;
    const all = [...t.parentElement.querySelectorAll('.tab')], n = all[(all.indexOf(t) + (e.key === 'ArrowRight' ? 1 : all.length - 1)) % all.length];
    e.preventDefault(); n.focus(); n.click();
  });
  document.addEventListener('click', (e) => { if (e.target.closest('[data-brief-go]')) { const t = document.querySelector('.brief5'); if (t) t.scrollIntoView({ block: 'start', behavior: 'smooth' }); } });   // le verdict mène à la synthèse du briefing
  document.addEventListener('click', (e) => {   // étapes du formulaire
    const t = e.target.closest('[data-step], [data-goto-step]'); if (!t) return;
    const n = t.dataset.step || t.dataset.gotoStep;
    document.querySelectorAll('.steps .step').forEach((x) => x.classList.toggle('on', x.dataset.step === n));
    document.querySelectorAll('.pf-step').forEach((x) => x.classList.toggle('on', x.dataset.stepp === n));
  });
  document.addEventListener('click', (e) => {
    const t = e.target.closest('.tabs .tab'); if (!t) return;
    const w = t.closest('.tabwrap');
    w.querySelectorAll(':scope > .tabs .tab').forEach((x) => { x.classList.toggle('on', x === t); x.setAttribute('aria-selected', x === t); x.tabIndex = x === t ? 0 : -1; });
    w.querySelectorAll(':scope > .tabp').forEach((x) => x.classList.toggle('on', x.dataset.tabp === t.dataset.tab));
  });
  // ---------- âge des données du briefing (au moment où on le lit) : en orange au-delà d'une limite raisonnable
  const agoTxt = (ms) => { const m = Math.max(0, Math.round(ms / 6e4)); return m < 60 ? `${m} min` : m < 48 * 60 ? `${Math.floor(m / 60)} h${m % 60 ? pad(m % 60) : ''}` : `${Math.round(m / 1440)} j`; };
  console.assert(agoTxt(5 * 6e4) === '5 min' && agoTxt(125 * 6e4) === '2 h05' && agoTxt(180 * 6e4) === '3 h' && agoTxt(3 * 864e5) === '3 j', 'agoTxt');
  function dataAge(d, src, now = Date.now()) {   // src : null = Open-Meteo, sinon texte du secours utilisé
    if (!d) return [];
    const it = (t, label, limMin) => (t ? { txt: `${label} il y a ${agoTxt(now - t)}`, old: now - t > limMin * 6e4 } : { txt: `${label} : absent`, old: true });
    return [it(d.metar, `METAR ${d.metarId}`, 90), it(d.taf, `TAF ${d.tafId} émis`, 9 * 60), it(d.notam, 'NOTAM collectés', 120), it(d.sup, 'SUP AIP', 48 * 60),
      { ...it(d.calc, `vent et météo de route (${d.copy ? 'copie gardée sur l\'appareil, Open-Meteo injoignable' : src || 'Open-Meteo'}) obtenus`, 180), fallback: !!src || !!d.copy }];
  }
  console.assert((() => { const now = Date.parse('2026-11-27T12:00:00Z'), r = dataAge({ metar: now - 20 * 6e4, metarId: 'LFBP', taf: now - 10 * 36e5, tafId: 'LFBZ', notam: 0, sup: now - 36e5, calc: now - 6e4 }, null, now);
    const c = dataAge({ calc: now - 4 * 36e5, copy: true }, null, now)[4];
    return r[0].txt === 'METAR LFBP il y a 20 min' && !r[0].old && r[1].old && r[2].old && /absent/.test(r[2].txt) && !r[3].old && !r[4].old
      && /copie gardée/.test(c.txt) && /il y a 4 h/.test(c.txt) && c.fallback && c.old; })(), 'dataAge');
  const dataAgeHtml = (b) => { const r = dataAge(b.dataAt, b.wxFallback ? 'secours : prévision des terrains publiée' : b.wxMetno ? `service de secours${b.windErr ? ', vent en altitude indisponible' : ''}` : b.windErr ? 'vent en altitude indisponible' : null); return r.length ? `<p class="meta data-age">Données : ${r.map((x) => `<span${x.old || x.fallback ? ' class="old"' : ''}>${esc(x.txt)}</span>`).join(' · ')} · sources : <a href="https://open-meteo.com/" target="_blank" rel="noopener">Open-Meteo.com</a>${b.wxMetno ? ', <a href="https://api.met.no/" target="_blank" rel="noopener">MET Norway</a>' : ''} (CC BY 4.0), METAR / TAF, NOTAM et SUP AIP du SIA</p>` : ''; };
  // synthèse : les zones de parachutage / voltige proches de la route en une seule ligne (le détail reste dans l'onglet Sécurité)
  function groupZones(al) {
    const z = al.filter((x) => /^Zone de [a-zé]+ \d+ /.test(x)); if (z.length < 2) return al;
    const kinds = [...new Set(z.map((x) => /^Zone de ([a-zé]+)/.exec(x)[1]))], nums = z.map((x) => /^Zone de [a-zé]+ (\d+)/.exec(x)[1]), ppr = [...new Set(z.flatMap((x) => x.match(/PPR [A-Z]+(?: [A-Z]+)? APP/g) || []))];
    return [...al.filter((x) => !z.includes(x)), `${z.length} zones de ${kinds.join(' / ')} à moins de 3 NM de la route (n° ${nums.join(', ')})${ppr.length ? ` : ${ppr.join(', ')}` : ''} : détail dans l'onglet Sécurité`];
  }
  console.assert((() => { const a = ['⛔ Zone R1', 'Zone de parachutage 307 WRIGHT à 1.0 NM de la route (jusqu\'à FL 195, H24.) — PPR PYRENEES APP. Actual activity', 'Zone de parachutage 329 BAYONNE à 2.1 NM de la route — PPR BIARRITZ APP.'], g = groupZones(a);
    return g.length === 2 && g[0] === '⛔ Zone R1' && g[1] === '2 zones de parachutage à moins de 3 NM de la route (n° 307, 329) : PPR PYRENEES APP, PPR BIARRITZ APP : détail dans l\'onglet Sécurité' && groupZones(a.slice(0, 2)).length === 2; })(), 'groupZones');
  // ---------- Briefing en 5 rubriques et « Sources et validités » : rien de nouveau n'est calculé, on range ce que la préparation a déjà
  // secteurs dégradés de la route : points consécutifs « marginal » ou « défavorable » regroupés, une raison par type (la pire)
  function degradedSectors(pts) {
    const out = []; let cur = null;
    for (const p of pts || []) {
      if (!(p.level >= 1)) { cur = null; continue; }
      if (!cur) out.push(cur = { from: p.along, to: p.along, t0: p.at, t1: p.at, level: p.level, why: new Map() });
      cur.to = p.along; cur.t1 = p.at; cur.level = Math.max(cur.level, p.level);
      for (const w of p.why || []) {   // la pire valeur : la plus basse pour visibilité, plafond, nuages, base ; la plus forte pour pluie, rafales
        const k = w.replace(/[\s~]*\d.*$/, ''), o = cur.why.get(k), n = parseFloat((/\d+(\.\d+)?/.exec(w) || [])[0]), low = /^(visi|plafond|nuages|base)/.test(k);
        if (!o || p.level > o.l || (p.level === o.l && Number.isFinite(n) && Number.isFinite(o.n) && (low ? n < o.n : n > o.n))) cur.why.set(k, { t: w, l: p.level, n });
      }
    }
    return out.map((x) => ({ ...x, why: [...x.why.values()].map((w) => w.t) }));
  }
  const sectorTxt = (x) => `${WXTXT[x.level]} ${Math.round(x.from) === Math.round(x.to) ? `vers ${Math.round(x.from)} NM` : `de ${Math.round(x.from)} à ${Math.round(x.to)} NM`} (${utc(x.t0)}${+x.t1 !== +x.t0 ? `–${utc(x.t1)}` : ''}) : ${x.why.join(', ')}`;
  console.assert((() => { const t = (m) => new Date(Date.UTC(2026, 11, 21, 14, m)), P = (al, l, why, m) => ({ along: al, level: l, why, at: t(m) });
    const s = degradedSectors([P(10, 0, [], 0), P(40, 1, ['nuages bas ~1500 ft sol'], 10), P(50, 2, ['plafond ~800 ft sol', 'visi 4.2 km'], 15), P(65, 1, ['nuages bas ~1200 ft sol'], 20), P(80, 0, [], 25), P(90, 1, ['rafales 27 kt'], 30)]);
    return s.length === 2 && s[0].from === 40 && s[0].to === 65 && s[0].level === 2 && s[0].why.join() === 'nuages bas ~1200 ft sol,plafond ~800 ft sol,visi 4.2 km'
      && /^VFR défavorable de 40 à 65 NM \(14:10Z–14:20Z\) : /.test(sectorTxt(s[0])) && /^VFR marginal vers 90 NM/.test(sectorTxt(s[1])) && !degradedSectors(null).length; })(), 'degradedSectors');
  // sources et validités : METAR / TAF des terrains, NOTAM, SUP AIP, météo de route, cycle AIRAC des données SIA comparé à celui de la date du vol
  function sourcesOf(b, now = Date.now()) {
    const cyc = A.airac(+b.depT), rows = [], fmt = (t) => (t ? new Date(t).toISOString().slice(0, 16).replace('T', ' ') + 'Z' : 'absent');
    const row = (src, emis, valid, orig, ok, why) => rows.push({ src, emis, valid, orig, ok, why: ok ? 'bon' : why });
    const COL = 'MET Norway ou NOAA AWC (collecte du site)';
    for (const t of [b.depInfo, b.arrInfo, b.altInfo].filter(Boolean)) {
      const m = A.metars[t.id], ta = A.tafs[t.id], mt = m && m.obsTime ? m.obsTime * 1000 : 0;
      row(`METAR ${t.id}`, fmt(mt), 'observation', COL, !!mt && now - mt <= 90 * 6e4, mt ? 'plus de 90 min : à vérifier' : 'pas de METAR pour ce terrain');
      const v0 = ta && ta.validTimeFrom * 1000, v1 = ta && ta.validTimeTo * 1000;
      row(`TAF ${t.id}`, fmt(ta && Date.parse(ta.issueTime || '')), ta ? `${fmt(v0)} → ${fmt(v1)}` : '–', COL, !!ta && +t.when >= v0 && +t.when <= v1, ta ? `ne couvre pas ${t.role.toLowerCase()} ${utc(t.when)}` : 'pas de TAF pour ce terrain');
    }
    const nt = Date.parse((A.NOTAM || {}).generated || '') || 0, sp = Date.parse(A.SUPGEN || '') || 0, d = b.dataAt || {};
    row('NOTAM', fmt(nt), 'propres à chaque NOTAM', 'SIA (collecte du site)', !!nt && now - nt <= 2 * 36e5, nt ? 'collecte de plus de 2 h : à vérifier' : 'non chargés');
    row('SUP AIP', fmt(sp), 'propres à chaque SUP', 'SIA (collecte du site)', !!sp && now - sp <= 48 * 36e5, sp ? 'collecte de plus de 48 h : à vérifier' : 'non chargés');
    row('Vent et météo de route', fmt(d.calc), 'prévision', b.wxFallback ? 'secours : prévision des terrains publiée' : b.wxMetno ? 'MET Norway (secours)' : 'Open-Meteo (modèles de prévision)',
      !!d.calc && !d.copy && !b.wxFallback && !b.wxMetno && !b.windErr && now - d.calc <= 3 * 36e5,
      !d.calc ? 'non calculée' : d.copy ? 'copie gardée sur l\'appareil (Open-Meteo injoignable)' : b.wxFallback || b.wxMetno ? `source de secours${b.windErr ? ', vent en altitude indisponible' : ''}` : b.windErr ? 'vent en altitude indisponible' : 'obtenue il y a plus de 3 h');
    for (const [n, x] of [['Zones P / R / D', ZONES], ['Espaces aériens', ASP], ['VAC', VAC], ['Zones particulières', SPECIAL]]) {
      if (!x || x.failed) { row(n, '–', '–', 'SIA eAIP (collecte du site)', false, 'non chargé'); continue; }
      if (!x.cycle) { row(n, '–', '–', 'SIA eAIP (collecte du site)', false, 'cycle AIRAC inconnu : à vérifier sur le SIA'); continue; }
      row(n, `cycle du ${x.cycle}`, `${x.cycle} → ${A.airac(Date.parse(x.cycle)).fin}`, 'SIA eAIP (collecte du site)', x.cycle === cyc.debut,
        x.cycle < cyc.debut ? `le vol est dans le cycle du ${cyc.debut} : à vérifier sur le SIA` : `cycle différent de celui du vol (${cyc.debut}) : à vérifier`);
    }
    return { cyc, rows };
  }
  console.assert((() => { const s = sourcesOf({ depT: new Date(Date.parse('2026-12-24T10:00:00Z')), depInfo: { id: 'ZZZZ', role: 'DÉPART', when: new Date(Date.parse('2026-12-24T10:00:00Z')) }, dataAt: { calc: Date.now(), copy: true } });
    return s.cyc.debut === '2026-12-24' && s.rows[0].src === 'METAR ZZZZ' && !s.rows[0].ok && /pas de TAF/.test(s.rows[1].why) && /copie gardée/.test(s.rows.find((r) => r.src === 'Vent et météo de route').why); })(), 'sourcesOf');
  // 5 rubriques : dégradations, vigilance, incertitudes, à vérifier, favorable
  function briefSynth(b, al, src, now = Date.now()) {
    const r = { deg: [], vig: [], inc: [], chk: [], fav: [] };
    for (const x of al) {
      if (/^Météo en route :/.test(x)) continue;   // remplacé par les secteurs dégradés
      (/^(⛔|TAF |Minima VFR|SIGMET)/.test(x) ? r.deg : /^(Prévision incertaine|Probabilité VFR faible)/.test(x) ? r.inc : /indisponible|non chargé|complétée par|non vérifié|inconnue? \(/i.test(x) ? r.chk : r.vig).push(x);
    }
    const pts = (b.wxRoute && b.wxRoute.pts) || [];
    r.deg.push(...degradedSectors(pts).map(sectorTxt));
    for (const t of [b.depInfo, b.arrInfo].filter(Boolean)) {
      const m = A.metars[t.id], tf = tafAt(A.tafs[t.id], t.when);
      if (m && m.fltCat === 'VFR' && m.obsTime && now - m.obsTime * 1000 <= 90 * 6e4 && Math.abs(+t.when - now) <= 2 * 36e5) r.fav.push(`${t.id} : METAR VFR (${utc(new Date(m.obsTime * 1000))})`);
      if (tf && tf.out) r.inc.push(`TAF ${t.id} : ne couvre pas ${utc(t.when)}`);
      else if (tf && !tf.bad.length) r.fav.push(`TAF ${t.id} : rien de significatif vers ${utc(t.when)}`);
    }
    if (pts.length) { const ok = pts.filter((p) => !p.level).length / pts.length; if (ok >= 0.5) r.fav.push(`Météo de route (modèle) : VFR favorable sur ${ok === 1 ? 'tout le trajet' : `~${Math.round(ok * 100)} % du trajet`}`); }
    else r.chk.push('Météo de route non calculée : voir TEMSI et WINTEM');
    if (b.ens && !b.ens.err && b.ens.both >= 80) r.fav.push(`${b.ens.both} % des scénarios ECMWF favorables sur toute la route`);
    const h = (+b.depT - now) / 36e5; if (h > 48) r.inc.push(`Vol dans ${Math.round(h / 24)} jours : prévision à refaire la veille et le jour même`);
    r.chk.push(...src.rows.filter((x) => !x.ok).map((x) => `${x.src} : ${x.why}`), 'NOTAM, SUP AIP, AZBA, TEMSI et WINTEM officiels (SOFIA-Briefing, aviation.meteo.fr) avant le vol');
    r.partial = src.rows.some((x) => !x.ok) || r.chk.length > 1;   // « rien » ne veut pas dire « tout va bien » quand des données manquent
    return r;
  }
  console.assert((() => { const now = Date.parse('2026-12-21T12:00:00Z'), r = briefSynth({ depT: new Date(now + 5 * 864e5), wxRoute: { pts: [{ along: 5, level: 0, why: [] }, { along: 9, level: 1, why: ['rafales 26 kt'], at: new Date(now) }] } },
    ['⛔ Zone R1 active', 'Météo en route : VFR marginal (rafales 26 kt).', 'Prévision incertaine : les modèles divergent', 'Survol d\'agglomération trop bas', 'Relief indisponible (limite quotidienne)'], { rows: [{ src: 'NOTAM', ok: false, why: 'non chargés' }] }, now);
    return r.deg.length === 2 && /^VFR marginal vers 9 NM/.test(r.deg[1]) && r.vig.length === 1 && r.inc.length === 2 && /5 jours/.test(r.inc[1]) && /^Relief/.test(r.chk[0]) && r.chk[1] === 'NOTAM : non chargés' && r.chk.length === 3 && /~50 %/.test(r.fav[0]) && r.partial === true; })(), 'briefSynth');
  const BRIEF5 = [['deg', 'Dégradations', 'bad'], ['vig', 'Vigilance', 'mid'], ['inc', 'Incertitudes', 'mid'], ['chk', 'À vérifier', 'mid'], ['fav', 'Favorable', 'ok']];
  const briefHtml = (r) => `<div class="brief5"><h4>Synthèse du briefing</h4>${BRIEF5.map(([k, l, q]) => `<div class="b5"><b><span class="q q-${r[k].length ? q : k === 'fav' || (r.partial && k !== 'chk') ? 'mid' : 'ok'}">${l}</span> ${r[k].length || (r.partial && k !== 'chk' && k !== 'fav' ? 'rien de détecté, mais données incomplètes (voir « À vérifier »)' : 'rien')}</b>
    ${r[k].length ? `<ul>${r[k].slice(0, 4).map((x) => `<li>${esc(x)}</li>`).join('')}${r[k].length > 4 ? `<li>et ${r[k].length - 4} de plus (onglet Sécurité)</li>` : ''}</ul>` : ''}</div>`).join('')}</div>`;
  function summaryHtml(b, sfx = '', top = {}) {
    const al = alertsOf(b);
    const nt = b.night;
    return tabsHtml({
      res: `
      ${changesHtml(b)}
      ${notesHtml(b)}
      <div class="row send-row" style="margin:6px 0"><button class="btn primary" id="pf-send${sfx}" title="SDVFR Next, SkyDemon : fichier GPX · ForeFlight, Garmin Pilot : fichier .fpl · Mach7 : route copiée à coller">📤 Envoyer vers mon appli</button><label class="send-app">vers <select id="pf-app${sfx}" aria-label="Appli de vol">${APPS.map(([k, l]) => `<option value="${k}"${k === store.get('sendApp', 'sdvfr') ? ' selected' : ''}>${l}</option>`).join('')}</select></label><button class="btn" id="pf-gps${sfx}">Mode en vol (GPS)</button><button class="btn" id="pf-share${sfx}">Partager</button>${b.f.pil && (!b.stage || b.stage === 1) ? `<button class="btn" id="pf-logit${sfx}">Vol effectué : ajouter au carnet</button>` : ''}</div>
      <details class="more-act"${watch ? ' open' : ''}><summary>Plus d'actions</summary><div class="row" style="margin:6px 0"><button class="btn" id="pf-update${sfx}">Mettre à jour (mêmes paramètres)</button><button class="btn" id="pf-ics${sfx}">Rappels J-1 / J</button><button class="btn" id="pf-knee${sfx}">Fiche de genou A5</button>${!b.stage || b.stage === 1 ? `<button class="btn" id="pf-routes${sfx}">Comparer 3 routes</button>` : ''}${(!b.stage || b.stage === 1) && b.depT > Date.now() && b.depT - Date.now() < 48 * 3600e3 ? `<button class="btn" id="pf-watch${sfx}" title="Recalcule la nav toutes les 30 min tant que la page est ouverte et prévient si la météo se dégrade">${watch ? '🔕 Arrêter la surveillance' : '🔔 Surveiller jusqu\'au départ'}</button>` : ''}</div></details>
      <h4>Route ${b.ids.join(' → ')}</h4>
      <p class="meta">${esc(b.f.ac.reg)} ${esc(b.f.T.label)} · ${esc(b.f.rg.name)} (${b.f.tas} kt, ${b.f.ff} L/h) · ${b.f.ft} ft</p>
      ${dataAgeHtml(b)}
      ${briefHtml(briefSynth(b, groupZones(al), sourcesOf(b)))}
      <table class="legs"><tr><th>Branche</th><th>Alt.</th><th>Alt. séc.</th><th>Rm</th><th>Dist</th><th>Vent</th><th>Cm</th><th>Tps</th><th>Carb.</th></tr>
      ${b.legs.map((l) => `<tr><td>${l.from}→${l.to}</td><td>${l.ft || b.f.ft}</td><td>${l.safe ? l.safe.alt : '–'}</td><td>${r3(l.tm)}°</td><td>${l.dist.toFixed(0)}</td>
        <td>${l.wind ? `${r3(l.wind.dir)}/${Math.round(l.wind.spd)}` : '–'}</td><td>${r3(l.hm)}°</td><td>${l.min}'</td><td>${l.fuel} L</td></tr>`).join('')}
      <tr><th>Total</th><th></th><th></th><th></th><th>${b.totDist.toFixed(0)}</th><th></th><th></th><th>${hhmm(b.totMin)}</th><th>${b.totFuel} L</th></tr></table>
      <p class="meta">Arrivée estimée ${utc(b.eta)} · requis ${b.reqFuel} L (étape ${b.totFuel} + dégagement ${b.altLeg ? b.altLeg.fuel : 0} + réserve ${b.resFuel}${b.wxRes ? ` + réserve météo ${b.wxRes.L} L, ${b.wxRes.pct} % car ${esc(b.wxRes.why.join(' et '))}` : ''}) · à bord ${b.loaded} L.
        Masse décollage ${Math.round(b.mb.mass)} kg / ${b.f.T.mtow} kg, centrage ${b.mb.cg != null ? b.mb.cg.toFixed(3) + ' m' : 'à calculer (bras de levier inconnus)'}${b.mb.ldgCg != null ? ` · atterrissage ${Math.round(b.landMass)} kg, centrage ${b.mb.ldgCg.toFixed(3)} m` : ''}.</p>
      ${b.f.avoid === 'easy' ? `<p class="meta">🧭 Route « VFR facile » : ${b.totDist.toFixed(0)} NM, soit ${b.totDist - b.directNm >= 0.5 ? `+${(b.totDist - b.directNm).toFixed(0)} NM (≈ +${Math.round((b.totDist - b.directNm) / b.f.tas * 60)} min) par rapport à la route directe` : 'pas de détour nécessaire'}${b.avoided.length ? ` — évite ${esc(b.avoided.slice(0, 6).join(', '))}${b.avoided.length > 6 ? '…' : ''}` : ''}${b.crossedOk && b.crossedOk.length ? ` · traversés plutôt qu'un grand détour (clairance) : ${esc(b.crossedOk.join(', '))}` : ''}. Les TMA à plancher se passent dessous : voir l'altitude optimale.${b.detours.length || b.valley ? ' Sur la carte : route facile en magenta, route directe en bleu pointillé.' : ''}</p>
      ${clearHtml(b) ? `<p class="meta">📻 Clairances à demander : ${clearHtml(b)}</p>` : ''}
      ${b.valley ? `<p class="meta">⛰️ Plafond bas (base ~${b.valley.base} ft) sur le relief : route par les vallées, point le plus haut sous la route ${b.valley.to} ft au lieu de ${b.valley.from} ft (${b.totDist.toFixed(0)} NM au lieu de ${b.valley.nm.toFixed(0)}). Rester sous la base, garder un demi-tour possible (vallée qui se ferme), vérifier sur la carte OACI.</p>` : ''}` : ''}
      ${perfFuelHtml(b)}
      ${loadHtml(b)}
      ${nt ? `<p class="meta">☀️ Coucher du soleil à ${esc(b.f.arr)} ${utc(nt.set)} · nuit aéronautique ${utc(nt.night)} · <b>dernier décollage possible ${utc(nt.latestDep)}</b> pour arriver de jour.</p>` : ''}` + (top.res || ''),
      wx: (top.wx || '') + `
      ${tafHtml(b)}
      <h4>Météo le long de la route (prévision à l'heure de passage)</h4>
      ${b.wxRoute && b.wxRoute.pts ? `<div class="wxbar">${b.wxRoute.pts.map((p) => `<span style="background:${WXCOL[p.level]}" title="${esc(utc(p.at))} · ${esc(WXTXT[p.level])}${p.why.length ? ' : ' + esc(p.why.join(', ')) : ''} · nuages bas ${p.low ?? '?'} % · base ~${p.baseAgl ?? '?'} ft sol · visi ${p.vis != null ? Math.round(p.vis / 1000) + ' km' : '?'}"></span>`).join('')}</div>
        <p class="meta">${WXTXT[b.wxRoute.worst]} sur l'ensemble du trajet${b.wxRoute.worst ? ' — ' + esc([...new Set(b.wxRoute.pts.flatMap((p) => p.why))].slice(0, 5).join(', ')) : ''}. Survole les pastilles pour le détail.</p>` : `<p class="meta">Indisponible (${esc((b.wxRoute && b.wxRoute.err) || '?')}).</p>`}
      ${routeCamsHtml(b)}
      ${ensHtml(b)}
      ${confHtml(b)}
      ${legModelsHtml(b)}
      <h4>GRAMET — coupe météo de la route</h4>
      ${b.gramet && !b.gramet.err ? `<canvas id="pf-gramet${sfx}" class="gramet-cv" width="1000" height="470"></canvas>` : ''}
      <p class="meta">${PV.grametSummary(b.gramet, b)} Modèle Open-Meteo à l'heure de passage.</p>
      <div class="row">${b.gramet && !b.gramet.err ? `<button class="btn" id="pf-gramet-big${sfx}">Agrandir</button>` : ''}<a class="btn" href="${esc(PV.ogimetUrl(b))}" target="_blank" rel="noopener">GRAMET Ogimet (GFS)</a><a class="btn" href="https://aviation.meteo.fr" target="_blank" rel="noopener">TEMSI / WINTEM (aviation.meteo.fr)</a></div>
      ${mountainHtml(b)}`,
      route: `
      <h4>Coupe verticale de la route</h4>
      ${PV.profileSvg(b.vprofile, b, sfx)}
      ${b.vprofile && b.vprofile.conflicts.length ? `<div class="warn">À ${b.f.ft} ft, la route entre dans : ${esc(b.vprofile.conflicts.map((c) => c.name).join(', '))}.</div>` : ''}
      ${crossHtml(b)}
      ${turnBackHtml(b)}
      ${pnrHtml(b)}
      ${optAltHtml(b, sfx)}
      ${landmarksHtml(b)}
      ${drHtml(b)}
      ${landmarkHtml(b, sfx)}
      ${altCmpHtml(b)}
      ${azbaHtml(b)}
      <h4>Exporter la route</h4>
      <div class="row"><button class="btn" id="pf-gpx${sfx}">GPX (SkyDemon, Garmin, etc.)</button><button class="btn" id="pf-fpl${sfx}">Garmin .fpl (ForeFlight, Garmin Pilot)</button></div>
      <p class="meta">Plus simple : « 📤 Envoyer vers mon appli » dans le Résumé. SDVFR Next lit le GPX et le .fpl ; Mach7 n'annonce pas d'import de fichier (la liste des points est copiée, à ressaisir).</p>`,
      ad: `
      ${perfLine(b, sfx)}
      ${altHtml(b, sfx)}
      ${arrivalHtml(b)}
      ${escaleCardHtml(b, sfx)}
      ${diversionsHtml(b)}
      ${vacLinks(b)}`,
      radio: `
      ${freqHtml(b)}
      ${radioHtml(b)}
      <h4>Fréquences en route</h4>
      ${b.legs.map((l) => `<p class="meta" style="margin:2px 0"><b>${l.from}→${l.to}</b> : ${l.airspaces.map((s) => `${esc(s.name)} ${esc(s.freq)}`).join(' · ') || 'classe G (A/A 123.500 / SIV)'}</p>`).join('')}
      ${fplHtml(b, sfx)}`,
      sec: `
      ${nt && nt.firstDark ? `<div class="warn">🌙 Il fera nuit aéronautique à partir de <b>${esc(nt.firstDark.id)}</b> (passage ${utc(nt.firstDark.eta)}, nuit aéro sur place ${utc(nt.firstDark.night)}) : ${nt.pts.filter((x) => x.dark).map((x) => esc(x.id)).join(', ')} de nuit. VFR de nuit = qualification requise.</div>` : ''}
      ${al.map((w) => `<div class="warn">${esc(w)}</div>`).join('') || '<div class="okk">Aucune alerte majeure détectée automatiquement.</div>'}
      ${safetyHtml(b)}
      ${moreHtml(b, sfx)}
      ${whatIfHtml(b, sfx)}`,
    }, { sec: al.length });
  }


  // ================================================================== historique des préparations (12)
  const HIST_CACHE = 'aww-history';
  const FORM_KEYS = ['dep', 'arr', 'alt', 'wps', 'time', 'reg', 'regime', 'ft', 'res', 'm1', 'm2', 'm3', 'm4', 'fuel', 'aux', 'cor', 'avoid', 'pil', 'immat', 'empty', 'exit', 'entry', 'stages', 'turn', 'refuel', 'stalts', 'share', 'wxres', 'legft', 'rt', 'stload', 'fuelPrice', 'local', 'ldur', 'lrad'];
  function histStart(id, trip) {
    const b = trip[0], f = lastForm || b.f;
    const list = store.get('hist', []);
    list.unshift({ id, at: Date.now(), title: [b.f.dep, ...trip.map((x) => x.f.arr)].join(' → '), reg: b.f.ac.reg, dep: b.depT.toISOString(), form: Object.fromEntries(FORM_KEYS.map((k) => [k, f[k]])), files: [] });
    const keep = list.slice(0, 25), drop = list.slice(25);
    store.set('hist', keep);
    if (drop.length && window.caches) caches.open(HIST_CACHE).then(async (c) => { for (const e of drop) for (const n of e.files) await c.delete(`hist/${e.id}/${encodeURIComponent(n)}`); }).catch(() => {});
  }
  async function histSave(id, name, blob) {
    try {
      if (window.caches) await (await caches.open(HIST_CACHE)).put(`hist/${id}/${encodeURIComponent(name)}`, new Response(blob));
      const list = store.get('hist', []), e = list.find((x) => x.id === id);
      if (e && !e.files.includes(name)) { e.files.push(name); store.set('hist', list); }
    } catch (e) { console.warn('historique', e); }
  }
  // ---- nettoyage du stockage de l'appareil (localStorage et caches qui grossissent au fil des navs)
  // listes cochées « check.<immat>.<terrain>.<AAAA-MM-JJ> » de plus de 30 jours -> supprimées
  const oldChecks = (keys, now = Date.now()) => keys.filter((k) => { const m = /^aww\.prep2\.check\..*\.(\d{4}-\d{2}-\d{2})$/.exec(k); return m && now - Date.parse(m[1]) > 30 * 864e5; });
  console.assert(JSON.stringify(oldChecks(['aww.prep2.check.F-HAFF.LFBP.2026-09-01', 'aww.prep2.check.F-HAFF.LFBP.2026-11-25', 'aww.prep2.form'], Date.parse('2026-11-26'))) === '["aww.prep2.check.F-HAFF.LFBP.2026-09-01"]', 'oldChecks');
  async function cleanStorage() {
    try {
      const keys = []; for (let i = 0; i < localStorage.length; i++) keys.push(localStorage.key(i));
      oldChecks(keys).forEach((k) => localStorage.removeItem(k));
      const snaps = store.get('snaps', {}), seen = store.get('remindSeen', {});   // rappels déjà vus d'une nav qui n'existe plus
      store.set('remindSeen', Object.fromEntries(Object.entries(seen).filter(([k]) => k in snaps)));
    } catch (e) { console.warn('nettoyage localStorage', e); }
    if (!window.caches) return;
    try {   // fichiers d'historique dont la préparation a été retirée de la liste
      const ids = new Set(store.get('hist', []).map((e) => String(e.id))), c = await caches.open(HIST_CACHE);
      for (const r of await c.keys()) { const m = /\/hist\/([^/]+)\//.exec(new URL(r.url).pathname); if (m && !ids.has(m[1])) await c.delete(r); }
    } catch (e) { console.warn('nettoyage historique', e); }
    try {   // VAC gardées hors ligne : les 40 dernières suffisent (ordre d'ajout)
      const c = await caches.open('aww-offline-vac'), k = await c.keys();
      for (const r of k.slice(0, Math.max(0, k.length - 40))) await c.delete(r);
    } catch (e) { console.warn('nettoyage VAC', e); }
  }
  setTimeout(cleanStorage, 20000);
  async function histFile(id, name) {
    const r = window.caches && await (await caches.open(HIST_CACHE)).match(`hist/${id}/${encodeURIComponent(name)}`);
    if (!r) { alert('Fichier non disponible sur cet appareil.'); return; }
    const blob = await r.blob();
    if (/\.pdf$/.test(name)) window.open(URL.createObjectURL(new Blob([blob], { type: 'application/pdf' })), '_blank');
    else download(blob, name);
  }
  function redo(e) {   // reprendre une préparation gardée sur l'appareil
    store.set('form', e.form); openForm();
    if (e.form.time && new Date(e.form.time) > new Date()) $('#pf-time').value = e.form.time;
    ['exit', 'entry'].forEach((k) => setTimeout(() => { const el = $('#pf-' + k); if (el && [...el.options].some((o) => o.value === e.form[k])) el.value = e.form[k]; }, 600));
  }
  async function histDel(e) {   // retire cette préparation et ses fichiers
    if (window.caches) { const c = await caches.open(HIST_CACHE); for (const n of e.files) await c.delete(`hist/${e.id}/${encodeURIComponent(n)}`); }
    store.set('hist', store.get('hist', []).filter((h) => h.id !== e.id));
  }
  window.AWW_PILOTE = { histFile, histDel, redo, addLog };   // écran Moi du nouveau graphisme (redesign/moi.js)
  function showHistory() {
    const list = store.get('hist', []);
    A.showPanel('Historique des préparations', list.length ? list.map((e, i) => `
      <div class="hist">
        <div><b>${esc(e.title)}</b> · ${esc(e.reg)}</div>
        <div class="meta">Vol du ${esc(new Date(e.dep).toLocaleString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }))} · préparé le ${esc(new Date(e.at).toLocaleString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }))}</div>
        <div class="row">${e.files.map((n, j) => `<button class="btn" data-hf="${i}:${j}">${/\.pdf$/.test(n) ? '📄 PDF' : '📊 Excel'}${e.files.filter((x) => x.slice(-4) === n.slice(-4)).length > 1 ? ' ' + esc(n.split('_')[2] || '') : ''}</button>`).join('')}
          <button class="btn" data-redo="${i}">Refaire</button><button class="btn" data-del="${i}" title="Retirer ce vol de l'historique">Supprimer</button></div>
      </div>`).join('') + '<p class="meta small-print">Conservé sur cet appareil (25 dernières préparations).</p>' : '<p class="meta">Aucune préparation enregistrée : l\'historique se remplit à chaque génération de PDF ou de log Excel.</p>');
    const body = document.getElementById('detail-body');
    body.querySelectorAll('[data-hf]').forEach((x) => x.addEventListener('click', () => { const [i, j] = x.dataset.hf.split(':').map(Number); histFile(list[i].id, list[i].files[j]); }));
    body.querySelectorAll('[data-redo]').forEach((x) => x.addEventListener('click', () => redo(list[+x.dataset.redo])));
    body.querySelectorAll('[data-del]').forEach((x) => x.addEventListener('click', async () => {
      await histDel(list[+x.dataset.del]); showHistory();
    }));
  }
  if ($('#btn-hist')) $('#btn-hist').addEventListener('click', showHistory);

  // ---------------------------------------------------------------- partage d'une préparation par lien (sans le nom du pilote)
  const SHARE_KEYS = FORM_KEYS.filter((k) => k !== 'pil');
  const b64e = (s) => btoa(unescape(encodeURIComponent(s))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const b64d = (s) => decodeURIComponent(escape(atob(s.replace(/-/g, '+').replace(/_/g, '/'))));
  function shareUrl(f) {
    const o = {};
    SHARE_KEYS.forEach((k) => { if (f[k] !== undefined && f[k] !== '' && f[k] !== null) o[k] = f[k]; });
    if (f.time) o.time = new Date(f.time).toISOString();
    const cfg = window.AWW_CONFIG || {};
    const base = A.IS_EXT || !/^https?:/.test(location.protocol) ? (cfg.liveUrl || '').replace(/\/?$/, '/') + 'map.html' : location.origin + location.pathname;
    return `${base}#vol=${b64e(JSON.stringify(o))}`;
  }
  async function shareFlight(sfx) {
    if (!lastForm) return;
    const url = shareUrl(lastForm), f = lastForm;
    const title = `Vol ${f.dep} → ${[f.arr, ...(f.stages || '').split(/\s+/).filter(Boolean)].join(' → ')} (${f.reg})`;
    let done = '';
    if (navigator.share && /Mobi|iPad|Android/i.test(navigator.userAgent)) { try { await navigator.share({ title, url }); done = 'Lien partagé.'; } catch { /* annulé */ } }
    if (!done) { try { await navigator.clipboard.writeText(url); done = 'Lien copié : colle-le dans un message (WhatsApp, e-mail…).'; } catch { done = 'Copie le lien ci-dessous :'; } }
    const box = document.createElement('div'); box.className = 'okk';
    box.innerHTML = `🔗 ${esc(done)}<input readonly value="${esc(url)}" style="width:100%;margin-top:4px"><span class="meta">Le lien ouvre la même préparation (route, avion, heure, masses) et relance le calcul avec les données du moment. Le nom du pilote n'y figure pas.</span>`;
    box.querySelector('input').addEventListener('click', (e) => e.target.select());   // pas de onclick en ligne : bloqué dans l'extension Chrome
    const btn = $('#pf-share' + sfx); btn.closest('.row').after(box);
  }
  // Ouverture d'un lien partagé : #vol=...
  function openShared() {
    const m = /^#vol=([A-Za-z0-9_-]+)/.exec(location.hash); if (!m) return;
    let o; try { o = JSON.parse(b64d(m[1])); } catch (e) { console.warn('lien de vol illisible', e); return; }
    history.replaceState(null, '', location.pathname + location.search);
    // le lien vient de l'extérieur : nombres en nombres, textes limités aux caractères d'une route (pas de HTML)
    const NUM = ['regime', 'ft', 'res', 'm1', 'm2', 'm3', 'm4', 'fuel', 'aux', 'cor', 'empty', 'turn', 'share', 'wxres', 'fuelPrice', 'ldur', 'lrad'], BOOL = ['refuel', 'rt', 'local'];
    const safe = (k, v) => NUM.includes(k) ? Math.min(Math.max(0, Number(v) || 0), 1e5) : BOOL.includes(k) ? v === true || v === 'true' : String(v).replace(/[^A-Za-z0-9 ./+:-]/g, '').slice(0, 120);
    console.assert(safe('local', false) === false && safe('rt', 'true') === true && safe('stload', 'LFCH:0/0/15') === 'LFCH:0/0/15' && safe('m1', -300) === 0 && safe('ft', 12000) === 12000 && safe('dep', '<b>LFBP') === 'bLFBP', 'lien de vol : types');
    const clean = Object.fromEntries(SHARE_KEYS.filter((k) => k in o && k !== 'time').map((k) => [k, safe(k, o[k])]));
    store.set('form', { ...store.get('form', {}), ...clean });
    openForm();
    const t = o.time ? new Date(o.time) : null;
    if (t && !isNaN(t)) $('#pf-time').value = localInput(t > new Date(Date.now() - 3600e3) ? t : (() => { const n = new Date(Date.now() + 3600e3); n.setMinutes(0, 0, 0); return n; })());
    $('#pf-prog').textContent = 'Préparation reçue par lien : calcul en cours…';
    setTimeout(() => {
      ['exit', 'entry'].forEach((k) => { const el = $('#pf-' + k); if (el && o[k] && [...el.options].some((x) => x.value === o[k])) el.value = o[k]; });
      run(false);
    }, 900);
  }
  // après tous les fichiers de la préparation, dont les écrans du nouveau graphisme : ouvert trop tôt, le vol partagé gardait l'ancien formulaire
  setTimeout(() => { if (window.AWW_loadPrep) window.AWW_loadPrep().then(openShared, openShared); else openShared(); }, 300);

  A.prepCalc = { legsPlan, climbExtra, massBalance, fuelLines, outsideHours, fuelAt };   // pour le vol de référence de tests/test_site.js
  // outils repris par prep-coupes.js, prep-envol.js et prep-docs.js (chargés juste après) ; VAC est chargé plus tard, d'où une fonction
  Object.assign(PV, {
    adCheck, avecAvion, cgSvg, finalRes, massBalance, nightAt, recentAlerts, redo, rwyLength, localInput, shiftDay,   // redesign/preparer.js, redesign/ou.js
    $, airfieldPhoto, alertsOf, pdfAlerts, pdfVerdictAlerts, bearing, sourcesOf, callPoints, CHECK_ITEMS, checkKey, deadReckoning, destPt, distNm, diversions, download, esc, fuelLines, glideGaps, hhmm, histSave, icaoRoute, inPoly, isGrass, landmarksOf, latin, loadMargins, MODELS, MOUNTAIN_RULES, omFetch, parseAlt, pnrEtp, polyRouteDist, r3, rad, radioCard, resolvePt, routeDist, routeMarks, routePosAt, semiCircular, store, sunTimes, tafGroups, TAXI_L, tripCost, turnBacks, utc, vacAt, verdict, vfrOf, WXCOL, WXTXT, zoneCross,
    vac: () => VAC,
  });
})();
