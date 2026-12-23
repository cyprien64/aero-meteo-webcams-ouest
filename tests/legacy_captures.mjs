// Captures de l'ancien graphisme (LEGACY) : la refonte ne doit pas changer une seule image de l'ancien site.
// Usage : node tests/legacy_captures.mjs <dossier des images> ref=<site de référence> nom=<site>[?requête] …
//   Chaque site est photographié ; chaque série est comparée à la première (ref), image par image, au pixel près, sans tolérance. Échec (code 1) au moindre écart.
// 10 écrans × 1440 et 390 px × thèmes clair et sombre = 40 images. Écrans : carte (toutes les couches), formulaire, Météo des terrains, Données, Où voler ?,
//   fiche LFBP (analyse des pistes et rose du vent, puis frise TAF), coupe A → B de la carte, résultat Pau → Biarritz (résumé, puis coupe verticale de la route).
// Rendu figé : heure fixe, animations coupées, Open-Meteo « limite atteinte » (429), tout site extérieur coupé, fonds de carte unis.
// Les deux sites doivent avoir le même data/live (la CI copie celui de la branche dans la référence).
// Série nommée retour… : part du nouveau graphisme enregistré (aww.skin=redesign) ; avec ?skin=legacy, elle prouve le retour à l'ancien.
import { createServer } from 'node:http';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { deflateSync, inflateSync } from 'node:zlib';

const [OUT, ...SITES] = process.argv.slice(2);
if (!OUT || SITES.length < 1) { console.error('usage : node tests/legacy_captures.mjs <dossier> ref=<site> nom=<site>[?requête] …'); process.exit(2); }
const NOW = new Date('2026-12-19T08:00:00Z');   // heure figée (Date seulement : les minuteries tournent)
const FLIGHT = { dep: 'LFBP', arr: 'LFBZ', ft: 2500, m1: 75, m2: 70, m3: 0, fuel: 80, reg: 'F-HAFF', time: '2026-12-19T10:00:00.000Z' };
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.png': 'image/png', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json', '.woff2': 'font/woff2' };
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mN89+5dPQAJYgPd1JYZ0gAAAABJRU5ErkJggg==', 'base64');
const ALL_LAYERS = Object.fromEntries(['metar', 'apt', 'camAero', 'cam', 'obs', 'wind', 'radar', 'vig', 'foudre', 'notam', 'supaip', 'asp', 'siv', 'zones', 'rtba', 'vfr'].map((k) => [k, true]));   // même liste que browser_test.mjs
// relief simulé (même tuile que browser_test.mjs) : Terrarium unie à 150 m, pour que les coupes verticales existent
const crc32 = (b) => { let c = ~0; for (const x of b) { c ^= x; for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xEDB88320 & -(c & 1)); } return ~c >>> 0; };
console.assert(crc32(Buffer.from('IEND')) === 0xAE426082, 'crc32');
const solid = (rgb) => { const ch = (t, d) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const c = Buffer.alloc(4); c.writeUInt32BE(crc32(Buffer.concat([Buffer.from(t), d])) >>> 0); return Buffer.concat([l, Buffer.from(t), d, c]); };
  const hdr = Buffer.alloc(13); hdr.writeUInt32BE(256, 0); hdr.writeUInt32BE(256, 4); hdr.set([8, 2, 0, 0, 0], 8);
  const row = Buffer.concat([Buffer.from([0]), Buffer.from(Array(256).fill(rgb).flat())]);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), ch('IHDR', hdr), ch('IDAT', deflateSync(Buffer.concat(Array(256).fill(row)))), ch('IEND', Buffer.alloc(0))]); };
const TILE = solid([128, 150, 0]);
// écart entre deux captures PNG (8 bits, RVB ou RVBA, comme celles de Chromium) : nombre de pixels différents et plus grand écart d'une couleur
function pixDiff(a, b) {
  const read = (png) => { let i = 8, w, h, ct; const idat = [];
    while (i < png.length) { const l = png.readUInt32BE(i), t = png.toString('ascii', i + 4, i + 8), d = png.subarray(i + 8, i + 8 + l);
      if (t === 'IHDR') { w = d.readUInt32BE(0); h = d.readUInt32BE(4); ct = d[9]; } else if (t === 'IDAT') idat.push(d); i += 12 + l; }
    const bpp = ct === 6 ? 4 : 3, st = w * bpp, raw = inflateSync(Buffer.concat(idat)), out = Buffer.alloc(h * st);
    for (let y = 0; y < h; y++) { const f = raw[y * (st + 1)], src = y * (st + 1) + 1, o = y * st;
      for (let x = 0; x < st; x++) { const A = x >= bpp ? out[o + x - bpp] : 0, B = y ? out[o - st + x] : 0, C = x >= bpp && y ? out[o - st + x - bpp] : 0, p = A + B - C;
        const pr = f === 1 ? A : f === 2 ? B : f === 3 ? (A + B) >> 1 : f === 4 ? (Math.abs(p - A) <= Math.abs(p - B) && Math.abs(p - A) <= Math.abs(p - C) ? A : Math.abs(p - B) <= Math.abs(p - C) ? B : C) : 0;
        out[o + x] = (raw[src + x] + pr) & 255; } }
    return { w, h, bpp, out }; };
  const P = read(a), Q = read(b); if (P.w !== Q.w || P.h !== Q.h) return { n: Infinity, max: 255 };
  let n = 0, max = 0;
  for (let k = 0; k < P.w * P.h; k++) { let d = 0; for (let c = 0; c < 3; c++) d = Math.max(d, Math.abs(P.out[k * P.bpp + c] - Q.out[k * Q.bpp + c])); if (d) { n++; max = Math.max(max, d); } }
  return { n, max };
}
console.assert(JSON.stringify(pixDiff(solid([1, 2, 3]), solid([1, 2, 5]))) === '{"n":65536,"max":2}' && pixDiff(TILE, TILE).n === 0, 'pixDiff');
const SCENES = 10;
const b64 = (s) => Buffer.from(s, 'utf8').toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
// « nom=dossier?requête » → { name, dir, query }
const parseSite = (a) => { const m = /^([\w-]+)=([^?]+)(\?.*)?$/.exec(a); return m && { name: m[1], dir: m[2], query: m[3] || '' }; };
console.assert(JSON.stringify(parseSite('head=_site?skin=legacy')) === '{"name":"head","dir":"_site","query":"?skin=legacy"}' && parseSite('ref=../ref/_site').query === '' && parseSite('x') === null, 'parseSite');
// ajoute la requête de la série à une adresse qui en a peut-être déjà une
const withQuery = (url, q) => (q ? url.replace(/^([^?#]*)(\?[^#]*)?/, (_, p, e) => p + (e ? e + '&' + q.slice(1) : q)) : url);
console.assert(withQuery('map.html', '?skin=legacy') === 'map.html?skin=legacy' && withQuery('map.html?p=1#vol=x', '?skin=legacy') === 'map.html?p=1&skin=legacy#vol=x' && withQuery('map.html', '') === 'map.html', 'withQuery');

let pw;
try { pw = await import('playwright'); } catch { pw = await import('playwright-core'); }
// CHROMIUM_PATH : Chromium à utiliser (local) ; CHROMIUM_ARGS : options de lancement (essais de rendu stable en CI)
const browser = await pw.chromium.launch({ ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}), args: (process.env.CHROMIUM_ARGS || '').split(/\s+/).filter(Boolean) });
if (process.env.CHROMIUM_ARGS) console.log(`options de Chromium : ${process.env.CHROMIUM_ARGS}`);

async function shoot(site, port) {
  const server = createServer(async (req, res) => {
    const p = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^(\.\.[/\\])+/, '');
    // data/live du dépôt (sans collecte) : pas d'escale ; déduite des VAC (QFU, pistes, revêtement) pour que l'analyse des pistes s'affiche
    if (p === '/data/live/escale_idx.json') try { await readFile(join(site.dir, p)); } catch { try { const v = JSON.parse(await readFile(join(site.dir, 'data/live/vac.json'), 'utf8')); for (const e of Object.values(v.data)) e.escale = { qfu: e.qfu, rwy: e.rwy, surface: e.surface }; res.writeHead(200, { 'Content-Type': TYPES['.json'] }); res.end(JSON.stringify(v)); return; } catch { /* pas de VAC non plus : 404 */ } }
    try { const b = await readFile(join(site.dir, p.endsWith('/') ? p + 'index.html' : p)); res.writeHead(200, { 'Content-Type': TYPES[extname(p)] || 'application/octet-stream' }); res.end(b); } catch { res.writeHead(404); res.end(); }
  }).listen(port);
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, serviceWorkers: 'block', locale: 'fr-FR', timezoneId: 'Europe/Paris', reducedMotion: 'reduce' });
  ctx.setDefaultTimeout(5000);
  await ctx.route((u) => !u.href.startsWith(`http://localhost:${port}/`), (r) => (/open-meteo\.com/.test(r.request().url())
    ? r.fulfill({ status: 429, contentType: 'application/json', body: '{"error":true,"reason":"Daily API request limit exceeded (test)"}' })
    : /elevation-tiles-prod/.test(r.request().url()) ? r.fulfill({ status: 200, contentType: 'image/png', body: TILE })
    : r.request().resourceType() === 'image' ? r.fulfill({ status: 200, contentType: 'image/png', body: PNG }) : r.abort()));
  // série dont le nom commence par « retour » : le nouveau graphisme était enregistré (aww.skin), ?skin=legacy doit ramener l'ancien à l'identique
  await ctx.addInitScript(([back, layers]) => { try { localStorage.setItem('aww.layers', JSON.stringify(layers)); localStorage.setItem('aww.tourDone', '1'); localStorage.setItem('aww.newsSeen', '9999'); localStorage.setItem('aww.theme', 'dark'); if (back && !sessionStorage.getItem('aww.t')) { sessionStorage.setItem('aww.t', '1'); localStorage.setItem('aww.skin', 'redesign'); } } catch { /* stockage refusé */ } }, [site.name.startsWith('retour'), ALL_LAYERS]);
  // traits SVG sans lissage et coupe sans coins arrondis, sur tous les sites : le lissage des diagonales (pointillés de la coupe, jusqu'à 431 px, 10/255 sous ubuntu)
  // et celui des 4 coins arrondis du cadre .cut-svg (8 px, 10/255) varient d'une série à l'autre ;
  // la comparaison reste exacte et un changement de couleur d'une unité sur ces traits est toujours vu
  await ctx.addInitScript(() => document.addEventListener('DOMContentLoaded', () => { const st = document.createElement('style'); st.textContent = 'svg * { shape-rendering: crispEdges !important; } svg { border-radius: 0 !important; }'; document.head.append(st); }));
  const errs = [], shots = {};
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errs.push(e.message));
  await page.clock.setFixedTime(NOW);
  const url = (u) => `http://localhost:${port}/${withQuery(u, site.query)}`;
  const settle = (ms = 1200) => page.waitForTimeout(ms);
  // image stable : deux captures identiques de suite (la carte et les flous finissent de se dessiner)
  const stable = async () => { let prev = await page.screenshot({ animations: 'disabled', caret: 'hide' }); for (let i = 0; i < 8; i++) { await settle(400); const cur = await page.screenshot({ animations: 'disabled', caret: 'hide' }); if (cur.equals(prev)) return cur; prev = cur; } throw new Error('image instable'); };
  // clic par script : en 390 px ou sous un panneau, le bouton peut être recouvert (page.click attendrait sans fin)
  const press = (sel) => page.evaluate((s) => { const b = document.querySelector(s); if (!b) throw new Error(`${s} absent`); b.click(); }, sel);
  const closeDetail = async () => { if (await page.locator('#detail').isVisible()) { await press('#detail-close'); await settle(500); } };
  // fait défiler jusqu'à l'élément montré par l'écran ; absent = échec (l'écran ne prouverait plus rien)
  const show = (sel) => page.evaluate((s) => { const e = typeof s === 'string' ? document.querySelector(s) : [...document.querySelectorAll(s[0])].find((x) => x.textContent.includes(s[1])); if (!e) throw new Error(`${s} absent`); e.scrollIntoView({ block: 'center' }); }, sel);
  // 4 images d'un écran : 1440 puis 390 px, sombre puis clair ; on revient à 1440 px sombre. sel : élément à montrer (après chaque changement de taille)
  async function four(name, sel) {
    for (const [w, h] of [[1440, 900], [390, 844]]) {
      await page.setViewportSize({ width: w, height: h });
      if (sel) { await settle(500); await show(sel); }
      for (const th of ['dark', 'light']) {
        // passage par l'autre thème : force un nouveau dessin du texte (sinon la 1re image garde le lissage du premier affichage, variable d'un lancement à l'autre)
        for (const t of [th === 'dark' ? 'light' : 'dark', th]) { await page.evaluate((x) => { document.documentElement.dataset.theme = x; document.dispatchEvent(new Event('aww-theme')); }, t); await settle(250); }
        await settle(700);
        shots[`${name}-${w}-${th}`] = await stable();
      }
    }
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.evaluate(() => { document.documentElement.dataset.theme = 'dark'; document.dispatchEvent(new Event('aww-theme')); });
    await settle(700);
  }
  const step = async (name, fn, sel) => { try { await fn(); await four(name, sel); } catch (e) { errs.push(`${name} : ${e.message.split('\n')[0]}`); } };
  await page.goto(url('map.html')); await settle(8000);
  await step('carte', closeDetail);
  await step('formulaire', async () => { await press('#btn-prep'); await page.waitForSelector('#pf-formwrap', { timeout: 20000 }); await settle(1500); });
  await step('terrains', async () => { await closeDetail(); await press('#btn-dash'); await settle(2500); });
  await step('donnees', async () => { await closeDetail(); await press('#btn-state'); await settle(2500); });
  await step('ouvoler', async () => { await closeDetail(); await press('#q-where'); await settle(4000); });
  // la recherche pose un repère pulsant 10 s (map.js, minuterie que l'heure figée n'arrête pas) : on attend qu'il apparaisse puis qu'il parte (même s'il arrive en retard), sinon il est sur certaines images et pas sur d'autres (vu par l'Audit)
  await step('fiche-pistes', async () => { await closeDetail(); await page.fill('#search', 'pau'); await page.keyboard.press('Enter'); await page.waitForSelector('.hi-pulse', { state: 'attached', timeout: 15000 }); await page.waitForSelector('.hi-pulse', { state: 'detached', timeout: 20000 }); await settle(1500); }, '.rwy-an');
  await step('fiche-taf', async () => {}, '.taf-bar');
  await step('coupe-carte', async () => {
    await closeDetail(); await press('#btn-cut');
    await page.evaluate(() => { const m = window.AWW.map; m.fire('click', { latlng: L.latLng(43.38, -0.42) }); m.fire('click', { latlng: L.latLng(43.47, -1.52) }); });   // LFBP → LFBZ
    await page.waitForSelector('.cut-svg'); await settle(2500);
  }, '.cut-svg');
  await step('resultat', async () => {
    await page.goto(url(`map.html?p=1#vol=${b64(JSON.stringify(FLIGHT))}`));
    await page.waitForSelector('[role=tab][data-tab=res]', { timeout: 240000 }); await settle(3000);
  });
  await step('resultat-coupe', async () => { await press('[role=tab][data-tab=route]'); await settle(2500); }, ['h4', 'Coupe verticale de la route']);
  await ctx.close(); server.close();
  return { shots, errs };
}

const runs = [];
for (const [i, a] of SITES.entries()) {
  const site = parseSite(a); if (!site) { console.error(`site illisible : ${a}`); process.exit(2); }
  const t0 = Date.now(), r = await shoot(site, 8820 + i);
  await mkdir(join(OUT, site.name), { recursive: true });
  for (const [k, b] of Object.entries(r.shots)) await writeFile(join(OUT, site.name, `${k}.png`), b);
  console.log(`${site.name}${site.query} : ${Object.keys(r.shots).length} images en ${Math.round((Date.now() - t0) / 1000)} s${r.errs.length ? ` · ${r.errs.length} erreur(s) : ${r.errs.slice(0, 3).join(' | ')}` : ''}`);
  runs.push({ site, ...r });
}
await browser.close();
const [ref, ...others] = runs, bad = [];
if (Object.keys(ref.shots).length !== SCENES * 4) bad.push(`référence incomplète (${Object.keys(ref.shots).length}/${SCENES * 4} images)`);
// comparaison exacte ; l'écart mesuré (pixels, plus grand écart de couleur) n'est qu'une indication pour le diagnostic.
// Une série qui photographie le même site que ref (ex. main2) dit si le rendu lui-même est stable : un écart y vient du navigateur, pas du graphisme.
for (const o of others) {
  const same = o.site.dir === ref.site.dir && o.site.query === ref.site.query;
  for (const k of Object.keys(ref.shots)) {
    if (o.shots[k] && o.shots[k].equals(ref.shots[k])) continue;
    const d = o.shots[k] ? pixDiff(o.shots[k], ref.shots[k]) : null;
    bad.push(`${o.site.name}${o.site.query} : ${k}${d ? ` (${d.n} px, écart max ${d.max}/255)` : ' (absente)'}${same ? ' ← même site que ref : RENDU INSTABLE' : ''}`);
  }
}
for (const r of runs) r.errs.forEach((e) => bad.push(`${r.site.name}${r.site.query} : erreur JS ${e}`));
console.log(bad.length ? `ÉCHEC : ancien graphisme modifié ou incomplet\n- ${bad.join('\n- ')}` : `OK : ${others.length} série(s) identique(s) à la référence, ${SCENES * 4} images chacune`);
process.exit(bad.length ? 1 : 0);
