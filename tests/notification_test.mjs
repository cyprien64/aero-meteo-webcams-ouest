// Teste les notifications du service worker sans navigateur ni accès extérieur.
// Usage : node tests/notification_test.mjs [dossier du site] [port].
// BROWSERS et CHROMIUM_PATH ne sont pas utilisés : aucun navigateur n'est lancé.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import vm from 'node:vm';

const ROOT = resolve(process.argv[2] || '.'), PORT = +(process.argv[3] || 8795);
let portLocal = PORT;
const problems = [], DEFAUTS_CONNUS = [];
const serveur = createServer(async (req, res) => {
  if (req.url !== '/sw.js') { res.writeHead(404); res.end(); return; }
  try { res.writeHead(200, { 'Content-Type': 'text/javascript; charset=utf-8' }); res.end(await readFile(resolve(ROOT, 'sw.js'))); }
  catch { res.writeHead(404); res.end(); }
}).listen(PORT, '127.0.0.1');

const dit = (ok, message) => { if (!ok) problems.push(message); };
const secours = 'Quelque chose a changé pour ton vol.';

async function worker(options = {}) {
  const evenements = new Map(), affichages = [], appels = [], fenetres = [];
  const client = options.client;
  const self = {
    addEventListener: (nom, fn) => evenements.set(nom, fn),
    registration: {
      pushManager: { getSubscription: options.abonnement || (() => Promise.resolve({ endpoint: 'https://push.example.test/subscription-factice' })) },
      showNotification: (...args) => { affichages.push(args); return Promise.resolve(); },
    },
    clients: {
      matchAll: async (o) => { dit(o.type === 'window', 'notificationclick : recherche des fenêtres demandée'); return client ? [client] : []; },
      openWindow: async (url) => { fenetres.push(url); return {}; },
    },
  };
  const fauxFetch = async (url, init) => {
    appels.push({ url, init });
    if (url !== 'https://aero-meteo-mcp.aero-meteo-ouest.workers.dev/veille/lire') throw new Error('adresse extérieure inattendue');
    if (options.fetch) return options.fetch(url, init);
    return { ok: true, json: async () => ({ ids: ['LFBP'], dep: '2026-06-20T09:05:00Z', msg: 'Vent fort signalé.' }) };
  };
  const code = await fetch(`http://127.0.0.1:${portLocal}/sw.js`).then((r) => {
    if (!r.ok) throw new Error(`Lecture locale de sw.js : HTTP ${r.status}`);
    return r.text();
  });
  vm.runInNewContext(code, { self, fetch: fauxFetch }, { filename: 'sw.js' });
  return { evenements, affichages, appels, fenetres };
}

async function push(nom, options = {}, attendu = {}) {
  const w = await worker(options), promesses = [];
  const e = { waitUntil: (p) => promesses.push(p) };
  w.evenements.get('push')(e);
  dit(promesses.length === 1 && typeof promesses[0]?.then === 'function', `${nom} : waitUntil doit recevoir une promesse, une seule fois`);
  let resolue = false;
  try { await promesses[0]; resolue = true; } catch { /* signalé plus bas */ }
  dit(resolue, `${nom} : la promesse de waitUntil a échoué`);
  dit(w.affichages.length === 1, `${nom} : showNotification appelé ${w.affichages.length} fois au lieu d'une`);
  if (w.affichages.length === 1) {
    const [titre, opts] = w.affichages[0];
    dit(titre === 'Aéro Météo', `${nom} : titre inattendu : ${titre}`);
    dit(typeof opts.body === 'string' && opts.body.includes(attendu.texte || secours), `${nom} : texte inattendu : ${opts.body}`);
    if (attendu.success) {
      dit(opts.body.includes('LFBP') && opts.body.includes('09:05Z') && opts.body.includes('Vent fort signalé.'), `${nom} : terrain, heure UTC ou message absent : ${opts.body}`);
      dit(w.appels.length === 1, `${nom} : /veille/lire appelé ${w.appels.length} fois au lieu d'une`);
      if (w.appels.length === 1) {
        const { url, init } = w.appels[0], corps = JSON.parse(init.body);
        dit(url.endsWith('/veille/lire') && init.method === 'POST', `${nom} : appel /veille/lire incorrect`);
        dit(JSON.stringify(Object.keys(corps).sort()) === '["endpoint"]' && corps.endpoint === 'https://push.example.test/subscription-factice', `${nom} : le POST doit contenir seulement endpoint`);
      }
    } else {
      dit(opts.body.includes(secours), `${nom} : le texte de secours est absent : ${opts.body}`);
    }
  }
}

async function clic(nom, client) {
  const w = await worker({ client }), promesses = [], fermetures = [];
  w.evenements.get('notificationclick')({
    notification: { close: () => fermetures.push(true) },
    waitUntil: (p) => promesses.push(p),
  });
  dit(fermetures.length === 1, `${nom} : la notification ne s'est pas fermée exactement une fois`);
  dit(promesses.length === 1 && typeof promesses[0]?.then === 'function', `${nom} : waitUntil doit recevoir une promesse, une seule`);
  try { await promesses[0]; } catch { dit(false, `${nom} : la promesse de waitUntil a échoué`); }
  if (client) {
    dit(client.focusCount === 1 && w.fenetres.length === 0, `${nom} : la fenêtre du site ne passe pas devant`);
  } else {
    dit(w.fenetres.length === 1 && w.fenetres[0] === 'map.html', `${nom} : map.html ne s'ouvre pas`);
  }
}

try {
  await new Promise((ok, ko) => serveur.once('listening', ok).once('error', ko));
  portLocal = serveur.address().port;
  await push('réponse du serveur', {}, { success: true, texte: 'Vent fort signalé.' });
  await push('réseau coupé', { fetch: async () => { throw new Error('réseau coupé'); } });
  await push('réponse 404', { fetch: async () => ({ ok: false, json: async () => ({ msg: 'message ignoré' }) }) });
  await push('message vide', { fetch: async () => ({ ok: true, json: async () => ({ ids: ['LFBP'], dep: '2026-06-20T09:05:00Z', msg: '' }) }) });
  await push('JSON illisible', { fetch: async () => ({ ok: true, json: async () => { throw new SyntaxError('JSON illisible'); } }) });
  await push('abonnement absent', { abonnement: async () => null });

  const fenetre = { focusCount: 0, focus() { this.focusCount++; } };
  await clic('clic avec une fenêtre ouverte', fenetre);
  await clic('clic sans fenêtre ouverte');
} catch (e) {
  problems.push(`Erreur du test : ${e.message}`);
} finally {
  await new Promise((ok) => serveur.close(ok));
}

if (DEFAUTS_CONNUS.length) console.log(`DEFAUTS_CONNUS : ${DEFAUTS_CONNUS.join(' ; ')}`);
if (problems.length) {
  console.log(`${problems.length} problème(s) :\n - ${problems.join('\n - ')}\nÉCHEC.`);
  process.exitCode = 1;
} else {
  console.log('OK : push, texte de secours, promesse et clic de notification vérifiés.');
}
