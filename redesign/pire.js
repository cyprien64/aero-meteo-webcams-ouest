/* La panne au pire moment : sur la trace GPS d'un vol fait, cherche où une panne moteur aurait laissé le moins de choix, loin des terrains de départ et d'arrivée.
   D'abord un tri sur toute la trace (hauteur, terrain à portée), puis les champs de l'IGN autour des quatre endroits les plus serrés (redesign/piste3d.js). La vue en 3D est celle du tour de piste (redesign/tdp.js, rejeu.lieu). */
(function () {
  const A = window.AWW, K = window.AWW_kit, Q = window.AWW_piste3d, G3 = window.AWW_3d; if (!A || !K || !Q || !G3 || !window.AWW_apres) return;
  const { esc } = A, { KT, FT } = Q, R = Math.PI / 180, NM = 1852, fini = Number.isFinite, LOIN = 2.5, MARGE = 500, CHAMPS = 7000;
  const nm = (a, b) => A.distKm(+a.la, +a.lo, +b.la, +b.lo) / 1.852, med = (L) => L.slice().sort((a, b) => a - b)[L.length >> 1];

  // ---------- calculs
  // décalage de l'altitude GPS : au roulage, près d'un terrain dont l'altitude est connue (ft), null sans roulage. T : [{ la, lo, el }]
  function calage(pts, T) { const E = pts.filter((p) => p.alt != null && p.gs < 25).map((p) => { const t = T.find((x) => nm(x, p) < 1.5); return t ? p.alt - t.el : null; }).filter((x) => x != null); return E.length >= 3 ? med(E) : null; }
  /* tri de la trace. sol(p) : altitude du relief (ft) ou null ; o : { fin, biais, T : [{ id, la, lo, el }] terrains, sauf : ceux d'où l'on part et où l'on se pose (pas de panne cherchée à moins de 2,5 NM) }
     vent(p) : [d'où, kt] prévu ou null, vf : vitesse de plané (kt). Relief entre l'avion et le terrain non compté.
     rend les endroits les plus serrés d'abord : sans terrain à portée, puis le plus petit rayon ; espacés de 3 NM au moins */
  function serres(pts, sol, o, max = 4) {
    // part de la vitesse gardée au sol en planant de p vers x avec le vent prévu (1 sans vent, 0 si le vent est trop fort)
    const aide = (p, x) => { const w = o.vent && o.vent(p); if (!w) return 1; const a = (w[0] + 180 - Q.cap((x.lo - p.lo) * Math.cos(p.la * R), x.la - p.la)) * R, t = Math.abs(w[1] * Math.sin(a)); return t >= o.vf ? 0 : Math.max(0, (Math.sqrt(o.vf * o.vf - t * t) + w[1] * Math.cos(a)) / o.vf); };
    const C = []; let der = -1e9;
    pts.forEach((p, i) => {
      if (p.alt == null || p.gs < 45 || p.t - der < 15000 || !i || i === pts.length - 1) return; const s = sol(p); if (s == null) return; const alt = p.alt - o.biais, h = alt - s; if (h < 200 || o.sauf.some((x) => nm(x, p) < LOIN)) return; der = p.t;
      const t = o.T.map((x) => ({ x, d: nm(x, p), r: (alt - Math.max(x.el, s) - MARGE) * o.fin / 6076 * aide(p, x) })).filter((x) => x.r > x.d).sort((a, b) => (b.r - b.d) - (a.r - a.d))[0];
      C.push({ i, p, alt, h, sol: s, rayon: h * o.fin / 6076, terrain: t ? t.x.id : null });
    });
    const out = []; C.sort((a, b) => !!a.terrain - !!b.terrain || a.rayon - b.rayon).forEach((c) => { if (out.length < max && out.every((x) => nm(x.p, c.p) >= 3)) out.push(c); }); return { L: out, n: C.length, sans: C.filter((c) => !c.terrain).length };
  }
  // ce que l'endroit offrait : pistes à portée, champs assez longs ; le moins bon d'abord
  // longueur nécessaire inconnue : les champs sont comptés, mais l'écran les dit « à vérifier »
  const choix = (r) => ({ p: new Set(r.pistes.map((x) => x.id)).size, c: r.champs.filter((x) => !x.court && x.f.rang < 2).length, k: r.champs.length }), pire = (a, b) => a.v.p - b.v.p || a.v.c - b.v.c || a.v.k - b.v.k || a.h - b.h;
  console.assert((() => {
    const P = (n, alt) => Array.from({ length: n }, (_, i) => ({ t: i * 20000, la: 43 + i * .01, lo: 0, alt: typeof alt === 'function' ? alt(i) : alt, gs: 100 })), T = [{ id: 'DDDD', la: 43, lo: 0, el: 300 }, { id: 'MMMM', la: 43.55, lo: 0, el: 300 }], o = { fin: 9, biais: 100, T, sauf: [T[0]] };
    const r = serres(P(60, (i) => (i === 20 ? 1600 : 3100)), () => 500, o), roule = [0, 1, 2].map((i) => ({ t: i, la: 43, lo: 0, alt: 420, gs: 8 }));
    const loin = { ...o, sauf: [], T: [{ id: 'NNNN', la: 43 + 4 / 60, lo: 0, el: 500 }], vf: 70 }, v = (w) => serres([0, 1, 2].map((i) => ({ t: i * 20000, la: 43, lo: i * 1e-4, alt: 4300, gs: 100 })), () => 500, { ...loin, vent: () => w }).L[0].terrain;
    return v(null) === 'NNNN' && v([360, 25]) === null && v([360, 75]) === null && v([180, 25]) === 'NNNN' && calage(roule, T) === 120 && calage(roule.slice(1), T) === null && r.L[0].i === 20 && r.L[0].h === 1000 && Math.abs(r.L[0].rayon - 1.48) < .01 && !r.L[0].terrain && r.L.every((x) => nm(x.p, T[0]) >= LOIN) && r.L.length === 4 && r.sans < r.n && !serres(P(60, 3100), () => null, o).n
      && [{ v: { p: 1, c: 0, k: 0 }, h: 1 }, { v: { p: 0, c: 2, k: 2 }, h: 9 }, { v: { p: 0, c: 0, k: 1 }, h: 9 }].sort(pire)[0].v.k === 1;
  })(), 'panne au pire moment : calage, tri, terrains écartés, moins bon choix');

  // relief de toute la trace : tuiles mondiales, environ 200 m par point
  async function reliefDe(pts) {
    const Z = 11, N = 64, M = new Map(), cle = (p) => [Math.floor(G3.tx(p.lo, Z)), Math.floor(G3.ty(p.la, Z))], B = [...new Set(pts.map((p) => cle(p).join('/')))]; let n = 0;
    const un = async () => { while (B.length) { const k = B.shift(), [x, y] = k.split('/').map(Number); try { M.set(k, await G3.lisTuile(Z, x, y, N)); n++; } catch (e) { console.warn('relief', e.message); } } }; await Promise.all([un(), un(), un(), un()]); if (!n) throw new Error('relief non chargé');
    return (p) => { const [x, y] = cle(p), t = M.get(`${x}/${y}`); if (!t) return null; const v = t[Math.min(N - 1, Math.floor((G3.ty(p.la, Z) - y) * N)) * N + Math.min(N - 1, Math.floor((G3.tx(p.lo, Z) - x) * N))]; return fini(v) ? Math.max(0, v) / FT : null; };
  }
  const typeDe = (reg) => (window.AIRCRAFT_TYPES || {})[((window.AIRCRAFT || []).find((q) => q.reg === reg) || {}).type] || {};
  // vent prévu à la préparation, sur la branche la plus proche de p ; null : inconnu
  function ventDe(route, p) { let b = null; (route || []).forEach((e) => (e.legs || []).forEach((l) => { if (!l.vent || !Array.isArray(l.a) || !Array.isArray(l.b)) return; for (const f of [0, .25, .5, .75, 1]) { const d = nm({ la: l.a[0] + (l.b[0] - l.a[0]) * f, lo: l.a[1] + (l.b[1] - l.a[1]) * f }, p); if (!b || d < b.d) b = { d, v: l.vent }; } })); return b && b.d < 25 && fini(+b.v.dir) && fini(+b.v.spd) ? [+b.v.dir, +b.v.spd] : null; }
  const capDe = (pts, i) => { const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)]; return Q.cap((b.lo - a.lo) * Math.cos(a.la * R), b.la - a.la); };
  // pistes des terrains voisins, dans les deux sens, en mètres autour de l'endroit
  const pistesDe = (profils, pl, p) => Object.entries(profils).flatMap(([id, L]) => (L.length && nm({ la: L[0].a[0], lo: L[0].a[1] }, p) < 8 ? L.flatMap((r) => { const a = pl.va(...r.a), b = pl.va(...r.b), n = r.n || ['', '']; return [[a, b, n[0]], [b, a, n[1]]].map(([x, y, q]) => ({ id, nom: `${id} ${q || ''}`.trim(), a: x, b: y, cap: Q.cap(y[0] - x[0], y[1] - x[1]) })); }) : []));

  async function etudie(c, pts, o) {
    const pl = Q.plan(c.p.la, c.p.lo), demi = Math.max(2500, Math.min(CHAMPS, (c.rayon * 1.25 + .7) * NM)), g = await Q.lisGrille(pl, demi * 1.15), sol = Q.solDe([g]), s = sol(0, 0); if (Number.isNaN(s)) throw new Error('relief local');
    const ob = await Q.obstacles(pl, demi), L = await Q.champs(pl, demi, sol, ob.lignes, new Date(c.p.t).getMonth() + 1), w = ventDe(o.route, c.p), pistes = pistesDe(o.profils, pl, c.p), h = c.alt * FT - s, besoin = Q.besoin(o.T, s / FT);
    const ici = (plus) => Q.secours({ x: 0, y: 0, z: (c.alt + plus) * FT, cap: capDe(pts, c.i), v: o.vf * KT, fin: o.fin, vent: w ? [-Math.sin(w[0] * R) * w[1] * KT, -Math.cos(w[0] * R) * w[1] * KT] : [0, 0] }, L, sol, { hauteur: h + plus * FT, pistes, piste: true, besoin });
    return { ...c, h: h / FT, w, v: choix(ici(0)), plus: choix(ici(500)), connus: L.length, pistes, flou: besoin == null };
  }

  // ---------- écran
  const heure = (t) => new Date(t).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }), ou = (p) => { const a = A.APTS.map((x) => ({ x, d: nm(x, p) })).sort((x, y) => x.d - y.d)[0]; if (!a) return ''; const c = Q.cap((p.lo - a.x.lo) * Math.cos(p.la * R), p.la - a.x.la); return `à ${Math.round(a.d)} NM ${['au nord', 'au nord-est', 'à l\'est', 'au sud-est', 'au sud', 'au sud-ouest', 'à l\'ouest', 'au nord-ouest'][Math.round(c / 45) % 8]} de ${a.x.name}`; };
  const offre = (v, flou) => `${v.p ? `${v.p} terrain${v.p > 1 ? 's' : ''} et ` : ''}${v.c ? `${v.c} champ${v.c > 1 ? 's' : ''}${flou ? ' de longueur à vérifier' : ''}` : v.p ? 'aucun champ' : v.k ? `aucun bon champ, ${v.k} court${v.k > 1 ? 's' : ''} ou à culture haute` : 'aucun champ connu'}`;
  window.AWW_pire = async (z, vol) => {
    let mort = false; const dit = (t, non) => { if (!mort) z.innerHTML = `<p class="p-vide" role="${non ? 'alert' : 'status'}">${t}</p>`; };
    (async () => {
      dit('Lecture de la trace et du relief…'); const pts = window.AWW_apres.analyse(vol).pts, route = vol.route || []; if (pts.filter((p) => p.alt != null && p.gs > 45).length < 10) { dit('Trace trop courte, ou sans altitude : rien à étudier.', 1); return; }
      const ty = typeDe((route[0] || {}).reg), fin = (route[0] || {}).fin || ty.glide || 9, vf = (route[0] || {}).vf || +(ty.speeds || {})['V finesse max'] || 70, sur = !!((route[0] || {}).fin || ty.glide), profils = (await A.profils().catch(() => ({}))) || {};
      const T = A.APTS.filter((a) => a.la != null && fini(+a.elev)).map((a) => ({ id: a.icao, la: +a.la, lo: +a.lo, el: +a.elev })).filter((a) => pts.some((p, i) => i % 10 === 0 && nm(a, p) < 20)), biais = calage(pts, T), lents = pts.filter((p) => p.gs < 45), sauf = T.filter((a) => lents.some((p) => nm(a, p) < 1.5)), sol = await reliefDe(pts); if (mort) return;
      const r = serres(pts, sol, { fin, vf, biais: biais || 0, T, sauf, vent: (p) => ventDe(route, p) }); if (!r.L.length) { dit('Tu es resté près de tes terrains : rien à chercher ailleurs. Pour la panne au décollage, ouvre « Tour de piste en 3D », puis « Panne ».'); return; }
      dit(`${r.L.length} endroits serrés trouvés. Lecture des champs…`); const E0 = await Promise.all(r.L.map((c) => etudie(c, pts, { route, profils, fin, vf, T: ty }).catch((e) => { console.warn('panne au pire moment', e.message); return null; }))), E = E0.filter(Boolean).sort(pire), rate = E0.length - E.length; if (mort) return; if (!E.length) { dit('Champs et relief non chargés : vérifie le réseau, puis rouvre cet écran.', 1); return; }
      const e0 = E[0], gain = (e) => (e.plus.p > e.v.p || e.plus.c > e.v.c ? `500 ft plus haut, tu avais ${offre(e.plus, e.flou)}.` : '500 ft de plus n\'auraient rien changé : c\'est l\'endroit qui est difficile.');
      z.innerHTML = `<section class="p-carte pi-un"><h3>À ${heure(e0.p.t)}, ${esc(ou(e0.p))}</h3><div class="l-faits"><p><b>${Math.round(e0.h / 50) * 50}</b><span>ft au-dessus du sol</span></p><p><b>${e0.v.p + e0.v.c}</b><span>${e0.flou ? 'à portée, longueur à vérifier' : `endroit${e0.v.p + e0.v.c > 1 ? 's' : ''} où te poser`}</span></p><p><b>${e0.plus.p + e0.plus.c}</b><span>avec 500 ft de plus</span></p></div><p><b>${offre(e0.v, e0.flou)[0].toUpperCase() + offre(e0.v, e0.flou).slice(1)} à portée.</b> ${gain(e0)}</p>${e0.flou ? '<p class="pi-at"><b>Distance d\'atterrissage de cet avion inconnue.</b> Le site compte les champs d\'au moins 350 m, sans savoir s\'ils suffisent : regarde ton manuel.</p>' : ''}${rate ? `<p class="pi-at"><b>${rate} autre${rate > 1 ? 's' : ''} endroit${rate > 1 ? 's' : ''} non étudié${rate > 1 ? 's' : ''}</b>, faute de réseau : le pire moment est peut-être là. Rouvre cet écran pour réessayer.</p>` : ''}${e0.connus ? '' : '<p><b>L\'IGN ne connaît aucune parcelle ici : ville, forêt, montagne ou mer.</b></p>'}<div class="p-actes"><button type="button" class="p-bt p-fort" data-n="0">Voir en 3D</button></div></section>
        ${E.length > 1 ? `<section class="p-carte"><h3>Les autres moments serrés</h3><ul class="pi-l">${E.slice(1).map((e, i) => `<li><b>${heure(e.p.t)}, ${esc(ou(e.p))}</b><span>${Math.round(e.h / 50) * 50} ft au-dessus du sol : ${offre(e.v, e.flou)}. ${gain(e)}</span><button type="button" class="p-bt" data-n="${i + 1}">Voir en 3D</button></li>`).join('')}</ul></section>` : ''}
        <section class="p-carte"><h3>Sur tout le vol</h3><p>${r.sans ? `Loin de tes terrains, tu as passé ${Math.round(r.sans / r.n * 100)} % du temps sans aérodrome à portée de plané.` : 'Loin de tes terrains, le calcul trouve un aérodrome à portée de plané à chaque point étudié.'} ${route.some((b) => (b.legs || []).some((l) => l.vent)) ? 'Vent prévu compté.' : '<b>Vent inconnu, non compté.</b>'} Le relief entre l\'avion et le terrain n\'est pas compté.</p></section>
        <section class="p-carte"><h3>À savoir</h3><ul class="u-l"><li>Le décollage et l'atterrissage sont à part : près du sol, il n'y a que devant toi. Entraîne-toi avec « Tour de piste en 3D », « Panne ».</li><li>Finesse ${String(fin).replace('.', ',')}${sur ? ', celle de ta fiche avion' : ' par défaut : <b>à vérifier dans ton manuel</b>'}. ${e0.w ? `Vent prévu compté : ${Math.round(e0.w[0])}° ${Math.round(e0.w[1])} kt.` : '<b>Vent inconnu : calcul sans vent.</b>'}</li><li>${biais == null ? '<b>Altitude du GPS non vérifiée</b> : le roulage n\'a pas été enregistré. Elle peut être fausse de 100 ft ou plus.' : 'Altitude du GPS calée sur ton roulage.'}</li><li>Les champs viennent des cultures déclarées une année passée. Clôtures, fossés, sol mou et bétail ne se voient pas ici.</li><li>C'est pour apprendre après le vol, jamais pour choisir un champ en vol.</li></ul></section>`;
      z.addEventListener('click', (ev) => {
        const b = ev.target.closest('[data-n]'); if (!b) return; const e = E[+b.dataset.n], k = Math.cos(e.p.la * R) * 111194.9;
        const P = pts.filter((p) => Math.abs(p.t - e.p.t) <= 90000 && p.alt != null).map((p) => [(p.t - e.p.t) / 1000, (p.la - e.p.la) * 111194.9, (p.lo - e.p.lo) * k, p.alt - (biais || 0), p.gs]);
        K.ouvre('rejeu', { lieu: { la: e.p.la, lo: e.p.lo, nom: `${heure(e.p.t)}, ${ou(e.p)}` }, type: ty, fin, vf, vent: e.w, t: e.p.t, pistes: e.pistes, T: [{ P, n: 'ton vol', t: e.p.t }] });
      });
    })().catch((e) => { console.error('écran panne au pire moment', e); dit('Calcul impossible : vérifie le réseau, puis rouvre cet écran.', 1); });
    return () => { mort = true; };
  };
  window.AWW_pire.serres = serres;
})();
