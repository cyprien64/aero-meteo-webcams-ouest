# Refonte Aéro Météo : arborescence, menus et parcours (J2)

Livrable de l'équipe Expérience utilisateur, issue #80, branche `redesign`.
État : brouillon pour relecture (Graphisme, Audit, Pilotage), puis validation de l'utilisateur.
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
| 3 | Sur iPhone, **plusieurs fenêtres se superposent** : curseur « Départ simulé », boîte d'erreur « Sources de données : échec », formulaire. La boîte d'erreur cache la carte. | Une seule feuille ouverte à la fois ; les erreurs deviennent une **pastille d'état** qui n'empêche rien. |
| 4 | Le formulaire est un seul long écran (points de sortie et d'entrée, couloir, éviter, altitudes par branche…) alors qu'un vol simple demande 3 champs. | **Essentiel visible, avancé replié.** |
| 5 | Le résultat commence par **8 boutons d'action** avant le contenu (Mettre à jour, Rappels, Mode en vol, Fiche de genou, Comparer 3 routes, Surveiller, Partager…). | Verdict et synthèse d'abord (#56) ; actions regroupées par **intention**. |
| 6 | La synthèse du briefing est à 3 écrans sous le verdict ; l'onglet **Sécurité** (alertes) est 5e sur 6. | Synthèse sous le verdict ; Sécurité remonte en 3e position. |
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
5. **Toujours visibles** : la recherche, l'heure UTC et l'état des données (une pastille verte, orange ou rouge).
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
   └─ Réglages (thème clair / sombre / auto)

5. AIDE ET DONNÉES
   ├─ Comment ça marche (aide en 7 points)
   ├─ Visite guidée
   ├─ Guide d'utilisation illustré
   ├─ Nouveautés (3 dernières, puis « Tout voir »)
   ├─ État des données (cycle AIRAC, fraîcheur de chaque donnée, journal technique)
   ├─ Liens utiles (14 sites externes, Assistant Info-Pilote)
   ├─ Signaler un problème
   └─ À propos (avertissement réglementaire, sources, télécharger le site)
```

### 3.2. Menus par appareil

| Appareil | Navigation principale | Navigation secondaire |
|---|---|---|
| **iPhone** (390 px) | Barre d'onglets en bas : Carte · Météo · **Préparer** · Moi · Aide. | Dans une rubrique : liste de sous-rubriques en haut (puces défilantes) ou en liste. Feuille du bas à 3 hauteurs (réduite, mi-écran, plein écran) pour la fiche et le résultat. |
| **iPad** | Rail vertical à gauche (mêmes 5 entrées + libellés). | Panneau latéral à droite (fiche, résultat), la carte reste visible. |
| **Mac** | Rail vertical à gauche, avec libellés. Raccourcis clavier (`/` recherche, `Échap` ferme). | Panneau latéral gauche ou droit ; le résultat peut occuper 2 colonnes. |

**En-tête (décidé avec Graphisme).** Sur iPhone : la recherche est une **loupe** qui s'étend au toucher ; l'**heure UTC est dans la pastille d'état** (« ✓ À jour · 14:05Z »). Sur iPad et Mac, la recherche reste un champ visible. L'heure UTC reste donc toujours affichée, et un clic sur la pastille ouvre « État des données ».

**Pastille d'état : jamais la couleur seule.** Trois états, chacun avec un symbole et un mot court : ✓ **À jour** · ! **À vérifier** · ✕ **En panne**. Lisible en plein soleil, et pour un daltonien.

**Feuille du bas à 3 hauteurs** (réduite, mi-écran, plein écran) : poignée visible ; la hauteur réduite ne recouvre jamais la barre du bas.

Pourquoi **Préparer** est au centre et plus gros : c'est l'action n° 1 du site (le parcours du pilote). La barre actuelle le faisait déjà (bouton rond à gauche) : on garde l'idée.

### 3.3. Le résultat d'une préparation

Ordre de lecture proposé (corrige les constats 5 et 6) :

```
RÉSULTAT d'un vol                                     [ ‹ Modifier ]  « LFBP → LFBZ · sam. 26/12 09:30 »
 1. Verdict (anneau « chance VFR ») + raison en une phrase           (#57, déjà fait)
 2. Synthèse du briefing (5 rubriques)                                (#56)
 3. Barre d'actions : [ Briefing PDF ]  [ Envoyer à mon appli ]  [ Partager ]  [ Plus ▾ ]
 4. Onglets : Résumé · Météo · Sécurité · Route · Terrains · Radio    (Sécurité passe de 6e à 3e)
```

**Deux décisions prises avec Graphisme.**
- **Onglets** : 6 onglets ne tiennent pas à 390 px. Choix : **défilement horizontal avec fondu**, l'onglet actif ramené dans la vue (un peu de JS côté Technique). On n'utilise pas « 4 onglets + Plus » : cela cacherait Sécurité, Terrains ou Radio, alors que le pilote lit le plus souvent Résumé → Météo → Sécurité → Route. Pour ne rien rater, la synthèse dit « 2 alertes → Sécurité » (lien) et l'onglet Sécurité garde sa pastille de nombre.
- **Barre d'action** (PDF · Envoyer · Partager · Plus) : sur iPhone, elle **remplace la barre du bas** pendant l'écran Résultat, et une flèche en haut ramène à Préparer. Raison : on ne peut pas empiler la barre du bas, la feuille et la barre d'action. Sur iPad et Mac, le rail reste et la barre d'action est en tête du panneau.

Les ex-« 8 boutons » se rangent par intention, dans « Plus » et dans les onglets :

| Intention | Contenu |
|---|---|
| **Emporter** | Briefing PDF (court ou complet, #55), Log Excel, Fiche de genou A5, Fiche briefing passagers, Rappels J-1 / J, Garder la carte OACI du trajet (hors ligne), Envoyer vers mon appli, Partager |
| **Suivre** | Mode en vol (GPS, Dérouter, Cockpit), Surveiller jusqu'au départ, Mettre à jour |
| **Varier** | Préparer le retour, Comparer 3 routes, Comparer avec un autre départ, Chercher les champs de secours, Vol effectué → carnet |

---

## 4. Nouvelles rubriques : lesquelles, et pourquoi

Une rubrique n'est créée que si elle améliore vraiment l'usage et ne casse rien.

| Rubrique | Justification | Coût / risque |
|---|---|---|
| **Météo > Webcams** | Les webcams sont la raison d'être du site (« Webcams Ouest »), mais n'ont **aucune page** : le pilote doit deviner qu'il faut cliquer une icône. Parcours « consulter les webcams » : aujourd'hui, repérer une icône sur la carte, zoomer, cliquer ; avec une galerie, un seul geste. | Données déjà là (`sources.js`, `cams_status.json`, date d'image). Ajouter la date **avec l'année** (#78). Vue nouvelle à coder, sans calcul. |
| **Moi** (regroupement) | Cinq choses personnelles sont dispersées : historique, carnet, minimums (dans la fiche d'un terrain), avion (bras de levier au fond de l'étape 3), sauvegarde (dans l'aide). Aucune n'est nouvelle : on les **rassemble**. | Faible : ce sont des écrans existants, déplacés. |
| **Aujourd'hui** (feuille d'accueil de Carte) | Existe déjà (panneau « Bonjour » + tuiles + favoris). On lui donne un nom et on la fait **remonter en tête**, au lieu des 7 rubriques de couches. | Aucun : c'est le panneau actuel réordonné. |
| *Pastille d'état des données* | Remplace la boîte d'erreur qui masque la carte (audit du 20/12) et le bouton « Données ». Un point vert, orange ou rouge, un clic ouvre « État des données ». | Reprend la logique actuelle de `log.js` ; seule la présentation change. |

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
| Emporter | `Briefing PDF + log Excel`, dossier de 46 pages (#55) | `Briefing PDF` : **court (2 pages) ou complet** |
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
| Thème | **Moi > Réglages > Thème** |
| Horloge UTC | **En-tête** (toujours visible) |

### 6.2. Panneau d'accueil et couches

| Fonction actuelle | Nouvelle place |
|---|---|
| Bonjour : date, lever / coucher, nuit aéronautique, météo du 1er favori | **Carte > Aujourd'hui** |
| Tuiles Préparer un vol / Où voler ? / Météo des terrains | **Aujourd'hui** (3 tuiles), mêmes noms que les rubriques |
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
| Outils météo et trafic (14 liens externes) | **Aide et données > Liens utiles** ; les liens météo aussi dans **Météo > Radar et alertes** |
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
| Compteur de requêtes météo (poids Open-Meteo) | **État des données** |
| État des données (AIRAC, fraîcheur, journal technique) | **Aide et données > État des données** |
| Assistant IA Info-Pilote | **Aide et données > Liens utiles** |

### 6.4. Fiche d'un terrain

| Fonction actuelle | Nouvelle place |
|---|---|
| Tuiles : vent, visibilité, plafond, QNH, température, altitude-densité ; catégorie en clair, âge du METAR | **Météo > Un terrain** (en tête) |
| Tendance, vent dans l'axe des pistes, TAF heure par heure | **Un terrain** |
| Fréquences et boutons-raccourcis vers les rubriques | **Un terrain** |
| Rubriques : NOTAM, TAF, METAR, escale, SUP AIP, espaces | **Un terrain** (sections repliables) |
| Webcams du terrain | **Un terrain** et **Météo > Webcams** ↑ |
| Carburant, infos pratiques, taxes, carte VAC | **Un terrain** |
| ★ Favori | **Un terrain** ; liste dans Aujourd'hui et Mes terrains |
| Partir d'ici / Y aller | **Un terrain** (mêmes boutons) |
| Comparer 2 ou 3 terrains | **Météo > Comparer des terrains** |
| Mes minimums personnels (plafond, visibilité, vent, travers) | **Moi > Mon profil pilote > Mes minimums** ↑ ; lien « Régler mes minimums » conservé dans la fiche |
| Tableau « Météo des terrains » (cartes par terrain, vent sur 24 h, webcam) | **Météo > Mes terrains** |
| Analyse des pistes (code OACI, rose, sources) | **Météo > Pistes** ; lien « Pistes de ce terrain » à prévoir dans la fiche |

### 6.5. Préparer un vol et son résultat

| Fonction actuelle | Nouvelle place |
|---|---|
| Étape 1 Trajet : départ, arrivée, points tournants, 📍 sur la carte, heure, dégagement | **Préparer > Nouveau vol > 1 Trajet** (Essentiel) |
| Boutons Aujourd'hui / Demain / Samedi ; aller-retour | **1 Trajet** (Essentiel) |
| Point de sortie / d'entrée, couloir (NM), éviter, altitudes par branche | **1 Trajet > Réglages avancés** ↓ |
| Escales, vol local, charges et avitaillement aux escales | **1 Trajet > Escales et vol local** ↓ |
| Étape 2 Avion et chargement : avion, régime, immatriculation, masse à vide, masses, carburant, réservoir supplémentaire, réserves, altitude | **2 Avion et chargement** ; ligne « chargement par défaut » + « Changer » en tête |
| Bras de levier et enveloppe de centrage (fiche de pesée) | **Moi > Mes avions** ; lien depuis l'étape 2 |
| Étape 3 Pilote : nom, profil, licence, médical, nuit, expérience récente (carnet récent), partage du coût | **3 Pilote** ; sauvegarde dans **Moi > Mon profil pilote** |
| Calculer la route | **Préparer** (bouton principal du formulaire) |
| Briefing PDF + log Excel (dossier complet) | **Résultat > Emporter** ; version **courte / complète** (#55) |
| Log Excel seul | **Emporter** |
| Navs enregistrées (enregistrer / ouvrir / supprimer) | **Préparer > Mes navs enregistrées** |
| Nav d'entraînement | **Préparer > S'entraîner** ↓ |
| Où voler ? (jour, heure, temps aller, cartes par terrain) | **Préparer > Où voler ?** + tuile d'Aujourd'hui |
| Comparer avec un autre départ | **Préparer > Comparer des départs** ; aussi « Varier » dans le résultat |
| Verdict et anneau « chance VFR » | **Résultat, en tête** |
| Synthèse du briefing (5 rubriques) et « À vérifier » | **Résultat, sous le verdict** ↑ (#56) |
| Âge des données (METAR, TAF, NOTAM, SUP AIP, météo de route) | **Résultat** (bandeau) et **État des données** |
| Log de nav (branches), carburant, masse et centrage, dernier décollage de jour | **Onglet Résumé** |
| Onglet Météo : TAF départ et arrivée, bande météo de la route, webcams de la route, GRAMET, TEMSI/WINTEM | **Onglet Météo** |
| Onglet Sécurité : alertes, minima VFR, parachutage, nuit, réserve, panne radio, « Et si… » | **Onglet Sécurité** (3e position) ↑ |
| Onglet Route : coupe verticale, espaces traversés, demi-tour, altitude conseillée, repères, GPX / .fpl | **Onglet Route** (le « Profil » de la barre mène ici) |
| Onglet Terrains : distances décollage / atterrissage, dégagement, arrivée, escale, déroutements | **Onglet Terrains** |
| Onglet Radio : fréquences dans l'ordre, fiche radio, plan de vol FPL, phraséologie | **Onglet Radio** |
| Envoyer vers mon appli (SDVFR, SkyDemon, ForeFlight, Garmin, Mach7…) | **Emporter** (bouton visible) |
| Partager (lien) | **Emporter** (bouton visible) |
| Mode en vol (GPS, Dérouter, Cockpit) | **Suivre** |
| Mettre à jour ; Surveiller jusqu'au départ | **Suivre** |
| Rappels J-1 / J ; Fiche de genou A5 ; Fiche briefing passagers ; Garder la carte OACI du trajet | **Emporter** |
| Préparer le retour ; Comparer 3 routes ; Chercher les champs de secours ; Vol effectué → carnet | **Varier** |
| Curseur « Départ simulé » (Voir le vol, Utiliser) | **Carte** (barre contextuelle quand un vol est préparé) + onglet Météo |
| Route magenta sur la carte (cap, distance, temps par branche) | **Carte** |
| Historique : 25 dernières préparations (PDF, Excel, Refaire) | **Moi > Mes préparations** |

### 6.6. Carnet de vol

| Fonction actuelle | Nouvelle place |
|---|---|
| Mon carnet en ligne (lien e-mail, double authentification, ajout, export CSV, suppression) | **Moi > Mon carnet** |
| Carnet de vol récent de l'étape 3 (appareil seulement) | **3 Pilote** ; rappelé dans **Moi > Mon profil pilote** avec la différence avec le carnet en ligne |

Contrôle : aucune des fonctions des 25 chapitres du guide ne manque de place dans le tableau. Les fonctions de **données et de calcul** (collecte, calculs, API) ne sont pas des menus et restent inchangées.

---

## 7. Lien avec les issues et PR

| Issue | Place dans la refonte |
|---|---|
| **#52** (libellés de la barre, regroupement des boutons sur téléphone) | **Intégrée à la refonte** : les 5 destinations remplacent la barre à 7 sections ; les noms sont fixés dans la partie 6. Ne plus traiter séparément. |
| **#55** (PDF de 46 pages pour 1 h de vol) | Briefing **court / complet** dans « Emporter ». Contenu du court à valider par l'utilisateur. |
| **#56** (synthèse sous le verdict) | Ordre du résultat (partie 3.3). À finir sur `main` seulement si presque prêt. |
| #51 / PR #70 (« Où voler ? ») | `Préparer > Où voler ?`, les cartes par terrain restent ; chaque carte porte une **pastille de catégorie avec le mot** (VFR / MVFR / IFR / LIFR), pas seulement des points colorés. À faire dans le nouveau graphisme. |
| #54 (Quoi de neuf, visite) | Nouveautés et visite sous « Aide et données » ; la visite passe à 5 étapes. |
| #78 (date de webcam sans année) | Corrigé avant la rubrique Webcams, qui s'en sert. |
| #48 à #50, #53, #57 (formulaire, défauts, recherche, TAF, verdict) | Déjà sur `main`, conservés tels quels. |

---

## 7 bis. Contraintes visuelles retenues (Graphisme, 21/12)

1. Barre du bas : 5 entrées de 78 px à 390 px, icône + libellé de 11 px au moins, zone tactile de 44 px, marge de sécurité iPhone. « Préparer » est mis en avant par sa **forme** (plein, légèrement surélevé), pas par l'orange : l'orange est réservé à ce qui demande de l'attention.
2. En-tête : loupe + heure UTC dans la pastille (partie 3.2).
3. Pastille d'état : symbole + mot, jamais la couleur seule.
4. Onglets du résultat : défilement avec fondu, onglet actif ramené dans la vue.
5. Barre d'action : remplace la barre du bas sur l'écran Résultat (iPhone).
6. Feuille du bas à 3 hauteurs ; pastille de catégorie avec le mot sur chaque carte de « Où voler ? ».

---

## 8. Ce que ce document ne décide pas

- Le **graphisme** (icônes, couleurs, formes des feuilles) : Graphisme, maquettes détaillées (J3).
- Le **code** : l'intégration passe par `redesign/shell.js` (Technique), les identifiants actuels (`btn-prep`, `btn-hist`, `pf-*`) restent pour ne rien casser et garder l'ancien graphisme intact.
- **À trancher par l'utilisateur** : (1) « Webcams » en rubrique de Météo ou en 6e destination ? (recommandé : sous Météo, pour tenir 5) ; (2) nom de l'onglet 4 : « Moi » ou « Mes vols » ; (3) contenu du briefing court ; (4) garder « Pistes » comme sous-rubrique seule (recommandé) ou en garder le raccourci dans l'en-tête.
- **Mesure du succès** (à vérifier à J4 sur Mac puis iPhone) : parcours 5.1 en 6 clics ou moins ; aucune fonction du tableau introuvable en 3 clics ; aucune fenêtre ne se superpose à une autre sur iPhone.

---

## 9. Non vérifié

- Les clics « Aujourd'hui » sont comptés d'après les captures de l'audit du 20/12 et le parcours du 21/12 (Chromium, météo simulée) ; pas mesurés dans Safari ni sur un vrai téléphone.
- L'audit du 20/12 ne contient que 4 captures, sans texte : les constats 3 à 6 sont lus sur ces images.
- Le contenu du briefing court (#55) n'est pas défini.
