# Refonte : revenir à l'ancien graphisme

L'ancien graphisme (LEGACY) est celui **par défaut**. Le nouveau (REDESIGN) ne s'affiche que si on le demande. Issue #80.

## Comment le site choisit

`theme.js`, chargé en premier, lit le choix dans cet ordre :

1. l'adresse : `?skin=redesign` ou `?skin=legacy` ;
2. sinon le dernier choix fait sur cet appareil (`localStorage`, clé `aww.skin`) ;
3. sinon l'ancien graphisme.

Il pose `html[data-skin]`. En `redesign`, il charge `redesign/skin.css` et `redesign/shell.js`. En `legacy`, rien de `redesign/` n'est chargé.

Les couleurs dessinées par le JavaScript passent par `AWW_col('--aww-…', couleur d'origine)` :

- calques de la carte ;
- coupes ;
- couleurs des espaces.

Seul `redesign/skin.css` définit ces variables. En ancien graphisme, la couleur d'origine reste donc utilisée telle quelle.

## Revenir en arrière

| Situation | Que faire | Effet |
|---|---|---|
| Un pilote veut l'ancien graphisme | Ouvrir le site avec `?skin=legacy`, par exemple `…/map.html?skin=legacy` | Ancien look et anciens menus, retenus sur cet appareil |
| Le nouveau graphisme est cassé sur la branche `redesign` | Annuler la PR fautive : `git revert -m 1 <commit de fusion>` sur `redesign` | L'ancien graphisme n'est pas touché : il reste par défaut |
| Toute la refonte doit partir de `main` (après sa mise en ligne) | `git revert -m 1 <commit de fusion de redesign dans main>`, puis laisser `pages.yml` publier | Site publié identique à avant la refonte. Les appareils qui avaient `aww.skin=redesign` retombent sur l'ancien graphisme, car `redesign/` n'existe plus |

Rien n'est supprimé dans les fichiers de l'ancien graphisme. Ainsi, aucune donnée de l'utilisateur n'est perdue au retour : réglages, carnet, vols enregistrés.

## Comment c'est vérifié

- **Test `legacy-captures`** dans `tests.yml`. Il tourne sur chaque PR vers `redesign`.
  - 10 écrans × 2 largeurs × 2 thèmes = 40 images, comparées au pixel près, sans tolérance, à celles du dernier commit de `main`. Une série `main2` photographie `main` une seconde fois : un écart y signale un rendu instable, pas un changement de graphisme.
  - Les écrans : carte avec toutes les couches, formulaire, résultat, coupe de la route, Météo des terrains, Données, Où voler ?, fiche LFBP avec rose et frise TAF, coupe A → B de la carte.
  - Trois séries sont comparées :
    - la branche sans paramètre ;
    - `?skin=legacy` ;
    - **`retour?skin=legacy`** : l'appareil avait le nouveau graphisme enregistré, et `?skin=legacy` ramène l'ancien.
- **Le test sait échouer**, essayé le 22/12/2026 :
  - une couleur de `map.css` changée d'une unité (`#8b9cb0` → `#8b9cb1`) fait échouer 11 images ;
  - une couleur en dur de `map.js` ou de `prep-coupes.js` changée d'une unité fait échouer les 8 images des coupes.
- **En local**, après avoir copié le site de référence et celui de la branche :

```bash
CHROMIUM_PATH=<chrome-headless-shell> node tests/legacy_captures.mjs captures ref=<site de main> branche=_site 'legacy=_site?skin=legacy' 'retour=_site?skin=legacy'
```

- **Annulation essayée** le 22/12/2026, sur une copie à part du dépôt :
  - fusion de `technique/refonte-bascule` dans `redesign`, puis `git revert -m 1` de cette fusion ;
  - résultat : dépôt identique à `redesign` (`git diff` vide), `redesign/` retiré, et `node tests/test_site.js` passe.

## Limites connues

- Dans l'app Claude (`claude-app/`), les styles sont lus après coup par `bridge.js`. Une couleur dessinée par le JavaScript avant la fin de cette lecture garde la couleur d'origine jusqu'au prochain dessin.
- `AWW_col` relit les variables à chaque changement de thème. Un calque déjà dessiné ne change de couleur qu'au prochain dessin.

## Après une annulation sur `main` : resynchroniser sans rien perdre

**Le piège.** Après `git revert -m 1` de la fusion de `redesign` dans `main`, `main` contient un commit qui **supprime** la refonte : documents, polices, logo, icônes, `redesign/`. Si l'on fusionne ensuite `main` dans `redesign` tel quel :
- Git applique cette suppression à `redesign` : 21 fichiers effacés sans avertissement ;
- il laisse aussi des conflits, sur `tests.yml`, `prep-coupes.js`, `retour-arriere.md`, `redesign/shell.js`, `redesign/skin.css` et `tests/legacy_captures.mjs`.

Une nouvelle fusion de `redesign` vers `main` ne ramène pas ces fichiers : pour Git, leur suppression est déjà « faite ».

**La règle.** Avant toute synchronisation, il faut annuler l'annulation (« revert du revert »). `R` désigne le commit d'annulation fait sur `main`. Deux façons de faire, selon ce que décide l'utilisateur :

| Choix | Marche à suivre | Effet |
|---|---|---|
| `main` doit rester **sans** la refonte | Créer une branche de synchronisation depuis `main` et y faire `git revert R`. Fusionner cette branche (pas `main`) dans `redesign` | `redesign` reçoit les nouveautés de `main` et garde tous ses fichiers. `main` reste annulé. La prochaine fusion de `redesign` vers `main` ramènera la refonte |
| La refonte peut **revenir** dans `main` (l'ancien graphisme reste celui par défaut) | Sur `main`, `git revert R`, puis fusionner `main` dans `redesign` comme d'habitude | `main` contient de nouveau `redesign/`. La synchronisation se fait sans conflit |

Ne jamais fusionner `main` directement dans `redesign` tant que `R` n'a pas été annulé de l'une de ces deux façons.

**Vérifié le 22/12/2026 sur une copie jetable du dépôt.** Avec `R` = annulation de la fusion #99 (`fc3cc2c`) :

| Cas | Documents, polices, `redesign/skin.css` | Conflits |
|---|---|---|
| Fusion directe | Polices effacées, 21 fichiers supprimés | 6 |
| Première façon | Tout présent dans `redesign` ; `main` reste sans la refonte ; la fusion suivante vers `main` ramène tout | 0 |
| Seconde façon | Tout présent dans `main` et dans `redesign` | 0 |

Dans les deux bons cas, `redesign` ne diffère de son état d'avant que par les nouveautés de `main` (v107).
