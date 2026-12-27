// Vol simulé du mode en vol (redesign/envol.js) : position GPS fabriquée, horloge avancée à la main, aucune requête extérieure (Open-Meteo répond 429).
// Prouve : alerte d'espace (une sonnerie), perte puis retour du GPS, carburant lu aux jauges, reprise après rechargement, sortie protégée, bouton du résultat d'une vraie préparation.
// Usage : node tests/envol_test.mjs [dossier du site] [port]. BROWSERS=chromium,webkit ; CHROMIUM_PATH ; SEUL=vol,retour,libre,resultat,horsLigne ; SHOT=<préfixe> pour garder des captures.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
const ROOT = process.argv[2] || '.', PORT = +(process.argv[3] || 8794), SHOT = process.env.SHOT;
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png' };
const server = createServer(async (q, r) => { const p = normalize(decodeURIComponent(new URL(q.url, 'http://x').pathname)).replace(/^(\.\.[/\\])+/, '');
  try { const b = await readFile(join(ROOT, p.endsWith('/') ? p + 'index.html' : p)); r.writeHead(200, { 'Content-Type': TYPES[extname(p)] || 'application/octet-stream' }); r.end(b); } catch { r.writeHead(404); r.end(); } }).listen(PORT);
let pw; try { pw = await import('playwright'); } catch { pw = await import('playwright-core'); }

const rad = Math.PI / 180, NM = 60, zones = JSON.parse(await readFile(join(ROOT, 'data/live/zones.json'), 'utf8')).data;
const Z = zones.find((z) => z.id === 'R 31 A1'), bord = Math.min(...Z.poly.map((p) => p[1])), la = Z.poly.reduce((s, p) => s + p[0], 0) / Z.poly.length, nmLon = NM * Math.cos(la * rad);
// deux branches vers l'est à travers la R 31 A1, 100 kt prévus ; 15 L/h, réserve 8 L (30 min)
const P = (nm) => [la, bord + nm / nmLon], leg = (from, to, a, b) => ({ et: 0, from, to, a: P(a), b: P(b), dist: b - a, tc: 90, gs: 100 });
const ROUTE = [{ et: 0, dep: 'LFAA', arr: 'LFBB', t: Date.parse('2026-06-20T09:00:00Z'), ff: 15, bord: 60, montee: 6, res: 8, resMin: 30, deg: 5, degA: 'LFCC', wx: 0, vari: 1, sol: [[0, 100], [60, 100]], legs: [leg('LFAA', 'PT1', -12, 15), leg('PT1', 'LFBB', 15, 55)] }];
const problems = [], b64 = (s) => Buffer.from(s).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

async function page0(br, o, clock) {
  const ctx = await br.newContext({ serviceWorkers: 'block', locale: 'fr-FR', ...o }); ctx.setDefaultTimeout(20000);
  await ctx.route((u) => !u.href.startsWith(`http://localhost:${PORT}/`), (r) => (/open-meteo\.com/.test(r.request().url()) ? r.fulfill({ status: 429, contentType: 'application/json', body: '{"error":true}' }) : r.abort()));
  await ctx.addInitScript(() => {
    localStorage.setItem('aww.tourDone', '1'); localStorage.setItem('aww.newsSeen', '999');
    const g = window.__geo = { n: 0 };
    Object.defineProperty(navigator, 'geolocation', { value: { watchPosition: (ok, ko) => { g.ok = ok; g.ko = ko; return ++g.n; }, clearWatch: () => {}, getCurrentPosition: () => {} } });
    window.__fix = (latitude, longitude, heading, kt, ft, accuracy = 8) => g.ok({ timestamp: Date.now(), coords: { latitude, longitude, heading, speed: kt == null ? null : kt / 1.94384, altitude: ft == null ? null : ft / 3.28084, accuracy, altitudeAccuracy: 10 } });
  });
  if (clock) await ctx.clock.install({ time: clock });
  const p = await ctx.newPage(), errs = []; p.on('pageerror', (e) => { if (!/^ResizeObserver loop/.test(e.message)) errs.push(e.message); });   // avis de Safari sans effet, ignoré aussi par log.js
  p.on('console', (m) => { if (m.type() === 'error' && /écran|mode en vol|Assertion/.test(m.text())) errs.push(m.text()); });
  return { ctx, p, errs };
}
const attend = async (p, f, ms = 15000, a) => { for (const t = Date.now(); Date.now() - t < ms;) { if (await p.evaluate(f, a).catch(() => false)) return true; await new Promise((r) => setTimeout(r, 150)); } return false; };
const lit = (p) => p.evaluate(() => { const t = (s) => { const e = document.querySelector(`#envol ${s}`); return e && !e.hidden ? e.innerText.replace(/\s+/g, ' ') : ''; }; return { al: t('.v-alerte'), gps: t('.v-gps'), vals: t('.v-vals'), esp: t('.v-esp'), titre: t('.v-titre'), sons: +(document.querySelector('#envol').dataset.sons || 0) }; });

async function vol(name, br) {   // vol complet, iPhone
  const dit = (ok, m) => { if (!ok) problems.push(`[${name}] ${m}`); }, { ctx, p, errs } = await page0(br, { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, colorScheme: 'light' }, new Date(ROUTE[0].t));
  await p.addInitScript((r) => { if (!localStorage.getItem('aww.envolRoute')) localStorage.setItem('aww.envolRoute', r); }, JSON.stringify(ROUTE));
  await p.goto(`http://localhost:${PORT}/map.html?skin=redesign`);
  if (!await attend(p, () => !!document.querySelector('#aww-envol-btn') && !!(window.AWW && window.AWW_kit.envol))) { problems.push(`[${name}] bouton « En vol » absent de la carte`); return; }
  dit(await p.evaluate(() => { const b = document.querySelector('#aww-envol-btn'), r = b.getBoundingClientRect(); return b.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)) && r.left >= 0; }), 'bouton « En vol » recouvert sur la carte');
  if (SHOT) await p.screenshot({ path: `${SHOT}-${name}-carte.png` });
  await p.click('#aww-envol-btn'); await attend(p, () => !!document.querySelector('#envol [data-a="route"]'));
  if (SHOT) await p.screenshot({ path: `${SHOT}-${name}-accueil.png` });
  await p.click('#envol [data-a="route"]'); await attend(p, () => /kt/.test(document.querySelector('.v-esp').textContent) || !!window.AWW.AIR);
  let nm = -11.5; const F = (o = {}) => p.evaluate(([x, y, h, k, a]) => window.__fix(x, y, h, k, a), [...P(nm), 90, o.kt ?? 120, o.ft === undefined ? 2500 : o.ft]);
  const avance = async (s, o) => { for (let i = 0; i < s; i += 5) { await p.clock.runFor(5000); nm += (o && o.kt || 120) / 720; await F(o); } };   // toutes les 5 s : à 10 s, un navigateur lent passe le seuil « GPS perdu » et le bip de perte s'ajoute
  await F({ kt: 0 }); await p.waitForTimeout(600); await F(); await attend(p, () => /Devant/.test(document.querySelector('.v-esp').textContent));
  let v = await lit(p); const s0 = v.sons;
  dit(/LFAA → PT1/.test(v.titre) && /120 ?kt/.test(v.vals) && /CTR CAZAUX/.test(v.esp) && /089°/.test(v.vals), `avant l'espace : ${JSON.stringify(v)}`); dit(!v.al, `alerte trop tôt : ${v.al}`); dit(s0 >= 1, 'pas de bip au départ');
  if (SHOT) await p.screenshot({ path: `${SHOT}-${name}-route.png` });
  // premier espace sur la trajectoire : la CTR de Cazaux (fréquence connue), puis les R 31 (sans fréquence dans les données)
  const jusqua = async () => { for (let i = 0; i < 40 && !(v = await lit(p)).al; i++) await avance(10); };
  await jusqua(); dit(/^CTR CAZAUX dans 3 min .*1[1-3]\d\.\d/.test(v.al), `alerte à 3 minutes : « ${v.al} » à ${nm.toFixed(1)} NM`); dit(v.sons === s0 + 1, `une seule sonnerie attendue, ${v.sons - s0}`);
  if (SHOT) await p.screenshot({ path: `${SHOT}-${name}-alerte.png` });
  await avance(30); v = await lit(p); dit(/CTR CAZAUX dans 2 min/.test(v.al) && await p.evaluate(() => JSON.parse(localStorage.getItem('aww.envol')).vu['CTR CAZAUX'].t > 0), `alerte perdue : ${v.al}`);
  const lus = [], vu = async () => { for (let i = 0; i < 9 && (v = await lit(p)).al; i++) { lus.push(v.al); await p.click('#envol .v-alerte'); } v = await lit(p); }; await vu(); dit(!v.al, `alerte non effacée : ${v.al}`);
  for (let i = 0; i < 30 && !lus.some((x) => /^R 31/.test(x)); i++) { await avance(10); await vu(); }
  dit(lus.some((x) => /^R 31 A\d dans (\d min|moins d'une minute) fréquence à vérifier activité à vérifier/.test(x)) && !lus.some((x) => /inactive/.test(x)) && new Set(lus.map((x) => x.split(' dans ')[0])).size === lus.length, `alertes lues : ${lus.join(' | ')}`); dit(v.sons - s0 <= lus.length, `${v.sons - s0} sonneries pour ${lus.length} espaces`);

  // jauges : 40 L lus puis trajet restant à 120 kt puis 100 kt prévus
  await p.click('#envol [data-a="essence"]'); const lu = async (L) => { for (let i = 0; i < 90; i++) { const n = parseInt(await p.textContent('#envol .v-litres'), 10); if (n === L) return; await p.click(`#envol [data-pas="${L - n >= 10 ? 10 : L > n ? 1 : n - L >= 10 ? -10 : -1}"]`); } };
  await lu(40); const bil = (await p.innerText('#envol .v-bilan')).replace(/\s+/g, ' '), att = 40 - 15 * ((15 - nm) / 120 + .4);
  dit(/Autonomie 2h40/.test(bil) && bil.includes(`${Math.floor(att)} L, réserve 8 L (30 min) couverte`), `bilan 40 L : ${bil}, attendu ${att.toFixed(1)} L à l'arrivée`);
  if (SHOT) await p.screenshot({ path: `${SHOT}-${name}-jauges.png` });
  await p.click('#envol [data-a="lu"]'); v = await lit(p); dit(v.vals.includes(` ${Math.floor(att)}L `) && /jauges il y a 0 min/.test(v.vals), `tuile carburant : ${v.vals}`);

  // rechargement en vol : route, jauges et espaces déjà vus gardés
  await p.reload(); await attend(p, () => !!document.querySelector('#envol .v-vals')); dit(await attend(p, () => /LFAA → PT1/.test(document.querySelector('.v-titre').textContent) && /jauges il y a/.test(document.querySelector('.v-vals').textContent)), 'mode en vol non repris après un rechargement');
  await attend(p, () => window.AWW.AIR); await avance(20); v = await lit(p); dit(!/R 31 A1\b/.test(v.al), `espace déjà vu annoncé de nouveau après le rechargement : ${v.al}`);

  // perte du GPS : 2 min 10 sans position, passage estimé du point, puis retour
  while (nm < 12.5) await avance(10); await p.evaluate(() => { const b = document.querySelector('.v-alerte'); if (!b.hidden) b.click(); }); const perte = nm;
  await p.clock.runFor(130000); v = await lit(p); const est = perte + 130 / 30;
  dit(/Sans GPS depuis 02:(09|1\d)/.test(v.gps) && /estimée/.test(v.gps) && /120 kt/.test(v.gps), `perte du GPS : ${v.gps}`); dit(/PT1 → LFBB/.test(v.titre) && v.vals.includes(` ${(55 - est).toFixed(0)}NM `) && /estimée/.test(v.vals), `position estimée (${(55 - est).toFixed(1)} NM attendus) : ${v.titre} ${v.vals}`);
  dit(await p.evaluate(() => !!document.querySelector('.v-avion .v-fant') && window.__geo.n > 2), 'avion estimé non distingué, ou position jamais redemandée');
  if (SHOT) await p.screenshot({ path: `${SHOT}-${name}-sansgps.png` });
  nm = est; await F(); v = await lit(p); dit(!v.gps && !/estimée/.test(v.vals), `retour du GPS : ${v.gps} ${v.vals}`);
  await p.evaluate(([a, b]) => window.__fix(a, b, 90, 120, 2500, 5000), P(0)); await p.clock.runFor(1000); v = await lit(p); dit(/PT1 → LFBB/.test(v.titre), 'position à ± 5 km prise pour l\'avion');

  // réserve non couverte : alerte avec les chiffres de la préparation, une sonnerie
  await p.click('#envol [data-a="essence"]'); await lu(9); const s1 = (await lit(p)).sons; await p.click('#envol [data-a="lu"]'); await F(); await p.clock.runFor(2000); await F(); v = await lit(p);
  dit(await p.evaluate(() => /Réserve non couverte.*réserve 8 L/.test(document.querySelector('.v-alerte').textContent) && !!document.querySelector('.v-val.v-stop')), `réserve non couverte non dite : ${v.al}`); dit(v.sons === s1 + 1, `alerte carburant : ${v.sons - s1} sonnerie(s)`);
  if (SHOT) await p.screenshot({ path: `${SHOT}-${name}-reserve.png` });
  // son coupé d'un geste, terrains proches, sortie en deux touchers à des endroits différents
  await p.click('#envol [data-a="son"]'); dit(/Son coupé/.test(await p.innerText('#envol [data-a="son"]')), 'son non coupé');
  await p.click('#envol [data-a="terrains"]'); dit(await p.locator('#envol .v-liste li').count() === 4, 'terrains proches'); if (SHOT) { await p.screenshot({ path: `${SHOT}-${name}-terrains.png` }); await p.evaluate(() => window.AWW_theme.set('dark')); await p.click('#envol [data-a="fermer"]'); await p.screenshot({ path: `${SHOT}-${name}-nuit.png` }); await p.click('#envol [data-a="terrains"]'); }
  await p.click('#envol [data-a="quitter"]'); const q = await p.locator('#envol .v-barre [data-a="quitter"]').boundingBox(), s = await p.locator('#envol [data-a="sortir"]').boundingBox(); dit(s.y + s.height <= q.y, 'le bouton de confirmation est sous le même doigt que Quitter');
  dit(await p.evaluate(() => [...document.querySelectorAll('#envol button')].filter((b) => b.offsetHeight).every((b) => b.offsetHeight >= 56) && document.documentElement.scrollWidth <= innerWidth), 'bouton de moins de 56 px, ou écran qui déborde');
  await p.click('#envol [data-a="sortir"]'); dit(await p.evaluate(() => !document.querySelector('#envol') && !document.body.classList.contains('aww-envol') && !JSON.parse(localStorage.getItem('aww.envol')).on), 'mode non quitté');
  errs.forEach((e) => problems.push(`[${name}] ${e}`)); await ctx.close();
}

async function retour(name, br) {   // aller-retour : décollage à l'opposé de la route avec des jauges lues 25 min plus tôt, puis vrai demi-tour à l'arrivée
  const dit = (ok, m) => { if (!ok) problems.push(`[${name}] aller-retour : ${m}`); }, { ctx, p, errs } = await page0(br, { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }, new Date(ROUTE[0].t));
  const AR = [{ ...ROUTE[0], bord: 100, legs: [leg('LFAA', 'LFBB', -12, 18)] }, { ...ROUTE[0], et: 1, dep: 'LFBB', arr: 'LFAA', bord: 100, legs: [{ et: 1, from: 'LFBB', to: 'LFAA', a: P(18), b: P(-12), dist: 30, tc: 270, gs: 100 }] }];
  await p.addInitScript((r) => { localStorage.setItem('aww.envolRoute', r); if (navigator.serviceWorker) navigator.serviceWorker.register = () => new Promise(() => {}); }, JSON.stringify(AR));
  await p.goto(`http://localhost:${PORT}/map.html?skin=redesign`); await attend(p, () => !!document.querySelector('#aww-envol-btn')); await p.click('#aww-envol-btn'); await attend(p, () => !!document.querySelector('#envol [data-a="route"]')); await p.click('#envol [data-a="route"]'); await attend(p, () => !!window.AWW.AIR);
  const F = async (nm, cap, kt, s = 5) => { await p.evaluate(([x, y, h, k]) => window.__fix(x, y, h, k, 1500), [...P(nm), cap, kt]); await p.clock.runFor(s * 1000); }, et = () => p.evaluate(() => { const S = JSON.parse(localStorage.getItem('aww.envol')); return { L: S.jauge && S.jauge.L, t0: Object.keys(S.t0).join() }; });
  const lis = async (L) => { await p.click('#envol [data-a="essence"]'); for (let i = 0; i < 60; i++) { const n = parseInt(await p.textContent('#envol .v-litres'), 10); if (n === L) break; await p.click(`#envol [data-pas="${L - n >= 10 ? 10 : L > n ? 1 : n - L >= 10 ? -10 : -1}"]`); } await p.click('#envol [data-a="lu"]'); };
  await F(-12, 270, 0); await lis(60); await p.clock.runFor(25 * 6e4); for (let i = 0; i < 6; i++) await F(-12 - i / 6, 270, 70, 6);
  let v = await lit(p), s = await et(); dit(/LFAA → LFBB/.test(v.titre) && s.L === 60 && s.t0 === '0' && /jauges il y a/.test(v.vals), `décollage à l'opposé : ${v.titre} ${JSON.stringify(s)} ${v.vals}`);
  for (let nm = -12; nm < 17.5; nm += 1.5) await F(nm, 90, 100, 54); await F(18, 90, 50); await F(18, 90, 0); for (let i = 0; i < 5; i++) await F(18, 90, 0, 60); s = await et(); dit(s.L === 60 && s.t0 === '0', `à l'arrêt à l'arrivée : ${JSON.stringify(s)}`);
  for (let i = 0; i < 6; i++) await F(17.5 - i / 4, 270, 90, 6); v = await lit(p); s = await et(); dit(/LFBB → LFAA/.test(v.titre) && s.L == null && s.t0 === '0,1' && /jauges à lire/.test(v.vals), `retour : ${v.titre} ${JSON.stringify(s)} ${v.vals}`);
  errs.forEach((e) => problems.push(`[${name}] aller-retour : ${e}`)); await ctx.close();
}

async function libre(name, br) {   // sans route, iPad en sombre ; vitesse et cap calculés entre deux positions
  const dit = (ok, m) => { if (!ok) problems.push(`[${name}] sans route : ${m}`); }, { ctx, p, errs } = await page0(br, { viewport: { width: 1180, height: 820 }, colorScheme: 'dark' }, new Date(ROUTE[0].t));
  await p.goto(`http://localhost:${PORT}/map.html?skin=redesign`); await attend(p, () => !!document.querySelector('#aww-envol-btn')); await p.click('#aww-envol-btn'); await attend(p, () => !!document.querySelector('#envol [data-a="libre"]'));
  dit(!await p.locator('#envol [data-a="route"]').count(), 'route proposée sans préparation'); await p.click('#envol [data-a="libre"]'); await attend(p, () => window.AWW.AIR);
  for (let i = 0; i < 12; i++) { await p.evaluate(([x, y]) => window.__fix(x, y, null, null, 2500), P(-10 + i / 3)); await p.clock.runFor(10000); }
  const v = await lit(p); dit(/Sans route/.test(v.titre) && /N ·/.test(v.titre) && /1(19|20|21) ?kt/.test(v.vals) && /Terrain proche LF/.test(v.vals) && /CTR CAZAUX/.test(v.esp), JSON.stringify(v)); dit(!await p.locator('#envol [data-a="essence"]').count(), 'jauges sans consommation connue');
  if (SHOT) await p.screenshot({ path: `${SHOT}-${name}-ipad-libre-nuit.png` });
  await p.evaluate(() => window.__geo.ko({ code: 1, message: 'refus' })); dit(/Position refusée/.test((await lit(p)).gps) && /NM/.test((await lit(p)).vals), 'refus de position : dernière position effacée');
  errs.forEach((e) => problems.push(`[${name}] ${e}`)); await ctx.close();
}

async function resultat(name, br) {   // vraie préparation Pau → Biarritz (météo coupée) : bouton du résultat, route gardée, iPad en clair
  const dit = (ok, m) => { if (!ok) problems.push(`[${name}] résultat : ${m}`); }, { ctx, p, errs } = await page0(br, { viewport: { width: 1180, height: 820 }, colorScheme: 'light' }, new Date());
  await p.goto(`http://localhost:${PORT}/map.html?skin=redesign&p=1#vol=${b64(JSON.stringify({ dep: 'LFBP', arr: 'LFBZ', ft: 2500, m1: 75, m2: 70, m3: 0, fuel: 80, time: new Date(Date.now() + 36e5).toISOString() }))}`);
  const pret = () => p.evaluate(() => !!document.querySelector('.r-haut [data-a="vol"]')).catch(() => false);
  for (let i = 0; i < 120 && !await pret(); i++) { await p.clock.runFor(20000).catch(() => {}); await new Promise((r) => setTimeout(r, 250)); }   // attentes entre deux essais météo (429) sautées
  if (!await pret()) { dit(false, 'pas de résultat'); await ctx.close(); return; }
  if (SHOT) await p.screenshot({ path: `${SHOT}-${name}-resultat.png` });
  await p.setViewportSize({ width: 390, height: 844 }); await p.waitForTimeout(400); dit(await p.evaluate(() => { const b = document.querySelector('.r-haut [data-a="vol"]'), r = b.getBoundingClientRect(); return b.scrollWidth <= b.clientWidth + 1 && r.right <= innerWidth && r.height >= 44; }), 'bouton « En vol » trop large sur iPhone'); if (SHOT) await p.screenshot({ path: `${SHOT}-${name}-resultat-390.png` }); await p.setViewportSize({ width: 1180, height: 820 });
  const T = await p.evaluate(() => { const b = window.AWW_LASTTRIP[0], r = JSON.parse(localStorage.getItem('aww.envolRoute'))[0]; return { ok: r.res === b.resFuel && r.ff === b.f.ff && r.bord === b.loaded && r.legs.length === b.legs.length, a: r.legs[0].a, tc: r.legs[0].tc, ko: JSON.stringify(r).length }; });
  dit(T.ok && T.ko < 60000, `route gardée différente de la préparation : ${JSON.stringify(T)}`);
  await p.click('.r-haut [data-a="vol"]'); await attend(p, () => !!document.querySelector('#envol [data-a="route"]')); await p.click('#envol [data-a="route"]'); await attend(p, () => window.AWW.AIR);
  for (let i = 0; i < 3; i++) { await p.evaluate(([a, h, i]) => window.__fix(a[0] + .002 * i, a[1] - .12 - .003 * i, h, 104, 2500), [T.a, T.tc, i]); await p.waitForTimeout(300); }
  const v = await lit(p); dit(/LFBZ/.test(v.titre) && /104 ?kt/.test(v.vals) && /\d ?L/.test(v.vals), JSON.stringify(v)); if (SHOT) await p.screenshot({ path: `${SHOT}-${name}-ipad-route.png` });
  await p.click('#envol [data-a="quitter"]'); await p.click('#envol [data-a="sortir"]'); dit(await p.evaluate(() => !!document.querySelector('.r-actions').offsetWidth), 'résultat perdu en quittant');
  errs.forEach((e) => problems.push(`[${name}] ${e}`)); await ctx.close();
}

async function horsLigne(name, br0) {   // sans réseau : service worker installé, puis réseau coupé et page rouverte. Chromium seulement ; tout site extérieur est introuvable pour ce navigateur
  if (name !== 'chromium') return;
  const dit = (ok, m) => { if (!ok) problems.push(`[${name}] hors ligne : ${m}`); }, br = await pw.chromium.launch({ ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}), args: ['--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE localhost'] });
  try {
    const { ctx, p } = await page0(br, { viewport: { width: 390, height: 844 }, serviceWorkers: 'allow' }); await p.addInitScript((r) => localStorage.setItem('aww.envolRoute', r), JSON.stringify(ROUTE));
    const url = `http://localhost:${PORT}/map.html?skin=redesign`; await p.goto(url);
    dit(await attend(p, async () => !!navigator.serviceWorker.controller && !!await caches.match('redesign/envol.js'), 40000), 'mode en vol absent de la copie hors ligne');
    await p.goto(url); await attend(p, () => !!(window.AWW && window.AWW.AIR), 6000); await p.evaluate(() => window.AWW.loadAirLayers().catch(() => {})); await p.waitForTimeout(500);
    await ctx.setOffline(true); await p.goto(url); await attend(p, () => !!document.querySelector('#aww-envol-btn')); await p.click('#aww-envol-btn');
    dit(await attend(p, () => !!document.querySelector('#envol [data-a="route"]')), 'écran « En vol » non ouvert'); await p.click('#envol [data-a="route"]'); await attend(p, () => !!(window.AWW.AIR && window.AWW.AIR.zones.length));
    await p.evaluate(([x, y]) => window.__fix(x, y, 90, 120, 2500), P(-8)); await p.waitForTimeout(300); const v = await lit(p); dit(/LFAA → PT1/.test(v.titre) && /CTR CAZAUX/.test(v.esp + v.al), JSON.stringify(v));
  } finally { await br.close(); }
}

for (const name of (process.env.BROWSERS || 'chromium').split(',')) {
  const br = await pw[name].launch(process.env.CHROMIUM_PATH && name === 'chromium' ? { executablePath: process.env.CHROMIUM_PATH } : {});
  await Promise.all([vol, retour, libre, resultat, horsLigne].filter((f) => !process.env.SEUL || process.env.SEUL.split(",").includes(f.name)).map((f) => f(name, br).catch((e) => problems.push(`[${name}] ${f.name} : ${e.message.split('\n')[0]} ${[...new Set(e.message.split('\n').filter((l) => /intercepts|not (visible|stable|enabled)|waiting for/.test(l)).map((l) => l.trim().slice(0, 200)))].slice(-3).join(' ')} ${(e.stack.match(/envol_test.mjs:\d+/) || [''])[0]}`))));
  await br.close();
}
server.close();
if (problems.length) { console.log(`${problems.length} problème(s) :\n - ${problems.join('\n - ')}\nÉCHEC.`); process.exit(1); }
console.log('OK : alerte d\'espace, perte et retour du GPS, jauges, reprise, sortie et résultat vérifiés (position simulée).');
