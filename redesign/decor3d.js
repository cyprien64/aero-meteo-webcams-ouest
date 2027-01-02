/* Décor commun des vues en 3D (redesign/survol.js et redesign/tdp.js) : ciel et soleil à l'heure du vol, brume, photo aérienne éclairée sur le relief, avion, bâtiments, arbres, piste peinte et poste de pilotage.
   Tout est en mètres (x vers l'est, y vers le nord, z en haut). WebGL sans bibliothèque. Le ciel est une illustration, sauf quand redesign/ciel3d.js y dessine la prévision (gris : ciel couvert ; bouche : horizon bouché ; cirrus : voile décoratif). */
(function () {
  const R = Math.PI / 180;
  // ---------- soleil : direction [est, nord, haut] ; formule courte, moins de 1° d'erreur
  function soleil(t, la, lo) {
    const d = +t / 864e5 - 10957.5, g = (357.529 + .98560028 * d) * R, l = (280.459 + .98564736 * d + 1.915 * Math.sin(g) + .02 * Math.sin(2 * g)) * R, e = 23.439 * R, dec = Math.asin(Math.sin(e) * Math.sin(l)), ra = Math.atan2(Math.cos(e) * Math.sin(l), Math.cos(l)), h = (280.4606 + 360.9856474 * d + lo) * R - ra, p = la * R;
    return [-Math.cos(dec) * Math.sin(h), Math.sin(dec) * Math.cos(p) - Math.cos(dec) * Math.cos(h) * Math.sin(p), Math.sin(dec) * Math.sin(p) + Math.cos(dec) * Math.cos(h) * Math.cos(p)];
  }
  console.assert((() => { const m = soleil(Date.UTC(2026, 5, 21, 12, 2), 43.4, 0), h = soleil(Date.UTC(2026, 11, 21, 12), 43.4, 0), s = soleil(Date.UTC(2026, 5, 21, 18), 43.4, 0); return Math.abs(Math.asin(m[2]) / R - 70) < 1 && Math.abs(Math.asin(h[2]) / R - 23.2) < 1 && m[1] < 0 && s[0] < -.8 && soleil(Date.UTC(2026, 5, 21), 43.4, 0)[2] < 0; })(), 'soleil : hauteur à midi, côté le soir');

  // ---------- formes : liste de triangles [x, y, z, nx, ny, nz, r, v, b]
  const norme = (v) => { const l = Math.hypot(...v) || 1; return v.map((x) => x / l); }, moins = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], croix = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const tri = (o, a, b, c, k) => { const n = norme(croix(moins(b, a), moins(c, a))); for (const p of [a, b, c]) o.push(...p, ...n, ...k); }, quad = (o, a, b, c, d, k) => { tri(o, a, b, c, k); tri(o, a, c, d, k); };
  // découpe d'un contour (sens quelconque, sans trou) en triangles
  function decoupe(P) {
    const aire = P.reduce((s, p, i) => { const q = P[(i + 1) % P.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0), V = P.map((_, i) => i), T = []; if (aire < 0) V.reverse();
    const cote = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]); let tours = 0;
    while (V.length > 2 && tours++ < 4000) {
      let ok = false; for (let i = 0; i < V.length; i++) { const a = V[(i + V.length - 1) % V.length], b = V[i], c = V[(i + 1) % V.length]; if (cote(P[a], P[b], P[c]) <= 1e-9 || V.some((k) => k !== a && k !== b && k !== c && cote(P[a], P[b], P[k]) >= 0 && cote(P[b], P[c], P[k]) >= 0 && cote(P[c], P[a], P[k]) >= 0)) continue; T.push([a, b, c]); V.splice(i, 1); ok = true; break; }
      if (!ok) { T.push([V[0], V[1], V[2]]); V.splice(1, 1); }
    }
    return T;
  }
  console.assert((() => { const L = [[0, 0], [4, 0], [4, 1], [1, 1], [1, 3], [0, 3]], r = [...L].reverse(), a = (T, P) => T.reduce((s, [i, j, k]) => s + Math.abs((P[j][0] - P[i][0]) * (P[k][1] - P[i][1]) - (P[j][1] - P[i][1]) * (P[k][0] - P[i][0])) / 2, 0); return Math.abs(a(decoupe(L), L) - 6) < 1e-9 && Math.abs(a(decoupe(r), r) - 6) < 1e-9; })(), 'découpe d\'un contour en L');

  /* avion léger à aile basse et train fixe, façon DR400 : aile coudée, verrière bulle, 7 m de long et 8,7 m d'envergure. x : droite, y : avant, z : haut */
  function avion() {
    const o = [], B = [.96, .97, .98], K = [.10, .28, .62], N = [.12, .13, .15], V = [.16, .24, .32];
    const fus = [[2.62, .16, .20, 0], [2.45, .42, .36, 0], [1.7, .54, .50, .02], [.7, .58, .58, .05], [-.6, .56, .56, .08], [-1.8, .40, .42, .14], [-3.2, .20, .26, .22], [-4.1, .05, .14, .26]], S = 14;   // [y, demi-largeur, demi-hauteur, z]
    const pt = ([y, a, h, z], i) => { const t = i / S * 2 * Math.PI, c = Math.cos(t), s = Math.sin(t); return [Math.sign(c) * Math.abs(c) ** .8 * a, y, z + Math.sign(s) * Math.abs(s) ** .8 * h]; };
    for (let k = 0; k + 1 < fus.length; k++) for (let i = 0; i < S; i++) { const h = Math.sin((i + .5) / S * 2 * Math.PI); quad(o, pt(fus[k], i), pt(fus[k], i + 1), pt(fus[k + 1], i + 1), pt(fus[k + 1], i), k > 0 && h > .05 && h < .5 ? K : B); }
    const nez = [0, 2.95, 0]; for (let i = 0; i < S; i++) tri(o, nez, pt(fus[0], i + 1), pt(fus[0], i), K);
    const bulle = [[1.15, .08, .02], [.75, .42, .42], [.1, .50, .60], [-.6, .46, .54], [-1.3, .26, .24], [-1.75, .05, .02]], bp = ([y, a, h], i) => { const t = i / 8 * Math.PI; return [Math.cos(t) * a, y, .46 + Math.sin(t) * h]; };
    for (let k = 0; k + 1 < bulle.length; k++) for (let i = 0; i < 8; i++) quad(o, bp(bulle[k], i), bp(bulle[k], i + 1), bp(bulle[k + 1], i + 1), bp(bulle[k + 1], i), V);
    const plan = (A, C, k) => {   // panneau d'aile entre deux profils [x, y du bord d'attaque, corde, épaisseur, z]
      const prof = ([x, y, c, e, z]) => [[x, y, z], [x, y - .28 * c, z + e], [x, y - c, z + .01], [x, y - .3 * c, z - e * .5]], a = prof(A), b = prof(C), g = C[0] > A[0]; for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; if (g) quad(o, a[i], b[i], b[j], a[j], k); else quad(o, a[j], b[j], b[i], a[i], k); }
      return [a, b];
    };
    for (const s of [1, -1]) {
      plan([.4 * s, .95, 1.75, .13, -.30], [2.55 * s, .95, 1.72, .12, -.26], B); const [, b] = plan([2.55 * s, .95, 1.72, .12, -.26], [4.36 * s, .55, .98, .06, .22], B); tri(o, b[0], b[1], b[2], K); tri(o, b[2], b[1], b[0], K); tri(o, b[0], b[2], b[3], K); tri(o, b[3], b[2], b[0], K);
      plan([.05 * s, -3.35, .85, .05, .26], [1.6 * s, -3.42, .72, .04, .26], B);
      for (const [x, y] of [[1.35 * s, .35]]) { const w = (t, d) => [x + d, y + Math.cos(t) * .30, -.92 + Math.sin(t) * .30]; for (let i = 0; i < 10; i++) { const t = i / 10 * 2 * Math.PI, u = (i + 1) / 10 * 2 * Math.PI; quad(o, w(t, -.1), w(u, -.1), w(u, .1), w(t, .1), i > 4 && i < 9 ? N : B); } quad(o, [x - .06, y + .12, -.3], [x + .06, y + .12, -.3], [x + .06, y, -.8], [x - .06, y, -.8], B); quad(o, [x + .06, y - .12, -.3], [x - .06, y - .12, -.3], [x - .06, y, -.8], [x + .06, y, -.8], B); }
    }
    { const y = 1.95, w = (t, d) => [d, y + Math.cos(t) * .27, -.95 + Math.sin(t) * .27]; for (let i = 0; i < 10; i++) { const t = i / 10 * 2 * Math.PI, u = (i + 1) / 10 * 2 * Math.PI; quad(o, w(t, -.09), w(u, -.09), w(u, .09), w(t, .09), i > 4 && i < 9 ? N : B); } quad(o, [-.05, y, -.4], [.05, y, -.4], [.05, y, -.8], [-.05, y, -.8], B); quad(o, [.05, y - .05, -.4], [-.05, y - .05, -.4], [-.05, y - .05, -.8], [.05, y - .05, -.8], B); }
    const der = [[0, -2.95, .42], [0, -3.75, 1.55], [0, -4.3, 1.55], [0, -4.25, .28]]; for (const e of [.05, -.05]) { const q = der.map(([, y, z]) => [e, y, z]); if (e > 0) quad(o, q[0], q[1], q[2], q[3], K); else quad(o, q[3], q[2], q[1], q[0], K); }
    return new Float32Array(o);
  }
  console.assert((() => { const m = avion(); let x = 0, y0 = 9, y1 = -9; for (let i = 0; i < m.length; i += 9) { x = Math.max(x, Math.abs(m[i])); y0 = Math.min(y0, m[i + 1]); y1 = Math.max(y1, m[i + 1]); } return m.length % 27 === 0 && !m.some(Number.isNaN) && Math.abs(x - 4.36) < .01 && Math.abs(y1 - y0 - 7.25) < .1; })(), 'avion : dimensions');

  // tirage régulier et répétable : le même arbre au même endroit à chaque ouverture
  const hasard = (n) => { let s = n >>> 0 || 1; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; };
  const dedans = (P, x, y) => { let r = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) if ((P[i][1] > y) !== (P[j][1] > y) && x < (P[j][0] - P[i][0]) * (y - P[i][1]) / (P[j][1] - P[i][1]) + P[i][0]) r = !r; return r; };
  /* arbres : Z = [{ tour: [[x, y]…], n: nature IGN }] ; libre(x, y) faux sur une piste ou un bâtiment. Plus serrés près du terrain */
  function arbres(Z, sol, libre, max = 7000) {
    const L = Z.map((z) => { const x = z.tour.map((p) => p[0]), y = z.tour.map((p) => p[1]), b = [Math.min(...x), Math.min(...y), Math.max(...x), Math.max(...y)], a = Math.abs(z.tour.reduce((s, p, i) => { const q = z.tour[(i + 1) % z.tour.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0) / 2), d = Math.max(300, Math.hypot((b[0] + b[2]) / 2, (b[1] + b[3]) / 2)); return { ...z, b, a, p: d < 2300 ? a / (d * d) : 0 }; }).filter((z) => z.p && !/lande|vigne|verger/i.test(z.n));
    const tot = L.reduce((s, z) => s + z.p, 0) || 1, o = [], h = hasard(7);
    for (const z of L) {
      const n = Math.min(Math.ceil(z.a / 45), Math.round(max * z.p / tot + h() * .9)), con = /conif/i.test(z.n);
      for (let k = 0, e = 0; k < n && e < n * 12; e++) { const x = z.b[0] + h() * (z.b[2] - z.b[0]), y = z.b[1] + h() * (z.b[3] - z.b[1]); if (!dedans(z.tour, x, y) || !libre(x, y)) continue; const s = sol(x, y); if (Number.isNaN(s)) continue; k++; arbre(o, x, y, s, (con ? 13 : /haie/i.test(z.n) ? 6 : 9) * (.7 + h() * .6), con, h); }
    }
    return new Float32Array(o);
  }
  function arbre(o, x, y, s, H, con, h) {
    const r = H * (con ? .22 : .42), t = h(), c = con ? [.16 + t * .06, .30 + t * .07, .18] : [.29 + t * .12, .41 + t * .10, .17 + t * .06], f = c.map((v) => v * .45), C = 6, a0 = h() * 6, zb = s + H * (con ? .12 : .18), zm = s + H * (con ? .2 : .55), P = (i) => { const a = a0 + i / C * 2 * Math.PI; return [Math.cos(a), Math.sin(a)]; };
    const zh = s + H * (con ? .55 : .85), rh = r * (con ? .62 : .66), cl = c.map((q) => q * 1.16), som = [x, y, s + H], v = (q, n, k) => o.push(...q, ...n, ...k);
    for (let i = 0; i < C; i++) { const a = P(i), b = P(i + 1), m = [x + a[0] * r, y + a[1] * r, zm], n = [x + b[0] * r, y + b[1] * r, zm], na = [a[0] * .92, a[1] * .92, .3], nb = [b[0] * .92, b[1] * .92, .3], ha = [a[0] * .6, a[1] * .6, .8], hb = [b[0] * .6, b[1] * .6, .8], e = [x + a[0] * rh, y + a[1] * rh, zh], d = [x + b[0] * rh, y + b[1] * rh, zh];   // normales arrondies : la couronne paraît ronde
      v(m, na, c); v(n, nb, c); v(d, hb, cl); v(m, na, c); v(d, hb, cl); v(e, ha, cl); v(e, ha, cl); v(d, hb, cl); v(som, [0, 0, 1], c.map((q) => q * 1.25)); const u = [x + a[0] * r * .55, y + a[1] * r * .55, zb], w = [x + b[0] * r * .55, y + b[1] * r * .55, zb]; v(u, [a[0], a[1], -.2], f); v(w, [b[0], b[1], -.2], f); v(n, nb, c); v(u, [a[0], a[1], -.2], f); v(n, nb, c); v(m, na, c); }
  }
  // bâtiments : L = [{ tour, h (m), u (usage) }] ; murs clairs, toit de tuile pour les maisons, gris pour les hangars
  function batiments(L, sol) {
    const o = [], g = hasard(11);
    for (const b of L) {
      const P = b.tour.slice(0, -1); if (P.length < 3) continue; const zs = P.map((p) => sol(...p)).filter((v) => !Number.isNaN(v)); if (!zs.length) continue; const s = Math.min(...zs) - .5, H = Math.max(...zs) + Math.max(2.5, b.h || 5), aire = P.reduce((q, p, i) => { const n = P[(i + 1) % P.length]; return q + p[0] * n[1] - n[0] * p[1]; }, 0) / 2, maison = Math.abs(aire) < 400 && !/indus|commer|agric|sport/i.test(b.u || ''), t = g() * .08;
      const mur = maison ? [.86 - t, .82 - t, .74 - t] : [.74 - t, .77 - t, .80 - t], toit = maison ? [.60 + t, .43 + t, .35] : [.62 - t, .65 - t, .68 - t], Q = aire < 0 ? [...P].reverse() : P;
      Q.forEach((p, i) => { const q = Q[(i + 1) % Q.length]; quad(o, [...p, s], [...q, s], [...q, H], [...p, H], mur); });
      if (maison && Q.length === 4) {   // toit à deux pentes sur les maisons rectangulaires
        const d = Math.hypot(Q[1][0] - Q[0][0], Q[1][1] - Q[0][1]) > Math.hypot(Q[2][0] - Q[1][0], Q[2][1] - Q[1][1]) ? 0 : 1, [a, c, e, f] = [0, 1, 2, 3].map((i) => Q[(i + d) % 4]), la = Math.hypot(e[0] - c[0], e[1] - c[1]), F = H + Math.min(3, la * .28), m = [(a[0] + f[0]) / 2, (a[1] + f[1]) / 2, F], n = [(c[0] + e[0]) / 2, (c[1] + e[1]) / 2, F]; quad(o, [...a, H], [...c, H], n, m, toit); quad(o, [...e, H], [...f, H], m, n, toit); tri(o, [...f, H], [...a, H], m, mur); tri(o, [...c, H], [...e, H], n, mur);
      } else for (const [i, j, k] of decoupe(Q)) tri(o, [...Q[i], H], [...Q[j], H], [...Q[k], H], toit);
    }
    return new Float32Array(o);
  }
  console.assert((() => { const c = [[0, 0], [10, 0], [10, 8], [0, 8], [0, 0]], b = batiments([{ tour: c, h: 5 }, { tour: c, h: 9, u: 'Industriel' }], () => 100), a = arbres([{ tour: [[0, 0], [100, 0], [100, 100], [0, 100]], n: 'Bois' }], () => 50, (x) => x < 50); let haut = 0, droite = 0; for (let i = 2; i < b.length; i += 9) haut = Math.max(haut, b[i]); for (let i = 0; i < a.length; i += 9) droite = Math.max(droite, a[i]); return haut === 109 && a.length > 9 * 30 * 50 && droite < 56 && b.length % 27 === 0; })(), 'bâtiments et arbres');

  // ---------- couleurs du ciel, partagées par tous les dessins : la brume se fond exactement dans l'horizon
  const AIR = `uniform vec3 S;uniform float vis;uniform float gris;
    vec3 air(vec3 d){float j=smoothstep(-.10,.14,S.z),c=smoothstep(.34,.02,abs(S.z-.02))*smoothstep(-.14,-.02,S.z);vec3 z=mix(vec3(.030,.052,.120),vec3(.20,.42,.76),j),h=mix(vec3(.085,.115,.200),vec3(.76,.85,.93),j);
      float s=max(dot(d,S),0.);h=mix(h,vec3(.98,.66,.42),c*(.35+.65*pow(s,3.)));z=mix(z,vec3(.34,.38,.58),c*.5);float q=mix(.11,.70,j);h=mix(h,vec3(q*1.02,q*1.05,q*1.08),gris);z=mix(z,vec3(q*.84,q*.88,q*.93),gris);return mix(h,z,pow(clamp(d.z,0.,1.),.55))+vec3(1.,.90,.72)*pow(s,10.)*.16*j*(1.-gris);}
    vec3 lum(vec3 n){float j=smoothstep(-.10,.14,S.z);vec3 so=mix(vec3(1.,.62,.36),vec3(1.,.96,.88),smoothstep(.02,.35,S.z))*smoothstep(-.04,.10,S.z);return so*max(dot(n,S),0.)*.86*(1.-.85*gris)+mix(vec3(.12,.15,.24),vec3(.42,.48,.56),j)*(.72+.28*n.z);}
    vec3 brume(vec3 c,vec3 v){float d=length(v);return mix(air(normalize(vec3(v.xy,abs(v.z)*.35))),c,exp(-pow(d/vis,1.35)));}`;
  const HP = '#ifdef GL_FRAGMENT_PRECISION_HIGH\nprecision highp float;\n#else\nprecision mediump float;\n#endif\n';
  const PROG = {
    ciel: ['attribute vec2 p;varying vec2 v;void main(){v=p;gl_Position=vec4(p,1.,1.);}', `${HP}varying vec2 v;uniform mat3 B;uniform vec2 F;uniform float cirrus;uniform float bouche;${AIR}
      float a(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}float b(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(a(i),a(i+vec2(1.,0.)),f.x),mix(a(i+vec2(0.,1.)),a(i+1.),f.x),f.y);}
      void main(){vec3 d=normalize(B*vec3(v*F,1.));vec3 c=air(d);float s=max(dot(d,S),0.);if(S.z>-.03)c+=(1.-gris)*vec3(1.,.93,.80)*(smoothstep(.99985,.99993,s)+pow(s,900.)*.55);
      if(d.z>.015){vec2 q=d.xy/d.z*1.5;float n=b(q)*.5+b(q*2.1+7.)*.27+b(q*4.3)*.15+b(q*8.7)*.08;float w=smoothstep(.54,.86,n)*smoothstep(.015,.16,d.z)*.62*cirrus;c=mix(c,mix(vec3(.13,.16,.24),vec3(1.,.99,.97),smoothstep(-.08,.16,S.z)),w);}
      if(S.z<-.05){vec2 q=floor(d.xy/(1.+max(d.z,0.))*210.);float e=a(q);c+=vec3(.8)*step(.9965,e)*smoothstep(.05,.3,d.z)*(1.-gris);}c=mix(c,air(normalize(vec3(d.xy,.02))),bouche);gl_FragColor=vec4(c,1.);}`],
    sol: ['attribute vec3 p;attribute vec3 q;uniform mat4 M;uniform vec3 O;varying vec3 w;varying vec3 n;varying vec3 v;void main(){w=p;n=q;v=p-O;gl_Position=M*vec4(p,1.);}', `${HP}varying vec3 w;varying vec3 n;varying vec3 v;uniform sampler2D T0;uniform sampler2D T1;uniform sampler2D T2;uniform sampler2D T3;uniform vec4 C0;uniform vec4 C1;uniform vec4 C2;uniform vec4 C3;uniform vec4 ok;uniform float fondu;uniform float vol;uniform float bande;uniform float teinte;uniform vec3 pres;uniform float base;${AIR}
      float a(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}float b(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(a(i),a(i+vec2(1.,0.)),f.x),mix(a(i+vec2(0.,1.)),a(i+1.),f.x),f.y);}
      vec3 r(float x,float s){vec3 a=vec3(.34,.45,.22),b=vec3(.46,.50,.28),c=vec3(.27,.36,.19),e=vec3(.50,.47,.42),f=vec3(.94,.96,.99);vec3 k=x<250.?mix(a,b,clamp(x/250.,0.,1.)):x<900.?mix(b,c,(x-250.)/650.):x<1700.?mix(c,e,(x-900.)/800.):mix(e,f,clamp((x-1900.)/500.,0.,1.));return mix(vec3(.45,.43,.40),k,smoothstep(.55,.80,s));}
      float bord(vec2 u){vec2 m=min(u,1.-u);return mix(1.,smoothstep(0.,.05,min(m.x,m.y)),fondu);}
      vec4 t(sampler2D T,vec4 C,float k){vec2 u=(w.xy-C.xy)*C.zw;return vec4(texture2D(T,u).rgb,k*bord(u));}
      void main(){vec3 N=normalize(n);float d=length(v);vec3 c=w.z<.5?vec3(.13,.27,.38):r(w.z-base,N.z);vec4 q=t(T3,C3,ok.w);float ph=q.a;vec3 f=q.rgb;if(fondu>0.)f=mix(vec3(dot(f,vec3(.3,.59,.11))),f,.72)*1.18;q=t(T2,C2,ok.z);f=mix(f,q.rgb,q.a);ph=max(ph,q.a);q=t(T1,C1,ok.y);if(fondu<.5)q.rgb=mix(vec3(dot(q.rgb,vec3(.3,.59,.11))),q.rgb,.72)*1.18;f=mix(f,q.rgb,q.a);ph=max(ph,q.a);q=t(T0,C0,ok.x);f=mix(f,q.rgb,q.a);ph=max(ph,q.a);
      if(w.z<1.)ph*=1.-smoothstep(.93,.97,min(f.r,min(f.g,f.b)));float g=dot(f,vec3(.3,.59,.11));f=mix(vec3(g),f,1.12);f=pow(f,vec3(.86))*1.05;c=mix(c,f,ph);if(d<900.)c*=1.+(b(w.xy*.45)*.6+b(w.xy*2.3)*.4-.5)*.26*(1.-d/900.);
      vec3 plat=lum(vec3(0.,0.,1.));vec3 l=lum(N);c*=mix(l*1.12,l/max(plat,vec3(.02))*(.35+.65*smoothstep(-.08,.22,S.z)),ph*.75);
      float te=teinte*(1.-smoothstep(pres.z*.75,pres.z,distance(w.xy,pres.xy)));if(te>0.&&w.z>vol-bande)c=mix(c,mix(vec3(.98,.58,.12),vec3(.88,.14,.09),smoothstep(-8.,8.,w.z-vol)),te*.32*smoothstep(0.,bande*.12,w.z-vol+bande));gl_FragColor=vec4(brume(c,v),1.);}`],
    objet: ['attribute vec3 p;attribute vec3 q;attribute vec3 k;uniform mat4 M;uniform mat4 N;uniform vec3 O;varying vec3 n;varying vec3 v;varying vec3 c;void main(){vec4 w=N*vec4(p,1.);n=mat3(N[0].xyz,N[1].xyz,N[2].xyz)*q;v=w.xyz-O;c=k;gl_Position=M*w;}', `${HP}varying vec3 n;varying vec3 v;varying vec3 c;uniform float poli;uniform float ombre;${AIR}
      void main(){if(ombre>0.){gl_FragColor=vec4(.02,.03,.06,ombre);return;}vec3 N=normalize(n),e=normalize(-v);vec3 l=c*lum(N)*1.12;if(poli>0.){vec3 h=reflect(-S,N);l+=vec3(1.,.95,.85)*pow(max(dot(h,e),0.),28.)*poli*smoothstep(-.02,.1,S.z);float f=pow(1.-max(dot(N,e),0.),3.);l=mix(l,air(reflect(-e,N)),f*.45*poli);}gl_FragColor=vec4(brume(l,v),1.);}`],
    peint: ['attribute vec3 p;attribute vec2 t;uniform mat4 M;uniform vec3 O;varying vec2 u;varying vec3 v;void main(){u=t;v=p-O;gl_Position=M*vec4(p,1.);}', `${HP}varying vec2 u;varying vec3 v;uniform sampler2D T0;${AIR}
      void main(){vec4 c=texture2D(T0,u);gl_FragColor=vec4(brume(c.rgb*lum(vec3(0.,0.,1.))*1.05,v),c.a);}`],
    ruban: ['attribute vec3 p;attribute vec2 n;attribute vec2 t;uniform mat4 M;uniform vec3 O;uniform float larg;varying vec2 u;varying vec3 v;void main(){vec3 w=p+vec3(n*t.x*larg,0.);u=t;v=w-O;gl_Position=M*vec4(w,1.);}', `${HP}varying vec2 u;varying vec3 v;uniform vec3 col;uniform float X;uniform float pas;uniform float fort;${AIR}
      void main(){float b=1.-smoothstep(.72,1.,abs(u.x)),q=fract(u.y/pas+abs(u.x)*.22);float f=smoothstep(0.,.05,q)*(1.-smoothstep(.16,.21,q));vec3 c=mix(col,vec3(1.),f*.75+.25*(1.-abs(u.x)));float a=b*fort*(u.y<X?.38:.94);gl_FragColor=vec4(brume(c,v*.5),a);}`],
    voile: ['attribute vec3 p;attribute float t;uniform mat4 M;varying float a;varying vec3 w;void main(){a=t;w=p;gl_Position=M*vec4(p,1.);}', 'precision mediump float;varying float a;varying vec3 w;uniform vec4 c;uniform float raye;void main(){float r=raye>0.?.45+.55*step(.5,fract((w.x+w.y+w.z*1.4)/raye)):1.;gl_FragColor=vec4(c.rgb,c.a*a*r);}'],
  };

  /* pinceau d'une vue. sun : direction du soleil. Chaque dessin remet lui-même ses attributs : l'ordre est libre */
  function pinceau(gl) {
    const G = window.AWW_3d, P = {}, vide = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, vide); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 0]));
    for (const k in PROG) { const p = G.programme(gl, ...PROG[k]), U = {}, A = {}; for (let i = 0, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i < n; i++) { const u = gl.getActiveUniform(p, i).name; U[u] = gl.getUniformLocation(p, u); } for (let i = 0, n = gl.getProgramParameter(p, gl.ACTIVE_ATTRIBUTES); i < n; i++) { const u = gl.getActiveAttrib(p, i).name; A[u] = gl.getAttribLocation(p, u); } P[k] = { p, U, A }; }
    const plein = G.tampon(gl, new Float32Array([-1, -1, 3, -1, -1, 3])), ID = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]); let vue = null, actifs = [], bouge = null;
    const prend = (k) => { const q = P[k]; gl.useProgram(q.p); actifs.forEach((a) => gl.disableVertexAttribArray(a)); actifs = Object.values(q.A); actifs.forEach((a) => gl.enableVertexAttribArray(a)); const { U } = q; if (U.S) gl.uniform3fv(U.S, vue.sun); if (U.vis) gl.uniform1f(U.vis, vue.vis); if (U.gris) gl.uniform1f(U.gris, vue.gris || 0); if (U.M) gl.uniformMatrix4fv(U.M, false, vue.M); if (U.O) gl.uniform3fv(U.O, vue.o); return q; };
    const lie = (a, b, n, pas = 0, de = 0) => { gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.vertexAttribPointer(a, n, gl.FLOAT, false, pas * 4, de * 4); };
    const W = {
      // V : { o : œil, c : visé, roulis (°), fov (°), pres, loin, vis, sun, W, H } ; rend la matrice de projection
      debut(V) {
        const asp = V.W / V.H, cr = Math.cos(V.roulis * R), sr = Math.sin(V.roulis * R), rot = new Float32Array([cr, sr, 0, 0, -sr, cr, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]), v = G.mul(rot, G.regarde(V.o, V.c)); vue = { ...V, M: G.mul(G.persp(V.fov * R, asp, V.pres, V.loin), v) };
        gl.viewport(0, 0, V.W, V.H); gl.clearColor(.5, .6, .7, 1); gl.depthMask(true); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT | gl.STENCIL_BUFFER_BIT); gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST);
        const q = prend('ciel'), t = Math.tan(V.fov * R / 2); gl.uniformMatrix3fv(q.U.B, false, new Float32Array([v[0], v[4], v[8], v[1], v[5], v[9], -v[2], -v[6], -v[10]])); gl.uniform2f(q.U.F, t * asp, t); gl.uniform1f(q.U.cirrus, vue.cirrus ?? 1); gl.uniform1f(q.U.bouche, vue.bouche || 0); lie(q.A.p, plein, 2); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.enable(gl.DEPTH_TEST); return vue.M;
      },
      // L : [{ p, q, i, n, tex: [{ t, c: [x0, y0, 1/largeur, 1/hauteur] }] }] ; vol : altitude (m) au-dessus de laquelle le relief est rouge, orange sur `bande` m en dessous ; 1e9 : sans couleur ; pres : [x, y, rayon] où colorer
      sol(L, { vol = 1e9, bande = 305, teinte = 1, pres = [0, 0, 1e9], base = 0, fondu = 1 } = {}) {
        const q = prend('sol'), { U } = q; gl.uniform1f(U.vol, vol); gl.uniform1f(U.bande, bande); gl.uniform1f(U.teinte, teinte); gl.uniform3fv(U.pres, pres); gl.uniform1f(U.base, base); gl.uniform1f(U.fondu, fondu); gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1.5, 2);
        for (const m of L) { const ok = [0, 0, 0, 0]; for (let k = 0; k < 4; k++) { const x = m.tex && m.tex[k]; gl.activeTexture(gl.TEXTURE0 + k); gl.bindTexture(gl.TEXTURE_2D, x ? x.t : vide); gl.uniform1i(U[`T${k}`], k); gl.uniform4fv(U[`C${k}`], x ? x.c : [0, 0, 1, 1]); ok[k] = x ? 1 : 0; } gl.uniform4fv(U.ok, ok); lie(q.A.p, m.p, 3); lie(q.A.q, m.q, 3); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, m.i); gl.drawElements(gl.TRIANGLES, m.n, gl.UNSIGNED_SHORT, 0); }
        gl.activeTexture(gl.TEXTURE0); gl.disable(gl.POLYGON_OFFSET_FILL);
      },
      forme: (d) => (d.length ? { b: G.tampon(gl, d), n: d.length / 9 } : null),
      objet(f, N = ID, { poli = 0, ombre = 0 } = {}) { if (!f) return; const q = prend('objet'); gl.uniformMatrix4fv(q.U.N, false, N); gl.uniform1f(q.U.poli, poli); gl.uniform1f(q.U.ombre, ombre); lie(q.A.p, f.b, 3, 9, 0); lie(q.A.q, f.b, 3, 9, 3); lie(q.A.k, f.b, 3, 9, 6); gl.drawArrays(gl.TRIANGLES, 0, f.n); },
      // ombre portée au sol (altitude z), suivant le soleil ; le pochoir évite de noircir deux fois
      ombre(f, N, z) {
        const s = vue.sun; if (s[2] < .06 || !f) return; const k = Math.min(6, 1 / s[2]), A = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, -s[0] * k, -s[1] * k, 0, 0, s[0] * k * z, s[1] * k * z, z, 1]);
        gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false); gl.enable(gl.STENCIL_TEST); gl.stencilFunc(gl.EQUAL, 0, 255); gl.stencilOp(gl.KEEP, gl.KEEP, gl.INCR); gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(-4, -8); W.objet(f, G.mul(A, N), { ombre: .42 }); gl.disable(gl.POLYGON_OFFSET_FILL); gl.disable(gl.STENCIL_TEST); gl.depthMask(true); gl.disable(gl.BLEND);
      },
      peint(f) { const q = prend('peint'); gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(-2, -6); gl.bindTexture(gl.TEXTURE_2D, f.t); gl.uniform1i(q.U.T0, 0); lie(q.A.p, f.b, 3, 5, 0); lie(q.A.t, f.b, 2, 5, 3); gl.drawArrays(gl.TRIANGLE_STRIP, 0, f.n); gl.disable(gl.POLYGON_OFFSET_FILL); gl.disable(gl.BLEND); },
      // tracé : P = [{ x, y, a, cap, d }]
      tracer(P) { const o = []; for (const p of P) { const n = [Math.cos(p.cap * R), -Math.sin(p.cap * R)]; for (const s of [-1, 1]) o.push(p.x, p.y, p.a, ...n, s, p.d); } return { b: G.tampon(gl, new Float32Array(o)), n: o.length / 7 }; },
      ruban(f, { larg = 4, col = [.93, .16, .62], X = -1, pas = 90, fort = 1, de = 0, fin = f.n } = {}) { const q = prend('ruban'); gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false); gl.uniform1f(q.U.larg, larg); gl.uniform3fv(q.U.col, col); gl.uniform1f(q.U.X, X); gl.uniform1f(q.U.pas, pas); gl.uniform1f(q.U.fort, fort); lie(q.A.p, f.b, 3, 7, 0); lie(q.A.n, f.b, 2, 7, 3); lie(q.A.t, f.b, 2, 7, 5); if (fin - de > 2) gl.drawArrays(gl.TRIANGLE_STRIP, de, fin - de); gl.depthMask(true); gl.disable(gl.BLEND); },
      // rideaux, contours et repères : sommets [x, y, z, transparence]
      voile: (d) => ({ b: G.tampon(gl, new Float32Array(d)), n: d.length / 4 }),
      mouvant(d, mode, c) { bouge = bouge || gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, bouge); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(d), gl.DYNAMIC_DRAW); W.teinte({ b: bouge, n: d.length / 4 }, mode, c); },
      teinte(f, mode, c, raye = 0) { if (!f || !f.n) return; const q = prend('voile'); gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false); gl.uniform4fv(q.U.c, c); gl.uniform1f(q.U.raye, raye); lie(q.A.p, f.b, 3, 4, 0); lie(q.A.t, f.b, 1, 4, 3); gl.drawArrays(mode, 0, f.n); gl.depthMask(true); gl.disable(gl.BLEND); },
      texture(c, repli) { const t = gl.createTexture(), an = gl.getExtension('EXT_texture_filter_anisotropic'); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, t); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); const k = repli ? gl.RGBA : gl.RGB; gl.texImage2D(gl.TEXTURE_2D, 0, k, k, gl.UNSIGNED_BYTE, c); gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); ['WRAP_S', 'WRAP_T'].forEach((q) => gl.texParameteri(gl.TEXTURE_2D, gl[`TEXTURE_${q}`], gl.CLAMP_TO_EDGE)); if (an) gl.texParameterf(gl.TEXTURE_2D, an.TEXTURE_MAX_ANISOTROPY_EXT, 8); return t; },
      // position de l'avion : cap, roulis (droite : +), assiette, taille
      pose(x, y, z, cap, roulis, ass = 0, k = 1) { const c = Math.cos(cap * R), s = Math.sin(cap * R), r = roulis * R, a = ass * R, F = [s * Math.cos(a), c * Math.cos(a), Math.sin(a)], D0 = [c, -s, 0], U0 = [-s * Math.sin(a), -c * Math.sin(a), Math.cos(a)], D = D0.map((v, i) => v * Math.cos(r) - U0[i] * Math.sin(r)), U = U0.map((v, i) => v * Math.cos(r) + D0[i] * Math.sin(r)); return new Float32Array([...D.map((v) => v * k), 0, ...F.map((v) => v * k), 0, ...U.map((v) => v * k), 0, x, y, z, 1]); },
      vue: () => vue,
    };
    W.avion = W.forme(avion()); const disque = [0, 2.86, 0, .32]; for (let i = 0; i <= 28; i++) { const t = i / 28 * 2 * Math.PI; disque.push(Math.cos(t) * .92, 2.86, Math.sin(t) * .92, .10); }
    // avion posé à N (matrice de pose) ; tourne : hélice en marche ; solz : altitude du sol pour l'ombre
    W.vole = (N, { tourne = true, solz = NaN } = {}) => { if (!Number.isNaN(solz)) W.ombre(W.avion, N, solz + .4); W.objet(W.avion, N, { poli: 1 }); if (!tourne) return; const d = []; for (let i = 0; i < disque.length; i += 4) { const [a, b, c] = disque.slice(i, i + 3); d.push(N[0] * a + N[4] * b + N[8] * c + N[12], N[1] * a + N[5] * b + N[9] * c + N[13], N[2] * a + N[6] * b + N[10] * c + N[14], disque[i + 3]); } W.mouvant(d, gl.TRIANGLE_FAN, [.9, .92, .95, 1]); };
    return W;
  }

  /* piste peinte : bande drapée sur le relief. s : { t, e, l, w, nom, herbe, d0, d1 : seuils décalés à chaque bout (m), nom2 } ; largeur dessinée : celle publiée */
  function piste(W, s, sol, TAMP) {
    const c = document.createElement('canvas'), pxm = Math.min(4, 4096 / s.l), L = Math.round(s.l * pxm), w = Math.max(32, Math.round(s.w * pxm)); c.width = 256; c.height = Math.min(4096, 2 ** Math.round(Math.log2(L))); const g = c.getContext('2d'), kx = 256 / s.w, ky = c.height / s.l, h = hasard(3);
    g.scale(kx, ky);   // en mètres : x en travers, y depuis le bout e (haut de l'image) vers t
    if (s.herbe) { g.clearRect(0, 0, s.w, s.l); g.fillStyle = 'rgba(116,152,78,.55)'; g.fillRect(0, 0, s.w, s.l); for (let y = 0; y < s.l; y += 24) { g.fillStyle = `rgba(150,184,100,${.10 + h() * .16})`; g.fillRect(0, y, s.w, 12); } g.fillStyle = 'rgba(255,255,255,.95)'; for (let y = 0; y < s.l; y += 60) for (const x of [0, s.w - 1.2]) g.fillRect(x, y, 1.2, 7); }
    else {
      g.fillStyle = '#4d5055'; g.fillRect(0, 0, s.w, s.l); for (let i = 0; i < 900; i++) { const v = 60 + h() * 45; g.fillStyle = `rgba(${v},${v},${v + 4},.20)`; g.fillRect(h() * s.w, h() * s.l, 1 + h() * s.w * .3, 6 + h() * 40); }
      g.fillStyle = 'rgba(24,24,26,.30)'; for (const [d, k] of [[s.d1, 1], [s.d0, -1]]) for (let i = 0; i < 26; i++) { const y = d + 90 + h() * 260; g.fillRect(s.w * (.34 + h() * .3), k > 0 ? y : s.l - y - 30, .5, 20 + h() * 40); }
      g.fillStyle = '#f2f3f1'; for (const x of [.3, s.w - .9]) g.fillRect(x, 0, .6, s.l);
      for (let y = s.d1 + 62; y < s.l - s.d0 - 62; y += 50) g.fillRect(s.w / 2 - .25, y, .5, 30);
      for (const [d, nom, sens] of [[s.d1, s.nom2, 1], [s.d0, s.nom, -1]]) { g.save(); if (sens > 0) { g.translate(s.w, 0); g.scale(-1, 1); g.translate(0, d); g.scale(1, 1); } else { g.translate(0, s.l - d); g.scale(1, -1); }   // ici y part du seuil vers la piste
        const n = s.w >= 45 ? 12 : s.w >= 30 ? 8 : s.w >= 23 ? 6 : 4, e = s.w / (n + 1.5); for (let i = 0; i < n; i++) g.fillRect(e * (i + .75) + (i >= n / 2 ? e * .4 : 0) - e * .2, 6, e * .55, Math.min(30, s.l * .05)); if (d > 30) { g.fillRect(0, 0, s.w, 1.8); for (let y = -30; y > -d + 12; y -= 60) { g.beginPath(); g.moveTo(s.w / 2, y + 14); g.lineTo(s.w / 2 - 2.4, y); g.lineTo(s.w / 2 + 2.4, y); g.fill(); g.fillRect(s.w / 2 - .4, y - 18, .8, 18); } }
        g.translate(s.w / 2, /[LRC]$/.test(nom || '') ? 66 : 51); g.scale(1, -1); g.font = `700 ${s.w >= 20 ? 14 : 9}px Arial, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(String(nom || '').slice(0, 2), 0, 0); if (/[LRC]$/.test(nom || '')) g.fillText(nom.slice(-1), 0, 15); g.restore(); }
    }
    const u = [(s.e[0] - s.t[0]) / s.l, (s.e[1] - s.t[1]) / s.l], o = [], N = 48; for (let i = 0; i <= N; i++) { const p = [s.t[0] + u[0] * s.l * i / N, s.t[1] + u[1] * s.l * i / N]; for (const k of [-1, 1]) { const q = [p[0] + u[1] * s.w / 2 * k, p[1] - u[0] * s.w / 2 * k]; o.push(q[0], q[1], sol(...p) + .35, (k + 1) / 2, i / N); } }
    const t = W.texture(c, true); c.width = 0; return { t, b: TAMP(new Float32Array(o)), n: o.length / 5 };
  }

  // photo aérienne de l'IGN : tuile z/x/y dessinée dans g à (px, py), côté k. Absente : le morceau de l'étage au-dessus, moins fin, plutôt qu'un trou
  async function tuile(g, z, x, y, px, py, k) {
    for (let e = 0; e < 4; e++) {
      const n = 2 ** e, r = await fetch(`https://data.geopf.fr/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=ORTHOIMAGERY.ORTHOPHOTOS&STYLE=normal&TILEMATRIXSET=PM&FORMAT=image/jpeg&TILEMATRIX=${z - e}&TILEROW=${Math.floor(y / n)}&TILECOL=${Math.floor(x / n)}`); if (!r.ok) continue;
      const im = await createImageBitmap(await r.blob()), s = im.width / n; g.drawImage(im, (x % n) * s, (y % n) * s, s, s, px, py, k, k); return;
    }
    throw new Error('photo absente');
  }

  // ---------- poste de pilotage : verrière et quatre instruments, dessinés par-dessus la vue
  function poste(z) {
    const cad = (cx, id, corps) => `<g transform="translate(${cx} 118)"><circle r="54" class="d-lun"/><circle r="49" class="d-fond"/>${corps}<circle r="49" class="d-verre"/></g>`, grad = (n, grand, r = 46) => Array.from({ length: n }, (_, i) => `<path d="M0 -${r}V-${r - (i % grand ? 4 : 8)}" transform="rotate(${i * 360 / n})"/>`).join(''), chif = (L, r = 31) => L.map(([a, t]) => `<text x="${(Math.sin(a * R) * r).toFixed(1)}" y="${(-Math.cos(a * R) * r + 4).toFixed(1)}">${t}</text>`).join('');
    z.innerHTML = `<svg viewBox="0 0 560 190" preserveAspectRatio="xMidYMax meet" aria-hidden="true"><path class="d-cap" d="M-900 190V74C-500 60 -120 58 40 52Q280 26 520 52C680 58 1060 60 1460 74V190Z"/><path class="d-bord" d="M-900 74C-500 60 -120 58 40 52Q280 26 520 52C680 58 1060 60 1460 74"/>
      ${cad(100, 'h', `<g data-i="h"><g data-i="t"><rect x="-70" y="-140" width="140" height="140" fill="#3f8fd6"/><rect x="-70" y="0" width="140" height="140" fill="#8a5a33"/><path d="M-70 0H70" class="d-b"/><path d="M-14 -12H14M-20 -24H20M-14 12H14M-20 24H20" class="d-f"/></g></g><path d="M-30 0H-12L0 7L12 0H30" class="d-o"/>`)}
      ${cad(220, 'a', `<g class="d-g">${grad(50, 5)}</g>${chif([0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => [n * 36, n]))}<path data-i="m" d="M-3.4 6L0 -24L3.4 6Z" class="d-a"/><path data-i="c" d="M-1.6 9L0 -43L1.6 9Z" class="d-a"/>`)}
      ${cad(340, 'c', `<g data-i="r"><g class="d-g">${grad(72, 6)}</g>${chif([[0, 'N'], [90, 'E'], [180, 'S'], [270, 'O'], [30, 3], [60, 6], [120, 12], [150, 15], [210, 21], [240, 24], [300, 30], [330, 33]], 32)}</g><path d="M0 -20V16M-13 -2H13M-6 13H6" class="d-o"/><path d="M0 -49L-5 -40H5Z" class="d-t"/>`)}
      ${cad(460, 'v', `<g class="d-g">${Array.from({ length: 13 }, (_, i) => `<path d="M0 -46V-${i % 3 ? 42 : 38}" transform="rotate(${-90 + (i - 6) * 26})"/>`).join('')}</g>${chif([[-90, 0], [-12, 5], [-168, 5]], 30)}<path data-i="z" d="M-2 9L0 -42L2 9Z" class="d-a"/>`)}</svg>`;
    const I = {}; z.querySelectorAll('[data-i]').forEach((x) => { I[x.dataset.i] = x; });
    return (q) => {   // alt (ft), cap et roulis (°), ass : assiette (°), vz (ft/min)
      I.h.setAttribute('transform', `rotate(${(-q.roulis).toFixed(1)})`); I.t.setAttribute('transform', `translate(0 ${(q.ass * 2.2).toFixed(1)})`); I.c.setAttribute('transform', `rotate(${(q.alt % 1000 * .36).toFixed(1)})`); I.m.setAttribute('transform', `rotate(${(q.alt % 10000 * .036).toFixed(1)})`); I.r.setAttribute('transform', `rotate(${(-q.cap).toFixed(1)})`); I.z.setAttribute('transform', `rotate(${(-90 + Math.max(-1100, Math.min(1100, q.vz)) / 500 * 78).toFixed(1)})`);
    };
  }

  window.AWW_decor3d = { AIR, soleil, pinceau, tuile, piste, poste, arbres, batiments, dedans };
})();
