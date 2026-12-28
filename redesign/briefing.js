/* Texte du briefing à écouter : l'essentiel en deux minutes environ, puis un chapitre par sujet. Rien n'est calculé ici : tout vient de la préparation (prepavol.js, prep-resultat.js).
   Une donnée absente se dit, elle n'est jamais sautée. La lecture elle-même est dans redesign/ecoute.js. */
(function () {
  const A = window.AWW, fini = Number.isFinite, nom = (id) => (A.aptByIcao[id] || {}).name || id;
  const ciel = { FEW: 'quelques nuages', SCT: 'nuages épars', BKN: 'nuages fragmentés', OVC: 'ciel couvert', OVX: 'ciel invisible' };
  const vent = (d, v, g) => (v == null ? 'vent inconnu' : +v === 0 ? 'vent calme' : `vent ${d == null || d === 'VRB' ? 'variable' : `du ${String(Math.round(+d) || 360).padStart(3, '0')}`} pour ${Math.round(v)} kt${g ? `, rafales ${Math.round(g)} kt` : ''}`);
  const ageDit = (m, now = Date.now()) => { const a = m.obsTime ? Math.round((now / 1000 - m.obsTime) / 60) : null; return a == null ? 'heure inconnue' : a > 90 ? `vieux de ${Math.round(a / 60)} heures` : `il y a ${a} minutes`; };
  // METAR en une phrase, temps présent et nuages d'orage compris ; un message de plus de 90 minutes est annoncé vieux
  function metarDit(m, id, now = Date.now()) {
    if (!m) return `Pas de METAR à ${nom(id)}.`;
    const km = m.visib == null ? null : String(m.visib).includes('+') ? 'visibilité 10 km ou plus' : `visibilité ${(Math.round(parseFloat(m.visib) * 16.09) / 10).toLocaleString('fr-FR')} km`;
    const n = (m.clouds || []).map((c) => `${ciel[c.cover] || c.cover}${c.base != null ? ` à ${c.base} ft` : ''}`).join(', ');
    const tps = String(m.wxString || '').split(' ').filter(Boolean).map(A.tafToken).join(', '), cb = /\d{3}CB\b/.test(m.rawOb || '') ? 'cumulonimbus' : /\d{3}TCU\b/.test(m.rawOb || '') ? 'cumulus bourgeonnants' : '';
    return `METAR de ${nom(id)}, ${ageDit(m, now)} : ${[tps, cb, vent(m.wdir, m.wspd, m.wgst), km || 'visibilité non donnée', n, m.temp != null && `${m.temp} degrés`, m.altim != null && `QNH ${Math.round(m.altim)}`].filter(Boolean).join(', ')}.`;
  }
  console.assert(metarDit(null, 'XXXX') === 'Pas de METAR à XXXX.' && metarDit({ wdir: 270, wspd: 12, wgst: 25, visib: '6+', clouds: [{ cover: 'BKN', base: 1200 }], temp: 8, altim: 1013.2, obsTime: 0 }, 'XXXX', 6e5) === 'METAR de XXXX, heure inconnue : vent du 270 pour 12 kt, rafales 25 kt, visibilité 10 km ou plus, nuages fragmentés à 1200 ft, 8 degrés, QNH 1013.'
    && /vieux de 3 heures : vent calme, visibilité non donnée/.test(metarDit({ wdir: 0, wspd: 0, obsTime: 60 }, 'XXXX', 10860e3)) && /vent inconnu/.test(metarDit({ obsTime: 60 }, 'XXXX', 6e5)) && /: averses|: orage pluie, cumulonimbus, vent/.test(metarDit({ obsTime: 60, wxString: 'TSRA', rawOb: 'LFBP 24010KT TSRA BKN030CB' }, 'XXXX', 6e5)), 'metarDit');
  // vents annoncés par le TAF autour de l'heure prévue ; un vent remplacé par une évolution terminée n'est plus dit
  function ventTaf(taf, when) {
    const t = +when, G = (A.prep.tafGroups(taf) || []).filter((g) => g.from <= t + 1800e3 && g.to >= t - 1800e3), lu = (g) => g.toks.map((x) => /^(VRB|\d{3})(\d{2,3})(?:G(\d{2,3}))?KT$/.exec(x)).find(Boolean);
    return [...new Set(G.filter((g, i) => lu(g) && !(/^(TAF|FM|BECMG)$/.test(g.kind) && G.slice(i + 1).some((h) => h.kind === 'BECMG' && h.fin <= t - 1800e3 && lu(h)))).map((g) => { const m = lu(g); return `${/^PROB/.test(g.kind) ? 'peut-être ' : /^TEMPO/.test(g.kind) ? 'par moments ' : ''}${vent(m[1], +m[2], +m[3])}`; }))].join(', puis ') || 'vent non donné';
  }
  const phrase = (x) => `${new DOMParser().parseFromString(String(x), 'text/html').body.textContent.replace(/[\s.]+$/, '')}.`;
  const coupe = (s, n) => { const t = String(s || '').replace(/\s+/g, ' ').trim(); return t.length > n ? `${t.slice(0, n).replace(/\s\S*$/, '')}… la suite est à l'écran` : t; };

  window.AWW_briefing = (trip) => {
    const PV = A.prep, C = ['L\'essentiel', 'Alertes', 'Météo', 'Navigation', 'Espaces et fréquences', 'Terrains', 'NOTAM', 'Carburant et masse', 'Relief'].map((t) => ({ t, P: [] })), [E, AL, ME, NA, ES, TE, NO, CA, RE] = C.map((c) => c.P);
    const dit = (t) => PV.utc(t).replace(':', ' h ').replace('Z', ' UTC'), plusieurs = trip.length > 1;
    trip.forEach((b, i) => {
      const f = b.f, V = PV.verdict(b), T = [b.depInfo, b.arrInfo, b.altInfo].filter(Boolean), arr = b.arrInfo;
      if (plusieurs) C.forEach((c) => c.P.push(`Étape ${i + 1}, de ${nom(f.dep)} à ${nom(f.arr)}.`));
      E.push(`Vol de ${nom(f.dep)} à ${nom(f.arr)}, départ à ${dit(b.depT)}, durée ${Math.round(b.totMin)} minutes, ${Math.round(b.totDist)} NM, à ${f.ft} ft.`);
      E.push(`Bilan : ${['on peut partir', 'à surveiller', 'ne pas partir en l\'état'][V.lv]}.`);
      const tous = [...V.all, ...PV.alertsOf(b).map((x) => x.replace(/^⛔\s*/, '')).filter((x) => !V.all.includes(x))], vus = V.red + 3, reste = tous.length - vus; tous.slice(0, vus).forEach((x) => E.push(phrase(x)));   // tout ce qui bloque, puis les trois premiers points
      if (reste > 0) E.push(`Et ${reste} autre${reste > 1 ? 's' : ''} point${reste > 1 ? 's' : ''} : ouvre le chapitre Alertes.`);
      tous.forEach((x) => AL.push(phrase(x))); if (!tous.length) AL.push('Aucune alerte relevée.');

      // météo
      const W = (b.wxRoute && b.wxRoute.pts) || [], S = PV.degradedSectors(W);
      const route = !W.length ? ['Météo de route non chargée : à lire sur le site de Météo-France Aviation.'] : S.length ? S.map((x) => `Météo de route : ${phrase(PV.sectorTxt(x))}`) : ['Météo de route : aucun secteur dégradé relevé par le modèle.'];
      const taf = (t) => { const x = PV.tafAt(A.tafs[t.id], t.when); return !x ? `Pas de TAF à ${nom(t.id)}.` : x.out ? `Le TAF de ${nom(t.id)} ne couvre pas l'heure prévue.` : `TAF de ${nom(t.id)} vers ${dit(t.when)} : ${ventTaf(A.tafs[t.id], t.when)} ; ${x.bad.length ? x.bad.join(' ; ') : 'pas de visibilité réduite, de plafond bas ni d\'orage annoncés'}.`; };
      E.push(...route.slice(0, 2)); if (arr) E.push(taf(arr));
      T.forEach((t) => ME.push(metarDit(A.metars[t.id], t.id), taf(t))); ME.push(...route);
      if (!b.winds) { const x = 'Le vent en altitude n\'est pas chargé : les caps et les temps sont sans vent.'; E.push(x); NA.push(x); }

      // piste et vent à l'arrivée ; tous les terrains dans leur chapitre
      const piste = (t) => { const r = t.rw && t.rw.best; return `À ${nom(t.id)}, ${vent(t.wdir, t.wspd, t.gust)}${t.wspd != null ? ` d'après ${t.wxSrc === 'METAR' ? `le METAR de ${nom(t.m.icaoId || t.id)}, ${ageDit(t.m)}` : 'la prévision'}` : ''}${t.wspd == null ? ', piste à choisir sur place' : r ? `, piste ${t.wdir == null ? 'la plus longue' : 'probable'} ${String(Math.round(r.qfu / 10) || 36).padStart(2, '0')}${r.cross != null && t.wdir != null ? `, ${Math.round(Math.abs(r.head))} kt de ${r.head < 0 ? 'vent arrière' : 'face'} et ${Math.round(r.cross)} kt de travers` : ''}` : ', piste inconnue'}.`; };
      if (arr) E.push(piste(arr));
      T.forEach((t) => {
        TE.push(piste(t), `Altitude du terrain ${Math.round(t.elev)} ft, altitude-densité ${t.da} ft${!t.len ? ', longueur de piste inconnue' : t.lda == null ? ', aucune distance d\'atterrissage publiée dans ce sens' : t.decl && !t.doute ? `, longueur utilisable à l'atterrissage ${t.lda} mètres` : `, longueur totale de la piste ${t.len} mètres${t.doute ? ' non confirmée' : ''}, partie utilisable non lue : regarde la VAC`}.`);
        const tdp = ((t.v || {}).tdp || [])[0]; TE.push(tdp ? `Tour de piste : ${coupe(tdp, 90)}.` : 'Altitude du tour de piste non lue : regarde la VAC.');
        const R = A.rexDe(t.id); R.forEach((x) => TE.push(`Retour d'expérience à ${nom(t.id)}, ${x.th} : ${phrase(coupe(x.txt, 260))}`)); if (R.length) R.filter((x) => x.grave).slice(0, 3).forEach((x) => E.push(`Attention à ${nom(t.id)}, retour d'expérience : ${phrase(coupe(x.txt, 160))}`));
        const l = (b.adNotams || []).find((x) => x.id === t.id), L = l && A.notamAsked(t.id) ? l.list : null;
        NO.push(L ? L.length ? `${L.length} NOTAM à ${nom(t.id)} pendant le vol.` : `Aucun NOTAM à ${nom(t.id)} pendant le vol.` : `NOTAM de ${nom(t.id)} non chargés : à lire sur SOFIA Briefing.`); (L || []).forEach((n) => NO.push(phrase(`${n.ref} : ${coupe(n.efr || n.e, 260)}`)));
      });

      // espaces
      const X = PV.clearancesOf(b), F = new Map(); b.legs.forEach((l) => (l.airspaces || []).forEach((s) => { if (s.freq && /^(TMA|CTR|CTA|RMZ|TMZ|SIV)/.test(s.kind || '')) F.set(s.call || s.name, String(s.freq).split(' / ')[0]); }));
      const cl = X.map((c) => `${c.name} : ${c.a ? 'classe A, interdite en VFR' : `${c.under ? `passe sous ${c.under} ft, ou ` : ''}appelle ${c.freq || 'la fréquence écrite sur la carte'} ${c.nm < 1 ? 'dès le départ' : `vers ${Math.round(c.nm)} NM`}`}.`);
      const zones = (b.zones || []).filter((z) => z.crossed && z.below), dites = new Set();   // tout le reste de ce que la route traverse : zones P, R, D, ZRT, espaces sans classe lue
      ((b.vprofile || {}).conflicts || []).filter((c) => !/\((?:A|C|D)\)|CTR/.test(c.name) && !dites.has(c.name) && dites.add(c.name)).sort((x, y) => /\(E\)/.test(x.name) - /\(E\)/.test(y.name)).forEach((c) => { const z = zones.find((y) => c.name.includes(y.z.id)); if (z) dites.add(z.z.id); cl.push(phrase(`La route traverse ${c.name}${z && z.act ? `, ${z.act.st === 'inactive' ? 'annoncée inactive' : z.act.st === 'active' ? 'active' : 'activable'}, ${z.act.why}` : ''} : ${/\(E\)/.test(c.name) ? 'classe E, reste en contact radio' : 'demande au SIV avant d\'entrer'}`)); });
      zones.filter((z) => !dites.has(z.z.id)).forEach((z) => cl.push(phrase(`Zone ${z.z.id} ${z.z.name} sur la route ou tout près de ton altitude${z.act ? `, ${z.act.st === 'inactive' ? 'annoncée inactive' : z.act.st === 'active' ? 'active' : 'activable'}, ${z.act.why}` : ''} : demande au SIV`)));
      if (!b.vprofile) cl.push('Coupe des espaces non calculée : regarde la carte.'); E.push(...cl.slice(0, 3)); if (cl.length > 3) E.push(`Et ${cl.length - 3} autre${cl.length > 4 ? 's' : ''} : ouvre le chapitre Espaces.`);
      ES.push(...(cl.length ? cl : ['Aucun espace ni zone relevés à ton altitude, hors abords du départ et de l\'arrivée : vérifie sur la carte.'])); [...F].forEach(([c, q]) => ES.push(`${c} : ${q}.`));

      // branches, relief
      b.legs.forEach((l) => NA.push(`De ${l.from} à ${l.to} : ${fini(l.hm) ? `cap ${PV.r3(l.hm)}` : `route ${PV.r3(l.tm)}`}, ${Math.round(l.dist)} NM, ${l.min < 1 ? 'moins d\'une minute' : `${Math.round(l.min)} minute${l.min < 1.5 ? '' : 's'}`}.`));
      const Z = b.legs.filter((l) => l.safe && fini(l.safe.alt)), h = Z.slice().sort((x, y) => y.safe.alt - x.safe.alt)[0], trou = b.legs.length - Z.length;
      const sec = `${h ? `Altitude de sécurité la plus haute : ${h.safe.alt} ft, entre ${h.from} et ${h.to}${h.safe.alt > f.ft ? '. Ta croisière est plus basse' : ''}` : 'Altitude de sécurité inconnue'}${h && trou ? `. Inconnue sur ${trou} branche${trou > 1 ? 's' : ''}` : ''}.`; E.push(sec); RE.push(sec);
      b.legs.forEach((l) => RE.push(`De ${l.from} à ${l.to}, altitude de sécurité ${l.safe && fini(l.safe.alt) ? `${l.safe.alt} ft` : 'inconnue'}.`));

      // carburant et masse
      const marge = Math.round(b.loaded - b.reqFuel), L0 = `Carburant : ${Math.round(b.loaded)} litres au départ, ${Math.round(b.reqFuel)} nécessaires, ${marge < 0 ? `il en manque ${-marge}` : `marge ${marge}`}.`; E.push(L0);
      CA.push(L0, `L'étape consomme ${Math.round(b.totFuel)} litres : il en reste ${Math.round(b.loaded - b.totFuel)} en arrivant.`, b.altLeg ? `Dégagement vers ${nom(b.altLeg.to)} : ${Math.round(b.altLeg.fuel)} litres.` : 'Aucun terrain de dégagement choisi.', `Masse au départ ${Math.round(b.mb.mass)} kilos${f.T.mtow ? `, pour ${f.T.mtow} au maximum` : ''}.`);
      if (b.night && b.night.night) E.push(`La nuit commence à ${dit(b.night.night)}.`);
      const nT = T.reduce((n, t) => n + (((b.adNotams || []).find((x) => x.id === t.id) || {}).list || []).length, 0); E.push(T.every((t) => A.notamAsked(t.id)) ? `${nT || 'Aucun'} NOTAM sur tes terrains : ${nT ? 'lis-les, ou ouvre le chapitre NOTAM' : 'vérifie sur SOFIA Briefing'}.` : 'Des NOTAM ne sont pas chargés : lis-les sur SOFIA Briefing.');
    });
    return C;
  };
  Object.assign(window.AWW_briefing, { metarDit, ventTaf });
})();
