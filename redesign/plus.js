/* Petits écrans du nouveau graphisme, ouverts à la demande par-dessus la page : AWW_kit.ouvre(nom, données) (shell.js).
   Ici : le cadre commun (titre, Fermer, Échap, focus) et la liste des écrans. Chaque écran est un fichier à part, lu au premier appui. */
(function () {
  const A = window.AWW, K = window.AWW_kit; if (!A || !K) return;
  const { el } = K, lus = {}, pile = [];
  // t : titre ; css : styles à part ; va(corps, données) : dessine, et rend une fonction de fermeture s'il y en a une ; large : prend tout l'écran ; seul : l'écran a déjà son cadre
  const E = {
    listes: { t: 'Mes check-lists', css: 1, va: (z) => { window.AWW_listes(z); } },
    avion: { t: 'Mon avion', css: 1, avant: ['prep'], style: ['suivi'], va: (z, reg, ferme) => { window.AWW_avion(z, reg, ferme); } },
    metar: { t: 'S\'entraîner au METAR', css: 1, va: (z) => { window.AWW_metarJeu(z); } },
    apres: { t: 'Après le vol', css: 1, va: (z, vol) => { window.AWW_apres(z, vol); appris(z, vol); images(z, vol); return () => { if (z.__awwApres) z.__awwApres(); }; } },
    vols: { t: 'Vols suivis par GPS', fichier: 'apres', css: 1, va: (z) => mesVols(z) },
    terrains: { seul: true, css: 1, va: (z, carnet) => { window.AWW_terrains(null, carnet); } },
    apresvol: { t: 'Après le vol : tous mes vols', fichier: '', va: (z, carnet) => menu(z, 'apresvol', carnet) },
    meteopassee: { t: 'Météo passée', fichier: '', va: (z, id) => menu(z, 'meteopassee', id) },
    repeter: { t: 'S\'entraîner sur ce vol', fichier: '', va: (z, trip) => repeter(z, trip) },
    survol: { t: 'Survoler la route', css: 1, large: true, avant: ['decor3d', 'ciel3d'], va: (z, x) => window.AWW_survol(z, x.trip || x, x.vers) },
    tdp: { t: 'Tour de piste en 3D', css: 1, large: true, avant: ['prep', 'survol', 'decor3d', 'piste3d'], style: ['survol'], va: (z, x) => window.AWW_tdp(z, x) },
    montagne: { t: 'Vol en montagne', css: 1, avant: ['prep', 'decor3d'], va: (z, trip) => window.AWW_montagne(z, trip) },
    vallee: { t: 'Vallée et demi-tour', css: 1, avant: ['prep'], va: (z, trip) => window.AWW_vallee(z, trip) },
    reel: { t: 'Conditions réelles', css: 1, avant: ['prep', 'decor3d'], va: (z, trip) => window.AWW_reel(z, trip) },
    pret: { t: 'Prêt pour la montagne', css: 1, avant: ['prep'], va: (z, trip) => window.AWW_pret(z, trip) },
    blanc: { t: 'Vol à blanc', css: 1, va: (z, trip, ferme) => window.AWW_blanc(z, trip, ferme) },
    portes: { t: 'Les portes qui se ferment', css: 1, avant: ['prep', 'minicarte'], style: ['suivi', 'bilan', 'etsi'], va: (z, trip) => window.AWW_portes(z, trip) },
    cherche: { t: 'Cherche l\'erreur', css: 1, style: ['etsi'], va: (z) => window.AWW_cherche(z) },
    perdu: { t: 'Perdu !', css: 1, avant: ['prep', 'decor3d', 'ciel3d', 'survol', 'minicarte'], style: ['survol', 'suivi'], va: (z, trip) => window.AWW_perdu(z, trip) },
    rdv: { t: 'Les rendez-vous du ciel', css: 1, avant: ['prep', 'nuit', 'calendrier'], style: ['suivi', 'calendrier'], va: (z, x) => window.AWW_rdv(z, x) },
    oeil: { t: 'Ce que ton œil va croire', css: 1, avant: ['prep', 'nuit'], style: ['suivi', 'etsi'], va: (z, trip) => { const T = [...new Set(trip.map((b) => b.f.arr))], L = T.filter((i) => i !== trip[0].f.dep); window.AWW_oeil(z, { trip, ids: L.length ? L : T }); } },
    decolle: { t: 'La minute après le décollage', css: 1, avant: ['prep', 'survol', 'piste3d'], style: ['suivi'], va: (z, trip) => window.AWW_decolle(z, trip) },
    sialors: { t: 'Tes « si… alors »', css: 1, style: ['suivi', 'etsi'], va: (z, trip) => window.AWW_sialors(z, trip) },
    premiere: { t: 'La première fois', css: 1, avant: ['prep'], style: ['suivi', 'bilan', 'etsi'], va: (z, trip) => window.AWW_premiere(z, { trip, ids: window.AWW_points.neufs(trip).concat(trip.map((b) => b.f.arr)).filter((i, k, T) => T.indexOf(i) === k) }) },
    memoire: { t: 'La mémoire du terrain', css: 1, avant: ['prep', 'apres', 'atterr'], style: ['suivi', 'bilan', 'etsi'], va: (z, trip) => window.AWW_memoire(z, trip) },
    etsi: { t: 'Et si ?', css: 1, avant: ['prep'], style: ['suivi'], va: (z, trip) => window.AWW_etsi(z, trip) },
    ventvif: { t: 'Vent animé', css: 1, large: true, avant: ['prep', 'minicarte'], va: (z, trip) => window.AWW_ventvif(z, trip) },
    possibles: { t: 'Carte des possibles', large: true, avant: ['prep', 'minicarte'], style: ['ventvif'], va: (z) => window.AWW_possibles(z) },
    simu: { t: 'Voler dans un simulateur', style: ['suivi'], va: (z, trip) => window.AWW_simu(z, trip) },
    passager: { t: 'Page passager', avant: ['prep', 'boite', 'visite'], style: ['suivi', 'relecture'], va: (z, trip) => { window.AWW_passager(z, trip); } },
    gene: { t: 'Ça m\'a gêné', avant: ['boite'], style: ['suivi', 'groupe'], va: (z, x) => { window.AWW_gene(z, x); } },
    bilan: { t: 'Bilan du mois', css: 1, avant: ['apres'], va: (z) => { window.AWW_bilan(z); } },
    atterr: { t: 'Mes atterrissages', css: 1, avant: ['apres'], style: ['bilan'], va: (z) => window.AWW_atterr(z) },
    parti: { t: 'Et si j\'étais parti ?', css: 1, avant: ['prep'], style: ['suivi', 'bilan'], va: (z, trip) => window.AWW_parti(z, trip) },
    jumeaux: { t: 'Les jours qui ressemblent', css: 1, avant: ['calendrier'], style: ['suivi', 'calendrier', 'parti'], va: (z, id) => window.AWW_jumeaux(z, id) },
    remonte: { t: 'Remonter le temps', css: 1, avant: ['calendrier', 'parti', 'jumeaux'], style: ['suivi', 'bilan', 'calendrier', 'parti', 'jumeaux'], va: (z) => window.AWW_remonte(z) },
    calendrier: { t: 'Calendrier du ciel', css: 1, style: ['suivi'], va: (z, id) => window.AWW_calendrier(z, id) },
    allure: { t: 'Mon avion en vrai', css: 1, avant: ['apres'], style: ['suivi', 'bilan'], va: (z) => { window.AWW_allure(z); } },
    pire: { t: 'La panne au pire moment', css: 1, avant: ['prep', 'apres', 'survol', 'piste3d'], style: ['suivi', 'bilan'], va: (z, vol) => window.AWW_pire(z, vol) },
    rejeu: { t: 'Revoir en 3D', fichier: 'tdp', css: 1, large: true, avant: ['prep', 'survol', 'decor3d', 'piste3d'], style: ['survol'], va: (z, x) => window.AWW_tdp(z, x.ap, null, x) },
    cas: { t: 'Que fais-tu ici ?', avant: ['prep', 'examen'], style: ['examen'], va: (z) => window.AWW_cas(z) },
    examen: { t: 'L\'examinateur', css: 1, va: (z, trip) => window.AWW_examen(z, trip) },
    ecoute: { t: 'Écouter le briefing', css: 1, avant: ['prep', 'briefing'], va: (z, trip) => { const b = el('div'), C = window.AWW_briefing(trip); z.append(b); return window.AWW_ecoute(b, C[0].P, C); } },
    rex: { t: 'Retours d\'expérience', css: 1, avant: ['boite', 'groupe'], style: ['suivi', 'groupe'], va: (z, x) => { window.AWW_rex(z, x); } },
    reco: { t: 'Reconnaître le terrain', fichier: 'tdp', css: 1, large: true, avant: ['prep', 'survol', 'decor3d', 'piste3d'], style: ['survol'], va: (z, trip) => window.AWW_tdp(z, trip, butDe(trip)) },
    modeles: { t: 'Trajets habituels', css: 1, va: (z) => { const f = A.store.get('prep2.form', {}); window.AWW_modeles(z, { actuel: f.dep && f.arr ? f : null, ouvrir: K.prepare }); } },
    film: { t: 'Film du vol', css: 1, avant: ['prep', 'decor3d', 'ciel3d', 'survol'], va: (z, d) => window.AWW_film(z, d) },
    souvenir: { t: 'Souvenir du vol', css: 1, va: (z, d) => { window.AWW_souvenir(z, d); } },
    fiabilite: { t: 'La prévision disait vrai ?', css: 1, va: (z) => fiabilite(z) },
    club: { seul: true, css: 1, va: () => club() },
    sejour: { t: 'Rentrer un autre jour', css: 1, va: (z, trip) => window.AWW_sejour(z, trip) },
    photos: { css: 1 },
    tutos: { t: 'Petits tutos', css: 1, va: (z, id) => { window.AWW_tutos(z); if (id) z.querySelector(`[data-tuto="${id}"]`).click(); } },
    exemple: { seul: true, fichier: '', va: () => exemple() },
    // écrans partagés : ils passent tous par la boîte chiffrée (redesign/boite.js)
    liaison: { t: 'Mes appareils', avant: ['boite'], style: ['suivi'], va: (z, x) => { window.AWW_liaison(z, x); } },
    groupe: { t: 'Mon groupe', avant: ['boite'], style: ['suivi', 'groupe'], va: (z, x) => { window.AWW_groupe(z, x); } },
    sortie: { t: 'Sortie à plusieurs', css: 1, avant: ['prep', 'boite'], style: ['suivi', 'groupe', 'relecture'], va: (z, x) => window.AWW_sortie(z, x) },
    relecture: { t: 'Relecture par un instructeur', avant: ['boite'], style: ['suivi', 'relecture'], va: async (z, x) => { await window.AWW_loadPrep(); return window.AWW_relecture(z, x); } },
    forme: { t: 'Suis-je en forme ?', css: 1, va: (z) => { window.AWW_forme(z); } },
    nuit: { t: 'Fiche nuit', css: 1, style: ['suivi'], va: (z, trip) => { window.AWW_nuit(z, trip); } },
    sol: { t: 'Test au sol', css: 1, avant: ['prep', 'copies'], style: ['suivi'], va: (z, x) => window.AWW_sol(z, x) },
    airac: { t: 'VAC modifiées', css: 1, style: ['suivi'], va: (z, x) => window.AWW_airac(z, x) },
    panne: { t: 'Pannes du site', style: ['suivi'], va: (z) => { window.AWW_panne(z); } },
    trafic: { t: 'Avions autour du terrain', css: 1, style: ['suivi'], va: (z, x) => { window.AWW_trafic(z, x); } },
    beau: { t: 'Comparer la webcam', css: 1, style: ['suivi'], va: (z, x) => { window.AWW_beau(z, x); } },
    mesure: { t: 'Lire le plafond sur une webcam', css: 1, style: ['suivi'], va: async (z, x) => { await window.AWW_mesure(z, { ...x, trip: window.AWW_LASTTRIP }); } },
    widget: { t: 'Widget météo', style: ['suivi'], va: (z) => { window.AWW_widget(z); } },
    siri: { t: 'Dis Siri', style: ['suivi'], va: (z) => { window.AWW_siri(z); } },
    volable: { t: 'Préviens-moi quand c\'est volable', avant: ['prep', 'veille', 'alertes'], style: ['suivi', 'groupe'], va: (z) => { window.AWW_volable(z); } },
    alertes: { t: 'Réglage des alertes', avant: ['prep', 'veille'], style: ['suivi', 'groupe'], va: (z) => { window.AWW_alertes(z); } },
    prevenir: { t: 'Me prévenir', fichier: 'volable', avant: ['prep', 'veille', 'alertes'], style: ['suivi', 'groupe'], va: (z) => {   // un seul écran : le vol surveillé, les jours volables, puis les réglages
      const v = A.prep.store.get('veille', null), a = el('div'), b = el('div'), d = el('details', 'p-regl', '<summary>Réglages : quand le site a le droit de sonner</summary>'); d.append(b);
      z.append(el('section', 'p-carte', `<h3>Mon vol surveillé</h3><p>${v && v.dep > Date.now() ? `${A.esc(v.ids.join(', '))}, départ le ${new Date(v.dep).toLocaleString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })}. Pour l'arrêter : ouvre ce vol, puis « Me prévenir ».` : 'Aucun. Prépare un vol, puis « Me prévenir » dans son résultat.'}</p>`), a, d);
      window.AWW_volable(a); window.AWW_alertes(b); } },
    services: { t: 'État des services', avant: ['prep', 'veille'], style: ['suivi', 'groupe'], va: (z) => { window.AWW_services(z); } },
    suivi: { t: 'Prévenir un proche', css: 1, va: (z, route) => { window.AWW_suivi(z, route); } },
  };
  const charge = (nom) => {
    const e = E[nom], f = e.fichier ?? nom; if (!f) return Promise.resolve();
    return (lus[f] = lus[f] || Promise.all([(e.avant || []).reduce((p, n) => p.then(() => (n === 'prep' ? window.AWW_loadPrep() : n === 'copies' ? window.AWW_copies || K.lire('script', 'src', 'redesign/depart.js') : window[`AWW_${n}`] || K.lire('script', 'src', `redesign/${n}.js`))), Promise.resolve()).then(() => K.lire('script', 'src', `redesign/${f}.js`)), e.css && K.style(`redesign/${f}.css`), ...(e.style || []).map((n) => K.style(`redesign/${n}.css`))]).catch((x) => { delete lus[f]; throw x; }));
  };

  function cadre(e) {
    const retour = document.activeElement, box = el('section', `p-cadre aww-ciel${e.large ? ' p-large' : ''}`), corps = el('div', 'p-corps'); let fin = null;
    box.dataset.ciel = 'neutre'; box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-label', e.t);
    box.append(el('header', 'p-tete', `<h2>${A.esc(e.t)}</h2><button type="button" class="p-fermer" aria-label="Fermer ${A.esc(e.t)}">Fermer</button>`), corps);
    if (!e.large && e !== E.gene) { const g = el('button', 'p-gene'); g.type = 'button'; g.append(el('span', '', 'Ça m\'a gêné')); g.addEventListener('click', () => K.ouvre('gene', { ou: e.t })); box.append(g); }
    const ferme = () => { const i = pile.indexOf(me); if (i < 0) return; pile.splice(i, 1); if (typeof fin === 'function') fin(); box.remove(); if (retour && retour.isConnected) retour.focus({ preventScroll: true }); };
    const me = { box, ferme, e }; pile.filter((x) => x.e === e).forEach((x) => x.ferme()); pile.push(me); box.querySelector('.p-fermer').addEventListener('click', ferme); document.body.append(box); box.querySelector('.p-fermer').focus({ preventScroll: true });
    return { corps, ferme, pose: (f) => { fin = f; } };
  }
  window.addEventListener('keydown', (ev) => {   // avant la carte : Échap et Tab restent dans l'écran du dessus
    const h = pile[pile.length - 1]; if (!h || !h.box.getClientRects().length || document.querySelector('dialog[open]')) return;   // caché pendant un vol à blanc
    if (ev.key === 'Escape') { ev.stopImmediatePropagation(); h.ferme(); return; }
    if (ev.key !== 'Tab' || document.querySelector('.t-bulle')) return;   // pendant un tuto, la bulle est hors de l'écran ouvert
    const f = [...h.box.querySelectorAll('button, input, select, textarea, summary, a[href], [tabindex="0"]')].filter((x) => !x.disabled && x.getClientRects().length), i = f.indexOf(document.activeElement);
    if (f.length && (i < 0 || (ev.shiftKey ? i === 0 : i === f.length - 1))) { ev.preventDefault(); f[ev.shiftKey ? f.length - 1 : 0].focus(); }
  }, true);

  K.fermeTout = () => pile.slice().reverse().forEach((x) => x.ferme());
  // ouvre l'écran Préparer avec un trajet donné (vol modèle, retour d'un séjour)
  K.prepare = async (form) => {
    await window.AWW_loadPrep(); K.fermeTout(); window.AWW_PILOTE.redo({ form });
    document.querySelectorAll('#aww-nav [data-rub]').forEach((x) => (x.dataset.rub === 'preparer' ? x.setAttribute('aria-current', 'page') : x.removeAttribute('aria-current')));
  };
  // vol d'exemple : Pau → Biarritz demain à 14 h, avec l'avion et les masses déjà gardés. La saisie de la personne est remise après le calcul
  async function exemple() {
    K.exemple = true; const b = A.store.get('prep2.form', {}), d = new Date(), $ = (s) => document.querySelector(s); d.setDate(d.getDate() + 1); d.setHours(14, 0, 0, 0);
    try {
      await K.prepare({ ...b, dep: 'LFBP', arr: 'LFBZ', ft: 2500, time: d.toLocaleString('sv').replace(' ', 'T').slice(0, 16), stages: '', wps: '', alt: '', legft: '', exit: 'auto', entry: 'auto', rt: false, local: false });
      const vieux = $('#pf-out .r-verdict'); $('#pf-calc').click(); let v = null;
      for (let n = 240; n-- && !v && !$('#detail').hidden;) { await new Promise((r) => setTimeout(r, 250)); v = $('#pf-out .r-verdict'); if (v === vieux) v = null; }
      if (v && !$('#detail').hidden) { v.before(el('p', 'r-exemple', 'Vol d\'exemple : ce n\'est pas le tien.')); await charge('tutos'); window.AWW_tutos.joue('resultat'); }
    } finally { A.store.set('prep2.form', b); K.exemple = false; }
  }
  const nom = (id) => (A.aptByIcao[id] || {}).name || id;

  // résumé lu à voix haute : seulement des valeurs déjà calculées ; ce qui manque est dit
  async function fiabilite(z) {
    let d = null; try { d = await A.getLive('fiabilite.json'); } catch (e) { console.warn('fiabilité', e); }
    if (!d || !d.jours) { z.innerHTML = '<p class="p-vide" role="alert">Pas encore de résultats : le site compare les TAF aux METAR à chaque collecte, reviens dans quelques jours.</p>'; return; }
    window.AWW_fiabilite(z, { etat: d });
  }
  const album = (vol) => `v${vol.trace[0][0]}`;
  K.effacePhotos = async (vol) => { if (!vol || !(vol.trace || []).length || !A.store.get('photos', []).some((p) => p && p.vol === album(vol))) return; await charge('photos'); await window.AWW_photos.efface(album(vol)); };
  // sous le bilan d'un vol : noter ce qu'on a appris à chaque terrain
  function appris(z, vol) {
    const ids = [...new Set(((vol && vol.route) || []).flatMap((b) => [b.arr, b.dep]))].filter((id) => A.aptByIcao[id]); if (!ids.length) return;
    const c = el('section', 'p-carte', `<h3>Qu'as-tu appris ?</h3><p>Une phrase suffit : elle reviendra à ta prochaine préparation vers ce terrain.</p><div class="p-actes">${ids.map((id) => `<button type="button" class="p-bt" data-ad="${A.esc(id)}">Noter ${A.esc(nom(id))}</button>`).join('')}</div>`); z.append(c);
    c.addEventListener('click', (e) => { const b = e.target.closest('[data-ad]'); if (b) K.ouvre('rex', { ad: b.dataset.ad, saisir: true }); });
  }
  // sous le bilan d'un vol : ses photos et l'image souvenir, chargées seulement si on les demande
  function images(z, vol) {
    const T = (vol && vol.trace) || []; if (!T.length) return; charge('allure').then(() => window.AWW_allure.note()).catch((e) => console.warn('avion en vrai', e));
    const c = el('section', 'p-carte', '<h3>Images du vol</h3><div class="p-actes"><button type="button" class="p-bt" data-i="photos">Photos du vol</button><button type="button" class="p-bt" data-i="film">Film en 3D</button><button type="button" class="p-bt" data-i="souvenir">Image souvenir</button><button type="button" class="p-bt" data-i="atterr">Mes atterrissages</button><button type="button" class="p-bt" data-i="pire">La panne au pire moment</button><button type="button" class="p-bt" data-i="allure">Mon avion en vrai</button></div><div class="p-images"></div>'); z.append(c);
    c.addEventListener('click', async (e) => {
      const b = e.target.closest('[data-i]'); if (!b) return;
      if (b.dataset.i === 'photos') { await charge('photos'); window.AWW_photos.montre(c.querySelector('.p-images'), album(vol), T); return; }
      if (/^(atterr|allure)$/.test(b.dataset.i)) { K.ouvre(b.dataset.i); return; } if (b.dataset.i === 'pire') { K.ouvre('pire', vol); return; }
      const R = vol.route || [], ids = R.length ? [R[0].dep, ...R.map((x) => x.arr)] : [], r = window.AWW_apres.analyse(vol);
      K.ouvre(b.dataset.i, { points: R.flatMap((x) => (x.legs || []).slice(0, -1).filter((l) => Array.isArray(l.b)).map((l) => ({ nom: l.to, la: +l.b[0], lo: +l.b[1] }))), titre: ids.length ? ids.map(nom).join(' → ') : 'Mon vol', date: T[0][0], trace: T, distance: `${Math.round(r.distanceNm)} NM`, duree: r.duree ? `${Math.floor(r.duree / 36e5)} h ${String(Math.round(r.duree / 6e4) % 60).padStart(2, '0')}` : null, terrains: [...new Set(ids)].filter((id) => A.aptByIcao[id]).map((id) => ({ nom: nom(id), la: +A.aptByIcao[id].la, lo: +A.aptByIcao[id].lo })) });
    });
  }
  // écran du club : terrains favoris (ou les plus proches de Pau à défaut), webcams à moins de 15 km de ces terrains
  function club() {
    const F = [...(A.favs instanceof Set ? A.favs : Array.isArray(A.favs) ? A.favs : A.store.get('favs', []))].filter((id) => A.aptByIcao[id]), T = F.length ? F : ['LFBP'], C = (A.SOURCES || []).filter((s) => s.t === 'cam' && s.img && T.some((id) => A.distKm(+A.aptByIcao[id].la, +A.aptByIcao[id].lo, s.la, s.lo) < 15)).slice(0, 8);
    window.AWW_club({ terrains: T, webcams: C.map((s) => ({ nom: s.n.replace(/\s*\(.*?\)\s*$/, ''), url: s.img })), metar: (id) => A.metars[id] || null, rafraichir: A.loadMetarTaf });
  }
  // messages radio du vol, ouverts dans le site de phraséologie : tout est dans l'adresse, rien n'est envoyé
  function lienRadio(trip) {
    const M = trip.flatMap((b) => A.prep.radioCard(b)).filter((r) => r[2]).slice(0, 60).map((r) => ({ phase: String(r[0]).slice(0, 120), freq: String(r[1] || 'à vérifier').slice(0, 30), texte: String(r[2]).slice(0, 400) }));
    const t = new TextEncoder().encode(JSON.stringify({ v: 1, titre: `${trip[0].f.dep} vers ${trip[trip.length - 1].f.arr}`, messages: M })); let s = ''; t.forEach((x) => { s += String.fromCharCode(x); });
    return M.length ? `https://cyprien64.github.io/phraseo/#vol=${btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')}` : '';
  }

  // dernier terrain du voyage qui n'est pas celui du départ : pas la maison au retour
  const butDe = (trip) => trip.map((b) => b.f.arr).reverse().find((i) => i !== trip[0].f.dep) || trip[0].f.arr;
  console.assert(butDe([{ f: { dep: 'A', arr: 'B' } }, { f: { dep: 'B', arr: 'A' } }]) === 'B' && butDe([{ f: { dep: 'A', arr: 'A' } }]) === 'A', 'terrain à reconnaître');
  const carte = (id, titre, txt) => `<button type="button" class="p-choix" data-va="${id}"><b>${titre}</b><span>${txt}</span></button>`;
  // deux entrées qui rangent les écrans du passé : ce que tu as volé, et le temps qu'il a fait
  const MENUS = {
    apresvol: [['vols', 'Vols suivis par GPS', 'heures, trace, photos et film de tes derniers vols'], ['atterr', 'Mes atterrissages', 'pente, axe et vitesse de tes finales, course contre ton fantôme'], ['allure', 'Mon avion en vrai', 'sa vraie vitesse et le vent rencontré, d\'après tes vols'], ['bilan', 'Bilan du mois', 'tes vols, ce qui revient, un point à travailler'], ['terrains', 'Terrains visités', 'la carte des terrains où tu t\'es posé'], ['rex', 'Retours d\'expérience', 'ce que tu as appris, terrain par terrain']],
    meteopassee: [['jumeaux', 'Les jours qui ressemblent à aujourd\'hui', 'le même ciel les années passées, et ce qu\'il est devenu'], ['calendrier', 'Calendrier du ciel', 'les mois et les heures où le vol à vue est le plus souvent possible'], ['fiabilite', 'La prévision disait vrai ?', 'les TAF des 60 derniers jours, comparés aux METAR'], ['parti', 'Et si j\'étais parti ?', 'tes vols annulés, comparés au temps qu\'il a vraiment fait'], ['remonte', 'Remonter le temps', 'un vrai jour passé : tu pars, tu attends ou tu renonces']],
  };
  function menu(z, k, x) {
    z.innerHTML = `<div class="p-liste">${MENUS[k].map((m) => carte(...m)).join('')}</div>`;
    z.addEventListener('click', (e) => { const b = e.target.closest('[data-va]'); if (b) K.ouvre(b.dataset.va, /^(jumeaux|calendrier|terrains)$/.test(b.dataset.va) ? x : undefined); });   // x : terrain choisi dans Météo, ou carnet du pilote (Moi)
  }
  console.assert(Object.values(MENUS).flat().every(([id]) => E[id]), 'menus du passé : tous les écrans existent');
  function repeter(z, trip) {
    const autre = trip[0].f.dep !== trip[trip.length - 1].f.arr, radio = lienRadio(trip);
    z.innerHTML = `<div class="p-liste">${carte('survol', 'Survoler la route', 'Le relief, les espaces et tes points, vus du ciel')}${carte('decolle', 'La minute après le décollage', 'Le moteur s\'arrête à 300, 500 ou 1 000 ft : où te poser')}${carte('ventvif', 'Vent animé', 'Le vent prévu sur ta route, à plusieurs altitudes')}${carte('oeil', 'Ce que ton œil va croire', 'Pente, largeur, nuit : les pièges de l\'arrivée, vus de ton siège')}${carte('tdp', 'Tour de piste en 3D', `L'arrivée, le circuit et les champs autour de ${[...new Set(trip.flatMap((b) => [b.f.dep, b.f.arr]))].map(A.esc).join(', ')}`)}${trip.some((b) => b.mountain) ? carte('montagne', 'Vol en montagne', 'Le passage du relief heure par heure, le vent et les cols') : ''}${trip.some((b) => b.vallee || b.mountain) ? carte('vallee', 'Vallée et demi-tour', 'La place pour faire demi-tour, la montée et la route de mauvais temps') + carte('reel', 'Conditions réelles', 'Vent mesuré, webcams, soleil, câbles et NOTAM de montagne') + carte('pret', 'Prêt pour la montagne', 'Difficulté du vol, équipement à emporter, et que faire après un posé d\'urgence') : ''}${carte('perdu', 'Perdu !', 'Le GPS est mort près de ta route : retrouve-toi sur la carte')}${carte('blanc', 'Vol à blanc', 'Joue le vol avec des imprévus, avant de le faire')}${carte('simu', 'Voler dans un simulateur', 'Ta route pour Flight Simulator ou X-Plane')}${carte('examen', 'L\'examinateur', 'Dix questions sur ta propre préparation')}${radio ? `<a class="p-choix" href="${A.esc(radio)}" target="_blank" rel="noopener"><b>Parler à la radio</b><span>Tes messages, fréquence par fréquence, sur le site de phraséologie</span></a>` : ''}${carte('reco', `Reconnaître ${A.esc(butDe(trip))}`, 'Le terrain en 3D avec sa photo, et chaque piste vue en finale')}${carte('ecoute', 'Écouter le briefing', 'Le résumé du vol, lu à voix haute')}${autre ? carte('sejour', 'Rentrer un autre jour', 'Le risque de rester bloqué sur place') : ''}</div>`;
    z.addEventListener('click', (e) => { const b = e.target.closest('[data-va]'); if (b) K.ouvre(b.dataset.va, trip); });
  }
  function mesVols(z) {
    const esc = A.esc, dessine = () => {
      let L; try { L = window.AWW_apres.vols().slice().reverse(); } catch (x) { z.innerHTML = `<p class="p-vide" role="alert">${esc(x.message)}</p>`; return; }
      z.innerHTML = L.length ? `<div class="p-liste">${L.map((v, i) => { const a = window.AWW_apres.analyse(v.vol), R = v.vol.route || [], t = a.dep ?? (a.pts[0] || {}).t; return `<button type="button" class="p-choix" data-n="${i}"><b>${R.length ? esc([R[0].dep, ...R.map((x) => x.arr)].join(' → ')) : 'Vol sans route'}</b><span>${t ? new Date(t).toLocaleString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }) : 'date inconnue'} · ${Math.round(a.distanceNm)} NM</span></button>`; }).join('')}</div><p class="p-mot">Les 15 derniers vols, gardés seulement sur cet appareil.</p>`
        : '<p class="p-vide">Aucun vol enregistré. Lance « En vol » avant de décoller : le trajet se garde tout seul.</p>';
      z.onclick = (e) => { const b = e.target.closest('[data-n]'); if (b) K.ouvre('apres', L[+b.dataset.n].vol).then(() => { const o = new MutationObserver(() => { if (z.isConnected && pile.length && pile[pile.length - 1].box.contains(z)) { o.disconnect(); dessine(); } }); o.observe(document.body, { childList: true }); }); };   // retour du bilan : le vol a pu être supprimé
    };
    dessine();
  }

  // discret : ne montre rien ; rend ce que l'écran prépare pour le mode en vol (suivi par un proche, avions du groupe), ou lance son travail de fond (mes appareils, observations) ; donne : rend l'écran lui-même, pour lire ses données
  window.AWW_plus = async (nom, x) => {
    const e = E[nom]; if (!e) throw new Error(`écran inconnu : ${nom}`);
    if (x && x.discret) { if (!A.store.get(nom, null)) return null; await charge(nom); const f = window[`AWW_${nom}`]; return x.donne ? f : nom === 'suivi' ? f.vol() : f.discret(); }
    await charge(nom); if (e.seul) { e.va(null, x); return null; }
    const c = cadre(e); try { c.pose(await e.va(c.corps, x, c.ferme)); } catch (y) { c.ferme(); throw y; }
    return null;
  };
})();
