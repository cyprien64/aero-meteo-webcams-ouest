/* Thème clair (Apple) ou sombre : choix enregistré par le bouton 🌓, sinon réglage de l'appareil. Chargé dans <head> pour éviter un flash. */
(function () {
  const root = document.documentElement, mq = window.matchMedia ? matchMedia('(prefers-color-scheme: dark)') : { matches: true };
  const saved = () => { try { return localStorage.getItem('aww.theme'); } catch (e) { return null; } };
  const apply = () => { root.dataset.theme = saved() || (mq.matches ? 'dark' : 'light'); document.dispatchEvent(new Event('aww-theme')); };
  apply();
  if (mq.addEventListener) mq.addEventListener('change', apply);
  window.AWW_theme = { choix: () => saved() || '', set(t) { try { if (t) localStorage.setItem('aww.theme', t); else localStorage.removeItem('aww.theme'); } catch (e) { /* stockage bloqué */ } apply(); if (t) root.dataset.theme = t; },   // '' = auto : suit l'appareil
    toggle() { const n = root.dataset.theme === 'dark' ? 'light' : 'dark'; try { localStorage.setItem('aww.theme', n); } catch (e) { /* stockage bloqué */ } root.dataset.theme = n; document.dispatchEvent(new Event('aww-theme')); } };
})();
/* Graphisme : le nouveau (redesign, refonte #80) par défaut, l'ancien (legacy) sur demande. ?skin=redesign|legacy le choisit et l'enregistre (aww.skin) ; html[data-skin] le dit au CSS. */
(function () {
  // choix : paramètre de l'adresse, sinon choix enregistré, sinon le nouveau graphisme ; l'app Claude garde l'ancien (le nouveau n'y a pas été essayé)
  const defaut = window.AWW_APP ? 'legacy' : 'redesign', skinOf = (search, saved, d = 'redesign') => { const m = /[?&]skin=(redesign|legacy)(?=&|$)/.exec(search || ''); return m ? m[1] : saved === 'redesign' || saved === 'legacy' ? saved : d; };
  console.assert(skinOf('?skin=redesign', null) === 'redesign' && skinOf('?p=1&skin=legacy', 'redesign') === 'legacy' && skinOf('', 'redesign') === 'redesign' && skinOf('?skin=autre', 'redesign') === 'redesign'
    && skinOf('?skin=legacys', null) === 'redesign' && skinOf('?xskin=legacy', null) === 'redesign' && skinOf(undefined, 'autre') === 'redesign' && skinOf('', 'legacy') === 'legacy' && skinOf('', null, 'legacy') === 'legacy', 'skinOf');
  let saved = null; try { saved = localStorage.getItem('aww.skin'); } catch (e) { /* stockage bloqué */ }
  const skin = skinOf(location.search, saved, defaut);
  if (skin !== (saved || defaut)) try { localStorage.setItem('aww.skin', skin); } catch (e) { /* stockage bloqué : choix valable pour cette page */ }
  document.documentElement.dataset.skin = skin;
  // couleurs dessinées par le JS (calques de la carte, coupes) : variable CSS du nouveau graphisme si redesign/skin.css la définit, sinon la couleur d'origine.
  // L'ancien graphisme ne définit aucune de ces variables : il garde ses couleurs à l'identique. Valeurs relues après un changement de thème.
  // shortcut: une couleur déjà dessinée ne change qu'au prochain dessin du calque ; à reprendre si le nouveau graphisme veut d'autres couleurs en clair et en sombre
  const cols = new Map();
  document.addEventListener('aww-theme', () => cols.clear());
  window.AWW_col = (name, legacy) => {
    if (!cols.has(name)) { let v = ''; try { v = getComputedStyle(document.documentElement).getPropertyValue(name).trim(); } catch (e) { /* hors navigateur (test) */ } cols.set(name, v); }
    return cols.get(name) || legacy;
  };
  console.assert(window.AWW_col('--aww-inexistante', '#123456') === '#123456', 'AWW_col');
  if (skin !== 'redesign') return;
  // page en cours de lecture : fichiers écrits dans <head>, le CSS bloque l'affichage (pas d'éclair de l'ancien graphisme, Safari compris)
  if (document.readyState === 'loading') { document.write('<link rel="stylesheet" href="redesign/skin.css"><script src="redesign/relief.js" defer></script><script src="redesign/shell.js" defer></script>'); return; }
  // page déjà lue (app Claude : bridge.js lance les scripts après coup et lit lui-même les styles)
  if (window.AWW_loadStyle) window.AWW_loadStyle('redesign/skin.css'); else { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = 'redesign/skin.css'; document.head.append(l); }
  ['redesign/relief.js', 'redesign/shell.js'].forEach((f) => { const s = document.createElement('script'); s.src = f; s.async = false; document.head.append(s); });
})();
