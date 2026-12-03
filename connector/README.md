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
