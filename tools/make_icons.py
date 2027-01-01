"""The home-screen icons of the two iPhone apps, from the logo of the web page: violet for Hand Match, dark with a DEV band for Hand Match Dev.

    python tools/make_icons.py

writes the 1024 px picture and the lists Xcode wants into ios/HandMatch/Assets.xcassets and ios/HandMatchDev/Assets.xcassets.
"""
import io, json, os
from PIL import Image
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
HAND = 'M10 19V8a3 3 0 016 0v9h1V4a3 3 0 016 0v13h1V7a3 3 0 016 0v12h1v-7a3 3 0 016 0v13a15 15 0 01-15 15Q13 40 8 32L2 21q-2-4 2-5 2-.7 4 2l2 3Z'      # the logo in web/fit/app.js


def drawing(light, dark, tick, dev):
    band = '<rect y="820" width="1024" height="204" fill="#f59324"/><text x="512" y="968" text-anchor="middle" font-family="Arial" font-weight="900" font-size="150" letter-spacing="26" fill="#1c1730">DEV</text>' if dev else ''
    place = 'translate(232 96) scale(14.2)' if dev else 'translate(186 158) scale(16.6)'
    return f'''<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024"><defs><linearGradient id="g" x1="0" y1="0" x2=".6" y2="1"><stop stop-color="{light}"/><stop offset="1" stop-color="{dark}"/></linearGradient></defs>
<rect width="1024" height="1024" fill="url(#g)"/><g transform="{place}"><g transform="rotate(-12 20 21)"><path fill="#fff" d="{HAND}"/><path d="m15 27 5 5 10-10" stroke="{tick}" stroke-width="3.6" fill="none" stroke-linejoin="round" stroke-linecap="round"/></g></g>{band}</svg>'''


with sync_playwright() as pw:
    browser = pw.chromium.launch()
    page = browser.new_page(viewport={'width': 1024, 'height': 1024})
    for folder, args in (('HandMatch', ('#9a78ff', '#5a34dc', '#6a45ea', False)), ('HandMatchDev', ('#4a4560', '#1c1730', '#2e2947', True))):
        page.set_content(f'<body style="margin:0">{drawing(*args)}</body>')
        assets = os.path.join(ROOT, 'ios', folder, 'Assets.xcassets')
        icon = os.path.join(assets, 'AppIcon.appiconset')
        os.makedirs(icon, exist_ok=True)
        Image.open(io.BytesIO(page.screenshot())).convert('RGB').save(os.path.join(icon, 'icon.png'), optimize=True)      # no transparency: iOS wants none
        about = {'info': {'author': 'xcode', 'version': 1}}
        for path, more in ((assets, {}), (icon, {'images': [{'filename': 'icon.png', 'idiom': 'universal', 'platform': 'ios', 'size': '1024x1024'}]})):
            open(os.path.join(path, 'Contents.json'), 'w', encoding='utf-8', newline='\n').write(json.dumps({**more, **about}, indent=2) + '\n')
        print(folder, os.path.getsize(os.path.join(icon, 'icon.png')) // 1024, 'kB')
    browser.close()
