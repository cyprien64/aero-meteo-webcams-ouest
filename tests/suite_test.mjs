// Vol habituel en un appui, heure limite, trois lignes de changements, plan B (résultat puis mode en vol), « Je ne comprends pas », réglage « Explications », widget iPhone.
// Usage : node tests/suite_test.mjs [dossier du site] [port]. CHROMIUM_PATH ; BROWSERS=chromium,webkit ; SHOT=<préfixe> pour des captures
import { serveur, meteo, NOW } from './guide_meteo.mjs';
let pw; try { pw = await import('playwright'); } catch { pw = await import('playwright-core'); }
const PORT = +(process.argv[3] || 8812), srv = serveur(process.argv[2] || '.', PORT), problems = [];
for (const name of (process.env.BROWSERS || 'chromium').split(',')) {
  const br = await (pw[name] || pw.default[name]).launch(name === 'chromium' && process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
  await Promise.all([['tel', { width: 390, height: 844 }], ['mac', { width: 1440, height: 900 }]].map(async ([fmt, viewport]) => {
    const dit = (ok, m) => { if (!ok) problems.push(`[${name} ${fmt}] ${m}`); };
    const c = await br.newContext({ viewport, serviceWorkers: 'block', locale: 'fr-FR', timezoneId: 'Europe/Paris' });
    await c.route((u) => u.hostname !== 'localhost', (r) => { const b = /open-meteo\.com/.test(r.request().url()) && meteo(new URL(r.request().url())); return b ? r.fulfill({ headers: { 'Access-Control-Allow-Origin': '*' }, contentType: 'application/json', body: JSON.stringify(b) }) : r.abort(); });
    await c.addInitScript((now) => {
      window.__g = {}; Object.defineProperty(navigator, 'geolocation', { value: { watchPosition: (ok) => { window.__g.ok = ok; return 1; }, clearWatch() {}, getCurrentPosition() {} } });
      if (localStorage.getItem('aww.tourDone')) return; const form = { dep: 'LFBP', arr: 'LFBZ', reg: 'F-HAFF', m1: 72, m2: 0, m3: 0, m4: 0, fuel: 80, ft: 2500, res: 30 };
      localStorage.setItem('aww.tourDone', '1'); localStorage.setItem('aww.newsSeen', '9999'); localStorage.setItem('aww.favs', '["LFBP"]'); localStorage.setItem('aww.prep2.form', JSON.stringify(form));
      localStorage.setItem('aww.prep2.hist', JSON.stringify([7, 14].map((j, i) => ({ id: `h${i}`, at: now - j * 864e5, title: 'LFBP → LFBZ', reg: 'F-HAFF', dep: new Date(now - j * 864e5 + 3 * 36e5).toISOString(), form, files: [] }))));
    }, NOW);
    const p = await c.newPage(); p.setDefaultTimeout(20e3); p.on('pageerror', (e) => dit(false, `erreur de page : ${e.message}`)); p.on('console', (m) => { if (m.type() === 'assert' || /^(écran |plan B|heure limite|explications|vol habituel)/.test(m.text())) dit(false, m.text()); }); await p.clock.install({ time: NOW });
    const photo = async (n, s) => { if (process.env.SHOT) { if (s) await p.locator(s).first().scrollIntoViewIfNeeded().catch(() => {}); await p.screenshot({ path: `${process.env.SHOT}-${name}-${fmt}-${n}.png` }); } };
    const jusqua = async (f, quoi, arg) => { for (let i = 0; i < 130; i++) { const x = await p.evaluate(f, arg).catch(() => null); if (x) return x; await new Promise((r) => setTimeout(r, 150)); } throw new Error(`${quoi} : rien en 20 s`); };
    const T = (s) => p.evaluate((x) => { const e = [...document.querySelectorAll(x)].find((y) => y.getClientRects().length); return e ? e.innerText.replace(/\s+/g, ' ') : ''; }, s);
    try {
      await p.goto(`http://localhost:${PORT}/map.html`); await jusqua(() => !!document.querySelector('[data-c="habituel"] .h-rang'), 'vol habituel sur l\'accueil');
      dit(/Biarritz.*, samedi 14 h 26 décembre, F-HAFF, chargement à confirmer/.test(await T('[data-c="habituel"]')), `vol habituel : ${await T('[data-c="habituel"]')}`); await photo('1-accueil');
      await p.click('[data-a="habituel"]'); await jusqua(() => { const x = document.querySelector('.p-conf'); return x && !x.hidden && /samedi 14 h : c'est bien ça/.test(x.innerText) && /72 kg/.test(x.innerText); }, 'confirmation du vol habituel');
      dit(await p.inputValue('#pf-arr') === 'LFBZ' && await p.inputValue('#pf-time') === '2026-12-26T14:00' && !await p.$('.r-verdict'), 'vol habituel : formulaire faux, ou calcul parti sans confirmation'); await photo('2-confirme');
      await p.click('.p-oui'); await jusqua(() => document.body.classList.contains('aww-resultat') && !!document.querySelector('.r-pb'), 'résultat');
      const lim = await T('.r-cases'); dit(/Départ au plus tard (\d\d:\d\d|À revoir)/i.test(lim), `heure limite : ${lim}`);
      const pb = await p.evaluate(() => [...document.querySelectorAll('.r-pb li')].map((x) => x.innerText.replace(/\s+/g, ' '))); dit(pb.length === 2 && pb.every((x) => /\d+ NM · \d+ min · il te resterait -?\d+ L/.test(x)) && new Set(pb).size === 2, `plan B : ${JSON.stringify(pb)}`); await photo('3-planb', '.r-pb');
      // « Je ne comprends pas » : trois paragraphes, puis refermé
      const q = '.r-verdict .x-quoi'; dit(await p.locator(q).count() > 0, 'aucun bouton « Je ne comprends pas »'); await p.locator(q).first().click(); await jusqua(() => document.querySelectorAll('.r-verdict .x-dit p').length === 3, 'explication'); await photo('4-explique', q); await p.locator(q).first().click(); dit(!await p.$('.x-dit'), 'explication non refermée');
      dit(!await p.evaluate(() => document.documentElement.scrollWidth > innerWidth), 'résultat trop large');
      // trois lignes : préparation vieille d'une heure, un NOTAM et une alerte en moins → nouveaux au recalcul
      const nA = await p.evaluate(() => { const s = JSON.parse(localStorage.getItem('aww.prep2.snaps') || '{}'); let n = 0; Object.values(s).forEach((l) => l.forEach((x) => { x.at -= 36e5; n += x.notams.length; x.notams = x.notams.slice(1); x.alerts = x.alerts.slice(1); })); localStorage.setItem('aww.prep2.snaps', JSON.stringify(s)); return [Object.keys(s).length, n]; });
      await p.evaluate(() => { document.querySelector('.aww-r').dataset.vieux = '1'; document.querySelector('#pf-edit').click(); document.querySelector('#pf-calc').click(); }); await jusqua(() => !!document.querySelector('.aww-r:not([data-vieux]) .r-chg .r-3l') && document.body.classList.contains('aww-resultat'), `trois lignes ${JSON.stringify(nA)}`);
      const tl = await T('.r-chg .r-3l'); dit(/^Météo .* NOTAM .* Zones /.test(tl) && (!nA[1] || /Nouveau NOTAM/.test(tl)), `trois lignes : ${tl}`); await photo('5-change', '.r-chg');
      await p.click('.r-actions [data-a="depart"]'); await jusqua(() => !!document.querySelector('.d-avis'), 'je pars'); dit(/Pars avant|Heure/.test(await T('.d-lim')) && await p.$('.d-chg .r-3l') && await p.$('.d-sur .x-quoi, #aww-depart .x-quoi'), `je pars : ${await T('.d-lim')}`); await photo('6-pars'); await p.click('[data-d="fermer"]');
      // en vol : le plan B préparé est en tête des terrains, depuis la position
      await p.evaluate(() => window.AWW_kit.envol()); await p.click('#envol [data-a="route"]'); await p.evaluate((t) => window.__g.ok({ coords: { latitude: 43.42, longitude: -.9, altitude: 760, accuracy: 10, altitudeAccuracy: 15, heading: 280, speed: 51 }, timestamp: Date.now() }), 0); await p.clock.runFor(1000);
      await p.click('#envol [data-a="terrains"]'); await p.clock.runFor(1000); const L = await p.evaluate(() => [...document.querySelectorAll('.v-liste li')].map((x) => x.innerText.replace(/\s+/g, ' '))); dit(/^Plan B/.test(L[0]) && /NM/.test(L[1]) && /NM/.test(L[2]) && /^Autres, les plus proches/.test(L[3]) && L.length === 7, `plan B en vol : ${JSON.stringify(L)}`); await photo('7-vol'); await p.click('#envol [data-a="fermer"]'); await p.click('#envol [data-a="quitter"]'); await p.click('#envol [data-a="sortir"]'); await jusqua(() => !document.querySelector('#envol'), 'sortie du vol'); await new Promise((r) => setTimeout(r, 800)); if (await p.$('.p-cadre')) await p.keyboard.press('Escape');
      // « J'ai l'habitude » : boutons réduits, alertes identiques
      const al = () => p.evaluate(() => [...document.querySelectorAll('.r-verdict li')].map((x) => x.firstChild.textContent).join('|')), a0 = await al(); await p.evaluate(() => document.querySelector('#aww-nav [data-rub="moi"]').click()); await jusqua(() => !!document.querySelector('#aww-moi [role="tab"], #aww-moi [data-id="reglages"]'), 'moi');
      await p.evaluate(() => [...document.querySelectorAll('#aww-moi button')].find((x) => x.textContent === 'Réglages').click()); await p.click('[data-a="aide"][data-id="court"]'); dit(await p.evaluate(() => localStorage.getItem('aww.aide') === '"court"' && document.documentElement.dataset.aide === 'court'), 'réglage des explications non gardé'); await photo('8-reglages', '[data-a="aide"]');
      await p.evaluate(() => window.AWW_kit.ouvre('widget')); await jusqua(() => { const b = document.querySelector('.p-cadre [data-w]'); return b && !b.disabled; }, 'widget'); await p.evaluate(() => { navigator.clipboard.writeText = async (t) => { window.__c = t; }; }); await p.click('.p-cadre [data-w]'); await jusqua(() => /copié, réglé sur LFBP/.test(document.querySelector('.p-cadre .u-etat').textContent), 'script copié'); dit(await p.evaluate(() => /const TERRAIN = 'LFBP'/.test(window.__c) && /await affiche\(\);/.test(window.__c)), 'script du widget incomplet'); await photo('9-widget'); await p.keyboard.press('Escape');
      await p.evaluate(() => document.querySelector('#aww-nav [data-rub="preparer"]').click()); await jusqua(() => document.body.classList.contains('aww-resultat'), 'retour au résultat'); dit(await al() === a0 && a0.length > 10, 'alertes différentes en mode « J\'ai l\'habitude »'); dit(await p.evaluate(() => { const b = document.querySelector('.r-verdict .x-quoi').getBoundingClientRect(); return b.width >= 44 && b.width < 70 && b.height >= 44; }), 'bouton « ? » mal dimensionné'); await photo('10-habitue');
    } catch (e) { dit(false, e.message); await photo('erreur'); } await c.close();
  }));
  await br.close();
}
srv.close(); if (problems.length) { console.error(problems.join('\n')); process.exit(1); } console.log('OK : vol habituel, heure limite, changements, plan B, explications et widget.');
