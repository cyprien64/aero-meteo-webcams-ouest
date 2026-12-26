/* Petits écrans du nouveau graphisme, ouverts à la demande par-dessus la page : AWW_kit.ouvre(nom, données) (shell.js).
   Ici : le cadre commun (titre, Fermer, Échap, focus) et la liste des écrans. Chaque écran est un fichier à part, lu au premier appui. */
(function () {
  const A = window.AWW, K = window.AWW_kit; if (!A || !K) return;
  const { el } = K, lus = {}, pile = [];
  // t : titre ; css : styles à part ; va(corps, données) : dessine, et rend une fonction de fermeture s'il y en a une ; large : prend tout l'écran ; seul : l'écran a déjà son cadre
  const E = {
    listes: { t: 'Mes check-lists', css: 1, va: (z) => { window.AWW_listes(z); } },
    metar: { t: 'S\'entraîner au METAR', css: 1, va: (z) => { window.AWW_metarJeu(z); } },
    apres: { t: 'Après le vol', css: 1, va: (z, vol) => { window.AWW_apres(z, vol); return () => { if (z.__awwApres) z.__awwApres(); }; } },
    vols: { t: 'Mes vols enregistrés', fichier: 'apres', css: 1, va: (z) => mesVols(z) },
    terrains: { seul: true, css: 1, va: (z, carnet) => { window.AWW_terrains(null, carnet); } },
    repeter: { t: 'Répéter ce vol', fichier: '', va: (z, trip) => repeter(z, trip) },
    survol: { t: 'Survoler la route', css: 1, large: true, va: (z, trip) => window.AWW_survol(z, trip) },
    blanc: { t: 'Vol à blanc', css: 1, va: (z, trip, ferme) => window.AWW_blanc(z, trip, ferme) },
    examen: { t: 'L\'examinateur', css: 1, va: (z, trip) => window.AWW_examen(z, trip) },
    sejour: { t: 'Rentrer un autre jour', css: 1, va: (z, trip) => window.AWW_sejour(z, trip) },
    suivi: { t: 'Prévenir un proche', css: 1, va: (z, route) => { window.AWW_suivi(z, route); } },
  };
  const charge = (nom) => {
    const e = E[nom], f = e.fichier ?? nom; if (!f) return Promise.resolve();
    return (lus[f] = lus[f] || Promise.all([K.lire('script', 'src', `redesign/${f}.js`), e.css && K.style(`redesign/${f}.css`)]).catch((x) => { delete lus[f]; throw x; }));
  };

  function cadre(e) {
    const retour = document.activeElement, box = el('section', `p-cadre aww-ciel${e.large ? ' p-large' : ''}`), corps = el('div', 'p-corps'); let fin = null;
    box.dataset.ciel = 'neutre'; box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-label', e.t);
    box.append(el('header', 'p-tete', `<h2>${A.esc(e.t)}</h2><button type="button" class="p-fermer" aria-label="Fermer ${A.esc(e.t)}">Fermer</button>`), corps);
    const ferme = () => { const i = pile.indexOf(me); if (i < 0) return; pile.splice(i, 1); if (typeof fin === 'function') fin(); box.remove(); if (retour && retour.isConnected) retour.focus({ preventScroll: true }); };
    const me = { box, ferme }; pile.push(me); box.querySelector('.p-fermer').addEventListener('click', ferme); document.body.append(box); box.querySelector('.p-fermer').focus({ preventScroll: true });
    return { corps, ferme, pose: (f) => { fin = f; } };
  }
  window.addEventListener('keydown', (ev) => {   // avant la carte : Échap et Tab restent dans l'écran du dessus
    const h = pile[pile.length - 1]; if (!h || !h.box.getClientRects().length || document.querySelector('dialog[open]')) return;   // caché pendant un vol à blanc
    if (ev.key === 'Escape') { ev.stopImmediatePropagation(); h.ferme(); return; }
    if (ev.key !== 'Tab') return;
    const f = [...h.box.querySelectorAll('button, input, select, textarea, summary, a[href], [tabindex="0"]')].filter((x) => !x.disabled && x.getClientRects().length), i = f.indexOf(document.activeElement);
    if (f.length && (i < 0 || (ev.shiftKey ? i === 0 : i === f.length - 1))) { ev.preventDefault(); f[ev.shiftKey ? f.length - 1 : 0].focus(); }
  }, true);

  const carte = (id, titre, txt) => `<button type="button" class="p-choix" data-va="${id}"><b>${titre}</b><span>${txt}</span></button>`;
  function repeter(z, trip) {
    const autre = trip[0].f.dep !== trip[trip.length - 1].f.arr;
    z.innerHTML = `<div class="p-liste">${carte('survol', 'Survoler la route', 'Le relief, les espaces et tes points, vus du ciel')}${carte('blanc', 'Vol à blanc', 'Joue le vol avec des imprévus, avant de le faire')}${carte('examen', 'L\'examinateur', 'Dix questions sur ta propre préparation')}${autre ? carte('sejour', 'Rentrer un autre jour', 'Le risque de rester bloqué sur place') : ''}</div>`;
    z.addEventListener('click', (e) => { const b = e.target.closest('[data-va]'); if (b) K.ouvre(b.dataset.va, trip); });
  }
  function mesVols(z) {
    const esc = A.esc, dessine = () => {
      let L; try { L = window.AWW_apres.vols().slice().reverse(); } catch (x) { z.innerHTML = `<p class="p-vide" role="alert">${esc(x.message)}</p>`; return; }
      z.innerHTML = L.length ? `<div class="p-liste">${L.map((v, i) => { const a = window.AWW_apres.analyse(v.vol), R = v.vol.route || [], t = a.dep ?? (a.pts[0] || {}).t; return `<button type="button" class="p-choix" data-n="${i}"><b>${R.length ? esc([R[0].dep, ...R.map((x) => x.arr)].join(' → ')) : 'Vol sans route'}</b><span>${t ? new Date(t).toLocaleString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }) : 'date inconnue'} · ${Math.round(a.distanceNm)} NM</span></button>`; }).join('')}</div><p class="p-mot">Les 15 derniers vols, gardés seulement sur cet appareil.</p>`
        : '<p class="p-vide">Aucun vol enregistré. Lance « En vol » avant de décoller : le trajet se garde tout seul.</p>';
      z.onclick = (e) => { const b = e.target.closest('[data-n]'); if (b) K.ouvre('apres', L[+b.dataset.n].vol).then(() => { const o = new MutationObserver(() => { if (z.isConnected && pile.length && pile[pile.length - 1].box.contains(z)) { o.disconnect(); dessine(); } }); o.observe(document.body, { childList: true }); }); };   // retour du bilan : le vol a pu être supprimé
    };
    dessine();
  }

  // discret : ne montre rien, rend seulement ce que l'écran prépare pour le mode en vol (suivi par un proche)
  window.AWW_plus = async (nom, x) => {
    const e = E[nom]; if (!e) throw new Error(`écran inconnu : ${nom}`);
    if (x && x.discret) { if (nom === 'suivi' && !A.store.get('suivi', null)) return null; await charge(nom); return window.AWW_suivi.vol(); }
    await charge(nom); if (e.seul) { e.va(null, x); return null; }
    const c = cadre(e); try { c.pose(await e.va(c.corps, x, c.ferme)); } catch (y) { c.ferme(); throw y; }
    return null;
  };
})();
