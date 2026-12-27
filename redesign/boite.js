/* Boîtes partagées (connector/boite.js) : un code de 22 caractères donne à la fois l'adresse, le droit d'écrire et la clé de lecture.
   Tout est chiffré ici (AES-GCM, après compression) : le serveur ne reçoit ni le code, ni la clé. Un usage = une boîte différente, même avec le même code. */
(function () {
  const URL_B = 'https://aero-meteo-mcp.aero-meteo-ouest.workers.dev/boite', txt = new TextEncoder(), CODE = /^[\w-]{22}$/;
  const b64 = (b) => { let s = ''; for (let i = 0; i < b.length; i += 32768) s += String.fromCharCode(...b.subarray(i, i + 32768)); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
  const octets = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0)), sort = (n) => b64(crypto.getRandomValues(new Uint8Array(n)));
  const emp = async (s) => new Uint8Array(await crypto.subtle.digest('SHA-256', txt.encode(s)));
  // un code collé peut être le lien entier : on prend ce qui suit le mot attendu
  const code = (s, mot) => { const t = String(s || '').trim(), m = new RegExp(`#${mot}=([\\w-]{22})(?![\\w-])`).exec(t); return m ? m[1] : CODE.test(t) ? t : ''; };
  console.assert(code(`https://x/map.html?skin=redesign#lier=${'a'.repeat(22)}`, 'lier') === 'a'.repeat(22) && code(` ${'b'.repeat(22)} `, 'lier') === 'b'.repeat(22) && code(`#groupe=${'a'.repeat(22)}`, 'lier') === '' && code('x', 'lier') === '' && code(`#lier=${'a'.repeat(30)}`, 'lier') === '', 'code : lien entier, code seul, autre lien');

  const tasse = async (b, C) => new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(C)).arrayBuffer());
  async function chiffre(o, k) {
    let b = txt.encode(JSON.stringify(o)), z = 0; if (window.CompressionStream && b.length > 1000) { b = await tasse(b, new CompressionStream('gzip')); z = 1; }
    const iv = crypto.getRandomValues(new Uint8Array(12)), p = new Uint8Array(1 + b.length); p[0] = z; p.set(b, 1);
    const c = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, k, p)), t = new Uint8Array(12 + c.length); t.set(iv); t.set(c, 12); return b64(t);
  }
  async function lit(d, k) { const t = octets(d), p = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: t.slice(0, 12) }, k, t.slice(12))), b = p.slice(1); return JSON.parse(new TextDecoder().decode(p[0] ? await tasse(b, new DecompressionStream('gzip')) : b)); }

  async function demande(quoi, o) {
    const r = await fetch(`${URL_B}${quoi}`, o ? { method: 'POST', body: JSON.stringify(o) } : { cache: 'no-store' }).catch(() => { throw new Error('Pas de réseau : réessaie avec une connexion.'); }), d = await r.json().catch(() => ({}));
    if (r.status === 409 && 't' in d) return { conflit: true };
    if (!r.ok || (o ? d.ok !== true : !Array.isArray(d.l))) throw new Error([409, 413, 429].includes(r.status) ? d.error : 'Le service de partage n\'est pas encore en ligne.');   // ancien serveur : il répond 200 sans « ok »
    return d;
  }
  // boîte d'un code pour un usage ; moi(jeton) : adresse d'auteur, pour reconnaître ses propres messages
  async function ouvre(c, usage) {
    if (!CODE.test(c)) throw new Error('Code illisible.');
    const secret = b64(await emp(`secret:${usage}:${c}`)), k = await crypto.subtle.importKey('raw', await emp(`cle:${usage}:${c}`), 'AES-GCM', false, ['encrypt', 'decrypt']), id = b64(await emp(`boite:${secret}`)).slice(0, 22);
    return {
      moi: async (jeton) => b64(await emp(`auteur:${jeton}`)).slice(0, 22),
      // messages lisibles seulement : un message abîmé ou d'une autre version est ignoré ; age : en ms, d'après l'heure du serveur
      async lis() { const d = await demande(`/${id}`), L = await Promise.all(d.l.map((x) => lit(x.d, k).then((o) => ({ a: x.a, t: x.t, age: d.t - x.t, o }), (e) => { console.warn('boîte', e.name); return null; }))); return L.filter((x) => x && x.o && typeof x.o === 'object'); },
      ecris: async (o, { jeton, vie, si }) => demande('', { secret, jeton, d: await chiffre(o, k), vie, si }),
      retire: (jeton) => demande('/retire', { secret, jeton }), vide: () => demande('/vide', { secret }),
    };
  }
  const jetonDe = async (c, usage) => b64(await emp(`jeton:${usage}:${c}`));   // auteur commun à tous les appareils d'un même code
  const lien = (mot, c) => { const u = new URL('map.html', location.href); return `${u.origin}${u.pathname}?skin=redesign#${mot}=${c}`; };
  // feuille de partage du téléphone, sinon copie ; dit : écrit le résultat
  async function donne(titre, texte, url, dit) {
    try { if (navigator.share) await navigator.share({ title: titre, text: texte, url }); else { await navigator.clipboard.writeText(url); dit('Lien copié.'); } } catch (x) { if (x.name !== 'AbortError') dit('Copie impossible : sélectionne le lien ci-dessus.', true); }
  }
  window.AWW_boite = { sort, code, ouvre, jetonDe, lien, donne };
})();
