/* Vols modèles : trajets habituels gardés sur cet appareil, sans heure de départ imposée. */
(function () {
  const A = window.AWW, K = window.AWW_kit;
  if (!A || !K) return;
  const { esc, store, APTS } = A, { el, style } = K, KEY = 'modeles.vols', $ = (s, r = document) => r.querySelector(s);

  function prochaineHeure(now) {
    const d = new Date(now);
    d.setMinutes(0, 0, 0);
    d.setHours(d.getHours() + 1);
    return d;
  }
  function heureLocale(d) {
    const pad = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }
  function trajet(nom, form, when, now) {
    return !!nom && !!form && typeof form === 'object' && !!form.dep && !!form.arr && Number.isFinite(when) && when > now;
  }
  console.assert(prochaineHeure(new Date(2026, 11, 24, 10, 23)).getHours() === 11
    && prochaineHeure(new Date(2026, 11, 24, 23, 45)).getDate() === 25
    && trajet('Vol', { dep: 'LFBP', arr: 'LFBZ' }, 1001, 1000)
    && !trajet('<b>', { dep: 'LFBP' }, 1001, 1000)
    && !trajet('Vol', { dep: 'LFBP', arr: 'LFBZ' }, 1000, 1000), 'vols modèles : heure suivante et validation du trajet');

  const valideModele = (m) => !!m && typeof m === 'object' && typeof m.name === 'string'
    && m.name.trim().length > 0 && m.form && typeof m.form === 'object' && !Array.isArray(m.form)
    && typeof m.form.dep === 'string' && typeof m.form.arr === 'string'
    && !Object.hasOwn(m.form, 'time')
    && (m.hour === '' || m.hour == null || (/^\d{2}:\d{2}$/.test(m.hour) && +m.hour.slice(0, 2) < 24 && +m.hour.slice(3) < 60));
  function charge() {
    try {
      const raw = localStorage.getItem('aww.' + KEY);
      if (raw === null) return { ok: true, data: [] };
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return { ok: false, data: [] };
      const data = store.get(KEY, []);
      if (!Array.isArray(data) || JSON.stringify(data) !== JSON.stringify(parsed) || data.length > 30 || data.some((m) => !valideModele(m))) return { ok: false, data: [] };
      return { ok: true, data };
    } catch { return { ok: false, data: [] }; }
  }
  function nomPropose(f) {
    const nomTerrain = (id) => {
      const a = (APTS || []).find((x) => x.icao === id);
      return a && a.name ? a.name : id || 'non indiqué';
    };
    return `${nomTerrain(f.dep)} → ${nomTerrain(f.arr)}`;
  }

  window.AWW_modeles = (boite, options = {}) => {
    if (!boite || typeof boite.replaceChildren !== 'function') return;
    const actuel = options.actuel && typeof options.actuel === 'object' ? options.actuel : null;
    const ouvrir = typeof options.ouvrir === 'function' ? options.ouvrir : null;
    let data = [], notice = '', erreurStockage = false, stockageMessage = '', edite = null;
    const root = el('section', 'aww-modeles');
    root.setAttribute('aria-labelledby', 'modeles-titre');
    boite.replaceChildren(root);

    function ecrit(next) {
      try {
        store.set(KEY, next);
        const verif = charge();
        if (!verif.ok || JSON.stringify(verif.data) !== JSON.stringify(next)) throw new Error('écriture impossible');
        data = next;
        erreurStockage = false;
        stockageMessage = '';
        return true;
      } catch {
        erreurStockage = true;
        stockageMessage = 'Enregistrement impossible sur cet appareil. Tes changements ne sont pas gardés.';
        return false;
      }
    }
    function champ(l, html) { return `<label><span>${l}</span><input ${html}></label>`; }
    function champMasse(nom, libelle, value) {
      return champ(libelle, `name="${nom}" type="number" min="0" step="any" inputmode="decimal" required value="${esc(value ?? '')}"`);
    }
    function formHtml() {
      if (!edite) return '';
      if (edite.type === 'nouveau') return `<form data-form="nouveau">
        ${champ('Nom du trajet', `name="nom" maxlength="70" required autocomplete="off" value="${esc(edite.nom)}"`)}
        ${champ('Heure habituelle (facultative)', `name="heure" type="time" value="${esc(edite.heure || '')}"`)}
        <div class="i-actes"><button type="submit" class="i-btn i-pri">Garder ce trajet</button><button type="button" class="i-btn" data-act="annuler">Annuler</button></div>
      </form><p class="i-note">L’heure de ce vol ne sera pas gardée.</p>`;
      if (edite.type === 'renommer') return `<form data-form="renommer">
        ${champ('Nom du trajet', `name="nom" maxlength="70" required autocomplete="off" value="${esc(data[edite.index].name)}"`)}
        <div class="i-actes"><button type="submit" class="i-btn i-pri">Enregistrer</button><button type="button" class="i-btn" data-act="annuler">Annuler</button></div>
      </form>`;
      const m = data[edite.index], f = m.form, next = prochaineHeure(Date.now()), start = heureLocale(next);
      const date = start.slice(0, 10), time = m.hour || start.slice(11);
      return `<form data-form="ouvrir" data-index="${edite.index}">
        <p>Choisis le jour et l’heure de départ.</p>
        ${champ('Jour du départ', `name="date" type="date" required value="${esc(date)}"`)}
        ${champ('Heure locale', `name="time" type="time" required value="${esc(time)}"`)}
        <p class="i-note">Vérifie les masses et le carburant du jour.</p>
        ${champMasse('m1', 'Pilote (kg)', f.m1)}
        ${champMasse('m2', 'Copilote / passager avant (kg)', f.m2)}
        ${champMasse('m3', 'Passagers arrière (kg)', f.m3)}
        ${champMasse('fuel', 'Carburant au départ (L)', f.fuel)}
        <div class="i-actes"><button type="submit" class="i-btn i-pri">Vérifier et préparer</button><button type="button" class="i-btn" data-act="annuler">Annuler</button></div>
      </form>`;
    }
    function carte(m, i) {
      const f = m.form;
      if (edite && edite.type === 'renommer' && edite.index === i) return `<article class="vm-carte"><h3>${esc(m.name)}</h3>${formHtml()}</article>`;
      const editOuverture = edite && edite.type === 'ouvrir' && edite.index === i ? formHtml() : '';
      const actions = `<div class="vm-actions">
        <button type="button" class="i-btn i-pri" data-act="ouvrir" data-index="${i}">Refaire ce trajet</button>
        <button type="button" class="i-btn" data-act="renommer" data-index="${i}">Renommer</button>
        <button type="button" class="i-btn" data-act="supprimer" data-index="${i}">Supprimer</button>
        <button type="button" class="i-btn" data-act="haut" data-index="${i}" aria-label="Monter ${esc(m.name)}" ${i === 0 ? 'disabled' : ''}>Monter</button>
        <button type="button" class="i-btn" data-act="bas" data-index="${i}" aria-label="Descendre ${esc(m.name)}" ${i === data.length - 1 ? 'disabled' : ''}>Descendre</button>
      </div>`;
      return `<article class="vm-carte"><h3>${esc(m.name)}</h3><p>${esc(f.dep || 'non indiqué')} → ${esc(f.arr || 'non indiqué')}</p>
        ${m.hour ? `<p class="i-note">Heure habituelle : ${esc(m.hour)}</p>` : ''}
        ${actions}${editOuverture}</article>`;
    }
    function dessine(focus) {
      const canAdd = actuel && typeof actuel.dep === 'string' && typeof actuel.arr === 'string' && actuel.dep && actuel.arr;
      root.innerHTML = `<h2 id="modeles-titre">Trajets habituels</h2>
        <p class="i-note">Jusqu’à 30 trajets gardés sur cet appareil.</p>
        ${notice ? `<p class="vm-message" role="status">${esc(notice)}</p>` : ''}
        ${erreurStockage ? `<p class="vm-message" role="alert">${esc(stockageMessage)}</p>` : ''}
        ${data.length ? `<div class="vm-liste">${data.map(carte).join('')}</div>` : '<p>Aucun trajet modèle pour l’instant.</p>'}
        ${canAdd ? `<section class="vm-garder"><h3>Garder ce trajet</h3><p>${esc(nomPropose(actuel))}</p>
          ${edite && edite.type === 'nouveau' ? formHtml() : `<button type="button" class="i-btn i-pri" data-act="nouveau" ${data.length >= 30 || erreurStockage ? 'disabled' : ''}>Garder ce trajet</button>`}
          ${data.length >= 30 ? '<p class="i-note">Tu as atteint la limite de 30 trajets. Supprime-en un pour en ajouter un autre.</p>' : ''}
        </section>` : ''}
        ${!ouvrir && data.length ? '<p class="i-note">La préparation n’est pas disponible pour le moment.</p>' : ''}`;
      if (focus) $(focus, root)?.focus();
    }
    function saisie(form) {
      return Object.fromEntries([...new FormData(form).entries()].map(([k, v]) => [k, String(v).trim()]));
    }
    function gardeNouveau(v) {
      const name = v.nom.slice(0, 70), hour = v.heure || '';
      if (!name || data.length >= 30 || !actuel) { notice = 'Impossible d’ajouter ce trajet.'; dessine(); return; }
      try {
        const form = JSON.parse(JSON.stringify(actuel));
        delete form.time;
        const next = [...data, { name, form, hour }];
        if (ecrit(next)) { edite = null; notice = 'Trajet gardé sur cet appareil.'; }
      } catch { notice = 'Ce trajet ne peut pas être enregistré.'; }
      dessine();
    }
    root.addEventListener('click', async (event) => {
      const b = event.target.closest('[data-act]');
      if (!b || !root.contains(b)) return;
      const i = Number(b.dataset.index), action = b.dataset.act;
      notice = '';
      if (action === 'annuler') edite = null;
      else if (action === 'nouveau') edite = { type: 'nouveau', nom: nomPropose(actuel), heure: '' };
      else if (action === 'ouvrir' && Number.isInteger(i) && data[i] && ouvrir) { edite = { type: 'ouvrir', index: i }; }
      else if (action === 'renommer' && Number.isInteger(i) && data[i]) edite = { type: 'renommer', index: i };
      else if (action === 'supprimer' && Number.isInteger(i) && data[i]) {
        if (typeof window.AWW_confirm !== 'function') { notice = 'La confirmation de suppression est indisponible.'; dessine(); return; }
        let ok = false;
        try { ok = await window.AWW_confirm(`Supprimer « ${data[i].name} » des trajets modèles ?`); } catch {}
        if (ok) { const next = data.filter((_, n) => n !== i); if (ecrit(next)) notice = 'Trajet supprimé.'; }
      } else if ((action === 'haut' || action === 'bas') && Number.isInteger(i)) {
        const j = i + (action === 'haut' ? -1 : 1);
        if (j >= 0 && j < data.length) { const next = data.slice(); [next[i], next[j]] = [next[j], next[i]]; ecrit(next); }
      }
      dessine(action === 'ouvrir' ? 'form[data-form="ouvrir"] input' : action === 'nouveau' || action === 'renommer' ? 'form input' : null);
    });
    root.addEventListener('submit', (event) => {
      const form = event.target.closest('form[data-form]');
      if (!form) return;
      event.preventDefault();
      const v = saisie(form), action = form.dataset.form;
      notice = '';
      if (action === 'nouveau') gardeNouveau(v);
      else if (action === 'renommer') {
        const i = edite && edite.index, name = v.nom.slice(0, 70);
        if (!name || !data[i]) { notice = 'Indique un nom pour ce trajet.'; dessine('form input'); return; }
        const next = data.map((m, n) => n === i ? { ...m, name } : m);
        if (ecrit(next)) { edite = null; notice = 'Nom modifié.'; }
        dessine();
      } else if (action === 'ouvrir') {
        const i = Number(form.dataset.index), m = data[i], when = new Date(`${v.date}T${v.time}`).getTime();
        if (!m || !trajet(m.name, m.form, when, Date.now())) { notice = 'Cette heure est passée ou le trajet est incomplet. Choisis une heure future.'; dessine('form[data-form="ouvrir"] input[name="date"]'); return; }
        const masses = ['m1', 'm2', 'm3', 'fuel'];
        if (masses.some((k) => v[k] === '' || !Number.isFinite(Number(v[k])) || Number(v[k]) < 0)) { notice = 'Vérifie les masses et le carburant indiqués.'; dessine('form[data-form="ouvrir"] input'); return; }
        const formulaire = { ...m.form, time: `${v.date}T${v.time}`, m1: Number(v.m1), m2: Number(v.m2), m3: Number(v.m3), fuel: Number(v.fuel) };
        edite = null;
        dessine();
        try {
          Promise.resolve(ouvrir(formulaire)).catch(() => { notice = 'La préparation n’a pas pu être ouverte.'; dessine(); });
        } catch { notice = 'La préparation n’a pas pu être ouverte.'; dessine(); }
      }
    });

    const debut = charge();
    if (debut.ok) data = debut.data;
    else { erreurStockage = true; stockageMessage = 'Les trajets enregistrés sont illisibles. Ils ne sont pas remplacés.'; }
    dessine();
    Promise.resolve(style('redesign/modeles.css')).catch((e) => console.error('style vols modèles', e));
  };
})();
