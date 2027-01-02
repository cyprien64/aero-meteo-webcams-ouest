#!/usr/bin/env node
/* Test de chargement du site dans un faux navigateur (Node, sans dépendance).
 * Charge les scripts de map.html dans l'ordre (sauf Leaflet, remplacé par un faux objet) et exécute
 * leurs console.assert. Échoue si un script plante au chargement ou si un assert est faux.
 * Usage : node tests/test_site.js   (lancé par le workflow avant publication) */
const fs = require('fs'), path = require('path'), vm = require('vm');
const ROOT = path.join(__dirname, '..');
const failures = [], errors = [];
let asserts = 0;

// objet « fourre-tout » : toute propriété, tout appel, tout new renvoie encore un faux objet
const anything = () => {
  const f = function () { return p; };
  const p = new Proxy(f, {
    get: (t, k) => (k === Symbol.toPrimitive ? () => '' : k === Symbol.iterator ? function* () {} : k === 'then' ? undefined
      : k === 'length' ? 0 : k === 'value' || k === 'textContent' || k === 'innerHTML' ? '' : k === 'checked' ? false
      : k === 'dataset' || k === 'style' ? {} : k === 'classList' ? { add() {}, remove() {}, toggle() {}, contains: () => false } : p),
    apply: () => p, construct: () => p, set: () => true, has: () => true,
  });
  return p;
};
const storage = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), key: (i) => [...m.keys()][i] ?? null, get length() { return m.size; }, clear: () => m.clear() }; };
const el = () => anything();
let cbs = null;
const LAYER_CBS = () => cbs || (cbs = [...fs.readFileSync(path.join(ROOT, 'map.html'), 'utf8').matchAll(/data-layer="([^"]+)"/g)]
  .map((m) => ({ ...anything(), dataset: { layer: m[1] }, checked: true, addEventListener() {}, dispatchEvent() {}, closest: () => anything() })));
const document = {
  getElementById: () => el(), querySelector: () => el(), getElementsByTagName: () => [],
  // cases des couches toutes cochées (réglage enregistré d'un utilisateur) : une variable lue avant sa déclaration au démarrage fait planter le test
  querySelectorAll: (sel) => (sel === 'input[data-layer]' ? LAYER_CBS() : []),
  createElement: () => el(), createElementNS: () => el(), addEventListener() {}, removeEventListener() {}, dispatchEvent() {},
  body: el(), head: el(), documentElement: el(), hidden: false, readyState: 'complete', cookie: '',
};
const win = {
  document, console: { ...console, assert: (c, ...m) => { asserts++; if (!c) failures.push(m.map(String).join(' ')); }, warn() {}, info() {}, log() {}, debug() {} },
  localStorage: storage(), sessionStorage: storage(), location: { href: 'http://localhost/map.html', hash: '', search: '', pathname: '/map.html', origin: 'http://localhost', protocol: 'http:', reload() {} },
  history: { replaceState() {}, pushState() {} }, navigator: { userAgent: 'node', onLine: true, language: 'fr-FR', serviceWorker: { controller: null, register: () => new Promise(() => {}), addEventListener() {}, getRegistrations: async () => [] }, geolocation: undefined, clipboard: { writeText: async () => {} } },
  setTimeout: () => 0, clearTimeout() {}, setInterval: () => 0, clearInterval() {}, requestAnimationFrame: () => 0, requestIdleCallback: () => 0,
  fetch: () => new Promise(() => {}), addEventListener() {}, removeEventListener() {}, matchMedia: () => ({ matches: false, addEventListener() {}, addListener() {} }),
  getComputedStyle: () => ({}), Event: function () {}, performance, TextEncoder, TextDecoder, crypto: globalThis.crypto, Intl, Date, Math, JSON, Promise, URL, Blob: function () {}, Image: function () { return el(); },
  innerWidth: 1200, innerHeight: 800, devicePixelRatio: 1, caches: undefined, Notification: undefined,
  // L.geoJSON appelle tout de suite son style (comme Leaflet) : une const utilisée avant sa déclaration fait planter le test
  L: (() => { const L0 = anything(); return new Proxy(L0, { get: (t, k) => (k === 'geoJSON' ? (d, o) => { if (o && typeof o.style === 'function') o.style({ properties: { k: 'dep' } }); return anything(); } : L0[k]) }); })(), atob: (s) => Buffer.from(s, 'base64').toString('binary'), btoa: (s) => Buffer.from(s, 'binary').toString('base64'),
};
win.window = win; win.self = win; win.globalThis = win;
const ctx = vm.createContext(win);
const html = fs.readFileSync(path.join(ROOT, 'map.html'), 'utf8');
const scripts = [...html.matchAll(/<script[^>]*src="([^"]+)"/g)].map((m) => m[1]).filter((s) => !/^lib\//.test(s) && !/^https?:/.test(s)).concat(['data/aircraft.js', 'mes-avions.js', 'outils-vol.js', 'prepavol.js', 'prep-meteo.js', 'prep-resultat.js', 'prep-securite.js', 'prep-montagne.js', 'prep-vallee.js', 'prep-reel.js', 'prep-passage.js', 'prep-ou.js', 'prep-complements.js', 'prep-suivi.js', 'prep-coupes.js', 'prep-envol.js', 'prep-docs.js', 'carnet.js', 'sec-dash.js', 'redesign/sky.js', 'redesign/villes.js', 'redesign/recherche.js', 'redesign/accueil.js', 'redesign/resultat.js', 'redesign/preparer.js', 'redesign/relief-worker.js', 'redesign/shell.js', 'redesign/carte.js', 'redesign/meteo.js', 'redesign/moi.js', 'redesign/ou.js', 'redesign/aide.js', 'redesign/depart.js', 'redesign/veille.js', ...'plus tutos listes metar apres terrains blanc examen survol decor3d ciel3d film piste3d tdp montagne vallee reel pret cas cables altitude sejour suivi boite liaison groupe rex briefing sortie relecture volable forme nuit sol beau panne trafic airac siri widget explique etsi passager visite simu minicarte ventvif possibles gene bilan atterr memoire premiere sialors oeil mesure decolle portes cherche perdu rdv parti calendrier jumeaux remonte pire allure modeles ecoute photos souvenir fiabilite club'.split(' ').map((n) => `redesign/${n}.js`)]);   // chargés à la demande par extras.js (premier clic sur « Préparer un vol »)
for (const s of scripts) {
  try { vm.runInContext(fs.readFileSync(path.join(ROOT, s), 'utf8'), ctx, { filename: s }); } catch (e) { errors.push(`${s} : plante au chargement : ${e.message}`); }
}
process.on('unhandledRejection', () => {});   // promesses des données en direct (fetch factice)
setImmediate(() => setImmediate(() => {
  console.log(`Scripts chargés : ${scripts.join(', ')}\nconsole.assert exécutés : ${asserts}`);
  if (asserts < 20) errors.push(`seulement ${asserts} console.assert exécutés : un module s'est sans doute arrêté avant la fin`);
  if (!win.AWW_PREP || !win.AWW.prep || typeof win.AWW.prep.buildPdf !== 'function') errors.push('préparation de vol incomplète : prep-docs.js ne s\'est pas branché sur prepavol.js (AWW.prep / AWW_PREP)');
  // vol de référence Pau → Biarritz, F-HAFF, croisière normale 100 kt / 15 L/h, vent 270° / 20 kt, dégagement Pau, réserve 30 min.
  // Valeurs attendues calculées à part (formules du triangle des vitesses) ; distance réelle ≈ 48 NM, route ≈ 277°.
  try {
    const C = win.AWW && win.AWW.prepCalc, T = win.AIRCRAFT_TYPES['DR400-ROTAX'], ac = win.AIRCRAFT.find((x) => x.reg === 'F-HAFF');
    if (!C) throw new Error('AWW.prepCalc absent');
    const PAU = [43.38, -0.4186], BIA = [43.4684, -1.5232];
    const f = { T, ac, tas: 100, ff: 15, ft: 3500, res: 30, alt: 'LFBP', fuel: 80, aux: 0, m1: 80, m2: 75, m3: 0, m4: 10 };
    const climb = C.climbExtra(T, 3500, 616, 100, 15);
    const p = C.legsPlan({ f, ids: ['LFBP', 'LFBZ'], pts: [PAU, BIA], winds: [{ dir: 270, spd: 20 }], legFt: null, depT: new Date('2026-06-21T08:00:00Z'), varDeg: 1, safe: null, climb, altPt: PAU });
    const alt = (dir, spd) => C.legsPlan({ f, ids: ['LFBP', 'LFBZ'], pts: [PAU, BIA], winds: dir == null ? null : [{ dir, spd }], legFt: null, depT: new Date('2026-06-21T08:00:00Z'), varDeg: 1, safe: null, climb, altPt: PAU }).altLeg;
    const lg = p.legs[0], mb = C.massBalance(f), near = (x, y, e) => Math.abs(x - y) <= e;
    const checks = [
      ['montée DR400 (règle du log : +2 min, +4 L + 2 L de roulage)', climb.min === 2 && climb.fuel === 6],
      ['distance 48,5 NM', near(lg.dist, 48.46, 0.05)],
      ['route vraie 277°', near(lg.tc, 276.7, 0.2)],
      ['dérive -1,3° (cap vrai 275°)', near(lg.wca, -1.33, 0.05) && near(lg.th, 275.3, 0.2)],
      ['route magnétique = vraie - déclinaison', near(lg.tm, 275.7, 0.2)],
      ['vitesse sol 80 kt', near(lg.gs, 80.1, 0.1)],
      ['durée 36 min + 2 de montée', lg.min === 38 && p.totMin === 38],
      ['arrivée 08:38Z', p.eta.toISOString() === '2026-06-21T08:38:00.000Z'],
      ['carburant étape 9 + 6 L', p.totFuel === 15],
      ['dégagement retour Pau, vent dans le dos : 26 min', p.altLeg && p.altLeg.min === 26],
      ['dégagement retour Pau, 35 kt de face : 47 min au lieu de 31', alt(95, 35).min === 47 && alt(95, 35).fuel === 14],
      ['dégagement sans vent chargé : 31 min / 10 L', alt(null).min === 31 && alt(null).fuel === 10],
      ['réserve finale 30 min = 8 L', p.resFuel === 8],
      ['masse 765,6 kg, centrage 0,473 m, dans le domaine', near(mb.mass, 765.6, 0.01) && near(mb.cg, 0.4729, 0.0005) && mb.inEnv(mb.cg, mb.mass)],
      ['hors domaine si 200 kg de bagages', (() => { const m = C.massBalance({ ...f, m4: 200 }); return !m.inEnv(m.cg, m.mass); })()],
    ];
    for (const [name, ok] of checks) { asserts++; if (!ok) failures.push('vol Pau → Biarritz : ' + name); }
    const fl = C.fuelLines({ night: null, climb, totFuel: p.totFuel, totDist: p.totDist, altLeg: p.altLeg, f, resFuel: p.resFuel, wxRes: null, reqFuel: p.totFuel + p.altLeg.fuel + p.resFuel, loaded: 80 });
    asserts++; if (!(fl.total === 32 && fl.margin === 48 && !fl.short)) failures.push(`vol Pau → Biarritz : carburant nécessaire 32 L, marge 48 L (obtenu ${fl.total} / ${fl.margin})`);
  } catch (e) { errors.push('vol de référence Pau → Biarritz : ' + e.message); }
  // après la collecte (CHECK_LIVE=1) : lecture des horaires sur les vraies VAC — un changement d'écriture du SIA ne doit pas tout fermer ou tout ouvrir
  const vacFile = path.join(ROOT, 'data/live/vac.json');
  if (process.env.CHECK_LIVE && fs.existsSync(vacFile)) try {
    const C = win.AWW.prepCalc, V = JSON.parse(fs.readFileSync(vacFile, 'utf8')).data || {}, wed = new Date('2026-12-02T10:00:00Z'), sun = new Date('2026-12-06T10:00:00Z');
    const withHours = Object.values(V).filter((v) => /Location :1 -/.test(v.infos || ''));
    const shutWed = Object.entries(V).filter(([, v]) => { const o = C.outsideHours(v, wed); return o && !o.ppr; }).map(([k]) => k);
    const pumpShut = Object.entries(V).filter(([, v]) => { const r = C.fuelAt(v, wed); return r && r.open === false; }).map(([k]) => k);
    const shutSun = Object.values(V).filter((v) => { const o = C.outsideHours(v, sun); return o && o.closed; }).length;
    console.log(`VAC : ${withHours.length} avec horaires ATS ; hors horaires mercredi 10Z : ${shutWed.length} (${shutWed.join(', ')}) ; pompe fermée mercredi 10Z : ${pumpShut.length} ; fermés dimanche : ${shutSun}`);
    if (withHours.length < 50) errors.push(`VAC : seulement ${withHours.length} fiches avec horaires ATS (format de la rubrique changé ?)`);
    if (shutWed.length > 5) errors.push(`VAC : ${shutWed.length} terrains « hors horaires » un mercredi à 10Z — lecture des horaires à revoir (${shutWed.slice(0, 8).join(', ')})`);
    if (pumpShut.length > 5) errors.push(`VAC : ${pumpShut.length} pompes « fermées » un mercredi à 10Z — lecture du carburant à revoir`);
  } catch (e) { errors.push('contrôle des VAC : ' + e.message); }
  // widget iPhone (script collé dans Scriptable, hors du site) : absent, ancien, orage
  try {
    const src = fs.readFileSync(path.join(ROOT, 'redesign/widget-iphone.js'), 'utf8'), resume = new Function(`${src.slice(src.indexOf('function resume'), src.indexOf('async function affiche'))}; return resume;`)(), f = (o, min = 10) => { const r = resume({ obsTime: 0, fltCat: 'VFR', wdir: 240, wspd: 12, clouds: [], rawOb: 'LFBP 24012KT CAVOK', ...o }, min * 6e4); return [r.cat, r.titre, ...r.lignes, r.age].join('|'); };
    const ok = [f({}) === 'VFR|Bon|240° 12 kt|pas de plafond|METAR 00:00Z', f({}, 91) === '|Ancien|240° 12 kt|pas de plafond|METAR 00:00Z, à vérifier', resume(null, 0).titre === 'À vérifier', /orage/.test(f({ rawOb: 'LFBP 24012KT TSRA SCT020CB' })) && !/orage/.test(f({ rawOb: 'LFBP 24012KT CAVOK TEMPO TSRA' })), /plafond 800 ft/.test(f({ clouds: [{ cover: 'FEW', base: 300 }, { cover: 'BKN', base: 800 }] })), /vent à vérifier\|plafond à vérifier/.test(f({ wspd: null, rawOb: '' })), /const TERRAIN = '\w{4}'/.test(src)];
    ok.forEach((x, i) => { asserts++; if (!x) failures.push(`widget iPhone, cas ${i + 1}`); });
  } catch (e) { errors.push('widget iPhone : ' + e.message); }
  // sw.js : chaque fichier de SHELL doit exister, sinon l'installation hors ligne échoue entièrement
  const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8'), shell = ((sw.match(/const SHELL = \[([\s\S]*?)\];/) || [])[1] || '');
  [...shell.matchAll(/'([^']+)'/g)].map((m) => m[1]).filter((f) => f !== './').forEach((f) => { if (!fs.existsSync(path.join(ROOT, f))) errors.push(`sw.js : fichier ${f} de SHELL absent`); });
  // petits tutos : une vidéo par tuto, pas une de plus ; PDF du guide : pages et poids écrits dans l'écran Aide = ceux des fichiers ; rien de tout cela dans SHELL (installation légère)
  try {
    const G = path.join(ROOT, 'redesign/guide'), T = Object.keys(win.AWW_tutos.TUTOS), V = fs.readdirSync(path.join(G, 'videos')).filter((f) => /\.mp4$/.test(f)).map((f) => f.slice(0, -4));
    T.filter((t) => !V.includes(t)).forEach((t) => errors.push(`vidéo du tuto « ${t} » absente : node tests/guide_tutos.mjs`)); V.filter((v) => !T.includes(v)).forEach((v) => errors.push(`vidéo ${v}.mp4 sans tuto`));
    V.forEach((v) => { const ko = fs.statSync(path.join(G, 'videos', `${v}.mp4`)).size / 1024; if (ko > 1200) errors.push(`vidéo ${v}.mp4 : ${ko.toFixed(0)} Ko, trop lourde`); });
    const dits = [...fs.readFileSync(path.join(ROOT, 'redesign/aide.js'), 'utf8').matchAll(/\['(aero-meteo-[a-z]+)', '[^']+', (\d+), '([\d,]+)'\]/g)]; if (dits.length !== 3) errors.push('aide.js : les trois PDF du guide sont introuvables');
    dits.forEach(([, f, n, mo]) => { const b = fs.readFileSync(path.join(G, `${f}.pdf`)), vrai = (b.length / 1e6).toFixed(1).replace('.', ','), pages = (b.toString('latin1').match(/\/Type\s*\/Page\b/g) || []).length; if (vrai !== mo || pages !== +n || b.length > 12e6) errors.push(`${f}.pdf : ${pages} pages, ${vrai} Mo ; écran Aide : ${n} pages, ${mo} Mo`); });
    if (/\.(mp4|pdf)'/.test(shell)) errors.push('sw.js : un PDF ou une vidéo est dans SHELL');
  } catch (e) { errors.push('contrôle des vidéos et des PDF : ' + e.message); }
  // installation sur l'écran d'accueil de l'iPhone : méta, icône tactile pleine (sans coins transparents) et manifeste cohérents
  ['viewport-fit=cover', 'apple-mobile-web-app-capable', 'apple-mobile-web-app-status-bar-style', 'rel="manifest"', 'name="theme-color"'].forEach((k) => { if (!html.includes(k)) errors.push(`map.html : « ${k} » absent (installation iPhone)`); });
  const touch = (html.match(/rel="apple-touch-icon" href="([^"]+)"/) || [])[1];
  if (!touch || !fs.existsSync(path.join(ROOT, touch))) errors.push('map.html : apple-touch-icon absent ou fichier introuvable');
  try { const man = JSON.parse(fs.readFileSync(path.join(ROOT, 'app.webmanifest'), 'utf8')); if (man.display !== 'standalone') errors.push('app.webmanifest : display devrait être standalone'); (man.icons || []).forEach((i) => { if (!fs.existsSync(path.join(ROOT, i.src))) errors.push(`app.webmanifest : icône ${i.src} absente`); }); } catch (e) { errors.push('app.webmanifest : ' + e.message); }
  if (failures.length) console.log(`${failures.length} console.assert en échec :\n - ${failures.join('\n - ')}`);
  if (errors.length) console.log(`${errors.length} erreur(s) :\n - ${errors.join('\n - ')}`);
  if (failures.length || errors.length) { console.log('ÉCHEC du test de chargement.'); process.exit(1); }
  console.log('OK : tous les scripts se chargent, aucun console.assert en échec.');
}));
