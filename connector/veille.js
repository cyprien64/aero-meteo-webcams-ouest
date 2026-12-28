// Surveillance d'un vol, même site fermé : toutes les 30 min (Cron Trigger), compare TAF et NOTAM publiés par le site avec ceux du dernier passage, et réveille le téléphone (Web Push).
// Aussi, si le pilote l'a réglé (alertes.js) : METAR sous ses minimums, SIGMET près de la route directe, point du matin.
// Gardé dans KV (liaison VEILLE) jusqu'à 1 h après le départ : adresse de notification, heure de départ, terrains et leur position, minimums, dernier TAF et numéros des NOTAM. Ni nom, ni avion, ni route détaillée.
// Le push est vide (rien à chiffrer) : le téléphone vient lire son message (POST /veille/lire). Clés VAPID créées ici au premier passage : personne n'a de clé à recopier.
import { volable, passageVolable } from './volable.js';
import { matin, meteo, reglages } from './alertes.js';
import { etat, passageEtat, prevenir } from './etat.js';
import { trop } from './boite.js';
const PAS = 30, MAX = 16;   // shortcut: 16 vols surveillés par passage (offre gratuite : 50 appels sortants, partagés avec volable.js et etat.js), à passer à une file Queues au-delà
const HOTES = /^https:\/\/([\w-]+\.)*(push\.apple\.com|fcm\.googleapis\.com|push\.services\.mozilla\.com|notify\.windows\.com)\//;   // jamais d'appel vers une autre adresse
const b64 = (b) => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''), txt = (s) => new TextEncoder().encode(s);
const cle = async (endpoint) => `v:${b64(await crypto.subtle.digest('SHA-256', txt(endpoint)))}`;
const EC = { name: 'ECDSA', namedCurve: 'P-256' };

// demande du site : null si elle n'est pas correcte
export function lireDemande(o, now = Date.now()) {
  const dep = Date.parse(o && o.dep), ids = [...new Set([].concat((o && o.ids) || []))];
  return o && typeof o.endpoint === 'string' && o.endpoint.length < 1000 && HOTES.test(o.endpoint) && dep > now && dep - now <= 48 * 36e5 && ids.length > 0 && ids.length <= 8 && ids.every((x) => /^[A-Z]{2}[A-Z0-9]{2}$/.test(x)) ? { endpoint: o.endpoint, dep, ids, ...reglages(o, ids) } : null;
}
// état publié pour ces terrains ; notam null : NOTAM de ce terrain non collectés
export const photo = (ids, taf, nt) => Object.fromEntries(ids.map((i) => [i, { taf: ((taf.data || []).find((x) => x.icaoId === i) || {}).rawTAF || '', notam: (nt.ok || []).includes(i) || (nt.ad || {})[i] ? ((nt.ad || {})[i] || []).map((n) => n.ref) : null }]));
// ce qui mérite un message : NOTAM nouveau ; TAF nouveau dans les 12 h avant le départ (avant, il change trop souvent) ; données du site arrêtées, une seule fois, dans les 6 h
export function nouveautes(v, p, ages, now = Date.now()) {
  const out = [], h = (v.dep - now) / 36e5; let nn = 0;
  for (const i of v.ids) {
    const a = v.vu[i] || {}, b = p[i], n = a.notam && b.notam ? b.notam.filter((r) => !a.notam.includes(r)) : [];
    nn += n.length; if (n.length) out.push(`${n.length > 1 ? `${n.length} nouveaux NOTAM` : 'nouveau NOTAM'} à ${i} (${n.slice(0, 2).join(', ')})`);
    if (h <= 12 && b.taf && b.taf !== a.taf) out.push(`nouveau TAF ${i}`);
  }
  const arret = h <= 6 && !(Math.max(...ages) <= 3 * 36e5);
  if (arret && !v.arret) out.push('les données du site ne sont plus à jour, vérifie sur SOFIA et aviation.meteo.fr');
  return { out, arret, nn };
}
async function cles(env, creer) {
  let k = await env.VEILLE.get('vapid', 'json');
  if (!k && creer) { const p = await crypto.subtle.generateKey(EC, true, ['sign', 'verify']); k = { pub: b64(await crypto.subtle.exportKey('raw', p.publicKey)), jwk: await crypto.subtle.exportKey('jwk', p.privateKey) }; await env.VEILLE.put('vapid', JSON.stringify(k)); }
  return k;
}
export async function jeton(endpoint, k, site, now = Date.now()) {   // JWT VAPID (RFC 8292), ES256
  const s = `${b64(txt(JSON.stringify({ typ: 'JWT', alg: 'ES256' })))}.${b64(txt(JSON.stringify({ aud: new URL(endpoint).origin, exp: Math.floor(now / 1000) + 12 * 3600, sub: site })))}`;
  return `${s}.${b64(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, await crypto.subtle.importKey('jwk', k.jwk, EC, false, ['sign']), txt(s)))}`;
}
// réveille un téléphone ; son service worker vient lire les textes, gardés par sujet (cinq au plus, 24 h) : un message n'en efface jamais un autre ; 'retire' : notification enlevée sur le téléphone
const SUJETS = ['vol', 'volable', 'pannes'], boite = async (endpoint, sujet) => `${(await cle(endpoint)).replace('v:', 'm:')}:${sujet}`;
async function pousse(env, k, site, endpoint, texte, now, sujet) {
  const m = await boite(endpoint, sujet), avant = ((await env.VEILLE.get(m, 'json')) || []).filter((x) => x.t > now - 864e5), ecrit = (l) => env.VEILLE.put(m, JSON.stringify(l), { expirationTtl: 86400 });
  await ecrit([...avant, { t: Math.max(now, ...avant.map((x) => x.t + 1)), x: texte }].slice(-5));   // avant le réveil : le téléphone lit aussitôt
  try { return await reveille(env, k, site, endpoint, now); } catch (e) { await ecrit(avant); throw e; }
}
async function reveille(env, k, site, endpoint, now) {
  const r = await fetch(endpoint, { method: 'POST', headers: { TTL: '7200', Urgency: 'high', Authorization: `vapid t=${await jeton(endpoint, k, site, now)}, k=${k.pub}` } });
  if (r.status === 404 || r.status === 410) { for (const s of SUJETS) await env.VEILLE.delete(await boite(endpoint, s)); return 'retire'; } if (!r.ok) throw new Error(`push : HTTP ${r.status}`); return 'ok';
}
export async function passageAlertes(env, site, now = Date.now()) { const k = await cles(env, true); return passageVolable(env, site, (e, t) => pousse(env, k, site, e, t, now, 'volable'), now); }
export async function passagePannes(env, site, now = Date.now()) { const k = await cles(env, true); return passageEtat(env, site, (e, t) => pousse(env, k, site, e, t, now, 'pannes'), now); }
const donnees = (site) => Promise.all(['taf', 'notam_idx'].map(async (n) => { const r = await fetch(`${site}/data/live/${n}.json`); if (!r.ok) throw new Error(`${n} : HTTP ${r.status}`); return r.json(); }));

export async function passage(env, site, now = Date.now()) {
  const k = await cles(env, true), L = (await env.VEILLE.list({ prefix: 'v:', limit: MAX })).keys; if (!L.length) return 0;
  let D = null; try { D = await donnees(site); } catch (e) { console.error('veille', e.message); }   // site injoignable : compte comme « données arrêtées », jamais comme « rien de neuf »
  // METAR et SIGMET : null s'ils manquent ou datent de plus de 2 h ; ce manque compte comme « données arrêtées »
  const [M, S] = await Promise.all(['metar', 'sigmet'].map(async (f) => { try { const r = await fetch(`${site}/data/live/${f}.json`); if (!r.ok) throw new Error(`HTTP ${r.status}`); const d = await r.json(); return now - Date.parse(d.generated) <= 72e5 && Array.isArray(d.data) ? d.data : null; } catch (e) { console.error('veille', f, e.message); return null; } }));
  const ages = [...(D ? D.map((d) => now - Date.parse(d.generated)) : [Infinity]), ...(M && S ? [] : [Infinity])], vieux = !D || D.some((d) => !(now - Date.parse(d.generated) <= 3 * 36e5)); let n = 0;
  await Promise.all(L.map(async ({ name }) => {
    try {
      const v = await env.VEILLE.get(name, 'json'); if (!v) return;
      if (v.dep <= now) { await env.VEILLE.delete(name); return; }
      const p = D ? photo(v.ids, ...D) : v.vu, { out, arret, nn } = nouveautes(v, p, ages, now), w = meteo(v, M, S, now); v.nn = (v.nn || 0) + nn; const pm = matin(v, M, S, now, vieux), garde = v.ids.some((i) => p[i].notam && !(v.vu[i] || {}).notam) || JSON.stringify([v.met || {}, v.sig || []]) !== JSON.stringify([w.met, w.sig]);
      out.push(...w.out); if (!out.length && !pm && !garde && arret === !!v.arret) return;
      for (const i of v.ids) v.vu[i] = { taf: (v.dep - now <= 12 * 36e5 && p[i].taf) || (v.vu[i] || {}).taf,   // plus de 12 h avant, un TAF changé n'est pas dit : ne pas le compter comme vu
        notam: p[i].notam || (v.vu[i] || {}).notam };
      v.arret = arret; v.met = w.met; v.sig = w.sig; if (pm) v.fait = 1; if (out.length || pm) v.msg = [pm, out.length ? `${out.join(', ')}.` : ''].filter(Boolean).join(' ');
      if (out.length || pm) { if (await pousse(env, k, site, v.endpoint, `Vol ${v.ids[0]} de ${new Date(v.dep).toISOString().slice(11, 16)}Z : ${v.msg} Ouvre « Je pars » pour revoir le vol.`, now, 'vol') === 'retire') { await env.VEILLE.delete(name); return; } n++; }   // refusé : rien d'enregistré, nouvel essai au passage suivant
      await env.VEILLE.put(name, JSON.stringify(v), { expiration: Math.floor(v.dep / 1000) + 3600 });
    } catch (e) { console.error('veille', e.message); }
  }));
  return n;
}

export async function veille(req, env, H, site) {
  const out = (o, status = 200) => Response.json(o, { status, headers: H }), quoi = new URL(req.url).pathname.replace(/^\/veille\/?/, '');
  if (!env || !env.VEILLE) return out({ error: 'Surveillance non installée.' }, 503);
  if (await trop(env, req)) return out({ error: 'Trop de demandes : réessaie dans une minute.' }, 429);
  if (quoi === 'cle' && req.method === 'GET') { const k = await cles(env, false); return k ? out({ cle: k.pub, pas: PAS }) : out({ error: 'Surveillance pas encore prête (30 min au plus après la mise en ligne).' }, 503); }
  if (quoi === 'etat' && req.method === 'GET') return out(await etat(env, site));
  if (req.method !== 'POST') return out({ error: 'POST attendu' }, 405);
  const t = await req.text(); let o; try { o = t.length < 3000 ? JSON.parse(t) : null; } catch { o = null; }
  if (!o || typeof o.endpoint !== 'string') return out({ error: 'Demande illisible.' }, 400);
  const name = await cle(o.endpoint);
  if (quoi === 'stop') { await env.VEILLE.delete(name); return out({ ok: true }); }
  if (quoi === 'lire') { const [v, ...L] = await Promise.all([env.VEILLE.get(name, 'json'), ...SUJETS.map(async (s) => ((await env.VEILLE.get(await boite(o.endpoint, s), 'json')) || []).map((x) => ({ s, ...x })))]), l = L.flat().sort((a, b) => a.t - b.t); return v || l.length ? out({ ...(v ? { msg: v.msg || '', dep: v.dep, ids: v.ids } : {}), l, texte: l.length ? l[l.length - 1].x : '' }) : out({ error: 'Aucun vol surveillé.' }, 404); }
  if (/^pannes(\/stop)?$/.test(quoi)) { if (o.endpoint.length >= 1000 || !HOTES.test(o.endpoint)) return out({ error: 'Demande illisible.' }, 400); const [s, r] = await prevenir(env, name.slice(2), o.endpoint, quoi !== 'pannes'); return out(r, s); }
  if (/^volable(\/stop)?$/.test(quoi)) { if (o.endpoint.length >= 1000 || !HOTES.test(o.endpoint)) return out({ error: 'Demande illisible.' }, 400); const [s, r] = await volable(quoi.slice(8), o, name.slice(2), env); return out(r, s); }
  const d = lireDemande(o); if (!d) return out({ error: 'Vol non surveillable : départ dans les 48 h, 8 terrains au plus.' }, 400);
  const V = (await env.VEILLE.list({ prefix: 'v:', limit: MAX })).keys; if (V.length >= MAX && !V.some((x) => x.name === name)) return out({ error: 'Trop de vols surveillés en ce moment : réessaie plus tard.' }, 429);
  try {
    const vu = photo(d.ids, ...await donnees(site)), a = await env.VEILLE.get(name, 'json'), suite = a && a.dep === d.dep && String(a.ids) === String(d.ids) ? { vu: a.vu, arret: a.arret, msg: a.msg, met: a.met, sig: a.sig, nn: a.nn, fait: a.fait } : { vu, arret: false, msg: '' };   // même vol, réglages changés : garder ce qui a déjà été vu, sinon un NOTAM paru entre deux passages serait avalé
    await env.VEILLE.put(name, JSON.stringify({ ...d, ...suite }), { expiration: Math.floor(d.dep / 1000) + 3600 }); return out({ ok: true, sans: d.ids.filter((i) => !vu[i].notam) }); }
  catch (e) { console.error('veille', e.message); return out({ error: 'Données du site injoignables : réessaie.' }, 502); }
}
