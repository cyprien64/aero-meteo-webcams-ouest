import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
const ROOT = process.argv[2] || '.', PORT = +(process.argv[3] || 8795), SHOT = process.env.SHOT;
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png' };
const server = createServer(async (q, r) => {
  const p = normalize(decodeURIComponent(new URL(q.url, 'http://x').pathname)).replace(/^(\.\.[/\\])+/, '');
  try { const b = await readFile(join(ROOT, p.endsWith('/') ? p + 'index.html' : p)); r.writeHead(200, { 'Content-Type': TYPES[extname(p)] || 'application/octet-stream' }); r.end(b); }
  catch { r.writeHead(404); r.end(); }
}).listen(PORT);
let pw;
try { pw = await import('playwright'); } catch { pw = await import('playwright-core'); }
const failures = [], T = Date.parse('2026-06-20T09:00:00Z'), P = (lon) => [43, lon];
const route = [{ dep: 'ABC1', arr: 'ABC2', legs: [
  { from: 'ABC1', to: 'P1', a: P(-1), b: P(-.9), dist: 6, gs: 60 },
  { from: 'P1', to: 'ABC2', a: P(-.9), b: P(-.8), dist: 6, gs: 60 },
] }];
const complet = { route, jauges: { t: T + 120000, L: 34 }, trace: [
  [T, 43, -1, 100, 0], [T + 10000, 43, -1, 150, 45], [T + 30000, 43, -.98, 250, 45],
  [T + 50000, 43, -.9, 800, 55], [T + 70000, 43, -.85, 1800, 60], [T + 90000, 43, -.8, 3200, 55],
  [T + 110000, 43, -.8, 2000, 20], [T + 170000, 43, -.8, 100, 20],
] };
function tour() {
  const trace = []; let t = T, lon = -1;
  for (let k = 0; k < 3; k++) {
    trace.push([t, 43, lon, 100, 45], [t + 20000, 43, lon + .01, 500, 45], [t + 40000, 43, lon + .02, 900, 50]);
    trace.push([t + 60000, 43, lon + .03, 600, 20], [t + 80000, 43, lon + .03, 200, 20], [t + 100000, 43, lon + .03, 100, 20], [t + 120000, 43, lon + .03, 100, 20]);
    t += 140000; lon += .08;
  }
  return { route: [], trace, jauges: null };
}
const attend = async (p, fn) => p.waitForFunction(fn, null, { timeout: 20000 });
for (const width of [390, 1440]) {
  const browser = await pw.chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
  // waitForFunction de Playwright passe par eval, interdit sur le site ; la vraie sécurité est vérifiée dans repeter_test (« ecrans »)
  const ctx = await browser.newContext({ bypassCSP: true, viewport: { width, height: 900 }, locale: 'fr-FR', acceptDownloads: true });
  const page = await ctx.newPage(), errors = [], externes = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('request', (r) => { if (!r.url().startsWith(`http://localhost:${PORT}/`)) externes.push(r.url()); });
  await page.route('**/*', (r) => {
    const u = r.request().url();
    if (u.startsWith(`http://localhost:${PORT}/`)) return r.continue();
    if (/open-meteo\.com/.test(u)) return r.fulfill({ status: 429, contentType: 'application/json', body: '{"error":true}' });
    return r.abort();
  });
  await page.goto(`http://localhost:${PORT}/map.html?skin=redesign`);
  try { await attend(page, () => !!(window.AWW && window.AWW_kit && window.AWW.L)); } catch {}
  const dit = (ok, m) => { if (!ok) failures.push(`[${width}px] ${m}`); };
  dit(await page.evaluate(() => !!(window.AWW && window.AWW_kit)), 'le site redesign ne s’est pas chargé');
  await page.addStyleTag({ url: `http://localhost:${PORT}/redesign/apres.css` });
  await page.addScriptTag({ url: `http://localhost:${PORT}/redesign/apres.js` });
  await page.evaluate(() => {
    window.AWW_PILOTE = { addLog(n, e) { const p = window.AWW.store.get('prep2.pilots', {}); p[n] = { ...(p[n] || {}), log: [...((p[n] || {}).log || []), e] }; window.AWW.store.set('prep2.pilots', p); } };
    window.__confirmations = 0; window.AWW_confirm = async () => { window.__confirmations++; return true; };
    window.__dessine = (v) => { let b = document.querySelector('#apres-test'); if (!b) { b = document.createElement('div'); b.id = 'apres-test'; b.style.cssText = 'position:fixed;inset:0;z-index:2000;overflow:auto;background:var(--aww-fond)'; document.body.append(b); } window.AWW_apres(b, v); };
    window.__share = []; Object.defineProperty(navigator, 'share', { configurable: true, value: async (v) => window.__share.push(v) });
  });
  const before = externes.length;
  await page.evaluate((v) => window.__dessine(v), complet);
  dit((await page.locator('#apres-test').innerText()).includes('Décollage'), 'bilan du vol complet absent');
  dit((await page.locator('#apres-test').innerText()).includes('Temps en l’air'), 'temps en l’air absent');
  dit((await page.locator('#apres-test').innerText()).includes('Prévu 0 h 06 min'), 'temps prévu de branche absent');
  dit((await page.locator('#apres-test').innerText()).includes('réel 0 h 01 min'), 'temps réel de branche absent');
  dit((await page.locator('#apres-test .ap-map .leaflet-overlay-pane path').count()) >= 2, 'trajet réel ou route pointillée absente de la carte Leaflet');
  dit(await page.evaluate(() => { const r = document.querySelector('#apres-test'); return r.scrollWidth <= r.clientWidth + 1 && [...r.querySelectorAll('button')].filter((b) => b.getClientRects().length).every((b) => { const x = b.getBoundingClientRect(); return x.height >= 44 && x.left >= 0 && x.right <= innerWidth; }); }), 'débordement horizontal ou bouton trop petit');
  dit(await page.locator('#apres-test').innerText().then((x) => x.includes('Si tu as déposé un plan de vol, pense à le clôturer.')), 'rappel de clôture absent');

  await page.locator('#apres-test [data-a="carnet"]').click();
  await page.locator('#apres-test input[name="nom"]').fill('Pilote inventé');
  await page.locator('#apres-test input[name="n"]').fill('4');
  await page.locator('#apres-test .ap-form [type="submit"]').click();
  dit(await page.locator('#apres-test .ap-status').innerText().then((x) => x.includes('ajouté')), 'ajout au carnet non confirmé');
  dit(await page.evaluate(() => window.AWW.store.get('prep2.pilots', {})['Pilote inventé'].log[0].n === 4), 'nombre d’atterrissages modifié non enregistré');
  await page.locator('#apres-test [data-a="carnet"]').click();
  dit(await page.evaluate(() => window.AWW.store.get('prep2.pilots', {})['Pilote inventé'].log.length === 1), 'un même vol a été ajouté plus d’une fois');
  await page.locator('#apres-test [data-a="partager"]').click();
  dit(await page.evaluate(() => window.__share.length === 1 && window.__share[0].text.includes('bien arrivé')), 'le partage n’a pas été déclenché par le bouton');
  const dl = page.waitForEvent('download');
  await page.locator('#apres-test [data-a="gpx"]').click();
  const fichier = await dl, contenu = await readFile(await fichier.path(), 'utf8');
  dit(contenu.includes('<gpx version="1.1"') && contenu.includes('<trkpt'), 'export GPX incomplet');
  dit(await page.evaluate((x) => {
    const d = new DOMParser().parseFromString(x, 'application/xml'), r = d.documentElement;
    return !d.querySelector('parsererror') && r.localName === 'gpx' && r.namespaceURI === 'http://www.topografix.com/GPX/1/1' && d.getElementsByTagNameNS(r.namespaceURI, 'trkpt').length > 0;
  }, contenu), 'le GPX n’est pas un XML valide');
  dit(externes.length === before, `requête extérieure déclenchée par le bilan : ${externes.slice(before).join(', ')}`);

  const trois = tour();
  await page.evaluate((v) => window.__dessine(v), trois);
  dit((await page.locator('#apres-test').innerText()).includes('Atterrissage 3'), 'le tour de piste à trois atterrissages n’est pas reconnu');
  const trou = { route: [], jauges: null, trace: [
    [T, 43, -1, 100, 45], [T + 20000, 43, -.99, 300, 45], [T + 40000, 43, -.98, 500, 50],
    [T + 340000, 43, -.7, 1000, 50], [T + 360000, 43, -.69, 300, 20], [T + 420000, 43, -.68, 100, 20],
  ] };
  await page.evaluate((v) => window.__dessine(v), trou);
  dit(await page.locator('#apres-test .ap-map .leaflet-overlay-pane path').count() >= 2, 'le trou GPS de cinq minutes a été relié');
  const d = await page.evaluate(() => [...document.querySelectorAll('#apres-test .ap-map .leaflet-overlay-pane path')].length);
  dit(d >= 2, 'segments GPS séparés absents de la carte');
  const vide = { route: [], trace: [], jauges: null };
  await page.evaluate((v) => window.__dessine(v), vide);
  const txt = await page.locator('#apres-test').innerText();
  dit(txt.includes('Trace trop courte ou aucun décollage détecté.') && txt.includes('non indiqué'), 'trace vide sans message ni valeurs inconnues');
  dit(txt.includes('Aucune route prévue pour ce vol.'), 'vol sans route non affiché');
  await page.evaluate(() => {
    const s = localStorage.setItem;
    localStorage.setItem = () => { throw new Error('quota'); };
    window.__dessine({ route: [], trace: [[Date.parse('2026-06-20T09:00:00Z'), 43, -1, null, 0]], jauges: null });
    localStorage.setItem = s;
  });
  dit(await page.locator('#apres-test .ap-status').innerText().then((x) => /Stockage plein|Lecture impossible/.test(x)), 'échec de stockage non signalé');
  await page.evaluate((v) => window.__dessine(v), { ...complet, route: [{ legs: [{ from: 'ZZZ1', to: 'ZZZ2', a: [50, 10], b: [50, 11], dist: 50, gs: 80 }] }] });
  dit((await page.locator('#apres-test').innerText()).includes('non suivie'), 'branche non suivie non identifiée');
  await page.evaluate((v) => window.__dessine(v), { route: [], trace: [], jauges: null });
  await page.locator('#apres-test [data-a="supprimer"]').click();
  dit(await page.locator('#apres-test').innerText().then((x) => x.includes('Vol supprimé de cet appareil.')), 'suppression confirmée non appliquée');
  dit(await page.evaluate(() => window.__confirmations === 1), 'suppression sans confirmation');
  dit(errors.length === 0, `erreur JavaScript : ${errors.join(' | ')}`);
  if (SHOT) await page.screenshot({ path: `${SHOT}-${width}.png`, fullPage: true });
  await ctx.close(); await browser.close();
}
server.close();
if (failures.length) { console.log(`${failures.length} problème(s) :\n - ${failures.join('\n - ')}\nÉCHEC.`); process.exit(1); }
console.log('OK : vol complet, trois atterrissages, trou GPS, trace vide, sans route, carnet, GPX, partage et affichage responsive.');
