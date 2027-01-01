// Teste l’écoute du briefing sans service extérieur. Usage : node tests/ecoute_test.mjs [dossier du site] [port].
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';

const ROOT = process.argv[2] || '.', PORT = +(process.argv[3] || 8796);
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml' };
const server = createServer(async (req, res) => {
  const p = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^(\.\.[/\\])+/, '');
  try {
    const body = await readFile(join(ROOT, p.endsWith('/') ? p + 'index.html' : p));
    res.writeHead(200, { 'Content-Type': TYPES[extname(p)] || 'application/octet-stream' });
    res.end(body);
  } catch { res.writeHead(404); res.end(); }
});
await new Promise((ok, ko) => server.once('error', ko).listen(PORT, ok));
const port = server.address().port;
let pw;
try { pw = await import('playwright'); } catch { pw = await import('playwright-core'); }

const problemes = [];
const phrases = [
  '⛔ Alerte bloquante à vérifier.',
  'Départ LFBP vers LFBZ à 1430Z.',
  'Piste à 500 ft.',
  'Vent de face à 12 kt.',
  'Distance : 3 NM.',
  'Fréquence : 118,700.',
  'Route vers le terrain.',
  '⚠ Attention à la météo.',
  'NOTAM et VFR restent tels quels.',
  'XYZ reste un sigle inconnu.',
  ...Array.from({ length: 20 }, (_, i) => `Phrase de contrôle numéro ${i + 1}.`),
];
const casDire = [
  ['LFBP', 'Lima Fox Bravo Papa'],
  ['LFBP / LFBZ', 'Lima Fox Bravo Papa / Lima Fox Bravo Zulu'],
  ['ft', 'pieds'],
  ['500 ft', '500 pieds'],
  ['FT', 'pieds'],
  ['kt', 'nœuds'],
  ['12 KT', '12 nœuds'],
  ['NM', 'nautiques'],
  ['3 NM', '3 nautiques'],
  ['1430Z', '14 heures 30 U T C'],
  ['0030Z', '00 heures 30 U T C'],
  ['118,700', 'un un huit décimale sept zéro zéro'],
  ['121,500', 'un deux un décimale cinq zéro zéro'],
  ['→', 'vers'],
  ['⛔', 'Bloquant'],
  ['⚠', 'Attention'],
  ['NOTAM', 'NOTAM'],
  ['VFR', 'VFR'],
  ['XYZ', 'XYZ'],
  ['ab12', 'ab12'],
  ['Vent calme', 'Vent calme'],
  ['⛔ LFBP', 'Bloquant Lima Fox Bravo Papa'],
  ['⚠ 1430Z', 'Attention 14 heures 30 U T C'],
  ['100 ft → 2 NM', '100 pieds vers 2 nautiques'],
  ['118,700 kt', 'un un huit décimale sept zéro zéro nœuds'],
];

const lance = async (browser, width) => {
  // waitForFunction de Playwright passe par eval, interdit sur le site ; la vraie sécurité est vérifiée dans repeter_test (« ecrans »)
  const ctx = await browser.newContext({ bypassCSP: true, viewport: { width, height: 844 }, locale: 'fr-FR', serviceWorkers: 'block' });
  const page = await ctx.newPage();
  let etape = 'ouvrir la page';
  await page.addInitScript(() => {
    try { localStorage.setItem('aww.tourDone', '1'); localStorage.setItem('aww.debut', '"carte"'); } catch {}
    const mock = window.__speechMock = { utterances: [], cancels: 0, pauses: 0, resumes: 0, voices: [{ name: 'Voix française test', lang: 'fr-FR' }] };
    const listeners = {};
    const synth = {
      paused: false, speaking: false,
      getVoices: () => mock.voices,
      speak: (utterance) => { mock.utterances.push({ text: utterance.text, lang: utterance.lang, rate: utterance.rate }); synth.speaking = true; },
      cancel: () => { mock.cancels++; synth.speaking = false; synth.paused = false; },
      pause: () => { mock.pauses++; synth.paused = true; },
      resume: () => { mock.resumes++; synth.paused = false; },
      addEventListener: (name, fn) => { (listeners[name] ||= []).push(fn); },
      removeEventListener: (name, fn) => { listeners[name] = (listeners[name] || []).filter((x) => x !== fn); },
    };
    mock.announceVoices = () => (listeners.voiceschanged || []).forEach((fn) => fn());
    Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: synth });
    window.SpeechSynthesisUtterance = function (text) { this.text = text; };
  });
  await ctx.route('**/*', async (route) => {
    const url = new URL(route.request().url());
    if (url.origin === `http://localhost:${port}`) return route.continue();
    if (/open-meteo\.com/.test(url.hostname)) return route.fulfill({ status: 429, contentType: 'application/json', body: '{"error":true}' });
    return route.abort();
  });
  const dit = (ok, detail) => { if (!ok) problemes.push(`[${width}px] ${detail}`); };
  try {
    await page.goto(`http://localhost:${port}/map.html?skin=redesign`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.AWW && window.AWW.store, { timeout: 30000 });
    await page.addScriptTag({ url: `http://localhost:${port}/redesign/ecoute.js` });
    await page.addStyleTag({ url: `http://localhost:${port}/redesign/ecoute.css` });
    const pures = await page.evaluate((exemples) => exemples.map(([texte]) => window.AWW_ecoute.aDire(texte)), casDire);
    dit(pures.length >= 25, `seulement ${pures.length} cas aDire`);
    casDire.forEach(([entree, attendu], i) => dit(pures[i] === attendu, `aDire(${JSON.stringify(entree)}) = ${JSON.stringify(pures[i])}, attendu ${JSON.stringify(attendu)}`));

    etape = 'créer l’écran';
    await page.evaluate((textes) => {
      const declencheur = document.createElement('button');
      declencheur.id = 'ecoute-declencheur';
      declencheur.textContent = 'Ouvrir';
      document.body.append(declencheur);
      declencheur.focus();
      const boite = document.createElement('div');
      boite.id = 'ecoute-test';
      document.body.append(boite);
      window.__ecouteStop = window.AWW_ecoute(boite, textes);
    }, phrases);
    dit(await page.evaluate(() => document.activeElement.classList.contains('ecoute-fermer') && document.querySelector('#ecoute-test [role="dialog"]').getAttribute('aria-modal') === 'true'), 'la fenêtre n’est pas accessible au clavier comme une boîte de dialogue');
    await page.keyboard.press('Shift+Tab');
    dit(await page.evaluate(() => document.activeElement.tagName === 'SELECT'), 'Tab ne reste pas dans la fenêtre');
    await page.keyboard.press('Tab');
    dit(await page.evaluate(() => document.activeElement.classList.contains('ecoute-fermer')), 'Tab ne revient pas au début de la fenêtre');
    dit(await page.evaluate(() => window.__speechMock.utterances.length === 0), 'lecture déclenchée sans appui');
    etape = 'démarrer la lecture';
    await page.locator('#ecoute-test [data-ecoute="lire"]').click();
    for (let i = 0; i < phrases.length; i++) {
      etape = `lire la phrase ${i + 1}`;
      if (i) await page.locator('#ecoute-test [data-ecoute="suivant"]').click();
      const etat = await page.evaluate(() => ({
        phrase: document.querySelector('#ecoute-test .ecoute-phrase').textContent,
        derniere: window.__speechMock.utterances.at(-1),
        compte: window.__speechMock.utterances.length,
      }));
      dit(etat.phrase === phrases[i], `phrase ${i + 1} absente ou dans le désordre : ${etat.phrase}`);
      dit(etat.derniere && etat.derniere.text === await page.evaluate((txt) => window.AWW_ecoute.aDire(txt), phrases[i]), `phrase ${i + 1} non lue`);
      dit(etat.compte === i + 1, `${etat.compte} phrases vocalisées après la phrase ${i + 1}`);
    }
    const dernier = await page.evaluate(() => ({
      bouton: document.querySelector('#ecoute-test [data-ecoute="suivant"]').disabled,
      alerte: window.AWW_ecoute.aDire('⛔'),
    }));
    dit(dernier.bouton, 'la navigation passe après la dernière phrase');
    dit(dernier.alerte === 'Bloquant', '⛔ n’est pas prononcé « Bloquant »');

    etape = 'mettre en pause';
    await page.locator('#ecoute-test [data-ecoute="lire"]').click();
    dit(await page.evaluate(() => window.__speechMock.pauses === 1), 'la pause ne fonctionne pas');
    etape = 'reprendre la lecture';
    await page.locator('#ecoute-test [data-ecoute="lire"]').click();
    dit(await page.evaluate(() => window.__speechMock.resumes === 1), 'la reprise ne fonctionne pas');
    await page.locator('#ecoute-test select').selectOption('1.2');
    await page.locator('#ecoute-test [data-ecoute="precedent"]').click();
    const persistance = await page.evaluate(() => ({
      vitesse: window.AWW.store.get('ecoute.vitesse', { valeur: 1, preuve: '' }).valeur,
      debit: window.__speechMock.utterances.at(-1).rate,
    }));
    dit(persistance.vitesse === 1.2 && persistance.debit === 1.2, `vitesse non gardée ou non appliquée : ${JSON.stringify(persistance)}`);

    await page.evaluate(() => {
      window.__localStorageDescriptor = Object.getOwnPropertyDescriptor(window, 'localStorage');
      Object.defineProperty(window, 'localStorage', { configurable: true, value: {
        getItem() { throw new Error('stockage illisible'); },
        setItem() { throw new Error('stockage plein'); },
      } });
    });
    await page.locator('#ecoute-test select').selectOption('0.8');
    const stockageIndisponible = await page.locator('#ecoute-test .ecoute-statut').textContent();
    dit(/Vitesse non gardée/.test(stockageIndisponible), `stockage indisponible non signalé : ${stockageIndisponible}`);
    await page.evaluate(() => Object.defineProperty(window, 'localStorage', window.__localStorageDescriptor));

    const dimensions = await page.evaluate(() => {
      const root = document.querySelector('#ecoute-test');
      return {
        largeur: root.scrollWidth <= root.clientWidth + 1,
        phrase: document.querySelector('.ecoute-phrase').getBoundingClientRect(),
        boutons: Array.from(root.querySelectorAll('button')).every((b) => b.getBoundingClientRect().height >= 44),
      };
    });
    dit(dimensions.largeur && dimensions.phrase.right <= width + 1, `débordement horizontal : ${JSON.stringify(dimensions)}`);
    dit(dimensions.boutons, 'un bouton mesure moins de 44 px');
    if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}-${width}.png`, fullPage: true });

    const avantFermeture = await page.evaluate(() => window.__speechMock.cancels);
    etape = 'fermer l’écran avec Échap';
    await page.keyboard.press('Escape');
    const ferme = await page.evaluate(() => ({ cache: document.querySelector('#ecoute-test').hidden, annulations: window.__speechMock.cancels, focus: document.activeElement.id }));
    dit(ferme.cache && ferme.annulations > avantFermeture && ferme.focus === 'ecoute-declencheur', 'Échap ne ferme pas la fenêtre, ne stoppe pas la lecture ou ne rend pas le focus');

    etape = 'tester l’absence de voix';
    await page.evaluate(() => {
      window.__speechMock.voices = [];
      const boite = document.createElement('div');
      boite.id = 'ecoute-sans-voix';
      document.body.append(boite);
      window.AWW_ecoute(boite, ['⛔ Texte toujours visible.']);
    });
    etape = 'afficher le repli sans voix';
    const nombreAvantVoix = await page.evaluate(() => window.__speechMock.utterances.length);
    await page.locator('#ecoute-sans-voix [data-ecoute="lire"]').click();
    const sansVoix = await page.evaluate(() => ({
      phrase: document.querySelector('#ecoute-sans-voix .ecoute-phrase').textContent,
      statut: document.querySelector('#ecoute-sans-voix .ecoute-statut').textContent,
      nombre: window.__speechMock.utterances.length,
    }));
    dit(sansVoix.phrase === '⛔ Texte toujours visible.', 'texte absent quand la voix française manque');
    dit(/voix|lecture vocale indisponible/i.test(sansVoix.statut), `message voix absente manquant : ${sansVoix.statut}`);
    dit(sansVoix.nombre === nombreAvantVoix, 'lecture lancée malgré l’absence de voix française');
    await page.evaluate(() => {
      window.__speechMock.voices = [{ name: 'Voix française test', lang: 'fr-FR' }];
      window.__speechMock.announceVoices();
    });
    const statutVoixChargee = await page.locator('#ecoute-sans-voix .ecoute-statut').textContent();
    dit(statutVoixChargee === 'Voix française disponible.', `la voix française tardive n’est pas détectée : ${statutVoixChargee}`);
    await page.locator('#ecoute-sans-voix [data-ecoute="lire"]').click();
    dit(await page.evaluate((avant) => window.__speechMock.utterances.length === avant + 1, sansVoix.nombre), 'la lecture n’a pas repris après l’arrivée de la voix');
    etape = 'fermer l’écran';
    await page.locator('#ecoute-sans-voix .ecoute-fermer').click();
    dit(await page.evaluate(() => document.querySelector('#ecoute-sans-voix').hidden && document.activeElement.id === 'ecoute-declencheur'), 'le focus ne revient pas au déclencheur à la fermeture');
  } catch (e) {
    problemes.push(`[${width}px, ${etape}] ${e.message.split('\n')[0]}`);
  } finally { await ctx.close(); }
};

try {
  for (const nom of (process.env.BROWSERS || 'chromium').split(',')) {
    const browser = await pw[nom].launch(process.env.CHROMIUM_PATH && nom === 'chromium' ? { executablePath: process.env.CHROMIUM_PATH } : {});
    try { for (const width of [390, 1440]) await lance(browser, width); }
    finally { await browser.close(); }
  }
} catch (e) { problemes.push(e.message.split('\n')[0]); }
finally { await new Promise((ok) => server.close(ok)); }

if (problemes.length) {
  console.log(`${problemes.length} problème(s) :\n - ${problemes.join('\n - ')}\nÉCHEC.`);
  process.exit(1);
}
console.log(`OK : ${casDire.length} transformations, ${phrases.length} phrases, voix absente et écrans 390/1440 px vérifiés.`);
