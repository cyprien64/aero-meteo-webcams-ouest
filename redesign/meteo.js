/* Écran Météo du nouveau graphisme (refonte #80, arborescence 2 et 3.7). Lu au premier appui sur « Météo » (shell.js), seulement en redesign.
   Quatre onglets : mes terrains, webcams, radar et alertes, comparer. Aucun calcul ni seuil de vol ici : catégories, vent sur les pistes, minimums, tendance et alertes viennent de map.js (AWW).
   Une donnée absente ou ancienne est écrite comme telle et perd sa couleur : elle ne ressemble jamais à une bonne donnée. */
(function () {
  const A = window.AWW, K = window.AWW_kit; if (!A || !K || !A.favAlertList || window.AWW_meteo) return;   // déjà lu par redesign/mesure.js
  const { symbole, windSvg, ventTxt, raf, orage, ico, el } = K, { esc, store, L } = A, $ = (s) => document.querySelector(s);
  const wide = matchMedia('(min-width: 1001px)');
  const heure = (ms) => `${new Date(ms).toISOString().slice(11, 16)}Z`, date = (ms) => new Date(ms).toISOString().slice(0, 10).split('-').reverse().join('/');
  const duree = (min) => (min < 60 ? `${min} min` : min < 2880 ? `${Math.floor(min / 60)} h ${String(min % 60).padStart(2, '0')}` : `${Math.round(min / 1440)} jours`);
  const att = (txt) => `<b class="m-att">${ico('verifier')} ${esc(txt)}</b>`;

  // âge du METAR : au-delà de 90 min (même seuil que la carte) il est ancien et sa catégorie perd sa couleur
  function etatMetar(m, now = Date.now()) {
    if (!m) return { vieux: true, cat: null, puce: Object.keys(A.metars).length ? 'pas de METAR' : 'METAR non disponible' };
    const min = Math.max(0, Math.round((now / 1000 - m.obsTime) / 60)), vieux = !(min <= 90), cat = m.fltCat || 'catégorie inconnue';
    return { vieux, cat: vieux ? null : m.fltCat || null, puce: vieux ? `${cat} · ancien` : cat, txt: `METAR ${heure(m.obsTime * 1000)} · ${duree(min)}` };
  }
  console.assert((() => { const f = (min, c = 'VFR') => etatMetar({ obsTime: 0, fltCat: c }, min * 6e4); return f(90).cat === 'VFR' && f(91).cat === null && /ancien/.test(f(91).puce) && f(10, null).puce === 'catégorie inconnue' && etatMetar(null).vieux; })(), 'etatMetar : ancien ou absent, jamais en couleur');

  // image d'une webcam d'après le dernier contrôle de la collecte (cams_status.json) : [rang d'affichage, texte, image à montrer]
  function etatCam(s, st, now = Date.now()) {
    const img = s.img || (/\.(jpe?g|png|webp)(\?|$)/i.test(s.u) ? s.u : null), c = st || {}, lm = Date.parse(((c.imgs || {})[img] || {}).lm || ''), gel = img && (c.frozen || {})[img];
    if ((c.dead || {})[s.u]) return [5, `Hors service au contrôle du ${date(Date.parse(c.checked) || now)}`, null];
    if (gel) return img === s.u ? [4, `Figée depuis le ${date(Date.parse(gel))}`, img] : [3, `Aperçu figé depuis le ${date(Date.parse(gel))}, masqué`, null];
    if (!img) return [3, 'Pas d\'aperçu : lien seulement', null];
    if (!lm || lm > now + 6e5) return [2, 'Heure de l\'image inconnue', img];
    return now - lm > 3 * 36e5 ? [1, `Image du ${date(lm)} à ${heure(lm)}`, img] : [0, `Image de ${heure(lm)}`, img];
  }
  console.assert((() => { const T = Date.UTC(2026, 11, 24, 17), i = 'https://x/a.jpg', f = (st, s = { u: i }) => etatCam(s, st, T).slice(0, 2).join('|'), lm = (d) => ({ imgs: { [i]: { lm: d } } });
    return f(lm('2026-12-24T16:40:00Z')) === '0|Image de 16:40Z' && f(lm('2026-12-23T16:40:00Z')) === '1|Image du 23/12/2026 à 16:40Z' && f(null) === '2|Heure de l\'image inconnue' && f(lm('2027-01-01T00:00:00Z'))[0] === '2'
      && f({ frozen: { [i]: '2025-11-04T03:00:00Z' } }) === '4|Figée depuis le 04/11/2025' && f({ frozen: { [i]: '2025-11-04T03:00:00Z' } }, { u: 'https://x/', img: i })[0] === '3' && f({}, { u: 'https://x/' })[0] === '3'
      && f({ dead: { [i]: 'x' }, checked: '2026-12-24T10:00:00Z' })[0] === '5'; })(), 'etatCam : récente, ancienne, inconnue, figée, hors service');

  // vent (trait plein) des METAR des 24 dernières heures ; rien sous 2 METAR
  function courbe(list, now = Date.now()) {
    const o = list.filter((m, i, l) => m && m.obsTime && Number.isFinite(m.wspd) && now / 1000 - m.obsTime <= 86400 && l.findIndex((x) => x && x.obsTime === m.obsTime) === i).sort((a, b) => a.obsTime - b.obsTime);
    if (o.length < 2) return '';
    const max = Math.max(...o.map((m) => Math.max(m.wspd, m.wgst || 0))), h = Math.max(20, max);
    return `<span class="m-courbe"><svg viewBox="0 0 100 28" preserveAspectRatio="none" aria-hidden="true"><polyline points="${o.map((m) => `${(100 - (now / 1000 - m.obsTime) / 864).toFixed(1)},${(26 - m.wspd / h * 24).toFixed(1)}`).join(' ')}"/></svg><small>24 h : max ${max} kt</small></span>`;
  }
  console.assert(courbe([{ obsTime: 1000, wspd: 5 }], 2e6) === '' && /max 18 kt/.test(courbe([{ obsTime: 1000, wspd: 5 }, { obsTime: 4600, wspd: 9, wgst: 18 }], 5e6)), 'courbe du vent');

  // ---------- ce que le site sait d'un terrain
  function terrain(i, now = Date.now()) {
    const a = A.aptByIcao[i], m = A.metars[i], t = A.tafs[i], raw = (t && t.rawTAF) || '', q = ((A.escaleOf(i) || {}).qfu || []).map(Number).filter((x) => x > 0), hist = [...(A.metHist[i] || []), m].filter(Boolean);
    const c = A.cmpCells(m, raw, q, store.get('minima', {}), A.metarTrend(hist), now), e = etatMetar(m, now);
    const nuages = !m ? '' : (m.clouds || []).map((x) => `${x.cover === 'OVX' ? 'VV' : x.cover} ${x.base == null ? '///' : `${x.base} ft`}`).join(', ') || (/\bCAVOK\b/.test(m.rawOb) ? 'CAVOK' : c.ceil === 'aucun' ? 'aucun nuage signalé' : 'nuages non indiqués');
    const td = !m ? '' : m.temp == null && m.dewp == null ? 'non indiquée' : `${m.temp ?? '—'}° / ${m.dewp ?? '—'}°`;
    const N = (A.NOTAM && A.NOTAM.ad && A.NOTAM.ad[i]) || [], nv = N.filter((n) => n.isNew).length;
    const notam = N.length || A.notamAsked(i) ? `<b>${N.length} NOTAM${nv ? ` dont ${nv} nouveau${nv > 1 ? 'x' : ''}` : ''}</b>` : att('NOTAM : non disponible');
    const ref = A.favs()[0], r = A.aptByIcao[ref], nm = r && ref !== i ? `${Math.round(A.distKm(+a.la, +a.lo, +r.la, +r.lo) / 1.852)} NM de ${esc(ref)}` : '';
    return { i, a, m, t, raw, q, hist, c, e, nuages, td, notam, nm, qnh: m && m.altim ? `QNH ${Math.round(m.altim)}` : 'QNH non indiqué', puce: `<span class="aww-cat"${e.cat ? ` data-cat="${esc(e.cat)}"` : ''}>${esc(e.puce)}</span>` };
  }
  const P = { VFR: 0, MVFR: 1, IFR: 2, LIFR: 3 };
  function taf6(T, now = Date.now()) {   // même frise que la liste de la Carte : le pire de chaque heure, TEMPO et PROB compris
    if (!T.raw) return `TAF 6 h ${att(Object.keys(A.tafs).length ? 'pas de TAF' : 'non disponible')}`;
    const h = A.tafHours(T.raw, now).filter((x) => x.h + 36e5 > now && x.h < now + 6 * 36e5);
    return h.length ? `TAF 6 h <span class="aww-frise" aria-hidden="true">${h.map((x) => `<i data-cat="${(P[x.t] > (P[x.c] ?? -1) ? x.t : x.c) || 'inconnu'}"></i>`).join('')}</span> <b>${esc(T.c.taf)}</b>` : `TAF 6 h ${att(T.c.taf)}`;
  }
  const vent = (T) => { const o = orage(T.m.rawOb); return `<span class="m-vent">${windSvg(T.m.wdir, T.m.wspd)}<span>${ventTxt(T.m)}</span>${raf(T.m) ? `<em>${raf(T.m)}</em>` : ''}${o ? `<em>${esc(o)}</em>` : ''}</span>`; };
  const minis = (T) => (T.c.mins === 'non réglés' ? '' : T.c.bad || !T.m || T.e.vieux ? att(`Mes minimums : ${T.m && T.e.vieux ? `${T.c.mins}, METAR ancien` : T.c.mins}`) : `Mes minimums : ${esc(T.c.mins)}`);
  const age = (T) => (!T.m ? att(T.e.puce) : T.e.vieux ? att(`${T.e.txt} · ancien, à vérifier`) : esc(T.e.txt));

  function carte(i, choix) {   // une carte par favori ; sur grand écran, la version courte qui sert à choisir
    const T = terrain(i), tete = `<header><button type="button" ${choix == null ? 'data-apt' : 'data-sel'}="${esc(i)}"${choix == null ? '' : ` aria-pressed="${choix}"`}><b class="m-code">${esc(i)}</b> <span class="m-nom">${esc(T.a.name || '')}</span></button>${T.puce}</header>`;
    const grand = T.m ? `<div class="m-grand">${vent(T)}${courbe(T.hist)}</div>` : '';
    if (choix != null) return `<article class="m-carte m-courte">${tete}${grand}<p>${age(T)}</p><p>${taf6(T)}</p></article>`;
    return `<article class="m-carte">${tete}${grand}${T.m ? `<p>${esc(T.c.vis === 'non indiquée' ? 'visibilité non indiquée' : T.c.vis)} · ${esc(T.nuages)} · ${T.td === 'non indiquée' ? 'température non indiquée' : T.td} · ${T.qnh}</p><p>${esc(T.c.rwy)}${T.c.trend === '—' ? '' : ` · tendance\u00a0: ${esc(T.c.trend)}`}</p>` : ''}
      ${minis(T) ? `<p>${minis(T)}</p>` : ''}<p>${taf6(T)}</p><p>${T.notam} · ${age(T)}${T.nm ? ` · ${T.nm}` : ''}</p></article>`;
  }
  function pistes(T) {   // axes des pistes (QFU de la VAC) et trait de vent vers d'où il vient, seulement si la direction est connue
    if (!T.q.length) return '';
    const p = (h, r) => `${(r * Math.sin(h * Math.PI / 180)).toFixed(1)} ${(-r * Math.cos(h * Math.PI / 180)).toFixed(1)}`, w = T.m && !T.e.vieux && Number.isFinite(T.m.wdir) && T.m.wspd >= 3 ? T.m.wdir : null;
    return `<svg class="m-pistes" viewBox="-60 -60 120 120" role="img" aria-label="Pistes : QFU ${T.q.map((h) => String(h).padStart(3, '0')).join(', ')}">${T.q.map((h) => `<path class="p" d="M${p(h, -34)}L${p(h, 34)}"/>`).join('')}${w == null ? '' : `<path class="v" d="M0 0L${p(w, 30)}"/><circle class="v" r="3"/>`}
      ${T.q.map((h) => { const [x, y] = p(h, -48).split(' '); return `<text x="${x}" y="${+y + 4}" text-anchor="middle">${String(h).padStart(3, '0')}</text>`; }).join('')}</svg>`;
  }
  function detail(i) {
    const now = Date.now(), T = terrain(i, now), f = (n, v, s = '') => `<div><small>${n}</small><b>${v}</b>${s ? `<span>${s}</span>` : ''}</div>`, fin = T.t && T.t.validTimeTo * 1000, em = T.t && Date.parse(T.t.issueTime || '');
    const cam = camsDe([i])[0];
    return `<article class="m-carte m-detail"><header><b class="m-code">${esc(i)}</b> <span class="m-nom">${esc(T.a.name || '')}</span>${T.puce}<span class="m-age">${age(T)}</span></header>
      ${T.m ? `<div class="m-chiffres">${f('Vent', vent(T), courbe(T.hist))}${f('Visibilité', esc(T.c.vis))}${f('Plafond', esc(T.c.ceil), esc(T.nuages))}${f('Temp. / Td', T.td)}${f('QNH', T.m.altim ? Math.round(T.m.altim) : 'non indiqué')}</div>` : ''}
      <div class="m-tafg"><p>${T.raw ? `<b>TAF</b>${em ? ` émis le ${date(em)} à ${heure(em)}` : ''}${fin ? (fin <= now ? ` · ${att(`périmé depuis le ${date(fin)} à ${heure(fin)}`)}` : ` · valable jusqu'au ${date(fin)} à ${heure(fin)}`) : ''}` : att(Object.keys(A.tafs).length ? 'pas de TAF' : 'TAF non disponible')}</p>${T.raw ? A.tafBarHtml(T.raw) : ''}</div>
      <div class="m-deux"><div><h3>Pistes</h3><div class="m-axe">${pistes(T)}<div><p>${esc(T.m ? T.c.rwy : T.q.length ? 'vent inconnu : pas de METAR' : 'pistes non connues')}</p>${T.c.trend === '—' ? '' : `<p>Tendance : ${esc(T.c.trend)}</p>`}${minis(T) ? `<p>${minis(T)}</p>` : ''}</div></div></div>
        <div><h3>NOTAM et webcam</h3><p>${T.notam}${T.nm ? ` · ${T.nm}` : ''}</p>${cam ? camHtml(cam) : '<p>Aucune webcam référencée à moins de 25 km.</p>'}</div></div>
      <button type="button" class="m-btn" data-apt="${esc(i)}">Ouvrir la fiche ${esc(i)}</button></article>`;
  }

  window.AWW_etatCam = etatCam;   // lu par redesign/mesure.js
  // ---------- webcams à moins de 25 km d'un favori (même rayon que la fiche d'un terrain)
  function camsDe(list) {
    const vues = new Set(), F = list.map((i) => A.aptByIcao[i]).filter(Boolean), st = A.camStatus;
    return A.SOURCES.filter((s) => s.t === 'cam' && !vues.has(s.u) && vues.add(s.u)).map((s) => {
      const p = F.map((a, r) => ({ r, i: a.icao, d: A.distKm(+a.la, +a.lo, s.la, s.lo) })).sort((x, y) => x.d - y.d)[0]; return p && p.d <= 25 ? { s, ...p, e: etatCam(s, st) } : null;
    }).filter(Boolean).sort((x, y) => x.e[0] - y.e[0] || x.r - y.r || x.d - y.d);
  }
  const camHtml = ({ s, i, d, e }) => { let site = ''; try { site = new URL(s.u).hostname.replace(/^www\./, ''); } catch { /* adresse illisible */ } const nm = Math.round(d / 1.852);
    return `<a class="m-cam${e[0] >= 4 ? ' m-gel' : ''}${e[2] ? '' : ' m-lien'}" href="${esc(s.u)}" target="_blank" rel="noopener"><span class="m-img">${e[2] ? `<img loading="lazy" alt="" src="${esc(e[2])}">` : '<b>Ouvrir la webcam</b>'}<span class="m-badge"${e[0] ? ' data-att' : ''}>${esc(e[1])}</span></span><b>${esc(s.n)}</b><small>${nm ? `${nm} NM de ${esc(i)}` : `à ${esc(i)}`} · ${esc(site)}</small></a>`; };

  // ---------- vigilance des départements de mes favoris, 24 h ; un même phénomène annoncé jour après jour, sans trou, tient en une ligne
  const unir = (l) => l.sort((x, y) => Date.parse(x.from) - Date.parse(y.from)).reduce((o, x) => { const p = o.find((y) => y.dep === x.dep && y.ph === x.ph && y.lvl === x.lvl && Date.parse(x.from) <= Date.parse(y.to)); if (!p) o.push({ ...x }); else if (Date.parse(x.to) > Date.parse(p.to)) p.to = x.to; return o; }, []);
  console.assert((() => { const v = (from, to, lvl = 1) => ({ dep: 'A', ph: 'vent', lvl, from: `2026-12-2${from}T00:00:00Z`, to: `2026-12-2${to}T00:00:00Z` }), u = unir([v(5, 6), v(4, 5), v(7, 8), v(4, 5, 2)]); return u.length === 3 && u.some((x) => x.lvl === 1 && /-24T/.test(x.from) && /-26T/.test(x.to)); })(), 'unir : périodes qui se suivent, jamais deux niveaux ensemble');
  function vigilance(now = Date.now()) {
    const V = A.vigilance; if (!V) return { txt: 'Vigilance : non disponible', rows: [] };
    const pts = A.favs().map((i) => A.aptByIcao[i]).filter(Boolean).map((a) => [+a.la, +a.lo]), g = Date.parse(V.generated || ''), rows = unir(A.vigOnRoute(pts, now, now + 864e5, 1).flatMap(({ dep, w }) => w.map((x) => ({ dep, ...x })))).sort((x, y) => y.lvl - x.lvl);
    return { rows, vieux: !(now - g <= 6 * 36e5), g, hors: A.favs().filter((i) => A.aptByIcao[i] && !A.depOf(+A.aptByIcao[i].la, +A.aptByIcao[i].lo)) };   // 6 h : seuil du site pour ce fichier (data/quality.json)
  }
  const COUL = ['', 'jaune', 'orange', 'rouge'];
  function bandeau() {   // vigilance orange ou rouge : visible sur les quatre onglets
    const v = vigilance(), h = v.rows.filter((x) => x.lvl >= 2);
    return h.length ? att(`Vigilance ${COUL[h[0].lvl]} · ${[...new Set(h.map((x) => `${x.dep} : ${x.ph}`))].join(' · ')}`) : v.txt ? att(v.txt) : v.vieux ? att('Vigilance ancienne, à vérifier') : '';
  }

  // ---------- petites cartes : gardées d'un dessin à l'autre
  const cartes = {};
  function mini(cle, hote, choisi) {
    let c = cartes[cle];
    if (!c) {
      const box = el('div', 'm-mini'); hote.append(box);
      const map = L.map(box, { zoomControl: false, scrollWheelZoom: false, zoomSnap: .5 }); map.attributionControl.setPrefix(false); map.setView([44, 0], 7);
      const R = A.bases.relief && A.bases.relief.getLayers()[0], fond = R ? new R.constructor(R.options).addTo(map) : null, deps = ((window.BASEMAP || {}).features || []).filter((f) => f.properties.k === 'dep');
      L.geoJSON(deps, { interactive: false, style: { color: '#7F92C0', weight: .8, opacity: .6, fill: false } }).addTo(map);
      c = cartes[cle] = { box, map, fond, pts: L.layerGroup().addTo(map), vus: '' };
    }
    hote.append(c.box); c.map.invalidateSize(); c.pts.clearLayers();
    const F = A.favs().map((i) => A.aptByIcao[i]).filter(Boolean);
    F.forEach((a) => { const e = etatMetar(A.metars[a.icao]);
      L.marker([a.la, a.lo], { keyboard: false, icon: L.divIcon({ className: `m-pt${a.icao === choisi ? ' m-choisi' : ''}`, iconSize: [44, 44], iconAnchor: [22, 22], html: `${symbole(e.cat)}<b>${esc(a.icao)}</b>` }) }).on('click', () => { if (choisi) { sel = a.icao; dessine(); } else A.showAerodrome(a.icao); }).addTo(c.pts); });
    const k = [F.map((a) => a.icao), c.box.clientWidth, c.box.clientHeight].join(); if (F.length && k !== c.vus) { c.vus = k; c.map.fitBounds(L.latLngBounds(F.map((a) => [+a.la, +a.lo])), { paddingTopLeft: [44, 30], paddingBottomRight: [44, 80], maxZoom: 9, animate: false }); }
    return c;
  }

  // radar (RainViewer) et éclairs (EUMETSAT) : mêmes sources que les couches de la carte, dernière image seulement
  const etat = { radar: 'Radar : chargement…', eclairs: 'Éclairs : chargement…', lu: 0 };
  let pluie = null, foudre = null;
  const ecrire = () => { const r = $('#m-radar'), f = $('#m-eclairs'); if (r) r.innerHTML = etat.radarOk ? esc(etat.radar) : att(etat.radar); if (f) f.innerHTML = etat.eclairsOk ? esc(etat.eclairs) : att(etat.eclairs); };
  // éclairs : l'heure est toujours demandée. Sans elle, le service peut rendre une image gardée en mémoire depuis des jours ou des mois, différente selon le zoom (constaté le 24/12/2026)
  const heureEclairs = (xml) => Date.parse((/<Dimension name="time" default="([^"]+)"/.exec(xml) || [])[1] || '') || null;
  console.assert(heureEclairs('<Dimension name="time" default="2026-12-24T19:10:00Z" units="ISO8601">') === Date.UTC(2026, 11, 24, 19, 10) && heureEclairs('<html>') === null, 'heureEclairs');
  async function eclairs(map) {
    if (foudre) { foudre.remove(); foudre = null; }
    const dire = (ok, t) => { etat.eclairsOk = ok; etat.eclairs = t; ecrire(); };
    try {
      const r = await fetch('https://view.eumetsat.int/geoserver/mtg_fd/li_afa/wms?service=WMS&version=1.3.0&request=GetCapabilities', { cache: 'no-store' }), t = r.ok ? heureEclairs(await r.text()) : null; if (!t) throw new Error('heure inconnue');
      const min = Math.round((Date.now() - t) / 6e4), quand = `à ${heure(t)}${min <= 30 ? '' : `, il y a ${duree(min)} : ancien, à vérifier`}`; let ko = false;
      foudre = L.tileLayer.wms('https://view.eumetsat.int/geoserver/wms', { layers: 'mtg_fd:li_afa', format: 'image/png', transparent: true, version: '1.3.0', time: new Date(t).toISOString().replace('.000', ''), opacity: .9, attribution: 'Éclairs : EUMETSAT' })
        .on('tileerror', () => { ko = true; }).on('load', () => dire(!ko && min <= 30, ko ? 'Éclairs : image incomplète, à vérifier' : `Éclairs vus par satellite ${quand}, sur la carte (jaune à rouge)`)).addTo(map);
    } catch (e) { console.warn('éclairs', e); dire(false, 'Éclairs : non disponible'); }
  }
  async function ciel(map) {
    ecrire(); if (Date.now() - etat.lu < 10 * 6e4) return;
    etat.lu = Date.now();
    eclairs(map);
    try {
      const d = await A.getJSON('https://api.rainviewer.com/public/weather-maps.json'), f = ((d.radar && d.radar.past) || []).slice(-1)[0]; if (!f) throw new Error('aucune image');
      if (pluie) pluie.remove();
      const min = Math.round((Date.now() / 1000 - f.time) / 60); etat.radarOk = min <= 30;
      etat.radar = `Radar observé ${heure(f.time * 1000)}${etat.radarOk ? '' : `, il y a ${duree(min)} : ancien, à vérifier`} · passé seulement, aucune prévision · carte cadrée sur mes favoris`;
      pluie = L.tileLayer(`${d.host}${f.path}/256/{z}/{x}/{y}/2/1_1.png`, { opacity: .75, maxNativeZoom: 7, maxZoom: 15, attribution: 'Radar © RainViewer' }).on('tileerror', () => { etat.radarOk = false; etat.radar = `Radar incomplet : une partie des images de ${heure(f.time * 1000)} manque`; ecrire(); }).addTo(map);
    } catch (e) { console.warn('radar', e); if (pluie) { pluie.remove(); pluie = null; } etat.radarOk = false; etat.radar = 'Radar indisponible'; etat.lu = Date.now() - 9 * 6e4; }   // nouvel essai une minute plus tard
    ecrire();
  }
  function alertes() {
    const now = Date.now(), F = A.favs().filter((i) => A.aptByIcao[i]), al = A.favAlertList(), v = vigilance(now), li = (t, s = '', c = 'm-al') => `<li class="${c}">${c === 'm-al' ? ico('verifier') : ''}<span><b>${esc(t)}</b>${s ? `<small>${esc(s)}</small>` : ''}</span></li>`;
    const manque = F.flatMap((i) => { const e = etatMetar(A.metars[i], now); return [!A.metars[i] ? `${i} : ${e.puce}` : e.vieux ? `${i} : ${e.txt}, ancien` : '', A.tafs[i] ? '' : `${i} : pas de TAF`, ((A.NOTAM && A.NOTAM.ad && A.NOTAM.ad[i]) || []).length || A.notamAsked(i) ? '' : `${i} : NOTAM non disponibles`].filter(Boolean); });
    const quand = (w) => `${w.ph}, ${Date.parse(w.from) > now ? `du ${date(Date.parse(w.from))} à ${heure(Date.parse(w.from))} ` : ''}jusqu'au ${date(Date.parse(w.to))} à ${heure(Date.parse(w.to))}`;
    const fort = v.rows.filter((x) => x.lvl >= 2), jaune = v.rows.filter((x) => x.lvl === 1);
    return `<section class="m-carte"><h3>Alertes de mes favoris</h3><ul>${al.map((t) => { const m = A.metars[t.slice(0, 4)], T = m && / en (MVFR|IFR|LIFR)$|minimums$/.test(t) ? terrain(t.slice(0, 4), now) : null; return li(t, T ? `${T.e.txt}${T.e.vieux ? ', ancien' : ''} · visibilité ${T.c.vis} · plafond ${T.c.ceil}` : ''); }).join('')
      || li(manque.length ? 'Aucune alerte dans ce qui a été reçu' : 'Aucune alerte', 'METAR, TAF 6 h, NOTAM nouveaux et mes minimums', '')}${manque.length ? li('Non vérifié', manque.join(' · ')) : ''}</ul></section>
      <section class="m-carte"><h3>Vigilance et éclairs</h3><ul>${v.txt ? li(v.txt, 'À vérifier sur vigilance.meteofrance.fr') : `${v.vieux ? li('Vigilance ancienne, à vérifier', `Collectée ${Number.isFinite(v.g) ? `le ${date(v.g)} à ${heure(v.g)}` : 'à une heure inconnue'} : vigilance.meteofrance.fr fait foi`) : ''}${fort.map((x) => li(`Vigilance ${COUL[x.lvl]} · ${x.dep}`, quand(x))).join('')}
        ${!fort.length && !v.vieux ? li('Pas de vigilance orange ou rouge chez mes favoris', 'Leurs départements, prochaines 24 h (Météo-France via MeteoAlarm)', '') : ''}${jaune.map((x) => li(`Vigilance jaune · ${x.dep}`, quand(x), '')).join('')}${v.hors.length ? li('Non couvert', `${v.hors.join(', ')} : hors des départements français`) : ''}`}
        <li><span id="m-eclairs"></span></li>${li('SIGMET non dessinés ici', 'Vérifiés au calcul de la route, à confirmer sur aviation.meteo.fr.', '')}</ul></section>`;
  }

  // ---------- comparer : mêmes cellules que le tableau d'origine (cmpCells)
  const nCmp = () => (wide.matches ? 5 : 3), aComparer = () => { const s = store.get('meteoCmp', []); return (Array.isArray(s) && s.length ? s : A.favs()).filter((i) => /^[A-Z0-9]{4}$/.test(i)).slice(0, nCmp()); };
  function tableau() {
    const C = aComparer().map((i) => (A.aptByIcao[i] ? terrain(i) : { i })), x = (f) => (T) => (!T.a ? '' : !T.m ? '—' : f(T));
    const L0 = [['Catégorie', (T) => (T.a ? T.puce : 'terrain inconnu')], ['Vent', x((T) => `${windSvg(T.m.wdir, T.m.wspd)} ${esc(T.c.wind.replace(/ rafales \d+$/, ''))}`)], ['Rafales', x((T) => (T.m.wgst ? `<b class="m-att">${T.m.wgst} kt</b>` : 'aucune signalée'))], ['Visibilité', x((T) => esc(T.c.vis))], ['Nuages', x((T) => esc(T.nuages))], ['Plafond', x((T) => esc(T.c.ceil))],
      ['Temp. / Td', x((T) => T.td)], ['QNH', x((T) => (T.m.altim ? Math.round(T.m.altim) : 'non indiqué'))], ['TAF 6 h', (T) => (T.a ? taf6(T).replace('TAF 6 h ', '') : '')], ['Meilleure piste', x((T) => esc(T.c.rwy))], ['Mes minimums', (T) => (!T.a ? '' : minis(T).replace('Mes minimums : ', '') || 'non réglés')], ['Tendance', x((T) => esc(T.c.trend))], ['METAR', (T) => (T.a ? age(T).replace('METAR ', '') : '')]];
    return C.length ? `<table><thead><tr><td></td>${C.map((T) => `<th scope="col">${esc(T.i)}<small>${esc((T.a || {}).name || '')}</small></th>`).join('')}</tr></thead><tbody>${L0.map(([n, f]) => `<tr><th scope="row">${n}</th>${C.map((T) => `<td>${f(T)}</td>`).join('')}</tr>`).join('')}</tbody></table>` : '<p>Tape 2 ou 3 codes OACI (ex. LFBP, LFBT, LFBZ).</p>';
  }

  // ---------- écran
  const ONGLETS = [['terrains', 'Mes terrains'], ['webcams', 'Webcams'], ['radar', 'Radar et alertes'], ['comparer', 'Comparer']];
  let onglet = 'terrains', sel = '', dernier = '';
  const S = el('section', 'aww-ciel'); S.id = 'aww-meteo'; S.dataset.ciel = 'neutre'; S.hidden = true; S.setAttribute('aria-label', 'Météo');
  S.innerHTML = `<div class="m-tete"><h2>Météo</h2><div class="m-onglets" role="tablist" aria-label="Météo">${ONGLETS.map(([k, t]) => `<button type="button" role="tab" id="m-t-${k}" data-o="${k}" aria-controls="m-corps">${t}</button>`).join('')}</div><p class="m-vig" role="status"></p></div><div id="m-corps" role="tabpanel" tabindex="-1"></div>`;
  const corps = S.querySelector('#m-corps');
  const VUES = {
    terrains() {
      const F = A.favs().filter((i) => A.aptByIcao[i]); if (!F.includes(sel)) sel = F[0] || '';
      const fin = `<p class="m-note">${F.length ? '' : 'Aucun favori. '}★ dans la fiche d'un terrain pour l'ajouter ici. Catégories et frises : METAR et TAF lus par le site, les messages officiels font foi.</p><button type="button" class="m-btn" data-dash>Autour d'un terrain, METAR bruts et filtres</button><button type="button" class="m-btn" data-jum>Météo passée : jours semblables, calendrier</button>`;
      if (!wide.matches || !F.length) { corps.innerHTML = `<div class="m-liste">${F.map((i) => carte(i)).join('')}</div>${fin}`; return; }
      corps.innerHTML = `<div class="m-cote"><div class="m-hote"></div>${detail(sel)}</div>${F.length > 1 ? `<div class="m-autres">${F.map((i) => carte(i, i === sel)).join('')}</div>` : ''}${fin}`;
      mini('terrains', corps.querySelector('.m-hote'), sel);
    },
    webcams() {
      const C = camsDe(A.favs()), vues = C.filter((c) => c.e[0] < 3), liens = C.filter((c) => c.e[0] === 3), gel = C.filter((c) => c.e[0] >= 4), n = wide.matches ? 12 : 8, st = A.camStatus, grille = (l) => `<div class="m-cams">${l.map((c) => (c.e[0] < 3 ? `<div class="m-camb">${camHtml(c)}<button type="button" class="i-btn" data-beau="${esc(c.e[2])}" data-nom="${esc(c.s.n)}" data-page="${esc(c.s.u)}" data-age="${esc(c.e[1])}" aria-label="Comparer ${esc(c.s.n)} avec le beau temps">Comparer</button></div>` : camHtml(c))).join('')}</div>`, t = st && Date.parse(st.img_checked || st.checked || '');
      corps.innerHTML = `<button type="button" class="m-btn" data-mesure>Lire le plafond sur une webcam</button><p class="m-note">Récentes d'abord · favoris, puis par distance (25 km). ${t ? `Heure des images : dernier contrôle, le ${date(t)} à ${heure(t)}.` : att('Contrôle des webcams non disponible : heures inconnues')}</p>${C.length ? (vues.length ? grille(vues.slice(0, n)) : '<p class="m-note">Aucune image de webcam près de mes favoris.</p>') : '<p class="m-note">Aucune webcam référencée à moins de 25 km de mes favoris.</p>'}
        ${vues.length > n ? `<details><summary>Autres images (${vues.length - n})</summary>${grille(vues.slice(n))}</details>` : ''}${liens.length ? `<p class="m-note">Sans aperçu récent : à ouvrir sur leur site</p>${grille(liens.slice(0, n))}${liens.length > n ? `<details><summary>Autres liens (${liens.length - n})</summary>${grille(liens.slice(n))}</details>` : ''}` : ''}${gel.length ? `<details><summary>Figées ou hors service, repliées (${gel.length} sur ${C.length})</summary>${grille(gel)}</details>` : ''}`;
    },
    radar() {
      corps.innerHTML = `<div class="m-cote m-radar"><div><div class="m-hote"></div><p class="m-note" id="m-radar" role="status"></p><button type="button" class="m-btn" data-carte>Animer le radar sur la carte</button><button type="button" class="m-btn" data-ventvif>Vent animé, à plusieurs altitudes</button></div><div>${alertes()}</div></div>`;
      ciel(mini('radar', corps.querySelector('.m-hote')).map);
    },
    comparer() {
      const t = corps.querySelector('.m-tableau'); if (t) { t.innerHTML = tableau(); return; }   // la saisie en cours reste en place
      const ids = aComparer();
      corps.innerHTML = `<div class="m-carte m-tableau" tabindex="0" role="region" aria-label="Comparaison des terrains">${tableau()}</div><details class="m-carte"><summary>Changer les terrains</summary><div class="m-saisie">${Array.from({ length: nCmp() }, (_, k) => `<input data-cmp value="${esc(ids[k] || '')}" maxlength="4" placeholder="LFxx" autocapitalize="characters" autocomplete="off" spellcheck="false" aria-label="Terrain ${k + 1} (code OACI)">`).join('')}<button type="button" class="m-btn" data-favs>Mes favoris</button></div></details>
        <p class="m-note">METAR et TAF actuels ; piste la plus face au vent (QFU de la VAC) ; minimums réglés dans la fiche d'un terrain. Le TAF et la VAC font foi.</p>`;
    },
  };
  function dessine() {
    const f = document.activeElement, d = (S.contains(f) && f.dataset) || {}, k = d.apt || d.sel;
    S.querySelectorAll('[data-o]').forEach((b) => { const on = b.dataset.o === onglet; b.setAttribute('aria-selected', String(on)); b.tabIndex = on ? 0 : -1; }); corps.setAttribute('aria-labelledby', `m-t-${onglet}`);
    const v = S.querySelector('.m-vig'), b = bandeau(); if (v.innerHTML !== b) v.innerHTML = b;
    corps.dataset.vue = onglet; VUES[onglet]();
    if (k) { const n = [...corps.querySelectorAll('[data-apt], [data-sel]')].find((x) => (x.dataset.apt || x.dataset.sel) === k); if (n) n.focus({ preventScroll: true }); }
    dernier = cle();
  }
  // redessiné quand une donnée arrive, et chaque minute pour les âges ; les webcams seulement si leur contrôle ou les favoris changent (sinon les images clignotent)
  const cle = () => JSON.stringify([onglet, A.favs(), wide.matches, (A.camStatus || {}).checked, (A.vigilance || {}).generated, onglet === 'webcams' ? 0 : [Object.keys(A.metars).length, Object.keys(A.tafs).length, Math.floor(Date.now() / 6e4), A.favs().map((i) => [(A.metars[i] || {}).obsTime, A.notamAsked(i), ((A.NOTAM && A.NOTAM.ad && A.NOTAM.ad[i]) || []).length])]]);
  setInterval(() => { if (!S.hidden && !document.hidden && cle() !== dernier) dessine(); }, 2000);
  const change = (o) => { onglet = o; corps.innerHTML = ''; dessine(); S.scrollTop = 0; };
  const marque = (r) => document.querySelectorAll('#aww-nav [data-rub]').forEach((x) => (x.dataset.rub === r ? x.setAttribute('aria-current', 'page') : x.removeAttribute('aria-current')));
  const montre = (on) => { S.hidden = !on; document.body.classList.toggle('aww-meteo', on); ['#map', '#panel'].forEach((s) => { const x = $(s); if (x) x.inert = on; }); };   // l'écran couvre la carte : elle sort du parcours au clavier

  S.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return; const d = b.dataset;
    if (d.o) change(d.o); else if (d.sel) { sel = d.sel; dessine(); } else if (d.apt) { const a = A.aptByIcao[d.apt]; if (a) A.showAerodrome(a.icao); }
    else if ('mesure' in d) K.ouvre('mesure');
    else if (d.beau) K.ouvre('beau', { nom: d.nom, img: d.beau, page: d.page, age: d.age });
    else if ('dash' in d) $('#q-dash').click(); else if ('favs' in d) { store.set('meteoCmp', []); change('comparer'); }
    else if ('ventvif' in d) K.ouvre('ventvif'); else if ('jum' in d) K.ouvre('meteopassee', sel);
    else if ('carte' in d) { montre(false); marque('carte'); const c = $('input[data-layer="radar"]'); if (c && !c.checked) c.click(); }
  });
  S.addEventListener('keydown', (e) => { if (!e.target.dataset.o || !/^Arrow(Left|Right)$/.test(e.key)) return; const n = ONGLETS.length, i = ONGLETS.findIndex(([k]) => k === onglet); change(ONGLETS[(i + (e.key === 'ArrowRight' ? 1 : n - 1)) % n][0]); $(`#m-t-${onglet}`).focus(); });
  S.addEventListener('input', (e) => { if (!('cmp' in e.target.dataset)) return; store.set('meteoCmp', [...S.querySelectorAll('[data-cmp]')].map((x) => x.value.trim().toUpperCase()).filter((x) => /^[A-Z0-9]{4}$/.test(x))); VUES.comparer(); });
  S.addEventListener('error', (e) => { const i = e.target, h = i.closest('.m-img'); if (!h) return; const g = h.querySelector('.m-badge'); i.replaceWith(el('b', '', 'Ouvrir la webcam')); g.textContent = 'Image non chargée'; g.dataset.att = ''; }, true);
  wide.addEventListener('change', () => { if (!S.hidden) change(onglet); });
  document.addEventListener('aww-theme', () => Object.values(cartes).forEach((c) => c.fond && c.fond.redraw()));
  // une fiche, le formulaire ou une autre rubrique s'ouvre : l'écran Météo laisse la place, son onglet et le terrain choisi sont gardés
  $('#aww-nav').addEventListener('click', (e) => { const b = e.target.closest('[data-rub]'); if (b && b.dataset.rub !== 'meteo' && !S.hidden) montre(false); }, true);
  if (typeof MutationObserver !== 'undefined') new MutationObserver(() => { if (!$('#detail').hidden && !S.hidden) { montre(false); if ($('#aww-nav [aria-current]')?.dataset.rub === 'meteo') marque('carte'); } }).observe($('#detail'), { attributes: true, attributeFilter: ['hidden'] });
  $('#aww-nav').after(S);

  window.AWW_meteo = () => { if (!$('#detail').hidden) $('#detail-close').click(); montre(true); try { dessine(); } catch (e) { montre(false); throw e; } setTimeout(() => { if (!S.hidden) marque('meteo'); }); };   // le résultat ou le formulaire en cours est gardé : « Préparer » y ramène
})();
