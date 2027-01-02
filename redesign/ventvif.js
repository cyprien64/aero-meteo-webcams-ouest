/* « Vent animé » : le vent prévu qui coule sur la carte, à l'altitude choisie, avec la route. Prévision déjà collectée pour chaque terrain (data/live/adwx.json, toutes les 3 h) : aucune requête de plus.
   Entre les terrains, le vent est une moyenne pondérée par la distance : ni relief, ni brise, ni onde. Plus de 45 NM sans terrain connu : rien n'est dessiné. */
(function () {
  const A = window.AWW, PV = A && A.prep, L = A && A.L; if (!PV || !L) return;
  const rad = Math.PI / 180, K = (la) => [60, 60 * Math.cos(la * rad)], esc = A.esc;
  // S : [{ p, u, v }] (u vers l'est, v vers le nord, en kt) → vent en un point, ou null loin de tout terrain
  const champ = (S) => (la, lo) => { const k = K(la); let w = 0, u = 0, v = 0, pres = 1e9; for (const s of S) { const y = (s.p[0] - la) * k[0], x = (s.p[1] - lo) * k[1], d = x * x + y * y; if (d > 1e4) continue; if (d < pres) pres = d; const q = 1 / (d + 25) ** 2; w += q; u += q * s.u; v += q * s.v; } return pres <= 2025 ? { u: u / w, v: v / w } : null; };
  const uv = (dir, spd) => ({ u: -spd * Math.sin(dir * rad), v: -spd * Math.cos(dir * rad) }), dv = (c) => ({ spd: Math.hypot(c.u, c.v), dir: (Math.atan2(-c.u, -c.v) / rad + 360) % 360 });
  // temps de vol avec ce vent, et vent de face moyen (négatif : arrière). legs : { a, b, dist, tc } ; null si un bout de route est sans vent connu
  function surRoute(legs, tas, W) { let avec = 0, sans = 0; for (const l of legs) { const n = Math.max(1, Math.ceil(l.dist / 10)); for (let i = 0; i < n; i++) { const q = (i + .5) / n, c = W(l.a[0] + (l.b[0] - l.a[0]) * q, l.a[1] + (l.b[1] - l.a[1]) * q); if (!c) return null; const f = c.u * Math.sin(l.tc * rad) + c.v * Math.cos(l.tc * rad), t = c.u * Math.cos(l.tc * rad) - c.v * Math.sin(l.tc * rad), gs = Math.sqrt(Math.max(0, tas * tas - t * t)) + f; if (gs < 20) return null; avec += l.dist / n / gs * 60; sans += l.dist / n / tas * 60; } } const d = legs.reduce((s, l) => s + l.dist, 0); return { min: avec, sans, face: tas - d / avec * 60 }; }
  console.assert((() => { const W = champ([{ p: [44, 0], ...uv(270, 20) }, { p: [44, 1], ...uv(270, 20) }]), c = dv(W(44, .5)), l = [{ a: [44, 0], b: [44, 1], dist: 43, tc: 90 }], r = surRoute(l, 100, W), z = surRoute([{ ...l[0], tc: 270 }], 100, W);
    return Math.round(c.spd) === 20 && Math.round(c.dir) === 270 && W(48, 0) === null && Math.round(r.face) === -20 && Math.round(z.face) === 20 && r.min < r.sans && surRoute([{ ...l[0], a: [48, 0], b: [48, 1] }], 100, W) === null; })(), 'vent animé : champ et route');
  const TEINTE = [[10, '#8FB8FF'], [20, '#FFFFFF'], [30, '#FFD166'], [45, '#FF9142'], [1e9, '#FF5A4F']], rang = (s) => TEINTE.findIndex(([m]) => s < m);

  window.AWW_ventvif = (z, trip) => {
    z.innerHTML = '<div class="w-carte"></div><p class="w-point" role="status" hidden></p><div class="w-bas"><div class="w-alt" role="group" aria-label="Altitude"></div><div class="w-h"><button type="button" data-w="joue" aria-label="Faire défiler les heures">▶</button><input type="range" min="0" step="1" value="0" aria-label="Heure de la prévision"><b></b></div><p class="w-txt" role="status">Chargement de la prévision…</p><p class="w-leg"></p></div>';
    const $ = (s) => z.querySelector(s), m = window.AWW_minicarte($('.w-carte'), true), toile = document.createElement('canvas'), x = toile.getContext('2d'), fixe = matchMedia('(prefers-reduced-motion: reduce)').matches; toile.className = 'w-vent'; m.getContainer().append(toile);
    const legs = trip ? trip.flatMap((b) => b.legs) : [], tas = trip ? trip[0].f.tas : 0, prevue = trip ? Math.round((trip[0].legs[0].ft || trip[0].f.ft) / 100) * 100 : 0;
    const ALT = [[0, 'Sol'], [2500, '2 500 ft'], [4500, '4 500 ft'], [6500, '6 500 ft'], [9500, '9 500 ft']]; if (prevue && !ALT.some(([f]) => f === prevue)) ALT.push([prevue, `${prevue.toLocaleString('fr-FR')} ft`]); ALT.sort((a, b) => a[0] - b[0]);
    let ft = prevue || 2500, D = null, H = [], W = null, G = null, P = [], raf = 0, joue = 0, clos = false, der = 0, dpr = 1, larg = 0, haut = 0;
    $('.w-alt').innerHTML = ALT.map(([f, t]) => `<button type="button" data-ft="${f}">${t}</button>`).join(''); $('.w-leg').innerHTML = TEINTE.map(([s, c], i) => `<span><i data-t="${i}"></i>${s > 1e3 ? '45 kt et plus' : `${i ? TEINTE[i - 1][0] : 0} à ${s}`}</span>`).join(''); z.querySelectorAll('.w-leg i').forEach((i) => { i.style.background = TEINTE[+i.dataset.t][1]; });
    if (legs.length) { const R = [legs[0].a, ...legs.map((l) => l.b)]; L.polyline(R, { color: '#0A1A2F', weight: 8, opacity: .6, interactive: false }).addTo(m); L.polyline(R, { color: '#FF4FA3', weight: 4, interactive: false }).addTo(m); [trip[0].f.dep, ...trip.map((b) => b.f.arr)].forEach((i) => { const a = A.aptByIcao[i]; if (a) L.marker([+a.la, +a.lo], { interactive: false, keyboard: false, icon: L.divIcon({ className: 'w-ad', html: `<b>${esc(i)}</b>`, iconSize: [60, 20], iconAnchor: [30, -6] }) }).addTo(m); }); }
    const cadre = () => { m.invalidateSize(); if (legs.length) m.fitBounds(L.latLngBounds(legs.flatMap((l) => [l.a, l.b])).pad(.35), { animate: false }); else m.setView([46.4, 2.2], innerWidth < 700 ? 5 : 6, { animate: false }); };

    const heure = () => H[+$('input').value];
    function calcule() {   // vent de chaque terrain à l'heure et à l'altitude choisies, puis le texte
      const t = heure(), S = []; for (const a of A.APTS) { if (!D.data[a.icao]) continue; const h = D.h[a.icao] = D.h[a.icao] || PV.adwxHourly(D, a.icao), k = h.time.indexOf(t); if (k < 0) continue; const w = ft ? PV.adwxWindAt(h, k, +a.elev || 0, Math.max(ft, (+a.elev || 0) + 590)) : h.wind_speed_10m[k] == null || h.wind_direction_10m[k] == null ? null : { spd: h.wind_speed_10m[k], dir: h.wind_direction_10m[k] }; if (w) S.push({ p: [+a.la, +a.lo], ...uv(w.dir, w.spd) }); }
      W = champ(S); z.querySelectorAll('[data-ft]').forEach((b) => b.setAttribute('aria-pressed', String(+b.dataset.ft === ft)));
      const d = new Date(`${t}Z`), r = legs.length && surRoute(legs, tas, W), e = r && Math.round(r.min - r.sans), f = r && Math.round(r.face); $('.w-h b').textContent = d.toLocaleString('fr-FR', { weekday: 'short', hour: '2-digit', minute: '2-digit' });
      $('.w-txt').textContent = `${!S.length ? 'Pas de vent prévu à cette heure.' : !legs.length ? 'Touche la carte pour lire le vent.' : !r ? 'Vent inconnu sur une partie de ta route : à vérifier.' : `Sur ta route : ${Math.abs(f) < 2 ? 'ni vent de face ni vent arrière' : `${Math.abs(f)} kt ${f > 0 ? 'de face' : 'dans le dos'}`} en moyenne, ${e ? `${Math.abs(e)} min ${e > 0 ? 'de plus' : 'de moins'}` : 'même durée'} que sans vent.`}${D.vieux ? ' Prévision de plus de 12 h : à vérifier.' : ''}`; grille();
    }
    function grille() {   // vent par carré de 16 points d'écran
      if (!W) return; const s = m.getSize(); dpr = Math.min(2, devicePixelRatio || 1); larg = s.x; haut = s.y; toile.width = s.x * dpr; toile.height = s.y * dpr; toile.style.width = `${s.x}px`; toile.style.height = `${s.y}px`; x.setTransform(dpr, 0, 0, dpr, 0, 0); x.lineCap = 'round';
      const c = Math.ceil(s.x / 16) + 1, l = Math.ceil(s.y / 16) + 1; G = { c, l, u: new Float32Array(c * l).fill(NaN), v: new Float32Array(c * l) };
      for (let j = 0; j < l; j++) for (let i = 0; i < c; i++) { const q = m.containerPointToLatLng([i * 16, j * 16]), w = W(q.lat, q.lng); if (w) { G.u[j * c + i] = w.u; G.v[j * c + i] = w.v; } }
      P = Array.from({ length: Math.min(2200, Math.round(s.x * s.y / 420)) }, () => ne({})); if (fixe) { x.globalAlpha = .55; for (let i = 0; i < 26; i++) pas(1.6); } else if (!raf) raf = requestAnimationFrame(boucle);
    }
    const ne = (p) => { p.x = Math.random() * larg; p.y = Math.random() * haut; p.n = 20 + Math.random() * 90; return p; };
    function pas(dt) {
      const T = TEINTE.map(() => []); for (const p of P) { const k = Math.round(p.y / 16) * G.c + Math.round(p.x / 16), u = G.u[k], v = G.v[k]; if (!(p.n-- > 0) || u !== u || p.x < 0 || p.y < 0 || p.x > larg || p.y > haut) { if (!fixe || u !== u) ne(p); continue; } const nx = p.x + u * .07 * dt, ny = p.y - v * .07 * dt; T[rang(Math.hypot(u, v))].push(p.x, p.y, nx, ny); p.x = nx; p.y = ny; }
      T.forEach((a, i) => { if (!a.length) return; x.strokeStyle = TEINTE[i][1]; x.lineWidth = 1.5; x.beginPath(); for (let k = 0; k < a.length; k += 4) { x.moveTo(a[k], a[k + 1]); x.lineTo(a[k + 2], a[k + 3]); } x.stroke(); });
    }
    function boucle(t) { if (clos) return; raf = requestAnimationFrame(boucle); if (document.hidden || !G || t - der < 30) return; const dt = Math.min(3, (t - der) / 16.7); der = t; x.globalCompositeOperation = 'destination-in'; x.fillStyle = 'rgba(0,0,0,.93)'; x.fillRect(0, 0, larg, haut); x.globalCompositeOperation = 'source-over'; pas(dt); }
    m.on('movestart zoomstart', () => { G = null; x.clearRect(0, 0, larg, haut); $('.w-point').hidden = true; }).on('moveend zoomend resize', grille);
    m.on('click', (e) => { if (!W) return; const c = W(e.latlng.lat, e.latlng.lng), w = c && dv(c), q = $('.w-point'); q.textContent = w ? `${String(Math.round(w.dir / 10) * 10 || 360).padStart(3, '0')}° ${Math.round(w.spd)} kt${ft ? ` à ${ft.toLocaleString('fr-FR')} ft` : ' au sol'}` : 'Pas de vent connu ici'; q.style.left = `${Math.min(larg - 110, Math.max(110, e.containerPoint.x))}px`; q.style.top = `${e.containerPoint.y}px`; q.hidden = false; });
    const stop = () => { clearInterval(joue); joue = 0; const b = $('[data-w="joue"]'); b.textContent = '▶'; b.setAttribute('aria-label', 'Faire défiler les heures'); };
    z.addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b || !D) return; $('.w-point').hidden = true; if (b.dataset.ft) { ft = +b.dataset.ft; calcule(); } else if (joue) stop(); else { b.textContent = '❚❚'; b.setAttribute('aria-label', 'Arrêter'); joue = setInterval(() => { const i = $('input'); i.value = +i.value >= +i.max ? 0 : +i.value + 1; calcule(); }, 1400); } });
    $('input').addEventListener('input', () => { stop(); if (D) calcule(); });
    A.getLive('adwx.json').then((d) => {
      if (clos) return; if (!d || !d.data || !d.start) throw new Error('vide'); D = { ...d, h: {}, vieux: !(Date.now() - Date.parse(d.generated) < 12 * 36e5) }; const un = PV.adwxHourly(D, Object.keys(D.data)[0]), now = new Date(Date.now() - 18e5).toISOString().slice(0, 13); H = un.time.filter((t) => t.slice(0, 13) >= now).slice(0, 73); if (!H.length) throw new Error('trop ancienne');
      const i = $('input'), v = trip ? H.indexOf(`${new Date(+trip[0].depT + 18e5).toISOString().slice(0, 13)}:00`) : 0; i.max = H.length - 1; i.value = Math.max(0, v); cadre(); calcule(); if (trip && v < 0) $('.w-txt').textContent += ' L\'heure de ton vol est hors de la prévision.';
    }).catch((e) => { console.warn('vent animé', e); $('.w-txt').textContent = 'Prévision de vent non disponible. Réessaie plus tard, ou lis les cartes TEMSI et WINTEM.'; });
    setTimeout(() => { if (!clos) cadre(); }, 60);
    return () => { clos = true; cancelAnimationFrame(raf); clearInterval(joue); m.remove(); };
  };
})();
