#!/usr/bin/env python3
"""Lumières de la nuit au sol, pour « Les trous noirs » de la Fiche nuit (redesign/nuit.js).
Source : NASA GIBS, couche VIIRS_Black_Marble, image de 2016, sans compte (domaine public, mention demandée). À relancer seulement si la NASA publie une image plus récente.
Usage : python3 scripts/lumieres.py  →  data/lumieres.png : 1536 × 1536, gris, un point sur deux de l'image de niveau 8 (le plus clair des quatre est gardé)."""
import io, os, sys, time, urllib.request
from concurrent.futures import ThreadPoolExecutor
from PIL import Image, ImageFilter
Z, X0, Y0, N = 8, 124, 85, 12   # mêmes nombres dans redesign/nuit.js
URL = 'https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/VIIRS_Black_Marble/default/2016-01-01/GoogleMapsCompatible_Level8/%d/%d/%d.png'

def tuile(k):
    x, y = X0 + k % N, Y0 + k // N
    for essai in range(3):
        try:
            with urllib.request.urlopen(urllib.request.Request(URL % (Z, y, x), headers={'User-Agent': 'aero-meteo'}), timeout=40) as r: return k, Image.open(io.BytesIO(r.read())).convert('RGB').getchannel('R')   # rouge : les lampes sont jaunes, le fond est bleu nuit
        except Exception as e:
            if essai == 2: raise SystemExit(f'image {x}/{y} : {e}')
            time.sleep(3)

def main():
    im = Image.new('L', (N * 256, N * 256))
    with ThreadPoolExecutor(6) as P:
        for k, t in P.map(tuile, range(N * N)): im.paste(t, (k % N * 256, k // N * 256))
    im = im.filter(ImageFilter.MaxFilter(3)).resize((N * 128, N * 128), Image.NEAREST).point(lambda v: 0 if v < 40 else v // 16 * 16)   # sous 40 : fond de l'image, pas une lampe
    clair = sum(im.histogram()[40:]) / (N * 128) ** 2
    if not .01 < clair < .6: sys.exit(f'image douteuse : {clair:.1%} de points éclairés')
    p = os.path.join(os.path.dirname(__file__), '..', 'data', 'lumieres.png'); im.save(p, optimize=True); print(f'{os.path.getsize(p) // 1024} Ko, {clair:.1%} de points éclairés')

if __name__ == '__main__': main()
