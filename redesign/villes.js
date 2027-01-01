/* Saisie d'un terrain par son nom ou sa ville, avec des propositions pendant la frappe (Accueil et Préparer). Le champ garde le code OACI : rien d'autre ne change.
   AWW_kit.villes(champ) ; un choix écrit le code puis envoie « input » et « change », comme une saisie à la main. */
(function () {
  const A = window.AWW, K = window.AWW_kit; if (!A || !K || K.villes) return;
  const { esc } = A, norm = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
  const LISTE = A.APTS.map((a) => ({ label: `${a.icao} ${a.name}`, sub: 'Aérodrome', a }));
  const cherche = (q, n = 6) => (norm(q).length < 2 ? [] : A.rankHits(LISTE, norm(q)).slice(0, n).map((x) => x.a));
  let num = 0; K.style('redesign/villes.css');
  K.villes = (champ) => {
    const id = `aww-villes-${++num}`, ul = K.el('ul', 'aww-villes'); let L = [], k = -1;
    ul.id = id; ul.hidden = true; ul.setAttribute('role', 'listbox'); ul.setAttribute('aria-label', 'Terrains proposés');
    champ.removeAttribute('list'); champ.placeholder = 'Ville ou terrain'; champ.autocapitalize = 'off'; champ.spellcheck = false;
    Object.entries({ role: 'combobox', 'aria-autocomplete': 'list', 'aria-expanded': 'false', 'aria-controls': id }).forEach(([a, v]) => champ.setAttribute(a, v));
    (champ.closest('[data-villes]') || champ.parentElement).after(ul);
    const ferme = () => { ul.hidden = true; k = -1; champ.setAttribute('aria-expanded', 'false'); champ.removeAttribute('aria-activedescendant'); };
    const prend = (a) => { champ.value = a.icao; ferme(); champ.dispatchEvent(new Event('input', { bubbles: true })); champ.dispatchEvent(new Event('change', { bubbles: true })); ferme(); };
    const marque = () => { [...ul.children].forEach((li, i) => li.setAttribute('aria-selected', String(i === k))); if (k >= 0) { champ.setAttribute('aria-activedescendant', `${id}-${k}`); ul.children[k].scrollIntoView({ block: 'nearest' }); } };
    champ.addEventListener('input', () => {
      L = cherche(champ.value); k = -1; if (!L.length || (L.length === 1 && L[0].icao === champ.value.toUpperCase())) return ferme();
      ul.innerHTML = L.map((a, i) => `<li role="option" id="${id}-${i}" aria-selected="false" data-i="${i}"><b>${esc(a.name)}</b><span>${esc(a.icao)}</span></li>`).join(''); ul.hidden = false; champ.setAttribute('aria-expanded', 'true');
    });
    champ.addEventListener('keydown', (e) => {
      if (ul.hidden) return;
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); k = (k + (e.key === 'ArrowDown' ? 1 : -1) + L.length) % L.length; marque(); }
      else if (e.key === 'Enter') { e.preventDefault(); prend(L[Math.max(0, k)]); } else if (e.key === 'Escape') { e.stopPropagation(); ferme(); }
    });
    // ville écrite sans choisir dans la liste : premier résultat, avant l'ancienne règle du formulaire (qui prenait l'ordre alphabétique)
    champ.addEventListener('change', () => { const v = champ.value.trim(); if (!v || A.aptByIcao[v.toUpperCase()]) { if (v) champ.value = v.toUpperCase(); return; } const a = cherche(v, 1)[0]; if (a) champ.value = a.icao; }, true);
    ul.addEventListener('pointerdown', (e) => e.preventDefault());   // garde le champ actif : la liste ne se ferme pas avant le choix
    ul.addEventListener('click', (e) => { const li = e.target.closest('[data-i]'); if (li) prend(L[+li.dataset.i]); });
    champ.addEventListener('blur', () => setTimeout(ferme, 150));
  };
  console.assert(cherche('pau')[0].icao === 'LFBP' && cherche('biarritz')[0].icao === 'LFBZ' && cherche('lfbt')[0].icao === 'LFBT' && !cherche('p').length, 'villes : Pau, Biarritz, code OACI');
})();
