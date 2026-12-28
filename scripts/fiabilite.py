"""Évaluation locale des prévisions TAF à partir des METAR observés."""
from datetime import date, datetime, timedelta, timezone
import hashlib
import json
import re


CATEGORIES = ('VFR', 'MVFR', 'IFR', 'LIFR')
RESULTATS = ('juste', 'optimiste', 'pessimiste', 'non_verifie')
ECHEANCES = (3, 6, 12)


def _date_utc(valeur):
    if isinstance(valeur, datetime):
        return valeur.replace(tzinfo=timezone.utc) if valeur.tzinfo is None else valeur.astimezone(timezone.utc)
    if isinstance(valeur, (int, float)):
        return datetime.fromtimestamp(valeur, timezone.utc)
    if isinstance(valeur, str):
        try:
            dt = datetime.fromisoformat(valeur.replace('Z', '+00:00'))
            return dt.replace(tzinfo=timezone.utc) if dt.tzinfo is None else dt.astimezone(timezone.utc)
        except ValueError:
            return None
    return None


def _jour_heure(jour, heure, reference):
    """Construit une date JJHH proche de reference, mois et année compris."""
    candidats = []
    for decalage in range(-2, 3):
        mois = (reference.year * 12 + reference.month - 1) + decalage
        annee, m = divmod(mois, 12)
        m += 1
        try:
            candidats.append(datetime(annee, m, int(jour), tzinfo=timezone.utc) + timedelta(hours=int(heure)))
        except ValueError:
            continue
    if not candidats:
        return None
    return min(candidats, key=lambda dt: abs((dt - reference).total_seconds()))


def _periode(j1, h1, j2, h2, reference, doit_contenir=False):
    debut = _jour_heure(j1, h1, reference)
    if debut is None:
        return None
    fins = []
    for decalage in range(0, 3):
        d = debut + timedelta(days=decalage)
        try:
            fin = datetime(d.year, d.month, int(j2), tzinfo=timezone.utc) + timedelta(hours=int(h2))
        except ValueError:
            continue
        if timedelta(0) < fin - debut <= timedelta(hours=48):
            fins.append(fin)
    if not fins:
        return None
    fin = min(fins, key=lambda dt: abs((dt - reference).total_seconds()))
    if doit_contenir and not debut <= reference < fin:
        return None
    return debut, fin


def _visibilite(token):
    if token == 'CAVOK':
        return 10.0
    if re.fullmatch(r'\d{4}', token):
        return int(token) / 1000
    m = re.fullmatch(r'(P|M)?(\d+)(?:\s+(\d+)/(\d+)|/(\d+))?SM', token)
    if m:
        nombre = float(m.group(2))
        if m.group(3):
            nombre += int(m.group(3)) / int(m.group(4))
        elif m.group(5):
            nombre = int(m.group(2)) / int(m.group(5))
        if m.group(1) == 'M':
            nombre = 0.0
        return nombre * 1.6
    fraction = re.fullmatch(r'(M)?(\d+)/(\d+)SM', token)
    if fraction:
        return (0.0 if fraction.group(1) else int(fraction.group(2)) / int(fraction.group(3))) * 1.6
    return None


def _maj_conditions(etat, tokens):
    nuages = []
    i = 0
    while i < len(tokens):
        token = tokens[i]
        vis_token = token
        if (re.fullmatch(r'\d+', token) and i + 1 < len(tokens)
                and re.fullmatch(r'\d+/\d+SM', tokens[i + 1])):
            vis_token = f'{token} {tokens[i + 1]}'
            i += 1
        vis = _visibilite(vis_token)
        if vis is not None:
            etat['vis'] = vis
            etat['lisible'] = True
        if token == 'CAVOK' or token in ('NSC', 'NCD', 'SKC', 'CLR'):
            etat['plafond'] = 99999
            etat['inconnu'] = False
            etat['lisible'] = True
        nuage = re.match(r'^(FEW|SCT|BKN|OVC|VV)(\d{3}|///)', token)
        if nuage:
            nuages.append(nuage.groups())
            etat['lisible'] = True
        i += 1
    couches = [base for type_nuage, base in nuages if type_nuage in ('BKN', 'OVC', 'VV')]
    if nuages:
        inconnues = any(base == '///' for base in couches)
        etat['inconnu'] = inconnues
        etat['plafond'] = (min((int(base) * 100 for base in couches if base != '///'), default=99999)
                           if not inconnues else None)


def _categorie(etat):
    if not etat.get('lisible') or etat.get('inconnu'):
        return None
    vis = etat.get('vis', 10.0)
    plafond = etat.get('plafond', 99999)
    if plafond < 500 or vis < 1.6:
        return 'LIFR'
    if plafond < 1000 or vis < 4.8:
        return 'IFR'
    if plafond <= 3000 or vis <= 8:
        return 'MVFR'
    return 'VFR'


def categorie_taf(texte, quand):
    """Catégorie principale du TAF à quand (datetime UTC ou horodatage Unix)."""
    dt = _date_utc(quand)
    if dt is None or not isinstance(texte, str):
        return None
    tokens = texte.replace('=', ' ').split()
    if 'NIL' in tokens or 'CNL' in tokens:
        return None
    iv = next((i for i, t in enumerate(tokens) if re.fullmatch(r'\d{4}/\d{4}', t)), None)
    if iv is None:
        return None
    valid = re.fullmatch(r'(\d{2})(\d{2})/(\d{2})(\d{2})', tokens[iv])
    periode = _periode(*valid.groups(), dt, doit_contenir=True) if valid else None
    if periode is None:
        return None
    debut_valid, fin_valid = periode
    groupes = [{'type': 'base', 'tokens': []}]
    courant = groupes[0]
    i = iv + 1
    while i < len(tokens):
        token = tokens[i]
        fm = re.fullmatch(r'FM(\d{2})(\d{2})(\d{2})', token)
        if token == 'BECMG':
            courant = {'type': 'ignore', 'tokens': []}
            groupes.append(courant)
            if i + 1 < len(tokens):
                dates = re.fullmatch(r'(\d{2})(\d{2})/(\d{2})(\d{2})', tokens[i + 1])
                if dates:
                    courant = {'type': 'becmg', 'dates': dates.groups(), 'tokens': []}
                    groupes.append(courant)
                    i += 1
        elif fm:
            courant = {'type': 'fm', 'date': fm.groups(), 'tokens': []}
            groupes.append(courant)
        elif token == 'TEMPO' or re.fullmatch(r'PROB\d{2}', token):
            courant = {'type': 'ignore', 'tokens': []}
            groupes.append(courant)
        else:
            courant['tokens'].append(token)
        i += 1

    etat = {'vis': None, 'plafond': None, 'inconnu': False, 'lisible': False}
    _maj_conditions(etat, groupes[0]['tokens'])
    if not etat['lisible']:
        return None
    changements = []
    for groupe in groupes[1:]:
        if groupe['type'] == 'fm':
            jour, heure, minute = groupe['date']
            moment = _jour_heure(jour, heure, debut_valid)
            if moment is None or not debut_valid <= moment < fin_valid:
                continue
            moment += timedelta(minutes=int(minute))
            changements.append((moment, groupe['tokens']))
        elif groupe['type'] == 'becmg':
            p = _periode(*groupe['dates'], debut_valid)
            if p is not None and debut_valid <= p[1] < fin_valid:
                changements.append((p[1], groupe['tokens']))
    for moment, conditions in sorted(changements, key=lambda x: x[0]):
        if dt >= moment:
            _maj_conditions(etat, conditions)
    return _categorie(etat)


def _elements(valeurs):
    if isinstance(valeurs, dict):
        if isinstance(valeurs.get('data'), list):
            return valeurs['data']
        if any(cle in valeurs for cle in ('icaoId', 'icao', 'rawTAF', 'rawOb')):
            return [valeurs]
        elements = []
        for icao, valeur in valeurs.items():
            if isinstance(valeur, dict):
                element = dict(valeur)
                element.setdefault('icaoId', icao)
                elements.append(element)
        return elements
    if isinstance(valeurs, (list, tuple)):
        return list(valeurs)
    return []


def _heure_message(objet, *cles):
    for cle in cles:
        dt = _date_utc(objet.get(cle)) if isinstance(objet, dict) else None
        if dt is not None:
            return dt
    return None


def _emission_taf(texte, maintenant):
    match = re.search(r'\b(\d{2})(\d{2})(\d{2})Z\b', texte)
    if not match:
        return None
    emission = _jour_heure(match.group(1), match.group(2), maintenant)
    if emission is None:
        return None
    emission += timedelta(minutes=int(match.group(3)))
    if emission > maintenant + timedelta(days=1):
        emission -= timedelta(days=1)
    return emission


def _metar_categorie(metar):
    if not isinstance(metar, dict):
        return None
    cat = metar.get('fltCat')
    if cat in CATEGORIES:
        return cat
    brut = metar.get('rawOb') or metar.get('raw') or ''
    if not isinstance(brut, str):
        return None
    etat = {'vis': None, 'plafond': None, 'inconnu': False, 'lisible': False}
    tokens = brut.replace('=', ' ').split()
    _maj_conditions(etat, tokens)
    # visibilité ou plafond absent : la vraie catégorie peut être plus basse, seule LIFR est déjà sûre
    complet = etat['vis'] is not None and etat['plafond'] is not None
    cat = _categorie({**etat, 'vis': 10.0 if etat['vis'] is None else etat['vis'],
                      'plafond': 99999 if etat['plafond'] is None else etat['plafond']})
    return cat if complet or cat == 'LIFR' else None


def _jour_compte(jours, cible, echeance, resultat):
    jour = datetime.fromtimestamp(cible, timezone.utc).date().isoformat()
    compte = jours.setdefault(jour, {})
    par_echeance = compte.setdefault(str(echeance), {r: 0 for r in RESULTATS})
    par_echeance[resultat] = int(par_echeance.get(resultat, 0)) + 1


def met_a_jour(etat, tafs, metars, maintenant):
    """Retourne un nouvel état compact, sans modifier etat."""
    maintenant_dt = _date_utc(maintenant)
    if maintenant_dt is None:
        raise ValueError('maintenant doit être une date UTC ou un horodatage Unix')
    maintenant_ts = int(maintenant_dt.timestamp())
    ancien = etat if isinstance(etat, dict) else {}
    vus_anciens = ancien.get('vus')
    seen = dict(vus_anciens) if isinstance(vus_anciens, dict) else {}
    pending = [list(x) for x in ancien.get('attente', [])
               if isinstance(x, (list, tuple)) and len(x) == 4 and isinstance(x[0], (int, float))
               and isinstance(x[1], str) and x[2] in ECHEANCES and x[3] in CATEGORIES]
    jours_anciens = ancien.get('jours')
    jours = json.loads(json.dumps(jours_anciens if isinstance(jours_anciens, dict) else {}))

    nouveaux = {}
    for taf in _elements(tafs):
        if not isinstance(taf, dict):
            continue
        icao = taf.get('icaoId') or taf.get('icao')
        texte = taf.get('rawTAF') or taf.get('raw') or taf.get('taf')
        issue = _heure_message(taf, 'issueTime', 'issue_time')
        if not isinstance(icao, str) or not re.fullmatch(r'[A-Z0-9]{4}', icao) or not isinstance(texte, str):
            continue
        issue = issue or _emission_taf(texte, maintenant_dt)
        cle = int(issue.timestamp()) if issue else hashlib.sha256(texte.encode('utf-8')).hexdigest()[:12]
        precedent = seen.get(icao)
        if issue and isinstance(precedent, int) and cle <= precedent:
            continue
        if not issue and precedent == cle:
            continue
        if icao not in nouveaux or issue and cle > nouveaux[icao][0]:
            nouveaux[icao] = (cle, issue, texte)

    for icao, (cle, issue, texte) in nouveaux.items():
        if not issue:
            seen[icao] = cle
            continue
        seen[icao] = cle
        for echeance in ECHEANCES:
            cible = issue + timedelta(hours=echeance)
            categorie = categorie_taf(texte, cible)
            if categorie:
                pending.append([int(cible.timestamp()), icao, echeance, categorie])

    observations = {}
    for metar in _elements(metars):
        if not isinstance(metar, dict):
            continue
        icao = metar.get('icaoId') or metar.get('icao')
        observe = _heure_message(metar, 'obsTime', 'reportTime', 'observation_time')
        categorie = _metar_categorie(metar)
        if not isinstance(icao, str) or observe is None or categorie is None:
            continue
        cle = (icao, int(observe.timestamp()))
        observations.setdefault(cle, (int(observe.timestamp()), categorie))

    restant = []
    deja_vus = set()
    for entree in pending:
        cible, icao, echeance, annoncee = entree
        cle = (icao, cible, echeance)
        if cle in deja_vus:
            continue
        deja_vus.add(cle)
        candidats = [(abs(ts - cible), ts, cat) for (id_metar, _), (ts, cat) in observations.items()
                     if id_metar == icao and abs(ts - cible) < 1800]
        if candidats:
            _, _, observee = min(candidats)
            rang_annonce = CATEGORIES.index(annoncee)
            rang_observe = CATEGORIES.index(observee)
            verdict = ('juste' if rang_annonce == rang_observe else
                       'optimiste' if rang_annonce < rang_observe else 'pessimiste')
            _jour_compte(jours, cible, echeance, verdict)
        elif maintenant_ts >= cible + 1800:
            _jour_compte(jours, cible, echeance, 'non_verifie')
        else:
            restant.append(entree)

    limite = maintenant_dt.date() - timedelta(days=59)
    jours_retenus = {}
    for jour, compte in jours.items():
        try:
            jour_date = date.fromisoformat(jour)
        except (TypeError, ValueError):
            continue
        if jour_date >= limite:
            jours_retenus[jour] = compte
    return {'version': 1, 'vus': seen, 'attente': restant, 'jours': jours_retenus}
