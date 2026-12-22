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
  - 10 écrans × 2 largeurs × 2 thèmes = 40 images, comparées au pixel près à celles du dernier commit de `main`. Le bruit de rendu de la CI est toléré : au plus 40 pixels, chacun avec un écart d'au plus 8/255. Le plus petit vrai changement mesuré, une couleur décalée d'une unité, touche 86 pixels.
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
