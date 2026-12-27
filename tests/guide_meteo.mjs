// Météo simulée du guide : partagée par tests/guide_captures.mjs (images du guide en ligne) et tests/guide_tutos.mjs (vidéos et images des PDF).
// Horloge arrêtée au samedi 26/12/2026 10:00Z ; METAR, TAF et prévision décalés à cette heure, beau temps à Pau, Tarbes et Biarritz ; Open-Meteo jamais appelé : ses réponses sont fabriquées ici.
import { createServer } from 'node:http'; import { readFile } from 'node:fs/promises'; import { extname, join } from 'node:path';
export const H = 36e5, NOW = Date.parse('2026-12-26T10:00:00Z');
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
export const serveur = (SITE, port) => createServer(async (q, r) => {
  try { const p = decodeURIComponent(new URL(q.url, 'http://x').pathname); let b = await readFile(join(SITE, p)); const m = p.match(/live\/(\w+)\.json$/);
    if (m) { try { const j = JSON.parse(b); if (j.generated || j.run) b = JSON.stringify(decale(m[1], j)); } catch (e) { console.warn(p, e.message); } }
    r.writeHead(200, { 'Content-Type': TYPES[extname(p)] || 'application/octet-stream' }); r.end(b); } catch { r.writeHead(404); r.end(); }
}).listen(port);

// Open-Meteo simulé : beau temps, un peu de nuages l'après-midi ; vent selon l'altitude, petit écart d'un modèle à l'autre
function valeur(k, t, e) {
  const h = new Date(t).getUTCHours(), ete = Math.max(0, 1 - Math.abs(h - 14) / 8), P = (k.match(/_(\d+)hPa/) || [])[1], alt = P ? 145366 * (1 - (P / 1013.25) ** .190284) * .3048 : 0;
  if (/^geopotential/.test(k)) return Math.round(alt); if (/^wind_?speed|^wind_gusts/.test(k)) return Math.round((P ? 8 + alt / 250 : /180m/.test(k) ? 11 : /gusts/.test(k) ? 12 : 7) + e); if (/^wind_?direction/.test(k)) return (P ? 275 : 260) + 4 * e;
  if (/^temperature/.test(k)) return Math.round((P ? 9 - alt * .0062 : 5 + 7 * ete) * 10) / 10; if (/^dew/.test(k)) return P ? -4 - alt * .006 : 3; if (/humidity/.test(k)) return P ? 45 : 65;
  if (/^cloud_cover/.test(k)) return P ? (P > 800 && P < 880 ? 30 : 5) : 15; if (/cloud_base/.test(k)) return 1400; if (/visibility/.test(k)) return 24000; if (/^weather_code/.test(k)) return 1; if (/freezing/.test(k)) return 2400; if (/pressure_msl/.test(k)) return 1026; if (/surface_pressure/.test(k)) return 1005;
  return 0;
}
export function meteo(u) {
  const q = u.searchParams, L = q.get('latitude').split(','), un = (o) => JSON.stringify(L.length > 1 ? L.map(() => o) : o);
  if (/elevation/.test(u.pathname)) return null;
  const j = (k, d) => Date.parse(q.get(k) || new Date(NOW + d * 24 * H).toISOString().slice(0, 10)), time = []; for (let x = j('start_date', 0); x < j('end_date', +(q.get('forecast_days') || 3) - 1) + 24 * H; x += H) time.push(new Date(x).toISOString().slice(0, 16));
  const o = { elevation: 150, hourly: { time } }, mods = (q.get('models') || '').split(',').filter(Boolean);
  (q.get('hourly') || '').split(',').filter(Boolean).forEach((k) => { const s = (e) => time.map((t) => valeur(k, t + 'Z', e));
    if (/ensemble/.test(u.hostname)) { o.hourly[k] = s(0); for (let i = 1; i < 51; i++) o.hourly[`${k}_member${p2(i)}`] = s(i % 5 - 2); } else if (mods.length > 1) mods.forEach((m, i) => { o.hourly[`${k}_${m}`] = s(i - 1); }); else o.hourly[k] = s(0); });
  return un(o);
}
