/* Les portes qui se ferment : à chaque minute du vol, ce que tu peux encore faire (rentrer, continuer, te poser ailleurs), et l'heure où chaque possibilité disparaît.
   Le calcul d'un déroutement est celui du plan B (`versTerrain`, prep-complements.js). Rien n'est « ouvert » en silence : ce qui n'a pas pu être contrôlé est dit. */
(function () {
  const A = window.AWW, PV = A && A.prep; if (!PV) return;
  const { esc } = A, h = (t) => new Date(t).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }).replace(':', ' h '), nom = (id) => (A.aptByIcao[id] || {}).name || id, maj = (t) => t[0].toUpperCase() + t.slice(1);

  // ---------- calculs : aucun affichage
  // x : versTerrain ou l'arrivée ; rend lv 0 ouverte, 1 ouverte mais à vérifier, 2 fermée ; c : ce qui la ferme ; d : ce qui reste à vérifier
  function etat(x, { nuit, prevu, wx, route, plus = [] }) {
    const c = [], d = [...new Set([...x.doute.filter((t) => !/^relief/.test(t)), ...plus])], dit = (w) => (w.why && w.why.length ? ` (${w.why.join(', ')})` : '');
    x.why.forEach((w) => { if (/carburant$|militaire|contourner|^fermé à cette heure/.test(w)) d.push(w.replace('fermé à cette heure', 'hors des horaires publiés')); else c.push(w.replace('tu arriverais sous ta réserve', 'sous ta réserve à l\'arrivée')); });
    if (nuit && nuit.dark && !prevu) c.push('il ferait nuit avant l\'arrivée');
    if (wx) { const i = d.indexOf('météo'); if (wx.lv === 2) c.push(`météo prévue défavorable${dit(wx)}`); else if (wx.lv >= 0 && i >= 0) d.splice(i, 1); if (wx.lv === 1) d.push(`météo moyenne au terrain${dit(wx)}`); }
    if (route && route.lv) (route.lv === 2 ? c : d).push(`${route.lv === 2 ? 'météo défavorable' : 'météo moyenne'} sur la route${dit(route)}`);
    return { lv: c.length ? 2 : d.length ? 1 : 0, c, d, min: x.min, at: +x.at, reste: x.reste };
  }
  // le pire temps prévu sur les points de la route gardés par `f` ; null si la route n'a pas de météo
  function ciel(W, f) { const Q = ((W && W.pts) || []).filter((p) => p.level != null); if (!Q.length) return null; const L = Q.filter((p) => f(p.along)), lv = Math.max(0, ...L.map((p) => p.level)); return { lv, why: lv ? [...new Set(L.filter((p) => p.level === lv).flatMap((p) => p.why || []))].slice(0, 2) : [] }; }
  // litres brûlés après m NM : le roulage et la montée d'une branche sont comptés dès son début, jamais étalés dessus
  function brules(b, m) { let s = 0, a = 0; b.legs.forEach((l, i) => { if (i && m <= a) return; const cr = Math.min(l.fuel, Math.round(Math.round(l.dist / l.gs * 60) * b.f.ff / 60)); s += l.fuel - cr + cr * Math.max(0, Math.min(1, (m - a) / l.dist)); a += l.dist; }); return s; }
  // T : heures du vol ; P : [{ id, nom, court, E: [état à chaque heure] }] ; rend les moments où une porte se ferme ou se rouvre, et celui où la plus proche encore ouverte est la plus loin
  function moments(T, P) {
    const M = []; P.forEach((p) => p.E.forEach((e, i) => { if (!i) { if (e.lv === 2) M.push({ t: T[0], p, k: 'jamais', why: e.c }); return; } const v = p.E[i - 1]; if ((e.lv === 2) !== (v.lv === 2)) M.push({ t: e.lv === 2 ? T[i - 1] : T[i], p, k: e.lv === 2 ? 'ferme' : 'ouvre', why: e.c }); }));
    const N = T.map((t, i) => { const O = P.filter((p) => p.E[i].lv < 2); return { t, i, n: O.length, min: O.length ? Math.min(...O.map((p) => p.E[i].min)) : Infinity }; });
    return { M: M.sort((a, b) => a.t - b.t), seul: N.reduce((m, x) => (x.min > m.min ? x : m)), peu: N.reduce((m, x) => (x.n < m.n ? x : m)) };
  }
  console.assert((() => {
    const f = (o, c = {}) => etat({ why: [], doute: ['relief et autres zones'], min: 9, at: 0, reste: 40, ...o }, c), T = [0, 1, 2, 3], e = (...L) => L.map(([lv, min]) => ({ lv, min, c: lv === 2 ? ['x'] : [] })), r = moments(T, [{ id: 'A', E: e([0, 5], [0, 9], [2, 12], [2, 20]) }, { id: 'B', E: e([2, 30], [1, 25], [0, 15], [0, 4]) }]);
    return f({}).lv === 0 && f({ doute: ['météo'] }).lv === 1 && f({ doute: ['météo'] }, { wx: { lv: 0 } }).lv === 0 && f({ doute: ['météo'] }, { wx: { lv: 2, why: ['brouillard'] } }).c[0] === 'météo prévue défavorable (brouillard)' && f({ why: ['pas de carburant'] }).lv === 1 && f({ why: ['fermé à cette heure'] }).d.join() === 'hors des horaires publiés' && f({ why: ['fermé par NOTAM'] }).lv === 2
      && f({ why: ['tu arriverais sous ta réserve (3 L pour 20 L)'] }).lv === 2 && f({}, { nuit: { dark: true } }).lv === 2 && f({}, { nuit: { dark: true }, prevu: true }).lv === 0
      && f({}, { wx: { lv: 1, why: ['rafales 32 kt'] } }).d[0] === 'météo moyenne au terrain (rafales 32 kt)' && f({}, { route: { lv: 2, why: ['brouillard'] } }).lv === 2 && f({}, { route: { lv: 1, why: [] } }).lv === 1 && f({ doute: ['NOTAM'] }, { plus: ['NOTAM'] }).d.length === 1
      && ((W) => ciel(W, (a) => a >= 5).lv === 2 && ciel(W, (a) => a > 10).lv === 0 && ciel({ err: 'x' }, () => true) === null)({ pts: [{ along: 0, level: 0 }, { along: 10, level: 2, why: ['brouillard'] }, { along: 20, level: 0 }] })
      && ((b) => brules(b, 0) === 6 && brules(b, 50) === 21 && brules(b, 100) === 36 && brules(b, 150) === 53)({ f: { ff: 30 }, legs: [{ dist: 100, gs: 100, fuel: 36 }, { dist: 100, gs: 100, fuel: 32 }] })
      && r.M.map((m) => `${m.p.id}${m.k}${m.t}`).join() === 'Bjamais0,Aferme1,Bouvre1' && r.seul.t === 2 && r.peu.n === 1;
  })(), 'portes : fermetures, réouvertures, moment le plus isolé');

  // les portes d'une étape : rentrer, continuer, le dégagement choisi, puis un terrain par tiers de route
  function choisis(b) {
    const tot = b.totDist, hors = new Set([b.f.dep, b.f.arr, b.f.alt]), pl = (a) => [+a.la, +a.lo], n = (x) => x.why.length * 100 + x.doute.length * 10 + x.d * 2;
    const V = A.APTS.filter((a) => /^LF/.test(a.icao) && !hors.has(a.icao) && PV.vacAt(a.icao)).map((a) => ({ a, r: PV.routeDist(pl(a), b.pts) })).filter(({ r }) => r.d <= 20).map(({ a, r }) => ({ a, r, n: n(PV.versTerrain(b, a, r.along, 'route')) })).filter((x) => x.n < 100).sort((x, y) => x.n - y.n);
    return [0, 1, 2].map((k) => V.find(({ r }) => r.along >= tot * k / 3 && r.along < tot * (k + 1) / 3 + (k === 2 ? 1 : 0))).filter(Boolean).map((x) => x.a);
  }
  function calcule(b, dec = 0, L = choisis(b)) {
    const dep = +b.depT, fin = +b.eta, total = (fin - dep) / 6e4, pas = Math.max(1, Math.ceil(total / 120)), T = []; for (let m = 0; m < total; m += pas) T.push(dep + m * 6e4); T.push(fin);
    const tot = b.totDist, vol = +PV.routePosAt(b, tot).at - dep || 1, nm = (t) => { let a = 0, z = tot; const but = dep + (t - dep) / (fin - dep || 1) * vol; for (let i = 0; i < 18; i++) { const m = (a + z) / 2; if (+PV.routePosAt(b, m).at < but) a = m; else z = m; } return (a + z) / 2; }, N = T.map((t) => (t === fin ? tot : t === dep ? 0 : nm(t)));
    // déjà nuit au départ : vol de nuit. Parti de jour, une porte qui s'ouvre de nuit est une porte de jour qui se ferme
    const D = A.aptByIcao[b.f.dep], n0 = D && PV.nightAt(new Date(dep + dec), +D.la, +D.lo), prevu = !!(n0 && n0.dark), W = (id, at) => { const p = b.dayWx && !b.dayWx.err && b.dayWx.pts.find((x) => x.id === id); return p ? PV.wxAt(p, at) : null; };
    const NO = A.NOTAM || {}, lus = Date.parse(NO.generated || '') + (NO.horizon || 24) * 36e5, ici = (i) => ({ at: T[i] + dec, brule: brules(b, N[i]) });
    // distance d'atterrissage inconnue : même règle que le verdict (prep-resultat.js), une piste de deux fois le décollage suffit
    // route : points à traverser pour cette porte (ceux devant toi, ou derrière au demi-tour) ; à une autre heure que la prévue, la météo de la route reste à vérifier
    const e = (a, x, f) => { const route = f && ciel(b.wxRoute, f); return etat(x, { nuit: PV.nightAt(x.at, +a.la, +a.lo), prevu, wx: W(a.icao, x.at), route, plus: [+x.at <= lus ? '' : 'NOTAM', (b.arrInfo && b.arrInfo.ldg) || (x.len && b.depInfo && b.depInfo.tod && x.len >= 2 * b.depInfo.tod) ? '' : 'distance d\'atterrissage', f && (!route || dec) ? 'météo de la route' : ''].filter(Boolean) }); };
    const porte = (id, titre, court) => { const a = A.aptByIcao[id]; return a && { id, nom: titre, court, E: N.map((m, i) => e(a, PV.versTerrain(b, a, m, '', ici(i)), id === b.f.dep ? (q) => q <= m : null)) }; }, boucle = b.f.dep === b.f.arr;
    const arr = A.aptByIcao[b.f.arr], X = arr && PV.versTerrain(b, arr, tot, '', { at: fin + dec, brule: b.totFuel }), suite = arr && { id: b.f.arr, nom: boucle ? 'Finir le vol' : `Continuer vers ${nom(b.f.arr)}`, court: nom(b.f.arr), E: N.map((m, i) => { const x = { ...X, why: X.why.filter((w) => !/réserve|contourner/.test(w)), min: Math.round((fin - T[i]) / 6e4), at: new Date(fin + dec), reste: Math.floor(b.loaded - b.totFuel) }; if (x.reste < b.resFuel) x.why.push(`tu arriverais sous ta réserve (${x.reste} L pour ${b.resFuel} L)`); return e(arr, x, (q) => q >= m); }) };
    const P = [porte(b.f.dep, boucle ? `Rentrer tout droit à ${nom(b.f.dep)}` : `Demi-tour vers ${nom(b.f.dep)}`, nom(b.f.dep)), suite, ...[b.f.alt && ![b.f.dep, b.f.arr].includes(b.f.alt) && b.f.alt, ...L.map((a) => a.icao)].filter(Boolean).map((id) => porte(id, `Te poser à ${nom(id)}`, nom(id)))].filter(Boolean);
    let G = null; try { G = PV.glideGaps(b); } catch (x) { console.error('portes, plané', x); }
    return { b, dec, T: T.map((t) => t + dec), N, P, plane: G && N.map((m) => !G.some((g) => m >= g.from - .5 && m <= g.to + .5)), prevu, ...moments(T.map((t) => t + dec), P) };
  }
  // la phrase du haut : le demi-tour d'abord, sinon la première porte qui se ferme
  function phrase(R) {
    const F = R.M.filter((m) => m.k === 'ferme'), J = R.M.filter((m) => m.k === 'jamais'), D = R.P[0], dj = J.find((m) => m.p === D), df = F.find((m) => m.p === D), c = (w) => w.join(', ');
    const nuit = (e) => e.c.length === 1 && /nuit/.test(e.c[0]), k = R.peu.i;
    if (!R.peu.n && R.P.some((p) => nuit(p.E[k]))) return { lv: 2, t: `À ${h(R.peu.t)}, il ne reste aucune porte de jour`, s: 'Ensuite, tu te poserais de nuit : seulement si tu es qualifié, avec un avion équipé et un terrain ouvert de nuit.' };
    if (!R.peu.n) return { lv: 2, t: `À ${h(R.peu.t)}, il ne reste aucune porte ouverte`, s: 'Change l\'heure de départ, le carburant ou la route.' };
    if (dj) return { lv: 2, t: 'Dès le décollage, le retour est fermé', s: `${maj(c(dj.why))}.` };
    if (df) return { lv: 1, t: `Jusqu'à ${h(df.t)}, tu peux rentrer à ${D.court}`, s: `Après : ${c(df.why)}. L'orange est à vérifier avant d'y compter.` };
    if (F.length) return { lv: 1, t: `Le retour reste possible. ${F[0].p.court} se ferme à ${h(F[0].t)}`, s: `Après : ${c(F[0].why)}.` };
    return { lv: R.prevu || R.P.some((p) => p.E.some((e) => e.lv)) ? 1 : 0, t: `${R.prevu ? 'Vol de nuit : aucune' : 'Aucune'} porte ne se ferme pendant le vol`, s: J.length ? `Mais ${J.map((m) => m.p.court).join(', ')} : fermé dès le départ.` : 'Lis quand même ce qui reste à vérifier.' };
  }

  // ---------- écran
  const MOT = ['ouverte', 'ouverte, à vérifier', 'fermée'];
  window.AWW_portes = (z, trip) => {
    let et = 0, dec = 0, i = 0, R = null; const C = new Map(), choix = trip.map(() => null);
    const calc = () => { const k = `${et} ${dec}`; if (!C.has(k)) C.set(k, calcule(trip[et], dec, choix[et] = choix[et] || choisis(trip[et]))); R = C.get(k); };
    const bouts = (E, f) => { const B = []; E.forEach((e, j) => { const v = f(e); if (B.length && B[B.length - 1].v === v) B[B.length - 1].b = j; else B.push({ v, a: j, b: j }); }); return B; };
    const barre = (E, f) => { const n = R.T.length - 1 || 1; return `<span class="po-b" aria-hidden="true">${bouts(E, f).map((x) => `<i data-lv="${x.v}" style="left:${(Math.max(0, x.a - .5) / n * 100).toFixed(2)}%;right:${(100 - Math.min(n, x.b + .5) / n * 100).toFixed(2)}%"></i>`).join('')}</span>`; };
    function dessine() {
      try { calc(); } catch (x) { console.error('portes', x); z.innerHTML = '<p class="p-vide" role="alert">Calcul impossible pour cette étape.</p>'; return; }
      const p = phrase(R), n = R.T.length - 1, F = R.M.find((m) => m.p === R.P[0] && m.k === 'ferme') || R.M.find((m) => m.k === 'ferme'); i = F ? R.T.indexOf(F.t) : R.seul.i;
      z.innerHTML = `${trip.length > 1 ? `<div class="t-idees po-et" role="group" aria-label="Étapes">${trip.map((b, k) => `<button type="button" data-et="${k}" aria-pressed="${k === et}">${esc(b.f.dep)} → ${esc(b.f.arr)}</button>`).join('')}</div>` : ''}
        <section class="p-carte po-haut" data-lv="${p.lv}"><h3>${esc(p.t)}</h3><p>${esc(p.s)}</p>
          <div class="po-f"><div class="po-l">${R.P.map((x) => `<div class="po-r"><b>${esc(x.nom)}</b>${barre(x.E, (e) => e.lv)}</div>`).join('')}${R.plane ? `<div class="po-r po-pl"><b>Moteur en panne : un terrain en plané</b>${barre(R.plane, (v) => (v ? 0 : 2))}</div>` : ''}<span class="po-c" aria-hidden="true"></span></div>
          <input type="range" min="0" max="${n}" value="${i}" step="1" aria-label="Moment du vol"><p class="po-h"><span>${h(R.T[0])}</span><span>${h(R.T[n])}</span></p></div>
          <ul class="po-g"><li><i data-lv="0"></i>Ouverte</li><li><i data-lv="1"></i>À vérifier</li><li><i data-lv="2"></i>Fermée</li></ul></section>
        <section class="p-carte po-m"></section>
        <section class="p-carte"><h3>Et si je pars plus tard ?</h3><div class="t-idees" role="group" aria-label="Heure de départ">${[0, 30, 60, 120].map((m) => `<button type="button" data-dec="${m * 6e4}" aria-pressed="${m * 6e4 === dec}">${m ? `+ ${m < 60 ? `${m} min` : `${m / 60} h`}` : 'Heure prévue'}</button>`).join('')}</div><p class="p-mot">Le vent reste celui de l'heure prévue. Pour un vrai calcul, change l'heure dans « Mon vol ».</p></section>
        <section class="p-carte"><h3>Les moments à retenir</h3><ul class="l-al">${R.M.map((m) => `<li><b>${m.k === 'jamais' ? 'Dès le départ' : h(m.t)} : ${esc(m.p.court)} ${m.k === 'ouvre' ? 's\'ouvre' : m.k === 'ferme' ? 'se ferme' : 'est fermé'}</b>${m.k === 'ouvre' ? '' : `<span>${esc(maj(m.why.join(', ')))}.</span>`}</li>`).join('')}${R.seul.min < Infinity ? `<li><b>${h(R.seul.t)} : le plus loin d'une porte</b><span>La plus proche est à ${R.seul.min} min de vol. ${R.seul.n} encore ouverte${R.seul.n > 1 ? 's' : ''}.</span></li>` : ''}</ul></section>
        <section class="p-carte"><h3>À savoir</h3><ul class="u-l"><li>Une porte est fermée si tu arriverais sous ta réserve, de nuit${R.prevu ? ' (pas compté ici : il fait déjà nuit au départ)' : ''}, avec une météo prévue défavorable, sur un terrain fermé par NOTAM ou une piste trop courte.</li><li>Le trajet est compté tout droit, avec le vent prévu et 2 minutes d'approche. Le relief et les zones actives ne sont pas vérifiés.</li><li>La météo de la route est celle prévue à ton premier passage. Au retour, elle aura changé : regarde le ciel avant de faire demi-tour. Vers les terrains de secours, seul le terrain est vérifié.</li><li>Le roulage et la montée sont comptés dès le départ.</li><li>La nuit commence 30 minutes après le coucher du soleil. Ces heures sont sans marge : décide avant.</li></ul></section>`;
      bouge();
    }
    const compte = (k) => { const [o, v] = [0, 1].map((l) => R.P.filter((p) => p.E[k].lv === l).length), s = o > 1 ? 's' : ''; return [o && `${o} porte${s} ouverte${s}`, v && `${v}${o ? '' : ` porte${v > 1 ? 's' : ''}`} à vérifier`].filter(Boolean).join(', ') || 'aucune porte ouverte'; };
    function bouge() {
      const n = R.T.length - 1 || 1, c = z.querySelector('.po-c'), r = z.querySelector('input'); c.style.left = `${i / n * 100}%`; r.setAttribute('aria-valuetext', `${h(R.T[i])}, ${compte(i)}`);
      const pl = R.plane && !R.plane[i];
      z.querySelector('.po-m').innerHTML = `<h3>${h(R.T[i])}, ${compte(i)}</h3><p>À ${Math.round(R.N[i])} NM du départ sur ${Math.round(R.b.totDist)}.${pl ? ' <b>Aucun terrain en plané ici.</b>' : ''}</p><ul class="po-d">${R.P.map((p) => ({ p, e: p.E[i] })).sort((x, y) => (x.e.lv === 2) - (y.e.lv === 2) || x.e.min - y.e.min).map(({ p, e }) => `<li data-lv="${e.lv}"><div><b>${esc(p.nom)}</b><span>${MOT[e.lv]}</span></div><p>${e.min} min, arrivée ${h(e.at)}, il te resterait ${Math.max(0, e.reste)} L</p>${e.c.length ? `<p class="po-n">${esc(maj(e.c.join(', ')))}</p>` : ''}${e.d.length ? `<p class="p-mot">À vérifier : ${esc(e.d.join(', '))}</p>` : ''}</li>`).join('')}</ul>`;
    }
    z.addEventListener('input', (e) => { if (e.target.type === 'range') { i = +e.target.value; bouge(); } });
    z.addEventListener('click', (e) => { const b = e.target.closest('[data-et], [data-dec]'); if (!b) return; const q = b.dataset.et != null ? `[data-et="${et = +b.dataset.et}"]` : `[data-dec="${dec = +b.dataset.dec}"]`; if (b.dataset.et != null) dec = 0; const y = z.parentElement.scrollTop; dessine(); z.parentElement.scrollTop = y; (z.querySelector(q) || z).focus({ preventScroll: true }); });
    dessine();
  };
  Object.assign(window.AWW_portes, { calcule, phrase });
})();
