/* « Dis Siri » : trois liens qui ouvrent directement un écran du site, à mettre dans l'app Raccourcis. */
(function () {
  const L = [['vol', 'Mode en vol', 'Je décolle'], ['preparer', 'Préparer un vol', 'Prépare mon vol'], ['meteo', 'Météo des terrains', 'Météo des terrains']], url = (m) => `${location.origin}${location.pathname}?skin=redesign#aller=${m}`;
  window.AWW_siri = (z) => {
    z.innerHTML = `<section class="p-carte"><h3>1. Copie un lien</h3><div class="p-actes">${L.map(([m, t]) => `<button type="button" class="p-bt" data-m="${m}">${t}</button>`).join('')}</div><p class="u-etat" role="status"></p></section>
      <section class="p-carte"><h3>2. Crée le raccourci</h3><ol class="u-l"><li>Sur l'iPhone, ouvre l'app <b>Raccourcis</b> et appuie sur <b>+</b>.</li><li>Cherche « URL » et choisis l'action qui <b>ouvre</b> une URL.</li><li>Colle le lien à la place de « URL ».</li><li>Donne un nom au raccourci, par exemple <b>${L[0][2]}</b>.</li></ol></section>
      <section class="p-carte"><h3>3. Demande à Siri</h3><p>« Dis Siri, ${L[0][2].toLowerCase()} ». Le raccourci marche aussi depuis l'écran d'accueil et le bouton Action.</p><p>Le lien s'ouvre dans Safari, pas dans le site ajouté à l'écran d'accueil : les deux ont leurs propres vols enregistrés. « Mes appareils » peut les relier.</p></section>`;
    z.addEventListener('click', async (e) => { const b = e.target.closest('[data-m]'); if (!b) return; const u = url(b.dataset.m); try { await navigator.clipboard.writeText(u); z.querySelector('.u-etat').textContent = `Lien « ${b.textContent} » copié.`; } catch { z.querySelector('.u-etat').textContent = `Copie ce lien : ${u}`; } });
  };
})();
