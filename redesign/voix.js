/* Alertes parlées du mode en vol (envol.js) : en plus du bip, jamais à sa place. Voix de l'appareil, en français ; absente : c'est écrit à l'écran et le bip continue.
   Quatre sortes de phrases, chacune avec son interrupteur : danger, suite (copilote : ce qui arrive), point (point tournant), rappel (toutes les 15 min). */
(function () {
  const A = window.AWW; if (!A || !A.store) return;
  const CH = ['zéro', 'unité', 'deux', 'trois', 'quatre', 'cinq', 'six', 'sept', 'huit', 'neuf'], OACI = 'Alfa Bravo Charlie Delta Echo Fox Golf Hotel India Juliett Kilo Lima Mike November Oscar Papa Quebec Romeo Sierra Tango Uniform Victor Whiskey X-ray Yankee Zulu'.split(' ');
  const chiffres = (s) => [...String(s)].map((c) => (c === '.' || c === ',' ? 'décimale' : CH[c] ?? '')).filter(Boolean).join(' ');
  const freq = (f) => { const m = /\b1[1-3]\d[.,]\d{1,3}\b/.exec(f || ''); return m ? `Fréquence ${chiffres(m[0])}` : 'Fréquence à vérifier'; };   // première fréquence écrite ; aucune : le dire
  const cap = (d) => chiffres(String(((Math.round(d) + 359) % 360) + 1).padStart(3, '0'));   // 360 plutôt que 000
  // noms d'espaces, de zones et de points : code de terrain en alphabet OACI, sigles lettre par lettre, noms propres en minuscules (certaines voix épellent les capitales)
  const nom = (s) => String(s ?? '').replace(/\bLF[A-Z]{2}\b/g, (c) => [...c].map((l) => OACI[l.charCodeAt(0) - 65]).join(' ')).replace(/([A-Z])(\d)/g, '$1 $2')
    .replace(/\b(?:[B-DF-HJ-NP-TV-XZ]{2,4}|TMA|SIV|CTA|LTA)\b/g, (c) => [...c].join(' ')).replace(/[A-ZÀ-Þ]{3,}/g, (c) => c[0] + c.slice(1).toLowerCase()).replace(/[/_()]+/g, ' ').replace(/\s+/g, ' ').trim();
  console.assert(chiffres('118.105') === 'unité unité huit décimale unité zéro cinq' && freq('TWR 118.500 / 121.7') === 'Fréquence unité unité huit décimale cinq zéro zéro' && freq('') === 'Fréquence à vérifier' && cap(9.6) === 'zéro unité zéro' && cap(0) === 'trois six zéro' && cap(359.7) === 'trois six zéro'
    && nom('CTR CAZAUX') === 'C T R Cazaux' && nom('R 31 A1') === 'R 31 A 1' && nom('LFBP') === 'Lima Fox Bravo Papa' && nom('SIV AQUITAINE partie 1') === 'S I V Aquitaine partie 1' && nom('DAX') === 'Dax', 'voix : chiffres, sigles et noms');

  const minutes = (m) => { const h = Math.floor(m / 60), n = Math.round(m % 60), t = (x, u) => `${x === 1 ? 'une' : x} ${u}${x > 1 ? 's' : ''}`; return h ? `${t(h, 'heure')}${n ? ` ${n}` : ''}` : t(n, 'minute'); };
  // copilote : la prochaine chose à préparer, dite une fois, avant les alertes existantes (espace : 3 min, point : au passage), jamais à leur place. Rend { k, txt } ou null.
  // D : espaces devant (prep-envol.js) ; l : branche en cours, n : suivante ; r : temps restants ; tod : minutes avant la descente prévue ; arr : { nom, freq } ; dits : clé → heure, oublié après 15 min
  function suite({ D, l, n, r, tod, arr, dits, now }) {
    for (const k of Object.keys(dits)) if (now - dits[k] > 9e5) delete dits[k];
    const L = [], dans = (m) => `Dans ${minutes(Math.max(1, Math.round(m)))}`, prep = (f) => (/à vérifier/.test(freq(f)) ? 'Fréquence à vérifier' : `Prépare la ${freq(f).toLowerCase()}`), dedans = (siv) => new Set(D.filter((x) => x.dedans && (siv || !x.e.info)).map((x) => x.e.fam)), ici = dedans(false), iciSiv = dedans(true);
    for (const x of D) { const A = x.e.etat === 'classe A', seul = x.e.stop || A, k = seul ? `z${x.e.nom}` : `${x.e.info ? 'i' : 'e'}${x.e.fam}`;   // zone active ou classe A : chacune est dite, jamais cachée par sa voisine ; un SIV ne cache pas un espace à clairance de même fréquence
      if (dits[k] || x.dedans || (!seul && (x.e.info ? iciSiv : ici).has(x.e.fam))) { dits[k] = now; continue; }   // même fréquence ou même zone que celle où l'avion est, ou déjà annoncée
      if (x.e.info ? x.min <= 3 : x.min > 3.5 && x.min <= 6) L.push({ k, txt: `${dans(x.min)}, ${x.e.stop ? (x.e.etat === 'interdite' ? 'zone interdite, ' : 'zone active, ') : ''}${nom(x.e.nom)}${A ? ', classe A, interdite en V F R' : ''}. ${seul ? 'Prépare ton contournement' : prep(x.e.freq)}.` }); }
    if (l && r) {
      if (tod != null && tod <= 2 && tod > 0) L.push({ k: `d${l.et}`, txt: `${dans(tod)}, début de descente prévu.` });
      if (r.minA <= 8 && r.minA > 4 && arr) L.push({ k: `a${l.et}`, txt: `Arrivée à ${nom(arr.nom)} ${dans(r.minA).toLowerCase()}. ${prep(arr.freq)}.` });
      if (n && n.et === l.et && r.min <= 2 && r.min > .7 && l.dist / l.gs * 60 >= 4) L.push({ k: `p${l.et} ${l.to}`, txt: `${dans(r.min)}, ${nom(l.to)}. Ensuite, ${n.hm != null ? `cap ${cap(n.hm)}` : 'cap à vérifier'}${n.ft && n.ft !== l.ft ? `, altitude ${n.ft} pieds` : ''}.` });
    }
    return L.find((x) => !dits[x.k]) || null;
  }
  console.assert((() => {
    const e = (nom, min, o) => ({ min, dedans: false, e: { nom, fam: nom, freq: '', etat: '', ...o } }), f = (o) => (suite({ D: [], dits: {}, now: 1e6, ...o }) || {}).txt, l = { et: 0, to: 'PT1', dist: 20, gs: 100, ft: 3500 }, n = { et: 0, hm: 94, ft: 4500 };
    return f({ D: [e('SIV PYRENEES', 2.9, { info: true, freq: '128.805' })] }) === 'Dans 3 minutes, S I V Pyrenees. Prépare la fréquence unité deux huit décimale huit zéro cinq.' && !f({ D: [e('SIV PYRENEES', 4, { info: true })] }) && !f({ D: [e('SIV X', 2, { info: true })], dits: { 'iSIV X': 9e5 } })
      && f({ D: [e('CTR X', 5.6)] }) === 'Dans 6 minutes, C T R X. Fréquence à vérifier.' && !f({ D: [e('CTR X', 2)] }) && /zone interdite, P 5\. Prépare ton contournement\.$/.test(f({ D: [e('P 5', 5, { stop: true, etat: 'interdite' })] })) && !f({ D: [{ ...e('TMA 1', 0, { fam: 'x' }), dedans: true }, e('TMA 2', 5, { fam: 'x' })] })
      && /^Dans 5 minutes, T M A 1\./.test(f({ D: [{ ...e('SIV A', 0, { info: true, fam: 'x' }), dedans: true }, e('TMA 1', 5, { fam: 'x' })] })) && /zone active, R 46 E 2/.test(f({ D: [{ ...e('R 46 E1', 0, { fam: 'R 46' }), dedans: true }, e('R 46 E2', 5, { fam: 'R 46', stop: true, etat: 'active' })], dits: { 'eR 46': 9e5 } })) && /classe A, interdite en V F R\. Prépare ton contournement\.$/.test(f({ D: [e('TMA P', 5, { etat: 'classe A', freq: '120.5' })] }))
      && f({ l, n, r: { min: 1.8, minA: 20 } }) === 'Dans 2 minutes, P T 1. Ensuite, cap zéro neuf quatre, altitude 4500 pieds.' && !f({ l, n, r: { min: .5, minA: 20 } }) && f({ l, r: { min: 7, minA: 7 }, arr: { nom: 'Dax', freq: '118.5' } }) === 'Arrivée à Dax dans 7 minutes. Prépare la fréquence unité unité huit décimale cinq.' && f({ l, r: { min: 9, minA: 9 }, tod: .4 }) === 'Dans une minute, début de descente prévu.';
  })(), 'voix : suite du copilote');

  const TOUT = { danger: true, suite: true, point: true, rappel: true }, regle = () => ({ ...TOUT, ...A.store.get('envolVoix', {}) });
  const S = window.speechSynthesis, U = window.SpeechSynthesisUtterance, la = !!S && typeof S.speak === 'function' && typeof U === 'function';
  let voix = null, panne = '', change = () => {}, file = [], cours = null, attente = 0, garde = 0;
  function cherche() { let V = []; try { V = la ? S.getVoices() : []; } catch (e) { console.warn('voix', e); } V = V.filter((v) => /^fr([-_]|$)/i.test(v.lang || '')); const fr = V.filter((v) => /^fr[-_]FR/i.test(v.lang)); voix = [...fr, ...V].find((v) => v.localService) || fr[0] || V[0] || null; change(); }   // voix de l'appareil d'abord : elle marche sans réseau
  if (la && S.addEventListener) S.addEventListener('voiceschanged', cherche); cherche();
  const etat = () => (!la ? 'Cet appareil ne sait pas parler : seul le bip sonne.' : !voix ? 'Pas de voix française sur cet appareil : seul le bip sonne.' : panne ? 'La voix n\'a pas marché : touche « Essayer la voix ». Le bip continue.' : !voix.localService ? 'Cette voix a besoin du réseau : en vol, elle peut se taire. Le bip continue.' : '');

  function suivant() {
    clearTimeout(attente); attente = 0; if (cours) return; const now = Date.now(); file = file.filter((x) => now - x.t < 45000);   // une phrase de plus de 45 s n'est plus vraie
    const x = file.shift(); if (!x || !voix) return; const u = new U(x.txt), fin = (e) => { if (cours !== x) return; cours = null; clearTimeout(garde); const rate = e && e.type === 'error' && !/interrupted|canceled/.test(e.error || ''); if (rate !== !!panne) { panne = rate ? 'oui' : ''; change(); } suivant(); };
    cours = x; u.lang = voix.lang; u.voice = voix; u.onend = fin; u.onerror = fin; x.u = u;   // x.u : gardée, sinon Safari peut l'oublier avant la fin
    garde = setTimeout(() => fin(), 25000);   // Safari oublie parfois de dire qu'il a fini
    try { S.speak(u); } catch (e) { console.warn('voix', e); fin({ type: 'error' }); }
  }
  function tais() { file = []; cours = null; clearTimeout(attente); clearTimeout(garde); attente = 0; if (la) try { S.cancel(); } catch (e) { console.warn('voix', e); } }
  // danger : coupe la phrase en cours, laisse sonner le bip, puis parle ; la phrase coupée est redite après
  function dit(sorte, txt, sans) {   // sans : sorte retirée de l'attente, jamais redite (le copilote, après une alerte de relief)
    if (!voix || !regle()[sorte]) return; const x = { sorte, txt, t: Date.now() };
    if (sorte !== 'danger') { file.push(x); if (!attente) suivant(); return; }
    const reste = (y) => y.sorte !== sans, coupe = cours && reste(cours) && cours, avant = file.filter(reste); tais(); file = [x, ...(coupe ? [coupe] : []), ...avant]; attente = setTimeout(suivant, 900);
  }
  function essai() { panne = ''; tais(); if (voix) { file = [{ txt: `Essai de la voix. Cap ${cap(271)}. ${freq('121.500')}.`, t: Date.now() }]; suivant(); } change(); }
  // Safari ne parle qu'après un appui : phrase muette lancée par le bouton qui débloque déjà le bip
  function debloque() { if (!la || cours) return; try { const u = new U(' '); u.volume = 0; S.speak(u); } catch (e) { console.warn('voix', e); } }
  window.AWW_voix = { chiffres, freq, cap, nom, minutes, suite, regle, bascule: (k) => A.store.set('envolVoix', { ...regle(), [k]: !regle()[k] }), etat, dit, essai, debloque, tais, suivre: (f) => { change = f; } };
})();
