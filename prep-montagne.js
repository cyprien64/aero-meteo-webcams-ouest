/* Préparation de vol — règles et calculs propres à la montagne : hauteur de nuit, altimètre par temps froid, parcs et réserves, altiports, oxygène,
 * terrains de repli et plané au-dessus du relief. Chargé après prep-securite.js (extras.js) ; ce qui vit ailleurs s'appelle par PV.nom. */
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
    LFKX: { n: 'Méribel', ft: 5639, L: 406, l: 15 }, LFIP: { n: 'Peyresourde', ft: 5193, L: 470, l: 20 }, LFJD: { n: 'Corlier', ft: 2762, L: 350, l: 40 }, LFJE: { n: 'La Motte-Chalancon', ft: 2887, L: 534, l: 31 },
  };
  // aérodromes dont la VAC réserve l'accès aux avions : qualification montagne, ou l'autre condition écrite ici (relevé sur les 414 VAC, cycle de décembre 2026)
  const INSTR = 'avoir été reconnu apte à utiliser ce terrain par un instructeur';
  const ACCES = {
    LFMG: ['Montagne Noire', 'une autorisation de site'], LFYS: ['Sainte-Léocadie', '200 h de vol et une reconnaissance avec un instructeur basé ; dans tous les cas, autorisation d\'atterrir du chef de centre'],
    LFNQ: ['La Quillane', '100 h de vol et le terrain utilisé ou reconnu récemment ; terrain réservé aux avions basés ici, à Perpignan, Sainte-Léocadie ou Puivert, et aux seuls basés du 31 octobre au 31 mai'],
    LFGX: ['Champagnole', 'être basé, ou plus de 250 h de commandant de bord avec une permission et une reconnaissance'], LFHL: ['Langogne', 'pistes 04 et 22 : être basé, ou reconnaissance avec un instructeur et atterrissage dans les 12 mois'],
    LFJF: ['Aubenasson', `${INSTR} ; autorisation de l'exploitant dans tous les cas`], LFKA: ['Albertville', INSTR], LFKD: ['Sollières', 'être basé ici ou à côté et autorisé par un instructeur'], LFKE: ['Saint-Jean-en-Royans', INSTR], LFKH: ['Saint-Jean-d\'Avelanne', INSTR],
    LFNJ: ['Aspres-sur-Buëch', 'être basé ici ou à côté'], LFTN: ['La Grand\'Combe', 'être basé ici ou à côté'], LFTM: ['Serres', 'être basé'],
  };
  // accès : qualification montagne, ou autorisation propre à cet altiport (arrêté du 21/06/2019, AIP AD 1.1.1.7)
  const accesAltiport = (id, p) => !(ALTIPORTS[id] || ACCES[id]) || !!(p && (p.mont || String(p.altip || '').toUpperCase().split(/[\s,;]+/).includes(id)));
  console.assert(accesAltiport('LFBP', {}) && !accesAltiport('LFIP', {}) && accesAltiport('LFIP', { mont: true }) && accesAltiport('LFIP', { altip: 'lflj, lfip' }) && !accesAltiport('LFLJ', { altip: 'LFIP' }) && !accesAltiport('LFIP', null) && !accesAltiport('LFMG', {}) && accesAltiport('LFMG', { mont: true }), 'accès altiport');
  function altiportAlerts(b) {
    const p = PV.pilotOf(b.f.pil), al = [];
    for (const [id, quoi] of [[b.f.dep, 'départ'], [b.f.arr, 'arrivée'], [b.f.alt, 'dégagement']]) {
      const a = ALTIPORTS[id], c = ACCES[id];
      if (c) al.push(accesAltiport(id, p) ? `${id} ${c[0]} (${quoi}) : accès réservé par la VAC (qualification montagne ou ${c[1]}). Vérifie que tu remplis toujours la condition.` : `⛔ ${id} ${c[0]} (${quoi}) : la VAC demande la qualification montagne, ou ${c[1]}. Rien n'est indiqué dans ton profil : lis la VAC, puis ajoute ${id} aux terrains autorisés dans « Moi » si tu remplis la condition.`);
      if (!a) continue;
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
  const stationsAlti = (b) => [b.depInfo, b.arrInfo].filter((t) => t && t.elev != null).map((t) => { const at = t.m && t.m.obsTime ? t.m.obsTime * 1e3 : NaN; return { T: t.tempIsa ? null : t.temp ?? null, elev: +t.elev, q: t.m && t.m.altim && Math.abs(+t.when - at) < 3 * 36e5 ? Math.round(t.m.altim) : null }; });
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

  // ---------- au-dessus du FL 115 : la LTA est de classe D en France, sauf au-dessus des massifs où elle est de classe E jusqu'à un plafond (AIP ENR 1.4 § 3 et ENR 2.1.2, data/lta.json)
  // MARGE : l'altitude prévue est au QNH ; par pression basse, l'avion est à un niveau plus haut (500 ft couvrent jusqu'à 995 hPa environ)
  const LTA = 11500, MARGE = 500; let parties = null;
  // P : points de la route [{ along, p, alt, sol (ft) }] ; E : parties de classe E, null si la liste n'est pas lue (tout compte alors en D). Rend { d, e } : distances en classe D et E
  function ltaDe(P, E, dedans = inPoly) {
    const r = { d: [], e: [] };
    for (const x of P) { if (x.alt <= Math.max(LTA, (x.sol || 0) + 3000) - MARGE) continue; const haut = Math.max(0, ...(E || []).filter(([, , q]) => dedans(x.p, q)).map(([, fl]) => fl)); (haut * 100 - MARGE > x.alt ? r.e : r.d).push(x.along); }
    return r;
  }
  console.assert((() => { const E = [['Massif', 125, 1]], f = (alt, sol, l = E) => { const x = ltaDe([{ along: 7, p: 0, alt, sol }], l, () => true); return `${x.d}|${x.e}`; }; return f(11000, 0) === '|' && f(11900, 0) === '|7' && f(12000, 0) === '7|' && f(11400, 0) === '|7' && f(12400, 0) === '7|' && f(12000, 10000) === '|' && f(12000, 0, null) === '7|' && f(12000, 0, []) === '7|'; })(), 'LTA');
  async function lta(b) {
    b.lta = null; if (Math.max(...b.legs.map((l) => ftDe(b, l))) <= LTA - MARGE) return;
    if (!parties) try { const q = await fetch('data/lta.json'); if (!q.ok) throw new Error(q.status); parties = (await q.json()).data; } catch (e) { console.warn('LTA', e.message); }
    const V = b.profile || []; b.lta = { ...ltaDe(PV.routeSamples(b, 1).filter((x) => !window.FRANCE || PV.inFrance(x.p)).map((x) => ({ along: x.along, p: x.p, alt: PV.altiPrevue(b, x.along), sol: V.length ? V.reduce((m, q) => (Math.abs(q.along - x.along) < Math.abs(m.along - x.along) ? q : m)).ft : 0 })), parties), lu: !!parties };
  }
  function ltaAlerts(b) {
    const l = b.lta; if (!l) return []; const ou = (L) => (L.length > 1 ? `de ${Math.round(L[0])} à ${Math.round(L[L.length - 1])} NM du départ` : `à ${Math.round(L[0])} NM du départ`);
    return [l.d.length && `Au-dessus du FL 115, à 500 ft près selon la pression, espace de classe D (LTA), ${ou(l.d)} : radio et autorisation du contrôle obligatoires avant d'entrer. Reste sous le FL 115, ou demande.${l.lu ? '' : ' Exceptions des massifs non lues.'}`, l.e.length && `Au-dessus du FL 115, à 500 ft près selon la pression, espace de classe E au-dessus du massif (LTA), ${ou(l.e)} : pas d'autorisation, mais visibilité de 8 km, et 1500 m et 1000 ft hors des nuages. TMA et zones restent à respecter.`].filter(Boolean);
  }

  function montagneAlerts(b) {
    const al = [...parcsAlerts(b), ...ltaAlerts(b), ...altiportAlerts(b), ...oxyAlerts(b)], N = b.legs.filter((l) => l.safe && l.safe.nuit), bas = N.filter((l) => ftDe(b, l) < l.safe.terrain + l.safe.marge);
    if (bas.length) al.unshift(`⛔ Vol de nuit trop bas : ${bas.map((l) => `${l.from}-${l.to} (il faut ${cent(l.safe.terrain + l.safe.marge)} ft, prévu ${ftDe(b, l)} ft)`).join(', ')}. De nuit, hors du voisinage d'un aérodrome : 2000 ft au-dessus de l'obstacle le plus haut à 8 km à la ronde en région accidentée ou montagneuse, 1500 ft ailleurs (FRA.5005).`);
    if (N.length) al.push('Hauteur de nuit calculée sur le relief seul : ajoute les pylônes et antennes lus sur la carte.');
    const p = Math.max(0, ...b.legs.map((l) => (l.safe && l.safe.perte) || 0));
    if (p >= 100) al.push(`Altimètre : au-dessus du relief, l'avion peut être jusqu'à ${Math.round(p / 10) * 10} ft plus bas que l'altitude affichée (air froid ou pression basse). Les altitudes de sécurité en tiennent compte.`);
    if (b.mountain && Math.max(...b.legs.map((l) => ftDe(b, l))) > 5000 && stationsAlti(b).every((s) => s.T == null)) al.push('Température inconnue : la correction d\'altimètre par temps froid n\'est pas comptée. Par temps froid, vole plus haut que les altitudes de sécurité affichées, et recalcule avec un METAR.');
    if (b.mountain && Math.max(...b.legs.map((l) => ftDe(b, l))) > 5000 && stationsAlti(b).every((s) => s.q == null)) al.push('QNH inconnu à l\'heure du vol : en niveau de vol, l\'avion est environ 28 ft plus bas par hPa sous 1013. À recalculer avec le METAR du départ.');
    return al;
  }

  // ---------- relief entre deux points : le plus haut (ft) sur la ligne droite, jusqu'à 0,3 NM du terrain
  const PAS = .2;
  const ligne = (p, q) => { const d = distNm(p, q), tc = bearing(p, q), n = Math.floor(Math.max(0, d - .3) / PAS); return Array.from({ length: n }, (_, k) => ({ p: destPt(p, tc, (k + 1) * PAS), s: (k + 1) * PAS })); };
  // terrains de repli d'un point haut : d'abord ceux qu'on rejoint tout droit en palier, 500 ft au-dessus du relief, altimètre corrigé
  async function replis(b, lit = tuilesAlt) {
    for (const m of (b.mountain && b.mountain.legs) || []) {
      const C = m.cand || []; if (!C.length) continue;
      const L = C.map((c) => ligne(m.hi.p, [+c.a.la, +c.a.lo])), el = await lit(L.flat().map((x) => x.p), 1); let j = 0;
      C.forEach((c, i) => { c.crete = Math.round(L[i].reduce((s) => Math.max(s, el[j++]), 0) * 3.281); c.libre = c.crete + 500 + (c.crete >= 3000 ? perteDe(b, c.crete + 500) : 0) <= ftDe(b, m.lg); });
      m.valley = C.filter((c) => c.libre).slice(0, 3); m.derriere = C.filter((c) => !c.libre).slice(0, 2); m.verifie = true;
    }
  }
  // plané : altitude qu'il faut pour passer au-dessus du relief jusqu'à chaque terrain ; clé « along|OACI ».
  // lu jusqu'à ESSAI ft au-dessus de la croisière, pour l'altitude essayée avec + / − ; au-delà, un terrain non lu n'est pas compté à portée
  const ESSAI = 2000;
  const cleMur = (x, a) => `${x.along.toFixed(2)}|${a.icao}`;
  async function murs(b, lit = tuilesAlt) {
    const fin = b.f.T.glide || 9, Q = [];
    if (!(b.profile || []).some((p) => p.ft >= 2000)) return;
    for (const x of PV.routeSamples(b, 1)) for (const a of A.APTS || []) {
      const ft = ftDe(b, x.lg), d = a.la == null ? 99 : distNm(x.p, [+a.la, +a.lo]);
      if (d <= 40 && PV.planeVers(ft + ESSAI, +a.elev || 0, d, fin).ok) Q.push({ k: cleMur(x, a), L: ligne(x.p, [+a.la, +a.lo]) });
    }
    const el = await lit(Q.flatMap((q) => q.L.map((x) => x.p)), 0), mur = new Map(); let j = 0;
    for (const q of Q) { let n = 0; for (const x of q.L) n = Math.max(n, el[j++] * 3.281 + 200 + x.s * 6076 / fin); mur.set(q.k, n); }
    b.mur = mur;
  }
  // après le calcul d'une étape : lectures de relief en plus ; un échec réseau laisse les anciennes listes, dites « en ligne droite »
  const complete = (b) => Promise.all([replis(b), murs(b), lta(b)].map((p) => p.catch((e) => console.warn('relief autour de la route', e))));

  Object.assign(PV, { ACCES, accesAltiport, ajusteSecu, ALTIPORTS, cleMur, complete, FREQ_MONTAGNE, ligneRelief: ligne, montagneAlerts, oxygene, parcsDe, perteAlti, perteDe, replis });
  console.assert((() => { const apt = { icao: 'T', la: 43, lo: .1, elev: 500 }, A0 = A.APTS, b = { f: { ft: 5000, T: { glide: 9 } }, legs: [{ a: [43, 0], b: [43, .01], tc: 90, dist: .44 }], totDist: .44 };
    const x = PV.routeSamples(b, 1).map((q) => cleMur(q, apt)), trou = (ft, v) => { A.APTS = [apt]; b.f.ft = ft; b.mur = v == null ? new Map() : new Map(x.map((k) => [k, v])); try { return PV.glideGaps(b).length; } finally { A.APTS = A0; } };
    return !trou(5000, 4000) && trou(3900, 4000) === 1 && trou(5000, null) === 1; })(), 'plané : relief relu à l\'altitude essayée, terrain non lu');
})();
