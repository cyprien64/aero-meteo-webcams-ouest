// Vérifie les rubriques du graphisme refondu au clavier et les noms accessibles, sans réseau extérieur.
// Usage : node tests/clavier_test.mjs [dossier du site] [port]. BROWSERS=chromium,webkit ; CHROMIUM_PATH.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';

const ROOT = resolve(process.argv[2] || '.'), PORT = +(process.argv[3] || 8795);
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png' };
const problems = [], DEFAUTS_CONNUS = [];
const NOM_CONNU = new Set(['search', 'night-t', 'pf-lrad']);
const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://localhost'), file = resolve(ROOT, `.${decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname)}`);
    if (file !== ROOT && !file.startsWith(ROOT + sep)) throw new Error('chemin invalide');
    const body = await readFile(file);
    res.writeHead(200, { 'Content-Type': TYPES[extname(file)] || 'application/octet-stream' });
    res.end(body);
  } catch {
    res.writeHead(404);
    res.end();
  }
}).listen(PORT);

let pw;
try { pw = await import('playwright'); } catch { pw = await import('playwright-core'); }

const RUBRIQUES = [
  { id: 'carte', nom: 'Carte', panneau: null },
  { id: 'accueil', nom: 'Accueil', panneau: '#aww-accueil' },
  { id: 'meteo', nom: 'Météo', panneau: '#aww-meteo', sel: '#aww-accueil [data-a="meteo"][data-id="terrains"]' },
  { id: 'preparer', nom: 'Mon vol', panneau: null },
  { id: 'moi', nom: 'Moi', panneau: '#aww-moi' },
  { id: 'aide', nom: 'Aide', panneau: '#aww-aide', sel: '#aww-aide-btn' },
];
const dit = (ok, m) => { if (!ok) problems.push(m); };
const ajouteDefaut = (m) => { if (!DEFAUTS_CONNUS.includes(m)) DEFAUTS_CONNUS.push(m); };

// page.waitForFunction passe par eval, bloqué par la sécurité du site (CSP) : on interroge la page à intervalle court
async function attend(page, f, a, { timeout = 12000 } = {}) {
  for (const t = Date.now(); Date.now() - t < timeout;) { if (await page.evaluate(f, a).catch(() => false)) return true; await new Promise((r) => setTimeout(r, 60)); }
  throw new Error('attente trop longue');
}

async function pagePour(browser, viewport) {
  const context = await browser.newContext({ viewport, locale: 'fr-FR', serviceWorkers: 'block' });
  context.setDefaultTimeout(12000);
  await context.route('**/*', (route) => {
    const u = new URL(route.request().url());
    if (u.origin === `http://localhost:${PORT}`) return route.continue();
    if (/open-meteo\.com$/i.test(u.hostname)) return route.fulfill({ status: 429, contentType: 'application/json', body: '{"error":true}' });
    return route.abort();
  });
  await context.addInitScript(() => {
    localStorage.setItem('aww.tourDone', '1'); localStorage.setItem('aww.debut', '"carte"');
    localStorage.setItem('aww.newsSeen', '999');
  });
  const page = await context.newPage(), erreurs = [];
  page.on('pageerror', (e) => erreurs.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error' && !/Failed to load resource|net::ERR_/.test(m.text())) erreurs.push(m.text());
  });
  return { context, page, erreurs };
}

async function inspecter(page, contexte) {
  const result = await page.evaluate(() => {
    const visibles = (e) => {
      const s = getComputedStyle(e), r = e.getBoundingClientRect();
      return !e.closest('[hidden], [inert]') && s.display !== 'none' && s.visibility !== 'hidden' && r.width > 0 && r.height > 0;
    };
    const nom = (e) => {
      if (e.getAttribute('aria-label')?.trim()) return e.getAttribute('aria-label').trim();
      const refs = e.getAttribute('aria-labelledby');
      if (refs) {
        const n = refs.split(/\s+/).map((id) => document.getElementById(id)?.textContent.trim()).filter(Boolean).join(' ');
        if (n) return n;
      }
      if (e.title?.trim()) return e.title.trim();
      if (e.labels?.length) return [...e.labels].map((x) => x.textContent.trim()).join(' ');
      const clone = e.cloneNode(true);
      clone.querySelectorAll('[aria-hidden="true"], svg').forEach((x) => x.remove());
      const text = clone.innerText?.trim() || clone.textContent.trim();
      if (text) return text;
      return [...e.querySelectorAll('img[alt]')].map((x) => x.alt.trim()).filter(Boolean).join(' ');
    };
    const ids = [...document.querySelectorAll('[id]')].map((e) => e.id);
    const seen = new Set(), doubles = [...new Set(ids.filter((id) => seen.has(id) || !seen.add(id)))];
    const interactifs = [...document.querySelectorAll('button, a[href], input:not([type="hidden"]), select, textarea')].filter(visibles);
    const sansNom = interactifs.filter((e) => !nom(e)).map((e) => `${e.tagName.toLowerCase()}${e.id ? `#${e.id}` : ''}`);
    const focalisables = [...document.querySelectorAll('button, a[href], input:not([type="hidden"]), select, textarea, [tabindex]:not([tabindex="-1"])')];
    const masques = focalisables.filter((e) => e.closest('[aria-hidden="true"]')).map((e) => `${e.tagName.toLowerCase()}${e.id ? `#${e.id}` : ''}`);
    return { doubles, sansNom, masques };
  });
  dit(!result.doubles.length, `${contexte} : id en double : ${result.doubles.join(', ')}`);
  const sansNomInconnus = result.sansNom.filter((s) => !NOM_CONNU.has(s.split('#')[1]));
  result.sansNom.filter((s) => NOM_CONNU.has(s.split('#')[1])).forEach((s) => ajouteDefaut(`Champ sans nom accessible : ${s}`));
  dit(!sansNomInconnus.length, `${contexte} : commande sans nom accessible : ${sansNomInconnus.join(', ')}`);
  dit(!result.masques.length, `${contexte} : élément focalisable dans aria-hidden : ${result.masques.join(', ')}`);
}

async function focusVisible(page, contexte) {
  const visible = await page.evaluate(() => {
    const e = document.activeElement;
    if (!e || e === document.body || e === document.documentElement) return false;
    const r = e.getBoundingClientRect(), s = getComputedStyle(e);
    const dansEcran = r.right > 0 && r.bottom > 0 && r.left < innerWidth && r.top < innerHeight;
    const contour = s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) > 0;
    const ombre = s.boxShadow !== 'none';
    return dansEcran && (contour || ombre);
  });
  dit(visible, `${contexte} : focus hors écran ou sans repère visible`);
}

async function tester(browserName, viewport, label) {
  const browser = await pw[browserName].launch(browserName === 'chromium' && process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
  const { context, page, erreurs } = await pagePour(browser, viewport);
  const prefix = `[${browserName}, ${label}]`;
  try {
    await page.goto(`http://localhost:${PORT}/map.html?skin=redesign`);
    await attend(page, () => document.querySelectorAll('#aww-nav [data-rub]:not([hidden])').length === 4 && !!document.querySelector('#aww-aide-btn'), null, { timeout: 20000 });
    const atteintes = new Set();
    for (let i = 0; i < 160 && atteintes.size < RUBRIQUES.length - 1; i++) {
      await page.keyboard.press('Tab');
      const rub = await page.evaluate(() => (document.activeElement?.id === 'aww-aide-btn' ? 'aide' : document.activeElement?.closest('#aww-nav [data-rub]')?.dataset.rub || ''));
      if (rub) {
        atteintes.add(rub);
        await focusVisible(page, `${prefix} rubrique ${rub}`);
      }
    }
    for (const r of RUBRIQUES.filter((x) => x.id !== 'meteo')) dit(atteintes.has(r.id), `${prefix} : Tab n’atteint pas « ${r.nom} »`);

    for (const rubrique of RUBRIQUES) {
      const bouton = page.locator(`#aww-nav [data-rub="${rubrique.id}"]`);
      if (rubrique.id === 'meteo') { await page.locator('#aww-nav [data-rub="accueil"]').press('Enter'); await page.locator(rubrique.sel).waitFor(); }   // Échap vient de fermer l'accueil
      await page.locator(rubrique.sel || `#aww-nav [data-rub="${rubrique.id}"]`).focus();
      await page.keyboard.press('Enter');
      const actif = await bouton.getAttribute('aria-current') || await bouton.getAttribute('aria-pressed') || await bouton.getAttribute('aria-selected');
      dit(!!actif, `${prefix} : « ${rubrique.nom} » n’est pas annoncé comme actif`);
      if (rubrique.panneau) {
        await attend(page, (sel) => {
          const e = document.querySelector(sel);
          return !!e && !e.hidden && e.getClientRects().length > 0;
        }, rubrique.panneau).catch(() => {});
        dit(await page.locator(rubrique.panneau).isVisible().catch(() => false), `${prefix} : le panneau « ${rubrique.nom} » ne s’ouvre pas`);
      } else if (rubrique.id === 'preparer') {
        await attend(page, () => document.body.classList.contains('aww-preparer') || (document.querySelector('#detail') && !document.querySelector('#detail').hidden), null, { timeout: 12000 }).catch(() => {});
        dit(await page.evaluate(() => document.body.classList.contains('aww-preparer') || (document.querySelector('#detail') && !document.querySelector('#detail').hidden)), `${prefix} : le panneau « Préparer » ne s’ouvre pas`);
      } else {
        dit(await page.locator('#map').isVisible().catch(() => false), `${prefix} : la carte n’est pas visible`);
      }
      await inspecter(page, `${prefix} après « ${rubrique.nom} »`);
      if (rubrique.id !== 'carte') {
        const before = erreurs.length;
        await page.keyboard.press('Escape');
        const ferme = rubrique.panneau
          ? await attend(page, (sel) => { const e = document.querySelector(sel); return !e || e.hidden; }, rubrique.panneau, { timeout: 1200 }).then(() => true, () => false)
          : await attend(page, () => !document.body.classList.contains('aww-preparer') && (!document.querySelector('#detail') || document.querySelector('#detail').hidden), null, { timeout: 1200 }).then(() => true, () => false);
        dit(ferme, `${prefix} : Échap ne ferme pas « ${rubrique.nom} »`);
        const focusOk = await page.evaluate(() => {
          const e = document.activeElement, r = e?.getBoundingClientRect();
          return !!e && e !== document.body && r.width > 0 && r.height > 0 && r.right > 0 && r.bottom > 0 && r.left < innerWidth && r.top < innerHeight;
        });
        dit(focusOk, `${prefix} : après Échap, le focus n’est pas visible`);
        await focusVisible(page, `${prefix} après Échap de ${rubrique.nom}`);
        dit(erreurs.length === before, `${prefix} : erreur JavaScript après Échap : ${erreurs.slice(before).join(' | ')}`);
      }
    }
    // bouton « Fond de carte » : menu au clavier, choix gardé, un seul menu ouvert, rien sous le zoom
    await page.locator('[data-rub="carte"]').click(); await page.locator('#aww-fond-btn').press('Enter');
    dit(await page.locator('#aww-fond [data-fond]').count() === 8 && await page.locator('#aww-fond [aria-pressed="true"]').count() === 1, `${prefix} : menu « Fond de carte » incomplet`);
    const hors = await page.locator('#aww-fond').evaluate((e) => { const r = e.getBoundingClientRect(), z = document.querySelector('.leaflet-control-zoom').getBoundingClientRect(), b = document.querySelector('#aww-outils-btn').getBoundingClientRect(); return r.left < 0 || r.bottom > innerHeight || r.top < 0 || (z.height > 0 && z.top < b.bottom); });   // zoom caché sur téléphone quand le panneau est ouvert
    dit(!hors, `${prefix} : menu « Fond de carte » hors de l’écran, ou zoom sous les boutons`); if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}-fond-${viewport.width}.png` });
    await page.locator('#aww-fond [data-fond="scanreg"]').press('Enter');
    dit(await page.evaluate(() => document.querySelector('#aww-fond').hidden && document.querySelector('#basemap').value === 'scanreg' && JSON.parse(localStorage.getItem('aww.base')) === 'scanreg' && document.activeElement.id === 'aww-fond-btn'), `${prefix} : fond de carte non changé ou non gardé`);
    await page.locator('#aww-fond-btn').click(); await page.locator('#aww-outils-btn').click(); dit(await page.evaluate(() => document.querySelector('#aww-fond').hidden && !document.querySelector('#aww-outils').hidden), `${prefix} : deux menus ouverts`); await page.keyboard.press('Escape');
    erreurs.forEach((e) => dit(false, `${prefix} : erreur JavaScript : ${e}`));
  } catch (e) {
    dit(false, `${prefix} : test interrompu : ${e.message.split('\n')[0]}`);
  } finally {
    await context.close();
    await browser.close();
  }
}

try {
  for (const browser of (process.env.BROWSERS || 'chromium').split(',').map((x) => x.trim()).filter(Boolean)) {
    for (const [label, viewport] of [['1440 × 900', { width: 1440, height: 900 }], ['390 × 844', { width: 390, height: 844 }]]) {
      await tester(browser, viewport, label);
    }
  }
} finally {
  server.close();
}

if (DEFAUTS_CONNUS.length) console.log(`Défauts connus (non bloquants) :\n - ${DEFAUTS_CONNUS.join('\n - ')}`);
if (problems.length) {
  console.log(`${problems.length} problème(s) :\n - ${problems.join('\n - ')}\nÉCHEC.`);
  process.exit(1);
}
console.log('OK : navigation au clavier, noms accessibles, focus, Échap et structure vérifiés aux deux formats.');
