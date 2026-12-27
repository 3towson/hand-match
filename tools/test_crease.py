"""Check which line across the wrist counts as the crease that the hand length starts at, in a headless browser.

    python tools/test_crease.py

Made-up frames with dark lines at known distances from the fingertip go through summarize and combineRounds
(web/measure.js), as candidates of single frames and as profiles too faint for one frame (averagedCrease): two folds of
a bent wrist must give the one nearer the palm, a line of the palm must not win, and a scan whose crease shows in only
one placement of three must give no hand length. No scan, no internet, a few seconds. Exit code 1 on a failure.
"""
import os, sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from test_engine import SEEDED, serve  # noqa: E402

# lines: [mm from the fingertip, share of the darkest line, share of the 12 frames that see it]; faint: only in the profiles
JS = '''([lines, faint, more]) => {
  const N = 12, wob = () => (Math.random() - 0.5) * 0.6, bump = (x, w) => Math.exp(-x * x / (2 * w * w));
  const make = (lines, faint) => Array.from({length: N}, (_, k) => {
    const seen = lines.filter(l => (k + 0.5) / N < l[2]).map(([L, rel]) => ({L: L + wob(), rel})), at = wob();
    const profile = Array.from({length: 200}, (_, i) => { const L = 155 + i * 0.25; return [L, lines.reduce((t, l) => t + 0.02 * l[1] * bump(L - l[0] - at, 1), 0) + (Math.random() - 0.5) * 0.004]; });
    const top = [...seen].sort((a, b) => b.rel - a.rel)[0];
    return {tilt: 2, m: {hand_length: 170, hand_width: 80, _crease_profile: profile, ...(faint || !top ? {} : {_hl_crease: top.L, _crease_cands: seen})}};
  });
  // more: the lines of the other rounds, which are asked together whether the wrist folds twice (as web/engine_main.js does)
  const frames = make(lines, faint);
  return more ? summarize(frames, true, foldsTwice([...frames, ...more.flatMap(l => make(l, false))])) : summarize(frames, true);
}'''


def main():
    from playwright.sync_api import sync_playwright
    port, fails = serve(), []

    def check(ok, what):
        print(('ok   ' if ok else 'FAIL ') + what)
        if not ok:
            fails.append(what)

    with sync_playwright() as p:
        exe = os.environ.get('CHROME')
        b = p.chromium.launch(executable_path=exe) if exe else p.chromium.launch()
        pg = b.new_page()
        errors = []
        pg.on('pageerror', lambda e: errors.append(str(e)[:300]))
        pg.add_init_script(SEEDED)
        pg.route('**/cdn.jsdelivr.net/**', lambda r: r.abort())      # MediaPipe: not needed here
        pg.goto(f'http://127.0.0.1:{port}/index.html')
        pg.wait_for_function('() => typeof summarize === "function"')

        cases = [
            ('one crease', [[180, 1, 1]], 180),
            ('two folds, the first 0.65 as dark', [[180, 0.65, 1], [184.5, 1, 1]], 180),
            ('fine wrinkles 5.5 mm nearer the palm, 0.45 as dark', [[174.5, 0.45, 1], [180, 1, 1]], 180),
            ('two folds, the first as dark', [[180, 1, 1], [185, 0.95, 1]], 180),
            ('a palm line 11 mm nearer the fingers, 0.7 as dark', [[169, 0.7, 1], [180, 1, 1]], 180),
            ('two folds and that palm line', [[169, 0.7, 1], [180, 0.65, 1], [184.5, 1, 1]], 180),
            ('a faint second line farther up the arm', [[180, 1, 1], [186, 0.2, 1]], 180),
        ]
        for name, lines, want in cases:
            for faint in (False, True)[:1 if 'two folds' in name else 2]:      # faint folds: with the other rounds, below
                s = pg.evaluate(JS, [lines, faint])
                got = s.get('_hl_flat')
                check(got is not None and abs(got - want) < 0.6 and bool(s['_crease'].get('averaged')) == faint,
                      f'{name}{" (too faint for one frame)" if faint else ""}: {got if got is None else round(got, 1)}, drawn at {want}')
        s = pg.evaluate(JS, [[[180, 0.65, 0.25], [184.5, 1, 1]], False])
        check(abs(s['_hl_flat'] - 184.5) < 0.6, f'a line that only a quarter of the frames see does not count: {s["_hl_flat"]:.1f}')

        fold, dark = [[180, 0.45, 1], [184.5, 1, 1]], [[180, 0.68, 1], [184.5, 1, 1]]
        s = pg.evaluate(JS, [fold, False, [dark, dark]])
        check(abs(s['_hl_flat'] - 180) < 0.6, f'a round with a fainter first fold goes with the two others: {s["_hl_flat"]:.1f}, drawn at 180')
        s = pg.evaluate(JS, [dark, False, [fold, fold]])
        check(abs(s['_hl_flat'] - 184.5) < 0.6, f'and does not count when the two others show only wrinkles there: {s["_hl_flat"]:.1f}')

        s = pg.evaluate(JS, [dark, True, [dark, dark]])
        check(abs(s['_hl_flat'] - 180) < 0.6, f'a round too faint for one frame goes with them too: {s["_hl_flat"]:.1f}, drawn at 180')
        s = pg.evaluate(JS, [[[180, 0.35, 1]], True])
        check(s['hand_length'] is None, 'a line of 0.007, hardly darker than the skin: no hand length')

        clear, none = pg.evaluate(JS, [[[180, 1, 1]], False]), pg.evaluate(JS, [[], False])
        check(none['hand_length'] is None, 'no line at all: no hand length')
        for n, of, shown in ((1, 3, False), (2, 3, True), (3, 3, True), (1, 2, True), (0, 3, False)):
            s = pg.evaluate('v => combineRounds(v)', [clear] * n + [none] * (of - n))
            check((s['hand_length'] is not None) == shown and bool(s['_crease'].get('used')) == shown and s['hand_width'] is not None,
                  f'crease in {n} rounds of {of}: ' + ('hand length shown' if shown else 'no hand length, the width stays'))
        s = pg.evaluate('v => { renderTable(combineRounds(v)); return document.getElementById("tb").textContent; }', [clear, none, none])
        check('งอข้อมือ' in s, 'the table says why and what to do')
        check(not errors, f'no page errors {errors or ""}')
        b.close()
    print('all passed' if not fails else f'{len(fails)} failed')
    sys.exit(1 if fails else 0)


if __name__ == '__main__':
    sys.stdout.reconfigure(encoding='utf-8')
    main()
