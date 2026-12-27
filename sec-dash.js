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
  // jour d'une heure UTC par rapport à maintenant : « 12:00 → 12:00 » sans date se lit comme une validité nulle
  const dayWord = (s, now) => { const d = Math.floor(s * 1000 / 864e5) - Math.floor(now / 864e5); return d === 0 ? '' : d === 1 ? ' demain' : d === -1 ? ' hier' : ` le ${new Date(s * 1000).toISOString().slice(8, 10)}/${new Date(s * 1000).toISOString().slice(5, 7)}`; };
  console.assert(dayWord(Date.UTC(2026, 11, 22, 12) / 1000, Date.UTC(2026, 11, 21, 12)) === ' demain' && dayWord(Date.UTC(2026, 11, 21, 6) / 1000, Date.UTC(2026, 11, 21, 12)) === '' && dayWord(Date.UTC(2026, 11, 25, 6) / 1000, Date.UTC(2026, 11, 21, 12)) === ' le 25/12', 'dayWord');
  const ago = (min) => (min < 90 ? `${min} min` : `${Math.round(min / 60)} h`);
  const dot = (st, txt) => `<span class="q q-${st}">${esc(txt)}</span>`;
  // webcam la plus proche (10 km) avec image : heure de l'image (Last-Modified lu par la collecte) et état
  function camHtml(a) {
    const st = A.camStatus || {}, near = A.SOURCES.filter((s) => s.t === 'cam' && s.img && !s.dead && A.distKm(+a.la, +a.lo, s.la, s.lo) <= 10)
      .sort((p, q) => A.distKm(+a.la, +a.lo, p.la, p.lo) - A.distKm(+a.la, +a.lo, q.la, q.lo))[0];
    if (!near) return '';
    const im = ((st.imgs || {})[near.img]) || {}, lm = im.lm ? Date.parse(im.lm) : null, old = near.frozen || near.oldPreview;
    const when = lm ? `image de ${new Date(lm).toISOString().slice(11, 16)} UTC le ${new Date(lm).toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' })} (contrôle de la collecte)` : 'heure de l\'image inconnue';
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
      ${t ? `<p class="meta">${dot(ts, `TAF émis ${t.issueTime.slice(11, 16)} UTC, il y a ${ago(tafAge)}`)} · valable ${t.validTimeFrom ? `${hm(t.validTimeFrom)}${dayWord(t.validTimeFrom, now)} → ${hm(t.validTimeTo)}${dayWord(t.validTimeTo, now)} UTC` : 'période illisible'}${ts === 'bad' ? ' : <b>périmé</b>' : ts === 'mid' ? ' : pas encore en vigueur' : ''}</p>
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
      <p class="meta">Âge : vert ≤ 45 min, orange ≤ 90 min, rouge au-delà (seuils du site). Catégories : VFR = bonnes conditions, MVFR = VFR marginal, IFR = mauvaises, LIFR = très mauvaises (seuils dans la fiche du terrain). Frise TAF simplifiée : le TAF fait foi. ${ids.length} terrain(s). <button type="button" class="btn" data-state>État des données</button></p>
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
    // la fiche reçoit le code lu dans la liste des terrains, jamais le texte de la page (il finit dans le HTML de la fiche)
    box.querySelectorAll('[data-open]').forEach((b) => b.addEventListener('click', () => { const a = A.aptByIcao[b.dataset.open]; if (a) A.showAerodrome(a.icao); }));
    box.querySelector('[data-state]').addEventListener('click', () => state());
  }
  // ---------- État des données : cycle AIRAC, fraîcheur et fiabilité de chaque fichier collecté, journal technique
  const airac = A.airac;   // cycle AIRAC calculé (map.js)
  // deux axes : fraîcheur (âge de la dernière collecte réussie / seuil du site) et fiabilité (dernier essai, cycle AIRAC)
  function fileRow(name, f, lim, cyc, now = Date.now()) {
    const age = f && f.last_ok ? (now - Date.parse(f.last_ok)) / 36e5 : Infinity, st = (f && f.state) || 'absent';
    const fresh = age <= lim ? 'ok' : age <= 2 * lim ? 'mid' : 'bad';
    let rel = /^(ok|repris|gardé)/.test(st) ? 'ok' : /^(suspect|échec \(version)/.test(st) ? 'mid' : 'bad', relWhy = st;
    if (f && f.cycle && cyc && f.cycle < cyc.debut) { rel = 'bad'; relWhy = `cycle AIRAC du ${f.cycle}, ancien : à vérifier sur le SIA`; }
    return { name, age, fresh, rel, relWhy };
  }
  console.assert((() => { const now = Date.parse('2026-12-21T12:00:00Z'), cyc = airac(now);
    const a = fileRow('metar.json', { state: 'ok', last_ok: '2026-12-21T11:00:00Z' }, 3, cyc, now), b = fileRow('metar.json', { state: 'échec', last_ok: '2026-12-21T07:00:00Z' }, 3, cyc, now);
    const c = fileRow('vac.json', { state: 'repris (inchangé)', last_ok: '2026-12-20T02:00:00Z', cycle: '2026-10-29' }, 480, cyc, now), d = fileRow('x.json', null, 3, cyc, now);
    return a.fresh === 'ok' && a.rel === 'ok' && b.fresh === 'mid' && b.rel === 'bad' && c.fresh === 'ok' && c.rel === 'bad' && /ancien/.test(c.relWhy) && d.fresh === 'bad' && d.rel === 'bad'; })(), 'fileRow');
  const agoH = (h) => (!Number.isFinite(h) ? (h === Infinity ? 'jamais' : 'inconnu') : h < 1 ? `il y a ${Math.max(1, Math.round(h * 60))} min` : h < 48 ? `il y a ${Math.round(h)} h` : `il y a ${Math.round(h / 24)} jours`);
  // lecture seule, partagée avec l'écran Aide du nouveau graphisme (redesign/aide.js)
  async function etat() {
    const [st, q, jr] = await Promise.all([A.getLive('status.json').catch(() => null), A.getJSON('data/quality.json', 'default').catch(() => ({ fichiers: {} })), A.getLive('journal.json').catch(() => null)]);
    const cyc = airac(), now = Date.now(), lbl = { ok: 'bon', mid: st ? 'à surveiller' : 'inconnu', bad: 'à vérifier' };
    const runH = st && st.run ? (now - Date.parse(st.run)) / 36e5 : Infinity;
    const rows = Object.entries(q.fichiers || {}).map(([n, x]) => ({ ...(st ? fileRow(n, st.files && st.files[n], x.h, cyc, now) : { age: NaN, fresh: 'mid', rel: 'mid', relWhy: 'état de la collecte illisible' }), nom: x.nom, h: x.h }));
    return { st, q, jr, cyc, runH, rows, lbl, ago: agoH };
  }
  async function state() {
    A.showPanel('État des données', '<p class="meta" data-st-wait>Lecture de l\'état de la collecte…</p>');
    const { st, q, jr, cyc, runH, rows, lbl } = await etat(), box = document.getElementById('detail');
    if (box.hidden || !box.querySelector('[data-st-wait]')) return;   // un autre panneau a été ouvert pendant la lecture
    const ev = ((jr && jr.events) || []).slice().reverse();
    const nm = (f) => ((q.fichiers || {})[f] || {}).nom || f;
    A.showPanel('État des données', `
      <p><b>Cycle AIRAC en vigueur</b> : du ${cyc.debut} au ${cyc.fin} · prochain le ${cyc.suivant} (calcul des cycles de 28 jours ; le SIA fait foi).</p>
      <p>Dernière collecte : <span class="q q-${runH <= 1 ? 'ok' : runH <= 2 ? 'mid' : 'bad'}">${st && st.run ? `${new Date(st.run).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })}, ${agoH(runH)}` : 'inconnue (état de la collecte illisible)'}</span></p>
      <table class="st-t"><caption>Fraîcheur : dernière collecte réussie comparée au seuil du site (pas réglementaire). Fiabilité : dernier essai et cycle AIRAC.</caption>
        <tr><th>Donnée</th><th>Fraîcheur</th><th>Fiabilité</th></tr>
        ${rows.map((r) => `<tr><td>${esc(r.nom)}</td><td><span class="q q-${r.fresh}">${lbl[r.fresh]}</span> ${agoH(r.age)} <small>(seuil ${r.h < 48 ? r.h + ' h' : r.h / 24 + ' j'})</small></td><td><span class="q q-${r.rel}">${lbl[r.rel]}</span> <small>${esc(r.relWhy)}</small></td></tr>`).join('')}</table>
      <h4>Journal technique</h4>
      ${ev.length ? `<ul class="st-j">${ev.map((e) => `<li><small>${esc(new Date(e.t).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' }))}</small> ${esc(nm(e.f))} : ${esc(e.e)}</li>`).join('')}</ul>` : '<p class="meta">Aucun changement noté (le journal note seulement les pannes, les reprises et les nouveaux cycles AIRAC).</p>'}`);
  }
  // ---------- Pistes : choisir un terrain, sa fiche s'ouvre sur « Analyse des pistes »
  function runways() {
    const fv = A.favs().filter((i) => A.aptByIcao[i]);
    A.showPanel('Analyse des pistes', `<p class="meta">Choisis un terrain : sa fiche s'ouvre sur l'analyse des pistes (VAC du SIA croisées avec OurAirports, vent du METAR, ta limite personnelle).</p>
      ${fv.length ? `<div class="row">${fv.map((i) => `<button type="button" class="btn" data-rwy="${esc(i)}">${esc(i)}</button>`).join(' ')}</div>` : ''}
      <div class="dash-f"><input data-rwy-q placeholder="OACI, ex. LFBP" maxlength="8" size="8" aria-label="Code OACI du terrain"><button type="button" class="btn" data-rwy-go>Ouvrir</button></div><p class="meta" data-rwy-msg></p>`);
    const box = document.getElementById('detail'), q = box.querySelector('[data-rwy-q]');
    const go = (i) => {
      const a = A.aptByIcao[i];
      if (!a) { box.querySelector('[data-rwy-msg]').textContent = `${i || '?'} : terrain inconnu de la carte.`; return; }
      i = a.icao; A.showAerodrome(i);   // code de la liste des terrains, pas le texte tapé (il finit dans le HTML de la fiche)
      // la fiche est redessinée quand les pistes OurAirports arrivent : on y retourne quelques fois, sauf si l'utilisateur a bougé ou changé de fiche
      let moved = false; const stop = () => { moved = true; };
      ['wheel', 'touchstart', 'keydown', 'mousedown'].forEach((ev) => box.addEventListener(ev, stop, { once: true, passive: true }));
      [150, 700, 1600].forEach((ms) => setTimeout(() => {
        const h = [...box.querySelectorAll('h4')].find((x) => /Analyse des pistes/.test(x.textContent));
        if (h && !moved && !box.hidden && box.textContent.includes(i)) h.scrollIntoView({ block: 'start' });
      }, ms));
    };
    box.querySelectorAll('[data-rwy]').forEach((b) => b.addEventListener('click', () => go(b.dataset.rwy)));
    box.querySelector('[data-rwy-go]').addEventListener('click', () => go(q.value.trim().toUpperCase()));
    q.addEventListener('keydown', (e) => { if (e.key === 'Enter') go(q.value.trim().toUpperCase()); });
  }
  window.AWW_DASH = { open: render, state, etat, runways };
})();
