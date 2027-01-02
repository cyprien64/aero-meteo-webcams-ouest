// Le verdict sur des cas qui rassuraient à tort (audit de la v147) : brouillard du METAR, zones R à horaires, ZRT autour de minuit, piste trop courte, METAR périmé, NOTAM de fermeture.
// Usage : node tests/verdict_test.mjs [dossier du site] [port]. CHROMIUM_PATH ; CAS=<morceau de nom>. Aucun accès réseau : Open-Meteo répond 429, météo, NOTAM, SUP AIP et pistes fabriqués ; zones et espaces du site.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { deflateSync } from 'node:zlib';
import { extname, join, normalize } from 'node:path';
process.env.TZ = 'UTC';
const ROOT = process.argv[2] || '.', PORT = +(process.argv[3] || 8812), TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json', '.css': 'text/css', '.svg': 'image/svg+xml' };
const server = createServer(async (q, r) => { const p = normalize(decodeURIComponent(new URL(q.url, 'http://x').pathname)); try { const b = await readFile(join(ROOT, p)); r.writeHead(200, { 'Content-Type': TYPES[extname(p)] || 'application/octet-stream' }); r.end(b); } catch { r.writeHead(404); r.end(); } }).listen(PORT);
let pw; try { pw = await import('playwright'); } catch { pw = await import('playwright-core'); }
const H = 36e5, problems = [], lis = async (f) => JSON.parse(await readFile(join(ROOT, 'data/live', f), 'utf8')), VAC = await lis('vac.json'), ZONES = await lis('zones.json');
// R 42 PAU telle que publiée (AIP ENR 5.1) : toujours là, même si le fichier du dépôt change
const R42 = { id: 'R 42', type: 'R', name: 'PAU', lower: 'SFC', upper: '1700ft AMSL', poly: [[43.65, -.608], [43.504, -.399], [43.473, -.616], [43.528, -.652]], rmk: 'MON, TUE, THU: 0900-1100, 1200-1600 WED: 0700-1100 FRI: 0900-1100 SUM -1HR Activités spécifiques Défense.' }, zones = (L) => ({ ...ZONES, data: [...ZONES.data.filter((z) => z.id !== 'R 42'), ...L] });
const LUNDI = '2026-11-23T10:00:00Z', METEO = { temperature_2m: 12, dew_point_2m: 4, cloud_cover_low: 10, visibility_hm: 240, precipitation: 0, weather_code: 1, wind_speed_10m: 7, wind_direction_10m: 260, wind_gusts_10m: 12, wind_speed_180m: 11, wind_direction_180m: 265, cape: 0 };
const metar = (now, age, M) => Object.entries(M).map(([i, x]) => { const t = Date.parse(now) - age * 6e4, s = new Date(t).toISOString(); return `${i} ${s.slice(8, 10)}${s.slice(11, 13)}${s.slice(14, 16)}Z ${x}`; });
const notam = (id, o) => ({ ad: { [id]: [{ ref: 'T1/26', from: '2026-11-02T00:00:00Z', to: '2026-12-14T07:00:00Z', ...o }] } });
const sup = (from, to, hours) => [{ num: '999/2026', title: 'ZRT d\'essai', url: '', from, to, places: [{ la: 43.42, lo: -1 }], zones: [{ name: 'ZRT ESSAI', lower: 'SFC', upper: '4000ft AMSL', hours, poly: [[43.6, -1.05], [43.6, -.95], [43.2, -.95], [43.2, -1.05]] }] }];
const BEAU = '27005KT CAVOK 12/04 Q1020', B = { LFBP: BEAU, LFBZ: BEAU, LFBT: BEAU }, piste = (id, l) => ({ ...VAC, data: { ...VAC.data, [id]: { ...VAC.data[id], rwy: [`${l} x 30`], dist: null } } });
// [nom, { now, dans (min), vol, metars, age, notams, sups, vac, zones }, rouge attendu (null : la zone P 4 traversée exprès rougit déjà), textes présents, textes absents]
const CAS = [
  ['beau temps', {}, false, [], [/⛔/, /METAR/, /trop courte/]],
  ['brouillard hors CTR', { vol: { dep: 'LFBX', arr: 'LFBN' }, metars: { LFBX: '00000KT 0100 FG VV/// 04/04 Q1020', LFBN: '00000KT 0100NDV FG // 04/04 Q1020' } }, true, [/⛔ METAR LFBX à .* : visibilité 100 m/, /⛔ METAR LFBN/], [/zone de contrôle/]],
  ['brouillard en CTR', { metars: { ...B, LFBP: '00000KT 0200 FG VV001 04/04 Q1020' } }, true, [/⛔ METAR LFBP.*visibilité 200 m, plafond 100 ft, FG\..*VFR spécial/], []],
  ['plafond bas', { metars: { ...B, LFBP: '27005KT 9999 OVC012 08/06 Q1020' } }, false, [/^METAR LFBP .*plafond 1200 ft/m], [/⛔ METAR/]],
  ['brouillard, vol demain', { dans: 1440, metars: { ...B, LFBP: '00000KT 0200 FG VV001 04/04 Q1020' } }, false, [], [/METAR LFBP/]],
  ['METAR de 14 h', { age: 840, metars: { ...B, LFBP: '30525KT CAVOK 12/04 Q1020' } }, false, [/^METAR LFBP trop ancien \(.*il y a 14 h\) : non utilisé\. Vent et température pris dans la prévision/m], []],
  ['R 42 un lundi', { vol: { wps: '43.55/-0.55', ft: 1500, avoid: 'none' } }, true, [/⛔ Zone R 42 PAU .*active pendant le vol \(horaire AIP MON, TUE, THU: 0900-1100/], []],
  ['R 42 un dimanche', { now: '2026-11-22T10:00:00Z', vol: { wps: '43.55/-0.55', ft: 1500, avoid: 'none' } }, false, [], [/Zone R 42/]],
  ['R 42 sans horaire, près du départ', { now: '2026-11-22T10:00:00Z', vol: { wps: '43.55/-0.55', ft: 1500, avoid: 'none' }, zones: zones([{ ...R42, rmk: 'Possible activation. Activités spécifiques Défense.' }]) }, false, [/Coupe verticale : .*R 42 PAU/], []],
  ['zone à saisons', { now: '2026-11-22T10:00:00Z', vol: { wps: '43.55/-0.55', ft: 1500, avoid: 'none' }, zones: zones([{ ...R42, rmk: 'MON-THU except public HOL From 01st OCT to 31st MAR 0700- 1900 (SUM -1HR) From 01st APR to 30th SEP 0700- 2100 Tirs' }]) }, false, [/^Zone R 42 PAU .*peut-être active.*horaires publiés, à lire : MON-THU/m], []],
  ['ZRT après minuit', { now: '2026-11-24T00:00:00Z', vol: { avoid: 'none' }, sups: sup('2026-11-20', '2026-11-23', [['2200', '0300']]) }, true, [/⛔ ZRT active pendant le vol : ZRT ESSAI/], []],
  ['ZRT finie', { now: '2026-11-24T05:00:00Z', vol: { avoid: 'none' }, sups: sup('2026-11-20', '2026-11-23', [['2200', '0300']]) }, null, [], [/ZRT ESSAI/]],
  ['piste de 300 m', { vac: piste('LFBP', 300) }, true, [/⛔ LFBP : piste trop courte pour le décollage, \d+ m nécessaires/], [/LFBP : décollage au plus défavorable/]],
  ['atterrissage inconnu', { vol: { reg: 'F-GSUR', fuel: 60 } }, false, [/Distance d'atterrissage inconnue pour F-GSUR \(absente des données du site\).*Piste de \d+ m/], [/non calculable/]],
  ['atterrissage inconnu, piste courte', { vol: { reg: 'F-GSUR', fuel: 60 }, vac: piste('LFBZ', 700) }, false, [/Distance d'atterrissage non calculable pour F-GSUR/], []],
  ['METAR : brouillard en tendance', { metars: { ...B, LFBP: '27005KT 9999 FEW030 08/06 Q1020 TEMPO 0300 FG' } }, true, [/⛔ METAR LFBP.*300 m/], []],
  ['deux pistes citées', { notams: notam('LFBZ', { q: 'MRLC', e: 'PAVED RWY 09L/27R CLSD, USE UNPAVED RWY 09R/27L' }) }, true, [/⛔ NOTAM T1\/26 LFBZ : piste fermée/], []],
  ['NOTAM pour plusieurs zones', { now: '2026-11-22T10:00:00Z', vol: { wps: '43.55/-0.55', ft: 1500, avoid: 'none' }, zones: zones([{ ...R42, id: 'R 49 D' }]), notams: { ...notam('LFBZ', { q: 'FAXX', e: 'X' }), fir: [{ ref: 'R9/26', q: 'RRCA', e: 'AREAS LF-R49 A1 A2 D ACT', from: '2026-11-21T00:00:00Z', to: '2026-11-23T00:00:00Z' }] } }, true, [/⛔ Zone R 49 D PAU .*NOTAM R9\/26/], []],
  ['terrain fermé la nuit', { notams: notam('LFBZ', { q: 'FALC', e: 'AERODROME CLSD.', d: '2000-0700' }) }, false, [], [/NOTAM T1/]],
  ['terrain fermé le jour', { notams: notam('LFBZ', { q: 'FALC', e: 'AERODROME CLSD.', d: '0900-1700' }) }, true, [/⛔ NOTAM T1\/26 LFBZ : terrain fermé/], []],
  ['piste en herbe fermée', { notams: notam('LFBZ', { q: 'MRLC', e: 'UNPAVED RWY 09R/27L CLOSED.' }) }, false, [/^NOTAM T1\/26 LFBZ : piste 09R\/27L fermée, pas celle du calcul/m], [/⛔ NOTAM/]],
  ['piste utilisée fermée', { notams: notam('LFBZ', { q: 'MRLC', e: 'RWY 09/27 CLSD' }) }, true, [/⛔ NOTAM T1\/26 LFBZ : piste fermée/], []],
  ['piste fermée la nuit', { notams: notam('LFBZ', { q: 'MRLC', e: 'RWY 09/27 CLSD BY NGT', d: 'SS PLUS30-SR MINUS30' }) }, false, [], [/NOTAM T1/]],
].filter(([n]) => !process.env.CAS || n.includes(process.env.CAS));

// tuile d'altitude Terrarium : plaine à 200 m partout
const crc = (b) => { let c = ~0; for (const x of b) { c ^= x; for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (c & 1 ? 0xEDB88320 : 0); } return ~c >>> 0; }, bloc = (t, d) => { const h = Buffer.concat([Buffer.from(t), d]), o = Buffer.alloc(d.length + 12); o.writeUInt32BE(d.length, 0); h.copy(o, 4); o.writeUInt32BE(crc(h), d.length + 8); return o; };
const TUILE = (() => { const raw = Buffer.alloc(256 * 769), i = Buffer.alloc(13); for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) { raw[y * 769 + 1 + x * 3] = 32968 >> 8; raw[y * 769 + 2 + x * 3] = 32968 & 255; } i.writeUInt32BE(256, 0); i.writeUInt32BE(256, 4); i[8] = 8; i[9] = 2; return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), bloc('IHDR', i), bloc('IDAT', deflateSync(raw)), bloc('IEND', Buffer.alloc(0))]); })();
const br = await pw.chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
// une page du site sert à lire les METAR fabriqués comme le ferait la collecte
const lecteur = await br.newPage({ serviceWorkers: 'block' }); await lecteur.route((u) => !u.href.startsWith(`http://localhost:${PORT}/`), (r) => r.abort()); await lecteur.goto(`http://localhost:${PORT}/map.html`); await lecteur.waitForFunction(() => window.AWW && window.AWW.parseMetar && window.AWW.aptByIcao && window.AWW.aptByIcao.LFBZ);
async function joue([nom, c, rouge, oui, non]) {
  const now = c.now || LUNDI, dep = new Date(Date.parse(now) + (c.dans || 15) * 6e4).toISOString(), vol = { dep: 'LFBP', arr: 'LFBZ', ft: 2500, m1: 75, m2: 0, m3: 0, fuel: 80, time: dep, ...c.vol }, dit = (ok, m) => { if (!ok) problems.push(`[${nom}] ${m}`); };
  const ctx = await br.newContext({ serviceWorkers: 'block', locale: 'fr-FR', timezoneId: 'UTC', viewport: { width: 390, height: 844 } }); ctx.setDefaultTimeout(20000);
  const json = (x) => (r) => r.fulfill({ contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: JSON.stringify(x) }), ids = [vol.dep, vol.arr], jour = `${dep.slice(0, 10)}T00:00`;
  await ctx.route((u) => !u.href.startsWith(`http://localhost:${PORT}/`), (r) => (/elevation-tiles-prod/.test(r.request().url()) ? r.fulfill({ contentType: 'image/png', headers: { 'Access-Control-Allow-Origin': '*' }, body: TUILE }) : /open-meteo\.com/.test(r.request().url()) ? r.fulfill({ status: 429, contentType: 'application/json', body: '{"error":true}' }) : r.abort()));
  const live = (f, x) => ctx.route(`**/data/live/${f}*`, json(x));
  await live('adwx.json', { generated: now, source: 'Prévision fabriquée', start: jour, vars: Object.keys(METEO), data: Object.fromEntries(ids.map((k) => [k, Object.values(METEO).map((v) => Array(72).fill(v))])) });
  await live('taf.json', { generated: now, data: ids.map((i) => ({ icaoId: i, issueTime: now, validTimeFrom: Date.parse(now) / 1000 - 3600, validTimeTo: Date.parse(now) / 1000 + 30 * 3600, rawTAF: `TAF ${i} ${dep.slice(8, 10)}0800Z 27005KT CAVOK` })) });
  await live('notam.json', { generated: now, horizon: 48, ok: ids, fir: [], ad: Object.fromEntries(ids.map((i) => [i, []])), ...(c.notams || {}) });
  await live('supaip.json', { generated: now, data: c.sups || [] }); await live('zones.json', c.zones || zones([R42])); if (c.vac) await live('vac.json', c.vac);
  const M = await lecteur.evaluate((L) => L.map(([raw, t]) => { const m = window.AWW.parseMetar(raw), a = window.AWW.aptByIcao[m.icaoId]; return { ...m, obsTime: t, lat: +a.la, lon: +a.lo, elev: 0, name: m.icaoId }; }), metar(now, c.age || 20, c.metars || Object.fromEntries(ids.map((i) => [i, BEAU]))).map((x) => [x, Date.parse(now) / 1000 - (c.age || 20) * 60]));
  await live('metar.json', { generated: now, data: M });
  await ctx.addInitScript(() => { localStorage.setItem('aww.tourDone', '1'); localStorage.setItem('aww.debut', '"carte"'); localStorage.setItem('aww.newsSeen', '999'); });
  await ctx.clock.install({ time: new Date(now) });
  const p = await ctx.newPage(), errs = []; p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => { if (m.type() === 'assert' || (m.type() === 'error' && !/Failed to load|ERR_|429/.test(m.text()))) errs.push(m.text()); });
  const attend = async (f, ms) => { for (const t = Date.now(); Date.now() - t < ms;) { if (await p.evaluate(f).catch(() => false)) return true; await p.clock.runFor(2000).catch(() => {}); await new Promise((r) => setTimeout(r, 120)); } return false; };
  await p.goto(`http://localhost:${PORT}/map.html#vol=${Buffer.from(JSON.stringify(vol)).toString('base64url')}`);
  if (!await attend(() => !!window.AWW_LASTTRIP, 40000)) { dit(false, 'pas de résultat'); await ctx.close(); return; }
  const R = await p.evaluate(() => { const b = window.AWW_LASTTRIP[0], P = window.AWW.prep; return { al: P.alertsOf(b), V: P.verdict(b) }; }), T = R.al.join('\n');
  if (rouge != null) dit((R.V.lv === 2) === rouge, `verdict ${R.V.lv} (${R.V.all.slice(0, R.V.red).join(' | ')})`);
  oui.forEach((re) => dit(re.test(T), `absent : ${re}\n${T}`)); non.forEach((re) => dit(!re.test(T), `en trop : ${re.exec(T) && re.exec(T)[0]}\n${T}`)); dit(!errs.length, `erreurs : ${errs.join(' | ')}`);
  await ctx.close();
}
const file = [...CAS]; await Promise.all([1, 2, 3].map(async () => { while (file.length) { const c = file.shift(); await joue(c).catch((e) => problems.push(`[${c[0]}] ${e.message}`)); } }));
await br.close(); server.close();
if (problems.length) { console.error(`ÉCHEC\n- ${problems.join('\n- ')}`); process.exit(1); }
console.log(`OK : ${CAS.length} cas de verdict`);
