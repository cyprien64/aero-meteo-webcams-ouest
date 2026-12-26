/* Petits tutos (refonte #80) : une bulle montre le vrai bouton du site, la personne appuie, on passe à la suite.
   Une étape : s = où regarder (« sélecteur » ou « sélecteur|début du texte »), t = quoi faire, f = 'appui' (toucher ce bouton), 'ecrit' (remplir) ou rien (lire).
   saute : étape inutile si cet élément est déjà là ; long : le site calcule avant de montrer l'élément. tests/repeter_test.mjs (SEUL=tutos) les déroule tous : un bouton renommé fait échouer le test. */
(function () {
  const A = window.AWW, K = window.AWW_kit; if (!A || !K) return;
  const { store } = A, { el } = K, rub = (r, t) => ({ s: `#aww-nav [data-rub="${r}"]`, t, f: 'appui' });
  // les tutos qui parlent d'un vol passent par le calcul : rien à faire si le résultat est déjà à l'écran
  const VOL = [{ ...rub('preparer', 'Appuie sur <b>Préparer</b>.'), saute: '.r-verdict' }, { s: '#pf-calc', t: 'Départ et arrivée remplis ? Appuie sur <b>Calculer la route</b>. Sinon, remplis-les d\'abord.', f: 'appui', saute: '.r-verdict' }];
  const TUTOS = {
    vol: { t: 'Préparer mon premier vol', d: 'Du départ jusqu\'au résultat', e: [
      rub('preparer', 'Tout commence ici. Appuie sur <b>Préparer</b>.'),
      { s: '#pf-edit', t: 'Un vol est déjà à l\'écran. Appuie sur <b>Modifier</b>.', f: 'appui', saute: '#pf-dep' },
      { s: '#pf-formwrap [data-step="1"]', t: 'Appuie sur <b>Trajet</b>.', f: 'appui', saute: '#pf-dep' },
      { s: '#pf-dep', t: 'Écris ton terrain de <b>départ</b> : son code (LFBP) ou son nom (Pau).', f: 'ecrit' },
      { s: '#pf-arr', t: 'Pareil pour ton <b>arrivée</b>.', f: 'ecrit' },
      { s: '#pf-time', t: 'Choisis le jour et l\'<b>heure de départ</b>, en heure de ta montre. La météo sera celle de cette heure-là.' },
      { s: '#pf-formwrap [data-step="2"]', t: 'Appuie sur <b>Avion et chargement</b>.', f: 'appui' },
      { s: '#pf-reg', t: 'Choisis ton <b>avion</b>.', f: 'ecrit' },
      { s: '#pf-m1', t: 'Écris le <b>poids</b> de chaque personne, puis les bagages. Il sert au centrage.', f: 'ecrit' },
      { s: '#pf-fuel', t: 'Écris le <b>carburant au départ</b>, en litres.', f: 'ecrit' },
      { s: '#pf-formwrap [data-step="3"]', t: 'Dernière étape : appuie sur <b>Pilote</b>.', f: 'appui' },
      { s: '#pf-calc', t: 'Appuie sur <b>Calculer la route</b>. Le calcul prend quelques secondes.', f: 'appui' },
      { s: '.r-verdict', long: 1, t: 'Voilà ta réponse : <b>on peut partir</b>, <b>à surveiller</b> ou <b>ne pas partir</b>, et pourquoi. C\'est une aide : la décision reste la tienne.' }] },
    resultat: { t: 'Lire le résultat', d: 'Le verdict, les alertes, les onglets', e: [...VOL,
      { s: '.r-verdict', long: 1, t: 'En premier : le <b>verdict</b>. Lis les raisons écrites en dessous.' },
      { s: '.r-frise', t: 'Ton vol vu de côté : le <b>relief</b>, les <b>nuages</b> et ta hauteur, du départ à l\'arrivée.' },
      { s: '.r-cases', t: 'L\'essentiel en chiffres : temps, carburant, masse.' },
      { s: '.tab[data-tab="sec"]', t: 'Appuie sur <b>Sécurité</b> : toutes les alertes, les zones et les NOTAM.', f: 'appui' },
      { s: '.tab[data-tab="route"]', t: 'Appuie sur <b>Route</b> : tes caps, tes temps et tes hauteurs, tronçon par tronçon.', f: 'appui' },
      { s: '.tab[data-tab="radio"]', t: 'Appuie sur <b>Radio</b> : qui appeler, sur quelle fréquence, et quoi dire.', f: 'appui' }] },
    dossier: { t: 'Emporter mon dossier', d: 'PDF, appli de navigation, partage', e: [...VOL,
      { s: '.r-actions [data-a="pdf"]', long: 1, t: '<b>Briefing PDF</b> : tout ton dossier, à lire ou à imprimer, même sans réseau.' },
      { s: '.r-actions [data-a="share"]', t: '<b>Partager</b> : un lien qui rouvre ce vol, pour ton instructeur ou ton passager.' },
      { s: '.r-actions [data-a="plus"]', t: 'Appuie sur <b>Plus</b> : tout le reste est ici.', f: 'appui' },
      { s: '#aww-r-plus [id^="pf-send"]', t: '<b>Envoyer vers mon appli</b> : la route part dans ton appli de navigation.' },
      { s: '.r-veille [data-a="veille"]', t: 'Ce bouton te <b>prévient</b> si la météo ou un NOTAM change avant le départ, même site fermé.' }] },
    repeter: { t: 'M\'entraîner avant de partir', d: 'Survol 3D, vol à blanc, examinateur', e: [...VOL,
      { s: '.r-haut [data-a="repeter"]', long: 1, t: 'Appuie sur <b>Répéter ce vol</b>.', f: 'appui' },
      { s: '[data-va="survol"]', t: '<b>Survoler la route</b> : vois le relief en 3D avant d\'y être.' },
      { s: '[data-va="blanc"]', t: '<b>Vol à blanc</b> : vole depuis ta chaise. Des imprévus arrivent, à toi de réagir.' },
      { s: '[data-va="examen"]', t: '<b>L\'examinateur</b> : dix questions sur ta propre préparation.' },
      { s: '[data-va="reco"]', t: '<b>Reconnaître le terrain</b> : ce que tu verras en arrivant.' },
      { s: '[data-va="ecoute"]', t: '<b>Écouter le briefing</b> : pratique en voiture, sur la route du club.' }] },
    jour: { t: 'Le jour du vol', d: 'Je pars, mode en vol, prévenir un proche', e: [...VOL,
      { s: '.r-actions [data-a="depart"]', long: 1, t: '<b>Je pars</b> : juste avant de monter dans l\'avion. Le site relit tout et te dit ce qui a changé.' },
      { s: '.r-haut [data-a="vol"]', t: 'Appuie sur <b>En vol</b>.', f: 'appui' },
      { s: '#envol [data-a="route"], #envol [data-a="libre"]', t: 'Ce bouton démarre le <b>suivi</b> : ta position sur la route, les alertes d\'espace et ton carburant. Appuie dessus au parking, pas maintenant.' },
      { s: '#envol [data-a="proche"]', t: '<b>Prévenir un proche</b> : il reçoit un lien et voit où tu en es. Tu l\'arrêtes quand tu veux.' },
      { s: '#envol [data-a="listes"]', t: 'Tes <b>check-lists</b> sont ici aussi. En vol, d\'abord piloter : la documentation officielle et tes instruments passent avant.' }] },
    ou: { t: 'Trouver où voler', d: 'Le site cherche les terrains où la météo est bonne', e: [
      rub('preparer', 'Appuie sur <b>Préparer</b>.'),
      { s: '#pf-edit', t: 'Un vol est déjà à l\'écran. Appuie sur <b>Modifier</b>.', f: 'appui', saute: '.p-pil|Où voler' },
      { s: '#pf-formwrap [data-step="1"]', t: 'Appuie sur <b>Trajet</b>.', f: 'appui', saute: '.p-pil|Où voler' },
      { s: '.p-pil|Où voler', t: 'Appuie sur <b>Où voler ?</b>', f: 'appui' },
      { s: '#pf-where', t: 'Choisis le temps de vol maximum, puis appuie sur <b>Chercher les destinations</b>.', f: 'appui' },
      { s: '.o-dep', long: 1, t: 'Choisis le <b>jour</b>, l\'<b>heure</b> et le <b>temps de vol</b> maximum.' },
      { s: '.o-liste, .o-sans', t: 'Les terrains sont rangés du <b>meilleur au moins bon</b>. Appuie sur l\'un d\'eux pour préparer le vol.' }] },
    meteo: { t: 'Regarder la météo', d: 'Mes terrains, webcams, radar', e: [
      rub('meteo', 'Appuie sur <b>Météo</b>.'),
      { s: '#m-t-terrains', t: '<b>Mes terrains</b> : le temps qu\'il fait maintenant, et les heures qui viennent.', f: 'appui' },
      { s: '#m-t-webcams', t: 'Appuie sur <b>Webcams</b> : rien ne vaut un coup d\'œil.', f: 'appui' },
      { s: '#m-t-radar', t: 'Appuie sur <b>Radar et alertes</b> : la pluie qui arrive, les vigilances, les orages.', f: 'appui' },
      { s: '#m-t-comparer', t: 'Appuie sur <b>Comparer</b> : plusieurs terrains côte à côte, pour choisir.', f: 'appui' }] },
    terrain: { t: 'Trouver un terrain', d: 'Sa fiche, ses pistes, le mettre en favori', e: [
      rub('carte', 'Appuie sur <b>Carte</b>.'),
      { s: '#search', t: 'Écris un <b>nom</b> ou un <b>code</b> de terrain, par exemple Biarritz.', f: 'ecrit' },
      { s: '#results li:first-child', t: 'Appuie sur le terrain dans la liste.', f: 'appui' },
      { s: '#fav-star', t: 'Voici sa fiche. Appuie sur l\'<b>étoile</b> si tu veux le garder dans Mes terrains.' }] },
    carte: { t: 'Me servir de la carte', d: 'Avancer dans le temps, choisir ce qu\'on voit', e: [
      rub('carte', 'Appuie sur <b>Carte</b>.'),
      { s: '[data-h="3"]', t: 'Appuie sur <b>+3 h</b> : la carte montre le temps prévu dans trois heures.', f: 'appui' },
      { s: '[data-h="0"]', t: 'Appuie sur <b>Maintenant</b> pour revenir.', f: 'appui' },
      { s: '[data-preset="nav"]', t: 'Appuie sur <b>Navigation</b> : la carte montre les espaces et les zones.', f: 'appui' },
      { s: '[data-preset="meteo"]', t: 'Appuie sur <b>Météo</b> pour revenir au temps qu\'il fait.', f: 'appui' },
      { s: '#btn-layers', t: 'Ce bouton range ou ressort ce panneau, pour voir toute la carte.' }] },
    moi: { t: 'Régler le site pour moi', d: 'Profil, minimums, sauvegarde', e: [
      rub('moi', 'Appuie sur <b>Moi</b>.'),
      { s: '#aww-moi [data-a="profil"]', t: '<b>Mon profil</b> : ta licence et ton certificat médical. Le site te prévient avant qu\'ils expirent.' },
      { s: '#aww-moi [data-a="mins"]', t: '<b>Mes minimums</b> : tes limites de vent, de plafond et de visibilité. Le site te dit quand elles sont dépassées.' },
      { s: '#aww-moi [data-a="ouvre"][data-id="modeles"]', t: '<b>Mes outils</b> : tes vols modèles, tes check-lists et tes vols enregistrés.' },
      { s: '#aww-moi [data-a="sauver"]', t: '<b>Sauvegarde</b> tes données de temps en temps : elles sont seulement sur cet appareil.' }] },
    apres: { t: 'Après le vol', d: 'Heures, trace, photos, carnet', e: [
      rub('moi', 'Appuie sur <b>Moi</b>.'),
      { s: '#aww-moi [data-a="ouvre"][data-id="vols"]', t: 'Appuie sur <b>Mes vols enregistrés</b>.', f: 'appui' },
      { s: '.p-cadre .p-corps', t: 'Chaque vol fait avec <b>En vol</b> arrive ici. Ouvre-le pour voir tes heures, ajouter des photos ou le mettre dans ton carnet.' }] },
  };
  const LENT = 12000;   // au-delà, le bouton attendu n'est pas là : on le dit au lieu de rester muet
  const visible = (x) => x.getClientRects().length > 0 && getComputedStyle(x).visibility !== 'hidden';
  const trouve = (s) => { const [q, mot] = s.split('|'); return [...document.querySelectorAll(q)].reverse().find((x) => visible(x) && (!mot || x.textContent.trim().startsWith(mot))) || null; };
  // où poser la bulle : du côté où elle ne couvre pas ce qu'elle montre
  const cote = (r, H) => (r.top + r.bottom > H ? 'haut' : 'bas');
  console.assert(cote({ top: 700, bottom: 760 }, 800) === 'haut' && cote({ top: 40, bottom: 90 }, 800) === 'bas', 'cote : bulle à l\'opposé du bouton');
  let fin = null;

  function joue(id) {
    if (fin) fin(); const pl = document.querySelector('.r-actions [data-a="plus"][aria-expanded="true"]'); if (pl) pl.click();   // menu Plus resté ouvert : sur téléphone, il couvre les boutons suivants
    const T = TUTOS[id], rond = el('div', 't-rond'), bulle = el('section', 't-bulle'); let i = -1, cible = null, vu = null, debut = 0, perdu = false, attend = false;
    bulle.setAttribute('role', 'dialog'); bulle.setAttribute('aria-label', `Tuto : ${T.t}`); rond.hidden = true; document.body.append(rond, bulle);
    const arret = () => { clearInterval(h); document.removeEventListener('click', appui, true); window.removeEventListener('keydown', touche, true); rond.remove(); bulle.remove(); fin = null; };
    const ecrit = (html, boutons) => { bulle.innerHTML = `<p class="t-n">${A.esc(T.t)}${i < T.e.length ? ` · ${i + 1} sur ${T.e.length}` : ''}</p><p class="t-t" aria-live="polite">${html}</p><div class="t-bts">${boutons}</div>`; };
    const STOP = '<button type="button" data-t="stop">Arrêter</button>', SUITE = '<button type="button" data-t="suite" class="t-fort">Suivant</button>';
    const consigne = (e) => ecrit(e.t, STOP + (e.f === 'appui' ? '<button type="button" data-t="moi">Fais-le pour moi</button>' : SUITE));
    function avance() {
      i++; cible = vu = null; debut = Date.now(); perdu = false; rond.hidden = true;
      if (i >= T.e.length) { const F = store.get('tutos', []); if (!F.includes(id)) store.set('tutos', [...F, id]); clearInterval(h); bulle.dataset.cote = 'bas'; ecrit('<b>C\'est fait.</b> Tu peux revoir ce tuto quand tu veux, dans Aide.', '<button type="button" data-t="stop">Fermer</button><button type="button" data-t="liste" class="t-fort">Autre tuto</button>'); return; }
      const e = T.e[i]; attend = !!e.long && !trouve(e.s) && !(e.saute && trouve(e.saute)); if (attend) ecrit('Le site calcule. Patiente un peu…', STOP); else consigne(e); suit();
    }
    function suit() {   // le site bouge (calcul, défilement, écran qui s'ouvre) : on recherche le bouton à chaque passage
      const e = T.e[i]; if (!e) return; if (e.saute && trouve(e.saute)) { avance(); return; }
      cible = trouve(e.s);
      if (!cible) { const f = !i && trouve('#detail-close'); if (f) f.click();   // téléphone : un résultat ou une fiche cache la barre des rubriques
        if (e.long && /…/.test((document.querySelector('#pf-prog') || {}).textContent || '')) debut = Date.now();   // calcul encore en cours (météo lente)
        rond.hidden = true; if (!perdu && Date.now() - debut > (e.long ? 60000 : LENT)) { perdu = true; ecrit('Je ne vois pas ce bouton sur ton écran. Vérifie qu\'il ne manque rien à la page, ou passe à la suite.', `${STOP}<button type="button" data-t="suite">Passer</button><button type="button" data-t="debut" class="t-fort">Recommencer</button>`); } return; }
      if (perdu) { i--; avance(); return; }
      if (attend) { attend = false; consigne(e); }
      if (vu !== cible) { vu = cible; cible.scrollIntoView({ block: 'center', inline: 'nearest' }); }
      const r = cible.getBoundingClientRect(), m = 6, haut = Math.max(4, r.top - m), bas = Math.min(innerHeight - 4, r.bottom + m); rond.hidden = bas - haut < 10; bulle.dataset.cote = cote(r, innerHeight);
      Object.assign(rond.style, { left: `${Math.max(4, r.left - m)}px`, top: `${haut}px`, width: `${Math.min(innerWidth - 8, r.width + 2 * m)}px`, height: `${bas - haut}px` });
    }
    const appui = (ev) => {
      const b = ev.target.closest('[data-t]'); if (b && bulle.contains(b)) { ev.stopPropagation(); const a = b.dataset.t; if (a === 'stop') arret(); else if (a === 'suite') avance(); else if (a === 'debut') { i = -1; avance(); } else if (a === 'liste') { arret(); K.ouvre('tutos'); } else if (cible) cible.click(); return; }
      const e = T.e[i]; if (e && e.f === 'appui' && cible && cible.contains(ev.target)) setTimeout(avance);   // après l'effet du bouton
    };
    const touche = (ev) => { if (ev.key === 'Escape' && bulle.contains(document.activeElement)) { ev.stopImmediatePropagation(); arret(); } };
    document.addEventListener('click', appui, true); window.addEventListener('keydown', touche, true); const h = setInterval(suit, 250); fin = arret; avance();
  }

  window.AWW_tutos = (z) => {
    const F = store.get('tutos', []);
    z.innerHTML = `<p class="p-mot t-intro">Choisis ce que tu veux faire. Une bulle te montre les boutons, un par un.</p><div class="p-liste">${Object.entries(TUTOS).map(([k, x]) => `<button type="button" class="p-choix" data-tuto="${k}"><b>${x.t}</b><span>${x.d}${F.includes(k) ? ' · déjà vu ✓' : ''}</span></button>`).join('')}</div>`;
    z.onclick = (e) => { const b = e.target.closest('[data-tuto]'); if (!b) return; const id = b.dataset.tuto; K.fermeTout(); joue(id); };
  };
  Object.assign(window.AWW_tutos, { TUTOS, joue });
})();
