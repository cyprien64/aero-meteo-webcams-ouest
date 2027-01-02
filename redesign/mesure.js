/* La webcam qui mesure : des sommets connus placés sur l'image de cinq webcams. Tu dis ceux que tu vois, le site en tire la hauteur du bas des nuages de ce côté-là.
   Calage fait une fois, sur les images claires du 26/12/2026 : ligne de crête lue sur la photo, comparée au relief (tuiles d'altitude Terrarium), noms et altitudes des sommets d'OpenStreetMap (ODbL), contrôlés avec l'altimétrie IGN.
   shortcut: le calage ne suit pas une caméra qui bouge ; la crête dessinée le montre tout de suite, et le texte le dit. */
(function () {
  const A = window.AWW, PV = A && A.prep; if (!PV) return;
  const { esc } = A, pi = (m) => Math.round(m / .3048 / 10) * 10, nb = (x) => x.toLocaleString('fr-FR'), ft = (m) => `${nb(pi(m))} ft`;
  // l : ligne de crête, x,y en millièmes de l'image ; r : [x, y, nom, altitude m, distance km], du plus bas au plus haut ; alt : altitude de la caméra (m), 0 si inconnue
  const CAMS = {
    'couraduque': { nom: 'Col de Couraduque', vers: 'le sud', p: [42.9914, -0.2118], alt: 1400, l: '1,454 12,461 34,444 57,441 66,455 88,458 101,469 115,466 121,477 149,488 174,483 185,497 195,491 207,505 263,472 274,488 284,488 293,505 359,505 376,524 391,516 407,524 435,516 457,547 479,552 507,530 523,541 552,544 577,522 602,524 616,508 637,499 648,505 655,488 671,502 673,483 691,483 701,472 721,486 740,516 759,516 760,527 785,527 788,519 796,527 820,527',
      r: [[0.263, 0.472, 'Pic du Midi d\'Arrens', 2267, 6.9], [0.7, 0.47, 'Pic de Gabizos', 2639, 8.4], [0.509, 0.532, 'Pic Palas', 2974, 17.9], [0.43, 0.517, 'Balaïtous', 3146, 18.1]] },
    'soulor': { nom: 'Col du Soulor', vers: 'le sud-ouest', p: [42.9606, -0.2699], alt: 1474, l: '1,470 24,477 27,497 30,502 45,502 46,491 63,488 68,497 104,452 118,449 130,436 249,449 299,433 312,416 335,405 401,416 402,424 412,430 413,416 416,411 460,405 463,394 513,341 568,311 621,263 741,241 793,208 810,186 815,172 837,180 854,169 873,180 910,224 924,227 934,247 970,272 999,309',
      r: [[0.855, 0.175, 'Pic de Gabizos', 2639, 2.8]] },
    'gourette-cirque': { nom: 'Gourette', vers: 'le sud', p: [42.9716, -0.3496], alt: 0, l: '4,103 7,119 9,139 12,139 16,156 29,158 54,189 68,189 96,161 113,175 116,183 118,197 126,211 159,222 180,247 241,264 251,256 263,228 268,228 279,242 282,256 288,247 290,258 293,247 299,244 326,272 343,278 382,342 402,311 468,303 501,278 513,258 534,264 555,256 570,239 615,239 621,225 624,208 660,144 666,144 688,189 710,186 801,208 849,197 899,236 941,156 959,156 971,139 982,144 999,133',
      r: [[0.383, 0.342, 'Col d\'Uzious', 2236, 7.5], [0.097, 0.162, 'Esquerra', 2453, 5.9], [0.266, 0.226, 'Les Bécottes', 2456, 6.6], [0.661, 0.145, 'Pène Médaa', 2520, 5.4]] },
    'pourtalet': { nom: 'Col du Pourtalet', vers: 'le nord-ouest', p: [42.8066, -0.419], alt: 1790, l: '1,297 13,302 16,294 21,299 23,311 29,308 35,330 43,324 45,297 46,297 48,333 49,333 52,297 71,311 91,308 113,319 149,311 176,280 201,280 202,288 209,283 213,288 216,305 227,302 246,316 271,313 288,299 321,308 366,266 399,249 402,241 407,247 410,233 424,219 438,216 440,199 446,208 465,202 484,222 490,249 504,247 516,266 530,263 532,255 548,241 549,272 551,272 552,252 554,219 571,194 577,211 591,202 593,169 595,163 609,161 612,177 623,174 626,183 641,188 643,199 646,202 659,205 660,222 670,238 673,255 682,269 684,299 688,299 690,291 693,302 787,294 837,280 912,313 945,341 946,366 949,369 951,349 952,349 954,377 957,386 965,386 966,366 968,366 971,394 979,399 980,416 984,416 985,380 988,380 990,397 993,397 995,416 996,416 998,391 999,390',
      r: [[0.325, 0.307, 'Col de l\'Iou', 2194, 4.1], [0.446, 0.196, 'Pic Peyreget', 2487, 3.8], [0.6125, 0.169, 'Pic du Midi d\'Ossau', 2884, 4.9]] },
    'psm-ha': { nom: 'La Pierre Saint-Martin', vers: 'le sud-est', p: [42.9689, -0.7497], alt: 0, l: '1,205 16,199 18,216 21,219 23,199 26,197 38,197 40,208 49,199 51,216 77,227 91,205 93,174 95,174 96,213 99,202 124,205 126,163 130,163 132,172 137,166 148,177 152,188 154,208 157,211 159,208 160,180 165,194 182,194 184,197 185,244 190,230 191,244 212,238 229,249 287,194 316,130 327,136 357,177 388,191 395,202 427,213 448,197 490,202 491,230 493,230 495,205 526,213 568,177 588,180 612,169 655,169 729,191',
      r: [[0.319, 0.132, 'Pic d\'Anie', 2504, 3.2]] },
  };
  const cleDe = (img) => (/\/capture\/([\w-]+)\.jpg/.exec(img || '') || [])[1];

  // v : pour chaque repère, du plus bas au plus haut, true (vu), false (caché) ou undefined. Le plus bas des sommets cachés compte, même si un plus haut se voit. Jamais de tranche : un sommet vu ne dégage que le regard vers lui, et un nuage bas et proche suffit à cacher un sommet lointain.
  function lis(r, v, alt = 0) {
    const vus = r.filter((_, i) => v[i] === true), caches = r.filter((_, i) => v[i] === false), h = vus[vus.length - 1], c = caches[0], loin = c && c[4] > 10 ? ` ${c[2]} est à ${Math.round(c[4])} km : la brume peut aussi le cacher.` : '';
    if (!h && !c) return null;
    if (!c) return { lv: 0, t: `Dégagé vers ${h[2]}, à ${ft(h[3])}`, e: `Ailleurs, l'image ne dit rien. ${v.filter((x) => x === undefined).length || h !== r[r.length - 1] ? 'Regarde aussi les autres sommets.' : ''}` };
    if (!h) return { lv: 2, t: `Nuages sous ${ft(c[3])}`, e: `Tu ne vois pas ${c[2]}.${alt ? ` La caméra est vers ${ft(alt)} : si l'image est toute grise, le nuage est descendu jusque-là.` : ' Si l\'image est toute grise, la caméra est dans le nuage.'}${loin}` };
    return { lv: 1, t: `Nuages sous ${ft(c[3])}`, e: `Tu vois ${h[2]} (${ft(h[3])}), mais pas ${c[2]}. De ce côté-là, ils peuvent être bien plus bas : l'image ne dit pas de combien.${loin}` };
  }
  console.assert((() => { const r = [[0, 0, 'A', 2000, 5], [0, 0, 'B', 2500, 8], [0, 0, 'C', 3000, 18]], t = (...v) => { const x = lis(r, v); return x && x.lv + x.t; }, p = (s) => s.replace(/\s/g, '');
    return t() === null && /^0.*9.840 ft/.test(t(true, true, true)) && /^2.*6.560 ft/.test(t(false)) && p(t(true, false)) === p('1Nuages sous 8200 ft') && /^1Nuages sous 6.560/.test(t(false, true, true)) && /brume/.test(lis(r, [true, true, false]).e) && /4.920 ft/.test(lis(r, [false], 1500).e)
      && cleDe('https://x/live/modules/timelapse/capture/psm-ha.jpg') === 'psm-ha' && Object.values(CAMS).every((c) => c.r.every((x, i) => x[0] > 0 && x[0] < 1 && x[1] > 0 && x[1] < 1 && (!i || x[3] >= c.r[i - 1][3]))); })(), 'webcam qui mesure : plafond lu sur les sommets');

  function dessin(c, v, crete) {
    return `<svg viewBox="0 0 1600 900" aria-hidden="true">${crete ? `<polyline class="me-l" points="${c.l.split(' ').map((p) => { const [x, y] = p.split(','); return `${x * 1.6},${y * .9}`; }).join(' ')}"/>` : ''}${c.r.map(([x, y], i) => `<g class="${v[i] === true ? 'me-vu' : v[i] === false ? 'me-non' : ''}" transform="translate(${(x * 1600).toFixed(0)} ${(y * 900).toFixed(0)})"><path d="M0 -8V-62"/><circle cy="-92" r="34"/><text y="-79">${i + 1}</text></g>`).join('')}</svg>`;
  }
  window.AWW_mesure = async (z, { trip, img } = {}) => {
    if (!window.AWW_etatCam) { await window.AWW_kit.lire('script', 'src', 'redesign/meteo.js'); if (!z.isConnected) return; }   // ouvert par la recherche avant l'écran Météo
    const T = trip && trip.length ? trip : null, pts = T ? T.flatMap((b) => [b.legs[0].a, ...b.legs.map((l) => l.b)]) : null, haut = T ? Math.max(...T.map((b) => +b.f.ft || 0)) : 0;
    const L = A.SOURCES.filter((s) => s.t === 'cam' && CAMS[cleDe(s.img)]).map((s) => { const k = cleDe(s.img), c = CAMS[k]; return { k, c, s, e: window.AWW_etatCam(s, A.camStatus), d: pts ? PV.routeDist(c.p, pts).d : null }; }).sort((a, b) => (a.e[0] > 2) - (b.e[0] > 2) || (pts ? a.d - b.d : 0));
    if (!L.length) { z.innerHTML = '<section class="p-carte"><p>Aucune de ces webcams n\'est dans la liste du site.</p></section>'; return; }
    let k = (L.find((x) => img && x.k === cleDe(img)) || L[0]).k, crete = true; const V = {};
    const dessine = (foyer) => {
      const o = L.find((x) => x.k === k), { c, s, e } = o, v = V[k] = V[k] || [], R = lis(c.r, v, c.alt), S = A.sunTimes(new Date(), ...c.p), n = Date.now(), nuit = S && (n < +S.rise || n > +S.set), pres = T && o.d < 20 && haut;
      z.innerHTML = `<div class="me-ch" role="group" aria-label="Webcam">${L.map((x) => `<button type="button" class="p-bt" data-k="${x.k}" aria-pressed="${x.k === k}">${esc(x.c.nom)}</button>`).join('')}</div>
        ${nuit ? '<section class="p-carte"><p><b>Il fait nuit là-bas.</b> Les sommets ne se voient pas : reviens de jour.</p></section>' : ''}
        ${e[0] > 2 ? `<section class="p-carte"><p><b>${esc(e[1])}.</b> Cette image ne dit rien du temps actuel : choisis une autre webcam.</p></section>` : `${e[0] ? `<section class="p-carte"><p><b>${esc(e[1])}.</b> ${e[0] === 1 ? 'Le ciel a pu changer depuis.' : 'Regarde la date écrite sur l\'image avant de t\'en servir.'}</p></section>` : ''}
        <section class="p-carte"><div class="me-i"><img alt="${esc(c.nom)}, image actuelle vers ${esc(c.vers)}" src="${esc(s.img)}">${dessin(c, v, crete)}</div>
          <p class="p-mot">Vers ${esc(c.vers)}.${e[0] ? '' : ` ${esc(e[1])}.`} Le trait pointillé montre où est la crête.</p>
          <div class="p-actes"><button type="button" class="p-bt" data-crete aria-pressed="${crete}">${crete ? 'Cacher la crête' : 'Montrer la crête'}</button></div></section>
        <section class="p-carte"><h3>Que vois-tu ?</h3><ul class="me-r">${c.r.map((r, i) => `<li><span><b>${i + 1}. ${esc(r[2])}</b> ${ft(r[3])}, à ${Math.round(r[4])} km</span><span class="me-b" role="group" aria-label="${esc(r[2])}"><button type="button" class="p-bt" data-v="${i}" data-o="1" aria-pressed="${v[i] === true}">Vu</button><button type="button" class="p-bt" data-v="${i}" data-o="0" aria-pressed="${v[i] === false}">Caché</button></span></li>`).join('')}</ul></section>
        <section class="p-carte me-res" role="status">${R ? `<h3>${R.t}</h3><p>${esc(R.e)}</p>${pres ? `<p>Ta route passe à ${Math.round(o.d)} NM, à ${nb(haut)} ft.</p>` : ''}` : '<p>Réponds pour au moins un sommet.</p>'}</section>`}
        <p class="p-mot">Hauteurs au-dessus de la mer, dans cette direction seulement. Si le trait ne suit plus la montagne, la caméra a bougé : ne t'en sers pas. Le METAR, le TAF et la carte du temps significatif passent avant.</p><div class="p-actes"><a class="p-bt u-a" href="${esc(s.u)}" target="_blank" rel="noopener">Ouvrir le site de la webcam</a></div>`;
      const f = foyer && z.querySelector(foyer); if (f) f.focus({ preventScroll: true });
    };
    z.addEventListener('error', (x) => { if (x.target.tagName === 'IMG') { const p = document.createElement('p'); p.textContent = 'Image non chargée.'; x.target.closest('.me-i').replaceWith(p); } }, true);
    z.addEventListener('click', (x) => {
      const b = x.target.closest('button'); if (!b) return; const d = b.dataset;
      if (d.k) { k = d.k; dessine(`[data-k="${k}"]`); } else if ('crete' in d) { crete = !crete; dessine('[data-crete]'); }
      else if (d.v) { const i = +d.v, o = d.o === '1'; V[k][i] = V[k][i] === o ? undefined : o; dessine(`[data-v="${i}"][data-o="${d.o}"]`); }
    });
    dessine();
  };
})();
