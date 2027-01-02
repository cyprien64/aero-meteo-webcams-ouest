// Et si j'étais parti ? et Calendrier du ciel : archive METAR fabriquée (aucun accès réseau), vol annulé jugé après coup, archive en panne, bilan ; grille, mois, terrain sans METAR.
// Usage : node tests/parti_test.mjs [dossier du site] [port]. CHROMIUM_PATH ; SHOT=<préfixe>.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
const ROOT = process.argv[2] || '.', PORT = +(process.argv[3] || 8797), SHOT = process.env.SHOT, TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2' };
const server = createServer(async (q, r) => { const p = normalize(decodeURIComponent(new URL(q.url, 'http://x').pathname)); try { const b = await readFile(join(ROOT, p)); r.writeHead(200, { 'Content-Type': TYPES[extname(p)] || 'application/octet-stream' }); r.end(b); } catch { r.writeHead(404); r.end(); } }).listen(PORT);
let pw; try { pw = await import('playwright'); } catch { pw = await import('playwright-core'); }
const problems = [], dit = (ok, m) => { if (!ok) problems.push(m); }, H = 36e5, demandes = []; let mode = 'brouillard';
// archive : Pau au beau temps, Biarritz dans le brouillard à l'heure de l'arrivée (mode brouillard)
const archive = (u) => { const q = u.searchParams, t0 = Date.parse(q.get('sts')), t1 = Date.parse(q.get('ets')), L = ['station,valid,metar']; for (const i of q.getAll('station')) for (let t = Math.ceil(t0 / H) * H; t < t1; t += H) { const d = new Date(t).toISOString(), z = `${d.slice(8, 10)}${d.slice(11, 13)}00Z`; L.push(`${i},${d.slice(0, 16).replace('T', ' ')},${i} ${z} 24005KT ${mode === 'brouillard' && i === 'LFBZ' ? '0600 FG VV002' : 'CAVOK'} 12/08 Q1018`); } return L.join('\n'); };
const br = await pw.chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
const ctx = await br.newContext({ serviceWorkers: 'block', locale: 'fr-FR', timezoneId: 'Europe/Paris', viewport: { width: 390, height: 844 }, deviceScaleFactor: SHOT ? 2 : 1, hasTouch: true, isMobile: true }); ctx.setDefaultTimeout(20000);
await ctx.route((u) => !u.href.startsWith(`http://localhost:${PORT}/`) && u.protocol !== 'blob:', (r) => { const u = new URL(r.request().url()); if (u.hostname !== 'mesonet.agron.iastate.edu') return r.abort(); demandes.push(u); return mode === 'panne' ? r.fulfill({ status: 503, headers: { 'Access-Control-Allow-Origin': '*' }, body: 'slow down' }) : r.fulfill({ contentType: 'text/plain', headers: { 'Access-Control-Allow-Origin': '*' }, body: archive(u) }); });
await ctx.addInitScript(() => { localStorage.setItem('aww.tourDone', '1'); localStorage.setItem('aww.debut', '"carte"'); localStorage.setItem('aww.newsSeen', '999'); });
const p = await ctx.newPage(), errs = []; p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => { if (m.type() === 'error' && /écran|Assertion|parti|calendrier/.test(m.text())) errs.push(m.text()); });
const attend = async (f, ms, a) => { for (const t = Date.now(); Date.now() - t < ms;) { if (await p.evaluate(f, a).catch(() => false)) return true; await new Promise((r) => setTimeout(r, 120)); } return false; };
const boite = (s) => p.locator(`.p-cadre:last-of-type ${s}`), texte = () => p.innerText('.p-cadre:last-of-type .p-corps'), dedans = (re, ms = 12000) => attend((x) => new RegExp(x).test((document.querySelector('.p-cadre:last-of-type .p-corps') || { innerText: '' }).innerText), ms, re), photo = async (n) => { if (SHOT) await p.screenshot({ path: `${SHOT}-${n}.png` }); };
const ouvre = (k, dep) => p.evaluate(([e, t]) => { const T = t && [{ f: { dep: 'LFBP', arr: 'LFBZ' }, depT: new Date(t), eta: new Date(t + 36e5), legs: [] }]; window.AWW_kit.ouvre(e, T || undefined); }, [k, dep]);
try {
  await p.goto(`http://localhost:${PORT}/map.html`); dit(await attend(() => !!(window.AWW_kit && window.AWW_kit.ouvre && window.AWW.aptByIcao && window.AWW.aptByIcao.LFBZ), 20000), 'site non chargé');
  await p.evaluate(() => { const M = window.AWW.metars; for (const k of Object.keys(M)) delete M[k]; for (const i of ['LFBP', 'LFBZ']) M[i] = window.AWW.parseMetar(`${i} 051200Z 24005KT CAVOK 12/08 Q1018`); });
  await ouvre('parti'); dit(await dedans('Aucun vol annulé'), 'écran vide non expliqué'); await p.keyboard.press('Escape');
  // vol annulé, pas encore l'heure : rien n'est demandé
  await ouvre('parti', Date.now() + 5 * H); await boite('[data-w="autre"]').click(); dit(await dedans('Réponse une heure après'), 'vol à venir mal annoncé'); dit(!demandes.length, 'archive lue avant l\'heure'); await boite('[data-a="oter"]').click(); dit(await dedans('Aucun vol annulé'), 'vol non retiré'); await p.keyboard.press('Escape');
  // archive en panne, puis lue : brouillard à l'arrivée
  const hier = Math.floor(Date.now() / H) * H - 24 * H; mode = 'panne'; await ouvre('parti', hier); await boite('[data-w="meteo"]').click(); dit(await dedans('Archive non lue'), 'panne de l\'archive non dite'); await p.keyboard.press('Escape');
  mode = 'brouillard'; await ouvre('parti'); dit(await dedans('Mauvais temps confirmé'), `brouillard non vu : ${(await texte()).slice(0, 400)}`); let t = await texte(); dit(/LFBZ\s*arrivée LFBZ/.test(t) && /visibilité 0,6 km, plafond 200 ft/.test(t) && /t'a donné raison/.test(t) && /Un METAR décrit/.test(t), `réponse incomplète : ${t.slice(0, 600)}`);
  const u = demandes.at(-1).searchParams; dit(u.getAll('station').sort().join() === 'LFBP,LFBZ' && [...u.keys()].every((k) => /^(station|data|sts|ets|tz|format|missing|trace|report_type)$/.test(k)), `demande inattendue : ${u}`); await photo('parti'); await p.keyboard.press('Escape');
  // beau temps : aucune incitation à partir ; déjà jugé : plus de demande
  mode = 'beau'; await ouvre('parti', hier - 48 * H); await boite('[data-w="meteo"]').click(); dit(await dedans('Le temps est resté bon'), 'beau temps non vu'); t = await texte(); dit(/restait un choix sûr/.test(t) && !/tort/.test(t), 'mots imprudents'); const n = demandes.length; await p.keyboard.press('Escape'); await ouvre('parti'); await dedans('Mes annulations'); dit(demandes.length === n, 'archive relue pour rien'); await p.keyboard.press('Escape');
  // calendrier
  await p.evaluate(() => window.AWW_kit.ouvre('calendrier', 'LFBP')); dit(await dedans('meilleur moment'), `calendrier vide : ${(await texte()).slice(0, 300)}`); dit(await boite('.ca-m').count() === 12 && await boite('.ca-m i').count() === 288, 'grille incomplète'); await photo('calendrier');
  await boite('[data-m="6"]').click(); dit(await dedans('En juillet'), 'mois non changé'); await boite('[data-c="0,12"]').click(); dit(await dedans('12 h à 13 h'), 'case non lue'); await boite('[data-q="c"]').click(); dit(await dedans('temps confortable'), 'couche non changée');
  await boite('.ca-ou select').selectOption('LFCL'); dit(await dedans('D\'après'), 'station voisine non dite'); await photo('voisin'); const large = await p.evaluate(() => { const c = document.querySelector('.p-cadre:last-of-type .p-corps'); return c.scrollWidth - c.clientWidth; }); dit(large <= 1, `déborde de ${large} px`);
} catch (e) { problems.push(e.message.split('\n')[0]); }
if (errs.length) problems.push(...errs.slice(0, 4)); await br.close(); server.close();
if (problems.length) { console.error('ÉCHEC :\n- ' + problems.join('\n- ')); process.exit(1); } console.log('OK : vols annulés jugés sur les METAR réels, archive en panne dite, calendrier du ciel lu et réglable.');
