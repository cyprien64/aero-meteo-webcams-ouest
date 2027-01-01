// Mesure de fluidité du site (images par seconde, tâches longues) : déplacement et zoom de la carte, défilement du panneau, ouverture d'une fiche.
// Toutes les couches cochées (cas le plus chargé). Open-Meteo : réponse 429 simulée ; fonds de carte : image unie ; tout autre site extérieur coupé.
// Usage : node tests/perf_fluidite.mjs <dossier du site> [port]   ·   BROWSER=chromium (défaut) ou webkit   ·   MOBILE=1 (téléphone simulé)   ·   CHROMIUM_PATH=…   ·   CPU=4 (ralenti, Chromium seulement)
// Ne fait jamais échouer la CI : c'est une mesure, pas un test.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';

const TWEAK = (process.env.TWEAK || '').split(',');
const ROOT = process.argv[2] || '_site', PORT = +(process.argv[3] || 8795), NAME = process.env.BROWSER || 'chromium', MOBILE = !!process.env.MOBILE;
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.png': 'image/png', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json' };
const server = createServer(async (req, res) => {
  const p = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^(\.\.[/\\])+/, '');
  try { let b = await readFile(join(ROOT, p.endsWith('/') ? p + 'index.html' : p)); if (TWEAK.includes('noanim') && /markercluster[^/]*\.js$/.test(p)) b = Buffer.concat([b, Buffer.from('\nL.MarkerClusterGroup.prototype.options.animate = false;')]); res.writeHead(200, { 'Content-Type': TYPES[extname(p)] || 'application/octet-stream' }); res.end(b); } catch { res.writeHead(404); res.end(); }
}).listen(PORT);
let pw;
try { pw = await import('playwright'); } catch { pw = await import('playwright-core'); }
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mN89+5dPQAJYgPd1JYZ0gAAAABJRU5ErkJggg==', 'base64');
const ALL = Object.fromEntries(['metar', 'apt', 'camAero', 'cam', 'obs', 'wind', 'radar', 'vig', 'foudre', 'notam', 'supaip', 'asp', 'siv', 'zones', 'rtba', 'vfr'].map((k) => [k, true]));
// images par seconde, pire image, images de plus de 50 ms, tâches longues (Chromium seulement : WebKit n'a pas l'API longtask)
const summary = (f, lt) => { const d = f.slice(1).map((t, i) => t - f[i]), dur = f.at(-1) - f[0]; return { fps: Math.round((f.length - 1) / dur * 1000), worst: Math.round(Math.max(...d)), janky: d.filter((x) => x > 50).length, lt: lt.length, ltMs: Math.round(lt.reduce((a, x) => a + x, 0)) }; };
console.assert(JSON.stringify(summary([0, 16, 32, 132, 148], [80])) === '{"fps":27,"worst":100,"janky":1,"lt":1,"ltMs":80}', 'summary');

const browser = await pw[NAME].launch(process.env.CHROMIUM_PATH && NAME === 'chromium' ? { executablePath: process.env.CHROMIUM_PATH } : {});
const ctx = await browser.newContext(MOBILE ? { viewport: { width: 390, height: 844 }, isMobile: NAME !== 'firefox', hasTouch: true, deviceScaleFactor: 3 } : { viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2, serviceWorkers: 'block' });
ctx.setDefaultTimeout(5000);
let om = 0;
await ctx.route((u) => !u.href.startsWith(`http://localhost:${PORT}/`), (r) => {
  if (/open-meteo\.com/.test(r.request().url())) { om++; return r.fulfill({ status: 429, contentType: 'application/json', body: '{"error":true,"reason":"test"}' }); }
  return r.request().resourceType() === 'image' ? r.fulfill({ status: 200, contentType: 'image/png', body: PNG }) : r.abort();
});
await ctx.addInitScript((layers) => {
  try { localStorage.setItem('aww.tourDone', '1'); localStorage.setItem('aww.debut', '"carte"'); localStorage.setItem('aww.layers', JSON.stringify(layers)); localStorage.setItem('aww.collapsed', 'false'); } catch { /* stockage refusé */ }
  window.__lt = []; try { new PerformanceObserver((l) => l.getEntries().forEach((e) => window.__lt.push([e.startTime, e.duration]))).observe({ type: 'longtask', buffered: true }); } catch { /* WebKit */ }
  window.__f = []; const loop = (t) => { window.__f.push(t); requestAnimationFrame(loop); }; requestAnimationFrame(loop);
}, ALL);
const page = await ctx.newPage();
const errs = []; page.on('pageerror', (e) => errs.push(e.message));
if (+process.env.CPU > 1 && NAME === 'chromium') await (await ctx.newCDPSession(page)).send('Emulation.setCPUThrottlingRate', { rate: +process.env.CPU });
await page.goto(`http://localhost:${PORT}/map.html`);
const CSS = { noblur: '* { -webkit-backdrop-filter: none !important; backdrop-filter: none !important; }', nofilter: '.leaflet-pane * { filter: none !important; box-shadow: none !important; }' };
for (const t of TWEAK) if (CSS[t]) await page.addStyleTag({ content: CSS[t] });
await page.waitForTimeout(12000);   // données, couches et regroupements chargés
const W = MOBILE ? 390 : 1280, H = MOBILE ? 844 : 800, cx = W / 2, cy = H * 0.62;
const sum = summary.toString();
async function measure(name, fn) {
  const t0 = await page.evaluate(() => performance.now());
  let note; try { note = await fn(); } catch (e) { note = 'erreur : ' + e.message.split('\n')[0]; } await page.waitForTimeout(300);
  const r = await page.evaluate(([t0, s]) => { const summary = (0, eval)(`(${s})`); return summary(window.__f.filter((t) => t >= t0), window.__lt.filter(([x]) => x >= t0).map(([, d]) => d)); }, [t0, sum]).catch(() => null);
  console.log(r ? `${name.padEnd(22)} ${String(r.fps).padStart(3)} img/s · pire image ${String(r.worst).padStart(4)} ms · images > 50 ms : ${String(r.janky).padStart(3)} · tâches longues ${r.lt} (${r.ltMs} ms)${note ? ' · ' + note : ''}` : `${name} : mesure impossible`);
}
const drag = async (dx, dy) => {
  if (MOBILE) { await page.touchscreen.tap(cx, cy).catch(() => {}); }
  await page.mouse.move(cx, cy); await page.mouse.down();
  for (let i = 1; i <= 40; i++) { await page.mouse.move(cx + dx * i, cy + dy * i); await page.waitForTimeout(16); }
  await page.mouse.up();
};
if (await page.locator('#detail').isVisible()) { await page.click('#detail-close'); await page.waitForTimeout(500); }   // « Quoi de neuf ? » ouvert au démarrage
console.log(`== ${NAME}${MOBILE ? ' (téléphone simulé)' : ''}${TWEAK[0] ? ' [' + TWEAK.join(',') + ']' : ''}, toutes couches, ${ROOT}`);
await measure('carte : déplacement', async () => { for (let k = 0; k < 4; k++) await drag(k % 2 ? -6 : 6, k % 2 ? -2 : 2); });
await measure('carte : zoom', async () => { if (MOBILE) return 'non mesuré (pas de molette)'; await page.mouse.move(cx, cy); for (let i = 0; i < 6; i++) { await page.mouse.wheel(0, i < 3 ? -120 : 120); await page.waitForTimeout(400); } });
await measure('panneau : défilement', async () => {
  const bb = await page.locator('#panel-body').boundingBox().catch(() => null); if (!bb || bb.height < 50) return 'panneau fermé';
  await page.mouse.move(bb.x + bb.width / 2, bb.y + Math.min(bb.height / 2, 250));
  for (let i = 0; i < 40; i++) { await page.mouse.wheel(0, i < 20 ? 50 : -50); await page.waitForTimeout(16); }
});
await measure('fiche : ouverture', async () => {
  await page.fill('#search', 'LFBP').catch(() => {}); await page.waitForTimeout(400);
  const li = page.locator('#results li').first(); if (!(await li.count())) return 'résultat LFBP absent';
  await li.click(); await page.waitForTimeout(1500); return (await page.locator('#detail').isVisible()) ? '' : 'fiche non ouverte';
});
await measure('fiche : défilement', async () => {
  const bb = await page.locator('#detail').boundingBox().catch(() => null); if (!bb) return 'fiche fermée';
  await page.mouse.move(bb.x + bb.width / 2, bb.y + Math.min(bb.height / 2, 300));
  for (let i = 0; i < 40; i++) { await page.mouse.wheel(0, i < 20 ? 60 : -60); await page.waitForTimeout(16); }
});
const n = await page.evaluate(() => [document.querySelectorAll('.leaflet-marker-icon').length, document.getElementsByTagName('*').length]);
console.log(`   marqueurs ${n[0]} · éléments ${n[1]} · Open-Meteo simulé ${om} · erreurs JS ${errs.length}${errs.length ? ' : ' + errs.slice(0, 2).join(' | ') : ''}`);
await browser.close(); server.close();
