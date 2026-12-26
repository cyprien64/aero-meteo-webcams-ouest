// « Répéter ce vol » (vol à blanc, examinateur, survol 3D) sur une vraie préparation LFBP → LFBZ, sans réseau extérieur (Open-Meteo répond 429, tuiles d'altitude fabriquées).
// Usage : node tests/repeter_test.mjs [dossier du site] [port]. BROWSERS=chromium,webkit ; CHROMIUM_PATH ; SEUL=blanc,examen,survol ; SHOT=<préfixe> pour garder des captures ; RELIEF=vrai : vraies tuiles d'altitude, pour regarder l'image.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { deflateSync } from 'node:zlib';
import { extname, join, normalize } from 'node:path';
process.env.TZ = 'UTC';
const ROOT = process.argv[2] || '.', PORT = +(process.argv[3] || 8797), SHOT = process.env.SHOT, SEUL = (process.env.SEUL || 'blanc,examen,survol').split(',');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png' };
const server = createServer(async (q, r) => { const p = normalize(decodeURIComponent(new URL(q.url, 'http://x').pathname)).replace(/^(\.\.[/\\])+/, '');
  try { const b = await readFile(join(ROOT, p.endsWith('/') ? p + 'index.html' : p)); r.writeHead(200, { 'Content-Type': TYPES[extname(p)] || 'application/octet-stream' }); r.end(b); } catch { r.writeHead(404); r.end(); } }).listen(PORT);
let pw; try { pw = await import('playwright'); } catch { pw = await import('playwright-core'); }
const problems = [], CLOCK = '2026-12-26T19:47:00Z', VOL = { dep: 'LFBP', arr: 'LFBZ', ft: 2500, m1: 75, m2: 70, m3: 0, fuel: 80, time: '2026-12-28T13:00:00.000Z' };

// tuile Terrarium 256 × 256 : plaine à 200 m et une colline de 1 000 m au milieu de chaque tuile
const crc = (b) => { let c = ~0; for (const x of b) { c ^= x; for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (c & 1 ? 0xEDB88320 : 0); } return ~c >>> 0; };
const bloc = (t, d) => { const h = Buffer.concat([Buffer.from(t), d]), o = Buffer.alloc(d.length + 12); o.writeUInt32BE(d.length, 0); h.copy(o, 4); o.writeUInt32BE(crc(h), d.length + 8); return o; };
const TUILE = (() => { const raw = Buffer.alloc(256 * 769); for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) { const m = 200 + Math.round(1000 * Math.max(0, 1 - Math.hypot(x - 128, y - 128) / 40)), v = m + 32768, o = y * 769 + 1 + x * 3; raw[o] = v >> 8; raw[o + 1] = v & 255; }
  const i = Buffer.alloc(13); i.writeUInt32BE(256, 0); i.writeUInt32BE(256, 4); i[8] = 8; i[9] = 2; return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), bloc('IHDR', i), bloc('IDAT', deflateSync(raw)), bloc('IEND', Buffer.alloc(0))]); })();

async function prepare(br, o, tuiles = true) {
  const ctx = await br.newContext({ serviceWorkers: 'block', locale: 'fr-FR', timezoneId: 'UTC', ...o }); ctx.setDefaultTimeout(20000); const dehors = [];
  await ctx.route((u) => !u.href.startsWith(`http://localhost:${PORT}/`), (r) => { const u = r.request().url();
    if (/open-meteo\.com/.test(u)) return r.fulfill({ status: 429, contentType: 'application/json', body: '{"error":true}' });
    if (/elevation-tiles-prod/.test(u)) { dehors.push(u); if (process.env.RELIEF === 'vrai') return r.continue(); return tuiles ? r.fulfill({ contentType: 'image/png', headers: { 'Access-Control-Allow-Origin': '*' }, body: TUILE }) : r.abort(); }
    return r.abort(); });
  await ctx.addInitScript(() => { localStorage.setItem('aww.tourDone', '1'); localStorage.setItem('aww.newsSeen', '999'); });
  await ctx.clock.install({ time: new Date(CLOCK) });
  const p = await ctx.newPage(), errs = []; p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => { if (m.type() === 'error' && /écran|Assertion|à blanc|survol/.test(m.text())) errs.push(m.text()); });
  await p.goto(`http://localhost:${PORT}/map.html?skin=redesign#vol=${Buffer.from(JSON.stringify(VOL)).toString('base64url')}`);
  if (!await attend(p, () => !!document.querySelector('.r-haut [data-a="repeter"]'), 45000, 20000)) throw new Error('pas de résultat pour LFBP → LFBZ');
  return { ctx, p, errs, dehors };
}
// attend une condition ; pas : temps simulé à avancer entre deux essais
async function attend(p, f, ms = 20000, pas = 0, a) { for (const t = Date.now(); Date.now() - t < ms;) { if (await p.evaluate(f, a).catch(() => false)) return true; if (pas) await p.clock.runFor(pas).catch(() => {}); await new Promise((r) => setTimeout(r, pas ? 40 : 120)); } return false; }
const T = (p, s) => p.evaluate((x) => { const e = document.querySelector(x); return e && e.getClientRects().length ? e.innerText.replace(/\s+/g, ' ').trim() : ''; }, s);
const tailles = (p, s) => p.evaluate((x) => { const z = document.querySelector(x), W = innerWidth; return [...z.querySelectorAll('button')].filter((b) => b.getClientRects().length).map((b) => [b.innerText.slice(0, 20), b.getBoundingClientRect()]).filter(([, r]) => r.height < 43.5 || r.left < -1 || r.right > W + 1).map(([t, r]) => `${t} ${Math.round(r.width)}×${Math.round(r.height)} à ${Math.round(r.left)}`); }, s);

async function blanc(name, br, o, fmt) {
  const dit = (ok, m) => { if (!ok) problems.push(`[${name} ${fmt}] vol à blanc : ${m}`); }, { ctx, p, errs } = await prepare(br, o);
  await p.click('.r-haut [data-a="repeter"]'); await attend(p, () => !!document.querySelector('[data-va="blanc"]')); if (SHOT) await p.screenshot({ path: `${SHOT}-${name}-${fmt}-repeter.png` });
  await p.click('[data-va="blanc"]'); await attend(p, () => !!document.querySelector('[data-n="go"]')); if (SHOT) await p.screenshot({ path: `${SHOT}-${name}-${fmt}-blanc.png` });
  dit(!(await tailles(p, '.p-cadre:last-of-type')).length, `boutons trop petits ou hors écran : ${await tailles(p, '.p-cadre:last-of-type')}`);
  // imprévus choisis, pour un résultat sûr
  await p.evaluate(() => { document.querySelectorAll('.p-cadre .p-fermer').forEach((b) => b.click()); window.AWW_blanc.joue(window.AWW_LASTTRIP, 0, 3, [{ id: 'gps', a: .15 }, { id: 'jauge', a: .55 }, { id: 'ferme', a: .7 }]); });
  dit(await attend(p, () => !!document.querySelector('#envol.b-blanc .b-barre')), 'écran du mode en vol absent');
  dit(/Vol à blanc/.test(await T(p, '.b-barre')), 'bandeau « Vol à blanc » absent');
  await p.click('[data-b="vitesse"]'); await p.click('[data-b="vitesse"]'); dit(/× 30/.test(await T(p, '.b-barre')), `vitesse : ${await T(p, '.b-barre')}`);
  dit(await attend(p, () => { const g = document.querySelector('.v-gps'); return !g.hidden && /Sans GPS/.test(g.innerText); }, 20000, 1000), 'perte du GPS non montrée'); if (SHOT) await p.screenshot({ path: `${SHOT}-${name}-${fmt}-blanc-gps.png` });
  dit(await attend(p, () => /Tes jauges/.test((document.querySelector('.b-fiche:not([hidden])') || {}).innerText || ''), 20000, 1000), 'imprévu « jauges » absent'); const lu = +(/Tu lis (\d+) L/.exec(await T(p, '.b-fiche')) || [])[1]; dit(lu > 40 && lu < 70, `jauges : ${lu} L`);
  if (SHOT) await p.screenshot({ path: `${SHOT}-${name}-${fmt}-blanc-jauges.png` });
  await p.click('.b-fiche [data-c="lu"]'); await p.click('#envol [data-a="essence"]'); for (let i = 0; i < 40 && parseInt(await T(p, '.v-litres'), 10) > lu; i++) await p.click('#envol [data-pas="-1"]'); await p.click('#envol [data-a="lu"]');
  dit(await attend(p, () => /ne peut plus/.test((document.querySelector('.b-fiche:not([hidden])') || {}).innerText || ''), 20000, 1000), 'imprévu « terrain fermé » absent');
  await p.click('.b-fiche [data-c="derouter"]'); const l1 = await T(p, '.b-fiche'); dit(!/LFBZ/.test(l1) && (l1.match(/ NM au /g) || []).length === 5, `terrains proposés : ${l1.slice(0, 200)}`); if (SHOT) await p.screenshot({ path: `${SHOT}-${name}-${fmt}-blanc-terrains.png` });
  await p.click('.b-fiche [data-c="retour"]'); dit(/ne peut plus/.test(await T(p, '.b-fiche')), 'retour aux choix impossible'); await p.click('.b-fiche [data-c="derouter"]'); const id = await p.evaluate(() => document.querySelector('.b-fiche [data-t]').dataset.t); await p.click('.b-fiche [data-t]');
  dit(await attend(p, () => !!document.querySelector('.b-bilan'), 30000, 1000), 'bilan absent'); const f = await T(p, '.p-cadre'); if (SHOT) await p.screenshot({ path: `${SHOT}-${name}-${fmt}-blanc-bilan.png` });
  dit(f.includes(`Posé à ${id}`) && /position estimée par le site était à \d+\.\d NM/.test(f) && new RegExp(`${lu} L pour ${lu} L lus`).test(f) && f.includes(`Déroutement vers ${id}`), `bilan : ${f.slice(0, 700)}`); dit((f.match(/ne peut plus/g) || []).length === 1, 'décision comptée deux fois');
  dit(await p.evaluate(() => !(JSON.parse(localStorage.getItem('aww.envol')) || {}).on && !localStorage.getItem('aww.apres.vols') && !(JSON.parse(localStorage.getItem('aww.envolTrace')) || []).length), 'un vol à blanc a laissé des traces sur l\'appareil');
  await p.keyboard.press('Escape'); dit(await p.evaluate(() => !document.querySelector('.p-cadre') && !document.querySelector('#envol')), 'Échap ne ferme pas le bilan');
  // un vrai vol en cours : jamais de vol à blanc par-dessus
  const refus = await p.evaluate(async () => { localStorage.setItem('aww.envol', JSON.stringify({ on: true, t: Date.now() })); const r = await window.AWW_envolBlanc([], {}); localStorage.removeItem('aww.envol'); return r; }); dit(refus === null, 'vol à blanc accepté pendant un vrai vol');
  if (errs.length) problems.push(`[${name} ${fmt}] vol à blanc, erreurs JS : ${[...new Set(errs)].join(' | ')}`); await ctx.close();
}

async function examen(name, br, o, fmt) {
  const dit = (ok, m) => { if (!ok) problems.push(`[${name} ${fmt}] examinateur : ${m}`); }, { ctx, p, errs } = await prepare(br, o);
  await p.click('.r-haut [data-a="repeter"]'); await attend(p, () => !!document.querySelector('[data-va="examen"]')); await p.click('[data-va="examen"]'); await attend(p, () => !!document.querySelector('[data-e="go"]'));
  // chaque réponse vient de la préparation : comparée ici à ce que le site affiche
  const x = await p.evaluate(() => { const b = window.AWW_LASTTRIP[0], r = window.AWW_examen.questions(b); return { r, tot: b.totMin, req: b.reqFuel, reste: b.loaded - b.totFuel, masse: b.mb.mass }; }), q = (re) => x.r.Q.find((y) => re.test(y.q)) || {};
  dit(q(/Combien de temps/).v === Math.round(x.tot) && q(/au minimum/).v === Math.round(x.req) && q(/te reste-t-il/).v === Math.round(x.reste) && q(/masse/).v === Math.round(x.masse), 'réponses différentes de la préparation');
  dit(q(/arrivant à LFBZ \(TWR/).v === '118.705', `fréquence : ${JSON.stringify(q(/arrivant/))}`); dit(x.r.manque.includes('vent en altitude') && x.r.manque.includes('terrain de dégagement') && !x.r.Q.some((y) => /cap magnétique/.test(y.q)), `données absentes : ${x.r.manque}`);
  dit(x.r.Q.every((y) => y.t !== 'choix' || (y.L.includes(y.v) && new Set(y.L).size === y.L.length && y.L.length > 1)) && x.r.Q.every((y) => !/undefined|NaN|null/.test([y.q, y.dit || '', ...(y.L || [])].join(' '))), 'question mal formée');
  await p.click('[data-e="go"]'); let vues = 0, justes = 0, ill = false;
  for (let i = 0; i < 12 && await p.$('.e-q'); i++) {
    const t = await T(p, '.e-q h3'), Q = x.r.Q.find((y) => y.q === t); vues++; if (SHOT && i < 3) await p.screenshot({ path: `${SHOT}-${name}-${fmt}-examen${i}.png` });
    dit(!(await tailles(p, '.p-cadre:last-of-type')).length, `boutons : ${await tailles(p, '.p-cadre:last-of-type')}`);
    if (await p.$('[data-e="voir"]')) { await p.click('[data-e="voir"]'); await p.click('[data-e="oui"]'); justes++; continue; }
    if (await p.$('.e-choix')) { await p.evaluate((v) => [...document.querySelectorAll('.e-choix button')].find((b) => b.textContent === v).click(), Q.v); justes++; }
    else { if (!ill) { ill = true; await p.fill('.e-q input', 'euh'); await p.keyboard.press('Enter'); dit(/Écris/.test(await T(p, '.e-err')), 'réponse illisible acceptée'); }
      const bon = vues % 2, v = Q.t === 'heure' ? `${Math.floor(Q.v / 60)}:${String(Q.v % 60).padStart(2, '0')}` : `${Q.v}`; await p.fill('.e-q input', bon ? v : Q.t === 'heure' ? '3:33' : '99999'); await p.keyboard.press('Enter'); if (bon) justes++; dit((await p.getAttribute('.e-rep', 'data-ok')) === (bon ? '1' : '0'), `« ${t} » : ${v} mal corrigé`); }
    await p.click('[data-e="suite"]');
  }
  const f = await T(p, '.p-cadre:last-of-type'); if (SHOT) await p.screenshot({ path: `${SHOT}-${name}-${fmt}-examen-fin.png` });
  dit(vues === 10 && f.includes(`${justes} sur 10`) && /Pas demandé.*vent en altitude/.test(f), `bilan (${vues} questions, ${justes} justes) : ${f.slice(0, 300)}`);
  if (errs.length) problems.push(`[${name} ${fmt}] examinateur, erreurs JS : ${[...new Set(errs)].join(' | ')}`); await ctx.close();
}

async function survol(name, br, o, fmt) {
  const dit = (ok, m) => { if (!ok) problems.push(`[${name} ${fmt}] survol : ${m}`); }, { ctx, p, errs, dehors } = await prepare(br, o); dehors.length = 0;
  await p.evaluate(() => window.AWW_kit.ouvre('survol', window.AWW_LASTTRIP)); if (await p.evaluate(() => !document.createElement('canvas').getContext('webgl'))) { dit(name !== 'chromium', 'Chromium sans WebGL : le survol n\'a pas été vérifié'); dit(await attend(p, () => /ne permet pas/.test((document.querySelector('.p-vide') || {}).innerText || ''), 9000, 100), 'sans WebGL : message absent'); await ctx.close(); return; }
  if (!await attend(p, () => !!document.querySelector('.s-vue[data-pret]'), 25000, 100)) { problems.push(`[${name} ${fmt}] survol : vue jamais prête, « ${await T(p, '.s-etat')} » ${errs.join(' | ')}`); await ctx.close(); return; }
  dit(dehors.length > 4 && dehors.length <= 42 && new Set(dehors).size === dehors.length, `${dehors.length} tuiles d'altitude demandées`); dit(await attend(p, () => +document.querySelector('.s-vue').dataset.x > .5, 20000, 200), 'la lecture n\'avance pas'); await p.click('[data-s="lire"]');
  // l'image contient bien un sol et un ciel, pas une couleur unie
  const couleurs = async () => { const b = (await p.locator('.s-vue').screenshot()).toString('base64'); return p.evaluate(async (d) => { const i = new Image(); i.src = `data:image/png;base64,${d}`; await i.decode(); const c = document.createElement('canvas'); c.width = 60; c.height = 60; const g = c.getContext('2d'); g.drawImage(i, 0, 0, 60, 60); const x = g.getImageData(0, 0, 60, 60).data, S = new Set(); for (let k = 0; k < x.length; k += 4) S.add(`${x[k] >> 4},${x[k + 1] >> 4},${x[k + 2] >> 4}`); return S.size; }, b); };
  for (const v of ['suite', 'poste', 'haut']) { await p.click(`[data-v="${v}"]`); await p.$eval('.s-bas input', (e) => { e.value = 520; e.dispatchEvent(new Event('input', { bubbles: true })); }); await attend(p, () => Math.abs(+document.querySelector('.s-vue').dataset.x / 48.9 - .52) < .02, 8000, 50); const n = await couleurs(); dit(n > 12, `vue « ${v} » presque vide (${n} couleurs)`); if (SHOT) await p.screenshot({ path: `${SHOT}-${name}-${fmt}-survol-${v}.png` }); }
  dit(/LFBP/.test(await T(p, '.s-noms')) && /LFBZ/.test(await T(p, '.s-noms')), `noms des points : ${await T(p, '.s-noms')}`); const i = await T(p, '.s-info'); dit(/Altitude prévue 2500 ft/.test(i) && /Sol \d+ ft/.test(i) && / dans [\d.]+ NM/.test(i), `informations : ${i}`);
  const avant = await p.getAttribute('.s-noms span', 'style'); await p.focus('.s-vue'); await p.keyboard.press('ArrowRight'); await p.keyboard.press('ArrowRight'); dit(await attend(p, (a) => (document.querySelector('.s-noms span') || {}).getAttribute('style') !== a, 5000, 50, avant), 'les flèches ne tournent pas la vue');
  dit(!(await tailles(p, '.p-cadre:last-of-type')).length, `boutons : ${await tailles(p, '.p-cadre:last-of-type')}`); await p.keyboard.press('Escape'); dit(!await p.$('.p-cadre'), 'Échap ne ferme pas le survol');
  if (errs.length) problems.push(`[${name} ${fmt}] survol, erreurs JS : ${[...new Set(errs)].join(' | ')}`); await ctx.close();
  if (fmt === 'iphone') {   // sans réseau : pas de sol inventé
    const x = await prepare(br, o, false); await x.p.evaluate(() => window.AWW_kit.ouvre('survol', window.AWW_LASTTRIP)); dit(await attend(x.p, () => /Relief non chargé/.test((document.querySelector('.s-etat') || {}).innerText || ''), 15000, 100) && !await x.p.$('.s-vue[data-pret]'), 'sans tuiles : le relief manquant n\'est pas dit'); await x.ctx.close();
  }
}

const JEUX = { blanc, examen, survol }, FORMATS = [['iphone', { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, colorScheme: 'light' }], ['mac', { viewport: { width: 1440, height: 900 }, colorScheme: 'dark' }]];
for (const name of (process.env.BROWSERS || 'chromium').split(',')) {
  const br = await pw[name].launch(name === 'chromium' ? { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'], ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}) } : {});   // 3D logicielle : le survol doit vraiment être dessiné
  await Promise.all(SEUL.filter((k) => JEUX[k]).flatMap((k) => FORMATS.map(async ([f, o]) => { try { await JEUX[k](name, br, o, f); } catch (e) { problems.push(`[${name} ${f}] ${k} interrompu : ${e.message.split('\n').slice(0, 3).join(' ')}`); } })));
  await br.close();
}
server.close();
if (problems.length) { console.log(`${problems.length} problème(s) :\n - ${problems.join('\n - ')}\nÉCHEC.`); process.exit(1); }
console.log(`OK : ${SEUL.join(', ')} vérifiés sur téléphone et ordinateur.`);
