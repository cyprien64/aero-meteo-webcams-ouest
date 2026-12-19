/* Carnet de vol en ligne (Supabase) : chargé au premier clic sur « Mon carnet » (extras.js), après lib/supabase.
 * Connexion par lien reçu par e-mail, puis TOTP obligatoire : la base ne répond qu'en aal2 (voir supabase/migrations).
 * Tout l'affichage passe par textContent (jamais innerHTML). Le carnet local (profils pilotes) n'est jamais lu ni envoyé ici. */
(() => {
  'use strict';
  const COLS = ['flight_date', 'registration', 'dep', 'arr', 'block_off', 'block_on', 'landings', 'night', 'remark'];
  const HEAD = ['Date', 'Immat.', 'Départ', 'Arrivée', 'Bloc début (UTC)', 'Bloc fin (UTC)', 'Att.', 'Nuit', 'Remarque'];
  const localToday = () => new Date(Date.now() - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 10);

  // mêmes règles que les CHECK de la table (message clair avant l'envoi ; la base refuse de toute façon)
  function checkFlight(f, today = localToday()) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(f.flight_date) || f.flight_date < '1990-01-01' || f.flight_date > today) return 'Date : entre 1990 et aujourd\'hui.';
    if (!/^[A-Z0-9-]{2,10}$/.test(f.registration)) return 'Immatriculation : 2 à 10 caractères (lettres, chiffres, tiret).';
    if (!/^[A-Z]{4}$/.test(f.dep) || !/^[A-Z]{4}$/.test(f.arr)) return 'Départ et arrivée : code OACI de 4 lettres.';
    if (!/^\d{2}:\d{2}$/.test(f.block_off) || !/^\d{2}:\d{2}$/.test(f.block_on) || f.block_on <= f.block_off) return 'Heure bloc de fin après celle de début (UTC, même jour).';
    if (!Number.isInteger(f.landings) || f.landings < 0 || f.landings > 50) return 'Atterrissages : 0 à 50.';
    if (typeof f.remark !== 'string' || f.remark.length > 500) return 'Remarque : 500 caractères au plus.';
    return '';
  }
  // CSV pour Excel français (;) ; une cellule qui commence par = + - @ est neutralisée (injection de formule)
  const csvCell = (v) => { let s = v == null ? '' : String(v); if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`; return /[";\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const toCsv = (rows) => [HEAD, ...rows.map((r) => COLS.map((c) => (c === 'night' ? (r[c] ? 'oui' : 'non') : r[c])))].map((r) => r.map(csvCell).join(';')).join('\r\n');

  const okF = { flight_date: '2026-12-01', registration: 'F-HAFF', dep: 'LFBP', arr: 'LFBZ', block_off: '09:00', block_on: '10:05', landings: 1, night: false, remark: '' };
  console.assert(checkFlight(okF, '2026-12-17') === '', 'carnet : vol valide');
  console.assert(checkFlight({ ...okF, dep: 'lfbp' }, '2026-12-17') && checkFlight({ ...okF, block_on: '08:00' }, '2026-12-17') && checkFlight({ ...okF, landings: 51 }, '2026-12-17')
    && checkFlight({ ...okF, flight_date: '2026-12-18' }, '2026-12-17') && checkFlight({ ...okF, flight_date: '1989-12-31' }, '2026-12-17') && checkFlight({ ...okF, remark: 'x'.repeat(501) }, '2026-12-17')
    && checkFlight({ ...okF, registration: 'F-HAFFXXXXXX' }, '2026-12-17'), 'carnet : valeurs fausses refusées');
  console.assert(toCsv([{ ...okF, remark: '=CMD()', night: true }]).split('\r\n')[1] === "2026-12-01;F-HAFF;LFBP;LFBZ;09:00;10:05;1;oui;'=CMD()", 'carnet : CSV et formule neutralisée');
  console.assert(csvCell('a;"b"') === '"a;""b"""', 'carnet : CSV guillemets');

  // construit un élément ; les chaînes deviennent des nœuds texte (aucune interprétation HTML)
  const h = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
  let sb = null, dlg = null, body = null, msg = null, email = '';
  const say = (t) => { msg.textContent = t || ''; };
  // pas de réponse de Supabase (réseau, ou projet gratuit mis en pause après une semaine sans activité) : message clair plutôt que « Failed to fetch »
  const offline = (t) => /failed to fetch|load failed|networkerror|network request failed|timed? ?out|\b5\d\d\b/i.test(t);
  console.assert(offline('TypeError: Load failed') && offline('Failed to fetch') && !offline('Invalid TOTP code entered'), 'carnet : erreur réseau reconnue');
  const fail = (e) => { const t = String((e && e.message) || e); say(offline(t) ? 'Le carnet ne répond pas. Vérifie ta connexion. Si elle marche, la base est peut-être en pause (sans activité pendant une semaine) : préviens l\'administrateur du club, qui la relance depuis supabase.com sans perte de données.' : `Erreur : ${t}`); };

  function open() {
    const cfg = window.AWW_SUPABASE || {};
    if (!window.supabase || !cfg.url || !cfg.key) return;
    if (!sb) sb = window.supabase.createClient(cfg.url, cfg.key, { auth: { flowType: 'pkce', persistSession: true, storageKey: 'sb-carnet-auth' } });
    if (!dlg) {
      body = h('div'); msg = h('p', { className: 'carnet-msg', role: 'status' });
      dlg = h('dialog', { id: 'carnet-dlg', className: 'box glass' },
        h('div', { className: 'row' }, h('h3', { textContent: 'Mon carnet de vol en ligne' }), h('button', { className: 'btn', textContent: 'Fermer', onclick: () => dlg.close() })), msg, body);
      document.body.append(dlg);
    }
    if (!dlg.open) dlg.showModal();
    render();
  }

  // un seul affichage à la fois : deux appels rapprochés créeraient deux facteurs TOTP (QR code différent de celui validé).
  // Pas d'écoute de onAuthStateChange : le rafraîchissement du jeton effacerait la saisie ; getSession attend le retour du lien e-mail.
  let busy = null;
  const render = () => busy || (busy = draw().catch(fail).finally(() => { busy = null; }));
  async function draw() {
    say('');
    const { data: { session } } = await sb.auth.getSession();
    if (!session) return body.replaceChildren(...loginView());
    const { data: lvl, error } = await sb.auth.mfa.getAuthenticatorAssuranceLevel();
    if (error) return fail(error);
    if (lvl.currentLevel !== 'aal2') return body.replaceChildren(...await totpView());
    body.replaceChildren(...await bookView(session));
  }

  const logout = () => h('button', { className: 'btn', textContent: 'Se déconnecter', onclick: () => sb.auth.signOut().then(render, fail) });

  // shortcut: e-mail de Supabase par défaut = un lien, sans code (modèle modifiable seulement avec un SMTP à soi) ; le lien doit s'ouvrir dans le navigateur qui l'a demandé (PKCE)
  // App Mac (bridge.js, window.AWW_APP) : le lien s'ouvrirait dans Safari, sans la clé PKCE gardée par l'app ; le pilote le copie et le colle dans l'app.
  function loginView() {
    const mail = h('input', { type: 'email', autocomplete: 'email', required: true, value: email, placeholder: 'adresse e-mail' });
    const app = !!window.AWW_APP, link = h('input', { type: 'url', placeholder: 'lien copié depuis l\'e-mail' });
    return [h('p', { textContent: 'Réservé aux pilotes invités. Un lien de connexion est envoyé par e-mail, puis l\'application d\'authentification (TOTP) est demandée.' }),
      h('label', {}, 'E-mail ', mail),
      h('button', { className: 'btn', textContent: 'Recevoir le lien de connexion', onclick: () => { email = mail.value.trim(); if (!email) return say('Saisir l\'e-mail.');
        // shouldCreateUser: false : ce formulaire ne crée jamais de compte, même si les inscriptions étaient ouvertes par erreur
        sb.auth.signInWithOtp({ email, options: { shouldCreateUser: false, emailRedirectTo: location.origin + location.pathname } }).then(({ error }) => (error ? fail(error)
          : say(app ? 'E-mail envoyé. Ne clique pas sur le lien : dans Mail, clic droit sur le lien, « Copier le lien », puis colle-le ci-dessous.'
            : 'E-mail envoyé : ouvre le lien reçu sur cet appareil, dans ce même navigateur (Safari sur iPhone, pas l\'icône de l\'écran d\'accueil).')), fail); } }),
      ...(app ? [h('label', {}, 'Lien reçu ', link), h('button', { className: 'btn', textContent: 'Se connecter avec ce lien', onclick: () => linkLogin(link.value).then(render, fail) })] : [])];
  }

  // lien collé dans l'app : seulement l'adresse de vérification du projet (l'app ne suit jamais une autre adresse) ;
  // suivi sans redirection (bridge.js) pour lire le code de retour, échangé avec la clé PKCE restée dans l'app
  const verifyLink = (raw, base) => { try { const u = new URL(String(raw).trim()); return u.origin === new URL(base).origin && u.pathname === '/auth/v1/verify' && u.searchParams.has('token') ? u.href : null; } catch { return null; } };
  console.assert(verifyLink(' https://p.supabase.co/auth/v1/verify?token=pkce_1&type=magiclink ', 'https://p.supabase.co') === 'https://p.supabase.co/auth/v1/verify?token=pkce_1&type=magiclink'
    && !verifyLink('https://p.supabase.co.autre.example/auth/v1/verify?token=1', 'https://p.supabase.co') && !verifyLink('https://p.supabase.co/rest/v1/flights?token=1', 'https://p.supabase.co')
    && !verifyLink('https://p.supabase.co/auth/v1/verify', 'https://p.supabase.co') && !verifyLink('pas un lien', 'https://p.supabase.co'), 'carnet : lien de connexion collé');
  async function linkLogin(raw) {
    const url = verifyLink(raw, window.AWW_SUPABASE.url);
    if (!url) throw new Error('Colle le lien entier reçu par e-mail (clic droit sur le lien, « Copier le lien »).');
    const r = await fetch(url, { redirect: 'manual' });
    const code = new URL(r.headers.get('location') || '', url).searchParams.get('code');
    if (!code) throw new Error('Lien expiré ou déjà utilisé : redemande un lien.');
    const { error } = await sb.auth.exchangeCodeForSession(code);
    if (error) throw error;
  }

  async function totpView() {
    const { data, error } = await sb.auth.mfa.listFactors();
    if (error) { fail(error); return [logout()]; }
    const code = h('input', { inputMode: 'numeric', autocomplete: 'one-time-code', maxLength: 6, placeholder: '6 chiffres' });
    let factor = (data.totp || [])[0], intro = [h('p', { textContent: 'Double authentification : saisir le code à 6 chiffres de l\'application d\'authentification.' })];
    if (!factor) {
      // première connexion : on repart d'un facteur neuf (un essai abandonné laisse un facteur non vérifié)
      for (const f of (data.all || []).filter((x) => x.factor_type === 'totp' && x.status !== 'verified')) await sb.auth.mfa.unenroll({ factorId: f.id });
      const en = await sb.auth.mfa.enroll({ factorType: 'totp' });
      if (en.error) { fail(en.error); return [logout()]; }
      factor = en.data;
      intro = [h('p', { textContent: 'Première connexion : scanner ce QR code avec une application d\'authentification (TOTP), puis saisir le code affiché.' }),
        h('img', { src: en.data.totp.qr_code, alt: 'QR code TOTP', width: 180, height: 180 }),
        h('p', { textContent: `Ou saisir la clé à la main : ${en.data.totp.secret}` })];
    }
    return [...intro, code,
      h('button', { className: 'btn', textContent: 'Valider', onclick: () => sb.auth.mfa.challengeAndVerify({ factorId: factor.id, code: code.value.trim() }).then(({ error: e }) => (e ? fail(e) : render()), fail) }),
      logout()];
  }

  async function bookView(session) {
    const { data: rows, error } = await sb.from('flights').select(`id,${COLS.join(',')}`).order('flight_date', { ascending: false }).order('block_off', { ascending: false });
    if (error) { fail(error); return [logout()]; }
    const inp = {
      flight_date: h('input', { type: 'date', min: '1990-01-01', max: localToday(), value: localToday() }),
      registration: h('input', { maxLength: 10, placeholder: 'F-XXXX', autocapitalize: 'characters' }),
      dep: h('input', { maxLength: 4, placeholder: 'LFBP', autocapitalize: 'characters' }), arr: h('input', { maxLength: 4, placeholder: 'LFBP', autocapitalize: 'characters' }),
      block_off: h('input', { type: 'time' }), block_on: h('input', { type: 'time' }),
      landings: h('input', { type: 'number', min: 0, max: 50, value: 1 }), night: h('input', { type: 'checkbox' }), remark: h('input', { maxLength: 500 }),
    };
    const add = () => {
      const up = (k) => inp[k].value.trim().toUpperCase();
      const f = { flight_date: inp.flight_date.value, registration: up('registration'), dep: up('dep'), arr: up('arr'), block_off: inp.block_off.value.slice(0, 5), block_on: inp.block_on.value.slice(0, 5),
        landings: Number(inp.landings.value), night: inp.night.checked, remark: inp.remark.value.trim() };
      const bad = checkFlight(f);
      if (bad) return say(bad);
      sb.from('flights').insert(f).then(({ error: e }) => (e ? fail(e) : render()), fail);
    };
    const del = (id) => () => { if (confirm('Supprimer ce vol ?')) sb.from('flights').delete().eq('id', id).then(({ error: e }) => (e ? fail(e) : render()), fail); };
    const csv = () => {
      const a = h('a', { href: URL.createObjectURL(new Blob(['﻿' + toCsv(rows)], { type: 'text/csv;charset=utf-8' })), download: `carnet-${localToday()}.csv` });
      a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    };
    const wipe = () => {
      if (!confirm('Supprimer TOUS mes vols du carnet en ligne ? Faire d\'abord l\'export CSV : c\'est définitif.') || prompt('Pour confirmer, écrire SUPPRIMER') !== 'SUPPRIMER') return;
      sb.from('flights').delete().eq('user_id', session.user.id).then(({ error: e }) => (e ? fail(e) : render().then(() => say('Tous vos vols ont été supprimés. Pour supprimer aussi le compte, le demander à l\'administrateur du site.'))), fail);
    };
    const table = h('table', { className: 'carnet-table' }, h('thead', {}, h('tr', {}, ...HEAD.map((t) => h('th', { textContent: t })), h('th'))),
      h('tbody', {}, ...rows.map((r) => h('tr', {}, ...COLS.map((c) => h('td', { textContent: c === 'night' ? (r[c] ? 'oui' : '') : String(r[c] ?? '').slice(0, c === 'block_off' || c === 'block_on' ? 5 : 500) })),
        h('td', {}, h('button', { className: 'btn', textContent: 'Supprimer', onclick: del(r.id) }))))));
    return [h('p', { textContent: `Connecté : ${session.user.email || ''} — ${rows.length} vol(s).` }),
      h('div', { className: 'row carnet-form' }, ...COLS.map((c, i) => h('label', {}, `${HEAD[i]} `, inp[c])), h('button', { className: 'btn', textContent: 'Ajouter le vol', onclick: add })),
      h('div', { className: 'carnet-wrap' }, table),
      h('div', { className: 'row' }, h('button', { className: 'btn', textContent: 'Exporter en CSV', onclick: csv }), h('button', { className: 'btn', textContent: 'Supprimer toutes mes données', onclick: wipe }), logout())];
  }

  window.AWW_CARNET = { open, checkFlight, toCsv };
})();
