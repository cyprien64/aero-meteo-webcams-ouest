/* La mémoire du terrain : en préparant un vol vers un terrain déjà visité, ta dernière arrivée (piste, trace, finale), ta note, et ce qui change aujourd'hui.
   Les approches viennent de « Mes atterrissages » (redesign/atterr.js), la note est celle de la préparation (aww.adnotes). Tout reste sur l'appareil. */
(function () {
  const A = window.AWW, K = window.AWW_kit, T = window.AWW_atterr; if (!A || !K || !T) return;
  const { esc, store } = A, R = Math.PI / 180, vg = (v) => v.toFixed(1).replace('.', ','), deg = (p) => vg(Math.atan(p / 100) / R), pl = (n, m) => `${n} ${m}${n > 1 ? 's' : ''}`, qfu = (q) => +String(q).slice(0, 2), ecart = (a, b) => { const d = Math.abs(a - b) % 36; return Math.min(d, 36 - d); };
  const med = (L) => { const S = L.filter((x) => x != null).sort((a, b) => a - b); return S.length ? S[S.length >> 1] : null; }, jour = (t) => new Date(t).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });

  // ---------- calculs : aucun affichage
  // ce que la mémoire sait d'un terrain : la dernière arrivée, le nombre de fois, les pistes utilisées
  function resume(L, id) {
    const M = L.filter((x) => x.ap === id).sort((a, b) => b.t - a.t), P = M.filter((x) => x.k !== 'passage'), d = P[0] || M[0]; if (!d) return null;
    const Q = {}; P.forEach((x) => { Q[x.q] = (Q[x.q] || 0) + 1; }); return { d, n: P.length, jours: new Set(M.map((x) => new Date(x.t).toDateString())).size, Q: Object.entries(Q).sort((a, b) => b[1] - a[1]), pente: med(P.map((x) => x.m.pente)), v: med(P.map((x) => x.m.v)), M };
  }
  // la piste d'aujourd'hui face à la dernière : 'meme', 'inverse', 'autre', '' (inconnue)
  const face = (q, auj) => (!q || !auj ? '' : ecart(qfu(q), qfu(auj)) <= 1 ? 'meme' : ecart(qfu(q), qfu(auj)) >= 17 ? 'inverse' : 'autre');
  console.assert((() => { const x = (t, k, q, pente) => ({ ap: 'LFBZ', t: +new Date(2026, 5, t, 12), k, q, m: { pente, v: 60 } }), r = resume([x(1, 'complet', '27', 5), x(3, 'touche', '27', 6), x(4, 'passage', '09', 9), { ...x(9, 'complet', '31', 4), ap: 'LFBP' }], 'LFBZ');
    return r.d.q === '27' && r.d.k === 'touche' && r.n === 2 && r.jours === 3 && r.Q[0][1] === 2 && !resume([], 'LFBZ') && face('27', '09') === 'inverse' && face('27L', '27R') === 'meme' && face('36', '01') === 'meme' && face('27', '31') === 'autre' && face('', '09') === ''; })(), 'mémoire du terrain : dernière arrivée, pistes comparées');

  // vue de dessus, nord en haut : les pistes, la trace des 6 dernières minutes, le sens de l'arrivée
  function plan(pistes, x, pts) {
    const S = T.sensDe(pistes, 0).find((s) => s.nom === x.q); if (!S) return '';
    const MT = 111194.9, k = Math.cos(S.t[0] * R), XY = (la, lo) => [(lo - S.t[1]) * MT * k, (S.t[0] - la) * MT], u = [Math.sin(S.c * R), Math.cos(S.c * R)];
    const Q = pts.length > 5 ? pts.map((p) => XY(p.la, p.lo)) : (x.P || []).map((p) => [p[1] * u[0] + p[2] * u[1], -(p[1] * u[1] - p[2] * u[0])]), V = Q.filter((p) => Math.hypot(...p) < 9500), C = [...V, ...pistes.flatMap((r) => [XY(...r.a), XY(...r.b)])]; if (V.length < 3) return '';
    const x0 = Math.min(...C.map((p) => p[0])), x1 = Math.max(...C.map((p) => p[0])), y0 = Math.min(...C.map((p) => p[1])), y1 = Math.max(...C.map((p) => p[1])), W = 360, H = 300, e = Math.min((W - 50) / (x1 - x0 || 1), (H - 60) / (y1 - y0 || 1)), X = (p) => [(p[0] - (x0 + x1) / 2) * e + W / 2, (p[1] - (y0 + y1) / 2) * e + H / 2 + 4], t = (L) => L.map((p) => X(p).map((v) => v.toFixed(1)).join()).join(' ');
    const nm = 1852 * e, seuil = X([0, 0]), a = X([u[0] * 30 / e + u[1] * 28 / e, -u[1] * 30 / e + u[0] * 28 / e]);   // à droite du seuil, jamais sur la finale
    return `<svg class="me-p" viewBox="0 0 ${W} ${H}" role="img" aria-label="Ta trace vue de dessus, arrivée piste ${esc(x.q)}, nord en haut">${pistes.map((r) => `<polyline class="me-r${r.n.includes(x.q) ? ' me-ici' : ''}" points="${t([XY(...r.a), XY(...r.b)])}"/>`).join('')}<polyline class="me-t" points="${t(V)}"/><circle cx="${seuil[0].toFixed(1)}" cy="${seuil[1].toFixed(1)}" r="5" class="me-s"/><text x="${Math.max(24, Math.min(W - 24, a[0])).toFixed(1)}" y="${(Math.max(18, Math.min(H - 30, a[1])) + 5).toFixed(1)}" text-anchor="middle">${esc(x.q)}</text><text x="${W - 16}" y="20" text-anchor="middle">N</text><path class="me-n" d="M${W - 16} 42V26m-4 5l4-5 4 5"/><path class="me-n" d="M14 ${H - 12}h${Math.min(W - 60, nm).toFixed(1)}"/><text x="14" y="${H - 18}">1 NM</text></svg>`;
  }

  // ---------- écran
  const CALE = { meme: (q) => `Même piste qu'aujourd'hui : la ${q}. Ta trace est un bon repère.`, inverse: (q) => `Aujourd'hui, le calcul prévoit la ${q} : l'autre sens. Le circuit ne sera pas celui de ta trace.`, autre: (q) => `Aujourd'hui, le calcul prévoit la ${q}, une autre piste. Ta trace ne sert pas de repère.`, '': () => '' };
  window.AWW_memoire = async (z, trip) => {
    const ids = [...new Set(trip.map((b) => b.f.arr))]; let mort = false, id = '', L = [], prof = {}, panne = ''; z.innerHTML = '<p class="p-vide" role="status">Lecture de tes traces…</p>';
    try { L = await T.note(); prof = await A.profils(); } catch (e) { console.warn('mémoire du terrain', e.message); L = store.get('atterr', { L: [] }).L; panne = 'Les pistes n\'ont pas pu être chargées : le plan manque.'; } if (mort || !z.isConnected) return null;
    const lire = (i) => store.get('adnotes', {})[i] || '', connus = ids.filter((i) => resume(L, i) || lire(i)), nom = (i) => (A.aptByIcao[i] || {}).name || i; id = connus[0] || ids[0];
    function dessine() {
      const r = resume(L, id), b = trip.find((x) => x.f.arr === id), t = b && b.arrInfo, auj = t && (t.nom || (t.rw ? String(Math.round(t.rw.best.qfu / 10) || 36).padStart(2, '0') : '')), x = r && r.d, f = r ? face(x.q, auj) : '';
      let pts = []; if (x) { const v = window.AWW_apres.vols().find((y) => y.id === x.v); if (v) pts = window.AWW_apres.analyse(v.vol).pts.filter((p) => p.t > x.t - 36e4 && p.t < x.t + 2e4); } const dessin = x && prof[id] && prof[id].length ? plan(prof[id], x, pts) : '';
      z.innerHTML = `${panne ? `<p class="p-vide" role="alert">${panne}</p>` : ''}${ids.length > 1 ? `<div class="t-idees me-ou" role="group" aria-label="Terrain">${ids.map((i) => `<button type="button" data-i="${esc(i)}" aria-pressed="${i === id}">${esc(i)}</button>`).join('')}</div>` : ''}
        <section class="p-carte"><h3>${esc(nom(id))}</h3>${x ? `<p>Ta dernière arrivée : le ${esc(jour(x.t))}, ${x.k === 'passage' ? 'passage sans te poser, ' : ''}piste ${esc(x.q)}.</p>${f ? `<p class="me-f" data-f="${f}">${CALE[f](esc(auj))}</p>` : '<p>La piste d\'aujourd\'hui n\'est pas connue.</p>'}${dessin || '<p>Trace effacée ou trop courte : seuls les chiffres restent.</p>'}
          ${x.P && x.P.some((p) => p[3] != null) ? '<div class="p-actes"><button type="button" class="p-bt p-fort" data-a="voir">Revoir en 3D</button></div>' : ''}` : '<p>Aucune arrivée enregistrée ici. Lance « En vol » avant de décoller, et ta trace apparaîtra la prochaine fois.</p>'}</section>
        ${x ? `<section class="p-carte"><h3>Ta finale ce jour-là</h3><div class="l-faits">${[['Pente', x.m.pente == null ? '—' : `${vg(x.m.pente)} %`, x.m.pente == null ? 'non mesurée' : `${deg(x.m.pente)}°`], ['Vitesse sol', x.m.v == null ? '—' : `${x.m.v} kt`, 'le vent la change'], ['Longueur', x.m.lf ? `${vg(x.m.lf / 1852)} NM` : '—', 'de finale']].map(([a, v, s]) => `<p><small>${a}</small><b>${v}</b><span>${s}</span></p>`).join('')}</div>
          <p class="p-mot">${r.n > 1 ? `${pl(r.n, 'posé')} ici, sur ${pl(r.jours, 'jour')}. ${r.Q.map(([q, n]) => `Piste ${esc(q)} : ${n}`).join(', ')}.${r.pente == null ? '' : ` Pente habituelle : ${vg(r.pente)} %.`}` : 'Un seul posé enregistré ici.'}</p></section>` : ''}
        <section class="p-carte"><h3>Ta note</h3><label class="me-l"><span>Ce que tu veux te rappeler ici</span><textarea rows="4" placeholder="Parking, point d'attente, arbres en finale…">${esc(lire(id))}</textarea></label><p class="u-etat" role="status"></p><div class="p-actes"><button type="button" class="p-bt" data-a="garder">Garder la note</button></div></section>
        <section class="p-carte"><h3>À savoir</h3><ul class="u-l"><li>C'est ton passé, pas la règle. Le circuit, sa hauteur et les interdits de survol sont sur la carte VAC du jour.</li><li>L'altitude et la position d'un téléphone ne sont pas celles d'un instrument.</li><li>Tout reste sur cet appareil.</li></ul></section>`;
    }
    z.addEventListener('click', (e) => {
      const c = e.target.closest('[data-i], [data-a]'); if (!c) return; if (c.dataset.i) { id = c.dataset.i; dessine(); z.querySelector(`[data-i="${id}"]`).focus({ preventScroll: true }); return; }
      if (c.dataset.a === 'voir') { const x = resume(L, id).d; K.ouvre('rejeu', { ap: x.ap, q: x.q, T: [{ P: x.P, n: jour(x.t), t: x.t, c: x.c }] }); return; }
      const all = store.get('adnotes', {}), v = z.querySelector('textarea').value.trim(), o = z.querySelector('.u-etat'); if (v) all[id] = v; else delete all[id]; store.set('adnotes', all); const ok = (store.get('adnotes', {})[id] || '') === v; o.textContent = ok ? 'Note gardée.' : 'Note non gardée : mémoire du navigateur pleine.'; o.classList.toggle('u-non', !ok);
    });
    dessine(); return () => { mort = true; };
  };
  Object.assign(window.AWW_memoire, { resume, face });
})();
