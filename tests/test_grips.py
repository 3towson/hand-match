"""The try-on (web/fit/): the solved grips in numbers and the pages as a person walks through them. Made-up hands only, headless, offline.

    python tests/test_grips.py                 everything (its parts run at the same time, about a minute)
    python tests/test_grips.py --only solver   one part: solver, desktop, phone, handover or app

solver    three hands x four mice x three grips: nothing goes into the mouse or the table, every fingertip touches, the palm lies on the mouse
          in palm and claw grip and hangs free in fingertip grip, the bones are those of hand3d.js, the mice have their makers' sizes
desktop   sample hand, mouse, all three grips seen from the same side, a finger pressing, two mice and three grips next to each other
phone     the same on a small touch screen: grips and picture stay in view, nothing wider than the screen
handover  sizes typed or scanned on the measuring page, a file, and the 3D hand's page arrive in the try-on
app       ios/HandMatch/fit.html (run make_engine.py first) with the iPhone's side played by this script: scan, stored hand, forgetting it, a phone
          without LiDAR (on a sheet of A4, or that cannot scan at all), and workers that are refused or never answer
"""
import functools, http.server, json, os, subprocess, sys, tempfile, threading
from playwright.sync_api import sync_playwright
from test_engine import ROOT, serve

http.server.ThreadingHTTPServer.request_queue_size = 64      # five by default: with several browsers at once Windows refuses the next one
CHROME = ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-unsafe-swiftshader']

SOLVER = r"""async () => {
  for (const f of ['web/hand3d/hand3d.js', 'web/fit/judge.js']) await new Promise(ok => { const s = document.createElement('script'); s.src = f; s.onload = ok; document.head.append(s); });
  const bad = [], worst = {}, note = (k, v) => { worst[k] = Math.max(worst[k] ?? -1e9, v); };
  const mice = MICE.map(m => { const shape = MouseShape.make(m), far = MouseShape.reader(shape.field()), g = shape.grid(...MouseShape.DRAWN), size = [2, 0, 1].map(c => { let a = 1e9, b = -1e9; for (let i = c; i < g.pos.length; i += 3) { a = Math.min(a, g.pos[i]); b = Math.max(b, g.pos[i]); } return b - a; });
    size.forEach((v, i) => { note('mouse size off', Math.abs(v - m.size[i])); if (Math.abs(v - m.size[i]) > 0.3) bad.push(`${m.short}: ${v} instead of ${m.size[i]}`); }); return [m, shape, far]; });
  for (const [l, w] of [[165, 76], [185, 85], [205, 96]]) {
    const hand = Hand3D.build(manualHand({hand_length: l, hand_width: w})), rig = Grip.rig(hand);
    for (const [m, shape, far] of mice) { const seen = {};
      for (const g of Object.keys(Grip.GRIPS)) {
        const t = performance.now(), s = Grip.solve(rig, shape, far, g), j = Judge.look(rig, shape, far, s); note('ms a grip', performance.now() - t);
        const at = Grip.place(rig, s.q), where = `${l} ${m.short} ${g}`, own = Hand3D.pose(hand, HandSkin.posture(s.q)), still = Grip.place(rig, HandSkin.still(s.q));
        for (const f of Grip.ALL) { let near = 1e9; for (const [k, x, y, z] of rig.fingers[f].pts) { const p = Grip.on(at.bones[f][k], x, y, z), d = far(...p); note('finger in the mouse', -d); note('finger in the table', -p[1]); if (d < -1.6) bad.push(`${where}: ${f} ${-d} mm in the mouse`); if (p[1] < -1.6) bad.push(`${where}: ${f} ${-p[1]} mm in the table`); if (k === 2) near = Math.min(near, d); }
          note('fingertip off the mouse', near); if (near > 1) bad.push(`${where}: ${f} floats ${near} mm`);
          own.bones[f].forEach((b, k) => { for (let i = 0; i < 3; i++) { const e = Math.abs(b.o[i] - still.bones[f][k].o[i]); note('bones off hand3d.js', e); if (e > 1e-6) bad.push(`${where}: ${f} bone ${k} elsewhere than in hand3d.js`); } }); }
        const palm = rig.palm.map(v => { const p = Grip.inWorld(at, v); return [far(...p), p[1]]; }), gap = Math.min(...palm.filter((_, i) => rig.palm[i][4] > 0.25).map(p => p[0])), low = Math.min(...palm.map(p => p[1]));
        note('palm in the mouse', -gap); if (gap < -4) bad.push(`${where}: palm ${-gap} mm in the mouse`); if (low < -2.5) bad.push(`${where}: palm ${-low} mm in the table`);
        if (g === 'fingertip' ? gap < 8 : gap > 2) bad.push(`${where}: palm ${gap} mm over the mouse`); if (low > (g === 'fingertip' ? 26 : 12)) bad.push(`${where}: wrist ${low} mm over the table`);
        seen[g] = {bend: s.q[Grip.AT.index + 2], high: Math.max(...['index', 'middle'].map(f => at.bones[f][1].o[1])), parts: Object.keys(j.parts).length, good: j.good}; if (seen[g].parts !== 6 || !(j.score > -1e9)) bad.push(`${where}: no judgement`);
        for (const f of Say.PARTS) { const s2 = Say.part(f, j.parts[f], g); if (!s2.label || !s2.note || /undefined|NaN/.test(JSON.stringify(s2))) bad.push(`${where}: ${f} says ${JSON.stringify(s2)}`); if (j.parts[f].state !== 'good' && !s2.tag) bad.push(`${where}: ${f} has no words for the picture`); }
      }
      // told apart by eye: a claw bends far more and stands higher than a palm grip, a fingertip grip lies between
      if (!(seen.claw.bend > seen.palm.bend + 25 && seen.claw.bend > seen.fingertip.bend + 15 && seen.claw.high > seen.palm.high + 8)) bad.push(`${l} ${m.short}: grips look alike ${JSON.stringify(seen)}`);
    }
  }
  return {bad, worst};
}"""


class Walk:
    """one browser window on the try-on, with its mistakes collected"""

    def __init__(self, pw, size, touch=False, at=''):
        self.base = f'http://127.0.0.1:{serve()}'
        self.browser = pw.chromium.launch(args=CHROME)
        self.page = self.browser.new_context(viewport=size, has_touch=touch, is_mobile=touch).new_page()
        self.page.set_default_timeout(30000)
        self.page.route('https://**', lambda r: r.abort())
        self.errors = []
        self.page.on('pageerror', lambda e: self.errors.append(str(e)))
        self.page.on('console', lambda m: self.errors.append(m.text) if m.type == 'error' and 'ERR_FAILED' not in m.text else None)
        self.page.goto(self.base + '/index.html' + at)
        self.fit = self.page.locator('#fit')

    def ready(self, what):
        self.page.wait_for_function("""k => { const f = window.__fit, c = document.getElementById('fit').shadowRoot.querySelector('canvas');
          return f && f.stage && c.dataset.ready === k && !f.stage.fly && !f.stage.looks.some(l => l.motion); }""", arg=what)

    def click(self, selector, n=0):
        self.fit.locator(selector).nth(n).click()

    def side(self):
        """where one looks from, and where the thumb is on the screen"""
        return self.page.evaluate("""() => { const s = window.__fit.stage, p = s.project(0, window.__fit.looks.a.anchors[0].at); return [...s.aim.toArray().map(v => +v.toFixed(4)), Math.round(p.x), Math.round(p.y)]; }""")

    def text(self, selector):
        return self.fit.locator(selector).first.inner_text()

    def done(self, words):
        assert not self.errors, self.errors
        self.browser.close()
        print('ok:', words)


def solver(pw):
    w = Walk(pw, {'width': 900, 'height': 700}, at='#measure')
    r = w.page.evaluate(SOLVER)
    print('   worst of 36 grips:', json.dumps({k: round(v, 2) for k, v in r['worst'].items()}))
    assert not r['bad'], '\n'.join(r['bad'][:20])
    w.done('36 grips touch where they should, no part goes through mouse or table, the three grips differ')


def desktop(pw):
    w = Walk(pw, {'width': 1366, 'height': 800})
    w.ready('hand')
    w.click('[data-act=sample][data-v=l]')
    w.page.wait_for_function('window.__fit.rig && Math.abs(window.__fit.rig.length - 205) < 0.1')
    w.click('[data-act=sample][data-v=m]')
    w.page.wait_for_function('window.__fit.rig && Math.abs(window.__fit.rig.length - 185) < 0.1')
    w.click('.foot .main')
    w.ready('mouse')
    w.click('[data-act=mouse][data-v="1"]')
    w.click('.foot .main')
    w.ready('palm:1')
    before = w.side()
    box = w.fit.locator('canvas').bounding_box()
    x, y = box['x'] + box['width'] * .75, box['y'] + box['height'] * .62
    w.page.mouse.move(x, y); w.page.mouse.down(); w.page.mouse.move(x - 160, y - 20, steps=6); w.page.mouse.up()
    w.page.wait_for_timeout(1300)                            # the picture coasts to a stop
    turned = w.side()
    assert turned[:3] != before[:3], 'dragging does not turn the picture'
    seen = {'palm': turned}
    for g in ('claw', 'fingertip', 'palm'):
        w.click(f'.grip[data-v={g}]'); w.ready(f'{g}:1')
        now = w.side()
        assert now[:3] == turned[:3], 'the side one looks from changes with the grip'
        seen[g] = now
    assert len({tuple(v[3:]) for v in seen.values()}) == 3 and seen['palm'] == turned, seen
    sizes = w.page.evaluate("() => { const r = window.__fit.rig; return [r.length, r.width, ...r.fingers.middle.len]; }")
    w.click('.part[data-v=thumb]')
    assert w.fit.locator('[data-act=press]').count() == 2
    w.click('[data-act=press][data-v=front]'); w.page.wait_for_timeout(900)
    assert w.fit.locator('.answer').is_visible()
    w.click('.part[data-v=index]'); w.click('[data-act=press][data-v=left]'); w.page.wait_for_timeout(900)
    assert w.page.evaluate('window.__fit.looks.a.press.uPress.value.x') > 0.5, 'the click button does not go down'
    w.click('[data-act=reset]')
    w.page.wait_for_function('window.__fit.results.size === 4')
    w.click('[data-act=compare]'); w.page.wait_for_function('window.__fit.stage.looks.length === 2 && window.__fit.stage.looks[1].r')
    assert w.fit.locator('.versus tbody tr').count() == 7
    w.click('[data-act=against][data-v="3"]'); w.page.wait_for_function('window.__fit.looks.b.m === 3')
    w.click('.foot [data-act=take]'); w.ready('palm:3')
    assert 'Mini' in w.text('.mini')
    assert sizes == w.page.evaluate("() => { const r = window.__fit.rig; return [r.length, r.width, ...r.fingers.middle.len]; }"), 'the hand changed with the mouse'
    w.click('[data-act=three]'); w.page.wait_for_function('window.__fit.stage.looks.length === 3')
    w.page.wait_for_timeout(600)
    w.click('.grip[data-v=claw]'); w.ready('claw:3')
    w.click('[data-act=print][data-v="1"]')
    w.page.wait_for_function('window.__fit.looks.a.shell.geometry.attributes.touch.array.some(v => v < 1)')
    w.click('[data-act=print][data-v=""]')
    w.click('[data-act=which]'); w.click('[data-act=answer][data-v=touch]'); w.click('[data-act=answer][data-v=palm]'); w.ready('palm:3')
    w.click('[data-act=full]'); w.page.wait_for_timeout(300)
    assert w.fit.locator('canvas').bounding_box()['width'] >= 1360
    w.page.keyboard.press('Escape')
    w.page.reload(); w.ready('palm:3')
    w.done('desktop: hand, mouse, turning, three grips from one side, pressing, comparing, contact marks, reload')


def phone(pw):
    w = Walk(pw, {'width': 390, 'height': 844}, touch=True)
    fits = lambda: w.page.evaluate('document.documentElement.scrollWidth <= innerWidth')
    w.ready('hand'); assert fits()
    w.click('.foot .main'); w.ready('mouse'); assert fits()
    w.click('.foot .main'); w.ready('palm:0'); assert fits()
    for y in (0, 500):
        w.page.evaluate(f'scrollTo(0, {y})'); w.page.wait_for_timeout(150)
        for g in ('claw', 'fingertip', 'palm'):
            b = w.fit.locator(f'.grip[data-v={g}]').bounding_box(); c = w.fit.locator('canvas').bounding_box()
            assert 0 <= b['y'] and b['y'] + b['height'] <= 844 - 64 and c['y'] >= 0, 'grips or picture out of view while reading the result'
            w.click(f'.grip[data-v={g}]'); w.ready(f'{g}:0')
    for size in ((360, 640), (768, 1024), (844, 390)):
        w.page.set_viewport_size({'width': size[0], 'height': size[1]}); w.page.wait_for_timeout(400); assert fits(), size
    w.done('phone: every step fits, picture and grips stay in view while scrolling')


def handover(pw):
    w = Walk(pw, {'width': 1200, 'height': 800}, at='#manual')
    p = w.page
    p.fill('#mLen', '178'); p.fill('#mWid', '80'); p.click('#manualForm button')
    p.click('[data-try-mouse]')
    p.wait_for_function('window.__fit.rig && Math.abs(window.__fit.rig.length - 178) < 0.1')
    w.ready('mouse')
    values = p.evaluate("() => { const r = manualHand({hand_length: 171, hand_width: 79}); return JSON.stringify({summary: r.summary, shape: r.shape}); }")
    with tempfile.TemporaryDirectory() as d:
        for name, body in (('hand.json', values), ('other.json', '{"a": 1}')):
            f = os.path.join(d, name); open(f, 'w', encoding='utf-8').write(body)
            w.click('.steps [data-v=hand]')
            w.fit.locator('input[type=file]').set_input_files(f)
            if name == 'hand.json':
                p.wait_for_function('Math.abs(window.__fit.rig.length - 171) < 0.1')
            else:
                w.fit.locator('.warnline').wait_for()
    w.click('[data-act=forget]')
    p.wait_for_function('Math.abs(window.__fit.rig.length - 185) < 0.1')
    assert not p.evaluate("sessionStorage.getItem('fit-hand')")
    p.goto(w.base + '/hand3d.html?sample=1'); p.wait_for_function('window.__hand != null')
    p.fill('tr[data-key="middle_length"] input', '97'); p.press('tr[data-key="middle_length"] input', 'Tab')
    p.wait_for_function('Math.abs(window.__hand.hand.fingers.middle.len - 97) < 0.1')
    p.click('#tryMouse')
    p.wait_for_function('window.__fit && window.__fit.rig && Math.abs(window.__fit.rig.fingers.middle.long - 97) < 0.1')
    w.ready('mouse')
    w.done('typed sizes, a file and the 3D hand page reach the try-on; a wrong file is refused; the hand can be deleted')


class Phone(http.server.BaseHTTPRequestHandler):
    """what LocalSchemeHandler serves in the app; `hand` is the stored hand"""
    hand = None

    def do_GET(self):
        name = self.path.split('?')[0].split('#')[0]
        files = {'/fit.html': ('ios/HandMatch/fit.html', 'text/html; charset=utf-8'), '/three.module.min.js': ('web/vendor/three/three.module.min.js', 'text/javascript'), '/OrbitControls.js': ('web/vendor/three/OrbitControls.js', 'text/javascript')}
        body = open(os.path.join(ROOT, files[name][0]), 'rb').read() if name in files else Phone.hand if name == '/scan/hand.json' else None
        self.send_response(200 if body else 404)
        self.send_header('Content-Type', files[name][1] if name in files else 'application/json')
        self.end_headers()
        self.wfile.write(body or b'')

    def log_message(self, *a):
        pass


def app(pw):
    httpd = http.server.ThreadingHTTPServer(('127.0.0.1', 0), Phone)
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    base = f'http://127.0.0.1:{httpd.server_address[1]}/fit.html'
    browser = pw.chromium.launch(args=CHROME)
    played = "window.__asked = []; window.webkit = {messageHandlers: {fit: {postMessage: m => window.__asked.push(m)}}};"
    refused, silent = "window.Worker = class { constructor() { throw new Error('no workers here'); } };", "window.Worker = class { postMessage() {} terminate() {} };"

    def open_page(lidar=True, more='', ctx=None, paper=False):
        ctx = ctx or browser.new_context(viewport={'width': 393, 'height': 760}, has_touch=True, is_mobile=True)
        page = ctx.new_page()
        page.set_default_timeout(40000)
        page.wrong = []
        page.on('pageerror', lambda e: page.wrong.append(str(e)))
        page.on('request', lambda r: page.wrong.append('asks the internet: ' + r.url) if r.url.startswith('http') and '127.0.0.1' not in r.url else None)
        page.add_init_script(played + f"window.__fitApp = {{lidar: {str(lidar).lower()}, paper: {str(paper).lower()}, photos: {str(lidar or paper).lower()}, version: 'test'}};" + more)
        page.goto(base)
        return page
    at = lambda page, sel: page.locator('#fit ' + sel).first
    ready = lambda page, k: page.wait_for_function("k => { const s = document.getElementById('fit').shadowRoot; return s && s.querySelector('canvas').dataset.ready === k; }", arg=k)

    p = open_page()
    ready(p, 'hand')
    at(p, '.scan [data-act=scan]').click()
    assert p.evaluate('window.__asked') == [{'type': 'scan'}]
    made = p.evaluate("() => { const r = manualHand({hand_length: 192, hand_width: 88}); return JSON.stringify({version: 'test', source: 'scan', summary: r.summary, shape: r.shape, saved: Date.now(), fingers: true}); }")
    Phone.hand = made.encode()
    p.evaluate('window.__fitHand()')
    p.wait_for_function('window.__fit.rig && Math.abs(window.__fit.rig.length - 192) < 0.1'); ready(p, 'mouse')
    at(p, '.foot .main').click(); ready(p, 'palm:0')
    at(p, '.grip[data-v=claw]').click(); ready(p, 'claw:0')
    assert {'type': 'tap'} in p.evaluate('window.__asked')
    at(p, '[data-act=truth]').click(); at(p, 'dialog a[target]').click()
    assert p.evaluate("window.__asked.some(m => m.type === 'open' && m.url.startsWith('https://'))")
    assert 'hand_length' not in p.evaluate('JSON.stringify(localStorage)'), 'hand values left the place the app keeps them in'
    # next day: hand, mouse and grip are still there, and the hand page comes first
    Phone.hand = json.dumps({**json.loads(made), 'saved': 1e12}).encode()
    q = open_page(ctx=p.context)
    ready(q, 'hand')
    assert abs(q.evaluate('window.__fit.rig.length') - 192) < 0.1 and q.evaluate('window.__fit.state.grip') == 'claw'
    at(q, '[data-act=aside]').click(); q.wait_for_function('Math.abs(window.__fit.rig.length - 185) < 0.1')
    at(q, '[data-act=mine]').click(); q.wait_for_function('Math.abs(window.__fit.rig.length - 192) < 0.1')
    at(q, '[data-act=forget]').click(); q.wait_for_function('Math.abs(window.__fit.rig.length - 185) < 0.1')
    assert {'type': 'forget'} in q.evaluate('window.__asked') and at(q, '[data-act=mine]').count() == 0
    assert q.evaluate('document.documentElement.scrollWidth <= innerWidth')
    Phone.hand = None
    pages = [p, q, open_page(lidar=False), open_page(more=refused), open_page(more=silent), open_page(lidar=False, paper=True)]
    for page in pages[2:]:
        ready(page, 'hand')
    assert at(pages[2], '[data-act=scan]').count() == 0
    assert 'A4' in at(pages[5], '.scan').inner_text()
    at(pages[5], '.scan [data-act=scan]').click(); at(pages[5], '.scan [data-act=photos]').click()
    assert pages[5].evaluate('window.__asked') == [{'type': 'scan'}, {'type': 'photos'}]
    for page in pages[3:5]:
        at(page, '.foot button').click(); ready(page, 'mouse'); at(page, '.foot .main').click(); ready(page, 'palm:0')
    for page in pages:
        assert not page.wrong, page.wrong
    browser.close()
    print('ok: app: asks for a scan, takes the hand, remembers and forgets it, no LiDAR, a sheet of A4 instead, no workers, nothing from the internet')


PARTS = {'solver': solver, 'desktop': desktop, 'phone': phone, 'handover': handover, 'app': app}

if __name__ == '__main__':
    if '--only' in sys.argv:
        with sync_playwright() as pw:
            PARTS[sys.argv[sys.argv.index('--only') + 1]](pw)
    else:
        runs = [(n, subprocess.Popen([sys.executable, os.path.abspath(__file__), '--only', n], stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, encoding='utf-8')) for n in PARTS]
        failed = 0
        for n, r in runs:
            out, _ = r.communicate(); failed += r.returncode != 0
            print(out.rstrip() if r.returncode == 0 else f'FAILED {n}\n{out[-2500:]}')
        sys.exit(1 if failed else 0)
