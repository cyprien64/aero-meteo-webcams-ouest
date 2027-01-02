/* Préparation de vol — altitude optimale, vent traversier, repères, estime, déroutement, centrage, règles, coût, radio, créneaux, plan B.
 * Chargé après prepavol.js (extras.js), dont il reprend les outils par AWW.prep (PV). Ce qui vit dans un autre fichier s'appelle par PV.nom, au moment de l'appel. */
(() => {
  'use strict';
  const A = window.AWW, PV = A && A.prep;
  if (!PV) return;
  const {
    $, adwxHourly, bearing, buildTrip, climbExtra, destPt, distNm, esc, ETAT, FLEET, fuelAt, hhmm, inPoly, isAgl, legMinutes, omFetch, outsideHours,
    parseAlt, pobOf, polyRouteDist, r3, rad, readForm, regimeFor, roundHour, routeDist, run, runwayFor, semiOk, slotOverlap, store, sunTimes, TAXI_L, TYPES,
    utc, vacAt, windsAloft,
  } = PV;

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
    const lg = b.legs[i], end = acc + lg.dist, total = b.totDist, S = ETAT.SPECIAL || {}, ck = [];
    const smp = PV.routeSamples(b, 2).filter((x) => x.lg === lg);
    const prof = (b.profile || []).filter((p) => p.along >= acc - .5 && p.along <= end + .5);
    const groundIn = (poly) => Math.max(0, ...prof.filter((p) => inPoly(p.p, poly)).map((p) => p.ft));
    const lowGround = prof.length ? Math.min(...prof.map((p) => p.ft)) : 0;
    const band = (lo, up, why, hard, w, ph) => ck.push((a) => (a >= lo && a <= up ? { why, hard, w, ph } : null));
    if (lg.safe) band(-1e9, lg.safe.alt - 1, `relief ${lg.safe.terrain} ft (+${lg.safe.marge} ft${lg.safe.nuit ? ' de nuit' : ''}${lg.safe.perte ? `, +${lg.safe.perte} ft altimètre` : ''})`, true, 1e5);   // le relief passe avant tout le reste
    // montée (~400 ft/NM depuis le départ) et descente (~300 ft/NM, 3°, jusqu'à l'arrivée) ; 1500-2000 ft (intégration) toujours possibles
    const arr = b.legs[b.legs.length - 1].to, ae = A.aptByIcao[arr] ? +A.aptByIcao[arr].elev || 0 : 0;
    band(Math.max(2000, (b.depElev || 0) + 1000 + 400 * end) + 1, 1e9, `montée trop courte depuis ${b.legs[0].from}`, true, 0, true);
    band(Math.max(2000, ae + 1000 + 300 * (total - acc)) + 1, 1e9, `descente trop courte vers ${arr}`, true, 0, true);
    const mt = b.mountain && b.mountain.legs.find((x) => x.lg === lg);
    if (mt) band(-1e9, mt.minAlt - 1, `crêtes ${mt.hi.ft} ft${mt.wind && mt.wind.spd >= 20 ? ` avec vent ${Math.round(mt.wind.spd)} kt (+2000 ft)` : ''}`, true, 1e5);
    for (const z of PV.parcsDe(b, lg)) if (!z.flou && z.need != null) band(-1e9, z.need - 1, `${z.n} (${z.ft} ft au-dessus du sol)`, true);
    for (const z of S.zsm || []) if (smp.some((x) => inPoly(x.p, z.poly))) band(-1e9, z.ft - 1, `ZSM gypaète ${z.name} (survol au-dessus de ${z.ft} ft)`, true);
    for (const a of S.act || []) if (Math.min(...smp.filter((x) => x.along > 8 && x.along < total - 8).map((x) => distNm(x.p, [a.la, a.lo]))) <= 3) { const up = /^FL/.test(a.upper) ? +a.upper.replace(/\D/g, '') * 100 : parseInt(a.upper, 10) + (/ASFC|AGL/i.test(a.upper) ? groundIn([[a.la - .05, a.lo - .07], [a.la + .05, a.lo - .07], [a.la + .05, a.lo + .07], [a.la - .05, a.lo + .07]]) : 0); if (up) band(0, up + 500, `${a.kind} ${a.name} (jusqu'à ${a.upper})`, false); }
    // espaces contrôlés (classe A interdite au VFR, C / D / CTR sur clairance), hors 8 NM autour du départ et de l'arrivée de l'étape
    for (const s of (ETAT.ASP && ETAT.ASP.data) || []) {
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
    ck.push((a) => { for (const c of cols) { const v = PV.grametAt(c, a); if (v && v.cc >= 50) return { why: v.T <= 0 && v.T >= -15 ? 'givrage (GRAMET)' : 'dans les nuages (GRAMET)', hard: true }; } return null; });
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
    const D = ETAT.LANDM || { towns: [], mw: {}, rv: {}, lk: [] };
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
    const D = ETAT.LANDM || { towns: [] }, a = b.pts[0], z = b.pts[b.pts.length - 1], tot = distNm(a, z);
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
      const f = readForm(), b0 = ETAT.lastTrip && ETAT.lastTrip[0]; if (!b0) { prog.textContent = 'Calcule d\'abord la route.'; return; }
      const L0 = landmarkRoute(b0, 12, 6), variants = [['Directe', { ...f, wps: '', avoid: 'p+rtba', stages: '', rt: false }], ['VFR facile', { ...f, wps: '', avoid: 'easy', stages: '', rt: false }]];
      if (L0.length) variants.push(['Par repères', { ...f, wps: L0.map((c) => c.tok).join(' '), avoid: 'p+rtba', stages: '', rt: false, exit: 'none', entry: 'auto' }]);
      const res = [[ETAT.lastTrip.length > 1 ? 'Préparée (1re étape)' : 'Préparée', f, b0]];   // la route du formulaire (personnalisée ou non), déjà calculée
      for (const [n, fv] of variants) { prog.textContent = `Comparaison des routes : ${n}…`; const t = await buildTrip(fv); res.push([n, fv, t[0]]); }
      const row = (l, f2) => `<tr><td style="text-align:left">${l}</td>${res.map(([, , b]) => `<td>${f2(b)}</td>`).join('')}</tr>`;
      $('#pf-out').insertAdjacentHTML('afterbegin', `<h4>Comparaison des routes</h4><table class="legs"><tr><th></th>${res.map(([n]) => `<th>${esc(n)}</th>`).join('')}</tr>
        ${row('Distance', (b) => b.totDist.toFixed(0) + ' NM')}${row('Temps', (b) => hhmm(b.totMin))}${row('Carburant', (b) => b.totFuel + ' L')}
        ${row('Espaces traversés à l\'altitude prévue', (b) => (b.vprofile ? b.vprofile.conflicts.length : '?'))}${row('Zones R / D / ZRT traversées', (b) => b.zones.filter((x) => x.crossed && x.below && x.z.type !== 'P').length)}
        ${row('Relief max', (b) => (b.vprofile ? b.vprofile.maxTer + ' ft' : '?'))}${row('Plus loin d\'un terrain', (b) => Math.max(...diversions(b).map((x) => x.worst.d)).toFixed(0) + ' NM')}
        ${row('Branches sans altitude possible', (b) => (b.optAlt ? b.optAlt.plan.filter((c) => c.hard.length).length : '?'))}
        ${row('Vent moyen dans l\'axe', (b) => { const h = meanHead(b); return h == null ? '?' : h >= 0 ? `face ${h} kt` : `arrière ${-h} kt`; })}
        ${row('Météo de route (modèle)', (b) => (b.wxRoute && b.wxRoute.pts ? `<span style="color:${PV.WXCOL[b.wxRoute.worst]}">${PV.WXTXT[b.wxRoute.worst]}</span>` : '?'))}
        ${row('Alertes bloquantes (⛔) / autres', (b) => { const al = PV.alertsOf(b), k = al.filter((x) => x.startsWith('⛔')).length; return `${k} / ${al.length - k}`; })}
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
      const glide = lg.safe ? Math.max(0, ((lg.ft || b.f.ft) - lg.safe.terrain) * finesse / 6076) : null;
      return { lg, list: [...near.values()].filter((x) => x.a.icao !== lg.from && x.a.icao !== lg.to).sort((x, y) => x.along - y.along), worst, glide };
    });
  }
  // météo d'un terrain de déroutement à l'heure où l'on passe à côté (10)
  function divWx(b, t) {
    const pt = b.dayWx && b.dayWx.pts.find((x) => x.id === t.a.icao); if (!pt) return null;
    const lgStart = b.legs.slice(0, b.legs.indexOf(t.lg)).reduce((s, l) => s + l.dist, 0);
    return PV.wxAt(pt, PV.routePosAt(b, lgStart + t.along).at);
  }
  // Ce qui ne va pas (why) et ce qui n'a pas pu être contrôlé (doute) sont rendus à part : un terrain n'est jamais « bon » par silence
  // aller tout droit vers le terrain a depuis le mille nm de la route ; dec : départ décalé de tant de ms (aussi : redesign/portes.js)
  // litres brûlés après m NM : le roulage et la montée d'une branche sont comptés dès son début, jamais étalés dessus
  function brules(b, m) { let s = 0, a = 0; b.legs.forEach((l, i) => { if (i && m <= a) return; const cr = Math.min(l.fuel, Math.round(Math.round(l.dist / l.gs * 60) * b.f.ff / 60)); s += l.fuel - cr + cr * Math.max(0, Math.min(1, (m - a) / l.dist)); a += l.dist; }); return s; }
  console.assert(((b) => brules(b, 0) === 6 && brules(b, 50) === 21 && brules(b, 100) === 36 && brules(b, 150) === 53)({ f: { ff: 30 }, legs: [{ dist: 100, gs: 100, fuel: 36 }, { dist: 100, gs: 100, fuel: 32 }] }), 'brules : roulage et montée comptés dès le départ');
  // ici : heure déjà connue à cet endroit (redesign/portes.js) ; sans elle, celle de la route
  function versTerrain(b, a, nm, ou, ici = null) {
    const pl = (x) => [+x.la, +x.lo];
    const q = PV.routePosAt(b, nm), lg = b.legs[PV.routeDist(q.p, b.pts).leg] || b.legs[b.legs.length - 1], d = distNm(q.p, pl(a)), tc = PV.bearing(q.p, pl(a)), min = Math.round(PV.legMinutes(d, tc, lg.wind, b.f.tas)) + 2, L = Math.round(min * b.f.ff / 60) + 2;   // + 2 min et + 2 L : comme le dégagement de la préparation
    const at = new Date((ici == null ? +q.at : ici) + min * 6e4), j = PV.jugeTerrain(b, a, at), why = [...j.why], doute = [], reste = Math.floor(b.loaded - brules(b, nm) - L), nu = PV.nightAt(at, ...pl(a));
    const P = ((ETAT.ZONES && ETAT.ZONES.data) || []).filter((z) => z.type === 'P' && polyRouteDist(z.poly, [q.p, pl(a)]) === 0);   // à toute altitude : un déroutement descend
    if (P.length) why.push(`zone interdite sur la route directe, à contourner : ${P.map((z) => `${z.id} ${z.name} (${z.lower} – ${z.upper})`).join(', ')}`);
    if (!((ETAT.ZONES && ETAT.ZONES.data) || []).length) doute.push('zones interdites'); if (!vacAt(a.icao)) doute.push('VAC');
    if (reste < b.resFuel) why.push(`tu arriverais sous ta réserve (${reste} L pour ${b.resFuel} L)`);
    if (!(((A.NOTAM || {}).ad || {})[a.icao] || []).length && !A.notamAsked(a.icao)) doute.push('NOTAM');
    if (!j.good.includes('TAF correct') && !why.includes('TAF défavorable')) doute.push('météo'); if (!j.len) doute.push('longueur de piste'); if (nu && nu.dark) doute.push('vol de nuit autorisé'); doute.push('relief et autres zones');
    return { a, ou, nm, d, cap: b.varKnown === false ? null : (tc - b.varDeg + 360) % 360, min, L, reste, at, len: j.len, why, doute };
  }
  // ---------- plan B : deux terrains prêts avant de partir, un vers le milieu de la route, un près de l'arrivée (le dégagement choisi passe devant).
  function deroutements(b) {
    const pl = (a) => [+a.la, +a.lo], tot = b.totDist, fiche = (a, nm, ou) => versTerrain(b, a, nm, ou);
    const hors = [b.f.dep, b.f.arr, b.f.alt], V = A.APTS.filter((a) => /^LF/.test(a.icao) && !hors.includes(a.icao) && vacAt(a.icao)).map((a) => ({ a, r: PV.routeDist(pl(a), b.pts) })).filter(({ r }) => r.d <= 15 && r.along > tot * .15 && r.along < tot * .85)
      .map(({ a, r }) => { const x = fiche(a, r.along, 'route'); return { x, n: x.why.length * 100 + x.doute.length * 10 + x.d * 2 + Math.abs(r.along - tot / 2) / tot * 40 }; }).sort((p, q) => p.n - q.n);
    // rien de bon le long de la route : le demi-tour vers le départ est comparé aussi
    const dm = A.aptByIcao[b.f.dep], tour = dm && vacAt(b.f.dep) && b.f.dep !== b.f.arr && b.f.dep !== b.f.alt ? fiche(dm, tot / 2, 'demi-tour') : null, n = (x) => (x ? x.why.length * 100 + x.doute.length : Infinity), un = n(V[0] && V[0].x) < 100 || n(tour) >= n(V[0] && V[0].x) ? V[0] && V[0].x : tour, choisi = b.f.alt && A.aptByIcao[b.f.alt], B = choisi ? [choisi] : PV.bestAlternates(b).map((x) => x.a).filter((a) => !un || a.icao !== un.a.icao);
    return [un, B[0] && fiche(B[0], tot, 'arrivee')].filter(Boolean);
  }
  function diversionsHtml(b) {
    const dv = diversions(b);
    let ok = 0, all = 0;
    const tag = (x, t) => { const w = divWx(b, { ...t, lg: x.lg }); if (!w) return ''; all++; if (w.lv < 2) ok++;
      return ` <span title="${esc(PV.WXTXT[w.lv])}${w.why.length ? ' : ' + esc(w.why.join(', ')) : ''}" style="color:${PV.WXCOL[w.lv]}">●</span>`; };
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
    const border = trip.map(PV.borderInfo).find(Boolean), water = trip.map(PV.waterOf).filter(Boolean), night = trip.some((b) => b.night && (b.night.late || b.night.firstDark || b.night.early));
    const corse = ids.filter((id) => /^LFK/.test(id)), paris = trip.some((b) => PV.routeSamples(b, 5).some((x) => distNm(x.p, PARIS) < 40)), mount = trip.some((b) => b.mountain);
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
    return !PV.borderInfo(b) && k.includes('Corse') && k.includes('Gilets') && /conseillé/.test(r.find((x) => x.k === 'Plan de vol').txt) && !k.includes('Région parisienne') && k.includes('Documents à bord');
  })(), 'travelRules Nice → Ajaccio');
  function rulesHtml(trip) {
    const R = travelRules(trip); if (!R.length) return '';
    return `<details class="ad-sec"><summary><b>Règles du voyage</b> — ${R.length} point${R.length > 1 ? 's' : ''} (d'après la route ; la réglementation publiée fait foi)</summary><ul class="rules">${R.map((r) => `<li><b>${esc(r.k)}</b> : ${esc(r.txt)}</li>`).join('')}</ul></details>`;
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
        tot += m; maxNeed = Math.max(maxNeed, Math.round(m * rg.ff / 60) + cl.fuel + Math.round(PV.finalRes(f.res, PV.isNightFlight(b.night)).min / 60 * rg.ff) + (b.altLeg ? Math.round(b.altLeg.min * rg.ff / 60) : 0));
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
    return `<details class="ad-sec"><summary><b>Coût du vol</b>${c.cost != null ? ` — ${c.cost} €` : ''}, comparaison des avions</summary>
      <p class="meta">${esc(trip[0].f.ac.reg)} : ${hhmm(c.min)} de vol${c.price ? ` × ${c.price} €/h` : ' (tarif horaire non renseigné)'}${c.fees ? ` + ${c.fees} € de taxes d'atterrissage` : ''} = <b>${c.cost != null ? c.cost + ' €' : '?'}</b>${c.cost != null && n > 1 ? `, soit <b>${Math.round(c.cost / n)} € par personne</b> (${n})` : ''}. Temps de vol estimé (hors roulage), taxes connues seulement.</p>
      ${best ? `<div class="okk">💶 Avion le moins cher pour ce vol : <b>${esc(best.ac.reg)}</b> (${esc(best.T.label)}) — ${hhmm(best.min)}, ${best.cost} €${c.cost != null && best.ac.reg !== trip[0].f.ac.baseReg ? `, soit ${c.cost - best.cost} € de moins` : ''}.</div>` : ''}
      <table class="legs"><tr><th>Avion</th><th>Temps</th><th>Coût</th><th>Possible ?</th></tr>
      ${c.cmp.map((x) => `<tr><td>${esc(x.ac.reg)} ${esc(x.T.label)}</td><td>${hhmm(x.min)}</td><td>${x.cost} €</td><td>${x.why.length ? '❌ ' + esc(x.why.join(', ')) : '✅'}</td></tr>`).join('')}</table>
      <p class="meta">Comparaison au régime le plus proche de ${trip[0].f.ft} ft, avec le vent prévu ; centrage et carburant disponible aux escales non vérifiés pour les autres avions.</p>
      ${costDetailHtml(trip)}</details>`;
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
      .map((sg) => { const entry = Math.max(0, sg.from - pad); return { sg, entry, nm: Math.max(0, entry - 5), at: PV.routePosAt(b, Math.max(0, entry - 5)).at }; });
  }
  function radioCard(b) {
    const f = b.f, reg = f.ac.reg, typ = f.T.label.replace(/^Robin /, '').split(/[ /]/)[0], pob = pobOf(f);
    const svc = (id) => { const l = ((vacAt(id) || {}).freqs || []).join(' | '), fr = (re) => { const m = l.match(re); return m ? m[1] : ''; };
      return { twr: fr(/TWR[^|]*?(\d{3}\.\d{2,3})/), gnd: fr(/(?:GND|SOL)[^|]*?(\d{3}\.\d{2,3})/), afis: fr(/AFIS[^|]*?(\d{3}\.\d{2,3})/), aa: fr(/A\/A[^|]*?(\d{3}\.\d{2,3})/) || '123.500', atis: /ATIS/.test(l) }; };
    const d = svc(f.dep), a = svc(f.arr), cd = cityOf(f.dep), ca = cityOf(f.arr), l0 = b.legs[0], lN = b.legs[b.legs.length - 1];
    const rows = [], add = (nm, phase, fq, msg) => rows.push({ nm, r: [`${phase} · ${utc(PV.routePosAt(b, Math.min(nm, b.totDist)).at)}`, fq, msg] });
    if (d.gnd || d.twr) add(0, 'Mise en route / roulage', `${d.gnd || d.twr}`, `${cd} ${d.gnd ? 'Sol' : 'Tour'}, ${reg}, ${typ}, ${pob} POB, au parking${d.atis ? ", avec l'information" : ''}, VFR à destination de ${ca}, demandons le roulage.`);
    else add(0, 'Roulage', d.afis || d.aa, `${cd} ${d.afis ? 'Info' : 'auto-information'}, ${reg}, ${typ}, roule vers le point d'arrêt piste ${b.depInfo.rw ? rwyNum(b.depInfo.rw.best.qfu) : '..'}${d.afis ? ', pour un vol VFR à destination de ' + ca : ''}.`);
    if (d.twr) add(0.5, 'Sortie', d.twr, `${cd} Tour, ${reg}, ${/^[A-Z]{1,3}-[A-Z]+/.test(l0.to) ? `au point ${l0.to}` : 'quittons la zone'}, ${f.ft} ft, quittons la fréquence.`);
    const seen = new Set(), smp = PV.routeSamples(b, 2);
    let acc = 0;
    b.legs.forEach((lg) => { lg.airspaces.filter((s) => s.call && s.freq && /TMA|CTR|CTA|SIV|RMZ|TMZ/.test(s.kind || '')).forEach((s) => {
      if (seen.has(s.call)) return; seen.add(s.call);
      const ent = (smp.find((x) => x.lg === lg && s.poly && inPoly(x.p, s.poly)) || { along: acc }).along;   // entrée dans l'espace ; appel 5 NM avant (SIV : à l'entrée)
      add(Math.max(lg.from === f.dep ? 1 : 0, ent - (/SIV/.test(s.kind) ? 0 : 5)), `En route (${s.name})`, String(s.freq).split(' / ')[0], `${s.call}, ${reg}, ${typ}, VFR de ${cd} à ${ca}, ${lg.from === f.dep ? 'au départ de ' + cd : 'à proximité de ' + lg.from}, ${f.ft} ft, transpondeur 7000, ${/SIV|INFO/i.test(s.call + s.kind) ? "demandons l'information de vol" : 'demandons le transit'}.`);
    }); acc += lg.dist; });
    callPoints(b).forEach((c) => add(c.nm, `Clairance ${c.sg.name} (vers ${c.nm.toFixed(0)} NM)`, String(c.sg.freq || 'voir carte').split(' / ')[0],
      `${reg}, ${typ}, ${pob} POB, VFR de ${cd} à ${ca}, à 5 NM de la limite de ${c.sg.name.replace(/ \(.\)$/, '')}, ${f.ft} ft, demandons le transit (entrée vers ${c.entry.toFixed(0)} NM).`));
    const ap = PV.arrivalPlan(b), qfu = b.arrInfo.rw ? rwyNum(b.arrInfo.rw.best.qfu) : '..', main = /droite/.test(ap.side) ? ' main droite' : /gauche/.test(ap.side) ? ' main gauche' : '';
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
      H = Object.fromEntries(ids.map((id) => [id, adwxHourly(ETAT.ADWX, id)]));
      if (!ids.every((id) => H[id])) throw e;
      H._fallback = true;
    }
    const week = slotWeek(b0, bN, H, nd, trip, true);
    if (!week.length) return null;
    const d0 = week.find((w) => w.day.toDateString() === b0.depT.toDateString()) || { slots: [], best: null };   // jour du vol
    const stages = trip.length > 1 ? trip.map((b) => ({ b, week: slotWeek(b, b, H, nd, [b], false) })) : null;
    return { slots: d0.slots, best: d0.best, week, bestDay: week.slice().sort((x, y) => x.best.score - y.best.score)[0], stages, fallback: !!H._fallback };
  }
  // heure limite de départ : la plus tôt de ce que le site sait (arriver de jour ; première heure défavorable aux terrains ou sur une zone). Le carburant n'en dépend pas : écrit à part.
  // S : [[décalage de l'étape en ms, créneaux du jour]] ; un créneau où manque une valeur (vent, rafales, visibilité, pluie, température) ne prouve rien : « météo » reste à vérifier
  function limite(trip, S = creneauxDuJour(trip)) {
    const dep = +trip[0].depT, L = [], doute = new Set(), nuit = /avant le jour|arrivée de nuit/, h = (t) => new Date(t).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }).replace(':', ' h ');
    let jusqu = Infinity;
    trip.forEach((b) => { const n = b.night; if (!n) doute.add('nuit'); else if (!n.late && !n.early && !n.firstDark) L.push({ t: dep + (n.latestDep - b.depT), why: `pour arriver de jour à ${b.f.arr}` });
      if ((b.rtba || []).length && !b.azbaKnown) doute.add('AZBA'); });
    if (!S.length) doute.add('météo');
    for (const [dec, sl] of S) {
      const C = sl.map((s) => ({ t: +s.t0 - dec, why: s.why.filter((w) => !nuit.test(w)), nu: [s.p, s.q].some((x) => ['ws', 'wd', 'g', 'vis', 'rr', 't', 'td'].some((k) => x[k] == null)) })).filter((s) => s.t > dep - 36e5), k = C.findIndex((s) => s.why.length);
      if (!C.length || C[0].t > dep) { doute.add('météo'); continue; }   // l'heure prévue n'est pas couverte
      if (C.slice(0, k < 0 ? C.length : k + 1).some((s) => s.nu)) doute.add('météo');
      if (k === 0) L.push({ t: dep, deja: true, why: C[0].why[0] }); else if (k > 0) L.push({ t: Math.max(dep, C[k - 1].t), why: `départ à ${h(C[k].t)} : ${C[k].why[0]}` }); else jusqu = Math.min(jusqu, C[C.length - 1].t);
    }
    const m = L.sort((x, y) => (y.deja ? 1 : 0) - (x.deja ? 1 : 0) || x.t - y.t)[0] || null;
    return { at: m && !m.deja ? new Date(m.t) : null, deja: !!(m && m.deja), why: m ? m.why : '', doute: [...doute], jusqu: m && !m.deja && jusqu < m.t ? new Date(jusqu) : null, heure: m && !m.deja ? h(m.t) : '', nuit: trip.filter(({ night: n }) => n && (n.late || n.early || n.firstDark)).map((b) => `${b.f.dep} → ${b.f.arr}`) };
  }
  function creneauxDuJour(trip) {
    const S = trip[0].slots; if (!S) return [];
    return [[0, S.slots], ...(S.stages || []).map(({ b, week }) => [b.depT - trip[0].depT, (week.find((w) => w.day.toDateString() === b.depT.toDateString()) || { slots: [] }).slots])];
  }
  console.assert((() => {
    const d = new Date(2026, 5, 10, 14, 20), H = 36e5, x = { ws: 5, wd: 270, g: 9, rr: 0, vis: 9999, t: 20, td: 8 }, b = { depT: d, f: { arr: 'LFBZ' }, night: { latestDep: new Date(+d + 5 * H) } }, c = (...w) => w.map((why, i) => ({ t0: new Date(2026, 5, 10, 14 + i), why: why ? [why] : [], p: x, q: x })), f = (S, t = [b]) => limite(t, S);
    const a = f([[0, c('', '', 'pluie 2 mm à l\'arrivée')]]), e = f([[0, c('', '')]]), g = f([[0, c('travers 22 kt au départ')]]), v = f([]), n = f([[0, c('', '')]], [{ ...b, night: null }]), z = f([[0, c('', 'pluie')]]), q = f([[0, [{ t0: new Date(2026, 5, 10, 14), why: [], p: { ...x, vis: null }, q: x }]]]);
    return a.at.getHours() === 15 && /^départ à 16 h 00 : pluie/.test(a.why) && +e.at === +d + 5 * H && e.jusqu.getHours() === 15 && /arriver de jour/.test(e.why) && !g.at && g.deja && v.doute[0] === 'météo' && !n.at && n.doute[0] === 'nuit' && +z.at === +d && q.doute[0] === 'météo' && !a.doute.length && !a.nuit.length
      && f([[0, c('', 'pluie')]], [{ ...b, night: { late: true } }]).nuit.length === 1 && f([[0, c('', '')]], [{ ...b, rtba: [{}], azbaKnown: false }]).doute[0] === 'AZBA' && f([[0, c('', '').map((s) => ({ ...s, p: { ...x, g: null } }))]]).doute[0] === 'météo';
  })(), 'limite : la plus tôt des limites, jamais inventée');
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

  Object.assign(PV, {
    altitudeCompare, callPoints, cgSvg, CHECK_ITEMS, checkHtml, checkKey, climatology, climHtml, compareRoutes, costCsv, costHtml, crossHtml, crossWinds,
    deroutements, versTerrain, brules, limite, deadReckoning, departureSlots, diversions, diversionsHtml, drHtml, landmarkHtml, landmarksHtml, landmarksOf, loadHtml, loadMargins, optAltHtml,
    optimalAltitudes, planBHtml, radioCard, radioHtml, rulesHtml, rwyNum, slotsHtml, tripCost,
  });
})();
