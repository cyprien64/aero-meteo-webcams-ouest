/* Journal de fonctionnement + indicateur de chargement.
 * - garde en mémoire les messages, erreurs et requêtes lentes / en échec (téléchargeable : bouton « Journal ») ;
 * - affiche en haut de la carte ce qui est en train de charger, depuis combien de temps, et signale ce qui ne répond pas.
 */
(() => {
  'use strict';
  const t0 = performance.now();
  const LOG = window.AWW_LOG = { lines: [], tasks: new Map() };
  const fmtArg = (a) => {
    if (a instanceof Error) return a.stack || a.message;
    if (a && typeof a === 'object') { try { return JSON.stringify(a).slice(0, 400); } catch { return String(a); } }
    return String(a);
  };
  const push = (lvl, args) => {
    LOG.lines.push(`${new Date().toISOString().slice(11, 23)} +${((performance.now() - t0) / 1000).toFixed(1)}s [${lvl}] ${[...args].map(fmtArg).join(' ')}`);
    if (LOG.lines.length > 1000) LOG.lines.shift();
  };
  for (const lvl of ['info', 'warn', 'error']) {
    const orig = console[lvl].bind(console);
    console[lvl] = (...a) => { push(lvl, a); orig(...a); };
  }
  addEventListener('error', (e) => { if (/^ResizeObserver loop/.test(e.message)) return;   // simple avis du navigateur (Safari surtout), pas une panne
    push('ERREUR', [e.message, `${(e.filename || '').split('/').pop()}:${e.lineno}:${e.colno}`]); crashBanner(); });
  addEventListener('unhandledrejection', (e) => push('ERREUR', ['promesse rejetée :', e.reason]));

  // ---------- Boîtes de dialogue dans la page (prompt() et confirm() du navigateur ne s'affichent pas dans une app, ex. l'app Claude)
  // AWW_ask(question, défaut) -> texte saisi ou null ; AWW_confirm(question) -> true / false
  function dialogBox(text, def, withInput) {
    return new Promise((done) => {
      const bg = document.createElement('div'), box = document.createElement('div'), p = document.createElement('p'), inp = document.createElement('input'), ok = document.createElement('button'), no = document.createElement('button');
      bg.style.cssText = 'position:fixed;inset:0;z-index:100000;background:rgba(0,0,0,.45);display:grid;place-items:center;padding:16px';
      box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true');
      box.style.cssText = 'background:#16232f;color:#eef4f8;border:1px solid #39506a;border-radius:12px;padding:16px;max-width:460px;width:100%;font:15px system-ui;box-shadow:0 10px 40px rgba(0,0,0,.5)';
      p.textContent = text; p.style.cssText = 'margin:0 0 10px;white-space:pre-wrap';
      inp.value = def == null ? '' : def; inp.style.cssText = 'width:100%;box-sizing:border-box;padding:8px;border-radius:7px;border:1px solid #39506a;background:#0e1822;color:inherit;font:inherit;margin-bottom:12px';
      ok.textContent = 'OK'; no.textContent = 'Annuler';
      [ok, no].forEach((b) => { b.type = 'button'; b.style.cssText = 'padding:7px 14px;border-radius:7px;border:1px solid #39506a;background:#22364a;color:inherit;font:inherit;margin-right:8px;cursor:pointer'; });
      ok.style.background = '#0a84c6';
      const end = (v) => { bg.remove(); done(v); };
      ok.onclick = () => end(withInput ? inp.value : true); no.onclick = () => end(withInput ? null : false);
      box.addEventListener('keydown', (e) => { if (e.key === 'Escape') no.onclick(); if (e.key === 'Enter' && e.target.tagName !== 'BUTTON') ok.onclick(); });
      box.append(p); if (withInput) box.append(inp); box.append(ok, no); bg.append(box); document.body.append(bg);
      (withInput ? inp : ok).focus(); if (withInput) inp.select();
    });
  }
  window.AWW_ask = (text, def = '') => dialogBox(text, def, true);
  window.AWW_confirm = (text) => dialogBox(text, null, false);

  // ---------- Rapport à copier (« Signaler un problème ») : court, lisible, à coller dans un message.
  // Ici et pas dans map.js : il doit marcher même quand map.js plante au démarrage.
  LOG.report = async () => {
    let ver = '?';
    try { ver = (await caches.keys()).find((k) => /^aww-v/.test(k)) || 'pas de copie hors ligne'; } catch { /* caches indisponible */ }
    const ls = (k) => { try { return localStorage.getItem(k) || '—'; } catch { return '?'; } };
    const errs = LOG.lines.filter((l) => /\[(ERREUR|error|http|réseau)/.test(l)).slice(-15);
    const tasks = [...LOG.tasks.values()].filter((t) => t.state !== 'ok').map((t) => `${t.name} : ${t.state}${t.err ? ' — ' + t.err : ''}`);
    return ['Aéro Météo — rapport de problème', `Date : ${new Date().toISOString().slice(0, 16)}Z`, `Version : ${ver}`, `Page : ${location.href.split(/[?#]/)[0]}`,
      `Navigateur : ${navigator.userAgent}`, `Écran : ${innerWidth}×${innerHeight} · en ligne : ${navigator.onLine}`, `Fond de carte : ${ls('aww.base')}`, `Couches : ${ls('aww.layers')}`,
      `Chargements en échec : ${tasks.join(' ; ') || 'aucun'}`, 'Erreurs :', ...(errs.length ? errs : ['aucune'])].join('\n');
  };
  // copie dans le presse-papiers ; si le navigateur refuse, le texte s'affiche à sélectionner
  LOG.copyReport = async (btn) => {
    const txt = await LOG.report();
    try { await navigator.clipboard.writeText(txt); if (btn) btn.textContent = '✔ Rapport copié : colle-le dans ton message'; return; } catch { /* refusé : affichage */ }
    const ta = document.createElement('textarea'); ta.value = txt; ta.readOnly = true;
    ta.style.cssText = 'width:100%;height:160px;margin-top:6px;font:11px monospace';
    (btn && btn.parentElement ? btn.parentElement : document.body).appendChild(ta); ta.select();
  };
  // erreur au démarrage : la carte peut ne pas répondre du tout ; bandeau autonome (styles en ligne) pour copier le rapport et recharger
  let banner = null;
  function crashBanner() {
    if (banner || performance.now() - t0 > 20000 || !document.body) return;
    banner = document.createElement('div'); banner.setAttribute('role', 'alert');
    banner.style.cssText = 'position:fixed;left:50%;bottom:16px;transform:translateX(-50%);z-index:99999;max-width:calc(100% - 24px);background:#3a0d12;color:#fff;border:1px solid #ff6b6b;border-radius:10px;padding:10px 12px;font:14px system-ui;box-shadow:0 6px 24px rgba(0,0,0,.4)';
    banner.innerHTML = '⚠️ Le site a rencontré une erreur au démarrage : certaines fonctions peuvent ne pas marcher.<br>'
      + '<button type="button" data-a="copy" style="margin:6px 6px 0 0">Copier le rapport</button><button type="button" data-a="reload" style="margin:6px 6px 0 0">Recharger</button><button type="button" data-a="x" style="margin-top:6px">Fermer</button>';
    banner.addEventListener('click', (e) => { const a = e.target.dataset && e.target.dataset.a; if (a === 'copy') LOG.copyReport(e.target); else if (a === 'reload') location.reload(); else if (a === 'x') banner.remove(); });
    document.body.appendChild(banner);
  }

  // enregistrement refusé par le navigateur : dit une seule fois par visite (map.js et prepavol.js, store.set)
  let plein = false;
  window.AWW_plein = () => {
    if (plein || !document.body || document.getElementById('envol')) return; plein = true;   // jamais par-dessus le mode en vol : dit au prochain refus
    const d = document.createElement('div'); d.setAttribute('role', 'alert'); d.id = 'aww-plein';
    d.style.cssText = 'position:fixed;left:50%;top:calc(12px + env(safe-area-inset-top));transform:translateX(-50%);z-index:99999;width:min(420px,calc(100% - 24px));box-sizing:border-box;background:#3a2a0d;color:#fff;border-radius:10px;padding:10px 12px;font:15px system-ui;box-shadow:0 6px 24px rgba(0,0,0,.4)';
    d.innerHTML = 'Ton appareil refuse d\'enregistrer (stockage plein ou navigation privée) : tes derniers réglages et vols ne sont pas gardés. Fais une sauvegarde dans « Moi », puis libère de la place.<br><button type="button" style="margin-top:8px;min-height:44px;padding:0 16px">Compris</button>';
    d.querySelector('button').onclick = () => d.remove(); document.body.appendChild(d); setTimeout(() => d.remove(), 3e4);
  };

  // Requêtes : on note les échecs et celles qui prennent plus de 4 s
  // Appels Open-Meteo de cet appareil aujourd'hui (jour UTC), comptés comme le service : 1 par lieu,
  // et plus de 10 variables = plusieurs appels. Limite : 10 000 par jour pour toute la connexion (box, 4G).
  const omWeight = (u) => {
    const q = new URL(u).searchParams, n = (k) => (q.get(k) || '').split(',').filter(Boolean).length;
    const vars = n('hourly') + n('daily') + n('current') + n('minutely_15');
    return Math.max(1, n('latitude')) * Math.max(1, vars / 10);
  };
  console.assert(omWeight('https://api.open-meteo.com/v1/forecast?latitude=1,2,3&longitude=1,2,3&hourly=a,b') === 3 && omWeight('https://x/?latitude=1&hourly=a,b,c,d,e,f,g,h,i,j,k,l,m,n,o') === 1.5, 'omWeight');
  const omKey = 'aww.omcount', today = () => new Date().toISOString().slice(0, 10);
  LOG.omCount = () => { try { const c = JSON.parse(localStorage.getItem(omKey) || '{}'); return c.d === today() ? c.n : 0; } catch { return 0; } };
  LOG.omText = () => `Météo : environ ${Math.round(LOG.omCount())} appels Open-Meteo depuis cet appareil aujourd'hui (limite : 10 000 par jour pour toute la connexion, autres appareils compris).`;
  const omAdd = (u) => { try { localStorage.setItem(omKey, JSON.stringify({ d: today(), n: LOG.omCount() + omWeight(u) })); } catch { /* stockage plein ou bloqué */ } };

  const origFetch = window.fetch.bind(window);
  window.fetch = async (u, o) => {
    const st = performance.now();
    const url = String((u && u.url) || u).replace(/apikey=[^&]+/, 'apikey=…').slice(0, 180);
    if (/open-meteo\.com\//.test(url)) try { omAdd(String((u && u.url) || u)); } catch { /* URL illisible */ }
    try {
      const r = await origFetch(u, o);
      const ms = Math.round(performance.now() - st);
      if (!r.ok) push('http ' + r.status, [url, ms + ' ms']);
      else if (ms > 4000) push('lent', [url, ms + ' ms']);
      return r;
    } catch (e) { push('réseau', [url, e.message]); throw e; }
  };

  LOG.text = () => {
    const tasks = [...LOG.tasks.values()].map((t) => `  ${t.name} : ${t.state}${t.ms != null ? ` (${(t.ms / 1000).toFixed(1)} s)` : ''}${t.err ? ' — ' + t.err : ''}`).join('\n');
    return `Aéro Météo Ouest — journal\nDate : ${new Date().toISOString()}\nPage : ${location.href.split('?')[0]}\nNavigateur : ${navigator.userAgent}\nÉcran : ${innerWidth}×${innerHeight}\nEn ligne : ${navigator.onLine}\n${LOG.omText()}\n\nChargements :\n${tasks}\n\nMessages :\n${LOG.lines.join('\n')}\n`;
  };
  LOG.download = () => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([LOG.text()], { type: 'text/plain;charset=utf-8' }));
    a.download = `journal-aero-meteo-ouest-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-')}.txt`;
    document.body.appendChild(a); a.click(); a.remove();
  };

  // ---------- Indicateur de chargement ----------
  let bar = null, timer = null;
  const QUIET = /^(Balises vent|Fiches escale|Vigilance|Préparation de vol)/;   // utiles mais pas indispensables au vol
  const SLOW = 20000;
  function ensureBar() {
    if (bar || !document.body) return bar;
    bar = document.createElement('div');
    bar.id = 'loadbar';
    bar.hidden = true;
    document.body.appendChild(bar);
    bar.addEventListener('click', (e) => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.retry) [...LOG.tasks.values()].filter((t) => t.retry && !QUIET.test(t.name) && (t.state === 'erreur' || performance.now() - t.start > SLOW) && t.state !== 'ok').forEach((t) => LOG.task(t.name, t.retry));
      if (b.dataset.log) LOG.download();
      if (b.dataset.close) { bar.hidden = true; [...LOG.tasks.values()].forEach((t) => { if (t.state !== 'en cours') t.seen = true; }); }
    });
    return bar;
  }
  // erreur technique (« 404 data/live/x.json », « Failed to fetch »…) -> phrase de pilote ; le détail reste dans le journal
  const humanErr = (e) => (/\b(40[34]|5\d\d)\b|fetch|network|load failed|timeout|délai|abort|hors ligne|offline/i.test(String(e || '')) ? 'indisponible pour l\'instant' : 'erreur de chargement');
  console.assert(humanErr('404 data/live/status.json?t=1') === 'indisponible pour l\'instant' && humanErr('TypeError: Failed to fetch') === 'indisponible pour l\'instant'
    && humanErr('x is undefined') === 'erreur de chargement', 'humanErr');
  function render() {
    if (!ensureBar()) return;
    const now = performance.now();
    const list = [...LOG.tasks.values()];
    // la barre ne parle que de ce qui compte pour le vol ; le reste allume une pastille sur « Signaler un problème »
    const quiet = (t) => QUIET.test(t.name);
    const lb = document.getElementById('btn-log'), nq = list.filter((t) => quiet(t) && t.state === 'erreur').length;
    if (lb) { lb.dataset.issues = nq || ''; lb.title = nq ? `${nq} chargement(s) secondaire(s) en échec : voir le journal` : 'Quelque chose ne marche pas ? Journal des erreurs et contact'; }
    const run = list.filter((t) => t.state === 'en cours' && !quiet(t) && now - t.start > 2500);   // pas de clignotement pour un chargement rapide
    const bad = list.filter((t) => !t.seen && !quiet(t) && (t.state === 'erreur' || (t.state === 'en cours' && now - t.start > SLOW)));
    if (!run.length && !bad.length) {   // le minuteur continue tant qu'un chargement est en cours (sinon un chargement lent ne serait jamais signalé)
      bar.hidden = true; if (!list.some((t) => t.state === 'en cours')) { clearInterval(timer); timer = null; } return;
    }
    bar.hidden = false;
    const runTxt = run.length ? `<span class="spin"></span> Chargement : ${run.map((t) => `${t.name} <i>${Math.round((now - t.start) / 1000)} s</i>`).join(' · ')}` : '';
    const h = (x) => String(x).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);   // messages d'erreur : jamais lus comme du HTML
    const pourquoi = [...new Set(bad.map((t) => (t.state === 'erreur' ? humanErr(t.err) : 'ne répond pas')))].join(', ');
    bar.innerHTML = `${runTxt}${bad.length ? `<div class="lb-bad"><span title="${h(bad.map((t) => t.err || '').join(' · '))}">⚠️ <b>${h(bad.map((t) => t.name).join(', '))}</b> : ${pourquoi}</span>${bad.some((t) => t.retry) ? '<button data-retry="1">Réessayer</button>' : ''}<button data-log="1" title="Télécharger le journal des erreurs">Journal</button><button data-close="1">Fermer</button></div>` : ''}`;
    bar.classList.toggle('has-bad', !!bad.length);
  }
  /** Suit un chargement : LOG.task('METAR', () => promesse). La fonction peut être relancée (« Réessayer »). */
  LOG.task = (name, fn) => {
    const t = { name, state: 'en cours', start: performance.now(), retry: fn, seen: false };
    LOG.tasks.set(name, t);
    if (!timer) timer = setInterval(render, 1000);
    render();
    let p;
    try { p = Promise.resolve(fn()); } catch (e) { p = Promise.reject(e); }
    return p.then((v) => { t.state = 'ok'; t.ms = performance.now() - t.start; push('ok', [name, Math.round(t.ms) + ' ms']); render(); return v; },
      (e) => { t.state = 'erreur'; t.err = (e && e.message) || String(e); t.ms = performance.now() - t.start; push('ERREUR', [name, e]); render(); });
  };
})();
