/* La minute après le décollage : panne moteur à 300, 500 et 1 000 ft, dans l'axe de la piste prévue, avec le vent prévu. Où se poser, vu d'en haut, puis en 3D (redesign/tdp.js, rejeu.lieu).
   Plané, champs, lignes électriques et règle « pas de demi-tour sous 500 ft » : redesign/piste3d.js. Le site ne connaît pas l'état des champs, et l'écran le dit. */
(function () {
  const A = window.AWW, PV = A && A.prep, K = window.AWW_kit, Q = window.AWW_piste3d; if (!PV || !Q) return;
  const { esc } = A, { KT, FT } = Q, R = Math.PI / 180, HAUTS = [300, 500, 1000], DEMI = 6000, nb = (x) => Math.round(x).toLocaleString('fr-FR'), nb50 = (x) => nb(Math.round(x / 50) * 50), kt = (x) => `${nb(Math.abs(x))} kt`;

  // ---------- calcul
  // distance depuis le début de la piste (m) où l'avion passe h ft : 50 ft à la distance de décollage, puis montée régulière. vz en ft/min, gs en kt
  const ou = (h, { tod, vz, gs }) => tod + Math.max(0, h - 50) / vz * 60 * Math.max(30, gs) * KT;
  // longueur de piste (m) qui reste à partir de 15 m de haut : 4 s pour réagir, descente volets sortis ou en glissade (finesse ramenée à 65 %, comme piste3d.js), négatif : plus assez de piste
  const reste = (x, h, { l, v, fin }) => l - x - 4 * v - Math.max(0, h * FT - 15) * fin * .65;
  const heure = (e) => { const h = Math.round((((e % 360) + 360) % 360) / 30) % 12; return h ? `à ${h} h` : 'droit devant'; };
  // montée : mesurée sur les vols suivis par GPS, sinon premier palier du manuel, sinon une hypothèse
  function montee(reg, ty) {
    const L = ((A.store.get('allure', {}).L) || []).filter((x) => x.reg === reg && x.mont > 100).map((x) => x.mont).sort((a, b) => a - b), t = (ty.climb || {}).table;
    return L.length ? { vz: L[L.length >> 1], txt: 'mesurée sur tes vols' } : t && t[1] && t[1][1] ? { vz: Math.round((t[1][0] - t[0][0]) / (t[1][1] - t[0][1]) / 10) * 10, txt: 'du manuel, à masse maximale' } : { vz: 500, txt: 'supposée : <b>à vérifier dans ton manuel</b>' };
  }
  console.assert((() => { const o = { tod: 400, vz: 600, gs: 70 }, p = { l: 2500, v: 38, fin: 9 };
    return ou(50, o) === 400 && Math.abs(ou(300, o) - 400 - 250 / 600 * 60 * 70 * KT) < 1 && ou(1000, o) > ou(500, o) && ou(300, { ...o, gs: 50 }) < ou(300, o) && Math.round(reste(900, 300, p)) === 1001 && reste(900, 1000, p) < 0 && reste(900, 300, p) - reste(1500, 300, p) === 600 && heure(-32) === 'à 11 h' && heure(10) === 'droit devant'; })(), 'décollage : montée, piste encore devant, direction');

  function etudie(s, { sol, L, elev, w, ty, tod, vz, vy, vf, fin, besoin }) {
    const u = [Math.sin(s.cap * R), Math.cos(s.cap * R)], tete = w ? w[1] * Math.cos((w[0] - s.cap) * R) : 0, vent = w ? [-Math.sin(w[0] * R) * w[1] * KT, -Math.cos(w[0] * R) * w[1] * KT] : [0, 0], m = { tod, vz, gs: vy - tete };
    return { tete, m, u, H: HAUTS.map((h) => {
      const x = ou(h, m), p = [s.a[0] + u[0] * x, s.a[1] + u[1] * x], z = elev * FT + h * FT, g = sol(...p), haut = z - g, o = { x: p[0], y: p[1], z, cap: s.cap, v: vf * KT, fin, vent };
      if (Number.isNaN(g) || haut < 30) return { h, x, p, bas: true, champs: [], pistes: [] };
      const r = Q.secours(o, L, sol, { hauteur: h <= 500 ? Math.min(haut, 499 * FT) : haut, pistes: s.toutes, piste: h > 500, besoin });
      return { h, x, p, champs: r.champs, pistes: r.pistes, reste: reste(x, h, { l: s.l, v: vf * KT, fin }) };
    }) };
  }
  const dir = (e, x, cap) => heure(Q.ecart(Q.cap(x.a[0] - e.p[0], x.a[1] - e.p[1]), cap)), loin = (e, x) => nb50(Math.hypot(x.a[0] - e.p[0], x.a[1] - e.p[1]));
  function phrase(e, s, besoin) {
    const x = e.champs[0], P = [], piste = e.reste >= 150; if (e.bas) return '<b>Relief trop proche dans l\'axe</b> : le calcul s\'arrête ici.';
    if (piste) P.push(`<b>La piste est encore devant toi</b> : environ ${nb50(e.reste)} m pour t'arrêter${besoin == null ? ', <b>longueur à vérifier</b>' : e.reste >= besoin ? ', assez pour ton avion' : ', <b>trop court pour ton avion</b>'}.`);
    if (x) P.push(`<b>${piste ? 'Sinon, ' : ''}${dir(e, x, s.cap).replace(/^./, (c) => (piste ? c : c.toUpperCase()))}, à ${loin(e, x)} m</b> : ${esc(x.f.txt)}, ${nb50(x.L)} m utiles${x.court ? ', <b>trop court</b>' : besoin == null ? ', <b>longueur à vérifier</b>' : ''}${x.face < -2 ? `, vent arrière ${kt(x.face)}` : ''}.`);
    else P.push(piste ? 'Aucun champ connu après la piste.' : '<b>Aucun champ connu devant toi</b>. Choisis l\'endroit le plus dégagé, droit devant.');
    if (e.pistes[0]) P.push(`Piste ${esc(e.pistes[0].nom)} à portée d'après le calcul, ${nb50(e.pistes[0].m / FT)} ft de marge : seulement si tu l'as travaillé avec ton instructeur.`);
    return P.join(' ');
  }
  // vu d'en haut, le décollage vers le haut de l'image
  function plan(s, r, L, flou) {
    const u = r.u, T = ([x, y]) => [(x - s.a[0]) * u[1] - (y - s.a[1]) * u[0], -((x - s.a[0]) * u[0] + (y - s.a[1]) * u[1])], q = (p) => T(p).map(Math.round).join(), fin = r.H[2].x + 1600, B = [-2200, -fin, 4400, fin + 500], bons = r.H.map((e) => e.champs[0]), dans = (f) => { const [x, y] = T(f.c); return Math.abs(x) < 2600 && y > -fin - 300 && y < 700; };
    return `<svg class="de-plan" viewBox="${B.map(Math.round).join(' ')}" role="img" aria-label="Plan vu d'en haut, décollage vers le haut">${L.filter(dans).map((f) => `<polygon class="de-f" points="${f.tour.map(q).join(' ')}"/>`).join('')}${[...new Set(bons.filter(Boolean))].map((x) => `<polygon class="${x.court || flou ? 'de-c' : 'de-b'}" points="${x.f.tour.map(q).join(' ')}"/>`).join('')}
      <path class="de-axe" d="M${q(s.a)}L0 ${-Math.round(fin)}"/><path class="de-p" d="M${q(s.a)}L${q(s.b)}"/>${r.H.map((e, i) => `${bons[i] ? `<path class="de-t" d="M${q(e.p)}L${q(bons[i].a)}"/>` : ''}<circle cx="${T(e.p)[0].toFixed(0)}" cy="${T(e.p)[1].toFixed(0)}" r="70"/><text x="130" y="${(T(e.p)[1] + 70).toFixed(0)}">${nb(e.h)} ft</text>`).join('')}</svg>`;
  }

  window.AWW_decolle = (z, trip) => {
    let mort = false; const b = trip[0], id = b.f.dep, a = A.aptByIcao[id], t = b.depInfo || {}, ty = b.f.T || {}, dit = (x, non) => { if (!mort) z.innerHTML = `<p class="p-vide" role="${non ? 'alert' : 'status'}">${x}</p>`; };
    (async () => {
      if (!a) { dit('Terrain de départ inconnu du site.', 1); return; } dit('Lecture du relief et des champs…');
      const P = ((await A.profils().catch(() => null)) || {})[id] || []; if (!P.length) { dit(`Le site ne connaît pas la position de la piste de ${esc(id)}. Regarde la carte VAC et la photo aérienne.`, 1); return; }
      const pl = Q.plan((P[0].a[0] + P[0].b[0]) / 2, (P[0].a[1] + P[0].b[1]) / 2), [g, ob] = await Promise.all([Q.lisGrille(pl, DEMI * 1.15), Q.obstacles(pl, DEMI)]), sol = Q.solDe([g]), L = await Q.champs(pl, DEMI, sol, ob.lignes, new Date(b.depT).getMonth() + 1); if (mort) return; if (Number.isNaN(sol(0, 0))) throw new Error('relief non chargé');
      const S = P.flatMap((r) => [[r.n[0], r.a, r.b], [r.n[1], r.b, r.a]].map(([nom, p, q]) => { const x = pl.va(...p), y = pl.va(...q); return { nom, a: x, b: y, l: Math.hypot(y[0] - x[0], y[1] - x[1]), cap: Q.cap(y[0] - x[0], y[1] - x[1]) }; })); S.forEach((s) => { s.toutes = S; });
      const qfu = t.rw && t.rw.best ? t.rw.best.qfu : null, pres = (s) => Math.abs(Q.ecart(s.cap, qfu + ((t.v || {}).var || 0))), w = t.wspd === 0 ? [0, 0] : t.wdir != null && t.wspd != null ? [t.wdir, t.wspd] : null, v = (x) => parseFloat((ty.speeds || {})[x]) || 0, vf = v('V finesse max') || 70, fin = ty.glide || 9, mo = montee(b.f.reg, ty), elev = t.elev != null ? t.elev : sol(0, 0) / FT, besoin = Q.besoin(ty, elev), tod = t.tod || 500, nuit = (PV.nightAt(b.depT, +a.la, +a.lo) || {}).dark;
      let s = qfu == null ? S[0] : S.find((x) => x.nom === t.nom) || S.slice().sort((x, y) => pres(x) - pres(y))[0], r;
      const dessine = (foyer) => {
        r = etudie(s, { sol, L, elev, w, ty, tod, vz: mo.vz, vy: v('Vy') || vf, vf, fin, besoin }); const e5 = r.H[1], x5 = e5.champs.find((x) => !x.court);
        z.innerHTML = `<div class="de-ch" role="group" aria-label="Piste de décollage">${S.map((x, i) => `<button type="button" class="p-bt" data-q="${i}" aria-pressed="${x === s}">Piste ${esc(x.nom)}</button>`).join('')}</div>
          ${nuit ? '<p class="p-alerte">Décollage de nuit : tu ne verras aucun de ces champs. Retiens les directions.</p>' : ''}
          <section class="p-carte"><p><b>${esc(id)}, piste ${esc(s.nom)}.</b> ${w ? (w[1] ? `Vent ${String(Math.round(w[0]) || 360).padStart(3, '0')}° ${kt(w[1])}${r.tete < -1 ? `, <b>arrière de ${kt(r.tete)}</b>` : ''}.` : 'Vent calme.') : '<b>Vent inconnu, non compté.</b>'}</p>${plan(s, r, L, besoin == null)}<p class="p-mot">Tu décolles vers le haut. ${besoin == null ? 'Orange : le meilleur champ à chaque hauteur, longueur à vérifier.' : 'Vert : le meilleur champ à chaque hauteur. Orange : trop court.'}</p></section>
          <section class="p-carte"><h3>Le moteur s'arrête</h3><ul class="de-l">${r.H.map((e, i) => `<li><h4>À ${nb(e.h)} ft</h4><p>${phrase(e, s, besoin)}</p>${e.bas ? '' : `<button type="button" class="p-bt" data-n="${i}" aria-label="Voir en 3D à ${nb(e.h)} ft">Voir en 3D</button>`}</li>`).join('')}</ul></section>
          <section class="p-carte"><h3>Dis-le avant de t'aligner</h3><p class="de-dit">« Panne avant 500 ft : je pousse, ${Math.round(vf)} kt, je me pose ${r.H[0].reste >= (besoin || 500) ? 'sur la piste qui reste, sinon ' : ''}${x5 ? `${dir(e5, x5, s.cap)}, dans le champ (${esc(x5.f.txt.split(',')[0])})` : 'droit devant, au plus dégagé'}. Pas de demi-tour. »</p></section>
          <section class="p-carte"><h3>À savoir</h3><ul class="u-l"><li><b>Le site ne connaît pas l'état des champs.</b> Les cultures sont celles déclarées une année passée. Clôtures, fossés, sol mou et bétail ne se voient pas ici : regarde en roulant et pendant tes vols.</li><li>Hauteurs au-dessus du terrain, montée dans l'axe. Si la VAC demande un virage après le décollage, les champs changent.</li><li>Montée ${nb(mo.vz)} ft/min, ${mo.txt}. Finesse ${String(fin).replace('.', ',')}${ty.glide ? '' : ' par défaut : <b>à vérifier dans ton manuel</b>'}. ${t.tod ? '' : '<b>Distance de décollage inconnue : 500 m comptés.</b>'}</li>${besoin == null ? '<li><b>Distance d\'atterrissage de cet avion inconnue</b> : champs d\'au moins 350 m, sans savoir s\'ils suffisent.</li>' : ''}<li>Les procédures de ton manuel et de ton instructeur passent avant.</li></ul></section>`;
        const f = foyer && z.querySelector(foyer); if (f) f.focus({ preventScroll: true });
      };
      z.addEventListener('click', (ev) => {
        const q = ev.target.closest('[data-q]'), n = ev.target.closest('[data-n]'); if (q) { s = S[+q.dataset.q]; dessine(`[data-q="${q.dataset.q}"]`); return; } if (!n) return;
        const e = r.H[+n.dataset.n], [la, lo] = pl.geo(...e.p), gs = Math.max(30, r.m.gs) * KT, x0 = r.m.tod, pts = [];
        for (let d = x0; d <= r.H[2].x + 600; d += gs) pts.push(d); const h = (d) => elev + 50 + (d - x0) * r.m.vz / (gs * 60);
        K.ouvre('rejeu', { lieu: { la, lo, nom: `Décollage piste ${s.nom}, panne à ${nb(e.h)} ft` }, bas: e.h <= 500, type: ty, fin, vf, vent: w, t: +b.depT, pistes: e.h > 500 ? S.map((x) => { const d = (p) => [p[0] - e.p[0], p[1] - e.p[1]]; return { nom: `${id} ${x.nom}`, a: d(x.a), b: d(x.b), cap: x.cap }; }) : [],
          T: [{ P: pts.map((d) => [(d - e.x) / gs, r.u[1] * (d - e.x), r.u[0] * (d - e.x), h(d), r.m.gs]), n: 'décollage', t: +b.depT }] });
      });
      dessine();
    })().catch((e) => { console.warn('minute après le décollage', e.message); dit('Champs et relief non chargés : ce n\'est pas une absence de champ. Vérifie le réseau, puis rouvre cet écran.', 1); });
    return () => { mort = true; };
  };
})();
