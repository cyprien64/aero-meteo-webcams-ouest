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


# longueur de piste collée à la distance déclarée (La Réole, L'Aigle, Bagnoles, grandes pistes) ; le reste ne bouge pas
for brut, lu in (('962\n962962 x 60', '962\n962 962 x 60'), ('682900 x 74 m', '682 900 x 74 m'), ('10361036 x 30', '1036 1036 x 30'), ('9621036 x 30', '962 1036 x 30'),
                 ('1200900 x 30', '1200 900 x 30'), ('2500 x 45', '2500 x 45'), ('0900 x 100', '0900 x 100')):
    assert collect.decolle(brut) == lu, (brut, collect.decolle(brut))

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

# 8. SUP AIP : zones de la version en cours reprises sans téléchargement ; zones d'une ancienne lecture gardées si le PDF ne peut pas être relu ;
#    « Horaires d'été -01h00 » noté sur la zone
import types
ligne = '<tr class="tr_ligne_document x"><a href="/{0}"><b>{1}</b> <span>Création ZRT {0} (64)<i></i></span><strong>2027-01-01</strong><strong>2027-12-31</strong></tr>'
page = ''.join(ligne.format(c, n) for c, n in (('A', '1/2027'), ('B', '2/2027'), ('C', '3/2027')))
page += '<tr class="tr_ligne_document x"><a href="/D"><b>090/2026</b> <span>Modification AIP France AD 3 LFWF : Création d\'une seconde FATO<i></i></span></tr>'
publie = {'data': [{'num': '1/2027', 'zones': [{'name': 'ZA'}], 'zv': collect.SUP_ZONES_V}, {'num': '2/2027', 'zones': [{'name': 'ZB ancienne'}], 'zv': 1}]}
collect.get = lambda url, **k: json.dumps(publie) if url.endswith('supaip.json') else page
collect.aerodromes = lambda: [['LFBP', 'Pau Pyrénées', 43.38, -0.418]]
pdf_c = ("LIMITES LATÉRALES ET VERTICALES\nZRT C\nLIMITES LATÉRALES\nCercle de 3 NM centré sur 43°20'00\"N 000°25'00\"W\nLIMITES VERTICALES\nSFC / 1000 ft\n"
         "DATES ET HEURES D'ACTIVITÉ\nHoraires d'été -01h00\n - Du 04 janvier 2027 au 31 décembre 2027 de 0800 à 1800\n")
sys.modules['pypdf'] = types.SimpleNamespace(PdfReader=lambda f: types.SimpleNamespace(pages=[types.SimpleNamespace(extract_text=lambda: pdf_c)]))
asked.clear()


class Ctx:   # gestionnaire de contexte minimal pour « with opener.open(...) as r »
    def __enter__(self): return types.SimpleNamespace(read=lambda: b'%PDF')
    def __exit__(self, *a): return False


class Sia:
    def open(self, req, timeout=0):
        asked.append(req.full_url[-1])
        if req.full_url.endswith('B'):
            raise OSError('SIA occupé')
        return Ctx()


collect.opener = Sia()
saved.clear()
collect.collect_supaip()
sups = {x['num']: x for x in dict(saved)['supaip.json']['data']}
assert asked == ['B', 'C'], asked   # A (version en cours) n'est pas retéléchargé
assert sups['1/2027']['zones'] == [{'name': 'ZA'}] and sups['1/2027']['zv'] == collect.SUP_ZONES_V
assert sups['2/2027']['zones'] == [{'name': 'ZB ancienne'}] and 'zv' not in sups['2/2027'], sups['2/2027']   # gardée, relue au prochain passage
zc = sups['3/2027']['zones']
assert len(zc) == 1 and zc[0]['hours'] == [['0800', '1800']] and zc[0]['ete'] == -60, zc
assert sups['090/2026']['outside'] is False, sups['090/2026']   # hélistation de Brest (LFWF, absente de la liste des terrains) : listée, plus masquée
print('OK : zones SUP AIP (cache, relecture, horaires d\'été, SUP non localisé gardé)')

# 9. fiche escale : une VAC qui fait planter la lecture des contacts donne une fiche réduite, pas une collecte en échec
vrai = collect.ppr_contacts
collect.ppr_contacts = lambda v: 1 / 0
assert collect.escale_of('LFXX', {'escale': {'fuel': ['100LL']}, 'qfu': ['09']}, {}) == {'fuel': ['100LL'], 'qfu': ['09']}
collect.ppr_contacts = vrai
assert collect.escale_of('LFXX', {'escale': {'fuel': ['100LL']}, 'qfu': ['09'], 'infos': ''}, {})['fuel'] == ['100LL']
print('OK : fiche escale protégée')

# 10. distances déclarées lues par position : La Réole (LDA 26 plus courte), puis une piste en herbe dont un sens est illisible
entete = [(65, 100, 'RWY'), (95, 100, 'QFU'), (290, 100, 'TODA'), (335, 100, 'ASDA'), (380, 100, 'LDA')]


def piste(y, a, qa, b, qb, longueur, da, db, nature):
    m = [(65, y, a), (95, y, qa), (65, y + 10, b), (95, y + 10, qb), (120, y + 5, longueur), (132, y + 5, 'x'), (142, y + 5, '60')]
    m += [(180 + 12 * k, y, t) for k, t in enumerate(nature.split())]
    return m + [(x, y, t) for x, t in zip((290, 335, 380), da) if t] + [(x, y + 10, t) for x, t in zip((290, 335, 380), db) if t]


p1 = piste(118, '08', '077', '26', '257', '962', ('962', '962', '962'), ('1100', '962', '778'), 'Revêtue')
p2 = piste(140, '08L', '077', '26R', '257', '700', ('700', '700', ''), ('700', '700', '690'), 'Non revêtue')
assert collect.distances(entete + p1 + p2) == [['08', 77, 962, 962, 962, 962, 0], ['26', 257, 962, 1100, 962, 778, 0], ['08L', 77, 700, 700, 700, None, 1], ['26R', 257, 700, 700, 700, 690, 1]], collect.distances(entete + p1 + p2)
assert collect.distances(p1) == [] and collect.distances(entete) == []   # pas d'en-tête ou pas de piste : rien n'est deviné
faux = piste(118, '08', '077', '26', '257', '962', ('962', '962', '1962'), ('96', '962', '778'), 'Revêtue')
assert [d[2:6] for d in collect.distances(entete + faux)] == [[962, None, None, None], [962, None, 962, 778]]   # LDA plus longue que la piste, TODA absurde : écartées, mais les deux sens restent connus
assert [d[:3] for d in collect.distances(entete + [m for m in p1 if m[2] != 'x'])] == [['08', 77, None], ['26', 257, None]]   # longueur illisible
mise = 'VFR de nuit                                 Night VFR\nDistances déclarées :                       declared distances :\n      Piste / RWY               TORA                       TODA                  ASDA                   LDA\n           14                    1248                      1248                  1248                  1248\n           32                    1124                      1124                  1124                  1124\nItinéraires VFR de nuit : ENR 3.3.5\n'
assert collect.distances_nuit(mise) == {'14': [1248, 1248, 1248], '32': [1124, 1124, 1124]}
assert collect.distances_nuit(mise.replace('VFR de nuit', 'VFR de jour')) == {} and collect.distances_nuit('VFR de nuit : agréé\n' + 'Autre consigne\n' * 5 + mise.split('\n', 2)[2]) == {}   # tableau de jour, ou trop loin du titre : rien
assert [collect.ordre_tdp(x)[0][0] for x in ([('900', '500'), ('1500', '1100')], [('1000', '700'), ('600', '300')], [('800', '500'), ('1300', '1000'), ('1800', '1500')], [('2200', '600'), ('3100', '1500')], [('300', '300')])] == ['1500', '1000', '1300', '3100', '300']
# circuit : piste 09/27, flèche pleine qui vient du nord et finit cap à l'est (main gauche), et la même en pointillés (planeurs), ignorée
fleche = '<path fill="none" stroke-width="1.417" stroke="rgb(13%, 12%, 12%)" d="M 100 300 L 100 340 C 100 350 100 350 110 350 L 150 350 "{}/>'
tete = '<path fill="rgb(13%, 12%, 12%)" d="M 156 350 L 148 346 L 148 354 Z M 156 350 "/>'
assert collect.sens_circuit(collect.traits_svg(fleche.format('') + tete), [('09', 90), ('27', 270)], 800) == {'09': 'G'}
assert collect.sens_circuit(collect.traits_svg(fleche.format(' stroke-dasharray="4 2"') + tete), [('09', 90)], 800) == {} and collect.sens_circuit(collect.traits_svg(fleche.format('')), [('09', 90)], 800) == {}   # pointillés, ou sans tête de flèche : non lu
# pistes parallèles : un circuit en pointillés de l'autre côté rend la lecture douteuse (Romorantin 04R), le pilote est interrogé ; même côté ou piste seule : rien ne change
droite = fleche.format(' stroke-dasharray="4 2"').replace('L 100 340 C 100 350 100 350 110 350', 'L 100 360 C 100 350 100 350 110 350').replace('M 100 300', 'M 100 400')
assert collect.sens_circuit(collect.traits_svg(fleche.format('') + tete + droite), [('09L', 90), ('09R', 90)], 800) == {'09L': '?G', '09R': '?G'}
assert collect.sens_circuit(collect.traits_svg(fleche.format('') + tete + droite), [('09', 90)], 800) == {'09': 'G'}
print('OK : distances déclarées, tour de piste')

import circuits  # noqa: E402
circuits.essai()
print('OK : lecture du tour de piste sur les cartes VAC')
