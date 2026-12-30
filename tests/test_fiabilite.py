#!/usr/bin/env python3
"""Vérifie le calcul TAF/METAR sans réseau : python3 tests/test_fiabilite.py"""
import copy
import json
import os
import sys
from datetime import datetime, timedelta, timezone

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'scripts'))
import fiabilite


utc = timezone.utc
taf = 'TAF LFXX 301100Z 3012/0112 24010KT CAVOK BECMG 3020/3022 4000 BKN010 FM010600 9999 SCT030 TEMPO 0108/0110 0800 VV001'
assert fiabilite.categorie_taf(taf, datetime(2026, 12, 30, 18, tzinfo=utc)) == 'VFR'
assert fiabilite.categorie_taf(taf, datetime(2026, 12, 30, 21, 59, tzinfo=utc)) == 'VFR', 'BECMG pas encore terminé'
assert fiabilite.categorie_taf(taf, datetime(2026, 12, 30, 22, tzinfo=utc)) == 'IFR'
assert fiabilite.categorie_taf(taf, datetime(2027, 1, 1, 5, 59, tzinfo=utc)) == 'IFR', 'FM pas encore valide'
assert fiabilite.categorie_taf(taf, datetime(2027, 1, 1, 6, tzinfo=utc)) == 'VFR'
assert fiabilite.categorie_taf(taf, datetime(2027, 1, 1, 9, tzinfo=utc)) == 'VFR', 'TEMPO et VV001 sont ignorés'
assert fiabilite.categorie_taf('TAF LFXX 301100Z 3012/0112 24010KT 9999 BKN004', datetime(2027, 1, 1, 1, tzinfo=utc)) == 'LIFR'
assert fiabilite.categorie_taf('TAF LFXX 301100Z 3012/0112 24010KT 9999 VV001', datetime(2027, 1, 1, 1, tzinfo=utc)) == 'LIFR'
assert fiabilite.categorie_taf('TAF LFXX 301100Z 3012/0112 24010KT CAVOK', datetime(2027, 1, 2, 0, tzinfo=utc)) is None
assert fiabilite.categorie_taf('TAF LFXX 301100Z NIL', datetime(2026, 12, 30, 18, tzinfo=utc)) is None
assert fiabilite.categorie_taf('texte illisible', datetime(2026, 12, 30, 18, tzinfo=utc)) is None
assert fiabilite.categorie_taf('TAF LFXX 301100Z 3012/0112 24010KT 8000 SCT030', datetime(2026, 12, 30, 18, tzinfo=utc)) == 'MVFR'
assert fiabilite.categorie_taf('TAF LFXX 301100Z 3012/0112 24010KT 4799 SCT030', datetime(2026, 12, 30, 18, tzinfo=utc)) == 'IFR'
assert fiabilite._metar_categorie({'rawOb': 'LFXX 301200Z 24010KT 9999 BKN///'}) is None
# brouillard dense au plafond illisible = LIFR ; donnée manquante = écartée, sans planter (30/12/2026)
for prevu, attendu in [('0500 FG VV///', 'LIFR'), ('3000 BR VV///', None), ('9999', None), ('FEW030', None),
                       ('CAVOK BECMG 3012/3014 0600 FG VV///', 'LIFR'), ('0500 FG VV/// BECMG 3012/3014 CAVOK', 'VFR')]:
    assert fiabilite.categorie_taf(f'TAF LFXX 301100Z 3012/0112 24010KT {prevu}', datetime(2026, 12, 30, 18, tzinfo=utc)) == attendu, prevu
# plafond ou visibilité absent : mesure écartée, sauf si l'autre valeur donne déjà LIFR (panne du 28/12/2026)
for brut, attendu in [('9999 06/05 Q1025', None), ('BKN020 06/05 Q1025', None), ('06/05 Q1025', None), ('0800 06/05 Q1025', 'LIFR'),
                      ('OVC002 06/05 Q1025', 'LIFR'), ('9999 BKN020 06/05 Q1025', 'MVFR'), ('CAVOK 06/05 Q1025', 'VFR'), ('0500 FG VV/// 06/05 Q1025', 'LIFR')]:
    assert fiabilite._metar_categorie({'rawOb': f'LFXX 301200Z AUTO 24010KT {brut}'}) == attendu, brut


issue = datetime(2026, 12, 31, 20, tzinfo=utc)
taf_court = {'icaoId': 'LFXX', 'issueTime': issue.timestamp(),
             'rawTAF': 'TAF LFXX 312000Z 3120/0120 24010KT CAVOK'}
visee_6h = issue + timedelta(hours=6)
metar = {'icaoId': 'LFXX', 'obsTime': visee_6h.timestamp(), 'fltCat': 'MVFR',
         'rawOb': 'LFXX 010200Z 24010KT 9999 SCT030'}
maintenant = visee_6h + timedelta(minutes=31)
ancien = {'version': 1, 'vus': {}, 'attente': [], 'jours': {}}
copie = copy.deepcopy(ancien)
etat = fiabilite.met_a_jour(ancien, [taf_court, taf_court], [metar, metar], maintenant)
assert ancien == copie, 'l’état reçu reste inchangé'
assert etat['jours']['2027-01-01']['6']['optimiste'] == 1
assert etat['jours']['2026-12-31']['3']['non_verifie'] == 1
assert len(etat['attente']) == 1, 'seule la prévision à +12 h reste à vérifier'
relance = fiabilite.met_a_jour(etat, [taf_court], [metar, metar], maintenant)
assert relance == etat, 'une relance et un METAR doublonné ne recomptent pas'
sans_heure = fiabilite.met_a_jour({}, {'LFXX': {'rawTAF': taf_court['rawTAF']}}, {},
                                  datetime(2026, 12, 31, 20, tzinfo=utc))
assert len(sans_heure['attente']) == 3, 'émission lue dans le texte quand issueTime manque'
frontiere = fiabilite.met_a_jour({}, [taf_court],
                                 [{'icaoId': 'LFXX', 'obsTime': (visee_6h + timedelta(minutes=30)).timestamp(),
                                   'fltCat': 'VFR'}], visee_6h + timedelta(minutes=30))
assert frontiere['jours']['2027-01-01']['6']['non_verifie'] == 1, '30 min pile est hors fenêtre'

plus_tard = visee_6h + timedelta(hours=7)
etat = fiabilite.met_a_jour(etat, [taf_court], [], plus_tard)
assert etat['jours']['2027-01-01']['12']['non_verifie'] == 1
assert not etat['attente']

grand = {'version': 1, 'vus': {f'LF{i:02d}': i for i in range(130)},
         'attente': [[1, f'LF{i:02d}', 3, 'VFR'] for i in range(390)],
         'jours': {f'2026-11-{i:02d}': {str(h): {r: 100 for r in fiabilite.RESULTATS}
                                       for h in fiabilite.ECHEANCES}
                   for i in range(1, 31)}}
assert len(json.dumps(grand, separators=(',', ':')).encode()) < 400_000

anciennete = {'version': 1, 'vus': {}, 'attente': [],
              'jours': {'2026-01-01': {'3': {'juste': 1}}, '2026-11-15': {'3': {'juste': 2}}}}
nettoye = fiabilite.met_a_jour(anciennete, [], [], datetime(2026, 12, 31, tzinfo=utc))
assert '2026-01-01' not in nettoye['jours'] and '2026-11-15' in nettoye['jours']
print('OK : fiabilite.py')
