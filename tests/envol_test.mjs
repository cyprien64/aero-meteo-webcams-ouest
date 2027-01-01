// Vol simulé du mode en vol (redesign/envol.js) : position GPS fabriquée, horloge avancée à la main, aucune requête extérieure (Open-Meteo répond 429).
// Prouve : alerte d'espace (une sonnerie), perte puis retour du GPS, carburant lu aux jauges, reprise après rechargement, sortie protégée, bouton du résultat d'une vraie préparation, affichage de nuit rouge (aucun pixel clair ou d'une autre couleur, contrastes), avions du groupe (boîte simulée : rien ne part sans accord ni en vol à blanc), alertes parlées (synthèse simulée), batterie, terrains à portée de plané, mode urgence.
// Usage : node tests/envol_test.mjs [dossier du site] [port]. BROWSERS=chromium,webkit ; CHROMIUM_PATH ; SEUL=vol,retour,libre,nuit,groupe,trafic,voix,batterie,plane,montagne,urgence,resultat,horsLigne ; SHOT=<préfixe> pour garder des captures.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { extname, join, normalize } from 'node:path';
const ROOT = process.argv[2] || '.', PORT = +(process.argv[3] || 8794), SHOT = process.env.SHOT;
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png' };
const server = createServer(async (q, r) => { const p = normalize(decodeURIComponent(new URL(q.url, 'http://x').pathname)).replace(/^(\.\.[/\\])+/, '');
  try { const b = await readFile(join(ROOT, p.endsWith('/') ? p + 'index.html' : p)); r.writeHead(200, { 'Content-Type': TYPES[extname(p)] || 'application/octet-stream' }); r.end(b); } catch { r.writeHead(404); r.end(); } }).listen(PORT);
let pw; try { pw = await import('playwright'); } catch { pw = await import('playwright-core'); }

const rad = Math.PI / 180, NM = 60, zones = JSON.parse(await readFile(join(ROOT, 'data/live/zones.json'), 'utf8')).data;
const Z = zones.find((z) => z.id === 'R 31 A1'), bord = Math.min(...Z.poly.map((p) => p[1])), la = Z.poly.reduce((s, p) => s + p[0], 0) / Z.poly.length, nmLon = NM * Math.cos(la * rad);
// deux branches vers l'est à travers la R 31 A1, 100 kt prévus ; 15 L/h, réserve 8 L (30 min)
const P = (nm) => [la, bord + nm / nmLon], leg = (from, to, a, b) => ({ et: 0, from, to, a: P(a), b: P(b), dist: b - a, tc: 90, gs: 100, vent: { dir: 270, spd: 10 }, mx: 250 });
const ROUTE = [{ et: 0, dep: 'LFAA', arr: 'LFBB', t: Date.parse('2026-06-20T09:00:00Z'), ff: 15, bord: 60, montee: 6, res: 8, resMin: 30, reg: 'F-TEST', pob: 2, pobSur: true, fin: 9.3, vf: 86, deg: 5, degA: 'LFCC', wx: 0, vari: 1, sol: [[0, 100], [60, 100]], legs: [leg('LFAA', 'PT1', -12, 15), leg('PT1', 'LFBB', 15, 55)] }];
const problems = [], b64 = (s) => Buffer.from(s).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

async function page0(br, o, clock) {
  const ctx = await br.newContext({ serviceWorkers: 'block', locale: 'fr-FR', ...o }); ctx.setDefaultTimeout(20000);
  await ctx.route((u) => !u.href.startsWith(`http://localhost:${PORT}/`), (r) => (/open-meteo\.com/.test(r.request().url()) ? r.fulfill({ status: 429, contentType: 'application/json', body: '{"error":true}' }) : r.abort()));
  await ctx.addInitScript(() => {
    localStorage.setItem('aww.tourDone', '1'); localStorage.setItem('aww.debut', '"carte"'); localStorage.setItem('aww.newsSeen', '999');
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
  // « En vol » est dans la barre : à toutes les tailles, sur la carte et pendant « Préparer », rien n'est coupé et rien ne le recouvre
  const taille = p.viewportSize(), barre = async (quand) => { for (const w of [320, 375, 430, 701, 768, 834, 861, 1024, 1180, 1341, 1440, 1920]) { await p.setViewportSize({ width: w, height: 800 }); await p.waitForTimeout(120);
    const m = await p.evaluate(() => { const N = document.querySelector('#aww-nav'), n = N.getBoundingClientRect(), b = document.querySelector('#aww-envol-btn'), r = b.getBoundingClientRect(), R = [...N.querySelectorAll('button')].filter((x) => x.getClientRects().length).map((x) => [x, x.getBoundingClientRect()]), C = [...document.querySelectorAll('.aww-ctl > .aww-rond')].filter((x) => x.getClientRects().length).map((x) => x.getBoundingClientRect()); return { dessus: b.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)), coupe: R.filter(([x, q]) => x.scrollWidth > x.clientWidth + 1 || q.left < n.left - 1 || q.right > n.right + 1 || q.right > innerWidth).map(([x]) => x.textContent.trim()), choc: C.some((q) => q.left < n.right && q.right > n.left && q.top < n.bottom && q.bottom > n.top), bas: r.height }; });
    dit(m.dessus && !m.coupe.length && !m.choc && m.bas >= 40, `barre à ${w} px, ${quand} : ${JSON.stringify(m)}`); } await p.setViewportSize(taille); };
  await barre('carte'); await p.click('#aww-nav [data-rub="preparer"]'); await attend(p, () => document.body.classList.contains('aww-preparer')); await barre('Préparer'); await p.click('#aww-nav [data-rub="carte"]');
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
  const v = await lit(p); dit(/Sans route/.test(v.titre) && /N ·/.test(v.titre) && /1(1[6-9]|2[0-4]) ?kt/.test(v.vals) && /Terrain proche LF/.test(v.vals) && /CTR CAZAUX/.test(v.esp), JSON.stringify(v)); dit(!await p.locator('#envol [data-a="essence"]').count(), 'jauges sans consommation connue');
  if (SHOT) await p.screenshot({ path: `${SHOT}-${name}-ipad-libre-nuit.png` });
  await p.evaluate(() => window.__geo.ko({ code: 1, message: 'refus' })); dit(/Position refusée/.test((await lit(p)).gps) && /NM/.test((await lit(p)).vals), 'refus de position : dernière position effacée');
  errs.forEach((e) => problems.push(`[${name}] ${e}`)); await ctx.close();
}

// pixels de la capture : la plus forte valeur de vert ou de bleu, et la luminance la plus haute et moyenne (0 à 1), le pixel le plus clair et la teinte qui éclaire le plus ; mesure faite dans une page à part, non filtrée
async function pixels(p, m) { const b = (await p.screenshot()).toString('base64');
  return m.evaluate(async (b) => { const i = new Image(); i.src = `data:image/png;base64,${b}`; await i.decode(); const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; const x = c.getContext('2d'); x.drawImage(i, 0, 0); const d = x.getImageData(0, 0, c.width, c.height).data, l = (v) => ((v /= 255) <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4);
    let vb = 0, lum = 0, moy = 0, n = 0, ici = 0; const T = new Map(); for (let k = 0; k < d.length; k += 4) { const L = .2126 * l(d[k]) + .7152 * l(d[k + 1]) + .0722 * l(d[k + 2]); vb = Math.max(vb, d[k + 1], d[k + 2]); if (L > lum) { lum = L; ici = k; } moy += L; n++; const q = d[k] >> 4, t = T.get(q) || { s: 0, k }; t.s += L; T.set(q, t); }
    const gros = [...T.values()].sort((a, b) => b.s - a.s)[0].k, pt = (k) => ({ x: (k / 4) % c.width, y: Math.floor(k / 4 / c.width), c: [...d.slice(k, k + 3)].join(',') }); return { vb, lum: +lum.toFixed(3), moy: +(moy / n).toFixed(4), clair: pt(ici), gros: pt(gros) }; }, b); }
// élément sous un pixel, pour savoir quoi corriger sans revoir la capture (WebKit ne tourne qu'en CI)
const sous = (p, a) => p.evaluate(({ x, y, c }) => `${document.elementsFromPoint(x, y).slice(0, 3).map((e) => `${e.tagName.toLowerCase()}${e.id ? `#${e.id}` : ''}.${String(e.className.baseVal ?? e.className).trim().replace(/\s+/g, '.')}`).join(' < ')} (${c} en ${x},${y})`, a);
// textes visibles de l'écran « En vol » et des fenêtres : contraste avec le premier fond opaque derrière eux
const contraste = (p) => p.evaluate(() => { const rgb = (c) => (c.match(/[\d.]+/g) || [0, 0, 0, 0]).map(Number), l = (v) => ((v /= 255) <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4), L = (c) => .2126 * l(c[0]) + .7152 * l(c[1]) + .0722 * l(c[2]); let min = 99, ou = '';
  document.querySelectorAll('#envol *, .p-cadre *').forEach((e) => { if (!e.getClientRects().length || !([...e.childNodes].some((n) => n.nodeType === 3 && n.data.trim()) || /^(INPUT|TEXTAREA|SELECT)$/.test(e.tagName))) return; let f = e; while (f && (rgb(getComputedStyle(f).backgroundColor)[3] ?? 1) < 1) f = f.parentElement;
    const a = L(rgb(getComputedStyle(e).color)), b = f ? L(rgb(getComputedStyle(f).backgroundColor)) : 0, c = (Math.max(a, b) + .05) / (Math.min(a, b) + .05); if (c < min) { min = c; ou = `${e.tagName}.${e.className} « ${(e.textContent || '').trim().slice(0, 30)} »`; } }); return { min: +min.toFixed(2), ou }; });

async function nuit(name, br) {   // vol de nuit, appareil en clair, fond de carte tout blanc : le pire cas
  const dit = (ok, m) => { if (!ok) problems.push(`[${name}] nuit : ${m}`); }, { ctx, p, errs } = await page0(br, { viewport: { width: 390, height: 844 }, hasTouch: true, colorScheme: 'light' }, new Date('2026-06-20T22:00:00Z')), m = await (await br.newContext()).newPage();
  await ctx.route(/geopf|opentopomap|eox\.at/, (r) => r.fulfill({ status: 200, contentType: 'image/svg+xml', headers: { 'Access-Control-Allow-Origin': '*' }, body: '<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256"><rect width="256" height="256" fill="#fff"/></svg>' }));
  await ctx.route(/data\/live\/zones\.json/, async (r) => { const j = JSON.parse(await readFile(join(ROOT, 'data/live/zones.json'), 'utf8')); j.data.find((z) => z.id === Z.id).type = 'P'; await r.fulfill({ json: j }); });   // la R 31 A1 devient interdite : alerte « Zone interdite »
  await p.addInitScript((r) => { localStorage.setItem('aww.envolRoute', r); if (!localStorage.getItem('aww.base')) localStorage.setItem('aww.base', '"topo"'); if (navigator.serviceWorker) navigator.serviceWorker.register = () => new Promise(() => {}); }, JSON.stringify(ROUTE));
  await p.goto(`http://localhost:${PORT}/map.html?skin=redesign`); await attend(p, () => !!document.querySelector('#aww-envol-btn') && !!(window.AWW && window.AWW_kit.envol)); await p.click('#aww-envol-btn'); await attend(p, () => !!document.querySelector('#envol [data-a="route"]'));
  let nm = -11.5; const F = () => p.evaluate(([x, y]) => window.__fix(x, y, 90, 120, 2500), P(nm)), avance = async (s) => { for (let i = 0; i < s; i += 5) { await p.clock.runFor(5000); nm += 1 / 6; await F(); } };
  const etat = () => p.evaluate(() => ({ rouge: document.body.classList.contains('aww-rouge'), theme: document.documentElement.dataset.theme, garde: localStorage.getItem('aww.theme'), choix: localStorage.getItem('aww.envolNuit'), prop: (() => { const e = document.querySelector('.v-prop'); return e && !e.hidden ? e.innerText.replace(/\s+/g, ' ') : ''; })() }));
  const mesures = [], mesure = async (quoi) => { await p.waitForTimeout(250); const x = await pixels(p, m), c = await contraste(p); mesures.push(`${quoi} ${c.min}`); if (x.vb > 40 || x.lum > .24 || x.moy > .06) dit(false, `${quoi} : surface claire ou autre couleur vb ${x.vb}, lum ${x.lum}, moy ${x.moy} ; le plus clair : ${await sous(p, x.clair)} ; éclaire le plus : ${await sous(p, x.gros)}`); dit(c.min >= 4.5, `${quoi} : contraste ${c.min} sur ${c.ou}`); if (SHOT) await p.screenshot({ path: `${SHOT}-${name}-rouge-${quoi}.png` }); };
  const signe = (s) => p.evaluate((s) => { const e = document.querySelector(s), c = getComputedStyle(e), a = getComputedStyle(e, '::after'); return { cache: e.hidden, mot: s === '.v-gps' ? e.innerText.split('\n')[0].replace(/\d.*/, '').trim() : getComputedStyle(e, '::before').content.replace(/"/g, ''), trait: `${c.borderTopWidth} ${c.borderTopStyle}`, dessin: (a.maskImage || a.webkitMaskImage || '').slice(0, 400), l: parseFloat(a.width) }; }, s);

  // proposé, jamais imposé ; refus gardé pour la nuit ; le bouton marche quand même
  await p.click('#envol [data-a="route"]'); await attend(p, () => !!window.AWW.AIR); await F(); let e = await etat(); dit(!e.rouge && e.theme === 'light' && /Il fait nuit.*Oui Non/.test(e.prop), `proposition attendue : ${JSON.stringify(e)}`); if (SHOT) await p.screenshot({ path: `${SHOT}-${name}-proposition.png` });
  await p.click('#envol [data-a="garder"]'); await avance(20); e = await etat(); dit(!e.rouge && !e.prop && e.choix === null, `refus non respecté : ${JSON.stringify(e)}`);
  await p.click('#envol [data-a="nuit"]'); e = await etat(); dit(e.rouge && e.theme === 'dark' && e.garde === null && e.choix === 'true' && !e.prop, `bouton Nuit : ${JSON.stringify(e)}`); await avance(5);
  await mesure('vol'); for (const [w, h, q] of [[1024, 1366, 'ipad'], [1366, 1024, 'ipad-couche'], [1440, 900, 'pc'], [844, 390, 'tel-couche']]) { await p.setViewportSize({ width: w, height: h }); await mesure(q); } await p.setViewportSize({ width: 390, height: 844 });
  dit(await p.evaluate(() => [...document.querySelectorAll('#envol .v-barre button')].every((b) => b.scrollWidth <= b.clientWidth + 1 && b.offsetHeight >= 56) && document.documentElement.scrollWidth <= innerWidth), 'barre de boutons trop large sur iPhone');

  // alertes : mot, symbole et trait différents deux à deux
  const S = {}, touche = () => p.click('#envol .v-alerte'); for (let i = 0; i < 60 && !(S.espace && S.zone); i++) {
    const x = await signe('.v-alerte'), k = x.mot === 'Espace' ? 'espace' : 'zone'; if (x.cache) { await avance(10); continue; } if (!S[k]) { S[k] = x; await mesure(k); if (k === 'zone') { await p.setViewportSize({ width: 1024, height: 1366 }); await mesure('zone-ipad'); await p.setViewportSize({ width: 390, height: 844 }); } } await touche(); }
  await p.click('#envol [data-a="voix"]'); await mesure('voix'); await p.click('.v-sos'); await mesure('sos'); await p.click('.v-sos'); await mesure('urgence'); await p.click('.v-urg [data-a="finurg"]'); await p.click('#envol [data-a="essence"]'); for (let i = 0; i < 90; i++) { const n = parseInt(await p.textContent('#envol .v-litres'), 10); if (n === 5) break; await p.click(`#envol [data-pas="${n >= 15 ? -10 : n > 5 ? -1 : 1}"]`); } await mesure('jauges'); await p.click('#envol [data-a="lu"]'); await F(); await p.clock.runFor(2000); await F();
  for (let i = 0; i < 12; i++) { S.carburant = await signe('.v-alerte'); if (S.carburant.cache || S.carburant.mot === 'Carburant') break; await touche(); } await mesure('carburant');
  await touche(); for (let i = 0; i < 9 && (await lit(p)).al; i++) await touche(); await p.clock.runFor(20000); S.gps = await signe('.v-gps'); await mesure('gps');
  dit(S.espace && S.zone && S.espace.mot === 'Espace' && S.zone.mot === 'Zone interdite' && S.carburant.mot === 'Carburant' && !S.gps.cache && S.gps.mot === 'Sans GPS depuis', `mots : ${Object.values(S).map((x) => x.mot).join(', ')}`);
  dit(new Set(Object.values(S).map((x) => x.dessin)).size === 4 && Object.values(S).every((x) => /^url/.test(x.dessin) && x.l >= 24), 'symboles absents ou identiques'); dit(S.espace.trait === '3px dashed' && S.zone.trait === '9px solid' && S.carburant.trait === '9px solid' && S.gps.trait === '6px double', `traits : ${Object.values(S).map((x) => x.trait).join(', ')}`);

  // choix gardé après un rechargement, y compris si l'appareil change de thème ; bilan d'après vol encore rouge, puis retour au thème de l'appareil
  await p.reload(); await attend(p, () => !!document.querySelector('#envol .v-vals')); e = await etat(); dit(e.rouge && e.theme === 'dark', `rouge perdu au rechargement : ${JSON.stringify(e)}`); await p.emulateMedia({ colorScheme: 'dark' }); await p.emulateMedia({ colorScheme: 'light' }); dit((await etat()).theme === 'dark', 'thème clair revenu pendant le rouge');
  await p.click('#envol [data-a="quitter"]'); await mesure('quitter'); await p.click('#envol [data-a="sortir"]'); await attend(p, () => !!document.querySelector('.p-cadre .apres')); dit((await etat()).rouge, 'bilan ouvert en couleurs'); await mesure('apres'); await p.evaluate(() => { const c = document.querySelector('.p-cadre .ap-map'); if (c) c.scrollIntoView({ block: 'center' }); }); await p.waitForTimeout(600); await mesure('apres-carte');
  await p.click('.p-cadre .p-fermer'); await p.waitForTimeout(200); e = await etat(); dit(!e.rouge && e.theme === 'light' && e.choix === 'true', `sortie : ${JSON.stringify(e)}`);
  // accueil, check-lists et « Prévenir un proche » en rouge
  await p.click('#aww-envol-btn'); await attend(p, () => !!document.querySelector('#envol [data-a="listes"]')); await mesure('accueil');
  await p.evaluate(() => localStorage.setItem('aww.listes', JSON.stringify({ version: 1, listes: [{ id: 'a', nom: 'DR400', immat: 'F-TEST', phases: [{ titre: 'Avant mise en route', points: [{ texte: 'Freins', coche: true, date: Date.now() }, { texte: 'Essence ouverte', coche: false, date: 0 }] }] }] })));
  for (const x of ['listes', 'proche']) { await p.click(`#envol [data-a="${x}"]`); await attend(p, () => !!document.querySelector('.p-cadre .p-corps').children.length); await mesure(x); if (x === 'listes') { await p.setViewportSize({ width: 1440, height: 900 }); await mesure('listes-pc'); await p.setViewportSize({ width: 390, height: 844 }); } await p.click('.p-cadre .p-fermer'); }
  // retour aux couleurs, puis « Oui » à la proposition du vol suivant
  await p.click('#envol [data-a="nuit"]'); e = await etat(); dit(!e.rouge && e.theme === 'light' && e.choix === 'false', `retour aux couleurs : ${JSON.stringify(e)}`); await p.click('#envol [data-a="annuler"]');
  await p.click('#aww-envol-btn'); await p.click('#envol [data-a="libre"]'); await F(); dit(/Il fait nuit/.test((await etat()).prop), 'pas de proposition au vol suivant'); await p.click('#envol [data-a="rouge"]'); e = await etat(); dit(e.rouge && !e.prop && e.choix === 'true', `« Oui » : ${JSON.stringify(e)}`);
  await p.clock.fastForward(8 * 36e5); await F(); dit(/Il fait jour/.test((await etat()).prop) && (await etat()).rouge, 'de jour, le retour aux couleurs n\'est pas proposé');
  console.log(`[${name}] contrastes les plus faibles en rouge : ${mesures.join(' ; ')}`); errs.forEach((x) => problems.push(`[${name}] nuit : ${x}`)); await m.context().close(); await ctx.close();
}

async function trafic(name, br) {   // avions reçus : montrés en gris avec leur âge, jamais l'avion du pilote, coupés en un appui ; choix gardé ; rien en vol à blanc
  const dit = (ok, m) => { if (!ok) problems.push(`[${name}] trafic : ${m}`); }, { ctx, p, errs } = await page0(br, { viewport: { width: 390, height: 844 }, hasTouch: true, colorScheme: 'light' }, new Date(ROUTE[0].t)), Q = []; let mode = 'ok';
  const [y, x] = P(-11), av = (o) => ({ h: 'a', r: '', ty: '', sol: false, alt: 2480, gs: 90, trk: 45, vs: 0, la: y, lo: x, age: 4, ...o });
  await ctx.route(/workers\.dev\/trafic/, (r) => { Q.push(r.request().url()); const H = { 'Access-Control-Allow-Origin': '*' }; return mode === 'ko' ? r.fulfill({ status: 502, headers: H, json: { error: 'x' } }) : r.fulfill({ status: 200, headers: H, json: { t: Date.parse(ROUTE[0].t) || Date.now(), haut: 3, src: { adsb: 'adsb.lol', flarm: mode === 'ok' }, l: [av({ r: 'F-CGLI <img src=x>', ty: 'Planeur', g: 1, la: y + .06 }), av({ r: 'F-TEST' }), av({ r: '' }), av({ r: 'F-SOL', sol: true, alt: null, la: y - .05 }), av({ r: 'F-LOIN', la: y + .4 })] } }); });
  await p.addInitScript((r) => { localStorage.setItem('aww.envolRoute', r); }, JSON.stringify(ROUTE));
  await p.goto(`http://localhost:${PORT}/map.html`); await attend(p, () => !!document.querySelector('#aww-envol-btn') && !!(window.AWW && window.AWW_kit.envol));
  await p.click('#aww-envol-btn'); await attend(p, () => !!document.querySelector('#envol [data-a="route"]')); await p.click('#envol [data-a="route"]'); await p.waitForTimeout(400);
  const F = (nm) => p.evaluate(([a, b]) => window.__fix(a, b, 90, 120, 2500), P(nm)), V = () => p.evaluate(() => ({ b: document.querySelector('.v-trafic').innerText.replace(/\s+/g, ' '), l: [...document.querySelectorAll('.t-avion')].map((e) => e.innerText.replace(/\s+/g, ' ').trim()), img: !!document.querySelector('.t-avion img'), retard: !!document.querySelector('.v-retard').getClientRects().length }));
  dit(!Q.length, 'demande avant la première position'); await F(-11); await p.clock.runFor(16000); await attend(p, () => document.querySelectorAll('.t-avion').length > 0); let v = await V();
  dit(Q.length >= 1 && /la=\d+\.\d&lo=-?\d+\.\d$/.test(Q[0]), `position envoyée trop précise : ${Q[0]}`); dit(/^Trafic partiel : 2, 3 plus haut Couper$/.test(v.b) && v.l.length === 2 && v.l.some((t) => /F-CGLI <img src=x> ?2500 ft GPS \d+ s/.test(t)) && v.l.some((t) => /Peut-être toi/.test(t)) && !v.img && v.retard, `avions : ${JSON.stringify(v)}`);
  if (SHOT) await p.screenshot({ path: `${SHOT}-${name}-trafic.png` });
  const libre = await p.evaluate(() => { const r = document.querySelector('.v-trafic').getBoundingClientRect(), e = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return r.height >= 44 && !!e.closest('.v-trafic'); }); dit(libre, 'pastille trop petite ou recouverte');
  await p.click('#envol [data-a="nuit"]'); await p.waitForTimeout(300); if (SHOT) await p.screenshot({ path: `${SHOT}-${name}-trafic-rouge.png` }); await p.click('#envol [data-a="nuit"]');
  mode = 'sansflarm'; await p.clock.runFor(16000); await attend(p, () => /FLARM non lu/.test(document.querySelector('.v-trafic').innerText)); v = await V(); dit(/FLARM non lu/.test(v.b), `source absente non dite : ${v.b}`);
  mode = 'ko'; await p.clock.runFor(16000); await attend(p, () => /non lu/.test(document.querySelector('.v-trafic').innerText)); for (let i = 0; i < 5; i++) { await p.clock.runFor(16000); await F(-11); } await p.waitForTimeout(200); v = await V(); dit(/^Trafic non lu/.test(v.b) && !v.l.length && !v.retard, `positions de plus d'une minute restées : ${JSON.stringify(v)}`);
  mode = 'ok'; await p.click('.v-trafic'); await p.waitForTimeout(200); const n = Q.length; await p.clock.runFor(40000); v = await V(); dit(/^Trafic coupé Montrer$/.test(v.b) && !v.l.length && Q.length === n, `coupé : ${JSON.stringify(v)}, ${Q.length - n} demande(s)`);
  await p.click('#envol [data-a="quitter"]'); await p.click('#envol [data-a="sortir"]'); await p.waitForTimeout(400); dit(await p.evaluate(() => localStorage.getItem('aww.envolTrafic') === 'false' && !document.querySelector('.t-avion')), 'choix perdu ou avions restés'); errs.forEach((e) => problems.push(`[${name}] trafic : ${e}`)); await ctx.close();
}
async function groupe(name, br) {   // vol à plusieurs : deux avions du groupe, un récent et un ancien ; service de partage simulé (le vrai est vérifié dans partage_test.mjs)
  const dit = (ok, m) => { if (!ok) problems.push(`[${name}] groupe : ${m}`); }, h22 = (t) => createHash('sha256').update(t).digest('base64url').slice(0, 22), code = 'g'.repeat(22);
  for (const accord of [true, false]) {
    const { ctx, p, errs } = await page0(br, { viewport: { width: 390, height: 844 }, hasTouch: true, colorScheme: 'light' }, new Date(ROUTE[0].t)), M = new Map(), envois = [], retraits = [];
    await ctx.route(/workers\.dev\/boite/, (r) => { const q = r.request(), u = q.url(), o = q.method() === 'POST' ? JSON.parse(q.postData()) : null, id = o ? h22(`boite:${o.secret}`) : u.split('/').pop(), a = o && h22(`auteur:${o.jeton}`), H = { 'Access-Control-Allow-Origin': '*' };
      if (o && /retire$/.test(u)) { retraits.push(a); M.delete(id + a); } else if (o) { envois.push(a); M.set(id + a, { id, a, d: o.d, t: Date.now() }); }
      return r.fulfill({ status: 200, headers: H, json: o ? { ok: true, t: Date.now() } : { t: Date.now(), l: [...M.values()].filter((x) => x.id === id).map(({ a, d, t }) => ({ a, d, t })) } }); });
    await p.addInitScript(([r, g]) => { localStorage.setItem('aww.envolRoute', r); localStorage.setItem('aww.groupe', g); if (navigator.serviceWorker) navigator.serviceWorker.register = () => new Promise(() => {}); }, [JSON.stringify(ROUTE), JSON.stringify({ code, nom: 'Zoé', position: accord })]);
    await p.goto(`http://localhost:${PORT}/map.html?skin=redesign`); await attend(p, () => !!document.querySelector('#aww-envol-btn') && !!(window.AWW && window.AWW_kit.envol));
    // deux autres pilotes : Max à l'instant, avec un nom piégé ; Léa il y a 5 min, sans altitude ni route
    await p.evaluate(async ([c, a, b]) => { await window.AWW_kit.ouvre('groupe', { discret: true, donne: true }); const B = await window.AWW_boite.ouvre(c, 'pos'); await B.ecris({ nom: 'Max <img src=x>', reg: 'F-AMI', p: a, alt: 2512, gs: 100, trk: 45, arr: 'LFBZ' }, { jeton: 'max', vie: 1800 }); await B.ecris({ nom: 'Léa', p: b }, { jeton: 'lea', vie: 1800 }); }, [code, [P(-8)[0] + .1, P(-8)[1]], [P(-8)[0] - .06, P(-8)[1]]]);
    [...M.values()].find((x) => x.a === h22('auteur:lea')).t -= 5 * 6e4; envois.length = 0;
    await p.click('#aww-envol-btn'); await attend(p, () => !!document.querySelector('#envol [data-a="route"]')); await p.click('#envol [data-a="route"]'); await p.waitForTimeout(500);
    let nm = -11.5; const F = async (s = 5) => { nm += s / 30; await p.evaluate(([x, y]) => window.__fix(x, y, 90, 120, 2500), P(nm)); await p.clock.runFor(s * 1000); }, vus = () => p.evaluate(() => ({ n: [...document.querySelectorAll('.v-autre')].map((e) => ({ t: e.innerText.replace(/\s+/g, ' ').trim(), vieux: e.classList.contains('v-vieux'), op: +getComputedStyle(e.querySelector('svg')).opacity, trait: getComputedStyle(e.querySelector('span')).borderTopStyle })), img: !!document.querySelector('.v-autre img'), retard: (() => { const e = document.querySelector('.v-retard'); return e && e.getClientRects().length ? e.innerText : ''; })() }));
    await F();
    if (!accord) { for (let i = 0; i < 15; i++) await F(); await p.waitForTimeout(500); const v = await vus(); dit(!envois.length && !v.n.length && !v.retard, `sans accord : ${envois.length} envoi(s), ${JSON.stringify(v)}`); await p.click('#envol [data-a="quitter"]'); await p.click('#envol [data-a="sortir"]'); dit(!retraits.length, 'retrait sans envoi'); errs.forEach((e) => problems.push(`[${name}] groupe : ${e}`)); await ctx.close(); continue; }
    await attend(p, () => document.querySelectorAll('.v-autre').length === 2); await F(); let v = await vus(); const max = v.n.find((x) => /^Max/.test(x.t)), lea = v.n.find((x) => /^Léa/.test(x.t));
    dit(v.n.length === 2 && max && max.t === "Max <img src=x> F-AMI 2510 ft à l'instant" && !max.vieux && max.op === 1 && !v.img, `avion récent : ${JSON.stringify(v)}`); dit(lea && lea.t === 'Léa altitude inconnue ancienne, il y a 5 min' && lea.vieux && lea.op < 1 && lea.trait === 'dashed', `avion ancien : ${JSON.stringify(lea)}`);
    dit(v.retard === 'Position en retard, pas un anticollision' && !v.n.some((x) => /NM|°|km/.test(x.t)), `texte fixe absent, ou distance : ${JSON.stringify(v)}`); dit(envois.length === 1, `${envois.length} envoi(s) au départ, 1 attendu`);
    const place = () => p.evaluate(() => { const r = (s) => { const e = document.querySelector(s); return e && e.getClientRects().length ? e.getBoundingClientRect() : null; }, a = r('.v-retard'); return ['.v-bas', '.v-centre', '.v-sos', '.leaflet-control-zoom', '.leaflet-control-attribution', '.v-vieux span'].filter((s) => { const b = r(s); return b && b.width && a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1; }); });
    const ou = () => p.evaluate(() => { const r = (s) => { const b = document.querySelector(s).getBoundingClientRect(); return [b.x, b.y, b.width, b.height].map(Math.round); }, s = document.body.style; return JSON.stringify({ bas: s.getPropertyValue('--v-bas'), cote: s.getPropertyValue('--v-cote'), panneau: r('.v-bas'), texte: r('.v-retard'), vue: [innerWidth, innerHeight] }); });
    const cale = () => p.evaluate(() => { const b = document.querySelector('.v-bas').getBoundingClientRect(), c = b.width < innerWidth * .9, s = document.body.style; return s.getPropertyValue('--v-bas') === (c ? '0px' : `${Math.round(b.height)}px`) && s.getPropertyValue('--v-cote') === (c ? `${Math.round(b.width)}px` : '0px'); });   // la page se replace après coup : attendre ce replacement, pas une durée
    // panneau plus haut : l'avion ancien arrive au ras du bas de la carte, son étiquette ne doit pas couvrir le texte fixe (échec vu dans Safari, 28/12)
    await p.evaluate(() => { document.querySelector('.v-bas').style.minHeight = '595px'; }); { let sur = ['?'], vue = []; for (let i = 0; i < 15; i++) { await p.clock.runFor(1000); await p.waitForTimeout(200); vue = await p.evaluate(() => { const m = document.querySelector('#map').getBoundingClientRect(), b = document.querySelector('.v-vieux span').getBoundingClientRect(); return [Math.round(m.height), Math.round(b.top), Math.round(b.bottom)]; }); sur = await place(); if (vue[0] < 260 && !sur.length && await cale()) break; } dit(vue[0] < 260 && !sur.length && vue[1] >= 0 && vue[2] <= vue[0], `au ras du bas : ${sur}, ${vue}`); } await p.evaluate(() => { document.querySelector('.v-bas').style.minHeight = ''; });
    await p.evaluate(() => { document.querySelector('.v-centre').hidden = false; }); for (const [w, h] of [[390, 844], [1024, 1366], [1440, 900]]) { await p.setViewportSize({ width: w, height: h }); const cadre = () => p.evaluate(() => { const m = document.querySelector('#map').getBoundingClientRect(); return [...document.querySelectorAll('.v-autre span')].every((e) => { const b = e.getBoundingClientRect(); return b.left >= m.left - 1 && b.right <= m.right + 1 && b.top >= m.top && b.bottom <= m.bottom; }); }); let ok, sur; for (let i = 0; i < 15; i++) { await p.clock.runFor(1000); await p.waitForTimeout(300); ok = await cadre(); sur = await place(); if (ok && !sur.length && await cale()) break; }   // Safari redimensionne la carte en plusieurs temps
      dit(ok, `étiquette coupée à ${w} px`); dit(!sur.length, `texte fixe sur ${sur} à ${w} px : ${await ou()}`); if (SHOT) await p.screenshot({ path: `${SHOT}-${name}-groupe-${w}.png` }); } await p.setViewportSize({ width: 390, height: 844 }); await p.evaluate(() => { document.querySelector('.v-centre').hidden = true; });
    await p.click('#envol [data-a="nuit"]'); await p.waitForTimeout(300); if (SHOT) await p.screenshot({ path: `${SHOT}-${name}-groupe-rouge.png` }); await p.click('#envol [data-a="nuit"]');
    for (let i = 0; i < 24; i++) await F(); await p.waitForTimeout(300); dit(envois.length >= 2 && envois.length <= 3 && new Set(envois).size === 1, `${envois.length} envois en 2 min, un par minute attendu`); dit((await vus()).n.length === 2, 'mon propre avion montré comme un autre');
    // rechargement en vol : ce n'est pas la fin, rien n'est retiré ; vraie fin : retiré partout
    await p.reload(); await attend(p, () => !!document.querySelector('#envol .v-vals')); await p.waitForTimeout(500); await F(); dit(await attend(p, () => [...document.querySelectorAll('.v-autre')].some((e) => /Max/.test(e.textContent)), 15000), 'avions perdus après un rechargement'); dit(!retraits.length, 'position retirée avant la fin du vol'); await p.waitForTimeout(400); v = await vus(); dit(v.n.length === 2 && !v.n.some((x) => /Zoé/.test(x.t)), `mon propre avion en double après un rechargement : ${JSON.stringify(v.n)}`);
    const moi = envois[envois.length - 1]; await p.click('#envol [data-a="quitter"]'); await p.click('#envol [data-a="sortir"]'); await p.waitForTimeout(400); dit(retraits.length === 1 && retraits[0] === moi, `retrait à la fin : ${retraits.length}`); dit(await p.evaluate(() => !document.querySelector('.v-autre, .v-retard')), 'avions du groupe restés sur la carte');
    // vol à blanc : ni envoi, ni avion du groupe
    const n = envois.length; await p.evaluate(async ([r, a]) => { let f; const s = { now: () => Date.now(), ecoute: (g) => { f = g; }, fin() {} }; window.__blanc = await window.AWW_envolBlanc(r, s); window.__pos = () => f({ coords: { latitude: a[0], longitude: a[1], heading: 90, speed: 60, altitude: 700, accuracy: 5 } }); window.__pos(); }, [ROUTE, P(0)]);
    await p.waitForTimeout(400); for (let i = 0; i < 4; i++) { await p.clock.runFor(30000); await p.evaluate(() => window.__pos()); } await p.waitForTimeout(300); v = await vus(); dit(/kt/.test((await lit(p)).vals) && envois.length === n && !v.n.length && !v.retard, `vol à blanc : ${envois.length - n} envoi(s), ${JSON.stringify(v)}`); await p.evaluate(() => window.__blanc.ferme()); dit(retraits.length === 1, 'retrait pendant un vol à blanc');
    errs.forEach((e) => problems.push(`[${name}] groupe : ${e}`)); await ctx.close();
  }
}

async function resultat(name, br) {   // vraie préparation Pau → Biarritz (météo coupée) : bouton du résultat, route gardée, iPad en clair
  const dit = (ok, m) => { if (!ok) problems.push(`[${name}] résultat : ${m}`); }, { ctx, p, errs } = await page0(br, { viewport: { width: 1180, height: 820 }, colorScheme: 'light' }, new Date());
  await p.goto(`http://localhost:${PORT}/map.html?skin=redesign&p=1#vol=${b64(JSON.stringify({ dep: 'LFBP', arr: 'LFBZ', ft: 2500, m1: 75, m2: 70, m3: 0, fuel: 80, time: new Date(Date.now() + 36e5).toISOString() }))}`);
  const pret = () => p.evaluate(() => !!document.querySelector('.aww-r [data-fil="vol"]')).catch(() => false);
  for (let i = 0; i < 120 && !await pret(); i++) { await p.clock.runFor(20000).catch(() => {}); await new Promise((r) => setTimeout(r, 250)); }   // attentes entre deux essais météo (429) sautées
  if (!await pret()) { dit(false, 'pas de résultat'); await ctx.close(); return; }
  if (SHOT) await p.screenshot({ path: `${SHOT}-${name}-resultat.png` });
  await p.setViewportSize({ width: 390, height: 844 }); await p.waitForTimeout(400); dit(await p.evaluate(() => { const b = document.querySelector('.aww-r [data-fil="vol"]'), r = b.getBoundingClientRect(); return b.scrollWidth <= b.clientWidth + 1 && r.right <= innerWidth && r.height >= 44; }), 'bouton « En vol » trop large sur iPhone'); if (SHOT) await p.screenshot({ path: `${SHOT}-${name}-resultat-390.png` }); await p.setViewportSize({ width: 1180, height: 820 });
  const T = await p.evaluate(() => { const b = window.AWW_LASTTRIP[0], r = JSON.parse(localStorage.getItem('aww.envolRoute'))[0]; return { ok: r.res === b.resFuel && r.ff === b.f.ff && r.bord === b.loaded && r.legs.length === b.legs.length && r.legs.every((l, i) => l.ft > 0 && l.hm === (b.legs[i].wind ? b.legs[i].hm : null) && l.fq !== undefined) && r.legs.some((l) => l.fq) && r.vf > 40 && r.legs.every((l, i) => l.mx === (b.legs[i].safe ? b.legs[i].safe.terrain : null)), a: r.legs[0].a, tc: r.legs[0].tc, ko: JSON.stringify(r).length }; });
  dit(T.ok && T.ko < 60000, `route gardée différente de la préparation : ${JSON.stringify(T)}`);
  await p.click('.aww-r [data-fil="vol"]'); await attend(p, () => !!document.querySelector('#envol [data-a="route"]')); await p.click('#envol [data-a="route"]'); await attend(p, () => window.AWW.AIR);
  for (let i = 0; i < 3; i++) { await p.evaluate(([a, h, i]) => window.__fix(a[0] + .002 * i, a[1] - .12 - .003 * i, h, 104, 2500), [T.a, T.tc, i]); await p.waitForTimeout(300); }
  const v = await lit(p); dit(/LFBZ/.test(v.titre) && /104 ?kt/.test(v.vals) && /\d ?L/.test(v.vals), JSON.stringify(v)); if (SHOT) await p.screenshot({ path: `${SHOT}-${name}-ipad-route.png` });
  await p.click('#envol [data-a="quitter"]'); await p.click('#envol [data-a="sortir"]'); dit(await p.evaluate(() => !!document.querySelector('.r-actions').offsetWidth), 'résultat perdu en quittant');
  errs.forEach((e) => problems.push(`[${name}] ${e}`)); await ctx.close();
}

async function voix(name, br) {   // alertes parlées : synthèse simulée, qui note chaque phrase, sa fin et ses coupures
  const dit = (ok, m) => { if (!ok) problems.push(`[${name}] voix : ${m}`); }, FAUX = (fr) => { const s = window.__v = { dit: [], coupe: [], duree: 3000 }; let n = null, t = 0;
    const synth = { getVoices: () => [{ lang: 'en-US', localService: true }, ...(fr ? [{ lang: 'fr-FR', localService: false, name: 'réseau' }, { lang: 'fr-FR', localService: true, name: 'locale' }] : [])], speak(u) { if (u.volume === 0) { s.muette = (s.muette || 0) + 1; return; } n = u; s.dit.push({ x: u.text, v: u.voice && u.voice.name, t: Date.now(), sons: +(document.querySelector('#envol').dataset.sons || 0) }); t = setTimeout(() => { n = null; u.onend({ type: 'end' }); }, s.duree); }, cancel() { clearTimeout(t); if (n) { s.coupe.push(n.text); n = null; } }, addEventListener() {}, removeEventListener() {} };
    Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: synth }); window.SpeechSynthesisUtterance = function (x) { this.text = x; this.volume = 1; }; };
  const route = [{ ...ROUTE[0], legs: [ROUTE[0].legs[0], { ...ROUTE[0].legs[1], hm: 94.4, ft: 3500, fq: ['SIV AQUITAINE', '120.575'] }] }];
  const ouvre = async (fr) => { const o = await page0(br, { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, colorScheme: 'light' }, new Date(ROUTE[0].t)); await o.p.addInitScript(FAUX, fr); await o.p.addInitScript((r) => { localStorage.setItem('aww.envolRoute', r); if (navigator.serviceWorker) navigator.serviceWorker.register = () => new Promise(() => {}); }, JSON.stringify(route));
    await o.p.goto(`http://localhost:${PORT}/map.html?skin=redesign`); await attend(o.p, () => !!document.querySelector('#aww-envol-btn')); await o.p.click('#aww-envol-btn'); await attend(o.p, () => !!document.querySelector('#envol [data-a="route"]')); return o; };
  const { ctx, p, errs } = await ouvre(true), V = () => p.evaluate(() => window.__v), etat = () => p.evaluate(() => { const e = document.querySelector('.v-voix'); return e && !e.hidden ? e.textContent : ''; });
  dit(!await etat(), `voix française présente, mais : ${await etat()}`); await p.click('#envol [data-a="route"]'); await attend(p, () => !!window.AWW.AIR); dit((await V()).muette >= 1, 'voix non débloquée par le bouton de départ');
  await p.click('#envol [data-a="voix"]'); dit(await p.locator('#envol .v-regle[aria-pressed="true"]').count() === 3, 'trois sortes d\'alertes, toutes actives au départ'); await p.click('#envol [data-a="essai"]'); let v = await V();
  dit(v.dit.length === 1 && /Cap deux sept unité\. Fréquence unité deux unité décimale cinq/.test(v.dit[0].x) && v.dit[0].v === 'locale', `essai : ${JSON.stringify(v.dit)}`); if (SHOT) await p.screenshot({ path: `${SHOT}-${name}-voix.png` });
  dit(await p.evaluate(() => [...document.querySelectorAll('#envol .v-barre button, #envol .v-regle')].every((b) => b.scrollWidth <= b.clientWidth + 1 && b.offsetHeight >= 56) && document.documentElement.scrollWidth <= innerWidth), 'bouton trop étroit'); await p.click('#envol .v-feuille [data-a="fermer"]'); await p.clock.runFor(4000);
  let nm = -11.5; const F = () => p.evaluate(([x, y]) => window.__fix(x, y, 90, 120, 2500), P(nm)), avance = async (s) => { for (let i = 0; i < s; i += 5) { await p.clock.runFor(5000); nm += 1 / 6; await F(); } };
  await F(); await attend(p, () => /Devant/.test(document.querySelector('.v-esp').textContent)); const s0 = (await lit(p)).sons; for (let i = 0; i < 80 && !(await lit(p)).al; i++) await avance(5); await p.clock.runFor(1500); v = await V(); const al = v.dit[1] || {};
  dit(/^C T R Cazaux dans 3 minutes\. Fréquence unité unité neuf décimale six/.test(al.x || '') && al.sons === s0 + 1, `danger : ${JSON.stringify(v.dit)}, ${s0} sonneries avant`);
  // point tournant à 15 NM, phrase longue, coupée par la perte du GPS puis redite
  while (nm < 14.6) await avance(5); await p.clock.runFor(4000); await F(); await p.evaluate(() => { window.__v.duree = 20000; window.__v.dit.length = 0; }); for (let i = 0; i < 12 && !(await V()).dit.length; i++) await avance(5); v = await V();
  dit((v.dit[0] || {}).x === 'P T 1. Vers Lima Fox Bravo Bravo. Cap prévu zéro neuf quatre. Altitude 3500 pieds. S I V Aquitaine. Fréquence unité deux zéro décimale cinq sept cinq.', `point tournant : ${JSON.stringify(v.dit)}`);
  await p.clock.runFor(12500); v = await V(); dit(v.coupe.some((x) => /^P T 1/.test(x)) && /^G P S perdu/.test((v.dit[1] || {}).x || ''), `danger pendant une phrase : ${JSON.stringify(v)}`); await p.evaluate(() => { window.__v.duree = 3000; }); nm += 12.5 / 30; await F(); await p.clock.runFor(8500); await F(); await p.clock.runFor(8500); await F(); await p.clock.runFor(5000); v = await V(); dit(/^P T 1/.test((v.dit[2] || {}).x || ''), `phrase coupée non redite : ${JSON.stringify(v.dit)}`); nm += .7;
  // rappel des 15 minutes, une fois ; coupé par son interrupteur, gardé après un rechargement
  for (let i = 0; i < 60 && !(await V()).dit.some((x) => /^Il est/.test(x.x)); i++) await avance(5); const R = (await V()).dit.filter((x) => /^Il est/.test(x.x)); dit(R.length === 1 && /^Il est 9 heures \d+, U T C\. En vol depuis 1[45] minutes\. Carburant estimé \d+ litres, .* avant la réserve\. Lis tes jauges\.$/.test(R[0].x), `rappel : ${JSON.stringify(R)}`);
  await p.click('#envol [data-a="voix"]'); await p.click('#envol [data-voix="rappel"]'); dit(await p.evaluate(() => { const b = document.querySelector('[data-voix="rappel"]'); return b.getAttribute('aria-pressed') === 'false' && /Non/.test(b.textContent) && JSON.parse(localStorage.getItem('aww.envolVoix')).rappel === false; }), 'réglage non gardé'); await p.click('#envol .v-feuille [data-a="fermer"]');
  // « Son » coupe aussi la voix
  await p.click('#envol [data-a="son"]'); await p.evaluate(() => { window.__v.dit.length = 0; }); await p.clock.runFor(15000); v = await V(); dit(/Sans GPS/.test((await lit(p)).gps) && !v.dit.length, `voix malgré le son coupé : ${JSON.stringify(v.dit)}`);
  errs.forEach((e) => problems.push(`[${name}] voix : ${e}`)); await ctx.close();
  // aucune voix française : écrit à l'écran, le bip sonne quand même
  const b = await ouvre(false); dit(/Pas de voix française.*bip/.test(await b.p.textContent('.v-voix')), 'voix absente non dite à l\'accueil'); await b.p.click('#envol [data-a="route"]'); await attend(b.p, () => !!window.AWW.AIR); await b.p.click('#envol [data-a="voix"]'); dit(/Pas de voix française/.test(await b.p.textContent('.v-feuille .v-voix')), 'voix absente non dite en vol'); if (SHOT) await b.p.screenshot({ path: `${SHOT}-${name}-voix-absente.png` });
  nm = -3; await b.p.evaluate(([x, y]) => window.__fix(x, y, 90, 120, 2500), P(nm)); await b.p.clock.runFor(1000); const n0 = (await lit(b.p)).sons; await b.p.clock.runFor(12000); dit((await lit(b.p)).sons === n0 + 1 && !(await b.p.evaluate(() => window.__v.dit.length)), 'bip absent, ou phrase dite sans voix française'); b.errs.forEach((e) => problems.push(`[${name}] voix : ${e}`)); await b.ctx.close();
}

async function plane(name, br) {   // terrains à portée de plané : anneaux et texte selon l'altitude, données absentes dites, jamais de portée sans altitude sûre
  const dit = (ok, m) => { if (!ok) problems.push(`[${name}] plané : ${m}`); }, { ctx, p, errs } = await page0(br, { viewport: { width: 390, height: 844 }, hasTouch: true, colorScheme: 'light' }, new Date(ROUTE[0].t));
  await p.addInitScript((r) => { localStorage.setItem('aww.envolRoute', r); if (navigator.serviceWorker) navigator.serviceWorker.register = () => new Promise(() => {}); }, JSON.stringify(ROUTE));
  const entre = async (a) => { await p.goto(`http://localhost:${PORT}/map.html?skin=redesign`); await attend(p, () => !!document.querySelector('#aww-envol-btn')); await p.click('#aww-envol-btn'); await attend(p, () => !!document.querySelector('#envol [data-a="route"]')); await p.click(`#envol [data-a="${a}"]`); await attend(p, () => !!window.AWW.AIR); };
  const etat = () => p.evaluate(() => ({ t: document.querySelector('.v-planeur').innerText.replace(/\s+/g, ' ').trim(), oui: document.querySelectorAll('.v-plan.v-oui').length, doute: document.querySelectorAll('.v-plan.v-doute').length })), F = async (ft, gs = 120, prec) => { await p.evaluate(([a, h, k, f, pr]) => { if (pr != null) { window.__geo.ok({ coords: { latitude: a[0], longitude: a[1], heading: h, speed: k / 1.94384, altitude: f / 3.28084, accuracy: 8, altitudeAccuracy: pr } }); } else window.__fix(a[0], a[1], h, k, f); }, [L, 90, gs, ft, prec]); await p.clock.runFor(1000); };
  // position sur la route, à 4 NM au plus d'un terrain (altitude connue)
  await entre('route'); const L = await p.evaluate((B) => { const A = window.AWW; for (const q of B) { const a = A.APTS.find((x) => A.prep.distNm(q, [x.la, x.lo]) < 4 && A.prep.distNm(q, [x.la, x.lo]) > 1.5); if (a) return [...q, a.icao]; } return null; }, Array.from({ length: 60 }, (_, i) => P(-8 + i))); if (!L) { dit(false, 'aucun terrain près de la route d\'essai'); await ctx.close(); return; }
  await F(6000); let e = await etat(); dit(/^À portée de plané : LF/.test(e.t) && e.oui >= 1, `6000 ft : ${JSON.stringify(e)}`); await p.click('#envol [data-a="terrains"]'); await p.clock.runFor(1000); let f = (await p.innerText('.v-feuille')).replace(/\s+/g, ' ');
  dit(/finesse 9,3 \(manuel\), vent prévu 270° 10 kt, arrivée 500 ft au-dessus/.test(f) && f.includes(L[2]) && /À portée de plané/.test(f), `feuille : ${f}`); if (SHOT) await p.screenshot({ path: `${SHOT}-${name}-plane-feuille.png` }); await p.click('#envol .v-feuille [data-a="fermer"]'); if (SHOT) await p.screenshot({ path: `${SHOT}-${name}-plane.png` });
  dit(await p.evaluate(() => document.querySelector('#envol .v-bas').getBoundingClientRect().top > 180), 'le panneau ne laisse plus de place à la carte');
  await F(900); e = await etat(); dit(/^Aucun terrain à portée/.test(e.t) && !e.oui && !e.doute, `900 ft : ${JSON.stringify(e)}`);
  await F(null); e = await etat(); dit(/non calculé : altitude GPS absente/.test(e.t) && !e.oui && !e.doute, `sans altitude : ${JSON.stringify(e)}`); await F(6000, 120, 400); e = await etat(); dit(/altitude GPS imprécise/.test(e.t) && !e.oui, `altitude à ± 400 m : ${JSON.stringify(e)}`);
  await F(6000); await p.clock.runFor(15000); e = await etat(); dit(/non calculé : GPS perdu/.test(e.t) && !e.oui && !e.doute, `GPS perdu : ${JSON.stringify(e)}`); await F(6000, 0); e = await etat(); dit(!e.t && !e.oui, `au sol : ${JSON.stringify(e)}`);
  await p.click('#envol [data-a="quitter"]'); await p.click('#envol [data-a="sortir"]'); dit(await p.evaluate(() => !document.querySelector('.v-plan')), 'anneaux restés sur la carte'); await attend(p, () => !!document.querySelector('.apres'));   // la page suivante ne coupe pas le chargement du bilan
  // sans route : ni avion, ni vent, ni relief connus : incertain, finesse à vérifier
  await entre('libre'); await F(6000); e = await etat(); dit(/^Plané incertain : LF/.test(e.t) && !e.oui && e.doute >= 1, `sans route : ${JSON.stringify(e)}`); await p.click('#envol [data-a="terrains"]'); await p.clock.runFor(1000); f = (await p.innerText('.v-feuille')).replace(/\s+/g, ' '); dit(/finesse 9 à vérifier, vent inconnu/.test(f) && /Plané incertain : finesse, vent, relief à vérifier/.test(f), `sans route, feuille : ${f}`); if (SHOT) await p.screenshot({ path: `${SHOT}-${name}-plane-libre.png` });
  errs.forEach((x) => problems.push(`[${name}] plané : ${x}`)); await ctx.close();
}

async function urgence(name, br) {   // mode urgence : deux appuis, tout l'écran, valeurs connues écrites et cases vides pour le reste, repris après un rechargement
  const dit = (ok, m) => { if (!ok) problems.push(`[${name}] urgence : ${m}`); }, { ctx, p, errs } = await page0(br, { viewport: { width: 390, height: 844 }, hasTouch: true, colorScheme: 'light' }, new Date(ROUTE[0].t));
  await p.addInitScript((r) => { localStorage.setItem('aww.envolRoute', r); if (navigator.serviceWorker) navigator.serviceWorker.register = () => new Promise(() => {}); }, JSON.stringify(ROUTE));
  const entre = async (a) => { await p.goto(`http://localhost:${PORT}/map.html?skin=redesign`); await attend(p, () => !!document.querySelector('#aww-envol-btn')); await p.click('#aww-envol-btn'); await attend(p, () => !!document.querySelector('#envol [data-a="route"]')); await p.click(`#envol [data-a="${a}"]`); await attend(p, () => !!window.AWW.AIR); };
  const ouverte = () => p.evaluate(() => !document.querySelector('.v-urg').hidden), texte = async () => (await p.innerText('.v-urg')).replace(/\s+/g, ' '), F = async (ft = 2500, gs = 120) => { await p.evaluate(([a, k, f]) => window.__fix(a[0], a[1], 90, k, f), [P(18), gs, ft]); await p.clock.runFor(1000); };
  const visible = () => p.evaluate(() => { const b = document.querySelector('.v-sos'), r = b.getBoundingClientRect(); return r.top >= 0 && r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight && r.height >= 56 && b.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)); });
  await entre('route'); await p.click('.v-sos'); await p.click('.v-sos'); dit(await attend(p, () => !document.querySelector('.v-urg').hidden), 'non ouvert avant la première position'); let t = await texte(); dit(/Position inconnue/.test(t) && /121,5/.test(t) && /7700/.test(t) && /MAYDAY, MAYDAY, MAYDAY/.test(t) && /F-TEST/.test(t), `avant la première position : ${t}`); await p.click('.v-urg [data-a="finurg"]'); dit(!await ouverte(), 'écran non fermé');
  // toujours visible : toutes les tailles, avec les feuilles ouvertes ; un seul appui n'ouvre rien et s'oublie après 5 s
  await F(); for (const [w, h] of [[390, 844], [375, 667], [844, 390], [1024, 1366], [1440, 900]]) { await p.setViewportSize({ width: w, height: h }); await p.waitForTimeout(250); dit(await visible(), `bouton caché à ${w} × ${h}`); for (const f of ['terrains', 'voix', 'essence']) { await p.click(`#envol [data-a="${f}"]`); await p.waitForTimeout(200); dit(await visible(), `bouton caché à ${w} × ${h}, feuille ${f}`); await p.click('#envol .v-feuille [data-a="fermer"]'); } if (SHOT && w !== 375) await p.screenshot({ path: `${SHOT}-${name}-sos-${w}.png` }); } await p.setViewportSize({ width: 390, height: 844 }); await p.waitForTimeout(250);
  await p.click('.v-sos'); dit(!await ouverte() && /Appuie encore/.test(await p.innerText('.v-sos')), 'un seul appui'); await p.clock.runFor(5200); dit(/^Urgence$/.test((await p.innerText('.v-sos')).trim()), 'premier appui jamais oublié'); await p.click('.v-sos'); dit(!await ouverte(), 'ouvert par un appui isolé'); await p.click('.v-sos'); dit(await ouverte(), 'non ouvert après deux appuis');
  await F(); t = await texte(); const n = await p.evaluate((q) => { const A = window.AWW, a = A.APTS.map((x) => ({ x, d: A.prep.distNm(q, [x.la, x.lo]) })).sort((x, y) => x.d - y.d)[0]; return { id: a.x.icao, d: a.d, dir: A.prep.envol.vers8(A.prep.bearing([a.x.la, a.x.lo], q)) }; }, P(18));
  dit(t.includes(`Terrain le plus proche : ${n.id}`) && t.includes(`${n.d.toFixed(1)} NM`) && t.includes(n.d < 1 ? `verticale ${n.id}` : `${Math.round(n.d)} NM ${n.dir} de ${n.id}`) && /N · \d+° [\d.]+' [EO]/.test(t) && /Piste|Piste à vérifier/.test(t) && /(À|à) portée de plané|hors de portée de plané/.test(t), `terrain et position : ${JSON.stringify(n)} ${t}`);
  dit(/F-TEST.*ce qui se passe.*ce que tu vas faire.*Position : .*Altitude 2500 pieds GPS, route 089°.*2 personnes à bord \(prévu à la préparation\)/.test(t) && /Ne remplace pas la check-list du manuel/.test(t) && /AFIS 119\.080(?!\d)/.test(t) && !/\b0\d([ .]?\d\d){4}\b/.test(t), `message : ${t}`); if (SHOT) await p.screenshot({ path: `${SHOT}-${name}-urgence.png` });
  dit(await p.evaluate(() => { const r = document.querySelector('.v-urg').getBoundingClientRect(); return r.top === 0 && r.height === innerHeight && document.querySelector('.v-urg').scrollWidth <= innerWidth && document.querySelector('.u-mayday').getBoundingClientRect().bottom <= innerHeight; }), 'écran incomplet, trop large, ou message à faire défiler sur iPhone');
  if (SHOT) { await p.setViewportSize({ width: 1024, height: 1366 }); await p.screenshot({ path: `${SHOT}-${name}-urgence-ipad.png` }); await p.setViewportSize({ width: 390, height: 844 }); }
  // GPS perdu : estimé, altitude à lire ; rechargement : l'écran revient
  await p.clock.runFor(20000); t = await texte(); dit(/Position estimée, sans GPS depuis 00:2/.test(t) && /Altitude … ?à lire sur l'altimètre|Altitude à lire sur l'altimètre/.test(t) && !/pieds GPS/.test(t), `GPS perdu : ${t}`);
  await p.reload(); dit(await attend(p, () => { const e = document.querySelector('.v-urg'); return !!e && !e.hidden; }), 'écran perdu après un rechargement'); await p.click('.v-urg [data-a="finurg"]'); await p.click('#envol [data-a="quitter"]'); await p.click('#envol [data-a="sortir"]');
  dit(await attend(p, () => !!document.querySelector('.apres')), 'bilan du vol pas ouvert à la sortie');   // et la page suivante ne coupe pas son chargement
  await entre('libre'); await F(null); await p.click('.v-sos'); await p.click('.v-sos'); t = await texte(); dit(/ton indicatif/.test(t) && /nombre de personnes/.test(t) && !/F-TEST|pieds GPS/.test(t), `sans route : ${t}`);
  errs.forEach((x) => problems.push(`[${name}] urgence : ${x}`)); await ctx.close();
}

async function batterie(name, br) {   // charge de l'appareil : lue toute seule quand le navigateur la donne, saisie sinon ; une seule alerte quand elle est trop courte
  const dit = (ok, m) => { if (!ok) problems.push(`[${name}] batterie : ${m}`); };
  for (const seule of [true, false]) {
    const { ctx, p, errs } = await page0(br, { viewport: { width: 390, height: 844 }, hasTouch: true, colorScheme: 'light' }, new Date(ROUTE[0].t));
    await p.addInitScript(([r, seule]) => { localStorage.setItem('aww.envolRoute', r); if (navigator.serviceWorker) navigator.serviceWorker.register = () => new Promise(() => {}); window.__b = { level: .9, charging: false, n: 0 }; Object.defineProperty(navigator, 'getBattery', { configurable: true, value: seule ? async () => { window.__b.n++; return window.__b; } : undefined }); }, [JSON.stringify(ROUTE), seule]);
    await p.goto(`http://localhost:${PORT}/map.html?skin=redesign`); await attend(p, () => !!document.querySelector('#aww-envol-btn')); await p.click('#aww-envol-btn'); await attend(p, () => !!document.querySelector('#envol [data-a="route"]')); await p.click('#envol [data-a="route"]'); await attend(p, () => !!window.AWW.AIR && !!window.AWW_sol);
    const F = async (s = 1) => { await p.evaluate((a) => window.__fix(a[0], a[1], 90, 0, 300), P(-11.9)); await p.clock.runFor(s * 1000); await p.waitForTimeout(60); }, ligne = async () => (await p.innerText('.v-bat')).replace(/\s+/g, ' ').trim(), al = async () => { const v = await lit(p); return /Batterie/.test(v.al) ? v.al : ''; };
    await F(); await p.click('#envol [data-a="essence"]'); await F(); let t = await ligne();
    if (seule) {
      dit(/^Batterie 90 % vol de 1 h \d\d : autonomie pas encore connue$/.test(t) && !await p.locator('[data-a="batterie"]').count(), `lecture seule : ${t}`); await p.click('#envol .v-feuille [data-a="fermer"]'); const n0 = await p.evaluate(() => window.__b.n);
      const s0 = (await lit(p)).sons; for (let i = 0; i < 4; i++) { await p.evaluate((i) => { window.__b.level = .9 - .1 * (i + 1); }, i); for (let j = 0; j < 60; j++) { await p.evaluate((a) => window.__fix(a[0], a[1], 90, 0, 300), P(-11.9)); await p.clock.runFor(5000); } await p.waitForTimeout(80); } await F();
      dit(await p.evaluate(() => window.__b.n) - n0 === 4, `lectures en 20 min : ${await p.evaluate(() => window.__b.n) - n0}, 4 attendues`); t = await al(); dit(/Batterie trop courte Branche un chargeur trop court : .* pour 1 h/.test(t) && (await lit(p)).sons === s0 + 1, `alerte : « ${t} », ${(await lit(p)).sons - s0} sonnerie(s)`); if (SHOT) await p.screenshot({ path: `${SHOT}-${name}-batterie.png` });
      await p.click('#envol .v-alerte'); await p.evaluate(() => { window.__b.level = .4; }); for (let j = 0; j < 62; j++) { await p.evaluate((a) => window.__fix(a[0], a[1], 90, 0, 300), P(-11.9)); await p.clock.runFor(5000); } dit(!await al() && (await lit(p)).sons === s0 + 1, 'alerte répétée');
      await p.evaluate(() => { window.__b.charging = true; }); for (let j = 0; j < 62; j++) { await p.evaluate((a) => window.__fix(a[0], a[1], 90, 0, 300), P(-11.9)); await p.clock.runFor(5000); } await p.click('#envol [data-a="essence"]'); dit(/en charge$/.test(await ligne()), `en charge : ${await ligne()}`);
    } else {
      dit(/^Batterie .*autonomie pas encore connue Lire la batterie$/.test(t), `saisie : ${t}`); await p.click('[data-a="batterie"]'); for (let i = 0; i < 3; i++) await p.click('[data-pct="10"]'); await p.click('[data-pct="-1"]'); dit(/^79 %$/.test(await p.innerText('.v-litres')), 'saisie du pourcentage'); if (SHOT) await p.screenshot({ path: `${SHOT}-${name}-batterie-saisie.png` });
      await p.click('[data-a="batlu"]'); await F(); t = await ligne(); dit(/^Batterie 79 % \(09:\d\dZ\) .*Lire la batterie$/.test(t) && await p.evaluate(() => JSON.parse(localStorage.getItem('aww.batterie')).pop().p === 79), `après la saisie : ${t}`); if (SHOT) await p.screenshot({ path: `${SHOT}-${name}-batterie-jauges.png` });
      dit(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll('.v-feuille button')].every((b) => b.offsetHeight >= 56)), 'panneau trop large ou bouton trop petit');
    }
    errs.forEach((x) => problems.push(`[${name}] batterie : ${x}`)); await ctx.close();
  }
}

async function montagne(name, br) {   // relief devant, dernier demi-tour, montée, vallée et message radio ; préparation de montagne fabriquée
  const dit = (ok, m) => { if (!ok) problems.push(`[${name}] montagne : ${m}`); }, { ctx, p, errs } = await page0(br, { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, colorScheme: 'light' }, new Date(ROUTE[0].t));
  const M = { P: [{ nm: 20, ft: 7000, min: 8000 }], T: Array.from({ length: 81 }, (_, i) => [14 + i / 4, i >= 40 && i <= 52 ? 9000 : 5000, 3000, 0]), Z: [[0, 8500], [67, 8500]], V: Array.from({ length: 60 }, (_, i) => [i, [['LFBC', la + .1, P(i - 12)[1], 6000]]]), marge: 1000, incl: 30, err: false };
  await p.addInitScript((r) => { localStorage.setItem('aww.envolRoute', r); if (navigator.serviceWorker) navigator.serviceWorker.register = () => new Promise(() => {}); }, JSON.stringify([{ ...ROUTE[0], mont: M }]));
  await p.goto(`http://localhost:${PORT}/map.html?skin=redesign`); await attend(p, () => !!document.querySelector('#aww-envol-btn')); await p.click('#aww-envol-btn'); await attend(p, () => !!document.querySelector('#envol [data-a="route"]')); await p.click('#envol [data-a="route"]'); await attend(p, () => !!window.AWW.AIR);
  const F = async (along, ft, gs = 120) => { await p.evaluate(([x, y, a, k]) => window.__fix(x, y, 90, k, a), [...P(along - 12), ft, gs]); await p.clock.runFor(1000); return { ...await lit(p), m: (await p.innerText('.v-mont')).replace(/\s+/g, ' ') }; }, vu = async (re) => { for (let i = 0; i < 9 && (await lit(p)).al && !re.test((await lit(p)).al); i++) await p.click('#envol .v-alerte'); return (await lit(p)).al; };
  let v = await F(9, 8700); dit(/^Relief 7 000 ft dans 5 min : il faut 8 000 ft$/.test(v.m), `ligne : ${v.m}`); dit(!/Relief|demi-tour/.test(v.al), `alerte trop tôt : ${v.al}`);
  await F(10.5, 8700); let a = await vu(/^Relief/); dit(/^Relief dans 5 min Il faut 8 000 ft Relief 7 000 ft · tu y serais vers 8 500 ft au GPS/.test(a), `passage : ${a}`); if (await p.isVisible('.v-alerte')) await p.click('.v-alerte');
  const s0 = (await lit(p)).sons; v = await F(11, 7500); dit(/^Trop bas pour le relief dans 4 min|^Trop bas pour le relief dans 5 min/.test(v.al) && v.sons === s0 + 1, `trop bas : ${v.al}, ${v.sons - s0} sonnerie`); dit(/monte à \d+ ft\/min/.test(v.m), `montée : ${v.m}`); if (SHOT) await p.screenshot({ path: `${SHOT}-${name}-montagne.png` });
  await p.click('.v-alerte'); v = await F(21, 8700); a = await vu(/demi-tour/); dit(/^Dernier demi-tour dans moins d'une minute Décide maintenant/.test(a), `dernier demi-tour : ${a}`); await p.click('.v-alerte');
  await p.click('#envol [data-a="montagne"]'); let f = (await p.innerText('.v-feuille')).replace(/\s+/g, ' '); dit(/Dernier demi-tour dans 1,?\.?\d NM, à 30°/.test(f) && /LFBC .*au-dessus de 6 000 ft/.test(f) && /123\.065/.test(f) && /Trafic montagne, F-TEST, .*altitude \[lis ton altimètre\].*F-TEST\./.test(f) && !/undefined|NaN/.test(f), `feuille : ${f}`);
  dit(await p.$$eval('#envol button', (B) => B.every((b) => { const r = b.getBoundingClientRect(); return !r.width || (r.height >= 44 && r.right <= innerWidth + 1); })), 'bouton trop petit ou coupé'); if (SHOT) await p.screenshot({ path: `${SHOT}-${name}-montagne-feuille.png` }); await p.click('#envol .v-feuille [data-a="fermer"]');
  await F(25, 8700); a = await vu(/ici/); await p.click('#envol [data-a="montagne"]'); f = await p.innerText('.v-feuille'); dit(/Demi-tour impossible ici/.test(f), `dans le passage : ${f}`); dit(/monoxyde de carbone/.test(f), 'rappel du monoxyde absent');
  v = await F(25, 10800); a = await vu(/10 000/); dit(/^Au-dessus de 10 000 ft 30 min au plus sans oxygène/.test(a) && /0 min sur 30 sans oxygène/.test(v.m), `oxygène : ${a} / ${v.m}`); await p.clock.fastForward(31 * 6e4); v = await F(25, 10800); dit(/^3[01] min au-dessus de 10 000 ft Oxygène, ou descends/.test(await vu(/min au-dessus/)), `oxygène après 30 min : ${v.al}`);
  v = await F(25, null); f = await p.innerText('.v-feuille'); dit(/Non calculé ici/.test(f), `sans altitude : ${f}`);
  errs.forEach((x) => problems.push(`[${name}] montagne : ${x}`)); await ctx.close();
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
    await p.evaluate(([x, y]) => window.__fix(x, y, 90, 120, 2500), P(-8)); await p.waitForTimeout(300); const v = await lit(p); dit(/LFAA → PT1/.test(v.titre) && /CTR CAZAUX/.test(v.esp + v.al), JSON.stringify(v)); await p.click('.v-sos'); await p.click('.v-sos'); dit(/Terrain le plus proche : LF/.test(await p.innerText('.v-urg')), 'urgence sans réseau');
  } finally { await br.close(); }
}

for (const name of (process.env.BROWSERS || 'chromium').split(',')) {
  const br = await pw[name].launch(process.env.CHROMIUM_PATH && name === 'chromium' ? { executablePath: process.env.CHROMIUM_PATH } : {});
  const F = [vol, nuit, libre, groupe, trafic, voix, resultat, batterie, plane, montagne, urgence, retour, horsLigne].filter((f) => !process.env.SEUL || process.env.SEUL.split(",").includes(f.name));
  while (F.length) await Promise.all(F.splice(0, 4).map((f) => f(name, br).catch((e) => problems.push(`[${name}] ${f.name} : ${e.message.split('\n')[0]} ${[...new Set(e.message.split('\n').filter((l) => /intercepts|not (visible|stable|enabled)|waiting for/.test(l)).map((l) => l.trim().slice(0, 200)))].slice(-3).join(' ')} ${(e.stack.match(/envol_test.mjs:\d+/) || [''])[0]}`))));
  await br.close();
}
server.close();
if (problems.length) { console.log(`${problems.length} problème(s) :\n - ${problems.join('\n - ')}\nÉCHEC.`); process.exit(1); }
console.log('OK : alerte d\'espace, perte et retour du GPS, jauges, reprise, sortie, résultat, affichage de nuit, avions du groupe, alertes parlées, batterie, plané, montagne et urgence vérifiés (position simulée).');
