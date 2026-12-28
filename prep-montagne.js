/* Préparation de vol — règles et calculs propres à la montagne : hauteur de nuit, altimètre par temps froid, parcs et réserves, altiports, oxygène,
 * terrains de repli et plané sans traverser une crête. Chargé après prep-securite.js (extras.js) ; ce qui vit ailleurs s'appelle par PV.nom. */
(() => {
  'use strict';
  const A = window.AWW, PV = A && A.prep;
  if (!PV) return;
  const { bearing, destPt, distNm, ETAT, inPoly, polyRouteDist, routeDist, tuilesAlt } = PV;
  const cent = (x) => Math.ceil(x / 100) * 100, ftDe = (b, lg) => lg.ft || b.f.ft;

  // ---------- fréquence montagne (AIP ENR 1.1 et AD 1.1) : remplace 130.000 depuis le 01/11/2025
  const FREQ_MONTAGNE = '123.065';

  // ---------- altiports (AIP AD 1.3-3) : altitude (ft), longueur × largeur (m), pente la plus forte publiée (%)
  const ALTIPORTS = {
    LFLJ: { n: 'Courchevel', ft: 6583, L: 536, l: 40, pente: 18.7 }, LFHU: { n: 'L\'Alpe d\'Huez', ft: 6103, L: 448, l: 30 }, LFHM: { n: 'Megève', ft: 4830, L: 520, l: 18 },
    LFKX: { n: 'Méribel', ft: 5639, L: 406, l: 15 }, LFIP: { n: 'Peyresourde', ft: 5193, L: 470, l: 20 },
  };
  // accès : qualification montagne, ou autorisation propre à cet altiport (arrêté du 21/06/2019, AIP AD 1.1.1.7)
  const accesAltiport = (id, p) => !ALTIPORTS[id] || !!(p && (p.mont || String(p.altip || '').toUpperCase().split(/[\s,;]+/).includes(id)));
  console.assert(accesAltiport('LFBP', {}) && !accesAltiport('LFIP', {}) && accesAltiport('LFIP', { mont: true }) && accesAltiport('LFIP', { altip: 'lflj, lfip' }) && !accesAltiport('LFLJ', { altip: 'LFIP' }) && !accesAltiport('LFIP', null), 'accès altiport');
  function altiportAlerts(b) {
    const p = PV.pilotOf(b.f.pil), al = [];
    for (const [id, quoi] of [[b.f.dep, 'départ'], [b.f.arr, 'arrivée'], [b.f.alt, 'dégagement']]) {
      const a = ALTIPORTS[id]; if (!a) continue;
      const fiche = `${a.ft} ft, piste de ${a.L} × ${a.l} m${a.pente ? `, pente jusqu'à ${String(a.pente).replace('.', ',')} %` : ''}`;
      al.push(accesAltiport(id, p) ? `Altiport ${id} ${a.n} (${quoi}) : ${fiche}. Lis les consignes de la VAC et vérifie que ton expérience récente en montagne est valable.`
        : `⛔ Altiport ${id} ${a.n} (${quoi}) : qualification montagne ou autorisation d'accès propre à cet altiport obligatoire (arrêté du 21/06/2019), non indiquée dans ton profil. ${fiche}.`);
    }
    return al;
  }

  // ---------- altimètre : de combien l'avion est plus bas que l'altitude affichée (ft)
  // air froid : 4 % de la hauteur au-dessus de la station par 10 °C sous l'atmosphère standard (OACI Doc 8168) ; air chaud : aucun gain compté.
  // au-dessus de 5000 ft (altitude de transition, sauf valeur publiée) on vole en niveau, calé 1013 : 28 ft de moins par hPa sous 1013
  function perteAlti(ft, st) {
    if (!st) return 0;
    const ecart = st.T == null ? 0 : Math.min(0, st.T - (15 - 1.98 * st.elev / 1000));
    return Math.round(Math.max(0, ft - st.elev) * .004 * -ecart + (ft > 5000 && st.q != null ? Math.max(0, 1013 - st.q) * 28 : 0));
  }
  console.assert(perteAlti(6000, { T: 0, elev: 0, q: 1020 }) === 360 && perteAlti(6000, { T: 25, elev: 0, q: 1013 }) === 0 && perteAlti(4500, { T: 15, elev: 0, q: 993 }) === 0 && perteAlti(8500, { T: 15, elev: 0, q: 995 }) === 504 && perteAlti(6000, null) === 0 && perteAlti(9000, { T: null, elev: 0, q: null }) === 0, 'perteAlti');
  // la plus défavorable des stations du vol, à l'heure du passage ; QNH : METAR de moins de 3 h seulement, sinon inconnu
  const stationsAlti = (b) => [b.depInfo, b.arrInfo].filter((t) => t && t.elev != null).map((t) => { const at = t.m && t.m.obsTime ? t.m.obsTime * 1e3 : NaN; return { T: t.temp ?? null, elev: +t.elev, q: t.m && t.m.altim && Math.abs(+t.when - at) < 3 * 36e5 ? Math.round(t.m.altim) : null }; });
  const perteDe = (b, ft) => Math.max(0, ...stationsAlti(b).map((s) => perteAlti(ft, s)));

  // ---------- hauteur minimale de nuit hors du voisinage d'un aérodrome (FRA.5005 c) 5), AIP ENR 1.2) : 2000 ft en région accidentée ou montagneuse, 1500 ft ailleurs
  // « accidentée » n'est pas définie : seuil prudent de 1500 ft de dénivelé sur la branche (« montagneuse » : 3000 ft sur 10 NM)
  const margeNuit = (haut, bas) => (haut - bas >= 1500 || haut >= 3000 ? 2000 : 1500);
  console.assert(margeNuit(5722, 1200) === 2000 && margeNuit(900, 300) === 1500 && margeNuit(1900, 300) === 2000, 'margeNuit');
  const VOISINAGE = 6.5;   // NM (12 km), même règle
  /* altitude de sécurité de chaque branche : relief + marge (1000 ft, ou celle de nuit) + perte de l'altimètre en montagne. Relit toujours safe.terrain : peut être rappelée. */
  function ajusteSecu(b) {
    let t = +b.depT, acc = 0; const bouts = [b.legs[0].a, b.legs[b.legs.length - 1].b];
    for (const lg of b.legs) {
      const t0 = t, a0 = acc; t = +lg.eto; acc += lg.dist; if (!lg.safe) continue;
      const nuit = [[t0, lg.a], [t, lg.b]].some(([q, p]) => (PV.nightAt(q, p[0], p[1]) || {}).dark), pres = bouts.some((p) => distNm(p, lg.a) <= VOISINAGE && distNm(p, lg.b) <= VOISINAGE);
      const bas = Math.min(lg.safe.terrain, ...(b.profile || []).filter((p) => p.along >= a0 - .5 && p.along <= acc + .5).map((p) => p.ft));
      const marge = nuit && !pres ? margeNuit(lg.safe.terrain, bas) : 1000, nu = lg.safe.terrain + marge, perte = lg.safe.terrain >= 3000 ? perteDe(b, nu) : 0;
      lg.safe = { terrain: lg.safe.terrain, marge, nuit: nuit && !pres, perte: perte >= 50 ? perte : 0, alt: cent(nu + (perte >= 50 ? perte : 0)) };
    }
  }

  // ---------- parcs nationaux et réserves (AIP ENR 5.7-3 ; data/parcs.json, fait par scripts/parcs.py)
  const MARGE_PARC = { 'VALLEE D\'OSSAU': .32 };   // NM ; Ossau : interdit aussi à moins de 500 m de la réserve. Ailleurs .05 : simplification du contour
  const nomParc = (n) => n.toLowerCase().replace(/(^|[\s'(/-])(\p{L})/gu, (m, a, c) => a + c.toUpperCase()).replace(/\b(De|Du|Des|La|Le|Les|Et|L|D|A)\b(?=['\s-])/g, (m) => m.toLowerCase()).replace(/^./, (c) => c.toUpperCase());
  console.assert(nomParc('PARC NATIONAL DE LA VANOISE') === 'Parc National de la Vanoise' && nomParc("VALLEE D'OSSAU") === "Vallee d'Ossau", 'nomParc', nomParc("VALLEE D'OSSAU"));
  // zones touchées par une branche : { n, ft (hauteur minimale), sol (point haut sous la route dans la zone, null : relief inconnu), need, along, flou (contour inconnu) }
  function parcsDe(b, lg, L = (ETAT.PARCS && ETAT.PARCS.data) || []) {
    const i = b.legs.indexOf(lg), de = b.legs.slice(0, i).reduce((s, l) => s + l.dist, 0), P = (b.profile || []).filter((p) => p.along >= de - .5 && p.along <= de + lg.dist + .5), out = [];
    const la0 = Math.min(lg.a[0], lg.b[0]) - .1, la1 = Math.max(lg.a[0], lg.b[0]) + .1, lo0 = Math.min(lg.a[1], lg.b[1]) - .15, lo1 = Math.max(lg.a[1], lg.b[1]) + .15;
    for (const z of L) {
      const mg = MARGE_PARC[z.n] || .05, pres = (q) => polyRouteDist(q, [lg.a, lg.b]) <= mg;
      const touche = z.poly ? z.poly.filter((q) => q.some((p) => p[0] >= la0 && p[0] <= la1) && q.some((p) => p[1] >= lo0 && p[1] <= lo1) && pres(q)) : [];
      if (z.poly ? !touche.length : routeDist(z.p, [lg.a, lg.b]).d > 3) continue;
      const dedans = P.filter((p) => (z.poly ? touche.some((q) => inPoly(p.p, q) || polyRouteDist(q, [p.p, p.p]) <= .6 + mg) : distNm(p.p, z.p) <= 3)), sol = dedans.length ? Math.max(...dedans.map((p) => p.ft)) : null;
      out.push({ n: nomParc(z.n), ft: z.ft, sol, need: sol == null ? null : cent(sol + z.ft + (sol >= 3000 ? perteDe(b, sol + z.ft) : 0)), along: dedans.length ? dedans[0].along : de, flou: !z.poly });
    }
    return out;
  }
  console.assert((() => { const b = { f: { ft: 5000 }, legs: [{ a: [43, 0], b: [43, .5], dist: 22 }], profile: [0, 5, 11, 16, 22].map((x) => ({ along: x, p: [43, x / 44], ft: x === 11 ? 2500 : 500 })) }, sq = [[42.95, .2], [43.05, .2], [43.05, .3], [42.95, .3], [42.95, .2]];
    const r = parcsDe(b, b.legs[0], [{ n: 'X', ft: 3300, poly: [sq] }, { n: 'LOIN', ft: 1000, poly: [sq.map(([a, o]) => [a + 1, o])] }, { n: 'POINT', ft: 1000, p: [43.02, .1] }]);
    return r.length === 2 && r[0].sol === 2500 && r[0].need === 5800 && !r[0].flou && r[1].flou; })(), 'parcsDe');
  function parcsAlerts(b) {
    if (!ETAT.PARCS || ETAT.PARCS.failed) return ['Parcs nationaux et réserves non chargés : hauteurs minimales de survol non vérifiées, à lire sur la carte OACI.'];
    const vus = new Map();
    for (const lg of b.legs) for (const z of parcsDe(b, lg)) {
      const ft = ftDe(b, lg), bas = z.need == null || ft < z.need, q = vus.get(z.n); if (!bas) continue;
      if (!q || (z.need || 0) > (q.need || 0)) vus.set(z.n, { ...z, vol: ft });
    }
    return [...vus.values()].map((z) => (z.flou ? `Réserve naturelle « ${z.n} » vers ${z.along.toFixed(0)} NM : ${z.ft} ft au-dessus du sol au moins (AIP ENR 5.7). Le site ne connaît que son centre : lis son contour sur la carte OACI.`
      : z.need == null ? `« ${z.n} » vers ${z.along.toFixed(0)} NM : survol à moins de ${z.ft} ft au-dessus du sol interdit (AIP ENR 5.7), relief inconnu : hauteur non vérifiée.`
        : `⛔ « ${z.n} » vers ${z.along.toFixed(0)} NM : survol à moins de ${z.ft} ft au-dessus du sol interdit (AIP ENR 5.7). Relief jusqu'à ${z.sol} ft : il faut ${z.need} ft, tu es prévu à ${z.vol} ft. Monte ou contourne.`));
  }

  // ---------- oxygène (NCO.OP.190) : minutes prévues au-dessus de 10 000 et de 13 000 ft
  function oxygene(b) { let m10 = 0, m13 = 0; for (const lg of b.legs) { const ft = ftDe(b, lg); if (ft > 13000) m13 += lg.min; if (ft > 10000) m10 += lg.min; } return { m10, m13 }; }
  function oxyAlerts(b) {
    const { m10, m13 } = oxygene(b); if (!m10) return [];
    return [m13 ? `Oxygène obligatoire pour tous à bord au-dessus de 13 000 ft : ${m13} min prévues (NCO.OP.190).` : m10 > 30 ? `Oxygène obligatoire pour l'équipage : ${m10} min prévues entre 10 000 et 13 000 ft, 30 min au plus sans oxygène (NCO.OP.190).`
      : `${m10} min prévues au-dessus de 10 000 ft : sans oxygène, pas plus de 30 min pour l'équipage (NCO.OP.190). Fatigue, maux de tête ou euphorie : descends.`];
  }
  console.assert(!oxyAlerts({ f: { ft: 9500 }, legs: [{ min: 60 }] }).length && /30 min au plus/.test(oxyAlerts({ f: { ft: 10500 }, legs: [{ min: 31 }] })[0]) && /pas plus de 30/.test(oxyAlerts({ f: { ft: 10500 }, legs: [{ min: 20 }] })[0]) && /pour tous/.test(oxyAlerts({ f: { ft: 9500 }, legs: [{ min: 5, ft: 13500 }] })[0]), 'oxygène');

  function montagneAlerts(b) {
    const al = [...parcsAlerts(b), ...altiportAlerts(b), ...oxyAlerts(b)], N = b.legs.filter((l) => l.safe && l.safe.nuit), bas = N.filter((l) => ftDe(b, l) < l.safe.terrain + l.safe.marge);
    if (bas.length) al.unshift(`⛔ Vol de nuit trop bas : ${bas.map((l) => `${l.from}-${l.to} (il faut ${cent(l.safe.terrain + l.safe.marge)} ft, prévu ${ftDe(b, l)} ft)`).join(', ')}. De nuit, hors du voisinage d'un aérodrome : 2000 ft au-dessus de l'obstacle le plus haut à 8 km à la ronde en région accidentée ou montagneuse, 1500 ft ailleurs (FRA.5005).`);
    if (N.length) al.push('Hauteur de nuit calculée sur le relief seul : ajoute les pylônes et antennes lus sur la carte.');
    const p = Math.max(0, ...b.legs.map((l) => (l.safe && l.safe.perte) || 0));
    if (p >= 100) al.push(`Altimètre : au-dessus du relief, l'avion peut être jusqu'à ${Math.round(p / 10) * 10} ft plus bas que l'altitude affichée (air froid ou pression basse). Les altitudes de sécurité en tiennent compte.`);
    if (b.mountain && Math.max(...b.legs.map((l) => ftDe(b, l))) > 5000 && stationsAlti(b).every((s) => s.q == null)) al.push('QNH inconnu à l\'heure du vol : en niveau de vol, l\'avion est environ 28 ft plus bas par hPa sous 1013. À recalculer avec le METAR du départ.');
    return al;
  }

  // ---------- relief entre deux points : le plus haut (ft) sur la ligne droite, sans le dernier NM (le terrain lui-même)
  const PAS = .3;
  const ligne = (p, q) => { const d = distNm(p, q), tc = bearing(p, q), n = Math.floor(Math.max(0, d - 1) / PAS); return Array.from({ length: n }, (_, k) => ({ p: destPt(p, tc, (k + 1) * PAS), s: (k + 1) * PAS })); };
  // terrains de repli d'un point haut : d'abord ceux qu'on rejoint en palier sans traverser une crête (500 ft de marge)
  async function replis(b, lit = tuilesAlt) {
    for (const m of (b.mountain && b.mountain.legs) || []) {
      const C = m.cand || []; if (!C.length) continue;
      const L = C.map((c) => ligne(m.hi.p, [+c.a.la, +c.a.lo])), el = await lit(L.flat().map((x) => x.p), 1); let j = 0;
      C.forEach((c, i) => { c.crete = Math.round(L[i].reduce((s) => Math.max(s, el[j++]), 0) * 3.281); c.libre = c.crete + 500 <= ftDe(b, m.lg); });
      m.valley = C.filter((c) => c.libre).slice(0, 3); m.derriere = C.filter((c) => !c.libre).slice(0, 2); m.verifie = true;
    }
  }
  // plané : terrains à portée en distance, mais cachés derrière un relief plus haut que la pente de plané ; clé « along|OACI »
  const cleMur = (x, a) => `${x.along.toFixed(2)}|${a.icao}`;
  async function murs(b, lit = tuilesAlt) {
    const fin = b.f.T.glide || 9, Q = [];
    if (!(b.profile || []).some((p) => p.ft >= 2000)) return;
    for (const x of PV.routeSamples(b, 1)) for (const a of A.APTS || []) {
      const ft = ftDe(b, x.lg), d = a.la == null ? 99 : distNm(x.p, [+a.la, +a.lo]);
      if (d <= 40 && PV.planeVers(ft, +a.elev || 0, d, fin).ok) Q.push({ k: cleMur(x, a), ft, L: ligne(x.p, [+a.la, +a.lo]) });
    }
    const el = await lit(Q.flatMap((q) => q.L.map((x) => x.p)), 0), mur = new Map(); let j = 0;   // valeur : altitude qui passerait par-dessus le relief
    for (const q of Q) { let n = 0; for (const x of q.L) n = Math.max(n, el[j++] * 3.281 + 200 + x.s * 6076 / fin); if (n > q.ft) mur.set(q.k, n); }
    b.mur = mur;
  }
  // après le calcul d'une étape : lectures de relief en plus ; un échec réseau laisse les anciennes listes, dites « en ligne droite »
  const complete = (b) => Promise.all([replis(b), murs(b)].map((p) => p.catch((e) => console.warn('relief autour de la route', e))));

  Object.assign(PV, { accesAltiport, ajusteSecu, ALTIPORTS, cleMur, complete, FREQ_MONTAGNE, montagneAlerts, oxygene, parcsDe, perteAlti, perteDe, replis });
})();
