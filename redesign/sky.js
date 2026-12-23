/* Ciel de fond (refonte #80, arborescence partie 3.8) : fonction pure, sans DOM ni réseau. Pas encore chargée par la page : la structure (shell.js) l'appellera.
   skyOf({ sources, night, personalWind }) → { sky, night, from }
   - sources : [{ label: 'METAR LFBP 16:50Z', raw?: message brut (METAR ou TAF, tendance comprise), cat?: 'VFR'|'MVFR'|'IFR'|'LIFR', route?: 0 favorable | 1 marginale | 2 défavorable, missing?: true }]
     L'appelant met missing: true pour une source attendue mais absente ou trop vieille (METAR > 90 min, TAF périmé, collecte échouée, météo de route non calculée).
     Une source qui n'est pas publiée (terrain sans TAF, collecte réussie) n'est pas passée du tout.
   - sky : 'orage' | 'neige' | 'pluie' | 'brume' | 'couvert' | 'nuages' | 'clair' | 'neutre' (8 ciels, chacun de jour ou de nuit selon night)
   - from : label de la source qui décide (la pire), null pour un ciel neutre. */
(function (root) {
  const ORDER = ['orage', 'neige', 'pluie', 'brume', 'couvert', 'nuages', 'clair'];   // du plus gênant au moins gênant
  const BAD = ORDER.indexOf('couvert');   // « mauvaise » source (partie 3.8, point 4) : couvert ou pire
  // une source lue dans son message brut (remarques RMK ignorées) : pire ciel, ciel annoncé dégagé, temps présent ou prévu, vent le plus fort, capteur en panne
  function readRaw(raw) {
    const toks = String(raw || '').split(/\s+RMK\s/)[0].trim().split(/\s+/).filter(Boolean);
    const r = { sky: 'nuages', clearTok: false, cloud: false, wx: false, broken: false, wind: 0 };
    const worse = (s) => { if (ORDER.indexOf(s) < ORDER.indexOf(r.sky)) r.sky = s; };
    for (const t of toks) {
      const w = t.match(/^(?:VRB|\d{3})(\d{2,3})(?:G(\d{2,3}))?KT$/); if (w) { r.wind = Math.max(r.wind, +(w[2] || w[1])); continue; }
      if (/^(CAVOK|SKC|NSC)$/.test(t)) { r.clearTok = true; continue; }
      if (/(CB|TCU)$/.test(t) && /^(FEW|SCT|BKN|OVC|VV|\/{3})/.test(t)) { r.wx = true; worse('orage'); continue; }   // nuage d'orage, même hauteur inconnue (///CB)
      if (/^\/{2,}$/.test(t)) { r.broken = true; continue; }   // capteur en panne
      if (/^[+-]?(VC|RE)?TS[A-Z]*$/.test(t) || t === 'VCSH') { r.wx = true; worse('orage'); continue; }
      if (/^[+-]?(RE)?(SH|FZ|BL|DR)?(DZ|RA|SN|SG|PL|GR|GS|UP)+$/.test(t)) { r.wx = true; worse(/SN|SG|PL/.test(t.replace(/^[+-]?(RE)?(SH|FZ|BL|DR)?/, '')) ? 'neige' : 'pluie'); continue; }
      if (/^(VC|MI|BC|PR|DR|BL)?(BR|FG|FU|HZ|DU|SA|PO|SS|DS)$/.test(t) || /^VV(\d{3}|\/{3})$/.test(t)) { r.wx = true; worse('brume'); continue; }
      if (/^(BKN|OVC)(\d{3}|\/{3})/.test(t)) { r.cloud = true; worse('couvert'); continue; }
      if (/^(FEW|SCT)(\d{3}|\/{3})/.test(t)) r.cloud = true;   // nuages annoncés, même en tendance : pas de ciel clair
    }
    return r;
  }
  function skyOf({ sources = [], night = false, personalWind = null } = {}) {
    const neutral = { sky: 'neutre', night: !!night, from: null };
    if (!sources.length) return neutral;
    let worst = null, missing = false, clear = true;
    const take = (sky, label) => { if (!worst || ORDER.indexOf(sky) < ORDER.indexOf(worst.sky)) worst = { sky, label }; };
    for (const s of sources) {
      if (s.missing) { missing = true; continue; }
      if (s.raw != null) {
        const r = readRaw(s.raw);
        if (r.broken && r.sky === 'nuages' && !r.clearTok) { missing = true; continue; }   // rien d'utilisable : source manquante
        let sky = r.sky;
        if (/^(MVFR|IFR|LIFR)$/.test(s.cat || '') && ORDER.indexOf(sky) > BAD) sky = 'couvert';   // catégorie basse sans autre cause visible
        const lim = Math.min(25, personalWind || 25);
        if (s.cat !== 'VFR' || !r.clearTok || r.cloud || r.wx || r.broken || r.wind >= lim) clear = false;
        take(sky === 'nuages' && r.clearTok && !r.cloud && !r.wx ? 'clair' : sky, s.label);
      } else if (s.route != null) {
        if (s.route > 0) take('couvert', s.label); else take('clair', s.label);   // modèle : « VFR favorable » peut donner le ciel clair
      } else missing = true;   // source sans contenu lisible
    }
    if (!worst) return neutral;
    const sky = worst.sky === 'clair' && !clear ? 'nuages' : worst.sky;   // le ciel clair se mérite : toutes les sources
    if (missing && ORDER.indexOf(sky) > BAD) return neutral;   // une source manque et les autres sont bonnes
    return { sky, night: !!night, from: worst.label };
  }
  // une vérification par ligne des tableaux de la partie 3.8
  const M = (raw, cat = 'VFR') => ({ label: 'METAR', raw, cat }), S = (...src) => skyOf({ sources: src }).sky;
  console.assert(S(M('LFBP 221650Z 24008KT 9999 TSRA BKN030CB 15/12 Q1012', 'MVFR')) === 'orage' && S(M('LFBP 221650Z 24008KT 9999 VCTS SCT040 15/12 Q1012')) === 'orage'
    && S(M('LFBP 221650Z 24008KT 9999 RETS FEW040 15/12 Q1012')) === 'orage' && S(M('LFBP 221650Z 24008KT 9999 SCT035TCU 15/12 Q1012')) === 'orage'
    && S(M('LFBP 221650Z 24008KT 9999 VCSH SCT040 15/12 Q1012')) === 'orage' && S(M('LFBP 221650Z 24008KT CAVOK 15/12 Q1012'), { label: 'TAF', raw: 'TAF LFBP 221400Z 2215/2315 24010KT CAVOK TEMPO 2218/2222 TSRA SCT030CB', cat: 'VFR' }) === 'orage', 'ciel : orage (TS, VCTS, RETS, TCU, VCSH, orage prévu)');
  console.assert(S(M('LFBP 221650Z 36010KT 3000 -SN BKN010 01/M01 Q1020', 'MVFR')) === 'neige' && S(M('LFBP 221650Z 24008KT 8000 -RA BKN025 12/10 Q1010')) === 'pluie'
    && S(M('LFBP 221650Z 24008KT 8000 -RA BKN025 12/10 Q1010'), M('LFBP 221650Z 36010KT 3000 -SN OVC010 01/M01 Q1020', 'IFR')) === 'neige', 'ciel : neige, puis pluie');
  console.assert(S(M('LFBP 221650Z 00000KT 2000 BR NSC 08/07 Q1025', 'MVFR')) === 'brume' && S(M('LFBP 221650Z 00000KT 0200 FG VV001 05/05 Q1025', 'LIFR')) === 'brume', 'ciel : brume (BR, FG, VV)');
  console.assert(S(M('LFBP 221650Z 24008KT 9999 BKN020 12/08 Q1015')) === 'couvert' && S({ label: 'route', route: 1 }) === 'couvert' && S({ label: 'route', route: 2 }) === 'couvert'
    && S(M('LFBP 221650Z 24008KT 3000 NSC 12/08 Q1015', 'MVFR')) === 'couvert', 'ciel : couvert (BKN, route marginale ou défavorable, MVFR sans autre cause)');
  console.assert(S(M('LFBP 221650Z 24008KT 9999 SCT040 12/08 Q1015')) === 'nuages' && S(M('LFBP 221650Z AUTO 24008KT 9999 NCD 12/08 Q1015')) === 'nuages', 'ciel : quelques nuages (SCT ; NCD ne suffit pas pour le ciel clair)');
  console.assert(S(M('LFBP 221650Z 24008KT CAVOK 15/08 Q1020'), { label: 'TAF', raw: 'TAF LFBP 221400Z 2215/2315 24010KT CAVOK', cat: 'VFR' }, { label: 'route', route: 0 }) === 'clair'
    && S(M('LFBP 221650Z 24015G28KT CAVOK 15/08 Q1020')) === 'nuages' && skyOf({ sources: [M('LFBP 221650Z 24018KT CAVOK 15/08 Q1020')], personalWind: 15 }).sky === 'nuages'
    && S(M('LFBP 221650Z 24008KT CAVOK 15/08 Q1020'), { label: 'TAF', raw: 'TAF LFBP 221400Z 2215/2315 24010KT CAVOK BECMG 2220/2222 SCT030', cat: 'VFR' }) === 'nuages'
    && S(M('LFBP 221650Z 24008KT CAVOK 15/08 Q1020', 'MVFR')) === 'couvert', 'ciel : clair seulement si tout est rempli (VFR, CAVOK/SKC/NSC, pas de temps, vent < 25 kt et < minimum personnel)');
  console.assert(S() === 'neutre' && S({ label: 'METAR', missing: true }) === 'neutre' && S(M('LFBP 221650Z AUTO ///// //// // ////// 12/08 Q1015')) === 'neutre'
    && S({ label: 'METAR', missing: true }, M('LFBP 221650Z 24008KT 9999 -RA BKN020 12/08 Q1015')) === 'pluie' && S({ label: 'TAF', missing: true }, M('LFBP 221650Z 24008KT CAVOK 15/08 Q1020')) === 'neutre'
    && S({ label: 'TAF', missing: true }, M('LFBP 221650Z 24008KT 9999 SCT040 12/08 Q1015')) === 'neutre'
    && skyOf({ sources: [M('LFBP 221650Z 24008KT CAVOK 15/08 Q1020 RMK TS')], night: true }).sky === 'clair' && skyOf({ night: true }).night === true, 'ciel : donnée manquante → neutre, sauf si une autre source est mauvaise ; remarques RMK ignorées ; nuit transmise');
  root.AWW_sky = { skyOf, readRaw, SKIES: [...ORDER, 'neutre'] };
})(typeof window !== 'undefined' ? window : globalThis);
