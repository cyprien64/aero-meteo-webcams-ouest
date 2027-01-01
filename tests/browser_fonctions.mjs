// Test navigateur des fonctions « tendance du METAR », « vent dans l'axe des pistes » et « comparer des terrains ».
// METAR de met.no SIMULÉS (aucune requête extérieure ; Open-Meteo répond 429). Usage : node tests/browser_fonctions.mjs <dossier du site> [port]
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
const ROOT = process.argv[2] || '_site', PORT = +(process.argv[3] || 8791);
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json' };
const server = createServer(async (req, res) => {
  const p = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^(\.\.[/\\])+/, '');
  try { const body = await readFile(join(ROOT, p.endsWith('/') ? p + 'index.html' : p)); res.writeHead(200, { 'Content-Type': TYPES[extname(p)] || 'application/octet-stream' }); res.end(body); }
  catch { res.writeHead(404); res.end(); }
}).listen(PORT);
let pw; try { pw = await import('playwright'); } catch { pw = await import('playwright-core'); }

const now = Date.now(), grp = (ms) => { const d = new Date(ms); return String(d.getUTCDate()).padStart(2, '0') + String(d.getUTCHours()).padStart(2, '0') + String(d.getUTCMinutes()).padStart(2, '0') + 'Z'; };
const at = (min) => grp(now - min * 60e3);
// LFBP : se dégrade (brume, plafond, rafales) ; LFBT : stable et beau
const METARS = [
  `LFBP ${at(200)} 24008KT 9999 SCT040 15/05 Q1012`, `LFBP ${at(100)} 24012KT 6000 BKN015 13/08 Q1010`, `LFBP ${at(10)} 25018G30KT 3000 BR BKN006 12/10 Q1008`,
  `LFBT ${at(190)} 24005KT CAVOK 15/05 Q1012`, `LFBT ${at(10)} 24006KT CAVOK 16/05 Q1011`,
].join('=\n') + '=\n';
// escale.json (produit par la collecte, absent du dépôt) : reconstruit ici d'après vac.json pour avoir les QFU réels
const vac = JSON.parse(await readFile(join(ROOT, 'data/live/vac.json'), 'utf8')), ESCALE = JSON.stringify({ data: Object.fromEntries(Object.entries(vac.data).map(([k, v]) => [k, { escale: { qfu: v.qfu || [], freqs: v.freqs || [] } }])) });
const problems = [];
for (const name of (process.env.BROWSERS || 'chromium,webkit').split(',')) {
  const say = (m) => problems.push(`[${name}] ${m}`);
  let browser; try { browser = await pw[name].launch(process.env.CHROMIUM_PATH && name === 'chromium' ? { executablePath: process.env.CHROMIUM_PATH } : {}); } catch (e) { say(`navigateur absent : ${e.message.split('\n')[0]}`); continue; }
  for (const mobile of [false, true]) {
    const ctx = await browser.newContext(mobile ? { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, serviceWorkers: 'block' } : { viewport: { width: 1280, height: 800 }, serviceWorkers: 'block' });
    await ctx.addInitScript(() => { try { localStorage.setItem('aww.tourDone', '1'); localStorage.setItem('aww.debut', '"carte"'); localStorage.setItem('aww.newsSeen', '999'); localStorage.setItem('aww.favs', JSON.stringify(['LFBT'])); localStorage.setItem('aww.minima', JSON.stringify({ ceil: 1000, vis: '', wind: '', xw: 10 })); } catch { /* stockage refusé */ } });
    await ctx.route(/data\/live\/escale\.json/, (r) => r.fulfill({ status: 200, contentType: 'application/json', body: ESCALE }));
    // ordinateur : le relais du Worker répond ; iPhone : relais absent (route pas encore déployée : 405), repli sur met.no
    const hits = { relay: 0, metno: 0 };
    await ctx.route((u) => !u.href.startsWith(`http://localhost:${PORT}/`), (r) => {
      const u = r.request().url();
      if (/open-meteo\.com/.test(u)) return r.fulfill({ status: 429, contentType: 'application/json', body: '{"error":true,"reason":"test"}' });
      if (/workers\.dev\/metar\?ids=/.test(u)) { hits.relay++; return mobile ? r.fulfill({ status: 405, body: 'Method Not Allowed' }) : r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ metar: METARS, taf: '', at: new Date().toISOString() }) }); }
      if (/api\.met\.no/.test(u)) hits.metno++;
      if (/api\.met\.no\/weatherapi\/tafmetar\/1\.0\/metar\.txt/.test(u)) return r.fulfill({ status: 200, contentType: 'text/plain', body: METARS });
      if (/api\.met\.no\/weatherapi\/tafmetar\/1\.0\/taf\.txt/.test(u)) return r.fulfill({ status: 200, contentType: 'text/plain', body: '' });
      return r.abort();
    });
    const page = await ctx.newPage(), errs = [], tag = mobile ? 'iPhone' : 'ordinateur';
    page.on('pageerror', (e) => errs.push(`erreur JavaScript : ${e.message}`));
    await page.goto(`http://localhost:${PORT}/map.html`);
    await page.waitForFunction(() => window.AWW && window.AWW.metars.LFBP && /direct/.test(document.body.innerText), null, { timeout: 30000 }).catch(() => say(`${tag} : METAR simulés non chargés`));
    if (!hits.relay) say(`${tag} : relais METAR du Worker jamais appelé`);
    if (!mobile && hits.metno) say(`${tag} : met.no appelé alors que le relais a répondu`);
    if (mobile && !hits.metno) say(`${tag} : relais absent, mais pas de repli sur met.no`);
    await page.keyboard.press('/');
    const s = page.locator('input[type=search], #search, input[placeholder*="herch"]').first();
    await s.fill('LFBP'); await page.waitForTimeout(500); await page.getByText('LFBP Pau Pyrénées').first().click(); await page.waitForTimeout(1500);
    const f = await page.evaluate(() => ({ t: document.body.innerText, trend: (document.querySelector('.ad-trend') || {}).innerText || '', rwy: !!document.querySelector('table.rwy-w'), cmp: !!document.getElementById('ad-cmp') }));
    if (!/Tendance sur [23] h/.test(f.trend) || !/dégradation/.test(f.trend)) say(`${tag} : tendance LFBP attendue « dégradation », reçu « ${f.trend} »`);
    if (!f.rwy || !/QFU 305/.test(f.t)) say(`${tag} : pas de tableau de vent par piste (QFU 125 / 305 attendus)`);
    if (!/Analyse des pistes/i.test(f.t) || !/VAC seule|OurAirports/.test(f.t)) say(`${tag} : fiche LFBP sans « Analyse des pistes » ni qualité de la donnée`);
    if (f.rwy && !/pire cas/.test(f.t)) say(`${tag} : tableau de vent par piste sans « pire cas » (rafales 30 kt)`);
    if (!f.cmp) { say(`${tag} : bouton Comparer absent`); await ctx.close(); continue; }
    await page.click('#ad-cmp'); await page.waitForTimeout(800);
    const c = await page.evaluate(() => ({ t: (document.querySelector('table.cmp') || {}).innerText || '', n: document.querySelectorAll('[data-cmp]').length, w: document.documentElement.scrollWidth, vw: innerWidth }));
    if (c.n !== 3) say(`${tag} : 3 champs de comparaison attendus, ${c.n}`);
    if (!/LFBP/.test(c.t) || !/LFBT/.test(c.t) || !/dégradation/.test(c.t) || !/stable/.test(c.t) || !/Meilleure piste/.test(c.t)) say(`${tag} : tableau de comparaison incomplet : ${c.t.replace(/\s+/g, ' ').slice(0, 300)}`);
    if (!/hors :/.test(c.t)) say(`${tag} : LFBP (plafond 600 ft, minimum 1000 ft) devrait être « hors » de mes minimums`);
    if (c.w > c.vw + 2) say(`${tag} : défilement horizontal de la page (${c.w} > ${c.vw})`);
    await page.fill('[data-cmp="2"]', 'lfxx'); await page.waitForTimeout(300);   // code inconnu : pas de plantage
    // tableau de bord météo des terrains (sec-dash.js chargé au clic) : favori LFBT, METAR daté, pas de défilement horizontal
    await page.evaluate(() => { document.getElementById('detail').hidden = true; document.getElementById('q-dash').scrollIntoView(); });
    await page.click('#q-dash'); await page.waitForSelector('.dash-card', { timeout: 15000 }).catch(() => say(`${tag} : tableau de bord sans carte de terrain`));
    const dsh = await page.evaluate(() => ({ t: (document.querySelector('.dash-grid') || {}).innerText || '', w: document.documentElement.scrollWidth, vw: innerWidth }));
    if (!/LFBT/.test(dsh.t) || !/METAR \d\d:\d\d UTC, il y a/.test(dsh.t)) say(`${tag} : tableau de bord incomplet : ${dsh.t.slice(0, 160).replace(/\s+/g, ' ')}`);
    if (dsh.w > dsh.vw + 2) say(`${tag} : tableau de bord : défilement horizontal (${dsh.w} > ${dsh.vw})`);
    // barre : 7 sections (4 boutons ajoutés par extras.js), Pistes ouvre la fiche sur l'analyse
    const rail = await page.evaluate(() => ['btn-layers', 'btn-dash', 'btn-rwy', 'btn-prof', 'btn-prep', 'btn-hist', 'btn-state'].filter((i) => !document.getElementById(i)));
    if (rail.length) say(`${tag} : barre sans ${rail.join(', ')}`);
    await page.evaluate(() => document.getElementById('btn-rwy').click()); await page.waitForSelector('#detail [data-rwy-q]', { timeout: 15000 }).catch(() => say(`${tag} : Pistes sans choix de terrain`));
    await page.fill('#detail [data-rwy-q]', 'lfbp'); await page.press('#detail [data-rwy-q]', 'Enter');
    await page.waitForFunction(() => /Analyse des pistes/i.test(document.getElementById('detail').innerText), null, { timeout: 15000 }).catch(() => say(`${tag} : Pistes n'ouvre pas la fiche LFBP`));
    await page.evaluate(() => document.getElementById('btn-prof').click());
    if (!/Profil vertical/.test(await page.evaluate(() => document.getElementById('detail').innerText))) say(`${tag} : Profil sans explication`);
    // résultat factice (onglets de prepavol.js) : « Profil » ouvre l'onglet qui contient le profil
    const pOn = await page.evaluate(async () => { await window.AWW_loadPrep();
      window.AWW.showPanel('Résultat (test)', '<div class="tabwrap"><div class="tabs" role="tablist"><button type="button" class="tab on" data-tab="res">R</button><button type="button" class="tab" data-tab="route">Route</button></div><div class="tabp on" data-tabp="res">x</div><div class="tabp" data-tabp="route"><svg id="pf-vp-0"></svg></div></div>');
      document.getElementById('btn-prof').click(); return document.querySelector('#detail [data-tabp="route"]').classList.contains('on'); });
    if (!pOn) say(`${tag} : Profil n'ouvre pas l'onglet du profil`);
    await page.evaluate(() => document.getElementById('q-dash').click()); await page.waitForSelector('#detail [data-state]', { timeout: 15000 });
    // état des données (même module) : cycle AIRAC et tableau des fichiers
    await page.click('#detail [data-state]'); await page.waitForSelector('.st-t', { timeout: 15000 }).catch(() => say(`${tag} : état des données sans tableau`));
    const sta = await page.evaluate(() => document.getElementById('detail').innerText);
    if (!/Cycle AIRAC en vigueur : du \d{4}-\d\d-\d\d/.test(sta) || !/METAR/.test(sta)) say(`${tag} : état des données incomplet`);
    if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}-${name}-${mobile ? 'm' : 'd'}.png` });
    errs.forEach(say);
    console.log(`${name} ${tag} : tendance « ${f.trend} », comparaison ${c.t ? 'affichée' : 'ABSENTE'}, ${errs.length} erreur(s)`);
    await ctx.close();
  }
  await browser.close();
}
server.close();
if (problems.length) { console.log(`\n${problems.length} problème(s) :\n - ${problems.join('\n - ')}\nÉCHEC.`); process.exit(1); }
console.log('OK : tendance, vent par piste et comparaison de terrains vérifiés (METAR simulés).');
