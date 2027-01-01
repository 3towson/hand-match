"""The try-on (web/fit/) by itself, to show it to people without the repository, a server or a scan.

    python tools/make_prototype.py <folder>

writes into <folder>
  HandMatch.html   one file with everything in it: opens with a double click, offline
  site/            the same as separate files, for any web host (index.html and web/)
Only the files listed here go in: no scans, no measuring pages, nobody's hand.
tools/make_engine.py takes the page of the iPhone app Hand Match from here too (app_page).
"""
import base64, json, os, shutil, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PLAIN = ['measure/measure.js', 'hand3d/hand-skin.js', 'fit/mice.js', 'fit/mouse-shape.js', 'fit/grip.js', 'fit/skin.js', 'fit/say.js']
WORKER = ['hand3d/hand3d.js', 'fit/mice.js', 'fit/mouse-shape.js', 'fit/grip.js', 'fit/skin.js', 'fit/judge.js']
MODULES = {'three': 'vendor/three/three.module.min.js', 'three/addons/controls/OrbitControls.js': 'vendor/three/OrbitControls.js'}
FONTS = [('vendor/noto-sans-thai/thai.woff2', ''), ('vendor/noto-sans-thai/latin.woff2', 'unicode-range:U+0000-00FF,U+2000-206F;')]
HEAD = '''<!DOCTYPE html>
<html lang="th">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>HandMatch ลองจับเมาส์</title>
<meta name="claude:search" content="HandMatch: a Thai try-on for computer mice. Pick a hand size, pick one of four gaming mice, and see a violet 3D hand hold it in palm, claw and fingertip grip, turn it around, press its buttons and compare models. White and lilac, with green and orange marks for what fits.">
<style>{fonts}body{{margin:0;background:#f7f5fd}}</style>
'''


def read(name):
    return open(os.path.join(ROOT, 'web', name), encoding='utf-8').read()


def data(name, kind):
    return f'data:{kind};base64,' + base64.b64encode(open(os.path.join(ROOT, 'web', name), 'rb').read()).decode()


def head(font):
    return HEAD.format(fonts=''.join(f'@font-face{{font-family:HandMatch;src:url({font(f)}) format("woff2");font-weight:100 900;font-display:swap;{r}}}' for f, r in FONTS))


def inside(js):
    return js.replace('</script', '<\\/script')


def text(v):
    return json.dumps(v, ensure_ascii=False).replace('</', '<\\/')


def worker_text():
    return '\n'.join(read(f) for f in WORKER) + '\n' + '\n'.join(l for l in read('fit/worker.js').split('\n') if not l.startswith('importScripts'))


def app_page():
    """ios/HandMatch/fit.html: the try-on in one file, for the iPhone app. three.js and OrbitControls lie next to it, as for the 3D hand's page."""
    stage, app = read('fit/stage.js'), read('fit/app.js')
    imports = "import * as THREE from 'three';\nimport {OrbitControls} from 'three/addons/controls/OrbitControls.js';\n"
    for part, js in ((imports, stage), ("import {Stage} from './stage.js';\n", app)):
        if js.count(part) != 1:
            raise SystemExit('web/fit: imports changed, change make_prototype.py with them: ' + part)
    stage = stage.replace(imports, '').replace('export const ', 'const ').replace('export class ', 'class ')
    if 'export ' in stage:
        raise SystemExit('web/fit/stage.js exports something make_prototype.py does not know')
    page = head(lambda f: data(f, 'font/woff2')).replace('initial-scale=1"', 'initial-scale=1,maximum-scale=1,viewport-fit=cover"')
    page = '\n'.join(l for l in page.split('\n') if 'claude:search' not in l)
    return page.replace('<head>', '<head>\n<!-- Built by tools/make_engine.py from web/fit/. Do not edit by hand. -->') + f'''<script type="importmap">{{"imports": {{"three": "./three.module.min.js", "three/addons/controls/OrbitControls.js": "./OrbitControls.js"}}}}</script>
</head>
<body>
<div id="fit"></div>
<script>
{inside(chr(10).join(read(f) for f in [*PLAIN, 'fit/sure-worker.js']))}
</script>
<script>
{{ const js = {text(worker_text())}; window.__fitWorker = () => SureWorker(js); window.__fitBase = location.href; window.__fitStyle = {text(read('fit/app.css'))}; }}
</script>
<script type="module">
{imports}const {{Stage}} = (() => {{
{inside(stage)}
return {{Stage}}; }})();
{inside(app).replace("import {Stage} from './stage.js';", '')}
</script>
</body>
</html>
'''


def one_file():
    worker = worker_text()
    modules = {**{k: read(f) for k, f in MODULES.items()}, 'fit/stage': read('fit/stage.js')}
    app = read('fit/app.js').replace("from './stage.js'", "from 'fit/stage'")
    if "from 'fit/stage'" not in app:
        raise SystemExit('web/fit/app.js no longer imports ./stage.js: change make_prototype.py with it')
    return head(lambda f: data(f, 'font/woff2')) + f'''</head>
<body>
<div id="fit"></div>
<script>
{inside(chr(10).join(read(f) for f in PLAIN))}
</script>
<script>
// a page opened from a folder may not load other files: the libraries and the worker are made from the texts in this one
(() => {{
  const place = js => URL.createObjectURL(new Blob([js], {{type: 'text/javascript'}})), map = document.createElement('script'), worker = place({text(worker)});
  window.__fitWorker = () => new Worker(worker); window.__fitBase = location.href; window.__fitStyle = {text(read('fit/app.css'))};
  map.type = 'importmap'; map.textContent = JSON.stringify({{imports: Object.fromEntries(Object.entries({text(modules)}).map(([k, js]) => [k, place(js)]))}}); document.head.append(map);
}})();
</script>
<script type="module">
{inside(app)}
</script>
</body>
</html>
'''


def site(folder):
    for f in sorted({*PLAIN, *WORKER, *MODULES.values(), *(f for f, _ in FONTS), 'fit/worker.js', 'fit/stage.js', 'fit/app.js', 'fit/app.css', 'vendor/three/LICENSE', 'vendor/noto-sans-thai/LICENSE'}):
        to = os.path.join(folder, 'web', f)
        os.makedirs(os.path.dirname(to), exist_ok=True)
        shutil.copyfile(os.path.join(ROOT, 'web', f), to)
    imports = json.dumps({'imports': {k: './web/' + f for k, f in MODULES.items()}})
    scripts = '\n'.join(f'<script src="web/{f}"></script>' for f in PLAIN)
    return head(lambda f: 'web/' + f) + f'<script type="importmap">{imports}</script>\n</head>\n<body>\n<div id="fit"></div>\n{scripts}\n<script type="module" src="web/fit/app.js"></script>\n</body>\n</html>\n'


if __name__ == '__main__':
    if len(sys.argv) != 2:
        raise SystemExit(__doc__)
    out = sys.argv[1]
    os.makedirs(os.path.join(out, 'site'), exist_ok=True)
    for name, page in (('HandMatch.html', one_file()), (os.path.join('site', 'index.html'), site(os.path.join(out, 'site')))):
        open(os.path.join(out, name), 'w', encoding='utf-8', newline='\n').write(page)
        print(name, f'{len(page.encode()) / 1e6:.2f} MB')
