"""Check what a scan on a sheet of A4 (no LiDAR) takes its hand length and hand width from, in a headless browser.

    python tools/test_crease.py

First the wrist crease (creaseTogether in web/measure.js) on made-up wrists: an arm that widens into the palm, with dark lines at known
places. The crease must be found faint, bent and leaning; a darker line of the palm, a second fold farther up the arm, a shadow's edge
and a sleeve must not pass for it; without a crease there must be no hand length, and rounds that do not show one count for nothing.
Then the knuckles (KNUCKLE_PAST_WEB) on simulated hands (tools/sim_hand.js): with the tracked knuckles 10 mm nearer the fingertips, as an
iPhone XR gives them, hand width must stay what it is, and with the tracked fingertips 10 mm farther back the middle finger must not get
shorter. No scan, no internet, under half a minute. Exit code 1 on a failure.
"""
import os, sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from test_engine import SEEDED, serve  # noqa: E402

# A round of n pictures of a wrist whose palm begins at 180 mm. lines: [mm from the fingertip in the arm's middle, darkness, lean and bow to the little finger's side, lean and bow to the
# thumb's side, width]; slim: the arm's width; step: [mm, how much darker from there on]; bare: mm of bare arm past the tracked wrist point; dim, noise: the light
WRIST_JS = '''({lines = [], n = 12, slim = 54, step = null, bare = 46, noise = 0.03, off = 0}) => {
  const S = WRIST.along, nx = 2 * WRIST.half + 1, wob = a => (Math.random() - 0.5) * a, texture = Array.from({length: 4000}, () => wob(1));
  return Array.from({length: n}, () => {
    const wrist = 164 + wob(3), from = Math.round((wrist - WRIST.palm) / S) * S, nL = Math.round((WRIST.palm + bare) / S) + 1, lab = new Float32Array(nL * nx * 3), on = new Uint8Array(nL * nx), at = wob(0.8);
    for (let i = 0; i < nL; i++) for (let j = 0; j < nx; j++) {
      const L = from + i * S - at + off, x = j - WRIST.half, wide = slim + (L < 178 ? Math.min(24, (178 - L) * 1.6) : (L - 178) * 0.05), o = i * nx + j;
      if (Math.abs(x) > wide / 2) continue;
      let l = 0.25 * (1 + 0.15 * Math.sin(L / 9)) * (1 - 0.25 * (2 * x / wide) ** 4);
      for (const [L0, dark, a = 0, b = 0, c = 0, d = 0, w = 0.6] of lines) { const y = x < 0 ? L0 + a * x + b * x * x : L0 + c * x + d * x * x; l *= 1 - dark * Math.exp(-((L - y) ** 2) / 2 / w / w); }
      if (step) l *= 1 - step[1] / (1 + Math.exp(-(L - step[0]) / 0.4));
      l *= 1 + noise * (wob(1) + 0.4 * texture[(Math.round(L * 2) * 37 + Math.round(x) * 101 + 40000) % 4000]);
      on[o] = 1; lab[o * 3] = 116 * Math.cbrt(l) - 16; lab[o * 3 + 1] = 18; lab[o * 3 + 2] = 20;
    }
    return {from, nL, nx, lab, on, wrist};
  });
}'''
SAME = 'let seed = 77; Math.random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;'          # the same noise every time the test runs
FIND = f'''opt => {{ {SAME} const c = creaseTogether(({WRIST_JS})(opt)); return c && c.L; }}'''
SUM = f'''opt => {{ {SAME} const make = {WRIST_JS}; const one = o => summarize(make(o).map(w => {{ const own = creaseTogether([w]); return {{tilt: 2, m: {{hand_length: 170, hand_width: 80, _wrist: w, ...(own ? {{_hl_crease: own.L}} : {{}})}}}}; }}), true);
  const s = combineRounds(opt.map(one)); renderTable(s); return {{L: s.hand_length && s._hl_flat, tape: s.hand_length && s.hand_length.median, W: s.hand_width && s.hand_width.median, used: !!s._crease.used, table: document.getElementById('tb').textContent}}; }}'''
# a simulated hand measured from above against the known table: as it is, with the tracked knuckles moved to the fingertips, and with the tracked fingertips moved back
KNUCKLES = f'''n => {{ {SAME} ''' + '''const p = SIM.cases(1, {}, n)[0], h = SIM.build(p), R = SIM.rng(p.seed), out = [];
  for (let k = 0; k < 3; k++) {
    const f = SIM.render(h, SIM.camera(R), R), r0 = measureFrame(f.img, f.W, f.H, f.depth, null, f.K, f.lm, true); if (r0.reject) continue;
    const at = (mm, which = [5, 9, 13, 17], to = 1) => { const lm = f.lm.map(q => [...q]); for (const i of which) { const u = unit2(v2(lm[i], lm[i + to])), px = 1 / dist3(to3d(lm[i], 8, f.K, r0.plane), to3d([lm[i][0] + u[0], lm[i][1] + u[1]], 8, f.K, r0.plane)); lm[i] = [lm[i][0] + u[0] * mm * px, lm[i][1] + u[1] * mm * px]; }
      const r = measureFrame(f.img, f.W, f.H, null, null, f.K, lm, true, {plane: r0.plane}); return r.reject ? {reject: r.reject} : {W: r.m.hand_width, raw: r.m._hw_raw, L: r.m._hl_crease, F: r.m.middle_length}; };
    out.push({as: at(0), moved: at(10), tips: at(10, [8, 12, 16, 20], -1), lidar: r0.m._hw_raw, W: h.truth.hand_width, L: h.truth.hand_length});
  }
  return out; }'''


def main():
    from playwright.sync_api import sync_playwright
    port, fails = serve(), []

    def check(ok, what):
        print(('ok   ' if ok else 'FAIL ') + what, flush=True)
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
        pg.wait_for_function('() => typeof creaseTogether === "function"')
        pg.add_script_tag(url=f'http://127.0.0.1:{port}/tools/sim_hand.js')

        bent = [180, 0.12, 0.1, 0, 0.35, 0]                          # as on the first iPhone XR scans: farther up the arm on the thumb's side
        palm, second = [169, 0.2, 0.1, 0, 0.2, 0], [186, 0.1, 0, 0, 0.1, 0]
        cases = [('a straight crease', dict(lines=[[180, 0.12]]), 180),
                 ('a bent one', dict(lines=[bent]), 180),
                 ('a bent one, faint', dict(lines=[[180, 0.08, 0.1, 0, 0.35, 0]]), 180),
                 ('leaning to the little finger', dict(lines=[[180, 0.1, -0.2, 0, -0.2, 0]]), 180),
                 ('a palm line 11 mm nearer the fingers, darker', dict(lines=[bent, palm]), 180),
                 ('a second fold 6 mm up the arm, nearly as dark', dict(lines=[bent, second]), 180),
                 ('both', dict(lines=[bent, palm, second]), 180),
                 ('a wide arm', dict(lines=[bent, palm], slim=64), 180),
                 ('a slim arm', dict(lines=[bent, palm], slim=44), 180),
                 ('a shadow over the arm from 192 mm on', dict(lines=[bent], step=[192, 0.4]), 180),
                 ('a single picture', dict(lines=[bent, palm], n=1), 180),
                 ('no crease', dict(), None),
                 ('no crease, but the palm line', dict(lines=[palm]), None),
                 ('no crease, a shadow over the arm', dict(step=[190, 0.4]), None),
                 ('a sleeve 18 mm past the tracked wrist point', dict(lines=[bent], bare=18), None)]
        for name, opt, want in cases:
            got = pg.evaluate(FIND, opt)
            check(got is None if want is None else got is not None and abs(got - want) <= 1.2, f'{name}: {got}, drawn at {want}')

        clear, none = dict(lines=[bent, palm]), dict(lines=[palm])
        for rounds, shown in (([clear], True), ([clear, none, none], False), ([clear, clear, none], True), ([clear, none], True), ([none, none, none], False)):
            s = pg.evaluate(SUM, rounds)
            n = sum(r is clear for r in rounds)
            check((s['L'] is not None) == shown and s['used'] == shown and s['W'] is not None, f'crease in {n} of {len(rounds)} rounds: ' + (f'hand length {s["L"]:.1f} along the table' if s['L'] else 'no hand length, the width stays'))
            if s['L']:
                check(6 < s['tape'] - s['L'] < 7.5, f'the hand length shown is a tape\'s on the skin, {s["tape"] - s["L"]:.1f} mm more')
        check('รอยพับข้อมือ' in s['table'], 'without a crease the table says why')

        for n in range(4):
            for r in pg.evaluate(KNUCKLES, n):
                if any('reject' in r[k] or not r[k]['W'] for k in ('as', 'moved', 'tips')):
                    check(False, f'simulated hand {n}: {r}')
                    continue
                # (the simulated hand's webs lie elsewhere than a real one's, so its width against the truth says nothing here)
                check(abs(r['as']['raw'] - r['moved']['raw']) < 1, f'simulated hand {n}: with the tracked knuckles 10 mm off the width changes by {r["moved"]["raw"] - r["as"]["raw"]:+.1f}')
                d = (r['tips']['F'] or 0) - r['as']['F']                # (without the rule in fingertip 10 mm short, or no length at all)
                check(abs(d) < 1.5, f'simulated hand {n}: with the tracked fingertips 10 mm farther back the middle finger changes by {d:+.1f}')
        check(not errors, f'no page errors {errors or ""}')
        b.close()
    print('all passed' if not fails else f'{len(fails)} failed')
    sys.exit(1 if fails else 0)


if __name__ == '__main__':
    sys.stdout.reconfigure(encoding='utf-8')
    main()
