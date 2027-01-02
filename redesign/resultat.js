/* Écran Résultat du nouveau graphisme (refonte #80, arborescence 3.3, 3.7 et 3.8). Chargé avec la préparation (extras.js), seulement en redesign.
   prepavol.js calcule et écrit son résultat comme avant, puis appelle AWW_resultat(trip, out) : ici on range ces mêmes éléments sur le ciel du vol et on ajoute la frise et les 4 chiffres.
   Aucun calcul de vol ici : tout vient de b (buildTrip) et des fonctions de AWW.prep. */
(function () {
  const A = window.AWW, PV = A && A.prep; if (!PV || !window.AWW_sky) return;
  if (window.AWW_kit) window.AWW_kit.style('redesign/resultat.css').catch(() => {});
  const { esc, utc, hhmm } = PV, $ = (s) => document.querySelector(s), pad3 = (d) => PV.r3(d);
  const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html) e.innerHTML = html; return e; };
  const lt = (d) => d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
  const SIGNE = [['✓', 'VFR favorable'], ['!', 'VFR marginal'], ['✕', 'VFR défavorable']];

  // alertes toujours écrites en entier sous le verdict, même sans ⛔ (arborescence 3.7) : vigilance orange ou rouge, orage, réserve relevée, donnée non disponible
  const forte = (x) => !/^⛔/.test(x) && /vigilance[^:]*(orange|rouge)|\borages?\b|foudre|\bTS\b|\bCB\b|réserve finale relevée|non disponibles?|non chargé|indisponible|non collectés|non actualisée|ne couvre pas|connus seulement|collecte de plus de/i.test(x);
  console.assert(forte('Vigilance Météo-France ORANGE sur Landes pendant le vol : vent.') && forte('SIGMET non disponibles sur le site : les lire') && forte('Réserve finale relevée à 30 min (vol de jour)') && forte('TAF LFBP vers 16:00Z : TEMPO : TS CB.')
    && !forte('Zone de voltige 6660 SITE 1') && !forte('⛔ Zones P / R / D non chargées'), 'forte : alertes jamais repliées');

  // points visibles sans rien ouvrir : les alertes fortes toujours, les autres seulement s'il n'y a rien à régler (trois au plus)
  // avion plus lent que sa fiche sur trois vols au moins (redesign/allure.js) : minutes et litres en plus sur ce trajet, arrondis au-dessus. Jamais en moins, et rien n'est changé dans le calcul. court : litres qui manqueraient à l'étape la plus juste (0 ou moins, ou NaN sans carburant connu : la marge suffit ou n'est pas connue)
  const plusLent = (trip, C) => { const c = C && C[((trip[0].f || {}).ac || {}).reg]; if (!c || !(c.d <= -3)) return null; let m = 0, l = 0, court = -Infinity; trip.forEach((b) => { const l0 = l; b.legs.forEach((g) => { const x = g.gs > 40 ? (g.dist / Math.max(30, g.gs + c.d) - g.dist / g.gs) * 60 : 0; m += x; l += x / 60 * (b.f.ff || 0); }); court = Math.max(court, Math.ceil(l - l0 - (b.loaded - b.reqFuel))); }); m = Math.ceil(m); return m >= 2 ? { m, l: Math.ceil(l), d: -c.d, n: c.n, s: c.s, court } : null; };
  console.assert((() => { const T = [{ f: { ac: { reg: 'X' }, ff: 30 }, loaded: 80, reqFuel: 78, legs: [{ dist: 50, gs: 100 }, { dist: 50, gs: 100 }] }]; return JSON.stringify(plusLent(T, { X: { d: -10, n: 4, s: true } })) === '{"m":7,"l":4,"d":10,"n":4,"s":true,"court":2}' && plusLent([{ ...T[0], loaded: 90 }], { X: { d: -10, n: 4 } }).court < 0 && plusLent(T, { X: { d: 10, n: 4 } }) === null && plusLent(T, { Y: { d: -10, n: 4 } }) === null && plusLent(T, null) === null; })(), 'avion plus lent que prévu : temps et carburant en plus, jamais en moins');
  const visibles = (autres, stop) => autres.filter((x, k) => forte(x) || (!stop && k < 3));
  console.assert(visibles(['a', 'b', 'c', 'd', 'SIGMET non disponibles sur le site'], 0).length === 4 && visibles(['a', 'SIGMET non disponibles sur le site'], 1).join() === 'SIGMET non disponibles sur le site', 'visibles : alerte forte jamais repliée');
  // quoi faire, en une phrase : une action par famille de raisons (première famille trouvée). Raison inconnue : phrase générale, jamais « rien à faire »
  const FAIRE = [[/non chargé|relief indisponible|non disponibles?|non actualisée|collecte de plus/i, 'relance le calcul avec du réseau, il manque des données'], [/ne couvre pas|connus seulement/i, 'refais le calcul plus près du départ'],
    [/carburant insuffisant/i, 'prévois plus de carburant ou une escale'], [/\bmasse \d+ kg/i, 'allège l\'avion'], [/centrage/i, 'revois le chargement'], [/sans altitude possible/i, 'change la route, l\'altitude ou l\'heure'],
    [/piste fermée|terrain fermé|fermeture/i, 'choisis un autre terrain ou une autre heure'], [/nuit trop bas/i, 'prévois une altitude plus haute'], [/agréé VFR de nuit/i, 'reste de jour ou choisis un autre terrain'],
    [/piste trop courte/i, 'allège l\'avion ou choisis un autre terrain'], [/vent traversier|\b(TAF|METAR) [A-Z]{4}|brouillard|orages? possible|^(étape \d+ : )?SIGMET|météo/i, 'choisis une autre heure ou un autre jour'], [/zones? |\bZRT\b|classe A\b|survol|vallée/i, 'change la route ou l\'altitude'],
    [/médical/i, 'renouvelle ton certificat médical chez un médecin agréé'], [/expérience|expiré|qualification|altiport|autorisation/i, 'règle ce point avec ton club ou un instructeur']];
  function faire(lv, raisons) {
    if (!lv) return 'Rien de bloquant trouvé. Relis la météo et les NOTAM juste avant de partir.';
    const A1 = [...new Set(raisons.map((x) => FAIRE.findIndex(([re]) => re.test(x))))], maj = (t) => t[0].toUpperCase() + t.slice(1);
    if (lv === 1) return `${A1.filter((i) => i === 0 || i === 1).slice(0, 1).map((i) => `${maj(FAIRE[i][1])}. `).join('')}Lis les points ci-dessous avant de décider.`;
    const t = A1.filter((i) => i >= 0).map((i) => FAIRE[i][1]);
    return t.length ? `${maj(t.slice(0, 2).join(', et '))}.${t.length > 2 || t.length < A1.length ? ' Règle aussi les autres points ci-dessous.' : ''}` : 'Règle les points ci-dessous, puis recalcule.';
  }
  console.assert(faire(2, ['Zone R 40 A DAX (SFC – 2000ft AMSL) active pendant le vol (NOTAM R354/26) et survolée à 2500 ft']) === 'Change la route ou l\'altitude.' && faire(2, ['étape 2 : TAF LFBP vers 16:00Z : 300 m.', 'carburant insuffisant (-3 L)']) === 'Choisis une autre heure ou un autre jour, et prévois plus de carburant ou une escale.'
    && faire(2, ['raison jamais vue']) === 'Règle les points ci-dessous, puis recalcule.' && faire(2, ['masse 1120 kg > 1100 kg', 'raison jamais vue']) === 'Allège l\'avion. Règle aussi les autres points ci-dessous.' && /^Relance/.test(faire(2, ['Zones P / R / D non chargées (réseau) : contournement NON vérifié'])) && /^Choisis un autre terrain/.test(faire(2, ['NOTAM A1/26 LFBP : piste fermée à l\'heure du départ']))
    && faire(1, ['météo marginale sur la route']) === 'Lis les points ci-dessous avant de décider.' && /^Refais le calcul plus près/.test(faire(1, ['TAF LFBP : ne couvre pas l\'heure du vol'])) && /^Rien de bloquant/.test(faire(0, [])), 'faire : une action par raison');

  // première ligne d'une alerte : l'action, en quelques mots, tirée de son propre texte. Le texte entier reste toujours écrit dessous. Alerte inconnue d'ici : '' (texte entier seul), jamais une action devinée
  // jamais d'altitude chiffrée dans l'action : la règle semi-circulaire propose un niveau par branche, pas pour tout le vol
  // rouge : raison bloquante du verdict. Ordre : la première règle qui reconnaît le texte gagne
  const terrain = (id) => ((A.APTS || []).find((a) => a.icao === id) || {}).name || id, MTO = 'aviation.meteo.fr', SOFIA = 'sur SOFIA-Briefing avant le vol';
  const ACTIONS = [
    [/^.+ : assuré seulement hors des horaires ATS de (\w{4})/, (m) => `Contacte ${terrain(m[1])}, pas le SIV`],
    [/ : tour de (\w{4}) fermée à l'heure de passage/, (m) => `Tour de ${m[1]} fermée : prévois l'auto-information ou le SIV`],
    [/^NOTAM \S+ (\w{4}) : piste (\S+) fermée, pas/, (m) => `Piste ${m[2]} fermée à ${m[1]} : n'utilise que l'autre`], [/^NOTAM \S+ (\w{4}) : (piste fermée|terrain fermé|fermeture)/, (m) => `${{ 'piste fermée': 'Piste fermée', 'terrain fermé': 'Terrain fermé', fermeture: 'Fermeture' }[m[2]]} à ${m[1]} : change d'heure ou de terrain`],
    [/^NOTAM de montagne/, () => 'Lis les NOTAM de montagne'], [/^NOTAM de (.+) non collectés/, (m) => `Lis les NOTAM de ${m[1]} ${SOFIA}`], [/^(NOTAM|SUP AIP) (:|connus seulement)/, (m) => `Lis les ${m[1]} ${SOFIA}`],
    [/^TAF (\w{4}) : ne couvre pas/, (m) => `Relis le TAF de ${m[1]} avant de partir`], [/^TAF non chargés/, () => `Lis les TAF sur ${MTO}`], [/^TAF (\w{4}) vers .*Choisis un autre terrain de dégagement/, (m) => `Choisis un autre dégagement que ${m[1]}`],
    [/^TAF (\w{4}) vers/, (m, r) => (r ? `Mauvais temps prévu à ${m[1]} : change d'heure ou de jour` : `Temps dégradé prévu à ${m[1]} : lis le TAF`)], [/^Pas de TAF pour (\w{4})/, (m) => `Regarde la météo des terrains voisins de ${m[1]}`],
    [/^METAR (\w{4}).* trop ancien/, (m) => `Lis le dernier METAR de ${m[1]} sur ${MTO}`], [/^METAR (\w{4}).*Choisis un autre terrain de dégagement/, (m) => `Choisis un autre dégagement que ${m[1]}`], [/^METAR (\w{4})/, (m, r) => (r ? `Vol à vue impossible en ce moment à ${m[1]} : attends ou change de jour` : `Temps dégradé en ce moment à ${m[1]} : lis le METAR`)],
    [/^SIGMET (non disponibles|: collecte)/, () => `Lis les SIGMET sur ${MTO}`], [/^SIGMET \S+ sans zone lisible/, () => 'Lis ce SIGMET : sa zone est inconnue'], [/^SIGMET /, (m, r) => (r ? 'Phénomène dangereux sur ta route : change d\'heure ou de route' : '')],
    [/^Météo de route non (chargée|actualisée)/, () => `Relance le calcul, sinon lis TEMSI, WINTEM et TAF`], [/^(Zones P \/ R \/ D|Espaces aériens) non charg/, () => 'Relance le calcul avec du réseau'], [/^Zone interdite (.+?) \(.*impossible de vérifier/, (m) => `Relance le calcul : passage sur ${m[1]} non vérifié`],
    [/^Service météo Open-Meteo indisponible/, () => `Vérifie le vent et la météo sur ${MTO}`], [/^Météo de route complétée par MET Norway/, () => `Lis la visibilité et le vent en altitude sur ${MTO}`], [/Temps calculés sans vent\.$/, () => 'Ajoute le vent toi-même : il n\'est pas compté'],
    [/^météo défavorable sur la route|^Météo en route : VFR défavorable/i, () => 'Change d\'heure ou de jour'], [/^météo marginale sur la route|^Météo en route : VFR marginal/i, () => 'Regarde où la météo baisse sur la route'],
    [/^Vigilance Météo-France (\S+) sur (.+?) pendant/, (m) => `Vigilance ${m[1].toLowerCase()} sur ${m[2]} : lis-la avant de décider`], [/^Prévision incertaine/, () => 'Refais le calcul plus près du départ'], [/^Probabilité VFR faible/, () => 'Prévois une autre heure ou un autre jour'],
    [/^GRAMET : givrage/, () => 'Reste hors des nuages : risque de givrage'], [/^GRAMET : instabilité/, () => 'Orages possibles : regarde le TEMSI'], [/^(\w{4}) : air presque saturé/, (m) => `Ne rentre pas tard à ${m[1]} : risque de brouillard`],
    [/^Turbulence mécanique/, () => 'Passe haut au-dessus des crêtes'], [/^Brume sèche/, () => 'Vérifie la visibilité en route'], [/^Givrage carburateur fort probable/, () => 'Réchauffe le carburateur régulièrement'],
    [/^(.+?) contournée à ([\d,]+) NM seulement/, (m) => `Tiens bien ta route : ${m[1]} est à ${m[2]} NM`], [/^ZRT activable : (.+?) \((?=[^()]*, )/, (m) => `Vérifie si ${m[1]} est active`], [/^ZRT active pendant le vol : (.+?) \((?=[^()]*, )/, (m) => `Contourne ${m[1]}`],
    [/^Zone interdite (.+?) \(.*trop près pour la contourner\) — changer/, (m) => `Contourne ${m[1]} : change de point de sortie ou d'altitude`], [/^Zone interdite (.+?) \(.*accord du gestionnaire nécessaire/, (m) => `Demande l'accord du gestionnaire de ${m[1]}`], [/^Zone interdite (.+?) \(/, (m) => `Contourne ${m[1]} ou change d'altitude`], [/^Zone (.+?) \(.*peut-être active/, (m) => `Vérifie si ${m[1]} est active`], [/^Zone (.+?) \(.*active à moins/, (m) => `${m[1]} est active juste avant ou après ton vol : surveille l'heure`], [/^Zone (.+?) \(.*active pendant le vol/, (m) => `Contourne ${m[1]} ou change d'altitude`],
    [/^AZBA : (.+?) active pendant/, (m) => `Couloir militaire ${m[1]} actif : évite-le`], [/^AZBA : (.+?) active à moins/, (m) => `Couloir militaire ${m[1]} actif juste avant ou après ton vol`], [/^Altitudes par branche non utilisées/, () => 'Corrige les altitudes par branche, ou vide le champ'], [/^(Zones P|Espaces aériens).* du site : /, () => 'Vérifie les zones et les espaces sur le SIA : cycle différent'], [/^Créneaux AZBA non publiés/, () => 'Consulte l\'AZBA la veille et le jour du vol'], [/^Zone de parachutage/, () => 'Vérifie si la zone de parachutage est active'],
    [/^Espace de classe A/, () => 'Change d\'altitude ou contourne : classe A interdite au VFR'], [/^Coupe verticale/, () => 'Demande une clairance ou change d\'altitude'], [/sans altitude possible/, () => 'Change la route, l\'altitude ou l\'heure'],
    [/^« (.+?) » vers .*(interdit)/, (m, r) => (r ? `Passe plus haut au-dessus de « ${m[1]} »` : `Vérifie ta hauteur au-dessus de « ${m[1]} »`)], [/^Vallée : demi-tour impossible/, () => 'Change la route ou l\'altitude dans la vallée'],
    [/^Altitude de croisière .* inférieure à l'alti sécu/, () => 'Croisière sous l\'altitude de sécurité : vérifie le relief'], [/^Règle semi-circulaire/, () => 'Vérifie ton altitude : règle semi-circulaire'], [/^Relief indisponible/, () => 'Vérifie le relief et les espaces sur la carte'], [/^Relief lu tous/, () => 'Vérifie le relief sur la carte'],
    [/^carburant insuffisant/i, () => 'Ajoute du carburant ou prévois une escale'], [/^Quantité de carburant supérieure/, () => 'Corrige la quantité de carburant'], [/^Réserve finale relevée à (\d+) min/, (m) => `Garde ${m[1]} min de réserve`],
    [/^Pas de .+ à (\w{4}) \(VAC\) : pas de plein/, (m) => `Prévois le plein ailleurs qu'à ${m[1]}`], [/^À (\w{4}) : mettre .*non confirmé/, (m) => `Appelle ${m[1]} pour confirmer le carburant`], [/^(\w{4}) : carburant — /, (m) => `Appelle ${m[1]} pour le carburant, ou prévois un autre terrain`],
    [/^masse( au décollage)? \d+ kg/i, () => 'Allège l\'avion'], [/^centrage hors limites/i, () => 'Revois le chargement'], [/^centrage non (vérifié|calculé)/i, () => 'Complète la fiche de pesée de ton avion'],
    [/^vent traversier jusqu'à (\d+) kt à (\w{4})/, (m) => `Compare ${m[1]} kt de travers à tes limites, à ${m[2]}`], [/^(\w{4}) : vent traversier .*dépasse ta limite/, (m) => `Vent de travers au-dessus de ta limite au pire cas à ${m[1]} : prévois une autre heure ou un autre terrain`], [/^(\w{4}) : vent traversier/, (m, r) => (r ? `Trop de vent de travers à ${m[1]} : change d'heure ou de terrain` : `Compare le vent de travers à ${m[1]} à tes limites`)], [/^(\w{4}) : vent arrière/, (m) => `Vent arrière à ${m[1]} : vérifie la distance de piste`],
    [/^(\w{4}) : altitude-densité/, (m) => `Prévois un décollage plus long à ${m[1]}`], [/^(\w{4}) piste \S+ : pas de distance publiée/, (m) => `Lis la VAC de ${m[1]} : sens de piste peut-être interdit`], [/^(\w{4}) : longueur de piste inconnue/, (m) => `Lis la longueur de piste de ${m[1]} sur la VAC`],
    [/^(\w{4}) : piste trop courte/, (m) => `Piste trop courte à ${m[1]} : allège l'avion, ou change de terrain`], [/^(\w{4}) : (piste juste|distance d|(décollage|atterrissage) au plus défavorable)/, (m) => `Vérifie les distances de piste à ${m[1]}`], [/^Distances? d.* non calculables?/, () => 'Calcule les distances avec ton manuel de vol'], [/^Vitesse sol très faible/, () => 'Vérifie le vent et la durée du vol'],
    [/^(\w{4}) : (départ|arrivée|dégagement éventuel) .*(ATS)/, (m) => `Vérifie les horaires de ${m[1]} sur la VAC${/PPR mentionné/.test(m.input) ? ', et l\'accord à demander' : ''}`],
    [/^(\w{4}) n'est pas agréé VFR de nuit/, (m) => `Pas de nuit à ${m[1]} : change d'heure ou de terrain`], [/^(\w{4}) : agré(é|ment) VFR de nuit/, (m) => `Lis la VAC de ${m[1]} pour la nuit`], [/^Vol de nuit : vérifier/, () => 'Vérifie l\'avion et le balisage pour la nuit'],
    [/^Vol de nuit prévu et qualification/, () => 'Reste de jour, ou indique ta qualification de nuit'], [/^Arrivée après la nuit aéronautique/, () => 'Ce vol finit de nuit : pars plus tôt ou prépare la nuit'], [/^Nuit aéronautique à partir/, () => 'Vol en partie de nuit : change d\'heure ou prépare la nuit'], [/^Départ avant le jour/, () => 'Ce vol commence de nuit : pars plus tard ou prépare la nuit'],
    [/^Expérience récente :/, () => 'Vole seul ou avec un instructeur avant'], [/^Expérience récente non vérifiée/, () => 'Compte tes atterrissages des 90 derniers jours'], [/^Expérience de nuit/, (m, r) => (r ? 'N\'emmène personne de nuit avant d\'avoir refait un vol de nuit' : 'Vérifie ton expérience de nuit des 90 derniers jours')],
    [/^(Licence|Certificat médical).* expiré/, (m) => `Renouvelle ${m[1] === 'Licence' ? 'ta licence' : 'ton certificat médical'} avant de voler`], [/^Prorogation SEP/, () => 'Prépare ta prorogation SEP'],
    [/^Vallée : .*plus haut que ton altitude/, () => 'Change la route ou l\'altitude : le relief est plus haut que toi'], [/^Vallée : départ ou arrivée/, () => 'Regarde la place pour un demi-tour sur la VAC'], [/^Vol de nuit trop bas/, () => 'Prévois une altitude plus haute, ou pars de jour'],
    [/^Altiport .*obligatoire/, (m, r) => (r ? 'N\'y va pas sans qualification montagne ou autorisation' : '')], [/^Montagne : .*sous l'altitude de franchissement/, () => 'Prévois plus haut pour franchir le relief'], [/^Montagne : .*vol montagne déconseillé/, () => 'Vent trop fort sur les crêtes : vol en montagne déconseillé'], [/^Montagne : .*descendances sous le vent/, () => 'Attends-toi à des descendances sous le vent'],
    [/^Montagne : .*givrage|^Croisière au-dessus de l'isotherme/, () => 'Reste hors des nuages : risque de givrage'], [/^Montée trop courte/, () => 'Prends l\'altitude avant le relief'], [/^Survol d'agglomération trop bas/, () => 'Passe plus haut au-dessus des villes, ou contourne-les'], [/^ZSM gypaète/, () => 'Contourne la zone du gypaète, ou passe plus haut'],
    [/^Hauteur de nuit calculée/, () => 'Ajoute les pylônes et antennes lus sur la carte'], [/^Altimètre : /, () => 'Garde une marge : tu peux être plus bas que l\'altimètre'], [/^QNH inconnu/, () => 'Recalcule avec le METAR du départ'],
    [/^Variation magnétique inconnue/, () => 'Corrige les caps avec la carte OACI'], [/^L'appareil n'est pas à l'heure de Paris/, () => 'Vérifie l\'heure de départ'], [/^Régime « /, () => 'Revois la vitesse et la consommation']];
  function action(x, rouge) {
    const et = /^étape (\d+) : /.exec(x), t = x.slice(et ? et[0].length : 0).replace(/^⛔\s*/, '');
    for (const [re, f] of ACTIONS) { const m = re.exec(t); if (m) { const a = f(m, rouge); return a && et ? `Étape ${et[1]} : ${a[0].toLowerCase()}${a.slice(1)}` : a; } }
    return '';
  }
  console.assert(action('SIV BIARRITZ (119.180 / 126.525) : assuré seulement hors des horaires ATS de ZZZZ, ouvert à 13:15Z') === 'Contacte ZZZZ, pas le SIV' && action('P 4 LACQ contournée à 0,8 NM seulement (point BP-W à 1,0 NM de la zone).') === 'Tiens bien ta route : P 4 LACQ est à 0,8 NM'
    && action('ZRT activable : ZRT SEYRESSE (2) (SUP 157/2026, SFC – 2000 ft AMSL) survolée à 2500 ft') === 'Vérifie si ZRT SEYRESSE (2) est active' && action('étape 2 : TAF LFBP : ne couvre pas 13:00Z') === 'Étape 2 : relis le TAF de LFBP avant de partir'
    && action('Zone R 40 A DAX (SFC – 2000ft AMSL) active pendant le vol (NOTAM R354/26)', true) === 'Contourne R 40 A DAX ou change d\'altitude' && action('TAF LFBZ vers 14:00Z : TS.', true) !== action('TAF LFBZ vers 14:00Z : TS.') && !/\d/.test(action('Règle semi-circulaire : LFBT→BT-EA à 6500 ft, prendre un millier impair + 500 ft, par exemple 3500 ft.')) && /^Contourne P 4 LACQ : change de point de sortie/.test(action('Zone interdite P 4 LACQ (SFC – 2000ft AMSL) traversée (point BP-W à 0,4 NM de la zone : trop près pour la contourner) — changer d\'altitude ou de point de sortie.', true))
    && /au-dessus de ta limite/.test(action('LFBP : vent traversier 12 kt sur la piste 31 (TAF) : le pire cas dépasse ta limite personnelle de 15 kt.')) && !/plus tôt/.test(action('Nuit aéronautique à partir de LFBP (passage 05:30Z, nuit 17:04Z).')) && action('Une alerte ajoutée plus tard') === '', 'action : tirée du texte, jamais devinée');
  // action en gras, texte entier dessous ; sans action connue, le texte entier seul
  const alerteHtml = (x, rouge) => { const a = action(x, rouge); return `${a ? `<b>${esc(a)}</b><small>${esc(x)}</small>` : esc(x)}<button type="button" class="x-quoi" aria-expanded="false" data-quoi="${esc(x)}"><span>Je ne comprends pas</span></button>`; };
  // zones de parachutage et de voltige : une ligne qui s'ouvre, chaque alerte entière dedans. Une alerte rouge ou bloquante n'est jamais regroupée
  const ZONE = /^(?:étape \d+ : )?Zone de (parachutage|voltige) (\d+)/;
  function grouper(L) {
    const Z = L.filter((x) => ZONE.test(x)); if (Z.length < 2) return L.map((x) => [x]);
    const g = ['parachutage', 'voltige'].map((k) => [k, [...new Set(Z.filter((x) => ZONE.exec(x)[1] === k).map((x) => ZONE.exec(x)[2]))]]).filter((y) => y[1].length), i = L.indexOf(Z[0]), pres = Math.min(...Z.map((x) => +(/à ([\d.,]+) NM/.exec(x) || [0, 'x'])[1].replace(',', '.')).filter((d) => d >= 0)), mots = g.map(([k, n]) => `${n.length} zone${n.length > 1 ? 's' : ''} de ${k} (n° ${n.join(', ')})`).join(' et ');
    return L.flatMap((x, j) => (j === i ? [[`${mots} sur ta route${pres < Infinity ? `, la plus proche à ${String(pres).replace('.', ',')} NM` : ''} : demande à la radio si elles sont actives`, Z]] : Z.includes(x) ? [] : [[x]]));
  }
  console.assert((() => { const z = (k, n) => `Zone de ${k} ${n} X à 0.2 NM de la route`, G = grouper(['A', z('parachutage', 307), 'B', `étape 2 : ${z('parachutage', 329)}`, z('voltige', 66)]); return G.length === 3 && G[1][1].length === 3 && /^2 zones de parachutage \(n° 307, 329\) et 1 zone de voltige \(n° 66\) sur ta route, la plus proche à 0,2 NM/.test(G[1][0]) && grouper([z('voltige', 1), 'A']).length === 2 && grouper([`⛔ ${z('voltige', 1)}`, z('voltige', 2)]).length === 2; })(), 'grouper : zones en une ligne, rien de perdu');
  // liste d'alertes ; li(contenu) fabrique la ligne
  const listeHtml = (L, li) => grouper(L).map(([x, Z]) => li(Z ? `<details class="x-zones"><summary><b>${esc(x)}</b><small>Voir les ${Z.length} alertes</small></summary><ul>${Z.map((y) => `<li>${alerteHtml(y)}</li>`).join('')}</ul></details>` : alerteHtml(x))).join('');
  // réglage « Explications » (Moi, Réglages) : habitué = bouton réduit à « ? », sans mots soulignés ni conseils. Les alertes ne changent jamais
  document.documentElement.dataset.aide = A.store.get('aide', '');
  document.addEventListener('click', async (e) => {
    const b = e.target.closest && e.target.closest('.x-quoi'); if (!b) return;
    const o = b.getAttribute('aria-expanded') !== 'true'; if (!o) { b.setAttribute('aria-expanded', 'false'); b.nextElementSibling?.remove(); return; }
    b.setAttribute('aria-expanded', 'true'); const d = el('div', 'x-dit', '<p>Un instant…</p>'); d.setAttribute('role', 'note'); b.after(d);
    try { if (!window.AWW_explique) await window.AWW_kit.lire('script', 'src', 'redesign/explique.js'); d.innerHTML = window.AWW_explique(b.dataset.quoi).map(([t, x]) => `<p><b>${t}</b> ${esc(x)}</p>`).join(''); } catch (x) { console.error('explications', x); d.innerHTML = '<p>Explication non chargée : vérifie le réseau.</p>'; }
  });

  // alertes du vol, une seule liste pour l'écran Résultat et « Je pars » : rouges (bloquantes), puis tout ce qui est à surveiller
  function points(trip) {
    const V = trip.map(PV.verdict), al = trip.map(PV.alertsOf), et = (i) => (trip.length > 1 ? `étape ${i + 1} : ` : '');
    const rouges = V.flatMap((v, i) => v.all.slice(0, v.red).map((x) => et(i) + x)), autres = V.flatMap((v, i) => v.all.slice(v.red).map((x) => et(i) + x)), pleins = trip.flatMap((b, i) => (b.fuelNote && !b.fuelNote.ok ? [et(i) + b.fuelNote.txt] : []));
    const forts = [...new Set(al.flatMap((a, i) => a.filter((x) => forte(x) && !V[i].all.includes(x)).map((x) => (al.every((y) => y.includes(x)) ? '' : et(i)) + x)))];
    const plusSur = [...new Set(al.flatMap((a, i) => a.filter((x) => PV.rang(x) === 1 && !V[i].all.includes(x)).map((x) => et(i) + x)).filter((x) => !forts.some((y) => x.endsWith(y))))];
    return { V, al, et, rouges, autres, pleins, forts, plusSur };
  }
  window.AWW_points = { points, alerteHtml, listeHtml, resumeHtml, neufs };   // redesign/depart.js

  // tronçons de la météo de route : un point tous les ~12 NM, chacun vaut jusqu'à mi-chemin du suivant ; point sans visibilité ni nuages : non calculé (-1), jamais vert
  const niveau = (p) => (p.level > 0 ? p.level : p.vis == null || p.low == null ? -1 : 0);
  function troncons(pts, total) {
    const out = [];
    (pts || []).forEach((p, i) => {
      const a = i ? (pts[i - 1].along + p.along) / 2 : 0, z = i < pts.length - 1 ? (p.along + pts[i + 1].along) / 2 : total, lv = niveau(p), d = out[out.length - 1];
      if (d && d.lv === lv) d.z = z; else out.push({ a, z, lv });
    });
    return out.length ? out : [{ a: 0, z: total, lv: -1 }];
  }
  console.assert((() => { const P = (along, level, vis = 9999) => ({ along, level, vis, low: 10 }), r = troncons([P(0, 0), P(10, 0), P(20, 2), P(30, 0, null)], 30);
    return r.map((x) => `${x.a}-${x.z}:${x.lv}`).join() === '0-15:0,15-25:2,25-30:-1' && troncons(null, 30)[0].lv === -1; })(), 'troncons : non calculé jamais vert');

  // parties de la route concernées par une raison bloquante du calcul (⛔ ou branche sans altitude possible). Affichage seulement : le classement météo ne change pas
  function bloques(b, stop) {
    const R = []; let acc = 0;
    b.legs.forEach((l, i) => { const c = b.optAlt && b.optAlt.plan[i]; if (c && c.hard.length) R.push({ a: acc, z: acc + l.dist, mot: 'aucune altitude possible' }); acc += l.dist; });
    (b.zones || []).filter((x) => x.crossed && x.z.poly && stop.some((s) => s.includes(`${x.z.id} ${x.z.name} (`) || s.includes(`${x.z.name} (${x.z.id},`))).forEach((x) => {
      let d0 = 0, a = null, z = null;
      b.legs.forEach((l) => { const n = Math.max(1, Math.ceil(l.dist * 4)); for (let k = 0; k <= n; k++) if (PV.inPoly([l.a[0] + (l.b[0] - l.a[0]) * k / n, l.a[1] + (l.b[1] - l.a[1]) * k / n], x.z.poly)) { const d = d0 + l.dist * k / n; a = a ?? d; z = d; } d0 += l.dist; });
      if (a == null) a = z = Math.min(...x.z.poly.map((p) => PV.routeDist(p, b.pts)).sort((p, q) => p.d - q.d).slice(0, 1).map((p) => p.along));   // zone seulement effleurée
      R.push({ a: Math.max(0, a - .5), z: Math.min(acc, z + .5), mot: `zone ${x.z.id}` });
    });
    return R;
  }
  // tronçons météo, coupés là où une raison bloquante commence ou finit : le bloquant l'emporte
  function avecBloques(T, R) {
    const out = [];
    T.forEach((t) => [t.a, t.z, ...R.flatMap((r) => [r.a, r.z])].filter((x) => x >= t.a && x <= t.z).sort((x, y) => x - y).forEach((x, i, B) => {
      if (!i || x - B[i - 1] < .01) return;
      const a = B[i - 1], m = (a + x) / 2, r = R.find((y) => m > y.a && m < y.z), d = out[out.length - 1], n = { a, z: x, lv: r ? 2 : t.lv, bl: r ? r.mot : '' };
      if (d && d.lv === n.lv && d.bl === n.bl) d.z = x; else out.push(n);
    }));
    return out;
  }
  console.assert((() => { const f = (T, R) => avecBloques(T, R).map((x) => `${x.a}-${x.z}:${x.bl || x.lv}`).join();
    return f([{ a: 0, z: 10, lv: 0 }, { a: 10, z: 30, lv: 1 }], [{ a: 5, z: 20, mot: 'zone' }]) === '0-5:0,5-20:zone,20-30:1' && f([{ a: 0, z: 10, lv: -1 }], []) === '0-10:-1' && f([{ a: 0, z: 10, lv: 0 }, { a: 10, z: 30, lv: 1 }], [{ a: 0, z: 30, mot: 'x' }]) === '0-30:x'; })(), 'avecBloques : le bloquant l\'emporte sur la météo');

  // sources du ciel (3.8) : météo de route de toutes les étapes, METAR et TAF des terrains à l'heure de passage
  function sources(trip, now = Date.now()) {
    const S = [], vus = new Set(), m0 = Object.keys(A.metars).length, t0 = Object.keys(A.tafs).length;
    for (const b of trip) {
      const P = b.wxRoute && b.wxRoute.pts, w = b.wxRoute && b.wxRoute.worst;
      if (!P || !P.length || P.some((p) => niveau(p) < 0)) S.push({ label: 'prévision du vol non calculée', missing: true });
      if (P && P.length) {
        const p = P.reduce((x, y) => (y.level > x.level ? y : x)), label = w ? `prévision du vol, point le plus mauvais : ${p.why.join(', ') || SIGNE[p.level][1]}, vers ${Math.round(p.along)} NM à ${utc(p.at)}` : 'prévision du vol';
        S.push({ label, route: w || 0 });
        const why = P.flatMap((x) => x.why || []).join(' '); if (/orage/.test(why)) S.push({ label, raw: 'TS' }); else if (/pluie/.test(why)) S.push({ label, raw: 'RA' });
      }
      for (const t of [b.depInfo, b.arrInfo, b.altInfo].filter(Boolean)) {
        const k = t.id + +t.when; if (vus.has(k)) continue; vus.add(k);
        const m = A.metars[t.id], f = A.tafs[t.id], w0 = +t.when, h = (s) => new Date(s * 1000).toISOString().slice(11, 16) + 'Z';
        if (Math.abs(w0 - now) <= 72e5) {   // METAR : pour un passage dans les 2 h
          if (m) S.push(now - m.obsTime * 1000 <= 54e5 ? { label: `METAR ${t.id} ${h(m.obsTime)}`, raw: m.rawOb, cat: m.fltCat } : { label: `METAR ${t.id}`, missing: true });
          else if (!m0) S.push({ label: `METAR ${t.id}`, missing: true });
        }
        if (!f || !f.rawTAF) { if (!t0) S.push({ label: `TAF ${t.id}`, missing: true }); continue; }
        if (f.validTimeTo * 1000 < now) { S.push({ label: `TAF ${t.id}`, missing: true }); continue; }
        const g = (PV.tafGroups(f) || []).filter((x) => x.from <= w0 + 36e5 && x.to >= w0 - 36e5);
        if (!g.length || w0 > f.validTimeTo * 1000) continue;   // le TAF ne va pas jusqu'à ce vol : la météo de route couvre le terrain
        const H = A.tafHours(f.rawTAF, now).filter((x) => Math.abs(x.h + 18e5 - w0) <= 54e5).flatMap((x) => [x.c, x.t]).filter(Boolean), cat = ['LIFR', 'IFR', 'MVFR', 'VFR'].find((c) => H.includes(c));
        S.push({ label: `TAF ${t.id} vers ${utc(t.when)}`, raw: g.flatMap((x) => x.toks).join(' '), cat });
      }
    }
    return S;
  }

  // frise : heures et points, vent, coupe (relief, base des nuages, route), puis météo par tronçon. Dessinée à la largeur réelle : le texte garde sa taille sur téléphone
  function frise(b, W) {
    const stop = PV.alertsOf(b).filter((x) => /^⛔/.test(x)), rouge = (id) => stop.some((s) => new RegExp(`(^|[^\\w-])${id.replace(/[^\w-]/g, '\\$&')}($|[^\\w-])`).test(s));   // point ou terrain cité par une alerte bloquante
    const v = b.vprofile, tot = (v && v.total) || b.totDist, L = 12, R = 12, H = 264, y0 = 88, y1 = 200, X = (nm) => L + nm / tot * (W - L - R), n1 = (x) => x.toFixed(1), out = [];
    const P = [{ id: b.ids[0], x: 0, at: b.depT }]; let acc = 0;
    b.legs.forEach((l) => { acc += l.dist; P.push({ id: l.to, x: acc, at: l.eto }); });
    const pris = [], libre = (a, z, k) => { if (a < 0 || z > W || pris.some((r) => r.k === k && a < r.z + 6 && z > r.a - 6)) return false; pris.push({ a, z, k }); return true; };
    const D = P.length - 1;
    [0, D, ...P.keys()].filter((i, k, t) => t.indexOf(i) === k).forEach((i) => {
      const p = P[i], bout = i === 0 || i === D, w = bout ? 74 : 44, an = i === 0 ? 'start' : i === D ? 'end' : 'middle', x = X(p.x), a = i === 0 ? x : i === D ? x - w : x - w / 2;
      out.push(`<path class="r-pt" d="M${n1(x)} ${y0}V${y1}"/>`);
      if (libre(a, a + w, 'h')) out.push(`<text class="r-h" x="${n1(x)}" y="15" text-anchor="${an}">${lt(p.at)}</text><text class="r-z" x="${n1(x)}" y="30" text-anchor="${an}">${utc(p.at)}</text><text class="r-n${rouge(p.id) ? ' r-nr' : ''}" x="${n1(x)}" y="46" text-anchor="${an}">${rouge(p.id) ? '✕ ' : ''}${esc(p.id)}</text>`);
    });
    acc = 0;
    b.legs.forEach((l) => {   // vent de la branche : trait vers d'où il vient, sans pointe, et valeurs écrites
      const x = X(acc + l.dist / 2), d = l.wind && l.wind.dir * Math.PI / 180; acc += l.dist;
      if (!libre(x - 36, x + 36, 'v')) return;
      out.push(l.wind ? `<path class="r-vt" d="M${n1(x - 26)} 66l${n1(8 * Math.sin(d))} ${n1(-8 * Math.cos(d))}"/><circle class="r-vc" cx="${n1(x - 26)}" cy="66" r="2.6"/><text class="r-v" x="${n1(x - 14)}" y="70">${pad3(l.wind.dir)}/${Math.round(l.wind.spd)}</text>` : `<text class="r-v" x="${n1(x)}" y="70" text-anchor="middle">vent —</text>`);
    });
    const alt = b.legs.map((l) => l.ft || b.f.ft), top = Math.max(...alt, v ? v.maxTer : 0) + 1500, Y = (ft) => y1 - Math.max(0, Math.min(ft, top)) / top * (y1 - y0), pts = (b.wxRoute && b.wxRoute.pts) || [];
    out.push(`<rect class="r-air" x="${L}" y="${y0}" width="${W - L - R}" height="${y1 - y0}" rx="8"/>`);
    let base = null;
    pts.forEach((p, i) => {   // couche annoncée seulement si le modèle donne au moins 50 % de nuages bas (même seuil que le calcul météo)
      if (!(p.low >= 50) || p.baseAmsl == null || p.baseAmsl > top) return;
      const a = i ? (pts[i - 1].along + p.along) / 2 : 0, z = i < pts.length - 1 ? (p.along + pts[i + 1].along) / 2 : tot, y = Y(p.baseAmsl), h = y - y0;   // sommet inconnu : la couche s'estompe vers le haut
      if (!base || p.baseAmsl < base.ft) base = { ft: p.baseAmsl, x: X((a + z) / 2), y };
      out.push(`<rect class="r-nua" x="${n1(X(a))}" y="${n1(y - h)}" width="${n1(X(z) - X(a))}" height="${n1(Math.max(h, 2))}"/>`);
    });
    if (v) {
      v.conflicts.forEach((c) => { const x = X(c.from), w = Math.max(3, X(c.to) - x), ya = Y(c.upper + (c.aglU ? Math.max(0, ...c.ter) : 0)), yb = Y(c.lower + (c.aglL ? Math.min(...c.ter) : 0)), nm = esc(c.name.slice(0, Math.floor(w / 7.6)));
        out.push(`<rect class="r-esp${c.cls ? '' : ' r-zone'}" x="${n1(x)}" y="${n1(ya)}" width="${n1(w)}" height="${n1(Math.max(2, yb - ya))}"><title>${esc(c.name)}</title></rect>${w > 60 && libre(x, x + w, 'e' + Math.round(ya)) ? `<text class="r-et" x="${n1(x + 4)}" y="${n1(ya + 12)}">${nm}</text>` : ''}`); });
      out.push(`<path class="r-rel" d="M${L} ${y1}${v.profile.map((p) => `L${n1(X(p.along))} ${n1(Y(p.ft))}`).join('')}L${W - R} ${y1}Z"/>`);
    } else out.push(`<text class="r-v" x="${W / 2}" y="${y1 - 8}" text-anchor="middle">Relief non disponible</text>`);
    acc = 0;
    out.push(`<path class="r-rte" d="${b.legs.map((l, i) => { const a = acc; acc += l.dist; return `${i ? 'L' : 'M'}${n1(X(a))} ${n1(Y(alt[i]))}H${n1(X(acc))}`; }).join('')}"/><text class="r-rt" x="${L + 8}" y="${n1(Y(alt[0]) - 7)}">route ${alt[0]} ft</text>`);
    if (base) out.push(`<text class="r-bt" x="${n1(Math.max(86, Math.min(W - 86, base.x)))}" y="${n1(Math.min(y1 - 6, base.y + 14))}" text-anchor="middle">base ~${base.ft} ft (modèle)</text>`);
    const T = avecBloques(troncons(pts, tot), bloques(b, stop));
    T.forEach((t) => { const x = X(t.a) + 1, w = Math.max(3, X(t.z) - X(t.a) - 2), mot = t.bl ? [`Bloquant : ${t.bl}`, 'Bloquant'].find((m) => w > m.length * 7 + 24) || '' : t.lv < 0 ? 'non calculé' : w > 120 ? SIGNE[t.lv][1] : '';
      out.push(`<rect class="r-tr" data-lv="${t.lv}" x="${n1(x)}" y="212" width="${n1(w)}" height="24" rx="6"/>${w > 16 ? `<text class="r-tt" data-lv="${t.lv}" x="${n1(x + w / 2)}" y="228" text-anchor="middle">${t.lv < 0 ? (w > 74 ? mot : '?') : SIGNE[t.lv][0] + (mot ? ' ' + mot : '')}</text>` : ''}`); });
    const dit = T.map((t) => `de ${Math.round(t.a)} à ${Math.round(t.z)} NM ${t.bl ? `bloquant, ${t.bl}` : t.lv < 0 ? 'non calculé' : SIGNE[t.lv][1]}`).join(', ');
    return `<svg viewBox="0 0 ${W} ${H - 24}" width="${W}" height="${H - 24}" role="img" aria-label="Frise du vol ${esc(b.ids.join(', '))} : ${dit}${base ? `. Base des nuages la plus basse ${base.ft} pieds, estimée par le modèle` : ''}"><defs><pattern id="r-hach" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="6" height="6" fill="#8993A3"/><path d="M0 0V6" stroke="#5A6578" stroke-width="4"/></pattern><linearGradient id="r-nuage" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="#8492A8" stop-opacity=".9"/><stop offset="1" stop-color="#8492A8" stop-opacity=".25"/></linearGradient></defs>${out.join('')}</svg>`;
  }

  const une = (t, v, s, cl = '') => `<div class="r-case${cl}"><small>${t}</small><b>${v}</b><span>${s}</span></div>`;
  function cases(b) {
    const F = PV.fuelLines(b), n = b.night, M = Math.round(b.mb.mass), mx = b.f.T.mtow, cg = [b.mb.status(b.mb.cg, b.mb.mass), b.mb.ldgCg != null ? b.mb.status(b.mb.ldgCg, b.landMass) : 'ok'];
    const cgT = cg.includes('out') ? 'centrage hors limites' : cg.includes('unknown') ? 'centrage non vérifié' : 'centrage dans les limites';
    return une('Durée', hhmm(Math.round((b.eta - b.depT) / 6e4)), `${lt(b.depT)} → ${lt(b.eta)}, heure locale<br>${utc(b.depT)} → ${utc(b.eta)}<br>${b.totDist.toFixed(0)} NM`)
      + une('Carburant requis', `${F.total} L`, `à bord ${F.loaded} L<br>${F.margin < 0 ? `manque ${-F.margin} L` : `marge ${F.margin} L`}<br>${F.short ? `<em>réserve relevée à ${F.R.min} min (réglage ${esc(b.f.res)} min)</em>` : `réserve ${F.R.min} min comprise`}`, F.margin < 0 ? ' r-stop' : '')
      + une('Masse au décollage', `${M} kg`, `maxi ${mx} kg<br>${cgT}${PV.store.get('loadSeen', false) ? '' : '<br><em>chargement par défaut, non vérifié</em>'}`, M > mx || cg.includes('out') ? ' r-stop' : cg.includes('unknown') ? ' r-att' : '')
      + (!n ? une('Heure limite', '—', 'nuit aéro non calculée', ' r-att') : n.late || n.firstDark || n.early ? une('Nuit aéro', utc(n.night), 'vol de nuit, au moins en partie', ' r-att')
        : une('Départ au plus tard', lt(n.latestDep), `locale · ${utc(n.latestDep)}<br>pour arriver de jour à ${esc(b.f.arr)}, sans marge<br>nuit aéro ${utc(n.night)}`));
  }
  // première étape : la plus tôt des limites du voyage entier (nuit, météo heure par heure, zones) ; rien de plus tôt que la nuit : la case d'origine reste
  function caseLimite(trip) {
    const x = PV.limite(trip), nuit = x.nuit.length ? `<br><em>vol de nuit, au moins en partie : ${esc(x.nuit.join(', '))}</em>` : '', q = nuit + (x.doute.length ? `<br><em>à vérifier : ${esc(x.doute.join(', '))}</em>` : '') + (x.jusqu ? `<br>météo contrôlée jusqu'à ${lt(x.jusqu)}` : '');
    if (x.deja) return une('Départ au plus tard', 'À revoir', `à l'heure prévue : ${esc(x.why)}${q}`, ' r-att');
    return x.at ? une('Départ au plus tard', lt(x.at), `locale · ${utc(x.at)}<br>${esc(x.why)}${/^pour/.test(x.why) ? ', sans marge' : ''}${q}`, nuit ? ' r-att' : '') : '';
  }
  // plan B : deux terrains préparés, avec ce qui ne va pas et ce qui n'a pas pu être contrôlé
  function planB(b) {
    let L = []; try { L = PV.deroutements(b); } catch (e) { console.error('plan B', e); }
    return `<section class="r-carte r-pb"><h3>Plan B : si tu ne peux pas continuer</h3>${L.length ? `<ul>${L.map((x) => `<li><div><b>${esc(x.a.name)}</b> <span>${esc(x.a.icao)}, ${x.ou === 'demi-tour' ? 'demi-tour, depuis la moitié de ta route' : x.ou === 'route' ? `depuis le mille ${Math.round(x.nm)} de ta route` : `depuis ${esc(b.f.arr)}`}</span><p>${x.cap == null ? 'cap à vérifier' : `route ${pad3(x.cap)}°`} · ${x.d.toFixed(0)} NM · ${x.min} min · il te resterait ${x.reste} L${x.len ? ` · piste ${x.len} m` : ''}</p>${x.why.length ? `<p class="r-rouge">${esc(x.why.join(', '))}</p>` : ''}${x.doute.length ? `<p class="p-att">À vérifier : ${esc(x.doute.join(', '))}</p>` : ''}</div></li>`).join('')}</ul><p>Gardés pour le vol : bouton « Terrains » du mode en vol. Lis leur carte VAC avant de partir.</p>` : '<p>Aucun terrain trouvé près de la route ni de l\'arrivée : choisis-en un toi-même sur la carte.</p>'}</section>`;
  }

  // changements depuis la dernière préparation, en trois lignes ; un changement d'un autre genre a sa propre ligne, jamais perdu
  const GENRES = [['NOTAM', /^NOTAM|^Nouveau NOTAM|^(Nouvelle alerte|Alerte levée) : .*NOTAM/], ['Zones', /^AZBA|SUP AIP|\b(ZRT|RTBA|AZBA|CTR|TMA|SIV|[Zz]one)\b/], ['Météo', /^(Météo|GRAMET|Rafales|TAF|Temps de vol)|\b(TAF|METAR|SIGMET|TEMSI|[Vv]ent|[Gg]ivrage|[Oo]rage|plafond|visibilité|[Nn]uages?)\b/]];
  function resume(L) {
    const g = { 'Météo': [], NOTAM: [], Zones: [], Autre: [] }; L.forEach((x) => g[(GENRES.find(([, re]) => re.test(x.t.replace(/^étape \d+ : /, ''))) || ['Autre'])[0]].push(x));
    return Object.entries(g).filter(([k, l]) => l.length || k !== 'Autre').map(([k, l]) => { const a = l.filter((x) => x.k === 'add'), p = a[0] || l[0]; return { k, lv: a.length ? 1 : 0, n: l.length, t: !l.length ? 'rien de nouveau' : p.t + (l.length > 1 ? ` (et ${l.length - 1} autre${l.length > 2 ? 's' : ''})` : '') }; });
  }
  console.assert((() => { const f = (...t) => resume(t.map((x) => ({ k: 'add', t: x }))).map((x) => `${x.k}${x.n}`).join(); return f() === 'Météo0,NOTAM0,Zones0' && f('Nouveau NOTAM A1/26 : TAF', 'AZBA R 46 : aucun créneau → 10:00', 'Nouvelle alerte : TAF LFBZ vers 14:00Z : TS.', 'étape 2 : Rafales max sur la route : 10 → 22 kt') === 'Météo2,NOTAM1,Zones1' && f('Nouvelle alerte : masse 1120 kg') === 'Météo0,NOTAM0,Zones0,Autre1'; })(), 'resume : trois lignes, rien de perdu');
  function resumeHtml(L) { return `<ul class="r-3l">${resume(L).map((x) => `<li data-lv="${x.lv}"><b>${x.k}</b><span>${esc(x.t)}</span></li>`).join('')}</ul>`; }

  const PART = ['#1F6FEB', '#7A5AF0', '#6B7A94', '#12803A'];
  function cartes(b) {   // grand écran : log, carburant et centrage à côté de la frise ; téléphone : dans l'onglet Résumé
    const F = PV.fuelLines(b), res = b.resFuel + (b.wxRes ? b.wxRes.L : 0), dg = b.altLeg ? b.altLeg.fuel : 0, Q = [['Étape', b.totFuel], ['Dégagement', dg], ['Réserves', res], ['Marge', Math.max(0, F.margin)]].map((x, i) => [...x, PART[i]]).filter((x) => x[1] > 0), S = Q.reduce((s, x) => s + x[1], 0) || 1;
    return `<section class="r-carte"><h3>Log de nav</h3><table><tr><th>Branche</th><th>Alt. séc.</th><th>Cap</th><th>NM</th><th>Min</th></tr>${b.legs.map((l) => `<tr><td>${esc(l.from)}→${esc(l.to)}</td><td>${l.safe ? l.safe.alt : 'non calculée'}</td><td>${pad3(l.hm)}°</td><td>${l.dist.toFixed(0)}</td><td>${l.min}</td></tr>`).join('')}</table></section>
      <section class="r-carte"><h3>Carburant</h3><div class="r-barre">${Q.map(([, l, c]) => `<i style="flex:${l / S};background:${c}"></i>`).join('')}</div><ul>${Q.map(([k, l, c]) => `<li><i style="background:${c}"></i>${k} <b>${l} L</b></li>`).join('')}${F.margin < 0 ? `<li class="r-rouge">Manque <b>${-F.margin} L</b></li>` : ''}</ul></section><section class="r-carte r-cg"><h3>Masse et centrage</h3></section>`;
  }

  let vivant = false;
  // l'écran prend toute la place tant que le résultat est affiché ; formulaire, fiche d'un terrain ou carte : panneau habituel
  const mode = () => {
    const d = $('#detail'), w = $('#pf-formwrap'), on = !d.hidden && !!d.querySelector('#pf-out > .aww-r') && !!w && w.hidden;
    if (on === document.body.classList.contains('aww-resultat')) return;
    document.body.classList.toggle('aww-resultat', on);
    if (on || d.hidden) document.querySelectorAll('#aww-nav [data-rub]').forEach((x) => (x.dataset.rub === (on ? 'preparer' : 'carte') ? x.setAttribute('aria-current', 'page') : x.removeAttribute('aria-current')));
    if (on) $('#detail-body').scrollTop = 0;
  };
  if (typeof MutationObserver !== 'undefined') new MutationObserver(mode).observe($('#detail'), { attributes: true, attributeFilter: ['hidden'], childList: true, subtree: true });
  // revenir de la carte au résultat sans tout recalculer (bouton Préparer)
  window.AWW_revoir = () => { const d = $('#detail'); if (!vivant || !d.querySelector('#pf-out > .aww-r')) return false; if (!d.hidden) return false; d.hidden = false; mode(); return true; };
  window.addEventListener('aww-clear', () => { vivant = false; });

  // premier terrain d'arrivée déjà visité : une approche gardée, une note, ou un vol suivi qui y arrivait (redesign/memoire.js)
  const connuIci = (ids) => connu(ids, (A.store.get('atterr', null) || {}).L || [], A.store.get('adnotes', {}), A.store.get('apres.vols', []));
  // arrivées jamais visitées, sauf le terrain d'où part le vol (redesign/premiere.js)
  function neufs(trip) { return trip.map((b) => b.f.arr).filter((i) => i !== trip[0].f.dep && !connuIci([i])); }
  const connu = (ids, L, notes, vols) => ids.find((i) => L.some((x) => x.ap === i) || notes[i] || vols.some((v) => v && v.vol && (v.vol.route || []).some((r) => r.arr === i))) || '';
  console.assert(connu(['A', 'B'], [{ ap: 'B' }], {}, []) === 'B' && connu(['A'], [], { A: 'x' }, []) === 'A' && connu(['A'], [], {}, [{ vol: { route: [{ arr: 'A' }] } }]) === 'A' && connu(['A'], [], {}, [null, {}]) === '', 'terrain déjà visité');
  function range(trip, out) {
    const { V, al, et, rouges, autres, pleins, forts, plusSur } = points(trip), lv = Math.max(...V.map((v) => v.lv));
    // un seul classement, celui du verdict : à régler (raisons rouges), à surveiller (le reste du verdict et des alertes), bon à savoir
    const vus = visibles(autres, rouges.length), reste = [...autres.filter((x) => !vus.includes(x)), ...plusSur], stop = rouges.length, sur = autres.length + pleins.length + plusSur.length + forts.filter((x) => PV.rang(x.replace(/^étape \d+ : /, '')) === 1).length, info = al.flat().filter((x) => !PV.rang(x)).length;
    const vieux = out.querySelector('.verdict'), li = (c) => (x) => `<li class="${c}">${alerteHtml(x, c === 'r-non')}</li>`;
    const deja = connuIci(trip.map((b) => b.f.arr)), neuf = neufs(trip)[0];
    const lent = plusLent(trip, (A.store.get('allure', null) || {}).C), sec = lent && lent.court > 0;
    const r = el('div', 'aww-r'), haut = el('div', 'r-haut'), ciel = window.AWW_sky.skyOf({ sources: sources(trip), night: trip.some((b) => b.night && (b.night.late || b.night.firstDark || b.night.early)), personalWind: +PV.store.get('minima', {}).wind || null });
    haut.innerHTML = `<section class="r-verdict" data-lv="${lv}"><span class="r-rond" aria-hidden="true">${['✓', '!', '✕'][lv]}</span><div><h2>${esc(vieux.querySelector('.vd-txt > b').textContent)}</h2>
        <p class="r-faire">${esc(faire(lv, lv === 2 ? rouges : autres))}</p></div>
        ${sec || rouges.length + vus.length + pleins.length + forts.length ? `<ul>${rouges.map(li('r-non')).join('')}${sec ? `<li class="r-att"><b>D'après tes vols, ta marge de carburant ne suffit pas</b>Il manquerait ${lent.court} L. Ce verdict ne le compte pas.</li>` : ''}${listeHtml([...pleins, ...vus, ...forts], (h) => `<li class="r-att">${h}</li>`)}</ul>` : ''}${reste.length ? `<details><summary>+ ${reste.length} point${reste.length > 1 ? 's' : ''} à surveiller</summary><ul>${listeHtml(reste, (h) => `<li class="r-att">${h}</li>`)}</ul></details>` : ''}
        <p class="r-note">Synthèse automatique : la décision reste celle du pilote (TEMSI, TAF, NOTAM du jour).</p></section>
      ${stop + sur + info ? `<button type="button" class="r-alertes"><span>${[stop && `${stop} à régler`, sur && `${sur} à surveiller`, info && `${info} bon${info > 1 ? 's' : ''} à savoir`].filter(Boolean).join(', ')}</span><i aria-hidden="true">›</i></button>` : ''}
      ${lent ? `<button type="button" class="r-alertes" data-a="allure"><b>D'après tes vols : compte ${lent.m} min et ${lent.l} L de plus</b><span>${lent.d} kt de moins que prévu sur ${lent.n} vols${lent.s ? '' : ', mesurés avec le vent prévu'}. Non compté dans le verdict ni dans le carburant</span><i aria-hidden="true">›</i></button>` : ''}
      <h3 class="r-suivant">Pour aller plus loin</h3>
      <button type="button" class="r-alertes" data-a="repeter"><b>S'entraîner sur ce vol</b><span>${trip[0].f.dep === trip[trip.length - 1].f.arr ? '3D, vol à blanc, quiz' : '3D, vol à blanc, quiz, retour'}</span><i aria-hidden="true">›</i></button>
      <button type="button" class="r-alertes" data-a="etsi"><b>Et si ?</b><span>Un passager, une autre altitude, une autre heure : compare</span><i aria-hidden="true">›</i></button>
      <button type="button" class="r-alertes" data-a="portes"><b>Les portes qui se ferment</b><span>Jusqu'à quand tu peux rentrer, ou te poser ailleurs</span><i aria-hidden="true">›</i></button>
      <button type="button" class="r-alertes" data-a="sialors"><b>Tes « si… alors »</b><span>Décide tes limites maintenant, le site te les relit en vol</span><i aria-hidden="true">›</i></button>
      ${neuf ? `<button type="button" class="r-alertes" data-a="premiere"><b>Première fois à ${esc((A.aptByIcao[neuf] || {}).name || neuf)}</b><span>Le terrain, ses pièges et l'arrivée en 3D, en trois minutes</span><i aria-hidden="true">›</i></button>` : ''}
      ${deja ? `<button type="button" class="r-alertes" data-a="memoire"><b>Tu connais ${esc(deja)}</b><span>Ta dernière arrivée, ta trace et ta note</span><i aria-hidden="true">›</i></button>` : ''}
      ${trip.some((b) => PV.isNightFlight(b.night)) ? '<button type="button" class="r-alertes" data-a="nuit"><b>Fiche nuit</b><span>Lune, nuages, terrains agréés, expérience</span><i aria-hidden="true">›</i></button>' : ''}
      ${trip.length > 1 ? `<div class="r-etapes" role="group" aria-label="Étapes">${trip.map((b, i) => { const v = V[i]; return `<button type="button" data-et="${i}">${esc(b.f.dep)} → ${esc(b.f.arr)}<small>${['✓ rien de bloquant', '! à surveiller', `✕ ${v.red} à régler`][v.lv]}</small></button>`; }).join('')}</div>` : ''}`;
    if (window.AWW_fil) haut.prepend(window.AWW_fil('verifier', trip)); r.append(haut);
    // points faibles vus dans « Cherche l'erreur » : rappelés ici avec les chiffres de ce vol. L'exercice n'est lu que s'il y a eu des erreurs
    if (A.store.get('cherche', []).filter((x) => !x.ok).length > 1 && window.AWW_kit) window.AWW_kit.lire('script', 'src', 'redesign/cherche.js').then(() => { const R = window.AWW_cherche.rappel(trip, A.store.get('cherche', [])); if (R.length) haut.querySelector('.r-verdict').after(...R.map((x) => { const n = el('button', 'r-alertes r-rappel', `<b>${esc(x.t)}</b><span>${esc(x.s)}</span><i aria-hidden="true">›</i>`); n.type = 'button'; n.dataset.a = 'cherche'; return n; })); }).catch((e) => console.warn('rappel', e));
    const blocs = trip.map((b, i) => {
      const c = b.changes, e = b.ens, dr = el('div', 'r-vue'), ga = el('div', 'r-onglets');
      dr.innerHTML = `<section class="r-frise"><div class="r-dessin"></div>
          <p>Coupe : relief réel, base des nuages estimée (modèle). ✓ VFR favorable · ! marginal · ✕ défavorable, prévu à l'heure de passage. <b>✕ Bloquant</b> : une raison de ne pas partir touche ce tronçon.</p>
          <p>${e && !e.err ? `<b>Chance VFR ${e.both} %</b> : part des ${e.n} scénarios ECMWF qui gardent partout un plafond au-dessus de 1500 ft sol et des rafales sous 25 kt à l'heure de passage.` : '<b>Chance VFR —</b> : non disponible.'}</p></section>
        <section class="r-cases">${cases(b)}</section><div class="r-cartes">${cartes(b)}</div>${planB(b)}`;
      if (!i) { const c4 = caseLimite(trip); if (c4) dr.querySelector('.r-cases').lastElementChild.outerHTML = c4; }
      const w = i || trip.length > 1 ? out.querySelectorAll('details.stage')[i].querySelector('.tabwrap') : out.querySelector('.tabwrap'), res = w.querySelector('[data-tabp="res"]'), sec = w.querySelector('.tab[data-tab="sec"]'), rte = w.querySelector('.tab[data-tab="route"]');
      return { b, c, dr, ga, w, res, sec, rte };
    });
    // à partir d'ici on déplace les éléments du résultat (jamais recréés : leurs boutons sont déjà branchés)
    const plus = el('div', 'r-plus', [['partage', 'Partager', 'vers ton appli, un ami, ton instructeur'], ['suivi', 'Me prévenir', 'si la météo ou un NOTAM change']].map(([k, t, s]) => `<details data-g="${k}"><summary><b>${t}</b><small>${s}</small></summary></details>`).join('') + '<section data-g="calcul"></section>'), groupe = (k) => plus.querySelector(`[data-g="${k}"]`); plus.hidden = true; plus.id = 'aww-r-plus';
    blocs.forEach((x, i) => {
      if (x.sec && x.rte) x.rte.before(x.sec);   // Avion · Météo · Sécurité · Route · Terrains (avec la radio)
      const nomme = (k, t) => { const o = x.w.querySelector(`.tab[data-tab="${k}"]`), m = o && [...o.childNodes].find((y) => y.nodeType === 3 && y.textContent.trim()); if (m) m.textContent = t; return o; }, ra = nomme('radio', 'Radio'), pr = x.w.querySelector('[data-tabp="radio"]'), pa = x.w.querySelector('[data-tabp="ad"]');
      nomme('res', 'Avion'); if (ra && pr && pa) { pa.append(el('h4', 'r-radio', 'Radio'), ...pr.childNodes); ra.remove(); pr.remove(); nomme('ad', 'Terrains et radio'); }
      const h = x.c && [...x.res.querySelectorAll('h4')].find((y) => /^Changements depuis/.test(y.textContent));
      if (h) {   // changements depuis le briefing : sous le verdict, ouverts si la situation se dégrade
        const d = el('details', 'r-chg'), s = el('summary', '', esc(et(i) + (x.c.trend === 'dégradation' ? 'Situation dégradée : tout lire' : 'Tout lire'))); d.append(s);
        while (h.nextElementSibling && h.nextElementSibling.matches('.warn, .okk') && !/^📝/.test(h.nextElementSibling.textContent)) d.append(h.nextElementSibling);
        h.remove(); d.append(el('p', 'r-note', 'Comparé à ta dernière préparation de ce vol, vieille de plus de 45 min.')); const z = el('section', 'r-chg', resumeHtml(x.c.list.concat(x.c.tafs))); z.prepend(el('h3', '', esc(h.textContent.replace(/^Changements depuis le briefing du/, `${trip.length > 1 ? `Étape ${i + 1} : ce` : 'Ce'} qui a changé depuis le`)))); d.className = ''; z.append(d); haut.querySelector('.r-verdict').after(z);
      }
      const cg = x.res.querySelector('svg[aria-label="Enveloppe de centrage"]'); x.dr.querySelector('.r-cg').append(cg ? cg.cloneNode(true) : el('p', '', 'Enveloppe non tracée : bras de levier inconnus.'));
      const L = [...x.res.querySelectorAll('.send-row > *, .more-act .row > *')], va = (k, ids) => { const g = el('div', 'row r-plus__et'); g.dataset.et = i; g.append(...L.filter((y) => ids.some((id) => (y.id || y.querySelector('select')?.id || '').startsWith(`pf-${id}-`)))); if (g.children.length) groupe(k).append(g); };
      va('partage', ['send', 'app', 'share']); va('suivi', ['ics', 'watch']); va('calcul', ['knee', 'routes', 'update', 'logit']);
      const maj = groupe('calcul').querySelector('[id^="pf-update-"]'); if (maj) maj.textContent = 'Recalculer avec la météo du moment'; const lien = groupe('partage').querySelector('button[id^="pf-share-"]'); if (lien) lien.textContent = 'Envoyer un lien';
      x.res.querySelectorAll('.send-row, .more-act').forEach((y) => { y.hidden = true; });   // reste « Mode en vol », déjà au-dessus
      x.ga.append(x.w); x.dr.dataset.et = x.ga.dataset.et = i; r.append(x.dr, x.ga);
    });
    // voyage : tableau des étapes, avitaillement, coût… sous l'étape affichée
    const repris = [...out.children].filter((x) => x === vieux || x.matches('details.stage') || x.querySelector('[data-brief-go]') || /^Synthèse automatique/.test(x.textContent)), suite = [...out.children].filter((x) => !repris.includes(x)); if (suite.length) { const s = el('section', 'r-suite'); s.append(...suite); r.append(s); }
    const src = el('p', 'r-ciel', esc(ciel.from ? `Ciel : ${ciel.from}` : 'Ciel neutre : il manque une donnée récente')); r.append(src);
    const gene = el('button', 'btn r-gene', 'Ça m\'a gêné'); gene.type = 'button'; gene.addEventListener('click', () => window.AWW_kit.ouvre('gene', { ou: 'Mon vol, résultat' })); const pas = el('button', 'btn r-gene', 'Je ne pars pas'); pas.type = 'button'; pas.addEventListener('click', () => window.AWW_kit.ouvre('parti', trip)); r.append(pas, gene);
    if (window.AWW_kit) (window.AWW_bilan ? Promise.resolve() : window.AWW_kit.lire('script', 'src', 'redesign/bilan.js')).then(() => window.AWW_bilan.note(trip)).catch((x) => console.warn('bilan du mois', x));
    const barre = el('div', 'r-actions', `${lv === 2 ? '<button type="button" data-a="corriger">Corriger</button>' : ''}<button type="button" data-a="depart">Je pars</button><button type="button" data-a="pdf">Briefing PDF</button><button type="button" data-a="plus" aria-expanded="false" aria-controls="aww-r-plus">Plus</button>`); barre.dataset.lv = lv;
    // téléphone : onglets repliés, choix gardé ; grand écran : tout est affiché (resultat.css)
    const tout = el('button', 'r-alertes r-tout', '<b>Tout le détail</b><span>Avion, météo, sécurité, route, terrains</span><i aria-hidden="true">›</i>'), deplie = (o) => { r.classList.toggle('r-plie', !o); tout.setAttribute('aria-expanded', String(o)); }; tout.type = 'button'; deplie(!!PV.store.get('resDetail', false));
    r.querySelector('.r-onglets').before(tout); r.append(plus, barre);
    const suivi = PV.store.get('veille', null), bv = el('div', 'r-veille', `<button type="button" class="btn" data-a="veille">${suivi && suivi.dep > Date.now() ? 'Arrêter la surveillance' : 'Me prévenir, même site fermé'}</button><p class="meta" role="status"></p><button type="button" class="btn" data-a="prevenir">Toutes mes alertes</button>`); groupe('suivi').querySelector('summary').after(bv);
    groupe('partage').append(el('div', 'row', '<button type="button" class="btn" data-a="relecture">Faire relire par mon instructeur</button><button type="button" class="btn" data-a="passager">Page pour mon passager</button><button type="button" class="btn" data-a="sortie">Sortie à plusieurs avions</button>'));
    let n = 0;
    const dessine = () => { const x = blocs[n], z = x.dr.querySelector('.r-dessin'), W = Math.round(z.clientWidth); if (W > 0 && z.dataset.w !== `${W}`) { z.dataset.w = W; z.innerHTML = frise(x.b, W); } };
    const montre = (k) => { n = k; r.querySelectorAll('[data-et]').forEach((x) => { if (x.tagName === 'BUTTON') x.setAttribute('aria-pressed', String(+x.dataset.et === k)); else x.hidden = +x.dataset.et !== k; }); dessine(); };
    r.addEventListener('click', (e) => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.a === 'veille') { const dit = (t) => { b.nextElementSibling.textContent = t; }, Ki = window.AWW_kit; (window.AWW_veille ? Promise.resolve() : Ki.lire('script', 'src', 'redesign/veille.js')).then(() => window.AWW_veille(b, dit)).catch((x) => { console.error('veille', x); dit('Non chargé : vérifie le réseau.'); }); return; }
      if (b.dataset.a === 'prevenir') { window.AWW_kit.ouvre('prevenir'); return; }
      if (b.dataset.a === 'sortie') { window.AWW_kit.ouvre('sortie', trip); return; }
      if (b.dataset.a === 'relecture') { window.AWW_kit.ouvre('relecture', trip); return; }
      const p = b.closest('.r-etapes') && b.dataset.et; if (p) { montre(+p); return; }
      if (/^(repeter|nuit|etsi|portes|sialors|memoire|premiere|cherche|passager|allure)$/.test(b.dataset.a)) { window.AWW_kit.ouvre(b.dataset.a, trip); return; }   // redesign/envol.js, lu au premier appui
      if (b === tout) { const o = r.classList.contains('r-plie'); deplie(o); PV.store.set('resDetail', o); return; }
      if (b.matches('.r-alertes')) { deplie(true); blocs[n].sec.click(); blocs[n].ga.scrollIntoView({ block: 'start', behavior: 'smooth' }); return; }
      const a = b.closest('.r-actions') && b.dataset.a; if (!a) return;
      if (a === 'plus') { plus.hidden = !plus.hidden; b.setAttribute('aria-expanded', String(!plus.hidden)); return; }
      if (a === 'depart') { const K = window.AWW_kit; (window.AWW_depart ? Promise.resolve() : Promise.all([K.style('redesign/depart.css'), K.lire('script', 'src', 'redesign/depart.js')])).then(() => window.AWW_depart()).catch((x) => { console.error('écran Je pars', x); $('#pf-prog').textContent = 'Écran « Je pars » non chargé : vérifie le réseau.'; }); return; }
      const c = $(a === 'pdf' ? '#pf-pdf' : '#pf-edit'); if (c) c.click();
    });
    repris.forEach((x) => { x.hidden = true; });   // leurs mots sont dans le nouveau verdict ; ce que le site ajoute ensuite (comparaison des routes, VAC absentes) reste visible au-dessus
    const rv = el('button', 'btn r-revoir', 'Revenir au résultat'); rv.type = 'button';   // pendant « Modifier » : le dernier résultat, sans recalcul
    rv.addEventListener('click', () => { $('#pf-formwrap').hidden = true; $('#pf-sumbar').hidden = false; });
    out.append(rv, r); montre(0); if (window.AWW_kit) window.AWW_kit.lire('script', 'src', 'redesign/mots.js').catch(() => {}).then(() => A.store.get('aide', '') !== 'court' && window.AWW_mots && r.querySelectorAll('.r-verdict, .r-vue, .tabp, .r-suite').forEach(window.AWW_mots)); new ResizeObserver(dessine).observe(r);
    const d = $('#detail'); d.classList.add('aww-ciel'); d.dataset.ciel = ciel.sky === 'nuages' ? 'peu-nuageux' : ciel.sky;
    vivant = true;
    document.dispatchEvent(new CustomEvent('aww-route', { detail: trip.map((b) => b.pts) }));   // étiquettes de terrain hors de la route (shell.js)
    mode();
  }
  // une panne de présentation ne doit jamais masquer un résultat calculé : il reste affiché comme dans l'ancien graphisme
  window.AWW_resultat = (trip, out) => { try { A.store.set('envolRoute', PV.envol.volRoute(trip)); } catch (e) { console.error('mode en vol', e); } try { range(trip, out); } catch (e) { console.error('écran Résultat', e); } };
})();
