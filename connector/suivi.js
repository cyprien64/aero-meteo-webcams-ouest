// Suivi d'un vol par un proche : garde la dernière position envoyée par le téléphone du pilote, déjà chiffrée (AES-GCM). La clé reste dans le lien partagé (après #) : ce serveur ne peut rien lire.
// Gardé dans une boîte (boite.js) ou, tant qu'elle n'est pas installée, dans KV (liaison VEILLE, préfixe s:) ; effacé 2 h après la fin du vol, 6 h après la dernière position, ou tout de suite à la demande du pilote.
// Seul le téléphone qui a créé le lien peut écrire : l'adresse du suivi est l'empreinte de son jeton secret.
import { ecris, releve, trop } from './boite.js';
const VIE = 6 * 3600, FIN = 2 * 3600, TAILLE = 6000, PAR_HEURE = 60;
const b64 = (b) => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export const adresse = async (jeton) => b64(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`suivi:${jeton}`))).slice(0, 22);
// compteur en mémoire, propre à chaque instance du Worker : la vraie limite par connexion est celle de Cloudflare (liaison LIMITE)
const ecrits = new Map(); let heure = '';

export async function suivi(req, env, H) {
  const out = (o, status = 200) => Response.json(o, { status, headers: { ...H, 'Cache-Control': 'no-store' } }), quoi = new URL(req.url).pathname.replace(/^\/suivi\/?/, '');
  if (!env || !(env.BOITE || env.VEILLE)) return out({ error: 'Suivi non installé.' }, 503);
  if (await trop(env, req)) return out({ error: 'Trop de demandes : réessaie dans une minute.' }, 429);
  const garde = env.BOITE ? { lis: async (id) => (await releve(env, `s:${id}`)).l[0] || null, ecris: async (id, d, vie) => { const [s, r] = await ecris(env, `s:${id}`, { quoi: '', a: 's', d, vie }); if (s !== 200) throw new Error(r.error); }, efface: (id) => ecris(env, `s:${id}`, { quoi: 'vide' }) }
    : { lis: (id) => env.VEILLE.get(`s:${id}`, 'json'), ecris: (id, d, vie) => env.VEILLE.put(`s:${id}`, JSON.stringify({ d }), { expirationTtl: vie }), efface: (id) => env.VEILLE.delete(`s:${id}`) };
  if (req.method === 'GET') { let v; try { v = /^[\w-]{22}$/.test(quoi) ? await garde.lis(quoi) : null; } catch (e) { console.error('suivi', e.message); return out({ error: 'Service indisponible.' }, 503); } return v ? out({ d: v.d }) : out({ error: 'Aucune position pour ce lien.' }, 404); }
  if (req.method !== 'POST') return out({ error: 'GET ou POST attendu' }, 405);
  const t = await req.text(); let o; try { o = t.length <= TAILLE + 200 ? JSON.parse(t) : null; } catch { o = null; }
  if (!o || typeof o.jeton !== 'string' || !/^[\w-]{43}$/.test(o.jeton)) return out({ error: 'Demande illisible.' }, 400);
  const id = await adresse(o.jeton);
  if (quoi === 'stop') { try { await garde.efface(id); return out({ ok: true }); } catch (e) { console.error('suivi', e.message); return out({ error: 'Service indisponible.' }, 503); } }
  if (quoi || typeof o.d !== 'string' || !/^[\w-]{40,}$/.test(o.d) || o.d.length > TAILLE) return out({ error: 'Demande illisible.' }, 400);
  const h = new Date().toISOString().slice(0, 13), ip = req.headers.get('CF-Connecting-IP') || '?'; if (h !== heure || ecrits.size > 5000) { heure = h; ecrits.clear(); }
  const n = ecrits.get(ip) || 0; if (n >= PAR_HEURE) return out({ error: 'Trop d\'envois : réessaie dans une heure.' }, 429); ecrits.set(ip, n + 1);
  try { await garde.ecris(id, o.d, o.fin === true ? FIN : VIE); } catch (e) { console.error('suivi', e.message); return out({ error: 'Quota gratuit du jour atteint.' }, 503); }
  return out({ ok: true, id });
}
