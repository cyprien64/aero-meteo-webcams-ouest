/* Garde la page du passager pour l'avion : réseau d'abord, copie sans réseau ou s'il ne répond pas en 4 s. Ne voit jamais le contenu du lien (après #). */
const C = 'passager-1', F = ['passager.html', 'passager.css', 'passager-page.js', 'passager-visite.js'];
self.addEventListener('install', (e) => e.waitUntil(caches.open(C).then((c) => c.addAll(F)).then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', (e) => { const u = new URL(e.request.url); if (e.request.method !== 'GET' || u.origin !== location.origin || !F.some((f) => u.pathname.endsWith(`/redesign/${f}`))) return;
  const copie = () => caches.match(u.pathname), net = fetch(e.request).then((r) => { if (r.ok) { const k = r.clone(); e.waitUntil(caches.open(C).then((c) => c.put(u.pathname, k))); } return r; });
  e.respondWith(Promise.race([net, new Promise((ok) => setTimeout(ok, 4000)).then(copie).then((r) => r || net)]).catch(() => copie().then((r) => r || Response.error()))); });
