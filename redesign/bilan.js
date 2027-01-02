/* Bilan du mois : vols du carnet, vols suivis par GPS, préparations, alertes qui reviennent, et un seul point à travailler.
   Des faits comptés sur cet appareil, jamais une note de pilotage. note(trip) est appelé à chaque résultat (redesign/resultat.js) et garde seulement le nom des familles d'alertes. */
(function () {
  const A = window.AWW, K = window.AWW_kit; if (!A || !K) return;
  const { esc, store } = A, CLE = 'bilanAlertes', GARDE = 400 * 864e5, MAXI = 300, pl = (n, m) => `${n} ${m}${n > 1 ? 's' : ''}`;
  // famille (redesign/explique.js) : [nom, quoi travailler, écran à ouvrir, son bouton]. Sans conseil : comptée, jamais proposée. donnee, message, incertain : ce n'est pas le vol, c'est la donnée ; pas comptées
  const N = {
    travers: ['Vent traversier', 'Le vent traversier revient souvent. Demande à un instructeur quelques tours de piste un jour de vent, et relis la limite démontrée de ton avion.', 'metar', 'Lire le vent dans un METAR'],
    vent: ['Vent et rafales', 'Entraîne-toi à lire le vent et les rafales dans les METAR, puis compare avec ce que tu vois à la manche à air.', 'metar', 'S\'entraîner au METAR'],
    taf: ['Plafond ou visibilité', 'Le plafond et la visibilité reviennent souvent. Fixe tes minimums avant de regarder la météo, pas après.', 'metar', 'S\'entraîner au METAR'],
    nuit: ['Vol de nuit', 'Tes vols finissent souvent près de la nuit. Regarde la case « Départ au plus tard » avant de fixer l\'heure.'],
    espece: ['Expérience récente', 'Ton expérience récente est signalée. Un vol avec instructeur remet tout à jour.'],
    carburant: ['Carburant', 'Le carburant est souvent juste. Dans « Et si ? », compare avec plus de litres ou une escale.'],
    masse: ['Masse et centrage', 'La masse ou le centrage reviennent souvent. Fais le calcul à la main une fois, avec la dernière pesée de l\'avion.'],
    piste: ['Longueur de piste', 'Les distances reviennent souvent. Relis les tableaux du manuel : chaleur, herbe et masse changent beaucoup le résultat.'],
    interdite: ['Zones interdites', 'Ta route passe souvent près de zones interdites. Trace-la aussi sur ta carte papier et apprends leurs limites.'],
    zone: ['Zones réglementées', 'Des zones reviennent sur tes routes. Apprends leurs horaires et la fréquence où demander leur état.'], militaire: ['Zones militaires', 'Le réseau militaire basse altitude revient souvent. Consulte la carte AZBA la veille, puis juste avant de partir.'], zrt: ['Zones temporaires', 'Des zones temporaires reviennent souvent. Lis les SUP AIP avant de tracer ta route.'],
    relief: ['Relief', 'Le relief revient souvent. Révise le demi-tour en vallée et les cas tirés d\'accidents.', 'cas', 'Que fais-tu ici ?'], orage: ['Orages', 'Les orages reviennent souvent. Décide à l\'avance de ton demi-tour.', 'cas', 'Que fais-tu ici ?'], givre: ['Givrage', 'Le givrage revient souvent. Relis la procédure de réchauffage carburateur de ton avion.'],
    altimetre: ['Calage altimétrique', 'Le calage revient souvent. Redemande le QNH en route et garde de la marge au-dessus du relief.'], cap: ['Altitude et cap', 'La règle des altitudes selon le cap revient souvent. Dans « Et si ? », essaie une autre altitude.'],
    notam: ['NOTAM'], siv: ['Information de vol'], horaires: ['Horaires des terrains'], parc: ['Parcs et réserves'], soleil: ['Soleil de face'], classea: ['Espace de classe A'], feu: ['Feux'],
  };
  const cleMois = (t) => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; }, saute = (m, n) => { const [a, b] = m.split('-').map(Number); return cleMois(new Date(a, b - 1 + n, 15)); };
  const lus = () => Object.entries(store.get(CLE, {})).filter(([, x]) => x && Number.isFinite(x.t) && Array.isArray(x.f));
  // une préparation par trajet et par jour : recalculer dix fois le même vol ne compte qu'une fois
  function ajoute(M, trip, familles, now = Date.now()) {
    const t = +trip[0].depT, k = `${[trip[0].f.dep, ...trip.map((b) => b.f.arr)].join('-')} ${new Date(t).toLocaleDateString('fr-CA')}`, f = [...new Set(familles)].filter((x) => Object.hasOwn(N, x));
    return Object.fromEntries([...Object.entries(M).filter(([c, x]) => c !== k && x && now - x.t < GARDE), [k, { t, f }]].slice(-MAXI));
  }
  const compte = (L) => { const C = {}; L.forEach((x) => x.f.forEach((f) => { if (Object.hasOwn(N, f)) C[f] = (C[f] || 0) + 1; })); return Object.entries(C).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])); };
  // le seul point proposé : une famille vue dans au moins deux préparations, et qui a un conseil
  const point = (C) => (C.find(([f, n]) => n > 1 && N[f][1]) || [null])[0];
  console.assert((() => { const T = [{ depT: new Date(2027, 0, 5, 14), f: { dep: 'A', arr: 'B' } }], now = +new Date(2027, 0, 5), M = ajoute(ajoute({ vieux: { t: 1, f: ['vent'] } }, T, ['vent', 'vent', 'donnee', 'notam'], now), T, ['travers', 'notam'], now), C = compte([{ f: ['notam', 'vent'] }, { f: ['notam', 'vent'] }, { f: ['notam'] }]);
    return JSON.stringify(Object.values(M).map((x) => x.f)) === '[["travers","notam"]]' && C[0].join() === 'notam,3' && point(C) === 'vent' && point([['vent', 1]]) === null && saute('2027-01', -1) === '2026-12' && saute('2026-12', 1) === '2027-01'; })(), 'bilan : un vol par jour, alertes comptées, point à travailler');

  async function note(trip) {
    if (K.exemple) return;   // le vol d'exemple n'est pas un vol du pilote
    if (!window.AWW_explique) await K.lire('script', 'src', 'redesign/explique.js');
    const P = window.AWW_points.points(trip); store.set(CLE, ajoute(store.get(CLE, {}), trip, [...P.rouges, ...P.autres, ...P.pleins, ...P.forts, ...P.plusSur].map(window.AWW_explique.famille)));
  }

  window.AWW_bilan = (z) => {
    let m = cleMois(Date.now());
    const dessine = () => {
      const P = store.get('prep2.pilots', {}), moi = P[store.get('prep2.form', {}).pil] || Object.values(P)[0] || {}, C = (Array.isArray(moi.log) ? moi.log : []).filter((e) => e && String(e.d).slice(0, 7) === m), att = C.reduce((s, e) => s + (+e.n || 0), 0);
      let G = [], panne = ''; try { G = window.AWW_apres.vols().map((v) => window.AWW_apres.analyse(v.vol)).filter((a) => { const t = a.dep ?? (a.pts[0] || {}).t; return t && cleMois(t) === m; }); } catch (x) { panne = x.message; }
      const H = lus().map(([, x]) => x).filter((x) => cleMois(x.t) === m), L = compte(H), p = point(L), h = G.reduce((s, a) => s + a.duree, 0) / 6e4, nm = Math.round(G.reduce((s, a) => s + a.distanceNm, 0)), titre = new Date(`${m}-15T12:00`).toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });
      z.innerHTML = `<div class="l-mois"><button type="button" data-m="-1" aria-label="Mois précédent">‹</button><h3 role="status">${titre}</h3><button type="button" data-m="1" aria-label="Mois suivant" ${m >= cleMois(Date.now()) ? 'disabled' : ''}>›</button></div>
        <section class="p-carte"><div class="l-faits"><p><b>${C.length}</b><span>${C.length > 1 ? 'vols' : 'vol'} dans ton carnet${att ? `, ${pl(att, 'atterrissage')}` : ''}</span></p><p><b>${G.length}</b><span>${G.length > 1 ? 'vols suivis' : 'vol suivi'} par GPS${G.length ? `, ${Math.floor(h / 60)} h ${String(Math.round(h % 60)).padStart(2, '0')}, ${nm} NM` : ''}</span></p><p><b>${H.length}</b><span>${H.length > 1 ? 'vols préparés' : 'vol préparé'}</span></p></div>${panne ? `<p>${esc(panne)}</p>` : ''}</section>
        <section class="p-carte"><h3>Ce qui est revenu</h3>${L.length ? `<ol class="l-al">${L.slice(0, 3).map(([f, n]) => `<li><b>${N[f][0]}</b><span>dans ${n} vol${n > 1 ? 's' : ''} préparé${n > 1 ? 's' : ''} sur ${H.length}</span></li>`).join('')}</ol>` : `<p>${H.length ? 'Aucune alerte dans tes préparations de ce mois.' : 'Aucun vol préparé ce mois-ci sur cet appareil.'}</p>`}</section>
        ${p ? `<section class="p-carte"><h3>Un point à travailler</h3><p>${esc(N[p][1])}</p>${N[p][2] ? `<div class="p-actes"><button type="button" class="p-bt p-fort" data-o="${N[p][2]}">${esc(N[p][3])}</button></div>` : ''}</section>` : ''}
        <p class="p-mot">Compté depuis janvier 2027 pour les alertes, sur cet appareil seulement. Le site compte, il ne note pas ton pilotage. Parles-en avec ton instructeur.</p>`;
    };
    z.addEventListener('click', (e) => { const b = e.target.closest('[data-m], [data-o]'); if (!b) return; if (b.dataset.o) { K.ouvre(b.dataset.o); return; } m = saute(m, +b.dataset.m); dessine(); const c = z.querySelector(`[data-m="${b.dataset.m}"]`); (c.disabled ? z.querySelector('[data-m="-1"]') : c).focus(); });
    dessine();
  };
  window.AWW_bilan.note = note;
})();
