/* Guide du passager : ce qu'on voit le long de la route. Textes et positions de Wikipédia (CC BY-SA 4.0), une demande à la fois : la limite du service est basse.
   Le pilote choisit les lieux, ils partent dans le lien (redesign/passager.js) et sont lus par redesign/passager-visite.js. */
(function () {
  const A = window.AWW, PV = A && A.prep; if (!PV) return;
  const API = 'https://fr.wikipedia.org/w/api.php?action=query&format=json&formatversion=2&origin=*&redirects=1&maxage=86400&smaxage=86400&', NMKM = 1.852, MAX = 12;
  // visibles de loin : [article, latitude, longitude, portée en km] (positions relevées sur Wikipédia le 02/01/2027)
  const LOIN = [['Pic du Midi de Bigorre', 42.936, .143, 100], ['Pic du Midi d\'Ossau', 42.843, -.438, 100], ['Vignemale', 42.774, -.147, 45], ['Pic du Balaïtous', 42.839, -.29, 45], ['Pic d\'Anie', 42.944, -.721, 45], ['La Rhune', 43.309, -1.636, 30], ['Cirque de Gavarnie', 42.697, -.008, 20], ['Mont Valier', 42.798, 1.086, 45], ['Pic du Canigou', 42.519, 2.457, 50], ['Pic de Nore', 43.424, 2.463, 30],
    ['Château de Montségur', 42.876, 1.833, 15], ['Cité de Carcassonne', 43.207, 2.364, 20], ['Viaduc de Millau', 44.087, 3.021, 25], ['Rocamadour', 44.8, 1.619, 15], ['Dune du Pilat', 44.59, -1.214, 30], ['Phare de Cordouan', 45.586, -1.173, 20], ['Citadelle de Blaye', 45.129, -.666, 15], ['Île d\'Oléron', 45.925, -1.282, 30], ['Île d\'Aix', 46.013, -1.173, 15], ['Île de Ré', 46.201, -1.434, 30], ['Pont de l\'île de Ré', 46.172, -1.239, 15], ['Île d\'Yeu', 46.711, -2.35, 30], ['Île de Noirmoutier', 46.992, -2.258, 30], ['Belle-Île-en-Mer', 47.333, -3.187, 30], ['Le Mont-Saint-Michel', 48.636, -1.511, 30],
    ['Puy de Dôme', 45.773, 2.964, 50], ['Puy de Sancy', 45.528, 2.814, 50], ['Plomb du Cantal', 45.059, 2.761, 45], ['Mont Blanc', 45.833, 6.865, 100], ['Mont Ventoux', 44.174, 5.278, 60], ['Montagne Sainte-Victoire', 43.539, 5.645, 30], ['Château de Chambord', 47.616, 1.517, 15], ['Pont de Normandie', 49.436, .274, 20]];
  const OUI = /ch[âa]teau|forteresse|fortification|citadelle|abbaye|monast[èe]re|cath[ée]drale|basilique|sanctuaire|\bpic\b|sommet|montagne|\bmont\b|\bcol\b|\blac\b|[ée]tang|gouffre|grotte|cirque|gorges?\b|canyon|cascade|barrage|viaduc|phare|\bdune|(^|\s)[îi]le\b|plage|arch[ée]ologique|observatoire|falaise|presqu/i, NON = /quartier|gare|ligne|station|route|bataille|accident|club|lyc[ée]e|coll[èe]ge|[ée]cole|h[ôo]pital|tunnel|r[ée]serve|ancienne? commune|for[êe]t/i;
  // intérêt d'un article : sa longueur, pour un lieu visible du ciel ou une ville connue ; 0 : à laisser
  const note = (x) => { const d = x.description || '', s = `${d} ${x.title}`, n = x.length || 0; return /commune/.test(d) ? (n > 14e4 ? n / 2e4 : 0) : n >= 5000 && OUI.test(s) && !NON.test(s) ? n / 2000 : 0; };
  // deux phrases au plus, sans les parenthèses (prononciation, noms en langue régionale) ; la première phrase d'une commune ne dit que son département
  function court(t, max = 260) {
    let s = String(t || ''); for (let i = 0; i < 3; i++) s = s.replace(/\s*(\([^()]*\)|\[[^[\]]*\])/g, ''); s = s.replace(/\s+/g, ' ').replace(/ ([,.])/g, '$1').trim();
    let P = s.match(/.+?[.!?](?=\s+[A-ZÀ-Þ«]|$)/g) || (s ? [s] : []); P = P.map((x) => x.trim()); if (P.length > 1 && /est une commune/.test(P[0])) P.shift();
    let r = P[0] || ''; if (P[1] && r.length + P[1].length < max) r += ` ${P[1]}`; return r.length > max ? `${r.slice(0, max).replace(/[\s,;:]+\S*$/, '')}…` : r;
  }
  // place d'un lieu le long des branches : { d : NM, t : heure de passage, c : g (gauche), d (droite), s (dessous) }
  function place(L, p) {
    let m = null; for (const l of L) { const r = PV.routeDist(p, [l.a, l.b]); if (!m || r.d < m.d - .01) { const al = Math.min(l.dist, Math.max(0, r.along)), cap = ((PV.bearing(PV.destPt(l.a, l.tc, al), p) - l.tc + 540) % 360) - 180; m = { d: r.d, t: l.t + al / l.gs * 36e5, c: r.d < .5 ? 's' : cap < 0 ? 'g' : 'd' }; } } return m;
  }
  // les plus intéressants d'abord, jamais deux à moins de 4 km, puis dans l'ordre du vol
  function choix(C, max = MAX) { const O = []; for (const x of [...C].sort((a, b) => b.n - a.n)) if (O.length < max && !O.some((y) => PV.distNm(x.p, y.p) * NMKM < 4)) O.push(x); return O.sort((a, b) => a.t - b.t); }
  console.assert(note({ description: 'commune française', length: 5e4 }) === 0 && note({ description: 'château fort français', title: 'X', length: 2e4 }) === 10 && note({ description: 'gare', title: 'Gare du château', length: 9e4 }) === 0
    && court('Pau (prononcé [po] en français) est une commune du sud-ouest. La ville (en béarnais : Pau) domine le gave.') === 'La ville domine le gave.' && court('Le lac a 0,4 ha.') === 'Le lac a 0,4 ha.' && court(`${'mot '.repeat(90)}fin.`).endsWith('mot…') && court('') === ''
    && (() => { const L = [{ a: [44, 0], b: [44, 1], dist: PV.distNm([44, 0], [44, 1]), tc: PV.bearing([44, 0], [44, 1]), gs: 100, t: 0 }]; return place(L, [44.1, .5]).c === 'g' && place(L, [43.9, .5]).c === 'd' && place(L, [44.001, .5]).c === 's'; })()
    && choix([{ n: 1, t: 1, p: [44, 0] }, { n: 5, t: 9, p: [44.01, 0] }, { n: 3, t: 2, p: [45, 0] }]).map((x) => x.n).join() === '3,5', 'visite : note, texte court, côté et choix');

  async function lis(q) { const r = await fetch(API + q, { signal: AbortSignal.timeout(12000), credentials: 'omit', referrerPolicy: 'no-referrer' }); if (!r.ok) throw new Error(r.status === 429 ? 'Wikipédia demande d\'attendre une minute' : `Wikipédia répond ${r.status}`); const o = await r.json(); if (o.error) throw new Error('Wikipédia n\'a pas répondu'); return (o.query || {}).pages || []; }
  // trip → [{ nom, p, km, txt, t, c }], dans l'ordre du vol
  async function cherche(trip, dit = () => {}) {
    const L = trip.flatMap((b) => { let t = +b.depT; return b.legs.map((l) => { const x = { a: l.a, b: l.b, dist: l.dist, tc: l.tc, gs: l.gs, t }; t += l.dist / l.gs * 36e5; return x; }); }), tot = L.reduce((s, l) => s + l.dist, 0), pas = Math.max(16 / NMKM, tot / MAX), P = [], M = new Map();
    let reste = pas / 2; for (const l of L) { while (reste <= l.dist) { P.push(PV.destPt(l.a, l.tc, reste)); reste += pas; } reste -= l.dist; } if (!P.length) P.push(L[0].a);
    for (const [i, p] of P.entries()) { dit(`Je cherche ce qu'il y a à voir : ${i + 1} sur ${P.length}…`); for (const x of await lis(`generator=geosearch&ggscoord=${p[0].toFixed(3)}%7C${p[1].toFixed(3)}&ggsradius=10000&ggslimit=500&prop=info%7Ccoordinates%7Cdescription&colimit=500`)) if (x.coordinates && x.coordinates[0]) M.set(x.title, x); }
    const loin = LOIN.map(([nom, la, lo, km]) => ({ nom, p: [la, lo], km, n: 50, ...place(L, [la, lo]) })).filter((x) => x.d * NMKM <= x.km * .8), vus = new Set(loin.map((x) => x.nom));
    const C = choix([...loin, ...[...M.values()].map((x) => ({ nom: x.title, p: [x.coordinates[0].lat, x.coordinates[0].lon], km: 10, n: note(x) })).filter((x) => x.n && !vus.has(x.nom)).map((x) => ({ ...x, ...place(L, x.p) }))]); if (!C.length) return [];
    dit('Je prends les textes…'); const T = new Map((await lis(`prop=extracts&exintro=1&explaintext=1&exsentences=3&exlimit=20&titles=${encodeURIComponent(C.map((x) => x.nom).join('|'))}`)).map((x) => [x.title, court(x.extract)]));
    return C.map((x) => ({ nom: x.nom, p: x.p, km: x.km, t: x.t, c: x.c, txt: T.get(x.nom) || '' })).filter((x) => x.txt);
  }
  window.AWW_visite = { cherche, court, note, place, choix };
})();
