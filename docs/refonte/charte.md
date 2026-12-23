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

## 9. Performance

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
