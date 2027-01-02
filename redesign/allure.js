/* Mon avion en vrai : vitesse propre, vent rencontré, montée, roulage et consommation mesurés sur les vols suivis par GPS, comparés à la fiche de l'avion et à la préparation.
   Le GPS donne une vitesse sol. Avec des caps variés, les vecteurs vitesse sol sont sur un cercle : son rayon est la vitesse propre, son centre le vent. Sans caps variés, le vent prévu sert, et c'est dit.
   Rien n'est corrigé ici : après trois vols, le résultat d'une préparation montre seulement la différence (redesign/resultat.js). */
(function () {
  const A = window.AWW, K = window.AWW_kit, AP = window.AWW_apres; if (!A || !K || !AP) return;
  const { esc, store } = A, CLE = 'allure', MAXI = 300, R = Math.PI / 180, fini = Number.isFinite, MINI = 3;
  const med = (L) => { const S = L.slice().sort((a, b) => a - b), n = S.length; return n ? (n % 2 ? S[n >> 1] : (S[n / 2 - 1] + S[n / 2]) / 2) : null; }, nm = (a, b) => A.distKm(a.la, a.lo, b.la, b.lo) / 1.852;
  const vers = (d, v) => [v * Math.sin(d * R), v * Math.cos(d * R)], ecart = (a, b) => ((a - b + 540) % 360) - 180;

  // ---------- calculs
  // cercle au plus près de points [x, y] : { c, r, e écart moyen } ; null s'ils sont alignés
  function cercle(P) {
    const n = P.length, mx = P.reduce((s, p) => s + p[0], 0) / n, my = P.reduce((s, p) => s + p[1], 0) / n; let a = 0, b = 0, c = 0, d = 0, e = 0;
    P.forEach(([x0, y0]) => { const x = x0 - mx, y = y0 - my, q = x * x + y * y; a += x * x; b += x * y; c += y * y; d += x * q; e += y * q; }); const det = a * c - b * b; if (!(det > 1e-6)) return null;
    const u = (d * c - e * b) / (2 * det), v = (e * a - d * b) / (2 * det), r = Math.sqrt(u * u + v * v + (a + c) / n); return { c: [u + mx, v + my], r, e: Math.sqrt(P.reduce((s, [x, y]) => s + (Math.hypot(x - mx - u, y - my - v) - r) ** 2, 0) / n) };
  }
  // V : [{ cap sol, gs }] en croisière stable. Un point par tranche de 20° ; il faut quatre tranches sur 180° au moins, ou trois sur 200° (triangle). Simulé avec un vent qui varie de 4 kt : erreur de moins de 5 kt neuf fois sur dix. { tas, w : [d'où, kt] } ou null
  function retrouve(V) {
    const T = {}; V.forEach((v) => { const k = Math.floor((((v.cap % 360) + 360) % 360) / 20); (T[k] = T[k] || []).push(v); }); const B = Object.entries(T).filter(([, L]) => L.length >= 3); if (B.length < 3) return null;
    const C = B.map(([k]) => +k * 20).sort((a, b) => a - b), trou = Math.max(...C.map((c, i) => (i ? c - C[i - 1] : c + 360 - C[C.length - 1]))); if (360 - trou < (B.length > 3 ? 180 : 200)) return null;
    const q = cercle(B.map(([, L]) => { const P = L.map((v) => vers(v.cap, v.gs)); return [med(P.map((p) => p[0])), med(P.map((p) => p[1]))]; })); if (!q || q.e > 5 || q.r < 45 || q.r > 220 || Math.hypot(...q.c) > 60) return null;
    return { tas: q.r, w: [(Math.atan2(-q.c[0], -q.c[1]) / R + 360) % 360, Math.hypot(...q.c)] };
  }
  const tasDe = (cap, gs, w) => { const g = vers(cap, gs), v = vers(w[0] + 180, w[1]); return Math.hypot(g[0] - v[0], g[1] - v[1]); };   // vitesse propre, d'après la vitesse sol et le vent [d'où, kt]
  // un vol : croisière mesurée près de la route et de l'altitude prévues ; null sans route ni croisière
  function mesure(vol) {
    const a = AP.analyse(vol), P = a.pts, L = (vol.route || []).flatMap((b) => b.legs || []).filter((l) => l && Array.isArray(l.a) && Array.isArray(l.b) && l.gs > 0); if (!L.length || P.length < 20) return null;
    const LL = L.map((l) => ({ l, p: [0, .25, .5, .75, 1].map((f) => ({ la: +l.a[0] + (l.b[0] - l.a[0]) * f, lo: +l.a[1] + (l.b[1] - l.a[1]) * f })) })), pres = (p) => LL.map((x) => ({ l: x.l, d: Math.min(...x.p.map((q) => nm(q, p))) - x.l.dist / 8 })).sort((x, y) => x.d - y.d)[0], V = []; let j = 0;
    for (let i = 1; i < P.length; i++) {   // un vecteur toutes les 20 s au moins, en palier et en ligne droite
      while (P[i].t - P[j].t > 40000 && j < i - 1) j++; const p = P[i], q = P[j], dt = p.t - q.t; if (dt < 15000 || dt > 60000 || p.gs < 55 || q.gs < 55 || p.alt == null || q.alt == null || Math.abs(p.alt - q.alt) > 120) continue; const m = P[(i + j) >> 1], cap = (a1, b1) => Math.atan2((b1.lo - a1.lo) * Math.cos(a1.la * R), b1.la - a1.la) / R; if (m !== q && m !== p && Math.abs(ecart(cap(q, m), cap(m, p))) > 8) continue;
      const x = pres(p); if (x.d > 4 || (x.l.ft && Math.abs(p.alt - x.l.ft) > 700)) continue; V.push({ t: p.t, cap: cap(q, p), gs: nm(q, p) / dt * 36e5, l: x.l });
    }
    if (V.length < 8) return null; const plan = V.filter((v) => v.l.vent).map((v) => tasDe(v.l.tc, v.l.gs, [v.l.vent.dir, v.l.vent.spd])), sur = retrouve(V), avec = V.filter((v) => v.l.vent).map((v) => tasDe(v.cap, v.gs, [v.l.vent.dir, v.l.vent.spd])), tas = sur ? sur.tas : med(avec); if (tas == null) return null;
    const s = P.findIndex((p) => p.t >= a.dep), dep = P[s], debut = P.find((p) => p.gs > 3), haut = dep && dep.alt != null ? P.slice(s).find((p) => p.alt != null && p.alt > dep.alt + 300) : null, bout = haut && P.slice(s).find((p) => p.t > haut.t && p.alt != null && (p.alt > Math.max(haut.alt + 700, Math.min(...L.map((l) => l.ft || 1e5)) - 300)));
    let c = -1, prevu = 0, reel = 0; L.forEach((l) => { const t = AP.prevu(l), q = AP.branche(l, P, c); if (!q) return; c = q.j; if (t != null) { prevu += t; reel += (P[q.j].t - P[q.i].t) / 6e4; } });
    const r0 = vol.route[0] || {}, J = vol.jauges, h = J && a.dep && J.t > a.dep ? (J.t - a.dep) / 36e5 : 0, lh = h >= .75 && r0.bord > 0 && +J.L >= 0 && vol.route.length === 1 ? (r0.bord - +J.L) / h : 0, conso = r0.ff > 0 && lh > r0.ff * .6 && lh < r0.ff * 1.6 ? [lh, 10 / h] : null   // quantité au départ : celle de la préparation, pas lue ; un résultat absurde est écarté
     , arr = Math.round;
    return { t: a.dep || P[0].t, reg: r0.reg || '', r: [r0.dep, ...vol.route.map((b) => b.arr)].filter(Boolean).join(' → '), tas: arr(tas), sur: !!sur, pr: plan.length ? arr(med(plan)) : null, w: sur ? sur.w.map(arr) : null, wp: (() => { const W = V.filter((v) => v.l.vent).map((v) => v.l.vent); return W.length ? [arr(W[W.length >> 1].dir), arr(W[W.length >> 1].spd)] : null; })(),
      mont: bout && bout.t - haut.t > 40000 ? arr((bout.alt - haut.alt) / (bout.t - haut.t) * 6e4 / 10) * 10 : null, roul: debut && a.dep - debut.t > 30000 && a.dep - debut.t < 36e5 ? arr((a.dep - debut.t) / 6e4) : null, pm: prevu ? arr(prevu) : null, rm: prevu ? arr(reel) : null, conso: conso && conso.map((x) => arr(x)) };
  }
  // par avion, après trois vols : écart médian entre la vitesse propre mesurée et celle de la préparation. s : vent mesuré (caps variés) ; sinon vent prévu, et l'écran ne dit jamais « juste »
  function conseils(L) { const M = {}; L.filter((x) => x.pr && x.reg).forEach((x) => { (M[x.reg] = M[x.reg] || []).push(x); }); return Object.fromEntries(Object.entries(M).filter(([, V]) => V.length >= MINI).map(([k, V]) => { const s = V.filter((x) => x.sur).length >= MINI, S = V.filter((x) => !s || x.sur).sort((a, b) => b.t - a.t).slice(0, 12).map((x) => x.tas - x.pr); return [k, { d: Math.round(med(S)), n: S.length, s, e: Math.max(...S) - Math.min(...S) }]; })); }
  console.assert((() => {
    const tas = 105, w = [250, 18], sol = (cap) => { const a = vers(cap, tas), v = vers(w[0] + 180, w[1]), x = a[0] + v[0], y = a[1] + v[1]; return { cap: Math.atan2(x, y) / R, gs: Math.hypot(x, y) }; }, V = Array.from({ length: 120 }, (_, i) => sol(i * 3)), q = retrouve(V), moitie = retrouve(V.slice(0, 68)), tri = retrouve([10, 130, 250].flatMap((c) => [sol(c), sol(c), sol(c)])), s = sol(40);
    return Math.abs(q.tas - 105) < 2 && Math.abs(ecart(q.w[0], 250)) < 8 && Math.abs(q.w[1] - 18) < 2 && Math.abs(moitie.tas - 105) < 4 && Math.abs(tri.tas - 105) < .1 && retrouve(V.slice(0, 45)) === null && Math.abs(tasDe(s.cap, s.gs, w) - 105) < 1e-6 && cercle([[0, 0], [1, 1], [2, 2]]) === null
      && JSON.stringify(conseils([-6, -4, -9].map((d, i) => ({ reg: 'X', pr: 110, tas: 110 + d, t: i })).concat({ reg: 'Y', pr: 100, tas: 90, t: 1 }))) === '{"X":{"d":-6,"n":3,"s":false,"e":5}}' && conseils([1, 2, 3, 4].map((t) => ({ reg: 'X', pr: 110, tas: t > 3 ? 110 : 100, t, sur: t < 4 }))).X.d === -10;
  })(), 'avion en vrai : vent et vitesse propre retrouvés, caps trop serrés refusés, trois vols au moins');

  // ---------- mémoire
  const lus = () => { const d = store.get(CLE, null); return d && Array.isArray(d.L) ? d : { vols: [], L: [], C: {} }; };
  function note() {
    const d = lus(), T = AP.vols(), N = T.filter((v) => v && v.id && !d.vols.includes(v.id)); if (!N.length) return d.L; const n = N.map((v) => { try { const m = mesure(v.vol); return m && { v: v.id, ...m }; } catch (e) { console.warn('avion en vrai', e.message); return null; } }).filter(Boolean);
    const L = [...d.L, ...n].sort((a, b) => a.t - b.t).slice(-MAXI), ids = new Set(T.map((v) => v.id)); store.set(CLE, { vols: [...d.vols.filter((x) => ids.has(x)), ...N.map((v) => v.id)], L, C: conseils(L) }); return L;
  }
  function oublie(id) { const d = lus(), L = d.L.filter((x) => x.v !== id); store.set(CLE, { vols: d.vols.filter((x) => x !== id), L, C: conseils(L) }); }

  // ---------- écran
  const jour = (t) => new Date(t).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }), sg = (n) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${Math.abs(n)}`, vent = (w) => `${String(w[0] || 360).padStart(3, '0')}° ${w[1]} kt`;
  // un trait par vol, de la vitesse prévue (rond vide) à la vitesse mesurée (rond plein)
  function dessin(V) {
    const L = V.filter((x) => x.pr).slice(-12), W = 360, H = 190; if (L.length < 2) return ''; const S = L.flatMap((x) => [x.pr, x.tas]), a = Math.floor((Math.min(...S) - 4) / 10) * 10, b = Math.ceil((Math.max(...S) + 4) / 10) * 10, Y = (v) => 166 - (v - a) / (b - a) * 150, X = (i) => 52 + i * (W - 72) / (L.length - 1);
    return `<svg class="al-g" viewBox="0 0 ${W} ${H}" role="img" aria-label="Vitesse propre prévue et mesurée, vol par vol">${Array.from({ length: (b - a) / 10 + 1 }, (_, i) => a + i * 10).map((v) => `<path class="al-l" d="M40 ${Y(v)}H${W - 8}"/><text x="34" y="${Y(v) + 5}" text-anchor="end">${v}</text>`).join('')}${L.map((x, i) => `<path class="al-t" d="M${X(i)} ${Y(x.pr)}V${Y(x.tas)}"/><circle class="al-p" cx="${X(i)}" cy="${Y(x.pr)}" r="5"/><circle class="al-r${x.sur ? '' : ' al-d'}" cx="${X(i)}" cy="${Y(x.tas)}" r="6"/>`).join('')}<text x="40" y="186">ancien</text><text x="${W - 8}" y="186" text-anchor="end">récent</text></svg><p class="p-mot">Rond vide : vitesse de ta préparation. Rond plein : vitesse mesurée. Rond clair : mesurée avec le vent prévu, moins sûr.</p>`;
  }
  window.AWW_allure = (z) => {
    let L; try { L = note(); } catch (e) { z.innerHTML = `<p class="p-vide" role="alert">${esc(e.message)}</p>`; return; }
    const G = [...new Set(L.map((x) => x.reg))]; let reg = (L[L.length - 1] || {}).reg;
    const dessine = () => {
      if (!L.length) { z.innerHTML = '<section class="p-carte"><h3>Pas encore de vol à mesurer</h3><p>Prépare un vol, lance « En vol » avant de rouler et garde le site ouvert jusqu\'au parking. Il faut une route préparée et quelques minutes de croisière en palier.</p></section>'; return; }
      const V = L.filter((x) => x.reg === reg), c = conseils(L)[reg], m = (k) => med(V.filter((x) => x[k] != null).map((x) => x[k])), M = V.filter((x) => x.pm), gain = M.reduce((s, x) => s + x.rm - x.pm, 0), co = V.filter((x) => x.conso);
      z.innerHTML = `${G.length > 1 ? `<div class="al-q" role="group" aria-label="Avion">${G.map((g, i) => `<button type="button" data-g="${i}" aria-pressed="${g === reg}">${esc(g || 'Sans nom')}</button>`).join('')}</div>` : ''}
        <section class="p-carte"><h3>${esc(reg || 'Mon avion')}</h3><div class="l-faits"><p><b>${Math.round(m('tas'))} kt</b><span>vitesse propre en croisière</span></p>${c && (c.s || c.d <= -3) ? `<p><b>${sg(c.d)} kt</b><span>par rapport à ta préparation</span></p>` : ''}${m('mont') ? `<p><b>${Math.round(m('mont') / 10) * 10}</b><span>ft par minute en montée</span></p>` : ''}${m('roul') ? `<p><b>${Math.round(m('roul'))} min</b><span>du premier roulage au décollage</span></p>` : ''}</div>
          <p>${!c ? `Encore ${MINI - V.filter((x) => x.pr).length} vol${MINI - V.filter((x) => x.pr).length > 1 ? 's' : ''} avant de pouvoir comparer avec ta préparation.` : c.d <= -3 ? `<b>Il va moins vite que prévu</b>, sur ${c.n} vols${c.s ? '' : ', mesurés avec le vent prévu'}. À ta prochaine préparation, le résultat te montrera le temps et le carburant en plus.` : !c.s ? '<b>Impossible de dire si ta préparation est juste</b> : le vent n\'a pas été mesuré. Il faut trois vols avec des caps variés, par exemple un triangle ou quelques virages en palier.' : c.d >= 3 ? `Il va plus vite que prévu, sur ${c.n} vols. Le site ne retire jamais ni temps ni carburant.` : `Ta vitesse de préparation est bonne à 5 kt près environ, sur ${c.n} vols.`}${c && c.e > 12 ? ' Tes vols sont très différents les uns des autres : prends ce chiffre avec prudence.' : ''}</p>${dessin(V)}</section>
        ${M.length ? `<section class="p-carte"><h3>Temps prévu et temps réel</h3><p>Sur ${M.length} vol${M.length > 1 ? 's' : ''} : <b>${sg(Math.round(gain / M.length))} min par vol</b> en moyenne.</p></section>` : ''}
        ${co.length ? `<section class="p-carte"><h3>Carburant, d'après tes jauges</h3><p>Environ <b>${Math.round(med(co.map((x) => x.conso[0])))} L/h</b>, à ${Math.round(med(co.map((x) => x.conso[1])))} L/h près, si tu es parti avec la quantité de ta préparation. Les jauges d'un avion léger sont peu précises : seul le complément de plein donne un vrai chiffre.</p></section>` : ''}
        <section class="p-carte"><h3>Vol par vol</h3><ul class="al-v">${V.slice().reverse().slice(0, 20).map((x) => `<li><b>${esc(x.r || 'Vol')}</b><small>${jour(x.t)}</small><span>${x.tas} kt${x.pr ? `, prévu ${x.pr}` : ''}${x.pm ? ` · ${x.rm} min, prévu ${x.pm}` : ''}</span><span>${x.w ? `Vent rencontré : ${vent(x.w)}${x.wp ? `, prévu ${vent(x.wp)}` : ''}` : 'Vent non mesuré : trop peu de caps différents'}</span></li>`).join('')}</ul></section>
        <section class="p-carte"><h3>À savoir</h3><ul class="u-l"><li>Avec des caps variés sur un demi-tour au moins, la mesure est bonne à 5 kt près, neuf fois sur dix. Sinon le site utilise le vent prévu : si ce vent était faux, la vitesse l'est autant.</li><li>Puissance, masse, température et volets changent la vitesse. C'est une moyenne, pas une limite de l'avion.</li><li>La fiche de ton avion et le manuel ne sont pas modifiés. Le manuel de vol fait foi.</li><li>Tout reste sur ton appareil. Supprimer un vol supprime aussi ses mesures.</li></ul></section>`;
    };
    z.addEventListener('click', (e) => { const b = e.target.closest('[data-g]'); if (!b) return; reg = G[+b.dataset.g]; dessine(); z.querySelector(`[data-g="${b.dataset.g}"]`).focus(); }); dessine();
  };
  Object.assign(window.AWW_allure, { note, oublie, mesure });
})();
