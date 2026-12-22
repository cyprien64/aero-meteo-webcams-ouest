# Données météo : sources, fréquence de mise à jour et limites

Chapitre du futur guide d'utilisation d'Aéro Météo (équipe Guide, issue #80, branche `redesign`).
État : **brouillon pour relecture** (Pilotage, Audit), puis validation de l'utilisateur.
Ce chapitre **ne dépend pas de l'interface** : il décrit d'où viennent les données, à quel rythme elles arrivent, et ce qu'elles ne disent pas. Aucune capture n'est nécessaire ; les illustrations prévues sont listées en fin de document.

**Base de lecture.** Code lu sur `redesign` au commit `ebc7c79` (= site v104). Les références au code donnent le fichier et la fonction (les numéros de ligne bougent). Les sources externes ont été relues le 21/12/2026 ; leur adresse est dans la partie 16.
**Règle de ce document.** Chaque affirmation vient du code du site ou d'une source officielle citée. Quand je n'ai pas trouvé de source, c'est écrit **« à vérifier »**, et la liste complète est en partie 15.

---

## 1. L'essentiel en 6 lignes

1. Le site ne **fabrique** aucune météo : il **rassemble** des messages officiels (METAR, TAF, NOTAM, SUP AIP, VAC) et des prévisions de modèles publiés par d'autres.
2. Chaque information a **son propre rythme** : le METAR s'émet toutes les 30 min environ, le TAF toutes les 3 ou 6 h, les cartes VAC tous les 28 jours.
3. Entre l'émission et ton écran, il y a **deux retards** : la collecte du site (toutes les 15 min environ) et le rafraîchissement de la page (5 à 10 min). L'**âge** de chaque donnée est toujours affiché : lis-le.
4. Quand une source tombe, le site passe sur une **copie** ou sur une **prévision de secours**, et le dit. Une donnée de secours est **moins précise** : elle ne vaut pas une donnée directe.
5. Les **prévisions de modèles** sont des calculs, pas des observations. Deux modèles peuvent se contredire : le site te montre l'écart.
6. Le site **ne remplace pas** le briefing officiel (SOFIA-Briefing, SIA, aviation.meteo.fr) ni ton jugement. Il est un **outil d'aide**.

---

## 2. Le trajet d'une donnée

```
SOURCE OFFICIELLE ──► COLLECTE (GitHub, ~15 min) ──► SITE PUBLIÉ ──► TA PAGE (5–10 min) ──► TOI
 émission 30 min…28 j     fichiers data/live/*.json      GitHub Pages     rafraîchit & complète      lis l'âge
                                                                          (METAR en direct)
        ▲                                                                       │
        └──────── si la source tombe : copie précédente, puis secours ◄─────────┘
```

Trois endroits où l'âge s'accumule : **l'émission** (le message a été écrit à 10:20, il arrive à 10:25), **la collecte** (le site le récupère au plus tard 15 min après), **la page** (elle relit toutes les 5 ou 10 min). C'est pourquoi un METAR « d'il y a 40 min » peut être normal.

*Illustration prévue : ce schéma en SVG, une ligne de temps avec les trois retards, et en dessous les couleurs de l'âge (vert / orange / rouge).*

---

## 3. Tableau d'ensemble : quatre rythmes à ne pas mélanger

Pour chaque source : **(A)** à quelle fréquence elle est **émise** par l'organisme ; **(B)** à quelle fréquence le **site la collecte** ; **(C)** à quelle fréquence **ta page** la relit ; **(D)** au bout de combien de temps le site dit « **donnée ancienne** » (seuils choisis par le site, pas réglementaires : `data/quality.json`).

| Donnée | Origine | (A) Émission | (B) Collecte du site | (C) Page | (D) « Ancienne » au-delà de |
|---|---|---|---|---|---|
| **METAR** | NOAA Aviation Weather Center (AWC), puis MET Norway en direct | METAR AUTO toutes les 30 min en France (Météo-France) ; autres cas : **à vérifier** | ~15 min | **5 min** | 3 h (page) ; 90 min (dans un briefing) |
| **TAF** | idem | TAF court (9 h) toutes les 3 h, TAF long (24 ou 30 h) toutes les 6 h (Météo-France) | ~15 min | 5 min | 8 h (page) ; 9 h (briefing) |
| **SIGMET** | AWC (SIGMET internationaux) | selon l'événement | ~15 min | **à chaque calcul de préparation** (la carte ne les affiche pas) | pas de seuil propre |
| **Prévisions des modèles** (vent, nuages, route) | Open-Meteo | selon le modèle : toutes les 3 ou 6 h (partie 6) | adwx.json : toutes les 3 h | à la demande, gardées 30 min | 180 min (briefing) |
| **NOTAM** | SOFIA-Briefing (SIA) | à chaque publication | ~15 min | 10 min | 6 h (page) ; 120 min (briefing) |
| **SUP AIP** | SIA | à chaque publication | ~15 min | 10 min | 48 h |
| **VAC, espaces, zones P/R/D** | SIA (eAIP) | tous les **28 jours** (cycle AIRAC) | chaque nuit | au chargement | VAC 20 j ; zones et espaces 40 j |
| **Vigilance** | Météo-France via MeteoAlarm | à chaque changement | ~15 min | au chargement | 6 h |
| **Radar de pluie** | RainViewer | **à vérifier** (5 ou 10 min selon les pages) | — (direct) | 10 min | — |
| **Éclairs** | EUMETSAT (satellite MTG, imageur d'éclairs) | image sur 5 min | — (direct) | 5 min | — |
| **Balises de vent** | Pioupiou | temps réel | — (direct) | 10 min | — |
| **Webcams** | les sites des propriétaires | selon la webcam | contrôle nocturne | à l'affichage | « figée » après 24 h |

« ~15 min » : la collecte est planifiée toutes les 15 min (minutes 4, 19, 34, 49 de chaque heure), mais **GitHub peut retarder ou sauter un passage** (le code le note) : dis-toi « jusqu'à 30 min parfois ». Une collecte **complète** (VAC, zones, webcams, pistes) tourne chaque nuit vers 03 h UTC et à chaque mise à jour du site.

*Illustration prévue : ce tableau en version « cartes » (une carte par donnée, avec une horloge à 4 aiguilles A, B, C, D).*

---

## 4. Les messages d'aérodrome : METAR et TAF

### 4.1. Ce que c'est
- **METAR** : l'**observation** d'un terrain, codée. Vent moyen sur 10 min, visibilité, nuages, température, QNH. Le **SPECI** est une observation exceptionnelle, émise quand le temps change vite. *(Guide aviation de Météo-France 2024, fiche « Comment décoder les messages d'observation METAR et SPECI ».)*
- **TAF** : la **prévision** pour un terrain. Un TAF court dure 9 h et est renouvelé toutes les 3 h ; un TAF long dure 24 ou 30 h et est renouvelé toutes les 6 h ; **un seul type par terrain** *(même guide)*.
- **Tendance (TEND / TREND)** : la fin de certains METAR annonce les changements attendus pour les **2 heures** suivantes *(même guide)*.

### 4.2. D'où ils viennent, à quel rythme
- **Émission.** Le guide de Météo-France précise que l'option **AUTO** (observation automatique) se fait « toutes les demi-heures en France ». **Je n'ai pas trouvé de texte officiel** qui donne le rythme de tous les METAR réguliers (certains terrains observent à l'heure) : **à vérifier**. Le site, lui, **suppose** un METAR toutes les 30 min, publié environ 5 min après (commentaire du code, `loadMetarTaf` dans `map.js`) : c'est son hypothèse, pas une règle. *L'AWC écrit de son côté que « la plupart des METAR sont mis à jour une fois par heure ».*
- **Collecte.** `scripts/collect.py` (`awc_pack`, `collect_metar_taf`) interroge l'**API de l'AWC** (aviationweather.gov) : une requête pour toute la France (cadre 41,3° N à 51,2° N, 5,6° O à 9,7° E, Corse comprise), puis les terrains du site par lots de 40, car la requête par zone en oublie une cinquantaine. Pour chaque terrain, le site garde **le message le plus récent**. L'AWC limite les requêtes à 100 par minute et à 400 résultats par requête ; la collecte reste très en dessous.
- **Complément en direct.** Dans le navigateur, la page lit d'abord les fichiers collectés (`metar.json`, `taf.json`), puis les **complète** avec les messages de **MET Norway** (service météo norvégien, API « tafmetar »), via le **relais du connecteur** (partie 11). Si MET Norway a plus récent, il passe devant. L'état affiché dit « en direct » ou « collecte », l'heure du dernier METAR, et vire à l'orange passé **45 min** d'âge.
- **Terrains sans METAR ni TAF.** Beaucoup de petits terrains **n'ont pas de TAF** (**à vérifier terrain par terrain**) : le site n'en invente pas. Pour ceux-là, regarde la tendance sur les terrains voisins.

### 4.3. Les limites à connaître
- Un METAR dit **ce qu'il y avait**, pas ce qu'il y aura. Pour la suite, il faut le TAF, puis les cartes (TEMSI, WINTEM).
- Le vent d'un METAR est une **moyenne sur 10 min** ; les rafales sont indiquées quand elles dépassent la moyenne de plus de 10 kt (guide Météo-France).
- Un TAF d'**il y a 8 h** n'est plus le dernier si le terrain en émet toutes les 3 h : regarde l'heure d'émission.
- Le site décode et **simplifie** (frise du TAF, catégories VFR / MVFR / IFR). Le message brut fait foi : il est toujours affiché dans la fiche.
- **Catégories VFR, MVFR, IFR, LIFR** : ce sont celles de l'AWC (`fltCat`), pas une règle française. Elles servent de repère de couleur, pas de décision.

---

## 5. Qu'est-ce qu'un modèle météo ?

Un **modèle** est un **programme de calcul** qui fait avancer l'atmosphère dans le temps. On lui donne l'état de l'air à un instant (mesures, satellites, ballons), il calcule ce qui se passera heure après heure sur une **grille** de points.

- **Résolution** : écart entre deux points de la grille (par exemple 2,5 km ou 25 km). Plus la grille est fine, plus il voit le relief et les détails, mais il couvre moins de jours.
- **Run** (« passage ») : un calcul complet. Chaque modèle en refait un toutes les 3 ou 6 h, avec des mesures plus récentes. Une prévision « du matin » et une prévision « de l'après-midi » ne sont pas la même.
- **Déterministe ou ensemble.** Un modèle déterministe donne **une** prévision. Un **ensemble** refait le calcul **51 fois** avec de petites variations de départ : si 45 scénarios sur 51 donnent du beau, c'est plus sûr que si 25 le donnent. C'est l'origine du « **% VFR** » du site (partie 6.4).
- **Un modèle se trompe.** Il lisse le relief, rate un orage isolé, décale un front. C'est pourquoi le site compare **plusieurs** modèles.

---

## 6. Les prévisions : Open-Meteo, adwx.json et la météo de route

### 6.1. Qui est Open-Meteo
**Open-Meteo** (open-meteo.com) est un service qui **rassemble les modèles des services météo nationaux** et les rend accessibles par une adresse web, sans clé. Le site l'utilise pour le **vent en altitude**, la **météo le long de la route**, le **GRAMET**, la **probabilité VFR** et le **comparatif de modèles**.

Conditions de l'offre gratuite *(page « Terms » d'Open-Meteo)* : usage **non commercial**, **moins de 10 000 appels par jour, 5 000 par heure et 600 par minute**, licence **CC BY 4.0** (il faut citer la source : c'est fait dans l'attribution de la carte). Les limites sont **par connexion** (adresse IP) : un club où tout le monde partage la même Wi-Fi les atteint plus vite. **Un point de la route compte pour un appel** ; plus de 10 variables ou plus de 2 semaines comptent comme plusieurs appels (page « Pricing »). Un calcul de route en consomme donc **plusieurs** (le nombre exact dépend de la longueur de la route : **à vérifier**).

### 6.2. Les quatre modèles que le site compare
Dans « Modèles par branche » et dans l'alerte « Prévision incertaine », le site interroge **quatre** modèles *(`MODELS` dans `map.js`)* :

| Nom affiché | Identifiant Open-Meteo | Ce que c'est | Rythme et portée *(pages d'Open-Meteo)* |
|---|---|---|---|
| Météo-France | `meteofrance_seamless` | AROME (France, 2,5 km) puis ARPEGE (Europe 11 km, monde 25 km) | AROME : toutes les 3 h, 2 jours ; ARPEGE : toutes les 6 h, 4 jours |
| ECMWF | `ecmwf_ifs025` | modèle européen (Centre européen de prévision), version à 0,25° (~25 km) | toutes les 6 h, jusqu'à 15 jours |
| ICON | `icon_seamless` | modèle du service météo allemand (DWD) | global 13 km toutes les 6 h ; Europe 6,5 km toutes les 3 h ; 7,5 jours |
| GFS | `gfs_seamless` | modèle américain (NOAA) | toutes les 6 h, jusqu'à 16 jours |

« *Seamless* » (continu) = Open-Meteo **assemble** les modèles d'un même fournisseur, du plus fin au plus large, pour que la prévision ne s'arrête pas quand le modèle fin s'arrête.
Quand les modèles ne sont pas d'accord (base des nuages, vent, visibilité), le site l'écrit : c'est **l'information la plus utile** de ce comparatif. Les seuils d'écart sont ceux du site (`modelSpread` dans `prepavol.js`).

> Attention : le **vent en altitude**, la **météo de route** et le **GRAMET** n'envoient **pas** de nom de modèle : Open-Meteo choisit lui-même son « meilleur » modèle pour le lieu (mode par défaut *best match*). Seuls le comparatif « Modèles par branche » et l'ensemble nomment leurs modèles. Il ne faut donc pas écrire « la route est calculée avec AROME ».

### 6.3. Vent et météo de route
- Le **vent en altitude** vient des **niveaux de pression** de 1000 à 600 hPa. Le site **interpole** entre les niveaux qui encadrent ton altitude, en passant par leur altitude géopotentielle (`windsAloft`, `prepavol.js`). À 3 000 ft, c'est à peu près le niveau 925 hPa.
- La météo est calculée **au point et à l'heure de passage**, pas au départ pour toute la route.
- **Plafond estimé** : le site déduit la base des nuages bas de l'**écart température − point de rosée × 400 ft**. C'est une **règle empirique du site** (à comparer avec le plafond du METAR / TAF), signalée « indicative » partout.

### 6.4. La probabilité VFR (« % VFR »)
`ensembleProb` (`prepavol.js`) interroge l'**ensemble ECMWF IFS 0,25°** d'Open-Meteo : **51 scénarios**, 15 jours *(page « Ensemble API »)*. Sur 6 points au plus le long de la route, le site compte la **part des scénarios** où, **partout** à l'heure de passage, le **plafond est au-dessus de 1 500 ft** (au sol) **et** les **rafales sous 25 kt**. Ces deux seuils sont **ceux du site** (indicatifs, pas réglementaires). Calculé seulement si le vol a lieu **dans les 14 jours**.
Lis-le comme : « sur 100 façons dont le temps peut tourner, ce nombre donne beau sur toute la route ». **80 % n'est pas 100 %** et ne remplace pas le TAF.

### 6.5. Le GRAMET
- **Ce que c'est.** Une **coupe météo verticale le long de la route** : à chaque point de la route, les nuages, l'isotherme 0 °C, le givrage possible et le vent, étage par étage. C'est le « profil » d'un vol vu de côté.
- **Le GRAMET d'Aéro Météo** est **calculé par le site** à partir d'Open-Meteo : niveaux de **1000 à 500 hPa**, de 8 à 24 colonnes selon la longueur de la route, prévision jusqu'à **16 jours** *(`gramet` dans `prep-coupes.js`)*. Le **givrage** est signalé quand il y a nuage ou humidité ≥ 90 % entre 0 et −15 °C ; c'est **indicatif**, à confronter aux TEMSI / WINTEM.
- **Le lien « Ogimet »** (dans le briefing PDF) mène à un **autre** GRAMET, fait par un site tiers (Ogimet, G. Ballester Valor). Ogimet précise que ses pages sont « **purement informatives** » et qu'aucune mission critique ne doit s'appuyer dessus. **Quel modèle l'alimente : à vérifier** (la page ne le dit pas). *Le code appelle ce lien « GRAMET officiel » : ce mot est trompeur (issue ouverte pour Technique, voir la PR) ; ne le reprends pas dans le guide.*

### 6.6. La prévision de secours (adwx.json)
Toutes les **3 heures**, la collecte demande à Open-Meteo, **depuis les serveurs de GitHub** (donc avec **une autre connexion que la tienne**), la prévision horaire de **~440 terrains** (18 variables : vent à 10 et 180 m, rafales, nuages bas, visibilité, précipitations, CAPE, vent à 925 / 850 / 700 hPa…) et la publie (`adwx.json`). Elle sert à deux choses :
- **soulager le quota** : pour les terrains, le site lit ce fichier au lieu d'appeler Open-Meteo ;
- **servir de secours** quand Open-Meteo refuse ta connexion (partie 12).

---

## 7. Les webcams, observations et balises

- **Ce que c'est.** `data/sources.js` liste **1 031 sources** (décembre 2026) : **893 webcams**, **97 liens d'observations** (Météociel, qui reprend des stations Météo-France), **24 prévisions** (page de prévision d'un site tiers) et **17 balises de vent** (OpenWindMap, BaliseMeteo).
- **D'où elles viennent.** Les images ne sont **pas hébergées par Aéro Météo** : la page va les chercher chez leur propriétaire. Principaux : **vision-environnement.com** (695), **cam-aero.eu** (82), viewsurf, skaping, des aéroclubs. Le site ne maîtrise ni leur disponibilité ni leur horaire.
- **Rythme.** Une webcam publie quand son propriétaire l'a décidé : toutes les minutes, ou une fois par heure. La page affiche l'**heure de l'image** quand le serveur la donne.
  *(À ce jour — v104 —, la date d'une image ne montre pas l'**année** : une image vieille de 2 ans peut s'afficher « 29/12 ». C'est l'issue #78, à corriger avant l'écran Webcams.)*
- **Contrôles du site** (`collect_cams`, collecte **complète** seulement : chaque nuit vers 03 h UTC et à chaque mise à jour du site, **pas toutes les 15 min**) :
  - tous les **7 jours**, test de chaque adresse : « hors service » si le serveur répond 404, 410, 500, 502 ou 503 (un blocage anti-robot n'est pas compté comme une panne) ;
  - toutes les **6 h au plus** (donc au mieux une fois par nuit en pratique), comparaison de l'image : **« figée »** si l'image est **identique depuis plus de 24 h** ou si le serveur la date de plus de 24 h.
- **Ce que ça ne dit pas.** Une webcam « vivante » peut montrer un objectif sale, un angle trompeur, une image du matin. Elle **complète** un METAR, elle ne le remplace pas.
- **Balises de vent** (Pioupiou, OpenWindMap) : mesures de particuliers ou d'associations, **non homologuées**. Utiles pour un site précis (une crête, une plage), **jamais** une observation officielle.

---

## 8. Les NOTAM et les SUP AIP

### 8.1. NOTAM
- **Ce que c'est.** Un NOTAM est un **avis bref** sur un changement temporaire (piste fermée, grue, zone réglementée, panne d'un moyen…).
- **Source.** `collect_notam` demande les NOTAM à **SOFIA-Briefing** (site officiel du SIA / DGAC), comme un pilote qui fait un « PIB » (bulletin d'information prévol) :
  - **en route** : les 5 FIR de métropole (LFRR, LFBB, LFFF, LFEE, LFMM), du sol au **FL195** ;
  - **par terrain** : les NOTAM de chaque terrain du site, par lots.
- **Horizon.** Le site demande **72 h** ; si SOFIA refuse, **48 h** ; sinon **24 h** (le minimum indispensable). **Un NOTAM publié après la collecte n'y est pas** ; un vol dans plus de 3 jours n'est pas couvert. *Refais toujours une vérification sur SOFIA juste avant le vol.*
- **Terrains muets.** Si un terrain ne répond pas, le site le **saute 3 h** puis réessaie ; son absence de NOTAM ne veut alors **pas** dire « rien à signaler » : le message « données anciennes » ou l'âge affiché le signale.
- **Piège officiel.** D'après l'AIC A006/25 du SIA (remplacée depuis par l'A003/26, **texte en vigueur à vérifier**), il n'est **plus publié de NOTAM d'information** sur les terrains pour alerter les usagers : il faut **consulter les NOTAM avant chaque vol**.

### 8.2. SUP AIP
- **Ce que c'est.** Un **supplément à l'AIP** apporte des changements **temporaires** à l'AIP par des pages spéciales (cartes, tableaux) ; le NOTAM est un avis bref *(DGAC, « Services d'information aéronautique »)*. Exemples : une zone réglementée pour un événement, un chantier de longue durée. **Pas de seuil de durée affirmé ici** (la règle des « 3 mois » que j'ai trouvée est canadienne : **à vérifier** pour la France).
- **Source.** La liste des SUP AIP en vigueur sur le site du SIA (`collect_supaip`).
- **Limites propres au site.**
  - Le **placement sur la carte est deviné d'après le titre** (nom de terrain ou de lieu, via `scripts/gazetteer.json`). Un SUP peut être **mal placé ou absent de la carte**.
  - Les zones de type ZRT / ZIT / ZDT sont **lues dans le PDF** du SUP par le site (`sup_zones`) : lecture automatique, **à confirmer sur le SUP lui-même**.
  - Seuil « ancien » : **48 h**. Lis le titre, puis ouvre le SUP : le lien est dans la fiche.

---

## 9. VAC, cycle AIRAC, espaces aériens et pistes

### 9.1. Le cycle AIRAC
Les informations aéronautiques qui **changent rarement** (cartes d'aérodrome, espaces, fréquences) sont publiées **tous les 28 jours** à des dates fixes : c'est le **cycle AIRAC** (13 par an, numérotés 01 à 13) *(SIA)*. Le site calcule le cycle en cours par arithmétique de 28 jours à partir d'un cycle de référence (25/01/2024), puis **vérifie que le SIA l'a bien publié** (`current_cycle`).
**Cycle en cours** : du **26/11/2026** au **23/12/2026** ; **prochain** : **24/12/2026**. Le site bascule à sa collecte de la nuit suivante ; **le jour du changement, vérifie la date sur la VAC**. Le calendrier officiel est publié chaque année par le SIA sous forme d'AIC (**à vérifier** pour 2027).

### 9.2. Les VAC
- **VAC** = carte d'aérodrome à vue du SIA. Le site en **lit le texte** (pas l'image) pour en tirer fréquences, pistes (QFU, longueur, revêtement), altitude, carburant, mode de paiement, points de report VFR, contacts, escale.
- Les VAC sont des **PDF copiés** à chaque cycle (`data/vac`, copies publiées avec le site, car le SIA ne laisse pas une page web les télécharger). **La VAC du SIA fait foi.** La lecture automatique **peut se tromper** (texte mal découpé, tableau particulier) : en cas de doute, ouvre la VAC (bouton « Carte VAC »).
- Seuil d'alerte du site : 20 jours sans mise à jour réussie.

### 9.3. Zones P / R / D et espaces aériens
- **Zones P / R / D** : lues dans la partie ENR 5.1 de l'eAIP du SIA (`collect_zones`). Les contours sont **simplifiés aux sommets**.
- **Espaces et SIV** : lus dans l'eAIP et complétés par un **fichier OpenAir** maintenu par la communauté vol à voile (`planeur-net.github.io/airspace`). **Licence de ce fichier : à vérifier.**
- **Zones particulières** (`special.json`) : activités RTBA et zones de sécurité du **STAC** (service technique de l'aviation civile). Leur **statut du jour** vient de la page du STAC et de l'eAIP : **à vérifier** avant de s'y fier ; l'activation réelle se lit sur SOFIA / NOTAM.
- Les zones sont **actualisées au rythme AIRAC**, pas au quotidien : une zone activée par NOTAM n'y est qu'indiquée par le NOTAM.

### 9.4. Les pistes : VAC croisée avec OurAirports
L'analyse du vent sur les pistes croise **deux** sources : la **VAC** (qui fait foi) et **OurAirports**, une base ouverte (**domaine public**, sans garantie d'exactitude, mise à jour **quotidienne**). Le site affiche si elles se confirment (vert), si une seule source existe ou si elles se contredisent (orange), ou si rien n'est connu (rouge). **Le vent traversier démontré de ton avion** (manuel de vol) n'est pas une limite réglementaire : ta limite personnelle compte.

---

## 10. Radar, éclairs, vigilance, satellite, et les feux (alerte du briefing)

| Couche | Ce que c'est | Source | Limite à connaître |
|---|---|---|---|
| **Radar de pluie** | intensité des précipitations sous forme d'images animées | RainViewer (API publique) | image valide **à l'heure de la cartouche** seulement ; ne dit rien de l'évolution. Conditions d'usage et cadence de mise à jour : **à vérifier** |
| **Éclairs** | zones où l'imageur d'éclairs du satellite MTG a vu des éclairs (produit « surface accumulée ») | EUMETSAT | image intégrée sur ~5 min ; **couverture et délai : à vérifier** ; un orage peut s'être déplacé |
| **Vigilance** | niveau de vigilance par département (jaune, orange, rouge) | Météo-France, via le flux **MeteoAlarm** (EUMETNET) | un département est grand : la vigilance n'est pas locale. **Licence MeteoAlarm et évolution de la vigilance au 1er sept. 2026 : à vérifier** |
| **Feux actifs** | **alerte du briefing**, pas une couche de la carte : points chauds détectés par satellite sur 24 h, signalés s'ils sont à moins de 5 NM de la route (avec un repère sur la carte du briefing) | NASA FIRMS (VIIRS, MODIS) | un feu de forêt ou de culture ≠ une zone réglementée ; **conditions d'usage : à vérifier** |
| **Satellite, foudre, TEMSI…** (liens) | pages externes (Météociel, Blitzortung, aviation.meteo.fr, SOFIA) | sites tiers | s'ouvrent hors du site |

*Météo-France, dans son guide aviation, rappelle qu'une image satellite ou radar n'est représentative de la situation qu'à l'heure de validité de son cartouche, et ne donne pas directement l'évolution.*

---

## 11. Le relais METAR du connecteur

- **Pourquoi.** Les navigateurs ne peuvent pas appeler l'AWC directement (l'AWC n'autorise pas les requêtes inter-sites). Pour les messages « en direct », le site passe par **MET Norway**, dont les conditions d'usage demandent d'**identifier l'application** qui appelle (champ « User-Agent »). Le relais n'a donc qu'un seul client identifié, au lieu d'un appel par visiteur.
- **Ce que c'est.** Un petit programme sur **Cloudflare Workers** (offre gratuite), le même qui sert le **connecteur Claude** (`connector/worker.js`). Adresse : `GET /metar?ids=LFBP,LFBZ`. Il renvoie les textes METAR et TAF bruts de MET Norway.
- **Garde-fous.** Codes OACI de métropole ou d'Espagne seulement (`LF..` ou `LE..`), 300 terrains au plus ; réponses **gardées 5 min** (1 min si le TAF est en panne) ; **60 appels par heure et par visiteur** vers MET Norway ; jamais « aucun METAR » mis en cache sur une réponse vide.
- **Quand il est indisponible.** La page appelle **directement MET Norway** (solution de repli du site) ; si cela échoue aussi, elle garde les fichiers de la collecte, et le dit (« collecte » au lieu de « en direct »).
- **Ce qu'il ne fait pas.** Il ne décode rien, ne garde rien de personnel, et n'est pas un deuxième avis : c'est un **tuyau**.
- **Licence des données de MET Norway** pour les messages METAR / TAF : **à vérifier** (la page des conditions d'usage exige un identifiant d'application ; je n'ai pas pu relire la page de licence).

---

## 12. Copies locales, secours et hors ligne

Du plus fiable au moins fiable, quand une source manque :

1. **Donnée directe** : celle de la source officielle, il y a quelques minutes.
2. **Copie de la collecte** : le dernier fichier publié par le site (la collecte garde le fichier précédent si une source échoue ou renvoie un fichier presque vide).
3. **Copie sur ton appareil** (cache) : réponses Open-Meteo gardées **30 min**, fichiers de la collecte gardés pour le **hors ligne**. Un bandeau dit « Copie gardée sur l'appareil » avec l'âge.
4. **Prévision de secours publiée** (`adwx.json`) : celle des **terrains** (partie 6.6), terrain le plus proche (**25 NM**, **40 NM** pour le vent en altitude), **3 jours au plus**. Le vent en altitude y est **approché** par quelques niveaux standard (180 m, 925, 850 et 700 hPa).
5. **Service de secours indépendant** (MET Norway, prévision au sol) : **sans visibilité ni vent en altitude**, utilisé si la prévision publiée ne couvre pas l'heure du vol.
6. **« Météo inconnue »** : dans « Où voler ? », comptée comme **marginale** (orange), jamais comme bonne.

**Ce que tu vois.** Dès qu'on passe du niveau 3 au niveau 4, 5 ou 6, la mention « **secours** » apparaît dans le verdict, dans l'onglet Météo et dans « Données ». **Un verdict calculé avec un secours est plus prudent et moins précis** ; un verdict rouge dans ces conditions peut être trop sévère. Refais le calcul plus tard ou depuis une autre connexion (4G).

**Limites d'Open-Meteo (messages que tu peux voir).**
- « serveur saturé » (limite à la minute) : le site réessaie après 6 s puis 20 s.
- « limite horaire ou quotidienne atteinte pour cette connexion » : le site **s'arrête 30 min**, utilise une copie ou le secours, et ne retente pas pour rien.

**Hors ligne** (tablette). Le site garde une copie de l'application et des dernières données (`sw.js`). Le **dernier briefing** reste lisible, la carte OACI du trajet aussi si tu as choisi « Garder la carte OACI du trajet ». **Toute donnée hors ligne est vieille : regarde l'âge.**

---

## 13. Les seuils choisis par le site (à ne pas confondre avec des règles)

| Seuil | Valeur | Où | Nature |
|---|---|---|---|
| Âge « ancien » des fichiers | METAR 3 h, TAF 8 h, NOTAM 6 h, vigilance 6 h, SUP AIP 48 h, VAC 20 j, zones 40 j | `data/quality.json` | **choisi par le site** (le fichier le dit) ; déclenche aussi un e-mail au propriétaire |
| Âge dans un briefing | METAR 90 min, TAF 9 h, NOTAM 120 min, météo de route 180 min | `dataAge` | choisi par le site |
| METAR « ancien » sur la carte | plus de 45 min | `loadMetarTaf` | choisi par le site |
| « Chance VFR » | plafond > 1 500 ft sol et rafales < 25 kt, sur tous les points | `ensStats` | choisi par le site |
| Base des nuages estimée | (T − Td) × 400 ft | `prepavol.js` | règle empirique du site |
| Rayon de secours | 25 NM (40 NM pour le vent en altitude) | `adNear` | choisi par le site |

---

## 14. Ce que le site ne remplace pas

- **Le briefing officiel.** La préparation réglementaire reste **SOFIA-Briefing** (NOTAM, SUP AIP, plan de vol), le **SIA** (AIP, VAC) et **aviation.meteo.fr** (Météo-France : METAR, TAF, SIGMET, cartes **TEMSI** et **WINTEM**). C'est écrit sur l'écran d'accueil, dans l'aide et au pied du briefing PDF. Le guide de Météo-France rappelle qu'« une liste de METAR est insuffisante pour réaliser un trajet ».
- **Les cartes officielles.** Le site **ne produit ni TEMSI ni WINTEM** ; il en parle et renvoie vers aviation.meteo.fr. Son GRAMET et sa « chance VFR » sont **ses propres calculs**.
- **Les VAC officielles et le manuel de vol** de ton avion (limites de vent traversier, performances, masse et centrage).
- **Ton jugement.** Le **commandant de bord** est responsable de la préparation : il doit étudier avec soin les renseignements météo disponibles *(règlement SERA.2010, règlement d'exécution (UE) n° 923/2012, modifié par le 2024/1111 ; numéro d'article et texte en vigueur à vérifier sur les « Easy Access Rules » de l'AESA)*. Le site **aide** à réunir et lire ces informations ; il ne **décide** pas.
- **Les réglages personnels.** Tes minimums (plafond, visibilité, vent) sont **les tiens**. Le site les compare au temps prévu, **ils n'ont aucune valeur réglementaire**.

> **Règle pratique, à mettre en encadré dans le guide** : *le site te dit où regarder et ce qui coince ; le dernier regard, c'est toi, sur la source officielle, avant de décoller.*

---

## 15. À vérifier (liste)

1. Rythme des METAR **réguliers** en France (hors AUTO) ; part des terrains **avec** TAF.
2. Licence et conditions des METAR / TAF de **MET Norway** (api.met.no).
3. Licence du flux **MeteoAlarm** pour la vigilance ; effet du changement de service de Météo-France du 1ᵉʳ sept. 2026.
4. **RainViewer** : cadence réelle (5 ou 10 min), conditions d'usage pour un site public ; **FIRMS** (NASA) : conditions d'usage.
5. **EUMETSAT** MTG-LI : cadence et couverture de la couche « surface accumulée » utilisée.
6. **Licence du fichier OpenAir** (planeur-net) et **statut des zones du STAC**.
7. **Modèle** qui alimente le GRAMET d'**Ogimet**.
8. Texte et numéro de l'article en vigueur du règlement **SERA** (préparation avant vol) ; AIC **A003/26** du SIA (NOTAM d'information sur les terrains).
9. Calendrier **AIRAC 2027** (AIC annuelle du SIA).
10. Règle de **durée** SUP AIP / NOTAM en France.
11. **Trafic « VI »** demandé à SOFIA par la collecte (VFR et IFR ?).
12. Mise à jour du chiffre « 1 031 sources » et des 5 origines principales à chaque ajout de webcam (compte du 21/12/2026).

---

## 16. Sources (adresses)

**Officielles françaises**
- Météo-France, *Guide aviation 2024* : https://aviation.meteo.fr/documentation/guide_aviation.pdf (METAR/TAF : pages 17 à 19 ; page 2 : documents à utiliser)
- Météo-France aviation (Aéroweb) : https://aviation.meteo.fr
- SOFIA-Briefing (SIA / DGAC) : https://sofia-briefing.aviation-civile.gouv.fr
- SIA (AIP, VAC, SUP AIP, AIC, cycles AIRAC) : https://www.sia.aviation-civile.gouv.fr
- SIA, liste des SUP AIP (utilisée par la collecte) : https://www.sia.aviation-civile.gouv.fr/documents/supaip/aip/id/6
- SIA, plaquette SOFIA-Briefing : https://www.sia.aviation-civile.gouv.fr/pub/media/news/file/d/s/dsna-plaquette-sofia-briefing-fr.pdf
- DGAC, « Services d'information aéronautique » (NOTAM, SUP AIP) : https://www.ecologie.gouv.fr/sites/default/files/documents/1_Services_info_aero_IAIP.pdf
- STAC (zones) : https://www.stac.aviation-civile.gouv.fr/fr/zsm

**Autres sources de données**
- Open-Meteo, conditions : https://open-meteo.com/en/terms ; tarifs et comptage des appels : https://open-meteo.com/en/pricing
- Open-Meteo, modèles : https://open-meteo.com/en/docs/meteofrance-api · https://open-meteo.com/en/docs/ecmwf-api · https://open-meteo.com/en/docs/dwd-api · https://open-meteo.com/en/docs/gfs-api · https://open-meteo.com/en/docs/ensemble-api
- NOAA Aviation Weather Center, API : https://aviationweather.gov/data/api/
- MET Norway, conditions et API tafmetar : https://api.met.no/doc/TermsOfService · https://api.met.no/weatherapi/tafmetar/1.0/documentation
- RainViewer : https://www.rainviewer.com/api/weather-maps-api.html
- EUMETSAT, imageur d'éclairs MTG : https://user.eumetsat.int/resources/user-guides/mtg-li-level-2-data-guide
- MeteoAlarm (Météo-France / EUMETNET) : https://feeds.meteoalarm.org
- OurAirports : https://ourairports.com/data/
- Ogimet, GRAMET : https://www.ogimet.com/gramet_aero.phtml.en
- AESA / EASA, règles (SERA) : https://www.easa.europa.eu/en/document-library/easy-access-rules/online-publications/easy-access-rules-standardised-european

**Dans le dépôt** : `scripts/collect.py`, `scripts/health.py`, `data/quality.json`, `.github/workflows/pages.yml`, `map.js` (`loadMetarTaf`, `viaRelay`, `MODELS`), `prepavol.js` (`omFetch`, `windsAloft`, `ensembleProb`, `dataAge`), `prep-coupes.js` (`gramet`), `sw.js`, `connector/worker.js` (`metarRelay`).

---

## 17. Illustrations et éléments à prévoir (aucune capture avant J4)

| # | Élément | Type | Où dans le chapitre |
|---|---|---|---|
| 1 | Le trajet d'une donnée et ses trois retards | SVG (schéma) | partie 2 |
| 2 | Les quatre rythmes A B C D d'une donnée | SVG (horloge à 4 aiguilles) | partie 3 |
| 3 | Lire un METAR et un TAF : message brut annoté | SVG (texte annoté) | partie 4 |
| 4 | Un modèle : la grille, 2,5 km contre 25 km | SVG | partie 5 |
| 5 | Un ensemble : 51 courbes autour d'une prévision, avec la zone « beau » | SVG | partie 6.4 |
| 6 | Un GRAMET lu pas à pas (nuages, isotherme 0 °C, givrage, vent) | **capture** (briefing avec météo simulée) + repères | partie 6.5 |
| 7 | L'échelle de repli : direct → copie → secours | SVG (escalier) | partie 12 |
| 8 | Le bandeau « Données » d'un briefing avec un âge orange | **capture** (météo simulée) | parties 3 et 12 |
| 9 | Le bandeau « secours » dans un verdict | **capture** (météo simulée, Open-Meteo coupé) | partie 12 |
| 10 | Une webcam « figée » et la date avec l'année | **capture** (après correction de #78) | partie 7 |
| 11 | Le cycle AIRAC : frise des 13 cycles de l'année avec la date du jour | SVG | partie 9.1 |

Les captures (6, 8, 9, 10) se feront **après J4**, avec la **météo simulée** (Open-Meteo coupé, jamais de requête réelle pendant les tests), dans le nouveau graphisme, sur iPhone 390 × 844 et Mac 1440 × 900.

---

## 18. Non vérifié

- Je n'ai **pas** testé Safari ni un vrai téléphone ; ce chapitre ne dépend d'aucun écran.
- Les pages d'Open-Meteo, de l'AWC et de Météo-France ont été relues **le 21/12/2026** ; leurs tableaux changent (modèles ajoutés, limites révisées). Un **contrôle** avant publication du guide est nécessaire.
- La page de licence de MET Norway n'a pas pu être relue (accès refusé à mon client) : **à vérifier**.
- Les chiffres du code (seuils, rayons, 1 031 sources, ~440 terrains) sont ceux de `redesign` au commit `ebc7c79`.
