/* « Mon avion » : formulaire des chiffres du manuel de vol (règles et calculs : mes-avions.js). Ouvert depuis « Mes avions » et « Préparer ». */
(function () {
  const A = window.AWW, V = window.AWW_AVIONS; if (!A || !V) return;
  const { esc } = A;
  window.AWW_avion = (z, reg, ferme) => {
    const dePreparer = document.body.classList.contains('aww-preparer');   // ouvert depuis « Préparer » : l'avion saisi y est choisi ; depuis « Moi », le choix du formulaire ne bouge pas
    const s = V.lit()[reg] || {}, connu = !!V.lit()[reg], corrige = connu && Object.keys(A.store.get(`prep2.arms.${reg}`, {})).length;
    const cas = (n, l, u, o, x = '') => `<label><span>${esc(l)}${u ? ` <small>(${esc(u)})</small>` : ''}${o ? '' : ' <small>facultatif</small>'}</span><input name="${esc(n)}" value="${esc(s[n] ?? '')}" autocomplete="off" ${x}></label>`;
    const nombre = (min) => (min < 0 ? '' : 'inputmode="decimal"');   // clavier de l'iPhone : le pavé décimal n'a pas le signe moins
    const rang = (n, cols) => `<div class="av-rang">${cols.map(([k, l, neg]) => `<input name="${n}${k}" value="${esc(s[n + k] ?? '')}" aria-label="${esc(l)}" placeholder="${esc(l.replace(/^.*, /, ''))}" autocomplete="off" ${k === 'n' ? 'maxlength="40"' : nombre(neg ? -1 : 0)}>`).join('')}</div>`;
    const suite = (n, f) => Array.from({ length: n }, (_, i) => f(i)).join('');
    const bloc = (t, note, corps, ouvert) => `<details class="p-carte av-bloc" ${ouvert ? 'open' : ''}><summary>${esc(t)}</summary>${note ? `<p class="av-note">${esc(note)}</p>` : ''}${corps}</details>`;
    const [masses, bras, carburant, montee, dist, divers] = V.BLOCS.map(([t, note, L]) => [t, note, L.map(([n, l, u, min, , o]) => cas(n, l, u, o, nombre(min))).join('')]);
    z.innerHTML = `<form class="u-form av-form" novalidate>
      <section class="p-carte"><h3>${connu ? esc(reg) : 'Un avion de plus'}</h3><p>Recopie les chiffres du manuel de vol et de la dernière pesée : eux seuls font foi. Tout reste sur cet appareil (et sur ceux que tu as reliés). 1 livre = 0,4536 kg.</p>${corrige ? '<p>Tu as corrigé des bras de levier dans « Préparer » : enregistrer cette fiche les remplace.</p>' : ''}
        ${cas('reg', 'Immatriculation', '', 1, 'maxlength="10" autocapitalize="characters" placeholder="F-ABCD"')}${cas('label', 'Modèle', '', 1, 'maxlength="40" placeholder="Cessna 172 N"')}
        <label><span>Type de carburant</span><select name="carbu">${Object.entries(V.CARBU).map(([k, c]) => `<option value="${k}" ${s.carbu === k ? 'selected' : ''}>${esc(c[0])}</option>`).join('')}</select></label></section>
      ${bloc(...masses, 1)}
      ${bloc('Croisière', 'Un à trois régimes : nom, vitesse propre (kt), consommation (L/h).', suite(V.REGIMES, (i) => rang(`r${i}`, [['n', `Régime ${i + 1}, nom`], ['v', `Régime ${i + 1}, kt`], ['c', `Régime ${i + 1}, L/h`]])), 1)}
      ${bloc(...carburant, 1)}${bloc(...montee, 1)}${bloc(...bras, 1)}
      ${bloc('Enveloppe de centrage', 'Une ligne par masse du graphique : masse (kg), limite avant (m), limite arrière (m). La plus lourde est la masse maximale. Vide = centrage « non vérifié ».', suite(V.LIGNES, (i) => rang(`e${i}`, [['m', `Ligne ${i + 1}, kg`], ['a', `Ligne ${i + 1}, avant`, 1], ['r', `Ligne ${i + 1}, arrière`, 1]])), 1)}
      ${bloc(...dist, 1)}${bloc(...divers)}
      <div class="p-carte"><ul class="u-l u-non" role="alert" hidden></ul><div class="i-actes"><button type="submit" class="i-btn i-pri">Enregistrer</button>${connu ? '<button type="button" class="i-btn" data-av="retire">Retirer cet avion</button>' : ''}</div></div></form>`;
    const f = z.querySelector('form'), faute = f.querySelector('[role="alert"]'), dit = (L) => { faute.innerHTML = L.map((x) => `<li>${esc(x)}</li>`).join(''); faute.hidden = !L.length; };
    const fini = (r) => {   // formulaire « Préparer » resté ouvert : sa liste d'avions suit
      const l = document.querySelector('#pf-reg'); if (l) { const la = l.value, suit = r && (dePreparer || la === reg) ? r : la; l.innerHTML = A.prep.avionOptions(suit); if (suit === r || la === reg) l.dispatchEvent(new Event('change', { bubbles: true })); }
      document.dispatchEvent(new CustomEvent('aww-avions', { detail: r })); ferme();
    };
    f.addEventListener('submit', async (e) => {
      e.preventDefault(); const x = Object.fromEntries([...new FormData(f)].map(([k, v]) => [k, String(v).trim()]).filter(([, v]) => v)), r = V.fiche(x);
      if (!r.err.length && r.ac.reg !== reg && V.lit()[r.ac.reg]) r.err.push(`${r.ac.reg} existe déjà dans tes avions`);
      if (r.err.length) { dit(r.err); return; }
      if (r.doute.length && !(await window.AWW_confirm(`Vérifie ces chiffres, ils paraissent improbables :\n\n${r.doute.map((y) => `• ${y}`).join('\n')}\n\nEnregistrer quand même ?`))) { dit(r.doute); return; }
      if (V.garde(x, connu ? reg : '')) fini(r.ac.reg); else dit(['Enregistrement impossible : le stockage de cet appareil est plein ou bloqué.']);
    });
    const oter = f.querySelector('[data-av="retire"]');
    if (oter) oter.addEventListener('click', async () => { if (!(await window.AWW_confirm(`Retirer ${reg} et ses chiffres de cet appareil ?`))) return; if (V.garde(null, reg)) fini(''); else dit(['Suppression impossible : stockage bloqué.']); });
  };
})();
