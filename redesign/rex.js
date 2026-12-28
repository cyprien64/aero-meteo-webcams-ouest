/* Retours d'expérience par terrain : ce qu'un pilote a appris sur place. Gardés sur l'appareil ; chaque note peut être partagée avec « Mon groupe » (redesign/groupe.js), chiffrée.
   C'est l'avis d'un pilote : rappelé à la préparation et dans le briefing, jamais compté dans le résultat. Lecture commune : AWW.rexDe (map.js). */
(function () {
  const A = window.AWW, K = window.AWW_kit, B = window.AWW_boite, G = window.AWW_groupe; if (!A || !K || !B || !G) return;
  const { esc, store } = A, nom = (id) => (A.aptByIcao[id] || {}).name || id, jour = (t) => new Date(t).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
  const AIDE = { 'Arrivée et circuit': 'Le repère qui aide à trouver le terrain, un village à éviter, un vent arrière serré', Piste: 'Une bosse, une pente, une piste molle après la pluie', 'Au sol': 'Où rouler, où se garer, un passage étroit', Radio: 'Qui répond, un indicatif, une zone sans réception', Météo: 'Des rabattants par vent de sud, de la brume le matin', Accueil: 'Où payer, qui appeler pour l\'essence, où manger', Autre: 'Ce que tu voudrais savoir avant d\'y retourner' };

  window.AWW_rex = (z, x) => {
    const ad = typeof x === 'string' ? x : (x && x.ad) || ''; let form = x && x.saisir ? {} : null, filtre = '', dernier = '';
    const mes = () => store.get('rex', {}), g = () => store.get('groupe', null), pose = (o) => { store.set('rex', o); return JSON.stringify(store.get('rex', {})) === JSON.stringify(o); };
    const dit = (t, non) => { dernier = t; const e = z.querySelector('.u-etat'); if (e) { e.textContent = t; e.classList.toggle('u-non', !!non); } };
    const envoie = async (fait, rate) => { if (!g()) { dit(fait); return; } try { await G.retours(); dit(fait); } catch (e) { dit(`${rate} ${e.message}`, true); } };   // « retiré » ou « partagé » ne se dit qu'une fois le groupe à jour
    const note = (r) => { const m = r.k in mes(), p = m && g() && r.part === g().code;
      return `<li class="r-note${r.grave ? ' r-grave' : ''}"><b>${r.grave ? 'Attention, ' : ''}${esc(r.th)}${r.q ? `, piste ${esc(r.q)}` : ''}</b><span>${esc(r.txt)}</span><small>${m ? 'Moi' : esc(r.nom)}, le ${jour(r.t)}${Date.now() - r.t > 365 * 864e5 ? ', plus d\'un an : à vérifier' : ''}${p ? ', partagée avec le groupe' : ''}</small>${m ? `<div class="p-actes"><button type="button" class="p-bt" data-r="modifie" data-k="${esc(r.k)}">Modifier</button>${g() ? `<button type="button" class="p-bt" data-r="partage" data-k="${esc(r.k)}">${p ? 'Ne plus partager' : 'Partager'}</button>` : ''}<button type="button" class="p-bt" data-r="supprime" data-k="${esc(r.k)}">Supprimer</button></div>` : ''}</li>`; };
    const saisie = () => { const f = form, th = f.th || 'Arrivée et circuit';
      return `<form class="u-form">${ad ? '' : `<label><span>Terrain (code OACI)</span><input name="ad" maxlength="4" autocapitalize="characters" autocomplete="off" required value="${esc(f.ad || '')}"></label>`}<label><span>Sujet</span><select name="th">${Object.keys(AIDE).map((k) => `<option${k === th ? ' selected' : ''}>${k}</option>`).join('')}</select></label>
        <label><span>Ce qu'il faut savoir</span><textarea name="txt" rows="4" maxlength="500" required placeholder="${esc(AIDE[th])}">${esc(f.txt || '')}</textarea></label><label><span>Piste, si elle compte</span><input name="q" maxlength="3" autocomplete="off" placeholder="27" value="${esc(f.q || '')}"></label>
        <label class="g-case"><input type="checkbox" name="grave" ${f.grave ? 'checked' : ''}><span>Point d'attention : dis-le moi avant chaque vol ici</span></label>${g() ? `<label class="g-case"><input type="checkbox" name="part" ${f.part === g().code ? 'checked' : ''}><span>Partager avec mon groupe</span></label>` : ''}
        <div class="p-actes"><button type="submit" class="p-bt p-fort">Enregistrer</button><button type="button" class="p-bt" data-r="annule">Annuler</button></div></form>`; };
    function dessine() {
      const ids = ad ? [ad] : [...new Set([...Object.values(mes()).map((r) => r.ad), ...A.rexRecus().map((r) => r.ad)])].filter((id) => !filtre || `${id} ${nom(id)}`.toLowerCase().includes(filtre)).sort((a, b) => nom(a).localeCompare(nom(b)));
      const vieille = ad && store.get('adnotes', {})[ad], listes = ids.map((id) => { const L = A.rexDe(id); return L.length ? `${ad ? '' : `<h3 class="r-ad">${esc(nom(id))} <small>${esc(id)}</small></h3>`}<ul class="g-l">${L.map(note).join('')}</ul>` : ''; }).join('');
      z.innerHTML = `<section class="p-carte"><h3>${ad ? `${esc(nom(ad))} <small>${esc(ad)}</small>` : 'Tous mes terrains'}</h3><p class="u-etat" role="status">${esc(dernier)}</p>
        ${form ? saisie() : `<div class="p-actes"><button type="button" class="p-bt p-fort" data-r="ajoute">Ajouter un retour</button></div>`}
        ${ad || form ? '' : `<label class="r-filtre"><span>Chercher un terrain</span><input type="search" autocomplete="off" value="${esc(filtre)}"></label>`}
        <div class="r-listes">${listes || `<p>${filtre ? 'Aucun terrain trouvé.' : `Aucun retour${ad ? ' sur ce terrain' : ''}. Note ce que tu aurais aimé savoir avant d'y aller.`}</p>`}</div>${vieille ? `<p class="r-vieille"><b>Ta note de préparation</b><br>${esc(vieille)}</p>` : ''}</section>
        <section class="p-carte"><h3>Ce qu'il faut savoir</h3><ul class="u-l"><li>Un point d'attention revient à chaque préparation vers ce terrain, et dans le briefing à écouter.</li><li>C'est l'avis d'un pilote : la VAC et les NOTAM passent avant. Il ne change jamais le résultat.</li><li>${g() ? 'Une note reste sur tes appareils. Tu choisis lesquelles partager : le groupe les garde 90 jours après ta dernière visite.' : 'Tes notes restent sur cet appareil. Pour en partager, crée « Mon groupe » dans l\'onglet Moi.'}</li></ul></section>`;
    }
    // garde la recherche en cours : sinon le champ remplacé perd ce qui est en train d'être tapé
    const redessine = () => { const a = document.activeElement, c = z.contains(a) && a.type === 'search' ? a.selectionStart : null; dessine(); if (c == null) return; const i = z.querySelector('[type="search"]'); i.focus(); i.setSelectionRange(c, c); };
    z.addEventListener('change', (ev) => { if (ev.target.name === 'th') z.querySelector('[name="txt"]').placeholder = AIDE[ev.target.value]; });
    z.addEventListener('input', (ev) => { if (ev.target.type !== 'search') return; filtre = ev.target.value.trim().toLowerCase(); redessine(); });
    z.addEventListener('submit', async (ev) => {
      ev.preventDefault(); const e = ev.target.elements, id = ad || e.ad.value.trim().toUpperCase(); if (!A.aptByIcao[id]) { dit('Terrain inconnu : écris son code, par exemple LFBP.', true); return; }
      if (e.q.value.trim() && !/^(0?[1-9]|[12]\d|3[0-6])[LRC]?$/i.test(e.q.value.trim())) { dit('Piste : écris deux chiffres, par exemple 27.', true); return; }
      const r = G.retour({ ad: id, t: form.t || Date.now(), th: e.th.value, txt: e.txt.value, q: e.q.value.trim().toUpperCase(), grave: e.grave.checked, k: form.k || B.sort(9) }); if (!r) { dit('Écris ce qu\'il faut savoir.', true); return; }
      const { k, nom: _, ...reste } = r, avant = form.part; if (e.part ? e.part.checked : avant) reste.part = e.part ? g().code : avant;
      if (!pose({ ...mes(), [k]: reste })) { dit('Pas enregistré : le stockage de cet appareil est plein ou bloqué.', true); return; }   // la saisie reste à l'écran
      form = null; dernier = 'Retour enregistré.'; dessine(); if (reste.part || avant) await envoie(reste.part ? 'Retour enregistré et partagé.' : 'Retour enregistré, retiré du groupe.', reste.part ? 'Retour enregistré. Pas encore partagé :' : 'Retour enregistré. Pas encore retiré du groupe, qui le lit toujours :');
    });
    z.addEventListener('click', async (ev) => {
      const b = ev.target.closest('button[data-r]'); if (!b) return; const k = b.dataset.k, M = mes(), r = M[k];
      if (b.dataset.r === 'ajoute') { form = {}; dernier = ''; dessine(); z.querySelector('.u-form input, .u-form select').focus(); } else if (b.dataset.r === 'annule') { form = null; dernier = ''; dessine(); }
      else if (b.dataset.r === 'modifie' && r) { form = { ...r, k }; dernier = ''; dessine(); z.querySelector('[name="txt"]').focus(); }
      else if (b.dataset.r === 'partage' && r) { const on = r.part === g().code; pose({ ...M, [k]: { ...r, part: on ? undefined : g().code } }); dernier = on ? 'Retrait du groupe…' : 'Envoi au groupe…'; dessine(); await envoie(on ? 'Retour retiré du groupe.' : 'Retour partagé.', on ? 'Pas encore retiré du groupe, qui le lit toujours. Il partira à ta prochaine visite :' : 'Pas encore partagé :'); }
      else if (b.dataset.r === 'supprime' && r) { if (!(await window.AWW_confirm('Supprimer ce retour d\'expérience ?'))) return; const { [k]: _, ...autres } = mes(); pose(autres); dernier = r.part ? 'Retour supprimé de cet appareil…' : 'Retour supprimé.'; dessine(); if (r.part) await envoie('Retour supprimé, ici et dans le groupe.', 'Retour supprimé ici. Pas encore retiré du groupe, qui le lit toujours :'); }
    });
    dessine(); if (g()) G.retours().then(() => { if (!form && z.isConnected) redessine(); }).catch((e) => console.warn('retours', e.message));
  };
})();
