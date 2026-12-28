/* Vol en vallée : la place libre de chaque côté de la route, le dernier point de demi-tour, la montée avant chaque passage, et la route de mauvais temps.
   Calcul : prep-vallee.js. Jamais de vert : au mieux « possible, à surveiller » (choix du pilote, 28/12/2026). */
(function () {
  const nb = (x) => Math.round(x).toLocaleString('fr-FR'), cent = (x) => nb(Math.round(x / 100) * 100), nm1 = (x) => x.toLocaleString('fr-FR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }), NM = 1852;
  // 2 : demi-tour impossible quelque part ; 1 : possible, à surveiller ; 0 : rien à juger ; null : relief non lu
  function niveau(v) { return !v ? 0 : v.err ? null : v.ko.some((k) => !k.col) ? 2 : v.ko.length || v.vallee >= 1 || v.autour ? 1 : 0; }
  console.assert(niveau(null) === 0 && niveau({ err: true, ko: [] }) === null && niveau({ ko: [{}], vallee: 3 }) === 2 && niveau({ ko: [{ col: true }], vallee: 3 }) === 1 && niveau({ ko: [], vallee: 4 }) === 1 && niveau({ ko: [], vallee: 0 }) === 0 && niveau({ ko: [], vallee: 0, autour: 2 }) === 1, 'vallée : niveau');
  // points lus, coupés en morceaux continus
  const morceaux = (P) => P.reduce((L, p) => { const d = L[L.length - 1]; if (d && p.along - d[d.length - 1].along <= .4) d.push(p); else L.push([p]); return L; }, []);
  console.assert(morceaux([{ along: 1 }, { along: 1.25 }, { along: 5 }]).length === 2, 'vallée : morceaux');

  // vue de dessus : la route au milieu, la place libre de chaque côté (2 NM au plus)
  function dessus(b, v) {
    const W = 720, H = 240, M = 2 * NM, x0 = v.P[0].along, x1 = v.P[v.P.length - 1].along, e = Math.max(1, x1 - x0), X = (a) => (a - x0) / e * W, Y = (m) => H / 2 - m / M * (H / 2 - 14);
    const L = morceaux(v.P).map((S) => { const f = (k, s) => S.flatMap((p) => { const y = Y(s * p[k]).toFixed(1); return [`${X(p.along).toFixed(1)},${y}`, `${X(Math.min(p.along + .25, x1)).toFixed(1)},${y}`]; }); return `<polygon class="v-libre" points="${[...f('g', 1), ...f('d', -1).reverse()].join(' ')}"/>`; }).join('');
    const ko = v.ko.map((k) => `<rect class="${k.col ? 'v-col' : 'v-ko'}" x="${X(k.from).toFixed(1)}" y="0" width="${Math.max(5, X(Math.min(x1, k.to + .25)) - X(k.from)).toFixed(1)}" height="${H}"/>${k.dernier != null && k.dernier >= x0 - .5 ? `<line class="v-dt" x1="${Math.max(2, X(k.dernier)).toFixed(1)}" x2="${Math.max(2, X(k.dernier)).toFixed(1)}" y1="0" y2="${H}"/>` : ''}`).join('');
    return `<svg viewBox="0 0 ${W} ${H}" class="v-dessus" role="img" aria-label="Place libre de chaque côté de la route, de ${Math.round(x0)} à ${Math.round(x1)} NM">${L}${ko}<line class="v-route" x1="0" x2="${W}" y1="${H / 2}" y2="${H / 2}"/><text class="v-t" x="8" y="24">2 NM à gauche</text><text class="v-t" x="8" y="${H - 10}">2 NM à droite</text></svg>
      <div class="v-axe"><span>${Math.round(x0)} NM</span><span>depuis ${window.AWW.esc(b.f.dep)}</span><span>${Math.round(x1)} NM</span></div>`;
  }

  window.AWW_vallee = (z, trip) => {
    const A = window.AWW, PV = A.prep, K = window.AWW_kit, esc = A.esc, T = (trip || []).filter((b) => b.vallee || b.mountain);
    if (!T.length) { z.innerHTML = '<p class="p-vide">Le relief reste bas sous cette route : pas de vallée à vérifier.</p>'; return; }
    let i = 0, R = PV.reglageVallee(), trouve = null, seq = 0;
    z.innerHTML = `${T.length > 1 ? `<label class="v-choix">Étape<select data-v="etape">${T.map((b, n) => `<option value="${n}">${esc(b.f.dep)} → ${esc(b.f.arr)}</option>`).join('')}</select></label>` : ''}<section class="p-carte v-tete"></section>
      <section class="p-carte"><h3>Ton demi-tour</h3><div class="v-regl"><label>Inclinaison<select data-v="incl">${[20, 25, 30, 35, 40, 45].map((x) => `<option value="${x}"${x === R.incl ? ' selected' : ''}>${x}°</option>`).join('')}</select></label><label>Vitesse en virage (kt)<input type="number" inputmode="numeric" min="50" max="160" step="5" data-v="vit" value="${R.vit || ''}" placeholder="croisière"></label></div><p class="v-place"></p></section>
      <section class="p-carte v-montee"></section><section class="p-carte v-bis"></section>
      <p class="p-mot">Calcul d'aide, sur un relief lu tous les 150 m de chaque côté. Ni câbles, ni arbres, ni rabattants. Non jugé à moins de 3 NM des terrains de départ et d'arrivée. Vole du côté droit de la vallée, sauf Chamonix et Mont-Blanc, pour avoir toute la largeur au demi-tour. Le vol en vallée s'apprend avec un instructeur.</p>`;
    const $ = (s) => z.querySelector(s), b = () => T[i];
    function tete() {
      const v = b().vallee, n = niveau(v), t = $('.v-tete'); t.dataset.lv = n ?? 'x';
      const titre = n === null ? 'Relief non lu' : n === 2 ? 'Demi-tour impossible par endroits' : n === 1 ? 'Possible, à surveiller' : 'Pas de vol entre deux versants';
      const mot = n === null ? 'La place pour un demi-tour n\'est pas vérifiée. Recalcule avec du réseau.' : n === 0 ? 'À l\'altitude prévue, aucun versant ne te serre des deux côtés. <b>Non jugé</b> à moins de 3 NM des terrains. Le passage du relief est dans « Vol en montagne ».' : `${v.vallee >= 1 ? `${Math.round(v.vallee)} NM entre deux versants. ` : ''}${v.autour ? '<b>Départ ou arrivée entre deux versants, non jugé à moins de 3 NM des terrains :</b> vois la carte VAC.' : ''}`;
      const L = ((v && v.ko) || []).map((k) => `<li><b>${nm1(k.from)} à ${nm1(k.to + .25)} NM</b> : ${k.col ? `passage étroit, ${nb(k.L)} m libres. Décide avant de t'y engager.` : k.bloque ? `${k.sousPied < 0 ? 'relief plus haut que' : 'relief à moins de 500 ft sous'} ton altitude prévue (${cent(k.alt)} ft).` : `${nb(k.L)} m libres, il en faut ${nb(k.besoin)} à ${cent(k.alt)} ft.`} ${k.dernier != null ? `<b class="v-der">Dernier demi-tour : ${nm1(k.dernier)} NM</b>` : 'Aucun point de demi-tour juste avant.'}</li>`).join('');
      t.innerHTML = `<h3>${titre}</h3>${mot ? `<p>${mot}</p>` : ''}${v && v.P && v.P.length ? dessus(b(), v) : ''}${L ? `<ul class="v-l">${L}</ul>` : ''}${n ? '<div class="p-actes"><button type="button" class="p-bt" data-a="voir">Voir depuis le poste de pilotage</button></div>' : ''}`;
      const tas = R.vit || b().f.tas, d = PV.demiTour(tas, R.incl, 0), x = PV.demiTour(tas, R.incl, null);
      $('.v-place').innerHTML = `Il te faut <b>${nb(d.besoin)} m</b> de large à ${Math.round(tas)} kt, et <b>${nb(x.besoin)} m</b> si le vent est inconnu : le virage, sa dérive et 150 m de marge.${R.incl > 30 ? ` À ${R.incl}°, la vitesse de décrochage monte de ${Math.round((1 / Math.sqrt(Math.cos(R.incl * Math.PI / 180)) - 1) * 100)} %.` : ''}`;
    }
    function montee() {
      const L = ((b().mountain && b().mountain.legs) || []).map((m) => { const a = PV.altiPrevue(b(), m.hi.along), ok = a >= m.minAlt - 50; return `<li data-ok="${+ok}"><b>${esc(m.lg.from)} → ${esc(m.lg.to)}</b>, à ${Math.round(m.hi.along)} NM : ${ok ? `prévu vers ${cent(a)} ft, il en faut ${nb(m.minAlt)}.` : `<b>trop bas, ${cent(a)} ft prévus et il en faut ${nb(m.minAlt)}.</b> Monte avant de t'engager.`}</li>`; });
      $('.v-montee').innerHTML = `<h3>Montée avant chaque passage</h3>${L.length ? `<ul class="v-l">${L.join('')}</ul><p class="p-mot">${b().f.T && b().f.T.climb && b().f.T.climb.table ? 'Montée lue dans le tableau du manuel, sans vent.' : 'Le site n\'a pas le tableau de montée de cet avion : 400 ft par NM comptés, à vérifier dans le manuel.'}</p>` : '<p>Aucun passage élevé sur cette étape.</p>'}`;
    }
    function bis(etat) {
      const g = b().bis, r = trouve || g, txt = r && `<p><b>${r.nm} NM, ${Math.floor(r.min / 60)} h ${String(r.min % 60).padStart(2, '0')}</b>${r.relief != null ? ` · relief le plus haut sous la route : ${nb(r.relief)} ft` : ''}<br>${esc(r.noms.join(' → '))}</p>`;
      $('.v-bis').innerHTML = `<h3>Route de mauvais temps</h3>${etat ? `<p role="status">${etat}</p>` : r ? txt : '<p>Le chemin le plus bas par les vallées, à préparer avant de partir. Il se garde avec ce trajet et se dessine en pointillés sur la carte.</p>'}
        <div class="p-actes">${r && !etat ? `${trouve ? '<button type="button" class="p-bt" data-a="garde">Garder avec ce vol</button>' : ''}<button type="button" class="p-bt" data-a="prends">La préparer</button>${g && !trouve ? '<button type="button" class="p-bt" data-a="oublie">Oublier</button>' : ''}` : ''}${etat ? '' : `<button type="button" class="p-bt" data-a="cherche">${r ? 'Chercher à nouveau' : 'Chercher'}</button>`}</div>
        ${r ? '<p class="p-mot">Choisie sur le relief seul. Espaces, NOTAM, météo et demi-tour ne sont vérifiés que si tu la prépares.</p>' : ''}`;
    }
    const tout = () => { if (b().vallee && !b().vallee.err) Object.assign(b().vallee, PV.rejuge(b(), R), { reglage: R }); tete(); montee(); bis(); };
    z.addEventListener('change', (e) => {
      const v = e.target.dataset.v; if (!v) return;
      if (v === 'etape') { i = +e.target.value; trouve = null; seq++; } else { const x = Math.round(+e.target.value); PV.store.set('vallee', { ...PV.store.get('vallee', {}), [v]: v === 'vit' && !(x >= 50 && x <= 160) ? null : x }); R = PV.reglageVallee(); if (v === 'vit') e.target.value = R.vit || ''; T.forEach((q) => { if (q.vallee && !q.vallee.err) Object.assign(q.vallee, PV.rejuge(q, R), { reglage: R }); }); }
      tout(); PV.redessine(); if (v !== 'etape') $('.v-place').insertAdjacentHTML('beforeend', ' <b>Le verdict du vol reprendra ce réglage au prochain calcul.</b>');
    });
    z.addEventListener('click', async (e) => {
      const a = (e.target.closest('[data-a]') || { dataset: {} }).dataset.a; if (!a) return;
      if (a === 'voir') { const v = b().vallee, k = v.ko[0]; K.ouvre('survol', { trip, vers: { et: trip.indexOf(b()), nm: Math.max(0, (k ? k.dernier ?? k.from : v.P[0].along) - 2) } }); }   // 2 NM avant le dernier demi-tour, ou à l'entrée de la vallée
      if (a === 'garde') { PV.gardeBis(b(), trouve); trouve = null; bis(); PV.redessine(); }
      if (a === 'oublie') { PV.gardeBis(b(), null); bis(); PV.redessine(); }
      if (a === 'prends') { K.prepare({ ...A.store.get('prep2.form', {}), dep: b().f.dep, arr: b().f.arr, wps: (trouve || b().bis).wps }); }
      if (a === 'cherche') { const my = ++seq, q = b(); bis('Lecture du relief à 15 NM de chaque côté…'); try { const r = await PV.chercheBis(q); if (my !== seq) return; trouve = r; bis(r ? '' : null); if (!r) $('.v-bis p').textContent = 'Aucun chemin plus bas à moins de 15 NM : ta route passe déjà au plus bas.'; } catch (x) { console.warn('route de mauvais temps', x); if (my === seq) { bis(); $('.v-bis p').textContent = 'Relief non lu : réessaie avec du réseau.'; } } }
    });
    tout(); return () => { seq++; };
  };
})();
