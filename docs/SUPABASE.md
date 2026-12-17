# Carnet de vol en ligne (Supabase) : ce que Cyprien fait lui-même

Tant que `supabase-config.js` est vide, le site n'affiche rien et n'envoie rien : la fonction n'existe pas pour les visiteurs.
Les noms de menus et d'options de Supabase changent souvent : chaque détail d'interface marqué *(à vérifier dans la doc officielle)* n'a pas pu être vérifié ici. Doc : https://supabase.com/docs

## Ce que fait la sécurité (déjà dans le code)
- Une seule table `flights` : date, immatriculation, départ, arrivée (OACI), heures bloc (UTC), atterrissages, nuit, remarque. Pas de licence, pas de donnée médicale, pas d'adresse.
- RLS activée **et forcée**. Quatre politiques (lecture, ajout, modification, suppression) pour le rôle `authenticated` seulement : un pilote ne voit que ses vols, et seulement après la double authentification (`aal2`). Rien pour `anon`.
- `user_id`, `id`, `created_at`, `updated_at` ne peuvent pas être écrits par un pilote (droits par colonne) : impossible d'écrire au nom d'un autre.
- Valeurs contrôlées par la base (OACI de 4 lettres, immatriculation courte, fin après début, 0 à 50 atterrissages, remarque ≤ 500 caractères, date entre 1990 et aujourd'hui).
- Pas de fonction `SECURITY DEFINER`. La clé mise dans le site est la clé **publishable** (publique par nature) : la protection vient de la RLS. **Ne jamais mettre la clé secrète / `service_role` dans le site ni dans le dépôt.**
- Tests : `bash tests/test_supabase_rls.sh` (PostgreSQL local, schéma `auth` simulé ; aucune connexion à Supabase) et `node tests/carnet_browser_test.mjs` (panneau du site avec un Supabase simulé).
- La session de connexion est gardée dans le navigateur sous la clé `sb-carnet-auth`, hors de la sauvegarde « Sauvegarder mes données » (clés `aww.*`) : le fichier de sauvegarde ne contient jamais de jeton.
- `lib/supabase/supabase-2.110.4.js` : supabase-js 2.110.4 (MIT, `lib/supabase/LICENSE`), servi par le site lui-même, pas de CDN.

## Étapes (une seule fois)
1. **Créer le projet** gratuit sur supabase.com, région **Europe** (par ex. Paris ou Francfort *(liste des régions à vérifier dans la doc officielle)*). Mot de passe de la base : long, gardé dans le gestionnaire de mots de passe, jamais dans le dépôt.
2. **Fermer les inscriptions** : Authentication → Sign In / Providers → désactiver « Allow new users to sign up » *(nom exact à vérifier dans la doc officielle)*. Le site appelle aussi `signInWithOtp` avec `shouldCreateUser: false`.
3. **Inviter les pilotes** (moins de 20) : Authentication → Users → « Invite user » *(à vérifier dans la doc officielle)*, une adresse par pilote. **Le lien de l'invitation n'ouvre pas le carnet** (le site utilise le flux PKCE, que ce lien n'emploie pas *(à vérifier dans la doc officielle)*) : dire au pilote d'ignorer ce lien et d'utiliser « Mon carnet » → « Recevoir le lien de connexion ». Qu'un compte invité mais pas encore confirmé reçoive bien ce lien (le site envoie `shouldCreateUser: false`) est *à vérifier* au premier essai.
4. **E-mail de connexion** : sur le plan gratuit, le modèle d'e-mail ne se modifie pas sans SMTP à soi (constaté le 17/12/2026) : l'e-mail contient **un lien, pas de code**. Le site n'affiche donc que « Recevoir le lien de connexion ». Le lien doit s'ouvrir dans le navigateur qui l'a demandé (flux PKCE) : sur iPhone, Safari, pas l'application installée sur l'écran d'accueil. L'envoi d'e-mails du service gratuit est limité en nombre par heure *(limite à vérifier dans la doc officielle)*.
5. **TOTP** : Authentication → Multi-Factor → activer TOTP *(à vérifier dans la doc officielle ; activé par défaut sur les projets récents)*. Le site impose le TOTP à chaque pilote à la première connexion (QR code), et la base refuse tout accès sans lui.
6. **URL de redirection** : Authentication → URL Configuration *(à vérifier dans la doc officielle)* : « Site URL » = `https://cyprien64.github.io/aero-meteo-webcams-ouest/map.html` (adresse publiée du site, à vérifier), et la même dans « Redirect URLs ». Aucune autre adresse (pas de joker).
7. **Créer la table** : SQL Editor → coller tout `supabase/migrations/20261217_carnet.sql` → Run. Le relancer ne casse rien.
   Puis, de la même façon, `supabase/migrations/20261218_carnet_limite.sql` (plafond de 5000 vols par pilote).
8. **Security Advisor** : Database → Advisors → Security Advisor *(emplacement à vérifier dans la doc officielle)* : aucune alerte ne doit rester sur `flights` ni sur `flights_touch`.
9. **Brancher le site** : Project Settings → API Keys *(à vérifier dans la doc officielle)* : copier l'URL du projet et la clé **publishable** (`sb_publishable_…`), les coller dans `supabase-config.js` (`url` et `key`), committer. Le bouton « Mon carnet » apparaît alors.
10. **Essai** : se connecter soi-même, scanner le QR code, ajouter un vol, exporter le CSV, supprimer le vol, se déconnecter.

## Projet gratuit mis en pause
Un projet gratuit sans activité pendant une semaine est mis en pause (doc Supabase « Project Pausing »). Supabase prévient par e-mail une semaine avant, puis au moment de la pause. Le carnet affiche alors « Le carnet ne répond pas… ». Le relancer depuis le tableau de bord (« Restore project ») : données et réglages sont gardés, et la relance reste possible pendant 90 jours. Faire un export CSV de temps en temps.

## RGPD
- Données : e-mail (compte) et vols. Finalité : tenir son carnet de vol personnel. Base légale : consentement du pilote invité. Hébergement : Supabase, région Europe.
- Chaque pilote peut, depuis le site : **exporter** tous ses vols (CSV) et **supprimer toutes ses données** (bouton). La suppression du **compte** (e-mail) se fait par Cyprien sur demande : Authentication → Users → supprimer *(à vérifier dans la doc officielle)* ; les vols partent avec (ON DELETE CASCADE).
- Aucun autre pilote ni le club ne voit les vols d'un pilote. Cyprien, administrateur du projet, peut techniquement les voir dans le tableau de bord : le dire aux pilotes.
- Le carnet local du site (sur l'appareil) n'est jamais envoyé : le carnet en ligne est saisi à part.

### Texte d'information à envoyer aux pilotes (avec l'invitation)
> Le carnet de vol en ligne du site Aéro Météo est facultatif. Il garde ton adresse e-mail et les vols que tu saisis (date, avion, terrains, heures bloc, atterrissages, nuit, remarque), hébergés chez Supabase en Europe. Toi seul y as accès, après un lien reçu par e-mail et un code d'application d'authentification. Cyprien, qui administre le service, peut techniquement voir les données mais ne les consulte pas. Tu peux exporter tes vols en CSV et tout supprimer depuis le site à tout moment ; pour supprimer ton compte, écris à Cyprien. Ce carnet ne remplace pas ton carnet de vol officiel. Service gratuit sans garantie : exporte régulièrement.
