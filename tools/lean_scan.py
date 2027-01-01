"""Finger thickness from leaned frames (web/lean.js) on real scans that have some, whatever they were taken for.

    python tools/lean_scan.py scans/<scan> ... [--real real.json] [--from 20] [--pictures <folder>]

Frames under 10 degrees are the view from above, those of --from degrees and more the leaned ones (a scan made for it says so itself: 'lean' in the manifest). Prints, per finger and spot,
thickness over width from both sides, from the thumb's side and from the little finger's side alone, and the circumference against --real ({"index_circ": mm, "index_circ2": mm, ...}; circ:
1 cm above the web, circ2: the middle of the middle segment; differences only), next to the one from the width alone. --pictures draws the outlines that were measured on every leaned frame:
they show a hand and stay on this computer (scans/ is git-ignored).
"""
import argparse, json, os, re, sys
from concurrent.futures import ProcessPoolExecutor

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from test_engine import ROOT, SEEDED, serve  # noqa: E402

RUN = '''async ([base, from, pictures]) => {
  const man = await (await fetch(base + 'manifest.json')).json(), W = man.image.w, H = man.image.h, cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const g = cv.getContext('2d', {willReadFrequently: true}), up = [], lean = [], bad = [], shots = [], marked = man.frames.some(f => f.lean);
  for (const fr of man.frames) {
    const bmp = await createImageBitmap(await (await fetch(base + fr.jpg)).blob()); g.drawImage(bmp, 0, 0, W, H);
    const d = new Float32Array(await (await fetch(base + fr.depth)).arrayBuffer()).map(x => x * 1000), conf = fr.conf ? {w: man.depth.w, h: man.depth.h, data: new Uint8Array(await (await fetch(base + fr.conf)).arrayBuffer())} : null;
    const r = measureFrame(g.getImageData(0, 0, W, H).data, W, H, {w: man.depth.w, h: man.depth.h, data: d}, conf, fr.K, fr.lm, true, {lean: true});
    if (r.reject) { bad.push(r.reject); continue; }
    r.mask = r.height = null; r.lm = fr.lm; r.K = fr.K; r.pl = r.pl || r.plane;
    if (marked ? !fr.lean : r.tilt < 10) up.push(r); else if (marked || r.tilt >= from) { lean.push(r);
      if (pictures) { g.lineWidth = 2; for (const [f, a] of [...Object.entries(r.m._along || {}), ['thumb', r.m._thumb_along]]) if (a) for (const [p, q] of a.lines) { g.strokeStyle = '#f5c400'; g.beginPath(); g.moveTo(...p); g.lineTo(...q); g.stroke(); }
        shots.push([r.tilt, cv.toDataURL('image/jpeg', 0.8)]); } }
  }
  if (!up.length) return {error: 'no frame from above', bad};
  const sum = summarize(up, true), shape = fingerShape(up, sum); middleSpots(sum, shape);
  const beside = r => r.m._along && Object.values(r.m._along).map(a => a && a.widths.length && a.widths[a.widths.length >> 1][2]).find(x => x != null), sides = {both: lean, thumb: lean.filter(r => beside(r) > 0), little: lean.filter(r => beside(r) < 0)}, out = {}, why = {};
  const at = (list, d) => { const i = list.findIndex(p => p[0] >= d); return i < 0 ? null : i ? list[i - 1][1] + (list[i][1] - list[i - 1][1]) * (d - list[i - 1][0]) / (list[i][0] - list[i - 1][0]) : list[0][1]; };
  for (const [name, frames] of Object.entries(sides)) { const s = leanSide(up, frames, shape, name === 'both' ? why : {}); if (!s) continue;
    for (const [f, q] of Object.entries(s.fingers)) for (const spot of ['base', 'mid']) if (q[spot] && q[spot].thickness) (out[f + ' ' + spot] = out[f + ' ' + spot] || {})[name] = {w: q[spot].width, t: q[spot].thickness, est: q[spot].est, sets: q.sets, roll: q.roll}; }
  // every leaned picture by itself, as shares of what is seen from above: how far beside the finger the phone was, how far towards its tip, the finger's end to its second crease (as measured, and with
  // the crease on top of the finger), the two knuckles, the outline
  const rows = [], mids = (v) => v.length ? median(v) : null, own = {};
  const long = a => a && a.creases && a.creases[1] ? a.creases[1].d : null;
  for (const f of ['index', 'middle', 'ring', 'little']) own[f] = {d: mids(up.map(r => long(r.m._along && r.m._along[f])).filter(Boolean)), m: mids(up.map(r => r.m._along && r.m._along[f] && r.m._along[f].middle).filter(Boolean)), c: mids(up.map(r => { const a = r.m._along && r.m._along[f]; return a && a.creases && a.creases[0] && a.creases[0].d; }).filter(Boolean))};
  const span = mids(up.map(r => r.m._span).filter(Boolean));
  for (const r of lean) { const row = {tilt: Math.round(r.tilt), span: r.m._span && +(r.m._span / span).toFixed(3)};
    for (const f of ['index', 'middle', 'ring', 'little']) { const a = r.m._along && r.m._along[f]; if (!a) continue; const at = a.widths[a.widths.length >> 1], [q1, q2] = a.lines[a.lines.length >> 1], q = lerp2(q1, q2, 0.5), k = r.K, c = to3d(q, FH[f], k, r.pl);
      const t = sub(to3d(a.tip, FH[f], k, r.pl), c), l = norm(t), toTip = -dot(c, t) / l, high = Math.abs(dot(c, r.pl.n));
      row[f] = {beside: Math.round(at[2]), along: Math.round(Math.atan2(toTip, high) * 180 / Math.PI), d: long(a) && +(long(a) / own[f].d).toFixed(3), first: a.creases && a.creases[0] && +(a.creases[0].d / own[f].c).toFixed(3), m: a.middle && +(a.middle / own[f].m).toFixed(3), w: +median(a.widths.filter(x => x[0] >= 15 && x[0] <= 45).map(x => { const s = shape[f].widths.find(p => p[0] === x[0]); return s ? x[1] / s[1] : null; }).filter(Boolean)).toFixed(3)}; }
    rows.push(row); }
  const wide = {}; for (const f of ['index', 'middle', 'ring', 'little']) for (const spot of ['base', 'mid']) { const w = sum[f + (spot === 'base' ? '_width' : '_width2')]; if (w) wide[f + ' ' + spot] = w.median; }
  const ellipse = {}; for (const [k, v] of Object.entries(out)) for (const [n, q] of Object.entries(v)) q.c = ramanujan((k.startsWith('thumb') ? q.w : wide[k] || q.w) / 2, q.t / 2);
  const shares = {}; for (const [name, side] of [['thumb', 1], ['little', -1]]) for (const f of ['index', 'middle', 'ring', 'little']) { const v = {}; for (const r of sides[name]) for (const [d, w, q] of (r.m._along[f] || {widths: []}).widths) { const a = shape[f] && shape[f].widths.find(p => p[0] === d); if (a) (v[d] = v[d] || []).push([w / a[1], q]); }
    shares[name + ' ' + f] = Object.entries(v).map(([d, x]) => `${d}:${median(x.map(y => y[0])).toFixed(2)}@${Math.round(median(x.map(y => y[1])))}`).join(' '); }
  return {n: [up.length, sides.thumb.length, sides.little.length], tilts: lean.map(r => Math.round(r.tilt) * Math.sign(beside(r) || 0)), out, wide, k: CIRC_K, bad, shots, shares, why, rows}; }'''


def run(job):
    scan, start, pictures = job
    from playwright.sync_api import sync_playwright
    port = serve()
    with sync_playwright() as p:
        exe = os.environ.get('CHROME')
        b = p.chromium.launch(executable_path=exe) if exe else p.chromium.launch()
        pg = b.new_page(); pg.set_default_timeout(400000)
        pg.add_init_script(SEEDED)
        pg.goto(f'http://127.0.0.1:{port}/mat/hm-mat-a4.json')
        pg.set_content('<p id="status"></p><p id="prog"></p>')
        pg.add_script_tag(content='\n'.join(open(os.path.join(ROOT, 'web', f), encoding='utf-8').read() for f in ('measure.js', 'side.js', 'lean.js')))
        out = pg.evaluate(RUN, ['/' + os.path.relpath(scan, ROOT).replace(os.sep, '/') + '/', start, pictures])
        b.close()
    return scan, out


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('scans', nargs='+'); ap.add_argument('--real'); ap.add_argument('--from', dest='start', type=float, default=20); ap.add_argument('--pictures'); ap.add_argument('--frames', action='store_true', help='every leaned picture by itself')
    a = ap.parse_args()
    real = json.load(open(a.real, encoding='utf-8')) if a.real else {}
    with ProcessPoolExecutor(min(4, len(a.scans))) as ex: res = list(ex.map(run, [(os.path.abspath(s), a.start, bool(a.pictures)) for s in a.scans]))
    for scan, r in res:
        name = os.path.basename(scan)
        if 'error' in r: print(name, r['error'], r['bad'][:3]); continue
        print(f"{name}: {r['n'][0]} from above, {r['n'][1]} from the thumb's side, {r['n'][2]} from the little finger's {r['tilts']}{' refused: ' + str(r['bad'][:4]) if r['bad'] else ''}")
        for k, v in r['out'].items():
            f, spot = k.split(); want = real.get(f + ('_circ' if spot == 'base' else '_circ2')); w = r['wide'].get(k)
            alone = 3.14159 * r['k'] * w if w else None
            cell = lambda q: f"{q['t'] / q['w']:.2f}{'*' if q['est'] else ' '}" + (f" {q['c'] - want:+5.1f}" if want else f" {q['c'] - alone:+5.1f}~" if alone else '')
            print(f"   {k:12}" + '  '.join(f'{n}: {cell(v[n]) if n in v else "-":14}' for n in ('both', 'thumb', 'little')) + (f'  width alone {alone - want:+5.1f}' if want and alone else '') + f"  roll {v.get('both', {}).get('roll')}")
        if r['why']: print('      not used:', r['why'])
        for k, v in r['shares'].items():
            if v: print(f'      outline/width {k:14} {v}')
        if a.frames:
            print('      picture by picture, shares of from above: degrees beside the finger / towards its tip, end to second crease (the same with the crease on top of the finger), end to first crease, outline')
            for q in r['rows']: print(f"      {q['tilt']:3} knuckles {q['span']}  " + '  '.join(f"{f}: {c['beside']:+3}/{c['along']:+3} {c['d']} ({c['m']}) {c['first']} w {c['w']}" for f, c in q.items() if isinstance(c, dict)))
        if a.pictures:
            import base64
            os.makedirs(a.pictures, exist_ok=True)
            for i, (t, url) in enumerate(r['shots']): open(os.path.join(a.pictures, f'{name}-{i:02}-{t:.0f}.jpg'), 'wb').write(base64.b64decode(url.split(',')[1]))
    print("thickness/width and circumference minus the real one, mm (~ minus the width's own, no real one given; * worked out, not seen there)")


if __name__ == '__main__':
    main()
