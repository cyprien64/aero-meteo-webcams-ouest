/* « Suis-je en forme ? » : sept questions avant de partir. Données de santé : rien n'est enregistré ni envoyé, les réponses disparaissent à la fermeture. Sans effet sur l'avis de vol. */
(function () {
  const Q = [['Malade ou enrhumé ?', 'maladie'], ['Un médicament pris récemment ?', 'médicament'], ['Stressé ou préoccupé ?', 'stress'], ['De l\'alcool récemment ?', 'alcool'], ['Fatigué ou mal dormi ?', 'fatigue'], ['Rien mangé ou rien bu ?', 'faim ou soif'], ['Quelqu\'un ou quelque chose te pousse à partir ?', 'pression pour partir']], R = ['Non', 'Un peu', 'Oui'];
  // reponses : 0 non, 1 un peu, 2 oui (il y a un souci) ; une réponse absente ne donne jamais un bon résultat
  function bilan(r) {
    if (Q.some((_, i) => ![0, 1, 2].includes(r[i]))) return { lv: null, titre: 'Réponds à toutes les questions', L: [] };
    const lv = Math.max(...Q.map((_, i) => r[i])); return { lv, titre: ['Rien de signalé', 'À surveiller', 'Parles-en avant de partir'][lv], L: Q.map((q, i) => (r[i] ? `${q[1]}${r[i] === 1 ? ' (un peu)' : ''}` : '')).filter(Boolean) };
  }
  console.assert(bilan([0, 0, 0, 0, 0, 0]).lv === null && bilan([]).lv === null && bilan(Array(7).fill(0)).lv === 0 && bilan([0, 1, 0, 0, 0, 0, 0]).titre === 'À surveiller' && bilan([0, 1, 0, 0, 2, 0, 0]).lv === 2 && bilan([0, 1, 0, 0, 2, 0, 0]).L.join() === 'médicament (un peu),fatigue' && bilan([0, 0, 0, '0', 0, 0, 0]).lv === null, 'bilan : forme du pilote');
  window.AWW_forme = (z) => {
    z.innerHTML = `<form class="f-forme"><section class="p-carte">${Q.map(([q], i) => `<fieldset><legend>${q}</legend><div>${R.map((t, v) => `<label><input type="radio" name="q${i}" value="${v}"><span>${t}</span></label>`).join('')}</div></fieldset>`).join('')}</section>
      <section class="p-carte f-bilan" role="status"><h3></h3><p></p></section><p class="p-mot">Tu es seul juge de ta forme. En cas de doute, ne pars pas et demande à un instructeur ou à un médecin aéronautique. Tes réponses ne sont ni gardées ni envoyées.</p></form>`;
    const b = z.querySelector('.f-bilan'), dit = () => { const r = bilan(Q.map((_, i) => { const x = z.querySelector(`[name="q${i}"]:checked`); return x ? +x.value : null; })); b.dataset.lv = r.lv ?? ''; b.firstChild.textContent = r.titre; b.lastChild.textContent = r.L.join(', '); };
    z.addEventListener('change', dit); z.addEventListener('submit', (e) => e.preventDefault()); dit();
  };
})();
