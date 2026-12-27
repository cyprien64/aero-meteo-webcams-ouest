// Teste « Me prévenir, même site fermé » sans appeler de service extérieur.
// Usage : node tests/veille_test.mjs [dossier du site] [port]. BROWSERS=chromium,webkit ; CHROMIUM_PATH.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';

const ROOT = process.argv[2] || '.', PORT = +(process.argv[3] || 8795);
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

const problems = [], WORKER = 'https://aero-meteo-mcp.aero-meteo-ouest.workers.dev';
const cases = [
  ['inscription puis arrêt', { permission: 'granted', hours: 5 }],
  ['autorisation refusée', { permission: 'denied', hours: 5 }],
  ['serveur en erreur', { permission: 'granted', hours: 5, error: true }],
  ['départ dans plus de 48 h', { permission: 'granted', hours: 49 }],
];

async function lanceCas(browser, nom, options) {
  const calls = [], ctx = await browser.newContext({ serviceWorkers: 'block', locale: 'fr-FR' });
  const page = await ctx.newPage();
  await ctx.addInitScript((permission) => {
    Object.defineProperty(window, 'Notification', { configurable: true, value: {
      permission: 'default',
      requestPermission: async () => permission,
    } });
    const mock = window.__veilleMock = { subscription: null, subscribe: 0, unsubscribe: 0 };
    const abonne = () => ({
      endpoint: 'https://push.example/abonnement',
      unsubscribe: async () => { mock.unsubscribe++; mock.subscription = null; return true; },
    });
    const pushManager = {
      getSubscription: async () => mock.subscription,
      subscribe: async () => { mock.subscribe++; mock.subscription = abonne(); return mock.subscription; },
    };
    Object.defineProperty(window, 'PushManager', { configurable: true, value: function PushManager() {} });
    Object.defineProperty(navigator, 'serviceWorker', { configurable: true, value: {
      ready: Promise.resolve({ pushManager }), controller: null, addEventListener() {}, register: async () => ({}),
    } });
  }, options.permission);
  await ctx.route('**/*', async (route) => {
    const url = new URL(route.request().url());
    if (url.origin === `http://localhost:${port}`) return route.continue();
    if (url.origin === WORKER) {
      let body = null;
      try { body = route.request().postDataJSON(); } catch {}
      if (url.pathname.startsWith('/veille')) calls.push({ path: url.pathname, method: route.request().method(), body });
      const code = url.pathname === '/veille/cle' ? 200 : url.pathname === '/veille' && options.error ? 503 : 200;
      const content = url.pathname === '/veille/cle'
        ? { cle: 'AQIDBA', pas: 30 }
        : url.pathname === '/veille/etat' ? { t: Date.now(), l: [{ k: 'metar', ok: true, d: 'répond' }, { k: 'flarm', ok: false, d: '<img src=x>' }] } : code === 503 ? { error: 'essai indisponible' } : { ok: true };
      return route.fulfill({ status: code, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(content) });
    }
    if (/open-meteo\.com/.test(url.hostname)) return route.fulfill({ status: 429, contentType: 'application/json', body: '{"error":true}' });
    return route.abort();
  });

  const dit = (ok, detail) => { if (!ok) problems.push(`[${nom}] ${detail}`); };
  try {
    await page.goto(`http://localhost:${port}/map.html?skin=redesign`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => typeof window.AWW_loadPrep === 'function', { timeout: 30000 });
    await page.evaluate(() => window.AWW_loadPrep());
    await page.waitForFunction(() => window.AWW && window.AWW.prep && window.AWW.prep.store, { timeout: 30000 });
    await page.addScriptTag({ url: `http://localhost:${port}/redesign/veille.js` });
    await page.evaluate((hours) => {
      window.AWW_LASTTRIP = [{
        depT: new Date(Date.now() + hours * 36e5),
        f: { dep: 'LFBP', arr: 'LFBZ', alt: 'LFBP' },
      }];
      const bouton = document.createElement('button'), statut = document.createElement('p');
      bouton.textContent = 'Me prévenir, même site fermé';
      bouton.id = 'veille-test';
      bouton.addEventListener('click', () => { window.__veillePending = window.AWW_veille(bouton, (t) => { statut.textContent = t; }); });
      statut.id = 'veille-statut';
      document.body.append(bouton, statut);
    }, options.hours);
    const appuie = async () => {
      await page.evaluate(() => document.querySelector('#veille-test').click());
      await page.evaluate(() => window.__veillePending);
    };

    await appuie();
    const premier = await page.evaluate(() => ({
      texte: document.querySelector('#veille-test').textContent,
      statut: document.querySelector('#veille-statut').textContent,
      garde: window.AWW.prep.store.get('veille', null),
      mock: { subscribe: window.__veilleMock.subscribe, unsubscribe: window.__veilleMock.unsubscribe },
      dep: window.AWW_LASTTRIP[0].depT.toISOString(),
    }));

    if (nom === 'inscription puis arrêt') {
      const demande = calls.find((x) => x.path === '/veille');
      dit(!!demande, 'aucune inscription envoyée');
      dit(demande && Object.keys(demande.body || {}).sort().join(',') === 'avance,dep,endpoint,etapes,ids,matin,mins,pts', `champs envoyés : ${JSON.stringify(demande && demande.body)}`);
      dit(demande && demande.body.endpoint === 'https://push.example/abonnement' && demande.body.dep === premier.dep && JSON.stringify(demande.body.ids) === '["LFBP","LFBZ"]' && demande.body.avance === 6 && demande.body.pts.length === 2 && Math.abs(demande.body.pts[0][0] - 43.38) < .05, `données envoyées incorrectes : ${JSON.stringify(demande && demande.body)}`);
      dit(premier.texte === 'Arrêter la surveillance', `bouton après inscription : ${premier.texte}`);
      dit(premier.garde && premier.garde.dep === Date.parse(premier.dep) && JSON.stringify(premier.garde.ids) === '["LFBP","LFBZ"]', `surveillance non gardée : ${JSON.stringify(premier.garde)}`);
      // réglages : appliqués au vol en cours ; état des services et notification de panne
      const voit = async (f) => { for (let i = 0; i < 60; i++) { if (await page.evaluate(f).catch(() => false)) return; await page.waitForTimeout(100); } dit(false, `jamais vu : ${f}`); };
      const page2 = (n) => page.evaluate((k) => window.AWW_kit.ouvre(k), n); await page2('alertes'); await page.waitForSelector('.u-form [name="avance"]'); await page.selectOption('[name="avance"]', '24'); await page.selectOption('[name="matin"]', '7'); await page.click('.u-form [type="submit"]'); await voit(() => /appliqué/.test(document.querySelector('.u-etat').textContent));
      const re = calls.filter((x) => x.path === '/veille').pop().body; dit(re.avance === 24 && re.matin === 7 && re.dep === premier.dep && re.ids.length === 2, `réglages non appliqués : ${JSON.stringify(re)}`); if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}-alertes.png` }); await page.evaluate(() => window.AWW_kit.fermeTout());
      await page2('services'); await voit(() => /en panne/.test(document.querySelector('.s-l').textContent)); const sv = await page.evaluate(() => [document.querySelector('.s-l').innerText, !!document.querySelector('.s-l img')]); dit(/METAR direct : OK/.test(sv[0]) && /FLARM : en panne \(<img src=x>\)/.test(sv[0]) && !sv[1], `services : ${sv}`);
      if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}-services.png` });
      await page.click('[data-s="push"]'); await voit(() => /noté/.test(document.querySelector('.u-etat').textContent)); dit(calls.some((x) => x.path === '/veille/pannes'), 'panne : pas inscrit'); await page.click('[data-s="push"]'); await voit(() => /Arrêté/.test(document.querySelector('.u-etat').textContent)); dit(calls.some((x) => x.path === '/veille/pannes/stop'), 'panne : pas arrêté'); await page.evaluate(() => window.AWW_kit.fermeTout());
      const avantArret = await page.evaluate(() => window.__veilleMock.unsubscribe); await appuie();
      const arret = await page.evaluate(() => ({
        texte: document.querySelector('#veille-test').textContent,
        statut: document.querySelector('#veille-statut').textContent,
        garde: window.AWW.prep.store.get('veille', null),
        unsubscribe: window.__veilleMock.unsubscribe,
      }));
      const demandeArret = calls.find((x) => x.path === '/veille/stop');
      dit(!!demandeArret && demandeArret.body.endpoint === 'https://push.example/abonnement', `appel d'arrêt : ${JSON.stringify(demandeArret)}`);
      dit(arret.unsubscribe === avantArret + 1, `désabonnement à l'arrêt : ${arret.unsubscribe - avantArret} fois`);
      dit(arret.garde === null, `clé veille encore gardée : ${JSON.stringify(arret.garde)}`);
      dit(arret.texte === 'Me prévenir, même site fermé', `bouton après arrêt : ${arret.texte}`);
    } else if (nom === 'autorisation refusée') {
      dit(calls.length === 0, `appel serveur inattendu : ${JSON.stringify(calls)}`);
      dit(premier.garde === null, `surveillance gardée malgré le refus : ${JSON.stringify(premier.garde)}`);
      dit(/autorisation|refusées/.test(premier.statut), `message de refus absent : ${premier.statut}`);
    } else if (nom === 'serveur en erreur') {
      dit(calls.some((x) => x.path === '/veille'), `aucun essai d'inscription : ${JSON.stringify(calls)}`);
      dit(premier.garde === null, `surveillance gardée après l'erreur : ${JSON.stringify(premier.garde)}`);
      dit(/Surveillance impossible/.test(premier.statut), `message d'erreur absent : ${premier.statut}`);
    } else {
      dit(calls.length === 0, `appel serveur inattendu : ${JSON.stringify(calls)}`);
      dit(premier.garde === null, `surveillance gardée pour un départ lointain : ${JSON.stringify(premier.garde)}`);
      dit(/48 h/.test(premier.statut), `message des 48 h absent : ${premier.statut}`);
    }
  } catch (e) {
    const journal = await page.evaluate(() => (window.AWW_LOG && window.AWW_LOG.lines || []).slice(-5).join(' | ')).catch(() => '');
    problems.push(`[${nom}] ${e.message.split('\n')[0]}${journal ? ` · ${journal}` : ''}`);
  } finally { await ctx.close(); }
}

try {
  for (const name of (process.env.BROWSERS || 'chromium').split(',')) {
    const browser = await pw[name].launch(process.env.CHROMIUM_PATH && name === 'chromium' ? { executablePath: process.env.CHROMIUM_PATH } : {});
    try { for (const [nom, options] of cases) await lanceCas(browser, nom, options); }
    finally { await browser.close(); }
  }
} catch (e) { problems.push(e.message.split('\n')[0]); }
finally { await new Promise((ok) => server.close(ok)); }

if (problems.length) {
  console.log(`${problems.length} problème(s) :\n - ${problems.join('\n - ')}\nÉCHEC.`);
  process.exit(1);
}
console.log('OK : inscription, arrêt, refus, erreur serveur et départ au-delà de 48 h vérifiés.');
