import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';

const ROOT = process.argv[2] || new URL('..', import.meta.url).pathname;
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png' };
const server = createServer(async (req, res) => {
  const path = normalize(decodeURIComponent(new URL(req.url, 'http://localhost').pathname)).replace(/^(\.\.[/\\])+/, '');
  try {
    const body = await readFile(join(ROOT, path.endsWith('/') ? `${path}index.html` : path));
    res.writeHead(200, { 'Content-Type': TYPES[extname(path)] || 'application/octet-stream' }); res.end(body);
  } catch { res.writeHead(404); res.end(); }
}).listen(0);
await new Promise((resolve) => server.once('listening', resolve));
let pw;
try { pw = await import('playwright'); } catch { pw = await import('playwright-core'); }
const PORT = server.address().port, SITE_URL = `http://localhost:${PORT}/map.html?skin=redesign`;
const fixtures = [
  { raw: 'METAR LFBP 261830Z 24015G25KT 9999 FEW020 SCT030CB BKN050 12/08 Q1018 NOSIG', expected: { direction: '240°', force: '15 kt, rafales 25 kt', visibilite: '10 km ou plus', couche: 'FEW 2 000 ft', plafond: 'BKN 5 000 ft', qnh: '1018 hPa', temperature: '12 °C / 8 °C', tendance: 'NOSIG' } },
  { raw: 'METAR LFBZ 261800Z VRB05KT 8000 SCT025 08/06 Q1012', expected: { direction: 'direction variable (VRB)', force: '5 kt', visibilite: '8 000 m', couche: 'SCT 2 500 ft', qnh: '1012 hPa', temperature: '8 °C / 6 °C' } },
  { raw: 'METAR LFBD 261800Z 00000KT 6000 BR 04/03 Q1009', expected: { force: 'calme (0 kt)', visibilite: '6 000 m', phenomenes: 'BR', qnh: '1009 hPa', temperature: '4 °C / 3 °C' }, absent: ['direction'] },
  { raw: 'METAR LFBP 261800Z 19008KT CAVOK 15/09 Q1020', expected: { direction: '190°', force: '8 kt', visibilite: '10 km ou plus (CAVOK)', couche: 'Aucune couche nuageuse significative indiquée', qnh: '1020 hPa', temperature: '15 °C / 9 °C' }, absent: ['plafond'] },
  { raw: 'METAR LFBO 261800Z 22012KT 9999 3000NE SCT020 11/07 Q1015', expected: { direction: '220°', force: '12 kt', visibilite: '10 km ou plus, secteur NE : 3 000 m', couche: 'SCT 2 000 ft', qnh: '1015 hPa', temperature: '11 °C / 7 °C' } },
  { raw: 'METAR LFQQ 261800Z 31010KT 5000 -RA BKN012 M05/M07 Q0998', expected: { direction: '310°', force: '10 kt', visibilite: '5 000 m', couche: 'BKN 1 200 ft', plafond: 'BKN 1 200 ft', qnh: '998 hPa', temperature: '-5 °C / -7 °C', phenomenes: '-RA' } },
  { raw: 'METAR LFRS 261800Z 18006KT 9999 NSC 09/05 Q1017', expected: { direction: '180°', force: '6 kt', visibilite: '10 km ou plus', couche: 'Aucune couche nuageuse significative indiquée', qnh: '1017 hPa', temperature: '9 °C / 5 °C' }, absent: ['plafond'] },
  { raw: 'METAR LFLB 261800Z 09007KT 7000 FEW010 BKN025 OVC040 07/04 Q1010', expected: { direction: '090°', force: '7 kt', visibilite: '7 000 m', couche: 'FEW 1 000 ft', plafond: 'BKN 2 500 ft', qnh: '1010 hPa', temperature: '7 °C / 4 °C' } },
  { raw: 'METAR LFBP 261800Z AUTO COR 26009KT 9999 SCT030 10/06 Q1016', expected: { direction: '260°', force: '9 kt', visibilite: '10 km ou plus', couche: 'SCT 3 000 ft', qnh: '1016 hPa', temperature: '10 °C / 6 °C' } },
  { raw: 'METAR LFBZ 261800Z 20010KT 9999 FEW020 12/08 Q1013 RMK BKN001 00000KT 01/M09 Q0999', expected: { direction: '200°', force: '10 kt', visibilite: '10 km ou plus', couche: 'FEW 2 000 ft', qnh: '1013 hPa', temperature: '12 °C / 8 °C' }, absent: ['tendance', 'phenomenes'] },
  { raw: 'METAR LFRB 261800Z 23012KT 9999 SCT025 13/10 Q1014 BECMG 3000', expected: { direction: '230°', force: '12 kt', visibilite: '10 km ou plus', couche: 'SCT 2 500 ft', qnh: '1014 hPa', temperature: '13 °C / 10 °C', tendance: 'BECMG' } },
  { raw: 'METAR LFMT 261800Z 27015KT 9999 SCT030 18/12 Q1011 TEMPO 4000 SHRA', expected: { direction: '270°', force: '15 kt', visibilite: '10 km ou plus', couche: 'SCT 3 000 ft', qnh: '1011 hPa', temperature: '18 °C / 12 °C', tendance: 'TEMPO' }, absent: ['phenomenes'] },
  { raw: 'METAR LFBP 261800Z 21004KT 9999 SCT020 09/06 Q1022', expected: { direction: '210°', force: '4 kt', visibilite: '10 km ou plus', couche: 'SCT 2 000 ft', qnh: '1022 hPa', temperature: '9 °C / 6 °C' } },
  { raw: 'METAR LFBP 261800Z 240////KT //// SCT/// 10// Q////', expected: {}, absent: ['direction', 'force', 'visibilite', 'couche', 'plafond', 'temperature', 'qnh'] },
  { raw: 'METAR LFPG 261800Z 18006KT 9999 BKN/// 11/09 Q1018', expected: { direction: '180°', force: '6 kt', visibilite: '10 km ou plus', temperature: '11 °C / 9 °C', qnh: '1018 hPa' }, absent: ['couche', 'plafond'] },
  { raw: 'METAR LFBP 261800Z 24010KT ///// SCT015 10/08 Q1018', expected: { direction: '240°', force: '10 kt', couche: 'SCT 1 500 ft', qnh: '1018 hPa', temperature: '10 °C / 8 °C' }, absent: ['visibilite'] },
  { raw: 'METAR LFBP 261800Z 25008KT 5000 R24/0600U SCT018 10/07 Q1019', expected: { direction: '250°', force: '8 kt', visibilite: '5 000 m', couche: 'SCT 1 800 ft', qnh: '1019 hPa', temperature: '10 °C / 7 °C' } },
  { raw: 'METAR LFRN 261800Z 21008KT 9000 SCT015TCU BKN030CB 14/10 Q1015', expected: { direction: '210°', force: '8 kt', visibilite: '9 000 m', couche: 'SCT 1 500 ft, TCU', plafond: 'BKN 3 000 ft, CB', qnh: '1015 hPa', temperature: '14 °C / 10 °C' } },
  { raw: 'METAR LFBD 261800Z 18010KT 6000 VCTS BKN020 17/11 Q1014', expected: { direction: '180°', force: '10 kt', visibilite: '6 000 m', couche: 'BKN 2 000 ft', plafond: 'BKN 2 000 ft', qnh: '1014 hPa', temperature: '17 °C / 11 °C', phenomenes: 'VCTS' } },
  { raw: 'METAR LFRS 261800Z 23012KT 4000 -SHRA SCT010 16/12 Q1008', expected: { direction: '230°', force: '12 kt', visibilite: '4 000 m', couche: 'SCT 1 000 ft', qnh: '1008 hPa', temperature: '16 °C / 12 °C', phenomenes: '-SHRA' } },
  { raw: 'METAR LFML 261800Z 32018G30KT 9999 VV003 05/04 Q1005', expected: { direction: '320°', force: '18 kt, rafales 30 kt', visibilite: '10 km ou plus', couche: 'VV 300 ft', qnh: '1005 hPa', temperature: '5 °C / 4 °C' }, absent: ['plafond'] },
  { raw: 'METAR LFPO 261800Z 24009KT 8000 BR BKN018 12/11 Q1012', expected: { direction: '240°', force: '9 kt', visibilite: '8 000 m', couche: 'BKN 1 800 ft', plafond: 'BKN 1 800 ft', qnh: '1012 hPa', temperature: '12 °C / 11 °C', phenomenes: 'BR' } },
  { raw: 'METAR LFBO 261800Z 19010KT 9999 SCT025 20/13 Q1016 TEMPO 5000 BECMG 3000', expected: { direction: '190°', force: '10 kt', visibilite: '10 km ou plus', couche: 'SCT 2 500 ft', qnh: '1016 hPa', temperature: '20 °C / 13 °C', tendance: 'TEMPO puis BECMG' } },
  { raw: 'METAR LFLC 261800Z 12005KT 9999 FEW030 06/02 Q1021', expected: { direction: '120°', force: '5 kt', visibilite: '10 km ou plus', couche: 'FEW 3 000 ft', qnh: '1021 hPa', temperature: '6 °C / 2 °C' }, absent: ['tendance', 'phenomenes'] },
  { raw: 'METAR LFRK 261800Z 20007KT 7000 HZ SCT025 14/10 Q1013', expected: { direction: '200°', force: '7 kt', visibilite: '7 000 m', couche: 'SCT 2 500 ft', qnh: '1013 hPa', temperature: '14 °C / 10 °C', phenomenes: 'HZ' } },
  { raw: 'METAR LFBP 261800Z 00000KT 9999 FEW020 10/07 Q1010', expected: { force: 'calme (0 kt)', visibilite: '10 km ou plus', couche: 'FEW 2 000 ft', qnh: '1010 hPa', temperature: '10 °C / 7 °C' }, absent: ['direction'] },
  { raw: 'METAR LFBZ 261800Z VRB03KT 9999 SCT030 11/09 Q1017', expected: { direction: 'direction variable (VRB)', force: '3 kt', visibilite: '10 km ou plus', couche: 'SCT 3 000 ft', qnh: '1017 hPa', temperature: '11 °C / 9 °C' } },
];
assert.ok(fixtures.length >= 25, 'Le test contient au moins 25 METAR écrits à la main.');

for (const name of (process.env.BROWSERS || 'chromium').split(',')) {
  const browser = await pw[name].launch(process.env.CHROMIUM_PATH && name === 'chromium' ? { executablePath: process.env.CHROMIUM_PATH } : {});
  for (const width of [390, 1440]) {
    // waitForFunction de Playwright passe par eval, interdit sur le site ; la vraie sécurité est vérifiée dans repeter_test (« ecrans »)
    const context = await browser.newContext({ bypassCSP: true, viewport: { width, height: 900 }, locale: 'fr-FR' });
    await context.route('**/*', (route) => {
      const url = route.request().url();
      if (url.startsWith(`http://localhost:${PORT}/`)) return route.continue();
      return /open-meteo\.com/.test(url) ? route.fulfill({ status: 429, contentType: 'application/json', body: '{"error":true}' }) : route.abort();
    });
    const page = await context.newPage(), pageErrors = [], consoleErrors = [], external = [];
    page.on('pageerror', (e) => pageErrors.push(e.message));
    page.on('console', (m) => { if (m.type() === 'error' && /analyse METAR/.test(m.text())) consoleErrors.push(m.text()); });
    page.on('requestfinished', (r) => { if (!r.url().startsWith(`http://localhost:${PORT}/`) && !/open-meteo\.com/.test(r.url())) external.push(r.url()); });
    await page.goto(SITE_URL, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.AWW && window.AWW_kit, null, { timeout: 30000 });
    await page.evaluate((data) => { window.AWW.metars = Object.fromEntries(data.map((m, i) => [`TEST${i}`, { rawOb: m.raw }])); }, fixtures);
    await page.addScriptTag({ url: `http://localhost:${PORT}/redesign/metar.js` });
    await page.addStyleTag({ url: `http://localhost:${PORT}/redesign/metar.css` });
    const results = await page.evaluate((fixtures) => fixtures.map(({ raw }) => {
      const got = Object.fromEntries(window.AWW_metarJeu.analyse(raw).map((q) => [q.key, q.answer]));
      return got;
    }), fixtures);
    for (let i = 0; i < fixtures.length; i++) {
      const f = fixtures[i], got = results[i];
      for (const [k, answer] of Object.entries(f.expected)) assert.equal(got[k], answer, `${name}/${width}: METAR ${i + 1} ${k}`);
      for (const k of f.absent || []) assert.equal(Object.hasOwn(got, k), false, `${name}/${width}: METAR ${i + 1} ne doit pas poser ${k}`);
      const qs = await page.evaluate((raw) => window.AWW_metarJeu.analyse(raw), f.raw);
      for (const q of qs) {
        const options = [q.answer, ...new Set(q.wrong.filter((x) => x !== q.answer))];
        assert.equal(new Set(options).size, options.length, `${name}/${width}: réponses distinctes (${q.key})`);
        assert.equal(options.filter((x) => x === q.answer).length, 1, `${name}/${width}: bonne réponse unique (${q.key})`);
        assert.ok(options.length >= 4, `${name}/${width}: trois mauvaises réponses (${q.key})`);
      }
    }

    await page.evaluate(() => { window.AWW.metars = {}; });
    await page.evaluate(() => {
      const box = document.querySelector('#mj-root') || (() => { const x = document.createElement('main'); x.id = 'mj-root'; document.body.append(x); return x; })();
      box.style.cssText = 'position:fixed;inset:0;z-index:2000;overflow:auto;background:var(--aww-fond)';
      window.AWW_metarJeu(box);
    });
    assert.match(await page.locator('.mj-jeu').innerText(), /Aucun METAR n’est chargé/);
    await page.evaluate(() => { window.AWW.metars = { LFBP: { rawOb: '<img src=x onerror=alert(1)>' } }; });
    await page.click('.mj-jeu [data-mj="reessayer"]');
    assert.equal(await page.locator('.mj-raw img').count(), 0, 'Le texte du METAR est échappé.');
    assert.match(await page.locator('.mj-raw').innerText(), /<img src=x/);
    await page.evaluate((raw) => { window.AWW.metars = { LFBP: { rawOb: raw } }; }, fixtures[0].raw);
    await page.click('.mj-jeu [data-mj="reessayer"]');
    assert.equal(await page.locator('.mj-raw').innerText(), fixtures[0].raw);
    const first = await page.evaluate(() => window.AWW_metarJeu.analyse(document.querySelector('.mj-raw').textContent)[0]);
    assert.equal(await page.locator('.mj-choix button').count(), 4);
    await page.locator('.mj-choix button').filter({ hasText: first.answer }).focus();
    await page.keyboard.press('Enter');
    assert.match(await page.locator('.mj-retour').innerText(), /Bonne réponse/);
    assert.equal(await page.locator('.mj-marque').count(), first.spans.length);
    assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('aww.metarJeuScore')).serie), 1);
    await page.click('.mj-jeu [data-mj="suite"]');
    const second = await page.evaluate(() => window.AWW_metarJeu.analyse(document.querySelector('.mj-raw').textContent)[1]);
    const optionTexts = await page.locator('.mj-choix button').allTextContents();
    const wrongIndex = optionTexts.findIndex((x) => x.trim() !== second.answer);
    assert.ok(wrongIndex >= 0, `Mauvaises réponses absentes pour ${second.key}: ${JSON.stringify(optionTexts)} / ${second.answer}`);
    await page.locator('.mj-choix button').nth(wrongIndex).click();
    assert.match(await page.locator('.mj-retour').innerText(), /pas la bonne réponse/);
    assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('aww.metarJeuScore')).points), 1);
    assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('aww.metarJeuScore')).serie), 0);
    await page.evaluate(() => {
      localStorage.setItem('aww.metarJeuScore', '{corrompu');
      const box = document.createElement('main'); box.id = 'mj-storage'; document.body.append(box);
      box.style.cssText = 'position:fixed;inset:0;z-index:2100;overflow:auto;background:var(--aww-fond)';
      window.AWW_metarJeu(box);
    });
    assert.match(await page.locator('#mj-storage').innerText(), /illisible/);
    assert.equal(await page.evaluate(() => localStorage.getItem('aww.metarJeuScore')), '{corrompu', 'Un score illisible n’est pas écrasé.');
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, `${name}/${width}: débordement horizontal`);
    assert.equal(await page.locator('.mj-choix button').evaluateAll((bs) => bs.every((b) => b.getBoundingClientRect().height >= 44)), true, `${name}/${width}: bouton trop petit`);
    assert.deepEqual(external.filter((url) => !/open-meteo\.com/.test(url)), [], `${name}/${width}: requête extérieure inattendue`);
    assert.deepEqual(pageErrors, [], `${name}/${width}: erreur JS`);
    assert.deepEqual(consoleErrors, [], `${name}/${width}: console.assert en échec`);
    await context.close();
  }
  await browser.close();
}
server.close();
console.log(`OK : ${fixtures.length} METAR manuels, groupes et cas limites, score, surlignage et affichage 390/1440 px.`);
