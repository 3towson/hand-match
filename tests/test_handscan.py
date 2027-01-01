"""web/measure/handscan.js on simulated hands whose true shape is known (tests/sim_hand.js), and the 3D hand built from what it found.

    python tests/test_handscan.py              # 4 hands, about a minute
    python tests/test_handscan.py --pictures scans/_out   # also pictures of the finished hands: nobody's, so they may be looked at

What must hold: the outline of palm and wrist, the places where the fingers start, their tips and the height of the palm are those of the simulated
hand; the 3D hand takes all of it over, keeps its measured sizes, and its own outline from above lies on the simulated one; a finger bent to one side stays
bent on the 3D hand; a sleeve does not become part of the wrist; a palm that cannot be right is not used; no measured value changes. The simulated LiDAR and light are a guess: this checks the geometry,
not a real hand. Needs playwright. Exit code 1 on a failure.
"""
import json, os, sys
from concurrent.futures import ThreadPoolExecutor

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from test_engine import SEEDED, serve  # noqa: E402

FRAMES = 7
ONE_FRAME = """n => { const s = window.__sim ||= {}; if (!s.p) { s.p = SIM.cases(1, {spread: 30, curl: 4}, n)[0]; s.h = SIM.build(s.p); s.R = SIM.rng(s.p.seed); s.rs = []; s.bad = []; }
  const f = SIM.render(s.h, {...SIM.camera(s.R), tilt: 3}, s.R), r = measureFrame(f.img, f.W, f.H, f.depth, null, f.K, f.lm, true);
  if (r.reject) { s.bad.push(r.reject); return; } Object.assign(r, {lm: f.lm, depthW: f.depth.w, depthH: f.depth.h, }); s.rs.push(r); }"""
RESULT = r"""() => {
  const s = window.__sim, out = {bad: s.bad, frames: s.rs.length}, sum = summarize(s.rs, true), shape = fingerShape(s.rs, sum), before = JSON.stringify([sum, shape]);
  HandScan.add(shape, sum, s.rs);
  const q = shape.palm; out.same = before === JSON.stringify([sum, Object.fromEntries(Object.entries(shape).filter(([k]) => k !== 'palm'))]); if (!q) return out;
  // the true hand in the same frame: from the middle of the wrist at the crease to the middle finger's knuckle
  const {cones, J, tips, p} = s.h, inside = (x, y) => cones.some(c => { const dx = c.b[0] - c.a[0], dy = c.b[1] - c.a[1], l = dx * dx + dy * dy; for (let k = 0; k <= 1.0001; k += 0.05) if (Math.hypot(x - c.a[0] - dx * k, y - c.a[1] - dy * k) < c.ra + (c.rb - c.ra) * k) return true; return false; });
  const edge = (x, y, ux, uy) => { let d = 0; while (d < 140 && inside(x + ux * d, y + uy * d)) d += 0.1; return d; }, O = [(edge(0, -7, 1, 0) - edge(0, -7, -1, 0)) / 2, 0], l = Math.hypot(J[9][0] - O[0], J[9][1]), z = [(J[9][0] - O[0]) / l, J[9][1] / l], x = [z[1], -z[0]];
  const to = v => [O[0] + v[0] * x[0] + v[1] * z[0], O[1] + v[0] * x[1] + v[1] * z[1]], from = v => { const a = v[0] - O[0], b = v[1] - O[1]; return [a * x[0] + b * x[1], a * z[0] + b * z[1]]; };
  out.sides = []; for (const [at, a, b] of q.sides) for (const [i, v] of [[-1, a], [1, b]]) if (v != null && !(i > 0 && q.web && Math.abs(at - q.web[1]) < 5)) { const m = (q.bases.index.x + q.bases.little.x) / 2 * Math.min(1, Math.max(0, at / q.bases.index.z)), t = to([m, at]); out.sides.push(+(Math.abs(v - m) - edge(t[0], t[1], i * x[0], i * x[1])).toFixed(2)); }
  out.bases = ['index', 'middle', 'ring', 'little'].map((f, i) => { const t = from(J[5 + 4 * i]); return +(q.bases[f].x - t[0]).toFixed(2); });
  out.tips = ['index', 'middle', 'ring', 'little'].map(f => { const g = tips[f], t = from([g.pts[3][0] + g.u[0] * g.R[3], g.pts[3][1] + g.u[1] * g.R[3]]), b = q.bases[f], a = b.out * Math.PI / 180, k = [b.x + Math.sin(a) * b.len, b.z + Math.cos(a) * b.len]; return +Math.hypot(k[0] - t[0], k[1] - t[1]).toFixed(2); });
  const top = (X, Y) => { let h = 0; for (const c of cones) for (let k = 0; k <= 1.0001; k += 0.04) { const r = c.ra + (c.rb - c.ra) * k, d = Math.hypot(X - c.a[0] - (c.b[0] - c.a[0]) * k, Y - c.a[1] - (c.b[1] - c.a[1]) * k); if (d < r) h = Math.max(h, c.a[2] + (c.b[2] - c.a[2]) * k + Math.sqrt(r * r - d * d)); } return h; };
  const e = q.heights.filter(([a, b]) => Math.abs(a) < 30 && b < 75).map(([a, b, h]) => h - top(...to([a, b])));  out.heights = [e.length, e.reduce((a, b) => a + b, 0) / e.length, Math.sqrt(e.reduce((a, b) => a + b * b, 0) / e.length)];
  const v = {summary: sum, shape}, h = Hand3D.build(v), mesh = Hand3D.surface(h), m = Hand3D.measure(h, mesh), P = mesh.positions, base = mesh.pose.base.middle[2]; out.from = [h.from.outline, h.from.relief, h.from.index.knuckle]; out.sizes = [m.length - h.length, m.width - h.width];
  // the finished hand from above on the true one: how far each point of its outline is from the true outline (both as places on a 1 mm grid)
  const N = 260, at = (a, b) => (Math.round(b) + 40) * N + Math.round(a) + 110, mine = new Uint8Array(N * N), real = new Uint8Array(N * N), I = mesh.index, stretch = q.bases.middle.z / base;
  for (let i = 0; i < I.length; i += 3) { const t = [0, 1, 2].map(k => [P[3 * I[i + k]], P[3 * I[i + k] + 2]]); for (let a = 0; a <= 4; a++) for (let b = 0; b <= 4 - a; b++) { const u = [0, 1].map(c => t[0][c] + (t[1][c] - t[0][c]) * a / 4 + (t[2][c] - t[0][c]) * b / 4); mine[at(...u)] = 1; } }
  for (let b = -28; b < 205; b++) for (let a = -100; a < 140; a++) if (inside(...to([a, b]))) real[at(a, b)] = 1;
  const rim = g => { const r = []; for (let b = 16; b < 240; b++) for (let a = 1; a < N - 1; a++) { const k = b * N + a; if (g[k] && !(g[k - 1] && g[k + 1] && g[k - N] && g[k + N])) r.push([a, b]); } return r; }, A = rim(real).filter(p => p[1] > 20), B = rim(mine), e2 = A.map(p => Math.sqrt(Math.min(...B.map(q => (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2)))).sort((a, b) => a - b); out.over = [e2.reduce((a, b) => a + b, 0) / e2.length, e2[Math.floor(0.9 * e2.length)]];
  // the ring finger's outline moved to one side, more towards the tip: the 3D finger leans as much
  const w = JSON.parse(JSON.stringify(v)); w.shape.palm.bases.ring.edges = w.shape.palm.bases.ring.edges.map(([d, a, b]) => { const s = d < 30 ? 2 * (1 - d / 30) : 0; return [d, a + s, b - s]; }); const lean = x => { const m = Hand3D.surface(Hand3D.build(x)), b = m.pose.bones.ring[2], v = []; for (let i = 0; i < m.positions.length; i += 3) { const q = [0, 1, 2].map(c => m.positions[i + c] - b.o[c]), z = q[0] * b.d[0] + q[1] * b.d[1] + q[2] * b.d[2], c = q[0] * b.s[0] + q[1] * b.s[1] + q[2] * b.s[2]; if (Math.abs(z - (b.len - 10)) < 1.5 && Math.abs(c) < 14 && Math.abs(q[1]) < 14) v.push(c); } return (Math.max(...v) + Math.min(...v)) / 2; }; out.lean = lean(w) - lean(v);
  // a sleeve that begins 6 mm up the arm and stands 9 mm out on both sides, told by sum._cover as measure.js does: the wrist stays that of the bare hand
  const cloth = s.rs.map(r => { const g = {...r, mask: r.mask.slice(), m: r.m}, [a, b] = [r.lm[0], r.lm[9]], l = Math.hypot(a[0] - b[0], a[1] - b[1]), u = [(a[0] - b[0]) / l, (a[1] - b[1]) / l], mm = (r.dist - 20) / r.K[0]; for (let y = 0; y < r.roi.mh; y++) for (let x = 0; x < r.roi.mw; x++) { const p = [r.roi.X0 + (x + 0.5) / r.roi.s - a[0], r.roi.Y0 + (y + 0.5) / r.roi.s - a[1]]; if ((p[0] * u[0] + p[1] * u[1]) * mm > 6 && Math.abs(p[0] * u[1] - p[1] * u[0]) * mm < 44) g.mask[y * r.roi.mw + x] = 1; } return g; });
  out.sleeve = [undefined, 6].map(cover => { const w = {shape: JSON.parse(JSON.stringify(shape)), summary: {...sum, _cover: cover}}; delete w.shape.palm; HandScan.add(w.shape, w.summary, cloth); const c = Hand3D.build(w), wide = h => { const p = Hand3D.pose(h), reach = i => { let d = 0; while (d < 60 && [-18, -10, -2, 5].some(y => Hand3D.distance(p, [i * d, y, -14]) < 0)) d += 0.1; return d; }; return reach(1) + reach(-1); }; return [c.from.outline, wide(c) - wide(h)]; });
  // a palm that cannot be right
  const wrong = [w => { w.sides.forEach(r => { if (r[1] != null) r[1] *= 1.6; }); }, w => { w.bases.middle.z = 20; }, w => { w.sides = w.sides.slice(0, 5); }, w => { delete w.bases; }].map(f => { const w = JSON.parse(JSON.stringify(v)); f(w.shape.palm); return Hand3D.build(w).from.outline; }); out.wrong = wrong.join();
  out.value = v; return out;
}"""


# What the wrist line and holes in the depth do. lines: how dark the lines are drawn; holes: [where on the way from the wrist to the middle knuckle, how many depth points wide]
LINES = """([lines, frames, holes]) => {
  const p = SIM.cases(1, {spread: 25, curl: 2, crease: 0.24, crease2: 0, ...lines}, 0)[0], h = SIM.build(p), R = SIM.rng(p.seed), sets = [null, ...holes].map(() => []);
  for (let i = 0; i < frames; i++) { const f = SIM.render(h, SIM.camera(R), R), {w, h: tall, data} = f.depth;
    [null, ...holes].forEach((hole, k) => { const d = data.slice(); if (hole) { const [t, n] = hole, q = lerp2(f.lm[0], f.lm[9], t), x = Math.floor(q[0] / f.W * w), y = Math.floor(q[1] / f.H * tall), a = n >> 1; for (let b = -a; b <= a; b++) for (let c = -a; c <= a; c++) d[(y + b) * w + x + c] = 0; }
      const r = measureFrame(f.img, f.W, f.H, {w, h: tall, data: d}, null, f.K, f.lm, true); if (!r.reject) sets[k].push(Object.assign(r, {lm: f.lm, depthW: w, depthH: tall})); }); }
  const sums = sets.map(rs => summarize(rs, true)), shape = fingerShape(sets[0], sums[0]); HandScan.add(shape, sums[0], sets[0]);
  const four = ['index', 'middle', 'ring', 'little'], wide = four.map(f => sums[0][f + '_width'].median - h.truth[f + '_width']), spot = four.map(f => shape[f].base - h.base[f]);
  return {wide, spot, thumb: sums[0]._thumb_base - h.base.thumb, off: sums[0]._hl_flat - h.truth.hand_length, own: sets[0].map(r => r.m._hl_crease).filter(x => x != null).map(x => x - sums[0]._hl_flat), averaged: !!sums[0]._crease.averaged, palm: !!shape.palm, drawn: [r => r, r => ({...r, m: {...r.m, _hl_crease: 6 + sums[0]._hl_flat}})].map(f => creaseLines(f(sets[0][0]), sums[0]).filter(l => /^Len/.test(l[2])).map(l => +l[2].slice(4) - sums[0]._hl_flat)), longer: sums.slice(1).map(s => s.hand_length.median - sums[0].hand_length.median)};
}"""


def one(n):
    from playwright.sync_api import sync_playwright
    with sync_playwright() as p:
        b = p.chromium.launch(); pg = b.new_page(); errors = []
        pg.on('pageerror', lambda e: errors.append(str(e)[:300])); pg.add_init_script(SEEDED); pg.route('**/cdn.jsdelivr.net/**', lambda r: r.abort())
        port = serve(); pg.goto(f'http://127.0.0.1:{port}/index.html')
        for f in ('tests/sim_hand.js', 'web/hand3d/hand3d.js'):
            pg.add_script_tag(url=f'/{f}')
        if isinstance(n, list):
            r = pg.evaluate(LINES, n)
        else:
            for _ in range(FRAMES):
                pg.evaluate(ONE_FRAME, n)
            r = pg.evaluate(RESULT)
        b.close()
        return n, r, errors


def pictures(folder, made):
    from playwright.sync_api import sync_playwright
    os.makedirs(folder, exist_ok=True)
    with sync_playwright() as p:
        b = p.chromium.launch(args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']); port = serve()
        for n, v in made:
            pg = b.new_page(viewport={'width': 1500, 'height': 1000}); pg.add_init_script(f"sessionStorage.setItem('hand', {json.dumps(json.dumps({**v, 'source': 'scan'}))});")
            pg.route('**/fonts.googleapis.com/**', lambda r: r.abort()); pg.goto(f'http://127.0.0.1:{port}/hand3d.html'); pg.wait_for_function('() => window.__hand', timeout=40000); pg.wait_for_timeout(700)
            for view in ('palm', 'start'):
                pg.evaluate('v => window.__hand.look(v)', view); pg.wait_for_timeout(200); pg.locator('#view').screenshot(path=os.path.join(folder, f'sim-{n}-{view}.png'))
            pg.close()
        b.close()


def main():
    fails = []

    def check(ok, text):
        print(('ok   ' if ok else 'FAIL ') + text)
        if not ok:
            fails.append(text)
    size = lambda v: sum(abs(x) for x in v) / len(v)
    with ThreadPoolExecutor(2) as ex:
        made, lines = [], ex.map(one, ([{'palmLine': 0.16}, 6, []], [{'crease': 0.012}, 8, []], [{}, 6, [[0.34, 3], [0.34, 9], [0.02, 3]]]))
        for n, r, errors in ex.map(one, (0, 1, 3, 4)):
            who = f'simulated hand {n}'
            check(not errors, f'{who}: no page errors {errors or ""}')
            check(r['same'], f'{who}: no measured value changed')
            if 'sides' not in r:
                check(False, f'{who}: the palm was not read ({r["frames"]} frames measured, refused: {r["bad"]})')
                continue
            check(size(r['sides']) < 1 and max(map(abs, r['sides'])) < 3, f'{who}: outline of palm and wrist {size(r["sides"]):.2f} mm off on average, {max(map(abs, r["sides"])):.1f} at most ({len(r["sides"])} places)')
            check(max(map(abs, r['bases'])) < 2.5 and max(r['tips']) < 3, f'{who}: where the fingers start at most {max(map(abs, r["bases"])):.1f} mm off, where they end {max(r["tips"]):.1f}')
            check(abs(r['heights'][1]) < 2 and r['heights'][2] < 3, f'{who}: height of the palm {r["heights"][1]:+.1f} mm on average, {r["heights"][2]:.1f} (rms) at {r["heights"][0]} places')
            check(r['from'] == ['scan'] * 3 and max(map(abs, r['sizes'])) < 1, f'{who}: the 3D hand uses it, length {r["sizes"][0]:+.2f}, width {r["sizes"][1]:+.2f}')
            check(r['over'][0] < 1.6 and r['over'][1] < 4, f'{who}: the finished hand from above {r["over"][0]:.2f} mm off the true outline on average, 90% within {r["over"][1]:.1f}')
            check(0.8 < r['lean'] < 2, f'{who}: a fingertip leaning 1.3 mm to one side leans {r["lean"]:.1f} on the 3D hand')
            # these hands have wide, straight wrists, unlike people: a hidden one is guessed up to 4 mm too narrow (1.5 at most on painted copies of real scans)
            check(r['sleeve'][1][0] == 'scan' and abs(r['sleeve'][1][1]) < 6 and r['sleeve'][0][0] == 'estimate', f'{who}: with a sleeve the hand keeps its own form, the wrist {r["sleeve"][1][1]:+.1f} mm off (without knowing of it: usual palm)')
            check(r['wrong'] == ','.join(['estimate'] * 4), f'{who}: a palm that cannot be right is not used ({r["wrong"]})')
            made.append((n, r['value']))
        (_, palm, e1), (_, faint, e2), (_, holes, e3) = lines
        check(not e1 + e2 + e3, f'wrist lines and holes: no page errors {e1 + e2 + e3 or ""}')
        check(abs(palm['off']) < 2 and palm['own'] and max(map(abs, palm['own'])) < 2 and palm['palm'], f'a line of the palm two thirds as dark: length {palm["off"]:+.1f} mm, the frames show the same line ({max(map(abs, palm["own"]), default=99):.1f} apart), own palm: {palm["palm"]}')
        check(faint['averaged'] and abs(faint['off']) < 2 and faint['palm'], f'a crease only the frames together show: length {faint["off"]:+.1f} mm, own palm: {faint["palm"]}')
        check(all(len(d) == 1 and abs(d[0]) < 1 for x in (palm, faint, holes) for d in x['drawn']), f'the picture shows the crease that the frames chose, also from a frame that saw another or none {[x["drawn"] for x in (palm, faint, holes)]}')
        check(max(map(abs, holes['spot'])) < 2 and max(map(abs, holes['wide'])) < 0.8, f'base of the fingers, 10 mm above the web: found within {max(map(abs, holes["spot"])):.1f} mm, its width within {max(map(abs, holes["wide"])):.1f}')
        check(abs(holes['thumb']) < 3, f'base of the thumb, 10 mm above the web beside it: {holes["thumb"]:+.1f} mm along the thumb')
        check(max(map(abs, holes['longer'])) < 0.5, f'holes in the depth of the palm: the hand gets {", ".join(f"{x:+.1f}" for x in holes["longer"])} mm longer')
        if '--pictures' in sys.argv:
            pictures(sys.argv[sys.argv.index('--pictures') + 1], made)
    print('all passed' if not fails else f'{len(fails)} failed')
    sys.exit(1 if fails else 0)


if __name__ == '__main__':
    sys.stdout.reconfigure(encoding='utf-8')
    main()
