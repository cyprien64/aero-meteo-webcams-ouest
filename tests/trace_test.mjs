// La panne au pire moment et Ton avion tel qu'il vole : un vol fabriqué de Pau à Biarritz, bas au-dessus d'un endroit sans champ. Relief, champs et photos fabriqués, aucun accès réseau.
// Usage : node tests/trace_test.mjs [dossier du site] [port]. CHROMIUM_PATH ; SHOT=<préfixe> ; RELIEF=vrai : relief, champs et photos réels.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { deflateSync, crc32 } from 'node:zlib';
const ROOT = process.argv[2] || '.', PORT = +(process.argv[3] || 8795), SHOT = process.env.SHOT, VRAI = process.env.RELIEF === 'vrai', TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2' };
const server = createServer(async (q, r) => { const p = normalize(decodeURIComponent(new URL(q.url, 'http://x').pathname)); try { const b = await readFile(join(ROOT, p)); r.writeHead(200, { 'Content-Type': TYPES[extname(p)] || 'application/octet-stream' }); r.end(b); } catch { r.writeHead(404); r.end(); } }).listen(PORT);
const bloc = (t, d) => { const h = Buffer.concat([Buffer.from(t), d]), o = Buffer.alloc(d.length + 12); o.writeUInt32BE(d.length, 0); h.copy(o, 4); o.writeUInt32BE(crc32(h), d.length + 8); return o; };
const raw = Buffer.alloc(256 * 769); for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) { const v = 32968 + Math.round(700 * Math.max(0, 1 - Math.hypot(x - 128, y - 128) / 60)), o = y * 769 + 1 + x * 3; raw[o] = v >> 8; raw[o + 1] = v & 255; raw[o + 2] = 0; }
const I = Buffer.alloc(13); I.writeUInt32BE(256, 0); I.writeUInt32BE(256, 4); I[8] = 8; I[9] = 2; const TUILE = Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), bloc('IHDR', I), bloc('IDAT', deflateSync(raw)), bloc('IEND', Buffer.alloc(0))]);
let pw; try { pw = await import('playwright'); } catch { pw = await import('playwright-core'); }
const problems = [], dit = (ok, m) => { if (!ok) problems.push(m); };
// Pau → Biarritz en ligne droite, 2 700 ft, sauf un passage à 1 500 ft près de 0,80° O ; GPS 60 ft trop haut ; roulage enregistré
const A0 = [43.38, -.4186], B0 = [43.4684, -1.5233], MT = 111194.9, T0 = Date.parse('2026-05-10T09:00:00Z');
function vol() {
  const T = [], el = 616, el2 = 245; let t = 0; const p = (la, lo, alt, gs, d) => { T.push([T0 + t * 1000, +la.toFixed(5), +lo.toFixed(5), Math.round(alt + 60), gs]); t += d; };
  for (let i = 0; i < 20; i++) p(A0[0], A0[1] + i * 2e-4, el, 8, 5);
  const N = 420; for (let i = 0; i <= N; i++) { const f = i / N, la = A0[0] + (B0[0] - A0[0]) * f, lo = A0[1] + (B0[1] - A0[1]) * f, bas = Math.abs(lo + .8) < .05; p(la, lo, Math.min(bas ? 1500 : 2700, el + 30 + i * 60, el2 + 30 + (N - i) * 50), 105, 4.2); }
  for (let i = 0; i < 20; i++) p(B0[0], B0[1] - i * 2e-4, el2, 8, 5);
  const l = (a, b, ft) => ({ et: 0, from: 'A', to: 'B', a, b, dist: 24, tc: 276, gs: 112, ft, vent: { dir: 270, spd: 8 } }), M = [(A0[0] + B0[0]) / 2, (A0[1] + B0[1]) / 2];
  return { route: [{ dep: 'LFBP', arr: 'LFBZ', reg: '', fin: 9, vf: 70, legs: [l(A0, M, 2700), l(M, B0, 2700)] }], jauges: null, trace: T };
}
// triangle au départ de Pau, vent 250° 18 kt, 105 kt de vitesse propre pour 113 prévus (vent prévu 270° 10 kt) ; jauges lues après une heure
const RAD = Math.PI / 180, comp = (cap, tas, w) => { const t = w[1] * Math.sin((w[0] - cap) * RAD); return Math.sqrt(tas * tas - t * t) - w[1] * Math.cos((w[0] - cap) * RAD); };
function triangle(t0) {
  const T = [], legs = []; let t = 0, la = A0[0], lo = A0[1]; const p = (alt, gs, d) => { T.push([t0 + t * 1000, +la.toFixed(5), +lo.toFixed(5), Math.round(alt), gs]); t += d; }; for (let i = 0; i < 60; i++) p(616, 9, 5);
  for (const [n, cap] of [40, 160, 280].entries()) { const gs = comp(cap, 105, [250, 18]), dist = 30, a = [la, lo], m = dist / gs * 3600, K = Math.floor(m / 5); for (let i = 0; i < K; i++) { la += gs * 5 / 3600 / 60 * Math.cos(cap * RAD); lo += gs * 5 / 3600 / 60 * Math.sin(cap * RAD) / Math.cos(la * RAD); p(n === 0 ? Math.min(2700, 616 + i * 50) : n === 2 ? Math.min(2700, 616 + (K - i) * 60) : 2700, Math.round(gs), 5); } legs.push({ et: 0, from: `P${n}`, to: `P${n + 1}`, a, b: [la, lo], dist, tc: cap, gs: comp(cap, 113, [270, 10]), ft: 2700, vent: { dir: 270, spd: 10 } }); }
  for (let i = 0; i < 30; i++) p(616, 5, 5); return { route: [{ dep: 'LFBP', arr: 'LFBP', reg: 'F-TEST', bord: 90, ff: 24, legs }], jauges: { t: t0 + 300000 + 3600000, L: 66 }, trace: T };
}
const br = await pw.chromium.launch({ args: [process.platform === 'darwin' ? '--use-angle=metal' : '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'], ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}) });
const ctx = await br.newContext({ serviceWorkers: 'block', locale: 'fr-FR', timezoneId: 'Europe/Paris', viewport: { width: 390, height: 844 }, deviceScaleFactor: SHOT ? 2 : 1, hasTouch: true, isMobile: true, acceptDownloads: true }); ctx.setDefaultTimeout(20000); const dehors = [];
await ctx.route((u) => !u.href.startsWith(`http://localhost:${PORT}/`) && u.protocol !== 'blob:', (r) => { const u = r.request().url(); if (VRAI && /data\.geopf\.fr/.test(u)) return r.continue(); if (/elevation-tiles-prod/.test(u)) return VRAI ? r.continue() : r.fulfill({ contentType: 'image/png', headers: { 'Access-Control-Allow-Origin': '*' }, body: TUILE }); if (/data\.geopf\.fr\/wmts/.test(u)) return VRAI ? r.continue() : r.fulfill({ contentType: 'image/png', headers: { 'Access-Control-Allow-Origin': '*' }, body: TUILE }); if (r.request().method() !== 'GET') dehors.push(u); return r.abort(); });
await ctx.addInitScript(() => { localStorage.setItem('aww.tourDone', '1'); localStorage.setItem('aww.debut', '"carte"'); localStorage.setItem('aww.newsSeen', '999'); });
const p = await ctx.newPage(), errs = []; p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => { if (m.type() === 'error' && /écran|Assertion|tour de piste|rejeu|atterr/.test(m.text())) errs.push(m.text()); });
const attend = async (f, ms, a) => { for (const t = Date.now(); Date.now() - t < ms;) { if (await p.evaluate(f, a).catch(() => false)) return true; await new Promise((r) => setTimeout(r, 120)); } return false; };
const boite = (s) => p.locator(`.p-cadre:last-of-type ${s}`), texte = () => p.innerText('.p-cadre:last-of-type .p-corps');
if (!VRAI) await ctx.route(/data\.geopf\.fr/, (r) => {
  const u = r.request().url(), h = { 'Access-Control-Allow-Origin': '*' }; if (/wms-r/.test(u)) return r.fulfill({ contentType: 'image/x-bil', headers: h, body: Buffer.from(new Float32Array(255 * 255).fill(100).buffer) }); if (/wmts/.test(u)) return r.fulfill({ contentType: 'image/png', headers: h, body: TUILE });
  const F = []; if (/RPG/.test(u)) { const [la0, lo0, la1, lo1] = new URL(u).searchParams.get('BBOX').split(',').map(Number), la = (la0 + la1) / 2, lo = (lo0 + lo1) / 2; if (Math.abs(lo + .8) > .06) for (const k of [-1, 1, 2]) { const a = la + .006 * k, b = lo + .004; F.push({ geometry: { type: 'Polygon', coordinates: [[[b, a], [b + .008, a], [b + .008, a + .0014], [b, a + .0014], [b, a]]] }, properties: { code_group: '18', surf_parc: 9 } }); } }
  return r.fulfill({ contentType: 'application/json', headers: h, body: JSON.stringify({ features: F }) });
});
try {
  await p.goto(`http://localhost:${PORT}/map.html`); dit(await attend(() => !!(window.AWW_kit && window.AWW_kit.ouvre && window.AWW.aptByIcao), 20000), 'site non chargé');
  const V = vol(); await p.evaluate((x) => window.AWW_kit.ouvre('apres', x), V); await attend(() => !!document.querySelector('[data-i="pire"]'), 15000); await boite('[data-i="pire"]').click();
  dit(await attend(() => !!document.querySelector('.pi-un'), 60000), `panne non étudiée : ${(await texte()).slice(0, 300)}`); let t = await texte(); dit(/calée sur ton roulage/.test(t) && /270° 8 kt/.test(t) && /jamais pour choisir un champ en vol/.test(t), `limites absentes : ${t.slice(0, 900)}`);
  if (!VRAI) { const o = await p.evaluate((x) => { const pts = window.AWW_apres.analyse(x).pts, r = window.AWW_pire.serres(pts, () => 328, { fin: 9, biais: 60, T: [], sauf: [{ la: 43.38, lo: -.4186 }, { la: 43.4684, lo: -1.5233 }] }); return r.L.map((c) => [c.p.lo, Math.round(c.h)]); }, V); dit(o.length === 4 && o.some(([lo, h]) => Math.abs(lo + .8) < .06 && h === 1172) && o.every((x, i) => !i || x[1] >= o[i - 1][1]), `endroit le plus bas : ${JSON.stringify(o)}`); dit(/1\s?(150|200)\s*ft/.test(t) && /Aucun champ connu/.test(t) && /ne connaît aucune parcelle/.test(t), `pire moment : ${t.slice(0, 400)}`); }
  if (SHOT) await p.screenshot({ path: `${SHOT}-pire.png` });
  const petits = await p.$$eval('.p-cadre:last-of-type button', (B) => B.filter((b) => b.getClientRects().length && b.getBoundingClientRect().height < 43.5).map((b) => b.innerText)); dit(!petits.length, `boutons trop petits : ${petits}`); dit(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'la page déborde');
  if (await p.evaluate(() => !document.createElement('canvas').getContext('webgl'))) throw new Error('Chromium sans WebGL');
  await boite(`[data-n="${VRAI ? 0 : 1}"]`).click(); dit(await attend(() => !!document.querySelector('.t3[data-lieu="1"]'), 40000), 'vue en 3D jamais prête'); dit(await attend(() => !/Lecture des champs/.test(document.querySelector('.p-cadre:last-of-type .s-info').innerText), 40000), 'champs jamais lus en 3D'); await p.waitForTimeout(VRAI ? 9000 : 600);
  const info = () => p.innerText('.p-cadre:last-of-type .s-info'), haut = async () => +((await info()).replace(/\s/g, '').match(/(\d+)ftau-dessusdusol/) || [])[1], h0 = await haut(); dit(h0 > 300 && (VRAI || /prairie permanente/.test(await info())), `panne en 3D : ${await info()}`); if (SHOT) await p.screenshot({ path: `${SHOT}-3d.png` });
  await boite('[data-s="haut"]').click(); await p.waitForTimeout(500); dit(await haut() === h0 + 500, `500 ft de plus : ${h0} → ${await haut()}`); if (SHOT) await p.screenshot({ path: `${SHOT}-3d-haut.png` }); dit(!/undefined|NaN/.test(await p.innerText('.p-cadre:last-of-type')), 'texte cassé en 3D'); await p.keyboard.press('Escape');
  // avion en vrai : trois vols, vitesse et vent retrouvés, différence montrée au résultat
  const N = [0, 1, 2].map((i) => triangle(T0 + (i + 1) * 864e5)), m = await p.evaluate(async (L) => { for (const v of L) { await window.AWW_kit.ouvre('apres', v); window.AWW_kit.fermeTout(); } const t = Date.now(); while (!window.AWW_allure && Date.now() - t < 9000) await new Promise((r) => setTimeout(r, 50)); return L.map((v) => window.AWW_allure.mesure(v)); }, N);
  dit(m.every((x) => x && x.sur && Math.abs(x.tas - 105) <= 2 && Math.abs(x.pr - 113) <= 1 && Math.abs(x.w[0] - 250) <= 8 && Math.abs(x.w[1] - 18) <= 2 && x.roul === 5 && Math.abs(x.mont - 600) <= 30 && Math.abs(x.conso[0] - 24) <= 1 && x.rm > x.pm), `avion mesuré : ${JSON.stringify(m[0])}`);
  await p.evaluate(() => window.AWW_kit.ouvre('allure')); dit(await attend(() => /F-TEST/.test((document.querySelector('.p-cadre:last-of-type .p-corps') || { innerText: '' }).innerText), 12000), 'écran avion vide'); t = await texte(); dit(/−8 kt/.test(t) && /moins vite que prévu/.test(t) && /Vent rencontré/.test(t) && /ne sont pas modifiés/.test(t), `avion en vrai : ${t.slice(0, 500)}`); dit(await p.evaluate(() => { const c = document.querySelector('.p-cadre:last-of-type .p-corps'); return c.scrollWidth <= c.clientWidth + 1; }), 'écran avion trop large'); if (SHOT) await p.screenshot({ path: `${SHOT}-allure.png` });
  dit(await p.evaluate(() => window.AWW.store.get('allure').C['F-TEST'].d === -8 && !('' in window.AWW.store.get('allure').C)), 'écart non gardé');
} catch (e) { problems.push(`interrompu : ${e.message.split('\n').slice(0, 4).join(' ')}`); }
if (errs.length) problems.push(`erreurs JS : ${[...new Set(errs)].join(' | ')}`); await br.close(); server.close();
if (problems.length) { console.log(`${problems.length} problème(s) :\n - ${problems.join('\n - ')}\nÉCHEC.`); process.exit(1); }
console.log('OK : panne au pire moment trouvée, chiffrée et revue en 3D, avec 500 ft de plus ; avion mesuré en vrai sur trois vols.');
