"""Finger thickness from the leaned phone (web/measure/lean.js) on simulated hands whose fingers are thinner than wide by a known share.

    python tests/test_lean.py              # 8 hands, under a minute; exit code 1 when a check fails
    python tests/test_lean.py --print      # every finger of every hand, mm

Every hand lies flat and is seen from straight above and from both sides (tests/sim_hand.js, press: how flat it is). Checked: thickness and circumference at the base and in the middle of
every finger and the thumb's, and that one side alone or views from straight above alone give nothing. The simulated skin, light and LiDAR are a guess, and a real finger is no ellipse: this
checks the geometry, not a real hand. On real hands the thickness was no nearer to the tape than the usual share of the width, so the app does not use it (from version 33).
"""
import os, sys
from concurrent.futures import ProcessPoolExecutor

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from test_engine import ROOT, SEEDED, serve  # noqa: E402

PRESS, CURL, SPREAD, LEAN = [.8, .88, .94, .84], [3, 8, 14, 6, 0], [45, 38, 50, 42], [(32, 50), (28, 38), (40, 52)]
SEE = '''([n, opt, lean]) => { const p = SIM.cases(1, opt, n)[0]; p.folds = Object.fromEntries([['index', 88], ['middle', 97], ['ring', 90], ['little', 71]].map(([f, l]) => [f, [{at: 0.26 * l * p.s, d: 0.2}, {at: 0.51 * l * p.s, d: 0.2}]]));
  const h = SIM.build(p), R = SIM.rng(p.seed), rad = Math.PI / 180, out = {up: [], thumb: [], little: [], bad: []};
  for (const [name, side, count] of [['up', 0, 5], ['thumb', 180, 6], ['little', 0, 6]]) for (let k = 0; k < count; k++) {
    const t = name === 'up' ? R.r(0, 6) : R.r(...lean), d = name === 'up' ? R.r(0, 360) : side + R.r(-20, 20), D = R.r(340, 410);
    const cam = {x: -Math.sin(t * rad) * Math.cos(d * rad) * D + R.r(-10, 10), y: 110 - Math.sin(t * rad) * Math.sin(d * rad) * D, h: Math.cos(t * rad) * D, tilt: t, dir: d, roll: R.r(-8, 8)};
    const f = SIM.render(h, cam, R), r = measureFrame(f.img, f.W, f.H, f.depth, null, f.K, f.lm, true, name === 'up' ? undefined : {lean: true});
    if (r.reject) out.bad.push(name + ': ' + r.reject); else { r.mask = r.height = null; r.pose = f.pose; out[name].push(r); } }
  const make = leaned => { const sum = summarize(out.up, true), shape = fingerShape(out.up, sum); middleSpots(sum, shape); const why = {}, side = leanSide(out.up, leaned, shape, why); applySide(sum, side, shape); return {sum, side, shape, why}; };
  const T = h.truth, all = make([...out.thumb, ...out.little]), rows = [], round = (a, b) => ramanujan(a / 2, b / 2), show = (s, k) => s.sum[k] ? s.sum[k].median : null;
  for (const f of ['index', 'middle', 'ring', 'little']) for (const [spot, w, t, c] of [['base', '_width', '_thickness', '_circ'], ['mid', '_width2', '_thickness2', null]]) {
    // the middle of the middle segment is where the creases are, which this hand has not: compared with the width measured there
    const wide = spot === 'base' ? T[f + w] : show(all, f + w), thick = wide * p.press, s = all.side && all.side.fingers[f];
    rows.push({f, spot, want: thick, got: show(all, f + t), est: !!(all.sum[f + t] && all.sum[f + t].est), how: all.sum[f + t] && all.sum[f + t].how, circ: c && show(all, f + c) != null ? show(all, f + c) - round(wide, thick) : null, sides: s && s.sets, roll: s && s.roll});
  }
  // the thumb's cones are round and pressed the same; its base lies in the last but one of them
  const th = all.side && all.side.fingers.thumb, b = th && th.base, only = Object.fromEntries(['thumb', 'little'].map(k => [k, make(out[k]).side])), none = leanSide(out.up, out.up, all.shape);
  return {n, p: {press: p.press, curl: p.curl, spread: p.spread}, rows, thumb: th && {base: b, share: th.thickness.map((t, i) => t == null ? null : t / th.width[i])}, bad: out.bad, why: all.why, none: none && Object.keys(none.fingers),
    one: Object.fromEntries(Object.entries(only).map(([k, s]) => [k, s && Object.fromEntries(Object.entries(s.fingers).map(([f, q]) => [f, q.mid && q.mid.thickness / q.mid.width]))]))}; }'''


def run(jobs):
    from playwright.sync_api import sync_playwright
    port, out = serve(), []
    with sync_playwright() as p:
        exe = os.environ.get('CHROME')
        b = p.chromium.launch(executable_path=exe) if exe else p.chromium.launch()
        for job in jobs:
            pg = b.new_page(); pg.set_default_timeout(200000)
            pg.add_init_script(SEEDED)
            pg.goto(f'http://127.0.0.1:{port}/mat/hm-mat-a4.json')
            pg.set_content('<p id="status"></p><p id="prog"></p>')
            pg.add_script_tag(content='\n'.join(open(os.path.join(ROOT, 'web', 'measure', f), encoding='utf-8').read() for f in ('measure.js', 'side.js', 'lean.js')))
            pg.add_script_tag(url=f'http://127.0.0.1:{port}/tests/sim_hand.js')
            out.append(pg.evaluate(SEE, job))
            pg.close()
        b.close()
    return out


def main():
    show, failed = '--print' in sys.argv, []
    jobs = [[n, {'press': PRESS[i % 4], 'curl': CURL[i % 5], 'spread': SPREAD[i % 4]}, LEAN[i % 3]] for i, n in enumerate([0, 1, 3, 4, 6, 8, 9, 13])]
    with ProcessPoolExecutor(4) as ex: res = sorted((r for part in ex.map(run, [jobs[i::4] for i in range(4)]) for r in part), key=lambda r: r['n'])
    size = lambda v: sum(map(abs, v)) / len(v) if v else None
    rows = [dict(r, n=h['n']) for h in res for r in h['rows']]
    for h in res:
        if h['bad']: print('hand', h['n'], h['bad'])
        if show:
            print('hand', h['n'], h['p'], 'thumb:', h['thumb'], 'not used:', h['why'])
            for r in h['rows']: print(f"   {r['f']:6} {r['spot']:4} want {r['want']:5.1f} got {r['got'] and round(r['got'], 1)} {'(worked out)' if r['est'] else ''} circ {r['circ'] and round(r['circ'], 1)} sides {r['sides']} roll {r['roll']}")

    def check(ok, text, *more):
        print('ok   ' if ok else 'FAIL ', text, *more)
        if not ok: failed.append(text)
    for spot, lim, most, least in (('mid', 0.35, 1.2, 28), ('base', 0.6, 1.8, 8)):              # a base hidden from both sides is not worked out: the app keeps the estimate from the width
        v = [r['got'] - r['want'] for r in rows if r['spot'] == spot and r['got'] is not None and r['how'] and 'ประมาณ' not in r['how']]
        check(len(v) >= least and size(v) < lim and max(map(abs, v)) < most, f'thickness, {spot}: within {lim} on average, {most} at most', f'mean {sum(v) / len(v):+.2f}, size {size(v):.2f}, most {max(v, key=abs):+.2f}, {len(v)} of 32')
    c = [r['circ'] for r in rows if r['circ'] is not None and r['how'] and 'ประมาณ' not in r['how']]
    check(len(c) >= 8 and size(c) < 1.5, 'circumference at the base within 1.5 on average', f'mean {sum(c) / len(c):+.2f}, size {size(c):.2f}, most {max(c, key=abs):+.2f}')
    t = [x - h['p']['press'] for h in res if h['thumb'] for x in h['thumb']['share'][4:10] if x is not None]
    check(len(t) >= 20 and size(t) < 0.06, 'the thumb: thickness over width of its first 30 mm within 0.06', f'size {size(t) if t else None}, {len(t)} spots')
    check(not any(h['one'].values()), 'nothing from one side alone: a finger that has rolled a little looks thinner or thicker from there')
    check(all(h['none'] is None for h in res), 'nothing from pictures taken straight from above')
    print('FAILED: ' + '; '.join(failed) if failed else 'all good')
    sys.exit(1 if failed else 0)


if __name__ == '__main__':
    main()
