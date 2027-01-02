/* Outils complémentaires : mesure d'un trajet avec le vent de plusieurs modèles, carte jour / nuit aéronautique, effacement des tracés. */
(() => {
  'use strict';
  const A = window.AWW; if (!A) return;
  const { map, L, esc } = A;
  const $ = (s, el = document) => el.querySelector(s);
  const rad = (d) => d * Math.PI / 180, deg = (r) => r * 180 / Math.PI;
  const pad = (n) => String(n).padStart(2, '0');
  const localInput = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  const hm = (d) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;

  // ================================================================ soleil (carte jour / nuit, accueil, briefing)
  function sunTimes(date, la, lo) {
    const d0 = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
    const n = Math.floor((d0 - Date.UTC(2000, 0, 1, 12)) / 864e5) + 1;
    const Js = n - lo / 360, M = (357.5291 + 0.98560028 * Js) % 360;
    const C = 1.9148 * Math.sin(rad(M)) + 0.02 * Math.sin(rad(2 * M)) + 0.0003 * Math.sin(rad(3 * M));
    const lam = (M + C + 180 + 102.9372) % 360;
    const Jt = 2451545 + Js + 0.0053 * Math.sin(rad(M)) - 0.0069 * Math.sin(rad(2 * lam));
    const dec = Math.asin(Math.sin(rad(lam)) * Math.sin(rad(23.44)));
    const cosw = (Math.sin(rad(-0.833)) - Math.sin(rad(la)) * Math.sin(dec)) / (Math.cos(rad(la)) * Math.cos(dec));
    if (Math.abs(cosw) > 1) return null;
    const w = deg(Math.acos(cosw)), toD = (j) => new Date((j - 2440587.5) * 864e5);
    return { rise: toD(Jt - w / 360), set: toD(Jt + w / 360) };
  }
  A.sunTimes = sunTimes;
  // atterrissages de nuit précédés d'un décollage de nuit, notés au carnet (nu), dans les 90 jours avant t ; null : aucun noté, mais des vols récents ne disent pas s'ils étaient de nuit
  A.nuit90 = (log, t) => { const L = log.filter((e) => +t - Date.parse(e.d) <= 90 * 864e5 && Date.parse(e.d) <= +t), n = L.reduce((s, e) => s + (+e.nu || 0), 0); return n || (L.some((e) => +e.n > 0 && e.nu == null) ? null : 0); };
  console.assert((() => { const t = Date.UTC(2026, 11, 27), f = (...l) => A.nuit90(l, t); return f() === 0 && f({ d: '2026-12-01', n: 3 }) === null && f({ d: '2026-12-01', n: 3, nu: 0 }) === 0 && f({ d: '2026-12-01', n: 3 }, { d: '2026-12-02', n: 1, nu: 1 }) === 1 && f({ d: '2026-08-01', n: 3, nu: 3 }) === 0; })(), 'nuit90');
  console.assert((() => { const s = sunTimes(new Date(Date.UTC(2026, 5, 21)), 43.38, -0.42); return s && s.rise.getUTCHours() === 4 && s.set.getUTCHours() === 19; })(), 'sunTimes Pau 21 juin');

  // ================================================================ préparation de vol chargée seulement quand on s'en sert
  // prepavol.js (500 ko) n'est plus lu à l'ouverture : le premier clic le charge, puis le clic est rejoué
  let prepP = null;
  const addScript = (src) => new Promise((ok, ko) => { const el = document.createElement('script'); el.src = src; el.onload = ok; el.onerror = () => ko(new Error(`${src} introuvable`)); document.head.appendChild(el); });
  // tableau de bord météo des terrains (sec-dash.js), chargé au premier clic
  let dashP = null;
  const loadDash = () => window.AWW_DASH ? Promise.resolve() : swNew ? Promise.reject(new Error('nouvelle version : recharger la page'))
    : dashP || (dashP = addScript('sec-dash.js').then(() => { if (!window.AWW_DASH) throw new Error('sec-dash.js non chargé'); }).catch((e) => { dashP = null; throw e; }));
  const dashGo = (fn) => () => loadDash().then(() => {
    if (typeof window.AWW_DASH[fn] !== 'function') throw Object.assign(new Error(`sec-dash.js sans ${fn} (ancienne version en cache)`), { old: true });
    return window.AWW_DASH[fn]();
  }, (e) => { throw Object.assign(e, { net: true }); }).catch((e) => {
    console.warn('sec-dash.js', fn, e);
    alert(swNew || e.old ? 'Nouvelle version installée : recharge la page.' : e.net ? 'Cette page n\'a pas pu se charger (réseau ?). Réessaie dans un instant.' : `Cette page a rencontré une erreur : ${e.message}`);
  });
  const ICO_DASH = 'M4 20V10M10 20V4M16 20v-7M22 20H2';
  {
    const q = document.querySelector('.quick'), b = document.createElement('button');
    b.id = 'q-dash'; b.title = 'METAR, TAF, tendance et webcams de tes terrains favoris ou autour d\'un terrain';
    b.innerHTML = `<b><svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="${ICO_DASH}"/></svg></b>Météo`;
    if (q) { q.appendChild(b); b.addEventListener('click', dashGo('open')); }
  }
  // Profil vertical : celui du résultat ouvert (onglet qui le contient), sinon comment l'obtenir
  function showProfile() {
    const d = $('#detail'), sv = !d.hidden && d.querySelector('[id^="pf-vp"]');
    if (sv) {
      const p = sv.closest('.tabp'), t = p && !p.classList.contains('on') && p.closest('.tabwrap')?.querySelector(`.tab[data-tab="${p.dataset.tabp}"]`);
      if (t) t.click();
      const plie = d.querySelector('.r-plie .r-tout'); if (plie) plie.click();
      sv.scrollIntoView({ block: 'center' }); return;
    }
    if (!d.hidden && d.querySelector('.tab[data-tab="res"]')) { alert('Pas de profil vertical pour ce résultat : le relief n\'a pas pu être chargé (Open-Meteo injoignable ?). Relance le calcul plus tard.'); return; }   // garder le résultat ouvert
    A.showPanel('Profil vertical', `<p>Le profil vertical (relief, espaces aériens, zones, nuages et altitude choisie) est dans le résultat d'une préparation de vol. Ouvre un résultat, puis ce bouton y mène directement.</p>
      <div class="row"><button class="btn primary" data-go="#btn-prep">Préparer un vol</button> <button class="btn" data-go="#btn-hist">Reprendre une préparation</button></div>`);
    d.querySelectorAll('[data-go]').forEach((b) => b.addEventListener('click', () => $(b.dataset.go).click()));
  }
  // 7 sections dans la barre : Carte (Couches), Terrains (météo), Pistes, Profil, Préparer, Briefing (Historique), État ; les boutons existants restent
  {
    const mk = (id, label, title, path, fn) => { const b = document.createElement('button'); b.id = id; b.className = 'tb'; b.title = title;
      b.innerHTML = `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="${path}"/></svg><span>${label}</span>`; b.addEventListener('click', fn); return b; };
    const lay = $('#btn-layers'), hist = $('#btn-hist');
    if (hist) hist.title = 'Historique : tes briefings PDF et logs Excel déjà préparés, pour les refaire ou les rouvrir';
    if (lay && hist) {
      lay.after(mk('btn-dash', 'Terrains', 'Météo des terrains (même écran que le bouton « Météo des terrains » de l\'accueil) : METAR, TAF, tendance, webcams', ICO_DASH, dashGo('open')),
        mk('btn-rwy', 'Pistes', 'Analyse des pistes d\'un terrain : vent dans l\'axe, rose, sources', 'M9 22 11 2h2l2 20M12 6v2M12 11v2M12 16v2', dashGo('runways')),
        mk('btn-prof', 'Profil', 'Profil vertical de la route préparée', 'M2 20h20M2 17l5-7 4 4 5-8 6 11', showProfile));
      hist.after(mk('btn-state', 'Données', 'Données : cycle AIRAC, fraîcheur de chaque donnée, journal technique', 'M3 12h4l3-8 4 16 3-8h4', dashGo('state')));
    }
  }
  // préparation de vol : fichiers lus dans cet ordre (chacun reprend les outils du premier) ; téléchargés ensemble (preload), exécutés l'un après l'autre ; un fichier absent arrête la suite
  const PREP = ['data/aircraft.js', 'mes-avions.js', 'outils-vol.js', 'prepavol.js', 'prep-meteo.js', 'prep-resultat.js', 'prep-securite.js', 'prep-montagne.js', 'prep-vallee.js', 'prep-reel.js', 'prep-passage.js', 'prep-ou.js', 'prep-complements.js', 'prep-suivi.js', 'prep-coupes.js', 'prep-envol.js', 'prep-docs.js'];
  const lirePrep = () => { PREP.forEach((h) => { const l = document.createElement('link'); l.rel = 'preload'; l.as = 'script'; l.href = h; document.head.appendChild(l); }); return PREP.reduce((p, f) => p.then(() => addScript(f)), Promise.resolve()); };
  const loadPrep = window.AWW_loadPrep = () => window.AWW_PREP ? prepP || Promise.resolve() : swNew ? Promise.reject(new Error('nouvelle version : recharger la page')) : prepP || (prepP = window.AWW_LOG.task('Préparation de vol', () => lirePrep()
    .then(() => document.documentElement.dataset.skin === 'redesign' && addScript('redesign/sky.js').then(() => addScript('redesign/resultat.js')).then(() => addScript('redesign/preparer.js')).then(() => addScript('redesign/ou.js')).catch((e) => console.warn(e))))
    .then(() => { if (window.AWW_PREP) return; prepP = null; alert('La préparation de vol n\'a pas pu se charger (réseau ?). Réessaie dans un instant.'); throw new Error('prepavol.js non chargé'); }));   // LOG.task ne rejette jamais : on regarde le drapeau
  // nouvelle version installée pendant que la page était ouverte : la carte en mémoire est l'ancienne, la préparation serait la nouvelle ;
  // on recharge la page (puis on rouvre ce que le pilote demandait) plutôt que de mélanger deux versions
  const SW = navigator.serviceWorker, hadCtrl = !!(SW && SW.controller);
  let swNew = false;
  if (SW) SW.addEventListener('controllerchange', () => { swNew = hadCtrl; });
  // carnet de vol en ligne (Supabase) : bouton visible seulement si supabase-config.js est rempli ; rien n'est chargé ni envoyé avant le clic
  const SB = window.AWW_SUPABASE || {}, carnetBtn = $('#btn-carnet');
  let carnetP = null;
  const loadCarnet = () => carnetP || (carnetP = addScript('lib/supabase/supabase-2.110.4.js').then(() => addScript('carnet.js')).catch((e) => { carnetP = null; throw e; }));
  if (SB.url && SB.key && carnetBtn) {
    carnetBtn.hidden = false;
    carnetBtn.addEventListener('click', () => loadCarnet().then(() => window.AWW_CARNET.open(), () => alert('Le carnet en ligne n\'a pas pu se charger (réseau ?).')));
    if (/[?&]code=|[#&]access_token=|[?#&]error_description=/.test(location.href)) loadCarnet().then(() => window.AWW_CARNET.open(), () => {});   // retour du lien reçu par e-mail
  }
  const reloadFirst = (sel) => { try { sessionStorage.setItem('aww.reopen', sel); } catch { /* ignore */ } location.reload(); };
  ['#btn-prep', '#btn-hist'].forEach((s) => $(s) && $(s).addEventListener('click', (e) => {
    if (window.AWW_PREP) return;
    e.stopImmediatePropagation();
    if (swNew) { reloadFirst(s); return; }
    loadPrep().then(() => $(s).click(), () => {});
  }, true));
  let reopen = null; try { reopen = window.AWW_rouvre = sessionStorage.getItem('aww.reopen'); sessionStorage.removeItem('aww.reopen'); } catch { /* ignore */ }
  if (reopen === '#btn-prep' || reopen === '#btn-hist') loadPrep().then(() => $(reopen).click(), () => {});
  else if (location.hash === '#prep') {   // raccourci « Préparer un vol » de l'application installée
    history.replaceState(null, '', location.pathname + location.search);
    loadPrep().then(() => $('#btn-prep').click(), () => {});
  }
  else if (location.hash.startsWith('#vol=')) loadPrep().catch(() => {});   // lien de vol partagé
  else {   // nav enregistrée qui part dans les 36 h : la préparation se charge en arrière-plan pour le contrôle du jour J (nouveaux NOTAM, TAF)
    let soon = false;
    try { soon = Object.values(JSON.parse(localStorage.getItem('aww.prep2.snaps') || '{}')).some((l) => { const d = Date.parse((l[l.length - 1] || {}).dep); return d > Date.now() && d - Date.now() < 36 * 3600e3; }); } catch { /* ignore */ }
    if (soon) setTimeout(() => loadPrep().catch(() => {}), 4000);
  }

  // ================================================================ 📏 Mesure d'un trajet
  // distance (NM, formule de haversine) et route vraie entre deux points [lat, lon] ; partagées avec la préparation de vol
  function distNm(a, b) {
    const dLa = rad(b[0] - a[0]), dLo = rad(b[1] - a[1]);
    const h = Math.sin(dLa / 2) ** 2 + Math.cos(rad(a[0])) * Math.cos(rad(b[0])) * Math.sin(dLo / 2) ** 2;
    return 2 * 3440.065 * Math.asin(Math.sqrt(h));
  }
  function bearing(a, b) {
    const y = Math.sin(rad(b[1] - a[1])) * Math.cos(rad(b[0]));
    const x = Math.cos(rad(a[0])) * Math.sin(rad(b[0])) - Math.sin(rad(a[0])) * Math.cos(rad(b[0])) * Math.cos(rad(b[1] - a[1]));
    return (deg(Math.atan2(y, x)) + 360) % 360;
  }
  A.distNm = distNm; A.bearing = bearing;
  console.assert(Math.abs(distNm([43.38, -0.42], [43.47, -1.52]) - 48.2) < 0.5 && Math.round(bearing([0, 0], [0, 1])) === 90, 'distNm / bearing');
  const MODELS = A.MODELS.map(([id, , long]) => [id, long]), levelFor = A.levelFor;   // une seule liste de modèles (map.js)
  // triangle des vitesses : vent (d'où il vient, kt) → vitesse sol et dérive
  function gsOf(tc, tas, wdir, wspd) {
    const wa = rad(wdir - tc);
    const s = wspd * Math.sin(wa) / tas;
    if (Math.abs(s) >= 1) return null;
    const wca = Math.asin(s);
    return { gs: tas * Math.cos(wca) - wspd * Math.cos(wa), wca: deg(wca) };
  }
  const angDiff = (a, b) => Math.abs(((a - b + 540) % 360) - 180);

  const ms = { on: false, pts: [], layer: L.layerGroup().addTo(map), res: null };
  const btn = $('#btn-measure');
  function setMeasure(on) {
    ms.on = on; btn.classList.toggle('on', on); A.setPickOff(on);
    map.getContainer().style.cursor = on ? 'crosshair' : '';
    if (on) { if (map.doubleClickZoom) map.doubleClickZoom.disable(); panel(); } else if (map.doubleClickZoom) map.doubleClickZoom.enable();
  }
  btn.addEventListener('click', () => setMeasure(!ms.on));
  function snap(ll) {   // accroche aux aérodromes proches (12 px)
    const p = map.latLngToContainerPoint(ll);
    let best = null, bd = 13;
    for (const a of A.APTS) { const d = map.latLngToContainerPoint([a.la, a.lo]).distanceTo(p); if (d < bd) { bd = d; best = a; } }
    return best ? { ll: [best.la, best.lo], id: best.icao } : { ll: [ll.lat, ll.lng], id: null };
  }
  map.on('click', (e) => {
    if (!ms.on) return;
    const s = snap(e.latlng);
    ms.pts.push({ ll: s.ll, id: s.id || `P${ms.pts.length + 1}` });
    ms.res = null; draw(); panel();
  });
  function draw() {
    ms.layer.clearLayers();
    if (ms.pts.length > 1) L.polyline(ms.pts.map((p) => p.ll), { color: '#00e5ff', weight: 4, opacity: .95, dashArray: '10 6', interactive: false }).addTo(ms.layer);
    ms.pts.forEach((p, i) => {
      if (i) {
        const a = ms.pts[i - 1].ll, b = p.ll, nm = distNm(a, b);
        L.marker([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], { interactive: false, icon: L.divIcon({ className: 'ms-lbl', html: `${nm.toFixed(1)} NM · ${(nm * 1.852).toFixed(0)} km · ${pad(Math.round(bearing(a, b)) % 360).padStart(3, '0')}°`, iconSize: null }) }).addTo(ms.layer);
      }
      L.marker(p.ll, { draggable: true, icon: L.divIcon({ className: 'ms-pt', iconSize: [16, 16], iconAnchor: [8, 8] }) })
        .bindTooltip(esc(p.id), { permanent: true, direction: 'right', className: 'tip' })
        .on('dragend', (e) => { const s = snap(e.target.getLatLng()); p.ll = s.ll; if (s.id) p.id = s.id; ms.res = null; draw(); panel(); })
        .on('contextmenu', () => { ms.pts.splice(i, 1); ms.res = null; draw(); panel(); })
        .addTo(ms.layer);
    });
  }
  const st = A.store.get('measure', { tas: 105, ft: 2500 });
  function panel() {
    const tot = ms.pts.reduce((s, p, i) => s + (i ? distNm(ms.pts[i - 1].ll, p.ll) : 0), 0);
    const next = new Date(Date.now() + 3600e3); next.setMinutes(0, 0, 0);
    A.showPanel('📏 Mesure d\'un trajet', `
      <p class="meta">${ms.on ? 'Clique sur la carte pour ajouter des points (accroche aux aérodromes) · glisse un point pour le déplacer · clic droit sur un point pour le supprimer.' : 'Mode mesure arrêté. Re-clique sur « Mesurer un trajet » pour continuer.'}</p>
      <p><b>${ms.pts.length} points · ${tot.toFixed(1)} NM · ${(tot * 1.852).toFixed(0)} km</b></p>
      <div class="ms-form">
        <label>Vitesse propre (kt)<input id="ms-tas" type="number" min="40" max="250" value="${st.tas}"></label>
        <label>Altitude (ft)<input id="ms-ft" type="number" min="500" max="10000" step="500" value="${st.ft}"></label>
        <label>Départ (heure locale)<input id="ms-t" type="datetime-local" value="${esc(st.t && Date.parse(st.t) > Date.now() - 3600e3 ? st.t : localInput(next))}"></label>
      </div>
      <div class="row" style="margin-top:6px"><button class="btn primary" id="ms-go" ${ms.pts.length < 2 ? 'disabled' : ''}>Temps de vol selon le vent prévu (4 modèles)</button>
        <button class="btn" id="ms-undo" ${ms.pts.length ? '' : 'disabled'}>Dernier point</button><button class="btn" id="ms-clear">Effacer</button></div>
      <div id="ms-out">${ms.res || ''}</div>
      ${ms.pts.length > 1 ? '<div class="row" style="margin-top:6px"><button class="btn" id="ms-prep">Préparer ce vol</button></div>' : ''}
      <p class="legend small-print">Le vent vient d'Open-Meteo pour chaque modèle, au niveau de pression le plus proche de l'altitude, à l'heure de passage au milieu de chaque branche. Quand les modèles ne sont pas d'accord, l'écart est signalé : c'est au pilote de trancher (TEMSI, WINTEM, GRAMET, prévisionniste).</p>`);
    $('#ms-go') && $('#ms-go').addEventListener('click', compute);
    $('#ms-undo').addEventListener('click', () => { ms.pts.pop(); ms.res = null; draw(); panel(); });
    $('#ms-clear').addEventListener('click', () => { ms.pts = []; ms.res = null; draw(); panel(); });
    const prep = $('#ms-prep');
    if (prep) prep.addEventListener('click', () => {
      const ids = ms.pts.map((p) => p.id && /^[A-Z]{4}$/.test(p.id) ? p.id : `${p.ll[0].toFixed(4)}/${p.ll[1].toFixed(4)}`);
      if (!/^[A-Z]{4}$/.test(ids[0]) || !/^[A-Z]{4}$/.test(ids[ids.length - 1])) { alert('Le premier et le dernier point doivent être des aérodromes (clique sur un terrain pour l\'accrocher).'); return; }
      const f = A.store.get('prep2.form', {});
      A.store.set('prep2.form', { ...f, dep: ids[0], arr: ids[ids.length - 1], wps: ids.slice(1, -1).join(' '), exit: 'none', entry: 'none', ft: +$('#ms-ft').value || f.ft });
      setMeasure(false);
      $('#btn-prep').click();
    });
    ['#ms-tas', '#ms-ft', '#ms-t'].forEach((s) => $(s).addEventListener('change', () => { st.tas = +$('#ms-tas').value; st.ft = +$('#ms-ft').value; st.t = $('#ms-t').value; A.store.set('measure', st); }));
  }
  async function compute() {
    const tas = +$('#ms-tas').value || 100, ft = +$('#ms-ft').value || 2500, t0 = new Date($('#ms-t').value || Date.now());
    st.tas = tas; st.ft = ft; st.t = $('#ms-t').value; A.store.set('measure', st);
    const out = $('#ms-out'); out.innerHTML = '<p class="meta">Interrogation des 4 modèles…</p>';
    const legs = ms.pts.slice(1).map((p, i) => { const a = ms.pts[i].ll, b = p.ll; return { from: ms.pts[i].id, to: p.id, a, b, nm: distNm(a, b), tc: bearing(a, b), mid: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] }; });
    let t = t0.getTime();
    legs.forEach((lg) => { lg.tmid = new Date(t + lg.nm / tas * 1800e3); t += lg.nm / tas * 3600e3; });
    const lv = levelFor(ft);
    const vars = MODELS.flatMap(([m]) => [`wind_speed_${lv}hPa`, `wind_direction_${lv}hPa`]).filter((v, i, a) => a.indexOf(v) === i);
    try {
      const url = `https://api.open-meteo.com/v1/forecast?latitude=${legs.map((l) => l.mid[0].toFixed(3)).join(',')}&longitude=${legs.map((l) => l.mid[1].toFixed(3)).join(',')}`
        + `&hourly=${vars.join(',')}&models=${MODELS.map((m) => m[0]).join(',')}&wind_speed_unit=kn&timezone=GMT&forecast_days=7`;
      const r = await fetch(url);
      if (!r.ok) throw new Error(r.status === 429 ? 'serveur météo saturé, réessaie dans une minute' : 'erreur ' + r.status);
      let d = await r.json(); if (!Array.isArray(d)) d = [d];
      const tot = Object.fromEntries(MODELS.map(([m]) => [m, 0]));
      const rows = legs.map((lg, i) => {
        const h = d[i].hourly, key = lg.tmid.toISOString().slice(0, 13) + ':00';
        const k = h.time.indexOf(key);
        const per = MODELS.map(([m]) => {
          const ws = k >= 0 ? h[`wind_speed_${lv}hPa_${m}`][k] : null, wd = k >= 0 ? h[`wind_direction_${lv}hPa_${m}`][k] : null;
          if (ws == null || wd == null) return { m, none: true };
          const g = gsOf(lg.tc, tas, wd, ws);
          if (!g || g.gs < 20) return { m, ws, wd, none: true };
          const min = lg.nm / g.gs * 60; tot[m] += min;
          return { m, ws, wd, gs: g.gs, min, wca: g.wca };
        });
        const ok = per.filter((x) => !x.none);
        const spdSpread = ok.length ? Math.max(...ok.map((x) => x.ws)) - Math.min(...ok.map((x) => x.ws)) : 0;
        const dirSpread = ok.length > 1 && Math.max(...ok.map((x) => x.ws)) > 8 ? Math.max(...ok.flatMap((x) => ok.map((y) => angDiff(x.wd, y.wd)))) : 0;
        const minSpread = ok.length ? Math.max(...ok.map((x) => x.min)) - Math.min(...ok.map((x) => x.min)) : 0;
        lg.diverge = spdSpread >= 10 || dirSpread >= 40 || minSpread >= 4;
        return `<tr><td colspan="5"><b>${esc(lg.from)} → ${esc(lg.to)}</b> · ${lg.nm.toFixed(1)} NM (${(lg.nm * 1.852).toFixed(0)} km) · Rv ${String(Math.round(lg.tc) % 360).padStart(3, '0')}° · passage ~${hm(lg.tmid)}
          ${lg.diverge ? `<br><span style="color:#ffb340">⚠️ Les modèles divergent (vent ±${Math.round(spdSpread / 2)} kt${dirSpread >= 40 ? `, direction ${Math.round(dirSpread)}° d'écart` : ''}) : à vérifier.</span>` : ''}</td></tr>`
          + per.map((x) => `<tr><td>${esc(MODELS.find((m) => m[0] === x.m)[1].split(' (')[0])}</td>${x.none && x.ws == null ? '<td colspan="4" class="meta">pas de donnée à cette échéance</td>'
            : `<td>${String(Math.round(x.wd)).padStart(3, '0')}° / ${Math.round(x.ws)} kt</td><td>${x.gs ? `Vs ${Math.round(x.gs)} kt` : '–'}</td><td>${x.wca != null ? `dérive ${x.wca > 0 ? '+' : ''}${Math.round(x.wca)}°` : ''}</td><td${lg.diverge ? ' class="dv"' : ''}>${x.min ? `${Math.round(x.min)} min` : '–'}</td>`}</tr>`).join('');
      }).join('');
      const totMin = MODELS.map(([m, n]) => ({ m, n, min: tot[m] })).filter((x) => x.min > 0);
      const noWind = legs.reduce((s, l) => s + l.nm, 0) / tas * 60;
      const worst = totMin.length ? totMin.reduce((a, b) => b.min > a.min ? b : a) : null;
      ms.res = `<h4>Vent prévu à ${ft} ft (niveau ${lv} hPa) — ${tas} kt de vitesse propre</h4>
        <table class="ms">${rows}</table>
        <h4>Temps total selon chaque modèle</h4>
        <table class="ms"><tr><th>Modèle</th><th>Temps</th><th>Arrivée</th></tr>
        <tr><td>Sans vent</td><td>${Math.round(noWind)} min</td><td>${hm(new Date(t0.getTime() + noWind * 6e4))}</td></tr>
        ${totMin.map((x) => `<tr><td>${esc(x.n)}</td><td${worst && x.m === worst.m ? ' class="dv"' : ''}>${Math.floor(x.min / 60)} h ${pad(Math.round(x.min % 60))}</td><td>${hm(new Date(t0.getTime() + x.min * 6e4))}</td></tr>`).join('')}</table>
        ${worst ? `<p class="meta">Le plus pessimiste : <b>${esc(worst.n)}</b> (${Math.round(worst.min)} min) — prévoir le carburant sur ce cas.</p>` : ''}
        ${legs.some((l) => l.diverge) ? '<div class="warn">Sur au moins une branche les modèles ne sont pas d\'accord : compare avec la carte WINTEM / TEMSI d\'aviation.meteo.fr et garde une marge.</div>' : '<div class="okk">Les 4 modèles sont cohérents sur ce trajet.</div>'}
        <p class="meta">Prévision obtenue à ${hm(new Date())} · données <a href="https://open-meteo.com/" target="_blank" rel="noopener">Open-Meteo.com</a> (CC BY 4.0).</p>`;
      out.innerHTML = ms.res;
    } catch (e) { console.warn('mesure vent', e); out.innerHTML = `<div class="warn">Vent indisponible : ${esc(e.message)}</div>`; }
  }

  // ================================================================ 🌙 Jour / nuit aéronautique
  // Nuit aéronautique (France) : du coucher du soleil + 30 min au lever du soleil - 30 min.
  // même calcul que le briefing (prepavol.js), en millisecondes pour les comparaisons
  const sunMs = (day, la, lo) => { const s = sunTimes(day, la, lo); return s && { rise: +s.rise, set: +s.set }; };
  const NB = { s: 41.3, n: 51.3, w: -6.0, e: 9.8 }, STEP = 0.1;
  const nightOverlay = L.imageOverlay('data:image/gif;base64,R0lGODlhAQABAAAAACw=', [[NB.s, NB.w], [NB.n, NB.e]], { opacity: 1, interactive: false, pane: 'maskPane' });
  const termLine = L.layerGroup();
  let nightT = null, playTimer = null;
  const cv = document.createElement('canvas');
  function renderNight() {
    const day = new Date($('#night-date').value + 'T12:00:00');
    if (isNaN(day)) return;
    const mins = +$('#night-t').value;
    const t = new Date(day); t.setHours(0, mins, 0, 0);
    nightT = t;
    const W = Math.round((NB.e - NB.w) / STEP), H = Math.round((NB.n - NB.s) / STEP);
    cv.width = W; cv.height = H;
    const ctx = cv.getContext('2d'), img = ctx.createImageData(W, H), now = t.getTime();
    const mer = (la) => Math.log(Math.tan(Math.PI / 4 + rad(la) / 2)), yN = mer(NB.n), yS = mer(NB.s);
    for (let y = 0; y < H; y++) {
      const la = deg(2 * Math.atan(Math.exp(yN - (y + .5) / H * (yN - yS))) - Math.PI / 2);   // lignes régulières en Mercator (comme la carte)
      for (let x = 0; x < W; x++) {
        const lo = NB.w + (x + .5) * STEP;
        const s = sunMs(t, la, lo);
        let r = 0, g = 0, b = 0, a = 0;
        if (s) {
          const sp = s.set, rp = s.rise;
          // jour J : nuit avant lever-30 et après coucher+30 ; crépuscule entre coucher et +30 (ou -30 avant lever)
          if (now >= sp + 30 * 6e4 || now < rp - 30 * 6e4) { r = 8; g = 14; b = 60; a = 150; }
          else if (now >= sp || now < rp) { r = 255; g = 130; b = 30; a = 110; }
        }
        const i = (y * W + x) * 4; img.data[i] = r; img.data[i + 1] = g; img.data[i + 2] = b; img.data[i + 3] = a;
      }
    }
    ctx.putImageData(img, 0, 0);
    nightOverlay.setUrl(cv.toDataURL());
    // ligne « début de la nuit aéronautique » : pour chaque latitude, longitude où coucher + 30 = t
    termLine.clearLayers();
    const pts = [];
    for (let la = NB.s; la <= NB.n; la += .5) {
      let best = null;
      for (let lo = NB.w; lo <= NB.e; lo += .05) { const s = sunMs(t, la, lo); if (!s) continue; const d = Math.abs(s.set + 30 * 6e4 - now); if (d < 4 * 6e4 && (!best || d < best.d)) best = { lo, d }; }
      if (best) pts.push([la, best.lo]);
    }
    if (pts.length > 3) L.polyline(pts, { color: '#ffd60a', weight: 2.5, dashArray: '8 6', interactive: false, pane: 'outlinePane' }).bindTooltip('Début de la nuit aéronautique', { sticky: true }).addTo(termLine);
    nightLabel();
  }
  function nightLabel() {
    const t = nightT; if (!t) return;
    const utcS = `${pad(t.getUTCHours())}:${pad(t.getUTCMinutes())} UTC`;
    // info à la position du centre de la carte
    const c = map.getCenter(), sc = sunMs(t, c.lat, c.lng);
    $('#night-lbl').innerHTML = `${hm(t)} locale · ${utcS}${sc ? `<br><span class="meta">au centre de la carte : coucher ${hm(new Date(sc.set))}, nuit aéro ${hm(new Date(sc.set + 30 * 6e4))} · jour aéro ${hm(new Date(sc.rise - 30 * 6e4))}</span>` : ''}`;
  }
  function setNight(on) {
    if (on) { nightOverlay.addTo(map); termLine.addTo(map); renderNight(); } else { map.removeLayer(nightOverlay); map.removeLayer(termLine); clearInterval(playTimer); playTimer = null; $('#night-play').textContent = '▶'; }
  }
  const today = new Date();
  $('#night-date').value = `${today.getFullYear()}-${pad(today.getMonth() + 1)}-${pad(today.getDate())}`;
  $('#night-t').value = Math.floor((today.getHours() * 60 + today.getMinutes()) / 5) * 5;
  $('#night-on').addEventListener('change', (e) => setNight(e.target.checked));
  ['#night-date', '#night-t'].forEach((s) => $(s).addEventListener('input', () => { if ($('#night-on').checked) renderNight(); else { $('#night-on').checked = true; setNight(true); } }));
  map.on('moveend', () => { if ($('#night-on').checked) nightLabel(); });   // l'image couvre toute la zone : seule l'info du centre change
  $('#night-now').addEventListener('click', () => {
    const n = new Date(); $('#night-date').value = `${n.getFullYear()}-${pad(n.getMonth() + 1)}-${pad(n.getDate())}`; $('#night-t').value = Math.floor((n.getHours() * 60 + n.getMinutes()) / 5) * 5;
    $('#night-on').checked = true; setNight(true);
  });
  $('#night-play').addEventListener('click', () => {
    if (playTimer) { clearInterval(playTimer); playTimer = null; $('#night-play').textContent = '▶'; return; }
    $('#night-on').checked = true; setNight(true); $('#night-play').textContent = '⏸';
    playTimer = setInterval(() => { const el = $('#night-t'); el.value = (+el.value + 10) % 1440; renderNight(); }, 400);
  });
  // « Mon vol » : positionne la carte de nuit sur l'heure d'arrivée du dernier vol préparé
  window.AWW_setFlightTimes = (dep, eta) => {
    const b = $('#night-flight'); b.hidden = false;
    b.onclick = () => {
      $('#night-date').value = `${eta.getFullYear()}-${pad(eta.getMonth() + 1)}-${pad(eta.getDate())}`;
      $('#night-t').value = Math.round((eta.getHours() * 60 + eta.getMinutes()) / 5) * 5;
      $('#night-on').checked = true; setNight(true);
      const sec = $('#night-on').closest('details'); if (sec) sec.open = true;
    };
    b.title = `Arrivée prévue ${hm(eta)}`;
  };

  // ================================================================ Accueil : salutation, date, soleil au premier terrain favori
  function hello() {
    const el = $('#hello'); if (!el) return;
    const n = new Date(), h = n.getHours();
    const icao = (A.store.get('favs', ['LFBP'])[0]) || 'LFBP', a = A.aptByIcao[icao];
    const s = a && A.sunTimes(n, a.la, a.lo), m = A.metars[icao];
    el.innerHTML = `<b>${h < 5 || h >= 18 ? 'Bonsoir' : h < 12 ? 'Bonjour' : 'Bon après-midi'}</b>
      <span>${n.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })}</span>
      ${s ? `<span>Soleil ${hm(s.rise)} – ${hm(s.set)} à ${esc(icao)} · nuit aéro ${hm(new Date(+s.set + 30 * 6e4))}</span>` : ''}
      <span class="hello-warn">Outil d'aide : la préparation réglementaire reste SOFIA, le SIA et aviation.meteo.fr.</span>
      ${m ? `<span><i class="cat c-${m.fltCat || 'UNK'}">${m.fltCat || '?'}</i> ${m.wdir != null ? `vent ${m.wdir === 'VRB' ? 'variable' : String(m.wdir).padStart(3, '0') + '°'} ${m.wspd} kt${m.wgst ? ' rafales ' + m.wgst : ''}` : ''}</span>` : ''}`;
  }
  hello(); setInterval(hello, 60e3); setTimeout(hello, 3000);
  // tuiles d'accueil et thème
  $('#q-prep').addEventListener('click', () => $('#btn-prep').click());
  $('#q-measure').addEventListener('click', () => $('#btn-measure').click());
  $('#q-where').addEventListener('click', () => (swNew && !window.AWW_PREP ? reloadFirst('#btn-prep') : loadPrep().then(() => { if (!$('#pf-where') || $('#detail').hidden) $('#btn-prep').click(); const w = $('#pf-where'); if (w) { const d = w.closest('details'); if (d) d.open = true; w.scrollIntoView({ block: 'center', behavior: window.AWW_ou ? 'auto' : 'smooth' }); w.click(); } }, () => {})));
  $('#btn-theme').addEventListener('click', () => window.AWW_theme && window.AWW_theme.toggle());

  // ================================================================ tiroir du panneau sur téléphone : réduit / moitié / plein écran (toucher ou glisser la poignée)
  (() => {
    const p = $('#panel'), g = $('#panel-grab'), S = ['sh-min', 'sh-mid', 'sh-full'];
    let st = 1, y0 = null, h0 = 0;
    const set = (k) => { st = Math.max(0, Math.min(2, k)); S.forEach((c, i) => p.classList.toggle(c, i === st)); p.style.height = ''; };
    set(matchMedia('(max-width: 700px)').matches ? 0 : 1); window.AWW_tiroir = set;   // téléphone : la carte d'abord
    g.addEventListener('click', () => set(st === 2 ? 0 : st + 1));
    g.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); g.click(); } });
    g.addEventListener('touchstart', (e) => { y0 = e.touches[0].clientY; h0 = p.getBoundingClientRect().height; p.style.transition = 'none'; }, { passive: true });
    g.addEventListener('touchmove', (e) => { if (y0 == null) return; p.style.height = Math.max(90, h0 + y0 - e.touches[0].clientY) + 'px'; }, { passive: true });
    g.addEventListener('touchend', (e) => {
      if (y0 == null) return; const dy = y0 - e.changedTouches[0].clientY; y0 = null; p.style.transition = '';
      if (Math.abs(dy) < 8) return;   // simple toucher : géré par click
      const r = p.getBoundingClientRect().height / innerHeight; set(r < 0.3 ? 0 : r < 0.68 ? 1 : 2);
    });
  })();

  // ================================================================ 🧹 Effacer les tracés
  $('#btn-clear').addEventListener('click', () => {
    ms.pts = []; ms.res = null; draw(); if (ms.on) setMeasure(false);
    window.dispatchEvent(new Event('aww-clear'));
    A.detail.hidden = true;
  });

  // ================================================================ Affichages préréglés
  const PRESETS = {
    meteo: { metar: 1, apt: 1, camAero: 1, cam: 1, obs: 1, wind: 1, radar: 0, vig: 1, foudre: 0, notam: 0, supaip: 0, asp: 0, siv: 0, zones: 0, rtba: 1, vfr: 0 },   // = affichage d'arrivée
    nav: { metar: 1, apt: 1, camAero: 0, cam: 0, obs: 0, wind: 0, radar: 0, vig: 0, foudre: 0, notam: 1, supaip: 1, asp: 1, siv: 0, zones: 1, rtba: 1, vfr: 1 },
    all: { metar: 1, apt: 1, camAero: 1, cam: 1, obs: 1, wind: 1, radar: 0, vig: 1, foudre: 1, notam: 1, supaip: 1, asp: 1, siv: 1, zones: 1, rtba: 1, vfr: 1 },
  };
  const cbs = () => [...document.querySelectorAll('input[data-layer]')];
  function markPreset() {
    const cur = Object.fromEntries(cbs().map((c) => [c.dataset.layer, c.checked ? 1 : 0]));
    document.querySelectorAll('[data-preset]').forEach((b) => {
      const p = PRESETS[b.dataset.preset];
      b.classList.toggle('on', Object.keys(p).every((k) => !(k in cur) || cur[k] === p[k]));
    });
  }
  document.querySelectorAll('[data-preset]').forEach((b) => b.addEventListener('click', () => {
    const p = PRESETS[b.dataset.preset];
    cbs().forEach((c) => { const v = !!p[c.dataset.layer]; if (c.dataset.layer in p && c.checked !== v) { c.checked = v; c.dispatchEvent(new Event('change')); } });
    markPreset();
  }));
  cbs().forEach((c) => c.addEventListener('change', markPreset));
  markPreset();

  // ================================================================ Adresse du guide
  // guide illustré (guide.html) : adresse du site publié dans l'extension Chrome ou une page hors http (même règle que le lien de partage, prepavol.js) ;
  // sans adresse du site connue, lien relatif (jamais « /guide.html », qui viserait la racine)
  const guideUrl = (ext, proto, live) => ((ext || !/^https?:/.test(proto)) && live ? live.replace(/\/?$/, '/') : '') + 'guide.html';
  console.assert(guideUrl(false, 'https:', 'https://a.io/s') === 'guide.html' && guideUrl(true, 'chrome-extension:', 'https://a.io/s') === 'https://a.io/s/guide.html'
    && guideUrl(false, 'file:', 'https://a.io/s/') === 'https://a.io/s/guide.html' && guideUrl(true, 'chrome-extension:', '') === 'guide.html', 'lien du guide');
  const GUIDE = guideUrl(A.IS_EXT, location.protocol, (window.AWW_CONFIG || {}).liveUrl);
  const guideLink = (txt, cls = '') => `<a${cls ? ` class="${cls}"` : ''} href="${esc(GUIDE)}" target="_blank" rel="noopener">${txt}</a>`;
  // ================================================================ Aide : comment préparer une nav (bouton « ? »)
  const icon = (sel) => { const i = $(sel + ' .ico'); return i ? `<span class="help-ico">${i.outerHTML}</span>` : ''; };
  // ---------- données du pilote (carnet de vol, profils, bras de levier, notes, taxes saisies) : seulement sur l'appareil.
  // Safari efface ce stockage après 7 jours sans visite (sauf site ajouté à l'écran d'accueil) : fichier de sauvegarde + stockage persistant.
  const SKIP_BACKUP = /^aww\.(prep2\.snaps|omcount|prep2\.remindSeen|liaison|camBeau|batterie)$/;   // propre à cet appareil, reconstruit tout seul, ou code qui ouvre mes données sur le serveur : hors de la sauvegarde
  const backupKeys = () => { const k = []; try { for (let i = 0; i < localStorage.length; i++) { const x = localStorage.key(i); if (/^aww\./.test(x) && !SKIP_BACKUP.test(x)) k.push(x); } } catch { /* stockage bloqué */ } return k; };
  window.AWW_backup = () => {
    try {
      const data = Object.fromEntries(backupKeys().map((k) => [k, localStorage.getItem(k)]));
      const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify({ app: 'aero-meteo', v: 1, at: new Date().toISOString(), data })], { type: 'application/json' }));
      a.download = `aero-meteo-mes-donnees-${new Date().toISOString().slice(0, 10)}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
      localStorage.setItem('aww.lastBackup', String(Date.now()));
    } catch (e) { alert('Sauvegarde impossible : ' + e.message); }
  };
  window.AWW_restore = () => {
    const inp = document.createElement('input'); inp.type = 'file'; inp.accept = 'application/json,.json';
    inp.onchange = () => inp.files[0] && inp.files[0].text().then(async (t) => {
      const j = JSON.parse(t);
      if (!j || j.app !== 'aero-meteo' || typeof j.data !== 'object') throw new Error('ce fichier n\'est pas une sauvegarde Aéro Météo');
      const json = (v) => { try { JSON.parse(v); return true; } catch { return false; } };   // le site n'écrit que du JSON : le reste est refusé
      const keys = Object.keys(j.data).filter((k) => /^aww\./.test(k) && typeof j.data[k] === 'string' && json(j.data[k]));
      if (!(await window.AWW_confirm(`Restaurer ${keys.length} éléments du ${new Date(j.at).toLocaleDateString('fr-FR')} ? Les données actuelles du même nom seront remplacées.`))) return;
      keys.forEach((k) => localStorage.setItem(k, j.data[k]));
      alert('Données restaurées : la page va se recharger.'); location.reload();
    }).catch((e) => alert('Restauration impossible : ' + e.message));
    inp.click();
  };
  // stockage persistant : le navigateur ne l'efface plus pour faire de la place (accordé sans question par Chrome, Firefox demande)
  if (navigator.storage && navigator.storage.persist && backupKeys().some((k) => /pilots|arms\.|note/.test(k))) navigator.storage.persisted().then((p) => p || navigator.storage.persist()).catch(() => {});
  function showHelp() {
    A.showPanel('Comment préparer une nav', `
      <div class="row">${guideLink('Guide d\'utilisation illustré', 'btn')} <button class="btn" id="help-news">Nouveautés</button> <button class="btn" id="help-state">État des données</button></div>
      <h4>1. Remplir le formulaire</h4>
      <p>${icon('#btn-prep')} <b>Préparer un vol</b>, puis 3 étapes : <b>Trajet</b> (départ, arrivée, points tournants ; 📍 pour choisir sur la carte), <b>Avion et chargement</b> (immatriculation, masses, carburant), <b>Pilote</b>. Le bouton <b>Calculer la route</b> lance le calcul.</p>
      <h4>2. Lire le briefing</h4>
      <p>L'anneau en haut donne la <b>chance de faire le vol en VFR</b> d'après 51 scénarios météo. En dessous, les onglets <b>Résumé, Météo, Route, Terrains, Radio, Sécurité</b>. Un chiffre orange sur un onglet signale une alerte à lire.</p>
      <h4>3. Regarder la carte heure par heure</h4>
      <p>Le <b>curseur horaire</b> en bas de la carte montre les nuages, la pluie et le vent le long de la route. Fais-le glisser jusqu'à ton heure de passage.</p>
      <h4>4. Emporter les documents</h4>
      <p><b>Briefing PDF + log Excel</b> : le dossier complet et le log de nav du club. <b>Préparer le retour</b> : la route inverse en un clic. <b>Partager</b> : un lien qui rouvre la même préparation.</p>
      <h4>5. Voler sans réseau</h4>
      <p><b>Garder la carte OACI du trajet</b> (dans le briefing) enregistre la carte autour de la route sur l'appareil. Le dernier briefing reste lisible dans ${icon('#btn-hist')} <b>Historique</b>. En vol, choisis le fond « Carte OACI-VFR ».</p>
      <h4>6. Garder mes données</h4>
      <p>Carnet de vol, profils pilotes, bras de levier, notes et taxes saisies restent <b>seulement sur cet appareil</b>. Safari (iPhone, iPad) les efface après 7 jours sans visite, sauf si le site est ajouté à l'écran d'accueil.</p>
      <div class="row"><button class="btn" id="help-backup">Sauvegarder mes données</button> <button class="btn" id="help-restore">Restaurer une sauvegarde</button></div>
      <p class="meta">${(() => { let t = 0; try { t = +localStorage.getItem('aww.lastBackup') || 0; } catch { /* stockage bloqué */ } return t ? `Dernière sauvegarde : ${new Date(t).toLocaleDateString('fr-FR')}.` : 'Aucune sauvegarde faite sur cet appareil.'; })()}</p>
      ${installHtml() ? `<h4>7. Installer l'application</h4><p>Une icône sur l'écran d'accueil, le site en plein écran, utilisable sans réseau ; sur iPhone, les données ne sont plus effacées après 7 jours.</p>${installHtml()}` : ''}
      <h4>Bon à savoir</h4>
      <p>${icon('#btn-measure')} <b>Mesurer</b> : distance, cap et temps de vol entre des points cliqués. <b>Clic droit</b> (ou appui long) sur la carte : les espaces aériens au-dessus.</p>
      <p class="meta">${esc(window.AWW_LOG.omText())}</p>
      <div class="warn">Outil d'aide : la préparation réglementaire reste SOFIA-Briefing, le SIA et aviation.meteo.fr.</div>
      <figure class="sign"><img src="icons/signature.jpg" width="200" height="135" alt="Insigne de Cyprien Agulhon"><figcaption>Conçu et réalisé par <b>Cyprien Agulhon</b></figcaption></figure>`);
    $('#help-news').addEventListener('click', () => showNews());
    $('#help-state').addEventListener('click', dashGo('state'));
    $('#help-backup').addEventListener('click', () => window.AWW_backup());
    $('#help-restore').addEventListener('click', () => window.AWW_restore());
    relieInstall(document);
  }
  function relieInstall(racine) {
    const ib = racine.querySelector('#help-install');
    if (ib) ib.addEventListener('click', async () => {
      const ev = installEvt; if (!ev) return; installEvt = null; ev.prompt();
      const r = await ev.userChoice.catch(() => ({}));
      ib.closest('.row').outerHTML = `<p class="meta">${r.outcome === 'accepted' ? '✔ Installation en cours.' : 'Installation annulée : possible plus tard depuis le menu du navigateur.'}</p>`;
    });
  }
  $('#btn-tour').addEventListener('click', showHelp);
  window.AWW_installer = { html: () => installHtml(), relie: relieInstall };   // écran Moi du nouveau graphisme (redesign/moi.js)

  // ---------- installation comme application (PWA) : invite du navigateur (Android, ordinateur), explications sur iPhone / iPad
  let installEvt = null;
  addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installEvt = e; });
  addEventListener('appinstalled', () => { installEvt = null; });
  function installHtml() {
    if (location.protocol === 'chrome-extension:') return '';
    if (matchMedia('(display-mode: standalone)').matches || navigator.standalone === true) return '<p class="meta">✔ Application installée sur cet appareil.</p>';
    if (installEvt) return '<div class="row"><button class="btn primary" id="help-install">Installer l\'application</button></div>';
    if (/iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)) return '<p>iPhone, iPad (Safari) : bouton <b>Partager</b> puis <b>« Sur l\'écran d\'accueil »</b>.</p>';
    return '<p>Menu du navigateur (⋮) puis <b>« Installer l\'application »</b> ou <b>« Installer Aéro Météo »</b> (Chrome, Edge, Safari sur Mac). Firefox ne sait pas installer un site.</p>';
  }

  // ================================================================ Quoi de neuf (une fois après chaque mise à jour)
  const NEWS = { v: 152, items: [
    'Les rendez-vous du ciel : pleine lune au couchant, éclipses, mer de nuages et neige au couchant autour de ton terrain, avec l\'heure et la direction. Dans Moi, « Me prévenir ».',
    'Perdu ! : le GPS est mort près de ta route. Regarde dehors, touche la carte, et vois de combien tu te trompes. Dans « S\'entraîner sur ce vol » et Aide.',
    'Lire le plafond sur une webcam : la crête dessinée sur l\'image, même cachée, et des sommets d\'altitude connue. Cinq webcams des Pyrénées, dans Météo.',
    'La minute après le décollage : où te poser si le moteur s\'arrête à 300, 500 ou 1 000 ft, sur un plan et en 3D. Dans « S\'entraîner sur ce vol » et « Je pars ».',
    'Ce que ton œil va croire : pente, largeur, nuit, les pièges de l\'arrivée vus de ton siège.',
    'Tes « si… alors » : tes limites écrites avant le vol, relues au bon endroit en vol.',
    'En vol : jusqu\'à quand tu peux faire demi-tour, avec ta vraie position et l\'essence lue aux jauges. Bouton « Terrains ».',
    'Ton territoire : la surface où tu peux encore te poser de jour avec ta réserve. Dans « Les portes qui se ferment ».',
    'La première fois : un terrain jamais visité, ses pièges et l\'arrivée en 3D, en trois minutes.',
    'Les trous noirs : les parties de ta route sans aucune lumière au sol. Dans la Fiche nuit, qui liste aussi de nouveau les autres terrains agréés de nuit.',
    'Tes erreurs de « Cherche l\'erreur » sont rappelées sur ton vrai vol, avec ses chiffres.',
    'Plus simple : les zones de parachutage en une ligne, et les écrans du passé rangés dans « Après le vol » et « Météo passée ».',
    'Carburant : au déroutement, le roulage et la montée sont comptés dès le départ. L\'essence restante affichée est plus basse de quelques litres.',
    'Les portes qui se ferment : jusqu\'à quelle heure tu peux faire demi-tour, ou te poser ailleurs. Dans le résultat de ton vol.',
    'La mémoire du terrain : ta dernière arrivée, ta trace et ta note, quand tu retournes quelque part.',
    'Cherche l\'erreur : une préparation inventée, une seule faute à trouver. Dans Aide, « Pour progresser ».',
    'Sécurité, météo : si tu pars dans les deux heures, le brouillard du METAR rend l\'avis rouge, même sur un petit terrain. Un METAR de plus de 90 minutes n\'est plus utilisé.',
    'Sécurité, zones : les horaires publiés des zones R et D sont lus (R 41 et R 42 à Pau, par exemple), même tout près du départ, et les zones temporaires sont suivies après minuit.',
    'Sécurité, pistes : une piste plus courte que la distance calculée rend l\'avis rouge. Un NOTAM qui ferme une autre piste, ou à une autre heure, ne bloque plus ton vol.',
    'Les jours qui ressemblent à aujourd\'hui : le même ciel les années passées, et l\'heure où il s\'est levé. En bas de Météo, « Mes terrains ».',
    'Remonter le temps : un vrai jour passé, les METAR du départ, et c\'est toi qui décides de partir, d\'attendre ou de renoncer.',
    'La panne au pire moment : après un vol, où une panne t\'aurait laissé le moins de choix, en 3D, et ce que 500 ft de plus changeaient.',
    'Mon avion en vrai : sa vitesse propre et le vent rencontré, mesurés sur tes vols et comparés à ta préparation. Dans Moi, « Mes vols ».',
    'Et si j\'étais parti ? Touche « Je ne pars pas » en bas du résultat : le site regardera ensuite le temps qu\'il a vraiment fait.',
    'Calendrier du ciel : pour chaque terrain, les mois et les heures où le vol à vue est le plus souvent possible, sur cinq ans. Dans Aide, ou par la recherche.',
    'Mes atterrissages : pente, axe et vitesse de chaque finale, revues en 3D, et une course contre le fantôme de tes anciens tours de piste. Dans Moi, « Mes vols ».',
    'Sécurité : un couloir militaire actif sur ta route rend l\'avis rouge, les altitudes par branche sont vérifiées partout, et une zone active sonne toujours en vol.',
    'Carte des possibles : ton temps libre et ton budget, et le site montre où aller et revenir de jour. Dans Préparer, « Temps et budget ».',
    'Vent animé : le vent prévu qui coule sur la carte, à plusieurs altitudes, avec son effet sur ta route.',
    'En vol : le « Copilote » annonce la suite à voix haute. Le prochain espace et sa fréquence, le point, la descente, l\'arrivée.',
    'Page passager : ajoute ce qu\'il va voir. Son téléphone lui dit quoi regarder, même sans réseau.',
    'S\'entraîner sur ce vol : ta route en fichier pour Flight Simulator ou X-Plane.',
    'Survoler la route : les nuages, la visibilité, la pluie et la lumière prévus à ton heure de départ, en 3D.',
    'Après le vol : « Film en 3D » crée une courte vidéo de ton trajet GPS, à envoyer à tes passagers.',
    'Et si ? : deux versions du même vol côte à côte, avec un passager, une autre altitude ou une autre heure.',
    'Page pour ton passager : l\'heure, le lieu, quoi apporter et les règles de sécurité, dans un simple lien.',
    'Vol à blanc, niveau Surprise : panne radio ou terrain fermé, sans prévenir.',
    'Bilan du mois, dans Moi : tes vols, ce qui revient souvent, un point à travailler.',
    '« Ça m\'a gêné », en bas des écrans : dis en un appui ce qui n\'est pas clair.',
    'Accueil : ton vol habituel en un appui, avec ton jour et ton heure. Tu confirmes seulement le chargement et le carburant.',
    'Résultat : « Je ne comprends pas » sous chaque alerte, l\'heure limite de départ avec sa raison, et un plan B de deux terrains, gardé pour le mode en vol (bouton « Terrains »).',
    'Ce qui a changé depuis ta dernière préparation : météo, NOTAM et zones, en trois lignes.',
    'Moi, Réglages : « J\'ai l\'habitude » enlève les conseils, jamais les alertes. « Widget météo » met le temps de ton terrain sur l\'écran de ton iPhone.',
    'Mon vol : cinq étapes toujours au même endroit (Préparer, Vérifier, Je pars, En vol, Après). Celle qui convient à l\'heure de ton vol est en bleu.',
    'Formulaire plus court : trajet et heure, puis l\'avion et le chargement en une ligne. Avant de calculer, le site te demande « C\'est bien ça ? » : lis bien les masses et le carburant.',
    'Une seule recherche, sur l\'Accueil et la Carte : « Biarritz », « carburant », « nuit » ou « fréquence » ouvrent la bonne page.',
    'Carte : huit couches courantes, le reste dans « Plus de couches ». Sur téléphone, une petite bande laisse voir la carte ; « Couches » l\'agrandit.',
    'Moi : quatre onglets. « Me prévenir » réunit toutes les alertes, et tes avions passent avant ceux du club.',
    'Résultat : « Plus » tient en cinq lignes. « Résumé » s\'appelle « Avion », et la radio est avec les terrains.',
    'Nouvel accueil : écris où tu vas, lis ce qui demande ton attention et le temps sur tes terrains, au même endroit. La carte peut rester l\'écran de départ (Moi, Réglages).',
    'Terrains : écris le nom de la ville, une liste te propose les terrains.',
    'L\'aide est derrière le bouton « ? », en haut de chaque écran. La météo détaillée s\'ouvre de l\'accueil.',
    'Résultat plus simple : quoi faire en une phrase, quatre chiffres, puis « Tout le détail ». Le menu « Plus » est rangé, et un mot souligné s\'explique d\'un appui.',
    'Aide : elle commence par « Que veux-tu faire ? ». Un vol d\'exemple est calculé puis expliqué, un conseil s\'affiche une seule fois par écran, et un guide de deux pages est à imprimer.',
    '« Préparer » s\'appelle « Mon vol ». Sous le résultat : s\'entraîner, en vol, après le vol, dans l\'ordre. « Répéter ce vol » s\'appelle « S\'entraîner sur ce vol ».',
    'Carte : trois vues (Météo, Espaces, Tout) ; les couches sont sous « Personnaliser ». Moi : ton profil et tes avions d\'abord, les outils rangés avec une phrase chacun.',
    'Alertes : chacune commence par quoi faire, en gras, avec le texte complet dessous. « Je pars » les montre toutes, une par ligne. Dans Moi, un profil vide tient en un bouton.',
    'En vol : le bouton est maintenant dans la barre, à côté de « Mon vol », et reste visible pendant la préparation.',
    'Reconnaître le terrain : refait en 3D avec la photo de l\'IGN et chaque piste vue en finale, même là où le cap des pistes manquait.',
    'Carte : un bouton pour changer de fond en deux appuis (relief, OACI, photos, cartes IGN…), en haut à droite.',
    'Survoler la route : le nom, la classe et les limites de chaque espace aérien, et celui où tu te trouves.',
    'Montagne : 1 760 cols des Alpes, de Corse, du Massif central, du Jura et des Vosges, à l\'altitude confirmée par l\'IGN. Dans « Vol en montagne », la masse à ne pas dépasser pour garder le taux de montée que tu choisis.',
    'Survoler la route : vue « Panne », les terrains et la zone que tu atteins moteur coupé, relief compris. Et le dernier demi-tour vu du poste de pilotage, depuis « Vol en montagne » et « Vallée et demi-tour ».',
    '« Que fais-tu ici ? » : huit décisions tirées d\'accidents réels en montagne, d\'après le BEA. Dans « Prêt pour la montagne ».',
    'Terrains de montagne : altitude-densité, pente, masse pour décoller et consignes de la VAC, dans « Prêt pour la montagne ». Au-dessus du niveau 115, la préparation dit la classe de l\'espace, massifs compris.',
    'Foehn : la pression mesurée de chaque côté des Pyrénées, dans « Conditions réelles ». En vol : le temps passé au-dessus de 10 000 ft, avec une alerte à 30 minutes sans oxygène.',
    'Prêt pour la montagne : une note de difficulté de 1 à 5 avec ses raisons, l\'équipement à cocher, et la fiche « posé d\'urgence » (191, balise, signaux au sol). Dans « S\'entraîner sur ce vol » et dans « Moi ».',
    'Profil pilote : date de ton dernier vol en montagne. Guide : les 11 règles du vol en montagne, d\'après la DGAC.',
    'En vol en montagne : une alerte 5 minutes avant le relief, avec l\'altitude qu\'il faut et celle que tu auras, et une autre avant le dernier demi-tour.',
    'Bouton « Relief » du mode en vol : montée réelle comparée à la montée prévue, terrains de la vallée rejoints sans crête à passer, et message prêt à lire sur 123.065.',
    'Conditions réelles en montagne : le vent mesuré par les balises autour du passage, comparé à la prévision, et les webcams du trajet rangées par étage. Dans « S\'entraîner sur ce vol », « Conditions réelles ».',
    'Soleil et ombre : l\'heure où la crête cache le soleil au départ, dans la vallée et à l\'arrivée. Et dans « Vol en montagne », le meilleur créneau de la journée.',
    'Câbles : une alerte si une remontée mécanique connue de l\'IGN est trop près de ta route. Sur la carte, couche « Câbles et lignes électriques ». Les slacklines et les câbles agricoles n\'y sont pas.',
    'NOTAM de montagne mis à part : slacklines, câbles, tirs, héliportages, vol libre, rassemblements.',
    'Vol en vallée : le site mesure la place entre les versants et dit si ton demi-tour passe, où est le dernier endroit pour le faire, et où le relief dépasse ton altitude. Jamais vert : « possible, à surveiller » au mieux. Inclinaison réglable, 30° au départ. Dans « S\'entraîner sur ce vol », « Vallée et demi-tour ».',
    'Carte : couche « Relief par rapport à mon altitude ». Rouge : relief à moins de 500 ft sous toi, ou plus haut. Orange : à moins de 1000 ft.',
    'Route de repli par les vallées : si le col est bouché, le site cherche le chemin le plus bas et le garde avec ton vol.',
    'Coupe du vol et PDF : passages étroits en rouge, repère « dernier demi-tour », et une page « Briefing montagne ».',
    'Vues en 3D refaites : photo aérienne sur le vrai relief, ciel et soleil à l\'heure du vol, bâtiments, arbres, vraie piste, avion et tableau de bord. Pour le tour de piste et pour « Survoler la route ».',
    'Tour de piste en 3D lu sur la carte VAC : le côté et la hauteur quand la carte les donne, et le tour complet pour une cinquantaine de cartes, comme Luchon, Peyresourde ou Megève. Les zones à éviter sont en rouge, les départs en violet. Le site écrit toujours ce qui est lu et ce qui est type.',
    'Vol de nuit : le site vérifie maintenant la hauteur réglementaire, 2000 ft au-dessus du relief à moins de 8 km en région accidentée ou montagneuse, 1500 ft ailleurs. Une altitude trop basse donne un verdict rouge.',
    'Parcs nationaux et réserves : 95 zones de l\'AIP avec leur hauteur minimale de survol. Si ta route passe trop bas, le site le dit et donne l\'altitude à tenir.',
    'Altiports : verdict rouge si ton profil n\'indique ni la qualification montagne, ni l\'autorisation d\'accès. À remplir dans « Moi », « Mon profil pilote ».',
    'Montagne : oxygène au-dessus de 10 000 ft, altimètre corrigé quand l\'air est froid ou la pression basse, fréquence montagne 123.065 MHz.',
    'Panne et repli en montagne : un terrain caché derrière une crête n\'est plus compté comme à portée. Les terrains de vallée, comme Luchon, sont maintenant proposés.',
    'Sortie à plusieurs avions : pose la route, l\'heure et les avions, puis envoie à chaque pilote son lien. Chacun prépare son vol, corrige sa ligne et envoie son résultat. Tu vois qui est prêt, l\'ordre d\'arrivée et qui en double un autre. Dans « Moi », « Sortie à plusieurs ».',
    'Retours d\'expérience : après un vol, note en une phrase ce que tu aurais aimé savoir sur ce terrain. Un point d\'attention revient à chaque préparation. Tout reste privé, et tu peux partager une note avec « Mon groupe ».',
    'Briefing à écouter : l\'essentiel en deux minutes environ, puis un chapitre par sujet : météo, NOTAM, terrains, carburant, relief… Les caps et les pistes sont lus chiffre par chiffre, et l\'écran reste allumé.',
    'Altitude de sécurité corrigée : le site lit maintenant tout le relief à 5 NM autour de la route, terrains compris. Avant, un sommet entre deux points lus pouvait manquer : en montagne, l\'altitude affichée était jusqu\'à 1300 ft trop basse (Pau vers Luchon : 9500 ft au lieu de 8300 ft). Refais tes préparations gardées.',
    'Vol en montagne : dans « S\'entraîner sur ce vol », la coupe du passage, le vent sur la crête, les nuages et l\'altitude à tenir, heure par heure. Le site dit si tu arrives côté au vent ou sous le vent.',
    'Cols des Pyrénées : 47 cols, position et altitude contrôlées avec l\'IGN (le col du Portillon était placé 5 km trop à l\'ouest). Un bouton ajoute le col à ta route.',
    'Marge au-dessus des crêtes plus prudente : 2000 ft dès 20 kt de vent (1500 ft avant), et vol déconseillé au-delà de 25 kt (30 kt avant).',
    'Tour de piste en 3D : relief et photo de l\'IGN, piste réelle, circuit du bon côté et arrivée, vus du cockpit, de derrière ou librement. Dans la fiche de chaque terrain et « S\'entraîner sur ce vol ». Si le côté n\'est pas lisible sur la VAC, le site te le demande.',
    'Panne moteur : dans la vue 3D, « Panne » montre à chaque instant la piste et les champs à portée, tout autour du terrain, avec les lignes à haute tension.',
    'Altitude de tour de piste : quand la VAC en donne plusieurs, celle des avions passe en premier. Avant, 24 terrains affichaient celle des hélicoptères ou des ULM (Aix : 900 ft au lieu de 1500 ft).',
    'Pente des pistes : profil en long de 556 pistes (altitudes IGN), dans la fiche du terrain et le résultat. Une pente défavorable allonge les distances ; une pente favorable ne raccourcit rien.',
    'De nuit, les distances déclarées propres à la nuit sont utilisées quand la VAC en publie (Aix-les-Milles).',
    'Ce que change la masse : dans « Performances », la marge de piste avec 30 L, un passager ou des bagages en moins, pour les avions dont le manuel donne un tableau par masse.',
    'Mon avion : ajoute ton avion dans « Moi », « Mes avions », avec les chiffres de son manuel de vol. Il sert ensuite partout : route, carburant, centrage, distances, briefing. Il reste sur ton appareil.',
    'Préparer : une erreur (terrain inconnu, par exemple) s\'affiche au-dessus de « Calculer la route » ; elle restait cachée.',
    'Distances déclarées : le site lit TODA, ASDA et LDA dans la VAC, sens par sens, et compare ton atterrissage à la vraie distance disponible (seuil décalé compris). Elles sont aussi dans la fiche du terrain et le briefing PDF.',
    'Pistes : le calcul prend la piste face au vent, et non plus la plus longue du terrain. En cas de doute, la plus courte est prise et le site le dit.',
    'Expérience récente : la règle affichée est complète (3 décollages, approches et atterrissages en 90 jours, même type ou même classe).',
    'Serveur météo saturé : le site le dit en quelques secondes au lieu de faire attendre.',
    'Guide et PDF refaits, avec un chapitre « Vie privée et sources » : ce qui reste sur ton appareil, ce qui en sort.',
    'Avis du résultat plus sûr : orage, brouillard, moins de 1500 m ou plafond sous 600 ft au TAF du départ ou de l\'arrivée donnent « Ne pas partir ». Sans météo, ou avec des NOTAM, SUP AIP ou SIGMET absents ou trop vieux, l\'avis n\'est plus jamais vert.',
    'Alertes rangées en trois listes dans « Sécurité » : à régler avant de partir, à surveiller, bon à savoir. La dernière (zones de parachutage, plané, QNH…) ne change plus l\'avis.',
    'Le carburant du dégagement compte le vent, et un départ de nuit vérifie que le terrain est agréé.',
    'Avions reçus : FLARM (planeurs) en plus de l\'ADS-B, dans « Couches » et en vol. En vol, un appui sur la pastille « Trafic » les coupe. Toujours partiel et en retard : ce n\'est pas un anticollision.',
    'Site fermé, pour un vol surveillé : alerte si le METAR passe sous tes minimums ou si un SIGMET touche ta route, et point du matin. Règle tout dans « Moi », « Réglage des alertes ».',
    '« Avions autour du terrain » dit aussi si le terrain est animé : décollages et atterrissages reçus aujourd\'hui. « État des services », dans « Aide », montre ce qui marche en ce moment.',
    'Un seul site, avec le nouveau graphisme et les mêmes calculs. L\'ancien est retiré : rien à régler, tes données sont gardées.',
    'Vol de nuit : « Fiche nuit » dans le résultat (lune, horizon, nuages, terrains agréés). Pour emporter des passagers de nuit, un atterrissage de nuit dans les 90 jours est maintenant vérifié : note « Dont de nuit » dans ton carnet.',
    '« Tester l\'appareil et la batterie » dans « Je pars » : GPS, son, voix, écran, notifications, copies sans réseau, et autonomie de la batterie comparée au temps de vol.',
    'Avant de partir : avions reçus autour du terrain (pas un anticollision), et cartes VAC modifiées au dernier cycle, différences entourées.',
    'En vol : alertes parlées à régler, terrains à portée de plané, mode urgence avec le message prêt à lire, et autonomie de la batterie.',
    'Webcams : « Comparer » met l\'image d\'aujourd\'hui à côté de celle que tu as gardée un jour de beau temps, sur ton appareil.',
    'En vol : écran rouge de nuit, et avions de ton groupe s\'ils partagent leur position. Ce n\'est pas un anticollision.',
    'Entre pilotes, dans « Moi » : « Mon groupe » (observations), « Mes appareils » (les mêmes vols partout, chiffrés), relecture par un instructeur, « Préviens-moi quand c\'est volable », « Dis Siri ».',
    '« En vol » (position GPS, alertes d\'espace, carburant), « Prévenir un proche », « S\'entraîner sur ce vol », bilan « Après le vol », petits tutos en vidéo et deux guides PDF dans « Aide ».',
    'Préparation et « Où voler ? » : pour un passage entre 23 h 30 et minuit UTC, la prévision est maintenant celle de minuit. Avant, le vent en altitude pouvait être celui du début de la journée, et d\'autres prévisions manquaient.',
    'Éclairs et radar : l\'heure de l\'image est écrite sur la carte. Une image de plus de 30 minutes n\'est plus montrée : la carte écrit « non disponible, à vérifier ». Une carte vide ne veut pas dire « pas d\'orage ».',
    'Météo de route et « Où voler ? » : une prévision absente ou incomplète n\'est plus jamais « favorable ». Elle compte comme marginale, avec « non prévu, à vérifier ».',
    'Briefing PDF : choisis « Briefing court » (alertes bloquantes, log de nav, carte, météo, NOTAM et SUP AIP, sources) ou « Complet ». La première page du court dit quelles pages emporter.',
    'Voyage : la synthèse du PDF complet ne perd plus de texte quand il y a beaucoup d\'alertes. « Supprimer » efface la nav enregistrée choisie, après confirmation.',
    'Vent des balises : tout est en nœuds. Un trait sans pointe montre d\'où vient le vent, comme pour les METAR, avec la force écrite à côté. Un point seul : direction non indiquée ou vent faible.',
    'Vue satellite et carte sombre : nouvelles images. En France, photos aériennes de l\'IGN ; ailleurs, photo satellite de 2016, précise à 10 m : pistes et bâtiments ont pu changer.',
    'Carburant : le calcul compte toujours au moins la réserve finale minimale, 30 min de jour et 45 min de nuit, même si le réglage est plus bas. S\'il manque du carburant, le verdict passe au rouge.',
    'Carte : la date des NOTAM et des SUP AIP s\'affiche avec les crédits des sources.',
    'Zones interdites (P) : la route les contourne aussi quand un point de sortie en est proche (Pau vers Biarritz évite P 4 Lacq). Si une zone interdite reste traversée, le verdict devient « Ne pas partir en l\'état ».',
    'La carte sombre s\'affiche de nouveau, avec un autre fond.',
    'Briefing PDF : tout ce qui bloque le vol (zone active, carburant, masse, centrage, météo défavorable) est écrit « BLOQUANT : » en gras, en premier et sans coupure, aussi sur la première page d\'un voyage.',
    'Alerte de zone : « survolée » ou « passée dessous » quand on passe à moins de 500 ft de sa limite, au lieu de « traversée ».',
    'Grob G120A D-EPDH : la croisière par défaut est celle du club, 100 kt. Les régimes du manuel restent au choix. La consommation (46 L/h, valeur du manuel) reste à vérifier.',
    'Sur Safari, le zoom de la carte est plus fluide quand beaucoup de couches sont affichées.',
    'Grob G120A : consommations et vitesses de croisière reprises du manuel de vol (53 L/h à 65 %, au lieu de 45).',
    'Verdict : « 2 branches sans altitude possible » s\'écrit correctement, sans parenthèse en trop.',
    'Le guide d\'utilisation illustré est à jour : barre à 7 sections, Météo des terrains, Données, analyse des pistes, synthèse du briefing, coupe verticale et « Où voler ? », avec 40 captures refaites.',
    'Formulaire : si l\'heure choisie est déjà passée, « Aujourd\'hui » propose l\'heure pleine suivante et le dit. Le résumé précise « chargement 90 kg (pilote, passagers, bagages) » et le carburant.',
    '« Où voler ? » se règle directement dans son écran (jour, heure) et affiche une carte lisible par terrain sur téléphone.',
    'Météo des terrains : la frise du TAF a une légende de couleurs (VFR, MVFR, IFR expliqués), se lit au lecteur d\'écran, et la validité du TAF indique le jour.',
    'En thème clair, les interrupteurs sont bleus.',
    'Le bouton « État » de la barre s\'appelle maintenant « Données ». « Quoi de neuf » montre d\'abord les 3 nouveautés récentes, et la visite guidée présente la barre des sections.',
    'Formulaire : case « Avec retour au départ » visible, boutons Aujourd\'hui / Demain / Samedi. Avant le calcul, une ligne montre l\'avion, les masses et le carburant utilisés, et signale ceux qui sont par défaut.',
    'Résultat : durée de vol et durée avec escales séparées, raison du verdict orange, heure locale et heure Z. Un bouton mène à la synthèse du briefing, où les zones de parachutage sont regroupées en une ligne.',
    'Recherche : la touche Entrée ouvre le premier résultat, et le bon terrain arrive en tête.',
    'Préparation : le verdict tient compte du centrage. Hors limites au décollage ou à l\'atterrissage : « Ne pas partir ». Centrage non calculé ou non vérifiable : « À surveiller ».',
    'Vent : le secteur variable des METAR (ex. 240V300) est aussi lu dans les METAR collectés par le site. Le vent traversier « pire cas », la rose des pistes et tes minimums en tiennent compte.',
    'Lisibilité : textes de 11 px minimum, zones de fermeture plus grandes, pastilles d\'état lisibles en thème clair. Sur téléphone, la fiche prend la hauteur de son contenu et la barre du haut montre qu\'elle défile.',
    'METAR et TAF en direct par le relais du site (Cloudflare) au lieu d\'un appel de chaque navigateur à MET Norway : réponses partagées 5 min, et retour automatique à l\'appel direct si le relais ne répond pas.',
    'Une seule liste de 4 modèles (Météo-France, ECMWF, ICON, GFS) pour « Mesurer » et la confiance de la préparation (ECMWF y entre). Onglet Météo du résultat : « Modèles par branche » (vent à l\'altitude, base, pluie de chaque modèle). « Comparer les routes » montre aussi la route préparée, le vent moyen dans l\'axe, la météo de route, les alertes, les NOTAM et SUP AIP.',
    'Coupe verticale : calques à cocher (espaces et zones, nuages et 0 °C, vent, précipitations, observé METAR, météo de route), boutons − / + pour essayer une autre altitude (espaces pénétrés et marge sur le relief recalculés), et sous le curseur l\'origine de chaque valeur (modèle de terrain, SIA, Open-Meteo).',
    'Préparation : « Synthèse du briefing » en haut du résumé, en 5 rubriques (dégradations, vigilance, incertitudes, à vérifier, favorable). Les secteurs dégradés de la route sont regroupés (« de 40 à 65 NM : plafond bas »). Le PDF a une page « Sources et validités » : d\'où vient chaque donnée, quand elle a été émise, jusqu\'à quand elle vaut, et le cycle AIRAC à la date du vol.',
    'La barre des boutons a maintenant 7 sections : Couches (la carte), Terrains (leur météo), Pistes, Profil (vertical), Préparer, Historique (briefings) et État (des données). Les autres boutons restent à leur place.',
    'Nouveau : « État des données » (bouton « ? », ou dans « Météo des terrains ») : cycle AIRAC en vigueur et date du prochain, pour chaque donnée sa fraîcheur et sa fiabilité (dernier essai, ancien cycle AIRAC signalé), et le journal technique des pannes et reprises de la collecte.',
    'Fiche terrain : « Analyse des pistes ». Une rose montre les pistes, le vent, son secteur variable et la meilleure piste ; le tableau donne face, arrière et travers (classique et pire cas, ta limite personnelle). Les pistes de la VAC sont croisées avec OurAirports : vert si les deux sont d\'accord, orange sinon (à vérifier sur la VAC).',
    'Nouveau : « Météo des terrains », un tableau de bord de tes favoris (ou des terrains autour d\'un terrain ou de ta position) : METAR décodé et son âge (vert, orange, rouge), TAF heure par heure avec ses évolutions, heure d\'émission et validité, vent des dernières 24 h, webcam la plus proche avec l\'heure de son image.',
    'Fiabilité : quand le site affiche une copie gardée sur l\'appareil (hors ligne, réseau lent ou serveur météo saturé), il le dit maintenant, avec l\'heure de la copie, sous l\'état des METAR et dans la ligne « Données » de la préparation. Les sources météo sont citées (Open-Meteo, MET Norway, SIA), et les seuils « données anciennes » sont les mêmes partout (data/quality.json).',
    'Vent traversier : le vent traversier démontré de l\'avion (manuel de vol) est donné comme une information, plus comme une limite. Chaque piste montre aussi le pire cas : direction ±10°, secteur variable du METAR (ex. « 200V280 ») et rafales. Seule ta limite personnelle (minimums d\'une fiche terrain) arrête la préparation.',
    '« Où voler ? » marche dès la première fois (départ = ton terrain de l\'accueil) : la liste s\'affiche devant toi, touche un terrain pour préparer le vol, change la durée en un toucher (30 min à 2 h).',
    'Nouveau : un guide d\'utilisation illustré, pour bien débuter. Il explique chaque fonction pas à pas, avec des captures d\'écran sur iPhone et sur Mac. Pour l\'ouvrir : bouton « ? », puis « Guide d\'utilisation illustré ».',
    'Préparation : bouton « 📤 Envoyer vers mon appli » (SDVFR Next, SkyDemon : GPX ; ForeFlight, Garmin Pilot : .fpl ; Mach7 : route copiée). La feuille de partage s\'ouvre si le navigateur le permet, sinon le fichier est téléchargé.',
    'Plus clair : après « Calculer la route », le formulaire se replie en une ligne et le résultat s\'affiche ; options rangées dans « Plus d\'options », messages d\'erreur en clair, visite guidée en 3 étapes, textes plus lisibles, boutons « Supprimer » de l\'historique et de « Mes navs » de nouveau visibles.',
    'Outils : bouton « Assistant IA Info-Pilote », l\'assistant du magazine de la FFA, qui répond à partir de ses articles. Connexion par un lien reçu par e-mail ; vérifier ses réponses dans les textes officiels.',
    'App Mac : la connexion au carnet de vol en ligne marche (la clé API n\'était pas transmise). Dans l\'app, ne clique pas sur le lien reçu par e-mail : clic droit, « Copier le lien », puis colle-le dans le carnet.',
    'Zones temporaires des SUP AIP : les horaires « Horaires d\'été -01h00 » sont décalés d\'une heure pendant l\'heure d\'été (la zone n\'est plus annoncée libre alors qu\'elle est active). Deux SUP cachés à tort (hélistation de Brest, ZRT drone de Coubert) sont de nouveau affichés. Décollage et atterrissage : distances calculées avec l\'altitude-pression quand le QNH est bas (tableaux du manuel à vérifier).',
    'Documents : le log Excel reprend les temps du PDF (avec le vent), le fichier .fpl donne l\'altitude des terrains en mètres et chaque point une seule fois, et le PDF d\'un voyage numérote ses pages par étape.',
    'Audit de sécurité et de fiabilité : un lien de vol partagé garde le « vol local », les charges par escale et ses valeurs (plus de masse négative) ; une arrivée après minuit UTC est bien signalée de nuit ; le vol local a ses alertes (nuit, réserve, masse) ; piste ou tableau de performances inconnus signalés.',
    'Documents : centrage « enveloppe inconnue » au lieu de « OK », réserve météo dans tous les totaux, pages absentes du PDF signalées, classeur Excel valide quelle que soit l\'immatriculation. Carte : « pas d\'avitaillement une partie de l\'année » quand la VAC le dit.',
    'Sécurité : seuls les scripts du site peuvent s\'exécuter, favoris et sauvegardes contrôlés, fenêtres externes coupées du site. Assistant IA : réponse resservie 30 min pour les mêmes messages et message clair quand le quota gratuit du jour est atteint.',
    'Assistant IA en ligne : bouton « Expliquer (IA) » dans les fiches terrain, qui met METAR, TAF et NOTAM en clair. Gratuit, avec un quota par jour ; toujours relire les messages d\'origine.',
    'Trait de la nav plus lisible : magenta cerclé de blanc et de noir (même sur la carte OACI), étiquettes des points courtes et au-dessus du trait, bande météo sous la route, et la route n\'est plus cachée sous le panneau de préparation.',
    'Ouverture encore plus légère : les informations d\'escale (carburant, contacts, vie pratique) arrivent à l\'ouverture d\'une fiche (3 Ko au démarrage au lieu de 160 Ko). Zones P / R / D ou espaces aériens non chargés : signalés sur la carte (« Réessayer ») et en tête du dossier de vol, au lieu d\'une carte silencieusement vide.',
    'Ouverture plus rapide en 4G : la carte ne télécharge plus que les références des NOTAM (8 Ko au lieu de 180 Ko), leur texte arrive à l\'ouverture d\'une fiche ; un téléchargement bloqué abandonne après 25 s et réessaie une fois au lieu d\'attendre sans fin ; « Mon carnet » explique quand la base ne répond pas.',
    'Fiabilité : vent variable (VRB) jamais compté comme vent de face dans les distances de décollage ; METAR et TAF en direct sans rafales ni heures de validité héritées des anciens messages ; plafond ou visibilité inconnus signalés dans les minimums ; « Où voler ? » compte le vent et les 10 min de marge ; variation magnétique inconnue signalée ; « Mon carnet » : connexion par lien e-mail.',
    'Carte plus lisible en vue large (halos et noms des petits terrains au zoom proche) ; fiche terrain plus nette sur iPhone (piste sous la catégorie VFR, boutons deux par ligne, icônes dessinées).',
    '« Mon carnet » : carnet de vol en ligne pour les pilotes invités du club (code e-mail + application d\'authentification), export CSV et suppression en un clic.',
    'Nouveau : bouton « Expliquer (IA) » dans la fiche d\'un terrain : METAR, TAF et NOTAM expliqués en français simple (indicatif, ne remplace pas la préparation du vol).',
    'Mobile iPhone : champs sans zoom automatique, boutons plus faciles à toucher, encoche et barre d\'accueil respectées, nouvelle icône pour l\'écran d\'accueil.',
    'Chargement de la carte plus fluide : moins de blocages au démarrage sur téléphone.',
    'Fiche terrain : tendance du METAR sur 3 h (amélioration / dégradation) et bouton « Comparer » : 2 ou 3 terrains côte à côte (METAR, vent, meilleure piste, TAF, mes minimums, tendance).',
    'Fiabilité : les NOTAM permanents sont de nouveau vus par Claude, et un centrage non calculé s\'affiche en orange au lieu de passer pour bon.',
    'Favoris : si tu as réglé tes minimums personnels, un favori sans METAR est signalé « minimums non vérifiés » dans le bandeau d\'alerte (avant, il restait muet, comme s\'il était bon).',
    'Minimums personnels : tu peux maintenant les régler aussi sur la fiche d\'un terrain sans METAR. Le verdict dit alors « Pas de METAR : minimums non vérifiés » : regarde le TAF et les stations voisines.',
    'Où voler ? : tes minimums personnels (réglés dans la fiche d\'un terrain) sont comparés à la prévision, au milieu de la route (plafond, visibilité) et à l\'arrivée (plafond, visibilité, vent, travers). Un terrain hors de tes minimums est signalé et classé en dernier. C\'est la prévision du modèle, pas le TAF : à vérifier.',
    'Météo : une cinquantaine de terrains (dont Pau) avaient un METAR et un TAF publiés mais absents de la carte. La collecte les demande maintenant un par un : environ 150 METAR et 125 TAF au lieu de 100 et 90.',
    'Minimums personnels : règle une fois ton plafond mini, ta visibilité mini, ton vent maxi et ton travers maxi (dans la fiche d\'un terrain). Chaque fiche dit alors si le terrain est dans tes minimums, et les favoris hors minimums sont signalés.',
    'Fiche terrain : altitude-densité (règles du manuel PPL, en orange quand les performances baissent nettement), lever, coucher et début de la nuit aéronautique au terrain, avec un avertissement quand la nuit aéronautique est en cours.',
    'Favoris : l\'alerte signale aussi une dégradation prévue par le TAF dans les 6 h.',
    'Fiche terrain : frise TAF heure par heure (VFR / MVFR / IFR / LIFR, liseré pour les TEMPO et PROB) pour repérer le bon créneau d\'un coup d\'œil.',
    'Favoris : bandeau d\'alerte quand un favori passe en MVFR ou pire, ou reçoit de nouveaux NOTAM.',
    'NOTAM : un terrain que SOFIA n\'a pas servi est réessayé au bout de 3 h (au lieu de 24 h).',
    'Fiche terrain refaite : conditions en clair (catégorie expliquée, âge du METAR), tuiles vent / visibilité / plafond / QNH, vent dans l\'axe des pistes, fréquences, boutons « Partir d\'ici », « Y aller » et « Carte VAC », raccourcis vers chaque rubrique.',
    'NOTAM : un terrain que SOFIA n\'a pas pu interroger (ou hors France) affiche « NOTAM non récupérés, à vérifier », jamais « aucun NOTAM » (fiche, préparation et briefing PDF).',
    'Préparation : « Calculer la route » en grand, actions rangées. Téléphone : un seul panneau à la fois, comme sur ordinateur.',
    'Nouveau look « cockpit » : carte plein écran, barre d\'icônes à gauche, un seul panneau à la fois (bouton « Couches » pour l\'afficher ou le masquer). Clavier : « / » pour chercher un terrain, Échap pour fermer une fiche.',
    'Installer le site comme une application : aide « ? », rubrique 7 (bouton sur Android et ordinateur, explications sur iPhone). Appui long sur l\'icône : « Préparer un vol ».',
    'SIGMET (orages, givrage fort, turbulence forte) : alerte si l\'un d\'eux touche la route à l\'heure de passage et à l\'altitude prévue. Source aviationweather.gov, à confirmer sur aviation.meteo.fr.',
    'Webcams de la route en images, dans l\'ordre du trajet avec l\'heure de passage (onglet Météo).',
    'Fiche radio : même nombre de personnes à bord que le plan de vol, et lien vers le site de phraséologie pour s\'entraîner.',
    'Sauvegarder / restaurer mes données (carnet de vol, profils, bras de levier, notes) : bouton dans l\'aide « ? » et dans le carnet de vol. Safari efface ces données après 7 jours sans visite.',
    'Avertissement si l\'appareil n\'est pas à l\'heure de Paris (tablette en UTC) : les heures « locales » seraient décalées.',
    'Voyage : un tableau « jour par jour » donne la meilleure heure de départ de chaque étape sur les jours qui viennent.',
    'Horaires des terrains selon le jour : week-end, jours fériés (Pâques, 14 juillet…), pause de midi, « non assuré » ; et la pompe à carburant ouverte ou non à l\'heure d\'arrivée.',
    'Plan B à chaque escale : où dormir, terrains voisins ouverts avec carburant, prochain jour favorable pour repartir.',
    'Règles du voyage d\'après la route : plan de vol, gilets, Corse, région parisienne, nuit, documents à bord.',
    'Si le service météo Open-Meteo est bloqué, la préparation continue avec les prévisions publiées par le site, puis MET Norway.',
    'Le briefing indique l\'âge de chaque donnée (METAR, TAF, NOTAM, SUP AIP, météo de route), en orange si elle est ancienne.',
  ] };
  // les 3 premières nouveautés d'abord, le reste derrière « Voir les autres » (une dizaine de paragraphes cachaient la carte sur téléphone)
  const newsHtml = (items, n = 3) => `<ul class="news">${items.slice(0, n).map((t) => `<li>${esc(t)}</li>`).join('')}</ul>${items.length > n ? `<details class="news-more"><summary>Voir les ${items.length - n} autres nouveautés</summary><ul class="news">${items.slice(n).map((t) => `<li>${esc(t)}</li>`).join('')}</ul></details>` : ''}`;
  console.assert((() => { const h = newsHtml(['a', 'b', 'c', 'd<x>', 'e']); return (h.match(/<li>/g) || []).length === 5 && /Voir les 2 autres/.test(h) && h.indexOf('<details') > h.indexOf('<li>c') && h.includes('d&lt;x&gt;') && !/<details/.test(newsHtml(['a', 'b'])); })(), 'newsHtml');
  function showNews() {
    A.store.set('newsSeen', NEWS.v);
    A.showPanel('Quoi de neuf ?', `${newsHtml(NEWS.items)}
      <div class="row"><button class="btn primary" id="news-help">Comment ça marche ?</button></div>`);
    $('#news-help').addEventListener('click', showHelp);
  }
  window.AWW_aideKit = { version: NEWS.v, guide: GUIDE, nouveautes: () => newsHtml(NEWS.items), points: showHelp, donnees: loadDash };   // écran Aide du nouveau graphisme (redesign/aide.js)
  const firstVisit = !A.store.get('tourDone', 0);
  if (firstVisit) A.store.set('newsSeen', NEWS.v);   // un nouveau venu a l'accueil et ses trois questions (redesign/accueil.js), pas les nouveautés
  if (location.hash.startsWith('#vol=')) { /* lien partagé : on ouvre la préparation, rien d'autre */ }
  else if (!firstVisit && A.store.get('newsSeen', 0) < NEWS.v) setTimeout(() => { if (!document.querySelector('#aww-nav [aria-current]:not([data-rub="carte"])')) showNews(); }, 1500);   // nouveau graphisme : ne ferme pas une rubrique déjà ouverte, montré à la visite suivante
})();
