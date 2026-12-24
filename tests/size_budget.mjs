// Poids de démarrage de la carte : fichiers chargés par map.html (scripts et styles du dépôt), compressés comme GitHub Pages (gzip).
// Échoue si le total dépasse le budget : le site ne grossit plus sans qu'on le voie. Usage : node tests/size_budget.mjs
import { readFileSync, existsSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const BUDGET_KO = 340;   // 301 Ko le 17/12/2026 ; à relever seulement si l'ajout vaut son poids sur mobile
const files = [...readFileSync(join(ROOT, 'map.html'), 'utf8').matchAll(/(?:src|href)="([^"#:?]+\.(?:js|css))"/g)].map((m) => m[1]).filter((f) => f !== 'config.js' && existsSync(join(ROOT, f)));
const rows = ['map.html', ...files].map((f) => [f, gzipSync(readFileSync(join(ROOT, f)), { level: 9 }).length / 1024]);
rows.sort((a, b) => b[1] - a[1]).forEach(([f, k]) => console.log(`${k.toFixed(0).padStart(5)} Ko  ${f}`));
const total = rows.reduce((s, r) => s + r[1], 0);
console.assert(rows.length > 5, 'size_budget : fichiers de map.html introuvables');
if (total > BUDGET_KO) { console.error(`ÉCHEC : démarrage de la carte ${total.toFixed(0)} Ko compressés > budget ${BUDGET_KO} Ko`); process.exit(1); }
console.log(`OK : démarrage de la carte ${total.toFixed(0)} Ko compressés (budget ${BUDGET_KO} Ko).`);

// Nouveau graphisme (?skin=redesign, refonte #80) : fichiers redesign/ chargés en plus par theme.js, et ce que leurs CSS appellent (polices, images).
// Budget à part : l'ancien graphisme garde le sien (340 Ko) ; celui-ci compte seulement le surplus du nouveau.
const REDESIGN_KO = 40;   // 30 Ko le 24/12/2026, sans les polices B612 (jamais utilisées : la charte prend la police du système) ; menus compris
const refs = (f) => [...readFileSync(join(ROOT, f), 'utf8').matchAll(f.endsWith('.css') ? /url\(\s*['"]?([^'")?#]+)/g : /(redesign\/[\w./-]+\.(?:js|css))/g)]
  .map((m) => (f.endsWith('.css') ? join(dirname(f), m[1]) : m[1])).filter((x) => !/^data:/.test(x));
const extra = [...new Set(refs('theme.js'))];
for (const f of extra.filter((x) => x.endsWith('.css'))) extra.push(...refs(f).filter((x) => !extra.includes(x)));
console.assert(extra.includes('redesign/skin.css') && extra.includes('redesign/shell.js'), 'size_budget : fichiers du nouveau graphisme introuvables dans theme.js');
const missing = extra.filter((f) => !existsSync(join(ROOT, f)));
if (missing.length) { console.error(`ÉCHEC : nouveau graphisme, fichier(s) appelé(s) mais absent(s) : ${missing.join(', ')}`); process.exit(1); }
// polices (woff2) et images déjà compressées : comptées telles quelles
const rx = extra.map((f) => [f, (/\.(woff2?|png|jpe?g|webp|avif)$/.test(f) ? readFileSync(join(ROOT, f)).length : gzipSync(readFileSync(join(ROOT, f)), { level: 9 }).length) / 1024]);
rx.sort((a, b) => b[1] - a[1]).forEach(([f, k]) => console.log(`${k.toFixed(1).padStart(5)} Ko  ${f}`));
const totalR = rx.reduce((s, r) => s + r[1], 0);
if (totalR > REDESIGN_KO) { console.error(`ÉCHEC : nouveau graphisme ${totalR.toFixed(0)} Ko de plus au démarrage > budget ${REDESIGN_KO} Ko`); process.exit(1); }
console.log(`OK : nouveau graphisme ${totalR.toFixed(0)} Ko de plus au démarrage (budget ${REDESIGN_KO} Ko), soit ${(total + totalR).toFixed(0)} Ko en tout.`);
