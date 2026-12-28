/* « Mon groupe » : quelques pilotes qui se connaissent partagent ce qu'ils observent, et s'ils le veulent leur position pendant un vol. Un seul lien à ouvrir, pas de compte.
   Tout passe chiffré par une boîte (redesign/boite.js). Une observation est l'avis d'un pilote : elle n'entre dans aucun calcul ni verdict. */
(function () {
  const A = window.AWW, K = window.AWW_kit, B = window.AWW_boite; if (!A || !K || !B) return;
  const { esc, store } = A, { el } = K, VIE_OBS = 4 * 3600, VIE_POS = 1800, PAS = 60e3, NOTE = 140;
  const groupe = () => store.get('groupe', null), nomT = (id) => (A.aptByIcao[id] || {}).name || id;
  const age = (ms) => { const m = Math.max(0, Math.round(ms / 6e4)); return m < 1 ? 'à l\'instant' : m < 60 ? `il y a ${m} min` : `il y a ${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}`; };

  // ---------- fonctions pures : un message vient d'un autre appareil, tout est vérifié avant l'affichage
  const TURB = ['aucune', 'légère', 'modérée', 'forte'], nb = (x, a, b) => (x === '' || x == null || !(+x >= a && +x <= b) ? null : +x), mot = (x, n) => String(x ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
  function observation(o) {
    if (!o || !/^[A-Z]{2}[A-Z0-9]{2}$/.test(o.id || '')) return null;
    const r = { id: o.id, nom: mot(o.nom, 30) || 'Un pilote', plafond: nb(o.plafond, 0, 20000), visi: nb(o.visi, 0, 100), turb: TURB.includes(o.turb) ? o.turb : '', note: mot(o.note, NOTE) };
    return r.plafond == null && r.visi == null && !r.turb && !r.note ? null : r;
  }
  const phrase = (o) => [o.plafond != null && `plafond ${o.plafond.toLocaleString('fr-FR')} ft`, o.visi != null && `visibilité ${o.visi.toLocaleString('fr-FR')} km`, o.turb && `turbulence ${o.turb}`, o.note].filter(Boolean).join(', ');
  // position d'un autre avion : null si elle est illisible ; vieille au-delà de 3 min, oubliée au-delà de 15
  function position(o, ms) {
    if (!o || !Array.isArray(o.p) || !(Math.abs(+o.p[0]) <= 90 && Math.abs(+o.p[1]) <= 180) || !(ms < 15 * 6e4)) return null;
    return { nom: mot(o.nom, 30) || 'Un pilote', reg: mot(o.reg, 10), p: [+o.p[0], +o.p[1]], alt: nb(o.alt, -1000, 30000), gs: nb(o.gs, 0, 400), trk: nb(o.trk, 0, 360), arr: /^[A-Z]{2}[A-Z0-9]{2}$/.test(o.arr || '') ? o.arr : '', vieux: ms > 3 * 6e4, age: ms };
  }
  console.assert(observation({ id: 'LFBP', plafond: '1500', nom: ' Zoé ' }).plafond === 1500 && observation({ id: 'LFBP' }) === null && observation({ id: '<b>', note: 'x' }) === null && observation({ id: 'LFBP', turb: 'énorme', visi: -3 }) === null && phrase(observation({ id: 'LFBP', plafond: 0, turb: 'forte' })) === 'plafond 0 ft, turbulence forte', 'observation : vérifiée');
  console.assert(position({ p: [43, 0], alt: 2000 }, 1000).alt === 2000 && !position({ p: [43, 0] }, 1000).vieux && position({ p: [43, 0] }, 4 * 6e4).vieux && position({ p: [43, 0] }, 16 * 6e4) === null && position({ p: [430, 0] }, 0) === null && position({ p: ['a', 0] }, 0) === null && position(null, 0) === null, 'position : vérifiée, âgée, oubliée');

  // retour d'expérience sur un terrain ; null s'il est illisible ou daté du futur
  const SUJETS = ['Arrivée et circuit', 'Piste', 'Au sol', 'Radio', 'Météo', 'Accueil', 'Autre'];
  function retour(o, now = Date.now()) {
    if (!o || !/^[A-Z]{2}[A-Z0-9]{2}$/.test(o.ad || '') || !/^[\w-]{6,24}$/.test(o.k || '') || !(+o.t > 0 && +o.t <= now + 864e5)) return null; const txt = mot(o.txt, 500); if (!txt) return null;
    return { k: o.k, ad: o.ad, t: +o.t, th: SUJETS.includes(o.th) ? o.th : 'Autre', q: /^(0?[1-9]|[12]\d|3[0-6])[LRC]?$/.test(o.q || '') ? o.q : '', grave: o.grave === true, txt, nom: mot(o.nom, 30) };
  }
  console.assert(retour({ ad: 'LFBP', k: 'abcdef', t: 5, txt: ' x  y ', th: '<b>', q: '40', grave: 1 }, 9).txt === 'x y' && retour({ ad: 'LFBP', k: 'abcdef', t: 5, txt: 'x', th: '<b>', q: '40', grave: 1 }, 9).th === 'Autre' && !retour({ ad: 'LFBP', k: 'abcdef', t: 5, txt: 'x', q: '40' }, 9).q && retour({ ad: 'LFBP', k: 'abcdef', t: 5, txt: ' ' }, 9) === null && retour({ ad: '<i>', k: 'abcdef', t: 5, txt: 'x' }, 9) === null && retour({ ad: 'LFBP', k: 'abcdef', t: 9e12, txt: 'x' }, 9) === null, 'retour : vérifié');

  // ---------- retours d'expérience : un seul message par pilote, avec toutes ses notes partagées (la boîte tient 40 messages) ; renvoyé s'il change, ou au bout de 30 jours pour qu'il ne s'efface pas
  let echangeR = null;
  const jetons = () => store.get('rexJetons', []), oublie = async (x) => { await (await B.ouvre(x.code, 'rex')).retire(x.jeton); store.set('rexJetons', jetons().filter((y) => y.jeton !== x.jeton)); };   // ce que cet appareil a écrit, noté avant l'envoi
  // quitter : après l'envoi en cours, retire tout ce qui a pu partir, puis oublie le partage de chaque note (revenir ne repartage rien)
  const quitteR = (code) => (echangeR = (echangeR || Promise.resolve()).catch(() => {}).then(async () => {
    const s = store.get('rexGroupe', null), J = jetons().filter((x) => x.code === code); if (s && s.code === code && !J.some((x) => x.jeton === s.jeton)) J.push({ code, jeton: s.jeton });
    for (const x of J) await oublie(x);
    store.set('rex', Object.fromEntries(Object.entries(store.get('rex', {})).map(([k, { part, ...r }]) => [k, part && part !== code ? { ...r, part } : r]))); ['groupe', 'rexGroupe', 'rexRecu'].forEach((k) => store.set(k, null));
  }));
  const retours = () => (echangeR = (echangeR || Promise.resolve()).catch(() => {}).then(async () => {   // l'un après l'autre : le dernier changement part toujours
    const g = groupe(); if (!g) return; const b = await B.ouvre(g.code, 'rex'), M = store.get('rex', {}), l = Object.entries(M).filter(([, r]) => r.part === g.code).map(([k, { part: _, ...r }]) => ({ ...r, k })), h = JSON.stringify([g.nom, l]);
    let s = store.get('rexGroupe', null); const connu = s && s.code === g.code; if (!connu) s = { code: g.code, jeton: B.sort(32), h: '', t: 0 };
    if (l.length ? h !== s.h || Date.now() - s.t > 30 * 864e5 : connu && s.h !== null) {   // h : '' tant que l'envoi n'est pas confirmé (réponse perdue : à refaire), null une fois tout retiré
      store.set('rexGroupe', { ...s, h: '' }); if (l.length) { const J = jetons(); if (!J.some((x) => x.jeton === s.jeton)) store.set('rexJetons', [...J, { code: g.code, jeton: s.jeton }]); await b.ecris({ nom: g.nom, l }, { jeton: s.jeton, vie: 90 * 86400 }); } else await b.retire(s.jeton);
      store.set('rexGroupe', { ...s, h: l.length ? h : null, t: Date.now() });
    }
    for (const x of jetons().filter((y) => y.code === g.code && y.jeton !== s.jeton)) await oublie(x);   // deux appareils reliés ont écrit chacun de leur côté : un seul message reste
    const moi = await b.moi(s.jeton), R = (await b.lis()).filter((x) => x.a !== moi).flatMap((x) => (Array.isArray(x.o.l) ? x.o.l : []).slice(0, 300).map((r) => retour({ ...r, nom: x.o.nom })).filter(Boolean).map((r) => ({ ...r, nom: r.nom || 'Un pilote' })));
    if (groupe() && groupe().code === g.code) store.set('rexRecu', { code: g.code, t: Date.now(), l: R });
  }));

  // ---------- observations
  async function observations() {
    const g = groupe(); if (!g) return []; const L = await (await B.ouvre(g.code, 'obs')).lis();
    return L.map((x) => ({ x, o: observation(x.o) })).filter((y) => y.o).map(({ x, o }) => ({ ...o, a: x.a, age: x.age })).sort((a, b) => a.age - b.age);
  }
  let couche = null;
  function surCarte(L) {
    if (!A.L || !A.map) return; if (!couche) couche = A.L.layerGroup().addTo(A.map); couche.clearLayers(); const vus = new Set();
    L.forEach((o) => { const a = A.aptByIcao[o.id]; if (!a || vus.has(o.id)) return; vus.add(o.id); const t = `${nomT(o.id)}, ${o.nom}, ${age(o.age)} : ${phrase(o)}`;
      A.L.marker([+a.la, +a.lo], { zIndexOffset: 2500, title: t, alt: t, icon: A.L.divIcon({ className: 'g-obs', html: `<span>${esc(o.nom)}</span>`, iconSize: [0, 0], iconAnchor: [0, -14] }) }).on('click', () => K.ouvre('groupe')).addTo(couche); });
  }
  let branche = false;
  function discret() { if (branche || !groupe()) return; branche = true; const va = () => { if (!document.hidden && groupe()) observations().then(surCarte).catch((e) => console.warn('groupe', e.message)); }; retours().catch((e) => console.warn('retours', e.message)); K.style('redesign/groupe.css').then(va); setInterval(va, 10 * 6e4); }

  // ---------- pendant le vol : ma position part toutes les minutes si je l'ai demandé, celles des autres reviennent en même temps
  function vol() {
    const g = groupe(); if (!g || !g.position) return null;
    const v = store.get('groupeVol', null), jeton = v && v.code === g.code && Date.now() - v.t < 6 * 36e5 ? v.jeton : B.sort(32); store.set('groupeVol', { code: g.code, jeton, t: Date.now() });   // page rechargée en vol : même avion, pas un second
    let b = null, moi = '', der = 0, occupe = false, autres = [], recu = 0, fini = false;
    const pret = B.ouvre(g.code, 'pos').then(async (x) => { b = x; moi = await x.moi(jeton); });
    return {
      async position(f, arr, reg) {
        const t = Date.now(); if (fini || occupe || t - der < PAS) return; occupe = true; der = t;
        try { await pret; await b.ecris({ nom: g.nom, reg: reg || '', p: f.p.map((x) => +(+x).toFixed(4)), alt: f.alt == null ? null : Math.round(f.alt), gs: f.gs == null ? null : Math.round(f.gs), trk: f.trk == null ? null : Math.round(f.trk), arr: arr || '' }, { jeton, vie: VIE_POS }); autres = (await b.lis()).filter((x) => x.a !== moi); recu = Date.now(); if (fini) await b.retire(jeton); }
        catch (e) { console.warn('groupe', e.message); } finally { occupe = false; }   // réseau absent en vol : normal, nouvel essai une minute plus tard
      },
      autres: () => autres.map((x) => position(x.o, x.age + Date.now() - recu)).filter(Boolean),
      recu: () => recu,
      fin() { fini = true; store.set('groupeVol', null); pret.then(() => b.retire(jeton)).catch(() => {}); },
    };
  }

  // ---------- écran
  window.AWW_groupe = (z, recu) => {
    let L = null, panne = '', saisie = false, dernier = '';
    const dit = (t, non) => { dernier = t; const e = z.querySelector('.u-etat'); if (e) { e.textContent = t; e.classList.toggle('u-non', !!non); } };
    const miennes = () => store.get('obsMiennes', []).filter((x) => Date.now() - x.t < VIE_OBS * 1000);
    const liste = () => (panne ? `<p>${esc(panne)}</p>` : !L ? '<p>Lecture…</p>' : !L.length ? '<p>Aucune observation dans les 4 dernières heures.</p>' : `<ul class="g-l">${L.map((o) => `<li><b>${esc(nomT(o.id))}</b> <small>${esc(o.id)}</small><span>${esc(phrase(o))}</span><small>${esc(o.nom)}, ${age(o.age)}</small>${miennes().some((m) => m.a === o.a) ? `<button type="button" class="p-bt" data-u="retire" data-a="${esc(o.a)}">Retirer</button>` : ''}</li>`).join('')}</ul>`);
    async function relis() { try { L = await observations(); panne = ''; surCarte(L); } catch (x) { panne = x.message; } const e = z.querySelector('.g-liste'); if (e) e.innerHTML = liste(); }
    function dessine() {
      const g = groupe(), prenom = esc((g && g.nom) || store.get('suiviNom', '') || '');
      if (!g) {
        z.innerHTML = `<section class="p-carte"><h3>Volez ensemble</h3><p>Partage ce que tu observes en vol avec quelques pilotes que tu connais : plafond, visibilité, turbulence. Et si tu veux, ta position.</p>
          <form class="u-form"><label><span>Ton prénom</span><input name="nom" maxlength="30" autocomplete="given-name" value="${prenom}"></label><label><span>Le lien du groupe, si tu en as reçu un</span><input name="code" autocomplete="off" autocapitalize="off" spellcheck="false" value="${esc(recu || '')}"></label><p class="u-etat" role="status"></p><button type="submit" class="p-bt p-fort">${recu ? 'Rejoindre le groupe' : 'Créer ou rejoindre'}</button></form></section>`;
      } else {
        const f = store.get('prep2.form', {}), t = f.arr || f.dep || 'LFBP';
        z.innerHTML = `<section class="p-carte"><h3>Observations du groupe</h3><div class="g-liste">${liste()}</div>${saisie ? `<form class="u-form" data-f="obs"><label><span>Terrain (code OACI)</span><input name="id" maxlength="4" autocapitalize="characters" autocomplete="off" required value="${esc(t)}"></label><div class="g-deux"><label><span>Plafond, en ft</span><input name="plafond" type="number" min="0" max="20000" step="100" inputmode="numeric"></label><label><span>Visibilité, en km</span><input name="visi" type="number" min="0" max="100" step="any" inputmode="decimal"></label></div>
            <label><span>Turbulence</span><select name="turb"><option value="">Non indiquée</option>${TURB.map((x) => `<option>${x}</option>`).join('')}</select></label><label><span>Autre chose</span><input name="note" maxlength="${NOTE}" autocomplete="off" placeholder="Brouillard dans la vallée"></label><button type="submit" class="p-bt p-fort">Envoyer au groupe</button></form>` : '<div class="p-actes"><button type="button" class="p-bt p-fort" data-u="saisir">Ajouter une observation</button><button type="button" class="p-bt" data-u="relis">Actualiser</button></div>'}<p class="u-etat" role="status">${esc(dernier)}</p></section>
          <section class="p-carte"><h3>Voler à plusieurs</h3><label class="g-case"><input type="checkbox" data-u="position" ${g.position ? 'checked' : ''}><span>Partager ma position avec le groupe pendant « En vol »</span></label><p>Chacun voit les autres sur sa carte, avec une à trois minutes de retard. <b>Ce n'est pas un anticollision</b> : regarde dehors et parle à la radio.</p></section>
          <section class="p-carte"><h3>Inviter un pilote</h3><p class="u-lien">${esc(B.lien('groupe', g.code))}</p><p>Toute personne qui a ce lien lit et écrit dans le groupe. Sur iPhone et iPad, le lien se colle dans le site ouvert depuis son icône : « Moi », « Mon groupe ».</p><div class="p-actes"><button type="button" class="p-bt" data-u="envoie">${navigator.share ? 'Envoyer le lien' : 'Copier le lien'}</button><button type="button" class="p-bt u-stop" data-u="quitte">Quitter le groupe</button></div></section>
          <section class="p-carte"><h3>Ce qu'il faut savoir</h3><ul class="u-l"><li>Une observation est l'avis d'un pilote, pas une donnée officielle. Elle ne change jamais le résultat de ta préparation.</li><li>Elle s'efface au bout de 4 heures, une position au bout de 30 minutes. Un retour d'expérience partagé reste 90 jours après la dernière visite de son auteur.</li><li>Tout est chiffré : le serveur ne peut rien lire.</li></ul></section>`;
      }
    }
    z.addEventListener('submit', async (ev) => {
      ev.preventDefault(); const f = ev.target, v = (k) => f.elements[k].value.trim(), b = f.querySelector('button');
      if (f.dataset.f !== 'obs') {
        const nom = v('nom'), c = v('code') ? B.code(v('code'), 'groupe') : B.sort(16); if (!nom) { dit('Écris ton prénom : les autres sauront qui parle.', true); f.elements.nom.focus(); return; } if (!c) { dit('Ce lien n\'est pas complet : demande-le à nouveau.', true); return; }
        b.disabled = true; dit('Connexion…'); try { await (await B.ouvre(c, 'obs')).lis(); store.set('groupe', { code: c, nom, position: false }); dernier = ''; dessine(); branche = false; discret(); relis(); } catch (x) { b.disabled = false; dit(x.message, true); } return;
      }
      const g = groupe(), o = observation({ id: v('id').toUpperCase(), nom: g.nom, plafond: v('plafond'), visi: v('visi'), turb: v('turb'), note: v('note') }); if (!A.aptByIcao[v('id').toUpperCase()]) { dit('Terrain inconnu : écris son code, par exemple LFBP.', true); return; } if (!o) { dit('Remplis au moins une ligne.', true); return; }
      b.disabled = true; try { const x = await B.ouvre(g.code, 'obs'), jeton = B.sort(32); await x.ecris(o, { jeton, vie: VIE_OBS }); store.set('obsMiennes', [...miennes(), { a: await x.moi(jeton), jeton, t: Date.now() }]); saisie = false; dernier = 'Observation envoyée.'; dessine(); relis(); } catch (x) { b.disabled = false; dit(x.message, true); }
    });
    z.addEventListener('change', (ev) => { if (ev.target.dataset.u === 'position') { store.set('groupe', { ...groupe(), position: ev.target.checked }); dit(ev.target.checked ? 'Ta position partira au prochain « En vol ».' : 'Ta position ne part plus.'); } });
    z.addEventListener('click', async (ev) => {
      const b = ev.target.closest('button[data-u]'); if (!b) return; const u = b.dataset.u, g = groupe();
      if (u === 'saisir') { saisie = true; dernier = ''; dessine(); z.querySelector('[name="plafond"]').focus(); } else if (u === 'relis') { dit(''); relis(); } else if (u === 'envoie') B.donne('Groupe Aéro Météo', 'Rejoins mon groupe de pilotes :', B.lien('groupe', g.code), dit);
      else if (u === 'quitte') { if (!(await window.AWW_confirm('Quitter ce groupe ? Garde le lien si tu veux y revenir. Tes retours d\'expérience partagés sont retirés du groupe.'))) return; b.disabled = true; try { await quitteR(g.code); } catch (x) { b.disabled = false; dit(`Rien n'est quitté, tes retours partagés ne sont pas encore retirés : ${x.message}`, true); return; } if (couche) couche.clearLayers(); L = null; dernier = ''; dessine(); }
      else if (u === 'retire') { const m = miennes().find((x) => x.a === b.dataset.a); if (!m) return; b.disabled = true; try { await (await B.ouvre(g.code, 'obs')).retire(m.jeton); store.set('obsMiennes', miennes().filter((x) => x.a !== m.a)); relis(); } catch (x) { b.disabled = false; dit(x.message, true); } }
    });
    dessine(); if (groupe()) { if (recu && B.code(recu, 'groupe') !== groupe().code) dit('Tu es déjà dans un groupe : quitte-le d\'abord pour en rejoindre un autre.', true); relis(); }
  };
  Object.assign(window.AWW_groupe, { discret, vol, observations, retours, retour, phrase, age });
})();
