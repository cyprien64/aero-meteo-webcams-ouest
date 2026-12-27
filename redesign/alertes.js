/* « Réglage des alertes » : quand la surveillance d'un vol (redesign/veille.js, connector/alertes.js) a le droit de sonner, et le point du matin. Gardé sur l'appareil (aww.alertes) ; un vol déjà surveillé est réinscrit avec les nouveaux réglages. */
(function () {
  const A = window.AWW; if (!A) return;
  const { esc, store } = A;
  window.AWW_alertes = (z) => {
    const g = { avance: 6, matin: null, ...store.get('alertes', {}) }, m = store.get('minima', {}), min = [['ceil', 'plafond', 'ft'], ['vis', 'visibilité', 'km'], ['wind', 'vent', 'kt']].filter(([k]) => m[k] !== '' && m[k] != null).map(([k, t, u]) => `${t} ${m[k]} ${u}`).join(', ');
    const choix = (n, L, v) => `<select name="${n}">${L.map(([k, t]) => `<option value="${k}" ${String(k) === String(v ?? '') ? 'selected' : ''}>${t}</option>`).join('')}</select>`;
    z.innerHTML = `<section class="p-carte"><form class="u-form"><label><span>METAR et SIGMET : me prévenir</span>${choix('avance', [[3, 'dans les 3 h avant le vol'], [6, 'dans les 6 h avant le vol'], [12, 'dans les 12 h avant le vol'], [24, 'dès la veille (24 h avant)']], g.avance)}</label>
        <label><span>Point du matin, le jour du vol</span>${choix('matin', [['', 'non'], ...[5, 6, 7, 8, 9].map((h) => [h, `vers ${h} h (heure de Paris)`])], g.matin)}</label><p class="u-etat" role="status"></p><button type="submit" class="p-bt p-fort">Enregistrer</button></form></section>
      <section class="p-carte"><h3>Ce qui est surveillé</h3><ul class="u-l"><li><b>METAR</b> : ${min ? `sous tes minimums (${esc(min)}), ou` : 'tu n\'as pas réglé tes minimums dans « Moi » : seulement'} sous 8 km, 2 000 ft de plafond, rafales de 25 kt, ou orage.</li><li><b>SIGMET</b> : à moins de 30 NM de la ligne droite entre tes terrains, sauf ceux qui commencent au-dessus de 10 000 ft.</li><li><b>NOTAM</b> et <b>TAF</b> : comme avant, dès l'inscription et dans les 12 h avant.</li><li>Relu toutes les 30 min. Sans message, ne conclus rien : une notification peut se perdre.</li></ul><p>Pour surveiller un vol : prépare-le, puis « Plus » et « Me prévenir, même site fermé ».</p></section>`;
    z.querySelector('form').addEventListener('submit', async (ev) => {
      ev.preventDefault(); const e = ev.target.elements, dit = z.querySelector('.u-etat'), b = ev.target.querySelector('button'); store.set('alertes', { avance: +e.avance.value, matin: e.matin.value === '' ? null : +e.matin.value });
      const v = A.prep.store.get('veille', null); if (!(v && v.dep > Date.now())) { dit.textContent = 'Enregistré : servira au prochain vol surveillé.'; return; }
      b.disabled = true; try { await window.AWW_push.reinscrit(v); dit.textContent = 'Enregistré, et appliqué au vol surveillé.'; } catch (x) { console.warn('alertes', x); dit.textContent = `Enregistré, mais pas appliqué au vol en cours : ${x.message}.`; } b.disabled = false;
    });
  };
})();
