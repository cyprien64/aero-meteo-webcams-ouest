/* Tes « si… alors » : des limites écrites au calme avant le vol, relues au bon endroit en vol (redesign/envol.js) et dans « Je pars » (redesign/depart.js).
   Gardées par étape sur l'appareil (aww.siAlors, clé « LFBP>LFBZ »). Le site propose des phrases avec les chiffres du vol, le pilote choisit et réécrit. */
(function () {
  const A = window.AWW; if (!A) return;
  const { esc, store } = A, CLE = 'siAlors', MAX = 6, AVANT = 3, APRES = 3, deux = (n) => String(n).padStart(2, '0'), zt = (t) => { const d = new Date(t); return `${deux(d.getUTCHours())}:${deux(d.getUTCMinutes())}`; };
  const cle = (b) => `${b.dep}>${b.arr}`, lit = (b) => store.get(CLE, {})[cle(b)] || [];
  // où : « dep » (3 min après le décollage), « pt:NOM » (3 min avant ce point), « mi » (à mi-route de l'étape), « h:HH:MM » (heure UTC)
  const lieu = (ou) => (ou === 'mi' ? 'À mi-route' : ou === 'dep' ? `${APRES} min après le décollage` : ou[0] === 'h' ? `À ${ou.slice(2)} UTC` : `${AVANT} min avant ${ou.slice(3)}`);
  const phrase = (x) => `Si ${x.si}, alors ${x.alors}.`;

  // ---------- calcul
  // phrases à relire maintenant sur l'étape en cours. L : celles de l'étape ; legs, k : branches et branche en cours ; min : minutes jusqu'au prochain point, nmA : NM jusqu'à l'arrivée ; vus : { id } déjà répondues ; debut : heure du décollage de l'étape (ms). Une heure passée avant le décollage n'est pas de ce vol
  function dues(L, { legs, k, min, nmA, now, vus, debut = 0 }) {
    const et = legs[k].et, tot = legs.reduce((s, l) => s + (l.et === et ? l.dist : 0), 0), d = new Date(now), m = d.getUTCHours() * 60 + d.getUTCMinutes();
    return L.filter((x) => !vus[x.id] && (x.ou === 'mi' ? nmA <= tot / 2 : x.ou === 'dep' ? now - debut >= APRES * 6e4 : x.ou[0] === 'h' ? ((r) => r < 720 && now - r * 6e4 >= debut)((m - (+x.ou.slice(2, 4) * 60 + +x.ou.slice(5)) + 1440) % 1440)
      : legs.some((l, i) => l.et === et && l.to === x.ou.slice(3) && (i < k || (i === k && min <= AVANT)))));
  }
  // celle à montrer : une nouvelle passe devant une ancienne restée sans réponse, après 20 s. dits : { id: heure où elle a été lue }
  function choisit(D, dits, now) { const a = D.filter((x) => dits[x.id]).sort((x, y) => dits[y.id] - dits[x.id])[0], n = D.find((x) => !dits[x.id]); return n && (!a || now - dits[a.id] >= 2e4) ? n : a || n || null; }
  console.assert((() => { const legs = [{ et: 0, to: 'P1', dist: 20 }, { et: 0, to: 'P2', dist: 20 }, { et: 1, to: 'P1', dist: 9 }], t = Date.parse('2026-07-01T10:30:00Z'), L = ['pt:P1', 'pt:P2', 'mi', 'h:10:31', 'pt:ZZ'].map((ou, id) => ({ id, ou })), r = (o) => dues(L, { legs, k: 0, min: 9, nmA: 35, now: t, vus: {}, ...o }).map((x) => x.id).join();
    return r({}) === '' && r({ min: 3 }) === '0' && r({ k: 1, nmA: 20 }) === '0,2' && r({ k: 1, nmA: 20, vus: { 0: 1 } }) === '2' && r({ now: t + 6e4 }) === '3' && r({ now: t + 6e4, debut: t + 12e4 }) === '' && dues([{ id: 9, ou: 'dep' }], { legs, k: 0, min: 9, nmA: 35, now: t, vus: {}, debut: t - 18e4 }).length === 1 && !dues([{ id: 9, ou: 'dep' }], { legs, k: 0, min: 9, nmA: 35, now: t, vus: {}, debut: t - 6e4 }).length && choisit(L, {}, 1e6).id === 0 && choisit(L, { 0: 1e6 }, 1e6 + 9e3).id === 0 && choisit(L, { 0: 1e6 }, 1e6 + 2e4).id === 1 && choisit(L.slice(0, 2), { 0: 1e6, 1: 2e6 }, 9e6).id === 1 && choisit([], {}, 1) === null && r({ k: 2, nmA: 9 }) === ''; })(), 'si… alors : au bon endroit, une fois');
  // propositions pour une étape, avec ses propres chiffres ; une donnée absente ne donne rien
  function idees(b) {
    const G = b.legs, n = G.length, R = [], H = G.reduce((m, l, i) => (l.safe && l.safe.terrain > (m < 0 ? 0 : G[m].safe.terrain) ? i : m), -1), nom = (i) => ((A.aptByIcao || {})[i] || {}).name || i;
    const mi = G.reduce((s, l) => s + l.dist, 0) / 2; let d = 0, r = 0, c = 0, e0 = Infinity; G.forEach((l, i) => { r += l.fuel * Math.min(1, Math.max(0, (d + l.dist - mi) / l.dist)); d += l.dist; if (i < n - 1 && Math.abs(d - mi) < e0) { e0 = Math.abs(d - mi); c = i; } });   // r : carburant de la seconde moitié ; c : branche qui finit au point le plus proche du milieu
    R.push({ ou: n > 1 ? `pt:${G[0].to}` : 'mi', si: 'je ne vois pas le repère suivant', alors: `je fais demi-tour vers ${nom(b.f.dep)}` });
    if (H >= 0) R.push({ ou: H ? `pt:${G[H].from}` : 'dep', si: `les nuages m'obligent à descendre sous ${(Math.ceil((G[H].safe.terrain + 500) / 100) * 100).toLocaleString('fr-FR')} ft`, alors: 'je fais demi-tour tout de suite' });   // 500 ft au-dessus du relief le plus haut de la branche
    if (b.reqFuel > 0 && b.totFuel > 0 && Number.isFinite(r)) R.push({ ou: 'mi', si: `mes jauges montrent moins de ${Math.ceil(b.reqFuel - b.totFuel + r)} L`, alors: 'je me pose au terrain le plus proche avec du carburant' });   // reste de l'étape, réserve et dégagement compris
    const e = G[c].eto && +new Date(G[c].eto); if (n > 1 && e) R.push({ ou: `h:${zt(e + 6e5)}`, si: `je n'ai pas encore passé ${G[c].to}`, alors: 'je refais mon heure d\'arrivée et mon carburant' });   // dix minutes de retard
    return R;
  }
  console.assert((() => { const l = (from, to, terrain, fuel, dist = 10) => ({ from, to, fuel, dist, safe: terrain && { terrain }, eto: new Date('2026-07-01T10:25:00Z') }), b = { f: { dep: 'D', arr: 'A' }, legs: [l('D', 'P', 900, 8), l('P', 'Q', 1810, 6), l('Q', 'A', 0, 2, 4)], reqFuel: 45, totFuel: 20 }, r = idees(b), s = idees({ f: b.f, legs: [l('D', 'A', 0, 20)] });
    return r.length === 4 && r[0].ou === 'pt:P' && r[1].ou === 'pt:P' && idees({ ...b, legs: [l('D', 'P', 1810, 6), l('P', 'A', 900, 8)] })[1].ou === 'dep' && /sous 2\s400 ft/.test(r[1].si) && r[2].ou === 'mi' && /moins de 32 L/.test(r[2].si) && r[3].ou === 'h:10:35' && /passé P$/.test(r[3].si) && s.length === 1 && s[0].ou === 'mi'; })(), 'si… alors : propositions');

  // ---------- écran
  window.AWW_sialors = (z, trip) => {
    let et = 0, dit = '';
    const et0 = () => ({ dep: trip[et].f.dep, arr: trip[et].f.arr }), L = () => lit(et0()), ecrit = (l) => { const T = store.get(CLE, {}); if (l.length) T[cle(et0())] = l; else delete T[cle(et0())]; store.set(CLE, T); };
    const ajoute = (x) => { const l = L(); if (l.length >= MAX) dit = `${MAX} phrases au plus : en vol, tu n'en écouterais pas davantage.`; else if (l.some((y) => y.ou === x.ou && y.si === x.si)) dit = 'Cette phrase est déjà dans ta liste.'; else { ecrit([...l, { id: `${Date.now().toString(36)}-${l.length}`, ...x }]); dit = 'Ajoutée.'; } };
    function dessine() {
      const b = trip[et], l = L(), I = idees(b).filter((x) => !l.some((y) => y.ou === x.ou && y.si === x.si)), pts = b.legs.map((g) => g.to), fin = +b.eta || 0, heures = (x) => { const m = (t) => { const d = new Date(t); return d.getUTCHours() * 60 + d.getUTCMinutes(); }, h = +x.ou.slice(2, 4) * 60 + +x.ou.slice(5); return (h - m(b.depT) + 1440) % 1440 > (fin - b.depT) / 6e4 + 60; },
        perdu = (x) => (x.ou.startsWith('pt:') && !pts.includes(x.ou.slice(3)) ? 'Ce point n\'est plus sur ta route : elle ne sera pas relue.' : x.ou[0] === 'h' && fin && heures(x) ? 'Cette heure n\'est pas pendant ce vol : change-la.' : '');
      z.innerHTML = `${trip.length > 1 ? `<div class="t-idees sa-et" role="group" aria-label="Étape">${trip.map((y, i) => `<button type="button" data-et="${i}" aria-pressed="${i === et}">${esc(y.f.dep)} → ${esc(y.f.arr)}</button>`).join('')}</div>` : ''}
        <section class="p-carte"><h3>Tes limites pour ce vol</h3>${l.length ? `<ul class="sa-l">${l.map((x) => `<li><div><small>${esc(lieu(x.ou))}</small><p>Si <b>${esc(x.si)}</b>, alors <b>${esc(x.alors)}</b>.</p>${perdu(x) ? `<em>${perdu(x)}</em>` : ''}</div><button type="button" class="p-bt" data-ote="${esc(x.id)}" aria-label="Retirer : ${esc(phrase(x))}">Retirer</button></li>`).join('')}</ul>` : '<p>Décide maintenant, au calme. En vol, le site te relira ta phrase au bon endroit.</p>'}<p class="sa-dit" role="status">${esc(dit)}</p></section>
        ${I.length ? `<section class="p-carte"><h3>Idées pour ce vol</h3><ul class="sa-l">${I.map((x, i) => `<li><div><small>${esc(lieu(x.ou))}</small><p>Si ${esc(x.si)}, alors ${esc(x.alors)}.</p></div><button type="button" class="p-bt" data-idee="${i}" aria-label="Ajouter : ${esc(phrase(x))}">Ajouter</button></li>`).join('')}</ul></section>` : ''}
        <section class="p-carte"><h3>Écrire la tienne</h3><form class="sa-f"><label>Où la relire<select name="ou"><option value="mi">À mi-route</option><option value="dep">${lieu('dep')}</option>${[...new Set(pts)].map((p) => `<option value="pt:${esc(p)}">${esc(lieu(`pt:${p}`))}</option>`).join('')}<option value="h">À une heure précise</option></select></label><label data-h hidden>Heure UTC<input type="time" name="h"></label>
          <label>Si<input name="si" maxlength="90" required placeholder="je ne vois pas les collines"></label><label>Alors<input name="alors" maxlength="90" required value="je fais demi-tour"></label><button type="submit" class="p-bt p-fort">Ajouter ma limite</button></form></section>
        <section class="p-carte"><h3>À savoir</h3><ul class="u-l"><li>En vol, la phrase s'affiche et se lit à voix haute. Tu réponds « Tout va bien » ou « Je le fais ».</li><li>Le site ne vérifie pas la condition : toi seul vois dehors.</li><li>Elles restent sur cet appareil et reviennent chaque fois que tu refais ce trajet. Relis les chiffres : ils datent du jour où tu les as écrits.</li></ul></section>`;
      z.__idees = I;
    }
    z.addEventListener('change', (e) => { if (e.target.name !== 'ou') return; const h = z.querySelector('[data-h]'), on = e.target.value === 'h'; h.hidden = !on; h.querySelector('input').required = on; });
    z.addEventListener('submit', (e) => { e.preventDefault(); const f = e.target, v = (n) => f.elements[n].value.trim().replace(/[.\s]+$/, ''), si = v('si').replace(/^si\s+/i, ''), alors = v('alors').replace(/^alors\s+/i, ''); if (!si || !alors) return; ajoute({ ou: f.elements.ou.value === 'h' ? `h:${v('h')}` : f.elements.ou.value, si, alors }); dessine(); });
    z.addEventListener('click', (e) => { const c = e.target.closest('[data-et], [data-ote], [data-idee]'); if (!c) return; if (c.dataset.et) { et = +c.dataset.et; dit = ''; } else if (c.dataset.ote) { ecrit(L().filter((x) => x.id !== c.dataset.ote)); dit = 'Retirée.'; } else ajoute(z.__idees[+c.dataset.idee]); dessine(); const s = c.dataset.et ? z.querySelector(`[data-et="${et}"]`) : z.querySelector('[data-idee], [data-ote], [name="ou"]'); if (s) s.focus({ preventScroll: true }); });
    dessine();
  };
  Object.assign(window.AWW_sialors, { dues, choisit, idees, lit, lieu, phrase });
})();
