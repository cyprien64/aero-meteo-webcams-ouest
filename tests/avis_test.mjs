// L'avis du résultat (« On peut partir », « À surveiller », « Ne pas partir ») sur de vraies préparations, météo simulée et données fabriquées : jamais vert avec un mauvais TAF, sans météo, ou avec NOTAM, SUP AIP ou SIGMET absents ou trop vieux.
// Usage : node tests/avis_test.mjs [dossier du site] [port]. CHROMIUM_PATH ; BROWSERS=chromium,webkit ; SHOT=<préfixe> pour une capture
import { crc32, deflateSync } from 'node:zlib';
import { serveur, meteo, NOW, H } from './guide_meteo.mjs';
let pw; try { pw = await import('playwright'); } catch { pw = await import('playwright-core'); }
const PORT = +(process.argv[3] || 8806), srv = serveur(process.argv[2] || '.', PORT), problems = [], date = (h) => new Date(NOW - h * H).toISOString();
// tuile d'altitude (Terrarium) : plaine à 200 m partout, sinon le relief est inconnu et la zone P de Pau bloque
const u32 = (n) => { const b = Buffer.alloc(4); b.writeUInt32BE(n >>> 0); return b; }, bloc = (t, d) => { const x = Buffer.concat([Buffer.from(t), d]); return Buffer.concat([u32(d.length), x, u32(crc32(x))]); };
const TUILE = Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), bloc('IHDR', Buffer.concat([u32(256), u32(256), Buffer.from([8, 2, 0, 0, 0])])), bloc('IDAT', deflateSync(Buffer.concat(Array(256).fill(Buffer.concat([Buffer.from([0]), Buffer.alloc(768, Buffer.from([128, 200, 0]))]))))), bloc('IEND', Buffer.alloc(0))]);
const NOTAM = { generated: date(0), horizon: 72, ok: ['LFBT', 'LFBP', 'LFCB'], skip: {}, ad: {}, fir: [] }, BON = { notam: NOTAM, notam_ad: NOTAM, notam_idx: NOTAM, supaip: { generated: date(0), data: [] }, sigmet: { generated: date(0), data: [] }, metar: { generated: date(0), data: [] }, taf: { generated: date(0), data: [{ icaoId: 'LFBP', rawTAF: 'TAF LFBP 260900Z 2609/2709 25008KT 9999 SCT040', issueTime: date(1), validTimeFrom: NOW / 1000 - 3600, validTimeTo: NOW / 1000 + 82800 }] } };
async function vol(br, dit, donnees = {}, v = {}, o = {}) {
  const c = await br.newContext({ viewport: { width: 1280, height: 900 }, serviceWorkers: 'block', locale: 'fr-FR', timezoneId: 'Europe/Paris', ...o });
  await c.addInitScript(() => { localStorage.setItem('aww.tourDone', '1'); localStorage.setItem('aww.debut', '"carte"'); localStorage.setItem('aww.newsSeen', '9999'); });
  await c.route((u) => u.hostname !== 'localhost', (r) => { if (/elevation-tiles-prod/.test(r.request().url())) return r.fulfill({ contentType: 'image/png', headers: { 'Access-Control-Allow-Origin': '*' }, body: TUILE }); const b = !donnees.sature && /open-meteo\.com/.test(r.request().url()) && meteo(new URL(r.request().url())); return b ? r.fulfill({ headers: { 'Access-Control-Allow-Origin': '*' }, contentType: 'application/json', body: b }) : r.abort(); });
  for (const [k, d] of Object.entries({ ...BON, ...donnees })) await c.route(new RegExp(`data/live/${k}\\.json`), (r) => (d ? r.fulfill({ contentType: 'application/json', body: JSON.stringify(d) }) : r.fulfill({ status: 404, body: '' })));
  const p = await c.newPage(); p.on('pageerror', (e) => dit(false, `erreur de page : ${e.message}`)); await p.clock.install({ time: NOW });
  await p.goto(`http://localhost:${PORT}/map.html?p=1#vol=${Buffer.from(JSON.stringify({ dep: 'LFBT', arr: 'LFBP', ft: 3500, m1: 75, m2: 0, m3: 0, fuel: 100, time: '2026-12-26T13:00:00.000Z', ...v })).toString('base64url')}`);
  for (let i = 0; i < 300; i++) { if (await p.evaluate(() => !!(window.AWW_LASTTRIP && document.querySelector('.r-verdict'))).catch(() => false)) return { c, p }; await new Promise((r) => setTimeout(r, 150)); }
  throw new Error('pas de résultat en 45 s');
}
const avis = (p) => p.evaluate(() => { const v = AWW.prep.verdict(AWW_LASTTRIP[0]); return { lv: v.lv, t: v.all.join(' | ') }; });
async function base(br, dit) {   // un seul calcul, puis une donnée changée à la fois
  const { c, p } = await vol(br, dit); let a = await avis(p); dit(a.lv === 0, `beau temps, données fraîches : vert attendu, obtenu ${a.lv} (${a.t})`);
  const e = await p.evaluate(() => { const al = AWW.prep.alertsOf(AWW_LASTTRIP[0]); return { n: al.length, info: al.filter((x) => !AWW.prep.rang(x)).length, btn: document.querySelector('.r-alertes span').textContent, titre: document.querySelector('.r-verdict h2').textContent, plis: document.querySelectorAll('.al-infos p').length, warn: document.querySelectorAll('[data-tabp="sec"] > h4 + .warn').length }; });
  dit(e.info > 0 && e.info === e.n && e.plis === e.info && !e.warn && /à savoir/.test(e.btn) && !/surveiller|régler/.test(e.btn) && e.titre === 'On peut partir', `informations simples : ${JSON.stringify(e)}`);
  const cas = (nom, lv, re, f, x) => p.evaluate(([src, y]) => { const b = AWW_LASTTRIP[0], w = b.wxRoute, t = { ...AWW.tafs }, g = AWW.NOTAM.generated; (0, eval)(`(${src})`)(b, y); const v = AWW.prep.verdict(b), s = AWW.prep.alertsOf(b).filter((z) => /^⛔/.test(z)).length; b.wxRoute = w; Object.keys(AWW.tafs).forEach((k) => delete AWW.tafs[k]); Object.assign(AWW.tafs, t); AWW.NOTAM.generated = g; return { lv: v.lv, t: v.all.join(' | '), s }; }, [f.toString(), x]).then((r) => dit(r.lv === lv && re.test(r.t), `${nom} : niveau ${lv} attendu, obtenu ${r.lv} (${r.t})`));
  const taf = (b, s) => { AWW.tafs.LFBP = { ...AWW.tafs.LFBP, rawTAF: `TAF LFBP 260900Z 2609/2709 ${s}` }; };
  await cas('TAF orage', 2, /TAF LFBP.*TSRA/, taf, '24020G40KT 1500 +TSRA BKN004CB'); await cas('TAF brouillard', 2, /TAF LFBP.*300 m/, taf, '00000KT 0300 FG VV001'); await cas('TAF 4 km', 1, /TAF LFBP/, taf, '25008KT 4000 BR SCT040');
  await cas('TAF orage possible (PROB30)', 1, /TAF LFBP.*TSRA/, taf, '25008KT 9999 SCT040 PROB30 TEMPO 2612/2615 TSRA'); await cas('brouillard levé avant le vol', 0, /^$/, taf, '00000KT 0300 FG VV001 BECMG 2610/2611 25008KT 9999 NSW SCT040');
  await cas('TAF non chargés', 1, /TAF non chargés/, () => { delete AWW.tafs.LFBP; }); await cas('sans météo de route', 1, /Météo de route non chargée/, (b) => { b.wxRoute = { err: 'panne' }; }); await cas('météo jamais calculée', 1, /Météo de route non chargée/, (b) => { b.wxRoute = null; });
  await cas('NOTAM de 3 h', 1, /NOTAM : collecte de plus de 2 h/, () => { AWW.NOTAM.generated = new Date(Date.now() - 3 * 36e5).toISOString(); }); await cas('NOTAM absents', 1, /NOTAM : non chargés/, () => { AWW.NOTAM.generated = ''; });
  await cas('classe A', 2, /classe A, interdit au VFR.*TMA PARIS 4 \(A\)/, (b) => { b.vprofile.conflicts.unshift({ name: 'TMA PARIS 4 (A)' }); }); await p.evaluate(() => AWW_LASTTRIP[0].vprofile.conflicts.shift());
  await cas('météo gardée de 20 h', 1, /Météo de route non actualisée/, (b) => { b.dataAt.calc -= 20 * 36e5; }); await p.evaluate(() => { AWW_LASTTRIP[0].dataAt.calc += 20 * 36e5; });
  await p.evaluate(() => { const f = AWW.prep.snapshotDiff; AWW.prep.snapshotDiff = (b) => { window.VU = b.dayWx ? 'oui' : 'non'; return f(b); }; document.querySelector('#pf-update-0').click(); });
  let vu; for (let i = 0; i < 200 && !vu; i++) { vu = await p.evaluate(() => window.VU); await new Promise((r) => setTimeout(r, 150)); } dit(vu === 'oui', 'changements comparés avant la météo du jour : un brouillard nouveau ne serait pas dit'); await p.evaluate(async () => { for (let i = 0; i < 100 && !document.querySelector('.r-verdict'); i++) await new Promise((r) => setTimeout(r, 100)); });
  a = await avis(p); dit(a.lv === 0, 'le test n\'a pas tout remis en place'); if (process.env.SHOT) { await p.click('.r-alertes'); await p.screenshot({ path: `${process.env.SHOT}-vert.png` }); } await c.close();
}
async function un(br, dit, nom, donnees, v, lv, re, non = /^\b$/) { const { c, p } = await vol(br, dit, donnees, v), a = await avis(p); dit(a.lv === lv && re.test(a.t) && !non.test(a.t), `${nom} : niveau ${lv} attendu, obtenu ${a.lv} (${a.t})`); if (process.env.SHOT) { await p.click('.r-alertes'); await p.screenshot({ path: `${process.env.SHOT}-${nom.replace(/\W+/g, '-')}.png` }); } await c.close(); }
for (const name of (process.env.BROWSERS || 'chromium').split(',')) {
  const br = await (pw[name] || pw.default[name]).launch(name === 'chromium' && process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}), dit = (ok, m) => { if (!ok) problems.push(`[${name}] ${m}`); };
  const essais = [() => base(br, dit),
    () => un(br, dit, 'SUP AIP et SIGMET absents', { supaip: null, sigmet: null }, {}, 1, /(?=.*SUP AIP : non chargés)(?=.*SIGMET non disponibles)/),
    () => un(br, dit, 'SIGMET de 3 h', { sigmet: { generated: date(3), data: [] } }, {}, 1, /SIGMET : collecte de plus de 2 h/),
    async () => { const t = Date.now(); await un(br, dit, 'Open-Meteo saturé', { sature: true }, {}, 1, /Météo de route non chargée/); dit(Date.now() - t < 40e3, `Open-Meteo saturé : ${Math.round((Date.now() - t) / 1000)} s d'attente (160 s avant la correction)`); },
    () => un(br, dit, 'vol dans 5 jours', {}, { time: '2026-12-31T13:00:00.000Z' }, 1, /(?=.*TAF LFBP : ne couvre pas)(?=.*NOTAM connus seulement jusqu'au 29 décembre)/),
    () => un(br, dit, 'départ de nuit d\'un terrain non agréé', {}, { dep: 'LFCB', arr: 'LFBT', time: '2026-12-26T19:00:00.000Z' }, 2, /LFCB n'est pas agréé VFR de nuit \(VAC\) : départ de nuit impossible/)];
  await Promise.all(essais.map((f) => f().catch((e) => dit(false, e.message.split('\n')[0])))); await br.close();
}
srv.close(); problems.forEach((x) => console.log(`- ${x}`)); console.log(problems.length ? `ÉCHEC : ${problems.length} problème(s).` : 'OK : avis jamais vert avec un mauvais TAF ou une donnée absente ou trop vieille ; informations simples sans effet ; départ de nuit contrôlé.'); process.exit(problems.length ? 1 : 0);
