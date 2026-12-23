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

  const start = () => {
    if (!document.getElementById('map') || typeof MutationObserver === 'undefined') return;   // carte seulement (guide.html charge aussi theme.js) ; pas dans le faux navigateur de tests/test_site.js
    const body = document.body;

    // retour à l'ancien graphisme, toujours accessible : même effet que ?skin=legacy, choix retenu sur l'appareil (aww.skin).
    // Dans l'en-tête du panneau : à sa place dans la page, il ne recouvre aucun repère de la carte (un bouton posé sur la carte en recouvre toujours) ; tabindex 1 : premier appui sur Tab
    const head = $('#panel .brand-txt'), b = el('button'); b.type = 'button'; b.id = 'skin-back'; b.tabIndex = 1; b.textContent = 'Revenir à l\'ancien graphisme';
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
    body.append(nav);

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
    ctl.append(tb, menu); body.append(ctl);

    // vues Météo / Navigation / Tout : en tête des couches, dans le panneau (arborescence 6.1)
    const pre = $('#presets'), firstLayers = $('#panel input[data-layer]');
    if (pre && firstLayers) { const sec = firstLayers.closest('details'); sec.parentNode.insertBefore(pre, sec); }

    // pastille d'état avec l'heure UTC (toujours visible) : symbole + mot, jamais la couleur seule. Un appui ouvre le journal des données.
    const pill = el('button', 'aww-etat aww-pastille'); pill.type = 'button'; pill.id = 'aww-etat'; pill.title = 'État des données : ouvrir le journal';
    const word = el('span', 'aww-etat__mot'), clock = $('#clock');
    pill.append(el('span', 'aww-etat__ico'), word); if (clock) pill.append(clock);
    pill.addEventListener('click', () => { const l = $('#btn-log'); if (l) l.click(); });
    // téléphone : en haut à droite ; iPad et Mac : au bout de la barre des rubriques (en-tête unique)
    const wide = matchMedia('(min-width: 701px)'), placePill = () => (wide.matches ? nav : body).append(pill);
    placePill(); wide.addEventListener('change', placePill);
    const STATES = { ok: ['ok', 'À jour'], verifier: ['verifier', 'À vérifier'], charge: ['', 'Chargement'] };
    const tick = () => {
      // état réel : bandeau de chargement du site (log.js) ; « En panne » n'a pas encore de source sûre, il n'est donc jamais affiché
      const lb = $('#loadbar'), k = !lb || lb.hidden ? 'ok' : lb.classList.contains('has-bad') ? 'verifier' : 'charge';
      if (pill.dataset.etat !== k) { pill.dataset.etat = k; pill.firstChild.innerHTML = STATES[k][0] ? ico(STATES[k][0]) : ''; word.textContent = STATES[k][1]; }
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
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
