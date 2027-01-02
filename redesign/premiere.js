/* La première fois : un terrain jamais visité, en trois minutes. L'essentiel de la carte VAC, les phrases à lire en premier, puis l'arrivée en 3D.
   Aucune phrase n'est inventée ni résumée : ce sont celles de la VAC, triées. Pendant de « La mémoire du terrain » (redesign/memoire.js). */
(function () {
  const A = window.AWW, PV = A && A.prep, K = window.AWW_kit; if (!PV) return;
  const { esc } = A, nb = (x) => Math.round(x).toLocaleString('fr-FR'), nom = (i) => (A.aptByIcao[i] || {}).name || i;

  // ---------- calcul : les phrases de la VAC à lire d'abord. Un danger passe devant une interdiction, puis le circuit ; ce qui ne vise que planeurs, ULM ou hélicoptères passe après
  const POIDS = [[/danger|attention|prudence|turbulen|rabattant|cisaill|dénivel|bombée|invisible|brume|pente|aérolog|oiseau|péril|câble|ligne (à|électrique)|gibier|animaux/i, 6], [/interdi|éviter|survol|obligatoire|réservé|inutilisable/i, 3], [/tour de piste|circuit|vent arrière|intégration|finale|préférentiel|verticale/i, 2], [/planeur|vol à voile|paramoteur|hélicopt|\bHEL\b|\bULM\b|remorqu|redevance|parachut|voltige|drone/i, -4]];
  const pieges = (S, n = 6) => S.map((s) => s.replace(/^[-\s]+/, '')).filter((s) => s.length > 20).map((s, i) => ({ s, i, p: POIDS.reduce((x, [r, v]) => x + (r.test(s) ? v : 0), 0) })).filter((x) => x.p > 0).sort((a, b) => b.p - a.p || a.i - b.i).slice(0, n).map((x) => x.s);
  console.assert((() => { const L = ['AD interdit aux planeurs et paramoteurs.', 'Tour de piste à 1000 ft au sud.', 'Piste bombée : le seuil 29 est invisible.', 'Survol du village interdit.', 'Mise en route avec PPR 5 min.'], r = pieges(L); return r.join('|') === [L[2], L[3], L[1]].join('|') && pieges(L, 1).length === 1 && !pieges([]).length; })(), 'première fois : ordre des phrases de la VAC');

  // ---------- écran
  window.AWW_premiere = (z, x) => {
    const { trip, ids } = x; let id = ids[0];
    function dessine() {
      const b = trip.find((y) => y.f.arr === id), t = b.arrInfo, v = t.v, c = t.cons, S = [...new Set([...c.arr, ...c.gen])], P = pieges(S), reste = [...new Set([...S, ...c.dep])].filter((s) => !P.includes(s.replace(/^[-\s]+/, ''))), q = t.nom || (t.rw ? String(Math.round(t.rw.best.qfu / 10) || 36).padStart(2, '0') : ''), nu = PV.nightAt(t.when, +t.a.la, +t.a.lo), d0 = b.depInfo, al = PV.ALTIPORTS[id] || PV.ACCES[id];
      const M = [al && 'Accès particulier : altiport ou terrain réservé. Lis les conditions avant tout le reste.', t.pente && Math.abs(t.pente.moy) >= 1 && `La piste ${q} ${t.pente.moy > 0 ? 'monte' : 'descend'} : ${A.penteTxt(t.pente)}. Ta vue en finale sera différente de chez toi.`, t.grass && 'Piste en herbe : plus longue au décollage, surtout mouillée.',
        d0 && t.len && d0.len && t.len < d0.len * .7 && `Piste plus courte que celle du départ : ${nb(t.len)} m au lieu de ${nb(d0.len)} m.`, d0 && t.elev - d0.elev > 500 && `Terrain plus haut que le départ : ${nb(t.elev)} ft au lieu de ${nb(d0.elev)} ft. L'altitude du circuit change.`, v && v.obst && v.obst.length && `Obstacles sur la carte : ${v.obst.slice(0, 3).join(', ')}.`, nu && nu.dark && 'Tu arriverais de nuit : évite pour une première fois.'].filter(Boolean);
      z.innerHTML = `${ids.length > 1 ? `<div class="t-idees me-ou" role="group" aria-label="Terrain">${ids.map((i) => `<button type="button" data-i="${esc(i)}" aria-pressed="${i === id}">${esc(i)}</button>`).join('')}</div>` : ''}
        <section class="p-carte"><h3>1. ${esc(nom(id))} en bref</h3>${v ? `<div class="l-faits pr-f">${[['Piste prévue', q || '—', t.len ? `${nb(t.len)} m, ${t.grass ? 'herbe' : 'en dur'}` : 'longueur à lire sur la VAC'], ['Altitude', `${nb(t.elev)} ft`, 'du terrain']].map(([a, n, s]) => `<p><small>${a}</small><b>${esc(n)}</b><span>${esc(s)}</span></p>`).join('')}</div>
          <ul class="u-l"><li>Tour de piste : ${v.tdp && v.tdp.length ? esc(v.tdp.join(', ')) : 'hauteur à lire sur la VAC'}.</li>${(v.freqs || []).map((f) => `<li>${esc(f.replace(/\s+/g, ' '))}</li>`).join('') || '<li>Fréquence à lire sur la VAC.</li>'}</ul>` : '<p>Le site n\'a pas lu la carte VAC de ce terrain. Ouvre-la sur le site du SIA.</p>'}</section>
        <section class="p-carte"><h3>2. Ce qui peut te surprendre</h3>${M.length ? `<ul class="u-l">${M.map((m) => `<li>${esc(m)}</li>`).join('')}</ul>` : ''}${P.length ? `<p class="p-mot">Écrit sur la carte VAC :</p><ul class="pr-v">${P.map((s) => `<li>${esc(s)}</li>`).join('')}</ul>` : v ? '<p>Aucune phrase de danger reconnue par le site. Lis quand même la carte entière.</p>' : ''}${reste.length ? `<details><summary>Le reste des consignes (${reste.length})</summary><ul class="pr-v">${reste.map((s) => `<li>${esc(s)}</li>`).join('')}</ul></details>` : ''}</section>
        <section class="p-carte"><h3>3. Fais l'arrivée une fois</h3><p>Regarde le circuit et la finale en relief. Puis ferme les yeux et redis-les.</p><div class="p-actes"><button type="button" class="p-bt p-fort" data-a="tdp">Voir l'arrivée en 3D</button>${v && v.url ? `<a class="p-bt" href="${esc(v.url)}" target="_blank" rel="noopener">Ouvrir la carte VAC</a>` : ''}<button type="button" class="p-bt" data-a="memoire">Écrire une note</button></div></section>
        <section class="p-carte"><h3>À savoir</h3><ul class="u-l"><li>Le site trie les phrases avec des mots-clés : il peut en rater une. La carte VAC du jour fait foi${b.vacCycle ? ` (ici, cycle ${esc(b.vacCycle)})` : ''}.</li><li>« Première fois » veut dire : aucun vol suivi, aucune arrivée et aucune note sur cet appareil.</li></ul></section>`;
    }
    z.addEventListener('click', (e) => { const c = e.target.closest('[data-i], [data-a]'); if (!c) return; if (c.dataset.i) { id = c.dataset.i; dessine(); z.querySelector(`[data-i="${id}"]`).focus({ preventScroll: true }); } else K.ouvre(c.dataset.a, [trip.find((y) => y.f.arr === id)]); });
    dessine();
  };
  Object.assign(window.AWW_premiere, { pieges });
})();
