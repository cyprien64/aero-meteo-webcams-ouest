/* Page du passager (redesign/passager.html) : lit ce que le pilote a mis dans le lien. Tout est vérifié, et posé comme du texte, jamais comme du code. */
(function () {
  const $ = (s) => document.querySelector(s), APP = { lunettes: 'Des lunettes de soleil', veste: 'Une veste, même s\'il fait beau', sac: 'Un petit sac souple', eau: 'De l\'eau', papiers: 'Une pièce d\'identité' }, TZ = 'Europe/Paris';
  const mot = (x, n) => String(x ?? '').replace(/\s+/g, ' ').trim().slice(0, n), date = (x) => (Number.isFinite(x) && x > 1.7e12 && x < 4e12 ? x : null);
  function lis(hash) {
    try {
      const m = /^#v=([\w-]{20,4000})$/.exec(hash), o = m && JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(m[1].replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0))));
      if (!o || o.v !== 1 || !date(o.r) || !Array.isArray(o.e)) return null;
      const e = o.e.slice(0, 7).map((x) => ({ vers: mot(x[0], 60), dep: date(x[1]), arr: date(x[2]) })); if (!e.length || e.some((x) => !x.vers || !x.dep || !x.arr)) return null;
      const p = Array.isArray(o.p) && Math.abs(+o.p[0]) <= 90 && Math.abs(+o.p[1]) <= 180 ? [+o.p[0], +o.p[1]] : null;
      return { nom: mot(o.n, 30) || 'ton pilote', r: o.r, lieu: mot(o.l, 80), de: mot(o.d, 60), p, e, app: (Array.isArray(o.a) ? o.a : []).filter((k) => Object.hasOwn(APP, k)), mot: mot(o.m, 200) };
    } catch { return null; }
  }
  const jour = (t) => new Date(t).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: TZ }), heure = (t) => new Date(t).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', timeZone: TZ }).replace(':', '\u00a0h\u00a0');
  const li = (ul, L) => L.forEach((t) => { const x = document.createElement('li'); x.textContent = t; $(ul).append(x); });
  const v = lis(location.hash); window.addEventListener('hashchange', () => location.reload());
  if (!v) { $('#titre').textContent = 'Ce lien n\'est pas complet. Demande à ton pilote de te le renvoyer.'; return; }
  const aero = `Aérodrome de ${v.de}`;
  $('#titre').textContent = `Ton vol avec ${v.nom}`; document.title = `Ton vol avec ${v.nom}`;
  $('#quand').textContent = `${jour(v.r)}, ${heure(v.r)}`; $('#lieu').textContent = `${aero}${v.lieu ? `. ${v.lieu}` : ''}`; $('#mot').textContent = v.mot; $('#mot').hidden = !v.mot;
  li('#etapes', v.e.map((x, i) => `${i ? v.e[i - 1].vers : v.de} → ${x.vers} : départ vers ${heure(x.dep)}, arrivée vers ${heure(x.arr)}${jour(x.dep) !== jour(v.r) ? `, le ${jour(x.dep)}` : ''}`)); li('#apporter', v.app.length ? v.app.map((k) => APP[k]) : ['Rien de spécial']);
  if (v.p) $('#route').href = /iPhone|iPad|Macintosh/.test(navigator.userAgent) ? `https://maps.apple.com/?daddr=${v.p.join(',')}` : `https://www.google.com/maps/dir/?api=1&destination=${v.p.join(',')}`; else $('#route').hidden = true;
  $('#agenda').addEventListener('click', () => {
    const z = (t) => new Date(t).toISOString().replace(/[-:]|\.\d{3}/g, ''), t = (s) => s.replace(/([\\;,])/g, '\\$1');
    const f = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Aero Meteo//Passager//FR', 'BEGIN:VEVENT', `UID:${v.r}-${v.e[0].dep}@aero-meteo`, `DTSTAMP:${z(Date.now())}`, `DTSTART:${z(v.r)}`, `DTEND:${z(Math.max(v.r + 36e5, v.e[v.e.length - 1].arr))}`, `SUMMARY:${t(`Vol avec ${v.nom}`)}`, `LOCATION:${t(`${aero}${v.lieu ? `, ${v.lieu}` : ''}`)}`, 'END:VEVENT', 'END:VCALENDAR', ''].join('\r\n');
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([f], { type: 'text/calendar' })); a.download = 'vol.ics'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 6e4);
  });
  $('#vol').hidden = false;
})();
