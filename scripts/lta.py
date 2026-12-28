"""Parties de la LTA France classées E au-dessus des montagnes -> data/lta.json : [nom, plafond de la classe E (niveau de vol), polygone].
Limites latérales : AIP France ENR 2.1.2 ; plafonds : ENR 1.4 § 3. Partout ailleurs en France, la LTA est de classe D du FL 115 (ou 3000 ft ASFC s'il est plus haut) au FL 195.
Une frontière est remplacée par une ligne droite : le bout de France laissé dehors compte en classe D, la plus exigeante.
Usage : python3 scripts/lta.py <FR-ENR-2.1-fr-FR.html> data/lta.json 2026-12-24"""
import html, json, os, re, sys
sys.path.insert(0, os.path.dirname(__file__))
from collect import parse_geometry

PLAFONDS = {'Alpes 1': 195, 'Alpes 2 Vercors': 125, 'Alpes 3 Belledonne': 145, 'Alpes 4 Bauges': 125, 'Alpes 5 Vanoise': 175, 'Alpes 6 Mont Blanc': 175, 'Alpes 7 Aravis': 135,
            'Verdon': 135, 'Pyrenees 1': 195, 'Pyrenees 2': 195, 'Pyrenees 3': 195}

if __name__ == '__main__':
    t = re.sub(r'\s+', ' ', html.unescape(re.sub(r'<[^>]+>', ' ', open(sys.argv[1], encoding='utf-8', errors='ignore').read())))
    out = []
    for nom, fl in PLAFONDS.items():
        m = re.search(r'LTA FRANCE partie \d+ ' + re.escape(nom) + r' (?=\d)', t)
        assert m, f'{nom} introuvable : nouvelle rédaction de l\'AIP ?'
        bout = t[m.end():m.end() + 4000]
        pts, fin = parse_geometry(bout)
        suite = bout[fin:fin + 400]
        assert len(pts) >= 5 and re.match(r'\s*[DE] FL ?\d{3}', suite), (nom, len(pts), suite[:80])
        # la classe E s'arrête où commence la classe D, ou monte jusqu'au FL 195
        k = re.match(r'\s*([DE]) FL ?(\d{3}) -+ FL ?(\d{3})', suite)
        assert int(k[3] if k[1] == 'D' else k[2]) == fl, (nom, suite[:60])
        out.append([nom, fl, [[round(a, 4), round(o, 4)] for a, o in pts]])
    json.dump({'source': 'SIA, AIP France ENR 1.4 et ENR 2.1.2', 'cycle': sys.argv[3], 'data': out}, open(sys.argv[2], 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
    print(len(out), 'parties')
