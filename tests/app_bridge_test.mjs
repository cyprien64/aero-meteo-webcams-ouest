// Test du pont de l'app Claude (claude-app/bridge.js), sans réseau extérieur : vrai curl, faux « desktop » (fichiers et commandes
// de ce poste), petit serveur local à la place des sites. Vérifie : routage des adresses, JSON, tuile de carte (et cache disque),
// requête POST (OpenStreetMap), en-têtes et redirection manuelle (carnet en ligne), erreur réseau. Usage : node tests/app_bridge_test.mjs
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { exec as execCb } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';

import { fileURLToPath } from 'node:url';
const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const PNG = Buffer.from('89504e470d0a1a0a0000000d4948445200000001000000010806000000', 'hex');
let tileHits = 0;
const srv = createServer((req, res) => {
  if (req.url.startsWith('/data.geopf.fr/wmts') && /GetTile/.test(req.url)) { tileHits++; res.writeHead(200, { 'Content-Type': 'image/png' }); return res.end(PNG); }
  if (req.url === '/data/live/status.json') { res.writeHead(200, { 'Content-Type': 'application/json' }); return res.end('{"run":"2026-12-03T20:00:00Z"}'); }
  if (req.url === '/api/interpreter' && req.method === 'POST') { let b = ''; req.on('data', (c) => (b += c)); return req.on('end', () => { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ got: b, type: req.headers['content-type'] })); }); }
  if (req.url === '/auth/v1/otp' && req.method === 'POST') { let b = ''; req.on('data', (c) => (b += c)); return req.on('end', () => { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ got: b, h: req.headers })); }); }
  if (req.url.startsWith('/auth/v1/verify')) { res.writeHead(303, { Location: 'https://site.example/map.html?code=abc123' }); return res.end('See Other'); }
  res.writeHead(404, { 'Content-Type': 'text/plain' }); res.end('absent');
});
await new Promise((ok) => srv.listen(0, '127.0.0.1', ok));
const BASE = `http://127.0.0.1:${srv.address().port}`;

// faux « desktop » : même interface que l'app Claude (exec, fs) sur ce poste
const HOME = await fs.mkdtemp(path.join(os.tmpdir(), 'aero-app-'));
// l'app Claude lance les commandes avec zsh (shell du Mac) : « =mot » y est lu comme une commande (panne du 16/12/2026)
const SHELL = await fs.access('/bin/zsh').then(() => '/bin/zsh', () => '/bin/sh');
const ex = (cmd) => new Promise((ok) => execCb(cmd, { shell: SHELL, timeout: 30000 }, (err, stdout, stderr) => ok({ stdout, stderr, code: err ? (err.code ?? 1) : 0, signal: null, truncated: false })));
const desk = {
  childProcess: { exec: ex },
  fs: {
    mkdir: (p, o) => fs.mkdir(p, o).then(() => {}), exists: (p) => fs.access(p).then(() => true, () => false), stat: (p) => fs.stat(p),
    readFile: async (p, enc) => (enc ? fs.readFile(p, enc) : new Uint8Array(await fs.readFile(p))), writeFile: (p, d, enc) => fs.writeFile(p, d, enc === 'base64' ? 'base64' : 'utf8'), rm: (p, o) => fs.rm(p, o),
  },
};

// le pont tourne dans un faux navigateur minimal
class Img {} Object.defineProperty(Img.prototype, 'src', { configurable: true, get() { return this._s; }, set(v) { this._s = v; } });
class A {} A.prototype.click = function () {};
class S {} Object.defineProperty(S.prototype, 'src', { configurable: true, get() { return this._s; }, set(v) { this._s = v; } });
const win = {
  console, Promise, Date, Math, JSON, Uint8Array, TextEncoder, URL, Blob, String, Number, Object, Array, Map, Error, TypeError, setTimeout, clearTimeout,
  location: { origin: 'https://artifact.example' }, HTMLImageElement: Img, HTMLAnchorElement: A, HTMLScriptElement: S, DOMException, TextDecoder,
  document: { getElementById: (id) => (/^site-/.test(id) ? { textContent: '[]' } : null), documentElement: {}, body: { append() {} }, head: { append() {} }, createElement: () => ({}), addEventListener() {}, querySelectorAll: () => [] },
  MutationObserver: class { observe() {} }, fetch: async () => { throw new Error('fetch natif non prévu dans ce test'); }, Response, Headers, btoa, open() {}, claude: undefined, AWW_APP_TEST: true,
};
win.window = win;
vm.runInContext(await fs.readFile(path.join(ROOT, 'claude-app/bridge.js'), 'utf8'), vm.createContext(win), { filename: 'bridge.js' });
const { target, curl } = win.AWW_APP;

// routage : tout fichier du site (adresse relative) lu sur le site publié, autres sites tels quels
assert.equal(target('data/live/metar.json'), 'https://cyprien64.github.io/aero-meteo-webcams-ouest/data/live/metar.json');
assert.equal(target('https://artifact.example/data/vac/LFBP.pdf'), 'https://cyprien64.github.io/aero-meteo-webcams-ouest/data/vac/LFBP.pdf');
assert.equal(target('lib/leaflet/leaflet.js'), 'https://cyprien64.github.io/aero-meteo-webcams-ouest/lib/leaflet/leaflet.js');
assert.equal(target('blob:https://x/1'), null); assert.equal(target('#carte'), null);
for (const lan of ['http://192.168.1.1/admin', 'http://127.0.0.1:631/', 'http://a@10.0.0.1/', '//localhost/x', 'http://[::1]/']) assert.equal(target(lan), null, `réseau local refusé : ${lan}`);
assert.equal(target('https://api.open-meteo.com/v1/forecast?a=1&b=2'), 'https://api.open-meteo.com/v1/forecast?a=1&b=2');

const T = curl(desk, HOME);
await fs.mkdir(path.join(HOME, 'Library/Caches/AeroMeteoSite/tiles'), { recursive: true });
await fs.mkdir(path.join(HOME, 'Library/Caches/AeroMeteoSite/tmp'), { recursive: true });
const j = await T({ url: `${BASE}/data/live/status.json` });
assert.equal(j.status, 200); assert.match(j.type, /json/); assert.equal(JSON.parse(Buffer.from(j.bytes).toString()).run, '2026-12-03T20:00:00Z');
// tuile au format IGN (« data.geopf.fr … GetTile », avec & et ' dans l'adresse) : téléchargée une fois, puis relue sur le disque
const tileUrl = `${BASE}/data.geopf.fr/wmts?SERVICE=WMTS&REQUEST=GetTile&LAYER=it's&TILEMATRIX=8`;
const t1 = await T({ url: tileUrl });
assert.equal(t1.status, 200); assert.deepEqual(Buffer.from(t1.bytes), PNG); assert.equal(tileHits, 1);
const t2 = await T({ url: tileUrl });
assert.deepEqual(Buffer.from(t2.bytes), PNG); assert.equal(tileHits, 1, 'tuile relue sur le disque, sans nouvelle requête');
// POST (requête OpenStreetMap / Overpass) : corps envoyé tel quel
const p = await T({ url: `${BASE}/api/interpreter`, method: 'POST', body: 'data=[out:json];node(1);out;' });
const pj = JSON.parse(Buffer.from(p.bytes).toString()); assert.equal(pj.got, 'data=[out:json];node(1);out;'); assert.match(pj.type, /x-www-form-urlencoded/);
// carnet en ligne (Supabase) : clé, jeton et type JSON transmis ; en-tête piégé (retour à la ligne) écarté
const o = await T({ url: `${BASE}/auth/v1/otp`, method: 'POST', body: '{"email":"a@b.test"}', headers: [['apikey', 'sb_publishable_test'], ['Authorization', 'Bearer jeton'], ['Content-Type', 'application/json;charset=UTF-8'], ['X-Piege', 'a\r\nX-Evil: 1']] });
const oj = JSON.parse(Buffer.from(o.bytes).toString());
assert.equal(oj.got, '{"email":"a@b.test"}'); assert.equal(oj.h.apikey, 'sb_publishable_test'); assert.equal(oj.h.authorization, 'Bearer jeton');
assert.match(oj.h['content-type'], /^application\/json/); assert.equal(oj.h['x-piege'], undefined); assert.equal(oj.h['x-evil'], undefined);
// lien de l'e-mail du carnet : suivi sans redirection, l'adresse de retour (avec le code) rendue au site
const v = await T({ url: `${BASE}/auth/v1/verify?token=pkce_x&type=magiclink`, redirect: 'manual' });
assert.equal(v.status, 303); assert.equal(v.location, 'https://site.example/map.html?code=abc123');
// 404 et réseau coupé
assert.equal((await T({ url: `${BASE}/rien` })).status, 404);
await assert.rejects(T({ url: 'http://127.0.0.1:9/' }), /Failed to fetch/);
// fetch du site -> transport : en-têtes (objet ou Headers, comme supabase-js) et redirection manuelle, adresse de retour lisible par le site
const seen = [];
win.AWW_APP.setTransport(async (req) => { seen.push(req); return { status: 303, type: 'text/html', bytes: new Uint8Array(), location: 'https://site.example/map.html?code=xyz' }; });
const fr = await win.fetch('https://p.supabase.co/auth/v1/verify?token=1', { redirect: 'manual', headers: new Headers({ apikey: 'k1' }) });
assert.equal(fr.status, 303); assert.equal(fr.headers.get('location'), 'https://site.example/map.html?code=xyz');
await win.fetch('https://p.supabase.co/rest/v1/flights', { method: 'post', headers: { Authorization: 'Bearer t', Prefer: 'return=representation' }, body: '[]' });
assert.equal(JSON.stringify(seen.map((s) => [s.method, s.headers, s.redirect || ''])), JSON.stringify([['GET', [['apikey', 'k1']], 'manual'], ['POST', [['authorization', 'Bearer t'], ['prefer', 'return=representation']], '']]));
// fichiers temporaires effacés (le cache des tuiles reste)
assert.deepEqual(await fs.readdir(path.join(HOME, 'Library/Caches/AeroMeteoSite/tmp')), []);
srv.close(); await fs.rm(HOME, { recursive: true, force: true });
console.log('OK : pont de l\'app Claude (routage, JSON, tuile et cache disque, POST, en-têtes du carnet, redirection manuelle, erreurs) vérifié avec curl.');
