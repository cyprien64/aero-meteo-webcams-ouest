/* Mots techniques expliqués d'un appui : AWW_mots(zone) transforme la première mention de chaque mot en bouton ; la définition s'ouvre à la suite, dans la phrase. Lu par resultat.js. */
window.AWW_mots = window.AWW_mots || (() => {
  const MOTS = [['TEMSI', 'carte de Météo-France : nuages, orages, givrage et turbulence prévus'], ['METAR', 'météo observée sur un aérodrome'], ['TAF', 'météo prévue sur un aérodrome'], ['SIGMET', 'alerte pour un phénomène dangereux en vol'],
    ['NOTAM', 'avis officiel temporaire : piste fermée, zone active, obstacle'], ['SUP AIP', 'changement temporaire publié avec texte et cartes'], ['RTBA', 'couloirs d\'avions militaires, très bas et très rapides : à contourner quand ils sont actifs'], ['AZBA', 'horaires d\'activation des couloirs militaires (RTBA)'],
    ['ZRT', 'zone réglementée temporaire'], ['VAC', 'carte officielle pour se poser à vue sur un terrain'], ['PPR', 'accord à demander avant de venir'], ['GRAMET', 'coupe de la météo le long de la route'],
    ['nuit aéro(?:nautique)?', 'en France, de 30 min après le coucher du soleil à 30 min avant le lever'], ['plané', 'distance possible moteur arrêté'], ['dégagement', 'terrain prévu si l\'arrivée est impossible'], ['centrage', 'position du poids dans l\'avion']];
  const re = (m) => new RegExp(`(^|[^\\p{L}\\p{N}])(${m})(?![\\p{L}\\p{N}])`, 'iu');
  // texte → [avant, mot, après] ou null
  const coupe = (t, m) => { const x = re(m).exec(t); if (!x) return null; const i = x.index + x[1].length; return [t.slice(0, i), x[2], t.slice(i + x[2].length)]; };
  console.assert(coupe('d\'après le TAF du jour', 'TAF').join('|') === 'd\'après le |TAF| du jour' && !coupe('décentrage', 'centrage') && coupe('Nuit aéro 17:20', MOTS[12][0])[1] === 'Nuit aéro' && !coupe('aplanée', 'plané'), 'mots : coupe');
  document.addEventListener('click', (e) => {
    const b = e.target.closest('.mot'); if (!b) return;
    const o = b.getAttribute('aria-expanded') !== 'true'; b.setAttribute('aria-expanded', String(o));
    if (!o) { b.nextElementSibling.remove(); return; }
    const d = document.createElement('span'); d.className = 'mot-def'; d.setAttribute('role', 'note'); d.textContent = ` (${b.dataset.def}) `; b.after(d);
  });
  return (zone) => {
    if (zone.dataset.mots) return; zone.dataset.mots = '1';
    for (const [m, def] of MOTS) {
      const w = document.createTreeWalker(zone, NodeFilter.SHOW_TEXT); let n;
      while ((n = w.nextNode())) {
        const p = coupe(n.data, m); if (!p || n.parentElement.closest('button, a, summary, svg, select, label, table, h2, h3, h4, code, pre, textarea')) continue;
        const b = document.createElement('button'); b.type = 'button'; b.className = 'mot'; b.textContent = p[1]; b.dataset.def = def; b.setAttribute('aria-expanded', 'false');
        n.replaceWith(p[0], b, p[2]); break;
      }
    }
  };
})();
