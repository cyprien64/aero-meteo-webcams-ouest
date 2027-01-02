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
    const az = (Math.atan2(Math.sin(H), Math.cos(H) * Math.sin(la * R) - Math.tan(dec) * Math.cos(la * R)) / R + 540) % 360;
    return { az, el: el - 0.95 * Math.cos(el * R), part: (1 - Math.cos(b) * Math.cos(l - soleil)) / 2 };   // 0,95° : la lune est proche, on la voit plus bas que depuis le centre de la Terre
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

  // ---------- trous noirs : morceaux de route de nuit sans aucune lampe au sol autour. Image faite par scripts/lumieres.py (mêmes nombres là-bas)
  const LU = { z: 8, x0: 124, y0: 85, n: 1536 }, SEUIL = 44, RAYON = 2, MINI = 4;   // SEUIL : clarté d'un village ; RAYON et MINI en NM
  const px = (la, lo) => { const N = 128 * 2 ** LU.z; return [(lo + 180) / 360 * N - LU.x0 * 128, (1 - Math.asinh(Math.tan(la * R)) / Math.PI) / 2 * N - LU.y0 * 128]; };
  // V : clartés de l'image ; rend true (une lampe à RAYON NM ou moins), false, ou null hors de l'image
  function eclaire(V, la, lo) {
    const [x, y] = px(la, lo), r = RAYON * 1852 / (40075017 * Math.cos(la * R) / (128 * 2 ** LU.z)); if (x < r || y < r || x >= LU.n - r || y >= LU.n - r) return null;
    for (let j = Math.ceil(y - r); j <= y + r; j++) for (let i = Math.ceil(x - r); i <= x + r; i++) if (V[j * LU.n + i] >= SEUIL && (i - x) ** 2 + (j - y) ** 2 <= r * r) return true; return false;
  }
  // P : [[NM depuis le départ, éclairé ?]…] dans l'ordre ; rend les morceaux sans lumière d'au moins MINI NM
  function trous(P) { const T = []; let a = null, z = null; [...P, [Infinity, true]].forEach(([m, e]) => { if (e === false) { if (a == null) a = m; z = m; } else { if (a != null && z - a >= MINI) T.push([a, z]); a = null; } }); return T; }
  console.assert((() => { const V = new Uint8Array(LU.n * LU.n), [x, y] = px(43.3, -.37); V[Math.round(y) * LU.n + Math.round(x)] = 240; return Math.round(x) === 478 && Math.round(y) === 1123 && eclaire(V, 43.3, -.37) === true && eclaire(V, 43.325, -.37) === true && eclaire(V, 43.36, -.37) === false && eclaire(V, 30, 0) === null; })()
    && trous([[0, true], [1, false], [3, false], [6, false], [7, true], [8, false], [10, false], [11, null], [12, false], [17, false]]).join('|') === '1,6|12,17' && !trous([]).length, 'trous noirs : lumières et morceaux');
  let imgP = null;
  const lampes = () => (imgP = imgP || new Promise((ok, non) => { const i = new Image(); i.onload = () => { const c = document.createElement('canvas'); c.width = c.height = LU.n; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(i, 0, 0); const d = g.getImageData(0, 0, LU.n, LU.n).data, V = new Uint8Array(LU.n * LU.n); for (let k = 0; k < V.length; k++) V[k] = d[k * 4]; ok(V); }; i.onerror = () => { imgP = null; non(new Error('carte des lumières')); }; i.src = 'data/lumieres.png'; }));
  // la nuit vue du ciel autour de la route : lampes en jaune, route en bleu, trous noirs en orange
  function dessin(c, V, b, P, T) {
    const Q = b.pts.map((p) => px(...p)), xs = Q.map((q) => q[0]), ys = Q.map((q) => q[1]), m = 14, W = Math.max(60, Math.max(...xs) - Math.min(...xs) + 2 * m), H = Math.max(W * .55, Math.min(W * 1.2, Math.max(...ys) - Math.min(...ys) + 2 * m)), w = Math.max(W, (Math.max(...ys) - Math.min(...ys) + 2 * m) / 1.2), x0 = Math.round((Math.min(...xs) + Math.max(...xs) - w) / 2), y0 = Math.round((Math.min(...ys) + Math.max(...ys) - H * w / W) / 2), h = Math.round(H * w / W), l = Math.round(w), k = 900 / l;
    const o = document.createElement('canvas'); o.width = l; o.height = h; const og = o.getContext('2d'), I = og.createImageData(l, h);
    for (let j = 0; j < h; j++) for (let i = 0; i < l; i++) { const X = x0 + i, Y = y0 + j, v = X < 0 || Y < 0 || X >= LU.n || Y >= LU.n ? 0 : V[Y * LU.n + X] / 240, n = (j * l + i) * 4; I.data.set([7 + 248 * v, 13 + 205 * v, 28 + 110 * v, 255], n); } og.putImageData(I, 0, 0);
    c.width = 900; c.height = Math.round(h * k); const g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(o, 0, 0, c.width, c.height); g.lineCap = g.lineJoin = 'round';
    const a = ([la, lo]) => { const [x, y] = px(la, lo); return [(x - x0) * k, (y - y0) * k]; }, trait = (L, coul, e) => { g.strokeStyle = coul; g.lineWidth = e; g.beginPath(); L.forEach((p, i) => g[i ? 'lineTo' : 'moveTo'](...a(p))); g.stroke(); };
    trait(b.pts, '#7FB2FF', 7); T.forEach(([u, v]) => trait(P.filter((x) => x.m >= u && x.m <= v).map((x) => x.p), '#FF9A3C', 13));
    g.font = '700 30px system-ui, sans-serif'; g.textAlign = 'center'; g.lineWidth = 7; g.strokeStyle = '#070D1C'; g.fillStyle = '#fff'; [[b.f.dep, b.pts[0]], [b.f.arr, b.pts[b.pts.length - 1]]].forEach(([n, p]) => { const [x, y] = a(p), X = Math.max(50, Math.min(850, x)), Y = y > 60 ? y - 22 : y + 46; g.strokeText(n, X, Y); g.fillText(n, X, Y); });
  }
  async function trousNoirs(z, trip) {
    const PV = A.prep; let V; try { V = await lampes(); } catch (e) { console.warn('trous noirs', e.message); if (z.isConnected) z.querySelectorAll('.n-trous').forEach((s) => { s.querySelector('p').textContent = 'Carte des lumières non chargée : vérifie le réseau, puis rouvre la fiche.'; }); return; }
    if (z.isConnected) trip.forEach((b, i) => {
      const s = z.querySelector(`.n-trous[data-n="${i}"]`), P = []; for (let m = 0; m <= b.totDist; m += .5) { const q = PV.routePosAt(b, m), n = PV.nightAt(q.at, ...q.p); P.push({ m, p: q.p, at: q.at, e: n && n.dark ? eclaire(V, ...q.p) : true, n: !!(n && n.dark) }); }
      const T = trous(P.map((x) => [x.m, x.e])), hors = P.some((x) => x.e === null), t = (m) => PV.utc(P[Math.round(m * 2)].at), tot = Math.round(T.reduce((x, [u, v]) => x + v - u, 0));
      s.innerHTML = `<h3>Les trous noirs</h3><p><b>${T.length ? `${T.length} partie${T.length > 1 ? 's' : ''} de la route sans lumière au sol, ${tot} NM en tout` : P.some((x) => x.n) ? 'Aucun grand trou noir sur la partie de nuit' : 'La route en vol est de jour'}</b></p><canvas class="n-carte" role="img" aria-label="Lumières au sol autour de la route${T.length ? ', trous noirs en orange' : ''}"></canvas><p class="n-leg"><span><i></i>Ta route</span>${T.length ? '<span><i class="n-tr"></i>Sans lumière au sol</span>' : ''}</p>
        ${T.length ? L2(T.map(([u, v]) => `<b>De ${t(u)} à ${t(v)}</b> : ${Math.round(v - u)} NM, de ${Math.round(u)} à ${Math.round(v)} NM du départ`)) + '<p>Là, le sol et l\'horizon peuvent disparaître : surveille l\'horizon artificiel et l\'altitude. Passer par les villes peut aider.</p>' : ''}${hors ? '<p class="p-att">Une partie de la route est hors de la carte des lumières : inconnue.</p>' : ''}
        <p class="p-mot">Un trou noir : aucune lampe à ${RAYON} NM de la route, sur ${MINI} NM ou plus. L'image date de 2016 : beaucoup de communes éteignent maintenant la nuit, il peut faire plus noir. Image : NASA, GIBS/ESDIS, Black Marble.</p>`;
      dessin(s.querySelector('canvas'), V, b, P, T);
    });
  }
  const L2 = (x) => `<ul class="u-l">${x.map((y) => `<li>${y}</li>`).join('')}</ul>`;

  window.AWW_nuit = (z, trip) => {
    const PV = A.prep, u = PV.utc, dirLune = (t, [la, lo]) => { const x = lune(t, la, lo), l = x.el < -0.8 && lever(t, la, lo); return phrase(x, l && u(l)); }, dit = (id) => ({ true: ['', 'agréé VFR de nuit'], limite: ['p-att', 'agréé VFR de nuit avec limitations, conditions dans la VAC'], false: ['p-rouge', 'non agréé VFR de nuit'], null: ['p-att', 'agrément de nuit non trouvé dans la VAC, à vérifier'] })[PV.nuitAgreee(id)];
    const carte = (t, h) => `<section class="p-carte"><h3>${t}</h3>${h}</section>`, L = (x) => `<ul class="u-l">${x.map((y) => `<li>${y}</li>`).join('')}</ul>`, li = (id, plus = '') => { const [c, t] = dit(id), n = (A.aptByIcao[id] || {}).name, v = PV.vacAt(id); return `<b>${esc(id)}</b>${n ? ` ${esc(n)}` : ''}${plus} : <span class="${c}">${t}</span>${lumieres(v).map((x) => `<br>VAC : « ${esc(x)} »`).join('')}${v && v.url ? ` <a href="${esc(v.url)}" target="_blank" rel="noopener">Carte VAC</a>` : ''}`; };
    z.innerHTML = trip.map((b, rang) => {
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
      const autres = Object.keys((PV.vac() || {}).data || {}).filter((id) => !ids.includes(id) && A.aptByIcao[id] && PV.nuitAgreee(id)).map((id) => { const a = A.aptByIcao[id]; return [id, Math.min(...route.map((p) => PV.distNm(p, [+a.la, +a.lo])))]; }).filter((x) => x[1] <= 25).sort((x, y) => x[1] - y[1]).slice(0, 5);
      const r = PV.finalRes(f.res, true), al = [...(f.pil ? PV.recentAlerts(b) : ['Expérience de nuit non vérifiée : pilote non indiqué dans la préparation.']), ...PV.nightAlerts(b).filter((x) => /apte au VFR/.test(x))].map((x) => (/^⛔/.test(x) ? `<b class="p-rouge">${esc(x.replace(/^⛔\s*/, ''))}</b>` : esc(x)));
      return `${trip.length > 1 ? `<h3 class="n-et">${esc(f.dep)} → ${esc(f.arr)}</h3>` : ''}${carte('La lumière', L(lum))}<section class="p-carte n-trous" data-n="${rang}"><h3>Les trous noirs</h3><p role="status">Lecture des lumières…</p></section>${carte('Les nuages pendant la nuit', L(C))}${carte('Tes terrains', L(ids.map((x) => li(x))))}${carte('Autres terrains agréés de nuit, à 25 NM au plus de la route', autres.length ? L(autres.map(([id, d]) => li(id, `, à ${Math.round(d)} NM`))) : `<p>${PV.vac() ? 'Aucun dans les cartes VAC du site.' : 'Cartes VAC non chargées.'}</p>`)}
        ${carte('Toi et l\'avion', L([...al, `Réserve finale de nuit comptée : ${r.min} min`, 'Une lampe portable autonome par membre d\'équipage, à portée de main']))}`;
    }).join('') + '<p class="p-mot">« Agréé » ne veut pas dire « allumé » : horaires, demande préalable et état du balisage se vérifient dans la VAC et les NOTAM. Lune calculée à 1° près environ, sans le relief.</p>'; trousNoirs(z, trip);
  };
  Object.assign(window.AWW_nuit, { lampes, eclaire, lune });   // lus par redesign/oeil.js et redesign/rdv.js
})();
