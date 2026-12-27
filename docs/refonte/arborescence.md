# Refonte Aéro Météo : arborescence, menus et parcours (J2)

Livrable de l'équipe Expérience utilisateur, issue #80, branche `redesign`.
État : structure validée par l'utilisateur le 22/12/2026. Inventaire complété le 22/12 (issue #88, comparaison de l'Audit).
Rien dans le code du site n'est changé par ce document.
Maquettes de structure (page privée claude.ai, sans graphisme) : https://claude.ai/artifact/PV1nGqbwveEuVE8LxfGth9 : plan du site, Carte / Aujourd'hui, Préparer, Résultat, Webcams (iPhone 390 px) et rail + panneau + carte (Mac).

Contraintes de la refonte respectées : l'ancien graphisme et ses menus restent tels quels ; ces menus-ci n'existent que dans le nouveau graphisme (`redesign/shell.js`) ; **rien n'est supprimé** (voir le tableau d'inventaire, partie 6) ; la logique de calcul ne change pas.

---

## 1. Ce que montrent l'audit et le parcours « samedi matin, Pau »

Sources : audit d'ergonomie du 20/12 (4 captures : iPhone formulaire, iPhone résultat, iPad préparation, Mac résultat), parcours complet fait le 21/12 (issues #48 à #57), barre à 7 sections (PR #31).

| # | Constat | Conséquence pour la structure |
|---|---|---|
| 1 | La barre du haut compte **14 boutons** (Préparer, Couches, Terrains, Pistes, Profil, Mesurer, Historique, Données, Mon carnet, Effacer, 3 vues, Thème). Sur iPhone il faut la faire défiler ; environ 5 se voient à la fois. | Pas plus de **5 destinations** visibles en permanence. |
| 2 | Les boutons mélangent des **lieux** (Terrains, Pistes), des **outils** (Mesurer, Effacer) et des **réglages** (Thème, Données). | Trois familles distinctes : on va quelque part, on utilise un outil, on règle. |
| 3 | Sur iPhone, **plusieurs fenêtres se superposent** : curseur « Départ simulé », boîte d'erreur « Sources de données : échec », formulaire. La boîte d'erreur cache la carte. | Une seule feuille ouverte à la fois ; l'état des données devient une **pastille** ; les bandeaux ont une zone à eux et ne cachent plus la carte (partie 3.6). |
| 4 | Le formulaire est un seul long écran (points de sortie et d'entrée, couloir, éviter, altitudes par branche…) alors qu'un vol simple demande 3 champs. | **Essentiel visible, avancé replié.** |
| 5 | Le résultat commence par **8 boutons d'action** avant le contenu (Mettre à jour, Rappels, Mode en vol, Fiche de genou, Comparer 3 routes, Surveiller, Partager…). | Verdict et synthèse d'abord (#56) ; actions regroupées par **intention**. |
| 6 | La synthèse du briefing est à 3 écrans sous le verdict ; l'onglet **Sécurité** (alertes) est 6e sur 6. | Synthèse sous le verdict ; Sécurité remonte en 3e position. |
| 7 | Des réglages importants sont **cachés** : les minimums personnels ne se règlent que dans la fiche d'un terrain ; les bras de levier au fond de l'étape 3 ; « Où voler ? » dans « Plus d'options ». | Un endroit unique pour « ce qui est à moi » : **Moi**. |
| 8 | Les **webcams**, raison d'être du site, n'ont pas de page : on les trouve en cliquant des icônes sur la carte (ou dans le tableau « Météo des terrains »). | Une rubrique **Webcams** (partie 4). |
| 9 | Le même écran a deux noms (bouton « Terrains » et tuile « Météo des terrains »), et « Historique » contient des **briefings** (#52). | Un nom par chose, le même partout. |
| 10 | « Quoi de neuf » (59 entrées) et la visite guidée ne parlent pas de la barre (#54, corrigé sur `main`). | Aide, visite, nouveautés réunies sous **Aide et données**. |

---

## 2. Principes

1. **5 destinations au plus** dans la barre principale (limite d'une barre d'onglets iPhone, à portée du pouce).
2. **Un nom, une place.** Chaque fonction a une seule adresse « officielle » ; les raccourcis y mènent et gardent le même nom.
3. **Le plus fréquent d'abord, le reste replié** : « Essentiel » visible, « Avancé » derrière un bouton.
4. **Une seule feuille ouverte à la fois.** Le reste se ferme ou se range en pastille.
5. **Toujours visibles** : la recherche, l'heure UTC et l'état des données (une pastille avec symbole et mot).
6. **Rien de caché** : chaque réglage personnel (minimums, avion, profil) a une page dans **Moi**, et reste atteignable depuis l'endroit où on en a besoin.
7. **Honnêteté de l'outil** : la mention « Outil d'aide : la préparation réglementaire reste SOFIA / SIA / aviation.meteo.fr » et les sources / validités restent visibles (pied du résultat, PDF, À propos).

---

## 3. Arborescence

### 3.1. Vue d'ensemble

```
EN-TÊTE (toujours)  recherche (loupe sur iPhone) · pastille d'état avec l'heure UTC dedans

1. CARTE
   ├─ Aujourd'hui (feuille d'accueil)
   │    bonjour, soleil et nuit aéronautique · 3 tuiles : Préparer / Où voler ? / Météo des terrains
   │    favoris (vent, alertes) · dernier briefing (hors ligne)
   ├─ Couches
   │    Vues : Météo · Navigation · Tout
   │    Météo et webcams · NOTAM et SUP AIP · Espaces aériens · Jour / nuit · Fond de carte
   ├─ Outils de carte
   │    Mesurer · Coupe des espaces · Effacer le tracé (puce, seulement s'il y a un tracé)
   └─ Gestes : clic droit / appui long = espaces au-dessus du point

2. MÉTÉO
   ├─ Mes terrains (tableau des favoris : METAR, TAF, tendance, webcam)
   ├─ Un terrain (la fiche : conditions, TAF, pistes, fréquences, NOTAM, escale, carburant)
   ├─ Pistes (analyse du vent sur les pistes)
   ├─ Webcams   ← nouvelle rubrique
   ├─ Radar et alertes (radar, éclairs, vigilance, satellite)
   └─ Comparer des terrains

3. PRÉPARER   (bouton central, mis en avant)
   ├─ Nouveau vol : 1 Trajet · 2 Avion et chargement · 3 Pilote
   ├─ Où voler ? (jour, heure, temps aller)
   ├─ Mes navs enregistrées
   ├─ Comparer des départs
   ├─ S'entraîner (nav d'entraînement)
   └─ RÉSULTAT d'un vol (voir 3.3)

4. MOI
   ├─ Mes préparations (historique : refaire, rouvrir PDF et Excel)
   ├─ Mon carnet (en ligne, pilotes invités) · carnet récent de l'étape 3
   ├─ Mon profil pilote (nom, licence, médical, nuit, expérience récente, mes minimums)
   ├─ Mes avions (masse à vide, bras de levier et enveloppe de centrage mémorisés)
   ├─ Mes données (sauvegarder, restaurer, installer l'appli, hors ligne)
   └─ Réglages (thème clair / sombre ; le choix « auto » est nouveau ; à partir de J6 : revenir à l'ancien graphisme)

5. AIDE ET DONNÉES
   ├─ Comment ça marche (aide en 7 points)
   ├─ Visite guidée
   ├─ Guide d'utilisation illustré
   ├─ Nouveautés (3 dernières, puis « Tout voir »)
   ├─ État des données (cycle AIRAC, fraîcheur de chaque donnée, journal technique)
   ├─ Liens utiles (26 sites externes, dont l'Assistant IA Info-Pilote)
   ├─ Signaler un problème
   └─ À propos (avertissement réglementaire, sources, télécharger le site)
```

### 3.2. Menus par appareil

| Appareil | Navigation principale | Navigation secondaire |
|---|---|---|
| **iPhone** (390 px) | Barre d'onglets en bas : Carte · Météo · **Préparer** · Moi · Aide. | Dans une rubrique : liste de sous-rubriques en haut (puces défilantes) ou en liste. Feuille du bas à 3 hauteurs (réduite, mi-écran, plein écran) pour la fiche et le résultat. |
| **iPad** | **Barre en haut** (mêmes 5 entrées + libellés). | Panneau latéral à droite (fiche, résultat), la carte reste visible. |
| **Mac** | **Barre en haut**, avec libellés. Raccourcis clavier (`/` recherche, `Échap` ferme). | Panneau latéral gauche ou droit ; le résultat peut occuper 2 colonnes. |

**Place du menu (style « Carte + ciel », choisi par l'utilisateur le 22/12).** Les 5 rubriques sont **au même endroit et dans le même ordre sur tous les écrans** d'un appareil :

- **iPhone** : barre du bas, sur la Carte comme sur le ciel. Seule exception : l'écran Résultat, où la barre d'action la remplace (partie 3.3).
- **iPad et Mac** : barre en haut, au milieu. Elle **flotte** au-dessus de la carte dans la rubrique Carte, et elle est **posée sur le ciel** dans les autres écrans. Elle remplace le rail à gauche prévu au départ, qui prenait de la place sur la carte. Les boutons de zoom sont à droite, pour ne pas passer dessous. Quand la carte se recentre sur un terrain ou une route, elle garde en haut une marge de la hauteur de la barre (`fitBounds` et `autoPan` de Leaflet), sinon le terrain se retrouve caché.

**En-tête (décidé avec Graphisme).** Sur iPhone : la recherche est une **loupe** qui s'étend au toucher ; l'**heure UTC est dans la pastille d'état** (« ✓ À jour · 14:05Z »). Sur iPad et Mac, la recherche reste un champ visible. L'heure UTC reste donc toujours affichée, et un clic sur la pastille ouvre « État des données ».

**Pastille d'état : jamais la couleur seule.** Trois états, chacun avec un symbole et un mot court : ✓ **À jour** · ! **À vérifier** · ✕ **En panne**. Lisible en plein soleil, et pour un daltonien.

**Feuille du bas à 3 hauteurs** (réduite, mi-écran, plein écran) : poignée visible ; la hauteur réduite ne recouvre jamais la barre du bas.

Pourquoi **Préparer** est au centre et plus gros : c'est l'action n° 1 du site (le parcours du pilote). La barre actuelle le faisait déjà (bouton rond à gauche) : on garde l'idée.

### 3.3. Le résultat d'une préparation

Ordre de lecture proposé (corrige les constats 5 et 6) : depuis le 23/12, la **frise de route** s'ajoute entre le verdict et la synthèse, et la partie 3.7 donne l'ordre détaillé.

```
RÉSULTAT d'un vol                                     [ ‹ Modifier ]  « LFBP → LFBZ · sam. 26/12 09:30 »
 1. Verdict (anneau « chance VFR ») + raison en une phrase           (#57, déjà fait)
    + dégradation de la météo signalée par la surveillance, s'il y en a une
    + changements depuis le briefing précédent, s'il y en a
    + sélecteur « Voyage · Étape 1 · Étape 2 », s'il y a plusieurs étapes (3.4)
 2. Synthèse du briefing (5 rubriques)                                (#56)
 3. Barre d'actions : [ Briefing PDF ]  [ Envoyer à mon appli ]  [ Partager ]  [ Plus ▾ ]
 4. Onglets : Résumé · Météo · Sécurité · Route · Terrains · Radio    (Sécurité passe de 6e à 3e)
```

**Le verdict** garde les trois phrases du site : « On peut partir », « À surveiller », « Ne pas partir en l'état ». Il vient toujours de `verdict()` (`prepavol.js`), jamais d'un calcul fait par le nouveau graphisme :

| Verdict | Quand |
|---|---|
| **Ne pas partir en l'état** | Une alerte ⛔, **ou** carburant insuffisant, masse au-dessus du maximum, centrage hors limites, branche sans altitude possible, météo défavorable sur la route |
| **À surveiller** | Météo marginale sur la route, vent traversier à signaler, piste juste au plus défavorable, centrage non vérifié, TAF sous 5 km ou 1500 ft, donnée absente ou trop vieille (météo, TAF, NOTAM, SUP AIP, SIGMET), ou toute autre alerte « À surveiller ». Les alertes « Bon à savoir » n'y changent rien |
| **On peut partir** | Rien de tout cela |

**En attente de l'accord de l'utilisateur (#111).** Une zone interdite (P) encore traversée n'est aujourd'hui qu'une remarque : elle ne rend pas le verdict rouge. Si l'utilisateur est d'accord, elle rejoindra les causes de « Ne pas partir en l'état ». Le changement se fera dans la logique commune du site, pas dans le nouveau graphisme, qui n'aura rien à modifier.

Dès qu'une étape est « Ne pas partir en l'état », le voyage entier l'est. Les raisons sont citées dessous, les ⛔ d'abord. Si elles ne tiennent pas toutes, on écrit combien il en reste (« + 2 autres ») et ce texte **se déplie sur place** : aucune n'est cachée sans le dire. Un lien vers Sécurité ne suffit pas, car une branche sans altitude possible est détaillée dans Route. La liste entière vient de `verdict().all` (⛔ d'abord), et `verdict().red` donne le nombre de raisons qui rendent le verdict rouge : ajoutés par la PR #104, disponibles sur `redesign` quand elle y sera arrivée par `main`. Rien d'autre à coder dans la logique. Le site ne conseille jamais une heure de départ dans le verdict. Le symbole ⛔ est réservé aux alertes bloquantes ; ✕ veut dire « fermer » ou « en panne ».

**Deux décisions prises avec Graphisme.**
- **Onglets** : 6 onglets ne tiennent pas à 390 px. Choix : **défilement horizontal avec fondu**, l'onglet actif ramené dans la vue (un peu de JS côté Technique). On n'utilise pas « 4 onglets + Plus » : cela cacherait Sécurité, Terrains ou Radio, alors que le pilote lit le plus souvent Résumé → Météo → Sécurité → Route. Pour ne rien rater, la synthèse dit « 2 alertes → Sécurité » (lien) et l'onglet Sécurité garde sa pastille de nombre.
- **Barre d'action** (PDF · Envoyer · Partager · Plus) : sur iPhone, elle **remplace la barre du bas** pendant l'écran Résultat, et une flèche en haut ramène à Préparer. Raison : on ne peut pas empiler la barre du bas, la feuille et la barre d'action. Sur iPad et Mac, le menu du haut reste et la barre d'action est en tête du panneau.

Les ex-« 8 boutons » et la rangée de boutons de l'onglet Sécurité se rangent par intention, dans « Plus » et dans les onglets :

| Intention | Contenu |
|---|---|
| **Emporter** | Briefing PDF (court ou complet, #55), Log Excel, Fiche de genou A5, Fiche briefing passagers, Rappels J-1 / J, Garder la carte OACI du trajet (hors ligne), Envoyer vers mon appli, Partager |
| **Suivre** | Bon vol !, Mode en vol (GPS, Dérouter, Cockpit), Surveiller jusqu'au départ, Mettre à jour |
| **Varier** | Préparer le retour, Comparer 3 routes, Comparer avec un autre départ, Vol effectué → carnet |

Les champs de secours ne sont plus dans « Varier » (première version de ce document) : ils rejoignent la panne au décollage et la panne radio dans l'onglet Sécurité, où ils sont déjà aujourd'hui.

---

### 3.4. Voyage à plusieurs étapes

Aujourd'hui, un voyage empile tout : verdict, météo du jour, tableau, avitaillement, coût, règles, check-list, puis une rubrique repliable par étape avec ses 6 onglets. Nouvelle organisation, sans nouveau calcul :

- le **verdict** du voyage reste en tête ;
- un **sélecteur d'étapes** juste dessous : « Voyage · Étape 1 · Étape 2 … ». **Chaque étape y porte le nombre de ses alertes** ⛔ ou ⚠ (« Étape 2 · ⛔ 1 »), pour qu'une alerte bloquante ne reste pas cachée derrière « Voyage » ;
- **Voyage** : tableau des étapes, avitaillement, « Quand partir ? », plan B aux escales, coût, règles du voyage, check-list ;
- **Étape n** : la synthèse de cette étape, puis ses 6 onglets.

Un vol simple n'a pas de sélecteur : ces blocs sont dans ses onglets Météo et Résumé (partie 6.5).

### 3.5. Quand Préparer a besoin de la carte (iPhone)

Préparer et Résultat occupent tout l'écran. La carte revient ainsi :

| Cas | Ce que voit le pilote |
|---|---|
| 📍 **Choisir sur la carte** | La feuille se réduit et la carte apparaît. Un bandeau dit quoi toucher (« Clique sur la carte : le terrain de départ ») avec **Annuler**. Après le choix, **Annuler** ou la touche `Échap`, la feuille remonte au même champ, rien n'est perdu. |
| **Glisser un point de la route** | Bouton **Voir sur la carte** dans le résultat : la feuille se réduit à une ligne (verdict, distance, durée). Le pilote glisse un point, le calcul repart, la ligne se met à jour. Il remonte la feuille quand il veut. |
| **Mesurer, Coupe des espaces** | Même règle : feuille réduite pendant qu'on touche la carte. |
| **Départ simulé** | Le curseur prend la place de la feuille réduite, jamais par-dessus. |

Sur iPad et Mac, la carte reste visible à côté du panneau : rien ne se réduit.

### 3.6. Bandeaux généraux

Une **zone de bandeaux** unique, au-dessus de la barre du bas (ou de la barre d'action sur l'écran Résultat) et au-dessus de la feuille réduite. Quand la feuille est à mi-écran ou en plein écran, le bandeau se pose sur le bas de la feuille, sans jamais couvrir la barre du bas. Une place vide de la hauteur du bandeau est ajoutée sous le contenu, pour que tout reste lisible en faisant défiler. **Un seul bandeau à la fois**, à deux conditions, car un pilote ne doit pas rater une alerte :

1. le bandeau affiché dit **combien d'autres attendent** (« +1 ») ;
2. l'alerte **« météo dégradée » prend tout de suite la place** d'un bandeau moins important déjà affiché (3, 4 ou 5). Celui-ci retourne en attente, il n'est ni fermé ni marqué comme lu. La dégradation est **aussi écrite sous le verdict** (partie 3.3) : fermer le bandeau ne la fait pas disparaître du résultat.

Ordre d'importance :

| Ordre | Bandeau | Boutons gardés |
|---|---|---|
| 1 | Plantage au démarrage (`log.js:75`) | Copier le rapport, Recharger, Fermer |
| 2 | Alerte « météo dégradée » de la surveillance (`prepavol.js:1809`) | Voir, ✕ |
| 3 | Rappel J-1 / J d'une nav enregistrée (`prepavol.js:1779`) | Recalculer, Me prévenir aussi par notification, ✕ |
| 4 | Chargement en échec ou trop long (`log.js:158`) | Réessayer, Journal, Fermer |
| 5 | Nouvelle version du site (`map.js:2018`) | Recharger, ✕ |

- Un chargement normal ne montre pas de bandeau : la pastille d'état dit « Chargement ». Un échec allume la pastille **et** montre le bandeau 4, pour garder « Réessayer » à portée.
- Le bandeau de plantage garde ses styles en ligne et ne dépend pas de `redesign/` : il doit s'afficher même si le nouveau graphisme n'a pas pu se charger.
- Bon vol !, Cockpit et Mode en vol en plein écran : seuls les bandeaux 1 et 2 s'affichent.

---

### 3.7. Ce qui se voit, écran par écran

Demande de l'utilisateur, répétée le 23/12 après avoir accepté « Carte + ciel » (fond océan doux) : **encore plus d'infos visibles sans toucher l'écran**. Les listes sont dans l'ordre d'utilité pour un pilote. Entre parenthèses, la fonction du site qui fournit déjà la donnée.

**Ce qui ne descend jamais.** Si la place manque, c'est la fin des listes qui descend, jamais ceci :

- le verdict et ses raisons (⛔ d'abord), le nombre d'alertes ⛔ et ⚠, « Météo dégradée » ;
- une **vigilance orange ou rouge** sur le terrain ou la route ;
- un **orage signalé ou prévu** (TS, CB, TCU), même si la catégorie est VFR ;
- une **réserve relevée au minimum** (#123), ou le carburant qui manque ;
- les minimums personnels dépassés ;
- la pastille d'état, l'âge du METAR et « ancien, à vérifier » ;
- **« non disponible »** quand la vigilance, les NOTAM ou la météo de route ne sont pas chargés. Une absence d'alerte ne doit jamais se lire « rien à signaler ».

**Carte** (carte plein écran, panneaux flottants)

| Où | Contenu, dans l'ordre |
|---|---|
| iPhone, sans toucher | Recherche ; pastille d'état et heure UTC ; Couches, Outils, zoom ; sur la carte : code, lettre de catégorie et **trait de vent** des terrains ; feuille : nuit aéronautique, alerte des favoris (`favAlerts`), **vigilance orange ou rouge** (`vigOf`, `depAt`), 3 terrains avec code, nom, vent et rafales, catégorie, puis visibilité, plafond, âge du METAR (`cmpCells`) et TAF des 6 h (`tafHours`) ; NOTAM nouveaux (`NOTAM.ad`, `isNew`) ; boutons Préparer, Où voler ?, Météo des terrains |
| iPhone, feuille montée | Autres favoris, dernier briefing (date seule) |
| Mac, en plus | 6 à 8 terrains, avec température et rosée, QNH, meilleure piste, tendance et minimums (`nowTiles`, `cmpCells`) ; panneau « Aujourd'hui » : RTBA actives (`rtbaToday`), vigilance, NOTAM nouveaux ; légende des catégories |
| Derrière un appui | Fiche du terrain ; État des données |

La carte garde au moins 40 % de l'écran sur iPhone.

**Météo sur la carte** (validé par le Pilotage le 23/12)

- **Étiquettes des terrains** : favoris dès le zoom 8, tous dès le zoom 10 ; en dessous, pastille et trait de vent. Sur iPhone, 2 lignes : code et vent, puis catégorie, plafond et visibilité **seulement si ce n'est pas VFR**. Si deux étiquettes se touchent, le favori gagne, puis la moins bonne catégorie. Une étiquette masquée laisse sa pastille.
- **Selon le zoom** (iPhone) :

| Zoom | S'ajoute |
|---|---|
| Moins de 8 | Pastilles de catégorie et trait de vent, radar, vigilance, route préparée, contour des zones P et actives |
| 8 et 9 | Étiquettes des favoris ; noms des zones P, actives ou sur la route ; balises en simple trait |
| 10 et 11 | Étiquettes de tous les terrains ; vitesse des balises ; webcams en pictogramme ; noms des zones R et D |
| 12 et plus | Âge des balises, vignettes des webcams, points VFR |

- **Quand deux choses se touchent**, on garde dans cet ordre : route préparée, pastille d'un terrain, zone P ou active, étiquette d'un favori, étiquette d'un terrain qui n'est pas VFR, autres étiquettes, balise, webcam. 6 étiquettes au plus sur iPhone, 12 sur Mac. Une étiquette ne couvre jamais une pastille ni la route.
- **Tout le vent est en kt**, balises comprises, et les dessins montrent tous **d'où vient** le vent (accord de l'utilisateur le 23/12). **Règle définitive (Pilotage, 23/12) : un trait sans pointe partout**, du terrain vers l'origine du vent : carte, balises, listes, frise, coupe et « Départ simulé ». Une pointe tournée vers l'origine se lirait à l'envers. La direction reste écrite. Sans direction connue, aucun trait. L'âge de la balise est écrit (#125).
- **Réglette de temps** (#126) :

| Moment | Affiché | Source écrite à l'écran |
|---|---|---|
| Dernière heure | Radar | « Radar observé 16:50Z » |
| Maintenant | METAR, balises, éclairs, webcams | « Observé 16:50Z » |
| Futur, terrain par terrain | Catégorie ; vent, rafales, pluie | « Prévu 18Z · TAF » ; « Prévu 18Z · modèle » (`adwx.json`) |

- Dès qu'on quitte « maintenant », le radar et les balises disparaissent, et « **radar : dernière heure seulement** » reste affiché tant qu'on est dans le futur. Le site n'a pas de **carte** de pluie prévue, sauf autour d'un vol préparé (« Départ simulé ») : la pluie future n'est écrite que terrain par terrain.
- Si le TAF prévoit de la pluie, on écrit « pluie (TAF) » : il passe avant le modèle, « pluie (modèle) ». Un terrain sans pictogramme ne veut pas dire « sec ».
- Un terrain sans TAF a une pastille grise « pas de TAF » dans le futur. On ne tire jamais une catégorie du modèle (partie 7 bis).
- La nuit aéronautique et les créneaux RTBA sont dessinés sur la réglette. Un bouton ramène à « maintenant ».
- **Zones** (#127) : P « interdite » ; RTBA « active aujourd'hui » avec ses créneaux ; R et D « **activité à vérifier** », jamais « inactive », sauf si un vol préparé a calculé leur état. Une RTBA sans créneau trouvé : « aucun créneau trouvé, à vérifier (AZBA) ». Tout ce qui est « à vérifier » est en **pointillé**. Les ZRT viennent des SUP AIP : « ZRT, activité à vérifier (SUP n°) ». La couche des zones ne contient que des P, R et D : la légende l'écrit, avec « TSA et ZIT : non affichées, voir SOFIA et le SIA ».
- **SIGMET** : le site les a (`sigmet.json`, source aviationweather.gov) et les vérifie sur la route à chaque calcul (`sigmetHits`). La carte ne les dessine pas : y écrire « SIGMET non dessinés ici, vérifiés au calcul de la route, à confirmer sur aviation.meteo.fr ». « Non disponibles » seulement si le fichier n'est pas chargé.
- Chaque couche allumée a sa légende et son âge. Une couche en échec s'écrit : « Radar indisponible ».
- **Webcams** : date et heure de l'image si elles sont connues, sinon « date inconnue » ; « figée » si elle l'est.
- **Route du dernier vol** : avec sa date, sans couleur météo.

**Résultat** (ciel)

| Où | Contenu, dans l'ordre |
|---|---|
| iPhone, sans toucher | ‹ Modifier, trajet et date ; verdict et raisons (`verdict`) ; météo dégradée ; nombre d'alertes ; étapes ; **grande frise de route** ; 6 cases : départ, arrivée (locale et Z), durée et distance avec **vent moyen** (`meanHead`), carburant requis / à bord avec **marge** (`fuelLines`), masse / maximum avec **centrage** (`mb.status`), nuit aéronautique avec **dernier décollage** (`night.latestDep`) ; barre d'action |
| iPhone, ensuite | METAR ou TAF du départ et de l'arrivée à l'heure de passage ; altitude prévue, altitude de sécurité la plus haute (`legs[].safe`) et dégagement (`altLeg`) ; synthèse, nombre et première ligne (`briefSynth`) ; chance VFR (`ens`) ; les 6 onglets, qui restent ensuite collés en haut |
| Mac, en plus | Sous les onglets, le contenu de l'onglet ouvert : synthèse complète et log de nav. Sous la carte : la frise de route en grand, fréquences dans l'ordre (`freqHtml`, `callPoints`), webcams de la route (`routeCams`) |
| Derrière un appui | Texte complet de chaque rubrique ; Emporter, Suivre, Varier |

**La frise de route** vient juste après le verdict, la météo dégradée et les alertes : elle dit **où** et **quand** ça se gâte. De haut en bas, sur le même axe (distance et heure de passage) :

1. la météo par tronçon, avec son mot et sa raison (`wxRoute.pts`) ;
2. le relief, l'altitude prévue et la base des nuages, écrite « estimée » (`vprofile`, `baseAmsl`). L'axe est au-dessus de la **mer** : les nuages d'un METAR, donnés au-dessus du terrain, sont rehaussés de son altitude, comme dans la coupe du site ;
3. le vent de face ou arrière et la vitesse sol (`legs`) ;
4. à leur place : zone active ⛔, espace à contacter avec sa fréquence (`callPoints`), début de la nuit (`night.pts`).

Un tronçon non calculé est gris hachuré, « non calculé », jamais vert. Une frise par étape. Au doigt : la valeur exacte. Sur petit écran, on garde les lignes 1, 2 et 4.

**Fiche d'un terrain** (ciel)

| Où | Contenu, dans l'ordre |
|---|---|
| iPhone, sans toucher | ‹ retour, ★ ; code, nom, catégorie et sa phrase (`CAT_TXT`), âge du METAR ; juste dessous, s'il y a lieu : **orage** et **minimums dépassés** (`minimaCheck`) ; en grand et à égalité : vent, visibilité, plafond ; QNH, température et rosée, altitude-densité, temps présent ; piste la plus face au vent et **pire cas du travers** (`rwyComps`, `xwWorst`) ; tendance ; « dans tes minimums » ou « non réglés » ; Partir d'ici, Y aller ; **TAF heure par heure, avec les heures** (`tafBarHtml`) ; **fréquences** (`freqHtml`) ; **NOTAM** : nombre, nouveaux, premier texte |
| iPhone, ensuite | Longueur et surface des pistes (`escaleOf`) ; lever, coucher, nuit aéronautique (`sunHtml`) ; carburant, paiement et taxe (`escaleOf`, `feeFor`) ; webcam avec date et année |
| Mac, en plus | Rose et tableau de toutes les pistes (`rwyWindHtml`) ; vent des 24 h (`sparkSvg`) ; METAR brut et TAF en clair (`tafHtml`) ; 3 premiers NOTAM ; SUP AIP proches (`supNearHtml`) ; stations proches ; plusieurs webcams |
| Derrière un appui | Escale et PPR, espaces, balises, vie pratique, liens, carte VAC, Comparer, Expliquer (IA) ; sur iPhone aussi : METAR et TAF bruts, SUP AIP |

**Chiffres qui trompent sans leur contexte.** Chacun garde sa précision, même quand la place manque :

| Donnée | À écrire | Pourquoi |
|---|---|---|
| Marge de carburant (`margin`) | « marge 21 L ». Si `short` est vrai : « marge 21 L, **réserve relevée à 30 min (réglage 20 min)** » | Depuis la PR #129, le calcul compte au moins 30 min de jour et 45 min de nuit (`finalRes`). Sans le dire, le pilote croit que son réglage de 20 min a été utilisé |
| Dernier décollage (`night.latestDep`) | « Au plus tard 16:27Z pour arriver de jour à LFBZ, sans marge ». Une heure par étape | Seule, à côté de la nuit aéronautique, elle se confond avec l'heure du départ |
| Altitude de sécurité (`legs[].safe`) | Avec sa branche, à côté de l'altitude prévue. « Non calculée » si le relief manque | Un calcul du site remplace la valeur absente par 1500 ft : ce chiffre ne doit jamais être affiché |
| Vigilance (`vigOf`) | Phénomène, département et heure de fin | « Vigilance orange » seule peut être une canicule comme un orage |
| Chance VFR (`ens.both`) | « 78 % des scénarios : plafond au-dessus de 1500 ft sol et rafales sous 25 kt » | Un pourcentage seul se lit « chance que le vol se passe bien » |

- Une donnée absente s'écrit « non indiqué » ou « — » : jamais 0, jamais une valeur devinée.
- Un METAR de plus de 90 min porte « ancien, à vérifier », comme aujourd'hui.
- Sans METAR, la fiche montre les stations les plus proches, sans grands chiffres.
- Aucune phrase qui résume ou promet la journée (« Journée VFR correcte… »), ni phrase de météo inventée (« ciel peu nuageux ») : on reprend les textes du site.
- Texte à 11 px au moins, 7 lignes de chiffres au plus par panneau.
- **En trois secondes** : sur la Carte, puis-je voler ici, qu'est-ce qui arrive, Préparer. Dans le Résultat, le verdict, où, quand. Ce qui gêne ces lectures passe derrière un appui.
- **Petit téléphone** (375 × 667, ou environ 660 px de haut avec les barres de Safari) : se replient dans l'ordre les vignettes de webcams, les légendes, la réglette, puis le 3e terrain. Restent toujours : pastille d'état, alertes, vigilance, catégories, heure affichée, Préparer.
- **Pas encore possible** : « terrain fermé » et « hors horaires » sur la fiche. `isClosure` et `outsideHours` sont dans `prepavol.js`, chargé seulement pour une préparation. Issue #120. Écrire « hors horaires ATS », jamais « terrain fermé » : ce sont les horaires du service.

**Préparer** (étapes 1 à 3). Le formulaire renseigne **avant** le calcul.

| Étape | Visible | Replié |
|---|---|---|
| 1 Trajet | Raccourcis (mes navs, dernière préparation, Où voler ?) ; départ et arrivée ; jour, heure locale et Z ; aller-retour ; « Calculer la route », fixe en bas. Dès qu'un terrain est rempli : catégorie, vent, plafond, âge du METAR (`cmpCells`), TAF à l'heure prévue (`tafHours`), NOTAM, piste courte ou usage restreint (`adCheck`) ; distance directe, « sans vent ni contournement » ; nuit aéronautique | Escales et vol local ; réglages avancés |
| 2 Avion et chargement | Avion et régime ; masses ; carburant ; masse et centrage au décollage **en direct** (`massBalance`) ; réserve avec le minimum appliqué ; « valeurs par défaut, non vérifiées » | Bras de levier, masse à vide |
| 3 Pilote | Nom ; licence et certificat médical avec leur date de fin ; nuit ; atterrissages des 90 jours (`recentAlerts`) ; « gardé sur cet appareil » | Carnet récent |

Sur Mac, la carte avec la route directe et les deux terrains est à côté du formulaire. Le compteur Open-Meteo apparaît s'il approche de la limite.

**Les autres rubriques**

| Écran | D'abord |
|---|---|
| Où voler ? | Jour, heure, temps aller ; liste et points sur la carte : temps, distance, mot du modèle, raison la plus gênante, vent à l'arrivée, taxe (`whereToFly`, `whyShort`). « Météo inconnue » se dit, elle ne devient pas « marginal » |
| Webcams | Favoris, puis par distance. Date avec l'année. Les images récentes d'abord ; les **figées** à part, repliées et comptées (420 sur 891 au relevé du 21/12) |
| Radar et alertes | Radar, éclairs, vigilance avec phénomène et heure de fin |
| Moi | Dernières préparations ; licence, médical, expérience ; minimums et leur valeur ; avions ; dernière sauvegarde, en alerte s'il n'y en a aucune |
| Aide et données | L'état de chaque donnée (`fileRow`) et le cycle AIRAC, puis le guide et les liens |

### 3.8. Le ciel

Le fond de ciel est une information pour l'œil. Il ne doit jamais rassurer à tort. (Règle complétée le 22/12 avec les 5 cas relevés par l'Audit.)

**1. Ce que le ciel regarde**

| Écran | Sources |
|---|---|
| Fiche d'un terrain | Le METAR de ce terrain, s'il a **90 min au plus**, **et** son TAF et la tendance du METAR pour les 2 h à venir (TEMPO, BECMG et PROB compris) |
| Résultat | La météo de route de **toutes les étapes du voyage**, pas seulement celle affichée, **et** le METAR ou le TAF du départ, de l'arrivée et du dégagement, chacun à son heure |
| Liste de plusieurs terrains, ou écran sans terrain ni vol | Aucune : ciel neutre |

**2. On garde toujours le pire.** De la source la plus gênante à la moins gênante :

| Ciel | Quand |
|---|---|
| Orage | TS, y compris à proximité ou récent (VCTS, RETS), CB ou TCU dans les nuages, VCSH, orage prévu |
| Neige, puis pluie | Précipitations observées ou prévues |
| Brume | BR, FG, FU, HZ, poussière ou sable, visibilité verticale (VV) |
| Couvert | BKN ou OVC, météo de route marginale ou défavorable, ou **toute catégorie MVFR, IFR ou LIFR sans autre cause visible** (par exemple 3000 m sans code météo) |
| Quelques nuages | FEW ou SCT, ou tout ce qui n'a pas droit au ciel clair |
| Clair | Seulement si toutes les conditions ci-dessous sont remplies |

**3. Le ciel clair se mérite.** Il faut **tout** cela à la fois :

- toutes les sources lues disent VFR (METAR, TAF) ou « VFR favorable » (modèle) ;
- le ciel est annoncé dégagé : CAVOK, SKC ou NSC, ou prévision sans nuages bas. « Aucun nuage détecté » par un capteur automatique (NCD) ne suffit pas ;
- aucun temps présent, récent ou prévu ;
- rafales, ou vent moyen sans rafales annoncées, sous 25 kt et sous le minimum personnel du pilote s'il est réglé.

**4. Quand une donnée manque**

- Rien de récent, ou capteur en panne (`////`), nuages non indiqués, météo de route non calculée, préparation rouverte hors ligne : **ciel neutre**, de jour ou de nuit. **Jamais un beau ciel par défaut.**
- Une source manque mais une autre est mauvaise : on montre la mauvaise.
- Une source manque et les autres sont bonnes : ciel neutre.
- **Ce qui n'est pas publié ne « manque » pas.** Si la collecte des TAF a réussi et que ce terrain n'en a pas, le ciel suit son METAR seul, et l'origine le dit : « Ciel : METAR LFXX 16:50Z, pas de TAF ». Si la collecte a échoué, ou si le TAF du terrain est périmé, c'est une source qui manque. Dans le résultat, un terrain sans METAR ni TAF est couvert par la météo de route.

**5. Le reste**

- **L'heure compte aussi** : jour ou nuit au terrain affiché, ou à l'heure du vol.
- **Le ciel ne parle que de météo.** Un beau ciel peut aller avec « Ne pas partir en l'état » (zone active, carburant…) : le verdict reste donc sur un panneau opaque, avec son symbole et ses mots.
- **Le vent ne se voit pas dans un ciel** : il reste toujours écrit en grand sur la fiche.
- L'information est toujours écrite. Le ciel est décoratif pour un lecteur d'écran, et son origine est indiquée en petit : « Ciel : METAR LFBP 16:50Z », « Ciel : TAF LFBP, orage prévu vers 18Z », « Ciel : prévision du vol » ou « Ciel neutre : pas de donnée récente ».
- **Lisibilité** : tout texte posé sur le ciel garde un contraste de 4,5:1, mesuré sur chaque ciel, du plus clair au plus sombre, dans les deux thèmes. Sinon, le texte va sur un panneau.
- Thème plein soleil : pas de ciel, un fond uni.

**Pour Technique** : une seule fonction pure dans `redesign/`, avec un `console.assert` par ligne des tableaux. Elle doit lire le **message brut** pour CB, TCU, RETS et la tendance : `parseMetar` (`map.js`) ne garde pas ces informations, et s'arrête à TEMPO, BECMG ou NOSIG. `tafHours` donne déjà la catégorie du TAF heure par heure, mais pas les orages ni les précipitations : à lire aussi dans le TAF brut. Aucun calcul existant ne change.

---

## 4. Nouvelles rubriques : lesquelles, et pourquoi

Une rubrique n'est créée que si elle améliore vraiment l'usage et ne casse rien.

| Rubrique | Justification | Coût / risque |
|---|---|---|
| **Météo > Webcams** | Les webcams sont la raison d'être du site (« Webcams Ouest »), mais n'ont **aucune page** : le pilote doit deviner qu'il faut cliquer une icône. Parcours « consulter les webcams » : aujourd'hui, repérer une icône sur la carte, zoomer, cliquer ; avec une galerie, un seul geste. | Données déjà là (`sources.js`, `cams_status.json`, date d'image). Ajouter la date **avec l'année** (#78). Vue nouvelle à coder, sans calcul. |
| **Moi** (regroupement) | Cinq choses personnelles sont dispersées : historique, carnet, minimums (dans la fiche d'un terrain), avion (bras de levier au fond de l'étape 3), sauvegarde (dans l'aide). Aucune n'est nouvelle : on les **rassemble**. | Faible : ce sont des écrans existants, déplacés. |
| **Aujourd'hui** (feuille d'accueil de Carte) | Existe déjà (panneau « Bonjour » + tuiles + favoris). On lui donne un nom et on la fait **remonter en tête**, au lieu des 7 rubriques de couches. | Aucun : c'est le panneau actuel réordonné. |
| *Pastille d'état des données* | Remplace le bouton « Données » et résume les chargements. Symbole et mot (partie 3.2), un clic ouvre « État des données ». Le bandeau d'échec avec « Réessayer » reste, mais dans sa zone (partie 3.6). | Reprend la logique actuelle de `log.js` ; seule la présentation change. |

Idées écartées (non justifiées) : un onglet « Favoris » à part (les favoris sont dans Aujourd'hui et Mes terrains) ; un mode « débutant » séparé (voir partie 5) ; un 6e onglet « Outils » (Mesurer et Coupe vont dans Carte).

---

## 5. Parcours clés

Clics comptés depuis l'ouverture du site, sur iPhone. « Aujourd'hui » = tel que le site fonctionne ; « Cible » = nouvelle structure.

### 5.1. Préparer un vol (samedi matin, Pau, aller-retour 1 h)

| Étape | Aujourd'hui | Cible |
|---|---|---|
| Ouvrir le formulaire | `Préparer un vol` (1) | `Préparer` (1) |
| Départ et arrivée | départ déjà LFBP ; saisir LFBZ (2) | idem |
| Jour et heure | « Samedi » (3), heure (4) *(depuis la PR #63)* | idem |
| Aller-retour | case visible (5) *(#63)* | idem |
| Avion, masses | contrôle de la ligne « chargement par défaut » (#64) | idem, bouton « Changer » |
| Calcul | `Calculer la route` (6) | idem |
| Verdict et raison | en haut (#57) | idem |
| Synthèse | 3 écrans plus bas, lien « ↓ » (#68) | **juste sous le verdict** (#56) |
| Emporter | `Briefing PDF + log Excel`, dossier de 46 pages (#55) | `Briefing PDF` : **court ou complet** (contenu en partie 7) |
| **Total** | ~7 clics, résultat lu en 3 écrans | **6 clics, résultat lu en 1 écran + synthèse** |

### 5.2. Vérifier la météo ou un terrain avant de partir

| | Aujourd'hui | Cible |
|---|---|---|
| Mes terrains | `Terrains` (barre) ou tuile « Météo des terrains » : 2 noms pour le même écran | `Météo > Mes terrains` (1 destination, 1 nom) |
| Un terrain précis | rechercher, valider (Entrée depuis #58), fiche | recherche (en-tête) → fiche : même geste, **depuis n'importe quelle rubrique** |
| Vent sur les pistes | `Pistes`, puis saisir le code OACI | fiche > **Pistes** (déjà le bon terrain) ; sinon `Météo > Pistes` |
| Radar / foudre / vigilance | couches à cocher dans un panneau de 7 rubriques | `Météo > Radar et alertes` : 3 interrupteurs et la légende |
| Mes minimums | cachés dans la fiche d'un terrain | `Moi > Mon profil pilote > Mes minimums` + lien depuis la fiche |

### 5.3. Consulter les webcams

| | Aujourd'hui | Cible |
|---|---|---|
| Voir les webcams d'un terrain | rechercher le terrain, ouvrir la fiche, descendre | `Météo > Webcams` : galerie des favoris d'abord, puis par région ; une vignette = date et heure **avec l'année** |
| Voir les webcams le long de ma route | onglet Météo du résultat | idem + lien « Webcams de ma route » depuis le résultat |
| Webcam figée / ancienne | texte discret (#78 : année manquante) | marque visible « image de 2024 » (rouge) |

### 5.4. Le pilote débutant et le pilote expérimenté

Pas de mode séparé : **une seule structure, deux niveaux de lecture**.

| | Débutant | Expérimenté |
|---|---|---|
| Premier lancement | Visite guidée en 5 étapes (la barre des 5 destinations, Préparer, le résultat, Moi, Aide). Feuille « Aujourd'hui » avec 3 grosses tuiles. | La visite se saute en un clic et ne revient pas. |
| Formulaire | Seul l'**Essentiel** est visible (départ, arrivée, jour, heure, avion) ; les valeurs par défaut sont montrées et expliquées. | « Réglages avancés » replié : sortie / entrée, couloir, éviter, altitudes par branche, escales. Navs enregistrées. |
| Résultat | Verdict, synthèse en phrases, vocabulaire expliqué (VFR / MVFR / IFR, « chance VFR »). | Onglets, log de nav, coupe verticale, comparer 3 routes, Mode en vol. |
| Aide | `?` contextuel dans chaque rubrique + Guide illustré. | Raccourcis clavier, liens utiles. |

---

## 6. Inventaire : fonction actuelle → nouvelle place

Légende : **=** même place logique, seul l'emplacement change ; **↑** monte (plus visible) ; **↓** descend (replié) ; **NEW** nouvelle vue.
Sources : `map.html`, `extras.js` (barre et aide), `map.js` (fiche, couches), `sec-dash.js`, `prepavol.js`, `prep-*.js`, guide illustré (25 chapitres).

### 6.1. Barre du haut

| Fonction actuelle | Nouvelle place |
|---|---|
| Préparer un vol (bouton rond) | **Préparer** (onglet central) ↑ |
| Couches (ouvre le panneau) | **Carte > Couches** |
| Terrains (météo des terrains) | **Météo > Mes terrains** (le nom « Terrains » reste en sous-titre) |
| Pistes (analyse des pistes) | **Météo > Pistes** |
| Profil (vertical) | **Préparer > Résultat > Route > Profil vertical** ; raccourci dans l'en-tête du résultat |
| Mesurer | **Carte > Outils > Mesurer** |
| Historique | **Moi > Mes préparations** ; raccourci « Reprendre » dans Préparer |
| Données (état) | **Aide et données > État des données** + pastille d'état dans l'en-tête ↑ |
| Mon carnet (si activé) | **Moi > Mon carnet** |
| Effacer | **Carte > puce « Effacer le tracé »**, visible seulement s'il y a un tracé ↑ |
| Vues Météo / Navigation / Tout | **Carte > Couches > Vues** (en tête du panneau) |
| Thème : bascule clair / sombre (`theme.js`) | **Moi > Réglages > Thème** |
| *Thème « auto » (suivre l'appareil)* | **Moi > Réglages > Thème**, 3e choix. **NEW** : aujourd'hui le site suit l'appareil seulement avant le premier clic, sans moyen d'y revenir. « Auto » = effacer la clé `aww.theme`, sans nouvelle clé. |
| Horloge UTC | **En-tête** (toujours visible) |

### 6.2. Panneau d'accueil et couches

| Fonction actuelle | Nouvelle place |
|---|---|
| Bonjour : date, lever / coucher, nuit aéronautique, météo du 1er favori | **Carte > Aujourd'hui** |
| Tuiles Préparer un vol / Où voler ? / Météo des terrains | **Aujourd'hui** (3 tuiles), mêmes noms que les rubriques |
| Tuile **Mesurer** (`map.html:61`) | **Carte > Outils > Mesurer** ↓ : 2 touches au lieu d'une. C'est un outil de carte, pas un point de départ du pilote. |
| Panneau Mesurer : vitesse, altitude, heure, vent selon 4 modèles, « Dernier point », « Effacer », « Préparer ce vol » | **Carte > Outils > Mesurer** (feuille réduite pendant qu'on pose les points, partie 3.5) ; « Préparer ce vol » ouvre **Préparer > Nouveau vol** rempli |
| Clic sur un amas de points : « Zoomer ici », « Espaces aériens au-dessus » | **Carte** (feuille du point) |
| Dernier briefing (hors ligne) | **Aujourd'hui** (si présent) et **Moi > Mes préparations** |
| Favoris (puces avec vent) et bandeau d'alertes des favoris | **Aujourd'hui** et **Météo > Mes terrains** |
| Recherche (terrain, ville, OACI, webcam) | **En-tête, sur toutes les rubriques** ↑ |
| Couches « Météo et webcams » : METAR/TAF, aérodromes sans METAR, webcams aérodromes, webcams paysage, observations Météociel, balises vent, radar, vigilance, éclairs | **Carte > Couches > Météo et webcams** |
| Contrôle de lecture du radar animé | **Carte** (commande flottante quand le radar est allumé) |
| Couche NOTAM en route (obstacles, plancher, fenêtre « mon vol ») et SUP AIP localisés | **Carte > Couches > NOTAM et SUP AIP** |
| Liste NOTAM, Liste SUP AIP | **Carte > Couches > NOTAM et SUP AIP** (+ onglet Sécurité du résultat) |
| Espaces : CTR/TMA/CTA, SIV, zones P/R/D, RTBA, points VFR, filtre « mon altitude » | **Carte > Couches > Espaces aériens** |
| Coupe des espaces (clic sur la carte) | **Carte > Outils > Coupe des espaces** |
| Clic droit / appui long : espaces au-dessus du point | **Carte** (geste conservé) ; cité dans Outils |
| Jour / nuit aéronautique (date, curseur, lecture) | **Carte > Couches > Jour / nuit** |
| Fond de carte (7 fonds), contour France et régions, assombrir hors de France | **Carte > Couches > Fond de carte** |
| Outils météo et trafic (**26** liens externes, `map.js:1223`) | **Aide et données > Liens utiles**, en 5 groupes (liste en 6.9) ; les liens météo aussi dans **Météo > Radar et alertes**, les liens webcams aussi en bas de **Météo > Webcams** |
| Légende VFR / MVFR / IFR / LIFR | **Carte** (légende repliable) et **Météo** |
| Statut de chargement (« Chargement… ») | **Pastille d'état** (en-tête) |
| Signaler un problème | **Aide et données > Signaler un problème** |
| Télécharger le site (zip) | **Aide et données > À propos** |
| Mention « outil d'aide uniquement » et insigne du concepteur | **À propos** ; mention courte gardée au pied du résultat et du PDF |

### 6.3. Aide, visite, données personnelles

| Fonction actuelle | Nouvelle place |
|---|---|
| `?` : Comment préparer une nav (7 points) | **Aide et données > Comment ça marche** |
| Visite guidée des boutons | **Aide et données > Visite guidée** (+ au premier lancement) |
| Guide d'utilisation illustré | **Aide et données > Guide** |
| Nouveautés | **Aide et données > Nouveautés** (3 puis « Tout voir », #54) |
| Sauvegarder / restaurer mes données | **Moi > Mes données** |
| Installer l'application (PWA) | **Moi > Mes données** |
| *Lien « Revenir à l'ancien graphisme »* (**NEW**, refonte) | **En haut de chaque écran pendant l'essai**, puis **Moi > Réglages** à partir de J6 |
| Compteur des appels Open-Meteo du jour (aujourd'hui dans le formulaire et dans l'aide) | **Préparer** : sous « Calculer la route » **et** dans « Où voler ? », tant que le quota peut être atteint (#83) ; rappelé dans **État des données** |
| État des données (AIRAC, fraîcheur, journal technique) | **Aide et données > État des données** |
| Assistant IA Info-Pilote (un des 26 liens) | **Aide et données > Liens utiles** |

### 6.4. Fiche d'un terrain

| Fonction actuelle | Nouvelle place |
|---|---|
| Tuiles : vent, visibilité, plafond, QNH, température, altitude-densité ; catégorie en clair, âge du METAR | **Météo > Un terrain** (en tête) |
| Tendance, vent dans l'axe des pistes, TAF heure par heure | **Un terrain** |
| Fréquences et boutons-raccourcis vers les rubriques | **Un terrain** |
| Rubriques : NOTAM, TAF, METAR, escale, SUP AIP, espaces | **Un terrain** (sections repliables) |
| Webcams du terrain | **Un terrain** et **Météo > Webcams** ↑ |
| Carburant, horaires, carte VAC, soleil | **Un terrain** |
| **Expliquer (IA)** : METAR, TAF et NOTAM expliqués (`map.js:1091`) | **Un terrain**, bouton de l'en-tête de la fiche ; l'avertissement « Aide IA, pas une source officielle » reste collé à la réponse. Bouton visible seulement si le service est configuré, comme aujourd'hui. |
| **Contact pour l'escale** : e-mail PPR pré-rempli, téléphones, sites, « **Copier une demande type** » (`map.js:1508`) | **Un terrain > Escale et PPR** ; aussi **Résultat > Terrains > Escale** (même texte, rempli avec le vol) |
| **Vie pratique** : taxis, transports, restos, notes « Enregistrer sur cet appareil », « Proposer au club » ; **lieux proches OpenStreetMap** (taxis, gares, location de voiture, vélos) avec téléphone, site et itinéraire (`map.js:1483`) | **Un terrain > Vie pratique** |
| **Balises et observations à proximité** (`map.js:1052`) | **Un terrain > Balises** |
| **« Autres sites météo »**, 8 liens calés sur le terrain (`map.js:1026`) | **Un terrain > Liens**. À ne pas confondre avec les 26 liens utiles (6.9), qui sont généraux. |
| **Taxe d'atterrissage** : tarif, « Enregistrer la taxe », « Proposer ce tarif au club », sites de tarifs | **Un terrain > Taxes** ; reprise dans **Résultat > Résumé > Coût du vol** |
| TAF « En clair / Codé », METAR brut, évolutions du TAF, stations les plus proches quand il n'y a pas de METAR | **Un terrain** (le choix En clair / Codé reste mémorisé) |
| ★ Favori | **Un terrain** ; liste dans Aujourd'hui et Mes terrains |
| Partir d'ici / Y aller | **Un terrain** (mêmes boutons) |
| Comparer 2 ou 3 terrains | **Météo > Comparer des terrains** |
| Mes minimums personnels (plafond, visibilité, vent, travers) | **Moi > Mon profil pilote > Mes minimums** ↑ ; lien « Régler mes minimums » conservé dans la fiche |
| Tableau « Météo des terrains » (cartes par terrain, vent sur 24 h, webcam), filtres et « 📍 Ma position » (terrains autour de moi) | **Météo > Mes terrains** (filtres en tête) |
| Analyse des pistes (code OACI, rose, sources) | **Météo > Pistes** ; lien « Pistes de ce terrain » dans la fiche (décidé le 22/12) |

### 6.5. Préparer un vol et son résultat

| Fonction actuelle | Nouvelle place |
|---|---|
| Étape 1 Trajet : départ, arrivée, points tournants, 📍 sur la carte, heure, dégagement | **Préparer > Nouveau vol > 1 Trajet** (Essentiel) |
| Boutons Aujourd'hui / Demain / Samedi ; aller-retour | **1 Trajet** (Essentiel) |
| 📍 Choisir un terrain ou un point sur la carte (`prepavol.js:1119`) | **1 Trajet**, même bouton ; la carte revient pendant le choix (partie 3.5) |
| **Contrôle des terrains** : piste trop courte pour l'avion choisi, usage privé ou restreint, restrictions de la VAC (`prepavol.js:928`) | **1 Trajet**, juste sous Départ / Arrivée, visible dès qu'il y a une remarque ; rappelé en **2 Avion et chargement**, car il dépend de l'avion |
| Point de sortie / d'entrée, couloir (NM), éviter, altitudes par branche | **1 Trajet > Réglages avancés** ↓ |
| Escales, vol local, charges et avitaillement aux escales | **1 Trajet > Escales et vol local** ↓ |
| Étape 2 Avion et chargement : avion, régime, immatriculation, masse à vide, masses, carburant, réservoir supplémentaire, réserves, altitude | **2 Avion et chargement** ; ligne « chargement par défaut » + « Changer » en tête |
| Bras de levier et enveloppe de centrage (fiche de pesée) | **Moi > Mes avions** ; lien depuis l'étape 2 |
| Étape 3 Pilote : nom, profil, licence, médical, nuit, expérience récente (carnet récent), partage du coût | **3 Pilote** ; sauvegarde dans **Moi > Mon profil pilote** |
| Calculer la route | **Préparer** (bouton principal du formulaire) |
| Briefing PDF + log Excel (dossier complet) | **Résultat > Emporter** ; version **courte / complète** (#55) |
| Log Excel seul | **Emporter** |
| Navs enregistrées (« Enregistrer cette nav », ouvrir, supprimer) | **Préparer > Mes navs enregistrées** ; le bouton « Enregistrer cette nav » reste sous le formulaire |
| Prix du carburant aux escales, partage du coût | **1 Trajet > Escales** et **3 Pilote** (inchangé) ; résultat dans **Résumé > Coût du vol** |
| Nav d'entraînement | **Préparer > S'entraîner** ↓ |
| Où voler ? (jour, heure, temps aller, cartes par terrain) | **Préparer > Où voler ?** + tuile d'Aujourd'hui |
| Comparer avec un autre départ | **Préparer > Comparer des départs** ; aussi « Varier » dans le résultat |
| Verdict et anneau (probabilité VFR si elle est connue, sinon ✓ / ! / ✕) | **Résultat, en tête** ; toucher l'anneau mène à **Météo > Fiabilité de la prévision** |
| **Changements depuis le briefing précédent** (`prepavol.js:1724`) | **Résultat, entre le verdict et la synthèse** ↑, seulement s'il y a un changement |
| **Mes notes sur les terrains**, rappelées à chaque préparation | **Onglet Résumé**, en tête ; saisie dans **Terrains > Escale** |
| Synthèse du briefing (5 rubriques) et « À vérifier » | **Résultat, sous le verdict** ↑ (#56) |
| Âge des données (METAR, TAF, NOTAM, SUP AIP, météo de route) | **Résultat** (bandeau) et **État des données** |
| Log de nav (branches), carburant détaillé, performances au plus défavorable, masse et centrage, clairances à demander, dernier décollage de jour | **Onglet Résumé** |
| **Coût du vol**, comparaison des avions du club, détail par étape, **export CSV pour le club** (`prepavol.js:3997`, `4042`) | **Onglet Résumé > Coût du vol** (replié) |
| **Règles du voyage** : plan de vol, gilets, Corse, nuit, documents (`prepavol.js:3964`) | **Onglet Résumé > Avant de partir** |
| **Check-list avant départ**, cases mémorisées (`prepavol.js:3958`) | **Onglet Résumé > Avant de partir**, sous les règles ; toujours imprimée dans le PDF |
| Onglet Météo : TAF départ et arrivée, bande météo de la route, webcams de la route, GRAMET, TEMSI/WINTEM | **Onglet Météo** |
| **Meilleur créneau de départ**, météo de la journée, **climat** si le vol est au-delà des prévisions (`prepavol.js:4091`, `4221`) | **Onglet Météo > Quand partir ?**, premier bloc |
| **Plan B à chaque escale** : dormir, terrains voisins, prochain jour favorable (`prepavol.js:4181`) | **Onglet Météo**, sous « Quand partir ? » ; vue **Voyage** s'il y a plusieurs étapes (partie 3.4) |
| **Probabilité de vol VFR** (ensemble ECMWF, 51 scénarios, `prepavol.js:2294`), **indice de confiance** sur 3 modèles (`2262`), modèles par branche | **Onglet Météo > Fiabilité de la prévision** (les trois ensemble) |
| **Vol en montagne** : cols, vent sur les crêtes, règles de base (`prepavol.js:2360`) | **Onglet Météo > Vol en montagne**, seulement si la route passe en montagne |
| Onglet Sécurité : alertes, minima VFR, parachutage, nuit, réserve, NOTAM de la nav en français simple, « Et si… » | **Onglet Sécurité** (3e position) ↑ |
| **Panne au décollage** : champs dans l'axe de la piste (`prepavol.js:1479`) ; **Chercher les champs de secours** ; panne radio | **Onglet Sécurité > En cas de panne** (les trois ensemble) |
| **Éoliennes et lignes HT** (`prepavol.js:1490`) | **Onglet Sécurité > Obstacles** |
| Onglet Route : coupe verticale (calques, essai d'une autre altitude − / +, Agrandir), espaces traversés, demi-tour et point de non-retour, altitude conseillée et profil par branche, repères, contrôle de l'estime, AZBA, GPX / .fpl | **Onglet Route** (le « Profil » de la barre mène ici) |
| Onglet Terrains : distances décollage / atterrissage, dégagement, arrivée, escale, déroutements, liens VAC | **Onglet Terrains** |
| **Photo du terrain d'arrivée et schéma du tour de piste** (`prepavol.js:1503`, aujourd'hui dans Sécurité) | **Onglet Terrains > Arrivée** ↑ : on le cherche avec les pistes. La mention « le circuit officiel est sur la VAC » reste. |
| Mes notes, taxe ou info à proposer au club (fiche escale) | **Onglet Terrains > Escale** |
| Onglet Radio : fréquences dans l'ordre, fiche radio, plan de vol FPL, phraséologie | **Onglet Radio** |
| Envoyer vers mon appli (SDVFR, SkyDemon, ForeFlight, Garmin, Mach7…) | **Emporter** (bouton visible) |
| Partager (lien) | **Emporter** (bouton visible) |
| **Bon vol !** : l'essentiel en gros, écran gardé allumé (`prepavol.js:1445`) | **Suivre**, premier bouton ↑ ; plein écran, « Fermer » ramène au résultat |
| Mode en vol (GPS, Dérouter, Cockpit) | **Suivre** ; plein écran pour Cockpit |
| Mettre à jour ; Surveiller jusqu'au départ | **Suivre** |
| Rappels J-1 / J ; Fiche de genou A5 ; Fiche briefing passagers ; Garder la carte OACI du trajet | **Emporter** |
| Préparer le retour ; Comparer 3 routes ; Vol effectué → carnet | **Varier** |
| Curseur « Départ simulé » (Voir le vol, Utiliser) | **Carte** (barre contextuelle quand un vol est préparé) + onglet Météo |
| Route magenta sur la carte (cap, distance, temps par branche) | **Carte** |
| **Glisser un point de la route**, ou le milieu d'une branche pour en ajouter un (`prepavol.js:2498`) | **Carte**, depuis « Voir sur la carte » dans le résultat (partie 3.5) |
| Voyage à plusieurs étapes : tableau des étapes, avitaillement, une rubrique repliable par étape | **Résultat > sélecteur d'étapes** (partie 3.4) |
| Historique : 25 dernières préparations (PDF, Excel, Refaire) | **Moi > Mes préparations** |

### 6.6. Carnet de vol

| Fonction actuelle | Nouvelle place |
|---|---|
| Mon carnet en ligne (lien e-mail, double authentification, ajout, export CSV, suppression) | **Moi > Mon carnet** |
| Carnet de vol récent de l'étape 3 (appareil seulement) | **3 Pilote** ; rappelé dans **Moi > Mon profil pilote** avec la différence avec le carnet en ligne |

### 6.7. Liens et raccourcis qui doivent continuer à marcher

| Lien | Aujourd'hui | Rubrique ouverte dans le nouveau graphisme |
|---|---|---|
| `map.html#prep` | Raccourci « Préparer un vol » de l'appli installée (`app.webmanifest`) | **Préparer > Nouveau vol** |
| `map.html#vol=…` | Lien partagé : remplit le formulaire puis lance le calcul | **Préparer**, message « Préparation reçue par lien : calcul en cours… », puis **Résultat** |
| `?code=…`, `#access_token=…`, `?error_description=…` | Retour du lien de connexion reçu par e-mail | **Moi > Mon carnet** |
| Réouverture après « Nouvelle version » (`aww.reopen`) | Rouvre Préparer ou l'Historique | **Préparer** ou **Moi > Mes préparations** |
| Touche `/` ; `Échap` ; `←` `→` entre les onglets ; Entrée dans la recherche | Clavier | Identiques |

Les nouveaux menus n'utilisent ni `#prep`, ni `#vol=`, ni `#access_token=` pour leurs propres adresses.

### 6.8. Bandeaux et fenêtres par-dessus la carte

| Fonction actuelle | Nouvelle place |
|---|---|
| Barre de chargement, plantage, nouvelle version, rappel J-1 / J, météo dégradée | **Zone de bandeaux** (partie 3.6) |
| Bandeau « Clique sur la carte… » et Annuler | **Carte**, feuille réduite (partie 3.5) |
| Journal : « Copier le rapport », « Télécharger le journal complet », « Écrire un e-mail » | **Aide et données > Signaler un problème** |

### 6.9. Les 26 liens utiles, par groupe

| Groupe | Liens |
|---|---|
| Météo (9) | Satellite France, Satellite Europe, Radar Sud-Ouest, Radar Espagne N., Foudre, Windy Ouest, METAR/TAF zone, Aeroweb, Balises Holfuy |
| NOTAM, VAC et cartes (5) | SIA (VAC), NOTAM SOFIA, Carte OACI, NOTAM carte (notaminfo), Suivi NOTAM (Amenai) |
| Trafic (4) | SafeSky, Planeurs (Flarm), Flightradar24, Spotair |
| Webcams (5) | Infoclimat, Aéroports (Worldcam), Aéroports (OpenCCTV), Catalogne (FAC), Caméras « all-sky » |
| Apprendre et sites amis (3) | Assistant IA Info-Pilote, Sécurité des vols (VFR-pilote), Site Inter Aéro |

**Contrôle.** La première version affirmait qu'aucune fonction ne manquait : c'était faux. L'Audit a comparé le tableau à un inventaire indépendant de 444 éléments et relevé une vingtaine d'oublis (issue #88). Cette version les place tous et ajoute ceux trouvés en relisant les boutons et les rubriques repliables de chaque fichier JS. L'Audit a repassé son inventaire le 22/12 : tout a une place, après l'ajout des trois derniers éléments de la fiche d'un terrain. Les fonctions de **données et de calcul** (collecte, calculs, API) ne sont pas des menus et restent inchangées.

---

## 7. Lien avec les issues et PR

| Issue | Place dans la refonte |
|---|---|
| **#52** (libellés de la barre, regroupement des boutons sur téléphone) | **Intégrée à la refonte** : les 5 destinations remplacent la barre à 7 sections ; les noms sont fixés dans la partie 6. Ne plus traiter séparément. |
| **#55** (PDF de 46 pages pour 1 h de vol) | Briefing **court / complet** dans « Emporter ». Contenu du court choisi par l'utilisateur le 22/12 : pour chaque étape, log de nav, carte du trajet, météo en une page, NOTAM et SUP AIP qui touchent la route et les terrains ; plus la page « Sources et validités » et toutes les alertes bloquantes (⛔). Le complet reste disponible. Code après le feu vert du Pilotage. |
| **#56** (synthèse sous le verdict) | Ordre du résultat (partie 3.3). À finir sur `main` seulement si presque prêt. |
| #51 / PR #70 (« Où voler ? ») | `Préparer > Où voler ?`, les cartes par terrain restent ; chaque carte porte une **pastille avec le mot** « VFR favorable », « VFR marginal » ou « VFR défavorable » (règle des mots météo, partie 7 bis), pas seulement des points colorés. À faire dans le nouveau graphisme. |
| #54 (Quoi de neuf, visite) | Nouveautés et visite sous « Aide et données » ; la visite passe à 5 étapes. |
| #78 (date de webcam sans année) | Corrigé avant la rubrique Webcams, qui s'en sert. |
| #83 (appels Open-Meteo de « Où voler ? ») | Le compteur reste visible dans Préparer et « Où voler ? » (partie 6.3). |
| **#88** (fonctions sans place) | Traitée par cette version. |
| #48 à #50, #53, #57 (formulaire, défauts, recherche, TAF, verdict) | Déjà sur `main`, conservés tels quels. |

---

## 7 bis. Contraintes visuelles retenues (Graphisme, 21/12)

1. Barre du bas : 5 entrées de 78 px à 390 px, icône + libellé de 11 px au moins, zone tactile de 44 px, marge de sécurité iPhone. « Préparer » est mis en avant par sa **forme** (plein, légèrement surélevé), pas par l'orange : l'orange est réservé à ce qui demande de l'attention.
2. En-tête : loupe + heure UTC dans la pastille (partie 3.2).
3. Pastille d'état : symbole + mot, jamais la couleur seule.
4. Onglets du résultat : défilement avec fondu, onglet actif ramené dans la vue.
5. Barre d'action : remplace la barre du bas sur l'écran Résultat (iPhone). Sur iPad et Mac, le menu est en haut (partie 3.2).
6. Feuille du bas à 3 hauteurs ; pastille avec le mot sur chaque carte de « Où voler ? ».

**Règle des mots météo** (corrigée le 22/12 : la première version demandait à tort VFR / MVFR / IFR / LIFR sur « Où voler ? »). Le mot dit d'où vient l'information :

| Source | Mots affichés | Où |
|---|---|---|
| **METAR et TAF** (observation, prévision d'aérodrome) | VFR, MVFR, IFR, LIFR | Carte, fiche d'un terrain, Mes terrains, frise du TAF |
| **Modèle de prévision** | VFR favorable, VFR marginal, VFR défavorable (`WXTXT` dans `prepavol.js`) | « Où voler ? », météo le long de la route, « Départ simulé » |

- On ne traduit jamais l'un en l'autre : le site ne calcule pas de catégorie MVFR ou IFR à partir du modèle.
- Un ancien briefing (« Dernier briefing », Mes préparations) ne porte **aucune** pastille météo : elle pourrait être périmée. Il montre sa date.

**Quand colorer le vent traversier.** Mêmes seuils que le site aujourd'hui, le nouveau graphisme ne les change pas :

| Écran | Orange | Rouge |
|---|---|---|
| Fiche d'un terrain (aucun avion choisi, `rwyWindHtml` dans `map.js`) | – | Le pire cas dépasse le minimum personnel du pilote |
| Résultat (`crossWinds` et sa couleur dans `prepavol.js`) | Le pire cas dépasse le minimum personnel, **ou** atteint 80 % du vent traversier démontré de l'avion | Le vent, rafales comprises, dépasse le minimum personnel |

Sans minimum réglé ni avion choisi, le vent traversier s'affiche sans couleur. Le vent démontré vient du manuel de vol : ce n'est pas une limite réglementaire, le texte doit continuer à le dire.

---

## 8. Décisions, contraintes et limites

**Décidé le 22/12/2026**

| Sujet | Choix | Par |
|---|---|---|
| Les 5 rubriques : Carte, Météo, Préparer, Moi, Aide et données | Retenues | Utilisateur |
| Webcams | Sous **Météo**, pas de 6e destination | Utilisateur |
| Contenu du briefing court (#55) | Voir partie 7 | Utilisateur |
| Nom de l'onglet 4 | **Moi** | Pilotage, avis UX et Audit |
| Pistes | Sous-rubrique de **Météo**, avec un lien dans la fiche d'un terrain | Pilotage, avis UX et Audit |
| Voyage à plusieurs étapes | Sélecteur « Voyage · Étape n » avec le nombre d'alertes de chaque étape (3.4) | Pilotage, avis UX et Audit |
| Choix d'un point sur la carte (iPhone) | Feuille réduite pendant le choix (3.5), **sous réserve que Technique confirme la faisabilité** | Pilotage, avis UX et Audit |
| Bandeaux | Un seul à la fois, avec les deux conditions de la partie 3.6 | Pilotage, avis UX et Audit |
| Photo du terrain d'arrivée | **Onglet Terrains > Arrivée** (6.5) | Pilotage, avis UX et Audit |
| Style | **« Carte + ciel »** : carte plein écran avec panneaux flottants pour Carte ; ciel et grands chiffres pour la météo, la fiche et le résultat. Fond de carte **océan doux**. Encore plus d'infos visibles (3.7). Confirmé le 23/12 | Utilisateur |
| Règle du ciel | Partie 3.8 | Pilotage, remarque UX |

Les choix du Pilotage sont réversibles.

**Contrainte : les clés de stockage ne changent pas.** Toutes les clés `aww.*`, dont `aww.prep2.*`, gardent leur nom et leur format. La sauvegarde, la restauration, l'historique, les favoris, les minimums, les profils, les notes, les taxes et la check-list en dépendent. Même règle pour les caches `aww-history`, `aww-briefings`, `aww-tiles`, `aww-offline-vac` et `aww-om` (documents, cartes et dernière météo hors ligne). Un pilote doit pouvoir passer de l'ancien au nouveau graphisme, et revenir, sans rien perdre. Une nouvelle préférence prend une **nouvelle** clé, jamais une clé existante.

**Ce que ce document ne décide pas**

- Le **graphisme** (icônes, couleurs, formes des feuilles) : Graphisme, maquettes détaillées (J3).
- Le **code** : l'intégration passe par `redesign/shell.js` (Technique), les identifiants actuels (`btn-prep`, `btn-hist`, `pf-*`) restent pour ne rien casser et garder l'ancien graphisme intact.
- **Réserve de carburant** : une réserve finale choisie sous le minimum (30 min de jour, 45 min de nuit) est relevée à ce minimum dans le calcul (#123, accord de l'utilisateur le 23/12). S'il manque du carburant, le verdict est rouge ; sinon, une remarque dit que la réserve a été relevée. C'est fusionné dans `main` (PR #129) ; `redesign` l'aura quand Technique y fusionnera `main`. L'écran écrit alors « réserve relevée à 30 min (réglage 20 min) », comme en 3.7.
- **Mesure du succès** (à vérifier à J4 sur Mac puis iPhone) : parcours 5.1 en 6 clics ou moins ; aucune fonction du tableau introuvable en 3 clics, **contrôlé aussi avec l'inventaire indépendant de l'Audit** ; aucune fenêtre ne se superpose à une autre sur iPhone.

---

## 9. Non vérifié

- Les clics « Aujourd'hui » sont comptés d'après les captures de l'audit du 20/12 et le parcours du 21/12 (Chromium, météo simulée) ; pas mesurés dans Safari ni sur un vrai téléphone.
- L'audit du 20/12 ne contient que 4 captures, sans texte : les constats 3 à 6 sont lus sur ces images.
- La règle « un seul bandeau à la fois » et la feuille réduite demandent du code dans `redesign/shell.js` : faisabilité à confirmer par Technique.
- Les numéros de ligne sont ceux de `redesign` au 22/12/2026.
- Les ajouts du 23/12 dans la partie 3.7 n'ont pas encore été essayés en maquette : la place réelle à 390 px est à vérifier.
