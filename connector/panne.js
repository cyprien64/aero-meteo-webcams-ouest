// Pannes du site signalées toutes seules, avec l'accord du pilote (redesign/panne.js) : le texte de l'erreur, le fichier, la version et la famille d'appareil. Ni nom, ni position, ni vol.
// POST /panne { m, f, v, n } ; GET /panne → { l: [{ m, f, v, n, x, t }] }. Gardées 30 jours dans une boîte (boite.js), une ligne par panne différente. La liste se lit sans code : rien n'y est personnel.
import { ecris, empreinte, releve, trop } from './boite.js';
const ID = 'p:pannes', VIE = 30 * 86400, MAXI = 38, net = (s, n) => String(s || '').replace(/[\u0000-\u001f<>]/g, ' ').trim().slice(0, n);
export async function panne(req, env, H) {
  const out = (o, s = 200) => Response.json(o, { status: s, headers: { ...H, 'Cache-Control': 'no-store' } });
  if (!env || !env.BOITE) return out({ error: 'Pas encore installé.' }, 503);
  if (await trop(env, req)) return out({ error: 'Trop de demandes.' }, 429);
  try {
    const L = async () => (await releve(env, ID)).l.map((x) => ({ a: x.a, t: x.t, ...JSON.parse(x.d) }));
    if (req.method === 'GET') return out({ l: (await L()).map(({ a, ...x }) => x).sort((x, y) => y.t - x.t) });
    if (req.method !== 'POST') return out({ error: 'GET ou POST attendu' }, 405);
    const t = await req.text(); let o; try { o = t.length < 1500 ? JSON.parse(t) : null; } catch { o = null; }
    const d = o && { m: net(o.m, 200), f: net(o.f, 60), v: net(o.v, 8), n: net(o.n, 30) }; if (!d || !d.m) return out({ error: 'Demande illisible.' }, 400);
    const a = await empreinte(`panne:${d.m}|${d.f}|${d.v}`), l = await L(), vu = l.find((x) => x.a === a);
    if (!vu && l.length >= MAXI) await ecris(env, ID, { quoi: 'retire', a: l[0].a });   // la plus ancienne laisse la place
    const [s] = await ecris(env, ID, { quoi: '', a, d: JSON.stringify({ ...d, x: (vu ? vu.x : 0) + 1 }), vie: VIE }); return out({ ok: s === 200 }, s);
  } catch (e) { console.error('panne', e && e.message); return out({ error: 'Service indisponible.' }, 503); }
}
