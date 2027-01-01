// Test navigateur de « Mes check-lists » : données inventées, appels Open-Meteo simulés en 429.
// Usage : node tests/listes_test.mjs [dossier du site] [port].
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, resolve } from 'node:path';

const ROOT = resolve(process.argv[2] || '.'), PORT = +(process.argv[3] || 8795);
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png' };
const serveur = createServer(async (req, res) => {
  const chemin = normalize(decodeURIComponent(new URL(req.url, 'http://site').pathname)).replace(/^(\.\.[/\\])+/, '');
  try {
    const contenu = await readFile(join(ROOT, chemin.endsWith('/') ? `${chemin}index.html` : chemin));
    res.writeHead(200, { 'Content-Type': TYPES[extname(chemin)] || 'application/octet-stream' });
    res.end(contenu);
  } catch { res.writeHead(404); res.end(); }
}).listen(PORT);
let pw;
try { pw = await import('playwright'); } catch { pw = await import('playwright-core'); }
const navigateur = await pw.chromium.launch({ headless: true, ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}) });
const erreurs = [];
const verifier = (ok, texte) => { if (!ok) erreurs.push(texte); };
// waitForFunction de Playwright passe par eval, interdit sur le site ; la vraie sécurité est vérifiée dans repeter_test (« ecrans »)
const contexte = await navigateur.newContext({ bypassCSP: true, viewport: { width: 390, height: 844 }, locale: 'fr-FR', serviceWorkers: 'block' });
contexte.setDefaultTimeout(20000);
await contexte.route((url) => !url.href.startsWith(`http://localhost:${PORT}/`), (r) =>
  (/open-meteo\.com/.test(r.request().url()) ? r.fulfill({ status: 429, contentType: 'application/json', body: '{"error":true}' }) : r.abort()));
await contexte.addInitScript(() => { window.__injection = 0; localStorage.setItem('aww.tourDone', '1'); localStorage.setItem('aww.debut', '"carte"'); localStorage.setItem('aww.newsSeen', '999'); });
const page = await contexte.newPage();
page.on('console', (m) => { if (m.type() === 'assert' && m.text().includes('listes :')) erreurs.push(m.text()); });
try {
  await page.goto(`http://localhost:${PORT}/map.html?skin=redesign`);
  await page.waitForFunction(() => window.AWW && window.AWW_kit);
  const ouvrir = async () => {
    await page.evaluate(() => { document.querySelector('#listes-test')?.remove(); const boite = document.createElement('div'); boite.id = 'listes-test'; boite.style.cssText = 'position:fixed;inset:0;z-index:2000;overflow:auto;background:var(--aww-fond)'; document.body.append(boite); });
    await page.addScriptTag({ url: `http://localhost:${PORT}/redesign/listes.js` });
    await page.evaluate(() => window.AWW_listes(document.querySelector('#listes-test')));
    await page.waitForSelector('.aww-listes .al-entete');
  };
  await ouvrir();
  await page.getByRole('button', { name: 'Créer une liste' }).click();
  await page.locator('[name="nom"]').fill('Liste <b>copilote</b>');
  await page.locator('[name="immat"]').fill('F-TEST');
  await page.locator('[name="texte"]').fill('# Avant vol:\nLire le texte <img src=x onerror=window.__injection=1>\nVérifier voyant\n# Après:\nVérifier les documents');
  verifier((await page.locator('.al-apercu').innerText()).includes('Lire le texte <img src=x onerror=window.__injection=1>'), 'l’aperçu n’affiche pas le collage tel quel');
  await page.getByRole('button', { name: 'Enregistrer' }).click();
  verifier(await page.locator('.al-phase-entete h4').innerText() === 'Avant vol', 'la première phase n’est pas affichée');
  verifier(await page.locator('.al-compte').innerText() === '0 sur 3', 'le total de points est faux');
  verifier(await page.locator('.al-point img').count() === 0 && await page.evaluate(() => window.__injection) === 0, 'le texte collé a été interprété comme du HTML');
  verifier(await page.locator('.al-point label').first().evaluate((x) => x.getBoundingClientRect().height >= 56 && parseFloat(getComputedStyle(x.querySelector('span')).fontSize) >= 20), 'le point n’a pas le texte ou la cible tactile attendus');
  await page.locator('.al-point input').first().check();
  await ouvrir();
  verifier(await page.locator('.al-point input').first().isChecked(), 'la coche a été perdue au rechargement');
  await page.getByRole('button', { name: 'Phase suivante' }).click();
  verifier((await page.locator('.al-message').innerText()).includes('1 point reste non coché'), 'le passage de phase ne dit pas ce qui reste à cocher');
  verifier(await page.locator('.al-phase-entete h4').innerText() === 'Après', 'la phase suivante n’est pas affichée');

  await page.evaluate(() => {
    const d = AWW.store.get('listes', null);
    d.listes[0].phases[0].points[0].date = Date.now() - 13 * 60 * 60 * 1000;
    AWW.store.set('listes', d);
  });
  await ouvrir();
  verifier(await page.locator('.al-ancien').count() === 1, 'les coches de plus de 12 h ne sont pas signalées');
  await page.evaluate(() => { window.AWW_confirm = async () => false; });
  await page.locator('.al-ancien [data-a="recommencer"]').click();
  verifier(await page.locator('.al-point input').first().isChecked(), 'les coches ont été retirées après une annulation');
  await page.evaluate(() => { window.AWW_confirm = async () => true; });
  await page.locator('.al-ancien [data-a="recommencer"]').click();
  verifier(await page.locator('.al-point input:checked').count() === 0, 'la remise à zéro confirmée n’a pas fonctionné');

  await page.getByRole('button', { name: 'Modifier' }).click();
  await page.locator('.al-reordre summary').click();
  await page.locator('[data-a="descendre"][data-phase="0"][data-point="0"]').click();
  const ordreModifie = await page.locator('[name="texte"]').inputValue();
  verifier(ordreModifie.indexOf('Vérifier voyant') < ordreModifie.indexOf('Lire le texte'), 'les boutons de déplacement n’ont pas changé l’ordre');
  await page.getByRole('button', { name: 'Annuler' }).click();
  verifier((await page.locator('.al-phase li').first().innerText()).includes('Lire le texte'), 'annuler la modification a changé la liste');

  await page.getByRole('button', { name: 'Dupliquer' }).click();
  await page.getByRole('button', { name: 'Enregistrer' }).click();
  verifier(await page.locator('.al-choix option').count() === 2, 'la duplication n’a pas créé une deuxième liste');
  await page.evaluate(() => { window.AWW_confirm = async () => false; });
  await page.getByRole('button', { name: 'Supprimer' }).click();
  verifier(await page.locator('.al-choix option').count() === 2, 'la suppression a eu lieu malgré son annulation');
  await page.evaluate(() => { window.AWW_confirm = async () => true; });
  await page.getByRole('button', { name: 'Supprimer' }).click();
  verifier(await page.locator('.al-choix option').count() === 1, 'la suppression confirmée n’a pas eu lieu');

  await page.getByRole('button', { name: 'Modifier' }).click();
  await page.locator('[name="texte"]').fill('x'.repeat(201));
  await page.getByRole('button', { name: 'Enregistrer' }).click();
  verifier((await page.locator('.al-message').innerText()).includes('200 caractères'), 'un point trop long n’est pas refusé clairement');
  verifier(await page.evaluate(() => AWW.store.get('listes', null).listes[0].phases.reduce((n, p) => n + p.points.length, 0) === 3), 'un point trop long a remplacé la liste');
  await page.locator('[name="texte"]').fill(Array.from({ length: 201 }, (_, i) => `Point ${i + 1}`).join('\n'));
  await page.getByRole('button', { name: 'Enregistrer' }).click();
  verifier((await page.locator('.al-message').innerText()).includes('limite est de 200'), 'une liste de plus de 200 points n’est pas refusée clairement');
  verifier(await page.evaluate(() => AWW.store.get('listes', null).listes[0].phases.reduce((n, p) => n + p.points.length, 0) === 3), 'la limite de points a entraîné une perte de données');
  await page.getByRole('button', { name: 'Annuler' }).click();

  await page.evaluate(() => {
    window.__setItemOriginal = Storage.prototype.setItem;
    Storage.prototype.setItem = function (k, v) { if (k === 'aww.listes') throw new DOMException('QuotaExceededError'); return window.__setItemOriginal.call(this, k, v); };
    return true;
  });
  await page.locator('.al-point input').first().click();
  verifier((await page.locator('.al-message').innerText()).includes('stockage') && !await page.locator('.al-point input').first().isChecked(), 'le stockage plein n’est pas signalé ou la coche a été perdue');
  await page.evaluate(() => { Storage.prototype.setItem = window.__setItemOriginal; delete window.__setItemOriginal; });

  verifier(await page.evaluate(() => document.querySelector('.aww-listes').scrollWidth <= document.querySelector('.aww-listes').clientWidth), 'débordement horizontal sur téléphone');
  await page.setViewportSize({ width: 1440, height: 900 });
  verifier(await page.evaluate(() => document.querySelector('.aww-listes').scrollWidth <= document.querySelector('.aww-listes').clientWidth), 'débordement horizontal sur ordinateur');
  if (erreurs.length) throw new Error(erreurs.join('\n'));
  console.log('listes_test : OK (téléphone et ordinateur)');
} finally {
  await contexte.close();
  await navigateur.close();
  serveur.close();
}
