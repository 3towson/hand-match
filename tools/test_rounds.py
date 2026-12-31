"""A scan of Hand Match Dev, three rounds with the hand left where it is: whole scans through the app's own page, on simulated hands.

    python tools/test_rounds.py

Headless and offline, needs no scan (under a minute). The pictures come from tools/sim_hand.js, the app's side (its message handler, the values of the
person's other scans) is played here. Checked: three rounds give their mean without a warning, a round with another length is left out, and a length unlike
the person's one earlier scan is said, but only when the hand was not lifted ("lifting": false in manifest.json). How the app takes the rounds (ScanModel) is Swift and not checked here.
"""
import os, sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from test_engine import SEEDED, open_engine, serve  # noqa: E402

APP = '''window.sent = []; window.webkit = {messageHandlers: {hm: {postMessage: m => window.sent.push(m)}}};'''
FRAMES = 6                                  # a round; fewer and the engine leaves the round out
# one round of the hand, its size times `size`: pictures and depth kept in memory as the app saves them
ROUND = '''async ([round, size, frames]) => { const all = window.__taken ||= {frames: [], files: {}}, base = {crease2: 0, curl: 3, dscale: 0}, c = SIM.cases(1, base, 0)[0];
  const h = SIM.build({...c, s: c.s * size, crease: 0.25}), R = SIM.rng(c.seed + round);
  for (let k = 0; k < frames; k++) {
    const f = SIM.render(h, SIM.camera(R), R), n = `${round}-${k}`, cv = document.createElement('canvas'); cv.width = f.W; cv.height = f.H; cv.getContext('2d').putImageData(new ImageData(f.img, f.W, f.H), 0, 0);
    all.files[n + '.jpg'] = await new Promise(r => cv.toBlob(r, 'image/jpeg', 0.92)); all.files[n + '.bin'] = new Blob([Float32Array.from(f.depth.data, x => x / 1000)]);
    all.frames.push({jpg: n + '.jpg', depth: n + '.bin', K: f.K, lm: f.lm, look: [0, -1, 0], round}); } }'''
MEASURE = '''async ([rounds, lifting]) => { const t = window.__taken, frames = t.frames.filter(f => rounds.includes(f.round)); window.sent.length = 0; window.__error = null;
  await window.runFrames({palmUp: true, lifting, lifts: [], image: {w: 1920, h: 1440}, depth: {w: 256, h: 192}, frames}, async n => t.files[n]);
  const m = window.sent.find(m => m.type === 'result'), s = window.__result && window.__result.summary;
  return {hand: !!(m && m.hand), length: s && s.hand_length && s.hand_length.median, width: s && s.hand_width && s.hand_width.median, rounds: s && s.hand_length && s.hand_length.rounds, warn: m && m.warn, error: window.__error}; }'''


def main():
    import json
    from playwright.sync_api import sync_playwright
    port, fails, html, history = serve(), [], open_engine(), []

    def check(what, ok, got):
        print(('ok    ' if ok else 'WRONG ') + what + f'   {got}')
        fails.extend([] if ok else [what])

    with sync_playwright() as p:
        exe = os.environ.get('CHROME')
        b = p.chromium.launch(executable_path=exe) if exe else p.chromium.launch()
        pg, errors = b.new_page(), []
        pg.set_default_timeout(180000)
        pg.on('pageerror', lambda e: errors.append(str(e)[:200]))
        pg.add_init_script(APP + SEEDED)
        pg.route('**/engine.html', lambda r: r.fulfill(body=html, content_type='text/html; charset=utf-8'))
        pg.route('**/history.json', lambda r: r.fulfill(body=json.dumps(history), content_type='application/json'))
        pg.goto(f'http://127.0.0.1:{port}/ios/HandMeasure/Engine/engine.html')
        pg.add_script_tag(url=f'http://127.0.0.1:{port}/tools/sim_hand.js')
        for n, size in ((1, 1), (2, 1), (3, 1), (4, 1.05)):       # 4: another length, as a wrong wrist line gives
            pg.evaluate(ROUND, [n, size, FRAMES])
        text = lambda r: f'length by round, against the first: {[round(x - r["rounds"][0], 1) for x in r["rounds"] or []]}, warnings: {r["warn"]}' if r['rounds'] else str(r)
        good = pg.evaluate(MEASURE, [[1, 2, 3], False])
        check('three rounds: a result from all three, no warning', good['hand'] and len(good['rounds']) == 3 and good['warn'] == [], text(good))
        odd = pg.evaluate(MEASURE, [[1, 2, 4], False])
        check('one round with another length: left out, and said', abs(odd['length'] - good['length']) < 0.5 and any('แต่ละรอบ' in w for w in odd['warn']), f'{odd["length"] - good["length"]:+.2f} mm, {odd["warn"]}')
        history.append({'hand_length': good['length'] + 12, 'hand_width': good['width']})
        unlike = pg.evaluate(MEASURE, [[1, 2, 3], False])
        check('12 mm off the one scan before: said', len(unlike['warn']) == 1 and 'ต่างจากสแกนก่อน' in unlike['warn'][0], unlike['warn'])
        lifted = pg.evaluate(MEASURE, [[1, 2, 3], None])
        check('the same with the hand lifted between the rounds (Hand Match, older scans): as before', lifted['warn'] == [] and abs(lifted['length'] - unlike['length']) < 0.5, f'{lifted["length"] - unlike["length"]:+.2f} mm, {lifted["warn"]}')
        check('no error on the page', not errors, errors)
        b.close()
    print('all passed' if not fails else f'{len(fails)} failed')
    sys.exit(1 if fails else 0)


if __name__ == '__main__':
    sys.stdout.reconfigure(encoding='utf-8')
    main()
