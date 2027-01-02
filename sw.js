/* Service worker : application utilisable hors ligne (tablette) + dernier briefing consultable sans réseau. */
const VERSION = 'aww-v-local';   // remplacée à la publication par l'empreinte des fichiers (pages.yml)
const SHELL = [
  './', 'map.html', 'map.css', 'map.js', 'outils-vol.js', 'mes-avions.js', 'prepavol.js', 'prep-meteo.js', 'prep-resultat.js', 'prep-securite.js', 'prep-montagne.js', 'prep-vallee.js', 'prep-reel.js', 'prep-passage.js', 'prep-ou.js', 'prep-complements.js', 'prep-suivi.js', 'prep-coupes.js', 'prep-envol.js', 'prep-docs.js', 'sec-dash.js', 'extras.js', 'theme.js', 'log.js', 'config.js', 'supabase-config.js', 'app.webmanifest',
  'lib/leaflet/leaflet.js', 'lib/leaflet/leaflet.css', 'lib/cluster/leaflet.markercluster.js', 'lib/cluster/leaflet.featuregroup.subgroup.js', 'lib/cluster/MarkerCluster.css', 'lib/pdf/jspdf.umd.min.js', 'lib/pdf/jspdf.plugin.autotable.min.js',
  'lib/pdf/pdf-lib.min.js', 'lib/pdf/jszip.min.js', 'data/basemap.js', 'data/sources.js', 'data/france.js', 'data/aircraft.js',
  'data/vfr_points.json', 'data/quality.json', 'data/fees.json', 'data/landmarks.json', 'data/pistes.json', 'data/circuits.json', 'data/cols.json', 'data/lta.json', 'data/parcs.json', 'data/template/log_nav_acb.xlsx', 'data/template/log_meta.json',
  'icons/icon48.png', 'icons/icon192.png', 'icons/signature.jpg',
  'redesign/skin.css', 'redesign/shell.js', 'redesign/carte.js', 'redesign/conseils.js', 'redesign/carte.css', 'redesign/sky.js', 'redesign/resultat.js', 'redesign/resultat.css', 'redesign/mots.js', 'redesign/preparer.js', 'redesign/accueil.js', 'redesign/accueil.css', 'redesign/villes.js', 'redesign/recherche.js', 'redesign/villes.css', 'redesign/meteo.js', 'redesign/meteo.css', 'redesign/moi.js', 'redesign/moi.css', 'redesign/ou.js', 'redesign/depart.js', 'redesign/depart.css', 'redesign/veille.js', 'redesign/envol.js', 'redesign/envol.css', 'redesign/voix.js', 'redesign/ou.css', 'redesign/aide.js', 'redesign/aide.css', 'redesign/relief.js', 'redesign/relief-worker.js',   // nouveau graphisme (refonte #80) : hors ligne aussi
  'redesign/plus.js', 'redesign/plus.css', 'redesign/vallee.js', 'redesign/vallee.css', 'redesign/altitude.js', 'redesign/reel.js', 'redesign/reel.css', 'redesign/pret.js', 'redesign/pret.css', 'redesign/cas.js', 'redesign/cables.js', 'redesign/rex.js', 'redesign/rex.css', 'redesign/briefing.js', 'redesign/sortie.js', 'redesign/sortie.css', 'redesign/tutos.js', 'redesign/tutos.css', 'redesign/listes.js', 'redesign/listes.css', 'redesign/avion.js', 'redesign/avion.css', 'redesign/metar.js', 'redesign/metar.css', 'redesign/apres.js', 'redesign/apres.css', 'redesign/terrains.js', 'redesign/terrains.css', 'redesign/etsi.js', 'redesign/etsi.css', 'redesign/portes.js', 'redesign/portes.css', 'redesign/cherche.js', 'redesign/cherche.css', 'redesign/memoire.js', 'redesign/memoire.css', 'redesign/premiere.js', 'redesign/premiere.css', 'redesign/sialors.js', 'redesign/sialors.css', 'redesign/oeil.js', 'redesign/oeil.css', 'redesign/mesure.js', 'redesign/mesure.css', 'redesign/decolle.js', 'redesign/decolle.css', 'redesign/passager.js', 'redesign/visite.js', 'redesign/simu.js', 'redesign/minicarte.js', 'redesign/ventvif.js', 'redesign/ventvif.css', 'redesign/possibles.js', 'redesign/gene.js', 'redesign/bilan.js', 'redesign/bilan.css', 'redesign/atterr.js', 'redesign/atterr.css', 'redesign/parti.js', 'redesign/parti.css', 'redesign/calendrier.js', 'redesign/calendrier.css', 'redesign/pire.js', 'redesign/pire.css', 'redesign/allure.js', 'redesign/allure.css', 'redesign/jumeaux.js', 'redesign/jumeaux.css', 'redesign/remonte.js', 'redesign/remonte.css', 'redesign/blanc.js', 'redesign/blanc.css', 'redesign/examen.js', 'redesign/examen.css', 'redesign/survol.js', 'redesign/ciel3d.js', 'redesign/film.js', 'redesign/film.css', 'redesign/survol.css', 'redesign/decor3d.js', 'redesign/piste3d.js', 'redesign/tdp.js', 'redesign/montagne.js', 'redesign/tdp.css', 'redesign/montagne.css', 'redesign/sejour.js', 'redesign/sejour.css', 'redesign/suivi.js', 'redesign/suivi.css', 'redesign/boite.js', 'redesign/liaison.js', 'redesign/groupe.js', 'redesign/groupe.css', 'redesign/relecture.js', 'redesign/relecture.css', 'redesign/volable.js', 'redesign/forme.js', 'redesign/nuit.js', 'redesign/nuit.css', 'redesign/sol.js', 'redesign/sol.css', 'redesign/beau.js', 'redesign/beau.css', 'redesign/panne.js', 'redesign/trafic.js', 'redesign/trafic.css', 'redesign/airac.js', 'redesign/airac.css', 'redesign/alertes.js', 'redesign/services.js', 'redesign/forme.css', 'redesign/siri.js', 'redesign/widget.js', 'redesign/explique.js', 'redesign/modeles.js', 'redesign/modeles.css', 'redesign/ecoute.js', 'redesign/ecoute.css', 'redesign/photos.js', 'redesign/photos.css', 'redesign/souvenir.js', 'redesign/souvenir.css', 'redesign/fiabilite.js', 'redesign/fiabilite.css', 'redesign/club.js', 'redesign/club.css', 'redesign/perdu.js', 'redesign/perdu.css', 'redesign/rdv.js', 'redesign/rdv.css',   // écrans ouverts à la demande (plus.js)
];
// vac.json (2 Mo) n'est pas préchargé : mis en cache à la première préparation de vol
const LIVE = ['metar.json', 'taf.json', 'notam.json', 'notam_ad.json', 'notam_idx.json', 'supaip.json', 'zones.json', 'escale.json', 'escale_idx.json', 'vfr_points.json', 'airspaces.json', 'fees_club.json', 'pratique_club.json', 'osm_near.json', 'vigilance.json', 'special.json', 'sigmet.json', 'runways.json'].map((f) => `data/live/${f}`);

// cache: 'reload' : sinon le cache HTTP (10 min sur GitHub Pages) remplit la nouvelle version avec d'anciens fichiers
const fresh = (u) => new Request(u, { cache: 'reload' });
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL.concat(LIVE).map(fresh)).catch(() => c.addAll(SHELL.map(fresh)))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith('aww-v') && k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
// surveillance d'un vol (redesign/veille.js, connector/veille.js) : le push est vide, le message se lit au serveur ; illisible, on le dit quand même (iOS exige une notification à chaque push)
const VEILLE = 'https://aero-meteo-mcp.aero-meteo-ouest.workers.dev/veille';
const lus = async (x) => { const c = await caches.open('aww-lus'); if (x) return c.put('lus', new Response(JSON.stringify(x))); const r = await c.match('lus'); return r ? r.json() : {}; };   // heure du dernier message montré, par sujet
self.addEventListener('push', (e) => {
  const montre = (body, tag = 'aww-veille', renotify = true) => self.registration.showNotification('Aéro Météo', { body, icon: 'icons/icon192.png', tag, renotify }), secours = () => montre('Quelque chose a changé pour ton vol. Ouvre « Je pars » pour le revoir.');
  const lire = async () => { const s = await self.registration.pushManager.getSubscription(), r = await fetch(`${VEILLE}/lire`, { method: 'POST', body: JSON.stringify({ endpoint: s.endpoint }) }), d = await r.json(), l = (r.ok && d.l) || [];
    if (!l.length) { if (r.ok && d.texte) return montre(d.texte); if (!r.ok || !d.msg) throw new Error('sans message'); return montre(`Vol ${d.ids[0]} de ${new Date(d.dep).toISOString().slice(11, 16)}Z : ${d.msg} Ouvre « Je pars » pour revoir le vol.`); }
    const vu = await lus().catch(() => ({})), neufs = l.filter((m) => !(m.t <= vu[m.s])), der = l[l.length - 1];
    if (!neufs.length) return Date.now() - der.t < 12e4 ? montre(der.x, `aww-${der.s}-${der.t}`, false) : secours();   // deux réveils du même passage : tout est déjà montré ; sinon le texte n'est pas encore arrivé
    for (const m of neufs) { await montre(m.x, `aww-${m.s}-${m.t}`); vu[m.s] = m.t; } return lus(vu).catch(() => {}); };   // une étiquette par message : aucun n'en remplace un autre
  e.waitUntil(lire().catch(secours));
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window' }).then((l) => (l[0] ? l[0].focus() : self.clients.openWindow('map.html'))));
});
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  // carte OACI gardée par « Garder la carte OACI du trajet » (prepavol.js) : servie sans réseau
  if (e.request.method === 'GET' && url.hostname === 'data.geopf.fr' && /GetTile/i.test(url.search)) {
    e.respondWith(caches.open('aww-tiles').then((c) => c.match(e.request.url)).then((h) => h || fetch(e.request)));
    return;
  }
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;   // API externes : réseau direct
  if (/\/redesign\/guide\/.*\.(mp4|pdf)$/.test(url.pathname)) return;   // vidéos et PDF du guide : lus par morceaux par Safari, trop lourds pour la copie hors ligne
  if (url.pathname.includes('/cam-beau/')) { e.respondWith(caches.open('aww-cam-beau').then((c) => c.match(url.origin + url.pathname)).then((h) => h || Response.error())); return; }   // image de beau temps d'une webcam (redesign/beau.js) : sur l'appareil seulement
  // données en direct (data/live) et VAC : réseau d'abord ; si le réseau traîne plus de 8 s (mauvaise couverture),
  // la dernière copie s'affiche tout de suite et la réponse du réseau met le cache à jour pour la prochaine fois
  if (/\/data\/(live|vac)\//.test(url.pathname)) {
    // copie servie : marquée (en-tête X-AWW-Copie = heure de l'enregistrement) pour que la page le dise, jamais en silence
    const mark = (h) => { if (!h) return h; const hd = new Headers(h.headers); hd.set('X-AWW-Copie', h.headers.get('date') || 'heure inconnue'); return new Response(h.body, { status: h.status, statusText: h.statusText, headers: hd }); };
    const key = url.pathname.replace(/^.*?\/data\//, 'data/'), cached = () => caches.match(key, { ignoreSearch: true }).then(mark);
    const net = fetch(e.request).then((r) => {
      if (!r.ok) return cached().then((h) => h || r);   // erreur passagère du serveur (503 pendant une publication) : copie locale si on en a une
      if (!url.pathname.includes('/data/vac/')) { const cp = r.clone(); caches.open(VERSION).then((c) => c.put(key, cp)).catch(() => {}); }   // VAC : déjà gardées par la page (aww-offline-vac)
      return r;
    });
    const slow = new Promise((ok) => setTimeout(ok, 8000)).then(() => cached()).then((h) => h || net);
    // ni réseau ni copie : erreur réseau propre, comme pour les fichiers de l'application (plus jamais une réponse vide)
    e.respondWith(Promise.race([net, slow]).catch(() => cached().then((h) => h || Response.error())));
    return;
  }
  // application et fichiers fixes de data/ : réseau d'abord, pour toujours avoir la dernière version publiée
  // (le cache d'abord laissait Safari sur une copie périmée ou mélangée après une mise en ligne) ;
  // sans réseau, ou s'il ne répond pas en 4 s, la copie gardée ; la réponse du réseau met la copie à jour
  const cached = () => caches.match(e.request, { ignoreSearch: true });
  const net = fetch(e.request, { cache: 'no-cache' }).then((r) => {
    if (!r.ok) return cached().then((h) => h || r);
    const cp = r.clone(); caches.open(VERSION).then((c) => c.put(e.request, cp)).catch(() => {});   // cache plein ou réponse coupée : sans conséquence
    return r;
  });
  const slow = new Promise((ok) => setTimeout(ok, 4000)).then(() => cached()).then((h) => h || net);
  e.respondWith(Promise.race([net, slow]).catch(() => cached().then((h) => h || Response.error())));
});
