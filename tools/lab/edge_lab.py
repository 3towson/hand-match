"""Where a finger ends in the picture: other ways next to measure.js's (tools/lab/edge_lab.js), on real scans.

    python tools/lab/edge_lab.py --hand A a.json scans/<scan> ... [--hand B b.json scans/<scan> ...] [--frames 9]

a.json: that hand's tape sizes ({"index_circ": mm, "index_circ2": mm, ...}; circ: 1 cm above the web, circ2: the middle of the middle segment). Prints, per way and finger: how much the finger's
width differs between the scans of one hand (sd, mm; the same hand on other tables should come out the same) and circumference / (pi x width), its mean and how much it differs; per scan how
light the table is and how the width lies to that hand's usual one; and for scans with leaned pictures thickness/width by every way. No sizes: ratios and differences only.
"""
import json, os, sys
from concurrent.futures import ProcessPoolExecutor
from statistics import mean, median, stdev

sys.path[:0] = [os.path.dirname(os.path.abspath(__file__)), os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'tests')]
from test_engine import ROOT, SEEDED, serve  # noqa: E402

FOUR, WAYS = ('index', 'middle', 'ring', 'little'), ('now', 'half', 'equal', 'table', 'steep', 'step')
RUN = '''async ([base, count]) => {
  const man = await (await fetch(base + 'manifest.json')).json(), W = man.image.w, H = man.image.h, cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const g = cv.getContext('2d', {willReadFrequently: true}), up = [], lean = [], bad = [], tone = [], plain = man.frames.filter(f => !f.lean), pick = plain.filter((_, i) => plain.length <= count || Math.floor(i * count / plain.length) !== Math.floor((i - 1) * count / plain.length));
  for (const fr of [...pick, ...man.frames.filter(f => f.lean)]) {
    const bmp = await createImageBitmap(await (await fetch(base + fr.jpg)).blob()); g.drawImage(bmp, 0, 0, W, H);
    const d = new Float32Array(await (await fetch(base + fr.depth)).arrayBuffer()).map(x => x * 1000), conf = fr.conf ? {w: man.depth.w, h: man.depth.h, data: new Uint8Array(await (await fetch(base + fr.conf)).arrayBuffer())} : null, img = g.getImageData(0, 0, W, H).data;
    const r = measureFrame(img, W, H, {w: man.depth.w, h: man.depth.h, data: d}, conf, fr.K, fr.lm, true, fr.lean ? {lean: true} : undefined);
    if (r.reject || !fr.lean && r.tilt > 12) { bad.push(r.reject || 'tilt'); continue; }
    r.mask = r.height = null; r.pose = fr.pose; EDGE.all(img, W, H, r); (fr.lean ? lean : up).push(r);
    if (!fr.lean) for (const a of Object.values(r.m._along || {})) if (a) for (const [p, q] of a.lines.slice(2, 8)) { const l = Math.hypot(p[0] - q[0], p[1] - q[1]), at = k => { const x = Math.round(p[0] + (p[0] - q[0]) / l * k), y = Math.round(p[1] + (p[1] - q[1]) / l * k), o = (y * W + x) * 4; return rgb2lab(img[o], img[o + 1], img[o + 2]); }; tone.push([at(10), at(-12)]); }
  }
  if (up.length < 3) return {error: bad.slice(0, 3)};
  const out = {bad: bad.length, n: up.length, table: [0, 1, 2].map(i => Math.round(median(tone.map(t => t[0][i])))), skin: [0, 1, 2].map(i => Math.round(median(tone.map(t => t[1][i])))), blur: median(up.flatMap(r => Object.values(r.m._along).flatMap(a => a ? a.blur : []))), apart: median(up.flatMap(r => Object.values(r.m._along).flatMap(a => a ? a.apart : []))), ways: {}};
  const at = (list, d) => { const i = list.findIndex(p => p[0] >= d); return i < 1 ? null : list[i][0] - list[i - 1][0] > 10 ? null : list[i - 1][1] + (list[i][1] - list[i - 1][1]) * (d - list[i - 1][0]) / (list[i][0] - list[i - 1][0]); };
  const shape0 = fingerShape(up, summarize(up, true));
  for (const way of EDGE.WAYS) { const rs = up.map(r => EDGE.as(r, way)), shape = fingerShape(rs, summarize(rs, true)), o = out.ways[way] = {};
    for (const f of ['index', 'middle', 'ring', 'little']) { const s = shape[f], s0 = shape0[f]; if (!s || !s0) continue; o[f] = {mid: s0.middle ? at(s.widths, s0.middle) : null, base: s0.base ? at(s.widths, s0.base) : null}; }
    if (lean.length) { const why = {}, note = {}, side = leanSide(rs, lean.map(r => EDGE.as(r, way)), Object.fromEntries(Object.entries(shape).map(([f, s]) => [f, s && {...s, middle: shape0[f].middle, base: shape0[f].base}])), why, note);
      o.lean = {why, mid: {}, shares: {}}; for (const [f, q] of Object.entries(side ? side.fingers : {})) if (q.mid && q.mid.thickness) o.lean.mid[f] = [q.mid.thickness / q.mid.width, ramanujan(q.mid.width / 2, q.mid.thickness / 2), q.roll];
      for (const [f, q] of Object.entries(note)) o.lean.shares[f] = q.shares && Object.fromEntries(Object.entries(q.shares).map(([k, v]) => { const x = Object.entries(v).filter(([d]) => d >= 20 && d <= 45).map(([, y]) => y[0]); return [k, x.length ? median(x) : null]; })); } }
  return out; }'''


def run(job):
    scan, count = job
    from playwright.sync_api import sync_playwright
    port = serve()
    with sync_playwright() as p:
        exe = os.environ.get('CHROME')
        b = p.chromium.launch(executable_path=exe) if exe else p.chromium.launch()
        pg = b.new_page(); pg.set_default_timeout(400000)
        pg.add_init_script(SEEDED)
        pg.goto(f'http://127.0.0.1:{port}/mat/hm-mat-a4.json')
        pg.set_content('<p id="status"></p><p id="prog"></p>')
        pg.add_script_tag(content='\n'.join(open(os.path.join(ROOT, d, f), encoding='utf-8').read() for d, f in (('web/measure', 'measure.js'), ('web/measure', 'side.js'), ('web/measure', 'lean.js'), ('tools/lab', 'edge_lab.js'))))
        try: out = pg.evaluate(RUN, ['/' + os.path.relpath(scan, ROOT).replace(os.sep, '/') + '/', count])
        except Exception as e: out = {'error': str(e).splitlines()[0][:160]}
        b.close()
    return out


def main():
    args, hands, count = sys.argv[1:], [], 9
    while args:
        a = args.pop(0)
        if a == '--hand': hands.append((args.pop(0), json.load(open(args.pop(0), encoding='utf-8')), []))
        elif a == '--frames': count = int(args.pop(0))
        elif hands: hands[-1][2].append(os.path.abspath(a))
        else: sys.exit(__doc__)
    if not hands: sys.exit(__doc__)
    with ProcessPoolExecutor(min(6, os.cpu_count() or 2)) as ex: done = {s: ex.submit(run, (s, count)) for _, _, scans in hands for s in scans}
    good = {s: f.result() for s, f in done.items()}
    for name, real, scans in hands:
        rs = [(s, good[s]) for s in scans]
        for s, r in rs:
            if 'error' in r: print(name, os.path.basename(s), 'left out:', r['error'])
        rs = [(s, r) for s, r in rs if 'error' not in r]
        if len(rs) < 2: continue
        usual = {(w, f, k): median([v for v in (r['ways'][w].get(f, {}).get(k) for _, r in rs) if v] or [0]) for w in WAYS for f in FOUR for k in ('mid', 'base')}
        print(f"\nHAND {name}, {len(rs)} scans. Width between scans: sd in mm, and circumference / (pi x width): mean, sd")
        for k, tape in (('mid', '_circ2'), ('base', '_circ')):
            for w in WAYS:
                cells = []
                for f in FOUR:
                    v = [x for x in (r['ways'][w].get(f, {}).get(k) for _, r in rs) if x]
                    if len(v) < 2: cells.append(f'{f}: -'); continue
                    c = [real[f + tape] / 3.14159 / x for x in v] if real.get(f + tape) else None
                    cells.append(f"{f}: {stdev(v):.2f} n {len(v)}" + (f" ({mean(c):.3f}, {stdev(c):.3f})" if c else '') + f" against now {usual[w, f, k] - usual['now', f, k]:+.2f}")
                print(f'  {k:4} {w:5}', ' | '.join(cells))
        print('  scan by scan: table and skin (L a b), blur px, how far apart their hues are (sine; from 0.3 on equal and table are their own, below as now), and the middle segments against this hand\'s usual width, mean of the four fingers, mm, by', ' / '.join(WAYS))
        for s, r in sorted(rs, key=lambda x: x[1]['table'][0]):
            d = []
            for w in WAYS:
                v = [r['ways'][w][f]['mid'] - usual[w, f, 'mid'] for f in FOUR if r['ways'][w].get(f) and r['ways'][w][f]['mid']]
                d.append(f'{mean(v):+.2f}' if v else '-')
            print(f"    {os.path.basename(s)} table {r['table']} skin {r['skin']} blur {r['blur']} hue apart {r['apart']:.2f}  {' / '.join(d)}")
        for s, r in rs:
            if 'lean' not in r['ways']['now']: continue
            print('  leaned', os.path.basename(s))
            for w in WAYS:
                q = r['ways'][w]['lean']
                print(f'    {w:5}', ' | '.join(f"{f}: {q['mid'][f][0]:.2f} roll {q['mid'][f][2]:+.2f}" + (f" circ {q['mid'][f][1] - real[f + '_circ2']:+.1f}" if real.get(f + '_circ2') else '') if f in q['mid'] else f"{f}: {q['why'].get(f, '-')}" for f in FOUR),
                      ' outline/width 20-45 mm, thumb side, little side:', ' '.join(f"{f} {v.get('1') and round(v['1'], 2)} {v.get('-1') and round(v['-1'], 2)}" for f, v in q['shares'].items() if v and f in FOUR))


if __name__ == '__main__':
    main()
