// Connecteur Claude « Aéro Météo » : serveur MCP (Model Context Protocol) minimal, sans dépendance, pour Cloudflare Workers.
// Il lit les données publiques du site (GitHub Pages) et les donne à Claude sous forme d'outils :
// METAR / TAF, NOTAM d'aérodrome, SIGMET, fiche terrain, résumé de route, fraîcheur des données.
// Transport : HTTP « streamable » sans session (une requête POST JSON-RPC -> une réponse JSON). Lecture seule.
// Outil d'aide : ne remplace pas SOFIA, le SIA, aviation.meteo.fr ni les VAC officielles.

import { veille, passage, passageAlertes, passagePannes } from './veille.js';
import { suivi } from './suivi.js';
import { trafic } from './trafic.js';
import { panne } from './panne.js';
import { Boite, boite } from './boite.js';
export { Boite };

const SITE = 'https://cyprien64.github.io/aero-meteo-webcams-ouest';
const TTL = 5 * 60 * 1000;   // données gardées 5 min en mémoire (la collecte tourne toutes les 15 min)
const NOTE = 'Outil d\'aide : vérifier sur SOFIA-Briefing, le SIA, aviation.meteo.fr et les VAC officielles avant le vol.';
const mem = new Map();

async function data(name) {
  const hit = mem.get(name);
  if (hit && Date.now() - hit.t < TTL) return hit.v;
  const url = name === 'sources' ? `${SITE}/data/sources.js` : `${SITE}/data/live/${name}.json`;
  const r = await fetch(url, { cf: { cacheTtl: 300 } });
  if (!r.ok) throw new Error(`${name} indisponible (HTTP ${r.status})`);
  const txt = await r.text();
  // data/sources.js : liste des aérodromes [OACI, nom, lat, lon, altitude ft, taille]
  const v = name === 'sources' ? { ad: JSON.parse(txt.match(/window\.AERODROMES = (\[.*?\]);/s)[1]) } : JSON.parse(txt);
  mem.set(name, { t: Date.now(), v });
  return v;
}

// ---------- calculs
const rad = (d) => d * Math.PI / 180, deg = (r) => r * 180 / Math.PI;
export function distNm(a, b) {
  const [la1, lo1, la2, lo2] = [a[0], a[1], b[0], b[1]].map(rad);
  return 2 * 3440.065 * Math.asin(Math.sqrt(Math.sin((la2 - la1) / 2) ** 2 + Math.cos(la1) * Math.cos(la2) * Math.sin((lo2 - lo1) / 2) ** 2));
}
export function courseDeg(a, b) {
  const [la1, lo1, la2, lo2] = [a[0], a[1], b[0], b[1]].map(rad);
  return (deg(Math.atan2(Math.sin(lo2 - lo1) * Math.cos(la2), Math.cos(la1) * Math.sin(la2) - Math.sin(la1) * Math.cos(la2) * Math.cos(lo2 - lo1))) + 360) % 360;
}
export function inPoly(p, poly) {   // poly : [[lat, lon]…]
  let ins = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [yi, xi] = poly[i], [yj, xj] = poly[j];
    if ((yi > p[0]) !== (yj > p[0]) && p[1] < (xj - xi) * (p[0] - yi) / (yj - yi) + xi) ins = !ins;
  }
  return ins;
}
const icaoOk = (s) => /^[A-Z]{2}[A-Z0-9]{2}$/.test(String(s || '').trim().toUpperCase());
const icao = (s) => String(s || '').trim().toUpperCase();
const ageMin = (iso) => Math.round((Date.now() - Date.parse(iso)) / 60000);
const dayZ = (t) => (t ? new Date(t).toISOString().slice(5, 16).replace('T', ' ') + 'Z' : '?');

async function aerodrome(id) {
  const a = (await data('sources')).ad.find((x) => x[0] === id);
  return a ? { icao: a[0], name: a[1], p: [a[2], a[3]], elev: +a[4] } : null;
}

// ---------- outils
export const TOOLS = [
  { name: 'metar_taf', title: 'METAR et TAF',
    description: 'Derniers METAR et TAF (aviationweather.gov, France et proximité) pour un ou plusieurs aérodromes, avec leur âge.',
    inputSchema: { type: 'object', properties: { icao: { type: 'array', items: { type: 'string' }, description: 'Codes OACI, ex. ["LFBP", "LFBZ"]' } }, required: ['icao'] } },
  { name: 'notam_aerodrome', title: 'NOTAM d\'un aérodrome',
    description: 'NOTAM en vigueur ou à venir d\'un aérodrome français (SOFIA), en français quand la traduction existe. Fermetures de piste ou de terrain signalées en tête.',
    inputSchema: { type: 'object', properties: { icao: { type: 'string', description: 'Code OACI, ex. LFBP' } }, required: ['icao'] } },
  { name: 'sigmet', title: 'SIGMET France',
    description: 'SIGMET (orages, givrage fort, turbulence forte, ondes orographiques…) des régions d\'information de vol françaises et voisines, en cours ou à venir.',
    inputSchema: { type: 'object', properties: {} } },
  { name: 'aerodrome', title: 'Fiche aérodrome',
    description: 'Fiche d\'un aérodrome français d\'après la VAC du cycle en cours : altitude, pistes (QFU), fréquences, carburant et paiement, contacts, PPR, lien VAC.',
    inputSchema: { type: 'object', properties: { icao: { type: 'string', description: 'Code OACI, ex. LFBZ' } }, required: ['icao'] } },
  { name: 'route', title: 'Résumé de route',
    description: 'Résumé d\'une navigation directe entre deux aérodromes : distance, route vraie, météo et NOTAM aux deux bouts, SIGMET traversés. Pour le log complet (vent, carburant, zones), utiliser le site.',
    inputSchema: { type: 'object', properties: { depart: { type: 'string', description: 'OACI de départ' }, arrivee: { type: 'string', description: 'OACI d\'arrivée' }, heure: { type: 'string', description: 'Heure de départ ISO (UTC), optionnelle : maintenant par défaut' } }, required: ['depart', 'arrivee'] } },
  { name: 'fraicheur', title: 'Fraîcheur des données',
    description: 'Date de la dernière collecte de chaque source du site (METAR, NOTAM, VAC…).',
    inputSchema: { type: 'object', properties: {} } },
];
TOOLS.forEach((t) => { t.annotations = { readOnlyHint: true, openWorldHint: true }; });

// fermeture de terrain ou de piste : même règle que le site (prepavol.js, isClosure)
const closing = (n) => /^(FA|MR)LC$/.test(n.q || '') || (!/^MX/.test(n.q || '') && /\b(AD|RWY|AERODROME|PISTE)\b/i.test(n.e || '') && /\b(CLSD|CLOSED|FERMEE?|FERMÉE?)\b/i.test(n.e || ''));

async function metarTaf(ids) {
  const [m, t] = await Promise.all([data('metar'), data('taf')]);
  // terrain sans METAR : station la plus proche à moins de 30 NM, comme le site
  const nearest = async (id, list) => { const a = await aerodrome(id); if (!a) return null;
    return list.filter((x) => x.lat != null).map((x) => ({ x, d: distNm(a.p, [x.lat, x.lon]) })).filter((o) => o.d <= 30).sort((p, q) => p.d - q.d)[0] || null; };
  return (await Promise.all(ids.map(async (id) => {
    const mm = m.data.find((x) => x.icaoId === id), tt = t.data.find((x) => x.icaoId === id);
    const nm = mm ? null : await nearest(id, m.data), nt = tt ? null : await nearest(id, t.data);
    const met = mm ? `(${ageMin(mm.reportTime)} min) ${mm.rawOb}` : nm ? `aucun pour ${id} ; le plus proche, ${nm.x.icaoId} à ${nm.d.toFixed(0)} NM (${ageMin(nm.x.reportTime)} min) : ${nm.x.rawOb}` : 'aucun (ni au terrain ni à moins de 30 NM)';
    const taf = tt ? tt.rawTAF : nt ? `aucun pour ${id} ; le plus proche, ${nt.x.icaoId} à ${nt.d.toFixed(0)} NM : ${nt.x.rawTAF}` : 'aucun';
    return `${id} :\n  METAR ${met}\n  TAF ${taf}`;
  }))).join('\n');
}
async function notams(id, max = 30) {
  const n = await data('notam_ad'), list = notamLive(n.ad[id]);   // une seule règle (PERM compris) : notamLive()
  if (!list.length) return `${id} : aucun NOTAM d'aérodrome en vigueur (collecte ${dayZ(n.generated)}).`;
  list.sort((a, b) => closing(b) - closing(a));
  return `${id} : ${list.length} NOTAM (collecte ${dayZ(n.generated)})\n` + list.slice(0, max).map((x) =>
    `- ${closing(x) ? '⛔ ' : ''}${x.ref} du ${dayZ(x.from)} au ${x.to ? (isNaN(Date.parse(x.to)) ? x.to : dayZ(x.to)) : 'PERM'}${x.d ? ` (créneaux ${x.d})` : ''} : ${(x.efr || x.e || '').replace(/\s+/g, ' ').slice(0, 400)}`).join('\n')
    + (list.length > max ? `\n… ${list.length - max} autres : voir le site.` : '');
}
async function sigmets(at) {
  const s = await data('sigmet'), now = (at || Date.now()) / 1000;
  return s.data.filter((x) => !x.to || x.to > now - 3600);
}
const HZ = { TS: 'orages', ICE: 'givrage fort', TURB: 'turbulence forte', MTW: 'ondes orographiques fortes', VA: 'cendres volcaniques', TC: 'cyclone', DS: 'tempête de poussière', SS: 'tempête de sable', RDOACT: 'nuage radioactif' };
const sigTxt = (x) => `- ${x.fir} : ${HZ[x.hz] || x.hz}${x.q ? ` (${x.q})` : ''}, ${x.base ? x.base + ' ft' : 'sol'} à ${x.top ? x.top + ' ft' : '?'}, du ${dayZ(x.from * 1000)} au ${dayZ(x.to * 1000)}\n  ${(x.raw || '').replace(/\s+/g, ' ').slice(0, 300)}`;

async function fiche(id) {
  const [a, e] = await Promise.all([aerodrome(id), data('escale')]);
  const es = ((e.data || {})[id] || {}).escale;
  if (!a && !es) return `${id} : aérodrome inconnu du site (France métropolitaine seulement).`;
  const L = [`${id}${a ? ` ${a.name} — altitude ${a.elev} ft, position ${a.p[0].toFixed(4)} ${a.p[1].toFixed(4)}` : ''}`];
  if (es) {
    if (es.qfu && es.qfu.length) L.push(`Pistes (QFU) : ${es.qfu.join(' / ')}`);
    if (es.freqs && es.freqs.length) L.push(`Fréquences : ${es.freqs.join(' ; ')}`);
    L.push(`Carburant : ${es.none ? 'aucun' : (es.fuel || []).join(', ') || 'non précisé'}${(es.pay || []).length ? ` — paiement : ${es.pay.join(', ')}` : ''}`);
    if ((es.ppr || []).length) L.push(`PPR / horaires : ${es.ppr.slice(0, 3).join(' | ')}`);
    if (es.exploitant) L.push(`Exploitant : ${es.exploitant}`);
    if ((es.tel_ad || []).length || (es.tel || []).length) L.push(`Téléphone : ${[...new Set([...(es.tel_ad || []), ...(es.tel || [])])].join(', ')}`);
    if (es.mail_escale) L.push(`E-mail d'escale : ${es.mail_escale}`);
  }
  L.push(`VAC (copie du cycle ${e.cycle || '?'}) : ${SITE}/data/vac/${id}.pdf`);
  return L.join('\n');
}

async function route(depId, arrId, heure) {
  const [d, a] = await Promise.all([aerodrome(depId), aerodrome(arrId)]);
  if (!d || !a) return `Aérodrome inconnu du site : ${[!d && depId, !a && arrId].filter(Boolean).join(', ')}.`;
  const t0 = heure ? Date.parse(heure) : Date.now();
  if (Number.isNaN(t0)) return 'Heure illisible : utiliser le format ISO, ex. 2026-12-04T13:00Z.';
  const dist = distNm(d.p, a.p), crs = courseDeg(d.p, a.p), t1 = t0 + dist / 100 * 3600e3;   // 100 kt : ordre de grandeur DR400
  const pts = Array.from({ length: 31 }, (_, i) => [d.p[0] + (a.p[0] - d.p[0]) * i / 30, d.p[1] + (a.p[1] - d.p[1]) * i / 30]);
  const sig = (await sigmets(t0)).filter((x) => (x.polys || []).some((pl) => pts.some((p) => inPoly(p, pl))) && (!x.from || x.from * 1000 <= t1) && (!x.to || x.to * 1000 >= t0));
  return [
    `${depId} ${d.name} -> ${arrId} ${a.name} : ${dist.toFixed(0)} NM en direct, route vraie ${String(Math.round(crs) % 360 || 360).padStart(3, '0')}°, environ ${Math.round(dist / 100 * 60)} min à 100 kt sans vent.`,
    `Départ ${new Date(t0).toISOString().slice(0, 16)}Z (heure donnée ou maintenant).`,
    '', 'Météo :', await metarTaf([depId, arrId]),
    '', 'SIGMET sur la route directe : ' + (sig.length ? '\n' + sig.map(sigTxt).join('\n') : 'aucun reçu (source aviationweather.gov, à confirmer sur aviation.meteo.fr).'),
    '', 'NOTAM :', await notams(depId, 12), await notams(arrId, 12),
    '', `Non calculé ici : vent en altitude, carburant, zones P/R/D et RTBA, espaces aériens traversés. Pour le log de navigation complet : ${SITE}/map.html`,
  ].join('\n');
}

async function fraicheur() {
  const s = await data('status');
  return `Dernière collecte : ${dayZ(s.run)}\n` + Object.entries(s.files).sort().map(([k, v]) => `- ${k} : ${v.state}, dernier succès ${dayZ(v.last_ok)}`).join('\n');
}

async function callTool(name, args = {}) {
  const ids = (v) => [].concat(v || []).map(icao).filter(icaoOk).slice(0, 10);
  switch (name) {
    case 'metar_taf': { const l = ids(args.icao); if (!l.length) throw new Error('Donner au moins un code OACI (4 lettres).'); return metarTaf(l); }
    case 'notam_aerodrome': if (!icaoOk(args.icao)) throw new Error('Code OACI attendu (4 lettres).'); return notams(icao(args.icao));
    case 'sigmet': { const l = await sigmets(); return l.length ? `${l.length} SIGMET :\n${l.map(sigTxt).join('\n')}` : 'Aucun SIGMET reçu pour la France et ses voisins (source aviationweather.gov ; vérifier sur aviation.meteo.fr).'; }
    case 'aerodrome': if (!icaoOk(args.icao)) throw new Error('Code OACI attendu (4 lettres).'); return fiche(icao(args.icao));
    case 'route': if (!icaoOk(args.depart) || !icaoOk(args.arrivee)) throw new Error('Départ et arrivée : codes OACI (4 lettres).'); return route(icao(args.depart), icao(args.arrivee), args.heure);
    case 'fraicheur': return fraicheur();
    default: throw new Error(`Outil inconnu : ${name}`);
  }
}

// ---------- protocole MCP (JSON-RPC 2.0)
const SUPPORTED = ['2025-11-25', '2025-06-18', '2025-03-26'];
export async function rpc(msg) {
  const { id, method } = msg || {}, params = (msg && msg.params) || {};   // params: null ne fait plus planter le Worker
  const ok = (result) => ({ jsonrpc: '2.0', id, result }), err = (code, message) => ({ jsonrpc: '2.0', id: id ?? null, error: { code, message } });
  if (!msg || msg.jsonrpc !== '2.0' || typeof method !== 'string') return err(-32600, 'Requête JSON-RPC invalide');
  if (id === undefined) return null;   // notification (ex. notifications/initialized) : pas de réponse
  switch (method) {
    case 'initialize': return ok({ protocolVersion: SUPPORTED.includes(params.protocolVersion) ? params.protocolVersion : SUPPORTED[0], capabilities: { tools: {} },
      serverInfo: { name: 'aero-meteo', title: 'Aéro Météo (France)', version: '1.0.0' },
      instructions: `Données VFR France métropolitaine du site Aéro Météo : METAR/TAF, NOTAM, SIGMET, fiches terrain (VAC), résumé de route. ${NOTE} Répondre en français simple. Ne jamais inventer une donnée aéronautique : dire « à vérifier ».` });
    case 'ping': return ok({});
    case 'tools/list': return ok({ tools: TOOLS });
    case 'tools/call':
      try { return ok({ content: [{ type: 'text', text: `${await callTool(params.name, params.arguments || {})}\n\n${NOTE}` }] }); }
      catch (e) { return ok({ content: [{ type: 'text', text: `Erreur : ${e.message}` }], isError: true }); }
    default: return err(-32601, `Méthode inconnue : ${method}`);
  }
}

// ---------- assistant IA gratuit (Cloudflare Workers AI) : POST /explain {"icao":"LFBP"} -> { text } ; GET /explain -> { ok: true } (sonde du site)
const AI_MODEL = '@cf/google/gemma-4-26b-a4b-it';   // catalogue Workers AI du 17/12/2026 (llama-3.1-8b retiré le 30/05/2026) ; s'il est retiré à son tour, le journal du Worker (wrangler tail) l'indique
const AI_LIMIT = 20;   // questions par jour et par IP
const aiCount = new Map();
let aiDay = '';
const AI_TTL = 30 * 60;   // s : même terrain et mêmes messages -> même explication pendant 30 min (réponse immédiate, quota gratuit préservé)
// shortcut: mémoire propre à chaque instance du Worker ; caches.default la complète (partagé dans un centre de données ; effet sur workers.dev à vérifier en ligne)
export const aiCache = new Map();
const QUOTA = /\b3036\b|daily free allocation/i;   // erreur « Account limited » de Workers AI (doc Cloudflare, 17/12/2026)
const AI_SYS = 'Tu aides un pilote VFR à lire les messages aéronautiques fournis. Règles : utilise UNIQUEMENT les données fournies, n\'invente rien ; '
  + 'désigne le terrain par son seul code OACI (jamais un nom de ville ou d\'aéroport deviné) ; si une information manque, écris « donnée absente » ; ne décide jamais à la place du pilote (pas de « tu peux partir » ni « vol déconseillé ») ; '
  + 'aucun calcul de carburant, de masse ou de centrage ; compare l\'heure de chaque message (groupe JJHHMMZ) à l\'heure actuelle donnée '
  + 'et écris en première ligne « ATTENTION : METAR ancien » s\'il a plus d\'une heure. Réponds en français simple, 8 lignes au plus.';
// NOTAM en vigueur du terrain, PERM compris (sa date de fin n'est pas une date)
export const notamLive = (list, now = Date.now()) => (list || []).filter((x) => !x.to || Number.isNaN(Date.parse(x.to)) || Date.parse(x.to) > now);
export async function explainPrompt(id, now = Date.now()) {
  const [m, t, n] = await Promise.all([data('metar'), data('taf'), data('notam_ad')]);
  const all = notamLive(n.ad[id], now), nl = all.slice(0, 15);
  const mm = m.data.find((x) => x.icaoId === id), tt = t.data.find((x) => x.icaoId === id), obs = mm && (mm.obsTime * 1000 || Date.parse(mm.reportTime));
  // known : au moins un message pour ce terrain ; old : METAR absent ou de plus d'une heure (la clé du cache en dépend)
  return { known: !!(mm || tt || all.length), old: !(now - obs < 36e5), text: [`Heure actuelle : ${new Date(now).toISOString().slice(0, 16)}Z.`, `Terrain ${id}.`, `METAR : ${mm ? mm.rawOb : 'donnée absente'}`, `TAF : ${tt ? tt.rawTAF : 'donnée absente'}`,
    `NOTAM${all.length > nl.length ? ` (${nl.length} premiers sur ${all.length} : dis qu'il en manque)` : ''} :` + (nl.length ? '\n' + nl.map((x) => `- ${x.ref} jusqu'à ${x.to || 'PERM'} : ${(x.efr || x.e || '').replace(/\s+/g, ' ').slice(0, 400)}`).join('\n') : ' aucun en vigueur'),
    'Explique simplement ce que disent ces messages pour ce terrain.'].join('\n') };
}
const sha = async (t) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t)))].map((b) => b.toString(16).padStart(2, '0')).join('');
async function explain(req, env, H) {
  const out = (o, status = 200) => Response.json(o, { status, headers: H });
  if (req.method === 'GET') return out({ ok: true });
  let id;
  try { id = (await req.json()).icao; } catch { return out({ error: 'JSON illisible.' }, 400); }
  if (typeof id !== 'string' || !/^[A-Z]{4}$/.test(id)) return out({ error: 'Code OACI attendu (4 lettres majuscules, ex. LFBP).' }, 400);
  // shortcut: compteur en mémoire, propre à chaque instance du Worker et perdu au redémarrage ; passer à KV ou à un Durable Object (à vérifier dans la doc Cloudflare)
  const day = new Date().toISOString().slice(0, 10);
  if (day !== aiDay || aiCount.size > 5000) { aiDay = day; aiCount.clear(); }   // veille effacée ; flot d'adresses différentes : la mémoire reste bornée   // compteurs de la veille effacés : la mémoire ne grossit pas
  const key = `${req.headers.get('CF-Connecting-IP') || '?'} ${day}`;
  try {
    const p = await explainPrompt(id);
    if (!p.known) return out({ error: `Aucun METAR, TAF ni NOTAM pour ${id} dans les données du site : rien à expliquer.` }, 404);
    // clé : les messages envoyés (sans la ligne d'heure) + METAR frais ou ancien ; nouveau METAR, TAF ou NOTAM -> nouvelle explication
    const h = await sha(p.text.slice(p.text.indexOf('\n') + 1) + (p.old ? '|ancien' : '|frais')), mem = aiCache.get(h);
    if (mem && Date.now() - mem.t < AI_TTL * 1000) return out({ text: mem.text, cached: 'memoire' });
    const cf = globalThis.caches && caches.default, ck = new Request(new URL(`/explain-cache/${h}`, req.url));
    const hit = cf && await cf.match(ck).catch(() => null);
    if (hit) { const text = (await hit.json()).text; aiCache.set(h, { t: Date.now(), text }); return out({ text, cached: 'cloudflare' }); }
    // seules les vraies questions au modèle comptent (réponse du cache et terrain inconnu : gratuits)
    const used = aiCount.get(key) || 0;
    if (used >= AI_LIMIT) return out({ error: `Limite de ${AI_LIMIT} questions par jour atteinte : réessaie demain.` }, 429);
    aiCount.set(key, used + 1);
    if (!env || !env.AI) throw new Error('liaison AI absente');
    const r = await env.AI.run(AI_MODEL, { messages: [{ role: 'system', content: AI_SYS }, { role: 'user', content: p.text }], max_tokens: 400,
      chat_template_kwargs: { enable_thinking: false } });   // sans cela, Gemma 4 passe ses 400 jetons à « réfléchir » et la réponse est vide
    // ancien format { response } ou format OpenAI { choices: [{ message: { content } }] } (constaté le 17/12/2026 sur llama-3.1-8b-instruct)
    const text = String((r && (r.response || (((r.choices || [])[0] || {}).message || {}).content)) || '').split('\n').filter((l) => l.trim()).slice(0, 8).join('\n');
    if (!text) throw new Error('réponse vide');
    if (aiCache.size >= 300) aiCache.delete(aiCache.keys().next().value);   // la plus ancienne part
    aiCache.set(h, { t: Date.now(), text });
    if (cf) await cf.put(ck, Response.json({ text }, { headers: { 'Cache-Control': `max-age=${AI_TTL}` } })).catch(() => {});
    return out({ text });
  } catch (e) {
    console.error('explain', e && e.message);
    if (QUOTA.test(String(e && e.message))) return out({ error: 'Quota gratuit d\'IA du jour atteint : l\'assistant revient après minuit UTC (1 h du matin à Paris l\'hiver, 2 h l\'été). Lis les messages d\'origine.' }, 429);
    return out({ error: 'Assistant IA indisponible pour le moment (quota gratuit atteint ou service en panne). Lis les messages d\'origine.' }, 503); }
}

// ---------- relais METAR / TAF du site : GET /metar?ids=LFBP,LFBZ -> { metar, taf, at } (textes bruts de MET Norway)
// le navigateur n'appelle plus api.met.no : un seul client, identifié par son User-Agent (conditions de MET Norway), et des réponses gardées 5 min
const METNO = 'https://api.met.no/weatherapi/tafmetar/1.0';
const METNO_UA = 'aero-meteo-webcams-ouest/1.0 https://github.com/cyprien64/aero-meteo-webcams-ouest';   // un texte exporté d'ici empêcherait le service de démarrer (Cloudflare n'accepte que des fonctions et des objets)
export const metnoUa = () => METNO_UA;
const MET_TTL = 5 * 60 * 1000, MET_MAX = 300;   // ~120 terrains envoyés par le site (décembre 2026)
const MET_LIMIT = 60;   // appels à met.no par heure et par IP (les réponses gardées ne comptent pas) ; au-delà le site repasse en appel direct
const metCount = new Map();
let metHour = '';
// shortcut: mémoire propre à chaque instance du Worker ; suffisant pour limiter les appels à met.no, à passer à caches.default si besoin
export const metCache = new Map();
// codes OACI français ou espagnols seulement, sans doublon, triés (même clé de cache quel que soit l'ordre) ; sinon null (pas de relais ouvert à tout)
export function metarIds(q) {
  const ids = [...new Set(String(q || '').toUpperCase().split(',').map((x) => x.trim()).filter(Boolean))].sort();
  return ids.length && ids.length <= MET_MAX && ids.every((x) => /^(LF|LE)[A-Z]{2}$/.test(x)) ? ids : null;
}
async function metarRelay(req, H) {
  const out = (o, status = 200) => Response.json(o, { status, headers: H });
  const ids = metarIds(new URL(req.url).searchParams.get('ids'));
  if (!ids) return out({ error: `Codes OACI attendus (LF.. ou LE.., ${MET_MAX} au plus), séparés par des virgules.` }, 400);
  const k = ids.join(','), hit = metCache.get(k);
  if (hit && Date.now() - hit.t < hit.ttl) return out({ ...hit.v, cached: true });
  // shortcut: compteur en mémoire, propre à chaque instance du Worker (comme /explain) ; il évite surtout qu'un seul client fasse bloquer le User-Agent du site
  const hour = new Date().toISOString().slice(0, 13), ip = req.headers.get('CF-Connecting-IP') || '?';
  if (hour !== metHour || metCount.size > 5000) { metHour = hour; metCount.clear(); }
  const used = metCount.get(ip) || 0;
  if (used >= MET_LIMIT) return out({ error: `Limite de ${MET_LIMIT} demandes par heure atteinte.` }, 429);
  metCount.set(ip, used + 1);
  const get = async (f) => { const r = await fetch(`${METNO}/${f}.txt?icao=${k}`, { headers: { 'User-Agent': METNO_UA }, signal: AbortSignal.timeout(6000) });
    if (!r.ok) throw new Error(`${f} : HTTP ${r.status}`); return r.text(); };
  try {
    let tafOk = true;
    const [metar, taf] = await Promise.all([get('metar'), get('taf').catch(() => { tafOk = false; return ''; })]);   // TAF absent : les METAR restent utiles
    if (!metar.trim()) throw new Error('metar : réponse vide');   // jamais « aucun METAR » gardé 5 min : le site repasse en appel direct
    const v = { metar, taf, at: new Date().toISOString() };
    if (metCache.size >= 50) metCache.delete(metCache.keys().next().value);
    metCache.set(k, { t: Date.now(), ttl: tafOk ? MET_TTL : 60 * 1000, v });   // TAF en panne : réponse gardée 1 min seulement
    return out(v);
  } catch (e) { console.error('metar', e && e.message); return out({ error: 'MET Norway indisponible pour le moment.' }, 502); }
}

const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'POST, GET, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type, Accept, Mcp-Session-Id, Mcp-Protocol-Version' };
export default {
  async fetch(req, env) {
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
    if (new URL(req.url).pathname === '/explain') return explain(req, env, CORS);
    if (new URL(req.url).pathname === '/metar' && req.method === 'GET') return metarRelay(req, CORS);
    if (/^\/veille(\/|$)/.test(new URL(req.url).pathname)) return veille(req, env, CORS, SITE);
    if (/^\/boite(\/|$)/.test(new URL(req.url).pathname)) return boite(req, env, CORS);
    if (new URL(req.url).pathname === '/trafic') return trafic(req, env, CORS);
    if (new URL(req.url).pathname === '/panne') return panne(req, env, CORS);
    if (/^\/suivi(\/|$)/.test(new URL(req.url).pathname)) return suivi(req, env, CORS);
    if (req.method === 'GET') return new Response('Connecteur MCP Aéro Météo : à ajouter dans Claude (Réglages > Connecteurs) avec cette adresse.', { status: 405, headers: { ...CORS, Allow: 'POST', 'Content-Type': 'text/plain; charset=utf-8' } });
    if (req.method !== 'POST') return new Response(null, { status: 405, headers: CORS });
    let body;
    try { body = await req.json(); } catch { return Response.json({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'JSON illisible' } }, { status: 400, headers: CORS }); }
    if (Array.isArray(body) && body.length > 10) return Response.json({ jsonrpc: '2.0', id: null, error: { code: -32600, message: 'Lot limité à 10 requêtes' } }, { status: 400, headers: CORS });
    const out = Array.isArray(body) ? (await Promise.all(body.map(rpc))).filter(Boolean) : await rpc(body);
    if (!out || (Array.isArray(out) && !out.length)) return new Response(null, { status: 202, headers: CORS });
    return Response.json(out, { headers: CORS });
  },
  // surveillance des vols (veille.js) : toutes les 30 min
  async scheduled(ev, env) { if (!env.VEILLE) return; await passage(env, SITE); await passageAlertes(env, SITE); await passagePannes(env, SITE); },
};
