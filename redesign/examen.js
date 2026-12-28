/* L'examinateur : dix questions sur la préparation affichée, corrigées avec les valeurs déjà calculées par le site (aucun calcul de vol ici).
   Une valeur absente ne donne pas de question : elle est nommée à la fin. Les questions ouvertes se corrigent soi-même, avec ce que le site sait. */
(function () {
  const A = window.AWW, PV = A && A.prep; if (!PV) return;
  const { esc } = A, { utc } = PV, fini = Number.isFinite, NB = 10;

  // ---------- réponse du pilote : nombre (« 12,5 », « 12 L ») ou heure UTC (« 14:05 », « 14h05 », « 1405Z »), en minutes
  const nombre = (s) => { const m = String(s).trim().replace(/[\s\u00a0\u202f](?=\d{3}\b)/g, '').match(/^(\d+(?:[.,]\d+)?)\s*[a-zA-Z°/]*$/); return m ? +m[1].replace(',', '.') : null; };
  const heure = (s) => { const m = String(s).trim().match(/^([01]?\d|2[0-3])\s*[:hH]?\s*([0-5]\d)\s*[zZ]?$/); return m ? +m[1] * 60 + +m[2] : null; };
  function juge(q, rep) {   // null : réponse illisible, on redemande
    if (q.t === 'choix') return rep === q.v;
    const x = q.t === 'heure' ? heure(rep) : nombre(rep); if (x == null) return null;
    const e = Math.abs(x - q.v), d = q.t === 'heure' ? Math.min(e, 1440 - e) : q.cap ? Math.min(e % 360, 360 - e % 360) : e; return d <= q.tol;
  }
  console.assert(nombre('12,5') === 12.5 && nombre('2 500 ft') === 2500 && nombre('') === null && nombre('douze') === null && heure('14h05') === 845 && heure('1405Z') === 845 && heure('9:07') === 547 && heure('25:00') === null
    && juge({ t: 'nombre', v: 21, tol: 2 }, '23') && !juge({ t: 'nombre', v: 21, tol: 2 }, '24') && juge({ t: 'nombre', v: 2, tol: 5, cap: true }, '358') && juge({ t: 'heure', v: 1438, tol: 5 }, '00:02') && juge({ t: 'heure', v: 60, tol: 5 }, '?') === null, 'réponses : nombres, heures, caps autour du nord');

  const hasard = (L) => { const l = L.slice(); for (let i = l.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [l[i], l[j]] = [l[j], l[i]]; } return l; };
  // choix : la bonne réponse et trois autres différentes ; null s'il n'y a pas au moins deux réponses possibles
  const choix = (v, autres) => { const l = [...new Set(autres)].filter((x) => x && x !== v).slice(0, 3); return v && l.length ? hasard([v, ...l]) : null; };
  const minU = (d) => d.getUTCHours() * 60 + d.getUTCMinutes();

  // questions possibles pour une étape : [thème, question ou null, nom de la donnée absente]
  function questions(b) {
    const Q = [], manque = [], f = b.f, l0 = b.legs[0], ref = (o) => o && Math.round(o) === 360 ? '360' : o == null ? '' : PV.r3(o);
    const add = (theme, nom, ok, q) => { if (ok) Q.push({ theme, ...q() }); else manque.push(nom); };
    const num = (q, v, tol, u, dit, ou, plus) => ({ t: 'nombre', q, v, tol, u, dit, ou, ...plus }), h = (q, d, tol, ou, dit) => ({ t: 'heure', q, v: minU(d), tol, u: 'heure UTC', dit: dit || utc(d), ou });
    add('Navigation', 'durée', fini(b.totMin), () => num(`Combien de temps dure ton vol de ${f.dep} à ${f.arr}, en minutes ?`, Math.round(b.totMin), 3, 'min', `${Math.round(b.totMin)} min`, 'Résumé'));
    add('Navigation', 'heure d\'arrivée', !!b.eta, () => h(`À quelle heure arrives-tu à ${f.arr} ?`, b.eta, 5, 'Résumé'));
    add('Navigation', 'distance', fini(b.totDist), () => num('Quelle distance as-tu à parcourir ?', Math.round(b.totDist), 3, 'NM', `${Math.round(b.totDist)} NM`, 'Résumé'));
    if (b.winds) add('Navigation', 'premier cap', !!l0 && fini(l0.hm), () => num(`Quel est ton premier cap magnétique, vers ${l0.to} ?`, Math.round(l0.hm), 5, '°', `${ref(l0.hm)}°, vent compris`, 'Route', { cap: true }));
    else { manque.push('vent en altitude'); add('Navigation', 'première route', !!l0 && fini(l0.tm) && b.varKnown !== false, () => num(`Quelle est ta première route magnétique, vers ${l0.to} ?`, Math.round(l0.tm), 5, '°', `${ref(l0.tm)}°, sans vent (vent non chargé)`, 'Route', { cap: true })); }
    const alt = b.legs.filter((l) => l.safe && fini(l.safe.alt)), haute = alt.length === b.legs.length && alt.reduce((m, l) => (l.safe.alt > m.safe.alt ? l : m), alt[0]);
    add('Sécurité', 'altitudes de sécurité', !!haute, () => num('Quelle est l\'altitude de sécurité la plus haute de ta route ?', haute.safe.alt, 200, 'ft', `${haute.safe.alt} ft, entre ${haute.from} et ${haute.to}`, 'Route'));
    add('Carburant', 'carburant nécessaire', fini(b.reqFuel), () => num('Combien de litres te faut-il au minimum, réserve comprise ?', Math.round(b.reqFuel), 3, 'L', `${Math.round(b.reqFuel)} L : ${Math.round(b.totFuel)} L pour le trajet${b.altLeg ? `, ${Math.round(b.altLeg.fuel)} L de dégagement` : ''}, ${b.resFuel} L de réserve${b.wxRes ? `, ${b.wxRes.L} L pour la météo` : ''}`, 'Résumé'));
    add('Carburant', 'carburant à l\'arrivée', fini(b.loaded) && fini(b.totFuel), () => num(`Combien de litres te reste-t-il en arrivant à ${f.arr} ?`, Math.round(b.loaded - b.totFuel), 3, 'L', `${Math.round(b.loaded - b.totFuel)} L pour ${Math.round(b.loaded)} L au départ`, 'Résumé'));
    add('Carburant', 'réserve', fini(b.resFuel) && fini(b.resMin), () => num('Combien de minutes de vol représente ta réserve finale ?', b.resMin, 1, 'min', `${b.resMin} min, soit ${b.resFuel} L`, 'Résumé'));
    add('Avion', 'masse au décollage', b.mb && fini(b.mb.mass) && b.mb.mass > 0, () => num('Quelle est ta masse au décollage ?', Math.round(b.mb.mass), 10, 'kg', `${Math.round(b.mb.mass)} kg, pour ${f.T.mtow} kg au plus`, 'Résumé'));
    add('Avion', 'centrage', b.mb && b.mb.cg != null && !!b.mb.env, () => { const ok = b.mb.inEnv(b.mb.cg, b.mb.mass) && (b.mb.ldgCg == null || b.mb.inEnv(b.mb.ldgCg, b.landMass)); return { t: 'choix', q: 'Ton centrage reste-t-il dans l\'enveloppe, du décollage à l\'atterrissage ?', v: ok ? 'Oui' : 'Non', L: ['Oui', 'Non'], dit: ok ? 'Oui, au décollage et à l\'atterrissage' : 'Non : vérifie ton chargement', ou: 'Résumé' }; });
    const nuit = b.night && b.night.night; add('Sécurité', 'heure de la nuit', !!nuit, () => h(`À quelle heure commence la nuit aéronautique à ${f.arr} ?`, nuit, 5, 'Résumé', `${utc(nuit)}, 30 min après le coucher du soleil`));
    const FA = (b.arrInfo && b.arrInfo.v && b.arrInfo.v.freqs) || [], fq = (x) => (x.match(/\b1[1-3]\d\.\d{2,3}\b/) || [])[0], princ = FA.find((x) => /^\s*(TWR|AFIS|A\/A)/.test(x)), autres = [...FA, ...((b.depInfo && b.depInfo.v && b.depInfo.v.freqs) || []), ...b.legs.flatMap((l) => l.airspaces.map((s) => s.freq || ''))].map(fq);
    const LF = princ && fq(princ) && choix(fq(princ), hasard(autres)); add('Radio', 'fréquence de l\'arrivée', !!LF, () => ({ t: 'choix', q: `Sur quelle fréquence parles-tu en arrivant à ${f.arr} (${princ.split(/[\s:]/)[0]}) ?`, v: fq(princ), L: LF, dit: princ.slice(0, 60), ou: 'Radio' }));
    const NT = (id) => ((b.adNotams || []).find((x) => x.id === id) || {}).list || [], tx = (n) => String(n.efr || n.e || '').replace(/\s+/g, ' ').trim().slice(0, 110), na = NT(f.arr).map(tx).filter(Boolean), nd = NT(f.dep).map(tx).filter((x) => x && !na.includes(x)), LN = f.dep !== f.arr && na.length && choix(na[0], hasard(nd));
    if (LN) Q.push({ theme: 'NOTAM', t: 'choix', q: `Lequel de ces NOTAM concerne ${f.arr} ?`, v: na[0], L: LN, dit: `${na.length} NOTAM à ${f.arr} : lis-les tous`, ou: 'Sécurité' });
    // questions ouvertes : le pilote répond à voix haute, puis compare
    const V = PV.verdict(b), libre = (theme, q, L, ou) => { if (L.length) Q.push({ theme, t: 'libre', q, L, ou }); };
    libre('Décision', 'Qu\'est-ce qui te ferait renoncer à ce vol ? Réponds à voix haute.', [...V.all.slice(0, 5), ...[['ceil', 'Plafond', 'ft'], ['vis', 'Visibilité', 'km'], ['wind', 'Vent', 'kt'], ['xw', 'Vent traversier', 'kt']].map(([k, t, u]) => { const m = A.store.get('minima', {})[k]; return m === '' || m == null ? '' : `Ton minimum : ${t.toLowerCase()} ${m} ${u}`; }).filter(Boolean)], 'Résumé');
    if (b.altLeg) libre('Décision', `Tu ne peux pas te poser à ${f.arr}. Que fais-tu ?`, [`Dégagement prévu : ${b.altLeg.to}${fini(b.altLeg.dist) ? `, à ${Math.round(b.altLeg.dist)} NM` : ''}`, `Carburant du dégagement : ${Math.round(b.altLeg.fuel)} L`, `Après, il doit te rester ta réserve : ${b.resFuel} L`], 'Terrains'); else manque.push('terrain de dégagement');
    const RC = PV.radioCard(b); if (RC.length > 1) { const r = RC[Math.floor(Math.random() * RC.length)]; libre('Radio', `Fais ton message radio : ${r[0]}${r[1] ? `, sur ${r[1]}` : ''}.`, [`Message type : ${r[2]}`, 'À adapter aux consignes de la VAC et du contrôleur'], 'Radio'); }
    return { Q, manque };
  }
  // dix questions, sans répéter deux fois de suite le même thème quand c'est possible ; au plus trois questions ouvertes
  function tire(Q, n = NB) {
    const L = hasard(Q), l3 = L.filter((q) => q.t === 'libre').slice(0, 3), P = hasard([...L.filter((q) => q.t !== 'libre').slice(0, n - l3.length), ...l3]), out = [];
    while (P.length) { const i = P.findIndex((q) => !out.length || q.theme !== out[out.length - 1].theme); out.push(P.splice(Math.max(0, i), 1)[0]); }
    return out;
  }
  console.assert((() => { const Q = Array.from({ length: 14 }, (_, i) => ({ n: i, theme: 'ABC'[i % 3], t: i > 8 ? 'libre' : 'nombre' })), r = tire(Q); return r.length === 10 && new Set(r.map((q) => q.n)).size === 10 && r.filter((q) => q.t === 'libre').length === 3 && !tire([]).length; })(), 'tire : dix questions différentes, trois ouvertes au plus');

  // cas : { Q, titre, txt, bien }, des questions toutes prêtes (redesign/cas.js), sans préparation
  window.AWW_examen = (z, trip, cas) => {
    let et = 0, L = [], manque = [], i = 0, R = [];
    const titre = (b) => `${esc(b.f.dep)} → ${esc(b.f.arr)}`;
    function depart() {
      const x = cas ? { Q: cas.Q.map((q) => ({ ...q, L: hasard(q.L) })), manque: [] } : questions(trip[et]); L = tire(x.Q); manque = x.manque; i = 0; R = [];
      if (!L.length) { z.innerHTML = '<p class="p-vide" role="alert">Cette préparation n\'a pas assez de données pour poser des questions.</p>'; return; }
      if (cas) { z.innerHTML = `<section class="p-carte"><h3>${esc(cas.titre)}</h3><p>${esc(cas.txt)}</p></section><div class="p-actes"><button type="button" class="p-bt p-fort" data-e="go">Commencer</button></div>`; return; }
      z.innerHTML = `<section class="p-carte"><h3>${titre(trip[et])}</h3><p>${L.length} questions sur ce vol. Réponds de mémoire ou avec ton log de nav, comme devant un examinateur.</p>${trip.length > 1 ? `<div class="e-puces" role="group" aria-label="Étape">${trip.map((b, k) => `<button type="button" data-et="${k}" aria-pressed="${k === et}">${titre(b)}</button>`).join('')}</div>` : ''}</section><div class="p-actes"><button type="button" class="p-bt p-fort" data-e="go">Commencer</button></div>`;
    }
    const tete = () => `<p class="e-ou"><span>${esc(L[i].theme)}</span><span>${i + 1} sur ${L.length}</span></p><progress max="${L.length}" value="${i}" aria-label="Avancement"></progress>`;
    function pose(err = '') {
      const q = L[i];
      z.innerHTML = `<section class="p-carte e-q">${tete()}<h3>${esc(q.q)}</h3>${q.t === 'choix' ? `<div class="e-choix">${q.L.map((x, k) => `<button type="button" data-r="${k}">${esc(x)}</button>`).join('')}</div>`
        : q.t === 'libre' ? '<div class="p-actes"><button type="button" class="p-bt p-fort" data-e="voir">J\'ai répondu, montre la correction</button></div>'
          : `<form><label><span class="aww-sr">Ta réponse</span><input name="r" autocomplete="off" inputmode="${q.t === 'heure' ? 'text' : 'decimal'}" placeholder="${q.t === 'heure' ? '14:05' : ''}" ${err ? 'aria-invalid="true"' : ''}></label><span class="e-u">${esc(q.u)}</span><button type="submit" class="p-bt p-fort">Valider</button></form><p class="e-err" role="alert">${esc(err)}</p>`}
        ${q.t === 'libre' ? '' : '<button type="button" class="e-passe" data-e="passe">Je ne sais pas</button>'}</section>`;
      const c = z.querySelector('input, .e-choix button, [data-e="voir"]'); if (c) c.focus({ preventScroll: true });
    }
    function corrige(ok, rep) {
      const q = L[i]; R[i] = { ok, rep };
      z.innerHTML = `<section class="p-carte e-q">${tete()}<h3>${esc(q.q)}</h3><div class="e-rep" data-ok="${ok ? 1 : 0}" role="status"><b>${ok ? 'Juste' : rep == null ? 'À revoir' : 'Pas tout à fait'}</b>${rep != null && !ok ? `<span>Ta réponse : ${esc(rep)}${q.t === 'choix' ? '' : ` ${esc(q.u === 'heure UTC' ? 'UTC' : q.u)}`}</span>` : ''}${q.url && !ok ? `<span><b class="e-sure">Le plus sûr :</b> ${esc(q.v)}.</span>` : ''}<span>${esc(q.dit)}</span></div><p class="p-mot">${q.url ? `<a class="e-lien" href="${esc(q.url)}" target="_blank" rel="noopener">Lire le rapport du BEA</a>` : `Dans ta préparation : onglet ${esc(q.ou)}.`}</p></section><div class="p-actes"><button type="button" class="p-bt p-fort" data-e="suite">${i + 1 < L.length ? 'Question suivante' : 'Voir le bilan'}</button></div>`;
      z.querySelector('[data-e="suite"]').focus({ preventScroll: true });
    }
    function voir() {
      const q = L[i];
      z.innerHTML = `<section class="p-carte e-q">${tete()}<h3>${esc(q.q)}</h3><p>Ce que le site sait :</p><ul class="e-pts">${q.L.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></section><div class="p-actes"><button type="button" class="p-bt p-fort" data-e="oui">J'avais tout</button><button type="button" class="p-bt" data-e="non">Il m'en manquait</button></div>`;
      z.querySelector('[data-e="oui"]').focus({ preventScroll: true });
    }
    const suite = () => { i++; if (i < L.length) pose(); else fin(); };
    function fin() {
      const n = R.filter((r) => r.ok).length, revoir = L.map((q, k) => ({ q, r: R[k] })).filter((x) => !x.r.ok);
      z.innerHTML = `<section class="p-carte"><h3>${n} sur ${L.length}</h3><p>${!revoir.length ? esc(cas ? cas.bien : 'Tu connais ta préparation.') : 'Relis ces points avant de partir :'}</p>${revoir.length ? `<ul class="e-pts">${revoir.map(({ q }) => `<li><b>${esc(q.theme)}</b> ${esc(q.q)} <span>${esc(q.dit || q.L[0])}</span></li>`).join('')}</ul>` : ''}</section>
        ${manque.length ? `<section class="p-carte"><h3>Pas demandé</h3><p>Il manque ces données dans ta préparation : ${esc(manque.join(', '))}.</p></section>` : ''}
        <div class="p-actes"><button type="button" class="p-bt p-fort" data-e="encore">${cas ? 'Recommencer' : 'D\'autres questions'}</button></div><p class="p-mot">Entraînement : ne remplace pas l'avis de ton instructeur.</p>`;
      z.scrollTop = 0;
    }
    z.addEventListener('click', (ev) => {
      const b = ev.target.closest('button'); if (!b) return; const e = b.dataset.e;
      if (b.dataset.et) { et = +b.dataset.et; depart(); } else if (b.dataset.r) { const x = L[i].L[+b.dataset.r]; corrige(juge(L[i], x), x); }
      else if (e === 'go') pose(); else if (e === 'encore') { depart(); if (L.length) pose(); } else if (e === 'passe') corrige(false, null); else if (e === 'voir') voir(); else if (e === 'oui' || e === 'non') { R[i] = { ok: e === 'oui' }; suite(); } else if (e === 'suite') suite();
    });
    z.addEventListener('submit', (ev) => { ev.preventDefault(); const v = ev.target.elements.r.value, ok = juge(L[i], v); if (ok == null) pose(L[i].t === 'heure' ? 'Écris une heure UTC, par exemple 14:05.' : 'Écris un nombre.'); else corrige(ok, v.trim()); });
    depart();
  };
  window.AWW_examen.questions = questions; window.AWW_examen.juge = juge;
})();
