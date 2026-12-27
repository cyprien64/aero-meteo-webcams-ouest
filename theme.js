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
/* Graphisme : un seul, dans redesign/ (l'ancien a été retiré le 27/12/2026 ; un vieux lien ?skin=legacy ou un ancien choix enregistré n'a plus d'effet). html[data-skin] reste posé : le CSS s'en sert. */
(function () {
  try { localStorage.removeItem('aww.skin'); } catch (e) { /* stockage bloqué */ }
  document.documentElement.dataset.skin = 'redesign';
  // couleurs dessinées par le JS (calques de la carte, coupes) : variable CSS du nouveau graphisme si redesign/skin.css la définit, sinon la couleur d'origine.
  // Valeurs relues après un changement de thème.
  // shortcut: une couleur déjà dessinée ne change qu'au prochain dessin du calque ; à reprendre si le nouveau graphisme veut d'autres couleurs en clair et en sombre
  const cols = new Map();
  document.addEventListener('aww-theme', () => cols.clear());
  window.AWW_col = (name, origine) => {
    if (!cols.has(name)) { let v = ''; try { v = getComputedStyle(document.documentElement).getPropertyValue(name).trim(); } catch (e) { /* hors navigateur (test) */ } cols.set(name, v); }
    return cols.get(name) || origine;
  };
  console.assert(window.AWW_col('--aww-inexistante', '#123456') === '#123456', 'AWW_col');
  // page en cours de lecture : fichiers écrits dans <head>, le CSS bloque l'affichage (pas d'éclair sans style, Safari compris)
  if (document.readyState === 'loading') { document.write('<link rel="stylesheet" href="redesign/skin.css"><script src="redesign/relief.js" defer></script><script src="redesign/shell.js" defer></script>'); return; }
  // page déjà lue (app Claude : bridge.js lance les scripts après coup et lit lui-même les styles)
  if (window.AWW_loadStyle) window.AWW_loadStyle('redesign/skin.css'); else { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = 'redesign/skin.css'; document.head.append(l); }
  ['redesign/relief.js', 'redesign/shell.js'].forEach((f) => { const s = document.createElement('script'); s.src = f; s.async = false; document.head.append(s); });
})();
