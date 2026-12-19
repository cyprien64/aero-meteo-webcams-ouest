// Test navigateur du panneau « Mon carnet » avec un Supabase entièrement simulé (aucune requête réelle, Open-Meteo coupé).
// Joue : bouton caché si supabase-config.js est vide ; lien e-mail (retour ?code= PKCE) → QR TOTP → carnet (aal2) ; ajout, affichage en texte brut,
// refus avant envoi, export CSV, « tout supprimer », déconnexion ; app Mac : lien de l'e-mail collé dans l'app, code échangé par l'app.
// Usage : node tests/carnet_browser_test.mjs [port]   ·   CHROMIUM=<chemin du binaire> si playwright n'a pas son navigateur
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..'), PORT = +(process.argv[2] || 8622);
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml' };
const server = createServer(async (req, res) => {
  const p = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^(\.\.[/\\])+/, '');
  try { const body = await readFile(join(ROOT, p)); res.writeHead(200, { 'Content-Type': TYPES[extname(p)] || 'application/octet-stream' }); res.end(body); } catch { res.writeHead(404); res.end(); }
}).listen(PORT, '127.0.0.1');
const require = createRequire(import.meta.url);
let pw; try { pw = require('playwright'); } catch { pw = require('playwright-core'); }
const { chromium } = pw;
const B = `http://127.0.0.1:${PORT}/map.html`, F = 'https://fake.supabase.test';
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const jwt = (aal) => `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: 'u1', aal, role: 'authenticated', exp: Math.floor(Date.now() / 1000) + 3600, email: 'a@b.test', amr: [{ method: 'otp', timestamp: 1 }] })}.sig`;
let verified = false; const rows = []; const log = [];
const user = () => ({ id: 'u1', email: 'a@b.test', aud: 'authenticated', role: 'authenticated', factors: verified ? [{ id: 'f1', factor_type: 'totp', status: 'verified', friendly_name: '' }] : [] });
const sess = (aal) => ({ access_token: jwt(aal), token_type: 'bearer', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, refresh_token: 'r', user: user() });
const browser = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {});
const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
const run = async (withCfg, app = false) => {
  const page = await browser.newPage();
  const errs = []; page.on('pageerror', (e) => errs.push(e.message));
  page.on('dialog', (d) => d.accept(d.type() === 'prompt' ? 'SUPPRIMER' : undefined));
  // app Mac simulée : drapeau du pont, et lien de l'e-mail suivi sans redirection comme le fait bridge.js (curl sans -L)
  if (app) await page.addInitScript((F) => {
    window.AWW_APP = {};
    const f = window.fetch.bind(window);
    window.fetch = (u, o = {}) => (String(u).startsWith(`${F}/auth/v1/verify`) && o.redirect === 'manual'
      ? Promise.resolve(new Response('', { status: 303, headers: { Location: 'https://cyprien64.github.io/aero-meteo-webcams-ouest/map.html?code=lien-colle' } })) : f(u, o));
  }, F);
  await page.route(/^https?:\/\/(?!127\.0\.0\.1|fake\.supabase)/, (r) => (/open-meteo/.test(r.request().url()) ? r.fulfill({ status: 429, body: '' }) : r.abort()));
  // le vrai supabase-config.js est rempli depuis la mise en service : config de test, ou config vide (bouton caché)
  await page.route('**/supabase-config.js', (r) => r.fulfill({ contentType: 'text/javascript', body: withCfg ? `window.AWW_SUPABASE = { url: '${F}', key: 'sb_publishable_test' };` : "window.AWW_SUPABASE = { url: '', key: '' };" }));
  await page.route(`${F}/**`, async (r) => {
    const u = new URL(r.request().url()), m = r.request().method();
    const j = (o, s = 200) => r.fulfill({ status: s, contentType: 'application/json', body: JSON.stringify(o), headers: CORS });
    log.push(`${m} ${u.pathname}${u.search}`);
    if (m === 'OPTIONS') return j({});
    const p = u.pathname;
    if (p === '/auth/v1/otp') return j({});
    if (p === '/auth/v1/token' && u.searchParams.get('grant_type') === 'pkce') return j(sess('aal1'));   // retour du lien e-mail
    if (p === '/auth/v1/user') return j(user());
    if (p === '/auth/v1/factors' && m === 'POST') return j({ id: 'f1', type: 'totp', totp: { qr_code: 'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg"/>', secret: 'SECRETBASE32', uri: 'otpauth://x' } });
    if (p.endsWith('/challenge')) return j({ id: 'c1', type: 'totp', expires_at: Math.floor(Date.now() / 1000) + 300 });
    if (p.endsWith('/verify')) { verified = true; return j(sess('aal2')); }
    if (p === '/auth/v1/logout') return r.fulfill({ status: 204, headers: CORS });
    if (p === '/rest/v1/flights' && m === 'GET') return j(rows);
    if (p === '/rest/v1/flights' && m === 'POST') { rows.push({ id: 'v' + rows.length, ...JSON.parse(r.request().postData()) }); return r.fulfill({ status: 201, body: '', headers: CORS }); }
    if (p === '/rest/v1/flights' && m === 'DELETE') { rows.splice(0); return r.fulfill({ status: 204, headers: CORS }); }
    return j({ msg: 'inconnu' }, 404);
  });
  await page.goto(B); await page.waitForTimeout(1500);
  const hidden = !(await page.isVisible('#btn-carnet'));
  return { page, errs, hidden };
};
const fails = []; const ok = (c, m) => { console.log((c ? 'ok   ' : 'ÉCHEC ') + m); if (!c) fails.push(m); };
let { page, errs, hidden } = await run(false);
ok(hidden === true, 'config vide : bouton caché');
ok(!log.length && !(await page.evaluate(() => !!window.supabase)), 'config vide : rien chargé, aucune requête Supabase');
await page.close();
({ page, errs, hidden } = await run(true));
ok(hidden === false, 'config remplie : bouton visible');
ok(!(await page.evaluate(() => !!window.supabase)), 'supabase-js pas chargé avant le clic');
await page.click('#btn-carnet'); await page.waitForSelector('#carnet-dlg[open]');
await page.fill('#carnet-dlg input[type=email]', 'a@b.test'); await page.click('text=Recevoir le lien de connexion'); await page.waitForTimeout(300);
ok(log.some((l) => l.startsWith('POST /auth/v1/otp')), 'demande de lien envoyée');
ok(!(await page.$('#carnet-dlg input[placeholder="code reçu"]')), 'pas de champ « code » (l\'e-mail ne contient qu\'un lien)');
await page.goto(`${B}?code=lien-e-mail`);   // le pilote ouvre le lien dans le même navigateur : le carnet s'ouvre seul
await page.waitForSelector('#carnet-dlg img[alt="QR code TOTP"]', { timeout: 5000 }).catch(() => {});
ok(await page.$('#carnet-dlg img[alt="QR code TOTP"]'), 'aal1 : QR code TOTP affiché');
await page.fill('#carnet-dlg input[placeholder="6 chiffres"]', '654321'); await page.click('#carnet-dlg >> text=Valider');
await page.waitForSelector('text=Ajouter le vol', { timeout: 5000 }).catch(() => {});
ok(await page.$('text=Ajouter le vol'), 'aal2 : carnet affiché');
const inputs = await page.$$('#carnet-dlg .row label input');
if (inputs.length >= 9) {
  await inputs[1].fill('f-haff'); await inputs[2].fill('lfbp'); await inputs[3].fill('LFBZ'); await inputs[4].fill('09:00'); await inputs[5].fill('10:00'); await inputs[8].fill('<img src=x onerror=alert(1)>');
  await page.click('text=Ajouter le vol'); await page.waitForTimeout(500);
  ok(rows.length === 1 && rows[0].registration === 'F-HAFF' && rows[0].dep === 'LFBP' && !('user_id' in rows[0]), 'vol ajouté, en majuscules, sans user_id envoyé');
  ok((await page.textContent('#carnet-dlg table')).includes('<img src=x'), 'remarque affichée en texte brut');
  ok(!(await page.$('#carnet-dlg table img')), 'aucune balise interprétée');
  const in2 = await page.$$('#carnet-dlg .row label input');
  await in2[1].fill('F-HAFF'); await in2[2].fill('LFBP'); await in2[3].fill('LFBZ'); await in2[4].fill('11:00'); await in2[5].fill('10:00'); await page.click('text=Ajouter le vol'); await page.waitForTimeout(200);
  ok(rows.length === 1 && (await page.textContent('#carnet-dlg .carnet-msg')).includes('fin'), 'heure de fin avant début refusée avant envoi');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('text=Exporter en CSV')]);
  ok(/carnet-.*\.csv/.test(dl.suggestedFilename()), 'export CSV téléchargé');
  await page.click('text=Supprimer toutes mes données'); await page.waitForTimeout(500);
  ok(log.some((l) => l.startsWith('DELETE /rest/v1/flights?user_id=eq.u1')) && rows.length === 0, 'tout supprimer : DELETE filtré sur user_id');
  await page.click('text=Se déconnecter'); await page.waitForTimeout(500);
  ok(await page.$('#carnet-dlg input[type=email]'), 'déconnexion : retour à l\'écran de connexion');
} else ok(false, `champs du formulaire introuvables (${inputs.length})`);
// app Mac : le lien de l'e-mail est collé dans l'app, qui échange elle-même le code (sa clé PKCE)
const errs1 = errs; await page.close(); verified = false;
({ page, errs } = await run(true, true));
await page.click('#btn-carnet'); await page.waitForSelector('#carnet-dlg[open]');
await page.fill('#carnet-dlg input[type=email]', 'a@b.test'); await page.click('text=Recevoir le lien de connexion'); await page.waitForTimeout(300);
ok((await page.textContent('#carnet-dlg .carnet-msg')).includes('Copier le lien'), 'app : consigne « copier le lien » au lieu de « ouvrir le lien »');
const n0 = log.length;
await page.fill('#carnet-dlg input[type=url]', 'https://autre.example/auth/v1/verify?token=x'); await page.click('text=Se connecter avec ce lien'); await page.waitForTimeout(200);
ok((await page.textContent('#carnet-dlg .carnet-msg')).includes('lien entier') && log.length === n0, 'app : lien d\'un autre site refusé, sans requête');
await page.fill('#carnet-dlg input[type=url]', `${F}/auth/v1/verify?token=pkce_x&type=magiclink`); await page.click('text=Se connecter avec ce lien');
await page.waitForSelector('#carnet-dlg img[alt="QR code TOTP"]', { timeout: 5000 }).catch(() => {});
ok(await page.$('#carnet-dlg img[alt="QR code TOTP"]') && log.slice(n0).some((l) => l.startsWith('POST /auth/v1/token?grant_type=pkce')), 'app : lien collé, code échangé, QR code TOTP (aal1)');
errs.push(...errs1);
ok(!errs.length, 'aucune erreur JS : ' + errs.join(' | '));
console.log(log.filter((l) => !l.startsWith('OPTIONS')).join('\n'));
await browser.close(); server.close();
process.exit(fails.length ? 1 : 0);
