# Connecteur Claude « Aéro Météo »

Petit serveur MCP (Model Context Protocol) qui donne à Claude les données publiques du site :
METAR / TAF, NOTAM d'aérodrome, SIGMET, fiche terrain (VAC), résumé de route, fraîcheur des données.
Lecture seule, sans compte ni clé : il lit les fichiers publiés sur GitHub Pages.

Exemples de questions dans Claude, une fois le connecteur ajouté :
- « METAR et TAF de Pau et Biarritz ? »
- « Y a-t-il des NOTAM de fermeture à LFBZ ? »
- « Résume-moi Pau → Biarritz demain 13 h UTC : météo, NOTAM, SIGMET. »
- « Fiche de l'aérodrome de Dax : fréquences, carburant, contact. »

Outil d'aide : il ne remplace pas SOFIA-Briefing, le SIA, aviation.meteo.fr ni les VAC officielles.

## Mise en ligne (une fois, gratuit)

Hébergement : Cloudflare Workers, offre gratuite (100 000 requêtes par jour).

1. Créer un compte gratuit sur cloudflare.com (à faire soi-même).
2. Dans un terminal, dans ce dossier `connector` :

   ```bash
   npx wrangler@4.165.0 login
   ```

   (ouvre le navigateur pour autoriser wrangler sur le compte Cloudflare)

   ```bash
   npx wrangler@4.165.0 deploy
   ```

   L'adresse du connecteur s'affiche à la fin, du type `https://aero-meteo-mcp.<votre-nom>.workers.dev`.
   Déployé le 17/12/2026 : `https://aero-meteo-mcp.aero-meteo-ouest.workers.dev` (offre gratuite : au-delà du quota d'IA du jour, `/explain` répond par une erreur, rien n'est facturé).
3. Dans Claude (claude.ai ou l'app) : **Réglages > Connecteurs > Ajouter un connecteur personnalisé**,
   nom « Aéro Météo », adresse ci-dessus. Pas d'authentification.

Après une modification de `worker.js` : relancer `npx wrangler@4.165.0 deploy`.

## Vérifier

```bash
node connector/test.mjs
```

(données d'exemple, sans réseau ; lancé aussi à chaque publication du site)

```bash
LIVE=1 node connector/test.mjs
```

(mêmes outils sur les vraies données du site, pour voir les réponses)

## Relais METAR / TAF du site (route `/metar`, gratuit)

`GET /metar?ids=LFBP,LFBZ` renvoie `{"metar": "...", "taf": "...", "at": "..."}` : les textes bruts de MET Norway
(`api.met.no/weatherapi/tafmetar/1.0`), demandés par le Worker avec un User-Agent qui identifie le site, comme le demandent
les conditions d'utilisation de MET Norway. Les réponses sont gardées 5 min en mémoire : tous les visiteurs partagent les mêmes appels.
Codes acceptés : LF.. et LE.. seulement, 300 au plus (sinon 400). met.no en panne ou METAR vide : 502 JSON, rien n'est gardé ;
TAF seul en panne : METAR renvoyés, gardés 1 min. Au plus 60 appels à met.no par heure et par IP (réponses gardées non comptées), sinon 429.

La carte demande d'abord ce relais (toutes les 5 min, une requête par visiteur ouvert) ; s'il ne répond pas
(route pas encore déployée, Worker en panne), elle appelle met.no directement, comme avant.
Après la fusion de cette route : **relancer `npx wrangler@4.165.0 deploy`** dans `connector`, sinon le site reste en appel direct.
Vérifier ensuite dans le navigateur : `https://aero-meteo-mcp.aero-meteo-ouest.workers.dev/metar?ids=LFBP` doit afficher du JSON avec un METAR.

## Assistant IA du site (route `/explain`, gratuit)

Le même Worker répond aussi à `POST /explain` avec `{"icao":"LFBP"}` : il lit lui-même le METAR, le TAF et les NOTAM
du terrain (PERM compris) et demande à un petit modèle Cloudflare Workers AI (offre gratuite, liaison `[ai]` de `wrangler.toml`)
une explication en français simple, 8 lignes au plus, sans rien inventer ni décider à la place du pilote.
`GET /explain` répond `{"ok":true}` : la page s'en sert pour afficher ou non le bouton « Expliquer (IA) ».
Limite : 20 questions par jour et par IP (compteur en mémoire, à rendre durable). Erreur ou quota : message JSON clair.

Sur le site, le bouton reste caché tant que `IA_URL` (en haut de la partie « fiche » de `map.js`) est vide :
y mettre l'adresse du Worker déployé.

## Avions reçus (route `/trafic`, gratuit)

`GET /trafic?la=43.38&lo=-0.42` : ADS-B par adsb.lol, adsb.fi en secours, et FLARM par l'Open Glider Network (`ogn.js`, écoute du flux public pendant 5 s). Un appareil qui refuse d'être suivi n'est jamais montré. Rien n'est gardé plus d'une minute, seulement en mémoire. adsb.fi : usage personnel et non commercial, lien obligatoire.

## État des services (route `/veille/etat`, gratuit)

Essaie données, METAR, partage, ADS-B, FLARM et notifications (`etat.js`). `POST /veille/pannes` : trois appareils au plus sont prévenus après deux passages en panne.

## Surveillance d'un vol, même site fermé (route `/veille`, gratuit)

`veille.js` compare toutes les 30 min les TAF et les NOTAM publiés par le site avec ceux du passage précédent, et envoie une notification au téléphone.
Seul le vol suivant est gardé, jusqu'à 1 h après le départ : adresse de notification, heure de départ, codes des terrains, dernier TAF, numéros des NOTAM.

- Mise en ligne : `npx wrangler@4.165.0 deploy` suffit. Wrangler crée le stockage `VEILLE` ; les clés de notification se créent toutes seules au premier passage (30 min au plus). Aucune clé à recopier.
- Si wrangler demande un identifiant de stockage : `npx wrangler@4.165.0 kv namespace create VEILLE`, puis ajouter la ligne `id = "…"` affichée sous `binding = "VEILLE"`.
- Offre gratuite : 48 passages par jour, 40 vols au plus par passage. Au-delà des quotas du jour, la surveillance s'arrête jusqu'au lendemain ; rien n'est facturé.
- iPhone : iOS 16.4 au minimum, site installé sur l'écran d'accueil.

## Prévenir un proche (route `/suivi`, gratuit)

Le pilote partage un lien ; la page `suivi.html` montre sa position. Les positions arrivent chiffrées : la clé est dans le lien, après `#`, et n'est jamais envoyée au serveur. Tout s'efface 2 h après la fin du vol.

- Mise en ligne : le même `npx wrangler@4.165.0 deploy` suffit. Tant qu'il n'est pas fait, le site écrit « Le service de suivi n'est pas encore en ligne ».
- Ce n'est pas une alerte de secours.
