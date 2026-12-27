/* Image souvenir d'un vol : dessin local, sans fond de carte ni donnée de pilote ou d'immatriculation. */
(function () {
  const A = window.AWW, K = window.AWW_kit; if (!A || !K) return;
  const { esc, store } = A, { el } = K;
  const FORMATS = {
    carre: [1080, 1080, 'Carré'],
    vertical: [1080, 1920, 'Vertical'],
    paysage: [1600, 900, 'Paysage'],
  };
  const prefDefaut = { format: 'carre', titre: true, date: true, duree: true, terrains: true };
  const coord = (n, min, max) => n !== null && n !== '' && Number.isFinite(Number(n)) && Number(n) >= min && Number(n) <= max;

  function projette(points, largeur, hauteur, marge = 0.12) {
    if (!Array.isArray(points) || !Number.isFinite(largeur) || !Number.isFinite(hauteur) || largeur <= 0 || hauteur <= 0) return { points: [], bornes: null };
    const valides = points.map((p) => Array.isArray(p) ? { la: +p[0], lo: +p[1], laBrute: p[0], loBrute: p[1] } : { la: +p?.la, lo: +p?.lo, laBrute: p?.la, loBrute: p?.lo })
      .filter((p) => coord(p.laBrute, -90, 90) && coord(p.loBrute, -180, 180));
    if (!valides.length) return { points: [], bornes: null };
    const la0 = valides.reduce((s, p) => s + p.la, 0) / valides.length, facteur = Math.max(0.01, Math.cos(la0 * Math.PI / 180));
    const xs = valides.map((p) => p.lo * facteur), ys = valides.map((p) => p.la);
    const bornes = valides.reduce((b, p, i) => ({ minX: Math.min(b.minX, xs[i]), maxX: Math.max(b.maxX, xs[i]), minY: Math.min(b.minY, ys[i]), maxY: Math.max(b.maxY, ys[i]), minLo: Math.min(b.minLo, p.lo), maxLo: Math.max(b.maxLo, p.lo) }), { minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity, minLo: Infinity, maxLo: -Infinity });
    const { minX, maxX, minY, maxY } = bornes;
    const margeRatio = Number.isFinite(marge) ? marge : 0.12, margePx = Math.max(0, Math.min(0.4, margeRatio)) * Math.min(largeur, hauteur), utileX = Math.max(1, largeur - 2 * margePx), utileY = Math.max(1, hauteur - 2 * margePx);
    const spanX = Math.max(maxX - minX, 1e-6), spanY = Math.max(maxY - minY, 1e-6), echelle = Math.min(utileX / spanX, utileY / spanY);
    const dx = (largeur - spanX * echelle) / 2, dy = (hauteur - spanY * echelle) / 2;
    return {
      points: valides.map((p, i) => ({ x: dx + (xs[i] - minX) * echelle, y: hauteur - dy - (ys[i] - minY) * echelle, la: p.la, lo: p.lo })),
      bornes: { minLa: minY, maxLa: maxY, minLo: bornes.minLo, maxLo: bornes.maxLo },
    };
  }
  console.assert((() => {
    const simple = projette([[0, 0], [0, 1]], 100, 100), retour = projette([[0, 0], [0, 1], [0, 0]], 100, 100), tour = projette([[0, 0], [0.01, 0], [0.01, 0.01], [0, 0]], 100, 100);
    return simple.points.length === 2 && simple.points[0].x < simple.points[1].x && retour.points.length === 3 && retour.points[0].x === retour.points[2].x && tour.points.length === 4 && projette([], 100, 100).points.length === 0;
  })(), 'projette : aller, retour, tour et trace vide');

  function couleurCiel(date) {
    const d = date == null || date === '' ? null : new Date(date), h = d && Number.isFinite(d.getTime()) ? d.getHours() : 12;
    return h < 6 ? ['#182744', '#524C70', '#B98477'] : h < 10 ? ['#83B6D4', '#E9B99C', '#F6D4AA']
      : h < 17 ? ['#5297C4', '#A9D0DA', '#E7E1D2'] : h < 21 ? ['#334E79', '#D17E71', '#F1B28A'] : ['#111D3A', '#394665', '#A45D67'];
  }
  function ajuste(texte, maximum, mesure) {
    let t = String(texte ?? '');
    if (mesure(t) <= maximum) return t;
    while (t && mesure(t + '…') > maximum) t = Array.from(t).slice(0, -1).join('');
    return t ? t + '…' : '…';
  };
  console.assert(ajuste('vol', 40, (s) => s.length * 10) === 'vol' && ajuste('x'.repeat(200), 50, (s) => s.length * 10) === 'xxxx…', 'ajuste : texte court et titre de 200 caractères');

  function affiche(canvas, data, choix, format) {
    const [largeur, hauteur] = FORMATS[format] || FORMATS.carre, ctx = canvas.getContext('2d');
    canvas.width = largeur; canvas.height = hauteur;
    if (!ctx) return false;
    const marges = Math.min(largeur, hauteur) * 0.09, terrain = choix.terrains && Array.isArray(data.terrains) ? data.terrains.filter((t) => t && coord(t.la, -90, 90) && coord(t.lo, -180, 180)) : [];
    const trace = Array.isArray(data.trace) ? data.trace.filter((p) => Array.isArray(p) && coord(p[1], -90, 90) && coord(p[2], -180, 180)).map((p) => [ +p[1], +p[2] ]) : [];
    const zoneX = marges, zoneY = hauteur * 0.2, zoneW = largeur - marges * 2, zoneH = hauteur * 0.48;
    const projection = projette([...trace, ...terrain.map((t) => [t.la, t.lo])], zoneW, zoneH, 0.13);
    const pts = projection.points.slice(0, trace.length).map((p) => ({ ...p, x: p.x + zoneX, y: p.y + zoneY }));
    const marqueurs = projection.points.slice(trace.length).map((p) => ({ ...p, x: p.x + zoneX, y: p.y + zoneY }));
    const ciel = ctx.createLinearGradient(0, 0, 0, hauteur);
    couleurCiel(data.date).forEach((c, i) => ciel.addColorStop(i / 2, c));
    ctx.fillStyle = ciel; ctx.fillRect(0, 0, largeur, hauteur);
    const ombre = ctx.createLinearGradient(0, 0, 0, hauteur);
    ombre.addColorStop(0, 'rgba(5,16,34,.42)'); ombre.addColorStop(0.34, 'rgba(5,16,34,0)'); ombre.addColorStop(0.68, 'rgba(5,16,34,0)'); ombre.addColorStop(1, 'rgba(5,16,34,.45)');
    ctx.fillStyle = ombre; ctx.fillRect(0, 0, largeur, hauteur);
    ctx.fillStyle = 'rgba(255,255,255,.12)'; ctx.beginPath(); ctx.arc(largeur * 0.78, hauteur * 0.22, Math.min(largeur, hauteur) * 0.075, 0, Math.PI * 2); ctx.fill();

    const texte = (s, x, y, max, taille, poids = 500, align = 'left', minimum = 14) => {
      let fontSize = taille; ctx.textAlign = align; ctx.textBaseline = 'middle'; ctx.fillStyle = '#fff';
      ctx.font = `${poids} ${fontSize}px system-ui, sans-serif`;
      while (fontSize > minimum && ctx.measureText(s).width > max) { fontSize = Math.max(minimum, fontSize - 2); ctx.font = `${poids} ${fontSize}px system-ui, sans-serif`; }
      const out = ajuste(s, max, (t) => ctx.measureText(t).width);
      ctx.shadowColor = 'rgba(8,20,42,.35)'; ctx.shadowBlur = Math.max(4, largeur * 0.006);
      ctx.fillText(out, x, y, max); ctx.shadowBlur = 0;
    };
    const haut = marges, bas = hauteur - marges;
    const textoTitre = (s) => texte(s, marges, haut, largeur - marges * 2, Math.min(largeur * 0.075, hauteur * 0.05), 700, 'left', Math.min(42, largeur * 0.04));
    if (choix.titre && data.titre) textoTitre(String(data.titre));
    if (choix.date && data.date) {
      const d = new Date(data.date), date = Number.isFinite(d.getTime()) ? d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }) : String(data.date);
      texte(date, marges, haut + hauteur * 0.065, largeur - marges * 2, Math.min(largeur * 0.034, hauteur * 0.034));
    }

    if (pts.length > 1) {
      ctx.save(); ctx.beginPath(); ctx.rect(zoneX, zoneY, zoneW, zoneH); ctx.clip();
      ctx.beginPath(); pts.forEach((p, i) => i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y));
      ctx.lineWidth = Math.max(4, largeur * 0.009); ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.strokeStyle = '#fff'; ctx.shadowColor = 'rgba(12,26,54,.5)'; ctx.shadowBlur = Math.max(8, largeur * 0.012); ctx.stroke(); ctx.restore();
    }
    pts.filter((_, i) => i === 0 || i === pts.length - 1).forEach((p) => { ctx.beginPath(); ctx.arc(p.x, p.y, Math.max(6, largeur * 0.009), 0, 2 * Math.PI); ctx.fillStyle = '#fff'; ctx.fill(); });
    marqueurs.forEach((p, i) => {
      ctx.beginPath(); ctx.arc(p.x, p.y, Math.max(5, largeur * 0.007), 0, 2 * Math.PI); ctx.fillStyle = '#fff'; ctx.fill();
      if (choix.terrains) {
        const t = terrain[i], nom = String(t.nom || t.icao || 'Nom non indiqué'), max = largeur * 0.32;
        const x = Math.max(marges + max / 2, Math.min(largeur - marges - max / 2, p.x)), y = Math.max(marges + hauteur * 0.13, Math.min(hauteur - marges - hauteur * 0.22, p.y - hauteur * 0.025));
        texte(nom, x, y, max, Math.min(largeur * 0.032, hauteur * 0.032), 600, 'center');
      }
    });

    const stats = [];
    if (data.distance != null && String(data.distance)) stats.push(['Distance', String(data.distance)]);
    if (choix.duree && data.duree != null && String(data.duree)) stats.push(['Durée', String(data.duree)]);
    const y = bas - hauteur * 0.06, cols = Math.max(1, stats.length);
    stats.forEach(([label, valeur], i) => {
      const x = marges + (largeur - 2 * marges) * (i + 0.5) / cols;
      texte(label, x, y - Math.min(largeur, hauteur) * 0.034, (largeur - 2 * marges) / cols - 12, Math.min(largeur * 0.028, hauteur * 0.028), 500, 'center');
      texte(valeur, x, y + Math.min(largeur, hauteur) * 0.016, (largeur - 2 * marges) / cols - 12, Math.min(largeur * 0.05, hauteur * 0.05), 700, 'center');
    });
    return true;
  }

  window.AWW_souvenir = function (boite, donnees) {
    if (!boite || !donnees || typeof donnees !== 'object') return;
    const prefs = { ...prefDefaut, ...store.get('souvenir', {}) };
    if (!FORMATS[prefs.format]) prefs.format = 'carre';
    const root = el('section', 'souvenir');
    root.innerHTML = `<div class="s-entete"><h2>Souvenir du vol</h2><p>Une image à garder ou à partager.</p></div>
      <div class="s-carte"><div class="s-apercu"></div><fieldset><legend>Format de l'image</legend><div class="s-formats">${Object.entries(FORMATS).map(([k, f]) => `<button type="button" class="i-btn s-format" data-format="${esc(k)}" aria-pressed="${k === prefs.format}">${esc(f[2])}</button>`).join('')}</div></fieldset>
      <fieldset><legend>À afficher</legend><div class="s-choix"><label><input type="checkbox" data-choix="titre"><span>Titre</span></label><label><input type="checkbox" data-choix="date"><span>Date</span></label><label><input type="checkbox" data-choix="duree"><span>Durée</span></label><label><input type="checkbox" data-choix="terrains"><span>Nom des terrains</span></label></div></fieldset>
      <div class="s-actions"><button type="button" class="i-btn i-pri s-enregistrer">Enregistrer l'image</button><button type="button" class="i-btn s-partager">Partager</button></div><p class="i-note s-message" role="status" aria-live="polite"></p></div>`;
    boite.replaceChildren(root);
    const aperçu = root.querySelector('.s-apercu'), message = root.querySelector('.s-message'), canvas = document.createElement('canvas'), choix = { ...prefs };
    canvas.className = 's-canvas'; canvas.setAttribute('role', 'img'); aperçu.append(canvas);
    root.querySelectorAll('[data-choix]').forEach((e) => { e.checked = !!choix[e.dataset.choix]; });
    const vide = !Array.isArray(donnees.trace) || !donnees.trace.some((p) => Array.isArray(p) && coord(p[1], -90, 90) && coord(p[2], -180, 180));
    if (vide) {
      aperçu.innerHTML = '<p class="i-note s-vide">Aucune trace à dessiner pour ce vol.</p>';
      root.querySelector('.s-enregistrer').disabled = true; root.querySelector('.s-partager').disabled = true;
    }
    const sauvegarde = () => {
      store.set('souvenir', choix);
      const relu = store.get('souvenir', {});
      if (JSON.stringify(relu) !== JSON.stringify(choix)) message.textContent = 'Préférences non gardées : le stockage est plein ou illisible.';
      else message.textContent = '';
    };
    const dessine = () => {
      if (vide) return;
      root.querySelectorAll('.s-format').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.format === choix.format)));
      const ok = affiche(canvas, donnees, choix, choix.format);
      const [w, h] = FORMATS[choix.format];
      canvas.setAttribute('aria-label', `${w} × ${h}, image souvenir du vol`);
      if (!ok) message.textContent = 'Impossible de dessiner cette image dans ce navigateur.';
    };
    root.querySelectorAll('.s-format').forEach((b) => b.addEventListener('click', () => { choix.format = b.dataset.format; sauvegarde(); dessine(); }));
    root.querySelectorAll('[data-choix]').forEach((e) => e.addEventListener('change', () => { choix[e.dataset.choix] = e.checked; sauvegarde(); dessine(); }));
    root.querySelector('.s-enregistrer').addEventListener('click', () => {
      if (vide) return;
      canvas.toBlob((blob) => {
        if (!blob) { message.textContent = 'Impossible de créer l’image PNG.'; return; }
        const url = URL.createObjectURL(blob), a = document.createElement('a');
        a.href = url; a.download = 'souvenir-du-vol.png'; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
        message.textContent = 'Image enregistrée.';
      }, 'image/png');
    });
    root.querySelector('.s-partager').addEventListener('click', async () => {
      if (vide) return;
      if (!navigator.share || typeof File !== 'function') { message.textContent = 'Le partage de fichier n’est pas disponible ici. Enregistre l’image PNG.'; return; }
      try {
        const blob = await new Promise((ok) => canvas.toBlob(ok, 'image/png'));
        if (!blob) throw new Error();
        const fichier = new File([blob], 'souvenir-du-vol.png', { type: 'image/png' });
        if (navigator.canShare && !navigator.canShare({ files: [fichier] })) throw new Error();
        await navigator.share({ files: [fichier], title: 'Souvenir du vol' });
        message.textContent = 'Image partagée.';
      } catch (e) { message.textContent = e.name === 'AbortError' ? 'Partage annulé.' : 'Partage impossible. Tu peux enregistrer l’image PNG.'; }
    });
    dessine();
  };
  window.AWW_souvenir.projette = projette;
  window.AWW_souvenir.formats = FORMATS;
  window.AWW_souvenir.ajuste = ajuste;
})();
