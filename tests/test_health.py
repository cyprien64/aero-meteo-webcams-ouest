#!/usr/bin/env python3
"""Test de scripts/health.py sans réseau : python3 tests/test_health.py"""
import os, sys
from datetime import datetime, timedelta, timezone

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'scripts'))
import health

now = datetime(2026, 12, 17, 12, 0, tzinfo=timezone.utc)
iso = lambda h: (now - timedelta(hours=h)).isoformat()
ok = {n: {'state': 'ok', 'last_ok': iso(0.1)} for n in health.LIMITS}


def st(**files):
    return {'run': now.isoformat(), 'prev_run': iso(0.25), 'files': {**ok, **files}}


assert health.check(st(), now) == [], 'tout est à jour : pas d\'alerte'
# jamais réussi : alerte au premier passage...
assert len(health.check(st(**{'notam.json': {'state': 'échec'}}), now)) == 1
# ... pas de nouvel e-mail ensuite (le passage précédent le savait déjà)
assert health.check(st(**{'notam.json': {'state': 'échec', 'prev_missing': True}}), now) == []
# fichier totalement absent de status.json
f = st(); del f['files']['metar.json']
assert len(health.check(f, now)) == 1
# seuil franchi à ce passage : une alerte ; déjà franchi au passage précédent : aucune
assert len(health.check(st(**{'metar.json': {'state': 'échec', 'last_ok': iso(3.1)}}), now)) == 1
assert health.check(st(**{'metar.json': {'state': 'échec', 'last_ok': iso(5)}}), now) == []
# site figé : passages sautés (lag 1,4 h puis 2,1 h) -> alerte quand même ; pas d'alerte à 1,4 h ; réalerte ~12 h plus tard
lag = lambda h: {**st(), 'prev_run': iso(h)}
assert health.check(lag(1.4), now) == [] and len(health.check(lag(2.1), now)) == 1
assert health.check(lag(5), now) == [] and len(health.check(lag(13.7), now)) == 1
assert {'taf.json', 'vigilance.json', 'notam_ad.json'} <= set(health.LIMITS)
print('OK : health.py')
