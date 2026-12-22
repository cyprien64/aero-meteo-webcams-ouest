/* Thème clair (Apple) ou sombre : choix enregistré par le bouton 🌓, sinon réglage de l'appareil. Chargé dans <head> pour éviter un flash. */
(function () {
  const root = document.documentElement, mq = window.matchMedia ? matchMedia('(prefers-color-scheme: dark)') : { matches: true };
  const saved = () => { try { return localStorage.getItem('aww.theme'); } catch (e) { return null; } };
  const apply = () => { root.dataset.theme = saved() || (mq.matches ? 'dark' : 'light'); document.dispatchEvent(new Event('aww-theme')); };
  apply();
  if (mq.addEventListener) mq.addEventListener('change', apply);
  window.AWW_theme = { toggle() { const n = root.dataset.theme === 'dark' ? 'light' : 'dark'; try { localStorage.setItem('aww.theme', n); } catch (e) { /* stockage bloqué */ } root.dataset.theme = n; document.dispatchEvent(new Event('aww-theme')); } };
})();
/* Graphisme : l'ancien (legacy) par défaut, le nouveau (redesign, refonte #80) sur demande. ?skin=redesign|legacy le choisit et l'enregistre (aww.skin) ; html[data-skin] le dit au CSS. */
(function () {
  // choix : paramètre de l'adresse, sinon choix enregistré, sinon l'ancien graphisme
  const skinOf = (search, saved) => { const m = /[?&]skin=(redesign|legacy)(?=&|$)/.exec(search || ''); return m ? m[1] : saved === 'redesign' ? 'redesign' : 'legacy'; };
  console.assert(skinOf('?skin=redesign', null) === 'redesign' && skinOf('?p=1&skin=legacy', 'redesign') === 'legacy' && skinOf('', 'redesign') === 'redesign' && skinOf('?skin=autre', 'redesign') === 'redesign'
    && skinOf('?skin=redesigned', null) === 'legacy' && skinOf('?xskin=redesign', null) === 'legacy' && skinOf(undefined, 'autre') === 'legacy', 'skinOf');
  let saved = null; try { saved = localStorage.getItem('aww.skin'); } catch (e) { /* stockage bloqué */ }
  const skin = skinOf(location.search, saved);
  if (skin !== (saved || 'legacy')) try { localStorage.setItem('aww.skin', skin); } catch (e) { /* stockage bloqué : choix valable pour cette page */ }
  document.documentElement.dataset.skin = skin;
  if (skin !== 'redesign') return;
  // page en cours de lecture : fichiers écrits dans <head>, le CSS bloque l'affichage (pas d'éclair de l'ancien graphisme, Safari compris)
  if (document.readyState === 'loading') { document.write('<link rel="stylesheet" href="redesign/skin.css"><script src="redesign/shell.js" defer></script>'); return; }
  // page déjà lue (app Claude : bridge.js lance les scripts après coup et lit lui-même les styles)
  if (window.AWW_loadStyle) window.AWW_loadStyle('redesign/skin.css'); else { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = 'redesign/skin.css'; document.head.append(l); }
  const s = document.createElement('script'); s.src = 'redesign/shell.js'; document.head.append(s);
})();
