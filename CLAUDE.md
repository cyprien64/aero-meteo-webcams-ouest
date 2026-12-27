# Aéro Météo : règles communes à toutes les conversations

Site statique (Leaflet, JS sans framework) qui aide un pilote privé VFR à préparer son vol. Il affiche une carte avec les webcams, les METAR et TAF, les NOTAM, les SUP AIP et les zones, plus une préparation de vol complète : route, météo, carburant, masse et centrage, documents.
- Site : https://cyprien64.github.io/aero-meteo-webcams-ouest
- Dépôt : `cyprien64/aero-meteo-webcams-ouest`
- Publication : un robot GitHub (`pages.yml`) collecte les données toutes les 15 min, lance les tests et publie.

Plusieurs conversations Claude travaillent sur ce dépôt **en équipe** (voir « L'équipe »). Lis ce fichier en entier avant ta première tâche.

## Ce qu'il faut lire, et quand

| Besoin | Où |
|---|---|
| Savoir où se trouve une fonction | `docs/CARTE-DU-CODE.md`, puis `grep -n "function nom"`. Ne lis pas un gros fichier en entier. |
| Fonctionnement général, publication | `README.md` |
| Ce qui est en cours chez les autres | `gh issue list` et `gh pr list` (voir « Travailler ensemble ») |
| Priorités du moment | l'issue épinglée « Tableau de bord » (label `pilotage`) |
| Faits appris par les sessions précédentes (tests navigateur, Worker, app Claude) | la mémoire automatique, chargée d'office pour les conversations locales |
| Domaine pointu | sous-agents du dossier parent `.claude/agents/` : `prepa-vol`, `prepa-docs`, `webcams-carte`, `webcams-donnees`, `webcams-ajout` |

Si tu ajoutes, déplaces ou renommes une fonction importante, mets à jour `docs/CARTE-DU-CODE.md` dans la même PR.

## Règles absolues

- Réponds en français simple et court. Les textes de l'interface sont aussi en français simple.
- **Ne jamais inventer** une donnée aéronautique (fréquence, piste, performance, contact, horaire). Si tu n'as pas de source, écris « à vérifier ».
- Ne lis pas `config.js` et ne fais pas de grep dessus.
- Ne committe jamais `data/live/*` ni `data/template/log_nav_acb.xlsx`.
- Pendant les tests, aucune requête vers Open-Meteo : utilise la météo simulée (réponse 429).
- Toute logique JS non triviale reçoit un `console.assert` pur (texte en entrée, texte en sortie). Aucun assert au chargement ne doit utiliser une `const` définie plus bas, sinon tout le module tombe (TDZ).
- Ne demande jamais de mot de passe, de clé ou de jeton. Ne crée aucun compte. N'envoie pas l'e-mail de l'utilisateur à un service extérieur.
- Pour le Worker Cloudflare (`connector/`), reste sur le plan gratuit. C'est l'utilisateur qui le redéploie lui-même avec `wrangler`.
- Ne mets pas de numéro de version dans ton code et ne modifie pas `NEWS` dans `extras.js` : c'est le rôle du Pilotage. `VERSION` de `sw.js` est calculée à la publication.

## Commandes

- Git : `/Library/Developer/CommandLineTools/usr/bin/git`.
- Commit : `git -c user.email=322521137+cyprien64@users.noreply.github.com -c user.name=cyprien64 commit`. Le message se termine par la ligne `Co-Authored-By` demandée par l'app.
- GitHub : `gh -R cyprien64/aero-meteo-webcams-ouest …`.
- **Ne travaille jamais directement dans le dossier `extension-webcams-ouest/`** : les conversations le partagent, il reste sur `main`. Crée ton propre worktree :
  `git -C extension-webcams-ouest fetch -q origin && git -C extension-webcams-ouest worktree add <ton scratchpad>/wt/<sujet> -b <équipe>/<sujet> origin/main`
- Tests, les mêmes que la CI (`.github/workflows/tests.yml`) :
  - `node tests/test_site.js`
  - `tests/node_modules/.bin/eslint -c tests/eslint.config.mjs *.js data/*.js`
  - `for f in *.js data/*.js; do node --check "$f"; done`
  - `node tests/size_budget.mjs`
  - `node connector/test.mjs`
  - `node tests/app_bridge_test.mjs`
  - `python3 -m py_compile scripts/*.py && python3 tests/test_collect.py && python3 tests/test_health.py`
  - Tests navigateur (`tests/browser_test.mjs`, `tests/browser_fonctions.mjs`) : sur le Mac, il faut donner le Chromium à la main. Voir la mémoire « Tests navigateur en local ».
- Recherche web et questions générales : passe d'abord par Gemini (`~/.local/bin/agy`), comme le dit le CLAUDE.md global.
- Après une modification de code, lance une seule fois `~/.local/bin/relire-gemini <fichiers>`.

## L'équipe

Chaque conversation a un domaine. Elle ne modifie pas le domaine d'une autre : elle lui ouvre une issue avec son label.

| Conversation (label) | Mission | À elle | Ne fait pas |
|---|---|---|---|
| **Pilotage** (`pilotage`) | Priorités, ordre et fusion des PR (seulement après le oui de l'utilisateur), `NEWS` et numéro de version, arbitrage quand deux conversations veulent le même fichier, tenue du Tableau de bord | `NEWS` (`extras.js`), ce fichier | Pas de gros développement |
| **Technique** (`technique`) | Bugs, fiabilité, données et calculs (METAR/TAF, NOTAM, performances, masse et centrage, carburant), collecte, CI, hors ligne, vitesse, connecteur Claude, tests | `scripts/`, `.github/`, `connector/`, `sw.js`, `tests/`, `claude-app/`, `supabase/`, `data/*.js`, la logique de `map.js`, `prepavol.js`, `prep-*.js` | Pas de choix de couleurs ni de textes d'interface sans l'UX |
| **Audit** (`audit`) | Vérifie tout le site et les PR des autres : bugs, sécurité, données fausses, cas limites, régressions, site en ligne. Transforme chaque problème en issue précise pour la bonne conversation. Relit les PR avant fusion. | les issues, les commentaires de PR | **Ne modifie jamais le code** |
| **Expérience utilisateur** (`ux`) | Le parcours du pilote : ce qu'il cherche, dans quel ordre, en combien de clics, sur téléphone comme sur ordinateur. Textes et aide dans le site, formulaires, accessibilité, navigation. | `map.html`, les textes et l'organisation des panneaux dans le JS | Pas de logique de calcul, pas de couleurs ni de style, pas le guide |
| **Guide** (`guide`) | Le guide d'utilisation illustré, pour les pilotes qui débutent : à jour après chaque changement important, clair, précis, sans jargon inutile, avec des captures qui correspondent au site en ligne. Ne décrit que ce qui existe vraiment sur `main`. | `redesign/guide.html`, `redesign/guide/` (captures, vidéos, PDF) | Ne modifie pas le site lui-même : un défaut vu en faisant les captures devient une issue pour l'équipe concernée |
| **Graphisme** (`graphisme`) | L'aspect visuel : couleurs, typographie, icônes, espacements, thème clair/sombre, style des couches de la carte, cohérence d'un écran à l'autre | `map.css`, `theme.js`, `icons/`, les styles de couches dans `map.js` | Pas de textes, pas de logique |

## Travailler ensemble

1. **Au début de chaque tâche**, regarde où en sont les autres. C'est peu coûteux :
   `gh -R cyprien64/aero-meteo-webcams-ouest issue list --limit 30` et `gh -R cyprien64/aero-meteo-webcams-ouest pr list`, puis lis le Tableau de bord.
2. **Prendre un sujet** : il faut une issue avec le label de ton équipe. Crée-la si besoin. Ajoute le label `en-cours` et commente « Pris par <équipe> ». Ne prends jamais une issue `en-cours` d'une autre conversation.
3. **Avant de modifier un fichier partagé** (`map.js`, `prepavol.js`, `map.css`, `extras.js`, `prep-*.js`), vérifie qu'aucune PR ouverte ne touche la même fonction : `gh pr diff <n> --name-only`. Si c'est le cas, préviens l'autre conversation (point 6) au lieu de foncer.
4. **Une branche et une PR par issue.** Garde les PR petites. Avant d'envoyer : `git merge origin/main`, puis lance les tests. Dans la description, mets :
   - `Closes #<n>` ;
   - ce qui a été vérifié ;
   - une ligne `Nouveauté : …` en français simple, pour le Pilotage ;
   - une ligne `Guide : …` qui dit ce qui change pour le pilote dans le guide d'utilisation, ou `Guide : rien`.
   
   Ne fusionne jamais toi-même.
5. **Quelque chose qui concerne une autre équipe** : ouvre une issue avec son label. Mets un cas concret, le fichier et la ligne, et la correction proposée. Ne corrige pas à sa place.
6. **Message direct**, seulement si c'est urgent ou si ça bloque (par exemple : « je change la signature de `parseMetar` ») : `SendMessage` avec l'identifiant de la conversation. L'annuaire est dans le `CLAUDE.md` du dossier parent. Relis-le au moment d'écrire, il peut avoir changé.
7. **En fin de tâche** : commente l'issue en 3 lignes au plus (fait, vérifié, reste à faire). Dis-le à l'utilisateur en une ou deux lignes.
8. **Après chaque fusion**, le Pilotage envoie au Guide la liste des PR fusionnées et leurs lignes `Guide :`. Le Guide regroupe ces changements dans une seule PR de mise à jour du guide. Les petits détails ne changent pas le guide : seulement ce qu'un pilote voit ou fait autrement.
9. **Économie** : ne relis pas ce que la carte du code ou une issue te donne déjà. Préfère `grep` et des lectures ciblées.
