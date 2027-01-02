/* Écran « Où voler ? » du nouveau graphisme (refonte #80, arborescence 3.4). Chargé avec la préparation (extras.js), seulement en redesign.
   whereToFly (prepavol.js) cherche, calcule et classe comme avant, avec les mêmes requêtes ; ici on présente sa liste et on pose les terrains sur la carte.
   Un terrain sans prévision utilisable est écrit « non évalué », après tous les autres : jamais un verdict favorable par défaut. */
(function () {
  const A = window.AWW, PV = A && A.prep, K = window.AWW_kit; if (!PV || !K) return;
  const { esc, utc } = PV, { ico, el, windSvg } = K, L = A.L, $ = (s) => document.querySelector(s);

  // prévision utilisable : visibilité et nuages bas connus, et la base des nuages dès qu'ils comptent dans le calcul (50 %) ; sinon seul un défaut déjà vu vaut
  const connu = (w) => !w.unknown && w.vis != null && w.low != null && (w.low < 50 || w.baseAgl != null);
  const verdict = (x) => { const P = [x.wm, x.wa]; return P.some((w) => !w.unknown && w.level === 2) ? 'd' : !P.every(connu) ? 'u' : P.some((w) => w.level === 1) ? 'm' : 'f'; };
  console.assert((() => { const b = { vis: 2e4, low: 10, baseAgl: 3000, level: 0 }, v = (m, a) => verdict({ wm: { ...b, ...m }, wa: { ...b, ...a } });
    return v() === 'f' && v({}, { level: 1 }) === 'm' && v({ vis: null }) === 'u' && v({ level: 1, unknown: true }) === 'u' && v({ vis: undefined, low: undefined }, { level: 1 }) === 'u' && v({ low: undefined }, { level: 2 }) === 'd' && v({ low: 80, baseAgl: null }) === 'u' && v({}, { low: null }) === 'u'; })(), 'verdict « Où voler ? » : sans donnée = non évalué, jamais favorable');
  const V = { f: ['✓', 'VFR favorable'], m: ['!', 'marginal'], d: ['✕', 'défavorable'], u: ['?', 'non évalué'] };
  const nb = (n) => n.toLocaleString('fr-FR');

  // shortcut: piste non revêtue de plus de 2 000 m = donnée douteuse (pieds lus comme des mètres ?), à retirer quand la collecte des VAC sera corrigée
  function carte(x) {
    const a = x.a, v = x.v, raison = (n, w) => (w.unknown ? `${n} : météo non disponible` : [w.why.length && `${n} : ${w.why.join(', ')}`, !connu(w) && `${n} : prévision incomplète`].filter(Boolean).join(' · '));
    const meteo = [raison('Route', x.wm), raison('Arrivée', x.wa)].filter(Boolean);
    const notes = [x.mins === null || (v === 'u' && x.minsSet) ? 'Minimums non vérifiés (météo inconnue), à vérifier' : x.mins.length && `Hors de mes minimums (prévision) : ${x.mins.join(' ; ')}`, x.nuit && 'Arrivée de nuit aéronautique', x.closed && `Fermé à ${utc(x.eta)} (${x.closed.win})`, x.pz && `Zone P ${x.pz.id} sur la ligne directe`, ...(x.rwy ? x.rwy.why : [])].filter(Boolean);
    const vent = x.wa.unknown || x.wa.wspd == null || x.wa.wdir == null ? 'vent : non disponible' : `${windSvg(x.wa.wdir, x.wa.wspd)} ${String(Math.round(x.wa.wdir / 10) * 10 || 360).padStart(3, '0')}° ${Math.round(x.wa.wspd)} kt`;
    return `<li><button type="button" class="o-t" data-goto="${esc(a.icao)}" data-v="${v}"><span class="o-v"><b aria-hidden="true">${V[v][0]}</b>${V[v][1]}</span>
      <span class="o-m"><span class="o-n"><b>${esc(a.icao)}</b> ${esc(a.name)}</span><span class="o-r">${esc(meteo.join(' · ') || 'Rien de signalé côté météo')}</span>${notes.map((n) => `<span class="o-a">${ico('verifier')}<span>${esc(n)}</span></span>`).join('')}
      <span class="o-l"><span>${Math.round(x.min)} min · ${x.d.toFixed(0)} NM</span><span>${vent}</span>${x.piste ? `<span>${x.herbe && x.piste > 2000 ? 'Piste non revêtue, longueur à vérifier sur la VAC' : `Piste ${nb(x.piste)} m${x.herbe ? ', non revêtue' : ''}`}</span>` : ''}${x.fee && x.fee.tarif ? `<span>taxe ${esc(x.fee.tarif)}</span>` : ''}</span></span><i class="o-f" aria-hidden="true">›</i></button></li>`;
  }

  const points = L.layerGroup(); let cadre = null;
  function pose(w, liste) {
    points.clearLayers(); const p0 = A.aptByIcao[w.f.dep], ll = [[+p0.la, +p0.lo]];
    const pt = (a, v, s, mot) => { const m = L.marker([+a.la, +a.lo], { zIndexOffset: 3000, title: `${a.icao} : ${mot}`, alt: `${a.icao} : ${mot}`, icon: L.divIcon({ className: 'o-pt', html: `<i data-v="${v}">${s}</i><b>${esc(a.icao)}</b>`, iconSize: [32, 32], iconAnchor: [16, 16] }) }).addTo(points); return m; };
    pt(p0, 'moi', '●', 'départ');
    liste.forEach((x) => { ll.push([+x.a.la, +x.a.lo]); pt(x.a, x.v, V[x.v][0], V[x.v][1]).on('click', () => { const b = $(`#pf-out .o-t[data-goto="${x.a.icao}"]`); if (b) { b.scrollIntoView({ block: 'center' }); b.focus({ preventScroll: true }); } }); });
    cadre = () => { const tel = matchMedia('(max-width: 700px)').matches; A.map.fitBounds(ll, tel ? { paddingTopLeft: [40, 70], paddingBottomRight: [50, Math.round(innerHeight * .62) + 100], maxZoom: 10 } : { paddingTopLeft: [530, 110], paddingBottomRight: [110, 50], maxZoom: 10 }); };
  }

  // la liste est affichée : terrains sur la carte et rubrique « Préparer » ; formulaire, résultat ou carte seule : les repères disparaissent
  const haut = () => ['#detail', '#detail-body'].forEach((s) => { $(s).scrollTop = 0; });   // la recherche fait défiler vers sa ligne d'attente, panneau compris
  const mode = () => {
    const d = $('#detail'), w = $('#pf-formwrap'), on = !d.hidden && !!d.querySelector('#pf-out > .aww-ou') && !!w && w.hidden, b = document.body;
    if (on === b.classList.contains('aww-ou')) return;
    b.classList.toggle('aww-ou', on);
    if (on) { points.addTo(A.map); if (cadre) cadre(); haut(); } else points.remove();
    if (on || d.hidden) document.querySelectorAll('#aww-nav [data-rub]').forEach((x) => (x.dataset.rub === (on ? 'preparer' : 'carte') ? x.setAttribute('aria-current', 'page') : x.removeAttribute('aria-current')));
  };
  if (typeof MutationObserver !== 'undefined') new MutationObserver(mode).observe($('#detail'), { attributes: true, attributeFilter: ['hidden'], childList: true, subtree: true });
  // de la carte, « Préparer » ramène à la liste sans refaire la recherche, tant que l'heure de départ n'est pas passée
  let dep = 0;
  window.AWW_ouRevoir = () => { const d = $('#detail'); if (!d.hidden || dep < Date.now() || !d.querySelector('#pf-out > .aww-ou') || !$('#pf-formwrap').hidden) return false; d.hidden = false; mode(); return true; };

  const nuit = (t, a) => !!(PV.nightAt(t, +a.la, +a.lo) || {}).dark;
  const range = (w, out) => {
    const { f, depT, maxMin, minsSet } = w, RANG = { f: 0, m: 0, d: 0, u: 1 };   // même classement que le site ; seuls les terrains non évalués passent derrière
    const tous = w.keep.map((x) => ({ ...x, minsSet, v: verdict(x), nuit: nuit(x.eta, x.a) })).sort((x, y) => RANG[x.v] - RANG[y.v]), liste = tous.slice(0, 25), h = PV.localInput(depT).slice(11), a = A.aptByIcao[f.dep], sans = tous.filter((x) => x.v === 'u').length;
    const caches = tous.slice(25).filter((x) => x.v === 'u');
    const jour = (k) => PV.localInput(depT).slice(0, 10) === PV.shiftDay(PV.localInput(depT), k).slice(0, 10);
    const o = el('div', 'aww-ou', `<h2>Où voler ?</h2>
      <div class="o-dep"><p class="o-ad"><span>Départ</span> <b>${esc(f.dep)}</b> ${esc(a.name)}</p><p><input type="time" id="where-hour" value="${h}" aria-label="Heure locale du départ"> <span>loc · ${utc(depT)}</span></p>
        <div class="o-ch" role="group" aria-label="Jour du départ">${[['today', 'Aujourd\'hui'], ['tomorrow', 'Demain'], ['sat', 'Samedi']].map(([k, l]) => `<button type="button" data-where-day="${k}" aria-pressed="${jour(k)}">${l}</button>`).join('')}</div>
        <div class="o-ch" role="group" aria-label="Temps de vol aller au plus, en minutes"><span>Aller max</span>${[30, 45, 60, 90, 120].map((m) => `<button type="button" data-where-min="${m}" aria-pressed="${m === maxMin}">${m}${m === 120 ? ' min' : ''}</button>`).join('')}</div></div>
      ${nuit(depT, a) ? `<p class="o-sans">${ico('verifier')}<span><b>Départ de nuit aéronautique</b> à ${esc(f.dep)}.</span></p>` : ''}<p class="o-j">Prévision pour un départ le <b>${depT.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })} à ${h}</b>, à ${Math.round(f.tas)} kt.<span class="o-mac"> Touche un terrain pour préparer ce vol.</span></p>
      ${sans ? `<p class="o-sans">${ico('verifier')}<span><b>${sans === tous.length ? 'Aucun terrain évalué' : `${sans} terrain${sans > 1 ? 's' : ''} non évalué${sans > 1 ? 's' : ''}`}</b>${caches.length ? ` (non affichés : ${caches.map((x) => esc(x.a.icao)).join(', ')})` : ''} : prévision absente ou incomplète. À vérifier avant de choisir.</span></p>` : ''}
      ${PV.ETAT.ADWX && PV.ETAT.ADWX.data && !(Date.now() - Date.parse(PV.ETAT.ADWX.generated) < 12 * 36e5) ? `<p class="o-sans">${ico('verifier')}<span><b>Prévision ancienne</b> : elle a plus de 12 h. À vérifier avant de choisir.</span></p>` : ''}
      <ul class="o-liste">${liste.map(carte).join('')}</ul>
      ${tous.length > liste.length ? `<p class="o-note">${tous.length - liste.length} autre(s) terrain(s) non affiché(s), classé(s) après.</p>` : ''}
      <p class="o-note">Du plus favorable au moins favorable, terrains non évalués en dernier. Météo : prévision au milieu de la route et à l'arrivée. Ligne directe, vent prévu compté quand il est connu, 10 min ajoutées pour le départ et l'arrivée. Zones R / D, AZBA et NOTAM sont vérifiés au calcul du vol.${minsSet ? ' Mes minimums sont comparés à cette prévision (plafond estimé, vent à 10 m), pas au TAF : à vérifier. Hors minimums : classé derrière.' : ''}</p>
      <p class="o-note">${esc(window.AWW_LOG.omText())}</p>`);
    pose(w, liste); out.replaceChildren(o); dep = +depT;
    if (document.body.classList.contains('aww-ou')) { cadre(); haut(); } else mode();   // nouvelle recherche, liste déjà ouverte
  };
  const style = K.style('redesign/ou.css');
  // une panne de présentation ne masque jamais la liste calculée : elle reste affichée comme dans l'ancien graphisme
  window.AWW_ou = (w, out) => style.then(() => range(w, out)).catch((e) => console.error('écran Où voler', e));
})();
