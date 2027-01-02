"""A scan of Hand Match Dev, three rounds with the hand left where it is: whole scans through the app's own page, on simulated hands.

    python tests/test_rounds.py

Headless and offline, needs no scan (under a minute). The pictures come from tests/sim_hand.js, the app's side (its message handler) is played here.
Checked: three rounds give their mean without a warning, a round with another length is left out, a scan whose hand was lifted between its rounds gives the
same, a sheet half in the shade is level, something flat past the fingertips does not tilt the table, on bare wood or with A4 under the hand, ?sheet takes the scale from that A4, and the page asks for nothing but the scan itself (no other scans of the person: the owner, 2027-01-01). How the app takes the rounds (ScanModel) is Swift and not checked here.
"""
import os, sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from test_engine import SEEDED, open_engine, serve  # noqa: E402

APP = '''window.sent = []; window.webkit = {messageHandlers: {hm: {postMessage: m => window.sent.push(m)}}};'''
FRAMES = 6                                  # a round; fewer and the engine leaves the round out
# one round of the hand, its size times `size`: pictures and depth kept in memory as the app saves them
# lean: the phone over one side of the hand, 'thumb' or 'little' (the frames the app takes after the rounds, for the thickness of the fingers)
ROUND = '''async ([round, size, frames, lean]) => { const all = window.__taken ||= {frames: [], files: {}}, base = {crease2: 0, curl: 3, dscale: 0}, c = SIM.cases(1, base, 0)[0];
  const h = SIM.build({...c, s: c.s * size, crease: 0.25, ...window.__extra}), R = SIM.rng(c.seed + round);
  for (let k = 0; k < frames; k++) {
    const t = R.r(36, 50) * Math.PI / 180, to = lean === 'thumb' ? -1 : 1, D = R.r(340, 400), cam = lean ? {x: -to * Math.sin(t) * D, y: 110 + R.r(-30, 30), h: Math.cos(t) * D, tilt: t * 180 / Math.PI, dir: to > 0 ? 0 : 180, roll: R.r(-8, 8)} : SIM.camera(R);
    const f = SIM.render(h, cam, R), n = `${round}-${k}`, cv = document.createElement('canvas'); cv.width = f.W; cv.height = f.H; cv.getContext('2d').putImageData(new ImageData(f.img, f.W, f.H), 0, 0);
    all.files[n + '.jpg'] = await new Promise(r => cv.toBlob(r, 'image/jpeg', 0.92)); all.files[n + '.bin'] = new Blob([Float32Array.from(f.depth.data, x => x / 1000)]);
    all.frames.push({pose: f.pose, jpg: n + '.jpg', depth: n + '.bin', K: f.K, lm: f.lm, look: [0, -1, 0], round, ...(lean ? {lean} : {})}); } }'''
# the same pictures with something lying past the fingertips: `high` mm over the table from `past` mm beyond the tracked middle fingertip on, in a laptop's grey
LAPTOP = '''async ([rounds, past, high]) => { const t = window.__taken, kept = t.frames, done = [];
  for (const f of kept.filter(f => rounds.includes(f.round))) { const a = f.lm[0], b = f.lm[12], len = Math.hypot(b[0] - a[0], b[1] - a[1]), u = [(b[0] - a[0]) / len, (b[1] - a[1]) / len], d = new Float32Array(await t.files[f.depth].arrayBuffer()), edge = past * f.K[0] / (d[96 * 256 + 128] * 1000);
    for (let i = 0; i < 192; i++) for (let j = 0; j < 256; j++) if (((j + 0.5) * 7.5 - b[0]) * u[0] + ((i + 0.5) * 7.5 - b[1]) * u[1] > edge) d[i * 256 + j] -= high / 1000;
    const bmp = await createImageBitmap(t.files[f.jpg]), cv = document.createElement('canvas'); cv.width = bmp.width; cv.height = bmp.height; const g = cv.getContext('2d'); g.drawImage(bmp, 0, 0);
    g.setTransform(u[0], u[1], -u[1], u[0], b[0], b[1]); g.fillStyle = 'rgb(196,198,203)'; g.fillRect(edge, -4000, 4000, 8000);
    t.files['laptop' + f.depth] = new Blob([d]); t.files['laptop' + f.jpg] = await new Promise(r => cv.toBlob(r, 'image/jpeg', 0.92)); done.push({...f, depth: 'laptop' + f.depth, jpg: 'laptop' + f.jpg}); }
  t.frames = done; try { return await (MEASURE)([rounds, false]); } finally { t.frames = kept; } }'''
MEASURE = '''async ([rounds, lifting]) => { const t = window.__taken, frames = t.frames.filter(f => rounds.includes(f.round)); window.sent.length = 0; window.__error = null;
  await window.runFrames({palmUp: true, lifting, lifts: [], image: {w: 1920, h: 1440}, depth: {w: 256, h: 192}, frames}, async n => t.files[n]);
  const m = window.sent.find(m => m.type === 'result'), s = window.__result && window.__result.summary;
  return {hand: !!(m && m.hand), length: s && s.hand_length && s.hand_length.median, width: s && s.hand_width && s.hand_width.median, rounds: s && s.hand_length && s.hand_length.rounds, how: s && s.index_thickness2 && s.index_thickness2.how, thick: s && Object.fromEntries(Object.entries(s).filter(([k, v]) => v && /_(thickness2?|circ)$/.test(k)).map(([k, v]) => [k, +v.median.toFixed(1)])), way: window.__result && window.__result.shape.index && window.__result.shape.index.from.thickness, warn: m && m.warn, error: window.__error, lean: window.__result && window.__result.lean, sheet: window.__result && window.__result.per.map(p => p.sheet)}; }'''
LAPTOP = LAPTOP.replace('MEASURE', MEASURE)
# the phone's pose turned about the picture's x by so many degrees: its sense of up is off against what LiDAR sees
TILTED = '''async ([rounds, by, glass]) => { const t = window.__taken, c = Math.cos(by * Math.PI / 180), s = Math.sin(by * Math.PI / 180), kept = t.frames;
  t.frames = kept.map(f => { const p = f.pose.slice(); for (let i = 0; i < 3; i++) { const y = f.pose[4 + i], z = f.pose[8 + i]; p[4 + i] = y * c + z * s; p[8 + i] = z * c - y * s; } return {...f, pose: p, depth: (glass ? 'glass' : '') + f.depth}; });
  // glass: LiDAR gives nothing for a quarter of the points the engine looks at
  if (glass) for (const f of kept) { const d = new Float32Array(await t.files[f.depth].arrayBuffer()); for (let i = 0; i < 192; i += 4) for (let j = 0; j < 256; j += 4) d[i * 256 + j] = 0; t.files['glass' + f.depth] = new Blob([d]); }
  try { return await (MEASURE)([rounds, false]); } finally { t.frames = kept; } }'''.replace('MEASURE', MEASURE)

# the ground by itself (ownGround), flat and 350 mm away, in a picture of 192 x 144 with the fingers in the middle: `zones` are [from, to, colour, mm by which LiDAR fades up towards the hand] over the
# picture's width. How many degrees off is the plane?
SHADE = '''([zones, dev]) => { const W = 192, H = 144, K = [145, 145, 95.5, 71.5], img = new Uint8ClampedArray(W * H * 4).fill(255), pts = [], was = DEV, R = SIM.rng(5);
  for (let v = 0; v < H; v++) for (let u = 0; u < W; u++) { const [a, b, c, up] = zones.find(z => u < z[1]), o = (v * W + u) * 4; for (let k = 0; k < 3; k++) img[o + k] = c[k] + R.n() * 2;
    if (u % 2 && v % 2 && Math.abs(u - 96) > 12) { const Z = 350 - up * Math.max(0, 1 - Math.abs(u - 96) / 32) + R.n() * 0.5; pts.push([(u - K[2]) / K[0] * Z, (v - K[3]) / K[1] * Z, Z]); } }
  DEV = dev; try { const pl = ownGround(pts, [[96, 20], [96, 50], [96, 80], [96, 110]], 130, img, W, H, K); return Math.acos(Math.min(1, Math.abs(pl.n[2]))) * 180 / Math.PI; } finally { DEV = was; } }'''

# a knuckle tracked `by` mm too far into the palm: the hand's width before and after (KNUCKLE_PAST_WEB, KNUCKLE_OUT)
DEEP = '''async ([rounds, tip, by, dev]) => { const t = window.__taken, kept = t.frames, was = DEV, width = async () => (await (MEASURE)([rounds, false])).width; DEV = dev;
  try { const w = await width(); t.frames = kept.map(f => { const lm = f.lm.map(p => [...p]), [b, j] = [lm[tip - 3], lm[tip - 2]], px = Math.hypot(lm[17][0] - lm[5][0], lm[17][1] - lm[5][1]) / 60, l = Math.hypot(j[0] - b[0], j[1] - b[1]); lm[tip - 3] = b.map((x, i) => x - (j[i] - x) / l * by * px); return {...f, lm}; });
    return [w, await width()]; } finally { t.frames = kept; DEV = was; } }'''.replace('MEASURE', MEASURE)


def main():
    from playwright.sync_api import sync_playwright
    port, fails, html, asked = serve(), [], open_engine(), []

    def check(what, ok, got):
        print(('ok    ' if ok else 'WRONG ') + what + f'   {got}')
        fails.extend([] if ok else [what])

    with sync_playwright() as p:
        exe = os.environ.get('CHROME')
        b = p.chromium.launch(executable_path=exe) if exe else p.chromium.launch()
        pg, errors = b.new_page(), []
        pg.set_default_timeout(180000)
        pg.on('pageerror', lambda e: errors.append(str(e)[:200]))
        pg.add_init_script(APP + SEEDED)
        pg.route('**/engine.html', lambda r: r.fulfill(body=html, content_type='text/html; charset=utf-8'))
        pg.on('request', lambda r: asked.append(r.url) if r.url.startswith('http') else None)
        pg.goto(f'http://127.0.0.1:{port}/ios/Shared/engine.html')
        pg.add_script_tag(url=f'http://127.0.0.1:{port}/tests/sim_hand.js')
        for n, size in ((1, 1), (2, 1), (3, 1), (4, 1.05)):       # 4: another length, as a wrong wrist line gives
            pg.evaluate(ROUND, [n, size, FRAMES])
        text = lambda r: f'length by round, against the first: {[round(x - r["rounds"][0], 1) for x in r["rounds"] or []]}, warnings: {r["warn"]}' if r['rounds'] else str(r)
        good = pg.evaluate(MEASURE, [[1, 2, 3], False])
        check('three rounds: a result from all three, no warning', good['hand'] and len(good['rounds']) == 3 and good['warn'] == [], text(good))
        odd = pg.evaluate(MEASURE, [[1, 2, 4], False])
        check('one round with another length: left out, and said', abs(odd['length'] - good['length']) < 0.5 and any('แต่ละรอบ' in w for w in odd['warn']), f'{odd["length"] - good["length"]:+.2f} mm, {odd["warn"]}')
        lifted = pg.evaluate(MEASURE, [[1, 2, 3], None])
        check('the same with the hand lifted between the rounds (Hand Match, older scans)', lifted['warn'] == [] and abs(lifted['length'] - good['length']) < 0.5, f'{lifted["length"] - good["length"]:+.2f} mm, {lifted["warn"]}')
        for n, side in ((5, 'thumb'), (6, 'little')):
            pg.evaluate(ROUND, [n, 1, FRAMES, side])
        lean = pg.evaluate(MEASURE, [[1, 2, 3, 5, 6], False])
        check('a scan of version 32, with the phone leaning to both sides after the rounds: length and width as without', lean['error'] is None and abs(lean['length'] - good['length']) < 0.02 and abs(lean['width'] - good['width']) < 0.02, f"{lean['error']} {(lean['length'] or 0) - good['length']:+.3f} {(lean['width'] or 0) - good['width']:+.3f}")
        check('... and the fingers too: those pictures are left out', lean['thick'] == good['thick'] and lean['lean'] is None, f"{lean['lean']}")
        check('the circumference from two hands where the hand was not lifted, from one where it was (Hand Match)', all(0.97 < good['thick'][f + '_circ'] / lifted['thick'][f + '_circ'] < 0.982 for f in ('index', 'middle', 'ring', 'little')) and 'index_thickness2' not in lifted['thick'], f"{[round(good['thick'][f + '_circ'] / lifted['thick'][f + '_circ'], 3) for f in ('index', 'middle', 'ring', 'little')]}")
        # the phone says the table LiDAR sees slopes by 6 degrees: said; the same pictures with the phone's sense of up as it is: nothing
        level = pg.evaluate(TILTED, [[1, 2, 3], 6])
        check('a table that seems to slope: said', any('เอียงหรือลึกผิดปกติ' in w for w in level['warn'] or []) and abs(level['length'] - good['length']) < 0.05, f"{level['error']} {level['warn']}")
        for glass in (False, True):
            level = pg.evaluate(TILTED, [[1, 2, 3], 4, glass])
            check('... by 4 degrees, ' + ('LiDAR sees no ground in places, as on glass: said' if glass else 'the ground seen everywhere: nothing'), any('เอียงหรือลึกผิดปกติ' in w for w in level['warn'] or []) == glass and level['error'] is None, f"{level['error']} {level['warn']}")
        level = pg.evaluate(TILTED, [[1, 2, 3], 2])
        check('... by 2 degrees: nothing', level['warn'] == [], f"{level['error']} {level['warn']}")
        # something past the fingertips (a laptop, 2027-01-01). (15 mm high does not matter to the old way either: LiDAR's points are sharp here, and no plane goes through both; the real one blurs the step)
        SHEET = {'x': 15, 'y': 88, 'deg': 3}
        pg.evaluate('x => { window.__extra = x; }', {'sheet': SHEET}); pg.evaluate(ROUND, [5, 1, FRAMES])
        paper = pg.evaluate(MEASURE, [[5], False])
        check('a sheet of A4 under the hand: the length of the bare table', paper['length'] is not None and abs(paper['length'] - good['length']) < 0.8 and paper['warn'] == [], f"{paper['error']} {(paper['length'] or 0) - good['length']:+.2f} {paper['warn']}")
        for what, n, as_, past, high in (('the bare table', 1, None, 45, 6), ('the bare table', 1, None, 45, 15), ('A4', 5, paper, 60, 6)):
            far, near = pg.evaluate(LAPTOP, [[n], past, high]), as_ or pg.evaluate(MEASURE, [[n], False])
            check(f'something {high} mm high past the fingertips, the hand on {what}: the same length', far['length'] is not None and abs(far['length'] - near['length']) < 0.3, f"{far['error']} {(far['length'] or 0) - near['length']:+.2f} {far['warn']}")
        # ?sheet: LiDAR's distance 1% off is 2 mm of the length, but not with the scale from a sheet of A4; paper of another size is left alone
        for n, extra in ((6, {'sheet': SHEET, 'dscale': 0.01}), (7, {'sheet': {**SHEET, 'w': 190, 'h': 269}, 'dscale': 0.01})):
            pg.evaluate('x => { window.__extra = x; }', extra); pg.evaluate(ROUND, [n, 1, FRAMES])
        off = pg.evaluate(MEASURE, [[6], False])
        pg.evaluate("() => history.replaceState(0, '', '?sheet')")
        right, by, other = (pg.evaluate(MEASURE, [[n], False]) for n in (5, 6, 7))
        check('LiDAR 1% off: so is the length, but with ?sheet it is not', off['length'] - paper['length'] > 1 and abs(by['length'] - right['length']) < 0.5 and all(q and q['ok'] for q in by['sheet']), f"{off['length'] - paper['length']:+.2f} {by['length'] - right['length']:+.2f}")
        check('... and paper of another size counts for nothing', other['length'] - paper['length'] > 1 and not any(q and q['ok'] for q in other['sheet']), f"{other['length'] - paper['length']:+.2f} {other['sheet'][:2]}")
        # a shadow over a part of the sheet under the hand (2027-01-02): of lit paper, shaded paper and the floor around none has the half of the ground
        LIT, DIM, FLOOR, FADE = [222, 221, 218], [108, 108, 106], [165, 95, 60], 9
        for what, zones in (('a strip of it in the shade', [[0, 64, FLOOR, 0], [64, 96, DIM, FADE], [96, 184, LIT, 0], [184, 192, FLOOR, 0]]), ('most of it in the shade', [[0, 64, FLOOR, 0], [64, 96, LIT, FADE], [96, 184, DIM, 0], [184, 192, FLOOR, 0]])):
            now, before = pg.evaluate(SHADE, [zones, True]), pg.evaluate(SHADE, [zones, False])
            check(f'the ground, a sheet with {what}: level', now < 1, f'{now:.1f} degrees, {before:.1f} without the rule')
        zones = [[0, 70, [30, 32, 30], 0], [70, 96, [60, 90, 120], 5], [96, 130, [120, 60, 50], 0], [130, 192, [90, 110, 60], 0]]
        check('the ground in many colours, none of them in two lights: as before', abs(pg.evaluate(SHADE, [zones, True]) - pg.evaluate(SHADE, [zones, False])) < 1e-9, '')
        was, now = pg.evaluate(DEEP, [[1, 2, 3], 20, 3, True])
        check("the little finger's knuckle 3 mm too far into the palm: the webs keep the width (Dev)", abs(now - was) < 0.3, f'{now - was:+.2f} mm')
        (_, now), (_, old) = (pg.evaluate(DEEP, [[1, 2, 3], 8, 12, dev]) for dev in (True, False))
        check("the index finger's web 12 mm off: not believed, the width as without the rule", abs(now - old) < 0.1, f'{now - old:+.2f} mm')
        named = [u.rsplit('/', 1)[1] for u in asked if not u.endswith(('engine.html', 'sim_hand.js'))]
        check('asked for nothing but the scan', not [u for u in named if 'history' in u], sorted(set(named)))
        check('no error on the page', not errors, errors)
        b.close()
    print('all passed' if not fails else f'{len(fails)} failed')
    sys.exit(1 if fails else 0)


if __name__ == '__main__':
    sys.stdout.reconfigure(encoding='utf-8')
    main()
