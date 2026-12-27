// Ce qui complète la surveillance d'un vol (veille.js) : METAR sous les minimums, SIGMET près de la route, point du matin. Calcul seul : ni réseau ni stockage.
// Une donnée absente ou trop vieille n'est jamais comptée comme bonne ; elle ne fait pas non plus d'alerte « ça va mieux ».
const H = 36e5, NM = 60, PRES = 30, HAUT = 10000;   // SIGMET signalé à moins de 30 NM de la route directe, sauf s'il commence au-dessus de 10 000 ft
const num = (x) => (x === '' || x == null || !Number.isFinite(+x) || +x < 0 ? null : +x);
export const AVANCES = [3, 6, 12, 24];

// réglages envoyés par le site ; pts : position de chaque terrain, dans l'ordre du vol
export function reglages(o, ids) {
  const m = o.mins || {}, pts = Array.isArray(o.pts) && o.pts.length === ids.length && o.pts.every((p) => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite) && Math.abs(p[0]) <= 90 && Math.abs(p[1]) <= 180) ? o.pts : null;
  return { avance: AVANCES.includes(o.avance) ? o.avance : 6, matin: Number.isInteger(o.matin) && o.matin >= 4 && o.matin <= 11 ? o.matin : null, mins: { ceil: num(m.ceil), vis: num(m.vis), wind: num(m.wind) }, pts };
}
// METAR lu dans son texte ; null : absent, illisible ou de plus de 90 min
export function lisMetar(m, now) {
  const r = m && String(m.rawOb || '').split(/ (?:RMK|TEMPO|BECMG|NOSIG)\b/)[0]; if (!r || !(now - m.obsTime * 1e3 <= 1.5 * H)) return null;
  const w = / (?:\d{3}|VRB)(\d{2,3})(?:G(\d{2,3}))?KT/.exec(r), cavok = /\bCAVOK\b/.test(r), v = / (\d{4})(?:NDV)?(?= )/.exec(r.replace(/ \d{6}Z/, '')), pl = [...r.matchAll(/\b(?:BKN|OVC|VV)(\d{3})/g)].map((x) => +x[1] * 100), nuages = cavok || /\b(FEW|SCT|BKN|OVC|NSC|NCD|SKC|CLR|VV)/.test(r);
  return { vent: w ? +w[1] : null, raf: w && w[2] ? +w[2] : null, vis: cavok ? 10000 : v ? (v[1] === '9999' ? 10000 : +v[1]) : null, plafond: pl.length ? Math.min(...pl) : null, nuages, ts: / [+-]?(?:VC)?TS/.test(r) };
}
// ce qui est sous les minimums du pilote, ou sous « VFR favorable » du site (8 km, 2 000 ft, rafales 25 kt) ; [] : rien
export function sous(x, m) {
  const out = [], vent = Math.max(x.vent || 0, x.raf || 0);
  if (x.ts) out.push('orage');
  if (x.vis != null && x.vis < Math.max(8000, (m.vis || 0) * 1000)) out.push(`visibilité ${x.vis >= 5000 ? `${Math.floor(x.vis / 1000)} km` : `${x.vis} m`}`);
  if (x.plafond != null && x.plafond < Math.max(2000, m.ceil || 0)) out.push(`plafond ${x.plafond} ft`);
  if ((x.raf || 0) >= 25 || (m.wind != null && vent > m.wind)) out.push(`vent ${x.vent} kt${x.raf ? `, rafales ${x.raf}` : ''}`);
  return out;
}
const dans = ([y, x], P) => { let d = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) { const [a, b] = P[i], [c, e] = P[j]; if ((b > x) !== (e > x) && y < ((c - a) * (x - b)) / (e - b) + a) d = !d; } return d; };
// distance en NM d'un point à un segment (petites distances)
const segment = (p, a, b) => { const k = Math.cos(p[0] * Math.PI / 180), X = (q) => (q[1] - p[1]) * k * NM, Y = (q) => (q[0] - p[0]) * NM, dx = X(b) - X(a), dy = Y(b) - Y(a), l = dx * dx + dy * dy, t = l ? Math.max(0, Math.min(1, -(X(a) * dx + Y(a) * dy) / l)) : 0; return Math.hypot(X(a) + t * dx, Y(a) + t * dy); };
export function pres(pts, P, nm = PRES) {
  for (let i = 0; i < pts.length; i++) { const a = pts[i], b = pts[i + 1] || a, n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) * 6)); for (let k = 0; k <= n; k++) { const p = [a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n]; if (dans(p, P) || P.some((q, j) => segment(p, q, P[(j + 1) % P.length]) <= nm)) return true; } }
  return false;
}
const QUOI = { TS: 'orages', TURB: 'turbulence', ICE: 'givrage', ICING: 'givrage', MTW: 'ondes', VA: 'cendres volcaniques' };
// SIGMET valables pendant le vol et proches de la route ; zone illisible : gardé pour les régions françaises, et dit
export const sigmets = (v, S) => (v.pts ? S.filter((s) => s.to * 1e3 > v.dep - H && s.from * 1e3 < v.dep + 4 * H && !(s.base >= HAUT) && ((s.polys || []).length ? s.polys.some((P) => pres(v.pts, P)) : /^LF/.test(s.fir))).map((s) => ({ k: `${s.fir} ${(/SIGMET (\S+)/.exec(s.raw || '') || ['', s.from])[1]}`, t: `SIGMET ${s.fir} ${QUOI[s.hz] || s.hz || ''}`.trim() + ((s.polys || []).length ? '' : ' (zone à lire sur aviation.meteo.fr)') })) : []);

// nouveautés à dire ; met (terrains déjà signalés) et sig (SIGMET déjà signalés) sont à garder pour le passage suivant
export function meteo(v, M, S, now) {
  const met = { ...v.met }, sig = v.sig || [], out = []; if ((v.dep - now) / H > (v.avance || 6)) return { out, met, sig };
  if (M) for (const i of v.ids) { const x = lisMetar(M.find((m) => m.icaoId === i), now); if (!x) continue; const s = sous(x, v.mins || {}); if (s.length && !met[i]) out.push(`METAR ${i} : ${s.join(', ')}`); met[i] = s.length > 0; }
  const N = S ? sigmets(v, S).filter((s) => !sig.includes(s.k)) : []; out.push(...N.map((s) => s.t)); return { out, met, sig: [...sig, ...N.map((s) => s.k)].slice(-20) };
}
const paris = (t, o) => new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', ...o }).format(t), jour = (t) => paris(t, { dateStyle: 'short' });
// point du matin : le jour du vol, à partir de l'heure choisie (heure de Paris), une seule fois ; '' : pas maintenant
export function matin(v, M, S, now) {
  if (v.matin == null || v.fait || jour(now) !== jour(v.dep) || parseInt(paris(now, { hour: '2-digit', hourCycle: 'h23' }), 10) < v.matin) return '';
  const T = v.ids.map((i) => { const x = M && lisMetar(M.find((m) => m.icaoId === i), now); if (!x) return `${i} sans METAR récent`; const s = sous(x, v.mins || {}); return `${i} ${s.length ? s.join(', ') : x.vis != null && x.nuages && x.vent != null ? 'rien sous tes minimums' : 'METAR incomplet'}`; }), g = S && v.pts ? sigmets(v, S) : null;
  return `Point du matin : ${T.join(' ; ')}. ${g ? (g.length ? `${g.map((s) => s.t).join(', ')}.` : 'Pas de SIGMET lu près de la route.') : 'SIGMET non lus.'}${v.nn ? ` ${v.nn} NOTAM nouveau${v.nn > 1 ? 'x' : ''} depuis ton inscription.` : ''}`;
}
