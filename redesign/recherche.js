/* Recherche unique (Accueil et Carte) : les terrains, et toutes les pages du site par les mots qu'un pilote taperait.
   AWW_kit.pages(texte) → [{ t, s, va, exact }] ; lu au premier appui dans un champ de recherche. */
(function () {
  const A = window.AWW, K = window.AWW_kit; if (!A || !K || K.pages) return;
  const $ = (s) => document.querySelector(s), norm = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const attend = async (f, n = 60) => { for (; n-- && !f();) await new Promise((r) => setTimeout(r, 100)); return f(); };
  const clic = (s) => { const x = $(s); if (x) x.click(); return !!x; }, rub = (r) => clic(`#aww-nav [data-rub="${r}"]`), moi = (o) => () => window.AWW_aller('moi', o), aide = (c) => () => window.AWW_aller('aide', c), ouvre = (n, x) => () => K.ouvre(n, x && x());
  const trajet = () => ($('#pf-out > .aww-r') ? window.AWW_LASTTRIP : null), avec = (n, sinon) => () => (trajet() ? K.ouvre(n, trajet()) : sinon());   // écran qui a besoin d'un vol calculé
  const carte = (s) => () => { rub('carte'); clic(s); }, meteo = (o) => async () => { rub('meteo'); if (await attend(() => $(`#m-t-${o}`))) clic(`#m-t-${o}`); };
  // onglet du résultat ; sans vol calculé, le formulaire (etape : sa page « Mon avion »)
  const resultat = (onglet, etape) => async () => {
    rub('preparer'); if (!await attend(() => document.body.classList.contains('aww-resultat') || $('#pf-calc'))) return;
    if (trajet()) { if (!document.body.classList.contains('aww-resultat')) clic('#pf-out > .r-revoir'); clic('.r-plie .r-tout'); if (clic(`.aww-r .tab[data-tab="${onglet}"]`)) $(`.aww-r .tab[data-tab="${onglet}"]`).scrollIntoView({ block: 'start' }); }
    else if (etape && await attend(() => $('.p-resume [data-step]'))) clic(`.p-resume [data-step="${etape}"]`);
  };
  const PAGES = [   // nom, phrase, autres mots, action
    ['Préparer un vol', 'le trajet, l\'heure, puis la réponse', 'mon vol calculer route navigation nav trajet escale aller retour', () => rub('preparer')],
    ['Où voler ?', 'les terrains à ta portée, selon la météo', 'destination idée balade où aller', () => { rub('carte'); clic('#q-where'); }],
    ['Carburant, masse et centrage', 'dans Mon vol, avec les performances', 'essence autonomie réserve poids bagages pesée passagers performances décollage atterrissage distance devis', resultat('res', '2')],
    ['Carte des possibles', 'où aller avec ce temps et ce budget', 'budget prix coût temps libre destination idée balade aller retour', ouvre('possibles')],
    ['Vent animé', 'le vent prévu, à plusieurs altitudes', 'vent altitude windy flux carte wintem', ouvre('ventvif')],
    ['Météo de mes terrains', 'METAR, TAF, vent, plafond', 'metar taf vent rafales plafond visibilité prévision temps nuages température qnh', meteo('terrains')],
    ['Webcams', 'le ciel en images', 'caméra image photo direct', meteo('webcams')],
    ['Radar de pluie', 'où il pleut en ce moment', 'averse précipitations orage grain foudre', meteo('radar')],
    ['Espaces et zones', 'sur la carte, à ton altitude', 'espace aérien interdite réglementée dangereuse rtba tma ctr zrt siv azba', carte('[data-preset="nav"]')],
    ['NOTAM', 'sur la carte et dans la fiche de chaque terrain', 'sofia avis fermeture sup aip', carte('[data-preset="nav"]')],
    ['Radio et fréquences', 'dans Mon vol, avec les terrains', 'fréquence tour sol atis phraséologie appel transpondeur plan de vol', resultat('ad')],
    ['Cartes VAC', 'dans la fiche de chaque terrain', 'vac piste atterrissage visuelle sia', aide('guide:fiche')],
    ['Voler de nuit', 'les règles et la fiche nuit', 'nuit nocturne coucher soleil feux lampe lune', aide('guide:nuit')],
    ['Vol en montagne', 'relief, vallées, demi-tour', 'montagne relief vallée col pyrénées alpes onde oxygène', avec('montagne', aide('guide:montagne'))],
    ['En vol', 'GPS, alertes d\'espace, carburant', 'mode gps suivi position cockpit chrono dérouter', () => K.envol()],
    ['Prévenir un proche', 'il suit ton vol sur une carte', 'famille suivre suivi lien position partager', ouvre('suivi', () => A.store.get('envolRoute', []))],
    ['Me prévenir', 'météo, NOTAM ou jour volable', 'alerte notification surveiller surveillance volable rappel téléphone', ouvre('prevenir')],
    ['Briefing PDF et log', 'à imprimer ou à garder sans réseau', 'pdf imprimer dossier excel log fiche genou', aide('guide:pdf')],
    ['Envoyer vers mon appli', 'SDVFR, SkyDemon, ForeFlight', 'partager gpx garmin mach7 export instructeur', aide('guide:envoyer')],
    ['S\'entraîner sur ce vol', '3D, vol à blanc, examinateur', 'simulation entraînement tour de piste quiz survol nuages plafond ciel', avec('repeter', aide('guide:repeter'))],
    ['Voler dans un simulateur', 'Flight Simulator, X-Plane', 'simulateur msfs xplane pln fms flight simulator export', avec('simu', aide('guide:simu'))],
    ['Et si ?', 'comparer deux versions du vol', 'comparer version passager altitude heure variante', avec('etsi', aide('guide:etsi'))],
    ['Les portes qui se ferment', 'jusqu\'à quand rentrer ou te poser ailleurs', 'portes demi tour retour nuit carburant déroutement décider heure limite sortie secours', avec('portes', aide('guide:portes'))],
    ['Ce que ton œil va croire', 'pente, largeur et nuit : les pièges de l\'arrivée', 'illusion optique approche finale piste montante étroite trou noir plan papi trop bas trop haut', avec('oeil', aide('guide:oeil'))],
    ['Lire le plafond sur une webcam', 'des sommets connus sur l\'image : Soulor, Couraduque, Gourette, Pourtalet, La Pierre', 'webcam plafond nuages sommet crête montagne mesurer hauteur base ossau anie balaitous gabizos', () => K.ouvre('mesure')],
    ['La minute après le décollage', 'panne moteur à 300, 500 et 1 000 ft : où te poser', 'panne moteur décollage champ demi-tour briefing avant alignement 300 500 1000 ft', avec('decolle', aide('guide:decolle'))],
    ['Tes « si… alors »', 'tes limites écrites avant le vol, relues en vol', 'si alors limite décision demi-tour règle personnelle minima engagement', avec('sialors', aide('guide:sialors'))],
    ['La première fois', 'un terrain jamais visité, en trois minutes', 'première fois nouveau terrain inconnu découvrir pièges vac consignes', avec('premiere', aide('guide:premiere'))],
    ['La mémoire du terrain', 'ta dernière arrivée et ta note', 'mémoire terrain connu visité dernière arrivée trace note piste souvenir', avec('memoire', aide('guide:memoire'))],
    ['Perdu !', 'GPS mort : retrouve où tu es, sur la carte', 'perdu égaré position repère navigation estime cheminement sans gps jeu entraînement carte', () => K.ouvre('perdu', trajet())],
    ['Cherche l\'erreur', 'une préparation inventée, une seule faute', 'jeu quiz entraînement erreur faute préparation masse carburant notam', ouvre('cherche')],
    ['Page pour mon passager', 'l\'heure, le lieu, ce qu\'il va voir', 'passager tourisme guide visite wikipédia invité ami rendez vous consignes sécurité', avec('passager', aide('guide:passager'))],
    ['S\'entraîner au METAR', 'des questions sur les vrais messages', 'quiz décoder apprendre', ouvre('metar')],
    ['Mes check-lists', 'avant le départ et en vol', 'checklist check list liste vérification procédure urgence panne', ouvre('listes')],
    ['Suis-je en forme ?', 'sommeil, santé, fatigue', 'fatigue santé alcool médicament', ouvre('forme')],
    ['Film du vol', 'vidéo 3D de ta trace GPS', 'film video partager passager souvenir', moi('vols')],
    ['Mes vols', 'préparations, traces, carnet, souvenirs', 'carnet historique trace heures photos après bilan', moi('vols')],
    ['Bilan du mois', 'tes vols et ce qui revient', 'bilan mois statistiques alertes progresser', ouvre('bilan')],
    ['Mes atterrissages', 'tes finales en 3D et ton fantôme', 'atterrissage finale approche pente toucher tour de piste fantôme course progrès', ouvre('atterr')],
    ['Mon avion en vrai', 'vitesse, vent et temps mesurés sur tes vols', 'vitesse propre réelle tas croisière consommation vent rencontré montée roulage avion', ouvre('allure')],
    ['Et si j\'étais parti ?', 'tes vols annulés face au temps réel', 'annulé annuler renoncer reporté météo réelle metar parti', ouvre('parti')],
    ['Les jours qui ressemblent à aujourd\'hui', 'le même ciel les années passées, et ce qu\'il est devenu', 'jours semblables ressemblent passé historique brouillard levée heure dissipation metar', ouvre('jumeaux')],
    ['Remonter le temps', 'un vrai jour passé : tu décides de partir ou non', 'machine remonter le temps décision entraînement metar jeu passé', ouvre('remonte')],
    ['Météo passée', 'jours semblables, calendrier, prévisions vérifiées', 'passé passée historique archive climat annulé', ouvre('meteopassee')],
    ['Après le vol', 'traces, atterrissages, vitesse vraie, bilan', 'après vols faits trace film atterrissage bilan terrains visités retour expérience', ouvre('apresvol')],
    ['Les rendez-vous du ciel', 'pleine lune, éclipse, mer de nuages, neige au couchant', 'rendez-vous ciel éclipse soleil lune pleine lever coucher mer de nuages neige spectacle beau photo balade', ouvre('rdv')],
    ['Calendrier du ciel', 'les mois et les heures où on vole le plus souvent', 'calendrier climat statistiques saison mois heure meilleur moment brouillard', ouvre('calendrier')],
    ['Mon profil et mes avions', 'licence, minimums, avions', 'licence médical certificat minimums avion ajouter immatriculation', moi('profil')],
    ['Alertes et partage', 'groupe, appareils, sortie', 'groupe appareils club amis synchroniser sortie', moi('alertes')],
    ['Widget météo', 'sur l\'écran de ton iPhone ou iPad', 'widget iphone ipad écran accueil scriptable', ouvre('widget')],
    ['Trajets habituels', 'refaire un vol en un appui', 'habituel trajet favori refaire', ouvre('modeles')],
    ['Réglages', 'affichage et sauvegarde', 'débutant habitué explications conseils thème sombre clair soleil sauvegarde installer siri', moi('reglages')],
    ['Mesurer une distance', 'deux points sur la carte', 'mesure règle cap temps', ouvre('tutos', () => 'mesurer')],
    ['Sites officiels', 'SOFIA, SIA, Aeroweb, OACI', 'liens utiles sofia sia aeroweb oaci briefing', aide('liens')],
    ['État des données', 'leur âge et leur fiabilité', 'airac cycle fraîcheur panne mise à jour', aide('etat')],
    ['Petits tutos', 'une bulle te montre les boutons', 'aide apprendre comment faire débuter vidéo', ouvre('tutos')],
    ['Guide d\'utilisation', 'tout le site, chapitre par chapitre', 'aide mode emploi notice manuel', aide('guide')],
    ['Ça m\'a gêné', 'un écran pas clair ? dis-le en un appui', 'gêné gene confus remarque idée avis compliqué', ouvre('gene', () => ({}))],
    ['Signaler un problème', 'le rapport à m\'envoyer', 'bug erreur contact', aide('probleme')],
  ].map(([t, s, m, va]) => ({ t, s, va, M: norm(`${t} ${m}`).split(' ') }));
  const VIDES = new Set('de du des le la les l un une d mon ma mes a au en et pour'.split(' '));
  K.pages = (q, n = 4) => {
    const Q = norm(q).split(' ').filter((w) => w && !VIDES.has(w)); if (Q.join('').length < 2) return [];
    return PAGES.map((p, i) => ({ t: p.t, s: p.s, va: p.va, i, exact: Q.every((w) => p.M.includes(w)), titre: norm(p.t).split(' ').includes(Q[0]), ok: Q.every((w) => p.M.some((m) => m.startsWith(w))) }))
      .filter((p) => p.ok).sort((a, b) => b.exact - a.exact || b.titre - a.titre || a.i - b.i).slice(0, n);
  };
  const un = (q) => (K.pages(q)[0] || {}).t;
  console.assert(un('carburant') === 'Carburant, masse et centrage' && un('nuit') === 'Voler de nuit' && un('notam') === 'NOTAM' && un('fréquence') === 'Radio et fréquences' && un('métar') && un('mes vols') === 'Mes vols' && !un('biarritz') && !un('p') && !un('de la'), 'recherche : carburant, nuit, NOTAM, fréquence ; jamais un nom de ville');

  // Carte : les pages rejoignent la liste des terrains. Un mot exact passe devant ; sinon après les trois premiers terrains
  const champ = $('#search'), liste = $('#results');
  const ajoute = () => {
    liste.querySelectorAll('.s-page').forEach((x) => x.remove()); const L = K.pages(champ.value, 3), ici = liste.children[3] || null, tete = liste.firstChild;
    L.forEach((p) => { const li = K.el('li', 's-page', `<b>${A.esc(p.t)}</b> <span style="opacity:.7">· ${A.esc(p.s)}</span>`); li.addEventListener('click', () => { champ.value = ''; liste.innerHTML = ''; p.va(); }); liste.insertBefore(li, p.exact ? tete : ici); });
  };
  if (champ && liste) { champ.addEventListener('input', ajoute); ajoute(); }
})();
