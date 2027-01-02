/* Vol en montagne : le passage du relief d'une branche, en coupe, heure par heure (vent, nuages, marge), et les cols vérifiés à côté.
   Seuils : marge de 1000 ft, 2000 ft dès 20 kt de vent ; renoncer au-delà de 25 kt (FAA-P-8740-60 ; OFAC suisse pour les marges). Calcul de base : mountainOf et creteHeures (prepavol.js). */
(function () {
  const R = Math.PI / 180, nb = (x) => Math.round(x).toLocaleString('fr-FR'), rond = (x) => Math.round(x / 100) * 100;
  const kt = (h) => (h.wind ? h.wind.spd : null);
  // vent en travers de la route, en kt : si tu longes la chaîne, un des deux côtés est sous le vent
  const travers = (w, route) => Math.abs(w.spd * Math.sin((w.dir - route) * R));
  // vent le long de la route : positif, il pousse (tu arrives côté au vent) ; négatif, il est de face (tu arrives côté sous le vent, dans les rabattants)
  const pousse = (w, route) => -w.spd * Math.cos((w.dir - route) * R);
  /* niveau d'une heure : 0 rien de gênant dans la prévision, 1 à surveiller, 2 à éviter, null non prévu.
     relief, ft : point haut et croisière (ft) ; h : { wind, nuage } ; route : pour le vent de travers ; marge : kt → ft à garder ; onde : texte ou null */
  function niveau(relief, ft, h, marge, onde, route) {
    const non = [], bof = [], min = Math.ceil((relief + marge(kt(h))) / 100) * 100;
    if (ft < min) non.push(`trop bas : il faut ${nb(min)} ft`);
    if (h.wind && h.wind.spd > 25) non.push(`vent ${Math.round(h.wind.spd)} kt sur la crête : renonce`); else if (h.wind && h.wind.spd >= 20) bof.push(`vent ${Math.round(h.wind.spd)} kt sur la crête : turbulence`);
    if (h.wind && route != null && travers(h.wind, route) >= 15) bof.push('vent de travers : un des deux côtés est sous le vent');
    if (h.nuage) non.push('nuages prévus à hauteur du passage'); if (onde) bof.push('onde de relief possible');
    const manque = [!h.wind && 'vent', h.nuage == null && 'nuages'].filter(Boolean);
    return { min, lv: non.length ? 2 : manque.length ? null : bof.length ? 1 : 0, why: [...non, ...bof, ...(manque.length ? [`${manque.join(' et ')} : prévision absente`] : [])] };
  }
  console.assert((() => { const m = (k) => (k != null && k < 20 ? 1000 : 2000), w = (spd) => ({ wind: { dir: 180, spd }, nuage: false }), n = (ft, h, o) => niveau(6000, ft, h, m, o).lv;
    return n(7000, w(10)) === 0 && n(6900, w(10)) === 2 && n(7500, w(20)) === 2 && n(8000, w(20)) === 1 && n(9500, w(26)) === 2 && n(9500, { wind: null, nuage: false }) === null && n(9500, { ...w(5), nuage: null }) === null && n(9500, { ...w(5), nuage: true }) === 2 && n(9500, w(18), 'onde') === 1
      && niveau(6000, 7000, w(20), m).min === 8000 && niveau(6000, 9500, { wind: null, nuage: false }, m).min === 8000 && niveau(6000, 9500, { wind: { dir: 200, spd: 19 }, nuage: false }, m, null, 128).lv === 1 && niveau(6000, 9500, { wind: { dir: 200, spd: 19 }, nuage: false }, m, null, 200).lv === 0 && Math.round(pousse({ dir: 180, spd: 20 }, 180)) === -20 && Math.round(pousse({ dir: 180, spd: 20 }, 0)) === 20; })(), 'montagne : niveau d\'une heure, sens du vent');
  // où insérer un point de passage pour allonger le moins possible : rang dans la liste des points intermédiaires, et NM en plus
  function insere(P, c, dist) { let best = null; for (let i = 0; i + 1 < P.length; i++) { const d = dist(P[i], c) + dist(c, P[i + 1]) - dist(P[i], P[i + 1]); if (!best || d < best.d) best = { i, d }; } return best; }
  console.assert((() => { const d = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]), r = insere([[0, 0], [0, 10], [0, 20]], [1, 15], d); return r.i === 1 && r.d > 0 && r.d < 1; })(), 'montagne : place du col dans la route');

  // montée au tableau du manuel : NM depuis le départ pour atteindre une altitude ; null : tableau absent
  function monteeNm(T, de, a) { const t = T.climb && T.climb.table; if (!t || a > t[t.length - 1][0]) return null; const at = (x) => { for (let i = 1; i < t.length; i++) if (x <= t[i][0]) return t[i - 1][3] + (t[i][3] - t[i - 1][3]) * (Math.max(0, x) - t[i - 1][0]) / (t[i][0] - t[i - 1][0]); return null; }; return at(a) - at(de); }
  // taux de montée (ft/min) au tableau du manuel, à cette altitude-densité : la moyenne d'une tranche vaut en son milieu, entre deux milieux on interpole. null hors du tableau
  function tauxA(T, a) {
    const t = T.climb && T.climb.table; if (!t || t.length < 3 || a > t[t.length - 1][0]) return null;
    const M = t.slice(1).map((l, i) => [(l[0] + t[i][0]) / 2, (l[0] - t[i][0]) / (l[1] - t[i][1])]); if (a <= M[0][0]) return M[0][1];
    const j = Math.min(M.length - 1, M.findIndex((m) => m[0] >= a) < 0 ? M.length - 1 : M.findIndex((m) => m[0] >= a)), [x0, y0] = M[j - 1], [x1, y1] = M[j]; return Math.max(0, y0 + (y1 - y0) * (a - x0) / (x1 - x0));
  }
  // masse à ne pas dépasser pour garder vz ft/min. Plus léger, l'avion monte au moins comme l'inverse de la masse (la puissance pour voler baisse aussi) : c'est donc une limite prudente
  const masseMax = (T, a, vz) => { const v = tauxA(T, a); return v == null ? null : Math.min(T.mtow, Math.floor(T.mtow * v / vz / 5) * 5); };
  console.assert((() => { const T = { mtow: 1000, climb: { table: [[0, 0, 0, 0], [5000, 10, 0, 0], [10000, 30, 0, 0]] } }; return tauxA(T, 2000) === 500 && tauxA(T, 5000) === 375 && tauxA(T, 7500) === 250 && tauxA(T, 10000) === 125 && tauxA(T, 12000) === null && masseMax(T, 7500, 300) === 830 && masseMax(T, 4000, 300) === 1000 && masseMax({ climb: {} }, 1, 1) === null; })(), 'montagne : masse');
  console.assert(monteeNm({ climb: { table: [[0, 0, 0, 0], [2000, 3, 2, 4], [4000, 6, 3, 9]] } }, 1000, 3000) === 4.5 && monteeNm({ climb: {} }, 0, 3000) === null && monteeNm({ climb: { table: [[0, 0, 0, 0], [2000, 3, 2, 4]] } }, 0, 3000) === null, 'montagne : montée');

  function coupe(b, m, h, n, cols) {
    const P = b.vprofile.profile.filter((p) => Math.abs(p.along - m.hi.along) <= 12), W = 720, H = 300, x0 = P[0].along, x1 = P[P.length - 1].along, ft = m.lg.ft || b.f.ft, haut = Math.max(ft, n.min) + 1200, bas = Math.max(0, Math.min(...P.map((p) => p.ft)) - 600);
    const X = (a) => (a - x0) / (x1 - x0 || 1) * W, Y = (z) => H - (z - bas) / (haut - bas) * H, xc = X(m.hi.along), sol = P.map((p) => `${X(p.along).toFixed(1)},${Y(p.ft).toFixed(1)}`).join(' '), v = h.wind ? pousse(h.wind, m.lg.tm ?? m.lg.tc) : 0;
    const bord = (y, t, k, fin) => `<text x="${fin ? W - 8 : 8}" y="${y}" class="m-t ${k}"${fin ? ' text-anchor="end"' : ''}>${t}</text>`;
    // filets d'air : montent au vent, plongent sous le vent ; dessin de principe, pas un calcul d'écoulement
    const s = v >= 0 ? 1 : -1, filet = (e) => { const y = Y(m.hi.ft + e), a = [xc - s * 260, y + 34], c = [xc, y], d = [xc + s * 90, y + 52], f = [xc + s * 230, y + 40]; return `<path class="m-air" d="M${a} C${xc - s * 120},${y + 26} ${xc - s * 60},${c[1]} ${c} S${xc + s * 55},${y + 50} ${d} S${xc + s * 190},${y + 34} ${f}"/><path class="m-fl" transform="translate(${f}) scale(${s},1)" d="M0,-6 L11,0 L0,6 Z"/>`; };
    const sousVent = Math.abs(v) >= 8 ? `<rect class="m-lee" x="${v > 0 ? xc : 0}" y="0" width="${v > 0 ? W - xc : xc}" height="${H}"/><text class="m-t m-rab" x="${v > 0 ? W - 8 : 8}" y="${H - 12}"${v > 0 ? ' text-anchor="end"' : ''}>sous le vent : rabattants</text>${filet(350)}${filet(900)}` : '';
    const nm = cols.filter((c) => c.d < .5 && c.along >= x0 && c.along <= x1).slice(0, 1).map((c) => `<text class="m-t m-col" x="${Math.max(60, Math.min(W - 60, X(c.along)))}" y="${Y(m.hi.ft) + 40}" text-anchor="middle">${window.AWW.esc(c.n)}</text>`).join('');
    const yc = Y(ft), ym = Y(n.min), pres = Math.abs(yc - ym) < 20;
    return `<svg viewBox="0 0 ${W} ${H}" class="m-coupe" role="img" aria-label="Coupe du relief : point haut ${m.hi.ft} ft, croisière ${ft} ft, altitude à tenir ${n.min} ft"><polygon class="m-sol" points="0,${H} ${sol} ${W},${H}"/>${sousVent}
      <line class="m-min" x1="0" x2="${W}" y1="${ym}" y2="${ym}"/><line class="m-moi" data-lv="${ft < n.min ? 2 : 0}" x1="0" x2="${W}" y1="${yc}" y2="${yc}"/>${bord(yc + (pres && yc > ym ? 20 : -8), `toi ${nb(ft)} ft`, 'm-tmoi')}${bord(ym + (pres && ym >= yc ? 20 : -8), `à tenir ${nb(n.min)} ft`, 'm-tmin', true)}<circle class="m-pt" cx="${xc}" cy="${Y(m.hi.ft)}" r="5"/>${nm}</svg>
      <div class="m-axe"><span>${A(b, m, x0)}</span><span>relief ${nb(m.hi.ft)} ft</span><span>${A(b, m, x1)}</span></div>`;
  }
  const A = (b, m, a) => `${Math.round(Math.abs(a - m.hi.along))} NM ${a < m.hi.along ? 'avant' : 'après'}`;

  window.AWW_montagne = (z, trip) => {
    const AW = window.AWW, PV = AW.prep, esc = AW.esc, T = (trip || []).flatMap((b, k) => (b.mountain ? b.mountain.legs.map((m) => ({ b, m, k })) : []));
    if (!T.length) { z.innerHTML = '<p class="p-vide">Pas de relief marqué sur cette route : le point le plus haut est sous 3000 ft, ou une branche sous 2500 ft.</p>'; return; }
    let i = T.reduce((q, x, n) => (x.m.hi.ft > T[q].m.hi.ft ? n : q), 0), H = [], k = 0, vz = +AW.store.get('vzMont', 300) || 300;
    z.innerHTML = `${T.length > 1 ? `<label class="m-choix">Passage<select data-m="branche">${T.map((x, n) => `<option value="${n}">${esc(x.m.lg.from)} → ${esc(x.m.lg.to)}, ${nb(x.m.hi.ft)} ft</option>`).join('')}</select></label>` : ''}<section class="p-carte m-tete"></section><p class="m-creneau"></p><div class="m-heures" role="group" aria-label="Heure du passage, UTC"></div><section class="p-carte m-faits"></section><section class="p-carte m-cols"></section>
      <details class="p-carte"><summary>Règles à garder en tête</summary><ul class="m-regles">${PV.MOUNTAIN_RULES.map((r) => `<li>${esc(r)}</li>`).join('')}</ul></details><p class="p-mot">Calcul d'aide, fait sur l'altitude du relief sous ta route, pas à côté. Les filets d'air sont un dessin de principe. Marges : FAA et office suisse de l'aviation civile. Le vol en montagne s'apprend avec un instructeur.</p>`;
    const $ = (s) => z.querySelector(s);
    const val = (n) => { const { b, m } = T[i], h = H[n], onde = h.wind && PV.waveRisk({ ...m, wind: h.wind }); return { ...niveau(m.hi.ft, m.lg.ft || b.f.ft, h, (v) => PV.margeCrete(v) + (m.perte || 0), onde, m.lg.tm ?? m.lg.tc), onde }; };
    function branche() {
      const { b, m } = T[i], P = (b.legs.reduce((s, l) => (s.fin ? s : l === m.lg ? { min: s.min + l.min * (m.hi.along - m.along0) / (l.dist || 1), fin: true } : { min: s.min + l.min }), { min: 0 })).min, passe = b.depT.getTime() + P * 6e4;
      H = PV.creteHeures(b, m, passe); k = H.reduce((q, h, n) => (Math.abs(h.t - passe) < Math.abs(H[q].t - passe) ? n : q), 0); T[i].prevu = k; heures(); dessine();
    }
    function heures() {
      const MOT = { 0: 'rien de gênant prévu', 1: 'à surveiller', 2: 'à éviter' };
      $('.m-heures').innerHTML = H.map((h, n) => { const v = val(n); return `<button type="button" data-h="${n}" data-lv="${v.lv ?? 'x'}" aria-pressed="${n === k}" aria-label="${PV.utc(new Date(h.t))}, ${MOT[v.lv] || 'prévision incomplète'}${n === T[i].prevu ? ', heure prévue du passage' : ''}"><b>${new Date(h.t).getUTCHours()} h</b><span>${h.wind ? `${Math.round(h.wind.spd)} kt` : '–'}</span><i>${v.lv === 0 ? '✓' : v.lv === 1 ? '!' : v.lv === 2 ? '✕' : '?'}</i></button>`; }).join('');
      const la = T[i].m.hi.p, S = window.AWW_decor3d.soleil, c0 = PV.creneau(H.map((h, n) => ({ t: h.t, lv: h.t < Date.now() - 36e5 ? null : val(n).lv, jour: S(h.t, ...la)[2] > .05 }))), hh = (t) => `${new Date(t).getUTCHours()} h`;   // soleil 3° au-dessus de l'horizon au moins
      $('.m-creneau').innerHTML = c0 ? `<b>${c0.lv ? 'Moins mauvais créneau, à surveiller' : 'Meilleur créneau'} : ${c0.a > c0.de ? `${hh(c0.de)} à ${hh(c0.a)}` : `vers ${hh(c0.de)}`} UTC.</b> ${new Date(c0.de).getUTCHours() < 11 ? 'Préfère le matin : l\'air est plus calme.' : 'L\'après-midi, l\'air chauffé brasse près du relief.'} C'est l'heure du passage, sans les orages : lis le TAF.` : H.some((h, n) => h.t >= Date.now() - 36e5 && val(n).lv != null) ? 'Aucun créneau de jour correct dans la prévision.' : 'Meilleur créneau inconnu : prévision incomplète.';
      const p = z.querySelector(`[data-h="${k}"]`), c = $('.m-heures'); if (p) c.scrollLeft = p.offsetLeft - c.clientWidth / 2 + 30;
    }
    function cols() {   // cols à moins de 15 NM du point haut, avec le détour
      const { b, m, k: et } = T[i], h = H[k], mg = PV.margeCrete(kt(h)) + (m.perte || 0), f = b.f, W = String(f.wps || '').split(/[\s,;]+/).filter(Boolean), pts = [f.dep, ...W, f.arr].map((id) => PV.resolvePt(id)).filter(Boolean).map((p) => [+p.la, +p.lo]);
      return PV.COLS.map(([n, alt, la, lo]) => { const q = PV.routeDist([la, lo], b.pts), x = insere(pts, [la, lo], PV.distNm); return { n, ft: Math.round(alt * 3.281), la, lo, d: q.d, along: q.along, loin: PV.distNm(m.hi.p, [la, lo]), min: Math.ceil((alt * 3.281 + mg) / 100) * 100, plus: x.d, rang: x.i, ok: et === 0 && pts.length === W.length + 2 }; }).filter((c) => c.loin <= 15).sort((x, y) => x.min - y.min || x.plus - y.plus);
    }
    function dessine() {
      const { b, m } = T[i], h = H[k], n = val(k), C = cols(), f = b.f, ft = m.lg.ft || f.ft, v = h.wind ? pousse(h.wind, m.lg.tm ?? m.lg.tc) : null, dep = +(AW.aptByIcao[f.dep] || {}).elev || 0, nm = m.hi.along, mt = monteeNm(f.T, dep, n.min);
      const titre = n.lv === 0 ? 'Rien de gênant dans la prévision' : n.lv === 1 ? 'À surveiller' : n.lv === 2 ? 'À éviter' : 'Prévision incomplète';
      $('.m-tete').dataset.lv = n.lv ?? 'x'; $('.m-tete').innerHTML = `<p class="m-quand">${esc(PV.utc(new Date(h.t)))}${k === T[i].prevu ? ', heure prévue du passage' : ''}</p><h3>${titre}</h3>${n.why.length ? `<p>${esc(n.why.join(' · '))}</p>` : ''}${b.elevErr ? `<p><b>${esc(b.elevErr)}</b></p>` : ''}${coupe(b, m, h, n, C)}<div class="p-actes"><button type="button" class="p-bt" data-voir>Voir depuis le poste de pilotage</button></div>`;
      const da = h.T != null && h.ft != null ? ft + 118.8 * (h.T - 1.98 * (ft - h.ft) / 1000 - (15 - 1.98 * ft / 1000)) : null, L = [];
      L.push(['Altitude à tenir', `${nb(n.min)} ft`, `${nb(PV.margeCrete(kt(h)))} ft au-dessus du relief (${nb(m.hi.ft)} ft)${h.wind ? '' : ', la marge des jours de vent : il est inconnu'}${m.perte ? `, plus ${nb(m.perte)} ft : l'air est froid ou la pression basse, tu es plus bas que ce qu'affiche l'altimètre` : ''}. Ta croisière : ${nb(ft)} ft.`]);
      L.push(['Vent sur la crête', h.wind ? `${PV.r3(h.wind.dir)}° / ${Math.round(h.wind.spd)} kt` : 'prévision absente', v == null ? 'À vérifier avant de partir.' : Math.abs(v) < 8 ? (travers(h.wind, m.lg.tm ?? m.lg.tc) >= 8 ? '<b>Il souffle en travers de ta route : si tu longes la chaîne, un des deux côtés est sous le vent.</b> Vole du côté au vent, ou écarte-toi du relief.' : 'Faible : l\'effet dépend de chaque vallée.') : v > 0 ? 'Il te pousse : tu montes côté au vent, les rabattants t\'attendent après la crête.' : '<b>Il est de face : tu arrives côté sous le vent. Les rabattants sont avant la crête, prends ton altitude bien plus tôt.</b>']);
      if (n.onde) L.push(['Onde et rotors', 'possible', esc(n.onde)]);
      L.push(['Nuages au passage', h.nuage == null ? 'prévision absente' : h.nuage ? 'oui' : 'aucun prévu', h.iso0 != null ? `Température de 0 °C vers ${nb(rond(h.iso0))} ft${h.nuage && h.iso0 < n.min + 1000 ? ' : <b>givrage possible</b>' : ''}.${h.nuage == null ? ' Regarde la TEMSI pour les nuages.' : ''}` : 'Regarde la TEMSI.']);
      const dp = h.T != null && h.ft != null ? Math.max(n.min, n.min + 118.8 * (h.T - 1.98 * (n.min - h.ft) / 1000 - (15 - 1.98 * n.min / 1000))) : null, mx = dp && masseMax(f.T, dp, vz), ma = b.mb && b.mb.mass;
      L.push(['Masse en montagne', dp == null ? 'température absente' : mx == null ? 'inconnue' : `${nb(mx)} kg au plus`, `${dp == null ? 'Sans la température, le site ne peut pas la calculer.' : mx == null ? 'Le site n\'a pas le tableau de montée de cet avion à cette altitude : lis le manuel.' : `Pour monter encore au passage. Tu décolles à ${ma ? `${nb(ma)} kg` : 'une masse inconnue'}${ma > mx ? ` : <b>trop lourd de ${nb(ma - mx)} kg</b>` : ''}. À la masse maximale, le manuel donne ${nb(Math.round(tauxA(f.T, dp) / 10) * 10)} ft/min. Valeurs du manuel, moteur neuf et air calme : garde une marge.`}${mx == null ? '' : ` <label class="m-vz">Taux à garder <select data-m="vz">${[200, 300, 500].map((x) => `<option value="${x}"${x === vz ? ' selected' : ''}>${x} ft/min</option>`).join('')}</select></label>`}`]);
      if (da != null) L.push(['Altitude-densité', `${nb(rond(da))} ft`, `À ${nb(ft)} ft de croisière. C'est l'altitude que ressentent le moteur et l'aile.`]);
      if (T[i].k === 0 || m.along0 === 0) L.push(['Montée', mt == null ? 'inconnue' : `${Math.ceil(mt)} NM`, mt == null ? `Le site n'a pas le tableau de montée de cet avion jusqu'à ${nb(n.min)} ft : lis le manuel. Le point haut est à ${Math.round(nm)} NM de ${esc(f.dep)}.` : `Pour atteindre ${nb(n.min)} ft depuis ${esc(f.dep)}, au tableau du manuel, sans vent. Le point haut est à ${Math.round(nm)} NM${mt > nm - 5 ? ' : <b>trop court, monte en spirale avant de t\'engager</b>' : ''}.`]);
      else { const a = PV.altiPrevue(b, nm); L.push(['Montée', `${nb(rond(a))} ft prévus`, a < n.min - 50 ? '<b>Trop bas au point haut : prends l\'altitude avant de t\'engager.</b>' : 'Altitude atteinte avant le point haut, montée au manuel, sans vent.']); }
      L.push(['Pour redescendre', m.valley.length ? esc(m.valley[0].a.icao) : 'aucun', m.valley.length ? m.valley.map((x) => `${esc(x.a.icao)} ${esc(x.a.name)}, au ${PV.r3(x.brg)}° à ${Math.round(x.d)} NM (${nb(x.a.elev)} ft)${m.verifie ? `, joignable en palier, relief ${nb(x.crete)} ft` : ''}`).join('<br>') : m.verifie ? 'Aucun terrain à moins de 30 NM que tu puisses rejoindre tout droit en palier, 500 ft au-dessus du relief.' : 'Aucun terrain bas à moins de 30 NM du point haut.', ]);
      if (m.valley.length && !m.verifie) L[L.length - 1][2] += '<br>Relief entre les deux non vérifié.';
      if (m.derriere && m.derriere.length) L[L.length - 1][2] += `<br>Relief trop haut entre les deux : ${m.derriere.map((x) => `${esc(x.a.icao)} (relief ${nb(x.crete)} ft)`).join(', ')}.`;
      L.push(['Radio', PV.FREQ_MONTAGNE, 'Fréquence montagne, si l\'information de vol ne répond pas.']);
      $('.m-faits').innerHTML = `<h3>Au passage</h3><dl>${L.map(([a, c, d]) => `<div><dt>${a}</dt><dd><b>${c}</b>${d ? `<span>${d}</span>` : ''}</dd></div>`).join('')}</dl><p class="m-regle">Aborde la crête à 45°, jamais de face : le demi-tour vers la vallée reste possible jusqu'au bout.</p>`;
      $('.m-cols').innerHTML = `<h3>Cols à côté</h3>${C.length ? `<div class="m-liste">${C.slice(0, 6).map((c, q) => `<div><b>${esc(c.n)}</b><span>${nb(c.ft)} ft, à passer à ${nb(c.min)} ft${c.min > ft ? ' <b>(plus haut que ta croisière)</b>' : ''} · ${c.d < .5 ? 'sur ta route' : `à ${c.d.toLocaleString('fr-FR', { maximumFractionDigits: 1 })} NM de ta route, ${c.plus < 1 ? 'moins de 1 NM' : `${Math.round(c.plus)} NM`} en plus`}</span>${c.ok && c.d >= .5 ? `<button type="button" class="p-bt" data-col="${q}">Passer par ce col</button>` : ''}</div>`).join('')}</div><p class="p-mot">Le col est ajouté à ta route dans « Préparer ». Calcule ensuite : le relief est relu sur le nouveau trajet, il peut être plus haut avant ou après le col.</p>` : `<p>${b.colsErr ? 'Liste des cols non lue : réessaie avec du réseau.' : 'Aucun col vérifié à moins de 15 NM.'} Le calcul se fait sur le relief de ta route.</p>`}`;
      T[i].C = C;
    }
    z.addEventListener('change', (e) => { if (e.target.dataset.m === 'branche') { i = +e.target.value; branche(); } if (e.target.dataset.m === 'vz') { vz = +e.target.value; AW.store.set('vzMont', vz); dessine(); $('[data-m="vz"]').focus(); } });
    z.addEventListener('click', (e) => {
      const x = e.target.closest('button'); if (!x) return;
      if ('voir' in x.dataset) { const { b, m, k: et } = T[i]; window.AWW_kit.ouvre('survol', { trip, vers: { et, nm: Math.max(0, m.hi.along - 4) } }); }   // 4 NM avant le point haut
      if (x.dataset.h) { k = +x.dataset.h; z.querySelectorAll('[data-h]').forEach((q) => q.setAttribute('aria-pressed', q === x)); dessine(); }
      if (x.dataset.col) { const c = T[i].C[+x.dataset.col], f = AW.store.get('prep2.form', {}), W = String(T[i].b.f.wps || '').split(/[\s,;]+/).filter(Boolean); W.splice(c.rang, 0, `${c.la.toFixed(4)}/${c.lo.toFixed(4)}`); window.AWW_kit.prepare({ ...f, wps: W.join(' ') }); }
    });
    if (T.length > 1) $('[data-m]').value = i; branche();
  };
})();
