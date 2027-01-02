/* Écran Préparer du nouveau graphisme (refonte #80, arborescence 3.7). Chargé avec la préparation (extras.js), seulement en redesign.
   prepavol.js écrit son formulaire comme avant, puis appelle AWW_preparer(aip) : ici on range ces mêmes champs (mêmes identifiants, mêmes écouteurs) et on écrit à côté
   ce que le site sait déjà des terrains, de la nuit, de la masse et du pilote. Aucun calcul de vol ici : tout vient de AWW et de AWW.prep. */
(function () {
  const A = window.AWW, PV = A && A.prep; if (!PV || !PV.avecAvion) return;
  const { esc, utc, store } = PV, $ = (s) => document.querySelector(s), $$ = (s) => [...document.querySelectorAll(s)];
  const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html) e.innerHTML = html; return e; };
  const ico = (id) => `<svg class="aww-ico" aria-hidden="true"><use href="redesign/assets/icons.svg#${id}"/></svg>`;
  const val = (s) => ($(s) ? $(s).value.trim() : '');

  // TAF à l'heure du départ : la pastille prend le pire (TEMPO et PROB compris) ; sans TAF, aucune catégorie
  function tafA(raw, hours, t, charge) {
    if (!raw) return { cat: null, txt: charge ? 'pas de TAF' : 'TAF non disponible' };
    const x = hours.find((y) => t >= y.h && t < y.h + 36e5);
    if (!x) return { cat: null, txt: 'TAF hors période' };
    return { cat: x.t || x.c, txt: x.t && x.t !== x.c ? `${x.c}, ${x.t} par moments` : x.c };
  }
  console.assert((() => { const H = [{ h: 0, c: 'VFR', t: null }, { h: 36e5, c: 'VFR', t: 'IFR' }], f = (t, raw = 'TAF') => { const r = tafA(raw, H, t, true); return `${r.cat}|${r.txt}`; };
    return f(10) === 'VFR|VFR' && f(40e5) === 'IFR|VFR, IFR par moments' && f(99e5) === 'null|TAF hors période' && f(10, '') === 'null|pas de TAF' && tafA('', [], 0, false).txt === 'TAF non disponible'; })(), 'tafA : pire du TAF, jamais de catégorie inventée');

  // jour choisi, pour marquer le bon raccourci
  function jourDe(v, now = new Date()) {
    const m = /^(\d{4})-(\d\d)-(\d\d)/.exec(v || ''); if (!m) return 'autre';
    const n = Math.round((new Date(+m[1], m[2] - 1, +m[3]) - new Date(now.getFullYear(), now.getMonth(), now.getDate())) / 864e5);
    return n === 0 ? 'today' : n === 1 ? 'tomorrow' : n === (6 - now.getDay() + 7) % 7 ? 'sat' : 'autre';
  }
  console.assert(jourDe('2026-12-21T10:00', new Date(2026, 11, 21, 15)) === 'today' && jourDe('2026-12-22T10:00', new Date(2026, 11, 21)) === 'tomorrow' && jourDe('2026-12-26T10:00', new Date(2026, 11, 21)) === 'sat'
    && jourDe('2026-12-24T10:00', new Date(2026, 11, 21)) === 'autre' && jourDe('', new Date()) === 'autre', 'jourDe');

  // masse et centrage au décollage : [niveau, phrase] ; « dans l'enveloppe » reste une information, jamais un feu vert
  function etatMasse(mass, max, st) {
    if (mass > max) return [2, `Au-dessus de la masse maxi : ${Math.round(mass - max) || 1} kg de trop`];
    return st === 'out' ? [2, 'Centrage hors limites'] : st === 'ok' ? [0, 'Dans l\'enveloppe avec ces valeurs'] : [1, 'Centrage non calculé : bras de levier ou enveloppe inconnus'];
  }
  console.assert(etatMasse(900, 865, 'ok')[0] === 2 && etatMasse(800, 865, 'out')[0] === 2 && etatMasse(800, 865, 'unknown')[0] === 1 && etatMasse(800, 865, 'ok')[0] === 0, 'etatMasse');

  // le fil du vol, en haut du formulaire, du résultat et de « Je pars » : cinq étapes, toujours à la même place. L'heure du vol dit l'étape conseillée ; rien ne se lance tout seul
  const conseil = (t, dep, eta) => (t < dep - 3 * 36e5 ? 'verifier' : t < dep ? 'pars' : t < eta + 18e5 ? 'vol' : 'apres');
  console.assert(['verifier', 'pars', 'vol', 'vol', 'apres'].join() === [0, 8, 10, 11.4, 12].map((h) => conseil(h * 36e5, 10 * 36e5, 11 * 36e5)).join(), 'conseil : veille, trois heures avant, en vol, à peine posé, après');
  const FIL = [['preparer', 'Préparer'], ['verifier', 'Vérifier'], ['pars', 'Je pars'], ['vol', 'En vol'], ['apres', 'Après']];
  window.AWW_fil = (ici, trip) => {
    const pret = ici !== 'preparer' || !!$('#pf-out > .aww-r'), c = trip && conseil(Date.now(), +trip[0].depT, +trip[trip.length - 1].eta), n = el('nav', 'v-fil', FIL.map(([k, t], i) => `<button type="button" data-fil="${k}"${k === ici ? ' aria-current="step"' : ''}${c === k && k !== ici ? ' data-conseil' : ''}${!pret && /verifier|pars/.test(k) ? ' disabled' : ''}><i aria-hidden="true">${i + 1}</i>${t}${c === k && k !== ici ? '<span class="aww-sr"> (étape conseillée maintenant)</span>' : ''}</button>`).join(''));
    n.setAttribute('aria-label', 'Étapes du vol'); return n;
  };
  document.addEventListener('click', (e) => {
    const b = e.target.closest && e.target.closest('.v-fil [data-fil]'), k = b && b.dataset.fil; if (!k || b.hasAttribute('aria-current')) return;
    const clic = (s) => { const x = $(s); if (x) x.click(); }; if (b.closest('#aww-depart')) clic('#aww-depart [data-d="fermer"]');
    if (k === 'vol') window.AWW_kit.envol(); else if (k === 'apres') window.AWW_kit.ouvre('vols'); else if (k === 'preparer') clic('#pf-edit');
    else if (document.body.classList.contains('aww-preparer') && avant && avant !== champs() && demande) demande('Ton vol a changé : il faut le recalculer.');   // jamais l'ancien résultat en silence
    else { if (document.body.classList.contains('aww-preparer')) clic('#pf-out > .r-revoir'); if (k === 'pars') clic('.r-actions [data-a="depart"]'); }
  });

  const quand = () => { const d = new Date(val('#pf-time')); return Number.isNaN(+d) ? null : d; };
  let vuCharge = false, confirme = '', demande = null, avant = '', vol = null, volCle = '';

  // confirmé : exactement le chargement que le calcul prendra ; un autre pilote, avion ou réservoir demande une nouvelle confirmation
  const sur = () => confirme !== '' && confirme === PV.charge(), confirmer = () => { confirme = PV.charge(); vuCharge = true; store.set('loadSeen', true); };
  const champs = () => ['dep', 'arr', 'alt', 'wps', 'stages', 'time', 'reg', 'regime', 'ft', 'res', 'm1', 'm2', 'm3', 'm4', 'fuel', 'aux', 'local', 'rt'].map((k) => { const x = $(`#pf-${k}`); return x && (x.type === 'checkbox' ? x.checked : x.value); }).join('|');
  document.addEventListener('click', (e) => { if (e.target.closest && e.target.closest('#pf-edit')) avant = champs(); }, true);   // ce que montre le résultat, avant toute modification

  function terrain(k, t) {   // carte d'un terrain : nom, catégorie du TAF à l'heure du départ, METAR, NOTAM, piste
    const box = $(`.p-terrain[data-ad="${k}"]`), v = val(`#pf-${k}`).toUpperCase(), a = A.aptByIcao[v], inc = !!v && !a && document.activeElement !== $(`#pf-${k}`);
    box.classList.toggle('p-inconnu', inc);
    box.querySelector('.p-nom').textContent = a ? a.name : '';
    const cat = box.querySelector('.p-cat'), info = box.querySelector('.p-info');
    if (!a) { cat.innerHTML = ''; info.innerHTML = inc ? `<p class="p-att">${ico('verifier')} Terrain inconnu : écris le nom de la ville, puis choisis dans la liste.</p>` : ''; return null; }
    const m = A.metars[v], raw = (A.tafs[v] || {}).rawTAF || '', f = t ? tafA(raw, A.tafHours(raw), +t, Object.keys(A.tafs).length > 0) : { cat: null, txt: 'heure du départ non indiquée' };
    cat.innerHTML = `<span class="aww-cat"${f.cat ? ` data-cat="${f.cat}"` : ''}>${f.cat || esc(f.txt)}</span>`;
    const c = A.cmpCells(m, raw, [], {}, null), vieux = m && Date.now() / 1000 - m.obsTime > 5400;
    const N = (A.NOTAM && A.NOTAM.ad && A.NOTAM.ad[v]) || [], nv = N.filter((n) => n.isNew).length, su = N.length || A.notamAsked(v);
    const vac = PV.vacAt(v), len = vac && PV.rwyLength(vac);
    info.innerHTML = `<p><b>TAF ${t ? `${t.toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric' })} ${utc(t)}` : ''} : ${esc(f.txt)}</b>${k === 'arr' && t ? ' <small>(à l\'heure du départ)</small>' : ''}</p>
      ${t && t - Date.now() > 216e5 ? '' : `<p>Maintenant · ${m ? `${esc(m.fltCat || 'catégorie inconnue')} · METAR ${esc(c.age.replace(' (ancien)', ''))}${vieux ? ' <b class="p-att">ancien, à vérifier</b>' : ''} · vent ${esc(c.wind)} · plafond ${esc(c.ceil)}` : 'METAR non disponible'}</p>`}
      <p>${su ? `<b>NOTAM ${N.length}${nv ? ` dont ${nv} nouveau${nv > 1 ? 'x' : ''}` : ''}</b>` : `<b class="p-att">${ico('verifier')} NOTAM : non disponible</b>`} · ${len ? `piste ${len} m${PV.isGrass(vac) ? ', herbe' : ''}` : 'piste : longueur non indiquée'}</p>`;
    return a;
  }

  function direct(D, R) {   // route directe sur la carte (grand écran), tant qu'aucun résultat n'est tracé
    const cle = D && R && !$('#pf-out > .aww-r') ? D.icao + R.icao : '';
    if (cle === volCle) return;
    if (vol) { vol.remove(); vol = null; if (!cle && !$('#pf-out > .aww-r')) document.dispatchEvent(new CustomEvent('aww-route', { detail: [] })); }
    volCle = cle; if (!cle) return;
    const P = [[D.la, D.lo], [R.la, R.lo]], o = { interactive: false };
    vol = A.L.layerGroup([A.L.polyline(P, { ...o, color: '#fff', weight: 7, opacity: .9 }), A.L.polyline(P, { ...o, color: '#1F6FEB', weight: 4, dashArray: '9 7' })]).addTo(A.map);
    document.dispatchEvent(new CustomEvent('aww-route', { detail: [P] }));   // étiquettes de terrain hors du trait (shell.js)
    if (innerWidth > 700 && cle.slice(0, 4) !== cle.slice(4)) A.map.fitBounds(P, { paddingTopLeft: [540, 130], paddingBottomRight: [110, 90], maxZoom: 10 });
  }

  function maj() {
    if (!$('.p-barre') || !$('#pf-formwrap')) return;
    const t = quand(), local = $('#pf-local').checked, D = terrain('dep', t), R = terrain('arr', t);
    // 1. trajet
    $('.p-terrain[data-ad="arr"]').hidden = $('.p-dist').hidden = local;
    $('.p-dist').innerHTML = D && R ? `<b>${PV.distNm([D.la, D.lo], [R.la, R.lo]).toFixed(0)} NM</b> distance directe, sans vent ni contournement` : 'Distance : indique deux terrains connus';
    const j = jourDe(val('#pf-time')); $$('.pf-days button').forEach((b) => b.setAttribute('aria-pressed', String((b.dataset.day || 'autre') === j)));
    $('.p-z').textContent = t ? utc(t) : '';
    const F = local ? D : R || D, n = t && F && PV.nightAt(+t, F.la, F.lo), nd = t && D && PV.nightAt(+t, D.la, D.lo);
    $('.p-nuit').innerHTML = nd && nd.dark ? `<b class="p-att">${ico('verifier')} Départ de nuit aéronautique à ${esc(D.icao)}</b>` : n ? `Nuit aéronautique à ${esc(F.icao)} dès <b>${utc(n.night)}</b>` : 'Nuit aéronautique : non calculée';
    const st = val('#pf-stages').toUpperCase(), wps = val('#pf-wps').toUpperCase(), ev = $('#pf-avoid'), bords = [['sortie', '#pf-exit'], ['entrée', '#pf-entry']].filter(([, s]) => val(s) && val(s) !== 'auto').map(([k, s]) => `${k} ${val(s) === 'none' ? 'directe' : val(s)}`);
    $('.p-esc small').textContent = [local && `vol local de ${val('#pf-ldur')} min`, st && `puis ${st}`].filter(Boolean).join(' · ');
    $('.p-avance small').textContent = [`dégagement ${val('#pf-alt').toUpperCase() || 'non choisi'}`, wps && `par ${wps}`, ...bords, val('#pf-legft') && `altitudes ${val('#pf-legft')}`, ev.value !== 'p+rtba' && ev.selectedOptions[0].textContent].filter(Boolean).join(' · ');
    $('#pf-more').hidden = !$('#pf-out > .aww-r');   // briefing, log Excel… : seulement après un calcul
    $('#pf-calc').classList.toggle('p-gris', !(D && (R || local)));   // reste cliquable : le site dit alors ce qui manque
    // 2. avion et chargement, avec les bras de levier enregistrés sur l'appareil
    const x = (s) => Math.max(0, +val(s) || 0), f = PV.avecAvion({ reg: val('#pf-reg'), regime: +val('#pf-regime'), immat: '', empty: +val('#pf-empty'), m1: x('#pf-m1'), m2: x('#pf-m2'), m3: x('#pf-m3'), m4: x('#pf-m4'), fuel: x('#pf-fuel'), aux: x('#pf-aux') });
    const mb = PV.massBalance(f), [lv, mot] = etatMasse(mb.mass, f.T.mtow, mb.status(mb.cg, mb.mass)), cap = f.T.fuel.tanks[0].cap;
    $('.p-direct').innerHTML = f.inconnu ? `<h4>En direct, au décollage</h4><p class="p-att"><b>${ico('verifier')} ${esc(f.inconnu)}</b></p>` : `<h4>En direct, au décollage</h4><p class="p-gros"><b>${Math.round(mb.mass)} / ${f.T.mtow} kg</b> masse / maximum</p>
      <p class="p-etat" data-lv="${lv}">${ico(['aide', 'verifier', 'bloquant'][lv])} ${esc(mot)}${mb.cg != null ? ` · ${mb.cg.toFixed(3).replace('.', ',')} m` : ''}</p>${vuCharge ? '' : '<p class="p-att"><b>Avec les valeurs par défaut, non vérifiées</b></p>'}
      ${PV.cgSvg({ mb: { ...mb, ldgCg: null }, landMass: mb.mass, f })}<p>Atterrissage : non calculé avant la route.</p>`;
    $('.p-res').innerHTML = [false, true].map((nuit) => { const r = PV.finalRes(x('#pf-res'), nuit); return `${nuit ? 'de nuit' : 'De jour'} : ${r.raised ? `<b>relevée à ${r.min} min</b>` : `${r.min} min`}`; }).join(' ; ') + ' (minimum réglementaire appliqué).';
    $('.p-cap').innerHTML = !cap ? '' : f.fuel > cap ? `<b class="p-rouge">${ico('bloquant')} Plus que le réservoir : ${cap} L</b>` : `Réservoir ${cap} L.`;
    // 3. pilote
    const nom = val('#pf-pil'), dit = (s, k) => { const v = val(s), fin = v && Date.parse(v + 'T23:59:59Z'); $(k).innerHTML = !v ? 'fin de validité non indiquée' : t && fin < t ? `<b class="p-rouge">${ico('bloquant')} dépassée au jour du vol</b>` : ''; };
    dit('#pf-lic', '.p-lic'); dit('#pf-med', '.p-med');
    const log = nom && t ? ((store.get('pilots', {})[nom] || {}).log || []).filter((e) => { const d = +t - Date.parse(e.d); return d >= 0 && d <= 90 * 864e5; }).reduce((s, e) => s + (+e.n || 0), 0) : 0;
    const al = !nom ? ['Expérience récente non vérifiée : indique le nom du pilote.'] : !t ? ['Expérience récente non vérifiée : indique l\'heure du départ.'] : PV.recentAlerts({ f: { pil: nom, m2: f.m2, m3: f.m3, lic: val('#pf-lic') }, depT: t, night: null });
    $('.p-exp').innerHTML = `${nom && t && !al.some((y) => /Expérience récente/.test(y)) ? `<p><b>${log} atterrissage${log > 1 ? 's' : ''}</b> dans les 90 jours avant le vol, d'après le carnet de cet appareil (3 requis pour emporter des passagers).</p>` : ''}${al.map((y) => (/^⛔/.test(y) ? `<p class="p-rouge"><b>${ico('bloquant')} ${esc(y.replace(/^⛔\s*/, ''))}</b></p>` : `<p class="p-att">${esc(y)}</p>`)).join('')}`;
    // première page : l'avion, le chargement et le pilote en deux lignes, avec ce qui ne va pas
    const charge = $('#pf-defaults b'), pire = f.inconnu ? [1, f.inconnu] : f.fuel > cap && cap ? [2, `Plus que le réservoir : ${cap} L`] : [lv, mot], exp = [['Licence', '#pf-lic'], ['Certificat médical', '#pf-med']].filter(([, s]) => { const v = val(s), z = v && Date.parse(v + 'T23:59:59Z'); return z && t && z < t; }).map(([k]) => k);
    $('.p-resume').innerHTML = [['2', 'Avion et chargement', charge ? charge.textContent : '', pire[0] || !sur() ? [pire[0] || 1, pire[0] ? pire[1] : 'à confirmer avant le calcul'] : null], ['3', 'Pilote', nom || 'nom non indiqué', exp.length ? [2, `${exp.join(' et ')} : validité dépassée au jour du vol`] : al.some((y) => /^⛔/.test(y)) ? [2, al.find((y) => /^⛔/.test(y)).replace(/^⛔\s*/, '')] : al.length ? [1, 'à lire : expérience récente'] : null]]
      .map(([n, h, d, x]) => `<button type="button" class="h-rang" data-step="${n}"><span><b>${h}</b><small>${esc(d)}</small>${x ? `<em data-lv="${x[0]}">${ico(x[0] === 2 ? 'bloquant' : 'verifier')} ${esc(x[1])}</em>` : ''}</span><i aria-hidden="true">›</i></button>`).join('');
    // étapes : ✓ seulement si l'étape est remplie (1), ou relue et sans dépassement (2)
    const ok = [D && (R || local), !f.inconnu && vuCharge && lv < 2 && !(f.fuel > cap)]; $$('.steps .step').forEach((b, i) => { b.classList.toggle('p-fait', !!ok[i] && !b.classList.contains('on')); if (b.classList.contains('on')) b.setAttribute('aria-current', 'step'); else b.removeAttribute('aria-current'); });
    direct(document.body.classList.contains('aww-preparer') && !local ? D : null, R);
  }
  let prevu = 0; const bientot = () => { if (!prevu) prevu = setTimeout(() => { prevu = 0; try { maj(); } catch (e) { console.error('écran Préparer', e); } }, 60); };

  function etape() {   // boutons du bas selon l'étape affichée
    const n = ($('.steps .step.on') || { dataset: {} }).dataset.step || '1', w = $('#pf-formwrap'); if (!w || !$('.p-barre')) return;
    const change = w.dataset.p && w.dataset.p !== n; if (w.dataset.p === '2' && n !== '2') vuCharge = true;   // chargement relu
    w.dataset.p = n; $('.p-ret').textContent = n !== '1' ? 'Retour' : $('#pf-out > .aww-r') ? '‹ Résultat' : 'Annuler';
    $('.p-suite').hidden = n === '1'; $('#pf-calc').hidden = n !== '1'; $('.p-conf').hidden = true;
    $('#detail-body > h3').textContent = { 2: 'Mon avion', 3: 'Pilote' }[n] || 'Mon vol'; const fil = $('#pf-formwrap > .v-fil'); if (fil) fil.remove(); w.prepend(window.AWW_fil('preparer'));
    if (change) $('#detail-body').scrollTop = 0;
    bientot();
  }

  const mode = () => {
    const d = $('#detail'), w = $('#pf-formwrap'), on = !d.hidden && !!w && !w.hidden && !!$('.p-barre'), b = document.body;
    if (on === b.classList.contains('aww-preparer')) return;
    b.classList.toggle('aww-preparer', on);
    if (on || d.hidden) $$('#aww-nav [data-rub]').forEach((x) => (x.dataset.rub === (on ? 'preparer' : 'carte') ? x.setAttribute('aria-current', 'page') : x.removeAttribute('aria-current')));
    if (on) etape(); else direct(null, null);
  };

  function range(aip) {
    const S = [1, 2, 3].map((n) => $(`.pf-step[data-stepp="${n}"]`)), lab = (s) => $(s).closest('label'), carte = (cls, ...x) => { const c = el('section', `p-carte ${cls}`); c.append(...x); return c; };
    const [s1, s2, s3] = S; vuCharge = store.get('loadSeen', false); confirme = avant = '';
    $('#detail-body > h3').textContent = 'Mon vol';
    // 1. raccourcis, terrains, jour et heure, puis ce qui se replie
    const rac = el('div', 'p-rac'), fav = $('#pf-fav'), ou = $('#pf-where').closest('.row'), h = store.get('hist', [])[0];
    const bouton = (txt, go) => { const b = el('button', 'p-pil', esc(txt)); b.type = 'button'; b.addEventListener('click', () => go(b)); rac.append(b); return b; };
    if (fav) { const r = fav.closest('.row'); fav.classList.add('p-pil'); fav.setAttribute('aria-label', 'Mes navs'); fav.options[0].textContent = 'Mes navs'; rac.append(fav); $('#pf-more').append($('#pf-fav-del')); r.remove(); }
    if (h && h.form) bouton('Dernière préparation', () => PV.redo(h)).title = [h.form.dep, h.form.arr].filter(Boolean).join(' → ');
    const ouC = carte('p-ou', ou); ouC.hidden = true;
    bouton('Où voler ?', (b) => { ouC.hidden = !ouC.hidden; b.setAttribute('aria-expanded', String(!ouC.hidden)); }).setAttribute('aria-expanded', 'false');
    bouton('Temps et budget', () => window.AWW_kit.ouvre('possibles'));
    const ter = (k) => {
      const l = lab(`#pf-${k}`), pk = l.querySelector('.pick-btn'), hd = el('div', 'p-tete'); hd.dataset.villes = ''; l.firstChild.textContent = k === 'dep' ? 'Départ' : 'Arrivée';
      hd.append(l, el('span', 'p-nom'), el('span', 'p-cat'), pk); const c = carte('p-terrain', hd, el('div', 'p-info')); c.dataset.ad = k; return c;
    };
    const jours = $('.pf-days'), autre = el('button', 'btn', 'Autre jour'), rt = lab('#pf-rt'), tps = lab('#pf-time'); autre.type = 'button';
    autre.addEventListener('click', () => { const i = $('#pf-time'); i.focus(); try { i.showPicker(); } catch { /* le champ garde la main */ } });
    jours.querySelector('[data-day="sat"]').after(autre); tps.firstChild.textContent = 'Heure locale de départ';
    const heure = el('div', 'p-heure'); heure.append(tps, el('b', 'p-z'), rt); rt.lastChild.textContent = ' Aller-retour';
    const q = carte('p-quand', el('h4', '', 'Quand'), jours, heure, el('p', 'p-nuit'));
    const plis = (d, cls, t) => { d.className = `p-carte p-plis ${cls}`; d.querySelector('summary').innerHTML = `<span>${t}<small></small></span>`; return d; };
    const esca = plis(s1.querySelector('details.more'), 'p-esc', 'Escales et vol local'), av = plis(el('details', '', '<summary></summary><div class="prep-form"></div>'), 'p-avance', 'Réglages avancés');
    lab('#pf-wps').querySelector('.meta').textContent = 'bouton carte, puis clic sur la carte pour ajouter un point';
    av.lastChild.append(...['#pf-alt', '#pf-wps', '#pf-exit', '#pf-entry', '#pf-cor', '#pf-avoid', '#pf-legft'].map(lab));
    const div = el('div', 'row'); div.append($('#pf-train'), ...($('#pf-fav-del') ? [$('#pf-fav-del')] : [])); av.append(div);   // utiles avant tout calcul
    s1.prepend(rac, ouC, ter('dep'), el('p', 'p-dist'), ter('arr'), $('#pf-adcheck'), q, carte('p-resume'), esca, av);
    // 2. avion, chargement, centrage en direct, fiche de pesée repliée
    const lignes = (...x) => { const c = el('div', 'p-lignes'); c.append(...x); return c; };
    const plusAv = el('button', 'btn', 'Ajouter mon avion'); plusAv.type = 'button'; plusAv.addEventListener('click', () => window.AWW_kit.ouvre('avion'));
    const av2 = carte('p-avion', lignes(lab('#pf-reg'), lab('#pf-immat'), lab('#pf-regime'), lab('#pf-ft'), lab('#pf-fuel'), $('#pf-aux-l'), el('p', 'p-note p-cap'), lab('#pf-res'), el('p', 'p-note p-res'), lab('#pf-wxres')), $('#pf-acnote'), plusAv);
    const ch = el('div', 'p-masses'); ch.append(...[1, 2, 3, 4].map((n) => lab(`#pf-m${n}`)));
    const pes = plis($('#pf-arms-box'), 'p-pesee', 'Masse à vide, bras de levier et enveloppe'); pes.querySelector('summary').after(lab('#pf-empty'));
    s2.prepend(av2, carte('p-charge', el('h4', '', 'Chargement'), ch), carte('p-direct'), pes);
    // 3. pilote, expérience récente, sauvegarde
    const nuit = lab('#pf-nuit'), garde = $('#pf-backup').closest('p'), cn = plis($('#pf-logbox'), 'p-carnet', 'Mon carnet récent'); nuit.lastChild.textContent = ' Qualification vol de nuit';
    lab('#pf-pil').firstChild.textContent = 'Nom du pilote'; lab('#pf-lic').firstChild.textContent = 'Licence (SEP) jusqu\'au'; lab('#pf-med').firstChild.textContent = 'Certificat médical jusqu\'au';
    s3.prepend(carte('p-pilote', lignes(lab('#pf-pil'), lab('#pf-lic'), el('p', 'p-note p-lic'), lab('#pf-med'), el('p', 'p-note p-med'), nuit, lab('#pf-share'))), carte('p-recent', el('h4', '', 'Expérience récente'), el('div', 'p-exp')), cn, carte('p-garde', garde));
    // boutons du bas ; le briefing PDF et le reste gardent leur place sous le formulaire
    $$('#pf-formwrap .pick-btn').forEach((b) => { b.innerHTML = ico('carte'); b.setAttribute('aria-label', 'Choisir sur la carte'); });
    const barre = el('div', 'p-barre'), ret = el('button', 'p-ret'), suite = el('button', 'p-suite', 'C\'est bon'), conf = el('div', 'p-conf'); conf.hidden = true; ret.type = suite.type = 'button';
    ret.addEventListener('click', () => { const n = +$('#pf-formwrap').dataset.p; if (n > 1) $('.steps [data-step="1"]').click(); else ($('#pf-out > .r-revoir') || $('#detail-close')).click(); });
    suite.addEventListener('click', () => { if ($('#pf-formwrap').dataset.p === '2') confirmer(); $('.steps [data-step="1"]').click(); });
    // masses et carburant repris du dernier vol ou par défaut : le pilote les confirme une fois par préparation, avant son premier calcul. isTrusted : un appui du doigt ; « Refaire », le vol d'exemple et les liens partagés calculent comme avant
    $('#pf-calc').addEventListener('click', (e) => {
      if (sur() || !e.isTrusted || !val('#pf-dep').trim() || !(val('#pf-arr').trim() || $('#pf-local').checked)) return;
      e.stopImmediatePropagation(); demande();
    }, true);
    demande = (titre = 'C\'est bien ça ?') => {
      conf.innerHTML = `<p role="status"><b>${esc(titre)}</b> ${esc(PV.charge())}</p><button type="button" class="p-oui">Oui, calculer</button><button type="button" data-step="2">Changer</button>`; conf.hidden = false; conf.querySelector('.p-oui').focus({ preventScroll: true });
    };
    window.AWW_confirmer = demande;   // vol habituel (redesign/accueil.js)
    // « Où voler ? » : choisir un terrain remplit l'arrivée ; sans confirmation, retour au formulaire au lieu de calculer
    $('#pf-out').addEventListener('click', (e) => {
      const x = e.target.closest('[data-goto]'); if (!x || !e.isTrusted || sur()) return; e.stopImmediatePropagation();
      ['wps', 'stages', 'alt'].forEach((k) => { $(`#pf-${k}`).value = ''; }); $('#pf-arr').value = x.dataset.goto; $('#pf-edit').click(); $('#pf-arr').dispatchEvent(new Event('change', { bubbles: true })); setTimeout(demande, 100);
    }, true);
    conf.addEventListener('click', (e) => { if (!e.target.closest('.p-oui')) return; confirmer(); conf.hidden = true; $('#pf-calc').click(); });
    $('#pf-more > .prep-actions').prepend($('#pf-pdf')); $('#pf-more > summary').textContent = 'Briefing PDF, log Excel, enregistrer cette nav, comparer…';
    $('#pf-omcount').remove(); const act = $('#detail-body > .prep-actions'); barre.append(conf, $('#pf-prog'), ret, suite, $('#pf-calc')); act.remove(); $('#detail-body').append(barre);
    const w = $('#pf-formwrap'); ['input', 'change', 'click'].forEach((e) => w.addEventListener(e, (x) => { if (e === 'input' && x.target.closest('.p-charge, .p-avion')) vuCharge = true; bientot(); }));
    ['#pf-dep', '#pf-arr', '#pf-alt'].forEach((s) => ['change', 'blur'].forEach((e) => $(s).addEventListener(e, bientot)));   // choix sur la carte : l'événement ne remonte pas
    Promise.resolve(window.AWW_kit.villes || window.AWW_kit.lire('script', 'src', 'redesign/villes.js')).then(() => ['#pf-dep', '#pf-arr', '#pf-alt'].forEach((s) => $(s) && window.AWW_kit.villes($(s)))).catch((e) => console.warn('villes', e));   // en panne : la liste d'origine reste
    if (aip) aip.then(bientot);
    maj(); etape(); mode();
  }

  if (typeof MutationObserver !== 'undefined') new MutationObserver(mode).observe($('#detail'), { attributes: true, attributeFilter: ['hidden'], childList: true, subtree: true });
  document.addEventListener('click', (e) => { if (e.target.closest && e.target.closest('[data-step], [data-goto-step]')) etape(); });   // après prepavol.js, qui change l'étape
  A.map.on('click', () => setTimeout(bientot));
  window.addEventListener('aww-clear', () => { if (vol) { vol.remove(); vol = null; } });
  setInterval(() => { if (document.body.classList.contains('aww-preparer')) bientot(); }, 30000);   // METAR, TAF et NOTAM arrivés entre-temps, âge du METAR
  // de la carte, retour au formulaire en cours sans perdre la saisie ; heure de départ passée : formulaire neuf
  window.AWW_reprendre = () => { const w = $('#detail-body #pf-formwrap'), t = quand(); if (!w || w.hidden || !t || t < new Date()) return false; $('#detail').hidden = false; mode(); return true; };
  // une panne de présentation ne doit jamais empêcher de préparer : le formulaire d'origine est rouvert tel quel
  window.AWW_preparer = (aip) => { try { range(aip); } catch (e) { console.error('écran Préparer', e); window.AWW_preparer = null; $('#btn-prep').click(); } };
})();
