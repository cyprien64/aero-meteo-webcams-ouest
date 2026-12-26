// Teste l’écran de fiabilité aux largeurs téléphone et ordinateur, sans trafic extérieur.
// Usage : node tests/fiabilite_test.mjs [dossier du site] [port]. CHROMIUM_PATH peut désigner Chromium.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';

const ROOT = process.argv[2] || '.', PORT = +(process.argv[3] || 8796);
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8', '.css': 'text/css; charset=utf-8' };
const server = createServer(async (req, res) => {
  const p = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^(\.\.[/\\])+/, '');
  try {
    const body = await readFile(join(ROOT, p.endsWith('/') ? p + 'index.html' : p));
    res.writeHead(200, { 'Content-Type': TYPES[extname(p)] || 'application/octet-stream' });
    res.end(body);
  } catch { res.writeHead(404); res.end(); }
});
await new Promise((ok, ko) => server.once('error', ko).listen(PORT, ok));
let pw;
try { pw = await import('playwright'); } catch { pw = await import('playwright-core'); }

const problems = [], externes = [];
try {
  const browser = await pw.chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
  try {
    for (const width of [390, 1440]) {
      // waitForFunction de Playwright passe par eval, interdit sur le site ; la vraie sécurité est vérifiée dans repeter_test (« ecrans »)
      const context = await browser.newContext({ bypassCSP: true, viewport: { width, height: 900 }, serviceWorkers: 'block' });
      const page = await context.newPage();
      await context.route('**/*', (route) => {
        const url = new URL(route.request().url());
        if (url.origin === `http://localhost:${PORT}`) return route.continue();
        if (/open-meteo\.com/.test(url.hostname)) return route.fulfill({ status: 429, body: '{"error":true}' });
        externes.push(url.href);
        return route.abort();
      });
      await page.goto(`http://localhost:${PORT}/map.html?skin=redesign`, { waitUntil: 'domcontentloaded' });
      await page.waitForFunction(() => window.AWW && window.AWW.store, { timeout: 30000 });
      let sansNouveauxAppels = 0, nombreAppels = externes.length;
      for (let i = 0; i < 50 && sansNouveauxAppels < 5; i++) {
        await page.waitForTimeout(200);
        if (externes.length === nombreAppels) sansNouveauxAppels++;
        else { nombreAppels = externes.length; sansNouveauxAppels = 0; }
      }
      const appelsAvantEcran = new Set(externes);
      await page.addStyleTag({ url: `http://localhost:${PORT}/redesign/fiabilite.css` });
      await page.addScriptTag({ url: `http://localhost:${PORT}/redesign/fiabilite.js` });
      await page.evaluate(() => {
        const jours = { '2026-12-01': { '3': { juste: 18, optimiste: 2, pessimiste: 1, non_verifie: 3 },
          '6': { juste: 4, optimiste: 1, pessimiste: 1, non_verifie: 2 }, '12': { juste: 1, non_verifie: 2 } } };
        const box = document.createElement('div');
        box.id = 'fiabilite-test'; document.body.append(box);
        window.AWW_fiabilite(box, { icao: 'LFXX', etat: { version: 1, jours } });
      });
      const resultat = await page.evaluate(() => {
        const box = document.querySelector('#fiabilite-test');
        return { texte: box.innerText, largeur: box.scrollWidth, viewport: innerWidth,
          barres: box.querySelectorAll('[role="img"]').length, local: AWW.store.get('fiabilite-LFXX', {}) };
      });
      if (!resultat.texte.includes('La prévision disait vrai')) problems.push(`${width}px : titre absent`);
      if (resultat.texte.includes('Pas encore assez de recul')) problems.push(`${width}px : message affiché malgré plus de 20 vérifications`);
      if (resultat.barres !== 3) problems.push(`${width}px : ${resultat.barres} barres au lieu de 3`);
      if (resultat.largeur > resultat.viewport) problems.push(`${width}px : contenu déborde`);
      if (!resultat.local.jours) problems.push(`${width}px : état non enregistré dans AWW.store`);
      await page.evaluate(() => window.AWW_fiabilite(document.querySelector('#fiabilite-test'), {
        icao: 'LFXX', etat: { version: 1, jours: { '2026-12-01': { '3': { juste: 17, optimiste: 1, non_verifie: 2 } } } },
      }));
      const recul = await page.locator('#fiabilite-test').innerText();
      if (!recul.includes('Pas encore assez de recul')) problems.push(`${width}px : seuil des 20 absent`);
      if (recul.includes('%')) problems.push(`${width}px : pourcentage affiché avant 20 vérifications`);
      if (externes.some((url) => !appelsAvantEcran.has(url))) problems.push(`${width}px : l’écran déclenche une requête extérieure`);
      const stockage = await page.evaluate(() => {
        const box = document.querySelector('#fiabilite-test'), set = AWW.store.set;
        AWW.store.set = () => {};
        window.AWW_fiabilite(box, { icao: 'LFYY', etat: { jours: {} } });
        AWW.store.set = set;
        const plein = box.innerText;
        localStorage.setItem('aww.fiabilite-LFZZ', '{');
        window.AWW_fiabilite(box, { icao: 'LFZZ' });
        return { plein, illisible: box.innerText };
      });
      if (!stockage.plein.includes('stockage local plein ou illisible')) problems.push(`${width}px : stockage plein silencieux`);
      if (!stockage.illisible.includes('données locales sont illisibles')) problems.push(`${width}px : état local illisible silencieux`);
      await context.close();
    }
  } finally { await browser.close(); }
} catch (e) { problems.push(e.message.split('\n')[0]); }
finally { await new Promise((ok) => server.close(ok)); }

if (problems.length) {
  console.log(`${problems.length} problème(s) :\n - ${problems.join('\n - ')}\nÉCHEC.`);
  process.exit(1);
}
console.log('OK : écran et stockage vérifiés à 390 et 1440 px, sans trafic extérieur.');
