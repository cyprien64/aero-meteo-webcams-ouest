# Aéro Météo : charte graphique et design system (refonte #80, J1 → charte)

**Piste choisie par l'utilisateur (22/12)** : B « instrument de bord », avec les tableaux METAR à points et le double trait de marge de la piste A pour les écrans de lecture.
Le code est dans `redesign/skin.css` (jetons + composants), les logos dans `redesign/assets/logo/`, les polices dans `redesign/assets/fonts/`, les icônes dans `redesign/assets/icons.svg`.
L'échantillon visuel de tous les composants est `docs/refonte/specimen.html` (ouvrir avec `?mode=sombre`, `?mode=clair` ou `?mode=soleil` ; outil de revue, non publié).
Le nouveau graphisme ne se charge que si `html[data-skin=redesign]` ; l'ancien (`map.css`) n'est pas touché.

## 1. Principe

Le site se lit comme un **écran de poste de pilotage** : chiffres en grand à chasse fixe, étiquettes courtes, état actif en turquoise, **orange réservé à ce qui demande de l'attention**. Les écrans de lecture (METAR, TAF, fiches) reprennent la **carte aéronautique** : tableaux à points, double trait de marge, angles droits.
Trois interdits : pas d'ombre ni de filtre (voir § 9), pas d'emoji à la place d'une icône, pas de carte arrondie « standard ».

## 2. La marque

- **Nom** : « Aéro Météo » (deux mots, majuscules sur A et M, sans point au milieu).
- **Repère** : un horizon artificiel (disque ciel / sol, ligne d'horizon inclinée de 12°) et le symbole d'avion en chevron blanc. Aucun orange dans le logo : l'orange garde son sens.
- **Mot-symbole** : B612 Gras, casse normale, sans espacement de lettres.
- **Fichiers** (`redesign/assets/logo/`) :

| Fichier | Usage |
|---|---|
| `mark-clair.svg` / `mark-sombre.svg` | repère seul, sur fond clair / sombre |
| `mark-mono.svg` | une seule couleur (noir), tampons, fax, impression |
| `lockup-clair.svg` / `lockup-sombre.svg` / `lockup-mono.svg` | repère + « Aéro Météo » ; la police est intégrée au fichier, il marche aussi en `<img>` |
| `favicon-32.svg` / `favicon-16.svg` | favicons : disque plein simplifié, chevron épaissi, sans anneau fin |
| `icone-app.svg` / `icone-app-maskable.svg` | icône d'app : fond plein `#090E14`, l'OS arrondit les coins (le « maskable » laisse 25 % de marge) |

- **Taille minimale** : repère 16 px (favicon dédié), lockup 120 px de large. **Zone de protection** : une demi-hauteur du repère tout autour.
- **À ne pas faire** : étirer, recolorer le disque, ajouter une ombre, mettre le repère sur une photo sans fond uni.
- Les PNG (favicons, icône iOS 180 px, 192/512 px) seront exportés depuis ces SVG à l'intégration ; les fichiers `icons/` actuels ne sont pas touchés.

## 3. Couleurs

Trois modes, un seul jeu de noms (`--aww-…`). **Réglage** (Moi › Réglages, décision de l'Audit/Pilotage du 22/12) : un choix à quatre états — **Clair, Sombre, Auto, Plein soleil** — avec un aperçu de chaque mode ; « Plein soleil » n'est donc pas un interrupteur caché. **Sombre** par défaut (poste de pilotage) ; **clair** = `html[data-theme="light"]` ; **plein soleil** = clair + `html[data-sun="1"]` (contraste maximal, bordures de 2 px, aucune transparence).

| Rôle | `--aww-…` | Sombre | Clair | Plein soleil |
|---|---|---|---|---|
| Fond | `fond` | `#090E14` | `#EEF2F5` | `#FFFFFF` |
| Panneau | `panneau` | `#111A24` | `#FFFFFF` | `#FFFFFF` |
| Panneau 2 | `panneau-2` | `#182533` | `#E1E8EE` | `#F0F3F6` |
| Ligne | `ligne` | `#2B3B4D` | `#B8C4D0` | `#0A1A2F` |
| Ligne forte | `ligne-forte` | `#6B8199` | `#5F7185` | `#0A1A2F` |
| Texte | `texte` | `#E6EDF3` | `#0A1A2F` | `#000A1A` |
| Texte secondaire | `texte-2` | `#93A4B5` | `#46566A` | `#2B3A4D` |
| Action (turquoise) | `action` | `#3DDCEB` | `#00727D` | `#00555E` |
| Texte sur action | `action-texte` | `#04141A` | `#FFFFFF` | `#FFFFFF` |
| Bleu aéro (liens) | `bleu` | `#6DB2FF` | `#0A5BC4` | `#0846A0` |
| Attention (orange) | `attention` | `#FF9F1A` | `#B3480A` | `#9A3A00` |
| Texte sur attention | `attention-texte` | `#1A0F00` | `#FFFFFF` | `#FFFFFF` |
| VFR | `cat-vfr` | `#A6E36B` | `#1A7A33` | `#14602A` |
| MVFR | `cat-mvfr` | `#0A84FF` | `#0A66D6` | `#0846A0` |
| IFR | `cat-ifr` | `#FF453A` | `#D4221B` | `#B8160F` |
| LIFR | `cat-lifr` | `#BF5AF2` | `#9B35C9` | `#7E1FA8` |
| Texte sur catégorie | `cat-texte` | `#0A1220` | `#FFFFFF` | `#FFFFFF` |
| États de donnée (fond / texte) | `ok-…`, `verifier-…`, `panne-…` | voir `skin.css` | voir `skin.css` | voir `skin.css` |

**Rôles** :
- **Turquoise** (`action`) : état actif, bouton principal, onglet actif, interrupteur. Même teinte dans les deux thèmes (cyan en sombre, sarcelle en clair).
- **Bleu aéro** (`bleu`) : liens, information, focus clavier, bouton « Préparer » de la barre.
- **Orange** (`attention`) : alerte et rien d'autre (vent traversier, minimum non respecté, NOTAM). Jamais pour un bouton ordinaire ni pour le logo.
- **Catégories de vol** : convention du site **inchangée** (VFR vert, MVFR bleu, IFR rouge, LIFR violet). Toujours le **mot** dans la pastille, jamais la couleur seule. Le vert VFR du thème clair est `#1A7A33` **dans le nouveau graphisme seulement** (4,5:1 en badge).
- **États de donnée** : ✓ À jour (vert), ! À vérifier (ambre), ✕ En panne (rouge) = symbole **et** mot.

### Contrastes mesurés (WCAG, rapport de luminance)

| Paire | Sombre | Clair | Plein soleil |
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

| Jeton | Taille | Usage |
|---|---|---|
| `--aww-fs-1` | 11 px | légendes courtes, libellés de barre. **Plancher : rien en dessous.** |
| `--aww-fs-2` | 12 px | libellés de tuile, notes |
| `--aww-fs-3` | 13 px | texte secondaire, tableaux, boutons |
| `--aww-fs-4` | 15 px | texte courant |
| `--aww-fs-5` | 18 px | titre de bloc |
| `--aww-fs-6` | 22 px | titre d'écran |
| `--aww-fs-7` | 28 px | chiffre clé (tuile), titre de page |
| `--aww-fs-8` | 34 px | grand chiffre (écran de vol) |

Règles :
- **Aucun texte sous 11 px**, ni dans le HTML, ni dans le SVG, ni dans un canevas.
- Capitales espacées : seulement à **12 px et plus**, au plus `0.04em`. Jamais en 10–11 px.
- Interligne 1,45 pour le texte courant, 1,1 à 1,2 pour les titres et chiffres.
- Chiffres : `B612 Mono` avec `font-variant-numeric: tabular-nums` (classe `.aww-num`). Un champ de saisie fait **16 px** (sinon l'iPhone zoome).
- Repli si la police ne charge pas : `system-ui` / `ui-monospace` (déjà dans `--aww-ff` et `--aww-ff-mono`). Les symboles `≥`, `→`, `▸` ne sont pas dans le sous-ensemble latin des polices : ils s'affichent avec la police du système.

## 5. Espacements, formes, traits

- Échelle : **4 / 8 / 12 / 16 / 24 / 32 px** (`--aww-sp-1` à `-6`).
- Coins **droits** (`--aww-r-0`) ; 2 px au plus (`--aww-r-1`) pour boutons, champs et pastilles. Les icônes d'app sont arrondies par l'OS, pas par nous.
- Traits : 1 px (`--aww-trait`), 2 px en plein soleil. **Double trait de marge** (`.aww-frame`, barre de navigation, bas de feuille) : repère de la carte OACI.
- Cible tactile : **44 px** de haut au moins (`--aww-cible`). Un contrôle plus petit dessine petit mais garde 44 px de zone cliquable.

## 6. Icônes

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

## 8. Écrans : conventions

- **Téléphone (390 px)** : barre du bas à 5 rubriques, feuille du bas, en-tête = loupe qui s'étend + pastille d'état avec l'heure UTC (« ✓ À jour · 14:05Z »).
- **iPad / Mac** : rail à gauche (84 px), champ de recherche visible, barre d'action du résultat en tête de panneau.
- **Résultat d'une préparation** : verdict + synthèse en haut, puis onglets ; sur téléphone, la barre d'action (PDF · Envoyer · Partager · Plus) remplace la barre du bas.
- Détail des écrans : maquettes J3 (à venir, après l'inventaire UX #88).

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

## 10. Règles pour les autres équipes

1. Pas de `#hex` ni de taille de texte nouvelle dans le nouveau code : utiliser les jetons `--aww-…`.
2. Un composant manque ? Ouvre une issue `graphisme` avec le cas d'usage ; ne dessine pas le tien.
3. Un texte nouveau : jamais sous 11 px, contraste 4,5:1 vérifié dans les trois modes.
4. Rien de `redesign/` ne doit changer l'apparence de l'ancien graphisme (test des captures de référence).

## 11. Conditions de l'Audit : état

| Condition | Respectée |
|---|---|
| Aucun texte sous 11 px | oui (plancher `--aww-fs-1`) ; mesuré sur l'échantillon : 0 élément sous 11 px |
| Marque « Aéro Météo », sans point au milieu | oui (logo, charte, échantillon) |
| Deux graisses par police au plus | oui (400 et 700) |
| Pas de capitales espacées à 10–11 px | oui (capitales à 12 px et plus, `0.04em`) |
| Contraste ≥ 4,5:1, y compris le séparateur | oui ; le séparateur « · » a disparu du nom |
| Vert VFR `#1A7A33` seulement dans le nouveau graphisme | oui (défini dans `skin.css` uniquement) |
| Budget propre, poids réel | voir la PR |

## 12. Non vérifié

- Rendu sous Safari / WebKit (WebKit absent du Mac ; seul Chromium a été utilisé). À confirmer par les tests GitHub.
- Intégration dans les vrais écrans : `skin.css` n'habille encore **aucun** sélecteur de l'ancien site ; les composants `.aww-…` sont à utiliser par les nouveaux menus (`shell.js`).
- Lisibilité réelle en plein soleil : à essayer sur un téléphone, par l'utilisateur.
- Calques de carte (vents, NOTAM, espaces) : couleurs encore celles de l'ancien graphisme.
