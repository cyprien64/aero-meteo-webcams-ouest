/* Perdu ! : l'avion est quelque part près de la route, GPS éteint. Vue 3D depuis le cockpit (moteur de redesign/survol.js, sans aucun nom), cap et montre ; le pilote touche la carte où il pense être.
   L'endroit est tiré au sort : le même vol, avec un cap et une vitesse un peu faux, comme un vent mal prévu. Le site rend l'erreur en NM et les repères qui étaient visibles. Un exercice : rien n'est compté ailleurs. */
(function () {
  const A = window.AWW, PV = A && A.prep, L = A && A.L; if (!PV || !L) return;
  const { esc, store } = A, K = window.AWW_kit, R = Math.PI / 180, PAS = .15, RECUL = .6, PLUS = 3, INDICES = 2, v1 = (v) => v.toFixed(1).replace('.', ','), trois = (v) => String(Math.round(v + 360) % 360 || 360).padStart(3, '0');

  // ---------- calcul
  // B : branches { a, tc, hm, dist, gs, from, ft } ; h : hasard (0 à 1). Rend le dernier point sûr, l'heure écoulée (min), la vraie route et la vraie position
  function tire(B, h) {
    const C = B.filter((b) => b.dist >= 7 && b.gs > 40), b = C[Math.floor(h() * C.length)]; if (!b) return null;
    const max = Math.min(15, b.dist / b.gs * 60 - .5), min = Math.min(6, max - .5), T = Math.round(min + h() * (max - min)), err = (h() < .5 ? -1 : 1) * (6 + 10 * h()), gs = b.gs * (.85 + .3 * h()), tc = (b.tc + err + 360) % 360;
    return { b, T, tc, gs, vrai: PV.destPt(b.a, tc, gs * T / 60), estime: PV.destPt(b.a, b.tc, b.gs * T / 60) };
  }
  // repères à moins de 6 NM : villes, autoroutes, rivières, lacs ; h : position par rapport au nez, en heures (12 : devant)
  function reperes(D, p, tc, max = 6) {
    const S = [], ici = (q) => Math.abs(q[0] - p[0]) < .12 && Math.abs(q[1] - p[1]) < .17, mets = (k, n, q, w) => { const d = PV.distNm(p, q); if (d <= max) S.push({ k, n, d, w, p: q, h: Math.round((PV.bearing(p, q) - tc + 720) % 360 / 30) % 12 || 12 }); };
    for (const [n, la, lo, pop] of D.towns || []) if (pop >= 1500 && ici([la, lo])) mets('ville', n, [la, lo], Math.log10(pop));
    for (const [k, E, w] of [['autoroute', D.mw, 5], ['rivière', D.rv, 4.6]]) for (const n in E || {}) { const q = E[n].filter(ici).sort((a, b) => PV.distNm(p, a) - PV.distNm(p, b))[0]; if (q) mets(k, n, q, w); }
    for (const [n, la, lo, km2] of D.lk || []) if (ici([la, lo])) mets('lac', n, [la, lo], 4 + km2 / 50);
    return S.sort((a, b) => b.w - b.d * .4 - (b.h > 3 && b.h < 9 ? 2 : 0) - (a.w - a.d * .4 - (a.h > 3 && a.h < 9 ? 2 : 0)));
  }
  const ou = (x) => `${x.d < .5 ? 'juste dessous' : `${x.h === 12 ? 'devant toi' : x.h === 6 ? 'derrière toi' : `à tes ${x.h} h`}, à ${v1(x.d)}\u00a0NM`}`, nomme = (x) => (x.k === 'ville' || x.k === 'lac' ? x.n : x.k === 'autoroute' ? `l'autoroute ${x.n}` : `la rivière ${x.n}`);
  // plusieurs tirages : un endroit sans deux repères devant ne s'apprend pas
  function place(B, D, h) { let m = null; for (let i = 0; i < 40; i++) { const t = tire(B, h); if (!t) return null; t.rep = reperes(D, t.vrai, t.tc); const n = t.rep.filter((x) => x.h <= 3 || x.h >= 9).length; if (!m || n > m.n) m = { ...t, n }; if (n >= 2 && PV.distNm(t.vrai, t.estime) >= 1) return t; } return m; }
  const juge = (e) => (e <= 1.5 ? ['Bien vu', 'Tu sais où tu es.'] : e <= 4 ? ['Pas loin', 'Assez près pour retrouver ta route avec un repère de plus.'] : ['Perdu', 'À cette distance, tu peux entrer dans un espace sans le savoir.']);
  console.assert((() => {
    let s = 7; const h = () => (s = s * 16807 % 2147483647) / 2147483647, B = [{ a: [43.38, -.42], tc: 276, hm: 275, dist: 48, gs: 100, from: 'LFBP', ft: 2500 }, { a: [43, 0], tc: 90, dist: 3, gs: 100 }], D = { towns: [['Devant', 43.49, -.42, 9000], ['Derrière', 43.31, -.42, 9000], ['Loin', 44, -.42, 90000], ['Hameau', 43.42, -.42, 200]], mw: { A64: [[43.4, -.38], [43.42, -.36]] }, rv: {}, lk: [] };
    for (let i = 0; i < 200; i++) { const t = tire(B, h), d = PV.distNm(t.vrai, t.estime); if (t.b !== B[0] || t.T < 6 || t.T > 15 || d > 9 || Math.abs(PV.distNm(t.b.a, t.vrai) - t.gs * t.T / 60) > .05) return false; }
    const r = reperes(D, [43.4, -.42], 0), n = Object.fromEntries(r.map((x) => [x.n, x])); return r.length === 3 && r[2].n === 'Derrière' && n.Devant.h === 12 && Math.abs(n.Devant.d - 5.4) < .1 && n['Derrière'].h === 6 && n.A64.h === 3 && ou({ d: 2.14, h: 10 }) === 'à tes 10 h, à 2,1\u00a0NM' && tire([B[1]], h) === null && juge(1)[0] === 'Bien vu' && juge(5)[0] === 'Perdu' && trois(0) === '360' && trois(-5) === '355'; })(), 'perdu : position, repères et heures');

  // ---------- écran
  const SANS = (id) => { const a = A.aptByIcao[id], tc = Math.floor(Math.random() * 36) * 10; return [{ a: [+a.la, +a.lo], tc, hm: tc, dist: 30, gs: 100, from: id, ft: null }]; };   // aucun vol préparé : un cap au hasard depuis mon terrain
  window.AWW_perdu = async (z, trip) => {
    let fini = false, api = null, stop = null, carte = null, ro = null, e = null, D = null; const calme = matchMedia('(prefers-reduced-motion: reduce)').matches;
    try { D = await A.getJSON('data/landmarks.json', 'default'); } catch (x) { z.innerHTML = '<p class="p-vide" role="alert">Repères non chargés : vérifie le réseau, puis rouvre cet écran.</p>'; return null; }
    const nom = (i) => (A.aptByIcao[i] || {}).name || i, heure = (t) => new Date(t).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }), $ = (s) => z.querySelector(s);
    const coupe = () => { if (stop) stop(); stop = api = null; if (ro) ro.disconnect(); ro = null; if (carte) carte.remove(); carte = null; };
    function partie() {
      coupe(); const legs = trip && trip.length ? trip.flatMap((b) => b.legs.map((l) => ({ a: l.a, tc: l.tc, hm: l.hm ?? l.tm ?? l.tc, dist: l.dist, gs: l.gs, from: l.from, ft: l.ft || b.f.ft || null, t: +l.eto - l.min * 6e4 }))) : [], f = store.get('prep2.form', {}), chez = [...A.favs(), f.dep, 'LFBP'].find((i) => A.aptByIcao[i]);
      let t = place(legs, D, Math.random); const libre = !t; for (let i = 0; libre && i < 30; i++) { const q = place(SANS(chez), D, Math.random); if (!t || q.n === undefined || q.n > (t.n ?? 99)) t = q; if (q.n === undefined) break; }   // vers la mer : on tire un autre cap
      const t0 = t.b.t || (() => { const d = new Date(); d.setHours(10, 12, 0, 0); return +d; })(); e = { ...t, t0, plus: 0, ind: 0, choix: null, rendu: false };
      z.innerHTML = `<section class="p-carte pe-q"><p>Dernier point sûr : <b>${esc(nom(t.b.from))}</b> à <b>${heure(t0)}</b>. Cap <b>${trois(t.b.hm)}°</b>, ${Math.round(t.b.gs)} kt prévus. Le GPS est mort. <b class="pe-h"></b></p></section>
        <div class="pe-deux"><div class="pe-vue"><p class="pe-att" role="status">Chargement de la vue…</p></div><div class="pe-carte" role="application" aria-label="Carte : touche l'endroit où tu penses être"></div></div>
        <p class="pe-aide" role="status">Regarde dehors, glisse pour tourner la tête, puis touche la carte où tu penses être.</p>
        <div class="p-actes pe-b"><button type="button" class="p-bt p-fort" data-e="la" disabled>Je suis là</button><button type="button" class="p-bt" data-e="plus">Voler 1 min de plus</button><button type="button" class="p-bt" data-e="indice">Un indice</button></div><div class="pe-res"></div>`;
      montre(); vue(); plan();
    }
    const vraie = () => PV.destPt(e.b.a, e.tc, e.gs * (e.T + e.plus) / 60), estime = () => PV.destPt(e.b.a, e.b.tc, e.b.gs * (e.T + e.plus) / 60);
    const montre = () => { $('.pe-h').textContent = `Il est ${heure(e.t0 + (e.T + e.plus) * 6e4)}. Où es-tu ?`; const p = $('[data-e="plus"]'), i = $('[data-e="indice"]'); p.disabled = e.rendu || e.plus >= PLUS || !api; i.disabled = e.rendu || e.ind >= INDICES; $('[data-e="la"]').disabled = e.rendu || !e.choix; };
    // la vraie route, droite, jusqu'à trois minutes plus loin ; RECUL : au bord de la trace, le moteur croit à un virage
    function vue() {
      const box = $('.pe-vue'), hote = document.createElement('div'), moi = e, p0 = PV.destPt(vraie(), e.tc + 180, RECUL), tot = RECUL * 2 + e.gs * PLUS / 60, n = Math.ceil(tot / PAS), dp = Math.min(2, devicePixelRatio || 1), diff = e.tc - e.b.hm; hote.className = 'pe-moteur'; box.append(hote);
      const S = Array.from({ length: n + 1 }, (_, i) => { const [la, lo] = PV.destPt(p0, e.tc, i * PAS); return { x: i * PAS, la, lo, t: e.t0 + e.T * 6e4, h: e.b.ft, ft: 1e5, tc: diff, l: { gs: e.gs, tc: diff, tm: 0 } }; }), m = S[Math.floor(n / 2)];   // le compas montre le cap tenu, pas la vraie route
      window.AWW_survol(hote, [], { film: { S, TOT: n * PAS, lieux: [], t: jourClair(e.t0), milieu: [m.la, m.lo], get L() { return Math.round(box.clientWidth * dp); }, get H() { return Math.round(box.clientHeight * dp); }, apres() {}, async pret(a) {
        if (fini || e !== moi) return; api = a; const at = $('.pe-att'); at.hidden = true; box.dataset.pret = '1'; a.va(RECUL, { vue: 'poste', az: 0, inc: 0, zoom: 1 }); montre(); hote.querySelector('.s-vue').setAttribute('aria-label', 'Vue depuis le cockpit. Flèches : tourner la tête.');
        await a.photos(); for (let i = 0; i < 4 && !a.fini() && a.besoin(); i++) await a.charge(); box.dataset.photo = '1';
      } } }).then((f) => { if (fini || e !== moi) { if (f) f(); return; } stop = f; if (!f) { const at = $('.pe-att'); hote.hidden = true; at.hidden = false; at.textContent = 'Cet appareil ne permet pas la vue en 3D : joue avec le cap, la montre et les indices.'; } const et = hote.querySelector('.s-etat'); if (et) new MutationObserver(() => { const at = $('.pe-att'); if (at && !api) at.textContent = et.textContent; }).observe(et, { childList: true, characterData: true, subtree: true }); }, (x) => { console.error('perdu', x); });
    }
    const jourClair = (t) => { const d = new Date(t); d.setHours(11, 0, 0, 0); return d; };   // toujours de jour : on apprend à lire le sol
    const point = (p, c, n) => L.circleMarker(p, { radius: 9, color: '#fff', weight: 3, fillColor: c, fillOpacity: 1, interactive: false }).addTo(carte).bindTooltip(n, { permanent: true, direction: 'top', offset: [0, -8], className: 'pe-nom' });
    function plan() {
      const hote = $('.pe-carte'), moi = e; carte = window.AWW_minicarte(hote); let m = null;
      const loin = PV.destPt(e.b.a, e.b.tc, Math.min(e.b.dist, 40)); L.polyline([e.b.a, loin], { color: '#C2188B', weight: 4, opacity: .85, interactive: false }).addTo(carte); point(e.b.a, '#14315F', esc(e.b.from)); carte.invalidateSize(); carte.fitBounds([e.b.a, loin], { padding: [30, 30], maxZoom: 10, animate: false });
      const mets = (ll) => { if (e !== moi || e.rendu) return; e.choix = [ll.lat, ll.lng]; if (m) m.setLatLng(ll); else m = L.circleMarker(ll, { radius: 10, color: '#fff', weight: 3, fillColor: '#E07A00', fillOpacity: 1, interactive: false }).addTo(carte); $('.pe-aide').textContent = 'Touche encore la carte pour changer, ou valide avec « Je suis là ».'; montre(); };
      carte.on('click', (x) => mets(x.latlng)); hote.tabIndex = 0; hote.addEventListener('keydown', (x) => { if (x.key === 'Enter' && x.target === hote) { x.preventDefault(); mets(carte.getCenter()); } });   // au clavier : flèches pour déplacer la carte, Entrée au centre
      ro = new ResizeObserver(() => { if (carte) carte.invalidateSize(); }); ro.observe(hote);
    }
    function avance() {
      if (!api || e.plus >= PLUS) return; const a = api, de = RECUL + e.gs * e.plus / 60, moi = e; e.plus++; const a2 = RECUL + e.gs * e.plus / 60, d0 = performance.now(); montre();
      const pas = (t) => { if (fini || e !== moi || a.fini()) return; const u = calme ? 1 : Math.min(1, (t - d0) / 2500); a.va(de + (a2 - de) * Math.max(0, u), {}); if (u < 1) requestAnimationFrame(pas); else if (a.besoin()) a.charge(); }; requestAnimationFrame(pas);
    }
    function indice() {
      const r = reperes(D, vraie(), e.tc).filter((x) => x.h <= 3 || x.h >= 9), x = r[e.ind]; e.ind++; $('.pe-aide').textContent = x ? `Indice : tu vois ${nomme(x)} ${ou(x)}.` : 'Pas d\'autre repère connu du site par ici. Pars du cap et de la montre.'; montre();
    }
    function rends() {
      if (!e.choix || e.rendu) return; e.rendu = true; const p = vraie(), q = estime(), err = PV.distNm(e.choix, p), de = PV.distNm(q, p), J = juge(err), r = reperes(D, p, e.tc).slice(0, 4), ec = ((e.tc - e.b.tc + 540) % 360) - 180;
      const T = [...store.get('perdu', []), Math.round(err * 10) / 10].slice(-20); store.set('perdu', T); const m5 = T.slice(-5).sort((a, b) => a - b);
      L.polyline([e.b.a, p], { color: '#14622E', weight: 4, dashArray: '2 8', interactive: false }).addTo(carte); L.polyline([e.choix, p], { color: '#E07A00', weight: 3, interactive: false }).addTo(carte); point(p, '#14622E', 'Tu étais ici'); point(q, '#5B6B85', 'Cap et montre'); carte.fitBounds([e.b.a, p, q, e.choix], { padding: [46, 46], maxZoom: 11, animate: !calme });
      $('.pe-aide').textContent = ''; $('.pe-b').hidden = true; $('.pe-res').innerHTML = `<section class="p-carte"><h3>${J[0]} : ${v1(err)} NM d'erreur</h3><p>${J[1]}</p><p>${err <= de ? `Le cap et la montre seuls te mettaient à ${v1(de)} NM : tes yeux ont aidé.` : `Le cap et la montre seuls te mettaient à ${v1(de)} NM, plus près que toi. Pars toujours de là, puis cherche un repère autour.`}</p><p>Le vent t'a poussé de ${Math.round(Math.abs(ec))}° vers la ${ec > 0 ? 'droite' : 'gauche'}, et tu allais ${Math.abs(e.gs - e.b.gs) < 3 ? 'à la vitesse prévue' : `${Math.round(Math.abs(e.gs - e.b.gs))} kt ${e.gs > e.b.gs ? 'plus vite' : 'moins vite'} que prévu`}.</p></section>
        ${r.length ? `<section class="p-carte"><h3>Ce qui t'aurait aidé</h3><ul class="u-l">${r.map((x) => `<li><b>${esc(nomme(x).replace(/^./, (c) => c.toUpperCase()))}</b> : ${ou(x)}</li>`).join('')}</ul></section>` : ''}
        <section class="p-carte"><h3>En vrai</h3><p>Note l'heure, garde ton cap et une altitude sûre. Cherche un grand repère, et seulement ensuite son nom sur la carte. Appelle vite le SIV : il peut te situer. Sans réponse, 121,500.</p>${T.length > 2 ? `<p>Ton erreur habituelle, sur tes ${m5.length} derniers essais : ${v1(m5[Math.floor(m5.length / 2)])} NM.</p>` : ''}<div class="p-actes"><button type="button" class="p-bt p-fort" data-e="encore">Un autre endroit</button></div></section>`; montre(); $('.pe-res h3').tabIndex = -1; $('.pe-res h3').focus({ preventScroll: true }); $('.pe-res').scrollIntoView({ behavior: calme ? 'auto' : 'smooth', block: 'nearest' });
    }
    z.addEventListener('click', (x) => { const b = x.target.closest('[data-e]'); if (!b) return; ({ la: rends, plus: avance, indice, encore: () => { partie(); z.scrollTop = 0; } })[b.dataset.e](); });
    partie(); window.AWW_perdu.etat = () => e && { vrai: vraie(), estime: estime(), rep: reperes(D, vraie(), e.tc) };   // lu par les tests
    return () => { fini = true; coupe(); };
  };
  Object.assign(window.AWW_perdu, { tire, reperes, juge });
})();
