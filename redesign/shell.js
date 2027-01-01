/* Nouveaux menus (refonte #80) : chargé par theme.js seulement en graphisme redesign (?skin=redesign), après la lecture de la page.
   Structure (B2, docs/refonte/arborescence.md 3.2 et 3.6) : barre des 5 rubriques, colonne de boutons de carte, pastille d'état avec l'heure UTC,
   feuilles à 3 hauteurs, zone de bandeaux (un seul à la fois). Les boutons du site sont déplacés, jamais recréés : leurs fonctions ne changent pas. */
(function () {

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
      + 'ZRT des SUP AIP : en pointillé, activité à vérifier. TSA et ZIT : non affichées, voir SOFIA et le SIA. SIGMET : contour en points rouges avec la couche Vigilance, à confirmer sur aviation.meteo.fr.';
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
  // catégorie = forme + lettre + couleur (charte §8) : V rond, M carré, I triangle, L losange ; « ? » gris si le METAR ne permet pas de la dire
  const FORME = { VFR: ['V', '<circle cx="16" cy="16" r="10.5"/>'], MVFR: ['M', '<path d="M6 6h20v20H6z"/>'], IFR: ['I', '<path d="M16 3.5L28.5 26h-25z"/>'], LIFR: ['L', '<path d="M16 2.5L29.5 16 16 29.5 2.5 16z"/>'] };
  const symbole = (c) => { const [l, f] = FORME[c] || ['?', FORME.VFR[1]];
    return `<svg class="aww-sym" data-cat="${FORME[c] ? c : ''}" viewBox="0 0 32 32" role="img" aria-label="${FORME[c] ? c : 'catégorie inconnue'}"><g>${f}</g>${f}<text x="16" y="${c === 'IFR' ? 23 : 20.5}" text-anchor="middle">${l}</text></svg>`; };
  console.assert(new Set(Object.keys(FORME).map((c) => FORME[c][1])).size === 4 && />L</.test(symbole('LIFR')) && />\?</.test(symbole('UNK')), 'symbole : une forme et une lettre par catégorie');
  // vent d'un METAR : trait, direction, force ; rafales à part
  const dirTxt = (m) => (m.wdir === 'VRB' ? 'VRB ' : Number.isFinite(m.wdir) ? `${String(m.wdir).padStart(3, '0')}° ` : '');
  const ventTxt = (m) => (!Number.isFinite(m.wspd) ? 'non indiqué' : !m.wspd ? 'calme' : `${dirTxt(m)}<strong>${m.wspd}<i> kt</i></strong>`);
  const raf = (m) => (Number.isFinite(m.wgst) && m.wgst ? `raf. ${m.wgst}` : '');
  const orage = (raw) => (String(raw || '').match(/(?:^|\s)((?:[-+]|VC)?TS[A-Z]*|[A-Z]{3}\d{3}(?:CB|TCU))(?=\s|=|$)/) || [])[1] || '';   // orage ou nuage d'orage écrit dans le METAR : recopié tel quel, même en VFR
  console.assert(orage('LFBP 241530Z 24010KT 9999 VCTS BKN020CB 10/08') === 'VCTS' && orage('LFBP 9999 SCT030TCU 10/08') === 'SCT030TCU' && orage('LFBP 24010KT CAVOK 10/08 Q1020') === '', 'orage : TS, CB, TCU du METAR');

  // étiquettes sans chevauchement : items { x, y, w, h } du plus au moins important, murs = rectangles à ne jamais couvrir. À droite, à gauche, dessous, dessus, sinon rien
  const touche = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
  function placer(items, murs, max) {
    const pris = murs.slice(), out = [];
    for (const i of items) {
      if (out.length >= max) break;
      const r = [[i.x + 15, i.y - i.h / 2], [i.x - 15 - i.w, i.y - i.h / 2], [i.x - i.w / 2, i.y + 14], [i.x - i.w / 2, i.y - 14 - i.h]]
        .map(([x, y]) => ({ x, y, w: i.w, h: i.h })).find((q) => !pris.some((p) => touche(p, q)));
      if (r) { pris.push(r); out.push({ ...i, r }); }
    }
    return out;
  }
  console.assert((() => { const I = { x: 100, y: 100, w: 80, h: 40 }, r = placer([I, { ...I, y: 110 }, { ...I, x: 900 }], [], 2);
    return r.length === 2 && r[0].r.x === 115 && r[1].r.x === 5 && placer([I], [{ x: 0, y: 0, w: 400, h: 400 }], 9).length === 0; })(), 'placer : pas deux étiquettes qui se touchent, plafond respecté, rien sur un mur');

  function carteEcran(A) {
    const map = A.map, mapEl = $('#map'), wide = matchMedia('(min-width: 701px)');
    let hOff = 0;
    // zoom à partir duquel chaque couche se montre ; la case de la couche reste maître. Sous 9, le site regroupe les points en ronds numérotés : aucun ici
    const DES = { metar: 0, radar: 0, wind: 9, apt: 9, obs: 10, cam: 10, camAero: 10 };
    const couches = () => Object.keys(DES).forEach((k) => {
      const L0 = A.layers[k], cb = document.querySelector(`input[data-layer="${k}"]`); if (!L0 || !cb) return;
      const loin = map.getZoom() < DES[k]; cb.closest('label').classList.toggle('aww-loin', loin && cb.checked);
      // futur : radar, balises et METAR retirés (on ne doit jamais croire à une carte de pluie prévue), remis au retour à maintenant s'ils sont cochés
      const on = cb.checked && !loin && !(hOff > 0 && /^(radar|wind|metar)$/.test(k));
      if (on !== map.hasLayer(L0)) map[on ? 'addLayer' : 'removeLayer'](L0);
    });
    const zc = () => { const z = map.getZoom(); mapEl.classList.toggle('aww-z-bas', z < 8); mapEl.classList.toggle('aww-z-moyen', z >= 8 && z < 10); };
    document.addEventListener('change', (e) => { if ((e.target.dataset || {}).layer in DES) setTimeout(() => { couches(); planifie(); }); });
    // vigilance jaune : contour fin, presque pas de remplissage ; orange et rouge restent tels quels
    const jaune = window.AWW_col('--aww-vigilance-jaune', '#ffd60a');
    map.on('layeradd', (e) => { const l = e.layer; if (l.setStyle && l.feature && l.options.color === jaune && l.options.fillOpacity > .1) l.setStyle({ weight: 1, opacity: .55, fillOpacity: .03 }); });
    document.querySelectorAll('#panel details.sec[open]').forEach((d) => { d.open = false; });   // le panneau montre d'abord mes terrains et les actions

    // marqueur d'un terrain avec METAR : symbole, trait de vent, étiquette (code, vent, rafales, catégorie, plafond, visibilité) placée par plan()
    window.AWW_aptIcon = (a, m, badge) => {
      planifie();
      const c = A.cmpCells(m, '', [], {}, null), d = Number.isFinite(m.wdir) && m.wspd >= 3 ? m.wdir : null, y = (10 - Math.min(9, 2 + m.wspd / 3)).toFixed(1), o = orage(m.rawOb);
      const cat = FORME[m.fltCat] ? m.fltCat : '';
      return `<svg class="aww-trait" viewBox="0 0 44 44" aria-hidden="true">${d == null ? '' : `<g transform="rotate(${d} 22 22)"><path d="M22 11V${y}"/><path d="M22 11V${y}"/></g>`}${m.wgst >= 25 ? '<circle cx="22" cy="22" r="16.5"/>' : ''}</svg>${symbole(cat)}<b class="aww-code">${A.esc(a.icao)}</b>
        <span class="aww-tl" data-i="${A.esc(a.icao)}" data-cat="${cat}" data-d="${d ?? ''}"><b>${A.esc(a.icao)}${badge}</b><span>${windSvg(m.wdir, m.wspd)}${ventTxt(m)}${raf(m) ? ` <em>${raf(m)}</em>` : ''}</span>${o ? `<em>${A.esc(o)}</em>` : ''}
        <small>${cat || 'catégorie ?'} · ${c.ceil === 'aucun' ? 'sans plafond' : A.esc(c.ceil === 'non indiqué' ? 'plafond ?' : c.ceil)} · ${A.esc(c.vis === 'non indiquée' ? 'visi ?' : c.vis)}</small>${/ancien/.test(c.age) ? '<em>METAR ancien</em>' : ''}</span>`;
    };
    // qui garde son étiquette (arborescence 3.7) : les favoris, puis la moins bonne catégorie ; 6 sur téléphone, 12 sur grand écran, dès le zoom 8 (les VFR hors favoris dès 10). Sinon le code seul, sinon le symbole
    const RANG = { LIFR: 0, IFR: 1, MVFR: 2, '': 3, VFR: 4 };
    let minuteur = 0, route = [];   // route préparée (resultat.js) : une liste de points par étape
    document.addEventListener('aww-route', (e) => { route = e.detail; planifie(); }); window.addEventListener('aww-clear', () => { route = []; planifie(); });
    const planifie = () => { clearTimeout(minuteur); minuteur = setTimeout(plan, 60); };
    function plan() {
      const z = map.getZoom(), o = mapEl.getBoundingClientRect(), favs = A.favs(), M = [], murs = [], noms = [];
      const vus = (g, f) => { if (g && map.hasLayer(g)) g.eachLayer((l) => { if (!l._icon || !l._map) return; const p = map.latLngToContainerPoint(l.getLatLng()); if (p.x > -14 && p.y > -14 && p.x < o.width + 14 && p.y < o.height + 14) f(l, p); }); };
      const ui = ['#panel', '#detail', '#aww-nav', '#aww-etat', '.aww-ctl', '.leaflet-control-zoom', '.aww-credit-btn', '.leaflet-control-attribution'].map($).filter((e) => e && e.offsetWidth).map((e) => { const r = e.getBoundingClientRect(); return { x: r.left - o.left, y: r.top - o.top, w: r.width, h: r.height }; })
        .concat([[-1e4, -1e4, 1e4, 3e4], [o.width, -1e4, 1e4, 3e4], [-1e4, -1e4, 3e4, 1e4], [-1e4, o.height, 3e4, 1e4]].map(([x, y, w, h]) => ({ x, y, w, h })));   // et les bords de l'écran
      const T0 = hOff > 0 ? mes : A.layers.metar;   // au futur, mêmes règles d'étiquettes pour les terrains prévus
      vus(T0, (l, p) => { const t = l._icon.querySelector('.aww-tl'); if (!t) return; murs.push({ x: p.x - 14, y: p.y - 14, w: 28, h: 28 });
        if (!ui.some((r) => touche(r, { x: p.x, y: p.y, w: 1, h: 1 }))) M.push({ l, t, x: p.x, y: p.y, w: t.offsetWidth, h: t.offsetHeight, f: favs.indexOf(t.dataset.i), c: RANG[t.dataset.cat] }); });
      vus(A.layers.apt, (l, p) => { const n = l._icon.querySelector('.apt-label'); murs.push({ x: p.x - 7, y: p.y - 7, w: 14, h: 14 }); if (n) noms.push({ x: p.x + 2, y: p.y - 14, w: n.offsetWidth, h: n.offsetHeight }); });
      if (!hOff) vus(mes, (l, p) => murs.push({ x: p.x - 18, y: p.y - 14, w: 36, h: 44 }));   // favoris sans METAR : symbole et code
      route.forEach((R) => R.forEach((q, k) => { if (!k) return; const [a, b] = [R[k - 1], q].map((x) => map.latLngToContainerPoint(x)), n = Math.ceil(a.distanceTo(b) / 12);
        for (let j = 0; j <= n && n < 2000; j++) { const x = a.x + (b.x - a.x) * j / n, y = a.y + (b.y - a.y) * j / n; if (x > -20 && y > -20 && x < o.width + 20 && y < o.height + 20) murs.push({ x: x - 8, y: y - 8, w: 16, h: 16 }); } }));
      if (route.length) mapEl.querySelectorAll('.leg-box, .wp-lbl').forEach((e) => { const r = e.getBoundingClientRect(); murs.push({ x: r.left - o.left, y: r.top - o.top, w: r.width, h: r.height }); });   // et ses propres étiquettes
      M.sort((a, b) => (a.f < 0) - (b.f < 0) || a.f - b.f || a.c - b.c);
      const pris = ui.concat(murs, noms), T = z < 8 ? [] : placer(z < 10 ? M.filter((i) => i.f >= 0 || i.t.dataset.cat !== 'VFR') : M, pris, wide.matches ? 12 : 6), avec = new Set(T.map((i) => i.l));
      const nus = M.filter((i) => !avec.has(i.l)), bout = nus.filter((i) => i.t.dataset.d).map((i) => ({ x: i.x + 17 * Math.sin(i.t.dataset.d * Math.PI / 180) - 4, y: i.y - 17 * Math.cos(i.t.dataset.d * Math.PI / 180) - 4, w: 8, h: 8 }));   // bout des traits de vent
      const C = z < 8 ? [] : placer(nus.map((i) => ({ ...i, w: 36, h: 14 })), pris.concat(T.map((i) => i.r), bout), 99), code = new Set(C.map((i) => i.l));
      const pose = (e, i) => { e.style.left = `${Math.round(i.r.x - i.x + 22)}px`; e.style.top = `${Math.round(i.r.y - i.y + 22)}px`; };
      if (T0 && map.hasLayer(T0)) T0.eachLayer((l) => { if (!l._icon) return; l._icon.classList.toggle('aww-avec', avec.has(l)); l._icon.classList.toggle('aww-nom', code.has(l)); });   // tous, même sortis de l'écran : leur ancienne étiquette dépassait dans l'image
      T.forEach((i) => { pose(i.t, i); i.l.setZIndexOffset(2000); }); C.forEach((i) => pose(i.l._icon.querySelector('.aww-code'), i));
      const plein = T.map((i) => i.r);   // balise, webcam ou observation sous une étiquette : effacée tant qu'elles se touchent
      ['wind', 'cam', 'camAero', 'obs'].forEach((k) => vus(A.layers[k], (l, p) => { l._icon.style.visibility = plein.some((r) => touche(r, { x: p.x - 9, y: p.y - 9, w: 18, h: 18 })) ? 'hidden' : ''; }));
      window.AWW_occupe = murs.concat(noms, plein, C.map((i) => i.r)); document.dispatchEvent(new Event('aww-marqueurs'));   // noms de villes (relief.js)
    }

    const box = el('section', 'aww-terrains'); box.id = 'aww-terrains'; box.setAttribute('aria-label', 'Mes terrains');
    const H = [-1, 0, 1, 3, 6];   // -1 : radar de la dernière heure, en boucle
    box.innerHTML = `<div class="aww-terrains__tete"><h2>Mes terrains</h2><div class="aww-reglette" role="group" aria-label="Moment affiché">${H.map((h) => `<button type="button" data-h="${h}"${h ? '' : ' aria-pressed="true"'}>${h < 0 ? '<span class="aww-sr">Radar de la dernière heure</span><span aria-hidden="true">−1 h</span>' : h ? `+${h} h` : 'Maintenant'}</button>`).join('')}</div></div>
      <p class="aww-terrains__src"></p><ul class="aww-terrains__liste"></ul><details class="aww-zones"><summary></summary><p></p></details>`;
    const q = $('#panel .quick'), hi = $('#hello'), fv = $('#favs'); if (!q || !hi) return;
    hi.before(box); q.after(hi); if (fv) box.querySelector('.aww-terrains__liste').after(fv);   // mes terrains et leurs alertes d'abord, puis les boutons, puis le soleil et le rappel SOFIA
    const cherche = $('#panel .search-wrap'), res = $('#results');
    const range = () => { if (!cherche || !res) return; if (wide.matches) box.before(cherche, res); else hi.after(cherche, res); }; range();

    const mes = A.L.layerGroup().addTo(map);   // favoris : au futur (catégorie du TAF), ou sans METAR tant que leur couche est trop loin
    const marques = () => { if (window.AWW_marques) window.AWW_marques(mes, hOff); };   // redesign/carte.js
    const chiffre = (v) => A.esc(v).replace(/ (ft|km)$/, '<i> $1</i>');
    const draw = () => {
      const now = Date.now(), t = now + hOff * 36e5, list = A.favs().filter((i) => A.aptByIcao[i]).slice(0, wide.matches ? 8 : 3), mins = A.store.get('minima', {});
      const newest = Math.max(0, ...Object.values(A.metars).map((m) => m.obsTime || 0));
      box.querySelector('.aww-terrains__src').textContent = hOff > 0 ? `Prévu ${new Date(t).toISOString().slice(11, 13)}Z, terrain par terrain : catégorie du TAF, ${window.AWW_modele ? window.AWW_modele() : 'vent non disponible'}. Pas de pluie écrite ne veut pas dire sec. Radar : dernière heure seulement.`
        : hOff ? 'Radar de la dernière heure, en boucle : l\'heure de l\'image est écrite sur la carte. Terrains : METAR actuels.'
        : newest ? `Observé ${new Date(newest * 1000).toISOString().slice(11, 16)}Z (METAR) · barres : TAF des 6 h` : 'METAR non disponibles';
      box.querySelector('.aww-terrains__liste').innerHTML = (list.map((i) => {
        const a = A.aptByIcao[i], m = A.metars[i], raw = (A.tafs[i] || {}).rawTAF || '', c = A.cmpCells(m, raw, [], mins, null, now), H0 = A.tafHours(raw, now);
        const f = hOff > 0 ? futur(H0, raw, t) : null, cat = f ? f.cat : m && m.fltCat, P = { VFR: 0, MVFR: 1, IFR: 2, LIFR: 3 };
        const taf = raw ? H0.filter((x) => x.h + 36e5 > now).slice(0, 6).map((x) => `<i data-cat="${(P[x.t] > (P[x.c] ?? -1) ? x.t : x.c) || 'inconnu'}"></i>`).join('') : '';
        const age = m ? c.age.replace(/^.*il y a /, '') : 'pas de METAR', o = m ? orage(m.rawOb) : '';
        return `<li><button type="button" data-apt="${A.esc(i)}">${symbole(cat)}<span class="aww-terrains__nom"><b>${A.esc(i)}</b> ${A.esc(a.name)}</span>${f ? `<span class="aww-terrains__bas aww-prevu">${A.esc([f.txt, window.AWW_prevuTxt && window.AWW_prevuTxt(i, t)].filter(Boolean).join(' · '))}</span>` : `<span class="aww-terrains__bas"><span class="${/ancien/.test(age) ? 'aww-ancien' : ''}">${A.esc(age)}</span>${taf ? `<span class="aww-frise" role="img" aria-label="TAF 6 h : ${A.esc(c.taf)}" title="TAF 6 h : ${A.esc(c.taf)}">${taf}</span>` : `<span>${A.esc(c.taf)}</span>`}</span>${m ? `<span class="aww-nbs">
          <span><b>${windSvg(m.wdir, m.wspd)}<span>${ventTxt(m)}</span></b><small>vent${raf(m) ? ` · <em>${raf(m)}</em>` : ''}</small></span><span><b>${chiffre(c.ceil)}</b><small>plafond${o ? ` · <em>${A.esc(o)}</em>` : ''}</small></span><span><b>${chiffre(c.vis)}</b><small>visibilité</small></span></span>` : ''}`}</button></li>`;
      }).join('') || '<li class="meta">Aucun favori.</li>') + (list.length < 3 ? '<li class="meta">★ dans la fiche d\'un terrain pour l\'ajouter ici.</li>' : '');
      // NOTAM non chargés : dit sans appui, jamais caché dans le texte replié
      box.querySelector('.aww-zones summary').textContent = notamOk ? 'Zones : activité à vérifier' : zoneNote(false);
      box.querySelector('.aww-zones p').textContent = zoneNote(true) + (window.AWW_sigmetKo ? ' SIGMET non disponibles pour l\'instant.' : '');
      marques();
    };
    // « −1 h » coche la couche Radar et la met en marche ; en quittant, elle est décochée si c'est ce bouton qui l'avait cochée
    let parNous = false; const cbR = document.querySelector('input[data-layer="radar"]');
    const radar = (avant) => {
      if (!cbR || avant === hOff) return;
      if (hOff < 0) { parNous = !cbR.checked; if (parNous) cbR.click(); const p = $('#radar-play'); if (p && p.textContent === '▶') p.click(); } else if (avant < 0 && parNous) { parNous = false; if (cbR.checked) cbR.click(); }
    };
    box.addEventListener('click', (e) => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.apt) { const a = A.aptByIcao[b.dataset.apt]; if (a) { A.highlight(a.la, a.lo, a.icao); A.showAerodrome(a.icao); } return; }
      if (b.dataset.h == null) return;
      const av = hOff; hOff = +b.dataset.h; radar(av); box.querySelectorAll('[data-h]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
      couches(); draw(); planifie();   // carte du futur : terrains à TAF, catégorie du TAF
    });
    map.on('zoomend', () => { zc(); couches(); marques(); }); map.on('moveend', () => { if (hOff > 0) marques(); }); map.on('moveend zoomend resize', planifie);
    zc(); couches(); A.drawAerodromes();
    // zones, prévision des terrains et haut de la fiche : fichier à part, lu juste après l'ouverture de la carte
    Promise.all([window.AWW_kit.style('redesign/carte.css'), window.AWW_kit.lire('script', 'src', 'redesign/carte.js')]).then(() => { draw(); planifie(); }).catch((e) => console.error('carte', e));
    document.addEventListener('aww-modele', () => { draw(); planifie(); });
    draw(); setInterval(draw, 60000); wide.addEventListener('change', () => { range(); draw(); planifie(); });
    document.addEventListener('aww-etat', draw);
    let last = ''; setInterval(() => { const k = Object.keys(A.metars).length + '/' + Object.keys(A.tafs).length + '/' + A.favs().join(); if (k !== last) { last = k; draw(); planifie(); } }, 2000);
  }

  window.AWW_kit = { FORME, touche, futur, symbole, windSvg, ventTxt, raf, orage, ico, el };   // mêmes dessins pour les autres écrans (meteo.js, moi.js, ou.js, aide.js)
  // écrans Météo, Moi et Aide : script et styles lus au premier appui ; en panne, la « Météo des terrains », l'historique ou l'aide d'origine s'ouvre
  const lire = (tag, k, src) => new Promise((ok, ko) => { const e = el(tag); if (tag === 'link') e.rel = 'stylesheet'; e.onload = ok; e.onerror = () => ko(new Error(`${src} introuvable`)); e[k] = src; document.head.append(e); });
  const ecran = (nom, repli) => { let P = null; return () => (P = P || Promise.all([window.AWW_kit.style(`redesign/${nom}.css`), lire('script', 'src', `redesign/${nom}.js`)]))
    .then(() => window['AWW_' + nom]()).catch((e) => { console.error(`écran ${nom}`, e); P = null; repli(); }); };
  window.AWW_kit.lire = lire;
  window.AWW_kit.style = (f) => (window.AWW_loadStyle ? window.AWW_loadStyle(f) : lire('link', 'href', f));
  // petits écrans des autres menus (check-lists, bilan, survol…) : redesign/plus.js, lu au premier appui
  window.AWW_kit.ouvre = (nom, x) => (window.AWW_plus ? Promise.resolve() : Promise.all([lire('script', 'src', 'redesign/plus.js'), window.AWW_kit.style('redesign/plus.css')])).then(() => window.AWW_plus(nom, x)).catch((e) => { console.error(`écran ${nom}`, e); if (!(x && x.discret)) alert('Cet écran n\'a pas pu se charger. Vérifie le réseau, puis réessaie.'); });
  document.addEventListener('click', (e) => {   // boutons posés par la fiche d'un terrain et par le résultat
    const r = e.target.closest('[data-rex]'); if (r) window.AWW_kit.ouvre('rex', r.dataset.rex); else if (e.target.closest('[data-montagne]') && window.AWW_LASTTRIP) window.AWW_kit.ouvre('montagne', window.AWW_LASTTRIP); else if (e.target.closest('[data-vallee]') && window.AWW_LASTTRIP) window.AWW_kit.ouvre('vallee', window.AWW_LASTTRIP);
  });
  let ancienMoi = false, ancienneAide = false;   // repli : l'historique d'origine, sans repasser par l'écran Moi
  const meteo = ecran('meteo', () => { const q = $('#q-dash'); if (q) q.click(); }), accueil = ecran('accueil', () => $('#aww-nav [data-rub="carte"]').click()), moi = ecran('moi', () => { ancienMoi = true; $('#btn-hist').click(); }), aide = ecran('aide', () => { ancienneAide = true; $('#btn-tour').click(); });

  // liens reçus (#lier=, #groupe=, #relire=) et raccourcis (#aller=meteo, #aller=vol…) ; travail de fond des appareils reliés et du groupe, une fois la carte affichée
  const suite = () => {
    const h = /^#(lier|groupe|relire|sortie|aller|bat)=([\w-]+)$/.exec(location.hash), va = window.AWW_kit.ouvre, dedans = (k) => { try { return JSON.parse(localStorage.getItem('aww.' + k)); } catch (e) { return null; } };
    if (h) { history.replaceState(null, '', location.pathname + location.search); if (h[1] === 'aller') { const b = h[2] === 'vol' ? $('#aww-envol-btn') : $(`#aww-nav [data-rub="${h[2].replace(/\W/g, '')}"]`); if (b) b.click(); } else va({ lier: 'liaison', groupe: 'groupe', relire: 'relecture', sortie: 'sortie', bat: 'sol' }[h[1]], h[2]); }
    ['liaison', 'groupe', 'panne'].forEach((k) => { if (dedans(k)) va(k, { discret: true }); });
  };
  addEventListener('load', () => setTimeout(suite, 600)); addEventListener('hashchange', suite);

  const envol = window.AWW_kit.envol = ecran('envol', () => alert('Le mode en vol n\'a pas pu se charger (réseau ?).'));

  const start = () => {
    if (!document.getElementById('map') || typeof MutationObserver === 'undefined') return;   // carte seulement (guide.html charge aussi theme.js) ; pas dans le faux navigateur de tests/test_site.js
    const body = document.body;

    // Le panneau, la fiche, la barre des rubriques et les boutons de carte passent AVANT la carte dans la page : au clavier, la barre vient avant les marqueurs
    const mapEl = $('#map');
    ['#panel', '#detail'].forEach((s) => { const x = $(s); if (x) mapEl.before(x); });

    // barre : Accueil, Carte, Préparer, En vol, Moi. Météo s'ouvre de l'accueil et Aide du bouton « ? » : leurs entrées restent dans la barre, cachées, pour tous les liens du site
    // barre des rubriques et du bouton « En vol » : en bas sur téléphone, en haut sur iPad et Mac. Chaque entrée ouvre une fonction qui existe déjà.
    const detailOpen = () => { const d = $('#detail'); return d && !d.hidden; };
    const carte = () => { if (detailOpen()) $('#detail-close').click(); const p = $('#panel'); if (p && p.classList.contains('collapsed')) $('#btn-layers').click(); };
    const R = [
      ['accueil', 'Accueil', accueil],
      ['carte', 'Carte', carte],
      ['preparer', 'Préparer', () => { if (!['AWW_revoir', 'AWW_ouRevoir', 'AWW_reprendre'].some((k) => window[k] && window[k]())) $('#btn-prep').click(); }],   // de la carte, retour au résultat, à « Où voler ? » ou au formulaire en cours
      ['moi', 'Moi', moi],
      ['meteo', 'Météo', meteo],
      ['aide', 'Aide', aide],
    ];
    if ($('#btn-hist')) $('#btn-hist').addEventListener('click', (e) => { if (ancienMoi) return; e.stopImmediatePropagation(); moi(); }, true);   // « Reprendre une préparation » : la liste est dans Moi
    if ($('#btn-tour')) $('#btn-tour').addEventListener('click', (e) => { if (ancienneAide) return; e.stopImmediatePropagation(); aide(); }, true);
    const nav = el('nav', 'aww-nav aww-barre'); nav.id = 'aww-nav'; nav.setAttribute('aria-label', 'Rubriques');
    R.forEach(([id, txt, go]) => {
      const it = el('button', 'aww-nav__item' + (id === 'preparer' ? ' aww-nav__item--principal' : ''), `${ico(id)}<span>${txt}</span>`);
      it.type = 'button'; it.dataset.rub = id; it.hidden = id === 'meteo' || id === 'aide';
      it.addEventListener('click', () => { nav.querySelectorAll('[aria-current]').forEach((x) => x.removeAttribute('aria-current')); it.setAttribute('aria-current', 'page'); go(); });
      nav.append(it);
    });
    // « En vol » : dans la barre, visible partout. Pas de data-rub : ce n'est pas une rubrique, la page en cours ne change pas dessous
    const vb = el('button', 'aww-nav__item', `${ico('avion')}<span>En vol</span>`); vb.type = 'button'; vb.id = 'aww-envol-btn'; vb.addEventListener('click', envol); nav.children[2].after(vb);
    nav.children[1].setAttribute('aria-current', 'page');
    mapEl.before(nav);

    // colonne de boutons de carte, en haut à droite : Couches, Fond de carte, Outils (Mesurer, Effacer, Mon carnet, Thème), puis le zoom de Leaflet
    const ctl = el('div', 'aww-ctl'), lay = $('#btn-layers');
    if (lay) { lay.classList.add('aww-rond'); lay.setAttribute('aria-label', 'Couches'); ctl.append(lay); }
    const tb = el('button', 'aww-rond', ico('outils')), menu = el('div', 'aww-outils aww-verre-carte');
    tb.type = 'button'; tb.id = 'aww-outils-btn'; tb.setAttribute('aria-label', 'Outils de carte'); tb.setAttribute('aria-expanded', 'false'); menu.id = 'aww-outils'; menu.hidden = true;
    ['#btn-measure', '#btn-clear', '#btn-carnet', '#btn-theme'].forEach((s) => { const x = $(s); if (x) menu.append(x); });   // Mon carnet et Thème sont aussi dans Moi
    const deroule = (b, m, avant) => {   // bouton rond et son menu : un seul ouvert à la fois
      const montre = (o) => { if (o && avant) avant(); m.hidden = !o; b.setAttribute('aria-expanded', String(o)); };
      b.addEventListener('click', () => montre(m.hidden)); m.addEventListener('click', (e) => { if (e.target.closest('button')) montre(false); });
      document.addEventListener('click', (e) => { if (!m.hidden && !m.contains(e.target) && !b.contains(e.target)) montre(false); });
      document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !m.hidden) { montre(false); b.focus(); } });
    };
    deroule(tb, menu);
    // fond de carte : les mêmes choix que la liste du panneau, gardés au même endroit (map.js, setBase)
    const FONDS = { relief: 'Relief doux', oaci: 'Carte OACI', sat: 'Photos aériennes', scanreg: 'Carte régionale IGN', scan1000: 'Carte de France IGN', topo: 'Relief détaillé', carto: 'Carte sombre', schema: 'Schéma, sans réseau' };
    const fb = el('button', 'aww-rond', '<svg class="aww-ico" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M9 4 3 6v14l6-2 6 2 6-2V4l-6 2zM9 4v14M15 6v14"/></svg>'), fm = el('div', 'aww-outils aww-verre-carte'), liste = $('#basemap');
    fb.type = 'button'; fb.id = 'aww-fond-btn'; fb.setAttribute('aria-label', 'Fond de carte'); fb.setAttribute('aria-expanded', 'false'); fm.id = 'aww-fond'; fm.hidden = true;
    deroule(fb, fm, () => { fm.innerHTML = Object.keys(FONDS).filter((k) => liste.querySelector(`option[value=${k}]`)).map((k) => `<button type="button" data-fond="${k}" aria-pressed="${k === liste.value}">${FONDS[k]}</button>`).join(''); });
    fm.addEventListener('click', (e) => { const x = e.target.closest('[data-fond]'); if (x) { liste.value = x.dataset.fond; liste.dispatchEvent(new Event('change', { bubbles: true })); fb.focus(); } });
    if (liste) ctl.append(fb, fm); ctl.append(tb, menu); mapEl.before(ctl);
    try { const v = JSON.parse(localStorage.getItem('aww.envol')); if ((v && v.on && Date.now() - v.t < 216e5) || localStorage.getItem('aww.envolOuvre') === '1') setTimeout(envol); } catch (e) { /* stockage bloqué */ }   // page rechargée en vol : le mode reprend seul

    // vues Météo / Navigation / Tout : en tête des couches, dans le panneau (arborescence 6.1)
    const pre = $('#presets'), firstLayers = $('#panel input[data-layer]');
    if (pre && firstLayers) { const sec = firstLayers.closest('details'); sec.parentNode.insertBefore(pre, sec); }

    // pastille d'état avec l'heure UTC (toujours visible) : symbole + mot, jamais la couleur seule. Un appui ouvre le journal des données.
    const pill = el('button', 'aww-etat aww-pastille'); pill.type = 'button'; pill.id = 'aww-etat'; pill.title = 'État des données : ouvrir le journal';
    const word = el('span', 'aww-etat__mot'), clock = $('#clock');
    pill.append(el('span', 'aww-etat__ico'), word); if (clock) pill.append(clock);
    pill.addEventListener('click', () => { const l = $('#btn-log'); if (l) l.click(); });
    // téléphone : en haut à droite ; iPad et Mac : au bout de la barre des rubriques (en-tête unique)
    const wide = matchMedia('(min-width: 701px)'), haut = el('div'), placePill = () => { if (wide.matches) nav.append(haut); else mapEl.before(haut); };
    const aid = el('button', 'aww-rond', '?'); aid.type = 'button'; aid.id = 'aww-aide-btn'; aid.setAttribute('aria-label', 'Aide'); aid.addEventListener('click', () => $('#aww-nav [data-rub="aide"]').click()); haut.id = 'aww-haut'; haut.append(aid, pill);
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
    // l'accueil d'abord, sauf lien reçu, retour d'un rechargement ou choix « Carte » dans Moi
    let debut = ''; try { debut = window.AWW_rouvre || JSON.parse(localStorage.getItem('aww.debut')); } catch (e) { /* stockage bloqué */ }
    if (!debut && location.hash.length < 2) nav.firstChild.click();
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
