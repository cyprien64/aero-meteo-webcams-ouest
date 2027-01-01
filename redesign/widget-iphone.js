// Aéro Météo : la météo de ton terrain sur l'écran d'accueil ou l'écran verrouillé de l'iPhone et de l'iPad.
// À coller dans l'application gratuite Scriptable. Aucune donnée personnelle n'est envoyée : le script lit seulement le fichier METAR public du site.
const TERRAIN = 'LFBP'; // un autre terrain pour un seul widget : écris son code dans « Parameter », dans les réglages du widget
const SITE = 'https://cyprien64.github.io/aero-meteo-webcams-ouest/';

// METAR → ce qui s'affiche. Plus de 90 min, ou rien : jamais de couleur, et c'est écrit
function resume(m, now) {
  if (!m) return { cat: '', titre: 'À vérifier', lignes: ['Pas de METAR pour ce terrain'], age: '' };
  const min = Math.max(0, Math.round((now / 1000 - m.obsTime) / 60)), vieux = !(min <= 90), h = new Date(m.obsTime * 1000).toISOString().slice(11, 16) + 'Z';
  const MOTS = { VFR: 'Bon', MVFR: 'Moyen', IFR: 'Bas', LIFR: 'Très bas' }, P = (m.clouds || []).filter((c) => /BKN|OVC|OVX|VV/.test(c.cover) && c.base != null).map((c) => c.base), raw = m.rawOb || '';
  const vent = m.wspd == null ? 'vent à vérifier' : m.wspd === 0 ? 'vent calme' : `${m.wdir === 'VRB' || m.wdir == null ? 'variable' : String(m.wdir).padStart(3, '0') + '°'} ${m.wspd} kt${m.wgst ? `, rafales ${m.wgst}` : ''}`;
  const orage = /\b(\+|-|VC)?TS[A-Z]*\b|CB\b/.test(raw.split(/\b(?:TEMPO|BECMG|NOSIG|RMK)\b/)[0]);
  return { cat: vieux ? '' : m.fltCat || '', titre: vieux ? 'Ancien' : MOTS[m.fltCat] || 'À vérifier', lignes: [vent, P.length ? `plafond ${Math.min(...P)} ft` : m.clouds && m.clouds.length || /CAVOK|NSC|SKC|NCD|CLR/.test(raw) ? 'pas de plafond' : 'plafond à vérifier', ...(orage ? ['orage ou CB signalé'] : [])], age: `METAR ${h}${vieux ? ', à vérifier' : ''}` };
}

async function affiche() {
  const id = String(args.widgetParameter || TERRAIN).trim().toUpperCase(), accueil = config.runsInAccessoryWidget;
  let m = null, panne = false;
  try { const q = new Request(`${SITE}data/live/metar.json`); q.timeoutInterval = 15; m = ((await q.loadJSON()).data || []).find((x) => x.icaoId === id) || null; } catch (e) { panne = true; }
  const r = resume(m, Date.now()), w = new ListWidget(); if (panne) { r.titre = 'Pas de réseau'; r.lignes = ['météo à vérifier']; }
  const T = Color.dynamic(new Color('#111827'), new Color('#F3F5F8')), C = { VFR: new Color('#1E9E4A'), MVFR: new Color('#1F6FEB'), IFR: new Color('#D92D20'), LIFR: new Color('#A21CAF') };
  const pose = (t, f, c) => { const x = w.addText(t); x.font = f; if (!accueil) x.textColor = c || T; x.minimumScaleFactor = .7; return x; };
  w.url = `${SITE}map.html#aller=meteo`; w.refreshAfterDate = new Date(Date.now() + 20 * 60000);
  if (config.widgetFamily === 'accessoryInline') pose(`${id} ${r.titre}, ${r.lignes[0]}`, Font.body());
  else if (config.widgetFamily === 'accessoryCircular') { w.addAccessoryWidgetBackground = true; pose(id, Font.boldSystemFont(12)); pose(r.titre, Font.systemFont(11)); }
  else if (accueil) { pose(`${id} · ${r.titre}`, Font.boldSystemFont(14)); pose(r.lignes.slice(0, 2).join(', '), Font.systemFont(12)); pose(r.lignes[2] || r.age, Font.systemFont(11)); }
  else {
    w.backgroundColor = Color.dynamic(new Color('#FFFFFF'), new Color('#101826'));
    pose(id, Font.boldSystemFont(22)); pose(r.titre, Font.boldSystemFont(17), C[r.cat]); w.addSpacer(6);
    r.lignes.forEach((t) => pose(t, Font.systemFont(14))); w.addSpacer(); pose(r.age, Font.systemFont(11));
  }
  if (!config.runsInWidget && !accueil) await w.presentSmall();
  Script.setWidget(w); Script.complete();
}
await affiche();
