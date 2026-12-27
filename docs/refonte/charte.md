# Aéro Météo : charte graphique « Carte + ciel » (refonte #80)

**Direction choisie par l'utilisateur (23/12)** : « Carte + ciel », fond de carte « océan doux » (look A), avec « encore plus d'infos » visibles sans toucher l'écran. Elle remplace la piste « instrument de bord » (B612, coins droits, turquoise), que l'utilisateur n'a pas retenue. Les fichiers de l'ancienne piste ne sont pas supprimés (polices B612, logos, sprite d'icônes, `specimen.html`) ; ils ne sont plus utilisés par `skin.css`.

Le code est dans `redesign/skin.css` (jetons + composants). Les maquettes de référence sont la page privée claude.ai « Aéro Météo : Carte + ciel v3 (maquettes) » (iPhone 390 px et Mac, jour et nuit).
Le nouveau graphisme ne se charge que si `html[data-skin=redesign]` ; l'ancien (`map.css`) n'est pas touché.

## 1. Principe

Une carte plein écran, un **ciel** qui dit le temps qu'il fait, et des **panneaux de verre** posés dessus qui portent les chiffres. Peu de mots, beaucoup de données, pas de cadres, pas de phrases là où un chiffre suffit.

- **Le verdict** (« On peut partir », « À surveiller », « Ne pas partir en l'état ») est toujours sur un **panneau opaque**, jamais sur du verre ni sur le ciel. Une alerte bloquante s'affiche entière, en haut.
- **Le ciel est un décor**, jamais l'information seule : le même état est écrit en mots et en chiffres.
- **Donnée absente** : « non indiqué » ou « — », jamais 0 ni une valeur devinée. Un METAR de plus de 90 min est « ancien, à vérifier ».

## 2. La marque

- **Nom** : « Aéro Météo » (deux mots, majuscules sur A et M).
- **Logo choisi (23/12) : « l'horizon »** : un A dont la barre est la ligne d'horizon, le soleil se lève dans le triangle. Fichiers dans `redesign/assets/logo/` (préfixe `ciel-` ; les fichiers de la piste précédente restent en place, inutilisés) :

| Fichier | Usage |
|---|---|
| `ciel-icone-app.svg` / `ciel-icone-app-maskable.svg` | icône d'app : fond de ciel plein, l'OS arrondit les coins (le « maskable » garde le A dans les 70 % du centre) |
| `ciel-favicon-32.svg` / `ciel-favicon-16.svg` | favicons : trait du A épaissi, soleil agrandi ; le 16 est à fond plat |
| `ciel-mark-clair.svg` / `ciel-mark-sombre.svg` / `ciel-mark-mono.svg` | repère seul, sur fond clair / sombre / une couleur (soleil en contour) |
| `ciel-lockup-clair.svg` / `-sombre.svg` / `-mono.svg` | repère + « Aéro Météo » |

  Couleurs : bleu nuit `#0F2F63` → bleu `#2F78C8` → orangé `#F2A65A` (fond), soleil `#FFC96B`, A et horizon blancs. Les lockups écrivent le nom avec la police du système (pas de police intégrée) : en `<img>`, le rendu dépend de l'appareil ; à convertir en tracés avant un usage imprimé. Les PNG (favicons, icône iOS 180 px, 192/512 px) restent à exporter depuis ces SVG.
- **Mot-symbole** : police du système, 650, sans espacement de lettres.

## 3. Couleurs

Trois modes, un seul jeu de noms (`--aww-…`). **Réglage** (Moi › Réglages, décision de l'Audit/Pilotage du 22/12) : un choix à quatre états — **Clair, Sombre, Auto, Plein soleil** — avec un aperçu de chaque mode ; « Plein soleil » n'est donc pas un interrupteur caché. **Sombre** par défaut (poste de pilotage) ; **clair** = `html[data-theme="light"]` ; **plein soleil** = clair + `html[data-sun="1"]` (contraste maximal, bordures de 2 px, aucune transparence).
Trois modes, un seul jeu de noms (`--aww-…`, **noms inchangés** : le JS les lit). **Nuit** par défaut ; **jour** = `html[data-theme="light"]` ; **plein soleil** = jour + `html[data-sun="1"]` (panneaux pleins, traits de 2 px, textes plus sombres).

| Rôle | `--aww-…` | Nuit | Jour | Plein soleil |
|---|---|---|---|---|
| Fond (haut du ciel) | `fond` | `#0E1738` | `#DCEBFA` | `#FFFFFF` |
| Panneau opaque | `panneau` | `#141C38` | `#FFFFFF` | `#FFFFFF` |
| Panneau 2 | `panneau-2` | `#1F2A50` | `#EAF1F9` | `#F0F3F6` |
| Verre | `verre` | `rgba(16,24,52,.78)` | `rgba(255,255,255,.82)` | `#FFFFFF` |
| Verre sur la carte | `verre-carte` | `rgba(12,18,40,.82)` | `rgba(255,255,255,.82)` | `#FFFFFF` |
| Ligne | `ligne` | `#3A4A78` | `#BCCADB` | `#12202F` |
| Ligne forte | `ligne-forte` | `#7F92C0` | `#5B6D86` | `#12202F` |
| Texte | `texte` | `#FFFFFF` | `#12202F` | `#000A1A` |
| Texte secondaire | `texte-2` | `#C9D3EA` | `#43536A` | `#2B3A4D` |
| Action | `action` | `#9CC2FF` | `#1F6FEB` | `#0846A0` |
| Action dans la barre du bas | `action-barre` | `#9CC2FF` | `#0F52BA` | `#0846A0` |
| Texte sur action | `action-texte` | `#0B1630` | `#FFFFFF` | `#FFFFFF` |
| Attention | `attention` | `#FFC96B` | `#8A4B00` | `#7A3700` |
| Stop (titre « Ne pas partir ») | `stop` | `#FF8F86` | `#B3261E` | `#8F1A14` |
| À jour (fond / texte) | `ok-…` | `#1B4D32` / `#A5F0BC` | `#DDF3E4` / `#0E5B26` | idem jour |
| À vérifier | `verifier-…` | `#5A3D00` / `#FFD98A` | `#FFE9C2` / `#6B3F00` | idem jour |
| En panne | `panne-…` | `#5E1F1B` / `#FFC2BC` | `#FBDCDA` / `#8F1A14` | idem jour |

`bleu` et `turquoise` (noms hérités) valent `action`. Les couleurs des calques (vents, NOTAM, espaces, vigilances, coupe verticale) gardent leurs noms et valeurs : leur revue est un travail à part.

### Catégories de vol : forme + lettre + couleur

| Catégorie | Forme | Lettre | Couleur (`cat-…`, identique dans les trois modes) |
|---|---|---|---|
| texte / fond (min 4.5:1) | 16.4 | 15.5 | 19.8 |
| texte / panneau (min 4.5:1) | 14.8 | 17.5 | 19.8 |
| texte secondaire / fond (min 4.5:1) | 7.6 | 6.7 | 11.6 |
| texte secondaire / panneau (min 4.5:1) | 6.9 | 7.5 | 11.6 |
| bleu (liens) / fond (min 4.5:1) | 8.7 | 5.6 | 8.8 |
| turquoise / fond (min 4.5:1) | 11.7 | 5.0 | 8.5 |
| attention (texte) / fond (min 4.5:1) | 9.4 | 4.8 | 7.0 |
| texte sur action (min 4.5:1) | 11.3 | 5.7 | 8.5 |
| texte sur attention (min 4.5:1) | 9.2 | 5.5 | 7.0 |
| ok (min 4.5:1) | 8.1 | 7.5 | 10.4 |
| à vérifier (min 4.5:1) | 7.4 | 7.4 | 10.2 |
| en panne (min 4.5:1) | 8.6 | 7.0 | 9.1 |
| VFR (badge) (min 4.5:1) | 12.3 | 5.4 | 7.7 |
| MVFR (badge) (min 4.5:1) | 5.1 | 5.4 | 8.8 |
| IFR (badge) (min 4.5:1) | 5.5 | 5.2 | 6.6 |
| LIFR (badge) (min 4.5:1) | 5.3 | 5.6 | 7.9 |
| bordure de champ / panneau (min 3:1) | 4.4 | 5.0 | 17.5 |

Minimum exigé : 4,5:1 pour le texte, 3:1 pour les bordures de champ. Tout est atteint ; en plein soleil le texte courant dépasse 7:1.

### Couleurs dessinées par le JavaScript (`AWW_col`)
`skin.css` définit toutes les variables `--aww-coupe-*`, `--aww-vent-*`, `--aww-vigilance-*`, `--aww-notam-*`, `--aww-esp-*`, `--aww-zone-*`, etc. attendues par `theme.js`. **Pour l'instant** seules celles de la **coupe** (fond, texte, axe, grille, trait) et le **relief** suivent la charte ; les autres reprennent **exactement** les valeurs de l'ancien graphisme (aucune régression). Leur reprise détaillée se fera avec les maquettes des calques (J3).
**Trait de mesure A → B** (`--aww-coupe-trait`) : **blanc** en sombre, **encre `#0A1A2F`** en clair (`#000A1A` en plein soleil). Ce n'est ni un orange (réservé à l'attention), ni une couleur d'espace ou de catégorie de vol : un trait « règle », neutre, qui se distingue de toutes les teintes de la carte. Les points gardent leur contour blanc ; si un fond de carte le rend illisible, ajouter un liseré de la couleur opposée (Technique).

**Texte dans les coupes** (SVG et canvas, nouveau graphisme) : **11 px au minimum**, jamais 8 ou 9 px ; étiquettes d'altitude et d'espaces en B612 Mono 400 à 11 ou 12 px, interligne 1,2 ; si l'étiquette ne tient pas, la raccourcir ou la mettre en légende plutôt que réduire la taille.

**Coupe (écran seulement)** : `--aww-coupe-a`, `-c`, `-d`, `-e`, `-g` ont une valeur en sombre et en clair (contraste ≥ 5:1) ; le PDF garde ses couleurs d'origine. La **classe D** de la coupe est bleue et la **zone D** (`--aww-esp-zone-d`) orange : deux teintes distinctes. Les valeurs lues par le JavaScript sont des couleurs simples (hex ou `rgba()`), jamais `var()` ni `color-mix()` : le canvas ne les comprend pas.
Quand le mode plein soleil change, l'application doit émettre l'événement `aww-theme` pour que `AWW_col` relise les valeurs.

## 4. Typographie

Polices **libres (OFL)**, hébergées sur le site : **B612** (texte et chiffres en gras) et **B612 Mono** (METAR/TAF, codes OACI, en 400 seulement). B612 a été dessinée pour les écrans de cockpit : formes ouvertes, `I`, `l`, `1` distincts. Licence : `redesign/assets/fonts/OFL.txt`.
**Fichiers** : B612 400 et 700, B612 Mono 400, tous du paquet `@fontsource/b612` et `@fontsource/b612-mono` version **5.3.1** (OFL-1.1, sous-ensemble latin). La Mono 700 a été retirée pour le poids ; un chiffre en gras utilise B612 700 avec `tabular-nums` (les chiffres de B612 ont la même largeur : mesuré). **Deux graisses par police au plus** : 400 et 700. Pas d'italique.
| VFR | cercle | V | `#12803A` |
| MVFR | carré | M | `#1A5FC4` |
| IFR | triangle | I | `#D3352E` |
| LIFR | losange | L | `#A62E9E` |

Le marqueur de carte a un double contour (blanc, puis ombre sombre) pour se lire sur tous les fonds. Les mots sont **VFR / MVFR / IFR / LIFR**. Les frises TAF et de route ajoutent une **trame** : MVFR hachures bleues à 135°, IFR hachures rouges à 45°, LIFR pois blancs sur violet ; donnée absente : gris.

### Contrastes mesurés (rapport de luminance WCAG)

| Paire | Rapport | Minimum |
|---|---|---|
| Jour : texte / panneau · texte 2 / panneau | 16,5 · 7,8 | 4,5 |
| Jour : action / panneau · texte sur action / action | 4,6 · 4,6 | 4,5 |
| Jour : attention / panneau · stop / panneau | 6,8 · 6,5 | 4,5 |
| Nuit : texte / panneau · texte 2 / panneau | 16,8 · 11,2 | 4,5 |
| Nuit : action / panneau · attention / panneau · stop / panneau | 9,2 · 11,0 · 7,6 | 4,5 |
| États (ok · à vérifier · en panne), jour | 7,1 · 7,6 · 7,0 | 4,5 |
| États, nuit | 7,3 · 7,4 · 8,1 | 4,5 |
| Blanc sur VFR · MVFR · IFR · LIFR | 5,0 · 6,0 · 4,9 · 6,0 | 4,5 |
| Plein soleil : texte · texte 2 · action · attention | 19,8 · 11,6 · 8,8 · 8,8 | 4,5 |

Le texte **sur le verre** dépend de ce qu'il y a derrière : sur les maquettes, le 10ᵉ centile du contraste sous chaque texte a été mesuré (≥ 4,5, ≥ 3 pour les grands titres). Cette mesure est à refaire sur les vrais écrans.

## 4. Les 8 ciels

`.aww-ciel[data-ciel=…]` : **clair, peu-nuageux, couvert, pluie, orage, neige, brume, neutre**, chacun en jour et en nuit (dégradés dans `skin.css`). Nuages, pluie, neige et éclairs sont dessinés en plus (SVG irréguliers, sans animation).

- Il suit le **METAR récent** ; sans lui, le **pire point prévu du vol** ; et l'heure (jour / nuit).
- **Sans donnée récente (> 90 min), il reste « neutre »**, jamais un beau ciel par défaut.
- L'origine est écrite en petit : « Ciel : METAR LFBZ 16:50Z ».
- Un ciel clair est rare : « À surveiller » s'affiche donc souvent sur ciel couvert. Le verdict reste sur son panneau opaque.
- Texte posé **directement** sur le ciel : blanc (`.aww-sur-ciel`).

## 5. Typographie

**Police du système** (`-apple-system`, `system-ui`…) : rien à héberger, rien à télécharger. `ui-monospace` seulement pour les METAR/TAF bruts (`.aww-code`). Chiffres : `tabular-nums`.

| Jeton | Taille | Usage |
|---|---|---|
| `--aww-fs-1` | 11 px | légendes de barre. **Plancher : rien en dessous.** |
| `--aww-fs-2` | 12 px | libellés, notes |
| `--aww-fs-3` | 13 px | texte secondaire, tableaux |
| `--aww-fs-4` | 15 px | texte courant |
| `--aww-fs-5` | 18 px | titre de bloc |
| `--aww-fs-6` | 22 px | titre d'écran |
| `--aww-fs-7` | 28 px | titre de verdict |
| `--aww-fs-8` | 44 px | grand chiffre (iPhone), graisse 200 |
| `--aww-fs-9` | 70 px | grand chiffre (Mac) |

Règles : aucun texte sous 11 px (HTML, SVG, canevas) ; capitales espacées seulement à 12 px et plus ; un champ de saisie fait 16 px (sinon l'iPhone zoome). *(Changement : `--aww-fs-8` valait 34 px.)*

## 6. Formes, verre, traits

- Trait de **2 px**, grille de 24, extrémités **carrées**, coins vifs, une seule couleur (`currentColor`), jamais d'emoji.
- Sprite `redesign/assets/icons.svg` : `carte`, `meteo`, `preparer`, `moi`, `aide` (les 5 rubriques), `ok`, `verifier`, `panne` (états), `bloquant` (⛔ alerte bloquante), `retour`, `etoile` (favori), `couches`, `outils`, `loupe`. Usage : `<svg class="aww-ico"><use href="redesign/assets/icons.svg#carte"/></svg>`. Icône seule = `aria-label` ; décorative = `aria-hidden="true"`.
- Nouvelles icônes : même grille et même trait, ajoutées au sprite. Symboles aéronautiques de la carte (terrains, METAR) : dessinés **plats**, un contour clair ou sombre intégré au SVG, **sans ombre**.

## 7. Composants (`.aww-…`)

| Classe | Rôle | Règles |
|---|---|---|
| `.aww-surface` | fond de lecture | texte 15 px, interligne 1,45 |
| `.aww-frame` | encadré à double trait | écrans de lecture (METAR, fiches) |
| `.aww-tile` + `__label` `__value` `__unit` | tuile de chiffre | valeur en B612 Mono 28 px ; unité 13 px |
| `.aww-cat[data-cat]` | catégorie VFR / MVFR / IFR / LIFR | le mot, toujours |
| `.aww-etat[data-etat]` | pastille d'état des données | `ok` / `verifier` / `panne` : symbole + mot, jamais la couleur seule |
| `.aww-verdict[data-niv]` | verdict du vol | les 3 du site : « On peut partir » (`ok`), « À surveiller » (`surveiller`), « Ne pas partir en l'état » (`stop`, rouge) ; le mot + la barre ; le pourcentage « chance VFR » reste à part |
| `.aww-modele[data-niv]` | météo calculée par un modèle | « VFR favorable / marginal / défavorable » ; **VFR / MVFR / IFR / LIFR sont réservés aux METAR et TAF** |
| `.aww-alerte[data-niveau="bloquant"]` | alerte bloquante | ⛔ + barre rouge, jamais ✕ (= « En panne » ou « Fermer ») ; l'orange de `.aww-alerte` ne vaut que pour une limite dépassée (minimums du pilote, limite de l'avion) |
| `.aww-alerte` | attention | barre orange de 6 px + titre ; texte en couleur normale |
| `.aww-table` | tableau à points | libellé à gauche en gris, valeur à droite, chasse fixe |
| `.aww-seg` | barre segmentée | catégories le long de la route |
| `.aww-tabs` / `.aww-tab` / `__n` | onglets du résultat | défilement horizontal, fondu à droite, pastille de nombre orange ; l'onglet actif doit être ramené dans la vue (JS) |
| `.aww-nav` / `__item` | barre du bas (téléphone), rail à gauche dès 701 px | 5 rubriques ; « Préparer » = cadre bleu dans sa case et petit repère en haut (`--principal`), jamais un fond de couleur ; une seule case est pleine à la fois : la rubrique ouverte ; rubrique courante = `aria-current="page"` |
| `.aww-feuille` + `__poignee` | feuille du bas à 3 hauteurs | poignée toujours visible ; hauteur réduite sous la barre du bas |
| `.aww-btn` (`--primaire`, `--attention`) | boutons | 44 px mini ; un seul bouton primaire par écran |
| `.aww-field`, `.aww-chip` | champ, puce (44 px de haut) | champ 16 px ; puce active = `aria-pressed="true"` |

Accessibilité : vrais `<button>`, `<a>`, `<input>` + `<label>` ; focus visible (contour bleu de 3 px) ; `prefers-reduced-motion` respecté ; aucune information portée par la couleur seule.
- **Panneaux** : coins 26 px (`--aww-r-panneau`) ; boutons, onglets, barre d'alertes : **pilule** (`--aww-r-pilule`). Pas de cadre dessiné autour d'un bloc.
- **Verre** : fond semi-transparent + flou 20 px (`--aww-flou`), **seulement derrière les panneaux, jamais sur la carte**. Sans `backdrop-filter` ou en plein soleil, le fond reste assez opaque pour lire. **La fluidité sous Safari n'est pas mesurée** : à mesurer avant d'activer par défaut.
- Cible tactile : **44 px** de haut au moins (`--aww-cible`).
- Pas d'ombre portée sur les panneaux ; le flou est le seul effet.

## 7. Composants (`.aww-…`)

| Classe | Rôle |
|---|---|
| `.aww-verre`, `.aww-verre--carte` | panneau de verre (infos sur la carte ou le ciel) |
| `.aww-panneau` | panneau opaque (tout ce qui porte une décision) |
| `.aww-verdict[data-verdict]` + `__titre` | verdict ; `ne-pas-partir` : titre en `--aww-stop` |
| `.aww-btn`, `--primaire`, `--attention` | boutons en pilule, 44 px au moins |
| `.aww-tile` + `__label` `__value` `__unit`, `--grand` | grand chiffre fin, sur le ciel |
| `.aww-cat[data-cat]` | pastille de catégorie : forme + mot |
| `.aww-frise[data-cat]`, `--grande` | frise TAF / route avec trames |
| `.aww-etat[data-etat]` | À jour / À vérifier / En panne |
| `.aww-alerte[data-niveau]` | ligne d'alertes (bloquantes d'abord) |
| `.aww-table` | pistes, NOTAM, terrains voisins |
| `.aww-tabs` / `.aww-tab[aria-selected]` / `__n` | onglets Résumé · Météo · Sécurité · Route · Terrains · Radio |
| `.aww-nav` / `__item` | barre du bas (iPhone), barre du haut (Mac, iPad) ; « Préparer » plein, jamais orange |
| `.aww-feuille` + `__poignee` | feuille du bas, 3 hauteurs |
| `.aww-field`, `.aww-chip` | saisie, puce |
| `.aww-ciel[data-ciel]` | un des 8 ciels |

`.aww-frame` (double trait) et `.aww-btn:hover` de l'ancienne piste n'existent plus.

## 8. Écrans : conventions

- **iPhone 390 px** : carte plein écran, feuille du bas (3 hauteurs), barre de navigation en verre. Résultat : verdict opaque, onglets (défilement horizontal), grands chiffres, puis les blocs de données.
- **Mac** : barre du haut flottante sur la carte, posée sur le ciel ailleurs ; Résultat en deux colonnes (verdict et alertes à gauche ; carte, chiffres et blocs de données à droite).
- Plus d'infos sans toucher l'écran : météo de la route par tronçon, vent en altitude, pistes départ et arrivée, NOTAM et zones, coupe verticale ; fiche : METAR brut, TAF, pistes et fréquences, terrains voisins, carburant et horaires.
- **Heures** en Z ou loc, jamais sans l'unité.

## 8 bis. Carte : marqueurs, étiquettes, crédits (règles)

- **Catégorie de vol = forme + lettre + couleur**, jamais la couleur seule : **VFR** cercle « V », **MVFR** carré « M », **IFR** triangle « I », **LIFR** losange « L » (lettre de 11 px en gras). Lisible par un daltonien et en plein soleil.
- **Liseré double** sur tout ce qui est posé sur la carte (marqueurs, tracé de route, trait de mesure) : un contour foncé `#0A1A2F` de 7 px sous un contour blanc de 3 px. Le trait de mesure blanc (sombre) ou encre (clair) reste ainsi lisible sur le fond **OACI clair**, sur le **satellite** et sur le fond sombre. Le texte posé sur la carte a un halo de la couleur opposée.
- **Codes OACI** : pas d'étiquette sous le zoom 7 (comme le site : `.z-lo .apt-plain .apt-label{display:none}`) ; de 7 à 8,5, étiquette courte de **11 px minimum** (jamais 10 px) ; nom complet dès 8,5. Raison : des centaines d'étiquettes ralentissent Safari.
- **Crédits des fonds de carte** : obligatoires, en bas à droite de la carte, **11 px**, sur un fond blanc à 85 % ; texte selon le fond choisi (OACI-VFR © IGN / SIA, © OpenStreetMap / CARTO, Imagerie © Esri) puis les sources météo. Sur téléphone ils se posent juste au-dessus de la feuille.
- **Boutons de carte** : Couches, Outils puis zoom + / − dans une même colonne, en haut à droite, 44 px.
- **Heures** : toujours suivies de **Z** (UTC) ou de **loc.** ; jamais une heure nue.
- **Nombre d'alertes** : une seule définition partout = Dégradations + Vigilance (l'onglet Sécurité). Ce total est celui de l'onglet Sécurité et de la ligne « n alertes dont n bloquante » sous le verdict. **La pastille d'étape sépare les deux nombres : bloquantes d'abord, puis les autres** (« ⛔ 1 · ⚠ 8 » ; une étape sans alerte bloquante n'affiche que « ⚠ n »), pour qu'on ne lise jamais « 9 alertes bloquantes ».
- **Vent traversier** (règle du site, UX #106) : **orange** quand le pire cas atteint **80 % du vent traversier démontré de l'avion** ou dépasse le minimum personnel du pilote ; **alerte bloquante** (⛔, rouge) quand le vent, **rafales comprises**, dépasse ce minimum. En dessous : aucune couleur. Dans la fiche d'un terrain, un traversier sans minimum réglé et sous 80 % du démontré n'a pas de couleur.
- **Catégories (METAR/TAF)** : 8 km ou moins de visibilité = MVFR (`map.js:420`) ; ne pas écrire « encore VFR » en dessous de 9 km.
- **Alerte bloquante** : écrite une seule fois, en entier, dans la carte du verdict (jamais coupée) ; la synthèse y renvoie.
- **Bandeau « Météo dégradée »** : sur les autres écrans, jamais sur l'écran Résultat (où elle s'affiche sous le verdict).

## 9. Performance

- **Aucun `filter` ni `box-shadow`** dans la charte, et **jamais sur les icônes de la carte** : sous Safari, 650 icônes avec `drop-shadow` font tomber le zoom à 9 images/s (mesure de Technique, PR #84). Une icône qui a besoin d'un halo le dessine dans son SVG.
- Polices : 3 fichiers WOFF2 (sous-ensemble latin), `font-display: swap`. Pas de police tierce chargée depuis un autre site (CSP).
- Le nouveau graphisme a **son propre budget**, polices comprises ; celui de l'ancien (340 Ko) ne bouge pas. Mesuré par `node tests/size_budget.mjs` : les polices WOFF2 y sont **comptées** (telles quelles, sans compression) avec `skin.css` compressé ; budget 80 Ko. Chiffres dans la PR.
- La carte reste **sans filtre CSS** ; les fonds (jour et nuit) sont des tuiles, pas un filtre.
- Un seul niveau de flou, jamais imbriqué ; pas d'animation requise (le ciel est statique).
- Non mesuré : coût du flou sous Safari/iPad ; coût de l'ombrage de relief calculé dans le navigateur (fond « C »).

## 10. Fond de carte « océan doux » (look A, recréé sans Esri)

L'utilisateur a choisi le look A. **Technique le recrée avec les tuiles d'altitude libres du site, sans service Esri** (les services Esri ne sont pas couverts pour un site Leaflet sans abonnement ArcGIS) : couleur selon l'altitude, ombrage léger, noms de villes à nous. Les maquettes affichent une image de référence marquée « rendu visé » ; ses tuiles ne sont pas réutilisées, seule la palette l'est.

Couleurs **rendues** (fond + ombrage), mesurées sur la référence ; jetons `--aww-carte-…` dans `skin.css` :

| Zone | Jeton | Jour | Nuit |
|---|---|---|---|
| Mer, au large | `carte-mer-profonde` | `#9EBCDB` | `#264B88` |
| Mer | `carte-mer` | `#BAD2EA` | `#1A3A70` |
| Mer, peu profonde | `carte-mer-cote` | `#BDD5ED` | `#18386E` |
| Côte, sable | `carte-cote` | `#C9DCEB` | `#193464` |
| Forêt | `carte-foret` | `#DBE1D3` | `#293951` |
| Plaine | `carte-plaine` | `#EDEDE8` | `#1C2748` |
| Collines, piémont | `carte-collines` | `#D4D5CA` | `#33415B` |
| Moyenne montagne | `carte-montagne` | `#DFE2D8` | `#273652` |
| Haute montagne | `carte-haute` | `#CDCFC2` | `#394761` |
| Sommets, rocher | `carte-sommets` | `#DCDBD3` | `#2D3855` |
| Noms de lieux | `carte-nom` | `#4A4A44` | `#AFB6D0` |
| Halo des noms | `carte-nom-halo` | `rgba(255,255,255,.6)` | `rgba(14,23,56,.6)` |

- **Mer** : trois ou quatre paliers de bleu, sans dégradé continu, plus claire près de la côte le jour, plus sombre près de la côte la nuit ; pas d'ombrage sur la mer.
- **Ombrage** : relief à 50 % en multiply. Un versant nord-ouest perd environ 20 à 25 % de clarté par rapport à la plaine ; aucun sommet plus sombre que `#A8AA9E` (jour). Direction de lumière nord-ouest (315°, hauteur 45°) : **non vérifié**, à confirmer par Technique, identique partout.
- **Noms** : 12 px (villes moyennes) et 14 px (grandes villes), graisse 600, une trentaine au plus sur un écran Mac.
- La nuit n'est pas un filtre CSS : le jour inversé en teinte, le relief reste lisible en gris-bleu clair sur marine.
- Ces valeurs sont des moyennes sur des zones d'une capture (anti-crénelage) : une cible à viser, pas des valeurs officielles.

## 11. Règles pour les autres équipes

1. Utiliser les jetons `--aww-…` et les classes `.aww-…`, pas de valeur en dur.
2. Ne pas toucher à `map.css` ni aux fichiers de l'ancien graphisme.
3. Un composant manquant se demande au Graphisme.
4. Tout nouveau texte : 11 px au moins et contraste de 4,5:1.
5. Un verdict, une alerte bloquante ou une donnée de sécurité n'est **jamais** sur du verre.

## 12. Non vérifié

- Rendu dans Safari (aucun WebKit sur le Mac de test : tout a été mesuré avec Chromium).
- Calques de carte (vents, NOTAM, espaces) : couleurs encore celles de l'ancienne piste.
- Logo : PNG (favicons, icône iOS, 192/512 px) à exporter ; lockups avec la police du système, non tracés ; `theme.js`/`map.html`/manifeste ne pointent pas encore vers les nouveaux fichiers.
- `docs/refonte/specimen.html` : non mis à jour (il reste un outil de revue de l'ancienne piste ; `.aww-frame` n'y est plus stylé).
- Valeurs « exemple » des maquettes (vent, visibilité, METAR, TAF, chance VFR, alertes de « Mes terrains », carburant de nuit) : illustrations, pas des données du site.
