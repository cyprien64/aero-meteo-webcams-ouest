/* Relecture d'un vol par un instructeur : le pilote envoie un lien, l'instructeur ouvre le vol dans son propre site (qui refait tous les calculs), écrit ses remarques, le pilote les lit ici.
   Passe chiffré par une boîte (redesign/boite.js), effacée 14 jours après le dernier message. Ce n'est ni une autorisation de vol, ni un lâcher. */
(function () {
  const A = window.AWW, K = window.AWW_kit, B = window.AWW_boite; if (!A || !K || !B) return;
  const { esc, store } = A, VIE = 14 * 86400, TEXTE = 400;
  const SUJETS = [['route', 'Route et espaces'], ['meteo', 'Météo'], ['carburant', 'Carburant'], ['masse', 'Masse et centrage'], ['securite', 'Sécurité et déroutement'], ['autre', 'Autre remarque']];
  const AVIS = { ok: 'Vu, rien à redire', revoir: 'À revoir avant de partir' }, V = ['On peut partir', 'À surveiller', 'Ne pas partir'];
  // ce qui part dans le lien : jamais le nom complet, la licence, le certificat médical ni la qualification
  const PRIVE = ['pil', 'lic', 'med', 'nuit'], allege = (f) => Object.fromEntries(Object.entries(f).filter(([k, v]) => !PRIVE.includes(k) && ['string', 'number', 'boolean'].includes(typeof v) && v !== ''));
  const mot = (x, n) => String(x ?? '').replace(/[ \t]+/g, ' ').trim().slice(0, n);
  function remarque(o) { if (!o || o.type !== 'avis' || !Object.keys(AVIS).includes(o.avis)) return null; const L = SUJETS.map(([k, t]) => [t, mot((o.mots || {})[k], TEXTE)]).filter((x) => x[1]); return { nom: mot(o.nom, 30) || 'Ton instructeur', avis: o.avis, L }; }
  // le vol reçu : mêmes limites que les liens « Partager » (chiffres et lettres d'une route, pas de code)
  function volRecu(o) {
    if (!o || o.type !== 'vol' || !o.form || typeof o.form !== 'object') return null;
    const form = Object.fromEntries(Object.entries(allege(o.form)).slice(0, 60).filter(([k]) => /^[a-z0-9]{1,12}$/i.test(k)).map(([k, v]) => [k, typeof v === 'string' ? v.replace(/[^A-Za-z0-9 ./+:-]/g, '').slice(0, 120) : v]));
    return { nom: mot(o.nom, 30) || 'Un pilote', titre: mot(o.titre, 120), dep: Date.parse(o.dep) || null, lv: [0, 1, 2].includes(o.lv) ? o.lv : null, note: mot(o.note, TEXTE), form };
  }
  console.assert((() => { const f = allege({ dep: 'LFBP', pil: 'Zoé X', med: '2027-01-01', lic: '2027', nuit: true, m1: 70, arr: '' }), r = remarque({ type: 'avis', avis: 'revoir', nom: 'Max', mots: { meteo: ' Attends le TAF ', pirate: 'x' } }), v = volRecu({ type: 'vol', dep: '2026-12-28T10:00:00Z', lv: 1, form: { dep: '<b>LFBP', m1: 70, x: { a: 1 }, med: 'x' } });
    return JSON.stringify(f) === '{"dep":"LFBP","m1":70}' && JSON.stringify(r.L) === '[["Météo","Attends le TAF"]]' && remarque({ type: 'avis', avis: 'toString' }) === null && JSON.stringify(v.form) === '{"dep":"bLFBP","m1":70}' && volRecu({ type: 'vol' }) === null && volRecu({ type: 'vol', lv: 7, form: {} }).lv === null; })(), 'relecture : données privées retirées, messages vérifiés');

  const quand = (t) => new Date(t).toLocaleString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
  const demandes = () => store.get('relectures', []).filter((x) => Date.now() - x.t < VIE * 1000);
  const base = (z) => (t, non) => { const e = z.querySelector('.u-etat'); if (e) { e.textContent = t; e.classList.toggle('u-non', !!non); } };

  // côté pilote : trip = vol affiché, ou rien depuis « Moi »
  function pilote(z, trip) {
    const dit = base(z); let nouveau = null;
    async function reponses(x, li) {
      try { const b = await B.ouvre(x.code, 'relecture'), R = (await b.lis()).map((m) => ({ r: remarque(m.o), t: m.age })).filter((y) => y.r).map((y) => ({ ...y.r, t: y.t })); li.innerHTML = R.length ? R.map((r) => `<div class="k-avis" data-avis="${r.avis}"><b>${esc(AVIS[r.avis])}</b><small>${esc(r.nom)}, ${esc(quand(Date.now() - r.t))}</small>${r.L.map(([t, m]) => `<p><b>${esc(t)}</b><br>${esc(m)}</p>`).join('')}</div>`).join('') : '<p>Pas encore de réponse.</p>'; }
      catch (e) { li.innerHTML = `<p>${esc(e.message)}</p>`; }
    }
    function dessine() {
      const D = demandes().slice().reverse();
      z.innerHTML = `${trip ? `<section class="p-carte"><h3>${esc([trip[0].f.dep, ...trip.map((b) => b.f.arr)].join(' → '))}</h3>${nouveau ? `<p>Envoie ce lien à ton instructeur. Ses remarques arriveront ici.</p><p class="u-lien">${esc(B.lien('relire', nouveau.code))}</p><p class="u-etat" role="status"></p><div class="p-actes"><button type="button" class="p-bt p-fort" data-u="envoie">${navigator.share ? 'Envoyer le lien' : 'Copier le lien'}</button></div>` : `<form class="u-form"><label><span>Ton prénom</span><input name="nom" maxlength="30" autocomplete="given-name" value="${esc(store.get('suiviNom', ''))}"></label><label><span>Une question pour ton instructeur ?</span><textarea name="note" maxlength="${TEXTE}" rows="3"></textarea></label><p class="u-etat" role="status"></p><button type="submit" class="p-bt p-fort">Créer le lien de relecture</button></form>`}</section>` : ''}
        ${D.length ? `<section class="p-carte"><h3>Réponses</h3>${D.map((x, i) => `<div class="k-vol"><b>${esc(x.titre)}</b><small>envoyé ${esc(quand(x.t))}</small><div data-r="${i}"><p>Lecture…</p></div><div class="p-actes"><button type="button" class="p-bt" data-u="efface" data-c="${esc(x.code)}">Effacer</button></div></div>`).join('')}</section>` : trip ? '' : '<p class="p-vide">Aucune relecture en cours. Calcule un vol, puis « Plus » et « Faire relire par mon instructeur ».</p>'}
        <section class="p-carte"><h3>Ce qu'il faut savoir</h3><ul class="u-l"><li>Ton instructeur voit la route, l'avion, l'heure et les masses. Pas ton nom complet, ta licence ni ton certificat médical.</li><li>Son site refait les calculs avec les données du moment : son résultat peut différer du tien.</li><li>Une relecture n'est pas une autorisation de vol. La décision reste la tienne.</li><li>Tout s'efface 14 jours après.</li></ul></section>`;
      D.forEach((x, i) => reponses(x, z.querySelector(`[data-r="${i}"]`)));
    }
    z.addEventListener('submit', async (ev) => {
      ev.preventDefault(); const f = ev.target, b = f.querySelector('button'), nom = f.elements.nom.value.trim(); if (!nom) { dit('Écris ton prénom : ton instructeur saura de qui vient le vol.', true); f.elements.nom.focus(); return; }
      b.disabled = true; dit('Création du lien…'); store.set('suiviNom', nom);
      const x = { code: B.sort(16), t: Date.now(), titre: [trip[0].f.dep, ...trip.map((y) => y.f.arr)].join(' → ') };
      try { const form = { ...store.get('prep2.form', {}), time: A.prep.localInput(trip[0].depT) }; await (await B.ouvre(x.code, 'relecture')).ecris({ v: 1, type: 'vol', nom, titre: x.titre, dep: trip[0].depT.toISOString(), lv: Math.max(...trip.map((y) => A.prep.verdict(y).lv)), note: f.elements.note.value, form: { ...allege(form), time: trip[0].depT.toISOString() } }, { jeton: await B.jetonDe(x.code, 'relecture'), vie: VIE }); store.set('relectures', [...demandes(), x]); nouveau = x; dessine(); }
      catch (e) { b.disabled = false; dit(e.message, true); }
    });
    z.addEventListener('click', async (ev) => {
      const b = ev.target.closest('[data-u]'); if (!b) return; if (b.dataset.u === 'envoie') { B.donne(`Vol ${nouveau.titre}`, 'Peux-tu relire mon vol ?', B.lien('relire', nouveau.code), dit); return; }
      if (!(await window.AWW_confirm('Effacer cette relecture et ses réponses ?'))) return; b.disabled = true; try { await (await B.ouvre(b.dataset.c, 'relecture')).vide(); store.set('relectures', demandes().filter((x) => x.code !== b.dataset.c)); if (nouveau && nouveau.code === b.dataset.c) nouveau = null; dessine(); } catch (x) { b.disabled = false; alert(`Rien n'est effacé. ${x.message}`); }
    });
    dessine();
  }

  // côté instructeur
  async function instructeur(z, code) {
    const dit = base(z); z.innerHTML = '<p class="p-vide" role="status">Je lis le vol…</p>'; let b, v, der;
    try { b = await B.ouvre(code, 'relecture'); const L = await b.lis(); v = L.map((x) => volRecu(x.o)).find(Boolean); const cle = store.get('relecteur', {})[code], moi = cle && await b.moi(cle); der = L.find((x) => x.a === moi); } catch (x) { z.innerHTML = `<p class="p-vide" role="alert">${esc(x.message)}</p>`; return; }
    if (!v) { z.innerHTML = '<p class="p-vide" role="alert">Ce vol n\'est plus là : il s\'efface au bout de 14 jours, ou quand le pilote le demande.</p>'; return; }
    const m = (der && der.o.mots) || {};
    z.innerHTML = `<section class="p-carte"><h3>${esc(v.titre || 'Vol à relire')}</h3><p>Envoyé par ${esc(v.nom)}${v.dep ? `. Départ prévu ${esc(quand(v.dep))}` : ''}.</p>${v.lv == null ? '' : `<p>Résultat chez le pilote : <b>${esc(V[v.lv])}</b>.</p>`}${v.note ? `<p class="u-lien">${esc(v.note)}</p>` : ''}<div class="p-actes"><button type="button" class="p-bt p-fort" data-u="ouvre">Ouvrir ce vol</button></div><p class="p-mot">Il remplace le formulaire de vol de cet appareil. Lance le calcul, puis reviens avec le même lien pour écrire tes remarques.</p></section>
      <section class="p-carte"><h3>Tes remarques</h3><form class="u-form"><label><span>Ton prénom</span><input name="nom" maxlength="30" autocomplete="given-name" value="${esc((der && der.o.nom) || store.get('suiviNom', ''))}"></label>${SUJETS.map(([k, t]) => `<label><span>${t}</span><textarea name="${k}" rows="2" maxlength="${TEXTE}">${esc(mot(m[k], TEXTE))}</textarea></label>`).join('')}<fieldset class="k-choix"><legend>Ton avis</legend>${Object.entries(AVIS).map(([k, t]) => `<label><input type="radio" name="avis" value="${k}" ${der && der.o.avis === k ? 'checked' : ''}><span>${t}</span></label>`).join('')}</fieldset><p class="u-etat" role="status"></p><button type="submit" class="p-bt p-fort">Envoyer au pilote</button></form><p class="p-mot">Ce n'est pas une autorisation de vol : la décision reste celle du pilote.</p></section>`;
    z.querySelector('[data-u="ouvre"]').addEventListener('click', () => { const t = v.form.time ? new Date(v.form.time) : null; K.prepare({ ...store.get('prep2.form', {}), ...v.form, time: window.AWW.prep && t && !Number.isNaN(+t) ? A.prep.localInput(t) : '' }); });
    z.querySelector('form').addEventListener('submit', async (ev) => {
      ev.preventDefault(); const f = ev.target, bt = f.querySelector('button'), nom = f.elements.nom.value.trim(), avis = f.elements.avis.value; if (!nom) { dit('Écris ton prénom.', true); return; } if (!avis) { dit('Choisis ton avis : rien à redire, ou à revoir.', true); return; }
      const C = store.get('relecteur', {}), jeton = C[code] || B.sort(32), garde = Object.entries({ ...C, [code]: jeton }).slice(-20); bt.disabled = true;
      try { await b.ecris({ v: 1, type: 'avis', nom, avis, mots: Object.fromEntries(SUJETS.map(([k]) => [k, f.elements[k].value])) }, { jeton, vie: VIE }); store.set('relecteur', Object.fromEntries(garde)); store.set('suiviNom', nom); dit('Remarques envoyées. Tu peux encore les modifier avec le même lien.'); } catch (x) { dit(x.message, true); }
      bt.disabled = false;
    });
  }
  window.AWW_relecture = (z, x) => (typeof x === 'string' ? instructeur(z, x) : pilote(z, Array.isArray(x) ? x : null));
})();
