/* Préparation de vol — mode en vol : position GPS de la tablette sur la route, écart, prochain point, carburant.
 * Chargé après prepavol.js et prep-coupes.js (extras.js), dont il reprend les outils par AWW.prep (PV). */
(() => {
  'use strict';
  const A = window.AWW, PV = A && A.prep;
  if (!PV) return;
  const { map } = A;
  const { bearing, cutSvg, distNm, esc, hhmm, isGrass, r3, routeDist, TAXI_L, utc, vacAt } = PV;

  // ================================================================== mode en vol (10) : position GPS de la tablette sur la route
  let fm = null;
  function flightMode(trip) {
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
    let best = null;
    fm.legs.forEach((lg, k) => {
      const r = routeDist(p, [lg.a, lg.b]);
      const off = trk != null && !isNaN(trk) && gs > 30 ? Math.abs(((trk - lg.tc + 540) % 360) - 180) : 0;
      const score = r.d + (off > 100 ? 8 : 0) + (fm.k != null && k < fm.k ? 3 : 0);
      if (!best || score < best.score) best = { lg, k, d: r.d, along: Math.min(lg.dist, Math.max(0, r.along)), score };
    });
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

  Object.assign(PV, { flightMode });
})();
