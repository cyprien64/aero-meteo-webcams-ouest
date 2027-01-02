/* Rentrer un autre jour : pour un aller sans retour, quels jours permettent de rentrer, et le risque de rester bloqué.
   Les créneaux viennent du calcul existant (PV.departureSlots : vent, visibilité, base, pluie, nuit, horaires), avec départ et arrivée inversés. Ici : on compte, on range, on dit ce qui n'est pas su. */
(function () {
  const A = window.AWW, PV = A && A.prep, K = window.AWW_kit; if (!PV || !K) return;
  const { esc, store } = A, H = 36e5, JOUR = 24 * H, jourT = (d, o = { weekday: 'long', day: 'numeric', month: 'long' }) => new Date(d).toLocaleDateString('fr-FR', o);

  // ---------- fonctions pures
  // heures de départ possibles d'un jour : la plus longue suite, et la note du jour (2 : au moins 3 h de suite, 1 : moins, 0 : rien)
  function bilanJour(heures) {
    let best = [], cur = []; heures.slice().sort((a, b) => a - b).forEach((h) => { cur = cur.length && h === cur[cur.length - 1] + 1 ? [...cur, h] : [h]; if (cur.length > best.length) best = cur; });
    return { n: best.length >= 3 ? 2 : best.length ? 1 : 0, de: best[0], a: best[best.length - 1] };
  }
  // risque pour un retour prévu au jour i : N = notes des jours ; un jour absent (pas de prévision) reste inconnu, jamais bon
  function risque(N, i) {
    const bons = N.map((n, k) => (n > 0 ? k : -1)).filter((k) => k >= 0), avant = bons.filter((k) => k < i).pop() ?? null, apres = bons.find((k) => k > i) ?? null, ici = N[i];
    const secours = [i - 1, i + 1].some((k) => N[k] > 0);
    return { lv: !ici ? 2 : ici === 2 && secours ? 0 : 1, avant, apres, secours };
  }
  // prévision incomplète à une heure : ce qui manque, '' si tout est là. Un créneau incomplet n'est jamais compté comme bon
  const absent = (x) => (x.vis == null ? 'visibilité non prévue' : x.ws == null || x.g == null ? 'vent non prévu' : x.t == null || x.td == null ? 'base des nuages non prévue' : x.rr == null ? 'pluie non prévue' : '');
  // NOTAM collectés jusqu'à : au-delà, un NOTAM de fermeture peut exister sans qu'on le voie ; collecte sans date : rien n'est couvert
  const horsNotam = (N, t) => !(+t <= Date.parse(N.generated || '') + (N.horizon || 24) * H);
  console.assert((() => { const g = '2026-12-27T00:00:00Z', T = Date.parse(g); return !horsNotam({ generated: g, horizon: 72 }, T + 72 * H) && horsNotam({ generated: g, horizon: 72 }, T + 73 * H) && horsNotam({ generated: g }, T + 25 * H) && horsNotam({}, T); })(), 'horsNotam : retour après la fin de la collecte des NOTAM');
  console.assert(absent({ vis: 9000, ws: 5, g: 9, t: 12, td: 4, rr: 0 }) === '' && absent({ vis: null, ws: 5 }) === 'visibilité non prévue' && absent({ vis: 9000, ws: 5, g: null }) === 'vent non prévu' && /base/.test(absent({ vis: 9000, ws: 0, g: 0, t: 12 })), 'absent : donnée manquante dite');
  console.assert((() => { const b = bilanJour([9, 10, 11, 15]), r = (N, i) => { const x = risque(N, i); return [x.lv, x.avant, x.apres].join(); };
    return b.n === 2 && b.de === 9 && b.a === 11 && bilanJour([9, 12]).n === 1 && bilanJour([]).n === 0 && r([2, 2, 2], 1) === '0,0,2' && r([0, 2, 0], 1) === '1,,' && r([2, 0, 0, 1], 2) === '2,0,3' && r([1], 0) === '1,,' && r([2, 1, 2], 1) === '1,0,2'; })(), 'bilanJour, risque : heures de suite, dernier bon jour avant, premier après');

  window.AWW_sejour = async (z, trip) => {
    const b0 = trip[0], bN = trip[trip.length - 1], ici = bN.f.arr, base = b0.f.dep, nom = (id) => (A.aptByIcao[id] || {}).name || id, duree = trip.reduce((s, b) => s + b.totMin, 0) * 6e4;
    z.innerHTML = '<p class="p-vide" role="status">Je regarde la météo des prochains jours…</p>';
    const retour = { ...b0, f: { ...b0.f, dep: ici, arr: base }, eta: new Date(+b0.depT + duree), rtba: trip.flatMap((b) => b.rtba || []) }; let S = null;
    try { S = await PV.departureSlots([retour]); } catch (e) { console.warn('séjour', e.message); }
    if (!z.isConnected) return;
    if (!S || !S.week.length) { z.innerHTML = `<p class="p-vide" role="alert">Prévisions indisponibles pour ${esc(nom(ici))} et ${esc(nom(base))} à ces dates. Réessaie plus près du vol.</p>`; return; }
    const N = A.NOTAM || {}, ferme = (id, t) => ((N.ad || {})[id] || []).some((n) => PV.isClosure(n) && PV.notamAt(n, t, id));   // tous les NOTAM du terrain, pas seulement ceux de l'heure de l'aller
    const sansNotam = [ici, base].filter((id) => N.lite || !(A.notamAsked && A.notamAsked(id)));
    const J = S.week.map((w) => {
      const L = w.slots.filter((s) => +s.t0 > Date.now() && +s.t0 >= +bN.eta + H / 2), hors = (s) => { const o = PV.outsideHours(PV.vacAt(ici), s.t0); return o && (o.closed || !o.ppr) ? `${ici} ${o.closed ? 'fermé' : 'hors horaires'}` : ''; };
      const parNotam = (s) => { const id = ferme(ici, s.t0) ? ici : ferme(base, new Date(+s.t0 + duree)) ? base : ''; return id && `fermeture par NOTAM à ${id}`; };
      const sain = L.filter((s) => !s.why.length && !hors(s) && !parNotam(s)), bon = sain.filter((s) => !absent(s.p) && !absent(s.q)), trou = !bon.length && sain.length ? absent(sain[0].p) || absent(sain[0].q) : '', x = bilanJour(bon.map((s) => s.h)), pire = L.slice().sort((a, b) => a.score - b.score)[0], raf = Math.max(0, ...w.slots.map((s) => s.p.g || 0));
      return { d: w.day, vide: !L.length, ...x, trou, pourquoi: trou ? `${trou} : à vérifier` : pire ? pire.why[0] || hors(pire) || parNotam(pire) : '', notam: L.some(parNotam), raf: Math.round(raf), t0: bon.length ? bon.slice().sort((a, b) => a.score - b.score)[0].t0 : null, loin: (w.day - Date.now()) / JOUR > 3 };
    }).filter((j) => !j.vide);
    if (!J.length) { z.innerHTML = '<p class="p-vide" role="alert">Aucune heure de retour possible dans les prévisions : elles s\'arrêtent avant ton arrivée.</p>'; return; }
    const NIV = [['ok', 'Risque faible'], ['verifier', 'Retour fragile'], ['panne', 'Risque de rester bloqué']], ETATS = ['Pas de créneau', 'Créneau court', 'Possible']; let i = Math.min(1, J.length - 1);
    const heures = (j) => (j.n ? (j.de === j.a ? `départ vers ${j.de} h` : `départ de ${j.de} h à ${j.a} h`) : j.pourquoi || 'pas de créneau');
    const pil = store.get('prep2.pilots', {})[store.get('prep2.form', {}).pil] || {}, V = PV.vacAt(ici) || {}, E = V.escale || {};

    function dessine() {
      const j = J[i], r = risque(J.map((x) => x.n), i), sansVue = !!j.t0 && !sansNotam.length && horsNotam(N, +j.t0 + duree), flou = !!j.trou || (!r.lv && (sansNotam.length > 0 || sansVue)), titre = flou ? 'Retour à vérifier' : NIV[r.lv][1], lv = flou ? 1 : r.lv, le = (k) => `${jourT(J[k].d)} (${heures(J[k])})`, plan = [], fin = +j.d + 12 * H;
      if (j.trou) plan.push(`Prévision incomplète ce jour-là (${j.trou}) : ce n'est pas un feu vert.`);
      if (sansNotam.length) plan.push(`NOTAM de ${sansNotam.join(' et ')} non collectés : lis-les sur SOFIA-Briefing.`);
      if (sansVue) plan.push(`NOTAM collectés seulement ${N.horizon || 24} h à l'avance : ce jour n'est pas couvert, un terrain peut être fermé. Relis-les sur SOFIA-Briefing.`);
      if (r.lv === 2) { plan.push(r.avant != null ? `Rentre plus tôt : dernier jour possible avant, ${le(r.avant)}.` : 'Aucun jour possible avant cette date.'); plan.push(r.apres != null ? `Sinon, premier jour possible après : ${le(r.apres)}.` : `Aucun jour possible après, jusqu'au ${jourT(J[J.length - 1].d)} : prévois un retour sans l'avion.`); }
      else { if (j.n === 1) plan.push('Le créneau est court : un retard suffit à le manquer.'); plan.push(r.apres != null ? `Si ça ne passe pas ce jour-là : ${le(r.apres)}.` : r.avant != null ? `Pas d'autre jour possible après. Le dernier avant : ${le(r.avant)}.` : 'C\'est le seul jour possible dans les prévisions.'); }
      if (j.loin) plan.push(`À plus de 3 jours, c'est une tendance : regarde de nouveau le ${jourT(+j.d - 2 * JOUR)}.`);
      if (j.notam) plan.push('Un NOTAM de fermeture touche un des deux terrains ce jour-là : lis-le.');
      [['lic', 'Ta licence'], ['med', 'Ton certificat médical']].forEach(([k, t]) => { if (/^\d{4}-\d{2}-\d{2}$/.test(pil[k] || '') && Date.parse(`${pil[k]}T23:59:59`) < fin) plan.push(`${t} expire avant ce retour.`); });
      const vent = J.slice(0, i + 1).filter((x) => x.raf >= 25).sort((a, b) => b.raf - a.raf)[0]; if (vent) plan.push(`Rafales jusqu'à ${vent.raf} kt au parking ${jourT(vent.d, { weekday: 'long' })} : prévois d'amarrer l'avion.`);
      const place = [E.fuel && E.fuel.length ? `Carburant : ${E.fuel.join(', ')}${E.pay && E.pay.length ? ` (${E.pay.join(', ')})` : ''}` : E.none ? 'Pas de carburant sur place' : 'Carburant : à vérifier', E.tel_ad && E.tel_ad.length ? `Terrain : ${E.tel_ad[0]}` : 'Téléphone du terrain : voir la carte VAC', 'Parking de nuit et accès le jour du retour : à demander au terrain'];
      z.innerHTML = `<section class="p-carte j-tete" data-lv="${lv}"><p class="j-lv">${K.ico(NIV[lv][0])}${titre}</p><h3>${esc(jourT(j.d))}</h3><p>${esc(nom(ici))} → ${esc(nom(base))}, ${esc(heures(j))}</p><ul class="j-plan">${plan.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>${j.t0 ? '<button type="button" class="p-bt p-fort" data-j="prep">Préparer ce retour</button>' : ''}</section>
        <div class="j-jours" role="group" aria-label="Jour du retour">${J.map((x, k) => `<button type="button" data-k="${k}" data-n="${x.n}" aria-pressed="${k === i}"><b>${esc(jourT(x.d, { weekday: 'long', day: 'numeric' }))}</b><span class="j-e">${x.trou ? 'À vérifier' : ETATS[x.n]}</span><span>${esc(heures(x))}</span></button>`).join('')}</div>
        <section class="p-carte"><h3>Sur place, à ${esc(nom(ici))}</h3><ul class="j-plan">${place.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></section>
        <p class="p-mot">Météo des deux terrains seulement, ${S.fallback ? 'prévisions du site (3 jours)' : 'prévisions Open-Meteo'} : le relief et le temps entre les deux ne sont pas regardés. NOTAM collectés ${N.horizon || 24} h à l'avance : relis-les avant de rentrer. Refais une vraie préparation pour le retour.</p>`;
    }
    z.onclick = (ev) => {
      const b = ev.target.closest('button'); if (!b) return;
      if (b.dataset.k) { i = +b.dataset.k; dessine(); z.querySelector(`[data-k="${i}"]`).focus({ preventScroll: true }); }
      else if (b.dataset.j === 'prep') K.prepare({ ...store.get('prep2.form', {}), dep: ici, arr: base, time: PV.localInput(new Date(J[i].t0)), exit: '', entry: '' });
    };
    dessine();
  };
})();
