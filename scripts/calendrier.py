"""Calendrier du ciel : par station METAR, mois et heure UTC, part des observations où le vol à vue était possible.
Lancé à la main une fois par an : python3 scripts/calendrier.py 2022 2026 [dossier de travail]. Source : archive METAR publique de l'Iowa Environmental Mesonet.
Résultats : data/calendrier.json, et data/ciel/<station>.bin (un octet par heure, pour redesign/jumeaux.js et redesign/remonte.js). Une station déjà téléchargée dans le dossier de travail n'est pas redemandée."""
import csv
import io
import json
import os
import sys
import time
import urllib.parse
import urllib.request
from datetime import datetime

URL = 'https://mesonet.agron.iastate.edu/cgi-bin/request/asos.py'
SITE = 'https://cyprien64.github.io/aero-meteo-webcams-ouest/data/live/metar.json'
MINI = 40   # moins d'observations dans une case : pas de chiffre


def _n(x):
    try:
        return float(x)
    except (TypeError, ValueError):
        return None


def lecture(r):
    """(possible, confortable) pour une ligne de l'archive ; None si la visibilité ou les nuages manquent.
    Visibilité en miles terrestres, plafonds en pieds au-dessus du terrain, vent en nœuds."""
    vis = _n(r.get('vsby'))
    couches = [((r.get(f'skyc{i}') or '').strip(), _n(r.get(f'skyl{i}'))) for i in (1, 2, 3)]
    if vis is None:
        return None
    # shortcut: CAVOK et « 9999 ////// » arrivent pareils de l'archive, comptés sans plafond ; demander la colonne metar si l'écart compte un jour
    if vis < 6.2 and not any(c for c, _ in couches):
        return None
    hauts = [0 if h is None else h for c, h in couches if c in ('BKN', 'OVC', 'VV')]
    plafond, m = min(hauts, default=99999), vis * 1609.344
    vent = max(_n(r.get('sknt')) or 0, _n(r.get('gust')) or 0)
    return m >= 4990 and plafond >= 1500, m >= 7990 and plafond >= 3000 and vent <= 15


VIS, PLAFOND, VENT = (790, 1490, 2990, 4990, 7990, 9900), (200, 500, 1000, 1500, 3000, 5000), (8, 16, 25)   # bornes des classes : mètres, pieds, nœuds
VIDE = 255


def classes(r):
    """(visibilité 0 à 6, plafond 0 à 6, vent 0 à 3) pour une ligne ; 6 : au moins 10 km, au moins 5 000 ft ou pas de plafond. None comme lecture()."""
    if lecture(r) is None:
        return None
    hauts = [_n(r.get(f'skyl{i}')) or 0 for i in (1, 2, 3) if (r.get(f'skyc{i}') or '').strip() in ('BKN', 'OVC', 'VV')]
    vent = max(_n(r.get('sknt')) or 0, _n(r.get('gust')) or 0)
    return sum(_n(r.get('vsby')) * 1609.344 >= x for x in VIS), sum(min(hauts, default=99999) >= x for x in PLAFOND), sum(vent >= x for x in VENT)


def histoire(lignes, a, b):
    """Un octet par heure UTC du 1er janvier de a au 31 décembre de b : visibilité * 32 + plafond * 4 + vent, la pire observation de l'heure ; 255 sans observation."""
    t0 = datetime(a, 1, 1)
    o = bytearray([VIDE]) * int((datetime(b + 1, 1, 1) - t0).total_seconds() // 3600)
    for r in lignes:
        c = classes(r)
        if c is None:
            continue
        i = int((datetime.fromisoformat(f"{r['valid'][:13]}:00") - t0).total_seconds() // 3600)
        if 0 <= i < len(o):
            if o[i] != VIDE:
                c = min(c[0], o[i] >> 5), min(c[1], o[i] >> 2 & 7), max(c[2], o[i] & 3)
            o[i] = c[0] * 32 + c[1] * 4 + c[2]
    return bytes(o)


def compte(lignes):
    """12 mois × 24 heures : [observations, possibles, confortables] ; une seule observation par heure et par jour, la pire."""
    heures = {}
    for r in lignes:
        v, q = lecture(r), r.get('valid') or ''
        if v is None or len(q) < 13:
            continue
        k, a = q[:13], heures.get(q[:13])
        heures[k] = v if a is None else (a[0] and v[0], a[1] and v[1])
    t = [[[0, 0, 0] for _ in range(24)] for _ in range(12)]
    for k, (p, c) in heures.items():
        x = t[int(k[5:7]) - 1][int(k[11:13])]
        x[0] += 1
        x[1] += p
        x[2] += c
    return t


def code(t, i):
    """Une chaîne de 48 caractères par mois : deux chiffres par heure, « -- » sans assez d'observations, 99 au plus."""
    return [''.join('--' if h[0] < MINI else f'{min(99, round(100 * h[i] / h[0])):02d}' for h in mois) for mois in t]


def prends(url, essais=6):
    for n in range(essais):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': 'python-urllib calendrier'}), timeout=300) as r:
                return r.read().decode('utf-8', 'replace')
        except OSError as e:
            print('  nouvel essai :', e, flush=True)
            time.sleep(30 * (n + 1))
    return None


def main():
    a, b, dossier = int(sys.argv[1]), int(sys.argv[2]), sys.argv[3] if len(sys.argv) > 3 else 'calendrier-cache'
    os.makedirs(dossier, exist_ok=True)
    os.makedirs('data/ciel', exist_ok=True)
    d = json.loads(prends(SITE))
    d = d.get('data', d)
    d = d.get('met', d) if isinstance(d, dict) else d
    ids = sorted({x['icaoId'] for x in d} if isinstance(d, list) else d)
    print(len(ids), 'stations', flush=True)
    sortie = {}
    for s in ids:
        f = os.path.join(dossier, f'{s}-{a}-{b}.csv')
        if not os.path.exists(f):
            q = [('station', s)] + [('data', x) for x in ('vsby', 'skyc1', 'skyl1', 'skyc2', 'skyl2', 'skyc3', 'skyl3', 'sknt', 'gust')]
            q += [('sts', f'{a}-01-01T00:00Z'), ('ets', f'{b + 1}-01-01T00:00Z'), ('tz', 'UTC'), ('format', 'onlycomma'), ('missing', 'empty'), ('trace', 'empty'), ('report_type', '3')]
            txt = prends(f'{URL}?{urllib.parse.urlencode(q)}')
            if txt is None or not txt.startswith('station,'):
                print(s, 'illisible', flush=True)
                continue
            with open(f, 'w') as h:
                h.write(txt)
            time.sleep(3)
        with open(f) as h:
            lignes = list(csv.DictReader(io.StringIO(h.read())))
        t = compte(lignes)
        n = sum(x[0] for m in t for x in m)
        print(s, n, flush=True)
        if n >= 3000:
            with open(f'data/ciel/{s}.bin', 'wb') as h:
                h.write(histoire(lignes, a, b))
            sortie[s] = {'n': n, 'p': code(t, 1), 'c': code(t, 2)}
    with open('data/calendrier.json', 'w') as h:
        json.dump({'source': 'METAR : archive publique Iowa Environmental Mesonet', 'de': a, 'a': b, 'data': sortie}, h, ensure_ascii=False, separators=(',', ':'))
    print('fini :', len(sortie), 'stations', flush=True)


if __name__ == '__main__':
    main()
