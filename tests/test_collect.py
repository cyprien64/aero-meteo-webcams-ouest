#!/usr/bin/env python3
"""Test de collect.fallback() sans réseau : python3 tests/test_collect.py"""
import json, os, sys, tempfile

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'scripts'))
import collect

tmp = tempfile.mkdtemp()
collect.OUT = tmp
collect.FALLBACK_URL = 'https://exemple.invalid'


def ecrire(nom, txt='{"vieux":1}'):
    open(os.path.join(tmp, nom), 'w', encoding='utf-8').write(txt)


def existe(nom):
    return os.path.exists(os.path.join(tmp, nom))


# 1. site publié injoignable : la copie de git (non écrite pendant ce passage) est retirée, pas publiée
def panne(*a, **k):
    raise OSError('réseau coupé')


collect.get = panne
ecrire('notam_ad.json')
assert collect.fallback('notam_ad.json') is False
assert not existe('notam_ad.json'), 'la vieille copie de git ne doit pas rester'

# 2. fichier écrit pendant ce passage : conservé même si le repli échoue
collect.save('taf.json', {'data': [1, 2, 3, 4]})
assert collect.fallback('taf.json') is False
assert existe('taf.json'), 'une donnée fraîche ne doit pas être effacée'

# 3. site publié joignable : le fichier publié est repris
collect.get = lambda *a, **k: '{"publie":1}'
ecrire('zones.json')
assert collect.fallback('zones.json') is True
assert json.load(open(os.path.join(tmp, 'zones.json')))['publie'] == 1

# 4. fichier absent et repli impossible : pas d'erreur
collect.get = panne
assert collect.fallback('inconnu.json') is False

# 5. sans FALLBACK_URL (essai local) : on ne supprime rien
collect.FALLBACK_URL = ''
ecrire('metar.json')
assert collect.fallback('metar.json') is False and existe('metar.json')
print('OK : collect.fallback()')

# 6. correctifs de l'audit
assert collect.suspect('notam_ad.json', {'ad': {'LFRN': [1]}}) and not collect.suspect('notam_idx.json', {'ad': {str(i): 1 for i in range(40)}})
assert collect.slim_notam({'ref': 'A1/26'})['id'] == 'A1/26' and collect.slim_notam({'id': 'x', 'ref': 'y'})['id'] == 'x'
assert collect.FUEL_SEASON_RE.search("100 LL. Pas d'avitaillement entre le 15/11 et le 01/03") and not collect.FUEL_SEASON_RE.search('100LL disponible, PPR')
txt = "LIMITES LATÉRALES ET VERTICALES\nZRT TEST\nLIMITES LATÉRALES\n{} 48°00'00\"N 001°00'00\"W\nLIMITES VERTICALES\nSFC / 1000 ft\nDATES ET HEURES D'ACTIVITÉ\n"
assert collect.sup_zones(txt.format("Arc de cercle de 5 NM de rayon centré sur")) == []
assert len(collect.sup_zones(txt.format("Cercle de 5 NM centré sur"))) == 1
# vigilance : page d'erreur en 200 -> repli, pas de « aucune vigilance »
saved, fb = [], []
collect.get = lambda *a, **k: '<html>erreur</html>'
collect.save = lambda *a, **k: saved.append(a)
collect.fallback = lambda n: fb.append(n)
collect.collect_vigilance()
assert not saved and fb == ['vigilance.json']
print('OK : correctifs audit')

# 7. VAC : un échec temporaire (HTTP 503) est réessayé au passage suivant ; les terrains déjà réglés du même cycle ne sont pas redemandés
import urllib.error
collect.FALLBACK_URL = 'https://exemple.invalid'
collect.VACDIR = os.path.join(tmp, 'vac')
cycle = '2026-12-25'
pubs = {'vac.json': {'cycle': cycle, 'v': collect.VAC_PARSER, 'ids': ['LFAA', 'LFCC'], 'data': {'LFAA': {'nom': 'A'}}},
        'zones.json': {'cycle': cycle}, 'airspaces.json': {'cycle': cycle}}
collect.get = lambda url, **k: json.dumps(next(v for n, v in pubs.items() if url.endswith(n)))
collect.current_cycle = lambda: ('eAIP_X', cycle)
collect.aerodromes = lambda: [['LFAA'], ['LFBB'], ['LFCC'], ['EGLL']]
collect.collect_airspaces = lambda *a: None
collect.collect_zones = lambda *a: []
asked, kept = [], []


class Occupe:
    def open(self, req, timeout=0):
        asked.append(req.full_url[-8:-4])
        raise urllib.error.HTTPError(req.full_url, 503, 'occupé', {}, None)


collect.opener = Occupe()
collect.ensure_vac_pdfs = lambda folder, cyc, icaos: kept.extend(icaos)
collect.time.sleep = lambda s: None
saved.clear()
collect.save = lambda n, o, r=False: saved.append((n, o))
collect.collect_aip()
vac = dict(saved)['vac.json']
assert asked == ['LFBB'], asked   # seul le terrain jamais réglé est redemandé
assert vac['ids'] == ['LFAA', 'LFCC'] and list(vac['data']) == ['LFAA'], vac   # LFBB (503) reste à réessayer la nuit suivante
assert kept == ['LFAA'], kept   # le PDF de la VAC reprise reste publié
print('OK : VAC en échec réessayées, VAC déjà lues reprises')
