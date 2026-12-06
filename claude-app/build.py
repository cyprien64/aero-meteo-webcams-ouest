#!/usr/bin/env python3
"""Fabrique la page de l'app Claude « Aéro Météo » (claude-app/site-app.html) à partir de map.html.

La page reprend tel quel le contenu de map.html ; ses scripts ne sont plus chargés directement mais listés
(#site-scripts) et lancés par bridge.js une fois l'accès à Internet prêt (curl, dans l'app Claude pour Mac).
La page ne contient que le contenu de map.html : styles, scripts, images et données sont lus sur le site publié.
Usage : python3 claude-app/build.py
"""
import json, os, re

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
html = open(os.path.join(ROOT, 'map.html'), encoding='utf-8').read()
head = re.search(r'<head>(.*?)</head>', html, re.S).group(1)
body = re.search(r'<body[^>]*>(.*?)</body>', html, re.S).group(1)

scripts = re.findall(r'<script src="([^"]+)"></script>', head) + re.findall(r'<script src="([^"]+)"></script>', body)
assert scripts[:2] == ['theme.js', 'log.js'] and 'map.js' in scripts and 'extras.js' in scripts, scripts
assert '<script>' not in html, 'script en ligne dans map.html : à reprendre dans la liste'
# en-tête : feuilles de style seulement (icône, manifeste et préconnexions inutiles dans l'app)
styles = re.findall(r'<link rel="stylesheet" href="([^"]+)">', head)   # lues sur le site par bridge.js
body = re.sub(r'\s*<script src="[^"]+"></script>', '', body)

page = f"""<!DOCTYPE html>
<html lang="fr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Aéro Météo</title>
<script type="application/json" id="claude-artifacts-manifest">{{"permissions": ["full-access"]}}</script>
<style>
/* écran d'accueil de l'app (installation, autorisation) ; le site garde ses propres styles (map.css) */
:root {{ --gate-bg: #0b1c2e; --gate-fg: #eef4f8; --gate-accent: #0a84c6; color-scheme: dark; }}
body {{ background: var(--gate-bg); }}
#app-gate {{ position: fixed; inset: 0; z-index: 99999; display: grid; align-content: center; justify-items: start; gap: 12px; background: var(--gate-bg); color: var(--gate-fg);
  padding-block: 24px; padding-left: max(24px, env(safe-area-inset-left, 0px)); padding-right: max(24px, env(safe-area-inset-right, 0px)); font: 16px/1.5 system-ui, -apple-system, sans-serif; }}
#app-gate h1 {{ margin: 0; font-size: 1.8rem; }}
#app-gate p {{ margin: 0; max-width: 60ch; opacity: .9; }}
#app-gate button {{ font: 600 1rem system-ui; padding: 10px 16px; border-radius: 8px; border: 0; background: var(--gate-accent); color: #fff; cursor: pointer; }}
#app-gate button:focus-visible {{ outline: 2px solid #fff; outline-offset: 2px; }}
</style>
</head>
<body>
<div id="app-gate"><h1>Aéro Météo</h1><p>Chargement…</p></div>
{body.strip()}
<script type="application/json" id="site-styles">{json.dumps(styles)}</script>
<script type="application/json" id="site-scripts">{json.dumps(scripts)}</script>
<script src="bridge.js"></script>
</body>
</html>
"""
open(os.path.join(ROOT, 'claude-app', 'site-app.html'), 'w', encoding='utf-8').write(page)

# l'app ne contient que cette page et bridge.js : tout le reste est lu sur le site publié au démarrage
print(f'site-app.html : {len(page) // 1024} ko, {len(styles)} styles et {len(scripts)} scripts lus sur le site ; à publier avec claude-app/bridge.js')
