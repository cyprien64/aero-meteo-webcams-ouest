/* « Fiche nuit » : lumière, lune, nuages, terrains agréés et expérience du pilote pour un vol de nuit préparé. Reprend les calculs et les données du vol ; ce qui manque est dit. */
(function () {
  const A = window.AWW; if (!A) return;
  const { esc, sunTimes } = A, R = Math.PI / 180, fini = Number.isFinite, nm = (n) => n.toLocaleString('fr-FR');
  // lune : hauteur au-dessus de l'horizon (degrés) et part éclairée (0 à 1). Formules simplifiées, à environ 1° près
  function lune(t, la, lo) {
    const d = (+t - 946728000000) / 864e5, g = (357.529 + 0.98560028 * d) * R, soleil = (280.459 + 0.98564736 * d + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * R;
    const M = (134.963 + 13.064993 * d) * R, F = (93.272 + 13.22935 * d) * R, D = (297.85 + 12.190749 * d) * R, e = 23.439 * R;
    const l = (218.316 + 13.176396 * d + 6.289 * Math.sin(M) + 1.274 * Math.sin(2 * D - M) + 0.658 * Math.sin(2 * D) - 0.186 * Math.sin(g)) * R, b = 5.128 * Math.sin(F) * R;
    const ra = Math.atan2(Math.sin(l) * Math.cos(e) - Math.tan(b) * Math.sin(e), Math.cos(l)), dec = Math.asin(Math.sin(b) * Math.cos(e) + Math.cos(b) * Math.sin(e) * Math.sin(l));
    const H = (((18.697374558 + 24.06570982441908 * d) % 24) * 15 + lo) * R - ra, el = Math.asin(Math.sin(la * R) * Math.sin(dec) + Math.cos(la * R) * Math.cos(dec) * Math.cos(H)) / R;
    return { el: el - 0.95 * Math.cos(el * R), part: (1 - Math.cos(b) * Math.cos(l - soleil)) / 2 };   // 0,95° : la lune est proche, on la voit plus bas que depuis le centre de la Terre
  }
  // pleine lune du 24/12/2026 à 1 h 28 UTC, nouvelle lune du 9/12/2026 à 0 h 52 UTC
  console.assert((() => { const p = lune(Date.UTC(2026, 11, 24, 1, 28), 43.38, -0.42), n = lune(Date.UTC(2026, 11, 9, 0, 52), 43.38, -0.42), j = lune(Date.UTC(2026, 11, 24, 12), 43.38, -0.42); return p.part > 0.995 && n.part < 0.005 && p.el > 45 && n.el < -45 && j.el < -10; })(), 'lune : pleine, nouvelle, haute et couchée');
  const lever = (t, la, lo) => { for (let m = 5; m <= 720; m += 5) if (lune(+t + m * 6e4, la, lo).el > -0.8) return new Date(+t + m * 6e4); return null; };   // prochain lever dans les 12 h, à 5 min près
  const phrase = (x, l) => (x.el < -0.8 ? `couchée, aucune lumière${l ? ` ; elle se lève vers ${l}` : ''}` : x.el < 5 ? `au ras de l'horizon, éclairée à ${Math.round(x.part * 100)} %` : `${Math.round(x.el)}° au-dessus de l'horizon, éclairée à ${Math.round(x.part * 100)} %`);
  // heure où le soleil passe sous −12° après le coucher : l'horizon ne se voit plus (fin du crépuscule nautique) ; null si cela n'arrive pas
  function noir(coucher, la, lo, soleil) { for (let m = 0; m <= 240; m++) { const t = +coucher + m * 6e4; if (soleil(t, la, lo).el <= -12) return new Date(t); } return null; }
  // phrases françaises de la VAC sur les lumières : PCL, balisage, aides lumineuses. Texte officiel, jamais résumé
  const lumieres = (v) => [...new Set(`${(v && v.consignes) || ''}\n${(v && v.infos) || ''}`.split(/(?<=\.)\s+|\n/).map((x) => x.trim()).filter((x) => /\bPCL\b|balisage|aides lumineuses/i.test(x) && !/^Agréé|^Non agréé/i.test(x)))].slice(0, 3).map((x) => (x.length > 260 ? `${x.slice(0, 257)}…` : x));
  console.assert(lumieres({ consignes: 'PCL couplé aux PAPI sur FREQ A/A. Rien ici.', infos: 'Agréé (voir aides lumineuses).VFR de' }).join() === 'PCL couplé aux PAPI sur FREQ A/A.' && !lumieres(null).length, 'lumieres : phrases de la VAC');

  window.AWW_nuit = (z, trip) => {
    const PV = A.prep, u = PV.utc, dirLune = (t, [la, lo]) => { const x = lune(t, la, lo), l = x.el < -0.8 && lever(t, la, lo); return phrase(x, l && u(l)); }, dit = (id) => ({ true: ['', 'agréé VFR de nuit'], limite: ['p-att', 'agréé VFR de nuit avec limitations, conditions dans la VAC'], false: ['p-rouge', 'non agréé VFR de nuit'], null: ['p-att', 'agrément de nuit non trouvé dans la VAC, à vérifier'] })[PV.nuitAgreee(id)];
    const carte = (t, h) => `<section class="p-carte"><h3>${t}</h3>${h}</section>`, L = (x) => `<ul class="u-l">${x.map((y) => `<li>${y}</li>`).join('')}</ul>`, li = (id, plus = '') => { const [c, t] = dit(id), n = (A.aptByIcao[id] || {}).name, v = PV.vacAt(id); return `<b>${esc(id)}</b>${n ? ` ${esc(n)}` : ''}${plus} : <span class="${c}">${t}</span>${lumieres(v).map((x) => `<br>VAC : « ${esc(x)} »`).join('')}${v && v.url ? ` <a href="${esc(v.url)}" target="_blank" rel="noopener">Carte VAC</a>` : ''}`; };
    z.innerHTML = trip.map((b) => {
      const f = b.f, fin = (b.legs[b.legs.length - 1] || {}).b, deb = (b.legs[0] || {}).a, s = fin && sunTimes(new Date(+b.eta), fin[0], fin[1]), n = b.night, lum = [];
      if (s && n) { const k = +n.night - 30 * 6e4, nn = noir(k, fin[0], fin[1], PV.sunPos); lum.push(`Coucher du soleil à ${esc(f.arr)} : ${u(new Date(k))}`, `Nuit aéronautique : ${u(n.night)}`, nn ? `Horizon plus visible à partir de ${u(nn)}` : 'Le ciel reste un peu clair toute la nuit'); if (n.early && n.day) lum.push(`Départ avant le jour aéronautique de ${esc(f.dep)} (${u(n.day)})`); } else lum.push('Heures du soleil inconnues, à vérifier.');
      if (deb) lum.push(`Lune au départ (${u(b.depT)}) : ${dirLune(b.depT, deb)}`); if (fin) lum.push(`Lune à l'arrivée (${u(b.eta)}) : ${dirLune(b.eta, fin)}`);
      const W = b.wxRoute && b.wxRoute.pts, nuit = W && W.filter((x) => (PV.nightAt(x.at, x.p[0], x.p[1]) || {}).dark), C = [];
      if (!W) C.push('Prévision le long de la route non chargée : nuages et visibilité inconnus.'); else if (!nuit.length) C.push('Aucun point de la route de nuit : départ ou arrivée seulement.');
      else {
        const pire = (k, sens) => nuit.map((x) => x[k]).filter(fini).sort((x, y) => sens * (x - y))[0], low = pire('low', -1), base = nuit.filter((x) => x.low >= 50).map((x) => x.baseAgl).filter(fini).sort((x, y) => x - y)[0], vis = pire('vis', 1), trous = nuit.filter((x) => !fini(x.low) || !fini(x.vis)).length;
        C.push(low == null ? 'Nuages bas non prévus, à vérifier' : `Nuages bas : ${Math.round(low)} % au plus${base != null ? `, base la plus basse vers ${nm(Math.round(base / 100) * 100)} ft sol` : low >= 50 ? ', base inconnue' : ''}`, vis == null ? 'Visibilité non prévue, à vérifier' : `Visibilité la plus faible : ${nm(Math.round(vis / 1000))} km`);
        if (trous) C.push(`Prévision incomplète sur ${trous} point${trous > 1 ? 's' : ''} de la route`); if (low >= 50) C.push('Ces nuages cachent la lune et ne se voient pas dans le noir.');
      }
      const ids = [...new Set([f.dep, f.arr, f.alt].filter((x) => A.aptByIcao[x]))], route = b.legs.flatMap((lg) => { const k = Math.max(1, Math.ceil(lg.dist / 5)); return Array.from({ length: k + 1 }, (_, i) => PV.destPt(lg.a, lg.tc, lg.dist * i / k)); });
      const autres = Object.keys((PV.vac() || {}).data || {}).filter((id) => !ids.includes(id) && A.aptByIcao[id] && PV.nuitAgreee(id)).map((id) => { const a = A.aptByIcao[id]; return [id, Math.min(...route.map((p) => PV.distNm(p[0], p[1], +a.la, +a.lo)))]; }).filter((x) => x[1] <= 25).sort((x, y) => x[1] - y[1]).slice(0, 5);
      const r = PV.finalRes(f.res, true), al = [...(f.pil ? PV.recentAlerts(b) : ['Expérience de nuit non vérifiée : pilote non indiqué dans la préparation.']), ...PV.nightAlerts(b).filter((x) => /apte au VFR/.test(x))].map((x) => (/^⛔/.test(x) ? `<b class="p-rouge">${esc(x.replace(/^⛔\s*/, ''))}</b>` : esc(x)));
      return `${trip.length > 1 ? `<h3 class="n-et">${esc(f.dep)} → ${esc(f.arr)}</h3>` : ''}${carte('La lumière', L(lum))}${carte('Les nuages pendant la nuit', L(C))}${carte('Tes terrains', L(ids.map((x) => li(x))))}${carte('Autres terrains agréés de nuit, à 25 NM au plus de la route', autres.length ? L(autres.map(([id, d]) => li(id, `, à ${Math.round(d)} NM`))) : `<p>${PV.vac() ? 'Aucun dans les cartes VAC du site.' : 'Cartes VAC non chargées.'}</p>`)}
        ${carte('Toi et l\'avion', L([...al, `Réserve finale de nuit comptée : ${r.min} min`, 'Une lampe portable autonome par membre d\'équipage, à portée de main']))}`;
    }).join('') + '<p class="p-mot">« Agréé » ne veut pas dire « allumé » : horaires, demande préalable et état du balisage se vérifient dans la VAC et les NOTAM. Lune calculée à 1° près environ, sans le relief.</p>';
  };
})();
