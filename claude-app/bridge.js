/* Pont de l'app Claude « Aéro Météo » : fait tourner le site complet (carte, préparation, documents) dans l'app Claude pour Mac.
 * Une page publiée sur claude.ai n'a pas le droit d'aller sur Internet ni d'ouvrir des fenêtres ou des téléchargements.
 * L'app ne contient que sa page d'accueil et ce pont ; dans l'app installée, avec l'accès complet accordé une fois, le pont :
 *  - lit tout le site sur GitHub Pages (scripts, styles, images, données) : l'app est toujours à jour, sans republication ;
 *  - passe toutes les requêtes Internet du site (météo, fonds de carte, webcams, carnet en ligne) par curl (macOS), en-têtes compris ;
 *  - garde les tuiles de carte sur le disque (~/Library/Caches/AeroMeteoSite, 30 jours) pour les afficher vite et sans réseau ;
 *  - enregistre les documents (PDF, Excel, GPX) dans Téléchargements et ouvre les pages à imprimer dans le navigateur ;
 *  - remplace alert() par un message dans la page.
 * Le code du site n'est pas modifié : les scripts sont lancés dans l'ordre de map.html (#site-scripts, #site-styles).
 */
(() => {
  'use strict';
  const SITE = 'https://cyprien64.github.io/aero-meteo-webcams-ouest';
  const SCRIPTS = JSON.parse(document.getElementById('site-scripts').textContent);
  const STYLES = JSON.parse((document.getElementById('site-styles') || { textContent: '[]' }).textContent);
  const nativeFetch = window.fetch.bind(window);
  const imgSrc = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, 'src');
  const scriptSrc = Object.getOwnPropertyDescriptor(HTMLScriptElement.prototype, 'src');
  const nativeClick = HTMLAnchorElement.prototype.click, nativeOpen = window.open;
  let T = null;   // transport : ({ url, method, body, headers, redirect }) -> { status, type, bytes, location }

  // ---------- adresses : tout ce qui est relatif (fichiers du site) est lu sur le site publié ; les autres sites tels quels
  function target(input) {
    const u = String((input && input.url) || input || '').trim();
    if (!u || /^(data:|blob:|#|javascript:|mailto:|tel:)/i.test(u)) return null;
    if (u.startsWith(location.origin)) return `${SITE}/${u.slice(location.origin.length).replace(/^\/+/, '')}`;
    if (/^https?:\/\//i.test(u)) return web(u);
    if (/^\/\//.test(u)) return web('https:' + u);
    return `${SITE}/${u.replace(/^\.?\//, '')}`;
  }
  // site extérieur : jamais le Mac lui-même ni le réseau local (curl n'a pas la protection CORS du navigateur) ; adresse normalisée par URL, comme curl la lirait
  function web(u) {
    let x; try { x = new URL(u); } catch { return null; }
    return /^(localhost|.*\.local|.*\.localhost|127\.|0\.|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.|\[)/i.test(x.hostname) || !x.hostname ? null : x.href;
  }
  const isTile = (u) => /data\.geopf\.fr\/.*GetTile|arcgisonline\.com\/.*\/tile\/|basemaps\.cartocdn\.com|tile\.opentopomap\.org|elevation-tiles-prod/i.test(u);
  const text = (r) => new TextDecoder().decode(r.bytes);
  const get = async (url) => { const r = await T({ url, method: 'GET' }); if (r.status >= 400) throw new Error(`${url.replace(SITE + '/', '')} : HTTP ${r.status}`); return r; };

  // ---------- fetch : les requêtes passent par le transport, avec leurs en-têtes (clé et jeton du carnet en ligne : sans eux, Supabase répond « No API key »)
  window.fetch = async (input, init = {}) => {
    const url = T && target(input);
    if (!url) return nativeFetch(input, init);
    const sig = init.signal || (input && input.signal);
    if (sig && sig.aborted) throw new DOMException('Requête annulée', 'AbortError');
    const hd = new Headers(input && input.headers); new Headers(init.headers).forEach((v, k) => hd.set(k, v));   // objet ou Headers (supabase-js)
    const job = T({ url, method: (init.method || (input && input.method) || 'GET').toUpperCase(), body: init.body, headers: [...hd], redirect: init.redirect });
    const r = await (sig ? Promise.race([job, new Promise((_, no) => sig.addEventListener('abort', () => no(new DOMException('Requête annulée', 'AbortError')), { once: true }))]) : job);
    return new Response(r.status === 204 || r.status === 304 ? null : r.bytes, { status: r.status || 200, headers: { 'Content-Type': r.type || 'application/octet-stream', ...(r.location ? { Location: r.location } : {}) } });
  };

  // ---------- scripts créés par le site (préparation, outils PDF) : code lu par le transport, exécuté dans la page
  Object.defineProperty(HTMLScriptElement.prototype, 'src', {
    configurable: true, enumerable: true,
    get() { return scriptSrc.get.call(this); },
    set(v) {
      const url = T && target(v);
      if (!url) return scriptSrc.set.call(this, v);
      get(url).then(async (r) => {
        for (let i = 0; i < 200 && !this.isConnected; i++) await new Promise((ok) => setTimeout(ok, 10));   // le site l'ajoute juste après
        this.textContent = text(r) + `\n//# sourceURL=${url}`;   // exécuté à l'insertion du texte
        this.dispatchEvent(new Event('load'));
      }, (e) => { console.warn('script', e.message); this.dispatchEvent(new Event('error')); });
    },
  });

  // ---------- images (tuiles Leaflet, webcams, icônes du site) : chargées par le transport, affichées en blob:
  const blobs = new Map();   // adresse -> promesse d'URL blob: (même image demandée plusieurs fois)
  const blobOf = (url) => {
    if (!blobs.has(url)) {
      blobs.set(url, T({ url, method: 'GET' }).then((r) => {
        if (r.status >= 400) throw new Error('HTTP ' + r.status);
        return URL.createObjectURL(new Blob([r.bytes], { type: r.type || 'image/jpeg' }));
      }).catch((e) => { blobs.delete(url); throw e; }));
      if (blobs.size > 3000) blobs.delete(blobs.keys().next().value);   // shortcut: mémoire bornée grossièrement, les URL blob: anciennes ne sont pas libérées
    }
    return blobs.get(url);
  };
  function loadImg(img, url) {
    img.dataset.srcExt = url;
    blobOf(url).then((b) => { if (img.dataset.srcExt === url) imgSrc.set.call(img, b); }, () => { if (img.dataset.srcExt === url) imgSrc.set.call(img, 'data:,'); });   // 'data:,' déclenche l'événement error attendu par Leaflet
  }
  Object.defineProperty(HTMLImageElement.prototype, 'src', {
    configurable: true, enumerable: true,
    get() { return imgSrc.get.call(this); },
    set(v) { const url = T && target(v); if (url) loadImg(this, url); else { delete this.dataset.srcExt; imgSrc.set.call(this, v); } },
  });
  // images écrites en HTML (innerHTML) : l'attribut src ne passe pas par le code ci-dessus ; fonds CSS (photo de webcam en bandeau)
  const fixImg = (img) => { const url = T && target(img.getAttribute('src')); if (url && img.dataset.srcExt !== url) loadImg(img, url); };
  const fixBg = (el) => { const m = (el.getAttribute('style') || '').match(/background-image:\s*url\(['"]?([^'")]+)['"]?\)/i), url = m && T && target(m[1]); if (url) blobOf(url).then((b) => { el.style.backgroundImage = `url("${b}")`; }, () => {}); };
  new MutationObserver((muts) => {
    for (const m of muts) {
      if (m.type === 'attributes') { if (m.target.tagName === 'IMG') fixImg(m.target); else fixBg(m.target); continue; }
      m.addedNodes.forEach((n) => { if (n.nodeType !== 1) return; if (n.tagName === 'IMG') fixImg(n); else { n.querySelectorAll('img[src]').forEach(fixImg); n.querySelectorAll('[style*="background-image"]').forEach(fixBg); if (n.matches('[style*="background-image"]')) fixBg(n); } });
    }
  }).observe(document.documentElement, { subtree: true, childList: true, attributes: true, attributeFilter: ['src', 'style'] });

  // ---------- styles du site : lus par le transport, images du CSS intégrées (data:)
  async function loadStyle(href) {
    const url = target(href); let css = text(await get(url));
    const base = url.slice(0, url.lastIndexOf('/') + 1);
    for (const m of [...new Set([...css.matchAll(/url\((?!['"]?(?:data:|#))['"]?([^'")]+)['"]?\)/g)].map((x) => x[1]))]) {
      try { const r = await get(new URL(m, base).href); css = css.split(m).join(`data:${r.type || 'image/png'};base64,${b64(r.bytes)}`); } catch { /* image décorative manquante : ignorée */ }
    }
    const st = document.createElement('style'); st.dataset.href = href; st.textContent = css; document.head.append(st);
  }
  window.AWW_loadStyle = loadStyle;   // nouveau graphisme (theme.js, ?skin=redesign) : son CSS passe aussi par le transport

  // ---------- messages : alert() ne s'affiche pas dans une app -> bandeau en bas de la page
  window.alert = (msg) => {
    const t = document.createElement('div'); t.setAttribute('role', 'status'); t.textContent = String(msg);
    t.style.cssText = 'position:fixed;left:50%;bottom:calc(20px + env(safe-area-inset-bottom,0px));transform:translateX(-50%);z-index:100001;max-width:min(560px,calc(100% - 32px));background:#16232f;color:#eef4f8;border:1px solid #39506a;border-radius:10px;padding:10px 14px;font:14px system-ui;box-shadow:0 6px 24px rgba(0,0,0,.4);white-space:pre-wrap';
    document.body.append(t); setTimeout(() => t.remove(), 6000); t.addEventListener('click', () => t.remove());
  };

  // ---------- documents : téléchargements vers ~/Downloads, PDF et pages à imprimer ouverts dans leur app ; liens vers le site
  let D = null, HOME = '';
  const bytesOf = async (href) => new Uint8Array(await (await nativeFetch(href)).arrayBuffer());
  const b64 = (u8) => { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); };
  async function saveTo(dir, name, u8) {
    const safe = String(name || 'document').replace(/[/\\:*?"<>|]/g, '_');
    await D.fs.mkdir(dir, { recursive: true });
    let path = `${dir}/${safe}`, n = 1;
    while (await D.fs.exists(path)) path = `${dir}/${safe.replace(/(\.\w+)?$/, ` (${n++})$1`)}`;   // ne jamais écraser un fichier existant
    await D.fs.writeFile(path, b64(u8), 'base64');
    return path;
  }
  const openOutside = (url) => { const a = document.createElement('a'); a.href = url; a.target = '_blank'; a.rel = 'noopener'; document.body.append(a); nativeClick.call(a); a.remove(); };
  HTMLAnchorElement.prototype.click = function () {
    if (D && this.download && /^(blob|data):/.test(this.href)) {
      // types produits par le site seulement : jamais un .command ou .app qu'un double-clic lancerait
      const name = /\.(pdf|xlsx|gpx|fpl|ics|csv|json|txt|html|png)$/i.test(this.download) ? this.download : `${this.download}.txt`, href = this.href;
      bytesOf(href).then((u8) => saveTo(`${HOME}/Downloads`, name, u8)).then((p) => { window.alert(`Enregistré dans Téléchargements : ${p.split('/').pop()}`); D.shell.showItemInFolder(p).catch(() => {}); }, (e) => window.alert(`Enregistrement impossible : ${e.message}`));
      return;
    }
    const url = D && !this.download && target(this.getAttribute('href'));
    if (url) return openOutside(url);
    return nativeClick.call(this);
  };
  // lien cliqué vers un fichier du site (VAC, documents) : ouvert sur le site publié
  document.addEventListener('click', (e) => {
    const a = e.target.closest && e.target.closest('a[href]');
    if (!a || !D || a.download || /^(https?:|#|blob:|data:|mailto:|tel:|javascript:)/i.test(a.getAttribute('href'))) return;
    e.preventDefault(); openOutside(target(a.getAttribute('href')));
  }, true);
  // fenêtre vide où le site écrit une page (fiche passagers, GRAMET agrandi) : enregistrée en HTML et ouverte dans le navigateur
  function pageWindow() {
    const doc = document.implementation.createHTMLDocument('Aéro Météo');
    let done = false, timer = null;
    const finish = () => { if (done) return; done = true; const html = '<!doctype html>\n' + doc.documentElement.outerHTML;
      saveTo(`${HOME}/Library/Caches/AeroMeteoSite/pages`, `page-${Date.now()}.html`, new TextEncoder().encode(html)).then((p) => D.shell.openPath(p)).catch((e) => window.alert(`Ouverture impossible : ${e.message}`)); };
    const later = () => { clearTimeout(timer); timer = setTimeout(finish, 600); };
    const w = { document: doc, closed: false, focus() {}, print() { finish(); }, close() { finish(); w.closed = true; } };
    const write = doc.write.bind(doc); doc.write = (h) => { if (!doc.__opened) { doc.open(); doc.__opened = true; } write(h); later(); };
    doc.close = () => later();
    later();
    return w;
  }
  window.open = (url, name, feat) => {
    if (!D) return nativeOpen.call(window, url, name, feat);
    const u = String(url || '');
    if (!u || u === 'about:blank') return pageWindow();
    if (/^blob:/.test(u)) { bytesOf(u).then((b) => saveTo(`${HOME}/Library/Caches/AeroMeteoSite/docs`, `document-${Date.now()}.pdf`, b)).then((p) => D.shell.openPath(p)).catch((e) => window.alert(`Ouverture impossible : ${e.message}`)); return null; }
    openOutside(target(u) || u);
    return null;
  };

  // ---------- transport curl (app Claude pour Mac, accès complet)
  const q = (s) => `'${String(s).replace(/'/g, `'\\''`)}'`;
  const hash = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(16); };
  console.assert(hash('a') === hash('a') && hash('a') !== hash('b') && q("a'b") === `'a'\\''b'`, 'bridge hash / quote');
  console.assert(web('http://127.0.0.1:8080/x') === null && web('http://a@192.168.1.1/') === null && web('http://2130706433/') === null && web('http://[::1]/') === null && web('http://box.local/') === null
    && web('https://api.met.no/x') === 'https://api.met.no/x' && web('https://172.32.0.1/') === 'https://172.32.0.1/', 'bridge : pas de réseau local');
  console.assert(target('data/live/metar.json') === `${SITE}/data/live/metar.json` && target('./lib/pdf/jszip.min.js') === `${SITE}/lib/pdf/jszip.min.js` && target('https://api.met.no/x') === 'https://api.met.no/x' && target('blob:x') === null && target('#a') === null, 'bridge target');
  // en-têtes du site donnés à curl par un fichier (jamais dans la ligne de commande : jeton du carnet) : un par ligne, sans retour à la ligne glissé dans une valeur, sans ceux que curl gère
  const headerLines = (hs) => hs.filter(([k, v]) => /^[A-Za-z0-9-]+$/.test(k) && !/[\r\n]/.test(v) && !/^(host|content-length|connection|accept-encoding|if-none-match|if-modified-since)$/i.test(k)).map(([k, v]) => `${k}: ${v}\n`).join('');
  console.assert(headerLines([['apikey', 'k'], ['Authorization', 'Bearer t'], ['Host', 'x'], ['X-A', 'b\r\nX-Evil: 1'], ['mauvais nom', 'v']]) === 'apikey: k\nAuthorization: Bearer t\n', 'bridge : en-têtes');
  let running = 0; const queue = [];
  const slot = (fn) => new Promise((ok, no) => { const go = () => { running++; fn().then(ok, no).finally(() => { running--; if (queue.length) queue.shift()(); }); }; if (running < 8) go(); else queue.push(go); });   // 8 à la fois (32 places pour l'app)
  let seq = 0;
  function curlTransport(dir) {
    return async ({ url, method = 'GET', body, headers = [], redirect }) => {
      const tile = method === 'GET' && isTile(url), cached = `${dir}/tiles/${hash(url)}`;
      if (tile && await D.fs.exists(cached).catch(() => false)) {
        const st = await D.fs.stat(cached).catch(() => null);
        if (st && Date.now() - new Date(st.mtime || st.mtimeMs || 0).getTime() < 30 * 864e5) return { status: 200, type: 'image/jpeg', bytes: await D.fs.readFile(cached) };
      }
      return slot(async () => {
        const out = tile ? cached : `${dir}/tmp/r${++seq}-${Date.now()}`;
        const hl = headerLines(headers), tmp = []; let data = '';
        if (hl) { tmp.push(`${out}.h`); await D.fs.writeFile(`${out}.h`, hl, 'utf8'); data += ` -H @${q(out + '.h')}`; }
        if (body != null && method !== 'GET') {   // type donné par le site (JSON du carnet), sinon formulaire (Overpass)
          tmp.push(`${out}.body`); await D.fs.writeFile(`${out}.body`, String(body), 'utf8');
          data += `${/^content-type:/im.test(hl) ? '' : " -H 'Content-Type: application/x-www-form-urlencoded'"} --data-binary @${q(out + '.body')}`;
        }
        // méthode filtrée (insérée telle quelle dans la commande) ; web seulement, redirections comprises
        const m = /^[A-Z]{3,7}$/.test(method) ? method : 'GET';
        const r = await D.childProcess.exec(`/usr/bin/curl -sS -g${redirect === 'manual' ? '' : ' -L --max-redirs 5'} --proto '=http,https' --proto-redir '=http,https' --compressed --max-time 45 -A 'AeroMeteo-ClaudeApp/1.0' -X ${m}${data} -o ${q(out)} -w '%{http_code}\\t%{content_type}\\t%{redirect_url}' ${q(url)}`, { timeout: 55000 });
        tmp.forEach((f) => D.fs.rm(f, { force: true }).catch(() => {}));
        if (r.code !== 0) { D.fs.rm(out, { force: true }).catch(() => {}); throw new TypeError(`Failed to fetch (${(r.stderr || '').trim().slice(0, 80) || 'réseau'})`); }
        const [st, type, loc] = r.stdout.trim().split('\t');
        const bytes = await D.fs.readFile(out);
        if (!tile || +st >= 400) D.fs.rm(out, { force: true }).catch(() => {});
        return { status: +st || 200, type: type || '', bytes, location: loc || '' };   // location : redirection manuelle seulement (curl sans -L)
      });
    };
  }

  // ---------- démarrage : styles puis scripts du site, dans l'ordre de map.html, une fois le transport prêt
  async function startSite() {
    await Promise.all(STYLES.map(loadStyle));
    document.querySelectorAll('img[src]').forEach(fixImg);   // icônes déjà dans la page (logo, insigne)
    for (const s of SCRIPTS) {
      const url = target(s), el = document.createElement('script');
      el.textContent = text(await get(url)) + `\n//# sourceURL=${url}`;
      document.body.append(el);
    }
    window.dispatchEvent(new Event('load'));   // le site attend « load » pour certaines tâches (déjà passé à ce moment-là)
  }
  function screen(title, msg, button, onClick) {
    const box = document.getElementById('app-gate'); box.hidden = false; box.replaceChildren();
    const h = document.createElement('h1'), p = document.createElement('p'); h.textContent = title; p.textContent = msg; box.append(h, p);
    if (button) { const b = document.createElement('button'); b.type = 'button'; b.textContent = button; b.addEventListener('click', onClick); box.append(b); }
    return box;
  }
  // pour les tests : autre transport (sans curl), ou transport curl avec un faux « desktop » (tests/app_bridge_test.mjs)
  window.AWW_APP = { setTransport: (t) => { T = t; }, startSite, target, curl: (desk, home) => { D = desk; HOME = home; return curlTransport(`${home}/Library/Caches/AeroMeteoSite`); } };
  (async () => {
    if (window.AWW_APP_TEST) return;   // test : le transport et le démarrage sont faits par le test
    const desktop = window.claude ? await window.claude.use('desktop') : null;
    if (!desktop || !desktop.childProcess) {
      const st = desktop && desktop.install ? await desktop.install.state().catch(() => 'unavailable') : 'unavailable';
      const open = st === 'installed' && desktop.install.open;
      screen('Aéro Météo', 'Le site complet (carte, préparation de vol, documents) tourne ici comme une application de l\'app Claude pour Mac. Installe-la, puis ouvre-la depuis tes applications.',
        st === 'available' || st === 'installed' ? (open ? 'Ouvrir l\'app Aéro Météo' : 'Installer comme application') : null,
        () => desktop.install[open ? 'open' : 'request']().catch(() => {}));
      return;
    }
    const go = async () => {
      D = desktop; HOME = await desktop.os.homedir();
      const dir = `${HOME}/Library/Caches/AeroMeteoSite`;
      await desktop.fs.mkdir(`${dir}/tiles`, { recursive: true }); await desktop.fs.mkdir(`${dir}/tmp`, { recursive: true });
      T = curlTransport(dir);
      // ménage au démarrage : pages imprimées et PDF ouverts de plus de 7 jours, tuiles de plus de 30 jours (sinon le cache grossit sans fin)
      desktop.childProcess.exec(`/usr/bin/find ${q(dir + '/pages')} ${q(dir + '/docs')} -type f -mtime +7 -delete 2>/dev/null; /usr/bin/find ${q(dir + '/tiles')} -type f -mtime +30 -delete 2>/dev/null; true`).catch(() => {});
      // icône de l'app : celle du site, en PNG carré
      get(`${SITE}/icons/icon512.png`).then((r) => desktop.app.dock.setIcon(`data:image/png;base64,${b64(r.bytes)}`)).catch(() => {});
      screen('Aéro Météo', 'Chargement du site…');
      await startSite();
      document.getElementById('app-gate').hidden = true;
    };
    const fail = (e) => screen('Aéro Météo', `Démarrage impossible : ${e.message}. Vérifie la connexion Internet, puis ferme et rouvre l'app.`);
    const st = await desktop.permissions.state('full-access').catch(() => 'unavailable');
    if (st === 'granted') { go().catch(fail); return; }
    screen('Aéro Météo', 'L\'app a besoin de l\'accès complet pour lire le site, la météo et les cartes sur Internet (avec la commande curl de macOS), garder les cartes dans son dossier de cache et enregistrer tes documents dans Téléchargements. Claude te le demande une fois, puis à chaque nouvelle version de l\'app.',
      'Autoriser et ouvrir le site', async () => {
        const r = await desktop.permissions.request(['full-access']).catch(() => ({}));
        if (r['full-access'] === 'granted') go().catch(fail);
        else screen('Aéro Météo', r['full-access'] === 'denied' ? 'Accès refusé : sans lui, l\'app ne peut pas aller sur Internet. Tu peux le réactiver dans les autorisations de l\'app.' : 'Accès pas encore disponible : réessaie dans un instant.');
      });
  })();
})();
