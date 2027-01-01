/* Fabrique les trois PDF de la refonte : redesign/guide/aero-meteo-guide.pdf, aero-meteo-demarrage.pdf et aero-meteo-memo.pdf.
   Textes : tests/guide_pdf/complet.html, demarrage.html et memo.html, plus les chapitres de redesign/guide.html (une seule source).
   Images : celles du vrai site, avec la météo simulée. À lancer dans l'ordre, sur un _site monté comme dans tests.yml :
     PDF=1 node tests/guide_captures.mjs _site <travail>/ecrans        les écrans
     node tests/guide_tutos.mjs _site <travail>/tutos                  les vidéos et une image par étape
     node tests/guide_pdf.mjs <travail> [guide,demarrage,memo]              les PDF
   Il faut ImageMagick (magick ou convert) ; POLICE : police de la mention (Arial du Mac par défaut). Le script échoue si un texte déborde, si une image manque ou si un lien ne mène nulle part. */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import pw from 'playwright-core';
const RACINE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), ICI = path.join(RACINE, 'tests/guide_pdf'), T = path.resolve(process.argv[2] || 'travail');
const QUOI = (process.argv[3] || 'guide,demarrage,memo').split(','), lis = (f) => fs.readFileSync(f, 'utf8');
const MAGICK = ['magick', 'convert'].find((c) => { try { execFileSync(c, ['-version'], { stdio: 'ignore' }); return true; } catch { return false; } });
const SIGLES = JSON.parse(lis(path.join(ICI, 'sigles.json')));
const url = (f) => pathToFileURL(f).href;
// ---------- images : à la taille où elles sont montrées (environ 230 à 300 points par pouce), sinon le PDF pèse trop lourd
const petites = path.join(T, 'petites'); fs.mkdirSync(petites, { recursive: true });
const reduit = (s, nom, args) => { const o = path.join(petites, nom + '.jpg'); if (!fs.existsSync(o) || fs.statSync(o).mtimeMs < fs.statSync(s).mtimeMs) execFileSync(MAGICK, [s, ...args, o]); return url(o); };
const source = Object.fromEntries(fs.readdirSync(path.join(T, 'ecrans')).filter((f) => f.endsWith('.jpg')).map((f) => [f.slice(0, -4), path.join(T, 'ecrans', f)]));
source['mac-radar'] = path.join(RACINE, 'redesign/guide/mac-radar.webp');   // radar : l'image du guide en ligne (le service peut être injoignable ici)
const ecransPour = (nom) => Object.fromEntries(Object.entries(source).map(([k, f]) => [k, nom !== 'guide' ? reduit(f, 'grand-' + k, ['-quality', '84']) : reduit(f, k, ['-resize', /^tel/.test(k) ? '560x>' : /onglet/.test(k) ? '620x>' : '1550x>', '-quality', '76'])]));
let ecrans = {};
const etape = (k, l = 400) => reduit(path.join(T, 'tutos/etapes', k + '.jpg'), `${k}-${l}`, ['-resize', l + 'x', '-gravity', 'southeast', '-background', '#1d2b3a', '-splice', `0x${Math.round(l * .056)}`, '-font', process.env.POLICE || '/System/Library/Fonts/Supplemental/Arial.ttf', '-pointsize', String(Math.round(l * .036)), '-fill', '#ffffff', '-annotate', `+${Math.round(l * .03)}+${Math.round(l * .01)}`, 'Météo simulée', '-quality', l > 500 ? '82' : '62']);
// ---------- tutos : une image par étape importante ; un simple « Appuie sur Carte » rejoint l'étape suivante
const { tutos: TUTOS } = JSON.parse(lis(path.join(T, 'tutos/etapes.json')));
const RANGS = JSON.parse(lis(path.join(T, 'tutos/etapes.json'))).rangs, JOINT = JSON.parse(lis(path.join(ICI, 'tutos.json')));
function tuto(id) {
  const t = TUTOS[id], j = JOINT.joint[id] || [], cartes = []; let garde = '';
  t.etapes.forEach((e, i) => {
    const n = i + 1, texte = e.suite ? '' : (JOINT.court[id] || {})[n] ?? e.texte;
    if (j.includes(n) && n === t.etapes.length) return;   // « Appuie sur Fermer » : rien à montrer
    if (j.includes(n)) { garde += texte + ' '; return; }
    cartes.push({ n, texte: (garde + texte).trim() || 'Voilà ce que tu vois ensuite.' }); garde = '';
  });
  const c = cartes.length, q = c <= 4 || c > 6, cases = q ? (c <= 4 ? 4 : 8) : 6, rang = RANGS.find(([, l]) => l.includes(id))[0];
  const note = c < cases ? `<div class="carte note"><p><b>À refaire dans le site</b><br>Aide, puis « Montre-moi comment faire », puis « ${t.titre} ».</p></div>` : '';
  return `<div class="tuto"><h2 id="t-${id}">${t.titre}</h2><p>${t.sous}. ${rang}, vidéo de ${t.duree} s.</p><div class="cartes ${q ? 'q' : 't'}">${cartes.map((x, i) => `<div class="carte"><img src="${etape(`${id}-${x.n}`)}" alt="${t.titre}, étape ${i + 1}"><p><i>${i + 1}</i>${x.texte}</p></div>`).join('')}${note}</div></div>`;
}
// ---------- modèles : {{ecran:x}}, {{etape:x}}, {{tutos}}, {{icone}} et <div data-guide="ids">
const remplis = (h) => h.replace(/\{\{ecran:([\w-]+)\}\}/g, (_, k) => ecrans[k] || 'manque-' + k).replace(/\{\{etape:([\w-]+)\}\}/g, (_, k) => etape(k, 620))
  .replace('{{tutos}}', () => JOINT.ordre.map(tuto).join('\n')).replaceAll('{{icone}}', url(path.join(RACINE, 'icons/icon512.png')))
  .replace(/ ([»?!:;])(?=[\s<.,)]|$)/gm, '\u00a0$1').replace(/« /g, '«\u00a0');   // espaces insécables : jamais un « ? » seul en début de ligne
if (JOINT.ordre.slice().sort().join() !== Object.keys(TUTOS).sort().join()) throw new Error('tutos.json : ordre incomplet');
const br = await pw.chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}); let rate = 0;
for (const [nom, modele, titre, fichier] of [['guide', 'complet.html', 'Aéro Météo, guide complet', 'aero-meteo-guide.pdf'], ['demarrage', 'demarrage.html', 'Aéro Météo, livret de démarrage', 'aero-meteo-demarrage.pdf'], ['memo', 'memo.html', 'Aéro Météo, débuter en deux pages', 'aero-meteo-memo.pdf']]) {
  if (!QUOI.includes(nom)) continue;
  const html = path.join(T, nom + '.html'); ecrans = ecransPour(nom);
  fs.writeFileSync(html, `<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>${titre}</title><style>${[['Regular', '100 500'], ['SemiBold', '501 690'], ['Bold', '691 900']].map(([f, g]) => `@font-face { font-family: Inter; src: url("${url(path.join(RACINE, `tests/polices/Inter-${f}.woff2`))}"); font-weight: ${g}; }`).join(' ')}\n${lis(path.join(ICI, 'style.css'))}</style></head><body class="${nom !== 'guide' ? 'livret' : ''}"><div id="flux">${remplis(lis(path.join(ICI, modele)))}</div><script>${lis(path.join(ICI, 'page.js'))}</script></body></html>`);
  const p = await br.newPage(); await p.goto(url(html), { waitUntil: 'load' });
  const r = await p.evaluate(async ([guide, ecr, t, sig]) => {
    document.querySelectorAll('[data-guide]').forEach((e) => { e.outerHTML = window.reprends(guide, e.dataset.guide.split(' '), ecr); });
    await Promise.all([...document.fonts].map((f) => f.load())); await Promise.all([...document.images].map((i) => i.decode().catch(() => 0)));
    return window.compose(t, sig);
  }, [lis(path.join(RACINE, 'redesign/guide.html')), ecrans, titre, SIGLES]);
  const sortie = path.join(RACINE, 'redesign/guide', fichier);
  await p.pdf({ path: sortie, preferCSSPageSize: true, printBackground: true, outline: true, tagged: true }); await p.close();
  const o = fs.statSync(sortie).size; if (o > 12e6) r.soucis.push('plus de 12 Mo');
  console.log(`${fichier} : ${r.pages} pages, ${(o / 1e6).toFixed(1).replace('.', ',')} Mo\n  peu remplies : ${r.remplie.map((x, i) => [i + 1, x]).filter(([, x]) => x < 55).map(([i, x]) => `p. ${i} (${x} %)`).join(', ') || 'aucune'}`);
  r.soucis.forEach((s) => { rate++; console.log('  À CORRIGER : ' + s); });
}
await br.close(); process.exit(rate ? 1 : 0);
