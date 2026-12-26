(function () {
  const A = window.AWW, K = window.AWW_kit;
  if (!A || !K) return;
  const { esc } = A, KEY = 'metarJeuScore';
  const TOK = (s) => [...String(s || '').matchAll(/\S+/g)].map((m) => ({ t: m[0].replace(/=$/, ''), a: m.index, b: m.index + m[0].length }));
  const span = (x) => ({ a: x.a, b: x.b });
  const nfmt = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  const deg = (n) => `${String(n).padStart(3, '0')}°`;
  const celsius = (s) => (s[0] === 'M' ? -Number(s.slice(1)) : Number(s));
  const WX = /^(?:[-+])?(?:VC|MI|BC|PR|DR|BL|SH|TS|FZ)?(?:DZ|RA|SN|SG|IC|PL|GR|GS|UP|BR|FG|FU|VA|DU|SA|HZ|PY|SQ|FC|SS|DS|TS)(?:DZ|RA|SN|SG|IC|PL|GR|GS|UP|BR|FG|FU|VA|DU|SA|HZ|PY|SQ|FC|SS|DS)?$/;

  function analyse(raw) {
    if (typeof raw !== 'string' || !raw.trim()) return [];
    const all = TOK(raw), stop = all.findIndex((x) => x.t === 'RMK'), ts = stop < 0 ? all : all.slice(0, stop);
    const tAt = ts.findIndex((x) => ['NOSIG', 'BECMG', 'TEMPO'].includes(x.t));
    const current = tAt < 0 ? ts : ts.slice(0, tAt);
    const questions = [];
    const add = (key, label, answer, refs, wrong) => questions.push({ key, label, answer, spans: refs.map(span), wrong });
    const windAt = current.findIndex((x) => /^(?:VRB|\d{3})\d{2,3}(?:G\d{2,3})?KT$/.test(x.t));
    if (windAt >= 0) {
      const w = current[windAt], m = w.t.match(/^(VRB|\d{3})(\d{2,3})(?:G(\d{2,3}))?KT$/), speed = +m[2], gust = m[3] ? +m[3] : null;
      const calm = m[1] === '000' && speed === 0 && gust == null;
      if (!calm) {
        const variation = current[windAt + 1] && current[windAt + 1].t.match(/^(\d{3})V(\d{3})$/);
        const answer = m[1] === 'VRB' ? 'direction variable (VRB)' : `${deg(+m[1])}${variation ? `, variable de ${deg(+variation[1])} à ${deg(+variation[2])}` : ''}`;
        const wrong = m[1] === 'VRB' ? ['000°', '090°', '180°'] : [90, 180, 270].map((d) => deg((+m[1] + d) % 360));
        add('direction', 'D’où vient le vent ?', answer, variation ? [w, current[windAt + 1]] : [w], wrong);
      }
      const answer = calm ? 'calme (0 kt)' : `${speed} kt${gust == null ? '' : `, rafales ${gust} kt`}`;
      const wrong = calm ? ['5 kt', '10 kt', '15 kt'] : [speed + 5, Math.max(0, speed - 5), speed + 10, speed + 15]
        .map((n) => `${n} kt${gust == null ? '' : `, rafales ${gust} kt`}`);
      add('force', 'Quelle force du vent (et quelles rafales) ?', answer, [w], wrong);
    }

    const cavok = current.find((x) => x.t === 'CAVOK');
    const visAt = current.findIndex((x) => /^\d{4}$/.test(x.t));
    if (cavok) add('visibilite', 'Quelle visibilité est indiquée ?', '10 km ou plus (CAVOK)', [cavok], ['3 km', '5 km', '8 km']);
    else if (visAt >= 0) {
      const v = current[visAt], sector = current[visAt + 1] && /^\d{4}(?:N|NE|E|SE|S|SW|W|NW)$/.test(current[visAt + 1].t) ? current[visAt + 1] : null;
      const value = +v.t, base = value === 9999 ? '10 km ou plus' : `${nfmt(value)} m`;
      const answer = `${base}${sector ? `, secteur ${sector.t.slice(4)} : ${nfmt(+sector.t.slice(0, 4))} m` : ''}`;
      const wrong = value === 9999 ? ['5 000 m', '8 000 m', '9 000 m'] : [Math.max(0, value - 1000), value + 1000, value + 2000].map((n) => `${nfmt(n)} m`);
      add('visibilite', 'Quelle visibilité est indiquée ?', answer, sector ? [v, sector] : [v], wrong);
    }

    const clouds = current.map((x) => {
      const m = x.t.match(/^(FEW|SCT|BKN|OVC|VV)(\d{3}|\/\/\/)(CB|TCU|\/\/\/)?$/);
      return m ? { x, cover: m[1], base: /^\d{3}$/.test(m[2]) ? +m[2] * 100 : null, suffix: m[3] && m[3] !== '///' ? m[3] : '' } : null;
    }).filter(Boolean);
    const cloudName = (c) => `${c.cover}${c.base == null ? '' : ` ${nfmt(c.base)} ft`}${c.suffix ? `, ${c.suffix}` : ''}`;
    const flou = current.some((x) => /^\/{6}/.test(x.t));   // station automatique : couche vue mais non mesurée, aucune question sur les nuages
    if (flou) clouds.length = 0;
    else if (clouds.length && clouds.every((c) => c.base != null)) {
      const lowest = clouds.reduce((a, b) => a.base <= b.base ? a : b);
      const wrong = ['FEW', 'SCT', 'BKN', 'OVC'].filter((c) => c !== lowest.cover).map((c) => `${c} ${nfmt(lowest.base)} ft`);
      add('couche', 'Quelle est la couche nuageuse la plus basse ?', cloudName(lowest), [lowest.x], wrong);
    } else if (!clouds.length) {
      const noCloud = cavok || current.find((x) => x.t === 'NSC');
      if (noCloud) add('couche', 'Quelle est la couche nuageuse la plus basse ?', 'Aucune couche nuageuse significative indiquée', [noCloud], ['FEW 1 000 ft', 'SCT 2 000 ft', 'BKN 3 000 ft']);
    }
    const ceilings = clouds.filter((c) => c.cover === 'BKN' || c.cover === 'OVC');
    if (ceilings.length && ceilings.every((c) => c.base != null)) {
      const low = ceilings.reduce((a, b) => a.base <= b.base ? a : b);
      const wrong = ['BKN', 'OVC'].filter((c) => c !== low.cover).map((c) => `${c} ${nfmt(low.base)} ft`);
      const autre = low.cover === 'BKN' ? 'OVC' : 'BKN';
      wrong.push(`${low.cover} ${nfmt(low.base + 1000)} ft`, `${autre} ${nfmt(low.base + 1000)} ft`);
      add('plafond', 'Quelle est la couche BKN ou OVC la plus basse ?', cloudName(low), [low.x], wrong);
    }

    const qAt = current.find((x) => /^Q\d{4}$/.test(x.t));
    if (qAt) {
      const n = +qAt.t.slice(1), answer = `${n} hPa`;
      add('qnh', 'Quel QNH est indiqué ?', answer, [qAt], [`${n + 5} hPa`, `${Math.max(900, n - 5)} hPa`, `${n + 10} hPa`]);
    }
    const tempAt = current.find((x) => /^(?:M?\d{2}|\/\/)\/(?:M?\d{2}|\/\/)$/.test(x.t) && !x.t.includes('//'));
    if (tempAt) {
      const [t, d] = tempAt.t.split('/').map(celsius), answer = `${t} °C / ${d} °C`;
      const wrong = [[t + 1, d], [t, d - 1], [t - 1, d + 1]].map(([a, b]) => `${a} °C / ${b} °C`);
      add('temperature', 'Quelle température et quel point de rosée ?', answer, [tempAt], wrong);
    }

    const trends = ts.filter((x) => ['NOSIG', 'BECMG', 'TEMPO'].includes(x.t));
    if (trends.length) {
      const order = [...new Set(trends.map((x) => x.t))], answer = order.join(' puis ');
      add('tendance', 'Quelle tendance est indiquée ?', answer, trends, ['NOSIG', 'BECMG', 'TEMPO', 'Aucune tendance indiquée']);
    }
    const wx = current.filter((x) => WX.test(x.t));
    if (wx.length) {
      const answer = wx.map((x) => x.t).join(', ');
      add('phenomenes', 'Quels phénomènes sont présents ?', answer, wx, ['-RA', 'BR', 'TSRA', 'SN']);
    }
    return questions;
  }
  console.assert((() => {
    const q = (s) => Object.fromEntries(analyse(s).map((x) => [x.key, x.answer]));
    const a = q('METAR LFBP 121200Z 24015G25KT 9999 3000NE -SHRA SCT012CB BKN020 10/M05 Q1013 NOSIG RMK test');
    const b = q('METAR LFBZ 121200Z 00000KT CAVOK M05/M07 Q//// RMK Q1020');
    return a.direction === '240°' && a.force === '15 kt, rafales 25 kt' && a.visibilite === '10 km ou plus, secteur NE : 3 000 m'
      && a.couche === 'SCT 1 200 ft, CB' && a.plafond === 'BKN 2 000 ft' && a.temperature === '10 °C / -5 °C'
      && a.tendance === 'NOSIG' && a.phenomenes === '-SHRA' && b.force === 'calme (0 kt)' && b.visibilite === '10 km ou plus (CAVOK)'
      && b.temperature === '-5 °C / -7 °C' && b.couche === 'Aucune couche nuageuse significative indiquée' && !b.qnh && !b.direction && !b.phenomenes
      && !Object.hasOwn(q('METAR LFBP 121200Z 240////KT 9999 SCT/// //// Q////'), 'force') && q('METAR LFBP 121200Z AUTO 24005KT 9999 BKN012/// OVC030/// 10/05 Q1013').plafond === 'BKN 1 200 ft' && !q('METAR LFBP 121200Z AUTO 24005KT 9999 BKN012 //////CB 10/05 Q1013').plafond;
  })(), 'analyse METAR : groupes lus, CAVOK, calme, négatifs et groupes inconnus');
  window.AWW_metarJeu = (boite) => {
    if (!boite || typeof boite.addEventListener !== 'function') return;
    boite.classList.add('mj-jeu');
    let score = { jour: '', points: 0, serie: 0 }, metar = '', questions = [], index = 0, reponse = null, stockage = '', stockageBloque = false;
    const aujourdhui = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
    const valide = (x) => x && typeof x === 'object' && /^\d{4}-\d{2}-\d{2}$/.test(x.jour || '') && Number.isInteger(x.points) && x.points >= 0 && Number.isInteger(x.serie) && x.serie >= 0;
    const lu = A.store.get(KEY, null);
    if (lu != null && !valide(lu)) {
      stockage = 'Le score enregistré est illisible; il n’a pas été remplacé.';
      stockageBloque = true;
    } else if (lu == null) {
      try {
        if (window.localStorage.getItem(`aww.${KEY}`) !== null) {
          stockage = 'Le score enregistré est illisible; il n’a pas été remplacé.';
          stockageBloque = true;
        }
      } catch {
        stockage = 'Le stockage de cet appareil est inaccessible; le score ne sera pas conservé.';
        stockageBloque = true;
      }
    }
    if (valide(lu)) score = { jour: lu.jour, points: lu.points, serie: lu.serie };
    if (score.jour !== aujourdhui()) score = { jour: aujourdhui(), points: 0, serie: score.serie };
    const enregistre = () => {
      if (stockageBloque) return;
      try {
        A.store.set(KEY, score);
        if (JSON.stringify(A.store.get(KEY, null)) !== JSON.stringify(score)) throw new Error('lecture après écriture différente');
        stockage = '';
      } catch {
        stockage = 'Le score et la série ne peuvent pas être enregistrés sur cet appareil.';
      }
    };
    enregistre();
    const choix = (q) => {
      const mauvais = [...new Set(q.wrong)].filter((x) => x !== q.answer), l = [q.answer, ...mauvais];
      for (const x of ['10 kt', '5 km', 'SCT 2 000 ft', 'Q1015 hPa', 'Aucune tendance indiquée', 'BR']) {
        if (l.length >= 4) break;
        if (!l.includes(x) && x !== q.answer) l.push(x);
      }
      return l.slice(0, 4).sort(() => Math.random() - 0.5);
    };
    const souligne = (raw, spans) => {
      let out = '', at = 0;
      spans.slice().sort((a, b) => a.a - b.a).forEach((s) => {
        if (s.a < at) return;
        out += esc(raw.slice(at, s.a)) + `<mark class="mj-marque">${esc(raw.slice(s.a, s.b))}</mark>`;
        at = s.b;
      });
      return out + esc(raw.slice(at));
    };
    const jourScore = () => {
      if (score.jour !== aujourdhui()) score = { jour: aujourdhui(), points: 0, serie: score.serie };
      return `Aujourd’hui : ${score.points} bonne${score.points === 1 ? '' : 's'} réponse${score.points === 1 ? '' : 's'} · série : ${score.serie}`;
    };
    const dessine = (focus = false) => {
      const q = questions[index], fini = !q;
      boite.innerHTML = `<h2>S’entraîner au METAR</h2><p class="mj-note">Exercice : ne sert pas à préparer un vol.</p>
        <section class="mj-carte"><h3>Message brut</h3><p class="mj-raw">${fini ? esc(metar) : souligne(metar, reponse ? q.spans : [])}</p></section>
        <p class="mj-score">${esc(jourScore())}</p>
        ${stockage ? `<p class="mj-erreur" role="status">${esc(stockage)}</p>` : ''}
        ${fini ? `<section class="mj-carte"><p>${metar ? questions.length ? 'Tu as terminé les questions de ce message.' : 'Aucune question ne peut être posée sans interprétation incertaine.' : 'Aucun METAR n’est chargé. Réessaie dans un instant.'}</p><button class="i-btn i-pri" type="button" data-mj="reessayer">${metar ? 'Essayer un autre METAR' : 'Réessayer'}</button></section>` :
          `<section class="mj-carte"><h3>${esc(q.label)}</h3><div class="mj-choix">${(reponse ? [] : choix(q)).map((x) => `<button class="i-btn" type="button" data-mj="choix" data-choix="${esc(x)}">${esc(x)}</button>`).join('')}</div>
          ${reponse ? `<p class="mj-retour" role="status">${reponse.ok ? 'Bonne réponse.' : 'Ce n’est pas la bonne réponse.'} ${esc(reponse.explication)}</p><button class="i-btn i-pri" type="button" data-mj="suite">${index + 1 < questions.length ? 'Question suivante' : 'Terminer'}</button>` : ''}</section>`}`;
      if (focus) boite.querySelector('[data-mj]')?.focus();
    };
    const nouveau = () => {
      const liste = Object.values(A.metars || {}).filter((m) => m && typeof m.rawOb === 'string' && m.rawOb.trim());
      if (!liste.length) { metar = ''; questions = []; index = 0; reponse = null; dessine(); return; }
      const m = liste[Math.floor(Math.random() * liste.length)];
      metar = m.rawOb; questions = analyse(metar); index = 0; reponse = null; dessine();
    };
    boite.addEventListener('click', (e) => {
      const b = e.target.closest('[data-mj]'); if (!b) return;
      if (b.dataset.mj === 'reessayer') { nouveau(); return; }
      const q = questions[index]; if (!q) return;
      if (b.dataset.mj === 'suite') { index++; reponse = null; dessine(true); return; }
      if (reponse) return;
      if (b.dataset.mj === 'choix') {
        const ok = b.dataset.choix === q.answer;
        score = { jour: aujourdhui(), points: score.points + (ok ? 1 : 0), serie: ok ? score.serie + 1 : 0 };
        enregistre();
        reponse = { ok, explication: `Le groupe concerné indique « ${q.answer} ».` };
        dessine(true);
      }
    });
    nouveau();
  };
  window.AWW_metarJeu.analyse = analyse;
})();
