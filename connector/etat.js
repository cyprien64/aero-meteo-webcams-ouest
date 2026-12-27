// État des services : GET /veille/etat → { t, l: [{ k, ok, d }] } ; POST /veille/pannes { endpoint } et /veille/pannes/stop : notification en cas de panne (trois appareils au plus).
// Passe avec la surveillance, toutes les 30 min : une panne est annoncée après deux passages de suite, puis son retour. Si Cloudflare lui-même s'arrête, rien ne peut prévenir.
import { ogn } from './ogn.js';
import { releve } from './boite.js';
const GARDE = 3e5, MAXI = 3, UA = { 'User-Agent': 'aero-meteo-webcams-ouest' }, NOMS = { donnees: 'données du site (NOTAM, TAF)', metar: 'METAR direct', partage: 'partage et suivi' };
let mem = null;
const lit = async (u, f) => { const r = await fetch(u, { headers: UA, signal: AbortSignal.timeout(6000) }); if (!r.ok) throw new Error(`HTTP ${r.status}`); return f(r); };
const TESTS = {
  donnees: (env, site, now) => lit(`${site}/data/live/taf.json`, async (r) => { const m = Math.round((now - Date.parse((await r.json()).generated)) / 6e4); if (!(m <= 180)) throw new Error(`collecte vieille de ${Number.isFinite(m) ? `${Math.round(m / 60)} h` : 'date inconnue'}`); return `collecte il y a ${m} min`; }),
  metar: () => lit('https://api.met.no/weatherapi/tafmetar/1.0/metar.txt?icao=LFBP', async (r) => { if (!/LFBP/.test(await r.text())) throw new Error('réponse vide'); return 'répond'; }),
  partage: async (env) => { if (!env.BOITE) throw new Error('pas installé'); if (!Array.isArray((await releve(env, 'p:pannes')).l)) throw new Error('réponse illisible'); return 'répond'; },
};
const PLUS = {   // montrés dans l'écran, sans notification : ces sources bénévoles refusent souvent une demande sur deux
  trafic: () => lit('https://api.adsb.lol/v2/point/48.72/2.38/5', async (r) => { if (!Array.isArray((await r.json()).ac)) throw new Error('réponse illisible'); return 'répond'; }),
  flarm: async (env, s, n, branche) => { await ogn('48.72', '2.38', 5, branche); return 'répond'; },
  alertes: async (env) => { if (!env.VEILLE || !(await env.VEILLE.get('vapid'))) throw new Error('pas prêtes'); return 'prêtes'; },
};
const essaie = (T, ...a) => Promise.all(Object.entries(T).map(async ([k, f]) => { try { return { k, ok: true, d: await f(...a) }; } catch (e) { return { k, ok: false, d: String((e && e.message) || e).slice(0, 80) }; } }));
// d'un passage à l'autre : nombre de pannes de suite par service ; textes à envoyer
export function suite(avant, L) {
  const n = {}, out = []; for (const { k, ok, d } of L) { const a = avant[k] || 0; if (!ok) n[k] = Math.min(a + 1, 2); if (!ok && a === 1) out.push(`Panne : ${NOMS[k]}, ${d}.`); if (ok && a >= 2) out.push(`${NOMS[k]} : c'est revenu.`); } return { n, out };
}
export async function passageEtat(env, site, pousse, now = Date.now()) {
  const L = (await env.VEILLE.list({ prefix: 'p:', limit: MAXI })).keys; if (!L.length) return 0;
  const avant = (await env.VEILLE.get('etat', 'json')) || {}, { n, out } = suite(avant, await essaie(TESTS, env, site, now)); let ok = 0;
  if (out.length) for (const { name } of L) try { const v = await env.VEILLE.get(name, 'json'); if (v && await pousse(v.endpoint, `Aéro Météo. ${out.join(' ')}`) === 'retire') await env.VEILLE.delete(name); else ok++; } catch (e) { console.error('etat', e.message); }
  if (JSON.stringify(n) !== JSON.stringify(avant) && (!out.length || ok)) await env.VEILLE.put('etat', JSON.stringify(n)); return ok;   // aucun envoi réussi : nouvel essai au passage suivant
}
export async function prevenir(env, cle, endpoint, stop) {
  const name = `p:${cle}`; if (stop) { await env.VEILLE.delete(name); return [200, { ok: true }]; }
  const L = (await env.VEILLE.list({ prefix: 'p:', limit: 10 })).keys; if (L.length >= MAXI && !L.some((x) => x.name === name)) return [429, { error: 'Trois appareils sont déjà prévenus.' }];
  await env.VEILLE.put(name, JSON.stringify({ endpoint }), { expirationTtl: 180 * 86400 }); return [200, { ok: true }];
}
export async function etat(env, site, now = Date.now(), branche) {
  if (mem && now - mem.t < GARDE && now >= mem.t) return mem;
  const [a, b] = await Promise.all([essaie(TESTS, env, site, now), essaie(PLUS, env, site, now, branche)]); mem = { t: now, l: [...a, ...b] }; return mem;
}
