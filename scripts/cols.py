"""Cols routiers et sentiers des Alpes, de Corse, du Massif central, du Jura et des Vosges -> data/cols.json : [nom, altitude (m), latitude, longitude].
Nom, position et altitude : OpenStreetMap (ODbL). Altitude contrôlée une par une avec le relief de l'IGN : écart de 30 m au plus, la plus haute est gardée ; sinon le col est retiré.
Les Pyrénées sont dans prepavol.js (COLS). Usage : python3 scripts/cols.py <reponse_overpass.json> data/cols.json"""
import json, re, sys, time, urllib.request

REQUETE = '[out:json][timeout:90];(' + ''.join(f'node["mountain_pass"="yes"]["name"]["ele"]({z});' for z in ('43.4,1.9,46.4,4.9', '43.5,4.9,46.5,7.8', '46.0,5.3,47.6,7.2', '47.6,6.6,48.7,7.6', '41.3,8.5,43.1,9.7')) + ');out;'
IGN = 'https://data.geopf.fr/altimetrie/1.0/calcul/alti/rest/elevation.json'


def get(url, corps=None):
    for i in range(4):
        try:
            r = urllib.request.Request(url, data=corps, headers={'User-Agent': 'cols-script/1.0', **({'Content-Type': 'application/json'} if corps else {})})
            return json.load(urllib.request.urlopen(r, timeout=60))
        except Exception as e:
            err = e; time.sleep(3 * (i + 1))
    raise err


def garde(ele, ign):
    """altitude retenue, ou None si les deux sources ne se confirment pas"""
    return max(round(ele), round(ign)) if ign is not None and ign > -100 and abs(ele - ign) <= 30 else None


assert garde(1000, 1020) == 1020 and garde(1000, 1031) is None and garde(1000, -99999) is None and garde(1000, None) is None

if __name__ == '__main__':
    L, vus = [], set()
    for n in json.load(open(sys.argv[1]))['elements']:
        m = re.match(r'\s*(\d+(?:[.,]\d+)?)\s*m?\s*$', n['tags']['ele'])
        if m and n['id'] not in vus:
            vus.add(n['id']); L.append((n['tags']['name'].strip(), float(m[1].replace(',', '.')), round(n['lat'], 4), round(n['lon'], 4)))
    out = []
    for i in range(0, len(L), 150):
        P = L[i:i + 150]
        z = get(IGN, json.dumps({'lon': '|'.join(str(p[3]) for p in P), 'lat': '|'.join(str(p[2]) for p in P), 'resource': 'ign_rge_alti_wld', 'delimiter': '|', 'zonly': 'true'}).encode())['elevations']
        assert len(z) == len(P)
        out += [[p[0], g, p[2], p[3]] for p, a in zip(P, z) if (g := garde(p[1], a)) is not None]
    out.sort(key=lambda c: (c[2], c[3]))
    open(sys.argv[2], 'w', encoding='utf8').write('[\n' + ',\n'.join(json.dumps(c, ensure_ascii=False, separators=(',', ':')) for c in out) + '\n]\n')
    print(len(L), 'cols lus,', len(out), 'gardés')
