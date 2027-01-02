import os
import sys
sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..', 'scripts'))
import calendrier as C  # noqa: E402

b = {'vsby': '6.21', 'skyc1': '', 'sknt': '5'}
assert C.lecture(b) == (True, True), 'CAVOK'
assert C.lecture({**b, 'gust': '22'}) == (True, False), 'rafales'
assert C.lecture({**b, 'vsby': '3.11', 'skyc1': 'NSC'}) == (True, False), '5 000 m'
assert C.lecture({**b, 'vsby': '2.49', 'skyc1': 'NSC'}) == (False, False), '4 000 m'
assert C.lecture({**b, 'skyc1': 'FEW', 'skyl1': '800', 'skyc2': 'BKN', 'skyl2': '1400'}) == (False, False), 'plafond'
assert C.lecture({**b, 'skyc1': 'VV ', 'skyl1': ''}) == (False, False), 'ciel invisible, hauteur inconnue'
assert C.lecture({'vsby': '', 'skyc1': 'FEW'}) is None and C.lecture({'vsby': '3.11', 'skyc1': ''}) is None, 'donnée absente'
L = [{**b, 'valid': f'20{20 + j // 28}-03-{1 + j % 28:02d} 14:{m}', 'vsby': '1.00' if m == '30' and j < 28 else '6.21', 'skyc1': 'NSC'} for j in range(56) for m in ('00', '30')]
T = C.compte(L)
assert T[2][14] == [56, 28, 28] and C.code(T, 1)[2][28:30] == '50' and C.code(T, 1)[2][:2] == '--', 'une observation par heure, la pire ; case vide'
H = C.histoire([{**b, 'valid': '2020-01-01 02:00', 'skyc1': 'BKN', 'skyl1': '1500'}, {**b, 'valid': '2020-01-01 02:30', 'vsby': '3.11', 'skyc1': 'NSC', 'gust': '25'}, {**b, 'valid': '2020-12-31 23:00'}, {**b, 'valid': '2021-01-01 00:00'}], 2020, 2020)
assert len(H) == 366 * 24 and H[0] == 255 and H[2] == 4 * 32 + 4 * 4 + 3 and H[-1] == 6 * 32 + 6 * 4, 'histoire : la pire observation de l\'heure, trous, bornes'
print('calendrier : OK')
