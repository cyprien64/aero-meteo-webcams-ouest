// Vérifie la sauvegarde et la restauration des données, sans requête extérieure.
// Usage : node tests/sauvegarde_test.mjs [dossier du site] [port]. BROWSERS=chromium,webkit ; CHROMIUM_PATH.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, relative, resolve, sep } from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(process.argv[2] || '.'), PORT = +(process.argv[3] || 8795);
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png' };
const server = createServer(async (req, res) => {
  try {
    const path = resolve(ROOT, `.${decodeURIComponent(new URL(req.url, 'http://localhost').pathname)}`);
    const rel = relative(ROOT, path);
    if (rel.startsWith(`..${sep}`) || rel === '..') throw new Error('adresse refusée');
    const body = await readFile(join(path, rel ? '' : 'index.html'));
    res.writeHead(200, { 'Content-Type': TYPES[extname(path)] || 'application/octet-stream' });
    res.end(body);
  } catch {
    res.writeHead(404);
    res.end();
  }
}).listen(PORT, '127.0.0.1');

const require = createRequire(fileURLToPath(import.meta.url));
let pw;
try { pw = require('playwright'); } catch { pw = require('playwright-core'); }

const problems = [], DEFAUTS_CONNUS = [];
const ok = (condition, message) => {
  console.log(`${condition ? 'OK' : 'ÉCHEC'} : ${message}`);
  if (!condition) problems.push(message);
};
const json = (value) => JSON.stringify(value);
const fixture = {
  'aww.pilots': json({ 'Camille Essai': { m: 72, lic: 'PPL', log: [{ d: '2026-12-20', n: 'LFBZ', r: 'LFBP', note: 'Nav inventée' }] } }),
  'aww.prep2.form': json({ dep: 'LFBP', arr: 'LFBZ', reg: 'F-HAFF' }),
  'aww.minima': json({ ceil: 1500, vis: 5, wind: 20, xw: 10 }),
  'aww.favs': json(['LFBP', 'LFBZ']),
};
const snapshot = (page) => page.evaluate(() => Object.fromEntries(
  Array.from({ length: localStorage.length }, (_, i) => {
    const key = localStorage.key(i);
    return [key, localStorage.getItem(key)];
  }),
));
const sansDerniereSauvegarde = (values) => Object.fromEntries(Object.entries(values)
  .filter(([key]) => key !== 'aww.lastBackup')
  .sort(([a], [b]) => a.localeCompare(b)));
const envoyerFichier = async (page, name, contents) => {
  const chooser = page.waitForEvent('filechooser');
  await page.evaluate(() => window.AWW_restore());
  await (await chooser).setFiles({ name, mimeType: 'application/json', buffer: Buffer.from(contents) });
};
const attendreSauvegarde = (page) => page.waitForFunction(() => typeof window.AWW_backup === 'function' && typeof window.AWW_restore === 'function', { timeout: 20000 });

async function run(browserName) {
  const browser = await pw[browserName].launch(browserName === 'chromium' && process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
  // waitForFunction de Playwright passe par eval, interdit sur le site ; la vraie sécurité est vérifiée dans repeter_test (« ecrans »)
  const context = await browser.newContext({ bypassCSP: true, acceptDownloads: true, serviceWorkers: 'block', locale: 'fr-FR' });
  await context.route('**/*', (route) => {
    const url = new URL(route.request().url());
    if (/open-meteo/i.test(url.hostname)) return route.fulfill({ status: 429, contentType: 'application/json', body: '{"error":true}' });
    if (url.hostname === '127.0.0.1' && url.port === String(PORT)) return route.continue();
    return route.abort();
  });
  const page = await context.newPage(), dialogs = [];
  page.on('dialog', async (dialog) => {
    const item = { type: dialog.type(), message: dialog.message() };
    dialogs.push(item);
    item.done = dialog.accept();
  });
  page.on('pageerror', (error) => problems.push(`[${browserName}] erreur navigateur : ${error.message}`));
  try {
    await page.goto(`http://127.0.0.1:${PORT}/map.html?skin=redesign`, { waitUntil: 'domcontentloaded' });
    await attendreSauvegarde(page);
    await page.evaluate((values) => {
      for (const [key, value] of Object.entries(values)) localStorage.setItem(key, value);
      localStorage.setItem('autre.application', '{"garde":"inchangé"}');
    }, fixture);
    const before = await snapshot(page);
    const [download] = await Promise.all([page.waitForEvent('download'), page.evaluate(() => window.AWW_backup())]);
    const filename = download.suggestedFilename();
    const saved = JSON.parse(await readFile(await download.path(), 'utf8'));
    const lastBackup = await page.evaluate(() => localStorage.getItem('aww.lastBackup'));
    ok(filename === `aero-meteo-mes-donnees-${new Date().toISOString().slice(0, 10)}.json`, `[${browserName}] nom du fichier de sauvegarde`);
    ok(saved.app === 'aero-meteo' && saved.v === 1 && !Number.isNaN(Date.parse(saved.at)) && saved.data && typeof saved.data === 'object', `[${browserName}] format app, v, at et data`);
    ok(['aww.pilots', 'aww.prep2.form', 'aww.minima', 'aww.favs'].every((key) => saved.data[key] === fixture[key]), `[${browserName}] profil, avion préféré, minimums, favoris et historique sauvegardés`);
    ok(Number(lastBackup) > 0, `[${browserName}] date de dernière sauvegarde enregistrée`);

    await page.evaluate(() => {
      localStorage.clear();
      window.AWW_confirm = async () => true;
    });
    const restoredNavigation = page.waitForNavigation({ waitUntil: 'domcontentloaded', timeout: 20000 });
    const alertCount = dialogs.length;
    await envoyerFichier(page, filename, JSON.stringify(saved));
    await restoredNavigation;
    await attendreSauvegarde(page);
    const restored = await snapshot(page);
    const expected = Object.fromEntries(Object.entries(before).filter(([key]) => /^aww\./.test(key) && !/^aww\.(prep2\.snaps|omcount|prep2\.remindSeen)$/.test(key)));
    ok(dialogs[alertCount]?.message.includes('Données restaurées'), `[${browserName}] confirmation de restauration et rechargement`);
    ok(json(sansDerniereSauvegarde(restored)) === json(sansDerniereSauvegarde(expected)), `[${browserName}] aller-retour fidèle hors date de sauvegarde`);

    await page.evaluate(() => {
      localStorage.setItem('aww.favs', '["LFXX"]');
      window.__confirmCalled = '';
      window.AWW_confirm = async (text) => { window.__confirmCalled = text; return false; };
    });
    const beforeCancel = await snapshot(page), previousUrl = page.url();
    await envoyerFichier(page, filename, JSON.stringify(saved));
    await page.waitForFunction(() => !!window.__confirmCalled);
    ok(/Restaurer/.test(await page.evaluate(() => window.__confirmCalled)), `[${browserName}] confirmation proposée avant restauration`);
    ok(json(await snapshot(page)) === json(beforeCancel) && page.url() === previousUrl, `[${browserName}] annulation sans changement ni rechargement`);

    for (const [label, contents] of [
      ['fichier d’une autre application', json({ app: 'autre-app', v: 1, at: new Date().toISOString(), data: {} })],
      ['JSON illisible', '{"'],
      ['fichier vide', ''],
    ]) {
      const beforeInvalid = await snapshot(page), currentDialogs = dialogs.length;
      const invalidDialog = page.waitForEvent('dialog', { timeout: 5000 });
      await envoyerFichier(page, `${label}.json`, contents);
      await invalidDialog;
      await dialogs[currentDialogs]?.done;
      ok(dialogs[currentDialogs]?.message.startsWith('Restauration impossible'), `[${browserName}] ${label} refusé avec le message attendu`);
      ok(json(await snapshot(page)) === json(beforeInvalid), `[${browserName}] ${label} ne change aucune donnée`);
    }

    await page.evaluate(() => {
      localStorage.setItem('aww.favs', '["LFXX"]');
      localStorage.setItem('aww.prep2.form', '{"reg":"F-XXXX"}');
      localStorage.setItem('aww.piege', '{"garde":"avant"}');
      localStorage.setItem('autre.application', '{"garde":"inchangé"}');
      window.AWW_confirm = async () => true;
    });
    const trap = { app: 'aero-meteo', v: 1, at: new Date().toISOString(), data: {
      'aww.favs': json(['LFBP']), 'aww.prep2.form': json({ reg: 'F-HAFF' }),
      'autre.application': json({ garde: 'piégé' }), 'aww.piege': 'ceci n’est pas du JSON',
    } };
    const trapNavigation = page.waitForNavigation({ waitUntil: 'domcontentloaded', timeout: 20000 });
    const trapAlertCount = dialogs.length;
    await envoyerFichier(page, 'fichier-piege.json', json(trap));
    await trapNavigation;
    await attendreSauvegarde(page);
    const filtered = await snapshot(page);
    ok(dialogs[trapAlertCount]?.message.includes('Données restaurées'), `[${browserName}] valeurs correctes restaurées depuis le fichier piégé`);
    ok(filtered['aww.favs'] === json(['LFBP']) && filtered['aww.prep2.form'] === json({ reg: 'F-HAFF' }), `[${browserName}] clés Aéro Météo valides restaurées`);
    ok(filtered['autre.application'] === json({ garde: 'inchangé' }) && filtered['aww.piege'] === json({ garde: 'avant' }), `[${browserName}] clé externe et valeur non JSON ignorées`);
  } catch (error) {
    problems.push(`[${browserName}] ${error.message.split('\n')[0]}`);
  } finally {
    await context.close();
    await browser.close();
  }
}

try {
  for (const browser of (process.env.BROWSERS || 'chromium').split(',').map((name) => name.trim()).filter(Boolean)) await run(browser);
} catch (error) {
  problems.push(error.message.split('\n')[0]);
} finally {
  server.close();
}

if (DEFAUTS_CONNUS.length) console.log(`Défauts connus (non bloquants) : ${DEFAUTS_CONNUS.join(' ; ')}`);
else console.log('Défauts connus : aucun.');
if (problems.length) {
  console.log(`${problems.length} problème(s) :\n - ${problems.join('\n - ')}\nÉCHEC.`);
  process.exitCode = 1;
} else console.log('OK : sauvegarde, restauration, annulation et refus des fichiers invalides vérifiés.');
