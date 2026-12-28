/* Couche « Câbles et lignes électriques » : remontées mécaniques et téléphériques (rouge), lignes à haute tension (orange), IGN BD TOPO. Lue par morceaux de 0,1°, à partir du zoom 11. Chargée par map.js au premier coché. */
(function () {
  const A = window.AWW, L = A.L, map = A.map, C = A.layers.cables, dit = document.querySelector('#cables-dit'), vus = new Map(), PAS = .1; let rates = 0;
  // cases de 0,1° qui couvrent une vue ; [] : vue trop large
  const cases = (s, w, n, e) => { const o = []; for (let a = Math.floor(s / PAS + 1e-9); a * PAS < n; a++) for (let b = Math.floor(w / PAS + 1e-9); b * PAS < e; b++) o.push([a, b]); return o.length > 40 ? [] : o; };
  console.assert(cases(42.75, .52, 42.85, .68).length === 4 && !cases(40, -5, 50, 9).length, 'câbles : cases');
  const lis = async (nom, [a, b]) => { const r = await fetch(`https://data.geopf.fr/wfs/ows?SERVICE=WFS&VERSION=2.0.0&REQUEST=GetFeature&TYPENAMES=BDTOPO_V3:${nom}&OUTPUTFORMAT=application/json&SRSNAME=EPSG:4326&COUNT=1000&BBOX=${[a * PAS, b * PAS, (a + 1) * PAS, (b + 1) * PAS].map((x) => x.toFixed(4)).join(',')},urn:ogc:def:crs:EPSG::4326`, { signal: AbortSignal.timeout(20000) }); if (!r.ok) throw new Error(`IGN ${r.status}`); return (await r.json()).features; };
  const trace = (F, color, nom) => L.geoJSON({ type: 'FeatureCollection', features: F.filter((f) => !/tapis/i.test(f.properties.nature || '')) }, { style: { color, weight: 3, opacity: .9 }, onEachFeature: (f, l) => l.bindTooltip(A.esc([f.properties.toponyme, f.properties.nature || nom, f.properties.voltage].filter(Boolean).join(', ')), { sticky: true }) }).addTo(C);
  const dire = () => { if (dit) dit.textContent = map.getZoom() < 11 ? 'Rapproche-toi pour les voir.' : `Rouge : remontées mécaniques. Orange : lignes à haute tension.${rates ? ' Une partie n\'a pas pu être lue.' : ''} Les petits câbles et les slacklines n'y sont pas.`; };
  async function maj() {
    if (!map.hasLayer(C)) return; dire(); if (map.getZoom() < 11) return; const B = map.getBounds(); rates = 0;
    await Promise.all(cases(B.getSouth(), B.getWest(), B.getNorth(), B.getEast()).filter((c) => !vus.has(String(c))).map(async (c) => { vus.set(String(c), 1); try { const [t, e] = await Promise.all([lis('transport_par_cable', c), lis('ligne_electrique', c)]); trace(e, '#ff9114', 'Ligne à haute tension'); trace(t, '#cd2626', 'Câble'); } catch (x) { console.warn('câbles', x.message); vus.delete(String(c)); rates++; } })); dire();
  }
  map.on('moveend', maj); window.AWW_cables = { maj }; maj();
})();
