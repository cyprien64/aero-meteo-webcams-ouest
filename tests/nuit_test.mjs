// Vol de nuit préparé LFBP → LFBT avec un passager : contrôle d'expérience de nuit, « Fiche nuit », carnet. Prévision simulée, aucune requête extérieure.
// Usage : node tests/nuit_test.mjs [dossier du site] [port]. BROWSERS=chromium,webkit ; CHROMIUM_PATH ; SHOT=<préfixe>.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
const ROOT = process.argv[2] || '.', PORT = +(process.argv[3] || 8794), SHOT = process.env.SHOT, TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml' };
const server = createServer(async (q, r) => { const p = normalize(decodeURIComponent(new URL(q.url, 'http://x').pathname)).replace(/^(\.\.[/\\])+/, '');
  try { const b = await readFile(join(ROOT, p)); r.writeHead(200, { 'Content-Type': TYPES[extname(p)] || 'application/octet-stream' }); r.end(b); } catch { r.writeHead(404); r.end(); } }).listen(PORT);
let pw; try { pw = await import('playwright'); } catch { pw = await import('playwright-core'); }
const problems = [], attend = async (p, f, a, ms = 30000) => { for (const t = Date.now(); Date.now() - t < ms;) { if (await p.evaluate(f, a).catch(() => false)) return true; await p.clock.runFor(20000).catch(() => {}); await new Promise((r) => setTimeout(r, 100)); } return false; };
const H = 36e5, dep = new Date(Math.floor(Date.now() / 864e5) * 864e5 + 864e5 + 21 * H), jour = (n) => new Date(Date.now() - n * 864e5).toISOString().slice(0, 10);   // demain 21 h UTC : nuit toute l'année
// prévision simulée : 80 % de nuages bas partout, 12 km de visibilité
const VAL = { temperature_2m: 10, dew_point_2m: 5, cloud_cover_low: 80, cloud_cover_mid: 20, visibility: 12000, precipitation: 0, weather_code: 3, wind_gusts_10m: 10 };
const meteo = (u) => { const q = u.searchParams, n = (q.get('latitude') || '').split(',').length, d0 = Date.parse(q.get('start_date') || jour(0)), k = Math.min(16, (Date.parse(q.get('end_date') || jour(-3)) - d0) / 864e5 + 1) * 24, T = Array.from({ length: k }, (_, i) => new Date(d0 + i * H).toISOString().slice(0, 16));
  const x = { elevation: 200, hourly: { time: T, ...Object.fromEntries((q.get('hourly') || '').split(',').map((v) => [v, T.map(() => VAL[v] ?? (/direction/.test(v) ? 270 : /speed/.test(v) ? 10 : 0))])) } }; return n > 1 ? Array.from({ length: n }, () => x) : x; };
for (const name of (process.env.BROWSERS || 'chromium').split(',')) {
  const br = await pw[name].launch(process.env.CHROMIUM_PATH && name === 'chromium' ? { executablePath: process.env.CHROMIUM_PATH } : {}), dit = (ok, m) => { if (!ok) problems.push(`[${name}] ${m}`); };
  await Promise.all([['mac', { viewport: { width: 1280, height: 850 } }, [{ d: jour(10), n: 3, nu: 0 }], 'meteo'], ['iphone', { viewport: { width: 390, height: 844 }, deviceScaleFactor: SHOT ? 2 : 1, isMobile: name !== 'firefox', hasTouch: true }, [{ d: jour(10), n: 3 }], '']].map(async ([qui, o, log, om]) => {
    const ctx = await br.newContext({ serviceWorkers: 'block', locale: 'fr-FR', timezoneId: 'UTC', ...o }), p = await ctx.newPage(), T = () => p.evaluate(() => document.querySelector('.p-cadre').innerText.replace(/\s+/g, ' ')); ctx.setDefaultTimeout(15000); await ctx.clock.install({ time: new Date() });
    p.on('pageerror', (e) => problems.push(`[${name} ${qui}] ${e.message}`)); p.on('console', (m) => { if (m.type() === 'assert' || /écran/.test(m.text())) problems.push(`[${name} ${qui}] ${m.text()}`); });
    await ctx.route((u) => !u.href.startsWith(`http://localhost:${PORT}/`), (r) => { const u = r.request().url(); return /open-meteo\.com/.test(u) ? (om && /\/forecast/.test(u) ? r.fulfill({ contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: JSON.stringify(meteo(new URL(u))) }) : r.fulfill({ status: 429, body: '{}' })) : r.abort(); });
    await ctx.addInitScript((l) => { if (localStorage.getItem('aww.tourDone')) return; localStorage.setItem('aww.tourDone', '1'); localStorage.setItem('aww.debut', '"carte"'); localStorage.setItem('aww.newsSeen', '999'); localStorage.setItem('aww.prep2.pilots', JSON.stringify({ Zoé: { nuit: true, log: l } })); localStorage.setItem('aww.prep2.form', JSON.stringify({ pil: 'Zoé' })); }, log);
    const vol = { dep: 'LFBP', arr: 'LFBT', ft: 2500, m1: 75, m2: 70, m3: 0, fuel: 80, pil: 'Zoé', time: dep.toISOString() };
    await p.goto(`http://localhost:${PORT}/map.html?skin=redesign#vol=${Buffer.from(JSON.stringify(vol)).toString('base64url')}`);
    if (!await attend(p, () => !!document.querySelector('.r-haut [data-a="nuit"]'))) { problems.push(`[${name} ${qui}] bouton « Fiche nuit » absent du résultat : ${(await p.evaluate(() => ((document.querySelector('.r-haut') || document.querySelector('#pf-out') || document.body).innerText || '').replace(/\s+/g, ' ').slice(0, 300)))}`); return ctx.close(); }
    await p.click('.r-haut [data-a="nuit"]'); if (!await attend(p, () => /Lune à l'arrivée/.test((document.querySelector('.p-cadre') || {}).innerText), null, 8000)) { problems.push(`[${name} ${qui}] fiche nuit pas ouverte`); return ctx.close(); } const t = await T();
    for (const m of ['Coucher du soleil à LFBT', 'Nuit aéronautique', 'Lune au départ', 'LFBP', 'agréé VFR de nuit', 'Réserve finale de nuit']) dit(t.includes(m), `${qui} : « ${m} » absent : ${t.slice(0, 300)}`);
    dit(om ? /Nuages bas : 80 %/.test(t) && /12 km/.test(t) : !/Nuages bas : \d/.test(t) && /inconnus|non prévu/.test(t), `${qui} : nuages : ${t.slice(0, 700)}`);
    dit(om ? /aucun décollage et atterrissage de nuit dans les 90 jours/.test(t) : /Expérience de nuit non vérifiée/.test(t), `${qui} : expérience de nuit : ${t.slice(-900)}`);
    dit(await p.evaluate(() => { const c = document.querySelector('.p-corps'); return c.scrollWidth <= c.clientWidth + 1; }), `${qui} : fiche plus large que l'écran`);
    if (SHOT) { await p.screenshot({ path: `${SHOT}-${qui}.png` }); await p.evaluate(() => { const c = [...document.querySelectorAll('.p-corps .p-carte')].pop(); c.scrollIntoView({ block: 'end' }); }); await p.screenshot({ path: `${SHOT}-${qui}-bas.png` }); }
    // trous noirs : la carte des lumières est lue et dessinée ; autres terrains agréés de nuit près de la route
    dit(await attend(p, () => { const c = document.querySelector('.n-trous canvas'); return !!c && c.width === 900; }, null, 8000) && /trou noir|sans lumière au sol/.test(await T()) && /2016/.test(await T()) && /NASA/.test(await T()), `${qui} : trous noirs absents`); dit(/à \d+ NM : agréé|Aucun dans les cartes VAC/.test(await T()), `${qui} : autres terrains de nuit`);
    dit(await p.evaluate(() => { const c = document.querySelector('.n-trous canvas'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 0; i < d.length; i += 400) if (d[i] > 200 && d[i + 2] < 170) n++; return n > 20; }), `${qui} : aucune lumière dessinée`); if (SHOT) { await p.evaluate(() => document.querySelector('.n-trous').scrollIntoView()); await p.screenshot({ path: `${SHOT}-${qui}-trous.png` }); }
    // carnet : un atterrissage de nuit noté lève l'alerte, plus de nuit que de total est refusé
    await p.evaluate(() => { const P = window.AWW.prep, f = { pil: 'Zoé', m2: 70, m3: 0 }, n = { late: true }, dit = () => P.recentAlerts({ f, depT: new Date(), night: n }).join(' '); window.__avant = dit(); window.AWW_PILOTE.addLog('Zoé', { d: new Date().toISOString().slice(0, 10), n: 1, nu: 1 }); window.__apres = dit(); window.__seul = P.recentAlerts({ f: { ...f, m2: 0 }, depT: new Date(), night: n }).join(' '); });
    dit(await p.evaluate(() => /Expérience de nuit/.test(window.__avant) && !/Expérience de nuit/.test(window.__apres) && !/Expérience de nuit/.test(window.__seul)), `${qui} : alerte d'expérience de nuit non levée, ou donnée sans passager`);
    await ctx.close();
  })); await br.close();
}
server.close(); if (problems.length) { console.log(problems.join('\n')); process.exit(1); } console.log('OK : fiche nuit et expérience de nuit.');
