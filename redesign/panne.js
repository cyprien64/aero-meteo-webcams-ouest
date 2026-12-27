/* Pannes signalées toutes seules, si le pilote a dit oui (Aide, « Un problème ? ») : texte de l'erreur, fichier, version, famille d'appareil. Ni nom, ni position, ni vol : les textes entre guillemets, les adresses et les nombres à virgule sont retirés avant l'envoi. */
(function () {
  const A = window.AWW; if (!A) return;
  const { esc, store } = A, URL_ = 'https://aero-meteo-mcp.aero-meteo-ouest.workers.dev/panne', vues = new Set(); let branche = false;
  const nettoie = (m) => String(m).replace(/[a-z][a-z0-9+.-]*:\/\/\S+/gi, '(adresse)').replace(/"[^"]*"|«[^»]*»|“[^”]*”/g, '"…"').replace(/'([^']*)'/g, (x, y) => (/^[a-z_$][\w$.]{0,23}$/.test(y) ? x : '\'…\'')).replace(/\S+@\S+/g, '(adresse)').replace(/-?\d+[.,]\d+/g, '#').replace(/\b[FD]-?[A-Z]{4}\b/g, '(avion)').slice(0, 200);
  console.assert(nettoie('Unexpected token \'Z\', "Zoé Martin" is not valid JSON') === 'Unexpected token \'…\', "…" is not valid JSON' && nettoie('null is not an object (evaluating \'a.lat\') 43.38,-0.42 F-HAFF https://x/#vol=abc') === 'null is not an object (evaluating \'a.lat\') #,# (avion) (adresse)' && nettoie("x 'Max' y") === "x '…' y", 'panne : rien de personnel');
  const appareil = () => { const u = navigator.userAgent; return `${/iPhone/.test(u) ? 'iPhone' : /iPad/.test(u) || (/Mac/.test(u) && navigator.maxTouchPoints > 1) ? 'iPad' : /Android/.test(u) ? 'Android' : /Windows/.test(u) ? 'Windows' : /Mac/.test(u) ? 'Mac' : 'autre'}, ${/Edg\//.test(u) ? 'Edge' : /Firefox\//.test(u) ? 'Firefox' : /Chrome\/|CriOS/.test(u) ? 'Chrome' : 'Safari'}`; };
  function envoie(m, f) {
    m = nettoie(m); const k = `${m}|${f}`; if (!store.get('panne', null) || !navigator.onLine || vues.has(k) || vues.size >= 5) return; vues.add(k);   // 5 pannes différentes au plus par ouverture du site
    fetch(URL_, { method: 'POST', body: JSON.stringify({ m, f, v: String((window.AWW_aideKit || {}).version || ''), n: appareil() }) }).catch(() => {});
  }
  function discret() {
    if (branche) return; branche = true;
    addEventListener('error', (e) => { if (e.message && !/^ResizeObserver loop|^Script error/.test(e.message)) envoie(e.message, `${(e.filename || '').split(/[/?#]/).filter((x) => /\.(js|html)$/.test(x)).pop() || '?'}:${e.lineno}`); });
    addEventListener('unhandledrejection', (e) => { const r = e.reason, m = r && r.message || r; if (m && r.name !== 'AbortError') envoie(m, ((/([\w-]+\.js)[^:]*:(\d+)/.exec((r && r.stack) || '') || []).slice(1).join(':')) || '?'); });
  }
  window.AWW_panne = (z) => {
    const oui = !!store.get('panne', null);   // un objet : AWW_kit.ouvre(…, { discret }) relit ce réglage avec null par défaut
    z.innerHTML = `<section class="p-carte"><h3>Signaler les pannes tout seul</h3><p>Quand le site a une erreur, il envoie le texte de l'erreur, le fichier, la version du site et la famille d'appareil (« ${esc(appareil())} »). Jamais ton nom, ta position, ton avion ni ton vol.</p><p><b>${oui ? 'Activé sur cet appareil.' : 'Désactivé : rien n\'est envoyé.'}</b></p><div class="p-actes"><button type="button" class="p-bt${oui ? '' : ' p-fort'}">${oui ? 'Désactiver' : 'Activer'}</button></div></section>
      <section class="p-carte"><h3>Pannes reçues, 30 derniers jours</h3><div class="n-l" role="status"><p>Lecture…</p></div></section>`;
    z.querySelector('button').addEventListener('click', () => { store.set('panne', oui ? null : { depuis: Date.now() }); if (!oui) discret(); window.AWW_panne(z); });
    fetch(URL_, { signal: AbortSignal.timeout(10000) }).then(async (r) => { const d = await r.json(); if (!r.ok) throw new Error(d.error); return d.l; }).then((l) => { z.querySelector('.n-l').innerHTML = l.length ? `<ul>${l.map((x) => `<li><b>${esc(x.m)}</b><br>${esc(x.f)} · version ${esc(x.v)} · ${esc(x.n)} · ${+x.x} fois, la dernière le ${esc(new Date(+x.t).toLocaleString('fr-FR', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }))}</li>`).join('')}</ul>` : '<p>Aucune panne reçue.</p>'; })
      .catch(() => { const e = z.querySelector('.n-l'); if (e) e.innerHTML = '<p>Liste non lue : service indisponible ou pas de réseau.</p>'; });
  };
  window.AWW_panne.discret = discret; window.AWW_panne.nettoie = nettoie;
})();
