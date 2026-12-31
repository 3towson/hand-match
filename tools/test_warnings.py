"""What the result page warns about (warnings, coverStart in web/measure.js) and when the app asks for a third round (thirdRound), on made-up
summaries and wrists, headless, offline.

    python tools/test_warnings.py

A good scan must give no warning at all; each fault its own. How often real scans are warned about without need is not checked here: run
the real scans for that (tools/compare_scans.py shows values only; window.__result.warnings holds the texts). Exit code 1 on a failure.
"""
import os, sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from test_engine import SEEDED, serve  # noqa: E402

GOOD = {'hand_length': 180, 'hand_width': 80, 'palm_thickness': 28, 'index_width': 18, 'middle_width': 18.5, 'ring_width': 17.5, 'little_width': 15.5}
JS = '''([sum, opt]) => { const wrap = s => Object.assign(Object.fromEntries(Object.entries(s).map(([k, v]) => [k, v == null ? null : {median: v}])), {_cover: opt.cover ?? null, _down: false});
  const frames = Array.from({length: 12}, () => ({gap: opt.gap ?? 40, m: {_ring: opt.ring, _glare: opt.glare}}));
  return warnings(wrap(sum), frames, (opt.rounds || []).map(wrap), opt.before || []); }'''
# whole scans of 12 frames a round, summarized as the app does: a hand width seen in few of them, and rounds whose index finger differs
SCANS = '''() => { const frame = (w, i = 17) => ({tilt: 0, gap: 40, m: {hand_length: 174, _hl_crease: 168, _crease_cands: [{L: 168, rel: 1}], hand_width: w, index_width: i, middle_width: 18, ring_width: 17, little_width: 15}});
  const round = (w, n, i) => Array.from({length: 12}, (_, k) => frame(k < n ? w : null, i)), sum = (...a) => summarize(round(...a), true), warn = n => warnings(sum(88, n), round(88, n), null, []);
  const c = combineRounds([16, 16, 18].map(i => sum(88, 12, i)));
  return {few: [1, 4].map(warn), enough: [5, 12].flatMap(warn), rounds: combineRounds([sum(88, 12), sum(91, 1)]).hand_width.median, thin: warnings(combineRounds([sum(88, 1), sum(88.4, 2)]), [], null, []), most: warnings(combineRounds([sum(88, 7), sum(88, 1), sum(null, 0)]), [], null, []), two: warnings(combineRounds([sum(88, 12), sum(88, 1)]), [], null, []),
    circ: c.index_circ.median / c.index_width.median / Math.PI - CIRC_K}; }'''
# a wrist from the fingers' side up the arm, one colour every 0.5 mm; from `at` mm on another colour, `high` above the table
WRIST = '''([skin, other, at, high]) => coverStart(Array.from({length: 129}, (_, i) => i / 2 < at ? [...rgb2lab(...skin.map(v => v * (1 - 0.0006 * i))), 40] : [...rgb2lab(...other), high]))'''
SKIN = [205, 160, 135]
# the index finger's fold in the rounds of a scan: how many warnings, and the value
FOLDS = '''rs => { const c = combineRounds(rs.map(x => ({index_fold: {median: x, p25: x, p75: x, n: 12, slant: 0}, _crease: {found: 0, of: 12}}))); c.hand_width = c.hand_length = {median: 1};
  return [c.index_fold.median, foldWarnings(c).length, warnings(c, [], null, []).filter(t => /เส้นพับของ/.test(t)).length]; }'''

# rounds of a scan as [hand length, width, change]: what thirdRound says, and the warnings about rounds that differ. A null is a value not found in that round;
# bent: how long the hand is by a faint crease that this round alone cannot prove; few: a width seen in too few frames
THIRD = '''([rows, taken, settled]) => { const one = x => x == null ? null : {median: x, p25: x, p75: x, n: 12};
  const sums = rows.map(([l, w, o = {}]) => ({hand_length: one(l), _hl_flat: l, hand_width: w == null ? null : {...one(w), few: o.few}, _bent: o.bent ? {flat: o.bent, length: one(o.bent)} : undefined, _down: !!o.down, _crease: {found: 12, of: 12, used: l != null}}));
  const c = sums.length > 1 ? combineRounds(sums) : sums[0];
  return {ask: thirdRound(sums, taken ?? sums.length), length: c.hand_length && c.hand_length.median, apart: warnings(c, [], sums, [], settled).filter(t => /แต่ละรอบต่างกัน/.test(t)).length}; }'''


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
        pg.add_init_script(SEEDED)
        pg.route('**/cdn.jsdelivr.net/**', lambda r: r.abort())
        pg.goto(f'http://127.0.0.1:{port}/index.html')
        pg.wait_for_function('() => typeof warnings === "function"')
        warn = lambda change=None, **opt: pg.evaluate(JS, [{**GOOD, **(change or {})}, opt])
        near = [{**GOOD, 'hand_length': 180 + d, 'palm_thickness': 28 + d} for d in (-1, 0, 1.5)]

        check(warn() == [], 'a good first scan: no warning')
        check(warn(before=near, rounds=near) == [], 'a good scan like the ones before: no warning')
        for name, word, got in (
                ('sleeve over the crease', 'แขนเสื้อ', warn({'hand_length': None}, cover=2)),
                ('no crease on a bare wrist', 'รอยพับข้อมือไม่ชัด', warn({'hand_length': None})),
                ('a bleached wrist', 'แสงจ้า', warn({'hand_length': None}, glare=True)),
                ('no hand width', 'ไม่ได้ความกว้างมือ', warn({'hand_width': None})),
                ('ground of the skin\'s colour', 'สีใกล้สีมือ', warn(gap=5)),
                ('palm 5 mm thinner than before (a seat)', 'เบาะ', warn({'palm_thickness': 23, 'hand_length': 175}, before=near)),
                ('5 mm longer than before', 'มากกว่าสแกนก่อน', warn({'hand_length': 185}, before=near)),
                ('rounds 4 mm apart', 'แต่ละรอบต่างกัน', warn(rounds=[GOOD, {**GOOD, 'hand_length': 184}, GOOD])),
                ('a ring', 'แหวนที่นิ้วนาง', warn(ring={'ring': True})),
                ('index finger 7 mm too wide', 'ความกว้างของนิ้วชี้', warn({'index_width': 25})),
                ('two finger widths missing', 'กลาง นาง', warn({'middle_width': None, 'ring_width': None}))):
            check(len(got) == 1 and word in got[0], f'{name}: {got}')
        check(warn({'palm_thickness': 23}, before=near[:1]) == [], 'one scan before is too few to compare with')
        r = pg.evaluate(SCANS)
        check(all(len(x) == 1 and 'เฟรม' in x[0] for x in [*r['few'], r['thin'], r['most']]) and not r['enough'] + r['two'], f'hand width missing in most frames is said, also when one round of three has enough: {r["few"]}, {r["thin"]}, {r["most"]}; else not: {r["enough"]}, {r["two"]}')
        check(r['rounds'] == 88, f'a round with the hand width in one frame does not count beside a full one: {r["rounds"]}')
        check(abs(r['circ']) < 1e-9, f'rounds that differ: circumference and width come from the same ones ({r["circ"]:+.3f})')

        for name, rounds, value, n in (('that agree', [67, 67.5, 66.5], 67, 0), ('of which one took another line', [67, 71, 67.4], 67.2, 0), ('that all differ', [63, 67, 71], 67, 1), ('two that differ', [67, 71], 69, 1), ('one alone', [67], 67, 0)):
            got = pg.evaluate(FOLDS, rounds)
            check(abs(got[0] - value) < 0.01 and got[1] == n and got[2] == 0, f'fold at the finger\'s base, rounds {name}: {got[0]:.1f} mm, {got[1]} warning(s)')

        for name, rows, taken, word in (
                ('two rounds that agree', [[180, 80], [181.9, 78.1]], None, None),
                ('length 2.1 mm apart', [[180, 80], [182.1, 80]], None, 'ความยาวมือได้ต่างกัน 2.1'),
                ('width 2.4 mm apart', [[180, 80], [180, 82.4]], None, 'ความกว้างมือได้ต่างกัน 2.4'),
                ('length in one round only', [[180, 80], [None, 80]], None, 'วัดความยาวมือได้ชัดแค่บางรอบ'),
                ('width in few frames of one round', [[180, 80], [180, 80, {'few': 12}]], None, 'วัดความกว้างมือได้ชัดแค่บางรอบ'),
                ('no length in either (a new scan is needed)', [[None, 80], [None, 80]], None, None),
                ('a faint crease in one round only', [[None, 80, {'bent': 180}], [None, 80]], None, 'วัดความยาวมือได้ชัดแค่บางรอบ'),
                ('a faint crease that both rounds put at one place', [[None, 80, {'bent': 180}], [None, 80, {'bent': 181}]], None, None),
                ('pictures of one round of two of no use', [[180, 80]], 2, 'ภาพของรอบหนึ่งใช้วัดไม่ได้'),
                ('ended after one round by hand', [[180, 80]], 1, None),
                ('three rounds, however they differ', [[180, 80], [190, 80], [185, 84]], None, None),
                ('three rounds taken, two of use', [[180, 80], [190, 80]], 3, None),
                ('the back of the hand', [[None, 80, {'down': True}], [None, 85, {'down': True}]], None, None)):
            got = pg.evaluate(THIRD, [rows, taken])['ask']
            check(got is None if word is None else word in (got or ''), f'a third round, {name}: {got or "not asked for"}')
        for name, rows, length, n in (('settles it', [[180, 80], [189, 80], [180.6, 80]], 180.3, 0), ('agrees with neither', [[180, 80], [189, 80], [198, 80]], 189, 1), ('and all count, 3.4 mm apart', [[180, 80], [183.4, 80], [181, 80]], 181.47, 1)):
            got = pg.evaluate(THIRD, [rows, None, True])
            check(abs(got['length'] - length) < 0.01 and got['apart'] == n, f'after a third round that {name}: {got["length"]:.1f} mm, {got["apart"]} warning(s) that the rounds differ')

        got = pg.evaluate(THIRD, [[[180, 80], [189, 80], [180.6, 80]], None, False])
        check(got['apart'] == 1, 'three rounds from the start, one of them far off (Hand Match): still said')

        for name, other, at, high, want in (('bare', SKIN, 99, 40, -1), ('black cuff', [36, 38, 46], 30, 45, 60), ('white cuff', [206, 204, 200], 30, 45, 60), ('khaki cuff', [128, 118, 84], 30, 45, 60), ('a cuff of the skin\'s own colour, which cannot be told', [196, 154, 130], 30, 45, -1),
                                            ('the strip leaves the arm', [58, 60, 66], 30, 0, -1), ('a soft shadow', [178, 139, 117], 30, 40, -1)):
            i = pg.evaluate(WRIST, [SKIN, other, at, high])
            check(i == want or want > 0 and abs(i - want) <= 1, f'wrist, {name}: ' + ('no cover' if i < 0 else f'cover from {i / 2} mm') + ('' if want < 0 else f', drawn at {at}'))
        b.close()
    print('all passed' if not fails else f'{len(fails)} failed')
    sys.exit(1 if fails else 0)


if __name__ == '__main__':
    sys.stdout.reconfigure(encoding='utf-8')
    main()
