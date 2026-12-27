// Teste l'image souvenir dans la page redesign sans accès à un service extérieur.
// Usage : node tests/souvenir_test.mjs [dossier du site] [port]. BROWSERS=chromium,webkit ; CHROMIUM_PATH ; SHOT=<préfixe>.
import { createServer } from 'node:http';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { tmpdir } from 'node:os';

const ROOT = process.argv[2] || '.', PORT = +(process.argv[3] || 8796), SHOT = process.env.SHOT;
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png' };
const server = createServer(async (req, res) => {
  const p = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^(\.\.[/\\])+/, '');
  try { const body = await readFile(join(ROOT, p.endsWith('/') ? p + 'index.html' : p)); res.writeHead(200, { 'Content-Type': TYPES[extname(p)] || 'application/octet-stream' }); res.end(body); }
  catch { res.writeHead(404); res.end(); }
});
await new Promise((ok, ko) => server.once('error', ko).listen(PORT, ok));
const port = server.address().port;
let pw; try { pw = await import('playwright'); } catch { pw = await import('playwright-core'); }
const problems = [], flight = {
  titre: ('Vol de 200 caractères — ' + 'ciel et nuages '.repeat(20)).slice(0, 200),
  date: '2026-06-20T08:30:00Z',
  trace: [[0, 43.3, -0.4, 0, 0], [1, 43.5, -0.2, 1200, 80], [2, 43.42, -0.1, 800, 70], [3, 43.3, -0.4, 0, 0]],
  distance: '18 NM',
  duree: '24 min',
  terrains: [{ icao: 'LFAA', nom: 'Terrain inventé A', la: 43.3, lo: -0.4 }, { icao: 'LFBB', nom: 'Terrain inventé B', la: 43.5, lo: -0.2 }],
};

async function lance(browserName) {
  const browser = await pw[browserName].launch(process.env.CHROMIUM_PATH && browserName === 'chromium' ? { executablePath: process.env.CHROMIUM_PATH } : {});
  // waitForFunction de Playwright passe par eval, interdit sur le site ; la vraie sécurité est vérifiée dans repeter_test (« ecrans »)
  const context = await browser.newContext({ bypassCSP: true, viewport: { width: 390, height: 844 }, locale: 'fr-FR', serviceWorkers: 'block' });
  const page = await context.newPage(), dit = (ok, detail) => { if (!ok) problems.push(`[${browserName}] ${detail}`); };
  let etape = 'chargement';
  await context.route('**/*', (route) => {
    const url = new URL(route.request().url());
    if (url.origin === `http://localhost:${port}`) return route.continue();
    if (/open-meteo\.com/.test(url.hostname)) return route.fulfill({ status: 429, contentType: 'application/json', body: '{"error":true}' });
    return route.abort();
  });
  const tmp = await mkdtemp(join(tmpdir(), 'aww-souvenir-'));
  try {
    await page.goto(`http://localhost:${port}/map.html?skin=redesign`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.AWW && window.AWW_kit, { timeout: 30000 });
    await page.addScriptTag({ url: `http://localhost:${port}/redesign/souvenir.js` });
    await page.addStyleTag({ url: `http://localhost:${port}/redesign/souvenir.css` });
    await page.evaluate((data) => {
      const box = document.createElement('div'); box.id = 'aww-souvenir';
      Object.assign(box.style, { position: 'fixed', zIndex: '3000', inset: '0', width: '100%', maxWidth: 'none', overflow: 'auto', background: 'var(--aww-fond)' });
      document.body.append(box);
      window.AWW_souvenir(box, data);
    }, flight);
    for (const [width, height] of [[1080, 1080], [1080, 1920], [1600, 900]]) {
      etape = `format ${width}x${height}`;
      const format = await page.evaluate(([w, h]) => Object.entries(window.AWW_souvenir.formats).find(([, v]) => v[0] === w && v[1] === h)?.[0], [width, height]);
      await page.click(`[data-format="${format}"]`);
      dit(await page.evaluate(([w, h]) => { const c = document.querySelector('.s-canvas'); return c.width === w && c.height === h; }, [width, height]), `format PNG ${width} × ${height} incorrect`);
      dit(await page.evaluate((f) => window.AWW.store.get('souvenir', {}).format === f, format), `format ${format} non gardé sur l'appareil`);
      const downloadPromise = page.waitForEvent('download');
      await page.click('.s-enregistrer');
      const download = await downloadPromise, fichier = join(tmp, `${width}-${height}.png`);
      await download.saveAs(fichier);
      const png = await readFile(fichier);
      dit(png.toString('ascii', 1, 4) === 'PNG' && png.readUInt32BE(16) === width && png.readUInt32BE(20) === height, `taille exacte du PNG ${width} × ${height} incorrecte`);
    }
    etape = 'projection';
    dit(await page.evaluate(() => window.AWW_souvenir.projette([[43, -1], [44, 0], [43, -1]], 300, 200).points.length === 3), 'projection aller-retour incorrecte');
    dit(await page.evaluate(() => { const c = window.AWW_souvenir.projette([[43, -1], [43.01, -1], [43.01, -0.99], [43, -1]], 300, 200); return c.points.length === 4 && c.points[0].x === c.points[3].x && c.points[0].y === c.points[3].y; }), 'projection du tour de piste incorrecte');
    dit(await page.evaluate(() => document.querySelector('.s-canvas').toDataURL('image/png').startsWith('data:image/png;base64,')), 'PNG non généré');
    dit(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll('#aww-souvenir button')].every((b) => b.getBoundingClientRect().height >= 44)), 'débordement mobile ou bouton trop petit');
    dit(flight.titre.length === 200 && await page.evaluate(() => window.AWW_souvenir.ajuste('x'.repeat(200), 80, (s) => s.length * 10).endsWith('…')), 'titre long de 200 caractères non réduit avec « … »');
    const avecTitre = await page.evaluate(() => document.querySelector('.s-canvas').toDataURL());
    await page.click('[data-choix="titre"]');
    dit(await page.evaluate((avant) => !window.AWW.store.get('souvenir', {}).titre && !document.querySelector('.s-choix [data-choix="titre"]').checked && document.querySelector('.s-canvas').toDataURL() !== avant, avecTitre), 'choix du titre non appliqué ou non gardé');
    await page.click('[data-choix="titre"]');
    if (SHOT) await page.screenshot({ path: `${SHOT}-${browserName}-390.png` });

    etape = 'trace vide';
    await page.evaluate(() => window.AWW_souvenir(document.querySelector('#aww-souvenir'), { trace: [], terrains: [] }));
    dit(/Aucune trace/.test(await page.locator('.s-vide').textContent()), 'message pour la trace vide absent');
    etape = 'grand écran';
    await page.setViewportSize({ width: 1440, height: 900 }); await page.reload(); await page.waitForFunction(() => window.AWW && window.AWW_kit, { timeout: 30000 });
    await page.addScriptTag({ url: `http://localhost:${port}/redesign/souvenir.js` }); await page.addStyleTag({ url: `http://localhost:${port}/redesign/souvenir.css` });
    await page.evaluate((data) => {
      const box = document.createElement('div'); box.id = 'aww-souvenir';
      Object.assign(box.style, { position: 'fixed', zIndex: '3000', inset: '0', width: '100%', maxWidth: 'none', overflow: 'auto', background: 'var(--aww-fond)' });
      document.body.append(box); window.AWW_souvenir(box, data);
    }, flight);
    if (SHOT) await page.screenshot({ path: `${SHOT}-${browserName}-1440.png` });
    dit(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'débordement grand écran');
    dit(!/immatriculation|pilote/i.test(await page.locator('#aww-souvenir').innerText()), 'nom du pilote ou immatriculation exposé');
  } catch (e) { problems.push(`[${browserName}] ${etape} : ${e.message.split('\n')[0]}`); }
  finally { await context.close(); await browser.close(); await rm(tmp, { recursive: true, force: true }); }
}

try { for (const browser of (process.env.BROWSERS || 'chromium').split(',')) await lance(browser); }
catch (e) { problems.push(e.message.split('\n')[0]); }
finally { await new Promise((ok) => server.close(ok)); }
if (problems.length) { console.log(`${problems.length} problème(s) :\n - ${problems.join('\n - ')}\nÉCHEC.`); process.exit(1); }
console.log('OK : trace, trace vide, titre long, formats PNG et écrans 390/1440 px vérifiés.');
