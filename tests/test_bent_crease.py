"""The wrist crease that is too faint or too bent for the straight strip (bentCrease, outlineCrease, combineRounds in web/measure/measure.js), on made-up
wrists, headless, offline.

    python tests/test_bent_crease.py

A made-up wrist has a crease that runs 4 mm lower on the thumb's side, the skin's unevenness, and an outline that widens where the first hand's does. The
crease must be found; whatever else is dark there (the edge of the ball of the thumb, a second fold) must not be taken for it, and one round alone
must not decide. How often real scans are helped or misled is not checked here: that was counted on 104 scans (docs/HISTORY.md, version 25).
Exit code 1 on a failure.
"""
import os, sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from test_engine import SEEDED, serve  # noqa: E402

# lines: [[mm from the fingertip in the middle of the wrist, how dark], ...]; at: where the outline says the crease is (arm: the same, for an outline that is wrong)
WRIST = '''() => { window.wrist = ({lines, at = 180, arm = at, cover = null, seen = null, n = 12}) => Array.from({length: n}, () => {
  const L = Array.from({length: 209}, (_, i) => at + 40 - i / 4), rough = () => (Math.random() - 0.5) * 0.004;
  const wide = WIDE.map(q => L.map(x => rough() + lines.reduce((s, [l, d]) => s + d * Math.exp(-(((x - l - (q > 0 ? 4 * (q / 16) ** 2 : 0)) / 0.8) ** 2)), 0)));
  const sides = []; for (let l = at - 36; l <= at + 40; l += 2) {
    const both = 54 * (1 + Math.max(0, arm + 1.6 - l) / 44), one = 27 * (1 + Math.max(0, arm - 0.8 - l) / 38); sides.push([l, one, both - one]); }
  return {tilt: 0, gap: 40, m: {hand_length: at - 6, hand_width: 85, _hl_crease: seen, _crease_cands: seen ? [{L: seen, rel: 1}] : [], _cover: cover,
    _crease_profile: L.map(x => [x, rough() / 4]), _crease_wide: wide, _crease_sides: sides}}; }); }'''
ONE = 'o => bentCrease(wrist(o).map(r => r.m))'
# the hand stayed where it was: the strip's line against the dark one over the whole wrist, and the finger and width that say where the crease should be (by: that place)
BOTH = '''rounds => { const size = rounds[0].by / CREASE_BY_SIZE, all = rounds.map(o => { const rs = wrist(o); for (const r of rs) { r.m.hand_width = size; r.m.hand_length = o.tracked || r.m.hand_length; } return rs; });
  const fold = baseFold; window.baseFold = (_, n, f) => ({median: size, p25: 0, p75: 0, n, slant: 0}); let c; try { c = combineRounds(summarizeRounds(all, true, true)); } finally { window.baseFold = fold; }
  return {flat: c.hand_length ? c._hl_flat : null, rounds: c.hand_length && c.hand_length.used, other: !!c._crease.other, warn: warnings(c, [], null).filter(t => /2 เส้น/.test(t)).length}; }'''
# the same in Hand Match Dev: what the page says about the wrist's line, next to the length
DEVS = '''rounds => { const was = DEV; DEV = true; const w = warnings; let all = []; window.warnings = (...a) => all = w(a[0], [], null, true); try { const got = (BOTH)(rounds); return {...got, off: all.some(t => t.startsWith('เส้นข้อมือที่แอปใช้')), astray: all.some(t => /ไกลจากรอยพับข้อมือเกินไป/.test(t))}; } finally { DEV = was; window.warnings = w; } }'''.replace('BOTH', BOTH)
SCAN = '''rounds => { const c = combineRounds(rounds.map(o => summarize(wrist(o), true))); return {flat: c.hand_length ? c._hl_flat : null, used: c.hand_length ? c.hand_length.used : 0, bent: !!c._crease.bent, warn: warnings(c, [], null).filter(t => /รอยพับข้อมือจาง/.test(t)).length}; }'''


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

        both = lambda *r: pg.evaluate(BOTH, [{'by': 181, **o} for o in r])
        wrong = {'lines': [[180, 0.018], [192, 0.015]], 'seen': 192}      # as on a real hand: the strip sees only the second line, the whole wrist a darker one
        got = scan(wrong, wrong, wrong)
        check(near(got['flat'], 192), '(the strip alone takes the wrong line in all three rounds)', got)
        got = both(wrong, wrong, wrong)
        check(near(got['flat']) and got['rounds'] == 3 and got['other'] and got['warn'] == 1, 'hand not lifted: the line that fits the hand counts, and it is said', got)
        got = both({**wrong, 'tracked': 150}, {**wrong, 'tracked': 150})
        check(near(got['flat']), 'the same with the tracked wrist 30 mm off', got)
        got = both({**wrong, 'by': 197}, {**wrong, 'by': 197})
        check(near(got['flat']), 'the same with the size of the hand 17 mm off', got)
        got = both(*[{'lines': [[180, 0.012], [191, 0.018]], 'seen': 180}] * 2)
        check(near(got['flat']) and got['other'], 'the darker line lies farther from the place: the strip keeps its line', got)
        got = both(*[{'lines': [[180, 0.018], [192, 0.015]], 'seen': 192, 'cover': 20}] * 2)
        check(near(got['flat'], 192) and not got['other'], 'a sleeve: nothing is changed', got)
        got = both(clear, clear, clear)
        check(near(got['flat'], 180.4) and not got['other'] and not got['warn'], 'a clear crease: as before', got)
        got = both(faint, faint, faint)
        check(near(got['flat']) and not got['other'], 'a faint crease: found', got)
        got = both({'lines': [[190, 0.02]]}, {'lines': [[190, 0.02]]})
        check(got['flat'] is None, 'only a line 10 mm from the place: no hand length', got)
        # the first crease fainter than the second, so that the strip and the darkest line both take the second (2027-01-01)
        second = {'lines': [[180, 0.012], [188, 0.018]], 'seen': 188}
        got = scan(second, second, second)
        check(near(got['flat'], 188), '(the strip alone takes the second line)', got)
        got = both(second, second, second)
        check(near(got['flat']) and got['rounds'] == 3 and got['other'] and got['warn'] == 1, 'a first crease two thirds as dark as the second: it counts, and it is said', got)
        got = both(second, {**second, 'arm': 214}, second)
        check(near(got['flat']) and got['rounds'] == 3, 'the same with the outline of one round 34 mm off: the other rounds say where', got)
        got = both(second, {'lines': [[180, 0.012], [188, 0.018]]}, {'lines': [[180, 0.018], [188, 0.018]]})
        check(near(got['flat']) and got['rounds'] == 3, 'the same where the strip shows nothing in two rounds', got)
        got = both(*[{**second, 'by': 187}] * 3)
        check(near(got['flat'], 188), 'outline and size do not agree: nothing is changed', got)
        got = both(*[{**second, 'lines': [[180, 0.007], [188, 0.018]]}] * 3)
        check(near(got['flat'], 188), 'a line less than half as dark: nothing is changed', got)
        got = both(*[{'lines': [[177, 0.016], [180, 0.018]], 'seen': 180}] * 3)
        check(near(got['flat']) and not got['other'], 'another line close by: the crease stays', got)
        got = both(*[{'lines': [[172, 0.016], [180, 0.018]], 'seen': 180}] * 3)
        check(near(got['flat']) and not got['other'], 'a line of the palm 8 mm nearer the fingers, nearly as dark: the crease stays', got)
        # Hand Match Dev (43): a line too far from where the rest of the hand says the crease is
        dev = lambda *r: pg.evaluate(DEVS, [{'by': 181, **o} for o in r])
        sleeve = lambda at: {'lines': [[at, 0.03]], 'seen': at}
        got = dev(*[sleeve(198)] * 3)
        check(got['flat'] is None and got['astray'], 'dev: the edge of a sleeve 17 mm up the arm is the only line: no hand length, and why', got)
        got = dev(*[sleeve(162)] * 3)
        check(got['flat'] is None and got['astray'], 'dev: a fold of the ball of the thumb 19 mm into the palm: the same', got)
        got = dev(*[sleeve(191)] * 3)
        check(near(got['flat'], 191) and got['off'], 'dev: a line 10 mm up the arm: the length, and a word that it may be wrong', got)
        got = dev(clear, sleeve(198), clear)
        check(near(got['flat'], 180.4) and got['rounds'] == 2 and not got['off'] and not got['astray'], 'dev: astray in one round of three: the other two count', got)
        got = dev(clear, clear, clear)
        check(near(got['flat'], 180.4) and got['rounds'] == 3 and not got['off'] and not got['astray'], 'dev: a clear crease: as before', got)
        got = dev(*[{'lines': [[180, 0.01], [198, 0.04]], 'seen': 198}] * 3)
        check(near(got['flat']) and got['rounds'] == 3 and got['warn'] == 1 and not got['off'], 'dev: the same sleeve and a crease a quarter as dark where it should be: the crease counts, and it is said', got)
        got = dev(*[{'lines': [[181, 0.004], [198, 0.04]], 'seen': 198}] * 3)
        check(got['flat'] is None and got['astray'], 'dev: a tenth as dark is no crease: no hand length', got)
        got = both(*[sleeve(198)] * 3)
        check(near(got['flat'], 198), 'Hand Match: nothing is changed', got)
        b.close()
    print('all passed' if not fails else f'{len(fails)} failed')
    return 1 if fails else 0


if __name__ == '__main__':
    sys.stdout.reconfigure(encoding='utf-8')
    sys.exit(main())
