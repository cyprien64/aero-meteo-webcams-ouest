/* Ciel prévu du survol (redesign/survol.js) : nuages bas à leur hauteur, visibilité, pluie et lumière de l'heure choisie.
   Aucun appel de plus : la prévision horaire de la préparation (dayWx), lue par PV.wxAt comme dans le résultat. L'épaisseur des nuages n'est pas prévue : elle est dessinée, et c'est écrit. Une valeur absente est dite, jamais devinée. */
(function () {
  const A = window.AWW, PV = A && A.prep; if (!PV) return;
  const PIED = .3048, MIL = 1852, H1 = 36e5, serre = (v, a, b) => Math.max(a, Math.min(b, v));

  // ---------- fonctions pures
  // points de prévision dans l'ordre du vol : x (NM depuis le départ), off (ms après le départ)
  function points(trip) {
    const W = trip[0] && trip[0].dayWx; if (!W) return []; const by = (id) => W.pts.find((q) => q.id === id && q.h), t0 = +trip[0].depT, L = []; let base = 0;
    trip.forEach((b, i) => { const tot = b.legs.reduce((s, l) => s + l.dist, 0), d0 = b.depT - t0, dur = b.eta - b.depT, met = (id, k) => { const pt = by(id); if (pt) L.push({ pt, x: base + tot * k, off: d0 + dur * k }); }; if (!i) met(b.f.dep, 0); [1, 2, 3, 4, 5].forEach((k) => met(`R${b.stage}-${k / 6}`, k / 6)); met(b.f.arr, 1); base += tot; });
    return L;
  }
  // ce qu'on dessine en un point : base (ft, niveau de la mer), ciel couvert par les nuages bas (0 à 1), visibilité (m, null si non prévue)
  function couche(pt, w) {
    if (!w) return null; const el = pt.elev || 0, trou = w.low == null || (w.base == null && (w.low >= 10 || w.fog));
    return { base: el + (w.fog ? 0 : w.base ?? 0), couv: trou ? 0 : w.fog ? Math.max(.95, w.low / 100) : w.low / 100, ep: w.fog && w.low < 80 ? 500 : 800 + 1500 * (w.low || 0) / 100, vis: w.vis, rr: w.rr || 0, neige: w.T != null && w.T <= 1, trou, w };
  }
  // mélange des points voisins de (x, y), en mètres ; les points sans nuages prévus ne comptent pas pour la base
  function melange(C, x, y) {
    let s = 0, sb = 0, sv = 0; const o = { base: 0, couv: 0, ep: 0, vis: 0, rr: 0 };
    for (const c of C) { const p = 1 / ((c.x - x) ** 2 + (c.y - y) ** 2 + 4e6), b = p * (c.trou ? 0 : .05 + c.couv); s += p; sb += b; o.couv += p * c.couv; o.rr += p * c.rr; o.base += b * c.base; o.ep += b * c.ep; if (c.vis != null) { sv += p; o.vis += p * c.vis; } }
    return { base: sb ? o.base / sb : 0, ep: sb ? o.ep / sb : 800, couv: s ? o.couv / s : 0, rr: s ? o.rr / s : 0, vis: sv ? o.vis / sv : null };
  }
  // la route à l'heure de passage. S : [{ x, h, sol }] (ft) ; N : [{ x, base, couv, trou }]. Zones [de, à] en NM : dans : altitude prévue dans les nuages ou au-dessus ; pres : moins de 500 ft dessous ; relief : sol dans les nuages
  function bilan(S, N) {
    const Z = { dans: [], pres: [], relief: [] }, ouvre = {}; if (N.length < 2) return Z;
    const met = (k, oui, x) => { if (oui) { if (ouvre[k]) ouvre[k][1] = x; else Z[k].push(ouvre[k] = [x, x]); } else ouvre[k] = null; };
    for (const q of S) {
      const i = serre(N.findIndex((n) => n.x >= q.x), 1, N.length - 1), a = N[i - 1], c = N[i], f = serre((q.x - a.x) / (c.x - a.x || 1), 0, 1), nuage = [a, c].filter((n) => !n.trou && n.couv >= .5), B = nuage.length ? Math.min(nuage.length > 1 ? a.base + (c.base - a.base) * f : nuage[0].base) : null, ici = B != null && (nuage.length > 1 || (nuage[0] === a ? f < .5 : f >= .5));
      met('dans', ici && q.h >= B, q.x); met('pres', ici && q.h < B && q.h > B - 500, q.x); met('relief', ici && q.sol != null && q.sol >= B, q.x);
    }
    return Z;
  }
  console.assert((() => { const n = (x, base, couv, trou) => ({ x, base, couv, trou }), S = Array.from({ length: 41 }, (_, x) => ({ x, h: 2500, sol: x === 30 ? 2100 : 500 })), z = bilan(S, [n(0, 4000, .9), n(20, 2000, .9), n(40, 2000, .9)]), c = melange([{ x: 0, y: 0, base: 1000, couv: 1, ep: 500, rr: 2, vis: null }, { x: 1e5, y: 0, base: 9000, couv: 0, ep: 500, rr: 0, vis: 9000 }], 0, 0);
    return z.dans.length === 1 && z.dans[0][0] === 15 && z.dans[0][1] === 40 && z.pres[0][0] === 11 && z.pres[0][1] === 14 && z.relief[0][0] === 30 && !bilan(S, [n(0, 1000, .2), n(40, 1000, .2)]).dans.length && !bilan(S, [n(0, 1000, 0, true), n(40, 1000, 0, true)]).dans.length && Math.abs(c.base - 1000) < 20 && c.couv > .99 && c.vis === 9000
      && couche({ elev: 500 }, { low: null, base: 900, vis: 9000 }).trou && couche({ elev: 500 }, { low: 80, base: 900 }).base === 1400 && couche({ elev: 500 }, { low: 0, base: 900, fog: true, vis: 300 }).couv === .95; })(), 'ciel prévu : base, mélange, route dans les nuages, trous dits');

  // ---------- nuages : une couche traversée par pas, entrée par sa base vue d'en dessous et par son sommet vu d'au-dessus ; le relief la perce (profondeur)
  const HAUT = `attribute vec3 p;attribute vec3 k;uniform mat4 M;uniform vec3 O;varying vec3 w;varying vec3 v;varying vec3 c;void main(){w=p;v=p-O;c=k;gl_Position=M*vec4(p,1.);}`;
  const NUAGE = (air) => `#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
    varying vec3 w;varying vec3 v;varying vec3 c;uniform vec3 O;uniform sampler2D B;uniform float ded;uniform float force;uniform float loin;${air}
    float n(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);vec2 g=texture2D(B,(i.xy+vec2(37.,17.)*i.z+f.xy+.5)/256.).xy;return mix(g.x,g.y,f.z);}
    float net;float dens(vec3 q,float h){float m=n(q/1500.)*.55+n(q/540.)*.29+(net>0.?mix(.5,n(q/190.),net):.5)*.16;float s=mix(.74,.12,c.x);return smoothstep(s,s+.17,m-h*h*.22*(1.-c.x*.6))*smoothstep(0.,.07,h)*smoothstep(1.,.62,h);}
    void main(){vec3 d=normalize(v);float L=length(v),l=ded>.5?min(L,7000.):min(c.y/max(abs(d.z),.02),c.y*7.);vec3 q=ded>.5?O:w;net=1.-smoothstep(9000.,26000.,L);float pas=l/13.,T=1.,lu=0.;q+=d*pas*fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453);
      for(int i=0;i<13;i++){float h=(q.z-c.z)/c.y;if(h>=0.&&h<=1.){float e=dens(q,h);if(e>.01){float a=1.-exp(-e*pas*.011);lu+=T*a*(.30+.70*h-e*.16*(1.-h));T*=1.-a;if(T<.02)break;}}q+=d*pas;}
      float a=1.-T;if(a<.004)discard;lu/=a;float j=smoothstep(-.10,.14,S.z),r=smoothstep(.30,.02,abs(S.z-.02));vec3 cl=mix(vec3(.40,.44,.51),vec3(1.,.995,.98),clamp(lu*1.15,0.,1.))*mix(vec3(.13,.15,.21),vec3(1.),j);cl=mix(cl,cl*vec3(1.12,.86,.74),r*.7);cl*=1.-.22*gris;
      a*=force*(1.-smoothstep(loin*.8,loin,L));gl_FragColor=vec4(brume(cl,v)*a,a);}`;
  const COTE = 46;   // mailles de la couche par côté

  function dessinateur(gl) {
    const G = window.AWW_3d, p = G.programme(gl, HAUT, NUAGE(window.AWW_decor3d.AIR)), u = (n) => gl.getUniformLocation(p, n), U = Object.fromEntries(['M', 'O', 'S', 'vis', 'gris', 'B', 'ded', 'force', 'loin'].map((n) => [n, u(n)])), aP = gl.getAttribLocation(p, 'p'), aK = gl.getAttribLocation(p, 'k');
    // bruit : la voie verte est la tranche suivante de la rouge, pour lire deux étages d'un coup
    const R0 = new Uint8Array(65536); let g = 7; for (let i = 0; i < 65536; i++) { g = (g * 1103515245 + 12345) % 2147483648; R0[i] = (g >> 12) & 255; } const px = new Uint8Array(65536 * 4); for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) { const i = y * 256 + x; px[i * 4] = R0[i]; px[i * 4 + 1] = R0[((y + 17) & 255) * 256 + ((x + 37) & 255)]; px[i * 4 + 3] = 255; }
    const B = gl.createTexture(); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, B); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 256, 256, 0, gl.RGBA, gl.UNSIGNED_BYTE, px); ['MIN_FILTER', 'MAG_FILTER'].forEach((k) => gl.texParameteri(gl.TEXTURE_2D, gl[`TEXTURE_${k}`], gl.LINEAR)); ['WRAP_S', 'WRAP_T'].forEach((k) => gl.texParameteri(gl.TEXTURE_2D, gl[`TEXTURE_${k}`], gl.REPEAT));
    const I = []; for (let j = 0; j < COTE; j++) for (let i = 0; i < COTE; i++) { const e = j * (COTE + 1) + i; I.push(e, e + 1, e + COTE + 1, e + 1, e + COTE + 2, e + COTE + 1); } const iB = G.tampon(gl, new Uint16Array(I), gl.ELEMENT_ARRAY_BUFFER), vB = gl.createBuffer(), D = new Float32Array((COTE + 1) ** 2 * 6);
    return {
      // C : couches placées (x, y en mètres, hauteurs en ft) ; vue : celle du pinceau ; m : couche à l'œil
      nuages(C, vue, m, { rayon = 65000, force = 1, centre = vue.o } = {}) {
        if (!C.some((c) => c.couv > .05)) return; const bas = m.base * PIED, dessus = bas + m.ep * PIED, ded = vue.o[2] > bas && vue.o[2] < dessus;
        const plan = (sommet) => { let k = 0; for (let j = 0; j <= COTE; j++) for (let i = 0; i <= COTE; i++) { const x = centre[0] + (i / COTE * 2 - 1) * rayon, y = centre[1] + (j / COTE * 2 - 1) * rayon, q = melange(C, x, y), b = q.base * PIED, e = q.ep * PIED; D[k++] = x; D[k++] = y; D[k++] = sommet ? b + e : b; D[k++] = q.couv; D[k++] = e; D[k++] = b; }
          gl.bindBuffer(gl.ARRAY_BUFFER, vB); gl.bufferData(gl.ARRAY_BUFFER, D, gl.DYNAMIC_DRAW); gl.vertexAttribPointer(aP, 3, gl.FLOAT, false, 24, 0); gl.vertexAttribPointer(aK, 3, gl.FLOAT, false, 24, 12); gl.drawElements(gl.TRIANGLES, I.length, gl.UNSIGNED_SHORT, 0); };
        gl.useProgram(p); gl.enableVertexAttribArray(aP); gl.enableVertexAttribArray(aK); gl.uniformMatrix4fv(U.M, false, vue.M); gl.uniform3fv(U.O, vue.o); gl.uniform3fv(U.S, vue.sun); gl.uniform1f(U.vis, vue.vis); gl.uniform1f(U.gris, vue.gris || 0); gl.uniform1f(U.ded, ded ? 1 : 0); gl.uniform1f(U.force, force); gl.uniform1f(U.loin, rayon + Math.hypot(centre[0] - vue.o[0], centre[1] - vue.o[1], vue.o[2])); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, B); gl.uniform1i(U.B, 0); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, iB);
        gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false); if (ded) plan(false); plan(ded || vue.o[2] >= dessus); gl.depthMask(true); gl.disable(gl.BLEND); gl.disableVertexAttribArray(aP); gl.disableVertexAttribArray(aK);
      },
      // gouttes ou flocons autour de l'œil : fixes dans l'air, elles tombent avec le temps t (s)
      pluie(W3, o, rr, neige, t) {
        if (rr < .1) return; const n = Math.round(Math.min(700, 120 + rr * 130)), c = 46, d = [], r = (i, k) => { const v = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return v - Math.floor(v); }, m = (v) => ((v % c) + c) % c - c / 2;
        for (let i = 0; i < n; i++) { const x = o[0] + m(r(i, 1) * c - o[0]), y = o[1] + m(r(i, 2) * c - o[1]), z = o[2] + m(r(i, 3) * c - t * (neige ? 2 : 9) - o[2]), l = neige ? .12 : .9; d.push(x, y, z, .9, x + (neige ? .12 : .05), y, z + l, .25); }
        W3.mouvant(d, gl.LINES, neige ? [1, 1, 1, .85] : [.86, .91, .97, .75]);
      },
    };
  }

  // ---------- ce que le survol demande. loc(la, lo) : plan local en NM ; S : points de la route
  window.AWW_ciel3d = {
    points, bilan, melange, dessinateur,
    // heures de départ possibles, d'heure en heure autour de l'heure prévue : pas dans le passé, prévision connue sur toute la route
    heures(trip, P, maintenant = Date.now()) { const t0 = +trip[0].depT, L = []; if (P.length < 2) return L; for (let k = -12; k <= 18; k++) { const t = t0 + k * H1; if (k && t < maintenant - H1 / 2) continue; const W = P.map((q) => PV.wxAt(q.pt, t + q.off)); if (W.every(Boolean)) L.push({ k, t, lv: Math.max(...W.map((w) => w.lv)), W }); } return L; },
    // couches à l'instant t, placées en mètres
    couches: (P, t, loc) => P.map((q) => { const c = couche(q.pt, PV.wxAt(q.pt, t)), e = loc(q.pt.p[0], q.pt.p[1]); return c && { ...c, x: e[0] * MIL, y: e[1] * MIL }; }).filter(Boolean),
    route: (S, P, h) => bilan(S, P.map((q, i) => ({ x: q.x, ...couche(q.pt, h.W[i]) }))),
  };
})();
