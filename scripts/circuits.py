#!/usr/bin/env python3
"""Lit le tour de piste dessiné sur les cartes « Atterrissage à vue » des VAC (SIA) : tracés, sens, hauteurs, zones entourées à éviter, consignes.

Usage : python3 scripts/circuits.py <dossier des VAC en PDF> <sortie.json> [cycle AIRAC] [OACI…]   (sortie déjà faite pour ce cycle : rien n'est relu)
Les cartes sont des dessins vectoriels au code fixe : trait de 1,42 noir = avions, violet = départs, vert = hélicoptères, tirets = autre trajectoire ; contour bleu de 0,99 = zone à éviter.
Le placement vient des graduations du cadre, puis il est contrôlé : la piste dessinée doit tomber sur la piste connue (data/pistes.json). Une carte mal placée est rejetée, rien n'est deviné.
Outils : poppler (pdftocairo, pdftotext), déjà utilisés par collect.py."""
import json
import math
import os
import re
import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor

LECTEUR = 4   # à augmenter quand la lecture change : les cartes sont alors relues
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
COUL = {(14, 12, 13): 'noir', (55, 10, 56): 'violet', (0, 65, 31): 'vert', (9, 44, 75): 'bleu', (41.57, 66.87, 88.25): 'bande'}
ECART_MAX = 90   # m entre la piste dessinée et la piste connue
PAS = (5, 10, 15, 20, 30, 60, 120, 300, 600)   # secondes d’arc entre deux graduations


def couleur(s):
    m = re.match(r'rgb\(([\d.]+)%, ([\d.]+)%, ([\d.]+)%\)', s or '')
    if not m:
        return 'noir' if s == 'rgb(0%, 0%, 0%)' else None
    v = [float(x) for x in m.groups()]
    return next((n for k, n in COUL.items() if all(abs(a - b) < 3 for a, b in zip(k, v))), None)


def attr(t, nom):
    m = re.search(r'(?<![\w-])' + nom + r'="([^"]+)"', t)
    return m[1] if m else None


def points(d, M, n=8):
    """Sous-chemins d'un tracé SVG, courbes découpées, en points de la page."""
    subs, cur, p, s0, i = [], None, (0, 0), (0, 0), 0
    tok = re.findall(r'[MLCHVZz]|-?[\d.]+(?:e-?\d+)?', d)

    def T(x, y):
        return (M[0] * x + M[2] * y + M[4], M[1] * x + M[3] * y + M[5])
    while i < len(tok):
        k = tok[i]
        i += 1
        if k in 'Zz':
            p = s0
            cur.append(T(*p))
            continue
        a = [float(x) for x in tok[i:i + {'M': 2, 'L': 2, 'C': 6, 'H': 1, 'V': 1}[k]]]
        i += len(a)
        if k == 'M':
            p = s0 = tuple(a)
            cur = [T(*p)]
            subs.append(cur)
        elif k == 'C':
            for j in range(1, n + 1):
                t, q = j / n, 1 - j / n
                cur.append(T(*(q ** 3 * p[z] + 3 * q * q * t * a[z] + 3 * q * t * t * a[2 + z] + t ** 3 * a[4 + z] for z in (0, 1))))
            p = (a[4], a[5])
        else:
            p = tuple(a) if k == 'L' else (a[0], p[1]) if k == 'H' else (p[0], a[0])
            cur.append(T(*p))
    return [s for s in subs if len(s) > 1]


def longueur(s):
    return sum(math.dist(a, b) for a, b in zip(s, s[1:]))


def chemins(svg):
    for m in re.finditer(r'<path ([^>]*?)/>', svg):
        t = m[1]
        d = attr(t, 'd')
        if not d or 'M' not in d:
            continue
        mt = re.search(r'transform="matrix\(([^)]+)\)"', t)
        st, w = attr(t, 'stroke'), attr(t, 'stroke-width')
        yield {'s': couleur(st), 'trait': st not in (None, 'none'), 'f': couleur(attr(t, 'fill')), 'plein': attr(t, 'fill') not in (None, 'none'), 'w': float(w) if w else 0, 'tirets': 'stroke-dasharray' in t,
               'd': d, 'M': [float(x) for x in mt[1].split(',')] if mt else [1, 0, 0, 1, 0, 0]}


def mots(xml):
    return [(float(a), float(b), float(c), float(d), re.sub(r'&#?\w+;', "'", t)) for a, b, c, d, t in re.findall(r'<word xMin="([\d.]+)" yMin="([\d.]+)" xMax="([\d.]+)" yMax="([\d.]+)">(.*?)</word>', xml)]


def mots_verts(svg, W):
    """Textes écrits en vert (hélicoptères) : rang des mots dont les lettres sont vertes"""
    V = []
    for coul, g in re.findall(r'<g fill="([^"]+)"[^>]*>(.*?)</g>', svg, re.S):
        v = [float(x) for x in re.findall(r'([\d.]+)%', coul)]
        if len(v) == 3 and v[1] > v[0] + 25 and v[1] > v[2] + 15:
            V += [(float(x), float(y)) for x, y in re.findall(r'href="#glyph[^"]*" x="([-\d.]+)" y="([-\d.]+)"', g)]
    return {i for i, (a, b, c, d, _) in enumerate(W) if any(a - 2 <= x <= c + 2 and b - 2 <= y <= d + 2 for x, y in V)}


def droite(P):
    """Moindres carrés z = a + b·x + c·y ; c est ignoré si les points sont alignés. P = [(x, y, z)]"""
    n = len(P)
    mx, my, mz = (sum(p[k] for p in P) / n for k in range(3))
    xx = sum((p[0] - mx) ** 2 for p in P)
    yy = sum((p[1] - my) ** 2 for p in P)
    xy = sum((p[0] - mx) * (p[1] - my) for p in P)
    xz = sum((p[0] - mx) * (p[2] - mz) for p in P)
    yz = sum((p[1] - my) * (p[2] - mz) for p in P)
    D = xx * yy - xy * xy
    if D < 1e-3:
        return None
    b, c = (xz * yy - yz * xy) / D, (yz * xx - xz * xy) / D
    return mz - b * mx - c * my, b, c


def graduations(C):
    """Cadre et graduations : petits traits bleus perpendiculaires au bord. Rend (cadre, verticales [(x, y)], horizontales [(x, y)])."""
    V, H = [], []
    for c in C:
        if c['s'] == 'bleu' and c['w'] < .9 and not c['tirets']:
            for s in points(c['d'], c['M']):
                if len(s) == 2 and 3 < math.dist(*s) < 14:
                    if abs(s[0][0] - s[1][0]) < .6:
                        V.append(s)
                    elif abs(s[0][1] - s[1][1]) < .6:
                        H.append(s)
    if len(V) < 3 or len(H) < 3:
        return None
    x0, x1 = min(min(a[0], b[0]) for a, b in H), max(max(a[0], b[0]) for a, b in H)
    y0, y1 = min(min(a[1], b[1]) for a, b in V), max(max(a[1], b[1]) for a, b in V)
    bord = lambda v, a, b: min(abs(v - a), abs(v - b)) < 1.5
    v = [((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, 'h' if min(a[1], b[1]) - y0 < 1.5 else 'b') for a, b in V if bord(a[1], y0, y1) or bord(b[1], y0, y1)]
    h = [((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, 'g' if min(a[0], b[0]) - x0 < 1.5 else 'd') for a, b in H if bord(a[0], x0, x1) or bord(b[0], x0, x1)]
    return (x0, y0, x1, y1), v, h


def contour(s, cadre):
    """Contour d'une zone à éviter → (points, coupée par le cadre ?), ou None s'il ne se lit pas. Une zone coupée est refermée le long du cadre."""
    x0, y0, x1, y1 = cadre
    dans = lambda p, j=2: x0 - j <= p[0] <= x1 + j and y0 - j <= p[1] <= y1 + j
    ferme = math.dist(s[0], s[-1]) < 1
    if all(dans(p) for p in s):
        if ferme:
            return s, False
        bord = lambda p: min((abs(p[0] - x0), 0), (abs(p[1] - y0), 1), (abs(p[0] - x1), 2), (abs(p[1] - y1), 3))
        (da, a), (db, b) = bord(s[0]), bord(s[-1])
        if max(da, db) > 6 or len(s) < 3:
            return None
        coins = [(x0, y1), (x0, y0), (x1, y0), (x1, y1)]   # coin entre le bord k - 1 et le bord k
        tour, k = [], b
        while k != a:   # dans un sens, puis dans l'autre : le plus court est gardé
            k = (k + 1) % 4
            tour.append(coins[k])
        autre, k = [], b
        while k != a:
            autre.append(coins[k])
            k = (k - 1) % 4
        T = min((s + t + [s[0]] for t in (tour, autre)), key=longueur)
        return T, True
    if not ferme:   # le trait sort du cadre : prolongé par une corde, puis coupé
        s = s + [s[0]]
    P = s[:-1]
    for ax, lim, sg in ((0, x0, 1), (0, x1, -1), (1, y0, 1), (1, y1, -1)):
        Q = []
        for p, q in zip(P, P[1:] + P[:1]):
            a, b = sg * (p[ax] - lim), sg * (q[ax] - lim)
            if a >= 0:
                Q.append(p)
            if (a >= 0) != (b >= 0):
                t = a / (a - b)
                Q.append((p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t))
        P = Q
        if not P:
            return None
    return P + P[:1], True


def courbe(s):
    """Degrés tournés par un trait, sans compter les points confondus"""
    q = [s[0]] + [b for a, b in zip(s, s[1:]) if math.dist(a, b) > .01]
    h = [math.degrees(math.atan2(b[1] - a[1], b[0] - a[0])) for a, b in zip(q, q[1:])]
    return abs(sum(ecart(b, a) for a, b in zip(h, h[1:])))


def nature(s, ronds, bandes, cadre):
    """'zone' : contour à éviter ; 'limite' : bord d'un espace aérien (longe une bande bleue, trait droit, ou plus grand que la carte) ; 'doute' : coupé et illisible. ronds : nombre de courbes du trait. Une zone à éviter est arrondie, en peu de courbes : un grand contour droit ou une frontière dentelée est douteux"""
    L, H = cadre[2] - cadre[0], cadre[3] - cadre[1]
    xs, ys = [p[0] for p in s], [p[1] for p in s]
    E = [(a[0] + (b[0] - a[0]) * j / n, a[1] + (b[1] - a[1]) * j / n) for a, b in zip(s, s[1:]) for n in [max(1, int(math.dist(a, b) / 6))] for j in range(n)]
    if max(xs) - min(xs) > 1.3 * L or max(ys) - min(ys) > 1.3 * H or sum(any(distance(p, q) < 2 for q in bandes) for p in E) > .6 * len(E):
        return 'limite'
    if math.dist(s[0], s[-1]) < 1:
        return 'doute' if not ronds and aire(s) > .1 * L * H else 'zone'
    return 'limite' if courbe(s) < 8 else 'zone' if 0 < ronds < 12 and courbe(s) >= 60 else 'doute'


def aire(P):
    return abs(sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(P, P[1:]))) / 2


def rangs(T, pos):
    """Graduations d'un sens → [(x, y, rang entier)] et écart moyen, ou None si elles ne sont pas régulières. Tracées à la main : 4 % de jeu admis"""
    P = sorted(T, key=lambda t: t[pos])
    G = []
    for t in P:   # les deux bords opposés portent la même graduation
        if G and t[pos] - G[-1][-1][pos] < 5:
            G[-1].append(t)
        else:
            G.append([t])
    m = [sum(t[pos] for t in g) / len(g) for g in G]
    if len(m) < 2:
        return None
    D = sorted(q - p for p, q in zip(m, m[1:]))
    e = D[len(D) // 2] if len(D) > 2 else D[0]
    R = [round((v - m[0]) / e) for v in m]
    if any(abs((v - m[0]) / e - r) > .04 * max(2, r) for v, r in zip(m, R)):
        return None
    return [(t[0], t[1], r) for g, r in zip(G, R) for t in g], (m[-1] - m[0]) / R[-1]


def axes(C, cadre):
    """Formes très allongées dans le cadre : pistes possibles. Rend [(bout, bout)]"""
    x0, y0, x1, y1 = cadre
    out = []
    for c in C:
        if not c['plein'] and not c['trait'] or len(c['d']) > 6000:
            continue
        for s in points(c['d'], c['M'], 2):
            if len(s) < 2 or not all(x0 <= p[0] <= x1 and y0 <= p[1] <= y1 for p in s):
                continue
            a = max(s, key=lambda p: math.dist(p, s[0]))
            b = max(s, key=lambda p: math.dist(p, a))
            L = math.dist(a, b)
            if L < 12:
                continue
            W = max(abs((b[0] - a[0]) * (a[1] - p[1]) - (a[0] - p[0]) * (b[1] - a[1])) / L for p in s)
            if W > .16 * L:
                continue
            u = ((b[0] - a[0]) / L, (b[1] - a[1]) / L)   # bouts ramenés sur l'axe du rectangle
            n = (-u[1], u[0])
            m = sum((p[0] - a[0]) * n[0] + (p[1] - a[1]) * n[1] for p in s) / len(s)
            t = [(p[0] - a[0]) * u[0] + (p[1] - a[1]) * u[1] for p in s]
            out.append(tuple((a[0] + u[0] * q + n[0] * m, a[1] + u[1] * q + n[1] * m) for q in (min(t), max(t))))
    # piste dessinée en plusieurs morceaux (seuil décalé, prolongement) : morceaux alignés et voisins réunis
    U = sorted({tuple((round(p[0], 1), round(p[1], 1)) for p in sorted(x)) for x in out})
    plus = []
    for i, x in enumerate(U):
        L = math.dist(*x)
        if L < 25:
            continue
        u = ((x[1][0] - x[0][0]) / L, (x[1][1] - x[0][1]) / L)
        lo, hi = 0, L
        for _ in range(3):
            for y in U:
                t = [((p[0] - x[0][0]) * u[0] + (p[1] - x[0][1]) * u[1], abs((p[0] - x[0][0]) * u[1] - (p[1] - x[0][1]) * u[0])) for p in y]
                a, b = min(t)[0], max(t)[0]
                if max(q[1] for q in t) < 2.5 and a < hi + 12 and b > lo - 12 and (a < lo - 1 or b > hi + 1):
                    lo, hi = min(lo, a), max(hi, b)
                    plus.append(tuple((x[0][0] + u[0] * q, x[0][1] + u[1] * q) for q in (lo, hi)))
    return out + plus


def etiquettes(W, H, V, la0, lo0):
    """Étiquettes du cadre : [('la' ou 'lo', rang, degrés décimaux)]"""
    nums = [((a + c) / 2, (b + d) / 2, int(re.sub(r'\D', '', t))) for a, b, c, d, t in W if re.fullmatch(r"\D?\d{1,3}\D{0,2}", t)]
    L = []
    for x, y, r in H:
        v = [n for _, n in sorted((ny, n) for nx, ny, n in nums if abs(nx - x) < 14 and abs(ny - y) < 17)]
        if len(v) > 1 and v[0] == int(la0) and v[1] < 60:
            L.append(('la', r, v[0] + v[1] / 60 + (v[2] / 3600 if len(v) > 2 and v[2] in (10, 15, 20, 30, 40, 45, 50) else 0)))
    for x, y, r in V:
        v = [n for _, n in sorted((nx, n) for nx, ny, n in nums if abs(ny - y) < 13 and abs(nx - x) < 26)]
        if len(v) > 1 and v[0] == int(abs(lo0)) and v[1] < 60:
            L.append(('lo', r, (v[0] + v[1] / 60 + (v[2] / 3600 if len(v) > 2 and v[2] in (10, 15, 20, 30, 40, 45, 50) else 0)) * (-1 if lo0 < 0 else 1)))
    return L


def placement(C, W, la0, lo0, pistes, longs=()):
    """Rend (fonction page → (lat, lon), cadre, écart en m, piste dessinée) ou un texte qui dit pourquoi non.
    Les graduations donnent l'échelle et l'orientation ; leur valeur vient de la piste : dessinée et connue, elles doivent tomber l'une sur l'autre à un nombre entier de graduations près.
    pistes vide (terrain absent de data/pistes.json) : longueurs publiées et position du terrain, confirmées par les étiquettes du cadre."""
    g = graduations(C)
    if not g:
        return 'graduations illisibles'
    cadre, V, H = g
    rv, rh = rangs(V, 0), rangs(H, 1)
    if not rv or not rh:
        return 'graduations irrégulières'
    (V, ex), (H, ey) = rv, rh
    seul = None
    co, X, best, L = math.cos(math.radians(la0)), axes(C, cadre), None, etiquettes(W, H, V, la0, lo0)
    for py in PAS:
        for px in PAS:
            if abs(py / ey / (px * co / ex) - 1) > .05:
                continue
            fa, fb = droite([(x, y, -r * py / 3600) for x, y, r in H]), droite([(x, y, r * px / 3600) for x, y, r in V])
            if not fa or not fb:
                continue
            geo0 = lambda p, fa=fa, fb=fb: (fa[0] + fa[1] * p[0] + fa[2] * p[1], fb[0] + fb[1] * p[0] + fb[2] * p[1])
            # placement par les seules étiquettes : au moins deux latitudes et deux longitudes, toutes d'accord sauf une au plus, et le terrain dans le cadre
            kl = [[round((v + r * py / 3600) * 3600 / py, 2) for k, r, v in L if k == 'la'], [round((v - r * px / 3600) * 3600 / px, 2) for k, r, v in L if k == 'lo']]
            m = [max(set(q), key=q.count) if q else None for q in kl]
            if all(q and q.count(z) >= 2 and q.count(z) >= len(q) - 1 and abs(z - round(z)) < .02 for q, z in zip(kl, m)):
                d = (m[0] * py / 3600, m[1] * px / 3600)
                hg, bd = geo0((cadre[0], cadre[1])), geo0((cadre[2], cadre[3]))
                if bd[0] + d[0] < la0 < hg[0] + d[0] and hg[1] + d[1] < lo0 < bd[1] + d[1]:
                    seul = (geo0, *d, sum(map(len, kl)))
            for a, b in X:
                ga, gb = geo0(a), geo0(b)
                l = math.hypot((ga[0] - gb[0]) * 111195, (ga[1] - gb[1]) * 111195 * co)
                for p in pistes or [{'l': n, 'a': (la0, lo0), 'b': (la0, lo0)} for n in longs]:
                    if abs(l - p['l']) > max(50, .05 * p['l']):
                        continue
                    ka = round(((p['a'][0] + p['b'][0]) / 2 - (ga[0] + gb[0]) / 2) * 3600 / py)
                    kb = round(((p['a'][1] + p['b'][1]) / 2 - (ga[1] + gb[1]) / 2) * 3600 / px)
                    A, B = [(q[0] + ka * py / 3600, q[1] + kb * px / 3600) for q in (ga, gb)]
                    e = min(max(metres(A, p['a']), metres(B, p['b'])), max(metres(A, p['b']), metres(B, p['a']))) if pistes else metres(((A[0] + B[0]) / 2, (A[1] + B[1]) / 2), (la0, lo0))
                    bon = sum(abs((-r * py if k == 'la' else r * px) / 3600 + (ka * py if k == 'la' else kb * px) / 3600 - v) < 1e-4 for k, r, v in L)
                    if not pistes and bon < 3:
                        continue
                    cle = (bon < 3, e)   # les étiquettes du cadre d'abord : la piste ne sert qu'à choisir la bonne graduation
                    if best is None or cle < best[0]:
                        best = (cle, geo0, ka * py / 3600, kb * px / 3600, [A, B], bon)
    if seul and (not best or best[0][1] > (ECART_MAX if best[0][0] else 300)):
        geo0, da, db, n = seul
        return (lambda p: tuple(u + v for u, v in zip(geo0(p), (da, db)))), cadre, None, None, n
    if not best:
        return 'piste non retrouvée'
    (sans, e), geo0, da, db, piste, bon = best
    if e > (ECART_MAX if sans else 300):
        return f'piste à {e:.0f} m'
    return (lambda p: tuple(u + v for u, v in zip(geo0(p), (da, db)))), cadre, e, piste, bon


def metres(a, b):
    return math.hypot((a[0] - b[0]) * 111195, (a[1] - b[1]) * 111195 * math.cos(math.radians(a[0])))


def chaine(S, tol=2.5):
    """Colle bout à bout les morceaux d'un même tracé"""
    S = [list(s) for s in S]
    while True:
        for i in range(len(S)):
            for j in range(i + 1, len(S)):
                a, b = S[i], S[j]
                for x, y in ((a, b), (a, b[::-1]), (a[::-1], b), (a[::-1], b[::-1])):
                    if math.dist(x[-1], y[0]) < tol:
                        S[i] = x + y[1:]
                        break
                else:
                    continue
                del S[j]
                break
            else:
                continue
            break
        else:
            return S


def sans_zigzag(s):
    """Un trait en dents de scie au bout veut dire « la route continue » : il est enlevé"""
    def angle(a, b, c):
        u, v = (b[0] - a[0], b[1] - a[1]), (c[0] - b[0], c[1] - b[1])
        n = math.hypot(*u) * math.hypot(*v)
        return math.degrees(math.acos(max(-1, min(1, (u[0] * v[0] + u[1] * v[1]) / n)))) if n else 0
    dur = [i for i in range(1, len(s) - 1) if angle(s[i - 1], s[i], s[i + 1]) > 95 and math.dist(s[i - 1], s[i]) < 12 and math.dist(s[i], s[i + 1]) < 40]
    if len(dur) < 3:
        return s
    a, b = dur[0], dur[-1]
    return s[:a] if longueur(s[:a]) >= longueur(s[b + 1:]) else s[b + 1:]


def simplifie(P, tol):
    if len(P) < 3:
        return P
    a, b = P[0], P[-1]
    L = math.dist(a, b)
    d = [abs((b[0] - a[0]) * (a[1] - p[1]) - (a[0] - p[0]) * (b[1] - a[1])) / L if L > 1e-9 else math.dist(a, p) for p in P[1:-1]]
    k = max(range(len(d)), key=d.__getitem__)
    return simplifie(P[:k + 2], tol)[:-1] + simplifie(P[k + 1:], tol) if d[k] > tol else [a, b]


def distance(p, s):
    r = 1e9
    for a, b in zip(s, s[1:]):
        u, v = b[0] - a[0], b[1] - a[1]
        t = max(0, min(1, ((p[0] - a[0]) * u + (p[1] - a[1]) * v) / (u * u + v * v or 1)))
        r = min(r, math.dist(p, (a[0] + u * t, a[1] + v * t)))
    return r


def fleches(C):
    """Pointes de flèche : petits triangles pleins. Rend [(couleur, base, pointe)]"""
    F = []
    for c in C:
        if c['f'] not in ('noir', 'violet', 'vert') or not c['plein']:
            continue
        for s in points(c['d'], c['M'], 1):
            q = [p for i, p in enumerate(s) if not i or math.dist(p, s[i - 1]) > .3]
            if len(q) > 1 and math.dist(q[0], q[-1]) < .3:
                q = q[:-1]
            if not 3 <= len(q) <= 5 or not 4 < max(math.dist(a, b) for a in q for b in q) < 13:
                continue
            # la pointe : le sommet le plus loin du milieu des autres
            k = max(range(len(q)), key=lambda i: math.dist(q[i], tuple(sum(p[z] for j, p in enumerate(q) if j != i) / (len(q) - 1) for z in (0, 1))))
            base = tuple(sum(p[z] for j, p in enumerate(q) if j != k) / (len(q) - 1) for z in (0, 1))
            if math.dist(base, q[k]) > 3:
                F.append((c['f'], base, q[k]))
    return F


def seules(W, elev):
    """Altiports : altitude écrite seule le long du tracé (« 6000 »), centaine ronde plausible au-dessus du terrain"""
    return [((a + c) / 2, (b + d) / 2, int(t), int(t) - elev) for a, b, c, d, t in W if elev and re.fullmatch(r'\d{4}', t) and int(t) % 100 == 0 and 400 <= int(t) - elev <= 2500]


def recolle(W, L=3.2):
    """Hauteurs écrites en biais, rendues en miettes par pdftotext (« (1 », « 5 », « 00 », « ) ») : morceaux voisins et alignés remis bout à bout. Rend [(x, y, altitude, hauteur)]. L : largeur d'un chiffre (pt)"""
    M = [((a + c) / 2, (b + d) / 2, t) for a, b, c, d, t in W if re.fullmatch(r'\(?\d{0,5}\)?', t) and t]

    def suites(ligne, cap):   # toutes les façons de continuer vers l'avant
        yield ligne
        x, y, t = ligne[-1]
        for m in M:
            d, n = math.dist((x, y), m[:2]), L * (len(t) + len(m[2])) / 2
            c = math.degrees(math.atan2(m[1] - y, m[0] - x))
            if m not in ligne and len(ligne) < 6 and abs(d - n) < 2.6 and (cap is None or abs(ecart(c, cap)) < 25):
                yield from suites(ligne + [m], c if cap is None else cap)
    texte = lambda q: ''.join(m[2] for m in q)
    milieu = lambda q: tuple(sum(m[k] * len(m[2]) for m in q) / sum(len(m[2]) for m in q) for k in (0, 1))
    out = []
    for m in M:
        if m[2][0] != '(' or m[2][-1] == ')':
            continue
        H = [q for q in suites([m], None) if re.fullmatch(r'\(\d{3,4}\)', texte(q))]
        if len({texte(q) for q in H}) != 1:   # deux lectures possibles : aucune
            continue
        h, (hx, hy), cap = int(texte(H[0])[1:-1]), milieu(H[0]), math.degrees(math.atan2(H[0][-1][1] - m[1], H[0][-1][0] - m[0]))
        u = (math.cos(math.radians(cap)), math.sin(math.radians(cap)))
        A = []
        for n in M:
            for q in suites([n], cap):
                x, y = milieu(q)
                dx, dy = x - hx, y - hy
                if re.fullmatch(r'\d{3,5}', texte(q)) and abs(dx * u[0] + dy * u[1]) < 7 and 4 < abs(dx * u[1] - dy * u[0]) < 15:
                    A.append((len(texte(q)), int(texte(q)), x, y))
        A = [a for a in A if a[0] == max(A)[0]] if A else []
        if len({a[1] for a in A}) == 1 and A[0][1] > h and A[0][1] % 50 == 0 and 300 <= h <= 3000:
            out.append(((A[0][2] + hx) / 2, (A[0][3] + hy) / 2, A[0][1], h))
    return out


def hauteurs(W, elev=0):
    """« 1400 (1000) » : altitude puis hauteur, écrites l'une sous l'autre ou côte à côte, quelle que soit l'orientation"""
    A = [((a + c) / 2, (b + d) / 2, int(t)) for a, b, c, d, t in W if re.fullmatch(r'\d{3,5}', t)]
    H = [((a + c) / 2, (b + d) / 2, int(t[1:-1])) for a, b, c, d, t in W if re.fullmatch(r'\(\d{3,4}\)', t)]
    out = []
    for hx, hy, h in H:
        q = min(((math.dist((x, y), (hx, hy)), a, x, y) for x, y, a in A if a > h and a % 50 == 0), default=None)
        if q and q[0] < 26 and 300 <= h <= 3000:
            out.append(((q[2] + hx) / 2, (q[3] + hy) / 2, q[1], h))
    out += [q for q in recolle(W) if all(math.dist(q[:2], p[:2]) > 15 for p in out)]
    return [q for q in out if not elev or abs(q[2] - q[3] - elev) <= 160]   # altitude moins hauteur = altitude du terrain, arrondie : sinon ce n'est pas un tour de piste


def lis_page(pdf, page, la0, lo0, pistes, longs, elev):
    svg = subprocess.run(['pdftocairo', '-svg', '-f', str(page), '-l', str(page), pdf, '-'], capture_output=True, text=True, timeout=120).stdout
    W = mots(subprocess.run(['pdftotext', '-bbox', '-f', str(page), '-l', str(page), pdf, '-'], capture_output=True, text=True, timeout=60).stdout)
    C = list(chemins(svg))
    pl = placement(C, W, la0, lo0, pistes, longs)
    if isinstance(pl, str):
        return {'non': pl}
    geo, (x0, y0, x1, y1), e, piste, _ = pl
    dedans = lambda p: x0 - 2 <= p[0] <= x1 + 2 and y0 - 2 <= p[1] <= y1 + 2
    verts = mots_verts(svg, W)   # hauteur des hélicoptères : jamais prise pour celle des avions
    heli = sorted({q[2] for q in hauteurs([W[i] for i in verts], elev)})
    W = [w for i, w in enumerate(W) if i not in verts]
    F, H, T = fleches(C), hauteurs(W, elev), []
    for col in ('noir', 'violet', 'vert'):
        for tir in (False, True):
            S = [s for c in C if c['s'] == col and 1.38 <= c['w'] <= 1.46 and c['tirets'] == tir for s in points(c['d'], c['M']) if all(dedans(p) for p in s)]
            for s in chaine(S):
                s = sans_zigzag(s)
                if len(s) < 2 or longueur(s) < 14:
                    continue
                sens, deux = 0, set()
                for fc, a, b in F:
                    if fc == col and (distance(a, s) < 3.5 or min(math.dist(a, s[0]), math.dist(a, s[-1])) < 6) and distance(b, s) < 14:
                        k = min(range(len(s) - 1), key=lambda i: distance(a, s[i:i + 2]))
                        u = (s[k + 1][0] - s[k][0], s[k + 1][1] - s[k][1])
                        deux.add(1 if u[0] * (b[0] - a[0]) + u[1] * (b[1] - a[1]) > 0 else -1)
                        sens += 1 if u[0] * (b[0] - a[0]) + u[1] * (b[1] - a[1]) > 0 else -1
                if sens < 0:
                    s = s[::-1]
                T.append({'c': col, 't': tir, 's': bool(deux), 'q': s, **({'b': 1} if len(deux) > 1 else {})})   # b : flèche à chaque bout, le tracé sert aux deux sens de piste
    for x, y, a, h in H:   # chaque hauteur va au tracé le plus proche
        k = min((t for t in T if t['c'] != 'vert'), key=lambda t: distance((x, y), t['q']), default=None)
        if k and distance((x, y), k['q']) < 34 and [a, h] not in k.get('h', []):
            k['h'] = k.get('h', []) + [[a, h]]
    if not H:
        for t in T:
            q = min(((distance(p[:2], t['q']), *p[2:]) for p in seules(W, elev)), default=None)
            if q and q[0] < 9:
                t['h'] = [[q[1], q[2]]]
    Z, coupees, flou = [], 0, 0
    bandes = [q for c in C if 'bande' in (c['s'], c['f']) for q in points(c['d'], c['M']) if len(q) > 1]
    for c in C:
        if c['s'] == 'bleu' and .9 < c['w'] < 1.1 and not c['tirets'] and not c['plein']:
            for s in points(c['d'], c['M']):
                xs, ys = [p[0] for p in s], [p[1] for p in s]
                if max(max(xs) - min(xs), max(ys) - min(ys)) < 11 or not any(dedans(p) for p in s):
                    continue
                sorte = nature(s, c['d'].count('C'), bandes, (x0, y0, x1, y1))
                if sorte == 'limite':
                    continue
                z = contour(s, (x0, y0, x1, y1)) if sorte == 'zone' else None
                if z and z[1] and aire(z[0]) > .3 * (x1 - x0) * (y1 - y0):   # le tiers de la carte : sans doute pas une zone à éviter
                    z = None
                if z and min(max(p[k] for p in z[0]) - min(p[k] for p in z[0]) for k in (0, 1)) > (2 if z[1] else 11):
                    Z.append(z[0])
                    coupees += z[1]
                elif not z:
                    flou += 1
    pos = lambda s, tol: [[round(v, 5) for v in geo(p)] for p in simplifie(s, tol)]
    # sens de piste : d'abord le nom écrit dans nos données, points ramenés en mètres autour du terrain
    co = 111195 * math.cos(math.radians(la0))
    met = lambda g: ((g[1] - lo0) * co, (g[0] - la0) * 111195)
    Tm = raccorde([{**t, 'q': [met(geo(p)) for p in t['q']]} for t in T], 75 / (y1 - y0) * abs(met(geo((x0, y0)))[1] - met(geo((x0, y1)))[1]))
    S = [(n, a, b) for p in pistes for n, a, b in ((p['n'][0], p['a'], p['b']), (p['n'][1], p['b'], p['a']))]
    circ = {}
    for n, a, b in S:
        r = circuit(Tm, met(a), met(b), e or 0)
        if r:
            circ[n] = {'cote': r['cote'], **{x: r[x] for x in ('h', 'h2') if x in r}, **({'plein': 1, 'va': 0} if r['plein'] else {}), **({'tirets': 1} if 'tirets' in r else {}), **({'deux': 1} if 'deux' in r else {})}
            if r['plein']:   # deux morceaux : arrivée publiée jusqu'au vent arrière, puis circuit
                k = simplifie(r['q'][:r['va'] + 1], 12) if r['va'] else []
                q = (k[:-1] if k else []) + simplifie(r['q'][r['va']:], 12)
                circ[n]['va'] = max(0, len(k) - 1)
                circ[n]['p'] = [[round(la0 + y / 111195, 5), round(lo0 + x / co, 5)] for x, y in q]
    conf = ' '.join(w[4] for w in W)
    m = re.search(r'Configuration (?:de la )?(?:piste |RWY |QFU )?(\d\d[LRC]?)', conf, re.I)
    dep = [pos(t['q'], .5) for t in T if t['c'] == 'violet' and t['s']]
    return {'e': None if e is None else round(e), **({'conf': m[1]} if m else {}), 'circ': circ, **({'dep': dep} if dep else {}), **({'Z': [[[round(v, 5) for v in geo(p)] for p in simplifie(s, .6)] if len(s) < 6 else [[round(v, 5) for v in geo(p)] for p in s[::max(1, len(s) // 14)]] for s in Z]} if Z else {}),
            **({'hv': heli} if heli else {}), **({'zc': coupees} if coupees else {}), **({'zi': flou} if flou else {}), 'v': [round(v, 5) for p in ((x0, y1), (x1, y0)) for v in geo(p)]}


def cap_xy(a, b):
    """Cap (°) de a vers b, points en mètres (est, nord)"""
    return math.degrees(math.atan2(b[0] - a[0], b[1] - a[1])) % 360


def ecart(a, b):
    return (a - b + 540) % 360 - 180


def reduit(s, pas):
    """Points tous les `pas` mètres environ, bouts gardés"""
    out = [s[0]]
    for a, b in zip(s, s[1:]):
        L = math.dist(a, b)
        n = max(1, round(L / pas))
        out += [(a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n) for i in range(1, n + 1)]
    return out


def raccorde(T, trou):
    """Recolle les morceaux d'un même tracé coupés par une silhouette d'avion ou un texte : même genre, bouts face à face, alignés. T : {'c', 't', 's', 'q'} en mètres"""
    T = [dict(t) for t in T]

    def bout(q, fin):
        q = q if fin else q[::-1]
        i = next((k for k in range(len(q) - 2, -1, -1) if math.dist(q[k], q[-1]) > 40), 0)
        return cap_xy(q[i], q[-1])
    while True:
        best = None
        for i, a in enumerate(T):
            for j, b in enumerate(T):
                if i == j or a['c'] != b['c'] or a['t'] != b['t']:
                    continue
                for ra in ((False,) if a['s'] else (False, True)):
                    for rb in ((False,) if b['s'] else (False, True)):
                        p, q = a['q'][::-1] if ra else a['q'], b['q'][::-1] if rb else b['q']
                        d = math.dist(p[-1], q[0])
                        if d > trou:
                            continue
                        c = cap_xy(p[-1], q[0]) if d > 15 else bout(p, True)
                        if max(abs(ecart(bout(p, True), c)), abs(ecart(c, (bout(q, False) + 180) % 360))) < 14 and (best is None or d < best[0]):
                            best = (d, i, j, p + q)
        if not best:
            return T
        _, i, j, q = best
        T[i] = {**T[i], 'q': q, 's': T[i]['s'] or T[j]['s'], **({'b': 1} if 'b' in T[i] or 'b' in T[j] else {}), **({'h': T[i].get('h', []) + [h for h in T[j].get('h', []) if h not in T[i].get('h', [])]} if 'h' in T[i] or 'h' in T[j] else {})}
        del T[j]


def circuit(T, t, e, decal=0):
    """Le circuit d'un sens de piste (seuil t, bout e, en mètres) parmi les tracés d'une carte : celui qui finit dans l'axe, avant le seuil ou sur la piste.
    Rend None, ou {'cote': 'G'|'D', 'plein': tracé complet avec vent arrière ?, 'q': points, 'h'}"""
    L = math.dist(t, e)
    u = ((e[0] - t[0]) / L, (e[1] - t[1]) / L)
    ax = lambda p: ((p[0] - t[0]) * u[0] + (p[1] - t[1]) * u[1], (p[1] - t[1]) * u[0] - (p[0] - t[0]) * u[1])   # le long de la piste, puis à gauche
    axe, best, cotes = cap_xy(t, e), None, set()
    for k in T:
        if k['c'] != 'noir':   # vert : hélicoptères ; violet : départs
            continue
        for q in ([k['q']] if k['s'] and 'b' not in k else [k['q'], k['q'][::-1]]):
            q = reduit(q, 40)
            Q = [ax(p) for p in q]
            C = [ecart(cap_xy(a, b), axe) for a, b in zip(q, q[1:])]
            # dernier morceau dans l'axe : c'est la finale
            f = next((i for i in range(len(C) - 1, -1, -1) if abs(C[i]) < 14 and abs(Q[i + 1][1]) < max(110 + decal, .06 * abs(Q[i + 1][0])) and -4500 < Q[i][0] < .5 * L), None)
            if f is None:
                continue
            d = f
            while d and abs(C[d - 1]) < 14:
                d -= 1
            avant = Q[:d + 1]
            if len(avant) < 2:
                continue
            w = max((p[1] - Q[f][1] for p in avant[-60:]), key=abs)   # côté d'où vient la base, sur 2,4 km, compté depuis la finale dessinée (la carte est parfois décalée)
            if abs(w) < 60:
                continue
            va = [i for i in range(d) if abs(ecart(C[i], 180)) < 28 and abs(Q[i][1]) > 250 and Q[i][1] * w > 0]
            plein = len(va) * 40 > .5 * L
            # sans flèche, un petit bout de trait peut être un départ lu à l'envers : il faut la flèche, ou un circuit complet
            if not k['s'] and not plein:
                continue
            if not k['t']:
                cotes.add('G' if w > 0 else 'D')
            note = (plein, not k['t'], bool(k['s']), len(q))
            if best is None or note > best[0]:
                # le vent arrière commence là où l'avion prend la direction opposée à la piste ; ce qui précède est l'arrivée publiée
                deb = 0
                if plein:
                    deb = va[-1]
                    while deb and abs(ecart(C[deb - 1], 180)) < 60:
                        deb -= 1
                best = (note, {'cote': 'G' if w > 0 else 'D', 'plein': plein, 'q': q[:f + 2], 'va': deb, **({'h': max(k['h'], key=lambda h: h[1])} if 'h' in k else {}), **({'h2': sorted(h[0] for h in k['h'] if h != max(k['h'], key=lambda h: h[1]))} if len(k.get('h', [])) > 1 else {}), **({'tirets': 1} if k['t'] else {})})
    return best and {**best[1], **({'deux': 1} if len(cotes) > 1 else {})}


def essai():
    """Contrôles sur des tracés inventés : circuit à gauche piste 36, arrivée du nord, trait coupé, départ seul"""
    t, e = (0, 0), (0, 1000)
    g = [(-1500, 3000), (-1500, -1500), (0, -1500), (0, -200)]
    r = circuit([{'c': 'noir', 't': False, 's': True, 'q': g}], t, e)
    assert r and r['cote'] == 'G' and r['plein'] and abs(r['q'][-1][0]) < 1
    assert circuit([{'c': 'noir', 't': False, 's': True, 'q': [(-x, y) for x, y in g]}], t, e)['cote'] == 'D'
    assert circuit([{'c': 'noir', 't': False, 's': True, 'q': g}], e, t) is None
    c = raccorde([{'c': 'noir', 't': False, 's': False, 'q': g[:2] + [(-700, -1500)]}, {'c': 'noir', 't': False, 's': True, 'q': [(-400, -1500)] + g[2:]}], 400)
    assert len(c) == 1 and c[0]['s'] and circuit(c, t, e)['plein']
    assert circuit([{'c': 'noir', 't': False, 's': False, 'q': [(0, 1200), (0, 1900), (-500, 2400)]}], t, e) is None
    d = [(-x, y) for x, y in g]
    b = [(0, 1300), (0, 2500), (-1500, 2500), (-1500, -1500), (0, -1500), (0, -200)]
    assert [circuit([{'c': 'noir', 't': False, 's': True, 'b': 1, 'q': b}], *x)['cote'] for x in ((t, e), (e, t))] == ['G', 'D']
    assert circuit([{'c': 'vert', 't': False, 's': True, 'q': d}], t, e) is None and circuit([{'c': 'noir', 't': False, 's': True, 'q': g}, {'c': 'vert', 't': False, 's': True, 'q': d}], t, e)['cote'] == 'G'
    assert circuit([{'c': 'noir', 't': False, 's': True, 'q': q} for q in (g, d)], t, e)['deux'] and 'deux' not in r
    z, coupe = contour([(0, 40), (30, 50), (0, 60)], (0, 0, 100, 100))
    assert coupe and len(z) == 4 and contour([(40, 0), (30, 30), (0, 40)], (0, 0, 100, 100))[0][3] == (0, 0) and contour([(20, 20), (40, 20), (30, 40)], (0, 0, 100, 100)) is None
    rond = [(50 + 30 * math.cos(math.radians(a)), 100 - 30 * math.sin(math.radians(a))) for a in range(0, 181, 15)]
    N = lambda q, ronds=4, B=(): nature(q, ronds, B, (0, 0, 100, 100))
    assert N(rond) == 'zone' and N(rond, 0) == N(rond, 15) == 'doute' and N(rond, 4, [rond]) == 'limite' and N([(0, 0), (90, 0), (90, 40), (0, 40), (0, 0)], 0) == 'doute' and N([(0, 20), (50, 21), (100, 20)]) == 'limite' and N([(0, 0), (200, 0), (200, 50), (0, 0)]) == 'limite' and N([(20, 20), (40, 20), (30, 40), (20, 20)]) == 'zone' and aire([(0, 0), (2, 0), (2, 2), (0, 2), (0, 0)]) == 4
    assert max(p[0] for p in contour([(80, 40), (120, 50), (80, 60), (80, 40)], (0, 0, 100, 100))[0]) == 100
    assert mots_verts('<g fill="rgb(0%, 65%, 31%)" fill-opacity="1">\n<use xlink:href="#glyph-0-1" x="10" y="20"/></g>', [(8, 12, 30, 22, '860'), (50, 12, 70, 22, '1600')]) == {0}
    P = [(142, 119, 143.5, 132, '160'), (148, 116, 152, 128, '0'), (141, 132.5, 147, 145.5, '(1'), (146, 130, 150, 142, '5'), (150.5, 126, 157.5, 140, '00'), (157, 125, 159, 137, ')')]
    assert [q[2:] for q in recolle(P)] == [(1600, 1500)] and recolle(P[:4]) == [] and [q[2:] for q in hauteurs(P, 62)] == [(1600, 1500)] and hauteurs(P, 900) == []
    b = circuit([{'c': 'noir', 't': False, 's': True, 'q': [(300, -900), (0, -800), (0, -300)]}], t, e)
    assert b and b['cote'] == 'D' and not b['plein']


def lis(icao, pdf, pistes):
    """Toutes les cartes d'atterrissage d'un terrain"""
    out, non = [], []
    n = int(re.search(r'Pages:\s+(\d+)', subprocess.run(['pdfinfo', pdf], capture_output=True, text=True, timeout=30).stdout)[1])
    T = [subprocess.run(['pdftotext', '-layout', '-f', str(p), '-l', str(p), pdf, '-'], capture_output=True, text=True, timeout=60).stdout for p in range(1, min(n, 6) + 1)]
    tout = ' '.join(T)
    if pistes:
        la, lo = (sum(p[k][z] for p in pistes for k in 'ab') / (2 * len(pistes)) for z in (0, 1))
    else:
        q = re.search(r'LAT\s*:?\s*(\d\d) (\d\d) (\d\d)\s*N.*?LONG?\s*:?\s*(\d\d\d) (\d\d) (\d\d)\s*([EW])', tout, re.S)
        if not q:
            return icao, [], [{'non': 'position illisible'}]
        v = [int(x) for x in q.groups()[:6]]
        la, lo = v[0] + v[1] / 60 + v[2] / 3600, (v[3] + v[4] / 60 + v[5] / 3600) * (-1 if q[7] == 'W' else 1)
    longs = {int(x) for x in re.findall(r'\b(\d{3,4}) x \d{2,3}\b', tout)}
    q = re.search(r'ALT\s+(?:AD|SUP|AD SUP)\s*:\s*(\d{1,4})', tout)
    elev = int(q[1]) if q else 0
    for p, t in enumerate(T, 1):
        if not re.search(r'\bATT ?\d\d', t):
            continue
        r = lis_page(pdf, p, la, lo, pistes, longs, elev)
        d = re.search(r'\b(\d\d [A-Z]{3} \d{4}|\d\d [A-Z]{3} \d\d)\b', t)
        (non if 'non' in r else out).append({'page': p, 'du': d[1] if d else '', **r})
    return icao, out, non


def main():
    essai()
    dossier, sortie, cycle, seuls = sys.argv[1], sys.argv[2], (sys.argv + [''])[3], sys.argv[4:]
    try:
        if cycle and not seuls and [json.load(open(sortie, encoding='utf8')).get(k) for k in ('cycle', 'v')] == [cycle, LECTEUR]:
            return print('circuits déjà lus pour le cycle', cycle)
    except (OSError, ValueError):
        pass
    P = json.load(open(os.path.join(ROOT, 'data', 'pistes.json')))['data']
    P2 = json.load(open(os.path.join(ROOT, 'scripts', 'pistes_osm.json')))['data']   # terrains absents de pistes.json : le bout de piste suffit pour lire le circuit
    P = {**{i: q for i, q in P2.items() if not P.get(i)}, **P}
    L = [f[:-4] for f in sorted(os.listdir(dossier)) if f.endswith('.pdf') and (not seuls or f[:-4] in seuls)]

    def un(i):
        try:
            return lis(i, os.path.join(dossier, i + '.pdf'), P.get(i) or [])
        except Exception as e:   # une VAC illisible ne bloque pas les autres : elle est dite absente
            return i, [], [{'non': f'erreur {type(e).__name__} {e}'}]
    with ThreadPoolExecutor(4) as ex:
        R = list(ex.map(un, L))
    data = {i: {'cartes': o, **({'pistes': P2[i]} if i in P2 and P[i] is P2[i] else {})} for i, o, _ in R if any(x['circ'] or 'dep' in x or 'Z' in x for x in o)}
    if len(data) < max(100, .6 * len(L)) and not seuls:   # changement de dessin du SIA : l'ancienne lecture reste, avec sa date
        sys.exit(f'trop peu de cartes lues ({len(data)} sur {len(L)}) : rien écrit')
    json.dump({'source': 'SIA, cartes VAC « Atterrissage à vue », lues automatiquement', 'cycle': cycle, 'v': LECTEUR, 'data': data}, open(sortie, 'w', encoding='utf8'), ensure_ascii=False, separators=(',', ':'))
    lues, plein = sum(bool(o) for _, o, _ in R), sum(any(c.get('plein') for x in o for c in x['circ'].values()) for _, o, _ in R)
    print(f'{len(L)} terrains, {lues} avec une carte placée, {len(data)} avec tracé ou zone, {plein} avec un circuit complet, {sum(any(x['circ'] for x in o) for _, o, _ in R)} avec au moins un côté ; {os.path.getsize(sortie) // 1024} Ko')
    for i, o, non in R:
        if non and (seuls or not o):
            print('  ', i, '; '.join(x['non'] for x in non))


if __name__ == '__main__':
    main()
