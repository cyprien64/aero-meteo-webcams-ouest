/* Préparation de vol — route sur la carte, alertes, verdict, fiches du résultat, onglets, synthèse et sources.
 * Chargé après prepavol.js (extras.js), dont il reprend les outils par AWW.prep (PV). Ce qui vit dans un autre fichier s'appelle par PV.nom, au moment de l'appel. */
(() => {
  'use strict';
  const A = window.AWW, PV = A && A.prep;
  if (!PV) return;
  const {
    $, APPS, atsHours, azbaHtml, clearHtml, CUSTOM, destPt, distNm, esc, ETAT, FLEET, fplHtml, fuelAt, fuelAvail, hhmm, icaoRoute, inPoly, isClosure,
    isGrass, L, latin, legMinutes, loadAip, massBalance, mountainHtml, mountainOf, needLibs, nightAlerts, nightAt, nightInfo, notamAt, omFetch, openForm,
    outsideHours, pad, parseAlt, perfDist, r3, recentAlerts, regFt, resolvePt, run, rwyLength, pisteMax, semiCircular, store, tafAt, TAXI_L, tokenOf, TYPES,
    tzMismatch, tzWarn, utc, vacAt, waveRisk, zoneStatus,
  } = PV;

  // ================================================================== carte + résumé
  // Repères toutes les 5 min de vol (vitesse sol de chaque branche) et cartouche par branche (temps, cap, distance)
  function routeMarks(b, every = 5) {
    const ticks = [], boxes = [];
    let t0 = 0;
    b.legs.forEach((lg, i) => {
      const dur = lg.dist / lg.gs * 60;
      for (let m = Math.ceil((t0 + 0.01) / every) * every; m < t0 + dur - 0.5; m += every) {
        ticks.push({ p: destPt(lg.a, lg.tc, (m - t0) / 60 * lg.gs), tc: lg.tc, min: m, major: m % 10 === 0 });
      }
      boxes.push({ p: destPt(lg.a, lg.tc, lg.dist / 2), tc: lg.tc, leg: i, l1: `${lg.from} > ${lg.to}`, l2: `${lg.min}'  Cm ${r3(lg.hm)}°`, l3: `${lg.dist.toFixed(0)} NM  Vs ${Math.round(lg.gs)} kt` });
      t0 += dur;
    });
    return { ticks, boxes };
  }

  const ptLabel = (b, id) => { const d = (b.detours || []).find((x) => x.id === id), n = d ? d.name : /^VL/.test(id) && CUSTOM[id] ? CUSTOM[id].name : null; return n ? `${id} (${n})` : id; };
  function drawRoute(b, layer, editable) {
    const routeLayer = layer;
    const shown = new Set();
    b.legs.forEach((lg) => lg.airspaces.forEach((s) => {
      if (shown.has(s) || s.kind === 'SIV') return; shown.add(s);
      L.polygon(s.poly, { color: '#64d2ff', weight: 1, fillOpacity: .05, dashArray: '4 4' })
        .bindTooltip(`<b>${esc(s.name)}</b> (${esc(s.cls)})<br>${esc(s.lower)} – ${esc(s.upper)}<br>${esc(s.call)} ${esc(s.freq)}`, { className: 'tip', sticky: true }).addTo(routeLayer);
    }));
    b.zones.filter((x) => x.crossed || x.z.rtba || x.z.type === 'P').forEach((x) => {
      L.polygon(x.z.poly, { color: x.z.rtba ? '#ff3b30' : x.z.type === 'P' ? '#ff2d55' : x.z.type === 'D' ? '#ff9f0a' : '#bf5af2', weight: 1.5, fillOpacity: .14 })
        .bindTooltip(`<b>${esc(x.z.id)} ${esc(x.z.name)}</b><br>${esc(x.z.lower)} – ${esc(x.z.upper)}`, { className: 'tip', sticky: true }).addTo(routeLayer);
    });
    if (b.userPts && (b.detours.length || b.valley)) L.polyline(b.userPts, { color: '#40c4ff', weight: 3, opacity: .9, dashArray: '8 7' })
      .bindTooltip(`Route directe : ${b.directNm.toFixed(0)} NM (route facile en magenta : ${b.totDist.toFixed(0)} NM)`, { className: 'tip', sticky: true }).addTo(routeLayer);
    const mo = mountainOf(b);   // onde / rotors : zone sous le vent (approximative, 12 NM de part et d'autre du point haut, 20 NM sous le vent)
    if (mo) mo.legs.forEach((m) => { if (!waveRisk(m)) return; const dn = (m.wind.dir + 180) % 360, ax = m.hi.p[0] < 43.4 && m.hi.p[1] < 3.3 ? 110 : (m.wind.dir + 90) % 360, e1 = destPt(m.hi.p, ax, 12), e2 = destPt(m.hi.p, ax + 180, 12);
      L.polygon([e1, e2, destPt(e2, dn, 20), destPt(e1, dn, 20)], { color: '#ff9f0a', weight: 1, fillOpacity: .18, dashArray: '3 4' })
        .bindTooltip(`Sous le vent (${r3(m.wind.dir)}°/${Math.round(m.wind.spd)} kt) : descendances et rotors probables — zone approximative à éviter`, { className: 'tip', sticky: true }).addTo(routeLayer); });
    PV.glideGaps(b).forEach((g) => { const q = []; for (let a = g.from; a <= g.to + 0.01; a += 1) q.push(PV.routePosAt(b, a).p);
      if (q.length > 1) L.polyline(q, { color: '#ff3b30', weight: 10, opacity: .4 }).bindTooltip(`Hors de portée de plané d'un terrain (${g.from.toFixed(0)}-${g.to.toFixed(0)} NM) : il faudrait ${g.need} ft`, { className: 'tip', sticky: true }).addTo(routeLayer); });
    PV.firesNear(b).forEach((x) => L.circleMarker(x.p, { radius: 6, color: '#fff', weight: 1, fillColor: '#ff6d00', fillOpacity: .95 }).bindTooltip(`🔥 Feu détecté par satellite (${esc(x.t)} UTC, ${x.frp} MW)`, { className: 'tip' }).addTo(routeLayer));
    PV.dessineVallee(b, routeLayer);
    // trait cerclé (sombre, puis blanc, puis magenta) : lisible sur la carte OACI, déjà pleine de magenta et de bleu, comme sur fond sombre
    [['#000', 12, .45], ['#fff', 9, 1], ['#ff2bd6', 5, 1]].forEach(([color, weight, opacity]) => L.polyline(b.pts, { color, weight, opacity, interactive: false }).addTo(routeLayer));
    const mk = routeMarks(b);
    mk.ticks.forEach((t) => {
      const half = t.major ? 1.6 : 1;
      const tk = [destPt(t.p, t.tc - 90, half), destPt(t.p, t.tc + 90, half)];
      [['#fff', t.major ? 6 : 5], ['#ff2bd6', t.major ? 3 : 2]].forEach(([color, weight]) => L.polyline(tk, { color, weight, interactive: false }).addTo(routeLayer));
      if (t.major) L.marker(destPt(t.p, t.tc + 90, 2.6), { interactive: false, icon: L.divIcon({ className: 'tick-label', html: `${t.min}'`, iconSize: [26, 12], iconAnchor: [13, 6] }) }).addTo(routeLayer);
    });
    mk.boxes.forEach((x) => L.marker(destPt(x.p, x.tc + 90, 4), { icon: L.divIcon({ className: 'leg-box', html: `<b>${esc(x.l2)}</b><br>${esc(x.l3)}`, iconSize: null }) })
      .bindTooltip(esc(x.l1), { className: 'tip', direction: 'top' }).addTo(routeLayer));
    if (b.altLeg) { const a = A.aptByIcao[b.altLeg.to]; [['#fff', 6, .9, null], ['#ff2bd6', 3, 1, '8 6']].forEach(([color, weight, opacity, dashArray]) => L.polyline([b.pts[b.pts.length - 1], [a.la, a.lo]], { color, weight, opacity, dashArray, interactive: false }).addTo(routeLayer)); }
    const last = b.pts.length - 1;
    b.pts.forEach((p, i) => {
      const dt = b.ids[i].startsWith('DT'), fixed = i === 0 || i === last;
      if (editable && !fixed) {
        // étiquettes courtes au-dessus du point : les bulles de 240 px à droite recouvraient le trait de la route
        L.marker(p, { draggable: true, title: 'Glisser pour déplacer ce point', icon: L.divIcon({ className: 'wp-drag', html: '', iconSize: [16, 16], iconAnchor: [8, 8] }), zIndexOffset: 500 })
          .bindTooltip(esc(ptLabel(b, b.ids[i])), { permanent: true, direction: 'top', offset: [0, -8], className: 'tip wp-lbl' })
          .on('dragend', (e) => editRoute(b, i, e.target.getLatLng(), false)).addTo(routeLayer);
      } else {
        L.circleMarker(p, { radius: dt ? 4 : 6, color: '#fff', weight: 2, fillColor: dt ? '#ffd34d' : '#ff2bd6', fillOpacity: 1 })
          .bindTooltip(esc(ptLabel(b, b.ids[i])), { permanent: true, direction: 'top', offset: [0, -6], className: 'tip wp-lbl' }).addTo(routeLayer);
      }
    });
    if (editable) b.legs.forEach((lg, i) => {   // poignées au milieu des branches : glisser pour ajouter un point
      L.marker(destPt(lg.a, lg.tc, lg.dist / 2), { draggable: true, icon: L.divIcon({ className: 'wp-add', html: '+', iconSize: [14, 14], iconAnchor: [7, 7] }) })
        .bindTooltip('Glisser pour ajouter un point tournant', { className: 'tip', direction: 'top' })
        .on('dragend', (e) => editRoute(b, i, e.target.getLatLng(), true)).addTo(routeLayer);
    });
  }
  // Modification de la route à la souris (8) : le point déplacé devient un point libre « lat/lon » dans les points tournants
  function editRoute(b, i, ll, insert) {
    const tok = `${ll.lat.toFixed(4)}/${ll.lng.toFixed(4)}`;
    const user = b.userIds.map(tokenOf);
    // position dans la liste utilisateur : dernier point utilisateur à l'indice <= i
    let u = 0; for (let k = 0; k <= i; k++) { const j = b.userIds.indexOf(b.ids[k]); if (j >= 0) u = j; }
    const isUser = !insert && b.userIds.includes(b.ids[i]);
    if (isUser) user[u] = tok; else user.splice(u + 1, 0, tok);
    const mid = user.slice(1, -1);
    const go = () => {
      $('#pf-wps').value = mid.join(' ');
      ['#pf-exit', '#pf-entry'].forEach((sel) => { const el = $(sel); if (el) el.value = 'none'; });
      run(false);
    };
    if (!$('#pf-wps')) {
      store.set('form', { ...store.get('form', {}), wps: mid.join(' '), exit: 'none', entry: 'none' });
      openForm();
      if (ETAT.lastForm) $('#pf-time').value = ETAT.lastForm.time;
      setTimeout(go, 400);
    } else go();
  }

  // alertes du PDF : les bloquantes (⛔) d'abord et jamais coupées ; les autres jusqu'à `max` lignes en tout, le reste compté
  function pdfAlerts(al, max = Infinity) {
    const stop = al.filter((x) => /^⛔/.test(x)), rest = al.filter((x) => !/^⛔/.test(x)), keep = rest.slice(0, Math.max(0, max - stop.length));
    return { lines: [...stop.map((x) => ({ t: x.replace(/^⛔\s*/, ''), stop: true })), ...keep.map((t) => ({ t, stop: false }))], more: rest.length - keep.length };
  }
  console.assert((() => { const r = pdfAlerts(['vent fort', '⛔ R1', '⛔ R2', '⛔ ZRT', '⛔ P5'], 3); return r.lines.map((l) => l.t + (l.stop ? '!' : '')).join() === 'R1!,R2!,ZRT!,P5!' && r.more === 1; })(), 'pdfAlerts : 4 ⛔ sur 5 → les 4 d\'abord, aucune coupée');
  // PDF : ce qui rend le verdict rouge (verdict().all[0..red[) écrit BLOQUANT, en premier, jamais coupé ; puis le reste des raisons et les alertes sans ⛔
  const pdfVerdictAlerts = (V, al, max) => pdfAlerts([...V.all.map((r, i) => (i < V.red ? '⛔ ' : '') + r), ...al.filter((x) => !/^⛔/.test(x) && !V.all.includes(x))], max);
  console.assert((() => { const r = pdfVerdictAlerts({ all: ['R1', 'carburant insuffisant', 'masse > MTOW', 'vent traversier'], red: 3 }, ['⛔ R1', 'relief indisponible', 'vent indisponible'], 4);
    return r.lines.map((l) => l.t + (l.stop ? '!' : '')).join() === 'R1!,carburant insuffisant!,masse > MTOW!,vent traversier' && r.more === 2; })(), 'pdfVerdictAlerts : rouges du verdict d\'abord, jamais coupées');
  // rang d'une alerte : 2 à régler avant de partir, 1 à surveiller, 0 bon à savoir (sans effet sur le verdict). Un texte inconnu d'ici est « à surveiller »
  const ZONE = /^(P|R|D|ZRT)\b/, REGLER = /^(⛔|Carburant insuffisant|Masse au décollage|Centrage hors limites|Météo en route : VFR défavorable)/;
  const SAVOIR = /^(\d* ?zones? de (parachutage|voltige) |Hors de portée de plané|QNH de \d|Soleil bas|Turbulence thermique|Givrage carburateur fort probable en descente|Route modifiée pour contourner|Pas de TAF pour |\w{4} : longueur de (la )?piste (\d+° )?non confirmée|\w{4} : pente de la piste inconnue|(Licence|Certificat médical).* valable jusqu'au|Distance d'atterrissage inconnue pour |[^:]+ \(RMZ, )/i;
  function rang(x) {
    if (REGLER.test(x)) return 2;
    if (/^Zone de parachutage .* à 0\.\d NM de la route/.test(x)) return 1;   // à moins de 1 NM : des parachutistes peuvent tomber sur la route
    const c = /^Coupe verticale : à [\d /]+ ft la route pénètre (.*) — /.exec(x);   // espace à clairance : la navigation habituelle ; zone réglementée ou dangereuse : à vérifier
    return SAVOIR.test(x) || (c && !c[1].split(', ').some((n) => ZONE.test(n))) ? 0 : 1;
  }
  console.assert([['⛔ TAF LFDH vers 13:26Z', 2], ['Carburant insuffisant : 20 L', 2], ['Zone de voltige 6660 SITE 1', 0], ['Zone de parachutage 307 WRIGHT à 1.0 NM de la route', 0], ['Zone de parachutage 307 WRIGHT à 0.4 NM de la route', 1], ['⛔ Classe A', 2], ['Coupe verticale : à 2500 ft la route pénètre TMA PYRENEES 1 (D) — clairance', 0], ['Coupe verticale : à 3000 / 5500 ft la route pénètre TMA PYRENEES 1 (D) — clairance', 0], ['Coupe verticale : à 2500 ft la route pénètre R 46 G , TMA PYRENEES 1 (D) — clairance', 1],
    ['ZRT activable : ZRT SEYRESSE', 1], ['Distance d\'atterrissage inconnue pour F-HAFF', 0], ['Distance d\'atterrissage non calculable pour F-HAFF', 1], ['Givrage carburateur fort probable en croisière (T 5 °C)', 1], ['NOTAM : non chargés', 1], ['P 4 LACQ contournée à 0,8 NM seulement', 1], ['Une alerte ajoutée plus tard', 1]].every(([x, n]) => rang(x) === n), 'rang des alertes');
  function alertsOf(b) {
    const al = [];
    if (ETAT.ZONES && ETAT.ZONES.failed) al.push('⛔ Zones P / R / D non chargées (réseau) : contournement et traversées NON vérifiés. Relancer la préparation, ou vérifier sur la carte OACI.');
    if (ETAT.ASP && ETAT.ASP.failed) al.push('⛔ Espaces aériens non chargés (réseau) : classes, fréquences et plafonds de la route NON vérifiés. Relancer la préparation.');
    // terrains fermés par NOTAM, TAF et horaires à l'heure de passage
    for (const t of [b.depInfo, b.arrInfo, b.altInfo].filter(Boolean)) {
      t.notams.filter((n) => isClosure(n) && notamAt(n, t.when, t.id)).forEach((n) => { const nom = t.nom || (t.rw ? String(Math.round(t.rw.best.qfu / 10) || 36).padStart(2, '0') : ''), x = PV.autrePiste(n, nom, t.doute ? null : t.grass); al[x ? 'push' : 'unshift'](`${x ? '' : '⛔ '}NOTAM ${n.ref} ${t.id} : ${x ? `piste ${x} fermée, pas celle du calcul (${nom}),` : /^MR/.test(n.q || '') ? 'piste fermée' : /^FA/.test(n.q || '') ? 'terrain fermé' : 'fermeture'} à l'heure ${t.role === 'DÉPART' ? 'du départ' : "d'arrivée"} (${utc(t.when)})${n.d ? `, créneaux ${n.d}` : ''} — ${(n.efr || n.e || '').slice(0, 140)}`); });
      const tf = tafAt(A.tafs[t.id], t.when);
      // dégagement sous un orage ou dans le brouillard : il ne sert plus à rien, mais le vol prévu n'y va pas
      if (tf && tf.bad && tf.bad.length) al.push(`${tf.stop && t.role !== 'DÉGAGEMENT' ? '⛔ ' : ''}TAF ${t.id} vers ${utc(t.when)} : ${tf.bad.join(' ; ')}.${tf.stop && t.role === 'DÉGAGEMENT' ? ' Choisis un autre terrain de dégagement.' : ''}`);
      else if (tf && tf.out) al.push(`TAF ${t.id} : ne couvre pas ${utc(t.when)}, à relire avant le vol.`);
      else if (!tf && Object.keys(A.tafs || {}).length) al.push(`Pas de TAF pour ${t.id} : regarder les terrains voisins et la météo de route.`);
      const oh = outsideHours(t.v, t.when), fa = t.role === 'ARRIVÉE' && (b.f.refuel || b.f.rt || b.f.stages) ? fuelAt(t.v, t.when) : null;
      if (fa && fa.open === false) al.push(`${t.id} : carburant — ${fa.txt} à l'arrivée ${utc(t.when)}. Prévoir un autre terrain pour l'avitaillement ou appeler.`);
      if (oh) al.push(`${t.id} : ${t.role === 'DÉPART' ? 'départ' : t.role === 'DÉGAGEMENT' ? 'dégagement éventuel' : 'arrivée'} ${utc(t.when)} ${oh.closed ? `: service ATS non assuré (${oh.win})` : `en dehors des horaires ATS publiés (${oh.win}${oh.wide ? ', fenêtre la plus large de la saison' : ''})`}, à vérifier sur la VAC${oh.ppr ? ' — PPR mentionné' : ''}.`);
    }
    // donnée absente ou trop vieille : elle n'a rien prouvé, donc jamais « On peut partir »
    if (!b.wxRoute || !b.wxRoute.pts || !b.wxRoute.pts.length) al.push(`Météo de route non chargée${b.wxRoute && b.wxRoute.err ? ` (${b.wxRoute.err})` : ''} : rien n'est vérifié en route, lire TEMSI, WINTEM et TAF sur aviation.meteo.fr.`);
    if (!Object.keys(A.tafs || {}).length) al.push('TAF non chargés : à lire sur aviation.meteo.fr.');
    sourcesOf(b).rows.filter((r) => !r.ok && /^(NOTAM|SUP AIP)$/.test(r.src)).forEach((r) => al.push(`${r.src} : ${r.why} — à lire sur SOFIA-Briefing avant le vol.`));
    // zones ou espaces d'un autre cycle AIRAC que le vol (fichier absent : déjà dit plus haut, en rouge)
    sourcesOf(b).rows.filter((r) => !r.ok && /^(Zones P|Espaces aériens)/.test(r.src) && r.why !== 'non chargé').forEach((r) => al.push(`${r.src} du site : ${r.why}.`));
    if (b.legftNon) al.push(b.legftNon);
    if (b.dataAt && b.dataAt.calc && Date.now() - b.dataAt.calc > 3 * 36e5) al.push('Météo de route non actualisée : obtenue il y a plus de 3 h, relancer la préparation avec du réseau.');
    { const N = A.NOTAM || {}, fin = Date.parse(N.generated || '') + (N.horizon || 24) * 36e5; if (+b.eta > fin) al.push(`NOTAM connus seulement jusqu'au ${new Date(fin).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', timeZone: 'UTC' })} à ${utc(new Date(fin))} : à relire sur SOFIA-Briefing avant le vol.`); }
    { const m = (A.NOTAM || {}).generated ? [...new Set([b.f.dep, b.f.arr, b.f.alt].filter((id) => id && !A.notamAsked(id)))] : []; if (m.length) al.push(`NOTAM de ${m.join(', ')} non collectés : à lire sur SOFIA-Briefing avant le vol.`); }
    PV.metarAlerts(b).forEach((x) => (x.startsWith('⛔') ? al.unshift(x) : al.push(x)));
    al.push(...PV.vfrMinima(b), ...PV.icingAlerts(b), ...PV.specialZones(b), ...PV.borderAlerts(b), ...nightAlerts(b), ...PV.montagneAlerts(b), ...PV.valleeAlerts(b), ...PV.reelAlerts(b), ...PV.safetyAlerts(b));
    PV.sigmetAlerts(b).forEach((x) => (x.startsWith('⛔') ? al.unshift(x) : al.push(x)));
    PV.dayAlerts(b).forEach((x) => (x.startsWith('⛔') ? al.unshift(x) : al.push(x)));
    { const F = fuelLines(b); if (F.short) al.push(resRaisedTxt(F.R, b.f.res)); }
    // piste plus courte que la distance sans marge : rouge. Longueur non confirmée ou pente hors de la règle : le calcul ne prouve rien, l'alerte d'à côté le dit
    perfWorst(b).filter((x) => x.court).forEach((x) => al.unshift(`⛔ ${x.t.id} : piste trop courte pour ${x.k === 'tod' ? 'le décollage' : 'l\'atterrissage'}, ${x.worst} m nécessaires au plus défavorable, sans aucune marge, pour ${dispoTxt(x.t, x.k)}.`));
    perfWorst(b).filter((x) => !x.ok && !x.court).forEach((x) => al.push(`${x.t.id} : ${x.k === 'tod' ? 'décollage' : 'atterrissage'} au plus défavorable ${x.worst} m, ${x.need} m avec la marge recommandée, pour ${dispoTxt(x.t, x.k)}${x.t.rw ? ` (${x.t.rw.best.qfu}°)` : ''} — vérifier les performances.${x.k === 'ldg' && !x.t.decl ? ' Seuil décalé non déduit : lire la LDA sur la VAC.' : ''}`));
    perfWorst(b).filter((x) => x.da - x.t.elev >= 2000).forEach((x) => al.push(`${x.t.id} : altitude-densité ${x.da} ft au plus chaud (terrain à ${x.t.elev} ft) — performances nettement réduites (décollage plus long, montée plus faible).`));
    recentAlerts(b).forEach((x) => (x.startsWith('⛔') ? al.unshift(x) : al.push(x)));
    semiCircular(b).forEach((x) => al.push(`Règle semi-circulaire : ${x.lg.from}→${x.lg.to} (Rm ${r3(x.lg.tm)}°, vers l'${x.east ? 'est' : 'ouest'}) à ${x.lg.ft || b.f.ft} ft, à plus de 3000 ft sol — prendre ${x.east ? 'un millier impair' : 'un millier pair'} + 500 ft${x.sug ? `, par exemple ${x.sug} ft` : ''}.`));
    const rf = regFt(b.f.rg.name);
    if (rf != null && Math.abs(rf - b.f.ft) > 1500) al.push(`Régime « ${b.f.rg.name} » prévu pour ${rf} ft alors que la croisière est à ${b.f.ft} ft : vitesse et consommation à revoir.`);
    for (const [k, lbl] of [['lic', 'Licence / prorogation'], ['med', 'Certificat médical']]) {
      const dv = b.f[k] ? new Date(b.f[k] + 'T23:59:59Z') : null;
      if (dv && dv < b.eta) al.unshift(`⛔ ${lbl} de ${b.f.pil || 'pilote'} expiré(e) le ${b.f[k].split('-').reverse().join('/')}.`);
      else if (dv && dv - b.depT < 30 * 864e5) al.push(`${lbl} de ${b.f.pil || 'pilote'} valable jusqu'au ${b.f[k].split('-').reverse().join('/')} : à renouveler.`);
    }
    if (tzMismatch(b.depT)) al.push(tzWarn() + ' Vérifier l\'heure de départ ; les heures UTC du briefing restent justes.');
    if (b.windErr) al.push(b.windErr + ' Temps calculés sans vent.');
    if (b.wxFallback) al.push(`Service météo Open-Meteo indisponible depuis cette connexion : vent et météo de route pris dans la prévision des terrains publiée par le site (${b.wxFallback === '?' ? 'heure inconnue' : 'calculée à ' + utc(new Date(b.wxFallback))}), terrain le plus proche de chaque point, vent en altitude approché. Vérifier avec aviation.meteo.fr (TEMSI, WINTEM).`);
    if (b.wxMetno) al.push('Météo de route complétée par MET Norway (institut météorologique norvégien) : pas de visibilité ni de vent en altitude dans cette source, plafond estimé d\'après la température et le point de rosée.');
    if (b.elevErr) al.push(b.elevErr);
    if (b.detours.length) al.push(`Route modifiée pour contourner : ${[...new Set(b.detours.map((d) => d.around))].join(', ')} (points ${b.detours.map((d) => (d.name ? `${d.id} ${d.name}` : d.id)).join(', ')}).`);
    if (b.sun && b.eta > new Date(b.sun.set.getTime() + 30 * 6e4)) al.push(`Arrivée après la nuit aéronautique (coucher ${utc(b.sun.set)} + 30 min).`);
    if (b.sunDep && b.depT < new Date(b.sunDep.rise.getTime() - 30 * 6e4)) al.push('Départ avant le jour aéronautique.');
    (b.vigil || []).forEach((v) => al.push(`Vigilance Météo-France ${v.w.some((x) => x.lvl === 3) ? 'ROUGE' : 'ORANGE'} sur ${v.dep} pendant le vol : ${[...new Set(v.w.map((x) => x.ph))].join(', ')}.`));
    if (b.night && b.night.firstDark) al.push(`Nuit aéronautique à partir de ${b.night.firstDark.id} (passage ${utc(b.night.firstDark.eta)}, nuit ${utc(b.night.firstDark.night)}).`);
    if (b.loaded < b.reqFuel) al.push(`Carburant insuffisant : ${b.loaded} L à bord pour ${b.reqFuel} L requis (étape + dégagement + réserve).`);
    if (b.mb.mass > b.f.T.mtow) al.push(`Masse au décollage ${Math.round(b.mb.mass)} kg > MTOW ${b.f.T.mtow} kg.`);
    if (b.mb.cg == null) al.push(`Centrage non calculé : bras de levier ${b.f.T.label} à compléter (manuel de vol / fiche de pesée).`);
    else if (!b.mb.env) al.push(`Centrage non vérifié : enveloppe masse-centrage de ${b.f.T.label} à compléter (manuel de vol).`);
    else if (!b.mb.inEnv(b.mb.cg, b.mb.mass)) al.push(`Centrage hors limites au décollage (${b.mb.cg.toFixed(3)} m).`);
    if (b.mb.ldgCg != null && !b.mb.inEnv(b.mb.ldgCg, b.landMass)) al.push(`Centrage hors limites à l'atterrissage à ${b.f.arr} (${b.mb.ldgCg.toFixed(3)} m, ${Math.round(b.landMass)} kg).`);
    if (b.varKnown === false) al.push('Variation magnétique inconnue (pas de VAC au départ ni à l\'arrivée) : Rm et Cm sont des routes et caps VRAIS ; corriger avec la carte OACI.');
    if (b.f.ac.note) al.push(`${b.f.ac.reg} : ${b.f.ac.note}. Performances : ${b.f.T.source || 'log ACB'}.`);
    const tanks = b.f.T.fuel.tanks;
    if ((tanks[0].cap && b.f.fuel > tanks[0].cap) || (tanks[1] && b.f.aux > tanks[1].cap)) al.push('Quantité de carburant supérieure à la capacité des réservoirs.');
    for (const x of PV.crossWinds(b)) {   // démontré = information du manuel de vol, jamais une limite ; seule ta limite personnelle arrête la préparation
      const g = Math.round(x.crossG), w = Math.round(x.worst), how = `${Math.round(x.cross)} kt${x.gust ? `, ${g} kt en rafale` : ''}${w > g ? `, jusqu'à ${w} kt au pire cas (direction ±10°, secteur variable, rafales)` : ''} sur la piste ${x.qfu} (${x.t.wxSrc})`;
      if (x.pmax != null && g > x.pmax) al.unshift(`⛔ ${x.t.id} : vent traversier ${how} > ta limite personnelle de ${x.pmax} kt.`);
      else if (x.pmax != null && w > x.pmax) al.push(`${x.t.id} : vent traversier ${how} : le pire cas dépasse ta limite personnelle de ${x.pmax} kt.`);
      if (x.max && w > x.max) al.push(`${x.t.id} : vent traversier ${how}, au-delà du vent traversier démontré de l'avion (${x.max} kt, manuel de vol). Ce n'est pas une limite réglementaire : à juger selon ton expérience, l'état de la piste et tes minimums.`);
      else if (x.max && w >= x.max * .8) al.push(`${x.t.id} : vent traversier ${how}, proche du vent traversier démontré de l'avion (${x.max} kt, manuel de vol, pas une limite réglementaire).`);
      if (b.f.T.perso && !x.max && x.pmax == null && w >= 10) al.push(`${x.t.id} : vent traversier ${how}, à comparer à ton manuel de vol : vent traversier démontré non saisi pour cet avion, et pas de limite personnelle.`);
      if (x.head != null && x.head < -5) al.push(`${x.t.id} : vent arrière ${Math.round(-x.head)} kt même sur la meilleure piste (${x.qfu}).`);
    }
    for (const t of [b.depInfo, b.arrInfo]) {
      if (t.len && t.tod && dispo(t, 'tod') != null && t.tod > dispo(t, 'tod') * 0.85) al.push(`${t.id} : distance de décollage estimée ${t.tod} m pour ${dispoTxt(t, 'tod')} — vérifier les performances.`);
    }
    [b.depInfo, b.arrInfo, b.altInfo].filter(Boolean).forEach((t) => { if (!t.len) al.push(`${t.id} : longueur de piste inconnue (pas de VAC lue) — performances non vérifiées, voir la VAC.`); else if (t.doute) al.push(`${t.id} : longueur de la piste ${t.rw ? `${t.rw.best.qfu}° ` : ''}non confirmée, ${t.len} m retenus (le plus court) — la lire sur la VAC.`); });
    // au-delà de 4 % : hors du domaine de la règle (altiports, altisurfaces)
    [b.depInfo, b.arrInfo, b.altInfo].forEach((t) => { if (t && t.pente && Math.max(Math.abs(t.pente.haut), Math.abs(t.pente.bas)) > 4) al.push(`${t.id} piste ${t.nom} : ${A.penteTxt(t.pente)} — trop forte pour la correction du site, distances affichées non valables. Sens de piste, autorisation et performances : VAC et manuel de vol.`); });
    [b.depInfo, b.arrInfo, b.altInfo].forEach((t) => { if (t && t.len && !t.pente) al.push(`${t.id} : pente de la piste inconnue, non comptée dans les distances — à lire sur la VAC.`); });
    [[b.depInfo, 'haut', 1, 'décollage en montée'], [b.arrInfo, 'bas', -1, 'atterrissage en descente'], [b.altInfo, 'bas', -1, 'atterrissage en descente']].forEach(([t, k, s, l]) => { if (t && t.pente && s * t.pente[k] >= 2 && Math.max(t.pente.haut, -t.pente.bas) <= 4) al.push(`${t.id} piste ${t.nom} : ${l} (${A.penteTxt(t.pente)}) — le vent désigne cette piste, mais l'autre sens est plus favorable à la pente : QFU préférentiel à lire sur la VAC.`); });
    [[b.depInfo, 'tod', 'le décollage (TODA)'], [b.arrInfo, 'ldg', 'l\'atterrissage (LDA)'], [b.altInfo, 'ldg', 'l\'atterrissage (LDA)']].forEach(([t, k, l]) => { if (t && t.decl && dispo(t, k) == null) al.push(`${t.id} piste ${t.nom} : pas de distance publiée, ou illisible, pour ${l} dans ce sens — sens peut-être interdit, à lire sur la VAC.`); });
    if (b.depInfo && b.depInfo.tod == null) al.push(`Distances de décollage et d'atterrissage non calculables pour ${b.f.ac.reg || 'cet avion'} (pas de tableau de performances) — voir le manuel de vol.`);
    else if (b.arrInfo && b.arrInfo.ldg == null) {
      const l = b.arrInfo.doute ? null : dispo(b.arrInfo, 'ldg'), large = l && b.depInfo && l >= 2 * b.depInfo.tod;   // piste très longue pour cet avion : bon à savoir, sinon l'avis serait orange à chaque vol
      al.push(`${large ? 'Distance d\'atterrissage inconnue' : 'Distance d\'atterrissage non calculable'} pour ${b.f.ac.reg || 'cet avion'} (${b.f.T.perso ? 'pas saisie dans « Mon avion »' : 'absente des données du site'}) — voir le manuel de vol.${large ? ` Piste de ${l} m à ${b.f.arr}.` : ''}`);
    }
    const slow = b.legs.filter((lg) => lg.gs != null && lg.gs <= 0.5 * b.f.tas);
    if (slow.length) al.push(`Vitesse sol très faible (${slow.map((lg) => `${lg.from}→${lg.to} ${Math.round(lg.gs)} kt`).join(', ')}) : vent de face très fort annoncé, vérifier le vent et la durée.`);
    for (const t of [b.arrInfo, b.altInfo].filter(Boolean)) if (t.len && t.ldg && dispo(t, 'ldg') != null && t.ldg > dispo(t, 'ldg') * 0.85) al.push(`${t.id} : distance d'atterrissage ${t.ldg} m pour ${dispoTxt(t, 'ldg')} — vérifier les performances.${t.decl ? '' : ' Seuil décalé non déduit : lire la LDA sur la VAC.'}`);
    atsAlerts(b).forEach((x) => al.push(x));
    b.rtba.filter((r) => r.conflict && r.below && r.crossed).forEach((r) => al.push(r.pendant === false ? `AZBA : ${r.z.id} ${r.z.name} active à moins d'une heure du vol (${r.slots.join(', ')} UTC) : tout retard compte.` : `⛔ AZBA : ${r.z.id} ${r.z.name} active pendant le vol (${r.slots.join(', ')} UTC), ${zoneCross(r.ft || b.f.ft, r.gap || 0, r.z.lower, r.z.upper)} — contourner, changer d'altitude ou d'heure.`));
    if (b.rtba.length && !b.azbaKnown) al.push('Créneaux AZBA non publiés pour cette date : consulter l\'AZBA la veille / le jour même.');
    // zone P encore traversée à l'altitude prévue après le contournement : bloquant (#111), avec sa cause
    b.zones.filter((x) => x.crossed && x.below && x.z.type === 'P').forEach((x) => {
      const inside = [b.pts[0], b.pts[b.pts.length - 1]].some((q) => inPoly(q, x.z.poly)), n = (b.near || []).find((y) => y.z.id === x.z.id && y.m == null && y.d > 0);
      if (x.noGround) return al.push(pZoneUnknown(x.z));   // sol inconnu sous une limite ASFC/AGL : on ne sait pas si le vol passe au-dessus (#111, Audit)
      al.push(`⛔ Zone interdite ${x.z.id} ${x.z.name} (${x.z.lower} – ${x.z.upper}) ${zoneCross(x.ft || b.f.ft, x.gap, x.z.lower, x.z.upper)}${n ? ` (point ${n.at} à ${n.d.toFixed(1).replace('.', ',')} NM de la zone : trop près pour la contourner)` : ''} — ${inside ? 'départ ou arrivée dans la zone : accord du gestionnaire nécessaire' : n ? 'changer d\'altitude ou de point de sortie' : 'contourner ou changer d\'altitude'}.`);
    });
    // contournement à marge réduite (point de la route à moins de 2 NM de la zone) : le dire, la marge habituelle est 2 NM
    const nm1 = (x) => x.toFixed(1).replace('.', ',');
    [...new Map((b.near || []).filter((y) => y.m != null && (b.detours || []).some((d) => d.around === `${y.z.id} ${y.z.name}`)).map((y) => [y.z.id + y.at, y])).values()]
      .forEach((y) => al.push(`${y.z.id} ${y.z.name} contournée à ${nm1(y.m)} NM seulement (point ${y.at} à ${nm1(y.d)} NM de la zone).`));
    b.zones.filter((x) => x.crossed && x.below && x.act && x.act.st === 'active' && x.act.pendant === false).forEach((x) => al.push(`Zone ${x.z.id} ${x.z.name} (${x.z.lower} – ${x.z.upper}) active à moins d'une demi-heure du vol (${x.act.why}) : tout retard compte.`));
    b.zones.filter((x) => x.crossed && x.below && x.act && x.act.lire).forEach((x) => al.push(`Zone ${x.z.id} ${x.z.name} (${x.z.lower} – ${x.z.upper}) peut-être active, à vérifier : ${zoneCross(x.ft || b.f.ft, x.gap, x.z.lower, x.z.upper)} — ${x.act.why}. NOTAM, AUP ou SIV.`));
    b.zones.filter((x) => x.crossed && x.below && x.act && x.act.st === 'active' && x.act.pendant !== false).forEach((x) => al.push(`⛔ Zone ${x.z.id} ${x.z.name} (${x.z.lower} – ${x.z.upper}) active pendant le vol (${x.act.why}) et ${zoneCross(x.ft || b.f.ft, x.gap, x.z.lower, x.z.upper)} — contourner ou passer au-dessus / en dessous, ou obtenir l'accord du gestionnaire.`));
    b.zones.filter((x) => x.crossed && x.below && x.z.sup && x.z.sup.active !== false).forEach((x) => al.push(`${x.z.sup.active ? '⛔ ZRT active pendant le vol' : 'ZRT activable'} : ${x.z.name} (${x.z.id}, ${x.z.lower} – ${x.z.upper}) ${zoneCross(x.ft || b.f.ft, x.gap, x.z.lower, x.z.upper)} — ${x.z.sup.active ? 'contournement obligatoire sauf accord du gestionnaire' : 'vérifier son activation (NOTAM, SIV)'} ; ${x.z.rmk.split(' — ')[1] || ''}.`));
    if (b.wxRoute && b.wxRoute.worst) al.push(`Météo en route : ${PV.WXTXT[b.wxRoute.worst]} (${[...new Set(b.wxRoute.pts.flatMap((p) => p.why))].slice(0, 4).join(', ')}).`);
    if (b.ens && !b.ens.err && b.ens.both < 50) al.push(`Probabilité VFR faible : ${b.ens.both} % des scénarios ECMWF donnent un plafond au-dessus de 1500 ft sol et des rafales sous 25 kt sur toute la route.`);
    if (b.conf && b.conf.bad && b.conf.bad.length) al.push(`Prévision incertaine : les modèles météo divergent sur ${b.conf.bad.length} des ${b.conf.pts.length} points comparés (${b.conf.bad[0].why[0]}).`);
    if (b.gramet && !b.gramet.err && b.gramet.icing) al.push(`GRAMET : givrage probable près de ${PV.altsTxt(b)} (nuage entre 0 et -15 °C) — vol VFR hors nuages impératif, prévoir une altitude plus basse.`);
    if (b.gramet && !b.gramet.err && b.gramet.storm) al.push('GRAMET : instabilité / orages possibles sur le trajet (voir TEMSI).');
    if (b.mountain) b.mountain.warn.forEach((w) => al.push('Montagne : ' + w));
    // relief illisible : pas de coupe, les espaces de chaque branche suffisent pour la classe A
    { const A1 = b.vprofile ? b.vprofile.conflicts.filter((c) => /\(A\)$/.test(c.name)) : b.legs.flatMap((l) => (l.airspaces || []).filter((s) => s.cls === 'A')); if (A1.length) al.unshift(`⛔ Espace de classe A, interdit au VFR : à ${PV.altsTxt(b)} la route pénètre ${[...new Set(A1.map((c) => c.name))].join(', ')} — changer d'altitude ou contourner.`); }
    if (b.vprofile && b.vprofile.conflicts.length) al.push(`Coupe verticale : à ${PV.altsTxt(b)} la route pénètre ${[...b.vprofile.conflicts].sort((x, y) => ZONE.test(y.name) - ZONE.test(x.name)).map((c) => c.name).slice(0, 4).join(', ')} — clairance ou changement d'altitude.`);
    if (b.legs.some((l) => l.safe && l.safe.alt > (l.ft || b.f.ft))) al.push(`Altitude de croisière ${PV.altsTxt(b)} inférieure à l'alti sécu de ${b.legs.filter((l) => l.safe && l.safe.alt > (l.ft || b.f.ft)).map((l) => `${l.from}-${l.to} (${l.safe.alt} ft)`).join(', ')}. Elle passe au-dessus de tous les sommets à 5 NM de chaque côté.`);
    return al;
  }

  // distance utilisable : TODA au décollage, LDA à l'atterrissage quand la VAC les donne, sinon la longueur totale
  const dispo = (t, k) => { const d = k === 'tod' ? t.toda : t.lda; return d === undefined ? t.len : d; };   // null : non publiée dans ce sens
  const dispoTxt = (t, k) => (dispo(t, k) == null ? 'aucune distance publiée dans ce sens' : `${dispo(t, k)} m ${t.decl ? (k === 'tod' ? `utilisables au décollage${t.nuit ? ' de nuit' : ''} (piste ${t.nom})` : `utilisables à l'atterrissage${t.nuit ? ' de nuit' : ''} (LDA, piste ${t.nom})`) : 'de piste'}`);
  console.assert(dispoTxt({ len: 962, toda: 962, lda: 778, decl: true }, 'ldg').startsWith('778 m') && dispoTxt({ len: 650, toda: 511, lda: null, decl: true }, 'ldg').startsWith('aucune') && dispoTxt({ len: 962 }, 'ldg') === '962 m de piste', 'dispoTxt');
  // distances 15 m comparées à la piste (tableaux du manuel si disponibles, sinon estimation)
  function perfLine(b, sfx = '') {
    const it = (t, k, lbl) => t && t[k] ? `${lbl} ${esc(t.id)} <b>${t[k]} m</b>${t.len ? ` / ${dispoTxt(t, k)}` : ''}${t.grass ? ' (herbe)' : ''} <span class="meta">(${Math.round(t.temp)} °C ${t.wxSrc}, altitude densité ${t.da} ft)</span>` : '';
    const s = [it(b.depInfo, 'tod', 'Décollage'), it(b.arrInfo, 'ldg', 'Atterrissage'), it(b.altInfo, 'ldg', 'Dégagement')].filter(Boolean);
    if (!s.length) return '';
    const tk = b.f.T.takeoff || b.f.T.landing, tab = tk && tk.table && !tk.estime;
    return `<p class="meta">🛫 ${s.join(' · ')} — ${tab ? 'tableaux du manuel de vol (altitude, température, masse, herbe ; vent de face compté seulement avec le METAR d\'un vol dans les 2 h)'  : tk && tk.estime ? 'estimation à partir du chiffre saisi pour cet avion (altitude, température, herbe, vent arrière ; aucun gain pour le vent de face ou une masse plus faible)' : 'estimation'}, passage 15 m. ${[b.depInfo, b.arrInfo, b.altInfo].every((t) => !t || t.decl) ? 'Distances utilisables lues dans la VAC.' : 'Quand la LDA n\'est pas indiquée, c\'est la longueur totale : seuil décalé à lire sur la VAC.'} Montée : ${esc(b.climb.src)}.</p>
      <p class="meta">📝 Route plan de vol (case 15) : <code id="pf-icao${sfx}">${esc(icaoRoute(b))}</code> <button class="btn" id="pf-icao-copy${sfx}">Copier</button></p>`;
  }
  // ---------- réserve finale comptée (#123) : la plus grande entre le choix du pilote (pf-res) et le minimum réglementaire
  // AMC1 NCO.OP.125(b), avion VFR : 30 min de jour, 45 min de nuit. Le cas « 10 min, vol local en vue du terrain » n'est pas appliqué : plus prudent.
  const isNightFlight = (n) => !!(n && (n.late || n.firstDark || n.early));
  function finalRes(res, night) {
    const legal = night ? 45 : 30, min = Math.max(+res || 0, legal);
    return { min, legal, raised: min > (+res || 0), night: !!night };
  }
  const resRaisedTxt = (R, set) => `Réserve finale relevée à ${R.min} min (${R.night ? 'vol de nuit' : 'vol de jour'}) : minimum réglementaire, AMC1 NCO.OP.125(b) ; réglage ${set} min.`;
  console.assert(finalRes(20, false).min === 30 && finalRes(30, true).min === 45 && finalRes(60, true).min === 60 && !finalRes(60, true).raised && finalRes(30, true).raised
    && finalRes(45, false).min === 45 && finalRes('', false).min === 30, 'finalRes : jour 20 → 30, nuit 30 → 45, nuit 60 → 60');
  // ---------- carburant minimal détaillé (30) : étape + dégagement + réserve finale (comptée par finalRes)
  function fuelLines(b) {
    const R = finalRes(b.f.res, isNightFlight(b.night)), night = R.night, legal = R.legal;
    const taxi = TAXI_L, climb = Math.max(0, (b.climb ? b.climb.fuel : taxi) - taxi), cruise = b.totFuel - taxi - climb;
    const rows = [['Roulage', taxi, 'mise en route, roulage, essais moteur'], ['Surplus de montée', climb, b.climb ? b.climb.src : ''], ['Croisière', cruise, `${b.totDist.toFixed(0)} NM au vent prévu`]];
    if (b.altLeg) rows.push([`Dégagement ${b.altLeg.to}`, b.altLeg.fuel, `${b.altLeg.dist.toFixed(0)} NM + approche`]);
    rows.push([`Réserve finale (${R.min} min)`, b.resFuel, `${R.raised ? `relevée (réglage ${b.f.res} min) au ` : ''}minimum réglementaire ${legal} min ${night ? 'de nuit' : 'de jour'} (AMC1 NCO.OP.125(b))`]);
    if (b.wxRes) rows.push([`Réserve météo (${b.wxRes.pct} %)`, b.wxRes.L, b.wxRes.why.join(' et ')]);
    return { rows, total: b.reqFuel, loaded: b.loaded, margin: b.loaded - b.reqFuel, legal, short: R.raised, R };
  }
  console.assert((() => { const r = fuelLines({ night: null, climb: { fuel: 6, src: '' }, totFuel: 30, totDist: 80, altLeg: null, f: { res: 20 }, resFuel: 9, wxRes: null, reqFuel: 39, loaded: 60 });
    return r.rows[1][1] === 4 && r.rows[2][1] === 24 && r.short && r.margin === 21 && /Réserve finale \(30 min\)/.test(r.rows[3][0]); })(), 'fuelLines');
  // ---------- performances au plus défavorable (31) et altitude-densité (32)
  // marges recommandées : UK CAA Safety Sense 7 (×1,33 au décollage, ×1,43 à l'atterrissage ; herbe mouillée +10 % au décollage, +15 % à l'atterrissage par rapport à l'herbe sèche)
  function perfWorst(b) {
    const W = b.dayWx;
    return [[b.depInfo, 'tod', 'takeoff', b.mb.mass, 1.33, 1.10], [b.arrInfo, 'ldg', 'landing', b.landMass, 1.43, 1.15], [b.altInfo, 'ldg', 'landing', b.landMass, 1.43, 1.15]].filter(([t]) => t).map(([t, k, tk, mass, fac, wet]) => {
      const pt = W && W.pts.find((x) => x.id === t.id && x.h), day = new Date(t.when);   // point sans prévision (aucune source joignable) : on garde la température du terrain
      const tMax = pt ? Math.max(t.temp, ...pt.h.time.map((x, i) => (x.slice(0, 10) === day.toISOString().slice(0, 10) ? pt.h.temperature_2m[i] : -99))) : t.temp;
      const rainy = pt ? pt.h.time.some((x, i) => Math.abs(Date.parse(x + 'Z') - t.when) <= 6 * 3600e3 && pt.h.precipitation[i] >= 0.3) : false;
      const tb = b.f.T[tk] && b.f.T[tk].table, pc = { elev: t.zp ?? t.elev, temp: tMax, grass: t.grass, head: Math.min(0, t.rw ? t.rw.best.head || 0 : 0), mass };
      const base = tb ? perfDist(tb, pc) * A.facteurPente(t.pente, k) : t[k] ? Math.round(t[k] * (1 + 0.01 * Math.max(0, tMax - t.temp))) : null;   // t[k] compte déjà la pente
      const worst = base ? Math.round(base * (t.grass && rainy ? wet : 1) / 5) * 5 : null, need = worst ? Math.round(worst * fac / 5) * 5 : null;
      const isa = 15 - 2 * t.elev / 1000, da = Math.round((t.elev + 118.8 * (tMax - isa)) / 100) * 100;
      return { t, k, normal: t[k], worst, need, fac, tMax: Math.round(tMax), wet: t.grass && rainy, da, daNow: t.da, court: worst != null && t.role !== 'DÉGAGEMENT' && !t.doute && !(t.pente && Math.max(Math.abs(t.pente.haut), Math.abs(t.pente.bas)) > 4) && dispo(t, k) != null && worst > dispo(t, k), ok: need == null || !t.len || dispo(t, k) == null || need <= dispo(t, k) };   // non publiée : alerte à part (alertsOf)
    });
  }
  // ---------- ce que change la masse : mêmes calculs au plus défavorable, avec moins de carburant, de passagers ou de bagages, et à la masse maximale
  function masses(b) {
    const f = b.f, V = [['Ton vol', {}], ...(f.fuel > 30 ? [['30 L de moins', { fuel: f.fuel - 30 }]] : []), ...(f.m3 > 0 ? [['Sans passagers arrière', { m3: 0 }]] : []), ...(f.m2 > 0 ? [['Seul à l\'avant', { m2: 0 }]] : []), ...(f.m4 > 0 ? [['Sans bagages', { m4: 0 }]] : []), ['Masse maximale', null]];
    return V.map(([nom, d]) => {
      const g = { ...f, ...d }, mb = d ? PV.massBalance(g) : { ...b.mb, mass: f.T.mtow }, land = mb.mass - b.totFuel * f.T.fuel.density, L = g.fuel + (g.aux || 0);
      const cg = d ? mb.status(mb.cg, mb.mass) : null, P = perfWorst({ ...b, f: g, mb, landMass: land }).filter((x) => x.t.role !== 'DÉGAGEMENT' && x.need);
      return { nom, mass: Math.round(mb.mass), over: mb.mass > f.T.mtow, cg, court: !!d && L < b.reqFuel, P: P.map((x) => ({ k: x.k, need: x.need, reste: dispo(x.t, x.k) == null ? null : dispo(x.t, x.k) - x.need })) };
    });
  }
  function masseHtml(b) {
    if (!b.f.T.takeoff || !b.f.T.takeoff.table || b.f.T.takeoff.estime) return '<p class="meta">Effet de la masse : non calculé, le site n\'a qu\'une distance de décollage pour cet avion, à la masse maximale. Le manuel de vol donne les autres.</p>';
    const M = masses(b), K = ['tod', 'ldg'].filter((k) => M[0].P.some((x) => x.k === k)); if (!K.length) return '';
    const c = (x) => (!x ? '<td>–</td>' : `<td${x.reste != null && x.reste < 0 ? ' style="color:#ff6b6b;font-weight:bold"' : ''}>${x.need} m${x.reste == null ? '' : ` <small>(${x.reste < 0 ? `manque ${-x.reste}` : `reste ${x.reste}`} m)</small>`}</td>`);
    return `<table class="legs"><caption style="text-align:left">Ce que change la masse (distances au plus défavorable, avec marge)</caption><tr><th></th><th>Masse</th>${K.map((k) => `<th>${k === 'tod' ? `Décollage ${esc(b.f.dep)}` : `Atterrissage ${esc(b.f.arr)}`}</th>`).join('')}<th>À savoir</th></tr>
      ${M.map((x) => `<tr><td style="text-align:left">${esc(x.nom)}</td><td>${x.mass} kg</td>${K.map((k) => c(x.P.find((y) => y.k === k))).join('')}<td style="text-align:left">${[x.nom === 'Ton vol' && 'comme prévu', x.over && '<b style="color:#ff6b6b">trop lourd</b>', x.cg === 'out' && '<b style="color:#ff6b6b">centrage hors limites</b>', x.cg === 'unknown' && 'centrage non vérifié', x.court && `<b style="color:#ff6b6b">moins que les ${b.reqFuel} L requis</b>`].filter(Boolean).join(', ') || '–'}</td></tr>`).join('')}</table>
      <p class="meta">En dessous de la masse la plus légère du tableau du manuel, la distance ne diminue plus. Le taux de montée n'est pas calculé ici : voir le manuel de vol.</p>`;
  }
  function perfFuelHtml(b) {
    const F = fuelLines(b), P = perfWorst(b);
    return `<details><summary><b>Carburant minimal détaillé</b> — requis ${F.total} L, à bord ${F.loaded} L, marge <span style="color:${F.margin < 0 ? '#ff6b6b' : 'inherit'}">${F.margin} L</span></summary>
      <table class="legs"><tr><th>Poste</th><th>Litres</th><th>Détail</th></tr>${F.rows.map((r) => `<tr><td style="text-align:left">${esc(r[0])}</td><td>${r[1]}</td><td style="text-align:left">${esc(r[2])}</td></tr>`).join('')}
      <tr><th>Total requis</th><th>${F.total}</th><th></th></tr></table>
      ${F.short ? `<p class="meta">${esc(resRaisedTxt(F.R, b.f.res))}</p>` : ''}
      <p class="meta">Carburant inutilisable non compté : voir le manuel de vol. Pas d'imprévus de 5 % imposés en NCO, mais une marge reste prudente.</p></details>
      ${P.length ? `<details><summary><b>Performances au plus défavorable et altitude-densité</b></summary>
      <table class="legs"><tr><th>Terrain</th><th>Prévu</th><th>Défavorable</th><th>Avec marge</th><th>Utilisable</th><th>Alt.-densité</th></tr>
      ${P.map((x) => `<tr${x.ok ? '' : ' style="color:#ff6b6b;font-weight:bold"'}><td>${esc(x.t.id)} ${x.k === 'tod' ? 'décollage' : 'atterrissage'}${x.t.pente ? A.profilSvg(x.t.pente) : '<br>'}<small>${esc(A.penteTxt(x.t.pente))}${((p) => (p >= 1.005 ? `, +${Math.round((p - 1) * 100)} % de distance` : ''))(A.facteurPente(x.t.pente, x.k))}</small></td>${x.normal ? `<td>${x.normal} m</td><td>${x.worst} m <small>(${x.tMax} °C${x.wet ? ', herbe mouillée' : ''}, sans vent de face)</small></td><td>${x.need} m <small>(×${String(x.fac).replace('.', ',')})</small></td>` : '<td colspan="3">pas de tableau dans le manuel saisi : voir le manuel de vol</td>'}<td>${dispo(x.t, x.k) ?? '?'} m${x.t.len && !x.t.decl ? ' <small>(totale)</small>' : ''}</td><td>${x.daNow ?? '–'} ft <small>(${x.da} ft au plus chaud)</small></td></tr>`).join('')}</table>
      <p class="meta">Défavorable : température maximale du jour au terrain, pas de vent de face, herbe mouillée s'il pleut dans les 6 h (+10 % au décollage, +15 % à l'atterrissage). Marges recommandées par l'UK CAA (Safety Sense). Colonne « Utilisable » : TODA ou LDA lue dans la VAC (de nuit : la plus courte du jour et de la nuit), sinon longueur totale (« totale »). Pente, dans le sens de la piste : +10 % pour 2 % de montée au décollage ou de descente à l'atterrissage ; une pente favorable ne raccourcit rien. Altitudes IGN, bouts de piste OpenStreetMap : à comparer avec la VAC.
      Altitude utilisée pour les distances : ${[...new Set(P.map((x) => x.t))].filter((t) => t.zp != null).map((t) => `${esc(t.id)} ${t.zp} ft`).join(', ')} (la plus haute entre l'altitude du terrain et l'altitude-pression ; tableaux du manuel à vérifier).</p>${masseHtml(b)}</details>` : ''}`;
  }

  // ---------- arrivée (24, 25) : début de descente, vario, intégration, tour de piste, piste probable
  function arrivalPlan(b) {
    const lN = b.legs[b.legs.length - 1], v = b.arrInfo.v || {}, tdpTxt = (v.tdp || [])[0] || '', tdpFt = +((/(\d{3,4})\s*ft/i.exec(tdpTxt) || [])[1] || 0) || (b.arrInfo.elev + 1000);
    const cruise = lN.ft || b.f.ft, drop = Math.max(0, cruise - tdpFt), gs = lN.gs || b.f.tas, vs3 = Math.round(gs * 5 / 50) * 50, vs = Math.min(500, vs3);
    const nm = drop / vs * gs / 60, entry = /^[A-Z]{1,3}-[A-Z0-9]+$/.test(lN.from) ? lN.from : null, ref = entry ? b.legs.reduce((s, l, i) => s + (i < b.legs.length - 1 ? l.dist : 0), 0) : b.totDist - 3;
    const todAlong = Math.max(0, ref - nm), tod = PV.routePosAt(b, todAlong);
    const rw = b.arrInfo.rw, side = /main droite|right[- ]hand|RH\b|à droite/i.test(v.consignes || '') ? 'à droite (VAC)' : /main gauche|left[- ]hand|LH\b|à gauche/i.test(v.consignes || '') ? 'à gauche (VAC)' : 'côté : voir la VAC';
    return { tdpFt, tdpTxt, cruise, drop, vs, vs3, nm, todAlong, tod, entry, rw, side };
  }
  console.assert((() => { const b = { legs: [{ from: 'A', ft: 4500, gs: 100, dist: 30 }], f: { ft: 4500, tas: 100 }, totDist: 30, arrInfo: { elev: 0, v: { tdp: ['1000 ft (1000 ft AAL)'] }, rw: null }, depT: new Date(0) };
    b.legs[0].a = [43, 0]; b.legs[0].tc = 90; const r = arrivalPlan(b); return r.tdpFt === 1000 && r.vs === 500 && Math.round(r.nm * 10) === 117; })(), 'arrivalPlan');
  function arrivalHtml(b) {
    const x = arrivalPlan(b), vp = x.entry ? resolvePt(x.entry) : null;
    return `<details><summary><b>Arrivée à ${esc(b.f.arr)}</b> — descente vers ${x.todAlong.toFixed(0)} NM (${utc(x.tod.at)}), tour de piste ${x.tdpFt} ft</summary>
      <p class="meta">📉 <b>Début de descente</b> : ${x.drop ? `à ${x.nm.toFixed(1)} NM ${x.entry ? `avant ${esc(x.entry)}` : 'du terrain (3 NM avant)'}, soit vers ${x.todAlong.toFixed(0)} NM du départ (${utc(x.tod.at)}), de ${x.cruise} à ${x.tdpFt} ft à ${x.vs} ft/min (pente de 3° : ${x.vs3} ft/min à cette vitesse sol)` : 'pas de descente : croisière déjà à l\'altitude du tour de piste'}.</p>
      <p class="meta">🧭 <b>Intégration</b> : ${x.entry ? `par ${esc(x.entry)}${vp && vp.desc ? ` (${esc(vp.desc)})` : ''}` : 'en direct (pas de point d\'entrée publié choisi)'} · tour de piste <b>${esc(x.tdpTxt || x.tdpFt + ' ft')}</b> · ${esc(x.side)}
        · piste probable <b>${x.rw ? x.rw.best.qfu : '?'}</b>${x.rw && x.rw.best.head != null ? ` (vent ${x.rw.best.head >= 0 ? 'de face' : 'arrière'} ${Math.abs(Math.round(x.rw.best.head))} kt, travers ${Math.round(x.rw.best.cross)} kt)` : ''}.
        Fréquence : ${esc(((b.arrInfo.v || {}).freqs || [])[0] || 'A/A 123.500')}.</p>
      <p class="meta">Consignes particulières et circuit exact : <a href="data/vac/${esc(b.f.arr)}.pdf" target="_blank" rel="noopener" style="color:var(--link)">VAC ${esc(b.f.arr)}</a>.</p></details>`;
  }
  // ---------- fiche escale (26) : horaires du jour, PPR, carburant, paiement, taxe, contact, vie pratique
  function escaleCardHtml(b, sfx = '') {
    const id = b.f.arr, v = b.arrInfo.v || {}, e = (A.escaleOf && A.escaleOf(id)) || {}, fee = A.feeFor ? A.feeFor(id) : null, oh = outsideHours(v, b.eta), h = atsHours(v);
    const pr = e.pratique || {}, c = (e.contacts || []).find((x) => x.m === e.mail_escale) || {};
    const rows = [
      ['Horaires', h ? (oh ? `⚠️ arrivée ${utc(b.eta)} hors horaires (${oh.win})` : `arrivée ${utc(b.eta)} dans les horaires publiés`) + (h.ppr ? ' · PPR mentionné' : '') : 'H24 ou non précisé dans la VAC'],
      ...(fuelAt(v, b.eta) ? [['Carburant à l\'arrivée', `${fuelAt(v, b.eta).open === false ? '⚠️ ' : ''}${fuelAt(v, b.eta).txt} (arrivée ${utc(b.eta)}, à confirmer par téléphone)`]] : []),
      ['PPR / stationnement', (e.ppr || []).slice(0, 2).join(' — ') || 'pas de consigne relevée'],
      ['Carburant', e.none ? 'aucun' : ((e.fuel || []).join(', ') || 'voir VAC') + (e.fuel_season ? ' (pas d\'avitaillement une partie de l\'année : dates sur la VAC)' : '')], ['Paiement', (e.pay || []).join(', ') || 'non précisé'],
      ['Taxe d\'atterrissage', fee ? `${fee.tarif}${fee.note ? ' — ' + fee.note : ''}` : 'non renseignée'],
      ['Contact', e.mail_escale ? `${e.mail_escale} (${c.r || 'VAC'})` : ''] , ['Téléphone', (e.tel_ad || []).join(' / ')],
      ['Situation', pr.situation], ['Transports', pr.transports], ['Hôtels, restaurants', pr.hotels], ['Divers', pr.divers],   // noms de escale.json « pratique »
    ].filter((r) => r[1]);
    return `<details><summary><b>Fiche escale ${esc(id)}</b> ${esc((A.aptByIcao[id] || {}).name || '')}</summary><table class="legs">${rows.map((r) => `<tr><td style="text-align:left;white-space:nowrap">${esc(r[0])}</td><td style="text-align:left">${esc(r[1])}</td></tr>`).join('')}</table>
      <p class="meta">Relevé automatique de la VAC et des fiches du site : vérifier sur la VAC et auprès du terrain.
        ${(window.AWW_CONFIG || {}).contact ? `<button class="btn" data-propose="${esc(id)}">Proposer la taxe / une info au club</button> (publiée pour tous les pilotes après vérification)` : ''}</p>
      <label class="meta">📝 Mes notes sur ${esc(id)} (gardées sur cet appareil, rappelées à chaque préparation)<textarea id="pf-note-${esc(id)}${sfx}" rows="2" style="width:100%">${esc(adNote(id))}</textarea></label><button class="btn" data-note="${esc(id)}">Enregistrer la note</button></details>`;
  }
  // ---------- meilleur dégagement (28) : terrains à moins de 40 NM de l'arrivée, ouverts, sans fermeture NOTAM, TAF correct, piste assez longue, carburant
  // ce qui va ou ne va pas sur un terrain de secours à une heure donnée (aussi : plan B, prep-complements.js)
  function jugeTerrain(b, a, when) {
    const need = b.arrInfo.ldg ? Math.round(b.arrInfo.ldg * 1.43) : 600, v = vacAt(a.icao) || {}, len = pisteMax(v).lda, why = [], good = [];
    if (outsideHours(v, when)) why.push('fermé à cette heure');
    if (((A.NOTAM || {}).ad || {})[a.icao] && A.NOTAM.ad[a.icao].some((n) => isClosure(n) && notamAt(n, when, a.icao))) why.push('fermé par NOTAM');
    const tf = tafAt(A.tafs[a.icao], when); if (tf && tf.bad && tf.bad.length) why.push('TAF défavorable'); else if (tf && !tf.out) good.push('TAF correct');
    if (len && len < need) why.push(`piste ${len} m < ${need} m`);
    const fu = fuelAvail(v.escale, b.f.T); if (fu) good.push('carburant'); else if (fu === false) why.push('pas de carburant');
    if (/militaire|MIL\b/i.test((v.infos || '').slice(0, 300)) && !v.cap) why.push('militaire');
    return { len, why, good };
  }
  function bestAlternates(b) {
    const arr = A.aptByIcao[b.f.arr], when = new Date(b.eta.getTime() + 20 * 6e4);
    return A.APTS.filter((a) => a.icao !== b.f.arr && a.icao !== b.f.dep && a.icao.startsWith('LF') && vacAt(a.icao)).map((a) => {
      const d = distNm([+arr.la, +arr.lo], [+a.la, +a.lo]); if (d > 40) return null;
      const { len, why, good } = jugeTerrain(b, a, when);
      return { a, d, len, why, good, score: why.length * 100 + d - good.length * 5 };
    }).filter(Boolean).sort((x, y) => x.score - y.score).slice(0, 3);
  }
  function altHtml(b, sfx) {
    const L0 = bestAlternates(b); if (!L0.length) return '';
    return `<p class="meta">🔀 Dégagements possibles pour ${esc(b.f.arr)} (${utc(b.eta)} + 20 min) : ${L0.map((x) => `<b>${esc(x.a.icao)}</b> ${esc(x.a.name)} (${x.d.toFixed(0)} NM${x.len ? `, ${x.len} m` : ''}${x.good.length ? ', ' + x.good.join(', ') : ''}${x.why.length ? ` — <span style="color:#ff9f0a">${esc(x.why.join(', '))}</span>` : ''})${x.a.icao !== b.f.alt ? ` <button class="btn" data-setalt="${esc(x.a.icao)}">choisir</button>` : ' ✅ choisi'}`).join(' · ')}</p>`;
  }
  // ---------- avitaillement conseillé en voyage (29)
  function refuelPlan(trip) {
    if (trip.length < 2) return null;
    const out = [];
    trip.forEach((b, k) => { const nx = trip[k + 1]; if (!nx) return;
      const left = Math.round(b.loaded - b.totFuel), needNext = nx.reqFuel, can = fuelAvail((b.arrInfo.v || {}).escale, b.f.T);
      out.push({ id: b.f.arr, left, needNext, must: left < needNext, can, dist: b.totDist }); });
    return out;
  }
  function refuelHtml(trip) {
    const P = refuelPlan(trip); if (!P) return '';
    return `<p class="meta">⛽ <b>Avitaillement conseillé</b> : ${P.map((x) => `${esc(x.id)} : ${x.must ? `<b style="color:${x.can === false ? '#ff6b6b' : '#ff9f0a'}">plein nécessaire</b> (reste ${x.left} L, il faut ${x.needNext} L pour l'étape suivante)${x.can === false ? ' — ⛔ pas de carburant sur place (VAC)' : x.can === null ? ' — carburant non confirmé' : ''}` : `pas nécessaire (reste ${x.left} L, besoin ${x.needNext} L)`}`).join(' · ')}.</p>`;
  }

  function turnBackHtml(b) {
    const T = turnBacks(b); if (!T.length) return '';
    return `<div class="warn">↩️ <b>Points de demi-tour météo</b> : ${T.map((x) => `${esc(x.lg.from)}→${esc(x.lg.to)} : base prévue ~${x.bad.baseAmsl} ft vers ${x.bad.along.toFixed(0)} NM, il faut au moins ${x.need} ft (relief + 1000 ft + 500 ft sous les nuages) — décider au plus tard vers <b>${x.at.toFixed(0)} NM</b> (${utc(PV.routePosAt(b, x.at).at)}), repli <b>${esc(x.back.icao)}</b> ${esc(x.back.name || '')}`).join(' ; ')}. Marqués ↩ sur la coupe.</div>`;
  }
  // ---------- zones actives à l'heure de passage (44) : P, AZBA active, ZRT dans ses créneaux, R / D actives (plein) ; parachutage et R / D à vérifier (pointillés)
  function activeZones(b) {
    const out = [];
    for (const x of b.zones || []) {
      if (!x.crossed && x.d > 3) continue;
      const r = x.z.rtba && (b.rtba || []).find((y) => y.z === x.z), lim = `${x.z.lower} – ${x.z.upper}`, name = `${x.z.id} ${x.z.name}`;
      if (x.z.type === 'P') out.push({ poly: x.z.poly, col: '#d81b60', name, lim, why: 'zone interdite', sure: true });
      else if (x.z.rtba) { if (r && r.conflict) out.push({ poly: x.z.poly, col: '#ff3b30', name, lim, why: `AZBA active ${r.slots.join(', ')} UTC`, sure: true }); }
      else if (x.z.sup) { if (x.z.sup.active !== false) out.push({ poly: x.z.poly, col: '#e65100', name, lim, why: x.z.sup.active ? `ZRT active pendant le vol (SUP ${x.z.sup.num})` : `ZRT activable (SUP ${x.z.sup.num})`, sure: !!x.z.sup.active }); }
      else if (x.act && x.act.st !== 'inactive') out.push({ poly: x.z.poly, col: x.act.st === 'active' ? '#ff3b30' : '#fb8c00', name, lim, why: x.act.st === 'active' ? `active : ${x.act.why}` : `à vérifier : ${x.act.why}`, sure: x.act.st === 'active' });
    }
    const smp = PV.routeSamples(b, 2);
    for (const a of (ETAT.SPECIAL || {}).act || []) {
      if (Math.min(...smp.map((x) => distNm(x.p, [a.la, a.lo]))) > 3) continue;
      const r = /^FL/.test(a.upper) ? 2.5 : 1.5, poly = []; for (let k = 0; k < 360; k += 30) poly.push(destPt([a.la, a.lo], k, r));
      out.push({ poly, col: '#8e24aa', name: `${a.kind} ${a.name}`, lim: `jusqu'à ${a.upper}`, why: `${a.hours || 'horaires : voir AIP / NOTAM'} — cercle indicatif autour du site (ENR 5.5)`, sure: false });
    }
    return out;
  }
  // ---------- tours et SIV à l'heure de passage : CTR dont la tour est fermée ; SIV assuré seulement hors des horaires ATS d'un aérodrome (remarque ENR 2.2)
  const nz = (x) => String(x || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/[^A-Z]/g, '');
  const sivOnlyOutside = (rmk) => { const m = /(?:hors|en dehors des) (?:HOR|horaires) ATS (?:de l'a[ée]rodrome de |d'|de )?([A-ZÀ-Ü][A-ZÀ-Ü' -]{2,30}?)(?=\s*[.(]|\s+(?:Only|Outside)\b|$)/i.exec(rmk || ''); return m ? m[1].trim() : null; };
  console.assert(sivOnlyOutside('Uniquement Hors HOR ATS LA ROCHELLE. Only outside LA ROCHELLE ATS SKED.') === 'LA ROCHELLE' && sivOnlyOutside("(1) H24 (1) En dehors des horaires ATS de l'aérodrome de BIARRITZ (1) Outside") === 'BIARRITZ' && sivOnlyOutside('H24 Le contact radio n\'est pas garanti') === null, 'sivOnlyOutside');
  function atsAlerts(b) {
    const out = [], seen = new Set(), smp = PV.routeSamples(b, 2);
    b.legs.forEach((lg) => lg.airspaces.forEach((s) => {
      if (!s.poly || seen.has(s.name) || !/^(CTR|SIV)$/.test(s.kind)) return; seen.add(s.name);
      const e = smp.find((x) => inPoly(x.p, s.poly)); if (!e) return;
      const at = PV.routePosAt(b, e.along).at;
      if (s.kind === 'CTR') {
        const ap = A.APTS.find((a) => /^LF/.test(a.icao) && vacAt(a.icao) && /TWR/.test((vacAt(a.icao).freqs || []).join(' ')) && inPoly([+a.la, +a.lo], s.poly));
        const oh = ap && outsideHours(vacAt(ap.icao), at);
        if (oh) out.push(`${s.name} : tour de ${ap.icao} fermée à l'heure de passage (${utc(at)}, horaires ${oh.win}) — hors horaires la CTR n'est en général plus contrôlée (voir VAC / AIP) : auto-information ou SIV.`);
      } else {
        const n = sivOnlyOutside(s.rmk), ap = n && A.APTS.find((a) => /^LF/.test(a.icao) && vacAt(a.icao) && nz(a.name).includes(nz(n)));
        if (ap && atsHours(vacAt(ap.icao)) && !outsideHours(vacAt(ap.icao), at)) out.push(`${s.name} (${s.freq}) : assuré seulement hors des horaires ATS de ${ap.icao}, ouvert à ${utc(at)} — contacter les services de ${ap.icao} (fréquences sur la VAC) plutôt que le SIV.`);
      }
    }));
    return out;
  }
  // ---------- fréquences dans l'ordre du vol (43)
  function freqTimeline(b) {
    const out = [], fq = (id) => ((vacAt(id) || {}).freqs || []);
    out.push({ nm: 0, at: b.depT, where: `${b.f.dep} (départ)`, freq: fq(b.f.dep).join(' · ') || 'A/A 123.500', what: 'ATIS puis sol / tour / AFIS ou auto-information' });
    const v = b.vprofile, seen = new Set();
    let acc = 0;
    b.legs.forEach((lg) => { lg.airspaces.filter((s) => s.kind === 'SIV' && s.freq).forEach((s) => { if (seen.has(s.freq)) return; seen.add(s.freq); out.push({ nm: acc, at: PV.routePosAt(b, acc).at, where: `${s.name} (SIV)`, freq: s.freq, what: 'information de vol, écoute conseillée' }); }); acc += lg.dist; });
    const conf = new Set(v ? v.conflicts : []);
    ((v && v.segs) || []).filter((sg) => sg.freq && !/CTR/.test(sg.name) && sg.from > 3).sort((x, y) => x.from - y.from).forEach((sg) => {
      if (seen.has(sg.freq)) return; seen.add(sg.freq);
      const nm = Math.max(0, sg.from - (conf.has(sg) ? 5 : 1));
      out.push({ nm, at: PV.routePosAt(b, nm).at, where: sg.name, freq: sg.freq, what: conf.has(sg) ? 'traversé à l\'altitude prévue : demander le transit 5 NM avant' : 'au-dessus / en dessous : écoute ou contact recommandé' });
    });
    if (b.mountain) { const nm = Math.max(0, b.mountain.legs[0].along0); out.push({ nm, at: PV.routePosAt(b, nm).at, where: 'Montagne', freq: PV.FREQ_MONTAGNE, what: 'fréquence montagne : si l\'information de vol ne répond pas ; sur la 2e radio sinon', mont: true }); }
    const ap = typeof arrivalPlan === 'function' ? arrivalPlan(b) : null;
    out.push({ nm: ap ? ap.todAlong : b.totDist - 10, at: ap ? ap.tod.at : PV.routePosAt(b, b.totDist - 10).at, where: `${b.f.arr} (arrivée)`, freq: fq(b.f.arr).join(' · ') || 'A/A 123.500', what: 'ATIS / information, puis tour ou AFIS ou auto-information avant le début de descente' });
    return out.sort((x, y) => x.nm - y.nm);
  }
  function freqHtml(b) {
    const F = freqTimeline(b);
    return `<details><summary><b>Fréquences dans l'ordre du vol</b> (${F.length})</summary><table class="legs"><tr><th>Heure</th><th>NM</th><th>Où</th><th>Fréquence</th><th>Quoi</th></tr>
      ${F.map((x) => `<tr><td>${utc(x.at)}</td><td>${x.nm.toFixed(0)}</td><td style="text-align:left">${esc(x.where)}</td><td style="text-align:left">${esc(x.freq)}</td><td style="text-align:left">${esc(x.what)}</td></tr>`).join('')}</table>
      <p class="meta">Ordre calculé sur la route et l'altitude prévues. Fréquences des espaces : données OpenAir FFVP et VAC, à vérifier sur la carte.</p></details>`;
  }
  // ---------- terrains à éviter pour l'avion (46) : piste trop courte (distance du manuel à la masse max, ISA + 15 °C, avec marge), dès la saisie
  function adCheck(id, T) {
    const v = vacAt(id), a = A.aptByIcao[id]; if (!v || !a) return null;
    const len = rwyLength(v), P = pisteMax(v, (A.profilsLus || {})[id]), grass = isGrass(v), elev = v.alt != null ? +v.alt : +a.elev || 0, pc = { elev, temp: 30, grass, head: 0, mass: T.mtow };
    const to = T.takeoff && T.takeoff.table ? perfDist(T.takeoff.table, pc) : null, ld = T.landing && T.landing.table ? perfDist(T.landing.table, pc) : null;
    const nT = to ? to * 1.33 : 0, nL = ld ? ld * 1.43 : 0, need = Math.max(nT, nL), manque = (m) => (P.toda && nT * m > P.toda) || (P.lda && nL * m > P.lda), why = [];
    if (manque(1)) why.push(`piste ${len} m${P.lda < len ? ` (${P.lda} m au mieux à l'atterrissage)` : ''}${grass ? ' (herbe)' : ''} : il faut ~${Math.round(need / 10) * 10} m à la masse max par 30 °C avec la marge recommandée`);
    else if (manque(1.15)) why.push(`piste ${len} m${grass ? ' en herbe (herbe mouillée : +10 à 15 %)' : ''}, juste à la masse max par forte chaleur`);
    if (/interdit[^.]{0,60}(?:avions?|ACFT|aéronefs?) (?:non |de plus|>)|réservé aux (?:hélicoptères|ULM|planeurs)/i.test(v.consignes || '')) why.push('restrictions d\'usage dans la VAC (à lire)');
    if (v.prive || v.restreint) why.push(v.prive ? 'usage privé : autorisation nécessaire' : 'usage restreint : autorisation nécessaire');
    return why.length ? { id, why } : null;
  }
  function adCheckHtml() {
    const box = $('#pf-adcheck'); if (!box) return;
    const ac = FLEET.find((x) => x.reg === $('#pf-reg').value); if (!ac) { box.innerHTML = ''; return; } const T = TYPES[ac.type];
    const ids = [...new Set([$('#pf-dep').value, $('#pf-arr').value, $('#pf-alt').value, ...$('#pf-stages').value.split(/[\s,;]+/), ...$('#pf-wps').value.split(/[\s,;]+/)].map((x) => (x || '').trim().toUpperCase()).filter((x) => /^LF[A-Z]{2}$/.test(x)))];
    const bad = ids.map((id) => adCheck(id, T)).filter(Boolean);
    box.innerHTML = bad.length ? bad.map((x) => `<div class="warn" style="margin:2px 0">${esc(x.id)} pour ${esc(ac.reg)} : ${esc(x.why.join(' ; '))}</div>`).join('') : '';
  }
  // ---------- notes personnelles par terrain (47), gardées sur l'appareil
  const adNote = (id) => (store.get('adnotes', {})[id] || '');
  // points d'attention des retours d'expérience, puis le nombre des autres ; un avis de pilote, sans effet sur le verdict
  function rexHtml(b) {
    const L = [...new Set([b.f.dep, b.f.arr, b.f.alt].filter(Boolean))].map((id) => [id, A.rexDe(id)]).filter(([, l]) => l.length);
    return L.map(([id, l]) => { const g = l.filter((x) => x.grave), n = l.length - g.length; return `<div class="okk">📝 <b>Retours d'expérience, ${esc(id)}</b>${g.map((x) => `<br><b>Attention, ${esc(x.th)}</b> : ${esc(x.txt)}${x.nom ? ` <small>(${esc(x.nom)})</small>` : ''}`).join('')}<br><button type="button" class="btn" data-rex="${esc(id)}">${n ? `Lire ${g.length ? `${n} autre${n > 1 ? 's' : ''}` : n > 1 ? `les ${n} retours` : 'le retour'}` : 'Voir le détail'}</button></div>`; }).join('');
  }
  function notesHtml(b) {
    const ids = [...new Set([b.f.dep, b.f.arr, b.f.alt].filter(Boolean))].filter((id) => adNote(id));
    return ids.length ? `<div class="okk">📝 <b>Tes notes</b> : ${ids.map((id) => `<b>${esc(id)}</b> ${esc(adNote(id))}`).join(' · ')}</div>` : '';
  }
  // réserve finale du vol : connue une fois la nuit calculée (heures de passage) ; le requis suit (#123)
  function applyRes(b, night = nightInfo(b)) {
    b.night = night;
    const R = finalRes(b.f.res, isNightFlight(night)), rf = Math.round(R.min / 60 * b.f.ff);
    b.reqFuel += rf - b.resFuel; b.resFuel = rf; b.resMin = R.min;
    return b;
  }
  console.assert((() => {   // 56 L à bord, 55 L requis avec 30 min de réserve : juste de jour, insuffisant de nuit (réserve 45 min) → verdict rouge (marge < 0)
    const v = () => ({ f: { res: 30, ff: 30 }, resFuel: 15, reqFuel: 55, loaded: 56 }), d = applyRes(v(), null), n = applyRes(v(), { late: true });
    return d.reqFuel === 55 && d.resMin === 30 && n.resMin === 45 && n.reqFuel === 63 && n.loaded - n.reqFuel < 0;
  })(), 'applyRes : vol de nuit juste en carburant → insuffisant');
  // ---------- vol local (45) : pas de route, une zone de travail autour du terrain, durée, carburant, espaces, météo
  async function localPrep(f) {
    if (f.inconnu) throw new Error(f.inconnu);
    await loadAip();
    const a = A.aptByIcao[f.dep], c = [+a.la, +a.lo], R = f.lrad || 15, dur = f.ldur || 60, t0 = new Date(f.time), t1 = new Date(t0.getTime() + dur * 6e4);
    const dark = [t0, t1].some((t) => (nightAt(t, c[0], c[1]) || {}).dark), RS = finalRes(f.res, dark);
    const fuelNeed = Math.round(dur * f.ff / 60) + TAXI_L, res = Math.round(RS.min / 60 * f.ff), loaded = f.fuel + f.aux, mb = massBalance(f);
    const near = (poly) => poly.some((p) => distNm(c, p) <= R) || inPoly(c, poly);
    const asp = ((ETAT.ASP && ETAT.ASP.data) || []).filter((s) => s.kind !== 'SIV' && near(s.poly) && (parseAlt(s.lower) ?? 0) < 6000).sort((x, y) => (parseAlt(x.lower) ?? 0) - (parseAlt(y.lower) ?? 0));
    const zs = ((ETAT.ZONES && ETAT.ZONES.data) || []).filter((z) => near(z.poly) && (parseAlt(z.lower) ?? 0) < 6000).map((z) => ({ z, act: /^[RD]$/.test(z.type) && !z.rtba ? zoneStatus(z, t0.getTime(), t1.getTime(), (A.NOTAM || {}).fir || []) : null }));
    const para = ((ETAT.SPECIAL || {}).act || []).filter((x) => distNm(c, [x.la, x.lo]) <= R);
    let wx = [];
    try {
      const d = await omFetch(`https://api.open-meteo.com/v1/forecast?latitude=${c[0].toFixed(3)}&longitude=${c[1].toFixed(3)}&hourly=temperature_2m,dew_point_2m,cloud_cover_low,visibility,precipitation,weather_code,wind_speed_10m,wind_direction_10m,wind_gusts_10m,wind_speed_180m,wind_direction_180m,cape&wind_speed_unit=kn&timezone=UTC&start_date=${t0.toISOString().slice(0, 10)}&end_date=${PV.wxDays([t1])[0]}`);
      for (let t = t0.getTime(); t <= t1.getTime(); t += 3600e3) { const r = PV.wxAt({ h: d.hourly }, t); if (r) wx.push([t, r]); }
    } catch (e) { console.warn('météo vol local', e); }
    const ad = vacAt(f.dep) || {}, notes = adNote(f.dep);
    const vis = (x) => `${x.lower} – ${x.upper}`;
    // mêmes garde-fous que la préparation d'un trajet : nuit, réserve légale, masse maximale
    const warns = [dark && 'Vol de nuit aéronautique (après coucher + 30 min ou avant lever − 30 min) : qualification de nuit exigée.',
      RS.raised && resRaisedTxt(RS, f.res),
      loaded < fuelNeed + res && `Carburant insuffisant : ${loaded} L à bord pour ${fuelNeed + res} L requis (vol + réserve finale ${RS.min} min).`,
      mb.mass > f.T.mtow && `Masse ${Math.round(mb.mass)} kg au-dessus de la masse maximale (${f.T.mtow} kg).`].filter(Boolean);
    return `<h4>Vol local au départ de ${esc(f.dep)} ${esc(a.name)} — ${hhmm(dur)}, zone de ${R} NM</h4>
      ${warns.map((w) => `<div class="warn">⚠️ ${esc(w)}</div>`).join('')}
      ${notes ? `<div class="okk">📝 ${esc(notes)}</div>` : ''}
      <p class="meta">⛽ Carburant : vol ${fuelNeed} L (roulage compris) + réserve finale ${res} L = <b>${fuelNeed + res} L</b> ; à bord ${loaded} L, marge <b style="color:${loaded - fuelNeed - res < 0 ? '#ff6b6b' : 'inherit'}">${loaded - fuelNeed - res} L</b>, autonomie ${hhmm(Math.floor((loaded - TAXI_L) / f.ff * 60))}.
        ⚖️ Masse ${Math.round(mb.mass)} / ${f.T.mtow} kg${mb.cg != null ? `, centrage ${mb.cg.toFixed(3)} m ${mb.status(mb.cg, mb.mass) === 'ok' ? '✅' : mb.status(mb.cg, mb.mass) === 'unknown' ? '⚠️ enveloppe inconnue, non vérifié' : '❌ hors limites'}` : ', ⚠️ centrage non calculé'}.</p>
      ${wx.length ? `<p class="meta">🌤️ Météo heure par heure : ${wx.map(([t, r]) => `<span style="color:${PV.WXCOL[r.lv]}">●</span> ${PV.hLoc(t)} ${r.why.length ? esc(r.why.join(', ')) : 'VFR favorable'} (vent ${r3(r.wd)}/${Math.round(r.ws)}${r.gust > r.ws + 5 ? 'G' + Math.round(r.gust) : ''})`).join(' · ')}</p>` : ''}
      <p class="meta">📻 Fréquences du terrain : ${esc((ad.freqs || []).join(' · ') || 'A/A 123.500')} · tour de piste ${esc((ad.tdp || [])[0] || 'voir VAC')}.</p>
      <table class="legs"><tr><th>Espaces et zones à moins de ${R} NM (sous 6000 ft)</th><th>Limites</th><th>Fréquence / état</th></tr>
      ${asp.map((s) => `<tr><td style="text-align:left">${esc(s.name)} (${esc(s.cls || s.kind)})</td><td>${esc(vis(s))}</td><td>${esc(s.freq || '')}</td></tr>`).join('')}
      ${zs.map((x) => `<tr${x.z.type === 'P' || (x.act && x.act.st === 'active') ? ' style="color:#ff6b6b"' : ''}><td style="text-align:left">${esc(x.z.id)} ${esc(x.z.name)}</td><td>${esc(vis(x.z))}</td><td>${x.z.type === 'P' ? 'interdite' : x.act ? esc(x.act.st + ' : ' + x.act.why) : x.z.rtba ? 'AZBA : voir créneaux' : ''}</td></tr>`).join('')}
      ${para.map((x) => `<tr><td style="text-align:left">${esc(x.kind)} ${esc(x.name)}</td><td>jusqu'à ${esc(x.upper)}</td><td>${esc(x.hours || 'voir NOTAM')}</td></tr>`).join('')}</table>
      <p class="meta">Zone de travail : choisir un secteur hors espaces contrôlés et zones actives, au-dessus de 1000 ft sol (500 ft en campagne), en gardant le terrain à portée de plané. NOTAM et AZBA du jour : SOFIA.</p>`;
  }
  // ---------- fiche de genou A5 (49) : l'essentiel sur une page, avec cases pour les heures réelles
  async function kneeboard(b) {
    await needLibs();
    const { jsPDF } = window.jspdf, doc = new jsPDF({ unit: 'mm', format: 'a5', orientation: 'portrait' }), W = 148, M = 6;
    const ap = arrivalPlan(b), F = freqTimeline(b);
    doc.setFont('helvetica', 'bold'); doc.setFontSize(11);
    doc.text(latin(`${b.ids[0]} -> ${b.ids[b.ids.length - 1]}  ${b.f.ac.reg}  ${b.depT.toISOString().slice(0, 10)}`), M, 9);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(7.5);
    doc.text(latin(`Départ ${utc(b.depT)} · arrivée ${utc(b.eta)} · ${b.totDist.toFixed(0)} NM · ${hhmm(b.totMin)} · carburant à bord ${b.loaded} L (requis ${b.reqFuel} L) · réserve ${b.resFuel} L`), M, 13.5);
    doc.text('QNH : ______   ATIS : ______   Décollage réel : ______   Carbu départ : ______', M, 18);
    let fuel = b.loaded;
    const rows = b.legs.map((lg) => { fuel -= lg.fuel; return [`${lg.from} > ${lg.to}`, r3(lg.hm), String(lg.ft || b.f.ft), lg.safe ? String(lg.safe.alt) : '', lg.dist.toFixed(0), `${lg.min}'`, utc(lg.eto).replace('Z', ''), '', `${Math.round(fuel)}`]; });
    doc.autoTable({ startY: 21, margin: { left: M, right: M }, head: [['Branche', 'Cm', 'Alt', 'Sécu', 'NM', 'Tps', 'HE', 'HR', 'Carbu']], body: rows.map((r) => r.map(latin)),
      styles: { fontSize: 8, cellPadding: 1.1, lineWidth: .2, lineColor: 120 }, headStyles: { fillColor: [0, 90, 140] }, columnStyles: { 0: { cellWidth: 38 }, 7: { cellWidth: 14 } }, theme: 'grid' });
    let y = doc.lastAutoTable.finalY + 4;
    doc.setFont('helvetica', 'bold'); doc.text('Fréquences', M, y); doc.setFont('helvetica', 'normal'); y += 3.5;
    F.forEach((x) => { const t = doc.splitTextToSize(latin(`${utc(x.at)} ${x.nm.toFixed(0)} NM  ${x.where} : ${x.freq}`), W - 2 * M); doc.text(t, M, y); y += 3.2 * t.length; });
    y += 2; doc.setFont('helvetica', 'bold'); doc.text(latin(`Arrivée ${b.f.arr}`), M, y); doc.setFont('helvetica', 'normal'); y += 3.5;
    const arrTxt = doc.splitTextToSize(latin(`Descente vers ${ap.todAlong.toFixed(0)} NM (${utc(ap.tod.at)}) à ${ap.vs} ft/min · ${ap.entry ? 'entrée ' + ap.entry + ' · ' : ''}TDP ${ap.tdpTxt || ap.tdpFt + ' ft'} · ${ap.side} · piste probable ${ap.rw ? ap.rw.best.qfu : '?'} · dégagement ${b.f.alt || '-'}`), W - 2 * M);
    doc.text(arrTxt, M, y); y += 3.2 * arrTxt.length + 2;
    const lm = PV.landmarksOf(b).filter((x) => x.list.length);
    if (lm.length && y < 185) { doc.setFont('helvetica', 'bold'); doc.text('Repères', M, y); doc.setFont('helvetica', 'normal'); y += 3.5;
      lm.forEach((x) => { const t = doc.splitTextToSize(latin(`${x.lg.from}>${x.lg.to} : ${x.list.slice(0, 5).map((c) => `${c.min}' ${c.n}`).join(', ')}`), W - 2 * M); if (y < 195) { doc.text(t, M, y); y += 3.2 * t.length; } }); }
    doc.setFontSize(6.5); doc.setTextColor(100); doc.text(latin('Aide à la préparation : vérifier sur la carte, les VAC et SOFIA.'), M, 205); doc.setTextColor(0);
    const blob = doc.output('blob'), name = `fiche_genou_${b.ids[0]}-${b.ids[b.ids.length - 1]}_${b.depT.toISOString().slice(0, 10)}.pdf`;
    if (window.AWW_saveBriefing) await window.AWW_saveBriefing(name, blob); else PV.download(blob, name);
  }
  // ---------- verdict global (39) : rouge = au moins une alerte bloquante, orange = points à surveiller, vert sinon
  function verdict(b) {
    const al = alertsOf(b), stop = al.filter((x) => /^⛔/.test(x)), why = [], warn = [];
    const imp = b.optAlt ? b.optAlt.plan.filter((c) => c.hard.length) : [];
    if (imp.length) why.push(`${imp.length} branche${imp.length > 1 ? 's' : ''} sans altitude possible (${imp[0].lg.from}→${imp[0].lg.to} : ${imp[0].hard[0].why})`);
    const F = fuelLines(b); if (F.margin < 0) why.push(`carburant insuffisant (${F.margin} L)`);
    perfWorst(b).filter((x) => !x.ok && !x.court).forEach((x) => warn.push(`${x.t.id} : piste juste au plus défavorable (${x.need} m pour ${dispoTxt(x.t, x.k)})`));
    PV.crossWinds(b).filter((x) => (x.max && x.worst >= x.max * .8) || (x.pmax != null && x.worst > x.pmax)).forEach((x) => warn.push(`vent traversier jusqu'à ${Math.round(x.worst)} kt à ${x.t.id}`));
    const wx = (b.wxRoute && b.wxRoute.worst) || 0; if (wx === 2) why.push('météo défavorable sur la route'); else if (wx === 1) warn.push('météo marginale sur la route');
    if (b.mb.mass > b.f.T.mtow) why.push(`masse ${Math.round(b.mb.mass)} kg > ${b.f.T.mtow} kg`);
    const cg = cgVerdict(b.mb.status(b.mb.cg, b.mb.mass), b.mb.ldgCg != null ? b.mb.status(b.mb.ldgCg, b.landMass) : 'ok');
    if (cg === 'out') why.push('centrage hors limites'); else if (cg === 'unknown') warn.push('centrage non vérifié');
    // la météo et les données manquantes toujours ; le reste seulement si rien d'autre n'explique l'orange
    const sur = al.filter((x) => rang(x) && !/^⛔/.test(x)); warn.push(...sur.filter((x) => /^(TAF|METAR|NOTAM|SUP AIP|SIGMET|Météo de route non)/.test(x))); if (!stop.length && !why.length && !warn.length) warn.push(...sur);
    const reasons = [...stop.map((x) => x.replace(/^⛔\s*/, '')), ...why, ...warn];
    const lv = stop.length || why.length ? 2 : warn.length ? 1 : 0;
    return { lv, reasons: reasons.slice(0, 3), all: reasons, stop: stop.length, red: stop.length + why.length, n: reasons.length };   // PDF : les `red` premières de all rendent le verdict rouge
  }
  // centrage pour le verdict : hors limites (décollage ou atterrissage) → déconseillé, non vérifié → prudence
  function cgVerdict(dep, ldg) { return dep === 'out' || ldg === 'out' ? 'out' : dep === 'unknown' ? 'unknown' : 'ok'; }
  console.assert(cgVerdict('out', 'ok') === 'out' && cgVerdict('ok', 'out') === 'out' && cgVerdict('unknown', 'ok') === 'unknown' && cgVerdict('ok', 'ok') === 'ok', 'cgVerdict');
  // zone dans la marge de 500 ft du calcul : dire « survolée » ou « passée dessous », pas « traversée » (le niveau d'alerte ne change pas, #108)
  const pZoneUnknown = (z) => `⛔ Zone interdite ${z.id} ${z.name} (${z.lower} – ${z.upper}) : relief indisponible, impossible de vérifier si le vol passe au-dessus — relancer la préparation.`;
  console.assert(pZoneUnknown({ id: 'P 204', name: 'L PAU', lower: 'SFC', upper: '500ft ASFC' }) === '⛔ Zone interdite P 204 L PAU (SFC – 500ft ASFC) : relief indisponible, impossible de vérifier si le vol passe au-dessus — relancer la préparation.', 'pZoneUnknown');
  function zoneCross(ft, gap, lower, upper) {
    if (gap > 0) return `survolée à ${ft} ft, ${gap} ft seulement au-dessus de sa limite (${upper})`;
    if (gap < 0) return `passée dessous à ${ft} ft, ${-gap} ft seulement sous sa base (${lower})`;
    return `traversée à ${ft} ft`;
  }
  console.assert(zoneCross(1500, 0, 'SFC', '2000ft AMSL') === 'traversée à 1500 ft'
    && zoneCross(2500, 500, 'SFC', '2000ft AMSL') === 'survolée à 2500 ft, 500 ft seulement au-dessus de sa limite (2000ft AMSL)'
    && zoneCross(2500, -300, '2800ft AMSL', 'FL65') === 'passée dessous à 2500 ft, 300 ft seulement sous sa base (2800ft AMSL)'
    && zoneCross(3000, 200, 'SFC', '1500ft ASFC') === 'survolée à 3000 ft, 200 ft seulement au-dessus de sa limite (1500ft ASFC)', 'zoneCross : dedans, au-dessus, dessous, ASFC');
  // phrase de tête du briefing : avis, deux raisons principales, durée
  function oneLine(lv, reasons, min, nAll, tot = min) {
    const head = ['Vol faisable', 'Vol possible avec prudence', 'Vol déconseillé en l\'état'][lv];
    const r = reasons.slice(0, 2).map((x) => x.replace(/\s+—.*$/, '').replace(/\s*\((?:[^()]|\([^()]*\))*\)/g, '').replace(/[.\s]+$/, ''));   // phrase courte : détails dans les onglets
    const more = nAll > 2 ? ` (${nAll - 2} autre${nAll > 3 ? 's' : ''} point${nAll > 3 ? 's' : ''} dans les onglets)` : '';
    return `${head}${r.length ? ' : ' + r.join(' et ') + more : ', aucune alerte importante'}. ${hhmm(Math.round(min))} de vol${tot - min >= 1 ? ` (${hhmm(Math.round(tot))} en tout avec l'escale)` : ''}.`;
  }
  console.assert(oneLine(1, ['vent traversier 14 kt à LFBZ', 'météo marginale sur la route'], 65, 4) === 'Vol possible avec prudence : vent traversier 14 kt à LFBZ et météo marginale sur la route (2 autres points dans les onglets). 1h05 de vol.'
    && oneLine(2, ['Zone R 40 A DAX (SFC – 2000ft AMSL) active pendant le vol (NOTAM R354/26) et traversée à 2500 ft — contourner.'], 38, 1) === 'Vol déconseillé en l\'état : Zone R 40 A DAX active pendant le vol et traversée à 2500 ft. 0h38 de vol.'
    && oneLine(2, ['2 branches sans altitude possible (LFBP→BP-W : nuages (base ~1400 ft))', 'météo défavorable sur la route'], 30, 2).startsWith('Vol déconseillé en l\'état : 2 branches sans altitude possible et météo défavorable sur la route.')
    && oneLine(0, [], 40, 0) === 'Vol faisable, aucune alerte importante. 0h40 de vol.' && oneLine(0, [], 62, 0, 107) === 'Vol faisable, aucune alerte importante. 1h02 de vol (1h47 en tout avec l\'escale).' && oneLine(2, ['carburant insuffisant (-3 L)'], 60, 1).startsWith('Vol déconseillé en l\'état : carburant insuffisant.'), 'oneLine');
  function verdictHtml(trip) {
    const V = trip.map(verdict), lv = Math.max(...V.map((v) => v.lv)), r = V.flatMap((v, i) => v.reasons.map((x) => (trip.length > 1 ? `étape ${i + 1} : ` : '') + x)).slice(0, 3);
    const lbl = ['On peut partir', 'À surveiller', 'Ne pas partir en l\'état'][lv], col = ['#34c759', '#ff9500', '#ff3b30'][lv];
    const b0 = trip[0], bN = trip[trip.length - 1], e = b0.ens && !b0.ens.err ? b0.ens.both : null;
    const C = 2 * Math.PI * 34, pc = e != null ? e : [100, 66, 33][lv];
    const ring = `<svg class="vring" viewBox="0 0 80 80" aria-hidden="true"><circle cx="40" cy="40" r="34" class="vr-bg"/><circle cx="40" cy="40" r="34" stroke="${col}" class="vr-fg" stroke-dasharray="${(C * pc / 100).toFixed(1)} ${C.toFixed(1)}"/>
      <text x="40" y="${e != null ? 44 : 49}" text-anchor="middle" class="vr-t">${e != null ? e + '%' : ['✓', '!', '✕'][lv]}</text>${e != null ? '<text x="40" y="57" text-anchor="middle" class="vr-s">VFR</text>' : ''}</svg>`;
    const dist = trip.reduce((x, b) => x + b.totDist, 0), nt = bN.night;
    const fl = trip.reduce((x, b) => x + (b.eta - b.depT) / 6e4, 0), tot = (bN.eta - b0.depT) / 6e4, lt = (d) => d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });   // vol seul, puis total avec les escales
    const facts = [['Départ (locale · Z)', `${lt(b0.depT)} · ${utc(b0.depT)}`], ['Arrivée (locale · Z)', `${lt(bN.eta)} · ${utc(bN.eta)}`], ['Trajet', `${dist.toFixed(0)} NM · ${hhmm(Math.round(fl))} de vol`], ...(tot - fl >= 1 ? [['En tout, escales comprises', hhmm(Math.round(tot))]] : []), ...(nt ? [['Nuit aéro', utc(nt.night)]] : [])];
    const nAll = V.reduce((x, v) => x + v.n, 0);
    return `<div class="verdict v${lv}">${ring}<div class="vd-txt"><b style="color:${col}">${lbl}</b>
        <p class="vd-line">${esc(oneLine(lv, r, fl, nAll, tot))}</p>
        <div class="vd-facts">${facts.map(([k, v]) => `<span><small>${k}</small>${esc(v)}</span>`).join('')}</div></div></div>
      <p class="meta"><button type="button" class="btn" data-brief-go>Voir la synthèse du briefing ↓</button></p>
      <p class="meta">Synthèse automatique des alertes${e != null ? ` · anneau : probabilité VFR (${b0.ens.n} scénarios ECMWF)` : ''} : la décision reste celle du pilote (TEMSI, TAF, NOTAM du jour).</p>`;
  }
  // ---------- scénario « et si » (41) : départ décalé, passager en plus, vent plus fort ; recalcul local sans réseau
  function whatIf(b, { delay = 0, kg = 0, wind = 0 }) {
    let min = 0;
    b.legs.forEach((lg) => { const w = lg.wind ? { dir: lg.wind.dir, spd: lg.wind.spd + wind } : wind ? { dir: (lg.tc + 180) % 360, spd: wind } : null; min += legMinutes(lg.dist, lg.tc, w, b.f.tas); });
    min += b.climb ? b.climb.min : 0;
    const fuel = Math.round(min * b.f.ff / 60) + (b.climb ? b.climb.fuel : 0), req = b.reqFuel - b.totFuel + fuel, eta = new Date(b.depT.getTime() + (delay + min) * 6e4);
    const mass = b.mb.mass + kg, arm = b.f.T.arms.pax, cg = b.mb.cg != null && arm != null ? (b.mb.mom + kg * arm) / mass : null;
    const night = b.night ? b.night.night : null, tod = b.f.T.takeoff && b.f.T.takeoff.table ? perfDist(b.f.T.takeoff.table, { elev: b.depInfo.elev, temp: b.depInfo.temp, grass: b.depInfo.grass, head: 0, mass }) * A.facteurPente(b.depInfo.pente, 'tod') : null;
    const cw = PV.crossWinds(b).find((x) => x.t.role === 'ARRIVÉE'), ws = cw ? Math.hypot(cw.head || 0, cw.cross || 0) : 0;
    return { min: Math.round(min), fuel, margin: b.loaded - req, eta, night, dark: night && eta > night, mass, over: mass > b.f.T.mtow, cg, cgState: b.mb.status(cg, mass), cgOk: b.mb.status(cg, mass) === 'ok', tod: tod && Math.round(tod / 10) * 10, len: dispo(b.depInfo, 'tod'), cross: cw ? Math.round(ws ? cw.crossG * (ws + wind) / ws : cw.crossG) : null, max: cw ? cw.max : null };
  }
  function whatIfHtml(b, sfx) {
    if (b.stage > 1) return '';
    return `<details><summary><b>Marges rapides</b> (départ retardé, masse en plus, vent plus fort)</summary>
      <div class="row" style="gap:8px;flex-wrap:wrap"><label>Départ retardé de <select data-wi="delay"><option>0</option><option>30</option><option>60</option><option>90</option><option>120</option></select> min</label>
      <label>Masse en plus <select data-wi="kg"><option>0</option><option>20</option><option>75</option><option>150</option></select> kg</label>
      <label>Vent plus fort de <select data-wi="wind"><option>0</option><option>5</option><option>10</option><option>15</option><option>20</option></select> kt</label></div>
      <div id="pf-wi${sfx}" class="meta"></div></details>`;
  }
  function bindWhatIf(b, sfx) {
    const box = $('#pf-wi' + sfx); if (!box) return;
    const sels = box.parentElement.querySelectorAll('[data-wi]');
    const upd = () => { const o = {}; sels.forEach((x) => { o[x.dataset.wi] = +x.value; }); const r = whatIf(b, o);
      const c = (ok, warn) => `style="color:${ok ? 'inherit' : warn ? '#ff9f0a' : '#ff6b6b'};font-weight:${ok ? 'normal' : 'bold'}"`;
      box.innerHTML = `Temps ${hhmm(r.min)} · carburant d'étape ${r.fuel} L · <span ${c(r.margin >= 0)}>marge ${r.margin} L</span><br>
        <span ${c(!r.dark)}>arrivée ${utc(r.eta)}${r.night ? ` (nuit aéro ${utc(r.night)})` : ''}${r.dark ? ' : DE NUIT' : ''}</span> ·
        <span ${c(!r.over && r.cgOk, !r.over && r.cgState === 'unknown')}>masse ${Math.round(r.mass)} / ${b.f.T.mtow} kg${r.cgState === 'unknown' ? ', centrage non calculé' : `, centrage ${r.cg.toFixed(3)} m${r.cgOk ? '' : ' HORS LIMITES'}`}</span>
        ${r.tod ? ` · <span ${c(!r.len || r.tod * 1.33 <= r.len)}>décollage ${r.tod} m (${Math.round(r.tod * 1.33)} m avec marge, piste ${r.len || '?'} m)</span>` : ''}
        ${r.cross != null ? ` · <span ${c(!r.max || r.cross <= r.max, true)}>travers à l'arrivée ${r.cross} kt${r.max ? ` (démontré ${r.max} kt, pas une limite)` : ''}</span>` : ''}`; };
    sels.forEach((x) => x.addEventListener('change', upd)); upd();
  }
  // ---------- points de demi-tour météo (42) : base minimale = alti sécu de la branche + 500 ft ; décision 5 NM avant, repli = dernier terrain passé
  function turnBacks(b) {
    const out = []; let acc = 0;
    const dv = PV.diversions(b);
    b.legs.forEach((lg, i) => {
      const need = (lg.safe ? lg.safe.alt : 1500) + 500, pts = ((b.wxRoute && b.wxRoute.pts) || []).filter((p) => p.leg === i);
      const bad = pts.find((p) => p.low >= 50 && p.baseAmsl != null && p.baseAmsl < need);
      if (bad) {
        const at = Math.max(acc, bad.along - 5), back = dv.slice(0, i + 1).flatMap((x, k) => x.list.map((t) => ({ ...t, abs: dv.slice(0, k).reduce((s, y) => s + y.lg.dist, 0) + t.along }))).filter((t) => t.abs <= at).pop();
        out.push({ lg, need, at, bad, back: back ? back.a : A.aptByIcao[b.f.dep] });
      }
      acc += lg.dist;
    });
    return out;
  }


  // ---------- briefing en onglets (un panneau visible à la fois ; tout reste dans la page pour l'impression et les boutons)
  // icônes fines (traits, couleur du texte) à la place des émojis
  const ico = (d) => `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
  const ICONS = {
    list: 'M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01', cloud: 'M7 18a4.5 4.5 0 0 1-.6-8.96A6 6 0 0 1 17.8 8.2 4.9 4.9 0 0 1 17 18Z',
    route: 'M5 19a2 2 0 1 0 0-.01M19 5a2 2 0 1 0 0-.01M6.5 17.5 11 13M13 11l4.5-4.5M11 13c1-1 1-1 2-2', runway: 'M10 3 7 21M14 3l3 18M12 5v2M12 10v2M12 15v2M12 20v1',
    radio: 'M12 13v8M9 21h6M8.5 9.5a5 5 0 0 1 7 0M5.6 6.6a9 9 0 0 1 12.8 0M12 13a1.5 1.5 0 1 0 0-.01', shield: 'M12 3 19 6v6c0 4.4-2.9 7.6-7 9-4.1-1.4-7-4.6-7-9V6Z M9 12l2 2 4-4',
  };
  const TAB_ICON = { res: ico(ICONS.list), wx: ico(ICONS.cloud), route: ico(ICONS.route), ad: ico(ICONS.runway), radio: ico(ICONS.radio), sec: ico(ICONS.shield) };
  const TABS = [['res', 'Résumé'], ['wx', 'Météo'], ['route', 'Route'], ['ad', 'Terrains'], ['radio', 'Radio'], ['sec', 'Sécurité']];
  function tabsHtml(parts, badge = {}) {
    const ks = TABS.filter(([k]) => (parts[k] || '').trim());
    return `<div class="tabwrap"><div class="tabs" role="tablist">${ks.map(([k, l], i) => `<button type="button" role="tab" aria-selected="${!i}" tabindex="${i ? -1 : 0}" class="tab${i ? '' : ' on'}" data-tab="${k}">${TAB_ICON[k] || ''}${l}${badge[k] ? ` <i class="tbadge">${badge[k]}</i>` : ''}</button>`).join('')}</div>
      ${ks.map(([k], i) => `<div class="tabp${i ? '' : ' on'}" data-tabp="${k}" role="tabpanel">${parts[k]}</div>`).join('')}</div>`;
  }
  document.addEventListener('keydown', (e) => {   // flèches gauche / droite entre les onglets (comme un sélecteur iOS au clavier)
    const t = e.target.closest && e.target.closest('.tabs .tab'); if (!t || !/^Arrow(Left|Right)$/.test(e.key)) return;
    const all = [...t.parentElement.querySelectorAll('.tab')], n = all[(all.indexOf(t) + (e.key === 'ArrowRight' ? 1 : all.length - 1)) % all.length];
    e.preventDefault(); n.focus(); n.click();
  });
  document.addEventListener('click', (e) => { if (e.target.closest('[data-brief-go]')) { const t = document.querySelector('.brief5'); if (t) t.scrollIntoView({ block: 'start', behavior: 'smooth' }); } });   // le verdict mène à la synthèse du briefing
  document.addEventListener('click', (e) => {   // étapes du formulaire
    const t = e.target.closest('[data-step], [data-goto-step]'); if (!t) return;
    const n = t.dataset.step || t.dataset.gotoStep;
    document.querySelectorAll('.steps .step').forEach((x) => x.classList.toggle('on', x.dataset.step === n));
    document.querySelectorAll('.pf-step').forEach((x) => x.classList.toggle('on', x.dataset.stepp === n));
  });
  document.addEventListener('click', (e) => {
    const t = e.target.closest('.tabs .tab'); if (!t) return;
    const w = t.closest('.tabwrap');
    w.querySelectorAll(':scope > .tabs .tab').forEach((x) => { x.classList.toggle('on', x === t); x.setAttribute('aria-selected', x === t); x.tabIndex = x === t ? 0 : -1; });
    w.querySelectorAll(':scope > .tabp').forEach((x) => x.classList.toggle('on', x.dataset.tabp === t.dataset.tab));
  });
  // ---------- âge des données du briefing (au moment où on le lit) : en orange au-delà d'une limite raisonnable
  const agoTxt = (ms) => { const m = Math.max(0, Math.round(ms / 6e4)); return m < 60 ? `${m} min` : m < 48 * 60 ? `${Math.floor(m / 60)} h${m % 60 ? pad(m % 60) : ''}` : `${Math.round(m / 1440)} j`; };
  console.assert(agoTxt(5 * 6e4) === '5 min' && agoTxt(125 * 6e4) === '2 h05' && agoTxt(180 * 6e4) === '3 h' && agoTxt(3 * 864e5) === '3 j', 'agoTxt');
  function dataAge(d, src, now = Date.now()) {   // src : null = Open-Meteo, sinon texte du secours utilisé
    if (!d) return [];
    const it = (t, label, limMin) => (t ? { txt: `${label} il y a ${agoTxt(now - t)}`, old: now - t > limMin * 6e4 } : { txt: `${label} : absent`, old: true });
    return [it(d.metar, `METAR ${d.metarId}`, 90), it(d.taf, `TAF ${d.tafId} émis`, 9 * 60), it(d.notam, 'NOTAM collectés', 120), it(d.sup, 'SUP AIP', 48 * 60),
      { ...it(d.calc, `vent et météo de route (${d.copy ? 'copie gardée sur l\'appareil, Open-Meteo injoignable' : src || 'Open-Meteo'}) obtenus`, 180), fallback: !!src || !!d.copy }];
  }
  console.assert((() => { const now = Date.parse('2026-11-27T12:00:00Z'), r = dataAge({ metar: now - 20 * 6e4, metarId: 'LFBP', taf: now - 10 * 36e5, tafId: 'LFBZ', notam: 0, sup: now - 36e5, calc: now - 6e4 }, null, now);
    const c = dataAge({ calc: now - 4 * 36e5, copy: true }, null, now)[4];
    return r[0].txt === 'METAR LFBP il y a 20 min' && !r[0].old && r[1].old && r[2].old && /absent/.test(r[2].txt) && !r[3].old && !r[4].old
      && /copie gardée/.test(c.txt) && /il y a 4 h/.test(c.txt) && c.fallback && c.old; })(), 'dataAge');
  const dataAgeHtml = (b) => { const r = dataAge(b.dataAt, b.wxFallback ? 'secours : prévision des terrains publiée' : b.wxMetno ? `service de secours${b.windErr ? ', vent en altitude indisponible' : ''}` : b.windErr ? 'vent en altitude indisponible' : null); return r.length ? `<p class="meta data-age">Données : ${r.map((x) => `<span${x.old || x.fallback ? ' class="old"' : ''}>${esc(x.txt)}</span>`).join(' · ')} · sources : <a href="https://open-meteo.com/" target="_blank" rel="noopener">Open-Meteo.com</a>${b.wxMetno ? ', <a href="https://api.met.no/" target="_blank" rel="noopener">MET Norway</a>' : ''} (CC BY 4.0), METAR / TAF, NOTAM et SUP AIP du SIA</p>` : ''; };
  // synthèse : les zones de parachutage / voltige proches de la route en une seule ligne (le détail reste dans l'onglet Sécurité)
  function groupZones(al) {
    const z = al.filter((x) => /^Zone de [a-zé]+ \d+ /.test(x)); if (z.length < 2) return al;
    const kinds = [...new Set(z.map((x) => /^Zone de ([a-zé]+)/.exec(x)[1]))], nums = z.map((x) => /^Zone de [a-zé]+ (\d+)/.exec(x)[1]), ppr = [...new Set(z.flatMap((x) => x.match(/PPR [A-Z]+(?: [A-Z]+)? APP/g) || []))];
    return [...al.filter((x) => !z.includes(x)), `${z.length} zones de ${kinds.join(' / ')} à moins de 3 NM de la route (n° ${nums.join(', ')})${ppr.length ? ` : ${ppr.join(', ')}` : ''} : détail dans l'onglet Sécurité`];
  }
  console.assert((() => { const a = ['⛔ Zone R1', 'Zone de parachutage 307 WRIGHT à 1.0 NM de la route (jusqu\'à FL 195, H24.) — PPR PYRENEES APP. Actual activity', 'Zone de parachutage 329 BAYONNE à 2.1 NM de la route — PPR BIARRITZ APP.'], g = groupZones(a);
    return g.length === 2 && g[0] === '⛔ Zone R1' && g[1] === '2 zones de parachutage à moins de 3 NM de la route (n° 307, 329) : PPR PYRENEES APP, PPR BIARRITZ APP : détail dans l\'onglet Sécurité' && groupZones(a.slice(0, 2)).length === 2; })(), 'groupZones');
  // ---------- Briefing en 5 rubriques et « Sources et validités » : rien de nouveau n'est calculé, on range ce que la préparation a déjà
  // secteurs dégradés de la route : points consécutifs « marginal » ou « défavorable » regroupés, une raison par type (la pire)
  function degradedSectors(pts) {
    const out = []; let cur = null;
    for (const p of pts || []) {
      if (!(p.level >= 1)) { cur = null; continue; }
      if (!cur) out.push(cur = { from: p.along, to: p.along, t0: p.at, t1: p.at, level: p.level, why: new Map() });
      cur.to = p.along; cur.t1 = p.at; cur.level = Math.max(cur.level, p.level);
      for (const w of p.why || []) {   // la pire valeur : la plus basse pour visibilité, plafond, nuages, base ; la plus forte pour pluie, rafales
        const k = w.replace(/[\s~]*\d.*$/, ''), o = cur.why.get(k), n = parseFloat((/\d+(\.\d+)?/.exec(w) || [])[0]), low = /^(visi|plafond|nuages|base)/.test(k);
        if (!o || p.level > o.l || (p.level === o.l && Number.isFinite(n) && Number.isFinite(o.n) && (low ? n < o.n : n > o.n))) cur.why.set(k, { t: w, l: p.level, n });
      }
    }
    return out.map((x) => ({ ...x, why: [...x.why.values()].map((w) => w.t) }));
  }
  const sectorTxt = (x) => `${PV.WXTXT[x.level]} ${Math.round(x.from) === Math.round(x.to) ? `vers ${Math.round(x.from)} NM` : `de ${Math.round(x.from)} à ${Math.round(x.to)} NM`} (${utc(x.t0)}${+x.t1 !== +x.t0 ? `–${utc(x.t1)}` : ''}) : ${x.why.join(', ')}`;
  console.assert((() => { const t = (m) => new Date(Date.UTC(2026, 11, 21, 14, m)), P = (al, l, why, m) => ({ along: al, level: l, why, at: t(m) });
    const s = degradedSectors([P(10, 0, [], 0), P(40, 1, ['nuages bas ~1500 ft sol'], 10), P(50, 2, ['plafond ~800 ft sol', 'visi 4.2 km'], 15), P(65, 1, ['nuages bas ~1200 ft sol'], 20), P(80, 0, [], 25), P(90, 1, ['rafales 27 kt'], 30)]);
    return s.length === 2 && s[0].from === 40 && s[0].to === 65 && s[0].level === 2 && s[0].why.join() === 'nuages bas ~1200 ft sol,plafond ~800 ft sol,visi 4.2 km'
      && /^VFR défavorable de 40 à 65 NM \(14:10Z–14:20Z\) : /.test(sectorTxt(s[0])) && /^VFR marginal vers 90 NM/.test(sectorTxt(s[1])) && !degradedSectors(null).length; })(), 'degradedSectors');
  // sources et validités : METAR / TAF des terrains, NOTAM, SUP AIP, météo de route, cycle AIRAC des données SIA comparé à celui de la date du vol
  function sourcesOf(b, now = Date.now()) {
    const cyc = A.airac(+b.depT), rows = [], fmt = (t) => (t ? new Date(t).toISOString().slice(0, 16).replace('T', ' ') + 'Z' : 'absent');
    const row = (src, emis, valid, orig, ok, why) => rows.push({ src, emis, valid, orig, ok, why: ok ? 'bon' : why });
    const COL = 'MET Norway ou NOAA AWC (collecte du site)';
    for (const t of [b.depInfo, b.arrInfo, b.altInfo].filter(Boolean)) {
      const m = A.metars[t.id], ta = A.tafs[t.id], mt = m && m.obsTime ? m.obsTime * 1000 : 0;
      row(`METAR ${t.id}`, fmt(mt), 'observation', COL, !!mt && now - mt <= 90 * 6e4, mt ? 'plus de 90 min : à vérifier' : 'pas de METAR pour ce terrain');
      const v0 = ta && ta.validTimeFrom * 1000, v1 = ta && ta.validTimeTo * 1000;
      row(`TAF ${t.id}`, fmt(ta && Date.parse(ta.issueTime || '')), ta ? `${fmt(v0)} → ${fmt(v1)}` : '–', COL, !!ta && +t.when >= v0 && +t.when <= v1, ta ? `ne couvre pas ${t.role.toLowerCase()} ${utc(t.when)}` : 'pas de TAF pour ce terrain');
    }
    const nt = Date.parse((A.NOTAM || {}).generated || '') || 0, sp = Date.parse(A.SUPGEN || '') || 0, d = b.dataAt || {};
    row('NOTAM', fmt(nt), 'propres à chaque NOTAM', 'SIA (collecte du site)', !!nt && now - nt <= 2 * 36e5, nt ? 'collecte de plus de 2 h : à vérifier' : 'non chargés');
    row('SUP AIP', fmt(sp), 'propres à chaque SUP', 'SIA (collecte du site)', !!sp && now - sp <= 48 * 36e5, sp ? 'collecte de plus de 48 h : à vérifier' : 'non chargés');
    row('Vent et météo de route', fmt(d.calc), 'prévision', b.wxFallback ? 'secours : prévision des terrains publiée' : b.wxMetno ? 'MET Norway (secours)' : 'Open-Meteo (modèles de prévision)',
      !!d.calc && !d.copy && !b.wxFallback && !b.wxMetno && !b.windErr && now - d.calc <= 3 * 36e5,
      !d.calc ? 'non calculée' : d.copy ? 'copie gardée sur l\'appareil (Open-Meteo injoignable)' : b.wxFallback || b.wxMetno ? `source de secours${b.windErr ? ', vent en altitude indisponible' : ''}` : b.windErr ? 'vent en altitude indisponible' : 'obtenue il y a plus de 3 h');
    for (const [n, x] of [['Zones P / R / D', ETAT.ZONES], ['Espaces aériens', ETAT.ASP], ['VAC', ETAT.VAC], ['Zones particulières', ETAT.SPECIAL]]) {
      if (!x || x.failed) { row(n, '–', '–', 'SIA eAIP (collecte du site)', false, 'non chargé'); continue; }
      if (!x.cycle) { row(n, '–', '–', 'SIA eAIP (collecte du site)', false, 'cycle AIRAC inconnu : à vérifier sur le SIA'); continue; }
      row(n, `cycle du ${x.cycle}`, `${x.cycle} → ${A.airac(Date.parse(x.cycle)).fin}`, 'SIA eAIP (collecte du site)', x.cycle === cyc.debut,
        x.cycle < cyc.debut ? `le vol est dans le cycle du ${cyc.debut} : à vérifier sur le SIA` : `cycle différent de celui du vol (${cyc.debut}) : à vérifier`);
    }
    return { cyc, rows };
  }
  console.assert((() => { const s = sourcesOf({ depT: new Date(Date.parse('2026-12-24T10:00:00Z')), depInfo: { id: 'ZZZZ', role: 'DÉPART', when: new Date(Date.parse('2026-12-24T10:00:00Z')) }, dataAt: { calc: Date.now(), copy: true } });
    return s.cyc.debut === '2026-12-24' && s.rows[0].src === 'METAR ZZZZ' && !s.rows[0].ok && /pas de TAF/.test(s.rows[1].why) && /copie gardée/.test(s.rows.find((r) => r.src === 'Vent et météo de route').why); })(), 'sourcesOf');
  // 5 rubriques : dégradations, vigilance, incertitudes, à vérifier, favorable
  function briefSynth(b, al, src, now = Date.now()) {
    const r = { deg: [], vig: [], inc: [], chk: [], fav: [] };
    for (const x of al) {
      if (/^(Météo en route|NOTAM|SUP AIP) :|^Météo de route non|^TAF \w+ : ne couvre pas/.test(x)) continue;   // remplacé par les secteurs dégradés et par les sources, plus bas
      (/^(⛔|TAF |Minima VFR|SIGMET)/.test(x) ? r.deg : /^(Prévision incertaine|Probabilité VFR faible)/.test(x) ? r.inc : /indisponible|non chargé|complétée par|non vérifié|inconnue? \(/i.test(x) ? r.chk : r.vig).push(x);
    }
    const pts = (b.wxRoute && b.wxRoute.pts) || [];
    r.deg.push(...degradedSectors(pts).map(sectorTxt));
    for (const t of [b.depInfo, b.arrInfo].filter(Boolean)) {
      const m = A.metars[t.id], tf = tafAt(A.tafs[t.id], t.when);
      if (m && m.fltCat === 'VFR' && m.obsTime && now - m.obsTime * 1000 <= 90 * 6e4 && Math.abs(+t.when - now) <= 2 * 36e5) r.fav.push(`${t.id} : METAR VFR (${utc(new Date(m.obsTime * 1000))})`);
      if (tf && tf.out) r.inc.push(`TAF ${t.id} : ne couvre pas ${utc(t.when)}`);
      else if (tf && !tf.bad.length) r.fav.push(`TAF ${t.id} : rien de significatif vers ${utc(t.when)}`);
    }
    if (pts.length) { const ok = pts.filter((p) => !p.level).length / pts.length; if (ok >= 0.5) r.fav.push(`Météo de route (modèle) : VFR favorable sur ${ok === 1 ? 'tout le trajet' : `~${Math.round(ok * 100)} % du trajet`}`); }
    else r.chk.push('Météo de route non calculée : voir TEMSI et WINTEM');
    if (b.ens && !b.ens.err && b.ens.both >= 80) r.fav.push(`${b.ens.both} % des scénarios ECMWF favorables sur toute la route`);
    const h = (+b.depT - now) / 36e5; if (h > 48) r.inc.push(`Vol dans ${Math.round(h / 24)} jours : prévision à refaire la veille et le jour même`);
    r.chk.push(...src.rows.filter((x) => !x.ok).map((x) => `${x.src} : ${x.why}`), 'NOTAM, SUP AIP, AZBA, TEMSI et WINTEM officiels (SOFIA-Briefing, aviation.meteo.fr) avant le vol');
    r.partial = src.rows.some((x) => !x.ok) || r.chk.length > 1;   // « rien » ne veut pas dire « tout va bien » quand des données manquent
    return r;
  }
  console.assert((() => { const now = Date.parse('2026-12-21T12:00:00Z'), r = briefSynth({ depT: new Date(now + 5 * 864e5), wxRoute: { pts: [{ along: 5, level: 0, why: [] }, { along: 9, level: 1, why: ['rafales 26 kt'], at: new Date(now) }] } },
    ['⛔ Zone R1 active', 'Météo en route : VFR marginal (rafales 26 kt).', 'Prévision incertaine : les modèles divergent', 'Survol d\'agglomération trop bas', 'Relief indisponible (limite quotidienne)'], { rows: [{ src: 'NOTAM', ok: false, why: 'non chargés' }] }, now);
    return r.deg.length === 2 && /^VFR marginal vers 9 NM/.test(r.deg[1]) && r.vig.length === 1 && r.inc.length === 2 && /5 jours/.test(r.inc[1]) && /^Relief/.test(r.chk[0]) && r.chk[1] === 'NOTAM : non chargés' && r.chk.length === 3 && /~50 %/.test(r.fav[0]) && r.partial === true; })(), 'briefSynth');
  const BRIEF5 = [['deg', 'Dégradations', 'bad'], ['vig', 'Vigilance', 'mid'], ['inc', 'Incertitudes', 'mid'], ['chk', 'À vérifier', 'mid'], ['fav', 'Favorable', 'ok']];
  const briefHtml = (r) => `<div class="brief5"><h4>Synthèse du briefing</h4>${BRIEF5.map(([k, l, q]) => `<div class="b5"><b><span class="q q-${r[k].length ? q : k === 'fav' || (r.partial && k !== 'chk') ? 'mid' : 'ok'}">${l}</span> ${r[k].length || (r.partial && k !== 'chk' && k !== 'fav' ? 'rien de détecté, mais données incomplètes (voir « À vérifier »)' : 'rien')}</b>
    ${r[k].length ? `<ul>${r[k].slice(0, 4).map((x) => `<li>${esc(x)}</li>`).join('')}${r[k].length > 4 ? `<li>et ${r[k].length - 4} de plus (onglet Sécurité)</li>` : ''}</ul>` : ''}</div>`).join('')}</div>`;
  function summaryHtml(b, sfx = '', top = {}) {
    const al = alertsOf(b), infos = al.filter((x) => !rang(x));
    const nt = b.night;
    return tabsHtml({
      res: `
      ${PV.changesHtml(b)}
      ${notesHtml(b)}${rexHtml(b)}
      <div class="row send-row" style="margin:6px 0"><button class="btn primary" id="pf-send${sfx}" title="SDVFR Next, SkyDemon : fichier GPX · ForeFlight, Garmin Pilot : fichier .fpl · Mach7 : route copiée à coller">📤 Envoyer vers mon appli</button><label class="send-app">vers <select id="pf-app${sfx}" aria-label="Appli de vol">${APPS.map(([k, l]) => `<option value="${k}"${k === store.get('sendApp', 'sdvfr') ? ' selected' : ''}>${l}</option>`).join('')}</select></label><button class="btn" id="pf-gps${sfx}">Mode en vol (GPS)</button><button class="btn" id="pf-share${sfx}">Partager</button>${b.f.pil && (!b.stage || b.stage === 1) ? `<button class="btn" id="pf-logit${sfx}">Vol effectué : ajouter au carnet</button>` : ''}</div>
      <details class="more-act"${ETAT.watch ? ' open' : ''}><summary>Plus d'actions</summary><div class="row" style="margin:6px 0"><button class="btn" id="pf-update${sfx}">Mettre à jour (mêmes paramètres)</button><button class="btn" id="pf-ics${sfx}">Rappels J-1 / J</button><button class="btn" id="pf-knee${sfx}">Fiche de genou A5</button>${!b.stage || b.stage === 1 ? `<button class="btn" id="pf-routes${sfx}">Comparer 3 routes</button>` : ''}${(!b.stage || b.stage === 1) && b.depT > Date.now() && b.depT - Date.now() < 48 * 3600e3 ? `<button class="btn" id="pf-watch${sfx}" title="Recalcule la nav toutes les 30 min tant que la page est ouverte et prévient si la météo se dégrade">${ETAT.watch ? '🔕 Arrêter la surveillance' : '🔔 Surveiller jusqu\'au départ'}</button>` : ''}</div></details>
      <h4>Route ${b.ids.join(' → ')}</h4>
      <p class="meta">${esc(b.f.ac.reg)} ${esc(b.f.T.label)} · ${esc(b.f.rg.name)} (${b.f.tas} kt, ${b.f.ff} L/h) · ${b.f.ft} ft</p>
      ${dataAgeHtml(b)}
      ${briefHtml(briefSynth(b, groupZones(al), sourcesOf(b)))}
      <table class="legs"><tr><th>Branche</th><th>Alt.</th><th>Alt. séc.</th><th>Rm</th><th>Dist</th><th>Vent</th><th>Cm</th><th>Tps</th><th>Carb.</th></tr>
      ${b.legs.map((l) => `<tr><td>${l.from}→${l.to}</td><td>${l.ft || b.f.ft}</td><td>${l.safe ? l.safe.alt : '–'}</td><td>${r3(l.tm)}°</td><td>${l.dist.toFixed(0)}</td>
        <td>${l.wind ? `${r3(l.wind.dir)}/${Math.round(l.wind.spd)}` : '–'}</td><td>${r3(l.hm)}°</td><td>${l.min}'</td><td>${l.fuel} L</td></tr>`).join('')}
      <tr><th>Total</th><th></th><th></th><th></th><th>${b.totDist.toFixed(0)}</th><th></th><th></th><th>${hhmm(b.totMin)}</th><th>${b.totFuel} L</th></tr></table>
      <p class="meta">Arrivée estimée ${utc(b.eta)} · requis ${b.reqFuel} L (étape ${b.totFuel} + dégagement ${b.altLeg ? b.altLeg.fuel : 0} + réserve ${b.resFuel}${b.wxRes ? ` + réserve météo ${b.wxRes.L} L, ${b.wxRes.pct} % car ${esc(b.wxRes.why.join(' et '))}` : ''}) · à bord ${b.loaded} L.
        Masse décollage ${Math.round(b.mb.mass)} kg / ${b.f.T.mtow} kg, centrage ${b.mb.cg != null ? b.mb.cg.toFixed(3) + ' m' : 'à calculer (bras de levier inconnus)'}${b.mb.ldgCg != null ? ` · atterrissage ${Math.round(b.landMass)} kg, centrage ${b.mb.ldgCg.toFixed(3)} m` : ''}.</p>
      ${b.f.avoid === 'easy' ? `<p class="meta">🧭 Route « VFR facile » : ${b.totDist.toFixed(0)} NM, soit ${b.totDist - b.directNm >= 0.5 ? `+${(b.totDist - b.directNm).toFixed(0)} NM (≈ +${Math.round((b.totDist - b.directNm) / b.f.tas * 60)} min) par rapport à la route directe` : 'pas de détour nécessaire'}${b.avoided.length ? ` — évite ${esc(b.avoided.slice(0, 6).join(', '))}${b.avoided.length > 6 ? '…' : ''}` : ''}${b.crossedOk && b.crossedOk.length ? ` · traversés plutôt qu'un grand détour (clairance) : ${esc(b.crossedOk.join(', '))}` : ''}. Les TMA à plancher se passent dessous : voir l'altitude optimale.${b.detours.length || b.valley ? ' Sur la carte : route facile en magenta, route directe en bleu pointillé.' : ''}</p>
      ${clearHtml(b) ? `<p class="meta">📻 Clairances à demander : ${clearHtml(b)}</p>` : ''}
      ${b.valley ? `<p class="meta">⛰️ Plafond bas (base ~${b.valley.base} ft) sur le relief : route par les vallées, point le plus haut sous la route ${b.valley.to} ft au lieu de ${b.valley.from} ft (${b.totDist.toFixed(0)} NM au lieu de ${b.valley.nm.toFixed(0)}). Rester sous la base, garder un demi-tour possible (vallée qui se ferme), vérifier sur la carte OACI.</p>` : ''}` : ''}
      ${perfFuelHtml(b)}
      ${PV.loadHtml(b)}
      ${nt ? `<p class="meta">☀️ Coucher du soleil à ${esc(b.f.arr)} ${utc(nt.set)} · nuit aéronautique ${utc(nt.night)} · <b>dernier décollage possible ${utc(nt.latestDep)}</b> pour arriver de jour.</p>` : ''}` + (top.res || ''),
      wx: (top.wx || '') + `
      ${PV.tafHtml(b)}
      <h4>Météo le long de la route (prévision à l'heure de passage)</h4>
      ${b.wxRoute && b.wxRoute.pts ? `<div class="wxbar">${b.wxRoute.pts.map((p) => `<span style="background:${PV.WXCOL[p.level]}" title="${esc(utc(p.at))} · ${esc(PV.WXTXT[p.level])}${p.why.length ? ' : ' + esc(p.why.join(', ')) : ''} · nuages bas ${p.low ?? '?'} % · base ~${p.baseAgl ?? '?'} ft sol · visi ${p.vis != null ? Math.round(p.vis / 1000) + ' km' : '?'}"></span>`).join('')}</div>
        <p class="meta">${PV.WXTXT[b.wxRoute.worst]} sur l'ensemble du trajet${b.wxRoute.worst ? ' — ' + esc([...new Set(b.wxRoute.pts.flatMap((p) => p.why))].slice(0, 5).join(', ')) : ''}. Survole les pastilles pour le détail.</p>` : `<p class="meta">Indisponible (${esc((b.wxRoute && b.wxRoute.err) || '?')}).</p>`}
      ${PV.routeCamsHtml(b)}
      ${PV.ensHtml(b)}
      ${PV.confHtml(b)}
      ${PV.legModelsHtml(b)}
      <h4>GRAMET — coupe météo de la route</h4>
      ${b.gramet && !b.gramet.err ? `<canvas id="pf-gramet${sfx}" class="gramet-cv" width="1000" height="470"></canvas>` : ''}
      <p class="meta">${PV.grametSummary(b.gramet, b)} Modèle Open-Meteo à l'heure de passage.</p>
      <div class="row">${b.gramet && !b.gramet.err ? `<button class="btn" id="pf-gramet-big${sfx}">Agrandir</button>` : ''}<a class="btn" href="${esc(PV.ogimetUrl(b))}" target="_blank" rel="noopener">GRAMET Ogimet (GFS)</a><a class="btn" href="https://aviation.meteo.fr" target="_blank" rel="noopener">TEMSI / WINTEM (aviation.meteo.fr)</a></div>
      ${mountainHtml(b)}`,
      route: `
      <h4>Coupe verticale de la route</h4>
      ${PV.profileSvg(b.vprofile, b, sfx)}
      ${b.vprofile && b.vprofile.conflicts.length ? `<div class="warn">À ${PV.altsTxt(b)}, la route entre dans : ${esc(b.vprofile.conflicts.map((c) => c.name).join(', '))}.</div>` : ''}
      ${PV.crossHtml(b)}
      ${turnBackHtml(b)}
      ${PV.pnrHtml(b)}
      ${PV.optAltHtml(b, sfx)}
      ${PV.landmarksHtml(b)}
      ${PV.drHtml(b)}
      ${PV.landmarkHtml(b, sfx)}
      ${PV.altCmpHtml(b)}
      ${azbaHtml(b)}
      <h4>Exporter la route</h4>
      <div class="row"><button class="btn" id="pf-gpx${sfx}">GPX (SkyDemon, Garmin, etc.)</button><button class="btn" id="pf-fpl${sfx}">Garmin .fpl (ForeFlight, Garmin Pilot)</button></div>
      <p class="meta">Plus simple : « 📤 Envoyer vers mon appli » dans le Résumé. SDVFR Next lit le GPX et le .fpl ; Mach7 n'annonce pas d'import de fichier (la liste des points est copiée, à ressaisir).</p>`,
      ad: `
      ${perfLine(b, sfx)}
      ${altHtml(b, sfx)}
      ${arrivalHtml(b)}
      ${escaleCardHtml(b, sfx)}
      ${PV.diversionsHtml(b)}
      ${PV.vacLinks(b)}`,
      radio: `
      ${freqHtml(b)}
      ${PV.radioHtml(b)}
      <h4>Fréquences en route</h4>
      ${b.legs.map((l) => `<p class="meta" style="margin:2px 0"><b>${l.from}→${l.to}</b> : ${l.airspaces.map((s) => `${esc(s.name)} ${esc(s.freq)}`).join(' · ') || 'classe G (A/A 123.500 / SIV)'}</p>`).join('')}
      ${fplHtml(b, sfx)}`,
      sec: `
      ${nt && nt.firstDark ? `<div class="warn">🌙 Il fera nuit aéronautique à partir de <b>${esc(nt.firstDark.id)}</b> (passage ${utc(nt.firstDark.eta)}, nuit aéro sur place ${utc(nt.firstDark.night)}) : ${nt.pts.filter((x) => x.dark).map((x) => esc(x.id)).join(', ')} de nuit. VFR de nuit = qualification requise.</div>` : ''}
      ${[['À régler avant de partir', 2], ['À surveiller', 1]].map(([t, n]) => { const L = al.filter((x) => rang(x) === n); return L.length ? `<h4>${t} (${L.length})</h4>${L.map((w) => `<div class="warn">${esc(w)}</div>`).join('')}` : ''; }).join('') || '<div class="okk">Aucune alerte majeure détectée automatiquement.</div>'}
      ${infos.length ? `<details class="al-infos"><summary><b>Bon à savoir</b> (${infos.length}, sans effet sur le verdict)</summary>${infos.map((w) => `<p class="meta">${esc(w)}</p>`).join('')}</details>` : ''}
      ${PV.safetyHtml(b)}
      ${PV.moreHtml(b, sfx)}
      ${whatIfHtml(b, sfx)}`,
    }, { sec: al.length - infos.length });
  }

  Object.assign(PV, {
    activeZones, degradedSectors, sectorTxt, adCheck, adCheckHtml, alertsOf, applyRes, arrivalPlan, bestAlternates, jugeTerrain, bindWhatIf, drawRoute, finalRes, freqTimeline, fuelLines, isNightFlight, kneeboard, localPrep,
    pdfAlerts, pdfVerdictAlerts, rang, refuelHtml, routeMarks, sourcesOf, summaryHtml, turnBacks, verdict, verdictHtml, zoneCross,
  });
})();
