// Écran « Mes terrains » : données inventées, aucun appel extérieur ; Open-Meteo répond 429.
// Usage : node tests/terrains_test.mjs [dossier du site] [port]. BROWSERS=chromium,webkit ; CHROMIUM_PATH ; SHOT=<préfixe>.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
const ROOT = process.argv[2] || '.', PORT = +(process.argv[3] || 8796), SHOT = process.env.SHOT;
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png' };
const server = createServer(async (q, r) => {
  const p = normalize(decodeURIComponent(new URL(q.url, 'http://x').pathname)).replace(/^(\.\.[/\\])+/, '');
  try { const b = await readFile(join(ROOT, p.endsWith('/') ? p + 'index.html' : p)); r.writeHead(200, { 'Content-Type': TYPES[extname(p)] || 'application/octet-stream' }); r.end(b); }
  catch { r.writeHead(404); r.end(); }
}).listen(PORT);
let pw; try { pw = await import('playwright'); } catch { pw = await import('playwright-core'); }
const problems = [];
const jourLocal = (t) => new Date(t - new Date(t).getTimezoneOffset() * 60000).toISOString().slice(0, 10);
const decale = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return jourLocal(d.getTime()); };

async function ecran(name, br, width, height) {
  // waitForFunction de Playwright passe par eval, interdit sur le site ; la vraie sécurité est vérifiée dans repeter_test (« ecrans »)
  const ctx = await br.newContext({ bypassCSP: true, viewport: { width, height }, locale: 'fr-FR' });
  await ctx.route('**/*', (route) => {
    const url = route.request().url();
    if (url.startsWith(`http://localhost:${PORT}/`)) return route.continue();
    if (/open-meteo\.com/.test(url)) return route.fulfill({ status: 429, contentType: 'application/json', body: '{"error":true}' });
    return route.abort();
  });
  const p = await ctx.newPage(), errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  p.on('console', (m) => { if (m.type() === 'error' && /terrains|Assertion/.test(m.text())) errs.push(m.text()); });
  await p.goto(`http://localhost:${PORT}/map.html?skin=redesign`);
  await p.waitForFunction(() => !!(window.AWW && window.AWW_kit && window.AWW.APTS));
  await p.addStyleTag({ url: `http://localhost:${PORT}/redesign/terrains.css` });
  await p.addScriptTag({ url: `http://localhost:${PORT}/redesign/terrains.js` });
  await p.evaluate(() => {
    window.AWW.APTS = [
      { icao: 'ALFA', name: 'Terrain Alpha', la: 43, lo: -1 },
      { icao: 'BRAV', name: 'Terrain Bravo', la: 43.5, lo: -.5 },
      { icao: 'CHAR', name: 'Terrain Charlie', la: 46, lo: 2 },
    ];
  });
  const dit = (ok, m) => { if (!ok) problems.push(`[${name}] ${m}`); };
  const jour = jourLocal(Date.now()), vieux = decale(-400), futur = decale(1);
  await p.evaluate(() => window.AWW_terrains(document.body, []));
  dit(await p.locator('#aww-ecran-terrains .t-stat strong').allTextContents().then((a) => a.slice(0, 3).join('|') === '0|0|0'), 'carnet vide : chiffres incorrects');
  dit(await p.locator('#aww-ecran-terrains').innerText().then((s) => /D'après les vols notés sur cet appareil/.test(s)), 'mention de source du carnet absente');
  await p.evaluate((d) => window.AWW_terrains(document.body, [{ d, n: 1, r: 'ALFA-BRAV' }]), jour);
  dit(await p.locator('#aww-ecran-terrains .t-stat strong').allTextContents().then((a) => a.slice(0, 3).join('|') === '2|1|1'), 'vol unique : terrains, vol ou atterrissage manquant');
  const carnet = [
    { d: jour, n: 3, r: 'ALFA-BRAV-CHAR' },
    { d: decale(-2), n: 2, r: 'ALFA-ALFA', reg: 'F-TEST' },
    { d: decale(-3), n: 4 },
    { d: decale(-4), n: 1, r: 'ZZZZ' },
    { d: vieux, n: 7, r: 'BRAV-CHAR' },
    { d: futur, n: 9, r: 'CHAR' },
    { d: '2026-02-31', n: 5, r: 'ALFA' },
    { d: jour, n: 1, r: '<img src=x onerror=alert(1)>' },
  ];
  await p.evaluate((log) => window.AWW_terrains(document.body, log), carnet);
  if (SHOT) await p.screenshot({ path: `${SHOT}-${name}-${width}.png` });
  let vals = await p.locator('#aww-ecran-terrains .t-stat strong').allTextContents();
  dit(vals.slice(0, 3).join('|') === '5|6|18' && vals[3] === '221 NM', `résumé complet inattendu : ${vals.join('|')}`);
  const texte = await p.locator('#aww-ecran-terrains').innerText();
  dit(/vol sans trajet/.test(texte) && /dans les vols et les atterrissages, pas dans les terrains/.test(texte), 'vol sans trajet non expliqué');
  dit(/ZZZZ · position inconnue/.test(texte), 'terrain inconnu non signalé');
  dit(/date future ou illisible/.test(texte), 'date future ou illisible non signalée');
  dit(!await p.locator('#aww-ecran-terrains img').count(), 'texte du carnet interprété comme du HTML');
  const libelles = await p.locator('#aww-ecran-terrains .t-repere span').allTextContents();
  dit(libelles.length === 3, `nombre de terrains affichés sur la carte : ${libelles.join(' | ')}`);
  dit(await p.locator('#aww-ecran-terrains .t-ligne').count() === 5, 'liste des terrains incomplète');
  await p.selectOption('#t-periode', '12m');
  vals = await p.locator('#aww-ecran-terrains .t-stat strong').allTextContents();
  dit(vals.slice(0, 3).join('|') === '5|5|11', `filtre 12 mois incorrect : ${vals.join('|')}`);
  await p.selectOption('#t-periode', 'annee');
  vals = await p.locator('#aww-ecran-terrains .t-stat strong').allTextContents();
  const an = [[0, 2, 4, -2], [0, 1, 2, -2], [0, 1, 4, -3], [1, 1, 1, -4]].reduce((s, [t, v, n, j], i) => (!i || decale(j).slice(0, 4) === jour.slice(0, 4) ? [s[0] + t, s[1] + v, s[2] + n] : s), [4, 0, 0]);   // début janvier : les vols d'il y a 2 à 4 jours sont de l'année d'avant
  dit(vals.slice(0, 3).join('|') === an.join('|'), `filtre année en cours incorrect : ${vals.join('|')}, attendu ${an.join('|')}`);
  await p.selectOption('#t-periode', 'tout');
  await p.evaluate(() => {
    const old = window.AWW.L.Map.prototype.setView;
    window.__terrainViews = [];
    window.AWW.L.Map.prototype.setView = function (centre, zoom, options) { window.__terrainViews.push(centre); return old.call(this, centre, zoom, options); };
  });
  await p.locator('#aww-ecran-terrains [data-code="ALFA"]').click();
  dit(await p.evaluate(() => window.__terrainViews.some((p) => Array.isArray(p) && p[0] === 43 && p[1] === -1)), 'appui sur terrain : recentrage impossible');
  dit(await p.evaluate(() => { const m = window.AWW.map; return !!m && !!document.querySelector('#aww-ecran-terrains .leaflet-container'); }), 'carte Leaflet non affichée');
  dit(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `débordement horizontal à ${width}px`);
  dit(await p.evaluate(() => [...document.querySelectorAll('#aww-ecran-terrains button, #aww-ecran-terrains select')].every((x) => x.getBoundingClientRect().height >= 44)), 'commande trop petite');
  const start = await p.evaluate(() => performance.now());
  await p.evaluate((date) => window.AWW_terrains(document.body, Array.from({ length: 300 }, (_, i) => ({ d: date, n: 1, r: 'ALFA-BRAV' }))), jour);
  const duree = await p.evaluate((t) => performance.now() - t, start);
  vals = await p.locator('#aww-ecran-terrains .t-stat strong').allTextContents();
  dit(vals.slice(0, 3).join('|') === '2|300|300', `300 vols mal comptés : ${vals.join('|')}`);
  dit(duree < 1000, `300 vols affichés en ${duree.toFixed(0)} ms (limite 1 s)`);
  await p.keyboard.press('Escape');
  dit(await p.locator('#aww-ecran-terrains').isHidden(), 'Échap ne ferme pas l’écran');
  errs.forEach((e) => problems.push(`[${name}] ${e}`));
  await ctx.close();
}

for (const name of (process.env.BROWSERS || 'chromium').split(',')) {
  const br = await pw[name].launch(process.env.CHROMIUM_PATH && name === 'chromium' ? { executablePath: process.env.CHROMIUM_PATH } : {});
  await ecran(name, br, 390, 844).catch((e) => problems.push(`[${name}] téléphone : ${e.message.split('\n')[0]}`));
  await ecran(name, br, 1440, 900).catch((e) => problems.push(`[${name}] ordinateur : ${e.message.split('\n')[0]}`));
  await br.close();
}
server.close();
if (problems.length) { console.log(`${problems.length} problème(s) :\n - ${problems.join('\n - ')}\nÉCHEC.`); process.exit(1); }
console.log('OK : terrains, filtres, dates, trajets inconnus, sécurité, affichage mobile/ordinateur et 300 vols.');
