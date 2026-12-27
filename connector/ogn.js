// FLARM et autres balises légères, par l'Open Glider Network (réseau bénévole, licence ODbL) : écoute quelques secondes le flux public APRS autour d'un point, sans compte, en lecture seule.
// Règles du réseau : un appareil qui refuse d'être suivi (balise ou annuaire DDB) n'est jamais montré ; rien n'est gardé plus d'une minute. Annuaire illisible : l'appareil n'est pas montré non plus.
export const ECOUTE = 5000;   // ms : un FLARM reçu passe toutes les 3 s environ
const TYPES = { 1: 'Planeur', 2: 'Remorqueur', 3: 'Hélicoptère', 4: 'Parachutiste', 5: 'Largueur', 6: 'Delta', 7: 'Parapente', 11: 'Ballon', 12: 'Dirigeable', 13: 'Drone' }, DDB = 'https://ddb.glidernet.org/download/?j=1&device_id=';
const RE = /^[^>]+>([A-Z0-9]+),[^:]*:[/@!=](\d{2})(\d{2})(\d{2})h(\d{2})(\d{2}\.\d{2})([NS]).(\d{3})(\d{2}\.\d{2})([EW]).(?:(\d{3})\/(\d{3}))?(?:\/A=(-?\d{5,6}))?/;
// une ligne du flux ; null : autre message, obstacle, ou appareil qui refuse d'être suivi
export function ligne(s, now = Date.now()) {
  const m = RE.exec(s), id = / id([0-9A-F]{2})([0-9A-F]{6})\b/.exec(s); if (!m || !id) return null;
  const f = parseInt(id[1], 16), ty = (f >> 2) & 15; if (f & 0xC0 || ty >= 14) return null;   // discrétion, « ne pas suivre », véhicule au sol et obstacle
  const w = / !W(\d)(\d)!/.exec(s) || [0, 0, 0], deg = (d, mn, plus, neg) => (neg ? -1 : 1) * (+d + (+mn + plus / 1000) / 60), vs = / ([+-]\d+)fpm/.exec(s), adsb = m[1] === 'OGADSB', fl = / FL(\d+\.\d+)/.exec(s), ind = / A\d:([A-Z0-9]{2,8})\b/.exec(s);
  const j = new Date(now); let t = Date.UTC(j.getUTCFullYear(), j.getUTCMonth(), j.getUTCDate(), +m[2], +m[3], +m[4]); if (t - now > 432e5) t -= 864e5;
  const gps = m[13] == null ? null : +m[13];
  return { h: id[2].toLowerCase(), r: ind ? ind[1] : '', ty: TYPES[ty] || '', sol: false, alt: adsb && fl ? Math.round(+fl[1] * 100) : gps, ...(adsb && fl ? {} : { g: 1 }), gs: m[12] == null ? null : +m[12], trk: m[12] == null || +m[12] < 1 ? null : +m[11] % 360, vs: vs ? +vs[1] : null, la: deg(m[5], m[6], +w[1], m[7] === 'S'), lo: deg(m[8], m[9], +w[2], m[10] === 'W'), t: Math.min(t, now), adsb };
}
const connus = new Map();   // annuaire : appareil → { r, m } ou null (refuse d'être suivi)
async function annuaire(L) {
  const a = [...new Set(L.map((x) => x.h))].filter((h) => !connus.has(h)).slice(0, 100); if (!a.length) return;
  const r = await fetch(DDB + a.map((h) => h.toUpperCase()).join(','), { headers: { 'User-Agent': 'aero-meteo-webcams-ouest' }, signal: AbortSignal.timeout(3000) }); if (!r.ok) throw new Error(`annuaire ${r.status}`);
  const D = new Map(((await r.json()).devices || []).map((d) => [String(d.device_id).toLowerCase(), d])); if (connus.size > 3000) connus.clear();
  for (const h of a) { const d = D.get(h); connus.set(h, !d ? { r: '', m: '' } : d.tracked !== 'Y' ? null : d.identified === 'Y' ? { r: String(d.registration || '').slice(0, 10), m: String(d.aircraft_model || '').slice(0, 16) } : { r: '', m: '' }); }
}
async function flux(la, lo, nm, branche) {
  const connect = branche || (await import('cloudflare:sockets')).connect, s = connect({ hostname: 'aprs.glidernet.org', port: 14580 }), P = new Map(), lit = s.readable.getReader(), dec = new TextDecoder(); let reste = '', accueil = false, fini = false;
  const stop = setTimeout(() => { fini = true; Promise.resolve(s.close()).catch(() => {}); }, ECOUTE);
  try {
    const w = s.writable.getWriter(); await w.write(new TextEncoder().encode(`user AMW${Math.floor(Math.random() * 1e5)} pass -1 vers aero-meteo 1 filter r/${la}/${lo}/${Math.round(nm * 1.852)}\r\n`)); w.releaseLock();
    for (;;) { const { done, value } = await lit.read(); if (done) break; reste += dec.decode(value, { stream: true }); const L = reste.split('\n'); reste = L.pop().slice(-600); for (const x of L) { if (x[0] === '#') { if (/logresp/.test(x)) accueil = true; continue; } const p = ligne(x); if (p) P.set(p.h, p); } }
  } catch (e) { if (!fini) throw e; } finally { clearTimeout(stop); if (!fini) Promise.resolve(s.close()).catch(() => {}); }   // fermé par nous : fin normale
  if (!accueil) throw new Error('flux muet');
  return [...P.values()];
}
export async function ogn(la, lo, nm, branche) {
  const L = await flux(la, lo, nm, branche).catch(() => flux(la, lo, nm, branche)); await annuaire(L);   // connexion perdue : un deuxième essai
  return L.filter((x) => connus.get(x.h)).map((x) => ({ ...x, r: connus.get(x.h).r || x.r, ty: connus.get(x.h).m || x.ty }));
}
