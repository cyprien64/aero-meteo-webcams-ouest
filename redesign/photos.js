(function () {
  const A = window.AWW, K = window.AWW_kit;
  if (!A || !K || !A.store) return;
  const { esc, store, L } = A, $ = (s, e = document) => e.querySelector(s), DB = 'aww-photos', TABLE = 'photos', KEY = 'photos', LIMIT = 1600, ECART = 30000;
  let base = null, actif = null;

  function dimensions(w, h, max = LIMIT) {
    if (![w, h, max].every(Number.isFinite) || w <= 0 || h <= 0 || max <= 0) return null;
    const r = Math.min(1, max / Math.max(w, h));
    return [Math.max(1, Math.round(w * r)), Math.max(1, Math.round(h * r))];
  }
  function proche(t, trace) {
    if (!Number.isFinite(t) || !Array.isArray(trace)) return null;
    let best = null, ecart = ECART + 1;
    trace.forEach((p) => {
      if (!Array.isArray(p) || p.length < 3 || !Number.isFinite(p[0]) || !Number.isFinite(p[1]) || !Number.isFinite(p[2]) || Math.abs(p[0] - t) > ECART || Math.abs(p[1]) > 90 || Math.abs(p[2]) > 180) return;
      const d = Math.abs(p[0] - t);
      if (d < ecart) { ecart = d; best = { t: p[0], p: [p[1], p[2]], alt: Number.isFinite(p[3]) ? p[3] : null }; }
    });
    return best;
  }
  console.assert(JSON.stringify(dimensions(3200, 1600)) === '[1600,800]' && JSON.stringify(dimensions(800, 400)) === '[800,400]' && dimensions(0, 2) === null
    && proche(30000, [[0, 46, 2, 1000], [30000, 47, 3, 1200]]).p[0] === 47 && proche(30001, [[0, 46, 2]]) === null, 'photos : réduction et rapprochement temporel');

  function ouvrir() {
    if (base) return base;
    base = new Promise((resolve, reject) => {
      if (!window.indexedDB) { reject(new Error('IndexedDB indisponible sur cet appareil.')); return; }
      const r = indexedDB.open(DB, 1);
      r.onupgradeneeded = () => { if (!r.result.objectStoreNames.contains(TABLE)) r.result.createObjectStore(TABLE, { keyPath: 'id' }); };
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => { base = null; reject(r.error || new Error('La base des photos est illisible.')); };
      r.onblocked = () => { base = null; reject(new Error('La base des photos est bloquée par un autre onglet.')); };
    });
    return base;
  }
  async function requete(mode, faire) {
    const db = await ouvrir();
    return new Promise((resolve, reject) => {
      let valeur;
      const tx = db.transaction(TABLE, mode), req = faire(tx.objectStore(TABLE));
      if (req) req.onsuccess = () => { valeur = req.result; };
      tx.oncomplete = () => resolve(valeur);
      tx.onerror = tx.onabort = () => reject(tx.error || new Error('Écriture impossible dans la base des photos.'));
    });
  }
  const liste = () => {
    let brut;
    try { brut = localStorage.getItem('aww.' + KEY); }
    catch { throw new Error('Les informations des photos sont illisibles sur cet appareil.'); }
    if (brut == null) return [];
    try {
      const l = JSON.parse(brut), viaStore = store.get(KEY, []);
      if (!Array.isArray(l) || JSON.stringify(l) !== JSON.stringify(viaStore)) throw new Error();
      return l.filter((x) => x && typeof x.id === 'string' && typeof x.vol === 'string');
    } catch { throw new Error('Les informations des photos sont illisibles sur cet appareil.'); }
  };
  function ecrit(l) {
    store.set(KEY, l);
    try {
      if (JSON.stringify(store.get(KEY, [])) !== JSON.stringify(l) || localStorage.getItem('aww.' + KEY) !== JSON.stringify(l)) throw new Error();
    } catch { throw new Error('Stockage plein ou indisponible : la photo n’a pas été gardée.'); }
  }
  const propreVol = (v) => typeof v === 'string' ? v : '';
  const idUnique = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 11)}`;
  const positionValide = (p) => p && Array.isArray(p.p) && p.p.length === 2 && p.p.every(Number.isFinite) && Math.abs(p.p[0]) <= 90 && Math.abs(p.p[1]) <= 180;
  const timestamp = (p) => p && Number.isFinite(p.t) && p.t >= 0 && p.t <= 8640000000000000 ? p.t : Date.now();
  function coord(photo, trace) {
    if (positionValide(photo)) return { p: photo.p, alt: Number.isFinite(photo.alt) ? photo.alt : null, estimated: false };
    const n = proche(photo.t, trace);
    return n ? { p: n.p, alt: n.alt, estimated: true } : null;
  }
  function afficherMessage(texte) {
    const n = actif && actif.root && $('.aww-photos-status', actif.root);
    if (n) n.textContent = texte;
    else if (texte) window.alert(texte);
  }
  // heure de prise de vue écrite dans la photo (EXIF « AAAA:MM:JJ HH:MM:SS », heure locale) ; sinon la date du fichier
  const heureExif = (s) => { const m = s.match(/(20\d{2}):(\d{2}):(\d{2}) (\d{2}):(\d{2}):(\d{2})/); return m ? +new Date(+m[1], m[2] - 1, +m[3], +m[4], +m[5], +m[6]) : null; };
  console.assert(heureExif('Exif\0 2026:12:28 14:05:09\0') === +new Date(2026, 11, 28, 14, 5, 9) && heureExif('rien') === null, 'heureExif');
  const prise = async (file) => heureExif(new TextDecoder('latin1').decode(await file.slice(0, 131072).arrayBuffer())) ?? (file.lastModified || Date.now());
  async function jpeg(file) {
    let image, url;
    try {
      if (window.createImageBitmap) image = await createImageBitmap(file);
      else {
        image = new Image(); url = URL.createObjectURL(file);
        await new Promise((resolve, reject) => { image.onload = resolve; image.onerror = () => reject(new Error('Cette image ne peut pas être ouverte.')); image.src = url; });
      }
      const [w, h] = dimensions(image.width, image.height) || [];
      if (!w || !h) throw new Error('Cette image ne peut pas être réduite.');
      const c = document.createElement('canvas'); c.width = w; c.height = h;
      const ctx = c.getContext('2d'); if (!ctx) throw new Error('La réduction de l’image est indisponible.');
      ctx.drawImage(image, 0, 0, w, h);
      const blob = await new Promise((resolve) => c.toBlob(resolve, 'image/jpeg', 0.86));
      if (!blob || blob.type !== 'image/jpeg') throw new Error('La photo n’a pas pu être convertie en JPEG.');
      return { blob, w, h };
    } finally { if (image && image.close) image.close(); if (url) URL.revokeObjectURL(url); }
  }
  async function prendre(vol, position) {
    const v = propreVol(vol);
    if (!v) { afficherMessage('Identifiant du vol manquant : la photo n’a pas été gardée.'); return false; }
    const input = document.createElement('input');
    input.type = 'file'; input.accept = 'image/*'; input.hidden = true;
    document.body.append(input);
    input.addEventListener('change', async () => {
      const file = input.files && input.files[0];
      input.remove();
      if (!file) return;
      let id = '';
      try {
        if (!/^image\//i.test(file.type)) throw new Error('Choisis un fichier image.');
        const { blob } = await jpeg(file), t = position ? timestamp(position) : await prise(file), p = positionValide(position) ? [...position.p] : null, alt = p && Number.isFinite(position.alt) ? position.alt : null;
        id = idUnique();
        await requete('readwrite', (s) => s.put({ id, vol: v, t, p, alt, blob }));
        const l = liste(); l.push({ id, vol: v, t, p, alt });
        try { ecrit(l); }
        catch (e) { await requete('readwrite', (s) => s.delete(id)); throw e; }
        if (actif && actif.vol === v) await montre(actif.box, v, actif.trace);
        afficherMessage('Photo gardée sur cet appareil.');
      } catch (e) {
        if (id) await requete('readwrite', (s) => s.delete(id)).catch(() => {});
        const quota = e && (e.name === 'QuotaExceededError' || /quota|plein|espace/i.test(e.message));
        afficherMessage(quota ? 'Stockage plein : la photo n’a pas été gardée. Libère de la place puis réessaie.' : `La photo n’a pas été gardée : ${e.message || 'stockage indisponible'}.`);
      }
    }, { once: true });
    input.addEventListener('cancel', () => input.remove(), { once: true });
    input.click();
    return true;
  }

  function libere(root) {
    if (actif && actif.root === root) {
      if (actif.map) actif.map.remove();
      actif.urls.forEach(URL.revokeObjectURL);
      actif.root.remove();
      actif = null;
    }
  }
  function galerieHTML(photos, sansImage) {
    return photos.map((p, i) => {
      const place = coord(p, actif.trace), lieu = place ? place.estimated ? 'Lieu estimé d’après l’heure sur la trace' : 'Lieu enregistré' : 'Lieu inconnu';
      return `<button type="button" class="aww-photo-thumb" data-photo="${esc(p.id)}" aria-label="Ouvrir la photo ${i + 1} : ${lieu}"><img src="${esc(p.url)}" alt=""><span>${i + 1}</span><small>${lieu}</small></button>`;
    }).join('') + (sansImage ? `<p class="i-note">${sansImage} photo${sansImage > 1 ? 's sont' : ' est'} introuvable${sansImage > 1 ? 's' : ''} dans le stockage de cet appareil.</p>` : '');
  }
  function dessineCarte(photos, trace) {
    const node = $('.aww-photos-map', actif.root);
    if (!L || !L.map || !node) { node.textContent = 'Carte indisponible sur cet appareil.'; return; }
    const chemin = Array.isArray(trace) ? trace.filter((p) => Array.isArray(p) && Number.isFinite(p[1]) && Number.isFinite(p[2]) && Math.abs(p[1]) <= 90 && Math.abs(p[2]) <= 180).map((p) => [p[1], p[2]]) : [];
    const points = photos.map((p) => ({ p, at: coord(p, trace) })).filter((x) => x.at);
    if (!chemin.length && !points.length) { node.textContent = 'Aucun lieu à afficher pour ces photos.'; return; }
    const map = L.map(node, { zoomControl: true, attributionControl: false, scrollWheelZoom: false, tap: true });
    actif.map = map;
    if (chemin.length > 1) L.polyline(chemin, { color: 'var(--aww-action, #4c78bd)', weight: 4, opacity: .8 }).addTo(map);
    points.forEach(({ p, at }, i) => {
      const image = L.divIcon({ className: 'aww-photo-marker', iconSize: [52, 52], iconAnchor: [26, 26], html: `<img src="${esc(p.url)}" alt=""><span>${i + 1}</span>` });
      L.marker(at.p, { icon: image, title: `Photo ${i + 1}`, alt: `Ouvrir la photo ${i + 1}` }).addTo(map).on('click', () => ouvre(i));
    });
    const bounds = L.latLngBounds(chemin.concat(points.map((x) => x.at.p)));
    if (bounds.isValid()) map.fitBounds(bounds, { padding: [24, 24], maxZoom: 12 });
    setTimeout(() => map.invalidateSize(), 0);
  }
  function ouvre(index) {
    if (!actif || !actif.photos.length) return;
    const focus = actif.overlay ? actif.focus : document.activeElement;
    fermeGalerie();
    actif.focus = focus;
    actif.index = (index + actif.photos.length) % actif.photos.length;
    const p = actif.photos[actif.index], at = coord(p, actif.trace), overlay = document.createElement('div');
    overlay.className = 'aww-photo-lightbox'; overlay.setAttribute('role', 'dialog'); overlay.setAttribute('aria-modal', 'true'); overlay.setAttribute('aria-label', `Photo ${actif.index + 1} sur ${actif.photos.length}`);
    const lieu = at ? at.estimated ? 'Lieu estimé d’après l’heure sur la trace' : 'Lieu enregistré' : 'Lieu inconnu';
    overlay.innerHTML = `<button type="button" class="i-btn aww-photo-close" data-a="close" aria-label="Fermer">×</button><button type="button" class="i-btn aww-photo-prev" data-a="prev" aria-label="Photo précédente">‹</button><figure><img src="${esc(p.url)}" alt="Photo ${actif.index + 1}"><figcaption>${lieu}</figcaption></figure><button type="button" class="i-btn aww-photo-next" data-a="next" aria-label="Photo suivante">›</button><div class="aww-photo-tools"><button type="button" class="i-btn i-pri" data-a="share">Partager</button><button type="button" class="i-btn" data-a="delete">Supprimer</button></div>`;
    actif.root.append(overlay); actif.overlay = overlay; overlay.querySelector('[data-a="close"]').focus();
  }
  function fermeGalerie() {
    if (actif && actif.overlay) {
      actif.overlay.remove(); actif.overlay = null;
      if (actif.focus && actif.focus.isConnected) actif.focus.focus();
    }
  }
  function touche(e) {
    if (!actif || !actif.overlay) return;
    if (e.key === 'Escape') { fermeGalerie(); return; }
    if (e.key === 'ArrowLeft') ouvre(actif.index - 1);
    if (e.key === 'ArrowRight') ouvre(actif.index + 1);
    if (e.key === 'Tab') {
      const boutons = [...actif.overlay.querySelectorAll('button:not(:disabled)')], i = boutons.indexOf(document.activeElement);
      if (e.shiftKey && i <= 0) { e.preventDefault(); boutons[boutons.length - 1].focus(); }
      else if (!e.shiftKey && i === boutons.length - 1) { e.preventDefault(); boutons[0].focus(); }
    }
  }
  async function partage(p) {
    const file = new File([p.blob], `photo-${new Date(p.t).toISOString().slice(0, 10)}.jpg`, { type: 'image/jpeg' });
    if (navigator.share && (!navigator.canShare || navigator.canShare({ files: [file] }))) {
      try { await navigator.share({ files: [file], title: 'Photo du vol' }); return; }
      catch (e) { if (e.name === 'AbortError') return; }
    }
    const url = URL.createObjectURL(p.blob), a = document.createElement('a');
    a.href = url; a.download = file.name; a.hidden = true; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  async function retirer(ids, v) {
    const l = liste(), reste = l.filter((p) => !ids.includes(p.id));
    ecrit(reste);
    try { await requete('readwrite', (s) => ids.forEach((id) => s.delete(id))); }
    catch (e) {
      try { ecrit(l); } catch {}
      throw new Error(`Suppression impossible : ${e.message || 'stockage indisponible'}.`);
    }
    if (actif && actif.vol === v) await montre(actif.box, v, actif.trace);
  }
  async function efface(vol) {
    const v = propreVol(vol);
    if (!v) return false;
    try {
      const l = liste().filter((p) => p.vol === v);
      if (!l.length) return true;
      if (typeof window.AWW_confirm !== 'function' || !(await window.AWW_confirm(`Supprimer toutes les photos de ce vol (${l.length}) ?`))) return false;
      await retirer(l.map((p) => p.id), v); return true;
    }
    catch (e) { afficherMessage(e.message); return false; }
  }
  async function montre(boite, vol, trace = []) {
    const v = propreVol(vol);
    if (!boite || !v) return false;
    const ancien = actif; if (ancien) libere(ancien.root);
    const root = document.createElement('section'); root.className = 'aww-photos';
    root.setAttribute('aria-label', 'Photos du vol');
    boite.replaceChildren(root);
    actif = { box: boite, root, vol: v, trace: Array.isArray(trace) ? trace : [], photos: [], urls: [], map: null, overlay: null, index: 0 };
    let refs, records;
    try {
      refs = liste().filter((p) => p.vol === v);
      records = await requete('readonly', (s) => s.getAll());
    } catch (e) {
      root.innerHTML = `<h2>Photos du vol</h2><p class="aww-photos-status" role="status">${esc(e.message || 'Photos indisponibles.')}</p>`;
      return false;
    }
    if (actif.root !== root) return false;
    const parId = new Map(records.map((p) => [p.id, p]));
    let absentes = 0;
    actif.photos = refs.map((r) => {
      const rec = parId.get(r.id);
      if (!rec || !(rec.blob instanceof Blob)) { absentes++; return null; }
      const url = URL.createObjectURL(rec.blob); actif.urls.push(url);
      return { ...r, blob: rec.blob, url };
    }).filter(Boolean);
    const total = actif.photos.reduce((n, p) => n + p.blob.size, 0);
    root.innerHTML = `<header class="aww-photos-head"><h2>Photos du vol</h2><button type="button" class="i-btn i-pri" data-a="take">Ajouter une photo</button></header><p class="aww-photos-warning">Chaque photo se place sur la trace à l'heure où elle a été prise.</p><div class="aww-photos-layout"><section class="aww-photos-card"><h3>Sur la trace</h3><div class="aww-photos-map" aria-label="Carte des photos"></div><p class="i-note">${actif.photos.length} photo${actif.photos.length === 1 ? '' : 's'} · ${(total / 1024 / 1024).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} Mo sur cet appareil</p></section><section class="aww-photos-card"><h3>Galerie</h3><div class="aww-photos-gallery">${galerieHTML(actif.photos, absentes) || '<p>Aucune photo pour ce vol.</p>'}</div><button type="button" class="i-btn aww-photos-delete-all" data-a="delete-all" ${actif.photos.length ? '' : 'disabled'}>Supprimer toutes les photos</button></section></div><p class="aww-photos-status" role="status" aria-live="polite"></p>`;
    root.addEventListener('click', async (e) => {
      const b = e.target.closest('[data-a], [data-photo]'); if (!b || !root.contains(b)) return;
      const id = b.dataset.photo, a = b.dataset.a;
      if (id) { const i = actif.photos.findIndex((p) => p.id === id); if (i >= 0) ouvre(i); return; }
      try {
        if (a === 'take') { prendre(v, null); return; }
        if (a === 'close') { fermeGalerie(); return; }
        if (a === 'prev') { ouvre(actif.index - 1); return; }
        if (a === 'next') { ouvre(actif.index + 1); return; }
        if (a === 'share') { await partage(actif.photos[actif.index]); return; }
        if (a === 'delete' || a === 'delete-all') {
          const selection = a === 'delete' ? [actif.photos[actif.index]] : actif.photos.slice();
          const question = a === 'delete' ? 'Supprimer cette photo ?' : `Supprimer les ${selection.length} photos de ce vol ?`;
          if (!selection.length || typeof window.AWW_confirm !== 'function' || !(await window.AWW_confirm(question))) return;
          fermeGalerie(); await retirer(selection.map((p) => p.id), v); afficherMessage('Photo supprimée.');
        }
      } catch (x) { afficherMessage(x.message || 'Action impossible.'); }
    });
    root.addEventListener('keydown', touche);
    root.addEventListener('touchstart', (e) => { if (actif.overlay) actif.swipe = e.changedTouches[0].clientX; }, { passive: true });
    root.addEventListener('touchend', (e) => {
      if (!actif.overlay || !Number.isFinite(actif.swipe)) return;
      const delta = e.changedTouches[0].clientX - actif.swipe; actif.swipe = null;
      if (Math.abs(delta) > 55) ouvre(actif.index + (delta < 0 ? 1 : -1));
    }, { passive: true });
    dessineCarte(actif.photos, actif.trace);
    return true;
  }

  window.AWW_photos = { prendre, montre, efface };
})();
