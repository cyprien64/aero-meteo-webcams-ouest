// Vidéos muettes des petits tutos (redesign/guide/videos/<tuto>.mp4) et image de chaque étape pour les PDF. Usage : node tests/guide_tutos.mjs <dossier du site> <dossier de travail> [tuto,tuto…]
// Le vrai site est ouvert au format iPhone, chaque tuto est suivi du début à la fin, une image par étape ; ffmpeg enchaîne les images. La bulle du tuto sert de sous-titre : aucun son n'est nécessaire.
// Sort dans <travail> : <tuto>.mp4, etapes/<tuto>-<n>.jpg et etapes.json (textes et images, lus par tests/guide_pdf.mjs). Le dossier du site doit avoir un data/live complet.
// Météo simulée (tests/guide_meteo.mjs), jamais Open-Meteo. Il faut Chromium (CHROMIUM_PATH) et ffmpeg avec libx264.
import { mkdir, readFile, rm, writeFile, stat } from 'node:fs/promises'; import { execFile } from 'node:child_process'; import { promisify } from 'node:util'; import { join } from 'node:path';
import pw from 'playwright-core'; import { NOW, serveur, meteo } from './guide_meteo.mjs';
const [, , SITE, OUT, SEUL] = process.argv, PORT = 8797, lance = promisify(execFile), srv = serveur(SITE, PORT), err = [];
const br = await pw.chromium.launch({ args: ['--lang=fr-FR'], env: { ...process.env, LANG: 'fr_FR.UTF-8', LANGUAGE: 'fr' }, ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}) }), IMG = join(OUT, 'etapes'), TMP = join(OUT, 'tmp');
await mkdir(IMG, { recursive: true }); await mkdir(TMP, { recursive: true });
const VOL = { dep: 'LFBP', arr: 'LFBZ', ft: 2500, m1: 75, m2: 70, m3: 0, fuel: 80, time: '2026-12-26T13:00:00.000Z' }, AVEC_VOL = ['resultat', 'heure', 'dossier', 'repeter', 'retour', 'pars', 'jour', 'modeles'];
const W = 390, HT = 844, BANDE = 24, FONDU = .35;

// durée d'une image : le temps de lire la bulle ; toute la vidéo tient entre 15 et 40 secondes
const lecture = (t) => Math.min(4.2, Math.max(2.2, 1.2 + t.length / 32));
function regle(L, min = 16, max = 38) { const s = L.reduce((a, b) => a + b, 0), k = s > max ? max / s : s < min ? min / s : 1; return L.map((d) => d * k); }
console.assert(Math.round(regle([30, 30]).reduce((a, b) => a + b)) === 38 && Math.round(regle([2, 2]).reduce((a, b) => a + b)) === 16 && regle([10, 10])[0] === 10, 'regle : durée entre 16 et 38 s');

async function ouvre(hash) {
  const c = await br.newContext({ viewport: { width: W, height: HT }, deviceScaleFactor: 2, serviceWorkers: 'block', bypassCSP: true, hasTouch: true, isMobile: true, colorScheme: 'light', locale: 'fr-FR', timezoneId: 'Europe/Paris', permissions: ['geolocation'], geolocation: { latitude: 43.4, longitude: -.75 } });
  await c.addInitScript(() => { const s = (k, v) => localStorage.getItem('aww.' + k) == null && localStorage.setItem('aww.' + k, JSON.stringify(v)); s('favs', ['LFBP', 'LFBT', 'LFBZ']); s('tourDone', 1); s('debut', 'carte'); s('newsSeen', 9999); s('conseils', ['resultat', 'preparer', 'moi', 'meteo', 'carte']); });
  const p = await c.newPage(); await p.clock.install({ time: NOW }); p.setDefaultTimeout(20000); p.on('pageerror', (e) => err.push(e.message));
  await p.route(/workers\.dev|api\.met\.no|aviationweather\.gov/, (r) => r.abort());   // sinon le site lit les vrais METAR du jour, pas ceux de l'heure simulée
  await p.route(/open-meteo\.com/, (r) => { const b = meteo(new URL(r.request().url())); return b ? r.fulfill({ status: 200, headers: { 'Access-Control-Allow-Origin': '*' }, contentType: 'application/json', body: b }) : r.fulfill({ status: 429, contentType: 'application/json', body: '{"error":true}' }); });
  await p.goto(`http://localhost:${PORT}/map.html?skin=redesign${hash ? `&p=1#vol=${Buffer.from(JSON.stringify(hash)).toString('base64url')}` : ''}`);
  for (let i = 0; i < 80 && !await p.evaluate(() => !!(window.AWW && window.AWW_marques && window.AWW.AIR && Object.keys(window.AWW.metars).length)); i++) await p.waitForTimeout(250);
  if (hash) { await p.waitForSelector('.r-haut [data-a="repeter"]', { timeout: 60000 }); await p.waitForTimeout(2500); } else { await p.evaluate(() => window.AWW.map.setView([43.42, -.9], 8, { animate: false })); await p.waitForTimeout(2500); }
  return p;
}

// ce que la personne écrit ou fait, étape par étape (sélecteur de l'étape) ; x.photo() garde une image de plus
const ECRIT = { '#pf-dep': 'LFBP', '#pf-arr': 'LFBZ', '#pf-m1': '75', '#pf-fuel': '80', '#search': 'Biarritz', '.al-form input[name="nom"]': 'Avant le départ', '.al-form textarea': 'Exemple :\nPremier point de ton manuel\nDeuxième point\nTroisième point', '#aww-moi [data-f="mins"] input[name="ceil"]': '2000' };
const touche = (p, x, y) => p.evaluate(([a, b]) => { const d = document.createElement('div'); d.id = 't-doigt'; d.style.cssText = `position:fixed;z-index:5000;left:${a - 24}px;top:${b - 24}px;width:48px;height:48px;border-radius:50%;background:rgba(26,95,196,.35);box-shadow:0 0 0 3px #fff,0 0 0 5px rgba(26,95,196,.9);pointer-events:none`; document.querySelector('#t-doigt')?.remove(); document.body.append(d); }, [x, y]);
const sans = (p) => p.evaluate(() => document.querySelector('#t-doigt')?.remove());
const appuie = async (p, x, y, photo) => { await touche(p, x, y); await photo(.7); await sans(p); await p.mouse.click(x, y); };
const FAIT = {
  'mesurer #map': async (p, photo) => { await p.evaluate(() => window.AWW.map.fitBounds([[43.38, -.4186], [43.4684, -1.5233]], { paddingTopLeft: [50, 110], paddingBottomRight: [60, 520], animate: false })); await p.waitForTimeout(1500);
    for (const c of [[43.38, -.4186], [43.4684, -1.5233]]) { const [x, y] = await p.evaluate((l) => { const q = window.AWW.map.latLngToContainerPoint(l), r = document.querySelector('#map').getBoundingClientRect(); return [q.x + r.left, q.y + r.top]; }, c); await touche(p, x, y); await photo(.8); await sans(p); await p.evaluate((l) => window.AWW.map.fire('click', { latlng: window.L.latLng(l) }), c); await p.waitForTimeout(600); } await photo(1.6, 1); },
  'mesurer #ms-go': async (p, photo) => { await p.click('#ms-go'); await p.waitForTimeout(1500); await p.evaluate(() => document.querySelector('#ms-go').scrollIntoView({ block: 'start' })); await p.waitForTimeout(500); await photo(2.4, 1); },
  'zones .aww-perso[open] details[open] .alt-filter': async (p, photo) => { await p.selectOption('#alt-filter', { index: 4 }); await p.waitForTimeout(1500); await photo(1.8, 1); },
  'heure #ts-r': async (p, photo) => { for (const m of [915, 990]) { await p.$eval('#ts-r', (e, v) => { e.value = v; e.dispatchEvent(new Event('input', { bubbles: true })); }, m); await p.waitForTimeout(1500); await photo(1.4, m === 990); } },
  'heure #ts-use': async (p, photo) => { await photo(1.5); },
  'retour .j-jours': async (p, photo) => { await p.click('.j-jours [data-k="3"]'); await p.waitForTimeout(500); await p.evaluate(() => document.querySelector('.p-corps').scrollTo(0, 0)); await photo(1.8, 1); },
  'metar .mj-choix:not(:empty), .mj-retour': async (p, photo) => { const b = p.locator('.mj-choix button').first(), r = await b.boundingBox(); await appuie(p, r.x + r.width / 2, r.y + r.height / 2, photo); await p.waitForTimeout(500); await photo(3, 1); },
  'limites #aww-moi [data-f="mins"] input[name="xw"]': async (p, photo) => { for (const [k, v] of [['vis', 8], ['wind', 20], ['xw', 10]]) await p.fill(`#aww-moi [data-f="mins"] input[name="${k}"]`, String(v)); await photo(1.6, 1); },
  'apres .p-cadre .p-corps, .p-cadre .p-corps .p-liste': async (p, photo) => { await p.locator('.p-cadre .p-liste .p-choix').first().click(); await p.waitForSelector('.ap-stats'); await p.evaluate(() => { document.querySelector('.t-rond').style.display = 'none'; }); await p.waitForTimeout(900); await photo(3, 1); await p.evaluate(() => { document.querySelector('.t-rond').style.display = ''; }); },
  'listes .al-lecture': async (p, photo) => { for (let i = 0; i < 2; i++) { await p.locator('.al-lecture input').nth(i).click(); await p.waitForTimeout(300); } await photo(1.6, 1); },
};

const carton = (t, d) => `<body style="margin:0;width:${W}px;height:${HT}px;display:flex;flex-direction:column;justify-content:center;align-items:center;text-align:center;background:linear-gradient(#0F2F63,#2F78C8 62%,#F2A65A);color:#fff;font-family:-apple-system,system-ui,sans-serif"><svg width="104" viewBox="0 0 96 96"><path d="M22 76 L48 20 L74 76" fill="none" stroke="#fff" stroke-width="8"/><path d="M38 62 a10 10 0 0 1 20 0 Z" fill="#FFC96B"/><path d="M12 62 H84" stroke="#fff" stroke-width="5" stroke-linecap="round"/></svg><h1 style="font-size:34px;line-height:1.15;margin:26px 34px 10px;letter-spacing:-.4px">${t}</h1><p style="font-size:19px;margin:0 40px;opacity:.92">${d}</p></body>`;
const q0 = await br.newPage({ viewport: { width: W, height: HT }, deviceScaleFactor: 2 });
await q0.setContent(`<body style="margin:0;background:#1d2b3a;color:#fff;font:600 13px/${BANDE}px -apple-system,system-ui,sans-serif;text-align:center">Météo simulée</body>`); await q0.screenshot({ path: join(TMP, 'bande.png'), clip: { x: 0, y: 0, width: W, height: BANDE } });

async function tuto(id, T) {
  const p = await ouvre(AVEC_VOL.includes(id) ? VOL : null), S = [], E = []; let n = 0;   // S : images de la vidéo ; E : étapes du PDF
  if (id === 'apres') {   // un vol d'exemple, fabriqué : la liste n'est pas vide
    await p.evaluate((now) => window.AWW_kit.ouvre('apres', { trace: Array.from({ length: 60 }, (_, i) => [now - 72e6 + i * 36e3, 43.38 + i * .0015, -.4186 - i * .0187, i < 3 || i > 57 ? 600 : 2500, i < 3 || i > 57 ? 5 : 100]), route: [{ dep: 'LFBP', arr: 'LFBZ', legs: [] }] }), NOW);
    await p.waitForSelector('.ap-stats'); await p.waitForTimeout(500); await p.evaluate(() => document.querySelectorAll('.p-cadre .p-fermer').forEach((b) => b.click()));
  }
  await q1.setContent(carton(T.t, T.d)); const c0 = join(TMP, `${id}-0.png`); await q1.screenshot({ path: c0 }); S.push([c0, 2]);
  await p.evaluate(() => window.AWW_kit.ouvre('tutos')); await p.waitForSelector('[data-tuto]'); await p.waitForTimeout(600); await p.evaluate((x) => document.querySelector(`[data-tuto="${x}"]`).click(), id);
  let titre = '', k = 0;
  for (; k < 20; k++) {
    await p.waitForFunction((a) => { const r = document.querySelector('.t-rond'), b = document.querySelector('.t-bulle'); return b && b.innerText !== a && (/C'est fait|Je ne vois pas/.test(b.innerText) || !r.hidden); }, titre, { timeout: 70000 }); await p.waitForTimeout(1100);
    titre = await p.evaluate(() => document.querySelector('.t-bulle').innerText); if (/Je ne vois pas/.test(titre)) throw new Error(`${id}, étape ${k + 1} : bouton introuvable`);
    const fini = /C'est fait/.test(titre), i = fini ? -1 : +/(\d+) sur/.exec(titre)[1] - 1, e = T.e[i], texte = fini ? 'C\'est fait.' : await p.evaluate(() => document.querySelector('.t-t').innerHTML);
    const photo = async (d, garde) => { const f = join(TMP, `${id}-${++n}.png`); await p.screenshot({ path: f }); S.push([f, d]); if (garde) { const j = `${id}-${E.length + 1}.jpg`; await lance('ffmpeg', ['-v', 'error', '-y', '-i', f, '-vf', 'scale=620:-2:flags=lanczos', '-q:v', '4', join(IMG, j)]); E.push({ texte: garde === 1 || garde === true ? E[E.length - 1].texte : garde, suite: garde === 1 || garde === true, img: j, etape: i + 1 }); } };
    await photo(fini ? 1.6 : lecture(texte.replace(/<[^>]+>/g, '')), fini ? 0 : texte); if (fini) break;
    const val = ECRIT[e.s]; if (val) { await p.fill(e.s, val); if (/pf-(dep|arr)/.test(e.s)) await p.press(e.s, 'Tab'); await p.waitForTimeout(700); await photo(1.1); }
    const fait = FAIT[`${id} ${e.s}`]; if (fait) await fait(p, photo);
    const c = await p.evaluate(() => { const r = document.querySelector('.t-rond').getBoundingClientRect(); return [r.x + r.width / 2, r.y + Math.min(r.height / 2, 60)]; });
    if (e.f === 'appui') { await touche(p, ...c); await photo(.6); await sans(p); await p.evaluate(() => document.querySelector('[data-t="moi"]').click()); } else await p.evaluate(() => document.querySelector('[data-t="suite"]').click());
  }
  await p.context().close();
  const D = regle(S.map((x) => x[1])), arg = S.flatMap(([f], i) => ['-loop', '1', '-framerate', '20', '-t', (D[i] + FONDU).toFixed(2), '-i', f]); let g = '', av = '[v0]', t = 0;
  S.forEach((_, i) => { g += `[${i}:v]scale=540:-2:flags=lanczos,setsar=1,format=yuv420p[v${i}];`; });
  for (let i = 1; i < S.length; i++) { t += D[i - 1]; g += `${av}[v${i}]xfade=transition=fade:duration=${FONDU}:offset=${t.toFixed(2)}[x${i}];`; av = `[x${i}]`; }
  g += `[${S.length}:v]scale=540:34[b];${av}pad=540:ih+34:0:0:0x1d2b3a[c];[c][b]overlay=0:H-34:shortest=0,format=yuv420p[o]`;
  const f = join(OUT, `${id}.mp4`), total = D.reduce((a, b) => a + b, 0);
  await lance('ffmpeg', ['-v', 'error', '-y', ...arg, '-loop', '1', '-framerate', '20', '-t', (total + 1).toFixed(2), '-i', join(TMP, 'bande.png'), '-filter_complex', g, '-map', '[o]', '-t', total.toFixed(2), '-an', '-c:v', 'libx264', '-profile:v', 'high', '-preset', 'slow', '-tune', 'stillimage', '-crf', '30', '-r', '20', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', f], { maxBuffer: 1e8 });
  console.log(`${id} : ${E.length} images, ${total.toFixed(0)} s, ${Math.round((await stat(f)).size / 1024)} Ko`);
  return { titre: T.t, sous: T.d, duree: Math.round(total), etapes: E };
}
const q1 = await br.newPage({ viewport: { width: W, height: HT }, deviceScaleFactor: 2 });

// textes des tutos lus dans le site lui-même : une étape changée change la vidéo et le PDF
const p0 = await ouvre(null); await p0.evaluate(() => window.AWW_kit.ouvre('tutos')); await p0.waitForSelector('[data-tuto]');
const { T, R } = await p0.evaluate(() => ({ T: window.AWW_tutos.TUTOS, R: window.AWW_tutos.RANGS })); await p0.context().close();
let J = { rangs: R, tutos: {} }; try { J = { ...JSON.parse(await readFile(join(OUT, 'etapes.json'), 'utf8')), rangs: R }; } catch { /* premier passage */ }
const L = SEUL ? SEUL.split(',') : Object.keys(T);
await Promise.all([0, 1, 2].map(async () => { while (L.length) { const id = L.shift(); try { J.tutos[id] = await tuto(id, T[id]); } catch (e) { console.log(`${id} : ÉCHEC ${e.message.split('\n')[0]}`); process.exitCode = 1; } } }));   // trois à la fois
await writeFile(join(OUT, 'etapes.json'), JSON.stringify(J, null, 1)); await rm(TMP, { recursive: true, force: true });
console.log(`erreurs JavaScript : ${err.length} ${[...new Set(err)].slice(0, 5).join(' | ')}`); await br.close(); srv.close();
