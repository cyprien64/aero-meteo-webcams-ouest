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
