/* Les jours qui ressemblent à aujourd'hui : dans cinq ans de METAR, les jours de la même saison qui avaient le même ciel à la même heure, et ce qu'il est devenu dans les douze heures.
   data/ciel/<station>.bin (scripts/calendrier.py) : un octet par heure UTC, visibilité * 32 + plafond * 4 + vent, 255 sans observation. C'est le passé, pas une prévision. */
(function () {
  const A = window.AWW, K = window.AWW_kit, C = window.AWW_calendrier; if (!A || !K || !C) return;
  const { esc } = A, H = 36e5, SAISON = 45, MAXI = 40, PEU = 10, SUITE = 12, VIS = [790, 1490, 2990, 4990, 7990, 9900], PLAFOND = [200, 500, 1000, 1500, 3000, 5000], VENT = [8, 16, 25];   // mêmes bornes que scripts/calendrier.py

  // ---------- calculs
  const rang = (L, x) => L.filter((b) => x >= b).length;
  // un METAR lu → [visibilité 0 à 6, plafond 0 à 6, vent 0 à 3] ; null sans visibilité
  function classe(m) {
    if (!m || m.visib == null) return null; const v = String(m.visib).includes('+') ? 1e4 : m.visib * 1609.344, p = (m.clouds || []).filter((x) => ['BKN', 'OVC', 'OVX'].includes(x.cover)).map((x) => x.base || 0);
    return [rang(VIS, v), rang(PLAFOND, p.length ? Math.min(...p) : 99999), rang(VENT, Math.max(m.wspd || 0, m.wgst || 0))];
  }
  const lit = (O, i) => { const o = O[i]; return o == null || o === 255 ? null : [o >> 5, (o >> 2) & 7, o & 3]; };
  const etat = (c, bas = 4) => (!c ? null : c[0] < 4 || c[1] < bas ? 2 : c[0] < 5 || c[1] < 5 || c[2] === 3 ? 1 : 0);   // 2 : moins de 5 km ou de 1 500 ft (même seuil que le calendrier du ciel) ; 1 : limite ; 0 : bon. bas : 3 pour 1 000 ft, le seuil de redesign/parti.js
  // jours semblables à l'heure t (x : ciel d'aujourd'hui, x3 : trois heures avant, ou null), du plus proche au moins proche : [{ t, S états des 13 heures qui suivent }]
  function semblables(O, de, t, x, x3) {
    const t0 = Date.UTC(de, 0, 1), d = new Date(t), L = [], e = etat(x) === 2, fin = new Date(t0 + O.length * H).getUTCFullYear();
    for (let y = de; y < fin; y++) for (let k = -SAISON; k <= SAISON; k++) {
      const q = Date.UTC(y, d.getUTCMonth(), d.getUTCDate() + k, d.getUTCHours()), i = (q - t0) / H, c = lit(O, i); if (i < 3 || i + SUITE >= O.length || q >= t - 864e5 || !c || (etat(c) === 2) !== e || Math.abs(c[0] - x[0]) > 1 || Math.abs(c[1] - x[1]) > 1) continue;
      let n = Math.abs(c[0] - x[0]) + Math.abs(c[1] - x[1]) + Math.abs(c[2] - x[2]) / 2; if (x3) { const c3 = lit(O, i - 3); if (!c3 || Math.abs(c3[0] - x3[0]) > 2 || Math.abs(c3[1] - x3[1]) > 2) continue; n += (Math.abs(c3[0] - x3[0]) + Math.abs(c3[1] - x3[1])) / 2; }
      const S = Array.from({ length: SUITE + 1 }, (_, j) => etat(lit(O, i + j))); if (S.filter((s) => s != null).length > SUITE - 2) L.push({ t: q, n, k: Math.abs(k), S });
    }
    return L.sort((a, b) => a.n - b.n || a.k - b.k).slice(0, MAXI);
  }
  // heures avant que le vol à vue redevienne possible (deux heures de suite), ou avant qu'il devienne impossible ; null : pas dans les douze heures
  const leve = (S) => { const j = S.findIndex((s, i) => s != null && s < 2 && S[i + 1] != null && S[i + 1] < 2); return j < 0 ? null : j; }, chute = (S) => { const j = S.indexOf(2, 1); return j < 0 ? null : j; };
  // fin : dernière heure comptée (avant la nuit)
  function bilan(L, mauvais, fin = SUITE) {
    const J = L.map((x) => (mauvais ? leve : chute)(x.S.slice(0, fin + 1))), T = J.filter((j) => j != null).sort((a, b) => a - b), q = (p) => { const k = Math.ceil(L.length * p) - 1; return k < T.length ? T[Math.max(0, k)] : null; };   // heure atteinte par une part p de tous les jours
    return { n: L.length, oui: T.length, moitie: q(.5), gros: q(.75), P: Array.from({ length: SUITE + 1 }, (_, j) => { const V = L.map((x) => x.S[j]).filter((s) => s != null); return V.length ? Math.round(V.filter((s) => s < 2).length / V.length * 100) : null; }) };
  }
  // heures pleines entre le METAR et la nuit (coucher + 30 min), douze au plus ; moins de deux heures de jour, ou déjà la nuit : douze, nuit comprise
  const avantNuit = (t, nuit) => { const n = nuit == null ? SUITE : Math.floor((nuit - t) / H); return n >= 2 && n < SUITE ? n : SUITE; };
  console.assert((() => {
    const O = new Uint8Array(24 * 1461).fill(6 * 32 + 6 * 4), pose = (y, m, j, h, v) => { O[(Date.UTC(y, m, j, h) - Date.UTC(2022, 0, 1)) / H] = v; }; for (const [y, fin] of [[2022, 9], [2023, 11], [2024, 13]]) for (let h = 3; h < fin; h++) pose(y, 10, 12, h, 0);
    const t = Date.UTC(2027, 10, 10, 8), L = semblables(O, 2022, t, [0, 0, 0], [0, 0, 0]), b = bilan(L, true), B = semblables(O, 2022, t, [6, 6, 0], null), n = classe(A.parseMetar('LFBP 100800Z 00000KT 0300 FG VV001 08/08 Q1020'));
    return L.length === 3 && b.oui === 3 && b.moitie === 3 && b.gros === 5 && bilan(L, true, 2).oui === 1 && bilan(L, true, 4).oui === 2 && avantNuit(0, 9.6 * H) === 9 && avantNuit(0, 20 * H) === SUITE && avantNuit(0, H) === SUITE && avantNuit(0, null) === SUITE && b.P[0] === 0 && b.P[12] === 100 && B.length === MAXI && bilan(B, false).oui === 0 && n.join() === '0,0,0' && classe(A.parseMetar('LFBP 100800Z 24018G27KT 9999 FEW012 BKN035 08/02 Q1020')).join() === '6,5,3' && classe(A.parseMetar('LFBP 100800Z 24003KT CAVOK 08/02 Q1020')).join() === '6,6,0' && semblables(O, 2022, t, [3, 2, 0], null).length === 0 && etat([6, 3, 0]) === 2 && etat([6, 4, 0]) === 1 && leve([2, 1, 2, 0, 0]) === 3 && chute([0, 0, null, 2]) === 3;
  })(), 'jours semblables : même saison, même heure, même ciel, heure de levée');

  const Q = {}, lis = (i) => (Q[i] = Q[i] || fetch(`data/ciel/${i}.bin`).then((r) => { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); }).then((b) => new Uint8Array(b)).catch((e) => { delete Q[i]; throw e; }));

  // ---------- écran
  const MOT = ['ok', 'att', 'stop'], jour = (t) => new Date(t).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }), fois = (n, N) => `${n} jour${n > 1 ? 's' : ''} sur ${N}`;
  window.AWW_jumeaux = async (z, x) => {
    let D, mort = false, tour = 0; const panne = '<p class="p-vide" role="alert">Données non chargées : vérifie le réseau, puis rouvre cet écran.</p>'; z.innerHTML = '<p class="p-vide" role="status">Lecture…</p>'; try { D = await C.donnees(); } catch (e) { console.warn('jours semblables', e.message); z.innerHTML = panne; return; }
    const CH = C.miens(x); let id = CH[0];
    async function dessine() {
      const moi = ++tour, s = C.station(D, id), choix = `<label class="ca-ou">Terrain ${C.menu(D, id, CH, 'id')}</label>`, m = s && A.metars[s.i], c = classe(m), age = m ? Date.now() - m.obsTime * 1000 : 0;
      if (!s || !c || age > 2 * H) { z.innerHTML = `${choix}<section class="p-carte"><h3>Pas de point de départ</h3><p>${!s ? 'Aucun METAR à moins de 45 NM de ce terrain.' : !m ? `Pas de METAR de ${esc(C.nom(s.i))} en ce moment.` : !c ? 'Le METAR ne donne pas la visibilité.' : 'Le dernier METAR a plus de deux heures.'} Sans METAR récent, le site ne cherche pas de jours semblables.</p></section>`; return; }
      let O; try { O = await lis(s.i); } catch (e) { console.warn('jours semblables', e.message); if (!mort && moi === tour) z.innerHTML = choix + panne; return; } if (mort || moi !== tour) return;
      const t = Math.floor(m.obsTime / 3600) * H, av = (A.metHist[s.i] || []).filter((q) => Math.abs(q.obsTime * 1000 - (m.obsTime * 1000 - 3 * H)) < 45 * 6e4).map(classe).find(Boolean) || null, mauvais = etat(c) === 2, L0 = semblables(O, D.de, t, c, av), large = !!av && L0.length < PEU, L = large ? semblables(O, D.de, t, c, null) : L0, ps = C.pos(s.i), so = ps && A.sunTimes ? A.sunTimes(new Date(t), ...ps) : null, N = avantNuit(t, so && so.set ? +so.set + H / 2 : null), b = bilan(L, mauvais, N), duree = N < SUITE ? 'avant la nuit' : `en ${SUITE} heures, nuit comprise`, hh = (j) => `${new Date(t + j * H).getHours()}\u00a0h`, taf = (A.tafs[s.i] || {}).rawTAF, peu = b.n < PEU, f = (S) => (mauvais ? leve : chute)(S.slice(0, N + 1));
      const R = L.slice().sort((p, q) => (f(p.S) ?? 99) - (f(q.S) ?? 99) || q.t - p.t);
      z.innerHTML = `${choix}${s.d > 2 ? `<p class="p-mot"><b>D'après ${esc(C.nom(s.i))}</b>, à ${Math.round(s.d)} NM : ce terrain n'a pas de METAR.</p>` : ''}
        <section class="p-carte"><h3>${b.n ? `${b.n} jour${b.n > 1 ? 's' : ''} semblable${b.n > 1 ? 's' : ''}, de ${D.de} à ${D.a}` : 'Aucun jour semblable'}</h3>
          ${!b.n ? '<p>Le ciel de maintenant est rare en cette saison. Le passé ne dit rien ici : sers-toi du TAF et du dossier météo.</p>' : peu ? '<p class="ju-peu" role="status"><b>Trop peu de jours pour conclure.</b> Regarde-les un par un, sans en tirer de règle.</p>' : `<p class="ju-n" role="status">${mauvais ? (b.moitie != null ? `<b>Vers ${hh(b.moitie)}</b><span>une fois sur deux, le vol à vue était redevenu possible</span>` : `<b>${fois(b.oui, b.n)}</b><span>le vol à vue est redevenu possible ${duree}</span>`) : `<b>${fois(b.n - b.oui, b.n)}</b><span>le vol à vue est resté possible ${N < SUITE ? 'jusqu\'à la nuit' : `pendant ${SUITE} heures, nuit comprise`}</span>`}</p>
          <p>${mauvais ? `${b.gros != null ? `Trois fois sur quatre, il fallait attendre ${hh(b.gros)} au plus. ` : ''}${b.n - b.oui ? `${fois(b.n - b.oui, b.n)}, le ciel ne s'est pas levé ${duree}.` : `Le ciel s'est toujours levé ${duree}.`}` : b.oui ? `Les autres jours, il s'est fermé, le plus tôt à ${hh(Math.min(...L.map((q) => f(q.S) ?? 99)))}.` : 'Il ne s\'est fermé aucun de ces jours-là.'}</p>`}
          <p class="p-mot">C'est le passé, pas une prévision. <b>Le TAF passe toujours avant.</b></p></section>
        ${b.n && !peu ? `<section class="p-carte"><h3>Heure par heure</h3><p>Part des jours où le vol à vue était possible.${N < SUITE ? ` La nuit commence après ${hh(N)} : ces heures-là ne sont pas comptées plus haut.` : ''}</p><div class="ju-p">${b.P.map((v, j) => `<p><i style="height:${v == null ? 0 : Math.max(2, v)}%"></i><b>${v == null ? '—' : v}</b><span>${new Date(t + j * H).getHours()}</span></p>`).join('')}</div><p class="p-mot">En %, heure française.</p></section>` : ''}
        ${b.n ? `<section class="p-carte"><h3>Ces jours-là</h3><div class="ju-l"><div class="ju-t" aria-hidden="true"><span></span><div class="pa-f">${L[0].S.map((_, j) => `<i>${j % 3 ? '' : new Date(t + j * H).getHours()}</i>`).join('')}</div><span></span></div>${R.map((q) => { const j = f(q.S), w = mauvais ? (j == null ? 'jamais' : hh(j)) : j == null ? 'bon' : hh(j); return `<div><span>${jour(q.t)}</span><div class="pa-f" aria-hidden="true">${q.S.map((e) => `<i data-lv="${e == null ? '' : MOT[e]}"></i>`).join('')}</div><b aria-label="${mauvais ? (j == null ? 'ne s\'est pas levé' : `levé à ${w}`) : j == null ? 'resté possible' : `fermé à ${w}`}">${w}</b></div>`; }).join('')}</div><p class="p-mot">Vert : bon. Orange : limite. Rouge : impossible. À droite : ${mauvais ? 'l\'heure où c\'est redevenu possible' : 'l\'heure où c\'est devenu impossible'}.</p></section>` : ''}
        <section class="p-carte"><h3>Maintenant</h3><p><code>${esc(m.rawOb || '')}</code></p>${taf ? `<p><b>TAF, à lire d'abord</b></p><p><code>${esc(taf)}</code></p>` : '<p>Pas de TAF pour cette station.</p>'}</section>
        <section class="p-carte"><h3>À savoir</h3><ul class="u-l"><li>Semblable : même saison (${SAISON} jours avant ou après), même heure, visibilité, plafond et vent proches${av && !large ? ', et même évolution depuis trois heures' : ''}.${large ? ' <b>L\'évolution depuis trois heures n\'est pas comparée</b> : il restait trop peu de jours.' : ''} Les ${MAXI} plus proches au maximum.</li><li>Possible : au moins 5 km et 1 500 ft de plafond. Les orages ne sont pas comptés.</li><li>Le site ne compare ni la pression, ni l'humidité, ni les fronts : deux matins au même METAR peuvent finir autrement.</li><li>Quand un capteur automatique ne voit pas les nuages, l'heure est comptée sans plafond.</li><li>Source : archive publique Iowa Environmental Mesonet.</li></ul></section>`;
    }
    z.addEventListener('change', async (e) => { if (e.target.dataset.k !== 'id') return; id = e.target.value; await dessine(); if (!mort) z.querySelector('[data-k="id"]').focus(); });
    await dessine(); return () => { mort = true; };
  };
  Object.assign(window.AWW_jumeaux, { lis, lit, etat });
})();
