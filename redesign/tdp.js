/* Tour de piste et arrivée en 3D : relief, photo, bâtiments et arbres de l'IGN, piste réelle, circuit lu sur la carte VAC (tracé, côté, hauteur, zones à éviter), film depuis le cockpit, et « Panne » (champs à portée tout autour du terrain).
   Une image pour préparer sa tête. Le côté du circuit n'est jamais deviné : lu sur la VAC sans doute possible, sinon demandé au pilote ; ce qui n'est pas dessiné sur la carte est dit « type ». Décor : redesign/decor3d.js. */
(function () {
  const A = window.AWW, PV = A && A.prep, G3 = window.AWW_3d, Q = window.AWW_piste3d, D3 = window.AWW_decor3d; if (!PV || !G3 || !Q || !D3) return;
  const { esc } = A, { projette, tampon } = G3, { KT, FT } = Q, R = Math.PI / 180, PRES = 5000, LOIN = 18000, CHAMPS = 7000, TX = [[700, 17, 2048], [1900, 16, 2048], [PRES, 15, 2048], [LOIN, 12, 1024]];   // photo : demi-côté (m), zoom IGN, pixels
  const ft = (m, p = 10) => Math.round(m / FT / p) * p, nm = (m) => (m / 1852).toFixed(1).replace('.', ','), heure = (e) => { const h = Math.round((((e % 360) + 360) % 360) / 30) % 12; return h ? `à ${h} h` : 'droit devant'; };

  // ---------- données du terrain : sens de piste, côté du circuit, hauteur, vent
  // hv : hauteurs que la carte écrit en vert, pour les hélicoptères
  const tdpDe = (v, elev, hv = []) => { const L = (v.tdp || []).filter((x) => !hv.includes(parseInt(x, 10))), a = +(/(\d{3,4})\s*ft/i.exec(L[0] || '') || [])[1] || 0; return a ? { alt: a, txt: `lu sur la VAC${L.length > 1 ? `, qui donne aussi ${L.slice(1).map((x) => x.replace(/ \(.*/, '')).join(' et ')} pour d'autres appareils` : ''}` } : { alt: elev + 1000, txt: '1 000 ft par défaut, à vérifier sur la VAC' }; };
  /* hauteur du tour de piste : celle écrite près du tracé, celle d'un autre circuit de la carte, sinon le texte de la VAC.
     Le texte donne plus haut que la carte : la plus haute est gardée, l'autre est sans doute celle des ULM. x : lecture de deVac ; lu : le côté choisi est celui de la carte */
  function hauteurDe(v, elev, x, lu) {
    const h = lu && x.h ? x.h : x.ha, T = (v.tdp || []).map((t) => parseInt(t, 10)).filter((a) => a && !(x.hv || []).includes(a)), haut = Math.max(0, ...T); if (!h) return tdpDe(v, elev, x.hv);
    if (haut > h[0]) return { alt: haut, txt: `lu sur la VAC, qui écrit aussi ${h[0]} ft près d'un tracé, peut-être pour les ULM : vérifie laquelle est la tienne` };
    const ulm = h[1] < 700 ? ` ; ${h[1]} ft au-dessus du terrain, c'est bas : vérifie qu'elle n'est pas pour les ULM` : '';
    if (h !== x.h) return { alt: h[0], txt: `lu sur la carte VAC pour un autre circuit du terrain, à vérifier${ulm}` };
    return { alt: h[0], txt: `lu sur la carte VAC, page ${x.page}${x.h2 ? `, qui écrit aussi ${x.h2.join(' et ')} ft près de ce tracé : vérifie laquelle est la tienne` : ulm}` };
  }
  console.assert(hauteurDe({ tdp: ['1500 ft (1000 ft AAL)', '1000 ft (500 ft AAL)'] }, 500, { h: [1000, 500] }, true).alt === 1500 && hauteurDe({ tdp: ['860 ft (800 ft AAL)'] }, 62, { h: [1600, 1500], hv: [860] }, true).alt === 1600 && hauteurDe({ tdp: ['860 ft'] }, 62, { h: [700, 640], hv: [860] }, true).alt === 700 && hauteurDe({}, 300, { ha: [1300, 1000] }, false).alt === 1300 && hauteurDe({}, 300, {}, false).alt === 1300, 'tour de piste 3D : hauteur');
  function sensDe(L, dist) {
    return L.flatMap((r) => [[r.n[0], r.a, r.b], [r.n[1], r.b, r.a]].map(([nom, t, e]) => { const d = dist.filter((x) => x[0] === nom).sort((x, y) => Math.abs(x[2] - r.l) - Math.abs(y[2] - r.l))[0] || []; return { nom, t, e, l: r.l, w: r.w || 30, lda: d[5] || null, herbe: !!d[6] }; }));
  }
  // vent : [d'où il vient, kt] ; null : inconnu. Le sens le plus face au vent, sinon le premier
  const face = (cap, w) => (w ? w[1] * Math.cos((w[0] - cap) * R) : 0);
  const auVent = (S, w) => S.reduce((m, s, i) => (face(s.cap, w) > face(S[m].cap, w) + .5 ? i : m), 0);
  // précision de la lecture : écart entre la piste dessinée et la piste connue ; absent, la carte est placée par son seul cadre
  const pres = (x) => (x.cale == null ? 'sans contrôle sur la piste' : `à ${Math.max(50, Math.ceil(x.cale / 50) * 50)} m près`);
  const coteDe = (choix, lu) => (choix === 1 || choix === -1 ? { c: choix, src: 'choisi par toi' } : lu === 'G' || lu === 'D' ? { c: lu === 'G' ? 1 : -1, src: 'lu sur la VAC' } : { c: 0, src: /DG/.test(lu || '') ? 'La VAC dessine un circuit de chaque côté.' : lu === '?G' || lu === '?D' ? `La VAC semble indiquer ${lu === '?G' ? 'la gauche' : 'la droite'}, sans certitude.` : 'Le côté n\'a pas pu être lu sur la VAC.' });
  console.assert(tdpDe({ tdp: ['1300 ft (1000 ft AAL)'] }, 300).alt === 1300 && tdpDe({}, 300).alt === 1300 && sensDe([{ n: ['08', '26'], a: [0, 0], b: [0, 1], l: 962 }], [['26', 257, 962, 962, 962, 778, 1]])[1].lda === 778
    && auVent([{ cap: 80 }, { cap: 260 }], [270, 10]) === 1 && auVent([{ cap: 80 }, { cap: 260 }], null) === 0 && coteDe(undefined, 'D').c === -1 && coteDe(1, 'D').c === 1 && !coteDe(undefined, '?G').c && !coteDe(undefined, 'DG').c && !coteDe().c && heure(350) === 'droit devant' && heure(-90) === 'à 9 h', 'tour de piste 3D : piste, hauteur, vent, côté jamais deviné');

  // photo aérienne : tuiles de l'IGN assemblées dans une image carrée ; null si aucune tuile
  async function photo(pl, demi, z, cote, arret) {
    const n = 2 ** z, [mx, my] = Q.merc(pl.la0, pl.lo0), W = 2 * Math.PI * 6378137, X = (mx / W + .5) * n, Y = (.5 - my / W) * n, d = demi / pl.c / W * n, c = document.createElement('canvas'); c.width = c.height = cote; const g = c.getContext('2d'), k = cote / (2 * d), T = []; let vus = 0;
    for (let x = Math.floor(X - d); x <= Math.floor(X + d); x++) for (let y = Math.floor(Y - d); y <= Math.floor(Y + d); y++) T.push([x, y]);
    await Promise.all(Array.from({ length: 8 }, async () => { while (T.length && !arret()) { const [x, y] = T.pop(); try {
      await D3.tuile(g, z, x, y, (x - X + d) * k, (y - Y + d) * k, k + .6); vus++; } catch (e) { console.warn('photo', e.message); } } }));
    return vus ? c : null;
  }

  const PENTE = 4, SOL = 1.22;   // pente (%) à partir de laquelle un seul sens sert à se poser ; hauteur du dessin de l'avion sur ses roues (m)
  const dateVac = (d) => { const m = /^(\d+) (\w{3}) (\d+)$/.exec(d), i = m ? ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'].indexOf(m[2]) : -1; return i < 0 ? d : `${m[1]}/${String(i + 1).padStart(2, '0')}/${m[3].length < 4 ? 20 : ''}${m[3]}`; };
  // tours de piste lus sur les VAC : version de la collecte, sinon celle livrée avec le site
  let circP = null; const circuits = async (id) => { circP = circP || A.getLive('circuits.json').catch(() => fetch('data/circuits.json').then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); })); try { return (await circP).data[id] || null; } catch (e) { console.warn('circuits', e.message); circP = null; return null; } };
  // mâts : deux plans croisés, bandes rouges et blanches. L : [[x, y, bas, haut]…]
  const poteaux = (L) => { const o = []; for (const [x, y, a, b] of L) for (let k = 0; k < 7; k++) { const u = a + (b - a) * k / 7, w = a + (b - a) * (k + 1) / 7, c = k % 2 ? [.95, .95, .95] : [.88, .12, .08]; for (const [i, j] of [[1.4, 0], [0, 1.4], [-1.4, 0], [0, -1.4]]) for (const [s, z, n] of [[-1, u, 0], [1, u, 0], [1, w, 0], [-1, u, 0], [1, w, 0], [-1, w, 0]]) o.push(x + i * s, y + j * s, z, j, i, n, ...c); } return new Float32Array(o); };
  console.assert(dateVac('02 NOV 23') === '02/11/2023' && dateVac('') === '' && poteaux([[0, 0, 100, 170]]).length === 7 * 4 * 6 * 9, 'tour de piste 3D : date de la carte, mâts');

  // reco : indicatif du terrain à reconnaître. Même décor, sans circuit : vue d'ensemble, et chaque finale vue de l'axe
  const DFIN = 2778, reculDe = (v) => 500 + (1 - v / 1000) * 8760, curseurDe = (d) => Math.round((1 - (d - 500) / 8760) * 1000);   // du curseur à la distance du seuil (m) : 5 NM à gauche, 500 m à droite
  console.assert(reculDe(0) === 9260 && reculDe(1000) === 500 && Math.abs(reculDe(curseurDe(DFIN)) - DFIN) < 6, 'reconnaissance : distance au seuil');

  /* trace GPS d'une approche (redesign/atterr.js) → trajectoire du moteur, un point toutes les 0,4 s ; d : 38 × secondes, l'avancement de la lecture est donc le temps réel. P : [s, avant le seuil ou après, à droite, hauteur ft, kt] ; seuil, c : position et cap de la piste ; zs : altitude du seuil (m) ; sol(x, y) */
  function rejoue(P, seuil, c, zs, sol) {
    const H = P.filter((p) => p[3] != null), u = [Math.sin(c * R), Math.cos(c * R)], n = H.length, O = []; if (n < 3) return null;
    const cr = (a, b, d, e, f) => .5 * (2 * b + (d - a) * f + (2 * a - 5 * b + 4 * d - e) * f * f + (3 * b - a - 3 * d + e) * f ** 3);   // courbe qui passe par les positions reçues
    for (let i = 0; i + 1 < n; i++) { const a = H[Math.max(0, i - 1)], b = H[i], d = H[i + 1], e = H[Math.min(n - 1, i + 2)], k = Math.max(1, Math.round((d[0] - b[0]) / .4)); for (let j = 0; j < k; j++) { const f = j / k, g = (m) => cr(a[m], b[m], d[m], e[m], f), s = g(1), w = g(2); O.push({ d: (b[0] + (d[0] - b[0]) * f - H[0][0]) * 38, s, w, x: seuil[0] + u[0] * s + u[1] * w, y: seuil[1] + u[1] * s - u[0] * w, h: b[3] + (d[3] - b[3]) * f, v: b[4] + (d[4] - b[4]) * f }); } }
    let cap = c; O.forEach((p, i) => { const a = O[Math.max(0, i - 3)], b = O[Math.min(O.length - 1, i + 3)], g = sol(p.x, p.y); if (Math.hypot(b.x - a.x, b.y - a.y) > 4) cap = Q.cap(b.x - a.x, b.y - a.y); p.cap = cap; p.g = g; p.sol = p.h <= 10 && p.s > -100; p.z = p.h * FT; const bas = (Number.isNaN(g) ? zs : g) + SOL; p.a = p.sol ? bas : Math.max(zs + p.z, bas);
      const e = Math.abs(Q.ecart(cap, c)); p.n = p.sol ? 'Au sol' : e < 35 ? (p.s > 0 ? 'Montée' : Math.abs(p.w) < 300 ? 'Finale' : 'Arrivée') : e > 145 ? 'Vent arrière' : p.s > 0 ? 'Vent traversier' : 'Étape de base'; });
    return { P: O, long: O[O.length - 1].d, t0: H[0][0] };
  }
  console.assert((() => { const T = rejoue([[-20, -600, 10, 200, 60], [-10, -300, 0, 100, 60], [0, 0, 0, 20, 58], [5, 150, 0, 0, 50]], [0, 0], 0, 100, () => 100), f = T.P.find((p) => p.d >= 380); return T.t0 === -20 && Math.abs(f.y + 300) < 1 && Math.abs(f.a - 100 - 100 * FT) < .1 && f.n === 'Finale' && Math.abs(T.P[0].x - 10) < .1 && T.P[T.P.length - 1].sol && rejoue([[0, 0, 0, null, 1]], [0, 0], 0, 0, () => 0) === null; })(), 'rejeu : trace GPS en trajectoire');

  // rejeu.lieu : { la, lo, nom } au lieu de ap et q : panne moteur n'importe où sur une trace (redesign/pire.js, redesign/decolle.js), avec bas (vrai : pas de demi-tour), type, fin, vf, vent [d'où, kt], t et pistes voisines ; T[0].P : [s, nord m, est m, altitude ft, kt], l'instant 0 est l'endroit étudié
  // rejeu : { ap, q sens de piste, course, T: [{ P, n nom, t, c durée du tour }…] }, le premier est suivi, les autres sont superposés ; course : le deuxième vole en même temps
  window.AWW_tdp = async (z, x, reco, rejeu) => {
    const lieu = rejeu && rejeu.lieu, ids = lieu ? [''] : [...new Set(typeof x === 'string' ? [x] : x.flatMap((b) => [b.f.arr, b.f.dep]))].filter((i) => A.aptByIcao[i]), trip = lieu || typeof x === 'string' ? null : x; let id = reco || ids[0], fini = false, raf = 0, tour = 0;
    if (!lieu && !A.aptByIcao[id]) { z.innerHTML = '<p class="p-vide" role="alert">Terrain inconnu du site.</p>'; return null; }
    const DIRS = ['le nord', 'le nord-est', 'l\'est', 'le sud-est', 'le sud', 'le sud-ouest', 'l\'ouest', 'le nord-ouest'];
    z.innerHTML = `<div class="s-vue t3" tabindex="0" role="img" aria-label="Vue en relief du terrain. Flèches : tourner la vue."><canvas></canvas><div class="s-tab" hidden></div><div class="s-noms"></div><p class="s-etat" role="status">Chargement du relief…</p><div class="s-info"></div><button type="button" class="p-bt t3-regard" data-s="regard" aria-pressed="false" hidden>Regarder la piste</button><div class="t3-q" hidden></div></div>
      <div class="s-bas"><div class="s-ligne"><button type="button" class="p-bt p-fort" data-s="lire">Lire</button><input type="range" min="0" max="1000" value="0" aria-label="Avancement"><button type="button" class="p-bt" data-s="vitesse" aria-label="Vitesse : 5 fois le temps réel. Changer">× 5</button></div>
      <div class="s-ligne t3-choix">${ids.length > 1 ? `<select data-k="id" aria-label="Terrain">${ids.map((i) => `<option value="${esc(i)}">${esc(i)}</option>`).join('')}</select>` : ''}<select data-k="genre" aria-label="Parcours"><option value="tdp">Tour de piste</option><option value="vac" hidden>Arrivée de la carte VAC</option><option value="verticale">Arrivée par la verticale</option><option value="direct">Arrivée directe</option></select><select data-k="piste" aria-label="Piste"></select><select data-k="d0" aria-label="Direction d'arrivée" hidden>${DIRS.map((n, i) => `<option value="${i * 45}">par ${n}</option>`).join('')}</select><button type="button" class="p-bt" data-s="cote">Côté</button></div>
      <div class="s-ligne s-opt" role="group" aria-label="Vue"><button type="button" data-v="poste" aria-pressed="false">Cockpit</button><button type="button" data-v="suite" aria-pressed="false">Suivre</button><button type="button" data-v="libre" aria-pressed="true">Libre</button><button type="button" data-s="photo" aria-pressed="true">Photo</button><button type="button" data-s="panne" aria-pressed="false">Panne</button></div>
      <p class="s-mot"></p></div>`;
    const V = z.querySelector('.s-vue'), cv = z.querySelector('canvas'), etat = z.querySelector('.s-etat'), info = z.querySelector('.s-info'), noms = z.querySelector('.s-noms'), tab = z.querySelector('.s-tab'), curs = z.querySelector('input'), carte = z.querySelector('.t3-q'), mot = z.querySelector('.s-mot'), $ = (s) => z.querySelector(s), $k = (k) => $(`[data-k="${k}"]`);
    if (reco) { z.classList.add('t3-reco'); if ($k('id')) $k('id').value = id; $('[data-v="libre"]').textContent = 'Ensemble'; curs.setAttribute('aria-label', 'Distance au seuil'); curs.hidden = true; }
    if (rejeu) { z.classList.add('t3-rejeu'); $('[data-s="vitesse"]').textContent = '× 2'; $('[data-s="vitesse"]').setAttribute('aria-label', 'Vitesse : 2 fois le temps réel. Changer'); }
    if (lieu) { $('[data-s="panne"]').hidden = true; $('[data-s="panne"]').insertAdjacentHTML('afterend', '<button type="button" data-s="haut" aria-pressed="false">+ 500 ft</button>'); }
    const gl = cv.getContext('webgl', { antialias: true, alpha: false, stencil: true }); if (!gl) { z.innerHTML = '<p class="p-vide" role="alert">Cet appareil ne permet pas la vue en 3D.</p>'; return null; }
    const calme = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let W3 = null, D = null, S = [], iS = 0, T = null, sols = [], tex = [null, null, null, null], tableau = null, objets = {}, X = 0, lit = false, vit = rejeu ? 2 : 5, vue = 'libre', az = 0, inc = 0, zoom = 1, avecPhoto = A.store.get('tdpPhoto', true), panne = !!lieu, plus = 0, regard = false, dernier = 0, M = null, sec = null, secT = 0, C = null, champsEtat = '';

    const form = A.store.get('prep2.form', {}), b0 = trip && trip[0], avion = lieu ? rejeu.type : b0 ? b0.f.T : (window.AIRCRAFT_TYPES || {})[((window.AIRCRAFT || []).find((q) => q.reg === form.reg) || (window.AIRCRAFT || [])[0] || {}).type] || {}, fin = (lieu && rejeu.fin) || avion.glide || 9, vf = (lieu && rejeu.vf) || parseFloat((avion.speeds || {})['V finesse max']) || 70;
    const besoinA = (elev) => Q.besoin(avion, elev);
    const info0 = () => { const L = trip ? trip.flatMap((b) => [b.arrInfo, b.depInfo]).filter((t) => t && t.id === id) : []; return L[0] || null; };
    function ventDe(a) {
      if (lieu) return { w: rejeu.vent, txt: '' };
      const proche = A.metars[id] ? { m: A.metars[id], d: 0 } : Object.values(A.metars || {}).filter((m) => m && Number.isFinite(+m.lat)).map((m) => ({ m, d: PV.distNm([+a.la, +a.lo], [+m.lat, +m.lon]) })).sort((p, q) => p.d - q.d)[0], m = proche && proche.d < 25 ? proche.m : null;
      if (!m || Date.now() - m.obsTime * 1000 > 2 * 36e5) return { w: null, txt: 'Vent inconnu : calculs sans vent.' }; if (!m.wspd || !Number.isFinite(m.wdir)) return { w: m.wspd ? null : [0, 0], txt: `Vent ${m.wspd ? 'variable' : 'calme'} au METAR${proche.d ? ` de ${m.icaoId || 'la station voisine'}` : ''}.` };
      return { w: [m.wdir, m.wspd], txt: `Vent ${String(m.wdir).padStart(3, '0')}° ${m.wspd} kt (METAR${proche.d ? ` à ${Math.round(proche.d)} NM` : ''})` };
    }

    // lumière à l'heure du vol ; sans vol, ou soleil trop bas pour un vol de jour : celle du milieu de journée. Vol de nuit : nuit
    function soleilDe(a) { const b = trip && (trip.find((q) => q.f.arr === id) || trip[0]), t = new Date((lieu && rejeu.t) || (b && b.f && b.f.time) || Date.now()), s = D3.soleil(t, +a.la, +a.lo); if (b && s[2] < -.07) return s; if (s[2] > .17) return s; const m = new Date(t); m.setUTCHours(11, 0, 0, 0); return D3.soleil(+m + (s[0] < 0 ? 2 : -1) * 36e5, +a.la, +a.lo); }

    async function charge() {
      const moi = ++tour, vieux = () => fini || moi !== tour, a = lieu || A.aptByIcao[id]; lecture(false); D = T = C = sec = null; sols = []; tex = [null, null, null, null]; champsEtat = ''; objets = {}; carte.hidden = true; info.innerHTML = ''; noms.innerHTML = ''; delete V.dataset.pret; etat.hidden = false; etat.classList.remove('s-non'); etat.textContent = 'Chargement du relief…';
      let v = lieu ? {} : PV.vacAt(id); if (!v) v = await A.getLive('vac.json').then((d) => d.data[id], (e) => console.warn('VAC', e.message)); v = v || {};
      const cir = lieu ? null : await circuits(id); let L = ((await A.profils()) || {})[id] || []; if (!L.length && cir && cir.pistes) L = cir.pistes; if (!L.length && !lieu) try { L = (await PV.osmRunways(a)).map((r) => { const h = PV.bearing(r.a, r.b), num = (q) => String(Math.round((((q - (v.var || 0)) % 360) + 360) % 360 / 10) || 36).padStart(2, '0'), n = String(r.ref).split('/'); return { a: r.a, b: r.b, l: PV.distNm(r.a, r.b) * 1852, n: n.length === 2 && Math.abs(Q.ecart(parseInt(n[0], 10) * 10, h)) < 90 ? n : [num(h), num(h + 180)] }; }); } catch (e) { console.warn('pistes', e.message); }
      if (vieux()) return; const p0 = L[0] ? [(L[0].a[0] + L[0].b[0]) / 2, (L[0].a[1] + L[0].b[1]) / 2] : [+a.la, +a.lo], pl = Q.plan(...p0), G = await Promise.all([Q.lisGrille(pl, PRES), Q.lisGrille(pl, LOIN)]); if (vieux()) return;
      const trous = G[1].H.reduce((s, h) => s + Number.isNaN(h), 0) / G[1].H.length; if (trous > .5 || Number.isNaN(Q.solDe(G)(0, 0))) { etat.textContent = 'Relief non chargé : vérifie le réseau, puis rouvre cet écran.'; etat.classList.add('s-non'); return; }
      const sol = Q.solDe(G), elev = +v.alt || +a.elev || ft(sol(0, 0), 1), w = ventDe(a); D = { a, v, cir, pl, sol, elev, z0: elev * FT, tdp: tdpDe(v, elev), vent: w.w, ventTxt: w.txt, ign: G[0].ign };
      S = sensDe(L, v.dist || []).map((s) => { const t = pl.va(...s.t), e = pl.va(...s.e); return { ...s, t, e, l: Math.hypot(e[0] - t[0], e[1] - t[1]), cap: Q.cap(e[0] - t[0], e[1] - t[1]) }; }); S.forEach((s, i) => { s.monte = (sol(...s.e) - sol(...s.t)) / s.l * 100; s.vac = Q.deVac(cir, s.nom, (v.circuit || {})[s.nom]); if (L[i >> 1].herbe) s.herbe = true; });
      const prevu = info0(), qfu = prevu && prevu.rw ? prevu.rw.best.qfu + (v.var || 0) : null; iS = S.length ? auVent(S, qfu == null ? D.vent : [qfu, 10]) : 0; const pente = S.reduce((m, s, i) => (s.monte > S[m].monte ? i : m), 0); if (S.length && S[pente].monte > PENTE) iS = pente;   // altiport : on se pose en montant
      if (rejeu && !lieu) iS = S.findIndex((s) => s.nom === rejeu.q);
      D.sun = soleilDe(a);
      $k('piste').innerHTML = S.map((s, i) => `<option value="${i}">Piste ${esc(s.nom)}${s.herbe ? ' (herbe)' : ''}</option>`).join('') || '<option>Piste inconnue</option>'; $k('piste').value = String(iS); $k('piste').disabled = !S.length;
      if (trip) { const der = trip.find((b) => b.f.arr === id); if (der) $k('d0').value = String(Math.round(((der.legs[der.legs.length - 1].tc + 180) % 360) / 45) % 8 * 45); }
      try { W3 = W3 || D3.pinceau(gl); sols = [Q.maille(G[0], 0), Q.maille(G[1], PRES)].map((m) => ({ p: tampon(gl, m.P), q: tampon(gl, m.Q), i: tampon(gl, m.I, gl.ELEMENT_ARRAY_BUFFER), n: m.I.length })); } catch (e) { console.error('tour de piste 3D', e); etat.textContent = 'La vue en 3D n\'a pas pu démarrer sur cet appareil.'; return; }
      const dec = (q) => (q.lda && q.lda < q.l ? q.l - q.lda : 0); objets.pistes = S.filter((_, i) => i % 2 === 0).map((s, i) => D3.piste(W3, { ...s, nom2: S[2 * i + 1].nom, d0: dec(s), d1: dec(S[2 * i + 1]) }, sol, (d) => tampon(gl, d)));
      objets.vac = (v.obst || []).map((o) => /^(\d+) ft au (\d+)° ([\d.]+) NM/.exec(String(o))).filter(Boolean).map((m) => { const c = (+m[2] + (v.var || 0)) * R, d = +m[3] * 1852, q = [Math.sin(c) * d, Math.cos(c) * d], s = sol(...q); return { p: q, s, h: +m[1] * FT, n: `${m[1]} ft` }; }).filter((o) => o.h > o.s); objets.poteaux = W3.forme(poteaux(objets.vac.map((o) => [...o.p, o.s, o.h])));
      etat.hidden = true; V.dataset.pret = '1'; parcours(); lumieres(moi, pl); plante(moi); if (panne) lisChamps();
    }
    // photo : du large au plus près ; chaque étage s'affiche dès qu'il est prêt
    async function lumieres(moi, pl) {
      const vieux = () => fini || moi !== tour || !avecPhoto; if (vieux()) return; let vue1 = false;
      for (const k of [3, 2, 1, 0]) {
        if (tex[k]) { vue1 = true; continue; } const c = await photo(pl, ...TX[k], vieux); if (vieux() || gl.isContextLost()) return; if (!c) continue; vue1 = true;
        const d = TX[k][0]; tex[k] = { t: W3.texture(c), c: [-d, -d, .5 / d, .5 / d] }; c.width = 0; V.dataset.photo = String(+(V.dataset.photo || 0) + 1); redessine();
      }
      if (!vue1) textes('Photo de l\'IGN non disponible ici : relief dessiné.');
    }
    // bâtiments à leur hauteur et arbres là où l'IGN place bois et haies ; leur place exacte et leur taille sont imaginées
    async function plante(moi) {
      const vieux = () => fini || moi !== tour || gl.isContextLost(), sol = D.sol, pl = D.pl, S0 = S.filter((_, i) => i % 2 === 0), tours = (f) => (f.geometry.type === 'MultiPolygon' ? f.geometry.coordinates : [f.geometry.coordinates]).map((c) => c[0].map(([lo, la]) => pl.va(la, lo)));
      const surPiste = (x, y) => S0.some((s) => { const u = [(s.e[0] - s.t[0]) / s.l, (s.e[1] - s.t[1]) / s.l], a = (x - s.t[0]) * u[0] + (y - s.t[1]) * u[1], b = (y - s.t[1]) * u[0] - (x - s.t[0]) * u[1]; return a > -90 && a < s.l + 90 && Math.abs(b) < s.w / 2 + 22; }); let bat = [];
      try { bat = (await Q.wfs(pl, 'BDTOPO_V3:batiment', 1700, 3000)).flatMap((f) => tours(f).map((tour) => ({ tour, h: +f.properties.hauteur || 0, u: f.properties.usage_1 }))); if (vieux()) return; objets.bat = W3.forme(D3.batiments(bat, sol)); redessine(); } catch (e) { console.warn('bâtiments', e.message); }
      try { const veg = (await Q.wfs(pl, 'BDTOPO_V3:zone_de_vegetation', 2600, 3000)).flatMap((f) => tours(f).map((tour) => ({ tour, n: f.properties.nature }))); if (vieux()) return; const B = bat.map((b) => ({ x: b.tour[0][0], y: b.tour[0][1] })); objets.arbres = W3.forme(D3.arbres(veg, sol, (x, y) => !surPiste(x, y) && !B.some((b) => Math.abs(b.x - x) < 9 && Math.abs(b.y - y) < 9), innerWidth < 700 ? 3500 : 6000)); redessine(); } catch (e) { console.warn('arbres', e.message); }
      V.dataset.decor = '1';
    }
    async function lisChamps() {
      if (C || champsEtat === 'lit' || !D) return; const moi = tour; champsEtat = 'lit'; redessine();
      try { const o = await Q.obstacles(D.pl, CHAMPS), L = await Q.champs(D.pl, CHAMPS, D.sol, o.lignes, new Date((lieu && rejeu.t) || Date.now()).getMonth() + 1); if (fini || moi !== tour) return; C = { L, o }; champsEtat = ''; const s = D.sol, l = [], m = []; o.lignes.forEach((q) => q.forEach((p, i) => { if (!i) return; const a = q[i - 1]; l.push(a[0], a[1], a[2] ?? s(a[0], a[1]) + 30, 1, p[0], p[1], p[2] ?? s(p[0], p[1]) + 30, 1); })); o.mats.forEach((q) => { const h = s(...q.p); if (!Number.isNaN(h)) m.push([...q.p, h, h + (q.h || 40)]); }); objets.ht = W3.voile(l); objets.mats = W3.forme(poteaux(m));
        const c = []; L.forEach((f) => f.tour.forEach((p, i) => { if (!i) return; const a = f.tour[i - 1]; c.push(a[0], a[1], s(...a) + 2, 1, p[0], p[1], s(...p) + 2, 1); })); objets.tours = W3.voile(c); }
      catch (e) { if (fini || moi !== tour) return; console.warn('champs', e.message); champsEtat = 'non'; }
      sec = null; textes(); redessine();
    }

    // ---------- parcours choisi : trajectoire, ruban et rideau
    // point d'où l'on voit la finale choisie : sur l'axe, pente de 5 %, jamais sous le relief
    const oeil = () => { const s = S[iS], d = reculDe(+curs.value), a = s.cap * R, p = [s.t[0] - Math.sin(a) * d, s.t[1] - Math.cos(a) * d], zs = D.sol(...s.t) || D.z0, h = zs + 15 + d * .05, g = D.sol(...p); return { o: [...p, Math.max(h, (Number.isNaN(g) ? 0 : g) + 30)], c: s.cap, d, h: zs, bas: g + 30 > h }; };
    const cle = () => `${id} ${S[iS].nom}`, cote = () => coteDe((A.store.get('circuits', {}) || {})[cle()], S[iS].vac.cote);
    function parcours() {
      if (reco) { z.querySelectorAll('[data-v="finale"]').forEach((b) => b.remove()); $('[data-v="libre"]').insertAdjacentHTML('afterend', S.map((s, i) => `<button type="button" data-v="finale" data-i="${i}" aria-pressed="false">Finale ${esc(s.nom)}</button>`).join('')); voir('libre'); textes(); return; }
      if (rejeu) { (lieu ? suitLieu : suitTraces)(); return; }
      T = null; X = 0; curs.value = 0; sec = null; objets.ruban = objets.mur = objets.zones = objets.departs = null; const lu = !!S.length && cote().c === (S[iS].vac.pc === 'G' ? 1 : S[iS].vac.pc ? -1 : 9), plein = lu && !!S[iS].vac.p, og = $k('genre').querySelector('[value="vac"]'); og.hidden = og.disabled = !(plein && S[iS].vac.va > 0); if (og.hidden && $k('genre').value === 'vac') $k('genre').value = 'tdp'; if (!og.hidden && S[iS].monte > PENTE && $k('genre').value === 'tdp') $k('genre').value = 'vac'; const g = $k('genre').value; $k('d0').hidden = g === 'tdp' || g === 'vac'; const bc = $('[data-s="cote"]'); bc.disabled = !S.length; $('[data-s="lire"]').disabled = curs.disabled = !S.length; if (!S.length) { bc.textContent = 'Côté'; textes(); redessine(); return; }
      const s = S[iS], c = cote(); bc.textContent = c.c ? `Main ${c.c > 0 ? 'gauche' : 'droite'}` : 'Choisir le côté'; $('[data-s="lire"]').disabled = curs.disabled = !c.c; if (!c.c) { demande(); textes(); redessine(); return; } carte.hidden = true;
      D.tdp = hauteurDe(D.v, D.elev, s.vac, lu); D.h = Math.max(300 * FT, (D.tdp.alt - D.elev) * FT);
      const zs = D.sol(...s.t), sous = (T) => { let bas = Infinity; T.P.forEach((p) => { p.g = D.sol(p.x, p.y); const k = 1 - Math.min(1, p.z / D.h); p.a = Math.max(D.z0 + p.z + (Number.isNaN(zs) ? 0 : (zs - D.z0) * k), (Number.isNaN(p.g) ? 0 : p.g) + SOL); p.m = p.z + D.z0 + (Number.isNaN(zs) ? 0 : (zs - D.z0) * k) - p.g; if (p.sol) p.a = (Number.isNaN(p.g) ? D.z0 : p.g) + SOL; if (p.z > .95 * D.h) bas = Math.min(bas, D.z0 + p.z - p.g); }); T.bas = bas; T.pentes = Q.pentes(T.P, D.h, (p) => p.m); return Math.min(bas, 500 * FT - (T.pentes ? T.pentes.manque : 0)); };
      D.Z = s.vac.Z.map((q) => q.map(([la, lo]) => D.pl.va(la, lo))); T = Q.choisit(g, { ...s, h: D.h, cote: c.c, d0: +$k('d0').value, vac: plein ? { p: s.vac.p.map(([la, lo]) => D.pl.va(la, lo)), va: s.vac.va } : null }, D.Z, sous); sous(T); T.plein = plein;
      const tour = T.P.filter((p) => g === 'tdp' || g === 'vac' || /arrière|base|Finale/.test(p.n)), xs = tour.map((p) => p.x), ys = tour.map((p) => p.y); T.mi = [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2]; T.taille = Math.hypot(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
      objets.ruban = W3.tracer(T.P); objets.mur = W3.voile(T.P.filter((_, i) => i % 3 === 0).flatMap((p) => [p.x, p.y, p.a, .55, p.x, p.y, Number.isNaN(p.g) ? p.a : p.g, .06]));
      // zones à éviter : rideau du sol à la hauteur du tour de piste ; départs de la carte : trace posée au sol
      objets.zones = D.Z.map((q) => { const o = []; [...q, q[0]].forEach((p, i, L) => { const n = L[i + 1]; for (let k = 0; k < (n ? 6 : 1); k++) { const x = n ? p[0] + (n[0] - p[0]) * k / 6 : p[0], y = n ? p[1] + (n[1] - p[1]) * k / 6 : p[1], h = D.sol(x, y); if (Number.isNaN(h)) continue; o.push(x, y, h + 1, .9, x, y, h + 110, .12); } }); return { f: W3.voile(o), c: [q.reduce((a, p) => a + p[0], 0) / q.length, q.reduce((a, p) => a + p[1], 0) / q.length] }; });
      objets.departs = s.vac.dep.map((q) => { let d = 0; const P = q.map(([la, lo]) => D.pl.va(la, lo)), F = P.flatMap((p, i) => { const n = P[i + 1]; if (!n) return [p]; const k = Math.ceil(Math.hypot(n[0] - p[0], n[1] - p[1]) / 60); return Array.from({ length: k }, (_, j) => [p[0] + (n[0] - p[0]) * j / k, p[1] + (n[1] - p[1]) * j / k]); }); return { f: W3.tracer(F.map((p, i) => { const a = F[Math.max(0, i - 1)], b = F[Math.min(F.length - 1, i + 1)]; if (i) d += Math.hypot(p[0] - F[i - 1][0], p[1] - F[i - 1][1]); return { x: p[0], y: p[1], a: (D.sol(...p) || 0) + 6, cap: Q.cap(b[0] - a[0], b[1] - a[1]), d }; })), c: F[F.length >> 1] }; });
      V.dataset.cote = c.c > 0 ? 'G' : 'D'; textes(); redessine();
    }
    function suitLieu() {
      const y = rejoue(rejeu.T[0].P, [0, 0], 0, 0, D.sol); if (!y) { etat.hidden = false; etat.classList.add('s-non'); etat.textContent = 'Trace trop courte à cet endroit.'; return; } T = y; T.P.forEach((p) => { p.n = 'Panne ici'; p.sol = false; p.a = Math.max(p.h * FT, (Number.isNaN(p.g) ? 0 : p.g) + SOL); });
      X = Math.max(0, -T.t0 * 38); curs.value = X / T.long * 1000; const h = T.P.find((p) => p.d >= X) || T.P[0]; T.mi = [0, 0]; T.taille = Math.min(CHAMPS, Math.max(1500, (h.a - (h.g || 0)) * fin)) * 1.5; D.tdp = { alt: D.elev + 1000 };
      objets.ruban = W3.tracer(T.P); objets.mur = W3.voile(T.P.filter((_, i) => i % 6 === 0).flatMap((p) => [p.x, p.y, p.a, .4, p.x, p.y, Number.isNaN(p.g) ? p.a : p.g, .04])); V.dataset.lieu = '1'; textes(); redessine();
    }
    function suitTraces() {
      const s = S[iS]; if (!s) { etat.hidden = false; etat.classList.add('s-non'); etat.textContent = 'Piste non trouvée : rouvre cet écran avec du réseau.'; $('[data-s="lire"]').disabled = curs.disabled = true; return; }
      const dec = s.lda && s.lda < s.l ? s.l - s.lda : 0, u = [(s.e[0] - s.t[0]) / s.l, (s.e[1] - s.t[1]) / s.l], seuil = [s.t[0] + u[0] * dec, s.t[1] + u[1] * dec], zs = D.sol(...seuil) || D.z0, F = rejeu.T.map((y) => ({ ...rejoue(rejeu.course ? y.P : y.P.filter((p) => p[0] > -100), seuil, s.cap, zs, D.sol), nom: y.n, c: y.c || 0 })).filter((y) => y.P);
      T = F[0]; D.z0 = zs; const xs = T.P.map((p) => p.x), ys = T.P.map((p) => p.y); T.mi = [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2]; T.taille = Math.hypot(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
      // le fantôme passe le seuil en même temps : au début du tour pour une course, sinon au toucher
      objets.autres = F.slice(1).map((y) => ({ f: W3.tracer(y.P), K: y, x0: (T.t0 - y.t0 + (rejeu.course ? T.c - y.c : 0)) * 38 })); objets.ruban = W3.tracer(T.P); objets.mur = W3.voile(T.P.filter((_, i) => i % 4 === 0).flatMap((p) => [p.x, p.y, p.a, .4, p.x, p.y, Number.isNaN(p.g) ? p.a : p.g, .04]));
      X = 0; curs.value = 0; V.dataset.traces = F.length; textes(); redessine();
    }
    function demande() {
      const s = S[iS], c = cote(), pdf = A.vacOf(id) ? `data/vac/${esc(id)}.pdf` : ''; lecture(false);
      carte.innerHTML = `<h3>Piste ${esc(s.nom)} : de quel côté est le tour de piste ?</h3><p>${c.c ? `Affiché : main ${c.c > 0 ? 'gauche' : 'droite'}, ${esc(c.src)}. Ne change que si la carte dit autre chose.` : esc(c.src)} ${pdf ? 'Sur la carte « Atterrissage à vue », suis la flèche noire qui arrive vers la piste.' : 'Regarde la documentation officielle du terrain.'}</p>${pdf ? `<iframe src="${pdf}" title="Carte VAC de ${esc(id)}"></iframe>` : ''}<div class="p-actes"><button type="button" class="p-bt p-fort" data-c="1">À gauche</button><button type="button" class="p-bt p-fort" data-c="-1">À droite</button>${pdf ? `<a class="p-bt u-a" href="${pdf}" target="_blank" rel="noopener">Ouvrir la VAC en grand</a>` : ''}</div><small>Ta réponse est gardée sur cet appareil pour cette piste. Le bouton « Main gauche » ou « Main droite » permet d'en changer.</small>`; carte.hidden = false;
    }
    function textes(plus = '') {
      if (!D) return; const s = S[iS], g = $k('genre').value, c = s && cote(), ph = [plus];
      if (reco) { ph.push(S.length ? 'Appuie sur une finale pour voir la piste depuis l\'axe, puis avance le curseur vers le seuil. Pente de 5 %, type : la VAC peut en demander une autre.' : '<b>Pistes non trouvées pour ce terrain : seul le relief est montré.</b>', `Relief à l'échelle. Obstacles incomplets : la VAC fait foi. Arbres, ciel et lumière sont une illustration, pas la météo.${D.ign ? '' : ' Relief moins précis : celui de l\'IGN n\'est pas disponible ici.'}`); mot.innerHTML = ph.filter(Boolean).join(' '); return; }
      if (rejeu && !lieu) { mot.innerHTML = `${rejeu.course ? 'En rose, toi ; en orange, ton fantôme. Les deux passent le seuil au même instant au début du tour.' : `En rose, ${esc(rejeu.T[0].n)}${rejeu.T.length > 1 ? ' ; en gris, tes autres approches' : ''}.`} Trajet relié entre les positions GPS, hauteur à 50 ft près au mieux. Arbres, ciel et lumière sont une illustration.`; return; }
      if (!s && !lieu) ph.push('Pistes non trouvées pour ce terrain : seul le relief est montré.');
      else if (panne) ph.push(champsEtat === 'non' ? '<b>Champs non chargés : ce n\'est pas une absence de champ.</b>' : `${lieu ? `${besoinA(D.elev) == null ? 'Orange : champ à portée, longueur à vérifier' : 'Vert : champ à portée'} ; jaune : limite du plané. ` : ''}${esc(avion.label || 'Avion non choisi')}, moteur coupé : finesse ${String(fin).replace('.', ',')}${avion.glide || (lieu && rejeu.fin) ? '' : ' par défaut, à vérifier au manuel'}, 4 s pour réagir, ${D.vent ? 'vent compté' : '<b>sans vent : il est inconnu ou variable</b>'}. Champs d'au moins ${Q.COURT} m ; ${besoinA(D.elev) ? `orange : moins des ${Math.round(besoinA(D.elev) / 10) * 10} m qu'il faut à cet avion sur herbe` : '<b>distance d\'atterrissage de cet avion inconnue</b>'}. Hors lignes à haute tension, d'après les cultures d'une année passée : clôtures, fossés et sol restent à voir. Les lignes sur le chemin ne sont pas comptées. De nuit, rien de tout cela ne se voit.`);
      else {
        const sm = s.monte; if (Math.abs(sm) > PENTE) ph.push(sm > 0 ? `<b>Piste en pente : ${Math.round(sm)} %, on s'y pose en montant et on décolle dans l'autre sens.</b>` : `<b>Ce sens descend de ${Math.round(-sm)} % : c'est sans doute celui du décollage, pas de l'atterrissage. Vérifie sur la VAC.</b>`);
        if (T && T.zone > 60) ph.push(`<b>Ce tracé passe ${Math.round(T.zone / 50) * 50} m au-dessus d'une zone à éviter de la carte (rideau rouge)${T.plein ? ` : la carte est lue ${pres(s.vac)}, vérifie-la` : ' : adapte ta trajectoire'}.</b>`);
        if (T && T.bas < 500 * FT) ph.push(`<b>Relief à ${Math.max(0, ft(T.bas))} ft sous ce circuit${T.plein ? '' : ' type : suis le tracé de la VAC'}.</b>`);
        if (T && T.pentes) ph.push(`<b>${esc(T.pentes.n)} : ${T.pentes.m < 0 ? `le relief dépasse cette trajectoire type de ${ft(-T.pentes.m)} ft` : `relief à ${ft(T.pentes.m)} ft sous cette trajectoire type`}. Ta ${/^Montée|traversier/.test(T.pentes.n) ? 'montée' : 'descente'} doit être différente : lis la VAC et ses consignes.</b>`);
        if (g === 'verticale' && /vertical[^.]{0,80}(interdi|prohibit)|(interdi|prohibit)[^.]{0,80}vertical/i.test(D.v.consignes || '')) ph.push('<b>La VAC parle d\'une interdiction à la verticale : lis ses consignes.</b>');
        const du = s.vac.du ? ` du ${dateVac(s.vac.du)}` : '', cc = c && c.c ? `main ${c.c > 0 ? 'gauche' : 'droite'} (${c.src})` : '', h = `Tour de piste ${Math.round(D.tdp.alt / 10) * 10} ft (${D.tdp.txt})`;
        ph.push(T && T.plein ? `<b>Tracé lu sur la carte VAC, page ${s.vac.page}${du}</b>, ${pres(s.vac)}, finale ramenée sur l'axe de la piste. ${h}, ${cc}.${g === 'vac' ? '' : g === 'tdp' ? ' Montée et vent traversier : types.' : ' Arrivée jusqu\'à la vent arrière : type.'} Descente à ${Math.round(T.pente * 100)} %, type.` : `Trajectoire type : ${s.vac.page ? `la carte VAC${du} donne ${s.vac.cote === 'DG' ? 'les deux côtés' : 'le côté'}${s.vac.h ? ' et la hauteur' : ''}, pas le tour complet${c.c && s.vac.p ? ' de ce côté' : ''}` : 'tracé non lu sur la VAC'}. ${h}${cc ? `, ${cc}` : ''}. ${T ? `Vent arrière à ${nm(T.ecart || 1500)} NM${T.ecart && T.ecart !== 1500 ? ' pour éviter les zones et le relief' : ''}, finale à 5 %.` : ''}`);
        if (s.vac.Z.length) ph.push(`Rideaux rouges : zones que la carte demande d'éviter.${s.vac.zc ? ' Certaines sont coupées par le bord de la carte : elles continuent au-delà.' : ''}`); else if (!s.vac.zn && !s.vac.zi) ph.push('Aucune zone à éviter trouvée sur la carte : vérifie-le sur la VAC.'); if (s.vac.zi) ph.push('<b>Zones à éviter incomplètes : un contour de la carte n\'a pas pu être lu, regarde la VAC.</b>'); if (s.vac.zn) ph.push('<b>Zones à éviter non lues pour ce terrain : regarde la VAC.</b>'); if (s.vac.dep.length) ph.push('Trace violette au sol : départs dessinés sur la carte.');
        ph.push(`La VAC et le contrôle l'emportent. Arbres, ciel et lumière sont une illustration, pas la météo.${D.ign ? '' : ' Relief moins précis : celui de l\'IGN n\'est pas disponible ici.'}`);
      }
      mot.innerHTML = ph.filter(Boolean).join(' ');
    }

    // ---------- image
    const en = (d, K = T) => { const L = K.P, i = (() => { let a = 0, b = L.length - 1; while (b - a > 1) { const m = (a + b) >> 1; if (L[m].d <= d) a = m; else b = m; } return a; })(), p = L[i], q = L[Math.min(L.length - 1, i + 1)], f = Math.max(0, Math.min(1, (d - p.d) / (q.d - p.d || 1))), av = L[Math.min(L.length - 1, i + 9)], ar = L[Math.max(0, i - 9)], pt = (av.a - ar.a) / ((av.d - ar.d) || 1); return { ...p, x: p.x + (q.x - p.x) * f, y: p.y + (q.y - p.y) * f, a: p.a + (q.a - p.a) * f, cap: p.cap + Q.ecart(q.cap, p.cap) * f, roulis: p.sol ? 0 : Math.max(-28, Math.min(28, Q.ecart(av.cap, ar.cap) / ((av.d - ar.d) || 1) * 150)), pt: p.sol ? 0 : pt, ass: p.sol ? 0 : Math.atan(pt) / R + 1.5 }; };
    function camera(q, asp) {
      const auSol = (o, m = 3) => { const h = D.sol(o[0], o[1]); return (Number.isNaN(h) ? 0 : h) + m; }, large = asp < 1 ? 1.2 : 1;
      if (vue === 'finale') { const e = oeil(), c = (e.c + az) * R, p = Math.atan2(e.h - e.o[2], e.d) + inc * R; return { o: e.o, c: [e.o[0] + Math.sin(c), e.o[1] + Math.cos(c), e.o[2] + Math.tan(p)], roulis: 0, fov: 30 * large, pres: 2, loin: 45000 }; }
      if (vue === 'libre' || !q) { const c = T ? T.mi : [0, 0], m = [...c, D.sol(...c) || 0], a = ((S[iS] || { cap: 0 }).cap + 150 + az) * R, i = Math.min(88, Math.max(5, 30 + inc)) * R, l = (T ? T.taille * 1.05 : 6000) * (asp < 1 ? 1.5 : 1) * zoom, o = [m[0] - Math.sin(a) * l * Math.cos(i), m[1] - Math.cos(a) * l * Math.cos(i), m[2] + l * Math.sin(i)]; o[2] = Math.max(o[2], auSol(o)); return { o, c: lieu && asp < 1 ? [m[0] + Math.sin(a) * l * .3, m[1] + Math.cos(a) * l * .3, m[2]] : m, roulis: 0, fov: 46 * large, pres: Math.max(2, l / 400), loin: 60000 }; }
      if (vue === 'poste') { const vise = regard ? Q.cap(-q.x, -q.y) : q.cap, c = (vise + az) * R, l = Math.max(300, Math.hypot(q.x, q.y)), o = [q.x, q.y, Math.max(q.a + .4, auSol([q.x, q.y], 1.6))], p = regard ? Math.atan2(D.sol(0, 0) - q.a, l) + inc * R : (inc + Math.max(-7, Math.min(4, q.ass)) - 9) * R; return { o, c: [o[0] + Math.sin(c), o[1] + Math.cos(c), o[2] + Math.tan(p)], roulis: calme || regard ? 0 : q.roulis, fov: 62 * large, pres: .8, loin: 45000 }; }
      const r = calme ? q : en(Math.max(0, X - 70)), c = (r.cap + az) * R, d = [Math.sin(c), Math.cos(c)], l = 24 * zoom, i = Math.min(80, Math.max(-6, 13 + inc)) * R, o = [q.x - d[0] * l * Math.cos(i), q.y - d[1] * l * Math.cos(i), q.a + l * Math.sin(i)]; o[2] = Math.max(o[2], auSol(o, 1.2)); return { o, c: [q.x + d[0] * 14, q.y + d[1] * 14, q.a + 1.2], roulis: calme ? 0 : q.roulis * .25, fov: 52 * large, pres: 1.2, loin: 45000 };   // la caméra tourne un peu après l'avion
    }
    const rampe = (a, b, l, dz) => { const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, u = [(b[0] - a[0]) / L, (b[1] - a[1]) / L], r = []; for (let i = 0; i <= 12; i++) { const p = [a[0] + (b[0] - a[0]) * i / 12, a[1] + (b[1] - a[1]) * i / 12], h = D.sol(...p) + dz; r.push(p[0] - u[1] * l, p[1] + u[0] * l, h, 1, p[0] + u[1] * l, p[1] - u[0] * l, h, 1); } return r; };
    function dessine() {
      raf = 0; if (fini || !W3 || !D || gl.isContextLost()) return; const r = V.getBoundingClientRect(), dp = Math.min(2, devicePixelRatio || 1), W = Math.round(r.width * dp), H = Math.round(r.height * dp); if (!W || !H) return; if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
      const q = T ? en(X) : null, asp = W / H, C0 = camera(q, asp), libre = vue === 'libre' || (!q && vue !== 'finale'); M = W3.debut({ ...C0, W, H, sun: D.sun, vis: libre ? 42000 : 26000 });
      W3.sol(sols.map((m) => ({ ...m, tex: avecPhoto ? tex : [] })), { vol: D.tdp.alt * FT, bande: 500 * FT, teinte: libre ? 1 : .6, pres: T ? [...T.mi, T.taille * .95 + 600] : [0, 0, 4000], base: D.z0 }); objets.pistes.forEach((p) => W3.peint(p));
      W3.objet(objets.bat); if (C0.o[2] < D.z0 + 6000) W3.objet(objets.arbres); W3.objet(objets.poteaux);
      if (C) { W3.teinte(objets.ht, gl.LINES, [.95, .25, .1, .95]); W3.objet(objets.mats); }
      if (q && vue !== 'poste') { const dist = Math.hypot(C0.o[0] - q.x, C0.o[1] - q.y, C0.o[2] - q.a), k = libre ? Math.max(1, dist * .0052) : Math.max(1, dist / 60); W3.vole(W3.pose(q.x, q.y, q.a + plus * FT + (q.sol ? 1.22 * (k - 1) : 0), q.cap, q.roulis, q.ass, k), { tourne: true, solz: q.g }); if (!q.sol && !Number.isNaN(q.g)) W3.mouvant([q.x, q.y, q.a, .8, q.x, q.y, q.g, .8], gl.LINES, [1, 1, 1, .8]); }
      (objets.autres || []).forEach((x, i) => { const g = rejeu.course && en(Math.max(0, X + x.x0), x.K); if (vue !== 'poste' || g) W3.ruban(x.f, { larg: libre ? Math.max(5, T.taille * .003) : 2.4, col: g ? [1, .55, .08] : [.82, .86, .92], pas: 420, fort: g ? .9 : .6 }); if (!g) return; x.g = g; const k = Math.max(1, Math.hypot(C0.o[0] - g.x, C0.o[1] - g.y, C0.o[2] - g.a) * (libre ? .0052 : 1 / 60)); W3.vole(W3.pose(g.x, g.y, g.a + (g.sol ? 1.22 * (k - 1) : 0), g.cap, g.roulis, g.ass, k), { tourne: true, solz: g.g }); });
      (objets.zones || []).forEach((x) => W3.teinte(x.f, gl.TRIANGLE_STRIP, [.90, .12, .10, .62], 26)); (objets.departs || []).forEach((x) => W3.ruban(x.f, { larg: libre ? 16 : 5, col: [.52, .25, .80], pas: 160 }));
      if (panne) dessinePanne(q);
      if (q) { const i = T.P.findIndex((p) => p.d > X + 160); if (libre) { W3.teinte(objets.mur, gl.TRIANGLE_STRIP, [.93, .16, .62, .42]); W3.ruban(objets.ruban, { larg: Math.max(6, T.taille * .0042), X, pas: 420 }); } else if (!regard && i > 0) W3.ruban(objets.ruban, { larg: 3.2, de: i * 2, fort: .72, pas: 70 }); }
      if (vue === 'poste' && q && !regard) { tableau = tableau || D3.poste(tab); tableau({ alt: q.a / FT, cap: q.cap - (D.v.var || 0), roulis: q.roulis, ass: q.ass, vz: q.pt * 38 / FT * 60 }); } tab.hidden = vue !== 'poste' || !q || regard;
      etiquettes(q, r); ecrit(q); V.dataset.x = X.toFixed(0);
    }

    // ---------- panne moteur : ce qui est à portée d'ici
    function calcule(q) {
      if (!C || !q || q.sol || Number.isNaN(q.g)) return null; const w = D.vent, h = q.a - q.g + plus * FT, O = { x: q.x, y: q.y, z: q.a + plus * FT, cap: q.cap, v: vf * KT, fin, vent: w ? [-Math.sin(w[0] * R) * w[1] * KT, -Math.cos(w[0] * R) * w[1] * KT] : [0, 0] };
      const pistes = S.map((s) => { const d = s.lda && s.lda < s.l ? (s.l - s.lda) / s.l : 0, a = [s.t[0] + (s.e[0] - s.t[0]) * d, s.t[1] + (s.e[1] - s.t[1]) * d]; return { nom: s.nom, a, b: s.e, cap: s.cap }; }).concat(lieu ? rejeu.pistes : []);
      const r = Q.secours(O, C.L, D.sol, { hauteur: lieu && rejeu.bas && !plus ? Math.min(h, 499 * FT) : h, pistes, piste: !!lieu || $k('genre').value !== 'tdp' || q.k >= 2, besoin: besoinA(D.elev) }); return { ...r, h, o: O, limite: Q.portee(O, D.sol, r.max) };
    }
    function dessinePanne(q) {
      const t = performance.now(); if (C && (!sec || sec.x !== X) && (!lit || t - secT > 120)) { const s = calcule(q); sec = { x: X, r: s }; secT = t; }
      W3.teinte(objets.tours, gl.LINES, [1, 1, 1, .45]); const s = sec && sec.r; if (!s) return; const volant = W3.mouvant;
      s.champs.slice(0, 40).forEach((x, i) => volant(rampe(x.a, x.b, 20, 2.5), gl.TRIANGLE_STRIP, x.court || besoinA(D.elev) == null ? [1, .6, .1, i < 3 ? .85 : .38] : i < 3 ? [.1, .85, .35, .85] : [.1, .75, .35, .38])); s.pistes.slice(0, 1).forEach((x) => volant(rampe(x.a, x.b, 14, 3), gl.TRIANGLE_STRIP, [.2, .55, 1, .85]));
      const L = s.limite.map((p) => [...p, D.sol(...p) + 6, 1]).filter((p) => !Number.isNaN(p[2])); if (L.length > 2) volant([...(s.max < 90 ? [[q.x, q.y, q.g + 6, 1]] : []), ...L].flat(), gl.LINE_LOOP, [1, .85, .2, 1]);
    }
    function ecrit(q) {
      if (vue === 'finale') { const e = oeil(); info.innerHTML = `<b>${esc(id)}, finale ${esc(S[iS].nom)}</b><span>À ${nm(e.d)} NM du seuil, ${ft(e.o[2] - e.h)} ft au-dessus</span>${e.bas ? '<span><b>Relief au-dessus d\'une pente de 5 % ici</b></span>' : ''}`; return; }
      if (!q) { info.innerHTML = `<b>${esc(id)}</b><span>${esc(D.a.name || '')}</span><span>Altitude ${Math.round(D.elev)} ft</span>`; return; }
      if (rejeu && !lieu) { const o = (objets.autres || [])[0], g = rejeu.course && o && o.g, dh = g ? Math.round((g.a - q.a) / FT / 10) * 10 : 0; info.innerHTML = `<b>${esc(q.n)}</b><span>${q.sol ? 'Au sol' : `${Math.max(0, Math.round(q.h / 10) * 10)} ft au-dessus du seuil`}, ${Math.round(q.v)} kt sol</span>${q.n === 'Finale' ? `<span>À ${nm(-q.s)} NM du seuil, ${Math.round(Math.abs(q.w))} m ${q.w > 0 ? 'à droite' : 'à gauche'} de l'axe</span>` : ''}${g ? `<span>Fantôme à ${Math.round(Math.hypot(g.x - q.x, g.y - q.y) / 10) * 10} m${dh ? `, ${Math.abs(dh)} ft plus ${dh > 0 ? 'haut' : 'bas'}` : ''}</span>` : ''}`; return; }
      const s = S[iS], f = D.vent && s ? face(s.cap, D.vent) : 0, h = Math.max(0, ft(q.a - D.z0)), tete = lieu ? `<b>${esc(lieu.nom)}</b><span>${ft(q.a - q.g + plus * FT, 50)} ft au-dessus du sol${plus ? ', avec 500 ft de plus' : ''}</span>` : `<b>${esc(q.n)}</b><span>${q.sol ? 'Au sol' : `${h} ft au-dessus du terrain, ${ft(q.a)} ft`}</span>${q.non ? '<span><b>Zone à éviter sur la carte</b></span>' : ''}`;
      if (!panne) { info.innerHTML = `${tete}<span>${esc(D.ventTxt)}${D.vent ? ` : ${Math.abs(Math.round(f))} kt ${f >= -.5 ? 'de face' : '<b>arrière</b>'}, ${Math.abs(Math.round(D.vent[1] * Math.sin((D.vent[0] - s.cap) * R)))} kt de travers` : ''}</span>`; return; }
      const r = sec && sec.r, l = []; if (q.sol) l.push('<span>Panne au sol : réduis, freine, reste sur la piste.</span>'); else if (champsEtat === 'lit') l.push('<span>Lecture des champs…</span>'); else if (champsEtat === 'non') l.push('<span><b>Champs non chargés</b></span>');
      else if (r) {
        if (r.max < 90) l.push(`<span><b>${lieu && rejeu.bas ? 'Juste après le décollage' : 'Moins de 500 ft du sol'} : droit devant, 45° au plus.</b></span>`); if (r.pistes[0]) l.push(`<span><b>Piste ${esc(r.pistes[0].nom)} à portée</b>, ${Math.round(r.pistes[0].L / 50) * 50} m devant toi, ${ft(r.pistes[0].m, 50)} ft de marge${D.vent ? r.pistes[0].face <= -3 ? `, <b>${Math.round(-r.pistes[0].face)} kt de vent arrière${r.pistes[0].face < -10 ? ' : trop fort, cherche mieux' : ''}</b>` : '' : ', <b>vent inconnu</b>'}</span>`);
        r.champs.slice(0, 3).forEach((x, i) => l.push(`<span><b>${i + 1}</b> ${heure(Q.cap(x.a[0] - q.x, x.a[1] - q.y) - q.cap)}, ${nm(Math.hypot(x.a[0] - q.x, x.a[1] - q.y))} NM : ${esc(x.f.txt)}, ${Math.round(x.L / 10) * 10} m${x.court ? ' <b>(court)</b>' : ''}${D.vent && Math.abs(x.face) >= 3 ? `, ${Math.round(Math.abs(x.face))} kt ${x.face > 0 ? 'de face' : 'arrière'}` : ''}${Math.abs(x.monte) >= 2 ? `, ${x.monte > 0 ? 'monte' : 'descend'} de ${Math.round(Math.abs(x.monte))} %` : ''}</span>`));
        if (!r.champs.length && !r.pistes.length) l.push(`<span><b>${D.ign && C.L.length ? 'Aucun champ déclaré à portée' : 'Parcelles inconnues ici'}</b> : devant toi, face au vent, l'endroit le plus dégagé.</span>`); else if (r.champs.length > 3) l.push(`<span>${r.champs.length} champs à portée</span>`);
      }
      info.innerHTML = tete + l.join('');
    }
    function etiquettes(q, r) {
      const L = [], s = panne && sec && sec.r; if (s) s.champs.slice(0, 3).forEach((x, i) => { const m = [(x.a[0] + x.b[0]) / 2, (x.a[1] + x.b[1]) / 2]; L.push([[...m, D.sol(...m) + 8], String(i + 1), x.court || besoinA(D.elev) == null ? 't3-c t3-flou' : 't3-c']); });
      S.map((x, i) => [x, i]).sort((x, y) => (y[1] === iS) - (x[1] === iS)).forEach(([x, i]) => vue !== 'finale' && L.push([[...x.t, D.sol(...x.t) + 6], x.nom, i === iS ? 's-ad' : ''])); if (T && vue === 'libre' && !panne) { const vus = new Set(); T.P.forEach((p, i) => { if (!vus.has(p.n) && !p.sol) { vus.add(p.n); const f = T.P.findIndex((y, j) => j > i && y.n !== p.n), m = T.P[Math.floor((i + (f < 0 ? T.P.length : f)) / 2)]; L.push([[m.x, m.y, m.a], p.n, 't3-p']); } }); }
      if (rejeu && rejeu.course && q) { const g = ((objets.autres || [])[0] || {}).g; if (g) L.unshift([[g.x, g.y, g.a + 8], 'Fantôme', 't3-f']); if (vue !== 'poste') L.unshift([[q.x, q.y, q.a + 8], 'Toi', 's-ad']); }   // trop proches : ton nom reste
      if (reco && vue === 'libre') L.push([[0, 3500, D.sol(0, 3500) + 6], 'Nord', '']); (objets.zones || []).forEach((o) => L.push([[...o.c, D.sol(...o.c) + 115], 'À éviter', 't3-o'])); if (vue === 'libre' && !panne) (objets.departs || []).slice(0, 2).forEach((o) => L.push([[...o.c, D.sol(...o.c) + 10], 'Départ', 't3-d'])); objets.vac.forEach((o) => L.push([[...o.p, o.h], o.n, 't3-o'])); const vus = []; let h = '';
      L.forEach(([p, t, c]) => { const e = projette(M, p); if (!e || Math.abs(e[0]) > .97 || Math.abs(e[1]) > .95 || (vue !== 'libre' && e[2] > 9000)) return; const px = (e[0] + 1) / 2 * r.width, py = (1 - e[1]) / 2 * r.height, l = 8 + t.length * 3.8; if (vus.some((v) => Math.abs(v[0] - px) < v[2] + l && Math.abs(v[1] - py) < 28)) return; vus.push([px, py, l]); h += `<span class="${c}" style="transform:translate(${px.toFixed(1)}px,${py.toFixed(1)}px) translate(-50%,-130%)">${esc(t)}</span>`; }); noms.innerHTML = h;
    }
    const redessine = () => { if (!raf && !fini) raf = requestAnimationFrame(boucle); };
    function boucle(t) { raf = 0; if (lit && T) { const d = dernier ? Math.min(.1, (t - dernier) / 1000) : 0; dernier = t; X = Math.min(T.long, X + d * vit * 38); curs.value = X / T.long * 1000; if (X >= T.long) lecture(false); } dessine(); if (lit) redessine(); }   // image fixe quand rien ne bouge
    function lecture(on) { lit = on && !!T; dernier = 0; if (lit && X >= T.long) X = 0; $('[data-s="lire"]').textContent = lit ? 'Pause' : 'Lire'; redessine(); }
    const presse = (c, on) => c.setAttribute('aria-pressed', String(on)), voir = (v) => { vue = v; az = inc = 0; zoom = 1; z.querySelectorAll('[data-v]').forEach((y) => presse(y, y.dataset.v === v && (!y.dataset.i || +y.dataset.i === iS))); if (reco) curs.hidden = v !== 'finale'; $('[data-s="regard"]').hidden = v !== 'poste'; redessine(); };

    z.addEventListener('click', (e) => { const c = e.target.closest('button'); if (!c) return; const s = c.dataset.s;
      if (c.dataset.c) { A.store.set('circuits', { ...A.store.get('circuits', {}), [cle()]: +c.dataset.c }); parcours(); V.focus({ preventScroll: true }); } else if (c.dataset.v) { if (c.dataset.i) { iS = +c.dataset.i; curs.value = curseurDe(DFIN); } voir(c.dataset.v); }
      else if (s === 'lire') { if (!lit && !rejeu && vue === 'libre' && X === 0) voir('poste'); lecture(!lit); } else if (s === 'vitesse') { vit = { 5: 10, 10: 20, 20: 2, 2: 5 }[vit]; c.textContent = `× ${vit}`; c.setAttribute('aria-label', `Vitesse : ${vit} fois le temps réel. Changer`); }
      else if (s === 'cote' && D && S.length) { if (carte.hidden) demande(); else if (cote().c) carte.hidden = true; } else if (s === 'regard') { regard = !regard; az = inc = 0; presse(c, regard); redessine(); }
      else if (s === 'photo') { avecPhoto = !avecPhoto; A.store.set('tdpPhoto', avecPhoto); presse(c, avecPhoto); if (avecPhoto && D) lumieres(tour, D.pl); redessine(); }
      else if (s === 'haut') { plus = plus ? 0 : 500; sec = null; presse(c, !!plus); redessine(); }
      else if (s === 'panne') { panne = !panne; sec = null; presse(c, panne); if (panne) lisChamps(); textes(); redessine(); } });
    z.addEventListener('change', (e) => { const k = e.target.dataset.k; if (!k) return; if (k === 'id') { id = e.target.value; charge(); } else { if (k === 'piste') iS = +e.target.value; lecture(false); if (D) parcours(); } });
    curs.addEventListener('input', () => { if (T) { X = curs.value / 1000 * T.long; redessine(); } else if (reco) redessine(); });
    const doigts = new Map(); let pince = 0; const incline = (d) => { inc = Math.max(-40, Math.min(60, inc + d)); }, loupe = (k) => { zoom = Math.min(vue === 'suite' ? 14 : 3, Math.max(vue === 'suite' ? .4 : .05, zoom * k)); };
    V.addEventListener('pointerdown', (e) => { if (e.target.closest('.t3-q, button')) return; doigts.set(e.pointerId, [e.clientX, e.clientY]); V.setPointerCapture(e.pointerId); pince = 0; });
    V.addEventListener('pointermove', (e) => { const p = doigts.get(e.pointerId); if (!p) return; const n = [e.clientX, e.clientY]; doigts.set(e.pointerId, n);
      if (doigts.size === 2) { const [u, w] = [...doigts.values()], d = Math.hypot(u[0] - w[0], u[1] - w[1]); if (pince) loupe(pince / d); pince = d; } else { az += (n[0] - p[0]) * (vue === 'poste' || vue === 'finale' ? -.15 : .3); incline((n[1] - p[1]) * (vue === 'poste' || vue === 'finale' ? .15 : .25)); } redessine(); });
    ['pointerup', 'pointercancel'].forEach((k) => V.addEventListener(k, (e) => { doigts.delete(e.pointerId); pince = 0; }));
    V.addEventListener('wheel', (e) => { if (e.target.closest('.t3-q')) return; e.preventDefault(); loupe(Math.exp(e.deltaY * .0015)); redessine(); }, { passive: false });
    V.addEventListener('keydown', (e) => { const k = { ArrowLeft: [-8, 0], ArrowRight: [8, 0], ArrowUp: [0, 5], ArrowDown: [0, -5] }[e.key]; if (!k || e.target !== V) return; e.preventDefault(); az += k[0]; incline(k[1]); redessine(); });
    cv.addEventListener('webglcontextlost', (e) => { e.preventDefault(); lecture(false); W3 = null; etat.hidden = false; etat.textContent = 'La vue s\'est arrêtée (mémoire de l\'appareil). Ferme cet écran, puis rouvre-le.'; });
    const RO = new ResizeObserver(redessine); RO.observe(V); presse($('[data-s="photo"]'), avecPhoto); charge().catch((e) => { console.error('tour de piste 3D', e); if (!fini) { etat.hidden = false; etat.textContent = 'La vue en 3D n\'a pas pu démarrer.'; } });
    return () => { fini = true; cancelAnimationFrame(raf); RO.disconnect(); const y = gl.getExtension('WEBGL_lose_context'); if (y) y.loseContext(); };
  };
})();
