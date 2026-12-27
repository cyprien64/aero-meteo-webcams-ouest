/* Alertes parlées du mode en vol (envol.js) : en plus du bip, jamais à sa place. Voix de l'appareil, en français ; absente : c'est écrit à l'écran et le bip continue.
   Trois sortes de phrases, chacune avec son interrupteur : danger, point (point tournant), rappel (toutes les 15 min). */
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

  const TOUT = { danger: true, point: true, rappel: true }, regle = () => ({ ...TOUT, ...A.store.get('envolVoix', {}) });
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
  function dit(sorte, txt) {
    if (!voix || !regle()[sorte]) return; const x = { sorte, txt, t: Date.now() };
    if (sorte !== 'danger') { file.push(x); if (!attente) suivant(); return; }
    const coupe = cours, avant = file; tais(); file = [x, ...(coupe ? [coupe] : []), ...avant]; attente = setTimeout(suivant, 900);
  }
  function essai() { panne = ''; tais(); if (voix) { file = [{ txt: `Essai de la voix. Cap ${cap(271)}. ${freq('121.500')}.`, t: Date.now() }]; suivant(); } change(); }
  // Safari ne parle qu'après un appui : phrase muette lancée par le bouton qui débloque déjà le bip
  function debloque() { if (!la || cours) return; try { const u = new U(' '); u.volume = 0; S.speak(u); } catch (e) { console.warn('voix', e); } }
  window.AWW_voix = { chiffres, freq, cap, nom, regle, bascule: (k) => A.store.set('envolVoix', { ...regle(), [k]: !regle()[k] }), etat, dit, essai, debloque, tais, suivre: (f) => { change = f; } };
})();
