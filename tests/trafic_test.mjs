// « Avions autour du terrain », « VAC modifiées » et « Signaler les pannes tout seul », serveur simulé.
// Usage : node tests/trafic_test.mjs [dossier du site] [port]. BROWSERS=chromium,webkit ; CHROMIUM_PATH ; SHOT=<préfixe>.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
const ROOT = process.argv[2] || '.', PORT = +(process.argv[3] || 8793), SHOT = process.env.SHOT, TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png' };
const server = createServer(async (q, r) => { try { const p = normalize(decodeURIComponent(new URL(q.url, 'http://x').pathname)).replace(/^(\.\.[/\\])+/, ''); const b = await readFile(join(ROOT, p)); r.writeHead(200, { 'Content-Type': TYPES[extname(p)] || 'application/octet-stream' }); r.end(b); } catch { r.writeHead(404); r.end(); } }).listen(PORT);
let pw; try { pw = await import('playwright'); } catch { pw = await import('playwright-core'); }
const attend = async (p, f, ms = 12000) => { for (const t = Date.now(); Date.now() - t < ms;) { if (await p.evaluate(f).catch(() => false)) return true; await new Promise((r) => setTimeout(r, 150)); } return false; };
const problems = [], AC = [{ r: 'F-TEST', ty: 'DR40', sol: false, alt: 2480, gs: 100, trk: 180, vs: -500, la: 43.48, lo: -.42, age: 3 }, { r: '<img src=x>', ty: '', sol: true, alt: null, gs: 0, trk: null, vs: null, la: 43.381, lo: -.419, age: 20 }];
async function lance(nav, w) {
  const br = await pw[nav].launch(nav === 'chromium' && process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}), dit = (ok, m) => { if (!ok) problems.push(`[${nav} ${w}] ${m}`); };
  try {
    const ctx = await br.newContext({ viewport: { width: w, height: 844 }, locale: 'fr-FR', serviceWorkers: 'block' }), p = await ctx.newPage(), envois = []; let casse = false; ctx.setDefaultTimeout(15000);
    await ctx.route((u) => u.hostname !== 'localhost', (r) => { const u = r.request().url(), H = { 'Access-Control-Allow-Origin': '*' };
      if (/workers\.dev\/trafic/.test(u)) return casse ? r.fulfill({ status: 502, headers: H, json: { error: 'x' } }) : r.fulfill({ status: 200, headers: H, json: { t: Date.now(), l: AC, haut: 2 } });
      if (/workers\.dev\/panne/.test(u)) { if (r.request().method() === 'POST') { envois.push(r.request().postData()); return r.fulfill({ status: 200, headers: H, json: { ok: true } }); } return r.fulfill({ status: 200, headers: H, json: { l: [{ m: 'x <img src=y>', f: 'a.js:1', v: '115', n: 'Mac', x: 3, t: Date.now() }] } }); }
      return r.abort(); });
    const cyc = new Date(Date.now() - 3 * 864e5).toISOString().slice(0, 10); let idx = { avant: '2026-11-26', cycle: cyc, compares: ['LFBP', 'LFAI', 'LFBT'], rates: ['LFBT'], nouveaux: [], retires: [], data: { LFAI: [{ p: 2, n: 3, chg: 'QFU <b>', av: 'LFAI-2-av.webp', ap: 'LFAI-2-ap.webp' }] } };
    await ctx.route('**/data/airac/**', (r) => (/index\.json/.test(r.request().url()) ? r.fulfill({ status: 200, json: idx }) : r.fulfill({ status: 200, contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="60" height="85"/>' })));
    p.on('console', (m) => { if (m.type() === 'assert') dit(false, m.text()); }); await ctx.addInitScript(() => { localStorage.setItem('aww.tourDone', '1'); localStorage.setItem('aww.newsSeen', '999'); });
    await p.goto(`http://localhost:${PORT}/map.html?skin=redesign`); await p.waitForSelector('#aww-nav'); const T = () => p.evaluate(() => document.querySelector('.p-cadre').innerText.replace(/\s+/g, ' ')), leve = (m) => p.evaluate((x) => { setTimeout(() => { throw new Error(x); }, 0); }, m);
    await leve('avant accord'); await p.waitForTimeout(300); dit(!envois.length, 'panne envoyée sans accord');
    await p.evaluate(() => window.AWW_kit.ouvre('trafic', ['LFBP', 'LFBZ'])); await p.waitForSelector('.f-plan'); let t = await T();
    dit(/2 avions reçus/.test(t) && /F-TEST DR40 6 NM au nord, 2500 ft, descend, 100 kt, vers le terrain/.test(t) && /<img src=x> sur le terrain, au sol \(il y a 20 s\)/.test(t) && /2 plus haut/.test(t) && /pas un anticollision/.test(t) && /adsb\.lol/.test(t), `trafic : ${t}`); dit(await p.evaluate(() => !document.querySelector('.p-cadre img') && document.documentElement.scrollWidth <= innerWidth), 'texte non échappé ou écran trop large'); if (SHOT) await p.screenshot({ path: `${SHOT}-${w}.png` });
    casse = true; await p.click('[data-k="1"]'); await attend(p, () => /Trafic non lu/.test(document.querySelector('.p-cadre').innerText)); t = await T(); dit(/Autour de LFBZ/.test(t) && /pas un ciel vide/.test(t) && !/Aucun avion/.test(t), `serveur en panne : ${t}`); await p.click('.p-fermer');
    idx.cycle = '2020-01-02'; await p.evaluate(() => window.AWW_kit.ouvre('airac', ['LFBP'])); await attend(p, () => /non disponible/.test(document.querySelector('.p-cadre').innerText)); dit(/rien ne dit ici qu'elle n'a pas changé/.test(await T()), `autre cycle : ${await T()}`); await p.click('.p-fermer');
    idx.cycle = cyc; await p.evaluate(() => window.AWW_kit.ouvre('airac', ['LFBP', 'LFBT', 'LFAI', 'LFBZ'])); await p.waitForSelector('[data-i="LFAI"]'); t = await T(); dit(/LFBP[^:]*: inchangée/.test(t) && /LFBT[^:]*: non comparée, à vérifier/.test(t) && /LFBZ[^:]*: non comparée, à vérifier/.test(t) && /1 VAC modifiée sur 3/.test(t), `VAC modifiées : ${t}`);
    await p.click('[data-i="LFAI"]'); t = await T(); dit(/Page 2, 3 zones entourées/.test(t) && /Écrit par le SIA : QFU <b>/.test(t) && /Avant/.test(t) && /Maintenant/.test(t) && await p.evaluate(() => document.querySelectorAll('.q-deux img').length === 2 && document.documentElement.scrollWidth <= innerWidth), `carte : ${t}`); if (SHOT) await p.screenshot({ path: `${SHOT}-airac-${w}.png` }); await p.click('.p-fermer');
    await p.evaluate(() => window.AWW_kit.ouvre('panne')); await p.waitForSelector('.n-l li'); t = await T(); dit(/rien n'est envoyé/.test(t) && /x <img src=y>/.test(t) && /3 fois/.test(t), `pannes : ${t}`); await p.click('.p-cadre .p-fort'); await attend(p, () => /Activé/.test(document.querySelector('.p-cadre').innerText));
    const erreur = 'raté "Zoé Martin" 43.38,-0.42 F-HAFF'; await leve(erreur); await leve(erreur); await p.waitForTimeout(500); dit(envois.length === 1 && !/Zoé|43\.38|HAFF/.test(envois[0]) && /"v":"\d+"/.test(envois[0]), `envoi : ${envois.length} ${envois[0]}`);
    await p.reload(); dit(await attend(p, () => !!window.AWW_panne), 'pannes non surveillées après rechargement'); await leve('seconde'); await p.waitForTimeout(500); dit(envois.length === 2, `après rechargement : ${envois.length} envoi(s)`);
  } catch (e) { dit(false, e.message.slice(0, 300)); }
  await br.close();
}
await Promise.all((process.env.BROWSERS || 'chromium').split(',').flatMap((n) => [390, 1440].map((w) => lance(n, w))));
server.close(); if (problems.length) { console.log(problems.join('\n')); process.exit(1); } console.log('OK : trafic autour du terrain, VAC modifiées et pannes signalées.');
