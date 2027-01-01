"""Build ios/Shared/engine.html, the app's calculation page, as one self-contained file.

    python tools/make_engine.py

Run it after every change to a file in web/ or mat/. It puts together, without changing them:
  web/site/style.css       the page style (the same as the web page's)
  index.html          only its result section, <section id="out"> ... </section>
  web/vendor/js-aruco2/cv.js, aruco.js   ArUco marker reader (js-aruco2 2.0.0 from npm, MIT, unchanged)
  web/measure/measure.js      the measuring code shared with the web page
  mat/hm-mat-a4.json  the printed mat's layout, as the constant MAT
  web/measure/mat.js          finds the mat in a frame: table plane and camera position
  web/measure/card.js         finds a card pressed on the palm: plane and scale without LiDAR
  web/measure/handscan.js     palm, wrist and skin of the scanned hand, for the 3D hand
  web/measure/paper.js        finds a sheet of A4 under the hand: the same for an iPhone without LiDAR
  web/measure/side.js         finger thickness from a side recording
  web/measure/lean.js         finger thickness from the phone leaning over the flat hand
  web/measure/engine_main.js  reads a scan saved by the app and posts the result to Swift
The app loads this single file from its bundle (ResultView.swift), so the files are copied in, not linked.
From hand3d.html it builds the app's page of the 3D hand, ios/HandMatchDev/hand3d.html, in the same way, and from
web/fit/ the page of the app Hand Match, ios/HandMatch/fit.html (make_prototype.py).
It also copies index.html's result section into webcam.html, so the two pages show results the same way, and VERSION
of web/measure/measure.js into ios/project.yml, so the app shows the same number.
"""
import json, os, re

from make_prototype import app_page

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DST = os.path.join(ROOT, 'ios', 'Shared', 'engine.html')


def read(*parts):
    return open(os.path.join(ROOT, *parts), encoding='utf-8').read().replace('\r\n', '\n')


def result_section(html):
    """<section id="out"> ... its matching </section>, from the web page."""
    start = html.index('<section id="out">')
    depth, i = 0, start
    while True:
        a, b = html.find('<section', i), html.find('</section>', i)
        if b < 0:
            raise SystemExit('index.html: <section id="out"> is not closed')
        if 0 <= a < b:
            depth, i = depth + 1, a + len('<section')
        else:
            depth, i = depth - 1, b + len('</section>')
            if depth == 0:
                return html[start:i]


css, out_html = read('web', 'site', 'style.css'), result_section(read('index.html'))
js, main = read('web', 'measure', 'measure.js'), read('web', 'measure', 'engine_main.js')
aruco = read('web', 'vendor', 'js-aruco2', 'cv.js').rstrip() + '\n' + read('web', 'vendor', 'js-aruco2', 'aruco.js').rstrip()
mat = 'const MAT = ' + json.dumps(json.loads(read('mat', 'hm-mat-a4.json')), separators=(',', ':')) + ';\n'
mat += '\n\n'.join(read('web', 'measure', f + '.js').rstrip() for f in ('mat', 'card', 'handscan', 'paper', 'side', 'lean'))
page = f'''<!DOCTYPE html>
<html lang="th">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>ผลวัดมือ</title>
<!-- Built by tools/make_engine.py from web/ and index.html. Do not edit by hand. -->
<style>
{css.rstrip()}
</style>
</head>
<body>
<main class="wrap">
<section class="step"><div class="bar" aria-hidden="true"><i id="prog"></i></div><div id="status" role="status">กำลังเตรียม…</div></section>
{out_html}
</main>
<script>
{aruco}
</script>
<script>
{{
{js.rstrip()}

{mat.rstrip()}

{main.rstrip()}
}}
</script>
</body>
</html>
'''
open(DST, 'w', encoding='utf-8', newline='\n').write(page)
print('engine', len(page), '->', os.path.relpath(DST, ROOT))

# the version the app shows (Info.plist) is the one of the measuring code
version = re.search(r"^const VERSION = '([\d.]+)';$", js, re.M).group(1)
yml = os.path.join(ROOT, 'ios', 'project.yml')
text = open(yml, encoding='utf-8', newline='').read()
new, n = re.subn(r'(CFBundleShortVersionString: ")[^"]*"', lambda m: m.group(1) + version + '"', text)
if n != 2:                                         # the two apps, Hand Match and Hand Match Dev, always have the same number
    raise SystemExit('ios/project.yml: CFBundleShortVersionString not found twice')
if new != text:
    open(yml, 'w', encoding='utf-8', newline='').write(new)
print('version', version)

# the 3D hand (hand3d.html) for the app: one file, with the values of the scan that is open. The app serves three.js and
# OrbitControls next to it from its bundle (ios/project.yml takes them from web/vendor/three), so it works offline.
# Web fonts, navigation helpers and their stylesheet aren't bundled in the app.
hand = re.sub(r'<!-- web-only -->.*?<!-- /web-only -->\n?', '', read('hand3d.html'), flags=re.S)
for a, b in (
        ('<link rel="stylesheet" href="web/site/style.css">', '<style>\n' + css.rstrip() + '\n</style>'),
        ('./web/vendor/three/three.module.min.js', './three.module.min.js'),
        ('./web/vendor/three/OrbitControls.js', './OrbitControls.js'),
        ('<body>', '<!-- Built by tools/make_engine.py from hand3d.html and web/. Do not edit by hand. -->\n<body data-app>'),
        ('<script src="web/measure/measure.js"></script>', '<script>\n' + js.rstrip() + '\n</script>'),
        ('<script src="web/hand3d/hand-skin.js"></script>', '<script>\n' + read('web', 'hand3d', 'hand-skin.js').rstrip() + '\n</script>'),
        ('<script src="web/hand3d/hand3d.js"></script>', '<script>\n' + read('web', 'hand3d', 'hand3d.js').rstrip() + '\n</script>'),
        ('<script src="web/fit/grip.js"></script>', '<script>\n' + read('web', 'fit', 'grip.js').rstrip() + '\n</script>'),
        ('<script src="web/fit/skin.js"></script>', '<script>\n' + read('web', 'fit', 'skin.js').rstrip() + '\n</script>'),
        ('<script type="module" src="web/hand3d/hand3d_page.js"></script>', '<script type="module">\n' + read('web', 'hand3d', 'hand3d_page.js').rstrip() + '\n</script>')):
    if hand.count(a) != 1:
        raise SystemExit(f'hand3d.html: {a[:60]} not found once')
    hand = hand.replace(a, b)
if 'src="web/' in hand or 'href="web/' in hand or 'https://cdn' in hand:
    raise SystemExit('hand3d.html loads something the app does not have')
open(os.path.join(ROOT, 'ios', 'HandMatchDev', 'hand3d.html'), 'w', encoding='utf-8', newline='\n').write(hand)
print('3D hand', len(hand))

# the page of the other app, Hand Match (ios/HandMatch): the try-on of web/fit/
fit = app_page()
open(os.path.join(ROOT, 'ios', 'HandMatch', 'fit.html'), 'w', encoding='utf-8', newline='\n').write(fit)
print('try-on', len(fit))

cam = read('webcam.html')
# engine_main.js runs on webcam.html too, so every web/ file built into the engine has to be loaded there (2026-12-23:
# side.js was not, and every measurement of that page stopped with "applySide is not defined")
for name in ('measure', 'mat', 'card', 'handscan', 'paper', 'side', 'engine_main'):
    if f'src="web/measure/{name}.js"' not in cam:
        raise SystemExit(f'webcam.html does not load web/measure/{name}.js')
old = result_section(cam)
if old != out_html:
    open(os.path.join(ROOT, 'webcam.html'), 'w', encoding='utf-8', newline='\n').write(cam.replace(old, out_html))
    print('webcam.html: result section copied from index.html')
