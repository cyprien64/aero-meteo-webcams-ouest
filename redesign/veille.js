/* « Me prévenir, même site fermé » (nouveau graphisme) : inscrit le vol au serveur gratuit du site (connector/veille.js), qui compare TAF et NOTAM toutes les 30 min.
   Lu au premier appui (redesign/resultat.js). Aussi METAR sous les minimums, SIGMET près de la route et point du matin (réglages : redesign/alertes.js).
   Envoyé : adresse de notification du téléphone, heure de départ, codes et positions des terrains, minimums, réglages. Rien d'autre. */
(function () {
  const A = window.AWW, PV = A && A.prep; if (!PV) return;
  const URL_V = 'https://aero-meteo-mcp.aero-meteo-ouest.workers.dev/veille', ios = /iPhone|iPad/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
  const installe = () => navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
  // raison pour laquelle ce vol ne peut pas être surveillé ici ; vide : tout va bien
  function empeche({ push, ios: i, installe: ins, refuse, dep }, now = Date.now()) {
    if (i && !ins) return 'Sur iPhone et iPad, installe d\'abord le site : bouton Partager, « Sur l\'écran d\'accueil », puis ouvre-le depuis son icône.';
    if (!push) return 'Ce navigateur ne sait pas recevoir de notification.';
    if (refuse) return 'Les notifications sont refusées pour ce site : autorise-les dans les réglages de l\'appareil.';
    return !(dep > now) ? 'L\'heure de départ est passée.' : dep - now > 48 * 36e5 ? 'Possible dans les 48 h avant le départ : reviens plus près du vol.' : '';
  }
  console.assert((() => { const o = { push: true, ios: false, installe: false, refuse: false, dep: 36e5 }; return empeche(o, 0) === '' && /écran d'accueil/.test(empeche({ ...o, ios: true, push: false }, 0)) && empeche({ ...o, ios: true, installe: true }, 0) === '' && /refusées/.test(empeche({ ...o, refuse: true }, 0)) && /passée/.test(empeche(o, 72e5)) && /48 h/.test(empeche({ ...o, dep: 50 * 36e5 }, 0)); })(), 'empeche : surveillance');
  const octets = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
  const poste = async (quoi, o) => { const r = await fetch(`${URL_V}${quoi}`, { method: 'POST', body: JSON.stringify(o) }), d = await r.json().catch(() => ({})); if (!r.ok) throw new Error(d.error || `serveur : HTTP ${r.status}`); return d; };

  // inscription aux notifications, partagée avec l'alerte « volable » (redesign/volable.js) ; refaite seulement si la clé du serveur a changé
  const pousse = () => 'PushManager' in window && 'serviceWorker' in navigator && 'Notification' in window;
  async function inscrit() {
    const r = await fetch(`${URL_V}/cle`), c = await r.json().catch(() => ({})); if (!r.ok || !c.cle) throw new Error(c.error || 'service pas encore en ligne');
    const pm = (await navigator.serviceWorker.ready).pushManager, vieux = await pm.getSubscription(), k = vieux && vieux.options && vieux.options.applicationServerKey; if (k && String(new Uint8Array(k)) === String(octets(c.cle))) return { endpoint: vieux.endpoint, pas: c.pas };
    if (vieux) await vieux.unsubscribe(); const s = await pm.subscribe({ userVisibleOnly: true, applicationServerKey: octets(c.cle) }); return { endpoint: s.endpoint, pas: c.pas };
  }
  const alertes = () => PV.store && (A.store.get('volable', []).some((x) => x.a > Date.now()) || A.store.get('pannesPush', false));   // la même inscription sert à d'autres alertes : ne pas la retirer
  const demande = (endpoint, dep, ids, etapes) => { const m = A.store.get('minima', {}), g = A.store.get('alertes', {}), P = ids.map((i) => A.aptByIcao[i]); return { endpoint, dep: new Date(dep).toISOString(), ids, etapes, avance: g.avance || 6, matin: g.matin ?? null, mins: { ceil: m.ceil, vis: m.vis, wind: m.wind }, ...(P.every(Boolean) ? { pts: P.map((a) => [+a.la, +a.lo]) } : {}) }; };
  const reinscrit = async ({ dep, ids, etapes }) => { const s = await inscrit(); return poste('', demande(s.endpoint, dep, ids, etapes)); };
  window.AWW_push = { poste, inscrit, reinscrit, empeche: (dep) => empeche({ push: pousse(), ios, installe: installe(), refuse: pousse() && Notification.permission === 'denied', dep }) };

  window.AWW_veille = async (bouton, dit) => {
    const T = window.AWW_LASTTRIP, dep = T[0].depT, k = PV.store.get('veille', null); bouton.disabled = true;
    try {
      const push = pousse();
      if (k && k.dep > Date.now()) {   // déjà en route : arrêter
        const s = push && await (await navigator.serviceWorker.ready).pushManager.getSubscription(); if (s) { await poste('/stop', { endpoint: s.endpoint }); if (!alertes()) await s.unsubscribe(); }
        PV.store.set('veille', null); bouton.textContent = 'Me prévenir, même site fermé'; dit('Surveillance arrêtée.'); return;
      }
      const non = empeche({ push, ios, installe: installe(), refuse: push && Notification.permission === 'denied', dep: +dep }); if (non) { dit(non); return; }
      if (await Notification.requestPermission() !== 'granted') { dit('Sans ton autorisation, aucune notification ne peut arriver.'); return; }   // avant tout appel réseau : Safari l'exige juste après l'appui
      const s = await inscrit(), ids = [...new Set(T.flatMap((b) => [b.f.dep, b.f.arr, b.f.alt]).filter(Boolean))], rang = (i) => ids.indexOf(i);
      const etapes = T.flatMap((b) => [[b.f.dep, b.f.arr], ...(b.f.alt ? [[b.f.arr, b.f.alt]] : [])]).map((e) => e.map(rang)).slice(0, 16);
      const { sans = [] } = await poste('', demande(s.endpoint, +dep, ids, etapes));
      PV.store.set('veille', { dep: +dep, ids, etapes }); bouton.textContent = 'Arrêter la surveillance';
      dit(`${ids.join(', ')} surveillés jusqu'au départ, toutes les ${s.pas || 30} min : NOTAM nouveaux, TAF nouveaux dans les 12 h avant, METAR sous tes minimums et SIGMET près de la route dans les ${A.store.get('alertes', {}).avance || 6} h avant. ${sans.length ? `NOTAM de ${sans.join(', ')} non surveillés, car non collectés : lis-les sur SOFIA-Briefing. ` : ''}Un seul vol à la fois. Sans notification, vérifie quand même avec « Je pars ».`);
    } catch (e) { console.warn('veille', e); dit(`Surveillance impossible : ${e.message}.`); } finally { bouton.disabled = false; }
  };
})();
