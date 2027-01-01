/* Carte du nouveau graphisme (refonte #80), lue par shell.js juste après l'ouverture : elle ne compte pas dans le poids de démarrage.
   Range aussi les couches du panneau : huit couches courantes, le reste sous « Plus de couches ».
   1. état des zones écrit sur la carte (#127) ; 2. prévision terrain par terrain (#126) ; 3. fermeture par NOTAM et horaires du service en haut de la fiche (#120).
   Aucun calcul nouveau : états, catégories et horaires viennent de map.js, prepavol.js et outils-vol.js. Une donnée absente est écrite « à vérifier » ou « non disponible ». */
(function () {
  const A = window.AWW, K = window.AWW_kit; if (!A || !K) return;
  const { esc, L, map } = A, { ico, symbole, windSvg, ventTxt, raf, touche, futur } = K, $ = (s) => document.querySelector(s);
  const jour = (t) => new Date(t).toISOString().slice(0, 10), utc = (t) => `${new Date(t).toISOString().slice(11, 16)}Z`, dateUtc = (t) => `${jour(t).slice(8)}/${jour(t).slice(5, 7)} à ${utc(t)}`;

  // panneau : les trois vues, les couches courantes, puis « Plus de couches » (éléments déplacés, jamais recréés)
  {
    const P = $('#panel'), L1 = [...document.querySelectorAll('#panel-body > details.sec')], caseDe = (k) => $(`#panel input[data-layer="${k}"]`), coche = (k) => !!(caseDe(k) || {}).checked;
    if (L1.length) {
      const c = K.el('div', 'aww-couches'), f = K.el('details', 'aww-filtre', '<summary>Filtrer les NOTAM</summary>'), alt = $('#panel .alt-filter'), p = K.el('details', 'sec aww-perso', '<summary>Plus de couches</summary>');
      L1[0].before(c, p); p.append(...L1);
      ['metar', 'camAero', 'radar', 'wind', 'vig', 'notam', 'asp', 'zones'].forEach((k) => { const x = caseDe(k); if (x) c.append(x.closest('label')); });   // les huit plus utiles
      const rc = $('#radar-ctrl'); if (rc && caseDe('radar')) caseDe('radar').closest('label').after(rc);
      f.append(...document.querySelectorAll('#panel .sub-opts:has(#notam-obst), #panel .notam-win')); caseDe('notam').closest('label').after(f); if (alt) c.append(alt);
      const nuit = $('#night-ctrl'), t = $('#tools'), r = $('#panel .tool-row'); if (t) t.closest('details').hidden = true; if (r) r.hidden = true;   // liens externes, signalement et téléchargement : dans l'Aide, qui appuie sur ces boutons
      const liens = K.el('button', 'btn ghost wide', 'Sites utiles : SOFIA, SIA, Aeroweb…'); liens.type = 'button'; liens.addEventListener('click', () => window.AWW_aller('aide', 'liens')); p.append(liens);
      // un filtre se montre quand il sert, et reste visible tant qu'il est réglé : jamais de NOTAM ni d'espace retiré en silence
      const quand = (s) => { const v = $(s).value; return v && `${v.slice(8, 10)}/${v.slice(5, 7)} ${v.slice(11, 16)}`; };
      const suit = () => { const a = quand('#notam-from'), b = quand('#notam-to'); f.firstChild.textContent = a ? `NOTAM filtrés : du ${a}${b ? ` au ${b}` : ', pendant 2 h'}` : 'Filtrer les NOTAM'; f.hidden = !(coche('notam') || $('#notam-from').value || $('#notam-to').value); if (alt) alt.hidden = !(['asp', 'zones', 'siv', 'notam', 'altitude'].some(coche) || $('#alt-filter').value); if (nuit) nuit.hidden = !$('#night-on').checked; };
      P.addEventListener('change', suit, true); document.addEventListener('aww-notam', suit); $('#notam-win-clear').addEventListener('click', () => setTimeout(suit)); suit();   // true : les vues (Météo, Espaces, Tout) annoncent leurs changements sans les faire remonter
      // téléphone : « Couches » ouvre la petite bande sur les couches, puis la referme
      $('#btn-layers').addEventListener('click', (e) => {
        if (!matchMedia('(max-width: 700px)').matches || !$('#detail').hidden || !window.AWW_tiroir) return; if (P.classList.contains('collapsed')) { if (e.isTrusted) window.AWW_tiroir(1); return; }   // rangé : map.js le ressort, ouvert
        e.stopImmediatePropagation(); const o = P.classList.contains('sh-min'); window.AWW_tiroir(o ? 1 : 0); if (o) $('#presets').scrollIntoView({ block: 'start' });
      }, true);
    }
  }

  // les pages du site dans la recherche : lues au premier appui dans le champ
  const cherche = $('#search'); if (cherche) { cherche.placeholder = 'Terrain, ville ou fonction'; cherche.setAttribute('aria-label', 'Chercher un terrain, une ville ou une fonction'); cherche.addEventListener('focus', () => window.AWW_kit.lire('script', 'src', 'redesign/recherche.js').catch((e) => console.warn(e)), { once: true }); }
  // ouvre une rubrique sur une de ses cartes : l'écran (aide.js, moi.js) lit AWW_cible en s'ouvrant
  window.AWW_aller = (rub, carte) => { window.AWW_cible = carte; $(`#aww-nav [data-rub="${rub}"]`).click(); };

  // ---------- 1. zones : court = écrit sur la carte, long = dans l'info-bulle. sur : trait plein (certain) ; le reste en pointillé. Jamais « inactive »
  // slots : créneaux RTBA du jour (rtbaToday) ; vol : état calculé pour le vol préparé (zoneStatus, prepavol.js)
  function etatZone(z, slots, notamOk, vol) {
    if (z.type === 'P') return { court: 'interdite', long: 'Interdite', sur: true };
    if (!notamOk) return { court: 'état inconnu', long: 'État non disponible : NOTAM non chargés', sur: false };
    if (z.rtba && slots && slots.length) return { court: `active ${slots.slice(0, 2).join(', ')}Z${slots.length > 2 ? '…' : ''}`, long: `Active aujourd'hui : ${slots.join(', ')} UTC`, sur: true };
    if (vol && vol.st === 'active') return { court: 'active pour ton vol', long: `Active pour ton vol : ${vol.why}`, sur: true };
    if (vol) return { court: 'à vérifier', long: `Pour ton vol : ${vol.why}, à vérifier`, sur: false };
    if (z.rtba) return { court: 'à vérifier (AZBA)', long: 'Aucun créneau trouvé dans les NOTAM du site, à vérifier (AZBA)', sur: false };
    return { court: 'à vérifier', long: 'Activité à vérifier (AIP, NOTAM, SUP AIP)', sur: false };
  }
  console.assert((() => { const R = { type: 'R' }, B = { type: 'R', rtba: true }, e = (...a) => etatZone(...a);
    return e({ type: 'P' }, null, false).sur && e(R, null, true).court === 'à vérifier' && !e(R, null, true).sur && /non disponible/.test(e(R, null, false).long) && /non disponible/.test(e(B, ['0800-1000'], false).long)
      && e(B, ['0800-1000'], true).court === 'active 0800-1000Z' && /AZBA/.test(e(B, null, true).long) && !e(B, null, true).sur && e(R, null, true, { st: 'active', why: 'H24' }).sur
      && ![e(R, null, true, { st: 'inactive', why: 'horaire AIP (hors horaire, sauf NOTAM)' }), e(R, null, true)].some((x) => x.sur || /inactive/.test(x.long)); })(), 'etatZone : jamais « inactive », pointillé dès que c\'est à vérifier');

  let volZ = new Map();   // identifiant de zone → état pour le vol préparé affiché
  document.addEventListener('aww-route', (e) => {   // même route que le dernier calcul seulement : un trajet en cours de saisie n'a pas encore d'état
    const T = window.AWW_LASTTRIP || [], ok = T[0] && e.detail && e.detail[0] === T[0].pts; volZ = new Map();
    if (ok) T.forEach((b) => (b.zones || []).forEach((x) => { if (x.act && (!volZ.has(x.z.id) || x.act.st === 'active')) volZ.set(x.z.id, x.act); }));
    toutes();
  });
  window.addEventListener('aww-clear', () => { volZ = new Map(); toutes(); });
  const notamOk = () => !!(A.NOTAM && A.NOTAM.generated);
  const etatDe = (z, act = A.rtbaToday()) => etatZone(z, act[z.id.replace(/\s/g, '')], notamOk(), volZ.get(z.id));
  const habille = (l, act) => {   // trait et info-bulle d'une zone dessinée par map.js
    const z = l.options.zone; if (!z) return; const e = etatDe(z, act), t = l.getTooltip();
    l.setStyle({ dashArray: e.sur ? null : '7 6' });
    if (t) { if (!l._awwTip) l._awwTip = String(t.getContent()).replace(/<br><b style="[^"]*">RTBA active[^<]*<\/b>/, ''); t.setContent(l._awwTip.replace('<br>', `<br><b>${esc(e.long)}</b><br>`)); }
  };
  const zones = A.layers.zones, toutes = () => { const act = A.rtbaToday(); zones.eachLayer((l) => habille(l, act)); noms(); };
  let refait = 0;
  map.on('layeradd', (e) => { if (e.layer.options && e.layer.options.zone && !refait) refait = setTimeout(() => { refait = 0; toutes(); }); });

  // ZRT des SUP AIP en vigueur aujourd'hui : contour publié, en pointillé
  const zrt = L.layerGroup(); let supVu = null, zrtL = [];
  function drawZrt() {
    const t = jour(Date.now()), S = A.SUP || []; if (supVu === S) return; supVu = S; zrt.clearLayers(); zrtL = [];
    const col = window.AWW_col('--aww-zone-r', '#9c27b0');
    S.filter((s) => (!s.from || s.from <= t) && (!s.to || s.to >= t)).forEach((s) => (s.zones || []).forEach((z) => {
      if (!z.poly || z.poly.length < 3 || (A.altFt(z.lower) || 0) >= 19500) return;
      const q = { id: z.name.slice(0, 26), poly: z.poly, sup: s.num }; zrtL.push(q);
      L.polygon(z.poly, { color: col, weight: 2, dashArray: '7 6', fillColor: col, fillOpacity: .08 }).addTo(zrt)
        .bindTooltip(`<b>${esc(z.name)}</b><br><b>Activité à vérifier (SUP AIP ${esc(s.num)})</b><br>${esc(z.lower)} – ${esc(z.upper)}<br>du ${esc(s.from || '?')} au ${esc(s.to || '?')}`, { className: 'tip', sticky: true })
        .on('click', (e) => { if (window.AWW_PICKING) return; L.DomEvent.stop(e); A.openWin(s.url, 1000, 0); });
    }));
  }

  // noms et états : au zoom 9, dans la partie visible de la zone, là où rien n'est déjà écrit ; 6 sur téléphone, 14 sur grand écran
  const dans = (p, R) => { let c = false; for (let i = 0, j = R.length - 1; i < R.length; j = i++) if ((R[i].y > p.y) !== (R[j].y > p.y) && p.x < (R[j].x - R[i].x) * (p.y - R[i].y) / (R[j].y - R[i].y) + R[i].x) c = !c; return c; };
  // premier point libre du contour R (points écran) où un cadre w × h tient, du centre vers les bords ; null si la zone est trop petite ou couverte
  function placeDans(R, w, h, ecran, pris) {
    const x0 = Math.max(0, Math.min(...R.map((p) => p.x))), x1 = Math.min(ecran.x, Math.max(...R.map((p) => p.x))), y0 = Math.max(0, Math.min(...R.map((p) => p.y))), y1 = Math.min(ecran.y, Math.max(...R.map((p) => p.y)));
    if (x1 - x0 < w * .7 || y1 - y0 < h) return null;
    const C = []; for (let i = 1; i < 8; i++) for (let j = 1; j < 8; j++) C.push([x0 + (x1 - x0) * i / 8, y0 + (y1 - y0) * j / 8, (i - 4) ** 2 + (j - 4) ** 2]);
    for (const [x, y] of C.sort((a, b) => a[2] - b[2])) { const r = { x: x - w / 2, y: y - h / 2, w, h }; if (r.x > 0 && r.y > 0 && r.x + w < ecran.x && r.y + h < ecran.y && dans({ x, y }, R) && !pris.some((p) => touche(p, r))) return r; }
    return null;
  }
  console.assert((() => { const R = [{ x: 0, y: 0 }, { x: 400, y: 0 }, { x: 400, y: 400 }, { x: 0, y: 400 }], E = { x: 800, y: 800 }, r = placeDans(R, 80, 30, E, []), q = placeDans(R, 80, 30, E, [r]);
    return r.x === 160 && r.y === 185 && q && !touche(q, r) && placeDans(R.map((p) => ({ x: p.x / 10, y: p.y / 10 })), 80, 30, E, []) === null; })(), 'placeDans : au centre, sinon à côté, rien dans une zone trop petite');
  const ecrits = L.layerGroup();
  function noms() {
    ecrits.clearLayers();
    const on = map.hasLayer(zones); if (on) { drawZrt(); if (!map.hasLayer(zrt)) zrt.addTo(map); } else if (map.hasLayer(zrt)) zrt.remove();
    if (!on || map.getZoom() < 9 || !A.AIR) return;
    if (!map.hasLayer(ecrits)) ecrits.addTo(map);
    const o = $('#map').getBoundingClientRect(), E = { x: o.width, y: o.height }, V = map.getBounds(), act = A.rtbaToday(), tel = E.x <= 700;
    const cadres = ['#panel', '#detail', '#aww-nav', '#aww-etat', '.aww-ctl', '.leaflet-control-zoom', '.img-etat'].map($).filter((e) => e && e.offsetWidth).map((e) => { const r = e.getBoundingClientRect(); return { x: r.left - o.left, y: r.top - o.top, w: r.width, h: r.height }; });
    const pris = (window.AWW_occupe || []).concat(cadres), dessinees = []; zones.eachLayer((l) => { if (l.options.zone) dessinees.push(l.options.zone); });
    const vues = dessinees.map((z) => ({ z, e: etatDe(z, act) })).concat(zrtL.map((z) => ({ z, e: { court: 'à vérifier (SUP)', sur: false } })))
      .filter((x) => V.intersects(L.latLngBounds(x.z.poly))).sort((a, b) => b.e.sur - a.e.sur);   // interdites et actives d'abord
    let n = 0;
    for (const { z, e } of vues) {
      if (n >= (tel ? 6 : 14)) break;
      const w = Math.max(z.id.length * 7.5, e.court.length * 6.3) + 8, r = placeDans(z.poly.map((p) => map.latLngToContainerPoint(p)), w, 30, E, pris); if (!r) continue;
      pris.push(r); n++; if (window.AWW_occupe) window.AWW_occupe.push(r);   // les noms de villes (relief.js) passent à côté
      L.marker(map.containerPointToLatLng([r.x + w / 2, r.y + 15]), { interactive: false, keyboard: false, icon: L.divIcon({ className: 'z-nom', iconSize: [w, 30], html: `<span data-sur="${e.sur ? 1 : 0}"><b>${esc(z.id)}</b>${esc(e.court)}</span>` }) }).addTo(ecrits);
    }
  }
  document.addEventListener('aww-marqueurs', noms, true);   // avant les noms de villes, sur la même annonce
  map.on('layeradd layerremove', (e) => { if (e.layer === zones) toutes(); });

  // ---------- 2. prévision : catégorie du TAF, vent et pluie du modèle (adwx.json, collecté toutes les 3 h). Lu au premier « +1 h », jamais avant ; aucun appel à Open-Meteo
  let ADWX = null, etatM = 'attente', outils = null;
  const lireOutils = () => outils || (outils = (window.AWW_outils ? Promise.resolve() : K.lire('script', 'src', 'outils-vol.js')).catch((e) => { outils = null; throw e; }));
  const lireModele = () => { if (etatM !== 'attente') return; etatM = 'charge';
    Promise.all([A.getLive('adwx.json'), lireOutils()]).then(([d]) => { ADWX = d; etatM = Date.now() - Date.parse(d.generated) < 12 * 36e5 ? 'ok' : 'ancien'; }, (e) => { console.warn('adwx', e); etatM = 'panne'; setTimeout(() => { if (etatM === 'panne') etatM = 'attente'; }, 6e4); })
      .then(() => document.dispatchEvent(new Event('aww-modele'))); };
  window.AWW_modele = () => ({ ok: `vent et pluie du modèle${ADWX ? ` (${utc(Date.parse(ADWX.generated))})` : ''}`, ancien: 'vent et pluie non disponibles (prévision trop ancienne)', panne: 'vent et pluie non disponibles' }[etatM] || 'vent : chargement…');
  // série horaire d'un terrain (adwxHourly) à l'instant t ; null hors période ou sans vent. Pluie : cumul de l'heure (0,1 mm ou plus)
  function modeleA(h, t) {
    if (!h) return null; const k = h.time.indexOf(new Date(t).toISOString().slice(0, 13) + ':00'), v = (n) => (h[n] || [])[k]; if (k < 0 || v('wind_speed_10m') == null) return null;
    const g = v('wind_gusts_10m'), s = Math.round(v('wind_speed_10m'));
    return { wdir: v('wind_direction_10m') == null ? null : Math.round(v('wind_direction_10m') / 10) * 10 || 360, wspd: s, wgst: g != null && g >= s + 10 ? Math.round(g) : null, pluie: [k, k + 1].some((i) => (h.precipitation || [])[i] >= .1) };   // rafale écrite à partir de 10 kt d'écart, comme dans un METAR
  }
  console.assert((() => { const T = Date.UTC(2026, 11, 25, 12), h = { time: ['2026-12-25T12:00', '2026-12-25T13:00'], wind_speed_10m: [12, null], wind_direction_10m: [243, 250], wind_gusts_10m: [25, 30], precipitation: [0, .4] }, m = modeleA(h, T + 6e5);
    return m.wdir === 240 && m.wspd === 12 && m.wgst === 25 && m.pluie && modeleA(h, T + 36e5) === null && modeleA(h, T + 72e5) === null && modeleA(null, T) === null && modeleA({ ...h, wind_gusts_10m: [15, 0] }, T).wgst === null; })(), 'modeleA : heure absente ou vide = rien, jamais « calme »');
  // pluie : le TAF passe avant le modèle, la source est écrite. Rien d'écrit ne veut pas dire « sec »
  const pluieTxt = (x, m) => (x && x.p ? `${/TS/.test(x.p) ? 'orage' : /SN|SG/.test(x.p) ? 'neige' : /^\S*(GR|GS|PL)/.test(x.p) ? 'grêle ou grésil' : 'pluie'} (TAF : ${x.p})` : m && m.pluie ? 'pluie (modèle)' : '');
  console.assert(pluieTxt({ p: '-RA' }, null) === 'pluie (TAF : -RA)' && pluieTxt({ p: 'TSRA' }, { pluie: true }) === 'orage (TAF : TSRA)' && pluieTxt({ p: '' }, { pluie: true }) === 'pluie (modèle)' && pluieTxt(null, null) === '', 'pluieTxt');
  const prevu = (i, t) => { const raw = (A.tafs[i] || {}).rawTAF || '', H = A.tafHours(raw, Date.now()), x = H.find((y) => t >= y.h && t < y.h + 36e5); return { f: futur(H, raw, t), x, m: etatM === 'ok' ? modeleA(window.AWW_outils.adwxHourly(ADWX, i), t) : null }; };
  window.AWW_prevuTxt = (i, t) => { lireModele(); const { x, m } = prevu(i, t), v = m && document.createElement('i'); if (v) v.innerHTML = ventTxt(m);
    return [m ? `vent ${v.textContent}${raf(m) ? ` ${raf(m)}` : ''} (modèle)` : etatM === 'charge' ? '' : 'vent non disponible', pluieTxt(x, m)].filter(Boolean).join(' · '); };

  // SIGMET : contour des zones valables à l'heure affichée, avec la couche Vigilance. Relu toutes les 10 min ; collecte de plus de 2 h : dit « à vérifier »
  const sig = L.layerGroup(), vig = A.layers.vig; let SIG = null, sigLu = 0, sigH = 0;
  const sigVus = (list, t) => list.filter((s) => s.polys.length && s.from <= t && s.to > t);
  console.assert(sigVus([{ polys: [[1]], from: 10, to: 20 }, { polys: [], from: 10, to: 20 }], 10).length === 1 && !sigVus([{ polys: [[1]], from: 10, to: 20 }], 20).length && !sigVus([{ polys: [[1]], from: 10, to: 20 }], 5).length, 'sigVus : valables à cette heure, avec une zone');
  function drawSig() {
    sig.clearLayers(); if (!map.hasLayer(vig)) { sig.remove(); return; }
    if (Date.now() - sigLu > 6e5) { sigLu = Date.now(); Promise.all([A.getLive('sigmet.json'), lireOutils()]).then(([d]) => { SIG = d; }, (e) => { console.warn('sigmet', e); SIG = null; }).then(() => { window.AWW_sigmetKo = !(SIG && SIG.data); }).then(drawSig); }
    if (!SIG || !SIG.data) return;
    const O = window.AWW_outils, vieux = !(Date.now() - Date.parse(SIG.generated) < 72e5), col = window.AWW_col('--aww-stop', '#ff3b30'); sig.addTo(map);
    sigVus(SIG.data, (Date.now() + Math.max(0, sigH) * 36e5) / 1e3).forEach((s) => s.polys.forEach((p) => L.polygon(p, { className: 's-sigmet', color: col, weight: 3, dashArray: '2 7', fillColor: col, fillOpacity: .06 }).addTo(sig)
      .bindTooltip(`<b>SIGMET ${esc(s.fir)} : ${esc(O.sigmetWhat(s))}</b><br>${esc(O.sigmetLvl(s))}<br>jusqu'au ${dateUtc(s.to * 1e3)}${vieux ? '<br><b>Collecte de plus de 2 h : à vérifier</b>' : ''}<br>À confirmer sur aviation.meteo.fr`, { className: 'tip', sticky: true })));
  }
  map.on('layeradd layerremove', (e) => { if (e.layer === vig) drawSig(); });

  window.AWW_marques = (mes, hOff) => {
    sigH = hOff; drawSig();
    $('#map').classList.toggle('aww-futur', hOff > 0);   // les codes des terrains prévus remplacent ceux de la couche des terrains
    mes.clearLayers(); const t = Date.now() + hOff * 36e5, z = map.getZoom(), favs = A.favs(); if (hOff > 0) lireModele(); if (hOff < 0) return;
    const liste = new Set(favs); if (hOff > 0) Object.keys(A.tafs).forEach((i) => liste.add(i));
    if (hOff > 0 && z >= 10 && etatM === 'ok') { const V = map.getBounds().pad(.05); A.APTS.forEach((a) => { if (ADWX.data[a.icao] && V.contains([a.la, a.lo])) liste.add(a.icao); }); }
    liste.forEach((i) => {
      const a = A.aptByIcao[i]; if (!a || (!hOff && (A.metars[i] || z >= 9))) return;   // maintenant : favoris sans METAR seulement, tant que la couche des terrains est trop loin
      const { f, x, m } = hOff ? prevu(i, t) : { f: { cat: null, txt: 'pas de METAR' } }, d = m && m.wdir && m.wspd >= 3 ? m.wdir : null, y = m && (10 - Math.min(9, 2 + m.wspd / 3)).toFixed(1), p = hOff ? pluieTxt(x, m) : '';
      const html = `<svg class="aww-trait" viewBox="0 0 44 44" aria-hidden="true">${d == null ? '' : `<g transform="rotate(${d} 22 22)"><path d="M22 11V${y}"/><path d="M22 11V${y}"/></g>`}</svg>${symbole(f.cat)}<b class="aww-code"${hOff ? '' : ' style="left:4px;top:36px"'}>${esc(i)}</b>`
        + (hOff ? `<span class="aww-tl" data-i="${esc(i)}" data-cat="${f.cat || ''}" data-d="${d ?? ''}"><b>${esc(i)}</b>${m ? `<span>${windSvg(m.wdir, m.wspd)}${ventTxt(m)}${raf(m) ? ` <em>${raf(m)}</em>` : ''}</span>` : ''}${p ? `<em>${esc(p.replace(/ \(TAF : .*/, ' (TAF)'))}</em>` : ''}<small>${f.cat ? `${f.cat} prévu · TAF` : esc(f.txt)}</small></span>` : '');
      L.marker([a.la, a.lo], { zIndexOffset: favs.includes(i) ? 1500 : 500, icon: L.divIcon({ className: `mk apt-metar${hOff ? '' : ' aww-nom'}`, iconSize: [44, 44], iconAnchor: [22, 22], html }) })
        .bindTooltip(esc([i, f.cat ? `${f.cat}, ${f.txt}` : f.txt, hOff && window.AWW_prevuTxt(i, t)].filter(Boolean).join(' · ')), { className: 'tip' }).on('click', () => A.showAerodrome(i)).addTo(mes);
    });
  };

  // ---------- 3. haut de la fiche d'un terrain : fermeture par NOTAM (maintenant ou dans les 24 h), horaires du service
  window.AWW_fiche = (icao) => {
    const haut = $('#detail-body .ad-hero'); if (!haut) return;
    const box = document.createElement('div'); box.className = 'f-etat'; box.setAttribute('role', 'status'); haut.after(box);
    const N = [], H = [], ecrire = () => { box.innerHTML = N.concat(H).join(''); }, ligne = (lv, titre, txt) => `<p data-lv="${lv}">${ico(lv === 2 ? 'bloquant' : 'verifier')}<span><b>${esc(titre)}</b>${txt ? ` ${esc(txt)}` : ''}</span></p>`;
    lireOutils().then(() => {
      const V = A.vacOf(icao), O = window.AWW_outils, h = V && V.infos !== undefined ? O.horairesFiche(V, new Date()) : null;   // horaires pas encore collectés (données d'avant) : la fiche dit déjà de voir la VAC
      if (h) H.push(ligne(1, `${h.mot} :`, `${h.txt}. Le terrain peut rester utilisable, à vérifier sur la VAC.`));
      ecrire();
      if (!notamOk()) { N.push(ligne(1, 'NOTAM non disponibles :', 'à vérifier sur SOFIA.')); return ecrire(); }
      if (!A.notamAsked(icao)) { N.push(ligne(1, 'NOTAM de ce terrain non collectés :', 'à vérifier sur SOFIA.')); return ecrire(); }
      if (!(A.NOTAM.ad[icao] || []).length) return null;
      return A.loadNotamAd().then((d) => {
        O.fermetures(d.ad[icao], Date.now()).forEach((n) => N.push(ligne(n.encours ? 2 : 1, `${n.quoi} ${n.encours ? `(NOTAM ${n.ref})` : `à partir du ${dateUtc(Date.parse(n.from))} (NOTAM ${n.ref})`} :`,
          `${n.txt.slice(0, 180)}${n.txt.length > 180 ? '…' : ''}${n.d ? ` · horaires : ${n.d}` : ''}${n.encours && !isNaN(Date.parse(n.to)) ? ` · jusqu'au ${dateUtc(Date.parse(n.to))}` : ''}`)));
      }, () => { N.push(ligne(1, 'Texte des NOTAM non chargé :', 'fermeture éventuelle à vérifier sur SOFIA.')); }).then(ecrire);
    }).catch((e) => { console.error('fiche', e); N.push(ligne(1, 'Fermetures et horaires non vérifiés :', 'voir les NOTAM et la VAC.')); ecrire(); });
  };

  // « Avions reçus » (redesign/trafic.js) : autour du centre de la carte, à partir du zoom 8 ; coupé pendant le vol, qui a sa propre pastille
  const cT = $('input[data-layer="trafic"]'), dT = $('#trafic-dit'), DIT0 = dT && dT.textContent; let tra = null, traM = 0;
  const calqueTrafic = async () => {
    const voulu = () => cT.checked && !document.body.classList.contains('aww-envol');
    if (!voulu()) { if (tra) tra.fin(); tra = null; dT.textContent = DIT0; return; }
    if (tra) return;
    try { if (!window.AWW_avions) await window.AWW_kit.lire('script', 'src', 'redesign/trafic.js'); } catch (e) { console.error('trafic', e); dT.textContent = 'non chargé : vérifie le réseau'; return; }
    if (tra || !voulu()) return;
    tra = window.AWW_avions({ map, ou: () => { const c = map.getCenter(); return map.getZoom() >= 8 ? [c.lat, c.lng] : null; }, dit: (n, t, s) => { dT.textContent = map.getZoom() < 8 ? 'zoome pour les voir' : `${t}${s ? ` (${s})` : ''}, à 25 NM du centre, pas un anticollision`; } });
  };
  if (cT) { cT.addEventListener('change', calqueTrafic); document.addEventListener('aww-envol', calqueTrafic); map.on('moveend', () => { clearTimeout(traM); if (tra) traM = setTimeout(() => tra && tra.lis(), 1500); }); calqueTrafic(); }

  // Échap ferme l'écran ouvert sur la carte ; Météo revient à l'accueil. Dans un champ de saisie, Échap garde son rôle habituel
  document.addEventListener('keydown', (e) => {
    const s = ['meteo', 'accueil', 'moi', 'aide'].map((k) => [k, $(`#aww-${k}`)]).find(([, x]) => x && !x.hidden), t = e.target;
    if (e.key !== 'Escape' || !s || t.matches('input, select, textarea') || !(t === document.body || t.closest(`#aww-${s[0]}, #aww-nav, #aww-haut`))) return;
    const b = $(`#aww-nav [data-rub="${s[0] === 'meteo' ? 'accueil' : 'carte'}"]`); b.click(); b.focus();
  });
  toutes();
  K.lire('script', 'src', 'redesign/conseils.js').catch((e) => console.warn('conseils', e));
})();
