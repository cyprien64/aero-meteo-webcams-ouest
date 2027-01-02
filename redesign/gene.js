/* « Ça m'a gêné » : dire en un appui qu'un écran est confus. Dans « Mon groupe », la remarque part dans la boîte chiffrée du groupe ; sinon, le pilote l'envoie lui-même (Messages, WhatsApp…).
   Part seulement : l'écran, la raison, le mot écrit, la taille de la fenêtre et le prénom. Jamais le vol, l'avion ni les masses. */
(function () {
  const A = window.AWW, K = window.AWW_kit, B = window.AWW_boite; if (!A || !K || !B) return;
  const { esc, store } = A, VIE = 90 * 86400, RAISONS = { perdu: 'Je ne sais pas quoi faire', mots: 'Je ne comprends pas les mots', trop: 'Il y a trop de choses', casse: 'Ça ne marche pas' };
  const ECRANS = ['Accueil', 'Carte', 'Météo', 'Mon vol, formulaire', 'Mon vol, résultat', 'Je pars', 'En vol', 'Moi', 'Aide'], mot = (x, n) => String(x ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
  const groupe = () => store.get('groupe', null);
  // remarque reçue d'un autre appareil : vérifiée avant l'affichage
  const remarque = (o) => (o && Object.hasOwn(RAISONS, o.q) && mot(o.ou, 60) ? { ou: mot(o.ou, 60), q: o.q, mot: mot(o.mot, 300), ecran: /^\d{2,5} × \d{2,5}$/.test(o.ecran) ? o.ecran : '', nom: mot(o.nom, 30) || 'Un pilote' } : null);
  const phrase = (r) => `${r.ou} : ${RAISONS[r.q].toLowerCase()}.${r.mot ? ` « ${r.mot} »` : ''}${r.ecran ? ` (fenêtre ${r.ecran})` : ''}`;
  console.assert(phrase(remarque({ ou: ' Carte ', q: 'trop', mot: 'les  couches', ecran: '390 × 844' })) === 'Carte : il y a trop de choses. « les couches » (fenêtre 390 × 844)' && remarque({ ou: 'Carte', q: 'toString' }) === null && remarque({ q: 'trop' }) === null && remarque({ ou: 'x', q: 'mots', ecran: '<b>' }).ecran === '', 'gêne : remarque vérifiée');

  window.AWW_gene = (z, x) => {
    const g = groupe(), ou = mot(x && x.ou, 60), L = ou && !ECRANS.includes(ou) ? [ou, ...ECRANS] : ECRANS; let recues = [];
    z.innerHTML = `<section class="p-carte"><label class="w-ad g-ou"><span>Écran</span> <select>${L.map((e) => `<option ${e === ou ? 'selected' : ''}>${esc(e)}</option>`).join('')}</select></label>
        <form class="u-form"><label><span>Un mot de plus, si tu veux</span><input name="mot" maxlength="300" autocomplete="off" placeholder="Je cherchais le vent"></label></form>
        <h3 class="g-q">Qu'est-ce qui t'a gêné ?</h3><div class="p-actes">${Object.entries(RAISONS).map(([k, t]) => `<button type="button" class="p-bt" data-r="${k}">${t}</button>`).join('')}</div><p class="u-etat" role="status"></p>
        <p class="p-mot">${g ? 'Un appui envoie la remarque à ton groupe, chiffrée.' : 'Un appui prépare le message : envoie-le à la personne qui t\'a donné le site.'} Ton vol, ton avion et tes masses n'y sont pas.</p></section>
      ${g ? '<section class="p-carte"><h3>Remarques du groupe</h3><div class="g-rem"><p>Lecture…</p></div></section>' : ''}`;
    const etat = z.querySelector('.u-etat'), dit = (t, non) => { etat.textContent = t; etat.classList.toggle('u-non', !!non); }, R = z.querySelector('.g-rem');
    async function relis() {
      if (!R) return; try { recues = (await (await B.ouvre(g.code, 'gene')).lis()).map((m) => ({ r: remarque(m.o), t: Date.now() - m.age })).filter((m) => m.r).sort((a, b) => b.t - a.t); } catch (e) { R.innerHTML = `<p>${esc(e.message)}</p>`; return; }
      R.innerHTML = recues.length ? `<ul class="g-l">${recues.map(({ r, t }) => `<li><b>${esc(r.ou)}</b><span>${esc(RAISONS[r.q])}${r.mot ? `. ${esc(r.mot)}` : ''}</span><small>${esc(r.nom)}, le ${new Date(t).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' })}</small></li>`).join('')}</ul><div class="p-actes"><button type="button" class="p-bt" data-u="copie">Copier tout</button><button type="button" class="p-bt" data-u="vide">Tout effacer</button></div>` : '<p>Aucune remarque. Elles s\'effacent au bout de 90 jours.</p>';
    }
    z.querySelector('form').addEventListener('submit', (e) => e.preventDefault());
    z.addEventListener('click', async (e) => {
      const b = e.target.closest('[data-r], [data-u]'); if (!b) return;
      if (b.dataset.u === 'copie') { try { await navigator.clipboard.writeText(recues.map(({ r }) => `- ${phrase(r)} ${r.nom}`).join('\n')); dit('Remarques copiées.'); } catch { dit('Copie refusée par le navigateur.', true); } return; }
      if (b.dataset.u === 'vide') { if (!(await window.AWW_confirm('Effacer toutes les remarques, pour tout le groupe ?'))) return; try { await (await B.ouvre(g.code, 'gene')).vide(); dit('Remarques effacées.'); relis(); } catch (x2) { dit(x2.message, true); } return; }
      const champ = z.querySelector('[name="mot"]'), r = remarque({ ou: z.querySelector('select').value, q: b.dataset.r, mot: champ.value, ecran: `${innerWidth} × ${innerHeight}`, nom: (g && g.nom) || store.get('suiviNom', '') });
      if (!g) { const t = `Aéro Météo, ça m'a gêné. ${phrase(r)}`; try { if (navigator.share) { await navigator.share({ text: t }); dit('Merci !'); } else { await navigator.clipboard.writeText(t); dit('Message copié : colle-le dans un message. Merci !'); } } catch (x2) { if (x2.name !== 'AbortError') dit(`À recopier : ${t}`, true); } return; }
      const T = [...z.querySelectorAll('[data-r]')]; T.forEach((y) => { y.disabled = true; }); dit('Envoi…');
      try { await (await B.ouvre(g.code, 'gene')).ecris(r, { jeton: B.sort(32), vie: VIE }); champ.value = ''; dit('Envoyé. Merci !'); relis(); } catch (x2) { dit(/pleine/.test(x2.message) ? 'Il y a déjà 40 remarques : copie-les, puis efface-les.' : x2.message, true); } finally { T.forEach((y) => { y.disabled = false; }); }
    });
    relis();
  };
})();
