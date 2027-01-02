/* « Carte des possibles » : avec ce temps libre et ce budget, les terrains où aller et d'où revenir de jour, selon la météo prévue à l'aller et au retour.
   La recherche est celle de « Où voler ? » (whereToFly, prep-ou.js) : mêmes terrains, même météo. Ici : vent à l'altitude de croisière, retour, nuit, coût. Le calcul complet du vol reste à faire ensuite. */
(function () {
  const A = window.AWW, PV = A && A.prep, L = A && A.L, K = window.AWW_kit; if (!PV || !L) return;
  const { esc, store } = A, rad = Math.PI / 180, MARGE = 10;   // MARGE : minutes de départ et d'arrivée, comme « Où voler ? »
  const V = { f: ['✓', '#1E8E4E', 'Possible, météo favorable'], m: ['!', '#C96F00', 'Possible, météo à surveiller'], d: ['✕', '#C62828', 'Météo défavorable ou terrain fermé'], u: ['?', '#5B6B82', 'Météo inconnue'], n: ['', '#5B6B82', 'Hors de ton temps, de ton budget ou du jour'] };
  const vol = (d, tas, w, trk) => { const f = w ? w.spd * Math.cos((w.dir - trk) * rad) : 0, t = w ? w.spd * Math.sin((w.dir - trk) * rad) : 0; return d / Math.max(30, Math.sqrt(Math.max(0, tas * tas - t * t)) - f) * 60 + MARGE; };
  // x : { go, back, lv: [météo route et arrivée à l'aller, route et arrivée au retour] (0 à 2, null inconnue), ferme, nuit } → { v, why } ; une seule raison, la plus dure
  function juge(x, temps, surPlace, budget, prix) {
    const min = x.go + surPlace + x.back, cout = prix ? (x.go + x.back) / 60 * prix : null, r = (v, why) => ({ v, why, min, cout });
    if (min > temps) return r('n', `il te faut ${PV.hhmm(min)} en tout`); if (budget && cout == null) return r('n', 'prix de l\'heure à écrire'); if (budget && cout > budget) return r('n', `environ ${Math.round(cout)} € de vol`);
    if (x.nuit) return r('n', x.nuit); if (x.ferme) return r('d', x.ferme); if (x.lv.some((l) => l === 2)) return r('d', 'météo défavorable'); if (x.lv.some((l) => l == null)) return r('u', 'météo inconnue à l\'aller ou au retour'); return x.lv.some((l) => l === 1) ? r('m', 'météo à surveiller') : r('f', '');
  }
  console.assert((() => { const x = { go: 50, back: 40, lv: [0, 0, 0, 0] }, j = (o, b = 400) => juge({ ...x, ...o }, 180, 60, b, 200).v;
    return j() === 'f' && j({ go: 90 }) === 'n' && j({}, 250) === 'n' && j({}, 0) === 'f' && j({ nuit: 'x' }) === 'n' && j({ lv: [0, 0, 1, 0] }) === 'm' && j({ lv: [0, 1, null, 0] }) === 'u' && j({ lv: [0, null, 2, 0] }) === 'd' && j({ ferme: 'x' }) === 'd' && juge(x, 180, 60, 100, null).v === 'n'
      && Math.round(vol(100, 100, { dir: 90, spd: 20 }, 90)) === 85 && Math.round(vol(100, 100, { dir: 90, spd: 20 }, 270)) === 60 && Math.round(vol(100, 100, null, 0)) === 70; })(), 'carte des possibles : tri et temps de vol');

  const connu = (w) => !!w && !w.unknown && w.vis != null && w.low != null && (w.low < 50 || w.baseAgl != null), niveau = (w) => (!w || w.unknown ? null : w.level === 2 ? 2 : connu(w) ? w.level : null);   // sans prévision complète : inconnue, jamais favorable (comme ou.js)
  // météo d'un point à une heure, d'après la prévision publiée du terrain le plus proche
  const meteo = (p, t, ft, max) => { const n = PV.adNear(p, t, max); if (!n) return null; const h = n.h, k = n.k; return PV.wxLevel({ T: h.temperature_2m[k], Td: h.dew_point_2m[k], low: h.cloud_cover_low[k], vis: (h.visibility || [])[k], rr: h.precipitation[k], wc: h.weather_code[k], gust: h.wind_gusts_10m[k], wspd: h.wind_speed_10m[k], wdir: h.wind_direction_10m[k], elevFt: n.elevFt }, ft); };
  const ventA = (p, t, ft) => { const n = PV.adNear(p, t, 40); return n ? PV.adwxWindAt(n.h, n.k, n.elevFt, ft) : null; };

  // terrains dont la prévision est déjà publiée : tous, sans demande de plus ; les autres (un appel au service météo par point) : 20 au plus, répartis en distance
  const choix = (t) => (l) => { const su = [], reste = []; l.forEach((x) => (PV.adNear([+x.a.la, +x.a.lo], t, 2) ? su : reste).push(x)); const pas = Math.max(1, reste.length / 20); return [...su, ...reste.filter((x, i) => Math.floor(i / pas) !== Math.floor((i - 1) / pas))].sort((x, y) => y.d - x.d); };

  window.AWW_possibles = (z) => {
    const g = { temps: 180, place: 45, budget: 400, ...store.get('possibles', {}) }, form = store.get('prep2.form', {}), dep0 = A.aptByIcao[form.dep] ? form.dep : (store.get('favs', []).find((i) => A.aptByIcao[i]) || 'LFBP'), t0 = new Date(Date.now() + 36e5); t0.setMinutes(0, 0, 0);
    const f = PV.avecAvion({ ...form, dep: dep0, ft: +form.ft || 2500, time: PV.localInput(t0) }); if (g.reg !== f.reg) { g.prix = +f.ac.price || ''; g.reg = f.reg; }
    z.innerHTML = `<div class="w-carte"></div><div class="w-bas"><div class="w-fiche" role="status"><p>Recherche…</p></div>
      <label class="w-r"><span>Temps libre</span><input type="range" name="temps" min="60" max="600" step="15"><b></b></label><label class="w-r"><span>Budget de vol</span><input type="range" name="budget" min="0" max="1000" step="10"><b></b></label>
      <details><summary>Départ, temps sur place, prix de l'heure</summary><div class="w-opt"><label><span>Départ de ${esc(f.dep)}, heure locale</span><input type="datetime-local" name="time"></label><label><span>Temps sur place (min)</span><input type="number" name="place" min="0" max="480" step="5" inputmode="numeric"></label><label><span>Prix de l'heure, ${esc(f.ac.reg || f.reg || '')} (€)</span><input type="number" name="prix" min="0" max="3000" inputmode="numeric"></label></div>
      <p class="w-leg">${['f', 'm', 'd', 'u', 'n'].map((k) => `<span><i style="background:${V[k][1]}"></i>${V[k][2]}</span>`).join('')}</p>
      <p class="w-leg">Ligne directe, vent à ${f.ft.toLocaleString('fr-FR')} ft, 10 min de départ et d'arrivée par vol. Terrains avec une carte VAC, à 15 NM ou plus. Budget : heures de vol seulement. Carburant, zones, NOTAM et pistes sont vérifiés en préparant le vol.</p></details></div>`;
    const $ = (s) => z.querySelector(s), I = (n) => z.querySelector(`[name="${n}"]`), m = window.AWW_minicarte($('.w-carte')), pts = L.layerGroup().addTo(m), a0 = A.aptByIcao[f.dep], P0 = [+a0.la, +a0.lo]; let T = [], clos = false, tour = 0, sel = '', attente = 0, large = 0, cadre = false;
    ['temps', 'budget', 'place', 'prix'].forEach((n) => { I(n).value = g[n]; }); I('time').value = f.time; m.setView(P0, 7); m.on('zoomend', () => { if (T.length && T[0].j) dessine(); });
    L.marker(P0, { interactive: false, keyboard: false, zIndexOffset: 2000, icon: L.divIcon({ className: 'w-pt', html: `<i style="--c:#0A56C2">●</i><b>${esc(f.dep)}</b>`, iconSize: [60, 44], iconAnchor: [30, 13] }) }).addTo(m);
    const ecrit = () => { I('temps').nextElementSibling.textContent = PV.hhmm(g.temps); I('budget').nextElementSibling.textContent = +g.budget ? `${g.budget} €` : 'sans limite'; }, dit = (h) => { $('.w-fiche').innerHTML = h; m.invalidateSize({ pan: false }); };
    const fiche = (x) => { const j = x.j, fee = x.fee && x.fee.tarif, pire = { d: 2, m: 1 }[j.v], dur = /^météo/.test(j.why) ? [...new Set(x.w.filter((w) => w && niveau(w) === pire).flatMap((w) => w.why))].slice(0, 2).join(', ') : j.why; dit(`<p><b>${esc(x.a.icao)} ${esc(x.a.name)}</b><br>${V[j.v][2]}${dur ? ` : ${esc(dur)}` : ''}.<br>Aller ${Math.round(x.go)} min, retour ${Math.round(x.back)} min. Départ du retour ${PV.localInput(x.tR).slice(11)}, à ${esc(f.dep)} vers ${PV.localInput(x.fin).slice(11)}.${j.cout != null ? `<br>Environ ${Math.round(j.cout)} € de vol${fee ? `, taxe ${esc(fee)}` : ', taxe d\'atterrissage à vérifier'}.` : ''}${x.pz ? `<br>Zone ${esc(x.pz.id)} sur la ligne directe : la route la contournera.` : ''}</p><button type="button" class="p-bt" data-va="${esc(x.a.icao)}">Préparer ce vol</button>`); };
    function dessine() {   // sans nouvelle recherche : temps, budget et prix seulement
      pts.clearLayers(); const place = +g.place || 0, n = { f: 0, m: 0, u: 0 };
      T.forEach((x) => { x.j = juge(x, g.temps, place, +g.budget, +g.prix); }); const RANG = 'fmudn', noms = [];
      [...T].sort((x, y) => (y.a.icao === sel) - (x.a.icao === sel) || RANG.indexOf(x.j.v) - RANG.indexOf(y.j.v)).forEach((x) => { const j = x.j, c = m.latLngToContainerPoint([+x.a.la, +x.a.lo]), nom = j.v !== 'n' && !noms.some((q) => Math.abs(q.x - c.x) < 42 && Math.abs(q.y - c.y) < 34); if (nom) noms.push(c); if (j.v in n) n[j.v]++; const mk = L.marker([+x.a.la, +x.a.lo], { title: `${x.a.icao} : ${V[j.v][2]}`, alt: `${x.a.icao} : ${V[j.v][2]}`, zIndexOffset: j.v === 'n' ? 0 : 1000, icon: L.divIcon({ className: `w-pt${x.a.icao === sel ? ' w-choisi' : ''}`, html: `<i style="--c:${V[j.v][1]}">${V[j.v][0]}</i>${nom ? `<b>${esc(x.a.icao)}</b>` : ''}`, iconSize: [60, 44], iconAnchor: [30, 13] }) }).on('click', () => { sel = x.a.icao; dessine(); }).addTo(pts), e = mk.getElement(); if (e) e.dataset.v = j.v; });
      const s = T.find((x) => x.a.icao === sel); if (s) fiche(s); else dit(`<p><b>${n.f + n.m ? `${n.f + n.m} terrain${n.f + n.m > 1 ? 's' : ''} possible${n.f + n.m > 1 ? 's' : ''}` : 'Aucun terrain possible'}</b>${n.m ? `, dont ${n.m} avec une météo à surveiller` : ''}${n.u ? `, et ${n.u} sans météo connue` : ''}. ${n.f + n.m ? 'Touche un terrain.' : 'Essaie plus de temps, un autre jour ou un autre budget.'}</p>`);
    }
    async function cherche() {
      const moi = ++tour, tps = new Date(I('time').value), place = +g.place || 0, max = Math.max(25, Math.round((g.temps - place) / 2 + 15)); if (Number.isNaN(+tps)) { dit('<p>Écris une heure de départ.</p>'); return; } f.time = I('time').value; if (!T.length) dit('<p>Recherche…</p>');
      if (PV.nightAt(tps, ...P0).dark) { T = []; pts.clearLayers(); dit('<p><b>Départ de nuit.</b> Cette carte ne montre que les vols de jour : change l\'heure du départ.</p>'); return; }
      try {
        const w = await PV.whereToFly(f, max, () => {}, choix(tps)); if (clos || moi !== tour) return; large = max;
        T = w.keep.map((x) => { const p = [+x.a.la, +x.a.lo], trk = PV.bearing(P0, p), go = vol(x.d, f.tas, ventA(x.mid, new Date(+tps + x.min * 3e4), f.ft), trk), eta = new Date(+tps + go * 6e4), tR = new Date(+eta + place * 6e4), back = vol(x.d, f.tas, ventA(x.mid, tR, f.ft), trk + 180), fin = new Date(+tR + back * 6e4);
          const w = [x.wm, x.wa, meteo(x.mid, new Date((+tR + +fin) / 2), f.ft, 40), meteo(P0, fin, f.ft, 20), meteo(p, tR, f.ft, 5)];
          return { ...x, go, back, tR, fin, ferme: x.closed ? `fermé à l'arrivée (${x.closed.win})` : PV.outsideHours(PV.vacAt(x.a.icao), tR) ? 'fermé au départ du retour' : '', nuit: PV.nightAt(tR, ...p).dark || PV.nightAt(eta, ...p).dark || PV.nightAt(fin, ...P0).dark ? 'retour de nuit' : '',
            w, lv: w.map(niveau) }; });
        dessine(); if (!cadre) { cadre = true; m.fitBounds(L.latLngBounds([P0, ...T.filter((x) => x.j.v !== 'n').map((x) => [+x.a.la, +x.a.lo])]).pad(.12), { maxZoom: 9, animate: false }); }
      } catch (e) { if (clos || moi !== tour) return; console.warn('carte des possibles', e); T = []; pts.clearLayers(); dit(`<p>${esc(e.message)}</p>`); }
    }
    z.addEventListener('input', (e) => { const n = e.target.name; if (!n) return; if (n !== 'time') { g[n] = +e.target.value || 0; store.set('possibles', g); } ecrit(); if (n === 'budget' || n === 'prix' || (n === 'temps' && (g.temps - (+g.place || 0)) / 2 <= large - 10)) { dessine(); return; } clearTimeout(attente); attente = setTimeout(cherche, 500); });
    z.addEventListener('click', (e) => { const b = e.target.closest('[data-va]'); if (b) K.prepare({ ...form, dep: f.dep, arr: b.dataset.va, time: f.time, wps: '', stages: '', stalts: '', legft: '', alt: '', exit: 'auto', entry: 'auto', rt: false, local: false }); });
    ecrit(); cherche(); return () => { clos = true; clearTimeout(attente); m.remove(); };
  };
})();
