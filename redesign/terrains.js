/* Écran « Mes terrains » : aperçu du carnet récent conservé sur cet appareil. */
(function () {
  const A = window.AWW, K = window.AWW_kit;
  if (!A || !K || !A.L || !A.APTS) return;
  const { esc } = A, L = A.L, NM = 3440.065;
  const aujourdhui = (t) => new Date(t - new Date(t).getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const vraieDate = (d) => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d) && Number.isFinite(Date.parse(`${d}T00:00:00Z`)) && new Date(`${d}T00:00:00Z`).toISOString().slice(0, 10) === d;
  const moinsUnAn = (d) => {
    const [y, m, j] = d.split('-').map(Number), yy = y - 1, jour = Math.min(j, new Date(Date.UTC(yy, m + 1, 0)).getUTCDate());
    return `${yy}-${String(m).padStart(2, '0')}-${String(jour).padStart(2, '0')}`;
  };
  const distance = (a, b) => {
    const rad = Math.PI / 180, x = (b.la - a.la) * rad, y = (b.lo - a.lo) * rad, h = Math.sin(x / 2) ** 2 + Math.cos(a.la * rad) * Math.cos(b.la * rad) * Math.sin(y / 2) ** 2;
    return 2 * NM * Math.asin(Math.sqrt(Math.min(1, h)));
  };
  function calcul(log, aeroports, maintenant, periode) {
    const jour = aujourdhui(maintenant), limite = periode === '12m' ? moinsUnAn(jour) : periode === 'annee' ? `${jour.slice(0, 4)}-01-01` : '';
    const index = new Map((Array.isArray(aeroports) ? aeroports : []).filter((a) => a && typeof a.icao === 'string').map((a) => [a.icao, a]));
    const lignes = [], visites = new Map(), invalide = { date: 0, future: 0 };
    if (!Array.isArray(log)) return { vols: [], terrains: [], atterrissages: 0, sansTrajet: 0, oublies: 0, erreur: true, base: null, loin: null };
    for (const e of log) {
      if (!e || !vraieDate(e.d)) { invalide.date++; continue; }
      if (e.d > jour) { invalide.future++; continue; }
      const n = Number(e.n), att = Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
      const route = typeof e.r === 'string' ? e.r.split('-').map((x) => x.trim().toUpperCase()).filter(Boolean) : [];
      const v = { d: e.d, att, route, codes: [...new Set(route)] };
      lignes.push(v);
    }
    const selection = lignes.filter((e) => !limite || e.d >= limite), sansTrajet = selection.filter((e) => !e.route.length).length, atterrissages = selection.reduce((s, e) => s + e.att, 0);
    for (const e of selection) for (const code of e.codes) {
      const t = visites.get(code) || { code, passages: 0, dernier: e.d, aero: index.get(code) || null };
      t.passages++; if (e.d > t.dernier) t.dernier = e.d; visites.set(code, t);
    }
    const terrains = [...visites.values()].sort((a, b) => b.passages - a.passages || a.code.localeCompare(b.code));
    const connus = terrains.filter((t) => t.aero && Number.isFinite(+t.aero.la) && Number.isFinite(+t.aero.lo) && Math.abs(+t.aero.la) <= 90 && Math.abs(+t.aero.lo) <= 180);
    const base = terrains[0] || null;
    const depuis = base && connus.find((t) => t.code === base.code);
    const loin = depuis ? connus.reduce((best, t) => {
      const nm = distance({ la: +depuis.aero.la, lo: +depuis.aero.lo }, { la: +t.aero.la, lo: +t.aero.lo });
      return !best || nm > best.nm ? { ...t, nm } : best;
    }, null) : null;
    return { vols: selection, terrains, atterrissages, sansTrajet, oublies: invalide.date + invalide.future, invalide, erreur: false, base, loin };
  }
  console.assert((() => {
    const a = [{ icao: 'ALFA', name: 'Alpha', la: 43, lo: 0 }, { icao: 'BRAV', name: 'Bravo', la: 43, lo: 1 }];
    const d = calcul([{ d: '2026-01-01', n: 2, r: 'ALFA-BRAV' }, { d: '2026-01-02', n: 1 }, { d: '2027-01-01', n: 5, r: 'ZZZZ' }, { d: 'invalide', n: 4 }], a, Date.parse('2026-06-01T12:00:00Z'), 'tout');
    return d.vols.length === 2 && d.terrains.length === 2 && d.atterrissages === 3 && d.sansTrajet === 1 && d.oublies === 2 && d.terrains[1].code === 'BRAV' && d.loin.nm > 0;
  })(), 'calcul terrains : trajets, vols sans trajet, dates, distance');

  let ecran = null, carte = null, couches = null, parent = null, donnees = [], periode = 'tout', focusRetour = null;
  const afficherDate = (d) => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`;
  const codeAero = (code) => (A.APTS || []).find((a) => a.icao === code);
  const coordonnees = (a) => a && Number.isFinite(+a.la) && Number.isFinite(+a.lo) && Math.abs(+a.la) <= 90 && Math.abs(+a.lo) <= 180;
  const nomAero = (t) => coordonnees(t.aero) ? (t.aero.name || t.code) : 'position inconnue';
  const montrer = (on) => {
    if (on && ecran.hidden) focusRetour = document.activeElement;
    ecran.hidden = !on;
    document.body.classList.toggle('aww-ecran-terrains', on);
    ['#map', '#panel'].forEach((s) => { const x = document.querySelector(s); if (x && !x.contains(ecran)) x.inert = on; });
    if (on) ecran.querySelector('[data-action="fermer"]').focus({ preventScroll: true });
    else if (focusRetour && focusRetour.isConnected) focusRetour.focus({ preventScroll: true });
    if (!on) focusRetour = null;
    if (on && carte) setTimeout(() => {
      if (ecran.hidden) return;
      carte.invalidateSize({ pan: false });
      dessinerCarte(calcul(donnees, A.APTS, Date.now(), periode));
    }, 0);
  };
  const tuile = (titre, valeur, detail) => `<section class="t-stat"><span>${titre}</span><strong>${valeur}</strong>${detail ? `<small>${detail}</small>` : ''}</section>`;
  function dessiner() {
    const d = calcul(donnees, A.APTS, Date.now(), periode);
    const codeBase = d.base && d.base.code, baseTxt = codeBase ? `depuis ${esc(codeBase)}` : 'aucun trajet connu';
    const distTxt = d.loin ? `${Math.round(d.loin.nm)} NM` : 'non calculée';
    const detailDist = d.loin && d.base ? `de ${esc(codeBase)} à ${esc(d.loin.code)}` : '';
    const vols = d.vols.length, liste = d.terrains.length
      ? d.terrains.map((t) => coordonnees(t.aero)
        ? `<button type="button" class="t-ligne" data-code="${esc(t.code)}"><span><b>${esc(t.code)} · ${esc(nomAero(t))}</b><small>${t.passages} passage${t.passages > 1 ? 's' : ''} · dernier : ${afficherDate(t.dernier)}</small></span><span class="t-chevron" aria-hidden="true">›</span></button>`
        : `<div class="t-ligne t-inconnu"><span><b>${esc(t.code)} · position inconnue</b><small>${t.passages} passage${t.passages > 1 ? 's' : ''} · dernier : ${afficherDate(t.dernier)}</small></span></div>`).join('')
      : '<p class="i-note">Aucun terrain dans les vols notés pour cette période.</p>';
    ecran.querySelector('.t-chiffres').innerHTML = `${tuile('Terrains différents', d.terrains.length, '')}${tuile('Vols notés', vols, '')}${tuile('Atterrissages', d.atterrissages, '')}${tuile('Plus loin du terrain le plus fréquent', distTxt, detailDist || baseTxt)}`;
    ecran.querySelector('.t-terrains').innerHTML = liste;
    ecran.querySelector('.t-messages').innerHTML = `${d.erreur ? '<p class="t-alerte" role="alert">Carnet illisible : les données reçues ne sont pas une liste de vols.</p>' : ''}
      ${d.sansTrajet ? `<p class="i-note" role="status">${d.sansTrajet} vol${d.sansTrajet > 1 ? 's' : ''} sans trajet : ${d.sansTrajet > 1 ? 'ils comptent' : 'il compte'} dans les vols et les atterrissages, pas dans les terrains.</p>` : ''}
      <p class="i-note">D'après les vols notés sur cet appareil. Ce n'est pas un carnet de vol officiel.</p>
      ${d.oublies ? `<p class="t-alerte" role="status">${d.oublies} ligne${d.oublies > 1 ? 's' : ''} à date future ou illisible ${d.oublies > 1 ? 'ignorées' : 'ignorée'}.</p>` : ''}`;
    if (!d.erreur) dessinerCarte(d);
  }
  function dessinerCarte(d) {
    if (!carte || !couches) return;
    couches.clearLayers();
    const col = getComputedStyle(ecran).getPropertyValue('--aww-action').trim() || '#4778bc', visites = new Map(d.terrains.filter((t) => t.aero).map((t) => [t.code, t]));
    for (const v of d.vols) {
      let segment = [];
      const tracer = () => { if (segment.length > 1) L.polyline(segment, { color: col, weight: 3, opacity: .8, interactive: false }).addTo(couches); segment = []; };
      for (const code of v.route) {
          const a = codeAero(code);
          if (!coordonnees(a)) { tracer(); continue; }
        segment.push([+a.la, +a.lo]);
      }
      tracer();
    }
    const points = [];
    visites.forEach((t, code) => {
      const a = t.aero, p = [+a.la, +a.lo]; if (!coordonnees(a)) return; points.push(p);
      L.marker(p, { title: `${code} · ${t.passages} passage${t.passages > 1 ? 's' : ''}`, alt: code, keyboard: true, icon: L.divIcon({ className: 't-repere', html: `<span>${esc(code)} · ${t.passages}</span>`, iconSize: [44, 44], iconAnchor: [22, 22] }) }).addTo(couches);
    });
    if (points.length) carte.fitBounds(L.latLngBounds(points), { padding: [40, 40], maxZoom: 8, animate: false });
    else carte.setView([46.6, 2.4], 5, { animate: false });
  }
  function creer(boite) {
    parent = boite && typeof boite.append === 'function' ? boite : document.body;
    ecran = document.createElement('section'); ecran.id = 'aww-ecran-terrains'; ecran.className = 't-ecran aww-ciel'; ecran.dataset.ciel = 'neutre'; ecran.hidden = true; ecran.setAttribute('role', 'dialog'); ecran.setAttribute('aria-modal', 'true'); ecran.setAttribute('aria-labelledby', 't-titre');
    ecran.innerHTML = `<header class="t-entete"><h2 id="t-titre">Terrains visités</h2><button class="i-btn" type="button" data-action="fermer">Fermer</button></header>
      <div class="t-intro"><p>D'après les vols notés sur cet appareil.</p><label for="t-periode">Période</label><select id="t-periode" class="t-periode"><option value="tout">Tout</option><option value="12m">12 derniers mois</option><option value="annee">Année en cours</option></select></div>
      <div class="t-contenu"><div class="t-chiffres"></div><div class="t-grille"><section class="t-carte"><h3>Carte des trajets</h3><div class="t-map" role="region" aria-label="Carte des terrains visités"></div></section><section class="t-carte t-liste"><h3>Terrains visités</h3><div class="t-terrains"></div></section></div><div class="t-messages"></div></div>`;
    parent.append(ecran);
    const cible = ecran.querySelector('.t-map');
    carte = A.L.map(cible, { zoomControl: true, scrollWheelZoom: false, attributionControl: false, zoomSnap: .5 }).setView([46.6, 2.4], 5);
    if (window.BASEMAP) {
      const css = getComputedStyle(document.documentElement), couleur = (k, repl) => css.getPropertyValue(k).trim() || repl;
      const mer = couleur('--aww-carte-mer', '#BAD2EA'), terre = couleur('--aww-carte-plaine', '#EDEDE8'), bord = couleur('--aww-ligne', '#BCCADB');
      L.geoJSON(window.BASEMAP, { interactive: false, smoothFactor: 2, style: (f) => f.properties.k === 'reg'
        ? { color: bord, weight: .8, opacity: .7, fill: false }
        : { color: bord, weight: .4, opacity: .6, fillColor: f.properties.k === 'nb' ? mer : terre, fillOpacity: 1 } }).addTo(carte);
    }
    couches = A.L.layerGroup().addTo(carte);
    ecran.addEventListener('change', (e) => { if (e.target.id === 't-periode') { periode = e.target.value; dessiner(); } });
    ecran.addEventListener('click', (e) => {
      const b = e.target.closest('[data-action], [data-code]');
      if (!b) return;
      if (b.dataset.action === 'fermer') { montrer(false); return; }
      const a = codeAero(b.dataset.code);
      if (coordonnees(a)) { carte.setView([+a.la, +a.lo], Math.max(8, carte.getZoom()), { animate: false }); carte.invalidateSize({ pan: false }); }
    });
    ecran.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') { montrer(false); return; }
      if (e.key !== 'Tab') return;
      const f = [...ecran.querySelectorAll('button:not(:disabled), select:not(:disabled), a[href], [tabindex]:not([tabindex="-1"])')].filter((x) => x.getClientRects().length);
      if (!f.length) return;
      if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f[f.length - 1].focus(); }
      else if (!e.shiftKey && document.activeElement === f[f.length - 1]) { e.preventDefault(); f[0].focus(); }
    });
  }
  window.AWW_terrains = (boite, carnet) => {
    try {
      if (!ecran || (boite && parent !== boite)) { if (ecran) { carte.remove(); ecran.remove(); ecran = carte = couches = null; } creer(boite); }
      donnees = carnet; const select = ecran.querySelector('#t-periode'); select.value = periode; dessiner(); montrer(true);
    } catch (e) {
      console.error('écran Mes terrains', e);
      if (ecran) { const c = ecran.querySelector('.t-contenu'); c.innerHTML = '<p class="t-alerte" role="alert">L’écran « Terrains visités » n’a pas pu lire le carnet ou afficher la carte. Tes données n’ont pas été modifiées.</p>'; montrer(true); }
    }
  };
})();
