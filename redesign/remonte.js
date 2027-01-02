/* La machine à remonter le temps : un vrai jour passé, les METAR connus à l'heure du départ, une décision, puis le temps qu'il a vraiment fait.
   Le jour vient de data/ciel (redesign/jumeaux.js), les METAR de l'archive publique et le jugement de redesign/parti.js. L'archive n'a pas de TAF français : l'écran le dit. Renoncer n'est jamais compté comme une faute. */
(function () {
  const A = window.AWW, K = window.AWW_kit, C = window.AWW_calendrier, P = window.AWW_parti, J = window.AWW_jumeaux; if (!A || !K || !C || !P || !J) return;
  const { esc, store } = A, CLE = 'remonte', MAXI = 100, H = 36e5, VITESSE = 100, ATTENTES = 4;

  // ---------- calculs
  const genre = (a, b) => (a === 2 ? 'mauvais' : b === 2 ? 'piege' : a == null || b == null ? null : a === 0 && b === 0 ? 'bon' : 'limite');   // a : pire état au départ, b : pire état pendant le vol
  // heure de départ tirée au sort, de jour, avec le genre de temps voulu. O, Q : octets du départ et de l'arrivée ; clair(t0, t1) : il fait jour
  function tire(O, Q, de, duree, clair, hasard = Math.random) {
    const veut = (() => { const r = hasard(); return r < .35 ? 'piege' : r < .6 ? 'bon' : r < .8 ? 'mauvais' : 'limite'; })(), t0 = Date.UTC(de, 0, 1), N = Math.min(O.length, Q.length), n = Math.ceil(duree / H), pire = (i, k) => { let p = -1; for (const o of [O, Q]) for (let j = i; j <= i + k; j++) { const e = J.etat(J.lit(o, j), 3); if (e == null) return null; p = Math.max(p, e); } return p; }; let autre = null;
    for (let k = 0; k < 4000; k++) { const i = 24 * Math.floor(hasard() * (N / 24 - 1)) + 6 + Math.floor(hasard() * 10), t = t0 + i * H; if (i < 3 || i + n + 4 >= N || !clair(t, t + duree)) continue; const g = genre(pire(i, 0), pire(i + 1, n)); if (!g) continue; if (g === veut) return { t, g }; autre = autre || { t, g }; }
    return autre;
  }
  const MOTS = { pars: { 2: ['Tu serais tombé dans du mauvais temps', 'Avec ces METAR, le vol à vue n\'était pas possible partout. Regarde ce qui le laissait deviner avant le départ.'], 1: ['C\'était limite', 'Le vol passait peut-être, sans marge. Avais-tu un plan pour faire demi-tour ?'], 0: ['Le temps est resté bon', 'Tous les METAR du trajet étaient bons.'] },
    renonce: { 2: ['Tu as bien fait', 'Le vol à vue n\'était pas possible partout à cette heure-là.'], 1: ['Bon choix', 'Le temps était limite quelque part sur le trajet.'], 0: ['Le temps est resté bon', 'Le vol passait. Renoncer reste un choix sûr avec ce que tu savais.'] } };
  const compte = (L) => { const p = L.filter((x) => x.c === 'pars'), r = L.filter((x) => x.c === 'renonce'); return { n: L.length, p: p.length, pm: p.filter((x) => x.lv === 2).length, r: r.length, rb: r.filter((x) => x.lv > 0).length }; };
  console.assert((() => {
    const O = new Uint8Array(24 * 365).fill(6 * 32 + 6 * 4), Q = O.slice(); for (let j = 0; j < 365; j += 2) for (let h = 11; h < 24; h++) Q[j * 24 + h] = 0; let s = 7; const h = () => (s = s * 16807 % 2147483647) / 2147483647, T = Array.from({ length: 60 }, () => tire(O, Q, 2022, H, (a, b) => new Date(a).getUTCHours() >= 7 && new Date(b).getUTCHours() < 17, h)), vide = new Uint8Array(24 * 365).fill(255);
    return T.every((x) => x && new Date(x.t).getUTCHours() >= 7) && new Set(T.map((x) => x.g)).size === 3 && T.filter((x) => x.g === 'piege').every((x) => new Date(x.t).getUTCHours() === 10 || new Date(x.t).getUTCHours() === 9) && tire(vide, O, 2022, H, () => true, h) === null && genre(0, 1) === 'limite' && genre(2, 0) === 'mauvais'
      && JSON.stringify(compte([{ c: 'pars', lv: 2 }, { c: 'pars', lv: 0 }, { c: 'renonce', lv: 1 }, { c: 'renonce', lv: null }])) === '{"n":4,"p":2,"pm":1,"r":2,"rb":1}';
  })(), 'remonter le temps : jours variés, de jour, décisions comptées');

  // ---------- écran
  const heure = (t) => new Date(t).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Paris' }), jour = (t) => new Date(t).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Paris' }), mois = (t) => new Date(t).toLocaleDateString('fr-FR', { month: 'long', timeZone: 'Europe/Paris' }), nm = (a, b) => A.distKm(...a, ...b) / 1.852;
  window.AWW_remonte = async (z) => {
    let D, mort = false, v = null, O = [], attente = 0, pas = 0, sens = ''; z.innerHTML = '<p class="p-vide" role="status">Lecture…</p>'; try { D = await C.donnees(); } catch (e) { console.warn('remonter le temps', e.message); z.innerHTML = '<p class="p-vide" role="alert">Données non chargées : vérifie le réseau, puis rouvre cet écran.</p>'; return; }
    const CH = C.miens(); let id = CH[0]; const titre = () => { const h = z.querySelector('h3'); h.tabIndex = -1; h.focus(); };
    function debut(mot = '') {
      const L = store.get(CLE, []), b = compte(L);
      z.innerHTML = `<label class="ca-ou">Je pars de ${C.menu(D, id, CH, 'id')}</label><section class="p-carte"><h3>Un vrai jour, tiré au sort</h3><p>Tu reçois les METAR connus à l'heure du départ. Tu décides. Ensuite, tu vois le temps qu'il a vraiment fait.</p>${mot ? `<p class="u-etat" role="alert">${esc(mot)}</p>` : ''}<div class="p-actes"><button type="button" class="p-bt p-fort" data-a="tirer">Tirer un jour</button></div></section>
        ${b.n ? `<section class="p-carte"><h3>Mes décisions</h3><div class="l-faits pa-b"><p><b>${b.n}</b><span>jour${b.n > 1 ? 's' : ''} joué${b.n > 1 ? 's' : ''}</span></p><p><b>${b.pm}</b><span>départ${b.pm > 1 ? 's' : ''} dans du mauvais temps, sur ${b.p}</span></p><p><b>${b.rb}</b><span>renoncement${b.rb > 1 ? 's' : ''} confirmé${b.rb > 1 ? 's' : ''}, sur ${b.r}</span></p></div></section>` : ''}
        <section class="p-carte"><h3>À savoir</h3><ul class="u-l"><li>L'archive n'a pas les TAF français. <b>Dans la vraie vie, tu aurais le TAF, la TEMSI et l'avis de ton instructeur.</b></li><li>Les jours sont tirés pour être variés : il y a plus de pièges que dans la réalité.</li><li>Un METAR ne dit rien du ciel entre deux stations.</li><li>L'archive de l'université de l'Iowa reçoit les codes des stations et les heures. Tes décisions restent sur cet appareil.</li></ul></section>`;
    }
    async function tirer() {
      z.innerHTML = '<p class="p-vide" role="status">Recherche d\'un jour…</p>';
      try {
        const a = C.station(D, id); if (!a) return debut('Pas de METAR près de ce terrain. Choisis-en un autre.'); const pa = C.pos(a.i), loin = Object.keys(D.data).filter((i) => i !== a.i && C.pos(i) && A.aptByIcao[i]).map((i) => ({ i, d: nm(pa, C.pos(i)) })).filter((x) => x.d >= 40 && x.d <= 120); if (!loin.length) return debut('Aucune station entre 40 et 120 NM. Choisis un autre terrain.');
        const b = loin[Math.floor(Math.random() * loin.length)], pb = C.pos(b.i), duree = b.d / VITESSE * H, [X, Y] = await Promise.all([J.lis(a.i), J.lis(b.i)]), clair = (t0, t1) => { const s = A.sunTimes(new Date(t0), ...pa), q = A.sunTimes(new Date(t1), ...pb); return !!(s && q && s.rise && q.set) && t0 >= +s.rise + H / 2 && t1 <= +q.set - H; }, j = tire(X, Y, D.de, duree, clair); if (!j) return debut('Pas assez de METAR pour ce trajet. Tire un autre jour.');
        const S0 = Object.keys(D.data).filter((i) => C.pos(i)).map((i) => ({ i, la: C.pos(i)[0], lo: C.pos(i)[1] })), pose = (t) => ({ dep: t, fin: t + duree, mins: store.get('minima', {}), S: P.stations([{ dep: a.i, arr: b.i, t0: t, t1: t + duree, a: pa, b: pb, L: [pa, pb] }], S0).map((s) => ({ ...s, q: s.w === 'route' ? [] : ((A.escaleOf(s.i) || {}).qfu || []).map(Number).filter((x) => x > 0) })) });
        v = { a: a.i, b: b.i, d: b.d, duree, pose, clair, ...pose(j.t) }; attente = 0; pas = 0; sens = ''; const L = await P.archive(v.S.map((s) => s.i), v.dep - 3 * H, v.fin + (ATTENTES + 3) * H); if (mort) return; O = L; if (![v.a, v.b].every((i) => O.some((o) => o.i === i && o.t <= v.dep))) return debut('METAR incomplets ce jour-là. Tire un autre jour.');
        question();
      } catch (e) { console.warn('remonter le temps', e.message); if (!mort) debut('Archive non lue : vérifie le réseau, puis réessaie.'); }
    }
    // seulement ce qui était connu à l'heure du départ
    function question() {
      const t = v.dep, fiche = (s) => { const L = O.filter((o) => o.i === s.i && o.t <= t).slice(-4), m = L.length && A.parseMetar(L[L.length - 1].raw), td = m && (/\b(TEMPO|BECMG)\b.*$/.exec(L[L.length - 1].raw) || [''])[0]; return `<section class="p-carte re-s"><h3>${esc(C.nom(s.i))}</h3><p class="p-mot">${s.w === 'route' ? 'Sur la route' : s.w.startsWith('départ') ? 'Départ' : 'Arrivée'}${m ? `, METAR de ${heure(L[L.length - 1].t)}` : ''}</p>${m ? A.decodeMetar({ ...m, obsTime: null }) : '<p>Aucun METAR.</p>'}${td ? `<p><b>Tendance</b> : <code>${esc(td)}</code></p>` : ''}${L.length ? `<details><summary>Messages des trois dernières heures</summary>${L.map((o) => `<p><code>${esc(o.raw)}</code></p>`).join('')}</details>` : ''}</section>`; };
      const encore = attente < ATTENTES && v.clair(t + H, t + H + v.duree);
      z.innerHTML = `<section class="p-carte"><h3>${esc(C.nom(v.a))} → ${esc(C.nom(v.b))}</h3><p class="ju-n"><b>${heure(t)}</b><span>un jour ${/^[ao]/.test(mois(t)) ? `d'${mois(t)}` : `de ${mois(t)}`}, ${Math.round(v.d)} NM, ${Math.round(v.duree / 6e4)}\u00a0min de vol à ${VITESSE}\u00a0kt${attente ? `. Tu attends depuis ${attente} h` : ''}</span></p></section>${v.S.map(fiche).join('')}
        <section class="p-carte re-q"><h3>Que fais-tu ?</h3><div class="p-actes"><button type="button" class="p-bt p-fort" data-c="pars">Je pars</button>${encore ? '<button type="button" class="p-bt" data-c="attends">J\'attends une heure</button>' : ''}<button type="button" class="p-bt" data-c="renonce">Je renonce</button></div>${encore ? '' : '<p class="p-mot">Il n\'est plus possible d\'attendre : c\'est l\'heure de décider.</p>'}</section>`; titre();
    }
    // le vol, station après station ; il s'arrête à la première où le vol à vue est impossible
    function reponse() {
      const r = v.r = v.r || P.compare(v, O), fin = sens === 'renonce' || pas >= r.L.length - 1 || r.L[pas].lv === 2, vu = { ...r, L: sens === 'renonce' ? r.L : r.L.slice(0, pas + 1) }, m = r.lv == null ? ['Impossible à dire', 'Il manque le METAR du départ ou de l\'arrivée.'] : P.trou(r) ? ['Bon aux deux bouts, route non vérifiée', 'Il manque un METAR entre le départ et l\'arrivée : rien ne prouve que le vol passait.'] : MOTS[sens][r.lv];
      if (fin && !v.note) { v.note = true; store.set(CLE, [...store.get(CLE, []), { t: Date.now(), j: v.dep, r: `${v.a}-${v.b}`, c: sens, lv: r.lv, w: attente }].slice(-MAXI)); }
      z.innerHTML = `<section class="p-carte"><h3>${fin ? m[0] : `En vol, ${esc(r.L[pas].w)}`}</h3><p>${fin ? `${m[1]}${attente ? ` Tu as attendu ${attente} h.` : ''}` : `${esc(C.nom(r.L[pas].i))} : ${esc(r.L[pas].why)}.`}</p>${fin ? `<p class="p-mot">C'était le ${jour(v.dep)}, départ à ${heure(v.dep)}.</p>` : ''}<div class="p-actes">${fin ? '<button type="button" class="p-bt p-fort" data-a="tirer">Un autre jour</button><button type="button" class="p-bt" data-a="debut">Mes décisions</button>' : '<button type="button" class="p-bt p-fort" data-a="suite">Continuer le vol</button>'}</div></section>
        <section class="p-carte"><h3>Le vrai temps</h3>${P.detail(v, vu)}<p class="p-mot">${sens === 'pars' && fin && pas < r.L.length - 1 ? 'Ton vol s\'arrête ici : demi-tour ou déroutement. ' : ''}Cadre : les heures de ton vol. Vert : bon. Orange : limite. Rouge : impossible.</p></section>`; titre();
    }
    z.addEventListener('change', (e) => { if (e.target.dataset.k === 'id') id = e.target.value; });
    z.addEventListener('click', (e) => {
      const b = e.target.closest('[data-a], [data-c]'); if (!b) return; const { a, c } = b.dataset;
      if (a === 'tirer') tirer(); else if (a === 'debut') { debut(); titre(); } else if (a === 'suite') { pas++; reponse(); } else if (c === 'attends') { attente++; Object.assign(v, v.pose(v.dep + H)); question(); } else if (c) { sens = c; pas = 0; reponse(); }
    });
    debut(); return () => { mort = true; };
  };
})();
