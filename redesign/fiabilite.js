/* Résumé local des vérifications de TAF, sans conseil de vol ni appel réseau. */
(function () {
  const A = window.AWW;
  if (!A || !A.store || typeof A.esc !== 'function') return;
  const HORIZONS = [3, 6, 12], RESULTATS = ['juste', 'optimiste', 'pessimiste', 'non_verifie'];
  const echappe = A.esc;
  const quantite = (nombre, singulier, pluriel) => `${nombre} ${nombre === 1 ? singulier : pluriel}`;
  function resume(etat) {
    const r = { total: { juste: 0, optimiste: 0, pessimiste: 0, non_verifie: 0 }, horizons: {} };
    HORIZONS.forEach((h) => { r.horizons[h] = { juste: 0, optimiste: 0, pessimiste: 0, non_verifie: 0 }; });
    const jours = etat && etat.jours && typeof etat.jours === 'object' ? etat.jours : {};
    Object.values(jours).forEach((jour) => {
      if (!jour || typeof jour !== 'object') return;
      HORIZONS.forEach((h) => {
        const valeurs = jour[String(h)];
        if (!valeurs || typeof valeurs !== 'object') return;
        RESULTATS.forEach((k) => {
          const n = Number(valeurs[k]);
          if (Number.isFinite(n) && n > 0) { const compte = Math.floor(n); r.horizons[h][k] += compte; r.total[k] += compte; }
        });
      });
    });
    return r;
  }
  console.assert((() => {
    const r = resume({ jours: { '2026-12-01': { '3': { juste: 2, optimiste: 1 }, '6': { non_verifie: 4 } } } });
    return r.total.juste === 2 && r.total.optimiste === 1 && r.total.non_verifie === 4 && r.horizons[6].non_verifie === 4;
  })(), 'fiabilite : résumé des comptes');

  function rendu(boite, options) {
    if (!boite || !boite.replaceChildren) return;
    options = options || {};
    const icao = String(options.icao || '');
    const valide = /^[A-Z0-9]{4}$/.test(icao);
    const cle = `fiabilite-${icao}`;
    let etat = options.etat, erreur = '';
    if (!valide) erreur = 'Code terrain non indiqué.';
    if (etat === undefined || etat === null) {
      try {
        etat = valide ? A.store.get(cle, {}) : {};
        const brut = valide ? localStorage.getItem(`aww.${cle}`) : null;
        if (brut !== null) {
          try { if (JSON.stringify(JSON.parse(brut)) !== JSON.stringify(etat)) erreur = 'Les données locales sont illisibles. Elles n’ont pas été remplacées.'; }
          catch { erreur = 'Les données locales sont illisibles. Elles n’ont pas été remplacées.'; }
        }
      } catch { erreur = 'Impossible de lire les données locales.'; etat = {}; }
    } else {
      try {
        const serialise = JSON.stringify(etat);
        if (!valide || !etat || typeof etat !== 'object' || Array.isArray(etat) || serialise.length > 400_000) throw new Error('données invalides');
        A.store.set(cle, etat);
        if (JSON.stringify(A.store.get(cle, {})) !== serialise) erreur = 'Enregistrement impossible : stockage local plein ou illisible. Tes données n’ont pas été enregistrées.';
      } catch { erreur = 'Enregistrement impossible : stockage local plein ou illisible. Tes données n’ont pas été enregistrées.'; }
    }
    if (!etat || typeof etat !== 'object' || Array.isArray(etat)) etat = {};
    const r = resume(etat), verifiees = r.total.juste + r.total.optimiste + r.total.pessimiste;
    const barres = HORIZONS.map((h) => {
      const c = r.horizons[h], total = c.juste + c.optimiste + c.pessimiste;
      const morceaux = ['juste', 'optimiste', 'pessimiste'].map((k) => {
        const largeur = total ? (100 * c[k] / total) : 0;
        return `<span class="fiab-${k}" style="width:${largeur}%" aria-hidden="true"></span>`;
      }).join('');
      const texte = `${quantite(c.juste, 'juste', 'justes')}, ${quantite(c.optimiste, 'trop optimiste', 'trop optimistes')}, ${quantite(c.pessimiste, 'trop pessimiste', 'trop pessimistes')}, ${quantite(c.non_verifie, 'non vérifiée', 'non vérifiées')}`;
      return `<section class="fiab-echeance"><div class="fiab-ligne"><strong>+${h} h</strong><span>${quantite(total, 'vérifiée', 'vérifiées')} · ${quantite(c.non_verifie, 'non vérifiée', 'non vérifiées')}</span></div><div class="fiab-barre" role="img" aria-label="${echappe(`+${h} h : ${texte}`)}">${morceaux}</div><p>${echappe(texte)}</p></section>`;
    }).join('');
    const texte = `${quantite(verifiees, 'prévision vérifiée', 'prévisions vérifiées')} en 60 jours : ${quantite(r.total.juste, 'juste', 'justes')}, ${quantite(r.total.optimiste, 'trop optimiste', 'trop optimistes')}, ${quantite(r.total.pessimiste, 'trop pessimiste', 'trop pessimistes')}.`;
    boite.classList.add('aww-fiabilite');
    boite.innerHTML = `<article class="fiab-carte"><p class="fiab-terrain">${echappe(icao || 'Terrain')}</p><h2>La prévision disait vrai&nbsp;?</h2><p class="fiab-resume">${echappe(texte)}</p>${verifiees < 20 ? '<p class="fiab-recul">Pas encore assez de recul.</p>' : ''}<div class="fiab-echeances">${barres}</div><p class="fiab-mode">Comparaison de la catégorie TAF annoncée à +3, +6 et +12 h avec le METAR observé à moins de 30 min. VFR, MVFR, IFR et LIFR suivent les seuils de la carte. Sans METAR dans cette fenêtre&nbsp;: non vérifié. Chaque prévision ne compte qu’une fois.</p>${erreur ? `<p class="fiab-erreur" role="alert">${echappe(erreur)}</p>` : ''}</article>`;
    return r;
  }
  window.AWW_fiabilite = rendu;
})();
