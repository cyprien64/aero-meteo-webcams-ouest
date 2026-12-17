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
