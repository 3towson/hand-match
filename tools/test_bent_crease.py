"""The wrist crease that is too faint or too bent for the straight strip (bentCrease, outlineCrease, combineRounds in web/measure.js), on made-up
wrists, headless, offline.

    python tools/test_bent_crease.py

A made-up wrist has a crease that runs 4 mm lower on the thumb's side, the skin's unevenness, and an outline that widens where the first hand's does. The
crease must be found; whatever else is dark there (the edge of the ball of the thumb, a second fold) must not be taken for it, and one round alone
must not decide. How often real scans are helped or misled is not checked here: that was counted on 104 scans (CLAUDE.md, version 25).
Exit code 1 on a failure.
"""
import os, sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from test_engine import SEEDED, serve  # noqa: E402

# lines: [[mm from the fingertip in the middle of the wrist, how dark], ...]; at: where the outline says the crease is
WRIST = '''() => { window.wrist = ({lines, at = 180, cover = null, seen = null, n = 12}) => Array.from({length: n}, () => {
  const L = Array.from({length: 209}, (_, i) => at + 40 - i / 4), rough = () => (Math.random() - 0.5) * 0.004;
  const wide = WIDE.map(q => L.map(x => rough() + lines.reduce((s, [l, d]) => s + d * Math.exp(-(((x - l - (q > 0 ? 4 * (q / 16) ** 2 : 0)) / 0.8) ** 2)), 0)));
  const sides = []; for (let l = at - 36; l <= at + 40; l += 2) {
    const both = 54 * (1 + Math.max(0, at + 1.6 - l) / 44), one = 27 * (1 + Math.max(0, at - 0.8 - l) / 38); sides.push([l, one, both - one]); }
  return {tilt: 0, gap: 40, m: {hand_length: at - 6, hand_width: 85, _hl_crease: seen, _crease_cands: seen ? [{L: seen, rel: 1}] : [], _cover: cover,
    _crease_profile: L.map(x => [x, rough() / 4]), _crease_wide: wide, _crease_sides: sides}}; }); }'''
ONE = 'o => bentCrease(wrist(o).map(r => r.m))'
SCAN = '''rounds => { const c = combineRounds(rounds.map(o => summarize(wrist(o), true))); return {flat: c.hand_length ? c._hl_flat : null, used: c.hand_length ? c.hand_length.used : 0, bent: !!c._crease.bent, warn: warnings(c, [], null, []).filter(t => /รอยพับข้อมือจาง/.test(t)).length}; }'''


def main():
    from playwright.sync_api import sync_playwright
    port, fails = serve(), []

    def check(ok, what, got=''):
        print(('ok   ' if ok else 'FAIL ') + what + ('' if ok else f'  got {got}'))
        if not ok:
            fails.append(what)

    with sync_playwright() as p:
        exe = os.environ.get('CHROME')
        b = p.chromium.launch(executable_path=exe) if exe else p.chromium.launch()
        pg = b.new_page()
        pg.add_init_script(SEEDED)
        pg.route('**/cdn.jsdelivr.net/**', lambda r: r.abort())
        pg.goto(f'http://127.0.0.1:{port}/index.html')
        pg.wait_for_function('() => typeof bentCrease === "function"')
        pg.evaluate(WRIST)
        one, scan = (lambda **o: pg.evaluate(ONE, o)), (lambda *r: pg.evaluate(SCAN, list(r)))
        near = lambda x, to=180: x is not None and abs(x - to) <= 0.75

        got = one(lines=[[180, 0.016]])
        check(near(got), 'a faint, bent crease is found', got)
        got = one(lines=[[180, 0.016], [169, 0.010], [188, 0.010]])
        check(near(got), 'also with fainter lines on both sides of it', got)
        for what, o in (('nothing but the edge of the ball of the thumb, 11 mm nearer the fingers', {'lines': [[169, 0.02]]}),
                        ('nothing but a second fold, 8 mm up the arm', {'lines': [[188, 0.02]]}),
                        ('two lines as dark as each other', {'lines': [[180, 0.016], [188, 0.016]]}),
                        ('too faint', {'lines': [[180, 0.006]]}), ('a bare wrist without a line', {'lines': []}),
                        ('a sleeve on the wrist', {'lines': [[180, 0.016]], 'cover': 12}), ('four frames', {'lines': [[180, 0.016]], 'n': 4})):
            got = one(**o)
            check(got is None, 'no answer: ' + what, got)

        faint, off, clear = {'lines': [[180, 0.016]]}, {'lines': [[177, 0.016]]}, {'lines': [], 'seen': 180.4}
        got = scan(faint, faint, faint)
        check(near(got['flat']) and got['used'] == 3 and got['bent'] and got['warn'] == 1, 'three rounds agree: a hand length, and a word about it', got)
        got = scan(faint, {'lines': []}, clear)
        check(near(got['flat'], 180.2) and got['used'] == 2, 'one bent, one clear, one without: the two count', got)
        got = scan(faint, {'lines': []}, {'lines': []})
        check(got['flat'] is None, 'only one round offers it: no hand length', got)
        got = scan(faint, off)
        check(got['flat'] is None, 'two rounds 3 mm apart: no hand length', got)
        got = scan(off, clear, clear)
        check(near(got['flat'], 180.4) and got['used'] == 2 and not got['bent'], 'a bent one away from the clear rounds is left out', got)
        got = scan(clear, clear, clear)
        check(near(got['flat'], 180.4) and not got['bent'] and not got['warn'], 'clear creases: as before', got)
        b.close()
    print('all passed' if not fails else f'{len(fails)} failed')
    return 1 if fails else 0


if __name__ == '__main__':
    sys.stdout.reconfigure(encoding='utf-8')
    sys.exit(main())
