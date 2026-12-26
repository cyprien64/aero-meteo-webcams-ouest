/* Préparation de vol — comparaison avec le briefing précédent, rappels, surveillance, historique, partage par lien.
 * Chargé après prepavol.js (extras.js), dont il reprend les outils par AWW.prep (PV). Ce qui vit dans un autre fichier s'appelle par PV.nom, au moment de l'appel. */
(() => {
  'use strict';
  const A = window.AWW, PV = A && A.prep;
  if (!PV) return;
  const {
    $, addLog, appFormat, APPS, buildTrip, esc, ETAT, hhmm, localInput, openForm, routeText, run, store, tafAt, tripSummary,
  } = PV;

  // ---------------------------------------------------------------- mise à jour J-1 / J : comparaison avec le briefing précédent (3)
  const snapKey = (b) => `${b.userIds.join('-')}|${b.depT.toISOString().slice(0, 10)}`;
  function makeSnap(b) {
    const nt = (n) => ({ ref: n.ref, t: (n.efr || n.e || '').replace(/\s+/g, ' ').slice(0, 110) });
    return {
      at: Date.now(), dep: b.depT.toISOString(),
      notams: [...b.enroute.map((x) => x.n), ...b.obst.map((x) => x.n), ...b.general, ...b.adNotams.flatMap((x) => x.list)].filter((n) => n && n.ref).map(nt),
      rtba: b.rtba.map((r) => ({ id: r.z.id, slots: r.slots.join(','), conflict: r.conflict })),
      wx: b.wxRoute && b.wxRoute.pts ? b.wxRoute.worst : null,
      alerts: PV.alertsOf(b), min: b.totMin, sum: (() => { const x = tripSummary([b]); return { stop: x.stop, imp: x.imp, wx: x.wx, gust: Math.round(x.gust), fuel: x.fuel, head: x.head }; })(), gramet: b.gramet && !b.gramet.err ? PV.grametSummary(b.gramet, b) : null,
      sups: b.sups.map((x) => x.s.num || x.s.title),
      // pour le rappel à l'ouverture du site (sans recalcul) : TAF et NOTAM des terrains, NOTAM RTBA, formulaire
      ids: [b.f.dep, b.f.arr, b.f.alt].filter(Boolean), title: `${b.f.dep} → ${b.f.arr}`,
      tafs: Object.fromEntries([b.f.dep, b.f.arr, b.f.alt].filter(Boolean).map((id) => [id, (A.tafs[id] || {}).rawTAF || ''])),
      adn: b.adNotams.flatMap((x) => x.list.map((n) => n.ref)), rtban: ((A.NOTAM || {}).fir || []).filter((n) => /RTBA/.test(n.e || '')).map((n) => n.ref),
      form: ETAT.lastForm ? Object.fromEntries(FORM_KEYS.filter((k) => k !== 'time').map((k) => [k, ETAT.lastForm[k]])) : null,
    };
  }
  function snapshotSave(b) {
    try {
      const all = store.get('snaps', {}), k = snapKey(b);
      const prev = (all[k] || []).filter((x, i, l) => !(i === l.length - 1 && Date.now() - x.at < 30 * 6e4));   // recalculs rapprochés : on remplace la dernière photo
      all[k] = [...prev, makeSnap(b)].slice(-4);
      const keys = Object.keys(all); if (keys.length > 30) keys.sort((x, y) => all[x].slice(-1)[0].at - all[y].slice(-1)[0].at).slice(0, keys.length - 30).forEach((x) => delete all[x]);
      store.set('snaps', all);
    } catch (e) { console.warn('snap', e); }
  }
  // TAF modifiés depuis la photo s ; quand(id) : heure de passage au terrain. « add » si le nouveau TAF y est défavorable
  function tafChanges(s, quand) {
    return (s.ids || []).filter((id) => s.tafs && (A.tafs[id] || {}).rawTAF && A.tafs[id].rawTAF !== s.tafs[id]).map((id) => {
      const bad = (tafAt(A.tafs[id], new Date(quand(id))) || {}).bad || [];
      return { k: bad.length ? 'add' : 'info', t: `TAF ${id} ${s.tafs[id] ? 'modifié' : 'publié'}${bad.length ? ` — défavorable : ${bad.slice(0, 2).join(', ')}` : ''}` };
    });
  }
  // rappel : à l'ouverture du site puis toutes les 30 min, compare les navs des 36 prochaines heures (briefing PDF généré) aux données du moment
  function savedChanges() {
    const N = A.NOTAM || {}, out = [];
    if (!Object.keys(A.tafs).length || !((N.fir || []).length || Object.keys(N.ad || {}).length)) return null;   // données pas encore chargées
    for (const [k, list] of Object.entries(store.get('snaps', {}))) {
      const s = list[list.length - 1], dep = Date.parse(s.dep);
      if (!s.tafs || !s.form || !(dep > Date.now() && dep - Date.now() < 36 * 3600e3)) continue;
      const ch = [];
      ch.push(...tafChanges(s, () => dep).map((x) => x.t));   // heure de départ : approximation pour l'arrivée (même demi-journée)
      const adn = new Set(s.adn), nAd = s.ids.flatMap((id) => (N.ad[id] || []).map((n) => n.ref)).filter((r) => !adn.has(r));
      if (nAd.length) ch.push(`${nAd.length} nouveau(x) NOTAM aux terrains (${nAd.slice(0, 3).join(', ')})`);
      const rt = new Set(s.rtban), nRt = (N.fir || []).filter((n) => /RTBA/.test(n.e || '') && !rt.has(n.ref));
      if (nRt.length) ch.push(`${nRt.length} nouvelle(s) activation(s) AZBA`);
      if (ch.length) out.push({ k, s, ch, dep });
    }
    return out;
  }
  function remindCheck() {
    const res = savedChanges(); if (!res) { setTimeout(remindCheck, 20000); return; }
    setTimeout(remindCheck, 30 * 6e4);
    const seen = store.get('remindSeen', {});
    const fresh = res.filter((x) => seen[x.k] !== x.ch.join('|'));
    if (!fresh.length) return;
    const x = fresh[0], txt = `Ta nav ${x.s.title} (${new Date(x.dep).toLocaleString('fr-FR', { weekday: 'short', hour: '2-digit', minute: '2-digit' })}) : ${x.ch.join(', ')}.`;
    document.getElementById('remind-bar')?.remove();
    document.body.insertAdjacentHTML('beforeend', `<div id="remind-bar" class="glass">🔔 ${esc(txt)} <button id="rm-go">Recalculer</button>${'Notification' in window && Notification.permission === 'default' ? '<button id="rm-notif">Me prévenir aussi par notification</button>' : ''}<button class="x" id="rm-x" title="Vu">✕</button></div>`);
    const done = () => { fresh.forEach((y) => { seen[y.k] = y.ch.join('|'); }); store.set('remindSeen', seen); document.getElementById('remind-bar')?.remove(); };
    $('#rm-x').onclick = done;
    $('#rm-go').onclick = () => { done(); store.set('form', { ...store.get('form', {}), ...x.s.form }); openForm(); $('#pf-time').value = localInput(new Date(x.dep)); run(false); };
    if ($('#rm-notif')) $('#rm-notif').onclick = () => Notification.requestPermission().then(() => $('#rm-notif')?.remove());
    if ('Notification' in window && Notification.permission === 'granted' && document.hidden) try { new Notification('Aéro Météo', { body: txt, icon: 'icons/icon192.png' }); } catch { /* navigateur sans notification hors service worker */ }
  }
  setTimeout(remindCheck, 15000);
  // surveillance jusqu'au départ : nav recalculée en arrière-plan toutes les 30 min (page ouverte), alerte si la situation se dégrade
  
  function watchDiff(a, b) {
    const d = [];
    if (b.stop > a.stop) d.push(`${b.stop - a.stop} nouvelle(s) alerte(s) bloquante(s) ⛔`);
    if (b.imp > a.imp) d.push(`${b.imp - a.imp} branche(s) devenue(s) impossible(s) (aucune altitude)`);
    if (b.wx > a.wx) d.push(`météo en route : ${PV.WXTXT[a.wx]} → ${PV.WXTXT[b.wx]}`);
    if (b.azba && !a.azba) d.push('AZBA active sur la route');
    if (b.gust >= 25 && b.gust > a.gust + 5) d.push(`rafales ${Math.round(b.gust)} kt`);
    if (b.fuel > a.fuel + 3) d.push(`carburant +${b.fuel - a.fuel} L (vent)`);
    return d;
  }
  console.assert(watchDiff({ stop: 0, imp: 0, wx: 0, azba: false, gust: 10, fuel: 20 }, { stop: 1, imp: 0, wx: 0, azba: true, gust: 12, fuel: 21 }).length === 2, 'watchDiff');   // sans WXTXT (défini plus bas)
  async function watchTick() {
    if (!ETAT.watch) return;
    if (Date.now() > ETAT.watch.dep) { ETAT.watch = null; return; }
    try {
      const t = await buildTrip(ETAT.watch.f), s2 = tripSummary(t), d = watchDiff(ETAT.watch.base, s2);
      ETAT.watch.base = s2; ETAT.watch.last = new Date();
      if (d.length) {
        const txt = `Ta nav ${ETAT.watch.title} : ${d.join(', ')}.`;
        document.getElementById('remind-bar')?.remove();
        document.body.insertAdjacentHTML('beforeend', `<div id="remind-bar" class="glass">⚠️ ${esc(txt)} <button id="rm-go">Voir</button><button class="x" id="rm-x" title="Vu">✕</button></div>`);
        $('#rm-x').onclick = () => document.getElementById('remind-bar')?.remove();
        $('#rm-go').onclick = () => { document.getElementById('remind-bar')?.remove(); store.set('form', { ...store.get('form', {}), ...ETAT.watch.form }); openForm(); $('#pf-time').value = localInput(new Date(ETAT.watch.dep)); run(false); };
        if ('Notification' in window && Notification.permission === 'granted') try { new Notification('Aéro Météo — météo dégradée', { body: txt, icon: 'icons/icon192.png' }); } catch { /* navigateur sans notifications */ }
      }
    } catch (e) { console.warn('surveillance', e); }
    if (ETAT.watch) ETAT.watch.timer = setTimeout(watchTick, 30 * 6e4);
  }
  function watchToggle(trip, btn) {
    if (ETAT.watch) { clearTimeout(ETAT.watch.timer); ETAT.watch = null; btn.textContent = '🔔 Surveiller jusqu\'au départ'; return; }
    const f = ETAT.lastForm, b0 = trip[0];
    ETAT.watch = { f, form: Object.fromEntries(FORM_KEYS.filter((k) => k !== 'time').map((k) => [k, f[k]])), base: tripSummary(trip), dep: b0.depT.getTime(), title: [b0.f.dep, ...trip.map((x) => x.f.arr)].join(' → ') };
    ETAT.watch.timer = setTimeout(watchTick, 30 * 6e4);
    if ('Notification' in window && Notification.permission === 'default') Notification.requestPermission();
    btn.textContent = '🔕 Arrêter la surveillance';
  }
  function snapshotDiff(b) {
    const list = store.get('snaps', {})[snapKey(b)] || [];
    const old = [...list].reverse().find((x) => Date.now() - x.at > 45 * 6e4);
    if (!old) return null;
    const cur = makeSnap(b), refs = new Set(old.notams.map((n) => n.ref)), now = new Set(cur.notams.map((n) => n.ref));
    const ch = [];
    cur.notams.filter((n) => !refs.has(n.ref)).forEach((n) => ch.push({ k: 'add', t: `Nouveau NOTAM ${n.ref} : ${n.t}` }));
    const gone = old.notams.filter((n) => !now.has(n.ref)).map((n) => n.ref);
    if (gone.length) ch.push({ k: 'del', t: `NOTAM annulés ou expirés : ${gone.join(', ')}` });
    const or = Object.fromEntries(old.rtba.map((r) => [r.id, r]));
    cur.rtba.forEach((r) => { const o = or[r.id]; if (!o || o.slots !== r.slots) ch.push({ k: r.conflict ? 'add' : 'info', t: `AZBA ${r.id} : ${o && o.slots ? o.slots : 'aucun créneau'} → ${r.slots || 'aucun créneau'}${r.conflict ? ' (ACTIVE pendant le vol)' : ''}` }); });
    if (old.wx != null && cur.wx != null && old.wx !== cur.wx) ch.push({ k: cur.wx > old.wx ? 'add' : 'info', t: `Météo en route : ${PV.WXTXT[old.wx]} → ${PV.WXTXT[cur.wx]}` });
    if (old.gramet && cur.gramet && old.gramet !== cur.gramet) ch.push({ k: 'info', t: `GRAMET : ${cur.gramet}` });
    const oa = new Set(old.alerts); cur.alerts.filter((a) => !oa.has(a)).forEach((a) => ch.push({ k: 'add', t: `Nouvelle alerte : ${a}` }));
    const na = new Set(cur.alerts); old.alerts.filter((a) => !na.has(a)).forEach((a) => ch.push({ k: 'info', t: `Alerte levée : ${a}` }));
    const os = new Set(old.sups); cur.sups.filter((x) => !os.has(x)).forEach((x) => ch.push({ k: 'add', t: `Nouveau SUP AIP près de la route : ${x}` }));
    if (Math.abs(cur.min - old.min) >= 3) ch.push({ k: 'info', t: `Temps de vol : ${hhmm(old.min)} → ${hhmm(cur.min)} (vent)` });
    // tendance globale (35) : score du plus grave au moins grave (alertes bloquantes, branches impossibles, météo, rafales, carburant)
    let trend = null;
    if (old.sum && cur.sum) {
      const sc = (x) => x.stop * 100 + x.imp * 50 + x.wx * 20 + Math.max(0, x.gust - 15) * 2 + x.fuel, d = sc(cur.sum) - sc(old.sum);
      trend = d > 5 ? 'dégradation' : d < -5 ? 'amélioration' : 'stable';
      if (cur.sum.gust !== old.sum.gust && Math.abs(cur.sum.gust - old.sum.gust) >= 5) ch.push({ k: cur.sum.gust > old.sum.gust ? 'add' : 'info', t: `Rafales max sur la route : ${old.sum.gust} → ${cur.sum.gust} kt` });
      if (cur.sum.imp !== old.sum.imp) ch.push({ k: cur.sum.imp > old.sum.imp ? 'add' : 'info', t: `Branches sans altitude possible : ${old.sum.imp} → ${cur.sum.imp}` });
    }
    const at = Object.fromEntries([b.depInfo, b.arrInfo, b.altInfo].filter(Boolean).map((t) => [t.id, t.when]));
    return { since: new Date(old.at), list: ch, trend, tafs: tafChanges(old, (id) => at[id] || b.depT) };   // tafs : écran « Je pars » seulement
  }
  function changesHtml(b) {
    if (!b.changes) return '';
    const c = b.changes, when = c.since.toLocaleString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
    return `<h4>Changements depuis le briefing du ${esc(when)}</h4>${c.trend ? `<div class="${c.trend === 'dégradation' ? 'warn' : 'okk'}">${c.trend === 'dégradation' ? '📉 La situation se dégrade' : c.trend === 'amélioration' ? '📈 La situation s\'améliore' : '➡️ Situation stable'} depuis cette préparation.</div>` : ''}${c.list.length ? c.list.map((x) => `<div class="${x.k === 'add' ? 'warn' : 'okk'}">${x.k === 'add' ? '🆕' : x.k === 'del' ? '🗑️' : 'ℹ️'} ${esc(x.t)}</div>`).join('') : '<div class="okk">Aucun changement détecté (NOTAM, AZBA, météo, alertes).</div>'}`;
  }
  // Rappels calendrier J-1 / J (4)
  function exportIcs(b) {
    const route = b.ids.filter((x) => !x.startsWith('DT')).join(' - ');
    const z = (d) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
    const ev = [];
    const veille = new Date(b.depT); veille.setDate(veille.getDate() - 1); veille.setHours(18, 0, 0, 0);
    if (veille > new Date()) ev.push([veille, `Prépa vol ${route} : AZBA + NOTAM + météo (J-1)`, 'Les créneaux AZBA (RTBA) du lendemain sont publiés la veille. Mettre à jour le briefing : bouton Mettre à jour.']);
    const jour = new Date(b.depT.getTime() - 90 * 6e4);
    if (jour > new Date()) ev.push([jour, `Briefing ${route} : mise à jour (J)`, 'METAR/TAF, TEMSI, NOTAM du jour, AZBA, carburant, masse et centrage.']);
    if (!ev.length) { alert('Le vol est trop proche pour programmer des rappels.'); return; }
    const url = location.href.split('#')[0];
    const ics = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Aero Meteo Webcams//FR', ...ev.flatMap(([d, t, desc], i) => ['BEGIN:VEVENT', `UID:${z(d)}-${i}@aero-ouest`, `DTSTAMP:${z(new Date())}`, `DTSTART:${z(d)}`, `DTEND:${z(new Date(d.getTime() + 30 * 6e4))}`,
      `SUMMARY:${t}`, `DESCRIPTION:${desc} ${url}`, 'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${t}`, 'TRIGGER:-PT0M', 'END:VALARM', 'END:VEVENT']), 'END:VCALENDAR'].join('\r\n');
    download(new Blob([ics], { type: 'text/calendar' }), `rappels_${b.userIds[0]}-${b.userIds[b.userIds.length - 1]}.ics`);
  }
  // partage direct (feuille de partage iPhone / iPad) quand le navigateur accepte ce fichier, sinon téléchargement ;
  // navigator.share est appelé sans attente depuis le clic (sinon Safari refuse : geste de l'utilisateur perdu)
  function sendToApp(b, k, btn) {
    const app = APPS.find((a) => a[0] === k) || APPS[0], fmt = appFormat(k), lbl = btn.textContent;
    const say = (t) => { btn.textContent = t; setTimeout(() => { btn.textContent = lbl; }, 5000); };
    if (fmt === 'text') { navigator.clipboard.writeText(routeText(b)).then(() => say('Route copiée ✔ : à ressaisir dans Mach7'), () => say('Copie impossible : recopie la route de l\'onglet Route')); return; }
    const f = fmt === 'fpl' ? PV.fplFile(b) : PV.gpxFile(b), file = new File([f.text], f.name, { type: f.type });
    const save = () => { download(new Blob([f.text], { type: f.type }), f.name); say(`Fichier ${fmt.toUpperCase()} téléchargé : ouvre-le avec ${app[1]}`); };
    if (navigator.canShare && navigator.canShare({ files: [file] })) navigator.share({ files: [file], title: f.name }).then(() => say('Envoyé ✔'), (e) => { if (!e || e.name !== 'AbortError') save(); });
    else save();
  }
  function download(blob, name) {
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 60e3);   // libère la mémoire du fichier une fois le téléchargement lancé
  }


  // ================================================================== historique des préparations (12)
  const HIST_CACHE = 'aww-history';
  const FORM_KEYS = ['dep', 'arr', 'alt', 'wps', 'time', 'reg', 'regime', 'ft', 'res', 'm1', 'm2', 'm3', 'm4', 'fuel', 'aux', 'cor', 'avoid', 'pil', 'immat', 'empty', 'exit', 'entry', 'stages', 'turn', 'refuel', 'stalts', 'share', 'wxres', 'legft', 'rt', 'stload', 'fuelPrice', 'local', 'ldur', 'lrad'];
  function histStart(id, trip) {
    const b = trip[0], f = ETAT.lastForm || b.f;
    const list = store.get('hist', []);
    list.unshift({ id, at: Date.now(), title: [b.f.dep, ...trip.map((x) => x.f.arr)].join(' → '), reg: b.f.ac.reg, dep: b.depT.toISOString(), form: Object.fromEntries(FORM_KEYS.map((k) => [k, f[k]])), files: [] });
    const keep = list.slice(0, 25), drop = list.slice(25);
    store.set('hist', keep);
    if (drop.length && window.caches) caches.open(HIST_CACHE).then(async (c) => { for (const e of drop) for (const n of e.files) await c.delete(`hist/${e.id}/${encodeURIComponent(n)}`); }).catch(() => {});
  }
  async function histSave(id, name, blob) {
    try {
      if (window.caches) await (await caches.open(HIST_CACHE)).put(`hist/${id}/${encodeURIComponent(name)}`, new Response(blob));
      const list = store.get('hist', []), e = list.find((x) => x.id === id);
      if (e && !e.files.includes(name)) { e.files.push(name); store.set('hist', list); }
    } catch (e) { console.warn('historique', e); }
  }
  // ---- nettoyage du stockage de l'appareil (localStorage et caches qui grossissent au fil des navs)
  // listes cochées « check.<immat>.<terrain>.<AAAA-MM-JJ> » de plus de 30 jours -> supprimées
  const oldChecks = (keys, now = Date.now()) => keys.filter((k) => { const m = /^aww\.prep2\.check\..*\.(\d{4}-\d{2}-\d{2})$/.exec(k); return m && now - Date.parse(m[1]) > 30 * 864e5; });
  console.assert(JSON.stringify(oldChecks(['aww.prep2.check.F-HAFF.LFBP.2026-09-01', 'aww.prep2.check.F-HAFF.LFBP.2026-11-25', 'aww.prep2.form'], Date.parse('2026-11-26'))) === '["aww.prep2.check.F-HAFF.LFBP.2026-09-01"]', 'oldChecks');
  async function cleanStorage() {
    try {
      const keys = []; for (let i = 0; i < localStorage.length; i++) keys.push(localStorage.key(i));
      oldChecks(keys).forEach((k) => localStorage.removeItem(k));
      const snaps = store.get('snaps', {}), seen = store.get('remindSeen', {});   // rappels déjà vus d'une nav qui n'existe plus
      store.set('remindSeen', Object.fromEntries(Object.entries(seen).filter(([k]) => k in snaps)));
    } catch (e) { console.warn('nettoyage localStorage', e); }
    if (!window.caches) return;
    try {   // fichiers d'historique dont la préparation a été retirée de la liste
      const ids = new Set(store.get('hist', []).map((e) => String(e.id))), c = await caches.open(HIST_CACHE);
      for (const r of await c.keys()) { const m = /\/hist\/([^/]+)\//.exec(new URL(r.url).pathname); if (m && !ids.has(m[1])) await c.delete(r); }
    } catch (e) { console.warn('nettoyage historique', e); }
    try {   // VAC gardées hors ligne : les 40 dernières suffisent (ordre d'ajout)
      const c = await caches.open('aww-offline-vac'), k = await c.keys();
      for (const r of k.slice(0, Math.max(0, k.length - 40))) await c.delete(r);
    } catch (e) { console.warn('nettoyage VAC', e); }
  }
  setTimeout(cleanStorage, 20000);
  async function histFile(id, name) {
    const r = window.caches && await (await caches.open(HIST_CACHE)).match(`hist/${id}/${encodeURIComponent(name)}`);
    if (!r) { alert('Fichier non disponible sur cet appareil.'); return; }
    const blob = await r.blob();
    if (/\.pdf$/.test(name)) window.open(URL.createObjectURL(new Blob([blob], { type: 'application/pdf' })), '_blank');
    else download(blob, name);
  }
  function redo(e) {   // reprendre une préparation gardée sur l'appareil
    store.set('form', e.form); openForm();
    if (e.form.time && new Date(e.form.time) > new Date()) $('#pf-time').value = e.form.time;
    ['exit', 'entry'].forEach((k) => setTimeout(() => { const el = $('#pf-' + k); if (el && [...el.options].some((o) => o.value === e.form[k])) el.value = e.form[k]; }, 600));
  }
  async function histDel(e) {   // retire cette préparation et ses fichiers
    if (window.caches) { const c = await caches.open(HIST_CACHE); for (const n of e.files) await c.delete(`hist/${e.id}/${encodeURIComponent(n)}`); }
    store.set('hist', store.get('hist', []).filter((h) => h.id !== e.id));
  }
  window.AWW_PILOTE = { histFile, histDel, redo, addLog };   // écran Moi du nouveau graphisme (redesign/moi.js)
  function showHistory() {
    const list = store.get('hist', []);
    A.showPanel('Historique des préparations', list.length ? list.map((e, i) => `
      <div class="hist">
        <div><b>${esc(e.title)}</b> · ${esc(e.reg)}</div>
        <div class="meta">Vol du ${esc(new Date(e.dep).toLocaleString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }))} · préparé le ${esc(new Date(e.at).toLocaleString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }))}</div>
        <div class="row">${e.files.map((n, j) => `<button class="btn" data-hf="${i}:${j}">${/\.pdf$/.test(n) ? '📄 PDF' : '📊 Excel'}${e.files.filter((x) => x.slice(-4) === n.slice(-4)).length > 1 ? ' ' + esc(n.split('_')[2] || '') : ''}</button>`).join('')}
          <button class="btn" data-redo="${i}">Refaire</button><button class="btn" data-del="${i}" title="Retirer ce vol de l'historique">Supprimer</button></div>
      </div>`).join('') + '<p class="meta small-print">Conservé sur cet appareil (25 dernières préparations).</p>' : '<p class="meta">Aucune préparation enregistrée : l\'historique se remplit à chaque génération de PDF ou de log Excel.</p>');
    const body = document.getElementById('detail-body');
    body.querySelectorAll('[data-hf]').forEach((x) => x.addEventListener('click', () => { const [i, j] = x.dataset.hf.split(':').map(Number); histFile(list[i].id, list[i].files[j]); }));
    body.querySelectorAll('[data-redo]').forEach((x) => x.addEventListener('click', () => redo(list[+x.dataset.redo])));
    body.querySelectorAll('[data-del]').forEach((x) => x.addEventListener('click', async () => {
      await histDel(list[+x.dataset.del]); showHistory();
    }));
  }
  if ($('#btn-hist')) $('#btn-hist').addEventListener('click', showHistory);

  // ---------------------------------------------------------------- partage d'une préparation par lien (sans le nom du pilote)
  const SHARE_KEYS = FORM_KEYS.filter((k) => k !== 'pil');
  const b64e = (s) => btoa(unescape(encodeURIComponent(s))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const b64d = (s) => decodeURIComponent(escape(atob(s.replace(/-/g, '+').replace(/_/g, '/'))));
  function shareUrl(f) {
    const o = {};
    SHARE_KEYS.forEach((k) => { if (f[k] !== undefined && f[k] !== '' && f[k] !== null) o[k] = f[k]; });
    if (f.time) o.time = new Date(f.time).toISOString();
    const cfg = window.AWW_CONFIG || {};
    const base = A.IS_EXT || !/^https?:/.test(location.protocol) ? (cfg.liveUrl || '').replace(/\/?$/, '/') + 'map.html' : location.origin + location.pathname;
    return `${base}#vol=${b64e(JSON.stringify(o))}`;
  }
  async function shareFlight(sfx) {
    if (!ETAT.lastForm) return;
    const url = shareUrl(ETAT.lastForm), f = ETAT.lastForm;
    const title = `Vol ${f.dep} → ${[f.arr, ...(f.stages || '').split(/\s+/).filter(Boolean)].join(' → ')} (${f.reg})`;
    let done = '';
    if (navigator.share && /Mobi|iPad|Android/i.test(navigator.userAgent)) { try { await navigator.share({ title, url }); done = 'Lien partagé.'; } catch { /* annulé */ } }
    if (!done) { try { await navigator.clipboard.writeText(url); done = 'Lien copié : colle-le dans un message (WhatsApp, e-mail…).'; } catch { done = 'Copie le lien ci-dessous :'; } }
    const box = document.createElement('div'); box.className = 'okk';
    box.innerHTML = `🔗 ${esc(done)}<input readonly value="${esc(url)}" style="width:100%;margin-top:4px"><span class="meta">Le lien ouvre la même préparation (route, avion, heure, masses) et relance le calcul avec les données du moment. Le nom du pilote n'y figure pas.</span>`;
    box.querySelector('input').addEventListener('click', (e) => e.target.select());   // pas de onclick en ligne : bloqué dans l'extension Chrome
    const btn = $('#pf-share' + sfx); btn.closest('.row').after(box);
  }
  // Ouverture d'un lien partagé : #vol=...
  function openShared() {
    const m = /^#vol=([A-Za-z0-9_-]+)/.exec(location.hash); if (!m) return;
    let o; try { o = JSON.parse(b64d(m[1])); } catch (e) { console.warn('lien de vol illisible', e); return; }
    history.replaceState(null, '', location.pathname + location.search);
    // le lien vient de l'extérieur : nombres en nombres, textes limités aux caractères d'une route (pas de HTML)
    const NUM = ['regime', 'ft', 'res', 'm1', 'm2', 'm3', 'm4', 'fuel', 'aux', 'cor', 'empty', 'turn', 'share', 'wxres', 'fuelPrice', 'ldur', 'lrad'], BOOL = ['refuel', 'rt', 'local'];
    const safe = (k, v) => NUM.includes(k) ? Math.min(Math.max(0, Number(v) || 0), 1e5) : BOOL.includes(k) ? v === true || v === 'true' : String(v).replace(/[^A-Za-z0-9 ./+:-]/g, '').slice(0, 120);
    console.assert(safe('local', false) === false && safe('rt', 'true') === true && safe('stload', 'LFCH:0/0/15') === 'LFCH:0/0/15' && safe('m1', -300) === 0 && safe('ft', 12000) === 12000 && safe('dep', '<b>LFBP') === 'bLFBP', 'lien de vol : types');
    const clean = Object.fromEntries(SHARE_KEYS.filter((k) => k in o && k !== 'time').map((k) => [k, safe(k, o[k])]));
    store.set('form', { ...store.get('form', {}), ...clean });
    openForm();
    const t = o.time ? new Date(o.time) : null;
    if (t && !isNaN(t)) $('#pf-time').value = localInput(t > new Date(Date.now() - 3600e3) ? t : (() => { const n = new Date(Date.now() + 3600e3); n.setMinutes(0, 0, 0); return n; })());
    $('#pf-prog').textContent = 'Préparation reçue par lien : calcul en cours…';
    setTimeout(() => {
      ['exit', 'entry'].forEach((k) => { const el = $('#pf-' + k); if (el && o[k] && [...el.options].some((x) => x.value === o[k])) el.value = o[k]; });
      run(false);
    }, 900);
  }
  // après tous les fichiers de la préparation, dont les écrans du nouveau graphisme : ouvert trop tôt, le vol partagé gardait l'ancien formulaire
  setTimeout(() => { if (window.AWW_loadPrep) window.AWW_loadPrep().then(openShared, openShared); else openShared(); }, 300);

  Object.assign(PV, {
    changesHtml, download, exportIcs, FORM_KEYS, histSave, histStart, redo, sendToApp, shareFlight, snapshotDiff, snapshotSave, watchToggle,
  });
})();
