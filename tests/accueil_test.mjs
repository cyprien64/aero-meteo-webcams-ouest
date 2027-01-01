// Accueil : première visite (trois questions), saisie par ville, trajet lancé de l'accueil, alertes et données manquantes, retour après une fiche, écran de départ au choix.
// Usage : node tests/accueil_test.mjs [dossier du site] [port]. CHROMIUM_PATH ; BROWSERS=chromium,webkit ; SHOT=<préfixe> pour des captures
import { serveur, meteo, NOW } from './guide_meteo.mjs';
let pw; try { pw = await import('playwright'); } catch { pw = await import('playwright-core'); }
const PORT = +(process.argv[3] || 8809), srv = serveur(process.argv[2] || '.', PORT), problems = [];
for (const name of (process.env.BROWSERS || 'chromium').split(',')) {
  const br = await (pw[name] || pw.default[name]).launch(name === 'chromium' && process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
  await Promise.all([['tel', { width: 390, height: 844 }], ['mac', { width: 1440, height: 900 }]].map(async ([fmt, viewport]) => {
    const dit = (ok, m) => { if (!ok) problems.push(`[${name} ${fmt}] ${m}`); };
    const c = await br.newContext({ viewport, serviceWorkers: 'block', locale: 'fr-FR', timezoneId: 'Europe/Paris' });
    await c.route((u) => u.hostname !== 'localhost', (r) => { const b = /open-meteo\.com/.test(r.request().url()) && meteo(new URL(r.request().url())); return b ? r.fulfill({ headers: { 'Access-Control-Allow-Origin': '*' }, contentType: 'application/json', body: JSON.stringify(b) }) : r.abort(); });
    const p = await c.newPage(); p.setDefaultTimeout(20e3); p.on('pageerror', (e) => dit(false, `erreur de page : ${e.message}`)); p.on('console', (m) => { if (m.type() === 'assert' || /^écran /.test(m.text())) dit(false, m.text()); }); await p.clock.install({ time: NOW });
    const photo = async (n) => { if (process.env.SHOT) await p.screenshot({ path: `${process.env.SHOT}-${name}-${fmt}-${n}.png` }); };
    const jusqua = async (f, quoi, arg) => { for (let i = 0; i < 130; i++) { const x = await p.evaluate(f, arg).catch(() => null); if (x) return x; await new Promise((r) => setTimeout(r, 150)); } throw new Error(`${quoi} : rien en 20 s`); };
    const T = (s) => p.evaluate((x) => { const e = document.querySelector(x); return e && e.getClientRects().length ? e.innerText.replace(/\s+/g, ' ') : ''; }, s);
    const droit = async (ou) => { const x = await p.evaluate(() => [document.documentElement.scrollWidth > innerWidth && 'page trop large', ...[...document.querySelectorAll('#aww-accueil :is(button, input, select)')].filter((e) => e.getClientRects().length).map((e) => [e, e.getBoundingClientRect()]).filter(([, r]) => r.right > innerWidth || r.left < 0 || r.height < 44).map(([e]) => e.innerText || e.name)].filter(Boolean)); dit(!x.length, `${ou}, trop petit ou hors écran : ${x}`); };
    try {
      await p.goto(`http://localhost:${PORT}/map.html`);
      await jusqua(() => document.querySelectorAll('#aww-accueil [name="reg"] option').length > 5, 'première visite : liste des avions');
      dit(!await p.$('#tour-bub') && await p.getAttribute('#aww-nav [aria-current]', 'data-rub') === 'accueil', 'première visite : accueil attendu'); await droit('bienvenue'); await photo('1-bienvenue');
      // trois questions : Tarbes écrit en lettres, choisi au clavier
      const ad = '[data-c="bienvenue"] [name="ad"]'; await p.click(ad); await p.keyboard.type('tarb'); await jusqua(() => !!document.querySelector('[data-c="bienvenue"] .aww-villes:not([hidden]) li'), 'propositions'); await photo('2-ville');
      await p.keyboard.press('ArrowDown'); await p.keyboard.press('Enter'); dit(await p.inputValue(ad) === 'LFBT', `Tarbes : ${await p.inputValue(ad)}`);
      await p.selectOption('[name="reg"]', 'F-HPYR'); await p.fill('[name="m1"]', '72'); await p.click('[data-f="bienvenue"] [type="submit"]');
      const g = await p.evaluate(() => [localStorage.getItem('aww.favs'), JSON.parse(localStorage.getItem('aww.prep2.form')), localStorage.getItem('aww.tourDone')]);
      dit(g[0] === '["LFBT"]' && g[1].reg === 'F-HPYR' && g[1].m1 === 72 && g[1].dep === 'LFBT' && g[2] === '1' && !await T('[data-c="bienvenue"]'), `réponses gardées : ${JSON.stringify(g)}`);
      await p.clock.runFor(6000); dit(/Tarbes/.test(await T('[data-c="terrains"]')) && await p.inputValue('[name="dep"]') === 'LFBT', `terrain choisi : ${await T('[data-c="terrains"]')}`); await droit('accueil'); await photo('3-accueil');
      // une fiche ouverte d'ici ramène ici ; la météo et l'aide aussi s'ouvrent d'ici
      await p.click('[data-c="terrains"] [data-a="apt"]'); await jusqua(() => !document.querySelector('#detail').hidden && document.querySelector('#aww-accueil').hidden, 'fiche du terrain'); await p.click('#detail-close'); await jusqua(() => !document.querySelector('#aww-accueil').hidden, 'retour à l\'accueil');
      await p.click('[data-a="meteo"][data-id="radar"]'); await jusqua(() => { const t = document.querySelector('#m-t-radar'); return t && t.getAttribute('aria-selected') === 'true' && document.querySelector('#aww-accueil').hidden; }, 'météo, radar'); await p.click('#aww-aide-btn'); await jusqua(() => { const a = document.querySelector('#aww-aide'); return a && !a.hidden; }, 'aide');
      await p.click('#aww-nav [data-rub="accueil"]'); await jusqua(() => !document.querySelector('#aww-accueil').hidden && document.querySelector('#aww-aide').hidden, 'accueil depuis l\'aide');
      // recherche unique : une ville, puis un mot de pilote
      await p.click('.h-cherche input'); await jusqua(() => !!window.AWW_kit.pages, 'pages de la recherche'); await p.fill('.h-cherche input', 'biar'); dit(/^Biarritz/.test(await T('.h-cherche .h-rang')), `recherche biar : ${await T('.h-cherche .h-rang')}`);
      await p.fill('.h-cherche input', 'check'); await p.keyboard.press('Enter'); await jusqua(() => /check-lists/i.test((document.querySelector('.p-cadre') || {}).innerText || ''), 'recherche check : check-lists'); await p.keyboard.press('Escape'); await jusqua(() => !document.querySelector('.p-cadre'), 'check-lists fermées');
      // METAR retiré : écrit « non vérifié », jamais « aucune alerte »
      await p.evaluate(() => { window.__m = AWW.metars.LFBT; delete AWW.metars.LFBT; }); await p.clock.runFor(6000); dit(/METAR de .*Tarbes/.test(await T('[data-c="attention"]')) && !/Aucune alerte/.test(await T('[data-c="attention"]')) && /non vérifié/.test(await T('[data-c="terrains"]')), `METAR absent : ${await T('[data-c="attention"]')}`);
      // trajet : arrivée manquante dite, puis « biarritz » sans choisir dans la liste ; l'ancien trajet ne laisse rien
      await p.evaluate(() => { const f = JSON.parse(localStorage.getItem('aww.prep2.form')); localStorage.setItem('aww.prep2.form', JSON.stringify({ ...f, stages: 'LFBP', wps: 'LFBX' })); });
      await p.click('.h-go'); dit(/Écris où tu vas/.test(await T('.h-err')), 'arrivée vide acceptée'); await p.fill('[data-c="aller"] [name="arr"]', 'biarritz'); await p.click('[data-a="jour"][data-id="tomorrow"]'); await p.click('.h-go');
      const f = await jusqua(() => document.querySelector('.p-barre') && document.querySelector('.pf-days [data-day="tomorrow"][aria-pressed="true"]') && ['dep', 'arr', 'stages', 'wps', 'm1', 'reg'].map((k) => document.querySelector(`#pf-${k}`).value).join(), 'formulaire rempli');
      dit(f === 'LFBT,LFBZ,,,72,F-HPYR', `formulaire : ${f}`); await p.clock.runFor(500); dit(!await T('#pf-more') && !await p.$('#pf-omcount') && await p.$eval('#pf-alt', (e) => e.placeholder) === 'Ville ou terrain', 'formulaire : options d\'après calcul ou compteur visibles'); await photo('4-preparer');
      // ville tapée dans le formulaire
      await p.click('#pf-arr'); await p.fill('#pf-arr', 'pau'); await p.waitForSelector('.p-terrain[data-ad="arr"] .aww-villes:not([hidden]) li'); await photo('5-ville'); await p.click('.p-terrain[data-ad="arr"] .aww-villes li'); dit(await p.inputValue('#pf-arr') === 'LFBP', `Pau : ${await p.inputValue('#pf-arr')}`);
      // masses et carburant par défaut : rien ne se calcule avant que le pilote les ait confirmés
      await p.click('#pf-calc'); await jusqua(() => { const c = document.querySelector('.p-conf'); return c && !c.hidden && /72 kg/.test(c.innerText) && /carburant \d+ L/.test(c.innerText); }, 'confirmation du chargement'); dit(!await p.$('.r-verdict'), 'calcul parti sans confirmation du chargement');
      await p.click('.p-oui'); await jusqua(() => !!document.querySelector('.r-verdict'), 'calcul'); await p.evaluate(() => document.querySelector('#aww-nav [data-rub="accueil"]').click()); await jusqua(() => /Voir le résultat/.test((document.querySelector('[data-c="vol"]') || {}).innerText || ''), 'vol en cours sur l\'accueil'); await photo('6-vol');
      await p.click('[data-a="revoir"]'); await jusqua(() => document.body.classList.contains('aww-resultat') && document.querySelector('#aww-accueil').hidden, 'retour au résultat');
      // filtre NOTAM réglé par le calcul : écrit, même replié
      dit(/^NOTAM filtrés : du \d\d\/\d\d \d\d:\d\d au/.test(await p.$eval('.aww-filtre > summary', (e) => e.textContent)), 'filtre NOTAM du vol non écrit');
      // masse changée après le calcul (pilote enregistré, 95 kg) et réservoir en plus : « Vérifier » ne rouvre pas l'ancien résultat, et la confirmation montre les vrais chiffres
      await p.evaluate(() => { const P = JSON.parse(localStorage.getItem('aww.prep2.pilots') || '{}'); P.Essai = { m: 95 }; localStorage.setItem('aww.prep2.pilots', JSON.stringify(P)); document.querySelector('#pf-edit').click(); const i = document.querySelector('#pf-pil'); i.value = 'Essai'; i.dispatchEvent(new Event('change', { bubbles: true })); });
      await p.click('.v-fil [data-fil="verifier"]'); await jusqua(() => { const c = document.querySelector('.p-conf'); return c && !c.hidden && /changé/.test(c.innerText) && /pilote 95 kg/.test(c.innerText); }, 'vol changé : nouvelle confirmation'); await photo('7-change');
      await p.click('.p-conf [data-step="2"]'); await p.click('.p-suite'); await p.click('#pf-calc'); await jusqua(() => document.body.classList.contains('aww-resultat') && /95|chargement/.test(document.querySelector('#pf-sumbar').textContent), 'recalcul');
      // vol d'exemple : dit qu'il n'est pas le mien, explique le résultat, et rend ma saisie
      const mienne = await p.evaluate(() => localStorage.getItem('aww.prep2.form')); await p.evaluate(() => window.AWW_kit.ouvre('exemple')); await jusqua(() => !!document.querySelector('.r-exemple') && !!document.querySelector('.t-bulle'), 'vol d\'exemple');
      dit(await p.evaluate(() => localStorage.getItem('aww.prep2.form')) === mienne, 'vol d\'exemple : ma saisie a changé'); await p.click('[data-t="stop"]');
      // « Où voler ? » : un terrain choisi revient au formulaire rempli, avec la confirmation, avant tout calcul (liste posée à la main : la météo simulée ici est vide)
      await p.evaluate(() => { const i = document.querySelector('#pf-m2'); i.value = '60'; document.querySelector('#pf-out').innerHTML = '<div class="aww-ou"><button type="button" class="o-t" data-goto="LFCH" style="min-height:44px">LFCH</button></div>'; });
      await p.click('#pf-out .o-t'); await jusqua(() => { const c = document.querySelector('.p-conf'); return c && !c.hidden && c.getClientRects().length && /avant 60 kg/.test(c.innerText); }, 'où voler : confirmation');
      dit(await p.inputValue('#pf-arr') === 'LFCH' && !await p.$('.r-verdict'), 'où voler : arrivée non remplie ou calcul déjà parti'); await jusqua(() => /Expérience récente : 0 atterrissage/.test((document.querySelector('.p-resume [data-step="3"] em[data-lv="2"]') || {}).textContent || ''), 'passager sans expérience récente : blocage non écrit'); await photo('8-ou'); await p.click('.p-oui'); await jusqua(() => !!document.querySelector('.r-verdict'), 'où voler : calcul');
      // écran de départ au choix, dans Moi ; et un lien reçu n'ouvre pas l'accueil
      await p.evaluate(() => { localStorage.setItem('aww.debut', '"carte"'); }); await p.reload(); await p.waitForSelector('#aww-nav'); await p.clock.runFor(2000); dit(!await p.$('#aww-accueil'), 'démarrage sur la carte non respecté');
    } catch (e) { dit(false, e.message); await photo('erreur'); } await c.close();
  }));
  await br.close();
}
srv.close(); if (problems.length) { console.error(problems.join('\n')); process.exit(1); } console.log('OK : accueil, première visite et saisie par ville.');
