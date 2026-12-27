/* « Prévenir un proche » : lien privé vers la position du vol (suivi.html), un vol à la fois, seulement si le pilote l'a demandé pour ce vol.
   Tout est chiffré ici (AES-GCM) : la clé est dans la partie du lien après #, jamais envoyée au serveur (connector/suivi.js). Une position toutes les 2 min, page ouverte et réseau présent. */
(function () {
  const A = window.AWW, K = window.AWW_kit; if (!A || !K) return;
  const { esc, store } = A, URL_S = 'https://aero-meteo-mcp.aero-meteo-ouest.workers.dev/suivi', PAS = 120e3, REESSAI = 30e3, VIE = 12 * 36e5, POINTS = 40;
  const b64 = (b) => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''), octets = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0)), sort = (n) => b64(crypto.getRandomValues(new Uint8Array(n)));
  const nomT = (id) => { const a = A.aptByIcao[id]; return a ? a.name : id; };
  const rond = (p, n = 4) => p.map((x) => +(+x).toFixed(n));
  // partage en cours : { jeton, cle, id, nom, contact, route, cree } ; oublié 12 h après sa création
  const lis = () => { const s = store.get('suivi', null); if (s && !(Date.now() - s.cree < VIE)) { store.set('suivi', null); return null; } return s; };

  async function chiffre(o, cle) { const iv = crypto.getRandomValues(new Uint8Array(12)), k = await crypto.subtle.importKey('raw', octets(cle), 'AES-GCM', false, ['encrypt']), c = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, k, new TextEncoder().encode(JSON.stringify(o)))), t = new Uint8Array(12 + c.length); t.set(iv); t.set(c, 12); return b64(t); }
  async function poste(quoi, o) {
    const r = await fetch(`${URL_S}${quoi}`, { method: 'POST', body: JSON.stringify(o), keepalive: true }).catch(() => { throw new Error('Pas de réseau : réessaie avec une connexion.'); }), d = await r.json().catch(() => ({}));
    if (!r.ok || d.ok !== true) throw new Error(r.status === 429 || (r.status === 503 && /[Qq]uota/.test(d.error || '')) ? d.error : 'Le service de suivi n\'est pas encore en ligne.'); return d;   // ancien serveur : il répond 200 sans « ok »
  }
  const envoie = async (s, o, fin) => poste('', { jeton: s.jeton, d: await chiffre({ v: 1, nom: s.nom, contact: s.contact, route: s.route, ...o }, s.cle), fin });

  // ---------- fonctions pures : état du vol, trace allégée
  // posé : après avoir volé, sous 25 kt pendant 20 s ; le terrain n'est nommé que si la position est à moins de 2 NM
  function etatVol(e, f) {
    const v = e.vole || f.gs > 45, lent = v && f.gs != null && f.gs < 25 ? e.lent ?? f.t : null; return { vole: v, lent, pose: !!v && lent != null && f.t - lent >= 20e3 };
  }
  const allege = (P, n = POINTS) => (P.length <= n ? P : P.filter((_, i) => i % 2 === 0 || i === P.length - 1));
  console.assert((() => { let e = {}; const va = (t, gs) => (e = etatVol(e, { t: t * 1e3, gs })); va(0, 10); const a = e.pose; va(10, 90); const b = e.vole && !e.pose; va(100, 20); va(110, 60); va(120, 10); const c = e.pose; va(141, 8); return !a && b && !c && e.pose && allege(Array(41).fill(1)).length === 21 && allege([1, 2]).length === 2; })(), 'etatVol, allege');

  // ---------- pendant le vol : appelé par redesign/envol.js à chaque position
  function vol() {
    const s = lis(); if (!s) return null;
    let e = {}, der = 0, essai = 0, occupe = false, P = store.get('suiviTrace', []), o = null, annonce = false, fini = null, essais = 0;
    if (!P.length || P[0][2] !== s.id) P = [];
    const pousse = async (force) => {
      const t = Date.now(); if (occupe || !o || !lis() || (!force && (t - der < PAS || t - essai < REESSAI))) return false; occupe = true; essai = t;
      try { await envoie(s, { ...o, pts: P.map((x) => [x[0], x[1]]) }); der = t; return true; } catch (x) { console.warn('suivi', x.message); return false; } finally { occupe = false; }   // réseau absent en vol : normal, nouvel essai 30 s plus tard
    };
    return {
      position(f, minA, arr) {
        e = etatVol(e, f); const a = A.aptByIcao[arr], ici = a && A.prep.distNm(f.p, [a.la, a.lo]) < 2;
        o = { etat: e.pose ? 'pose' : e.vole ? 'vol' : 'sol', t: f.t, p: rond(f.p), alt: f.alt == null ? null : Math.round(f.alt), gs: f.gs == null ? null : Math.round(f.gs), trk: f.trk == null ? null : Math.round(f.trk), eta: e.vole && !e.pose && Number.isFinite(minA) ? Math.round(f.t + minA * 6e4) : null, arr: arr || '', na: arr ? nomT(arr) : '', ici: !!ici };   // arr, na : fin de l'étape en cours
        const d = P[P.length - 1]; if (!d || f.t - d[3] >= 60e3) { P = allege([...P, [...o.p, s.id, f.t]]); store.set('suiviTrace', P); }
        if (e.pose && !annonce) { annonce = true; essai = 0; pousse(true).then((ok) => { if (!ok) annonce = false; }); } else pousse(false);
      },
      fin() {   // écran « En vol » quitté : dernier message, le lien s'efface ensuite tout seul
        o = { ...(o || { t: Date.now() }), etat: o && o.etat === 'pose' ? 'pose' : 'arret', fin: Date.now(), eta: null }; const pts = P.map((x) => [x[0], x[1]]); store.set('suivi', null); store.set('suiviTrace', []);
        const va = async () => { if (fini) clearTimeout(fini); try { await envoie(s, { ...o, pts }, true); } catch (x) { if (++essais < 60) fini = setTimeout(va, REESSAI); } }; va();   // shortcut: réessayé 30 min tant que la page reste ouverte
      },
    };
  }

  // ---------- écran
  window.AWW_suivi = (z, R) => {
    const L = (R || []).filter((b) => b && b.legs && b.legs.length), lien = (s) => `${new URL('suivi.html', location.href).href}#${s.id}.${s.cle}`;
    const dit = (t, stop) => { const e = z.querySelector('.u-etat'); if (e) { e.textContent = t; e.classList.toggle('u-non', !!stop); } };
    function dessine() {
      const s = lis();
      if (!s) {
        z.innerHTML = `<section class="p-carte"><h3>Un lien privé pour ce vol</h3><p>Ton proche voit ta position sur une carte et ton heure d'arrivée prévue, sans rien installer.</p>
          <form class="u-form"><label><span>Ton prénom</span><input name="nom" maxlength="30" autocomplete="given-name" value="${esc(store.get('suiviNom', ''))}"></label><label><span>Qui appeler en cas de retard</span><input name="contact" maxlength="80" autocomplete="off" placeholder="Le club, avec son numéro" value="${esc(store.get('suiviContact', ''))}"></label>
          <p class="u-etat" role="status"></p><button type="submit" class="p-bt p-fort">Créer le lien</button></form></section>
          <section class="p-carte"><h3>Ce qu'il faut savoir</h3><ul class="u-l"><li>La position part toutes les 2 minutes, avec l'écran « En vol » ouvert et du réseau. En altitude, des trous sont normaux.</li><li>Seules les personnes qui ont le lien peuvent la voir : elle est chiffrée, même le serveur ne peut pas la lire.</li><li>Le lien ne sert qu'à ce vol. Il s'efface 2 h après la fin, ou 6 h après la dernière position reçue.</li><li>Ce n'est pas une alerte de secours : dépose un plan de vol si tu en as besoin.</li></ul></section>`;
        return;
      }
      z.innerHTML = `<section class="p-carte"><h3>Lien prêt</h3><p>${s.route ? `${esc(nomT(s.route.dep))} → ${esc(nomT(s.route.arr))}. ` : ''}Envoie-le, puis lance « En vol » : le suivi démarre tout seul.</p><p class="u-lien">${esc(lien(s))}</p><p class="u-etat" role="status"></p>
        <div class="p-actes"><button type="button" class="p-bt p-fort" data-u="envoie">${navigator.share ? 'Envoyer le lien' : 'Copier le lien'}</button><a class="p-bt u-a" href="${esc(lien(s))}" target="_blank" rel="noopener">Voir la page</a></div></section>
        <button type="button" class="p-bt u-stop" data-u="stop">Arrêter et tout effacer</button>`;
    }
    z.addEventListener('submit', async (ev) => {
      ev.preventDefault(); const f = ev.target, b = f.querySelector('button'), nom = f.elements.nom.value.trim(), contact = f.elements.contact.value.trim(); if (!nom) { dit('Écris ton prénom : ton proche saura de qui vient le lien.', true); f.elements.nom.focus(); return; }
      b.disabled = true; dit('Création du lien…'); store.set('suiviNom', nom); store.set('suiviContact', contact);
      const pts = L.length ? [L[0].legs[0].a, ...L.flatMap((x) => x.legs.map((l) => l.b))] : [], pas = Math.ceil(pts.length / 30), min = L.reduce((m, x) => m + x.legs.reduce((k, l) => k + l.dist / l.gs * 60, 0), 0);
      const s = { jeton: sort(32), cle: sort(32), nom, contact, cree: Date.now(), route: L.length ? { dep: L[0].dep, arr: L[L.length - 1].arr, nd: nomT(L[0].dep), na: nomT(L[L.length - 1].arr), pts: pts.filter((_, i) => i % pas === 0 || i === pts.length - 1).map((p) => rond(p, 3)) } : null };
      try { const r = await envoie(s, { etat: 'prevu', t: Date.now(), dep: L.length ? L[0].t : null, eta: L.length === 1 ? Math.round(L[0].t + min * 6e4) : null }); s.id = r.id; store.set('suivi', s); store.set('suiviTrace', []); dessine(); z.querySelector('[data-u="envoie"]').focus({ preventScroll: true }); }
      catch (x) { b.disabled = false; dit(x.message, true); }
    });
    z.addEventListener('click', async (ev) => {
      const b = ev.target.closest('[data-u]'), s = lis(); if (!b || !s) return;
      if (b.dataset.u === 'envoie') { const u = lien(s); try { if (navigator.share) await navigator.share({ title: `Le vol de ${s.nom}`, text: `Suis mon vol${s.route ? ` vers ${nomT(s.route.arr)}` : ''} :`, url: u }); else { await navigator.clipboard.writeText(u); dit('Lien copié.'); } } catch (x) { if (x.name !== 'AbortError') dit('Copie impossible : sélectionne le lien ci-dessus.', true); } }
      else { b.disabled = true; try { await poste('/stop', { jeton: s.jeton }); store.set('suivi', null); store.set('suiviTrace', []); dessine(); dit('Suivi arrêté, tout est effacé.'); } catch (x) { b.disabled = false; dit(`Rien n'est effacé. ${x.message}`, true); } }
    });
    dessine();
  };
  window.AWW_suivi.vol = vol;
})();
