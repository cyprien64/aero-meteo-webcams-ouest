// « Test au sol » et autonomie de la batterie : appareil complet (Chrome), puis iPhone sans charge lisible, GPS refusé et sans réseau préparé. Aucune requête extérieure.
// Usage : node tests/sol_test.mjs [dossier du site] [port]. BROWSERS=chromium,webkit ; CHROMIUM_PATH ; SHOT=<préfixe>.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
const ROOT = process.argv[2] || '.', PORT = +(process.argv[3] || 8793), SHOT = process.env.SHOT, TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml' };
const server = createServer(async (q, r) => { const p = normalize(decodeURIComponent(new URL(q.url, 'http://x').pathname)).replace(/^(\.\.[/\\])+/, '');
  try { const b = await readFile(join(ROOT, p)); r.writeHead(200, { 'Content-Type': TYPES[extname(p)] || 'application/octet-stream' }); r.end(b); } catch { r.writeHead(404); r.end(); } }).listen(PORT);
let pw; try { pw = await import('playwright'); } catch { pw = await import('playwright-core'); }
const problems = [], attend = async (p, f, a, ms = 15000) => { for (const t = Date.now(); Date.now() - t < ms;) { if (await p.evaluate(f, a).catch(() => false)) return true; await new Promise((r) => setTimeout(r, 100)); } return false; };
for (const name of (process.env.BROWSERS || 'chromium').split(',')) {
  const br = await pw[name].launch(process.env.CHROMIUM_PATH && name === 'chromium' ? { executablePath: process.env.CHROMIUM_PATH } : {});
  await Promise.all([['mac', { viewport: { width: 1280, height: 850 } }], ['iphone', { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }]].map(async ([qui, o]) => {
    const mac = qui === 'mac', dit = (ok, m) => { if (!ok) problems.push(`[${name} ${qui}] ${m}`); }, ctx = await br.newContext({ serviceWorkers: 'block', locale: 'fr-FR', timezoneId: 'UTC', ...o }), p = await ctx.newPage(); ctx.setDefaultTimeout(12000);
    p.on('pageerror', (e) => dit(false, e.message)); p.on('console', (m) => { if (m.type() === 'assert' || /^écran /.test(m.text())) dit(false, m.text()); });
    await ctx.route((u) => !u.href.startsWith(`http://localhost:${PORT}/`), (r) => (/open-meteo\.com/.test(r.request().url()) ? r.fulfill({ status: 429, body: '{}' }) : r.abort()));
    await ctx.addInitScript((m) => {
      if (!localStorage.getItem('aww.tourDone')) { localStorage.setItem('aww.tourDone', '1'); localStorage.setItem('aww.debut', '"carte"'); localStorage.setItem('aww.newsSeen', '999'); if (m) localStorage.setItem('aww.batterie', JSON.stringify([{ t: Date.now() - 18e5, p: 80 }])); }
      const pos = (o) => { const f = (bon, non) => { setTimeout(() => (m ? bon({ coords: { latitude: 43.38, longitude: -0.42, accuracy: 12 }, timestamp: Date.now() }) : non({ code: 1 })), 50); return 1; }; return { watchPosition: f, getCurrentPosition: f, clearWatch() {} }; }, pose = (o, k, value) => Object.defineProperty(o, k, { configurable: true, value });
      pose(navigator, 'geolocation', pos()); pose(navigator, 'getBattery', m ? async () => ({ level: 0.71, charging: false }) : undefined); pose(navigator, 'wakeLock', m ? { request: async () => ({ release: async () => {}, addEventListener() {} }) } : undefined);
      window.__dit = []; pose(window, 'speechSynthesis', { getVoices: () => (m ? [{ lang: 'fr-FR' }] : []), speak: (u) => { if (u.text) window.__dit.push(u.text); }, cancel() {} }); pose(window, 'SpeechSynthesisUtterance', function (t) { this.text = t; });
    }, mac);
    const T = () => p.evaluate(() => document.querySelector('.p-cadre').innerText.replace(/\s+/g, ' ')), voit = async (re, m) => dit(await attend(p, (s) => new RegExp(s).test(document.querySelector('.p-cadre').innerText.replace(/\s+/g, ' ')), re), `${m} : ${(await T().catch(() => 'écran absent')).slice(0, 600)}`);
    await p.goto(`http://localhost:${PORT}/map.html${mac ? '' : '#bat=62'}`); await attend(p, () => !!(window.AWW && window.AWW_kit && window.AWW_kit.ouvre));
    if (mac) await p.evaluate(async () => { await window.AWW_loadPrep(); window.AWW_LASTTRIP = [{ totMin: 120, altLeg: { min: 20 }, f: {}, legs: [], depT: new Date() }]; window.AWW_kit.ouvre('sol'); });
    if (!await attend(p, () => !!document.querySelector('.p-cadre [data-s="go"]'), null, 20000)) { dit(false, 'écran absent'); return ctx.close(); }
    if (mac) await voit('Suffit : 3 h \\d\\d d\'autonomie pour 2 h 20 de vol.*71 % maintenant', 'batterie lue par Chrome');   // 9 points en 30 min, comptés 10 : 183 min avant 10 %
    else { await voit('Dernière lecture : 62 %', 'charge donnée par le lien'); await p.fill('[name="p"]', '61'); await p.click('.s-f button'); await voit('Dernière lecture : 61 %.*deux lectures', 'charge tapée, trop tôt pour conclure'); }
    await p.click('[data-s="go"]'); await voit(mac ? 'GPS précis à 12 m' : 'GPS refusé', 'GPS'); await voit('Test en cours', 'son pas encore confirmé, donc rien de prêt'); dit(!/est prêt/.test(await T()), 'prêt avant la fin');
    if (mac) { await p.waitForTimeout(1500); dit(await p.evaluate(() => window.__dit.length === 1), 'voix non lancée'); }
    await p.click('[data-s="son"][data-v="0"]'); if (mac) await p.click('[data-s="voix"][data-v="0"]'); await voit(mac ? '\\d points? à revoir.*reste allumé.*Recommencer' : 'à revoir.*Jamais.*Recommencer', 'bilan');
    if (!mac) await voit('pas de voix française', 'voix absente');
    dit(await p.evaluate(() => { const c = document.querySelector('.p-corps'); return c.scrollWidth <= c.clientWidth + 1 && [...c.querySelectorAll('button')].every((b) => b.getBoundingClientRect().height >= 44); }), 'écran trop large ou bouton de moins de 44 px');
    if (SHOT) await p.screenshot({ path: `${SHOT}-${qui}.png` });
    dit(await p.evaluate(() => { const S = window.AWW_sol; return S.bilan(60).lv === (innerWidth > 800 ? 0 : 1); }), 'bilan pour « En vol »'); await ctx.close();
  })); await br.close();
}
server.close(); if (problems.length) { console.log(problems.join('\n')); process.exit(1); } console.log('OK : test au sol et autonomie de la batterie.');
