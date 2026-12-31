"""Hand Match Dev's scan of two rounds, and the third it asks for only when they do not agree: whole scans through the app's own page, on simulated hands.

    python tools/test_rounds.py

Headless and offline, needs no scan (under a minute). The pictures come from tools/sim_hand.js, the app's side (its message handler) is played here:
what is checked is the message that Swift gets ('more': why a third round is asked for, or empty) and that the values come from the rounds that agree.
The rule itself, case by case: tools/test_warnings.py. What the app does with the message (ScanModel.adding, ResultView) is Swift and not checked here.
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
MEASURE = '''async rounds => { const t = window.__taken, frames = t.frames.filter(f => rounds.includes(f.round)); window.sent.length = 0; window.__error = null;
  await window.runFrames({palmUp: true, lifts: rounds.length > 2 ? [{after: 1}, {after: 2, asked: true}] : [], image: {w: 1920, h: 1440}, depth: {w: 256, h: 192}, frames}, async n => t.files[n]);
  const m = window.sent.find(m => m.type === 'result'), s = window.__result && window.__result.summary;
  return {more: m ? m.more : null, hand: !!(m && m.hand), length: s && s.hand_length && s.hand_length.median, rounds: s && s.hand_length && s.hand_length.rounds, warn: m && m.warn, error: window.__error}; }'''


def main():
    from playwright.sync_api import sync_playwright
    port, fails, html = serve(), [], open_engine()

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
        pg.goto(f'http://127.0.0.1:{port}/ios/HandMeasure/Engine/engine.html')
        pg.add_script_tag(url=f'http://127.0.0.1:{port}/tools/sim_hand.js')
        for n, size, frames in ((1, 1, FRAMES), (2, 1, FRAMES), (3, 1.05, FRAMES), (4, 1, 3)):       # 3: another length, as a wrong wrist line gives; 4: broken off
            pg.evaluate(ROUND, [n, size, frames])
        text = lambda r: f'length by round, against the first: {[round(x - r["rounds"][0], 1) for x in r["rounds"] or []]}, asks: {r["more"] or "no"}' if r['rounds'] else str(r)
        one = pg.evaluate(MEASURE, [1])
        check('ended after one round: a result, no question', one['more'] == '' and one['hand'], f'asks: {one["more"] or "no"}, error: {one["error"]}')
        two = pg.evaluate(MEASURE, [1, 2])
        check('two rounds that agree: a result, no question', two['more'] == '' and two['hand'], text(two))
        odd = pg.evaluate(MEASURE, [1, 3])
        check('two rounds that differ: a third is asked for, and why', 'ความยาวมือได้ต่างกัน' in (odd['more'] or ''), text(odd))
        third = pg.evaluate(MEASURE, [1, 2, 3])
        check('with the third: no question', third['more'] == '' and third['hand'], text(third))
        check('and the length is that of the two that agree', abs(third['length'] - two['length']) < 0.05 and not any('แต่ละรอบ' in w for w in third['warn']), f'{third["length"] - two["length"]:+.2f} mm')
        cut = pg.evaluate(MEASURE, [1, 4])
        check('the second round broken off: another is asked for', 'รอบหนึ่ง' in (cut['more'] or ''), f'asks: {cut["more"] or "no"}')
        check('no error on the page', not errors, errors)
        b.close()
    print('all passed' if not fails else f'{len(fails)} failed')
    sys.exit(1 if fails else 0)


if __name__ == '__main__':
    sys.stdout.reconfigure(encoding='utf-8')
    main()
