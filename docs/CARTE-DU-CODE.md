# Carte du code — Aéro Météo Webcams Ouest

But : permettre à une session Claude ou Copilot de **trouver le bon endroit sans lire 10 000 lignes**. Les numéros de ligne sont approximatifs (±10, tailles du 28/12/2026) : cherche le nom de la fonction avec `grep -n "function nom"`.
Règles de contribution : voir `docs/TODO-ameliorations.md` (ne pas committer `data/live/*` ni `data/template/log_nav_acb.xlsx`, ne pas lire `config.js`, pas de requête Open-Meteo pendant les tests).

## 1. Fichiers et rôle

| Fichier | Lignes | Rôle |
|---|---|---|
| `map.html` | — | Page unique. Charge les scripts dans cet ordre : `theme.js`, `log.js`, `config.js`, Leaflet + cluster, `data/basemap.js`, `data/sources.js`, `data/france.js`, `map.js`, `extras.js`, puis `extras.js`. La préparation de vol (liste `PREP` d'`extras.js` : `prepavol.js`, puis les `prep-*.js`, ~650 ko) n'est **pas** lue à l'ouverture : `loadPrep` / `AWW_loadPrep` (`extras.js` ~l. 30) la charge au premier clic, puis `prep-docs.js` pose `window.AWW_PREP = true`. `node tests/test_site.js` charge toute la liste dans l'ordre. |
| `index.html` | — | Page d'accueil (redirige vers la carte). |
| `map.js` | ~2230 | **La carte** : couches (METAR, webcams, balises, radar, vigilance, foudre, NOTAM, SUP AIP, espaces, SIV, RTBA, points VFR), fiche d'un terrain, décodage METAR/TAF. Expose `window.AWW` (ligne ~1680). |
| `extras.js` | ~660 | Outils annexes : mesure d'un trajet avec vent, carte jour/nuit (`sunTimes`), `distNm`, `bearing`, écran d'accueil, aide, installation, nouveautés. |
| `prepavol.js` | ~2180 | **La préparation de vol, le cœur** : géométrie, performances, données lues, contournement des zones, formulaire, `run`, calcul des étapes (`compute`). Crée `AWW.prep` (`PV`) et `ETAT` (données lues et dernier calcul, partagés). |
| `prep-meteo.js` | ~340 | Météo le long de la route, confiance des modèles, météo de la journée, TAF en clair. |
| `prep-resultat.js` | ~840 | Route sur la carte, alertes (`alertsOf`), verdict, fiches du résultat, onglets, synthèse, sources. |
| `prep-securite.js` | ~520 | Minima VFR, frontière, givrage, eau, agglomérations, obstacles, zones particulières, SIGMET. |
| `prep-montagne.js` | ~160 | Règles de montagne : hauteur de nuit et altimètre (`ajusteSecu`), parcs et réserves (`parcsDe`, `data/parcs.json` fait par `scripts/parcs.py`), altiports et accès réservés (`ALTIPORTS`, `ACCES`), oxygène, terrains de repli et plané au-dessus du relief (`replis`, `murs`). Alertes : `montagneAlerts`. |
| `prep-vallee.js` | ~150 | Vol en vallée : largeur d'un demi-tour (`demiTour`), place libre dans le relief (`juge`, `vallee`), chemin le plus bas (`chemin`, `valleyRoute`), route de mauvais temps gardée (`gardeBis`), tracé sur la carte (`dessineVallee`). Alertes : `valleeAlerts`. |
| `prep-passage.js` | ~140 | Montagne en vol. Au sol : ce que le mode en vol garde (`montVol`, `descentes`). En vol (`PV.passage`) : relief devant, dernier demi-tour, montée (`juge`, `alerte`), terrains de la vallée (`vallee`), message radio (`message`). Écran : bouton « Relief » de `redesign/envol.js` |
| `prep-reel.js` | ~110 | Conditions réelles en montagne : câbles IGN près de la route (`cables`, `cablesGenants`), NOTAM de montagne (`notamMontagne`), ombre des crêtes (`ombre`), meilleur créneau (`creneau`), balises winds.mobi (`balises`). Alertes : `reelAlerts`. |
| `prep-ou.js` | ~140 | « Où voler ? » et mode entraînement. |
| `prep-complements.js` | ~590 | Altitude optimale, vent traversier, repères, déroutement, centrage, règles, coût, radio, créneaux, heure limite de départ (`limite`), plan B du vol (`deroutements`, avec `jugeTerrain` de `prep-resultat.js`). |
| `prep-suivi.js` | ~310 | Comparaison avec le briefing précédent, rappels, surveillance, historique, partage par lien. |
| `prep-coupes.js` | ~380 | Coupe verticale (relief, espaces, nuages) et GRAMET. Altitude prévue de chaque branche : `ftsEntre`, `altsTxt` (à utiliser dans tout contrôle, jamais `b.f.ft` seul). Utilise `AWW.prep`. |
| `outils-vol.js` | ~160 | Outils partagés, chargés avant `prepavol.js` et par `redesign/carte.js` : fermeture par NOTAM (`isClosure`, `notamAt`, `autrePiste`, `fermetures`), horaires du service (`outsideHours`, `horairesFiche`), prévision des terrains (`adwxHourly`). |
| `redesign/carte.js` | ~190 | Nouveau graphisme : état des zones écrit sur la carte (`etatZone`), prévision terrain par terrain (`AWW_marques`), haut de la fiche d'un terrain (`AWW_fiche`). Panneau : huit couches courantes (`.aww-couches`), le reste sous « Plus de couches », petite bande sur téléphone (`AWW_tiroir`), `AWW_aller(rubrique, carte)`. |
| `redesign/depart.js` | ~140 | Écran « Je pars » : recalcul, changements depuis la préparation (`avis`, `tri`), contrôle « Prêt sans réseau » (`lignes`, `etatCopies`). Lu au premier appui. |
| `redesign/veille.js`, `connector/veille.js` | ~45, ~100 | « Me prévenir, même site fermé » : inscription du vol, puis contrôle toutes les 30 min sur Cloudflare (Cron Trigger, KV) et notification (réception dans `sw.js`). Tests : `connector/test.mjs`. |
| `redesign/guide.html` | ~190 | Guide du site, lu chapitre par chapitre par `redesign/aide.js`. Images dans `redesign/guide/`, refaites par `node tests/guide_captures.mjs <site> <dossier>` (météo simulée). `guide.html` y renvoie (vieux liens). |
| `redesign/guide/*.pdf` | | Livret de démarrage et guide complet, proposés dans Aide (« Guides à emporter »). Refaits par `tests/guide_pdf.mjs`, avec les textes de `tests/guide_pdf/` et les chapitres de `redesign/guide.html`. Nombre de pages et poids : constante `PDF` de `redesign/aide.js`, vérifiée par `tests/test_site.js`. |
| `redesign/guide/videos/` | | Une vidéo muette par tuto (même nom que dans `TUTOS`), refaite par `tests/guide_tutos.mjs`. Ni les PDF ni les vidéos ne sont gardés hors ligne (`sw.js`). |
| `prep-envol.js` | ~270 | Mode en vol : ancien affichage (`flightMode`) et calculs purs du nouveau (`AWW.prep.envol` : `volRoute`, `branche`, `estime`, `reste`, `essence`, `espaces`, `devant`, `alerte`). |
| `redesign/accueil.js`, `redesign/accueil.css` | ~140 | Accueil, premier écran (sauf lien reçu ou `aww.debut` = « carte ») : trois questions de première visite (`bienvenue`, tant que `aww.tourDone` est vide), trajet, vol en cours, « À regarder » (`attention`), temps des terrains (`phrase`). Cartes et formulaires : `redesign/moi.css`. Test : `tests/accueil_test.mjs`. |
| `redesign/villes.js`, `redesign/villes.css` | ~40 | Propositions de terrains pendant la frappe (`AWW_kit.villes(champ)`), pour l'accueil et Préparer. |
| `redesign/recherche.js` | ~90 | Recherche unique (Accueil et Carte) : les pages du site par les mots d'un pilote (`PAGES`, `AWW_kit.pages(texte)`). Une nouvelle page s'ajoute à `PAGES`. |
| `redesign/preparer.js` | ~240 | Formulaire « Mon vol » : fil du vol en cinq étapes, aussi dans le résultat et « Je pars » (`AWW_fil`, `conseil`), deux lignes « Avion et chargement » et « Pilote » (`.p-resume`), confirmation du chargement avant le premier calcul (`confirme`, `.p-conf`, test dans `tests/accueil_test.mjs`). |
| `redesign/resultat.js`, `redesign/resultat.css` | ~330 | Résultat : verdict et « quoi faire » (`faire`), un seul classement des alertes (`points`, aussi pour « Je pars »), action en gras de chaque alerte (`ACTIONS`, `action`, `alerteHtml`), quatre chiffres (`cases`), frise, « Tout le détail » replié sur téléphone, « Plus » en cinq lignes (Partager et Me prévenir s'ouvrent), onglets « Avion » et « Terrains et radio ». Le reste du style est dans `skin.css`. |
| `redesign/conseils.js` | ~30 | Un conseil par écran, une seule fois, posé dans la page ; lu par `redesign/carte.js`. Le vol d'exemple est dans `redesign/plus.js` (`exemple`). |
| `redesign/explique.js` | ~45 | « Je ne comprends pas » : familles d'alertes (`F`), sens, quoi faire, où vérifier (`AWW_explique(texte)`). Bouton posé par `alerteHtml` (`resultat.js`). Réglage `aww.aide` = « court » : moins d'explications, mêmes alertes. |
| `redesign/etsi.js`, `redesign/etsi.css` | ~85 | « Et si ? » : deux versions du même vol. La B passe par `buildTrip` avec `ETAT.lastForm` modifié ; `mesure`, `lignes`, `compare` (alertes en plus, différentes, en moins), `limites` (ce que le site ne sait pas faire varier). Aucun calcul de vol ici. Test : `tests/cinq_test.mjs`. |
| `redesign/passager.js`, `redesign/passager.html`, `passager-page.js`, `passager.css` | ~40, ~60 | Page du passager : formulaire du pilote, puis page seule qui lit tout dans la fin du lien (`#v=`, ou `#z=` compressé avec le guide). Rien n'arrive au serveur. |
| `redesign/visite.js`, `passager-visite.js`, `passager-sw.js` | | Guide du passager : `cherche(trip)` (Wikipédia, une demande à la fois), `note`, `court`, `place` (côté, heure), `choix` ; sur la page : liste, lecture, annonce avec le GPS (`vu`, `ou`), copie hors ligne. |
| `redesign/ventvif.js`, `minicarte.js` | | Vent animé : vent publié des terrains (`adwx.json`) moyenné entre eux (`champ`), effet sur la route (`surRoute`). Aucune requête de plus. `AWW_minicarte` : carte des grands écrans. |
| `redesign/possibles.js` | | Carte des possibles : `whereToFly` (avec `choix`), puis retour, nuit, coût et tri (`juge`). |
| `redesign/simu.js` | | Route en fichier pour Flight Simulator 2024 / 2020 (`pln`) et X-Plane (`fms`). |
| `redesign/gene.js` | ~55 | « Ça m'a gêné » : remarque envoyée dans la boîte du groupe (usage `gene`, 90 jours) ou par le partage du téléphone. Bouton posé par `cadre` (`plus.js`) et le résultat. |
| `redesign/bilan.js`, `redesign/bilan.css` | ~75 | Bilan du mois : `note(trip)` à chaque résultat garde les familles d'alertes (`aww.bilanAlertes`), `point` choisit le conseil (`N`). |
| `redesign/atterr.js`, `redesign/atterr.css` | ~150 | Mes atterrissages : `approches(pts, sens)` retrouve finales, posés-décollés et tours de piste dans la trace GPS (altitude calée sur le roulage), `mesures`, `tourDe`, mémoire `aww.atterr` (80 traces, 600 lignes). La 3D et la course : `rejoue` et l'argument `rejeu` de `redesign/tdp.js`. |
| `redesign/portes.js`, `redesign/portes.css` | ~90 | Les portes qui se ferment : `calcule` appelle `PV.versTerrain` (prep-complements.js, le calcul des déroutements) à chaque moment du vol ; `etat` dit ouverte, à vérifier ou fermée ; `moments` liste les fermetures ; `portee` donne le contour du territoire (réserve et nuit). En vol : `PV.envol.portes` (prep-envol.js), affiché par `sorties` (redesign/envol.js). |
| `redesign/premiere.js`, `redesign/premiere.css` | ~45 | La première fois : `pieges` trie les phrases de la VAC (mots-clés). Bouton posé par `neufs` (redesign/resultat.js). |
| `redesign/sialors.js`, `redesign/sialors.css` | ~80 | Tes « si… alors » : store `siAlors` par trajet ; `dues` dit quelles phrases relire, lu par redesign/envol.js (`relit`) et redesign/depart.js. |
| `redesign/oeil.js`, `redesign/oeil.css` | ~75 | Ce que ton œil va croire : `crue`, `arrondi`, `pieges` (pente, largeur, trou noir de redesign/nuit.js), images de piste en perspective. |
| `redesign/decolle.js`, `redesign/decolle.css` | ~100 | La minute après le décollage : `ou` place l'avion à 300, 500 et 1 000 ft, `Q.secours` (redesign/piste3d.js) trouve les champs, vue 3D par `rejeu.lieu` (redesign/tdp.js). |
| `redesign/mesure.js`, `redesign/mesure.css` | ~75 | La webcam qui mesure : `CAMS` (crête et sommets calés à la main sur cinq webcams), `lis` en tire un plafond maximum, jamais une tranche. Une caméra qui bouge est à recaler. |
| `redesign/rdv.js`, `redesign/rdv.css` | ~150 | Les rendez-vous du ciel : `eclipse` (éléments de Bessel de la NASA, `ECL`), `lunes`, `prevus` (mer de nuages, neige ; une demande Open-Meteo par terrain), `discret` pour l'accueil. N'entre jamais dans le verdict. |
| `redesign/perdu.js`, `redesign/perdu.css` | ~110 | Perdu ! : `tire` place l'avion près de la route avec un cap et une vitesse un peu faux, `reperes` lit `data/landmarks.json`, vue par le mode film de `redesign/survol.js`. |
| `redesign/memoire.js`, `redesign/memoire.css` | ~80 | La mémoire du terrain : `resume` lit le store `atterr` (redesign/atterr.js), `face` compare la piste à celle du jour, note dans `adnotes`. Bouton posé par `connu` (redesign/resultat.js). |
| `redesign/cherche.js`, `redesign/cherche.css` | ~170 | Cherche l'erreur : `dossier` invente un vol et fausse une carte, `controle` recalcule tout (une erreur, et une seule), `explique` donne la règle. Aucune donnée réelle. `rappel` redit les familles ratées avec les chiffres du vrai vol (résultat). |
| `redesign/jumeaux.js`, `redesign/jumeaux.css` | ~110 | Les jours qui ressemblent à aujourd'hui : `semblables` cherche dans `data/ciel/<station>.bin` (un octet par heure, `scripts/calendrier.py`), `bilan` donne l'heure de levée. Stations et liste des terrains : `redesign/calendrier.js`. |
| `redesign/remonte.js`, `redesign/remonte.css` | ~100 | Remonter le temps : `tire` choisit un jour dans `data/ciel`, `archive`, `stations`, `compare` et `detail` de `redesign/parti.js` font le reste. Mémoire `aww.remonte`. |
| `redesign/pire.js`, `redesign/pire.css` | ~120 | La panne au pire moment : `serres` trie la trace (hauteur, terrain à portée), `etudie` lit les champs autour de quatre endroits avec `redesign/piste3d.js` (`secours`, `champs`, `besoin`). La 3D : `rejeu.lieu` et `suitLieu` de `redesign/tdp.js`. |
| `redesign/allure.js`, `redesign/allure.css` | ~130 | Mon avion en vrai : `mesure(vol)` (vitesse propre et vent par `retrouve`, montée, roulage, jauges), mémoire `aww.allure` (`C` : écart par avion après trois vols). Le résultat l'affiche avec `plusLent` (`redesign/resultat.js`) sans rien changer au calcul. |
| `redesign/parti.js`, `redesign/parti.css` | ~110 | Et si j'étais parti ? : vol annulé gardé dans `aww.parti` (`note`), stations du trajet (`stations`), METAR réels lus dans l'archive IEM une heure après l'arrivée (`verifie`), jugés par `juge` et `compare`. |
| `redesign/calendrier.js`, `redesign/calendrier.css` | ~60 | Calendrier du ciel : `data/calendrier.json` (mois × heure UTC), fabriqué à la main par `scripts/calendrier.py` une fois par an (environ 2 h de téléchargement). |
| `redesign/blanc.js` (surprise) | | Niveau « Surprise » (`surprise`), panne radio (`JEU.radio`) et feux de la tour (`FEUX`, règlement SERA, appendice 1). |
| `redesign/widget.js`, `redesign/widget-iphone.js` | ~30, ~45 | Widget iPhone : la page qui copie le script, et le script collé dans Scriptable (hors du site, lit `data/live/metar.json`). Testé par `tests/test_site.js`. |
| `redesign/mots.js` | ~35 | Mots techniques expliqués d'un appui (`AWW_mots(zone)`), lu par le résultat. |
| `redesign/envol.js`, `redesign/envol.css` | ~230 | Mode en vol du nouveau graphisme : GPS, écran, espaces refaits quand SUP AIP ou NOTAM arrivent (`espacesAJour`), son, état gardé (`aww.envol`, `aww.envolRoute`). Lu au premier appui sur « En vol » (`AWW_kit.envol`, shell.js). Test : `tests/envol_test.mjs`. |
| `redesign/nuit.js`, `sol.js`, `forme.js`, `airac.js` | | Fiche nuit (`trous`, `eclaire` : trous noirs, image `data/lumieres.png` faite par `scripts/lumieres.py`), test au sol et batterie, « Suis-je en forme ? », VAC modifiées à ce cycle. |
| `redesign/tdp.js` (aussi « Reconnaître le terrain » : paramètre `reco`), `piste3d.js`, `decor3d.js` | | Tour de piste et arrivée en 3D, panne autour du terrain : `piste3d.js` calcule (`deVac` : ce que dit la carte, `trajet` et `choisit` : tracé publié ou type, relief IGN, champs, plané), `tdp.js` affiche, `decor3d.js` dessine (ciel, soleil, photo, avion, arbres, bâtiments, tableau de bord ; aussi pour `survol.js`). Le tracé vient de `scripts/circuits.py` (`data/live/circuits.json`, sinon `data/circuits.json`), le côté est recoupé avec `circuits()` de `collect.py`. |
| `redesign/rex.js` | `map.js` (`rexDe`), `redesign/groupe.js` (`retours`, `retour`) | Retours d'expérience par terrain, privés ou partagés avec le groupe. |
| `redesign/briefing.js` | `redesign/ecoute.js`, `prep-resultat.js` | Texte du briefing parlé : l'essentiel, puis les chapitres. |
| `redesign/sortie.js` | `redesign/boite.js`, `prepavol.js` | Sortie à plusieurs avions : route commune, une ligne par pilote, ordre d'arrivée, dépassements. |
| `redesign/vallee.js` | `prep-vallee.js` (`vallee`, `rejuge`, `chercheBis`) | Vallée et demi-tour : place de chaque côté, dernier demi-tour, montée, route de mauvais temps. |
| `data/cols.json` | `scripts/cols.py` | Cols hors Pyrénées [nom, m, lat, lon], ajoutés à `COLS` par `lisCols` (`prepavol.js`) à la première route de montagne concernée. |
| `data/lta.json` | `scripts/lta.py` | Parties de la LTA en classe E au-dessus des massifs (AIP ENR 1.4 et 2.1.2), lues par `lta` (`prep-montagne.js`) dès 11 500 ft. À refaire si l'AIP change. |
| `redesign/cas.js` | `redesign/examen.js` | « Que fais-tu ici ? » : questions tirées de rapports du BEA, affichées par l'écran de l'examinateur. |
| `redesign/pret.js` | `prep-montagne.js`, `prep-vallee.js` | Prêt pour la montagne : note de difficulté (`note`), équipement (`sac`), fiche après un posé d'urgence. S'ouvre aussi depuis « Moi », sans vol. |
| `redesign/reel.js` | `prep-reel.js`, `redesign/decor3d.js` (soleil) | Conditions réelles : vent mesuré, webcams par étage, soleil et ombre, câbles, NOTAM. |
| `redesign/cables.js` | IGN BD TOPO | Couche de la carte « Câbles et lignes électriques ». |
| `redesign/altitude.js` | `map.js` (case « Relief par rapport à mon altitude ») | Relief rouge ou orange selon l'altitude choisie. |
| `redesign/montagne.js` | `prepavol.js` (`mountainOf`, `creteHeures`, `reliefFin`, `COLS`) | Vol en montagne : coupe, vent et nuages heure par heure, cols. |
| `redesign/ciel3d.js`, `film.js` | `survol.js`, `decor3d.js`, `prep-meteo.js` (`wxAt`) | `ciel3d.js` : ciel prévu du survol (`points`, `heures`, `bilan` : route dans les nuages ; `dessinateur` : couche de nuages, pluie). `film.js` : vidéo de la trace GPS (`prepare`), par la porte `{ film }` d'`AWW_survol`. |
| `redesign/survol.js`, `relief.js`, `relief-worker.js`, `blanc.js`, `examen.js`, `ecoute.js`, `voix.js` | | « Répéter ce vol » : relief 3D (`place` : nom de chaque espace sans recouvrement), reconnaissance, vol à blanc, examinateur, briefing lu. `voix.js` : `suite` = phrases du copilote en vol (appelée par `copilote` d'`envol.js`). |
| `redesign/trafic.js`, `connector/trafic.js`, `ogn.js`, `alertes.js`, `etat.js`, `volable.js`, `boite.js`, `suivi.js`, `panne.js` | | Service Cloudflare et ses écrans : avions reçus (ADS-B, FLARM), alertes site fermé, état des services, créneau volable, boîtes chiffrées, suivi d'un proche, pannes. Redéployé à la main (`wrangler deploy`). |
| `prep-docs.js` | ~1130 | Documents : log Excel (modèle ACB), briefing PDF, carte de navigation, GPX, plan de vol FPL. |
| `carnet.js`, `supabase-config.js` | ~150 | Carnet de vol **en ligne** (Supabase, pilotes invités) : bouton « Mon carnet » visible seulement si `supabase-config.js` est rempli ; `carnet.js` et `lib/supabase/` chargés au clic (`loadCarnet`, extras.js). Base : `supabase/migrations/`, tests `tests/test_supabase_rls.sh` et `tests/carnet_browser_test.mjs`, mise en place `docs/SUPABASE.md`. |
| `log.js` | ~170 | Journal de fonctionnement, bandeau de chargement, bandeau de plantage, `AWW_plein` (enregistrement refusé), `omWeight` (poids des requêtes Open-Meteo). |
| `theme.js` | ~30 | Thème clair/sombre (appliqué avant le reste) ; graphisme unique (fichiers `redesign/`, l'ancien est retiré depuis la v115) ; `AWW_col` : couleurs du JS reprises du nouveau graphisme s'il les définit. |
| `config.js` | 11 | Réglages locaux (**ne pas lire**). |
| `sw.js` | ~80 | Service worker : coquille hors ligne + fichiers `data/live` (liste `LIVE`). `VERSION` remplacée à la publication. |
| `background.js`, `manifest.json` | — | Extension Chrome : un clic ouvre `map.html`. |
| `app.webmanifest` | — | Installation en application (PWA). |
| `data/sources.js` | ~1030 | Sources fixes : aérodromes (`APTS`), webcams, observations, balises (`SOURCES`). |
| `data/aircraft.js` | ~170 | Avions du club : tables de performances (`TYPES`, ex. `R3000-180`, `DR401-CDI`), masse et centrage. |
| `mes-avions.js` | ~140 | « Mon avion » : contrôle la saisie du pilote (`fiche`), la garde sur l'appareil (`aww.prep2.avions`) et l'ajoute aux avions du club (`applique`). Formulaire : `redesign/avion.js`. |
| `data/france.js`, `basemap.js` | — | Contours des départements, fond de carte (une ligne chacun, ne pas éditer à la main). |
| `data/*.json` | — | `contacts.json` (contacts saisis à la main), `fees.json`, `landmarks.json`, `vfr_points.json`, `pistes.json` (bouts et profil en long des pistes, refait à la main par `scripts/pistes.py`), `circuits.json` (tours de piste, zones à éviter et départs lus sur les VAC par `scripts/circuits.py` ; relu à chaque cycle AIRAC par la collecte). |
| `data/live/*` | — | **Générés** par `collect.py` (ne jamais committer). Voir §2. |
| `data/template/` | — | Modèle Excel du log + `log_meta.json` (cellules à remplir). |
| `scripts/collect.py` | ~1870 | Collecte des données en direct (§2). |
| `scripts/health.py` | 31 | Échoue si `status.json` montre des données trop vieilles (mail GitHub). |
| `scripts/make_template.py` | ~80 | Prépare le modèle Excel (retire l'e-mail, produit `log_meta.json`). |
| `scripts/gazetteer.json` | — | Noms de lieux pour géolocaliser les SUP AIP. |
| `connector/` | — | Serveur MCP (`worker.js`, Cloudflare Worker) : METAR/TAF, NOTAM, SIGMET, fiche terrain, route. Test : `node connector/test.mjs`. |
| `claude-app/` | — | App Claude pour Mac : `build.py` fabrique `site-app.html` depuis `map.html` ; `bridge.js` fait passer le réseau par curl. |
| `.github/workflows/` | — | `pages.yml` (collecte + tests + publication, toutes les 15 min) et `tests.yml` (tests sur les pull requests). |

## 2. Flux des données : `collect.py` → page

```
GitHub Actions (pages.yml, cron :04 :19 :34 :49 ; collecte complète à 3 h 07 UTC)
  └─ node tests/test_site.js  (+ connecteur, pont, ESLint, node --check)   ← bloque la publication si échec
  └─ python3 scripts/collect.py [fast]
        __main__ (fin du fichier, ~l. 1615) appelle, selon le mode :
        collect_metar_taf (~145)  → metar.json, taf.json, sigmet   (aviationweather.gov)
        collect_notam (~245)      → notam.json, notam_ad.json      (SOFIA/SIA)
        collect_supaip (~331)     → supaip.json                    (SIA, géolocalisé par titre)
        collect_aip (~948)        → vac.json, zones.json, airspaces.json (cartes VAC, OpenAIR, SIV)  [lent]
        collect_special (~1068)   → special.json                   (zones STAC)                      [lent]
        collect_cams (~1105)      → cams_status.json                                                  [lent]
        collect_fees / collect_pratique / collect_osm → fees, escale.json, osm_near.json
        collect_vigilance (~1373), collect_fires (~1571), collect_adwx (~1542, prévision par terrain)
        write_status (~1587)      → status.json (état de chaque fichier ; lu par health.py et la page)
  └─ copie vers le site publié (GitHub Pages)
```
- Mode `fast` (toutes les 15 min) : reprend les fichiers lents (`SLOW_FILES`) de la version publiée via `keep()`/`fallback()`.
- Si une source échoue : `fallback(name)` reprend la dernière version publiée (`FALLBACK_URL`). `suspect()` + `MIN_ITEMS` détectent un fichier anormalement vide.
- Côté page : `getLive(nom)` (map.js ~334) lit `data/live/<nom>`, `getJSON` (~323) lit les autres. Les METAR/TAF arrivent par `loadMetarTaf` (~396) → `parseMetar` (~350) → dictionnaires `metars` / `tafs` → `showAerodrome` (~807). L'état de fraîcheur vient de `loadSourceStatus` (~1767) / `staleSources`.
- Hors ligne : `sw.js` met en cache la coquille et `LIVE`.
- Seules requêtes directes du navigateur vers un tiers : Open-Meteo (prévisions : `omFetch` prepavol ~464, `windsAloft` ~572, `surfaceForecast` ~598, GRAMET), met.no, OSM/Overpass, tuiles. **Ne jamais les lancer depuis un test ou une séance automatique** (le faux `fetch` de `test_site.js` ne répond jamais).

## 3. Où trouver quoi (fonctions principales)

### map.js
| Sujet | Fonctions (ligne ~) |
|---|---|
| Fond de carte, infobulles | `setBase` 94, `tipHtml` 168, `pickNear` 191 |
| Aérodromes | `drawAerodromes` 297, `aptIcon` 283 |
| METAR / TAF | `parseMetar` 350, `loadMetarTaf` 396, `decodeMetar` 571, `tafPlain` 615, `tafHours` 648 (grille 24 h), `tafBarHtml` 698 |
| Distance | `distKm` 565 |
| Minimums des favoris | `minimaCheck` 780, `minsHtml` 798, `favAlerts` ~930 |
| Fiche d'un terrain | `showAerodrome` 807, `rwyDiagram` 899, `rwyWindHtml` 911, `freqHtml` 722, `sunHtml` 740, `nowTiles` 749 |
| NOTAM / SUP | `drawNotam` 1307, `drawSup` 1338, `notamHtml` 1094, `loadNotamSup` 1388 |
| Espaces aériens | `drawAirLayers` 1455, `aspVolumes` 1544, `rtbaToday` 1437, `showStack` 1586, `showSection` 1612 |
| Escale / pratique | `loadEscale` 1139, `escaleHtml` 1146, `pprHtml` 1218 |
| Temps réel | `loadRadar` 471, `loadVig` 506, `setFoudre` 530, `loadPiouPiou` 446 |
| API pour les autres scripts | `window.AWW = {…}` ~1680 |

### Préparation de vol (`prepavol.js` et `prep-*.js`)
Découpée le 26/12/2026 : les numéros de ligne ci-dessous datent d'avant, cherche avec `grep -n "function nom" prep*.js`. Règle : une fonction d'un autre fichier `prep-*.js` s'appelle par `PV.nom(…)`, au moment de l'appel ; les outils du cœur sont repris en tête de fichier ; une donnée modifiable partagée vit dans `ETAT`.
| Sujet | Fonctions (ligne ~) |
|---|---|
| Géométrie | `destPt` 34, `segDist` 52, `routeDist` 53, `properX` 63, `inPolyXY` 67 (réutilise `distNm`, `bearing` d'`extras.js`) |
| Performances | `perfDist` 79, `climbExtra` 100, `windTriangle` ~3420, `legMinutes` ~3425, `massBalance` 1768 |
| TAF et horaires | `tafAt` 141, `metarAt` (METAR jugé comme un TAF, vol dans les 2 h), `hoursCheck` 257, `outsideHours` 270, `frHolidays` 197 |
| Carburant / FPL | `fuelAt` 294, `nextFuel` 356, `fuelAvail` 373, `fplFields` 330 |
| Météo prévue | `adwxHourly` 496, `metnoHourly` 545, `windsAloft` 572, `surfaceForecast` 598 |
| Route et zones | `avoidRoute` 693 (contournement P/RTBA), `rtbaActivations` 646, `zoneStatus` 668 (horaires AIP : `horairesZone`, `horaireTouche`), `supTouche` (ZRT autour de minuit) ; `valleyRoute` est dans `prep-vallee.js` |
| Formulaire et calcul | `openForm` 864, `readForm` 1096, `buildTrip` 1193, `run` 1246, **`compute` 1817** (calcul central de l'étape), `drawRoute` 2307 |
| Synthèse | `alertsOf` 2378, `verdict` 2716, `oneLine` 2731, `safetyAlerts` 3154, `whatIf` 2756 |
| Risques | `waveRisk` 2263, `carbIce` 2864, `sigmetAlerts` 3283, `vfrMinima` 2812, `borderAlerts` 2853, `glideGaps` 2997 |
| Où voler ? | `whereToFly` 3340, `whereScore` 3324, `whereMinima` 3331 |
| Altitudes | `semiCircular` ~3435, `optimalAltitudes` ~3515, `altitudeCompare` ~3451 |
| Enregistrement et suivi | `snapshotSave` 1633, `watchTick` 1691, `exportIcs` 1749 |

Flux d'une préparation : `openForm` → `readForm` → `run` → `buildTrip` (étapes) → `compute` (route, météo, perfs, carburant, alertes) → `tripHtml` / `drawTrip` ; documents via `prep-docs.js`.
`AWW.prep` (défini dans `prepavol.js`) expose les outils partagés à `prep-coupes.js`, `prep-envol.js` et `prep-docs.js`.

## 4. Tests : où sont les `console.assert`

- **Tous les `console.assert` sont dans le code de production, juste sous la fonction testée** (pas de fichier de tests séparé) : `prepavol.js` ~80, `map.js` ~22, `extras.js` 2, `log.js` 1, `prep-coupes.js` 1, `prep-envol.js` 1.
- `node tests/test_site.js` charge tous les scripts de `map.html` dans un faux navigateur (Node, sans dépendance), exécute chaque assert et affiche « console.assert exécutés : N ». Échoue si un script plante au chargement ou si un assert est faux. (112 le 16/12/2026.)
- **Piège** : un assert au chargement ne doit pas utiliser une `const` définie plus bas dans le même fichier (zone morte temporelle → plantage du test).
- Autres tests : `node connector/test.mjs` (protocole MCP), `node tests/app_bridge_test.mjs` (pont de l'app Claude, nécessite curl), `tests/browser_test.mjs` (vrais navigateurs, lancé seulement par `pages.yml`).
- Syntaxe : `for f in *.js data/*.js; do node --check "$f"; done` ; Python : `python3 -m py_compile scripts/*.py`.
- ESLint (règles `no-undef`, `no-unused-vars`) :
  `cd tests && npm i --silent --ignore-scripts --no-save --no-package-lock eslint@9.39.5 globals@16.5.0` puis
  `tests/node_modules/.bin/eslint -c tests/eslint.config.mjs *.js data/*.js`.
- Avant tout commit : `node tests/test_site.js` et ESLint doivent passer. Sur une PR, le workflow « Tests » (`tests.yml`) refait les mêmes contrôles.

## 5. Recettes rapides

- **Ajouter une logique pure** : écrire la fonction, puis un `console.assert(…, 'nom')` juste dessous, avec des valeurs calculables à la main.
- **Distances déclarées des pistes** : `distances()` / `lire_distances()` (`collect.py`, avec `pdftotext`) → `vac.json` et `escale.json`, champ `dist` = `[piste, QFU, longueur, TODA, ASDA, LDA, herbe]` ; lues par `pisteDe` et `pisteMax` (`prepavol.js`).
- **Nouvelle donnée en direct** : fonction `collect_xxx` dans `collect.py` + entrée dans `FAST`/le `__main__` + `save('xxx.json', …)` ; ajouter le nom à `LIVE` dans `sw.js` ; lecture côté page avec `getLive('xxx.json')`.
- **Nouvelle couche de carte** : case `data-layer` dans `map.html` ; le test de chargement les coche toutes.
- **Modifier la fiche terrain** : `showAerodrome` (map.js ~807) ; ne pas toucher `minsHtml` sans coordination (une autre séance peut y travailler).
- **Valeur aéronautique inconnue** : ne jamais l'inventer, écrire « à vérifier ».
