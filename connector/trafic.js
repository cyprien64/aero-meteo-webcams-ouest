// Avions reçus autour d'un point : GET /trafic?la=43.38&lo=-0.42 → { t, l: [{ h, r, ty, alt, g, gs, trk, vs, la, lo, age, sol }], haut, src: { adsb, flarm } }. g = 1 : altitude GPS, sinon calée sur 1013 hPa.
// Sources sans compte : adsb.lol (ODbL), adsb.fi en secours (usage personnel et non commercial, lien obligatoire), Open Glider Network pour FLARM (ogn.js). Relais nécessaire : elles refusent les sites web.
// Seulement ce qu'une station bénévole reçoit : jamais un anticollision.
import { trop } from './boite.js';
import { ogn } from './ogn.js';
export const RAYON = 25, PLAFOND = 10000, GARDE = 10e3, VIEUX = 60e3;   // NM, ft, ms : une lecture toutes les 10 s par endroit ; source refusée : la dernière lecture de moins d'une minute, avec son heure
const mem = new Map(), UA = { 'User-Agent': 'aero-meteo-webcams-ouest' };
const nb = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
export function trie(d, now = Date.now()) {
  if (!d || !Array.isArray(d.ac)) throw new Error('réponse illisible');
  return d.ac.filter((x) => nb(x.lat) != null && nb(x.lon) != null && !(x.seen_pos > 60) && !/^(GND|TWR|SERV)$/.test(x.t || '') && !/^C/.test(x.category || ''))   // véhicules de piste et obstacles exclus
    .map((x) => ({ h: String(x.hex || '').toLowerCase().slice(0, 7), r: String(x.r || x.flight || '').trim().slice(0, 10), ty: String(x.t || '').slice(0, 6), sol: x.alt_baro === 'ground', alt: nb(x.alt_baro), gs: nb(x.gs), trk: nb(x.track), vs: nb(x.baro_rate), la: x.lat, lo: x.lon, t: now - (nb(x.seen_pos) || 0) * 1000 }));
}
// un appareil vu par plusieurs sources : une seule fois, à sa position la plus récente (l'ADS-B relayé par OGN ne remplace jamais une source directe), avec le nom connu ; les plus proches d'abord
export function reunit(la, lo, listes, now = Date.now()) {
  const P = new Map(), c = Math.cos(la * Math.PI / 180), loin = (x) => Math.hypot(x.la - la, (x.lo - lo) * c);
  for (const x of listes.flat()) { const k = x.h || `${x.r}/${x.la}`, v = P.get(k), n = v && (v.t >= x.t || x.adsb) ? v : x, a = n === x ? v : x; P.set(k, a ? { ...n, r: n.r || a.r, ty: n.ty || a.ty } : n); }
  const L = [...P.values()].filter((x) => now - x.t <= VIEUX), l = L.filter((x) => x.alt == null || x.alt <= PLAFOND).sort((a, b) => loin(a) - loin(b)).slice(0, 60);
  return { l: l.map(({ t, adsb, ...x }) => ({ ...x, age: Math.round((now - t) / 1000) })), haut: L.filter((x) => x.alt > PLAFOND).length };
}
async function adsb(la, lo) {   // les sources refusent souvent les adresses partagées de Cloudflare : trois essais, moins de 12 s en tout (attente de l'écran)
  let e = ''; for (const [n, u] of [['adsb.lol', `https://api.adsb.lol/v2/point/${la}/${lo}/${RAYON}`], ['adsb.fi', `https://opendata.adsb.fi/api/v3/lat/${la}/lon/${lo}/dist/${RAYON}`], ['adsb.lol', `https://api.adsb.lol/v2/point/${la}/${lo}/${RAYON}`]]) {
    try { const r = await fetch(u, { headers: UA, signal: AbortSignal.timeout(3000) }); if (!r.ok) throw new Error(r.status); return { n, l: trie(await r.json()) }; } catch (x) { e += ` ${n} ${x.message || x.name}`; }
  }
  throw new Error(e.trim());
}
export async function trafic(req, env, H, branche) {
  const out = (o, s = 200) => Response.json(o, { status: s, headers: { ...H, 'Cache-Control': 'no-store' } }), q = new URL(req.url).searchParams, la = Number(q.get('la') || NaN), lo = Number(q.get('lo') || NaN);
  if (req.method !== 'GET') return out({ error: 'GET attendu' }, 405);
  if (!(la > 40 && la < 52 && lo > -6 && lo < 11)) return out({ error: 'Position hors de la zone du site.' }, 400);
  if (env && await trop(env, req)) return out({ error: 'Trop de demandes : réessaie dans une minute.' }, 429);
  const A = la.toFixed(2), O = lo.toFixed(2), k = `${A}/${O}`, vu = mem.get(k); if (vu && Date.now() - vu.t < GARDE) return out(vu);
  const [a, f] = await Promise.allSettled([adsb(A, O), ogn(A, O, RAYON, branche)]);
  for (const x of [a, f]) if (x.status === 'rejected') console.error('trafic', x.reason && x.reason.message);
  if (a.status === 'rejected' && f.status === 'rejected') return vu && Date.now() - vu.t < VIEUX ? out(vu) : out({ error: `Trafic indisponible pour l'instant (${a.reason.message} ; FLARM : ${f.reason.message}).` }, 502);
  const now = Date.now(), v = { t: now, ...reunit(la, lo, [a.value ? a.value.l : [], f.value || []], now), src: { adsb: a.value ? a.value.n : null, flarm: f.status === 'fulfilled' } }; if (mem.size > 200) mem.clear(); mem.set(k, v); return out(v);
}
