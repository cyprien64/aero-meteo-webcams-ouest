/* Écran « Je pars » du nouveau graphisme : ce qui a changé depuis la préparation, l'avis du moment, et ce qui est gardé sur l'appareil pour voler sans réseau.
   Lu au premier appui (redesign/resultat.js). Aucun calcul de vol ici : tout vient de buildTrip et des fonctions de AWW.prep. Une donnée absente ou trop vieille empêche d'écrire « Rien de bloquant ». */
(function () {
  const A = window.AWW, PV = A && A.prep, K = window.AWW_kit; if (!PV || !K) return;
  const { esc, utc } = PV, { el } = K, $ = (s) => document.querySelector(s), pl = (n, mot) => `${n} ${mot}${n > 1 ? 's' : ''}`;
  const ilYa = (min) => (min < 1 ? 'à l\'instant' : min < 90 ? `il y a ${Math.round(min)} min` : min < 2880 ? `il y a ${Math.round(min / 60)} h` : `il y a ${Math.round(min / 1440)} jours`);

  // avis : 2 = une raison bloquante du verdict ; 1 = à revoir (verdict « À surveiller », nouveauté défavorable, donnée absente ou trop vieille, recalcul impossible) ; 0 = rien de bloquant trouvé
  function avis({ rouges, neuf, manque, echec, niveau = 0 }) {   // niveau : celui du verdict, l'avis ne descend jamais dessous
    const lv = rouges.length || niveau === 2 ? 2 : niveau || neuf.length || manque.length || echec ? 1 : 0;
    return { lv, titre: ['Rien de bloquant trouvé', 'À revoir', 'À revoir : ne pars pas en l\'état'][lv] };
  }
  console.assert(avis({ rouges: [], neuf: [], manque: [], echec: '' }).lv === 0 && avis({ rouges: [], neuf: ['x'], manque: [], echec: '' }).lv === 1 && avis({ rouges: [], neuf: [], manque: ['x'], echec: '' }).lv === 1
    && avis({ rouges: [], neuf: [], manque: [], echec: 'réseau' }).lv === 1 && avis({ rouges: ['x'], neuf: [], manque: [], echec: '' }).lv === 2 && avis({ rouges: [], neuf: [], manque: [], echec: '', niveau: 1 }).lv === 1 && avis({ rouges: [], neuf: [], manque: [], echec: '', niveau: 2 }).lv === 2, 'avis : jamais « rien de bloquant » avec une donnée manquante');
  // sources à revoir : absence normale (petit terrain sans METAR ni TAF) mise à part, car elle ne change pas d'ici au départ
  const tri = (rows) => { const ko = rows.filter((r) => !r.ok), normal = (r) => /^pas de (METAR|TAF) pour ce terrain$/.test(r.why); return { manque: ko.filter((r) => !normal(r)), sans: ko.filter(normal) }; };
  console.assert((() => { const t = tri([{ ok: true }, { ok: false, why: 'pas de TAF pour ce terrain' }, { ok: false, why: 'non chargés' }]); return t.manque.length === 1 && t.sans.length === 1; })(), 'tri des sources');

  // « Prêt sans réseau » : une ligne par élément, ok seulement si la copie est vraiment là
  function lignes(e, now = Date.now()) {
    const vieux = e.vac.filter((v) => v.ok && v.vieux).map((v) => v.id), abs = e.vac.filter((v) => !v.ok).map((v) => v.id), min = (t) => (now - t) / 6e4, dMin = e.meteo.t ? min(e.meteo.t) : Infinity;
    return [
      { k: 'app', nom: 'Le site', ok: e.app, txt: e.app ? 'gardé sur l\'appareil' : 'pas encore gardé : recharge la page une fois avec du réseau' },
      { k: 'carte', nom: 'Carte OACI du trajet', ok: e.carte.tot > 0 && e.carte.n === e.carte.tot, txt: e.carte.n === e.carte.tot && e.carte.tot ? `${e.carte.tot} morceaux gardés` : `${e.carte.n} morceaux sur ${e.carte.tot}` },
      { k: 'vac', nom: 'Cartes VAC', ok: !abs.length && !vieux.length && e.vac.length > 0, txt: [abs.length && `absente : ${abs.join(', ')}`, vieux.length && `cycle AIRAC à vérifier : ${vieux.join(', ')}`].filter(Boolean).join(' · ') || e.vac.map((v) => v.id).join(', ') },
      { k: 'meteo', nom: 'METAR, TAF et NOTAM', ok: e.meteo.ok && dMin <= 120, txt: !e.meteo.ok ? 'pas gardés' : `du ${new Date(e.meteo.t).toISOString().slice(8, 10)} à ${utc(new Date(e.meteo.t))}${dMin > 120 ? ', trop vieux' : ''}` },
      { k: 'pdf', nom: 'Briefing PDF', ok: !!e.pdf, txt: e.pdf ? `créé ${ilYa(min(e.pdf))}` : 'pas encore créé pour ce vol' },
    ];
  }
  console.assert((() => { const now = Date.UTC(2026, 11, 26, 12), bon = { app: true, carte: { n: 9, tot: 9 }, vac: [{ id: 'LFBP', ok: true }], meteo: { ok: true, t: now - 6e5 }, pdf: now - 6e5 }, ko = (o) => lignes({ ...bon, ...o }, now).filter((x) => !x.ok).map((x) => x.k).join();
    return ko({}) === '' && ko({ carte: { n: 8, tot: 9 } }) === 'carte' && ko({ carte: { n: 0, tot: 0 } }) === 'carte' && ko({ vac: [{ id: 'LFBP', ok: true, vieux: true }] }) === 'vac' && ko({ vac: [{ id: 'LFBZ', ok: false }] }) === 'vac'
      && ko({ meteo: { ok: true, t: now - 3 * 36e5 } }) === 'meteo' && ko({ meteo: { ok: true, t: 0 } }) === 'meteo' && ko({ pdf: null, app: false }) === 'app,pdf'; })(), 'lignes : prêt sans réseau');

  // ce qui est réellement dans les copies de l'appareil
  async function etatCopies(trip) {
    const U = PV.offlineTiles(trip), debut = Date.parse(A.airac(+trip[0].depT).debut), ids = [...new Set(trip.flatMap((b) => [b.f.dep, b.f.arr, b.f.alt]).filter(Boolean))], C = window.caches, la = async (u) => !!(C && await C.match(u, { ignoreSearch: true }));
    const mor = C ? new Set((await (await C.open('aww-tiles')).keys()).map((r) => r.url)) : new Set(), cv = C && await C.open('aww-offline-vac');
    const vac = await Promise.all(ids.map(async (id) => { const r = cv && await cv.match(`data/vac/${id}.pdf`), d = r && Date.parse(r.headers.get('last-modified') || r.headers.get('date') || ''); return { id, ok: !!r, vieux: !!r && !(d >= debut) }; }));
    const titre = [trip[0].f.dep, ...trip.map((b) => b.f.arr)].join(' → '), H = PV.store.get('hist', []).find((h) => h.title === titre && h.dep === trip[0].depT.toISOString() && h.files.some((n) => /\.pdf$/.test(n)));
    const pdf = H && await la(`hist/${H.id}/${encodeURIComponent(H.files.find((n) => /\.pdf$/.test(n)))}`) ? H.at : null, vu = await Promise.all(['metar', 'taf', 'notam', 'notam_ad'].map((f) => la(`data/live/${f}.json`)));
    const obs = Math.max(0, ...ids.map((i) => ((A.metars[i] || {}).obsTime || 0) * 1000)), nt = Date.parse((A.NOTAM || {}).generated || '') || 0;
    return { app: !!(navigator.serviceWorker && navigator.serviceWorker.controller) && (await Promise.all(['map.html', 'prepavol.js', 'redesign/depart.js'].map(la))).every(Boolean),
      carte: { n: U.filter((u) => mor.has(new URL(u, location.href).href)).length, tot: U.length }, vac, meteo: { ok: vu.every(Boolean), t: obs ? Math.min(obs, nt) : nt }, pdf };
  }

  window.AWW_copies = async (trip) => lignes(await etatCopies(trip));   // redesign/sol.js

  const attends = (ok, ms) => new Promise((fin) => { const t0 = Date.now(), f = () => (ok() ? fin(true) : Date.now() - t0 > ms ? fin(false) : setTimeout(f, 250)); f(); });
  // recalcul avec les données du moment : le bouton « Mettre à jour » du résultat, sans rien de plus
  async function recalcule() {
    const avant = window.AWW_LASTTRIP, b = $('#pf-update-0'); if (!b) return 'le bouton « Mettre à jour » est introuvable';
    b.click(); const prog = $('#pf-prog'), out = $('#pf-out');
    const ok = await attends(() => window.AWW_LASTTRIP !== avant || (prog && !prog.textContent && !!out.querySelector(':scope > .warn')), 9e4);
    return window.AWW_LASTTRIP !== avant ? '' : ok ? out.querySelector(':scope > .warn').textContent : 'pas de réponse en 90 secondes';
  }

  window.AWW_depart = async () => {
    if ($('#aww-depart') || !window.AWW_LASTTRIP) return;
    const box = el('div', 'd-ecran'), retour = document.activeElement; box.id = 'aww-depart'; box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-label', 'Je pars');
    document.body.append(box);
    let minuteur = 0, dit = '';
    const ferme = () => { clearTimeout(minuteur); window.removeEventListener('keydown', touche, true); box.remove(); if (retour && retour.isConnected) retour.focus(); };
    const touche = (e) => { if (e.key === 'Escape' && !$('dialog[open]') && !$('#aww-depart ~ .p-cadre')) { e.stopImmediatePropagation(); ferme(); } }; window.addEventListener('keydown', touche, true);   // avant la carte : Échap ferme cet écran, pas le résultat dessous
    const limiteTxt = (T) => {   // la même que dans le résultat ; le carburant ne dépend pas de l'heure
      let x; try { x = PV.limite(T); } catch (e) { console.error('heure limite', e); return ''; }
      const q = (x.nuit.length ? ` Vol de nuit, au moins en partie : ${x.nuit.join(', ')}.` : '') + (x.jusqu ? ` Météo contrôlée jusqu'à ${x.jusqu.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }).replace(':', ' h ')}.` : '') + (x.doute.length ? ` À vérifier : ${x.doute.join(', ')}.` : '');
      return `<p class="d-lim">${esc(x.deja ? `Heure prévue défavorable : ${x.why}.${q}` : x.at ? `${+x.at < Date.now() ? 'Heure limite passée' : 'Pars avant'} ${+x.at < Date.now() ? ': ' : ''}${x.heure} (${x.why}).${q}` : `Heure limite de départ non calculée.${q}`)}</p>`;
    };
    const ligne = (ok, t, s, non) => `<li data-ok="${ok ? 1 : non ? 2 : 0}"><i aria-hidden="true">${ok ? '✓' : non ? '✕' : '!'}</i><span><b>${esc(t)}</b>${s ? ` ${esc(s)}` : ''}</span></li>`;
    const alerte = (x, rouge) => `<li data-ok="${rouge ? 2 : 0}"><i aria-hidden="true">${rouge ? '✕' : '!'}</i><span>${window.AWW_points.alerteHtml(x, rouge)}</span></li>`;
    const copies = async () => {
      const z = box.querySelector('.d-copies'); if (!z) return;
      const L = lignes(await etatCopies(window.AWW_LASTTRIP)), n = L.filter((x) => !x.ok).length; if (!box.isConnected) return;
      z.innerHTML = `<h3>${n ? `Sans réseau : il manque ${pl(n, 'élément')}` : 'Prêt sans réseau'}</h3><ul>${L.map((x) => ligne(x.ok, x.nom, x.txt)).join('')}</ul>${dit ? `<p class="d-note" role="status">${esc(dit)}</p>` : ''}
        ${n ? `<div class="d-act">${L.some((x) => !x.ok && /carte|vac/.test(x.k)) ? '<button type="button" data-d="garder">Garder la carte et les VAC</button>' : ''}${L.some((x) => !x.ok && x.k === 'pdf') ? '<button type="button" data-d="pdf">Créer le briefing PDF</button>' : ''}</div>` : ''}`;
      clearTimeout(minuteur); if (n) minuteur = setTimeout(copies, 4000);   // la copie de la carte ou le PDF se terminent pendant que l'écran est ouvert
    };
    // observations du groupe sur les terrains du vol : affichées à part, jamais comptées dans l'avis
    const vus = async (T) => {
      const g = await K.ouvre('groupe', { discret: true, donne: true }); if (!g) return; const ids = new Set(T.flatMap((b) => [b.f.dep, b.f.arr, b.f.alt])), L = (await g.observations()).filter((o) => ids.has(o.id)), z = box.querySelector('.d-obs'); if (!z || !L.length) return;
      z.innerHTML = `<h3>Vu par ton groupe</h3><ul>${L.map((o) => `<li><i aria-hidden="true">•</i><span><b>${esc(o.id)}</b> ${esc(g.phrase(o))}<br><small>${esc(o.nom)}, ${g.age(o.age)}</small></span></li>`).join('')}</ul><p class="d-note">Avis de pilotes, sans effet sur le résultat.</p>`; z.hidden = false;
    };
    const affiche = (echec) => {
      const T = window.AWW_LASTTRIP, { V, et, rouges, autres: prudents, pleins, forts, plusSur } = window.AWW_points.points(T), prud = [...pleins, ...prudents, ...forts, ...plusSur];
      const chg = T.flatMap((b, i) => (b.changes ? b.changes.list.concat(b.changes.tafs).map((x) => ({ ...x, t: et(i) + x.t })) : [])), neuf = chg.filter((x) => x.k === 'add').map((x) => x.t), autres = chg.filter((x) => x.k !== 'add').map((x) => x.t), depuis = T[0].changes && T[0].changes.since;
      const S = T.map((b) => tri(PV.sourcesOf(b).rows)), uniq = (l) => [...new Set(l)], manque = uniq(S.flatMap((s) => s.manque.map((r) => `${r.src} : ${r.why}`)).concat(T.flatMap((b) => PV.alertsOf(b).filter((x) => /^SIGMET (non disponibles|:)|non (chargée?s?|collectés)\b/.test(x) && !/^(NOTAM|SUP AIP) :/.test(x))))), sans = uniq(S.flatMap((s) => s.sans.map((r) => r.src)));
      const dus = manque.filter((x) => ![...rouges, ...prud].some((y) => y.replace(/^étape \d+ : /, '').startsWith(x.replace(/^⛔\s*/, ''))));   // déjà écrit plus haut : pas deux fois
      const TS = A.store.get('siAlors', {}), limites = T.flatMap((b) => TS[`${b.f.dep}>${b.f.arr}`] || []);   // redesign/sialors.js
      const a = avis({ rouges, neuf, manque, echec, niveau: Math.max(...V.map((v) => v.lv), prud.length ? 1 : 0) }), min = Math.round((T[0].depT - Date.now()) / 6e4), ul = (l) => (l.length ? `<ul>${l.map((x) => ligne(false, x)).join('')}</ul>` : '');
      box.innerHTML = `<div class="d-in"><header><div><h2>${esc([T[0].f.dep, ...T.map((b) => b.f.arr)].join(' → '))}</h2><p>Départ ${utc(T[0].depT)}${min > 0 && min < 600 ? `, dans ${min < 90 ? `${min} min` : `${Math.round(min / 60)} h`}` : min <= 0 ? ', heure passée' : ` le ${T[0].depT.toLocaleDateString('fr-FR')}`}</p>${limiteTxt(T)}</div><button type="button" data-d="fermer">Fermer</button></header><div class="d-fil"></div>
        <section class="d-avis" data-lv="${a.lv}" role="status"><i aria-hidden="true">${['✓', '!', '✕'][a.lv]}</i><div><h1>${a.titre}</h1>${echec ? `<p>Recalcul impossible : ${esc(echec)}. Ce qui suit date du dernier calcul.</p>` : ''}${rouges.length || prud.length ? `<p>${[rouges.length && `${rouges.length} à régler`, prud.length && `${prud.length} à surveiller`].filter(Boolean).join(', ')}</p>` : ''}</div></section>
        ${rouges.length ? `<section><h3>Bloquant</h3><ul>${rouges.map((x) => alerte(x, true)).join('')}</ul></section>` : ''}
        ${prud.length ? `<section class="d-sur"><h3>À surveiller</h3><ul>${window.AWW_points.listeHtml(prud, (h) => `<li data-ok="0"><i aria-hidden="true">!</i><span>${h}</span></li>`)}</ul></section>` : ''}
        ${neuf.length || autres.length ? `<section class="d-chg"><h3>Depuis ta préparation du ${esc(depuis.toLocaleString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }))}</h3>${window.AWW_points.resumeHtml(chg)}<details><summary>Tout lire (${neuf.length + autres.length})</summary>${ul(neuf)}${autres.length ? `<ul>${autres.map((x) => ligne(true, x)).join('')}</ul>` : ''}</details></section>`
          : `<section class="d-chg"><h3>Changements</h3><p>${depuis ? `Aucun depuis ta préparation du ${esc(depuis.toLocaleString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }))} (NOTAM, TAF, vent, zones).` : 'Pas de préparation de plus de 45 min pour ce vol : rien à comparer.'}</p></section>`}
        ${dus.length ? `<section><h3>Données à vérifier</h3>${ul(dus)}</section>` : ''}${sans.length ? `<p class="d-note">Non publiés pour ces terrains : ${esc(sans.join(', '))}.</p>` : ''}
        ${limites.length ? `<section class="d-si"><h3>Tes limites : relis-les</h3><ul>${limites.map((x) => `<li><i aria-hidden="true">•</i><span>Si <b>${esc(x.si)}</b>, alors <b>${esc(x.alors)}</b></span></li>`).join('')}</ul></section>` : ''}
        <section><h3>Avant de t'aligner</h3><div class="d-act"><button type="button" data-d="decolle">Panne au décollage : où te poser</button></div></section>
        <section class="d-obs" hidden></section>
        <section><h3>Autour du terrain</h3><div class="d-act"><button type="button" data-d="trafic">Avions autour du terrain</button><button type="button" data-d="airac">VAC modifiées à ce cycle</button></div></section>
        <section><h3>Toi et ton appareil</h3><div class="d-act"><button type="button" data-d="forme">Suis-je en forme ?</button><button type="button" data-d="sol">Tester l'appareil et la batterie</button></div></section>
        <section class="d-copies"><h3>Sans réseau</h3><p>Contrôle des copies…</p></section>
        <p class="d-note">Synthèse automatique : la décision reste celle du pilote. Écoute l'ATIS et relis les NOTAM du jour sur SOFIA.</p>
        <footer><button type="button" data-d="parti">Je ne pars pas</button><button type="button" data-d="refaire">Recalculer</button><button type="button" data-d="vol" class="d-fort">Passer en vol</button></footer></div>`;
      if (window.AWW_fil) box.querySelector('.d-fil').append(window.AWW_fil('pars', T)); box.querySelector('[data-d="fermer"]').focus();
      vus(T).catch((e) => console.warn('groupe', e.message));
      copies().catch((e) => { console.warn('copies', e); const z = box.querySelector('.d-copies'); if (z) z.innerHTML = '<h3>Sans réseau</h3><p>Contrôle impossible sur ce navigateur : à vérifier toi-même en mode avion.</p>'; });
    };
    const lance = async () => {
      box.innerHTML = '<div class="d-in d-attente" role="status"><h1>Je relis tout…</h1><p>NOTAM, TAF, vent et zones du moment</p><button type="button" data-d="fermer">Annuler</button></div>'; box.querySelector('button').focus();
      const echec = await recalcule(); if (box.isConnected) affiche(echec);
    };
    box.addEventListener('click', async (e) => {
      const d = (e.target.closest('[data-d]') || { dataset: {} }).dataset.d, T = window.AWW_LASTTRIP;
      if (d === 'fermer') ferme(); else if (d === 'refaire') lance();
      else if (d === 'pdf') { const b = $('#pf-pdf'); if (b) b.click(); }
      else if (d === 'forme' || d === 'sol') K.ouvre(d);
      else if (d === 'parti') { ferme(); K.ouvre('parti', T); }
      else if (d === 'trafic') K.ouvre('trafic', [...new Set(T.flatMap((b) => [b.f.dep, b.f.arr]))]);
      else if (d === 'decolle') K.ouvre('decolle', T);
      else if (d === 'airac') K.ouvre('airac', [...new Set(T.flatMap((b) => [b.f.dep, b.f.arr, b.f.alt]).filter(Boolean))]);
      else if (d === 'vol') { ferme(); PV.flightMode(T); }
      else if (d === 'garder') { e.target.closest('button').disabled = true; await Promise.all([PV.saveOfflineMap(T[0], '-0', (t) => { dit = t; }), PV.saveVac(T)]); copies().catch(() => {}); }
    });
    const c = (window.AWW_LASTTRIP[0].dataAt || {}).calc;
    if (c && Date.now() - c < 5 * 6e4) affiche(''); else lance();   // calcul de moins de 5 min : déjà à jour
  };
})();
