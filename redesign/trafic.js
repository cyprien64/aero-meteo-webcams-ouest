/* Avions reçus (ADS-B et FLARM, connector/trafic.js) : l'écran « Avions autour du terrain », le calque de la carte et les avions du mode en vol.
   Toujours partiel et en retard : jamais de distance au pilote, d'alerte ni de son. Ce n'est pas un anticollision. */
(function () {
  const A = window.AWW; if (!A) return;
  const { esc } = A, URL_ = 'https://aero-meteo-mcp.aero-meteo-ouest.workers.dev/trafic', PAS = 15e3, FIN = 10 * 6e4, R = 15, VENTS = ['nord', 'nord-est', 'est', 'sud-est', 'sud', 'sud-ouest', 'ouest', 'nord-ouest'];
  // position par rapport au terrain (petites distances) : NM, relèvement en degrés vrais
  const place = (T, x) => { const n = (x.la - T.la) * 60, e = (x.lo - T.lo) * 60 * Math.cos(T.la * Math.PI / 180), d = Math.hypot(n, e); return { ...x, n, e, d, br: (Math.atan2(e, n) * 180 / Math.PI + 360) % 360 }; };
  const vers = (p) => p.trk != null && p.gs > 30 && p.d > 1 && Math.abs(((p.trk - p.br - 180) % 360 + 540) % 360 - 180) < 25;
  console.assert((() => { const p = place({ la: 43, lo: 0 }, { la: 43.1, lo: 0, trk: 180, gs: 90 }), q = place({ la: 43, lo: 0 }, { la: 43, lo: .1, trk: 90, gs: 90 }); return Math.round(p.d) === 6 && p.br === 0 && vers(p) && Math.round(q.br) === 90 && Math.abs(q.d - 4.39) < .02 && !vers(q) && !vers({ ...p, trk: null }); })(), 'trafic : place et sens');
  const nom = (p) => p.r || 'Sans immatriculation', alt = (p) => (p.sol ? 'au sol' : p.alt == null ? 'altitude inconnue' : `${Math.round(p.alt / 100) * 100} ft${p.g ? ' GPS' : ''}`);
  const ligne = (p) => `<li><b>${esc(nom(p))}</b>${p.ty ? ` ${esc(p.ty)}` : ''}<br>${p.d < 1 ? 'sur le terrain' : `${Math.round(p.d)} NM au ${VENTS[Math.round(p.br / 45) % 8].replace(/^(est|ouest)$/, (v) => `~${v}`)}`.replace('au ~', 'à l\'')}, ${alt(p)}${p.sol || p.vs == null || Math.abs(p.vs) < 300 ? '' : p.vs > 0 ? ', monte' : ', descend'}${!p.sol && p.gs != null ? `, ${Math.round(p.gs)} kt` : ''}${vers(p) ? ', vers le terrain' : ''}${p.age > 15 ? ` (il y a ${p.age} s)` : ''}</li>`;
  const plan = (L) => `<svg class="f-plan" viewBox="-160 -160 320 320" role="img" aria-label="Plan : ${L.length} avion${L.length > 1 ? 's' : ''} autour du terrain, nord en haut">${[5, 10, 15].map((r) => `<circle r="${r * 10}"/><text y="${-r * 10 + 12}">${r} NM</text>`).join('')}<path class="f-t" d="M-6 0H6M0-6V6"/>${L.map((p) => `<g transform="translate(${(p.e * 10).toFixed(1)} ${(-p.n * 10).toFixed(1)})">${p.trk == null || p.sol ? '<circle class="f-a" r="4"/>' : `<path class="f-a" transform="rotate(${Math.round(p.trk)})" d="M0-9L6 7L0 3L-6 7Z"/>`}</g>`).join('')}</svg>`;
  async function lit(la, lo) { const r = await fetch(`${URL_}?la=${la}&lo=${lo}`, { signal: AbortSignal.timeout(14000) }), d = await r.json(); if (!r.ok || !Array.isArray(d.l)) throw new Error(d.error); return d; }
  // sources qui n'ont pas répondu ; vide : les deux ont répondu
  const manque = (s) => (!s ? 'FLARM non lu' : [!s.adsb && 'ADS-B lu en partie', !s.flarm && 'FLARM non lu'].filter(Boolean).join(', '));

  // avions sur une carte Leaflet. o : { map, ou() → [la, lo] ou null, moi : immatriculation du pilote, vol, dit(n, texte) }. Rend { fin(), n() }
  const net = (r) => String(r || '').toUpperCase().replace(/[^A-Z0-9]/g, ''), VIEUX = 60;
  const DESSIN = 'M0-15 L4-3 L14 3 L14 6 L3 3 L2 11 L6 14 L6 16 L0 14 L-6 16 L-6 14 L-2 11 L-3 3 L-14 6 L-14 3 L-4-3Z';
  // en vol, l'avion du pilote est reçu lui aussi : retiré s'il est reconnu à son immatriculation, sinon signalé
  const trie = (L, ici, moi) => L.filter((p) => !moi || net(p.r) !== net(moi)).map((p) => ({ ...p, toi: !!ici && !net(p.r) && place({ la: ici[0], lo: ici[1] }, p).d < 1 }));
  console.assert((() => { const L = [{ r: 'F-TEST', la: 43, lo: 0 }, { r: '', la: 43.001, lo: 0 }, { r: 'F-ABCD', la: 43.001, lo: 0 }], t = trie(L, [43, 0], 'FTEST'); return t.length === 2 && t[0].toi && !t[1].toi && trie(L, [43, 0], '').length === 3 && manque({ adsb: 'x', flarm: true }) === '' && /FLARM/.test(manque({ adsb: 'x', flarm: false })) && /en partie/.test(manque({ adsb: null, flarm: true })); })(), 'trafic : avion du pilote et sources');
  window.AWW_avions = (o) => {
    if (!document.querySelector('link[href$="redesign/trafic.css"]')) window.AWW_kit.lire('link', 'href', 'redesign/trafic.css').catch((e) => console.warn('trafic', e.message));
    const g = A.L.layerGroup().addTo(o.map); let L = [], haut = 0, t0 = 0, suite = 0, mort = false, etat = 'Lecture', src = '';
    const age = (p) => p.age + Math.round((Date.now() - t0) / 1000);
    const dessine = () => {
      if (mort) return; g.clearLayers(); const V = L.filter((p) => age(p) <= VIEUX);   // plus d'une minute : retiré, jamais laissé à une place fausse
      V.forEach((p, i) => {
        const txt = `<b>${esc(p.toi ? 'Peut-être toi' : p.r || p.ty || 'Inconnu')}</b>${alt(p)}<br>${age(p)} s`, m = A.L.marker([p.la, p.lo], { interactive: !o.vol, keyboard: false, zIndexOffset: o.vol ? -2000 : 2500, icon: A.L.divIcon({ className: `t-avion${o.vol ? ' t-vol' : ''}`, iconSize: [26, 26], iconAnchor: [13, 13], html: `${p.trk == null ? '<svg viewBox="-17 -17 34 34" aria-hidden="true"><circle r="8"/></svg>' : `<svg viewBox="-17 -17 34 34" aria-hidden="true" style="transform:rotate(${Math.round(p.trk)}deg)"><path d="${DESSIN}"/></svg>`}${o.vol && i < 6 ? `<span>${txt}</span>` : ''}` }) });
        if (!o.vol) m.bindPopup(`<b>${esc(nom(p))}</b>${p.ty ? ` ${esc(p.ty)}` : ''}<br>${alt(p)}${p.gs != null ? `, ${Math.round(p.gs)} kt` : ''}, il y a ${age(p)} s<br>Trafic partiel : pas un anticollision.`); m.addTo(g);
      });
      o.dit(V.length, etat || `Trafic partiel : ${V.length}${haut && Date.now() - t0 < VIEUX * 1000 ? `, ${haut} plus haut` : ''}`, src);   // au-dessus de 10 000 ft : pas dessinés, mais dits
    };
    const lis = async () => {
      clearTimeout(suite); if (mort) return; const c = document.hidden ? null : o.ou();
      if (c) try { const d = await lit(c[0].toFixed(1), c[1].toFixed(1)); if (mort) return; const ici = o.vol ? o.ou() : null, C = ici || c; L = trie(d.l, ici, o.moi).filter((p) => !o.vol || (!p.sol && place({ la: C[0], lo: C[1] }, p).d <= R)); haut = +d.haut || 0; t0 = d.t > Date.now() || Date.now() - d.t > 9e4 ? Date.now() : d.t; etat = ''; src = manque(d.src); } catch (e) { console.warn('trafic', e.message); etat = 'Trafic non lu'; src = ''; }
      if (mort) return; dessine(); suite = setTimeout(lis, PAS);
    };
    const m = setInterval(dessine, 5000); dessine(); lis();
    return { fin() { mort = true; clearTimeout(suite); clearInterval(m); o.map.removeLayer(g); }, n: () => L.filter((p) => age(p) <= VIEUX).length, lis };
  };

  // « Terrain animé » : décollages et atterrissages du jour reçus par l'Open Glider Network (carnet public, lu directement)
  const hm = (t) => new Date(t * 1e3).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
  function mouvements(d, now) {
    if (!d || !Array.isArray(d.flights)) return 'Mouvements du jour non lus.';
    const M = d.flights.flatMap((f) => [f.start_tsp, f.stop_tsp]).filter((t) => t > now - 864e2 && t <= now + 60).sort((a, b) => b - a), n = d.flights.length, p = d.flights.filter((f) => ((d.devices || [])[f.device] || {}).aircraft_type === 1).length, r = M.filter((t) => t > now - 1800).length;
    if (!M.length) return 'Aucun décollage reçu aujourd\'hui. Cela ne veut pas dire que le terrain est vide ou fermé.';
    return `<b>${r ? `Terrain animé : ${r} mouvement${r > 1 ? 's' : ''} en 30 min` : `Dernier mouvement reçu à ${hm(M[0])}`}</b><br>${n} vol${n > 1 ? 's' : ''} reçu${n > 1 ? 's' : ''} aujourd'hui${p ? `, dont ${p} de planeur` : ''}. Beaucoup de vols ne sont pas reçus.`;
  }
  console.assert((() => { const N = 1e6, d = { devices: [{ aircraft_type: 1 }, { aircraft_type: 2 }], flights: [{ device: 0, start_tsp: N - 900, stop_tsp: null }, { device: 1, start_tsp: N - 7200, stop_tsp: N - 600 }] }; return /animé : 2 mouvements/.test(mouvements(d, N)) && /2 vols reçus aujourd'hui, dont 1 de planeur/.test(mouvements(d, N)) && /Dernier mouvement/.test(mouvements(d, N + 3600)) && /ne veut pas dire/.test(mouvements({ flights: [] }, N)) && /non lus/.test(mouvements(null, N)); })(), 'trafic : mouvements du jour');
  window.AWW_trafic = (z, ids) => {
    const T = ids.map((i) => A.aptByIcao[i]).filter(Boolean).map((a) => ({ i: a.icao, n: a.name || a.n || '', la: +a.la, lo: +a.lo })); let ici = 0, suite = 0, debut = Date.now();
    if (!T.length) { z.innerHTML = '<section class="p-carte"><p>Terrain inconnu.</p></section>'; return; }
    z.innerHTML = `<section class="p-carte">${T.length > 1 ? `<div class="p-actes">${T.map((t, k) => `<button type="button" class="p-bt" data-k="${k}">${esc(t.i)}</button>`).join('')}</div>` : ''}<h3 class="f-h"></h3><p class="f-j"></p><div class="f-v" aria-live="off"></div></section>
      <section class="p-carte"><p><b>Beaucoup d'avions n'apparaissent pas</b> : ceux qui n'ont ni ADS-B ni FLARM, ceux qui refusent d'être suivis, ou trop bas pour être reçus. Une liste vide ne veut pas dire un ciel vide. Ce n'est pas un anticollision : regarde dehors et écoute la radio.</p><p class="p-mot">Altitude calée sur 1013 hPa, ou « GPS » pour FLARM : jamais sur le QNH. Distance depuis le terrain. Réseaux bénévoles : <a href="https://www.adsb.lol" target="_blank" rel="noopener">adsb.lol</a> et <a href="https://www.glidernet.org" target="_blank" rel="noopener">Open Glider Network</a> (licence ODbL), <a href="https://adsb.fi" target="_blank" rel="noopener">adsb.fi</a>.</p></section>`;
    const lis = async () => {
      clearTimeout(suite); if (!z.isConnected) return; const t = T[ici], v = z.querySelector('.f-v');
      if (Date.now() - debut > FIN) { v.insertAdjacentHTML('beforeend', '<p><button type="button" class="p-bt" data-k="">Relire</button></p>'); return; }
      if (!document.hidden) try {
        const d = await lit(t.la.toFixed(2), t.lo.toFixed(2)); if (t !== T[ici]) return;
        const L = d.l.map((x) => place(t, x)).filter((p) => p.d <= R).sort((a, b) => a.d - b.d);
        v.innerHTML = `${plan(L)}<p><b>${L.length ? `${L.length} avion${L.length > 1 ? 's' : ''} reçu${L.length > 1 ? 's' : ''}` : 'Aucun avion reçu'}</b> à moins de ${R} NM sous 10 000 ft, à ${new Date(d.t).toLocaleTimeString('fr-FR')}.${d.haut ? ` ${d.haut} plus haut.` : ''}${manque(d.src) ? ` <b>${manque(d.src)}.</b>` : ''}</p>${L.length ? `<ul>${L.map(ligne).join('')}</ul>` : ''}`;
      } catch (e) { console.warn('trafic', e.message); if (t === T[ici]) v.innerHTML = '<p><b>Trafic non lu</b> : service indisponible ou pas de réseau. Ce n\'est pas un ciel vide.</p>'; }
      if (t === T[ici]) suite = setTimeout(lis, PAS);
    };
    const jour = async (t) => {
      const e = z.querySelector('.f-j'); e.textContent = 'Mouvements du jour : lecture…'; let d = null;
      try { const r = await fetch(`https://flightbook.glidernet.org/api/logbook/${t.i}`, { signal: AbortSignal.timeout(12000) }); if (!r.ok) throw new Error(`HTTP ${r.status}`); d = await r.json(); } catch (x) { console.warn('mouvements', x.message); }
      if (t === T[ici]) e.innerHTML = mouvements(d, Date.now() / 1e3);
    };
    const choisis = (k) => { ici = k; debut = Date.now(); z.querySelector('.f-h').textContent = `Autour de ${T[k].i}`; z.querySelector('.f-v').innerHTML = '<p>Lecture…</p>'; jour(T[k]); z.querySelectorAll('[data-k]').forEach((b) => b.setAttribute('aria-pressed', +b.dataset.k === k)); lis(); };
    z.addEventListener('click', (e) => { const b = e.target.closest('[data-k]'); if (b) choisis(b.dataset.k === '' ? ici : +b.dataset.k); }); choisis(0);
  };
})();
