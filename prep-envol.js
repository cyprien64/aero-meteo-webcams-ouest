/* Préparation de vol — mode en vol : position GPS de la tablette sur la route, écart, prochain point, carburant.
 * Chargé après prepavol.js et prep-coupes.js (extras.js), dont il reprend les outils par AWW.prep (PV). */
(() => {
  'use strict';
  const A = window.AWW, PV = A && A.prep;
  if (!PV) return;
  const { map } = A;
  const { bearing, cutSvg, destPt, distNm, esc, hhmm, isGrass, parseAlt, r3, routeDist, TAXI_L, utc, vacAt } = PV;

  // ================================================================== mode en vol (10) : position GPS de la tablette sur la route
  let fm = null;
  function flightMode(trip) {
    if (document.documentElement.dataset.skin === 'redesign' && window.AWW_kit && window.AWW_kit.envol) { window.AWW_kit.envol(); return; }   // nouveau graphisme : redesign/envol.js
    if (fm) { stopFlight(); return; }
    if (!navigator.geolocation) { alert('Géolocalisation non disponible sur cet appareil.'); return; }
    const box = document.createElement('div'); box.id = 'inflight'; box.innerHTML = '<div class="if-wait">📡 Recherche du GPS…</div>';
    document.body.appendChild(box);
    const legs = trip.flatMap((b) => b.legs.map((lg, i) => ({ ...lg, brief: b, i })));
    fm = { trip, legs, box, follow: true, prev: null, marker: null, t0: {}, divert: false, cockpit: false, trail: L.polyline([], { color: '#00e5ff', weight: 3, opacity: .8 }).addTo(map), lock: null };
    map.on('dragstart', fmDrag);
    if (navigator.wakeLock) navigator.wakeLock.request('screen').then((l) => { if (fm) fm.lock = l; }).catch(() => {});
    fm.watch = navigator.geolocation.watchPosition(onFix, (e) => { box.innerHTML = `<div class="if-wait">GPS indisponible : ${esc(e.message)} <button class="btn" id="if-stop">Quitter</button></div>`; box.querySelector('#if-stop').onclick = stopFlight; },
      { enableHighAccuracy: true, maximumAge: 2000, timeout: 30000 });
  }
  function fmDrag() { if (fm) fm.follow = false; }
  // espaces à la position (NM depuis le départ de l'étape) et à l'altitude, et le prochain espace rencontré à cette altitude
  function aspAhead(v, nm, ft) {
    const ter = (x) => (v.profile.reduce((m, q) => (Math.abs(q.along - x) < Math.abs(m.along - x) ? q : m), v.profile[0]) || { ft: 0 }).ft;
    const inV = (sg, x) => { const g = ter(x); return ft >= sg.lower + (sg.aglL ? g : 0) && ft <= sg.upper + (sg.aglU ? g : 0); };
    const cur = v.segs.filter((sg) => nm >= sg.from - 1.5 && nm <= sg.to + 1.5 && inV(sg, nm));
    const next = v.segs.filter((sg) => sg.from - 1.5 > nm && !cur.includes(sg) && inV(sg, sg.from)).sort((x, y) => x.from - y.from)[0];
    return { cur, next: next && { sg: next, d: Math.max(0, next.from - 1.5 - nm) } };
  }
  console.assert((() => { const v = { profile: [{ along: 0, ft: 0 }, { along: 20, ft: 0 }], segs: [{ name: 'TMA X (D)', from: 10, to: 20, lower: 3000, upper: 6000 }] }, r = aspAhead(v, 2, 4500);
    return !r.cur.length && r.next && Math.round(r.next.d) === 7 && !aspAhead(v, 2, 2000).next; })(), 'aspAhead');
  // mode en vol : petite coupe avec l'avion, espace actuel et suivant
  function cutNowHtml(lg, best, altFt) {
    const b = lg.brief, v = b.vprofile; if (!v) return '';
    const nm = fm.legs.filter((x) => x.brief === b && x.i < lg.i).reduce((s, x) => s + x.dist, 0) + best.along, ft = altFt ?? lg.ft ?? b.f.ft;
    const a = aspAhead(v, nm, ft);
    return `<div class="if-cut">${cutSvg(v, b, { pos: { nm, ft } })}</div>
      <div class="if-row"><small>${a.cur.length ? `Dans : <b>${esc(a.cur.map((s) => s.name).join(', '))}</b>` : 'Hors espace contrôlé (classe G)'}${a.next ? ` · ensuite <b>${esc(a.next.sg.name)}</b> dans ${a.next.d.toFixed(0)} NM (${esc(a.next.sg.lowerS || a.next.sg.lower)} – ${esc(a.next.sg.upperS || a.next.sg.upper)})${a.next.sg.freq ? ' · ' + esc(a.next.sg.freq) : ''}` : ''}${altFt == null ? ' — altitude prévue (pas d\'altitude GPS)' : ''}</small></div>`;
  }
  // écart par rapport au log : temps (heure de décollage détectée au GPS) et carburant estimé (conso du régime)
  function devHtml(lg, best, p) {
    const b = lg.brief, t0 = fm.t0[b.stage || 1]; if (!t0) return '<div class="if-row"><small>Écarts au log : en attente du décollage (Vs > 40 kt).</small></div>';
    const legsB = fm.legs.filter((x) => x.brief === b), before = legsB.filter((x) => x.i < lg.i), frac = lg.dist ? best.along / lg.dist : 0;
    const planMin = before.reduce((s, x) => s + x.min, 0) + lg.min * frac, planFuel = before.reduce((s, x) => s + x.fuel, 0) + lg.fuel * frac;
    const realMin = (Date.now() - t0) / 6e4, dMin = Math.round(realMin - planMin);
    const estLeft = Math.round(b.loaded - TAXI_L - (b.climb ? b.climb.fuel - TAXI_L : 0) - realMin * b.f.ff / 60), planLeft = Math.round(b.loaded - planFuel);
    const endu = Math.max(0, (estLeft - b.resFuel) / b.f.ff * 60);
    return `<div class="if-grid if-dev"><div><small>Écart temps</small><b class="${dMin > 5 ? 'warnc' : ''}">${dMin >= 0 ? '+' : ''}${dMin} min</b></div>
      <div><small>Carbu. estimé</small><b class="${estLeft < planLeft - 5 ? 'warnc' : ''}">${estLeft} L</b><small>log ${planLeft} L</small></div>
      <div><small>Autonomie avant réserve</small><b class="${endu < 20 ? 'warnc' : ''}">${hhmm(endu)}</b></div></div>`;
  }
  // déroutement : les 3 terrains les plus proches de la position, avec cap, distance, temps, carburant, piste et météo
  function divertHtml(p, v, lg) {
    const varDeg = lg.tc - lg.tm, ff = lg.brief.f.ff;
    const near = A.APTS.map((a) => ({ a, d: distNm(p, [a.la, a.lo]) })).sort((x, y) => x.d - y.d).slice(0, 3);
    return `<div class="if-div">${near.map(({ a, d }) => {
      const m = A.metars[a.icao], vac = vacAt(a.icao) || {}, rw = (vac.rwy || [])[0], min = d / v * 60;
      return `<div class="if-row"><b>${esc(a.icao)}</b> ${esc(a.name)} · Cm <b>${r3((bearing(p, [a.la, a.lo]) - varDeg + 360) % 360)}°</b> · ${d.toFixed(1)} NM · ${Math.round(min)} min · ${Math.max(1, Math.round(min * ff / 60))} L
        <br><small>${rw ? 'piste ' + esc(rw) + (isGrass(vac) ? ' herbe' : '') + ' · ' : ''}${m ? `${esc(m.fltCat || '')} ${esc((m.rawOb || '').replace(/^METAR |^SPECI /, '').slice(0, 70))}` : 'pas de METAR'}${(vac.freqs || [])[0] ? ' · ' + esc(vac.freqs[0].slice(0, 40)) : ''}</small></div>`;
    }).join('')}</div>`;
  }
  function stopFlight() {
    if (!fm) return;
    navigator.geolocation.clearWatch(fm.watch);
    if (fm.lock) fm.lock.release().catch(() => {});
    if (fm.marker) map.removeLayer(fm.marker);
    map.removeLayer(fm.trail); map.off('dragstart', fmDrag);
    fm.box.remove(); fm = null;
  }
  function onFix(pos) {
    if (!fm) return;
    const c = pos.coords, p = [c.latitude, c.longitude];
    // route / vitesse sol : GPS, sinon calculés entre deux positions
    let trk = c.heading, gs = c.speed != null ? c.speed * 1.94384 : null;
    if (fm.prev) {
      const d = distNm(fm.prev.p, p), dt = (pos.timestamp - fm.prev.t) / 3600e3;
      if (d > 0.02) { if (trk == null || isNaN(trk)) trk = bearing(fm.prev.p, p); if (gs == null && dt > 0) gs = d / dt; }
    }
    if (!fm.prev || distNm(fm.prev.p, p) > 0.02) fm.prev = { p, t: pos.timestamp };
    fm.trail.addLatLng(p);
    // branche active : la plus proche (écart latéral), en privilégiant la suite logique
    const best = branche(fm.legs, p, trk, gs, fm.k);
    fm.k = best.k;
    if (gs != null && gs > 40 && !fm.t0[best.lg.brief.stage || 1]) fm.t0[best.lg.brief.stage || 1] = pos.timestamp;   // décollage détecté
    const lg = best.lg, rem = lg.dist - best.along;
    const v = gs && gs > 30 ? gs : lg.gs;
    const restLegs = fm.legs.slice(best.k + 1).filter((x) => x.brief === lg.brief);
    const remDest = rem + restLegs.reduce((s, x) => s + x.dist, 0);
    const etaNext = new Date(Date.now() + rem / v * 3600e3), etaDest = new Date(Date.now() + remDest / v * 3600e3);
    const brgNext = bearing(p, lg.b), varDeg = lg.tc - lg.tm;
    const side = (() => { const t = bearing(lg.a, p) - lg.tc; return ((t + 540) % 360) - 180 > 0 ? 'droite' : 'gauche'; })();
    const next = fm.legs[best.k + 1];
    const freqs = (x) => (x ? x.airspaces.filter((s) => s.freq).map((s) => `${s.name} ${s.freq}`).slice(0, 3).join(' · ') : '');
    const altFt = c.altitude != null ? Math.round(c.altitude * 3.281) : null;
    const icon = L.divIcon({ className: 'own-ac', iconSize: [34, 34], iconAnchor: [17, 17], html: `<svg width="34" height="34" viewBox="-17 -17 34 34" style="transform:rotate(${trk ?? 0}deg)"><path d="M0-15 L4-3 L14 3 L14 6 L3 3 L2 11 L6 14 L6 16 L0 14 L-6 16 L-6 14 L-2 11 L-3 3 L-14 6 L-14 3 L-4-3Z" fill="#00e5ff" stroke="#003" stroke-width="1.5"/></svg>` });
    if (!fm.marker) fm.marker = L.marker(p, { icon, zIndexOffset: 2000, interactive: false }).addTo(map); else { fm.marker.setLatLng(p); fm.marker.setIcon(icon); }
    if (fm.follow) map.setView(p, Math.max(map.getZoom(), 10), { animate: true });
    fm.box.innerHTML = `
      <div class="if-row"><span class="if-big">${esc(lg.from)} → <b>${esc(lg.to)}</b></span><span>${lg.brief.nStages > 1 ? `étape ${lg.brief.stage}` : ''}</span></div>
      <div class="if-grid">
        <div><small>Cap direct</small><b>${r3((brgNext - varDeg + 360) % 360)}°</b></div>
        <div><small>Reste</small><b>${rem.toFixed(1)} NM</b></div>
        <div><small>Prochain point</small><b>${utc(etaNext)}</b></div>
        <div><small>Vs</small><b>${gs != null ? Math.round(gs) : '–'} kt</b></div>
        <div><small>Route</small><b>${trk != null && !isNaN(trk) ? r3((trk - varDeg + 360) % 360) + '°' : '–'}</b></div>
        <div><small>Alt. GPS</small><b>${altFt != null ? altFt + ' ft' : '–'}</b></div>
      </div>
      <div class="if-row ${best.d > 2 ? 'if-off' : ''}">Écart ${best.d.toFixed(1)} NM ${best.d > 0.3 ? side : ''} · arrivée ${esc(lg.brief.f.arr)} ${utc(etaDest)} (${remDest.toFixed(0)} NM)</div>
      <div class="if-row if-f">📻 ${esc(freqs(lg) || 'classe G — 123.500 / SIV')}${next ? `<br><small>Ensuite (${esc(next.from)}→${esc(next.to)}) : ${esc(freqs(next) || 'classe G')}</small>` : ''}</div>
      ${cutNowHtml(lg, best, altFt)}
      ${devHtml(lg, best, p)}
      ${fm.divert ? divertHtml(p, v, lg) : ''}
      <div class="if-row"><button class="btn" id="if-follow">${fm.follow ? '🔒 Suivi' : '🎯 Recentrer'}</button><button class="btn" id="if-div">${fm.divert ? '✕ Fermer déroutement' : '🛬 Dérouter'}</button><button class="btn" id="if-cock">${fm.cockpit ? '🗺️ Normal' : '🖥️ Cockpit'}</button><button class="btn" id="if-stop">Quitter</button></div>
      <div class="if-note">Aide à la navigation de secours — ne remplace ni la carte, ni l'estime, ni les instruments.</div>`;
    fm.box.querySelector('#if-stop').onclick = stopFlight;
    fm.box.querySelector('#if-follow').onclick = () => { fm.follow = true; map.setView(p, Math.max(map.getZoom(), 10)); };
    fm.box.querySelector('#if-div').onclick = () => { fm.divert = !fm.divert; onFix(pos); };
    fm.box.querySelector('#if-cock').onclick = () => { fm.cockpit = !fm.cockpit; fm.box.classList.toggle('cockpit', fm.cockpit); onFix(pos); };
    fm.box.classList.toggle('cockpit', !!fm.cockpit);
  }

  // ================================================================== calculs du mode en vol du nouveau graphisme (redesign/envol.js) : fonctions pures
  // branche active : la plus proche (écart latéral), en privilégiant la suite logique
  // etMax : dernière étape permise (voir volee) ; sans elle, toutes
  function branche(legs, p, trk, gs, k0, etMax = Infinity) {
    let best = null;
    legs.forEach((lg, k) => {
      if (lg.et > etMax) return;
      const r = routeDist(p, [lg.a, lg.b]);
      const off = trk != null && !isNaN(trk) && gs > 30 ? Math.abs(((trk - lg.tc + 540) % 360) - 180) : 0;
      const score = r.d + (off > 100 ? 8 : 0) + (k0 != null && k < k0 ? 3 : 0);
      if (!best || score < best.score) best = { lg, k, d: r.d, along: Math.min(lg.dist, Math.max(0, r.along)), score };
    });
    return best;
  }

  // étape finie ? 'sol' : arrêt au terrain d'arrivée, ou ailleurs après 5 min de vol ; 'passe' : arrivée survolée puis quittée (toucher, passage) ; '' : pas encore.
  // t0 : décollage de l'étape (0 : pas décollé) ; pres : déjà passé à moins de 3 NM de l'arrivée en vol
  function volee({ p, gs, t, dep, arr, t0, pres }) {
    const dA = distNm(p, arr), dD = distNm(p, dep), long = !!t0 && t - t0 > 3e5;
    if (gs != null && gs < 30) return (dA < 3 && (distNm(dep, arr) > 3 || long)) || (long && dD > 3) ? 'sol' : '';
    return pres && t0 && dA > 5 && distNm(dep, arr) > 3 ? 'passe' : '';
  }
  console.assert((() => { const A0 = [43.38, -.42], B0 = [43.47, -1.52], v = (o) => volee({ p: A0, gs: 0, t: 1e6, dep: A0, arr: B0, t0: 0, pres: false, ...o });
    return v({}) === '' && v({ t0: 9e5 }) === '' && v({ t0: 1 }) === '' && v({ p: B0 }) === 'sol' && v({ p: B0, gs: null }) === '' && v({ p: B0, gs: 60, t0: 1, pres: true }) === '' && v({ p: [43.4, -.9], gs: 90, t0: 1, pres: true }) === 'passe' && v({ p: [43.4, -.9], gs: 0, t0: 1 }) === 'sol'
      && v({ arr: A0, t0: 9e5 }) === '' && v({ arr: A0, t0: 1 }) === 'sol'; })(), 'volee : étape finie');

  // ce que le mode en vol garde d'une préparation (localStorage) : assez pour voler après un rechargement, sans réseau ni nouveau calcul
  // première fréquence à utiliser sur la branche qui commence à `de` NM et finit à `a` NM, sinon la dernière d'avant : [qui, fréquence], null si inconnue
  const freqBranche = (L, de, a) => { const F = L.filter((y) => !y.mont), x = F.find((y) => y.nm >= de - .1 && y.nm < a) || F.filter((y) => y.nm < de).pop(); return x && /\d{3}\.\d/.test(x.freq) && !/^A\/A 123\.500$/.test(x.freq) ? [x.where.replace(/ \([^)]*\)$/, ''), x.freq] : null; };   // « A/A 123.500 » seul : valeur par défaut d'un terrain sans fréquence connue
  console.assert((() => { const F = [{ nm: 0, where: 'D', freq: '118.500' }, { nm: 20, where: 'SIV X (SIV)', freq: '120.575' }, { nm: 70, where: 'A', freq: 'A/A 123.500' }]; return freqBranche(F, 20, 40)[1] === '120.575' && freqBranche(F, 40, 60)[0] === 'SIV X' && freqBranche(F, 60, 80) === null && freqBranche([], 0, 9) === null; })(), 'freqBranche');
  // jusqu'à quand chaque terrain reste possible si l'avion continue comme prévu : minute après minute, position estimée, puis route directe avec le vent prévu, 2 min d'approche et 2 L de plus (comme le plan B).
  // vent : le prévu, et celui que montre la vitesse sol du moment (écart sur la route suivie) ; le trajet le plus long des deux compte
  // f : { p, trk, gs, k } ; L : litres à bord maintenant ; D : [{ id, p }] ; nuit(t, p) : vrai s'il y fait nuit, null pour un vol déjà de nuit. Rend { id, min (trajet d'ici), L (à l'arrivée), reste : minutes avant la fermeture, -1 déjà fermé, null rien ne ferme avant `fin` ; why }
  function portes({ legs, f, now, L, ff, res, tas, D, nuit, fin }) {
    const V = tas || Math.max(60, f.gs), l0 = f.k != null && legs[f.k], v0 = (l0 && l0.vent) || { dir: 0, spd: 0 }, tr = f.trk * Math.PI / 180, dx = tas && f.gs > 30 && f.trk != null ? Math.max(-40, Math.min(40, f.gs - 6000 / PV.legMinutes(100, f.trk, l0 && l0.vent, V))) : 0;
    const vers = (w) => [-w.spd * Math.sin(w.dir * Math.PI / 180), -w.spd * Math.cos(w.dir * Math.PI / 180)], reel = (w) => { const [x, y] = vers(w || v0), e = x + dx * Math.sin(tr), n = y + dx * Math.cos(tr); return { dir: (Math.atan2(-e, -n) * 180 / Math.PI + 360) % 360, spd: Math.hypot(e, n) }; };
    const trajet = (d, c, w) => Math.max(PV.legMinutes(d, c, w, V), Math.abs(dx) >= 3 ? PV.legMinutes(d, c, reel(w), V) : 0);
    return D.map(({ id, p }) => {
      const va = (m) => { const e = m ? estime(legs, f, m) : { p: f.p, k: f.k }, lg = e.k != null && legs[e.k], t = trajet(distNm(e.p, p), PV.bearing(e.p, p), (lg && lg.vent) || null) + 2, l = L - (m + t) * ff / 60 - 2; return { t, l, why: !(l >= res) ? 'réserve' : nuit && nuit(now + (m + t) * 6e4, p) ? 'nuit' : '' }; };
      const ici = va(0); let m = 0, x = ici; while (!x.why && m < fin) x = va(++m);
      return { id, min: Math.round(ici.t), L: Math.floor(ici.l), reste: x.why ? m - 1 : null, why: x.why };
    });
  }
  console.assert((() => {
    // 100 NM vers l'est à 100 kt, départ derrière : chaque minute volée coûte deux minutes de retour
    const lo = 1 / Math.cos(44 * Math.PI / 180) / 60, legs = [{ et: 0, a: [44, 0], b: [44, 100 * lo], dist: 100, tc: 90, gs: 100, vent: null }], q = (o) => portes({ legs, f: { p: [44, 20 * lo], trk: 90, gs: 100, k: 0 }, now: 0, L: 100, ff: 30, res: 15, tas: 100, D: [{ id: 'A', p: [44, 0] }], nuit: null, fin: 48, ...o })[0];
    const n = q({ nuit: (t) => t > 31 * 6e4 }), e = q({ L: 32.5 }), v = q({ L: 32.5, f: { p: [44, 20 * lo], trk: 90, gs: 130, k: 0 } });   // v : 30 kt arrière non prévus, retour à 70 kt
    return v.min === 19 && v.reste === 4 && q({}).reste === null && q({}).min === 14 && n.why === 'nuit' && n.reste === 8 && e.why === 'réserve' && e.reste === 8 && q({ L: 20 }).reste === -1 && q({ D: [{ id: 'B', p: [44, 100 * lo] }], nuit: (t) => t > 70 * 6e4 }).reste === null;
  })(), 'portes en vol : nuit, réserve, déjà fermée');
  // plan B de la préparation : un échec ici ne doit pas empêcher de garder la route
  const planPret = (b) => { try { return PV.deroutements(b).map((x) => ({ i: x.a.icao, ou: x.ou, why: x.why, doute: x.doute })); } catch (e) { console.error('plan B', e); return []; } };
  const volRoute = (trip) => trip.map((b, et) => { const F = PV.freqTimeline(b), desc = PV.arrivalPlan(b); let nm = 0; return { et, dep: b.f.dep, arr: b.f.arr, t: +b.depT, ff: b.f.ff, bord: b.loaded, montee: b.climb ? b.climb.fuel : TAXI_L, reg: b.f.ac.reg || '', tas: b.f.tas, mont: PV.montVol(b), tod: desc.drop ? desc.todAlong : null, pob: PV.pobOf(b.f), pobSur: !(b.f.m3 > 0), fin: b.f.T.glide || null, vf: +(b.f.T.speeds || {})['V finesse max'] || null, res: b.resFuel, resMin: b.resMin || +b.f.res,
    pb: planPret(b), deg: b.altLeg ? b.altLeg.fuel : 0, degA: b.altLeg ? b.altLeg.to : '', wx: b.wxRes ? b.wxRes.L : 0, vari: b.varKnown === false ? null : b.varDeg, sol: b.vprofile ? b.vprofile.profile.map((q) => [Math.round(q.along * 10) / 10, Math.round(q.ft)]) : [],
    legs: b.legs.map((l) => ({ et, from: l.from, to: l.to, a: l.a, b: l.b, dist: l.dist, tc: l.tc, gs: l.gs, hm: l.wind ? l.hm : null, ft: l.ft || b.f.ft, vent: l.wind ? { dir: l.wind.dir, spd: l.wind.spd } : null, mx: l.safe ? l.safe.terrain : null, fq: freqBranche(F, nm, nm += l.dist) })) }; });

  // position estimée sans GPS : dernière vitesse sol gardée, le long de la route si l'avion la suivait (moins de 2 NM et de 40°), sinon tout droit
  function estime(legs, f, min) {
    const d = f.gs * min / 60, lg = f.k != null && legs[f.k], r = lg && routeDist(f.p, [lg.a, lg.b]);
    if (!r || r.d >= 2 || Math.abs(((f.trk - lg.tc + 540) % 360) - 180) >= 40) return { p: destPt(f.p, f.trk, d), trk: f.trk, k: f.k };
    let k = f.k, x = r.along + d;
    while (x > legs[k].dist && legs[k + 1] && legs[k + 1].et === legs[k].et) { x -= legs[k].dist; k++; }
    return { p: destPt(legs[k].a, legs[k].tc, Math.min(x, legs[k].dist)), trk: legs[k].tc, k };   // jamais au-delà de l'arrivée
  }
  // reste jusqu'au prochain point et à l'arrivée de l'étape : vitesse sol réelle sur la branche en cours, vitesse prévue ensuite (le vent change avec le cap)
  function reste(legs, k, p, gs) {
    const l = legs[k], nm = distNm(p, l.b), min = nm / (gs > 30 ? gs : l.gs) * 60, R = legs.slice(k + 1).filter((x) => x.et === l.et);
    return { nm, min, nmA: R.reduce((s, x) => s + x.dist, nm), minA: R.reduce((s, x) => s + x.dist / x.gs * 60, min) };
  }
  // carburant : L litres lus (ou prévus) il y a `min` minutes, trajet restant en minutes, plus : montée pas encore faite. Réserve et dégagement viennent de la préparation, jamais recalculés
  function essence({ L, min, ff, trajet, res, autres = 0, plus = 0 }) {
    const la = Math.max(0, L - ff * min / 60), arr = la - plus - ff * trajet / 60;
    return { la, arr, auto: la / ff * 60, avantRes: Math.max(0, (la - res) / ff * 60), etat: arr < res ? 'stop' : arr < res + autres ? 'att' : 'ok' };
  }
  console.assert((() => {
    const L = (from, to, a, b, et = 0) => ({ et, from, to, a, b, dist: distNm(a, b), tc: bearing(a, b), gs: 100 }), legs = [L('A', 'B', [44, 0], [44.5, 0]), L('B', 'C', [44.5, 0], [44.5, 1]), L('C', 'D', [44.5, 1], [44, 1], 1)];   // 30 NM au nord, 43 NM à l'est, puis une autre étape
    const e1 = estime(legs, { p: [44.25, 0], trk: 2, gs: 120, k: 0 }, 5), e2 = estime(legs, { p: [44.25, 0], trk: 2, gs: 120, k: 0 }, 15), e3 = estime(legs, { p: [44.25, 0], trk: 90, gs: 60, k: 0 }, 10), e4 = estime(legs, { p: [44.25, 0], trk: 2, gs: 120, k: 0 }, 90);
    const near = (x, y, m = .3) => Math.abs(x - y) < m, r = reste(legs, 0, [44.25, 0], 120);
    return near(distNm([44.25, 0], e1.p), 10) && e1.k === 0 && e2.k === 1 && near(distNm([44.5, 0], e2.p), 15) && near(distNm([44.25, 0], e3.p), 10) && e3.p[1] > .2 && near(distNm(e4.p, [44.5, 1]), 0) && e4.k === 1
      && near(r.min, 7.5) && near(r.nmA, 57.8, .5) && near(r.minA, 33.2, .5) && branche(legs, [44.5, .5], 91, 100, 0).k === 1 && estime([], { p: [44, 0], trk: 0, gs: 60, k: null }, 60).p[0] > 44.9; })(), 'estime / reste / branche');
  console.assert((() => { const e = (o) => essence({ L: 60, min: 0, ff: 30, trajet: 60, res: 15, autres: 10, ...o }), a = e(), b = e({ min: 20 }), c = e({ min: 32 });
    return a.arr === 30 && a.auto === 120 && a.avantRes === 90 && a.etat === 'ok' && b.la === 50 && b.arr === 20 && b.etat === 'att' && c.etat === 'stop' && e({ plus: 20 }).etat === 'stop' && e({ L: 0 }).auto === 0; })(), 'essence : réserve de la préparation');

  // espaces surveillés : classes A à D, RMZ, TMZ, zones P / R / D, ZRT des SUP AIP en vigueur. rtba : créneaux du jour ; jour : AAAA-MM-JJ
  const sousSol = (s) => /ASFC|AGL/i.test(s || ''), estFL = (s) => /FL ?\d/i.test(s || '');
  function espaces(asp, zones, sup, rtba, jour) {
    const L = [], add = (o, x) => { const lo = parseAlt(x.lower), up = parseAlt(x.upper); if (!x.poly || x.poly.length < 3 || lo > 12500) return;
      const la = x.poly.map((q) => q[0]), ln = x.poly.map((q) => q[1]);   // limite illisible : comptée large, jamais ignorée
      L.push({ ...o, poly: x.poly, lo: lo ?? 0, up: up ?? 99999, loS: x.lower || 'plancher à vérifier', upS: x.upper || 'plafond à vérifier', loSol: sousSol(x.lower), upSol: sousSol(x.upper), fl: [estFL(x.lower), estFL(x.upper)], bb: [Math.min(...la), Math.min(...ln), Math.max(...la), Math.max(...ln)] }); };
    asp.forEach((x) => { const siv = x.kind === 'SIV'; if (siv || /^[A-D]$/.test(x.cls) || /^[RT]MZ$/.test(x.kind)) add({ nom: x.name, info: siv, freq: x.freq || '', call: x.call || '', etat: siv ? '' : /MZ$/.test(x.kind) ? (x.kind === 'RMZ' ? 'radio obligatoire' : 'transpondeur obligatoire') : `classe ${x.cls}`, fam: x.freq || x.name }, x); });
    zones.forEach((z) => { const c = z.rtba && rtba[z.id.replace(/\s/g, '')], actif = z.type === 'P' || !!c;
      add({ nom: z.id, long: z.name, freq: '', stop: actif, etat: z.type === 'P' ? 'interdite' : c ? `active ${c.join(', ')}Z (NOTAM)` : 'activité à vérifier', fam: (z.id.match(/^[PRD] ?\d+/) || [z.id])[0] }, z); });
    sup.filter((s) => (!s.from || s.from <= jour) && (!s.to || s.to >= jour)).forEach((s) => (s.zones || []).forEach((z) => add({ nom: z.name, long: `SUP AIP ${s.num}`, freq: '', etat: 'ZRT, activité à vérifier', fam: z.name }, z)));
    return L;
  }
  // zones dont l'activité du jour manque au mode en vol : ZRT des SUP AIP, RTBA des NOTAM
  const sansActivite = (sup, notam, now) => { const L = [!sup && 'SUP AIP (ZRT)', !notam ? 'NOTAM (RTBA)' : now - Date.parse(notam) > 864e5 && 'NOTAM du jour (RTBA)'].filter(Boolean); return L.length ? `${L.join(' et ')} non chargés : pas d'alerte pour ces zones` : ''; };
  console.assert(sansActivite('x', '2026-06-01T10:00:00Z', Date.parse('2026-06-01T20:00:00Z')) === '' && /^SUP AIP \(ZRT\) et NOTAM \(RTBA\) non/.test(sansActivite(null, '', 0)) && /^NOTAM du jour/.test(sansActivite('x', '2026-06-01T10:00:00Z', Date.parse('2026-06-03T10:00:00Z'))), 'sansActivite');
  // l'altitude GPS n'est pas l'altitude au QNH : 500 ft de marge, 1000 ft pour une limite en niveau de vol, plus si le GPS se dit moins précis
  const MARGE = 500, COTE = .5;   // COTE : NM de part et d'autre de la trajectoire
  const dansPoly = (p, q) => { let c = false; for (let i = 0, j = q.length - 1; i < q.length; j = i++) if ((q[i][0] > p[0]) !== (q[j][0] > p[0]) && p[1] < (q[j][1] - q[i][1]) * (p[0] - q[i][0]) / (q[j][0] - q[i][0]) + q[i][1]) c = !c; return c; };
  // espaces touchés par la trajectoire GPS prolongée tout droit pendant `mn` minutes. q : { p, trk, gs, alt (ft, null = inconnue), vs (ft/min), prec (ft) } ; sol(p) → { ft, sur }. Rend les espaces avec min (0 = dedans ou au bord)
  function devant(E, q, sol, mn = 10) {
    const pas = .2, n = Math.ceil(q.gs / 60 * mn / pas), pts = [], S = new Map();
    for (let i = 0; i <= n; i++) { const c = destPt(q.p, q.trk, i * pas); pts.push([c, destPt(c, q.trk + 90, COTE), destPt(c, q.trk - 90, COTE)]); }
    const la = pts.flat().map((x) => x[0]), ln = pts.flat().map((x) => x[1]), bb = [Math.min(...la), Math.min(...ln), Math.max(...la), Math.max(...ln)];
    const solDe = (i) => { if (!S.has(i)) S.set(i, sol(pts[i][0]) || { ft: 0, sur: false }); return S.get(i); };
    const haut = (e, i) => {
      if (q.alt == null) return true;   // altitude inconnue : tous les espaces comptent
      const futur = q.alt + (q.vs || 0) * Math.min(5, i * pas / q.gs * 60), m = (fl) => Math.max(MARGE, q.prec || 0) + (fl ? 500 : 0);
      const lo = e.lo + (e.loSol && solDe(i).sur ? solDe(i).ft : 0), up = e.up + (e.upSol ? solDe(i).ft + (solDe(i).sur ? 0 : 2000) : 0);   // relief mal connu : 2000 ft de plus
      return Math.max(q.alt, futur) + m(e.fl[0]) >= lo && Math.min(q.alt, futur) - m(e.fl[1]) <= up;
    };
    const out = [];
    for (const e of E) {
      if (e.bb[0] > bb[2] || e.bb[2] < bb[0] || e.bb[1] > bb[3] || e.bb[3] < bb[1]) continue;
      const i = pts.findIndex((P, k) => P.some((x) => dansPoly(x, e.poly)) && haut(e, k));
      if (i >= 0) out.push({ e, min: i * pas / q.gs * 60, dedans: i === 0 && dansPoly(pts[0][0], e.poly) });
    }
    return out.sort((x, y) => x.min - y.min || !!y.e.stop - !!x.e.stop);
  }
  // une alerte par espace : vu (nom → { t : dernière fois devant ou dedans, ok : lu par le pilote }) ; oublié après 15 min loin de l'espace.
  // Rend l'espace à montrer en grand et s'il faut sonner. Pas de son pour un espace de même fréquence (ou même zone) que celui où l'avion est déjà, sauf zone interdite ou active et classe A : toujours, même dedans au départ
  function alerte(D, vu, now, debut) {
    for (const k of Object.keys(vu)) if (now - vu[k].t > 15 * 6e4) delete vu[k];
    const ici = new Set(D.filter((x) => x.dedans && !x.e.info).map((x) => x.e.fam)), neufs = []; let son = false;
    const A = D.filter((x) => !x.e.info && x.min <= 3);
    A.forEach((x) => { const v = vu[x.e.nom], grave = !!x.e.stop || x.e.etat === 'classe A', des = debut && x.dedans && !grave; if (!v) { vu[x.e.nom] = { t: now, ok: des, g: grave }; if (!des && (grave || x.dedans || !ici.has(x.e.fam))) { son = true; neufs.push(x.e.nom); } } else { if (grave && !v.g) { v.ok = false; son = true; neufs.push(x.e.nom); } v.t = now; v.g = grave; } });   // devenue active en vol : sonne de nouveau
    const L = A.filter((x) => !vu[x.e.nom].ok);
    return { une: L[0] || null, autres: L.length - 1, son, neufs };
  }
  console.assert((() => {
    const carre = (la, lo, d = .1) => [[la - d, lo - d], [la - d, lo + d], [la + d, lo + d], [la + d, lo - d]], sol = () => ({ ft: 1000, sur: true });
    const E = espaces([{ cls: 'D', name: 'TMA X', kind: 'TMA', lower: '3500FT AMSL', upper: 'FL065', freq: '120.000', poly: carre(44.3, 0) }, { cls: 'E', name: 'TMA E', kind: 'TMA', lower: 'GND', upper: 'FL 65', poly: carre(44.3, 0) }, { cls: 'G/E', name: 'SIV Y', kind: 'SIV', lower: 'GND', upper: 'FL 115', freq: '121.000', poly: carre(44, 0) }],
      [{ id: 'R 31 A1', name: 'Z', type: 'R', lower: 'SFC', upper: '800ft ASFC', poly: carre(44.3, 0) }, { id: 'P 5', name: 'Z', type: 'P', lower: 'SFC', upper: '9000ft AMSL', poly: carre(44.3, 1) }, { id: 'R 9', name: 'Z', type: 'R', rtba: true, lower: 'SFC', upper: 'UNL', poly: carre(47, 0) }],
      [{ num: '1/26', from: '2026-01-01', to: '2026-01-31', zones: [{ name: 'ZRT W', lower: 'SFC', upper: 'FL 50', poly: carre(44.3, 0) }] }], { R9: ['0900-1000'] }, '2026-06-01');
    const v = (o) => devant(E, { p: [44, 0], trk: 0, gs: 120, alt: 4500, vs: 0, prec: 0, ...o }, sol).filter((x) => !x.e.info).map((x) => x.e.nom).join();
    const d = devant(E, { p: [44, 0], trk: 0, gs: 120, alt: 4500 }, sol).find((x) => x.e.nom === 'TMA X');
    return E.length === 5 && !E.some((x) => /inactive/.test(x.etat)) && /active 0900-1000Z/.test(E[4].etat) && E[3].stop && Math.abs(d.min - 6) < .2 && v() === 'TMA X' && v({ alt: 3100 }).includes('TMA X')
      && !v({ alt: 2900 }).includes('TMA X') && v({ alt: 2900, vs: 500 }).includes('TMA X') && v({ alt: 2200 }) === 'R 31 A1' && v({ trk: 180 }) === '' && v({ alt: null }) === 'TMA X,R 31 A1' && v({ alt: 7400 }) === 'TMA X' && v({ alt: 7600 }) === ''; })(), 'devant : trajectoire, marge d\'altitude, classe E et SUP périmé ignorés');
  console.assert((() => { const e = (nom, fam) => ({ nom, fam }), vu = {}, a = alerte([{ e: e('R 31 A1', 'R 31'), min: 2.8 }], vu, 0), b = alerte([{ e: e('R 31 A1', 'R 31'), min: 1 }], vu, 6e4); vu['R 31 A1'].ok = true;
    const c = alerte([{ e: e('R 31 A1', 'R 31'), min: 0, dedans: true }, { e: e('R 31 A2', 'R 31'), min: 2 }], vu, 12e4), d = alerte([{ e: e('R 31 A1', 'R 31'), min: 2 }], vu, 20 * 6e4), z = {}, f = alerte([{ e: e('CTR', '1'), min: 0, dedans: true }], z, 0, true);
    return a.son && a.une && !b.son && b.une && !c.son && c.une.e.nom === 'R 31 A2' && d.son && !f.son && !f.une && !alerte([{ e: e('X', 'x'), min: 4 }], {}, 0).une; })(), 'alerte : une seule sonnerie par espace, de nouveau après 15 min loin de lui');

  console.assert((() => { const e = (nom, x) => ({ nom, fam: 'R 31', ...x }), ici = { e: e('R 31 A1'), min: 0, dedans: true }, s = (x, debut) => alerte([ici, x], { 'R 31 A1': { t: 0, ok: true } }, 0, debut);
    return s({ e: e('R 31 A2', { stop: true }), min: 2 }).son && s({ e: e('TMA 4', { etat: 'classe A' }), min: 2 }).son && !s({ e: e('R 31 A2'), min: 2 }).son && s({ e: e('P 5', { stop: true }), min: 0, dedans: true }, true).son && s({ e: e('P 5', { stop: true }), min: 0, dedans: true }, true).une.e.nom === 'P 5'
      && (() => { const vu = { 'R 46 A': { t: 0, ok: true } }, d = [{ e: e('R 46 A', { stop: true }), min: 0, dedans: true }], a = alerte(d, vu, 1e3), b = alerte(d, vu, 2e3); return a.son && a.une && a.neufs[0] === 'R 46 A' && !b.son && !!b.une; })(); })(), 'alerte : zone interdite ou active et classe A sonnent toujours');

  // direction en toutes lettres, pour situer l'avion par rapport à un terrain : 0 → « au nord »
  const vers8 = (deg) => ['au nord', 'au nord-est', 'à l\'est', 'au sud-est', 'au sud', 'au sud-ouest', 'à l\'ouest', 'au nord-ouest'][Math.round((((deg % 360) + 360) % 360) / 45) % 8];
  console.assert(vers8(0) === 'au nord' && vers8(350) === 'au nord' && vers8(-90) === 'à l\'ouest' && vers8(130) === 'au sud-est', 'vers8');
  // ---------- terrains à portée de plané autour de l'avion : même formule et même marge que glideGaps (prep-securite.js).
  // q : { p, alt } ; T : [{ a, p, el }] (el : altitude du terrain, null si inconnue) ; o : { fin, vf (vitesse de plané, kt), vent ({ dir, spd }), legs (mx : relief maximal à ±5 NM) }, null = inconnu.
  // etat : « oui » seulement si tout est connu ; « doute » : à portée avec ce qui est connu, manque dit quoi ; « non »
  function relief(legs, p, z) {   // plus haut relief connu entre deux points, null si une partie du trajet sort de la bande étudiée à la préparation
    const d = distNm(p, z), c = bearing(p, z), n = Math.max(1, Math.ceil(d)); let m = 0;
    for (let i = 0; i <= n; i++) { const x = destPt(p, c, d * i / n), V = legs.filter((l) => { if (l.mx == null) return false; const r = routeDist(x, [l.a, l.b]); return r.d < .5 || (r.d <= 5 && r.along > 0 && r.along < l.dist - .01); }).map((l) => l.mx); if (!V.length) return null; m = Math.max(m, Math.min(...V)); }
    return m;
  }
  function finesseSol(fin, vf, vent, cap) {   // finesse par rapport au sol face au vent ; un vent arrière n'est pas compté
    const x = (vent.dir - cap) * Math.PI / 180, t = vent.spd * Math.sin(x); return Math.abs(t) >= vf ? 0 : fin * Math.max(0, Math.min(1, (Math.sqrt(vf * vf - t * t) - vent.spd * Math.cos(x)) / vf));
  }
  function plane(q, T, o) {
    return T.map((t) => {
      const d = distNm(q.p, t.p), cap = bearing(q.p, t.p), r = relief(o.legs, q.p, t.p), manque = [], fin = o.vent && o.vf ? finesseSol(o.fin, o.vf, o.vent, cap) : o.fin;
      if (!o.finSur) manque.push('finesse'); if (!o.vent) manque.push('vent'); else if (!o.vf) manque.push('vitesse de plané'); if (r == null) manque.push('relief'); if (t.el == null) manque.push('altitude du terrain');
      const x = fin > 0 ? PV.planeVers(q.alt, Math.max(t.el ?? 0, r ?? 0), d, fin) : { ok: false, n: Infinity };
      return { a: t.a, d, cap, n: x.n, manque, etat: !x.ok ? 'non' : manque.length ? 'doute' : 'oui' };
    });
  }
  console.assert((() => { const legs = [{ a: [44, 0], b: [45, 0], dist: 60, mx: 300 }], q = { p: [44.5, 0], alt: 3500 }, T = (la, lo = 0, el = 100) => [{ a: {}, p: [la, lo], el }], o = { fin: 9, finSur: true, vf: 80, vent: { dir: 0, spd: 0 }, legs }, e = (t, p) => plane(q, t, { ...o, ...p })[0].etat;
    return e(T(44.565)) === 'oui' && e(T(44.575)) === 'non' && e(T(44.565), { vent: { dir: 0, spd: 20 } }) === 'non' && e(T(44.565), { vent: { dir: 180, spd: 20 } }) === 'oui' && e(T(44.575), { vent: { dir: 180, spd: 40 } }) === 'non' && e(T(44.565), { vent: null }) === 'doute' && e(T(44.565), { vf: null }) === 'doute' && e(T(44.565), { finSur: false }) === 'doute'
      && e(T(44.565, 0, null)) === 'doute' && e(T(44.565, 0, 1000)) === 'non' && e(T(44.565), { legs: [{ ...legs[0], mx: 1500 }] }) === 'non' && e(T(44.565), { legs: [] }) === 'doute' && relief(legs, [44.5, 0], [44.5, .3]) === null && relief(legs, [44.99, 0], [45.05, 0]) === null; })(), 'plane : vent, relief et données absentes');

  Object.assign(PV, { flightMode, envol: { branche, volee, volRoute, portes, estime, reste, essence, espaces, sansActivite, devant, alerte, plane, vers8 } });
})();
