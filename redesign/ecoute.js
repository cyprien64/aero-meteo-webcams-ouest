/* Lecture à voix haute du résumé préparé par le site ; aucune lecture avant un appui. */
(function () {
  const A = window.AWW;
  if (!A || !A.esc || !A.store) return;

  const alphabet = { A: 'Alfa', B: 'Bravo', C: 'Charlie', D: 'Delta', E: 'Echo', F: 'Fox', G: 'Golf', H: 'Hotel', I: 'India', J: 'Juliett', K: 'Kilo', L: 'Lima', M: 'Mike', N: 'November', O: 'Oscar', P: 'Papa', Q: 'Quebec', R: 'Romeo', S: 'Sierra', T: 'Tango', U: 'Uniform', V: 'Victor', W: 'Whiskey', X: 'X-ray', Y: 'Yankee', Z: 'Zulu' };
  const chiffres = ['zéro', 'un', 'deux', 'trois', 'quatre', 'cinq', 'six', 'sept', 'huit', 'neuf'];
  const epele = (s) => s.split('').map((n) => chiffres[+n]).join(' ');
  const aDire = (texte) => String(texte ?? '')
    .replace(/\b(cap|route|vent du|piste(?: probable)?) (\d{2,3})\b/gi, (_, mot, n) => `${mot} ${epele(n)}`)   // cap 095 : zéro neuf cinq, comme à la radio
    .replace(/\bpistes \d{2}[LRC]?(?:\s*(?:,|\/|et)\s*\d{2}[LRC]?)+/gi, (m) => m.replace(/\d{2}/g, epele).replace(/\s*[,/]\s*/g, ' et '))   // pistes 09,27 : ce n'est pas un nombre à virgule
    .replace(/\b(\d{4})Z\b/g, (_, heure) => `${heure.slice(0, 2)} heures ${heure.slice(2)} U T C`)
    .replace(/\b1[1-3]\d[.,]\d{2,3}\b/g, (n0) => n0.replace('.', ',')).replace(/\b\d{2,3},\d{2,3}\b/g, (nombre) => `${nombre.split(',')[0].split('').map((n) => chiffres[+n]).join(' ')} décimale ${nombre.split(',')[1].split('').map((n) => chiffres[+n]).join(' ')}`)
    .replace(/\b[A-Z]{4}\b/g, (code) => (A.aptByIcao[code] ? code.split('').map((lettre) => alphabet[lettre]).join(' ') : code))   // les codes de terrain seulement : « SAUF », « DANS » restent des mots
    .replace(/\b(\d\d):(\d\d)Z\b/g, '$1 heures $2 U T C')
    .replace(/(\d)ft\b/gi, '$1 ft').replace(/\bft\b/gi, 'pieds')
    .replace(/\bkt\b/gi, 'nœuds')
    .replace(/\bNM\b/g, 'nautiques')
    .replace(/→/g, 'vers')
    .replace(/⛔/g, 'Bloquant')
    .replace(/⚠/g, 'Attention');

  console.assert(
    aDire('LFBP 1430Z 118,700 500 ft 12 kt 3 NM → ⛔ ⚠') === 'Lima Fox Bravo Papa 14 heures 30 U T C un un huit décimale sept zéro zéro 500 pieds 12 nœuds 3 nautiques vers Bloquant Attention',
    'aDire : vocabulaire du briefing'
  );

  // durée de lecture estimée, en secondes : 2,6 mots par seconde et une courte pause entre deux phrases
  const duree = (P) => P.reduce((s, p) => s + aDire(p).split(/\s+/).length / 2.6 + .4, 0), minutes = (P) => { const s = duree(P); return s < 50 ? `${Math.max(10, Math.round(s / 10) * 10)} s` : `${Math.max(1, Math.round(s / 60))} min`; };
  console.assert(aDire('cap 095, Piste probable 27, 12 kt') === 'cap zéro neuf cinq, Piste probable deux sept, 12 nœuds' && aDire('à 13:05Z, 2000ft') === 'à 13 heures 05 U T C, 2000 pieds' && aDire('pistes 09,27 SAUF') === 'pistes zéro neuf et deux sept SAUF' && minutes([]) === '10 s' && minutes([Array(300).fill('mot').join(' ')]) === '2 min', 'écoute : chiffres épelés, durée');

  let fermeActif = null;
  window.AWW_ecoute = (boite, phrases, chapitres = []) => {   // chapitres : [{ t, P }], le premier est celui qui s'ouvre
    if (!boite || !Array.isArray(phrases)) return () => {};
    if (fermeActif) fermeActif();
    let lignes = phrases.map((phrase) => String(phrase ?? '')), veille = null;
    const CH = chapitres.filter((c) => c.P.length);
    const vitessePermise = [0.8, 1, 1.2];
    const vitesseGarde = A.store.get('ecoute.vitesse', { valeur: 1, preuve: '' });
    let vitesse = vitesseGarde && vitessePermise.includes(vitesseGarde.valeur) ? vitesseGarde.valeur : 1;
    let index = 0, demandeLecture = false, estFermee = false, jeton = 0;
    let ecriture = 0;
    let observateur = null, synthese = null;
    const esc = A.esc;

    boite.hidden = false;
    boite.classList.add('aww-ecoute');
    const avantFocus = document.activeElement;
    boite.innerHTML = `<section class="ecoute-carte" role="dialog" aria-modal="true" aria-labelledby="ecoute-titre" tabindex="-1">
      <header class="ecoute-entete"><div><p class="ecoute-surtitre">Préparation de vol</p><h2 id="ecoute-titre">Écouter le briefing</h2></div>
        <button class="i-btn ecoute-fermer" type="button" aria-label="Fermer l’écoute">Fermer</button></header>
      ${CH.length > 1 ? `<label class="ecoute-vitesse ecoute-chapitre">Chapitre
        <select data-ecoute-chapitre>${CH.map((c, i) => `<option value="${i}">${esc(c.t)}, ${minutes(c.P)}</option>`).join('')}</select>
      </label>` : ''}
      <p class="ecoute-compteur" aria-live="polite"></p>
      <p class="ecoute-phrase" aria-live="polite"></p>
      <p class="ecoute-statut" role="status" aria-live="polite"></p>
      <div class="ecoute-commandes" role="group" aria-label="Commandes de lecture">
        <button class="i-btn" type="button" data-ecoute="precedent" aria-label="Phrase précédente">← Précédente</button>
        <button class="i-btn i-pri" type="button" data-ecoute="lire">Lire</button>
        <button class="i-btn" type="button" data-ecoute="suivant">Suivante →</button>
      </div>
      <label class="ecoute-vitesse">Vitesse
        <select aria-label="Vitesse de lecture">
          <option value="0.8">Lente</option><option value="1">Normale</option><option value="1.2">Rapide</option>
        </select>
      </label>
      <p class="i-note ecoute-note">Résumé seulement : lis aussi les NOTAM et la carte.</p>
    </section>`;

    const phrase = boite.querySelector('.ecoute-phrase');
    const compteur = boite.querySelector('.ecoute-compteur');
    const statut = boite.querySelector('.ecoute-statut');
    const lireBouton = boite.querySelector('[data-ecoute="lire"]');
    const precedent = boite.querySelector('[data-ecoute="precedent"]');
    const suivant = boite.querySelector('[data-ecoute="suivant"]');
    const selectVitesse = boite.querySelector('select[aria-label="Vitesse de lecture"]'), selectChapitre = boite.querySelector('[data-ecoute-chapitre]');
    selectVitesse.value = String(vitesse);
    boite.querySelector('.ecoute-fermer').focus();

    const affiche = () => {
      phrase.innerHTML = lignes.length ? esc(lignes[index]) : 'Aucune phrase à lire.';
      compteur.textContent = lignes.length ? `Phrase ${index + 1} sur ${lignes.length}` : 'Aucun résumé disponible.';
      precedent.disabled = index <= 0 || !lignes.length;
      suivant.disabled = index >= lignes.length - 1 || !lignes.length;
    };
    // l'écran reste allumé pendant la lecture : verrouillé, l'iPhone coupe la voix
    const allume = () => { if (!veille && navigator.wakeLock) navigator.wakeLock.request('screen').then((w) => { if (estFermee) w.release(); else veille = w; }).catch(() => {}); };
    const annule = () => {
      jeton++;
      demandeLecture = false;
      lireBouton.textContent = 'Lire';
      try { if (synthese) synthese.cancel(); } catch {}
    };
    const parle = () => {
      if (!lignes.length) { statut.textContent = 'Aucune phrase à lire.'; return; }
      const synth = window.speechSynthesis;
      const Utterance = window.SpeechSynthesisUtterance;
      let voix = [];
      try { voix = synth && synth.getVoices ? synth.getVoices() : []; } catch {}
      const francaises = voix.filter((v) => /^fr(?:-|$)/i.test(v.lang || ''));
      if (!synth || typeof synth.speak !== 'function' || typeof Utterance !== 'function' || !francaises.length) {
        demandeLecture = false;
        lireBouton.textContent = 'Lire';
        statut.textContent = 'Lecture vocale indisponible : lis le texte affiché.';
        return;
      }
      annule();
      synthese = synth;
      const numero = ++jeton;
      try {
        const utterance = new Utterance(aDire(lignes[index]));
        utterance.lang = francaises.find((v) => /^fr-FR$/i.test(v.lang))?.lang || francaises[0].lang || 'fr-FR';
        utterance.voice = francaises.find((v) => /^fr-FR$/i.test(v.lang)) || francaises[0];
        utterance.rate = vitesse;
        utterance.onend = () => {
          if (numero !== jeton || estFermee) return;
          if (index < lignes.length - 1) { index++; affiche(); parle(); return; }   // enchaîne jusqu'à la fin, on écoute sans toucher l'écran
          demandeLecture = false;
          lireBouton.textContent = 'Lire';
          statut.textContent = CH.length > 1 ? 'Chapitre terminé. Choisis-en un autre pour les détails.' : 'Briefing terminé.';
        };
        utterance.onerror = () => {
          if (numero !== jeton || estFermee) return;
          demandeLecture = false;
          lireBouton.textContent = 'Lire';
          statut.textContent = 'Lecture impossible : lis le texte affiché.';
        };
        demandeLecture = true;
        lireBouton.textContent = 'Pause';
        statut.textContent = 'Lecture en cours.';
        synth.speak(utterance); allume();
      } catch {
        demandeLecture = false;
        lireBouton.textContent = 'Lire';
        statut.textContent = 'Lecture impossible : lis le texte affiché.';
      }
    };
    const action = (event) => {
      const cible = event.target.closest('[data-ecoute], .ecoute-fermer');
      if (!cible || !boite.contains(cible)) return;
      if (cible.classList.contains('ecoute-fermer')) { fermer(); return; }
      if (cible.dataset.ecoute === 'lire') {
        if (demandeLecture && synthese) {
          try {
            if (synthese.paused) { synthese.resume(); statut.textContent = 'Lecture en cours.'; lireBouton.textContent = 'Pause'; }
            else { synthese.pause(); statut.textContent = 'Lecture en pause.'; lireBouton.textContent = 'Reprendre'; }
          } catch { statut.textContent = 'Lecture impossible : lis le texte affiché.'; lireBouton.textContent = 'Lire'; demandeLecture = false; }
        } else parle();
      } else if (cible.dataset.ecoute === 'precedent' && index > 0) { annule(); index--; affiche(); parle(); }
      else if (cible.dataset.ecoute === 'suivant' && index < lignes.length - 1) { annule(); index++; affiche(); parle(); }
    };
    if (selectChapitre) selectChapitre.addEventListener('change', () => { annule(); lignes = CH[+selectChapitre.value].P.map(String); index = 0; affiche(); parle(); });
    const changeVitesse = () => {
      const choix = Number(selectVitesse.value);
      if (!vitessePermise.includes(choix)) return;
      vitesse = choix;
      const preuve = `${Date.now()}-${++ecriture}`;
      A.store.set('ecoute.vitesse', { valeur: vitesse, preuve });
      const garde = A.store.get('ecoute.vitesse', { valeur: 1, preuve: '' });
      statut.textContent = garde && garde.valeur === vitesse && garde.preuve === preuve ? 'Vitesse gardée.' : 'Vitesse non gardée : stockage indisponible.';
    };
    const voixChange = () => {
      if (!lignes.length) return;
      if (!['Appuie sur Lire pour commencer.', 'Voix française disponible.', 'Lecture vocale indisponible : lis le texte affiché.'].includes(statut.textContent)) return;
      try {
        const voix = window.speechSynthesis && window.speechSynthesis.getVoices();
        const francaise = voix && voix.some((v) => /^fr(?:-|$)/i.test(v.lang || ''));
        if (francaise) statut.textContent = 'Voix française disponible.';
        else if (statut.textContent === 'Voix française disponible.') statut.textContent = 'Lecture vocale indisponible : lis le texte affiché.';
      } catch {}
    };
    const clavier = (event) => {
      if (event.key === 'Escape') { event.preventDefault(); fermer(); return; }
      if (event.key !== 'Tab') return;
      const elements = Array.from(boite.querySelectorAll('button:not(:disabled), select:not(:disabled)'));
      if (!elements.length) return;
      const premier = elements[0], dernier = elements[elements.length - 1];
      if (event.shiftKey && (document.activeElement === premier || !boite.contains(document.activeElement))) {
        event.preventDefault(); dernier.focus();
      } else if (!event.shiftKey && (document.activeElement === dernier || !boite.contains(document.activeElement))) {
        event.preventDefault(); premier.focus();
      }
    };
    const fermer = () => {
      if (estFermee) return;
      estFermee = true; if (veille) { try { veille.release(); } catch {} }
      boite.hidden = true;
      annule();
      boite.removeEventListener('click', action);
      document.removeEventListener('keydown', clavier);
      selectVitesse.removeEventListener('change', changeVitesse);
      window.removeEventListener('pagehide', fermer);
      if (window.speechSynthesis && window.speechSynthesis.removeEventListener) window.speechSynthesis.removeEventListener('voiceschanged', voixChange);
      if (observateur) observateur.disconnect();
      if (fermeActif === fermer) fermeActif = null;
      if (avantFocus && avantFocus !== document.body && avantFocus.isConnected && !avantFocus.closest('[hidden]')) {
        try { avantFocus.focus({ preventScroll: true }); } catch {}
      }
    };
    affiche();
    if (lignes.length) statut.textContent = 'Appuie sur Lire pour commencer.';
    else statut.textContent = 'Aucune phrase à lire.';
    boite.addEventListener('click', action);
    document.addEventListener('keydown', clavier);
    selectVitesse.addEventListener('change', changeVitesse);
    window.addEventListener('pagehide', fermer);
    if (window.speechSynthesis && window.speechSynthesis.addEventListener) window.speechSynthesis.addEventListener('voiceschanged', voixChange);
    voixChange();
    if (window.MutationObserver && document.body) {
      observateur = new MutationObserver(() => {
        if (!boite.isConnected || boite.hidden || boite.closest('[hidden]')) fermer();
      });
      observateur.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden'] });
    }
    fermeActif = fermer;
    return fermer;
  };
  Object.assign(window.AWW_ecoute, { aDire, duree });
})();
