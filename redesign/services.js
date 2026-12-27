/* « État des services » (connector/etat.js) : ce qui répond en ce moment, et une notification en cas de panne pour qui la demande. */
(function () {
  const A = window.AWW; if (!A) return;
  const { esc, store } = A, URL_ = 'https://aero-meteo-mcp.aero-meteo-ouest.workers.dev/veille/etat', NOMS = { donnees: 'Données du site (NOTAM, TAF)', metar: 'METAR direct', partage: 'Partage, groupe et suivi', trafic: 'Avions ADS-B', flarm: 'Avions FLARM', alertes: 'Notifications' };
  window.AWW_services = (z) => {
    const on = () => store.get('pannesPush', false);
    z.innerHTML = '<section class="p-carte"><ul class="s-l"><li>Lecture…</li></ul><p class="p-mot"></p><button type="button" class="p-bt" data-s="relire">Relire</button></section><section class="p-carte"><h3>Me prévenir en cas de panne</h3><p>Une notification sur cet appareil si les données, les METAR ou le partage s\'arrêtent plus de 30 minutes, puis quand ils reviennent. Trois appareils au plus.</p><p class="u-etat" role="status"></p><button type="button" class="p-bt" data-s="push"></button></section>';
    const L = z.querySelector('.s-l'), quand = z.querySelector('.p-mot'), dit = z.querySelector('.u-etat'), bp = z.querySelector('[data-s="push"]'), nomme = () => { bp.textContent = on() ? 'Ne plus me prévenir' : 'Me prévenir'; };
    const lis = async () => {
      L.innerHTML = '<li>Lecture…</li>'; quand.textContent = '';
      try { const r = await fetch(URL_, { signal: AbortSignal.timeout(25000) }), d = await r.json(); if (!r.ok || !Array.isArray(d.l)) throw new Error(d.error || `HTTP ${r.status}`); L.innerHTML = d.l.map((x) => `<li><b>${esc(NOMS[x.k] || x.k)}</b> : ${x.ok ? 'OK' : '<strong class="s-non">en panne</strong>'} <span>(${esc(x.d)})</span></li>`).join(''); quand.textContent = `Essayé à ${new Date(d.t).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}. Les avions viennent de réseaux bénévoles : un refus passager est normal.`; }
      catch (e) { console.warn('services', e.message); L.innerHTML = `<li><strong class="s-non">Service Cloudflare injoignable</strong> : ${navigator.onLine ? 'alertes, partage, suivi et avions ne marchent pas en ce moment.' : 'cet appareil n\'a pas de réseau.'} La carte et la préparation marchent sans lui.</li>`; }
    };
    z.addEventListener('click', async (ev) => {
      const s = (ev.target.closest('[data-s]') || { dataset: {} }).dataset.s; if (s === 'relire') { lis(); return; } if (s !== 'push') return; const P = window.AWW_push; bp.disabled = true;
      try {
        if (on()) { const a = 'serviceWorker' in navigator && await (await navigator.serviceWorker.ready).pushManager.getSubscription(); if (a) await P.poste('/pannes/stop', { endpoint: a.endpoint }); store.set('pannesPush', false); dit.textContent = 'Arrêté.'; }
        else { const non = P.empeche(Date.now() + 36e5); if (non) throw new Error(non); if (await Notification.requestPermission() !== 'granted') throw new Error('Sans ton autorisation, aucune notification ne peut arriver.'); await P.poste('/pannes', { endpoint: (await P.inscrit()).endpoint }); store.set('pannesPush', true); dit.textContent = 'C\'est noté. À refaire tous les 6 mois.'; }
      } catch (e) { console.warn('services', e); dit.textContent = e.message; } bp.disabled = false; nomme();
    });
    nomme(); lis();
  };
})();
