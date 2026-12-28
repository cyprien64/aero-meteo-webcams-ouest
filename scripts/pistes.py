#!/usr/bin/env python3
"""Fabrique data/pistes.json : pour chaque piste d'une carte VAC, ses deux bouts et son profil en long.
Bouts et largeur : OpenStreetMap (ODbL). Altitudes : IGN RGE ALTI (Licence Ouverte), tous les 1/20 de la longueur.
Une piste n'est gardée que si son axe et sa longueur correspondent à ceux de la VAC ; sinon elle est absente et le site le dit.
À relancer à la main une ou deux fois par an : python3 scripts/pistes.py vac.json osm.json data/pistes.json
(vac.json = data/live/vac.json publié ; osm.json = Overpass : [out:json];way["aeroway"="runway"](41.2,-5.4,51.2,9.7);out tags geom;)"""
import json, math, re, sys, time, urllib.request

N = 21
IGN = 'https://data.geopf.fr/altimetrie/1.0/calcul/alti/rest/elevation.json'


def plan(la0, lo0):
    c = math.cos(math.radians(la0))
    return (lambda la, lo: ((lo - lo0) * 111320 * c, (la - la0) * 110950)), (lambda x, y: (la0 + y / 110950, lo0 + x / 111320 / c))


def ecart(a, b, mod=360):
    return abs((a - b + mod / 2) % mod - mod / 2)


def axes(ways, axe):
    """Regroupe les morceaux d'une même piste (même axe à 6° près, moins de 25 m de côté) : [(s0, s1, t, refs, largeur)]"""
    ux, uy = math.sin(math.radians(axe)), math.cos(math.radians(axe))
    L = []
    for w in ways:
        P = w['P']
        if P[0] == P[-1] and len(P) > 3:
            continue   # contour de la piste, pas son axe
        dx, dy = P[-1][0] - P[0][0], P[-1][1] - P[0][1]
        if math.hypot(dx, dy) < 40 or ecart(math.degrees(math.atan2(dx, dy)), axe, 180) > 6:
            continue
        s = [x * ux + y * uy for x, y in P]
        t = [x * uy - y * ux for x, y in P]
        L.append([min(s), max(s), t[s.index(min(s))], t[s.index(max(s))], w['ref'], w['w']])
    L.sort()
    G = []
    for m in L:
        g = next((g for g in G if abs(g[3] - m[2]) < 25 and m[0] - g[1] < 80), None)
        if g:
            if m[1] > g[1]:
                g[1], g[3] = m[1], m[3]
            g[4] = g[4] or m[4]
            g[5] = g[5] or m[5]
        else:
            G.append(m)
    return G, (ux, uy)


def paires(v):
    """[(nom, nom opposé, QFU vrai, longueur)] d'après le tableau de la VAC, sinon ses listes QFU et dimensions"""
    var, out, D = v.get('var') or 0, [], v.get('dist') or []
    for i, d in enumerate(D):
        if not d[2]:
            continue
        n, suf = int(d[0][:2]), d[0][2:]
        if n > 18 and any(int(e[0][:2]) == n - 18 for e in D):
            continue
        opp = next((e for e in D if int(e[0][:2]) == (n + 18 if n <= 18 else n - 18) and e[2] == d[2] and e[6] == d[6]), None)
        inv = {'L': 'R', 'R': 'L'}.get(suf, suf)
        nom2 = opp[0] if opp else f'{(n + 17) % 36 + 1:02d}{inv}'
        out.append((d[0], nom2, (d[1] + var) % 360, d[2]))
    return out


def choisit(G, long, nom, nom2):
    """la piste dont la longueur correspond ; None si aucune, ou si deux se valent et que rien ne les départage"""
    ok = sorted((abs(g[1] - g[0] - long), i) for i, g in enumerate(G) if abs(g[1] - g[0] - long) <= max(60, .07 * long))
    if not ok:
        return None
    noms = {nom, nom2}
    par_nom = [i for _, i in ok if noms & set(re.findall(r'\d\d[LRC]?', G[i][4] or ''))]
    if len(par_nom) == 1:
        return G[par_nom[0]]
    if len(ok) > 1 and ok[1][0] - ok[0][0] < 40:
        return None
    return G[ok[0][1]]


def paliers(z):
    """vrai si le profil est en escalier : l'IGN dégrade les altitudes des grosses demandes"""
    return max(z) - min(z) > 1 and sum(abs(a - b) < .005 for a, b in zip(z, z[1:])) > len(z) * .3


def altitudes(pts):
    """Altitudes d'une seule piste par demande ; None si l'IGN ne répond pas, sort de sa zone, ou rend un profil en escalier."""
    q = json.dumps({'lon': '|'.join(f'{p[1]:.6f}' for p in pts), 'lat': '|'.join(f'{p[0]:.6f}' for p in pts), 'resource': 'ign_rge_alti_wld', 'delimiter': '|', 'zonly': 'true', 'indent': 'false'}).encode()
    for essai in range(6):
        time.sleep(.3)   # l'IGN refuse plus de 5 demandes par seconde
        try:
            with urllib.request.urlopen(urllib.request.Request(IGN, q, {'Content-Type': 'application/json'}), timeout=30) as r:
                z = json.load(r)['elevations']
            if len(z) == len(pts) and min(z) > -50 and not paliers(z):
                return [round(x, 2) for x in z]
        except (OSError, ValueError, KeyError) as e:
            time.sleep(20 if getattr(e, 'code', 0) == 429 else 2)
    return None


def main(fvac, fosm, sortie):
    V = json.load(open(fvac, encoding='utf8'))
    V = V.get('data', V)
    W = [w for w in json.load(open(fosm, encoding='utf8'))['elements'] if w.get('geometry')]
    res, sans = {}, []
    for ic, v in sorted(V.items()):
        if v.get('la') is None:
            continue
        vers, retour = plan(v['la'], v['lo'])
        pres = []
        for w in W:
            g = w['geometry'][0]
            if abs(g['lat'] - v['la']) < .05 and abs(g['lon'] - v['lo']) < .07:
                m = re.match(r'[\d.]+', w['tags'].get('width', ''))
                pres.append({'P': [vers(p['lat'], p['lon']) for p in w['geometry']], 'ref': w['tags'].get('ref'), 'w': float(m[0]) if m else None})
        vues = {}
        for nom, nom2, axe, long in paires(v):
            G, (ux, uy) = axes(pres, axe)
            g = choisit(G, long, nom, nom2)
            if not g:
                sans.append(f'{ic} {nom}')
                continue
            if vues.setdefault(tuple(g[:4]), nom) != nom:   # deux pistes de la VAC pour un seul tracé : aucune n'est sûre
                res[ic] = [x for x in res[ic] if x['n'][0] != vues[tuple(g[:4])]]
                sans += [f'{ic} {nom}', f'{ic} {vues[tuple(g[:4])]}']
                continue
            a, b = [(s * ux + t * uy, s * uy - t * ux) for s, t in ((g[0], g[2]), (g[1], g[3]))]
            res.setdefault(ic, []).append({'n': [nom, nom2], 'a': [round(x, 6) for x in retour(*a)], 'b': [round(x, 6) for x in retour(*b)], 'l': round(math.dist(a, b)), 'w': g[5]})
    L = [r for x in res.values() for r in x]
    ligne = [[[r['a'][i] + (r['b'][i] - r['a'][i]) * k / (N - 1) for i in (0, 1)] for k in range(N)] for r in L]
    for r, l in zip(L, ligne):
        r['z'] = altitudes(l)
    print('sans profil :', sum(not r['z'] for r in L), ' '.join(f"{ic} {r['n'][0]}" for ic, x in res.items() for r in x if not r['z']))
    json.dump({'source': 'Pistes : OpenStreetMap (ODbL). Altitudes : IGN RGE ALTI (Licence Ouverte).', 'data': res}, open(sortie, 'w', encoding='utf8'), ensure_ascii=False, separators=(',', ':'))
    print(sum(map(len, res.values())), 'pistes,', len(res), 'terrains ; sans correspondance :', len(sans), ' '.join(sans[:400]))


if __name__ == '__main__':
    main(*sys.argv[1:4])
