"""Check the length from the fingertip to the last fold at the finger's base (<finger>_fold, baseFold in web/measure/measure.js; backlog E1-13) on simulated hands.

    python tests/test_fold.py               # 4 hands, 3 frames each, under a minute
    python tests/test_fold.py 8 6           # more hands, more frames

Headless, offline, needs no scan. The hands are those of tests/sim_hand.js lying flat, with folds drawn across the fingers' bases, so the right answer is known:
  one    one fold on every finger, at a slant
  two    two folds 4.5 mm apart, the one nearer the palm 0.65 to 2 times as dark as the other (ring finger from 0.4 on): that one counts
  palm   one fold, and a line of the palm a third as dark (index finger 0.6) 6 mm further on, which is not a fold of the finger
  none   no fold at all: no value, for a finder that always answers looks right until there is nothing to find
Also: the back of the hand gives no value, and rounds are averaged. Flat, because a fingertip that hangs in the air is taken for one on the table: 13 mm up made a finger 4 mm too long. The simulated skin is a guess: run tools/lab/compare_scans.py too. Exit code 1 on a failure.
"""
import os, sys
from concurrent.futures import ProcessPoolExecutor

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from test_engine import SEEDED, serve  # noqa: E402

FINGERS, CASES = ('index', 'middle', 'ring', 'little'), ('one', 'two', 'palm', 'none')
FAR, MEAN = 1.5, 0.7                        # mm: one finger of one hand, and the mean size over all of them
ONE = '''([n, what, frames]) => {
  const p = SIM.cases(1, {curl: n % 5}, n)[0], h = SIM.build(p), R = SIM.rng(p.seed + 7), rs = [], bad = [], want = {};
  p.folds = {};
  for (const f of ['index', 'middle', 'ring', 'little']) {
    const g = h.tips[f], knuckle = (g.pts[3][0] - g.pts[0][0]) * g.u[0] + (g.pts[3][1] - g.pts[0][1]) * g.u[1] + g.R[3], d = R.r(0.08, 0.2), slant = R.r(-0.3, 0.3), at = knuckle - (f === 'little' ? R.r(8.5, 11) : R.r(12, 15));
    want[f] = what === 'none' ? null : at;
    p.folds[f] = what === 'none' ? [] : what === 'one' ? [{at, d, slant}] : what === 'two' ? [{at, d, slant}, {at: at - 4.5, d: Math.min(0.25, d * R.r(0.5, f === 'ring' ? 2.5 : 1.6)), slant}] : [{at, d, slant}, {at: at + 6, d: d * (f === 'index' ? 0.6 : 1 / 3), slant}];
  }
  for (let k = 0; k < frames; k++) {
    const f = SIM.render(h, SIM.camera(R), R), r = measureFrame(f.img, f.W, f.H, f.depth, null, f.K, f.lm, true);
    if (r.reject) bad.push(r.reject); else { r.mask = r.height = null; rs.push(r); }
  }
  const s = summarize(rs, true), down = summarize(rs, false), both = combineRounds([s, s]), out = {};
  for (const f of Object.keys(want)) out[f] = {want: want[f], got: s[f + '_fold'] && s[f + '_fold'].median, n: s[f + '_fold'] && s[f + '_fold'].n, down: down[f + '_fold'], both: both[f + '_fold'] && both[f + '_fold'].median};
  return {out, bad, thumb: s.thumb_fold};
}'''


def run(job):
    from playwright.sync_api import sync_playwright
    port = serve()
    with sync_playwright() as p:
        exe = os.environ.get('CHROME')
        b = p.chromium.launch(executable_path=exe) if exe else p.chromium.launch()
        pg = b.new_page()
        pg.set_default_timeout(240000)
        pg.add_init_script(SEEDED)
        pg.goto(f'http://127.0.0.1:{port}/mat/hm-mat-a4.json')           # any small page of ours, emptied
        pg.set_content('<p id="status"></p><p id="prog"></p>')
        for f in ('web/measure/measure.js', 'tests/sim_hand.js'):
            pg.add_script_tag(url=f'http://127.0.0.1:{port}/{f}')
        r = pg.evaluate(ONE, list(job))
        b.close()
    return job, r


def main():
    hands, frames = (int(x) for x in (sys.argv[1:] + ['4', '3'][len(sys.argv) - 1:])[:2])
    jobs, fails, off = [(n, c, frames) for n in range(hands) for c in CASES], [], []

    def check(ok, what):
        print(('ok    ' if ok else 'WRONG ') + what)
        fails.extend([] if ok else [what])
    with ProcessPoolExecutor(min(10, max(1, (os.cpu_count() or 2) - 4), len(jobs))) as ex:
        res = dict(ex.map(run, jobs))
    for c in CASES:
        for n in range(hands):
            r, text, ok = res[n, c, frames], [], True
            for f in FINGERS:
                q = r['out'][f]
                e = None if q['got'] is None or q['want'] is None else q['got'] - q['want']
                ok &= (q['got'] is None) if c == 'none' else e is not None and abs(e) <= FAR
                ok &= q['down'] is None and q['both'] == q['got']
                off += [] if e is None else [abs(e)]
                text.append(f'{f} ' + ('none' if q['got'] is None else f'{q["got"]:.1f} but there is no fold' if e is None else f'{e:+.2f}'))
            check(ok and r['thumb'] is None, f'{c:5s} hand {n}: ' + ', '.join(text) + (f' (frames refused: {r["bad"]})' if r['bad'] else ''))
    check(bool(off) and sum(off) / len(off) <= MEAN, f'{len(off)} lengths: mean size of the error {sum(off) / max(1, len(off)):.2f} mm, largest {max(off or [0]):.2f}')
    print('all passed' if not fails else f'{len(fails)} failed')
    return bool(fails)


if __name__ == '__main__':
    sys.stdout.reconfigure(encoding='utf-8')
    sys.exit(main())
