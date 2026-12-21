#!/usr/bin/env python3
"""Échoue (code 1) si les données essentielles ne se mettent plus à jour : GitHub envoie alors un e-mail
au propriétaire du dépôt (échec d'un workflow planifié)."""
import json, os, sys
from datetime import datetime, timezone

# heures sans succès tolérées : un seul fichier de seuils, lu aussi par map.js (data/quality.json)
LIMITS = {k: v['h'] for k, v in json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'data', 'quality.json'), encoding='utf-8'))['fichiers'].items() if v.get('email')}


def check(st, now):
    """Retourne la liste des alertes pour ce status.json (et affiche l'état de chaque fichier)."""
    bad = []
    for name, hours in LIMITS.items():
        f = st['files'].get(name) or {}
        lo = f.get('last_ok')
        age = (now - datetime.fromisoformat(lo)).total_seconds() / 3600 if lo else 9999
        print(f'{name:14s} {f.get("state", "?"):40s} dernier succès il y a {age:.1f} h (max {hours} h)')
        # une seule alerte par panne : on échoue au passage qui franchit le seuil (GitHub saute ou retarde des passages,
        # d'où la comparaison avec l'ancienneté au passage précédent plutôt qu'une fenêtre fixe)
        prev_age = age - (now - datetime.fromisoformat(st['prev_run'])).total_seconds() / 3600 if st.get('prev_run') else age - 0.5   # sans passage précédent connu : fenêtre de 30 min
        if not lo:
            # jamais réussi (status.json perdu au début d'une panne, ou fichier absent) : alerte au premier passage qui le constate ;
            # collect.py note ensuite 'prev_missing' pour ne pas renvoyer d'e-mail à chaque passage
            if not f.get('prev_missing'):
                bad.append(f'{name} : aucun succès enregistré ({f.get("state", "?")})')
        elif age > hours and prev_age <= hours:
            bad.append(f'{name} non mis à jour depuis {age:.0f} h ({f.get("state")})')
    # site publié figé (mise en ligne ignorée par GitHub alors que la collecte réussit) : 'prev_run' = passage lu sur le site
    # publié au début de la collecte ; passages toutes les 15 min, alertes à 1,5 h puis toutes les 12 h
    if st.get('prev_run'):
        lag = (datetime.fromisoformat(st['run']) - datetime.fromisoformat(st['prev_run'])).total_seconds() / 3600
        print(f'site publié : version en ligne de {lag:.1f} h avant ce passage')
        # fenêtre large (0,75 h) : des passages sautés (1,4 h puis 2,1 h) ne doivent pas laisser passer l'alerte ; réalerte toutes les 12 h
        if lag >= 1.5 and (lag - 1.5) % 12 < 0.75:
            bad.append(f'le site publié ne se met plus à jour (version en ligne vieille de {lag:.1f} h)')
    return bad


if __name__ == '__main__':
    st = json.load(open(os.path.join(os.path.dirname(__file__), '..', 'data', 'live', 'status.json'), encoding='utf-8'))
    bad = check(st, datetime.now(timezone.utc))
    if bad:
        print('::error::' + ' | '.join(bad))
        sys.exit(1)
    print('Données à jour.')
