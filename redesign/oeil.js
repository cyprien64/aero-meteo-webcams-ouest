/* Ce que ton œil va croire : les pièges de l'arrivée, avec la vraie piste. Deux images depuis ton siège, à la même distance : ta piste d'habitude, et celle où tu vas.
   Illusions et sens de l'erreur : FAA, AIM 8-1-5. Les hauteurs sont de la géométrie, pas une mesure de ce que chacun ressent. */
(function () {
  const A = window.AWW, PV = A && A.prep, K = window.AWW_kit; if (!PV) return;
  const { esc } = A, R = Math.PI / 180, NM = 1852, FT = .3048, PLAN = 3, nb = (x) => Math.round(x).toLocaleString('fr-FR'), dix = (x) => Math.round(x / 10) * 10, vg = (x, n = 1) => x.toFixed(n).replace('.', ',').replace('-', '−'), nom = (i) => (A.aptByIcao[i] || {}).name || i;

  // ---------- calcul
  // hauteur au-dessus du seuil (ft) à d NM : sur le plan voulu, et là où l'on retrouve l'image d'une piste plate (l'angle entre le plan et la piste reste le même)
  const bonne = (d) => d * NM * Math.tan(PLAN * R) / FT, crue = (d, pente) => d * NM * Math.tan(Math.max(.5 * R, PLAN * R - Math.atan(pente / 100))) / FT;
  // arrondi : la même image des bords de piste revient à une hauteur proportionnelle à la largeur
  const arrondi = (w, w0, h = 20) => h * w / w0;
  // quatre coins de piste vus de l'avion (tangentes des angles : x vers la droite, y vers le haut, horizon à 0) ; d, l, w en m, h en m au-dessus du seuil
  const vue = ({ d, h, l, w, pente }) => [[-w / 2, 0], [w / 2, 0], [w / 2, l], [-w / 2, l]].map(([x, y]) => [x / (d + y), (y * pente / 100 - h) / (d + y)]);
  // pièges de cette arrivée, le plus fort d'abord. s : sens de l'erreur, -1 trop bas, 1 trop haut
  function pieges({ pente, pente0, w, w0, trou, nuit }) {
    const L = [], dp = pente == null ? 0 : pente - (pente0 || 0);
    if (Math.abs(dp) >= 1) L.push({ k: 'pente', s: dp > 0 ? -1 : 1, f: Math.abs(dp), t: dp > 0 ? 'La piste monte plus que chez toi' : 'La piste descend plus que chez toi', e: dp > 0 ? 'Tu te croiras trop haut. Si tu corriges, tu passeras trop bas.' : 'Tu te croiras trop bas. Si tu corriges, tu arriveras trop haut et trop long.' });
    if (w && w0 && (w / w0 <= .8 || w / w0 >= 1.25)) L.push({ k: 'largeur', s: w < w0 ? -1 : 1, f: Math.abs(w / w0 - 1) * 2, t: w < w0 ? 'La piste est plus étroite que chez toi' : 'La piste est plus large que chez toi', e: w < w0 ? `Tu te croiras trop haut : approche trop basse, arrondi tardif. L'image où tu arrondis d'habitude à 20 ft arrivera à ${Math.round(arrondi(w, w0))} ft.` : `Tu te croiras trop bas : arrondi trop haut. L'image où tu arrondis d'habitude à 20 ft arrivera à ${Math.round(arrondi(w, w0))} ft.` });
    if (trou) L.push({ k: 'trou', s: -1, f: 5, t: 'Trou noir avant la piste', e: 'Aucune lumière au sol en finale. Tu te croiras trop haut et tu descendras trop bas, sans rien pour t\'alerter.' });
    else if (nuit) L.push({ k: 'nuit', s: 0, f: .1, t: 'Arrivée de nuit', e: 'Tes repères de hauteur disparaissent, même avec des lumières autour.' });
    return L.sort((a, b) => b.f - a.f);
  }
  console.assert((() => { const P = (o) => pieges({ pente: 0, pente0: 0, w: 30, w0: 30, ...o }).map((x) => x.k + x.s).join(), v = vue({ d: 1000, h: 50, l: 1000, w: 30, pente: 0 }), m = vue({ d: 1000, h: 50, l: 1000, w: 30, pente: 2 });
    return Math.round(bonne(1)) === 318 && Math.round(crue(1, 2)) === 197 && Math.round(crue(1, 0)) === 318 && crue(1, -2) > 430 && crue(1, 12) > 0 && arrondi(18, 30) === 12 && P({}) === '' && P({ pente: 2 }) === 'pente-1' && P({ pente: -2, w: 18 }) === 'pente1,largeur-1' && P({ pente: 2, pente0: 1.8 }) === '' && P({ pente: null, w: null, trou: true, nuit: true }) === 'trou-1' && P({ w: 45 }) === 'largeur1'
      && Math.abs(v[0][1] + .05) < 1e-9 && Math.abs(v[2][1] + .025) < 1e-9 && m[2][1] - m[0][1] > v[2][1] - v[0][1]; })(), 'œil : hauteurs, arrondi, perspective et pièges');

  // ---------- dessin : la piste comme on la voit, horizon au même endroit sur les deux images ; k : pixels par unité de tangente
  function image(o, k, nuit) {
    const H = 62, P = vue(o).map(([x, y]) => [160 + x * k, H - y * k]), q = (i) => P[i].map((v) => v.toFixed(1)).join(), mi = (a, b) => [(P[a][0] + P[b][0]) / 2, (P[a][1] + P[b][1]) / 2], a = mi(0, 1), b = mi(3, 2), feux = nuit ? [[0, 3], [1, 2]].flatMap(([i, j]) => Array.from({ length: 13 }, (_, n) => { const y = o.l * n / 12, x = (i ? 1 : -1) * o.w / 2, d = o.d + y; return `<circle cx="${(160 + x / d * k).toFixed(1)}" cy="${(H - (y * o.pente / 100 - o.h) / d * k).toFixed(1)}" r="1.6"/>`; })).join('') : '';
    return `<svg viewBox="0 0 320 200" class="${nuit ? 'o-nuit' : ''}" aria-hidden="true"><rect class="o-ciel" width="320" height="${H}"/><rect class="o-sol" y="${H}" width="320" height="${200 - H}"/><polygon class="o-piste" points="${[0, 1, 2, 3].map(q).join(' ')}"/><line class="o-axe" x1="${a[0].toFixed(1)}" y1="${a[1].toFixed(1)}" x2="${b[0].toFixed(1)}" y2="${b[1].toFixed(1)}"/>${feux}<line class="o-hor" x1="0" x2="320" y1="${H}" y2="${H}"/></svg>`;
  }

  // ---------- écran
  window.AWW_oeil = async (z, x) => {
    const { trip, ids } = x, prof = (await A.profils()) || {}, piste = (t) => { const q = t.nom || (t.rw ? String(Math.round(t.rw.best.qfu / 10) || 36).padStart(2, '0') : ''), L = prof[t.id] || [], r = L.filter((y) => y.n.includes(q)).sort((a, b) => Math.abs(a.l - (t.len || a.l)) - Math.abs(b.l - (t.len || b.l)))[0]; const Z = r && r.z && (r.n[0] === q ? r.z : [...r.z].reverse()), pe = t.pente ? t.pente.moy : Z ? (Z[Z.length - 1] - Z[0]) / r.l * 100 : null; return { id: t.id, nom: q, l: (r && r.l) || t.len || 0, w: (r && r.w) || null, pente: pe, r }; };
    const dep = trip[0].depInfo; let id = ids[0], d = 1, oeil = false, V = null;
    if (!z.isConnected) return;
    function dessine() {
      const b = trip.find((y) => y.f.arr === id), t = b.arrInfo, p = piste(t), c = piste(dep), nu = PV.nightAt(t.when, +t.a.la, +t.a.lo), nuit = !!(nu && nu.dark), sur = p.pente != null && p.w && c.w;
      const trou = nuit && V && p.r ? (() => { const i = p.r.n.indexOf(p.nom), s = i ? p.r.b : p.r.a, e = i ? p.r.a : p.r.b, r = PV.bearing(e, s), L = [2.5, 3.5, 4.5].map((n) => window.AWW_nuit.eclaire(V, ...PV.destPt(s, r, n))); return L.every((y) => y === false); })() : false;   // au-delà de 2 NM : la lumière de l'aérodrome lui-même ne compte pas
      const P = pieges({ pente: p.pente, pente0: c.pente, w: p.w, w0: c.w, trou, nuit }), dp = p.pente == null ? 0 : p.pente - (c.pente || 0), hb = bonne(d), hc = crue(d, dp), h = oeil ? hc : hb, elev = t.elev || 0;
      const o = (q, hh) => ({ d: d * NM, h: hh * FT, l: q.l || 1000, w: q.w || 30, pente: q.pente || 0 }), O = [o(c, bonne(d)), o(p, h)], k = Math.min(120 / Math.max(...[...O, o(p, hb)].flatMap((y) => vue(y).map(([, yy]) => -yy))), 130 / Math.max(...O.map((y) => vue(y)[1][0])));
      z.innerHTML = `${ids.length > 1 ? `<div class="t-idees o-ou" role="group" aria-label="Terrain">${ids.map((i) => `<button type="button" data-i="${esc(i)}" aria-pressed="${i === id}">${esc(i)}</button>`).join('')}</div>` : ''}
        <section class="p-carte"><h3>${P.length ? `À ${esc(nom(id))}, méfie-toi de ton œil` : sur ? `À ${esc(nom(id))}, rien de trompeur trouvé` : `À ${esc(nom(id))}, le site ne peut pas tout vérifier`}</h3>${P.length ? `<ul class="o-l">${P.map((y) => `<li><b>${y.t}</b>${esc(y.e)}</li>`).join('')}</ul>` : !sur ? '' : `<p>Pente et largeur proches de ${esc(dep.id)}${nuit ? '' : ', arrivée de jour'}.</p>`}${p.pente == null || !p.w || !c.w ? `<p class="p-mot">Non connu du site : ${[p.pente == null && `pente de la piste à ${esc(id)}`, !p.w && `largeur à ${esc(id)}`, !c.w && `largeur à ${esc(dep.id)}`].filter(Boolean).join(', ')}. À lire sur la VAC.</p>` : ''}</section>
        ${p.nom ? `<section class="p-carte"><h3>Vu de ton siège, à ${vg(d)} NM</h3><div class="o-deux"><figure>${image(O[0], k, nuit)}<figcaption><b>${esc(dep.id)}, piste ${esc(c.nom)}</b>${c.w ? `${c.w} m de large` : 'largeur inconnue'}, ${c.pente == null ? 'pente inconnue' : `pente ${vg(c.pente)}\u00a0%`}</figcaption></figure><figure>${image(O[1], k, nuit)}<figcaption><b>${esc(id)}, piste ${esc(p.nom)}</b>${p.w ? `${p.w} m de large` : 'largeur inconnue'}, ${p.pente == null ? 'pente inconnue' : `pente ${vg(p.pente)}\u00a0%`}</figcaption></figure></div>
          ${Math.abs(dp) >= 1 ? `<div class="t-idees o-ch" role="group" aria-label="Ton plan"><button type="button" data-o="0" aria-pressed="${!oeil}">Sur le bon plan</button><button type="button" data-o="1" aria-pressed="${oeil}">Si tu suis ton œil</button></div><p class="o-dit" role="status">${oeil ? `La piste a la même forme que celle de ${esc(dep.id)}, mais tu es à <b>${nb(dix(hc))} ft</b> au lieu de ${nb(dix(hb))} ft au-dessus du seuil.` : `Tu es à <b>${nb(dix(hb))} ft</b> au-dessus du seuil : c'est juste, même si l'image te paraît ${dp > 0 ? 'trop haute' : 'trop basse'}.`}</p>` : `<p class="o-dit" role="status">Sur le bon plan, tu es à <b>${nb(dix(hb))} ft</b> au-dessus du seuil.</p>`}
          <label class="o-d">Distance du seuil<input type="range" min="0.3" max="3" step="0.1" value="${3.3 - d}" aria-valuetext="${vg(d)} NM"></label></section>` : ''}
        <section class="p-carte"><h3>Ce qui ne trompe pas</h3><p>Sur un plan de 3°, le plus courant. Si la VAC en donne un autre, c'est lui qui compte.</p><table class="o-t"><tr><th>Distance du seuil</th><th>Altitude au QNH</th></tr>${[3, 2, 1, .5].map((n) => `<tr><td>${vg(n, n % 1 ? 1 : 0)} NM</td><td><b>${nb(dix(elev + bonne(n)))} ft</b></td></tr>`).join('')}</table><p>Compare à ton altimètre en finale. Un PAPI ou un VASI, s'il y en a un, passe avant ton œil.</p><div class="p-actes"><button type="button" class="p-bt p-fort" data-a="reco">Voir la vraie finale en 3D</button></div></section>
        <section class="p-carte"><h3>À savoir</h3><ul class="u-l"><li>La comparaison se fait avec ta piste de départ. Si tu n'y voles pas d'habitude, elle ne vaut rien.</li><li>La pluie sur la verrière, la brume, la neige et l'eau avant la piste font aussi croire que tu es plus haut ou plus loin : tu risques de descendre trop bas.</li><li>Les obstacles en finale ne sont pas comptés dans ces altitudes. Une piste de montagne se travaille avec un instructeur.</li><li>Source des illusions : <a href="https://www.faa.gov/air_traffic/publications/atpubs/aim_html/chap8_section_1.html" target="_blank" rel="noopener">manuel de la FAA, 8-1-5</a> (en anglais).</li></ul></section>`;
    }
    z.addEventListener('input', (e) => { if (e.target.type !== 'range') return; d = Math.round((3.3 - e.target.value) * 10) / 10; dessine(); z.querySelector('input[type=range]').focus({ preventScroll: true }); });
    z.addEventListener('click', (e) => { const c = e.target.closest('[data-i], [data-o], [data-a]'); if (!c) return; if (c.dataset.a) { K.ouvre('reco', [trip.find((y) => y.f.arr === id)]); return; } const s = c.dataset.i ? `[data-i="${c.dataset.i}"]` : `[data-o="${c.dataset.o}"]`; if (c.dataset.i) { id = c.dataset.i; oeil = false; } else oeil = c.dataset.o === '1'; dessine(); z.querySelector(s).focus({ preventScroll: true }); });
    dessine();
    if (trip.some((b) => (PV.nightAt(b.eta, +b.arrInfo.a.la, +b.arrInfo.a.lo) || {}).dark)) window.AWW_nuit.lampes().then((y) => { V = y; if (z.isConnected) dessine(); }, (e) => console.warn('lumières', e.message));
  };
  Object.assign(window.AWW_oeil, { pieges, crue, bonne });
})();
