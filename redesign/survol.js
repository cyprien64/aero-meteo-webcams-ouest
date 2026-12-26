/* Survoler la route : le relief réel (tuiles d'altitude Terrarium, comme redesign/relief.js), la route à l'altitude prévue, les points et les espaces traversés, en 3D (WebGL, sans bibliothèque).
   Image pour se repérer avant le vol. Un morceau de relief manquant reste vide et il est dit : jamais un sol plat qui ferait croire à un terrain dégagé. */
(function () {
  const A = window.AWW, PV = A && A.prep; if (!PV) return;
  const { esc } = A, R = Math.PI / 180, FT = 1 / 6076.12, M_FT = 3.28084, CASE = 4, N = 256 / CASE, TAUX = 500;   // CASE : pixels d'altitude par maille ; la plus haute altitude de la maille est gardée, un sommet n'est jamais raboté
  const URL_T = 'https://elevation-tiles-prod.s3.amazonaws.com/terrarium/{z}/{x}/{y}.png', TUILES = 42;

  // ---------- fonctions pures : tuiles, altitude, plan local, hauteur prévue
  const tx = (lo, z) => (lo + 180) / 360 * 2 ** z, ty = (la, z) => (1 - Math.asinh(Math.tan(la * R)) / Math.PI) / 2 * 2 ** z, lon = (x, z) => x / 2 ** z * 360 - 180, lat = (y, z) => Math.atan(Math.sinh(Math.PI * (1 - 2 * y / 2 ** z))) / R;
  const alt = (r, g, b) => r * 256 + g + b / 256 - 32768;   // mètres
  // tuiles à moins de `nm` NM de la route, au zoom le plus fin qui tient dans la limite
  function tuiles(pts, nm = 7, max = TUILES) {
    for (let z = 11; z >= 6; z--) {
      const S = new Map(); for (const [la, lo] of pts) { const dy = nm / 60, dx = dy / Math.cos(la * R); for (let x = Math.floor(tx(lo - dx, z)); x <= Math.floor(tx(lo + dx, z)); x++) for (let y = Math.floor(ty(la + dy, z)); y <= Math.floor(ty(la - dy, z)); y++) S.set(`${x}/${y}`, [x, y]); }
      if (S.size <= max || z === 6) return { z, T: [...S.values()] };
    }
    return null;
  }
  const plan = (la0, lo0) => { const c = Math.cos(la0 * R); return (la, lo) => [(lo - lo0) * 60 * c, (la - la0) * 60]; };   // NM vers l'est et le nord
  // altitude prévue à x NM du départ : montée et descente à 500 ft/min, 1 000 ft au-dessus du terrain en arrivant
  const hauteur = (x, tot, gs, ft, e0, e1) => { const p = TAUX * 60 / Math.max(60, gs); return Math.max(x < .3 ? e0 : 0, x > tot - .3 ? e1 : 0, Math.min(ft, e0 + x * p, e1 + 1000 + Math.max(0, tot - 1 - x) * p)); };
  console.assert(alt(128, 200, 0) === 200 && Math.abs(lat(ty(43.38, 10), 10) - 43.38) < 1e-9 && Math.abs(lon(tx(-.42, 10), 10) + .42) < 1e-9 && tuiles([[43.38, -.42]]).z === 11 && tuiles([[43.38, -.42], [48.7, 2.4]]).T.length <= TUILES && tuiles(Array.from({ length: 200 }, (_, i) => [43 + i * .03, -1 + i * .02])).T.length <= TUILES
    && Math.abs(plan(43, 0)(44, 0)[1] - 60) < 1e-9 && hauteur(0, 50, 100, 2500, 600, 200) === 600 && hauteur(25, 50, 100, 2500, 600, 200) === 2500 && hauteur(50, 50, 100, 2500, 600, 200) === 1200 && Math.abs(hauteur(3, 50, 100, 2500, 600, 200) - 1500) < 1e-6, 'survol : tuiles, altitudes, plan local, hauteur prévue');

  // ---------- matrices 4 × 4 (colonnes, comme WebGL)
  const mul = (a, b) => { const o = new Float32Array(16); for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + j] * b[i * 4 + k]; o[i * 4 + j] = s; } return o; };
  const persp = (fov, asp, n, f) => { const t = 1 / Math.tan(fov / 2); return new Float32Array([t / asp, 0, 0, 0, 0, t, 0, 0, 0, 0, (f + n) / (n - f), -1, 0, 0, 2 * f * n / (n - f), 0]); };
  const norme = (v) => { const l = Math.hypot(...v) || 1; return v.map((x) => x / l); }, croix = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], scal = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const regarde = (o, c) => { const f = norme([c[0] - o[0], c[1] - o[1], c[2] - o[2]]), s = norme(croix(f, [0, 0, 1])), u = croix(s, f); return new Float32Array([s[0], u[0], -f[0], 0, s[1], u[1], -f[1], 0, s[2], u[2], -f[2], 0, -scal(s, o), -scal(u, o), scal(f, o), 1]); };
  const projette = (M, p) => { const w = M[3] * p[0] + M[7] * p[1] + M[11] * p[2] + M[15]; return w <= 0 ? null : [(M[0] * p[0] + M[4] * p[1] + M[8] * p[2] + M[12]) / w, (M[1] * p[0] + M[5] * p[1] + M[9] * p[2] + M[13]) / w, w]; };
  console.assert((() => { const M = mul(persp(1, 1, .1, 100), regarde([0, -10, 0], [0, 0, 0])), c = projette(M, [0, 0, 0]), d = projette(M, [1, 0, 0]), h = projette(M, [0, 0, 1]); return Math.abs(c[0]) < 1e-6 && Math.abs(c[1]) < 1e-6 && d[0] > 0 && h[1] > 0 && projette(M, [0, -20, 0]) === null; })(), 'survol : la droite est à droite, le haut en haut, rien derrière');

  // ---------- relief : une maille par tuile, sommet = plus haute altitude de sa case
  async function lisTuile(z, x, y) {
    const r = await fetch(URL_T.replace('{z}', z).replace('{x}', x).replace('{y}', y)); if (!r.ok) throw new Error(`altitude ${r.status}`);
    const im = await createImageBitmap(await r.blob()), c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(im, 0, 0, 256, 256); const d = g.getImageData(0, 0, 256, 256).data, H = new Float32Array(N * N).fill(-1e4);
    for (let i = 0, j = 0; i < d.length; i += 4, j++) { const k = (j >> 8 >> 2) * N + ((j & 255) >> 2), v = alt(d[i], d[i + 1], d[i + 2]); if (v > H[k]) H[k] = v; }
    return H;
  }
  // assemble : hauteur au centre des cases, reliée aux tuiles voisines ; pas de triangle là où une tuile manque
  function maille(G, z, T, loc) {
    const h = (X, Y) => { const x = Math.floor(X / N), y = Math.floor(Y / N), H = G.get(`${x}/${y}`); return H ? H[(Y - y * N) * N + X - x * N] : null; }, out = [];
    for (const [x, y] of T) {
      if (!G.get(`${x}/${y}`)) continue; const P = new Float32Array((N + 1) * (N + 1) * 3), Q = new Float32Array((N + 1) * (N + 1) * 3), I = [], ok = new Uint8Array((N + 1) * (N + 1));
      for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) {
        const X = x * N + i, Y = y * N + j, v = h(X, Y), k = (j * (N + 1) + i) * 3; if (v == null) continue; ok[k / 3] = 1; const p = loc(lat((Y + .5) / N, z), lon((X + .5) / N, z)); P[k] = p[0]; P[k + 1] = p[1]; P[k + 2] = Math.max(0, v) * M_FT;
        const e = h(X + 1, Y) ?? v, o = h(X - 1, Y) ?? v, n = h(X, Y - 1) ?? v, s = h(X, Y + 1) ?? v, pas = 360 / 2 ** z / N * 60 * Math.cos(lat((Y + .5) / N, z) * R) * 1852; const q = norme([(o - e) / (2 * pas) * 2, (s - n) / (2 * pas) * 2, 1]); Q[k] = q[0]; Q[k + 1] = q[1]; Q[k + 2] = q[2];
      }
      for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const a = j * (N + 1) + i, b = a + 1, c = a + N + 1, d = c + 1; if (ok[a] && ok[b] && ok[c] && ok[d]) I.push(a, c, b, b, c, d); }
      out.push({ P, Q, I: new Uint16Array(I) });
    }
    return out;
  }

  // ---------- dessin
  const VS = 'attribute vec3 p;attribute vec3 q;uniform mat4 M;uniform float ex;uniform vec3 o;varying float h;varying vec3 n;varying float d;void main(){h=p.z;n=q;vec3 w=vec3(p.xy,p.z*ex);d=distance(w,o);gl_Position=M*vec4(w,1.);}';
  const FS = `precision mediump float;varying float h;varying vec3 n;varying float d;uniform vec3 ciel;uniform float vol;uniform float nuit;uniform float loin;
    vec3 r(float x){vec3 a=vec3(.58,.70,.45),b=vec3(.72,.76,.50),c=vec3(.74,.64,.47),e=vec3(.62,.58,.55),f=vec3(.97,.98,1.);return x<600.?mix(a,b,x/600.):x<2500.?mix(b,c,(x-600.)/1900.):x<6000.?mix(c,e,(x-2500.)/3500.):mix(e,f,clamp((x-6000.)/2500.,0.,1.));}
    void main(){vec3 c=h<=.5?vec3(.36,.56,.76):r(h);float l=clamp(dot(normalize(n),normalize(vec3(-.6,.5,.65))),0.,1.);c*=.45+.72*l;
    if(h>.5){if(h>vol)c=mix(c,vec3(.80,.12,.10),.62);else if(h>vol-1000.)c=mix(c,vec3(.95,.55,.10),.48);}
    c*=mix(1.,.55,nuit);gl_FragColor=vec4(mix(c,ciel,smoothstep(loin*.45,loin,d)),1.);}`;
  const VL = 'attribute vec3 p;uniform mat4 M;uniform float ex;void main(){gl_Position=M*vec4(p.xy,p.z*ex,1.);}', FL = 'precision mediump float;uniform vec4 c;void main(){gl_FragColor=c;}';
  function programme(gl, v, f) { const p = gl.createProgram(); [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]].forEach(([t, s]) => { const x = gl.createShader(t); gl.shaderSource(x, s); gl.compileShader(x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(x)); gl.attachShader(p, x); }); gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p)); return p; }
  const tampon = (gl, d, t = gl.ARRAY_BUFFER) => { const b = gl.createBuffer(); gl.bindBuffer(t, b); gl.bufferData(t, d, gl.STATIC_DRAW); return b; };

  window.AWW_survol = async (z, trip) => {
    const b = { legs: trip.flatMap((x) => x.legs) }; let fini = false, raf = 0;
    z.innerHTML = `<div class="s-vue" tabindex="0" role="img" aria-label="Vue en relief de la route. Flèches : tourner la vue."><canvas></canvas><div class="s-noms"></div><p class="s-etat" role="status">Chargement du relief…</p><div class="s-info"></div></div>
      <div class="s-bas"><div class="s-ligne"><button type="button" class="p-bt p-fort" data-s="lire">Lire</button><input type="range" min="0" max="1000" value="0" aria-label="Avancement sur la route"><button type="button" class="p-bt" data-s="vitesse" aria-label="Vitesse : normale. Changer">× 1</button></div>
      <div class="s-ligne s-opt" role="group" aria-label="Vue"><button type="button" data-v="suite" aria-pressed="true">Derrière</button><button type="button" data-v="poste" aria-pressed="false">Cockpit</button><button type="button" data-v="haut" aria-pressed="false">Ensemble</button><button type="button" data-s="espaces" aria-pressed="true">Espaces</button></div>
      <p class="s-mot">Orange : relief à moins de 1 000 ft sous ton altitude prévue. Rouge : au-dessus. Hauteurs étirées 1,5 fois. Relief simplifié, sans obstacles ni nuages.</p></div>`;
    const V = z.querySelector('.s-vue'), cv = z.querySelector('canvas'), etat = z.querySelector('.s-etat'), info = z.querySelector('.s-info'), noms = z.querySelector('.s-noms'), curs = z.querySelector('input'), $ = (s) => z.querySelector(s);
    const gl = cv.getContext('webgl', { antialias: true, alpha: false }); if (!gl) { z.innerHTML = '<p class="p-vide" role="alert">Cet appareil ne permet pas la vue en 3D.</p>'; return null; }

    // route : un point tous les 0,25 NM, avec l'altitude prévue
    const elev = (id) => { const v = PV.vacAt(id) || {}, a = A.aptByIcao[id] || {}; return +v.alt || +a.elev || 0; }, milieu = b.legs[Math.floor(b.legs.length / 2)].a, loc = plan(milieu[0], milieu[1]), S = [], PTS = [];
    let base = 0; trip.forEach((x) => { const tot = x.legs.reduce((s, l) => s + l.dist, 0), gs = tot / x.legs.reduce((s, l) => s + l.dist / l.gs, 0), e0 = elev(x.f.dep), e1 = elev(x.f.arr); let a = 0;
      x.legs.forEach((l, i) => { const n = Math.max(1, Math.ceil(l.dist / .25)); for (let k = i || S.length ? 1 : 0; k <= n; k++) { const d = l.dist * k / n, p = PV.destPt(l.a, l.tc, d), h = hauteur(a + d, tot, gs, x.f.ft, e0, e1), q = loc(p[0], p[1]); S.push({ x: base + a + d, p: [q[0], q[1], h], la: p[0], lo: p[1], tc: l.tc, l, ft: x.f.ft }); }
        if (!i && !PTS.length) PTS.push({ n: l.from, x: 0, t: 1 }); a += l.dist; PTS.push({ n: l.to, x: base + a, t: i === x.legs.length - 1 }); }); base += tot; });
    const TOT = base, en = (x) => { const i = Math.min(S.length - 1, Math.max(0, S.findIndex((q) => q.x >= x - 1e-6))); if (i <= 0) return S[Math.max(0, i)]; const a = S[i - 1], c = S[i], f = Math.min(1, Math.max(0, (x - a.x) / (c.x - a.x || 1))); return { ...c, x, p: a.p.map((v, k) => v + (c.p[k] - v) * f) }; };
    PTS.forEach((q) => { q.p = en(q.x).p; });

    const { z: zm, T } = tuiles(S.filter((_, i) => i % 6 === 0 || i === S.length - 1).map((q) => [q.la, q.lo])), G = new Map(); let manque = 0, lus = 0;
    const file = T.slice(), ouvrier = async () => { while (file.length && !fini) { const [x, y] = file.shift(); try { G.set(`${x}/${y}`, await lisTuile(zm, x, y)); } catch (e) { manque++; } lus++; if (!fini) etat.textContent = `Chargement du relief… ${Math.round(lus / T.length * 100)} %`; } };
    let P, PL, sols = [], ruban, mur, ombre, esp = [], M = null, X = 0, lit = false, vit = 1, vue = 'suite', az = 0, inc = 0, zoom = 1, avecEsp = true, ex = 1.5, dernier = 0;
    const nuit = document.documentElement.dataset.theme !== 'light', ciel = nuit ? [.09, .13, .25] : [.74, .85, .95];

    const solA = (la, lo) => { const X0 = tx(lo, zm), Y0 = ty(la, zm), H = G.get(`${Math.floor(X0)}/${Math.floor(Y0)}`); return H ? Math.max(0, H[Math.floor((Y0 % 1) * N) * N + Math.floor((X0 % 1) * N)]) * M_FT : null; };
    function construit() {
      P = programme(gl, VS, FS); PL = programme(gl, VL, FL); sols = maille(G, zm, T, loc).map((m) => ({ p: tampon(gl, m.P), q: tampon(gl, m.Q), i: tampon(gl, m.I, gl.ELEMENT_ARRAY_BUFFER), n: m.I.length }));
      const r = [], w = [], o = [], L = Math.max(.05, TOT / 700); S.forEach((q, i) => { const a = S[Math.max(0, i - 1)].p, c = S[Math.min(S.length - 1, i + 1)].p, d = norme([c[0] - a[0], c[1] - a[1], 0]), s = solA(q.la, q.lo) ?? 0; q.sol = solA(q.la, q.lo); r.push(q.p[0] - d[1] * L, q.p[1] + d[0] * L, q.p[2], q.p[0] + d[1] * L, q.p[1] - d[0] * L, q.p[2]); w.push(...q.p, q.p[0], q.p[1], s); o.push(q.p[0] - d[1] * L, q.p[1] + d[0] * L, s + 60, q.p[0] + d[1] * L, q.p[1] - d[0] * L, s + 60); });
      ruban = { b: tampon(gl, new Float32Array(r)), n: r.length / 3 }; mur = { b: tampon(gl, new Float32Array(w)), n: w.length / 3 }; ombre = { b: tampon(gl, new Float32Array(o)), n: o.length / 3 };
      // espaces de la préparation dont le plancher est sous 6 000 ft au-dessus de l'altitude prévue : murs transparents, du plancher au plafond
      const haut = Math.max(...trip.map((x) => x.f.ft)); esp = [...new Set(b.legs.flatMap((l) => l.airspaces || []))].filter((s) => s.poly && s.poly.length > 2 && s.kind !== 'SIV' && (PV.parseAlt(s.lower) ?? 0) < haut + 6000).slice(0, 24).map((s) => {
        const lo = PV.parseAlt(s.lower) ?? 0, up = Math.min(PV.parseAlt(s.upper) ?? haut + 4000, haut + 4000), v = [], h = []; [...s.poly, s.poly[0]].forEach(([la, l2]) => { const q = loc(la, l2); v.push(q[0], q[1], up, q[0], q[1], lo); h.push(q[0], q[1], up); });
        return { b: tampon(gl, new Float32Array(v)), n: v.length / 3, h: tampon(gl, new Float32Array(h)), m: h.length / 3, c: /^[CD]$/.test(s.cls) ? [.12, .42, .92] : s.kind === 'RMZ' || s.kind === 'TMZ' ? [.45, .25, .75] : [.35, .5, .65] }; });
    }
    const trait = (o, mode, c) => { gl.bindBuffer(gl.ARRAY_BUFFER, o.b); const a = gl.getAttribLocation(PL, 'p'); gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, 3, gl.FLOAT, false, 0, 0); gl.uniform4fv(gl.getUniformLocation(PL, 'c'), c); gl.drawArrays(mode, 0, o.n); };
    const focale = (asp, loin) => persp((vue === 'poste' ? 66 : 52) * R * (asp < 1 ? 1.12 : 1), asp, .01, loin);
    function camera(q, asp) {
      const Z = (h) => h * FT * ex, tc = q.tc + az, d = [Math.sin(tc * R), Math.cos(tc * R)], p = [q.p[0], q.p[1], Z(q.p[2])];
      if (vue === 'haut') {   // toute la route dans l'image : dans la longueur sur téléphone, de côté sur grand écran ; on recule jusqu'à ce que chaque point y soit
        const xs = PTS.map((y) => y.p[0]), ys = PTS.map((y) => y.p[1]), m = [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2, 0], u = S[0].p, v = S[S.length - 1].p, cap = Math.hypot(v[0] - u[0], v[1] - u[1]) > 2 ? Math.atan2(v[0] - u[0], v[1] - u[1]) : 0;
        const a = (asp < 1 ? cap : cap - Math.sign(Math.sin(cap) || 1) * Math.PI / 2) + az * R, i = Math.min(88, Math.max(12, 48 + inc)) * R, oeil = (l) => [m[0] - Math.sin(a) * l * Math.cos(i), m[1] - Math.cos(a) * l * Math.cos(i), l * Math.sin(i)];
        let l = 6; while (l < 4000 && PTS.some((y) => { const s = projette(mul(focale(asp, 9000), regarde(oeil(l), m)), [y.p[0], y.p[1], Z(y.p[2])]); return !s || Math.abs(s[0]) > .78 || Math.abs(s[1]) > .62; })) l *= 1.08; return [oeil(l * zoom), m, l * zoom]; }
      const sol = (o) => { const la = milieu[0] + o[1] / 60, lo = milieu[1] + o[0] / 60 / Math.cos(milieu[0] * R); return Z(solA(la, lo) ?? 0) + .04; };   // la caméra ne passe jamais sous le relief
      if (vue === 'poste') { const o = [p[0], p[1], Math.max(p[2] + .01, sol(p))]; return [o, [o[0] + d[0], o[1] + d[1], o[2] + Math.tan((inc - 6) * R)]]; }
      const l = 2.6 * zoom, i = Math.min(80, Math.max(3, 16 + inc)) * R, o = [p[0] - d[0] * l * Math.cos(i), p[1] - d[1] * l * Math.cos(i), p[2] + l * Math.sin(i)]; o[2] = Math.max(o[2], sol(o)); return [o, [p[0] + d[0] * .6, p[1] + d[1] * .6, p[2]]];
    }
    function dessine() {
      raf = 0; if (fini || !P) return; const r = V.getBoundingClientRect(), dp = Math.min(2, devicePixelRatio || 1), W = Math.round(r.width * dp), H = Math.round(r.height * dp); if (!W || !H) return; if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
      const q = en(X), [o, c, l] = camera(q, W / H), loin = l ? l * 4 : 26; M = mul(focale(W / H, loin * 1.6), regarde(o, c));
      gl.viewport(0, 0, W, H); gl.clearColor(...ciel, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.enable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.depthMask(true);
      gl.useProgram(P); const u = (k) => gl.getUniformLocation(P, k), ap = gl.getAttribLocation(P, 'p'), aq = gl.getAttribLocation(P, 'q'); gl.uniformMatrix4fv(u('M'), false, M); gl.uniform1f(u('ex'), FT * ex); gl.uniform3fv(u('o'), o); gl.uniform3fv(u('ciel'), ciel); gl.uniform1f(u('vol'), q.ft); gl.uniform1f(u('nuit'), nuit ? 1 : 0); gl.uniform1f(u('loin'), loin);
      gl.enableVertexAttribArray(ap); gl.enableVertexAttribArray(aq);
      sols.forEach((m) => { gl.bindBuffer(gl.ARRAY_BUFFER, m.p); gl.vertexAttribPointer(ap, 3, gl.FLOAT, false, 0, 0); gl.bindBuffer(gl.ARRAY_BUFFER, m.q); gl.vertexAttribPointer(aq, 3, gl.FLOAT, false, 0, 0); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, m.i); gl.drawElements(gl.TRIANGLES, m.n, gl.UNSIGNED_SHORT, 0); });
      gl.disableVertexAttribArray(aq); gl.useProgram(PL); gl.uniformMatrix4fv(gl.getUniformLocation(PL, 'M'), false, M); gl.uniform1f(gl.getUniformLocation(PL, 'ex'), FT * ex); gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      if (vue !== 'poste') trait(ruban, gl.TRIANGLE_STRIP, [.76, .09, .55, 1]); gl.depthMask(false);   // du cockpit, la route cacherait le sol : seule sa trace au sol reste trait(ombre, gl.TRIANGLE_STRIP, vue === 'poste' ? [.76, .09, .55, .75] : [.05, .06, .15, .45]); if (vue !== 'poste') trait(mur, gl.TRIANGLE_STRIP, [.76, .09, .55, .16]);
      if (avecEsp) esp.forEach((e) => { trait(e, gl.TRIANGLE_STRIP, [...e.c, .13]); trait({ b: e.h, n: e.m }, gl.LINE_STRIP, [...e.c, .9]); }); gl.depthMask(true);
      etiquettes(q, r); const h = q.p[2], s = q.sol, reste = PTS.find((y) => y.x > X + .05), proche = s == null ? '' : `<span>Sol ${Math.round(s / 10) * 10} ft, ${Math.max(0, Math.round((h - s) / 10) * 10)} ft plus bas</span>`;
      info.innerHTML = `<b>${esc(q.l.from)} → ${esc(q.l.to)}</b><span>Altitude prévue ${Math.round(h / 10) * 10} ft</span>${proche || '<span>Sol inconnu ici</span>'}${reste ? `<span>${esc(reste.n)} dans ${(reste.x - X).toFixed(reste.x - X < 10 ? 1 : 0)} NM</span>` : ''}`; V.dataset.x = X.toFixed(2);
    }
    function etiquettes(q, r) {   // noms des points : les plus proches d'abord, jamais l'un sur l'autre
      const vus = []; PTS.filter((y) => vue === 'haut' || Math.abs(y.x - X) < 16).map((y) => ({ y, s: projette(M, [y.p[0], y.p[1], y.p[2] * FT * ex]) })).filter((e) => e.s && Math.abs(e.s[0]) < 1 - 80 / r.width && Math.abs(e.s[1]) < .92).sort((a, c) => !!c.y.t - !!a.y.t || a.s[2] - c.s[2])
        .forEach((e) => { const px = (e.s[0] + 1) / 2 * r.width, py = (1 - e.s[1]) / 2 * r.height; if (!vus.some((v) => Math.abs(v[0] - px) < 74 && Math.abs(v[1] - py) < 30)) vus.push([px, py, e.y]); });
      const a = vue === 'poste' ? null : projette(M, [q.p[0], q.p[1], q.p[2] * FT * ex]);
      noms.innerHTML = vus.map(([x, y, n]) => `<span class="${n.t ? 's-ad' : ''}" style="transform:translate(${x.toFixed(1)}px,${y.toFixed(1)}px) translate(-50%,-130%)">${esc(n.n)}</span>`).join('') + (a ? `<i style="transform:translate(${((a[0] + 1) / 2 * r.width).toFixed(1)}px,${((1 - a[1]) / 2 * r.height).toFixed(1)}px) translate(-50%,-50%)"></i>` : '');
    }
    const redessine = () => { if (!raf && !fini) raf = requestAnimationFrame(boucle); };
    function boucle(t) { raf = 0; if (lit) { const d = dernier ? Math.min(.1, (t - dernier) / 1000) : 0; dernier = t; X = Math.min(TOT, X + d * vit * .55); curs.value = X / TOT * 1000; if (X >= TOT) lecture(false); } dessine(); if (lit) redessine(); }   // image fixe quand rien ne bouge : pas de batterie dépensée
    const lecture = (on) => { lit = on; dernier = 0; if (on && X >= TOT) X = 0; $('[data-s="lire"]').textContent = on ? 'Pause' : 'Lire'; redessine(); };

    z.addEventListener('click', (e) => { const c = e.target.closest('button'); if (!c) return;
      if (c.dataset.v) { vue = c.dataset.v; az = inc = 0; zoom = 1; z.querySelectorAll('[data-v]').forEach((y) => y.setAttribute('aria-pressed', String(y === c))); redessine(); }
      else if (c.dataset.s === 'lire') lecture(!lit); else if (c.dataset.s === 'vitesse') { vit = { 1: 3, 3: 8, 8: 1 }[vit]; c.textContent = `× ${vit}`; c.setAttribute('aria-label', `Vitesse : ${vit} fois. Changer`); }
      else if (c.dataset.s === 'espaces') { avecEsp = !avecEsp; c.setAttribute('aria-pressed', String(avecEsp)); redessine(); } });
    curs.addEventListener('input', () => { X = curs.value / 1000 * TOT; redessine(); });
    const doigts = new Map(); let ecart = 0;
    V.addEventListener('pointerdown', (e) => { doigts.set(e.pointerId, [e.clientX, e.clientY]); V.setPointerCapture(e.pointerId); ecart = 0; });
    V.addEventListener('pointermove', (e) => { const p = doigts.get(e.pointerId); if (!p) return; const n = [e.clientX, e.clientY]; doigts.set(e.pointerId, n);
      if (doigts.size === 2) { const [u, w] = [...doigts.values()], d = Math.hypot(u[0] - w[0], u[1] - w[1]); if (ecart) zoom = Math.min(4, Math.max(.35, zoom * ecart / d)); ecart = d; } else { az += (n[0] - p[0]) * (vue === 'poste' ? -.15 : .3); inc = Math.max(-40, Math.min(60, inc + (n[1] - p[1]) * (vue === 'poste' ? .15 : .25))); } redessine(); });
    ['pointerup', 'pointercancel'].forEach((k) => V.addEventListener(k, (e) => { doigts.delete(e.pointerId); ecart = 0; }));
    V.addEventListener('wheel', (e) => { e.preventDefault(); zoom = Math.min(4, Math.max(.35, zoom * Math.exp(e.deltaY * .0015))); redessine(); }, { passive: false });
    V.addEventListener('keydown', (e) => { const k = { ArrowLeft: [-8, 0], ArrowRight: [8, 0], ArrowUp: [0, 5], ArrowDown: [0, -5] }[e.key]; if (!k) return; e.preventDefault(); az += k[0]; inc = Math.max(-40, Math.min(60, inc + k[1])); redessine(); });
    cv.addEventListener('webglcontextlost', (e) => { e.preventDefault(); lecture(false); P = null; etat.hidden = false; etat.textContent = 'La vue s\'est arrêtée (mémoire de l\'appareil). Ferme cet écran, puis rouvre-le.'; });
    const RO = new ResizeObserver(redessine); RO.observe(V);

    (async () => {
      await Promise.all(Array.from({ length: 6 }, ouvrier)); if (fini) return;
      if (manque > T.length / 2) { etat.textContent = 'Relief non chargé : vérifie le réseau, puis rouvre cet écran.'; etat.classList.add('s-non'); return; }
      try { construit(); } catch (e) { console.error('survol', e); etat.textContent = 'La vue en 3D n\'a pas pu démarrer sur cet appareil.'; return; }
      if (manque) { etat.classList.add('s-non'); etat.textContent = `Relief incomplet : ${manque} morceau${manque > 1 ? 'x' : ''} sur ${T.length} manque${manque > 1 ? 'nt' : ''} (zones vides).`; } else etat.hidden = true;
      V.dataset.pret = '1'; if (matchMedia('(prefers-reduced-motion: reduce)').matches) redessine(); else lecture(true);
    })();
    return () => { fini = true; cancelAnimationFrame(raf); RO.disconnect(); const x = gl.getExtension('WEBGL_lose_context'); if (x) x.loseContext(); };
  };
})();
