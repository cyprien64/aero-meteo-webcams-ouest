(function () {
  const A = window.AWW, K = window.AWW_kit;
  if (!A || !K || !A.L) return;
  const { esc } = A, { el } = K, NM = 3440.065, CLE = 'apres.vols', GARDE = 15,   // 15 traces au plus : environ 1 Mo, le navigateur en accepte 5 pour tout le site
    GPX_NS = 'http://www.topografix.com/GPX/1/1';
  const fini = Number.isFinite, $ = (s, r) => r.querySelector(s);

  const coord = (p) => Array.isArray(p) && p[0] != null && p[0] !== '' && p[1] != null && p[1] !== '' && fini(+p[0]) && fini(+p[1]) && Math.abs(+p[0]) <= 90 && Math.abs(+p[1]) <= 180;
  const points = (t) => (Array.isArray(t) ? t : []).filter((p) => Array.isArray(p) && p[0] != null && p[1] != null && p[2] != null && p[4] != null && fini(+p[0]) && coord([p[1], p[2]]) && fini(+p[4]) && +p[4] >= 0)
    .map((p) => ({ t: +p[0], la: +p[1], lo: +p[2], alt: p[3] != null && p[3] !== '' && fini(+p[3]) ? +p[3] : null, gs: +p[4] }));
  const distance = (a, b) => {
    const r = Math.PI / 180, x = (b.la - a.la) * r, y = (b.lo - a.lo) * r, q = Math.sin(x / 2) ** 2 + Math.cos(a.la * r) * Math.cos(b.la * r) * Math.sin(y / 2) ** 2;
    return 2 * NM * Math.asin(Math.sqrt(Math.max(0, Math.min(1, q))));
  };
  function analyse(vol) {
    const pts = points(vol && vol.trace), landings = [], trips = [];
    let distanceNm = 0, maxAlt = null, start = null, bas = null, enVol = false;
    pts.forEach((p, i) => {
      if (p.alt != null && (maxAlt == null || p.alt > maxAlt)) maxAlt = p.alt;
      if (i && p.t - pts[i - 1].t > 0 && p.t - pts[i - 1].t <= 60000) distanceNm += distance(pts[i - 1], p);
      if (i && p.t - pts[i - 1].t > 60000) { start = null; bas = null; }
      if (!enVol && p.gs > 40) {
        start = start && p.t - pts[i - 1]?.t <= 60000 ? start : p;
        if (p.t - start.t >= 20000) { enVol = true; trips.push({ dep: start.t, arr: null }); }
      } else if (!enVol) start = null;
      if (enVol && p.gs < 30) {
        bas = bas && p.t - pts[i - 1]?.t <= 60000 ? bas : p;
        if (p.t - bas.t >= 60000) { landings.push(bas.t); trips[trips.length - 1].arr = bas.t; enVol = false; start = null; bas = null; }
      } else if (enVol) bas = null;
    });
    const duree = trips.reduce((n, x) => n + (x.arr == null ? 0 : x.arr - x.dep), 0);
    return { pts, landings, trips, distanceNm, maxAlt, duree, dep: trips[0] && trips[0].dep, arr: landings.length ? landings[landings.length - 1] : null };
  }
  console.assert((() => {
    const r = analyse({ trace: [[0, 43, 0, 100, 45], [20000, 43, .01, 200, 45], [30000, 43, .02, 250, 20], [90000, 43, .03, null, 20]] });
    return r.dep === 0 && r.landings.length === 1 && r.landings[0] === 30000 && r.duree === 30000 && r.distanceNm > 0 && r.maxAlt === 250
      && analyse({ trace: [] }).dep == null && analyse({ trace: [[0, 91, 0, 0, 50]] }).pts.length === 0;
  })(), 'après : seuils, distance, altitude, trace vide et coordonnées invalides');

  const dateLocale = (t) => {
    const d = new Date(t);
    return `${String(d.getFullYear()).padStart(4, '0')}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  };
  const heure = (t) => {
    if (!fini(t)) return 'non indiqué';
    const d = new Date(t);
    if (!fini(d.getTime())) return 'non indiqué';
    return `${d.toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })} locale · ${d.toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short', timeZone: 'UTC' })} UTC`;
  };
  const hhmm = (ms) => {
    const m = Math.round(ms / 60000);
    return `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')} min`;
  };
  const hash = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return (h >>> 0).toString(36); };
  const idVol = (v, a) => `v-${a.dep ?? a.pts[0]?.t ?? 0}-${a.pts[a.pts.length - 1]?.t ?? 0}-${hash(JSON.stringify([v.route || [], v.trace || []]))}`;
  function lireVols() {
    let raw;
    try { raw = window.localStorage.getItem('aww.' + CLE); } catch { throw new Error('Lecture impossible : vérifie le stockage de cet appareil.'); }
    if (raw === null) return [];
    let v;
    try { v = JSON.parse(raw); } catch { throw new Error('Données du bilan illisibles : elles n’ont pas été modifiées.'); }
    if (!Array.isArray(v)) throw new Error('Données du bilan illisibles : elles n’ont pas été modifiées.');
    const lus = A.store.get(CLE, []);
    if (!Array.isArray(lus) || JSON.stringify(lus) !== raw) throw new Error('Lecture impossible : les données du bilan n’ont pas été modifiées.');
    return lus;
  }
  function ecrireVols(v) {
    A.store.set(CLE, v);
    const relu = lireVols();
    if (JSON.stringify(relu) !== JSON.stringify(v)) throw new Error('Stockage plein ou inaccessible : le bilan n’a pas été enregistré.');
  }
  const legs = (route) => (Array.isArray(route) ? route : []).flatMap((b) => Array.isArray(b && b.legs) ? b.legs : []).filter((l) => l && typeof l === 'object');
  function branche(leg, pts, apres = -1) {
    if (!coord(leg.a) || !coord(leg.b)) return null;
    let i = -1, j = -1, da = 3.01, db = 3.01;
    for (let n = Math.max(0, apres); n < pts.length; n++) {
      const d = distance(pts[n], { la: +leg.a[0], lo: +leg.a[1] });
      if (d < da) { da = d; i = n; }
    }
    if (i < 0 || da > 3) return null;
    for (let n = i + 1; n < pts.length; n++) {
      if (pts[n].t - pts[n - 1].t > 60000) return null;
      const d = distance(pts[n], { la: +leg.b[0], lo: +leg.b[1] });
      if (d < db) { db = d; j = n; }
    }
    return j > i && db <= 3 ? { i, j } : null;
  }
  function planned(leg) {
    if (leg.min != null && leg.min !== '' && fini(+leg.min) && +leg.min >= 0) return +leg.min;
    return leg.dist != null && leg.dist !== '' && leg.gs != null && leg.gs !== '' && fini(+leg.dist) && +leg.dist >= 0 && fini(+leg.gs) && +leg.gs > 0 ? +leg.dist / +leg.gs * 60 : null;
  }
  const ligne = (leg, info, pts) => {
    const t = planned(leg), vrai = info && (pts[info.j].t - pts[info.i].t) / 60000;
    const ecart = fini(t) && fini(vrai) ? ` · écart ${vrai - t >= 0 ? '+' : '−'}${Math.round(Math.abs(vrai - t))} min` : '';
    return `<div class="ap-leg"><b>${esc(leg.from || 'non indiqué')} → ${esc(leg.to || 'non indiqué')}</b><span>Prévu ${t == null ? 'non indiqué' : `${hhmm(t * 60000)}`} · réel ${info ? `${hhmm(vrai * 60000)}${ecart}` : 'non suivie'}</span></div>`;
  };

  function AWW_apres(boite, vol) {
    if (!boite || !boite.appendChild) return;
    const precedent = boite.__awwApres; if (precedent) precedent();
    const calc = analyse(vol || {}), route = Array.isArray(vol && vol.route) ? vol.route : [], id = idVol(vol || {}, calc);
    let enregistre = null, vols = [], erreurSauvegarde = '';
    try {
      vols = lireVols(); enregistre = vols.find((x) => x && x.id === id) || { id, vol: vol || {}, log: false };
      if (!vols.some((x) => x && x.id === id)) vols = [...vols, enregistre].slice(-GARDE);
      else vols = vols.map((x) => x && x.id === id ? { ...x, vol: vol || {} } : x);
      enregistre = vols.find((x) => x && x.id === id);
      ecrireVols(vols);
    } catch (e) { erreurSauvegarde = e.message; enregistre = { id, vol: vol || {}, log: false }; }

    const racine = el('section', 'apres');
    racine.setAttribute('aria-label', 'Bilan après le vol');
    const status = () => $('.ap-status', racine);
    const tableau = () => {
      const decol = calc.dep == null ? 'non indiqué' : heure(calc.dep), atterr = calc.landings.length ? calc.landings.map((t, i) => `Atterrissage ${i + 1} : ${heure(t)}`).join('<br>') : 'aucun atterrissage détecté';
      const heureVol = calc.dep == null ? 'non indiqué' : calc.duree ? hhmm(calc.duree) : 'aucun vol complet mesuré';
      const km = calc.pts.length < 2 ? 'non indiqué' : `${calc.distanceNm.toFixed(1)} NM`;
      const alt = calc.maxAlt == null ? 'non indiqué' : `${Math.round(calc.maxAlt).toLocaleString('fr-FR')} ft`;
      const j = vol && vol.jauges && vol.jauges.L != null && vol.jauges.L !== '' && fini(+vol.jauges.L) && +vol.jauges.L >= 0
        ? `${esc(vol.jauges.L)} L${vol.jauges.t != null && fini(+vol.jauges.t) ? ` · lu ${heure(+vol.jauges.t)}` : ''}` : 'non indiqué';
      const routeHtml = legs(route).map((l) => {
        const info = branche(l, calc.pts, tableau.curseur ?? -1);
        if (info) tableau.curseur = info.j;
        return ligne(l || {}, info, calc.pts);
      }).join('');
      const reminder = 'Si tu as déposé un plan de vol, pense à le clôturer.';
      const msg = calc.dep == null ? '<p class="ap-note">Trace trop courte ou aucun décollage détecté.</p>' : '';
      return `<h2>Après le vol</h2>${msg}<div class="ap-stats">
        <div class="ap-stat"><small>Décollage</small><b>${decol}</b></div>
        <div class="ap-stat"><small>Atterrissages</small><b>${calc.landings.length ? atterr : 'non indiqué'}</b></div>
        <div class="ap-stat"><small>Temps en l’air</small><b>${heureVol}</b></div>
        <div class="ap-stat"><small>Distance GPS</small><b>${km}</b></div>
        <div class="ap-stat"><small>Altitude GPS max.</small><b>${alt}</b></div>
        <div class="ap-stat"><small>Dernière lecture carburant</small><b>${j}</b></div>
      </div><p class="ap-note">Les heures viennent du GPS de l’appareil et ne remplacent pas l’horamètre.</p>
      ${route.length ? `<section class="ap-card"><h3>Prévu et réel</h3>${routeHtml || '<p>Branche non indiquée.</p>'}</section>` : '<section class="ap-card"><h3>Route</h3><p>Aucune route prévue pour ce vol.</p></section>'}
      <section class="ap-card"><h3>Trajet</h3><div class="ap-map" role="img" aria-label="Carte du trajet réel et de la route prévue"></div></section>
      <p class="ap-note">${reminder}</p>
      <section class="ap-card ap-actions"><h3>Garder ou partager</h3>
        <button type="button" class="i-btn i-pri" data-a="carnet">Ajouter à mon carnet</button>
        <button type="button" class="i-btn" data-a="gpx">Exporter la trace</button>
        <button type="button" class="i-btn" data-a="partager">Dire que je suis bien arrivé</button>
        <button type="button" class="i-btn" data-a="supprimer">Supprimer ce vol</button>
        <form class="ap-form" hidden>
          <label>Pilote <input name="nom" maxlength="60" required autocomplete="name"></label>
          <label>Date locale <input name="d" type="date" required></label>
          <label>Atterrissages <input name="n" type="number" min="0" max="99" step="1" required></label>
          <label>Dont de nuit (décollage aussi) <input name="nu" type="number" min="0" max="99" step="1" required></label>
          <label class="ap-check"><input name="i" type="checkbox"> avec instructeur</label>
          <button type="submit" class="i-btn i-pri">Valider l’ajout au carnet</button>
          <button type="button" class="i-btn" data-a="annuler">Annuler</button>
        </form><p class="ap-status" role="status" aria-live="polite"></p>
      </section>
      <p class="ap-note">Trace gardée sur cet appareil. Vérifie tes instruments et ton carnet de vol.</p>`;
    };
    tableau.curseur = -1;
    racine.innerHTML = tableau();
    boite.appendChild(racine);

    let carte = null;
    function dessineCarte() {
      const target = $('.ap-map', racine), t = calc.pts, chemins = [];
      let courant = [];
      t.forEach((p, i) => {
        if (i && p.t - t[i - 1].t > 60000) { if (courant.length > 1) chemins.push(courant); courant = []; }
        courant.push([p.la, p.lo]);
      });
      if (courant.length > 1) chemins.push(courant);
      const prevus = route.flatMap((b) => {
        const l = Array.isArray(b && b.legs) ? b.legs : [], pts = l.length && coord(l[0].a) ? [[+l[0].a[0], +l[0].a[1]]] : [];
        l.forEach((x) => { if (coord(x.b)) pts.push([+x.b[0], +x.b[1]]); });
        return pts.length > 1 ? [pts] : [];
      });
      const tout = [...chemins.flat(), ...prevus.flat()];
      if (!tout.length || !A.L.map || !A.L.polyline) { target.textContent = 'Aucune position GPS à afficher.'; return; }
      try {
        carte = A.L.map(target, { zoomControl: false, attributionControl: false, dragging: false, scrollWheelZoom: false, doubleClickZoom: false, touchZoom: false, boxZoom: false, keyboard: false });
        const style = getComputedStyle(document.documentElement);
        chemins.forEach((c) => A.L.polyline(c, { color: style.getPropertyValue('--aww-bleu').trim() || '#1F6FEB', weight: 4, interactive: false }).addTo(carte));
        prevus.forEach((c) => A.L.polyline(c, { color: style.getPropertyValue('--aww-texte-2').trim() || '#C9D3EA', weight: 3, dashArray: '7 7', interactive: false }).addTo(carte));
        carte.fitBounds(tout, { padding: [12, 12], maxZoom: 11 });
        racine.__carte = carte;
      } catch { target.textContent = 'Carte indisponible sur cet appareil.'; }
    }
    dessineCarte();

    function statut(t) { if (status()) status().textContent = t; }
    function exporte() {
      const segs = []; let s = [];
      calc.pts.forEach((p, i) => {
        if (i && p.t - calc.pts[i - 1].t > 60000) { if (s.length) segs.push(s); s = []; }
        s.push(p);
      });
      if (s.length) segs.push(s);
      if (!calc.pts.length) { statut('Aucune position GPS à exporter.'); return; }
      const trk = segs.map((g) => `<trkseg>${g.map((p) => `<trkpt lat="${p.la}" lon="${p.lo}">${p.alt == null ? '' : `<ele>${(p.alt * .3048).toFixed(2)}</ele>`}<time>${new Date(p.t).toISOString()}</time></trkpt>`).join('')}</trkseg>`).join('');
      const gpx = `<?xml version="1.0" encoding="UTF-8"?><gpx version="1.1" creator="Aéro Météo" xmlns="${GPX_NS}"><metadata><name>Trace du vol</name></metadata><trk><name>Vol enregistré</name>${trk}</trk></gpx>`;
      const url = URL.createObjectURL(new Blob([gpx], { type: 'application/gpx+xml;charset=utf-8' })), a = el('a');
      a.href = url; a.download = 'trace-vol.gpx'; a.hidden = true; racine.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000); statut('Trace exportée au format GPX.');
    }
    async function partage() {
      const text = 'Je suis bien arrivé après mon vol.';
      try {
        if (navigator.share) await navigator.share({ text });
        else if (navigator.clipboard && navigator.clipboard.writeText) await navigator.clipboard.writeText(text);
        else {
          const x = el('textarea'); x.value = text; x.style.position = 'fixed'; x.style.opacity = '0'; racine.appendChild(x); x.select();
          const ok = document.execCommand('copy'); x.remove(); if (!ok) throw new Error('copie impossible');
        }
        statut(navigator.share ? 'Tu peux maintenant partager ce message.' : 'Message copié. Tu peux le coller où tu veux.');
      } catch { statut('Message non partagé. Tu peux réessayer ou le copier toi-même.'); }
    }
    async function supprimer() {
      if (typeof window.AWW_confirm !== 'function') { statut('Confirmation indisponible : le vol n’a pas été supprimé.'); return; }
      if (!await window.AWW_confirm('Supprimer ce vol enregistré sur cet appareil ?')) return;
      try {
        const list = lireVols().filter((x) => x && x.id !== id);
        ecrireVols(list);
        const at = A.store.get('atterr', null); if (at) A.store.set('atterr', { vols: at.vols.filter((x) => x !== id), L: at.L.filter((x) => x.v !== id) });   // ses atterrissages (redesign/atterr.js)
        if (window.AWW_allure) window.AWW_allure.oublie(id);   // ses mesures (redesign/allure.js)
        if (carte) { carte.remove(); carte = null; }
        if (window.AWW_kit.effacePhotos) await window.AWW_kit.effacePhotos(vol);
        racine.innerHTML = '<p role="status">Vol supprimé de cet appareil.</p>';
      } catch (e) { statut(e.message); }
    }
    const piloteInitial = () => {
      const P = A.store.get('prep2.pilots', {}), forme = A.store.get('prep2.form', {});
      return forme.pil && Object.hasOwn(P, forme.pil) ? forme.pil : Object.keys(P)[0] || forme.pil || '';
    };
    const deNuit = (t) => { const p = calc.pts.find((x) => x.t >= t), s = p && A.sunTimes(new Date(t), p.la, p.lo); return !!s && (t > +s.set + 18e5 || t < +s.rise - 18e5); };
    const dateInitiale = dateLocale(calc.dep ?? calc.pts[0]?.t ?? Date.now());
    racine.addEventListener('click', async (e) => {
      const b = e.target.closest('[data-a]'); if (!b) return;
      if (b.dataset.a === 'carnet') {
        if (enregistre && enregistre.log) { statut('Ce vol a déjà été ajouté au carnet.'); return; }
        if (!window.AWW_PILOTE || typeof window.AWW_PILOTE.addLog !== 'function') { statut('Le carnet n’est pas chargé. Réessaie après l’ouverture de la préparation.'); return; }
        const f = $('.ap-form', racine); f.hidden = false;
        f.elements.nom.value = piloteInitial(); f.elements.d.value = dateInitiale; f.elements.n.value = String(calc.landings.length); f.elements.nu.value = String(calc.trips.filter((x) => deNuit(x.dep) && x.arr != null && deNuit(x.arr)).length); f.elements.i.checked = false; f.elements.nom.focus();
      } else if (b.dataset.a === 'annuler') $('.ap-form', racine).hidden = true;
      else if (b.dataset.a === 'gpx') exporte();
      else if (b.dataset.a === 'partager') await partage();
      else if (b.dataset.a === 'supprimer') await supprimer();
    });
    racine.addEventListener('submit', (e) => {
      if (!e.target.matches('.ap-form')) return;
      e.preventDefault();
      const f = e.target, nom = f.elements.nom.value.trim(), d = f.elements.d.value, n = Number(f.elements.n.value), nu = Number(f.elements.nu.value);
      if (!nom || !/^\d{4}-\d\d-\d\d$/.test(d) || !Number.isInteger(n) || n < 0 || n > 99 || !Number.isInteger(nu) || nu < 0 || nu > n) { statut('Vérifie le nom, la date et le nombre d’atterrissages.'); return; }
      try {
        const avant = A.store.get('prep2.pilots', {}), nb = (avant[nom] && Array.isArray(avant[nom].log) ? avant[nom].log.length : 0);
        window.AWW_PILOTE.addLog(nom, { d, n, nu, i: f.elements.i.checked, reg: String((route[0] && (route[0].reg || route[0].f && route[0].f.ac && route[0].f.ac.reg)) || A.store.get('prep2.form', {}).reg || ''), r: route.length ? [route[0].dep, ...route.map((x) => x.arr)].filter(Boolean).join('-') : '' });
        const apres = A.store.get('prep2.pilots', {}), ajoute = apres[nom] && Array.isArray(apres[nom].log) && (apres[nom].log.length > nb || nb >= 300);   // le carnet garde 300 lignes : plein, sa longueur ne change plus
        if (!ajoute) throw new Error('Le carnet n’a pas pu être enregistré. Vérifie l’espace libre sur cet appareil.');
        vols = lireVols().map((x) => x && x.id === id ? { ...x, log: true } : x);
        ecrireVols(vols); enregistre = vols.find((x) => x && x.id === id); f.hidden = true; statut('Vol ajouté au carnet sur cet appareil.');
        const bouton = $('[data-a="carnet"]', racine); if (bouton) bouton.textContent = 'Déjà dans mon carnet';
      } catch (err) { statut(err.message || 'Ajout impossible : vérifie le stockage de cet appareil.'); }
    });
    if (erreurSauvegarde) statut(erreurSauvegarde);
    boite.__awwApres = () => { if (carte) carte.remove(); racine.remove(); };
    if (enregistre.log) { const b = $('[data-a="carnet"]', racine); if (b) b.textContent = 'Déjà dans mon carnet'; }
    return racine;
  }
  Object.assign(AWW_apres, { vols: lireVols, analyse, branche, prevu: planned });
  window.AWW_apres = AWW_apres;
})();
