/* « Et si ? » : deux versions du même vol côte à côte. La version A est le résultat affiché ; la B refait tout le calcul (buildTrip) avec ce que le pilote change.
   Aucun calcul de vol ici : des faits comparés, jamais un conseil de choix. Rien n'est remplacé tant que le pilote ne garde pas la version B. */
(function () {
  const A = window.AWW, K = window.AWW_kit, PV = A && A.prep; if (!PV || !K) return;
  const { esc } = A, AVIS = ['On peut partir', 'À surveiller', 'Ne pas partir'], CG = { ok: 'dans les limites', out: 'hors limites', unknown: 'non vérifié' };
  const lt = (d) => d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }).replace(':', ' h '), min = (m) => `${Math.floor(Math.round(m) / 60)} h ${String(Math.round(m) % 60).padStart(2, '0')}`;
  const vent = (k) => (k > 0 ? `${k} kt de face` : k < 0 ? `${-k} kt dans le dos` : 'nul ou de côté');

  // l'heure limite dit toujours ce qu'elle n'a pas pu contrôler, sinon deux heures ne se comparent pas
  const heureLimite = (x) => (x.deja ? 'à revoir' : x.at ? lt(x.at) : 'non calculée') + (x.doute.length ? ` (non vérifié : ${x.doute.join(', ')})` : '') + (x.jusqu ? ` (météo vue jusqu'à ${lt(x.jusqu)})` : '');
  console.assert(heureLimite({ at: new Date(2026, 0, 1, 17, 30), doute: ['météo'] }) === '17 h 30 (non vérifié : météo)', 'et si : heure limite sans météo dite');

  // toutes les alertes du vol avec leur gravité (2 à régler, 1 à surveiller, 0 bon à savoir) : le classement du résultat, puis ce qu'il laisse de côté dans alertsOf (espaces à clairance, parachutage…)
  function toutes(P) {
    const L = [...P.rouges.map((t) => ({ t, r: 2 })), ...[...P.autres, ...P.pleins, ...P.forts, ...P.plusSur].map((t) => ({ t, r: 1 }))], dit = new Set(L.map((x) => x.t));
    P.al.forEach((a, i) => a.forEach((x) => { const t = x.replace(/^⛔\s*/, ''), e = P.et(i) + t; if (!dit.has(e) && !dit.has(t) && !dit.has(x)) { dit.add(e); L.push({ t: e, r: PV.rang(x) }); } }));
    return L;
  }
  console.assert((() => { const tma = 'Coupe verticale : à 4500 ft la route pénètre TMA PYRENEES 1 (D) — clairance', P = { rouges: ['étape 1 : Zone X'], autres: [], pleins: [], forts: ['NOTAM Y'], plusSur: [], al: [['⛔ Zone X', 'NOTAM Y', tma], ['NOTAM Y', tma]], et: (i) => `étape ${i + 1} : ` };
    return JSON.stringify(toutes(P).map((x) => [x.r, x.t])) === JSON.stringify([[2, 'étape 1 : Zone X'], [1, 'NOTAM Y'], [0, `étape 1 : ${tma}`], [0, `étape 2 : ${tma}`]]); })(), 'et si : espaces à clairance comptés');

  function mesure(trip) {
    const s = PV.tripSummary(trip), P = window.AWW_points.points(trip), F = trip.map(PV.fuelLines), st = trip.flatMap((b) => [b.mb.status(b.mb.cg, b.mb.mass), b.mb.ldgCg != null ? b.mb.status(b.mb.ldgCg, b.landMass) : 'ok']), d = trip[0].depInfo || {};
    let lim = null; try { lim = PV.limite(trip); } catch (e) { console.error('heure limite', e); }
    return { lv: Math.max(...P.V.map((v) => v.lv)), arr: trip[trip.length - 1].eta, min: s.min, fuel: s.fuel, marge: Math.min(...F.map((x) => x.margin)), masse: Math.round(Math.max(...trip.map((b) => b.mb.mass))), maxi: trip[0].f.T.mtow, cg: st.includes('out') ? 'out' : st.includes('unknown') ? 'unknown' : 'ok',
      tod: d.tod || null, vent: s.head, wx: s.wx, wxOk: trip.every((b) => b.wxRoute && (b.wxRoute.pts || []).length), raf: Math.round(s.gust), lim: lim && heureLimite(lim), nuit: !!s.night, alertes: toutes(P) };
  }
  // une ligne par chiffre : [nom, A, B, qui est le mieux (1, 2 ou 0), rouge A, rouge B] ; « mieux » seulement quand le sens est sans discussion
  function lignes(a, b) {
    const bas = (k) => (a[k] < b[k] ? 1 : b[k] < a[k] ? 2 : 0), haut = (k) => (a[k] > b[k] ? 1 : b[k] > a[k] ? 2 : 0), L = (n, f, q = 0, r = () => false) => [n, f(a), f(b), q, r(a), r(b)];
    return [L('Avis du site', (x) => AVIS[x.lv], bas('lv'), (x) => x.lv === 2), L('Arrivée', (x) => lt(x.arr)), L('Temps de vol', (x) => min(x.min), bas('min')), L('Carburant utilisé', (x) => `${Math.round(x.fuel)} L`, bas('fuel')),
      L('Marge, réserve comprise', (x) => (x.marge < 0 ? `manque ${Math.round(-x.marge)} L` : `${Math.round(x.marge)} L`), haut('marge'), (x) => x.marge < 0), L('Masse au décollage', (x) => `${x.masse} kg sur ${x.maxi}`, 0, (x) => x.masse > x.maxi), L('Centrage', (x) => CG[x.cg], 0, (x) => x.cg !== 'ok'),
      L('Distance de décollage', (x) => (x.tod ? `${x.tod} m` : 'non calculée'), a.tod && b.tod ? bas('tod') : 0), L('Vent moyen', (x) => vent(x.vent), bas('vent')), L('Météo en route', (x) => (x.wxOk ? PV.WXTXT[x.wx] : 'non vérifiée'), a.wxOk && b.wxOk ? bas('wx') : 0, (x) => !x.wxOk || x.wx > 1),
      L('Rafales', (x) => (x.wxOk ? `${x.raf} kt` : 'non vérifiées'), a.wxOk && b.wxOk ? bas('raf') : 0), L('Départ au plus tard', (x) => x.lim || 'non calculé'), L('De nuit', (x) => (x.nuit ? 'oui, au moins en partie' : 'non'), bas('nuit'))];
  }
  // ce que le site ne sait pas faire varier pour cet avion : dit, pour qu'un chiffre identique ne passe pas pour « sans effet »
  const limites = (T, f, g) => [['m2', 'm3', 'm4', 'fuel'].some((k) => +f[k] !== +g[k]) && (!T.takeoff || !T.takeoff.table || T.takeoff.estime) && 'La distance de décollage ne change pas avec la masse ici : le site n\'a pas de tableau selon la masse pour cet avion. Plus lourd, il lui faut plus de piste : lis le manuel de vol.',
    +f.ft !== +g.ft && !(T.climb && T.climb.table) && 'Le temps et le carburant de montée sont comptés pareil à toutes les altitudes pour cet avion. Plus haut, il en faut plus.'].filter(Boolean);
  console.assert(limites({ climb: {} }, { m2: 0, m3: 0, m4: 0, fuel: 80, ft: 2500 }, { m2: 75, m3: 0, m4: 0, fuel: 80, ft: 4500 }).length === 2 && !limites({ takeoff: { table: 1 }, climb: { table: 1 } }, { m2: 0, ft: 1 }, { m2: 75, ft: 2 }).length, 'et si : limites dites');
  // alertes : mot pour mot et même gravité = la même. Sinon, si seuls les chiffres ou la gravité changent, les deux textes sont montrés ; tout le reste est nouveau ou disparu. Aucune différence n'est cachée
  const cle = (x) => x.t.replace(/[\d.,]+/g, '#').toLowerCase();
  function compare(A1, B1) {
    const id = (x) => `${x.r}|${x.t}`, seul = (L, M) => { const S = new Set(M.map(id)); return L.filter((x) => !S.has(id(x))); }, moins = seul(A1, B1), plus = [], change = [];
    seul(B1, A1).forEach((b) => { let k = moins.findIndex((a) => a.t === b.t); if (k < 0) k = moins.findIndex((a) => cle(a) === cle(b)); if (k < 0) plus.push(b); else change.push([moins.splice(k, 1)[0], b]); });
    return { plus, change, moins };
  }
  console.assert((() => { const X = (t, r = 1) => ({ t, r }), n = (a, b) => { const c = compare(a, b); return [c.plus, c.change, c.moins].map((x) => x.length).join(); };
    return n([X('TAF LFBZ : 4000 m')], [X('TAF LFBZ : 800 m')]) === '0,1,0' && n([X('R 31 A2 CAZAUX')], [X('R 31 A2 CAZAUX'), X('R 31 A3 CAZAUX')]) === '1,0,0' && n([X('étape 1 : piste fermée')], [X('étape 1 : piste fermée'), X('étape 2 : piste fermée')]) === '1,0,0'
      && n([X('vent', 1)], [X('vent', 2)]) === '0,1,0' && n([X('a')], [X('a')]) === '0,0,0' && n([X('a')], []) === '0,0,1' && n([], [X('Coupe verticale : à 4500 ft la route pénètre TMA PYRENEES 1 (D)', 0)]) === '1,0,0'; })(), 'et si : aucune alerte différente cachée');
  function phrase(a, b) {
    const D = [[b.fuel - a.fuel, 'L de carburant'], [b.min - a.min, 'min de vol']].map(([x, u]) => [Math.round(x), u]).filter(([x]) => x).map(([x, u]) => `${Math.abs(x)} ${u} de ${x > 0 ? 'plus' : 'moins'}`).join(' et ');
    return `${a.lv === b.lv ? `Même avis dans les deux cas : « ${AVIS[a.lv]} ».` : `L'avis passe de « ${AVIS[a.lv]} » à « ${AVIS[b.lv]} ».`}${D ? ` Version B : ${D}.` : ''}`;
  }
  console.assert(phrase({ lv: 0, fuel: 30, min: 50 }, { lv: 2, fuel: 34.2, min: 50.3 }) === 'L\'avis passe de « On peut partir » à « Ne pas partir ». Version B : 4 L de carburant de plus.' && phrase({ lv: 1, fuel: 30, min: 50 }, { lv: 1, fuel: 30, min: 47 }) === 'Même avis dans les deux cas : « À surveiller ». Version B : 3 min de vol de moins.' && vent(-4) === '4 kt dans le dos', 'et si : phrase');

  // ce que le pilote peut changer : [champ, nom, unité, pas, maxi]
  const CH = [['ft', 'Altitude', 'ft', 500, 19500], ['m2', 'Passager avant', 'kg', 1, 200], ['m3', 'Passagers arrière', 'kg', 1, 300], ['m4', 'Bagages', 'kg', 1, 150], ['fuel', 'Carburant au départ', 'L', 1, 400]];
  const plusTard = (t, h) => PV.localInput(new Date(+new Date(t) + h * 36e5));
  const IDEES = [['pax', (f) => (f.m2 ? 'Un passager de plus derrière' : 'Avec un passager'), (f) => (f.m2 ? { m3: f.m3 + 75 } : { m2: 75 })], ['seul', (f) => (f.m2 || f.m3 ? 'Sans passager' : ''), () => ({ m2: 0, m3: 0 })], ['haut', () => '2 000 ft plus haut', (f) => ({ ft: f.ft + 2000 })], ['bas', (f) => (f.ft >= 2500 ? '1 000 ft plus bas' : ''), (f) => ({ ft: f.ft - 1000 })], ['tard', () => '2 h plus tard', (f) => ({ time: plusTard(f.time, 2) })], ['tot', (f) => (+new Date(f.time) - 72e5 > Date.now() ? '2 h plus tôt' : ''), (f) => ({ time: plusTard(f.time, -2) })]];
  const nomDe = (f, g) => [...CH.map(([k, n, u]) => (+f[k] !== +g[k] ? `${n.toLowerCase()} ${(+g[k]).toLocaleString('fr-FR')} ${u}` : '')), f.time !== g.time ? `départ ${new Date(g.time).toLocaleString('fr-FR', { weekday: 'long', hour: '2-digit', minute: '2-digit' })}` : ''].filter(Boolean).join(', ');

  window.AWW_etsi = (z, trip) => {
    const f = PV.ETAT.lastForm, base = Object.fromEntries(PV.FORM_KEYS.map((k) => [k, f[k]])), titre = [trip[0].f.dep, ...trip.map((b) => b.f.arr)].join(' → '); base.time = PV.localInput(trip[0].depT); let B = { ...base }, calcul = false;
    z.innerHTML = `<section class="p-carte"><h3>${esc(titre)}</h3><p>Change une chose, ou plusieurs. Le site refait tout le calcul, et ton vol reste comme il est.</p><div class="t-idees" role="group" aria-label="Idées"></div>
        <form class="t-f">${CH.map(([k, n, u, p, m]) => `<label><span>${n} (${u})</span><input name="${k}" type="number" inputmode="numeric" min="0" max="${m}" step="${p === 1 ? 1 : 'any'}" required></label>`).join('')}<label><span>Départ, heure locale</span><input name="time" type="datetime-local" required></label><p class="u-etat" role="status"></p><button type="submit" class="p-bt p-fort">Comparer</button></form></section><div class="t-res" aria-live="polite"></div>`;
    const F = z.querySelector('form'), R = z.querySelector('.t-res'), cap = ((f.T.fuel.tanks || [])[0] || {}).cap, etat = z.querySelector('.u-etat'), dit = (t, non) => { etat.textContent = t; etat.classList.toggle('u-non', !!non); };
    const montre = () => { Object.keys(B).forEach((k) => { if (F.elements[k]) F.elements[k].value = B[k]; }); z.querySelector('.t-idees').innerHTML = IDEES.map(([k, n]) => [k, n(B)]).filter((x) => x[1]).map(([k, n]) => `<button type="button" data-i="${k}">${esc(n)}</button>`).join('') + (nomDe(base, B) ? '<button type="button" data-i="rien">Tout remettre</button>' : ''); };
    const lis = () => { CH.forEach(([k]) => { B[k] = Math.max(0, +F.elements[k].value || 0); }); B.time = F.elements.time.value; };
    if (cap) F.elements.fuel.max = cap; montre(); F.addEventListener('change', () => { lis(); montre(); });
    z.addEventListener('click', (e) => {
      const i = e.target.closest('[data-i]'), g = e.target.closest('[data-prend]'); if (calcul) return;
      if (i) { lis(); B = i.dataset.i === 'rien' ? { ...base } : { ...B, ...IDEES.find((x) => x[0] === i.dataset.i)[2](B) }; R.innerHTML = ''; dit(''); montre(); (z.querySelector(`[data-i="${i.dataset.i}"]`) || F.elements.ft).focus({ preventScroll: true }); }
      if (g) K.prepare({ ...g.forme });
    });
    F.addEventListener('submit', async (e) => {
      e.preventDefault(); if (calcul) return; lis(); const nom = nomDe(base, B); if (!nom) { dit('Change au moins une chose.', true); return; }
      const g = { ...B, legft: +B.ft === +base.ft ? B.legft : '' }, bt = F.querySelector('[type="submit"]'); calcul = true; bt.disabled = true; R.innerHTML = '';
      try {
        const t2 = await PV.buildTrip({ ...f, ...g }, (t) => { if (z.isConnected) dit(t); }); if (!z.isConnected) return;
        dit('Créneaux de départ…'); t2[0].slots = await PV.departureSlots(t2).catch((x) => { console.warn('créneaux', x); return null; }); if (!z.isConnected) return;   // comme le calcul normal : sinon l'heure limite ignore la météo
        const a = mesure(trip), b = mesure(t2), L = lignes(a, b), change = L.filter((x, i) => !i || x[1] !== x[2]), meme = L.filter((x, i) => i && x[1] === x[2]), inconnu = meme.filter((x) => /^non (calc|vérif)/.test(x[1])), noms = (M) => esc(M.map((x) => x[0].toLowerCase()).join(', ')), pareil = meme.filter((x) => !inconnu.includes(x)), lims = limites(trip[0].f.T, base, B);
        const { plus, change: alch, moins } = compare(a.alertes, b.alertes), cl = (x) => (x.r > 1 ? 'r-non' : x.r ? 'r-att' : 'r-info'), al = (x) => `<li class="${cl(x)}">${window.AWW_points.alerteHtml(x.t, x.r > 1)}</li>`;
        const c = (v, q, r) => `<td${r ? ' class="t-non"' : q ? ' class="t-bon"' : ''}>${esc(v)}${q && !r ? '<span class="aww-sr">, le mieux des deux</span>' : ''}</td>`;
        R.innerHTML = `<section class="p-carte"><h3>${esc(phrase(a, b))}</h3><table><thead><tr><th scope="col"><span class="aww-sr">Mesure</span></th><th scope="col">A<small>ton vol</small></th><th scope="col">B<small>${esc(nom)}</small></th></tr></thead><tbody>${change.map(([n, x, y, q, ra, rb]) => `<tr><th scope="row">${n}</th>${c(x, q === 1, ra)}${c(y, q === 2, rb)}</tr>`).join('')}</tbody></table>${lims.map((t) => `<p class="t-lim">${esc(t)}</p>`).join('')}${pareil.length ? `<p class="p-mot">Même chiffre dans les deux : ${noms(pareil)}.</p>` : ''}${inconnu.length ? `<p class="p-mot">Non vérifié dans les deux : ${noms(inconnu)}.</p>` : ''}</section>
          <section class="p-carte t-al"><h3>${plus.length ? `En plus dans la version B (${plus.length})` : alch.length || moins.length ? 'Aucune alerte en plus dans la version B' : 'Les mêmes alertes dans les deux versions'}</h3>${plus.length ? `<ul>${plus.map(al).join('')}</ul>` : ''}${alch.length ? `<h3>Différentes dans la version B (${alch.length})</h3><ul>${alch.map(([x, y]) => `<li class="${cl(y)}">${window.AWW_points.alerteHtml(y.t, y.r > 1)}<p class="t-avant"><b>Dans ton vol${x.r !== y.r ? `, ${['bon à savoir', 'à surveiller', 'à régler'][x.r]}` : ''} :</b> ${esc(x.t)}</p></li>`).join('')}</ul>` : ''}${moins.length ? `<h3>En moins dans la version B (${moins.length})</h3><ul>${moins.map(al).join('')}</ul>` : ''}<p class="p-mot">Les autres alertes sont les mêmes dans les deux versions : elles comptent toujours.</p></section>
          <div class="p-actes"><button type="button" class="p-bt p-fort" data-prend="1">Prendre la version B</button></div><p class="p-mot">Elle remplit « Mon vol ». Tu confirmes le chargement, puis tu recalcules.</p>`;
        R.querySelector('[data-prend]').forme = g; dit(''); R.firstElementChild.scrollIntoView({ block: 'start', behavior: 'smooth' });
      } catch (x) { console.error('et si', x); dit(x.message || 'Calcul impossible.', true); } finally { calcul = false; bt.disabled = false; }
    });
  };
})();
