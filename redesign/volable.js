/* « Préviens-moi quand c'est volable » : le serveur gratuit du site (connector/volable.js) relit la prévision toutes les 30 min et envoie une notification quand le jour choisi devient bon, ou ne l'est plus.
   Envoyé : adresse de notification du téléphone, codes des terrains, heures, minimums. Rien d'autre. */
(function () {
  const A = window.AWW, K = window.AWW_kit; if (!A || !K) return;
  const { esc, store } = A, JOUR = 864e5;
  const lis = () => store.get('volable', []).filter((x) => x.a > Date.now()), nomT = (id) => (A.aptByIcao[id] || {}).name || id;
  const local = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  // saisie -> demande, ou la phrase qui dit quoi corriger
  function demande({ lieux, jour, de, a, duree }, now = Date.now()) {
    const ids = [...new Set(String(lieux).toUpperCase().split(/[\s,;]+/).filter(Boolean))], t = (h) => +new Date(`${jour}T${String(h).padStart(2, '0')}:00`);
    if (!ids.length || ids.length > 3) return 'Écris un à trois terrains.'; const non = ids.find((x) => !/^LF[A-Z0-9]{2}$/.test(x)); if (non) return `${non} : seuls les terrains français (LF…) ont une prévision ici.`;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(jour) || Number.isNaN(t(9))) return 'Choisis un jour.'; if (!(+a > +de)) return 'L\'heure de fin doit être après l\'heure de début.'; if (t(a) <= now) return 'Ce créneau est déjà passé.'; if (t(a) - now > 14 * JOUR) return 'Choisis un jour dans les 14 jours.';
    return +duree > a - de ? 'Le créneau est plus court que la durée demandée.' : { ids, de: t(de), a: t(a), duree: +duree };
  }
  console.assert((() => { const n = +new Date('2026-12-28T08:00'), f = (o) => demande({ lieux: 'lfbp, LFBZ', jour: '2026-12-29', de: 9, a: 18, duree: 3, ...o }, n), x = f({}); return x.ids.join() === 'LFBP,LFBZ' && x.a - x.de === 9 * 36e5 && /français/.test(f({ lieux: 'LEBL' })) && /trois/.test(f({ lieux: '' })) && /passé/.test(f({ jour: '2026-12-27' })) && /14 jours/.test(f({ jour: '2027-02-01' })) && /après/.test(f({ a: 8 })) && /plus court/.test(f({ a: 10 })) && /jour/.test(f({ jour: '' })); })(), 'demande : alerte volable');

  window.AWW_volable = (z) => {
    const dit = (t, non) => { const e = z.querySelector('.u-etat'); if (e) { e.textContent = t; e.classList.toggle('u-non', !!non); } }, m = store.get('minima', {}), f = store.get('prep2.form', {});
    const mins = [['ceil', 'plafond', 'ft'], ['vis', 'visibilité', 'km'], ['wind', 'vent', 'kt']].filter(([k]) => m[k] !== '' && m[k] != null).map(([k, t, u]) => `${t} ${m[k]} ${u}`).join(', ');
    const heure = (n, s) => `<select name="${n}">${Array.from({ length: 24 }, (_, h) => `<option value="${h}" ${h === s ? 'selected' : ''}>${h} h</option>`).join('')}</select>`, samedi = new Date(); samedi.setDate(samedi.getDate() + ((6 - samedi.getDay() + 7) % 7 || 7));
    function dessine() {
      const L = lis(), max = new Date(Date.now() + 14 * JOUR);
      z.innerHTML = `${L.length ? `<section class="p-carte"><h3>Alertes en cours</h3><ul class="g-l">${L.map((x) => `<li><b>${esc(x.ids.map(nomT).join(', '))}</b><span>${esc(new Date(x.de).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' }))}, entre ${new Date(x.de).getHours()} h et ${new Date(x.a).getHours()} h, au moins ${x.duree} h de suite</span><button type="button" class="p-bt" data-u="ote" data-de="${x.de}">Supprimer</button></li>`).join('')}</ul></section>` : ''}
        <section class="p-carte"><h3>Nouvelle alerte</h3><form class="u-form"><label><span>Terrains (un à trois)</span><input name="lieux" autocapitalize="characters" autocomplete="off" value="${esc([f.dep, f.arr].filter((x) => /^LF/.test(x || '')).join(' ') || 'LFBP')}"></label><label><span>Jour</span><input name="jour" type="date" min="${local(new Date())}" max="${local(max)}" value="${local(samedi)}"></label>
          <div class="g-deux"><label><span>Entre</span>${heure('de', 9)}</label><label><span>et</span>${heure('a', 18)}</label></div><label><span>Il me faut au moins</span><select name="duree">${[1, 2, 3, 4, 5, 6].map((h) => `<option value="${h}" ${h === 3 ? 'selected' : ''}>${h} h de suite</option>`).join('')}</select></label><p class="u-etat" role="status"></p><button type="submit" class="p-bt p-fort">Me prévenir</button></form></section>
        <section class="p-carte"><h3>Ce qu'il faut savoir</h3><ul class="u-l"><li>${mins ? `Tes minimums du moment sont pris en compte : ${esc(mins)}. Le vent traversier n'est pas regardé.` : 'Tu n\'as pas réglé tes minimums : seuls les seuils « VFR favorable » du site comptent. Règle-les dans « Moi ».'}</li><li>La prévision couvre 3 jours : l'alerte ne peut pas arriver plus tôt.</li><li>Seuls les terrains sont regardés, pas la route, les NOTAM ni les zones. Une alerte n'est pas un feu vert : prépare le vol.</li><li>Un message part aussi si la prévision se dégrade. Sans message, ne conclus rien : une notification peut se perdre.</li></ul></section>`;
    }
    z.addEventListener('submit', async (ev) => {
      ev.preventDefault(); const e = ev.target.elements, d = demande(Object.fromEntries(['lieux', 'jour', 'de', 'a', 'duree'].map((k) => [k, e[k].value]))), b = ev.target.querySelector('button'), P = window.AWW_push; if (typeof d === 'string') { dit(d, true); return; }
      const inconnu = d.ids.find((x) => !A.aptByIcao[x]); if (inconnu) { dit(`Terrain inconnu : ${inconnu}.`, true); return; } if (lis().length >= 3 && !lis().some((x) => x.de === d.de)) { dit('Trois alertes au plus : supprimes-en une.', true); return; }
      const non = P.empeche(Date.now() + 36e5); if (non) { dit(non, true); return; } b.disabled = true;
      try { if (await Notification.requestPermission() !== 'granted') throw new Error('Sans ton autorisation, aucune notification ne peut arriver.'); const s = await P.inscrit(); await P.poste('/volable', { endpoint: s.endpoint, ...d, mins: { ceil: m.ceil, vis: m.vis, wind: m.wind } }); store.set('volable', [...lis().filter((x) => x.de !== d.de), d]); dessine(); dit('Alerte enregistrée.'); }
      catch (x) { console.warn('volable', x); b.disabled = false; dit(x.message, true); }
    });
    z.addEventListener('click', async (ev) => {
      const b = ev.target.closest('[data-u="ote"]'); if (!b) return; b.disabled = true;
      try { const s = 'serviceWorker' in navigator && await (await navigator.serviceWorker.ready).pushManager.getSubscription(); if (s) await window.AWW_push.poste('/volable/stop', { endpoint: s.endpoint, de: +b.dataset.de }); store.set('volable', lis().filter((x) => x.de !== +b.dataset.de)); dessine(); dit('Alerte supprimée.'); } catch (x) { b.disabled = false; dit(`Rien n'est supprimé. ${x.message}`, true); }
    });
    dessine();
  };
})();
