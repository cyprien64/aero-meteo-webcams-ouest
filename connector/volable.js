// Alerte « volable » : prévient quand la prévision d'un jour choisi devient bonne pour les terrains du pilote, et quand elle ne l'est plus. Passe toutes les 30 min avec la surveillance (veille.js).
// Gardé dans KV (liaison VEILLE), préfixe w:, jusqu'à la fin du créneau : adresse de notification, terrains, heures, minimums. Ni nom, ni avion.
// Mêmes seuils que « VFR favorable » sur le site (wxLevel, prep-meteo.js), plus les minimums du pilote. Une donnée absente ou trop vieille n'est jamais comptée comme bonne.
const MAX = 12, TERRAINS = 10, H = 36e5;   // shortcut: 12 alertes et 10 terrains différents en tout (offre gratuite : 50 appels sortants par passage), à passer à une file Queues au-delà
const fini = (x) => typeof x === 'number' && Number.isFinite(x), min = (x) => (x === '' || x == null || !Number.isFinite(+x) || +x < 0 ? null : +x);

export function lireAlerte(o, now = Date.now()) {
  const ids = [...new Set([].concat((o && o.ids) || []))], m = (o && o.mins) || {};
  if (!o || !ids.length || ids.length > 3 || !ids.every((x) => /^LF[A-Z0-9]{2}$/.test(x)) || !fini(o.de) || !fini(o.a) || !(o.a > now) || !(o.a - o.de >= H && o.a - o.de <= 16 * H) || o.a - now > 15 * 24 * H || ![1, 2, 3, 4, 5, 6].includes(o.duree) || o.duree * H > o.a - o.de) return null;
  return { ids, de: o.de, a: o.a, duree: o.duree, mins: { ceil: min(m.ceil), vis: min(m.vis), wind: min(m.wind) } };
}
// une heure de prévision : null si elle est incomplète, false si elle est mauvaise, true si elle est bonne
export function bonne(p, i, m) {
  const [vis, bas, base, raf, vent, pluie, code] = ['vis', 'bas', 'base', 'raf', 'vent', 'pluie', 'code'].map((k) => (p[k] || [])[i]), couvert = bas >= 50;
  if ((fini(vis) && vis < Math.max(80, (m.vis || 0) * 10)) || raf >= 25 || (m.wind != null && Math.max(raf || 0, vent || 0) > m.wind) || pluie >= 1 || code >= 95 || (couvert && fini(base) && base * 100 < Math.max(2000, m.ceil || 0))) return false;
  return [vis, bas, raf, vent, pluie, code].every(fini) && (!couvert || fini(base)) ? true : null;
}
// plus longue suite d'heures bonnes à tous les terrains : { etat: 'oui' | 'non' | 'attente', de, a } ; attente : jour pas encore prévu, donnée absente ou prévision de plus de 12 h
export function cherche(v, P, now = Date.now()) {
  let best = null, cur = null, trou = false;
  for (let t = Math.max(Math.ceil(v.de / H) * H, Math.ceil(now / H) * H); t + H <= v.a; t += H) {
    const R = v.ids.map((id) => { const p = P[id], i = p ? Math.round((t - Date.parse(`${p.s}Z`)) / H) : -1; return p && now - Date.parse(p.g) <= 12 * H && i >= 0 ? bonne(p, i, v.mins) : null; });
    if (R.every((x) => x === true)) { cur = cur ? { de: cur.de, a: t + H } : { de: t, a: t + H }; if (!best || cur.a - cur.de > best.a - best.de) best = cur; } else { cur = null; if (!R.includes(false)) trou = true; }
  }
  return best && best.a - best.de >= v.duree * H ? { etat: 'oui', ...best } : { etat: trou ? 'attente' : 'non' };
}
const paris = (t, o) => new Date(t).toLocaleString('fr-FR', { timeZone: 'Europe/Paris', ...o }), heure = (t) => paris(t, { hour: 'numeric', minute: '2-digit' }).replace(':', ' h ').replace(' h 00', ' h');
// message à envoyer quand l'état change ; '' : rien à dire
export function texte(v, r) {
  const jour = paris(v.de, { weekday: 'long', day: 'numeric', month: 'long' }), ou = v.ids.join(', ');
  if (r.etat === 'oui' && v.etat !== 'oui') return `${ou} : prévision favorable ${jour}, de ${heure(r.de)} à ${heure(r.a)} (heure de Paris), selon tes minimums. À confirmer par une vraie préparation.`;
  return r.etat === 'non' && v.etat === 'oui' ? `${ou} : la prévision de ${jour} n'est plus favorable selon tes minimums.` : '';
}

export async function passageVolable(env, site, pousse, now = Date.now()) {
  const L = (await env.VEILLE.list({ prefix: 'w:', limit: MAX })).keys; if (!L.length) return 0;
  const V = (await Promise.all(L.map(async ({ name }) => [name, await env.VEILLE.get(name, 'json')]))).filter(([, v]) => v), ids = [...new Set(V.flatMap(([, v]) => v.ids))].slice(0, TERRAINS), P = {}; let n = 0;
  await Promise.all(ids.map(async (id) => { try { const r = await fetch(`${site}/data/live/prev/${id}.json`); if (!r.ok) throw new Error(`HTTP ${r.status}`); P[id] = await r.json(); } catch (e) { console.error('volable', id, e.message); } }));
  for (const [name, v] of V) {
    try {
      if (v.a <= now) { await env.VEILLE.delete(name); continue; }
      const r = cherche(v, P, now), t = texte(v, r); if (!t) continue;   // « attente » après « oui » : donnée en panne, on ne dit pas que c'est mauvais
      const etat = await pousse(v.endpoint, t); if (etat === 'retire') { await env.VEILLE.delete(name); continue; }
      n++; await env.VEILLE.put(name, JSON.stringify({ ...v, etat: r.etat }), { expiration: Math.floor(v.a / 1000) + 3600 });
    } catch (e) { console.error('volable', e.message); }   // push refusé : état non enregistré, nouvel essai au passage suivant
  }
  return n;
}
// demandes du site : quoi = '' (créer), 'stop' ; cle = empreinte de l'adresse de notification
export async function volable(quoi, o, cle, env) {
  if (quoi === 'stop') { if (!fini(o.de)) return [400, { error: 'Demande illisible.' }]; await env.VEILLE.delete(`w:${cle}:${o.de}`); return [200, { ok: true }]; }
  const v = lireAlerte(o); if (!v) return [400, { error: 'Alerte impossible : 3 terrains français au plus, dans les 15 jours.' }];
  const L = (await env.VEILLE.list({ prefix: 'w:', limit: 100 })).keys, name = `w:${cle}:${v.de}`; if (L.length >= MAX && !L.some((x) => x.name === name)) return [429, { error: 'Trop d\'alertes en cours sur le site : supprimes-en une, ou réessaie demain.' }];
  await env.VEILLE.put(name, JSON.stringify({ ...v, endpoint: o.endpoint, etat: '' }), { expiration: Math.floor(v.a / 1000) + 3600 }); return [200, { ok: true }];
}
