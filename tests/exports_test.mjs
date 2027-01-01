// Vérifie les fichiers et le lien emportés avec une préparation LFBP → LFBZ, sans réseau extérieur.
// Usage : node tests/exports_test.mjs [dossier du site] [port]. BROWSERS=chromium,webkit ; CHROMIUM_PATH.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';

const ROOT = process.argv[2] || '.', PORT = +(process.argv[3] || 8795);
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png' };
const server = createServer(async (q, r) => {
  const p = normalize(decodeURIComponent(new URL(q.url, 'http://x').pathname)).replace(/^(\.\.[/\\])+/, '');
  try { const b = await readFile(join(ROOT, p.endsWith('/') ? p + 'index.html' : p)); r.writeHead(200, { 'Content-Type': TYPES[extname(p)] || 'application/octet-stream' }); r.end(b); }
  catch { r.writeHead(404); r.end(); }
}).listen(PORT);
let pw;
try { pw = await import('playwright'); } catch { pw = await import('playwright-core'); }

process.env.TZ = 'UTC';   // même fuseau que le navigateur du test : « la veille à 18 h » se calcule en heure locale
const problems = [], DEFAUTS_CONNUS = [];
const CLOCK = '2026-12-26T19:47:00Z';
const departure = new Date(Date.parse(CLOCK) + 48 * 3600e3);
const b64 = (s) => Buffer.from(s).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const attendu = (d) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');

async function page0(br) {
  const ctx = await br.newContext({ serviceWorkers: 'block', locale: 'fr-FR', timezoneId: 'UTC' });
  ctx.setDefaultTimeout(15000);
  await ctx.route('**/*', (r) => {
    const url = r.request().url();
    if (url.startsWith(`http://localhost:${PORT}/`)) return r.continue();
    if (/open-meteo\.com/.test(url)) return r.fulfill({ status: 429, contentType: 'application/json', body: '{"error":true}' });
    return r.abort();
  });
  await ctx.clock.install({ time: new Date(CLOCK) });
  await ctx.addInitScript(() => { localStorage.setItem('aww.tourDone', '1'); localStorage.setItem('aww.debut', '"carte"'); localStorage.setItem('aww.newsSeen', '999'); });
  const p = await ctx.newPage(), errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  return { ctx, p, errs };
}
const attend = async (p, f, ms = 45000) => {
  for (const t = Date.now(); Date.now() - t < ms;) {
    if (await p.evaluate(f).catch(() => false)) return true;
    await p.clock.runFor(20000).catch(() => {});
    await new Promise((r) => setTimeout(r, 100));
  }
  return false;
};

const input = {
  dep: 'LFBP', arr: 'LFBZ', ft: 2500, m1: 75, m2: 70, m3: 0, fuel: 80,
  pil: 'Pilote Essai', lic: '2027-06-30', licenceNumber: '987654321', time: departure.toISOString(),
};

for (const name of (process.env.BROWSERS || 'chromium').split(',')) {
  const br = await pw[name].launch(process.env.CHROMIUM_PATH && name === 'chromium' ? { executablePath: process.env.CHROMIUM_PATH } : {});
  const { ctx, p, errs } = await page0(br);
  try {
    await p.goto(`http://localhost:${PORT}/map.html?skin=redesign#vol=${b64(JSON.stringify(input))}`);
    const resultat = await attend(p, () => !!document.querySelector('.aww-r [data-fil="vol"]'));
    if (!resultat) { problems.push(`[${name}] pas de résultat pour LFBP → LFBZ`); continue; }

    const route = await p.evaluate(() => {
      const b = window.AWW_LASTTRIP && window.AWW_LASTTRIP[0];
      return b && { ids: b.ids, pts: b.pts, depT: new Date(b.depT).toISOString() };
    });
    if (!route) { problems.push(`[${name}] route calculée absente`); continue; }

    await p.click('.r-actions [data-a="plus"]'); for (const g of ['partage', 'suivi']) await p.click(`#aww-r-plus [data-g="${g}"] > summary`);
    const [icsDownload] = await Promise.all([p.waitForEvent('download'), p.click('#pf-ics-0')]);
    const ics = await readFile(await icsDownload.path(), 'utf8');
    const events = ics.split('BEGIN:VEVENT').slice(1).map((s) => s.split('END:VEVENT')[0]);
    const starts = events.map((e) => /^DTSTART:(.+)$/m.exec(e)?.[1]);
    const departureDate = new Date(route.depT), veille = new Date(departureDate);
    veille.setDate(veille.getDate() - 1); veille.setHours(18, 0, 0, 0);
    const jour = new Date(departureDate.getTime() - 90 * 60000);
    const summaries = events.map((e) => /^SUMMARY:(.+)$/m.exec(e)?.[1] || '');
    if (!ics.startsWith('BEGIN:VCALENDAR\r\n') || !ics.endsWith('END:VCALENDAR')) problems.push(`[${name}] fichier calendrier mal formé`);
    if (starts.some((s) => !s || !/^\d{8}T\d{6}Z$/.test(s))) problems.push(`[${name}] dates de rappel pas en UTC`);
    if (!starts.includes(attendu(veille)) || !starts.includes(attendu(jour))) problems.push(`[${name}] rappels non placés par rapport au départ (${starts.join(', ')})`);
    if (!summaries.some((s) => s.includes('LFBP') && s.includes('LFBZ'))) problems.push(`[${name}] noms des deux terrains absents des rappels`);

    await p.click('#pf-share-0').catch(() => {});
    if (!await attend(p, () => !!document.querySelector('#aww-r-plus input[readonly]'))) {
      problems.push(`[${name}] lien de partage absent`);
    } else {
      const url = await p.locator('#aww-r-plus input[readonly]').inputValue();
      const shared = new URL(url);
      const payload = JSON.parse(Buffer.from(shared.hash.slice('#vol='.length).replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8'));
      if (url.includes(input.pil) || url.includes(input.licenceNumber) || 'pil' in payload || 'licenceNumber' in payload || JSON.stringify(payload).includes(input.licenceNumber)) problems.push(`[${name}] donnée personnelle présente dans le lien`);

      const { ctx: ctx2, p: p2, errs: errs2 } = await page0(br);
      try {
        await p2.goto(url);
        const rempli = await attend(p2, () => document.querySelector('#pf-dep')?.value === 'LFBP' && document.querySelector('#pf-arr')?.value === 'LFBZ' && document.querySelector('#pf-ft')?.value === '2500' && !!document.querySelector('#pf-time')?.value);
        if (!rempli) problems.push(`[${name}] le lien ne remplit pas départ, arrivée, altitude et heure`);
        else {
          const form = await p2.evaluate(() => ({ dep: document.querySelector('#pf-dep').value, arr: document.querySelector('#pf-arr').value, alt: document.querySelector('#pf-ft').value, time: new Date(document.querySelector('#pf-time').value).toISOString() }));
          if (form.dep !== input.dep || form.arr !== input.arr || +form.alt !== input.ft || form.time !== departure.toISOString()) problems.push(`[${name}] valeurs du formulaire différentes après partage : ${JSON.stringify(form)}`);
        }
        errs2.forEach((e) => problems.push(`[${name}] page du lien partagé : ${e}`));
      } finally { await ctx2.close(); }
    }

    await p.click('.r-onglets .tab[data-tab="route"]');
    const [gpxDownload] = await Promise.all([p.waitForEvent('download'), p.click('#pf-gpx-0')]);
    const gpx = await readFile(await gpxDownload.path(), 'utf8');
    const points = await p.evaluate((text) => {
      const doc = new DOMParser().parseFromString(text, 'application/xml');
      return { bad: !!doc.querySelector('parsererror'), points: [...doc.querySelectorAll('rte rtept')].map((x) => ({ id: x.querySelector('name')?.textContent, lat: +x.getAttribute('lat'), lon: +x.getAttribute('lon') })) };
    }, gpx);
    if (points.bad) problems.push(`[${name}] XML GPX illisible`);
    if (points.points.map((x) => x.id).join('|') !== route.ids.join('|')) problems.push(`[${name}] points GPX hors de l'ordre de la route (${points.points.map((x) => x.id).join(' → ')})`);
    if (points.points[0]?.id !== 'LFBP' || points.points.at(-1)?.id !== 'LFBZ') problems.push(`[${name}] premier ou dernier point GPX incorrect`);
    if (points.points.length !== route.pts.length || points.points.some((x, i) => Math.abs(x.lat - route.pts[i][0]) > 0.001 || Math.abs(x.lon - route.pts[i][1]) > 0.001)) problems.push(`[${name}] coordonnées GPX différentes de la route calculée`);
    errs.forEach((e) => problems.push(`[${name}] ${e}`));

    const { ctx: ctx3, p: p3, errs: errs3 } = await page0(br);
    try {
      let lienIllisible = false;
      p3.on('console', (m) => { if (m.type() === 'warning' && /lien de vol illisible/.test(m.text())) lienIllisible = true; });
      await p3.goto(`http://localhost:${PORT}/map.html?skin=redesign#vol=eyJkZXAiOiJMRkJQ`);
      const carte = await attend(p3, () => !!(window.AWW && document.querySelector('.leaflet-container')), 15000);
      if (!carte) problems.push(`[${name}] la carte ne s'ouvre pas avec un lien tronqué`);
      for (let i = 0; i < 30 && !lienIllisible; i++) { await p3.clock.runFor(1000).catch(() => {}); await new Promise((r) => setTimeout(r, 100)); }
      if (!lienIllisible) problems.push(`[${name}] le lien tronqué n'a pas été traité`);
      if (errs3.length) problems.push(`[${name}] erreur JavaScript avec un lien tronqué : ${errs3.join(' | ')}`);
    } finally { await ctx3.close(); }
  } catch (e) {
    problems.push(`[${name}] ${e.message.split('\n')[0]} ${(e.stack.match(/exports_test.mjs:\d+/) || [''])[0]}`);
  } finally { await ctx.close(); await br.close(); }
}
server.close();
if (DEFAUTS_CONNUS.length) console.log(`Défauts connus (non bloquants) :\n - ${DEFAUTS_CONNUS.join('\n - ')}`);
if (problems.length) { console.log(`${problems.length} problème(s) :\n - ${problems.join('\n - ')}\nÉCHEC.`); process.exit(1); }
console.log('OK : rappels UTC, GPX, lien de partage et lien tronqué vérifiés.');
