/* « Avions autour du terrain », avant de partir : avions reçus en ADS-B à moins de 15 NM et sous 10 000 ft (connector/trafic.js, source adsb.lol). Positions par rapport au terrain, jamais par rapport au pilote ; rien en vol : ce n'est pas un anticollision. */
(function () {
  const A = window.AWW; if (!A) return;
  const { esc } = A, URL_ = 'https://aero-meteo-mcp.aero-meteo-ouest.workers.dev/trafic', PAS = 15e3, FIN = 10 * 6e4, R = 15, VENTS = ['nord', 'nord-est', 'est', 'sud-est', 'sud', 'sud-ouest', 'ouest', 'nord-ouest'];
  // position par rapport au terrain (petites distances) : NM, relèvement en degrés vrais
  const place = (T, x) => { const n = (x.la - T.la) * 60, e = (x.lo - T.lo) * 60 * Math.cos(T.la * Math.PI / 180), d = Math.hypot(n, e); return { ...x, n, e, d, br: (Math.atan2(e, n) * 180 / Math.PI + 360) % 360 }; };
  const vers = (p) => p.trk != null && p.gs > 30 && p.d > 1 && Math.abs(((p.trk - p.br - 180) % 360 + 540) % 360 - 180) < 25;
  console.assert((() => { const p = place({ la: 43, lo: 0 }, { la: 43.1, lo: 0, trk: 180, gs: 90 }), q = place({ la: 43, lo: 0 }, { la: 43, lo: .1, trk: 90, gs: 90 }); return Math.round(p.d) === 6 && p.br === 0 && vers(p) && Math.round(q.br) === 90 && Math.abs(q.d - 4.39) < .02 && !vers(q) && !vers({ ...p, trk: null }); })(), 'trafic : place et sens');
  const nom = (p) => p.r || 'Sans immatriculation', alt = (p) => (p.sol ? 'au sol' : p.alt == null ? 'altitude inconnue' : `${Math.round(p.alt / 100) * 100} ft`);
  const ligne = (p) => `<li><b>${esc(nom(p))}</b>${p.ty ? ` ${esc(p.ty)}` : ''}<br>${p.d < 1 ? 'sur le terrain' : `${Math.round(p.d)} NM au ${VENTS[Math.round(p.br / 45) % 8].replace(/^(est|ouest)$/, (v) => `~${v}`)}`.replace('au ~', 'à l\'')}, ${alt(p)}${p.sol || p.vs == null || Math.abs(p.vs) < 300 ? '' : p.vs > 0 ? ', monte' : ', descend'}${!p.sol && p.gs != null ? `, ${Math.round(p.gs)} kt` : ''}${vers(p) ? ', vers le terrain' : ''}${p.age > 15 ? ` (il y a ${p.age} s)` : ''}</li>`;
  const plan = (L) => `<svg class="f-plan" viewBox="-160 -160 320 320" role="img" aria-label="Plan : ${L.length} avion${L.length > 1 ? 's' : ''} autour du terrain, nord en haut">${[5, 10, 15].map((r) => `<circle r="${r * 10}"/><text y="${-r * 10 + 12}">${r} NM</text>`).join('')}<path class="f-t" d="M-6 0H6M0-6V6"/>${L.map((p) => `<g transform="translate(${(p.e * 10).toFixed(1)} ${(-p.n * 10).toFixed(1)})">${p.trk == null || p.sol ? '<circle class="f-a" r="4"/>' : `<path class="f-a" transform="rotate(${Math.round(p.trk)})" d="M0-9L6 7L0 3L-6 7Z"/>`}</g>`).join('')}</svg>`;
  window.AWW_trafic = (z, ids) => {
    const T = ids.map((i) => A.aptByIcao[i]).filter(Boolean).map((a) => ({ i: a.icao, n: a.name || a.n || '', la: +a.la, lo: +a.lo })); let ici = 0, suite = 0, debut = Date.now();
    if (!T.length) { z.innerHTML = '<section class="p-carte"><p>Terrain inconnu.</p></section>'; return; }
    z.innerHTML = `<section class="p-carte">${T.length > 1 ? `<div class="p-actes">${T.map((t, k) => `<button type="button" class="p-bt" data-k="${k}">${esc(t.i)}</button>`).join('')}</div>` : ''}<h3 class="f-h"></h3><div class="f-v" aria-live="off"></div></section>
      <section class="p-carte"><p><b>Beaucoup d'avions n'apparaissent pas</b> : ULM, planeurs, avions légers sans ADS-B, ou trop bas pour être reçus. Une liste vide ne veut pas dire un ciel vide. Ce n'est pas un anticollision : à regarder avant de partir, jamais en vol.</p><p class="p-mot">Altitude calée sur 1013 hPa, pas sur le QNH. Distance depuis le terrain. Données : <a href="https://www.adsb.lol" target="_blank" rel="noopener">adsb.lol</a>, réseau bénévole, licence ODbL.</p></section>`;
    const lis = async () => {
      clearTimeout(suite); if (!z.isConnected) return; const t = T[ici], v = z.querySelector('.f-v');
      if (Date.now() - debut > FIN) { v.insertAdjacentHTML('beforeend', '<p><button type="button" class="p-bt" data-k="">Relire</button></p>'); return; }
      if (!document.hidden) try {
        const r = await fetch(`${URL_}?la=${t.la.toFixed(2)}&lo=${t.lo.toFixed(2)}`, { signal: AbortSignal.timeout(12000) }), d = await r.json(); if (!r.ok || !Array.isArray(d.l)) throw new Error(d.error); if (t !== T[ici]) return;
        const L = d.l.map((x) => place(t, x)).filter((p) => p.d <= R).sort((a, b) => a.d - b.d);
        v.innerHTML = `${plan(L)}<p><b>${L.length ? `${L.length} avion${L.length > 1 ? 's' : ''} reçu${L.length > 1 ? 's' : ''}` : 'Aucun avion reçu'}</b> à moins de ${R} NM sous 10 000 ft, à ${new Date(d.t).toLocaleTimeString('fr-FR')}.${d.haut ? ` ${d.haut} plus haut.` : ''}</p>${L.length ? `<ul>${L.map(ligne).join('')}</ul>` : ''}`;
      } catch (e) { console.warn('trafic', e.message); if (t === T[ici]) v.innerHTML = '<p><b>Trafic non lu</b> : service indisponible ou pas de réseau. Ce n\'est pas un ciel vide.</p>'; }
      if (t === T[ici]) suite = setTimeout(lis, PAS);
    };
    const choisis = (k) => { ici = k; debut = Date.now(); z.querySelector('.f-h').textContent = `Autour de ${T[k].i}`; z.querySelector('.f-v').innerHTML = '<p>Lecture…</p>'; z.querySelectorAll('[data-k]').forEach((b) => b.setAttribute('aria-pressed', +b.dataset.k === k)); lis(); };
    z.addEventListener('click', (e) => { const b = e.target.closest('[data-k]'); if (b) choisis(b.dataset.k === '' ? ici : +b.dataset.k); }); choisis(0);
  };
})();
