// « Mon avion » : un avion inconnu bloque le calcul, puis le pilote le saisit, le site calcule avec ses chiffres, le garde après un rechargement, et le retire.
// Usage : node tests/avion_test.mjs [dossier du site] [port]. CHROMIUM_PATH ; BROWSERS=chromium,webkit ; SHOT=<préfixe> pour des captures
import { serveur, meteo, NOW } from './guide_meteo.mjs';
let pw; try { pw = await import('playwright'); } catch { pw = await import('playwright-core'); }
const PORT = +(process.argv[3] || 8807), srv = serveur(process.argv[2] || '.', PORT), problems = [];
const VOL = Buffer.from(JSON.stringify({ dep: 'LFBT', arr: 'LFBP', ft: 3500, m1: 75, m2: 0, m3: 0, m4: 0, fuel: 100, reg: 'F-ZZZZ', time: '2026-12-26T13:00:00.000Z' })).toString('base64url');
const FICHE = { label: 'Cessna 172 d\'essai', places: 4, vide: '700', mtow: 1000, r0v: '105', r0c: '30', cap: '150', bCap: '1,2', mMin: 3, mL: 5, bVide: '1,0', bPilote: '0,9', bAvant: '0,9', bArriere: '1,8', bBagages: '2,4', e0m: 800, e0a: '0,85', e0r: '1,2', e1m: 1000, e1a: '0,95', e1r: '1,2', dDur: 450, aDur: 380 };
for (const name of (process.env.BROWSERS || 'chromium').split(',')) {
  const br = await (pw[name] || pw.default[name]).launch(name === 'chromium' && process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}), dit = (ok, m) => { if (!ok) problems.push(`[${name}] ${m}`); };
  const c = await br.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block', locale: 'fr-FR', timezoneId: 'Europe/Paris' });
  await c.addInitScript(() => { localStorage.setItem('aww.tourDone', '1'); localStorage.setItem('aww.debut', '"carte"'); localStorage.setItem('aww.newsSeen', '9999'); });
  await c.route((u) => u.hostname !== 'localhost', (r) => { const b = /open-meteo\.com/.test(r.request().url()) && meteo(new URL(r.request().url())); return b ? r.fulfill({ headers: { 'Access-Control-Allow-Origin': '*' }, contentType: 'application/json', body: JSON.stringify(b) }) : r.abort(); });
  const p = await c.newPage(); p.setDefaultTimeout(20e3); p.on('pageerror', (e) => dit(false, `erreur de page : ${e.message}`)); await p.clock.install({ time: NOW });
  const photo = async (n) => { if (process.env.SHOT) await p.screenshot({ path: `${process.env.SHOT}-${name}-${n}.png` }); };
  const jusqua = async (f, quoi, arg) => { for (let i = 0; i < 200; i++) { const x = await p.evaluate(f, arg).catch(() => null); if (x) return x; await new Promise((r) => setTimeout(r, 150)); } throw new Error(`${quoi} : rien en 30 s`); };
  try {
    await p.goto(`http://localhost:${PORT}/map.html?p=1#vol=${VOL}`);
    const refus = await jusqua(() => { const x = document.querySelector('#pf-prog'), y = x && x.getBoundingClientRect(); return y && y.height && y.top > 0 && y.bottom < innerHeight && /n'est pas/.test(x.textContent) && x.textContent; }, 'vol reçu avec un avion inconnu');
    dit(/F-ZZZZ/.test(refus) && await p.evaluate(() => !window.AWW_LASTTRIP && document.querySelector('#pf-reg').value === 'F-ZZZZ'), `avion inconnu : calcul bloqué attendu (${refus})`);
    // saisie : d'abord une masse impossible, puis la bonne
    await p.evaluate(() => AWW_kit.ouvre('avion')); await p.waitForSelector('.av-form');
    await p.fill('[name="reg"]', 'f-zzzz'); for (const [k, v] of Object.entries({ ...FICHE, vide: 1200 })) await p.fill(`.av-form [name="${k}"]`, String(v));
    await p.click('.av-form [type="submit"]'); const faute = await p.textContent('.av-form [role="alert"]'); dit(/masse à vide doit être plus petite/.test(faute), `masse impossible acceptée (${faute})`);
    dit(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll('.av-form input, .av-form select')].every((x) => x.getBoundingClientRect().right <= innerWidth && x.getBoundingClientRect().height >= 44)), 'formulaire : un champ déborde ou est trop petit à 390 px'); await photo('formulaire');
    // 8 gallons à l'heure saisis comme des litres : confirmation demandée, refusée ici
    await p.fill('.av-form [name="vide"]', FICHE.vide); await p.fill('.av-form [name="r0c"]', '8'); await p.click('.av-form [type="submit"]'); await p.click('[role="dialog"] button:text-is("Annuler")'); dit(/des gallons/.test(await p.textContent('.av-form [role="alert"]')) && await p.evaluate(() => !localStorage.getItem('aww.prep2.avions')), 'consommation improbable enregistrée sans confirmation');
    await p.fill('.av-form [name="r0c"]', FICHE.r0c); await p.click('.av-form [type="submit"]'); await p.waitForSelector('.av-form', { state: 'detached' });
    dit(await p.evaluate(() => document.querySelector('#pf-reg').value === 'F-ZZZZ' && !/pas enregistré/.test(document.querySelector('#pf-reg').selectedOptions[0].textContent) && document.querySelector('#pf-empty').value === '700'), 'formulaire « Préparer » : l\'avion saisi n\'est pas repris');
    await p.evaluate(() => document.querySelector('#pf-calc').click()); await jusqua(() => !!(window.AWW_LASTTRIP && document.querySelector('.r-verdict')), 'calcul avec mon avion');
    const r = await p.evaluate(() => { const b = AWW_LASTTRIP[0]; return { reg: b.f.ac.reg, tas: b.f.tas, ff: b.f.ff, masse: b.mb.mass, cg: b.mb.cg, etat: b.mb.status(b.mb.cg, b.mb.mass), tod: b.depInfo.tod, ldg: b.arrInfo.ldg, montee: b.climb && b.climb.src, texte: document.querySelector('#pf-out').textContent }; });
    dit(r.reg === 'F-ZZZZ' && r.tas === 105 && r.ff === 30 && r.masse === 847 && Math.abs(r.cg - (700 * 1 + 75 * 0.9 + 72 * 1.2) / 847) < 1e-9 && r.etat === 'ok', `chiffres de l'avion : ${JSON.stringify({ ...r, texte: '' })}`);
    dit(r.tod > 450 && r.tod < 700 && r.ldg > 380 && r.ldg < 520 && /montée saisie/.test(r.montee) && /chiffre saisi pour cet avion/.test(r.texte), `distances et montée : ${r.tod}, ${r.ldg}, ${r.montee}`); await photo('resultat');
    // modifié depuis « Moi » : l'avion choisi dans « Préparer » ne change pas en silence
    await p.evaluate(() => { const l = document.querySelector('#pf-reg'); l.value = 'F-HAFF'; l.dispatchEvent(new Event('change', { bubbles: true })); }); await p.evaluate(() => document.querySelector('#aww-nav [data-rub="moi"]').click()); await p.evaluate(() => AWW_kit.ouvre('avion', 'F-ZZZZ')); await p.waitForSelector('.av-form'); await p.click('.av-form [type="submit"]'); await p.waitForSelector('.av-form', { state: 'detached' });
    const choisi = await p.evaluate(() => (document.querySelector('#pf-reg') || {}).value); dit(choisi === 'F-HAFF', `modifier un avion depuis « Moi » change l'avion du vol (${choisi})`);
    // gardé après rechargement, modifiable et retirable dans « Moi »
    await p.goto(`http://localhost:${PORT}/map.html?p=2`); await p.click('#aww-nav [data-rub="moi"]'); await jusqua(() => { const b = document.querySelector('[data-c="avions"] [data-id="F-ZZZZ"]'); if (b) b.click(); return !!b; }, 'avion dans « Mes avions »'); await photo('moi');
    await p.click('[data-c="avions"] [data-reg="F-ZZZZ"]'); await p.waitForSelector('.av-form'); dit(await p.inputValue('.av-form [name="bCap"]') === '1,2', 'modifier : la saisie n\'est pas reprise');
    await p.click('.av-form [data-av="retire"]'); await p.click('[role="dialog"] button:text-is("OK")'); await p.waitForSelector('.av-form', { state: 'detached' });
    dit(await p.evaluate(() => !document.querySelector('[data-c="avions"] [data-id="F-ZZZZ"]') && localStorage.getItem('aww.prep2.avions') === '{}'), 'retirer : l\'avion est encore là');
  } catch (e) { dit(false, e.message.split('\n')[0]); await photo('panne'); }
  await br.close();
}
srv.close(); problems.forEach((x) => console.log(`- ${x}`)); console.log(problems.length ? `ÉCHEC : ${problems.length} problème(s).` : 'OK : avion inconnu refusé, saisie contrôlée, calcul avec ses chiffres, gardé, repris et retiré.'); process.exit(problems.length ? 1 : 0);
