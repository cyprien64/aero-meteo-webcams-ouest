# Plan du futur guide d'utilisation d'Aéro Météo

Équipe Guide, issue #80 (refonte), branche `redesign`.
État : **à jour au 22/12/2026** avec les décisions du Pilotage et l'arborescence **validée** (J2). En relecture par l'Audit. **Aucune capture, aucun changement de `guide.html` autre qu'une correction d'erreur** avant J4 (essai de la version intégrée) ; pause jusqu'à J4.

**Base suivie.** L'arborescence en 5 rubriques de l'UX (`docs/refonte/arborescence.md`, PR #82 fusionnée dans `redesign`, merge `75ef7ed`), **validée par l'utilisateur le 22/12 (J2)** d'après le Pilotage : 5 rubriques (Carte, Météo, Préparer, **Moi**, Aide et données), **Webcams sous Météo**, **Pistes en sous-rubrique de Météo**. Le fichier lui-même porte encore la mention « brouillon » : son contenu n'a pas changé depuis `3d5e1cb`.
**Inventaire incomplet.** L'issue #88 signale qu'il manque une vingtaine de fonctions dans le tableau « fonction actuelle → nouvelle place » (partie 6 de l'arborescence). Le tableau de couverture de ce plan (partie 6) suit l'inventaire **tel qu'il est** ; je compléterai quand la PR de l'UX sera fusionnée (partie 6, fin). Tout ce qui n'existe pas encore dans le site est marqué **« à venir »**.
**Guide actuel.** `guide.html` en v105 : 25 chapitres, 40 captures WebP (1,49 Mo), pour l'**ancien** graphisme (celui qui reste par défaut).

---

## 1. Ce que doit être ce guide

L'utilisateur veut **une vraie documentation d'utilisation**, pas une présentation. Cela donne cinq exigences, qui servent de critères de relecture :

1. **Toutes les fonctions**, chacune **pas à pas**. Rien n'est supprimé du site, rien n'est oublié du guide (partie 6 : tableau de couverture).
2. **De vraies captures** (jamais de maquette) et des **illustrations** (schémas) là où une image explique mieux qu'une phrase.
3. **Deux niveaux de lecture** dans la même page : le débutant lit l'**essentiel**, le pilote expérimenté ouvre **« Pour aller plus loin »**. Pas de mode séparé (comme le site, partie 5.4 de l'arborescence).
4. **Agréable à parcourir** : un chapitre = une idée, 2 minutes ; sommaire clair ; recherche ; retour au sommet ; pas de mur de texte ; lisible sur iPhone comme sur Mac.
5. **Exact et honnête** : rien d'inventé, « à vérifier » quand on ne sait pas, le site reste un **outil d'aide** (règle déjà dans le guide actuel et dans `CLAUDE.md`).

**Qui le lit.** Le pilote privé qui prépare un vol le samedi matin (parcours type de l'UX : Pau → Biarritz, aller-retour 1 h), débutant dans l'outil, ou chevronné qui cherche le détail d'un calcul.

---

## 2. Où nous en sommes

| | Aujourd'hui (v105, ancien graphisme) | Dans la refonte (`redesign`) |
|---|---|---|
| Navigation | barre du haut à 14 boutons (7 sections) | **5 destinations** : Carte · Météo · **Préparer** · Moi · Aide (iPhone : barre du bas ; Mac, iPad : rail à gauche) |
| Guide | `guide.html`, 25 chapitres, écrit pour la barre actuelle | à écrire, d'après l'arborescence |
| Aide « ? », visite, nouveautés | existent (visite de 4 étapes, nouveautés repliées) | réunies sous **Aide et données** ; visite à 5 étapes |
| Nouveautés à venir | — | **Webcams** (rubrique de Météo), **Moi**, pastille d'état des données, briefing PDF **court / complet** (#55), feuille du bas à 3 hauteurs |
| Ancien graphisme | par défaut | `?skin=legacy` le ramène ; `?skin=redesign` charge le nouveau |

**Conséquence (décision V5).** Tant que l'ancien graphisme est le défaut (c'est encore le cas à J5), **`guide.html` actuel reste vrai et reste en ligne** : il ne reçoit que des corrections d'erreurs. Le nouveau guide se prépare à côté, s'ouvre **depuis le nouveau graphisme**, et ne remplace l'ancien qu'à **J6**.

---

## 3. Décisions et choix encore ouverts

**Décisions du Pilotage, 22/12/2026** (réversibles, tranchées sans déranger l'utilisateur) :

| Variante | Décision |
|---|---|
| **V1** Forme | **Une page par rubrique** (Carte, Météo, Préparer, Moi, Aide et données), plus un **sommaire commun** avec une **recherche ou un index** |
| **V6** Format | **Un PDF aussi, mais à la toute fin**, produit à partir des pages HTML **une fois le guide figé** (annoncé à l'utilisateur) |
| Nom de la rubrique 4 | **« Moi »** |
| **V10** Captures | **Météo simulée réaliste, oui.** La mention **« météo simulée » doit être visible sur l'image elle-même**, pas seulement dans la légende. **Technique prépare les réponses simulées avant J4** |
| **V5** Bascule | **Le nouveau guide accompagne le nouveau graphisme.** À J5 l'ancien graphisme reste le défaut : `guide.html` **continue de le décrire** et le nouveau guide s'ouvre **depuis le nouveau graphisme**. Il **remplace l'ancien à J6 seulement**. D'ici là, `guide.html` ne reçoit **que des corrections d'erreurs** |
| Arborescence | **validée** (J2) : voir ci-dessus |

**Non tranchés** (la recommandation reste celle de l'équipe Guide, à confirmer) : **V2** organisation, **V3** niveaux de lecture, **V4** aide contextuelle, **V7** détail de la recherche, **V8** clair / sombre, **V9** où ranger les outils de capture. Les variantes décidées gardent leur texte d'origine ci-dessous, avec la mention **→ décidé** : les raisons restent utiles pour la relecture.

### V1. Une page ou plusieurs ? → décidé : une page par rubrique + sommaire commun

| Option | Pour | Contre |
|---|---|---|
| **A. Une seule page** (comme aujourd'hui) | un seul fichier, recherche du navigateur (Cmd-F) trouve tout, simple à tenir à jour | page très longue ; ~80 captures : trop lourd sur iPhone |
| **B. Une page par destination** (6 à 8 pages : Démarrer, Carte, Météo, Préparer, Moi, Aide, Données météo, Glossaire) | chaque page légère (une destination = un menu), correspond à ce que l'utilisateur voit, captures chargées seulement si on ouvre la page | liens entre pages à tenir ; recherche à fournir |
| **C. Hybride** : B + une page « Tout le guide » imprimable générée | les deux usages | plus de production |

**Recommandation : B, avec un petit moteur de recherche dans la page** (V7). Raison : le poids. **Décidé** : une page par rubrique (5 pages : Carte, Météo, Préparer, Moi, Aide et données) et un sommaire commun, avec recherche ou index. Les pages « Démarrer », « Données météo » et le glossaire (partie 4.0 et 4.6) se rangent **dans le sommaire commun** comme pages d'accompagnement : **à confirmer** avec le Pilotage si l'on veut seulement 5 pages. Le guide actuel plafonne à 1,5 Mo ; le nouveau aura au moins le double de captures.

### V2. Comment organiser ? Par destination ou par parcours ?

| Option | Idée |
|---|---|
| **A. Par destination** (Carte, Météo, Préparer, Moi, Aide) | reflète exactement les 5 entrées du menu ; on trouve une fonction là où elle est dans l'écran |
| **B. Par parcours** (« Préparer mon vol du samedi », « Vérifier la météo d'un terrain », « Consulter les webcams », « Reprendre une préparation ») | répond à « comment je fais X ? » ; peut répéter des écrans |
| **C. A pour le corps, B en tête** | **Démarrer** (parcours types, 3 minutes) puis référence par destination |

**Recommandation : C.** Le débutant suit un parcours de bout en bout ; l'expérimenté va droit à la destination. Les parcours renvoient aux chapitres (jamais de texte copié deux fois).

### V3. Débutant et expérimenté : calques ou deux pistes ?

| Option | Idée |
|---|---|
| **A. Calques** : chaque chapitre a un **Essentiel** visible et un bloc **Pour aller plus loin** replié | une seule version à tenir à jour |
| **B. Deux pistes** : « Premiers pas » (court, sans jargon) et « Référence » (complète) | lecture plus fluide pour chacun, mais deux textes à synchroniser |

**Recommandation : A**, plus un **seul** chapitre « Démarrer » très court qui tient lieu de premiers pas.

### V4. Lien avec l'aide « ? », la visite et « Quoi de neuf »

| Option | Idée |
|---|---|
| **A. Séparés** (statu quo) | l'aide reste une aide courte ; le guide est la référence |
| **B. Aide contextuelle** : le « ? » de chaque rubrique ouvre le **chapitre correspondant** du guide (ancre) | un seul texte de référence ; l'aide ne vieillit plus |
| **C. Fusion** : l'aide devient le guide | trop lourd pour un panneau de téléphone |

**Recommandation : B.** Demande à Technique : pour chaque rubrique, une ancre stable du guide (liste en partie 5). La visite (5 étapes) et « Quoi de neuf » restent dans le site ; leur dernière ligne renvoie au guide.

### V5. Quand le nouveau guide remplace-t-il l'ancien ? → décidé : à J6, il accompagne le nouveau graphisme

| Option | Idée |
|---|---|
| **A. Un guide par graphisme** : `guide.html` (ancien) et le nouveau guide, selon `data-skin` | chacun reste vrai pendant la transition ; deux guides à tenir à jour |
| **B. Bascule unique** : le nouveau guide remplace l'ancien le jour où `redesign` devient le défaut | un seul guide ; mais pas de guide pour la refonte avant la bascule |
| **C. Nouveau guide d'abord en privé** (`guide-next.html`), bascule à la mise en ligne | on peut relire dans les vraies conditions sans rien casser |

**Recommandation : C, puis B. Décidé** comme indiqué ci-dessus (J5 : `guide.html` décrit toujours l'ancien graphisme ; le nouveau guide s'ouvre depuis le nouveau graphisme ; J6 : il remplace l'ancien). Le guide actuel reste maintenu **seulement pour les erreurs** (les lignes `Guide :` de `main` continuent d'arriver ; on les reporte dans le plan, pas dans deux guides). Décision à confirmer avec Pilotage : elle fixe qui modifie `guide.html` (Guide seul, comme aujourd'hui).

### V6. Format de sortie → décidé : HTML, puis un PDF à la toute fin

| Option | Idée |
|---|---|
| **A. HTML seul** | simple, léger, fonctionne hors ligne s'il est dans la copie de l'application |
| **B. HTML + PDF** généré (« à imprimer pour le cockpit ») | utile pour un pilote ; **le PDF du guide de la PR #24 n'existe plus sur `main`** : à refaire de zéro, avec un coût de maintenance |

**Recommandation initiale : A d'abord. Décidé : A, puis B à la toute fin**, généré à partir des pages HTML figées (même gabarit, une page de garde, le sommaire, les captures en 520 px). Conséquence : les pages doivent rester **imprimables** (pas de contenu seulement au survol ; « Pour aller plus loin » dépliable pour l'impression).

### V7. Recherche dans le guide
**Recommandation :** un champ de recherche simple (filtre sur les titres de chapitres et le texte, sans bibliothèque externe, quelques dizaines de lignes de JavaScript), accompagné d'un index des termes (METAR, TAF, QFU, AIRAC…). À faire valider par Technique (poids et `sw.js`).

### V8. Clair, sombre, ou les deux ?
Le site a un thème clair et un thème sombre. **Recommandation :** le guide **suit le thème du site** ; les captures sont faites en **sombre** (comme aujourd'hui) **sauf** pour les chapitres où la couleur compte (légendes VFR / MVFR / IFR, toggles bleus de #61) : celles-là sont doublées en clair. À confirmer avec Graphisme.

### V9. Où vivent les outils de capture ?
Aujourd'hui les scripts de capture (serveur local, Open-Meteo coupé, captures numérotées, vérification des images) sont **dans mon dossier de travail**, pas dans le dépôt. **Recommandation :** les ranger dans le dépôt sous `tests/guide/` (ou `scripts/guide/`), pour que n'importe quelle équipe puisse refaire les captures. À valider par Technique (poids de la CI, règles du dossier `tests/`).

### V10. Météo des captures : « secours » ou météo simulée réaliste ? → décidé : météo simulée, mention sur l'image
Les captures actuelles sont prises avec **Open-Meteo coupé** (réponse 429, règle du projet). Le site utilise alors sa **prévision de secours** : verdict rouge, pas de « % VFR », « Modèles par branche » et GRAMET absents. Les légendes le disent, mais **le guide ne montre pas les meilleures fonctions**.

| Option | Idée |
|---|---|
| **A. Garder le secours** | simple ; honnête ; mais plusieurs fonctions ne sont **jamais montrées** |
| **B. Un jeu de réponses Open-Meteo simulées, fixe, réaliste** (un beau samedi, un jour mitigé) servi par le serveur de test | toutes les fonctions visibles ; aucune requête réelle ; légende « météo simulée » |

**Recommandation : B. Décidé** (avec la mention « météo simulée » visible **sur** l'image : voir partie 7). Technique prépare les réponses avant J4. À demander à **Technique** (c'est un fichier de test, pas du code du site). Sans B, les chapitres « % VFR », GRAMET et « Modèles par branche » n'auront pas de capture (ils seront décrits d'après le code, avec une illustration en schéma).

---

## 4. Plan détaillé du guide

Conventions : **Existe** = la fonction est dans le site v105 (ancien graphisme), à ré-expliquer dans le nouveau ; **à venir** = pas encore dans le site, ne rien décrire comme acquis. « Équivaut à » = chapitre(s) du guide actuel dont le texte sert de base.

### 4.0. Démarrer (page « Démarrer »)

| Chapitre | Contenu | Statut | Équivaut à |
|---|---|---|---|
| **D1. À quoi sert Aéro Météo** | ce que fait le site (webcams, METAR / TAF, NOTAM, préparation de vol), ce qu'il **ne** fait **pas** (partie 14 du chapitre données), compatibilité (Safari, iPhone, iPad, Mac) | existe | 1 |
| **D2. Les 5 destinations** | la barre du bas / le rail : Carte, Météo, Préparer, Moi, Aide ; la recherche, l'heure UTC, la pastille d'état | **à venir** (menus de la refonte) | 2 |
| **D3. Ton premier vol en 6 clics** | le parcours « samedi matin, Pau » de l'UX (5.1), avec captures à chaque étape | existe (parcours), nouvelles places | 10, 11 |
| **D4. Les trois façons de lire le guide** | débutant (Essentiel), confirmé (Pour aller plus loin), pressé (recherche) | — | — |

### 4.1. Carte

| Chapitre | Contenu | Statut | Équivaut à |
|---|---|---|---|
| **C1.1 Aujourd'hui** | la feuille d'accueil : bonjour, soleil, nuit aéronautique, 3 tuiles (Préparer / Où voler ? / Météo des terrains), favoris, dernier briefing hors ligne | existe | 2 |
| **C1.2 Couches** | les vues Météo / Navigation / Tout ; Météo et webcams ; NOTAM et SUP AIP ; Espaces aériens ; Jour / nuit ; Fonds de carte ; légendes | existe | 3, 4 |
| **C1.3 Outils de carte** | Mesurer (trajet avec le vent), Coupe des espaces, Effacer le tracé | existe | 9 |
| **C1.4 Gestes** | clic droit ou appui long : espaces au-dessus du point ; zoom, déplacement ; clavier sur Mac | existe | 8 |

### 4.2. Météo

| Chapitre | Contenu | Statut | Équivaut à |
|---|---|---|---|
| **M2.1 Mes terrains** | tableau des favoris : METAR, TAF, tendance, frise du TAF et sa légende, vent sur 24 h, webcam | existe (« Météo des terrains ») | 7 |
| **M2.2 Un terrain** | la fiche : conditions, TAF, METAR, fréquences, NOTAM, SUP AIP, escale, carburant, taxes, carte VAC, ★ favori, « Partir d'ici / Y aller » | existe | 6, 5 (recherche) |
| **M2.3 Pistes** | analyse du vent : rose, face / arrière / travers, VAC croisée avec OurAirports, ta limite | existe | 6 |
| **M2.4 Webcams** | galerie des favoris puis par région ; date **avec l'année** ; « image figée » | **à venir** (et dépend de #78) | — |
| **M2.5 Radar et alertes** | radar, éclairs, vigilance, feux, satellite | existe (couches) | 3 |
| **M2.6 Comparer des terrains** | comparer 2 ou 3 terrains | existe | 6 |

### 4.3. Préparer

| Chapitre | Contenu | Statut | Équivaut à |
|---|---|---|---|
| **P3.1 Nouveau vol : trajet** | départ, arrivée, jour (Aujourd'hui / Demain / Samedi), heure, aller-retour, avancé (sortie, entrée, couloir, éviter, altitudes) | existe, **avancé replié à venir** | 10 |
| **P3.2 Nouveau vol : avion et chargement** | avion, régime, masses, carburant, ligne « chargement par défaut » + Changer | existe | 10 |
| **P3.3 Nouveau vol : pilote** | nom, licence, médical, nuit, expérience récente | existe | 10 |
| **P3.4 Où voler ?** | jour, heure, temps aller, cartes par terrain, pastille avec le mot (VFR / MVFR…) | existe ; pastille **à venir** | 18 |
| **P3.5 Mes navs enregistrées** | enregistrer, ouvrir, supprimer | existe | 17, 18 |
| **P3.6 Comparer des départs** | comparer avec un autre départ | existe | 18 |
| **P3.7 S'entraîner** | nav d'entraînement tirée au hasard | existe | 18 |
| **P3.8 Le résultat : verdict et synthèse** | anneau « chance VFR », raison, synthèse du briefing, âge des données, « secours » | existe ; ordre **à venir** (#56) | 11 |
| **P3.9 Les six onglets** | Résumé · Météo · **Sécurité** (3e) · Route · Terrains · Radio | existe ; ordre **à venir** | 12 |
| **P3.10 Emporter** | briefing PDF (**court / complet** : à venir), log Excel, fiche de genou, fiche passagers, rappels, carte OACI hors ligne, envoyer vers mon appli, partager | existe ; court/complet **à venir** | 13, 16, 17 |
| **P3.11 Suivre** | mode en vol (GPS, Dérouter, Cockpit), surveiller, mettre à jour, départ simulé, route sur la carte | existe | 14, 15 |
| **P3.12 Varier** | préparer le retour, comparer 3 routes, champs de secours, vol effectué → carnet | existe | 17 |

### 4.4. Moi (destination à venir)

| Chapitre | Contenu | Statut | Équivaut à |
|---|---|---|---|
| **N4.1 Mes préparations** | historique : refaire, rouvrir PDF et Excel | existe (« Historique ») | 19 |
| **N4.2 Mon carnet** | carnet en ligne, e-mail, double authentification, export, suppression ; différence avec le carnet récent de l'étape 3 | existe | 21 |
| **N4.3 Mon profil pilote et mes minimums** | nom, licence, médical, expérience, **minimums** (aujourd'hui dans la fiche d'un terrain) | existe ; regroupement **à venir** | 6, 10 |
| **N4.4 Mes avions** | masse à vide, bras de levier, enveloppe de centrage | existe ; regroupement **à venir** | 10 |
| **N4.5 Mes données** | sauvegarder, restaurer, installer l'appli, hors ligne | existe | 25 |
| **N4.6 Réglages** | thème clair / sombre / auto | existe | 2 |

### 4.5. Aide et données

| Chapitre | Contenu | Statut | Équivaut à |
|---|---|---|---|
| **A5.1 Comment ça marche et visite guidée** | l'aide en 7 points ; visite (5 étapes) | existe ; 5 étapes **à venir** | 22 |
| **A5.2 Guide et nouveautés** | lien vers ce guide ; « Quoi de neuf » (3 puis « Tout voir ») | existe | 22 |
| **A5.3 État des données** | cycle AIRAC, fraîcheur de chaque donnée, journal technique, compteur de requêtes Open-Meteo, **pastille d'état** | existe ; pastille **à venir** | 20 |
| **A5.4 Liens utiles et Info-Pilote** | 14 liens externes, assistant IA | existe | 24 |
| **A5.5 Signaler un problème** | journal, formulaire | existe | 23 |
| **A5.6 À propos** | avertissement réglementaire, sources, télécharger le site | existe | 22, 25 |

### 4.6. Pages transversales

| Page | Contenu | Statut |
|---|---|---|
| **T1. Données météo : sources, fréquence de mise à jour et limites** | METAR / TAF, modèles, GRAMET, webcams, NOTAM, SUP AIP, VAC / AIRAC, relais, copies et secours, limites | **rédigé** : `docs/refonte/guide-donnees-meteo.md` (livré avec ce plan) |
| **T2. Lire un METAR, un TAF, un NOTAM** | décodage pas à pas sur un exemple ; catégories VFR / MVFR / IFR | à rédiger (base : guide de Météo-France, déjà cité) |
| **T3. Glossaire et index** | QFU, QNH, AIRAC, SUP AIP, VAC, SIV, RTBA, TEMSI, WINTEM, GRAMET… | à rédiger |
| **T4. Hors ligne et installation** | ce qui marche sans réseau, comment l'âge se lit | à rédiger (base : chapitre 25) |
| **T5. Mes données et ma vie privée** | ce qui reste sur l'appareil, ce qui part (carnet en ligne, Open-Meteo), ce que le site ne garde pas | à rédiger **avec Technique** (ne rien inventer) |
| **T6. Limites et responsabilité** | l'outil d'aide, les seuils choisis par le site, le rôle du commandant de bord | à rédiger (base : partie 14 de T1) |
| **T7. Dépannage** | « Je ne vois pas mes données », « le verdict est rouge à cause du secours », « la webcam est figée », « la carte OACI manque » | à rédiger |
| **T8. Parcours types** | samedi matin Pau ; vérifier un terrain ; consulter les webcams ; reprendre une préparation ; voler hors ligne | à rédiger (base : UX 5.1 à 5.3) |

**Volume.** ~40 chapitres, de 1 à 2 écrans chacun, au lieu de 25 chapitres denses. Plus de pages, mais chacune se lit en 2 minutes : c'est le critère « agréable à parcourir ».

---

## 5. Gabarit d'un chapitre

Chaque chapitre suit **le même gabarit**, pour que le lecteur sache où chercher :

1. **Titre** + **En 20 secondes** : 2 ou 3 lignes (à quoi ça sert, quand l'utiliser). *Lecture du débutant.*
2. **Où le trouver** : le chemin dans le menu (« Préparer › Nouveau vol › 1 Trajet »), avec la **capture de l'écran** et ses **repères numérotés**.
3. **Pas à pas** : étapes numérotées, une action par étape, avec le texte exact des boutons.
4. **Ce que tu vois** : comment lire le résultat (couleurs, mots, âges) ; renvoi à T1 pour les sources.
5. **Pour aller plus loin** *(replié)* : réglages avancés, détail du calcul, cas particuliers. *Lecture du confirmé.*
6. **Pièges et limites** : ce que la fonction ne fait pas ; messages d'erreur et leur sens ; « à vérifier ».
7. **Voir aussi** : 2 ou 3 renvois.

**Ancre stable** par chapitre (`#m2-1-mes-terrains`) pour l'aide contextuelle (V4). **Fiche de contrôle** pour l'Audit : le texte des boutons correspond à l'écran ; chaque nombre est dans le code ; chaque « à vérifier » est listé.

**Règles d'écriture.** Français simple, tutoiement, phrases courtes. Un terme technique est défini à sa première apparition **et** dans le glossaire. Les noms des boutons sont ceux de l'écran (guillemets français). Pas d'invention : sans source, « à vérifier ». Chaque capture porte une légende honnête (météo simulée, secours). Accessibilité : texte alternatif sur chaque image, aucun texte sous 12 px, pas de défilement horizontal à 390 px.

---

## 6. Tableau de couverture : tout ce que l'arborescence prévoit a une place dans le guide

Chaque ligne de l'inventaire de l'UX (parties 6.1 à 6.6) a **un seul chapitre d'accueil** ; les chapitres transversaux (T) peuvent l'**expliquer** sans en être le lieu. Les identifiants viennent de la partie 4.

| Fonction (arborescence) | Chapitre |
|---|---|
| **6.1 Barre du haut** | |
| Préparer un vol (bouton rond) | P3.1 à P3.3 ; **D2** pour la barre |
| Couches (ouvre le panneau) | C1.2 |
| Terrains (météo des terrains) | M2.1 |
| Pistes | M2.3 |
| Profil (vertical) | P3.9 (onglet Route) |
| Mesurer | C1.3 |
| Historique | N4.1 |
| Données (état) | A5.3 |
| Mon carnet | N4.2 |
| Effacer | C1.3 |
| Vues Météo / Navigation / Tout | C1.2 |
| Thème | N4.6 |
| Horloge UTC | D2 |
| **6.2 Accueil et couches** | |
| Bonjour, lever / coucher, nuit aéronautique | C1.1 |
| 3 tuiles ; favoris ; dernier briefing hors ligne | C1.1 |
| Recherche (terrain, ville, OACI, webcam) | D2 (principe) ; M2.2 (résultat) |
| Couches Météo et webcams (METAR/TAF, aérodromes sans METAR, webcams, Météociel, balises, radar, vigilance, éclairs) | C1.2 ; sources et rythmes : **T1** |
| Contrôle de lecture du radar | M2.5 |
| NOTAM en route, SUP AIP, listes | C1.2 ; données : **T1** |
| Espaces CTR / TMA / SIV / P / R / D / RTBA, points VFR, filtre « mon altitude » | C1.2 |
| Coupe des espaces ; clic droit / appui long | C1.3 ; C1.4 |
| Jour / nuit aéronautique | C1.2 |
| Fond de carte, contour, assombrir | C1.2 |
| Outils météo et trafic (14 liens) | A5.4 ; liens météo aussi en M2.5 |
| Légende VFR / MVFR / IFR / LIFR | **T2** (définition) ; rappelée en C1.2 et M2.1 |
| Statut de chargement → pastille d'état | A5.3 |
| Signaler un problème | A5.5 |
| Télécharger le site (zip) | A5.6 |
| Mention « outil d'aide » et insigne du concepteur | A5.6 ; **T6** |
| **6.3 Aide, visite, données personnelles** | |
| « ? » (aide en 7 points) | A5.1 |
| Visite guidée | A5.1 |
| Guide illustré | A5.2 |
| Nouveautés | A5.2 |
| Sauvegarder / restaurer mes données | N4.5 |
| Installer l'application (PWA) | N4.5 ; **T4** |
| Compteur de requêtes Open-Meteo | A5.3 |
| État des données | A5.3 |
| Assistant IA Info-Pilote | A5.4 |
| **6.4 Fiche d'un terrain** | |
| Tuiles vent / visibilité / plafond / QNH / température / altitude-densité ; âge du METAR | M2.2 |
| Tendance, vent dans l'axe, TAF heure par heure | M2.2 |
| Fréquences, boutons-raccourcis | M2.2 |
| NOTAM, TAF, METAR, escale, SUP AIP, espaces (sections) | M2.2 |
| Webcams du terrain | M2.4 (galerie) ; vignette en M2.2 |
| Carburant, infos pratiques, taxes, carte VAC | M2.2 |
| ★ Favori | M2.2 |
| Partir d'ici / Y aller | M2.2 |
| Comparer 2 ou 3 terrains | M2.6 |
| Mes minimums personnels | N4.3 ; lien depuis M2.2 |
| Tableau « Météo des terrains » | M2.1 |
| Analyse des pistes | M2.3 |
| **6.5 Préparer un vol et son résultat** | |
| Étape 1 Trajet (+ jour, aller-retour) | P3.1 |
| Avancé (sortie, entrée, couloir, éviter, altitudes) ; Escales et vol local | P3.1 (« Pour aller plus loin ») |
| Étape 2 Avion et chargement | P3.2 |
| Bras de levier, enveloppe de centrage | N4.4 ; lien depuis P3.2 |
| Étape 3 Pilote | P3.3 ; sauvegarde en N4.3 |
| Calculer la route | P3.1 à P3.3 |
| Briefing PDF + log Excel (complet, court) ; log seul | P3.10 |
| Navs enregistrées | P3.5 |
| Nav d'entraînement | P3.7 |
| Où voler ? | P3.4 |
| Comparer avec un autre départ | P3.6 |
| Verdict, anneau « chance VFR » | P3.8 ; calcul : **T1** (6.4) |
| Synthèse du briefing ; « À vérifier » | P3.8 |
| Âge des données | P3.8 ; **T1** (partie 3) |
| Log de nav, carburant, masse et centrage, dernier décollage de jour | P3.9 (Résumé) |
| Onglet Météo (TAF, bande météo, webcams de la route, GRAMET, TEMSI/WINTEM) | P3.9 (Météo) ; GRAMET : **T1** (6.5) |
| Onglet Sécurité | P3.9 (Sécurité) |
| Onglet Route (coupe verticale, espaces traversés, demi-tour, altitude conseillée, repères, GPX / .fpl) | P3.9 (Route) |
| Onglet Terrains | P3.9 (Terrains) |
| Onglet Radio (fréquences, fiche radio, plan de vol FPL, phraséologie) | P3.9 (Radio) |
| Envoyer vers mon appli ; Partager | P3.10 |
| Mode en vol (GPS, Dérouter, Cockpit) | P3.11 |
| Mettre à jour ; Surveiller | P3.11 |
| Rappels ; fiche de genou ; fiche passagers ; carte OACI du trajet | P3.10 |
| Préparer le retour ; Comparer 3 routes ; champs de secours ; Vol effectué → carnet | P3.12 |
| Curseur « Départ simulé » ; route magenta sur la carte | P3.11 |
| Historique | N4.1 |
| **6.6 Carnet de vol** | |
| Mon carnet en ligne | N4.2 |
| Carnet récent de l'étape 3 | P3.3 ; différence rappelée en N4.2 |

**Lignes sans chapitre : aucune, dans l'inventaire tel qu'il est** (version `3d5e1cb`, identique sur `redesign`). **Mais l'inventaire est incomplet** : l'issue #88 relève environ 20 fonctions absentes du tableau. **À faire** quand la PR de l'UX sera fusionnée : ajouter ici une ligne par fonction et lui donner un chapitre d'accueil (ou créer le chapitre manquant). Le Pilotage m'enverra le signal ; je ne devine pas la liste d'après le titre de l'issue.

**Fonctions du guide actuel absentes de l'arborescence** (à faire confirmer par l'UX) : *aucune trouvée* ; les 25 chapitres de `guide.html` sont tous couverts par la colonne « Équivaut à » de la partie 4.

---

## 7. Captures et illustrations à prévoir (liste pour J4)

Aucune capture avant J4. Cette liste rend la production **mécanique**. Conditions communes : **nouveau graphisme** (`?skin=redesign`), **Open-Meteo coupé** (jamais une requête réelle) avec les **réponses simulées réalistes** préparées par Technique (V10, décidé), **mention « météo simulée » visible sur l'image elle-même** (voir ci-dessous), jeu de favoris fixe (Pau, Biarritz, Tarbes), date de capture fixe, thème sombre (V8). Appareils : **iPhone 390 × 844** (téléphone) et **Mac 1440 × 900** ; iPad 820 × 1180 seulement pour les écrans où le rail diffère (D2, P3.8).

| # | Chapitre | Écran et état | Appareil | Repères | Remarque |
|---|---|---|---|---|---|
| 1 | D2 | Carte + barre à 5 destinations, feuille « Aujourd'hui » réduite | iPhone, Mac, iPad | 5 destinations, recherche, heure UTC, pastille | à venir (J4) |
| 2 | D3 | 6 captures du parcours « samedi matin » | iPhone | une par étape | réutilise P3.1, P3.8 |
| 3 | C1.1 | Aujourd'hui : bonjour, 3 tuiles, favoris | iPhone, Mac | tuiles, favoris, dernier briefing | |
| 4 | C1.2 | Panneau Couches, 3 vues, légende | iPhone, Mac | vues, rubriques | |
| 5 | C1.3 | Mesurer : trajet avec vent ; Coupe des espaces | Mac | départ, arrivée, vent | |
| 6 | C1.4 | Clic droit : espaces au-dessus d'un point | Mac | menu | |
| 7 | M2.1 | Mes terrains avec légende TAF | Mac, iPhone | filtre, METAR, frise, légende | |
| 8 | M2.2 | Fiche LFBP : conditions, TAF, fréquences, sections repliables | iPhone, Mac | tuiles, boutons | |
| 9 | M2.3 | Analyse des pistes : rose et tableau | Mac | rose, table, source | |
| 10 | M2.4 | Galerie Webcams (favoris puis région) ; image figée ; date avec année | iPhone | vignette, date, marque | **à venir**, après #78 |
| 11 | M2.5 | Radar + éclairs + vigilance + légende | Mac | interrupteurs, légende | |
| 12 | M2.6 | Comparer 3 terrains | Mac | | |
| 13 | P3.1 | Étape 1 : Trajet (essentiel puis avancé déplié) | iPhone | jour, aller-retour, avancé | |
| 14 | P3.2 | Étape 2 : « chargement par défaut » et Changer | iPhone | ligne de chargement | |
| 15 | P3.3 | Étape 3 : Pilote | iPhone | | |
| 16 | P3.4 | Où voler ? : jour, heure, temps aller, cartes avec pastille | iPhone, Mac | départ, temps aller, liste | pastille **à venir** |
| 17 | P3.5 à P3.7 | Navs enregistrées ; Comparer des départs ; Nav d'entraînement | iPhone | | |
| 18 | P3.8 | Résultat : verdict, raison, synthèse ; verdict avec « secours » | iPhone, Mac | anneau, raison, synthèse, âge | selon V10 : verdict vert avec % VFR |
| 19 | P3.9 | Les 6 onglets (6 captures), Sécurité en 3e | iPhone | onglets | |
| 20 | P3.9 | Onglet Route : coupe verticale avec calques ; GRAMET | Mac | calques, −/+ | GRAMET : selon V10 |
| 21 | P3.10 | Emporter : PDF court / complet, Excel, envoyer, partager ; page 1 du PDF | iPhone, Mac | boutons, PDF | court/complet **à venir** |
| 22 | P3.11 | Mode en vol : Suivi, Dérouter, Cockpit ; départ simulé | iPhone | | |
| 23 | P3.12 | Varier : retour, comparer 3 routes, champs de secours | iPhone | | |
| 24 | N4.1 à N4.6 | une capture par écran de **Moi** | iPhone | | **à venir** |
| 25 | A5.1 à A5.6 | Aide, visite (5 étapes), nouveautés, État des données (bandeau et journal), liens, signaler, à propos | iPhone, Mac | | |
| 26 | T4 | l'âge d'une donnée et la « copie gardée sur l'appareil » | iPhone | bandeau | |

**Mention « météo simulée » sur l'image.** Décision du Pilotage : le mot doit se voir **sur** la capture, pas seulement dans la légende. Deux façons, à choisir avec Technique et Graphisme : **(a)** le site affiche un petit bandeau « Météo simulée » quand il tourne avec les réponses de test (le plus sûr : il apparaît sur toutes les captures sans retouche) ; **(b)** l'outil de capture **appose** le mot sur l'image (pastille en coin) après la prise. Recommandation : **(a)** si Technique peut le fournir ; **(b)** sinon. Dans les deux cas, **le même repère sur toutes les images** avec météo, et la capture de l'état d'un briefing qui dit « secours » garde son propre bandeau.

**Environ 55 à 65 captures** (le guide actuel en a 40). Au poids actuel (≈ 37 Ko par image), cela fait **2 à 2,5 Mo** au total : **une seule page de 1,5 Mo ne suffit plus** → c'est l'argument de la variante V1-B, **décidée** : une page par rubrique, images chargées seulement à l'ouverture (`loading="lazy"`).

**Illustrations (schémas)** à dessiner en SVG, sobres, thème clair et sombre, avec texte alternatif :
- le trajet d'une donnée ; les 4 rythmes ; un METAR annoté ; un TAF annoté ; une grille de modèle ; un ensemble de 51 scénarios ; l'échelle de repli ; la frise du cycle AIRAC (T1, 11 éléments listés dans `guide-donnees-meteo.md` partie 17) ;
- la barre à 5 destinations et où se trouve chaque ancienne fonction (« où est passé mon bouton ? ») : **utile pour les habitués de l'ancien graphisme** ;
- une rose des pistes expliquée (face / arrière / travers) ; une coupe verticale lue pas à pas ; un verdict : les 3 couleurs et ce qui les déclenche.

---

## 8. Production et calendrier

Jalons de la refonte : **J2** arborescence (validée le 22/12), **J3** maquettes détaillées, **J4** essai de la version intégrée, **J5** version intégrée, ancien graphisme encore par défaut, **J6** bascule.

| Étape | Quoi | Quand | Qui | État |
|---|---|---|---|---|
| **A** | ce plan + chapitre « Données météo » (PR #87) | 22/12 | Guide | fait, en relecture Audit |
| **B** | arborescence validée ; décisions V1, V5, V6, V10 | 22/12 | utilisateur, Pilotage | **fait** (partie 3) |
| **B′** | compléter l'inventaire (≈ 20 fonctions, issue #88) | à la fusion de la PR de l'UX | UX, puis Guide | en attente |
| **C** | rédaction des **textes** (sans capture), page par page, d'après le code et `guide.html` ; marqueurs `<!--IMG ...-->` à la place des images | **pause jusqu'à J4** | Guide | à venir |
| **D** | réponses Open-Meteo simulées prêtes (V10) | avant J4 | Technique | demandé par le Pilotage |
| **E** | essai de la version intégrée (**J4**) : captures de la partie 7, avec la mention « météo simulée » | J4 | Guide | à venir |
| **F** | relecture : exactitude (Audit), lisibilité (UX), cohérence visuelle (Graphisme) | après E | Audit, UX, Graphisme | à venir |
| **G** | contrôles automatiques : images, ancres, défilement horizontal, texte sous 12 px, 0 requête Open-Meteo, budget de poids | à chaque PR | Guide | à venir |
| **H** | guide **figé**, puis **PDF** généré depuis les pages HTML | à la toute fin | Guide | à venir |
| **I** | **J5** : le nouveau guide s'ouvre depuis le nouveau graphisme ; `guide.html` (ancien) reste en ligne. **J6** : le nouveau guide remplace l'ancien, liens de l'aide mis à jour (V4) | J5, J6 | Pilotage, Technique, Guide | à venir |

**Maintenance.** Après chaque fusion, le Pilotage envoie les lignes `Guide :` ; Guide les regroupe dans **une** PR de mise à jour (comme #79). Avant la bascule, ces lignes mettent à jour **le guide actuel** (erreurs seulement) et sont **reportées dans le plan** pour le nouveau guide.

---

## 9. Dépendances et risques

| Risque | Conséquence | Parade |
|---|---|---|
| L'inventaire de l'arborescence est incomplet (issue #88, ≈ 20 fonctions) ; le contenu du briefing court (#55) n'est pas défini | chapitres manquants ou mal placés | partie 6 complétée à la fusion de la PR de l'UX ; chapitres autonomes, ancres stables |
| `redesign` bouge pendant la rédaction | textes périmés | texte rédigé **depuis le code**, relu avant D ; lignes `Guide :` |
| Les réponses simulées de Technique ne sont pas prêtes à J4 | captures retardées ou en « secours » | demande déjà faite par le Pilotage ; sinon captures en secours, légendes honnêtes, à refaire |
| Poids du guide (2 à 2,5 Mo d'images) | lent sur iPhone, dépasse le budget | une page par destination, `loading="lazy"`, images WebP à 520 px de large, pas dans la copie hors ligne de départ |
| Captures impossibles pour ce qui n'existe pas (Webcams, Moi, pastille, PDF court) | trous | marquées **à venir** ; rédigées après leur fusion |
| Deux guides à tenir de J5 à J6 | dérive | V5 décidé : `guide.html` ne reçoit que des corrections d'erreurs ; les lignes `Guide :` sont reportées dans le plan |
| Un PDF produit à la fin | contenus dépliés ou cachés perdus à l'impression | pages écrites **imprimables** dès le départ (V6) ; PDF testé sur une page pilote avant J6 |
| Risque d'« inventer » une règle aéronautique | erreur de sécurité | « à vérifier » ; sources citées ; relecture Audit |
| Données personnelles (carnet) | confidentialité | T5 rédigé avec Technique, rien d'inventé |

---

## 10. Questions encore ouvertes

Les cinq questions de la première version sont **tranchées par le Pilotage** (partie 3). Restent, pour le Pilotage ou l'UX :

1. **Les pages d'accompagnement** (Démarrer, Données météo, Glossaire) sont-elles dans le sommaire commun, ou faut-il s'en tenir à 5 pages ? (V1)
2. **Mention « météo simulée »** : bandeau du site (a) ou pastille posée par l'outil de capture (b) ? (partie 7)
3. **Outils de capture** : les ranger dans le dépôt (`tests/guide/`) ? Technique doit répondre (V9).
4. **Contenu du briefing court (#55)** : à connaître avant d'écrire P3.10.
5. **Clair / sombre** pour les captures (V8) : Graphisme.

## 11. Non vérifié

- L'arborescence est **validée d'après le Pilotage (22/12)** ; je n'en ai pas la trace écrite sur `redesign` (le fichier dit encore « brouillon »). Son inventaire est **incomplet** (issue #88).
- Les poids (≈ 37 Ko par capture, 2 à 2,5 Mo au total) sont **estimés** d'après le guide actuel (40 images, 1,49 Mo).
- Les chapitres **à venir** (Webcams, Moi, pastille d'état, PDF court / complet) ne sont décrits que d'après l'arborescence, pas d'après du code.
- Rien n'a été essayé dans le nouveau graphisme : **J4** n'a pas eu lieu.
- Je n'ai pas relu le texte des 25 chapitres actuels ligne à ligne pour cette PR : la colonne « Équivaut à » est établie sur leurs titres et sur ce que j'ai écrit dans la PR #79.
