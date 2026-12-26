/* Écran club : météo lisible de loin et webcams, autonome pour laisser la carte intacte. */
(function () {
  const A = window.AWW, K = window.AWW_kit;
  if (!A || !K) return;

  function metarFraiche(m, now) {
    if (!m || !Number.isFinite(m.obsTime)) return false;
    const age = now / 1000 - m.obsTime;
    return age >= 0 && age <= 90 * 60;
  }
  function ageMetar(m, now) {
    if (!m) return 'pas de METAR';
    if (!Number.isFinite(m.obsTime)) return 'METAR ancien · heure non indiquée';
    const age = Math.floor((now / 1000 - m.obsTime) / 60);
    const date = new Date(m.obsTime * 1000);
    if (!Number.isFinite(date.getTime())) return 'METAR ancien · heure non indiquée';
    const heure = date.toISOString().slice(11, 16);
    if (age < 0) return `METAR à vérifier · heure future (${heure} UTC)`;
    return !metarFraiche(m, now) ? `METAR ancien · observé ${heure} UTC, il y a ${age} min` : `Observé ${heure} UTC · il y a ${Math.max(0, age)} min`;
  }
  function visibilite(visib) {
    if (visib == null || visib === '') return 'non indiquée';
    if (String(visib).includes('+')) return '≥ 10 km';
    const km = Number.parseFloat(visib) * 1.60934;
    return Number.isFinite(km) ? `${String(Math.round(km * 10) / 10).replace('.', ',')} km` : 'non indiquée';
  }
  function webcamUrl(url, base) {
    if (typeof url !== 'string' || !url.trim()) return '';
    try { const u = new URL(url, base); return /^https?:$/.test(u.protocol) ? u.href : ''; } catch { return ''; }
  }
  function terrainsValides(ids) {
    return [...new Set((Array.isArray(ids) ? ids : []).map((x) => String(x).trim().toUpperCase()).filter((x) => /^[A-Z]{4}$/.test(x)))];
  }
  console.assert(metarFraiche({ obsTime: 1000 }, 1000 * 1000 + 90 * 60 * 1000)
    && !metarFraiche({ obsTime: 1000 }, 1000 * 1000 + 90 * 60 * 1000 + 1)
    && !metarFraiche({ obsTime: 0 }, 90 * 60 * 1000 + 1)
    && ageMetar(null, 0) === 'pas de METAR'
    && /ancien/.test(ageMetar({ obsTime: 1000 }, 1000 * 1000 + 90 * 60 * 1000 + 1))
    && /à vérifier/.test(ageMetar({ obsTime: 1000 }, 999999))
    && visibilite(5) === '8 km' && visibilite('10+') === '≥ 10 km' && visibilite(null) === 'non indiquée'
    && webcamUrl('https://cams.example/image.jpg', 'https://site.example/') === 'https://cams.example/image.jpg'
    && !webcamUrl('javascript:alert(1)', 'https://site.example/')
    && JSON.stringify(terrainsValides(['lfbp', 'LFBP', '<script>', 'LFBO'])) === '["LFBP","LFBO"]',
  'club : METAR frais/ancien, visibilité, adresses et codes de terrain sûrs');

  const { el } = K, esc = A.esc, store = A.store;
  const escTexte = (node, value) => { node.innerHTML = esc(value); };
  let fermerActuel = null;

  window.AWW_club = (options = {}) => {
    if (fermerActuel) fermerActuel();
    const $ = (s, r = root) => r.querySelector(s);
    const terrainsInit = terrainsValides(options.terrains);
    const cams = (Array.isArray(options.webcams) ? options.webcams : []).filter((c) => c && typeof c === 'object')
      .map((c) => ({ nom: String(c.nom || 'Webcam'), url: webcamUrl(c.url, location.href), t: c.t }))
      .filter((c) => c.url);
    const lireStore = (key, def) => store.get('club.' + key, def);
    let selection = terrainsValides(lireStore('terrains', terrainsInit)).filter((icao) => terrainsInit.includes(icao));
    let duree = [15, 30, 60, 120].includes(lireStore('duree', 15)) ? lireStore('duree', 15) : 15;
    let noteStockage = '';
    try {
      for (const [key, type] of [['terrains', 'array'], ['duree', 'number']]) {
        const brut = localStorage.getItem('aww.club.' + key);
        if (brut !== null) {
          const valeur = JSON.parse(brut);
          if ((type === 'array' && (!Array.isArray(valeur) || valeur.some((icao) => !terrainsInit.includes(icao))))
            || (type === 'number' && ![15, 30, 60, 120].includes(valeur))) {
            noteStockage = 'Réglages illisibles. Choisis-les à nouveau puis enregistre.';
          }
        }
      }
    } catch { noteStockage = 'Stockage indisponible ou illisible : tes réglages ne sont pas sauvegardés.'; }

    let page = 0, pause = false, ferme = false, timerPage = 0, timerHeure = 0, timerRafraichir = 0;
    let dernierSucces = 0, echecRafraichir = false, dernierAppel = -Infinity, lock = null, imageActive = null;
    let ageMinute = -1;
    const root = el('section', 'aww-club', `
      <header class="c-entete">
        <div class="c-horloges" aria-label="Heure locale et UTC">
          <div><small>Heure locale</small><time class="c-locale"></time></div>
          <div><small>UTC</small><time class="c-utc"></time></div>
        </div>
        <details class="c-reglages">
          <summary class="i-btn">Réglages</summary>
          <form class="c-form">
            <fieldset><legend>Terrains affichés</legend><div class="c-choix"></div></fieldset>
            <label class="c-duree">Durée d’une page
              <select name="duree"><option value="15">15 secondes</option><option value="30">30 secondes</option><option value="60">1 minute</option><option value="120">2 minutes</option></select>
            </label>
            <button type="submit" class="i-btn i-pri">Enregistrer</button>
            <p class="i-note c-stockage" role="status"></p>
          </form>
        </details>
      </header>
      <p class="c-actualisation" role="status" aria-live="polite"></p>
      <main class="c-page" aria-live="polite"></main>
      <footer class="c-commandes">
        <button type="button" class="i-btn" data-action="precedent" aria-label="Page précédente">Précédente</button>
        <button type="button" class="i-btn i-pri c-pause" data-action="pause" aria-pressed="false">Pause</button>
        <button type="button" class="i-btn" data-action="suivant" aria-label="Page suivante">Suivante</button>
        <button type="button" class="i-btn" data-action="quitter">Quitter</button>
      </footer>`);
    root.id = 'aww-club';
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-modal', 'true');
    root.setAttribute('aria-label', 'Écran du club');
    root.tabIndex = -1;
    const focusRetour = document.activeElement;

    function listePages() {
      return [...selection.map((icao) => ({ type: 'terrain', icao })), ...cams.map((cam) => ({ type: 'webcam', cam }))];
    }
    function libererImage() {
      if (imageActive) {
        imageActive.removeAttribute('src');
        imageActive = null;
      }
    }
    function reglerAge(now) {
      const m = now / 60000 | 0;
      if (m === ageMinute) return;
      ageMinute = m;
      const item = listePages()[page];
      if (!item || item.type !== 'terrain') return;
      const metar = lireMetar(item.icao);
      const age = $('.c-age');
      if (age) {
        escTexte(age, ageMetar(metar, now));
        age.classList.toggle('c-ancien', !metarFraiche(metar, now));
      }
    }
    function horloge() {
      const now = new Date(), local = $('.c-locale'), utc = $('.c-utc');
      if (local) escTexte(local, now.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }));
      if (utc) escTexte(utc, now.toLocaleTimeString('fr-FR', { timeZone: 'UTC', hour: '2-digit', minute: '2-digit' }));
      reglerAge(now.getTime());
      const statut = $('.c-actualisation');
      if (statut) {
        statut.classList.toggle('c-alerte', echecRafraichir);
        const maj = dernierSucces
          ? `Dernière mise à jour réussie : ${new Date(dernierSucces).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}${echecRafraichir ? ' · Échec de la mise à jour' : ''}`
          : echecRafraichir ? 'Mise à jour en échec · aucune mise à jour réussie' : 'Mise à jour en attente';
        statut.innerHTML = esc([maj, noteStockage].filter(Boolean).join(' · '));
      }
    }
    function lireMetar(icao) {
      try { return typeof options.metar === 'function' ? options.metar(icao) : A.metars[icao] || null; } catch { return null; }
    }
    function champsMetar(m, maintenant) {
      if (!m) return { present: false, frais: false, age: 'pas de METAR', vent: 'non indiqué', rafales: 'non indiquées', vis: 'non indiquée', plafond: 'non indiqué', temp: 'non indiquée', qnh: 'non indiqué', brut: '' };
      const c = A.cmpCells ? A.cmpCells(m, '', [], {}, null, maintenant) : null;
      const speed = Number.isFinite(m.wspd) ? m.wspd : null;
      const vent = speed === 0 ? 'calme' : m.wdir === 'VRB' && speed != null ? `variable ${speed} kt`
        : Number.isFinite(m.wdir) && speed != null ? `${String(m.wdir).padStart(3, '0')}° ${speed} kt` : 'non indiqué';
      return {
        present: true, frais: metarFraiche(m, maintenant), age: ageMetar(m, maintenant), vent,
        rafales: Number.isFinite(m.wgst) ? `${m.wgst} kt` : 'non indiquées',
        vis: c ? c.vis : visibilite(m.visib), plafond: c ? c.ceil : 'non indiqué',
        temp: Number.isFinite(m.temp) ? `${m.temp} °C` : 'non indiquée',
        qnh: Number.isFinite(m.altim) ? `${m.altim} hPa` : 'non indiqué',
        brut: String(m.rawOb || ''),
      };
    }
    function meteoTerrain(icao) {
      const m = lireMetar(icao), d = champsMetar(m, Date.now()), a = A.aptByIcao[icao];
      const nom = a && a.name ? ` · ${a.name}` : '';
      const categorie = d.frais && ['VFR', 'MVFR', 'IFR', 'LIFR'].includes(m.fltCat) ? ` c-cat-${m.fltCat}` : '';
      const boite = el('article', `c-carte${d.frais ? '' : ' c-vieux'}`);
      const titre = el('h1', 'c-titre');
      escTexte(titre, icao + nom);
      if (d.frais && categorie) {
        const badge = el('span', `c-categorie${categorie}`);
        escTexte(badge, m.fltCat);
        titre.append(badge);
      }
      boite.append(titre);
      const age = el('p', `c-age${d.frais ? '' : ' c-ancien'}`);
      escTexte(age, d.age);
      boite.append(age);
      const vent = el('div', 'c-vent');
      if (d.frais && Number.isFinite(m.wdir)) vent.innerHTML = K.windSvg(m.wdir, Number(m.wspd) || 0);
      const ventTexte = el('strong', '', '');
      escTexte(ventTexte, d.vent);
      vent.append(ventTexte);
      boite.append(vent);
      const donnees = [['Rafales', d.rafales], ['Visibilité', d.vis], ['Plafond', d.plafond], ['Température', d.temp], ['QNH', d.qnh]];
      const grille = el('dl', 'c-mesures');
      for (const [label, valeur] of donnees) {
        const ligne = el('div', 'c-mesure'), terme = el('dt'), definition = el('dd');
        escTexte(terme, label); escTexte(definition, valeur);
        ligne.append(terme, definition); grille.append(ligne);
      }
      boite.append(grille);
      const brut = el('p', 'c-brut');
      escTexte(brut, d.brut || (d.present ? 'METAR brut non indiqué' : 'pas de METAR'));
      boite.append(brut);
      return boite;
    }
    function webcam(item) {
      const boite = el('article', 'c-carte c-carte-cam'), titre = el('h1', 'c-titre'), figure = el('figure', 'c-figure');
      escTexte(titre, item.cam.nom);
      const img = document.createElement('img');
      img.alt = 'Image de la webcam';
      img.loading = 'eager';
      imageActive = img;
      const note = el('p', 'c-erreur-cam');
      note.hidden = true;
      escTexte(note, 'Webcam indisponible pour le moment.');
      img.addEventListener('error', () => { if (!ferme && imageActive === img) note.hidden = false; }, { once: true });
      img.src = item.cam.url;
      figure.append(img, note);
      boite.append(titre, figure);
      return boite;
    }
    function dessinerPage() {
      libererImage();
      const pages = listePages(), zone = $('.c-page');
      zone.replaceChildren();
      if (!pages.length) {
        const vide = el('article', 'c-carte c-vide'), titre = el('h1', 'c-titre');
        escTexte(titre, 'Aucun terrain ni webcam sélectionné');
        vide.append(titre);
        zone.append(vide);
      } else {
        page = ((page % pages.length) + pages.length) % pages.length;
        const item = pages[page], panneau = item.type === 'terrain' ? meteoTerrain(item.icao) : webcam(item);
        zone.append(panneau);
      }
      $('.c-pause').textContent = pause ? 'Reprendre' : 'Pause';
      $('.c-pause').setAttribute('aria-pressed', String(pause));
      $('.c-page').setAttribute('aria-label', `Page ${pages.length ? page + 1 : 0} sur ${pages.length}`);
      horloge();
    }
    function dessinerReglages() {
      const choix = $('.c-choix');
      choix.replaceChildren();
      for (const icao of terrainsInit) {
        const label = el('label', 'c-case'), input = document.createElement('input'), texte = el('span');
        input.type = 'checkbox'; input.name = 'terrain'; input.value = esc(icao); input.checked = selection.includes(icao);
        escTexte(texte, icao);
        label.append(input, texte); choix.append(label);
      }
      $('.c-form select').value = String(duree);
      escTexte($('.c-stockage'), noteStockage);
    }
    function relancerPage() {
      clearInterval(timerPage);
      timerPage = setInterval(() => {
        if (!ferme && !pause && listePages().length > 1) { page++; dessinerPage(); }
      }, duree * 1000);
    }
    function enregistrer(e) {
      e.preventDefault();
      selection = [...$('.c-choix').querySelectorAll('input:checked')].map((x) => x.value);
      duree = [15, 30, 60, 120].includes(Number($('.c-form select').value)) ? Number($('.c-form select').value) : 15;
      try {
        store.set('club.terrains', selection);
        store.set('club.duree', duree);
        const ok = localStorage.getItem('aww.club.terrains') === JSON.stringify(selection)
          && localStorage.getItem('aww.club.duree') === JSON.stringify(duree);
        noteStockage = ok ? '' : 'Stockage plein ou illisible : tes réglages ne sont pas sauvegardés.';
      } catch { noteStockage = 'Stockage indisponible ou illisible : tes réglages ne sont pas sauvegardés.'; }
      page = 0;
      dessinerReglages(); dessinerPage(); relancerPage();
    }
    function basculerPause() {
      pause = !pause;
      dessinerPage();
    }
    function actualiser() {
      const now = Date.now();
      if (ferme || typeof options.rafraichir !== 'function' || now - dernierAppel < 5 * 60 * 1000) return Promise.resolve();
      clearTimeout(timerRafraichir);
      timerRafraichir = 0;
      dernierAppel = now;
      return Promise.resolve().then(() => options.rafraichir()).then(() => {
        if (ferme) return;
        dernierSucces = Date.now(); echecRafraichir = false;
        dessinerPage();
      }).catch(() => {
        if (ferme) return;
        echecRafraichir = true; horloge();
      }).finally(() => { if (!ferme) planifierRafraichir(); });
    }
    function planifierRafraichir() {
      clearTimeout(timerRafraichir);
      if (ferme || dernierAppel === -Infinity) return;
      timerRafraichir = setTimeout(actualiser, Math.max(0, dernierAppel + 5 * 60 * 1000 - Date.now()));
    }
    function demanderWakeLock() {
      if (ferme || document.hidden || !navigator.wakeLock || typeof navigator.wakeLock.request !== 'function') return;
      Promise.resolve(navigator.wakeLock.request('screen')).then((nouveau) => {
        if (ferme || document.hidden) { nouveau.release().catch(() => {}); return; }
        if (lock && lock !== nouveau) lock.release().catch(() => {});
        lock = nouveau;
        lock.addEventListener('release', () => { if (lock === nouveau) lock = null; });
      }).catch(() => {});
    }
    function retourVisible() {
      if (document.hidden) return;
      demanderWakeLock();
      actualiser();
    }
    function action(e) {
      const bouton = e.target.closest('button[data-action]');
      if (bouton) {
        switch (bouton.dataset.action) {
          case 'precedent': page--; dessinerPage(); break;
          case 'suivant': page++; dessinerPage(); break;
          case 'pause': basculerPause(); break;
          case 'quitter': fermer(); break;
        }
        return;
      }
      if (!e.target.closest('button, input, select, summary, label, details')) basculerPause();
    }
    function clavier(e) {
      if (e.key === 'Escape') { e.preventDefault(); fermer(); return; }
      if (e.key === 'Tab') {
        const cibles = [...root.querySelectorAll('button:not([disabled]), input:not([disabled]), select:not([disabled]), summary')]
          .filter((x) => x.getClientRects().length && !x.closest('[hidden]'));
        if (!cibles.length) { e.preventDefault(); root.focus(); return; }
        const premier = cibles[0], dernier = cibles[cibles.length - 1], actif = document.activeElement;
        if (!root.contains(actif) || (e.shiftKey && (actif === premier || actif === root))) { e.preventDefault(); dernier.focus(); }
        else if (!e.shiftKey && actif === dernier) { e.preventDefault(); premier.focus(); }
        return;
      }
      if (/^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName) || e.target.isContentEditable) return;
      if (e.key === 'ArrowLeft') { e.preventDefault(); page--; dessinerPage(); }
      if (e.key === 'ArrowRight') { e.preventDefault(); page++; dessinerPage(); }
      if (e.key === ' ') { e.preventDefault(); basculerPause(); }
    }
    function fermer() {
      if (ferme) return;
      ferme = true;
      clearInterval(timerPage); clearInterval(timerHeure); clearTimeout(timerRafraichir);
      libererImage();
      root.removeEventListener('click', action);
      root.querySelector('.c-form').removeEventListener('submit', enregistrer);
      document.removeEventListener('keydown', clavier);
      document.removeEventListener('visibilitychange', retourVisible);
      window.removeEventListener('pagehide', fermer);
      if (lock) { lock.release().catch(() => {}); lock = null; }
      if (document.fullscreenElement === root && document.exitFullscreen) document.exitFullscreen().catch(() => {});
      root.remove();
      if (focusRetour && focusRetour.isConnected && focusRetour.focus) focusRetour.focus();
      if (fermerActuel === fermer) fermerActuel = null;
    }

    document.body.append(root);
    dessinerReglages(); dessinerPage(); relancerPage();
    root.addEventListener('click', action);
    root.querySelector('.c-form').addEventListener('submit', enregistrer);
    document.addEventListener('keydown', clavier);
    document.addEventListener('visibilitychange', retourVisible);
    window.addEventListener('pagehide', fermer);
    timerHeure = setInterval(horloge, 60 * 1000);
    fermerActuel = fermer;
    root.focus();
    demanderWakeLock();
    actualiser();
    try { if (root.requestFullscreen) root.requestFullscreen().catch(() => {}); } catch {}
    return { close: fermer };
  };
})();
