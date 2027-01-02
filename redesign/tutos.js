/* Petits tutos (refonte #80) : une bulle montre le vrai bouton du site, la personne appuie, on passe à la suite.
   Une étape : s = où regarder (« sélecteur » ou « sélecteur|début du texte »), t = quoi faire, f = 'appui' (toucher ce bouton), 'ecrit' (remplir) ou rien (lire).
   saute : étape inutile si cet élément est déjà là ; si : étape inutile si cet élément manque (terrain sans vent mesuré, pas de vol préparé) ; long : le site calcule avant de montrer l'élément. tests/repeter_test.mjs (SEUL=tutos) les déroule tous : un bouton renommé fait échouer le test. */
(function () {
  const A = window.AWW, K = window.AWW_kit; if (!A || !K) return;
  const { store } = A, { el } = K, rub = (r, t) => ({ s: `#aww-nav [data-rub="${r}"]`, t, f: 'appui' });
  // les tutos qui parlent d'un vol passent par le calcul : rien à faire si le résultat est déjà à l'écran
  const VOL = [{ ...rub('preparer', 'Appuie sur <b>Mon vol</b>.'), saute: '.r-verdict' }, { s: '#pf-calc', t: 'Départ et arrivée remplis ? Appuie sur <b>Calculer la route</b>. Sinon, remplis-les d\'abord.', f: 'appui', saute: '.r-verdict' }, { s: '.p-oui', long: 1, t: 'Le site te montre l\'avion, les masses et le carburant. C\'est bien ça ? Appuie sur <b>Oui, calculer</b>.', f: 'appui', saute: '.r-verdict' }];
  const TUTOS = {
    vol: { t: 'Préparer mon premier vol', d: 'Du départ jusqu\'au résultat', e: [
      rub('preparer', 'Tout commence ici. Appuie sur <b>Mon vol</b>.'),
      { s: '#pf-edit', t: 'Un vol est déjà à l\'écran. Appuie sur <b>Modifier</b>.', f: 'appui', saute: '#pf-dep' },
      { s: '#pf-dep', t: 'Écris ton terrain de <b>départ</b> : son code (LFBP) ou son nom (Pau).', f: 'ecrit' },
      { s: '#pf-arr', t: 'Pareil pour ton <b>arrivée</b>.', f: 'ecrit' },
      { s: '#pf-time', t: 'Choisis le jour et l\'<b>heure de départ</b>, en heure de ta montre. La météo sera celle de cette heure-là.' },
      { s: '.p-resume [data-step="2"]', t: 'Appuie sur <b>Avion et chargement</b>.', f: 'appui' },
      { s: '#pf-reg', t: 'Choisis ton <b>avion</b>.', f: 'ecrit' },
      { s: '#pf-m1', t: 'Écris le <b>poids</b> de chaque personne, puis les bagages. Il sert au centrage.', f: 'ecrit' },
      { s: '#pf-fuel', t: 'Écris le <b>carburant au départ</b>, en litres.', f: 'ecrit' },
      { s: '.p-suite', t: 'Tout est juste ? Appuie sur <b>C\'est bon</b>.', f: 'appui' },
      { s: '.p-resume [data-step="3"]', t: '<b>Pilote</b> : ta licence et ton certificat médical, si tu veux être prévenu de leur fin.' },
      { s: '#pf-calc', t: 'Appuie sur <b>Calculer la route</b>. Le calcul prend quelques secondes.', f: 'appui' },
      { s: '.r-verdict', long: 1, t: 'Voilà ta réponse : <b>on peut partir</b>, <b>à surveiller</b> ou <b>ne pas partir</b>, et pourquoi. C\'est une aide : la décision reste la tienne.' }] },
    resultat: { t: 'Lire le résultat', d: 'Le verdict, les alertes, les onglets', e: [...VOL,
      { s: '.r-verdict', long: 1, t: 'En premier : le <b>verdict</b>, puis <b>quoi faire</b>. Les raisons sont écrites en dessous.' },
      { s: '.r-frise', t: 'Ton vol vu de côté : le <b>relief</b>, les <b>nuages</b> et ta hauteur, du départ à l\'arrivée.' },
      { s: '.r-cases', t: 'L\'essentiel en quatre chiffres : durée, carburant, masse et heure limite.' },
      { s: '.r-tout', t: 'Appuie sur <b>Tout le détail</b> : les onglets s\'ouvrent.', f: 'appui', saute: '.tab[data-tab="sec"]' },
      { s: '.tab[data-tab="sec"]', t: 'Appuie sur <b>Sécurité</b> : toutes les alertes, les zones et les NOTAM.', f: 'appui' },
      { s: '.tab[data-tab="route"]', t: 'Appuie sur <b>Route</b> : tes caps, tes temps et tes hauteurs, tronçon par tronçon.', f: 'appui' },
      { s: '.tab[data-tab="ad"]', t: 'Appuie sur <b>Terrains et radio</b> : les pistes, qui appeler, sur quelle fréquence, et quoi dire.', f: 'appui' }] },
    dossier: { t: 'Emporter mon dossier', d: 'PDF, appli de navigation, partage', e: [...VOL,
      { s: '.r-actions [data-a="pdf"]', long: 1, t: '<b>Briefing PDF</b> : tout ton dossier, à lire ou à imprimer, même sans réseau.' },
      { s: '.r-actions [data-a="plus"]', t: 'Appuie sur <b>Plus</b> : tout le reste est ici.', f: 'appui' },
      { s: '#aww-r-plus [data-g="partage"] > summary', t: 'Appuie sur <b>Partager</b>.', f: 'appui', saute: '#aww-r-plus [id^="pf-send"]' },
      { s: '#aww-r-plus [id^="pf-send"]', t: '<b>Envoyer vers mon appli</b> : la route part dans ton appli de navigation.' },
      { s: '#aww-r-plus [id^="pf-share-"]', t: '<b>Envoyer un lien</b> : il rouvre ce vol, pour ton instructeur ou ton passager.' },
      { s: '#aww-r-plus [data-g="suivi"] > summary', t: 'Appuie sur <b>Me prévenir</b>.', f: 'appui', saute: '.r-veille [data-a="veille"]' },
      { s: '.r-veille [data-a="veille"]', t: 'Ce bouton te <b>prévient</b> si la météo ou un NOTAM change avant le départ, même site fermé.' }] },
    repeter: { t: 'M\'entraîner avant de partir', d: 'Survol 3D, vol à blanc, examinateur', e: [...VOL,
      { s: '.r-haut [data-a="repeter"]', long: 1, t: 'Appuie sur <b>S\'entraîner sur ce vol</b>.', f: 'appui' },
      { s: '[data-va="survol"]', t: '<b>Survoler la route</b> : vois le relief en 3D avant d\'y être.' },
      { s: '[data-va="blanc"]', t: '<b>Vol à blanc</b> : vole depuis ta chaise. Des imprévus arrivent, à toi de réagir.' },
      { s: '[data-va="examen"]', t: '<b>L\'examinateur</b> : dix questions sur ta propre préparation.' },
      { s: '[data-va="reco"]', t: '<b>Reconnaître le terrain</b> : ce que tu verras en arrivant.' },
      { s: '[data-va="ecoute"]', t: '<b>Écouter le briefing</b> : pratique en voiture, sur la route du club.' }] },
    jour: { t: 'Le jour du vol', d: 'Je pars, puis le mode en vol', e: [...VOL,
      { s: '.r-actions [data-a="depart"]', long: 1, t: '<b>Je pars</b> : juste avant de monter dans l\'avion. Le site relit tout et te dit ce qui a changé.' },
      { s: '.aww-r [data-fil="vol"]', t: 'Appuie sur <b>En vol</b>.', f: 'appui' },
      { s: '#envol [data-a="route"], #envol :not(:has(> [data-a="route"])) > [data-a="libre"]', t: 'Ce bouton démarre le <b>suivi</b> : ta position sur la route, les alertes d\'espace et ton carburant. Appuie dessus au parking, pas maintenant.' },
      { s: '#envol [data-a="proche"]', t: '<b>Prévenir un proche</b> crée un lien privé : il voit où tu en es sur une carte. Ce n\'est pas une alerte de secours.' },
      { s: '#envol [data-a="listes"]', t: 'Tes <b>check-lists</b> sont ici aussi. En vol, d\'abord piloter : la documentation officielle et tes instruments passent avant.' }] },
    ou: { t: 'Trouver où voler', d: 'Le site cherche les terrains où la météo est bonne', e: [
      rub('preparer', 'Appuie sur <b>Mon vol</b>.'),
      { s: '#pf-edit', t: 'Un vol est déjà à l\'écran. Appuie sur <b>Modifier</b>.', f: 'appui', saute: '.p-pil|Où voler' },
      { s: '.p-pil|Où voler', t: 'Appuie sur <b>Où voler ?</b>', f: 'appui' },
      { s: '#pf-where', t: 'Choisis le temps de vol maximum, puis appuie sur <b>Chercher les destinations</b>.', f: 'appui' },
      { s: '.o-dep', long: 1, t: 'Choisis le <b>jour</b>, l\'<b>heure</b> et le <b>temps de vol</b> maximum.' },
      { s: '.o-liste, .o-sans', t: 'Les terrains sont rangés du <b>meilleur au moins bon</b>. Appuie sur l\'un d\'eux pour préparer le vol.' }] },
    meteo: { t: 'Regarder la météo', d: 'Mes terrains, webcams, radar', e: [
      rub('accueil', 'Appuie sur <b>Accueil</b>.'), { s: '#aww-accueil [data-a="meteo"][data-id="terrains"]', t: 'Descends un peu, puis appuie sur <b>Météo</b>.', f: 'appui' },
      { s: '#m-t-terrains', t: '<b>Mes terrains</b> : le temps qu\'il fait maintenant, et les heures qui viennent.', f: 'appui' },
      { s: '#m-t-webcams', t: 'Appuie sur <b>Webcams</b> : rien ne vaut un coup d\'œil.', f: 'appui' },
      { s: '#m-t-radar', t: 'Appuie sur <b>Radar et alertes</b> : la pluie qui arrive, les vigilances, les orages.', f: 'appui' },
      { s: '#m-t-comparer', t: 'Appuie sur <b>Comparer</b> : plusieurs terrains côte à côte, pour choisir.', f: 'appui' }] },
    terrain: { t: 'Trouver un terrain', d: 'Sa fiche, ses pistes, le mettre en favori', e: [
      rub('carte', 'Appuie sur <b>Carte</b>.'),
      { s: '#btn-layers', si: '#panel.sh-min', t: 'Appuie sur <b>Couches</b> : la recherche et les couches s\'ouvrent.', f: 'appui' },
      { s: '#search', t: 'Écris un <b>nom</b> ou un <b>code</b> de terrain, par exemple Biarritz.', f: 'ecrit' },
      { s: '#results li:first-child', t: 'Appuie sur le terrain dans la liste.', f: 'appui' },
      { s: '#fav-star', t: 'Voici sa fiche. Appuie sur l\'<b>étoile</b> si tu veux le garder dans Mes terrains.' }] },
    fiche: { t: 'Lire la fiche d\'un terrain', d: 'Le temps, la piste au vent, les NOTAM, la carte VAC', e: [
      rub('carte', 'Appuie sur <b>Carte</b>.'),
      { s: '#btn-layers', si: '#panel.sh-min', t: 'Appuie sur <b>Couches</b> : la recherche et les couches s\'ouvrent.', f: 'appui' },
      { s: '#search', t: 'Écris un <b>nom</b> ou un <b>code</b> de terrain, par exemple Biarritz.', f: 'ecrit' },
      { s: '#results li:first-child', t: 'Appuie sur le terrain dans la liste.', f: 'appui' },
      { s: '#detail .ad-acts, #detail .ad-now', t: 'D\'abord le <b>temps qu\'il fait</b> et l\'heure du METAR, le message météo du terrain. Trop vieux ? Méfie-toi.' },
      { s: '#detail .rwy-an', si: '#detail .rwy-an', t: 'L\'<b>analyse des pistes</b> : la piste la plus face au vent est en premier, avec le vent de travers.' },
      { s: '#detail [data-jump="notam"]', t: 'Appuie sur <b>NOTAM</b> : les avis officiels, par exemple une piste fermée.', f: 'appui' },
      { s: '#detail [data-prep="arr"]', t: '<b>Y aller</b> remplit ton arrivée dans Mon vol. À côté, la <b>carte VAC</b> quand le site l\'a : vérifie sa date sur le site du SIA.' }] },
    zones: { t: 'Voir les zones et les espaces', d: 'Ce qui se trouve à ton altitude', e: [
      rub('carte', 'Appuie sur <b>Carte</b>.'),
      { s: '#btn-layers', si: '#panel.sh-min', t: 'Appuie sur <b>Couches</b> : la recherche et les couches s\'ouvrent.', f: 'appui' },
      { s: '[data-preset="nav"]', t: 'Appuie sur <b>Espaces</b> : la carte montre les espaces, les zones et les NOTAM.', f: 'appui' },
      { s: '.aww-couches .alt-filter', t: 'Choisis <b>ton altitude de vol</b> : la carte ne garde que ce qui existe à cette hauteur.' },
      { s: '.aww-couches label|Zones P / R / D', t: 'Zones interdites, réglementées, dangereuses. Trait <b>plein</b> : état certain. Trait <b>pointillé</b> : à vérifier sur SOFIA-Briefing.' },
      { s: '#panel .aww-perso > summary', t: 'Ouvre <b>Plus de couches</b> : le reste est rangé là.', f: 'appui', saute: '#panel .aww-perso[open]' },
      { s: '#panel details:has(> * #btn-cut):not([open]) > summary, #panel details:has(> #btn-cut):not([open]) > summary', t: 'Ouvre cette partie : elle range les espaces.', f: 'appui', saute: '#btn-cut' },
      { s: '#btn-cut', t: '<b>Coupe des espaces</b> : ce bouton, puis deux points de la carte, et tu vois les espaces de côté.' },
      { s: '[data-preset="meteo"]', t: 'Appuie sur <b>Météo</b> pour revenir à la carte simple.', f: 'appui' }] },
    mesurer: { t: 'Mesurer un trajet', d: 'Distance, cap et temps entre deux points', e: [
      rub('carte', 'Appuie sur <b>Carte</b>.'),
      { s: '#ts-x', si: '#ts-x', t: 'Un vol est déjà préparé : appuie sur la <b>croix</b> pour ranger son curseur.', f: 'appui' },
      { s: '#aww-outils-btn', t: 'Appuie sur la <b>règle</b> : les outils de la carte.', f: 'appui' },
      { s: '#btn-measure', t: 'Appuie sur <b>Mesurer</b>.', f: 'appui' },
      { s: '#map', t: 'Touche ton <b>départ</b> sur la carte, puis ton <b>arrivée</b>. Près d\'un terrain, le point s\'y accroche.' },
      { s: '#detail .ms-form', t: 'La distance est écrite au-dessus. Règle ta <b>vitesse</b>, ton <b>altitude</b> et ton heure.' },
      { s: '#ms-go', t: 'Ce bouton compare le <b>temps de vol</b> avec le vent prévu par quatre modèles météo.' },
      { s: '#aww-outils-btn', t: 'Pour finir, appuie encore sur la <b>règle</b>.', f: 'appui' },
      { s: '#btn-clear', t: 'Appuie sur <b>Effacer</b> : la mesure disparaît de la carte.', f: 'appui' }] },
    heure: { t: 'Choisir la bonne heure', d: 'Avancer ou retarder ton départ sur la carte', e: [...VOL,
      { s: '#detail-close', long: 1, t: 'Appuie sur <b>Carte</b> : ta route est dessinée dessus.', f: 'appui' },
      { s: '#ts-r', t: 'Fais glisser ce <b>curseur</b> : le vol se décale, et le site donne son avis pour chaque heure.' },
      { s: '#ts-play', t: 'Appuie sur <b>Voir le vol</b> : un petit avion suit ta route.', f: 'appui' },
      { s: '#ts-use', t: '<b>Utiliser</b> recalcule ta préparation avec l\'heure choisie.' },
      { s: '#ts-x', t: 'Appuie sur la <b>croix</b> pour ranger le curseur.', f: 'appui' }] },
    pars: { t: 'Vérifier juste avant de partir', d: 'Ce qui a changé, et de quoi voler sans réseau', e: [...VOL,
      { s: '.r-actions [data-a="depart"]', long: 1, t: 'Appuie sur <b>Je pars</b> : le site relit la météo, les NOTAM et les zones.', f: 'appui' },
      { s: '.d-avis', long: 1, t: 'La réponse en grand : <b>Rien de bloquant trouvé</b> ou <b>À revoir</b>. Dessous, une ligne par point : quoi faire, puis le détail. La décision reste la tienne.' },
      { s: '#aww-depart .d-chg', t: 'Ici : ce qui a changé depuis ta préparation, et les données à vérifier.' },
      { s: '#aww-depart .d-copies', t: '<b>Sans réseau</b> : cinq choses à avoir sur ton téléphone. Un <b>!</b> veut dire qu\'il en manque une : les boutons dessous servent à la garder.' },
      { s: '#aww-depart [data-d="fermer"]', t: 'Appuie sur <b>Fermer</b> pour revenir au résultat.', f: 'appui' }] },
    retour: { t: 'Rentrer un autre jour', d: 'Le risque de rester bloqué sur place', e: [...VOL,
      { s: '.r-haut [data-a="repeter"]', long: 1, t: 'Appuie sur <b>S\'entraîner sur ce vol</b>.', f: 'appui' },
      { s: '[data-va="sejour"]', t: 'Appuie sur <b>Rentrer un autre jour</b>.', f: 'appui' },
      { s: '.j-tete', long: 1, t: 'Le <b>risque</b> pour le jour choisi : faible, retour fragile, ou risque de rester bloqué.' },
      { s: '.j-jours', t: 'Touche un autre <b>jour</b> pour comparer. C\'est une prévision : regarde-la de nouveau la veille.' }] },
    modeles: { t: 'Garder un trajet que je refais', d: 'Un vol modèle, prêt en un geste', e: [...VOL,
      { s: '#detail-close', long: 1, t: 'Appuie sur <b>Carte</b> pour ranger le résultat.', f: 'appui' },
      rub('moi', 'Appuie sur <b>Moi</b>.'),
      { s: '#aww-moi [data-a="onglet"][data-id="vols"]', t: 'Appuie sur <b>Mes vols</b>.', f: 'appui' },
      { s: '#aww-moi [data-a="ouvre"][data-id="modeles"]', t: 'Appuie sur <b>Trajets habituels</b>.', f: 'appui' },
      { s: '.aww-modeles [data-act="nouveau"]', t: 'Appuie sur <b>Garder ce trajet</b>.', f: 'appui' },
      { s: '.aww-modeles form input[required], .aww-modeles form input:not([type="time"])', t: 'Donne-lui un <b>nom</b>, ou garde celui du site.', f: 'ecrit' },
      { s: '.aww-modeles form [type="submit"]', t: 'Appuie sur <b>Garder ce trajet</b>.', f: 'appui' },
      { s: '.aww-modeles [data-act="ouvrir"]', t: 'La prochaine fois : <b>Refaire ce trajet</b>, le jour, les masses, le carburant, et c\'est prêt.' }] },
    listes: { t: 'Créer ma check-list', d: 'Celle de ton manuel de vol, à cocher', e: [
      rub('moi', 'Appuie sur <b>Moi</b>.'),
      { s: '#aww-moi [data-a="onglet"][data-id="profil"]', t: 'Appuie sur <b>Profil et avions</b>.', f: 'appui' },
      { s: '#aww-moi [data-a="ouvre"][data-id="listes"]', t: 'Appuie sur <b>Mes check-lists</b>.', f: 'appui' },
      { s: '.aww-listes [data-a="nouveau"]', t: 'Appuie sur <b>Créer une liste</b>.', f: 'appui' },
      { s: '.al-form input[name="nom"]', t: 'Donne un <b>nom</b> à ta liste, par exemple « Avant le départ ».', f: 'ecrit' },
      { s: '.al-form textarea', t: 'Recopie celle de ton <b>manuel de vol</b>, un point par ligne. Une ligne qui finit par « : » devient un titre.', f: 'ecrit' },
      { s: '.al-form [type="submit"]', t: 'Appuie sur <b>Enregistrer</b>.', f: 'appui' },
      { s: '.al-lecture', t: 'Coche point par point. La liste marche <b>sans réseau</b>. Le manuel de vol fait foi.' }] },
    limites: { t: 'Fixer mes limites', d: 'Tes minimums de vent, plafond et visibilité', e: [
      rub('moi', 'Appuie sur <b>Moi</b>.'),
      { s: '#aww-moi [data-a="onglet"][data-id="profil"]', t: 'Appuie sur <b>Profil et avions</b>.', f: 'appui' },
      { s: '#aww-moi [data-a="mins"]', t: 'Appuie sur <b>Changer mes minimums</b>.', f: 'appui', saute: '#aww-moi [data-f="mins"]' },
      { s: '#aww-moi [data-f="mins"] input[name="ceil"]', t: 'Écris le <b>plafond</b> le plus bas que tu acceptes, en pieds. Demande à ton instructeur si tu hésites.', f: 'ecrit' },
      { s: '#aww-moi [data-f="mins"] input[name="xw"]', t: 'Fais pareil pour la visibilité, le vent et le <b>vent de travers</b>. Case vide : pas de limite.', f: 'ecrit' },
      { s: '#aww-moi [data-f="mins"] [type="submit"]', t: 'Appuie sur <b>Enregistrer</b>.', f: 'appui' },
      { s: '#aww-moi [data-c="mins"]', t: 'C\'est noté. Le site te <b>prévient</b> quand le METAR d\'un de tes terrains dépasse une limite.' }] },
    metar: { t: 'M\'entraîner à lire un METAR', d: 'De vrais messages, des questions courtes', e: [
      { s: '#aww-aide-btn', t: 'Appuie sur <b>?</b>, en haut de l\'écran.', f: 'appui' },
      { s: '#aww-aide [data-a="metar"]', t: 'Appuie sur <b>S\'entraîner au METAR</b>.', f: 'appui' },
      { s: '.mj-raw', t: 'Un <b>vrai message</b> du moment. Le METAR décrit le temps observé sur un terrain.' },
      { s: '.mj-choix:not(:empty), .mj-retour', t: 'Choisis ta <b>réponse</b>. Le site corrige et te montre où lire dans le message.' }] },
    carte: { t: 'Me servir de la carte', d: 'Avancer dans le temps, choisir ce qu\'on voit', e: [
      rub('carte', 'Appuie sur <b>Carte</b>.'),
      { s: '[data-h="3"]', t: 'Appuie sur <b>+3 h</b> : la carte montre le temps prévu dans trois heures.', f: 'appui' },
      { s: '[data-h="0"]', t: 'Appuie sur <b>Maintenant</b> pour revenir.', f: 'appui' },
      { s: '#btn-layers', si: '#panel.sh-min', t: 'Appuie sur <b>Couches</b> : la recherche et les couches s\'ouvrent.', f: 'appui' },
      { s: '[data-preset="nav"]', t: 'Appuie sur <b>Espaces</b> : la carte montre les espaces et les zones.', f: 'appui' },
      { s: '[data-preset="meteo"]', t: 'Appuie sur <b>Météo</b> pour revenir au temps qu\'il fait.', f: 'appui' },
      { s: '#btn-layers', t: 'Ce bouton range ou ressort ce panneau, pour voir toute la carte.' }] },
    moi: { t: 'Régler le site pour moi', d: 'Profil, minimums, sauvegarde', e: [
      rub('moi', 'Appuie sur <b>Moi</b>.'),
      { s: '#aww-moi [data-a="onglet"][data-id="profil"]', t: 'Appuie sur <b>Profil et avions</b>.', f: 'appui' },
      { s: '#aww-moi [data-a="profil"]', t: '<b>Mon profil</b> : ta licence et ton certificat médical. Le site te prévient avant qu\'ils expirent.' },
      { s: '#aww-moi [data-a="mins"]', t: '<b>Mes minimums</b> : tes limites de vent, de plafond et de visibilité. Le site te dit quand elles sont dépassées.' },
      { s: '#aww-moi [data-a="onglet"][data-id="alertes"]', t: '<b>Mes vols</b>, <b>Alertes et partage</b>, <b>Réglages</b> : le reste est rangé dans ces trois onglets.' },
      { s: '#aww-moi [data-a="onglet"][data-id="reglages"]', t: 'Appuie sur <b>Réglages</b>.', f: 'appui' },
      { s: '#aww-moi [data-a="sauver"]', t: '<b>Sauvegarde</b> tes données de temps en temps : elles sont seulement sur cet appareil.' }] },
    apres: { t: 'Après le vol', d: 'Heures, trace, photos, carnet', e: [
      rub('moi', 'Appuie sur <b>Moi</b>.'),
      { s: '#aww-moi [data-a="onglet"][data-id="vols"]', t: 'Appuie sur <b>Mes vols</b>.', f: 'appui' },
      { s: '#aww-moi [data-a="ouvre"][data-id="apresvol"]', t: 'Appuie sur <b>Après le vol</b>.', f: 'appui' },
      { s: '.p-cadre [data-va="vols"]', t: 'Appuie sur <b>Vols suivis par GPS</b>.', f: 'appui' },
      { s: '.p-cadre .p-corps, .p-cadre .p-corps .p-liste', t: 'Chaque vol fait avec <b>En vol</b> arrive ici. Ouvre-le pour voir tes heures, ajouter des photos ou le mettre dans ton carnet.' }] },
  };
  // ordre de la liste : du premier vol à l'après-vol. Un tuto oublié ici serait invisible : l'assert le dit
  const RANGS = [['Préparer un vol', ['vol', 'resultat', 'heure', 'dossier', 'repeter', 'ou', 'retour']], ['Le jour du vol', ['pars', 'jour', 'apres']], ['Météo et carte', ['meteo', 'terrain', 'fiche', 'carte', 'zones', 'mesurer', 'metar']], ['À ta façon', ['moi', 'limites', 'modeles', 'listes']]];
  console.assert(RANGS.flatMap(([, l]) => l).sort().join() === Object.keys(TUTOS).sort().join(), 'tutos : chacun rangé une seule fois');
  const LENT = 12000;   // au-delà, le bouton attendu n'est pas là : on le dit au lieu de rester muet
  const visible = (x) => x.getClientRects().length > 0 && !(x.checkVisibility && !x.checkVisibility()) &&   /* un volet fermé garde des dimensions */ getComputedStyle(x).visibility !== 'hidden';
  const trouve = (s) => { const [q, mot] = s.split('|'); return [...document.querySelectorAll(q)].reverse().find((x) => visible(x) && (!mot || x.textContent.trim().startsWith(mot))) || null; };
  // où poser la bulle : du côté où elle ne couvre pas ce qu'elle montre
  const cote = (r, H) => (r.top + r.bottom > H ? 'haut' : 'bas');
  console.assert(cote({ top: 700, bottom: 760 }, 800) === 'haut' && cote({ top: 40, bottom: 90 }, 800) === 'bas', 'cote : bulle à l\'opposé du bouton');
  let fin = null;

  function joue(id) {
    if (fin) fin(); const pl = document.querySelector('.r-actions [data-a="plus"][aria-expanded="true"]'); if (pl) pl.click();   // menu Plus resté ouvert : sur téléphone, il couvre les boutons suivants
    const T = TUTOS[id], rond = el('div', 't-rond'), bulle = el('section', 't-bulle'); let i = -1, cible = null, vu = null, debut = 0, perdu = false, attend = false;
    bulle.setAttribute('role', 'dialog'); bulle.setAttribute('aria-label', `Tuto : ${T.t}`); rond.hidden = true; document.body.append(rond, bulle);
    const arret = () => { clearInterval(h); document.removeEventListener('click', appui, true); window.removeEventListener('keydown', touche, true); rond.remove(); bulle.remove(); fin = null; };
    const ecrit = (html, boutons) => { bulle.innerHTML = `<p class="t-n">${A.esc(T.t)}${i < T.e.length ? ` · ${i + 1} sur ${T.e.length}` : ''}</p><p class="t-t" aria-live="polite">${html}</p><div class="t-bts">${boutons}</div>`; };
    const STOP = '<button type="button" data-t="stop">Arrêter</button>', SUITE = '<button type="button" data-t="suite" class="t-fort">Suivant</button>';
    const consigne = (e) => ecrit(e.t, STOP + (e.f === 'appui' ? '<button type="button" data-t="moi">Fais-le pour moi</button>' : SUITE));
    function avance() {
      i++; cible = vu = null; debut = Date.now(); perdu = false; rond.hidden = true;
      if (i >= T.e.length) { const F = store.get('tutos', []); if (!F.includes(id)) store.set('tutos', [...F, id]); clearInterval(h); bulle.dataset.cote = 'bas'; ecrit('<b>C\'est fait.</b> Tu peux revoir ce tuto quand tu veux, dans Aide.', '<button type="button" data-t="stop">Fermer</button><button type="button" data-t="liste" class="t-fort">Autre tuto</button>'); return; }
      const e = T.e[i]; attend = !!e.long && !trouve(e.s) && !(e.saute && trouve(e.saute)); if (attend) ecrit('Le site calcule. Patiente un peu…', STOP); else consigne(e); suit();
    }
    function suit() {   // le site bouge (calcul, défilement, écran qui s'ouvre) : on recherche le bouton à chaque passage
      const e = T.e[i]; if (!e) return; if ((e.saute && trouve(e.saute)) || (e.si && !trouve(e.si))) { avance(); return; }
      cible = trouve(e.s);
      if (!cible) { const f = !i && trouve('#detail-close'); if (f) f.click();   // téléphone : un résultat ou une fiche cache la barre des rubriques
        if (e.long && /…/.test((document.querySelector('#pf-prog') || {}).textContent || '')) debut = Date.now();   // calcul encore en cours (météo lente)
        rond.hidden = true; if (!perdu && Date.now() - debut > (e.long ? 60000 : LENT)) { perdu = true; ecrit('Je ne vois pas ce bouton sur ton écran. Vérifie qu\'il ne manque rien à la page, ou passe à la suite.', `${STOP}<button type="button" data-t="suite">Passer</button><button type="button" data-t="debut" class="t-fort">Recommencer</button>`); } return; }
      if (perdu) { i--; avance(); return; }
      if (attend) { attend = false; consigne(e); }
      if (vu !== cible) { vu = cible; cible.scrollIntoView({ block: 'center', inline: 'nearest' }); }
      const r = cible.getBoundingClientRect(), m = 6, haut = Math.max(4, r.top - m), bas = Math.min(innerHeight - 4, r.bottom + m); rond.hidden = bas - haut < 10; bulle.dataset.cote = cote(r, innerHeight);
      Object.assign(rond.style, { left: `${Math.max(4, r.left - m)}px`, top: `${haut}px`, width: `${Math.min(innerWidth - 8, r.width + 2 * m)}px`, height: `${bas - haut}px` });
    }
    const appui = (ev) => {
      const b = ev.target.closest('[data-t]'); if (b && bulle.contains(b)) { ev.stopPropagation(); const a = b.dataset.t; if (a === 'stop') arret(); else if (a === 'suite') avance(); else if (a === 'debut') { i = -1; avance(); } else if (a === 'liste') { arret(); K.ouvre('tutos'); } else if (cible) cible.click(); return; }
      const e = T.e[i]; if (e && e.f === 'appui' && cible && cible.contains(ev.target)) setTimeout(avance);   // après l'effet du bouton
    };
    const touche = (ev) => { if (ev.key === 'Escape' && bulle.contains(document.activeElement)) { ev.stopImmediatePropagation(); arret(); } };
    document.addEventListener('click', appui, true); window.addEventListener('keydown', touche, true); const h = setInterval(suit, 250); fin = arret; avance();
  }

  window.AWW_tutos = (z) => {
    const F = store.get('tutos', []);
    z.innerHTML = `<p class="p-mot t-intro">Choisis ce que tu veux faire. Une bulle te montre les boutons, un par un.</p>${RANGS.map(([titre, l]) => `<h3 class="t-rang">${titre}</h3><div class="p-liste">${l.map((k) => `<button type="button" class="p-choix" data-tuto="${k}"><b>${TUTOS[k].t}</b><span>${TUTOS[k].d}${F.includes(k) ? ' · déjà vu ✓' : ''}</span></button>`).join('')}</div>`).join('')}`;
    z.onclick = (e) => { const b = e.target.closest('[data-tuto]'); if (!b) return; const id = b.dataset.tuto; K.fermeTout(); joue(id); };
  };
  Object.assign(window.AWW_tutos, { TUTOS, RANGS, joue });
})();
