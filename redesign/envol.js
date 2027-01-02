/* Mode en vol du nouveau graphisme (refonte #80). Lu au premier appui sur « En vol » (shell.js) ou repris après un rechargement en vol.
   Ici : le GPS, l'écran, le son et ce qui est gardé sur l'appareil (aww.envol). Les calculs sont dans prep-envol.js (AWW.prep.envol).
   Aide de secours : une valeur inconnue ou ancienne est écrite comme telle, jamais complétée. */
(function () {
  const A = window.AWW, K = window.AWW_kit, { el } = K, map = A.map, esc = A.esc, H6 = 6 * 36e5;
  const VIDE = { on: false, t: 0, route: null, k: null, t0: {}, jauge: null, muet: false, vu: {}, cop: null, fix: null, essence: null, mont: [], o2: null, et: null, pres: null, pose: 0, ciel: null, si: null, siDit: null };   // si, siDit : phrases « si… alors » déjà répondues, déjà lues ; et : dernière étape permise ; pres : étape dont l'arrivée a été approchée en vol ; pose : dernier arrêt au bout d'une étape ; ciel : nuit (true) ou jour (false) pour lequel l'affichage a déjà été choisi
  let S = { ...VIDE }, PV = null, X = null, C = null, R = [], legs = [], E = null, manque = '', incomplet = '', lu = false, source = [], box = null, veille = null, gps = null, minuteur = 0, ref = null, hist = [], suivi = true, feuille = '', litres = 0, garde = 0, gardeT = 0, relance = 0, refus = false, flou = 0, ctx = null;
  let avion = null, trace = null, ligne = null, contour = null, vue = null;
  let sim = null, TR = [], suiv = null;   // sim : vol à blanc (redesign/blanc.js), ses positions et son heure remplacent celles de l'appareil, rien n'est gardé ; TR : trace du vol ; suiv : suivi par un proche
  let grp = null, ageTxt = null, avions = null, avionsK = '', anneaux = null, planeK = '', arme = 0, tra = null;   // grp : partage de position avec « Mon groupe » (redesign/groupe.js), s'il est coché ; avions : ceux des autres, sur la carte ; tra : avions reçus en ADS-B et FLARM (redesign/trafic.js)
  // X : voix (redesign/voix.js), null si le fichier manque
  let bat = null, batM = 0, pct = 50;   // bat : { c : charge donnée par le navigateur ou null, lv, txt } ; pct : charge en cours de saisie
  const H = () => (sim ? sim.now() : Date.now());
  const $ = (s) => box.querySelector(s), fini = Number.isFinite, mmss = (ms) => { const s = Math.max(0, Math.round(ms / 1000)); return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`; };
  const sauve = (fort) => { if (sim) return; const n = H(); if (!fort && n - garde < 5000) return; garde = n; S.t = n; A.store.set('envol', S); if (fort || n - gardeT > 3e4) { gardeT = n; A.store.set('envolTrace', TR); } };
  const IC = { mont: 'M2 20 9 7l4 7 3-5 6 11z', terrains: 'M3 20h18M12 3v11m-5-4 5 5 5-5', essence: 'M5 21V4h9v17M3 21h13M14 9h3l2 2v7a1.5 1.5 0 0 0 3 0v-8l-3-3M8 8h3', son: 'M4 9v6h4l5 4V5L8 9zM16 9a4 4 0 0 1 0 6M18.5 6.5a8 8 0 0 1 0 11', muet: 'M4 9v6h4l5 4V5L8 9zM17 9.5l5 5m0-5-5 5', voix: 'M4 4h16v12h-9l-5 4v-4H4zM8 8.5h8M8 12h5', quitter: 'M6 6l12 12M18 6 6 18', nuit: 'M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5z' };
  const svg = (k) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${IC[k]}"/></svg>`;

  // ---------- affichage de nuit : tout en rouge (envol.css, body.aww-rouge), thème sombre dessous pour le fond de carte ; le thème enregistré ne change pas
  const racine = document.documentElement, rouge = () => document.body.classList.contains('aww-rouge');
  let barre = '', attente = false, voile = null;   // voile : noir à 70 % entre le fond de carte et les tracés ; barre : couleur de la barre du navigateur avant le rouge ; attente : la fenêtre d'après le vol arrive
  const theme = (t) => { if (racine.dataset.theme !== t) { racine.dataset.theme = t; document.dispatchEvent(new Event('aww-theme')); } };
  function rougit(on) {
    if (on === rouge()) return;
    const m = document.querySelector('meta[name="theme-color"]'); if (m) { if (on) barre = m.content; m.content = on ? '#000000' : barre; }
    document.body.classList.toggle('aww-rouge', on);
    if (on) { if (!map.getPane('voile')) { const z = map.createPane('voile').style; z.zIndex = 397; z.pointerEvents = 'none'; } voile = A.L.rectangle([[-85, -180], [85, 180]], { pane: 'voile', renderer: A.L.svg({ pane: 'voile', padding: 1 }), stroke: false, fillColor: '#000', fillOpacity: .7, interactive: false }).addTo(map); } else if (voile) { map.removeLayer(voile); voile = null; }
    theme(on ? 'dark' : window.AWW_theme.choix() || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'));
  }
  document.addEventListener('aww-theme', () => { if (rouge()) theme('dark'); });   // l'appareil passe en clair ou en sombre pendant le vol
  const libere = () => { if (!box && !attente && !document.querySelector('.p-cadre')) rougit(false); };   // le rouge reste jusqu'à la fermeture du bilan d'après vol
  new MutationObserver(libere).observe(document.body, { childList: true });
  const ciel = () => { const c = map.getCenter(), n = PV.nightAt(H(), ...(vue ? vue.p : [c.lat, c.lng])); return n ? n.dark : null; };
  const nuitTxt = () => { const b = box && $('[data-a="nuit"]'); if (b) b.setAttribute('aria-pressed', String(rouge())); };
  function choisitNuit(on) { S.ciel = ciel(); A.store.set('envolNuit', on); rougit(on); nuitTxt(); traits(); if (S.on) { sauve(true); affiche(); } }
  function traits() {   // en rouge, la route est pleine et la trace en tirets : la couleur ne les distingue plus
    const n = rouge(); if (trace) trace.setStyle({ color: n ? '#B0B0B0' : '#1F6FEB', dashArray: n ? '3 8' : null }); if (ligne) ligne.setStyle({ color: n ? '#FFFFFF' : '#C2188B' });
  }

  // ---------- son : débloqué par un toucher (Safari) ; « playback » : pour passer aussi quand l'iPhone est sur silencieux (Safari 17)
  function debloque() {
    try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; ctx = ctx || new (window.AudioContext || window.webkitAudioContext)(); return ctx.state === 'running' ? Promise.resolve() : ctx.resume(); } catch (e) { console.warn('son', e); return Promise.resolve(); }
  }
  function bip(notes) {
    if (S.muet || !ctx || ctx.state !== 'running') return;
    notes.forEach((f, i) => { const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime + i * .24; o.type = 'triangle'; o.frequency.value = f; g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(.9, t + .02); g.gain.exponentialRampToValueAtTime(.0001, t + .2); o.connect(g).connect(ctx.destination); o.start(t); o.stop(t + .22); });
    box.dataset.sons = +(box.dataset.sons || 0) + 1;
  }

  // ---------- voix : mêmes moments que le bip pour les dangers ; coupée avec le son
  const VOIX = { danger: ['Dangers', 'zones, carburant, GPS perdu'], suite: ['Copilote', 'annonce la suite : espace, point, descente, arrivée'], point: ['Points tournants', 'cap, altitude et fréquence suivants'], rappel: ['Toutes les 15 min', 'heure et carburant'] };
  const parle = (sorte, txt, sans) => { if (X && !S.muet && !S.urg) X.dit(sorte, txt, sans); };
  const voixEtat = () => (X ? X.etat() : 'La voix n\'a pas pu se charger : seul le bip sonne.');
  const voixTxt = () => { if (!box) return; box.querySelectorAll('.v-voix').forEach((e) => { e.textContent = voixEtat(); e.hidden = !e.textContent; }); if (X) box.querySelectorAll('[data-voix]').forEach((b) => { const on = X.regle()[b.dataset.voix]; b.setAttribute('aria-pressed', String(on)); b.querySelector('i').textContent = on ? 'Oui' : 'Non'; }); };
  const minutes = (m) => X.minutes(m);
  function ditEspaces(L, q) {   // les espaces nouveaux de cette sonnerie, deux au plus
    return L.slice(0, 2).map((x) => `${x.e.stop ? (x.e.etat === 'interdite' ? 'Zone interdite. ' : 'Zone active. ') : ''}${x.dedans ? `Tu es dans ${X.nom(x.e.nom)}` : `${X.nom(x.e.nom)} dans ${x.min < 1 ? 'moins d\'une minute' : minutes(Math.round(x.min))}`}. ${X.freq(x.e.freq)}.`).join(' ') + (L.length > 2 ? ` Et ${L.length - 2} autre${L.length > 3 ? 's' : ''}.` : '') + (q.alt == null ? ' Altitude inconnue.' : '') + (q.est ? ' Position estimée.' : '');
  }
  function ditPoint(q, v) {   // branche qui commence : valeurs de la préparation ; absentes : à vérifier, jamais inventées
    const l = legs[q.k], m = l.hm != null ? `Cap prévu ${X.cap(l.hm)}` : `Route ${v == null ? 'vraie ' : ''}${X.cap(l.tc - (v || 0))}, vent inconnu`;
    parle('point', `${X.nom(l.from)}${q.est ? ', position estimée' : ''}. Vers ${X.nom(l.to)}. ${m}. ${l.ft ? `Altitude ${l.ft} pieds` : 'Altitude à vérifier'}. ${l.fq ? `${X.nom(l.fq[0])}. ` : ''}${X.freq(l.fq && l.fq[1])}.`);
  }
  function copilote(q, D, l, r, now) {   // ce qui arrive, une phrase à la fois ; rien pendant les deux premières minutes de vol ni sur une position estimée
    if (!X || q.est || now - (S.t0[l ? l.et : 0] || now) < 12e4 || now - (S.copT || 0) < 2e4) return;
    const b = l && R[l.et], pres = l && PV.routeDist(q.p, [l.a, l.b]).d <= 3, a = b && A.aptByIcao[b.arr], t = b && b.legs.reduce((s, y) => s + y.dist, 0) - r.nmA;
    const x = X.suite({ D, l: pres ? l : null, n: legs[q.k + 1], r, tod: b && b.tod ? (b.tod - t) / q.gs * 60 : null, arr: b && { nom: a ? a.name : b.arr, freq: radio(vac(b.arr)) }, dits: S.cop = S.cop || {}, now });
    if (x) { S.cop[x.k] = S.copT = now; parle('suite', x.txt); }
  }
  function ditRappel(now, es) {
    const d = new Date(now), t0 = S.t0[es ? es.b.et : 0];
    parle('rappel', `Il est ${d.getUTCHours()} heures ${d.getUTCMinutes() || ''}, U T C.${t0 ? ` En vol depuis ${minutes((now - t0) / 6e4)}.` : ''} ${es ? `Carburant estimé ${Math.floor(es.la)} litres, ${es.avantRes >= 1 ? `${minutes(es.avantRes)} avant la réserve` : 'réserve atteinte'}. ${es.j ? `Jauges lues il y a ${minutes((now - es.j.t) / 6e4)}.` : 'Lis tes jauges.'}` : 'Carburant inconnu : lis tes jauges.'}`);
  }

  // ---------- montagne (prep-passage.js) : seulement si la préparation a trouvé du relief sur l'étape
  const RADIO = '123.065'; let O2 = { m: 0, al: [] };
  let montUne = null;   // alerte de relief ou d'oxygène affichée, pour « vu »
  function montagne(q) {
    const l = legs.length ? legs[q.k ?? 0] : null, b = l && R[l.et], M = b && b.mont; if (!M) return null;
    const r = PV.routeDist(q.p, [l.a, l.b]), x = b.legs.slice(0, b.legs.indexOf(l)).reduce((s, y) => s + y.dist, 0) + Math.min(l.dist, Math.max(0, r.along)), loin = r.d > 2 || (fini(q.trk) && Math.abs(((q.trk - l.tc + 540) % 360) - 180) > 100);
    const j = q.gs > 30 && !loin ? PV.passage.juge(M, x, q) : null, c = q.alt == null ? null : q.alt - Math.max(200, q.prec || 0);
    const cote = !loin && r.d > .5 ? r.d.toFixed(1).replace('.', ',') : '';   // calculs faits sur la route, pas sous l'avion
    return { M, b, x, loin, cote, j, al: j ? j.al.map((y) => ({ ...y, k: y.k + l.et, d: cote ? `${y.d} · calculé sur ta route, à ${cote} NM` : y.d })) : [], V: PV.passage.vallee(M, x, r.d, c, q.p) };
  }
  const milliers = (x) => Math.round(x).toLocaleString('fr-FR');
  function montLigne(m) {   // une ligne sous les espaces, dans les 15 minutes avant un passage
    if (!m || (!m.j && !m.loin)) return ''; if (m.loin) return '<span class="v-att">Montagne : hors de ta route, relief et demi-tour non surveillés</span>';
    const p = m.j.passage, ec = m.cote ? `<span class="v-att">Montagne : à ${m.cote} NM de ta route, relief et demi-tour calculés sur la route</span>` : ''; if (!p || p.dans > 15) return ec;
    return `${ec}<span>Relief ${milliers(p.ft)} ft dans ${Math.round(p.dans)} min : <b class="${p.lv === 2 ? 'v-att' : ''}">il faut ${milliers(p.min)} ft${p.faut ? `, ${p.faut > 3000 ? 'montée impossible d\'ici là' : `monte à ${Math.ceil(p.faut / 10) * 10} ft/min`}` : ''}</b></span>`;
  }
  function montFeuille(q, m, v) {
    const j = m.j, p = j && j.passage, t = j && j.tour, L = [];
    if (m.loin) L.push('Tu n\'es pas sur ta route : relief et demi-tour ne sont pas surveillés.');
    if (m.cote) L.push(`<b>Tu es à ${m.cote} NM de ta route</b> : relief et demi-tour sont ceux de la route, pas ceux d'ici.`);
    if (m.M.err) L.push('Relief de chaque côté de la route non lu à la préparation : demi-tour non surveillé.');
    if (p) L.push(`<b>Relief ${milliers(p.ft)} ft</b> dans ${Math.round(p.dans)} min : il faut ${milliers(p.min)} ft${p.y == null ? '. Altitude GPS inconnue.' : `, tu y serais vers ${milliers(Math.round(p.y / 50) * 50)} ft.`}`); else if (j) L.push(j.reste ? `Plus de crête devant : relief de ${milliers(j.reste)} ft au plus sur cette étape.` : 'Plus de relief devant sur cette étape.');
    if (j && (q.vs > 0 || j.vsPrevu > 0)) L.push(`<b>Montée</b> ${milliers(Math.round(q.vs / 10) * 10)} ft/min au GPS, ${milliers(j.vsPrevu)} prévue${p && p.faut ? `, ${p.faut > 3000 ? 'impossible à temps' : `${milliers(Math.ceil(p.faut / 10) * 10)} nécessaire`}` : ''}.`);
    if (j && j.sous) L.push(`<b>${milliers(Math.round(j.sous / 50) * 50)} ft sous l'altitude prévue</b> : la vallée n'a été vérifiée qu'à cette altitude.`);
    if (j && !m.M.err) L.push(!t ? `Demi-tour : passe partout sur la partie lue ${m.cote ? 'de ta route' : 'devant toi'}${q.alt == null ? ', <b>si tu es à l\'altitude prévue</b> (altitude GPS inconnue)' : ''}.` : t.dedans ? '<b>Demi-tour impossible ici.</b>' : t.dernier == null ? '<b>Vallée sans demi-tour devant.</b>' : `<b>Dernier demi-tour</b> dans ${Math.max(0, t.dernier - m.x).toFixed(1)} NM, à ${m.M.incl}° d'inclinaison.`);
    const suite = p ? `vers le relief dans ${Math.max(1, Math.round(p.dans))} minutes, route ${esc(m.b.arr)}` : `route ${esc(m.b.arr)}`, rep = [...m.b.legs.flatMap((l) => [{ nom: l.from, p: l.a }, { nom: l.to, p: l.b }]), ...proches(q.p, 2).map((x) => ({ nom: x.a.name, p: [x.a.la, x.a.lo] }))].map((x) => ({ ...x, nom: esc(x.nom) }));
    return `${L.map((x) => `<p>${x}</p>`).join('')}<h3>Descendre vers la vallée</h3>${!m.V ? '<p>Non calculé ici : relief non lu, altitude inconnue ou avion à plus de 0,25 NM de la route.</p>' : m.V.length ? `<ul class="v-liste">${m.V.map((t) => `<li><b>${esc(t.i)}</b><strong>${cap(t.cap, v)} · ${t.d.toFixed(t.d < 10 ? 1 : 0)} NM</strong><span>Tout droit, sans crête à passer au-dessus de ${milliers(t.plancher)} ft : garde cette altitude jusqu'à voir le terrain.</span></li>`).join('')}</ul>` : '<p>Aucun terrain rejoint tout droit au-dessus du relief à cette altitude : suis la vallée ou monte.</p>'}
      <h3>Message sur ${RADIO}</h3><p class="v-msg">${PV.passage.message(q.p, esc(m.b.reg), rep, suite)}</p><p>Fréquence montagne, si l'information de vol ne répond pas. Texte proposé par le site, à adapter.</p><h3>Mal de tête, nausée, somnolence ?</h3><p>Manque d'oxygène ou monoxyde de carbone : coupe le chauffage, ouvre l'air extérieur, descends et pose-toi au plus vite.</p>`;
  }

  // ---------- batterie de l'appareil (redesign/sol.js) face au temps de vol qui reste, étapes suivantes et dégagement compris. Rien pendant un vol à blanc
  function litBatterie() {
    const M = window.AWW_sol; if (!M || !M.bilan) return; const ici = box;
    M.charge().then((c) => { if (!box || box !== ici || !S.on) return; if (c && !c.prise) M.note(c.p); bat = { ...(bat || {}), c }; juge(); affiche(); }).catch((e) => console.warn('batterie', e));
  }
  function juge() {
    const M = window.AWW_sol, q = vue; if (!bat || !M) return; if (bat.c && bat.c.prise) { bat.lv = 0; bat.txt = 'en charge'; return; }
    const et = legs.length ? legs[(q && q.k) ?? 0].et : 0, min = !legs.length ? null : (q ? C.reste(legs, q.k ?? 0, q.p, q.gs).minA : legs.filter((l) => l.et === et).reduce((s, l) => s + l.dist / l.gs * 60, 0)) + legs.filter((l) => l.et > et).reduce((s, l) => s + l.dist / l.gs * 60, 0) + Math.max(...R.filter((b) => b.et >= et).map((b) => b.deg / b.ff * 60));
    Object.assign(bat, M.bilan(min)); if (bat.lv === 2 && !S.bat) { S.bat = 1; bip([660, 660]); parle('danger', 'Batterie de l\'appareil trop courte pour ce vol. Branche un chargeur.'); sauve(true); }   // une seule fois par vol
  }
  function batTxt() { const e = box && $('.v-bat'); if (!e) return; const d = A.store.get('batterie', []).pop(), h = !bat ? '<p><b>Batterie</b> non lue</p>' : `<p class="${bat.lv === 2 ? 'v-stop' : ''}"><b>Batterie${bat.c ? ` ${bat.c.p} %` : d ? ` ${d.p} % (${new Date(d.t).toISOString().slice(11, 16)}Z)` : ''}</b> ${esc(bat.txt || '')}</p>${bat.c ? '' : '<button type="button" data-a="batterie">Lire la batterie</button>'}`; if (e.innerHTML !== h) e.innerHTML = h; }

  // ---------- GPS
  function ecoute() {
    if (sim) { relance = H(); if (gps == null) { gps = 0; sim.ecoute(recu); } return; }
    if (gps != null) navigator.geolocation.clearWatch(gps);
    relance = H();
    gps = navigator.geolocation.watchPosition(recu, (e) => { refus = e.code === 1; affiche(); }, { enableHighAccuracy: true, maximumAge: 1000, timeout: 30000 });
  }
  function recu(pos) {
    if (!S.on) return;
    const c = pos.coords, t = H(), p = [c.latitude, c.longitude]; refus = false;
    if (c.accuracy > 1000) { flou = c.accuracy; return; }   // position du réseau mobile, pas du GPS : jamais prise pour la position de l'avion
    flou = 0;
    let trk = fini(c.heading) && c.heading >= 0 ? c.heading : null, gs = fini(c.speed) && c.speed >= 0 ? c.speed * 1.94384 : null;
    if (ref) { const d = PV.distNm(ref.p, p); if (d > .02) { trk = trk ?? PV.bearing(ref.p, p); gs = gs ?? d / ((t - ref.t) / 36e5); } }
    if (!ref || PV.distNm(ref.p, p) > .02) ref = { p, t };
    const alt = fini(c.altitude) ? c.altitude * 3.28084 : null, vieux = hist.find((x) => t - x.t <= 6e4);
    if (alt != null) hist = hist.filter((x) => t - x.t <= 6e4).concat({ t, alt }); else hist = [];
    const vs = vieux && alt != null && t - vieux.t >= 15000 ? (alt - vieux.alt) / ((t - vieux.t) / 6e4) : 0;   // tendance sur 15 à 60 s ; sous 150 ft/min : palier ; 1000 ft/min au plus, un saut du GPS n'est pas une montée
    const f = S.fix = { p, t, trk: trk ?? (S.fix && S.fix.trk), gs: gs ?? (S.fix && S.fix.gs) ?? 0, alt, vs: Math.abs(vs) < 150 ? 0 : Math.max(-1000, Math.min(1000, vs)), prec: (c.altitudeAccuracy || 0) * 3.28084, k: null };
    if (legs.length) {
      if (S.et == null && gs != null) S.et = S.k != null ? legs[S.k].et : gs > 40 ? C.branche(legs, p, f.trk, gs).lg.et : 0;   // mode ouvert en vol : l'étape la plus proche ; au sol : la première
      if (S.et != null) {   // l'étape suivante n'est permise qu'une fois celle-ci finie : un décollage à l'opposé de la route reste sur l'aller
        const e = R[S.et], arr = e.legs[e.legs.length - 1].b; if (S.t0[S.et] && PV.distNm(p, arr) < 3) S.pres = S.et;
        const v = C.volee({ p, gs, t, dep: e.legs[0].a, arr, t0: S.t0[S.et] || 0, pres: S.pres === S.et }); if (v === 'sol') S.pose = t; if (v && R[S.et + 1]) S.et++;
      }
      const b = C.branche(legs, p, f.trk, f.gs, S.k, S.et ?? 0), et = b.lg.et; f.k = S.k = b.k;
      if (f.gs > 40 && !S.t0[et]) { S.t0[et] = t; if (et && S.jauge && S.jauge.t < S.pose && S.pose > (S.t0[et - 1] || 0) && t - S.jauge.t > 12e5) S.jauge = null; }   // décollage ; nouvelle étape après un arrêt : les jauges lues avant sont à relire
    } else if (f.gs > 40 && !S.t0[0]) S.t0[0] = t;
    trace.addLatLng(p); note(t, p, alt, f.gs); if (suiv) suiv.position({ t, p, alt, gs: f.gs, trk: f.trk }, legs.length ? C.reste(legs, S.k ?? 0, p, f.gs).minA : null, legs.length ? R[legs[S.k ?? 0].et].arr : ''); if (grp) grp.position({ p, alt, gs: f.gs, trk: f.trk }, legs.length ? R[legs[S.k ?? 0].et].arr : '', ''); affiche(); sauve();
  }

  // trace gardée pour « Après le vol » : un point toutes les 5 s, 2 s à moins de 3 NM d'un terrain (redesign/atterr.js) ; au-delà, un point sur deux est retiré
  function note(t, p, alt, gs) {
    const d = TR[TR.length - 1]; if (d && t - d[0] < (A.APTS.some((a) => Math.abs(a.la - p[0]) < .05 && Math.abs(a.lo - p[1]) < .07) ? 1900 : 5000)) return;
    TR.push([t, +p[0].toFixed(5), +p[1].toFixed(5), alt == null ? null : Math.round(alt), Math.round(gs)]); if (TR.length > 3600) TR = TR.filter((x, i) => i % 2 === 0);
  }

  // ---------- situation : position reçue, ou estimée après 10 s sans signal en vol
  function situation(now) {
    const f = S.fix; if (!f) return null;
    const age = now - f.t, perdu = age > 10000, vol = f.gs > 30 && fini(f.trk);
    if (!perdu || !vol) return { ...f, age, perdu, est: false };
    return { ...f, ...C.estime(legs, f, age / 6e4), alt: f.alt, vs: 0, age, perdu, est: true };
  }
  const sol = (p) => {   // relief de la préparation près de la route, sinon altitude du terrain le plus proche (incertaine)
    for (const b of R) { const r = b.sol.length && PV.routeDist(p, [b.legs[0].a, ...b.legs.map((l) => l.b)]); if (r && r.d < 3) return { ft: b.sol.reduce((m, q) => (Math.abs(q[0] - r.along) < Math.abs(m[0] - r.along) ? q : m))[1], sur: true }; }
    const a = proches(p, 1)[0]; return { ft: (a && +a.a.elev) || 0, sur: false };
  };
  const proches = (p, n) => A.APTS.map((a) => ({ a, d: PV.distNm(p, [a.la, a.lo]) })).sort((x, y) => x.d - y.d).slice(0, n);
  const vac = (i) => PV.vacAt(i) || A.vacOf(i) || {};
  const radio = (x) => { const F = x.freqs || [], ok = (y) => /1[1-3]\d[.,]\d/.test(y), f = F.find((y) => /^\s*(TWR|AFIS|A\/A)/.test(y) && ok(y)) || F.find((y) => !/^\s*(ATIS|VOLMET)/i.test(y) && ok(y)), m = f && /^\s*([^:(\d]{0,24})[^\d]*(1[1-3]\d[.,]\d{1,3})/.exec(f); return m ? `${m[1].trim()} ${m[2]}`.trim() : f ? f.match(/1[1-3]\d[.,]\d{1,3}/)[0] : ''; };   // fréquence du terrain, sinon de l'approche, entière : un texte coupé au milieu donnerait une fausse fréquence
  const vari = (q) => { const b = legs.length && q.k != null && R[legs[q.k].et]; if (b && b.vari != null) return b.vari; const v = proches(q.p, 5).map((x) => vac(x.a.icao).var).find(fini); return v ?? null; };
  const cap = (deg, v) => (fini(deg) ? `${PV.r3((deg - (v || 0) + 360) % 360)}°` : '—');
  const heure = (min, now) => (fini(min) ? PV.utc(new Date(now + min * 6e4)) : '—');
  // terrains à portée de plané, seulement en vol et avec une altitude sûre : reçue maintenant, précise à 500 ft près. Rend { non : pourquoi } ou { L, fin, sur, vent }
  function plane(q) {
    if (q.gs <= 30) return null; if (q.est || q.perdu) return { non: 'GPS perdu' }; if (q.alt == null) return { non: 'altitude GPS absente' }; if (!(q.prec > 0 && q.prec <= 500)) return { non: 'altitude GPS imprécise' };
    const b = legs.length ? R[legs[q.k ?? 0].et] : null, fin = (b && b.fin) || 9, vent = (b && legs[q.k ?? 0].vent) || null, max = Math.min(40, q.alt * fin / 6076);
    const T = proches(q.p, 60).filter((x) => x.d <= max).map(({ a }) => { const v = vac(a.icao).alt, e = v != null && v !== '' ? +v : a.elev != null && a.elev !== '' ? +a.elev : NaN; return { a, p: [+a.la, +a.lo], el: fini(e) ? e : null }; });
    return { L: C.plane({ ...q, alt: q.alt - q.prec }, T, { fin, finSur: !!(b && b.fin), vf: b && b.vf, vent, legs: b ? legs.filter((l) => l.et === b.et) : [] }), fin, sur: !!(b && b.fin), vent };
  }
  function cercles(pl) {   // plein : à portée ; tirets : incertain
    const L = pl && pl.L ? pl.L.filter((x) => x.etat !== 'non').slice(0, 8) : [], k = L.map((x) => x.a.icao + x.etat).join(); if (k === planeK) return; planeK = k;
    if (!anneaux) anneaux = A.L.layerGroup().addTo(map); anneaux.clearLayers();
    L.forEach((x) => A.L.marker([+x.a.la, +x.a.lo], { interactive: false, keyboard: false, zIndexOffset: 2000, icon: A.L.divIcon({ className: `v-plan v-${x.etat}`, iconSize: [48, 48], iconAnchor: [24, 24], html: `<span>${esc(x.a.icao)}${x.etat === 'doute' ? ' ?' : ''}</span>` }) }).addTo(anneaux));
  }
  function planeTxt(pl) {
    if (!pl) return ''; if (pl.non) return `<span class="v-att">Plané non calculé : ${pl.non}</span>`;
    const n = (e) => pl.L.filter((x) => x.etat === e).slice(0, 2).map((x) => `<b>${esc(x.a.icao)}</b> ${x.d.toFixed(0)} NM`).join(', '), o = n('oui'), d = n('doute');
    return o ? `<span>À portée de plané : ${o}</span>` : d ? `<span>Plané incertain : ${d}</span>` : '<span class="v-att">Aucun terrain à portée de plané</span>';
  }
  function carburant(q, now, minA) {
    const b = R[legs[q.k].et], t0 = S.t0[b.et], j = S.jauge;
    return { b, j, ...C.essence({ L: j ? j.L - (t0 && j.t < t0 ? b.montee : 0) : b.bord - (t0 ? b.montee : 0), min: (now - (j ? j.t : t0 || now)) / 6e4, ff: b.ff, trajet: minA, res: b.res, autres: b.deg + b.wx, plus: t0 ? 0 : b.montee }) };
  }
  // les portes, avec la vraie position et le carburant du moment : refait toutes les 10 s. L'arrivée suit la route (r, es), les autres terrains vont tout droit. Nuit et réserve seulement : le reste est dit avant le départ (plan B)
  let porte = null;
  function sorties(q, es, r, now, vol) {
    if (!es || !vol || q.k == null) return (porte = null); if (porte && now - porte.t < 1e4 && now >= porte.t && porte.b === es.b) return porte;
    const b = es.b, ids = [...new Set([b.dep, b.degA, ...(b.pb || []).map((x) => x.i)])].filter((i) => A.aptByIcao[i]), D = ids.map((id) => ({ id, p: [+A.aptByIcao[id].la, +A.aptByIcao[id].lo] })), noir = (t, p) => !!(PV.nightAt(t, ...p) || {}).dark, dep = D[0], arr = A.aptByIcao[b.arr], nuit = dep && noir(S.t0[b.et] || now, dep.p) ? null : noir;
    const X0 = C.portes({ legs, f: q, now, L: es.la, ff: b.ff, res: b.res, tas: b.tas, D: D.filter((x) => x.id !== b.arr || x.id === b.dep), nuit, fin: Math.min(600, Math.ceil(r.minA)) });
    const fin = { id: b.arr, fin: true, min: Math.round(r.minA), L: Math.floor(Math.max(0, es.arr)), reste: null, why: es.arr < b.res ? 'sous la réserve' : nuit && arr && nuit(now + r.minA * 6e4, [+arr.la, +arr.lo]) ? 'de nuit' : '' };
    return (porte = { t: now, b, L: [...X0.filter((x) => x.id === b.dep), fin, ...X0.filter((x) => x.id !== b.dep)] });
  }
  const porteTxt = (x) => (x.fin ? `arrivée dans ${x.min} min, ${x.L} L${x.why ? `, ${x.why}` : ''}` : x.reste === null ? `possible jusqu'à l'arrivée, ${x.min} min de vol` : x.reste < 0 ? `fermé : ${x.why === 'nuit' ? 'il ferait nuit' : 'sous la réserve'}` : `encore ${x.reste || 'moins de 1'} min (${x.why}), ${x.min} min de vol`);
  // tes « si… alors » (redesign/sialors.js) : lus sur l'appareil au départ ; le fichier n'est chargé que s'il y en a
  let SI = [];
  async function chargeSi() {
    SI = []; const T = A.store.get('siAlors', {}), L = R.flatMap((b) => (T[`${b.dep}>${b.arr}`] || []).map((x) => ({ ...x, et: b.et }))); if (!L.length) return;
    try { if (!window.AWW_sialors) await K.lire('script', 'src', 'redesign/sialors.js'); SI = L; } catch (e) { console.error('si… alors', e); }
  }
  function relit(q, l, r, now, vol, libre, alerte) {   // libre : aucune alerte ne parle en ce moment ; alerte : une alerte est à l'écran, elle garde la place tant qu'elle n'est pas touchée
    const z = $('.v-si'), W = window.AWW_sialors, x = SI.length && l && vol ? W.choisit(W.dues(SI.filter((y) => y.et === l.et), { legs, k: q.k, min: r.min, nmA: r.nmA, now, vus: S.si = S.si || {}, debut: S.t0[l.et] || 0 }), S.siDit = S.siDit || {}, now) : null, h = x ? `<p><small>Tu l'as écrit avant de partir</small>${esc(W.phrase(x))}</p><button type="button" data-a="si-ok">Tout va bien</button><button type="button" data-a="si-fait">Je le fais</button>` : '';
    z.hidden = !x || alerte; z.dataset.id = x ? x.id : ''; if (z.innerHTML !== h && z.dataset.h !== h) { z.innerHTML = z.dataset.h = h; }
    if (x && libre && !S.siDit[x.id]) { S.siDit = { ...S.siDit, [x.id]: now }; bip([660, 880]); parle('suite', `Tu l'as écrit avant de partir. ${W.phrase(x).replace(/(\d)\s+ft\b/g, '$1 pieds').replace(/(\d)\s+L\b/g, '$1 litres')}`); sauve(true); return true; }
    return false;
  }
  async function chargeEspaces() { await A.loadAirLayers().catch(() => {}); lu = true; espacesAJour(); }
  // refait dès que les espaces, les SUP AIP, les NOTAM (RTBA) ou le jour UTC changent : ils peuvent arriver après le début du vol
  function espacesAJour() {
    const jour = new Date().toISOString().slice(0, 10), vus = [A.AIR, A.SUP, A.NOTAM, jour]; if (!lu || vus.every((x, i) => x === source[i])) return; source = vus;
    const a = A.AIR || {}, z = (a.zones || []).length, s = (a.asp || []).length;
    E = C.espaces(a.asp || [], a.zones || [], A.SUP || [], A.rtbaToday(), jour); incomplet = C.sansActivite(A.SUPGEN, (A.NOTAM || {}).generated, Date.now());
    manque = !s && !z ? 'Espaces et zones non chargés : aucune alerte' : !s ? 'Espaces non chargés : alertes pour les zones seulement' : !z ? 'Zones P, R, D non chargées : alertes pour les espaces seulement' : '';
  }

  // ---------- avions du groupe : une position d'il y a une à plusieurs minutes, pour savoir où sont les autres. Jamais de distance, de cap ni d'alerte : ce n'est pas un anticollision. Les noms viennent d'autres appareils : toujours échappés
  function groupe() {
    const L = grp ? grp.autres() : [], Z = map.getSize(), bord = L.map((x) => { const c = map.latLngToContainerPoint(x.p); const haut = c.y > Z.y - 150 && c.y > 110; return { haut, dy: haut && c.y < Z.y + 90 ? Math.max(0, Math.round(c.y - Z.y + 16)) : 0, dx: c.x < 0 || c.x > Z.x ? 0 : Math.round(Math.max(100, Math.min(Z.x - 100, c.x)) - c.x) }; });   // près d'un bord, l'étiquette se décale : l'âge reste lisible, et le texte fixe du bas de la carte aussi
    const H0 = L.map((x, i) => `${fini(x.trk) ? `<svg viewBox="-17 -17 34 34" aria-hidden="true" style="transform:rotate(${x.trk}deg)"><path d="M0-15 L4-3 L14 3 L14 6 L3 3 L2 11 L6 14 L6 16 L0 14 L-6 16 L-6 14 L-2 11 L-3 3 L-14 6 L-14 3 L-4-3Z"/></svg>` : '<svg viewBox="-17 -17 34 34" aria-hidden="true"><circle r="8"/></svg>'}<span${bord[i].dx || bord[i].dy ? ` style="margin:0 0 ${bord[i].dy}px ${bord[i].dx}px"` : ''}><b>${esc(x.nom)}${x.reg ? ` ${esc(x.reg)}` : ''}</b>${x.alt == null ? 'altitude inconnue' : `${Math.round(x.alt / 10) * 10} ft`}<br>${x.vieux ? 'ancienne, ' : ''}${esc(ageTxt(x.age))}</span>`), n = L.length + (tra ? tra.n() : 0), k = JSON.stringify([!!n, L.map((x, i) => [x.p, H0[i], bord[i].haut])]);
    if (k === avionsK) return; avionsK = k; $('.v-retard').hidden = !n; box.classList.toggle('v-plusieurs', !!n);
    if (!avions) avions = A.L.layerGroup().addTo(map); avions.clearLayers();
    L.forEach((x, i) => A.L.marker(x.p, { interactive: false, keyboard: false, zIndexOffset: 3000, icon: A.L.divIcon({ className: `v-autre${x.vieux ? ' v-vieux' : ''}${bord[i].haut ? ' v-haut' : ''}`, iconSize: [32, 32], iconAnchor: [16, 16], html: H0[i] }) }).addTo(avions));
  }

  // ---------- avions reçus (ADS-B, FLARM) : montrés en gris avec leur âge, sans distance, alerte ni son ; un appui sur la pastille les coupe, le choix est gardé
  const traTxt = (t, s) => { const b = box && $('.v-trafic'); if (!b) return; const on = !!t; b.innerHTML = `<b>${on ? esc(t) : 'Trafic coupé'}</b><small>${on ? `${s ? `${esc(s)} · ` : ''}Couper` : 'Montrer'}</small>`; b.setAttribute('aria-pressed', String(on)); };
  async function trafic() {
    if (sim || !box) return; const ici = box, voulu = () => box === ici && S.on && A.store.get('envolTrafic', true);
    if (tra) tra.fin(); tra = null; $('.v-trafic').hidden = false; traTxt(''); if (!voulu()) return;
    traTxt('Trafic : lecture'); try { if (!window.AWW_avions) await K.lire('script', 'src', 'redesign/trafic.js'); } catch (e) { console.warn('trafic', e); if (voulu()) traTxt('Trafic non lu'); return; }
    if (tra || !voulu()) return; tra = window.AWW_avions({ map, vol: true, moi: R.length ? R[0].reg : '', ou: () => vue && vue.p, dit: (n, t, s) => { if (box === ici) { traTxt(t, s); groupe(); } } });   // groupe() : l'avertissement « pas un anticollision » vient avec les avions, pas une seconde après
  }

  // ---------- urgence : deux appuis ; tout vient de l'appareil (aucun réseau). Une valeur inconnue est une case vide à dire soi-même
  const degres = ([la, lo]) => [[la, 'N', 'S'], [lo, 'E', 'O']].map(([x, a, b]) => { const m = Math.round(Math.abs(x) * 600) / 10; return `${Math.floor(m / 60)}° ${(m % 60).toFixed(1)}' ${x < 0 ? b : a}`; }).join(' · ');
  const armeTxt = () => { const b = box && $('.v-sos'); if (b) { b.classList.toggle('v-arme', !!arme); b.innerHTML = arme ? 'Appuie encore' : 'Urgence'; } };
  function sos() {
    if (!arme) { arme = setTimeout(() => { arme = 0; armeTxt(); }, 5000); armeTxt(); return; }
    clearTimeout(arme); arme = 0; armeTxt(); S.urg = true; if (X) X.tais(); sauve(true); montreUrgence(); $('.v-urg [data-a="finurg"]').focus({ preventScroll: true });
  }
  function finUrgence() { S.urg = false; sauve(true); montreUrgence(); $('.v-sos').focus({ preventScroll: true }); }
  function montreUrgence() {
    const U = $('.v-urg'); if (!U) return; U.hidden = !S.urg; if (!S.urg) return;
    if (!U.firstChild) U.innerHTML = `<header><h2>Urgence</h2><button type="button" data-a="finurg">Fermer</button></header><p><b>Pilote d'abord.</b> Ne remplace pas la check-list du manuel.</p>${sim ? '<p class="u-blanc"><b>Vol à blanc : n\'émets rien à la radio.</b></p>' : ''}
      <div class="u-terrains"></div><div class="u-radio"><p><small>Fréquence en cours, sinon</small><b>121,5</b></p><p><small>Transpondeur</small><b>7700</b></p></div><div class="u-pos"></div><section class="u-mayday" aria-label="Message de détresse à lire"></section>`;
    const q = vue, v = q ? vari(q) : null, mag = v == null ? ' (vrai)' : '', pl = q ? plane(q) : null, P = new Map(((pl && pl.L) || []).map((x) => [x.a.icao, x])), T = q ? proches(q.p, 2) : [], b = legs.length ? R[legs[(q && q.k) ?? 0].et] : null;
    const pose = (s, h) => { const e = U.querySelector(s); if (e.innerHTML !== h) e.innerHTML = h; }, vide = (t) => `<i>${t}</i>`, nm = (d) => `${d.toFixed(d < 10 ? 1 : 0)} NM`;
    pose('.u-terrains', T.length ? T.map(({ a, d }, i) => { const x = vac(a.icao), w = P.get(a.icao), portee = !pl || pl.non ? '' : !w || w.etat === 'non' ? 'hors de portée de plané' : w.etat === 'oui' ? 'à portée de plané' : `plané incertain (${w.manque.join(', ')})`;
      const ou = `${cap(PV.bearing(q.p, [a.la, a.lo]), v)}${mag} · ${nm(d)}`; if (i) return `<p>Ensuite : <strong>${esc(a.icao)} ${ou}</strong>${portee ? `, ${portee}` : ''}</p>`;
      return `<div class="u-un"><small>Terrain le plus proche : ${esc(a.icao)} ${esc(a.name)}</small><b>${ou}</b><span>${(x.rwy || [])[0] ? `Piste ${esc([(x.qfu || []).join('/'), x.rwy[0]].filter(Boolean).join(', '))}` : 'Piste à vérifier'} · <strong>${radio(x) ? esc(radio(x)) : 'fréquence à vérifier'}</strong></span>${portee ? `<strong>${portee[0].toUpperCase()}${portee.slice(1)}</strong>` : ''}</div>`; }).join('') : '<p><b>Position inconnue</b> : terrain le plus proche non calculé.</p>');
    const n = T[0], vieux = q && (q.est ? `Position estimée, sans GPS depuis ${mmss(q.age)}` : q.perdu ? `Dernière position il y a ${mmss(q.age)}` : ''), rel = n && (n.d < 1 ? `verticale ${esc(n.a.icao)} ${esc(n.a.name)}` : `${Math.round(n.d)} NM ${C.vers8(PV.bearing([n.a.la, n.a.lo], q.p))} de ${esc(n.a.icao)} ${esc(n.a.name)}`);
    pose('.u-pos', q ? `<small>${vieux ? `<strong class="v-att">${vieux}</strong>` : 'Ma position'}</small><b>${degres(q.p)}</b><span>${rel}</span>` : '<small>Ma position</small><b>Inconnue</b><span>Dis ton dernier repère sûr.</span>');
    pose('.u-mayday', `<h3>À lire à la radio, lentement</h3><p><b>MAYDAY, MAYDAY, MAYDAY</b> ${vide('qui tu appelles')}</p><p>${b && b.reg ? `<b>${esc(b.reg)}</b>` : vide('ton indicatif')}</p><p>${vide('ce qui se passe (panne, feu, malaise)')}</p><p>${vide('ce que tu vas faire, où tu te poses')}</p><p>${rel ? `Position${vieux ? ' estimée' : ''} : <b>${rel}</b>` : `Position : ${vide('dernier repère sûr')}`}</p><p>${q && q.alt != null && q.prec > 0 && q.prec <= 500 && !q.est && !q.perdu ? `Altitude <b>${Math.round(q.alt / 100) * 100} pieds</b> GPS` : `Altitude ${vide('à lire sur l\'altimètre')}`}${q && fini(q.trk) && !q.perdu ? `, route <b>${cap(q.trk, v)}</b>${mag}` : ''}</p><p>${b && b.pob ? `<b>${b.pob} personne${b.pob > 1 ? 's' : ''}</b> à bord <small>(${b.pobSur ? 'prévu à la préparation' : 'estimé d\'après les masses, à vérifier'})</small>` : `${vide('nombre de personnes')} à bord`}</p>`);
  }

  // ---------- écran
  const val = (t, v, u, s, c = '') => `<div class="v-val${c}"><small>${t}</small><b>${v}${u ? `<i>${u}</i>` : ''}</b><span>${s}</span></div>`;
  function affiche() {
    if (!S.on || !box) return; espacesAJour(); groupe();
    const now = H(), q = vue = situation(now), G = $('.v-gps'), g = (cl, h) => { G.hidden = !h; G.dataset.lv = cl; if (h && G.innerHTML !== h) G.innerHTML = h; };
    if ((!q || q.perdu) && now - relance > 30000 && !refus) ecoute();   // Safari n'envoie parfois plus rien : on redemande la position
    if (refus) g('2', '<b>Position refusée</b> Autorise la position pour ce site dans les réglages, puis recharge la page.');
    else if (!q) g('1', flou ? `<b>Position trop imprécise</b> ± ${(flou / 1000).toFixed(0)} km : attente du GPS…` : '<b>Recherche du GPS…</b> Place l\'appareil près d\'une vitre.');
    else if (q.est) g('2', `<b>Sans GPS depuis ${mmss(q.age)}</b> Position estimée avec ${Math.round(q.gs)} kt${q.age > 6e5 ? ' : très incertaine, repère-toi sur la carte' : ', recale-toi sur un repère'}.`);
    else if (q.perdu) g('1', `<b>Dernière position il y a ${mmss(q.age)}</b>`);
    else g('0', '');
    if (q && q.est && !S.perte) { S.perte = true; bip([440, 330]); parle('danger', 'G P S perdu. Position estimée.'); } else if (q && !q.perdu) S.perte = false;
    box.classList.toggle('v-est', !!(q && q.est)); montreUrgence();
    if (!q) return;
    const noir = ciel(), P = $('.v-prop'); P.hidden = noir == null || noir === rouge() || S.ciel === noir;   // proposé une fois par nuit et par jour, jamais imposé
    if (!P.hidden && P.dataset.n !== String(noir)) { P.dataset.n = noir; P.innerHTML = `<p>${noir ? 'Il fait nuit : écran rouge ?' : 'Il fait jour : écran en couleurs ?'}</p><button type="button" data-a="${noir ? 'rouge' : 'couleurs'}">Oui</button><button type="button" data-a="garder">Non</button>`; }
    const v = vari(q), vol = q.gs > 30 && fini(q.trk), D = vol && E ? C.devant(E, { ...q, prec: q.prec }, sol) : [];
    const l = legs.length ? legs[q.k ?? 0] : null, r = l && C.reste(legs, q.k ?? 0, q.p, q.gs), es = l && carburant(q, now, r.minA), nord = v == null ? ' (vraie)' : '';
    const alt = val('Altitude GPS', q.alt == null ? '—' : Math.round(q.alt / 10) * 10, 'ft', q.alt == null ? 'non reçue' : q.est ? 'dernière reçue' : 'pas le QNH'), vit = val('Vitesse sol', Math.round(q.gs), 'kt', q.est ? 'dernière reçue' : S.t0[l ? l.et : 0] ? `en vol ${PV.hhmm((now - S.t0[l ? l.et : 0]) / 6e4)}` : 'au sol');
    const pose = (s, h) => { const e = $(s); if (e.innerHTML !== h) e.innerHTML = h; };
    if (l) {
      const e = PV.routeDist(q.p, [l.a, l.b]).d, dr = ((PV.bearing(l.a, q.p) - l.tc + 540) % 360) - 180 > 0 ? 'droite' : 'gauche', b = es.b;
      pose('.v-titre', `<b>${esc(l.from)} → ${esc(l.to)}</b><span class="${e > 2 ? 'v-att' : ''}">${e > .3 ? `${e.toFixed(1)} NM à ${dr}` : 'sur la route'}</span><span>${esc(b.arr)} ${heure(r.minA, now)}</span>`);
      pose('.v-vals', val(`Route à suivre${nord}`, cap(PV.bearing(q.p, l.b), v), '', `suivie ${cap(q.trk, v)}`) + val(esc(l.to), r.nm.toFixed(r.nm < 10 ? 1 : 0), 'NM', q.est ? 'distance estimée' : 'prochain point')
        + val(`Heure à ${esc(l.to)}`, heure(r.min, now).replace('Z', ''), 'Z', `dans ${Math.max(0, Math.round(r.min))} min${q.est ? ', estimée' : ''}`) + vit + alt
        + val(`À l'arrivée ${esc(b.arr)}`, Math.floor(Math.max(0, es.arr)), 'L', `${es.etat === 'stop' ? `sous la réserve (${b.res} L)` : es.etat === 'att' ? 'dégagement entamé' : es.j ? `jauges il y a ${Math.round((now - es.j.t) / 6e4)} min` : 'prévu, jauges à lire'}`, es.etat === 'stop' ? ' v-stop' : es.etat === 'att' ? ' v-att' : ''));
    } else {
      const n = proches(q.p, 1)[0];
      pose('.v-titre', `<b>Sans route</b><span>${degres(q.p)}</span>`);
      pose('.v-vals', val(`Route suivie${nord}`, cap(q.trk, v), '', q.est ? 'dernière reçue' : 'au GPS') + vit + alt + (n ? val(`Terrain proche ${esc(n.a.icao)}`, n.d.toFixed(n.d < 10 ? 1 : 0), 'NM', `route ${cap(PV.bearing(q.p, [n.a.la, n.a.lo]), v)}`) : ''));
    }
    // espaces : où je suis, ce qui vient, et l'alerte à 3 minutes
    const ici = D.filter((x) => x.dedans), suite = D.filter((x) => !x.dedans && !x.e.info)[0], fr = (e) => (e.freq ? esc(e.freq) : 'fréquence à vérifier');
    const dit = (x) => (x.min < 1 ? 'moins d\'une minute' : `${Math.round(x.min)}\u00a0min`);
    pose('.v-esp', (incomplet && E ? `<b class="v-att">${esc(incomplet)}</b>` : '') + (!E || manque ? `<b class="v-att">${esc(manque || 'Espaces en cours de chargement')}</b>` : !vol ? 'Alertes d\'espace dès 30 kt'
      : `<span>Ici : ${ici.length ? ici.sort((x, y) => !!x.e.info - !!y.e.info).slice(0, 2).map((x) => `<b>${esc(x.e.nom)}</b> ${x.e.freq || ici.length < 2 ? fr(x.e) : ''}`).join(' · ') : 'aucun espace connu du site'}</span><span>Devant : ${suite ? `<b>${esc(suite.e.nom)}</b> dans ${dit(suite)}` : 'rien à moins de 10 min'}</span>`));
    const pl = plane(q); cercles(pl); pose('.v-planeur', planeTxt(pl));
    const po = sorties(q, es, r, now, vol), rt = po && po.L[0]; pose('.v-porte', rt && rt.id === es.b.dep && rt.reste === -1 ? `<span>Demi-tour vers <b>${esc(rt.id)}</b> fermé : ${rt.why === 'nuit' ? 'il ferait nuit' : 'sous la réserve'}</span>` : rt && rt.id === es.b.dep && rt.reste != null && rt.reste <= 20 ? `<span class="${rt.reste <= 10 ? 'v-att' : ''}">Demi-tour vers <b>${esc(rt.id)}</b> possible encore <b>${rt.reste || 'moins de 1'} min</b> (${rt.why})</span>` : '');
    const debut = !S.vole; if (vol && E) S.vole = true;
    const al = vol && E ? C.alerte(D, S.vu, now, debut) : { une: null, autres: 0, son: false, neufs: [] }, Z = $('.v-alerte');
    // réserve : une minute de suite, pour ne pas sonner sur une vitesse sol passagère ; tout de suite après une lecture des jauges
    if (es && vol && es.etat === 'stop') { S.essence = S.essence || { t: now }; } else if (es && es.etat !== 'stop') S.essence = null;
    const ess = es && S.essence && !S.essence.ok && (now - S.essence.t > 6e4 || (es.j && now - es.j.t < 6e4));
    const dits = al.son && X ? [ditEspaces(D.filter((x) => !x.e.info && x.min <= 3 && al.neufs.includes(x.e.nom)), q)] : [];
    if (ess && !S.essence.son) { S.essence.son = true; al.son = true; dits.unshift(`Carburant. Réserve non couverte. ${Math.floor(Math.max(0, es.arr))} litres prévus à l'arrivée, réserve ${es.b.res} litres.${es.j ? '' : ' Jauges non lues.'}`); }
    const m = montagne(q); if (vol) O2 = PV.passage.oxygene(S.o2 = S.o2 || { ms: 0, t: 0 }, q.alt, now); const mt = vol ? PV.passage.alerte([...O2.al, ...(m ? m.al : [])], S.mont, now) : { neuves: [], une: null }; montUne = mt.une;
    pose('.v-mont', montLigne(m) + (vol && O2.al.length ? `<span>Au-dessus de 10 000 ft : <b class="${O2.m >= 30 ? 'v-att' : ''}">${O2.m} min sur 30 sans oxygène</b></span>` : ''));
    if (mt.neuves.length) { al.son = true; dits.unshift(...mt.neuves.sort((x, y) => y.lv - x.lv).map((x) => x.dit)); S.nAl = (S.nAl || 0) + 1; }
    if (al.une && S.derAl !== al.une.e.nom) { S.derAl = al.une.e.nom; S.nAl = (S.nAl || 0) + 1; }
    const haut = !!m && (m.al || []).some((x) => x.lv === 2);   // relief trop haut devant, même lu : jamais « début de descente »
    if (al.son) { bip([880, 1175, 880]); parle('danger', dits.join(' '), haut ? 'suite' : ''); sauve(true); }
    const si = relit(q, l, r, now, vol, !al.son, !!(al.une || ess || mt.une || S.bat === 1));
    if (!al.son && !si && vol && !haut) copilote(q, D, l, r, now);
    if (vol && l && q.k !== S.kDit) { const suit = S.kDit != null && q.k > S.kDit && l.et === legs[S.kDit].et; S.kDit = q.k; if (suit && X) ditPoint(q, v); }   // passage d'un point tournant ; ni au départ, ni après un retour en arrière
    if (!vol) S.rappel = 0; else if (!S.rappel) S.rappel = now; else if (now - S.rappel >= 9e5) { S.rappel = now; if (X) ditRappel(now, es); }
    const mo = mt.une && (mt.une.lv === 2 || (!al.une && !ess)) ? mt.une : null;   // le relief trop haut et le dernier demi-tour passent devant tout ; le reste de la montagne, après les espaces et la réserve
    const bt = S.bat === 1 && !ess && !mo, e = al.une && !mo && !(ess && al.une.dedans) ? al.une.e : null;   // la réserve passe devant un espace où l'avion est déjà
    Z.hidden = !e && !ess && !bt; Z.dataset.lv = e ? (e.stop ? 2 : 1) : ess ? 2 : 1; Z.dataset.k = e ? e.nom : ess ? 'essence' : bt ? 'batterie' : '';
    Z.dataset.mot = !e ? (ess ? 'Carburant' : 'Batterie') : !e.stop ? 'Espace' : e.etat === 'interdite' ? 'Zone interdite' : 'Zone active';   // mot et symbole montrés en rouge (envol.css)
    if (mo) { Z.hidden = false; Z.dataset.lv = mo.lv; Z.dataset.k = 'mont'; Z.dataset.mot = mo.mot; pose('.v-alerte', `<b>${mo.t}</b><strong>${mo.f}</strong><span>${mo.d}${q.est ? ' · position estimée' : ''}</span><em>Toucher : vu</em>`); }
    else if (e) pose('.v-alerte', `<b>${al.une.dedans ? `Dans ${esc(e.nom)}` : `${esc(e.nom)} dans ${dit(al.une)}`}</b><strong>${e.call ? esc(e.call) + ' ' : ''}${fr(e)}</strong><span>${esc(e.etat)} · ${esc(e.loS.slice(0, 40))} – ${esc(e.upS.slice(0, 40))}${q.alt == null ? ' · altitude inconnue' : ''}${q.est ? ' · position estimée' : ''}</span><em>${al.autres > 0 ? `+ ${al.autres} autre${al.autres > 1 ? 's' : ''} · ` : ''}Toucher : vu</em>`);
    else if (ess) pose('.v-alerte', `<b>Réserve non couverte</b><strong>${Math.floor(Math.max(0, es.arr))} L à l'arrivée, réserve ${es.b.res} L</strong><span>Autonomie avant réserve ${PV.hhmm(es.avantRes)}${es.j ? '' : ' (carburant prévu, jauges non lues)'}</span><em>Toucher : vu</em>`);
    else if (bt) pose('.v-alerte', `<b>Batterie trop courte</b><strong>Branche un chargeur</strong><span>${esc((bat && bat.txt) || 'autonomie de l\'appareil plus courte que le vol')}</span><em>Toucher : vu</em>`);
    batTxt();
    if (contour) { map.removeLayer(contour); contour = null; }
    if (e) contour = A.L.polygon(e.poly, { ...(rouge() ? { color: '#FFFFFF', weight: e.stop ? 9 : 5, dashArray: e.stop ? null : '12 9' } : { color: e.stop ? '#D3352E' : '#E07A00', weight: 4 }), fillOpacity: .15, interactive: false }).addTo(map);
    if (feuille === 'terrains') terrains(q, v, es, pl);
    if (feuille === 'montagne') pose('.v-mt', m ? montFeuille(q, m, v) : '<p>Pas de montagne sur cette étape.</p>');
    dessine(q);
  }
  function dessine(q) {
    const icon = A.L.divIcon({ className: 'v-avion', iconSize: [44, 44], iconAnchor: [22, 22], html: `<svg viewBox="-17 -17 34 34" class="${q.est || q.perdu ? 'v-fant' : ''}" style="transform:rotate(${fini(q.trk) ? q.trk : 0}deg)"><path d="M0-15 L4-3 L14 3 L14 6 L3 3 L2 11 L6 14 L6 16 L0 14 L-6 16 L-6 14 L-2 11 L-3 3 L-14 6 L-14 3 L-4-3Z"/></svg>` });
    if (!avion) avion = A.L.marker(q.p, { icon, zIndexOffset: 4000, interactive: false }).addTo(map); else { avion.setLatLng(q.p); avion.setIcon(icon); }
    if (!suivi) return;
    const c = map.latLngToContainerPoint(q.p), z = map.getSize(), y = z.y * (z.y < 560 ? .72 : .5);   // téléphone : avion plus bas, le bandeau d'alerte couvre le haut. La carte ne bouge que si l'avion s'éloigne du centre : moins de dessin, moins de batterie
    if (map.getZoom() < 9) { map.setView(q.p, 10, { animate: false }); dessine(q); } else if (Math.abs(c.x - z.x / 2) > z.x * .15 || Math.abs(c.y - y) > z.y * .1) map.panBy([c.x - z.x / 2, c.y - y], { animate: false });
  }

  function terrains(q, v, es, pl) {
    const so = porte && porte.L.length ? `<h3>Jusqu'à quand</h3><ul>${porte.L.map((x) => `<li class="${x.fin && x.why ? 'v-att' : x.reste === null ? '' : x.reste < 0 ? 'v-stop' : 'v-att'}"><b>${esc(x.id)}</b><span>${porteTxt(x)}</span></li>`).join('')}</ul><p>Sans marge : décide avant. Nuit et réserve seulement, si tu continues comme maintenant, avec le plus gênant du vent prévu et du vent vu au GPS${es && es.j ? '' : '. Carburant prévu : lis tes jauges'}.</p>` : ''; if ($('.v-sorties').innerHTML !== so) $('.v-sorties').innerHTML = so;
    const now = H(), P = new Map(((pl && pl.L) || []).map((x) => [x.a.icao, x])), dit = (i) => { const x = P.get(i); return !pl || pl.non ? '' : !x || x.etat === 'non' ? 'Hors de portée de plané' : x.etat === 'oui' ? 'À portée de plané' : `Plané incertain : ${x.manque.join(', ')} à vérifier`; };
    $('.v-hyp').textContent = !pl ? '' : pl.non ? `Plané non calculé : ${pl.non}.` : `Plané : finesse ${String(pl.fin).replace('.', ',')}${pl.sur ? ' (manuel)' : ' à vérifier'}, ${pl.vent ? `vent prévu ${PV.r3(pl.vent.dir)}° ${Math.round(pl.vent.spd)} kt` : 'vent inconnu'}, arrivée 500 ft au-dessus. Imprécision du GPS déduite, virages non comptés.`;
    const pb = (R[q.k != null ? legs[q.k].et : 0] || {}).pb || [], li = ({ a, d, b }) => {
      const m = A.metars[a.icao], x = vac(a.icao), min = q.gs > 30 ? d / q.gs * 60 : null, vieux = m && now - m.obsTime * 1000 > 54e5;
      return `<li><b>${esc(a.icao)}</b><strong>${cap(PV.bearing(q.p, [a.la, a.lo]), v)} · ${d.toFixed(d < 10 ? 1 : 0)} NM${min == null ? '' : ` · ${Math.round(min)} min`}${min == null || !es ? '' : ` · ${Math.ceil(min * es.b.ff / 60)} L`}</strong>
        <span>${esc(a.name)} · ${(x.rwy || [])[0] ? `piste ${esc(x.rwy[0])}` : 'piste à vérifier'} · ${radio(x) ? esc(radio(x)) : 'fréquence à vérifier'} · ${m ? `METAR ${new Date(m.obsTime * 1000).toISOString().slice(11, 16)}Z ${esc(m.fltCat || '?')}${vieux ? ', ancien, à vérifier' : ''}` : 'pas de METAR'}</span>${dit(a.icao) ? `<em>${dit(a.icao)}</em>` : ''}${b && b.why.length + b.doute.length ? `<em>Avant le départ : ${esc([...b.why, ...b.doute.map((x) => `${x} à vérifier`)].join(', '))}</em>` : ''}</li>`; }, B = pb.filter((x) => A.aptByIcao[x.i]).map((b) => { const a = A.aptByIcao[b.i]; return { a, b, d: PV.distNm(q.p, [+a.la, +a.lo]) }; });
    $('.v-liste').innerHTML = (B.length ? `<li class="v-pb"><b>Plan B</b><span>préparé avant le départ</span></li>${B.map(li).join('')}<li class="v-pb"><b>Autres, les plus proches</b></li>` : '') + proches(q.p, 4 + B.length).filter((x) => !B.some((y) => y.a.icao === x.a.icao)).slice(0, B.length ? 3 : 4).map(li).join('');
  }
  function ouvre(f) {
    feuille = feuille === f ? '' : f; const F = $('.v-feuille'); F.hidden = !feuille; box.classList.toggle('v-ouvert', !!feuille);
    box.querySelectorAll('.v-barre [data-a]').forEach((b) => b.setAttribute('aria-expanded', String(b.dataset.a === feuille)));
    if (feuille === 'terrains') { F.innerHTML = `<h2>${R.some((b) => (b.pb || []).length) ? 'Plan B et terrains proches' : 'Terrains les plus proches'}</h2><p>Ouverture, piste et NOTAM à vérifier.</p><div class="v-sorties"></div><p class="v-hyp"></p><ul class="v-liste"></ul><button type="button" data-a="fermer">Fermer</button>`; affiche(); }
    if (feuille === 'montagne') { F.innerHTML = '<h2>Montagne</h2><p>Altitudes du GPS, comptées 200 ft plus bas. Ton altimètre fait foi.</p><div class="v-mt"></div><button type="button" data-a="fermer">Fermer</button>'; affiche(); }
    if (feuille === 'essence') {
      const q = vue, es = q && legs.length && carburant(q, H(), C.reste(legs, q.k ?? 0, q.p, q.gs).minA); litres = Math.floor(es ? es.la : S.jauge ? S.jauge.L : R[0].bord);
      F.innerHTML = `<h2>Lis tes jauges : total à bord</h2><output class="v-litres" aria-live="polite">${litres} L</output><div class="v-pas">${[-10, -1, 1, 10].map((n) => `<button type="button" data-pas="${n}" aria-label="${n > 0 ? 'Ajouter' : 'Enlever'} ${Math.abs(n)} litre${Math.abs(n) > 1 ? 's' : ''}">${n > 0 ? '+' : '−'}${Math.abs(n)}</button>`).join('')}</div>
        <p class="v-bilan"></p><button type="button" class="v-fort" data-a="lu">Enregistrer</button><button type="button" data-a="fermer">Annuler</button>${sim ? '' : '<div class="v-bat"></div>'}`; bilan(); juge(); batTxt();
    }
    if (feuille === 'batterie') {   // Safari ne donne pas la charge : le pilote la recopie
      const d = A.store.get('batterie', []).pop(); pct = d ? d.p : 50;
      F.innerHTML = `<h2>Charge de l'appareil</h2><p>Recopie le chiffre affiché en haut de l'écran.</p><output class="v-litres" aria-live="polite">${pct} %</output><div class="v-pas">${[-10, -1, 1, 10].map((n) => `<button type="button" data-pct="${n}" aria-label="${n > 0 ? 'Ajouter' : 'Enlever'} ${Math.abs(n)} %">${n > 0 ? '+' : '−'}${Math.abs(n)}</button>`).join('')}</div>
        <button type="button" class="v-fort" data-a="batlu">Enregistrer</button><button type="button" data-a="fermer">Annuler</button>`;
    }
    if (feuille === 'voix') { F.innerHTML = `<h2>Alertes parlées</h2><p>En plus du bip. « Son » coupe les deux.</p><p class="v-voix" role="status" hidden></p>${X ? `${Object.entries(VOIX).map(([k, [t, d]]) => `<button type="button" class="v-regle" data-voix="${k}"><span>${t}<small>${d}</small></span><i></i></button>`).join('')}<button type="button" data-a="essai">Essayer la voix</button>` : ''}<button type="button" data-a="fermer">Fermer</button>`; voixTxt(); }
    if (feuille === 'quitter') F.innerHTML = '<h2>Quitter le mode en vol ?</h2><p>La position, les alertes et le chrono s\'arrêtent.</p><button type="button" class="v-fort" data-a="fermer">Rester en vol</button><button type="button" data-a="sortir">Quitter</button>';
  }
  function bilan() {   // effet de la lecture, avant de l'enregistrer
    const q = vue, k = (q && q.k) ?? 0, b = R[legs[k].et]; $('.v-litres').textContent = `${litres} L`;
    const x = C.essence({ L: litres, min: 0, ff: b.ff, trajet: q ? C.reste(legs, k, q.p, q.gs).minA : b.legs.reduce((s, l) => s + l.dist / l.gs * 60, 0), res: b.res, autres: b.deg + b.wx, plus: S.t0[b.et] ? 0 : b.montee });
    $('.v-bilan').className = `v-bilan${x.etat === 'stop' ? ' v-stop' : x.etat === 'att' ? ' v-att' : ''}`;
    $('.v-bilan').innerHTML = `<b>Autonomie ${PV.hhmm(x.auto)}</b> à ${b.ff} L/h, dont ${PV.hhmm(x.avantRes)} avant la réserve.<br>À l'arrivée ${esc(b.arr)} : <b>${Math.floor(Math.max(0, x.arr))} L</b>, réserve ${b.res} L (${b.resMin} min)${x.etat === 'stop' ? ' <b>non couverte</b>' : x.etat === 'att' ? `, sans tout le dégagement${b.degA ? ` ${esc(b.degA)}` : ''}` : ' couverte'}.`;
  }
  const sonTxt = () => { const b = box && $('[data-a="son"]'); if (!b) return; const on = !S.muet && ctx && ctx.state === 'running'; b.innerHTML = `${svg(on ? 'son' : 'muet')}<span>${on ? 'Son' : S.muet ? 'Son coupé' : 'Activer le son'}</span>`; b.setAttribute('aria-pressed', String(!!on)); };

  function clic(e) {
    const b = e.target.closest('button'), etait = ctx && ctx.state === 'running'; if (!etait && S.on) { debloque().then(sonTxt); if (X) X.debloque(); }   // après un rechargement, le premier toucher remet le son
    if (!b) return;
    if (b.dataset.pas) { litres = Math.max(0, Math.min(999, litres + +b.dataset.pas)); bilan(); return; }
    if (b.dataset.pct) { pct = Math.max(1, Math.min(100, pct + +b.dataset.pct)); $('.v-litres').textContent = `${pct} %`; return; }
    if (b.dataset.voix) { X.bascule(b.dataset.voix); voixTxt(); return; }
    const a = b.dataset.a;
    if (a === 'route' || a === 'libre') partir(a === 'route' ? A.store.get('envolRoute', []) : null);
    else if (a === 'annuler') ferme();
    else if (a === 'si-ok' || a === 'si-fait') { S.si = { ...S.si, [$('.v-si').dataset.id]: a === 'si-ok' ? 1 : 2 }; sauve(true); affiche(); if (a === 'si-fait' && feuille !== 'terrains') $('[data-a="terrains"]').click(); }   // « Je le fais » ouvre les terrains : cap et distance tout de suite
    else if (a === 'proche') K.ouvre('suivi', A.store.get('envolRoute', []));
    else if (a === 'listes') K.ouvre('listes');
    else if (a === 'nuit') choisitNuit(!rouge());
    else if (a === 'rouge' || a === 'couleurs') choisitNuit(a === 'rouge');
    else if (a === 'garder') { S.ciel = ciel(); sauve(true); affiche(); }
    else if (a === 'vu') { if (b.dataset.k === 'essence') { if (S.essence) S.essence.ok = true; } else if (b.dataset.k === 'batterie') S.bat = 2; else if (b.dataset.k === 'mont') { if (montUne) montUne.e.ok = true; } else if (S.vu[b.dataset.k]) S.vu[b.dataset.k].ok = true; sauve(true); affiche(); }
    else if (a === 'trafic') { A.store.set('envolTrafic', !A.store.get('envolTrafic', true)); trafic(); affiche(); }
    else if (a === 'sos') sos();
    else if (a === 'finurg') finUrgence();
    else if (a === 'essai') X.essai();
    else if (a === 'son') { if (etait || S.muet) S.muet = !S.muet; if (S.muet && X) X.tais(); sauve(true); sonTxt(); if (!S.muet) debloque().then(() => { sonTxt(); bip([880]); }); }
    else if (a === 'lu') { S.jauge = { L: litres, t: H() }; S.essence = null; ouvre('essence'); sauve(true); affiche(); }
    else if (a === 'batlu') { window.AWW_sol.note(pct); ouvre('essence'); affiche(); }
    else if (a === 'fermer') ouvre(feuille);
    else if (a === 'sortir') ferme();
    else if (a === 'centre') { suivi = true; b.hidden = true; if (vue) { map.setView(vue.p, Math.max(map.getZoom(), 10), { animate: false }); } }
    else if (a) ouvre(a);
  }
  const glisse = () => { suivi = false; $('[data-a="centre"]').hidden = false; };
  const reveil = () => { if (document.hidden) { sauve(true); return; } allume(); ecoute(); affiche(); };   // Safari coupe la position et la veille quand la page passe derrière
  const allume = () => { if (navigator.wakeLock) navigator.wakeLock.request('screen').then((w) => { if (S.on) veille = w; else w.release(); }).catch(() => {}); };
  const taille = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => requestAnimationFrame(() => { if (!box || !S.on) return; const b = $('.v-bas').getBoundingClientRect(), cote = b.width < innerWidth * .9; document.body.style.setProperty('--v-bas', cote ? '0px' : `${Math.round(b.height)}px`); document.body.style.setProperty('--v-cote', cote ? `${Math.round(b.width)}px` : '0px'); map.invalidateSize({ animate: false }); }));

  function partir(route, reprise) {
    if (!sim && !navigator.geolocation) { alert('Position non disponible sur cet appareil.'); return; }
    if (!reprise) { S = { ...VIDE, t0: {}, vu: {}, mont: [], on: true, route, ciel: S.ciel }; TR = []; ref = null; hist = []; if (X) X.debloque(); debloque().then(() => { sonTxt(); bip([880]); }); }
    R = S.route || []; legs = R.flatMap((b) => b.legs); suivi = true; feuille = '';
    box.className = legs.length ? '' : 'v-libre';
    box.innerHTML = `<button type="button" class="v-trafic" data-a="trafic" hidden></button><button type="button" class="v-alerte" data-a="vu" role="alert" hidden></button><button type="button" class="v-centre" data-a="centre" hidden>Recentrer</button><p class="v-retard" hidden>Position en retard, pas un anticollision</p>
      <section class="v-bas" aria-label="Mode en vol"><div class="v-gps" role="status" hidden></div><div class="v-prop" role="status" hidden></div><div class="v-si" role="status" hidden></div><div class="v-titre"></div><div class="v-vals"></div><div class="v-esp"></div><div class="v-planeur v-esp"></div><div class="v-porte v-esp"></div><div class="v-mont v-esp"></div><div class="v-feuille" hidden></div>
      <div class="v-barre"><button type="button" data-a="terrains">${svg('terrains')}<span>Terrains</span></button>${legs.length ? `<button type="button" data-a="essence">${svg('essence')}<span>Jauges</span></button>` : ''}${R.some((b) => b.mont) ? `<button type="button" data-a="montagne">${svg('mont')}<span>Relief</span></button>` : ''}<button type="button" data-a="son"></button><button type="button" data-a="voix">${svg('voix')}<span>Voix</span></button><button type="button" data-a="nuit">${svg('nuit')}<span>Nuit</span></button><button type="button" data-a="quitter">${svg('quitter')}<span>Quitter</span></button></div>
      <p class="v-note">Aide de secours : ne remplace ni la carte, ni l'estime, ni les instruments, ni la radio.</p></section><button type="button" class="v-sos" data-a="sos" aria-live="polite">Urgence</button><section class="v-urg" role="dialog" aria-modal="true" aria-label="Urgence" hidden></section>`;
    document.body.classList.add('aww-envol'); document.dispatchEvent(new Event('aww-envol')); trafic(); sonTxt(); nuitTxt(); if (taille) taille.observe($('.v-bas'));
    trace = A.L.polyline(TR.length ? TR.map((x) => [x[1], x[2]]) : S.fix ? [S.fix.p] : [], { color: '#1F6FEB', weight: 4, opacity: .8, interactive: false }).addTo(map);
    if (legs.length) ligne = A.L.polyline(R.map((b) => [b.legs[0].a, ...b.legs.map((l) => l.b)]), { color: '#C2188B', weight: 4, interactive: false }).addTo(map);
    traits(); map.on('dragstart', glisse); document.addEventListener('visibilitychange', reveil); window.addEventListener('pagehide', reveil0);
    allume(); ecoute(); chargeEspaces().then(affiche); chargeSi().then(affiche); affiche(); sauve(true); minuteur = setInterval(affiche, 1000);
    if (!sim) K.ouvre('suivi', { discret: true }).then((x) => { suiv = x || null; }).catch(() => {});
    if (!sim) { bat = null; (window.AWW_sol ? Promise.resolve() : K.lire('script', 'src', 'redesign/sol.js')).then(litBatterie).catch((e) => console.warn('batterie', e)); batM = setInterval(litBatterie, 3e5); }
    const ici = box; if (!sim) K.ouvre('groupe', { discret: true, donne: true }).then((g) => { if (g && box === ici && S.on) { ageTxt = g.age; grp = g.vol(); } }).catch(() => {});
  }
  const reveil0 = () => sauve(true);
  function ferme() {
    const vol = !sim && S.on && Object.keys(S.t0).length ? { route: R, trace: TR, jauges: S.jauge } : null, fini0 = sim, etat0 = { jauge: S.jauge, alertes: S.nAl || 0 };
    if (S.on) {
      if (!sim) navigator.geolocation.clearWatch(gps); gps = null; if (suiv) suiv.fin(); suiv = null; if (grp) grp.fin(); grp = null; if (tra) tra.fin(); tra = null; clearInterval(minuteur); clearInterval(batM); bat = null; if (veille) veille.release().catch(() => {}); veille = null;
      [avion, trace, ligne, contour, avions, anneaux].forEach((x) => x && map.removeLayer(x)); avion = trace = ligne = contour = avions = anneaux = null; avionsK = planeK = '';
      map.off('dragstart', glisse); document.removeEventListener('visibilitychange', reveil); window.removeEventListener('pagehide', reveil0); if (taille) taille.disconnect();
      clearTimeout(arme); arme = 0; if (X) X.tais(); if (ctx) ctx.suspend().catch(() => {});
      S = { ...VIDE }; TR = []; sauve(true);
    }
    document.body.classList.remove('aww-envol'); document.dispatchEvent(new Event('aww-envol')); if (box) box.remove(); box = null; vue = null; map.invalidateSize({ animate: false });
    attente = !!vol; sim = null; if (fini0) fini0.fin(etat0); else if (vol) K.ouvre('apres', vol).finally(() => { attente = false; libere(); });   // décollage vu par le GPS : le bilan s'ouvre
  }

  function accueil() {
    const T = A.store.get('envolRoute', []), d = T[0] && new Date(T[0].t), z = T[T.length - 1];
    box.className = 'v-accueil';
    box.innerHTML = `<section class="v-bas" role="dialog" aria-modal="true" aria-label="En vol"><h2>En vol</h2>
      ${T.length ? `<button type="button" class="v-fort" data-a="route">Suivre ${esc(T[0].dep)} → ${esc(z.arr)}<span>${T.length > 1 ? `${T.length} étapes, p` : 'P'}réparation du ${d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' })}, départ ${PV.utc(d)}</span></button>` : '<p>Aucune préparation enregistrée sur cet appareil.</p>'}
      <button type="button" class="${T.length ? '' : 'v-fort'}" data-a="libre">Sans route<span>Position, vitesse, altitude, espaces, terrains proches</span></button>
      <button type="button" data-a="nuit">Écran rouge, pour voler de nuit</button>
      <div class="v-duo"><button type="button" data-a="proche">Prévenir un proche</button><button type="button" data-a="listes">Mes check-lists</button></div>
      <ul><li>Garde cette page affichée : la position et les alertes s'arrêtent si l'écran se verrouille ou si tu changes d'application.</li><li>Tu dois entendre un bip au départ. Sinon, monte le volume et coupe le mode silencieux.</li><li>La voix redit les alertes. Bouton « Voix » : choisir ce qu'elle dit.<b class="v-voix" hidden></b></li><li>Alertes : classes A à D, RMZ, TMZ, zones P, R, D et ZRT des SUP AIP. Les zones créées par NOTAM ne sont pas surveillées.</li><li>L'altitude GPS n'est pas l'altitude au QNH : une marge de 500 ft est gardée.</li></ul>
      <p class="v-note">Aide de secours : ne remplace ni la carte, ni l'estime, ni les instruments, ni la radio.</p><button type="button" data-a="annuler">Fermer</button></section>`; nuitTxt(); voixTxt();
  }
  const chargeVoix = () => (window.AWW_voix ? Promise.resolve() : K.lire('script', 'src', 'redesign/voix.js')).then(() => { X = window.AWW_voix || null; if (X) X.suivre(voixTxt); }).catch((e) => console.warn('voix', e));   // sans ce fichier, le mode en vol marche avec le bip seul
  // vol à blanc : même écran, positions et heure fournies par redesign/blanc.js. Refusé pendant un vrai vol
  window.AWW_envolBlanc = async (route, source) => {
    const g = A.store.get('envol', {}); if (box || (g.on && Date.now() - g.t < H6)) return null;
    await Promise.all([window.AWW_loadPrep(), chargeVoix()]); PV = A.prep; C = PV.envol; sim = source; box = el('div'); box.id = 'envol'; box.addEventListener('click', clic); document.body.append(box); rougit(A.store.get('envolNuit', false)); partir(route);
    return { etat: () => ({ vue, jauge: S.jauge }), ferme };
  };
  window.AWW_envol = async () => {
    if (box) return;
    try { await Promise.all([window.AWW_loadPrep(), chargeVoix()]); } catch (e) { if (/nouvelle version/.test(e.message)) { A.store.set('envolOuvre', 1); location.reload(); return; } throw e; }   // site mis à jour pendant que la page était ouverte : on recharge, puis on rouvre
    if (box) return;
    PV = A.prep; C = PV.envol; box = el('div'); box.id = 'envol'; box.addEventListener('click', clic); document.body.append(box); rougit(A.store.get('envolNuit', false)); A.store.set('envolOuvre', 0);
    const g = A.store.get('envol', {});
    if (g.on && H() - g.t < H6) { S = { ...VIDE, mont: [], ...g }; TR = A.store.get('envolTrace', []); partir(S.route, true); } else { S = { ...VIDE }; accueil(); }
  };
})();
