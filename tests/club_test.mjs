// Teste l’écran club sans service extérieur ; Open-Meteo répond toujours 429.
// Usage : node tests/club_test.mjs [dossier du site] [port]. BROWSERS=chromium ; CHROMIUM_PATH.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';

const ROOT = process.argv[2] || '.', PORT = +(process.argv[3] || 8796);
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png' };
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

const problems = [], pageErrors = [];
async function ouvre(browser, viewport, horloge = false) {
  // waitForFunction de Playwright passe par eval, interdit sur le site ; la vraie sécurité est vérifiée dans repeter_test (« ecrans »)
  const ctx = await browser.newContext({ bypassCSP: true, serviceWorkers: 'block', locale: 'fr-FR', viewport });
  if (horloge) await ctx.clock.install({ time: new Date('2026-12-26T20:00:00Z') });
  await ctx.addInitScript(() => {
    localStorage.setItem('aww.tourDone', '1'); localStorage.setItem('aww.debut', '"carte"');
    localStorage.setItem('aww.newsSeen', '999');
    window.__activeTimers = new Map();
    window.__clubTimers = new Map();
    const interval = window.setInterval.bind(window), timeout = window.setTimeout.bind(window);
    const clearInterval = window.clearInterval.bind(window), clearTimeout = window.clearTimeout.bind(window);
    const ajoute = (id, genre, ms, club) => {
      window.__activeTimers.set(id, [genre, ms]);
      if (club) window.__clubTimers.set(id, [genre, ms]);
    };
    window.setInterval = (f, ms, ...args) => {
      const club = new Error().stack.includes('redesign/club.js');
      const id = interval(f, ms, ...args); ajoute(id, 'interval', ms, club); return id;
    };
    window.clearInterval = (id) => { window.__activeTimers.delete(id); window.__clubTimers.delete(id); clearInterval(id); };
    window.setTimeout = (f, ms, ...args) => {
      const club = new Error().stack.includes('redesign/club.js');
      let id;
      id = timeout(() => { window.__activeTimers.delete(id); window.__clubTimers.delete(id); f(...args); }, ms);
      ajoute(id, 'timeout', ms, club);
      return id;
    };
    window.clearTimeout = (id) => { window.__activeTimers.delete(id); window.__clubTimers.delete(id); clearTimeout(id); };
    window.__wakeRequests = 0;
    Object.defineProperty(navigator, 'wakeLock', { configurable: true, value: {
      request: async () => {
        window.__wakeRequests++;
        return { addEventListener() {}, release: async () => {} };
      },
    } });
    Object.defineProperty(navigator, 'serviceWorker', { configurable: true, value: {
      controller: null, register: async () => { throw new Error('test sans service worker'); }, addEventListener() {},
    } });
  });
  await ctx.route('**/*', async (route) => {
    const url = new URL(route.request().url());
    if (url.origin === `http://localhost:${port}`) return route.continue();
    if (/open-meteo\.com/.test(url.hostname)) return route.fulfill({ status: 429, contentType: 'application/json', body: '{"error":true}' });
    return route.abort();
  });
  const page = await ctx.newPage(), erreurs = [];
  if (horloge) await page.clock.pauseAt(new Date(await page.evaluate(() => Date.now() + 60000)));
  page.on('pageerror', (e) => { erreurs.push(e.message); pageErrors.push(e.message); });
  await page.goto(`http://localhost:${port}/map.html?skin=redesign`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.AWW && window.AWW_kit, { timeout: 30000 });
  await page.addStyleTag({ url: `http://localhost:${port}/redesign/club.css` });
  await page.addScriptTag({ url: `http://localhost:${port}/redesign/club.js` });
  return { ctx, page, erreurs };
}
const dit = (ok, detail) => { if (!ok) problems.push(detail); };
const fixture = (page) => page.evaluate(() => {
  const now = Math.floor(Date.now() / 1000);
  window.__metars = {
    LFBP: { icaoId: 'LFBP', rawOb: 'METAR LFBP 262000Z 27008KT 5000 BKN020 12/10 Q1012 <img id="club-xss" src=x onerror=alert(1)>', obsTime: now - 60, clouds: [{ cover: 'BKN', base: 2000 }], wdir: 270, wspd: 8, wgst: 14, visib: 5, temp: 12, altim: 1012, fltCat: 'VFR' },
    LFBZ: { icaoId: 'LFBZ', rawOb: 'METAR LFBZ 261800Z 22012KT 3000 OVC008 8/7 Q1008', obsTime: now - 91 * 60, clouds: [{ cover: 'OVC', base: 800 }], wdir: 220, wspd: 12, wgst: 18, visib: 1.86, temp: 8, altim: 1008, fltCat: 'IFR' },
  };
  window.__refreshCalls = 0;
  window.__refreshTimes = [];
  window.__refreshFail = false;
  window.__clubHandle = window.AWW_club({
    terrains: ['LFBP', 'LFBZ', 'LFXX'],
    webcams: [
      { nom: 'Webcam test cassée', url: `${location.origin}/cams/absente.jpg`, t: 'heure inconnue' },
      { nom: 'Deuxième webcam', url: `${location.origin}/cams/autre.jpg` },
    ],
    metar: (icao) => window.__metars[icao] || null,
    rafraichir: () => { window.__refreshCalls++; window.__refreshTimes.push(Date.now()); return window.__refreshFail ? Promise.reject(new Error('échec simulé')) : Promise.resolve(); },
  });
});

async function scenarios(browser) {
  const { ctx, page, erreurs } = await ouvre(browser, { width: 390, height: 844 }, true);
  try {
    await fixture(page);
    await page.waitForSelector('#aww-club .c-titre');
    await page.waitForFunction(() => window.__refreshCalls === 1);
    await page.keyboard.press('Tab');
    dit(await page.evaluate(() => document.activeElement.closest('#aww-club') !== null), 'Tab quitte le dialogue club');
    await page.keyboard.press('Shift+Tab');
    dit(await page.evaluate(() => document.activeElement.matches('#aww-club [data-action="quitter"]')), 'Shift+Tab ne revient pas au dernier bouton');
    await page.keyboard.press('Tab');
    dit(await page.evaluate(() => document.activeElement.closest('#aww-club') !== null), 'Tab ne revient pas dans le dialogue club');
    dit(await page.locator('#aww-club .c-titre').innerText().then((x) => x.includes('LFBP')), 'terrain initial absent');
    dit(await page.locator('#aww-club .c-categorie').innerText().catch(() => '') === 'VFR', 'catégorie récente absente');
    dit(await page.locator('#aww-club #club-xss').count() === 0 && await page.locator('#aww-club .c-brut').innerText().then((x) => x.includes('<img id="club-xss"')), 'METAR brut non échappé');
    dit(await page.locator('#aww-club .c-mesure').count() === 5, 'mesures météo incomplètes');
    const visibility = await page.locator('#aww-club .c-mesure').nth(1).innerText();
    dit(/8(?:,0)? km/.test(visibility), `visibilité en km incorrecte : ${visibility}`);
    await page.keyboard.press('ArrowRight');
    dit(await page.locator('#aww-club .c-age').innerText().then((x) => /ancien/.test(x)), 'METAR de plus de 90 min non signalé');
    dit(await page.locator('#aww-club .c-categorie').count() === 0, 'couleur de catégorie conservée pour un METAR ancien');
    dit(await page.locator('#aww-club .c-vieux').count() === 1, 'carte ancienne non désaturée');
    await page.keyboard.press('ArrowRight');
    dit(await page.locator('#aww-club .c-age').innerText().catch(() => '') === 'pas de METAR', 'METAR absent non signalé');
    await page.keyboard.press('ArrowRight');
    await page.waitForSelector('#aww-club .c-carte-cam');
    await page.waitForFunction(() => !document.querySelector('#aww-club .c-erreur-cam').hidden);
    dit(await page.locator('#aww-club .c-erreur-cam').innerText().then((x) => /indisponible/.test(x)), 'erreur webcam sans message');
    const image = await page.locator('#aww-club img').elementHandle();
    await page.keyboard.press('ArrowRight');
    dit(await page.locator('#aww-club img').count() === 1, 'plusieurs images webcam gardées dans le DOM');
    await page.keyboard.press('ArrowRight');
    dit(await page.locator('#aww-club img').count() === 0 && await image.evaluate((img) => !img.hasAttribute('src')), 'image webcam précédente non libérée');

    await page.locator('#aww-club .c-pause').click();
    dit(await page.locator('#aww-club .c-pause').getAttribute('aria-pressed') === 'true', 'pause au toucher inopérante');
    await page.locator('#aww-club .c-reglages summary').click();
    await page.locator('#aww-club .c-choix input[value="LFBZ"]').uncheck();
    await page.locator('#aww-club .c-form select').selectOption('30');
    await page.locator('#aww-club .c-form button[type="submit"]').click();
    dit(await page.evaluate(() => localStorage.getItem('aww.club.duree') === '30' && JSON.parse(localStorage.getItem('aww.club.terrains')).includes('LFBP') && !JSON.parse(localStorage.getItem('aww.club.terrains')).includes('LFBZ')), 'réglages non enregistrés par AWW.store');
    await page.evaluate(() => { window.__storeSet = window.AWW.store.set; window.AWW.store.set = () => {}; });
    await page.locator('#aww-club .c-form select').selectOption('60');
    await page.locator('#aww-club .c-form button[type="submit"]').click();
    dit(await page.locator('#aww-club .c-stockage').innerText().then((x) => /Stockage plein ou illisible/.test(x)), 'échec de sauvegarde sans message');
    await page.evaluate(() => { window.AWW.store.set = window.__storeSet; });

    await page.keyboard.press('ArrowLeft');
    await page.waitForFunction(() => {
      const e = document.querySelector('#aww-club .c-erreur-cam');
      return e && !e.hidden;
    });
    const success = await page.locator('#aww-club .c-actualisation').innerText();
    await page.evaluate(() => { window.__refreshFail = true; });
    await page.clock.runFor(299999);
    dit(await page.evaluate(() => window.__refreshCalls) === 1, `rafraîchissement tenté avant 5 min : ${await page.evaluate(() => JSON.stringify(window.__refreshTimes))}`);
    await page.clock.runFor(1000);
    dit(await page.evaluate(() => window.__refreshCalls) === 2, `rafraîchissement absent après 5 min : appels ${await page.evaluate(() => window.__refreshCalls)} · heures ${await page.evaluate(() => JSON.stringify(window.__refreshTimes))}`);
    const echec = await page.locator('#aww-club .c-actualisation').innerText();
    dit(echec.includes('Échec') && echec.includes(success.replace(/^Dernière mise à jour réussie : /, '').split(' · ')[0]), `dernier succès perdu ou échec non signalé : ${echec}`);

    const avant = await page.evaluate(() => ({ elements: document.querySelectorAll('#aww-club *').length, images: document.querySelectorAll('#aww-club img').length, timers: window.__clubTimers.size }));
    await page.clock.runFor(2 * 60 * 60 * 1000);
    const apres = await page.evaluate(() => ({ elements: document.querySelectorAll('#aww-club *').length, images: document.querySelectorAll('#aww-club img').length, timers: window.__clubTimers.size }));
    dit(JSON.stringify(avant) === JSON.stringify(apres), `minuteurs ou éléments instables après 2 h : ${JSON.stringify(avant)} → ${JSON.stringify(apres)}`);
    dit(await page.evaluate(() => window.__refreshTimes.every((t, i, a) => !i || t - a[i - 1] >= 5 * 60 * 1000)), 'rafraîchissements espacés de moins de 5 min');
    dit(await page.evaluate(() => window.__wakeRequests >= 1), 'wakeLock non demandé');
    dit(await page.evaluate(() => { document.dispatchEvent(new Event('visibilitychange')); return window.__wakeRequests >= 2; }), 'wakeLock non redemandé au retour');
    await page.keyboard.press('Escape');
    dit(await page.locator('#aww-club').count() === 0, 'Échap ne ferme pas l’écran');
    dit(await page.evaluate(() => window.__clubTimers.size) === 0, 'minuteurs non libérés à la fermeture');
    await page.evaluate(() => {
      const get = Storage.prototype.getItem;
      Storage.prototype.getItem = function (key) { if (key.startsWith('aww.club.')) throw new Error('stockage simulé indisponible'); return get.call(this, key); };
      window.__clubHandle = window.AWW_club({ terrains: ['LFBP'], metar: () => null, rafraichir: () => Promise.resolve() });
    });
    dit(await page.locator('#aww-club .c-actualisation').innerText().then((x) => /Stockage indisponible ou illisible/.test(x)), 'stockage illisible sans message');
    await page.evaluate(() => window.__clubHandle.close());
    dit(erreurs.length === 0, `erreur JavaScript : ${erreurs.join(' ; ')}`);
  } finally { await ctx.close(); }
}

async function dimensions(browser, viewport) {
  const { ctx, page, erreurs } = await ouvre(browser, viewport);
  try {
    await fixture(page);
    await page.waitForSelector('#aww-club .c-titre');
    const resultat = await page.evaluate(() => {
      const root = document.querySelector('#aww-club');
      return { largeurEcran: innerWidth, largeurDocument: document.documentElement.scrollWidth, largeurRacine: root.scrollWidth, hauteurRacine: root.scrollHeight, hauteurVue: root.clientHeight };
    });
    dit(resultat.largeurDocument <= resultat.largeurEcran + 1 && resultat.largeurRacine <= resultat.largeurEcran + 1, `débordement horizontal à ${viewport.width}×${viewport.height} : ${JSON.stringify(resultat)}`);
    dit(resultat.hauteurRacine <= resultat.hauteurVue + 1, `débordement vertical à ${viewport.width}×${viewport.height} : ${JSON.stringify(resultat)}`);
    dit(erreurs.length === 0, `erreur JavaScript à ${viewport.width}×${viewport.height} : ${erreurs.join(' ; ')}`);
  } finally { await ctx.close(); }
}

try {
  for (const name of (process.env.BROWSERS || 'chromium').split(',')) {
    const browser = await pw[name].launch(process.env.CHROMIUM_PATH && name === 'chromium' ? { executablePath: process.env.CHROMIUM_PATH } : {});
    try {
      await scenarios(browser);
      for (const viewport of [{ width: 1440, height: 900 }, { width: 1920, height: 1080 }, { width: 1024, height: 768 }]) await dimensions(browser, viewport);
    } finally { await browser.close(); }
  }
} catch (e) { problems.push(e.stack.split('\n').slice(0, 3).join(' · '), ...pageErrors.slice(-3)); }
finally { await new Promise((ok) => server.close(ok)); }

if (problems.length) {
  console.log(`${problems.length} problème(s) :\n - ${problems.join('\n - ')}\nÉCHEC.`);
  process.exit(1);
}
console.log('OK : METAR frais/ancien/absent, webcams, réglages, cadence de 5 min, 24 h, réveil, clavier et dimensions.');
