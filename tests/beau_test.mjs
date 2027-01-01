// « Comparer » une webcam : image de beau temps gardée sur l'appareil, encore là caméra coupée, puis supprimée. Chromium : le service worker est nécessaire.
// Usage : node tests/beau_test.mjs [dossier du site] [port]. CHROMIUM_PATH ; SHOT=<fichier>.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
const ROOT = process.argv[2] || '.', PORT = +(process.argv[3] || 8792), TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png' };
const lit = async (p) => readFile(join(ROOT, normalize(p.endsWith('/') ? `${p}index.html` : p).replace(/^(\.\.[/\\])+/, '')));
const server = createServer(async (q, r) => { const p = decodeURIComponent(new URL(q.url, 'http://x').pathname); try { const b = await lit(p); r.writeHead(200, { 'Content-Type': TYPES[extname(p)] || (p.endsWith('/') ? TYPES['.html'] : 'application/octet-stream') }); r.end(b); } catch { r.writeHead(404); r.end(); } }).listen(PORT);
const cam = createServer(async (q, r) => { r.writeHead(200, { 'Content-Type': 'image/png' }); r.end(await lit('/icons/icon192.png')); }).listen(PORT + 100);   // autre origine, sans CORS, comme une vraie webcam
let pw; try { pw = await import('playwright'); } catch { pw = await import('playwright-core'); }
const problems = [], dit = (ok, m) => { if (!ok) problems.push(m); }, attend = async (p, f, ms = 25000) => { for (const t = Date.now(); Date.now() - t < ms;) { if (await p.evaluate(f).catch(() => false)) return true; await new Promise((r) => setTimeout(r, 150)); } return false; };
const br = await pw.chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}), ctx = await br.newContext({ viewport: { width: 390, height: 844 }, locale: 'fr-FR' }), p = await ctx.newPage(); ctx.setDefaultTimeout(10000);
p.on('pageerror', (e) => dit(false, e.message)); await ctx.route((u) => u.hostname !== 'localhost', (r) => r.abort()); await ctx.addInitScript(() => { localStorage.setItem('aww.tourDone', '1'); localStorage.setItem('aww.debut', '"carte"'); localStorage.setItem('aww.newsSeen', '999'); });
const ouvre = () => p.evaluate((img) => window.AWW_kit.ouvre('beau', { nom: 'Webcam <i>x</i>', img, page: 'https://exemple.test/', age: 'Image de 12:00Z' }), `http://localhost:${PORT + 100}/a.png?x=1&y=2`), T = () => p.evaluate(() => document.querySelector('.p-cadre').innerText.replace(/\s+/g, ' ')), larges = () => p.evaluate(() => [...document.querySelectorAll('.c-deux img')].map((i) => i.naturalWidth).join());
try {
  await p.goto(`http://localhost:${PORT}/map.html`); if (!await attend(p, () => !!navigator.serviceWorker.controller && !!window.AWW_kit.ouvre)) throw new Error('service worker non installé');
  await ouvre(); await p.click('[data-c="garde"]'); await p.waitForSelector('[data-c="ote"]'); dit(/Image gardée/.test(await T()) && /gardée le/.test(await T()), `image non gardée : ${await T()}`); dit(await attend(p, () => [...document.querySelectorAll('.c-deux img')].every((i) => i.naturalWidth === 192), 4000), `images affichées : ${await larges()}`);
  if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT });
  await p.click('.p-fermer'); cam.close(); cam.closeAllConnections(); await p.reload(); await attend(p, () => !!(window.AWW_kit && window.AWW_kit.ouvre)); await ouvre(); dit(await attend(p, () => { const i = document.querySelector('.c-deux figure:last-child img'); return !!i && i.naturalWidth === 192; }, 6000), 'image de beau temps perdue après rechargement');
  await p.click('[data-c="garde"]'); await p.waitForTimeout(400); dit(/Rien n'a changé/.test(await T()) && await p.evaluate(async () => (await (await caches.open('aww-cam-beau')).keys()).length === 1), `caméra coupée : image gardée abîmée : ${await T()}`);
  await p.click('[data-c="ote"]'); await p.waitForTimeout(400); dit(await p.evaluate(async () => (await (await caches.open('aww-cam-beau')).keys()).length === 0 && localStorage.getItem('aww.camBeau') === '{}'), 'image non supprimée');
} catch (e) { dit(false, e.message.slice(0, 300)); }
await br.close(); server.close(); cam.close(); if (problems.length) { console.log(problems.join('\n')); process.exit(1); } console.log('OK : webcam comparée au beau temps.');
