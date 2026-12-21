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
const { default: worker, distNm, courseDeg, inPoly, aiCache, metarIds, metCache, METNO_UA } = await import('./worker.js');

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
  assert.ok(seen.every((x) => x.ua === METNO_UA && /github\.com/.test(x.ua)), 'User-Agent identifié envoyé à met.no');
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
console.log('OK : connecteur (protocole MCP, 6 outils, /explain et relais /metar) vérifié sur les données d\'exemple.');
