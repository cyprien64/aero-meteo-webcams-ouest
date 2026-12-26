/* Préparation de vol — météo le long de la route, confiance des modèles, météo de la journée et TAF lus.
 * Chargé après prepavol.js (extras.js), dont il reprend les outils par AWW.prep (PV). Ce qui vit dans un autre fichier s'appelle par PV.nom, au moment de l'appel. */
(() => {
  'use strict';
  const A = window.AWW, PV = A && A.prep;
  if (!PV) return;
  const {
    adH, adNear, destPt, esc, hhmm, legMinutes, metnoAt, omFetch, rad, roundHour, tafGroups, TAXI_L, utc,
  } = PV;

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
    trip.forEach((b) => PV.diversions(b).forEach((x) => x.list.slice(0, 4).forEach((t) => add(t.a.icao, t.a.icao, [+t.a.la, +t.a.lo], 'div'))));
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

  Object.assign(PV, {
    altCmpHtml, confHtml, dayAlerts, dayWx, ensembleProb, ensHtml, hLoc, legModelsHtml, modelConfidence, MODELS, pnrEtp, pnrHtml, routePosAt, routeWeather,
    tafHtml, vacLinks, wxAt, WXCOL, wxLevel, wxStripHtml, WXTXT,
  });
})();
