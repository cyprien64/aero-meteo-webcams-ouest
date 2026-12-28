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
    apres: { t: 'Après le vol', css: 1, va: (z, vol) => { window.AWW_apres(z, vol); images(z, vol); return () => { if (z.__awwApres) z.__awwApres(); }; } },
    vols: { t: 'Mes vols enregistrés', fichier: 'apres', css: 1, va: (z) => mesVols(z) },
    terrains: { seul: true, css: 1, va: (z, carnet) => { window.AWW_terrains(null, carnet); } },
    repeter: { t: 'Répéter ce vol', fichier: '', va: (z, trip) => repeter(z, trip) },
    survol: { t: 'Survoler la route', css: 1, large: true, va: (z, trip) => window.AWW_survol(z, trip) },
    tdp: { t: 'Tour de piste en 3D', css: 1, large: true, avant: ['prep', 'survol', 'piste3d'], style: ['survol'], va: (z, x) => window.AWW_tdp(z, x) },
    montagne: { t: 'Vol en montagne', css: 1, avant: ['prep'], va: (z, trip) => window.AWW_montagne(z, trip) },
    blanc: { t: 'Vol à blanc', css: 1, va: (z, trip, ferme) => window.AWW_blanc(z, trip, ferme) },
    examen: { t: 'L\'examinateur', css: 1, va: (z, trip) => window.AWW_examen(z, trip) },
    ecoute: { t: 'Écouter le briefing', css: 1, va: (z, trip) => { const b = el('div'); z.append(b); return window.AWW_ecoute(b, phrases(trip)); } },
    reco: { t: 'Reconnaître le terrain', css: 1, va: (z, trip) => reco(z, trip[trip.length - 1].f.arr) },
    modeles: { t: 'Vols modèles', css: 1, va: (z) => { const f = A.store.get('prep2.form', {}); window.AWW_modeles(z, { actuel: f.dep && f.arr ? f : null, ouvrir: K.prepare }); } },
    souvenir: { t: 'Souvenir du vol', css: 1, va: (z, d) => { window.AWW_souvenir(z, d); } },
    fiabilite: { t: 'La prévision disait vrai ?', css: 1, va: (z) => fiabilite(z) },
    club: { seul: true, css: 1, va: () => club() },
    sejour: { t: 'Rentrer un autre jour', css: 1, va: (z, trip) => window.AWW_sejour(z, trip) },
    photos: { css: 1 },
    tutos: { t: 'Petits tutos', css: 1, va: (z) => { window.AWW_tutos(z); } },
    // écrans partagés : ils passent tous par la boîte chiffrée (redesign/boite.js)
    liaison: { t: 'Mes appareils', avant: ['boite'], style: ['suivi'], va: (z, x) => { window.AWW_liaison(z, x); } },
    groupe: { t: 'Mon groupe', avant: ['boite'], style: ['suivi', 'groupe'], va: (z, x) => { window.AWW_groupe(z, x); } },
    relecture: { t: 'Relecture par un instructeur', avant: ['boite'], style: ['suivi', 'relecture'], va: async (z, x) => { await window.AWW_loadPrep(); return window.AWW_relecture(z, x); } },
    forme: { t: 'Suis-je en forme ?', css: 1, va: (z) => { window.AWW_forme(z); } },
    nuit: { t: 'Fiche nuit', style: ['suivi'], va: (z, trip) => { window.AWW_nuit(z, trip); } },
    sol: { t: 'Test au sol', css: 1, avant: ['prep', 'copies'], style: ['suivi'], va: (z, x) => window.AWW_sol(z, x) },
    airac: { t: 'VAC modifiées', css: 1, style: ['suivi'], va: (z, x) => window.AWW_airac(z, x) },
    panne: { t: 'Pannes du site', style: ['suivi'], va: (z) => { window.AWW_panne(z); } },
    trafic: { t: 'Avions autour du terrain', css: 1, style: ['suivi'], va: (z, x) => { window.AWW_trafic(z, x); } },
    beau: { t: 'Comparer la webcam', css: 1, style: ['suivi'], va: (z, x) => { window.AWW_beau(z, x); } },
    siri: { t: 'Dis Siri', style: ['suivi'], va: (z) => { window.AWW_siri(z); } },
    volable: { t: 'Préviens-moi quand c\'est volable', avant: ['prep', 'veille'], style: ['suivi', 'groupe'], va: (z) => { window.AWW_volable(z); } },
    alertes: { t: 'Réglage des alertes', avant: ['prep', 'veille'], style: ['suivi', 'groupe'], va: (z) => { window.AWW_alertes(z); } },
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

  document.addEventListener('click', (e) => { if (e.target.closest('[data-montagne]') && window.AWW_LASTTRIP) K.ouvre('montagne', window.AWW_LASTTRIP); });   // bouton de la rubrique montagne du résultat
  K.fermeTout = () => pile.slice().reverse().forEach((x) => x.ferme());
  // ouvre l'écran Préparer avec un trajet donné (vol modèle, retour d'un séjour)
  K.prepare = async (form) => {
    await window.AWW_loadPrep(); K.fermeTout(); window.AWW_PILOTE.redo({ form });
    document.querySelectorAll('#aww-nav [data-rub]').forEach((x) => (x.dataset.rub === 'preparer' ? x.setAttribute('aria-current', 'page') : x.removeAttribute('aria-current')));
  };
  const nom = (id) => (A.aptByIcao[id] || {}).name || id;

  // résumé lu à voix haute : seulement des valeurs déjà calculées ; ce qui manque est dit
  function phrases(trip) {
    const PV = A.prep, P = [], dit = (t) => PV.utc(t).replace(':', ' h ').replace('Z', ' UTC');
    trip.forEach((b, i) => {
      const f = b.f, V = PV.verdict(b), S = new Map(); b.legs.forEach((l) => (l.airspaces || []).forEach((s) => { if (s.freq && /^(TMA|CTR|CTA|RMZ|TMZ|SIV)/.test(s.kind || '')) S.set(s.call || s.name, String(s.freq).split(' / ')[0]); }));
      P.push(`${trip.length > 1 ? `Étape ${i + 1}. ` : ''}Vol de ${nom(f.dep)} à ${nom(f.arr)}, départ à ${dit(b.depT)}, durée ${Math.round(b.totMin)} minutes, ${Math.round(b.totDist)} NM.`);
      P.push(`Bilan : ${['on peut partir', 'à surveiller', 'ne pas partir en l\'état'][V.lv]}.`); V.all.forEach((x) => P.push(`${x.replace(/\.$/, '')}.`));
      if (!b.winds) P.push('Le vent en altitude n\'est pas chargé : les caps et les temps sont sans vent.');
      b.legs.forEach((l) => P.push(`De ${l.from} à ${l.to} : ${Number.isFinite(l.hm) ? `cap ${PV.r3(l.hm)}` : `route ${PV.r3(l.tm)}`}, ${f.ft} ft, ${Math.round(l.min)} minutes${l.safe && Number.isFinite(l.safe.alt) ? `, altitude de sécurité ${l.safe.alt} ft` : ', altitude de sécurité inconnue'}.`));
      if (S.size) P.push(`Fréquences en route : ${[...S].slice(0, 6).map(([c, q]) => `${c}, ${q}`).join(' ; ')}${S.size > 6 ? ` ; et ${S.size - 6} autres` : ''}.`);
      P.push(`Carburant : ${Math.round(b.loaded)} litres au départ, ${Math.round(b.reqFuel)} litres nécessaires, ${Math.round(b.loaded - b.totFuel)} litres en arrivant.`);
      if (b.arrInfo && b.arrInfo.rw) P.push(`Piste probable à ${nom(f.arr)} : ${String(Math.round(b.arrInfo.rw.best.qfu / 10) || 36).padStart(2, '0')}.`);
      const n = ((b.adNotams || []).find((x) => x.id === f.arr) || {}).list; P.push(n ? `${n.length} NOTAM à ${nom(f.arr)}, à lire à l'écran.` : `NOTAM de ${nom(f.arr)} non chargés.`);
      if (b.night && b.night.night) P.push(`La nuit commence à ${dit(b.night.night)}.`);
    });
    return P;
  }
  async function reco(z, id) {
    const a = A.aptByIcao[id], v = (A.prep && A.prep.vacAt(id)) || {}, box = el('div'); z.append(box); let R = [], O = [];
    try { R = ((await A.getLive('runways.json')).data || {})[id] || []; } catch (e) { console.warn('pistes', e); }
    O = (v.obst || []).map((o) => { const m = String(o).match(/^(\d+) ft au (\d+)° ([\d.]+) NM/); if (!m) return null; const [la, lo] = A.prep.destPt([+a.la, +a.lo], +m[2], +m[3]); return { la, lo, ft: +m[1], nom: `au ${m[2]}°, ${m[3]} NM` }; }).filter(Boolean);   // écrits dans vac.json : « 545 ft au 039° 3.0 NM »
    window.AWW_reco(box, { icao: id, nom: a.name, la: +a.la, lo: +a.lo, alt: +v.alt || +a.elev || 0, pistes: R.filter((r) => !r.closed).map((r) => ({ ...r, h: r.h })), obstacles: O });
  }
  async function fiabilite(z) {
    let d = null; try { d = await A.getLive('fiabilite.json'); } catch (e) { console.warn('fiabilité', e); }
    if (!d || !d.jours) { z.innerHTML = '<p class="p-vide" role="alert">Pas encore de résultats : le site compare les TAF aux METAR à chaque collecte, reviens dans quelques jours.</p>'; return; }
    window.AWW_fiabilite(z, { etat: d });
  }
  const album = (vol) => `v${vol.trace[0][0]}`;
  K.effacePhotos = async (vol) => { if (!vol || !(vol.trace || []).length || !A.store.get('photos', []).some((p) => p && p.vol === album(vol))) return; await charge('photos'); await window.AWW_photos.efface(album(vol)); };
  // sous le bilan d'un vol : ses photos et l'image souvenir, chargées seulement si on les demande
  function images(z, vol) {
    const T = (vol && vol.trace) || []; if (!T.length) return;
    const c = el('section', 'p-carte', '<h3>Images du vol</h3><div class="p-actes"><button type="button" class="p-bt" data-i="photos">Photos du vol</button><button type="button" class="p-bt" data-i="souvenir">Image souvenir</button></div><div class="p-images"></div>'); z.append(c);
    c.addEventListener('click', async (e) => {
      const b = e.target.closest('[data-i]'); if (!b) return;
      if (b.dataset.i === 'photos') { await charge('photos'); window.AWW_photos.montre(c.querySelector('.p-images'), album(vol), T); return; }
      const R = vol.route || [], ids = R.length ? [R[0].dep, ...R.map((x) => x.arr)] : [], r = window.AWW_apres.analyse(vol);
      K.ouvre('souvenir', { titre: ids.length ? ids.map(nom).join(' → ') : 'Mon vol', date: T[0][0], trace: T, distance: `${Math.round(r.distanceNm)} NM`, duree: r.duree ? `${Math.floor(r.duree / 36e5)} h ${String(Math.round(r.duree / 6e4) % 60).padStart(2, '0')}` : null, terrains: [...new Set(ids)].filter((id) => A.aptByIcao[id]).map((id) => ({ nom: nom(id), la: +A.aptByIcao[id].la, lo: +A.aptByIcao[id].lo })) });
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

  const carte = (id, titre, txt) => `<button type="button" class="p-choix" data-va="${id}"><b>${titre}</b><span>${txt}</span></button>`;
  function repeter(z, trip) {
    const autre = trip[0].f.dep !== trip[trip.length - 1].f.arr, radio = lienRadio(trip), arr = trip[trip.length - 1].f.arr;
    z.innerHTML = `<div class="p-liste">${carte('survol', 'Survoler la route', 'Le relief, les espaces et tes points, vus du ciel')}${carte('tdp', 'Tour de piste en 3D', `L'arrivée, le circuit et les champs autour de ${[...new Set(trip.flatMap((b) => [b.f.dep, b.f.arr]))].map(A.esc).join(', ')}`)}${trip.some((b) => b.mountain) ? carte('montagne', 'Vol en montagne', 'Le passage du relief heure par heure, le vent et les cols') : ''}${carte('blanc', 'Vol à blanc', 'Joue le vol avec des imprévus, avant de le faire')}${carte('examen', 'L\'examinateur', 'Dix questions sur ta propre préparation')}${radio ? `<a class="p-choix" href="${A.esc(radio)}" target="_blank" rel="noopener"><b>Parler à la radio</b><span>Tes messages, fréquence par fréquence, sur le site de phraséologie</span></a>` : ''}${carte('reco', `Reconnaître ${A.esc(arr)}`, 'Le relief autour du terrain et l\'axe des pistes')}${carte('ecoute', 'Écouter le briefing', 'Le résumé du vol, lu à voix haute')}${autre ? carte('sejour', 'Rentrer un autre jour', 'Le risque de rester bloqué sur place') : ''}</div>`;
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
