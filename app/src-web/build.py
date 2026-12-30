"""Baut aus ../index.html die eigenständige App nach ../web (Aufruf: python3 build.py)."""
import hashlib, json, os, pathlib, re, subprocess
here = pathlib.Path(__file__).parent; web = pathlib.Path(os.environ.get('SB_OUT', here.parent / 'web')); web.mkdir(exist_ok=True)
html = (here.parent / 'index.html').read_text()
def rep(a, b):
    global html
    assert html.count(a) == 1, a
    html = html.replace(a, b)
faces = ''.join(f"@font-face{{font-family:'{fam}';font-weight:{w};font-display:swap;src:url(fonts/{f}-{w}.woff2) format('woff2')}}\n"
    for fam, f, ws in (('Barlow', 'barlow', (400, 500, 600)), ('Barlow Semi Condensed', 'barlow-semi-condensed', (600, 700))) for w in ws)
html = re.sub(r'<link rel="stylesheet" href="https://fonts.googleapis[^>]+>\n', '', html)
html = re.sub(r'<meta name="claude:search"[^>]+>\n', '', html)
rep('content="width=device-width,initial-scale=1">', '''content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="robots" content="noindex">
<meta name="apple-mobile-web-app-capable" content="yes"><meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-title" content="Schießbuch">
<link rel="manifest" href="manifest.webmanifest"><link rel="apple-touch-icon" href="icon-180.png"><link rel="icon" href="icon-192.png">
<script>window.SCHIESSBUCH_WEB=true;if('serviceWorker'in navigator)navigator.serviceWorker.register('sw.js')</script>''')
rep('<style>\n', '<style>\n' + faces)
# Gruppe: nur wenn firebase-web.json (apiKey, projectId, appId, contact ...) daneben liegt. Sonst bleibt die App wie bisher
cfg = pathlib.Path(os.environ.get('SB_FB', here / 'firebase-web.json')); fb = cfg.exists()
if fb:
    conf = json.loads(cfg.read_text()); assert conf.get('contact'), 'Kontakt für den Datenschutzhinweis fehlt'
    rep('window.SCHIESSBUCH_WEB=true;', 'window.SCHIESSBUCH_WEB=true;window.SCHIESSBUCH_FB=' + json.dumps(conf, ensure_ascii=False).replace('<', '\\u003c') + ';')
    rep('</script></body>', '</script><script src="gruppe.js"></script></body>')
    nm = here.parent.parent / 'test' / 'node_modules'
    subprocess.run([nm / '.bin' / 'esbuild', here / 'gruppe.js', '--bundle', '--minify', '--format=iife', '--target=safari16', f'--outfile={web / "gruppe.js"}', '--log-level=warning'], check=True, env={**os.environ, 'NODE_PATH': str(nm)})
(web / 'index.html').write_text(html)
(web / 'manifest.webmanifest').write_text(json.dumps({'name': 'Tontauben Schießbuch', 'short_name': 'Schießbuch', 'lang': 'de', 'id': './', 'start_url': './', 'scope': './', 'display': 'standalone', 'background_color': '#14693f', 'theme_color': '#14693f',
    'icons': [{'src': f'icon-{n}.png', 'sizes': f'{n}x{n}', 'type': 'image/png'} for n in (192, 512)]}, ensure_ascii=False, indent=1))
files = ['./', 'manifest.webmanifest', 'icon-180.png', 'icon-192.png', 'icon-512.png'] + (['gruppe.js'] if fb else []) + sorted('fonts/' + p.name for p in (web / 'fonts').glob('*.woff2'))
h = hashlib.sha256()
for f in files: h.update((web / ('index.html' if f == './' else f)).read_bytes())
(web / 'sw.js').write_text((here / 'sw.js').read_text().replace('@V@', h.hexdigest()[:10]).replace('@F@', json.dumps(files)))
