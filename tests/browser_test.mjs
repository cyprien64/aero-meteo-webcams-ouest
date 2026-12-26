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

  // nouvelle carte (redesign/carte.js) : état des zones écrit, prévision terrain par terrain, fermeture et horaires en haut de la fiche. NOTAM, TAF et modèle fabriqués ici
  if (SKIN === 'redesign') try {
    const c = await ctx.newPage(), T = Date.now(), iso = (h) => new Date(T + h * 36e5).toISOString(), jj = (h) => iso(h).slice(8, 10) + iso(h).slice(11, 13), json = (o) => (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(o) });
    const n = 30, vars = ['wind_speed_10m', 'wind_direction_10m', 'wind_gusts_10m', 'precipitation'], serie = [12, 240, 25, 0].map((v) => Array(n).fill(v));
    await c.route(/live\/notam(_idx|_ad)?\.json/, json({ generated: iso(0), fir: [], fir_count: 0, partial: true, ok: ['LFBP', 'LFBT'], ad: { LFBP: [{ ref: 'A1234/26', q: 'MRLC', e: 'RWY 13/31 CLSD', from: iso(-2), to: iso(5) }] } }));
    await c.route(/live\/taf\.json/, json({ generated: iso(0), data: [{ icaoId: 'LFBP', issueTime: iso(-1), validTimeFrom: Math.floor(T / 1000) - 3600, validTimeTo: Math.floor(T / 1000) + 9e4, rawTAF: `TAF LFBP ${jj(-1)}00Z ${jj(-1)}/${jj(23)} 24010KT 9999 -RA BKN020` }] }));
    await c.route(/adwx\.json/, json({ generated: iso(0), start: `${iso(-2).slice(0, 13)}:00`, vars, data: { LFBP: serie, LFBT: serie } }));
    await c.route(/live\/sigmet\.json/, json({ generated: iso(0), data: [{ fir: 'LFBB', hz: 'TURB', q: 'SEV', base: 0, top: 6000, from: Math.floor(T / 1000) - 3600, to: Math.floor(T / 1000) + 7200, polys: [[[43, -1], [44, -1], [44, 0], [43, 0]]], raw: '' }] }));
    await c.goto(mapUrl('p=2')); for (let i = 0; i < 40 && !await c.evaluate(() => !!(window.AWW_marques && window.AWW.AIR && window.AWW.NOTAM.generated)); i++) await c.waitForTimeout(250);
    const r = await c.evaluate(async () => {
      const A = window.AWW, w = (n) => new Promise((ok) => setTimeout(ok, n)), q = (s) => document.querySelector(s), out = [], txt = (s) => [...document.querySelectorAll(s)].map((e) => e.textContent).join(' | ');
      A.map.setView([43.6, -.6], 9, { animate: false }); await w(1200);
      const z = txt('.z-nom'); if (!/à vérifier/.test(z)) out.push(`aucun état de zone écrit : ${z}`); if (/inactive/i.test(z)) out.push('zone dite « inactive »');
      if (q('.z-nom') && [...document.querySelectorAll('.z-nom span')].some((e) => parseFloat(getComputedStyle(e).fontSize) < 11)) out.push('état de zone sous 11 px');
      let nus = 0; A.layers.zones.eachLayer((l) => { const k = l.options.zone; if (k && k.type !== 'P' && !l.options.dashArray) nus++; }); if (nus) out.push(`${nus} zone(s) R / D en trait plein sans créneau`);
      A.map.setView([43.38, -.42], 10, { animate: false }); q('.aww-reglette [data-h="1"]').click(); await w(2500);
      const f = [...document.querySelectorAll('.aww-tl')].find((e) => e.dataset.i === 'LFBP' && /prévu/.test(e.textContent)); if (!f || !/240°/.test(f.textContent) || !/25/.test(f.textContent) || !/pluie \(TAF\)/.test(f.textContent)) out.push(`prévision LFBP : ${f ? f.textContent : 'absente'}`);
      const t = [...document.querySelectorAll('.aww-tl')].find((e) => e.dataset.i === 'LFBT' && /TAF/.test(e.textContent)); if (!t || t.dataset.cat || !/pas de TAF/.test(t.textContent)) out.push(`terrain sans TAF : ${t ? `${t.dataset.cat} ${t.textContent}` : 'absent'}`);
      if (A.map.hasLayer(A.layers.radar)) out.push('radar affiché dans le futur');
      const sg = () => { let n = 0; A.map.eachLayer((l) => { if (l.options && l.options.className === 's-sigmet') n++; }); return n; }; if (sg() !== 1) out.push(`${sg()} SIGMET dessiné(s) à +1 h, 1 attendu`); q('.aww-reglette [data-h="3"]').click(); await w(400); if (sg()) out.push('SIGMET périmé encore dessiné à +3 h');
      const vg = q('input[data-layer="vig"]'); q('.aww-reglette [data-h="0"]').click(); await w(400); if (sg() !== 1) out.push('SIGMET absent à « Maintenant »'); vg.click(); await w(300); if (sg()) out.push('SIGMET resté sans la couche Vigilance'); vg.click();
      const cb = q('input[data-layer="radar"]'); if (cb.checked) cb.click(); q('.aww-reglette [data-h="-1"]').click(); await w(300); if (!cb.checked) out.push('« −1 h » n\'ouvre pas le radar');
      q('.aww-reglette [data-h="0"]').click(); await w(300); if (cb.checked) out.push('radar resté coché après « −1 h »'); if ([...document.querySelectorAll('.aww-tl')].some((e) => /prévu/.test(e.textContent))) out.push('prévision restée affichée à « Maintenant »');
      await A.loadEscaleFull().catch(() => {}); const v = A.vacOf('LFBP'); if (v) v.infos = 'Location :1 -\nVoir NOTAM\nATS :2 -'; A.showAerodrome('LFBP', false); await w(800);
      const e = q('.f-etat'); if (!e || !/Piste fermée \(NOTAM A1234\/26\)/.test(e.textContent) || !e.querySelector('[data-lv="2"]')) out.push(`fiche LFBP : ${e ? e.textContent : 'absente'}`); if (v && e && !/Horaires du service non lus/.test(e.textContent)) out.push('horaires non lus passés sous silence');
      A.showAerodrome('LFBZ', false); await w(500); if (!/NOTAM de ce terrain non collectés/.test(q('.f-etat').textContent)) out.push('terrain sans NOTAM collectés : non signalé');
      const vol = document.createElement('div'); vol.id = 'inflight'; vol.className = 'glass'; document.body.append(vol); const cs = getComputedStyle(vol); if (cs.color !== 'rgb(255, 255, 255)' || cs.backgroundColor !== 'rgb(14, 23, 56)') out.push(`mode en vol illisible : ${cs.color} sur ${cs.backgroundColor}`); vol.remove();
      return out;
    });
    r.forEach((x) => say(`nouvelle carte : ${x}`));
  } catch (e) { say(`nouvelle carte : ${e.message.split('\n')[0]}`); }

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
    if (SKIN === 'redesign') {   // écran Résultat (redesign/resultat.js) : rien de bloquant derrière un appui, sur grand écran et sur téléphone
      for (const [w, h] of [[1440, 900], [390, 844]]) {
        await prep.setViewportSize({ width: w, height: h }); await prep.waitForTimeout(700);
        const e = await prep.evaluate(() => {
          const out = [], q = (s) => document.querySelector(s), vu = (x) => !!x && x.getClientRects().length > 0, V = window.AWW.prep.verdict(window.AWW_LASTTRIP[0]), v = q('.r-verdict'), b = q('#detail-body');
          if (!document.body.classList.contains('aww-resultat') || !vu(v)) return ['écran Résultat absent'];
          if (v.querySelector('h2').textContent !== q('#pf-out > .verdict .vd-txt > b').textContent) out.push('verdict différent de celui du calcul');
          const li = [...v.querySelectorAll('li.r-non')].filter(vu).map((x) => x.textContent); V.all.slice(0, V.red).forEach((x) => { if (!li.includes(x)) out.push(`raison bloquante non visible : ${x}`); });
          const tout = [...v.querySelectorAll('li')].map((x) => x.textContent); V.all.forEach((x) => { if (!tout.includes(x)) out.push(`raison absente : ${x}`); });
          if ([...document.querySelectorAll('.r-case')].filter(vu).length !== 6) out.push('6 cases attendues');
          if (!vu(q('.r-dessin svg'))) out.push('frise absente'); else if ([...document.querySelectorAll('.r-dessin text')].some((t) => parseFloat(getComputedStyle(t).fontSize) < 11)) out.push('frise : texte sous 11 px');
          [...document.querySelectorAll('.r-actions button, #detail-close, #pf-edit, .r-alertes')].filter(vu).forEach((x) => { const r = x.getBoundingClientRect(); if (r.height < 44 || r.left < 0 || r.right > innerWidth) out.push(`bouton « ${x.textContent} » trop petit ou hors de l'écran`); });
          if (b.scrollWidth > b.clientWidth + 1) out.push(`déborde en largeur : ${b.scrollWidth} px pour ${b.clientWidth}`);
          const T = window.AWW_LASTTRIP[0], bl = T.optAlt ? T.optAlt.plan.filter((c) => c.hard.length).length : 0;   // frise : branche sans altitude possible = tronçon rouge avec ✕, jamais « marginal »
          if (bl && !/bloquant/.test(q('.r-dessin svg').getAttribute('aria-label'))) out.push('frise : tronçon bloquant non marqué');
          if (vu(q('#aww-nav')) !== innerWidth > 700) out.push('barre des rubriques : visible sur grand écran, remplacée par la barre d\'action sur téléphone');
          return out;
        });
        e.forEach((x) => say(`écran Résultat ${w} px : ${x}`));
      }
      { const v = await prep.evaluate(async () => { const b = document.querySelector('.r-plus [data-a="veille"]'); if (!b) return 'bouton absent'; b.click(); for (let i = 0; i < 40 && !b.nextElementSibling.textContent; i++) await new Promise((r) => setTimeout(r, 100)); return b.nextElementSibling.textContent && !window.AWW.prep.store.get('veille', null) ? '' : `« ${b.nextElementSibling.textContent} »`; }); if (v) say(`« Me prévenir, même site fermé » sans autorisation : ${v}`); }
      // écran « Je pars » (redesign/depart.js) : la préparation d'il y a 2 h avait un NOTAM de moins et un autre TAF ; copies de l'appareil contrôlées une par une
      for (const [w, h] of [[1440, 900], [390, 844]]) {
        await prep.setViewportSize({ width: w, height: h });
        const e = await prep.evaluate(async () => {
          const out = [], q = (s) => document.querySelector(s), wait = (n) => new Promise((r) => setTimeout(r, n)), S = window.AWW.prep.store, all = S.get('snaps', {}), k = Object.keys(all)[0], now = all[k][all[k].length - 1];
          all[k] = [{ ...now, at: Date.now() - 2 * 36e5, alerts: now.alerts.slice(1), tafs: { ...now.tafs, LFBZ: 'TAF LFBZ ancien' } }]; S.set('snaps', all);
          (window.AWW_LASTTRIP[0].dataAt || {}).calc = 1; const avant = window.AWW_LASTTRIP; q('.r-actions [data-a="depart"]').click();
          for (let i = 0; i < 240 && !q('#aww-depart .d-avis'); i++) await wait(250); const D = q('#aww-depart'); if (!D || !q('.d-avis')) return ['écran « Je pars » absent'];
          if (window.AWW_LASTTRIP === avant) out.push('pas de recalcul au départ'); if (q('.d-avis').dataset.lv === '0' || /Rien de bloquant/.test(q('.d-avis').textContent)) out.push('« Rien de bloquant » alors que la météo simulée est en panne');
          if (!/Depuis ta préparation du/.test(D.textContent) || !D.textContent.includes('Nouvelle alerte')) out.push('nouvelle alerte non dite'); if (window.AWW.tafs.LFBZ && !/TAF LFBZ modifié/.test(D.textContent)) out.push('TAF modifié non dit');
          await wait(600); const L = [...D.querySelectorAll('.d-copies li')]; if (L.length !== 5) out.push(`${L.length} lignes « sans réseau », 5 attendues`);
          const ok = (t) => { const x = [...D.querySelectorAll('.d-copies li')].find((y) => y.textContent.includes(t)); return x && x.dataset.ok === '1'; }; if (ok('Carte OACI') || ok('Briefing PDF') || ok('Le site')) out.push('copie absente dite « gardée »');
          if (window.caches && window.isSecureContext) { const c = await caches.open('aww-tiles'); for (const u of window.AWW.prep.offlineTiles(window.AWW_LASTTRIP)) await c.put(u, new Response('x')); await wait(5000); if (!ok('Carte OACI')) out.push('carte gardée non reconnue'); await caches.delete('aww-tiles'); }
          if (D.scrollWidth > D.clientWidth + 1) out.push(`déborde en largeur, ${D.scrollWidth} px`); D.querySelectorAll('button').forEach((x) => { const r = x.getBoundingClientRect(); if (r.height < 44 || r.left < 0 || r.right > innerWidth) out.push(`bouton « ${x.textContent} » trop petit ou hors de l'écran`); });
          document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })); if (q('#aww-depart') || q('#detail').hidden) out.push('Échap doit fermer « Je pars » et garder le résultat'); return out;
        });
        e.forEach((x) => say(`écran « Je pars » ${w} px : ${x}`));
      }
      await prep.setViewportSize({ width: 1440, height: 900 }); await prep.click('#detail-close'); await prep.waitForTimeout(1500);
      const c = await prep.evaluate(() => {   // retour à la carte : étiquettes de terrain hors de la route, vigilance jaune discrète, puis retour au résultat par Préparer
        const { map, layers } = window.AWW, o = map.getContainer().getBoundingClientRect(), out = [], P = window.AWW_LASTTRIP[0].pts.map((p) => map.latLngToContainerPoint(p));
        const R = [...document.querySelectorAll('.aww-avec .aww-tl')].map((x) => [x.dataset.i, x.getBoundingClientRect()]);
        for (let k = 1; k < P.length; k++) for (let j = 0; j <= 200; j++) { const x = o.left + P[k - 1].x + (P[k].x - P[k - 1].x) * j / 200, y = o.top + P[k - 1].y + (P[k].y - P[k - 1].y) * j / 200;
          R.forEach(([i, r]) => { if (x > r.left && x < r.right && y > r.top && y < r.bottom && !out.includes(`étiquette ${i} sur la route`)) out.push(`étiquette ${i} sur la route`); }); }
        layers.vig.eachLayer((g) => g.eachLayer && g.eachLayer((l) => { const jaune = l.options.color === '#ffd60a'; if (jaune ? l.options.fillOpacity > .05 : l.options.fillOpacity < .3) out.push(`vigilance ${l.options.color} : remplissage ${l.options.fillOpacity}`); }));
        document.querySelector('#aww-nav [data-rub=preparer]').click(); if (document.querySelector('#detail').hidden || !document.querySelector('#pf-out > .aww-r')) out.push('Préparer ne ramène pas au résultat');
        document.querySelector('#pf-edit').click(); const f = document.querySelector('#pf-formwrap'), rv = document.querySelector('.r-revoir'); if (f.hidden) out.push('Modifier n\'ouvre pas le formulaire'); else { rv.click(); if (!f.hidden) out.push('« Revenir au résultat » sans effet'); }
        return [...new Set(out)];
      });
      c.forEach((x) => say(`carte avec route : ${x}`));
      for (const [w, h] of [[1440, 900], [390, 844]]) {   // écran Préparer (redesign/preparer.js) : aucun champ perdu, « Calculer » toujours visible, rien ne déborde
        await prep.setViewportSize({ width: w, height: h }); await prep.waitForTimeout(400);
        const e = await prep.evaluate(async () => {
          const out = [], q = (s) => document.querySelector(s), vu = (x) => !!x && x.getClientRects().length > 0, b = q('#detail-body'), wait = (n) => new Promise((r) => setTimeout(r, n));
          q('#pf-edit').click(); await wait(300); if (!document.body.classList.contains('aww-preparer')) return ['écran Préparer absent'];
          ['dep', 'arr', 'alt', 'wps', 'time', 'reg', 'regime', 'ft', 'res', 'm1', 'm2', 'm3', 'm4', 'fuel', 'aux', 'cor', 'avoid', 'pil', 'immat', 'empty', 'exit', 'entry', 'stages', 'turn', 'refuel', 'stalts', 'legft', 'stload', 'fuelprice', 'local', 'ldur', 'lrad', 'rt', 'lic', 'med', 'nuit', 'wxres', 'share']
            .forEach((k) => { if (!q(`.p-carte #pf-${k}`)) out.push(`champ pf-${k} perdu`); });
          for (const n of [1, 2, 3]) {
            q(`.steps [data-step="${n}"]`).click(); await wait(200);
            const p = q(n === 2 ? '.p-suite' : '#pf-calc'), r = p.getBoundingClientRect(); if (!vu(p) || r.height < 44 || r.bottom > innerHeight || r.right > innerWidth) out.push(`étape ${n} : bouton principal hors de l'écran`);
            if (b.scrollWidth > b.clientWidth + 1) out.push(`étape ${n} : déborde en largeur, ${b.scrollWidth} px pour ${b.clientWidth}`);
            [...b.querySelectorAll('input:not([type=checkbox]), select')].filter(vu).forEach((x) => { if (parseFloat(getComputedStyle(x).fontSize) < 16) out.push(`${x.id} : champ sous 16 px`); });
          }
          q('#pf-m1').value = '149'; q('#pf-m2').value = '149'; q('#pf-m3').value = '240'; q('#pf-m3').dispatchEvent(new Event('input', { bubbles: true })); await wait(200);
          if (!/Au-dessus de la masse maxi/.test(q('.p-direct').textContent)) out.push('masse dépassée non signalée en direct');
          q('.steps [data-step="1"]').click(); const i = q('#pf-arr'), v = i.value; i.value = 'LFZX'; i.dispatchEvent(new Event('change', { bubbles: true })); await wait(200);
          if (!/Terrain inconnu/.test(q('.p-terrain[data-ad="arr"]').textContent)) out.push('terrain inconnu non signalé');
          i.value = v; i.dispatchEvent(new Event('change', { bubbles: true })); await wait(200); if (!/NM/.test(q('.p-dist').textContent)) out.push('distance directe absente');
          q('.p-ret').click(); await wait(200); if (!document.body.classList.contains('aww-resultat')) out.push('« ‹ Résultat » ne ramène pas au résultat');
          return out;
        });
        e.forEach((x) => say(`écran Préparer ${w} px : ${x}`));
      }
      for (const [w, h] of [[1440, 900], [390, 844]]) {   // écran Moi (redesign/moi.js) : rien ne déborde, une valeur absente est écrite, chaque enregistrement et chaque suppression touche la bonne donnée (pilote et vols inventés)
        await prep.setViewportSize({ width: w, height: h }); await prep.waitForTimeout(400);
        const e = await prep.evaluate(async () => {
          const out = [], q = (s) => document.querySelector(s), wait = (n) => new Promise((r) => setTimeout(r, n)), vu = (x) => x.getClientRects().length > 0, lit = (k, d) => JSON.parse(localStorage.getItem('aww.' + k) || d);
          const cles = ['prep2.pilots', 'prep2.form', 'prep2.hist', 'minima', 'theme', 'lastBackup'].map((k) => ['aww.' + k, localStorage.getItem('aww.' + k)]), ok = (c, t) => { if (!c) out.push(t); }, conf = window.AWW_confirm;
          const clic = async (s) => { const b = q(`#aww-moi ${s}`); if (!b) { out.push(`bouton absent : ${s}`); return; } b.click(); await wait(150); }, tx = (k) => q(`#aww-moi [data-c=${k}]`).textContent;
          const taille = (t) => { const S = q('#aww-moi'); ok(S.scrollWidth <= S.clientWidth + 1, `${t} : déborde en largeur, ${S.scrollWidth} px`);
            [...S.querySelectorAll('*')].filter((x) => vu(x) && !x.children.length && x.textContent.trim()).forEach((x) => ok(parseFloat(getComputedStyle(x).fontSize) >= 11, `${t} : texte sous 11 px « ${x.textContent.slice(0, 20)} »`));
            [...S.querySelectorAll('button, summary, input:not([type=checkbox])')].filter(vu).forEach((x) => ok(x.getBoundingClientRect().height >= 43.5, `${t} : cible sous 44 px « ${(x.textContent || x.name).slice(0, 20)} »`)); };
          try {
            cles.forEach(([k]) => localStorage.removeItem(k));
            q('#aww-nav [data-rub=moi]').click(); for (let i = 0; i < 40 && (q('#aww-moi') || { hidden: true }).hidden; i++) await wait(250);
            if (!q('#i-corps > *')) return ['écran absent'];
            taille('vide'); ok(/Aucune sauvegarde/.test(tx('alerte')), 'absence de sauvegarde non signalée'); ok((tx('profil').match(/non indiqu/g) || []).length === 4 && /non vérifiée : carnet vide/.test(tx('profil')), 'profil vide : valeurs absentes non écrites'); ok((tx('mins').match(/non réglé/g) || []).length === 4, 'minimums vides non écrits');
            await clic('[data-a=profil]'); taille('saisie'); const f = q('#aww-moi form'); f.nom.value = 'Pilote Exemple'; f.med.value = '2020-01-31'; f.requestSubmit(); await wait(150);
            ok((lit('prep2.pilots', '{}')['Pilote Exemple'] || {}).med === '2020-01-31' && lit('prep2.form', '{}').pil === 'Pilote Exemple', 'profil non enregistré'); ok(/expirée depuis le 31\/01\/2020/.test(tx('profil')), 'certificat médical expiré non signalé');
            await clic('[data-a=carnet]'); const c = q('#aww-moi form'); c.n.value = '2'; c.requestSubmit(); await wait(150); ok(/2 atterrissages[^.]*3 requis/.test(tx('profil')), 'carnet : 2 atterrissages non comptés ou manque non dit');
            await clic('[data-a=profil]'); const g = q('#aww-moi form'); g.nom.value = 'Autre Exemple'; g.requestSubmit(); await wait(150); const P = lit('prep2.pilots', '{}'); ok(Object.keys(P).join() === 'Autre Exemple' && (P['Autre Exemple'].log || []).length === 1, 'profil renommé : carnet perdu');
            await clic('[data-a=mins]'); const m = q('#aww-moi form'); m.ceil.value = '1500'; m.requestSubmit(); await wait(150); ok(lit('minima', '{}').ceil === 1500 && lit('minima', '{}').xw === '', 'minimums non enregistrés');
            localStorage.setItem('aww.prep2.hist', JSON.stringify([1, 2, 3].map((id) => ({ id, at: Date.now(), title: `LFBP → LFB${'ZTD'[id - 1]}`, reg: 'F-TEST', dep: new Date().toISOString(), form: {}, files: ['a.pdf'] })))); await clic('[data-a=theme][data-id=""]');
            ok(localStorage.getItem('aww.theme') === null, 'thème Auto : un choix reste enregistré');
            window.AWW_confirm = async () => false; await clic('[data-a=oter][data-id="2"]'); ok(lit('prep2.hist', '[]').length === 3, 'préparation supprimée malgré « Annuler »');
            window.AWW_confirm = async () => true; await clic('[data-a=oter][data-id="2"]'); await wait(200); ok(lit('prep2.hist', '[]').map((x) => x.id).join() === '1,3', 'suppression : mauvaise préparation retirée'); taille('rempli');
          } finally { window.AWW_confirm = conf; cles.forEach(([k, v]) => { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, v); }); window.AWW_theme.set(window.AWW_theme.choix()); }
          q('#aww-nav [data-rub=preparer]').click(); await wait(300); ok(q('#aww-moi').hidden && document.body.classList.contains('aww-resultat'), '« Préparer » ne ramène pas au résultat');
          return [...new Set(out)];
        });
        e.forEach((x) => say(`écran Moi ${w} px : ${x}`));
      }
      for (const [w, h] of [[1440, 900], [390, 844]]) {   // écran Météo (redesign/meteo.js) : quatre onglets, rien ne déborde, une donnée absente ou ancienne est écrite et perd sa couleur
        await prep.setViewportSize({ width: w, height: h }); await prep.waitForTimeout(400);
        const e = await prep.evaluate(async () => {
          const A = window.AWW, out = [], q = (s) => document.querySelector(s), wait = (n) => new Promise((r) => setTimeout(r, n)), vu = (x) => x.getClientRects().length > 0, tx = () => q('#m-corps').textContent;
          const avant = { favs: localStorage.getItem('aww.favs'), m: ['LFBP', 'LFBZ', 'LFBT'].map((i) => [i, A.metars[i]]) }, sec = Date.now() / 1000;
          const M = (i, min, cat, x = {}) => { A.metars[i] = { rawOb: `${i} 24015KT CAVOK 10/08 Q1020`, obsTime: sec - min * 60, wdir: 240, wspd: 15, visib: '6+', clouds: [], temp: 10, dewp: 8, altim: 1020, fltCat: cat, ...x }; };
          localStorage.setItem('aww.favs', '["LFBP","LFBZ","LFBT"]'); M('LFBP', 10, 'IFR', { wgst: 28 }); M('LFBZ', 200, 'VFR'); delete A.metars.LFBT;
          q('#aww-nav [data-rub=meteo]').click(); for (let i = 0; i < 40 && !q('#m-corps > *'); i++) await wait(250);
          if (!q('#m-corps > *')) return ['écran absent'];
          for (const o of ['terrains', 'webcams', 'radar', 'comparer']) {
            q(`#aww-meteo [data-o=${o}]`).click(); await wait(o === 'radar' ? 1500 : 300); const S = q('#aww-meteo');
            if (S.scrollWidth > S.clientWidth + 1) out.push(`${o} : déborde en largeur, ${S.scrollWidth} px`);
            [...S.querySelectorAll('*')].filter((x) => vu(x) && !x.children.length && x.textContent.trim()).forEach((x) => { if (parseFloat(getComputedStyle(x).fontSize) < 11) out.push(`${o} : texte sous 11 px « ${x.textContent.slice(0, 20)} »`); });
            [...S.querySelectorAll('button, summary')].filter((x) => vu(x) && !x.closest('header')).forEach((x) => { if (x.getBoundingClientRect().height < 43.5) out.push(`${o} : cible sous 44 px « ${x.textContent.slice(0, 20)} »`); });
            if (o === 'terrains' || o === 'comparer') {
              if (!/ancien/.test(tx())) out.push(`${o} : METAR de 200 min non signalé`); if (!/pas de METAR/.test(tx())) out.push(`${o} : METAR absent non signalé`);
              if ([...S.querySelectorAll('#m-corps .aww-cat[data-cat]')].some((x) => x.dataset.cat !== 'IFR')) out.push(`${o} : catégorie en couleur pour un METAR ancien ou absent`);
            }
            if (o === 'webcams' && !/Heure des images|heures inconnues/.test(tx())) out.push('webcams : âge des images non dit');
            if (o === 'radar') { for (const t of ['LFBP en IFR', 'Radar indisponible', 'Éclairs : non disponible', 'SIGMET non dessinés ici']) if (!tx().includes(t)) out.push(`radar : « ${t} » absent`); if (!/LFBZ : METAR [^·]*· 3 h 20, ancien/.test(tx()) || !/LFBT : pas de METAR/.test(tx())) out.push('radar : favoris non vérifiés non listés'); if (!/[Vv]igilance (: non disponible|ancienne|orange|rouge)/.test(tx())) out.push('radar : état de la vigilance non dit'); }
          }
          q('#aww-nav [data-rub=preparer]').click(); await wait(300); if (!q('#aww-meteo').hidden || !document.body.classList.contains('aww-resultat')) out.push('« Préparer » ne ramène pas au résultat');
          if (avant.favs == null) localStorage.removeItem('aww.favs'); else localStorage.setItem('aww.favs', avant.favs); avant.m.forEach(([i, m]) => { if (m) A.metars[i] = m; else delete A.metars[i]; });
          return [...new Set(out)];
        });
        e.forEach((x) => say(`écran Météo ${w} px : ${x}`));
      }
      await prep.setViewportSize({ width: 1440, height: 900 });
      // écrans « Où voler ? » (redesign/ou.js) et « Aide » (redesign/aide.js), dans une page à part : météo simulée, puis prévision vide, puis état de la collecte illisible
      const ou = await ctx.newPage(), om = []; let vide = false; if (new Date().getUTCHours() >= 20) await ou.clock.setFixedTime(new Date().setUTCHours(12, 0, 0, 0));   // tard le soir, les arrivées de 23:30 à 24:00Z sont « non évaluées » (l'heure ronde est le lendemain) : même résultat à toute heure
      ou.on('pageerror', (e) => say(`écrans « Où voler ? » et « Aide » : ${e.message}`));
      await ou.route(/adwx\.json|status\.json/, (r) => r.abort());   // aucune prévision publiée : tout vient de la météo simulée
      await ou.route(/open-meteo\.com/, (r) => { const u = new URL(r.request().url()), q = u.searchParams, la = (q.get('latitude') || '').split(','); if (!/\/forecast/.test(u.pathname)) return r.abort(); om.push(la.length);
        const time = []; for (let x = Date.parse(q.get('start_date')); x < Date.parse(q.get('end_date')) + 864e5; x += 36e5) time.push(new Date(x).toISOString().slice(0, 16));
        const val = { temperature_2m: 12, dew_point_2m: 4, cloud_cover_low: 10, visibility: 24000, precipitation: 0, weather_code: 1, wind_gusts_10m: 14, wind_speed_10m: 9, wind_direction_10m: 270 };
        const h = { time, ...Object.fromEntries((q.get('hourly') || '').split(',').map((k) => [k, time.map(() => (vide ? null : val[k] ?? 0))])) };
        return r.fulfill({ status: 200, headers: { 'Access-Control-Allow-Origin': '*' }, contentType: 'application/json', body: JSON.stringify(la.map(() => ({ elevation: 150, hourly: h }))) }); });
      await ou.goto(mapUrl('p=1')); await ou.waitForSelector('#aww-nav [data-rub=aide]'); await ou.waitForTimeout(3000);
      const mesure = (sel) => ou.evaluate((s0) => { const S = document.querySelector(s0), out = [], vu = (x) => x.getClientRects().length > 0; if (S.scrollWidth > S.clientWidth + 1) out.push(`déborde en largeur, ${S.scrollWidth} px`);
        [...S.querySelectorAll('*')].filter((x) => vu(x) && !x.children.length && x.textContent.trim() && parseFloat(getComputedStyle(x).fontSize) < 11).forEach((x) => out.push(`texte sous 11 px « ${x.textContent.slice(0, 20)} »`));
        [...S.querySelectorAll('button, summary, input')].filter((x) => vu(x) && x.getBoundingClientRect().height < 43.5).forEach((x) => out.push(`cible sous 44 px « ${(x.textContent || x.id).slice(0, 20)} »`)); return [...new Set(out)]; }, sel);
      const liste = () => ou.evaluate(() => ({ v: [...document.querySelectorAll('#pf-out .o-t')].map((x) => x.dataset.v).join(''), t: (document.querySelector('#pf-out .aww-ou') || {}).textContent || '', pts: document.querySelectorAll('#map .o-pt').length }));
      for (const [w, h] of [[1440, 900], [390, 844]]) {
        await ou.setViewportSize({ width: w, height: h }); vide = false; om.length = 0;
        await ou.evaluate(() => document.querySelector('#q-where').click()); await ou.waitForSelector('#pf-out .aww-ou', { timeout: 30000 }).catch(() => say(`« Où voler ? » ${w} px : liste absente`)); await ou.waitForTimeout(600);
        let l = await liste(); if (!/^f+$/.test(l.v) || l.pts !== l.v.length + 1) say(`« Où voler ? » ${w} px : beau temps partout, verdicts « ${l.v} », ${l.pts} repères`);
        if (w === 1440 && (om.length !== 1 || om[0] > 80)) say(`« Où voler ? » : ${om.length} requête(s) météo de ${om.join()} points, 1 de 80 au plus attendue`);
        (await mesure('#pf-out')).forEach((x) => say(`« Où voler ? » ${w} px : ${x}`));
        // autre durée puis retour : les points déjà reçus ne sont pas redemandés (#83)
        if (w === 1440) { const change = async (m) => { const n0 = om.reduce((a, b) => a + b, 0); await ou.evaluate((k) => { document.querySelector('#pf-out .aww-ou').dataset.vieux = '1'; document.querySelector(`[data-where-min="${k}"]`).click(); }, m); await ou.waitForSelector('#pf-out .aww-ou:not([data-vieux])', { timeout: 30000 }); return om.reduce((a, b) => a + b, 0) - n0; };
          const n1 = await change(90), n2 = await change(60); if (n1 >= 80 || n2) say(`« Où voler ? » : ${n1} points redemandés à 90 min, ${n2} au retour à 60 min (moins de 80, puis 0 attendus)`); }
        vide = true; await ou.evaluate(() => { window.AWW.prepCalc.whereOublie(); document.querySelector('#pf-out .aww-ou').dataset.vieux = '1'; document.querySelector('[data-where-min="45"]').click(); }); await ou.waitForSelector('#pf-out .aww-ou:not([data-vieux])', { timeout: 30000 }).catch(() => say('« Où voler ? » : changer la durée ne relance pas')); l = await liste();
        await ou.waitForTimeout(700); const haut = await ou.evaluate(() => document.querySelector('#detail').scrollTop + document.querySelector('#detail-body').scrollTop); if (haut) say(`« Où voler ? » ${w} px : nouvelle recherche, haut du panneau coupé de ${haut} px`);
        if (!/^u+$/.test(l.v) || !/Aucun terrain évalué/.test(l.t)) say(`« Où voler ? » ${w} px : prévision vide, verdicts « ${l.v} » au lieu de « non évalué »`);
        await ou.evaluate(() => document.querySelector('#aww-nav [data-rub=carte]').click()); await ou.waitForTimeout(300); if ((await liste()).pts) say('« Où voler ? » : repères laissés sur la carte après fermeture');
        await ou.evaluate(() => document.querySelector('#aww-nav [data-rub=preparer]').click()); await ou.waitForTimeout(300); if (!(await ou.evaluate(() => document.body.classList.contains('aww-ou')))) say('« Où voler ? » : « Préparer » ne ramène pas à la liste');
        await ou.evaluate(() => document.querySelector('#aww-nav [data-rub=aide]').click()); await ou.waitForSelector('#aww-aide .a-ch', { timeout: 15000 }).catch(() => say(`Aide ${w} px : guide absent`)); await ou.waitForTimeout(800);
        const a = await ou.evaluate(async () => { const doc = new DOMParser().parseFromString(await (await fetch('redesign/guide.html')).text(), 'text/html'), ids = [...doc.querySelectorAll('main > h2[id]')].map((x) => x.id), lus = [...document.querySelectorAll('.a-ch')].map((x) => x.dataset.ch), z = (k) => document.querySelector(`#aww-aide [data-c=${k}]`).textContent;
          document.querySelectorAll('#aww-aide details').forEach((x) => { x.open = true; });
          return { manque: ids.filter((i) => lus.filter((k) => k === i).length !== 1), autres: [...document.querySelectorAll('#aww-aide h4')].some((x) => x.textContent === 'Autres'), etat: z('etat'), airac: /Cycle AIRAC en vigueurdu \d\d\/\d\d\/\d{4}/.test(z('etat')), liens: document.querySelectorAll('#aww-aide [data-c=liens] .a-rang').length, tous: document.querySelectorAll('#tools button').length }; });
        if (a.manque.length || a.autres) say(`Aide : chapitres du guide absents, en double ou non rangés : ${a.manque.join() || 'rubrique « Autres »'}`);
        if (!/inconnu, à vérifier/.test(a.etat) || /toutes les données sont bonnes|Fiabilité : bon/.test(a.etat) || !a.airac) say(`Aide ${w} px : état de la collecte illisible mal dit « ${a.etat.slice(0, 160)} »`);
        if (a.liens !== a.tous) say(`Aide : ${a.liens} liens sur ${a.tous}`);
        (await mesure('#aww-aide')).forEach((x) => say(`Aide ${w} px : ${x}`));
        await ou.evaluate(() => document.querySelector('#aww-nav [data-rub=carte]').click());
      }
      vide = false; await ou.evaluate(() => document.querySelector('#q-where').click()); await ou.waitForSelector('#pf-out .aww-ou:not([data-vieux]) [data-v="f"]', { timeout: 30000 }).catch(() => {});
      const go = await ou.evaluate(() => { const b = document.querySelector('#pf-out .o-t'), i = b && b.dataset.goto; if (b) b.click(); return [i, document.querySelector('#pf-arr').value]; }); if (!go[0] || go[0] !== go[1]) say(`« Où voler ? » : le terrain touché (${go[0]}) n'est pas l'arrivée (${go[1]})`);
      await ou.close();
    }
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
  // nouveau graphisme : lien « Revenir à l'ancien graphisme » visible ; un vrai clic ramène l'ancien, retenu sur l'appareil. Ancien graphisme : pas de lien.
  if (SKIN) {
    // un bouton (Safari Mac saute les liens à la touche Tab), atteint tôt au clavier, au-dessus de la page et posé sur aucun autre bouton ou lien, sur grand écran et sur téléphone
    await page.evaluate(() => { const d = document.querySelector('#detail'); if (d && !d.hidden) document.querySelector('#detail-close').click(); });
    // chargements différés terminés (vac.json, points VFR : 1,5 s après l'ouverture) avant de quitter la page : sinon WebKit écrit une fausse erreur « access control checks »
    const quiet = async () => { await page.waitForTimeout(2500); await page.waitForLoadState('networkidle').catch(() => {}); };
    const backAt = () => page.evaluate(() => { const a = document.querySelector('#skin-back'); if (!a) return null; const r = a.getBoundingClientRect(), x = (q) => !(q.right <= r.left || q.left >= r.right || q.bottom <= r.top || q.top >= r.bottom);
      const vis = !!(a.offsetWidth && a.offsetHeight) && a.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2));
      // recouvert = un appui à cet endroit irait à cet élément si le bouton n'était pas là (un repère déjà caché sous le panneau ne compte pas)
      a.style.visibility = 'hidden'; const hidden = (e) => { const q = e.getBoundingClientRect(), h = document.elementFromPoint((Math.max(q.left, r.left) + Math.min(q.right, r.right)) / 2, (Math.max(q.top, r.top) + Math.min(q.bottom, r.bottom)) / 2); return !!h && e.contains(h); };
      const over = [...document.querySelectorAll('button, a[href], input, select, [role=button]')].filter((e) => e !== a && e.offsetWidth && x(e.getBoundingClientRect()) && hidden(e)).map((e) => e.id || e.textContent.trim().slice(0, 20) || e.className);
      a.style.visibility = '';
      return { visible: vis, h: Math.round(r.height), over,
      }; });
    const back = await backAt();
    if (SKIN === 'redesign') {
      // fond « océan doux » calculé (redesign/relief.js) : tuiles calculées, temps par tuile (mesure WebKit en CI), tâche de fond ou repli
      // le test enregistre un autre fond (choix du visiteur, gardé) : passage au fond calculé pour la mesure, sans l'enregistrer
      await page.evaluate(() => { if (window.AWW.bases.relief) window.AWW.setBase('relief', true); });
      // la page interdit l'évaluation de texte (CSP script-src 'self') : waitForFunction y échoue, on relit les compteurs
      for (let k = 0; k < 40 && !await page.evaluate(() => { const s = window.AWW_reliefStats; return !!s && s.tiles + s.errors >= 8; }); k++) await page.waitForTimeout(500);
      const rs = await page.evaluate(() => window.AWW_reliefStats || null);
      // contour de la France sans la côte : frontière de l'est (passe près de Strasbourg) et Pyrénées, aucun point sur l'Atlantique ni la Manche
      const lb = await page.evaluate(() => { const c = window.AWW_landBorders && window.FRANCE && window.AWW_landBorders(window.FRANCE[0]); if (!c) return null;
        const all = c.flat(); return { n: all.length, est: c[0].some((p) => p[0] > 48.4 && p[0] < 48.7 && p[1] > 7.6), pyr: c[1].every((p) => p[0] < 43.4), mer: all.filter((p) => (p[1] < -1.8 && p[0] > 43.4) || (p[0] > 48.5 && p[1] < 2)).length }; });
      if (!lb || !lb.est || !lb.pyr || lb.mer) say(`contour de la France sans la côte : ${JSON.stringify(lb)}`);
      if (!rs || !rs.tiles) say(`fond « océan doux » : aucune tuile calculée (${JSON.stringify(rs)}) ${JSON.stringify(await page.evaluate(() => ({ canv: document.querySelectorAll('.relief-doux canvas').length, sel: document.querySelector('#basemap').value, sz: window.AWW.map.getSize(), z: window.AWW.map.getZoom(), url: location.search })))}`);
      else console.log(`${name} : fond calculé, ${rs.tiles} tuiles, ${(rs.ms / rs.tiles).toFixed(1)} ms de calcul par tuile (${rs.worker ? 'tâche de fond' : 'fil principal'}), attente ${(rs.wait / rs.tiles).toFixed(0)} ms téléchargement compris, ${rs.errors} erreur(s) sur ${rs.asked} demandées`);
      // repli : tuiles d'altitude en panne → retour au fond schéma, sans l'enregistrer (le fond choisi par le visiteur reste « oaci »)
      const v0 = await page.evaluate(() => { const m = window.AWW.map; return [m.getCenter().lat, m.getCenter().lng, m.getZoom()]; });
      await page.route(/elevation-tiles-prod/, (r) => r.fulfill({ status: 503, body: '' }));
      await page.evaluate(() => { window.AWW.map.setView([48.6, 7.7], 9, { animate: false }); });
      for (let k = 0; k < 20 && await page.evaluate(() => document.querySelector('#basemap').value) === 'relief'; k++) await page.waitForTimeout(500);
      const fb = await page.evaluate(() => ({ fond: document.querySelector('#basemap').value, garde: localStorage.getItem('aww.base') }));
      if (fb.fond !== 'schema' || fb.garde !== JSON.stringify('oaci')) say(`fond « océan doux » en panne : pas de repli sur le fond schéma (${JSON.stringify(fb)})`);
      await page.unroute(/elevation-tiles-prod/);
      await page.evaluate((v) => { window.AWW.map.setView([v[0], v[1]], v[2], { animate: false }); }, v0);
      // évaluations entre accolades : renvoyer l'objet carte à Node fait échouer Playwright (« object reference chain is too long »)
      // écran Carte (B3) : au zoom 8, aucun rond de regroupement (sauf SUP AIP, couche cochée exprès), symboles à lettre, étiquette du favori (LFBP) avec son vent, étiquettes qui ne se touchent pas et ne couvrent aucun symbole
      const carte = async (la) => { await page.evaluate((x) => { window.AWW.map.setView([x, -0.6], 8, { animate: false }); }, la); await page.waitForTimeout(1200);
        return page.evaluate(() => { const vu = (e) => getComputedStyle(e).visibility === 'visible' && e.getBoundingClientRect().width > 0, R = (e) => e.getBoundingClientRect(), hit = (a, b) => a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1;
          const tl = [...document.querySelectorAll('#map .aww-tl')].filter(vu), sym = [...document.querySelectorAll('#map .aww-sym')], fav = tl.find((e) => e.dataset.i === 'LFBP'), li = document.querySelector('.aww-terrains__liste button'), p = R(document.querySelector('#panel'));
          return { ronds: [...document.querySelectorAll('#map .clu b')].filter((b) => /webcam|observation|balise|terrain/.test(b.title)).length, tl: tl.length, fav: fav ? fav.textContent : '', lettres: sym.length > 0 && sym.every((e) => /^[VMIL?]$/.test(e.querySelector('text').textContent)),
            touche: tl.some((a, i) => tl.some((b, j) => j > i && hit(R(a), R(b))) || sym.some((b) => hit(R(a), R(b)))), chiffres: li ? li.querySelectorAll('.aww-nbs b').length : 0, ligne: !!li && R(li).bottom <= p.bottom,
            zones: document.querySelector('.aww-zones').open, zoneTxt: document.querySelector('.aww-zones summary').textContent }; }); };
      const carteOk = (w, c, max) => { if (c.ronds || !c.lettres || !/(kt|calme|non indiqué)/.test(c.fav) || c.tl > max || c.touche || c.chiffres !== 3 || !c.ligne || c.zones || !/^(Zones|État des zones)/.test(c.zoneTxt)) say(`écran Carte (${w}) : ${JSON.stringify(c)}`); };
      carteOk('grand écran', await carte(43.5), 12);
      await page.evaluate((v) => { window.AWW.map.setView([v[0], v[1]], v[2], { animate: false }); }, v0);
      if (back && back.visible) { await page.setViewportSize({ width: 390, height: 844 }); await page.waitForTimeout(800); const m = await backAt();
        carteOk('téléphone', await carte(42.6), 6);   // plus au sud : LFBP au-dessus de la feuille
        await page.evaluate((v) => { window.AWW.map.setView([v[0], v[1]], v[2], { animate: false }); }, v0); await page.setViewportSize({ width: 1280, height: 800 });
        [['grand écran', back, 24], ['téléphone', m, 40]].forEach(([w, v, hMin]) => { if (!v.visible) say(`retour (${w}) : bouton caché`); if (v.h < hMin) say(`retour (${w}) : bouton de ${v.h} px de haut, ${hMin} px au moins`); if (v.over.length) say(`retour (${w}) : bouton posé sur ${v.over.join(', ')}`); });
        // page qui vient de s'ouvrir : le premier appui sur Tab va au bouton
        await quiet(); await page.reload(); await page.waitForSelector('#skin-back', { timeout: 30000 }); await page.keyboard.press('Tab');
        if (!await page.evaluate(() => { const e = document.activeElement; return e && e.id === 'skin-back' && e.tagName === 'BUTTON'; })) say(`retour : le premier appui sur Tab atteint ${await page.evaluate(() => (document.activeElement || {}).id || 'autre chose')}, pas le bouton`); }
      if (!back || !back.visible) say('nouveau graphisme : bouton « Revenir à l\'ancien graphisme » absent ou caché');
      else {
        try {
          await quiet(); await Promise.all([page.waitForURL(/skin=legacy/), page.click('#skin-back')]); await page.waitForTimeout(1500);
          const r = await page.evaluate(() => ({ skin: document.documentElement.dataset.skin, stored: localStorage.getItem('aww.skin'), link: !!document.querySelector('#skin-back') }));
          if (r.skin !== 'legacy' || r.stored !== 'legacy' || r.link) say(`lien de retour : graphisme ${r.skin}, enregistré ${r.stored}, lien ${r.link ? 'encore là' : 'parti'} (attendu : legacy, legacy, parti)`);
        } catch (e) { say(`lien de retour : ${e.message.split('\n')[0]}`); }
      }
    } else if (back) say('ancien graphisme : lien de retour affiché à tort');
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
