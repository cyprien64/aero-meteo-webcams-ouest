/* Conditions réelles en montagne : balises de vent comparées à la prévision, webcams par étage, soleil et ombre des crêtes, câbles et NOTAM près de la route.
   Calcul : prep-reel.js. Les mesures valent maintenant, pas à l'heure du vol : c'est écrit. */
(function () {
  const nb = (x) => Math.round(x).toLocaleString('fr-FR'), r3 = (x) => String(Math.round(x / 10) * 10 || 360).padStart(3, '0'), hm = (t) => `${new Date(t).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', timeZone: 'UTC' })} UTC`;
  // étage d'une altitude par rapport au point haut de la route (ft)
  const etage = (ft, haut) => (ft >= haut - 1500 ? 0 : ft >= haut - 4500 ? 1 : 2), ETAGES = ['Crêtes et cols', 'Versants', 'Vallées'];
  console.assert(etage(8000, 9000) === 0 && etage(5000, 9000) === 1 && etage(2000, 9000) === 2, 'webcams par étage');
  /* ce que disent les balises : L = balises, haut : point haut (ft), prevu : vent prévu maintenant sur la crête, ou null. lv 2 : renonce ; 1 : à surveiller ; 0 : rien de gênant mesuré ; null : aucune mesure en altitude */
  function juge(L, haut, prevu) {
    const H = L.filter((s) => s.ft >= haut - 2000); if (!H.length) return { lv: null, H };
    const f = H.reduce((m, s) => (s.moy > m.moy ? s : m)), raf = Math.max(...H.map((s) => s.max ?? s.moy)), plus = prevu ? f.moy - prevu.spd : 0;
    return { lv: f.moy > 25 ? 2 : f.moy >= 20 || raf >= 25 || plus >= 10 || (prevu && prevu.spd >= 20) ? 1 : 0, H, f, raf, plus };
  }
  console.assert((() => { const s = (ft, moy, max) => ({ ft, moy, max }), j = (L, p) => juge(L, 8000, p).lv; return j([s(2000, 40, 50)]) === null && j([s(7000, 26, 30)]) === 2 && j([s(7000, 21, 24)]) === 1 && j([s(7000, 10, 28)]) === 1 && j([s(7000, 15, 18)], { spd: 4 }) === 1 && j([s(7000, 8, null)], { spd: 9 }) === 0 && j([s(7000, 0, 0)], { spd: 22 }) === 1; })(), 'balises : niveau');

  // foehn dans les Pyrénées : QNH (hPa) mesuré au sud et au nord. Sous 3 hPa, l'écart est dans l'arrondi des messages et la correction de température
  const foehn = (sud, nord) => { const e = Math.round(sud) - Math.round(nord), n = `${Math.abs(e)} hPa de plus`; return Math.abs(e) < 3 ? 'Presque la même pression des deux côtés : pas de poussée nette à travers la chaîne.' : e > 0 ? `<b>${n} au sud</b> : l'air est poussé vers la France. Foehn, rabattants et rotors possibles côté français ; nuages bloqués côté espagnol.` : `<b>${n} au nord</b> : l'air est poussé vers l'Espagne. Nuages bloqués côté français, plafond bas possible sur les versants ; rabattants et rotors possibles côté espagnol.`; };
  console.assert(/au sud.*France/.test(foehn(1022, 1014)) && /au nord.*Espagne/.test(foehn(1010, 1020)) && /Presque/.test(foehn(1012, 1010)), 'foehn');
  window.AWW_reel = (z, trip) => {
    const A = window.AWW, PV = A.prep, esc = A.esc, soleil = window.AWW_decor3d.soleil, T = (trip || []).filter((b) => b.mountain || b.vallee);
    if (!T.length) { z.innerHTML = '<p class="p-vide">Cette route reste loin du relief.</p>'; return; }
    let i = 0, tour = 0;
    z.innerHTML = `${T.length > 1 ? `<label class="r-choix">Étape<select data-r="etape">${T.map((b, n) => `<option value="${n}">${esc(b.f.dep)} → ${esc(b.f.arr)}</option>`).join('')}</select></label>` : ''}<section class="p-carte r-vent"></section><section class="p-carte r-pres"></section><section class="p-carte r-cams"></section><section class="p-carte r-soleil"></section><section class="p-carte r-cables"></section><section class="p-carte r-notam"></section>
      <p class="p-mot">Vent mesuré : <a href="https://winds.mobi" target="_blank" rel="noopener">winds.mobi</a> et les réseaux qui possèdent les balises (FFVL, OpenWindMap…). Câbles : IGN, BD TOPO. Une balise dit le vent à un endroit, pas celui du col d'à côté.</p>`;
    const $ = (s) => z.querySelector(s), dit = (s, t, h) => { $(s).innerHTML = `<h3>${t}</h3>${h}`; };
    // point haut de la route, sinon milieu de la vallée
    const repere = (b) => { const m = b.mountain && b.mountain.legs.reduce((q, x) => (x.hi.ft > q.hi.ft ? x : q)); if (m) return { m, p: m.hi.p, ft: m.hi.ft }; const V = b.vallee.P || [], c = V[V.length >> 1], h = Math.max(...b.vprofile.profile.map((p) => p.ft)); return { m: null, p: c ? c.p : b.legs[0].a, ft: h }; };

    async function vent(b, moi) {
      const r = repere(b), H = r.m ? PV.creteHeures(b, r.m, Date.now()) : [], maintenant = H.find((h) => Math.abs(h.t - Date.now()) <= 30 * 6e4), prevu = maintenant && maintenant.wind; dit('.r-vent', 'Vent mesuré', '<p>Lecture des balises…</p>');
      let L; try { L = await PV.balises(r.p); } catch (e) { console.warn('balises', e.message); if (moi === tour) dit('.r-vent', 'Vent mesuré', '<p>Balises non lues : réessaie avec du réseau. Rien ne dit que le vent est faible.</p>'); return; }
      if (moi !== tour) return; const j = juge(L, r.ft, prevu), loin = (+b.depT - Date.now()) / 36e5, t = j.lv === 2 ? 'Vent fort sur les crêtes' : j.lv === 1 ? 'Vent à surveiller' : j.lv === 0 ? 'Pas de vent gênant mesuré' : 'Aucune balise en altitude';
      const X = [...j.H].sort((x, y) => y.moy - x.moy).slice(0, 5).concat(L.filter((s) => !j.H.includes(s)).slice(0, 3)); $('.r-vent').dataset.lv = j.lv ?? 'x';
      $('.r-vent').innerHTML = `<h3>${t}</h3><p>${j.f ? `Jusqu'à <b>${nb(j.f.moy)} kt</b>, rafales ${nb(j.raf)} kt, près de ${nb(r.ft)} ft.${j.lv === 2 ? ' Au-delà de 25 kt, renonce.' : ''} ` : ''}${j.f && prevu ? (j.plus >= 10 ? `<b>${nb(j.plus)} kt de plus que la prévision (${nb(prevu.spd)} kt).</b>` : `Prévu maintenant : ${nb(prevu.spd)} kt.${prevu.spd >= 20 && j.f.moy < 20 ? ' <b>La prévision est plus forte que la mesure : fie-toi à la plus forte.</b>' : ''}`) : ''}${loin > 3 ? ` Mesures de maintenant : ton vol est dans ${loin < 48 ? `${Math.round(loin)}\u00a0h` : `${Math.round(loin / 24)}\u00a0jours`}, regarde à nouveau avant de partir.` : ''}</p>
        ${X.length ? `<div class="r-liste">${X.map((s) => `<div><svg viewBox="0 0 24 24" class="r-fl" style="transform:rotate(${Math.round(s.dir + 180)}deg)" aria-hidden="true"><path d="M12 3l5 7h-3.6v11h-2.8V10H7z"/></svg><p><b>${esc(s.nom)}</b><span>${nb(s.ft)} ft, à ${nb(s.d)} NM du passage, il y a ${Math.max(0, Math.round(s.min))} min</span></p><p class="r-kt"><b>${nb(s.moy)} kt</b><span>${r3(s.dir)}°${s.max == null ? '' : `, raf. ${nb(s.max)}`}</span></p></div>`).join('')}</div>` : '<p>Pas de mesure de moins d\'une heure à 16 NM autour du passage.</p>'}`;
    }

    function pression(b) {
      const [la, lo] = repere(b).p, q = (L) => L.map((i) => A.metars[i]).find((m) => m && m.altim != null && m.obsTime && Math.abs(Date.now() / 1000 - m.obsTime) < 108e2), s = q(['LEZG', 'LEHC', 'LEPP']), n = q(['LFBP', 'LFBT', 'LFBO', 'LFBZ']); $('.r-pres').hidden = !(la < 43.4 && lo < 3.3);
      const dt = (m) => `${m.icaoId} ${Math.round(m.altim)} hPa à ${hm(m.obsTime * 1e3)}`; dit('.r-pres', 'Pression de chaque côté', s && n ? `<p>${foehn(s.altim, n.altim)}</p><p>${dt(s)}, ${dt(n)}. Indice à comparer au vent prévu, pas une prévision.</p>` : '<p>Pas de METAR de moins de 3 h des deux côtés de la chaîne : foehn non estimé.</p>');
    }
    async function cams(b, moi) {
      const L = (A.SOURCES || []).filter((s) => s.t === 'cam' && !s.dead).map((s) => ({ s, r: PV.routeDist([s.la, s.lo], b.pts) })).filter((x) => x.r.d <= 6), r = repere(b); if (!L.length) { dit('.r-cams', 'Webcams du trajet', '<p>Aucune webcam connue à moins de 6 NM de la route.</p>'); return; }
      let h; try { h = await PV.tuilesAlt(L.map((x) => [x.s.la, x.s.lo]), 0); } catch (e) { console.warn('altitude des webcams', e.message); h = null; } if (moi !== tour) return;
      L.forEach((x, k) => { x.ft = h ? h[k] * 3.281 : null; x.e = h ? etage(x.ft, r.ft) : 3; });
      const bloc = (e) => { const Q = L.filter((x) => x.e === e).sort((x, y) => x.r.along - y.r.along); return Q.length ? `<h4>${ETAGES[e] || 'Altitude non lue'}</h4><div class="r-cam">${Q.slice(0, 12).map((x) => { const g = PV.camImg(x.s); return `<a href="${esc(x.s.u)}" target="_blank" rel="noopener">${g ? `<img src="${esc(g)}" loading="lazy" alt="">` : ''}<b>${esc(x.s.n)}</b><span>${x.ft == null ? '' : `${nb(Math.round(x.ft / 100) * 100)} ft, `}${nb(x.r.along)} NM</span></a>`; }).join('')}</div>` : ''; };
      dit('.r-cams', 'Webcams du trajet', `<p>Compare les étages : si les crêtes sont bouchées et la vallée claire, le plafond est entre les deux.</p>${[0, 1, 2, 3].map(bloc).join('')}`);
    }

    async function lumiere(b, moi) {
      dit('.r-soleil', 'Soleil et ombre', '<p>Lecture du relief autour des terrains…</p>'); const V = (b.vallee && b.vallee.P || []).filter((p) => p.mur === 2), v = V[V.length >> 1], ap = (id) => { const a = A.aptByIcao[id]; return a && [+a.la, +a.lo]; };
      const Q = [{ n: b.f.dep, p: ap(b.f.dep), t: +b.depT }, v && { n: `Vallée, à ${nb(v.along)} NM`, p: v.p, t: +PV.routePosAt(b, v.along).at }, { n: b.f.arr, p: ap(b.f.arr), t: +b.eta }].filter((q) => q && q.p);
      let O; try { O = await Promise.all(Q.map((q) => PV.ombre(q.p, new Date(q.t), soleil))); } catch (e) { console.warn('ombre', e.message); if (moi === tour) dit('.r-soleil', 'Soleil et ombre', '<p>Relief non lu : réessaie avec du réseau.</p>'); return; } if (moi !== tour) return;
      const L = Q.map((q, k) => { const o = O[k]; if (!o) return ''; const noir = q.t < o.lever || q.t > o.coucher, s = o.S.reduce((m, x) => (Math.abs(x.t - q.t) < Math.abs(m.t - q.t) ? x : m)), tot = o.a && o.coucher - o.a >= 20 * 6e4, tard = o.de && o.de - o.lever >= 20 * 6e4;
        const etat = noir ? 'de nuit' : s.clair ? 'au soleil' : 'à l\'ombre'; return `<li data-o="${noir || s.clair ? 0 : 1}"><b>${esc(q.n)}</b><span>${o.de == null ? 'Le soleil n\'y arrive pas de la journée.' : `Soleil de ${hm(o.de)} à ${hm(o.a)}${tot || tard ? ` : la crête le cache ${[tard && `${Math.round((o.de - o.lever) / 6e5) * 10} min le matin`, tot && `${Math.round((o.coucher - o.a) / 6e5) * 10} min le soir`].filter(Boolean).join(' et ')}` : ''}.`} Tu y passes vers ${hm(q.t)}, ${etat}.</span></li>`; }).join('');
      dit('.r-soleil', 'Soleil et ombre', `<ul class="r-l">${L}</ul><p>À l'ombre, le relief se lit mal et l'air redescend dans la vallée. Calcul sur le relief seul, à 10 min près, sans les nuages.</p>`);
    }

    function cables(b) {
      const c = b.cables, L = (c && c.L) || [], G = PV.cablesGenants(b);
      dit('.r-cables', 'Câbles', c && c.err ? '<p>Liste de l\'IGN non lue : regarde la carte OACI.</p>' : !c ? '<p>Pas de relief assez haut sur cette route : non cherchés.</p>' : `<p>${L.length ? `${L.length} remontée${L.length > 1 ? 's' : ''} mécanique${L.length > 1 ? 's' : ''} à moins de 1 NM de ta route${G.length ? `, <b>dont ${G.length} trop près de ton altitude prévue</b>` : ', aucune sur ton chemin (0,5 NM) à moins de 500 ft sous toi'}.` : 'Aucune remontée mécanique connue à moins de 1 NM de ta route.'}</p>${c.hors != null ? `<p><b>Câbles inconnus hors de France</b>, dès ${nb(c.hors)} NM du départ : l'IGN ne les a pas. Lis la carte aéronautique du pays traversé.</p>` : ''}
        ${G.length ? `<ul class="r-l">${G.slice(0, 8).map((x) => `<li data-o="2"><b>${esc(x.nom || x.nature)}</b><span>${esc(x.nature)}, à ${nb(x.along)} NM du départ. ${x.ft == null ? 'Hauteur inconnue.' : `Son haut : ${nb(x.ft)} ft, ${x.marge < 0 ? `${nb(-x.marge)} ft au-dessus de toi` : `${nb(x.marge)} ft sous toi`}.`}</span></li>`).join('')}</ul>${G.length > 8 ? `<p>Et ${G.length - 8} autres.</p>` : ''}` : ''}<p>Les câbles agricoles, forestiers et les slacklines n'y sont pas : ils sont invisibles en vol. Près des versants et au fond des vallées, garde de la hauteur. Carte : couche « Câbles et lignes électriques ».</p>`);
    }
    function notam(b) {
      const N = PV.notamMontagne(b); dit('.r-notam', 'NOTAM de montagne', N.length ? `<ul class="r-l">${N.map((x) => `<li data-o="1"><b>${esc(x.n.ref)}</b><span>${esc(x.k)}, ${esc(x.ou)}. ${esc(String(x.n.efr || x.n.e || '').replace(/\s+/g, ' ').slice(0, 260))}</span></li>`).join('')}</ul>` : '<p>Aucun NOTAM de slackline, de câble, de tirs, d\'héliportage, de vol libre ou de rassemblement repéré près de la route. Le tri se fait par mots : lis quand même tous tes NOTAM.</p>');
    }
    const tout = () => { const b = T[i], moi = ++tour; cables(b); notam(b); pression(b); vent(b, moi); cams(b, moi); lumiere(b, moi); };
    z.addEventListener('error', (e) => { if (e.target.tagName === 'IMG') e.target.remove(); }, true);
    z.addEventListener('change', (e) => { if (e.target.dataset.r === 'etape') { i = +e.target.value; tout(); } });
    tout(); return () => { tour++; };
  };
})();
