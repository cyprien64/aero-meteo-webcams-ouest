// Captures de l'ancien graphisme (LEGACY) : la refonte ne doit pas changer une seule image de l'ancien site.
// Usage : node tests/legacy_captures.mjs <dossier des images> ref=<site de référence> nom=<site>[?requête] …
//   Chaque site est photographié ; chaque série est comparée à la première (ref), image par image, à l'octet près. Échec (code 1) au moindre écart.
// 6 écrans (carte, formulaire, résultat, Météo des terrains, Données, Où voler ?) × 1440 et 390 px × thèmes clair et sombre.
// Rendu figé : heure fixe, animations coupées, Open-Meteo « limite atteinte » (429), tout site extérieur coupé, fonds de carte unis.
// Les deux sites doivent avoir le même data/live (la CI copie celui de la branche dans la référence).
// Série nommée retour… : part du nouveau graphisme enregistré (aww.skin=redesign) ; avec ?skin=legacy, elle prouve le retour à l'ancien.
import { createServer } from 'node:http';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';

const [OUT, ...SITES] = process.argv.slice(2);
if (!OUT || SITES.length < 1) { console.error('usage : node tests/legacy_captures.mjs <dossier> ref=<site> nom=<site>[?requête] …'); process.exit(2); }
const NOW = new Date('2026-12-19T08:00:00Z');   // heure figée (Date seulement : les minuteries tournent)
const FLIGHT = { dep: 'LFBP', arr: 'LFBZ', ft: 2500, m1: 75, m2: 70, m3: 0, fuel: 80, reg: 'F-HAFF', time: '2026-12-19T10:00:00.000Z' };
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.png': 'image/png', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json', '.woff2': 'font/woff2' };
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mN89+5dPQAJYgPd1JYZ0gAAAABJRU5ErkJggg==', 'base64');
const b64 = (s) => Buffer.from(s, 'utf8').toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
// « nom=dossier?requête » → { name, dir, query }
const parseSite = (a) => { const m = /^([\w-]+)=([^?]+)(\?.*)?$/.exec(a); return m && { name: m[1], dir: m[2], query: m[3] || '' }; };
console.assert(JSON.stringify(parseSite('head=_site?skin=legacy')) === '{"name":"head","dir":"_site","query":"?skin=legacy"}' && parseSite('ref=../ref/_site').query === '' && parseSite('x') === null, 'parseSite');
// ajoute la requête de la série à une adresse qui en a peut-être déjà une
const withQuery = (url, q) => (q ? url.replace(/^([^?#]*)(\?[^#]*)?/, (_, p, e) => p + (e ? e + '&' + q.slice(1) : q)) : url);
console.assert(withQuery('map.html', '?skin=legacy') === 'map.html?skin=legacy' && withQuery('map.html?p=1#vol=x', '?skin=legacy') === 'map.html?p=1&skin=legacy#vol=x' && withQuery('map.html', '') === 'map.html', 'withQuery');

let pw;
try { pw = await import('playwright'); } catch { pw = await import('playwright-core'); }
const browser = await pw.chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});

async function shoot(site, port) {
  const server = createServer(async (req, res) => {
    const p = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^(\.\.[/\\])+/, '');
    try { const b = await readFile(join(site.dir, p.endsWith('/') ? p + 'index.html' : p)); res.writeHead(200, { 'Content-Type': TYPES[extname(p)] || 'application/octet-stream' }); res.end(b); } catch { res.writeHead(404); res.end(); }
  }).listen(port);
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, serviceWorkers: 'block', locale: 'fr-FR', timezoneId: 'Europe/Paris', reducedMotion: 'reduce' });
  ctx.setDefaultTimeout(5000);
  await ctx.route((u) => !u.href.startsWith(`http://localhost:${port}/`), (r) => (/open-meteo\.com/.test(r.request().url())
    ? r.fulfill({ status: 429, contentType: 'application/json', body: '{"error":true,"reason":"Daily API request limit exceeded (test)"}' })
    : r.request().resourceType() === 'image' ? r.fulfill({ status: 200, contentType: 'image/png', body: PNG }) : r.abort()));
  // série dont le nom commence par « retour » : le nouveau graphisme était enregistré (aww.skin), ?skin=legacy doit ramener l'ancien à l'identique
  await ctx.addInitScript((back) => { try { localStorage.setItem('aww.tourDone', '1'); localStorage.setItem('aww.newsSeen', '9999'); localStorage.setItem('aww.theme', 'dark'); if (back && !sessionStorage.getItem('aww.t')) { sessionStorage.setItem('aww.t', '1'); localStorage.setItem('aww.skin', 'redesign'); } } catch { /* stockage refusé */ } }, site.name.startsWith('retour'));
  const errs = [], shots = {};
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errs.push(e.message));
  await page.clock.setFixedTime(NOW);
  const url = (u) => `http://localhost:${port}/${withQuery(u, site.query)}`;
  const settle = (ms = 1200) => page.waitForTimeout(ms);
  // image stable : deux captures identiques de suite (la carte et les flous finissent de se dessiner)
  const stable = async () => { let prev = await page.screenshot({ animations: 'disabled', caret: 'hide' }); for (let i = 0; i < 8; i++) { await settle(400); const cur = await page.screenshot({ animations: 'disabled', caret: 'hide' }); if (cur.equals(prev)) return cur; prev = cur; } throw new Error('image instable'); };
  // clic par script : en 390 px ou sous un panneau, le bouton peut être recouvert (page.click attendrait sans fin)
  const press = (sel) => page.evaluate((s) => { const b = document.querySelector(s); if (!b) throw new Error(`${s} absent`); b.click(); }, sel);
  const closeDetail = async () => { if (await page.locator('#detail').isVisible()) { await press('#detail-close'); await settle(500); } };
  // 4 images d'un écran : 1440 puis 390 px, sombre puis clair ; on revient à 1440 px sombre
  async function four(name) {
    for (const [w, h] of [[1440, 900], [390, 844]]) {
      await page.setViewportSize({ width: w, height: h });
      for (const th of ['dark', 'light']) {
        await page.evaluate((t) => { document.documentElement.dataset.theme = t; document.dispatchEvent(new Event('aww-theme')); }, th);
        await settle(700);
        shots[`${name}-${w}-${th}`] = await stable();
      }
    }
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.evaluate(() => { document.documentElement.dataset.theme = 'dark'; document.dispatchEvent(new Event('aww-theme')); });
    await settle(700);
  }
  const step = async (name, fn) => { try { await fn(); await four(name); } catch (e) { errs.push(`${name} : ${e.message.split('\n')[0]}`); } };
  await page.goto(url('map.html')); await settle(8000);
  await step('carte', closeDetail);
  await step('formulaire', async () => { await press('#btn-prep'); await page.waitForSelector('#pf-formwrap', { timeout: 20000 }); await settle(1500); });
  await step('terrains', async () => { await closeDetail(); await press('#btn-dash'); await settle(2500); });
  await step('donnees', async () => { await closeDetail(); await press('#btn-state'); await settle(2500); });
  await step('ouvoler', async () => { await closeDetail(); await press('#q-where'); await settle(4000); });
  await step('resultat', async () => {
    await page.goto(url(`map.html?p=1#vol=${b64(JSON.stringify(FLIGHT))}`));
    await page.waitForSelector('[role=tab][data-tab=res]', { timeout: 240000 }); await settle(3000);
  });
  await ctx.close(); server.close();
  return { shots, errs };
}

const runs = [];
for (const [i, a] of SITES.entries()) {
  const site = parseSite(a); if (!site) { console.error(`site illisible : ${a}`); process.exit(2); }
  const t0 = Date.now(), r = await shoot(site, 8820 + i);
  await mkdir(join(OUT, site.name), { recursive: true });
  for (const [k, b] of Object.entries(r.shots)) await writeFile(join(OUT, site.name, `${k}.png`), b);
  console.log(`${site.name}${site.query} : ${Object.keys(r.shots).length} images en ${Math.round((Date.now() - t0) / 1000)} s${r.errs.length ? ` · ${r.errs.length} erreur(s) : ${r.errs.slice(0, 3).join(' | ')}` : ''}`);
  runs.push({ site, ...r });
}
await browser.close();
const [ref, ...others] = runs, bad = [];
if (Object.keys(ref.shots).length !== 24) bad.push(`référence incomplète (${Object.keys(ref.shots).length}/24 images)`);
for (const o of others) for (const k of Object.keys(ref.shots)) if (!o.shots[k] || !o.shots[k].equals(ref.shots[k])) bad.push(`${o.site.name}${o.site.query} : ${k}`);
for (const r of runs) r.errs.forEach((e) => bad.push(`${r.site.name}${r.site.query} : erreur JS ${e}`));
console.log(bad.length ? `ÉCHEC : ancien graphisme modifié ou incomplet\n- ${bad.join('\n- ')}` : `OK : ${others.length} série(s) identique(s) à la référence, 24 images chacune`);
process.exit(bad.length ? 1 : 0);
