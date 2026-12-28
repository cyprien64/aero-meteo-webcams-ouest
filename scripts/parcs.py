#!/usr/bin/env python3
"""Parcs nationaux et réserves naturelles : hauteurs minimales de survol (AIP ENR 5.7-3) et contours (INPN, via l'IGN).
À lancer à la main quand l'AIP change : python3 scripts/parcs.py <page ENR 5.7 : adresse ou fichier> ; écrit data/parcs.json.
Une zone sans contour trouvé garde son point publié (p) : le site le dit et prévient à proximité."""
import json, math, os, re, sys, unicodedata, urllib.request

WFS = 'https://data.geopf.fr/wfs/ows?SERVICE=WFS&VERSION=2.0.0&REQUEST=GetFeature&OUTPUTFORMAT=application/json&SRSNAME=EPSG:4326&TYPENAMES='
COUCHES = ('patrinat_pn2:pn', 'patrinat_rnn:rnn', 'patrinat_rnc:pnm')
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'data', 'parcs.json')
# noms de l'AIP trop différents de ceux de l'INPN
ALIAS = {'PARC NATIONAL DES PYRENEES OCCIDENTALES': 'Pyrénées', 'NEOUVIELLE': 'Néouvielle', 'GRAND LIEU': 'Lac De Grand-Lieu', 'HAUTE VALLEE DE LA SEVERAISSE': 'Haute Vallée De La Rivière De La Séveraisse',
         'HAUTE VALLEE DE SAINT PIERRE': None, 'VERSANT NORD DES PICS DU COMBEYNOT': None}
VIDES = set('des les parc national nationale reserve naturelle vallee haute haut hauts foret baie marais etang etangs grand sur massif ile iles plateau plateaux perimetre protection'.split())


def lire(src):
    if os.path.exists(src):
        return open(src, encoding='utf8').read()
    return urllib.request.urlopen(urllib.request.Request(src, headers={'User-Agent': 'Mozilla/5.0'}), timeout=90).read().decode('utf8')


def degres(s):
    m = re.match(r"(\d+)°(\d+)'([\d.]+)\"\s*([NSEW])", s)
    return m and (int(m[1]) + int(m[2]) / 60 + float(m[3]) / 3600) * (-1 if m[4] in 'WS' else 1)


def zones(html):
    """[(numéro, nom, latitude, longitude, hauteur en ft)] de ENR 5.7-3 ; les zones sans hauteur publiée (« - ») sont laissées."""
    t = re.sub(r'<[^>]+>', '\n', html).replace('&nbsp;', ' ').replace('&#176;', '°').replace('&quot;', '"').replace('&#39;', "'")
    L = [x.strip(' |\t\r') for x in t.split('\n')]
    L = [x for x in L if x and x not in '.,|']
    L = L[max(i for i, x in enumerate(L) if x.startswith('ENR 5.7-3')):]
    out = []
    for i in range(len(L) - 4):
        if re.fullmatch(r'\d{3}', L[i]) and degres(L[i + 2]) and degres(L[i + 3]):
            h = re.match(r'(\d+)\s*ft\s*ASFC', L[i + 4])
            if h:
                out.append((L[i], L[i + 1], degres(L[i + 2]), degres(L[i + 3]), int(h[1])))
    return out


def mots(s):
    s = unicodedata.normalize('NFD', s.lower().replace('œ', 'oe')).encode('ascii', 'ignore').decode()
    return {w for w in re.sub('[^a-z ]', ' ', s).split() if len(w) > 1 and w not in VIDES}


def anneaux(f):
    g = f['geometry']
    return [q[0] for q in (g['coordinates'] if g['type'] == 'MultiPolygon' else [g['coordinates']])]


def simplifie(P, tol=0.05):
    """Douglas-Peucker, tolérance en NM (0,05 NM = 90 m) ; P : [[lon, lat]…] → [[lat, lon]…]"""
    k = math.cos(math.radians(P[0][1])) * 60
    X = [(p[0] * k, p[1] * 60) for p in P]
    garde, pile = {0, len(X) - 1}, [(0, len(X) - 1)]
    milieu = max(range(len(X)), key=lambda i: math.dist(X[0], X[i]))
    garde.add(milieu)
    pile = [(0, milieu), (milieu, len(X) - 1)]
    while pile:
        a, b = pile.pop()
        (ax, ay), (bx, by) = X[a], X[b]
        n = math.hypot(bx - ax, by - ay)
        best, d = None, tol
        for i in range(a + 1, b):
            x, y = X[i]
            e = abs((bx - ax) * (ay - y) - (ax - x) * (by - ay)) / n if n else math.hypot(x - ax, y - ay)
            if e > d:
                best, d = i, e
        if best:
            garde.add(best)
            pile += [(a, best), (best, b)]
    return [[round(P[i][1], 4), round(P[i][0], 4)] for i in sorted(garde)]


def associe(z, F):
    """contour INPN d'une zone de l'AIP : un mot du nom en commun, le plus de mots d'abord, puis le plus près (moins de 15 NM)"""
    nom, la, lo = z[1], z[2], z[3]
    if nom in ALIAS and ALIAS[nom] is None:
        return None
    vise = mots(ALIAS.get(nom, nom))
    best = None
    for f in F:
        n = f['properties']['nom_site']
        m = mots(n)
        if 'Adh' in n or 'rimètre' in n or not vise & m:
            continue
        d = min(math.hypot((p[1] - la) * 60, (p[0] - lo) * 60 * math.cos(math.radians(la))) for r in anneaux(f) for p in r[::5])
        note = (len(vise ^ m), d)
        if d < 15 and (best is None or note < best[0]):
            best = (note, f)
    return best and best[1]


def main(src):
    Z = zones(lire(src))
    F = [f for c in COUCHES for f in json.loads(lire(WFS + c))['features']]
    out = []
    for z in Z:
        f = associe(z, F)
        e = {'n': z[1], 'ft': z[4]}
        if f:
            e['poly'] = [q for q in (simplifie(r) for r in anneaux(f)) if len(q) > 3]
        if not e.get('poly'):
            e.pop('poly', None)
            e['p'] = [round(z[2], 4), round(z[3], 4)]
        out.append(e)
        print(z[0], z[1], z[4], '=>', f['properties']['nom_site'].strip() if f else 'AUCUN CONTOUR', sum(len(q) for q in e.get('poly', [])))
    m = re.search(r'valide à partir du (\d+ \w+ \d{4})', lire(src))
    json.dump({'source': 'SIA AIP ENR 5.7-3 ; contours INPN (PatriNat), via IGN Géoplateforme', 'aip': m[1] if m else None, 'data': out}, open(OUT, 'w', encoding='utf8'), ensure_ascii=False, separators=(',', ':'))
    print(len(out), 'zones,', os.path.getsize(OUT) // 1024, 'Ko')


if __name__ == '__main__':
    assert degres('42°51\'00"N') == 42.85 and len(simplifie([[0, 43], [.1, 43], [.2, 43], [.2, 43.2], [0, 43.2], [0, 43]])) == 5
    main(sys.argv[1])
