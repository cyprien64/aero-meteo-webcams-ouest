// Test du connecteur sans réseau : données d'exemple (inventées) à la place du site. Usage : node connector/test.mjs
// LIVE=1 node connector/test.mjs : mêmes appels sur les vraies données du site publié (affichage seulement).
import assert from 'node:assert/strict';

const now = Date.now(), iso = (ms) => new Date(ms).toISOString();
const FIX = {
  'data/sources.js': `window.SOURCES = [];\nwindow.AERODROMES = [["LFBP","Pau Pyrénées",43.38,-0.4186,"616","m"],["LFBZ","Biarritz Pays Basque",43.4684,-1.5232,"245","m"]];\n`,
  'data/live/metar.json': { generated: iso(now), data: [{ icaoId: 'LFBP', lat: 43.38, lon: -0.42, reportTime: iso(now - 20 * 6e4), rawOb: 'METAR LFBP 031630Z 27005KT CAVOK 10/04 Q1030' },
    { icaoId: 'LFBY', lat: 43.69, lon: -1.07, reportTime: iso(now - 10 * 6e4), rawOb: 'METAR LFBY 031640Z 25004KT 9999 FEW030 11/05 Q1030' }] },
  'data/live/taf.json': { data: [{ icaoId: 'LFBP', rawTAF: 'TAF LFBP 031400Z 0315/0415 27008KT CAVOK' }] },
  'data/live/notam_ad.json': { generated: iso(now), ad: { LFBP: [{ ref: 'A0009/26', q: 'OBCE', from: iso(now - 9e8), to: 'PERM', e: 'GRUE PERMANENTE' }], LFBZ: [
    { ref: 'A0001/26', q: 'FAAH', from: iso(now - 864e5), to: iso(now + 864e5), e: 'AD HOURS OF SERVICE' },
    { ref: 'A0002/26', q: 'MRLC', from: iso(now - 864e5), to: iso(now + 864e5), e: 'RWY 09/27 CLSD', efr: 'PISTE 09/27 FERMEE' },
    { ref: 'A0003/26', q: 'OBCE', from: iso(now - 9e8), to: iso(now - 864e5), e: 'expiré' },
    { ref: 'A0004/26', q: 'FAXX', from: iso(now - 864e5), to: 'PERM', e: 'NOTAM PERMANENT' }] } },
  'data/live/sigmet.json': { data: [{ fir: 'LFBB', hz: 'TS', q: 'EMBD', base: null, top: 30000, from: now / 1000 - 3600, to: now / 1000 + 4 * 3600,
    polys: [[[43.2, -1.2], [43.7, -1.2], [43.7, -0.8], [43.2, -0.8]]], raw: 'LFBB SIGMET 3 VALID ... EMBD TS' }] },
  'data/live/escale.json': { cycle: '2026-11-26', data: { LFBZ: { escale: { qfu: ['088', '268'], freqs: ['TWR : 118.705'], fuel: ['100LL'], pay: ['carte bancaire'], none: false, tel_ad: ['05 00 00 00 00'] } } } },
  'data/live/status.json': { run: iso(now), files: { 'metar.json': { state: 'ok', last_ok: iso(now) } } },
};
const live = process.env.LIVE === '1';
if (!live) globalThis.fetch = async (u) => { const k = Object.keys(FIX).find((x) => String(u).endsWith(x)); return k ? new Response(typeof FIX[k] === 'string' ? FIX[k] : JSON.stringify(FIX[k])) : new Response('', { status: 404 }); };
const { default: worker, distNm, courseDeg, inPoly, aiCache, metarIds, metCache, metnoUa } = await import('./worker.js');

const call = async (body) => { const r = await worker.fetch(new Request('https://x/mcp', { method: 'POST', body: JSON.stringify(body), headers: { 'Content-Type': 'application/json' } })); return r.status === 202 ? null : r.json(); };
const tool = async (name, args = {}) => (await call({ jsonrpc: '2.0', id: 9, method: 'tools/call', params: { name, arguments: args } })).result;

if (live) {
  for (const [n, a] of [['metar_taf', { icao: ['LFBP', 'LFBZ'] }], ['sigmet'], ['aerodrome', { icao: 'LFBZ' }], ['route', { depart: 'LFBP', arrivee: 'LFBZ' }], ['fraicheur']]) console.log(`\n===== ${n}\n${(await tool(n, a)).content[0].text}`);
  process.exit(0);
}

// calculs : Pau -> Biarritz ≈ 49 NM, route ≈ 277° vraie
assert.ok(Math.abs(distNm([43.38, -0.4186], [43.4684, -1.5232]) - 48.6) < 1);
assert.ok(Math.abs(courseDeg([43.38, -0.4186], [43.4684, -1.5232]) - 276.5) < 2);
assert.ok(inPoly([43.5, -1], [[43.2, -1.2], [43.7, -1.2], [43.7, -0.8], [43.2, -0.8]]) && !inPoly([44, -1], [[43.2, -1.2], [43.7, -1.2], [43.7, -0.8]]));

// protocole
const init = await call({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '1' } } });
assert.equal(init.result.protocolVersion, '2025-06-18');
assert.ok(init.result.capabilities.tools);
assert.equal(await call({ jsonrpc: '2.0', method: 'notifications/initialized' }), null);
const list = await call({ jsonrpc: '2.0', id: 2, method: 'tools/list' });
assert.deepEqual(list.result.tools.map((t) => t.name), ['metar_taf', 'notam_aerodrome', 'sigmet', 'aerodrome', 'route', 'fraicheur']);
assert.equal((await call({ jsonrpc: '2.0', id: 3, method: 'nimporte' })).error.code, -32601);

// outils
const m = await tool('metar_taf', { icao: ['lfbp', 'LFBZ'] });
assert.match(m.content[0].text, /METAR \(20 min\) METAR LFBP/);
assert.match(m.content[0].text, /LFBZ :\n {2}METAR aucun pour LFBZ ; le plus proche, LFBY à 2\d NM \(10 min\)/, 'terrain sans METAR : station la plus proche (Dax, < 30 NM ; Pau à 48 NM écarté)');
const n = (await tool('notam_aerodrome', { icao: 'LFBZ' })).content[0].text;
assert.match(n, /3 NOTAM/); assert.match(n, /A0004\/26 du .* au PERM/, 'NOTAM permanent (to: PERM) conservé et affiché tel quel'); assert.ok(n.indexOf('⛔ A0002/26') < n.indexOf('A0001/26'), 'fermeture de piste en tête'); assert.match(n, /PISTE 09\/27 FERMEE/); assert.doesNotMatch(n, /A0003/);
const r = (await tool('route', { depart: 'LFBP', arrivee: 'LFBZ' })).content[0].text;
assert.match(r, /48 NM en direct, route vraie 27[67]°/); assert.match(r, /SIGMET sur la route directe : \n- LFBB : orages \(EMBD\)/);
assert.match((await tool('aerodrome', { icao: 'LFBZ' })).content[0].text, /Pistes \(QFU\) : 088 \/ 268[\s\S]*Fréquences : TWR : 118.705[\s\S]*VAC \(copie du cycle 2026-11-26\)/);
assert.equal((await tool('aerodrome', { icao: 'XX' })).isError, true);
assert.match((await tool('fraicheur')).content[0].text, /metar.json : ok/);

// assistant IA /explain (modèle simulé, aucun appel réseau)
let seen = null;
const aiOk = { AI: { run: async (model, inp) => { seen = inp; return { response: 'ligne\n'.repeat(12) }; } } };
const ex = async (body, env = aiOk, ip = '1.1.1.1') => { const r = await worker.fetch(new Request('https://x/explain', { method: 'POST', body: JSON.stringify(body), headers: { 'CF-Connecting-IP': ip } }), env); return { status: r.status, cors: r.headers.get('Access-Control-Allow-Origin'), ...(await r.json()) }; };
assert.equal((await worker.fetch(new Request('https://x/explain'), aiOk)).status, 200, 'sonde GET /explain');
for (const bad of ['../x', 'LFB', 'lfbp', 'LFB1']) { const r = await ex({ icao: bad }); assert.equal(r.status, 400, bad); assert.ok(r.error); }
const ok = await ex({ icao: 'LFBP' });
assert.equal(ok.status, 200); assert.equal(ok.text.split('\n').length, 8, '8 lignes au plus'); assert.equal(ok.cors, '*');
const sent = seen.messages.map((x) => x.content).join('\n');
assert.match(sent, /METAR LFBP 031630Z/); assert.match(sent, /A0009\/26 jusqu'à PERM : GRUE PERMANENTE/, 'NOTAM PERM transmis'); assert.match(sent, /donnée absente|TAF LFBP/);
assert.match(seen.messages[0].content, /UNIQUEMENT les données fournies[\s\S]*donnée absente[\s\S]*carburant[\s\S]*METAR ancien/);
assert.match(sent, /^Heure actuelle : \d{4}-\d\d-\d\dT\d\d:\d\dZ\./m, 'heure actuelle transmise (METAR périmé repérable)');
let runs = 0; const aiCount2 = { AI: { run: async () => { runs++; return { response: 'expliqué' }; } } };
aiCache.clear(); const c1 = await ex({ icao: 'LFBP' }, aiCount2, '5.5.5.5'), c2 = await ex({ icao: 'LFBP' }, aiCount2, '6.6.6.6');
assert.equal(runs, 1, 'même terrain, mêmes messages : une seule question au modèle'); assert.equal(c2.text, c1.text); assert.equal(c2.cached, 'memoire');
const none = await ex({ icao: 'ZZZZ' }, aiCount2, '5.5.5.5'); assert.equal(none.status, 404); assert.match(none.error, /Aucun METAR/); assert.equal(runs, 1, 'terrain sans données : modèle non appelé');
aiCache.clear(); const quota = await ex({ icao: 'LFBP' }, { AI: { run: async () => { throw new Error('3036: You have used up your daily free allocation of 10,000 neurons.'); } } }, '7.7.7.7');
assert.equal(quota.status, 429); assert.match(quota.error, /Quota gratuit d'IA du jour atteint[\s\S]*minuit UTC/); assert.doesNotMatch(quota.error, /3036|neurons/);
for (let i = 0; i < 20; i++) { aiCache.clear(); assert.equal((await ex({ icao: 'LFBZ' }, aiOk, '9.9.9.9')).status, 200); }
assert.equal((await ex({ icao: 'LFBZ' }, aiOk, '9.9.9.9')).status, 200, 'réponse du cache : ne compte pas');
aiCache.clear(); const lim = await ex({ icao: 'LFBZ' }, aiOk, '9.9.9.9'); assert.equal(lim.status, 429); assert.match(lim.error, /20 questions/);
aiCache.clear(); const ko = await ex({ icao: 'LFBP' }, { AI: { run: async () => { throw new Error('5016 secret interne'); } } }, '2.2.2.2');
assert.equal(ko.status, 503); assert.doesNotMatch(ko.error, /5016|secret/); assert.match(ko.error, /indisponible/);
assert.equal((await ex({ icao: 'LFBP' }, {}, '3.3.3.3')).status, 503, 'liaison AI absente');
aiCache.clear(); assert.equal((await ex({ icao: 'LFBP' }, { AI: { run: async () => ({ choices: [{ message: { content: 'format OpenAI' } }] }) } }, '4.4.4.4')).text, 'format OpenAI', 'réponse au format OpenAI');
assert.equal((await call({ jsonrpc: '2.0', id: 5, method: 'initialize', params: null })).result.protocolVersion, '2025-11-25', 'params: null accepté');
assert.equal((await tool('aerodrome', null)).isError, true, 'arguments: null : erreur propre');
const big = await worker.fetch(new Request('https://x/mcp', { method: 'POST', body: JSON.stringify(Array.from({ length: 11 }, (_, i) => ({ jsonrpc: '2.0', id: i, method: 'ping' }))) }));
assert.equal(big.status, 400, 'lot de plus de 10 requêtes refusé');
// relais METAR /metar (met.no simulé : aucun appel réseau, même avec LIVE=1)
{
  const realFetch = globalThis.fetch, seen = []; let down = false;
  globalThis.fetch = async (u, init) => { seen.push({ u: String(u), ua: init && init.headers && init.headers['User-Agent'] });
    if (down) return new Response('', { status: 503 });
    return new Response(/metar\.txt/.test(String(u)) ? 'LFBP 211200Z 24010KT CAVOK 12/05 Q1020=' : 'TAF LFBP 211100Z 2112/2212 24010KT CAVOK='); };
  const get = async (q) => { const r = await worker.fetch(new Request(`https://x/metar?ids=${q}`)); return { status: r.status, d: await r.json(), cors: r.headers.get('Access-Control-Allow-Origin') }; };
  assert.deepEqual(metarIds('lfbz, LFBP,LFBP'), ['LFBP', 'LFBZ'], 'codes triés, sans doublon');
  assert.equal(metarIds('LFBP,EGLL'), null, 'code hors France / Espagne refusé');
  assert.equal(metarIds('LFBP,LF%2F'), null, 'code mal formé refusé');
  assert.equal((await get('LFBP,KJFK')).status, 400, '/metar : code refusé -> 400');
  assert.equal((await get('')).status, 400, '/metar sans code -> 400');
  metCache.clear(); seen.length = 0;
  const a = await get('LFBZ,LFBP');
  assert.equal(a.status, 200); assert.equal(a.cors, '*', 'CORS ouvert');
  assert.match(a.d.metar, /^LFBP 211200Z/); assert.match(a.d.taf, /^TAF LFBP/);
  assert.equal(seen.length, 2, 'un appel METAR et un appel TAF');
  assert.ok(seen.every((x) => x.ua === metnoUa() && /github\.com/.test(x.ua)), 'User-Agent identifié envoyé à met.no');
  assert.ok(seen.every((x) => x.u.includes('icao=LFBP,LFBZ')), 'codes triés dans la requête');
  const b = await get('LFBP,LFBZ');
  assert.equal(seen.length, 2, 'même liste dans un autre ordre : réponse gardée, pas de nouvel appel'); assert.equal(b.d.cached, true);
  metCache.clear(); seen.length = 0; let tafDown = true;
  const f0 = globalThis.fetch; globalThis.fetch = async (u, init) => (tafDown && /taf\.txt/.test(String(u)) ? new Response('', { status: 503 }) : f0(u, init));
  const t1 = await get('LFBP');
  assert.equal(t1.status, 200); assert.equal(t1.d.taf, '', 'TAF en panne : METAR seuls');
  await get('LFBP'); assert.equal(seen.filter((x) => /metar\.txt/.test(x.u)).length, 1, 'TAF en panne : réponse gardée quand même (1 min)');
  globalThis.fetch = f0; tafDown = false;
  metCache.clear();
  const ip = (n) => worker.fetch(new Request(`https://x/metar?ids=LF${String.fromCharCode(65 + (n % 26))}${String.fromCharCode(65 + Math.floor(n / 26))}`, { headers: { 'CF-Connecting-IP': '9.9.9.9' } }));
  const codes = []; for (let n = 0; n < 61; n++) codes.push((await ip(n)).status);
  assert.equal(codes.filter((x) => x === 200).length, 60); assert.equal(codes[60], 429, 'plus de 60 appels à met.no par heure et par IP -> 429');
  metCache.clear(); down = true;
  const c = await get('LFBP');
  assert.equal(c.status, 502, 'met.no en panne -> 502'); assert.ok(c.d.error);
  assert.equal(metCache.size, 0, 'panne : rien gardé');
  down = false; assert.equal((await get('LFBP')).status, 200, 'met.no revenu : relais rétabli');
  metCache.clear(); const f1 = globalThis.fetch; globalThis.fetch = async (u) => new Response(/metar\.txt/.test(String(u)) ? '' : 'TAF LFBP');
  const e = await get('LFBP'); globalThis.fetch = f1;
  assert.equal(e.status, 502, 'METAR vide -> 502 (pas « aucun METAR »)'); assert.equal(metCache.size, 0, 'METAR vide : rien gardé');
  assert.equal((await worker.fetch(new Request('https://x/metar?ids=LFBP', { method: 'POST' }))).status, 400, 'POST /metar : pas le relais (JSON-RPC)');
  globalThis.fetch = realFetch;
}
// surveillance d'un vol (/veille) : KV et push simulés, aucune requête extérieure
{
  const { lireDemande, nouveautes, jeton, passage } = await import('./veille.js');
  const T0 = Date.UTC(2026, 11, 26, 8), dep = T0 + 5 * 36e5, ep = 'https://web.push.apple.com/abc', bon = { endpoint: ep, dep: new Date(dep).toISOString(), ids: ['LFBP', 'LFBZ'] };
  assert.ok(lireDemande(bon, T0)); assert.equal(lireDemande({ ...bon, endpoint: 'https://exemple.fr/web.push.apple.com/' }, T0), null, 'adresse inconnue refusée');
  assert.equal(lireDemande({ ...bon, endpoint: 'https://evil-push.apple.com.exemple.fr/' }, T0), null); assert.equal(lireDemande({ ...bon, dep: new Date(T0 + 49 * 36e5).toISOString() }, T0), null, 'plus de 48 h');
  assert.equal(lireDemande({ ...bon, ids: ['<b>'] }, T0), null); assert.equal(lireDemande(null, T0), null);
  const v = { dep, ids: ['LFBZ'], vu: { LFBZ: { taf: 'A', notam: ['X1'] } } }, p = (taf, notam) => ({ LFBZ: { taf, notam } });
  assert.deepEqual(nouveautes(v, p('A', ['X1']), [0], T0).out, []); assert.equal(nouveautes(v, p('B', ['X1', 'X2']), [0], T0).out.length, 2, 'TAF et NOTAM nouveaux');
  assert.deepEqual(nouveautes({ ...v, dep: T0 + 20 * 36e5 }, p('B', ['X1']), [0], T0).out, [], 'TAF ignoré plus de 12 h avant'); assert.deepEqual(nouveautes(v, p('', null), [0], T0).out, [], 'donnée absente : pas une nouveauté');
  assert.match(nouveautes(v, p('A', ['X1']), [4 * 36e5], T0).out[0], /plus à jour/); assert.match(nouveautes(v, p('A', ['X1']), [NaN], T0).out[0], /plus à jour/); assert.deepEqual(nouveautes({ ...v, arret: true }, p('A', ['X1']), [4 * 36e5], T0).out, [], 'arrêt dit une seule fois');
  const M = new Map(), env = { VEILLE: { get: async (k, t) => (M.has(k) ? (t === 'json' ? JSON.parse(M.get(k)) : M.get(k)) : null), put: async (k, x) => { M.set(k, x); }, delete: async (k) => { M.delete(k); }, list: async ({ prefix }) => ({ keys: [...M.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name })) }) } };
  const realFetch = globalThis.fetch, push = []; let refs = ['X1'], code = 201, panne = false, METAR = [], SIG = []; const now = Date.now();
  globalThis.fetch = async (u, init) => { u = String(u); if (u.startsWith(ep)) { push.push(init.headers); return new Response(null, { status: code }); } if (panne) throw new Error('site injoignable');
    if (/(metar|sigmet)\.json/.test(u)) return Response.json({ generated: new Date(now).toISOString(), data: /metar/.test(u) ? METAR : SIG });
    return Response.json(/taf\.json/.test(u) ? { generated: new Date(now).toISOString(), data: [{ icaoId: 'LFBZ', rawTAF: 'TAF LFBZ' }] } : { generated: new Date(now).toISOString(), ok: ['LFBZ', 'LFBP'], ad: { LFBZ: refs.map((ref) => ({ ref })) } }); };
  const q = (quoi, o) => worker.fetch(new Request(`https://x/veille${quoi}`, o ? { method: 'POST', body: JSON.stringify(o) } : {}), env), vol = { endpoint: ep, dep: new Date(now + 5 * 36e5).toISOString(), ids: ['LFBP', 'LFBZ'] };
  assert.equal((await worker.fetch(new Request('https://x/veille/cle'), { VEILLE: {}, LIMITE: { limit: async () => ({ success: false }) } })).status, 429, 'veille : trop de demandes'); assert.equal((await worker.fetch(new Request('https://x/veille/cle'), {})).status, 503, 'sans stockage : 503'); assert.equal((await q('/cle')).status, 503, 'clé pas encore créée');
  await worker.scheduled({}, env); const c = await (await q('/cle')).json(); assert.equal(Buffer.from(c.cle, 'base64url').length, 65, 'clé publique P-256');
  assert.equal((await q('', { ...vol, endpoint: 'https://exemple.fr/' })).status, 400); { const r = await q('', vol); assert.equal(r.status, 200); assert.deepEqual((await r.json()).sans, []); } assert.deepEqual((await (await q('', { ...vol, ids: ['LFBZ', 'LFXX'] })).json()).sans, ['LFXX'], 'terrain sans NOTAM collectés : dit'); await q('', vol);
  assert.equal(await passage(env, 'https://s', now), 0, 'rien de neuf : pas de push'); refs = ['X1', 'X2']; code = 500; assert.equal(await passage(env, 'https://s', now), 0); code = 201;
  assert.equal(await passage(env, 'https://s', now), 1, 'push refusé : nouvel essai au passage suivant'); assert.equal(await passage(env, 'https://s', now), 0, 'un seul push par nouveauté');
  assert.match((await (await q('/lire', vol)).json()).msg, /nouveau NOTAM à LFBZ \(X2\)/); assert.match(push[0].Authorization, /^vapid t=[\w-]+\.[\w-]+\.[\w-]+, k=/);
  const k = JSON.parse(M.get('vapid')), j = await jeton(ep, k, 'https://s'), [h, b, s] = j.split('.'), pub = await crypto.subtle.importKey('raw', Buffer.from(k.pub, 'base64url'), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
  assert.ok(await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, pub, Buffer.from(s, 'base64url'), new TextEncoder().encode(`${h}.${b}`)), 'signature VAPID valable'); assert.equal(JSON.parse(Buffer.from(b, 'base64url')).aud, 'https://web.push.apple.com');
  panne = true; assert.equal(await passage(env, 'https://s', now), 1, 'site en panne : dit une fois'); assert.equal(await passage(env, 'https://s', now), 0); panne = false;
  refs = ['X1', 'X2', 'X3']; code = 410; await passage(env, 'https://s', now); assert.equal((await q('/lire', vol)).status, 404, 'notification retirée du téléphone : vol oublié');
  // METAR sous les minimums, SIGMET sur la route, point du matin : un seul message chacun, seulement dans la durée choisie
  code = 201; refs = ['X1']; const pts = [[43.38, -.42], [43.47, -1.52]], met = (s) => [{ icaoId: 'LFBP', obsTime: now / 1e3 - 600, rawOb: `METAR LFBP 270600Z ${s} 07/04 Q1032` }]; METAR = met('24010KT 9999 SCT040');
  await q('', { ...vol, pts, avance: 6, mins: { ceil: 3000 } }); assert.equal(await passage(env, 'https://s', now), 0, 'METAR bon : rien'); METAR = met('24010KT 9999 BKN025'); assert.equal(await passage(env, 'https://s', now), 1); assert.match((await (await q('/lire', vol)).json()).msg, /METAR LFBP : plafond 2500 ft/); assert.equal(await passage(env, 'https://s', now), 0, 'dit une seule fois');
  SIG = [{ fir: 'LFBB', hz: 'TS', from: now / 1e3, to: now / 1e3 + 6 * 3600, base: null, polys: [[[43, -1.2], [44, -1.2], [44, -.8], [43, -.8]]], raw: 'LFBB SIGMET T01 VALID' }]; assert.equal(await passage(env, 'https://s', now), 1); assert.match((await (await q('/lire', vol)).json()).msg, /SIGMET LFBB orages/); assert.equal(await passage(env, 'https://s', now), 0);
  await q('', { ...vol, dep: new Date(now + 20 * 36e5).toISOString(), pts, avance: 6 }); assert.equal(await passage(env, 'https://s', now), 0, 'plus de 6 h avant : pas encore'); await q('', { ...vol, dep: new Date(now + 20 * 36e5).toISOString(), pts, avance: 24, mins: { ceil: 3000 } }); assert.equal(await passage(env, 'https://s', now), 1, 'réglé sur 24 h'); METAR = SIG = [];
  // relecture de la v116 : ce qui ne doit plus être avalé
  { const lire = async () => (await q('/lire', vol)).json(), p = (t = now) => passage(env, 'https://s', t), loin = { ...vol, dep: new Date(now + 20 * 36e5).toISOString() };
    await q('/stop', vol); await q('', { ...vol, pts }); METAR = met('24010KT 7000 SCT040'); assert.equal(await p(), 1); METAR = met('24010KT 0700 +TSRA OVC008CB'); assert.equal(await p(), 1, 'METAR qui s\'aggrave : redit'); assert.match((await lire()).msg, /orage, visibilité 700 m, plafond 800 ft/); METAR = met('24010KT 5000 OVC030'); assert.equal(await p(), 0, 'mieux : rien'); METAR = [];
    refs = ['X1', 'X9']; await q('', { ...vol, pts, avance: 12 }); assert.equal(await p(), 1, 'NOTAM paru juste avant un changement de réglage'); assert.match((await lire()).msg, /X9/);
    refs = ['X1']; await q('', { ...loin, pts }); M.set([...M.keys()].find((x) => x.startsWith('v:')), JSON.stringify({ ...JSON.parse(M.get([...M.keys()].find((x) => x.startsWith('v:')))), vu: { LFBP: { taf: '', notam: [] }, LFBZ: { taf: 'ANCIEN', notam: [] } } }));
    assert.equal(await p(), 1, 'NOTAM dit à 20 h'); assert.equal(await p(now + 9 * 36e5), 1); assert.match((await lire()).msg, /nouveau TAF LFBZ/, 'TAF changé plus de 12 h avant : dit à 12 h');
    const { l, texte } = await lire(); assert.ok(l.length > 1 && l.every((x, i) => x.s === 'vol' && (!i || x.t > l[i - 1].t)) && texte === l[l.length - 1].x, 'les messages précédents restent lisibles');
    for (let i = 0; i < 16; i++) M.set(`v:x${i}`, '{}'); assert.equal((await q('', { ...vol, endpoint: `${ep}2` })).status, 429, '17e vol : refusé, pas accepté en silence'); for (let i = 0; i < 16; i++) M.delete(`v:x${i}`); refs = ['X1']; }
  await q('', vol); assert.equal((await q('/stop', vol)).status, 200); assert.equal([...M.keys()].filter((x) => x.startsWith('v:')).length, 0, 'arrêt : rien gardé');
  globalThis.fetch = realFetch;
}
// suivi d'un vol par un proche (/suivi) : le serveur garde un message chiffré qu'il ne lit pas ; seul le jeton du pilote peut écrire ou effacer
{
  const { adresse } = await import('./suivi.js'), M = new Map(), env = { VEILLE: { get: async (k) => (M.has(k) ? JSON.parse(M.get(k)[0]) : null), put: async (k, x, o) => { M.set(k, [x, o.expirationTtl]); }, delete: async (k) => { M.delete(k); } } };
  const jeton = 'J'.repeat(43), d = 'x'.repeat(60), q = async (quoi, o, e = env, ip = '1') => { const r = await worker.fetch(new Request(`https://x/suivi${quoi}`, o ? { method: 'POST', body: JSON.stringify(o), headers: { 'CF-Connecting-IP': ip } } : {}), e); return [r.status, await r.json()]; };
  assert.equal((await q('', { jeton, d }, {}))[0], 503, 'sans stockage : 503'); const [s, r] = await q('', { jeton, d }); assert.equal(s, 200); assert.equal(r.id, await adresse(jeton)); assert.ok(!r.id.includes('J'.repeat(5)) && r.id.length === 22);
  assert.deepEqual(await q(`/${r.id}`), [200, { d }]); assert.equal(M.get(`s:${r.id}`)[1], 6 * 3600); await q('', { jeton, d, fin: true }); assert.equal(M.get(`s:${r.id}`)[1], 2 * 3600, 'effacé 2 h après la fin');
  for (const x of [{ jeton: 'court', d }, { jeton, d: 'trop court' }, { jeton, d: 'x'.repeat(6001) }, { jeton, d: '<script>'.repeat(9) }, { d }, null].map((o) => q('', o || { a: 1 }))) assert.equal((await x)[0], 400);
  assert.equal((await q('/vapid'))[0], 404); assert.equal((await q('/v:abcdefghijklmnopqrst'))[0], 404, 'pas d\'accès aux autres données'); assert.equal((await q('/stop', { jeton: 'K'.repeat(43) }))[0], 200); assert.equal(M.size, 1, 'un autre jeton n\'efface rien');
  assert.equal((await q('/stop', { jeton }))[0], 200); assert.equal(M.size, 0); let refus = 0; for (let i = 0; i < 70; i++) if ((await q('', { jeton, d }, env, '2'))[0] === 429) refus++; assert.equal(refus, 10, '60 envois par heure au plus');
}
// boîte partagée (/boite) : SQLite de Node à la place de Durable Objects ; messages chiffrés, limites, conflit entre deux appareils, effacement
{
  const { Boite, empreinte } = await import('./boite.js'), { DatabaseSync } = await import('node:sqlite'), objets = new Map(); let refuse = false;
  const objet = (nom) => { if (!objets.has(nom)) { const db = new DatabaseSync(':memory:'), s = { reveil: null, getAlarm: async () => s.reveil, setAlarm: async (t) => { s.reveil = t; }, deleteAlarm: async () => { s.reveil = null; }, sql: { exec: (q, ...v) => { const r = db.prepare(q), l = /^SELECT/.test(q) ? r.all(...v) : (r.run(...v), []); return { toArray: () => l }; } } }, b = new Boite({ storage: s }); objets.set(nom, { b, s }); } return objets.get(nom); };
  const env = { BOITE: { idFromName: (n) => n, get: (n) => ({ fetch: (u, i) => objet(n).b.fetch(new Request(u, i)) }) }, LIMITE: { limit: async () => ({ success: !refuse }) } };
  const S = 's'.repeat(43), A = 'a'.repeat(43), B = 'b'.repeat(43), d = 'x'.repeat(60), q = async (quoi, o, e = env) => { const r = await worker.fetch(new Request(`https://x/boite${quoi}`, o ? { method: 'POST', body: JSON.stringify(o) } : {}), e); return [r.status, await r.json()]; };
  assert.equal((await q('', { secret: S, jeton: A, d, vie: 3600 }, {}))[0], 503, 'pas installé'); const [s1, r1] = await q('', { secret: S, jeton: A, d, vie: 3600 }); assert.equal(s1, 200); assert.equal(r1.id, await empreinte(`boite:${S}`)); assert.ok(!JSON.stringify(r1).includes(S));
  await q('', { secret: S, jeton: B, d: 'y'.repeat(60), vie: 7200 }); let l = (await q(`/${r1.id}`))[1].l; assert.deepEqual(l.map((x) => x.d[0]), ['x', 'y']); assert.equal(l[0].a, r1.a);
  assert.deepEqual((await q(`/${'z'.repeat(22)}`))[1].l, [], 'autre adresse : rien'); assert.equal((await q('/vapid'))[0], 404);
  assert.equal((await q('', { secret: S, jeton: A, d, vie: 3600, si: 0 }))[0], 409, 'modifié ailleurs : rien écrasé'); const [s2, r2] = await q('', { secret: S, jeton: A, d: 'w'.repeat(60), vie: 3600, si: r1.t }); assert.equal(s2, 200); assert.ok(r2.t > r1.t);
  for (const o of [{ secret: 'court', jeton: A, d, vie: 3600 }, { secret: S, d, vie: 3600 }, { secret: S, jeton: A, d: '<b>'.repeat(20), vie: 3600 }, { secret: S, jeton: A, d, vie: 5 }, { secret: S, jeton: A, d, vie: 1e9 }, { secret: S, jeton: A, d }]) assert.equal((await q('', o))[0], 400);
  assert.equal((await q('', { secret: S, jeton: A, d: 'x'.repeat(1.3e6), vie: 3600 }))[0], 413, 'trop gros'); for (let i = 0; i < 38; i++) await q('', { secret: S, jeton: String(i).padStart(43, '0'), d, vie: 3600 }); assert.equal((await q('', { secret: S, jeton: 'c'.repeat(43), d, vie: 3600 }))[0], 409, 'boîte pleine');
  await q('/retire', { secret: S, jeton: B }); l = (await q(`/${r1.id}`))[1].l; assert.equal(l.length, 39); assert.ok(!l.some((x) => x.d[0] === 'y'), 'message retiré');
  const o = objet(r1.id), vrai = Date.now; assert.ok(o.s.reveil > vrai()); Date.now = () => vrai() + 2 * 36e5; assert.deepEqual((await q(`/${r1.id}`))[1].l, [], 'terminé : plus lu'); await o.b.alarm(); assert.equal(o.b.lis(0).length, 0, 'terminé : effacé'); Date.now = vrai;
  await q('', { secret: S, jeton: A, d, vie: 3600 }); await q('/vide', { secret: S }); assert.equal(o.b.lis(0).length, 0); assert.equal(o.s.reveil, null); refuse = true; assert.equal((await q(`/${r1.id}`))[0], 429); refuse = false;
  // le suivi d'un proche passe par la même boîte, avec la même réponse qu'avant
  const suit = async (quoi, x) => { const r = await worker.fetch(new Request(`https://x/suivi${quoi}`, x ? { method: 'POST', body: JSON.stringify(x) } : {}), env); return [r.status, await r.json()]; }, [, v] = await suit('', { jeton: A, d }); assert.equal(v.ok, true);
  assert.deepEqual(await suit(`/${v.id}`), [200, { d }]); assert.deepEqual((await q(`/${v.id}`))[1].l, [], 'un suivi ne se lit pas comme une boîte'); await suit('/stop', { jeton: A }); assert.equal((await suit(`/${v.id}`))[0], 404);
}
// alertes d'un vol (alertes.js) et état des services (etat.js) : calcul seul
{
  const { reglages, lisMetar, sous, pres, sigmets, matin } = await import('./alertes.js'), { suite, passageEtat, prevenir } = await import('./etat.js'), H = 36e5, now = Date.UTC(2026, 11, 28, 6, 11), M0 = { ceil: null, vis: null, wind: null };
  const m = (s, age = 10) => ({ icaoId: 'LFBP', obsTime: now / 1e3 - age * 60, rawOb: `METAR LFBP 280600Z ${s} 07/04 Q1032` }), S = (s, x = {}) => sous(lisMetar(m(s), now), { ...M0, ...x });
  for (const [s, x, n] of [['27003KT 210V320 9999 4200NW NSC', { vis: 10 }, 0], ['24010KT CAVOK', {}, 0], ['24010KT 4000 BR BKN008', {}, 2], ['24010KT 9999 BKN025', {}, 0], ['24010KT 9999 BKN025', { ceil: 3000 }, 1], ['24010G28KT 9999 FEW040', {}, 1], ['24018KT 9999 FEW040', { wind: 15 }, 1], ['VRB02KT 9999 TSRA SCT030CB', {}, 1], ['24010KT 0800 R27/1200 FG VV002', {}, 2]]) assert.equal(S(s, x).length, n, `${s} ${JSON.stringify(S(s, x))}`);
  assert.equal(lisMetar(m('24010KT CAVOK', 100), now), null, 'METAR de plus de 90 min'); assert.equal(lisMetar(undefined, now), null); assert.match(S('24010KT 4000 BR')[0], /4000 m/);
  const ids = ['LFBP', 'LFBZ'], pts = [[43.38, -.42], [43.47, -1.52]]; assert.deepEqual(reglages({ avance: 99, matin: 30, pts: [[1, 2]] }, ids), { etapes: [[0, 0], [0, 1]], avance: 6, matin: null, mins: M0, pts: null }); assert.equal(reglages({ avance: 24, matin: 7, pts }, ids).pts, pts);
  const carre = (y, x, d = .1) => [[y - d, x - d], [y + d, x - d], [y + d, x + d], [y - d, x + d]]; assert.ok(pres(pts, carre(43.42, -1)), 'petite zone au milieu de la route'); assert.ok(pres(pts, carre(43, -1, 5)), 'route dedans'); assert.ok(pres(pts, carre(43.8, -1))); assert.ok(!pres(pts, carre(45, -1)), 'loin');
  const v = { ids, pts, etapes: [[0, 1]], dep: now + 3 * H, matin: 7, mins: M0 }, s = (o) => ({ fir: 'LFBB', hz: 'TURB', from: now / 1e3, to: now / 1e3 + 4 * 3600, base: null, polys: [carre(43.42, -1)], raw: 'LFBB SIGMET U04 VALID', ...o }), n = (o) => sigmets(v, [s(o)]).length;
  assert.deepEqual([n({}), n({ base: 17000 }), n({ to: now / 1e3 + 3600 }), n({ from: now / 1e3 + 8 * 3600 }), n({ polys: [] }), n({ polys: [], fir: 'LECB' })], [1, 0, 0, 0, 1, 0]); assert.match(sigmets(v, [s({ polys: [] })])[0].t, /zone à lire/); assert.equal(sigmets(v, [s({})])[0].k, 'LFBB U04');
  const t = matin(v, [m('24010KT CAVOK')], [s({})], now); assert.match(t, /LFBP rien sous tes minimums ; LFBZ sans METAR récent\. SIGMET LFBB turbulence/); assert.equal(matin({ ...v, matin: 8 }, [], [], now), '', 'il est 7 h à Paris'); assert.equal(matin({ ...v, fait: 1 }, [], [], now), ''); assert.equal(matin({ ...v, dep: now + 24 * H }, [], [], now), '', 'veille du vol'); { const w = { ...v, ids: ['LFBP', 'LFBD', 'LFMT'], pts: [[43.38, -.42], [44.83, -.71], [43.58, 3.96]], etapes: [[0, 1], [1, 2], [2, 0]] }, foix = [s({ polys: [carre(42.97, 1.6)] })]; assert.equal(sigmets(w, foix).length, 1, 'SIGMET près de l\'étape du retour'); assert.equal(sigmets({ ...w, etapes: [[0, 1], [1, 2]] }, foix).length, 0); assert.match(matin(v, [m('24010KT 9999 BKN///')], [], now, true), /LFBP METAR incomplet.*lis-les sur SOFIA/); }
  assert.match(matin(v, null, null, now), /SIGMET non lus/);
  const L = (ok) => [{ k: 'metar', ok, d: 'HTTP 503' }], a = suite({}, L(false)), b = suite(a.n, L(false)), c = suite(b.n, L(false)), d = suite(c.n, L(true)); assert.deepEqual([a.out.length, b.out.length, c.out.length, d.out.length], [0, 1, 0, 1], 'panne dite au deuxième passage, une fois, puis le retour'); assert.deepEqual(d.n, {});
  const K = new Map(), env = { VEILLE: { get: async (k) => (K.has(k) ? JSON.parse(K.get(k)) : null), put: async (k, x) => { K.set(k, x); }, delete: async (k) => { K.delete(k); }, list: async ({ prefix }) => ({ keys: [...K.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name })) }) } }, vrai = globalThis.fetch, dits = []; globalThis.fetch = async () => new Response('', { status: 503 });
  assert.equal(await passageEtat(env, 'https://s', async () => 'ok', now), 0, 'personne à prévenir : aucun appel'); for (const x of ['a', 'b', 'c']) assert.equal((await prevenir(env, x, 'https://web.push.apple.com/x'))[0], 200); assert.equal((await prevenir(env, 'd', 'x'))[0], 429); await prevenir(env, 'c', '', true);
  for (let i = 0; i < 3; i++) await passageEtat(env, 'https://s', async (e, x) => { dits.push(x); return 'ok'; }, now); assert.equal(dits.length, 2, 'une fois par appareil'); assert.match(dits[0], /Panne : données du site/); globalThis.fetch = vrai;
}
// alerte « volable » : heures bonnes, minimums, donnée absente ou vieille, un seul message par changement
{
  const { lireAlerte, bonne, cherche, texte } = await import('./volable.js'), H = 36e5, T0 = Date.UTC(2026, 11, 28), now = T0 + 6 * H, M = { ceil: null, vis: null, wind: null };
  const p = (o = {}, n = 72) => ({ g: new Date(now - H).toISOString(), s: '2026-12-28T00:00', ...Object.fromEntries(Object.entries({ vis: 200, bas: 10, base: 40, raf: 10, vent: 5, pluie: 0, code: 1, ...o }).map(([k, v]) => [k, Array.isArray(v) ? v : Array(n).fill(v)])) });
  for (const [o, m, r] of [[{}, {}, true], [{ vis: 70 }, {}, false], [{ vis: 90 }, { vis: 10 }, false], [{ bas: 60, base: 15 }, {}, false], [{ bas: 60, base: 25 }, {}, true], [{ bas: 60, base: 25 }, { ceil: 3000 }, false], [{ bas: 60, base: null }, {}, null], [{ vis: null }, {}, null], [{ vis: null, raf: 30 }, {}, false], [{ raf: 20 }, { wind: 15 }, false], [{ pluie: 1.2 }, {}, false], [{ code: 95 }, {}, false], [{ bas: null }, {}, null]]) assert.equal(bonne(p(o), 0, { ...M, ...m }), r, JSON.stringify([o, m]));
  const v = lireAlerte({ ids: ['LFBP', 'LFBZ'], de: T0 + 9 * H, a: T0 + 18 * H, duree: 3, mins: { ceil: '1500', vis: '' } }, now); assert.deepEqual(v.mins, { ceil: 1500, vis: null, wind: null });
  for (const x of [{ ids: ['LEBL'] }, { ids: [] }, { ids: ['LFBP', 'LFBZ', 'LFBT', 'LFBO'] }, { a: now - 1 }, { a: T0 + 400 * H }, { duree: 0 }, { duree: 12 }, { de: 'x' }]) assert.equal(lireAlerte({ ...v, ...x }, now), null, JSON.stringify(x));
  const vis = Array(72).fill(200); vis[13] = 30; assert.deepEqual(cherche(v, { LFBP: p(), LFBZ: p({ vis }) }, now), { etat: 'oui', de: T0 + 9 * H, a: T0 + 13 * H }, 'plus longue suite aux deux terrains'); assert.equal(cherche({ ...v, duree: 5 }, { LFBP: p(), LFBZ: p({ vis }) }, now).etat, 'non');
  assert.equal(cherche(v, { LFBP: p() }, now).etat, 'attente', 'terrain sans prévision : jamais favorable'); assert.equal(cherche(v, { LFBP: p(), LFBZ: p({}, 8) }, now).etat, 'attente', 'jour pas encore prévu'); assert.equal(cherche(v, { LFBP: p(), LFBZ: { ...p(), g: new Date(now - 13 * H).toISOString() } }, now).etat, 'attente', 'prévision trop vieille');
  assert.match(texte(v, { etat: 'oui', de: T0 + 9 * H, a: T0 + 13 * H }), /favorable lundi 28 décembre, de 10 h à 14 h/); assert.equal(texte({ ...v, etat: 'oui' }, { etat: 'attente' }), ''); assert.match(texte({ ...v, etat: 'oui' }, { etat: 'non' }), /n'est plus favorable/);
  const K = new Map(), env = { VEILLE: { get: async (k) => (K.has(k) ? JSON.parse(K.get(k)) : null), put: async (k, x) => { K.set(k, x); }, delete: async (k) => { K.delete(k); }, list: async ({ prefix }) => ({ keys: [...K.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name })) }) } }, vrai = globalThis.fetch, ep = 'https://web.push.apple.com/abc', { passageAlertes } = await import('./veille.js');
  let bon = true, push = 0; const t1 = Date.now(), jour = Math.ceil(t1 / H) * H, q = async (quoi, o) => { const r = await worker.fetch(new Request(`https://x/veille${quoi}`, { method: 'POST', body: JSON.stringify(o) }), env); return [r.status, await r.json()]; };
  globalThis.fetch = async (u) => { if (String(u).startsWith(ep)) { push++; return new Response(null, { status: 201 }); } return Response.json({ ...p({ vis: bon ? 200 : 20 }), g: new Date().toISOString(), s: new Date(jour).toISOString().slice(0, 16) }); };
  const al = { endpoint: ep, ids: ['LFBP'], de: jour + H, a: jour + 9 * H, duree: 3, mins: {} }; assert.equal((await q('/volable', { ...al, endpoint: 'https://exemple.fr/' }))[0], 400); assert.equal((await q('/volable', al))[0], 200);
  await passageAlertes(env, 'https://s'); await passageAlertes(env, 'https://s'); assert.equal(push, 1, 'un seul message'); assert.match((await q('/lire', al))[1].texte, /favorable/); bon = false; await passageAlertes(env, 'https://s'); assert.equal(push, 2); assert.match((await q('/lire', al))[1].texte, /n'est plus/);
  await q('/volable/stop', al); assert.equal([...K.keys()].filter((k) => k.startsWith('w:')).length, 0); globalThis.fetch = vrai;
}
{   // trafic autour d'un terrain (ADS-B et FLARM) et pannes signalées
  const { trie, reunit, trafic } = await import('./trafic.js'), { ligne } = await import('./ogn.js'), { panne } = await import('./panne.js'), vrai = globalThis.fetch, now = Date.UTC(2026, 11, 27, 16, 13, 50);
  const ac = [{ hex: 'AA0001', r: 'F-TEST', t: 'DR40', alt_baro: 2500, gs: 100, track: 90, lat: 43.4, lon: -.4, seen_pos: 3 }, { hex: 'aa0002', alt_baro: 'ground', lat: 43.38, lon: -.42 }, { hex: 'aa0003', alt_baro: 35000, lat: 43.3, lon: -.6 }, { alt_baro: 900, lat: 43.3 }, { alt_baro: 900, lat: 43.3, lon: -.4, seen_pos: 90 }, { t: 'GND', lat: 43.38, lon: -.42 }, { category: 'C2', lat: 43.38, lon: -.42 }];
  const v = reunit(43.38, -.42, [trie({ ac }, now)], now); assert.equal(v.l.length, 2); assert.equal(v.haut, 1); assert.ok(v.l[0].sol && v.l[0].alt === null, 'le plus proche d\'abord'); assert.equal(v.l[1].age, 3); assert.throws(() => trie({}));
  // lignes réelles du flux OGN (27/12/2026), balises modifiées pour les refus
  const FL = "FLRDF089E>OGFLR,qAS,LFNL:/161340h4347.89N/00346.93E'135/045/A=000614 !W91! id06DF089E -019fpm +0.0rot 42.5dB", AD = 'ICA3442CC>OGADSB,qAS,AVX1448:/161343h4220.78N/00126.84E^198/148/A=004976 !W62! id253442CC +1600fpm FL046.62 A2:ANE60LR', f = ligne(FL, now), a = ligne(AD, now);
  assert.ok(f.h === 'df089e' && f.ty === 'Planeur' && f.alt === 614 && f.g === 1 && f.gs === 45 && f.trk === 135 && f.vs === -19 && Math.abs(f.la - 43.79832) < 1e-4 && Math.abs(f.lo - 3.78218) < 1e-4 && now - f.t === 10e3); assert.ok(a.alt === 4662 && !a.g && a.r === 'ANE60LR' && a.adsb);
  assert.equal(ligne(FL.replace('id06', 'id46'), now), null, 'ne pas suivre'); assert.equal(ligne(FL.replace('id06', 'id86'), now), null, 'discrétion'); assert.equal(ligne(FL.replace('id06', 'id3E'), now), null, 'obstacle'); assert.equal(ligne('# aprsc', now), null); assert.ok(ligne(FL.replace('00346.93E', '00025.12W'), now).lo < 0); assert.ok(ligne(FL.replace('161340h', '235959h'), Date.UTC(2026, 11, 27, 0, 0, 5)).t === Date.UTC(2026, 11, 26, 23, 59, 59), 'minuit');
  const d = reunit(43.8, 3.78, [[{ ...f, h: 'x1', r: 'F-ABCD', t: now - 9e3 }], [{ ...f, h: 'x1', r: '', t: now, adsb: true }, { ...f, h: 'x2', t: now - 7e4 }]], now); assert.ok(d.l.length === 1 && d.l[0].r === 'F-ABCD' && d.l[0].age === 9, 'une seule fois, source directe gardée, plus d\'une minute retiré');
  // flux simulé : l'annuaire dit qui refuse d'être suivi
  const enc = new TextEncoder(), heure = () => new Date().toISOString().slice(11, 19).replace(/:/g, ''), flux = (...L) => () => ({ writable: new WritableStream(), close() {}, readable: new ReadableStream({ start(c) { c.enqueue(enc.encode('# logresp AMW1 unverified\r\n')); L.forEach((x) => { const s = x.replace(/16134\dh/, `${heure()}h`); c.enqueue(enc.encode(s.slice(0, 40))); c.enqueue(enc.encode(`${s.slice(40)}\r\n`)); }); c.close(); } }) }), mort = () => { throw new Error('fermé'); };
  let n = 0, hote = [], ok = () => true, DDB = [{ device_id: 'DF089E', tracked: 'Y', identified: 'Y', registration: 'F-CPSL', aircraft_model: 'DG-1000' }, { device_id: 'DF0001', tracked: 'N', identified: 'Y', registration: 'F-NON' }, { device_id: 'DF0002', tracked: 'Y', identified: 'N', registration: 'F-ANON' }];
  globalThis.fetch = async (u) => { if (/glidernet/.test(u)) return DDB ? Response.json({ devices: DDB }) : new Response('', { status: 500 }); n++; hote.push(new URL(u).hostname); return ok(u) ? Response.json({ ac }) : new Response('', { status: 429 }); };
  const q = async (u, b = mort) => { const r = await trafic(new Request(`https://x/trafic${u}`), {}, {}, b); return [r.status, await r.json()]; };
  let r = await q('?la=43.38&lo=-0.42'); assert.equal(r[1].l.length, 2); assert.deepEqual(r[1].src, { adsb: 'adsb.lol', flarm: false }, 'FLARM absent : dit'); await q('?la=43.38&lo=-0.42'); assert.equal(n, 1, 'une seule demande à la source en 10 s'); assert.equal((await q('?la=10&lo=0'))[0], 400); assert.equal((await q(''))[0], 400);
  ok = (u) => /adsb\.fi/.test(u); hote = []; r = await q('?la=45.38&lo=-0.42'); assert.equal(r[1].src.adsb, 'adsb.fi'); assert.deepEqual(hote, ['api.adsb.lol', 'opendata.adsb.fi'], 'secours');
  ok = () => false; n = 0; r = await q('?la=43.80&lo=3.78', flux(FL, FL.replaceAll('DF089E', 'DF0001'), FL.replaceAll('DF089E', 'DF0002'))); assert.equal(n, 3, 'trois essais'); assert.deepEqual(r[1].src, { adsb: null, flarm: true }); assert.deepEqual(r[1].l.map((x) => [x.r, x.ty]).sort(), [['', 'Planeur'], ['F-CPSL', 'DG-1000']], 'refus de suivi jamais montré, anonyme sans nom');
  DDB = null; r = await q('?la=43.81&lo=3.78', flux(FL.replaceAll('DF089E', 'DF0009'))); assert.equal(r[0], 502, 'annuaire en panne : rien n\'est montré'); assert.match(r[1].error, /429.*annuaire/);
  const D = Date.now, t0 = D(); Date.now = () => t0 + 30e3; const g = await q('?la=43.38&lo=-0.42'); assert.equal(g[0], 200, 'dernière lecture de moins d\'une minute'); assert.ok(g[1].t <= t0, 'avec son heure à elle'); Date.now = () => t0 + 70e3; assert.equal((await q('?la=43.38&lo=-0.42'))[0], 502, 'plus d\'une minute : non lu'); Date.now = D; globalThis.fetch = vrai;
  const M = new Map(), env = { BOITE: { idFromName: (x) => x, get: () => ({ fetch: async (u, i) => { if (!i) return Response.json({ l: [...M.values()], t: 1 }); const o = JSON.parse(i.body); if (o.quoi === 'retire') M.delete(o.a); else M.set(o.a, { a: o.a, d: o.d, t: M.size + 1 }); return Response.json({ ok: true }); } }) } };
  const p = (o) => panne(new Request('https://x/panne', o ? { method: 'POST', body: JSON.stringify(o) } : {}), env, {}); assert.equal((await p({ m: '' })).status, 400); await p({ m: 'a <b>', f: 'x.js:1', v: '115', n: 'Mac' }); await p({ m: 'a <b>', f: 'x.js:1', v: '115', n: 'Mac' });
  const l = (await (await p()).json()).l; assert.equal(l.length, 1); assert.equal(l[0].x, 2); assert.ok(!/[<>]/.test(l[0].m) && !('a' in l[0])); for (let i = 0; i < 50; i++) await p({ m: `panne ${i}`, f: 'y', v: '1', n: 'z' }); assert.equal(M.size, 38, 'liste bornée'); assert.equal((await panne(new Request('https://x/panne'), {}, {})).status, 503);
}
console.log('OK : connecteur (protocole MCP, 6 outils, /explain et relais /metar) vérifié sur les données d\'exemple.');
