/* Guide du passager, sur sa page (passager.html) : la liste des lieux, leur lecture à voix haute, et l'annonce du bon lieu au bon moment avec le GPS du téléphone.
   La position reste dans le téléphone : la page n'a le droit d'écrire à personne. Lieux : { nom, p, km, txt, t, c } vérifiés par passager-page.js. */
(function () {
  const $ = (s) => document.querySelector(s), rad = Math.PI / 180;
  const km = (a, b) => Math.hypot((b[1] - a[1]) * Math.cos((a[0] + b[0]) / 2 * rad), b[0] - a[0]) * 111.2, cap = (a, b) => (Math.atan2((b[1] - a[1]) * Math.cos((a[0] + b[0]) / 2 * rad), b[0] - a[0]) / rad + 360) % 360;
  const ou = (p, trk, x) => { const d = km(p, x), a = ((cap(p, x) - trk + 540) % 360) - 180; return d < 1 ? 'Juste en dessous' : Math.abs(a) > 130 ? '' : Math.abs(a) < 20 ? 'Devant' : a < 0 ? 'À gauche' : 'À droite'; };   // '' : déjà derrière
  // lieu à montrer maintenant : le plus proche, relativement à sa portée, pas encore montré et pas derrière
  const vu = (L, p, trk, deja) => L.filter((x) => !deja.has(x.nom) && km(p, x.p) <= x.km * .8 && ou(p, trk, x.p)).sort((a, b) => km(p, a.p) / a.km - km(p, b.p) / b.km)[0] || null;
  console.assert(Math.abs(km([44, 0], [45, 0]) - 111.2) < .1 && ou([44, 0], 0, [44, -.1]) === 'À gauche' && ou([44, 0], 0, [44.1, .01]) === 'Devant' && ou([44, 0], 90, [43.9, 0]) === 'À droite' && ou([44, 0], 0, [43.9, 0]) === '' && ou([44, 0], 0, [44.001, 0]) === 'Juste en dessous'
    && vu([{ nom: 'a', p: [44.05, .05], km: 10 }, { nom: 'b', p: [44.3, .1], km: 60 }], [44, 0], 0, new Set(['a'])).nom === 'b' && !vu([{ nom: 'a', p: [44.2, 0], km: 10 }], [44, 0], 0, new Set()), 'guide du passager : côté et choix du lieu');

  window.AWW_passagerVisite = (L, heure) => {
    const COTE = { g: 'À gauche', d: 'À droite', s: 'Juste en dessous' }, S = window.speechSynthesis, el = (t, c, x) => { const e = document.createElement(t); if (c) e.className = c; if (x) e.textContent = x; return e; };
    const parle = (t) => { if (!S || !window.SpeechSynthesisUtterance) return; S.cancel(); const u = new SpeechSynthesisUtterance(t); u.lang = 'fr-FR'; S.speak(u); };
    L.forEach((x) => { const li = el('li'), h = el('h3', '', x.nom), b = el('button', 'petit', 'Écouter'), a = el('a', '', 'Lire l\'article'); b.type = 'button'; b.addEventListener('click', () => parle(`${COTE[x.c]}, ${x.nom}. ${x.txt}`)); a.href = `https://fr.wikipedia.org/wiki/${encodeURIComponent(x.nom.replace(/ /g, '_'))}`; a.target = '_blank'; a.rel = 'noopener noreferrer';
      const pied = el('p', 'pied'); if (S) pied.append(b); pied.append(a); li.append(h, el('p', 'cote', `${COTE[x.c]}, vers ${heure(x.t)}`), el('p', '', x.txt), pied); $('#lieux').append(li); });
    const deja = new Set(), M = $('#maintenant'), E = $('#suivi'), B = $('#suis'); let veille = null, guet = null, der = null, trk = null, t0 = 0;
    const montre = (x, cote) => { deja.add(x.nom); t0 = Date.now(); M.textContent = ''; M.append(el('p', 'cote', cote), el('p', 'gros', x.nom), el('p', '', x.txt)); M.hidden = false; if ($('#voix').checked) parle(`${cote}, ${x.nom}. ${x.txt}`); };
    const fixe = (g) => { const p = [g.coords.latitude, g.coords.longitude], t = g.timestamp; if (g.coords.accuracy > 2000) return;
      if (der && km(der.p, p) > .3) { const v = km(der.p, p) / ((t - der.t) / 36e5); trk = v > 70 ? cap(der.p, p) : null; der = { p, t }; } else if (!der) der = { p, t };   // 70 km/h : en vol, pas au roulage
      E.textContent = trk == null ? 'J\'attends le décollage.' : 'Je te dis quoi regarder. Laisse cette page ouverte.'; if (trk == null || Date.now() - t0 < 45000) return; const x = vu(L, p, trk, deja); if (x) montre(x, ou(p, trk, x.p)); };
    const allume = () => { if (guet != null && !document.hidden && navigator.wakeLock) navigator.wakeLock.request('screen').then((w) => { veille = w; }).catch(() => {}); };
    const arrete = (m) => { if (guet != null) navigator.geolocation.clearWatch(guet); guet = null; if (veille) veille.release().catch(() => {}); veille = null; if (S) S.cancel(); B.textContent = 'Me dire quoi regarder'; E.textContent = m || ''; };
    if (!navigator.geolocation) B.hidden = true;
    B.addEventListener('click', () => { if (guet != null) { arrete(); return; } if ($('#voix').checked) parle('Je te dirai quoi regarder.');   // Safari ne parle qu'après un appui
      B.textContent = 'Arrêter'; E.textContent = 'Je cherche ta position…'; der = trk = null; guet = navigator.geolocation.watchPosition(fixe, (e) => { if (e.code === 1) arrete('Position refusée : suis la liste, dans l\'ordre du vol.'); else E.textContent = 'Pas de position : tiens le téléphone près de la vitre.'; }, { enableHighAccuracy: true, maximumAge: 2000 }); allume(); });
    document.addEventListener('visibilitychange', allume); if (!S) $('#voix').closest('label').hidden = true;
    const H = $('#horsligne'); H.textContent = 'Garde cette page ouverte avant de monter dans l\'avion.';
    if (navigator.serviceWorker) navigator.serviceWorker.register('passager-sw.js', { scope: 'passager.html' }).then(() => navigator.serviceWorker.ready).then(() => { H.textContent = 'Prêt : cette page marche sans réseau, même en mode avion.'; }).catch(() => {});
    $('#guide').hidden = false;
  };
})();
