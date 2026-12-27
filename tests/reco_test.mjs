// Teste « Reconnaître le terrain » sans accès réseau extérieur aux tuiles d'altitude simulées.
// Usage : node tests/reco_test.mjs [dossier du site] [port]. BROWSERS=chromium,webkit ; CHROMIUM_PATH.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { deflateSync } from 'node:zlib';

const ROOT = resolve(process.argv[2] || '.'), PORT = +(process.argv[3] || 8796);
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png' };
const server = createServer(async (req, res) => {
  const p = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^[/\\]+/, '');
  const file = resolve(join(ROOT, p || 'index.html'));
  if (file !== ROOT && !file.startsWith(ROOT + sep)) { res.writeHead(403); res.end(); return; }
  try { const body = await readFile(file); res.writeHead(200, { 'Content-Type': TYPES[extname(file)] || 'application/octet-stream' }); res.end(body); }
  catch { res.writeHead(404); res.end(); }
});
await new Promise((ok, ko) => server.once('error', ko).listen(PORT, ok));
const port = server.address().port;
let pw;
try { pw = await import('playwright'); } catch { pw = await import('playwright-core'); }

const problems = [], tileCalls = [];
const LAT = 43.38, LON = -.4186;
const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
function crc32(buf) { let c = 0xffffffff; for (const b of buf) c = crcTable[(c ^ b) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
function chunk(name, data) {
  const type = Buffer.from(name), body = Buffer.concat([type, data]), head = Buffer.alloc(4), tail = Buffer.alloc(4);
  head.writeUInt32BE(data.length); tail.writeUInt32BE(crc32(body));
  return Buffer.concat([head, body, tail]);
}
function terrainPng(z, x, y) {
  const n = 2 ** z, tx = (LON + 180) / 360 * n, lat = LAT * Math.PI / 180;
  const ty = (1 - Math.log(Math.tan(Math.PI / 4 + lat / 2)) / Math.PI) / 2 * n, cx = (tx - x) * 256, cy = (ty - y) * 256;
  const raw = Buffer.alloc(256 * (1 + 256 * 4));
  for (let py = 0; py < 256; py++) {
    const row = py * 1025; raw[row] = 0;
    for (let px = 0; px < 256; px++) {
      const d2 = (px - cx) ** 2 + (py - cy) ** 2, elev = Math.round(120 + Math.max(0, 1700 - d2 * .7)), v = elev + 32768, o = row + 1 + px * 4;
      raw[o] = Math.floor(v / 256); raw[o + 1] = v % 256; raw[o + 2] = 0; raw[o + 3] = 255;
    }
  }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(256, 0); ihdr.writeUInt32BE(256, 4); ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
async function ouvre(browser, width, failTiles = false) {
  // waitForFunction de Playwright passe par eval, interdit sur le site ; la vraie sécurité est vérifiée dans repeter_test (« ecrans »)
  const ctx = await browser.newContext({ bypassCSP: true, viewport: { width, height: 900 }, locale: 'fr-FR' }), page = await ctx.newPage();
  page.on('pageerror', (e) => problems.push(`[${width}px] erreur JS : ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'assert') problems.push(`[${width}px] ${m.text()}`); });
  await page.addInitScript(() => {
    const fetchSite = window.fetch.bind(window);
    window.__recoRequests = []; window.__recoTrack = false;
    window.fetch = (...args) => { if (window.__recoTrack) window.__recoRequests.push(String(args[0])); return fetchSite(...args); };
  });
  await page.route('**/*', async (route) => {
    const url = new URL(route.request().url());
    if (url.origin === `http://localhost:${port}` && url.pathname === '/redesign/relief.js') return route.fulfill({ status: 200, contentType: 'text/javascript', body: '' });
    if (url.origin === `http://localhost:${port}`) return route.continue();
    if (/open-meteo\.com/.test(url.hostname)) return route.fulfill({ status: 429, contentType: 'application/json', body: '{"error":true}' });
    if (url.hostname === 'elevation-tiles-prod.s3.amazonaws.com') {
      const m = url.pathname.match(/\/terrarium\/(\d+)\/(\d+)\/(\d+)\.png$/);
      if (!m) { problems.push(`URL de tuile inattendue : ${url}`); return route.abort(); }
      const [, z, x, y] = m.map(Number); tileCalls.push(url.pathname);
      return route.fulfill(failTiles ? { status: 503, body: 'indisponible' } : { status: 200, contentType: 'image/png', headers: { 'access-control-allow-origin': '*' }, body: terrainPng(z, x, y) });
    }
    return route.abort();
  });
  try {
    await page.goto(`http://localhost:${port}/map.html?skin=redesign`, { waitUntil: 'domcontentloaded' });
    await page.addStyleTag({ url: `http://localhost:${port}/redesign/reco.css` });
    await page.addScriptTag({ url: `http://localhost:${port}/redesign/reco.js` });
    const tileStart = tileCalls.length;
    await page.evaluate((withCap) => {
      const box = document.createElement('div'); box.id = 'reco-test'; box.style.cssText = 'position:fixed;z-index:2000;inset:0 auto auto 0;width:100vw;max-height:100vh;overflow:auto'; document.body.append(box);
      window.__recoRequests.length = 0; window.__recoTrack = true;
      window.AWW_reco(box, {
        icao: 'LFXX', nom: 'Terrain Inventé', la: 43.38, lo: -.4186, alt: 616,
        pistes: withCap ? [{ id: '13/31', h: [125, 305], l: 1300, w: 30, s: 'ASP' }] : [{ id: '01/19', h: null, l: 900, w: 20, s: 'GRS' }],
        obstacles: [{ la: 43.39, lo: -.4186, ft: 720, nom: '<Test & sommet>' }],
      });
    }, width === 1440);
    await page.waitForFunction(() => /Relief chargé|Relief indisponible/.test(document.querySelector('.reco-status')?.textContent || ''), null, { timeout: 15000 });
    const requests = await page.evaluate(() => window.__recoRequests.slice());
    dit(tileCalls.length - tileStart <= 16, `[${width}px] la vue a demandé ${tileCalls.length - tileStart} tuiles`);
    const external = requests.filter((url) => /^https?:/.test(url) && new URL(url, `http://localhost:${port}`).origin !== `http://localhost:${port}`);
    dit(external.every((url) => /^https:\/\/elevation-tiles-prod\.s3\.amazonaws\.com\/terrarium\/\d+\/\d+\/\d+\.png$/.test(url)), `[${width}px] requête extérieure autre que les tuiles : ${external.filter((url) => !/elevation-tiles-prod/.test(url)).join(', ')}`);
    return { ctx, page, requests };
  } catch (e) { await ctx.close(); throw e; }
}
function dit(ok, message) { if (!ok) problems.push(message); }

try {
  for (const name of (process.env.BROWSERS || 'chromium').split(',')) {
    const browser = await pw[name].launch(process.env.CHROMIUM_PATH && name === 'chromium' ? { executablePath: process.env.CHROMIUM_PATH } : {});
    try {
      const mobile = await ouvre(browser, 390);
      try {
        const page = mobile.page;
        const view = await page.evaluate(() => ({
          status: document.querySelector('.reco-status').textContent,
          caps: document.querySelectorAll('.reco-finals button').length,
          piste: document.querySelector('.reco').innerText.includes('Cap de piste non indiqué'),
          altitudes: [+document.querySelector('.reco-canvas').dataset.altitudeMin, +document.querySelector('.reco-canvas').dataset.altitudeMax],
          escaped: document.querySelector('.reco-obstacles').innerHTML.includes('&lt;Test &amp; sommet&gt;'),
          overflow: document.querySelector('.reco').scrollWidth <= document.querySelector('.reco').clientWidth,
          bearing: document.querySelector('.reco-canvas').dataset.bearing,
        }));
        dit(view.status.includes('Relief chargé'), `[390px] relief de la colline simulée non chargé : ${view.status}`);
        dit(view.caps === 0 && view.piste, `[390px] une piste sans cap doit être signalée et ne pas proposer de finale`);
        dit(view.altitudes[0] < view.altitudes[1], `[390px] la colline simulée n'apparaît pas dans les altitudes ${view.altitudes}`);
        dit(view.escaped, '[390px] le nom d’obstacle n’est pas échappé');
        dit(view.overflow, '[390px] le composant déborde de son conteneur');
        await page.locator('.reco-canvas').focus(); await page.keyboard.press('ArrowRight');
        dit(await page.locator('.reco-canvas').getAttribute('data-bearing') === '15', '[390px] la flèche droite ne fait pas tourner la vue');
        await page.keyboard.press('ArrowUp');
        dit(await page.locator('.reco input[type=range]').inputValue() === '1100', '[390px] la flèche haute ne change pas la hauteur de l’œil');
      } finally { await mobile.ctx.close(); }

      const desktop = await ouvre(browser, 1440);
      try {
        const page = desktop.page;
        dit(await page.locator('.reco').evaluate((e) => e.scrollWidth <= e.clientWidth), '[1440px] le composant déborde de son conteneur');
        dit(await page.locator('.reco-finals button').count() === 2, '[1440px] les deux caps connus doivent offrir une vue en finale');
        await page.getByRole('button', { name: 'Vue en finale 13' }).click();
        dit(await page.locator('.reco-canvas').getAttribute('data-bearing') === '125', '[1440px] la vue en finale 13 ne regarde pas vers le 125');
      } finally { await desktop.ctx.close(); }

      const failed = await ouvre(browser, 390, true);
      try {
        const status = await failed.page.locator('.reco-status').textContent();
        dit(status.includes('Aucun terrain plat'), `[tuile en erreur] un message sans faux relief plat est requis : ${status}`);
        dit(!await failed.page.locator('.reco-canvas').getAttribute('data-altitudeMin'), '[tuile en erreur] un relief incomplet a été dessiné');
        dit(await failed.page.locator('.reco-canvas').evaluate((c) => {
          const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
          for (let i = 3; i < d.length; i += 4) if (d[i]) return true;
          return false;
        }), '[tuile en erreur] le nord ne reste pas indiqué');
      } finally { await failed.ctx.close(); }
    } finally { await browser.close(); }
  }
} catch (e) { problems.push(e.message.split('\n')[0]); }
finally { await new Promise((ok) => server.close(ok)); }

if (problems.length) {
  console.log(`${problems.length} problème(s) :\n - ${problems.join('\n - ')}\nÉCHEC.`);
  process.exit(1);
}
console.log(`OK : colline simulée, piste sans cap, finales, rotation clavier, tuiles en erreur, 390/1440 px, ${tileCalls.length} tuiles et aucune autre requête extérieure.`);
