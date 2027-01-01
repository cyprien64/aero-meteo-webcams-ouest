/* Dans la page HTML des PDF : range les blocs de #flux dans des pages A4, puis remplit le sommaire. Lancé par tests/guide_pdf.mjs.
   Un bloc qui déborde passe à la page suivante avec son titre ; une liste longue se coupe entre deux points. */
window.compose = (titre, SIGLES) => {
  const flux = document.getElementById('flux'), pages = [], soucis = [];
  // chaque sigle est expliqué la première fois qu'il est écrit dans un texte suivi (pas dans un titre ni une légende)
  const vus = new Set();
  const marche = document.createTreeWalker(flux, NodeFilter.SHOW_TEXT), textes = []; while (marche.nextNode()) textes.push(marche.currentNode);
  const re = new RegExp(`(?<![\\wÀ-ÿ])(${Object.keys(SIGLES).sort((a, b) => b.length - a.length).map((k) => k.replace(/ /g, '\\s')).join('|')})(?![\\wÀ-ÿ])`, 'g');
  for (const n of textes) {
    const p = n.parentElement; if (p.closest('h1,h2,h3,figcaption,.som,.couv,.ciel,.mots,th,.nosig')) continue;
    const dit = p.closest('[data-su]'); if (dit) dit.dataset.su.split(',').forEach((s) => vus.add(s));
    const bout = []; let i = 0, m; re.lastIndex = 0;
    while ((m = re.exec(n.data))) { const k = m[1].replace(/\s/g, ' '); if (vus.has(k)) continue; vus.add(k); bout.push(n.data.slice(i, re.lastIndex), k); i = re.lastIndex; }
    if (!bout.length) continue;
    const f = document.createDocumentFragment();
    for (let j = 0; j < bout.length; j += 2) { f.append(bout[j]); const s = document.createElement('span'); s.className = 'sig'; s.style.fontWeight = '400'; const av = bout.slice(0, j + 1).join(''); s.textContent = av.split('(').length > av.split(')').length ? `, ${SIGLES[bout[j + 1]]}` : ` (${SIGLES[bout[j + 1]]})`; f.append(s); }
    f.append(n.data.slice(i)); n.replaceWith(f);
  }
  let corps = null, chap = '';
  const neuve = (pleine) => {
    const s = document.createElement('section'); s.className = 'page'; document.body.append(s); pages.push(s);
    if (pleine) return s;
    s.innerHTML = '<div class="corps"></div>'; s.dataset.chap = chap; return (corps = s.firstChild);
  };
  const deborde = () => { const d = corps.lastElementChild; return d && d.getBoundingClientRect().bottom > corps.getBoundingClientRect().bottom + 1; };
  const titreSeul = (e) => /^H[23]$/.test(e.tagName);
  const pose = (b) => {
    if (b.classList.contains('couv')) { neuve(true).append(b); corps = null; return; }
    if (b.classList.contains('ciel')) { chap = b.querySelector('h1').textContent; neuve(); }
    if (!corps || 'page' in b.dataset) { if (b.dataset.chap) chap = b.dataset.chap; neuve(); }
    corps.append(b); if (!deborde()) return;
    if (/^[UO]L$/.test(b.tagName) && b.children.length > 3) {   // liste : on garde ce qui tient
      const reste = b.cloneNode(false); while (b.children.length > 2 && deborde()) reste.prepend(b.lastElementChild);
      if (!deborde() && reste.children.length > 1) { if (b.tagName === 'OL') reste.start = b.children.length + 1; corps = null; pose(reste); return; }
      b.append(...reste.children);
    }
    const suite = [b]; while (corps.children.length > suite.length && titreSeul(corps.children[corps.children.length - suite.length - 1])) suite.unshift(corps.children[corps.children.length - suite.length - 1]);
    const av = corps.children[corps.children.length - suite.length - 1], tt = av && av.previousElementSibling;   // une image large, une liste ou un tableau part avec sa phrase et son titre
    const k = /^(FIGURE|[UO]L|TABLE|P)$/.test(b.tagName) && suite.length === 1 && av && av.tagName === 'P' ? (tt && titreSeul(tt) ? [tt, av] : b.tagName !== 'P' && /:\s*$/.test(av.textContent) && tt && tt.tagName === 'P' && titreSeul(tt.previousElementSibling || tt) ? [tt.previousElementSibling, tt, av] : []) : [];
    suite.unshift(...k);
    if (suite.length === corps.children.length) { soucis.push(`bloc trop haut page ${pages.length} : ${b.textContent.trim().slice(0, 60)}`); return; }
    neuve(); suite.forEach((e) => corps.append(e)); if (deborde()) soucis.push(`bloc trop haut page ${pages.length} : ${b.textContent.trim().slice(0, 60)}`);
  };
  const som = flux.querySelector('.som');
  if (som) [...flux.querySelectorAll('.ciel h1, h2[id]')].forEach((h) => { const d = document.createElement('div'); d.className = h.tagName === 'H1' ? 'c' : 's'; d.innerHTML = '<a><span></span><i></i></a>'; d.querySelector('a').href = '#' + h.id; d.querySelector('span').textContent = h.textContent; som.append(d); });
  [...flux.children].forEach(pose); flux.remove();
  if (som) som.querySelectorAll('a').forEach((a) => { const c = document.getElementById(a.hash.slice(1)); a.lastElementChild.textContent = pages.indexOf(c.closest('.page')) + 1; });
  pages.forEach((p, i) => {
    const c = p.querySelector('.corps'); if (!c) return;
    if (!c.querySelector('.ciel')) p.insertAdjacentHTML('beforeend', '<div class="haut"></div>'), p.lastElementChild.textContent = p.dataset.chap || '';
    p.insertAdjacentHTML('beforeend', '<div class="bas"><span></span><span></span></div>'); const b = p.lastElementChild; b.firstChild.textContent = titre; b.lastChild.textContent = i + 1;
  });
  document.querySelectorAll('a[href^="#"]').forEach((a) => { if (!document.getElementById(a.hash.slice(1))) soucis.push('lien sans cible ' + a.hash); });
  document.querySelectorAll('img').forEach((i) => { if (!i.naturalWidth) soucis.push('image absente ' + i.src); });
  const remplie = pages.map((p) => { const c = p.querySelector('.corps'); if (!c) return 100; const h = c.getBoundingClientRect(); return Math.round((c.lastElementChild.getBoundingClientRect().bottom - h.top) / h.height * 100); });
  return { pages: pages.length, remplie, soucis };
};
/* Reprend des chapitres de redesign/guide.html : une image étroite se met à côté de son texte, une image large en dessous.
   Dans les chapitres « trois », les parties se rangent par trois : l'image, puis son texte. */
window.reprends = (html, ids, ecrans, trois = ['onglets']) => {
  const d = new DOMParser().parseFromString(html, 'text/html'), sortie = [];
  for (const id of ids) {
    let n = d.getElementById(id), seg = []; const segs = [seg], suite = [];   // suite : ce qui ne tient pas dans une colonne, en pleine largeur à la fin du chapitre
    do {
      const nu = seg.length && seg.every((e) => /^H/.test(e.tagName));
      if (n.tagName === 'H3' && seg.length && !nu) segs.push(seg = []);
      if (n.matches('figure.pc')) { segs.push([n], seg = []); } else seg.push(n);
      n = n.nextElementSibling;
    } while (n && !/^(H2|FOOTER)$/.test(n.tagName));
    for (const s of segs) {
      if (s.at(-1)?.querySelector('img[src*="tel-fiche"]')) s.pop();   // la fiche sur téléphone est déjà montrée dans son tuto
      const f = s.filter((e) => e.matches('figure.tel,figure.mid'));
      s.forEach((e) => e.querySelectorAll('img').forEach((i) => { const k = i.getAttribute('src').split('/').pop().replace('.webp', ''); i.removeAttribute('loading'); i.src = ecrans[k] || 'manque-' + k; if (k === 'mac-radar' || k === 'pdf-1') e.style.width = '118mm'; }));
      s.forEach((e) => { e.querySelectorAll('a[href^="http"]').forEach((a) => a.removeAttribute('target')); });
      if (!f.length) { sortie.push(...s); continue; }
      if (trois.includes(id) && f.length === 1 && s[0].tagName === 'H3') {
        let t = sortie[sortie.length - 1]; if (!t || t.className !== 'trio' || t.children.length === 3) sortie.push(t = Object.assign(d.createElement('div'), { className: 'trio' }));
        const long = s.filter((e) => e.tagName === 'P').slice(2); if (long.length) { suite.push(Object.assign(d.createElement('h3'), { textContent: `${s[0].textContent}, en détail` }), ...long); long.forEach((e) => s.splice(s.indexOf(e), 1)); }
        const k = d.createElement('div'); k.append(f[0], ...s.filter((e) => e !== f[0])); t.append(k); continue;
      }
      const duo = d.createElement('div'); duo.className = 'duo'; duo.innerHTML = '<div></div><div></div>';
      let lu = 0; const apres = [];   // la colonne dépasse déjà l'image : la suite passe en pleine largeur, sinon le bloc ne tient pas dans une page
      s.forEach((e) => { if (f.includes(e)) duo.children[1].append(e); else if (lu > 1100) apres.push(e); else { lu += e.textContent.length; duo.children[0].append(e); } });
      const l = Math.min(...f.map((e) => { const i = e.querySelector('img'), r = i.getAttribute('width') / i.getAttribute('height'); return e.matches('.tel') ? 47 : Math.min(72, 109 * r); }));
      duo.style.setProperty('--l', l.toFixed(1) + 'mm'); sortie.push(duo, ...apres);
    }
    sortie.push(...suite);
  }
  return sortie.map((e) => e.outerHTML).join('\n');
};
