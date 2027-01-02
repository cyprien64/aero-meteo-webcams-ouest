/* Et si j'étais parti ? : un vol annulé est gardé (« Je ne pars pas »), puis comparé aux METAR réels de l'heure prévue, au départ, sur la route et à l'arrivée.
   Archive publique des METAR de l'université de l'Iowa (codes des terrains et heures demandés, rien d'autre). Un METAR ne dit pas tout : l'écran le rappelle et ne pousse jamais à partir. */
(function () {
  const A = window.AWW, K = window.AWW_kit; if (!A || !K || !A.parseMetar) return;
  const { esc, store } = A, CLE = 'parti', MAXI = 60, H = 36e5, MARGE = 45 * 6e4, RAYON = 15, URL_IEM = 'https://mesonet.agron.iastate.edu/cgi-bin/request/asos.py', fini = Number.isFinite;
  const nm = (a, b) => A.distKm(+a[0], +a[1], +b[0], +b[1]) / 1.852;

  // ---------- calculs
  // stations : départ, arrivée et route (moins de 15 NM), avec l'heure de passage. S : [{ i, la, lo }] qui publient un METAR ; B : [{ dep, arr, t0, t1, a, b, L: [[la, lo]…] }]
  function stations(B, S) {
    const M = {}, pose = (i, t, w, d) => { const x = M[i] = M[i] || { i, t0: t, t1: t, w, d: Math.round(d) }; x.t0 = Math.min(x.t0, t); x.t1 = Math.max(x.t1, t); if (w !== 'route' && x.w === 'route') { x.w = w; x.d = Math.round(d); } };
    const proche = (p) => S.map((s) => [nm(p, [s.la, s.lo]), s.i]).filter((x) => x[0] < RAYON).sort((x, y) => x[0] - y[0])[0];
    B.forEach((b) => {
      [[b.a, b.t0, `départ ${b.dep}`], [b.b, b.t1, `arrivée ${b.arr}`]].forEach(([p, t, w]) => { const s = proche(p); if (s) pose(s[1], t, w, s[0]); });
      const long = b.L.slice(1).map((p, i) => nm(b.L[i], p)), tot = long.reduce((s, v) => s + v, 0) || 1; let fait = 0;
      b.L.slice(1).forEach((p, i) => { const a = b.L[i], n = Math.max(1, Math.ceil(long[i] / 5)); for (let k = 0; k <= n; k++) { const q = [a[0] + (p[0] - a[0]) * k / n, a[1] + (p[1] - a[1]) * k / n], s = proche(q); if (s) pose(s[1], b.t0 + (b.t1 - b.t0) * (fait + long[i] * k / n) / tot, 'route', s[0]); } fait += long[i]; });
    });
    return Object.values(M).sort((x, y) => x.t0 - y.t0).slice(0, 12);
  }
  // un METAR : 2 vol à vue impossible ou orage, 1 marginal ou hors de mes minimums, 0 bon ; null : illisible
  function juge(m, mins = {}, qfus = []) {
    if (!m) return { lv: null, w: 'METAR illisible' }; const vis = m.visib == null ? null : String(m.visib).includes('+') ? 10 : m.visib * 1.60934, c = (m.clouds || []).filter((x) => ['BKN', 'OVC', 'OVX'].includes(x.cover) && x.base != null).map((x) => x.base), pl = c.length ? Math.min(...c) : null, W = [];
    if (/TS/.test(m.wxString || '')) W.push('orage'); if (vis != null && vis < 4.99) W.push(`visibilité ${String(Math.round(vis * 10) / 10).replace('.', ',')} km`); if (pl != null && pl < 1000) W.push(`plafond ${pl} ft`); if (/FZ(RA|DZ|FG)/.test(m.wxString || '')) W.push('givrage au sol'); if (W.length) return { lv: 2, w: W.join(', ') };
    const moi = A.minimaCheck(m, mins, qfus), su = moi.filter((x) => !/inconnu/.test(x)); if (su.length) return { lv: 1, w: su.join(', ') }; if (m.fltCat === 'UNK' || vis == null) return { lv: null, w: 'capteur en panne' };
    if (m.fltCat !== 'VFR') return { lv: 1, w: `marginal : ${pl != null && pl <= 3000 ? `plafond ${pl} ft` : `visibilité ${String(Math.round(vis * 10) / 10).replace('.', ',')} km`}` }; if ((m.wgst || 0) >= 25) return { lv: 1, w: `rafales ${m.wgst} kt` }; return { lv: 0, w: 'bon pour le vol à vue' };
  }
  // pire METAR autour du passage, et le pire de chaque heure de T0 à T1. O : [{ i, t, raw }]
  function compare(v, O) {
    const L = v.S.map((s) => {
      const V = O.filter((o) => o.i === s.i).map((o) => ({ t: o.t, raw: o.raw, ...juge(A.parseMetar(o.raw), v.mins, s.q || []) })), n = V.filter((o) => o.t >= s.t0 - MARGE && o.t <= s.t1 + MARGE), su = n.filter((o) => o.lv != null), p = su.sort((a, b) => b.lv - a.lv || a.t - b.t)[0] || n[0] || null, F = [];
      for (let t = Math.floor((v.dep - 3 * H) / H) * H; t <= v.fin + 3 * H; t += H) { const q = V.filter((o) => o.t >= t && o.t < t + H && o.lv != null).map((o) => o.lv); F.push([t, q.length ? Math.max(...q) : null]); }
      return { i: s.i, w: s.w, d: s.d, lv: p ? p.lv : null, why: p ? p.w : 'aucun METAR', raw: p ? p.raw : '', F };
    });
    const su = L.filter((x) => x.lv != null), pire = su.length ? Math.max(...su.map((x) => x.lv)) : null, bouts = ['départ', 'arrivée'].every((w) => su.some((x) => x.w.startsWith(w))) || (v.S.length === 1 && su.length === 1);
    return { lv: pire === 2 ? 2 : bouts ? pire : null, L };   // un bout sans METAR : seul un mauvais temps prouvé permet de conclure
  }
  // bon aux deux bouts, mais une station de la route sans METAR : ne jamais écrire « bon partout »
  const trou = (r) => r.lv === 0 && r.L.some((x) => x.lv == null);
  const bilan = (V) => { const M = V.filter((v) => v.why === 'meteo' && v.r && v.r.lv != null); return { n: M.length, 2: M.filter((v) => v.r.lv === 2).length, 1: M.filter((v) => v.r.lv === 1).length, 0: M.filter((v) => v.r.lv === 0).length }; };
  console.assert((() => {
    const t = Date.UTC(2027, 0, 5, 12), S = [{ i: 'AAAA', la: 43, lo: 0 }, { i: 'BBBB', la: 43.5, lo: 0 }, { i: 'CCCC', la: 44, lo: 0 }, { i: 'LOIN', la: 47, lo: 0 }], s = stations([{ dep: 'AAAA', arr: 'CCCC', t0: t, t1: t + 2 * H, a: [43, 0], b: [44, 0], L: [[43, 0], [44, 0]] }], S);
    const m = (i, h, x) => ({ i, t: t + h * H, raw: `${i} 051200Z 24005KT ${x} 12/05 Q1015` }), v = { dep: t, fin: t + 2 * H, S: s, mins: {} }, bon = compare(v, [m('AAAA', 0, 'CAVOK'), m('BBBB', 1, 'CAVOK'), m('CCCC', 2, 'CAVOK'), m('CCCC', -2, '0400 FG VV001')]), non = compare(v, [m('BBBB', 1, '3000 BR OVC006')]), tr = compare(v, [m('AAAA', 0, 'CAVOK')]);
    return s.map((x) => x.i).join() === 'AAAA,BBBB,CCCC' && s[0].w === 'départ AAAA' && s[1].w === 'route' && s[2].w === 'arrivée CCCC' && bon.lv === 0 && bon.L[2].F.some((f) => f[1] === 2) && non.lv === 2 && /visibilité 3 km, plafond 600 ft/.test(non.L[1].why) && tr.lv === null && !trou(bon) && trou(compare(v, [m('AAAA', 0, 'CAVOK'), m('CCCC', 2, 'CAVOK')])) && juge(A.parseMetar('LFBP 051200Z 24015G30KT CAVOK 12/05 Q1015'), {}).lv === 1 && juge(A.parseMetar('LFBP 051200Z 24015KT CAVOK 12/05 Q1015'), { wind: 10 }).lv === 1
      && bilan([{ why: 'meteo', r: { lv: 2 } }, { why: 'autre', r: { lv: 2 } }, { why: 'meteo' }, { why: 'meteo', r: { lv: 0 } }]).n === 2;
  })(), 'et si j\'étais parti : stations, METAR, bouts inconnus, bilan');

  // ---------- mémoire et archive
  const lus = () => store.get(CLE, []).filter((v) => v && v.id && Array.isArray(v.S)), garde = (v) => store.set(CLE, [v, ...lus().filter((x) => x.id !== v.id)].sort((a, b) => b.dep - a.dep).slice(0, MAXI));
  function note(trip, why) {
    const B = trip.map((b) => { const p = (i) => [+A.aptByIcao[i].la, +A.aptByIcao[i].lo], g = (b.legs || []).filter((l) => Array.isArray(l.a) && Array.isArray(l.b)); return { dep: b.f.dep, arr: b.f.arr, t0: +b.depT, t1: +b.eta, a: p(b.f.dep), b: p(b.f.arr), L: g.length ? [g[0].a, ...g.map((l) => l.b)] : [p(b.f.dep), p(b.f.arr)] }; });
    const S = stations(B, Object.keys(A.metars).filter((i) => A.metars[i]).map((i) => ({ i, la: +(A.aptByIcao[i] || A.metars[i]).la || +A.metars[i].lat, lo: +(A.aptByIcao[i] || A.metars[i]).lo || +A.metars[i].lon })).filter((s) => fini(s.la) && fini(s.lo))).map((s) => (s.w === 'route' ? s : { ...s, q: ((A.escaleOf(s.i) || {}).qfu || []).map(Number).filter((x) => x > 0) }));
    const v = { id: `${B[0].t0} ${B.map((b) => b.dep).join('-')}-${B[B.length - 1].arr}`, titre: [B[0].dep, ...B.map((b) => b.arr)].join(' → '), dep: B[0].t0, fin: B[B.length - 1].t1, why, S, mins: store.get('minima', {}) }; garde(v); return v;
  }
  const pret = (v) => Date.now() > v.fin + H;
  // METAR réels de ces stations entre deux instants : [{ i, t, raw }], dans l'ordre du temps
  async function archive(ids, t0, t1) {
    const iso = (t) => `${new Date(t).toISOString().slice(0, 16)}Z`, q = new URLSearchParams([...new Set(ids)].map((i) => ['station', i]).concat([['data', 'metar'], ['sts', iso(t0)], ['ets', iso(t1)], ['tz', 'UTC'], ['format', 'onlycomma'], ['missing', 'empty'], ['trace', 'empty'], ['report_type', '3'], ['report_type', '4']]));
    const r = await fetch(`${URL_IEM}?${q}`, { referrerPolicy: 'no-referrer' }); if (!r.ok) throw new Error(`archive ${r.status}`); const T = await r.text(); if (!T.startsWith('station,')) throw new Error('archive illisible');
    const O = T.trim().split('\n').slice(1).map((l) => { const c = l.split(','); return { i: c[0], t: Date.parse(`${c[1].replace(' ', 'T')}Z`), raw: c.slice(2).join(',').replace(/"/g, '').trim() }; }).filter((o) => /^[A-Z]{4}$/.test(o.i) && fini(o.t) && o.raw.startsWith(o.i));
    if (!O.length) throw new Error('archive vide'); return O.sort((a, b) => a.t - b.t);
  }
  async function verifie(v) { const x = { ...v, r: v.S.length ? compare(v, await archive(v.S.map((s) => s.i), v.dep - 3 * H, v.fin + 3 * H)) : { lv: null, L: [] } }; garde(x); return x; }

  // ---------- écran
  const jour = (t) => new Date(t).toLocaleString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }), hh = (t) => new Date(t).getHours(), MOT = { 2: ['stop', 'Mauvais temps confirmé'], 1: ['att', 'Météo limite'], 0: ['ok', 'Le temps est resté bon'], null: ['', 'Impossible à dire'] };
  function phrase(v) {
    const lv = v.r.lv; if (v.why !== 'meteo') return 'Tu avais renoncé pour une autre raison que la météo : rien à juger, c\'est juste pour voir.';
    return lv === 2 ? 'La météo t\'a donné raison. Tu as évité un vol à vue impossible ou dangereux à un endroit du trajet.' : lv === 1 ? 'C\'était juste quelque part sur le trajet. Renoncer était un bon choix.' : lv === 0 && trou(v.r) ? 'Les METAR étaient bons au départ et à l\'arrivée, à l\'heure prévue. Mais il manque un METAR entre les deux. Renoncer restait un choix sûr.' : lv === 0 ? `Tous les METAR du trajet étaient bons à l'heure prévue${v.r.L.length > 1 && !v.r.L.some((x) => x.w === 'route') ? ' (aucune station entre le départ et l\'arrivée)' : ''}. Renoncer restait un choix sûr avec ce que tu savais avant.` : 'Il manque le METAR du départ ou de l\'arrivée.';
  }
  const detail = (v, r) => `<ul class="pa-l">${r.L.map((x) => `<li><b>${esc(x.i)}</b><small>${esc(x.w)}${x.d > 2 ? `, à ${x.d} NM` : ''}</small><span>${esc(x.why)}</span><div class="pa-f" aria-hidden="true">${x.F.map(([t, l]) => `<i data-lv="${l == null ? '' : MOT[l][0]}"${t + H > v.dep && t <= v.fin ? ' class="pa-vol"' : ''}>${hh(t)}</i>`).join('')}</div>${x.raw ? `<details><summary>METAR retenu</summary><code>${esc(x.raw)}</code></details>` : ''}</li>`).join('')}</ul>`;
  const ligne = (v) => {
    const r = v.r, m = r && trou(r) ? ['att', 'Bon aux deux bouts, route non vérifiée'] : MOT[r ? r.lv : null];
    return `<section class="p-carte pa-v" data-v="${esc(v.id)}"><h3>${esc(v.titre)}</h3><p>${esc(jour(v.dep))}</p>${!r ? `<p class="u-etat" role="status">${pret(v) ? 'Lecture des METAR…' : 'Réponse une heure après l\'arrivée prévue. Rouvre cet écran à ce moment-là.'}</p>` : `<p class="pa-r" data-lv="${m[0]}"><b>${m[1]}</b></p><p>${phrase(v)}</p>
      ${r.L.length ? detail(v, r) : '<p>Aucune station METAR près de ce trajet.</p>'}`}
      <div class="p-actes"><button type="button" class="p-bt" data-a="oter">Retirer</button></div></section>`;
  };
  window.AWW_parti = async (z, trip) => {
    let mort = false;
    const liste = () => {
      const V = lus(), b = bilan(V), p = (n) => `${n} annulation${n > 1 ? 's' : ''}`;
      z.innerHTML = `${b.n ? `<section class="p-carte"><h3>Mes annulations pour la météo</h3><div class="l-faits pa-b"><p><b>${b[2]}</b><span>mauvais temps confirmé</span></p><p><b>${b[1]}</b><span>météo limite</span></p><p><b>${b[0]}</b><span>temps resté bon</span></p></div>${b.n >= 5 ? `<p>${b[2] + b[1] >= b[0] ? `Sur ${p(b.n)}, la plupart étaient justifiées par le temps réel.` : `Sur ${p(b.n)}, le temps est souvent resté bon. Ce n'est pas une raison de partir plus vite : regarde quelle donnée t'a fait renoncer, et parles-en avec ton instructeur.`}</p>` : ''}</section>` : ''}
        ${V.length ? V.map(ligne).join('') : '<section class="p-carte"><h3>Aucun vol annulé</h3><p>Quand tu renonces à un vol, touche « Je ne pars pas » en bas du résultat. Le site regardera ensuite le temps qu\'il a vraiment fait.</p></section>'}
        <section class="p-carte"><h3>À savoir</h3><ul class="u-l"><li>Un METAR décrit le ciel autour d'un terrain. Entre deux stations, en montagne ou sur la mer, il ne dit rien.</li><li>Il ne parle ni des NOTAM, ni des zones, ni de ta forme ou de ton avion.</li><li>Le site demande ces METAR à l'archive publique de l'université de l'Iowa : elle reçoit les codes des stations et les heures.</li><li>La liste reste sur cet appareil.</li></ul></section>`;
    };
    async function suite() { for (const v of lus().filter((x) => !x.r && pret(x)).slice(0, 5)) { try { await verifie(v); if (mort) return; liste(); } catch (e) { console.warn('METAR réels', e.message); if (mort) return; const c = [...z.querySelectorAll('.pa-v')].find((x) => x.dataset.v === v.id); if (c) c.querySelector('.u-etat').textContent = 'Archive non lue : vérifie le réseau, puis rouvre cet écran.'; } } }
    z.addEventListener('click', (e) => {
      const b = e.target.closest('[data-w], [data-a="oter"]'); if (!b) return;
      if (b.dataset.w) note(trip, b.dataset.w); else store.set(CLE, lus().filter((v) => v.id !== b.closest('[data-v]').dataset.v)); liste(); suite(); const h = z.querySelector('h3'); h.tabIndex = -1; h.focus();
    });
    if (trip) z.innerHTML = `<section class="p-carte"><h3>${esc([trip[0].f.dep, ...trip.map((b) => b.f.arr)].join(' → '))}</h3><p>${esc(jour(+trip[0].depT))}</p><p>Pourquoi tu ne pars pas ? Le site regardera ensuite le temps qu'il a vraiment fait.</p><div class="p-actes"><button type="button" class="p-bt p-fort" data-w="meteo">La météo</button><button type="button" class="p-bt" data-w="autre">Autre raison</button></div></section>`;
    else { liste(); suite(); }
    return () => { mort = true; };
  };
  Object.assign(window.AWW_parti, { stations, compare, trou, juge, archive, detail, MOT });
})();
