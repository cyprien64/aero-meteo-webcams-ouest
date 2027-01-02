/* Cherche l'erreur : une préparation inventée où une seule carte est fausse. Le pilote la trouve, puis le site explique. Trois finesses, qui montent quand on réussit.
   Tout est inventé (terrains, avion, météo) : rien ne vient d'un vrai vol, et c'est écrit en haut. `controle` recalcule chaque carte : un dossier a toujours une erreur, et une seule. */
(function () {
  const A = window.AWW; if (!A) return;
  const { esc, store } = A, CLE = 'cherche', MAXI = 200;
  const deux = (n) => String(n).padStart(2, '0'), hm = (m) => `${Math.floor(m / 60) % 24} h ${deux(m % 60)}`, zu = (m) => `${deux(Math.floor(m / 60) % 24)}:${deux(m % 60)} UTC`, nb = (x) => x.toLocaleString('fr-FR'), duree = (m) => (m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${deux(m % 60)}`), cap = (x) => String(x).padStart(3, '0');

  // ---------- calculs : aucun affichage. Avion d'exercice : 110 kt, 32 L/h, 650 kg à vide, 1 100 kg au plus
  const AV = { vp: 110, conso: 32, vide: 650, maxi: 1100, kgL: .72, roul: 3, res: 16 }, OUV = ['charge', 'carburant', 'route', 'altitude', 'horaires', 'meteo', 'piste', 'notam'];
  const LIEUX = ['Valbourg', 'Montclair', 'Rocheval', 'Hautelande', 'Sablières', 'Pierrefont'], SAISON = [['janvier', 1, 1055], ['mars', 1, 1130], ['juillet', 2, 1290], ['octobre', 2, 1160]];   // mois, heures d'avance sur l'UTC, coucher du soleil (minutes, heure locale) : inventés
  const semi = (rm, ft) => { const k = (ft - 500) / 1000; return Number.isInteger(k) && (k % 2 === 1) === (rm < 180); };
  // un dossier juste, puis une carte faussée. D garde ce qui est affiché ; controle() retrouve la vérité depuis les données de départ
  function dossier(rnd, fam, niv) {
    const e = (a, b, p = 1) => a + Math.floor(rnd() * (Math.floor((b - a) / p) + 1)) * p, un = (L) => L[Math.floor(rnd() * L.length)], est = (f, n) => fam === f && niv === n, [dep, arr, sec] = LIEUX.map((x) => [rnd(), x]).sort((x, y) => x[0] - y[0]).map((x) => x[1]), [mois, u, soleil] = un(SAISON);
    const D = { dep, arr, sec, fam, niv, u, jour: e(3, 26), mois, soleil, nuit: soleil + 30, dist: e(70, 130), rm: un([e(10, 170), e(190, 350)]), vent: un([-1, 1]) * e(10, 22) };
    D.vs = AV.vp + D.vent; D.t = Math.round(D.dist / D.vs * 60); D.trajet = Math.ceil(D.t / 60 * AV.conso); D.deg = e(8, 14); D.besoin = AV.roul + D.trajet + D.deg + AV.res; D.bord = D.besoin + e(12, 30);
    D.pil = e(65, 90); D.pax = e(55, 88); D.arr2 = un([0, e(45, 78)]); D.bag = e(5, 22); D.carb = Math.round(D.bord * AV.kgL); D.masse = AV.vide + D.pil + D.pax + D.arr2 + D.bag + D.carb;
    D.som = e(380, 1100, 10); D.somFt = Math.round(D.som * 3.281 / 10) * 10; D.secu = Math.ceil((D.somFt + 1000) / 100) * 100; D.alt = 3500; while (D.alt < D.secu || !semi(D.rm, D.alt)) D.alt += 1000;
    // heures : arrivée de jour avec plus d'une heure de marge, sauf si c'est l'erreur
    D.hd = fam === 'horaires' && niv !== 2 ? D.nuit + (niv === 1 ? e(12, 40) : e(6, 22)) - D.t : Math.round(e(600, D.nuit - D.t - 75) / 5) * 5; D.ha = D.hd + D.t; D.hdU = D.hd - u * 60; D.haU = D.ha - u * 60; D.nuitDite = D.nuit;
    // piste : vent de face à moins de 30° de l'axe
    const q = e(1, 18), face = e(0, 1), noms = [q, q + 18]; D.pistes = noms.map((x) => deux(x)); D.qfu = D.pistes[face]; D.vd = ((noms[face] * 10 + e(-3, 3) * 10 + 359) % 360) + 1; D.vf = e(8, 16); D.ldg = e(440, 560, 10); D.avec = Math.ceil(D.ldg * 1.43 / 10) * 10; D.lg = D.avec + e(120, 500, 10);
    // TAF et NOTAM : fenêtres en heures UTC, loin de l'arrivée sauf si c'est l'erreur
    const H = Math.floor(D.haU / 60), G = (k, a, b, txt, mal) => ({ k, a, b, txt, mal }); D.taf = [G('base', Math.max(0, H - 4), Math.min(24, H + 6), `${cap(D.vd)}${deux(D.vf)}KT 9999 SCT040`, 0)]; if (H + 4 <= 24) D.taf.push(G('TEMPO', H + 2, H + 4, '4000 SHRA BKN014', 1)); else D.taf.push(G('BECMG', H - 3, H - 2, '9999 FEW045', 0));
    const N = (txt, sur, a, b) => ({ txt, sur, a, b }), P = D.pistes.join('/'); D.notam = [un([N('GRUE 450 FT, 2 NM AU NORD DU TERRAIN', 0), N('TAXIWAY B FERMÉ', 0), N('AVITAILLEMENT 100LL SUR DEMANDE', 0)]), H >= 9 ? N(`RWY ${P} FERMÉE`, 1, H - 6, H - 4) : N(`RWY ${P} FERMÉE`, 1, H + 4, H + 6)];

    if (est('charge', 1)) { const x = AV.maxi + e(20, 70) - D.masse; D.arr2 += x; D.masse += x; }
    if (est('charge', 2)) D.masse -= D.pax;
    if (est('charge', 3)) { const k = Math.round(D.bord * .55); D.masse += k - D.carb; D.carb = k; }
    if (est('carburant', 1)) D.bord = D.besoin - e(4, 9); if (fam === 'carburant' && niv === 1) { D.carb = Math.round(D.bord * AV.kgL); D.masse = AV.vide + D.pil + D.pax + D.arr2 + D.bag + D.carb; }
    if (est('carburant', 2)) D.besoin -= AV.res;
    if (est('carburant', 3)) { const x = Math.ceil(D.dist / (AV.vp + Math.abs(D.vent)) * AV.conso) - (D.vent > 0 ? 6 : 0); D.besoin += x - D.trajet; D.trajet = x; }
    D.tDit = D.t; D.vsDit = D.vs;
    if (est('route', 1)) D.tDit = Math.round(D.t / 2);
    if (est('route', 2)) { D.vsDit = AV.vp - D.vent; D.tDit = Math.round(D.dist / D.vsDit * 60); }
    if (est('route', 3)) { D.dist = Math.round(D.vs * un([1.2, 1.3, 1.4])); D.t = Math.round(D.dist / D.vs * 60); D.tDit = 60 + Math.round((D.dist / D.vs - 1) * 100); }
    if (est('altitude', 1)) { D.alt -= 2000; while (D.alt >= D.secu) D.alt -= 2000; }
    if (est('altitude', 2)) D.alt += 1000;
    if (est('altitude', 3)) { D.somFt = Math.round(D.som * 3 / 10) * 10 - 200; D.secu = Math.ceil((D.somFt + 1000) / 100) * 100; }
    if (est('horaires', 2)) { const k = D.u === 2 ? 1 : 2; D.hdU = D.hd - k * 60; D.haU = D.ha - k * 60; }
    if (est('horaires', 3)) D.nuitDite = D.soleil + 60;
    if (est('meteo', 1)) D.taf = [{ ...D.taf[0], txt: '00000KT 0600 FG VV001', mal: 2 }];
    if (est('meteo', 2)) D.taf = [D.taf[0], G('BECMG', H - 2, H - 1, '1500 BR BKN005', 2)];
    if (est('meteo', 3)) D.taf = [D.taf[0], G('TEMPO', H - 1, H + 2, '3000 TSRA BKN015CB', 2)];
    if (est('piste', 1)) D.qfu = D.pistes[1 - face];
    if (est('piste', 2)) D.lg = D.avec - e(40, 120, 10);
    if (est('piste', 3)) { const v = D.avec; D.avec = Math.ceil(D.ldg * 1.15 / 10) * 10; D.lg = Math.round((D.avec + v) / 20) * 10; }
    if (est('notam', 1)) D.notam[1] = N('TERRAIN FERMÉ', 1, 0, 24);
    if (est('notam', 2)) D.notam[1] = N(`RWY ${P} FERMÉE`, 1, H - 1, H + 2);
    if (est('notam', 3)) D.notam[1] = N(`RWY ${P} FERMÉE`, 1, H - 1, H + 1);   // lu en heure locale, le créneau paraît fini
    return D;
  }
  // les cartes fausses d'un dossier, recalculées depuis les données de départ
  function controle(D) {
    const X = [], t = Math.round(D.dist / (AV.vp + D.vent) * 60), trajet = Math.ceil(t / 60 * AV.conso), somFt = D.som * 3.281, haU = D.hd + t - D.u * 60, ecart = Math.abs(((D.vd - +D.qfu * 10 + 540) % 360) - 180), fin = (g) => g.a * 60 <= haU;
    const masse = AV.vide + D.pil + D.pax + D.arr2 + D.bag + Math.round(D.bord * AV.kgL); if (D.masse !== masse || D.carb !== Math.round(D.bord * AV.kgL) || D.masse > AV.maxi) X.push('charge');
    if (D.trajet !== trajet && D.fam !== 'route' || D.besoin !== AV.roul + D.trajet + D.deg + AV.res || D.bord < D.besoin) X.push('carburant');
    if (D.vsDit !== AV.vp + D.vent || D.tDit !== t) X.push('route');
    if (Math.abs(D.somFt - somFt) > 20 || D.secu < D.somFt + 1000 || D.alt < D.secu || !semi(D.rm, D.alt)) X.push('altitude');
    if (D.haU !== D.ha - D.u * 60 || D.hdU !== D.hd - D.u * 60 || D.nuitDite !== D.soleil + 30 || D.ha > D.soleil + 30) X.push('horaires');
    const etat = D.taf.reduce((v, g) => (g.k === 'base' || (g.k === 'BECMG' && g.b * 60 <= haU) ? g.mal : v), 0); if (etat || D.taf.some((g) => g.k === 'TEMPO' && g.mal && fin(g) && g.b * 60 >= haU)) X.push('meteo');
    if (ecart > 90 || D.avec !== Math.ceil(D.ldg * 1.43 / 10) * 10 || D.lg < D.avec) X.push('piste');
    if (D.notam.some((n) => n.sur && n.a * 60 <= haU && n.b * 60 >= haU)) X.push('notam');
    return X;
  }
  const des = (g) => () => { g = (g * 16807) % 2147483647; return (g - 1) / 2147483646; };   // suite de nombres rejouable, pour les contrôles
  console.assert((() => { for (let g = 1; g <= 20; g++) for (const f of ['', ...OUV]) for (const n of [1, 2, 3]) { const x = controle(dossier(des(g * 7919 + n), f, n)).join(); if (x !== f) { console.error('cherche', g, f, n, x); return false; } } return true; })(), 'cherche l\'erreur : toujours une erreur, et une seule');

  // ce que l'erreur était, avec les vrais chiffres, et la règle à garder
  function explique(D) {
    const t = Math.round(D.dist / (AV.vp + D.vent) * 60), m = AV.vide + D.pil + D.pax + D.arr2 + D.bag + Math.round(D.bord * AV.kgL), N = D.notam[1], T = D.taf[D.taf.length - 1], sens = D.rm < 180 ? 'impair + 500 ft (3 500, 5 500…)' : 'pair + 500 ft (4 500, 6 500…)', arr = `${hm(D.ha)} locale, soit ${zu(D.ha - D.u * 60)}`, rot = ((+D.qfu + 17) % 36) + 1;
    return {
      charge: [[`Le total fait ${nb(m)} kg : ${m - AV.maxi} kg de trop.`, `Il manque le passager avant dans le total. Le vrai total est ${nb(m)} kg.`, `${D.bord} L d'essence pèsent ${Math.round(D.bord * AV.kgL)} kg, pas ${D.carb} : compte 0,72 kg par litre.`], 'Refais l\'addition toi-même, et compare au maximum à chaque passager ajouté.'],
      carburant: [[`Il faut ${D.besoin} L et il y en a ${D.bord} à bord.`, 'La réserve finale n\'est pas dans le total.', `Le trajet dure ${duree(t)} : il consomme ${Math.ceil(t / 60 * AV.conso)} L, pas ${D.trajet}. Le temps ne vient pas de la carte « Route ».`], 'Roulage, trajet avec le vent, dégagement, réserve : les quatre, à chaque fois.'],
      route: [[`${D.dist} NM à ${D.vs} kt font ${duree(t)}.`, `Le vent est ${D.vent < 0 ? 'de face : il se retire' : 'dans le dos : il s\'ajoute'}. Vitesse sol ${AV.vp + D.vent} kt, donc ${duree(t)}.`, `${(D.dist / D.vs).toFixed(1).replace('.', ',')} heure, c'est ${duree(t)}, pas ${duree(D.tDit)} : un dixième d'heure vaut 6 minutes.`], 'À 120 kt, 2 NM par minute : un ordre de grandeur suffit pour voir une erreur.'],
      altitude: [[`${nb(D.alt)} ft est sous l'altitude de sécurité de ${nb(D.secu)} ft.`, `Route ${cap(D.rm)}° : le niveau doit être ${sens}.`, `${nb(D.som)} m font ${nb(Math.round(D.som * 3.281 / 10) * 10)} ft, pas ${nb(D.somFt)}. L'altitude de sécurité est trop basse.`], 'Un mètre vaut 3,28 pieds. Au-dessus de 3 000 ft sol : impair + 500 vers l\'est, pair + 500 vers l\'ouest.'],
      horaires: [[`Tu arrives à ${hm(D.ha)}, et la nuit aéronautique commence à ${hm(D.soleil + 30)}.`, `En ${D.mois}, l'heure française a ${D.u} h d'avance sur l'UTC. Le départ est à ${zu(D.hd - D.u * 60)}.`, `La nuit commence 30 minutes après le coucher du soleil, donc à ${hm(D.soleil + 30)}. Tu arrives à ${hm(D.ha)}.`], 'Coucher du soleil + 30 minutes, et UTC + 1 l\'hiver, + 2 l\'été.'],
      meteo: [['Il y a du brouillard, 600 m de visibilité, pendant toute la période.', `Le BECMG est fini à ${T.b} h UTC : à ton arrivée (${arr}), c'est 1 500 m et 500 ft.`, `Le TEMPO va de ${T.a} h à ${T.b} h UTC, et tu arrives à ${arr} : des orages sont possibles.`], 'Cherche ton heure d\'arrivée, en UTC, dans chaque groupe du TAF.'],
      piste: [[`Vent du ${cap(D.vd)}° : la piste ${D.qfu} l'a dans le dos. Il fallait la ${deux(rot)}.`, `Il faut ${nb(D.avec)} m avec la marge, et la piste en fait ${nb(D.lg)}.`, `${nb(D.ldg)} m × 1,43 font ${nb(Math.ceil(D.ldg * 1.43 / 10) * 10)} m, pas ${nb(D.avec)}. La piste est trop courte.`], 'Le vent vient de la direction donnée. À l\'atterrissage, multiplie la distance par 1,43.'],
      notam: [['Le terrain est fermé toute la journée.', `La piste est fermée de ${N.a} h à ${N.b} h UTC, et tu arrives à ${arr}.`, `Le NOTAM est en UTC. La piste est fermée de ${N.a + D.u} h à ${N.b + D.u} h, heure locale, et tu arrives à ${hm(D.ha)}.`], 'Les heures des NOTAM sont toujours en UTC.'],
    }[D.fam];
  }

  // ---------- les cartes affichées : [nom, lignes, conclusion]
  function cartes(D) {
    const U = (h) => `${deux(D.jour)}${deux(h)}`, N = D.notam[1], g = (x) => `${x.k === 'base' ? '' : `${x.k} ${U(x.a)}/${U(x.b)} `}${x.txt}`, H = D.ha - D.u * 60;
    return {
      charge: ['Chargement', [['Avion vide', `${AV.vide} kg`], ['Pilote', `${D.pil} kg`], ['Passager avant', `${D.pax} kg`], ['Passagers arrière', `${D.arr2} kg`], ['Bagages', `${D.bag} kg`], [`Essence, ${D.bord} L`, `${D.carb} kg`], ['Total', `${nb(D.masse)} kg`], ['Maximum', `${nb(AV.maxi)} kg`]], 'Masse dans les limites'],
      carburant: ['Carburant', [['Roulage', `${AV.roul} L`], [`Trajet, à ${AV.conso} L/h`, `${D.trajet} L`], [`Dégagement vers ${D.sec}`, `${D.deg} L`], ['Réserve, 30 min', `${AV.res} L`], ['Total nécessaire', `${D.besoin} L`], ['À bord', `${D.bord} L`]], 'Carburant suffisant'],
      route: ['Route', [['Distance', `${D.dist} NM`], ['Vitesse propre', `${AV.vp} kt`], [D.vent < 0 ? 'Vent de face' : 'Vent arrière', `${Math.abs(D.vent)} kt`], ['Vitesse sol', `${D.vsDit} kt`], ['Temps de vol', duree(D.tDit)]], 'Temps calculé'],
      altitude: ['Altitude', [['Route magnétique', `${cap(D.rm)}°`], ['Sommet le plus haut', `${nb(D.som)} m, soit ${nb(D.somFt)} ft`], ['Altitude de sécurité', `${nb(D.secu)} ft`], ['Altitude prévue', `${nb(D.alt)} ft`]], 'Au-dessus du relief, bon niveau'],
      horaires: ['Horaires', [['Départ', `${hm(D.hd)} locale, ${zu(D.hdU)}`], ['Arrivée', `${hm(D.ha)} locale, ${zu(D.haU)}`], ['Coucher du soleil', `${hm(D.soleil)} locale`], ['Début de la nuit aéro', `${hm(D.nuitDite)} locale`]], 'Arrivée de jour'],
      meteo: [`Météo à ${D.arr}`, [['TAF', `${U(D.taf[0].a)}/${U(D.taf[0].b)} ${D.taf.map(g).join(' ')}`, 1]], 'Bon à l\'heure d\'arrivée'],
      piste: [`Piste à ${D.arr}`, [['Vent', `${cap(D.vd)}° pour ${D.vf} kt`], ['Piste choisie', `${D.qfu}, parmi ${D.pistes.join(' et ')}`], ['Atterrissage, manuel de vol', `${nb(D.ldg)} m`], ['Avec la marge de 43 %', `${nb(D.avec)} m`], ['Longueur', `${nb(D.lg)} m`]], 'Vent de face, piste assez longue'],
      notam: [`NOTAM de ${D.arr}`, D.notam.map((n) => [n.txt, n.sur ? (n.b - n.a > 20 ? 'toute la journée' : `${deux(n.a)}00-${deux(n.b % 24)}00`) : 'permanent', 1]), N.a * 60 > H ? 'Fermeture après ton arrivée' : N.b - N.a > 20 ? 'Rien de gênant' : 'Fermeture finie à ton arrivée'],
    };
  }
  const NOM = { charge: 'Chargement', carburant: 'Carburant', route: 'Route', altitude: 'Altitude', horaires: 'Horaires', meteo: 'Météo', piste: 'Piste', notam: 'NOTAM' }, NIV = ['', 'Visible', 'Discrète', 'Fine'];
  // finesse suivante, depuis la dernière jouée : on monte après 3 trouvées du premier coup d'affilée à ce niveau, on redescend après 3 manquées
  function niveau(L) { let n = 1, s = 0; L.forEach((x) => { if (x.n !== n) { n = x.n; s = 0; } s = x.ok ? Math.max(1, s + 1) : Math.min(-1, s - 1); if (s >= 3 && n < 3) { n++; s = 0; } if (s <= -3 && n > 1) { n--; s = 0; } }); return n; }
  // famille suivante : celles jamais vues ou ratées sortent plus souvent ; jamais deux fois la même de suite
  function suivante(L, rnd) { const d = L[L.length - 1], P = OUV.filter((f) => !d || f !== d.f).map((f) => { const V = L.filter((x) => x.f === f).slice(-4); return [f, V.length ? 1 + V.filter((x) => !x.ok).length * 2 : 3]; }); let r = rnd() * P.reduce((s, x) => s + x[1], 0); return (P.find((x) => (r -= x[1]) < 0) || P[0])[0]; }
  console.assert((() => { const r = (n, ok, f = 'route') => ({ n, ok, f }), b = [r(1, 1), r(1, 1), r(1, 1)], S = new Set(Array.from({ length: 60 }, (_, i) => suivante([r(1, 1)], des(i * 35000011 + 5)))); return niveau([]) === 1 && niveau(b) === 2 && niveau([...b, r(2, 1), r(2, 0), r(2, 1), r(2, 1)]) === 2 && niveau([...b, r(2, 1), r(2, 1), r(2, 1)]) === 3 && niveau([...b, r(2, 0), r(2, 0), r(2, 0)]) === 1 && !S.has('route') && S.size === 7; })(), 'cherche l\'erreur : finesse et tirage');

  // tes points faibles, sur un vrai vol : une famille manquée au moins deux fois sur ses six dernières parties. Rend au plus deux phrases { f, t, s }, avec les chiffres du vol ; une donnée absente ne donne aucune phrase
  function rappel(trip, L) {
    const ht = (t) => { const d = new Date(t), m = d.getMinutes(); return `${d.getHours()} h${m ? ` ${deux(m)}` : ''}`; }, zt = (t) => { const d = new Date(t); return `${deux(d.getUTCHours())}:${deux(d.getUTCMinutes())}`; }, der = trip[trip.length - 1], b = trip[0], nom = (i) => ((A.aptByIcao || {})[i] || {}).name || i, W = [...trip].sort((x, y) => (x.loaded - x.reqFuel) - (y.loaded - y.reqFuel))[0];
    const DIT = {
      notam() {
        for (const e of trip) for (const [t, quand] of [[e.arrInfo, e.eta], [e.depInfo, e.depT]]) for (const n of (t && t.notams) || []) {
          const I = [Date.parse(n.from), Date.parse(n.to)], jour = I[1] - I[0] < 864e5, la = `. Tu y es à ${zt(quand)} UTC, ${ht(quand)} pour toi`;   // l'horaire publié est cité tel quel : jours, plusieurs créneaux et lever du soleil ne se convertissent pas sans risque
          if (n.d) return `NOTAM ${n.ref || ''} à ${nom(t.id)}, horaires en UTC : ${n.d}${la}`;
          if (jour) return `NOTAM ${n.ref || ''} à ${nom(t.id)}, en UTC : ${zt(I[0])} à ${zt(I[1])}${la}`;
        }
        return `Les NOTAM sont en UTC : tu arrives à ${nom(der.f.arr)} à ${zt(der.eta)} UTC, ${ht(der.eta)} pour toi`;
      },
      horaires: () => (der.night && der.night.night ? `Arrivée ${ht(der.eta)}, soit ${zt(der.eta)} UTC. La nuit commence à ${ht(der.night.night)}` : `Arrivée ${ht(der.eta)}, soit ${zt(der.eta)} UTC`),
      meteo: () => `Dans le TAF, lis le groupe qui couvre ${zt(der.eta)} UTC à ${nom(der.f.arr)}, TEMPO et BECMG compris`,
      carburant: () => (W.loaded > 0 && W.reqFuel > 0 ? `${W.f.dep} → ${W.f.arr} : il faut ${Math.ceil(W.reqFuel)} L, réserve comprise. Tu en as ${Math.floor(W.loaded)}` : ''),
      charge: () => (b.mb && b.mb.mass > 0 && b.f.T && b.f.T.mtow ? `Masse au décollage : ${nb(Math.round(b.mb.mass))} kg, maximum ${nb(b.f.T.mtow)} kg. As-tu compté tout le monde et les bagages ?` : ''),
      altitude: () => { const l = b.varKnown !== false && b.legs.find((x) => x.tm != null); return l ? `Route magnétique ${cap(Math.round(l.tm) % 360)}° : au-dessus de 3 000 ft sol, niveau ${l.tm < 180 ? 'impair' : 'pair'} + 500 ft. Tu as prévu ${nb(l.ft || b.f.ft)} ft` : ''; },
      route: () => { const l = [...b.legs].sort((x, y) => Math.abs(y.gs - b.f.tas) - Math.abs(x.gs - b.f.tas))[0]; return l && l.gs > 0 && b.f.tas ? `${l.from} → ${l.to} : ${Math.round(l.gs)} kt au sol pour ${Math.round(b.f.tas)} kt dans l'air, ${Math.round(l.dist)} NM en ${Math.round(l.dist / l.gs * 60)} min` : ''; },
      piste: () => { const t = der.arrInfo, q = t && (t.nom || (t.rw ? deux(Math.round(t.rw.best.qfu / 10) || 36) : '')); return q ? `${nom(der.f.arr)} : piste ${q} prévue${t.wspd != null ? `, vent ${t.wdir == null ? 'variable' : `${cap(Math.round(t.wdir))}°`} ${Math.round(t.wspd)} kt` : ''}${t.ldg && t.len ? `. ${nb(t.ldg)} m pour te poser, ${nb(t.lda || t.len)} m de piste` : ''}` : ''; },
    };
    return OUV.map((f) => [f, L.filter((x) => x.f === f).slice(-6).filter((x) => !x.ok).length]).filter((x) => x[1] > 1).sort((x, y) => y[1] - x[1]).map(([f, n]) => ({ f, t: DIT[f](), s: `${NOM[f]} : manqué ${n} fois dans « Cherche l'erreur ». À relire ici` })).filter((x) => x.t).slice(0, 2);
  }
  console.assert((() => { const J = Date.parse('2026-07-02T14:30:00Z'), b = { f: { dep: 'A', arr: 'B', ft: 2500, tas: 105, T: { mtow: 1000 } }, depT: J - 36e5, eta: J, legs: [{ from: 'A', to: 'B', tm: 265, gs: 95, dist: 95 }], loaded: 80, reqFuel: 61.2, mb: { mass: 950 }, arrInfo: { id: 'B', notams: [{ ref: 'X1', d: 'WED 0630-1100 1400-1600' }] } }, r = (f, n = 2) => rappel([b], Array.from({ length: n }, () => ({ f, ok: 0 }))), h = (t) => new Date(t).getHours();
    return r('notam')[0].t === `NOTAM X1 à B, horaires en UTC : WED 0630-1100 1400-1600. Tu y es à 14:30 UTC, ${h(J)} h 30 pour toi` && /pair \+ 500/.test(r('altitude')[0].t) && /62 L, réserve comprise. Tu en as 80/.test(r('carburant')[0].t) && /95 kt au sol/.test(r('route')[0].t) && !r('piste').length && !r('notam', 1).length && !rappel([b], [0, 0, 1, 1, 1, 1, 1].map((ok) => ({ f: 'notam', ok }))).length; })(), 'cherche l\'erreur : rappels sur un vrai vol');

  // ---------- écran
  window.AWW_cherche = (z) => {
    let L = store.get(CLE, []), n = niveau(L), D, faux, indice, fini;
    const tire = () => { const f = suivante(L, Math.random); for (let k = 0; k < 50; k++) { D = dossier(Math.random, f, n); if (controle(D).join() === f) break; } faux = []; indice = null; fini = false; dessine(); };
    const bilan = () => { const V = L.slice(-40), R = OUV.map((f) => [f, V.filter((x) => x.f === f)]).filter(([, W]) => W.some((x) => !x.ok)).sort((a, b) => b[1].filter((x) => !x.ok).length - a[1].filter((x) => !x.ok).length); return L.length ? `<section class="p-carte"><h3>Ton entraînement</h3><p>${V.filter((x) => x.ok).length} trouvée${V.filter((x) => x.ok).length > 1 ? 's' : ''} du premier coup sur ${V.length}.${R.length ? ` Ce qui t'échappe le plus : <b>${NOM[R[0][0]].toLowerCase().replace('notam', 'NOTAM')}</b>.` : ''}</p></section>` : ''; };
    function dessine() {
      const C = cartes(D), ex = fini && explique(D);
      z.innerHTML = `<p class="ch-av"><b>Exercice.</b> Tout est inventé : l'avion, les terrains, la météo.</p>
        <section class="p-carte ch-t" aria-live="polite"><h3>${fini ? (fini === 'ok' ? 'Trouvé du premier coup' : fini === 'oui' ? 'Trouvé' : `C'était : ${NOM[D.fam]}`) : `${esc(D.dep)} → ${esc(D.arr)}, le ${D.jour} ${D.mois}`}</h3>${fini ? `<p class="ch-e">${esc(ex[0][D.niv - 1])}</p><p><b>À garder.</b> ${esc(ex[1])}</p><div class="p-actes"><button type="button" class="p-bt p-fort" data-a="suite">Un autre dossier</button></div>`
          : `<p>${faux.length ? `Non, « ${NOM[faux[faux.length - 1]]} » est juste. Cherche encore.` : 'Une seule carte est fausse. Touche-la quand tu l\'as trouvée.'}</p><div class="p-actes">${indice ? '' : '<button type="button" class="p-bt" data-a="indice">Un indice</button>'}<button type="button" class="p-bt" data-a="voir">Voir la réponse</button></div>`}</section>
        <div class="ch-l">${OUV.map((f) => { const [t, R, ok] = C[f], off = faux.includes(f) || (indice && !indice.includes(f)), lui = fini && f === D.fam; return `<section class="p-carte ch-c${lui ? ' ch-oui' : off && !fini ? ' ch-off' : ''}"><h3>${esc(t)}</h3><dl>${R.map(([k, v, l]) => `<div${l ? ' class="ch-x"' : ''}><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl><p class="ch-ok">${lui ? '✕ C\'est ici' : `✓ ${esc(ok)}`}</p>${fini ? '' : `<button type="button" class="p-bt" data-f="${f}"${off ? ' disabled' : ''}>${off ? 'Carte juste' : 'L\'erreur est ici'}<span class="aww-sr"> : ${esc(t)}</span></button>`}</section>`; }).join('')}</div>
        <section class="p-carte"><h3>Finesse de l'erreur</h3><div class="t-idees" role="group" aria-label="Finesse">${[1, 2, 3].map((k) => `<button type="button" data-n="${k}" aria-pressed="${k === n}">${NIV[k]}</button>`).join('')}</div><p class="p-mot">Trois trouvées de suite, et elle devient plus fine.</p></section>${bilan()}`;
    }
    const note = (ok) => { L = [...L, { t: Date.now(), f: D.fam, n: D.niv, ok: ok ? 1 : 0 }].slice(-MAXI); store.set(CLE, L); };
    const haut = () => { z.parentElement.scrollTop = 0; const h = z.querySelector('.ch-t h3'); h.tabIndex = -1; h.focus({ preventScroll: true }); };
    z.addEventListener('click', (e) => {
      const b = e.target.closest('[data-f], [data-a], [data-n]'); if (!b) return;
      if (b.dataset.n) { n = +b.dataset.n; tire(); haut(); return; }
      if (b.dataset.a === 'suite') { n = niveau(L); tire(); haut(); return; }
      if (b.dataset.a === 'indice') { const R = OUV.filter((f) => f !== D.fam && !faux.includes(f)).sort(() => Math.random() - .5).slice(0, 2); indice = [D.fam, ...R]; dessine(); haut(); return; }
      if (b.dataset.a === 'voir') { fini = 'non'; note(false); dessine(); haut(); return; }
      if (b.dataset.f === D.fam) { const ok = !faux.length && !indice; fini = ok ? 'ok' : 'oui'; note(ok); dessine(); haut(); } else { faux.push(b.dataset.f); dessine(); haut(); }
    });
    tire();
  };
  Object.assign(window.AWW_cherche, { rappel, dossier, controle, des, OUV, cartes, explique });
})();
