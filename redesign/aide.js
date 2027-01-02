/* Écran « Aide et données » du nouveau graphisme (refonte #80, arborescence 5). Lu au premier appui sur « Aide » (shell.js), seulement en redesign.
   Tout vient de l'existant : état de la collecte (sec-dash.js), aide et nouveautés (extras.js), liens (map.js), et les chapitres de redesign/guide.html rangés selon docs/refonte/guide-plan.md.
   Le guide n'est pas recopié : une correction dans redesign/guide.html se voit ici aussi. */
(function () {
  const A = window.AWW, K = window.AWW_kit, X = window.AWW_aideKit; if (!A || !K || !X) return;
  const { ico, el } = K, { esc } = A, $ = (s) => document.querySelector(s);
  const mac = matchMedia('(min-width: 1001px)');
  const fr = (iso) => String(iso).split('-').reverse().join('/');

  // rubriques du futur guide (plan, partie 4) → chapitres de redesign/guide.html, par leur ancre
  const PLAN = [['Démarrer', ['debut', 'tutos', 'ecran']], ['Carte', ['reglette', 'couches', 'zones', 'vues', 'recherche', 'clicdroit', 'mesurer']], ['Météo', ['terrains', 'radar', 'comparer', 'fiche']],
    ['Préparer', ['prep', 'verdict', 'onglets', 'pdf', 'relecture', 'envoyer', 'passager', 'carte-route', 'depart', 'nuit', 'etsi', 'portes', 'memoire', 'repeter', 'ciel3d', 'simu', 'vent', 'tdp3d', 'montagne', 'vallee', 'reel', 'pret', 'regles-montagne', 'ecouter', 'volable', 'sejour', 'envol', 'proche', 'apres', 'film', 'rex', 'actions', 'options']], ['Moi', ['historique', 'monavion', 'mesoutils', 'bilan', 'atterr', 'pire', 'allure', 'parti', 'calendrier', 'jumeaux', 'remonte', 'cherche', 'carnet', 'appareils', 'groupe', 'sortie', 'siri', 'widget', 'donnees']], ['Aide et données', ['etat', 'vieprivee', 'aide', 'progresser', 'outils', 'gene', 'probleme']]];
  function chapitres(doc) {
    const C = {}; let c = null;
    [...doc.querySelectorAll('main > *')].forEach((x) => { if (x.matches('h2[id]')) c = C[x.id] = { titre: x.textContent.replace(/^\d+\.\s*/, '').trim(), corps: [] }; else if (x.matches('footer, h2')) c = null; else if (c) c.corps.push(x); });
    return C;
  }

  const bt = (a, t, x = '') => `<button type="button" class="i-btn" data-a="${a}" ${x}>${t}</button>`;
  const rang = (a, t, s) => `<button type="button" class="a-rang" data-a="${a}"><b>${t}</b><span>${s}</span><i aria-hidden="true">›</i></button>`;
  const ETAT = { ok: 'ok', mid: 'verifier', bad: 'panne' }, etat = (k, t) => `<span class="aww-etat" data-etat="${ETAT[k]}">${ico(ETAT[k])}${t}</span>`;
  // PDF fabriqués par tests/guide_pdf.mjs : pages et poids contrôlés par tests/test_site.js
  const PDF = [['aero-meteo-memo', 'Débuter en deux pages', 2, '0,2'], ['aero-meteo-demarrage', 'Livret de démarrage', 19, '2,6'], ['aero-meteo-guide', 'Guide complet', 86, '11,8']];
  const BUTS = [['vol', 'Préparer un vol', 'du départ à la réponse'], ['resultat', 'Comprendre le résultat', 'le verdict, les alertes, les onglets'], ['meteo', 'Regarder la météo', 'tes terrains, les webcams, le radar'], ['carte', 'Me servir de la carte', 'avancer dans le temps, choisir la vue'], ['pars', 'Partir et voler', 'les derniers contrôles avant le départ']];   // petits tutos (redesign/tutos.js)
  const CARTES = {
    async etat() {
      try {
        await X.donnees(); const d = await window.AWW_DASH.etat(), lim = (h) => (h < 48 ? h + ' h' : h / 24 + ' j'), pb = d.rows.filter((r) => r.fresh !== 'ok' || r.rel !== 'ok').length;
        const lue = d.st && d.st.run;
        return `<div class="i-lg"><small>Dernière collecte</small><b>${lue ? `${new Date(d.st.run).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })}, ${d.ago(d.runH)}` : 'inconnue (état de la collecte illisible)'}</b></div>
          <p class="a-bilan">${!lue || !d.rows.length ? etat('bad', 'état inconnu, à vérifier') : pb ? etat('mid', `${pb} donnée${pb > 1 ? 's' : ''} sur ${d.rows.length} à regarder`) : etat('ok', 'toutes les données sont bonnes')}</p>
          <ul class="a-don">${d.rows.map((r) => `<li><b>${esc(r.nom)}</b><span>${Number.isFinite(r.age) ? `collecte réussie ${d.ago(r.age)}` : r.age === Infinity ? 'aucune collecte réussie' : 'âge inconnu'} · seuil ${lim(r.h)}</span><span>dernier essai : ${esc(r.relWhy)}</span><span class="a-q">${etat(r.fresh, `Fraîcheur : ${d.lbl[r.fresh]}`)}${etat(r.rel, `Fiabilité : ${d.lbl[r.rel]}`)}</span></li>`).join('')}</ul>
          <p class="i-note">Fraîcheur : comparée au seuil du site (pas réglementaire). Fiabilité : dernier essai et cycle AIRAC.</p>
          <div class="i-lg"><small>Cycle AIRAC en vigueur</small><b>du ${fr(d.cyc.debut)} au ${fr(d.cyc.fin)}</b></div><div class="i-lg"><small>Prochain</small><b>${fr(d.cyc.suivant)}</b></div>
          <p class="i-note">Calcul des cycles de 28 jours ; le SIA fait foi.</p>${bt('airac', 'Voir les VAC modifiées')}
          <p class="i-note">${esc(window.AWW_LOG.omText())}</p>${bt('journal', 'Ouvrir le journal technique')}`;
      } catch (e) { console.warn('état des données', e); return `<p>${etat('bad', 'état des données non chargé, à vérifier')}</p>${bt('relire', 'Réessayer')}`; }
    },
    async guide() {
      let C; try { const r = await fetch('redesign/guide.html'); if (!r.ok) throw new Error(`redesign/guide.html ${r.status}`); C = chapitres(new DOMParser().parseFromString(await r.text(), 'text/html')); if (!Object.keys(C).length) throw new Error('redesign/guide.html illisible'); } catch (e) { console.warn('guide', e); C = null; }
      const lien = `<a class="i-btn" href="${esc(X.guide.replace(/guide\.html$/, 'redesign/guide.html'))}" target="_blank" rel="noopener">Ouvrir le guide en une page</a>`;
      if (!C) return `<p>Guide non chargé (réseau ?).</p><div class="i-actes">${bt('relire', 'Réessayer')}${lien}</div>`;
      const vus = PLAN.flatMap(([, l]) => l), autres = Object.keys(C).filter((k) => !vus.includes(k)), G = autres.length ? [...PLAN, ['Autres', autres]] : PLAN;   // un chapitre ajouté au guide n'est jamais perdu
      const f = el('div', '', '<p class="i-note">Images du site, avec une météo simulée.</p>');
      G.forEach(([t, l]) => {
        f.append(el('h4', '', t));
        l.filter((k) => C[k]).forEach((k) => {
          const d = el('details', 'a-ch', `<summary>${esc(C[k].titre)}</summary><div class="a-txt"></div>`), z = d.lastChild; d.dataset.ch = k; z.append(...C[k].corps);
          z.querySelectorAll('.steps').forEach((x) => x.classList.remove('steps'));   // sur la carte, .steps est la barre des 3 étapes
          z.querySelectorAll('img').forEach((x) => { x.src = new URL(x.getAttribute('src'), new URL('redesign/guide.html', location.href)).href; });   // adresses écrites pour redesign/guide.html
          z.querySelectorAll('a[href^="#"]').forEach((x) => { x.href = new URL('redesign/guide.html' + x.getAttribute('href'), location.href).href; x.target = '_blank'; x.rel = 'noopener'; });   // un autre chapitre : dans la page du guide, pas sur la carte
          z.querySelectorAll('[id]').forEach((x) => x.removeAttribute('id'));
          f.append(d);
        });
      });
      f.append(el('div', 'i-actes', lien)); return f;
    },
    tutos: () => `<p class="i-note">Une bulle te montre les vrais boutons, un par un.</p>${BUTS.map(([id, t, s]) => `<button type="button" class="a-rang" data-a="but" data-id="${id}"><b>${t}</b><span>${s}</span><i aria-hidden="true">›</i></button>`).join('')}${rang('exemple', 'Voir un vol d\'exemple', 'de Pau à Biarritz, calculé puis expliqué')}${rang('tutos', 'Montre-moi comment faire', 'tous les petits tutos')}<details class="a-films"><summary>Regarder en vidéo, sans le son</summary><div class="a-films__l"><p class="i-note">Chargement…</p></div></details>`,
    pdf: () => PDF.map(([f, t, n, mo]) => `<a class="a-rang" href="redesign/guide/${f}.pdf" download="${f}.pdf"><b>${t}</b><span>PDF, ${n} pages, ${mo} Mo</span><i aria-hidden="true">↓</i></a>`).join('') + '<p class="i-note">À lire sans réseau ou à imprimer. Images avec une météo simulée.</p>',
    aide: () => rang('points', 'Comment ça marche', 'l\'essentiel en quelques points'),
    entrainement: () => rang('cherche', 'Cherche l\'erreur', 'une préparation inventée, et une seule faute à trouver') + rang('remonte', 'Remonter le temps', 'un vrai jour passé : tu pars, tu attends ou tu renonces') + rang('metar', 'S\'entraîner au METAR', 'des questions sur les vrais messages du moment') + rang('fiabilite', 'La prévision disait vrai ?', 'les TAF des 60 derniers jours, comparés aux METAR') + rang('jumeaux', 'Les jours qui ressemblent à aujourd\'hui', 'le même ciel les années passées, et ce qu\'il est devenu') + rang('calendrier', 'Calendrier du ciel', 'les mois et les heures où le vol à vue est le plus souvent possible'),
    neuf: () => X.nouveautes(),
    liens() {
      const B = [...document.querySelectorAll('#tools button')], vus = new Set(), l = (b) => { vus.add(b); return `<button type="button" class="a-rang" data-a="lien" data-n="${B.indexOf(b)}"><b>${esc(b.textContent)}</b><i aria-hidden="true">›</i></button>`; };
      const G = [['Webcams', /webcam|sky »/i], ['Météo', /satellite|radar|foudre|windy|metar|holfuy/i], ['Trafic', /safesky|flarm|flightradar|spotair/i], ['NOTAM', /notam/i], ['Autres', /./]], un = ['NOTAM SOFIA', 'SIA (VAC)', 'Aeroweb', 'Carte OACI'].map((t) => B.find((b) => b.textContent === t)).filter(Boolean);
      return un.map(l).join('') + G.map(([t, r]) => { const x = B.filter((b) => !vus.has(b) && r.test(b.textContent)); return x.length ? `<details><summary>${t} (${x.length})</summary>${x.map(l).join('')}</details>` : ''; }).join('');   // un site ajouté tombe dans « Autres », jamais perdu
    },
    probleme: () => `<p>Un écran n'est pas clair ? Dis-le en un appui.</p>${bt('gene', 'Ça m\'a gêné')}<p>Une panne ? Copie le rapport et envoie-le avec deux mots sur ce que tu faisais.</p>${bt('signaler', 'Signaler un problème')}${bt('panne', 'Signaler les pannes tout seul')}${bt('services', 'État des services')}`,
    propos: () => `<p><b>Outil d'aide</b> : la préparation réglementaire reste SOFIA-Briefing, le SIA et aviation.meteo.fr.</p><p><a href="redesign/guide.html#vieprivee" target="_blank" rel="noopener">Vie privée et sources</a></p><p class="i-note">Conçu et réalisé par Cyprien Agulhon.</p>${$('#btn-zip') ? bt('zip', 'Télécharger le site') : ''}`,
  };
  // vidéos des tutos : la liste vient de redesign/tutos.js, une vidéo n'est lue qu'au moment où on la choisit
  async function films(d) {
    const z = d.querySelector('.a-films__l');
    try { if (!window.AWW_tutos) await K.lire('script', 'src', 'redesign/tutos.js'); } catch (e) { console.warn('vidéos', e); z.innerHTML = '<p>Liste non chargée (réseau ?). Ferme cette ligne et ouvre-la de nouveau.</p>'; return; }
    const { TUTOS: T, RANGS: R } = window.AWW_tutos;
    z.innerHTML = R.map(([t, l]) => `<h4>${t}</h4>${l.map((k) => `<button type="button" class="a-rang" data-a="film" data-id="${k}" aria-expanded="false"><b>${T[k].t}</b><i aria-hidden="true">▸</i></button>`).join('')}`).join('');
  }
  function film(b) {
    const la = b.nextElementSibling, ouvert = la && la.matches('.a-film'); corps.querySelectorAll('.a-film').forEach((x) => { x.previousElementSibling.setAttribute('aria-expanded', 'false'); x.remove(); }); if (ouvert) return;   // une seule à la fois
    const t = `Vidéo sans le son : ${window.AWW_tutos.TUTOS[b.dataset.id].t}`, f = el('div', 'a-film', '<video controls muted playsinline preload="none" width="540" height="1202"></video><p class="i-note" role="status"></p>'), v = f.firstChild;
    v.title = t; v.setAttribute('aria-label', t); v.muted = true; v.addEventListener('error', () => { f.lastChild.textContent = 'Vidéo non chargée : vérifie le réseau. Le tuto lui-même marche toujours.'; });
    v.src = `redesign/guide/videos/${b.dataset.id}.mp4`; b.after(f); b.setAttribute('aria-expanded', 'true'); const p = v.play(); if (p) p.catch(() => {});   // lecture automatique refusée : le bouton Lire du lecteur reste là
  }
  const TITRES = { tutos: 'Que veux-tu faire ?', pdf: 'Guides à emporter', etat: 'État des données', guide: 'Guide d\'utilisation', aide: 'Aide', entrainement: 'Pour progresser', neuf: 'Nouveautés', liens: 'Liens utiles', probleme: 'Un problème ?', propos: 'À propos' };
  const COLS = () => (mac.matches ? [['tutos', 'pdf', 'guide'], ['aide', 'entrainement', 'liens', 'probleme', 'etat', 'neuf', 'propos']] : [['tutos', 'pdf', 'aide', 'guide', 'entrainement', 'liens', 'probleme', 'etat', 'neuf', 'propos']]);

  const S = el('section', 'aww-ciel'); S.id = 'aww-aide'; S.dataset.ciel = 'neutre'; S.hidden = true; S.setAttribute('aria-label', 'Aide et données');
  S.innerHTML = '<h2>Aide</h2><div id="a-corps"></div>'; const corps = S.querySelector('#a-corps'), Z = {};
  Object.entries(TITRES).forEach(([k, t]) => { Z[k] = el('section', 'i-carte', `<h3>${t}</h3><div class="a-z"></div>`); Z[k].dataset.c = k; });
  const range = () => corps.replaceChildren(...COLS().map((c) => { const d = el('div', 'i-col'); d.append(...c.map((k) => Z[k])); return d; }));   // les cartes sont déplacées, jamais refaites : un chapitre ouvert le reste
  async function remplit(k) { const z = Z[k].lastChild; if (!z.childNodes.length) z.innerHTML = '<p class="i-note">Chargement…</p>'; const h = await CARTES[k](); if (typeof h === 'string') z.innerHTML = h; else z.replaceChildren(h); Z[k].dataset.ok = '1'; }

  const marque = (r) => document.querySelectorAll('#aww-nav [data-rub]').forEach((x) => (x.dataset.rub === r ? x.setAttribute('aria-current', 'page') : x.removeAttribute('aria-current')));
  const montre = (on) => { S.hidden = !on; document.body.classList.toggle('aww-aide', on); ['#map', '#panel'].forEach((s) => { const x = $(s); if (x) x.inert = on; }); };
  const ouvre = (k) => { const d = corps.querySelector(`[data-ch="${k}"]`); if (d) { d.open = true; d.scrollIntoView({ block: 'start' }); d.firstChild.focus({ preventScroll: true }); } };
  const ACTES = {
    journal: () => X.donnees().then(() => window.AWW_DASH.state()), points: () => X.points(), signaler: () => $('#btn-log').click(), zip: () => $('#btn-zip').click(), panne: () => window.AWW_kit.ouvre('panne'), gene: () => window.AWW_kit.ouvre('gene', {}), calendrier: () => window.AWW_kit.ouvre('calendrier'), jumeaux: () => window.AWW_kit.ouvre('jumeaux'), remonte: () => window.AWW_kit.ouvre('remonte'), services: () => window.AWW_kit.ouvre('services'), airac: () => window.AWW_kit.ouvre('airac'), metar: () => window.AWW_kit.ouvre('metar'), tutos: () => window.AWW_kit.ouvre('tutos'), but: (b) => window.AWW_kit.ouvre('tutos', b.dataset.id), exemple: () => window.AWW_kit.ouvre('exemple'), fiabilite: () => window.AWW_kit.ouvre('fiabilite'),
    cherche: () => window.AWW_kit.ouvre('cherche'), lien: (b) => document.querySelectorAll('#tools button')[+b.dataset.n].click(), relire: (b) => remplit(b.closest('[data-c]').dataset.c), film,
  };
  console.assert([...Object.entries(CARTES).filter(([k]) => /^(aide|entrainement|tutos)$/.test(k)).map(([, f]) => f()).join('').matchAll(/data-a="(\w+)"/g)].every((m) => ACTES[m[1]]), 'aide : un bouton sans action');
  S.addEventListener('click', (e) => {
    const b = e.target.closest('[data-a]'); if (b) { ACTES[b.dataset.a](b); return; }
    const l = e.target.closest('.a-txt a[href^="#"]'); if (l) { e.preventDefault(); ouvre(l.getAttribute('href').slice(1)); }
  });
  S.addEventListener('toggle', (e) => { if (e.target.matches('.a-films') && e.target.open && !e.target.querySelector('[data-a]')) films(e.target); }, true);
  mac.addEventListener('change', range);
  $('#aww-nav').addEventListener('click', (e) => { const b = e.target.closest('[data-rub]'); if (b && b.dataset.rub !== 'aide' && !S.hidden) montre(false); }, true);
  if (typeof MutationObserver !== 'undefined') new MutationObserver(() => { if (!$('#detail').hidden && !S.hidden) { montre(false); if ($('#aww-nav [aria-current]')?.dataset.rub === 'aide') marque('carte'); } }).observe($('#detail'), { attributes: true, attributeFilter: ['hidden'] });
  range(); $('#aww-nav').after(S);

  const style = K.style('redesign/moi.css');   // mêmes cartes et boutons que l'écran Moi
  window.AWW_aide = async () => {
    const carte = window.AWW_cible; window.AWW_cible = ''; await style; if (!$('#detail').hidden) $('#detail-close').click();
    montre(true); setTimeout(() => { if (!S.hidden) marque('aide'); });
    Object.keys(CARTES).forEach((k) => { if (k !== 'guide' || !Z[k].dataset.ok || Z[k].querySelector('[data-a=relire]')) remplit(k); });   // le guide ne change pas pendant la visite ; l'état des données est relu à chaque ouverture
    const [c, ch] = (carte || '').split(':'); if (Z[c]) Z[c].scrollIntoView({ block: 'start' });   // « guide:nuit » : la carte, puis son chapitre
    if (ch) for (let n = 50; n-- && !S.hidden;) { if (corps.querySelector(`[data-ch="${ch}"]`)) { ouvre(ch); break; } await new Promise((r) => setTimeout(r, 100)); }
  };
})();
