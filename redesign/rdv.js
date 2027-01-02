/* Les rendez-vous du ciel : ce qui se verra de rare depuis l'avion autour d'un terrain.
   Sûrs (calcul) : la pleine lune qui se lève au coucher du soleil, les éclipses de Soleil (éléments de la NASA). Possibles (prévision Open-Meteo, une demande par terrain) : mer de nuages, sommets enneigés au couchant.
   Une belle image à aller voir, jamais un avis sur le vol : ni le verdict ni les minimums ne sont touchés. */
(function () {
  const A = window.AWW, PV = A && A.prep, K = window.AWW_kit, N = window.AWW_nuit, C = window.AWW_calendrier; if (!PV || !N || !C) return;
  const { esc, store } = A, R = Math.PI / 180, H = 36e5, J = 864e5, JOURS = 5, pad = (n) => String(n).padStart(2, '0');
  const jourDe = (t) => new Date(t).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' }), heureDe = (t) => new Date(t).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }), nb = (v) => Math.round(v).toLocaleString('fr-FR');
  const COTE = ['nord', 'nord-est', 'est', 'sud-est', 'sud', 'sud-ouest', 'ouest', 'nord-ouest'], cote = (az) => COTE[Math.round(az / 45) % 8], vers = (az) => `${/^[eo]/.test(cote(az)) ? 'à l\'' : 'au '}${cote(az)}`;

  // ---------- éclipses de Soleil : éléments de Bessel de la NASA (F. Espenak, eclipse.gsfc.nasa.gov), heure t0 en temps terrestre, dT en secondes
  const ECL = [
    { t0: Date.UTC(2027, 7, 2, 10), dT: 71.7, x: [-.019645, .5447105, -.0000444, -.0000091], y: [.160063, -.2111569, -.0001217, .0000037], d: [17.76247, -.010181, -.000004], l1: [.530596, .0000138, -.0000128], l2: [-.015464, .0000137, -.0000128], mu: [328.42249, 15.002093], f1: .0046064, f2: .0045834 },
    { t0: Date.UTC(2028, 0, 26, 15), dT: 71.9, x: [-.205226, .4742711, -.0000377, -.000007], y: [.340278, .1738579, .0000968, -.000002], d: [-18.72825, .010073, .000005], l1: [.574116, .000042, -.0000099], l2: [.027839, .0000418, -.0000099], mu: [41.8912, 14.998972], f1: .0047501, f2: .0047264 },
  ];
  // à l'instant t, vu de [la, lo] au niveau de la mer : g, diamètre du Soleil caché (0 à 1) ; r, taille de la Lune ; s, écart des centres (rayon du Soleil = 1)
  function bessel(E, t, la, lo) {
    const h = (t - E.t0) / H + E.dT / 3600, p = (a) => a.reduceRight((s, c) => s * h + c, 0), u = Math.atan(.99664719 * Math.tan(la * R)), rs = .99664719 * Math.sin(u), rc = Math.cos(u), d = p(E.d) * R, a = (p(E.mu) - E.dT * .00417807 + lo) * R;
    const xi = rc * Math.sin(a), et = rs * Math.cos(d) - rc * Math.cos(a) * Math.sin(d), ze = rs * Math.sin(d) + rc * Math.cos(a) * Math.cos(d), L1 = p(E.l1) - ze * E.f1, L2 = p(E.l2) - ze * E.f2, m = Math.hypot(p(E.x) - xi, p(E.y) - et);
    return { g: (L1 - m) / (L1 + L2), r: (L1 - L2) / (L1 + L2), s: 2 * m / (L1 + L2), haut: ze > 0 };
  }
  // part de la surface du Soleil cachée
  const cache = ({ r: k, s }) => { if (s >= 1 + k) return 0; if (s <= Math.abs(1 - k)) return Math.min(1, k * k); const a = Math.acos((s * s + 1 - k * k) / (2 * s)), b = Math.acos((s * s + k * k - 1) / (2 * s * k)); return (a - Math.sin(a) * Math.cos(a) + k * k * (b - Math.sin(b) * Math.cos(b))) / Math.PI; };
  // première et dernière minute visibles, et le maximum, Soleil au-dessus de l'horizon
  function eclipse(E, la, lo) {
    let o = null; for (let t = E.t0 - 3 * H; t <= E.t0 + 3 * H; t += 2e4) { const b = bessel(E, t, la, lo); if (b.g <= 0 || !b.haut) { if (o && !b.haut) { o.couche = true; break; } continue; } if (!o) o = { de: t, t, ...b }; o.a = t; if (b.g > o.g) Object.assign(o, { t, ...b }); }
    return o && { ...o, part: cache(o) };
  }
  // Pau, 2 août 2027 : maximum à 10 h 56 min 07 s (heure de Paris), 0,783 du diamètre, 74,1 % de la surface (timeanddate.com)
  console.assert((() => { const e = eclipse(ECL[0], 43.3, -.37), b = eclipse(ECL[1], 43.47, -1.52); return Math.abs(e.t - Date.UTC(2027, 7, 2, 8, 56, 7)) < 9e4 && Math.abs(e.g - .7828) < .006 && Math.abs(e.part - .741) < .008 && Math.abs(e.de - Date.UTC(2027, 7, 2, 7, 50, 52)) < 12e4 && Math.abs(e.a - Date.UTC(2027, 7, 2, 10, 6, 11)) < 12e4 && Math.abs(b.g - .847) < .02 && b.couche && !e.couche && cache({ r: 1, s: 2 }) === 0 && cache({ r: 1.05, s: 0 }) === 1; })(), 'rendez-vous : éclipse à Pau et à Biarritz');

  // ---------- pleine lune qui se lève quand le soleil se couche : un soir par mois, le plus proche du coucher
  function lunes(t0, jours, la, lo) {
    const S = []; for (let j = 0; j < jours; j++) {
      const s = A.sunTimes(new Date(t0 + j * J), la, lo); if (!s || !s.set) continue; const c = +s.set; let l = null;
      for (let t = c - 5 * 6e5; t <= c + 5 * 6e5; t += 6e4) if (N.lune(t - 6e4, la, lo).el <= -.8 && N.lune(t, la, lo).el > -.8) { l = t; break; }
      if (l && N.lune(l, la, lo).part >= .97) S.push({ t: l, c, az: N.lune(l, la, lo).az });
    }
    return S.filter((x) => !S.some((y) => y !== x && Math.abs(y.t - x.t) < 5 * J && Math.abs(y.t - y.c) < Math.abs(x.t - x.c)));
  }
  // pleine lune du 22/01/2027 à 12 h 17 UTC
  console.assert((() => { const L = lunes(Date.UTC(2027, 0, 2, 12), 40, 43.38, -.42); return L.length === 1 && /^2027-01-2[12]/.test(new Date(L[0].t).toISOString()) && L[0].az > 40 && L[0].az < 80; })(), 'rendez-vous : pleine lune de janvier 2027 au couchant');

  // ---------- prévision : le terrain, deux cercles de points autour, et des cols hauts (neige)
  const NIV = [[1000, 360], [975, 1060], [950, 1770], [925, 2500], [900, 3240], [850, 4780], [800, 6390], [700, 9880]];   // hPa → ft, atmosphère standard
  const points = ([la, lo]) => [14, 28].flatMap((d, k) => [0, 60, 120, 180, 240, 300].map((a) => ({ az: (a + k * 30) % 360, d, p: PV.destPt([la, lo], a + k * 30, d) })));
  function cols(L, ici) { const S = []; for (const [n, m, la, lo] of L.filter((c) => c[1] >= 1400).sort((a, b) => b[1] - a[1])) { const d = PV.distNm(ici, [la, lo]); if (d <= 60 && !S.some((x) => PV.distNm(x.p, [la, lo]) < 12)) S.push({ n, m, d, p: [la, lo], az: PV.bearing(ici, [la, lo]) }); if (S.length === 4) break; } return S; }
  const v = (h, k, i) => (h[k] || [])[i] ?? null;
  // sommet (ft) d'une couche basse épaisse avec un ciel clair au-dessus ; null sinon, ou si une valeur manque
  function dessus(h, i, elev) {
    const P = NIV.filter(([, ft]) => ft > elev + 100).map(([p, ft]) => ({ ft, c: v(h, `cloud_cover_${p}hPa`, i) })); if (P.length < 4 || P.some((x) => x.c == null)) return null;
    const a = P.findIndex((x) => x.c >= 70), b = a < 0 ? -1 : P.findIndex((x, k) => k > a && x.c <= 20); return b < 0 || P[b].ft > 5000 || P.slice(b).some((x) => x.c > 20) || (v(h, 'cloud_cover_mid', i) ?? 100) > 20 || (v(h, 'cloud_cover_high', i) ?? 100) > 70 ? null : P[b].ft;
  }
  const clair = (h, i) => [i, i + 1].every((k) => { const c = v(h, 'cloud_cover_low', k), w = v(h, 'visibility', k); return c != null && w != null && c <= 25 && w >= 8000; });
  // D : réponses du service, dans l'ordre terrain, points, cols
  function prevus(D, P, Q, [la, lo], now) {
    const h0 = D[0].hourly, T = h0.time.map((x) => Date.parse(`${x}Z`)), S = [], jours = new Map();
    T.forEach((t, i) => { if (t < now || i + 1 >= T.length) return; const s = A.sunTimes(new Date(t), la, lo); if (!s || t < +s.rise || t > +s.set - H || !clair(h0, i)) return;
      const M = P.map((p, k) => ({ ...p, ft: dessus(D[k + 1].hourly, i, (D[k + 1].elevation || 0) * 3.281) })).filter((p) => p.ft != null); if (M.length < 3) return;
      const j = new Date(t).toDateString(), x = { k: 'mer', t, n: M.length, ft: Math.max(...M.map((m) => m.ft)), az: (Math.atan2(M.reduce((a, m) => a + Math.sin(m.az * R), 0), M.reduce((a, m) => a + Math.cos(m.az * R), 0)) / R + 360) % 360 }; if (!jours.has(j) || jours.get(j).n < x.n) jours.set(j, x); });
    S.push(...jours.values());
    if (Q.length) for (let j = 0; j < JOURS; j++) {
      const s = A.sunTimes(new Date(now + j * J), la, lo), t = s && s.set ? +s.set - 40 * 6e4 : 0, i = T.findIndex((x) => Math.abs(x - t) <= H / 2); if (t < now || i < 0 || (v(h0, 'cloud_cover_low', i) ?? 100) > 40 || (v(h0, 'visibility', i) ?? 0) < 8000) continue;
      const B = Q.filter((q, k) => { const h = D[1 + P.length + k].hourly; return (v(h, 'snow_depth', i) ?? 0) >= .15 && (v(h, 'cloud_cover_low', i) ?? 100) <= 30 && (v(h, 'cloud_cover_mid', i) ?? 100) <= 30; }); if (B.length) S.push({ k: 'neige', t, c: +s.set, L: B });
    }
    return S;
  }
  const url = (L, now) => { const d = (t) => new Date(t).toISOString().slice(0, 10); return `https://api.open-meteo.com/v1/forecast?latitude=${L.map((p) => p[0].toFixed(2)).join(',')}&longitude=${L.map((p) => p[1].toFixed(2)).join(',')}&hourly=cloud_cover_low,cloud_cover_mid,cloud_cover_high,visibility,snow_depth,${NIV.map(([p]) => `cloud_cover_${p}hPa`).join(',')}&timezone=UTC&start_date=${d(now)}&end_date=${d(now + (JOURS - 1) * J)}`; };
  console.assert((() => {
    const now = Date.UTC(2027, 0, 5, 6), ici = [43.38, -.42], P = points(ici), T = Array.from({ length: 24 }, (_, i) => `2027-01-05T${pad(i)}:00`), rempl = (x) => Array(24).fill(x), bas = (c, n = 0) => ({ elevation: 200, hourly: { time: T, cloud_cover_low: rempl(c), cloud_cover_mid: rempl(0), cloud_cover_high: rempl(10), visibility: rempl(2e4), snow_depth: rempl(n), ...Object.fromEntries(NIV.map(([p, ft]) => [`cloud_cover_${p}hPa`, rempl(c > 50 && ft < 2000 ? 95 : 5)])) } });
    const Q = [{ n: 'Col', az: 180 }], f = (a, n) => prevus([bas(a), ...P.map((_, i) => bas(i < n ? 95 : 0)), bas(0, .5)], P, Q, ici, now), x = f(0, 4), m = x.find((e) => e.k === 'mer'), trou = bas(95); trou.hourly.cloud_cover_800hPa = undefined;
    return m && m.n === 4 && m.ft === 2500 && x.some((e) => e.k === 'neige' && e.L.length === 1) && !f(95, 4).length && !f(0, 2).some((e) => e.k === 'mer') && dessus(trou.hourly, 9, 600) === null && dessus(bas(95).hourly, 9, 2400) === null; })(), 'rendez-vous : mer de nuages et neige au couchant');

  // ---------- tous les rendez-vous d'un terrain
  async function cherche(id, now = Date.now()) {
    const a = A.aptByIcao[id], ici = [+a.la, +a.lo], S = [];
    for (const E of ECL) { const e = E.t0 > now - 3 * H && eclipse(E, ...ici); if (e) S.push({ k: 'eclipse', ...e, sur: true }); }
    lunes(now, 62, ...ici).filter((l) => l.t > now).forEach((l) => S.push({ k: 'lune', ...l, sur: true }));
    let erreur = null, h0 = null;
    try { const P = points(ici), Q = cols([...PV.COLS, ...await A.getJSON('data/cols.json', 'default')], ici); let D = await PV.omFetch(url([ici, ...P.map((p) => p.p), ...Q.map((q) => q.p)], now)); if (!Array.isArray(D)) D = [D]; if (D.length !== 1 + P.length + Q.length) throw new Error('réponse incomplète'); h0 = D[0].hourly; S.push(...prevus(D, P, Q, ici, now)); } catch (e) { console.warn('rendez-vous', e.message); erreur = e.message; }
    if (h0) { const T = h0.time.map((x) => Date.parse(`${x}Z`)); S.filter((x) => x.sur).forEach((x) => { const i = T.findIndex((t) => Math.abs(t - x.t) <= H / 2), c = i < 0 ? [] : ['low', 'mid', 'high'].map((n) => v(h0, `cloud_cover_${n}`, i)); if (c.length && c.every((n) => n != null)) x.ciel = Math.max(...c); }); }
    return { S: S.sort((x, y) => x.t - y.t), erreur };
  }

  // ---------- phrases et dessins
  const nuit = (c) => `La nuit aéronautique commence à ${heureDe(c + 30 * 6e4)} : sois posé avant, ou en vol de nuit.`;
  function dit(x) {
    if (x.k === 'eclipse') return { titre: 'Éclipse de Soleil', quand: `${heureDe(x.t)}, au plus fort`, quoi: `La Lune cachera <b>${Math.round(x.part * 100)} %</b> du Soleil. Début à ${heureDe(x.de)}, fin à ${heureDe(x.a)}${x.couche ? ', quand le Soleil se couche' : ''}. La lumière baissera sur tout le paysage.`, garde: 'Ne regarde jamais le Soleil sans lunettes d\'éclipse. Aux commandes, ne le regarde pas du tout.', ics: [x.de, x.a] };
    if (x.k === 'lune') { const e = Math.round((x.t - x.c) / 6e4); return { titre: 'Pleine lune au couchant', quand: `${heureDe(x.t)}, ${vers(x.az)}`, quoi: `Elle se lève ${Math.abs(e) < 2 ? 'quand le soleil se couche' : `${Math.abs(e)} min ${e > 0 ? 'après' : 'avant'} le coucher du soleil`} : les deux se font face. En l'air, tu la vois un peu plus tôt.`, garde: nuit(x.c), ics: [Math.min(x.t, x.c) - 20 * 6e4, x.c + 30 * 6e4] }; }
    if (x.k === 'mer') return { titre: 'Mer de nuages', quand: `vers ${heureDe(x.t)}, ${vers(x.az)}`, quoi: `Nuages bas prévus autour, ciel clair au-dessus d'environ <b>${nb(Math.round(x.ft / 100) * 100)} ft</b>, et ton terrain dégagé.`, garde: 'Ton terrain peut se boucher à son tour : garde un terrain sûr hors des nuages, et du carburant pour y aller.', ics: [x.t, x.t + H] };
    return { titre: 'Neige au couchant', quand: `vers ${heureDe(x.t)}, ${vers(x.L[0].az)}`, quoi: `Montagnes enneigées et dégagées dans la lumière rasante. Cols les plus hauts : ${x.L.slice(0, 2).map((c) => esc(c.n)).join(' et ')}, à partir de ${Math.round(Math.min(...x.L.map((c) => c.d)))}\u00a0NM.`, garde: nuit(x.c), ics: [x.t - 20 * 6e4, x.c] };
  }
  const MONTS = 'M0 104 46 70 74 88 118 48 150 78 186 58 226 92 262 66 300 90 340 54 372 80 400 62V140H0Z';
  function dessin(x) {
    const s = (fond, d) => `<svg class="rv-i" viewBox="0 0 400 140" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><defs><linearGradient id="rv-${x.k}" x2="0" y2="1">${fond.map((c, i) => `<stop offset="${i / (fond.length - 1)}" stop-color="${c}"/>`).join('')}</linearGradient></defs><path fill="url(#rv-${x.k})" d="M0 0H400V140H0Z"/>${d}</svg>`;
    if (x.k === 'eclipse') return s(['#1b2740', '#4a5f86'], `<circle cx="200" cy="70" r="34" fill="#ffd879"/><circle cx="${200 + 34 * x.s * .8}" cy="${70 - 34 * x.s * .6}" r="${34 * x.r}" fill="#26344f"/>`);
    if (x.k === 'lune') return s(['#33406f', '#b77f9c', '#f3b48b'], `<circle cx="296" cy="62" r="25" fill="#fff6dd"/><path d="${MONTS}" fill="#2b3357"/>`);
    if (x.k === 'mer') return s(['#5b9be0', '#d6e9fb'], `<path d="${MONTS}" fill="#5a6f92"/><path d="M0 96q24-14 50-4t52-4 54 6 50-6 54 4 50-4 46 4 44-4V140H0Z" fill="#fff"/><path d="M0 116q30-10 62-2t66-4 62 4 66-4 70 4 74-4V140H0Z" fill="#e6eef8"/>`);
    return s(['#4c5f9a', '#f0a58a'], `<path d="${MONTS}" fill="#8c86a8"/><path d="M118 48 92 72l14-3 10 9 12-11 14 5ZM340 54l-24 21 13-2 10 8 12-10 11 4ZM46 70 30 82l9-1 8 6 8-7 9 2ZM186 58l-20 12 10 1 9 6 10-7 11 3Z" fill="#ffd9cf"/>`);
  }
  function agenda(x, id) {
    const d = dit(x), z = (t) => new Date(t).toISOString().replace(/[-:]/g, '').replace(/\.\d+/, ''), t = (s) => s.replace(/<[^>]+>/g, '').replace(/([,;\\])/g, '\\$1').replace(/\u202f|\u00a0/g, ' ');
    return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Aero Meteo//Rendez-vous//FR', 'BEGIN:VEVENT', `UID:${z(x.t)}-${x.k}-${id}@aero-meteo`, `DTSTAMP:${z(Date.now())}`, `DTSTART:${z(d.ics[0])}`, `DTEND:${z(d.ics[1])}`, `SUMMARY:${t(`${d.titre} vue de ${id}`)}`, `DESCRIPTION:${t(`${d.quoi} ${d.garde}`)}`, 'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${t(d.titre)}`, 'TRIGGER:-P1D', 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR', ''].join('\r\n');
  }
  const surete = (x, now) => (x.sur ? (x.ciel == null ? 'Date sûre, ciel pas encore prévu' : x.ciel <= 30 ? 'Date sûre, ciel prévu dégagé' : x.ciel <= 70 ? 'Date sûre, nuages prévus' : 'Date sûre, ciel prévu couvert') : x.t - now < 2 * J ? 'Possible, d\'après la prévision' : 'Possible, à confirmer la veille');

  window.AWW_rdv = (z, x) => {
    const CH = C.miens(x && x.id), r0 = store.get('rdv', null); let id = r0 && A.aptByIcao[r0.id] ? r0.id : CH[0], tour = 0, L = [];
    async function dessine() {
      const moi = ++tour, now = Date.now(), nom = (i) => (A.aptByIcao[i] || {}).name || i, tete = `<label class="ca-ou">Autour de <select data-k="id">${CH.map((i) => `<option value="${esc(i)}"${i === id ? ' selected' : ''}>${esc(nom(i))} (${esc(i)})</option>`).join('')}</select></label>`;
      z.innerHTML = `${tete}<p class="p-vide" role="status">Recherche dans le ciel…</p>`; const o = await cherche(id, now); if (moi !== tour || !z.isConnected) return; L = o.S; const on = !!store.get('rdv', null), pres = L.filter((e) => e.t - now < 62 * J), loin = L.filter((e) => e.t - now >= 62 * J);
      const fiche = (e) => { const d = dit(e); return `<article class="p-carte rv-c">${dessin(e)}<p class="rv-j">${esc(jourDe(e.t))}${new Date(e.t).getFullYear() !== new Date(now).getFullYear() ? ` ${new Date(e.t).getFullYear()}` : ''}</p><h3>${d.titre}</h3><p class="rv-h">${d.quand}</p><p>${d.quoi}</p><p>${d.garde}</p><p class="rv-s${e.sur && !(e.ciel > 30) ? ' rv-oui' : ''}">${surete(e, now)}</p><button type="button" class="p-bt" data-ag="${L.indexOf(e)}">Mettre dans mon agenda</button></article>`; };
      z.innerHTML = `${tete}${o.erreur ? '<section class="p-carte"><p><b>Prévision non chargée.</b> Seuls les rendez-vous calculés sont montrés : ni mer de nuages, ni neige.</p></section>' : ''}${pres.map(fiche).join('')}
        ${!o.erreur && !L.some((e) => !e.sur) ? `<p class="p-mot">Ni mer de nuages, ni neige au couchant repérée autour de ${esc(nom(id))} dans les ${JOURS} jours.</p>` : ''}
        ${loin.length ? `<h3 class="rv-t">Plus tard</h3>${loin.map(fiche).join('')}` : ''}
        <section class="p-carte"><h3>Me le dire sur l'accueil</h3><p>Le site regarde autour de ${esc(nom(id))} quand tu ouvres l'accueil, et te montre le rendez-vous des trois prochains jours.</p><button type="button" class="p-bt" data-on aria-pressed="${on}">${on ? 'Ne plus me le dire' : 'Me le dire'}</button></section>
        <section class="p-carte"><h3>À savoir</h3><ul class="u-l"><li>C'est une idée de sortie, pas un avis sur le vol. Prépare-le comme d'habitude : le METAR, le TAF et le dossier météo passent avant.</li><li>Une mer de nuages se prévoit mal plus d'un jour ou deux avant. Les hauteurs sont arrondies.</li><li>Les montagnes peuvent cacher l'horizon : la lune y apparaît plus tard.</li><li>Prévision : Open-Meteo. Éclipses : éléments de la NASA (F. Espenak).</li></ul></section>`;
    }
    z.addEventListener('change', (e) => { if (e.target.dataset.k !== 'id') return; id = e.target.value; if (store.get('rdv', null)) store.set('rdv', { id }); dessine().then(() => { const s = z.querySelector('[data-k="id"]'); if (s) s.focus({ preventScroll: true }); }); });
    z.addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return;
      if ('on' in b.dataset) { const on = !store.get('rdv', null); store.set('rdv', on ? { id } : null); b.setAttribute('aria-pressed', String(on)); b.textContent = on ? 'Ne plus me le dire' : 'Me le dire'; return; }
      const x1 = L[+b.dataset.ag]; if (!x1) return; const u = URL.createObjectURL(new Blob([agenda(x1, id)], { type: 'text/calendar' })), a = document.createElement('a'); a.href = u; a.download = `${x1.k}-${new Date(x1.t).toISOString().slice(0, 10)}.ics`; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 1e4); });
    return dessine();
  };
  // accueil : la prochaine dans les trois jours, pour le terrain choisi ; une recherche par demi-journée
  async function discret() {
    const r = store.get('rdv', null), now = Date.now(); if (!r || !A.aptByIcao[r.id]) return null; let L = r.L;
    if (!L || now - r.vu > 12 * H) { const o = await cherche(r.id, now); L = o.S.filter((x) => x.t - now < 15 * J).map((x) => { const d = dit(x); return { t: x.t, titre: d.titre, quand: d.quand, s: surete(x, now) }; }); if (!o.erreur && store.get('rdv', null)) store.set('rdv', { id: r.id, vu: now, L }); }
    const x = L.find((e) => e.t > now && e.t - now < 3 * J && !/couvert/.test(e.s)); return x ? { ...x, jour: jourDe(x.t) } : null;
  }
  Object.assign(window.AWW_rdv, { eclipse, lunes, prevus, cherche, agenda, discret, jourDe });
})();
