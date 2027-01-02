/* Film du vol : la trace GPS d'un vol fait, survolée en 3D (moteur de redesign/survol.js) et enregistrée en vidéo sur l'appareil. Rien n'est envoyé par le site.
   L'enregistrement attend quand une photo du sol manque : le film ne montre pas de sol flou. Un trou du GPS est relié en ligne droite. */
(function () {
  const A = window.AWW; if (!A) return;
  const { esc } = A, PIED = .3048, R = Math.PI / 180, serre = (v, a, b) => Math.max(a, Math.min(b, v)), FPS = 30;
  const nm = (a, b) => Math.hypot((b.la - a.la) * 60, (b.lo - a.lo) * 60 * Math.cos((a.la + b.la) / 2 * R));

  // ---------- trace → route du survol : un point tous les 0,15 NM au moins, altitude lissée ; lieux : terrains et points de la route passés à moins de 1,5 NM
  function prepare(d) {
    const B = (d.trace || []).filter((p) => p && [p[0], p[1], p[2]].every((v) => v != null && Number.isFinite(+v))).map((p) => ({ t: +p[0], la: +p[1], lo: +p[2], ft: p[3] == null || !Number.isFinite(+p[3]) ? null : +p[3] })), L = [];
    for (const p of B) { const q = L[L.length - 1]; if (!q) { L.push({ ...p, x: 0 }); continue; } const e = nm(q, p); if (e >= .15) L.push({ ...p, x: q.x + e }); }
    if (L.length < 4 || L[L.length - 1].x < 1) return null;
    const connus = L.filter((p) => p.ft != null), sansAlt = !connus.length;
    L.forEach((p, i) => { const V = L.slice(Math.max(0, i - 2), i + 3).map((q) => q.ft).filter((v) => v != null); p.h = V.length ? V.reduce((s, v) => s + v, 0) / V.length : sansAlt ? null : connus.reduce((m, q) => (Math.abs(q.x - p.x) < Math.abs(m.x - p.x) ? q : m)).ft; });
    const TOT = L[L.length - 1].x, lieux = [], T = d.terrains || [];
    const pres = (q) => L.reduce((m, p) => { const e = nm(p, q); return e < m.e ? { e, x: p.x } : m; }, { e: 9e9, x: 0 });
    T.forEach((a) => { const m = pres(a); if (m.e < 3) lieux.push({ n: a.nom, x: m.x, t: 1 }); });
    (d.points || []).forEach((a) => { const m = pres(a); if (m.e < 1.5 && !lieux.some((y) => Math.abs(y.x - m.x) < 1.5)) lieux.push({ n: a.nom, x: m.x }); });
    const S = L.map((p, i) => { const a = L[Math.max(0, i - 1)], c = L[Math.min(L.length - 1, i + 1)], gs = c.t > a.t ? serre((c.x - a.x) / ((c.t - a.t) / 36e5), 20, 250) : 90; return { x: p.x, la: p.la, lo: p.lo, t: p.t, h: p.h, ft: 1e5, tc: 0, l: { gs, tc: 0, tm: 0 } }; });
    return { S, TOT, lieux, sansAlt, milieu: [(Math.min(...L.map((p) => p.la)) + Math.max(...L.map((p) => p.la))) / 2, (Math.min(...L.map((p) => p.lo)) + Math.max(...L.map((p) => p.lo))) / 2], t: L[Math.floor(L.length / 2)].t, max: sansAlt ? null : Math.max(...connus.map((p) => p.ft)) };
  }
  // départ et arrivée en douceur : part du trajet faite à la part u du temps
  const allure = (u) => serre(u - .5 * Math.sin(2 * Math.PI * u) / (2 * Math.PI), 0, 1);
  console.assert((() => { const T = Array.from({ length: 60 }, (_, i) => [i * 1e4, 43 + i * .005, -.4, i === 3 ? null : 1000 + i * 10]), p = prepare({ trace: T, terrains: [{ nom: 'A', la: 43, lo: -.4 }, { nom: 'Loin', la: 45, lo: 0 }], points: [{ nom: 'P', la: 43.15, lo: -.41 }] });
    return p && Math.abs(p.TOT - 17.7) < .1 && p.lieux.length === 2 && p.lieux[0].x === 0 && Math.abs(p.lieux[1].x - 9) < .4 && p.S.every((q) => q.h > 900) && Math.abs(p.S[5].l.gs - 108) < 2 && p.max === 1590 && !prepare({ trace: T.slice(0, 2) }) && prepare({ trace: T.map((q) => q.slice(0, 3)) }).sansAlt && allure(0) === 0 && allure(1) === 1 && allure(.5) === .5; })(), 'film : trace, lieux, allure');

  window.AWW_film = function (z, d, { duree } = {}) {
    const P = prepare(d), sait = typeof MediaRecorder === 'function' && !!HTMLCanvasElement.prototype.captureStream;
    if (!P || !sait) { z.innerHTML = `<p class="p-vide" role="alert">${P ? 'Ce navigateur ne sait pas créer de vidéo. Essaie avec Safari ou Chrome à jour.' : 'Trace GPS trop courte pour un film : il faut au moins 1 NM.'}</p>`; return null; }
    let ferme = null, stop = false, url = null; const $ = (s) => z.querySelector(s), date = new Date(+d.date || P.t).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
    const TYPE = ['video/mp4;codecs=avc1.640028', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm'].find((t) => MediaRecorder.isTypeSupported(t)) || '', ext = /mp4/.test(TYPE) ? 'mp4' : 'webm', D = duree || serre(16 + P.TOT * .35, 18, 42);
    function accueil() {
      z.innerHTML = `<section class="p-carte"><h3>${esc(d.titre)}</h3><p>Une vidéo de ${Math.round(D + 7)} secondes : ton trajet GPS survolé en 3D, avec les lieux, l'heure et l'altitude.</p><div class="p-actes"><button type="button" class="p-bt p-fort" data-f="haut">Créer pour téléphone</button><button type="button" class="p-bt p-fort" data-f="large">Créer pour grand écran</button></div></section>
        <section class="p-carte"><h3>À savoir</h3><ul class="u-l"><li>Compte une à trois minutes, avec du réseau. Garde cet écran ouvert.</li><li>La vidéo montre ton trajet exact, la date et l'heure. Elle reste sur ton appareil tant que tu ne l'envoies pas.</li><li>Le film n'a pas de son.${P.sansAlt ? ' L\'altitude n\'a pas été enregistrée : l\'avion est dessiné à hauteur fixe.' : ''} Un trou du GPS est relié en ligne droite. Le ciel est une illustration.</li></ul></section>`;
    }
    function film(haut) {
      const L = haut ? 720 : 1280, H = haut ? 1280 : 720, k = haut ? 1.12 : 1; stop = false;
      z.innerHTML = `<div class="f-film"><canvas class="f-sortie" width="${L}" height="${H}" role="img" aria-label="Aperçu du film"></canvas><p class="f-etat" role="status">Chargement du relief…</p><div class="p-actes"><button type="button" class="p-bt" data-f="non">Arrêter</button></div><div class="f-moteur" hidden></div></div>`;
      const out = $('.f-sortie'), g = out.getContext('2d'), vieux = document.createElement('canvas'), etat = $('.f-etat'), dit = (t) => { etat.textContent = t; }; vieux.width = L; vieux.height = H; let fondu = 0, phase = 0, fini = 0, api = null;
      const texte = (t, x, y, px, gras = 700, al = 1) => { g.font = `${gras} ${Math.round(px * k)}px Inter, system-ui, sans-serif`; g.globalAlpha = al; g.fillStyle = '#fff'; g.fillText(t, x, y); g.globalAlpha = 1; };
      const voile = (y0, y1, a0, a1) => { const r = g.createLinearGradient(0, y0, 0, y1); r.addColorStop(0, `rgba(8,14,30,${a0})`); r.addColorStop(1, `rgba(8,14,30,${a1})`); g.fillStyle = r; g.fillRect(0, Math.min(y0, y1), L, Math.abs(y1 - y0)); };
      // appelé par le survol juste après son dessin : image, noms des lieux, textes
      const apres = (q, M) => {
        if (!api) return; g.textAlign = 'left'; g.drawImage(api.cv, 0, 0, L, H); const m = 44 * k, pj = window.AWW_3d.projette, pris = [];
        P.lieux.filter((y) => phase !== 1 || Math.abs(y.x - q.x) < 9).sort((a, c) => (c.t || 0) - (a.t || 0)).forEach((y) => { const s = pj(M, [y.p[0] * 1852, y.p[1] * 1852, y.p[2] * PIED]); if (!s || Math.abs(s[0]) > .9 || Math.abs(s[1]) > .8) return; const px = (s[0] + 1) / 2 * L, py = (1 - s[1]) / 2 * H - 26; if (pris.some((v) => Math.abs(v[0] - px) < 190 && Math.abs(v[1] - py) < 48)) return; pris.push([px, py]); g.font = `600 ${Math.round(24 * k)}px Inter, system-ui, sans-serif`; const w = g.measureText(y.n).width + 30, x0 = serre(px - w / 2, 8, L - w - 8); g.fillStyle = 'rgba(12,20,40,.82)'; g.beginPath(); if (g.roundRect) g.roundRect(x0, py - 32, w, 42, 21); else g.rect(x0, py - 32, w, 42); g.fill(); g.fillStyle = '#fff'; g.fillText(y.n, x0 + 15, py - 3); });
        if (phase === 0) { voile(0, H * .45, .72, 0); titre(d.titre, m, m + 62 * k); texte(date, m, m + 112 * k + (titre.n - 1) * 62 * k, 30, 500); }
        else if (phase === 1) { voile(H, H * .76, .75, 0); const h = new Date(q.t).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }); texte(h, m, H - m - 14, 46); if (!P.sansAlt) { g.textAlign = 'right'; texte(`${(Math.round(q.h / 50) * 50).toLocaleString('fr-FR')} ft`, L - m, H - m - 14, 46); g.textAlign = 'left'; } g.fillStyle = 'rgba(255,255,255,.35)'; g.fillRect(m, H - m + 8, L - 2 * m, 6); g.fillStyle = '#fff'; g.fillRect(m, H - m + 8, (L - 2 * m) * q.x / P.TOT, 6); }
        else { voile(H, H * .5, .85, 0); const F = [d.distance, d.duree, P.max != null && `${(Math.round(P.max / 50) * 50).toLocaleString('fr-FR')} ft au plus haut`].filter(Boolean); titre(d.titre, m, H - m - 120 * k - (F.length > 2 && haut ? 40 * k : 0)); if (haut && F.length > 2) { texte(F.slice(0, 2).join(' · '), m, H - m - 88 * k, 32, 600); texte(F[2], m, H - m - 46 * k, 32, 600); } else texte(F.join(' · '), m, H - m - 52 * k, 34, 600); texte('Aéro Météo. Photos IGN, relief Mapzen', m, H - m + 6, 20, 500, .85); }
        if (fondu > 0) { g.globalAlpha = fondu; g.drawImage(vieux, 0, 0); g.globalAlpha = 1; }
      };
      // titre sur une ou deux lignes ; en bas de l'image, la deuxième ligne monte
      function titre(t, x, y) { g.font = `700 ${Math.round(56 * k)}px Inter, system-ui, sans-serif`; const M = t.split(' '), G = ['']; M.forEach((w) => { const e = `${G[G.length - 1]} ${w}`.trim(); if (g.measureText(e).width > L - 2 * x && G[G.length - 1]) G.push(w); else G[G.length - 1] = e; }); const V = G.slice(0, 2); titre.n = V.length; V.forEach((s, i) => texte(s, x, y + (y > H / 2 ? i - V.length + 1 : i) * 62 * k, 56)); }
      const pret = async (a) => {
        api = a; await document.fonts?.load?.('700 40px Inter').catch(() => {}); dit('Chargement des photos du sol…'); await a.photos(); if (stop) return;
        const flux = out.captureStream(FPS), rec = new MediaRecorder(flux, { ...(TYPE ? { mimeType: TYPE } : {}), videoBitsPerSecond: 5e6 }), M = []; rec.ondataavailable = (e) => { if (e.data && e.data.size) M.push(e.data); }; rec.onerror = () => { stop = true; dit('L\'enregistrement s\'est arrêté. Réessaie.'); };
        rec.onstop = () => { flux.getTracks().forEach((t) => t.stop()); if (fini) rendu(new Blob(M, { type: (TYPE || rec.mimeType).split(';')[0] })); };
        const l = serre(P.TOT * 38, 1100, 2600), A0 = duree ? .8 : 3.5, Z0 = duree ? .8 : 3.5, FIN = A0 + D + Z0, cap = (x) => { const u = a.en(Math.max(0, x - 1.2)).p, v = a.en(Math.min(P.TOT, x + 1.2)).p; return Math.atan2(v[0] - u[0], v[1] - u[1]) / R; }; let t = 0, avant = 0, lisse = null;
        const image = () => {
          const p = t < A0 ? 0 : t < A0 + D ? 1 : 2; if (p !== phase) { vieux.getContext('2d').drawImage(out, 0, 0); phase = p; fondu = 1; }
          if (p !== 1) { a.va(p ? P.TOT : 0, { vue: 'haut', az: (p ? 14 : -10) + (p ? t - A0 - D : t) * 4, inc: 4, zoom: .95 }); return; }
          const x = allure((t - A0) / D) * P.TOT, c = cap(x); lisse = lisse == null ? c : lisse + (((c - lisse + 540) % 360) - 180) * .05; a.va(x, { vue: 'suite', az: lisse - a.avion(x).cap + 16 * Math.sin(t * .35), inc: 8, zoom: l / 26 });
        };
        const pas = (ms) => new Promise((r) => { setTimeout(r, ms); }), trame = () => new Promise((r) => { requestAnimationFrame(r); });
        image(); rec.start(1000);
        while (t < FIN && !stop && !a.fini()) {
          const now = await trame(), dt = avant ? Math.min(.1, (now - avant) / 1000) : 0; avant = now; if (stop) break;
          if (document.hidden) { if (rec.state === 'recording') rec.pause(); await pas(200); avant = 0; continue; }
          if (phase === 1 && a.besoin()) { if (rec.state === 'recording') rec.pause(); for (let n = 0; n < 12 && !stop && a.besoin(); n++) await a.charge(); avant = 0; continue; }
          if (rec.state === 'paused') { rec.resume(); avant = 0; } t += dt; fondu = Math.max(0, fondu - dt / .7); image(); dit(`Création du film… ${Math.min(99, Math.round(t / FIN * 100))} %`);
        }
        fini = !stop && !a.fini(); if (rec.state !== 'inactive') rec.stop();
      };
      const moteur = $('.f-moteur'); window.AWW_survol(moteur, [], { film: { ...P, L, H, apres, pret } }).then((f) => { if (!f) { dit('Cet appareil ne permet pas la vue en 3D.'); return; } if (stop) f(); else ferme = f; const e = moteur.querySelector('.s-etat'), voir = () => { if (!api || e.classList.contains('s-non')) dit(e.textContent); }; new MutationObserver(voir).observe(e, { childList: true, characterData: true, subtree: true }); });
    }
    const coupe = () => { stop = true; if (ferme) ferme(); ferme = null; };
    function rendu(blob) {
      coupe(); if (!z.isConnected) return; if (url) URL.revokeObjectURL(url); url = URL.createObjectURL(blob); const f = new File([blob], `vol-${new Date(P.t).toISOString().slice(0, 10)}.${ext}`, { type: blob.type }), part = !!(navigator.canShare && navigator.canShare({ files: [f] }));
      z.innerHTML = `<div class="f-film"><video class="f-sortie" controls playsinline src="${url}"></video><div class="p-actes">${part ? '<button type="button" class="p-bt p-fort" data-f="envoie">Envoyer</button>' : ''}<a class="p-bt${part ? '' : ' p-fort'}" download="${esc(f.name)}" href="${url}">Enregistrer</a><button type="button" class="p-bt" data-f="encore">Refaire</button></div><p class="f-etat" role="status">Ton film est prêt : ${(blob.size / 1048576).toFixed(1).replace('.', ',')} Mo.${ext === 'webm' ? ' Ce navigateur crée un fichier WebM : certains iPhone ne le lisent pas.' : ''}</p></div>`;
      film.fichier = f;
    }
    z.onclick = (e) => {
      const b = e.target.closest('[data-f]'); if (!b) return; const a = b.dataset.f;
      if (a === 'haut' || a === 'large') film(a === 'haut'); else if (a === 'non' || a === 'encore') { coupe(); accueil(); }
      else if (a === 'envoie') navigator.share({ files: [film.fichier], title: d.titre }).catch((x) => { if (x.name !== 'AbortError') $('.f-etat').textContent = 'Envoi impossible ici. Enregistre le film, puis envoie-le depuis ton appareil.'; });
    };
    accueil(); return () => { coupe(); if (url) URL.revokeObjectURL(url); z.onclick = null; };
  };
  window.AWW_film.prepare = prepare;
})();
