/* Outils partagés entre la préparation de vol (prepavol.js) et la carte du nouveau graphisme (redesign/carte.js), qui les lit sans charger toute la préparation :
   fermeture par NOTAM, horaires du service (rubrique ATS de la VAC), prévision des terrains publiée par la collecte (adwx.json). Fonctions pures, déplacées telles quelles de prepavol.js. */
(function () {
  const pad = (n) => String(n).padStart(2, '0');
  const isClosure = (n) => /^(FA|MR)LC$/.test(n.q || '') || (!/^MX/.test(n.q || '') && /\b(AD|RWY|AERODROME|PISTE)\b/i.test(n.e || '') && /\b(CLSD|CLOSED|FERMEE?|FERMÉE?)\b/i.test(n.e || ''));
  // créneaux simples d'un NOTAM (« 2000-0700 », « MON-FRI 1800-2000 », « H24 ») : { J jours ou null, L [[a, b] minutes] } ; null : pas lu, donc compté toute la journée
  const SEM = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];
  function creneauxNotam(d) {
    const j = `(?:${SEM.join('|')})`, m = new RegExp(`^(?:(?:DAILY|DLY) )?(?:(${j}(?:[-, ]+${j})*) )?(H24|\\d{4}-\\d{4}(?:[ ,]+\\d{4}-\\d{4})*)$`).exec(String(d || '').toUpperCase().replace(/\s+/g, ' ').replace(/ ?- ?/g, '-').trim()); if (!m) return null;
    let J = null; if (m[1]) { J = new Set(); const T = m[1].match(/[A-Z]{3}|-/g).map((x) => (x === '-' ? '-' : SEM.indexOf(x))); T.forEach((x, i) => { if (x === '-') for (let q = T[i - 1]; q !== T[i + 1]; q = (q + 1) % 7) J.add(q); else J.add(x); }); }
    return { J, L: m[2] === 'H24' ? [[0, 1440]] : m[2].match(/\d{4}-\d{4}/g).map((x) => { const a = +x.slice(0, 2) * 60 + +x.slice(2, 4), b = +x.slice(5, 7) * 60 + +x.slice(7); return [a, b === 1439 ? 1440 : b <= a ? b + 1440 : b]; }) };
  }
  // NOTAM en vigueur à cette heure, à une demi-heure près, créneaux compris
  const notamAt = (n, when) => {
    const t = when.getTime(), a = t - 1800e3, b = t + 1800e3; if (Date.parse(n.from) > b || Date.parse(n.to) < a) return false;
    const c = n.d ? creneauxNotam(n.d) : null, j0 = Math.floor(t / 864e5) * 864e5;
    return !c || [-1, 0, 1].some((k) => { const j = j0 + k * 864e5; return (!c.J || c.J.has(new Date(j).getUTCDay())) && c.L.some(([x, y]) => j + x * 6e4 <= b && j + y * 6e4 >= a); });
  };
  // fermeture d'une seule piste, et pas celle du calcul (nom « 09L » ou « 09 », herbe ou non) : son nom ; '' : celle du calcul, tout le terrain, ou texte pas sûr
  function autrePiste(n, nom, herbe) {
    const e = String(n.e || '').toUpperCase(), P = [...e.matchAll(/\bRWY\s*(\d{2}[LRC]?)\b(?:\s*\/\s*(\d{2}[LRC]?)\b)?|\b(\d{2}[LRC]?)\s*\/\s*(\d{2}[LRC]?)\b/g)]; if (!/^MR/.test(n.q || '') || !nom || !P.length || /\b(AD|AERODROME)\b/.test(e) || (/\bUNPAVED\b/.test(e) && /\bPAVED\b/.test(e)) || P.some((x) => x[3] && Math.abs(Math.abs(+x[3].slice(0, 2) - +x[4].slice(0, 2)) - 18))) return '';   // revêtue et en herbe citées, ou une date prise pour une piste : pas sûr
    const proche = (x) => { const d = Math.abs(+x.slice(0, 2) - +nom.slice(0, 2)) % 36; return Math.min(d, 36 - d) <= 1 && (!x[2] || !nom[2] || x[2] === nom[2]); }, sol = /\bUNPAVED\b/.test(e) ? true : /\bPAVED\b/.test(e) ? false : null;
    return P.some((x) => x.slice(1).filter(Boolean).some(proche)) && (sol == null || herbe == null || sol === herbe) ? '' : P[0][0].replace(/^RWY\s*/, '');
  }
  console.assert((() => { const N = (d, o) => ({ q: 'FALC', from: '2026-11-02T00:00Z', to: '2026-12-14T07:00Z', d, ...o }), f = (d, t) => notamAt(N(d), new Date(`2026-11-${t}Z`)), r = (e, nom, h) => autrePiste({ q: 'MRLC', e }, nom, h);   // le 23 novembre 2026 est un lundi
    return !f('2000-0700', '23T10:00') && f('2000-0700', '23T19:40') && f('2000-0700', '23T07:20') && f('2000-0700', '24T02:00') && f(null, '23T10:00') && f('MON-FRI 1800-2000', '23T19:00') && !f('MON-FRI 1800-2000', '28T19:00') && f('MON-FRI 2200-0200', '28T01:00') && !f('MON-FRI 2200-0200', '29T01:00') && f('MON-FRI H24', '23T10:00') && f('SS PLUS30-SR MINUS30', '23T10:00') && f('NOV 23 1000-1100', '23T18:00') && !f('0700-1100 1300-1600', '23T12:00') && !f('0700-1100 1300-1600', '23T18:00') && !f('H24', '01T10:00')
      && r('UNPAVED RWY 09R/27L CLOSED.', '09L', false) === '09R/27L' && r('UNPAVED RWY 03/21 CLSD', '03', false) === '03/21' && r('UNPAVED RWY 03/21 CLSD', '03', true) === '' && r('RWY 13/31 CLSD', '31', false) === '' && r('RWY 13/31 CLSD', '30', false) === '' && r('RWY 20 CLSD', '02', false) === '20' && r('RWY 09R/27L AND 09L/27R CLSD', '27R', false) === '' && r('AERODROME CLSD RWY 04/22', '09', false) === '' && r('RWY CLOSED', '09', false) === '' && r('PAVED RWY 09L/27R CLSD, USE UNPAVED RWY 09R/27L', '09L', false) === '' && r('RWY CLSD DUE WIP UNTIL 12/12', '09', false) === '' && r('RWY 13/31 CLSD UNTIL 12/12', '09', false) === ''; })(), 'NOTAM de fermeture : créneaux et piste');
  const isSummer = (d) => /\+2/.test(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Paris', timeZoneName: 'shortOffset' }).format(d));
  console.assert(isSummer(new Date(Date.UTC(2026, 6, 1))) && !isSummer(new Date(Date.UTC(2026, 0, 1))), 'isSummer');
  function atsHours(v) {
    const txt = (v && v.infos) || '', blk = (txt.split(/Location :1 -/)[1] || '').split(/ATS :2 -/)[0];
    if (!blk || /\bH\s?24\b/.test(blk)) return null;
    return { blk, shift: /HOR ETE : -1HR/.test(txt), ppr: /PPR/.test(blk) };
  }
  function outsideHoursWide(v, when) {   // ancien calcul (plage la plus large de la saison) : secours si le texte n'est pas compris par jour
    const h = atsHours(v); if (!h) return null;
    const summer = isSummer(when), lines = h.blk.split('\n').filter((l) => !/^MIL\b/.test(l.trim()));
    const seasonal = lines.some((l) => /^(ETE|HIV)\b/.test(l.trim()));
    const use = seasonal ? lines.filter((l) => l.trim().startsWith(summer ? 'ETE' : 'HIV')) : lines;
    const rg = use.flatMap((l) => [...l.matchAll(/\b([0-2]\d)([0-5]\d)-([0-2]\d)([0-5]\d)\b/g)].map((m) => [+m[1] * 60 + +m[2], +m[3] * 60 + +m[4]]));
    if (!rg.length) return null;
    const off = !seasonal && h.shift && summer ? -60 : 0, lo = Math.min(...rg.map((r) => r[0])) + off, hi = Math.max(...rg.map((r) => r[1])) + off;
    const t = when.getUTCHours() * 60 + when.getUTCMinutes(), hm = (x) => `${pad(Math.floor(x / 60))}${pad(x % 60)}`;
    return t < lo || t > hi ? { win: `${hm(lo)}-${hm(hi)} UTC`, ppr: h.ppr, wide: true } : null;
  }

  // ---------- horaires selon le jour : LUN-VEN / SAM, DIM et JF / sauf JF / non assuré / du 15/04 au 15/09 / 01/01 et 25/12 fermé
  // jours fériés français (fixes + Pâques, Ascension, Pentecôte) -> Set de 'MM-DD'
  function frHolidays(y) {
    const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30,
      i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451), mo = Math.floor((h + l - 7 * m + 114) / 31), da = ((h + l - 7 * m + 114) % 31) + 1;
    const easter = Date.UTC(y, mo - 1, da), md = (t) => new Date(t).toISOString().slice(5, 10);
    return new Set(['01-01', '05-01', '05-08', '07-14', '08-15', '11-01', '11-11', '12-25', md(easter + 864e5), md(easter + 39 * 864e5), md(easter + 50 * 864e5)]);
  }
  console.assert(frHolidays(2026).has('04-06') && frHolidays(2026).has('05-14') && frHolidays(2026).has('05-25') && frHolidays(2027).has('03-29') && !frHolidays(2026).has('04-05'), 'frHolidays (Pâques 2026 = 5 avril, 2027 = 28 mars)');
  const DAY_RE = /\b(LUN|MAR|MER|JEU|VEN|SAM|DIM|MON|TUE|WED|THU|FRI|SAT|SUN)\b(?:\s*-\s*\b(LUN|MAR|MER|JEU|VEN|SAM|DIM|MON|TUE|WED|THU|FRI|SAT|SUN)\b)?/g;
  const dayIdx = (t) => { const i = ['LUN', 'MAR', 'MER', 'JEU', 'VEN', 'SAM', 'DIM'].indexOf(t); return i >= 0 ? i : ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'].indexOf(t); };
  function daysIn(txt) {   // 0 = lundi … 6 = dimanche, 7 = jour férié
    const out = new Set(), core = txt.replace(/(sauf|except)\s+(public\s+)?(JF|HOL)\b/gi, '');
    for (const m of core.matchAll(DAY_RE)) { const a = dayIdx(m[1]), b = m[2] ? dayIdx(m[2]) : a; for (let k = a; ; k = (k + 1) % 7) { out.add(k); if (k === b) break; } }
    if (/\b(JF|HOL)\b/.test(core)) out.add(7);
    return out;
  }
  console.assert([...daysIn('SAM, DIM et JF / SAT, SUN and HOL')].sort().join() === '5,6,7' && [...daysIn('LUN-VEN sauf JF')].sort().join() === '0,1,2,3,4' && [...daysIn('VEN-LUN')].sort().join() === '0,4,5,6', 'daysIn');
  // texte ATS -> { R: {jour: [[début, fin] min UTC]}, C: {jour: 'fermé' | 'PPR'}, shut: Set 'MM-DD', any } pour la date « when »
  // « ETE / SUM : … HIV / WIN : … » sur une ligne : ne garder que la saison de « when » (null = ligne de l'autre saison) ; « (ETE : -1 HR) » ignoré
  function seasonPart(line, summer) {
    const iE = line.search(/\b(?:ETE|SUM)\b[^:()]{0,8}:(?!\s*-\s*1)/), iH = line.search(/\b(?:HIV|WIN)\b[^:()]{0,8}:(?!\s*-\s*1)/);
    if (iE < 0 && iH < 0) return line;
    if (iE >= 0 && iH >= 0) return summer ? line.slice(iE, iH > iE ? iH : undefined) : line.slice(iH, iE > iH ? iE : undefined);
    return iE >= 0 ? (summer ? line.slice(iE) : null) : (summer ? null : line.slice(iH));
  }
  console.assert(seasonPart('AFIS : ETE / SUM : VEN-DIM : 0800-1000', false) === null && seasonPart(' HIV / WIN : SAM-DIM : 1200-1530.', false).startsWith('HIV')
    && seasonPart('ETE / SUM : 0700-1600, HIV / WIN : 0800-1600.', true) === 'ETE / SUM : 0700-1600, ' && seasonPart('HOR : 0400-2200 (ETE / SUM : -1 HR)', true) === 'HOR : 0400-2200 (ETE / SUM : -1 HR)', 'seasonPart');
  function hoursByDay(blk, when) {
    const R = {}, C = {}, shut = new Set(), md = when.toISOString().slice(5, 10), mdv = (x) => x.slice(3, 5) + '-' + x.slice(0, 2);
    const closedRe = /non assuré|not provided|fermé|closed/i, SEG = /(?<=\d{4}\s*)[,;.]?\s*(?=(?:LUN|MAR|MER|JEU|VEN|SAM|DIM|MON|TUE|WED|THU|FRI|SAT|SUN)\b)/;
    let inPeriod = true, any = false;
    for (const raw of blk.split('\n')) {
      const line = (seasonPart(raw, isSummer(when)) || '').trim(); if (!line || /^MIL\b|\b(TEL|FAX|E-?mail)\b|bureau|office hours/i.test(line)) continue;
      const per = line.match(/du (\d\d\/\d\d) au (\d\d\/\d\d)/);
      if (per) { const a = mdv(per[1]), b = mdv(per[2]); inPeriod = a <= b ? md >= a && md <= b : md >= a || md <= b; }
      if (!inPeriod) continue;
      const paren = [...line.matchAll(/\(([^)]*)\)/g)].map((m) => m[1]);
      let lastDays = new Set();
      // « LUN-VEN : 0700-1700, SAM-DIM et JF : 0800-1100 » : un segment par groupe de jours placé après des heures
      for (const seg of line.replace(/\([^)]*\)/g, ' ').split(SEG)) {
        const times = [...seg.matchAll(/\b([0-2]\d)([0-5]\d)\s*-\s*([0-2]\d)([0-5]\d)\b/g)].map((m) => [+m[1] * 60 + +m[2], +m[3] * 60 + +m[4]]);
        const dates = [...seg.matchAll(/\b(\d\d)\/(\d\d)\b/g)];
        if (!times.length && dates.length && closedRe.test(seg) && !per) { dates.forEach((m) => shut.add(`${m[2]}-${m[1]}`)); any = true; continue; }
        let days = daysIn(per ? seg.split(':').slice(1).join(':') : seg);
        if (!days.size && times.length) days = new Set([0, 1, 2, 3, 4, 5, 6, 7]);
        if (!days.size) continue;
        any = true; lastDays = days;
        if (times.length) days.forEach((d) => { if (!C[d]) (R[d] = R[d] || []).push(...times); });
        else if (closedRe.test(seg)) days.forEach((d) => { C[d] = 'fermé'; delete R[d]; });
        else if (/PPR|sur demande|on request|O\/R/i.test(seg)) days.forEach((d) => { if (!R[d]) C[d] = 'sur PPR'; });
      }
      // « (HIV / WIN , JF / public HOL : non assuré) » : jours entre parenthèses fermés ; HIV en hiver -> les jours de la ligne aussi
      for (const p of paren) if (closedRe.test(p)) {
        const pd = daysIn(p); if (/\b(HIV|WIN)\b/.test(p) && !isSummer(when)) lastDays.forEach((d) => pd.add(d));
        pd.forEach((d) => { C[d] = 'fermé'; delete R[d]; });
      }
    }
    return { R, C, shut, any };
  }
  const LBL_DAY = ['lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi', 'dimanche', 'jour férié'];
  // texte d'horaires -> null si « when » est dedans, sinon { win, ppr, day, closed } ; undefined si le texte n'est pas compris par jour
  function hoursCheck(blk, shift, when, ppr = false) {
    const P = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Paris', weekday: 'short', month: '2-digit', day: '2-digit' }).formatToParts(when), get = (t) => (P.find((x) => x.type === t) || {}).value;
    const wd = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].indexOf(get('weekday')), mdd = `${get('month')}-${get('day')}`, hol = frHolidays(when.getUTCFullYear()).has(mdd);
    const D = hoursByDay(blk, when); if (!D.any) return undefined;
    const cls = hol && (D.R[7] || D.C[7]) ? 7 : wd, label = hol ? `${LBL_DAY[7]} (${LBL_DAY[wd]})` : LBL_DAY[wd];
    if (D.shut.has(mdd)) return { win: `fermé le ${mdd.slice(3)}/${mdd.slice(0, 2)}`, ppr: false, day: label, closed: true };
    if (D.C[cls]) return { win: `${D.C[cls]} le ${label}`, ppr: D.C[cls] === 'sur PPR', day: label, closed: D.C[cls] === 'fermé' };
    const rg = D.R[cls] || (cls === 7 ? D.R[wd] : null);
    if (!rg) return undefined;
    const off = shift && isSummer(when) ? -60 : 0, t = when.getUTCHours() * 60 + when.getUTCMinutes(), hm = (x) => `${pad(Math.floor(((x % 1440) + 1440) % 1440 / 60))}${pad(((x % 60) + 60) % 60)}`;
    const inside = rg.some(([a, b]) => (b >= a ? t >= a + off && t <= b + off : t >= a + off || t <= b + off));
    return inside ? null : { win: `${rg.map(([a, b]) => `${hm(a + off)}-${hm(b + off)}`).join(', ')} UTC le ${label}`, ppr, day: label };
  }
  function outsideHours(v, when) {
    const h = atsHours(v); if (!h) return null;
    if (/^\s*HX\b/.test(h.blk)) return { win: 'horaires irréguliers (HX), se renseigner', ppr: true, day: '' };
    const r = hoursCheck(h.blk, h.shift, when, h.ppr);
    return r === undefined ? outsideHoursWide(v, when) : r;
  }
  console.assert((() => {
    const V = (blk) => ({ infos: `Location :1 -\n${blk}\nATS :2 -` }), at = (iso) => new Date(iso);
    const ba = V('LUN-VEN : 0700-1700, SAM-DIM et JF : 0800-1100 1215-1700.\nMON-FRI : 0700-1700, SAT-SUN and public HOL: 0800-1100 1215-1700.');
    const ci = V('LUN-JEU / MON-THU : 0700-1700.\nVEN / FRI : 0700-1100, 1300-1700.\nSAM et DIM / SAT and SUN : 1300-1700 (HIV / WIN , JF / public HOL : non assuré / not provided).');
    const dh = V('AFIS - LUN-VEN / MON-FRI : 0830-1100, 1300-1630 sauf JF / except public HOL.\nSAM, DIM et JF : assuré uniquement avec PPR le jour ouvrable précédent avant 1500.');
    const ch = V('AFIS du 15/04 au 15/09 / from 15 APR to 15 SEP : LUN-DIM / MON-SUN : 0800-1800,\ndu 16/09 au 14/04 / from 16 SEP to 14 APR : LUN-VEN / MON-FRI : 0800-1100, 1315-1600,\nSAM, DIM et JF / SAT, SUN and HOL : 0800-1130, 1245-1600.\n01/01 et 25/12 AFIS fermé / 01 JAN and 25 DEC AFIS closed.');
    return !outsideHours(ba, at('2026-11-25T07:30Z')) && outsideHours(ba, at('2026-11-29T07:30Z'))   // mercredi 0730 ouvert, dimanche 0730 fermé
      && outsideHours(ba, at('2026-11-29T11:30Z')) && !outsideHours(ba, at('2026-11-29T13:00Z'))   // pause de midi le dimanche
      && outsideHours(ci, at('2026-11-28T14:00Z')).closed && !outsideHours(ci, at('2026-06-27T14:00Z'))   // samedi : fermé l'hiver, ouvert l'été
      && outsideHours(ci, at('2026-07-14T09:00Z')).closed && !outsideHours(ci, at('2026-07-15T09:00Z'))   // 14 juillet (mardi) fermé, lendemain ouvert
      && outsideHours(dh, at('2026-11-28T10:00Z')).ppr && !outsideHours(dh, at('2026-11-27T10:00Z')) && outsideHours(dh, at('2026-11-11T10:00Z')).ppr   // samedi et 11 novembre : PPR
      && outsideHours(V(' AFIS : ETE / SUM : VEN-DIM/ FRI-SUN : 0800-1000 ; 1130-1630,\n HIV / WIN : SAM-DIM/ SAT-SUN : 1200-1530.'), at('2026-11-28T09:00Z'))   // LFNB : samedi d'hiver 9 h fermé
      && !outsideHours(V(' AFIS : ETE / SUM : VEN-DIM/ FRI-SUN : 0800-1000 ; 1130-1630,\n HIV / WIN : SAM-DIM/ SAT-SUN : 1200-1530.'), at('2026-07-04T09:00Z'))   // samedi d'été 9 h ouvert
      && !outsideHours(ch, at('2026-07-05T17:00Z')) && outsideHours(ch, at('2026-11-29T12:00Z')) && !outsideHours(ch, at('2026-11-29T13:00Z')) && outsideHours(ch, at('2026-12-25T10:00Z')).closed;
  })(), 'outsideHours par jour (LFBA, LFCI, LFDH, LFCH)');

  // prévision horaire des terrains publiée par la collecte GitHub (adwx.json, toutes les 3 h) : même forme qu'une réponse Open-Meteo,
  // pour ne demander à Open-Meteo que les points propres à la route (le quota est par connexion)
  function adwxHourly(file, id) {
    const d = file && file.data && file.data[id]; if (!d) return null;
    const t0 = Date.parse(file.start + 'Z'), h = { time: d[0].map((_, k) => new Date(t0 + k * 36e5).toISOString().slice(0, 13) + ':00') };
    file.vars.forEach((v, i) => { if (v === 'visibility_hm') h.visibility = d[i].map((x) => (x == null ? null : x * 100)); else h[v] = d[i]; });   // visibilité publiée en hectomètres (fichier allégé)
    return h;
  }
  console.assert(adwxHourly({ start: '2026-11-26T00:00', vars: ['visibility_hm'], data: { LFBP: [[95, null]] } }, 'LFBP').visibility.join() === '9500,', 'adwxHourly visibility_hm');
  console.assert((() => { const h = adwxHourly({ start: '2026-11-26T00:00', vars: ['temperature_2m', 'cape'], data: { LFBP: [[5, 6], [0, 10]] } }, 'LFBP'); return h.time[1] === '2026-11-26T01:00' && h.cape[1] === 10 && h.temperature_2m[0] === 5; })(), 'adwxHourly');

  // terrain fermé en ce moment ou dans les 24 h : le texte du NOTAM est recopié, jamais interprété (piste, terrain, restriction partielle)
  function fermetures(list, now) {
    return (list || []).filter((n) => isClosure(n) && !(Date.parse(n.to) < now) && !(Date.parse(n.from) > now + 864e5))
      .map((n) => ({ ref: n.ref, quoi: /^MR/.test(n.q || '') ? 'Piste fermée' : /^FA/.test(n.q || '') ? 'Terrain fermé' : 'Fermeture annoncée', encours: !(Date.parse(n.from) > now), from: n.from, to: n.to, d: n.d || '', txt: (n.efr || n.e || '').replace(/\s+/g, ' ').trim() }))
      .sort((a, b) => b.encours - a.encours);
  }
  console.assert((() => { const t = Date.UTC(2026, 11, 25, 12), N = (o) => ({ ref: 'A1/26', q: 'MRLC', e: 'RWY 13/31 CLSD', from: '2026-12-25T06:00Z', to: '2026-12-26T18:00Z', ...o }), f = (o) => fermetures([N(o)], t)[0];
    return f().quoi === 'Piste fermée' && f().encours && f({ q: 'FALC' }).quoi === 'Terrain fermé' && !f({ from: '2026-12-26T06:00Z' }).encours && !f({ from: '2026-12-27T06:00Z' }) && !f({ to: '2026-12-25T10:00Z' }) && !f({ q: 'MXLC', e: 'TWY A CLSD' }) && !f({ q: 'QOBCE', e: 'CRANE' }) && fermetures(undefined, t).length === 0; })(), 'fermetures');

  // horaires du service pour la fiche : { mot, txt } ou null (dans les horaires, H24, pas de service). Texte illisible : dit, jamais passé sous silence
  function horairesFiche(v, when) {
    const h = atsHours(v); if (!h || /^\W*NIL\b/i.test(h.blk.trim())) return null;
    const o = outsideHours(v, when);
    if (o) return { mot: 'Hors horaires du service', txt: o.win + (o.ppr && !/PPR|HX/.test(o.win) ? ', sur demande (PPR) en dehors' : '') };
    return /\d{4}\s*-\s*\d{4}/.test(h.blk) ? null : { mot: 'Horaires du service non lus', txt: 'voir la carte VAC' };
  }
  console.assert((() => { const V = (blk) => ({ infos: `Location :1 -\n${blk}\nATS :2 -` }), d = (h) => new Date(`2026-11-25T${h}:00Z`), J = V('LUN-VEN : 0700-1700.');
    return horairesFiche(J, d('10')) === null && horairesFiche(J, d('20')).mot === 'Hors horaires du service' && horairesFiche(V('H24'), d('20')) === null && horairesFiche(V('NIL'), d('20')) === null && horairesFiche(V('Voir NOTAM'), d('10')).mot === 'Horaires du service non lus' && horairesFiche(null, d('10')) === null; })(), 'horairesFiche');

  // SIGMET (sigmet.json) : phénomène et niveaux en français, pour l'alerte de route et pour la carte
  const HZ = { TS: 'orages', ICE: 'givrage fort', TURB: 'turbulence forte', MTW: 'ondes orographiques fortes', VA: 'cendres volcaniques', TC: 'cyclone', DS: 'tempête de poussière', SS: 'tempête de sable', RDOACT: 'nuage radioactif' };
  const sigmetWhat = (s) => `${HZ[s.hz] || s.hz}${s.q ? ` (${s.q})` : ''}`, sigmetLvl = (s) => `${s.base ? `de ${s.base} ft` : 'du sol'} à ${s.top ? `${s.top} ft` : 'un niveau non précisé'}`;
  console.assert(sigmetWhat({ hz: 'TURB', q: 'SEV' }) === 'turbulence forte (SEV)' && sigmetWhat({ hz: 'XX' }) === 'XX' && sigmetLvl({ base: 0, top: 6000 }) === 'du sol à 6000 ft' && sigmetLvl({ base: 2000 }) === 'de 2000 ft à un niveau non précisé', 'sigmetWhat, sigmetLvl');

  window.AWW_outils = { sigmetWhat, sigmetLvl, isClosure, notamAt, autrePiste, isSummer, atsHours, hoursCheck, outsideHours, adwxHourly, fermetures, horairesFiche };
})();
