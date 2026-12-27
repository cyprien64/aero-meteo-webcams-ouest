#!/usr/bin/env python3
"""Ce qui a changé dans les cartes VAC au dernier cycle AIRAC.
Usage : airac.py <dossier des anciennes VAC> <dossier des VAC en vigueur> <dossier de sortie>
Compare les PDF page par page, en image. Sortie : index.json et, pour chaque page modifiée, l'ancienne et la nouvelle avec les différences entourées (webp).
Lancé une fois par cycle par .github/workflows/airac.yml ; Pillow et poppler (pdftoppm) requis. Aucune interprétation : le site montre, le pilote lit."""
import json
import os
import re
import subprocess
import sys
import tempfile
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone

from PIL import Image, ImageChops, ImageDraw, ImageFilter

DPI, CASE, MARGE = 150, 10, 0.07   # résolution, côté d'une case en pixels, bandes haut et bas ignorées (date et numéro d'amendement, changés sur toute page rééditée)


def zones(a, b):
    """Rectangles (x0, y0, x1, y1) des différences entre deux images grises de même taille ; cases voisines réunies."""
    # un pixel compte s'il sort de ce que montre l'autre édition à un pixel près : un dessin décalé d'un rien n'est pas une différence, un chiffre changé en est une
    hors = lambda x, y: ImageChops.lighter(ImageChops.subtract(x, y.filter(ImageFilter.MaxFilter(3))), ImageChops.subtract(y.filter(ImageFilter.MinFilter(3)), x))   # noqa: E731
    d = ImageChops.lighter(hors(a, b), hors(b, a)).point(lambda v: 255 if v > 50 else 0)
    w, h = d.size
    d.paste(0, (0, 0, w, int(h * MARGE))); d.paste(0, (0, int(h * (1 - MARGE)), w, h))
    g = d.resize((w // CASE + 1, h // CASE + 1), Image.Resampling.BOX, box=(0, 0, min(w, (w // CASE + 1) * CASE), min(h, (h // CASE + 1) * CASE)))
    px = g.load()
    reste = {(x, y) for x in range(g.width) for y in range(g.height) if px[x, y] > 5}
    out = []
    while reste:
        pile = [reste.pop()]; bloc = []
        while pile:
            x, y = pile.pop(); bloc.append((x, y))
            for i in range(-2, 3):
                for j in range(-2, 3):
                    if (x + i, y + j) in reste:
                        reste.discard((x + i, y + j)); pile.append((x + i, y + j))
        if len(bloc) > 1 or px[bloc[0]] > 15:   # une case seule à peine touchée : bruit de dessin
            xs = [c[0] for c in bloc]; ys = [c[1] for c in bloc]
            out.append((max(0, min(xs) * CASE - 6), max(0, min(ys) * CASE - 6), min(w - 1, (max(xs) + 1) * CASE + 6), min(h - 1, (max(ys) + 1) * CASE + 6)))
    return sorted(out, key=lambda r: (r[1], r[0]))


def _essai():
    a = Image.new('L', (400, 600), 255); b = a.copy(); ImageDraw.Draw(b).rectangle((100, 300, 140, 320), fill=0); ImageDraw.Draw(b).rectangle((10, 5, 200, 20), fill=0)
    z = zones(a, b); assert zones(a, a) == [] and len(z) == 1 and z[0][0] <= 100 and z[0][2] >= 140 and z[0][1] <= 300 and z[0][3] >= 320, z


_essai()


def motif(pdf, n):
    """« CHG : … » : raison du changement écrite par le SIA en bas de la page n, ou None."""
    t = subprocess.run(['pdftotext', '-f', str(n), '-l', str(n), '-raw', pdf, '-'], capture_output=True, text=True, timeout=60).stdout
    m = re.search(r'CHG\s*:\s*(.+?)(?:©|\n\s*\n|$)', t, re.S)
    return re.sub(r'\s+', ' ', m.group(1)).strip()[:300] or None if m else None


def pages(pdf, tmp, nom):
    subprocess.run(['pdftoppm', '-r', str(DPI), '-png', pdf, os.path.join(tmp, nom)], check=True, capture_output=True, timeout=180)
    return [Image.open(os.path.join(tmp, f)).convert('RGB') for f in sorted(os.listdir(tmp)) if f.startswith(nom + '-')]


def apparie(A, B):
    """Associe les pages des deux éditions, dans l'ordre : [(ancienne ou None, nouvelle ou None)]. Même nombre de pages : une à une ; sinon, la meilleure ressemblance."""
    if len(A) == len(B):
        return list(zip(range(len(A)), range(len(B))))
    petit = lambda im: im.convert('L').resize((60, 85))   # noqa: E731
    a, b = [petit(x) for x in A], [petit(x) for x in B]
    ecart = lambda i, j: sum(k * v for k, v in enumerate(ImageChops.difference(a[i], b[j]).histogram())) / 5100   # noqa: E731
    n, m, trou = len(A), len(B), 12
    c = [[0] * (m + 1) for _ in range(n + 1)]
    for i in range(n, -1, -1):
        for j in range(m, -1, -1):
            if i < n or j < m:
                c[i][j] = min(([ecart(i, j) + c[i + 1][j + 1]] if i < n and j < m else []) + ([trou + c[i + 1][j]] if i < n else []) + ([trou + c[i][j + 1]] if j < m else []))
    i = j = 0; out = []
    while i < n or j < m:
        if i < n and j < m and abs(c[i][j] - ecart(i, j) - c[i + 1][j + 1]) < 1e-6:
            out.append((i, j)); i += 1; j += 1
        elif i < n and abs(c[i][j] - trou - c[i + 1][j]) < 1e-6:
            out.append((i, None)); i += 1
        else:
            out.append((None, j)); j += 1
    return out


def compare(icao, vieux, neuf, sortie):
    """Pages modifiées d'un terrain : [{ p, n (différences), av, ap }], ou None si rien n'a changé."""
    with tempfile.TemporaryDirectory() as tmp:
        A, B = pages(vieux, tmp, 'a'), pages(neuf, tmp, 'b')
        if not A or not B:
            raise RuntimeError('PDF sans page')
        out = []
        for i, j in apparie(A, B):
            a, b = (A[i] if i is not None else None), (B[j] if j is not None else None)
            p = {'p': (j if j is not None else i) + 1}
            if a is not None and b is not None:
                if a.size != b.size:
                    a = a.resize(b.size)
                z = zones(a.convert('L'), b.convert('L'))
                if not z:
                    continue
                p['n'] = len(z)
                for im in (a, b):
                    d = ImageDraw.Draw(im)
                    for r in z:
                        d.rounded_rectangle(r, 8, outline=(220, 0, 60), width=3)
            if b is not None and motif(neuf, j + 1):
                p['chg'] = motif(neuf, j + 1)
            for cle, im in (('av', a), ('ap', b)):
                if im is not None:
                    p[cle] = f'{icao}-{p["p"]}{"x" if b is None else ""}-{cle}.webp'; im.save(os.path.join(sortie, p[cle]), 'WEBP', quality=55, method=4)
            out.append(p)
        return out or None


def main(vieux, neuf, sortie):
    lis = lambda d: open(os.path.join(d, 'cycle.txt')).read().strip()   # noqa: E731
    os.makedirs(sortie, exist_ok=True)
    noms = lambda d: {f[:-4] for f in os.listdir(d) if f.endswith('.pdf')}   # noqa: E731
    va, vb = noms(vieux), noms(neuf); data, rates = {}, []

    def un(i):
        a, b = os.path.join(vieux, i + '.pdf'), os.path.join(neuf, i + '.pdf')
        if open(a, 'rb').read() == open(b, 'rb').read():
            return i, None
        try:
            return i, compare(i, a, b, sortie)
        except Exception as e:  # noqa: BLE001
            print('  ', i, e); return i, e
    with ThreadPoolExecutor(os.cpu_count() or 2) as ex:
        for i, r in ex.map(un, sorted(va & vb)):
            if isinstance(r, Exception):
                rates.append(i)
            elif r:
                data[i] = r
    out = {'generated': datetime.now(timezone.utc).isoformat(), 'avant': lis(vieux), 'cycle': lis(neuf), 'compares': sorted(va & vb), 'rates': rates, 'nouveaux': sorted(vb - va), 'retires': sorted(va - vb), 'data': data}
    json.dump(out, open(os.path.join(sortie, 'index.json'), 'w'), ensure_ascii=False)
    print(f"{len(data)} VAC modifiées sur {len(va & vb)} ({out['avant']} → {out['cycle']}), {len(rates)} non comparées, {len(out['nouveaux'])} nouvelles, {len(out['retires'])} retirées")


if __name__ == '__main__':
    main(*sys.argv[1:4])
