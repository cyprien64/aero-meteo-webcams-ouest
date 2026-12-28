/* Tour de piste et arrivée en 3D : relief et photo de l'IGN, piste réelle, trajectoire type du côté publié sur la VAC, film depuis le cockpit, et « Panne » (champs à portée tout autour du terrain).
   Une image pour préparer sa tête. Le côté du circuit n'est jamais deviné : lu sur la VAC sans doute possible, sinon demandé au pilote. */
(function () {
  const A = window.AWW, PV = A && A.prep, G3 = window.AWW_3d, Q = window.AWW_piste3d; if (!PV || !G3 || !Q) return;
  const { esc } = A, { mul, persp, norme, regarde, projette, programme, tampon } = G3, { KT, FT } = Q, R = Math.PI / 180, PRES = 4500, LOIN = 16000, CHAMPS = 7000;
  const ft = (m, p = 10) => Math.round(m / FT / p) * p, nm = (m) => (m / 1852).toFixed(1).replace('.', ','), heure = (e) => { const h = Math.round((((e % 360) + 360) % 360) / 30) % 12; return h ? `à ${h} h` : 'droit devant'; };

  // ---------- données du terrain : sens de piste, côté du circuit, hauteur, vent
  const tdpDe = (v, elev) => { const t = (v.tdp || [])[0] || '', a = +(/(\d{3,4})\s*ft/i.exec(t) || [])[1] || 0; return a ? { alt: a, txt: `lu sur la VAC${v.tdp.length > 1 ? `, qui donne aussi ${v.tdp.slice(1).map((x) => x.replace(/ \(.*/, '')).join(' et ')} pour d'autres appareils` : ''}` } : { alt: elev + 1000, txt: '1 000 ft par défaut, à vérifier sur la VAC' }; };
  function sensDe(L, dist) {
    return L.flatMap((r) => [[r.n[0], r.a, r.b], [r.n[1], r.b, r.a]].map(([nom, t, e]) => { const d = dist.filter((x) => x[0] === nom).sort((x, y) => Math.abs(x[2] - r.l) - Math.abs(y[2] - r.l))[0] || []; return { nom, t, e, l: r.l, w: r.w || 30, lda: d[5] || null, herbe: !!d[6] }; }));
  }
  // vent : [d'où il vient, kt] ; null : inconnu. Le sens le plus face au vent, sinon le premier
  const face = (cap, w) => (w ? w[1] * Math.cos((w[0] - cap) * R) : 0);
  const auVent = (S, w) => S.reduce((m, s, i) => (face(s.cap, w) > face(S[m].cap, w) + .5 ? i : m), 0);
  const coteDe = (choix, lu) => (choix === 1 || choix === -1 ? { c: choix, src: 'choisi par toi' } : lu === 'G' || lu === 'D' ? { c: lu === 'G' ? 1 : -1, src: 'lu sur la VAC' } : { c: 0, src: /DG/.test(lu || '') ? 'La VAC dessine un circuit de chaque côté.' : lu === '?G' || lu === '?D' ? `La VAC semble indiquer ${lu === '?G' ? 'la gauche' : 'la droite'}, sans certitude.` : 'Le côté n\'a pas pu être lu sur la VAC.' });
  console.assert(tdpDe({ tdp: ['1300 ft (1000 ft AAL)'] }, 300).alt === 1300 && tdpDe({}, 300).alt === 1300 && sensDe([{ n: ['08', '26'], a: [0, 0], b: [0, 1], l: 962 }], [['26', 257, 962, 962, 962, 778, 1]])[1].lda === 778
    && auVent([{ cap: 80 }, { cap: 260 }], [270, 10]) === 1 && auVent([{ cap: 80 }, { cap: 260 }], null) === 0 && coteDe(undefined, 'D').c === -1 && coteDe(1, 'D').c === 1 && !coteDe(undefined, '?G').c && !coteDe(undefined, 'DG').c && !coteDe().c && heure(350) === 'droit devant' && heure(-90) === 'à 9 h', 'tour de piste 3D : piste, hauteur, vent, côté jamais deviné');

  // ---------- dessin
  const VS = 'attribute vec3 p;attribute vec3 q;uniform mat4 M;uniform vec3 o;uniform vec3 T;varying vec2 a;varying vec2 b;varying vec2 c;varying float h;varying vec3 n;varying float d;void main(){h=p.z;n=q;a=p.xy/T.x*.5+.5;b=p.xy/T.y*.5+.5;c=p.xy/T.z*.5+.5;d=distance(p,o);gl_Position=M*vec4(p,1.);}';
  const FS = `#ifdef GL_FRAGMENT_PRECISION_HIGH
    precision highp float;
    #else
    precision mediump float;
    #endif
    varying vec2 a;varying vec2 b;varying vec2 c;varying float h;varying vec3 n;varying float d;uniform sampler2D A;uniform sampler2D B;uniform sampler2D C;uniform vec3 ok;uniform vec3 ciel;uniform float vol;uniform float base;uniform float nuit;uniform float loin;
    vec3 r(float x){vec3 a=vec3(.56,.70,.45),b=vec3(.74,.77,.52),c=vec3(.74,.64,.47),e=vec3(.62,.58,.55),f=vec3(.97,.98,1.);return x<150.?mix(a,b,clamp(x/150.,0.,1.)):x<600.?mix(b,c,(x-150.)/450.):x<1500.?mix(c,e,(x-600.)/900.):mix(e,f,clamp((x-1500.)/900.,0.,1.));}
    float bord(vec2 u){vec2 m=min(u,1.-u);return smoothstep(0.,.03,min(m.x,m.y));}
    void main(){float l=clamp(dot(normalize(n),normalize(vec3(-.6,.5,.65))),0.,1.);vec3 t=r(h-base)*(.45+.72*l);
    if(h>vol)t=mix(t,vec3(.80,.12,.10),.62);else if(h>vol-152.)t=mix(t,vec3(.95,.55,.10),.48);
    vec3 ta=texture2D(A,a).rgb,tb=texture2D(B,b).rgb,tc=texture2D(C,c).rgb;float s=.72+.4*l;t=mix(t,tc*s,ok.z*bord(c));t=mix(t,tb*s,ok.y*bord(b));t=mix(t,ta*s,ok.x*bord(a));
    t*=mix(1.,.72,nuit);gl_FragColor=vec4(mix(t,ciel,smoothstep(loin*.4,loin,d)),1.);}`;
  const VL = 'attribute vec3 p;uniform mat4 M;void main(){gl_Position=M*vec4(p,1.);}', FL = 'precision mediump float;uniform vec4 c;void main(){gl_FragColor=c;}';

  // photo aérienne : tuiles de l'IGN assemblées dans une image carrée ; null si aucune tuile
  async function photo(pl, demi, z, cote, arret) {
    const n = 2 ** z, [mx, my] = Q.merc(pl.la0, pl.lo0), W = 2 * Math.PI * 6378137, X = (mx / W + .5) * n, Y = (.5 - my / W) * n, d = demi / pl.c / W * n, c = document.createElement('canvas'); c.width = c.height = cote; const g = c.getContext('2d'), k = cote / (2 * d), T = []; let vus = 0;
    for (let x = Math.floor(X - d); x <= Math.floor(X + d); x++) for (let y = Math.floor(Y - d); y <= Math.floor(Y + d); y++) T.push([x, y]);
    await Promise.all(Array.from({ length: 8 }, async () => { while (T.length && !arret()) { const [x, y] = T.pop(); try {
      const r = await fetch(`https://data.geopf.fr/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=ORTHOIMAGERY.ORTHOPHOTOS&STYLE=normal&TILEMATRIXSET=PM&FORMAT=image/jpeg&TILEMATRIX=${z}&TILEROW=${y}&TILECOL=${x}`); if (!r.ok) throw new Error(r.status);
      const im = await createImageBitmap(await r.blob()); g.drawImage(im, (x - X + d) * k, (y - Y + d) * k, k + .6, k + .6); vus++; } catch (e) { console.warn('photo', e.message); } } }));
    return vus ? c : null;
  }

  window.AWW_tdp = async (z, x) => {
    const ids = [...new Set(typeof x === 'string' ? [x] : x.flatMap((b) => [b.f.arr, b.f.dep]))].filter((i) => A.aptByIcao[i]), trip = typeof x === 'string' ? null : x; let id = ids[0], fini = false, raf = 0, tour = 0;
    if (!id) { z.innerHTML = '<p class="p-vide" role="alert">Terrain inconnu du site.</p>'; return null; }
    const DIRS = ['le nord', 'le nord-est', 'l\'est', 'le sud-est', 'le sud', 'le sud-ouest', 'l\'ouest', 'le nord-ouest'];
    z.innerHTML = `<div class="s-vue t3" tabindex="0" role="img" aria-label="Vue en relief du terrain. Flèches : tourner la vue."><canvas></canvas><div class="s-noms"></div><p class="s-etat" role="status">Chargement du relief…</p><div class="s-info"></div><button type="button" class="p-bt t3-regard" data-s="regard" aria-pressed="false" hidden>Regarder la piste</button><div class="t3-q" hidden></div></div>
      <div class="s-bas"><div class="s-ligne"><button type="button" class="p-bt p-fort" data-s="lire">Lire</button><input type="range" min="0" max="1000" value="0" aria-label="Avancement"><button type="button" class="p-bt" data-s="vitesse" aria-label="Vitesse : 5 fois le temps réel. Changer">× 5</button></div>
      <div class="s-ligne t3-choix">${ids.length > 1 ? `<select data-k="id" aria-label="Terrain">${ids.map((i) => `<option value="${esc(i)}">${esc(i)}</option>`).join('')}</select>` : ''}<select data-k="genre" aria-label="Parcours"><option value="tdp">Tour de piste</option><option value="verticale">Arrivée par la verticale</option><option value="direct">Arrivée directe</option></select><select data-k="piste" aria-label="Piste"></select><select data-k="d0" aria-label="Direction d'arrivée" hidden>${DIRS.map((n, i) => `<option value="${i * 45}">par ${n}</option>`).join('')}</select><button type="button" class="p-bt" data-s="cote">Côté</button></div>
      <div class="s-ligne s-opt" role="group" aria-label="Vue"><button type="button" data-v="poste" aria-pressed="false">Cockpit</button><button type="button" data-v="suite" aria-pressed="false">Suivre</button><button type="button" data-v="libre" aria-pressed="true">Libre</button><button type="button" data-s="photo" aria-pressed="true">Photo</button><button type="button" data-s="panne" aria-pressed="false">Panne</button></div>
      <p class="s-mot"></p></div>`;
    const V = z.querySelector('.s-vue'), cv = z.querySelector('canvas'), etat = z.querySelector('.s-etat'), info = z.querySelector('.s-info'), noms = z.querySelector('.s-noms'), curs = z.querySelector('input'), carte = z.querySelector('.t3-q'), mot = z.querySelector('.s-mot'), $ = (s) => z.querySelector(s), $k = (k) => $(`[data-k="${k}"]`);
    const gl = cv.getContext('webgl', { antialias: true, alpha: false }); if (!gl) { z.innerHTML = '<p class="p-vide" role="alert">Cet appareil ne permet pas la vue en 3D.</p>'; return null; }
    const nuit = document.documentElement.dataset.theme !== 'light', ciel = nuit ? [.09, .13, .25] : [.74, .85, .95], calme = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let P, PL, D = null, S = [], iS = 0, T = null, sols = [], tex = [null, null, null], TX = [1500, PRES, LOIN], objets = {}, X = 0, lit = false, vit = 5, vue = 'libre', az = 0, inc = 0, zoom = 1, avecPhoto = A.store.get('tdpPhoto', true), panne = false, regard = false, dernier = 0, M = null, sec = null, secT = 0, C = null, champsEtat = '';

    const form = A.store.get('prep2.form', {}), b0 = trip && trip[0], avion = b0 ? b0.f.T : (window.AIRCRAFT_TYPES || {})[((window.AIRCRAFT || []).find((q) => q.reg === form.reg) || (window.AIRCRAFT || [])[0] || {}).type] || {}, fin = avion.glide || 9, vf = parseFloat((avion.speeds || {})['V finesse max']) || 70, LD = avion.landing || {};
    // atterrissage sur herbe depuis 15 m, masse maximale, sans vent : la longueur qu'il faudrait dans un champ
    const besoinA = (elev) => (LD.table ? A.prep.perfDist(LD.table, { elev, temp: 15 - 2 * elev / 1000, mass: LD.table.m[0], head: 0, grass: true }) : +LD.grass || null);
    const info0 = () => { const L = trip ? trip.flatMap((b) => [b.arrInfo, b.depInfo]).filter((t) => t && t.id === id) : []; return L[0] || null; };
    function ventDe(a) {
      const proche = A.metars[id] ? { m: A.metars[id], d: 0 } : Object.values(A.metars || {}).filter((m) => m && Number.isFinite(+m.lat)).map((m) => ({ m, d: PV.distNm([+a.la, +a.lo], [+m.lat, +m.lon]) })).sort((p, q) => p.d - q.d)[0], m = proche && proche.d < 25 ? proche.m : null;
      if (!m || Date.now() - m.obsTime * 1000 > 2 * 36e5) return { w: null, txt: 'Vent inconnu : calculs sans vent.' }; if (!m.wspd || !Number.isFinite(m.wdir)) return { w: m.wspd ? null : [0, 0], txt: `Vent ${m.wspd ? 'variable' : 'calme'} au METAR${proche.d ? ` de ${m.icaoId || 'la station voisine'}` : ''}.` };
      return { w: [m.wdir, m.wspd], txt: `Vent ${String(m.wdir).padStart(3, '0')}° ${m.wspd} kt (METAR${proche.d ? ` à ${Math.round(proche.d)} NM` : ''})` };
    }

    async function charge() {
      const moi = ++tour, vieux = () => fini || moi !== tour, a = A.aptByIcao[id]; lecture(false); D = T = C = sec = null; sols = []; tex = [null, null, null]; champsEtat = ''; objets = {}; carte.hidden = true; info.innerHTML = ''; noms.innerHTML = ''; delete V.dataset.pret; etat.hidden = false; etat.classList.remove('s-non'); etat.textContent = 'Chargement du relief…';
      let v = PV.vacAt(id); if (!v) v = await A.getLive('vac.json').then((d) => d.data[id], (e) => console.warn('VAC', e.message)); v = v || {};
      let L = ((await A.profils()) || {})[id] || []; if (!L.length) try { L = (await PV.osmRunways(a)).map((r) => { const h = PV.bearing(r.a, r.b), num = (q) => String(Math.round((((q - (v.var || 0)) % 360) + 360) % 360 / 10) || 36).padStart(2, '0'), n = String(r.ref).split('/'); return { a: r.a, b: r.b, l: PV.distNm(r.a, r.b) * 1852, n: n.length === 2 && Math.abs(Q.ecart(parseInt(n[0], 10) * 10, h)) < 90 ? n : [num(h), num(h + 180)] }; }); } catch (e) { console.warn('pistes', e.message); }
      if (vieux()) return; const p0 = L[0] ? [(L[0].a[0] + L[0].b[0]) / 2, (L[0].a[1] + L[0].b[1]) / 2] : [+a.la, +a.lo], pl = Q.plan(...p0), G = await Promise.all([Q.lisGrille(pl, PRES), Q.lisGrille(pl, LOIN)]); if (vieux()) return;
      const trous = G[1].H.reduce((s, h) => s + Number.isNaN(h), 0) / G[1].H.length; if (trous > .5 || Number.isNaN(Q.solDe(G)(0, 0))) { etat.textContent = 'Relief non chargé : vérifie le réseau, puis rouvre cet écran.'; etat.classList.add('s-non'); return; }
      const sol = Q.solDe(G), elev = +v.alt || +a.elev || ft(sol(0, 0), 1), w = ventDe(a); D = { a, v, pl, sol, elev, z0: elev * FT, tdp: tdpDe(v, elev), vent: w.w, ventTxt: w.txt, ign: G[0].ign };
      S = sensDe(L, v.dist || []).map((s) => { const t = pl.va(...s.t), e = pl.va(...s.e); return { ...s, t, e, l: Math.hypot(e[0] - t[0], e[1] - t[1]), cap: Q.cap(e[0] - t[0], e[1] - t[1]) }; });
      const prevu = info0(), qfu = prevu && prevu.rw ? prevu.rw.best.qfu + (v.var || 0) : null; iS = S.length ? auVent(S, qfu == null ? D.vent : [qfu, 10]) : 0;
      $k('piste').innerHTML = S.map((s, i) => `<option value="${i}">Piste ${esc(s.nom)}${s.herbe ? ' (herbe)' : ''}</option>`).join('') || '<option>Piste inconnue</option>'; $k('piste').value = String(iS); $k('piste').disabled = !S.length;
      if (trip) { const der = trip.find((b) => b.f.arr === id); if (der) $k('d0').value = String(Math.round(((der.legs[der.legs.length - 1].tc + 180) % 360) / 45) % 8 * 45); }
      try { P = P || programme(gl, VS, FS); PL = PL || programme(gl, VL, FL); sols = [Q.maille(G[0], 0), Q.maille(G[1], PRES)].map((m) => ({ p: tampon(gl, m.P), q: tampon(gl, m.Q), i: tampon(gl, m.I, gl.ELEMENT_ARRAY_BUFFER), n: m.I.length })); } catch (e) { console.error('tour de piste 3D', e); etat.textContent = 'La vue en 3D n\'a pas pu démarrer sur cet appareil.'; return; }
      objets.pistes = S.filter((_, i) => i % 2 === 0).map((s) => { const u = [(s.e[0] - s.t[0]) / s.l, (s.e[1] - s.t[1]) / s.l], d = s.w / 2, r = [], bo = [[], []]; for (let i = 0; i <= 24; i++) { const q = [s.t[0] + u[0] * s.l * i / 24, s.t[1] + u[1] * s.l * i / 24], h = sol(...q) + .6; [1, -1].forEach((g, k) => { const c = [q[0] - u[1] * d * g, q[1] + u[0] * d * g, h]; r.push(...c); bo[k].push(...c); }); } return { b: tampon(gl, new Float32Array(r)), n: r.length / 3, bords: bo.map((c) => ({ b: tampon(gl, new Float32Array(c)), n: c.length / 3 })), herbe: s.herbe }; });
      objets.vac = (v.obst || []).map((o) => /^(\d+) ft au (\d+)° ([\d.]+) NM/.exec(String(o))).filter(Boolean).map((m) => { const c = (+m[2] + (v.var || 0)) * R, d = +m[3] * 1852, q = [Math.sin(c) * d, Math.cos(c) * d], s = sol(...q); return { p: q, s, h: +m[1] * FT, n: `${m[1]} ft` }; }).filter((o) => o.h > o.s);
      etat.hidden = true; V.dataset.pret = '1'; parcours(); lumieres(moi, pl); if (panne) lisChamps();
    }
    // photo : du large au plus près ; chaque étage s'affiche dès qu'il est prêt
    async function lumieres(moi, pl) {
      const vieux = () => fini || moi !== tour || !avecPhoto; if (vieux()) return; let vue1 = false;
      for (const [k, niv, cote] of [[2, 12, 1024], [1, 15, 2048], [0, 16, 2048]]) {
        if (tex[k]) { vue1 = true; continue; } const c = await photo(pl, TX[k], niv, cote, vieux); if (vieux() || gl.isContextLost()) return; if (!c) continue; vue1 = true;
        const t = gl.createTexture(), an = gl.getExtension('EXT_texture_filter_anisotropic'); gl.bindTexture(gl.TEXTURE_2D, t); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, c); gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); ['WRAP_S', 'WRAP_T'].forEach((q) => gl.texParameteri(gl.TEXTURE_2D, gl[`TEXTURE_${q}`], gl.CLAMP_TO_EDGE)); if (an) gl.texParameterf(gl.TEXTURE_2D, an.TEXTURE_MAX_ANISOTROPY_EXT, 8);
        c.width = 0; tex[k] = t; V.dataset.photo = String(+(V.dataset.photo || 0) + 1); redessine();
      }
      if (!vue1) textes('Photo de l\'IGN non disponible ici : relief dessiné.');
    }
    async function lisChamps() {
      if (C || champsEtat === 'lit' || !D) return; const moi = tour; champsEtat = 'lit'; redessine();
      try { const o = await Q.obstacles(D.pl, CHAMPS), L = await Q.champs(D.pl, CHAMPS, D.sol, o.lignes); if (fini || moi !== tour) return; C = { L, o }; champsEtat = ''; const s = D.sol, l = [], m = []; o.lignes.forEach((q) => q.forEach((p, i) => { if (!i) return; const a = q[i - 1]; l.push(a[0], a[1], a[2] ?? s(a[0], a[1]) + 30, p[0], p[1], p[2] ?? s(p[0], p[1]) + 30); })); o.mats.forEach((q) => { const h = s(...q.p); if (!Number.isNaN(h)) m.push(q.p[0], q.p[1], h, q.p[0], q.p[1], h + (q.h || 40)); }); objets.ht = { b: tampon(gl, new Float32Array(l)), n: l.length / 3 }; objets.mats = { b: tampon(gl, new Float32Array(m)), n: m.length / 3 };
        const c = []; L.forEach((f) => f.tour.forEach((p, i) => { if (!i) return; const a = f.tour[i - 1]; c.push(a[0], a[1], s(...a) + 2, p[0], p[1], s(...p) + 2); })); objets.tours = { b: tampon(gl, new Float32Array(c)), n: c.length / 3 }; }
      catch (e) { if (fini || moi !== tour) return; console.warn('champs', e.message); champsEtat = 'non'; }
      sec = null; textes(); redessine();
    }

    // ---------- parcours choisi : trajectoire, ruban et rideau
    const cle = () => `${id} ${S[iS].nom}`, cote = () => coteDe((A.store.get('circuits', {}) || {})[cle()], ((D.v.circuit || {})[S[iS].nom]));
    function parcours() {
      T = null; X = 0; curs.value = 0; sec = null; objets.ruban = objets.mur = null; const g = $k('genre').value; $k('d0').hidden = g === 'tdp'; const bc = $('[data-s="cote"]'); bc.disabled = !S.length; $('[data-s="lire"]').disabled = curs.disabled = !S.length; if (!S.length) { bc.textContent = 'Côté'; textes(); redessine(); return; }
      const s = S[iS], c = cote(); bc.textContent = c.c ? `Main ${c.c > 0 ? 'gauche' : 'droite'}` : 'Choisir le côté'; $('[data-s="lire"]').disabled = curs.disabled = !c.c; if (!c.c) { demande(); textes(); redessine(); return; } carte.hidden = true;
      D.h = Math.max(300 * FT, (D.tdp.alt - D.elev) * FT); T = Q.trajet(g, { ...s, h: D.h, cote: c.c, d0: +$k('d0').value }); let bas = Infinity;
      T.P.forEach((p) => { p.g = D.sol(p.x, p.y); p.a = Math.max(D.z0 + p.z, (Number.isNaN(p.g) ? 0 : p.g) + 1.5); if (p.z > .95 * D.h) bas = Math.min(bas, D.z0 + p.z - p.g); }); T.bas = bas; const tour = T.P.filter((p) => g === 'tdp' || /arrière|base|Finale/.test(p.n)), xs = tour.map((p) => p.x), ys = tour.map((p) => p.y); T.mi = [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2]; T.taille = Math.hypot(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
      const r = [], m = [], gu = []; T.P.forEach((p, i) => { const h = p.cap * R, n = [Math.cos(h) * 7, -Math.sin(h) * 7]; r.push(p.x - n[0], p.y - n[1], p.a - 6, p.x + n[0], p.y + n[1], p.a - 6); gu.push(p.x - n[0] * .5, p.y - n[1] * .5, p.a - 12, p.x + n[0] * .5, p.y + n[1] * .5, p.a - 12); if (i % 3 === 0) m.push(p.x, p.y, p.a - 6, p.x, p.y, Number.isNaN(p.g) ? p.a - 6 : p.g); });
      objets.ruban = { b: tampon(gl, new Float32Array(r)), n: r.length / 3 }; objets.guide = { b: tampon(gl, new Float32Array(gu)), n: gu.length / 3 }; objets.mur = { b: tampon(gl, new Float32Array(m)), n: m.length / 3 }; V.dataset.cote = c.c > 0 ? 'G' : 'D'; textes(); redessine();
    }
    function demande() {
      const s = S[iS], c = cote(), pdf = A.vacOf(id) ? `data/vac/${esc(id)}.pdf` : ''; lecture(false);
      carte.innerHTML = `<h3>Piste ${esc(s.nom)} : de quel côté est le tour de piste ?</h3><p>${c.c ? `Affiché : main ${c.c > 0 ? 'gauche' : 'droite'}, ${esc(c.src)}. Ne change que si la carte dit autre chose.` : esc(c.src)} ${pdf ? 'Sur la carte « Atterrissage à vue », suis la flèche noire qui arrive vers la piste.' : 'Regarde la documentation officielle du terrain.'}</p>${pdf ? `<iframe src="${pdf}" title="Carte VAC de ${esc(id)}"></iframe>` : ''}<div class="p-actes"><button type="button" class="p-bt p-fort" data-c="1">À gauche</button><button type="button" class="p-bt p-fort" data-c="-1">À droite</button>${pdf ? `<a class="p-bt u-a" href="${pdf}" target="_blank" rel="noopener">Ouvrir la VAC en grand</a>` : ''}</div><small>Ta réponse est gardée sur cet appareil pour cette piste. Le bouton « Main gauche » ou « Main droite » permet d'en changer.</small>`; carte.hidden = false;
    }
    function textes(plus = '') {
      if (!D) return; const s = S[iS], g = $k('genre').value, c = s && cote(), ph = [plus];
      if (!s) ph.push('Pistes non trouvées pour ce terrain : seul le relief est montré.');
      else if (panne) ph.push(champsEtat === 'non' ? '<b>Champs non chargés : ce n\'est pas une absence de champ.</b>' : `${esc(avion.label || 'Avion non choisi')}, moteur coupé : finesse ${String(fin).replace('.', ',')}${avion.glide ? '' : ' par défaut, à vérifier au manuel'}, 4 s pour réagir, ${D.vent ? 'vent compté' : '<b>sans vent : il est inconnu ou variable</b>'}. Champs d'au moins ${Q.COURT} m ; ${besoinA(D.elev) ? `orange : moins des ${Math.round(besoinA(D.elev) / 10) * 10} m qu'il faut à cet avion sur herbe` : '<b>distance d\'atterrissage de cet avion inconnue</b>'}. Hors lignes à haute tension, d'après les cultures d'une année passée : clôtures, fossés et sol restent à voir. Les lignes sur le chemin ne sont pas comptées. De nuit, rien de tout cela ne se voit.`);
      else {
        if (T && T.bas < 500 * FT) ph.push(`<b>Relief à ${Math.max(0, ft(T.bas))} ft sous ce circuit type : suis le tracé de la VAC.</b>`);
        if (g === 'verticale' && /vertical[^.]{0,80}(interdi|prohibit)|(interdi|prohibit)[^.]{0,80}vertical/i.test(D.v.consignes || '')) ph.push('<b>La VAC parle d\'une interdiction à la verticale : lis ses consignes.</b>');
        ph.push(`Trajectoire type, pas le tracé officiel : la VAC et le contrôle l'emportent. Tour de piste ${Math.round(D.tdp.alt / 10) * 10} ft (${D.tdp.txt})${c && c.c ? `, main ${c.c > 0 ? 'gauche' : 'droite'} (${c.src})` : ''}. Vent arrière à 0,8 NM, finale à 5 %.${D.ign ? '' : ' Relief moins précis ici (hors de France).'}`);
      }
      mot.innerHTML = ph.filter(Boolean).join(' ');
    }

    // ---------- image
    const en = (d) => { const L = T.P; let a = 0, b = L.length - 1; while (b - a > 1) { const m = (a + b) >> 1; if (L[m].d <= d) a = m; else b = m; } const p = L[a], q = L[b], f = Math.max(0, Math.min(1, (d - p.d) / (q.d - p.d || 1))), av = L[Math.min(L.length - 1, a + 6)], ar = L[Math.max(0, a - 6)]; return { ...p, x: p.x + (q.x - p.x) * f, y: p.y + (q.y - p.y) * f, a: p.a + (q.a - p.a) * f, cap: p.cap + Q.ecart(q.cap, p.cap) * f, roulis: Math.max(-20, Math.min(20, Q.ecart(av.cap, ar.cap) / ((av.d - ar.d) || 1) * 160)) }; };
    const trait = (o, mode, c, de = 0) => { if (!o || o.n - de < 2 || de < 0) return; gl.bindBuffer(gl.ARRAY_BUFFER, o.b); const a = gl.getAttribLocation(PL, 'p'); gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, 3, gl.FLOAT, false, 0, 0); gl.uniform4fv(gl.getUniformLocation(PL, 'c'), c); gl.drawArrays(mode, de, o.n - de); };
    let bouge = null; const volant = (pts, mode, c) => { bouge = bouge || gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, bouge); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(pts), gl.DYNAMIC_DRAW); trait({ b: bouge, n: pts.length / 3 }, mode, c); };
    function camera(q) {
      const auSol = (o) => { const h = D.sol(o[0], o[1]); return (Number.isNaN(h) ? 0 : h) + 3; };
      if (vue === 'libre' || !q) { const c = T ? T.mi : [0, 0], m = [...c, D.sol(...c) || 0], a = ((S[iS] || { cap: 0 }).cap + 150 + az) * R, i = Math.min(88, Math.max(6, 34 + inc)) * R, l = (T ? T.taille * 1.05 : 6000) * (cv.width < cv.height ? 1.5 : 1) * zoom, o = [m[0] - Math.sin(a) * l * Math.cos(i), m[1] - Math.cos(a) * l * Math.cos(i), m[2] + l * Math.sin(i)]; o[2] = Math.max(o[2], auSol(o)); return [o, m, 0]; }
      const vise = regard ? Q.cap(-q.x, -q.y) : q.cap, c = (vise + az) * R, d = [Math.sin(c), Math.cos(c)];
      if (vue === 'poste') { const l = Math.max(300, Math.hypot(q.x, q.y)), p = regard ? Math.atan2(D.sol(0, 0) - q.a, l) + inc * R : (inc - 5 + (/Finale/.test(q.n) ? 1 : 0)) * R; return [[q.x, q.y, Math.max(q.a, auSol([q.x, q.y]) - 1)], [q.x + d[0], q.y + d[1], Math.max(q.a, auSol([q.x, q.y]) - 1) + Math.tan(p)], calme || regard ? 0 : q.roulis * .7]; }
      const l = 420 * zoom, i = Math.min(80, Math.max(4, 16 + inc)) * R, o = [q.x - d[0] * l * Math.cos(i), q.y - d[1] * l * Math.cos(i), q.a + l * Math.sin(i)]; o[2] = Math.max(o[2], auSol(o)); return [o, [q.x + d[0] * 120, q.y + d[1] * 120, q.a], 0];
    }
    const rampe = (a, b, l, dz) => { const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, u = [(b[0] - a[0]) / L, (b[1] - a[1]) / L], r = []; for (let i = 0; i <= 12; i++) { const p = [a[0] + (b[0] - a[0]) * i / 12, a[1] + (b[1] - a[1]) * i / 12], h = D.sol(...p) + dz; r.push(p[0] - u[1] * l, p[1] + u[0] * l, h, p[0] + u[1] * l, p[1] - u[0] * l, h); } return r; };
    function dessine() {
      raf = 0; if (fini || !P || !D || gl.isContextLost()) return; const r = V.getBoundingClientRect(), dp = Math.min(2, devicePixelRatio || 1), W = Math.round(r.width * dp), H = Math.round(r.height * dp); if (!W || !H) return; if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
      const q = T ? en(X) : null, [o, c, roulis] = camera(q), asp = W / H, loin = vue === 'libre' || !q ? 42000 : 17000, vm = regarde(o, c), cr = Math.cos(roulis * R), sr = Math.sin(roulis * R), rot = new Float32Array([cr, sr, 0, 0, -sr, cr, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
      M = mul(persp((vue === 'poste' ? 60 : 48) * R * (asp < 1 ? 1.2 : 1), asp, vue === 'libre' ? 20 : 3, loin * 1.3), mul(rot, vm));
      gl.viewport(0, 0, W, H); gl.clearColor(...ciel, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.enable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.depthMask(true); gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1.5, 2);
      gl.useProgram(P); const u = (k) => gl.getUniformLocation(P, k), ap = gl.getAttribLocation(P, 'p'), aq = gl.getAttribLocation(P, 'q'); gl.uniformMatrix4fv(u('M'), false, M); gl.uniform3fv(u('o'), o); gl.uniform3fv(u('T'), TX); gl.uniform3fv(u('ciel'), ciel); gl.uniform1f(u('vol'), D.tdp.alt * FT); gl.uniform1f(u('base'), D.z0); gl.uniform1f(u('nuit'), nuit ? 1 : 0); gl.uniform1f(u('loin'), loin); gl.uniform3fv(u('ok'), tex.map((t) => (t && avecPhoto ? 1 : 0)));
      tex.forEach((t, k) => { gl.activeTexture(gl.TEXTURE0 + k); gl.bindTexture(gl.TEXTURE_2D, t); gl.uniform1i(u('ABC'[k]), k); }); gl.activeTexture(gl.TEXTURE0); gl.enableVertexAttribArray(ap); gl.enableVertexAttribArray(aq);
      sols.forEach((m) => { gl.bindBuffer(gl.ARRAY_BUFFER, m.p); gl.vertexAttribPointer(ap, 3, gl.FLOAT, false, 0, 0); gl.bindBuffer(gl.ARRAY_BUFFER, m.q); gl.vertexAttribPointer(aq, 3, gl.FLOAT, false, 0, 0); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, m.i); gl.drawElements(gl.TRIANGLES, m.n, gl.UNSIGNED_SHORT, 0); });
      gl.disableVertexAttribArray(aq); gl.disable(gl.POLYGON_OFFSET_FILL); gl.useProgram(PL); gl.uniformMatrix4fv(gl.getUniformLocation(PL, 'M'), false, M); gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      const surPhoto = tex[0] && avecPhoto; objets.pistes.forEach((p) => { trait(p, gl.TRIANGLE_STRIP, p.herbe ? [.42, .66, .28, surPhoto ? .3 : 1] : [.24, .26, .31, surPhoto ? .3 : 1]); p.bords.forEach((b) => trait(b, gl.LINE_STRIP, [1, 1, 1, .95])); });
      if (objets.vac.length) volant(objets.vac.flatMap((m) => [...m.p, m.s, ...m.p, m.h]), gl.LINES, [.9, .15, .1, 1]);
      if (C) { trait(objets.ht, gl.LINES, [.95, .25, .1, .95]); trait(objets.mats, gl.LINES, [.95, .25, .1, .95]); }
      if (panne) dessinePanne(q);
      if (q) { if (vue !== 'poste') { trait(objets.ruban, gl.TRIANGLE_STRIP, [.76, .09, .55, 1]); gl.depthMask(false); trait(objets.mur, gl.TRIANGLE_STRIP, [.76, .09, .55, .14]); gl.depthMask(true); appareil(q, o); } else { gl.depthMask(false); if (!regard) trait(objets.guide, gl.TRIANGLE_STRIP, [.86, .2, .65, .6], T.P.findIndex((p) => p.d > X + 220) * 2); gl.depthMask(true); } }
      etiquettes(q, r); ecrit(q); V.dataset.x = X.toFixed(0);
    }
    function appareil(q, o) {   // silhouette simple, grossie avec la distance pour rester visible
      const e = Math.max(9, Math.hypot(o[0] - q.x, o[1] - q.y, o[2] - q.a) * (vue === 'libre' ? .022 : .035)), c = q.cap * R, f = [Math.sin(c), Math.cos(c)], n = [Math.cos(c), -Math.sin(c)], ro = Math.tan(q.roulis * R), p = (a, b, h = 0) => [q.x + (f[0] * a + n[0] * b) * e, q.y + (f[1] * a + n[1] * b) * e, q.a + (h - b * ro) * e];
      volant([p(1, 0), p(-1, .13), p(-1, -.13), p(.35, 1.1), p(.35, -1.1), p(0, 1.1), p(0, 1.1), p(.35, -1.1), p(0, -1.1), p(-.8, .4), p(-.8, -.4), p(-1.05, 0), p(-.65, 0), p(-1.05, 0), p(-1.1, 0, .4)].flat(), gl.TRIANGLES, [1, 1, 1, 1]); if (!Number.isNaN(q.g)) volant([q.x, q.y, q.a, q.x, q.y, q.g], gl.LINES, [1, 1, 1, .7]);
    }

    // ---------- panne moteur : ce qui est à portée d'ici
    function calcule(q) {
      if (!C || !q || q.sol || Number.isNaN(q.g)) return null; const w = D.vent, h = q.a - q.g, O = { x: q.x, y: q.y, z: q.a, cap: q.cap, v: vf * KT, fin, vent: w ? [-Math.sin(w[0] * R) * w[1] * KT, -Math.cos(w[0] * R) * w[1] * KT] : [0, 0] };
      const pistes = S.map((s) => { const d = s.lda && s.lda < s.l ? (s.l - s.lda) / s.l : 0, a = [s.t[0] + (s.e[0] - s.t[0]) * d, s.t[1] + (s.e[1] - s.t[1]) * d]; return { nom: s.nom, a, b: s.e, cap: s.cap }; });
      const r = Q.secours(O, C.L, D.sol, { hauteur: h, pistes, piste: $k('genre').value !== 'tdp' || q.k >= 2, besoin: besoinA(D.elev) }); return { ...r, h, o: O, limite: Q.portee(O, D.sol, r.max) };
    }
    function dessinePanne(q) {
      const t = performance.now(); if (C && (!sec || sec.x !== X) && (!lit || t - secT > 120)) { const s = calcule(q); sec = { x: X, r: s }; secT = t; }
      trait(objets.tours, gl.LINES, [1, 1, 1, .4]); const s = sec && sec.r; if (!s) return; gl.depthMask(false);
      s.champs.slice(0, 40).forEach((x, i) => volant(rampe(x.a, x.b, 20, 2.5), gl.TRIANGLE_STRIP, x.court ? [1, .6, .1, i < 3 ? .85 : .38] : i < 3 ? [.1, .85, .35, .85] : [.1, .75, .35, .38])); s.pistes.slice(0, 1).forEach((x) => volant(rampe(x.a, x.b, 14, 3), gl.TRIANGLE_STRIP, [.2, .55, 1, .85])); gl.depthMask(true);
      const L = s.limite.map((p) => [...p, D.sol(...p) + 6]).filter((p) => !Number.isNaN(p[2])); if (L.length > 2) volant([...(s.max < 90 ? [[q.x, q.y, q.g + 6]] : []), ...L].flat(), gl.LINE_LOOP, [1, .85, .2, 1]);
    }
    function ecrit(q) {
      if (!q) { info.innerHTML = `<b>${esc(id)}</b><span>${esc(D.a.name || '')}</span><span>Altitude ${Math.round(D.elev)} ft</span>`; return; }
      const s = S[iS], f = D.vent ? face(s.cap, D.vent) : 0, h = Math.max(0, ft(q.a - D.z0)), tete = `<b>${esc(q.n)}</b><span>${q.sol ? 'Au sol' : `${h} ft au-dessus du terrain, ${ft(q.a)} ft`}</span>`;
      if (!panne) { info.innerHTML = `${tete}<span>${esc(D.ventTxt)}${D.vent ? ` : ${Math.abs(Math.round(f))} kt ${f >= -.5 ? 'de face' : '<b>arrière</b>'}, ${Math.abs(Math.round(D.vent[1] * Math.sin((D.vent[0] - s.cap) * R)))} kt de travers` : ''}</span>`; return; }
      const r = sec && sec.r, l = []; if (q.sol) l.push('<span>Panne au sol : réduis, freine, reste sur la piste.</span>'); else if (champsEtat === 'lit') l.push('<span>Lecture des champs…</span>'); else if (champsEtat === 'non') l.push('<span><b>Champs non chargés</b></span>');
      else if (r) {
        if (r.max < 90) l.push('<span><b>Moins de 500 ft du sol : droit devant, 45° au plus.</b></span>'); if (r.pistes[0]) l.push(`<span><b>Piste ${esc(r.pistes[0].nom)} à portée</b>, ${Math.round(r.pistes[0].L / 50) * 50} m devant toi, ${ft(r.pistes[0].m, 50)} ft de marge${D.vent ? r.pistes[0].face <= -3 ? `, <b>${Math.round(-r.pistes[0].face)} kt de vent arrière${r.pistes[0].face < -10 ? ' : trop fort, cherche mieux' : ''}</b>` : '' : ', <b>vent inconnu</b>'}</span>`);
        r.champs.slice(0, 3).forEach((x, i) => l.push(`<span><b>${i + 1}</b> ${heure(Q.cap(x.a[0] - q.x, x.a[1] - q.y) - q.cap)}, ${nm(Math.hypot(x.a[0] - q.x, x.a[1] - q.y))} NM : ${esc(x.f.txt)}, ${Math.round(x.L / 10) * 10} m${x.court ? ' <b>(court)</b>' : ''}${D.vent && Math.abs(x.face) >= 3 ? `, ${Math.round(Math.abs(x.face))} kt ${x.face > 0 ? 'de face' : 'arrière'}` : ''}${Math.abs(x.monte) >= 2 ? `, ${x.monte > 0 ? 'monte' : 'descend'} de ${Math.round(Math.abs(x.monte))} %` : ''}</span>`));
        if (!r.champs.length && !r.pistes.length) l.push(`<span><b>${D.ign && C.L.length ? 'Aucun champ déclaré à portée' : 'Parcelles inconnues ici'}</b> : devant toi, face au vent, l'endroit le plus dégagé.</span>`); else if (r.champs.length > 3) l.push(`<span>${r.champs.length} champs à portée</span>`);
      }
      info.innerHTML = tete + l.join('');
    }
    function etiquettes(q, r) {
      const L = [], s = panne && sec && sec.r; if (s) s.champs.slice(0, 3).forEach((x, i) => { const m = [(x.a[0] + x.b[0]) / 2, (x.a[1] + x.b[1]) / 2]; L.push([[...m, D.sol(...m) + 8], String(i + 1), 't3-c']); });
      S.forEach((x, i) => L.push([[...x.t, D.sol(...x.t) + 6], x.nom, i === iS ? 's-ad' : ''])); if (T && vue === 'libre' && !panne) { const vus = new Set(); T.P.forEach((p, i) => { if (!vus.has(p.n) && !p.sol) { vus.add(p.n); const f = T.P.findIndex((y, j) => j > i && y.n !== p.n), m = T.P[Math.floor((i + (f < 0 ? T.P.length : f)) / 2)]; L.push([[m.x, m.y, m.a], p.n, 't3-p']); } }); }
      objets.vac.forEach((o) => L.push([[...o.p, o.h], o.n, 't3-o'])); const vus = []; let h = '';
      L.forEach(([p, t, c]) => { const e = projette(M, p); if (!e || Math.abs(e[0]) > .97 || Math.abs(e[1]) > .95 || (vue !== 'libre' && e[2] > 9000)) return; const px = (e[0] + 1) / 2 * r.width, py = (1 - e[1]) / 2 * r.height, l = 8 + t.length * 3.8; if (vus.some((v) => Math.abs(v[0] - px) < v[2] + l && Math.abs(v[1] - py) < 28)) return; vus.push([px, py, l]); h += `<span class="${c}" style="transform:translate(${px.toFixed(1)}px,${py.toFixed(1)}px) translate(-50%,-130%)">${esc(t)}</span>`; }); noms.innerHTML = h;
    }
    const redessine = () => { if (!raf && !fini) raf = requestAnimationFrame(boucle); };
    function boucle(t) { raf = 0; if (lit && T) { const d = dernier ? Math.min(.1, (t - dernier) / 1000) : 0; dernier = t; X = Math.min(T.long, X + d * vit * 38); curs.value = X / T.long * 1000; if (X >= T.long) lecture(false); } dessine(); if (lit) redessine(); }   // image fixe quand rien ne bouge
    function lecture(on) { lit = on && !!T; dernier = 0; if (lit && X >= T.long) X = 0; $('[data-s="lire"]').textContent = lit ? 'Pause' : 'Lire'; redessine(); }
    const presse = (c, on) => c.setAttribute('aria-pressed', String(on)), voir = (v) => { vue = v; az = inc = 0; zoom = 1; z.querySelectorAll('[data-v]').forEach((y) => presse(y, y.dataset.v === v)); $('[data-s="regard"]').hidden = v !== 'poste'; redessine(); };

    z.addEventListener('click', (e) => { const c = e.target.closest('button'); if (!c) return; const s = c.dataset.s;
      if (c.dataset.c) { A.store.set('circuits', { ...A.store.get('circuits', {}), [cle()]: +c.dataset.c }); parcours(); V.focus({ preventScroll: true }); } else if (c.dataset.v) voir(c.dataset.v);
      else if (s === 'lire') { if (!lit && vue === 'libre' && X === 0) voir('poste'); lecture(!lit); } else if (s === 'vitesse') { vit = { 5: 10, 10: 20, 20: 2, 2: 5 }[vit]; c.textContent = `× ${vit}`; c.setAttribute('aria-label', `Vitesse : ${vit} fois le temps réel. Changer`); }
      else if (s === 'cote' && D && S.length) { if (carte.hidden) demande(); else if (cote().c) carte.hidden = true; } else if (s === 'regard') { regard = !regard; az = inc = 0; presse(c, regard); redessine(); }
      else if (s === 'photo') { avecPhoto = !avecPhoto; A.store.set('tdpPhoto', avecPhoto); presse(c, avecPhoto); if (avecPhoto && D) lumieres(tour, D.pl); redessine(); }
      else if (s === 'panne') { panne = !panne; sec = null; presse(c, panne); if (panne) lisChamps(); textes(); redessine(); } });
    z.addEventListener('change', (e) => { const k = e.target.dataset.k; if (!k) return; if (k === 'id') { id = e.target.value; charge(); } else { if (k === 'piste') iS = +e.target.value; lecture(false); if (D) parcours(); } });
    curs.addEventListener('input', () => { if (T) { X = curs.value / 1000 * T.long; redessine(); } });
    const doigts = new Map(); let pince = 0; const incline = (d) => { inc = Math.max(-40, Math.min(60, inc + d)); }, loupe = (k) => { zoom = Math.min(3, Math.max(.08, zoom * k)); };
    V.addEventListener('pointerdown', (e) => { if (e.target.closest('.t3-q, button')) return; doigts.set(e.pointerId, [e.clientX, e.clientY]); V.setPointerCapture(e.pointerId); pince = 0; });
    V.addEventListener('pointermove', (e) => { const p = doigts.get(e.pointerId); if (!p) return; const n = [e.clientX, e.clientY]; doigts.set(e.pointerId, n);
      if (doigts.size === 2) { const [u, w] = [...doigts.values()], d = Math.hypot(u[0] - w[0], u[1] - w[1]); if (pince) loupe(pince / d); pince = d; } else { az += (n[0] - p[0]) * (vue === 'poste' ? -.15 : .3); incline((n[1] - p[1]) * (vue === 'poste' ? .15 : .25)); } redessine(); });
    ['pointerup', 'pointercancel'].forEach((k) => V.addEventListener(k, (e) => { doigts.delete(e.pointerId); pince = 0; }));
    V.addEventListener('wheel', (e) => { if (e.target.closest('.t3-q')) return; e.preventDefault(); loupe(Math.exp(e.deltaY * .0015)); redessine(); }, { passive: false });
    V.addEventListener('keydown', (e) => { const k = { ArrowLeft: [-8, 0], ArrowRight: [8, 0], ArrowUp: [0, 5], ArrowDown: [0, -5] }[e.key]; if (!k || e.target !== V) return; e.preventDefault(); az += k[0]; incline(k[1]); redessine(); });
    cv.addEventListener('webglcontextlost', (e) => { e.preventDefault(); lecture(false); P = PL = null; etat.hidden = false; etat.textContent = 'La vue s\'est arrêtée (mémoire de l\'appareil). Ferme cet écran, puis rouvre-le.'; });
    const RO = new ResizeObserver(redessine); RO.observe(V); presse($('[data-s="photo"]'), avecPhoto); charge().catch((e) => { console.error('tour de piste 3D', e); if (!fini) { etat.hidden = false; etat.textContent = 'La vue en 3D n\'a pas pu démarrer.'; } });
    return () => { fini = true; cancelAnimationFrame(raf); RO.disconnect(); const y = gl.getExtension('WEBGL_lose_context'); if (y) y.loseContext(); };
  };
})();
