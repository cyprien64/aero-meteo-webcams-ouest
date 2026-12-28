/* « Mon avion » : les chiffres que le pilote recopie de son manuel de vol, gardés sur son appareil (aww.prep2.avions),
   ajoutés aux avions du club (data/aircraft.js) sous la même forme. Lu avec la préparation, avant prepavol.js ; formulaire : redesign/avion.js.
   Un chiffre absent reste absent : centrage « non calculé », distances « non disponibles ». */
(function () {
  const TY = window.AIRCRAFT_TYPES, F = window.AIRCRAFT, CLE = 'aww.prep2.avions'; if (!TY || !F) return;
  const FLOTTE = F.slice(), CLUB = F.map((a) => a.reg), LIGNES = 5, REGIMES = 3;
  const CARBU = { essence: ['Essence : 100LL, UL91, SP98 (0,72 kg/L)', 'Essence (0,72)', 0.72], jet: ['Jet A1 (0,84 kg/L)', 'Jet A1 (0,84)', 0.84] };
  // [nom, libellé, unité, minimum, maximum, obligatoire]
  const BLOCS = [
    ['Masses', '', [['places', 'Places', '', 1, 6, 1], ['vide', 'Masse à vide', 'kg', 100, 4000, 1], ['mtow', 'Masse maximale au décollage', 'kg', 200, 5700, 1]]],
    ['Bras de levier', 'En mètres, depuis la référence du manuel (1 pouce = 0,0254 m). S\'il en manque un, le centrage reste « non calculé ».',
      [['bVide', 'Avion vide', 'm', -10, 15], ['bPilote', 'Pilote', 'm', -10, 15], ['bAvant', 'Passager avant', 'm', -10, 15], ['bArriere', 'Passagers arrière', 'm', -10, 15], ['bBagages', 'Bagages', 'm', -10, 15]]],
    ['Carburant', 'Litres utilisables.', [['cap', 'Réservoir principal', 'L', 10, 1000, 1], ['bCap', 'Son bras de levier', 'm', -10, 15], ['cap2', 'Réservoir supplémentaire', 'L', 5, 1000], ['bCap2', 'Son bras de levier', 'm', -10, 15]]],
    ['Montée', 'En plus de la croisière, pour la première branche. Le log du club compte 2 min et 4 L pour un DR400.', [['mMin', 'Temps en plus', 'min', 0, 30, 1], ['mL', 'Carburant en plus', 'L', 0, 60, 1]]],
    ['Distances de passage des 15 m', 'La distance totale jusqu\'à 15 m de haut (50 ft), pas le roulement. À la masse maximale, au niveau de la mer, à 15 °C, sans vent. Le site majore ensuite selon l\'altitude, la chaleur et l\'herbe (coefficients de l\'UK CAA) et ne raccourcit jamais. Vide = non calculées.',
      [['dDur', 'Décollage, piste en dur', 'm', 50, 3000], ['dHerbe', 'Décollage, herbe sèche', 'm', 50, 4000], ['aDur', 'Atterrissage, piste en dur', 'm', 50, 3000], ['aHerbe', 'Atterrissage, herbe sèche', 'm', 50, 4000]]],
    ['Vitesses et divers', 'Facultatif. Sans vent traversier démontré ni limite personnelle, le site te prévient dès 10 kt de travers.', [['VSO', 'VSO', 'kt', 15, 120], ['VR', 'VR', 'kt', 20, 150], ['Vx', 'Vx', 'kt', 20, 200], ['Vy', 'Vy', 'kt', 20, 200], ['V finesse max', 'Vitesse de finesse max', 'kt', 20, 200], ['VFE', 'VFE', 'kt', 30, 250], ['VNO', 'VNO', 'kt', 40, 350], ['VNE', 'VNE', 'kt', 50, 400], ['Vapp', 'Vitesse d\'approche', 'kt', 25, 150],
      ['Vw 90° max', 'Vent traversier démontré', 'kt', 3, 50], ['finesse', 'Finesse moteur coupé', '', 3, 60], ['prix', 'Prix de l\'heure', '€', 1, 3000]]],
  ];
  const VITESSES = ['VSO', 'VR', 'Vx', 'Vy', 'V finesse max', 'VFE', 'VNO', 'VNE', 'Vapp', 'Vw 90° max'];
  const nb = (x) => { const t = String(x ?? '').trim().replace(',', '.'); return t === '' ? null : /^-?\d+(\.\d+)?$/.test(t) ? +t : NaN; };
  const mot = (x, n) => String(x ?? '').replace(/[<>&"\\]/g, '').trim().slice(0, n);

  // tableau de distances à partir d'un seul chiffre du manuel : +10 % par 1000 ft et par 10 °C au décollage, +5 % à l'atterrissage (UK CAA, Safety Sense 9),
  // vent arrière +5 % par kt comme les avions du club ; aucun gain pour le vent de face, le froid ou une masse plus faible
  function distances(quoi, dur, herbe, pas, coefHerbe, mtow) {
    if (dur == null) return null;
    const rows = {}; for (let ft = 0; ft <= 10000; ft += 2000) rows[ft] = [0, 10, 20, 30].map((c) => { const d = dur * pas ** (ft / 1000 + c / 10); return [15 - 2 * ft / 1000 + c, d, d]; });
    return { hard: dur, grass: herbe, note: `${quoi}, chiffre saisi par le pilote (passage 15 m, masse max, niveau de la mer, 15 °C, sans vent)`, estime: true,
      table: { m: [mtow, mtow - 100], grass: herbe ? herbe / dur : coefHerbe, tail: 0.05, wind: [[0, 1], [30, 1]], rows } };
  }

  // s : la saisie (textes du formulaire). Rend les erreurs, ou l'avion et son type comme dans data/aircraft.js
  function fiche(s, garde) {
    const err = [], v = {}; if (!s || typeof s !== 'object') return { err: ['saisie illisible'] };
    const lu = (nom, lib, u, min, max, oblig) => {
      const x = nb(s[nom]); v[nom] = null;
      if (x === null) { if (oblig) err.push(`${lib} : à remplir`); } else if (!(x >= min && x <= max)) err.push(`${lib} : entre ${min} et ${max} ${u}`.trim()); else v[nom] = x;
    };
    const reg = mot(s.reg, 20).toUpperCase(), label = mot(s.label, 40);
    if (!/^(?=.*[A-Z])[A-Z0-9][A-Z0-9-]{1,9}$/.test(reg)) err.push('Immatriculation : lettres, chiffres et tiret'); else if (!garde && CLUB.includes(reg)) err.push(`${reg} est déjà un avion du club`);
    if (!label) err.push('Modèle : à remplir');
    BLOCS.forEach(([, , L]) => L.forEach((c) => lu(...c)));
    if (v.vide != null && v.mtow != null && v.vide >= v.mtow) err.push('La masse à vide doit être plus petite que la masse maximale');
    [['dDur', 'dHerbe', 'Décollage'], ['aDur', 'aHerbe', 'Atterrissage']].forEach(([d, h, l]) => { if (v[h] != null && (v[d] == null || v[h] < v[d])) err.push(`${l} : la distance sur herbe demande une distance en dur, plus courte`); });
    if ((v.bCap2 != null) && v.cap2 == null) err.push('Réservoir supplémentaire : litres à remplir');
    // régimes : nom, vitesse propre, consommation
    const regimes = [];
    for (let i = 0; i < REGIMES; i++) {
      const n = mot(s[`r${i}n`], 40); if (!n && nb(s[`r${i}v`]) === null && nb(s[`r${i}c`]) === null) continue;
      lu(`r${i}v`, `Régime ${i + 1}, vitesse`, 'kt', 30, 300, 1); lu(`r${i}c`, `Régime ${i + 1}, consommation`, 'L/h', 3, 200, 1);
      regimes.push({ name: n || `Croisière ${i + 1}`, tas: v[`r${i}v`], ff: v[`r${i}c`] });
    }
    if (!regimes.length) err.push('Croisière : au moins un régime');
    // enveloppe : une ligne par masse, limite avant et limite arrière
    const E = [];
    for (let i = 0; i < LIGNES; i++) {
      if (['m', 'a', 'r'].every((k) => nb(s[`e${i}${k}`]) === null)) continue;
      lu(`e${i}m`, `Enveloppe ${i + 1}, masse`, 'kg', 100, 5700, 1); lu(`e${i}a`, `Enveloppe ${i + 1}, limite avant`, 'm', -10, 15, 1); lu(`e${i}r`, `Enveloppe ${i + 1}, limite arrière`, 'm', -10, 15, 1);
      E.push([v[`e${i}m`], v[`e${i}a`], v[`e${i}r`]]);
    }
    if (E.length && !err.length) {
      E.sort((x, y) => x[0] - y[0]);
      if (E.some((x) => x[1] >= x[2])) err.push('Enveloppe : la limite avant doit être plus petite que la limite arrière');
      if (E.some((x, i) => i && x[0] === E[i - 1][0])) err.push('Enveloppe : deux lignes ont la même masse');
      if (E[E.length - 1][0] !== v.mtow) err.push(`Enveloppe : la ligne la plus lourde doit être à la masse maximale (${v.mtow} kg)`);
    }
    if (err.length) return { err };
    // chiffres possibles mais improbables (gallons, livres, pouces, virgule mal placée) : le formulaire demande une confirmation
    const doute = [], R = regimes[0], bras = [v.bArriere, v.bBagages].filter((x) => x != null);
    if (v.mtow / v.places > 500) doute.push(`Masse maximale de ${v.mtow} kg pour ${v.places} place(s) : des livres ?`);
    if (v.vide < .4 * v.mtow || v.vide > .85 * v.mtow) doute.push(`Masse à vide de ${v.vide} kg pour ${v.mtow} kg au maximum`);
    regimes.forEach((r) => { if (r.ff < v.mtow / 80) doute.push(`${r.name} : ${r.ff} L/h, très peu pour ${v.mtow} kg : des gallons ?`); if (r.tas > 150) doute.push(`${r.name} : ${r.tas} kt : des km/h ?`); });
    if (v.cap / R.ff < 2) doute.push(`Réservoir de ${v.cap} L : moins de 2 h de vol : des gallons ?`);
    if (!v.mMin || !v.mL) doute.push('Montée sans temps ou sans carburant en plus');
    if (v.bPilote != null && bras.some((x) => x < v.bPilote)) doute.push('Passagers arrière ou bagages placés devant le pilote');
    if (E.length && [v.bVide, v.bPilote, v.bCap].every((x) => x != null)) {   // vol le plus courant : le pilote seul, moitié du carburant
      const ess = v.cap / 2 * (CARBU[s.carbu] || CARBU.essence)[2], m = v.vide + 80 + ess, cg = (v.vide * v.bVide + 80 * v.bPilote + ess * v.bCap) / m, i = E.findIndex((x) => x[0] >= m), b = E[i < 0 ? E.length - 1 : i], a = i > 0 ? E[i - 1] : b, k = b === a ? 0 : (m - a[0]) / (b[0] - a[0]);
      if (cg < a[1] + k * (b[1] - a[1]) || cg > a[2] + k * (b[2] - a[2])) doute.push(`Pilote seul et moitié du carburant : centrage de ${cg.toFixed(3).replace('.', ',')} m, hors de ton enveloppe`);
    }
    // sous la ligne la plus légère, ses limites descendent jusqu'à 0 kg, comme les fiches du club ; un point aligné ne sert à rien
    const tour = E.length ? [[E[0][1], 0], ...E.map((x) => [x[1], x[0]]), ...E.slice().reverse().map((x) => [x[2], x[0]]), [E[0][2], 0]] : null;
    const env = tour && tour.filter((p, i) => { const a = tour[i - 1], b = tour[i + 1]; return !a || !b || Math.abs((p[0] - a[0]) * (b[1] - a[1]) - (p[1] - a[1]) * (b[0] - a[0])) > 1e-9; });
    const carbu = CARBU[s.carbu] || CARBU.essence, tanks = [{ name: 'Réservoir principal', cap: v.cap, arm: v.bCap }]; if (v.cap2 != null) tanks.push({ name: 'Réservoir supplémentaire', cap: v.cap2, arm: v.bCap2 });
    const T = {
      label, perso: true, seats: v.places, fuel: { name: carbu[1], density: carbu[2], tanks }, mtow: v.mtow, arms: { pilot: v.bPilote, copilot: v.bAvant, pax: v.bArriere, bag: v.bBagages }, envelope: env,
      regimes, defaultRegime: 0, climb: { extraMin: v.mMin, extraFuel: v.mL }, speeds: Object.fromEntries(VITESSES.filter((k) => v[k] != null).map((k) => [k, v[k]])),
      takeoff: distances('Décollage', v.dDur, v.dHerbe, 1.1, 1.2, v.mtow), landing: distances('Atterrissage', v.aDur, v.aHerbe, 1.05, 1.15, v.mtow), minPerLitre: Math.round(600 / regimes[0].ff) / 10, sheet: 'F-XXXX', source: 'chiffres saisis par le pilote sur cet appareil',
    };
    if (v.finesse != null) T.glide = v.finesse;
    const ac = { reg, type: `perso ${reg}`, empty: v.vide, arm: v.bVide, perso: true }; if (v.prix != null) ac.price = v.prix;
    return { err, doute, ac, T };
  }
  const essai = { reg: 'f-abcd', label: 'Essai <b>', places: '4', vide: '600', mtow: '1000', bVide: '0,35', bPilote: '0.4', cap: '100', bCap: '1,1', mMin: '2', mL: '4', dDur: '500', aDur: '400', r0n: '', r0v: '100', r0c: '25', e0m: '1000', e0a: '0,4', e0r: '0,5', e1m: '800', e1a: '0,2', e1r: '0,5' };
  console.assert((() => { const r = fiche(essai), T = r.T, louche = (o) => fiche({ ...essai, ...o }).doute.length, sans = (o) => fiche({ ...essai, ...o }).err; return !r.err.length && !r.doute.length && louche({ r0c: '8' }) === 1 && louche({ mtow: '2300', vide: '1400', e0m: '2300' }) >= 1 && louche({ bBagages: '0,241' }) === 1 && louche({ bVide: '0,9' }) === 1 && louche({ mL: '0' }) === 1 && r.ac.reg === 'F-ABCD' && r.ac.arm === 0.35 && T.label === 'Essai b' && T.arms.bag === null && T.minPerLitre === 2.4
    && JSON.stringify(T.envelope) === '[[0.2,0],[0.2,800],[0.4,1000],[0.5,1000],[0.5,0]]' && Math.round(T.takeoff.table.rows[2000][1][1]) === 666 && Math.round(T.landing.table.rows[0][2][1]) === 441 && T.takeoff.table.grass === 1.2
    && fiche({ ...essai, dDur: '' }).T.takeoff === null && sans({ reg: CLUB[0] }).length === 1 && sans({ vide: '1200' }).length === 1 && sans({ mL: '' }).length === 1 && sans({ bPilote: '40' }).length === 1 && sans({ e0m: '950' }).length === 1 && sans({ r0v: 'x' }).length === 1 && sans({ e1r: '' }).length === 1 && sans({ dHerbe: '400' }).length === 1; })(), 'mes avions : fiche');

  const lit = () => { try { const o = JSON.parse(localStorage.getItem(CLE)); return o && typeof o === 'object' && !Array.isArray(o) ? o : {}; } catch { return {}; } };
  // les avions du pilote rejoignent la liste du club (même tableau : les écrans déjà ouverts la voient) ; une fiche illisible n'entre pas
  function applique() {   // immatriculation entrée depuis dans la flotte du club : la fiche du pilote gagne, elle porte ses propres chiffres
    F.splice(0, F.length, ...FLOTTE);
    Object.values(lit()).forEach((s) => { const r = fiche(s, true); if (r.err.length) return; const i = F.findIndex((a) => a.reg === r.ac.reg); TY[r.ac.type] = r.T; if (i < 0) F.push(r.ac); else F[i] = r.ac; });
  }
  // change la fiche « avant » (son immatriculation, si elle existait) ; s absent : la retire. Rend false si l'appareil refuse d'écrire
  function garde(s, avant) {
    const o = lit(), reg = s && fiche(s).ac.reg; if (avant) delete o[avant]; if (s) o[reg] = { ...s, reg };
    try { localStorage.setItem(CLE, JSON.stringify(o)); if (s) localStorage.removeItem(`aww.prep2.arms.${reg}`); } catch { return false; }   // la fiche remplace les bras de levier corrigés dans Préparer
    applique(); return true;
  }
  applique();
  window.AWW_AVIONS = { BLOCS, CARBU, LIGNES, REGIMES, fiche, lit, garde, applique };
})();
