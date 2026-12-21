/* Tableau de bord météo des terrains (chargé au premier clic sur « Météo des terrains »).
 * Une carte par terrain : METAR décodé et son âge, TAF heure par heure et ses évolutions, vent sur 24 h, webcam datée.
 * Filtres retenus sur l'appareil. Seuils d'âge choisis par le site (pas une règle) ; le METAR et le TAF officiels font foi. */
(() => {
  const A = window.AWW, esc = A.esc;
  // âge du METAR : vert ≤ 45 min, orange ≤ 90 min, rouge au-delà ou absent (mêmes seuils que la carte)
  const metarState = (min) => (min == null ? 'bad' : min <= 45 ? 'ok' : min <= 90 ? 'mid' : 'bad');
  // TAF : rouge absent ou périmé, orange pas encore en vigueur (émis en avance), vert en vigueur
  const tafState = (t, now) => (!t || !t.validTimeFrom ? 'bad' : now / 1000 >= t.validTimeTo ? 'bad' : now / 1000 < t.validTimeFrom ? 'mid' : 'ok');
  console.assert(metarState(10) === 'ok' && metarState(60) === 'mid' && metarState(91) === 'bad' && metarState(null) === 'bad'
    && tafState({ validTimeFrom: 100, validTimeTo: 200 }, 150e3) === 'ok' && tafState({ validTimeFrom: 100, validTimeTo: 200 }, 50e3) === 'mid'
    && tafState({ validTimeFrom: 100, validTimeTo: 200 }, 200e3) === 'bad' && tafState(null, 0) === 'bad', 'dash : états METAR / TAF');

  const filt = () => ({ mode: 'favs', ref: '', km: 50, cat: '', need: '', ...A.store.get('dashF', {}) });
  let pos = null;   // position de l'appareil, demandée seulement par « Ma position »
  // terrains à afficher : favoris, ou rayon autour d'un terrain (ou de ma position) ; puis catégorie et METAR / TAF présents
  function dashIds(f, c) {
    const R = /^(VFR|MVFR|IFR|LIFR)$/.test(f.cat) ? f.cat : '', has = (i) => (f.need === 'metar' ? !!c.metars[i] : f.need === 'taf' ? !!c.tafs[i] : f.need === 'both' ? !!(c.metars[i] && c.tafs[i]) : true);
    let ids;
    if (f.mode === 'near') {
      const ctr = f.ref === 'POS' ? c.pos : c.apt[f.ref] ? [+c.apt[f.ref].la, +c.apt[f.ref].lo] : null;
      if (!ctr) return [];
      ids = Object.values(c.apt).filter((a) => c.metars[a.icao] || c.tafs[a.icao]).map((a) => ({ i: a.icao, d: c.dist(ctr[0], ctr[1], +a.la, +a.lo) }))
        .filter((x) => x.d <= f.km).sort((x, y) => x.d - y.d).map((x) => x.i);
    } else ids = c.favs.filter((i) => c.apt[i]);
    return ids.filter((i) => has(i) && (!R || (c.metars[i] || {}).fltCat === R)).slice(0, 40);
  }
  console.assert((() => {
    const apt = { LFBP: { icao: 'LFBP', la: 43.38, lo: -0.42 }, LFBT: { icao: 'LFBT', la: 43.18, lo: 0 }, LFBZ: { icao: 'LFBZ', la: 43.47, lo: -1.52 } };
    const c = { apt, metars: { LFBP: { fltCat: 'VFR' }, LFBT: { fltCat: 'MVFR' } }, tafs: { LFBP: {} }, favs: ['LFBZ', 'LFBP', 'XXXX'], pos: null, dist: (a, b, x, y) => Math.hypot(a - x, b - y) * 100 };
    return dashIds({ mode: 'favs', need: '' }, c).join() === 'LFBZ,LFBP' && dashIds({ mode: 'favs', need: 'both' }, c).join() === 'LFBP'
      && dashIds({ mode: 'near', ref: 'LFBP', km: 50, cat: '' }, c).join() === 'LFBP,LFBT' && dashIds({ mode: 'near', ref: 'LFBP', km: 50, cat: 'MVFR' }, c).join() === 'LFBT'
      && !dashIds({ mode: 'near', ref: 'POS', km: 50 }, c).length;
  })(), 'dashIds : favoris, rayon, catégorie, METAR / TAF présents');

  // vent moyen (trait) et rafales (points) sur 24 h, catégorie de vol en bas ; vide sous 2 METAR
  function sparkSvg(list, now = Date.now()) {
    const obs = (list || []).filter((m, i, l) => m && m.obsTime && now / 1000 - m.obsTime <= 86400 && l.findIndex((z) => z && z.obsTime === m.obsTime) === i).sort((x, y) => x.obsTime - y.obsTime);
    if (obs.length < 2) return '';
    const W = 240, H = 44, x = (t) => ((1 - (now / 1000 - t) / 86400) * W).toFixed(1), top = Math.max(20, ...obs.map((m) => Math.max(m.wspd || 0, m.wgst || 0)));
    const y = (v) => (H - 10 - (v / top) * (H - 16)).toFixed(1);
    return `<svg class="dash-spark" viewBox="0 0 ${W} ${H}" role="img" aria-label="Vent sur 24 h : ${obs.length} METAR, jusqu'à ${top} kt">`
      + `<polyline points="${obs.map((m) => `${x(m.obsTime)},${y(m.wspd || 0)}`).join(' ')}"/>`
      + obs.filter((m) => m.wgst).map((m) => `<circle cx="${x(m.obsTime)}" cy="${y(m.wgst)}" r="1.8"/>`).join('')
      + obs.map((m, i) => `<rect class="c-${m.fltCat || 'UNK'}" x="${x(m.obsTime)}" y="${H - 5}" width="${Math.max(1, x((obs[i + 1] || { obsTime: now / 1000 }).obsTime) - x(m.obsTime)).toFixed(1)}" height="5"/>`).join('')
      + `<text x="2" y="9">${top} kt</text><text x="${W - 2}" y="9" text-anchor="end">maintenant</text><text x="2" y="${H - 7}">−24 h</text></svg>`;
  }
  console.assert(sparkSvg([], 0) === '' && /polyline/.test(sparkSvg([{ obsTime: 1000, wspd: 10, fltCat: 'VFR' }, { obsTime: 4600, wspd: 15, wgst: 28, fltCat: 'MVFR' }], 5000e3))
    && /jusqu'à 28 kt/.test(sparkSvg([{ obsTime: 1000, wspd: 10 }, { obsTime: 4600, wspd: 15, wgst: 28 }], 5000e3)), 'sparkSvg');

  const hm = (s) => new Date(s * 1000).toISOString().slice(11, 16);
  const ago = (min) => (min < 90 ? `${min} min` : `${Math.round(min / 60)} h`);
  const dot = (st, txt) => `<span class="q q-${st}">${esc(txt)}</span>`;
  // webcam la plus proche (10 km) avec image : heure de l'image (Last-Modified lu par la collecte) et état
  function camHtml(a) {
    const st = A.camStatus || {}, near = A.SOURCES.filter((s) => s.t === 'cam' && s.img && !s.dead && A.distKm(+a.la, +a.lo, s.la, s.lo) <= 10)
      .sort((p, q) => A.distKm(+a.la, +a.lo, p.la, p.lo) - A.distKm(+a.la, +a.lo, q.la, q.lo))[0];
    if (!near) return '';
    const im = ((st.imgs || {})[near.img]) || {}, lm = im.lm ? Date.parse(im.lm) : null, old = near.frozen || near.oldPreview;
    const when = lm ? `image de ${new Date(lm).toISOString().slice(11, 16)} UTC le ${new Date(lm).toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit' })} (contrôle de la collecte)` : 'heure de l\'image inconnue';
    return `<figure class="dash-cam"><a href="${esc(near.u)}" target="_blank" rel="noopener"><img loading="lazy" alt="${esc(near.n)}" src="${esc(near.img)}"></a>
      <figcaption>${dot(old ? 'bad' : lm && Date.now() - lm > 3 * 36e5 ? 'mid' : lm ? 'ok' : 'mid', old ? 'image figée' : 'webcam')} ${esc(near.n)} · ${esc(when)}</figcaption></figure>`;
  }
  function cardHtml(i, now = Date.now()) {
    const a = A.aptByIcao[i], m = A.metars[i], t = A.tafs[i], mins = A.store.get('minima', {});
    const qfus = ((A.escaleOf(i) || {}).qfu || []).map(Number).filter((x) => x > 0), trend = A.metarTrend([...(A.metHist[i] || []), m].filter(Boolean));
    const o = A.cmpCells(m, t && t.rawTAF, qfus, mins, trend, now), age = m ? Math.round((now / 1000 - m.obsTime) / 60) : null;
    const tafAge = t && t.issueTime ? Math.round((now - Date.parse(t.issueTime)) / 6e4) : null, ts = tafState(t, now);
    const cl = m ? (m.clouds || []).map((c) => `${c.cover === 'OVX' ? 'VV' : c.cover}${c.base == null ? ' ///' : ` ${c.base} ft`}`).join(', ') : '';
    return `<article class="dash-card" data-cat="${m ? m.fltCat || 'UNK' : 'NONE'}">
      <header><button class="linkish" data-open="${esc(i)}"><b class="icao">${esc(i)}</b> ${esc(a.name || '')}</button>${m ? `<span class="cat c-${m.fltCat || 'UNK'}">${m.fltCat || '?'}</span>` : ''}</header>
      ${m ? `<p class="meta">${dot(metarState(age), `METAR ${hm(m.obsTime)} UTC, il y a ${ago(age)}`)}</p>
      <dl><dt>Vent</dt><dd>${esc(o.wind)}${m.wvar ? ` (${m.wvar.join('–')}°)` : ''}</dd><dt>Visibilité</dt><dd>${esc(o.vis)}</dd><dt>Temps</dt><dd>${esc(m.wxString || '—')}</dd>
        <dt>Nuages</dt><dd>${esc(cl || (/CAVOK/.test(m.rawOb) ? 'CAVOK' : '—'))}</dd><dt>T / Td</dt><dd>${m.temp ?? '?'} / ${m.dewp ?? '?'} °C</dd><dt>QNH</dt><dd>${m.altim ? m.altim + ' hPa' : '—'}</dd><dt>Piste</dt><dd>${esc(o.rwy)}</dd></dl>
      <p class="meta">Tendance : ${esc(o.trend)} · minimums : ${esc(o.mins)}</p>
      <details><summary>METAR brut</summary><pre>${esc(m.rawOb)}</pre></details>` : `<p class="meta">${dot('bad', 'pas de METAR')}</p>`}
      ${t ? `<p class="meta">${dot(ts, `TAF émis ${t.issueTime.slice(11, 16)} UTC, il y a ${ago(tafAge)}`)} · valable ${t.validTimeFrom ? `${hm(t.validTimeFrom)} → ${hm(t.validTimeTo)} UTC` : 'période illisible'}${ts === 'bad' ? ' : <b>périmé</b>' : ts === 'mid' ? ' : pas encore en vigueur' : ''}</p>
      ${A.tafBarHtml(t.rawTAF)}<details><summary>Évolutions du TAF (BECMG, TEMPO, PROB, FM)</summary>${A.tafHtml(t.rawTAF)}<pre>${esc(t.rawTAF)}</pre></details>` : `<p class="meta">${dot('bad', 'pas de TAF')}</p>`}
      ${sparkSvg([...(A.metHist[i] || []), m].filter(Boolean), now)}
      ${camHtml(a)}
    </article>`;
  }
  function render() {
    const f = filt(); if (f.mode === 'near' && !f.ref) f.ref = A.favs()[0] || '';
    const c = { apt: A.aptByIcao, metars: A.metars, tafs: A.tafs, favs: A.favs(), pos, dist: A.distKm }, ids = dashIds(f, c);
    const opt = (v, l, cur) => `<option value="${v}"${v === cur ? ' selected' : ''}>${l}</option>`;
    const html = `<div class="dash-f">
        <select data-f="mode" aria-label="Terrains">${opt('favs', 'Mes favoris', f.mode)}${opt('near', 'Autour de…', f.mode)}</select>
        ${f.mode === 'near' ? `<input data-f="ref" value="${esc(f.ref === 'POS' ? '' : f.ref)}" placeholder="${f.ref === 'POS' ? 'ma position' : 'OACI'}" maxlength="4" size="5" aria-label="Terrain de référence"><button type="button" class="btn" data-pos>📍 Ma position</button>
        <select data-f="km" aria-label="Rayon">${[25, 50, 100, 150].map((k) => opt(String(k), `${k} km`, String(f.km))).join('')}</select>` : ''}
        <select data-f="cat" aria-label="Catégorie">${opt('', 'Toutes catégories', f.cat)}${['VFR', 'MVFR', 'IFR', 'LIFR'].map((k) => opt(k, k, f.cat)).join('')}</select>
        <select data-f="need" aria-label="Données présentes">${opt('', 'METAR ou TAF', f.need)}${opt('metar', 'Avec METAR', f.need)}${opt('taf', 'Avec TAF', f.need)}${opt('both', 'METAR et TAF', f.need)}</select></div>
      <p class="meta">Âge : vert ≤ 45 min, orange ≤ 90 min, rouge au-delà (seuils du site). Frise TAF simplifiée : le TAF fait foi. ${ids.length} terrain(s).</p>
      ${ids.length ? `<div class="dash-grid">${ids.map((i) => cardHtml(i)).join('')}</div>` : `<p>${f.mode === 'favs' ? 'Aucun favori : ★ dans la fiche d\'un terrain pour en ajouter, ou choisis « Autour de… ».' : 'Aucun terrain avec METAR ou TAF dans ce rayon.'}</p>`}`;
    A.showPanel('Météo des terrains', html);
    const box = document.getElementById('detail'); box.classList.add('wide');
    box.querySelectorAll('[data-f]').forEach((el) => el.addEventListener('change', () => {
      const v = el.dataset.f === 'ref' ? el.value.trim().toUpperCase() : el.dataset.f === 'km' ? +el.value : el.value;
      A.store.set('dashF', { ...filt(), [el.dataset.f]: v }); render();
    }));
    const p = box.querySelector('[data-pos]');
    if (p) p.addEventListener('click', () => navigator.geolocation && navigator.geolocation.getCurrentPosition(
      (g) => { pos = [g.coords.latitude, g.coords.longitude]; A.store.set('dashF', { ...filt(), ref: 'POS' }); render(); },
      () => { p.textContent = '📍 Position refusée'; }, { timeout: 10000, maximumAge: 300000 }));
    box.querySelectorAll('[data-open]').forEach((b) => b.addEventListener('click', () => A.showAerodrome(b.dataset.open)));
  }
  window.AWW_DASH = { open: render };
})();
