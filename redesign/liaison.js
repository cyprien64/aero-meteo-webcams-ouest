/* « Mes appareils » : les mêmes vols, profils et réglages sur le Mac et l'iPhone, sans compte. Les données passent chiffrées par une boîte (redesign/boite.js), le code ne quitte pas les appareils.
   Fusion à trois : ce que cet appareil a, ce que l'autre a envoyé, et ce que les deux avaient au dernier échange. Rien n'est écrasé sans le dire. */
(function () {
  const A = window.AWW, K = window.AWW_kit, B = window.AWW_boite; if (!A || !K || !B) return;
  const { esc, store } = A, VIE = 90 * 86400, JOUR = 864e5;
  // ce qui suit le pilote d'un appareil à l'autre ; pas les traces GPS, les photos ni l'affichage, propres à chaque appareil
  const SUIT = /^aww\.(prep2\.(pilots|form|favs|hist|avions|arms\..+)|favs|minima|adnotes|modeles\.vols|listes(\..+)?|groupe|rex|rexGroupe|sorties|suiviNom|suiviContact)$/;

  // ---------- fonctions pures
  const objet = (x) => x !== null && typeof x === 'object' && !Array.isArray(x), pareil = (a, b) => a === b || JSON.stringify(range(a)) === JSON.stringify(range(b));
  function range(x) { return Array.isArray(x) ? x.map(range) : objet(x) ? Object.fromEntries(Object.keys(x).sort().map((k) => [k, range(x[k])])) : x; }
  const cleDe = (x) => (objet(x) && (x.code ?? x.id ?? x.name) != null ? `${x.code ?? x.id ?? x.name}` : JSON.stringify(range(x)));
  // base : dernier échange ; ici, la : les deux appareils ; undefined : absent. prefere : qui garde la main quand les deux ont changé la même valeur. choc : reçoit le chemin de chaque désaccord
  function fusionne(base, ici, la, prefere, choc, ou = '') {
    if (pareil(ici, la) || pareil(base, la)) return ici; if (pareil(base, ici)) return la;
    if (objet(ici) && objet(la)) { const b = objet(base) ? base : {}, r = {}; for (const k of new Set([...Object.keys(ici), ...Object.keys(la)])) { const v = fusionne(b[k], ici[k], la[k], prefere, choc, ou ? `${ou}.${k}` : k); if (v !== undefined) r[k] = v; } return r; }
    if (Array.isArray(ici) && Array.isArray(la)) {
      const M = (l) => new Map((Array.isArray(l) ? l : []).map((x) => [cleDe(x), x])), b = M(base), i = M(ici), l = M(la), r = [];
      for (const k of new Set([...i.keys(), ...l.keys()])) { const v = fusionne(b.get(k), i.get(k), l.get(k), prefere, choc, `${ou}.${k}`); if (v !== undefined) r.push(v); }
      return r;
    }
    if (ici === undefined || la === undefined) return ici === undefined ? la : ici;   // supprimé d'un côté, modifié de l'autre : la version modifiée reste
    choc.push(ou); return prefere === 'la' ? la : ici;
  }
  console.assert((() => { const f = (b, i, l, p = 'ici') => { const c = []; return JSON.stringify([fusionne(b, i, l, p, c), c.length]); };
    return f({ a: 1, b: 1 }, { a: 2, b: 1 }, { a: 1, b: 3 }) === '[{"a":2,"b":3},0]' && f({ a: 1 }, { a: 2 }, { a: 3 }) === '[{"a":2},1]' && f({ a: 1 }, { a: 2 }, { a: 3 }, 'la') === '[{"a":3},1]' && f(['x', 'y'], ['x'], ['x', 'y', 'z']) === '[["x","z"],0]'
      && f([{ id: 1, v: 1 }], [{ id: 1, v: 2 }], []) === '[[{"id":1,"v":2}],0]' && f([{ id: 1, v: 1 }], [{ id: 1, v: 1 }], []) === '[[],0]' && f([], [{ code: 'A', id: 1 }, { code: 'B', id: 1 }], [{ code: 'C', id: 1 }]).match(/code/g).length === 3 && f(undefined, { a: 1 }, { b: 2 }) === '[{"a":1,"b":2},0]' && f({ a: 1, b: 2 }, { b: 2, a: 1 }, { a: 5, b: 2 }) === '[{"a":5,"b":2},0]'; })(), 'fusionne : ajouts des deux côtés, suppression, désaccord');
  // les fichiers d'un briefing (PDF, Excel) restent sur leur appareil : la préparation voyage sans eux
  const sansFichiers = (k, v) => (k === 'aww.prep2.hist' && Array.isArray(v) ? v.map((e) => ({ ...e, files: [] })) : v);
  const avecFichiers = (k, v, ici) => (k === 'aww.prep2.hist' && Array.isArray(v) ? v.map((e) => ({ ...e, files: ((ici || []).find((x) => x.id === e.id) || {}).files || [] })).sort((a, b) => String(b.at).localeCompare(String(a.at))).slice(0, 25) : v);
  console.assert(avecFichiers('aww.prep2.hist', [{ id: 1, at: '1', files: [] }, { id: 2, at: '2', files: [] }], [{ id: 1, files: ['a.pdf'] }]).map((e) => e.id + e.files.join()).join() === '2,1a.pdf' && sansFichiers('aww.prep2.hist', [{ id: 1, files: ['a'] }])[0].files.length === 0, 'fichiers des briefings gardés sur leur appareil');

  const lisTout = () => { const o = {}; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (SUIT.test(k)) try { o[k] = JSON.parse(localStorage.getItem(k)); } catch { /* illisible : pas envoyé */ } } return o; };
  const enForme = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, sansFichiers(k, v)]));
  const etat = () => store.get('liaison', null);

  // un échange complet ; rend { recus, chocs } ; premier : cet appareil vient d'être relié, les données déjà partagées l'emportent en cas de désaccord
  let occupe = null;
  const echange = (premier) => (occupe = occupe || (async () => {
    const s = etat(); if (!s) throw new Error('Aucun appareil relié.');
    const b = await B.ouvre(s.code, 'liaison'), jeton = await B.jetonDe(s.code, 'liaison'), moi = await b.moi(jeton);
    for (let essai = 0; essai < 3; essai++) {
      const x = (await b.lis()).find((m) => m.a === moi), tout = lisTout(), ici = enForme(tout), chocs = [], base = x && x.o.d ? s.base || {} : {};
      if (x && x.o.v !== 1) throw new Error('L\'autre appareil a une version plus récente du site : recharge la page.');
      const la = x ? Object.fromEntries(Object.entries(x.o.d).filter(([k]) => SUIT.test(k))) : ici, r = x ? fusionne(base, ici, la, premier ? 'la' : 'ici', chocs) : ici;
      if (!x || !pareil(r, la) || Date.now() - (s.at || 0) > 7 * JOUR) { const w = await b.ecris({ v: 1, d: r }, { jeton, vie: VIE, si: x ? x.t : 0 }); if (w.conflit) continue; }   // l'autre appareil vient d'écrire : on relit
      if (!pareil(enForme(lisTout()), ici)) continue;   // saisie pendant l'échange : elle passe d'abord
      let recus = 0; for (const k of new Set([...Object.keys(ici), ...Object.keys(r)])) if (!pareil(r[k], ici[k])) { recus++; if (r[k] === undefined) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(avecFichiers(k, r[k], tout[k]))); }
      if (etat()) store.set('liaison', { ...s, base: r, at: Date.now() });
      if (recus && A.drawFavs) A.drawFavs(); return { recus, chocs };
    }
    throw new Error('Les deux appareils écrivent en même temps : réessaie.');
  })().finally(() => { occupe = null; }));

  // seul, sans rien montrer : à l'ouverture du site et quand on le quitte. Jamais pendant qu'un formulaire de vol est ouvert : il réécrirait les anciennes valeurs
  const libre = () => { const d = document.querySelector('#detail'); return (!d || d.hidden) && !document.querySelector('#envol:not([hidden])'); };
  let branche = false;
  function discret() {
    if (branche || !etat()) return; branche = true;
    const va = () => { if (etat() && navigator.onLine !== false && libre()) echange().catch((e) => console.warn('mes appareils', e.message)); }; va();
    document.addEventListener('visibilitychange', va);
  }

  const quand = (t) => (t ? new Date(t).toLocaleString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }) : 'jamais');
  window.AWW_liaison = (z, recu) => {
    const dit = (t, non) => { const e = z.querySelector('.u-etat'); if (e) { e.textContent = t; e.classList.toggle('u-non', !!non); } };
    const bilan = ({ recus, chocs }) => `${recus ? 'Données de l\'autre appareil reçues.' : 'Tes appareils ont les mêmes données.'}${chocs.length ? ` ${chocs.length} réglage${chocs.length > 1 ? 's différaient' : ' différait'} : vérifie ton profil, tes minimums et les bras de levier de ton avion.` : ''}`;
    async function relie(code) {
      const avant = etat(); store.set('liaison', { code, base: {}, at: 0 }); dit('Échange en cours…');
      try { const b = await echange(true); branche = false; discret(); dessine(); dit(bilan(b)); } catch (x) { store.set('liaison', avant); dit(x.message, true); }
    }
    function dessine() {
      const s = etat();
      z.innerHTML = s ? `<section class="p-carte"><h3>Cet appareil est relié</h3><p>Dernier échange : ${esc(quand(s.at))}.</p><p class="u-etat" role="status"></p><div class="p-actes"><button type="button" class="p-bt p-fort" data-u="sync">Synchroniser</button><button type="button" class="p-bt" data-u="ajoute">Relier un autre appareil</button></div>
          <div class="u-ajout" hidden><p class="u-lien">${esc(B.lien('lier', s.code))}</p><p>Envoie ce lien <b>seulement à toi</b> (AirDrop, Messages, Notes). Sur iPhone et iPad, copie-le, ouvre le site depuis son icône, puis « Moi », « Mes appareils », et colle-le.</p><div class="p-actes"><button type="button" class="p-bt p-fort" data-u="envoie">${navigator.share ? 'Envoyer le lien' : 'Copier le lien'}</button></div></div></section>
          <section class="p-carte"><h3>Arrêter</h3><p>Les données déjà présentes restent sur chaque appareil.</p><div class="p-actes"><button type="button" class="p-bt" data-u="delie">Délier cet appareil</button><button type="button" class="p-bt u-stop" data-u="efface">Délier et effacer du serveur</button></div></section>`
        : `<section class="p-carte"><h3>Les mêmes vols partout</h3><p>Prépare ton vol sur l'ordinateur, retrouve-le sur ton téléphone ou ta tablette. Sans compte.</p><p class="u-etat" role="status"></p><div class="p-actes"><button type="button" class="p-bt p-fort" data-u="cree">Commencer sur cet appareil</button></div></section>
          <section class="p-carte"><h3>L'autre appareil est déjà prêt ?</h3><form class="u-form"><label><span>Colle le lien reçu</span><input name="code" autocomplete="off" autocapitalize="off" spellcheck="false" value="${esc(recu || '')}"></label><button type="submit" class="p-bt">Relier</button></form></section>`;
      z.insertAdjacentHTML('beforeend', `<section class="p-carte"><h3>Ce qu'il faut savoir</h3><ul class="u-l"><li>Suivent : vols préparés, profils et carnet récent, minimums, favoris, notes, bras de levier, vols modèles, check-lists et groupe.</li><li>Restent sur chaque appareil : PDF, Excel, photos et traces GPS.</li><li>Tout est chiffré avant de partir. Le lien ouvre toutes ces données : ne le donne à personne.</li><li>Sans échange pendant 90 jours, la copie du serveur s'efface. Garde aussi une sauvegarde.</li></ul></section>`);
    }
    z.addEventListener('submit', (ev) => { ev.preventDefault(); const c = B.code(ev.target.elements.code.value, 'lier'); if (!c) { dit('Ce lien n\'est pas complet : copie-le à nouveau depuis l\'autre appareil.', true); return; } relie(c); });
    z.addEventListener('click', async (ev) => {
      const b = ev.target.closest('[data-u]'); if (!b) return; const s = etat(), u = b.dataset.u;
      if (u === 'ajoute') { z.querySelector('.u-ajout').hidden = false; b.hidden = true; return; }
      if (u === 'envoie') { B.donne('Mes appareils Aéro Météo', 'À ouvrir sur mon autre appareil :', B.lien('lier', s.code), dit); return; }
      b.disabled = true;
      if (u === 'cree') { await relie(B.sort(16)); const a = z.querySelector('[data-u="ajoute"]'); if (a) a.click(); }
      else if (u === 'sync') { dit('Échange en cours…'); try { const r = await echange(); dessine(); dit(bilan(r)); } catch (x) { dit(x.message, true); } }
      else if (u === 'delie') { store.set('liaison', null); dessine(); dit('Cet appareil n\'est plus relié.'); }
      else if (u === 'efface') { try { await (await B.ouvre(s.code, 'liaison')).vide(); store.set('liaison', null); dessine(); dit('Copie du serveur effacée. Délie aussi ton autre appareil, sinon il l\'enverra de nouveau.'); } catch (x) { dit(`Rien n'est effacé. ${x.message}`, true); } }
      if (b.isConnected) b.disabled = false;
    });
    dessine(); if (recu && !etat()) z.querySelector('.u-form').closest('section').scrollIntoView({ block: 'center' });
  };
  window.AWW_liaison.discret = discret;
})();
