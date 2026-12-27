/* « VAC modifiées » : cartes VAC changées au dernier cycle AIRAC, ancienne et nouvelle édition côte à côte, différences entourées (scripts/airac.py). Aucune interprétation : la raison affichée est celle que le SIA écrit sur la carte. */
(function () {
  const A = window.AWW; if (!A) return;
  const { esc } = A, D = 'data/airac/', JOUR = 864e5, fr = (iso) => iso.split('-').reverse().join('/'), pl = (n, m) => `${n} ${m}${n > 1 ? 's' : ''}`;
  // comparaison encore bonne : le cycle comparé est celui en vigueur (28 jours)
  const bonne = (d, now = Date.now()) => !!d && !!d.data && /^\d{4}-\d\d-\d\d$/.test(d.cycle || '') && now >= Date.parse(d.cycle) && now < Date.parse(d.cycle) + 28 * JOUR;
  console.assert((() => { const T = Date.UTC(2026, 11, 27); return bonne({ cycle: '2026-12-24', data: {} }, T) && !bonne({ cycle: '2026-11-26', data: {} }, T) && !bonne({ cycle: '2026-12-24' }, T) && !bonne(null, T); })(), 'airac : comparaison du cycle en vigueur seulement');
  let lu = null; const lis = () => (lu = lu || fetch(`${D}index.json`, { cache: 'no-cache' }).then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); }).then((d) => { if (!bonne(d)) throw new Error('autre cycle'); return d; }).catch((e) => { lu = null; throw e; }));
  // état d'un terrain : 'change', 'nouveau', 'pareil', ou '' si non comparé (jamais « pareil » par défaut)
  const etat = (d, i) => (d.data[i] ? 'change' : (d.nouveaux || []).includes(i) ? 'nouveau' : (d.compares || []).includes(i) && !(d.rates || []).includes(i) ? 'pareil' : '');
  console.assert((() => { const d = { data: { LFAA: [] }, nouveaux: ['LFBB'], compares: ['LFAA', 'LFCC', 'LFDD'], rates: ['LFDD'] }; return ['LFAA', 'LFBB', 'LFCC', 'LFDD', 'LFEE'].map((i) => etat(d, i)).join() === 'change,nouveau,pareil,,'; })(), 'airac : terrain non comparé jamais dit inchangé');
  const nom = (i) => { const a = A.aptByIcao[i]; return a && a.name ? `${i} ${a.name}` : i;
  };
  window.AWW_airac = async (z, vol) => {
    z.innerHTML = '<section class="p-carte"><p role="status">Lecture…</p></section>'; let d;
    try { d = await lis(); } catch (e) { console.warn('airac', e.message); z.innerHTML = '<section class="p-carte"><p><b>Comparaison non disponible</b> pour le cycle en vigueur. Lis la VAC entière : rien ne dit ici qu\'elle n\'a pas changé.</p></section>'; return; }
    const ids = Object.keys(d.data).sort(), miens = [...new Set([...(vol || []), ...A.favs()])], devant = ids.filter((i) => miens.includes(i)), reste = ids.filter((i) => !miens.includes(i));
    const bt = (i) => `<button type="button" class="p-choix" data-i="${esc(i)}"><b>${esc(nom(i))}</b><span>${pl(d.data[i].length, 'page')} modifiée${d.data[i].length > 1 ? 's' : ''}</span></button>`;
    const liste = () => { z.innerHTML = `<section class="p-carte"><p>Du ${esc(fr(d.avant))} au ${esc(fr(d.cycle))} : <b>${pl(ids.length, 'VAC')} modifiée${ids.length > 1 ? 's' : ''}</b> sur ${d.compares.length} comparées.${(d.rates || []).length ? ` Non comparées : ${esc(d.rates.join(', '))}.` : ''}</p>
        ${miens.length ? `<h3>Tes terrains</h3><ul>${miens.map((i) => ({ change: '', nouveau: `<li>${esc(nom(i))} : VAC nouvelle</li>`, pareil: `<li>${esc(nom(i))} : inchangée</li>`, '': `<li>${esc(nom(i))} : non comparée, à vérifier</li>` }[etat(d, i)])).join('')}</ul><div class="p-liste">${devant.map(bt).join('')}</div>` : ''}</section>
        ${reste.length ? `<section class="p-carte"><h3>${miens.length ? 'Les autres' : 'Toutes'}</h3><div class="p-liste">${reste.map(bt).join('')}</div></section>` : ''}`; };
    const fiche = (i) => { z.innerHTML = `<section class="p-carte"><div class="p-actes"><button type="button" class="p-bt" data-r>Retour à la liste</button><a class="p-bt u-a" href="data/vac/${esc(i)}.pdf" target="_blank" rel="noopener">VAC en vigueur</a></div><h3>${esc(nom(i))}</h3><p class="p-mot">Différences entourées par le site, du ${esc(fr(d.avant))} au ${esc(fr(d.cycle))}. Un détail peut lui échapper : pour voler, lis la VAC en vigueur. Touche une image pour l'agrandir.</p></section>
        ${d.data[i].map((p) => `<section class="p-carte"><h3>Page ${+p.p}${p.n ? `, ${pl(+p.n, 'zone')} entourée${p.n > 1 ? 's' : ''}` : p.av ? ', retirée' : ', ajoutée'}</h3>${p.chg ? `<p><b>Écrit par le SIA</b> : ${esc(p.chg)}</p>` : ''}<div class="q-deux">${[['av', 'Avant'], ['ap', 'Maintenant']].filter(([k]) => /^[\w-]+\.webp$/.test(p[k] || '')).map(([k, t]) => `<figure><figcaption>${t}</figcaption><a href="${D}${p[k]}" target="_blank" rel="noopener"><img loading="lazy" alt="${esc(i)}, page ${+p.p}, ${t.toLowerCase()}" src="${D}${p[k]}"></a></figure>`).join('')}</div></section>`).join('')}`; };
    z.addEventListener('click', (e) => { const b = e.target.closest('[data-i],[data-r]'); if (!b) return; if (b.dataset.i) fiche(b.dataset.i); else liste(); z.closest('.p-cadre')?.scrollTo?.(0, 0); });
    liste();
  };
  Object.assign(window.AWW_airac, { lis, etat });
})();
