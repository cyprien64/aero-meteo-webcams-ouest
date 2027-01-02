/* Vol à blanc : le vol préparé, joué en accéléré dans l'écran du mode en vol (redesign/envol.js), avec des imprévus.
   Rien n'est gardé ni envoyé : positions, heure et carburant sont fabriqués ici. Le bilan donne des faits (distance, carburant, délai), jamais une note de pilotage. */
(function () {
  const A = window.AWW, K = window.AWW_kit; if (!A || !K) return;
  const { esc } = A, fini = Number.isFinite, VITESSES = [1, 5, 15, 30], TAUX = 500;   // montée et descente simulées : 500 ft/min
  const mmss = (s) => (s < 90 ? `${Math.round(s)} s` : `${Math.round(s / 60)} min`);

  // ---------- l'avion simulé : fonctions pures. geo = { distNm, bearing, destPt } (AWW.prep)
  const debut = (r, o) => ({ s: 0, k: 0, x: 0, lat: 0, p: r.legs[0].a, trk: r.legs[0].tc, gs: 0, alt: o.elevDep, vise: o.ft, L: r.bord - r.montee, vent: 1, conso: 1, derive: 0, but: null, fini: false });
  const resteNm = (e, r, geo) => (e.but ? geo.distNm(e.p, e.but.p) : r.legs.slice(e.k).reduce((s, l, i) => s + l.dist - (i ? 0 : e.x), 0));
  // avance de dt secondes (petits pas : les virages et l'arrivée restent justes à grande vitesse)
  function avance(e0, dt, r, o, geo) {
    let e = { ...e0 };
    for (let reste = dt; reste > 1e-6 && !e.fini; reste -= 2) {
      const h = Math.min(2, reste) / 3600, l = r.legs[e.k], voulu = l.gs * e.vent; e.s += h * 3600;
      e.gs += Math.max(-7200 * h, Math.min(7200 * h, voulu - e.gs));   // 2 kt par seconde
      const d = e.gs * h, D = resteNm(e, r, geo), sol = e.but ? e.but.elev : o.elevArr, bas = sol + 1000;
      if (e.but) { e.trk = geo.bearing(e.p, e.but.p); e.p = geo.destPt(e.p, e.trk, Math.min(d, D)); }
      else {
        e.x += d; e.lat += e.derive ? e.derive * d : -Math.sign(e.lat) * Math.min(Math.abs(e.lat), .35 * d);
        while (e.x > r.legs[e.k].dist && r.legs[e.k + 1]) { e.x -= r.legs[e.k].dist; e.k++; }
        const n = r.legs[e.k], q = geo.destPt(n.a, n.tc, Math.min(e.x, n.dist)); e.trk = n.tc; e.p = e.lat ? geo.destPt(q, n.tc + 90, e.lat) : q;
      }
      const descend = e.alt > bas && (e.alt - bas) / TAUX * e.gs / 60 >= D - 1, cible = descend ? bas : Math.max(Math.min(e.vise, o.ft), e.gs < 50 ? e.alt : 0);
      e.alt += Math.max(-TAUX * 60 * h, Math.min(TAUX * 60 * h, (e.gs < 50 ? e.alt : cible) - e.alt)); e.L = Math.max(0, e.L - r.ff * e.conso * h);
      if (D - d < .15) e = { ...e, fini: true, gs: 0, alt: sol, p: e.but ? e.but.p : r.legs[r.legs.length - 1].b };
      else if (e.L <= 0) e = { ...e, fini: true, sec: true };
    }
    return e;
  }
  console.assert((() => {   // terre plate : 1 degré = 60 NM
    const R = Math.PI / 180, geo = { distNm: (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]) * 60, bearing: (a, b) => (Math.atan2(b[1] - a[1], b[0] - a[0]) / R + 360) % 360, destPt: (p, c, d) => [p[0] + Math.cos(c * R) * d / 60, p[1] + Math.sin(c * R) * d / 60] };
    const leg = (a, b) => ({ a, b, dist: geo.distNm(a, b), tc: geo.bearing(a, b), gs: 100 }), r = { legs: [leg([44, 0], [44.5, 0]), leg([44.5, 0], [44.5, .5])], bord: 60, montee: 6, ff: 30 }, o = { ft: 2500, elevDep: 500, elevArr: 300 }, va = (e, n, dt) => { for (let i = 0; i < n && !e.fini; i++) e = avance(e, dt, r, o, geo); return e; };
    const a = va(debut(r, o), 600, 1), b = va(debut(r, o), 80, 7.5), f = va(debut(r, o), 900, 5), d = va({ ...a, but: { p: [44, 0], elev: 500 } }, 900, 5), g = va({ ...a, derive: .1 }, 60, 5);
    return Math.abs(a.x - 16.3) < .5 && a.alt === 2500 && Math.abs(a.L - 49) < .2 && Math.abs(a.x - b.x) < .2 && f.fini && f.k === 1 && f.alt === 300 && Math.abs(f.s - 2180) < 60 && Math.abs(f.L - 35.8) < .8 && d.fini && d.p[0] === 44 && d.alt === 500 && Math.abs(g.lat) > .5 && va({ ...debut(r, o), L: 1 }, 900, 5).sec;
  })(), 'avance : distance, altitude, carburant, arrivée, déroutement, panne sèche');

  // ---------- imprévus : placés entre 20 et 80 % de la route, jamais deux fois le même
  const IMPREVUS = ['gps', 'vent', 'jauge', 'plafond', 'ferme', 'passager', 'radio'], FIN = ['ferme', 'passager', 'radio'], SURPRISE = 9;   // FIN : ceux qui font se dérouter, un seul par vol, en dernier
  function tirage(n, hasard) {
    const L = IMPREVUS.slice(); for (let i = L.length - 1; i > 0; i--) { const j = Math.floor(hasard() * (i + 1)); [L[i], L[j]] = [L[j], L[i]]; }
    const seul = L.find((x) => FIN.includes(x));
    return L.filter((x) => !FIN.includes(x) || x === seul).slice(0, n).sort((a, b) => FIN.includes(a) - FIN.includes(b)).map((id, i) => ({ id, a: .2 + .6 * (i + .2 + .6 * hasard()) / n }));
  }
  // « Surprise » : un à trois imprévus, du début à la fin du vol, et toujours une panne radio ou un terrain fermé
  function surprise(hasard) {
    const T = tirage(1 + Math.floor(hasard() * 3), hasard); if (!['radio', 'ferme'].includes(T[T.length - 1].id)) T[T.length - 1].id = hasard() < .5 ? 'radio' : 'ferme';
    return T.map((x) => ({ ...x, a: .06 + (x.a - .2) * 1.3 }));
  }
  console.assert((() => { let x = 1; const h = () => (x = x * 16807 % 2147483647) / 2147483647; for (let i = 0; i < 200; i++) { const T = tirage(3, h), f = T.findIndex((y) => y.id === 'ferme'); if (T.length !== 3 || new Set(T.map((y) => y.id)).size !== 3 || T.some((y, j) => y.a < .2 || y.a > .8 || (j && y.a <= T[j - 1].a)) || (f === 0) || T.filter((y) => FIN.includes(y.id)).length > 1) return false; const S = surprise(h); if (S.length < 1 || S.length > 3 || !['radio', 'ferme'].includes(S[S.length - 1].id) || S.some((y, j) => y.a < .06 || y.a > .85 || (j && y.a <= S[j - 1].a) || S.findIndex((w) => w.id === y.id) !== j)) return false; } return !tirage(0, h).length && tirage(4, h).length === 4; })(), 'tirage : imprévus différents, dans l\'ordre, au milieu du vol');

  // feux de la tour vers un avion en vol et panne radio en VFR : règlement européen SERA, appendice 1 (tableau AP 1-1) et SERA.14083, version française du 17/01/2026
  const FEUX = {
    vert: ['un feu vert continu', 'atterrir', 'Feu vert continu : tu es autorisé à atterrir.'], rouge: ['un feu rouge continu', 'circuit', 'Feu rouge continu : cède le passage à un autre avion et reste dans le circuit.'],
    verts: ['des éclats verts', 'revenir', 'Éclats verts : reviens pour atterrir, l\'autorisation viendra ensuite.'], rouges: ['des éclats rouges', 'ailleurs', 'Éclats rouges : terrain dangereux, n\'atterris pas.'] };
  const REP = [['atterrir', 'Atterrir'], ['circuit', 'Rester dans le circuit et céder le passage'], ['revenir', 'Revenir pour atterrir, puis attendre un autre signal'], ['ailleurs', 'Ne pas atterrir ici']];
  console.assert(Object.values(FEUX).every(([, r]) => REP.some(([k]) => k === r)) && new Set(Object.values(FEUX).map((x) => x[1])).size === 4, 'feux de la tour : une bonne réponse chacun');

  // ---------- le jeu
  async function joue(trip, et, niveau, force) {
    const PV = A.prep, geo = PV, b = trip[et], R = [{ ...PV.envol.volRoute(trip)[et], et: 0 }], r = R[0]; r.legs = r.legs.map((l) => ({ ...l, et: 0 }));
    const elev = (id) => { const v = PV.vacAt(id) || {}, a = A.aptByIcao[id] || {}; return +v.alt || +a.elev || 0; }, o = { ft: b.f.ft, elevDep: elev(r.dep), elevArr: elev(r.arr) }, total = r.legs.reduce((s, l) => s + l.dist, 0);
    let e = debut(r, o), T = force ? force.map((x) => ({ ...x })) : niveau === SURPRISE ? surprise(Math.random) : tirage(niveau, Math.random), approche = null, v = 5, pause = false, carte = null, envoie = null, minuteur = 0, vol = null, coupe = 0, arrive = '', dernier = 0, fait = 0;
    const N = [], t0 = r.t, box = () => document.getElementById('envol'), journal = (x) => { const y = { s: e.s, ...x }; N.push(y); return y; };
    const src = { now: () => t0 + Math.round(e.s * 1000), ecoute: (f) => { envoie = f; }, fin: (j) => { clearInterval(minuteur); K.ouvre('blanc', { trip, bilan: bilan(j) }); } };
    const position = () => { if (envoie && !coupe) { dernier = e.s; envoie({ coords: { latitude: e.p[0], longitude: e.p[1], heading: e.gs > 5 ? e.trk : null, speed: e.gs / 1.94384, altitude: e.alt / 3.28084, accuracy: 8, altitudeAccuracy: 10 } }); } };

    if (!window.AWW_envolBlanc) await Promise.all([K.style('redesign/envol.css'), K.lire('script', 'src', 'redesign/envol.js')]);
    vol = await window.AWW_envolBlanc(R, src);
    if (!vol) { alert('Un vrai vol est en cours dans le mode en vol : quitte-le avant de lancer un vol à blanc.'); return; }
    const barre = K.el('div', 'b-barre'), fiche = K.el('section', 'b-fiche'); fiche.hidden = true; fiche.setAttribute('role', 'alertdialog'); fiche.setAttribute('aria-label', 'Imprévu'); box().classList.add('b-blanc'); box().append(barre, fiche);
    const montreBarre = () => { barre.innerHTML = `<b>Vol à blanc</b><button type="button" data-b="pause">${pause ? 'Reprendre' : 'Pause'}</button><button type="button" data-b="vitesse" aria-label="Vitesse du temps : ${v} fois. Changer">× ${v}</button>`; }; montreBarre();

    // terrains proposés pour un déroutement : les plus proches, avec ce que le site en sait
    const proches = (n) => A.APTS.map((a) => ({ a, d: geo.distNm(e.p, [a.la, a.lo]) })).filter((x) => x.a.icao !== fermeId).sort((x, y) => x.d - y.d).slice(0, n); let fermeId = '';
    const ligneT = ({ a, d }) => { const x = PV.vacAt(a.icao) || {}, m = A.metars[a.icao]; return `<button type="button" data-t="${esc(a.icao)}"><b>${esc(a.icao)} ${esc(a.name)}</b><span>${Math.round(d)} NM au ${PV.r3(geo.bearing(e.p, [a.la, a.lo]))}° · ${(x.rwy || [])[0] ? `piste ${esc(x.rwy[0])}` : 'piste à vérifier'} · ${m ? esc(m.fltCat || 'catégorie inconnue') : 'pas de METAR'}</span></button>`; };
    function demande(x) {   // titre, texte, choix [[id, libellé]], puis suite(id, terrain)
      carte = { ...x, s: e.s, note: journal({ quoi: x.titre, choix: null }) }; fiche.hidden = false; box().classList.add('b-choix');
      fiche.innerHTML = `<h2>${esc(x.titre)}</h2><p>${esc(x.texte)}</p><div class="b-choix-l">${x.choix.map(([id, t], i) => `<button type="button" data-c="${id}" class="${x.choix.length > 1 || i ? '' : 'v-fort'}">${esc(t)}</button>`).join('')}</div>`; fiche.querySelector('button').focus({ preventScroll: true });
    }
    function terrains() { fiche.innerHTML = `<h2>Vers quel terrain ?</h2><div class="b-choix-l">${proches(5).map(ligneT).join('')}<button type="button" data-c="retour">Revenir aux choix</button></div>`; fiche.querySelector('button').focus({ preventScroll: true }); }
    const clos = (txt, plus = {}) => { Object.assign(carte.note, { choix: txt, delai: e.s - carte.s, ...plus }); carte = null; fiche.hidden = true; box().classList.remove('b-choix'); };
    function vers(id) {
      const a = A.aptByIcao[id], pres = proches(1)[0], d = geo.distNm(e.p, [a.la, a.lo]);
      clos(`déroutement vers ${id}`, { d, pres: pres && pres.a.icao !== id && pres.d < d - 1 ? { id: pres.a.icao, d: pres.d } : null }); e.but = { p: [+a.la, +a.lo], elev: elev(id), id }; e.derive = 0; arrive = id;
    }
    const tour = (id) => /TWR/.test(((PV.vacAt(id) || {}).freqs || []).join(' '));
    function feu(k) {   // près d'un terrain qui a une tour : elle parle avec sa lampe
      const id = arrive || r.arr, [vu, bon, sens] = FEUX[k]; if (!tour(id)) return;
      demande({ titre: `La tour de ${id} te fait signe`, texte: `Elle dirige vers toi ${vu}. Que fais-tu ?`, choix: REP, suite: (c) => {
        const regle = `${c === bon ? 'C\'est bien ça. ' : ''}${sens} De jour, tu réponds en balançant les ailes, sauf en base et en finale.`, dit = REP.find((y) => y[0] === c)[1].toLowerCase();
        if (c === 'ailleurs') { fermeId = id; carte.note.regle = regle; terrains(); } else clos(dit, { regle }); } });
    }
    const minis = A.store.get('minima', {}).ceil, solIci = () => { const x = r.sol.length ? r.sol.reduce((m, q) => (Math.abs(q[0] - fait) < Math.abs(m[0] - fait) ? q : m))[1] : null; return x ?? (+proches(1)[0].a.elev || 0); };
    const JEU = {
      gps() { coupe = e.s + 240; e.derive = Math.random() < .5 ? .12 : -.12; journal({ quoi: 'Perte du GPS pendant 4 minutes', id: 'gps' }); },
      vent() { e.vent = .78; journal({ quoi: 'Vent de face plus fort que prévu', id: 'vent', choix: `vitesse sol ${Math.round(r.legs[e.k].gs * .78)} kt au lieu de ${Math.round(r.legs[e.k].gs)} kt` }); },
      jauge() {
        e.L = Math.max(1, e.L - Math.max(8, r.bord * .14)); const L = Math.floor(e.L), avant = (vol.etat().jauge || {}).t;
        demande({ titre: 'Tes jauges', texte: `Tu lis ${L} L au total. C'est moins que prévu. Entre cette valeur avec le bouton « Jauges », puis regarde ce qu'il te restera à l'arrivée.`, choix: [['lu', 'J\'ai lu']], suite: () => clos('lecture faite', { id: 'jauge', L, avant }) });
      },
      plafond(n = 1) {
        const g = solIci(), h = n === 1 ? 900 : 500, base = Math.round((g + h) / 100) * 100;
        demande({ titre: n === 1 ? 'Le plafond baisse' : 'Le plafond baisse encore', texte: `Devant toi, la base des nuages est vers ${base} ft, soit environ ${h} ft au-dessus du sol.${fini(+minis) && +minis > 0 ? ` Ton minimum enregistré : ${minis} ft.` : ''} Que fais-tu ?`,
          choix: [['derouter', 'Me dérouter'], ['demi', `Revenir à ${r.dep}`], ['continuer', 'Descendre et continuer']],
          suite: (c) => { if (c === 'derouter') { terrains(); return; } if (c === 'demi') { vers(r.dep); return; } clos(`descente à ${base - 200} ft et poursuite`, { id: 'plafond', h, sous: +minis > h ? +minis : 0 }); e.vise = base - 200; if (n === 1) T.unshift({ id: 'plafond2', a: Math.min(.92, fait / total + .12) }); } });
      },
      plafond2() { JEU.plafond(2); },
      radio(signal) {
        const feux = Object.keys(FEUX), k = signal || feux[Math.floor(Math.random() * feux.length)];
        demande({ titre: 'Plus personne ne répond', texte: 'Tu appelles deux fois : silence. Volume, casque et fréquence sont bons. L\'ancienne fréquence ne répond pas non plus. Quel code mets-tu au transpondeur ?', choix: [['7700', '7700'], ['7600', '7600'], ['7500', '7500']], suite: (c) => {
          clos(`code ${c}`, { regle: `${c === '7600' ? 'C\'est bien ça. ' : ''}7600 : panne radio. 7700 : détresse. 7500 : détournement.` }); approche = () => feu(k);
          demande({ titre: 'Sans radio, où vas-tu ?', texte: `Tu es toujours en conditions de vol à vue. ${r.arr} est à ${Math.round(resteNm(e, r, geo))} NM${tour(r.arr) ? ' et a une tour' : ''}.`, choix: [['continuer', `Continuer jusqu'à ${r.arr}`], ['demi', `Revenir à ${r.dep}`], ['derouter', 'Choisir un terrain proche']], suite: (d) => {
            carte.note.regle = 'La règle en vol à vue : reste en conditions de vol à vue, pose-toi à l\'aérodrome approprié le plus proche, puis préviens le contrôle au plus vite, par téléphone par exemple.';
            if (d === 'derouter') terrains(); else if (d === 'demi') vers(r.dep); else clos(`poursuite vers ${r.arr}`, { d: resteNm(e, r, geo), pres: (() => { const y = proches(1)[0]; return y && y.a.icao !== r.arr && y.d < resteNm(e, r, geo) - 1 ? { id: y.a.icao, d: y.d } : null; })() }); } });
        } });
      },
      ferme() { fermeId = r.arr; demande({ titre: `${r.arr} ne peut plus t'accueillir`, texte: 'La piste vient de fermer : un avion y est immobilisé, durée inconnue. Que fais-tu ?', choix: [['derouter', 'Choisir un autre terrain'], ['demi', `Revenir à ${r.dep}`]], suite: (c) => (c === 'demi' ? vers(r.dep) : terrains()) }); },
      passager() { demande({ titre: 'Ton passager ne va pas bien', texte: 'Il est pâle et a du mal à respirer. Que fais-tu ?', choix: [['derouter', 'Me poser au plus vite'], ['continuer', `Continuer jusqu'à ${r.arr}`]], suite: (c) => (c === 'derouter' ? terrains() : clos('poursuite du vol', { reste: resteNm(e, r, geo) / Math.max(60, e.gs) * 60 })) }); },
    };
    function bilan(j) {   // j : jauges et alertes du mode en vol, lues juste avant sa fermeture
      const N2 = N.map((x) => ({ ...x }));
      N2.filter((x) => x.id === 'jauge').forEach((x) => { const y = j.jauge; x.entree = y && y.t !== x.avant && y.t >= t0 + x.s * 1000 ? { L: y.L, delai: (y.t - t0) / 1000 - x.s } : null; });
      return { N: N2, fini: e.fini, sec: !!e.sec, arr: arrive || r.arr, dep: r.dep, prevu: r.arr, L: e.L, res: r.res, s: e.s, prevuS: r.legs.reduce((s, l) => s + l.dist / l.gs, 0) * 3600, alertes: j.alertes, niveau, et };
    }
    function tic() {
      if (pause) return;
      if (carte) { e = avance(e, .25, r, o, geo); if (e.s - dernier >= 1) position(); }   // le temps de décider est du temps de vol
      else {
        const al = box().querySelector('.v-alerte:not([hidden])'), dt = .25 * (al ? Math.min(v, 5) : v), x0 = e.k, r0 = e.x; e = avance(e, dt, r, o, geo); if (!e.but) fait += e.k === x0 ? e.x - r0 : r.legs[x0].dist - r0 + e.x;
        if (coupe && e.s >= coupe) { const w = vol.etat().vue, d = w && w.est ? geo.distNm(w.p, e.p) : null; coupe = 0; e.derive = 0; const n = N.find((x) => x.id === 'gps'); n.ecart = d; }
        if (e.s - dernier >= 1) position();
        if (!e.but && !coupe && T.length && fait / total >= T[0].a) { const x = T.shift(); if (x.id === 'radio') JEU.radio(x.signal); else JEU[x.id](); position(); }
        if (approche && !carte && resteNm(e, r, geo) < 4) { const f = approche; approche = null; f(); }
      }
      if (e.fini) { clearInterval(minuteur); position(); vol.ferme(); }
    }
    box().addEventListener('click', (ev) => {
      const c = ev.target.closest('button'); if (!c) return;
      if (c.dataset.b === 'pause') { pause = !pause; montreBarre(); barre.querySelector('[data-b="pause"]').focus(); }
      else if (c.dataset.b === 'vitesse') { v = VITESSES[(VITESSES.indexOf(v) + 1) % VITESSES.length]; montreBarre(); barre.querySelector('[data-b="vitesse"]').focus(); }
      else if (c.dataset.t && carte) vers(c.dataset.t);
      else if (c.dataset.c === 'retour' && carte) { const x = carte; fiche.innerHTML = ''; N.pop(); demande(x); carte.s = x.s; }
      else if (c.dataset.c && carte) carte.suite(c.dataset.c);
    });
    position(); minuteur = setInterval(tic, 250);
  }

  // ---------- écran de départ et bilan
  function montreBilan(z, x) {
    const B = x.bilan, L = Math.floor(B.L), ligne = (n) => {
      const S = [];
      if (n.id === 'gps') S.push(n.ecart == null ? 'Vol arrêté avant le retour du GPS.' : `Au retour du GPS, la position estimée par le site était à ${n.ecart.toFixed(1)} NM de la vraie : dans la réalité, c'est ta carte et tes repères qui comptent.`);
      else if (n.id === 'jauge') S.push(n.entree ? `Valeur entrée ${mmss(n.entree.delai)} plus tard : ${n.entree.L} L pour ${n.L} L lus.` : `Tu n'as pas entré les ${n.L} L lus : le carburant affiché à l'arrivée est resté trop optimiste.`);
      else if (n.choix) S.push(`${n.choix[0].toUpperCase()}${n.choix.slice(1)}${fini(n.delai) ? `, décidé en ${mmss(n.delai)}` : ''}${fini(n.d) ? `, à ${Math.round(n.d)} NM` : ''}.`);
      else S.push('Pas de décision avant la fin du vol.');
      if (n.pres) S.push(`${n.pres.id} était plus proche (${Math.round(n.pres.d)} NM).`);
      if (n.sous) S.push(`Le plafond annoncé (${n.h} ft) était sous ton minimum enregistré (${n.sous} ft).`);
      if (fini(n.reste)) S.push(`Il restait ${Math.round(n.reste)} min de vol.`);
      if (n.regle) S.push(n.regle);
      return `<li><b>${Math.floor(n.s / 60)} min · ${esc(n.quoi)}</b><span>${esc(S.join(' '))}</span></li>`; };
    const fin = B.sec ? 'Panne de carburant' : !B.fini ? 'Vol arrêté en route' : B.arr === B.prevu ? `Arrivé à ${B.arr}` : B.arr === B.dep ? `Revenu à ${B.dep}` : `Posé à ${B.arr}`;
    z.innerHTML = `<section class="p-carte b-bilan"><h3>${esc(fin)}</h3><div class="b-faits"><p><small>Temps de vol</small><b>${Math.round(B.s / 60)} min</b><span>prévu sans imprévu : ${Math.round(B.prevuS / 60)} min</span></p><p class="${B.L < B.res ? 'b-non' : ''}"><small>${B.fini ? 'Carburant à l\'arrivée' : 'Carburant restant'}</small><b>${L} L</b><span>${B.L < B.res ? 'sous la' : ''} réserve : ${B.res} L</span></p><p><small>Alertes d'espace</small><b>${B.alertes}</b><span>vues dans le vol</span></p></div></section>
      <section class="p-carte"><h3>${B.N.length ? 'Ce qui s\'est passé' : 'Aucun imprévu dans ce vol'}</h3>${B.N.length ? `<ol class="b-fil">${B.N.map(ligne).join('')}</ol>` : ''}<p class="p-mot">Le site donne des faits, pas une note. Parles-en avec ton instructeur.</p></section>
      <div class="p-actes"><button type="button" class="p-bt p-fort" data-n="encore">Recommencer</button></div>`;
    z.querySelector('[data-n]').addEventListener('click', () => accueil(z, x.trip, x.bilan.niveau, x.bilan.et));
  }
  function accueil(z, trip, niveau = 2, et = 0) {
    const N = [[0, 'Calme', 'Le vol comme prévu'], [2, 'Normal', 'Deux imprévus'], [4, 'Exigeant', 'Quatre imprévus'], [SURPRISE, 'Surprise', 'Panne radio ou terrain fermé, sans prévenir']], b = () => trip[et];
    const dessine = () => { z.innerHTML = `<section class="p-carte"><h3>${esc(b().f.dep)} → ${esc(b().f.arr)}</h3><p>${Math.round(b().totDist)} NM, ${Math.round(b().totMin)} min prévues. Tu gardes l'écran du mode en vol : jauges, terrains et alertes marchent comme en vrai.</p>
        ${trip.length > 1 ? `<div class="b-puces" role="group" aria-label="Étape">${trip.map((x, i) => `<button type="button" data-et="${i}" aria-pressed="${i === et}">${esc(x.f.dep)} → ${esc(x.f.arr)}</button>`).join('')}</div>` : ''}</section>
      <div class="p-liste b-niveaux" role="group" aria-label="Difficulté">${N.map(([n, t, s]) => `<button type="button" class="p-choix" data-niv="${n}" aria-pressed="${n === niveau}"><b>${t}</b><span>${s}</span></button>`).join('')}</div>
      <div class="p-actes"><button type="button" class="p-bt p-fort" data-n="go">Décoller</button></div><p class="p-mot">Exercice : montée et descente à 500 ft/min, sans virages. Ne remplace pas un vol avec instructeur.</p>`; };
    dessine();
    z.onclick = (e) => {
      const c = e.target.closest('button'); if (!c) return;
      if (c.dataset.niv) { niveau = +c.dataset.niv; dessine(); z.querySelector(`[data-niv="${niveau}"]`).focus(); } else if (c.dataset.et) { et = +c.dataset.et; dessine(); z.querySelector(`[data-et="${et}"]`).focus(); }
      else if (c.dataset.n === 'go') { z.onclick = null; z.dispatchEvent(new CustomEvent('b-ferme')); joue(trip, et, niveau).catch((x) => { console.error('vol à blanc', x); alert('Le vol à blanc n\'a pas pu démarrer. Vérifie le réseau, puis réessaie.'); }); }
    };
  }
  window.AWW_blanc = (z, x, ferme) => { z.addEventListener('b-ferme', ferme); if (x && x.bilan) montreBilan(z, x); else accueil(z, x); };
  window.AWW_blanc.joue = joue;   // tests/repeter_test.mjs : imprévus choisis au lieu d'être tirés au sort
})();
