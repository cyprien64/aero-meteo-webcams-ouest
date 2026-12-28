/* Préparation de vol — conditions réelles en montagne : câbles de l'IGN près de la route, NOTAM propres à la montagne, ombre des crêtes, meilleur créneau, balises de vent.
 * Chargé après prep-vallee.js ; écran : redesign/reel.js. */
(() => {
  'use strict';
  const A = window.AWW, PV = A && A.prep;
  if (!PV) return;
  const { destPt, distNm, routeDist, tuilesAlt } = PV, R = Math.PI / 180, nb = (x) => Math.round(x).toLocaleString('fr-FR');

  // ---------- câbles : remontées mécaniques et téléphériques (BD TOPO de l'IGN) à moins de 1 NM de la route. Les câbles agricoles, forestiers et les slacklines n'y sont pas.
  const LARGE = 1, PRES = .5, MARGE = 500;   // NM de chaque côté : listé, puis jugé (plus loin, le câble est sur un versant) ; ft gardés au-dessus du câble
  async function lisCables(la0, lo0, la1, lo1) {
    const r = await fetch(`https://data.geopf.fr/wfs/ows?SERVICE=WFS&VERSION=2.0.0&REQUEST=GetFeature&TYPENAMES=BDTOPO_V3:transport_par_cable&OUTPUTFORMAT=application/json&SRSNAME=EPSG:4326&COUNT=1000&PROPERTYNAME=cleabs,nature,toponyme,geometrie&BBOX=${[la0, lo0, la1, lo1].map((x) => x.toFixed(4)).join(',')},urn:ogc:def:crs:EPSG::4326`, { signal: AbortSignal.timeout(12000) });
    if (!r.ok) throw new Error(`IGN ${r.status}`); const J = await r.json(), F = J.features; if (!Array.isArray(F)) throw new Error('réponse IGN illisible'); if (F.length >= 1000 || J.numberMatched > F.length) throw new Error('liste IGN coupée');
    return F.filter((f) => !/tapis/i.test(f.properties.nature || '')).map((f) => ({ id: f.properties.cleabs, nature: f.properties.nature || 'Câble', nom: f.properties.toponyme || '', L: f.geometry.type === 'LineString' ? [f.geometry.coordinates] : f.geometry.coordinates }));
  }
  // place un câble par rapport à la route : { along, d (NM), ft : son point le plus haut à portée de la route, null si l'IGN ne le donne pas } ; null s'il est trop loin
  function presRoute(c, pts) {
    let m = null, z = null;
    for (const l of c.L) l.forEach(([lo, la, h], i) => { const q = l[i - 1], n = q ? Math.max(1, Math.ceil(distNm([q[1], q[0]], [la, lo]) / .1)) : 1; for (let k = q ? 1 : n; k <= n; k++) { const r = routeDist(q ? [q[1] + (la - q[1]) * k / n, q[0] + (lo - q[0]) * k / n] : [la, lo], pts), a = q ? (q[2] > -100 && h > -100 ? q[2] + (h - q[2]) * k / n : null) : h > -100 ? h : null; if (!m || r.d < m.d) m = r; if (r.d <= LARGE && a != null && (r.d <= PRES || !(z && z.pres)) && (!z || (r.d <= PRES && !z.pres) || a > z.a)) z = { a, pres: r.d <= PRES }; } });
    return m && m.d <= LARGE ? { along: m.along, d: m.d, ft: z ? Math.round(z.a * 3.281) : null } : null;
  }
  console.assert((() => { const P = [[42.8, 0], [42.8, .5]], a = presRoute({ L: [[[.2, 42.75, 1000], [.2, 42.85, 2000]]] }, P), b = presRoute({ L: [[[.2, 42.9, -1000], [.2, 42.95, -1000]]] }, P), c = presRoute({ L: [[[.2, 42.801, -1000]]] }, P); return a && a.d < .06 && a.ft > 5100 && a.ft < 5250 && b === null && c.ft === null; })(), 'câbles près de la route');
  // l'IGN ne connaît que la France : distance (NM) du premier relief de la route qui en sort, ou dont le voisinage en sort ; null si toute la route est couverte
  const horsFrance = (V, ou, dedans = PV.inFrance) => { const x = V.find((v) => { if (v.ft < 1500) return false; const p = ou(v.along); return ![p, ...[0, 90, 180, 270].map((c) => destPt(p, c, LARGE))].every(dedans); }); return x ? x.along : null; };
  console.assert(horsFrance([{ along: 0, ft: 1600 }, { along: 5, ft: 900 }, { along: 10, ft: 5000 }], (d) => [43 - d / 60, 0], (p) => p[0] > 42.9) === 10 && horsFrance([{ along: 0, ft: 1600 }], () => [43, 0], () => true) === null, 'câbles hors de France');
  async function cables(b) {
    b.cables = null; const V = b.vprofile && b.vprofile.profile; if (!V || !(b.mountain || b.vallee)) return; const hors = horsFrance(V, (d) => PV.routePosAt(b, d).p);
    try {
      const Z = []; for (let x = 0; x < b.totDist; x += 12) { const y = Math.min(b.totDist, x + 12); if (!V.some((p) => p.ft >= 1500 && p.along >= x - 3 && p.along <= y + 3)) continue; const P = [x, (x + y) / 2, y].map((d) => PV.routePosAt(b, d).p); for (const lg of b.legs) for (const q of [lg.a, lg.b]) { const r = routeDist(q, b.pts); if (r.along > x && r.along < y) P.push(q); } const la = P.map((p) => p[0]), lo = P.map((p) => p[1]); Z.push([Math.min(...la) - .02, Math.min(...lo) - .03, Math.max(...la) + .02, Math.max(...lo) + .03]); }
      const vus = new Map(); (await Promise.all(Z.map((z) => lisCables(...z)))).flat().forEach((c) => vus.set(c.id, c));
      b.cables = { hors, L: [...vus.values()].map((c) => { const r = presRoute(c, b.pts); return r && { ...r, nature: c.nature, nom: c.nom, marge: r.ft == null ? null : Math.round(PV.altiPrevue(b, r.along) - r.ft) }; }).filter(Boolean).sort((x, y) => x.along - y.along) };
    } catch (e) { console.warn('câbles', e.message); b.cables = { err: true, hors, L: [] }; }
  }
  const genants = (b) => ((b.cables && b.cables.L) || []).filter((c) => c.d <= PRES && (c.marge == null || c.marge < MARGE));

  // ---------- NOTAM propres à la montagne
  const MONT = [['slackline ou highline', /SLACK[ -]?LINE|HIGH[ -]?LINE/], ['câble ou tyrolienne', /\b(CABLE|ROPE ?WAY|CHAIR ?LIFT|SKI ?LIFT|ZIP[ -]?LINE|TYROLIENNE|TELE ?(PHERIQUE|SIEGE|CABINE|SKI|PORTE)|REMONTEES? MECA|BLONDIN|FILINS?)/], ['tirs ou avalanche', /\b(TIRS?|FIRING|AVALANCHE|PIDA|MINAGE|BLASTING)\b/], ['héliportage', /HELI ?PORTAGE|HELI ?TREUIL|\bSLING|HELI?(COPTER)? WORK|TRAVAIL AERIEN|TRAVAUX AERIENS|AERIAL WORK|(LEVAGE|TRAVAUX|TRANSPORT DE CHARGES?).*HELICO|HELICO.*(LEVAGE|LIFT|TRAVAUX)/], ['parapente ou vol libre', /PARA[ -]?GLID|PARA[ -]?PENTE|HANG[ -]?GLID|VOLS? LIBRES?|DELTA ?PLANE/], ['rassemblement', /RASSEMBLEMENT|GATHERING|FLY ?IN\b|AIR ?DISPLAY|MANIFESTATION AERIENNE|COMPETITION|CHAMPIONNAT/]];
  const sorte = (t) => { const s = String(t || '').toUpperCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' '); if (/ARREST|BRINS? D'ARRET/.test(s)) return null; const m = MONT.find(([, re]) => re.test(s)); return m ? m[0] : null; };
  console.assert(sorte('HIGHLINE INSTALLEE') === 'slackline ou highline' && ['CABLE TENDU HAUTEUR 120M', 'CABLE FORESTIER', 'HAUTEUR 150M CABLE', 'TELECABINE', 'CABLES'].every((t) => sorte(t) === 'câble ou tyrolienne') && ['SLACK-LINE', 'HIGH-LINE'].every((t) => sorte(t) === 'slackline ou highline') && sorte('PARA-GLIDING') === 'parapente ou vol libre' && sorte('LEVAGE PAR HELICOPTERE') === 'héliportage' && ['HEL WORK', 'HELI WORK', 'HELICOPTER WORK', 'TRAVAUX HELICOPTERE', 'TRANSPORT DE CHARGES PAR HELICOPTERE'].every((t) => sorte(t) === 'héliportage') && sorte('FILIN TENDU') === 'câble ou tyrolienne' && !sorte('ARRESTING CABLE U/S HGT') && !sorte('RWY 13/31 CLSD') && sorte('Déclenchement d\'avalanche') === 'tirs ou avalanche' && !sorte('TIRE CHANGE') && sorte('RASSEMBLEMENT D\'AERONEFS') === 'rassemblement', 'NOTAM montagne');
  function notamMontagne(b) {
    if (!b.mountain && !b.vallee) return [];
    const vus = new Set(); return [...(b.enroute || []).concat(b.obst || []).map((x) => ({ n: x.n, ou: `à ${Math.round(x.along)} NM du départ`, along: x.along })), ...(b.adNotams || []).flatMap((x) => x.list.map((n) => ({ n, ou: x.id })))]
      .map((x) => ({ ...x, k: sorte(`${x.n.e || ''} ${x.n.efr || ''}`) })).filter((x) => x.k && x.n.ref && !vus.has(x.n.ref) && vus.add(x.n.ref));
  }

  function reelAlerts(b) {
    const al = [], G = genants(b), N = notamMontagne(b);
    if (b.cables && b.cables.err) al.push('Câbles : liste de l\'IGN non lue. Regarde la carte OACI.');
    if (b.cables && b.cables.hors != null) al.push(`Câbles : inconnus hors de France, dès ${Math.round(b.cables.hors)} NM du départ. Lis la carte aéronautique du pays traversé.`);
    if (G.length) { const c = G.reduce((m, x) => ((x.marge ?? -1e9) < (m.marge ?? -1e9) ? x : m)); al.push(`Câbles : ${G.length} remontée${G.length > 1 ? 's' : ''} mécanique${G.length > 1 ? 's' : ''} à moins de ${String(PRES).replace('.', ',')} NM de ta route, trop près de ton altitude prévue. ${c.nom || c.nature}, à ${Math.round(c.along)} NM du départ : ${c.ft == null ? 'hauteur inconnue' : c.marge < 0 ? `son haut dépasse ton altitude de ${nb(-c.marge)} ft` : `${nb(c.marge)} ft au-dessus seulement`}.`); }
    if (N.length) al.push(`NOTAM de montagne : ${N.slice(0, 4).map((x) => `${x.n.ref} (${x.k}, ${x.ou})`).join(' ; ')}${N.length > 4 ? `, et ${N.length - 4} autres` : ''}. Lis-les avant de partir.`);
    return al;
  }

  // ---------- soleil et ombre des crêtes : le relief est lu dans la direction du soleil, jusqu'à 15 NM. soleil(t, la, lo) : direction [est, nord, haut]
  const LOIN = [.12, .25, .4, .6, .85, 1.2, 1.6, 2.2, 3, 4, 5.2, 6.8, 8.8, 11.5, 15];
  async function ombre(p, jour, soleil, lit = tuilesAlt) {
    const j0 = Date.UTC(jour.getUTCFullYear(), jour.getUTCMonth(), jour.getUTCDate()), S = []; for (let m = 180; m < 1320; m += 10) { const t = j0 + m * 6e4, s = soleil(t, ...p); if (s[2] > 0) S.push({ t, az: Math.atan2(s[0], s[1]) / R, el: Math.asin(s[2]) / R }); }
    if (!S.length) return null;
    const h0 = (await lit([p], 0))[0], H = await lit(S.flatMap((s) => LOIN.map((d) => destPt(p, s.az, d))), 1);
    S.forEach((s, i) => { s.crete = Math.max(...LOIN.map((d, k) => { const x = d * 1852; return Math.atan2(H[i * LOIN.length + k] - h0 - x * x / 14.7e6, x) / R; })); s.clair = s.el > s.crete; });   // courbure de la Terre, réfraction comprise
    const c = S.filter((s) => s.clair); return { S, lever: S[0].t, coucher: S[S.length - 1].t, de: c.length ? c[0].t : null, a: c.length ? c[c.length - 1].t : null };
  }
  // un mur de 1000 m à l'ouest, à 1,2 NM : le soleil du soir passe derrière bien avant le coucher
  ombre([43, 0], new Date(Date.UTC(2026, 5, 21)), (t) => { const h = (t / 36e5) % 24 - 12, a = h * 15 * R; return [-Math.sin(a), 0, Math.cos(a)]; }, async (P) => P.map((q) => (q[1] < -.02 ? 1000 : 0)))
    .then((o) => console.assert(o.coucher - o.a > 36e5 && o.de === o.lever, 'ombre des crêtes', o));

  /* meilleur créneau : V = [{ t, lv (0 rien de gênant, 1 à surveiller, 2 à éviter, null inconnu), jour }] ; la plus longue suite au plus bas niveau, de jour ; à égalité, la plus tôt (l'air se réchauffe ensuite) */
  function creneau(V) {
    for (const lv of [0, 1]) { let m = null, c = null; for (const v of V) { if (v.jour && v.lv != null && v.lv <= lv) { if (c && v.t - c.a <= 36e5) c.a = v.t; else c = { de: v.t, a: v.t, lv }; if (!m || c.a - c.de > m.a - m.de) m = { ...c }; } else c = null; } if (m) return m; }
    return null;
  }
  console.assert((() => { const f = (s) => creneau([...s].map((x, i) => ({ t: i * 36e5, lv: x === '?' ? null : +x, jour: i > 0 }))); const a = f('0010021'), b = f('2212?'), c = f('222'); return a.de === 3 * 36e5 && a.a === 4 * 36e5 && a.lv === 0 && f('0100011').de === 2 * 36e5 && b.lv === 1 && b.de === 2 * 36e5 && c === null; })(), 'meilleur créneau');

  // ---------- balises de vent (winds.mobi : FFVL, OpenWindMap, stations…) autour d'un point ; vent en kt. Position arrondie : 0,1° suffit
  async function balises(p, km = 30) {
    const r = await fetch(`https://winds.mobi/api/2.3/stations/?near-lat=${p[0].toFixed(1)}&near-lon=${p[1].toFixed(1)}&near-distance=${km * 1000}&limit=40`, { signal: AbortSignal.timeout(10000) }); if (!r.ok) throw new Error(`winds.mobi ${r.status}`);
    return lisBalises(await r.json(), p);
  }
  function lisBalises(J, p, t = Date.now()) {
    return (Array.isArray(J) ? J : []).filter((s) => s.last && s.loc && s.status !== 'red' && Number.isFinite(s.last['w-avg']) && Number.isFinite(s.last['w-dir'])).map((s) => ({ id: s._id, nom: String(s.short || s.name || s._id).trim(), ft: Math.round(s.alt * 3.281), crete: !!s.peak, p: [s.loc.coordinates[1], s.loc.coordinates[0]], d: distNm(p, [s.loc.coordinates[1], s.loc.coordinates[0]]), dir: s.last['w-dir'], moy: s.last['w-avg'] / 1.852, max: Number.isFinite(s.last['w-max']) ? s.last['w-max'] / 1.852 : null, min: (t / 1000 - s.last._id) / 60, de: s['pv-name'] || '' }))
      .filter((s) => s.min >= -5 && s.min <= 60).sort((x, y) => x.d - y.d).filter((s, i, T) => !T.slice(0, i).some((q) => distNm(q.p, s.p) < .3 && Math.abs(q.ft - s.ft) < 300 && q.moy >= s.moy - 2 && (q.max ?? q.moy) >= (s.max ?? s.moy) - 2));   // même endroit publié par deux réseaux ; une rafale plus forte n'est jamais perdue
  }
  console.assert((() => { const s = (o, l) => ({ _id: 'a', alt: 2000, peak: true, short: ' Col ', loc: { coordinates: [.6, 42.8] }, status: 'green', ...o, last: { _id: 1000, 'w-dir': 270, 'w-avg': 37.04, 'w-max': 55.56, ...l } }), f = (x) => lisBalises([x], [42.8, .6], 1600e3), a = f(s())[0]; return a.moy === 20 && Math.round(a.max) === 30 && a.nom === 'Col' && a.min === 10 && !f(s({ status: 'red' })).length && !f(s({}, { _id: -9000 })).length && !f(s({}, { 'w-avg': null })).length && lisBalises([s({}, { 'w-max': 22 }), s({ _id: 'b' }, { 'w-max': 60 })], [42.8, .6], 1600e3).some((x) => x.max > 32); })(), 'balises de vent');

  Object.assign(PV, { balises, cables, cablesGenants: genants, creneau, lisCables, notamMontagne, ombre, reelAlerts });
})();
