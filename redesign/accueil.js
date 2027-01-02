/* Écran Accueil : la première chose que voit un pilote. Où vas-tu, ton vol en cours, ce qui mérite ton attention, le temps sur tes terrains.
   Aucun calcul de vol ici : catégories, alertes et vent viennent de map.js (AWW), la préparation de prepavol.js. Une donnée absente ou ancienne est écrite comme telle. */
(function () {
  const A = window.AWW, K = window.AWW_kit; if (!A || !K) return;
  const { ico, el, symbole, orage } = K, { esc, store } = A, $ = (s) => document.querySelector(s);
  const nomDe = (i) => (A.aptByIcao[i] || {}).name || i, forme = () => store.get('prep2.form', {});
  // plafond et visibilité seulement : jamais « beau temps », le vent et l'orage sont écrits à côté
  const MOTS = { VFR: 'Plafond et visibilité bons', MVFR: 'Plafond ou visibilité moyens', IFR: 'Plafond ou visibilité bas', LIFR: 'Plafond ou visibilité très bas' };

  // une ligne par terrain : [catégorie à colorer ou null, phrase]. Au-delà de 90 min (seuil du site), le METAR perd sa couleur
  function phrase(m, c, now = Date.now()) {
    if (!m) return [null, 'Pas de METAR : temps non vérifié'];
    const min = Math.max(0, Math.round((now / 1000 - m.obsTime) / 60)), o = orage(m.rawOb);
    if (!(min <= 90)) return [null, `METAR ancien (${A.agoMin(min * 6e4)}) : à vérifier`];
    return [MOTS[m.fltCat] ? m.fltCat : null, `${MOTS[m.fltCat] || 'Plafond ou visibilité non indiqués'} · vent ${c.wind}${o ? ` · orage ou nuage d'orage signalé (${o})` : ''}`];
  }
  console.assert((() => { const c = { wind: '240° 12 kt' }, f = (min, x = {}) => phrase({ obsTime: 0, fltCat: 'VFR', rawOb: '', ...x }, c, min * 6e4).join('|');
    return f(10) === 'VFR|Plafond et visibilité bons · vent 240° 12 kt' && f(91).startsWith('|METAR ancien (91 min)') && /VCTS/.test(f(5, { rawOb: 'LFBP 9999 VCTS' })) && f(5, { fltCat: null }).startsWith('|Plafond ou visibilité non') && phrase(null)[0] === null; })(), 'phrase : ancien ou absent, jamais en couleur ; orage toujours écrit');

  const bt = (a, t, x = '', c = '') => `<button type="button" class="i-btn ${c}" data-a="${a}" ${x}>${t}</button>`;
  const rang = (a, t, s, x = '') => `<button type="button" class="h-rang" data-a="${a}" ${x}><span><b>${t}</b>${s ? `<small>${s}</small>` : ''}</span><i aria-hidden="true">›</i></button>`;
  let jour = 'today';

  const S = el('section', 'aww-ciel'); S.id = 'aww-accueil'; S.dataset.ciel = 'neutre'; S.hidden = true; S.setAttribute('aria-label', 'Accueil');
  S.innerHTML = '<h2>Accueil</h2><div class="h-cherche" role="search"><input type="search" aria-label="Chercher un terrain ou une fonction" placeholder="Chercher : Biarritz, carburant, nuit…" autocomplete="off" enterkeyhint="go"><div class="i-carte" aria-live="polite" hidden></div></div><div class="h-corps"><div class="h-col"><section class="i-carte" data-c="bienvenue" hidden></section><section class="i-carte" data-c="habituel" hidden></section><section class="i-carte" data-c="aller"></section><section class="i-carte" data-c="vol" hidden></section></div><div class="h-col"><section class="i-carte" data-c="attention"></section><section class="i-carte" data-c="terrains"></section><section class="i-carte" data-c="ciel" hidden></section><section class="i-carte" data-c="suite"></section></div></div>';
  const z = (k) => S.querySelector(`[data-c="${k}"]`), pose = (k, h) => { const e = z(k); if (e.dataset.h !== h) { e.dataset.h = h; e.innerHTML = h; } e.hidden = !h; };

  // ---------- première visite : trois questions, gardées sur l'appareil. « Plus tard » : le site marche quand même
  function bienvenue() {
    S.querySelector('.h-cherche').hidden = z('aller').hidden = !store.get('tourDone', 0);   // une seule chose à la fois
    if (store.get('tourDone', 0)) { z('bienvenue').hidden = true; return; }
    const f = forme(), F = window.AIRCRAFT || [], T = window.AIRCRAFT_TYPES || {};
    z('bienvenue').hidden = false;
    z('bienvenue').innerHTML = `<h3>Bienvenue</h3><p>Ce site t'aide à préparer un vol : météo, route, zones, carburant. Trois questions pour l'adapter à toi.</p>
      <form data-f="bienvenue"><label data-villes><span>Ton terrain</span><input name="ad" required autocomplete="off"></label>
      <label><span>Ton avion</span><select name="reg" required><option value="">Choisir</option>${F.map((a) => `<option value="${esc(a.reg)}"${f.reg === a.reg ? ' selected' : ''}>${esc(a.reg)} · ${esc((T[a.type] || {}).label || '')}</option>`).join('')}<option value="autre">Un autre avion</option></select></label>
      <label><span>Ton poids, habillé (kg)</span><input name="m1" type="number" inputmode="numeric" min="30" max="150" required value="${esc(f.m1 || '')}"></label>
      <div class="i-actes"><button type="submit" class="i-btn i-pri">C'est parti</button>${bt('plustard', 'Plus tard')}</div></form>${rang('exemple', 'Voir d\'abord un vol d\'exemple', 'de Pau à Biarritz, calculé puis expliqué')}
      <p class="i-note">Gardé seulement sur cet appareil, modifiable dans « Moi ». Outil d'aide : la préparation officielle reste SOFIA-Briefing, le SIA et aviation.meteo.fr. <a href="redesign/guide.html#vieprivee" target="_blank" rel="noopener">Vie privée et sources</a></p>`;
    K.villes(z('bienvenue').querySelector('[name="ad"]'));
  }

  function aller() {   // dessiné une fois : la saisie en cours n'est jamais effacée
    const dep = forme().dep || A.favs()[0] || '';
    z('aller').innerHTML = `<h3>Où vas-tu ?</h3><form data-f="aller"><label data-villes><span>Départ</span><input name="dep" required autocomplete="off" value="${esc(dep)}"></label><p class="h-nom" data-n="dep"></p>
      <label data-villes><span>Arrivée</span><input name="arr" autocomplete="off"></label><p class="h-nom" data-n="arr"></p>
      <div class="i-seg h-jours" role="group" aria-label="Jour du vol">${[['today', 'Aujourd\'hui'], ['tomorrow', 'Demain'], ['sat', 'Samedi']].map(([k, t]) => `<button type="button" data-a="jour" data-id="${k}" aria-pressed="${k === jour}">${t}</button>`).join('')}</div>
      <p class="h-err" role="alert"></p><button type="submit" class="i-btn i-pri h-go">Préparer ce vol</button></form>
      ${rang('ou', 'Où voler ?', 'les terrains à ta portée, classés selon la météo')}`;
    ['dep', 'arr'].forEach((n) => { const i = z('aller').querySelector(`[name="${n}"]`); K.villes(i); ['input', 'change'].forEach((e) => i.addEventListener(e, noms)); }); noms();
  }
  const noms = () => ['dep', 'arr'].forEach((n) => { const v = z('aller').querySelector(`[name="${n}"]`).value.trim().toUpperCase(); z('aller').querySelector(`[data-n="${n}"]`).textContent = A.aptByIcao[v] ? nomDe(v) : ''; });

  const verdictVu = () => { const v = $('#pf-out .r-verdict'), h = v && v.querySelector('h2'), f = v && v.querySelector('.r-faire'); return h ? `<p><b>${esc(h.textContent)}.</b> ${esc(f ? f.textContent : '')}</p>` : ''; };   // mêmes mots que le résultat
  function vol() {   // résultat encore ouvert, sinon la dernière préparation si son heure n'est pas passée
    const T = window.AWW_LASTTRIP, h = store.get('prep2.hist', []).filter((e) => e && e.form && Date.parse(e.dep) > Date.now() - 36e5).sort((a, b) => Date.parse(a.dep) - Date.parse(b.dep))[0];
    const quand = (d) => new Date(d).toLocaleString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
    if (T && T[0] && $('#pf-out > .aww-r')) return `<h3>${$('.r-exemple') ? 'Vol d\'exemple' : 'Mon vol'}</h3><p class="h-gros">${esc(nomDe(T[0].f.dep))} → ${esc(nomDe(T[T.length - 1].f.arr))}</p><p>${T[0].depT ? esc(quand(T[0].depT)) : ''}</p>${verdictVu()}<div class="i-actes">${bt('revoir', 'Voir le résultat', '', 'i-pri')}</div>`;
    return h ? `<h3>Mon prochain vol</h3><p class="h-gros">${esc(h.title)}</p><p>${esc(quand(h.dep))}</p><div class="i-actes">${bt('refaire', 'Le préparer à nouveau', `data-id="${esc(h.id)}"`, 'i-pri')}</div><p class="i-note">La météo et les NOTAM ont pu changer depuis.</p>` : '';
  }

  // vol habituel : un trajet gardé (« Trajets habituels »), sinon le même trajet préparé pour au moins deux dates. Jour et heure : les plus fréquents du passé ; jamais un trajet à escales deviné
  function habituel(H, M, now = Date.now()) {
    const cle = (f) => `${f.dep}>${f.arr}`, bon = (f) => f && f.dep && f.arr && !f.stages && !f.local, L = H.filter((e) => e && bon(e.form) && Number.isFinite(Date.parse(e.dep))), N = {};
    L.forEach((e) => (N[cle(e.form)] = N[cle(e.form)] || new Set()).add(new Date(e.dep).toDateString()));
    const top = L.filter((e) => N[cle(e.form)].size > 1).sort((a, b) => N[cle(b.form)].size - N[cle(a.form)].size || Date.parse(b.dep) - Date.parse(a.dep))[0], m = M.find((x) => x && x.form && x.form.dep && x.form.arr), f = m ? m.form : top && top.form;
    if (!f || L.some((e) => cle(e.form) === cle(f) && Date.parse(e.dep) > now)) return null;   // déjà prévu : « Mon prochain vol » le montre
    const E = L.filter((e) => cle(e.form) === cle(f)).map((e) => new Date(e.dep)).sort((a, b) => b - a), nb = (j) => E.filter((d) => d.getDay() === j).length, jour = E.length ? E.slice().sort((a, b) => nb(b.getDay()) - nb(a.getDay()) || b - a)[0] : null;
    const h = m && /^\d\d:\d\d$/.test(m.hour || '') ? m.hour.split(':').map(Number) : jour ? [jour.getHours(), jour.getMinutes()] : [14, 0], d = new Date(now); d.setHours(h[0], h[1], 0, 0);
    while (+d < now + 36e5 || (jour && d.getDay() !== jour.getDay())) d.setDate(d.getDate() + 1);
    return { form: f, nom: m ? m.name : '', quand: d };
  }
  console.assert((() => {
    const now = +new Date(2026, 5, 10, 9), e = (j, h, o = {}) => ({ dep: new Date(2026, 5, j, h).toISOString(), form: { dep: 'LFBP', arr: 'LFBZ', m1: 75, ...o } }), q = (x) => x && `${x.quand.getDate()}/${x.quand.getHours()}`;
    return q(habituel([e(6, 14), e(9, 10), e(30 - 31, 14)], [], now)) === '13/14' && habituel([e(6, 14)], [], now) === null && habituel([e(6, 14), e(6, 15)], [], now) === null && habituel([e(6, 14), e(1, 9), e(20, 9)], [], now) === null && habituel([e(6, 14, { stages: 'LFBT' }), e(1, 14, { stages: 'LFBT' })], [], now) === null
      && q(habituel([], [{ name: 'Mer', hour: '08:30', form: { dep: 'LFBP', arr: 'LFBZ' } }], now)) === '11/8';   // mercredi 10 juin 2026
  })(), 'habituel : deux dates différentes, prochain même jour de la semaine');
  const ditQuand = (d) => `${d.toLocaleDateString('fr-FR', { weekday: 'long' })} ${d.getHours()} h${d.getMinutes() ? ` ${String(d.getMinutes()).padStart(2, '0')}` : ''}`, trouveHab = () => { const M = store.get('modeles.vols', []), H = store.get('prep2.hist', []); return habituel(Array.isArray(H) ? H : [], Array.isArray(M) ? M : []); };
  const titreHab = (x) => `${nomDe(x.form.dep)} → ${nomDe(x.form.arr)}, ${ditQuand(x.quand)}`;
  function monHabituel() { const x = store.get('tourDone', 0) ? trouveHab() : null; return x ? `<h3>Ton vol habituel</h3>${rang('habituel', esc(titreHab(x)), esc([x.quand.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' }), x.form.reg, 'chargement à confirmer'].filter(Boolean).join(', ')))}` : ''; }

  // ---------- tout ce qui demande l'attention, à un seul endroit ; ce qui n'a pas pu être vérifié est écrit
  function attention(now = Date.now()) {
    const F = A.favs().filter((i) => A.aptByIcao[i]), L = [], li = (t, s, a = '', x = '') => `<li>${ico('verifier')}<div><b>${esc(t)}</b>${s ? `<small>${esc(s)}</small>` : ''}${a ? bt(a, 'Voir', x) : ''}</div></li>`;
    const etat = ($('#aww-etat') || { dataset: {} }).dataset.etat;
    if (etat === 'panne') L.push(li('Des données importantes manquent', 'METAR, NOTAM ou zones non chargés : ne t\'appuie pas sur ce site pour l\'instant.', 'etat'));
    else if (etat === 'verifier') L.push(li('Des données sont anciennes ou incomplètes', 'Vérifie l\'heure de ce que tu lis.', 'etat'));
    A.favAlertList().forEach((t) => L.push(li(t.replace(/^([A-Z0-9]{4})\b/, (i) => nomDe(i)), '', A.aptByIcao[t.slice(0, 4)] ? 'apt' : '', `data-id="${esc(t.slice(0, 4))}"`)));
    if (A.vigilance) [...A.vigOnRoute(F.map((i) => [+A.aptByIcao[i].la, +A.aptByIcao[i].lo]), now, now + 864e5, 2)].forEach(({ dep, w }) => w.forEach((x) => L.push(li(`Vigilance ${x.lvl >= 3 ? 'rouge' : 'orange'} : ${x.ph}`, dep))));
    const manque = [A.vigilance ? '' : 'vigilance Météo-France', ...F.map((i) => (A.metars[i] ? '' : `METAR de ${nomDe(i)}`)), ...F.map((i) => (((A.NOTAM && A.NOTAM.ad && A.NOTAM.ad[i]) || []).length || A.notamAsked(i) ? '' : `NOTAM de ${nomDe(i)}`))].filter(Boolean);
    return `<h3>À regarder</h3>${etat === 'charge' ? '<p>Chargement des données…</p>' : `<ul class="h-al">${L.join('') || (manque.length ? '' : `<li>${ico('ok')}<div>Aucune alerte sur tes terrains.</div></li>`)}</ul>${manque.length ? `<p class="i-note">Non vérifié : ${esc(manque.join(', '))}.</p>` : ''}`}`;
  }

  function terrains(now = Date.now()) {
    const F = A.favs().filter((i) => A.aptByIcao[i]), mins = store.get('minima', {});
    return `<h3>Le temps sur mes terrains</h3>${F.slice(0, 6).map((i) => { const m = A.metars[i], raw = (A.tafs[i] || {}).rawTAF || '', c = A.cmpCells(m, raw, [], mins, null, now), [cat, t] = phrase(m, c, now);
      return `<button type="button" class="h-rang h-ad" data-a="apt" data-id="${esc(i)}">${symbole(cat)}<span><b>${esc(nomDe(i))}</b><small>${esc(t)}</small></span><i aria-hidden="true">›</i></button>`; }).join('') || '<p>Aucun terrain : ouvre la fiche d\'un terrain et appuie sur ★.</p>'}
      <div class="i-actes">${bt('meteo', 'Météo', 'data-id="terrains"')}${bt('meteo', 'Webcams', 'data-id="webcams"')}${bt('meteo', 'Radar', 'data-id="radar"')}</div>`;
  }
  let ciel = null;   // rendez-vous du ciel des trois prochains jours (redesign/rdv.js), si demandé
  const suite = () => `<h3>Besoin d'aide ?</h3>${rang('aide', 'Comment faire ?', 'des réponses courtes, avec les vrais boutons')}${store.get('newsSeen', 0) < (window.AWW_aideKit || { version: 0 }).version ? rang('neuf', 'Nouveautés du site', 'ce qui a changé depuis ta dernière visite') : ''}
    <p class="i-note">Outil d'aide : la préparation officielle reste SOFIA-Briefing, le SIA et aviation.meteo.fr.</p>`;
  const dessine = () => { pose('habituel', monHabituel()); pose('vol', vol()); pose('attention', attention()); pose('terrains', terrains()); pose('ciel', ciel && store.get('rdv', null) ? `<h3>Dans le ciel</h3>${rang('rdv', esc(ciel.titre), esc(`${ciel.jour}, ${ciel.quand}. ${ciel.s}.`))}` : ''); pose('suite', suite()); };

  // une seule recherche : les terrains d'abord, puis les pages du site (redesign/recherche.js) ; un mot exact (« carburant ») passe devant
  const qui = S.querySelector('.h-cherche input'), trouves = qui.nextSibling; let pages = [];
  const AD = A.APTS.map((a) => ({ label: `${a.icao} ${a.name}`, sub: 'Aérodrome', a }));
  const cherche = () => {
    const q = qui.value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim(); if (q.length < 2) { trouves.hidden = true; return; }
    pages = K.pages ? K.pages(q) : []; const p = pages.map((x, i) => [x.exact, rang('page', esc(x.t), esc(x.s), `data-id="${i}"`)]), t = A.rankHits(AD, q).slice(0, 5).map(({ a }) => rang('apt', esc(a.name), `${esc(a.icao)} · terrain`, `data-id="${esc(a.icao)}"`));
    trouves.innerHTML = [...p.filter((x) => x[0]), ...t, ...p.filter((x) => !x[0])].map((x) => (Array.isArray(x) ? x[1] : x)).join('') || '<p>Rien trouvé. Essaie le nom d\'une ville, un code comme LFBP, ou un mot comme « carburant ».</p>'; trouves.hidden = false;
  };
  qui.addEventListener('focus', () => K.pages || K.lire('script', 'src', 'redesign/recherche.js').then(cherche, (e) => console.warn(e)), { once: true }); qui.addEventListener('input', cherche);
  qui.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) { const b = !trouves.hidden && trouves.querySelector('button'); if (b) b.click(); } else if (e.key === 'Escape') { qui.value = ''; cherche(); } });

  const marque = (r) => document.querySelectorAll('#aww-nav [data-rub]').forEach((x) => (x.dataset.rub === r ? x.setAttribute('aria-current', 'page') : x.removeAttribute('aria-current')));
  const montre = (on) => { S.hidden = !on; document.body.classList.toggle('aww-accueil', on); ['#map', '#panel'].forEach((s) => { const x = $(s); if (x) x.inert = on; }); };
  const attend = async (f, n = 60) => { for (; n-- && !f();) await new Promise((r) => setTimeout(r, 100)); return f(); };
  let fiche = false;   // fiche d'un terrain ouverte d'ici : en la fermant, on revient à l'accueil
  const ACTES = {
    jour(b) { jour = b.dataset.id; S.querySelectorAll('.h-jours button').forEach((x) => x.setAttribute('aria-pressed', String(x === b))); },
    page(b) { const p = pages[+b.dataset.id]; qui.value = ''; cherche(); p.va(); },
    ou() { montre(false); $('#q-where').click(); }, revoir() { $('#aww-nav [data-rub="preparer"]').click(); }, etat() { $('#aww-etat').click(); },
    refaire(b) { const e = store.get('prep2.hist', []).find((x) => String(x.id) === b.dataset.id); if (e) window.AWW_loadPrep().then(() => window.AWW_PILOTE.redo(e), () => {}); },
    apt(b) { const a = A.aptByIcao[b.dataset.id]; if (!a) return; fiche = true; A.highlight(a.la, a.lo, a.icao); A.showAerodrome(a.icao); },
    meteo(b) { const o = b.dataset.id; $('#aww-nav [data-rub="meteo"]').click(); attend(() => $(`#m-t-${o}`)).then((t) => { if (t) { t.click(); t.focus(); } }); },   // le clavier suit : son bouton vient d'être caché
    aide() { const b = $('#aww-aide-btn'); b.click(); b.focus(); }, neuf() { store.set('newsSeen', window.AWW_aideKit.version); A.showPanel('Nouveautés', window.AWW_aideKit.nouveautes()); },
    async habituel(b) {
      const x = trouveHab(); if (!x) return; b.disabled = true;
      try { await window.AWW_loadPrep(); window.AWW_PILOTE.redo({ form: { ...x.form, time: x.quand.toLocaleString('sv').replace(' ', 'T').slice(0, 16) } }); marque('preparer'); if (await attend(() => $('.p-barre') && window.AWW_confirmer)) window.AWW_confirmer(`${titreHab(x)} : c'est bien ça ?`); }
      catch (e) { console.error('vol habituel', e); alert('La préparation n\'a pas pu se charger. Vérifie le réseau, puis réessaie.'); } finally { b.disabled = false; }
    },
    exemple() { K.ouvre('exemple'); }, rdv() { K.ouvre('rdv'); },
    plustard() { store.set('tourDone', 1); bienvenue(); },
  };
  const SAISIES = {
    bienvenue(f) {
      const ad = f.ad.value.trim().toUpperCase(); if (!A.aptByIcao[ad]) { alert('Terrain inconnu : écris le nom de la ville, puis choisis dans la liste.'); return; }
      store.set('favs', [ad, ...A.favs().filter((i) => i !== ad && (i !== 'LFBP' || store.get('favs', []).includes(i)))]);   // LFBP par défaut n'a pas été choisi
      const reg = f.reg.value, autre = reg === 'autre'; store.set('prep2.form', { ...forme(), dep: ad, m1: +f.m1.value, ...(autre ? {} : { reg }) }); store.set('tourDone', 1);
      A.drawFavs(); bienvenue(); aller(); dessine(); if (autre) K.ouvre('avion');
    },
    async aller(f) {
      const dep = f.dep.value.trim().toUpperCase(), arr = f.arr.value.trim().toUpperCase(), err = z('aller').querySelector('.h-err'), go = z('aller').querySelector('.h-go');
      err.textContent = !A.aptByIcao[dep] ? 'Départ inconnu : écris le nom de la ville, puis choisis dans la liste.' : !arr ? 'Écris où tu vas.' : !A.aptByIcao[arr] ? 'Arrivée inconnue : écris le nom de la ville, puis choisis dans la liste.' : ''; if (err.textContent) return;
      go.disabled = true; go.textContent = 'Un instant…';
      try {   // nouveau trajet : rien de l'ancien ne reste (escales, points, dégagement, altitudes par branche)
        await window.AWW_loadPrep(); const b = forme(); store.set('prep2.form', { ...b, dep, arr, stages: '', wps: '', alt: '', legft: '', exit: 'auto', entry: 'auto', rt: false, local: false });
        $('#btn-prep').click(); if (await attend(() => $('.p-barre') && $('.pf-days'))) $(`.pf-days [data-day="${jour}"]`).click();
      } catch (e) { err.textContent = 'La préparation n\'a pas pu se charger. Vérifie le réseau, puis réessaie.'; } finally { go.disabled = false; go.textContent = 'Préparer ce vol'; }
    },
  };
  S.addEventListener('click', (e) => { const b = e.target.closest('[data-a]'); if (b) ACTES[b.dataset.a](b); });
  S.addEventListener('submit', (e) => { e.preventDefault(); SAISIES[e.target.dataset.f](e.target); });
  $('#aww-nav').addEventListener('click', (e) => { const b = e.target.closest('[data-rub]'); if (!b) return; fiche = false; if (b.dataset.rub !== 'accueil' && !S.hidden) montre(false); }, true);
  new MutationObserver(() => {
    const ouvert = !$('#detail').hidden;
    if (ouvert && !S.hidden) { montre(false); if ($('#aww-nav [aria-current]')?.dataset.rub === 'accueil') marque('carte'); } else if (!ouvert && fiche) { fiche = false; window.AWW_accueil(); }
  }).observe($('#detail'), { attributes: true, attributeFilter: ['hidden'] });
  const vivant = () => { if (!S.hidden) dessine(); };
  document.addEventListener('aww-etat', vivant); setInterval(vivant, 5000);
  $('#aww-nav').after(S);

  let fait = false;
  window.AWW_accueil = async () => {
    if (!$('#detail').hidden) { fiche = false; $('#detail-close').click(); }   // le résultat ou le formulaire est gardé : « Mon vol » y ramène
    montre(true); setTimeout(() => { if (!S.hidden) marque('accueil'); });
    await Promise.all([K.style('redesign/moi.css'), K.villes ? 0 : K.lire('script', 'src', 'redesign/villes.js')]);
    if (!fait) { aller(); fait = true; } bienvenue(); dessine(); if (!S.contains(document.activeElement)) S.scrollTop = 0;
    if (store.get('rdv', null)) K.ouvre('rdv', { discret: true }).then((x) => { ciel = x || null; dessine(); });
    if (!store.get('tourDone', 0) && !window.AIRCRAFT) window.AWW_loadPrep().then(() => { const i = z('bienvenue').querySelector('[name="ad"]'), v = i && i.value; bienvenue(); const j = z('bienvenue').querySelector('[name="ad"]'); if (j && v) j.value = v; }, () => {});   // liste des avions
  };
})();
