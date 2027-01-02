// Mes atterrissages : deux vols fabriqués à Pau (posé-décollé, tours de piste, arrêt), chiffres retrouvés, profil, progrès, revoir en 3D et course contre le fantôme. Relief et photos fabriqués, aucun accès réseau.
// Usage : node tests/atterr_test.mjs [dossier du site] [port]. CHROMIUM_PATH ; SHOT=<préfixe> ; RELIEF=vrai : relief et photos réels.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { deflateSync, crc32 } from 'node:zlib';
const ROOT = process.argv[2] || '.', PORT = +(process.argv[3] || 8796), SHOT = process.env.SHOT, VRAI = process.env.RELIEF === 'vrai', TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2' };
const server = createServer(async (q, r) => { const p = normalize(decodeURIComponent(new URL(q.url, 'http://x').pathname)); try { const b = await readFile(join(ROOT, p)); r.writeHead(200, { 'Content-Type': TYPES[extname(p)] || 'application/octet-stream' }); r.end(b); } catch { r.writeHead(404); r.end(); } }).listen(PORT);
const bloc = (t, d) => { const h = Buffer.concat([Buffer.from(t), d]), o = Buffer.alloc(d.length + 12); o.writeUInt32BE(d.length, 0); h.copy(o, 4); o.writeUInt32BE(crc32(h), d.length + 8); return o; };
const raw = Buffer.alloc(256 * 769); for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) { const v = 32968 + Math.round(700 * Math.max(0, 1 - Math.hypot(x - 128, y - 128) / 60)), o = y * 769 + 1 + x * 3; raw[o] = v >> 8; raw[o + 1] = v & 255; raw[o + 2] = 0; }
const I = Buffer.alloc(13); I.writeUInt32BE(256, 0); I.writeUInt32BE(256, 4); I[8] = 8; I[9] = 2; const TUILE = Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), bloc('IHDR', I), bloc('IDAT', deflateSync(raw)), bloc('IEND', Buffer.alloc(0))]);
let pw; try { pw = await import('playwright'); } catch { pw = await import('playwright-core'); }
const problems = [], dit = (ok, m) => { if (!ok) problems.push(m); };
// piste 31 de Pau : s mètres après le seuil, w à droite, hauteur (ft), vitesse (kt) ; GPS 40 ft trop haut
const A0 = [43.374535, -.408326], B0 = [43.387665, -.433287], MT = 111194.9, kx = Math.cos(A0[0] * Math.PI / 180), dx = (B0[1] - A0[1]) * MT * kx, dy = (B0[0] - A0[0]) * MT, len = Math.hypot(dx, dy), u = [dx / len, dy / len], elev = 187.85 / .3048;
function vol(t0, tours, large, pente, roule = true) {
  const T = []; let t = 0; const p = (s, w, h, gs, d = 2) => { T.push([t0 + t * 1000, +(A0[0] + (u[1] * s - u[0] * w) / MT).toFixed(5), +(A0[1] + (u[0] * s + u[1] * w) / MT / kx).toFixed(5), Math.round(elev + 40 + h), gs]); t += d; };
  const finale = (w) => { for (let s = -2600; s < 250; s += 62) p(s, w, Math.max(0, (200 - s) * pente / .3048), 62 + (s % 3)); };
  if (roule) for (let i = 0; i < 12; i++) p(900 + i * 8, 60, 0, 8, 5);
  for (let i = 0; i < 8; i++) p(900 + i * 60, 0, 0, 20 + i * 6); for (let s = 1400; s < 3200; s += 75) p(s, 0, (s - 1400) * .5, 75);
  for (let n = 0; n < tours; n++) {
    for (let w = 0; w > -large; w -= 80) p(3200, w, 950, 85); for (let s = 3200; s > -2600; s -= 88) p(s, -large, 1000 + 20 * Math.sin(s / 500), 88); for (let w = -large; w < 0; w += 75) p(-2600, w, 850 - 400 * (1 + w / large), 75);
    finale(6); if (n < tours - 1) { for (let s = 250; s < 1000; s += 45) p(s, 0, 0, 44); for (let s = 1000; s < 3200; s += 75) p(s, 0, (s - 1000) * .45, 75); }
  }
  for (let i = 0; i < 20; i++) p(250 + i * 25, 0, 0, Math.max(6, 50 - i * 4)); return { route: [{ dep: 'LFBP', arr: 'LFBP', legs: [] }], jauges: null, trace: T };
}
const br = await pw.chromium.launch({ args: [process.platform === 'darwin' ? '--use-angle=metal' : '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'], ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}) });
const ctx = await br.newContext({ serviceWorkers: 'block', locale: 'fr-FR', timezoneId: 'Europe/Paris', viewport: { width: 390, height: 844 }, deviceScaleFactor: SHOT ? 2 : 1, hasTouch: true, isMobile: true, acceptDownloads: true }); ctx.setDefaultTimeout(20000); const dehors = [];
await ctx.route((u) => !u.href.startsWith(`http://localhost:${PORT}/`) && u.protocol !== 'blob:', (r) => { const u = r.request().url(); if (/elevation-tiles-prod/.test(u)) return VRAI ? r.continue() : r.fulfill({ contentType: 'image/png', headers: { 'Access-Control-Allow-Origin': '*' }, body: TUILE }); if (/data\.geopf\.fr\/wmts/.test(u)) return VRAI ? r.continue() : r.fulfill({ contentType: 'image/png', headers: { 'Access-Control-Allow-Origin': '*' }, body: TUILE }); if (r.request().method() !== 'GET') dehors.push(u); return r.abort(); });
await ctx.addInitScript(() => { localStorage.setItem('aww.tourDone', '1'); localStorage.setItem('aww.debut', '"carte"'); localStorage.setItem('aww.newsSeen', '999'); });
const p = await ctx.newPage(), errs = []; p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => { if (m.type() === 'error' && /écran|Assertion|tour de piste|rejeu|atterr/.test(m.text())) errs.push(m.text()); });
const attend = async (f, ms, a) => { for (const t = Date.now(); Date.now() - t < ms;) { if (await p.evaluate(f, a).catch(() => false)) return true; await new Promise((r) => setTimeout(r, 120)); } return false; };
const boite = (s) => p.locator(`.p-cadre:last-of-type ${s}`), texte = () => p.innerText('.p-cadre:last-of-type .p-corps');
if (!VRAI) await ctx.route(/data\.geopf\.fr/, (r) => { const u = r.request().url(), h = { 'Access-Control-Allow-Origin': '*' }; return /wms-r/.test(u) ? r.fulfill({ contentType: 'image/x-bil', headers: h, body: Buffer.from(new Float32Array(255 * 255).fill(187).buffer) }) : /wmts/.test(u) ? r.fulfill({ contentType: 'image/png', headers: h, body: TUILE }) : r.fulfill({ contentType: 'application/json', headers: h, body: '{"features":[]}' }); });
try {
  await p.goto(`http://localhost:${PORT}/map.html`); dit(await attend(() => !!(window.AWW_kit && window.AWW_kit.ouvre && window.AWW.aptByIcao), 20000), 'site non chargé');
  await p.evaluate(() => window.AWW_kit.ouvre('atterr')); dit(await attend(() => /Aucun atterrissage/.test(document.querySelector('.p-cadre:last-of-type').innerText), 15000), 'écran vide non expliqué'); await p.keyboard.press('Escape');
  const V1 = vol(Date.parse('2026-05-10T09:00:00Z'), 2, 1400, .06), V2 = vol(Date.parse('2026-06-20T09:00:00Z'), 3, 1900, .05);
  for (const v of [V1, V2]) { await p.evaluate((x) => window.AWW_kit.ouvre('apres', x), v); await attend(() => !!document.querySelector('[data-i="atterr"]'), 15000); if (v === V1) await p.keyboard.press('Escape'); }
  await boite('[data-i="atterr"]').click(); dit(await attend(() => !!document.querySelector('.at-m'), 12000), `aucune approche trouvée : ${(await texte()).slice(0, 300)}`); let t = await texte();
  const L = await p.evaluate(() => JSON.parse(localStorage.getItem('aww.atterr')).L), d = L[L.length - 1];
  dit(L.length === 5 && L.every((x) => x.ap === 'LFBP' && x.q === '31'), `approches : ${L.map((x) => `${x.ap} ${x.q} ${x.k}`)}`); dit(L.filter((x) => x.k === 'complet').length === 2 && L.filter((x) => x.k === 'touche').length === 3 && L.filter((x) => x.c).length === 3, `genres : ${L.map((x) => `${x.k} ${x.c}`)}`);
  dit(Math.abs(d.m.pente - 5) < .15 && Math.abs(L[0].m.pente - 6) < .15 && d.m.w === 6 && d.cale && d.m.td >= 50 && d.m.td <= 300, `mesures : ${JSON.stringify(d.m)}`); dit(/Atterrissage, piste 31/.test(t) && /5,0 %/.test(t) && /après le seuil, à 200 m près/.test(t) && /ne note pas/.test(t), 'chiffres ou marge absents');
  dit(/Mois après mois/.test(t) && await p.locator('.at-d tbody').last().locator('tr').count() === 2, 'progrès par mois absents'); dit(await p.locator('.at-a').count() === 4, 'autres approches absentes du profil');
  if (SHOT) { await p.screenshot({ path: `${SHOT}-haut.png` }); await p.locator('[data-a="course"]').scrollIntoViewIfNeeded(); await p.screenshot({ path: `${SHOT}-course.png` }); }
  const petits = await p.$$eval('.p-cadre:last-of-type :is(button, select)', (B) => B.filter((b) => b.getClientRects().length && b.getBoundingClientRect().height < 43.5).map((b) => b.innerText || b.dataset.k)); dit(!petits.length, `boutons trop petits : ${petits}`); dit(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'la page déborde');
  // fantôme : le tour du 10 mai est plus serré
  await p.selectOption('[data-k="b"]', L.find((x) => x.c).id); t = await texte(); dit(/plus large de (450|500|550) m/.test(t), `différence des tours : ${t.match(/Ce qui change.*/)}`);
  if (await p.evaluate(() => !document.createElement('canvas').getContext('webgl'))) throw new Error('Chromium sans WebGL');
  await p.click('[data-a="course"]'); dit(await attend(() => !!document.querySelector('.t3[data-traces="2"]'), 30000), `course jamais prête : ${await texte()}`); await p.waitForTimeout(700);
  const noms = () => p.$$eval('.p-cadre:last-of-type .s-noms span', (S) => S.map((s) => s.textContent)), x = async () => +(await p.getAttribute('.t3', 'data-x')); dit((await noms()).includes('Toi'), `étiquettes : ${await noms()}`);
  dit(!await boite('[data-s="panne"]').isVisible() && !await boite('.t3-choix').isVisible(), 'choix du circuit encore affichés'); const a = await x(); await p.click('[data-s="lire"]'); const avance = await attend((v) => +document.querySelector('.t3').dataset.x > v, 15000, a + 50); await p.click('[data-s="lire"]'); dit(avance, `la lecture n'avance pas (${a} → ${await x()})`);   // sans carte graphique (CI), la 3D avance lentement
  await p.$eval('.p-cadre:last-of-type input[type="range"]', (i) => { i.value = 450; i.dispatchEvent(new Event('input', { bubbles: true })); }); await p.waitForTimeout(500); t = await p.innerText('.p-cadre:last-of-type .s-info'); dit(/Vent arrière/.test(t) && /Fantôme à \d/.test(t), `position en course : ${t}`); if (SHOT) { await p.waitForTimeout(VRAI ? 9000 : 500); await p.screenshot({ path: `${SHOT}-3d-course.png` }); await boite('[data-v="suite"]').click(); await p.waitForTimeout(1500); await p.screenshot({ path: `${SHOT}-3d-suivre.png` }); }
  await p.keyboard.press('Escape'); await p.click('[data-a="voir"]'); dit(await attend(() => !!document.querySelector('.p-cadre:last-of-type .t3[data-traces="5"]'), 30000), 'approches superposées absentes'); await p.$eval('.p-cadre:last-of-type input[type="range"]', (i) => { i.value = 600; i.dispatchEvent(new Event('input', { bubbles: true })); }); await p.waitForTimeout(VRAI ? 9000 : 600); t = await p.innerText('.p-cadre:last-of-type .s-info'); dit(/Finale/.test(t) && /NM du seuil/.test(t), `finale : ${t}`); if (SHOT) await p.screenshot({ path: `${SHOT}-3d-finale.png` });
  await p.keyboard.press('Escape'); await p.keyboard.press('Escape'); await boite('[data-a="supprimer"]').click(); await p.getByRole('button', { name: 'OK', exact: true }).click(); await attend(() => /supprimé/.test(document.body.innerText), 5000); dit((await p.evaluate(() => JSON.parse(localStorage.getItem('aww.atterr')).L.length)) === 2, 'atterrissages du vol supprimé encore là');
} catch (e) { problems.push(`interrompu : ${e.message.split('\n').slice(0, 4).join(' ')}`); }
if (errs.length) problems.push(`erreurs JS : ${[...new Set(errs)].join(' | ')}`); await br.close(); server.close();
if (problems.length) { console.log(`${problems.length} problème(s) :\n - ${problems.join('\n - ')}\nÉCHEC.`); process.exit(1); }
console.log('OK : atterrissages retrouvés, superposés, revus en 3D, course contre le fantôme.');
