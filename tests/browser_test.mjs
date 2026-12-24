// Test dans de vrais navigateurs (moteurs de Chrome et de Safari) avant la mise en ligne.
// Le site publié (_site) est servi en local ; Open-Meteo et tout site extérieur sont coupés (météo de secours, pas de fonds de carte).
// Cas joués : démarrage avec TOUTES les couches cochées (réglage enregistré d'un utilisateur), puis une préparation Pau → Biarritz.
// Échec (code 1) à la moindre erreur JavaScript, au bandeau « erreur au démarrage » ou si la carte / la préparation ne s'affichent pas.
// LIVE_PARTIAL=1 : data/live incomplet toléré (pull request sans collecte). Usage : node tests/browser_test.mjs <dossier du site> [port]   ·   BROWSERS=chromium,webkit (défaut) ou chrome (Chrome installé)
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { deflateSync } from 'node:zlib';
// CRC-32 des blocs PNG (zlib.crc32 n'existe qu'à partir de Node 20.15 / 22.2)
const crc32 = (b) => { let c = ~0; for (const x of b) { c ^= x; for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xEDB88320 & -(c & 1)); } return ~c >>> 0; };

const ROOT = process.argv[2] || '_site', PORT = +(process.argv[3] || 8790);
// SKIN=redesign|legacy : même test avec ?skin= (refonte #80) ; vérifie aussi que le graphisme demandé est posé et son CSS chargé
const SKIN = process.env.SKIN || '';
const mapUrl = (q = '') => `http://localhost:${PORT}/map.html${q || SKIN ? '?' + [q, SKIN && `skin=${SKIN}`].filter(Boolean).join('&') : ''}`;
console.assert(mapUrl() === `http://localhost:${PORT}/map.html${SKIN ? `?skin=${SKIN}` : ''}` && mapUrl('p=1').startsWith(`http://localhost:${PORT}/map.html?p=1`), 'mapUrl');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json', '.pdf': 'application/pdf', '.xlsx': 'application/octet-stream' };
const server = createServer(async (req, res) => {
  const p = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^(\.\.[/\\])+/, '');
  // page de l'app Claude et son pont : fabriqués dans claude-app/ (python3 claude-app/build.py), pas publiés sur le site
  const file = /^\/(site-app\.html|bridge\.js)$/.test(p) ? join('claude-app', p) : join(ROOT, p.endsWith('/') ? p + 'index.html' : p);
  try { const body = await readFile(file); res.writeHead(200, { 'Content-Type': TYPES[extname(p)] || 'application/octet-stream' }); res.end(body); }
  catch { res.writeHead(404); res.end(); }
}).listen(PORT);

let pw;
try { pw = await import('playwright'); } catch { pw = await import('playwright-core'); }
const ALL_LAYERS = Object.fromEntries(['metar', 'apt', 'camAero', 'cam', 'obs', 'wind', 'radar', 'vig', 'foudre', 'notam', 'supaip', 'asp', 'siv', 'zones', 'rtba', 'vfr'].map((k) => [k, true]));
// relief simulé : tuile Terrarium unie à 150 m, fabriquée ici (aucune requête extérieure), pour que la coupe verticale existe dans le test
console.assert(crc32(Buffer.from('IEND')) === 0xAE426082, 'crc32');   // CRC connu du bloc IEND
const TILE = (() => { const ch = (t, d) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const c = Buffer.alloc(4); c.writeUInt32BE(crc32(Buffer.concat([Buffer.from(t), d])) >>> 0); return Buffer.concat([l, Buffer.from(t), d, c]); };
  const hdr = Buffer.alloc(13); hdr.writeUInt32BE(256, 0); hdr.writeUInt32BE(256, 4); hdr.set([8, 2, 0, 0, 0], 8);
  const row = Buffer.concat([Buffer.from([0]), Buffer.from(Array(256).fill([128, 150, 0]).flat())]);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), ch('IHDR', hdr), ch('IDAT', deflateSync(Buffer.concat(Array(256).fill(row)))), ch('IEND', Buffer.alloc(0))]); })();
const b64 = (s) => Buffer.from(s, 'utf8').toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const problems = [];

async function run(name) {
  const browser = name === 'chrome' ? await pw.chromium.launch({ channel: 'chrome' }) : await pw[name].launch(process.env.CHROMIUM_PATH && name === 'chromium' ? { executablePath: process.env.CHROMIUM_PATH } : {});
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, serviceWorkers: 'block' });
  await ctx.addInitScript((layers) => { try { localStorage.setItem('aww.layers', JSON.stringify(layers)); localStorage.setItem('aww.base', JSON.stringify('oaci')); localStorage.setItem('aww.tourDone', '1'); } catch { /* stockage refusé */ } }, ALL_LAYERS);
  // Open-Meteo : « limite atteinte » (jamais de vraie requête) ; tout autre site extérieur : coupé
  await ctx.route((u) => !u.href.startsWith(`http://localhost:${PORT}/`), (r) => (/open-meteo\.com/.test(r.request().url())
    ? r.fulfill({ status: 429, contentType: 'application/json', body: '{"error":true,"reason":"Daily API request limit exceeded (test)"}' })
    : /elevation-tiles-prod/.test(r.request().url()) ? r.fulfill({ status: 200, contentType: 'image/png', body: TILE }) : r.abort()));
  // un onglet par étape, laissé ouvert jusqu'à la fin : quitter une page pendant un chargement différé de la carte (vac.json, points VFR : au repos ou 1,5 s après l'ouverture)
  // fait écrire à WebKit « Fetch API cannot load … due to access control checks », compté à tort comme une erreur JavaScript
  const errs = [];
  ctx.on('page', (p) => {
    p.on('pageerror', (e) => errs.push(`erreur JavaScript : ${e.message}`));
    p.on('console', (m) => { if (m.type() === 'error' && /Content Security Policy|Content-Security-Policy/i.test(m.text())) errs.push(`bloqué par la règle de sécurité (CSP) : ${m.text().slice(0, 160)}`); });
  });
  const say = (m) => problems.push(`[${name}] ${m}`);

  // 1. démarrage, toutes les couches cochées
  const page = await ctx.newPage();
  await page.goto(mapUrl());
  await page.waitForTimeout(6000);
  if (SKIN) { const sk = await page.evaluate(() => ({ skin: document.documentElement.dataset.skin, css: [...document.styleSheets].some((s) => /redesign\/skin\.css$/.test(s.href || '')), shell: !!document.querySelector('script[src="redesign/shell.js"]') }));
    if (sk.skin !== SKIN) say(`graphisme : html[data-skin]=${sk.skin}, attendu ${SKIN}`);
    if ((SKIN === 'redesign') !== sk.css || (SKIN === 'redesign') !== sk.shell) say(`graphisme ${SKIN} : redesign/skin.css ${sk.css ? 'chargé' : 'absent'}, redesign/shell.js ${sk.shell ? 'chargé' : 'absent'}`); }
  const st = await page.evaluate(() => { let poly = 0; try { window.AWW.map.eachLayer((l) => { if (l instanceof L.Polygon) poly++; }); } catch { poly = -1; } return { poly, alert: !!document.querySelector('[role=alert]'), log: (window.AWW_LOG && window.AWW_LOG.lines || []).filter((l) => /\[ERREUR\]/.test(l) && !/fetch|Load failed|NetworkError|network|http \d/i.test(l)) }; });   // sites extérieurs coupés par le test : échecs réseau attendus
  if (st.poly < 100) say(`carte : ${st.poly} zones dessinées (attendu > 100 : espaces aériens et zones)`);
  if (st.alert) say('bandeau « erreur au démarrage » affiché');
  st.log.filter((l) => !(process.env.LIVE_PARTIAL && /Error: 404 data\/live\/|\[ERREUR\] (Sources de données|Vigilance) /.test(l))).forEach((l) => say(`journal : ${l}`));   // LIVE_PARTIAL : test de pull request, sans collecte (data/live du dépôt, incomplet)

  // éclairs et radar : jamais d'image sans heure ni trop ancienne ; service en panne : rien de dessiné, et c'est écrit sur la carte
  const img = await ctx.newPage(), wms = []; let cap = null, pluie = null, tuile = true;
  const T5 = Math.floor(Date.now() / 3e5) * 3e5 - 6e5, h5 = new Date(T5).toISOString().slice(11, 16), xml = (ms) => `<Layer><Dimension name="time" default="${new Date(ms).toISOString().replace('.000', '')}" units="ISO8601" nearestValue="1">x</Dimension></Layer>`;
  await img.route(/view\.eumetsat\.int/, (r) => { const u = r.request().url(), cors = { 'Access-Control-Allow-Origin': '*' };
    if (/GetCapabilities/.test(u)) return cap == null ? r.fulfill({ status: 502, headers: cors, body: '' }) : r.fulfill({ status: 200, headers: cors, contentType: 'text/xml', body: cap });
    wms.push(u); return tuile ? r.fulfill({ status: 200, contentType: 'image/png', body: TILE }) : r.abort(); });
  await img.route(/rainviewer\.com/, (r) => (/weather-maps\.json/.test(r.request().url())
    ? r.fulfill({ status: 200, headers: { 'Access-Control-Allow-Origin': '*' }, contentType: 'application/json', body: JSON.stringify({ host: 'https://tilecache.rainviewer.com', radar: { past: pluie ? [{ time: pluie / 1000, path: '/v2/radar/x' }] : [] } }) }) : r.fulfill({ status: 200, contentType: 'image/png', body: TILE })));
  const voir = async (k) => { await img.evaluate((x) => { const c = document.querySelector(`input[data-layer="${x}"]`); if (c.checked) c.click(); c.click(); }, k); await img.waitForTimeout(1500);
    return img.evaluate(() => ({ txt: (document.querySelector('.img-etat') || {}).textContent || '', ecl: document.querySelectorAll('#map img[src*="eumetsat"]').length, rad: document.querySelectorAll('#map img[src*="tilecache.rainviewer"]').length, h: (document.querySelector('#radar-time') || {}).textContent })); };
  cap = xml(T5); pluie = T5; await img.goto(mapUrl('p=1')); await img.waitForTimeout(3000);
  let v = await voir('foudre');
  if (!v.ecl || !v.txt.includes(`image de ${h5} UTC`)) say(`éclairs : image ou heure absente (${v.ecl} tuiles, « ${v.txt} »)`);
  const sansHeure = wms.filter((u) => new URL(u).searchParams.get('time') !== new Date(T5).toISOString().replace('.000', '')).length; if (sansHeure) say(`éclairs : ${sansHeure} image(s) demandée(s) sans l'heure exacte`);
  v = await voir('radar'); if (!v.rad || v.h !== `${h5} UTC` || !v.txt.includes(`Radar : image de ${h5} UTC`)) say(`radar : image ou heure absente (${v.rad} tuiles, « ${v.h} »)`);
  // onglet endormi 3 h avec le radar ouvert, puis réveillé : l'ancienne pluie disparaît sans attendre le réseau, puis l'image du moment arrive. En pause : la boucle ne peut pas masquer un réveil oublié
  const h3 = new Date(T5 + 3 * 36e5).toISOString().slice(11, 16), etat = () => img.evaluate(() => ({ txt: (document.querySelector('.img-etat') || {}).textContent || '', rad: document.querySelectorAll('#map img[src*="tilecache.rainviewer"]').length }));
  const reveil = (h) => img.evaluate((n) => { const vrai = window.vraiNow = window.vraiNow || Date.now; Date.now = () => vrai() + n * 36e5; }, h);
  for (const pause of [true, false]) {
    pluie = T5; await reveil(0); if (pause) await img.evaluate(() => document.querySelector('#radar-play').click());
    v = await voir('radar'); if (!v.rad) say('radar, avant la veille : pas d\'image'); if (!pause) await img.evaluate(() => document.querySelector('#radar-play').click());
    await reveil(3); if (!pause) await img.waitForTimeout(1500); else { pluie = T5 + 3 * 36e5; await img.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); }   // boucle en marche : elle s'arrête seule, même sans l'événement
    if (!pause) { v = await etat(); if (v.rad || !/Radar non disponible, à vérifier/.test(v.txt)) say(`radar animé après 3 h de veille : ${v.rad} ancienne(s) tuile(s), « ${v.txt} »`); continue; }
    await img.waitForTimeout(1500); v = await etat(); if (!v.rad || !v.txt.includes(`Radar : image de ${h3} UTC`)) say(`radar au réveil : image du moment absente (${v.rad} tuiles, « ${v.txt} »)`);
    pluie = null; await reveil(6); const net = await img.evaluate(() => { document.dispatchEvent(new Event('visibilitychange')); return document.querySelectorAll('#map img[src*="tilecache.rainviewer"]').length; }); if (net) say(`radar au réveil : ${net} ancienne(s) tuile(s) laissée(s) en attendant le réseau`);
  }
  await reveil(0);
  // tuiles en panne : une autre heure, sinon le navigateur ressort les images déjà chargées
  for (const [cas, x, y] of [['trop ancienne', xml(T5 - 3 * 36e5), T5 - 3 * 36e5], ['sans heure', '<Layer></Layer>', null], ['service en panne', null, null], ['tuiles en panne', xml(T5 - 3e5), null]]) {
    cap = x; pluie = y; tuile = cas !== 'tuiles en panne';
    v = await voir('foudre'); if (v.ecl || !/Éclairs non disponibles, à vérifier/.test(v.txt)) say(`éclairs, ${cas} : ${v.ecl} tuiles dessinées, « ${v.txt} »`);
    v = await voir('radar'); if (v.rad || !/Radar non disponible, à vérifier/.test(v.txt)) say(`radar, ${cas} : ${v.rad} tuiles dessinées, « ${v.txt} »`);
  }
  await img.evaluate(() => ['foudre', 'radar'].forEach((k) => { const c = document.querySelector(`input[data-layer="${k}"]`); if (c.checked) c.click(); }));
  if (await img.evaluate(() => !!document.querySelector('.img-etat'))) say('éclairs et radar fermés : le message reste sur la carte');

  // 2. préparation Pau → Biarritz par lien partagé (départ dans 2 h)
  // recherche : « pau » classe LFBP en tête et Entrée ouvre sa fiche
  try {   // une erreur ici ne doit pas arrêter le reste du test navigateur
    await page.evaluate(() => { const d = document.querySelector('#detail'); if (d && !d.hidden) document.querySelector('#detail-close').click(); });   // une fiche ouverte cache le panneau de recherche
    await page.fill('#search', 'pau'); await page.keyboard.press('Enter'); await page.waitForTimeout(1500);
    const sr = await page.evaluate(() => { const d = document.querySelector('#detail'); return !d.hidden && /LFBP/.test(d.innerText.slice(0, 80)); });
    if (!sr) say('recherche « pau » + Entrée : la fiche LFBP ne s\'ouvre pas');
  } catch (e) { say(`recherche « pau » + Entrée : ${e.message.split('\n')[0]}`); }
  const t = new Date(Date.now() + 2 * 3600e3); t.setUTCMinutes(0, 0, 0);
  const prep = await ctx.newPage();
  await prep.goto(`${mapUrl('p=1')}#vol=${b64(JSON.stringify({ dep: 'LFBP', arr: 'LFBZ', ft: 2500, m1: 75, m2: 70, m3: 0, fuel: 80, time: t.toISOString() }))}`);
  const ok = await prep.waitForSelector('[role=tab][data-tab=res]', { timeout: 60000 }).then(() => true, () => false);
  if (!ok) say('préparation Pau → Biarritz : pas de résultat en 60 s');
  else {
    const r = await prep.evaluate(() => { const ids = [...document.querySelectorAll('[id]')].map((e) => e.id); return { legs: document.querySelectorAll('table.legs tr').length, txt: /Route LFBP\b[^\n]*LFBZ/i.test(document.body.innerText), dup: [...new Set(ids.filter((id, i) => ids.indexOf(id) !== i))] }; });
    if (r.legs < 2 || !r.txt) say(`préparation Pau → Biarritz incomplète (${r.legs} lignes de log de nav)`);
    if (r.dup.length) say(`identifiants en double (un bouton peut ne rien faire) : ${r.dup.join(', ')}`);   // un id en double : le clic est relié au premier élément, le second bouton ne fait rien
    // bouton « Profil » de la barre : montre le profil vertical du résultat ouvert (son onglet)
    prep.once('dialog', (dl) => dl.dismiss());   // sans relief : message, le résultat reste ouvert
    const pv = await prep.evaluate(() => { const b = document.getElementById('btn-prof'); if (!b) return 'sans bouton'; b.click(); const sv = document.querySelector('#detail [id^="pf-vp"]');
      if (!sv) return document.querySelector('#detail .tab[data-tab="res"]') ? 'pas de coupe verticale malgré le relief simulé' : 'le résultat a été remplacé';
      if (sv.closest('.tabp') && !sv.closest('.tabp').classList.contains('on')) return 'onglet du profil non ouvert';
      // coupe : calque masqué, altitude essayée (+ 1000 ft) redessinée avec son message
      const w = sv.closest('.vp-wrap'), c = w.querySelector('[data-vpl="asp"]'); if (!c) return 'coupe sans calques';
      c.click(); const hid = /\basp\b/.test(document.querySelector('#detail [id^="pf-vp"]').getAttribute('data-h') || ''); c.click();
      if (!hid) return 'calque « Espaces et zones » non masqué';
      const up = w.querySelector('[data-alt="500"]'); up.click(); up.click();
      return /^À \d+ ft : /.test(w.querySelector('p.meta[class]') && [...w.querySelectorAll('p.meta')].map((p) => p.textContent).find((t) => /^À \d+ ft : /.test(t)) || '') ? '' : 'altitude essayée sans message'; });
    if (pv) say(`bouton Profil : ${pv}`);
    // synthèse du briefing en 5 rubriques, et page « Sources et validités » du PDF (construit ici sans le télécharger)
    if (!/Synthèse du briefing[\s\S]*Dégradations[\s\S]*À vérifier/i.test(await prep.evaluate(() => (document.querySelector('#detail [data-tabp="res"]') || {}).textContent || ''))) say('résultat sans synthèse du briefing en 5 rubriques');
    const pdf = await prep.evaluate(async () => {
      for (const src of ['lib/pdf/jspdf.umd.min.js', 'lib/pdf/jspdf.plugin.autotable.min.js']) await new Promise((ok, ko) => { const e = document.createElement('script'); e.src = src; e.onload = ok; e.onerror = () => ko(new Error(src)); document.head.appendChild(e); });
      const buf = await Promise.race([window.AWW.prep.buildPdf(window.AWW_LASTTRIP[0], () => {}, { raw: true }), new Promise((_, ko) => setTimeout(() => ko(new Error('plus de 90 s')), 90000))]);
      return /SOURCES ET VALIDIT/.test(new TextDecoder('latin1').decode(buf)) ? '' : 'page « Sources et validités » absente';
    }).catch((e) => `erreur : ${e.message}`);
    if (pdf) say(`PDF du briefing : ${pdf}`);
    // briefing court : le choix s'ouvre ; chaque « BLOQUANT » du complet est sur sa première page (vol alourdi exprès, METAR retiré : « à vérifier ») ; moins de pages que le complet
    const court = await prep.evaluate(async () => {
      document.querySelector('#pf-pdf').click(); const d = document.querySelector('#pf-pdfchoix'), vals = d && [...d.querySelectorAll('button')].map((x) => x.value).join(); if (d) d.close('');
      if (vals !== 'pdf-court,pdf,') return `choix court / complet : ${vals}`;
      const P = window.AWW.prep, b0 = window.AWW_LASTTRIP[0], b = { ...b0, mb: { ...b0.mb, mass: 5000 }, depInfo: { ...b0.depInfo, m: null }, zones: [...b0.zones, { z: { id: 'R 999', name: 'ESSAI', type: 'R', lower: 'SFC', upper: '3000ft AMSL', poly: b0.pts }, d: 0, crossed: true, below: true, gap: 0, act: { st: 'activable', why: 'activation par NOTAM' } }] };
      const lire = async (o) => { const t = new TextDecoder('latin1').decode(await P.buildPdf(b, () => {}, { raw: true, ...o })); return t.split('endstream').slice(0, -1).map((p) => [...p.matchAll(/\(((?:\\.|[^\\)])*)\) Tj/g)].map((m) => m[1].replace(/\\(.)/g, '$1')).join(' ')); };
      const long = await lire({}), pages = await lire({ court: true }), nb = (t) => t.split('BLOQUANT : ').length - 1, V = P.verdict(b), plat = (t) => t.replace(/\s+/g, ' ');
      const n = nb(long.find((p) => /BRIEFING ROUTE/.test(p) && /BLOQUANT/.test(p)) || '');
      if (!V.red || n !== V.red || nb(pages[0]) !== n) return `bloquantes : verdict ${V.red}, complet ${n}, première page du court ${nb(pages[0])}`;
      const abs = V.all.slice(0, V.red).filter((r) => !plat(pages[0]).includes(plat(P.latin(r)))); if (abs.length) return `absent de la première page : ${abs.join(' | ')}`;
      if (!/emporter : pages \d+ . \d+/.test(pages[0])) return 'ligne « À emporter » absente';
      if (!/Zone R 999 ESSAI .*activable, . v.rifier/.test(pages[0])) return 'zone R activable traversée absente de la première page';
      if (!pages.some((p) => /METAR : . v.rifier/.test(p))) return 'METAR manquant non signalé';
      return pages.some((p) => /SOURCES ET VALIDIT/.test(p)) && pages.some((p) => /NOTAM ET SUP AIP/.test(p)) ? '' : 'page NOTAM ou sources absente';
    }).catch((e) => `erreur : ${e.message}`);
    if (court) say(`briefing court : ${court}`);
    // synthèse d'un voyage très chargé : aucun texte sous le bas de la page, et la dernière étape y est encore
    for (const cas of ['complet', 'court']) {
      const syn = await prep.evaluate((c) => {
        const P = window.AWW.prep, b0 = window.AWW_LASTTRIP[0], trip = Array.from({ length: 9 }, (_, i) => ({ ...b0, stage: i + 1, mb: { ...b0.mb, mass: 5000 }, depInfo: { ...b0.depInfo, m: null } }));
        const t = new TextDecoder('latin1').decode(P.tripOverviewPdf(trip, c === 'court' && trip.map(() => ({ de: 1, a: 2, n: 3, carte: true })))), y = [...t.matchAll(/([-\d.]+) Td\s*\(/g)].map((m) => +m[1]);
        if (y.length < 40) return `${y.length} lignes lues`;
        return y.some((v) => v < 15) ? `${y.filter((v) => v < 15).length} ligne(s) sous le bas de la page` : /tape 9 : /.test(t.slice(t.lastIndexOf('tape 8 : '))) ? '' : 'dernière étape absente';
      }, cas).catch((e) => `erreur : ${e.message}`);
      if (syn) say(`synthèse du voyage (${cas}) : ${syn}`);
    }
    // « Comparer les routes » sur la vraie route : les lignes ajoutées (vent dans l'axe, météo, alertes, NOTAM, SUP) s'affichent sans erreur
    const cr = await prep.evaluate(async () => {
      const b = document.querySelector('#detail [id^="pf-routes"]'); if (!b) return 'bouton absent'; b.click();
      for (let i = 0; i < 180; i++) { const h = [...document.querySelectorAll('#pf-out h4')].find((x) => /Comparaison des routes/.test(x.textContent));
        if (h) { const t = h.nextElementSibling ? h.nextElementSibling.textContent : ''; return /Préparée/.test(t) && /Vent moyen dans l'axe/.test(t) && /NOTAM en route/.test(t) && /SUP AIP/.test(t) ? '' : 'lignes manquantes'; }
        const pg = (document.getElementById('pf-prog') || {}).textContent || ''; if (/Error|undefined|is not|null/.test(pg)) return `erreur : ${pg}`;
        await new Promise((ok) => setTimeout(ok, 500)); }
      return 'pas de tableau en 90 s';
    });
    if (cr) say(`Comparer les routes : ${cr}`);
  }
  // 3. avion sans bras de levier ni enveloppe (Grob D-EPDH, données à compléter) : le centrage doit être dit « non calculé », jamais bon
  const grob = await ctx.newPage();
  await grob.goto(`${mapUrl('p=1')}#vol=${b64(JSON.stringify({ dep: 'LFBP', arr: 'LFBZ', ft: 2500, m1: 75, m2: 70, m3: 0, fuel: 80, reg: 'D-EPDH', time: t.toISOString() }))}`);
  if (!await grob.waitForSelector('[role=tab][data-tab=res]', { timeout: 60000 }).then(() => true, () => false)) say('préparation sans bras de levier (D-EPDH) : pas de résultat en 60 s');
  else {
    const c = await grob.evaluate(() => { const t = document.body.textContent, wi = document.querySelector('[id^=pf-wi]'); return { inconnu: /Centrage non calculé/.test(t), etSi: !!wi && /centrage non calculé/.test(wi.textContent), faux: /centrage [0-9.,]+ m ✅/.test(t) }; });
    if (!c.inconnu) say('avion sans bras de levier : « Centrage non calculé » absent');
    if (!c.etSi) say('avion sans bras de levier : la ligne « Et si… » ne dit pas « centrage non calculé »');
    if (c.faux) say('avion sans bras de levier : centrage affiché comme bon (✅)');
    // « Mes navs » : la nav choisie reste choisie ; « Supprimer » demande, « Annuler » garde tout, « OK » enlève celle-là seulement
    const nav = await grob.evaluate(async () => {
      const cle = 'aww.prep2.favs', q = (s) => document.querySelector(s), att = async (f) => { for (let i = 0; i < 40 && !f(); i++) await new Promise((ok) => setTimeout(ok, 100)); return f(); };
      const lire = () => JSON.parse(localStorage.getItem(cle) || '[]').map((x) => x.name).join();
      localStorage.setItem(cle, JSON.stringify(['A', 'B', 'C'].map((name) => ({ name, form: { dep: 'LFBP', arr: 'LFBT' } })))); q('#btn-prep').click();
      if (!await att(() => q('#pf-fav'))) return 'liste absente';
      q('#pf-fav').value = '1'; q('#pf-fav').dispatchEvent(new Event('change', { bubbles: true }));
      if (q('#pf-arr').value !== 'LFBT' || q('#pf-fav').value !== '1') return `nav B choisie, liste sur « ${q('#pf-fav').value} »`;
      const rep = async (mot) => { q('#pf-fav-del').click(); const d = await att(() => [...document.querySelectorAll('[role=dialog]')].find((x) => /Supprimer « B »/.test(x.textContent))); if (d) [...d.querySelectorAll('button')].find((x) => x.textContent === mot).click(); await new Promise((ok) => setTimeout(ok, 100)); return d ? lire() : 'pas de confirmation'; };
      const non = await rep('Annuler'), oui = non === 'A,B,C' ? await rep('OK') : ''; localStorage.removeItem(cle);
      return non === 'A,B,C' && oui === 'A,C' ? '' : `après Annuler : ${non} ; après OK : ${oui}`;
    }).catch((e) => `erreur : ${e.message}`);
    if (nav) say(`Mes navs : ${nav}`);
  }
  errs.forEach(say);
  console.log(`${name} : ${st.poly} zones, préparation ${ok ? 'affichée' : 'ABSENTE'}, ${errs.length} erreur(s) JavaScript`);
  await browser.close();
}

// app Claude (claude-app/site-app.html) : le site complet derrière le pont ; transport de test = fichiers locaux, Open-Meteo « limite atteinte »
async function runApp(name) {
  const browser = name === 'chrome' ? await pw.chromium.launch({ channel: 'chrome' }) : await pw[name === 'webkit' ? 'webkit' : 'chromium'].launch(process.env.CHROMIUM_PATH && name !== 'webkit' ? { executablePath: process.env.CHROMIUM_PATH } : {});
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, serviceWorkers: 'block' });
  await ctx.addInitScript((layers) => { window.AWW_APP_TEST = true; try { localStorage.setItem('aww.layers', JSON.stringify(layers)); localStorage.setItem('aww.tourDone', '1'); } catch { /* stockage refusé */ } }, ALL_LAYERS);
  await ctx.route((u) => !u.href.startsWith(`http://localhost:${PORT}/`), (r) => r.abort());
  const page = await ctx.newPage(), errs = [];
  page.on('pageerror', (e) => errs.push(`erreur JavaScript : ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error' && /Content Security Policy|Content-Security-Policy/i.test(m.text())) errs.push(`bloqué par la règle de sécurité (CSP) : ${m.text().slice(0, 160)}`); });
  const say = (m) => problems.push(`[app ${name}] ${m}`);
  const t = new Date(Date.now() + 2 * 3600e3); t.setUTCMinutes(0, 0, 0);
  await page.goto(`http://localhost:${PORT}/site-app.html#vol=${b64(JSON.stringify({ dep: 'LFBP', arr: 'LFBZ', ft: 2500, m1: 75, m2: 70, m3: 0, fuel: 80, time: t.toISOString() }))}`);
  await page.evaluate(() => {
    const SITE = 'https://cyprien64.github.io/aero-meteo-webcams-ouest/', enc = (s) => new TextEncoder().encode(s);
    window.AWW_APP.setTransport(({ url }) => new Promise((ok) => {
      if (/open-meteo\.com/.test(url)) return ok({ status: 429, type: 'application/json', bytes: enc('{"error":true,"reason":"Daily API request limit exceeded (test)"}') });
      if (!url.startsWith(SITE)) return ok({ status: 404, type: 'text/plain', bytes: enc('') });
      const x = new XMLHttpRequest(); x.open('GET', '/' + url.slice(SITE.length)); x.responseType = 'arraybuffer';   // XHR : ne repasse pas par le fetch du pont
      x.onload = () => ok({ status: x.status, type: x.getResponseHeader('Content-Type') || '', bytes: new Uint8Array(x.response) });
      x.onerror = () => ok({ status: 502, type: 'text/plain', bytes: enc('') }); x.send();
    }));
    document.getElementById('app-gate').hidden = true;
    return window.AWW_APP.startSite();
  });
  await page.waitForTimeout(6000);
  const st = await page.evaluate(() => { let poly = 0; try { window.AWW.map.eachLayer((l) => { if (l instanceof L.Polygon) poly++; }); } catch { poly = -1; } return { poly, alert: !!document.querySelector('[role=alert]') }; });
  if (st.poly < 100) say(`carte : ${st.poly} zones dessinées (attendu > 100)`);
  if (st.alert) say('bandeau « erreur au démarrage » affiché');
  const ok = await page.waitForSelector('[role=tab][data-tab=res]', { timeout: 60000 }).then(() => true, () => false);
  if (!ok) say('préparation Pau → Biarritz : pas de résultat en 60 s');
  errs.forEach(say);
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });   // capture pour vérifier à l'œil (facultatif)
  console.log(`app ${name} : ${st.poly} zones, préparation ${ok ? 'affichée' : 'ABSENTE'}, ${errs.length} erreur(s) JavaScript`);
  await browser.close();
}

for (const b of (process.env.BROWSERS || 'chromium,webkit').split(',')) {
  try { await run(b.trim()); } catch (e) { problems.push(`[${b}] le test n'a pas pu tourner : ${e.message.split('\n')[0]}`); }
}
// l'app Claude pour Mac tourne sur le moteur de Chrome
{ const b = (process.env.BROWSERS || 'chromium').split(',')[0].trim();
  try { await runApp(b); } catch (e) { problems.push(`[app ${b}] le test n'a pas pu tourner : ${e.message.split('\n')[0]}`); } }
server.close();
if (problems.length) { console.log(`\n${problems.length} problème(s) :\n - ${problems.join('\n - ')}\nÉCHEC du test dans les navigateurs.`); process.exit(1); }
console.log('OK : le site démarre et prépare un vol sans erreur dans chaque navigateur.');
