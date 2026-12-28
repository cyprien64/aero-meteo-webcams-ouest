/* « Prêt pour la montagne » : note de difficulté du vol, équipement à emporter, et ce qu'il faut faire après un posé d'urgence. Marche sans réseau et sans vol préparé.
   Sources : guide DGAC « Le vol en montagne » (janvier 2026), AIP GEN 3.6 (191, balises, signaux). La note et ses seuils sont ceux du site : aucune échelle officielle n'existe. */
(function () {
  // F : { relief (ft), vent (kt ou null), nonLu (relief non lu, sous la route ou de chaque côté), vallee (NM), demi (demi-tour impossible), court (montée trop courte), nuit, chaud (après-midi d'avril à septembre), alti (altiports), mont (qualification), mois (depuis le dernier vol en montagne, ou null) }
  function note(F) {
    const L = [], plus = (n, t) => { L.push(t); return n; }, nb = (x) => Math.round(x).toLocaleString('fr-FR'); let n = 1;
    if (F.relief >= 9000) n += plus(2, `relief jusqu'à ${nb(F.relief)} ft`); else if (F.relief >= 6000) n += plus(1, `relief jusqu'à ${nb(F.relief)} ft`);
    if (F.vent == null) n += plus(1, 'vent sur les crêtes inconnu'); else if (F.vent > 25) n += plus(3, `vent de ${Math.round(F.vent)} kt sur les crêtes : renonce au-delà de 25 kt`); else if (F.vent >= 20) n += plus(2, `vent de ${Math.round(F.vent)} kt sur les crêtes`);
    if (F.nonLu) n += plus(2, `${F.nonLu} : vérifie la carte, ou relance le calcul avec du réseau`);
    if (F.vallee >= 1) n += plus(1, `${Math.round(F.vallee)} NM entre deux versants`);
    if (F.chaud) n += plus(1, 'passage l\'après-midi, à la saison chaude');
    if (F.alti.length) n = Math.max(n + 1, plus(4, `terrain de montagne : ${F.alti.join(', ')}`));
    if (F.nuit) n = plus(5, 'relief passé de nuit');
    if (F.demi) n = plus(5, 'demi-tour impossible par endroits'); if (F.court) n = plus(5, 'montée trop courte avant le relief');
    n = Math.min(5, n); const neuf = !F.mont && F.mois == null, loin = !F.mont && F.mois != null && F.mois > 12;
    return { n, L, avis: F.demi || F.court ? 'En l\'état, ne fais pas ce vol : change d\'altitude ou de route.' : F.vent > 25 ? 'Renonce ou change d\'heure : trop de vent sur les crêtes.' : F.nonLu ? 'Note incomplète : ne décide pas avec elle.' : n >= 4 ? 'À faire avec un instructeur montagne.' : neuf ? 'Aucun vol en montagne dans ton profil : fais celui-ci avec un instructeur.' : loin && n >= 2 ? 'Ton dernier vol en montagne date de plus d\'un an : reprends avec un instructeur.' : 'Garde des marges, et renonce au moindre doute.' };
  }
  console.assert((() => { const f = (o) => note({ relief: 5000, vent: 10, vallee: 0, demi: false, court: false, nuit: false, chaud: false, alti: [], mont: true, mois: 2, ...o });
    return f().n === 1 && f({ relief: 7000, vallee: 4 }).n === 3 && f({ vent: null }).n === 2 && f({ vent: 30 }).n === 4 && /Renonce/.test(f({ vent: 30 }).avis) && f({ demi: true }).n === 5 && /ne fais pas/.test(f({ court: true }).avis) && f({ alti: ['LFLJ'] }).n === 4 && f({ nonLu: 'x' }).n === 3 && /incomplète/.test(f({ nonLu: 'x' }).avis) && f({ nuit: true }).n === 5 && f({ relief: 9500, vent: 22, vallee: 3, chaud: true }).n === 5 && /instructeur/.test(f({ mont: false, mois: null }).avis) && /plus d'un an/.test(f({ mont: false, mois: 14, vent: null }).avis) && !/instructeur/.test(f().avis); })(), 'pret : note de difficulté');

  const mois = (d) => { const t = Date.parse(d || ''); return Number.isFinite(t) && t <= Date.now() ? (Date.now() - t) / 2629800000 : null; };
  function faits(b, PV, p) {
    const M = (b.mountain && b.mountain.legs) || [], v = b.vallee, V = M.map((m) => m.wind && m.wind.spd), h = M.map((m) => { const t = PV.routePosAt(b, m.hi.along).at, x = t && new Date(t); return x && !Number.isNaN(+x) && x.getMonth() >= 3 && x.getMonth() <= 8 && +x.toLocaleString('fr-FR', { hour: 'numeric', hourCycle: 'h23', timeZone: 'Europe/Paris' }).slice(0, 2) >= 13; });
    const W = M.length ? V : b.legs.map((l) => (l.wind ? l.wind.spd : null));   // vallée sans crête à passer : vent prévu de la route
    return { relief: b.vprofile ? b.vprofile.maxTer : 0, nonLu: !b.vprofile ? 'relief de la route non lu' : v && v.err ? 'relief de chaque côté de la route non lu, demi-tour non vérifié' : '', vent: W.every((x) => x != null) ? Math.max(...W) : null, vallee: v && !v.err ? v.vallee : 0, demi: !!(v && v.ko.some((k) => !k.col)), court: M.some((m) => PV.altiPrevue(b, m.hi.along) < m.minAlt - 50), nuit: b.legs.some((l) => l.safe && l.safe.nuit), chaud: h.some(Boolean),
      alti: [b.f.dep, b.f.arr].filter((i) => PV.ALTIPORTS[i] || PV.ACCES[i]), mont: !!p.mont, mois: mois(p.montD) };
  }
  // équipement : toujours, puis selon la saison et le relief
  function sac(ft, m) {
    const froid = m <= 3 || m >= 10 || ft >= 7000;
    return [['Balise', ['Balise de détresse 406 MHz à bord, ou balise personnelle (PLB)', 'PLB enregistrée, avec usage aéronautique indiqué au registre']],
      ['Sur toi', ['Chaussures de marche', froid ? 'Vêtements chauds, bonnet et gants pour chacun' : 'Pull et coupe-vent pour chacun', 'Lunettes de soleil', ...(froid ? [] : ['Chapeau et crème solaire'])]],
      ['Pour attendre les secours', ['Eau, au moins un litre par personne', 'Couvertures de survie', 'Trousse de secours', 'Lampe, sifflet et miroir', 'De quoi manger']],
      ['Dans l\'avion', ['Téléphone chargé et batterie de secours', 'Carte papier de la région', 'Détecteur de monoxyde de carbone', ...(ft > 10000 ? ['Oxygène : obligatoire selon l\'altitude et la durée, vois les alertes du vol'] : []), 'Tout est attaché : la turbulence peut être forte']]];
  }
  console.assert(sac(8000, 6)[1][1].some((x) => /gants/.test(x)) && sac(3000, 6)[1][1].some((x) => /Chapeau/.test(x)) && sac(3000, 0)[1][1].some((x) => /gants/.test(x)) && sac(11000, 6)[3][1].some((x) => /Oxygène/.test(x)), 'pret : équipement');

  // masse conseillée pour décoller d'une piste : la plus forte (kg, par 10) dont la distance du manuel, pente et marge de 1,33 comprises, tient dans la longueur ; vent nul. null : pas de tableau ou longueur inconnue ; 0 : trop court même au plus léger du tableau
  function masseDeco(T, t, perf, k) {
    const tb = T.takeoff && T.takeoff.table; if (!tb || !t.toda) return null;
    for (let m = Math.floor(T.mtow / 10) * 10; m >= tb.m[1]; m -= 10) if (perf(tb, { elev: t.zp, temp: t.temp, grass: t.grass, mass: m, head: 0 }) * k * 1.33 <= t.toda) return m;
    return 0;
  }
  console.assert((() => { const T = { mtow: 1000, takeoff: { table: { m: [1000, 800] } } }, f = (tb, q) => q.mass / 2, d = (toda, k = 1) => masseDeco(T, { toda }, f, k); return d(700) === 1000 && d(600) === 900 && d(600, 1.1) === 820 && d(500) === 0 && d(null) === null && masseDeco({ mtow: 9 }, { toda: 9 }, f, 1) === null; })(), 'pret : masse au décollage');
  // terrains du vol à connaître avant d'y aller : altiport, accès réservé, altitude de 2000 ft ou plus, ou région montagneuse d'après la VAC
  const estHaut = (PV, t) => !!(t && (PV.ALTIPORTS[t.id] || PV.ACCES[t.id] || t.elev >= 2000 || /montagn/i.test((t.v && t.v.consignes) || '')));
  function terrain(A, PV, b, t) {
    const esc = A.esc, nb = (x) => Math.round(x).toLocaleString('fr-FR'), al = PV.ALTIPORTS[t.id], ac = PV.ACCES[t.id], p = PV.pilotOf(b.f.pil), T = b.f.T, m = masseDeco(T, t, PV.perfDist, A.facteurPente(t.pente, 'tod')), pt = al && al.pente ? `jusqu'à ${String(al.pente).replace('.', ',')} % (AIP)` : A.penteTxt(t.pente), c = t.cons || { dep: [], arr: [], gen: [] };
    const L = [['Altitude', `${nb(t.elev)} ft`, `Altitude-densité à ton heure : ${nb(t.da)} ft${t.tempIsa ? ', température standard faute de mieux' : ''}.${t.v && t.v.tdp && t.v.tdp.length ? ` Tour de piste : ${esc(t.v.tdp.join(', '))}.` : ''}`],
      ['Piste', t.len ? `${t.len} m` : al ? `${al.L} m` : 'longueur inconnue', `${t.v && t.v.surface && t.v.surface.length ? `${esc(t.v.surface[0])}. ` : ''}${esc(pt.charAt(0).toUpperCase() + pt.slice(1))}. ${al ? 'Altiport : on se pose dans le sens qui monte et on décolle dans le sens qui descend, sans remise de gaz.' : 'Sens conseillé : lis les consignes.'}`],
      ['Masse pour décoller', m == null ? 'inconnue' : m ? `${nb(m)} kg au plus` : 'trop court', m == null ? 'Il manque le tableau du manuel ou la longueur de piste : lis le manuel de vol.' : `${m ? 'Distance du manuel sans vent' : `Même à ${nb(T.takeoff.table.m[1])} kg, la distance du manuel`}, avec un tiers de marge${t.pente ? ' et la pente' : ', <b>pente non comptée</b>'}.${b.mb && b.mb.mass && t.role === 'DÉPART' ? ` Tu décolles à ${nb(b.mb.mass)} kg${m && b.mb.mass > m ? ` : <b>trop lourd de ${nb(b.mb.mass - m)} kg</b>` : ''}.` : ''}`]];
    if (al || ac) L.push(['Accès', PV.accesAltiport(t.id, p) ? 'autorisé d\'après ton profil' : 'réservé', `Qualification montagne, ou ${esc(ac ? ac[1] : 'autorisation propre à cet altiport')}.`]);
    const X = [...new Set([...c.gen, ...(t.role === 'DÉPART' ? c.dep : []), ...c.arr, ...c.dep])];
    return `<section class="p-carte t-ter" data-ap="${esc(t.id)}"><h3>${esc((A.aptByIcao[t.id] || {}).name || t.id)}</h3><p>${esc(t.id)}, ${t.role === 'DÉPART' ? 'départ' : t.role === 'ARRIVÉE' ? 'arrivée' : 'dégagement'}</p><dl>${L.map(([a, d, e]) => `<div><dt>${a}</dt><dd><b>${d}</b><span>${e}</span></dd></div>`).join('')}</dl>${X.length ? `<details><summary>Consignes de la VAC (${X.length})</summary><ul>${X.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></details>` : '<p>Consignes de la VAC non lues : ouvre la carte.</p>'}${t.v && /^https:/.test(t.v.url || '') ? `<a class="p-bt" href="${esc(t.v.url)}" target="_blank" rel="noopener">Ouvrir la carte VAC</a>` : ''}</section>`;
  }

  const signe = (d, t) => `<li><svg viewBox="0 0 40 40" aria-hidden="true"><path d="${d}"/></svg><span>${t}</span></li>`;
  window.AWW_pret = (z, trip) => {
    const A = window.AWW, PV = A.prep, T = (trip || []).filter((b) => b.mountain || b.vallee), ft = Math.max(0, ...(trip || []).flatMap((b) => b.legs.map((l) => l.ft || b.f.ft))), quand = trip && trip[0] ? new Date(trip[0].depT) : new Date(), esc = A.esc, jour = quand.toISOString().slice(0, 10);
    const N = T.map((b) => ({ b, r: note(faits(b, PV, PV.pilotOf(b.f.pil))) })), S = sac(ft, quand.getMonth()), g = A.store.get('sacMont', {}); let coche = g.jour === jour ? g.L : [];   // les coches valent pour le jour du vol, pas pour le suivant
    z.innerHTML = `${N.map(({ b, r }) => `<section class="p-carte t-note" data-n="${r.n}"><p>${esc(b.f.dep)} → ${esc(b.f.arr)}</p><h3>Difficulté ${r.n} sur 5</h3><div class="t-jauge" aria-hidden="true">${[1, 2, 3, 4, 5].map((i) => `<i${i <= r.n ? ' class="t-on"' : ''}></i>`).join('')}</div><p><b>${r.avis}</b></p>${r.L.length ? `<ul>${r.L.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : '<p>Relief modéré et vent faible prévu.</p>'}</section>`).join('')}
      ${N.length ? '<p class="p-mot">Note du site, pas une échelle officielle. Elle ne remplace pas le verdict du vol. Ton expérience vient de « Moi », « Mon profil pilote ».</p>' : ''}
      ${Object.values(Object.fromEntries((trip || []).flatMap((b) => [b.depInfo, b.arrInfo, b.altInfo].filter((t) => estHaut(PV, t)).map((t) => [t.id, { b, t }])).reverse())).reverse().map(({ b, t }) => terrain(A, PV, b, t)).join('')}
      <section class="p-carte"><h3>Que fais-tu ici ?</h3><p>Huit décisions tirées d'accidents réels en montagne, d'après le BEA.</p><button type="button" class="p-bt" data-cas>S'entraîner</button></section>
      <section class="p-carte"><h3>À emporter</h3>${S.map(([t, L]) => `<fieldset class="t-sac"><legend>${t}</legend>${L.map((x) => `<label><input type="checkbox" value="${esc(x)}"${coche.includes(x) ? ' checked' : ''}><span>${esc(x)}</span></label>`).join('')}</fieldset>`).join('')}<p class="t-reste" role="status"></p><p class="p-mot">Liste du site, d'après le guide DGAC : être habillé et équipé pour un posé en altitude. L'obligation d'une balise dépend de l'avion : à vérifier.</p></section>
      <section class="p-carte t-urg"><h3>Posé d'urgence : au sol</h3><ol><li>Coupe tout, éloigne-toi de l'avion s'il y a un risque de feu, puis soigne les blessés.</li><li>Déclenche la balise 406 MHz et laisse-la allumée, antenne vers le ciel.</li><li>Appelle le <a class="t-191" href="tel:191">191</a> : secours aériens, gratuit, jour et nuit. Un téléphone par satellite ne le joint pas. Sans réponse : <a href="tel:112">112</a>.</li><li>Radio : 121.5. Les satellites ne l'écoutent plus, mais les avions et les secours l'entendent. En vol : transpondeur 7700.</li><li>Reste près de l'avion, il se voit mieux que toi. Protège-toi du froid.</li></ol>
        <h4>Signaux à tracer au sol, le plus grand possible</h4><ul class="t-signes">${signe('M6 6 20 34 34 6', 'Besoin d\'aide')}${signe('M7 7 33 33M33 7 7 33', 'Besoin d\'un médecin')}${signe('M8 34V6L32 34V6', 'Non')}${signe('M7 6 20 20 33 6M20 20V34', 'Oui')}${signe('M20 35V6M9 17 20 6 31 17', 'Nous partons par là')}</ul><p>L'avion bat des ailes de jour, ou éteint et rallume deux fois ses phares de nuit : il a compris.</p>
        <p class="p-mot">Source : AIP France GEN 3.6, 24/12/2026. Hors de France, demande le numéro des secours avant de partir : 112 partout en Europe.</p></section>`;
    const reste = () => { const n = z.querySelectorAll('.t-sac input').length - z.querySelectorAll('.t-sac input:checked').length; z.querySelector('.t-reste').textContent = n ? `Reste ${n} chose${n > 1 ? 's' : ''} à cocher.` : 'Tout est coché.'; }; reste();
    z.querySelector('[data-cas]').addEventListener('click', () => window.AWW_kit.ouvre('cas'));
    z.addEventListener('change', () => { coche = [...z.querySelectorAll('.t-sac input:checked')].map((e) => e.value); A.store.set('sacMont', { jour, L: coche }); reste(); });
  };
})();
