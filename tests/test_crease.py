"""Check what a scan on a sheet of A4 (no LiDAR) takes its hand length and hand width from, in a headless browser.

    python tests/test_crease.py

First the wrist crease (creaseTogether in web/measure/measure.js) on made-up wrists: an arm that widens into the palm, with dark lines at known
places. The crease must be found faint, bent and leaning; a darker line of the palm, a second fold farther up the arm, a shadow's edge
and a sleeve must not pass for it; without a crease there must be no hand length, and rounds that do not show one count for nothing.
Then the knuckles (KNUCKLE_PAST_WEB) on simulated hands (tests/sim_hand.js): with the tracked knuckles 10 mm nearer the fingertips, as an
iPhone XR gives them, hand width must stay what it is, and with the tracked fingertips 10 mm farther back the middle finger must not get
shorter. No scan, no internet, under half a minute. Exit code 1 on a failure.
"""
import os, sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from test_engine import SEEDED, serve  # noqa: E402

# A round of n pictures of a wrist whose palm begins at 180 mm. lines: [mm from the fingertip in the arm's middle, darkness, lean and bow to the little finger's side, lean and bow to the
# thumb's side, width]; slim: the arm's width; step: [mm, how much darker from there on]; fade: [mm of its middle, how long, how much darker at its end, mm nearer the fingers per mm to the thumb's side]; heel: [how much darker the palm's heel gets towards 172 mm, over how many mm, the arm's light after it]; bare: mm of bare arm past the tracked wrist point; lost: [mm from which on the arm's side is not seen as skin, how wide a strip of it]; hand: the hand's width; dim, noise: the light
WRIST_JS = '''({lines = [], n = 12, slim = 54, step = null, fade = null, heel = null, bare = 46, noise = 0.03, off = 0, lost = null, hand = null}) => {
  const S = WRIST.along, nx = 2 * WRIST.half + 1, wob = a => (Math.random() - 0.5) * a, texture = Array.from({length: 4000}, () => wob(1));
  return Array.from({length: n}, () => {
    const wrist = 164 + wob(3), from = Math.round((wrist - WRIST.palm) / S) * S, nL = Math.round((WRIST.palm + bare) / S) + 1, lab = new Float32Array(nL * nx * 3), on = new Uint8Array(nL * nx), at = wob(0.8);
    for (let i = 0; i < nL; i++) for (let j = 0; j < nx; j++) {
      const L = from + i * S - at + off, x = j - WRIST.half, wide = slim + (L < 178 ? Math.min(24, (178 - L) * 1.6) : (L - 178) * 0.05), o = i * nx + j;
      if (Math.abs(x) > wide / 2 || lost && x > wide / 2 - lost[1] * Math.max(0, Math.min(1, (L - lost[0]) / 15))) continue;
      let l = 0.25 * (1 + 0.15 * Math.sin(L / 9)) * (1 - 0.25 * (2 * x / wide) ** 4);
      for (const [L0, dark, a = 0, b = 0, c = 0, d = 0, w = 0.6] of lines) { const y = x < 0 ? L0 + a * x + b * x * x : L0 + c * x + d * x * x; l *= 1 - dark * Math.exp(-((L - y) ** 2) / 2 / w / w); }
      if (step) l *= 1 - step[1] / (1 + Math.exp(-(L - step[0]) / 0.4));
      if (heel) l *= L < 172 ? 1 - heel[0] * Math.max(0, 1 - (172 - L) / heel[1]) : heel[2];
      if (fade) { const u = Math.max(0, Math.min(1, 0.5 + (L - fade[0] + fade[3] * x) / fade[1])); l *= 1 - fade[2] * u * u * (3 - 2 * u); }
      l *= 1 + noise * (wob(1) + 0.4 * texture[(Math.round(L * 2) * 37 + Math.round(x) * 101 + 40000) % 4000]);
      on[o] = 1; lab[o * 3] = 116 * Math.cbrt(l) - 16; lab[o * 3 + 1] = 18; lab[o * 3 + 2] = 20;
    }
    return {from, nL, nx, lab, on, wrist, hand};
  });
}'''
SAME = 'let seed = 77; Math.random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;'          # the same noise every time the test runs
FIND = f'''opt => {{ {SAME} const c = creaseTogether(({WRIST_JS})(opt)); return c && c.L; }}'''
# a round whose hand has the size that puts the crease `size` mm from the fingertip (creaseGuesses): what the length along the table is then
SIZED = f'''([size, opt]) => {{ {SAME} const fold = baseFold; window.baseFold = (_, n, f) => ({{median: (size / CREASE_BY_SIZE) ** 2 / 80, p25: 0, p75: 0, n, slant: 0}});
  try {{ const s = summarize(({WRIST_JS})(opt).map(w => {{ const own = creaseTogether([w]); return {{tilt: 2, m: {{hand_length: 170, hand_width: 80, _wrist: w, ...(own ? {{_hl_crease: own.L}} : {{}})}}}}; }}), true); return s.hand_length && s._hl_flat; }} finally {{ window.baseFold = fold; }} }}'''
SUM = f'''opt => {{ {SAME} const make = {WRIST_JS}; const one = o => summarize(make(o).map(w => {{ const own = creaseTogether([w]); return {{tilt: 2, m: {{hand_length: 170, hand_width: 80, _wrist: w, ...(own ? {{_hl_crease: own.L}} : {{}})}}}}; }}), true);
  const s = combineRounds(opt.map(one)); renderTable(s); return {{L: s.hand_length && s._hl_flat, tape: s.hand_length && s.hand_length.median, W: s.hand_width && s.hand_width.median, used: !!s._crease.used, table: document.getElementById('tb').textContent}}; }}'''
WHY = f'''opt => {{ {SAME} const fr = ({WRIST_JS})(opt).map(w => ({{tilt: 2, m: {{hand_length: 170, hand_width: 80, _wrist: w, ...((creaseTogether([w]) || {{}}).shadow ? {{_shadow: true}} : {{}})}}}})); return warnings(summarize(fr, true), fr); }}'''
# a simulated hand on paper, the arm and the wrist in the shade (35% of the light, from 12 mm inside the palm on): what changes of the width, what is left of the wrist's picture, and no sleeve
SHADED = f'''n => {{ {SAME} ''' + '''const p = SIM.cases(1, {}, n)[0], h = SIM.build(p), R = SIM.rng(p.seed), f = SIM.render(h, SIM.camera(R), R), r0 = measureFrame(f.img, f.W, f.H, f.depth, null, f.K, f.lm, true); if (r0.reject) return [];
  const u = unit2(v2(f.lm[0], f.lm[9])), px = Math.hypot(f.lm[9][0] - f.lm[0][0], f.lm[9][1] - f.lm[0][1]) / 95, img = Uint8ClampedArray.from(f.img), lin = v => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4, back = v => v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055;
  for (let y = 0; y < f.H; y++) for (let x = 0; x < f.W; x++) { const d = ((x - f.lm[0][0]) * u[0] + (y - f.lm[0][1]) * u[1]) / px - 12, g = 0.35 + 0.65 / (1 + Math.exp(Math.max(-30, Math.min(30, -d / 0.7)))); if (g > 0.999) continue; const o = (y * f.W + x) * 4; for (let c = 0; c < 3; c++) img[o + c] = 255 * back(g * lin(img[o + c] / 255)); }
  const [a, b] = [f.img, img].map(i => measureFrame(i, f.W, f.H, null, null, f.K, f.lm, true, {plane: r0.plane})), area = r => r.m._wrist ? r.m._wrist.on.reduce((s, v) => s + v, 0) : 0;
  return [{reject: a.reject || b.reject || null, cover: b.m ? b.m._cover ?? null : null, seen: b.m ? +(area(b) / area(a)).toFixed(2) : 0, W: b.m ? +(b.m._hw_raw - a.m._hw_raw).toFixed(2) : 0}]; }'''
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
        pg.goto(f'http://127.0.0.1:{port}/index.html?dev')                      # as Hand Match Dev
        pg.wait_for_function('() => typeof creaseTogether === "function"')
        pg.add_script_tag(url=f'http://127.0.0.1:{port}/tests/sim_hand.js')

        bent = [180, 0.12, 0.1, 0, 0.35, 0]                          # as on the first iPhone XR scans: farther up the arm on the thumb's side
        palm, second, far = [169, 0.2, 0.1, 0, 0.2, 0], [186, 0.1, 0, 0, 0.1, 0], [198, 0.07]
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
                 ('a shadow over wrist and arm from the palm on, sharp', dict(lines=[bent], step=[164, 0.6]), 180),
                 ('the same with a palm line and a second fold', dict(lines=[bent, palm, far], step=[164, 0.6]), 180),
                 ('the edge of a shadow 1 mm beside the crease', dict(lines=[bent], step=[179, 0.6]), None),
                 ('the same with a second fold 18 mm up the arm', dict(lines=[bent, far], step=[179, 0.6]), None),
                 ('a shadow that slowly grows darker up the arm, to a seventh of the light', dict(lines=[bent], fade=[185, 75, 0.86, 0.6]), 180),
                 ('the same the other way round, with a palm line and a second fold', dict(lines=[bent, palm, far], fade=[190, 60, 0.8, -0.5]), 180),
                 ('the heel of the palm grows darker towards the crease: no shadow', dict(lines=[bent], heel=[0.3, 14, 0.9]), 180),
                 ('no crease in such a shadow', dict(fade=[185, 75, 0.86, 0.6]), None),
                 ('a single picture', dict(lines=[bent, palm], n=1), 180),
                 ('a hand 80 mm wide, both sides of its arm seen, a fainter line 18 mm up the arm', dict(lines=[bent, far], hand=80), 180),
                 ('the same, 14 mm of the arm lost in the shade', dict(lines=[bent, far], hand=80, lost=[172, 14]), 180),
                 ('the same, a single picture', dict(lines=[bent, far], hand=80, lost=[172, 14], n=1), 180),
                 ('half of the arm lost', dict(lines=[bent, far], hand=80, lost=[172, 27]), None),
                 ('no crease', dict(), None),
                 ('no crease, but the palm line', dict(lines=[palm]), None),
                 ('no crease, a shadow over the arm', dict(step=[190, 0.4]), None),
                 ('a sleeve 18 mm past the tracked wrist point', dict(lines=[bent], bare=18), None)]
        for name, opt, want in cases:
            got = pg.evaluate(FIND, opt)
            check(got is None if want is None else got is not None and abs(got - want) <= 1.2, f'{name}: {got}, drawn at {want}')

        pg.evaluate('() => { DEV = false; }')                        # Hand Match: the rule of 37, no length where over a quarter of the arm is lost
        for name, opt, want in [c for c in cases if 'hand' in c[1]]:
            got, want = pg.evaluate(FIND, opt), None if opt.get('lost') else want
            check(got is None if want is None else got is not None and abs(got - want) <= 1.2, f'in Hand Match, {name}: {got}, drawn at {want}')
        pg.evaluate('() => { DEV = true; }')

        clear, none = dict(lines=[bent, palm]), dict(lines=[palm])
        for rounds, shown in (([clear], True), ([clear, none, none], False), ([clear, clear, none], True), ([clear, none], True), ([none, none, none], False)):
            s = pg.evaluate(SUM, rounds)
            n = sum(r is clear for r in rounds)
            check((s['L'] is not None) == shown and s['used'] == shown and s['W'] is not None, f'crease in {n} of {len(rounds)} rounds: ' + (f'hand length {s["L"]:.1f} along the table' if s['L'] else 'no hand length, the width stays'))
            if s['L']:
                check(6 < s['tape'] - s['L'] < 7.5, f'the hand length shown is a tape\'s on the skin, {s["tape"] - s["L"]:.1f} mm more')
        check('รอยพับข้อมือ' in s['table'], 'without a crease the table says why')

        # where the hand's own size puts the crease: a second line farther up the arm is ruled out by it
        up_arm = [188, 0.15]
        for name, size, lines, want in (('only the second fold shows', 181, [up_arm], None), ('the second fold is the darker one', 181, [bent, [188, 0.3]], 180), ('a size guess 4 mm off', 184, [bent], 180)):
            got = pg.evaluate(SIZED, [size, dict(lines=lines)])
            check(got is None if want is None else got is not None and abs(got - want) <= 1.2, f'{name}, the crease at {size} by the size of the hand: {got}, drawn at {want}')

        for name, opt in (('the edge of a shadow on the crease', dict(lines=[bent], step=[179, 0.6])), ('half of the arm lost in the shade', dict(lines=[bent, far], hand=80, lost=[172, 27]))):
            why = pg.evaluate(WHY, opt)
            check(any('เงา' in w for w in why), f'{name} is named: {why}')

        for n in range(4):
            for r in pg.evaluate(SHADED, n):
                check(r['reject'] is None and r['cover'] is None and r['seen'] > 0.9 and abs(r['W']) < 0.6, f'simulated hand {n} with the arm in the shade: {r}')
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
