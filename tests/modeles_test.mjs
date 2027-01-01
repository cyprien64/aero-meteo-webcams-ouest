// Teste les vols modèles aux largeurs téléphone et ordinateur, sans appel extérieur.
// Usage : node tests/modeles_test.mjs [dossier du site] [port]. BROWSERS=chromium,webkit ; CHROMIUM_PATH.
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

const problems = [];
async function pagePour(browser, width, corrupt = false) {
  // waitForFunction de Playwright passe par eval, interdit sur le site ; la vraie sécurité est vérifiée dans repeter_test (« ecrans »)
  const ctx = await browser.newContext({ bypassCSP: true, viewport: { width, height: 900 }, locale: 'fr-FR' }), page = await ctx.newPage();
  await ctx.route('**/*', async (route) => {
    const url = new URL(route.request().url());
    if (url.origin === `http://localhost:${port}`) return route.continue();
    if (/open-meteo\.com/.test(url.hostname)) return route.fulfill({ status: 429, contentType: 'application/json', body: '{"error":true}' });
    return route.abort();
  });
  await page.goto(`http://localhost:${port}/map.html?skin=redesign`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.AWW && window.AWW_kit, { timeout: 30000 });
  if (corrupt) await page.evaluate(() => localStorage.setItem('aww.modeles.vols', '{'));
  await page.evaluate(() => {
    const box = document.createElement('div');
    box.id = 'modeles-test';
    Object.assign(box.style, { position: 'fixed', inset: '0', zIndex: '2000', overflow: 'auto', background: 'var(--aww-fond)' });
    document.body.append(box);
    window.__opened = null;
    window.__confirm = '';
    window.AWW_confirm = async (text) => { window.__confirm = text; return true; };
  });
  await page.addScriptTag({ url: `http://localhost:${port}/redesign/modeles.js` });
  await page.evaluate((withRoute) => window.AWW_modeles(document.querySelector('#modeles-test'), {
    actuel: withRoute ? { dep: 'LFBP', arr: 'LFBZ', ft: 2500, m1: 70, m2: 10, m3: 20, fuel: 65, time: '2000-01-01T10:00', wps: 'BP-N', stages: 'LFBX' } : null,
    ouvrir: (form) => { window.__opened = form; },
  }), !corrupt);
  await page.waitForSelector('#modeles-test .aww-modeles');
  return { ctx, page };
}
async function teste(browser, width) {
  const { ctx, page } = await pagePour(browser, width);
  const dit = (ok, detail) => { if (!ok) problems.push(`[${width}px] ${detail}`); };
  try {
    await page.locator('[data-act="nouveau"]').click();
    await page.locator('form[data-form="nouveau"] input[name="nom"]').fill('<img src=x onerror=alert(1)>');
    await page.locator('form[data-form="nouveau"] button[type="submit"]').click();
    dit(await page.locator('#modeles-test img').count() === 0, 'le nom contient un élément HTML actif');
    dit(await page.locator('.vm-carte h3').innerText() === '<img src=x onerror=alert(1)>', 'le nom saisi n’est pas affiché comme texte');
    const garde = await page.evaluate(() => JSON.parse(localStorage.getItem('aww.modeles.vols'))[0]);
    dit(garde.form.time === undefined, 'l’heure de la préparation a été conservée');
    dit(garde.form.wps === 'BP-N' && garde.form.stages === 'LFBX', 'les points du trajet ne sont pas gardés');

    await page.locator('[data-act="ouvrir"]').click();
    dit(await page.locator('form[data-form="ouvrir"] .i-note').innerText() === 'Vérifie les masses et le carburant du jour.', 'l’avertissement des masses n’est pas affiché');
    dit(await page.locator('#modeles-test input[name="m1"]').inputValue() === '70' && await page.locator('#modeles-test input[name="m2"]').inputValue() === '10'
      && await page.locator('#modeles-test input[name="m3"]').inputValue() === '20' && await page.locator('#modeles-test input[name="fuel"]').inputValue() === '65', 'masses ou carburant cachés avant ouverture');
    const hier = new Date(Date.now() - 864e5), dateHier = `${hier.getFullYear()}-${String(hier.getMonth() + 1).padStart(2, '0')}-${String(hier.getDate()).padStart(2, '0')}`;
    await page.locator('#modeles-test input[name="date"]').fill(dateHier);
    await page.locator('#modeles-test input[name="time"]').fill('10:00');
    await page.locator('form[data-form="ouvrir"] button[type="submit"]').click();
    dit(await page.evaluate(() => window.__opened === null), 'une heure passée a lancé la préparation');
    dit(/heure est passée/.test(await page.locator('#modeles-test [role="status"]').first().innerText()), 'le refus de l’heure passée n’est pas expliqué');

    const demain = new Date(Date.now() + 864e5), dateDemain = `${demain.getFullYear()}-${String(demain.getMonth() + 1).padStart(2, '0')}-${String(demain.getDate()).padStart(2, '0')}`;
    await page.locator('#modeles-test input[name="date"]').fill(dateDemain);
    await page.locator('#modeles-test input[name="time"]').fill('14:35');
    for (const [name, value] of [['m1', '81'], ['m2', '22'], ['m3', '12'], ['fuel', '55']]) await page.locator(`#modeles-test input[name="${name}"]`).fill(value);
    dit(await page.evaluate(() => window.__opened === null), 'la préparation est partie avant validation');
    await page.locator('form[data-form="ouvrir"] button[type="submit"]').click();
    const ouvre = await page.evaluate(() => window.__opened);
    dit(ouvre && ouvre.time === `${dateDemain}T14:35`, `heure choisie incorrecte : ${JSON.stringify(ouvre)}`);
    dit(ouvre && ouvre.m1 === 81 && ouvre.m2 === 22 && ouvre.m3 === 12 && ouvre.fuel === 55, `masses éditées non transmises : ${JSON.stringify(ouvre)}`);

    const taille = await page.locator('#modeles-test .aww-modeles').evaluate((e) => ({ scroll: e.scrollWidth, client: e.clientWidth }));
    dit(taille.scroll <= taille.client + 1, `débordement horizontal : ${JSON.stringify(taille)}`);

    await page.locator('.vm-carte [data-act="renommer"]').click();
    await page.locator('form[data-form="renommer"] input[name="nom"]').fill('Trajet renommé');
    await page.locator('form[data-form="renommer"] button[type="submit"]').click();
    dit((await page.locator('.vm-carte h3').allTextContents())[0] === 'Trajet renommé', 'le renommage n’est pas appliqué');
    await page.locator('[data-act="nouveau"]').click();
    await page.locator('form[data-form="nouveau"] input[name="nom"]').fill('Second trajet');
    await page.locator('form[data-form="nouveau"] input[name="heure"]').fill('09:15');
    await page.locator('form[data-form="nouveau"] button[type="submit"]').click();
    dit((await page.locator('.vm-carte').nth(1).innerText()).includes('09:15'), 'l’heure habituelle facultative n’est pas gardée');
    await page.locator('.vm-carte').nth(1).locator('[data-act="haut"]').click();
    dit((await page.locator('.vm-carte h3').allTextContents())[0] === 'Second trajet', 'le bouton Monter ne réordonne pas');
    await page.locator('.vm-carte').nth(0).locator('[data-act="bas"]').click();
    dit((await page.locator('.vm-carte h3').allTextContents())[0] === 'Trajet renommé', 'le bouton Descendre ne réordonne pas');
    await page.locator('.vm-carte').nth(1).locator('[data-act="supprimer"]').click();
    await page.waitForFunction(() => JSON.parse(localStorage.getItem('aww.modeles.vols')).length === 1);
    dit((await page.evaluate(() => window.__confirm)).includes('Second trajet'), 'la suppression n’a pas demandé confirmation');
  } catch (e) {
    const state = await page.locator('#modeles-test').evaluate((x) => x.innerText).catch(() => '');
    problems.push(`[${width}px] ${e.message.split('\n')[0]} · ${state}`);
  }
  finally { await ctx.close(); }
}

async function testeStockage(browser) {
  const { ctx, page } = await pagePour(browser, 390, true);
  try {
    const message = await page.locator('#modeles-test [role="alert"]').innerText();
    if (!/illisibles/.test(message)) problems.push(`[stockage] message absent : ${message}`);
    const brut = await page.evaluate(() => localStorage.getItem('aww.modeles.vols'));
    if (brut !== '{') problems.push('[stockage] la valeur illisible a été remplacée');
  } catch (e) { problems.push(`[stockage] ${e.message.split('\n')[0]}`); }
  finally { await ctx.close(); }
}

try {
  for (const name of (process.env.BROWSERS || 'chromium').split(',')) {
    const browser = await pw[name].launch(process.env.CHROMIUM_PATH && name === 'chromium' ? { executablePath: process.env.CHROMIUM_PATH } : {});
    try { await teste(browser, 390); await teste(browser, 1440); await testeStockage(browser); }
    finally { await browser.close(); }
  }
} catch (e) { problems.push(e.message.split('\n')[0]); }
finally { await new Promise((ok) => server.close(ok)); }

if (problems.length) {
  console.log(`${problems.length} problème(s) :\n - ${problems.join('\n - ')}\nÉCHEC.`);
  process.exit(1);
}
console.log('OK : création, heure choisie, refus du passé, masses visibles, texte échappé, stockage illisible et largeurs vérifiés.');
