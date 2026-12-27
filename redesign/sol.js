/* « Test au sol » : GPS, son, voix, écran allumé, notifications, copies sans réseau et autonomie de la batterie, avant de partir. Rien n'est envoyé ; seules les lectures de batterie sont gardées sur l'appareil. */
(function () {
  const A = window.AWW, K = window.AWW_kit; if (!A || !K) return;
  const { esc, store } = A, MIN = 6e4, RESTE = 10, MARGE = 30;   // on s'arrête de compter à 10 % ; 30 min de marge après le vol
  const hm = (m) => { const x = Math.max(0, Math.floor(m)); return x < 60 ? `${x} min` : `${Math.floor(x / 60)} h ${String(x % 60).padStart(2, '0')}`; };
  // lectures [{t, p}] -> minutes avant 10 %, d'après la baisse depuis la dernière charge ; null tant qu'il n'y a pas 15 min et 2 points d'écart.
  // L'appareil arrondit : la baisse est comptée 1 point de plus, l'autonomie est donc plutôt courte
  function autonomie(L, now = Date.now()) {
    const l = L.filter((x) => now - x.t < 12 * 36e5).sort((a, b) => a.t - b.t); let i = l.length - 1; if (i < 0) return null; while (i > 0 && l[i - 1].p >= l[i].p) i--;
    let v = 0; const b = l[l.length - 1]; for (; i < l.length; i++) for (let j = i + 1; j < l.length; j++) { const dt = (l[j].t - l[i].t) / MIN, dp = l[i].p - l[j].p; if (dt >= 15 && dp >= 2) v = Math.max(v, (dp + 1) / dt); }   // la baisse la plus rapide : un repos avant le vol ne la cache pas
    return v ? Math.max(0, (b.p - RESTE) / v - (now - b.t) / MIN) : null;
  }
  console.assert((() => { const f = (...l) => autonomie(l.map(([m, p]) => ({ t: m * MIN, p })), l[l.length - 1][0] * MIN); return f([0, 80]) === null && f([0, 80], [10, 75]) === null && f([0, 80], [30, 79]) === null && f([0, 80], [30, 71]) === 183 && f([0, 60], [5, 100], [35, 91]) === 243 && f([0, 20], [30, 9]) === 0 && f([0, 48], [150, 46], [180, 35]) === 62.5 && autonomie([{ t: 0, p: 80 }, { t: 30 * MIN, p: 71 }], 60 * MIN) === 153 && autonomie([{ t: 0, p: 80 }, { t: 30 * MIN, p: 71 }], 900 * MIN) === null; })(), 'autonomie : batterie');
  // batterie face au temps de vol restant : 0 suffit, 1 juste ou inconnu, 2 trop court
  function face(aut, vol) {
    if (vol == null) return { lv: 1, txt: aut == null ? 'autonomie pas encore connue' : `encore ${hm(aut)} environ. Prépare un vol pour comparer` };
    if (aut == null) return { lv: 1, txt: `vol de ${hm(vol)} : autonomie pas encore connue` };
    return aut < vol ? { lv: 2, txt: `trop court : ${hm(aut)} d'autonomie pour ${hm(vol)} de vol` } : aut < vol + MARGE ? { lv: 1, txt: `juste : ${hm(aut)} d'autonomie pour ${hm(vol)} de vol` } : { lv: 0, txt: `suffit : ${hm(aut)} d'autonomie pour ${hm(vol)} de vol` };
  }
  console.assert(face(null, 60).lv === 1 && face(50, 60).lv === 2 && face(80, 60).lv === 1 && face(90, 60).lv === 0 && face(500, null).lv === 1, 'face : batterie et vol');

  const lectures = () => store.get('batterie', []).filter((x) => x && Number.isFinite(x.t) && x.p >= 0 && x.p <= 100);
  const note = (p, now = Date.now()) => { const L = lectures(), d = L[L.length - 1]; if (d && d.p === p && now - d.t < 10 * MIN) return; store.set('batterie', [...L, { t: now, p }].slice(-20)); };
  // Chrome et Edge donnent la charge ; Safari et Firefox non : le pilote la tape
  const charge = async () => { if (!navigator.getBattery) return null; try { const b = await navigator.getBattery(); return { p: Math.round(b.level * 100), prise: b.charging }; } catch (e) { return null; } };
  const duree = () => { const T = window.AWW_LASTTRIP; return T && T.length ? Math.round(T.reduce((s, b) => s + b.totMin, 0) + Math.max(0, ...T.map((b) => (b.altLeg ? b.altLeg.min : 0)))) : null; };
  const ouAlors = (p, ms, sinon) => Promise.race([p, new Promise((f) => setTimeout(() => f(sinon), ms))]);

  function gps() {
    if (!navigator.geolocation) return Promise.resolve([2, 'absent de ce navigateur']);
    return new Promise((fin) => { let bon = null, id = 0; const t0 = Date.now(), clos = (r) => { clearTimeout(m); navigator.geolocation.clearWatch(id); fin(r); }, dit = () => (bon == null ? [2, 'aucune position en 25 s : va dehors et recommence'] : [bon <= 50 ? 0 : 1, `précis à ${Math.round(bon)} m${bon <= 50 ? '' : ' seulement : essaie dehors'}`]), m = setTimeout(() => clos(dit()), 25e3);
      id = navigator.geolocation.watchPosition((p) => { bon = Math.min(bon ?? Infinity, p.coords.accuracy); if (bon <= 20 || (bon <= 50 && Date.now() - t0 > 8e3)) clos(dit()); }, (e) => { if (e.code === 1) clos([2, 'refusé : autorise la position pour ce site dans les réglages']); }, { enableHighAccuracy: true, maximumAge: 0, timeout: 25e3 }); });
  }
  let ctx = null;
  function sonne() {   // même son que les alertes en vol, sur silencieux compris (Safari 17)
    try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; ctx = ctx || new (window.AudioContext || window.webkitAudioContext)(); ctx.resume();
      [660, 880, 660].forEach((f, i) => { const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime + .05 + i * .24; o.type = 'triangle'; o.frequency.value = f; g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(.9, t + .02); g.gain.exponentialRampToValueAtTime(.0001, t + .2); o.connect(g).connect(ctx.destination); o.start(t); o.stop(t + .22); }); return true; } catch (e) { return false; }
  }
  const francaise = () => !!window.speechSynthesis && speechSynthesis.getVoices().some((v) => /^fr/i.test(v.lang));
  function parle() { if (!window.speechSynthesis) return false; const u = new SpeechSynthesisUtterance('Essai de la voix. Zone à deux minutes.'); u.lang = 'fr-FR'; speechSynthesis.cancel(); speechSynthesis.speak(u); return true; }
  async function ecran() { if (!navigator.wakeLock) return [1, 'ce navigateur ne sait pas l\'empêcher de s\'éteindre : règle le verrouillage automatique sur « Jamais » pour le vol']; try { const w = await navigator.wakeLock.request('screen'); await w.release(); return [0, 'reste allumé pendant le vol']; } catch (e) { return [1, 'refusé, souvent à cause du mode économie d\'énergie : coupe ce mode']; } }
  function notif() { if (!('Notification' in window)) return [1, 'pas possibles ici ; sur iPhone et iPad, ajoute d\'abord le site à l\'écran d\'accueil']; return Notification.permission === 'granted' ? [0, 'autorisées'] : Notification.permission === 'denied' ? [1, 'refusées pour ce site dans les réglages'] : [1, 'pas encore autorisées : elles se demandent avec « Me prévenir, même site fermé »']; }
  async function copies() { const T = window.AWW_LASTTRIP; if (!T || !T.length) return [1, 'aucun vol préparé : rien à contrôler']; try { const n = (await window.AWW_copies(T)).filter((x) => !x.ok).map((x) => x.nom); return n.length ? [1, `il manque : ${n.join(', ')}. Ouvre « Je pars » pour les garder`] : [0, 'tout est gardé pour ce vol']; } catch (e) { return [1, 'contrôle impossible sur ce navigateur']; } }

  window.AWW_sol = (z, x) => {
    const N = { gps: 'GPS', son: 'Bip d\'alerte', voix: 'Voix', ecran: 'Écran', notif: 'Notifications', copies: 'Sans réseau' }, R = {}; let lance = false, vu = null, fini = false;
    if (typeof x === 'string' && /^\d{1,3}$/.test(x) && +x <= 100) note(+x);   // lien #bat=80 d'un raccourci Siri
    const li = (k) => { const r = R[k]; return `<li data-ok="${!r ? 0 : [1, 0, 2][r[0]]}"><i aria-hidden="true">${!r ? '…' : ['✓', '!', '✕'][r[0]]}</i><span><b>${N[k]}</b> ${r ? esc(r[1]) : /son|voix/.test(k) ? 'l\'as-tu entendu ?' : 'en cours…'}${!r && /son|voix/.test(k) ? `<span class="d-act"><button type="button" class="p-bt" data-s="${k}" data-v="0">Oui</button><button type="button" class="p-bt" data-s="${k}" data-v="2">Non</button><button type="button" class="p-bt" data-s="${k}">Rejouer</button></span>` : ''}</span></li>`; };
    const conclu = () => { const V = Object.keys(N).map((k) => R[k]); if (V.some((v) => !v)) return 'Test en cours'; const m = Math.max(...V.map((v) => v[0])), n = V.filter((v) => v[0]).length; return m ? `${n} point${n > 1 ? 's' : ''} à revoir` : 'Ton appareil est prêt'; };
    const bat = () => { const L = lectures(), d = L[L.length - 1], a = autonomie(L), f = face(a, duree()), age = d && Math.round((Date.now() - d.t) / MIN);
      return `<h3>Batterie</h3><ul class="s-l"><li data-ok="${[1, 0, 2][f.lv]}"><i aria-hidden="true">${['✓', '!', '✕'][f.lv]}</i><span>${esc(f.txt[0].toUpperCase() + f.txt.slice(1))}.</span></li></ul>
        <p>${vu ? (vu.prise ? `${vu.p} %, en charge : débranche pour mesurer.` : `${vu.p} % maintenant, lu tout seul.`) : d ? `Dernière lecture : ${d.p} %, ${age < 1 ? 'à l\'instant' : `il y a ${hm(age)}`}.` : 'Ton navigateur ne donne pas la charge : tape-la.'}${a == null ? ' Il faut deux lectures à 15 minutes d\'écart au moins, sans recharger.' : ''}</p>
        ${vu ? '' : '<form class="u-form s-f"><label><span>Charge affichée en haut de l\'écran (%)</span><input name="p" type="number" inputmode="numeric" min="1" max="100" required></label><button type="submit" class="p-bt p-fort">Noter</button></form>'}
        <p class="p-mot">Le GPS et l'écran allumé usent plus vite : fais les deux lectures avec « En vol » ouvert. Le froid réduit aussi l'autonomie. Garde un chargeur à bord.</p>`; };
    const dessine = () => { if (!z.isConnected) return; z.innerHTML = `<section class="p-carte"><h3 role="status">${lance ? conclu() : 'Un essai de 30 secondes'}</h3>${lance ? `<ul class="s-l">${Object.keys(N).map(li).join('')}</ul>` : '<p>GPS, bip, voix, écran allumé, notifications et copies sans réseau. Mets le volume à fond et branche ton casque si tu voles avec.</p>'}${!lance || !/en cours/.test(conclu()) ? `<button type="button" class="p-bt p-fort" data-s="go">${lance ? 'Recommencer' : 'Lancer le test'}</button>` : ''}</section><section class="p-carte s-bat">${bat()}</section>`; };
    const pose = (k, r) => { if (fini) return; R[k] = r; const u = z.querySelector('.s-l'), h = z.querySelector('h3'); if (u && lance) { const i = Object.keys(N).indexOf(k); u.children[i].outerHTML = li(k); h.textContent = conclu(); if (!/en cours/.test(conclu())) dessine(); } };
    async function test() {
      Object.keys(R).forEach((k) => delete R[k]); lance = true; const ok = sonne(); dessine(); if (!ok) pose('son', [2, 'impossible sur ce navigateur']);
      if (!window.speechSynthesis) pose('voix', [1, 'absente de ce navigateur : seul le bip sonnera']); else { speechSynthesis.speak(new SpeechSynthesisUtterance(''));   /* Safari : la voix se débloque pendant l'appui */ setTimeout(() => { if (!fini) { parle(); if (!francaise()) setTimeout(() => { if (!francaise() && !R.voix) pose('voix', [1, 'pas de voix française sur cet appareil : ajoute-la dans ses réglages']); }, 2500); } }, 1200); }
      pose('notif', notif()); gps().then((r) => pose('gps', r)); ecran().then((r) => pose('ecran', r)); ouAlors(copies(), 2e4, [1, 'contrôle trop long, à refaire']).then((r) => pose('copies', r));
    }
    z.addEventListener('click', (e) => { const b = e.target.closest('[data-s]'); if (!b) return; const s = b.dataset.s; if (s === 'go') test(); else if (b.dataset.v == null) { if (s === 'son') sonne(); else parle(); } else pose(s, b.dataset.v === '0' ? [0, s === 'son' ? 'entendu' : 'entendue'] : [2, s === 'son' ? 'pas entendu : monte le volume, vérifie le casque' : 'pas entendue : monte le volume ; le bip reste ta seule alerte']); });
    z.addEventListener('submit', (e) => { e.preventDefault(); note(+e.target.elements.p.value); z.querySelector('.s-bat').innerHTML = bat(); });
    const lit = () => charge().then((c) => { if (fini || !c) return; vu = c; if (!c.prise) note(c.p); const s = z.querySelector('.s-bat'); if (s) s.innerHTML = bat(); });
    dessine(); lit(); const m = setInterval(lit, 5 * MIN); return () => { fini = true; clearInterval(m); if (window.speechSynthesis) speechSynthesis.cancel(); };
  };
  Object.assign(window.AWW_sol, { bilan: (min) => face(autonomie(lectures()), min), note, charge });   // écran « En vol » : batterie face au temps qui reste
})();
