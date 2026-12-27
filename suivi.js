/* Page du proche (lien créé par redesign/suivi.js). La clé est après # dans l'adresse : elle reste dans ce navigateur, le serveur ne garde qu'un message chiffré. */
(function () {
  const URL_S = 'https://aero-meteo-mcp.aero-meteo-ouest.workers.dev/suivi', $ = (s) => document.getElementById(s), [id, cle] = location.hash.slice(1).split('.');
  const octets = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0)), heure = (t) => new Date(t).toLocaleTimeString('fr-FR', { hour: 'numeric', minute: '2-digit' }).replace(':', ' h ');
  const duree = (min) => { const m = Math.max(0, Math.round(min)); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}`; };

  // ---------- phrases : fonction pure, d est le dernier message du pilote
  function phrases(d, t) {
    const nom = d.nom || 'Le pilote', r = d.route, but = d.na || (r && r.na), vers = but ? ` vers ${but}` : '', age = (t - d.t) / 6e4, retard = d.eta ? (t - d.eta) / 6e4 : null, qui = d.contact ? ` À appeler : ${d.contact}.` : '';
    const o = { titre: '', arrivee: '', age: '', avis: '', detail: '' };
    if (d.etat === 'prevu') { o.titre = `${nom} n'est pas encore en vol`; o.arrivee = d.dep ? `Départ prévu à ${heure(d.dep)}${vers}` : ''; if (d.dep && t - d.dep > 60 * 6e4) o.avis = `Le départ était prévu il y a ${duree((t - d.dep) / 6e4)}. Le vol a pu être retardé ou annulé, ou le suivi n'a pas été lancé.${qui}`; return o; }
    o.age = age < 1.5 ? 'Position à l\'instant' : `Dernière position il y a ${duree(age)}, à ${heure(d.t)}`;
    if (d.etat === 'pose') { o.titre = d.ici && but ? `${nom} est au sol à ${but}` : `${nom} est au sol`; if (!d.ici && but) o.avis = `Ce n'est pas à ${but}, le terrain prévu. Une étape ou un déroutement sont possibles.${qui}`; return o; }
    if (d.etat === 'arret') { o.titre = 'Le suivi est arrêté'; o.arrivee = `${nom} l'a arrêté à ${heure(d.fin || d.t)}`; o.avis = `La dernière position ne montre pas l'avion posé. Le plus souvent, le pilote a quitté l'écran un peu tôt.${qui}`; return o; }
    if (d.etat === 'sol') { o.titre = `${nom} se prépare au départ`; o.arrivee = but ? `Vol vers ${but}` : ''; }
    else { o.titre = `${nom} est en vol${vers}`; o.arrivee = d.eta ? `Arrivée prévue vers ${heure(d.eta)}` : ''; o.detail = [d.alt != null && `à ${Math.round(d.alt * .3048 / 10) * 10} m d'altitude`, d.gs != null && `${Math.round(d.gs * 1.852 / 5) * 5} km/h`].filter(Boolean).join(', '); }
    if (retard > 30 && age > 10) o.avis = `L'heure d'arrivée prévue est dépassée de ${duree(retard)} et il n'y a pas de position récente. Le téléphone peut être éteint ou sans réseau. Appelle ${nom}.${qui}`;
    else if (age > 60 && !d.eta) o.avis = `Pas de position depuis ${duree(age)}. Le téléphone peut être sans réseau ou éteint : cette page ne peut pas dire si tout va bien. Appelle ${nom}.${qui}`;
    else if (age > 10) o.avis = 'Pas de position récente. C\'est normal en vol : le téléphone perd souvent le réseau en altitude.';
    return o;
  }
  console.assert((() => { const T = 1e12, b = { nom: 'Zoé', t: T, route: { na: 'Biarritz', arr: 'LFBZ' }, arr: 'LFBZ' }, f = (x, m) => phrases({ ...b, ...x }, T + m * 6e4);
    return f({ etat: 'prevu', dep: T }, 5).titre === 'Zoé n\'est pas encore en vol' && /annulé/.test(f({ etat: 'prevu', dep: T }, 90).avis) && f({ etat: 'vol', eta: T + 6e5, alt: 2500, gs: 100 }, 1).detail === 'à 760 m d\'altitude, 185 km/h' && !f({ etat: 'vol', eta: T + 6e5 }, 1).avis && /normal/.test(f({ etat: 'vol', eta: T + 36e5 }, 12).avis) && /dépassée de 50 min/.test(f({ etat: 'vol', eta: T, contact: 'club' }, 50).avis) && /normal/.test(f({ etat: 'vol' }, 30).avis) && /Pas de position depuis 1 h 30.*Appelle Zoé/.test(f({ etat: 'vol' }, 90).avis)
      && f({ etat: 'pose', ici: true }, 1).titre === 'Zoé est au sol à Biarritz' && /pas à Biarritz/.test(f({ etat: 'pose', ici: false }, 1).avis) && /quitté/.test(f({ etat: 'arret' }, 1).avis) && duree(75) === '1 h 15'; })(), 'phrases du suivi');

  const PERDU = 'Cette page ne sait pas si le vol est terminé. Les positions s\'effacent 2 h après la fin du vol, 6 h après la dernière position reçue, ou quand le pilote le demande. Sans nouvelles, appelle le pilote, puis son club. Si tu es inquiet, appelle le 112.';
  let d = null, carte = null, C = null, cadre = false, panne = '', perdu = false;
  async function lis() {
    if (!/^[\w-]{22}$/.test(id || '') || !/^[\w-]{43}$/.test(cle || '')) { panne = 'Lien incomplet : demande au pilote de te l\'envoyer à nouveau.'; return; }
    let r; try { r = await fetch(`${URL_S}/${id}`, { cache: 'no-store' }); } catch (e) { perdu = false; panne = d ? '' : 'Pas de réseau : cette page réessaie toute seule.'; return; }
    perdu = r.status === 404 && !d; if (r.status === 404) { panne = d ? '' : 'Plus aucune position pour ce lien'; return; }
    if (!r.ok) { panne = d ? '' : 'Service indisponible : cette page réessaie toute seule.'; return; }
    try { const t = octets((await r.json()).d), k = await crypto.subtle.importKey('raw', octets(cle), 'AES-GCM', false, ['decrypt']); d = JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: t.slice(0, 12) }, k, t.slice(12)))); panne = ''; }
    catch (e) { console.warn('suivi', e.name); panne = d ? '' : 'Lien abîmé : demande au pilote de te l\'envoyer à nouveau.'; }
  }
  function dessine() {
    const o = d ? phrases(d, Date.now()) : { titre: panne || 'Chargement…', avis: perdu ? PERDU : '' }; for (const k of ['titre', 'arrivee', 'age', 'detail', 'avis']) if ($(k).textContent !== (o[k] || '')) $(k).textContent = o[k] || ''; $('avis').hidden = !o.avis; if (d) document.title = o.titre;
    if (!d || !window.L) return; const L = window.L;
    if (!carte) { carte = L.map('carte', { zoomControl: false, attributionControl: false, zoomSnap: .25 }).setView([46.5, 2.5], 5); if (window.BASEMAP) ['nb', 'dep'].forEach((k) => L.geoJSON(window.BASEMAP, { interactive: false, filter: (f) => f.properties.k === k, style: { className: k === 'nb' ? 'voisin' : 'pays', color: null, fillColor: null } }).addTo(carte)); C = L.layerGroup().addTo(carte); }
    C.clearLayers(); const r = d.route, R = r ? r.pts : [], P = [...(d.pts || []), ...(d.p ? [d.p] : [])];
    if (R.length > 1) { L.polyline(R, { className: 'prevue', interactive: false }).addTo(C); [[R[0], r.nd], [R[R.length - 1], r.na]].forEach(([p, n]) => { const t = L.tooltip({ permanent: true, direction: 'top', className: 'nom', interactive: false }).setLatLng(p); t.setContent(document.createTextNode(n)); t.addTo(C); }); }
    if (P.length > 1) L.polyline(P, { className: 'faite', interactive: false }).addTo(C); if (d.p) L.circleMarker(d.p, { radius: 10, className: 'ici', interactive: false }).addTo(C);
    const T = [...R, ...P]; if (!cadre && T.length) { cadre = true; const large = innerWidth > 800; carte.fitBounds(L.latLngBounds(T).pad(.12), { paddingTopLeft: [large ? 530 : 76, 50], paddingBottomRight: [76, 46], maxZoom: 11, animate: false }); }
  }
  const tour = async () => { await lis(); dessine(); };
  tour(); setInterval(() => { if (!document.hidden) tour(); }, 60e3); setInterval(dessine, 15e3); document.addEventListener('visibilitychange', () => { if (!document.hidden) tour(); });
})();
