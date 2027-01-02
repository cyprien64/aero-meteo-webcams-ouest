/* Écran Moi du nouveau graphisme (refonte #80, arborescence 4). Lu au premier appui sur « Moi » (shell.js), seulement en redesign.
   Il regroupe ce qui existe déjà sur l'appareil : préparations, profil, minimums, avions, carnet, sauvegarde, thème. Mêmes clés de stockage que la fiche et le formulaire, aucun calcul de vol.
   Une valeur absente est écrite « non indiquée » ou « non vérifiée », jamais remplacée par une valeur supposée. */
(function () {
  const A = window.AWW, K = window.AWW_kit; if (!A || !K) return;
  const { ico, el } = K, { esc, store } = A, $ = (s) => document.querySelector(s), JOUR = 864e5;
  const mac = matchMedia('(min-width: 1001px)'), tab = matchMedia('(min-width: 701px)');
  const fr = (iso) => iso.split('-').reverse().join('/'), estDate = (d) => /^\d{4}-\d{2}-\d{2}$/.test(d || ''), auj = () => new Date(Date.now() - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 10);

  // validité (licence, médical) : mêmes limites que les alertes de la préparation, comptées à aujourd'hui ; [état, texte]
  function validite(d, now = Date.now()) {
    if (!estDate(d)) return ['', 'non indiquée'];
    const reste = Date.parse(d + 'T23:59:59Z') - now;
    return reste < 0 ? ['panne', `expirée depuis le ${fr(d)}`] : reste < 30 * JOUR ? ['verifier', `jusqu'au ${fr(d)}, à renouveler`] : ['', `jusqu'au ${fr(d)}`];
  }
  console.assert((() => { const T = Date.UTC(2026, 11, 24, 12), f = (d) => validite(d, T).join('|'); return f('2026-12-23') === 'panne|expirée depuis le 23/12/2026' && f('2026-12-24').startsWith('verifier|') && f('2027-06-30') === '|jusqu\'au 30/06/2027' && f('') === '|non indiquée' && f('<b>') === '|non indiquée'; })(), 'validite : date passée, proche, bonne, absente');
  // atterrissages des 90 derniers jours d'après le carnet de l'appareil (même règle que l'alerte « Expérience récente »)
  function recence(log, now = Date.now()) {
    if (!log.length) return ['verifier', 'non vérifiée : carnet vide sur cet appareil'];
    const n = log.filter((e) => now - Date.parse(e.d) <= 90 * JOUR && Date.parse(e.d) <= now).reduce((s, e) => s + (+e.n || 0), 0);
    return [n < 3 ? 'verifier' : '', `${n} atterrissage${n > 1 ? 's' : ''} dans les 90 derniers jours${n < 3 ? ' (3 décollages, approches et atterrissages requis pour emporter des passagers, sur un avion du même type ou de la même classe)' : ''}`];
  }
  console.assert((() => { const T = Date.UTC(2026, 11, 24, 12), f = (l) => recence(l, T).join('|'); return f([]).startsWith('verifier|non vérifiée') && f([{ d: '2026-12-01', n: 3 }]) === '|3 atterrissages dans les 90 derniers jours' && /^verifier\|0 att/.test(f([{ d: '2026-08-01', n: 5 }, { d: '2027-01-01', n: 5 }])); })(), 'recence : carnet vide, assez, trop ancien ou futur');

  // rappel de sauvegarde : jamais faite, ou plus de 30 jours ; '' : rien à dire
  const aSauver = (t, now = Date.now()) => (!t ? 'Aucune sauvegarde sur cet appareil' : now - t > 30 * JOUR ? `Dernière sauvegarde il y a ${Math.floor((now - t) / JOUR)} jours` : '');
  console.assert(/^Aucune/.test(aSauver(0)) && aSauver(1, 30 * JOUR) === '' && /31 jours/.test(aSauver(1, 31 * JOUR + 1)), 'aSauver : jamais, récente, ancienne');

  const prep = (k, d) => store.get('prep2.' + k, d), pilotes = () => prep('pilots', {}), forme = () => prep('form', {});
  let nom = null, edite = '', avion = '', panne = '';
  const moi = () => { const P = pilotes(), f = forme().pil; if (nom == null || (nom && !Object.hasOwn(P, nom))) nom = Object.hasOwn(P, f || '') ? f : Object.keys(P)[0] || ''; const p = P[nom]; return p && typeof p === 'object' ? p : {}; };
  const carnet = () => { const l = moi().log; return (Array.isArray(l) ? l : []).filter((e) => e && estDate(e.d)).sort((a, b) => b.d.localeCompare(a.d)); };
  const histoire = () => prep('hist', []).filter((e) => e && e.id && e.form && Number.isFinite(Date.parse(e.dep)));

  const bt = (a, t, x = '') => `<button type="button" class="i-btn" data-a="${a}" ${x}>${t}</button>`;
  const val = ([etat, t]) => (etat ? `<b data-etat="${etat}">${ico(etat)} ${esc(t)}</b>` : `<b>${esc(t)}</b>`);
  const lg = (l, v) => `<div class="i-lg"><small>${l}</small>${Array.isArray(v) ? val(v) : `<b>${esc(v)}</b>`}</div>`;
  const champ = (l, x) => `<label><span>${l}</span><input ${x}></label>`;
  const fin = '<div class="i-actes"><button type="submit" class="i-btn i-pri">Enregistrer</button><button type="button" class="i-btn" data-a="annuler">Annuler</button></div>';
  const quand = (d, o) => new Date(d).toLocaleString('fr-FR', { day: 'numeric', month: 'short', ...o });

  const MINS = [['ceil', 'Plafond', 'ft'], ['vis', 'Visibilité', 'km'], ['wind', 'Vent (rafales)', 'kt'], ['xw', 'Vent traversier (meilleure piste)', 'kt']];
  const vol = (e) => `<div class="i-vol"><b>${esc(e.title)}</b><small>${esc(e.reg)} · vol du ${quand(e.dep, { hour: '2-digit', minute: '2-digit' })}, préparé le ${quand(e.at)}</small><div class="i-actes">${bt('refaire', 'Refaire', `data-id="${esc(e.id)}"`)}${(e.files || []).map((n, j, l) => [n, j, l]).sort((x, y) => /\.pdf$/.test(y[0]) - /\.pdf$/.test(x[0])).map(([n, j, l]) => bt('fichier', (/\.pdf$/.test(n) ? 'PDF' : 'Excel') + (l.filter((x) => x.slice(-4) === n.slice(-4)).length > 1 ? ' ' + esc(n.split('_')[2] || '') : ''), `data-id="${esc(e.id)}" data-n="${j}"`)).join('')}${bt('oter', 'Supprimer', `data-id="${esc(e.id)}"`)}</div></div>`;
  const RANGS = {
    partir: ['Avant de partir', [['listes', 'Mes check-lists', 'les listes de ton avion, à cocher'], ['pret', 'Montagne : équipement et urgence', 'quoi emporter, quoi faire en cas de problème'], ['sol', 'Tester l\'appareil et la batterie', 'vérifier le GPS, le son et l\'écran avant de partir']]],
    souvenirs: ['Mes trajets et mes vols faits', [['bilan', 'Bilan du mois', 'tes vols, ce qui revient, un point à travailler'], ['modeles', 'Trajets habituels', 'refaire un vol que tu fais souvent'], ['vols', 'Vols suivis par GPS', 'heures, trace et photos de tes derniers vols'], ['atterr', 'Mes atterrissages', 'pente, axe et vitesse de tes finales, course contre ton fantôme'], ['allure', 'Mon avion en vrai', 'sa vraie vitesse et le vent rencontré, d\'après tes vols'], ['parti', 'Et si j\'étais parti ?', 'tes vols annulés, comparés au temps qu\'il a vraiment fait'], ['terrains', 'Terrains visités', 'la carte des terrains où tu t\'es posé'], ['rex', 'Retours d\'expérience', 'ce que tu as appris, terrain par terrain']]],
    prevenir: ['Me prévenir', [['prevenir', 'Mes alertes', 'quand c\'est volable, et ce qui change sur un vol prévu']]],
    autres: ['Avec d\'autres pilotes', [['groupe', 'Mon groupe', 'partager tes vols avec des pilotes que tu choisis'], ['sortie', 'Sortie à plusieurs', 'organiser un vol à plusieurs avions'], ['relecture', 'Relectures', 'faire relire ta préparation par un instructeur'], ['club', 'Écran du club', 'la météo en grand, pour une salle'], ['gene', 'Remarques sur le site', 'dire ce qui t\'a gêné, lire celles du groupe']]],
    siri: ['iPhone et iPad', [['widget', 'Widget météo', 'le temps de ton terrain sur l\'écran d\'accueil'], ['siri', 'Dis Siri', 'ouvrir le site à la voix']]] };
  const rangs = ([t, L]) => `<h3>${t}</h3>${L.map(([id, n, d]) => `<button type="button" class="h-rang" data-a="ouvre" data-id="${id}"><span><b>${n}</b><small>${d}</small></span><i aria-hidden="true">›</i></button>`).join('')}`;
  // quatre onglets, chacun avec ses cartes
  const ONGLETS = { profil: 'Profil et avions', vols: 'Mes vols', alertes: 'Alertes et partage', reglages: 'Réglages' };
  let onglet = 'profil', flotte = false;
  const CARTES = {
    alerte() {
      const m = aSauver(+store.get('lastBackup', 0) || 0); if (!m) return '';
      return `<div class="i-al">${ico('verifier')}<h3>${m}</h3></div><p>Gardé seulement sur cet appareil. Safari l'efface après 7 jours sans visite, sauf si le site est ajouté à l'écran d'accueil.</p>${bt('sauver', 'Sauvegarder mes données').replace('i-btn', 'i-btn i-pri')}`;
    },
    ...Object.fromEntries(Object.entries(RANGS).map(([k, r]) => [k, () => rangs(r)])),
    vols() {
      const H = histoire(), n = 3;
      return `<h3>Mes préparations</h3>${H.length ? H.slice(0, n).map(vol).join('') : '<p>Aucune préparation enregistrée : la liste se remplit à chaque briefing PDF ou log Excel.</p>'}${H.length > n ? `<details><summary>Les ${H.length - n} autres</summary>${H.slice(n).map(vol).join('')}</details>` : ''}<p class="i-note">Le site garde les 25 dernières préparations, sur cet appareil.</p>`;
    },
    profil() {
      const p = moi(), N = Object.keys(pilotes());
      if (edite === 'profil') return `<h3>Mon profil pilote</h3><form data-f="profil">${champ('Nom', `name="nom" value="${esc(nom)}" required maxlength="60" autocomplete="off"`)}${champ('Licence / prorogation SEP valable jusqu\'au', `name="lic" type="date" value="${estDate(p.lic) ? p.lic : ''}"`)}${champ('Certificat médical valable jusqu\'au', `name="med" type="date" value="${estDate(p.med) ? p.med : ''}"`)}<label class="i-case"><input name="nuit" type="checkbox" ${p.nuit ? 'checked' : ''}><span>Qualification vol de nuit</span></label><label class="i-case"><input name="ir" type="checkbox" ${p.ir ? 'checked' : ''}><span>Qualification IR (vol aux instruments)</span></label><label class="i-case"><input name="mont" type="checkbox" ${p.mont ? 'checked' : ''}><span>Qualification montagne</span></label>${champ('Terrains de montagne autorisés (codes : altiport, autorisation de site…)', `name="altip" value="${esc(p.altip || '')}" maxlength="60" autocomplete="off" autocapitalize="characters"`)}${champ('Dernier vol en montagne', `name="montD" type="date" value="${estDate(p.montD) ? p.montD : ''}"`)}${fin}</form><p class="i-note">Gardé sur cet appareil, jamais dans un lien partagé.</p>`;
      if (!N.length) return `<h3>Mon profil pilote</h3><p>Ta licence, ton certificat médical, tes qualifications : le site te prévient avant qu'ils expirent.</p>${bt('profil', 'Remplir mon profil').replace('i-btn', 'i-btn i-pri')}`;   // rien de saisi : pas de liste de « non indiqué »
      return `<h3>Mon profil pilote</h3>${N.length > 1 ? `<div class="i-puces" role="group" aria-label="Profil affiché">${N.map((x) => `<button type="button" data-a="pilote" data-id="${esc(x)}" aria-pressed="${x === nom}">${esc(x)}</button>`).join('')}</div>` : ''}${lg('Nom', nom || 'non indiqué')}${lg('Licence / prorogation SEP', validite(p.lic))}${lg('Certificat médical', validite(p.med))}${lg('Vol de nuit', p.nuit ? 'qualification indiquée' : 'non indiqué')}${lg('Expérience récente', recence(carnet()))}${p.nuit ? lg('Expérience de nuit', p.ir ? 'non exigée (IR indiquée)' : deNuit(A.nuit90(carnet(), Date.now()))) : ''}${lg('Montagne', p.mont ? 'qualification indiquée' : p.altip ? `accès autorisé : ${p.altip}` : 'non indiqué')}${lg('Dernier vol en montagne', estDate(p.montD) ? new Date(`${p.montD}T12:00`).toLocaleDateString('fr-FR') : 'non indiqué')}${bt('profil', 'Modifier mon profil')}`;
    },
    mins() {
      const m = store.get('minima', {}), v = (k) => (m[k] === '' || m[k] == null ? '' : m[k]);
      if (edite === 'mins') return `<h3>Mes minimums</h3><form data-f="mins">${MINS.map(([k, l, u]) => champ(`${l} (${u})`, `name="${k}" type="number" min="0" step="${k === 'vis' ? 'any' : 1}" inputmode="decimal" value="${esc(v(k))}"`)).join('')}${fin}</form><p class="i-note">Vide = pas de limite.</p>`;
      return `<h3>Mes minimums</h3>${MINS.map(([k, l, u]) => lg(l, v(k) === '' ? 'non réglé' : `${(+v(k)).toLocaleString('fr-FR')} ${u}`)).join('')}<p class="i-note">Tes limites à toi. Comparées au METAR de tes terrains ; sans METAR : « minimums non vérifiés ».</p>${bt('mins', 'Changer mes minimums')}`;
    },
    avions() {
      const F = window.AIRCRAFT, Ty = window.AIRCRAFT_TYPES;
      if (!F || !Ty) return `<h3>Mes avions</h3><p>${panne ? `${ico('verifier')} ${esc(panne)}` : 'Chargement…'}</p>${panne ? bt('recharger', 'Recharger la page') : ''}`;
      const util = forme().reg, a = F.find((x) => x.reg === (avion || util)) || F[0], T = Ty[a.type], r = T.regimes[T.defaultRegime] || T.regimes[0], perso = Object.keys(prep('arms.' + a.reg, {})).length, vw = (T.speeds || {})['Vw 90° max'], tiens = new Set([util, a.reg, ...histoire().map((e) => e.reg)]), G = flotte ? F : F.filter((x) => x.perso || tiens.has(x.reg));   // d'abord les avions que le pilote utilise
      return `<h3>Mes avions</h3><div class="i-puces" role="group" aria-label="Avion affiché">${G.map((x) => `<button type="button" data-a="avion" data-id="${esc(x.reg)}" aria-pressed="${x === a}">${esc(x.reg)}</button>`).join('')}${G.length < F.length ? `<button type="button" data-a="flotte">Autres avions du club (${F.length - G.length})</button>` : ''}</div><p class="i-type"><b>${esc(T.label)}</b>${a.reg === util ? ' · dernier utilisé' : ''}</p>${lg('Masse maximale', `${T.mtow} kg`)}${lg('Masse à vide', a.empty ? `${a.empty} kg${a.perso ? '' : ', à vérifier avec la pesée'}` : 'inconnue')}${lg('Réservoir', T.fuel.tanks.map((t) => `${t.cap} L`).join(' + '))}${lg(esc(r.name), `${r.tas} kt · ${String(r.ff).replace('.', ',')} L/h`)}${lg('Vent traversier démontré', vw ? `${vw} kt (manuel de vol, information)` : 'non renseigné')}${lg('Bras de levier et enveloppe', a.perso ? (a.arm == null || !T.envelope ? ['verifier', 'à compléter'] : 'saisis sur cet appareil') : perso ? 'saisis sur cet appareil' : a.arm == null || !T.arms.pilot ? ['verifier', 'inconnus : à saisir'] : 'valeurs du site')}${a.perso ? bt('ouvre', 'Modifier cet avion', `data-id="avion" data-reg="${esc(a.reg)}"`) : a.reg === (util || F[0].reg) ? bt('pesee', 'Masse et bras de levier') : ''}${bt('ouvre', 'Ajouter mon avion', 'data-id="avion"')}<p class="i-note">Le manuel de vol et la dernière pesée font foi. ${a.reg === (util || F[0].reg) ? '' : 'Pour changer les bras de levier de cet avion, choisis-le dans Préparer.'}</p>`;
    },
    carnet() {
      const L = carnet(), c = $('#btn-carnet'), n = 3, ligne = (e, i) => `<div class="i-lg i-saut"><span>${fr(e.d)} · ${+e.n || 0} att.${e.nu ? ` dont ${+e.nu} de nuit` : ''}${e.i ? ' · instructeur' : ''}${e.reg ? ' · ' + esc(e.reg) : ''}${e.r ? ' · ' + esc(e.r) : ''}</span><button type="button" class="i-croix" data-a="saut" data-n="${i}" aria-label="Retirer le vol du ${fr(e.d)}">✕</button></div>`;
      const form = `<form data-f="carnet">${champ('Date du vol', `name="d" type="date" required max="${auj()}" value="${auj()}"`)}${champ('Atterrissages', 'name="n" type="number" min="1" max="20" value="1" required')}${champ('Dont de nuit (décollage aussi)', 'name="nu" type="number" min="0" max="20" value="0" required')}<label class="i-case"><input name="i" type="checkbox"><span>avec instructeur</span></label>${fin}</form>`;
      return `<h3>Mon carnet</h3><p><b>Carnet récent</b>, sur cet appareil${nom ? ` (${esc(nom)})` : ''}${L.length ? '' : ' : aucun vol pour l\'instant.'}</p>${L.slice(0, n).map(ligne).join('')}${L.length > n ? `<details><summary>Les ${L.length - n} autres</summary>${L.slice(n).map((e, i) => ligne(e, i + n)).join('')}</details>` : ''}${edite === 'carnet' ? form : bt('carnet', 'Ajouter un vol')}
        <p class="i-suite"><b>Carnet en ligne</b> : réservé aux pilotes invités, séparé du carnet récent.</p>${c && !c.hidden ? bt('enligne', 'Ouvrir le carnet en ligne') : '<p class="i-note">Pas activé sur cette version du site.</p>'}`;
    },
    donnees() {
      const t = +store.get('lastBackup', 0) || 0;
      return `<h3>Mes données</h3>${lg('Dernière sauvegarde', t ? new Date(t).toLocaleDateString('fr-FR') : ['verifier', 'aucune sur cet appareil'])}<div class="i-actes">${bt('sauver', 'Sauvegarder')}${bt('restaurer', 'Restaurer')}${bt('ouvre', 'Mes appareils', 'data-id="liaison"')}</div><div class="i-inst">${window.AWW_installer ? window.AWW_installer.html() : ''}</div>`;
    },
    reglages() {
      const t = window.AWW_theme.choix();
      return `<h3>Réglages</h3><div class="i-seg" role="group" aria-label="Thème">${[['light', 'Clair'], ['dark', 'Sombre'], ['', 'Auto']].map(([k, l]) => `<button type="button" data-a="theme" data-id="${k}" aria-pressed="${t === k}">${l}</button>`).join('')}</div><p class="i-note">« Auto » suit le réglage de l'appareil.</p><p class="i-suite">Écran au démarrage</p><div class="i-seg" role="group" aria-label="Écran au démarrage">${[['', 'Accueil'], ['carte', 'Carte']].map(([k, l]) => `<button type="button" data-a="debut" data-id="${k}" aria-pressed="${store.get('debut', '') === k}">${l}</button>`).join('')}</div><p class="i-suite">Explications</p><div class="i-seg" role="group" aria-label="Explications">${[['', 'Je débute'], ['court', 'J\'ai l\'habitude']].map(([k, l]) => `<button type="button" data-a="aide" data-id="${k}" aria-pressed="${store.get('aide', '') === k}">${l}</button>`).join('')}</div><p class="i-note">« J'ai l'habitude » enlève les conseils et les mots soulignés. Les alertes restent toutes les mêmes.</p>`;
    },
  };
  const COLS = () => {
    const rien = !Object.keys(pilotes()).length && !histoire().length;   // rien à perdre encore : le profil d'abord
    return { profil: rien ? [['profil', 'alerte', 'mins'], ['avions', 'partir']] : [['alerte', 'profil', 'mins'], ['avions', 'partir']], vols: [['vols'], ['souvenirs', 'carnet']], alertes: [['prevenir'], ['autres']], reglages: [['donnees'], ['reglages', 'siri']] }[onglet];
  };

  const S = el('section', 'aww-ciel'); S.id = 'aww-moi'; S.dataset.ciel = 'neutre'; S.hidden = true; S.setAttribute('aria-label', 'Moi');
  S.innerHTML = '<h2>Moi</h2><div class="i-onglets" role="group" aria-label="Parties de Moi"></div><div id="i-corps"></div>'; const corps = S.querySelector('#i-corps'), barre = S.querySelector('.i-onglets');
  function dessine(cible) {
    moi(); const ouverts = [...corps.querySelectorAll('details[open]')].map((d) => d.closest('[data-c]').dataset.c), y = S.scrollTop;
    const echu = [moi().lic, moi().med].some((d) => validite(d)[0]);   // licence ou certificat à renouveler : signalé depuis tous les onglets
    barre.innerHTML = Object.entries(ONGLETS).map(([k, t]) => `<button type="button" data-a="onglet" data-id="${k}" aria-pressed="${k === onglet}">${k === 'profil' && echu ? `${ico('verifier')}<span class="aww-sr">à vérifier : </span>` : ''}${t}</button>`).join('');
    corps.innerHTML = COLS().map((c) => `<div class="i-col">${c.map((k) => { const h = CARTES[k](); return h && `<section class="i-carte" data-c="${k}">${h}</section>`; }).join('')}</div>`).join('');
    ouverts.forEach((k) => { const d = corps.querySelector(`[data-c="${k}"] details`); if (d) d.open = true; });
    const inst = corps.querySelector('.i-inst'); if (inst && window.AWW_installer) window.AWW_installer.relie(inst);
    S.scrollTop = y; const f = cible && S.querySelector(cible); if (f) f.focus({ preventScroll: cible[0] !== '#' });
  }
  const deNuit = (n) => (n ? `${n} atterrissage${n > 1 ? 's' : ''} de nuit dans les 90 derniers jours` : ['verifier', n === 0 ? 'aucun atterrissage de nuit dans les 90 derniers jours (1 requis pour emporter des passagers de nuit)' : 'atterrissages de nuit non notés au carnet']);
  const marque = (r) => document.querySelectorAll('#aww-nav [data-rub]').forEach((x) => (x.dataset.rub === r ? x.setAttribute('aria-current', 'page') : x.removeAttribute('aria-current')));
  const montre = (on) => { S.hidden = !on; document.body.classList.toggle('aww-moi', on); ['#map', '#panel'].forEach((s) => { const x = $(s); if (x) x.inert = on; }); };   // l'écran couvre la carte : elle sort du parcours au clavier
  const lireSaisie = (f) => Object.fromEntries([...f.elements].filter((x) => x.name).map((x) => [x.name, x.type === 'checkbox' ? x.checked : x.value.trim()]));
  const ecrit = (P) => store.set('prep2.pilots', P);

  const garde = {
    profil(v) {
      const P = pilotes(); if (v.nom !== nom && Object.hasOwn(P, v.nom)) { alert('Un profil porte déjà ce nom sur cet appareil : choisis-le dans la liste.'); return false; }
      const p = { ...moi(), lic: v.lic, med: v.med, nuit: v.nuit, ir: v.ir, mont: v.mont, altip: v.altip.toUpperCase(), montD: v.montD }, ancien = nom; if (ancien && ancien !== v.nom) delete P[ancien];
      P[v.nom] = p; ecrit(P); nom = v.nom;
      const f = forme(); if (!f.pil || f.pil === ancien) store.set('prep2.form', { ...f, pil: nom });   // « Préparer » reprend ce nom
      const i = $('#pf-pil'); if (i && (!i.value.trim() || i.value.trim() === ancien)) { i.value = nom; $('#pf-lic').value = v.lic; $('#pf-med').value = v.med; $('#pf-nuit').checked = v.nuit; }   // formulaire resté ouvert : sinon il réécrirait les anciennes dates
      return true;
    },
    mins(v) { store.set('minima', { ...store.get('minima', {}), ...Object.fromEntries(MINS.map(([k]) => [k, v[k] === '' ? '' : Math.max(0, +v[k]) || 0])) }); A.drawFavs(); return true; },
    carnet(v) { if (!estDate(v.d) || v.d > auj()) { alert('La date du vol ne peut pas être dans le futur.'); return false; } if (+v.nu > (+v.n || 1)) { alert('Plus d\'atterrissages de nuit que d\'atterrissages en tout.'); return false; } window.AWW_PILOTE.addLog(nom, { d: v.d, n: +v.n || 1, nu: +v.nu || 0, i: v.i }); return true; },
  };
  const vol1 = (d) => histoire().find((e) => String(e.id) === d.id);
  const ACTES = {
    sauver() { window.AWW_backup(); dessine(); }, restaurer() { window.AWW_restore(); }, recharger() { location.reload(); }, ouvre(d) { K.ouvre(d.id, d.id === 'terrains' ? carnet() : d.reg); },
    refaire(d) { const e = vol1(d); if (e) { window.AWW_PILOTE.redo(e); marque('preparer'); } },
    fichier(d) { const e = vol1(d); if (e) window.AWW_PILOTE.histFile(e.id, e.files[+d.n]); },
    async oter(d) { const e = vol1(d); if (!e || !(await window.AWW_confirm(`Supprimer « ${e.title} » du ${quand(e.dep)} et ses fichiers ?`))) return; await window.AWW_PILOTE.histDel(e); dessine(); },
    onglet(d) { onglet = d.id; edite = ''; dessine(`[data-a="onglet"][data-id="${d.id}"]`); S.scrollTop = 0; }, flotte() { flotte = true; dessine('[data-a="avion"][aria-pressed="true"]'); },
    pilote(d) { nom = d.id; edite = ''; dessine(`[data-a="pilote"][aria-pressed="true"]`); },
    avion(d) { avion = d.id; dessine(`[data-a="avion"][aria-pressed="true"]`); },
    pesee() {   // la case « Masse à vide, bras de levier » du formulaire, celui en cours s'il y en a un
      if (!(window.AWW_reprendre && window.AWW_reprendre())) $('#btn-prep').click();
      marque('preparer'); const s = $('.steps [data-step="2"]'), b = $('#pf-arms-box'); if (s) s.click(); if (b) { b.open = true; b.scrollIntoView({ block: 'center' }); }
    },
    async saut(d) { const e = carnet()[+d.n]; if (!e || !(await window.AWW_confirm(`Retirer le vol du ${fr(e.d)} du carnet récent ?`))) return; const P = pilotes(), k = JSON.stringify(e), l = P[nom].log, i = l.findIndex((x) => JSON.stringify(x) === k); if (i >= 0) { l.splice(i, 1); ecrit(P); } dessine(); },
    carnet() { if (!nom) { alert('Remplis d\'abord ton nom dans « Mon profil pilote ».'); onglet = 'profil'; edite = 'profil'; dessine('[data-f] input'); return; } edite = 'carnet'; dessine('[data-f] input'); },
    enligne() { $('#btn-carnet').click(); },
    aide(d) { store.set('aide', d.id); document.documentElement.dataset.aide = d.id; dessine(`[data-a="aide"][data-id="${d.id}"]`); },
    debut(d) { store.set('debut', d.id); dessine(`[data-a="debut"][data-id="${d.id}"]`); },
    theme(d) { window.AWW_theme.set(d.id); dessine(`[data-a="theme"][data-id="${d.id}"]`); },
    profil() { edite = 'profil'; dessine('[data-f] input'); }, mins() { edite = 'mins'; dessine('[data-f] input'); },
    annuler() { const k = edite; edite = ''; dessine(`[data-a="${k}"]`); },
  };
  const DEMANDE = /^(refaire|fichier|oter|pesee|carnet)$/;   // actes qui ont besoin de la préparation (prepavol.js)
  S.addEventListener('click', (e) => {
    const b = e.target.closest('[data-a]'); if (!b) return; const a = b.dataset.a;
    if (DEMANDE.test(a) && !window.AWW_PILOTE) { alert(panne || 'Encore un instant : la préparation de vol se charge.'); return; }
    ACTES[a](b.dataset);
  });
  S.addEventListener('submit', (e) => { e.preventDefault(); const k = e.target.dataset.f; if (garde[k](lireSaisie(e.target))) { edite = ''; dessine(`[data-a="${k}"]`); } });
  document.addEventListener('aww-avions', (e) => { avion = e.detail; if (!S.hidden && !edite) dessine(); });
  [mac, tab].forEach((m) => m.addEventListener('change', () => { if (!S.hidden && !edite) dessine(); }));
  $('#aww-nav').addEventListener('click', (e) => { const b = e.target.closest('[data-rub]'); if (b && b.dataset.rub !== 'moi' && !S.hidden) montre(false); }, true);
  if (typeof MutationObserver !== 'undefined') new MutationObserver(() => { if (!$('#detail').hidden && !S.hidden) { montre(false); if ($('#aww-nav [aria-current]')?.dataset.rub === 'moi') marque('carte'); } }).observe($('#detail'), { attributes: true, attributeFilter: ['hidden'] });
  $('#aww-nav').after(S);

  window.AWW_moi = () => {
    if (!$('#detail').hidden) $('#detail-close').click();   // le résultat ou le formulaire en cours est gardé : « Préparer » y ramène
    const c = window.AWW_cible; window.AWW_cible = ''; edite = ''; if (ONGLETS[c]) onglet = c; montre(true); try { dessine(); } catch (e) { montre(false); throw e; } setTimeout(() => { if (!S.hidden) marque('moi'); });
    if (!window.AWW_PILOTE) window.AWW_loadPrep().then(() => { panne = ''; }, (e) => { panne = /nouvelle version/.test(e.message) ? 'Nouvelle version du site : recharge la page.' : 'Avions et préparations non chargés (réseau ?).'; }).then(() => { if (!S.hidden && !edite) dessine(); });
  };
})();
