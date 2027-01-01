// « Prévenir un proche » de bout en bout : lien créé dans « En vol », positions GPS simulées, page du proche ouverte à côté. Le serveur est le vrai connector/suivi.js, avec un stockage simulé.
// Usage : node tests/suivi_test.mjs [dossier du site] [port]. BROWSERS=chromium,webkit ; CHROMIUM_PATH ; SHOT=<préfixe>.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
const { suivi } = await import('../connector/suivi.js');
process.env.TZ = 'UTC';
const ROOT = process.argv[2] || '.', PORT = +(process.argv[3] || 8798), SHOT = process.env.SHOT, S = 'https://aero-meteo-mcp.aero-meteo-ouest.workers.dev';
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png' };
const server = createServer(async (q, r) => { const p = normalize(decodeURIComponent(new URL(q.url, 'http://x').pathname)).replace(/^(\.\.[/\\])+/, '');
  try { const b = await readFile(join(ROOT, p.endsWith('/') ? p + 'index.html' : p)); r.writeHead(200, { 'Content-Type': TYPES[extname(p)] || 'application/octet-stream' }); r.end(b); } catch { r.writeHead(404); r.end(); } }).listen(PORT);
let pw; try { pw = await import('playwright'); } catch { pw = await import('playwright-core'); }
const problems = [], T0 = Date.UTC(2026, 11, 28, 13), A = [43.38, -.4186], B = [43.4684, -1.5232], M = [43.42, -.95];
const leg = (from, to, a, b, tc, dist) => ({ from, to, a, b, tc, tm: tc, dist, gs: 100, alt: 2500, et: 0 }), ROUTE = [{ et: 0, dep: 'LFBP', arr: 'LFBZ', t: T0, ff: 30, bord: 80, montee: 6, res: 15, resMin: 30, deg: 0, degA: '', wx: 0, vari: 0, sol: [], legs: [leg('LFBP', 'PT1', A, M, 276, 23.3), leg('PT1', 'LFBZ', M, B, 277, 25.2)] }];
const attend = async (p, f, ms = 15000, a) => { for (const t = Date.now(); Date.now() - t < ms;) { if (await p.evaluate(f, a).catch(() => false)) return true; await new Promise((r) => setTimeout(r, 120)); } return false; };

async function essai(name, br) {
  const dit = (ok, m) => { if (!ok) problems.push(`[${name}] ${m}`); }, K = new Map(), env = { VEILLE: { get: async (k) => (K.has(k) ? JSON.parse(K.get(k)) : null), put: async (k, v) => { K.set(k, v); }, delete: async (k) => { K.delete(k); } } }; let panne = false, ancien = true, envois = 0; const dehors = new Set();
  const route = (ctx) => ctx.route((u) => !u.href.startsWith(`http://localhost:${PORT}/`), async (r) => { const q = r.request(), u = q.url(); if (!u.startsWith(`${S}/suivi`)) { dehors.add(u); return /open-meteo\.com/.test(u) ? r.fulfill({ status: 429, body: '{}' }) : r.abort(); }
    if (panne) return r.abort(); if (ancien) return r.fulfill({ status: 200, headers: { 'Access-Control-Allow-Origin': '*' }, body: '{"error":{"code":-32601}}' });   // serveur pas encore mis à jour
    if (q.method() === 'POST') envois++; const x = await suivi(new Request(u, q.method() === 'POST' ? { method: 'POST', body: q.postData() } : {}), env, { 'Access-Control-Allow-Origin': '*' }); return r.fulfill({ status: x.status, headers: Object.fromEntries(x.headers), body: await x.text() }); });
  const ouvre = async (o) => { const ctx = await br.newContext({ serviceWorkers: 'block', locale: 'fr-FR', timezoneId: 'UTC', ...o }); ctx.setDefaultTimeout(12000); await route(ctx); await ctx.clock.install({ time: new Date(T0 - 6e5) }); const p = await ctx.newPage(), errs = []; p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => { if (m.type() === 'error' && /écran|Assertion|suivi|Content Security/i.test(m.text())) errs.push(m.text()); }); return { ctx, p, errs }; };
  const a = await ouvre({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, colorScheme: 'light' }), p = a.p;
  await a.ctx.addInitScript((r) => { localStorage.setItem('aww.tourDone', '1'); localStorage.setItem('aww.debut', '"carte"'); localStorage.setItem('aww.newsSeen', '999'); if (!localStorage.getItem('aww.envolRoute')) localStorage.setItem('aww.envolRoute', r);
    navigator.serviceWorker.register = () => new Promise(() => {}); const g = {}; Object.defineProperty(navigator, 'geolocation', { value: { watchPosition: (ok) => { g.ok = ok; return 1; }, clearWatch: () => {}, getCurrentPosition: () => {} } }); Object.defineProperty(navigator, 'share', { value: undefined });
    window.__fix = (la, lo, h, kt, ft) => g.ok({ timestamp: Date.now(), coords: { latitude: la, longitude: lo, heading: h, speed: kt / 1.94384, altitude: ft / 3.28084, accuracy: 8, altitudeAccuracy: 10 } }); }, JSON.stringify(ROUTE));
  await p.goto(`http://localhost:${PORT}/map.html?skin=redesign`); await attend(p, () => !!document.querySelector('#aww-envol-btn') && !!(window.AWW && window.AWW_kit.envol));
  await p.click('#aww-envol-btn'); await attend(p, () => !!document.querySelector('#envol [data-a="proche"]')); await p.click('#envol [data-a="proche"]'); await attend(p, () => !!document.querySelector('.u-form')); if (SHOT) await p.screenshot({ path: `${SHOT}-${name}-suivi-form.png` });
  const T = (q, s) => q.evaluate((x) => { const e = document.querySelector(x); return e && e.getClientRects().length ? e.innerText.replace(/\s+/g, ' ').trim() : ''; }, s);
  await p.click('.u-form button'); dit(/prénom/.test(await T(p, '.u-etat')) && !envois, 'lien créé sans prénom');
  await p.fill('[name="nom"]', 'Zoé <b>'); await p.fill('[name="contact"]', 'le club'); await p.click('.u-form button'); dit(await attend(p, () => /pas encore en ligne/.test(document.querySelector('.u-etat').textContent)) && !await p.$('.u-lien'), 'serveur pas à jour : non dit'); ancien = false;
  await p.click('.u-form button'); if (!await attend(p, () => !!document.querySelector('.u-lien'))) { problems.push(`[${name}] lien non créé : ${await T(p, '.u-etat')}`); return; } if (SHOT) await p.screenshot({ path: `${SHOT}-${name}-suivi-lien.png` });
  const lien = await T(p, '.u-lien'), brut = [...K.values()].join(''); dit(new RegExp(`^http://localhost:${PORT}/suivi\\.html#[\\w-]{22}\\.[\\w-]{43}$`).test(lien), `lien : ${lien}`); dit(!/Zoé|LFBP|43\.3/.test(brut) && !brut.includes(lien.split('.').pop()) && !brut.includes(JSON.parse(await p.evaluate(() => localStorage.getItem('aww.suivi'))).jeton), 'le serveur garde quelque chose de lisible');
  const petits = await p.evaluate(() => [...document.querySelectorAll('.p-cadre button, .p-cadre a')].map((b) => [b.innerText, b.getBoundingClientRect()]).filter(([, r]) => r.height < 43.5 || r.right > innerWidth + 1).map((x) => x[0])); dit(!petits.length, `boutons : ${petits}`);

  // page du proche
  const c = await ouvre({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, colorScheme: 'light' }), v = c.p; await v.goto(lien); const P = () => T(v, 'main'), dedans = async (re, m) => { const ok = await attend(v, (s) => new RegExp(s).test(document.querySelector('main').innerText.replace(/\s+/g, ' ')), 12000, re); dit(ok, `${m} : « ${(await P()).slice(0, 260)} »`); };
  const avance = async (ms) => { await Promise.all([p.clock.runFor(ms), v.clock.runFor(ms)]); };
  await dedans('Zoé <b> n\'est pas encore en vol Départ prévu à 13 h 00 vers Biarritz', 'avant le départ'); dit(!await v.$('main b'), 'texte du pilote lu comme du code'); if (SHOT) await v.screenshot({ path: `${SHOT}-${name}-proche-avant.png` });
  await p.click('.p-cadre .p-fermer'); await p.click('#envol [data-a="route"]'); await attend(p, () => !!document.querySelector('#envol .v-vals')); await p.waitForTimeout(700);
  const fix = (f, kt, ft, d = [0, 0]) => p.evaluate(([x, y, k, h]) => window.__fix(x, y, 276, k, h), [A[0] + (B[0] - A[0]) * f + d[0], A[1] + (B[1] - A[1]) * f + d[1], kt, ft]), n0 = envois;
  await fix(0, 5, 620); await avance(60e3); await dedans('se prépare au départ', 'au sol'); for (let i = 1; i <= 12; i++) { await fix(i / 24, 100, 2500); await avance(30e3); await p.waitForTimeout(40); }
  dit(envois - n0 >= 3 && envois - n0 <= 5, `${envois - n0} envois en 7 min (un toutes les 2 min attendu)`); await avance(60e3); await dedans('Zoé <b> est en vol vers Biarritz.* Arrivée prévue vers 13 h (0|1)\\d .*760 m d\'altitude, 185 km/h', 'en vol');
  dit(await v.evaluate(() => { const W = innerWidth, r = (s) => { const e = document.querySelector(s); return e && e.getBoundingClientRect(); }, i = r('path.ici'), m = r('main'), f = r('path.faite'); return i && f && i.top > 0 && i.left > 0 && i.right < W && i.bottom < m.top && getComputedStyle(document.querySelector('path.ici')).fill === 'rgb(31, 111, 235)'; }), 'position ou trace absente de la carte'); if (SHOT) await v.screenshot({ path: `${SHOT}-${name}-proche-vol.png` });
  // réseau perdu : la page le dit sans affoler, puis prévient quand l'heure est dépassée
  panne = true; for (let i = 0; i < 6; i++) { await fix(.5 + i / 40, 100, 2500); await avance(120e3); } await dedans('il y a 1\\d min.*C\'est normal en vol', 'sans réseau'); await avance(3600e3); await dedans('dépassée de .*À appeler : le club', 'heure dépassée'); if (SHOT) await v.screenshot({ path: `${SHOT}-${name}-proche-retard.png` });
  panne = false; await fix(.95, 90, 1200); await avance(130e3); await fix(1, 60, 260); await avance(5e3); for (let i = 0; i < 5; i++) { await fix(1, 8, 250); await avance(10e3); } await p.waitForTimeout(200); await avance(60e3); await dedans('est au sol à Biarritz', 'posé');
  await p.click('#envol [data-a="quitter"]'); await p.click('#envol [data-a="sortir"]'); await p.waitForTimeout(400); await avance(60e3); await dedans('est au sol à Biarritz', 'après la fin'); dit(await p.evaluate(() => JSON.parse(localStorage.getItem('aww.suivi')) === null), 'suivi gardé après la fin du vol'); if (SHOT) await v.screenshot({ path: `${SHOT}-${name}-proche-fin.png` });
  // lien abîmé, puis effacé
  const w = await c.ctx.newPage(); await w.goto(lien.slice(0, -3) + 'AAA'); dit(await attend(w, () => /Lien abîmé/.test(document.querySelector('#titre').textContent)), 'lien abîmé : non dit'); K.clear(); const x = await c.ctx.newPage(); await x.goto(lien); dit(await attend(x, () => /Plus aucune position/.test(document.querySelector('#titre').textContent) && /ne sait pas si le vol est terminé.*112/.test(document.querySelector('#avis').textContent) && !document.querySelector('#avis').hidden), 'lien effacé : non dit, ou vol dit fini');
  await x.setViewportSize({ width: 1440, height: 900 }); if (SHOT) await x.screenshot({ path: `${SHOT}-${name}-proche-mac.png` });
  // « Arrêter et tout effacer »
  await p.evaluate(() => { document.querySelectorAll('.p-cadre .p-fermer').forEach((b) => b.click()); return window.AWW_kit.ouvre('suivi', []); }); await p.click('.u-form button'); await attend(p, () => !!document.querySelector('.u-lien')); dit(K.size === 1, 'second lien non créé'); await p.click('[data-u="stop"]'); dit(await attend(p, () => /tout est effacé/.test(document.querySelector('.u-etat').textContent)) && K.size === 0, 'effacement');
  for (const e of [...new Set([...a.errs, ...c.errs])]) problems.push(`[${name}] erreur JS : ${e}`); await a.ctx.close(); await c.ctx.close();
}
for (const name of (process.env.BROWSERS || 'chromium').split(',')) { const br = await pw[name].launch(process.env.CHROMIUM_PATH && name === 'chromium' ? { executablePath: process.env.CHROMIUM_PATH } : {}); try { await essai(name, br); } catch (e) { problems.push(`[${name}] interrompu : ${e.message.split('\n').slice(0, 3).join(' ')}`); } await br.close(); }
server.close();
if (problems.length) { console.log(`${problems.length} problème(s) :\n - ${problems.join('\n - ')}\nÉCHEC.`); process.exit(1); }
console.log('OK : lien chiffré, positions, trous de réseau, retard, arrivée, arrêt et effacement vérifiés.');
