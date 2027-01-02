// « Répéter ce vol » (vol à blanc, examinateur, survol 3D, retour un autre jour) et les autres écrans branchés, sur une vraie préparation LFBP → LFBZ, sans réseau extérieur (Open-Meteo répond 429, tuiles d'altitude fabriquées).
// Usage : node tests/repeter_test.mjs [dossier du site] [port]. BROWSERS=chromium,webkit ; CHROMIUM_PATH ; SEUL=blanc,examen,survol,sejour,ecrans,tutos,minuit ; TUTOS=vol,meteo… ; SHOT=<préfixe> pour garder des captures ; RELIEF=vrai : vraies tuiles d'altitude, pour regarder l'image.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { deflateSync } from 'node:zlib';
import { extname, join, normalize } from 'node:path';
process.env.TZ = 'UTC';
const ROOT = process.argv[2] || '.', PORT = +(process.argv[3] || 8797), SHOT = process.env.SHOT, SEUL = (process.env.SEUL || 'blanc,examen,survol,ciel,tdp,montagne,sejour,depart,ecrans,tutos,minuit').split(',');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png' };
const server = createServer(async (q, r) => { const p = normalize(decodeURIComponent(new URL(q.url, 'http://x').pathname)).replace(/^(\.\.[/\\])+/, '');
  try { const b = await readFile(join(ROOT, p.endsWith('/') ? p + 'index.html' : p)); r.writeHead(200, { 'Content-Type': TYPES[extname(p)] || 'application/octet-stream' }); r.end(b); } catch { r.writeHead(404); r.end(); } }).listen(PORT);
let pw; try { pw = await import('playwright'); } catch { pw = await import('playwright-core'); }
const inconnus = SEUL.filter((k) => !/^(blanc|examen|survol|ciel|tdp|montagne|sejour|depart|ecrans|tutos|minuit)$/.test(k)); if (inconnus.length) { console.error(`Jeu inconnu : ${inconnus}`); process.exit(1); }   // jamais « OK » pour un jeu qui n'existe pas
const problems = [], CLOCK = '2026-12-26T19:47:00Z', VOL = { dep: 'LFBP', arr: 'LFBZ', ft: 2500, m1: 75, m2: 70, m3: 0, fuel: 80, time: '2026-12-28T13:00:00.000Z' };

// tuile Terrarium 256 × 256 : plaine à 200 m et une colline de 1 000 m au milieu de chaque tuile
const crc = (b) => { let c = ~0; for (const x of b) { c ^= x; for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (c & 1 ? 0xEDB88320 : 0); } return ~c >>> 0; };
const bloc = (t, d) => { const h = Buffer.concat([Buffer.from(t), d]), o = Buffer.alloc(d.length + 12); o.writeUInt32BE(d.length, 0); h.copy(o, 4); o.writeUInt32BE(crc(h), d.length + 8); return o; };
const faitTuile = (alt) => { const raw = Buffer.alloc(256 * 769); for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) { const m = alt(x, y), v = m + 32768, o = y * 769 + 1 + x * 3; raw[o] = v >> 8; raw[o + 1] = v & 255; }
  const i = Buffer.alloc(13); i.writeUInt32BE(256, 0); i.writeUInt32BE(256, 4); i[8] = 8; i[9] = 2; return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), bloc('IHDR', i), bloc('IDAT', deflateSync(raw)), bloc('IEND', Buffer.alloc(0))]); };
const TUILE = faitTuile((x, y) => 200 + Math.round(1000 * Math.max(0, 1 - Math.hypot(x - 128, y - 128) / 40))), PLATEAU = faitTuile(() => 1500);

const PREV = { temperature_2m: 12, dew_point_2m: 4, cloud_cover_low: 10, visibility_hm: 240, precipitation: 0, weather_code: 1, wind_speed_10m: 7, wind_direction_10m: 260, wind_gusts_10m: 12, wind_speed_180m: 11, wind_direction_180m: 265, cape: 0, wind_speed_925hPa: 12, wind_direction_925hPa: 270, wind_speed_850hPa: 16, wind_direction_850hPa: 275, wind_speed_700hPa: 24, wind_direction_700hPa: 280 };
const ADWX = { generated: CLOCK, source: 'Prévision fabriquée pour le test', start: `${VOL.time.slice(0, 10)}T00:00`, vars: Object.keys(PREV), data: Object.fromEntries(['LFBP', 'LFBT', 'LFBZ'].map((k) => [k, Object.values(PREV).map((v) => Array(72).fill(v))])) };
async function prepare(br, o, tuiles = true, vent = true, vol = VOL, om = null) {
  const ctx = await br.newContext({ serviceWorkers: 'block', locale: 'fr-FR', timezoneId: 'UTC', ...o }); ctx.setDefaultTimeout(20000); const dehors = [];
  await ctx.route((u) => !u.href.startsWith(`http://localhost:${PORT}/`), (r) => { const u = r.request().url();
    if (om && /open-meteo\.com/.test(u)) return r.fulfill({ contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: JSON.stringify(om(new URL(u))) });
    if (/open-meteo\.com/.test(u)) return r.fulfill({ status: 429, contentType: 'application/json', body: '{"error":true}' });
    if (/elevation-tiles-prod/.test(u)) { dehors.push(u); if (process.env.RELIEF === 'vrai') return r.continue(); return tuiles ? r.fulfill({ contentType: 'image/png', headers: { 'Access-Control-Allow-Origin': '*' }, body: tuiles === true ? TUILE : tuiles }) : r.abort(); }
    if (process.env.RELIEF === 'vrai' && /data\.geopf\.fr/.test(u)) return r.continue();
    return r.abort(); });
  // prévision publiée des terrains (absente du dépôt) : fabriquée, beau temps et vent d'ouest, trois jours à partir du jour du vol
  await ctx.route('**/data/live/runways.json*', (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify({ data: { LFBZ: [{ id: '09/27', h: [89, 269], l: 2250, w: 45, s: 'ASP', closed: false }] } }) }));   // absent du dépôt aussi
  if (vent) await ctx.route('**/data/live/adwx.json*', (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify(ADWX) }));
  await ctx.addInitScript(() => { if (navigator.serviceWorker) navigator.serviceWorker.register = () => new Promise(() => {}); });   // hors ligne coupé : sinon la mise à jour des 30 min simulées appelle un objet vide
  await ctx.addInitScript(() => { localStorage.setItem('aww.tourDone', '1'); localStorage.setItem('aww.debut', '"carte"'); localStorage.setItem('aww.newsSeen', '999'); });
  await ctx.clock.install({ time: new Date(CLOCK) });
  const p = await ctx.newPage(), errs = []; p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => { if (m.type() === 'error' && /écran|Assertion|à blanc|survol|séjour/.test(m.text())) errs.push(m.text()); });
  await p.goto(`http://localhost:${PORT}/map.html?skin=redesign#vol=${Buffer.from(JSON.stringify(vol)).toString('base64url')}`);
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
  const dit = (ok, m) => { if (!ok) problems.push(`[${name} ${fmt}] examinateur : ${m}`); }, { ctx, p, errs } = await prepare(br, o, true, fmt === 'mac');   // téléphone : sans vent, aucune question de cap ne doit être posée
  await p.click('.r-haut [data-a="repeter"]'); await attend(p, () => !!document.querySelector('[data-va="examen"]')); await p.click('[data-va="examen"]'); await attend(p, () => !!document.querySelector('[data-e="go"]'));
  // chaque réponse vient de la préparation : comparée ici à ce que le site affiche
  const x = await p.evaluate(() => { const b = window.AWW_LASTTRIP[0], r = window.AWW_examen.questions(b); return { r, tot: b.totMin, req: b.reqFuel, reste: b.loaded - b.totFuel, masse: b.mb.mass }; }), q = (re) => x.r.Q.find((y) => re.test(y.q)) || {};
  dit(q(/Combien de temps/).v === Math.round(x.tot) && q(/au minimum/).v === Math.round(x.req) && q(/te reste-t-il/).v === Math.round(x.reste) && q(/masse/).v === Math.round(x.masse), 'réponses différentes de la préparation');
  dit(q(/arrivant à LFBZ \(TWR/).v === '118.705', `fréquence : ${JSON.stringify(q(/arrivant/))}`); dit(x.r.manque.includes('vent en altitude') === (fmt !== 'mac') && x.r.manque.includes('terrain de dégagement') && (fmt === 'mac' || !x.r.Q.some((y) => /cap magnétique/.test(y.q))), `données absentes : ${x.r.manque}`);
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
  dit(vues === 10 && f.includes(`${justes} sur 10`) && /Pas demandé/.test(f) && /vent en altitude/.test(f) === (fmt !== 'mac'), `bilan (${vues} questions, ${justes} justes) : ${f.slice(0, 300)}`);
  if (errs.length) problems.push(`[${name} ${fmt}] examinateur, erreurs JS : ${[...new Set(errs)].join(' | ')}`); await ctx.close();
}

async function survol(name, br, o, fmt) {
  const dit = (ok, m) => { if (!ok) problems.push(`[${name} ${fmt}] survol : ${m}`); }, { ctx, p, errs, dehors } = await prepare(br, o); dehors.length = 0; ctx.setDefaultTimeout(60000);   // rendu logiciel lent sur le serveur de tests
  await p.evaluate(() => window.AWW_kit.ouvre('survol', window.AWW_LASTTRIP)); if (await p.evaluate(() => !document.createElement('canvas').getContext('webgl'))) { dit(name !== 'chromium', 'Chromium sans WebGL : le survol n\'a pas été vérifié'); dit(await attend(p, () => /ne permet pas/.test((document.querySelector('.p-vide') || {}).innerText || ''), 9000, 100), 'sans WebGL : message absent'); await ctx.close(); return; }
  if (!await attend(p, () => !!document.querySelector('.s-vue[data-pret]'), 25000, 100)) { problems.push(`[${name} ${fmt}] survol : vue jamais prête, « ${await T(p, '.s-etat')} » ${errs.join(' | ')}`); await ctx.close(); return; }
  dit(dehors.length > 4 && dehors.length <= 42 && new Set(dehors).size === dehors.length, `${dehors.length} tuiles d'altitude demandées`); dit(await attend(p, () => +document.querySelector('.s-vue').dataset.x > .5, 20000, 200), 'la lecture n\'avance pas'); await p.click('[data-s="lire"]');
  // l'image contient bien un sol et un ciel, pas une couleur unie
  const couleurs = async () => { const b = (await p.locator('.s-vue').screenshot()).toString('base64'); return p.evaluate(async (d) => { const i = new Image(); i.src = `data:image/png;base64,${d}`; await i.decode(); const c = document.createElement('canvas'); c.width = 60; c.height = 60; const g = c.getContext('2d'); g.drawImage(i, 0, 0, 60, 60); const x = g.getImageData(0, 0, 60, 60).data, S = new Set(); for (let k = 0; k < x.length; k += 4) S.add(`${x[k] >> 4},${x[k + 1] >> 4},${x[k + 2] >> 4}`); return S.size; }, b); };
  for (const v of ['suite', 'poste', 'panne', 'haut']) { await p.click(`[data-v="${v}"]`); await p.$eval('.s-bas input', (e) => { e.value = 520; e.dispatchEvent(new Event('input', { bubbles: true })); }); await attend(p, () => Math.abs(+document.querySelector('.s-vue').dataset.x / 48.9 - .52) < .02, 8000, 50); const n = await couleurs(); dit(n > 12, `vue « ${v} » presque vide (${n} couleurs)`); if (SHOT) await p.screenshot({ path: `${SHOT}-${name}-${fmt}-survol-${v}.png` }); }
  dit(/LFBP/.test(await T(p, '.s-noms')) && /LFBZ/.test(await T(p, '.s-noms')), `noms des points : ${await T(p, '.s-noms')}`); const i = await T(p, '.s-info'); dit(/Altitude prévue 2500 ft/.test(i) && /Sol \d+ ft/.test(i) && / dans [\d.]+ NM/.test(i), `informations : ${i}`);
  // nom, classe et limites sur chaque espace dessiné, jamais l'un sur l'autre ; plus rien quand « Zones » est coupé
  const E = await p.$$eval('.s-es', (L) => L.map((e) => { const r = e.getBoundingClientRect(); return { t: e.innerText, r: [r.left, r.top, r.right, r.bottom] }; })), dessines = +await p.getAttribute('.s-vue', 'data-espaces');
  dit(E.length > 0 && E.length === dessines && E.every((e) => /^(CTR|TMA|RMZ|TMZ|CTA)[^\n]+\n.+ à .+/.test(e.t)), `noms des espaces : ${E.length} pour ${dessines} dessinés, ${E.slice(0, 3).map((e) => e.t).join(' ; ')}`); dit(!E.some((a, i) => E.some((b, k) => k > i && a.r[0] < b.r[2] - 1 && b.r[0] < a.r[2] - 1 && a.r[1] < b.r[3] - 1 && b.r[1] < a.r[3] - 1)), 'noms d\'espaces l\'un sur l\'autre');
  await p.click('[data-s="espaces"]'); dit(await attend(p, () => !document.querySelector('.s-es'), 5000, 50), 'noms d\'espaces affichés sans les espaces'); await p.click('[data-s="espaces"]');
  const avant = await p.getAttribute('.s-noms span', 'style'); await p.focus('.s-vue'); await p.keyboard.press('ArrowRight'); await p.keyboard.press('ArrowRight'); dit(await attend(p, (a) => (document.querySelector('.s-noms span') || {}).getAttribute('style') !== a, 5000, 50, avant), 'les flèches ne tournent pas la vue');
  dit(!(await tailles(p, '.p-cadre:last-of-type')).length, `boutons : ${await tailles(p, '.p-cadre:last-of-type')}`); await p.keyboard.press('Escape'); dit(!await p.$('.p-cadre'), 'Échap ne ferme pas le survol');
  if (errs.length) problems.push(`[${name} ${fmt}] survol, erreurs JS : ${[...new Set(errs)].join(' | ')}`); await ctx.close();
  if (fmt === 'iphone') {   // sans réseau : pas de sol inventé
    const x = await prepare(br, o, false); await x.p.evaluate(() => window.AWW_kit.ouvre('survol', window.AWW_LASTTRIP)); dit(await attend(x.p, () => /Relief non chargé/.test((document.querySelector('.s-etat') || {}).innerText || ''), 15000, 100) && !await x.p.$('.s-vue[data-pret]'), 'sans tuiles : le relief manquant n\'est pas dit'); await x.ctx.close();
  }
}

// ciel prévu : nuages de plus en plus bas vers l'arrivée, pluie, puis ciel dégagé l'après-midi ; une valeur absente est dite
async function cielPrevu(name, br, o, fmt) {
  const dit = (ok, m) => { if (!ok) problems.push(`[${name} ${fmt}] ciel prévu : ${m}`); }, { ctx, p, errs } = await prepare(br, o); ctx.setDefaultTimeout(60000);
  const pose = (trou) => p.evaluate((absent) => { const T = window.AWW_LASTTRIP, b = T[0], PV = window.AWW.prep, t0 = Math.round(+b.depT / 36e5) * 36e5, time = Array.from({ length: 30 }, (_, i) => new Date(t0 + (i - 4) * 36e5).toISOString().slice(0, 16)), met = (id, p0, elev, f) => { const E = (i) => (i >= 8 ? 2 : i >= 6 ? 1 : 0), h = { time }, v = { temperature_2m: 12, dew_point_2m: [12 - (1 - f) * 6 - 2, 4, 2], cloud_cover_low: absent && f > .4 && f < .6 ? null : [85, 42, 5], visibility: [14000 - 8000 * f, 40000, 40000], precipitation: [f > .5 ? 2.5 : 0, 0, 0], weather_code: 3, wind_speed_10m: 8, wind_direction_10m: 270, wind_gusts_10m: 12, wind_speed_180m: 10, wind_direction_180m: 270, cape: 0 }; for (const k in v) h[k] = time.map((_, i) => (Array.isArray(v[k]) ? v[k][E(i)] : v[k])); return { id, p: p0, elev, h, kind: 'route' }; };
    b.dayWx = { pts: [met('LFBP', b.legs[0].a, 600, 0), ...[1, 2, 3, 4, 5].map((k) => met(`R1-${k / 6}`, PV.routePosAt(b, b.totDist * k / 6).p, 500, k / 6)), met('LFBZ', b.legs[b.legs.length - 1].b, 245, 1)] }; }, trou);
  const ouvre = async () => { await p.evaluate(() => window.AWW_kit.ouvre('survol', window.AWW_LASTTRIP)); return attend(p, () => !!document.querySelector('.s-vue[data-pret]'), 25000, 100); }, va = async (n) => { await p.$eval('.s-bas input', (e, v) => { e.value = v; e.dispatchEvent(new Event('input', { bubbles: true })); }, n); await attend(p, (v) => Math.abs(+document.querySelector('.s-vue').dataset.x / 48.9 - v / 1000) < .02, 8000, 50, n); };
  const image = () => p.locator('.s-vue canvas').screenshot(), photo = async (k) => { if (SHOT) { await attend(p, () => false, process.env.RELIEF === 'vrai' ? 5000 : 500, 100); await p.screenshot({ path: `${SHOT}-${name}-${fmt}-ciel-${k}.png` }); } };
  await pose(false); if (await p.evaluate(() => !document.createElement('canvas').getContext('webgl'))) { dit(name !== 'chromium', 'Chromium sans WebGL : non vérifié'); await ctx.close(); return; }
  if (!await ouvre()) { problems.push(`[${name} ${fmt}] ciel : vue jamais prête, « ${await T(p, '.s-etat')} » ${errs.join(' | ')}`); await ctx.close(); return; }
  await p.click('[data-s="lire"]'); await va(250); let i = await T(p, '.s-info'), m = `${await T(p, '.s-alerte')} ${await T(p, '.s-ciel')}`; dit(/nuages bas 85 %, base vers \d+ ft/.test(i) && /visibilité/.test(i), `prévision à l'endroit : ${i}`); dit(/dans les nuages ou au-dessus de \d+ à \d+ NM/.test(m) && /épaisseur des nuages est dessinée/.test(m), `phrase de la route : ${m}`); dit(/Départ \d\d:\d\d défavorable|à surveiller/.test(await T(p, '.s-met b')), `heure : ${await T(p, '.s-met b')}`); await photo('suite');
  const gris = await image(); await p.click('[data-s="meteo"]'); dit(await attend(p, () => document.querySelector('.s-vue').dataset.meteo === '', 5000, 50), 'le bouton Météo ne coupe pas'); dit(/illustration, pas la météo/.test(await T(p, '.s-ciel')) && !/À \d\d:/.test(await T(p, '.s-info')), 'ciel coupé : texte'); dit(!gris.equals(await image()), 'image pareille avec et sans météo'); await p.click('[data-s="meteo"]');
  await p.click('[data-v="poste"]'); await va(150); await photo('poste'); await va(800); i = await T(p, '.s-info'); dit(/pluie 2,5 mm\/h/.test(i), `pluie : ${i}`); await photo('pluie'); await p.click('[data-v="haut"]'); await va(500); await photo('haut');
  const part = (h) => p.$eval('.s-met input', (e, n) => { e.value = n < 0 ? e.max : n; e.dispatchEvent(new Event('input', { bubbles: true })); }, h); await part(6); await p.click('[data-v="suite"]'); await photo('cumulus');
  await part(-1); await attend(p, () => +document.querySelector('.s-vue').dataset.meteo > 5, 5000, 50); dit(/pas de nuage bas/.test(await T(p, '.s-info')) && !await T(p, '.s-alerte'), `départ plus tard : ${await T(p, '.s-info')} ${await T(p, '.s-ciel')}`);
  dit(!(await tailles(p, '.p-cadre:last-of-type')).length, `boutons : ${await tailles(p, '.p-cadre:last-of-type')}`); await p.keyboard.press('Escape');
  await pose(true); await ouvre(); await p.click('[data-s="lire"]'); await va(500); dit(/nuages bas non prévus, à vérifier/.test(await T(p, '.s-info')) && /Prévision incomplète/.test(await T(p, '.s-alerte')), `valeur absente : ${await T(p, '.s-info')}`); await p.keyboard.press('Escape');
  await p.evaluate(() => { window.AWW_LASTTRIP[0].dayWx = null; }); await ouvre(); dit(/Prévision de la route absente/.test(await T(p, '.s-met')), 'sans prévision : pas dit');
  if (errs.length) problems.push(`[${name} ${fmt}] ciel, erreurs JS : ${[...new Set(errs)].join(' | ')}`); await ctx.close();
}

// tour de piste en 3D : IGN simulé (relief plat à 180 m, au nord-est de Pau, une prairie libre et une autre sous une ligne à haute tension)
async function tdp(name, br, o, fmt) {
  const dit = (ok, m) => { if (!ok) problems.push(`[${name} ${fmt}] tour de piste 3D : ${m}`); }, { ctx, p, errs } = await prepare(br, o); ctx.setDefaultTimeout(60000); const demandes = [];
  const parcelle = (la, lo, g) => ({ type: 'Feature', properties: { code_group: g, surf_parc: 12 }, geometry: { type: 'MultiPolygon', coordinates: [[[[lo, la], [lo + .009, la], [lo + .009, la + .002], [lo, la + .002], [lo, la]]]] } });
  await ctx.route(/data\.geopf\.fr/, (r) => { const u = r.request().url(), h = { 'Access-Control-Allow-Origin': '*' }; demandes.push(u);
    if (/wms-r/.test(u)) return r.fulfill({ contentType: 'image/x-bil', headers: h, body: Buffer.from(new Float32Array(255 * 255).fill(180).buffer) }); if (/wmts/.test(u)) return r.fulfill({ contentType: 'image/png', headers: h, body: TUILE });
    const L = /RPG/.test(u) ? [parcelle(43.391, -.42, '18'), parcelle(43.395, -.42, '19'), parcelle(43.4, -.42, '21')] : /ligne_electrique/.test(u) ? [[[-.4155, 43.3945, 200], [-.4155, 43.41, 200]]].map((c) => ({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: c } })) : []; return r.fulfill({ contentType: 'application/json', headers: h, body: JSON.stringify({ features: L }) }); });
  await p.evaluate(() => window.AWW_kit.ouvre('tdp', 'LFBP')); if (await p.evaluate(() => !document.createElement('canvas').getContext('webgl'))) { dit(name !== 'chromium', 'Chromium sans WebGL : écran non vérifié'); await ctx.close(); return; }
  if (!await attend(p, () => !!document.querySelector('.t3[data-pret]'), 30000, 100)) { problems.push(`[${name} ${fmt}] tour de piste 3D : jamais prêt, « ${await T(p, '.s-etat')} » ${errs.join(' | ')}`); await ctx.close(); return; }
  // côté absent des données du dépôt : demandé, jamais deviné ; la réponse reste sur l'appareil
  dit(/de quel côté/.test(await T(p, '.t3-q')) && !await p.getAttribute('.t3', 'data-cote') && await p.$eval('[data-s="lire"]', (b) => b.disabled), 'côté du circuit non demandé'); if (SHOT) await p.screenshot({ path: `${SHOT}-${name}-${fmt}-tdp-cote.png` });
  await p.click('.t3-q [data-c="1"]'); dit(await p.getAttribute('.t3', 'data-cote') === 'G' && /Main gauche/.test(await T(p, '[data-s="cote"]')) && Object.values(await p.evaluate(() => JSON.parse(localStorage.getItem('aww.circuits')))).join() === '1', 'côté choisi non gardé');
  const va = async (v) => { await p.$eval('.s-bas input', (e, x) => { e.value = x; e.dispatchEvent(new Event('input', { bubbles: true })); }, v); await attend(p, (x) => Math.abs(+document.querySelector('.t3').dataset.x) > 0 || !x, 5000, 50, v); await p.clock.runFor(200); };
  await p.click('[data-v="poste"]'); await va(550); let i = await T(p, '.s-info'); dit(/Vent arrière/.test(i) && /1\d00 ft au-dessus du terrain|\d{3,4} ft au-dessus/.test(i), `milieu du circuit : ${i}`); await p.click('[data-s="panne"]');
  dit(await attend(p, () => /prairie permanente/.test(document.querySelector('.s-info').innerText), 15000, 100), `champs : ${await T(p, '.s-info')}`); i = await T(p, '.s-info'); dit(!/prairie semée/.test(i), `champ sous une ligne à haute tension proposé : ${i}`); if (SHOT) await p.screenshot({ path: `${SHOT}-${name}-${fmt}-tdp-panne.png` });
  await va(130); i = await T(p, '.s-info'); dit(/droit devant, 45° au plus/.test(i) && !/Piste \d\d à portée/.test(i), `montée initiale : ${i}`); dit(await p.$eval('.s-mot', (e) => /finesse/.test(e.innerText) && (/sans vent/.test(e.innerText) || /METAR/.test(e.innerText) || /vent compté/.test(e.innerText)) && /qu'il faut à cet avion|distance d'atterrissage de cet avion inconnue/.test(e.innerText)), `hypothèses du calcul absentes : ${await T(p, '.s-mot')}`);
  await p.selectOption('[data-k="genre"]', 'verticale'); dit(!await p.$eval('[data-k="d0"]', (e) => e.hidden) && /Arrivée à la verticale/.test(await (async () => { await va(100); return T(p, '.s-info'); })()), 'arrivée par la verticale');
  dit(!(await tailles(p, '.p-cadre:last-of-type')).length, `boutons : ${await tailles(p, '.p-cadre:last-of-type')}`); dit(demandes.every((u) => !/email|key=/.test(u)), 'demande inattendue'); await p.keyboard.press('Escape'); dit(!await p.$('.p-cadre'), 'Échap ne ferme pas l\'écran');
  // reconnaître le terrain : aller-retour, c'est l'autre terrain qui est montré ; Luchon n'a pas de cap de piste dans runways.json, ses finales existent quand même
  await p.evaluate(() => window.AWW_kit.ouvre('reco', [{ f: { dep: 'LFBP', arr: 'LFCB', T: {} }, legs: [{ tc: 90 }] }, { f: { dep: 'LFCB', arr: 'LFBP', T: {} }, legs: [{ tc: 270 }] }])); dit(await attend(p, () => !!document.querySelector('.t3[data-pret]') && document.querySelectorAll('[data-v="finale"]').length >= 2, 30000, 100), `reconnaissance : pas de finale, « ${await T(p, '.p-cadre')} »`);
  if (await p.$('[data-v="finale"]')) {
    dit(/^LFCB/.test(await T(p, '.s-info')) && await p.$eval('.s-bas input', (e) => e.hidden) && await p.$eval('.t3-q', (e) => e.hidden), `reconnaissance : ${await T(p, '.s-info')}`); const n = await T(p, '[data-v="finale"]'); await p.click('[data-v="finale"]'); await p.clock.runFor(200); i = await T(p, '.s-info'); dit(i.includes(n.replace('F', 'f')) && /À 1,5 NM du seuil, \d+ ft/.test(i), `finale : ${i}`);
    await p.$eval('.s-bas input', (e) => { e.value = 1000; e.dispatchEvent(new Event('input', { bubbles: true })); }); await p.clock.runFor(200); dit(/À 0,3 NM du seuil/.test(await T(p, '.s-info')), `curseur de finale : ${await T(p, '.s-info')}`); if (SHOT) await p.screenshot({ path: `${SHOT}-${name}-${fmt}-reco.png` }); const x = await tailles(p, '.p-cadre:last-of-type'); dit(!x.length, `reconnaissance, boutons : ${x}`);
  }
  await p.keyboard.press('Escape');
  // Luchon : tracé, côté et hauteur lus sur la carte VAC (data/circuits.json), sans rien demander
  await p.evaluate(() => window.AWW_kit.ouvre('tdp', 'LFCB')); dit(await attend(p, () => !!document.querySelector('.t3[data-pret]'), 30000, 100), 'Luchon : jamais prêt'); await p.selectOption('[data-k="piste"]', '0'); await p.selectOption('[data-k="genre"]', 'tdp'); i = await T(p, '.s-mot');
  dit(await p.getAttribute('.t3', 'data-cote') === 'D' && /Tracé lu sur la carte VAC/.test(i) && /2800 ft/.test(i) && await p.$eval('.t3-q', (e) => e.hidden), `Luchon : circuit de la VAC non suivi, « ${i} »`); if (SHOT) await p.screenshot({ path: `${SHOT}-${name}-${fmt}-tdp-vac.png` }); await p.keyboard.press('Escape');
  if (errs.length) problems.push(`[${name} ${fmt}] tour de piste 3D, erreurs JS : ${[...new Set(errs)].join(' | ')}`); await ctx.close();
}

// Tarbes → Luchon par le relief : niveau de chaque heure, donnée absente jamais verte, col ajouté à la route
async function montagne(name, br, o, fmt) {
  const dit = (ok, m) => { if (!ok) problems.push(`[${name} ${fmt}] montagne : ${m}`); }, { ctx, p, errs } = await prepare(br, o, PLATEAU, true, { ...VOL, dep: 'LFBT', arr: 'LFCB', ft: 7500 });
  if (!await p.evaluate(() => window.AWW_LASTTRIP.some((b) => b.mountain))) { dit(false, `relief non marqué : ${await p.evaluate(() => { const b = window.AWW_LASTTRIP[0]; return JSON.stringify([b.f.arr, b.totDist, b.vprofile && [b.vprofile.maxTer, b.vprofile.profile.length]]); })}`); await ctx.close(); return; }
  await p.click('.r-haut [data-a="repeter"]'); await attend(p, () => !!document.querySelector('[data-va="montagne"]')); await p.click('[data-va="montagne"]'); dit(await attend(p, () => document.querySelectorAll('.m-heures button').length === 17), 'heures absentes'); if (SHOT) await p.screenshot({ path: `${SHOT}-${name}-${fmt}-montagne.png` });
  const x = await p.evaluate(() => { const b = window.AWW_LASTTRIP[0], m = b.mountain.legs[0], h = window.AWW.prep.creteHeures(b, m); return { hi: m.hi.ft, min: m.minAlt, h: h.map((q) => [q.wind && Math.round(q.wind.spd), q.nuage]), lv: [...document.querySelectorAll('.m-heures button')].map((q) => q.dataset.lv), prevue: document.querySelectorAll('.m-heures [aria-label*="heure prévue"]').length }; });
  dit(x.hi > 2500 && x.h.every((q) => q[0] > 10 && q[1] === null) && x.prevue === 1 && x.lv.every((l) => l === (x.min > 7500 ? '2' : 'x')), `prévision de secours, nuages bas seulement : ${JSON.stringify(x)}`);
  // prévision complète simulée : une nébulosité absente n'est jamais « aucun nuage », une couche sous la croisière compte, un passage de nuit garde son heure
  const cr = await p.evaluate(() => { const b0 = window.AWW_LASTTRIP[0], m = b0.mountain.legs[0], PV = window.AWW.prep, f = (cc, z, passe) => PV.creteHeures({ ...b0, gramet: { cols: [{ along: m.hi.along }], lis: () => ({ iso0: 9000, lv: [{ z, T: 0, cc: cc ?? 0, ccLu: cc, ws: 12, wd: 200 }] }) } }, m, passe); const z = m.hi.ft + 1000;
    return [f(null, z)[0].nuage, f(80, b0.f.ft + 400)[0].nuage, f(10, z)[0].nuage, f(10, z, Date.UTC(b0.depT.getUTCFullYear(), b0.depT.getUTCMonth(), b0.depT.getUTCDate(), 23)).length, f(10, z)[0].wind.spd]; });
  dit(JSON.stringify(cr) === '[null,true,false,19,12]', `prévision complète : ${JSON.stringify(cr)}`);
  const t = await T(p, '.m-faits'); dit(/Altitude à tenir/.test(t) && /Masse en montagne (inconnue|[\d\s]+ kg au plus|température absente)/.test(t) && /Vent sur la crête \d{3}° \/ \d+ kt/.test(t) && /Aborde la crête à 45°/.test(t) && !/undefined|NaN|null/.test(await T(p, '.p-cadre:last-of-type')), `faits : ${t}`); dit(!(await tailles(p, '.p-cadre:last-of-type')).filter((s) => !/^\d+ h/.test(s)).length, `boutons : ${await tailles(p, '.p-cadre:last-of-type')}`);
  const absent = await p.evaluate(() => { const PV = window.AWW.prep, o = PV.creteHeures, z = document.createElement('div'); document.body.append(z); PV.creteHeures = (b, m) => o(b, m).map((h) => ({ ...h, wind: null, nuage: null })); window.AWW_montagne(z, window.AWW_LASTTRIP); PV.creteHeures = o; const r = [...z.querySelectorAll('.m-heures button')].map((q) => q.dataset.lv), t = z.querySelector('.m-tete').innerText; z.remove(); return { r, t }; });
  dit(absent.r.every((l) => l === 'x' || l === '2') && !/Rien de gênant/.test(absent.t), `sans prévision : ${JSON.stringify(absent)}`);
  // vallée : plateau à 4 921 ft, plus haut que l'avion au début de la montée → rouge, dernier demi-tour, PDF et carte sans erreur ; relief plat : aucune route plus basse
  await p.evaluate(() => window.AWW_kit.ouvre('vallee', window.AWW_LASTTRIP)); dit(await attend(p, () => !!document.querySelector('.v-tete[data-lv="2"] .v-ko')), `vallée : ${await T(p, '.v-tete')}`);
  const va = await p.evaluate(() => { const PV = window.AWW.prep, b = window.AWW_LASTTRIP[0], al = PV.valleeAlerts(b); return { al, rouge: PV.alertsOf(b).some((x) => /^⛔ Vallée/.test(x)) }; }); dit(va.rouge && /plus haut que ton altitude prévue/.test(va.al[0]), `alertes de vallée : ${JSON.stringify(va)}`);
  await p.selectOption('[data-v="incl"]', '45'); const large = (t) => +(/(\d[\d\s]*) m de large/.exec(t) || [])[1]?.replace(/\s/g, ''), l45 = large(await T(p, '.v-place')); await p.selectOption('[data-v="incl"]', '20'); const l20 = large(await T(p, '.v-place')); dit(l45 > 500 && l20 > l45 * 1.5, `largeur du demi-tour : ${l45} puis ${l20}`); await p.selectOption('[data-v="incl"]', '30');
  dit(!(await tailles(p, '.p-cadre:last-of-type')).length, `vallée, boutons : ${await tailles(p, '.p-cadre:last-of-type')}`); if (SHOT) await p.screenshot({ path: `${SHOT}-${name}-${fmt}-vallee.png` });
  await p.click('[data-a="cherche"]'); dit(await attend(p, () => /Aucun chemin plus bas/.test(document.querySelector('.v-bis').innerText), 20000, 100), `route de mauvais temps : ${await T(p, '.v-bis')}`); await p.evaluate(() => [...document.querySelectorAll('.p-cadre')].pop().querySelector('.p-fermer').click());
  await p.evaluate(() => window.AWW_kit.ouvre('reel', window.AWW_LASTTRIP)); dit(await attend(p, () => document.querySelectorAll('.p-cadre .r-vent h3, .r-cams h3, .r-soleil h3, .r-cables h3, .r-notam h3, .r-pres h3').length === 6 && !/Lecture/.test(document.querySelector('.r-vent').textContent)), `conditions réelles : ${await T(p, '.r-vent')}`);
  dit(await p.evaluate(() => { const PV = window.AWW.prep, b = window.AWW_LASTTRIP[0], c = b.cables, f = window.AWW_LASTTRIP[0].enroute; b.cables = { L: [{ along: 5, d: .2, ft: 4000, marge: 100, nature: 'Téléski', nom: 'Essai' }] }; b.enroute = [{ along: 4, n: { ref: 'X1/26', e: 'HIGHLINE HGT 100M' } }]; const al = PV.reelAlerts(b); b.cables = c; b.enroute = f; return al.length === 2 && /^Câbles : 1 remontée/.test(al[0]) && /X1\/26/.test(al[1]); }), 'alertes de câble et de NOTAM');
  dit(!(await tailles(p, '.p-cadre:last-of-type')).length, `conditions réelles, boutons : ${await tailles(p, '.p-cadre:last-of-type')}`); await p.evaluate(() => [...document.querySelectorAll('.p-cadre .p-fermer')].pop().click());   // l'écran Montagne reste ouvert dessous
  await p.evaluate(() => window.AWW_kit.ouvre('pret', window.AWW_LASTTRIP)); dit(await attend(p, () => /Difficulté 5 sur 5/.test((document.querySelector('.t-note h3') || {}).textContent)), `note de difficulté : ${await T(p, '.t-note')}`);
  await p.click('.t-sac label'); dit(/^Reste \d+ choses/.test(await T(p, '.t-reste')) && await p.evaluate(() => JSON.parse(localStorage.getItem('aww.sacMont')).L.length === 1), 'équipement coché non gardé'); dit(/191/.test(await T(p, '.t-urg')) && !(await tailles(p, '.p-cadre:last-of-type')).length, `fiche urgence, boutons : ${await tailles(p, '.p-cadre:last-of-type')}`); if (SHOT) await p.screenshot({ path: `${SHOT}-${name}-${fmt}-pret.png`, fullPage: true });
  await p.evaluate(() => { [...document.querySelectorAll('.p-cadre .p-fermer')].pop().click(); window.AWW_kit.ouvre('pret'); }); dit(await attend(p, () => !!document.querySelector('.t-urg')) && !(await p.$('.t-note')), 'fiche sans vol préparé'); await p.evaluate(() => [...document.querySelectorAll('.p-cadre .p-fermer')].pop().click());
  // quiz : une décision juste, une fausse, le lien vers le rapport, puis le bilan
  await p.evaluate(() => window.AWW_kit.ouvre('cas')); dit(await attend(p, () => /Que fais-tu ici/.test((document.querySelector('.p-cadre:last-of-type h3') || {}).textContent)), `quiz : ${await T(p, '.p-cadre:last-of-type')}`); await p.click('[data-e="go"]');
  for (let k = 0; k < 8; k++) { const q = await T(p, '.p-cadre:last-of-type .e-q h3'), j = await p.evaluate((t) => { const x = [...document.querySelectorAll('.p-cadre:last-of-type .e-choix button')]; window.__cas = window.__cas || {}; window.__cas[t] = x.length; return x.length; }, q); dit(j === 3, `quiz, « ${q} » : ${j} réponses`); await p.click(k % 2 ? '[data-e="passe"]' : '.p-cadre:last-of-type .e-choix button'); dit(/^https:\/\/bea\.aero\//.test(await p.getAttribute('.p-cadre:last-of-type .p-mot a', 'href')), 'quiz : lien du rapport'); if (k < 2 && SHOT) await p.screenshot({ path: `${SHOT}-${name}-${fmt}-cas${k}.png` }); await p.click('[data-e="suite"]'); }
  dit(/^\d sur 8/.test(await T(p, '.p-cadre:last-of-type h3')) && await p.evaluate(() => Object.keys(window.__cas).length === 8), `quiz, bilan : ${await T(p, '.p-cadre:last-of-type h3')}`); await p.evaluate(() => [...document.querySelectorAll('.p-cadre .p-fermer')].pop().click());
  // fiche d'un terrain de montagne, sans masse inventée ; au-dessus du FL 115, la classe d'espace est dite
  dit(await p.evaluate(async () => { const PV = window.AWW.prep, b = window.AWW_LASTTRIP[0], x = { ...b, arrInfo: { ...b.arrInfo, id: 'LFCB', role: 'ARRIVÉE', elev: 2028, toda: null, len: null, pente: null, cons: { dep: [], arr: [], gen: ['Essai <b>'] } } }, z = document.createElement('div'); document.body.append(z); await window.AWW_pret(z, [x]); const t = z.querySelector('[data-ap="LFCB"]'), ok = t && /Masse pour décoller\s*inconnue/.test(t.innerText) && /2 ?028 ft/.test(t.innerText.replace(/\s/g, ' ')) && !t.querySelector('li b'); z.remove(); b.lta = { d: [10, 11], e: [], lu: true }; const l = PV.montagneAlerts(b).some((a) => /classe D \(LTA\), de 10 à 11 NM/.test(a)); b.lta = null; return !!ok && l; }), 'fiche de terrain ou classe au-dessus du FL 115');
  const au = await p.evaluate(async () => { const PV = window.AWW.prep, b = { f: { dep: 'A', arr: 'B', ft: 3000, tas: 100, T: {} }, depElev: 1000, arrInfo: { elev: 1000 }, legs: [{ a: [43, 0], b: [43.0834, 0], tc: 0, dist: 5, ft: 3000, safe: { terrain: 6000 } }] }; await PV.vallee(b, async (P) => P.map((q) => (Math.abs(q[1]) > .012 ? 1800 : 300))); return { v: b.vallee && { n: b.vallee.brut.length, autour: b.vallee.autour }, al: PV.valleeAlerts(b) }; });
  dit(au.v && au.v.n === 0 && au.v.autour > 4 && /n'est pas jugée/.test(au.al[0]), `courte étape entre deux versants : ${JSON.stringify(au)}`);
  // couche « Relief par rapport à mon altitude »
  await p.evaluate(() => { const c = document.querySelector('[data-layer="altitude"]'); c.checked = true; c.dispatchEvent(new Event('change')); }); dit(await attend(p, () => /7\s500 ft, croisière de ton vol/.test(document.querySelector('#altitude-dit').textContent), 10000, 100), 'couche du relief : altitude du vol absente');
  const loin = await p.evaluate(() => { const m = window.AWW.map, z = m.getZoom(), t = () => document.querySelector('#altitude-dit').textContent; m.setZoom(8, { animate: false }); const a = t(); m.setZoom(11, { animate: false }); const b = t(); m.setZoom(z, { animate: false }); return [a, b]; }); dit(/Zoome pour voir/.test(loin[0]) && !/Zoome/.test(loin[1]), `couleurs du relief de loin : ${loin}`);
  if (await p.$('[data-col]')) { await p.click('[data-col]'); dit(await attend(p, () => !document.querySelector('.p-cadre') && /^\d\d\.\d{4}\/-?\d\.\d{4}$/.test((document.querySelector('#pf-wps') || {}).value || '')), 'col non ajouté à la route'); } else dit(false, 'aucun col proposé');
  if (errs.length) problems.push(`[${name} ${fmt}] montagne, erreurs JS : ${[...new Set(errs)].join(' | ')}`); await ctx.close();
}

async function sejour(name, br, o, fmt) {
  const dit = (ok, m) => { if (!ok) problems.push(`[${name} ${fmt}] séjour : ${m}`); }, { ctx, p, errs } = await prepare(br, o);
  await p.click('.r-haut [data-a="repeter"]'); await attend(p, () => !!document.querySelector('[data-va="sejour"]')); await p.click('[data-va="sejour"]');
  dit(await attend(p, () => !!document.querySelector('.j-jours button'), 40000, 5000), `écran absent : ${await T(p, '.p-cadre:last-of-type')}`); if (SHOT) await p.screenshot({ path: `${SHOT}-${name}-${fmt}-sejour.png`, fullPage: false });
  const n = await p.$$eval('.j-jours button', (B) => B.length), t = await T(p, '.p-cadre:last-of-type'); dit(n >= 1 && !/undefined|NaN|null/.test(t), `${n} jours : ${t.slice(0, 300)}`); dit(/prévisions du site \(3 jours\)/.test(t), 'secours non dit');
  dit(/Biarritz.* → Pau/.test(t), 'sens du retour'); dit(!(await tailles(p, '.p-cadre:last-of-type')).length, `boutons : ${await tailles(p, '.p-cadre:last-of-type')}`);
  // jamais « Risque faible » : terrain fermé par NOTAM à une autre heure que l'aller, visibilité ou vent non prévus, NOTAM non collectés
  const cas = await p.evaluate(async () => { const A = window.AWW, PV = A.prep, T = window.AWW_LASTTRIP, dep0 = PV.departureSlots, asked = A.notamAsked, lit = async () => { const z = document.createElement('div'); document.body.append(z); await window.AWW_sejour(z, T); const t = [...z.querySelectorAll('.j-jours button')].map((_, k) => { z.querySelector(`[data-k="${k}"]`).click(); return z.querySelector('.j-tete').innerText.replace(/\s+/g, ' '); }); z.remove(); return t; };
    A.notamAsked = () => true; A.NOTAM.horizon = 24; const o = { loin: await lit() }; Object.assign(A.NOTAM, { horizon: 240, generated: new Date().toISOString() }); o.bon = await lit(); const N = A.NOTAM.ad, av = N.LFBZ, j = T[0].depT.toISOString().slice(0, 10), J = (n) => new Date(Date.parse(j) + n * 864e5).toISOString();
    N.LFBZ = [{ ref: 'T1/26', q: 'FALC', e: 'AD CLSD', from: J(1), to: J(20) }]; o.ferme = await lit(); N.LFBZ = av;
    const sans = (k) => async (t) => { const S = await dep0(t); S.week.forEach((w) => w.slots.forEach((s) => { s.q = { ...s.q, [k]: null }; })); return S; };
    PV.departureSlots = sans('vis'); o.vis = await lit(); PV.departureSlots = sans('ws'); o.vent = await lit(); PV.departureSlots = dep0; A.notamAsked = (id) => id !== 'LFBZ'; o.notam = await lit(); A.notamAsked = asked; return o; });
  dit(cas.bon.some((t) => /Risque faible/.test(t)), `beau temps : ${cas.bon.join(' | ')}`); dit(cas.ferme.length > 1 && cas.ferme.slice(1).every((t) => /fermeture par NOTAM à LFBZ/.test(t) && !/Risque faible|Préparer ce retour/.test(t)), `terrain fermé : ${cas.ferme.join(' | ')}`);
  dit(cas.loin.every((t) => !/Risque faible/.test(t)) && cas.loin.slice(1).every((t) => /ce jour n'est pas couvert/.test(t)), `NOTAM pas encore collectés pour ce jour : ${cas.loin.join(' | ')}`);
  dit([...cas.vis, ...cas.vent, ...cas.notam].every((t) => !/Risque faible/.test(t)) && cas.vis.every((t) => /Retour à vérifier.*visibilité non prévue/.test(t)) && cas.vent.every((t) => /vent non prévu/.test(t)) && cas.notam.some((t) => /NOTAM de LFBZ non collectés/.test(t)), `donnée absente : ${JSON.stringify(cas)}`);
  for (let i = 0; i < n; i++) { await p.click(`.j-jours [data-k="${i}"]`); dit(await p.$eval(`.j-jours [data-k="${i}"]`, (b) => b.getAttribute('aria-pressed')) === 'true', 'jour non choisi'); if (await p.$('[data-j="prep"]')) break; }
  if (await p.$('[data-j="prep"]')) { await p.click('[data-j="prep"]'); dit(await attend(p, () => !document.querySelector('.p-cadre') && (document.querySelector('#pf-dep') || {}).value === 'LFBZ' && document.querySelector('#pf-arr').value === 'LFBP'), 'le retour ne s\'ouvre pas dans Préparer'); }
  if (errs.length) problems.push(`[${name} ${fmt}] séjour, erreurs JS : ${[...new Set(errs)].join(' | ')}`); await ctx.close();
}

// « Je pars » ne descend jamais sous le niveau du verdict : sources toutes bonnes, seul le verdict change
async function depart(name, br, o, fmt) {
  const { ctx, p, errs } = await prepare(br, o);
  await p.evaluate(() => { const PV = window.AWW.prep; PV.sourcesOf = () => ({ rows: [{ ok: true }] }); PV.alertsOf = () => []; });
  for (const [lv, all, red, re] of [[0, [], 0, /^Rien de bloquant trouvé$/], [1, ['météo marginale sur la route'], 0, /^À revoir$/], [1, [], 0, /^À revoir$/], [2, ['terrain fermé'], 1, /ne pars pas/]]) {
    await p.evaluate(([l, a, r]) => { window.AWW.prep.verdict = () => ({ lv: l, all: a, red: r, reasons: a, n: a.length }); window.AWW_LASTTRIP.forEach((b) => { b.changes = null; b.dataAt = { ...b.dataAt, calc: Date.now() }; }); document.querySelector('.r-actions [data-a="depart"]').click(); }, [lv, all, red]);
    await attend(p, () => !!document.querySelector('#aww-depart .d-avis')); const [t, n, tout] = await p.evaluate(() => [document.querySelector('.d-avis h1').textContent, document.querySelector('.d-avis').dataset.lv, [...document.querySelectorAll('.d-avis, .d-sur')].map((x) => x.textContent).join(' ')]);
    if (!re.test(t) || +n !== lv || !tout.includes(all[0] && lv === 1 ? all[0] : '')) problems.push(`[${name} ${fmt}] « Je pars », verdict ${lv} : niveau ${n}, « ${tout} »`);
    if (lv === 2) {   // « Suis-je en forme ? » s'ouvre par-dessus, Échap ne ferme que lui
      await p.click('#aww-depart [data-d="forme"]'); await attend(p, () => !!document.querySelector('.f-forme')); const dessus = await p.evaluate(() => !!document.elementFromPoint(innerWidth / 2, innerHeight / 2).closest('.p-cadre')); await p.keyboard.press('Escape');
      const [f, d] = await p.evaluate(() => [!!document.querySelector('.f-forme'), !!document.querySelector('#aww-depart')]); if (!dessus || f || !d) problems.push(`[${name} ${fmt}] « Suis-je en forme ? » : dessus ${dessus}, encore là ${f}, « Je pars » gardé ${d}`);
    }
    await p.evaluate(() => document.querySelector('#aww-depart [data-d="fermer"]').click());
  }
  if (errs.length) problems.push(`[${name} ${fmt}] « Je pars », erreurs JS : ${[...new Set(errs)].join(' | ')}`); await ctx.close();
}

// vol qui passe entre 23:30 et 24:00Z : l'heure ronde lue est 00:00 le lendemain, ce jour doit être demandé partout ; vent simulé 10 kt avant minuit, 20 kt après
async function minuit(name, br, o, fmt) {
  const dit = (ok, m) => { if (!ok) problems.push(`[${name} ${fmt}] minuit : ${m}`); }, J = VOL.time.slice(0, 10), J1 = new Date(Date.parse(J) + 864e5).toISOString().slice(0, 10), U = [];
  const om = (u) => { const q = u.searchParams, n = (q.get('latitude') || '').split(',').length, a = q.get('start_date'), b = q.get('end_date'), time = []; if (a) U.push({ quoi: `${u.hostname.split('.')[0]} ${(q.get('hourly') || '').slice(0, 60)}`, mid: /cloud_cover_mid/.test(u.search), a, b });
    for (let x = Date.parse(a); x < Date.parse(b) + 864e5; x += 36e5) time.push(new Date(x).toISOString().slice(0, 16));
    const val = (v, t) => { const l = +(/_(\d+)hPa/.exec(v) || [])[1]; return /^geopotential/.test(v) ? Math.round(44331 * (1 - (l / 1013.25) ** .19)) : /^wind_speed|^wind_gusts/.test(v) ? (t < J1 ? 10 : 20) : /^wind_dir/.test(v) ? 270 : /^temperature/.test(v) ? 10 : /^dew/.test(v) ? 2 : /visibility/.test(v) ? 24000 : /humidity/.test(v) ? 40 : /freezing/.test(v) ? 2500 : 0; };
    const suf = ['', ...(q.get('models') || '').split(',').filter(Boolean).map((m) => `_${m}`), ...(/^ensemble/.test(u.hostname) ? Array.from({ length: 20 }, (_, i) => `_member${String(i + 1).padStart(2, '0')}`) : [])];
    const hourly = { time }; for (const v of (q.get('hourly') || '').split(',')) for (const x of suf) hourly[v + x] = time.map((t) => val(v, t)); return Array.from({ length: n }, () => ({ elevation: 100, hourly })); };
  const { ctx, p, errs } = await prepare(br, o, true, false, { ...VOL, time: `${J}T23:15:00.000Z` }, om); await attend(p, () => false, 1500, 1000);
  const eta = await p.evaluate(() => window.AWW_LASTTRIP[0].eta.toISOString()); dit(eta > `${J}T23:30` && eta < J1, `arrivée à ${eta} : le test ne prouve rien`);
  const vols = U.filter((x) => x.a >= J && !x.mid), courts = vols.filter((x) => x.b < J1); dit(vols.length >= 6, `${vols.length} demandes seulement : ${vols.map((x) => x.quoi).join(' | ')}`); dit(!courts.length, `lendemain non demandé : ${courts.map((x) => x.quoi).join(' | ')}`);
  const v = await p.evaluate(async (t) => (await window.AWW.prep.windsAloft([[43.4, -1]], 2500, [new Date(t)]))[0].spd, `${J}T23:40:00Z`); dit(Math.round(v) === 20, `vent à 23:40Z : ${v} kt au lieu de 20`);
  if (process.env.SHOT) console.log('arrivée', eta, vols.map((x) => `${x.a} ${x.b} ${x.quoi}`).join('\n'));
  if (errs.length) problems.push(`[${name} ${fmt}] minuit, erreurs JS : ${[...new Set(errs)].join(' | ')}`); await ctx.close();
}

// dans le cadre commun : le titre une seule fois (sauf écran qui recouvre le cadre), et aucun texte sombre posé directement sur le ciel
const ciel = (p, sel) => p.evaluate((s) => { const C = document.querySelector(s), T = C.querySelector('.p-tete h2'), q = T?.getBoundingClientRect(), t = T && document.elementFromPoint(q.x + 5, q.y + q.height / 2) === T ? T.textContent : '', R = [], rgb = (v) => (v.match(/[\d.]+/g) || []).map(Number), norme = (x) => x.trim().replace(/’/g, "'");
  C.querySelectorAll('.p-corps *').forEach((e) => { const txt = [...e.childNodes].filter((n) => n.nodeType === 3).map((n) => n.data).join('').trim(), b = e.getBoundingClientRect(); if (!txt || b.width < 2 || b.height < 2 || !e.checkVisibility({ visibilityProperty: true })) return;
    if (/^H[1-3]$/.test(e.tagName) && t && norme(txt) === norme(t)) R.push(`titre en double « ${txt} »`);
    for (let a = e; a !== C; a = a.parentElement) { const g = getComputedStyle(a), c = rgb(g.backgroundColor); if (g.backgroundImage !== 'none' || (c.length && (c[3] ?? 1) > .4)) return; }
    const [r, v, u] = rgb(getComputedStyle(e).color); if (.2126 * r + .7152 * v + .0722 * u < 170) R.push(`sombre « ${txt.slice(0, 40)} »`); }); return [...new Set(R)].slice(0, 5).join(', '); }, sel);

// chaque écran branché s'ouvre depuis son bouton, se lit, et se ferme : pas de bouton mort
async function ecrans(name, br, o, fmt) {
  const dit = (ok, m) => { if (!ok) problems.push(`[${name} ${fmt}] écrans : ${m}`); }, { ctx, p, errs } = await prepare(br, o), D = '.p-cadre:last-of-type';
  const vu = async (nom, sel, re) => { const ok = await attend(p, (s) => !!document.querySelector(s), 15000, 300, sel); await new Promise((r) => setTimeout(r, 300)); if (SHOT) await p.screenshot({ path: `${SHOT}-${name}-${fmt}-e-${nom}.png` }); const t = await T(p, await p.$(D) ? D : 'body'); dit(ok && re.test(t) && !/undefined|NaN/.test(t), `${nom} : ${t.slice(0, 250)}`); if (await p.$(D)) { const x = await tailles(p, D), y = await ciel(p, D); dit(!x.length, `${nom}, boutons : ${x}`); dit(!y.length, `${nom}, titre ou texte : ${y}`); } };
  await p.click('.r-haut [data-a="repeter"]'); await attend(p, () => !!document.querySelector('[data-va="reco"]'));
  const l = await p.getAttribute('.p-cadre a.p-choix', 'href'), m = JSON.parse(Buffer.from(l.split('#vol=')[1], 'base64url').toString()); dit(m.v === 1 && m.messages.length > 2 && m.messages.every((x) => x.phase && x.freq && x.texte && !/<|undefined/.test(x.texte)), `lien radio : ${JSON.stringify(m).slice(0, 300)}`);
  await p.click('[data-va="reco"]'); await vu('reco', '.t3-reco .s-mot, .p-cadre .p-vide', /Finale \d\d|LFBZ|Ensemble|3D/); await p.keyboard.press('Escape');
  await p.evaluate(() => window.AWW.store.set('rex', { abcdef: { ad: 'LFBZ', t: Date.now(), th: 'Piste', q: '', grave: true, txt: 'Bosse au seuil 27' } }));
  await p.click('[data-va="ecoute"]'); await vu('ecoute', '.p-cadre:last-of-type .p-corps button', /L'essentiel, \d+ (s|min).*Vol de/);
  const br0 = await p.evaluate(() => { const C = window.AWW_briefing(window.AWW_LASTTRIP), d = window.AWW_ecoute.duree(C[0].P); return { C, d, r: window.AWW.prep.summaryHtml(window.AWW_LASTTRIP[0]) }; }); if (process.env.TEXTE) console.log(Math.round(br0.d), JSON.stringify(br0.C, null, 1));
  dit(br0.d > 20 && br0.d < 170, `essentiel de ${br0.d} s`); dit(br0.C.length === 9 && br0.C.every((c) => c.P.length && c.P.every((x) => /[.]$/.test(x) && !/undefined|NaN|null|<|\.\.$/.test(x))), `briefing : ${JSON.stringify(br0.C).slice(0, 600)}`); dit(br0.C[0].P.some((x) => /Attention à .*Bosse au seuil 27/.test(x)) && /Bosse au seuil 27/.test(br0.r), 'point d\'attention absent du briefing ou du résultat');
  // rien ne rassure à tort : vent fort du TAF, orage au METAR, zone traversée, longueur non déclarée, alertes hors du bilan
  const br1 = await p.evaluate(() => { const A = window.AWW, b = window.AWW_LASTTRIP[0], h = (x) => Date.UTC(2026, 10, 12, x), taf = { rawTAF: 'TAF LFBZ 121100Z 1212/1312 24035G50KT 9999 SCT030 TEMPO 1214/1216 27045G60KT', validTimeFrom: h(12) / 1000, validTimeTo: h(36) / 1000 }, c = { ...b, vprofile: { ...b.vprofile, conflicts: [{ name: 'R 46 G LANDES', from: 20, to: 30, ter: [100], lower: 0, upper: 5000 }] }, zones: [], arrInfo: { ...b.arrInfo, decl: false, wspd: null, wdir: null } }, C = window.AWW_briefing([c]).map((x) => x.P.join(' '));
    return { taf: window.AWW_briefing.ventTaf(taf, new Date(h(15))), orage: window.AWW_briefing.metarDit(A.parseMetar ? A.parseMetar('LFBZ 121200Z 24010KT 9999 TSRA BKN030CB 12/10 Q1012') : { obsTime: 1, wxString: 'TSRA', rawOb: 'BKN030CB' }, 'LFBZ'), manque: A.prep.alertsOf(b).filter((x) => !window.AWW_briefing([b])[1].P.join(' ').includes(x.replace(/^⛔\s*/, '').replace(/<[^>]*>/g, '').slice(0, 40))), zone: C[4], terrain: C[5] }; });
  dit(/240 pour 35 kt, rafales 50 kt, puis par moments vent du 270 pour 45 kt, rafales 60/.test(br1.taf) && /orage pluie, cumulonimbus/.test(br1.orage) && !br1.manque.length && /traverse R 46 G LANDES/.test(br1.zone) && !/Aucun espace/.test(br1.zone) && /longueur totale/.test(br1.terrain) && /vent inconnu, piste à choisir/.test(br1.terrain), `briefing trop rassurant : ${JSON.stringify(br1).slice(0, 900)}`);
  await p.selectOption('[data-ecoute-chapitre]', '7'); dit(await attend(p, () => /Carburant :/.test(document.querySelector('.ecoute-phrase').textContent)), 'chapitre Carburant non ouvert'); await p.keyboard.press('Escape'); await p.keyboard.press('Escape'); await p.evaluate(() => document.querySelectorAll('.p-cadre .p-fermer').forEach((b) => b.click()));
  const ouvre = (n, x) => p.evaluate(([a, b]) => window.AWW_kit.ouvre(a, b), [n, x]);
  await ouvre('modeles'); await vu('modeles', '.aww-modeles', /Pau.*Biarritz/); await p.keyboard.press('Escape');
  await ouvre('listes'); await vu('listes', '.al-entete', /manuel de vol/); await p.keyboard.press('Escape');
  await ouvre('metar'); await vu('metar', '.mj-score', /Message brut/i); await p.keyboard.press('Escape');
  await ouvre('fiabilite'); await vu('fiabilite', '.p-corps > *', /résultats|vérifi/); await p.keyboard.press('Escape');
  const t0 = Date.parse(CLOCK) - 5 * 36e5, trace = Array.from({ length: 60 }, (_, i) => [t0 + i * 60000, 43.38 + i * .001, -.42 - i * .018, i < 3 || i > 57 ? 600 : 2500, i < 3 || i > 57 ? 5 : 100]);
  await ouvre('apres', { trace, route: [{ dep: 'LFBP', arr: 'LFBZ', legs: [] }] }); await vu('apres', '.ap-stats', /Images du vol/);
  await p.click('[data-i="photos"]'); await vu('photos', '.aww-photos', /Ajouter une photo/); await p.click('[data-i="souvenir"]'); await vu('souvenir', '.s-canvas', /Enregistrer/); await p.keyboard.press('Escape'); await p.keyboard.press('Escape');
  dit(!await p.$('.p-cadre'), 'un écran reste ouvert'); await ouvre('club'); await vu('club', '.aww-club, .club, [class*="club"]', /LFBP/); await p.keyboard.press('Escape');
  if (errs.length) problems.push(`[${name} ${fmt}] écrans, erreurs JS : ${[...new Set(errs)].join(' | ')}`); await ctx.close();
}

// chaque tuto est suivi jusqu'au bout en touchant les vrais boutons : un bouton renommé, caché ou couvert par la bulle fait échouer le test
async function tutos(name, br, o, fmt) {
  const dit = (ok, m) => { if (!ok) problems.push(`[${name} ${fmt}] tutos : ${m}`); }, { ctx, p, errs } = await prepare(br, o); ctx.setDefaultTimeout(20000);
  if (fmt === 'iphone') await p.click('#detail-close');   // sur téléphone, le résultat prend tout l'écran
  await p.click('#aww-aide-btn'); if (!await attend(p, () => !!document.querySelector('#aww-aide [data-a="tutos"]'), 15000, 500) && SHOT) await p.screenshot({ path: `${SHOT}-${name}-${fmt}-aide-bloque.png` }); if (SHOT) await p.screenshot({ path: `${SHOT}-${name}-${fmt}-aide.png` }); await p.click('#aww-aide [data-a="tutos"]'); await attend(p, () => !!document.querySelector('[data-tuto]')); if (SHOT) await p.screenshot({ path: `${SHOT}-${name}-${fmt}-tutos.png` });
  // vidéos et PDF de l'écran Aide : chaque vidéo existe, ne se charge qu'à la demande et porte un titre lisible
  const media = await p.evaluate(async () => {
    const S = document.querySelector('#aww-aide'), d = S.querySelector('.a-films'), avant = S.querySelectorAll('video').length; d.open = true; for (let i = 0; i < 50 && !d.querySelector('[data-a="film"]'); i++) await new Promise((r) => { const c = new MessageChannel(); c.port1.onmessage = r; fetch('map.css').then(() => c.port2.postMessage(1)); });
    const B = [...d.querySelectorAll('[data-a="film"]')], ko = []; for (const b of B) { b.click(); const v = d.querySelector('video'), r = await fetch(v.src, { method: 'HEAD' }); if (!r.ok || d.querySelectorAll('video').length !== 1 || !v.controls || v.preload !== 'none' || !v.muted || !v.getAttribute('aria-label').includes(b.querySelector('b').textContent)) ko.push(b.dataset.id); }
    B[B.length - 1].click(); const L = [...S.querySelectorAll('a[download]')], pdf = []; for (const a of L) pdf.push((await fetch(a.href, { method: 'HEAD' })).ok && /\d+ pages, \d+,\d Mo/.test(a.textContent) && a.getBoundingClientRect().height >= 43.5);
    return { avant, n: B.length, reste: d.querySelectorAll('video').length, ko, pdf }; });
  dit(media.avant === 0 && media.reste === 0 && media.n === await p.evaluate(() => Object.keys(window.AWW_tutos.TUTOS).length) && !media.ko.length && media.pdf.length === 3 && media.pdf.every(Boolean), `vidéos et PDF : ${JSON.stringify(media)}`);
  const ids = await p.$$eval('[data-tuto]', (B) => B.map((b) => b.dataset.tuto)), part = (process.env.TUTOS || ids.join()).split(',');
  for (const id of ids.filter((x) => part.includes(x))) {
    if (!await p.$(`[data-tuto="${id}"]`)) { await p.evaluate(() => window.AWW_kit.ouvre('tutos')); await attend(p, () => !!document.querySelector('[data-tuto]')); }
    await p.click(`[data-tuto="${id}"]`); const vus = [];
    for (let k = 0; k < 16; k++) {
      const pret = await attend(p, () => { const r = document.querySelector('.t-rond'), b = document.querySelector('.t-bulle'); return !b || /C'est fait|Je ne vois pas/.test(b.innerText) || (r && !r.hidden); }, 45000, /Calculer|Chercher les/.test(vus[vus.length - 1]) ? 15000 : 1000), t = await T(p, '.t-bulle');
      if (!pret || !t || /Je ne vois pas/.test(t)) { dit(false, `${id} bloqué après « ${vus.join(' › ').slice(-200)} » : ${t}`); if (SHOT) await p.screenshot({ path: `${SHOT}-${name}-${fmt}-tuto-${id}-bloque.png` }); break; }
      if (/C'est fait/.test(t)) break; vus.push(t.slice(0, 70)); const ou = () => p.evaluate(() => document.querySelector('.t-rond').style.cssText); for (let a = '', b = await ou(), n = 0; a !== b && n < 12; n++) { a = b; await p.clock.runFor(600); b = await ou(); }   // l'écran finit de bouger if (SHOT) await p.screenshot({ path: `${SHOT}-${name}-${fmt}-tuto-${id}${k}.png` });
      const e = await p.evaluate(() => { const r = document.querySelector('.t-rond').getBoundingClientRect(), b = document.querySelector('.t-bulle').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + Math.min(r.height / 2, 60), couvre: r.height < innerHeight / 2 && Math.min(r.bottom, b.bottom) - Math.max(r.top, b.top) > 8 && Math.min(r.right, b.right) - Math.max(r.left, b.left) > 8, dehors: b.left < 0 || b.right > innerWidth + 1 || b.top < 0 || b.bottom > innerHeight + 1, moi: !!document.querySelector('[data-t="moi"]') }; });
      dit(!e.couvre && !e.dehors, `${id}, bulle mal placée : ${t.slice(0, 80)}`);
      if (e.moi) { await p.mouse.click(e.x, e.y); await p.clock.runFor(300);  if ((await T(p, '.t-bulle')) === t) { dit(false, `${id}, le bouton montré ne répond pas : ${t.slice(0, 90)}`); await p.click('[data-t="moi"]'); } }
      else { const v = /départ : son/.test(t) ? ['#pf-dep', 'LFBP'] : /arrivée\./.test(t) && /Pareil/.test(t) ? ['#pf-arr', 'LFBZ'] : /par exemple Biarritz/.test(t) ? ['#search', 'Biarritz'] : /nom à ta liste/.test(t) ? ['.al-form input[name="nom"]', 'Essai'] : /manuel de vol, un point/.test(t) ? ['.al-form textarea', 'Avant :\nPoint un\nPoint deux'] : null; if (v) await p.fill(v[0], v[1]); await p.click('[data-t="suite"]'); }
    }
    dit(await p.evaluate((x) => (JSON.parse(localStorage.getItem('aww.tutos')) || []).includes(x), id), `${id} pas fini`); if (await p.$('[data-t="stop"]')) await p.click('[data-t="stop"]'); dit(!await p.$('.t-bulle, .t-rond'), `${id} : la bulle reste`);
    await p.evaluate(() => { document.querySelectorAll('.p-cadre .p-fermer').forEach((b) => b.click()); const f = document.querySelector('#envol [data-a="annuler"]'); if (f) f.click(); });
  }
  if (errs.length) problems.push(`[${name} ${fmt}] tutos, erreurs JS : ${[...new Set(errs)].join(' | ')}`); await ctx.close();
}

const JEUX = { blanc, examen, survol, ciel: cielPrevu, tdp, montagne, sejour, depart, ecrans, tutos, minuit }, FORMATS = [['iphone', { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, colorScheme: 'light' }], ['mac', { viewport: { width: 1440, height: 900 }, colorScheme: 'dark' }]];
for (const name of (process.env.BROWSERS || 'chromium').split(',')) {
  // 3D : le survol doit vraiment être dessiné. Carte graphique sur Mac, rendu logiciel sur le serveur de tests (très lent : une page à la fois, et jamais pour les autres écrans)
  const lance = (args) => pw[name].launch(name === 'chromium' ? { args, ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}) } : {});
  const joue = async (k, br, [f, o]) => { try { await JEUX[k](name, br, o, f); } catch (e) { problems.push(`[${name} ${f}] ${k} interrompu : ${e.message.split('\n').slice(0, 9).join(' ')}`); } };
  const plats = SEUL.filter((k) => JEUX[k] && !['survol', 'ciel', 'tdp'].includes(k)), trois = ['survol', 'ciel', 'tdp'].filter((k) => SEUL.includes(k));
  if (plats.length) { const br = await lance([]); await Promise.all(plats.flatMap((k) => FORMATS.map((F) => joue(k, br, F)))); await br.close(); }
  if (trois.length) { const br = await lance([...(process.platform === 'darwin' ? ['--use-angle=metal'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader']), '--ignore-gpu-blocklist']); for (const k of trois) for (const F of FORMATS) await joue(k, br, F); await br.close(); }
}
server.close();
if (problems.length) { console.log(`${problems.length} problème(s) :\n - ${problems.join('\n - ')}\nÉCHEC.`); process.exit(1); }
console.log(`OK : ${SEUL.join(', ')} vérifiés sur téléphone et ordinateur.`);
