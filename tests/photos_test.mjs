// Teste les « Photos du vol » sans requête extérieure.
// Usage : node tests/photos_test.mjs [dossier du site] [port]. BROWSERS=chromium,webkit ; CHROMIUM_PATH.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';

const ROOT = process.argv[2] || '.', PORT = +(process.argv[3] || 8796);
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png' };
const server = createServer(async (req, res) => {
  const p = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^(\.\.[/\\])+/, '');
  try {
    const body = await readFile(join(ROOT, p.endsWith('/') ? p + 'index.html' : p));
    res.writeHead(200, { 'Content-Type': TYPES[extname(p)] || 'application/octet-stream' });
    res.end(body);
  } catch { res.writeHead(404); res.end(); }
});
await new Promise((ok, ko) => server.once('error', ko).listen(PORT, ok));
const port = server.address().port;
let pw;
try { pw = await import('playwright'); } catch { pw = await import('playwright-core'); }

const problems = [], trace = [[Date.now(), 46.5, -1.5, 1200, 80], [Date.now() + 60000, 46.7, -1.2, 1500, 90]];
const image = await (async () => {
  const browser = await pw.chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
  try {
    const page = await browser.newPage();
    return await page.evaluate(() => {
      const c = document.createElement('canvas'); c.width = 2200; c.height = 1100;
      const x = c.getContext('2d'); x.fillStyle = '#d58648'; x.fillRect(0, 0, c.width, c.height);
      return c.toDataURL('image/png').split(',')[1];
    });
  } finally { await browser.close(); }
})();
const imageFile = { name: 'photo-test.png', mimeType: 'image/png', buffer: Buffer.from(image, 'base64') };

async function lance(browser, width) {
  // waitForFunction de Playwright passe par eval, interdit sur le site ; la vraie sécurité est vérifiée dans repeter_test (« ecrans »)
  const nom = `${width}px`, ctx = await browser.newContext({ bypassCSP: true, viewport: { width, height: 900 }, serviceWorkers: 'block', locale: 'fr-FR' }), page = await ctx.newPage();
  const sorties = [];
  await ctx.route('**/*', async (route) => {
    const url = new URL(route.request().url());
    if (url.origin === `http://localhost:${port}`) return route.continue();
    if (/open-meteo\.com/i.test(url.hostname)) return route.fulfill({ status: 429, contentType: 'application/json', body: '{"error":true}' });
    if (!/elevation-tiles-prod/.test(url.hostname)) sorties.push(url.href);   // relief du fond de carte : se charge quand il veut, sans rapport avec les photos
    return route.abort();
  });
  const dit = (ok, detail) => { if (!ok) problems.push(`[${nom}] ${detail}`); };
  try {
    await page.goto(`http://localhost:${port}/map.html?skin=redesign`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.AWW && window.AWW.map && window.AWW_kit, { timeout: 30000 });
    const avantPhotos = sorties.length;
    await page.addStyleTag({ url: `http://localhost:${port}/redesign/photos.css` });
    await page.addScriptTag({ url: `http://localhost:${port}/redesign/photos.js` });
    await page.evaluate(async (line) => {
      window.AWW_confirm = async () => true;
      const box = document.createElement('div'); box.id = 'photos-box'; document.body.append(box);
      await window.AWW_photos.montre(box, 'VOL-TEST', line);
      window.__photosTrace = line;
    }, trace);
    const prend = async (position, vol = 'VOL-TEST') => {
      const avant = await page.evaluate((v) => JSON.parse(localStorage.getItem('aww.photos') || '[]').filter((p) => p.vol === v).length, vol);
      const chooser = page.waitForEvent('filechooser');
      await page.evaluate((args) => window.AWW_photos.prendre(args.vol, args.position), { position, vol });
      await (await chooser).setFiles(imageFile);
      await page.waitForFunction(({ v, n }) => {
        const status = document.querySelector('.aww-photos-status')?.textContent || '', count = JSON.parse(localStorage.getItem('aww.photos') || '[]').filter((p) => p.vol === v).length;
        return (count > n && status.includes('gardée')) || /Stockage plein|n’a pas été gardée/.test(status);
      }, { v: vol, n: avant });
      return await page.evaluate((v) => ({ status: document.querySelector('.aww-photos-status')?.textContent, refs: JSON.parse(localStorage.getItem('aww.photos') || '[]').filter((p) => p.vol === v).length }), vol);
    };

    const maintenant = await page.evaluate(() => Date.now());
    await prend({ t: maintenant - 120000, p: [45.2, -0.8], alt: 2400 });
    const connu = await page.evaluate(async () => {
      const l = JSON.parse(localStorage.getItem('aww.photos'));
      const db = await new Promise((ok, ko) => { const r = indexedDB.open('aww-photos'); r.onsuccess = () => ok(r.result); r.onerror = () => ko(r.error); });
      const rec = await new Promise((ok, ko) => { const r = db.transaction('photos').objectStore('photos').get(l[0].id); r.onsuccess = () => ok(r.result); r.onerror = () => ko(r.error); });
      return { meta: l[0], type: rec.blob.type, size: rec.blob.size, dimensions: await createImageBitmap(rec.blob).then((b) => { const d = [b.width, b.height]; b.close(); return d; }) };
    });
    dit(JSON.stringify(connu.meta.p) === '[45.2,-0.8]' && connu.meta.alt === 2400, `position connue non gardée : ${JSON.stringify(connu.meta)}`);
    dit(connu.type === 'image/jpeg' && connu.dimensions[0] === 1600 && connu.dimensions[1] === 800, `image non réduite en JPEG : ${JSON.stringify(connu)}`);
    await prend({ t: maintenant - 125000, p: [45.3, -0.9], alt: 2500 });

    const refEstime = await prend(null, 'VOL-ESTIME');
    dit(refEstime.refs === 1, `photo estimée non enregistrée : ${JSON.stringify(refEstime)}`);
    const estime = await page.evaluate(async () => {
      const b = document.createElement('div'); document.body.append(b);
      await window.AWW_photos.montre(b, 'VOL-ESTIME', [[Date.now() + 3000, 44.8, -1.1, 1800, 75]]);
      return { text: b.textContent, marker: b.querySelectorAll('.aww-photo-marker').length };
    });
    dit(/Lieu estimé/.test(estime.text) && estime.marker === 1, `lieu estimé absent : ${estime.text}`);

    const refInconnu = await prend(null, 'VOL-INCONNU');
    dit(refInconnu.refs === 1, `photo inconnue non enregistrée : ${JSON.stringify(refInconnu)}`);
    const inconnu = await page.evaluate(async () => {
      const b = document.createElement('div'); document.body.append(b);
      await window.AWW_photos.montre(b, 'VOL-INCONNU', []);
      return b.textContent;
    });
    dit(/Lieu inconnu/.test(inconnu), `lieu inconnu absent : ${inconnu}`);

    await page.evaluate(async () => {
      const b = document.querySelector('#photos-box');
      await window.AWW_photos.montre(b, 'VOL-TEST', window.__photosTrace);
      b.querySelector('.aww-photo-thumb').click();
    });
    const modal = page.locator('.aww-photo-lightbox');
    dit(await modal.count() === 1, 'la galerie plein écran ne s’ouvre pas');
    const zoom = await page.locator('#photos-box .leaflet-control-zoom a').evaluateAll((els) => els.map((e) => { const r = e.getBoundingClientRect(), c = getComputedStyle(e); return [r.width, r.height, c.minWidth, c.minHeight]; }));
    dit(zoom.length === 2 && zoom.every(([w, h, mw, mh]) => parseFloat(mw) >= 44 && parseFloat(mh) >= 44 && (!w || (w >= 44 && h >= 44))), `touches de zoom trop petites : ${JSON.stringify(zoom)}`);
    await page.keyboard.press('ArrowRight');
    dit(await page.locator('.aww-photo-lightbox figure img').getAttribute('alt') === 'Photo 2', 'la photo suivante ne s’affiche pas');
    await page.keyboard.press('ArrowLeft');
    dit(await page.locator('.aww-photo-lightbox figure img').getAttribute('alt') === 'Photo 1', 'la photo précédente ne s’affiche pas');
    await page.keyboard.press('Escape');
    dit(await modal.count() === 0, 'Échap ne ferme pas la galerie');

    await page.evaluate(() => {
      Object.defineProperty(navigator, 'canShare', { configurable: true, value: () => true });
      Object.defineProperty(navigator, 'share', { configurable: true, value: async (data) => { window.__partage = data; } });
      document.querySelector('#photos-box .aww-photo-thumb').click();
    });
    await page.locator('.aww-photo-lightbox [data-a=share]').click();
    const partage = await page.evaluate(async () => {
      const f = window.__partage.files[0], bytes = new Uint8Array(await f.arrayBuffer());
      let exif = false; for (let i = 0; i + 1 < bytes.length; i++) if (bytes[i] === 255 && bytes[i + 1] === 225) exif = true;
      return { type: f.type, exif, count: window.__partage.files.length };
    });
    dit(partage.type === 'image/jpeg' && !partage.exif && partage.count === 1, `fichier partagé avec mauvais type/métadonnées : ${JSON.stringify(partage)}`);
    await page.keyboard.press('Escape');

    await page.evaluate(() => { window.AWW_confirm = async () => false; });
    const annule = await page.evaluate(async () => {
      const ok = await window.AWW_photos.efface('VOL-TEST');
      return { ok, n: JSON.parse(localStorage.getItem('aww.photos')).filter((p) => p.vol === 'VOL-TEST').length };
    });
    dit(!annule.ok && annule.n === 2, 'la suppression est passée malgré « Annuler »');

    const chooser = page.waitForEvent('filechooser');
    await page.evaluate(() => {
      const original = IDBDatabase.prototype.transaction;
      IDBDatabase.prototype.transaction = function () { throw new DOMException('stockage saturé', 'QuotaExceededError'); };
      window.__restaureTransaction = () => { IDBDatabase.prototype.transaction = original; };
      window.AWW_photos.prendre('VOL-PLEIN', null);
    });
    await (await chooser).setFiles(imageFile);
    await page.waitForFunction(() => document.querySelector('.aww-photos-status')?.textContent.includes('Stockage plein'));
    await page.evaluate(() => window.__restaureTransaction());
    dit(/Stockage plein/.test(await page.locator('.aww-photos-status').textContent()), 'le stockage plein n’est pas clairement signalé');
    const volume = await page.locator('.aww-photos-card .i-note').first().textContent();
    dit(/Mo sur cet appareil/.test(volume || ''), `taille totale absente : ${volume}`);

    const debordement = await page.evaluate(() => document.querySelector('.aww-photos').scrollWidth > document.querySelector('.aww-photos').clientWidth);
    dit(!debordement, 'l’écran déborde horizontalement');
    dit(sorties.length === avantPhotos, `requête extérieure ajoutée par les photos : ${sorties.slice(avantPhotos).join(', ')}`);
  } catch (e) {
    const state = await page.evaluate(() => ({ status: [...document.querySelectorAll('.aww-photos-status')].map((x) => x.textContent), refs: localStorage.getItem('aww.photos'), inputs: document.querySelectorAll('input[type=file]').length })).catch(() => null);
    problems.push(`[${nom}] ${e.stack || e.message} · ${JSON.stringify(state)}`);
  } finally { await ctx.close(); }
}

try {
  for (const name of (process.env.BROWSERS || 'chromium').split(',')) {
    const browser = await pw[name].launch(process.env.CHROMIUM_PATH && name === 'chromium' ? { executablePath: process.env.CHROMIUM_PATH } : {});
    try { for (const width of [390, 1440]) await lance(browser, width); }
    finally { await browser.close(); }
  }
} catch (e) { problems.push(e.message.split('\n')[0]); }
finally { await new Promise((ok) => server.close(ok)); }

if (problems.length) {
  console.log(`${problems.length} problème(s) :\n - ${problems.join('\n - ')}\nÉCHEC.`);
  process.exit(1);
}
console.log('OK : capture, réduction, position GPS/estimée/inconnue, partage sans EXIF, stockage plein, suppression annulée et affichages 390/1440 px vérifiés.');
