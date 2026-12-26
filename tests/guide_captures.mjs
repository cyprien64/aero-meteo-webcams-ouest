// Captures du guide du nouveau graphisme (redesign/guide.html → redesign/guide/*.webp). Usage : node tests/guide_captures.mjs <dossier du site> <dossier des images> [nom,nom…]
// Vraies captures du site, météo fabriquée ici : horloge arrêtée au samedi 26/12/2026 10:00Z, METAR / TAF / prévision décalés à cette heure (Pau, Tarbes, Biarritz au beau temps), Open-Meteo simulé, images de webcam coupées.
// Chaque image porte « Météo simulée ». Les NOTAM, zones et cartes VAC restent ceux du dossier donné. Il faut Chromium (CHROMIUM_PATH), magick et cwebp.
import { createServer } from 'node:http'; import { readFile, mkdir, rm } from 'node:fs/promises'; import { execFileSync } from 'node:child_process'; import { extname, join } from 'node:path';
import pw from 'playwright-core';
const [, , SITE, OUT, SEUL] = process.argv, H = 36e5, NOW = Date.parse('2026-12-26T10:00:00Z');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.webp': 'image/webp', '.pdf': 'application/pdf' };
const p2 = (n) => String(n).padStart(2, '0'), jh = (ms, m = true) => { const d = new Date(ms); return p2(d.getUTCDate()) + p2(d.getUTCHours()) + (m ? p2(d.getUTCMinutes()) : ''); };

// METAR et TAF : mêmes messages, heures décalées d'un nombre entier d'heures
const BEAU = { LFBP: ['24006KT CAVOK 12/04 Q1026', '24006KT CAVOK'], LFBT: ['26007KT 9999 FEW040 11/03 Q1026', '26007KT 9999 FEW040'], LFBZ: ['29008KT 9999 SCT035 13/07 Q1027', '29008KT 9999 SCT035 TEMPO 2614/2618 BKN025'] };
function decale(nom, j) {
  const h = Math.floor((NOW - Date.parse(j.generated || j.run)) / H), d = h * H, iso = (s) => new Date(Date.parse(s) + d).toISOString();
  const jour = (dd, hh, mm) => { const g = new Date(j.generated || j.run), t = Date.UTC(g.getUTCFullYear(), g.getUTCMonth(), +dd, +hh, +(mm || 0)); return jh(t + d, mm != null); };
  if (nom === 'metar') for (const m of j.data) { m.obsTime += d / 1000; m.reportTime = iso(m.reportTime); m.rawOb = m.rawOb.replace(/\b(\d\d)(\d\d)(\d\d)Z/, (x, a, b, c) => jour(a, b, c) + 'Z');
    if (BEAU[m.icaoId]) { m.obsTime = NOW / 1000 - 1800; m.reportTime = new Date(NOW - 18e5).toISOString(); m.rawOb = `METAR ${m.icaoId} ${jh(m.obsTime * 1000)}Z ${BEAU[m.icaoId][0]}`; m.wdir = +BEAU[m.icaoId][0].slice(0, 3); m.wspd = +BEAU[m.icaoId][0].slice(3, 5); m.clouds = m.icaoId === 'LFBP' ? [{ cover: 'CAVOK', base: null }] : [{ cover: m.icaoId === 'LFBT' ? 'FEW' : 'SCT', base: m.icaoId === 'LFBT' ? 4000 : 3500 }]; [m.temp, m.dewp] = BEAU[m.icaoId][0].match(/(\d\d)\/(\d\d)/).slice(1).map(Number); m.altim = 1026; m.visib = '6+'; m.fltCat = 'VFR'; delete m.wxString; } }
  if (nom === 'taf') for (const t of j.data) { t.issueTime = iso(t.issueTime); t.validTimeFrom += d / 1000; t.validTimeTo += d / 1000; t.rawTAF = t.rawTAF.replace(/\b(\d\d)(\d\d)\/(\d\d)(\d\d)\b/g, (x, a, b, c, e) => `${jour(a, b)}/${jour(c, e)}`).replace(/\b(\d\d)(\d\d)(\d\d)Z/, (x, a, b, c) => jour(a, b, c) + 'Z').replace(/\bFM(\d\d)(\d\d)(\d\d)\b/g, (x, a, b, c) => 'FM' + jour(a, b, c));
    if (BEAU[t.icaoId]) { t.validTimeFrom = NOW / 1000 - H / 1000; t.validTimeTo = NOW / 1000 + 23 * H / 1000; t.issueTime = new Date(NOW - 1.5 * H).toISOString(); t.rawTAF = `TAF ${t.icaoId} ${jh(NOW - 1.5 * H)}Z ${jh(NOW - H, false)}/${jh(NOW + 23 * H, false)} ${BEAU[t.icaoId][1]}`; } }
  if (nom === 'adwx') { j.start = `${new Date(Date.parse(j.start + 'Z') + 48 * H).toISOString().slice(0, 16)}`; const v = j.vars, beau = { temperature_2m: 11, dew_point_2m: 3, cloud_cover_low: 10, visibility_hm: 240, precipitation: 0, weather_code: 1, wind_speed_10m: 7, wind_direction_10m: 260, wind_gusts_10m: 12, cape: 0 }; Object.keys(BEAU).forEach((k) => { if (j.data[k]) j.data[k] = j.data[k].map((s, i) => (beau[v[i]] == null ? s : s.map(() => beau[v[i]]))); }); }
  if (nom === 'vigilance') j.deps = {};
  if (nom === 'status') Object.values(j.files).forEach((f) => { if (f.last_ok) f.last_ok = iso(f.last_ok); });
  for (const k of ['generated', 'run', 'prev_run']) if (j[k]) j[k] = iso(j[k]);
  return j;
}
const srv = createServer(async (q, r) => {
  try { const p = decodeURIComponent(new URL(q.url, 'http://x').pathname); let b = await readFile(join(SITE, p)); const m = p.match(/live\/(\w+)\.json$/);
    if (m) { try { const j = JSON.parse(b); if (j.generated || j.run) b = JSON.stringify(decale(m[1], j)); } catch (e) { console.warn(p, e.message); } }
    r.writeHead(200, { 'Content-Type': TYPES[extname(p)] || 'application/octet-stream' }); r.end(b); } catch { r.writeHead(404); r.end(); }
}).listen(8798);

// Open-Meteo simulé : beau temps, un peu de nuages l'après-midi ; vent selon l'altitude, petit écart d'un modèle à l'autre
function valeur(k, t, e) {
  const h = new Date(t).getUTCHours(), ete = Math.max(0, 1 - Math.abs(h - 14) / 8), P = (k.match(/_(\d+)hPa/) || [])[1], alt = P ? 145366 * (1 - (P / 1013.25) ** .190284) * .3048 : 0;
  if (/^geopotential/.test(k)) return Math.round(alt); if (/^wind_?speed|^wind_gusts/.test(k)) return Math.round((P ? 8 + alt / 250 : /180m/.test(k) ? 11 : /gusts/.test(k) ? 12 : 7) + e); if (/^wind_?direction/.test(k)) return (P ? 275 : 260) + 4 * e;
  if (/^temperature/.test(k)) return Math.round((P ? 9 - alt * .0062 : 5 + 7 * ete) * 10) / 10; if (/^dew/.test(k)) return P ? -4 - alt * .006 : 3; if (/humidity/.test(k)) return P ? 45 : 65;
  if (/^cloud_cover/.test(k)) return P ? (P > 800 && P < 880 ? 30 : 5) : 15; if (/cloud_base/.test(k)) return 1400; if (/visibility/.test(k)) return 24000; if (/^weather_code/.test(k)) return 1; if (/freezing/.test(k)) return 2400; if (/pressure_msl/.test(k)) return 1026; if (/surface_pressure/.test(k)) return 1005;
  return 0;
}
function meteo(u) {
  const q = u.searchParams, L = q.get('latitude').split(','), un = (o) => JSON.stringify(L.length > 1 ? L.map(() => o) : o);
  if (/elevation/.test(u.pathname)) return null;
  const j = (k, d) => Date.parse(q.get(k) || new Date(NOW + d * 24 * H).toISOString().slice(0, 10)), time = []; for (let x = j('start_date', 0); x < j('end_date', +(q.get('forecast_days') || 3) - 1) + 24 * H; x += H) time.push(new Date(x).toISOString().slice(0, 16));
  const o = { elevation: 150, hourly: { time } }, mods = (q.get('models') || '').split(',').filter(Boolean);
  (q.get('hourly') || '').split(',').filter(Boolean).forEach((k) => { const s = (e) => time.map((t) => valeur(k, t + 'Z', e));
    if (/ensemble/.test(u.hostname)) { o.hourly[k] = s(0); for (let i = 1; i < 51; i++) o.hourly[`${k}_member${p2(i)}`] = s(i % 5 - 2); } else if (mods.length > 1) mods.forEach((m, i) => { o.hourly[`${k}_${m}`] = s(i - 1); }); else o.hourly[k] = s(0); });
  return un(o);
}

const br = await pw.chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}), err = [];
await mkdir(OUT, { recursive: true });
let radar = null; try { radar = await (await fetch('https://api.rainviewer.com/public/weather-maps.json')).json(); } catch { console.warn('radar : pas d\'image'); }
async function ouvre(tel, hash = '') {
  const c = await br.newContext({ viewport: tel ? { width: 390, height: 844 } : { width: 1440, height: 900 }, deviceScaleFactor: tel ? 2 : 1.5, serviceWorkers: 'block', hasTouch: tel, locale: 'fr-FR', timezoneId: 'Europe/Paris', permissions: ['geolocation'], geolocation: { latitude: 43.40, longitude: -.75 } });
  await c.addInitScript(() => { const s = (k, v) => localStorage.getItem('aww.' + k) == null && localStorage.setItem('aww.' + k, JSON.stringify(v)); s('favs', ['LFBP', 'LFBT', 'LFBZ']); s('tourDone', 1); s('newsSeen', 9999); });
  const p = await c.newPage(); await p.clock.install({ time: NOW }); p.setDefaultTimeout(15000); p.on('pageerror', (e) => err.push(e.message));
  await p.route(/open-meteo\.com/, (r) => { const b = meteo(new URL(r.request().url())); return b ? r.fulfill({ status: 200, headers: { 'Access-Control-Allow-Origin': '*' }, contentType: 'application/json', body: b }) : r.fulfill({ status: 429, contentType: 'application/json', body: '{"error":true}' }); });
  if (radar) await p.route(/weather-maps\.json/, (r) => { const a = radar.radar.past, fin = NOW / 1000 - 300; r.fulfill({ status: 200, headers: { 'Access-Control-Allow-Origin': '*' }, contentType: 'application/json', body: JSON.stringify({ ...radar, radar: { past: a.map((x, i) => ({ ...x, time: fin - (a.length - 1 - i) * 600 })), nowcast: [] } }) }); });
  await p.goto(`http://localhost:8798/map.html?skin=redesign${hash ? '&p=1#vol=' + Buffer.from(JSON.stringify(hash)).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '') : ''}`);
  for (let i = 0; i < 80 && !await p.evaluate(() => !!(window.AWW && window.AWW_marques && window.AWW.AIR && Object.keys(window.AWW.metars).length)); i++) await p.waitForTimeout(250);
  p.att = (ms) => p.waitForTimeout(ms); p.js = (f, a) => p.evaluate(f, a);
  p.rub = async (r) => { await p.js((x) => document.querySelector(`#aww-nav [data-rub=${x}]`).click(), r); await p.att(1500); };
  p.vue = async (v, z) => { await p.js(([a, b]) => window.AWW.map.setView(a, b, { animate: false }), [v, z]); await p.att(3500); };
  p.prend = async (nom, sel, haut = 900) => {   // sel : cadre à garder ; sinon tout l'écran
    let clip; if (sel) { const l = p.locator(sel).first(); await l.scrollIntoViewIfNeeded(); await p.att(300); const b = await l.boundingBox(), V = p.viewportSize(); clip = { x: Math.max(0, b.x), y: Math.max(0, b.y), width: Math.min(b.width, V.width - Math.max(0, b.x)), height: Math.min(b.height, haut, V.height - Math.max(0, b.y)) }; }
    const png = join(OUT, nom + '.png'); await p.screenshot({ path: png, clip });
    execFileSync('magick', [png, '-resize', tel ? '520x' : '1100x>', '-gravity', 'southeast', '-background', '#1d2b3a', '-splice', '0x30', '-font', '/System/Library/Fonts/Supplemental/Arial.ttf', '-pointsize', '17', '-fill', '#ffffff', '-annotate', '+12+5', 'Météo simulée', png]);
    execFileSync('cwebp', ['-quiet', '-q', '74', png, '-o', join(OUT, nom + '.webp')]); await rm(png); console.log(nom);
  };
  p.fin = () => c.close(); return p;
}
const VOL = { dep: 'LFBP', arr: 'LFBZ', ft: 2500, m1: 75, m2: 70, m3: 0, fuel: 80, time: '2026-12-26T13:00:00.000Z' };
const clic = (p, sel) => p.js((q) => document.querySelector(q).click(), sel), coche = (p, k, on = true) => p.js(([x, o]) => { const c = document.querySelector(`input[data-layer=${x}]`); if (c.checked !== o) c.click(); }, [k, on]);
const resultat = async (tel, haut) => { const p = await ouvre(tel, VOL); if (haut) await p.setViewportSize({ width: 1440, height: haut }); await p.waitForSelector('[role=tab][data-tab=res]', { timeout: 60000 }); await p.att(5000); return p; };
const VUES = {
  async carte() { const p = await ouvre(false); await p.vue([43.4, -.6], 9); await p.prend('mac-carte'); await clic(p, '.aww-reglette [data-h="3"]'); await p.att(3000); await p.prend('mac-reglette'); await clic(p, '.aww-reglette [data-h="0"]'); await p.fill('#panel input[type=search], #search', 'pau'); await p.att(900); await p.prend('mac-recherche', '#panel', 420); await p.fin(); },
  async couches() { const p = await ouvre(false); await p.vue([46.6, 2.4], 6); await coche(p, 'radar'); await p.att(6000); await p.prend('mac-radar'); await coche(p, 'radar', false); await coche(p, 'zones'); await p.vue([43.7, -.5], 9); await p.prend('mac-zones'); await p.js(() => { const d = document.querySelector('input[data-layer=metar]').closest('details'); d.open = true; d.scrollIntoView({ block: 'start' }); }); await p.att(600); await p.prend('mac-couches', '#panel'); await p.fin(); },
  async outils() { const p = await ouvre(false); await p.vue([43.45, -.9], 9); await p.mouse.click(900, 500, { button: 'right' }); await p.att(2000); await p.prend('mac-clic-droit', '#detail'); await clic(p, '#detail-close'); await clic(p, '#btn-measure'); await p.att(800); await p.js(() => { for (const c of [[43.38, -.4186], [43.4684, -1.5233]]) window.AWW.map.fire('click', { latlng: window.L.latLng(c) }); }); await p.mouse.move(1200, 860); await p.att(4000); await p.prend('mac-mesurer'); await p.fin(); },
  async tel() { const p = await ouvre(true); await p.vue([43.4, -.6], 8); await p.prend('tel-carte'); await p.rub('meteo'); await p.prend('tel-meteo'); await p.js(async () => { document.querySelector('#aww-nav [data-rub=carte]').click(); await window.AWW.loadEscaleFull(); window.AWW.showAerodrome('LFBP', false); }); await p.att(2500); await p.prend('tel-fiche'); await p.fin(); },
  async fiche() { const p = await ouvre(false); await p.js(async () => { await window.AWW.loadEscaleFull(); window.AWW.showAerodrome('LFAQ', false); }); await p.att(2500); await p.prend('mac-fiche-etat', '#detail', 430); await p.js(() => window.AWW.showAerodrome('LFBP', false)); await p.att(2500); await p.prend('mac-fiche', '#detail'); await p.fin(); },
  async ecrans() { const p = await ouvre(false); await p.rub('meteo'); await p.waitForSelector('[data-o=radar]'); await p.prend('mac-meteo'); await clic(p, '[data-o=radar]'); await p.att(2500); await p.prend('mac-alertes'); await clic(p, '[data-o=comparer]'); await p.att(2000); await p.prend('mac-comparer'); await p.rub('moi'); await p.prend('mac-moi'); await p.rub('aide'); await p.prend('mac-aide'); await p.fin(); },
  async prep() { const p = await ouvre(false); await p.rub('preparer'); await p.waitForSelector('#pf-dep'); for (const [k, v] of [['#pf-dep', 'LFBP'], ['#pf-arr', 'LFBZ']]) { await p.fill(k, v); await p.press(k, 'Tab'); } await p.att(1500); await p.prend('mac-prep1', '#detail'); for (const n of [2, 3]) { await clic(p, `[data-step="${n}"]`); await p.att(900); await p.prend(`mac-prep${n}`, '#detail'); } await p.fin(); },
  async ou() { const p = await ouvre(false); await clic(p, '#q-where'); await p.waitForSelector('#pf-out .aww-ou'); await p.att(3000); await p.prend('mac-ou'); await p.fin(); },
  async resultat() { const p = await resultat(false); await p.prend('mac-resultat'); await clic(p, '[data-a=plus]'); await p.att(700); await p.prend('mac-plus', '#aww-r-plus'); await clic(p, '[data-a=plus]'); await clic(p, '#detail-close'); await p.att(3500); await p.prend('mac-route'); await p.fin(); },
  async onglets() { const p = await resultat(false, 1300); for (const t of ['res', 'wx', 'sec', 'route', 'ad', 'radio']) { await clic(p, `[role=tab][data-tab=${t}]`); await p.att(1200); await p.prend(`mac-onglet-${t}`, '.tabwrap', 760); } await p.fin(); },
  async resultattel() { const p = await resultat(true); await p.prend('tel-resultat'); await p.js(() => { let i = 0; Object.defineProperty(navigator, 'geolocation', { value: { clearWatch() {}, watchPosition: (ok) => setInterval(() => { i++; ok({ timestamp: Date.now(), coords: { latitude: 43.41 + i * 7e-5, longitude: -.8 - i * 65e-5, heading: 277, speed: 52.5, altitude: 774, accuracy: 8, altitudeAccuracy: 10 } }); }, 1000) } }); });
    await clic(p, '.r-haut [data-a=vol]'); await p.waitForSelector('#envol [data-a=route]'); await clic(p, '#envol [data-a=route]'); await p.att(6000); await p.prend('tel-vol'); await p.fin(); },
  async repeter() { const p = await resultat(true); await clic(p, '.r-haut [data-a=repeter]'); await p.waitForSelector('[data-va=blanc]'); await p.att(1200); await p.prend('tel-repeter'); await p.fin(); },
  async tuto() { const p = await ouvre(true); await p.rub('aide'); await p.waitForSelector('#aww-aide [data-a=tutos]'); await clic(p, '#aww-aide [data-a=tutos]'); await p.att(1500); await clic(p, '[data-tuto=vol]'); await p.att(1500); await clic(p, '[data-t=moi]'); await p.waitForSelector('#pf-dep'); await p.att(2500); await p.prend('tel-tuto'); await p.fin(); },
};
const noms = SEUL ? SEUL.split(',') : Object.keys(VUES);
while (noms.length) await Promise.all(noms.splice(0, 3).map((n) => VUES[n]().catch((e) => { console.log(`${n} : ÉCHEC ${e.message.split('\n')[0]}`); process.exitCode = 1; })));   // trois pages à la fois
console.log(`erreurs JavaScript : ${err.length} ${[...new Set(err)].slice(0, 5).join(' | ')}`);
await br.close(); srv.close();
