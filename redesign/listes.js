/* Check-lists personnelles : recopiées par le pilote, gardées sur son appareil. */
(function () {
  const A = window.AWW, K = window.AWW_kit;
  if (!A || !K) return;
  const { esc } = A, { style } = K, cle = 'listes', limiteListes = 20, limitePoints = 200, limiteTexte = 200, douzeHeures = 12 * 36e5;

  function parseTexte(texte) {
    const phases = [];
    let phase = null, tropLong = 0, total = 0;
    for (const ligne of String(texte).split(/\r?\n/).map((x) => x.trim()).filter(Boolean)) {
      if (ligne.startsWith('#') || ligne.endsWith(':')) {
        const titre = ligne.startsWith('#') ? ligne.slice(1).trim().replace(/:$/, '').trim() : ligne.slice(0, -1).trim();
        if (titre) { phase = { titre, points: [] }; phases.push(phase); }
      } else {
        if (!phase) { phase = { titre: 'Général', points: [] }; phases.push(phase); }
        total++;
        if (ligne.length > limiteTexte) tropLong++;
        phase.points.push({ texte: ligne, coche: false, date: 0 });
      }
    }
    return { phases: phases.filter((p) => p.points.length), total, tropLong };
  }
  const compte = (phases) => phases.reduce((n, p) => n + p.points.length, 0);
  console.assert((() => {
    const p = parseTexte('Avant vol:\nPoint un\n# Démarrage\nContact principal\n' + 'x'.repeat(201));
    return p.phases.length === 2 && p.phases[0].titre === 'Avant vol' && p.total === 3 && p.tropLong === 1 &&
      compte(p.phases) === 3 && parseTexte('<b>texte</b>').phases[0].points[0].texte === '<b>texte</b>';
  })(), 'listes : phases, limites et texte brut');

  const valide = (d) => d && d.version === 1 && Array.isArray(d.listes) && d.listes.every((l) =>
    l && typeof l.id === 'string' && typeof l.nom === 'string' && typeof l.immat === 'string' &&
    Array.isArray(l.phases) && l.phases.every((p) => typeof p.titre === 'string' && Array.isArray(p.points) &&
      p.points.every((x) => x && typeof x.texte === 'string' && typeof x.coche === 'boolean' && Number.isFinite(x.date))));
  let donnees, erreurLecture = '';
  try {
    const brut = localStorage.getItem('aww.' + cle);
    donnees = brut === null ? { version: 1, listes: [] } : A.store.get(cle, null);
    if (!valide(donnees)) throw new Error('Données absentes ou illisibles');
  } catch {
    donnees = { version: 1, listes: [] };
    erreurLecture = 'Les listes enregistrées sont illisibles ou le stockage est inaccessible. Elles ne seront pas remplacées.';
  }
  let listes = donnees.listes, choisi = listes[0]?.id || '', phaseActive = 0, editeur = null, message = erreurLecture;
  const id = () => (window.crypto && crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`);
  const liste = () => listes.find((x) => x.id === choisi);
  const pointsTexte = (phases) => phases.map((p) => `${p.titre === 'Général' ? '' : `# ${p.titre}\n`}${p.points.map((x) => x.texte).join('\n')}`).join('\n');
  const texteErreur = () => 'Enregistrement impossible : le stockage de cet appareil est plein ou inaccessible. Tes changements n’ont pas été enregistrés.';

  function enregistre(nouvelles) {
    const valeur = { version: 1, listes: nouvelles }, json = JSON.stringify(valeur);
    try {
      A.store.set(cle, valeur);
      if (localStorage.getItem('aww.' + cle) !== json || !valide(A.store.get(cle, null))) throw new Error('écriture impossible');
      listes = nouvelles;
      return true;
    } catch {
      message = texteErreur();
      return false;
    }
  }
  function totalCoche(l) {
    return l.phases.reduce((n, p) => n + p.points.filter((x) => x.coche).length, 0);
  }
  function reste(p) {
    return p.points.filter((x) => !x.coche).length;
  }
  function apercu(phases) {
    if (!phases.length) return '<p class="al-vide">Colle le texte de ta check-list pour voir l’aperçu.</p>';
    return phases.map((p) => `<section class="al-phase"><h4>${esc(p.titre)}</h4><ul>${p.points.map((x) => `<li>${esc(x.texte)}</li>`).join('')}</ul></section>`).join('');
  }
  function apercuEditeur() {
    const p = parseTexte(editeur.texte), alertes = [];
    if (p.tropLong) alertes.push(`${p.tropLong} point${p.tropLong > 1 ? 's dépassent' : ' dépasse'} ${limiteTexte} caractères : raccourcis-les toi-même, le texte n’est pas coupé.`);
    if (p.total > limitePoints) alertes.push(`${p.total} points : la limite est de ${limitePoints}. Aucun point ne sera supprimé automatiquement.`);
    return `<div class="al-apercu" aria-live="polite"><h3>Aperçu · ${p.total} point${p.total > 1 ? 's' : ''}</h3>${alertes.map((x) => `<p class="al-erreur">${esc(x)}</p>`).join('')}${apercu(p.phases)}</div>`;
  }
  function formulaire() {
    const ed = editeur, actuelle = ed.id && listes.find((x) => x.id === ed.id);
    const ordre = actuelle ? parseTexte(ed.texte).phases.map((p, pi) => `<section class="al-ordre"><h4>${esc(p.titre)}</h4>${p.points.map((x, i) => `<div class="al-ordre-ligne"><span>${esc(x.texte)}</span><button type="button" class="i-btn" data-a="monter" data-phase="${pi}" data-point="${i}" aria-label="Monter le point ${i + 1}">↑</button><button type="button" class="i-btn" data-a="descendre" data-phase="${pi}" data-point="${i}" aria-label="Descendre le point ${i + 1}">↓</button></div>`).join('')}</section>`).join('') : '';
    return `<form class="al-form" data-f="liste">
      <label>Nom de la liste<input name="nom" required value="${esc(ed.nom)}" autocomplete="off"></label>
      <label>Immatriculation (facultative)<input name="immat" value="${esc(ed.immat)}" autocomplete="off"></label>
      <label>Points de ta check-list, un par ligne<textarea name="texte" rows="8" required>${esc(ed.texte)}</textarea></label>
      <p class="al-note">Une ligne qui finit par « : » ou commence par « # » devient un titre de phase.</p>
      ${apercuEditeur()}
      ${actuelle ? `<details class="al-reordre"><summary>Changer l’ordre des points</summary>${ordre || '<p>Aucun point à déplacer.</p>'}</details>` : ''}
      <div class="al-actions"><button class="i-btn i-pri" type="submit">Enregistrer</button><button class="i-btn" type="button" data-a="annuler">Annuler</button></div>
    </form>`;
  }
  function affiche() {
    const l = liste(), bloque = erreurLecture;
    let contenu;
    if (bloque) contenu = `<p class="al-erreur" role="alert">${esc(bloque)}</p>`;
    else if (editeur) contenu = formulaire();
    else if (!l) contenu = `<div class="al-carte"><h3>Mes check-lists</h3><p>Aucune liste pour l’instant. Recopie celle de ton manuel de vol ou de ton club.</p><button class="i-btn i-pri" type="button" data-a="nouveau">Créer une liste</button></div>`;
    else {
      const ph = l.phases[phaseActive] || l.phases[0], restePhase = reste(ph), coche = totalCoche(l), total = compte(l.phases);
      const phasesAnciennes = l.phases.flatMap((p, pi) => p.points.map((x, xi) => ({ p, pi, x, xi })))
        .some(({ x }) => x.coche && Date.now() - x.date > douzeHeures);
      const suivant = phaseActive < l.phases.length - 1;
      contenu = `<div class="al-carte">
        <div class="al-titre"><div><h3>${esc(l.nom)}</h3><p class="al-meta">${l.immat ? `Immatriculation : ${esc(l.immat)}` : 'Immatriculation non indiquée'}</p></div>
          <label class="al-choix"><span class="al-sr">Choisir une liste</span><select data-a="choisir">${listes.map((x) => `<option value="${esc(x.id)}" ${x.id === l.id ? 'selected' : ''}>${esc(x.nom)}</option>`).join('')}</select></label>
        </div>
        <p class="al-compte" aria-live="polite">${coche} sur ${total}</p>
        ${phasesAnciennes ? `<div class="al-ancien" role="status"><p>Des coches datent de plus de 12 h. Tu peux recommencer.</p><button class="i-btn" type="button" data-a="recommencer">Tout décocher</button></div>` : ''}
        <section class="al-phase al-lecture" aria-label="Phase ${esc(ph.titre)}">
          <div class="al-phase-entete"><h4>${esc(ph.titre)}</h4><span>Phase ${phaseActive + 1} sur ${l.phases.length}</span></div>
          <p class="al-reste">${restePhase ? `${restePhase} point${restePhase > 1 ? 's restent' : ' reste'} non coché${restePhase > 1 ? 's' : ''} dans cette phase.` : 'Tous les points de cette phase sont cochés.'}</p>
          <ul>${ph.points.map((x, i) => `<li class="al-point ${!cocheEtAvant(ph, i) && !x.coche ? 'al-priorite' : ''}"><label><input type="checkbox" data-point-id="${esc(l.id)}" data-phase="${phaseActive}" data-point="${i}" ${x.coche ? 'checked' : ''}><span>${esc(x.texte)}</span></label></li>`).join('')}</ul>
        </section>
        <div class="al-nav">
          <button class="i-btn" type="button" data-a="precedente" ${phaseActive === 0 ? 'disabled' : ''}>Phase précédente</button>
          <button class="i-btn i-pri" type="button" data-a="suivante" ${suivant ? '' : 'disabled'}>${suivant ? 'Phase suivante' : 'Dernière phase'}</button>
        </div>
        <div class="al-actions al-gestion">
          <button class="i-btn" type="button" data-a="modifier">Modifier</button><button class="i-btn" type="button" data-a="dupliquer">Dupliquer</button>
          <button class="i-btn" type="button" data-a="decocher">Tout décocher</button><button class="i-btn al-danger" type="button" data-a="supprimer">Supprimer</button>
          <button class="i-btn i-pri" type="button" data-a="nouveau" ${listes.length >= limiteListes ? 'disabled' : ''}>Créer une liste</button>
        </div>
        <p class="al-note">Gardée sur cet appareil, même hors réseau. ${listes.length} sur ${limiteListes} listes.${listes.length >= limiteListes ? ' Limite atteinte : supprime une liste pour en créer une autre.' : ''}</p>
      </div>`;
    }
    root.innerHTML = `<div class="al-entete"><h2>Mes check-lists</h2><p>Recopie la check-list de ton manuel de vol : elle seule fait foi.</p></div>${message ? `<p class="al-message" role="status">${esc(message)}</p>` : ''}${contenu}`;
  }
  function cocheEtAvant(ph, index) {
    return ph.points.slice(0, index).some((x) => !x.coche);
  }
  function nouveauEditeur(l = null, dupliquer = false) {
    editeur = {
      id: l && !dupliquer ? l.id : '',
      nom: dupliquer ? `Copie de ${l.nom}` : l?.nom || '',
      immat: l?.immat || '',
      texte: l ? pointsTexte(l.phases) : '',
    };
    affiche();
    root.querySelector('[name="nom"]')?.focus();
  }
  async function confirme(messageTexte) {
    return typeof window.AWW_confirm === 'function' && await window.AWW_confirm(messageTexte);
  }
  function action(a, b) {
    const l = liste();
    if (a === 'nouveau') return nouveauEditeur();
    if (a === 'annuler') { editeur = null; message = ''; return affiche(); }
    if (a === 'choisir') { choisi = b.value; phaseActive = 0; message = ''; return affiche(); }
    if (a === 'modifier' && l) return nouveauEditeur(l);
    if (a === 'dupliquer' && l) return nouveauEditeur(l, true);
    if (a === 'suivante' && l && phaseActive < l.phases.length - 1) {
      const n = reste(l.phases[phaseActive]);
      message = n ? `Tu quittes cette phase : ${n} point${n > 1 ? 's restent' : ' reste'} non coché${n > 1 ? 's' : ''}.` : 'Tous les points de cette phase sont cochés.';
      phaseActive++; return affiche();
    }
    if (a === 'precedente' && phaseActive > 0) { phaseActive--; message = ''; return affiche(); }
    if (a === 'monter' || a === 'descendre') {
      const pi = +b.dataset.phase, xi = +b.dataset.point, phases = editeur && editeur.id ? parseTexte(editeur.texte).phases : [];
      const p = phases[pi];
      const cible = xi + (a === 'monter' ? -1 : 1);
      if (p && p.points[cible]) {
        [p.points[xi], p.points[cible]] = [p.points[cible], p.points[xi]];
        editeur.texte = pointsTexte(phases);
        affiche();
        root.querySelector('.al-reordre').open = true;
        root.querySelector(`[data-a="${a}"][data-phase="${pi}"][data-point="${Math.min(xi, cible)}"]`)?.focus();
      }
      return;
    }
    if (!l) return;
    if (a === 'decocher' || a === 'recommencer') {
      return confirme('Tout décocher dans cette check-list ?').then((oui) => {
        if (!oui) return;
        const copie = listes.map((x) => x.id !== l.id ? x : ({ ...x, phases: x.phases.map((p) => ({ ...p, points: p.points.map((x) => ({ ...x, coche: false, date: 0 })) })) }));
        message = enregistre(copie) ? 'Toutes les coches ont été retirées.' : message;
        affiche();
      });
    }
    if (a === 'supprimer') {
      return confirme(`Supprimer la liste « ${l.nom} » ?`).then((oui) => {
        if (!oui) return;
        const copie = listes.filter((x) => x.id !== l.id);
        if (enregistre(copie)) { choisi = copie[0]?.id || ''; phaseActive = 0; message = 'Liste supprimée.'; }
        affiche();
      });
    }
  }
  let root = null;
  function installe(boiteCible) {
    const boite = typeof boiteCible === 'string' ? document.querySelector(boiteCible) : boiteCible;
    if (!boite || typeof boite.append !== 'function') return null;
    if (root) { boite.append(root); return root; }
    root = document.createElement('section');
    root.className = 'aww-listes';
    root.setAttribute('aria-label', 'Mes check-lists');
    boite.append(root);
    root.addEventListener('click', (e) => {
      const b = e.target.closest('[data-a]');
      if (b && b.tagName === 'BUTTON' && root.contains(b)) action(b.dataset.a, b);
    });
    root.addEventListener('change', (e) => {
      if (e.target.matches('[data-a="choisir"]')) action('choisir', e.target);
      if (!e.target.matches('[data-point-id]')) return;
      const li = listes.find((x) => x.id === e.target.dataset.pointId), p = li?.phases[+e.target.dataset.phase], x = p?.points[+e.target.dataset.point];
      if (!x) return;
      const copie = listes.map((l) => l.id !== li.id ? l : ({ ...l, phases: l.phases.map((phase, pi) => ({ ...phase, points: phase.points.map((point, xi) => pi === +e.target.dataset.phase && xi === +e.target.dataset.point ? { ...point, coche: e.target.checked, date: e.target.checked ? Date.now() : 0 } : point) })) }));
      const identifiant = e.target.dataset.pointId, pi = e.target.dataset.phase, xi = e.target.dataset.point;
      const y = window.scrollY;
      if (enregistre(copie)) message = '';
      affiche();
      window.scrollTo(0, y);
      root.querySelector(`[data-point-id="${CSS.escape(identifiant)}"][data-phase="${pi}"][data-point="${xi}"]`)?.focus({ preventScroll: true });
    });
    root.addEventListener('input', (e) => {
      if (editeur && e.target.name === 'texte') { editeur.texte = e.target.value; root.querySelector('.al-apercu').outerHTML = apercuEditeur(); }
      if (editeur && e.target.name === 'nom') editeur.nom = e.target.value;
      if (editeur && e.target.name === 'immat') editeur.immat = e.target.value;
    });
    root.addEventListener('submit', (e) => {
      if (!e.target.matches('[data-f="liste"]')) return;
      e.preventDefault();
      const f = e.target, nom = f.elements.nom.value.trim(), immat = f.elements.immat.value.trim(), texte = f.elements.texte.value, p = parseTexte(texte);
      editeur = { ...editeur, nom, immat, texte };
      if (!nom) { message = 'Donne un nom à cette liste.'; affiche(); return; }
      if (!p.total) { message = 'Ajoute au moins un point à la check-list.'; affiche(); return; }
      if (p.tropLong) { message = `Raccourcis chaque point de plus de ${limiteTexte} caractères. Aucun texte n’est coupé.`; affiche(); return; }
      if (p.total > limitePoints) { message = `Cette liste contient ${p.total} points ; la limite est de ${limitePoints}. Aucun point n’a été supprimé.`; affiche(); return; }
      const ancienne = editeur.id && listes.find((x) => x.id === editeur.id);
      if (!ancienne && listes.length >= limiteListes) { message = `La limite est de ${limiteListes} listes. Supprime une liste avant d’en créer une autre.`; affiche(); return; }
      const nouvelle = { id: ancienne?.id || id(), nom, immat, phases: p.phases };
      const copie = ancienne ? listes.map((x) => x.id === ancienne.id ? nouvelle : x) : [...listes, nouvelle];
      if (enregistre(copie)) {
        choisi = nouvelle.id; phaseActive = 0; editeur = null; message = 'Liste enregistrée.';
      }
      affiche();
    });
    style('redesign/listes.css').catch((e) => console.error('listes.css', e));
    affiche();
    return root;
  }
  window.AWW_listes = installe;
})();
