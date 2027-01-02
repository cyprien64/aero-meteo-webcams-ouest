/* Mes atterrissages : chaque approche retrouvée dans la trace GPS d'un vol (pente, vitesse sol, écart à l'axe, toucher estimé), superposée aux autres, et la course entre deux tours de piste. La 3D est dans redesign/tdp.js (`rejeu`).
   Des faits avec leur marge, jamais une note. Tout reste sur l'appareil (aww.atterr). L'altitude du GPS est calée sur le roulage du même vol ; sans roulage, c'est dit. */
(function () {
  const A = window.AWW, K = window.AWW_kit; if (!A || !K) return;
  const { esc, store } = A, R = Math.PI / 180, MT = 111194.9, FT = .3048, CLE = 'atterr', AVEC_TRACE = 80, MAXI = 600, fini = Number.isFinite;
  const ecart = (a, b) => ((a - b + 540) % 360) - 180, med = (L) => { const S = L.slice().sort((a, b) => a - b); return S.length ? S[S.length >> 1] : null; }, moy = (L) => L.reduce((s, v) => s + v, 0) / L.length, vg = (v, n = 1) => v.toFixed(n).replace('.', ',');

  // ---------- calculs : aucun affichage. Repère d'un sens de piste : s mètres depuis le seuil (négatif avant), w mètres à droite de l'axe
  // sens : { nom, t: [la, lo] du seuil, c: cap vrai, l: longueur après le seuil, z: altitude du seuil (ft) }
  function sensDe(pistes, elev, dist = []) {
    return pistes.flatMap((r) => [[r.n[0], r.a, r.b, r.z && r.z[0]], [r.n[1], r.b, r.a, r.z && r.z[r.z.length - 1]]].map(([nom, a, b, z]) => {
      const k = Math.cos(a[0] * R), y = (b[0] - a[0]) * MT, x = (b[1] - a[1]) * MT * k, l = Math.hypot(x, y), d = dist.find((q) => q[0] === nom), dec = d && d[5] && d[5] < l ? l - d[5] : 0;   // seuil décalé, écrit sur la VAC
      return { nom, t: [a[0] + (b[0] - a[0]) * dec / l, a[1] + (b[1] - a[1]) * dec / l], c: (Math.atan2(x, y) / R + 360) % 360, l: l - dec, z: fini(z) ? z / FT : elev };
    }));
  }
  const repere = (S) => { const k = Math.cos(S.t[0] * R), u = [Math.sin(S.c * R), Math.cos(S.c * R)]; return (p) => { const x = (p.lo - S.t[1]) * MT * k, y = (p.la - S.t[0]) * MT; return [x * u[0] + y * u[1], x * u[1] - y * u[0]]; }; };
  /* approches de la trace sur ces sens de piste. pts : [{ t, la, lo, alt (ft ou null), gs }] ; rend, dans l'ordre : { t passage du seuil, S, i premier point après, k : 'complet' | 'touche' | 'passage', cale, P : [[s depuis le seuil, s, w, hauteur ft, kt]…], c : durée du tour de piste entier (s), de seuil à seuil, sinon 0, m : mesures } */
  function approches(pts, sens) {
    const V = [];
    for (const S of sens) {
      const F = repere(S), q = pts.map(F);
      for (let i = 1; i < pts.length; i++) {
        const a = q[i - 1], b = q[i], dt = pts[i].t - pts[i - 1].t; if (!(a[0] < 0 && b[0] >= 0) || dt > 20000 || dt <= 0) continue;
        const f = -a[0] / (b[0] - a[0]), w = a[1] + (b[1] - a[1]) * f, cap = Math.atan2(b[1] - a[1], b[0] - a[0]) / R, gs = pts[i - 1].gs + (pts[i].gs - pts[i - 1].gs) * f;
        const fin = []; for (let j = i - 1; j >= 0 && pts[j + 1].t - pts[j].t <= 20000 && q[j][0] > -3000 && q[j][0] < q[j + 1][0]; j--) if (Math.abs(q[j][1]) < 250) fin.unshift(j);
        if (Math.abs(w) > 120 || Math.abs(cap) > 25 || gs < 35 || fin.length < 3 || q[fin[0]][0] > -500) continue;   // le décollage part de la piste : pas de finale avant lui
        V.push({ S, q, i, w, fin, t: pts[i - 1].t + dt * f });
      }
    }
    V.sort((a, b) => a.t - b.t || Math.abs(a.w) - Math.abs(b.w)); const L = V.filter((v, i) => !i || v.t - V[i - 1].t > 15000 || v.S.nom === V[i - 1].S.nom);   // pistes parallèles : la plus proche de l'axe
    return L.map((v, n) => {
      const { S, q, i, fin } = v, der = L[n - 1];
      // calage : altitude lue en roulant à moins de 2 km du seuil, le plus près possible dans le temps
      const sol = pts.map((p, j) => [p, q[j]]).filter(([p, c]) => p.alt != null && p.gs < 25 && Math.hypot(...c) < S.l + 2000).sort((a, b) => Math.abs(a[0].t - v.t) - Math.abs(b[0].t - v.t)).slice(0, 12), cale = sol.length >= 3, biais = cale ? med(sol.map(([p]) => p.alt)) - S.z : 0;
      const h = (p) => (p.alt == null ? null : p.alt - biais - S.z), vf = med(fin.filter((j) => q[j][0] > -1500).map((j) => pts[j].gs)) ?? pts[i].gs;
      let j = i, k = 'passage', vmin = Infinity; for (; j < pts.length && pts[j].t - v.t < 120000 && q[j][0] < S.l + 200; j++) { vmin = Math.min(vmin, pts[j].gs); if (pts[j].gs < 30) { k = 'complet'; j++; break; } }
      const bas = pts.slice(i, j).map(h).filter((x) => x != null); if (k === 'passage' && (vmin < .82 * vf || (cale && bas.length && Math.min(...bas) < 15))) k = 'touche';
      // tour de piste : le passage d'avant est sur le même sens, moins d'un quart d'heure plus tôt, sans s'éloigner
      const tour = der && der.S.nom === S.nom && v.t - der.t < 9e5 && q.slice(der.i, i).every((c) => Math.hypot(...c) < 9000) && !pts.slice(der.i, i).some((p, x) => x && p.t - pts[der.i + x - 1].t > 20000), de = tour ? der.i : fin[0];
      const P = pts.slice(de, j).map((p, x) => { const y = h(p); return [Math.round((p.t - v.t) / 100) / 10, Math.round(q[de + x][0]), Math.round(q[de + x][1]), y == null ? null : Math.round(y), p.gs]; });
      return { t: Math.round(v.t), S, k, cale, c: tour ? Math.round((v.t - der.t) / 100) / 10 : 0, P, m: mesures(P, k, cale) };
    });
  }
  // h = a + b·s par moindres carrés
  const droite = (L) => { const ms = moy(L.map((p) => p[0])), mh = moy(L.map((p) => p[1])), v = L.reduce((s, p) => s + (p[0] - ms) ** 2, 0), b = L.reduce((s, p) => s + (p[0] - ms) * (p[1] - mh), 0) / v, a = mh - b * ms; return { a, b, e: Math.sqrt(moy(L.map((p) => (p[1] - a - b * p[0]) ** 2))) }; };
  function mesures(P, k, cale) {
    const i0 = P.findIndex((p) => p[0] >= 0), ap = []; for (let j = i0 - 1; j >= 0 && P[j][1] > -2800 && P[j][1] < P[j + 1][1] && Math.abs(P[j][2]) < 250; j--) ap.unshift(P[j]);
    const D = ap.filter((p) => p[1] < -150 && p[3] != null).map((p) => [p[1], p[3] * FT]), fin = ap.filter((p) => p[1] > -1500), r = D.length >= 4 && D[D.length - 1][0] - D[0][0] >= 700 ? droite(D) : null, m = {};
    if (r && r.b < 0) { m.pente = +(-r.b * 100).toFixed(1); m.ond = Math.round(r.e / FT); }   // ond : écart moyen à une descente droite (ft)
    if (fin.length) { m.v = Math.round(moy(fin.map((p) => p[4]))); m.dv = Math.max(...fin.map((p) => p[4])) - Math.min(...fin.map((p) => p[4])); m.w = Math.round(moy(fin.map((p) => Math.abs(p[2])))); }
    m.lf = -Math.round((ap[0] || [0, 0])[1]);
    if (k !== 'passage' && cale) { for (let j = Math.max(1, i0); j < P.length; j++) { const a = P[j - 1], b = P[j]; if (a[3] == null || b[3] == null || b[3] > 10) continue; const f = a[3] > 10 ? (a[3] - 10) / (a[3] - b[3]) : 0, s = a[1] + (b[1] - a[1]) * f; if (s > -100) { m.td = Math.max(0, Math.round(s / 50) * 50); m.tde = Math.max(200, Math.ceil((b[1] - a[1]) / 50) * 50); } break; } }
    return m;
  }
  // le tour lui-même : largeur et hauteur de la vent arrière. Branche parcourue à l'envers de la piste, loin de l'axe
  function tourDe(P) {
    const va = P.filter((p, j) => j && p[1] - P[j - 1][1] < -Math.abs(p[2] - P[j - 1][2]) && Math.abs(p[2]) > 300), H = va.slice(Math.floor(va.length * .2), Math.ceil(va.length * .8)).map((p) => p[3]).filter((v) => v != null), l = med(va.map((p) => Math.abs(p[2])));
    return { l, h: med(H), dh: H.length > 2 ? Math.max(...H) - Math.min(...H) : null, loin: -Math.min(...P.map((p) => p[1])) };
  }
  console.assert((() => {
    // piste vers le nord, 1 000 m, seuil à 500 ft, GPS 60 ft trop haut ; finale à 5 %, 60 kt (31 m/s) ; un toucher, un tour main gauche à 1 000 m, un arrêt
    const S = sensDe([{ n: ['36', '18'], a: [43, 0], b: [43 + 1000 / MT, 0], z: [152.4, 152.4] }], 0), k = Math.cos(43 * R), pts = [], p = (t, x, y, h, gs) => pts.push({ t: t * 1000, la: 43 + y / MT, lo: x / MT / k, alt: 560 + h, gs });
    for (let i = 0; i < 5; i++) p(i * 5, 30, 20, 0, 5); let t = 100; for (let s = -2790; s < 300; s += 155, t += 5) p(t, 8, s, Math.max(0, (150 - s) * .05 / FT), 60); for (let s = 300; s < 1800; s += 155, t += 5) p(t, 0, s, Math.max(0, s - 700), 48);
    for (let x = 0; x > -1000; x -= 155, t += 5) p(t, x, 1800, 1000, 80); for (let s = 1800; s > -2000; s -= 155, t += 5) p(t, -1000, s, 1000, 80); for (let x = -1000; x < 0; x += 155, t += 5) p(t, x, -2000, 700, 70); for (let s = -2000; s < 300; s += 155, t += 5) p(t, -5, s, Math.max(0, (100 - s) * .05 / FT), 60); for (let i = 0; i < 6; i++, t += 5) p(t, 0, 320 + i * 20, 0, 10);
    const L = approches(pts, S), [a, b] = L, c = b && tourDe(b.P);
    return L.length === 2 && a.S.nom === '36' && a.k === 'touche' && !a.c && a.cale && Math.abs(a.m.pente - 5) < .2 && a.m.v === 60 && a.m.w === 8 && a.m.td >= 50 && a.m.td <= 250 && b.k === 'complet' && b.c > 200 && c.l === 1000 && c.h === 1000 && c.dh === 0 && c.loin > 1900
      && approches(pts.slice(0, 5), S).length === 0 && mesures(a.P.map((q) => [q[0], q[1], q[2], null, q[4]]), 'touche', false).pente === undefined;
  })(), 'atterrissages : toucher, arrêt, tour de piste, pente, calage, décollage ignoré');

  // ---------- mémoire : une ligne par approche ; la trace des plus anciennes est retirée, leurs chiffres restent
  const lus = () => store.get(CLE, { vols: [], L: [] }), range = (L) => { const S = L.slice().sort((a, b) => a.t - b.t).slice(-MAXI), n = S.length - AVEC_TRACE; return S.map((x, i) => (i < n && x.P ? { ...x, P: null } : x)); };
  async function note() {   // lit les vols gardés par « Après le vol » que l'écran n'a pas encore vus
    const d = lus(), neufs = window.AWW_apres.vols().filter((v) => v && v.id && !d.vols.includes(v.id)); if (!neufs.length) return d.L;
    const [profils, vac] = await Promise.all([A.profils(), A.getLive('vac.json').then((x) => x.data || {}, () => ({}))]); if (!Object.keys(profils).length) throw new Error('pistes non chargées');
    const L = [], vols = [];
    for (const v of neufs) {
      const pts = window.AWW_apres.analyse(v.vol).pts; vols.push(v.id);
      for (const id of Object.keys(profils)) { if (!profils[id].length) continue; const a = profils[id][0].a; if (!pts.some((p) => Math.abs(p.la - a[0]) < .04 && Math.abs(p.lo - a[1]) < .05)) continue; const ap = A.aptByIcao[id] || {}, x = vac[id] || {};
        approches(pts, sensDe(profils[id], +x.alt || +ap.elev || 0, x.dist || [])).forEach((q) => L.push({ id: `${id} ${q.t}`, v: v.id, t: q.t, ap: id, q: q.S.nom, k: q.k, cale: q.cale, c: q.c, P: q.P, m: q.m })); }
    }
    const garde = new Set(window.AWW_apres.vols().map((v) => v.id)), e = lus(), ids = new Set(L.map((x) => x.id)); store.set(CLE, { vols: [...e.vols.filter((x) => garde.has(x)), ...vols], L: range([...e.L.filter((x) => !ids.has(x.id)), ...L]) }); return lus().L;
  }

  // ---------- écran
  const GENRE = { complet: 'Atterrissage', touche: 'Posé-décollé', passage: 'Passage ou remise de gaz' }, jour = (t, o = { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' }) => new Date(t).toLocaleString('fr-FR', o), deg = (p) => Math.atan(p / 100) / R;
  // profils superposés : la distance au seuil et la hauteur, le choisi en plein, les autres en gris
  function profil(x, L) {
    const W = 360, H = 200, X = (s) => 36 + (s + 2800) / 3300 * (W - 42), hm = 560, Y = (h) => 168 - Math.max(-20, Math.min(hm, h)) / hm * 158, trait = (y) => { const i = y.P.findIndex((p) => p[0] >= 0), Q = []; for (let j = i; j >= 0 && y.P[j][1] > -2800 && (j === i || y.P[j][1] < y.P[j + 1][1]); j--) Q.unshift(y.P[j]); for (let j = i + 1; j < y.P.length && y.P[j][1] < 500; j++) Q.push(y.P[j]); return Q.filter((p) => p[3] != null).map((p) => `${X(p[1]).toFixed(1)},${Y(p[3]).toFixed(1)}`).join(' '); };
    return `<svg class="at-p" viewBox="0 0 ${W} ${H}" role="img" aria-label="Hauteur selon la distance au seuil, ${L.length + 1} approche${L.length ? 's' : ''}">${[100, 200, 300, 400, 500].map((h) => `<path class="at-g" d="M36 ${Y(h)}H${W - 6}"/><text x="30" y="${Y(h) + 5}" text-anchor="end">${h}</text>`).join('')}${[-1852, -926, 0].map((s) => `<text x="${X(s)}" y="194" text-anchor="middle">${s ? `${vg(-s / 1852)} NM` : 'seuil'}</text>`).join('')}<path class="at-s" d="M36 ${Y(0)}H${X(0)}"/><path class="at-r" d="M${X(0)} ${Y(0)}H${W - 6}"/>${L.map((y) => `<polyline class="at-a" points="${trait(y)}"/>`).join('')}<polyline class="at-m" points="${trait(x)}"/></svg>`;
  }
  const faits = (x) => { const m = x.m, L = [];
    L.push(['Pente', m.pente == null ? '—' : `${vg(m.pente)} %`, m.pente == null ? 'altitude ou finale trop courte' : `${vg(deg(m.pente))}°, à ${m.ond} ft près d'une descente droite`]);
    L.push(['Vitesse sol', m.v == null ? '—' : `${m.v} kt`, m.v == null ? 'non mesurée' : `variation de ${m.dv} kt sur la finale`]);
    L.push(['Écart à l\'axe', m.w == null ? '—' : `${m.w} m`, 'en moyenne, GPS à 10 m près environ']);
    L.push(['Toucher estimé', m.td == null ? '—' : `${m.td} m`, m.td == null ? (x.k === 'passage' ? 'pas de toucher' : x.cale ? 'non trouvé dans la trace' : 'altitude non calée') : `après le seuil, à ${m.tde} m près`]); return L; };
  function parMois(L) {
    const M = {}; L.filter((x) => x.k !== 'passage').forEach((x) => { const d = new Date(x.t), k = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; (M[k] = M[k] || []).push(x.m); });
    return Object.entries(M).sort().reverse().slice(0, 12).map(([k, V]) => { const c = (n) => med(V.map((m) => m[n]).filter((v) => v != null)); return { k, n: V.length, pente: c('pente'), ond: c('ond'), w: c('w'), dv: c('dv') }; });
  }
  console.assert((() => { const t = (m) => +new Date(2027, m, 5), r = parMois([{ k: 'complet', t: t(0), m: { pente: 5, w: 4 } }, { k: 'touche', t: t(0), m: { pente: 7, w: 8 } }, { k: 'touche', t: t(0), m: { w: 6 } }, { k: 'passage', t: t(0), m: { w: 99 } }, { k: 'complet', t: t(1), m: {} }]); return r.length === 2 && r[0].k === '2027-02' && r[0].pente === null && r[1].n === 3 && r[1].w === 6 && r[1].pente === 7; })(), 'atterrissages : progrès par mois');

  window.AWW_atterr = async (z) => {
    let L = [], ou = '', vu = null, a = null, b = null, mort = false; z.innerHTML = '<p class="p-vide" role="status">Lecture de tes traces…</p>'; let panne = '';
    try { L = await note(); } catch (e) { console.warn('atterrissages', e.message); L = lus().L; panne = 'Tes derniers vols n\'ont pas pu être lus (pistes non chargées). Rouvre cet écran avec du réseau.'; } if (mort || !z.isConnected) return null;
    const cle = (x) => `${x.ap} ${x.q}`, lot = () => L.filter((x) => cle(x) === ou).reverse(), nom = (x) => (A.aptByIcao[x.ap] || {}).name || x.ap;
    const depart = () => { const d = L[L.length - 1]; if (d && !L.some((x) => cle(x) === ou)) { ou = cle(d); vu = d.id; } };
    function dessine() {
      depart(); if (!L.length) { z.innerHTML = `<section class="p-carte"><h3>Aucun atterrissage pour l'instant</h3><p>Lance « En vol » avant de décoller et garde le site ouvert jusqu'au parking. Ta finale apparaîtra ici après le vol.</p>${panne ? `<p role="alert">${panne}</p>` : ''}</section>`; return; }
      const V = lot(), x = V.find((y) => y.id === vu) || V[0], traces = V.filter((y) => y.P && y.id !== x.id && y.P.some((p) => p[3] != null)).slice(0, 8), T = V.filter((y) => y.c && y.P), O = [...new Set(L.slice().reverse().map(cle))]; vu = x.id; const alt = x.P && x.P.some((p) => p[3] != null);
      if (!T.some((y) => y.id === a)) a = T[0] && T[0].id; if (!T.some((y) => y.id === b) || a === b) b = (T.find((y) => y.id !== a) || {}).id; const ta = T.find((y) => y.id === a), tb = T.find((y) => y.id === b), M = parMois(V), opt = (s) => T.map((y) => `<option value="${esc(y.id)}"${y.id === s ? ' selected' : ''}>${esc(jour(y.t, { day: 'numeric', month: 'short', year: '2-digit', hour: '2-digit', minute: '2-digit' }))}</option>`).join('');
      z.innerHTML = `${panne ? `<p class="p-vide" role="alert">${panne}</p>` : ''}${O.length > 1 ? `<label class="at-ou">Piste <select data-k="ou">${O.map((o) => `<option${o === ou ? ' selected' : ''}>${esc(o)}</option>`).join('')}</select></label>` : ''}
        <section class="p-carte"><h3>${GENRE[x.k]}, piste ${esc(x.q)}</h3><p>${esc(nom(x))}, ${esc(jour(x.t))}</p><div class="l-faits at-f">${faits(x).map(([t, v, s]) => `<p><small>${t}</small><b>${v}</b><span>${s}</span></p>`).join('')}</div>${x.cale ? '' : '<p><b>Hauteurs non calées</b> : le roulage n\'a pas été enregistré. Elles peuvent être fausses de 100 ft ou plus.</p>'}
          ${x.P ? `${alt ? profil(x, traces) : '<p>Altitude non enregistrée : pas de profil.</p>'}${alt ? `<p class="p-mot">En bleu, cette approche${traces.length ? ' ; en gris, les autres sur cette piste' : ''}. Hauteur en pieds au-dessus du seuil.</p><div class="p-actes"><button type="button" class="p-bt p-fort" data-a="voir">Revoir en 3D</button></div>` : ''}` : '<p>Trace effacée, trop ancienne : seuls les chiffres restent.</p>'}</section>
        <section class="p-carte"><h3>Course contre ton fantôme</h3>${ta && tb ? `<p>Deux de tes tours de piste volent ensemble.</p><div class="at-c"><label>Toi <select data-k="a">${opt(a)}</select></label><label>Fantôme <select data-k="b">${opt(b)}</select></label></div>${compare(ta, tb)}<div class="p-actes"><button type="button" class="p-bt p-fort" data-a="course">Lancer la course</button></div>` : '<p>Il faut deux tours de piste complets sur la même piste, enregistrés avec « En vol ».</p>'}</section>
        ${M.length ? `<section class="p-carte"><h3>Mois après mois</h3><div class="at-d"><table><thead><tr><th scope="col">Mois</th><th scope="col">Posés</th><th scope="col">Pente</th><th scope="col">Descente droite à</th><th scope="col">Axe à</th><th scope="col">Vitesse à</th></tr></thead><tbody>${M.map((m) => `<tr><th scope="row">${esc(jour(`${m.k}-15T12:00`, { month: 'short', year: '2-digit' }))}</th><td>${m.n}</td><td>${m.pente == null ? '—' : `${vg(m.pente)} %`}</td><td>${m.ond == null ? '—' : `${m.ond} ft`}</td><td>${m.w == null ? '—' : `${m.w} m`}</td><td>${m.dv == null ? '—' : `${m.dv} kt`}</td></tr>`).join('')}</tbody></table></div><p class="p-mot">Valeur du milieu de chaque mois sur cette piste. Plus « descente droite », « axe » et « vitesse » sont petits, plus tes finales sont régulières.</p></section>` : ''}
        <section class="p-carte"><h3>Toutes mes approches ici</h3><div class="p-liste">${V.slice(0, 40).map((y) => `<button type="button" class="p-choix" data-n="${esc(y.id)}"${y.id === vu ? ' aria-current="true"' : ''}><b>${esc(jour(y.t))}</b><span>${GENRE[y.k]}${y.m.pente == null ? '' : `, ${vg(y.m.pente)} %`}${y.m.v == null ? '' : `, ${y.m.v} kt`}</span></button>`).join('')}</div></section>
        <section class="p-carte"><h3>À savoir</h3><ul class="u-l"><li>Une position toutes les 2 secondes près du terrain, et l'altitude d'un téléphone : l'arrondi ne se mesure pas.</li><li>La vitesse est celle au sol, pas celle de ton badin : le vent la change.</li><li>Le site mesure, il ne note pas. Parles-en avec ton instructeur.</li><li>Tout reste sur cet appareil.</li></ul><div class="p-actes"><button type="button" class="p-bt" data-a="efface">Effacer tous mes atterrissages</button></div></section>`;
    }
    const trace = (y, n) => ({ P: y.P, n, t: y.t, c: y.c }), court = (y) => jour(y.t, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
    z.addEventListener('click', async (e) => {
      const c = e.target.closest('[data-n], [data-a]'); if (!c) return; if (c.dataset.n) { vu = c.dataset.n; dessine(); z.scrollIntoView({ block: 'start' }); const h = z.querySelector('h3'); h.tabIndex = -1; h.focus({ preventScroll: true }); return; }
      const V = lot(), T = (i) => V.find((y) => y.id === i);
      if (c.dataset.a === 'voir') { const x = T(vu); K.ouvre('rejeu', { ap: x.ap, q: x.q, T: [trace(x, court(x)), ...V.filter((y) => y.P && y.id !== vu && y.P.some((p) => p[3] != null)).slice(0, 5).map((y) => trace(y, court(y)))] }); }
      else if (c.dataset.a === 'course') K.ouvre('rejeu', { ap: T(a).ap, q: T(a).q, course: true, T: [trace(T(a), 'Toi'), trace(T(b), 'Fantôme')] });
      else if (c.dataset.a === 'efface' && await window.AWW_confirm('Effacer tous tes atterrissages de cet appareil ? Tes vols enregistrés restent.')) { store.set(CLE, { vols: lus().vols, L: [] }); L = []; dessine(); }
    });
    z.addEventListener('change', (e) => { const k = e.target.dataset.k; if (!k) return; if (k === 'ou') { ou = e.target.value; vu = a = b = null; } else if (k === 'a') a = e.target.value; else b = e.target.value; dessine(); z.querySelector(`[data-k="${k}"]`).focus(); });
    dessine(); return () => { mort = true; };
  };
  // ce qui change entre deux tours : toi, puis le fantôme
  function compare(x, y) {
    const p = tourDe(x.P), q = tourDe(y.P), c = (v, u, n = 1) => (v == null ? '—' : `${(Math.round(v / n) * n).toLocaleString('fr-FR')} ${u}`), mn = (s) => `${Math.floor(s / 60)} min ${String(Math.round(s % 60)).padStart(2, '0')}`, dit = [];
    if (p.l != null && q.l != null && Math.abs(p.l - q.l) > 150) dit.push(`ta vent arrière est ${p.l > q.l ? 'plus large' : 'plus serrée'} de ${c(Math.abs(p.l - q.l), 'm', 50)}`);
    if (Math.abs(x.m.lf - y.m.lf) > 250) dit.push(`ta finale est ${x.m.lf > y.m.lf ? 'plus longue' : 'plus courte'} de ${c(Math.abs(x.m.lf - y.m.lf), 'm', 50)}`);
    if (p.dh != null && q.dh != null && Math.abs(p.dh - q.dh) > 40) dit.push(`ta hauteur en vent arrière est ${p.dh < q.dh ? 'plus stable' : 'moins stable'}`);
    if (x.m.ond != null && y.m.ond != null && Math.abs(x.m.ond - y.m.ond) > 10) dit.push(`ta descente est ${x.m.ond < y.m.ond ? 'plus régulière' : 'moins régulière'}`);
    return `<div class="at-d"><table><thead><tr><th></th><th scope="col">Toi</th><th scope="col">Fantôme</th></tr></thead><tbody>${[['Durée du tour', mn(x.c), mn(y.c)], ['Largeur de la vent arrière', c(p.l, 'm', 50), c(q.l, 'm', 50)], ['Hauteur en vent arrière', c(p.h, 'ft', 10), c(q.h, 'ft', 10)], ['Hauteur : elle varie de', c(p.dh, 'ft', 10), c(q.dh, 'ft', 10)], ['Longueur de finale', c(x.m.lf, 'm', 50), c(y.m.lf, 'm', 50)], ['Pente', x.m.pente == null ? '—' : `${vg(x.m.pente)} %`, y.m.pente == null ? '—' : `${vg(y.m.pente)} %`]].map(([t, u, v]) => `<tr><th scope="row">${t}</th><td>${u}</td><td>${v}</td></tr>`).join('')}</tbody></table></div><p>${dit.length ? `<b>Ce qui change :</b> ${dit.join(', ')}.` : 'Ces deux tours se ressemblent.'}</p>`;
  }
  Object.assign(window.AWW_atterr, { approches, sensDe, note });   // redesign/memoire.js
})();
