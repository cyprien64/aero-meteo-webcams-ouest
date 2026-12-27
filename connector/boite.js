// Boîte partagée entre quelques appareils : mes appareils, mon groupe de pilotes, mon instructeur, un proche. Chaque message est déjà chiffré par le site (AES-GCM) : ce serveur ne peut rien lire.
// Une boîte = un Durable Object (stockage SQLite, offre gratuite : 100 000 lignes écrites par jour, contre 1 000 pour KV). Son adresse est l'empreinte du secret du lien.
// Lire demande l'adresse ; écrire demande le secret ; remplacer ou retirer un message demande en plus le jeton de celui qui l'a écrit. Tout s'efface seul à la fin de sa durée de vie.
const MAXI = 40, TAILLE = 1.2e6, TOTAL = 4e6, COURT = 600, LONG = 90 * 86400;   // messages par boîte, caractères par message et par boîte, durée de vie en secondes
const b64 = (b) => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export const empreinte = async (t) => b64(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t))).slice(0, 22);
const SECRET = /^[\w-]{43}$/, ADRESSE = /^[\w-]{22}$/;
const rep = (o, status = 200, H = {}) => Response.json(o, { status, headers: { ...H, 'Cache-Control': 'no-store' } });

// garde en mémoire et sur disque : m(a = auteur, d = message chiffré, t = écrit le, fin = effacé le), dates en ms
export class Boite {
  constructor(etat) { this.e = etat; this.q = etat.storage.sql; this.q.exec('CREATE TABLE IF NOT EXISTS m (a TEXT PRIMARY KEY, d TEXT NOT NULL, t INTEGER NOT NULL, fin INTEGER NOT NULL) WITHOUT ROWID'); }
  lis(now) { return this.q.exec('SELECT a, d, t FROM m WHERE fin > ? ORDER BY t', now).toArray(); }
  async fetch(req) {
    const now = Date.now(); if (req.method === 'GET') return rep({ l: this.lis(now), t: now });
    const o = await req.json();
    if (o.quoi === 'vide') { await this.e.storage.deleteAlarm(); this.q.exec('DELETE FROM m'); return rep({ ok: true }); }
    if (o.quoi === 'retire') { this.q.exec('DELETE FROM m WHERE a = ?', o.a); return rep({ ok: true }); }
    this.q.exec('DELETE FROM m WHERE fin <= ?', now);
    const L = this.lis(now), vieux = L.find((x) => x.a === o.a);
    if (o.si !== undefined && (vieux ? vieux.t : 0) !== o.si) return rep({ error: 'Modifié entre-temps.', t: vieux ? vieux.t : 0 }, 409);   // deux appareils en même temps : rien d'écrasé
    if (!vieux && L.length >= MAXI) return rep({ error: 'Boîte pleine.' }, 409);
    if (L.reduce((s, x) => s + (x.a === o.a ? 0 : x.d.length), o.d.length) > TOTAL) return rep({ error: 'Boîte pleine.' }, 413);
    const t = Math.max(now, vieux ? vieux.t + 1 : 0), fin = now + o.vie * 1000;
    this.q.exec('INSERT OR REPLACE INTO m (a, d, t, fin) VALUES (?, ?, ?, ?)', o.a, o.d, t, fin);
    if (!(await this.e.storage.getAlarm())) await this.e.storage.setAlarm(fin);
    return rep({ ok: true, t });
  }
  // réveil : efface ce qui est terminé, puis attend le suivant ; boîte vide : plus rien n'est gardé
  async alarm() { this.q.exec('DELETE FROM m WHERE fin <= ?', Date.now()); const [{ f }] = this.q.exec('SELECT MIN(fin) AS f FROM m').toArray(); if (f) await this.e.storage.setAlarm(f); }
}

// trop de demandes depuis une même connexion ; sans la liaison (ancien réglage) : pas de limite ici
export const trop = async (env, req) => !!env.LIMITE && !(await env.LIMITE.limit({ key: req.headers.get('CF-Connecting-IP') || '?' })).success;
const appelle = (env, id, o) => env.BOITE.get(env.BOITE.idFromName(id)).fetch('https://boite/', o ? { method: 'POST', body: JSON.stringify(o) } : undefined);
export async function ecris(env, id, o) { const r = await appelle(env, id, o); return [r.status, await r.json()]; }
export const releve = async (env, id) => (await appelle(env, id)).json();

export async function boite(req, env, H) {
  const out = (o, s) => rep(o, s, H), quoi = new URL(req.url).pathname.replace(/^\/boite\/?/, '');
  if (!env || !env.BOITE) return out({ error: 'Partage pas encore installé.' }, 503);
  if (await trop(env, req)) return out({ error: 'Trop de demandes : réessaie dans une minute.' }, 429);
  try {
    if (req.method === 'GET') return ADRESSE.test(quoi) ? out(await releve(env, quoi)) : out({ error: 'Adresse illisible.' }, 404);
    if (req.method !== 'POST') return out({ error: 'GET ou POST attendu' }, 405);
    const long = +req.headers.get('Content-Length') || 0; if (long > TAILLE + 500) return out({ error: 'Message trop gros.' }, 413);
    const t = await req.text(); if (t.length > TAILLE + 500) return out({ error: 'Message trop gros.' }, 413);
    let o; try { o = JSON.parse(t); } catch { o = null; }
    if (!o || !SECRET.test(o.secret || '') || !['', 'retire', 'vide'].includes(quoi) || (quoi !== 'vide' && !SECRET.test(o.jeton || ''))) return out({ error: 'Demande illisible.' }, 400);
    if (!quoi && (typeof o.d !== 'string' || !/^[\w-]{40,}$/.test(o.d) || !(o.vie >= COURT && o.vie <= LONG) || (o.si !== undefined && !Number.isFinite(o.si)))) return out({ error: 'Demande illisible.' }, 400);
    const id = await empreinte(`boite:${o.secret}`), a = o.jeton && await empreinte(`auteur:${o.jeton}`);
    const [s, r] = await ecris(env, id, { quoi, a, d: o.d, vie: Math.round(o.vie), si: o.si }); return out({ ...r, id, a }, s);
  } catch (e) { console.error('boite', e && e.message); return out({ error: 'Service indisponible ou quota gratuit du jour atteint.' }, 503); }
}
