/* Widget iPhone et iPad : copie le script de redesign/widget-iphone.js, déjà réglé sur le terrain choisi, à coller dans l'application gratuite Scriptable. */
(function () {
  const A = window.AWW; if (!A) return; const { esc } = A;
  window.AWW_widget = async (z) => {
    const F = [...new Set([...A.favs(), ...Object.keys(A.metars)])].filter((i) => A.aptByIcao[i]), avec = F.filter((i) => A.metars[i]);
    z.innerHTML = `<section class="p-carte"><p>La météo de ton terrain sur l'écran d'accueil, sans ouvrir le site. Il te faut Scriptable, une application gratuite (achats facultatifs), sur iPhone ou iPad.</p></section>
      <section class="p-carte"><h3>1. Installe Scriptable</h3><p>Ouvre l'App Store et cherche « Scriptable ».</p></section>
      <section class="p-carte"><h3>2. Copie le script</h3><label class="w-ad">Ton terrain <select>${avec.map((i) => `<option value="${esc(i)}">${esc((A.aptByIcao[i] || {}).name || i)} (${esc(i)})</option>`).join('')}</select></label>${avec.length ? '' : '<p>Aucun METAR chargé : vérifie le réseau.</p>'}<div class="p-actes"><button type="button" class="p-bt" data-w="copie" disabled>Copier le script</button></div><p class="u-etat" role="status"></p><p>Seuls les terrains qui publient un METAR sont proposés.</p></section>
      <section class="p-carte"><h3>3. Colle-le</h3><ol class="u-l"><li>Dans Scriptable, appuie sur <b>+</b>, puis colle.</li><li>Appuie sur le nom en haut et écris <b>Aéro Météo</b>.</li><li>Lance-le une fois : la météo doit s'afficher.</li></ol></section>
      <section class="p-carte"><h3>4. Pose le widget</h3><ol class="u-l"><li>Sur l'écran d'accueil, appuie longtemps, puis ajoute un widget <b>Scriptable</b>.</li><li>Appuie longtemps sur ce widget pour le modifier.</li><li>Dans « Script », choisis <b>Aéro Météo</b>.</li></ol><p>Il existe aussi pour l'écran verrouillé, à partir d'iOS 16. Pour un deuxième terrain, ajoute un autre widget et écris son code dans « Parameter ».</p></section>
      <section class="p-carte"><h3>À savoir</h3><p>L'iPhone choisit quand il rafraîchit le widget. L'heure du METAR est toujours écrite. Après 90 minutes, il affiche « Ancien ». Ne décide jamais d'un vol avec le widget seul.</p></section>`;
    const b = z.querySelector('[data-w]'), dit = z.querySelector('.u-etat'), s = z.querySelector('select'); let txt = '';
    b.addEventListener('click', async () => {   // texte déjà lu : Safari refuse une copie faite après une attente
      const t = txt.replace(/const TERRAIN = '\w{4}'/, `const TERRAIN = '${s.value}'`);
      try { await navigator.clipboard.writeText(t); dit.textContent = `Script copié, réglé sur ${s.value}.`; } catch { dit.innerHTML = 'Copie refusée : sélectionne ce texte et copie-le.<textarea readonly rows="6"></textarea>'; dit.querySelector('textarea').value = t; }
    });
    try { const r = await fetch('redesign/widget-iphone.js'); if (!r.ok) throw new Error(r.status); txt = await r.text(); b.disabled = !avec.length; } catch (e) { console.warn('widget', e); dit.textContent = 'Script non chargé : vérifie le réseau, puis rouvre cet écran.'; }
  };
})();
