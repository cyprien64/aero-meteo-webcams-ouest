/* Page passager : le pilote remplit l'heure, le lieu et quoi apporter ; le passager reçoit un lien vers redesign/passager.html.
   Tout est dans la fin du lien (après #), que le navigateur n'envoie jamais au site. Ni poids, ni licence, ni avion dedans.
   S'il le veut, le pilote ajoute le guide de ce que le passager verra (redesign/visite.js) : la fin du lien est alors compressée (#z=). */
(function () {
  const A = window.AWW, K = window.AWW_kit, B = window.AWW_boite, PV = A && A.prep; if (!PV || !K || !B) return;
  const { esc, store } = A, APP = [['lunettes', 'Lunettes de soleil'], ['veste', 'Une veste'], ['sac', 'Un petit sac souple'], ['eau', 'De l\'eau'], ['papiers', 'Une pièce d\'identité']];
  const code = (o) => { let s = ''; new TextEncoder().encode(JSON.stringify(o)).forEach((x) => { s += String.fromCharCode(x); }); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
  const zip = async (o) => { const r = new Uint8Array(await new Response(new Blob([JSON.stringify(o)]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer()); let s = ''; r.forEach((x) => { s += String.fromCharCode(x); }); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
  const nomDe = (id) => (A.aptByIcao[id] || {}).name || id;
  window.AWW_passager = (z, trip) => {
    const g = store.get('passager', {}), b0 = trip[0], bN = trip[trip.length - 1], a = A.aptByIcao[b0.f.dep], etranger = trip.some((b) => !/^LF/.test(b.f.dep + b.f.arr) || !/^LF/.test(b.f.arr)), coche = Array.isArray(g.app) ? g.app : ['lunettes', 'veste', 'sac'];
    const rdv = new Date(+b0.depT - 45 * 6e4); let url = '', V = [];   // V : lieux trouvés le long de la route
    z.innerHTML = `<section class="p-carte"><h3>${esc([b0.f.dep, ...trip.map((b) => b.f.arr)].map(nomDe).join(' → '))}</h3><p>Ton passager reçoit une page simple : où venir, quand, quoi apporter, et les règles de sécurité.</p>
        <form class="u-form"><label><span>Ton prénom</span><input name="nom" maxlength="30" autocomplete="given-name" required value="${esc(store.get('suiviNom', ''))}"></label>
          <label><span>Rendez-vous, heure locale</span><input name="rdv" type="datetime-local" required value="${PV.localInput(rdv)}"></label>
          <label><span>Où, sur l'aérodrome</span><input name="lieu" maxlength="80" autocomplete="off" placeholder="Devant le club-house" value="${esc(g.lieu || '')}"></label>
          <fieldset class="k-choix"><legend>À apporter</legend>${APP.map(([k, t]) => `<label><input type="checkbox" name="app" value="${k}" ${coche.includes(k) || (k === 'papiers' && etranger) ? 'checked' : ''}><span>${t}</span></label>`).join('')}</fieldset>
          <label><span>Un mot de toi, si tu veux</span><input name="mot" maxlength="200" autocomplete="off"></label>
          ${window.CompressionStream && window.AWW_visite ? '<fieldset class="k-choix v-lieux"><legend>Ce qu\'il va voir</legend><p>Châteaux, sommets, villes : ton passager pourra les lire ou les écouter pendant le vol, même sans réseau.</p><button type="button" class="p-bt" data-u="lieux">Chercher le long de ma route</button></fieldset>' : ''}
          <p class="u-etat" role="status"></p><button type="submit" class="p-bt p-fort">Créer la page</button></form></section><div class="g-lien"></div>
      <section class="p-carte"><h3>À savoir</h3><ul class="u-l"><li>La page ne se met pas à jour seule : si l'heure change, envoie un nouveau lien.</li><li>Tout est dans le lien. Rien n'est enregistré sur le site.</li><li>Pour « Ce qu'il va voir », ta route est demandée à Wikipédia, sans ton nom.</li><li>Cette page ne remplace pas ton briefing avant de monter dans l'avion.</li></ul></section>`;
    const F = z.querySelector('form'), L = z.querySelector('.g-lien'), dit = (t, non) => { const e = z.querySelector('.u-etat'); e.textContent = t; e.classList.toggle('u-non', !!non); };
    F.addEventListener('input', () => { if (url) { url = ''; L.innerHTML = ''; } });   // un lien affiché dit toujours ce qui est dans le formulaire
    const ZL = z.querySelector('.v-lieux'), BL = ZL && ZL.querySelector('button');
    if (BL) BL.addEventListener('click', async () => {
      BL.disabled = true; try { V = await window.AWW_visite.cherche(trip, (t) => dit(t)); dit(V.length ? '' : 'Rien de marquant trouvé le long de cette route.'); ZL.querySelectorAll('label').forEach((x) => x.remove());
        BL.insertAdjacentHTML('beforebegin', V.map((x, i) => `<label><input type="checkbox" name="lieu${i}" checked><span>${esc(x.nom)}<small>${esc(x.txt)}</small></span></label>`).join('')); BL.textContent = 'Chercher encore'; url = ''; L.innerHTML = '';
      } catch (e) { console.warn('guide du passager', e); dit(`Guide non ajouté : ${/^Wikipédia/.test(e.message) ? e.message : 'pas de réponse de Wikipédia'}. La page marche sans lui.`, true); } finally { BL.disabled = false; }
    });
    F.addEventListener('submit', async (ev) => {
      ev.preventDefault(); const v = (k) => F.elements[k].value.trim(), t = new Date(v('rdv')), app = [...F.querySelectorAll('[name="app"]:checked')].map((x) => x.value);
      if (!v('nom')) { dit('Écris ton prénom.', true); return; } if (Number.isNaN(+t) || t >= b0.depT) { dit('Le rendez-vous doit être avant le départ du vol.', true); return; }
      dit(t < new Date() ? 'Attention : ce rendez-vous est déjà passé.' : '', t < new Date()); store.set('suiviNom', v('nom')); store.set('passager', { lieu: v('lieu'), app });
      const u = new URL('redesign/passager.html', location.href); const o = { v: 1, n: v('nom'), r: +t, l: v('lieu'), d: nomDe(b0.f.dep), p: a ? [+(+a.la).toFixed(4), +(+a.lo).toFixed(4)] : null, e: trip.map((b) => [nomDe(b.f.arr), +b.depT, +b.eta]), a: app, m: v('mot') }, g = V.filter((x, i) => F.elements[`lieu${i}`].checked).map((x) => [x.nom, +x.p[0].toFixed(3), +x.p[1].toFixed(3), x.km, x.txt, Math.round(x.t), x.c]);
      url = `${u.origin}${u.pathname}#${g.length ? `z=${await zip({ ...o, g })}` : `v=${code(o)}`}`;
      L.innerHTML = `<section class="p-carte"><h3>La page est prête</h3><div class="p-actes"><button type="button" class="p-bt p-fort" data-u="envoie">${navigator.share ? 'Envoyer à mon passager' : 'Copier le lien'}</button><a class="p-bt u-a" href="${esc(url)}" target="_blank" rel="noopener">Voir la page</a></div><p class="u-etat u-copie" role="status"></p></section>`;
      L.querySelector('[data-u]').addEventListener('click', () => B.donne(`Ton vol vers ${nomDe(bN.f.arr)}`, 'Voici les infos pour notre vol :', url, (x) => { L.querySelector('.u-copie').textContent = x; }));
      L.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    });
  };
})();
