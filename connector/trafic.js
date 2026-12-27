// Avions reçus autour d'un terrain avant de partir : GET /trafic?la=43.38&lo=-0.42 → { t, l: [{ r, ty, alt, gs, trk, vs, la, lo, age }], haut }. Source : adsb.lol (données ouvertes, licence ODbL), sans compte ; relais nécessaire car la source refuse les sites web.
// Seulement les avions qui émettent en ADS-B et qu'une station bénévole reçoit : jamais un anticollision.
import { trop } from './boite.js';
export const RAYON = 15, PLAFOND = 10000, GARDE = 10e3, VIEUX = 60e3;   // NM, ft (altitude-pression), ms : une lecture toutes les 10 s par terrain ; source refusée : la dernière lecture de moins d'une minute, avec son heure
const mem = new Map();
const nb = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
export function trie(d) {
  if (!d || !Array.isArray(d.ac)) throw new Error('réponse illisible');
  const L = d.ac.filter((x) => nb(x.lat) != null && nb(x.lon) != null && !(x.seen_pos > 60)).map((x) => ({ r: String(x.r || x.flight || '').trim().slice(0, 10), ty: String(x.t || '').slice(0, 6), sol: x.alt_baro === 'ground', alt: nb(x.alt_baro), gs: nb(x.gs), trk: nb(x.track), vs: nb(x.baro_rate), la: x.lat, lo: x.lon, age: Math.round(nb(x.seen_pos) || 0) }));
  return { l: L.filter((x) => x.alt == null || x.alt <= PLAFOND).slice(0, 60), haut: L.filter((x) => x.alt > PLAFOND).length };
}
export async function trafic(req, env, H) {
  const out = (o, s = 200) => Response.json(o, { status: s, headers: { ...H, 'Cache-Control': 'no-store' } }), q = new URL(req.url).searchParams, la = Number(q.get('la') || NaN), lo = Number(q.get('lo') || NaN);
  if (req.method !== 'GET') return out({ error: 'GET attendu' }, 405);
  if (!(la > 40 && la < 52 && lo > -6 && lo < 11)) return out({ error: 'Position hors de la zone du site.' }, 400);
  if (env && await trop(env, req)) return out({ error: 'Trop de demandes : réessaie dans une minute.' }, 429);
  const k = `${la.toFixed(2)}/${lo.toFixed(2)}`, vu = mem.get(k); if (vu && Date.now() - vu.t < GARDE) return out(vu);
  try {
    let r; for (let i = 0; i < 3; i++) {   // la source refuse souvent les adresses partagées de Cloudflare : trois essais, moins de 12 s en tout (attente de l'écran)
      if (i) await new Promise((f) => setTimeout(f, 1000));
      r = await fetch(`https://api.adsb.lol/v2/point/${k}/${RAYON}`, { headers: { 'User-Agent': 'aero-meteo-webcams-ouest' }, signal: AbortSignal.timeout(3000) }).catch((e) => ({ status: e.name })); if (r.ok) break;
    }
    if (!r.ok) throw new Error(`source ${r.status}`);
    const v = { t: Date.now(), ...trie(await r.json()) }; if (mem.size > 200) mem.clear(); mem.set(k, v); return out(v);
  } catch (e) { console.error('trafic', e.message); return vu && Date.now() - vu.t < VIEUX ? out(vu) : out({ error: `Trafic indisponible pour l'instant (${e.message}).` }, 502); }
}
