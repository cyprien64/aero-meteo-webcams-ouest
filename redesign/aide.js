/* Écran « Aide et données » du nouveau graphisme (refonte #80, arborescence 5). Lu au premier appui sur « Aide » (shell.js), seulement en redesign.
   Tout vient de l'existant : état de la collecte (sec-dash.js), aide, visite et nouveautés (extras.js), liens (map.js), et les chapitres de redesign/guide.html rangés selon docs/refonte/guide-plan.md.
   Le guide n'est pas recopié : une correction dans redesign/guide.html se voit ici aussi. */
(function () {
  const A = window.AWW, K = window.AWW_kit, X = window.AWW_aideKit; if (!A || !K || !X) return;
  const { ico, el } = K, { esc } = A, $ = (s) => document.querySelector(s);
  const mac = matchMedia('(min-width: 1001px)');
  const fr = (iso) => String(iso).split('-').reverse().join('/');

  // rubriques du futur guide (plan, partie 4) → chapitres de redesign/guide.html, par leur ancre
  const PLAN = [['Démarrer', ['debut', 'tutos', 'ecran']], ['Carte', ['reglette', 'couches', 'zones', 'vues', 'recherche', 'clicdroit', 'mesurer']], ['Météo', ['terrains', 'radar', 'comparer', 'fiche']],
    ['Préparer', ['prep', 'verdict', 'onglets', 'pdf', 'envoyer', 'carte-route', 'depart', 'repeter', 'sejour', 'envol', 'proche', 'apres', 'actions', 'options']], ['Moi', ['historique', 'mesoutils', 'carnet', 'donnees']], ['Aide et données', ['etat', 'aide', 'progresser', 'outils', 'probleme']]];
  function chapitres(doc) {
    const C = {}; let c = null;
    [...doc.querySelectorAll('main > *')].forEach((x) => { if (x.matches('h2[id]')) c = C[x.id] = { titre: x.textContent.replace(/^\d+\.\s*/, '').trim(), corps: [] }; else if (x.matches('footer, h2')) c = null; else if (c) c.corps.push(x); });
    return C;
  }

  const bt = (a, t, x = '') => `<button type="button" class="i-btn" data-a="${a}" ${x}>${t}</button>`;
  const rang = (a, t, s) => `<button type="button" class="a-rang" data-a="${a}"><b>${t}</b><span>${s}</span><i aria-hidden="true">›</i></button>`;
  const ETAT = { ok: 'ok', mid: 'verifier', bad: 'panne' }, etat = (k, t) => `<span class="aww-etat" data-etat="${ETAT[k]}">${ico(ETAT[k])}${t}</span>`;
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
          <p class="i-note">Calcul des cycles de 28 jours ; le SIA fait foi.</p>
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
          z.querySelectorAll('[id]').forEach((x) => x.removeAttribute('id'));
          f.append(d);
        });
      });
      f.append(el('div', 'i-actes', lien)); return f;
    },
    tutos: () => rang('tutos', 'Montre-moi comment faire', 'une bulle te montre les vrais boutons, un par un'),
    aide: () => rang('points', 'Comment ça marche', 'l\'essentiel en quelques points') + rang('visite', 'Visite guidée', `${X.etapes} étapes sur la carte`),
    entrainement: () => rang('metar', 'S\'entraîner au METAR', 'des questions sur les vrais messages du moment') + rang('fiabilite', 'La prévision disait vrai ?', 'les TAF des 60 derniers jours, comparés aux METAR'),
    neuf: () => X.nouveautes(),
    liens() {
      const B = [...document.querySelectorAll('#tools button')], tete = ['NOTAM SOFIA', 'SIA (VAC)', 'Aeroweb', 'Assistant IA Info-Pilote'], l = (b) => `<button type="button" class="a-rang" data-a="lien" data-n="${B.indexOf(b)}"><b>${esc(b.textContent)}</b><i aria-hidden="true">›</i></button>`;
      const un = tete.map((t) => B.find((b) => b.textContent === t)).filter(Boolean), reste = B.filter((b) => !un.includes(b));
      return un.map(l).join('') + (reste.length ? `<details><summary>Les ${reste.length} autres sites</summary>${reste.map(l).join('')}</details>` : '');
    },
    probleme: () => `<p>Copie le rapport et envoie-le avec deux mots sur ce que tu faisais.</p>${bt('signaler', 'Signaler un problème')}`,
    propos: () => `<p><b>Outil d'aide</b> : la préparation réglementaire reste SOFIA-Briefing, le SIA et aviation.meteo.fr.</p><p class="i-note">Conçu et réalisé par Cyprien Agulhon.</p>${$('#btn-zip') ? bt('zip', 'Télécharger le site') : ''}`,
  };
  const TITRES = { tutos: 'Petits tutos', etat: 'État des données', guide: 'Guide d\'utilisation', aide: 'Aide', entrainement: 'Pour progresser', neuf: 'Nouveautés', liens: 'Liens utiles', probleme: 'Un problème ?', propos: 'À propos' };
  const COLS = () => (mac.matches ? [['tutos', 'etat', 'guide'], ['aide', 'entrainement', 'neuf', 'liens', 'probleme', 'propos']] : [['tutos', 'etat', 'aide', 'entrainement', 'guide', 'neuf', 'liens', 'probleme', 'propos']]);

  const S = el('section', 'aww-ciel'); S.id = 'aww-aide'; S.dataset.ciel = 'neutre'; S.hidden = true; S.setAttribute('aria-label', 'Aide et données');
  S.innerHTML = '<h2>Aide et données</h2><div id="a-corps"></div>'; const corps = S.querySelector('#a-corps'), Z = {};
  Object.entries(TITRES).forEach(([k, t]) => { Z[k] = el('section', 'i-carte', `<h3>${t}</h3><div class="a-z"></div>`); Z[k].dataset.c = k; });
  const range = () => corps.replaceChildren(...COLS().map((c) => { const d = el('div', 'i-col'); d.append(...c.map((k) => Z[k])); return d; }));   // les cartes sont déplacées, jamais refaites : un chapitre ouvert le reste
  async function remplit(k) { const z = Z[k].lastChild; if (!z.childNodes.length) z.innerHTML = '<p class="i-note">Chargement…</p>'; const h = await CARTES[k](); if (typeof h === 'string') z.innerHTML = h; else z.replaceChildren(h); Z[k].dataset.ok = '1'; }

  const marque = (r) => document.querySelectorAll('#aww-nav [data-rub]').forEach((x) => (x.dataset.rub === r ? x.setAttribute('aria-current', 'page') : x.removeAttribute('aria-current')));
  const montre = (on) => { S.hidden = !on; document.body.classList.toggle('aww-aide', on); ['#map', '#panel'].forEach((s) => { const x = $(s); if (x) x.inert = on; }); };
  const ouvre = (k) => { const d = corps.querySelector(`[data-ch="${k}"]`); if (d) { d.open = true; d.scrollIntoView({ block: 'start' }); d.firstChild.focus({ preventScroll: true }); } };
  const quitte = (f) => () => { montre(false); marque('carte'); f(); };
  const ACTES = {
    journal: () => X.donnees().then(() => window.AWW_DASH.state()), points: () => X.points(), visite: quitte(() => X.visite()), signaler: () => $('#btn-log').click(), zip: () => $('#btn-zip').click(), metar: () => window.AWW_kit.ouvre('metar'), tutos: () => window.AWW_kit.ouvre('tutos'), fiabilite: () => window.AWW_kit.ouvre('fiabilite'),
    lien: (b) => document.querySelectorAll('#tools button')[+b.dataset.n].click(), relire: (b) => remplit(b.closest('[data-c]').dataset.c),
  };
  S.addEventListener('click', (e) => {
    const b = e.target.closest('[data-a]'); if (b) { ACTES[b.dataset.a](b); return; }
    const l = e.target.closest('.a-txt a[href^="#"]'); if (l) { e.preventDefault(); ouvre(l.getAttribute('href').slice(1)); }
  });
  mac.addEventListener('change', range);
  $('#aww-nav').addEventListener('click', (e) => { const b = e.target.closest('[data-rub]'); if (b && b.dataset.rub !== 'aide' && !S.hidden) montre(false); }, true);
  if (typeof MutationObserver !== 'undefined') new MutationObserver(() => { if (!$('#detail').hidden && !S.hidden) { montre(false); if ($('#aww-nav [aria-current]')?.dataset.rub === 'aide') marque('carte'); } }).observe($('#detail'), { attributes: true, attributeFilter: ['hidden'] });
  range(); $('#aww-nav').after(S);

  const style = K.style('redesign/moi.css');   // mêmes cartes et boutons que l'écran Moi
  window.AWW_aide = async () => {
    await style; if (!$('#detail').hidden) $('#detail-close').click();
    montre(true); setTimeout(() => { if (!S.hidden) marque('aide'); });
    Object.keys(CARTES).forEach((k) => { if (k !== 'guide' || !Z[k].dataset.ok || Z[k].querySelector('[data-a=relire]')) remplit(k); });   // le guide ne change pas pendant la visite ; l'état des données est relu à chaque ouverture
  };
})();
