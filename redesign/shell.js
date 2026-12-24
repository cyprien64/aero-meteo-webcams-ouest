/* Nouveaux menus (refonte #80) : chargé par theme.js seulement en graphisme redesign (?skin=redesign), après la lecture de la page.
   Structure (B2, docs/refonte/arborescence.md 3.2 et 3.6) : barre des 5 rubriques, colonne de boutons de carte, pastille d'état avec l'heure UTC,
   feuilles à 3 hauteurs, zone de bandeaux (un seul à la fois). Les boutons du site sont déplacés, jamais recréés : leurs fonctions ne changent pas. */
(function () {
  // adresse de retour : la même page avec ?skin=legacy (autres paramètres et vol partagé #vol= gardés)
  const backHref = (href) => { const u = new URL(href); u.searchParams.set('skin', 'legacy'); return u.pathname + u.search + u.hash; };
  console.assert(backHref('http://x/a/map.html?p=1&skin=redesign#vol=ab') === '/a/map.html?p=1&skin=legacy#vol=ab' && backHref('http://x/map.html') === '/map.html?skin=legacy', 'backHref');

  // bandeaux, du plus important au moins important (arborescence 3.6) : plantage, météo dégradée, rappel J-1, chargement en échec, nouvelle version.
  // Le même #remind-bar sert à la météo dégradée (⚠️) et au rappel (🔔). Renvoie celui à montrer et le nombre de ceux qui attendent.
  function pickBanner(list) {
    const rank = (b) => (b.crash ? 1 : b.id === 'remind-bar' ? (/^\s*⚠/.test(b.text) ? 2 : 3) : b.id === 'loadbar' ? 4 : 5);
    const s = list.slice().sort((a, b) => rank(a) - rank(b));
    return { show: s[0] || null, wait: Math.max(0, s.length - 1) };
  }
  console.assert((() => { const r = pickBanner([{ id: 'update-bar' }, { id: 'remind-bar', text: '🔔 Ta nav' }, { id: 'remind-bar', text: '⚠️ Ta nav' }]);
    return r.show.text === '⚠️ Ta nav' && r.wait === 2 && pickBanner([]).show === null && pickBanner([{ id: 'loadbar' }, { crash: true }]).show.crash; })(), 'pickBanner : météo dégradée avant le rappel, plantage avant tout');


  // ---------- pastille d'état : lue dans le suivi des chargements du site (log.js, AWW_LOG.tasks), jamais dans la visibilité d'un bandeau.
  // « Sources de données » échoue quand une donnée principale est trop ancienne (seuils de data/quality.json, staleSources de map.js).
  // tasks : Map nom → { state : 'en cours' | 'ok' | 'erreur', start (performance.now), last : dernier état réglé, ever : déjà chargé une fois }
  const PANNE = ['METAR / TAF', 'NOTAM / SUP AIP', 'Espaces aériens et zones'], CLES = ['METAR / TAF', 'NOTAM / SUP AIP', 'Sources de données'];
  function etat(tasks, now, metarMin) {
    const st = (n) => { const t = tasks.get(n); if (!t) return null; if (t.state !== 'en cours') return t.state; return now - t.start > 60000 ? 'lent' : t.last || 'en cours'; };
    if (PANNE.some((n) => st(n) === 'erreur' && !(tasks.get(n) || {}).ever)) return 'panne';   // jamais chargé : la carte n'a pas ces données
    if ([...CLES, ...PANNE, 'Vigilance'].some((n) => st(n) === 'erreur' || st(n) === 'lent') || metarMin > 180) return 'verifier';   // 180 min : seuil METAR de data/quality.json, revu à chaque seconde
    if (CLES.every((n) => st(n) === 'ok')) return 'ok';
    return CLES.some((n) => st(n) === 'en cours') || now < 20000 ? 'charge' : 'verifier';   // dans le doute : à vérifier
  }
  console.assert((() => {
    const T = (o) => new Map(Object.entries(o)), ok = { state: 'ok', ever: true }, all = { 'METAR / TAF': ok, 'NOTAM / SUP AIP': ok, 'Sources de données': ok };
    return etat(T(all), 30000) === 'ok'
      && etat(T({ ...all, 'METAR / TAF': { state: 'erreur', seen: true } }), 30000) === 'panne'   // METAR en 404, bandeau fermé : jamais « À jour »
      && etat(T({ ...all, 'Sources de données': { state: 'erreur', ever: false } }), 30000) === 'verifier'   // METAR trop vieux (seuil quality.json)
      && etat(T({ ...all, 'METAR / TAF': { state: 'erreur', ever: true } }), 30000) === 'verifier'   // rafraîchissement en échec, anciennes données encore là
      && etat(T({ ...all, 'METAR / TAF': { state: 'en cours', start: 29000, last: 'ok', ever: true } }), 30000) === 'ok'
      && etat(T({ ...all, 'METAR / TAF': { state: 'en cours', start: 0, last: 'ok', ever: true } }), 70000) === 'verifier'
      && etat(T({}), 5000) === 'charge' && etat(T({}), 30000) === 'verifier' && etat(T(all), 30000, 200) === 'verifier' && etat(T(all), 30000, 40) === 'ok';
  })(), 'etat : panne si METAR, NOTAM ou zones jamais chargés ; à vérifier si ancien ou en échec ; à jour seulement si tout est chargé et frais');

  // ---------- réglette de temps (#126) : maintenant ou +h. Le futur se lit terrain par terrain dans le TAF ; jamais de catégorie tirée du modèle
  // hours : tafHours(TAF brut) de map.js ([{ h, c, t }]) ; renvoie ce que la liste écrit pour ce terrain à l'instant t
  function futur(hours, raw, t) {
    if (!raw) return { cat: null, txt: 'pas de TAF' };
    const x = hours.find((y) => t >= y.h && t < y.h + 36e5);
    if (!x) return { cat: null, txt: 'TAF hors période' };
    return { cat: x.t || x.c, txt: `Prévu ${new Date(x.h).toISOString().slice(11, 13)}Z · TAF${x.t ? ' (TEMPO)' : ''}` };
  }
  console.assert((() => { const H = [{ h: 0, c: 'VFR', t: null }, { h: 36e5, c: 'VFR', t: 'IFR' }];
    return futur(H, '', 10).cat === null && futur(H, '', 10).txt === 'pas de TAF' && futur(H, 'TAF', 40e5).cat === 'IFR' && /^Prévu 01Z · TAF/.test(futur(H, 'TAF', 40e5).txt)
      && futur(H, 'TAF', 99e5).cat === null; })(), 'futur : sans TAF aucune catégorie ; TEMPO pris au pire');

  // ---------- zones (#127) : ce que la carte peut affirmer sans vol préparé. Jamais « inactive »
  function zoneNote(notamOk) {
    if (!notamOk) return 'État des zones non disponible : NOTAM non chargés.';
    return 'P : interdite. RTBA : active aujourd\'hui selon les NOTAM, sinon « aucun créneau trouvé, à vérifier (AZBA) ». R et D : activité à vérifier. '
      + 'TSA et ZIT : non affichées, voir SOFIA et le SIA. SIGMET non dessinés ici, vérifiés au calcul de la route, à confirmer sur aviation.meteo.fr.';
  }
  console.assert(/R et D : activité à vérifier/.test(zoneNote(true)) && !/inactive/.test(zoneNote(true)) && /non disponible/.test(zoneNote(false)), 'zoneNote');

  // trait de vent sans pointe, du point vers d'où vient le vent (règle du site) ; pas de trait sans direction ni sous 3 kt
  const windSvg = (dir, kt) => {
    const d = Number.isFinite(dir) && kt >= 3 ? dir * Math.PI / 180 : null, x = d == null ? 0 : 9 * Math.sin(d), y = d == null ? 0 : -9 * Math.cos(d);
    return `<svg class="aww-vent" viewBox="-11 -11 22 22" width="22" height="22" aria-hidden="true">${d == null ? '' : `<path d="M0 0L${x.toFixed(1)} ${y.toFixed(1)}" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/>`}<circle r="3.2" fill="currentColor"/></svg>`;
  };
  console.assert(/M0 0L-9.0 0.0/.test(windSvg(270, 12)) && !/<path/.test(windSvg(270, 2)) && !/<path/.test(windSvg('VRB', 8)) && !/z"/i.test(windSvg(90, 10)), 'windSvg : 270° vers l\'ouest, rien sous 3 kt');

  const $ = (s) => document.querySelector(s);
  const ico = (id) => `<svg class="aww-ico" aria-hidden="true"><use href="redesign/assets/icons.svg#${id}"/></svg>`;
  const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html) e.innerHTML = html; return e; };

  // feuille du bas à 3 hauteurs (téléphone) pour la fiche d'un terrain et le résultat : même gestes que le panneau du site (extras.js)
  function sheet(box) {
    const S = ['sh-min', 'sh-mid', 'sh-full'], g = el('button', 'aww-feuille__poignee');
    let st = 1, y0 = null;
    g.type = 'button'; g.setAttribute('aria-label', 'Agrandir ou réduire la fiche');
    const set = (k) => { st = Math.max(0, Math.min(2, k)); S.forEach((c, i) => box.classList.toggle(c, i === st)); };
    g.addEventListener('click', () => set(st === 2 ? 0 : st + 1));
    g.addEventListener('touchstart', (e) => { y0 = e.touches[0].clientY; }, { passive: true });
    g.addEventListener('touchend', (e) => { if (y0 == null) return; const dy = y0 - e.changedTouches[0].clientY; y0 = null; if (Math.abs(dy) > 24) { set(st + (dy > 0 ? 1 : -1)); e.preventDefault(); } });
    box.prepend(g); set(1);
    new MutationObserver(() => { if (box.hidden) set(1); }).observe(box, { attributes: true, attributeFilter: ['hidden'] });   // chaque fiche s'ouvre à mi-hauteur
  }


  // ---------- écran Carte (B3, arborescence 3.7) : mes terrains, réglette de temps, état des zones, marqueurs selon le zoom
  let notamOk = false;   // NOTAM déjà chargés une fois (pastille), pour la note des zones
  const CAT_L = { VFR: 'V', MVFR: 'M', IFR: 'I', LIFR: 'L' };
  const catHtml = (c) => (CAT_L[c] ? `<span class="aww-tcat aww-tcat--${c.toLowerCase()}" title="${c}">${CAT_L[c]}</span>` : '<span class="aww-tcat" title="sans catégorie">–</span>');
  function carteEcran(A) {
    const map = A.map, mapEl = $('#map'), wide = matchMedia('(min-width: 701px)');
    const zc = () => { const z = map.getZoom(); mapEl.classList.toggle('aww-z-bas', z < 8); mapEl.classList.toggle('aww-z-moyen', z >= 8 && z < 10); };
    // webcams dès le zoom 10 (arborescence 3.7) ; la case de la couche reste maître
    const camZ = () => ['cam', 'camAero'].forEach((k) => { const cb = document.querySelector(`input[data-layer="${k}"]`), L0 = A.layers[k]; if (L0 && cb && cb.checked) map[map.getZoom() >= 10 ? 'addLayer' : 'removeLayer'](L0); });
    map.on('zoomend', () => { zc(); camZ(); }); zc(); camZ();
    document.addEventListener('change', (e) => { if (/^cam/.test((e.target.dataset || {}).layer || '')) setTimeout(camZ); });
    // zones (#127) : P en trait plein ; R, D et RTBA sans créneau en pointillés, « activité à vérifier » (RTBA active : couche à part, trait plein)
    map.on('layeradd', (e) => { const l = e.layer; if (l._awwZ || !A.layers.zones.hasLayer(l)) return; l._awwZ = 1;
      if (l.options.fillOpacity < .3) { l.setStyle({ dashArray: '7 6' }); const t = l.getTooltip(); if (t) t.setContent(t.getContent().replace('<br>', '<br><b>Activité à vérifier</b> : aucun créneau dans les NOTAM du site (AZBA, SOFIA)<br>')); } });
    const fut = A.L.layerGroup(), col = (c) => getComputedStyle(document.documentElement).getPropertyValue(`--aww-cat-${c.toLowerCase()}`).trim() || '#8a8f94';   // étiquettes : rien sous 8 (la pastille et le trait restent), le code de 8 à 9, code et nom dès 10
    document.querySelectorAll('#panel details.sec[open]').forEach((d) => { d.open = false; });   // le panneau montre d'abord les actions et mes terrains

    const box = el('section', 'aww-terrains'); box.id = 'aww-terrains'; box.setAttribute('aria-label', 'Mes terrains');
    const H = [0, 1, 3, 6];
    box.innerHTML = `<div class="aww-terrains__tete"><h2>Mes terrains</h2><div class="aww-reglette" role="group" aria-label="Moment affiché">${H.map((h) => `<button type="button" data-h="${h}"${h ? '' : ' aria-pressed="true"'}>${h ? `+${h} h` : 'Maintenant'}</button>`).join('')}</div></div>
      <p class="aww-terrains__src"></p><ul class="aww-terrains__liste"></ul><p class="aww-terrains__zones"></p>`;
    const q = $('#panel .quick'); if (q) q.before(box); else return;   // les terrains avant les boutons (arborescence 3.7)
    let hOff = 0;
    const draw = () => {
      fut.clearLayers();
      const now = Date.now(), t = now + hOff * 36e5, list = A.favs().filter((i) => A.aptByIcao[i]).slice(0, wide.matches ? 8 : 3), mins = A.store.get('minima', {});
      const newest = Math.max(0, ...Object.values(A.metars).map((m) => m.obsTime || 0));
      box.querySelector('.aww-terrains__src').textContent = hOff ? `Prévu ${new Date(t).toISOString().slice(11, 13)}Z, terrain par terrain (TAF). Radar : dernière heure seulement.`
        : newest ? `Observé ${new Date(newest * 1000).toISOString().slice(11, 16)}Z (METAR)` : 'METAR non disponibles';
      box.querySelector('.aww-terrains__liste').innerHTML = list.length ? list.map((i) => {
        const a = A.aptByIcao[i], m = A.metars[i], raw = (A.tafs[i] || {}).rawTAF || '', c = A.cmpCells(m, raw, [], mins, null, now);
        const f = hOff ? futur(A.tafHours(raw, now), raw, t) : null, cat = f ? f.cat : m && m.fltCat;
        if (f) A.L.circleMarker([a.la, a.lo], { radius: 8, weight: 2, color: '#fff', fillColor: f.cat ? col(f.cat) : '#8a8f94', fillOpacity: 1 }).bindTooltip(`${a.icao} : ${f.cat || f.txt}${f.cat ? ' prévu (TAF)' : ''}`, { className: 'tip' }).addTo(fut);
        const kt = m && Number.isFinite(m.wspd) ? m.wspd : null, vent = m ? `${windSvg(m.wdir, kt)}<b>${m.wdir === 'VRB' ? 'VRB' : Number.isFinite(m.wdir) ? String(m.wdir).padStart(3, '0') + '°' : ''} ${kt ?? '?'} kt${m.wgst ? ` G${m.wgst}` : ''}</b>` : '';
        const det = f ? A.esc(f.txt) : m ? `${A.esc(c.vis)} · plafond ${A.esc(c.ceil)} · <span class="${/ancien/.test(c.age) ? 'aww-ancien' : ''}">${A.esc(c.age.replace(' UTC, ', 'Z, '))}</span>` : 'pas de METAR';
        return `<li><button type="button" data-apt="${A.esc(i)}">${catHtml(cat)}<span class="aww-terrains__nom"><b>${A.esc(i)}</b> ${A.esc(a.name)}<small>${det}</small></span>${hOff ? '' : `<span class="aww-terrains__vent">${vent}</span>`}</button></li>`;
      }).join('') : '<li class="meta">Aucun favori : ★ dans la fiche d\'un terrain pour l\'ajouter.</li>';
      box.querySelector('.aww-terrains__zones').textContent = zoneNote(notamOk);
    };
    box.addEventListener('click', (e) => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.apt) { const a = A.aptByIcao[b.dataset.apt]; if (a) { A.highlight(a.la, a.lo, a.icao); A.showAerodrome(a.icao); } return; }
      if (b.dataset.h == null) return;
      hOff = +b.dataset.h; box.querySelectorAll('[data-h]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
      // futur : radar et balises retirés de la carte (on ne doit jamais croire à une carte de pluie prévue), remis au retour à maintenant s'ils sont cochés
      // la carte du futur ne montre que les terrains favoris, couleur du TAF (gris : pas de TAF) : jamais les METAR de maintenant
      ['radar', 'wind', 'metar'].forEach((k) => { const L0 = A.layers[k], cb = document.querySelector(`input[data-layer="${k}"]`); if (!L0) return;
        if (hOff) map.removeLayer(L0); else if (cb && cb.checked) map.addLayer(L0); });
      map[hOff ? 'addLayer' : 'removeLayer'](fut); draw();
    });
    draw(); setInterval(draw, 60000); wide.addEventListener('change', draw);
    document.addEventListener('aww-etat', draw);
    let last = ''; setInterval(() => { const k = Object.keys(A.metars).length + '/' + Object.keys(A.tafs).length + '/' + A.favs().join(); if (k !== last) { last = k; draw(); } }, 2000);
  }

  const start = () => {
    if (!document.getElementById('map') || typeof MutationObserver === 'undefined') return;   // carte seulement (guide.html charge aussi theme.js) ; pas dans le faux navigateur de tests/test_site.js
    const body = document.body;

    // retour à l'ancien graphisme, toujours accessible : même effet que ?skin=legacy, choix retenu sur l'appareil (aww.skin).
    // Dans l'en-tête du panneau : à sa place dans la page, il ne recouvre aucun repère de la carte (un bouton posé sur la carte en recouvre toujours).
    // Le panneau, la fiche, la barre des rubriques et les boutons de carte passent AVANT la carte dans la page : au clavier, le retour vient en premier, la barre avant les marqueurs
    const mapEl = $('#map');
    ['#panel', '#detail'].forEach((s) => { const x = $(s); if (x) mapEl.before(x); });
    const head = $('#panel .brand-txt'), b = el('button'); b.type = 'button'; b.id = 'skin-back'; b.textContent = 'Revenir à l\'ancien graphisme';
    b.addEventListener('click', () => { try { localStorage.setItem('aww.skin', 'legacy'); } catch (e) { /* stockage bloqué : ?skin=legacy vaut pour cette page */ } location.assign(backHref(location.href)); });
    if (head) head.append(b);

    // barre des 5 rubriques : en bas sur téléphone, en haut sur iPad et Mac. Chaque entrée ouvre une fonction qui existe déjà.
    const detailOpen = () => { const d = $('#detail'); return d && !d.hidden; };
    const carte = () => { if (detailOpen()) $('#detail-close').click(); const p = $('#panel'); if (p && p.classList.contains('collapsed')) $('#btn-layers').click(); };
    const R = [
      ['carte', 'Carte', carte],
      ['meteo', 'Météo', () => { const q = $('#q-dash'); if (q) q.click(); else carte(); }],   // « Météo des terrains » (METAR, TAF, tendance, webcams des favoris) ; pistes, radar, webcams : plus tard
      ['preparer', 'Préparer', () => $('#btn-prep').click()],
      ['moi', 'Moi', () => $('#btn-hist').click()],   // shortcut: « Mes préparations » ; profil, avions, carnet et réglages regroupés plus tard
      ['aide', 'Aide', () => $('#btn-tour').click()],
    ];
    const nav = el('nav', 'aww-nav aww-barre'); nav.id = 'aww-nav'; nav.setAttribute('aria-label', 'Rubriques');
    R.forEach(([id, txt, go]) => {
      const it = el('button', 'aww-nav__item' + (id === 'preparer' ? ' aww-nav__item--principal' : ''), `${ico(id)}<span>${txt}</span>`);
      it.type = 'button'; it.dataset.rub = id;
      it.addEventListener('click', () => { nav.querySelectorAll('[aria-current]').forEach((x) => x.removeAttribute('aria-current')); it.setAttribute('aria-current', 'page'); go(); });
      nav.append(it);
    });
    nav.firstChild.setAttribute('aria-current', 'page');
    mapEl.before(nav);

    // colonne de boutons de carte, en haut à droite : Couches, Outils (Mesurer, Effacer, Mon carnet, Thème), puis le zoom de Leaflet
    const ctl = el('div', 'aww-ctl'), lay = $('#btn-layers');
    if (lay) { lay.classList.add('aww-rond'); lay.setAttribute('aria-label', 'Couches'); ctl.append(lay); }
    const tb = el('button', 'aww-rond', ico('outils')), menu = el('div', 'aww-outils aww-verre-carte');
    tb.type = 'button'; tb.id = 'aww-outils-btn'; tb.setAttribute('aria-label', 'Outils de carte'); tb.setAttribute('aria-expanded', 'false'); menu.id = 'aww-outils'; menu.hidden = true;
    ['#btn-measure', '#btn-clear', '#btn-carnet', '#btn-theme'].forEach((s) => { const x = $(s); if (x) menu.append(x); });   // shortcut: Thème ira dans Moi > Réglages
    const showMenu = (o) => { menu.hidden = !o; tb.setAttribute('aria-expanded', String(o)); };
    tb.addEventListener('click', (e) => { e.stopPropagation(); showMenu(menu.hidden); });
    menu.addEventListener('click', (e) => { if (e.target.closest('button')) showMenu(false); });
    document.addEventListener('click', (e) => { if (!menu.hidden && !menu.contains(e.target)) showMenu(false); });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !menu.hidden) { showMenu(false); tb.focus(); } });
    ctl.append(tb, menu); mapEl.before(ctl);

    // vues Météo / Navigation / Tout : en tête des couches, dans le panneau (arborescence 6.1)
    const pre = $('#presets'), firstLayers = $('#panel input[data-layer]');
    if (pre && firstLayers) { const sec = firstLayers.closest('details'); sec.parentNode.insertBefore(pre, sec); }

    // pastille d'état avec l'heure UTC (toujours visible) : symbole + mot, jamais la couleur seule. Un appui ouvre le journal des données.
    const pill = el('button', 'aww-etat aww-pastille'); pill.type = 'button'; pill.id = 'aww-etat'; pill.title = 'État des données : ouvrir le journal';
    const word = el('span', 'aww-etat__mot'), clock = $('#clock');
    pill.append(el('span', 'aww-etat__ico'), word); if (clock) pill.append(clock);
    pill.addEventListener('click', () => { const l = $('#btn-log'); if (l) l.click(); });
    // téléphone : en haut à droite ; iPad et Mac : au bout de la barre des rubriques (en-tête unique)
    const wide = matchMedia('(min-width: 701px)'), placePill = () => (wide.matches ? nav.append(pill) : mapEl.before(pill));
    placePill(); wide.addEventListener('change', placePill);
    const STATES = { ok: ['ok', 'À jour'], verifier: ['verifier', 'À vérifier'], panne: ['panne', 'En panne'], charge: ['', 'Chargement'] };
    const live = el('span', 'aww-sr'); live.setAttribute('role', 'status'); body.append(live);   // le lecteur d'écran annonce les changements d'état (l'heure, elle, change chaque seconde)
    const seen = new Map();   // nom → { last, ever } : dernier état réglé de chaque chargement
    const tick = () => {
      const view = new Map();
      ((window.AWW_LOG && window.AWW_LOG.tasks) || new Map()).forEach((t, n) => {
        const s = seen.get(n) || {}; if (t.state === 'ok' || t.state === 'erreur') { s.last = t.state; if (t.state === 'ok') s.ever = true; } seen.set(n, s);
        view.set(n, { state: t.state, start: t.start, last: s.last, ever: !!s.ever });
      });
      const nt = view.get('NOTAM / SUP AIP'); if (nt && nt.ever !== notamOk) { notamOk = nt.ever; document.dispatchEvent(new Event('aww-etat')); }
      const M = (window.AWW && window.AWW.metars) || {}, newest = Math.max(0, ...Object.values(M).map((m) => m.obsTime || 0));
      const k = etat(view, performance.now(), newest ? (Date.now() / 1000 - newest) / 60 : 0);
      if (pill.dataset.etat !== k) { pill.dataset.etat = k; pill.firstChild.innerHTML = STATES[k][0] ? ico(STATES[k][0]) : ''; word.textContent = STATES[k][1]; live.textContent = `État des données : ${STATES[k][1]}`; }
      // un seul bandeau à la fois, le plus important, avec « +n » pour ceux qui attendent (jamais fermés ni marqués comme lus)
      const list = [...body.children].filter((x) => x.getAttribute('role') === 'alert' && x.style.position === 'fixed').map((x) => ({ crash: true, node: x }))
        .concat(['remind-bar', 'loadbar', 'update-bar'].map((id) => document.getElementById(id)).filter((x) => x && !x.hidden && (x.id !== 'loadbar' || x.classList.contains('has-bad')))
          .map((x) => ({ id: x.id, text: x.textContent, node: x })));
      const r = pickBanner(list);
      list.forEach((x) => { if (x.node !== (r.show && r.show.node)) x.node.dataset.awwAttente = '1'; else delete x.node.dataset.awwAttente; });
      body.querySelectorAll('.aww-plus').forEach((x) => { if (!r.show || x.parentNode !== r.show.node || !r.wait) x.remove(); });
      if (r.show && r.wait && !r.show.crash) {
        const n = r.show.node.querySelector(':scope > .aww-plus') || r.show.node.appendChild(el('span', 'aww-plus'));
        n.textContent = `+${r.wait}`; n.title = `${r.wait} autre(s) message(s) en attente`;
      }
    };
    tick(); setInterval(tick, 1000);

    // fiche d'un terrain et résultat : feuille à 3 hauteurs sur téléphone (le panneau d'accueil a déjà la sienne, extras.js)
    const d = $('#detail'); if (d) sheet(d);

    // logo « l'horizon » (redesign/assets/logo), selon le thème
    const logo = $('#panel .logo img'), setLogo = () => { if (logo) logo.src = `redesign/assets/logo/ciel-mark-${document.documentElement.dataset.theme === 'light' ? 'clair' : 'sombre'}.svg`; };
    setLogo(); document.addEventListener('aww-theme', setLogo);
    // crédits de la carte : un « ⓘ » sur téléphone, le texte à la demande
    const br = $('.leaflet-bottom.leaflet-right');
    if (br) { const ib = el('button', 'aww-credit-btn', 'ⓘ'); ib.type = 'button'; ib.setAttribute('aria-label', 'Crédits de la carte'); ib.setAttribute('aria-expanded', 'false');
      ib.addEventListener('click', () => { const o = body.classList.toggle('aww-credits'); ib.setAttribute('aria-expanded', String(o)); }); br.append(ib); }
    if (window.AWW) carteEcran(window.AWW);
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
