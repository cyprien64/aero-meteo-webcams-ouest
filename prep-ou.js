/* Préparation de vol — « Où voler ? » et mode entraînement.
 * Chargé après prepavol.js (extras.js), dont il reprend les outils par AWW.prep (PV). Ce qui vit dans un autre fichier s'appelle par PV.nom, au moment de l'appel. */
(() => {
  'use strict';
  const A = window.AWW, PV = A && A.prep;
  if (!PV) return;
  const {
    $, adH, adNear, bearing, destPt, distNm, esc, ETAT, inPoly, isGrass, loadAip, localInput, OM_TTL, omCache, omFetch, omSeen, outsideHours, parseAlt, r3,
    rad, roundHour, run, pisteMax, showForm, utc, vacAt, wxDays,
  } = PV;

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
  // points déjà reçus d'Open-Meteo pour « Où voler ? » (30 min, comme omCache) : changer l'heure, la durée ou un minimum ne redemande que les points nouveaux (#83)
  const wherePts = new Map(), whereKey = (p, days) => `${p[0].toFixed(3)},${p[1].toFixed(3)}|${days[0]}|${days[days.length - 1]}`;
  const whereSort = (idx, key, now) => { const vus = [], neufs = []; idx.forEach((i) => { const c = wherePts.get(key(i)); (c && now - c.t < OM_TTL ? vus : neufs).push(i); }); return [vus, neufs]; };
  console.assert((() => { wherePts.set('a', { t: 1000 }); wherePts.set('b', { t: 1000 - OM_TTL }); const r = JSON.stringify(whereSort([0, 1, 2], (i) => 'abc'[i], 2000)); wherePts.clear(); return r === '[[0],[1,2]]'; })(), 'whereSort : seuls les points absents ou de plus de 30 min sont redemandés');
  async function whereToFly(f, maxMin, say, choix = (l) => l.slice(0, 40)) {   // choix : terrains gardés parmi ceux à portée, du plus loin au plus proche (carte des possibles)
    if (f.inconnu) throw new Error(f.inconnu);
    const a0 = A.aptByIcao[f.dep]; if (!a0) throw new Error('Indique un terrain de départ connu.');
    const depT = new Date(f.time); if (isNaN(depT)) throw new Error('Heure de départ invalide.');
    say('Chargement des terrains et des zones…'); await loadAip();
    const maxNm = f.tas * Math.max(0, maxMin - 10) / 60, P0 = [+a0.la, +a0.lo];   // les 10 min de départ et d'arrivée comptent dans la durée choisie
    const cand = choix(A.APTS.filter((a) => /^LF[A-Z]{2}$/.test(a.icao) && a.icao !== f.dep && vacAt(a.icao)).map((a) => ({ a, d: distNm(P0, [+a.la, +a.lo]) }))
      .filter((x) => x.d >= 15 && x.d <= maxNm).sort((x, y) => y.d - x.d));   // 40 terrains : 80 points météo : Open-Meteo compte chaque point comme un appel
    if (!cand.length) throw new Error(`Aucun terrain avec VAC entre 15 et ${Math.round(maxNm)} NM.`);
    cand.forEach((x) => { x.min = x.d / f.tas * 60 + 10; x.eta = new Date(depT.getTime() + x.min * 6e4); x.mid = destPt(P0, bearing(P0, [+x.a.la, +x.a.lo]), x.d / 2); });
    say(`Météo sur ${cand.length} destinations…`);
    // prévision publiée des terrains (adwx.json) : arrivée = le terrain ; milieu = terrain le plus proche à moins de 20 NM ; le reste à Open-Meteo
    const near = (p) => { let best = null, bd = 20; for (const a of A.APTS) { if (!ETAT.ADWX || !ETAT.ADWX.data || !ETAT.ADWX.data[a.icao]) continue; const d = distNm(p, [+a.la, +a.lo]); if (d < bd) { bd = d; best = a; } } return best; };
    const pts = cand.flatMap((x) => [{ p: x.mid, at: new Date((depT.getTime() + x.eta.getTime()) / 2), ad: near(x.mid) }, { p: [+x.a.la, +x.a.lo], at: x.eta, ad: x.a }]);
    const W = new Array(pts.length), rest = [];
    const lvl = (h, k, elevFt) => PV.wxLevel({ T: h.temperature_2m[k], Td: h.dew_point_2m[k], low: h.cloud_cover_low[k], vis: h.visibility[k], rr: h.precipitation[k], wc: h.weather_code[k], gust: h.wind_gusts_10m[k], wspd: (h.wind_speed_10m || [])[k], wdir: (h.wind_direction_10m || [])[k], elevFt }, f.ft);
    pts.forEach((x, i) => { const h = x.ad && adH(x.ad.icao, x.at); if (h) W[i] = lvl(h, h.time.indexOf(roundHour(x.at)), +x.ad.elev || 0); else rest.push(i); });
    const days = wxDays(pts.map((x) => x.at));
    const cle = (k) => whereKey(pts[k].p, days), pose = (k, c) => { W[k] = lvl(c.h, c.h.time.indexOf(roundHour(pts[k].at)), c.elevFt); }, [vus, neufs] = whereSort(rest, cle, Date.now());
    vus.forEach((k) => { const c = wherePts.get(cle(k)); omSeen('', null, c.t, false); pose(k, c); });   // l'âge de la prévision reste celui de sa réception
    for (let i = 0; i < neufs.length; i += 100) {
      const ch = neufs.slice(i, i + 100).map((k) => pts[k]);
      const url = `https://api.open-meteo.com/v1/forecast?latitude=${ch.map((x) => x.p[0].toFixed(3)).join(',')}&longitude=${ch.map((x) => x.p[1].toFixed(3)).join(',')}`
        + `&hourly=temperature_2m,dew_point_2m,cloud_cover_low,visibility,precipitation,weather_code,wind_gusts_10m,wind_speed_10m,wind_direction_10m&wind_speed_unit=kn&timezone=UTC&start_date=${days[0]}&end_date=${days[days.length - 1]}`;
      let d = await omFetch(url).catch(() => null);
      // secours : terrain publié le plus proche (40 NM), sinon « météo inconnue » comptée comme marginale
      if (!d) { ch.forEach((x, j) => { const n = adNear(x.p, x.at, 40); W[neufs[i + j]] = n ? lvl(n.h, n.k, n.elevFt) : { level: 1, unknown: true, why: ['météo inconnue (service météo indisponible)'] }; }); continue; }
      if (!Array.isArray(d)) d = [d];
      const t = (omCache.get(url) || { t: Date.now() }).t; if (wherePts.size > 600) wherePts.clear();
      ch.forEach((x, j) => { const k = neufs[i + j], c = { h: d[j].hourly, elevFt: Math.round((d[j].elevation || 0) * 3.281), t }; if (c.h.visibility.some((v) => v != null)) wherePts.set(cle(k), c); pose(k, c); });   // prévision vide : jamais gardée, redemandée à la recherche suivante
    }
    const pz = ((ETAT.ZONES && ETAT.ZONES.data) || []).filter((z) => z.type === 'P' && (parseAlt(z.lower) ?? 0) < f.ft);
    const mins = A.store.get('minima', {}), minsSet = ['ceil', 'vis', 'wind', 'xw'].some((k) => mins[k] !== '' && mins[k] != null);
    cand.forEach((x, i) => {
      x.wm = W[2 * i]; x.wa = W[2 * i + 1];
      const e = (A.escaleOf && A.escaleOf(x.a.icao)) || {};
      x.mins = minsSet ? whereMinima(x, mins, (e.qfu || []).map(Number).filter((q) => q > 0)) : [];
      const line = Array.from({ length: Math.ceil(x.d / 2) + 1 }, (_, k) => destPt(P0, bearing(P0, [+x.a.la, +x.a.lo]), Math.min(x.d, k * 2)));
      x.pz = pz.find((z) => line.some((p) => inPoly(p, z.poly)));
      x.closed = outsideHours(vacAt(x.a.icao), x.eta); x.rwy = PV.adCheck(x.a.icao, f.T); x.fee = A.feeFor ? A.feeFor(x.a.icao) : null; x.piste = pisteMax(vacAt(x.a.icao)).lda; x.herbe = isGrass(vacAt(x.a.icao));
      x.score = whereScore(x);
      // temps d'aller avec le vent prévu au milieu de la route (composante de face), s'il est connu
      if (x.wm && Number.isFinite(x.wm.wspd) && Number.isFinite(x.wm.wdir)) x.min = whereMin(x.d, f.tas, x.wm.wspd, x.wm.wdir, bearing(P0, [+x.a.la, +x.a.lo]));
    });
    const keep = cand.filter((x) => x.min <= maxMin);
    if (!keep.length) throw new Error(`Aucun terrain à moins de ${maxMin} min avec le vent prévu.`);
    keep.sort((x, y) => x.score - y.score || y.d - x.d);
    const dot = (l) => `<span style="color:${PV.WXCOL[l.level]}">●</span>`;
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
    const cand = A.APTS.filter((a) => a.icao.startsWith('LF') && a.icao !== dep && ETAT.VAC && ETAT.VAC.data && ETAT.VAC.data[a.icao]).map((a) => ({ a, d: distNm([a0.la, a0.lo], [a.la, a.lo]) })).filter((x) => x.d >= 35 && x.d <= 80);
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
      const b = ETAT.lastTrip && ETAT.lastTrip[0]; if (!b) return;
      const lg = b.legs[0], ref = { rm: lg.tm, dist: lg.dist, cm: lg.hm, min: b.totMin, fuel: b.totFuel, safe: lg.safe ? lg.safe.alt : null };
      const tol = { rm: 5, dist: 2, cm: 5, min: 3, fuel: 3, safe: 200 }, ang = (x, y) => Math.abs(((x - y + 540) % 360) - 180);
      const rows = F.map(([k, l]) => { const m = mine[k], r = ref[k]; if (r == null) return null; const e = m == null ? null : (k === 'rm' || k === 'cm' ? ang(m, r) : Math.abs(m - r));
        return `<tr><td style="text-align:left">${l}</td><td>${m ?? '–'}</td><td>${k === 'rm' || k === 'cm' ? r3(r) : Math.round(r)}</td><td>${e == null ? '–' : e <= tol[k] ? '✅' : `❌ (${Math.round(e)})`}</td></tr>`; }).filter(Boolean);
      const ok = F.filter(([k]) => mine[k] != null && ref[k] != null && (k === 'rm' || k === 'cm' ? ang(mine[k], ref[k]) : Math.abs(mine[k] - ref[k])) <= tol[k]).length;
      $('#pf-out').insertAdjacentHTML('afterbegin', `<h4>Résultat de l'exercice : ${ok}/${F.length}</h4><table class="legs"><tr><th>Valeur</th><th>Toi</th><th>Calcul</th><th>Écart</th></tr>${rows.join('')}</table>
        <p class="meta">Tolérances : ±5° pour la route et le cap, ±2 NM, ±3 min, ±3 L, ±200 ft. Temps et carburant du site : roulage, montée et vent prévu compris.</p>`);
    });
  }

  Object.assign(PV, {
    trainingStart, wherePts, whereToFly,
  });
})();
