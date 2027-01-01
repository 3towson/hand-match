"""Check the plain-paper way (web/measure/paper.js) on real hands before and besides real photos: an A4 sheet drawn under the hand.

    python tests/test_paper.py W:/Hand-Match/scans/pull-1225/2026-12-24_13-28-06 ...      # scan folders, anywhere on disk
    python tests/test_paper.py --frames 18 --tables wood --scan scans/_a4 <scans>         # as scans of the app without LiDAR, for test_engine.py
    python tests/test_paper.py --frames 1 --tables grey,wood --keep out <scans>           # out/: the pictures with what was found

Frames of LiDAR scans: the hand's own pixels stay, everything around it is painted again as a sheet of paper lying where LiDAR saw the table, on
another table, with the hand's shadow. findPaper has to find the sheet in that picture, and measureFrame measures the hand from it without depth.
Printed per table, differences only: corners (pixels) and camera height (mm) against where the sheet was drawn, and hand length (along the table,
crease to fingertip) and width against LiDAR's on the untouched picture of the same frame. `known` = the same picture with the true plane
and the table still in it.
What a drawn sheet cannot show: bent or curled paper, lens distortion, a real shadow, a wrong paper size. Needs numpy, pillow, playwright.
The pictures show a real hand: keep them out of git.
"""
import argparse, base64, io, json, os, re, statistics as st, sys, zlib
from concurrent.futures import ProcessPoolExecutor

import numpy as np
from PIL import Image, ImageDraw

sys.path[:0] = [os.path.dirname(os.path.abspath(__file__)), os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'tools', 'lab')]
import make_degraded as paint                                    # noqa: E402
from test_engine import SEEDED, serve                            # noqa: E402

A4 = (210., 297.)
# from what the user is asked for (a dark or grey table) to harder ones; on a white table the sheet cannot be seen and has to be refused
TABLES = ['darkwood', 'grey', 'wood', 'pattern', 'stripes', 'skin', 'white']
LOAD = r'''async ([base, fr, size, up]) => {
  const b = await createImageBitmap(await (await fetch(base + fr.jpg)).blob()), cv = document.createElement('canvas'); cv.width = b.width; cv.height = b.height;
  const g = cv.getContext('2d', {willReadFrequently: true}); g.drawImage(b, 0, 0);
  const img = g.getImageData(0, 0, b.width, b.height).data, dm = new Float32Array(await (await fetch(base + fr.depth)).arrayBuffer()), depth = {...size, data: dm.map(v => v * 1000)};
  const conf = fr.conf ? {...size, data: new Uint8Array(await (await fetch(base + fr.conf)).arrayBuffer())} : null;
  const r = measureFrame(img, b.width, b.height, depth, conf, fr.K, fr.lm, up);
  if (r.reject || !r.m._hl_crease || !r.m.hand_width) return null;
  // the same once more with the hand cut out over the whole picture, the forearm too
  const src = measureFrame.toString(), wide = src.replace('0.35 * Math.max(x1 - x0', '9 * Math.max(x1 - x0');
  if (wide === src) throw new Error('measureFrame sets its margin in another way now');
  const all = (0, eval)('(' + wide + ')')(img, b.width, b.height, depth, conf, fr.K, fr.lm, up);
  if (all.reject) return null;
  let s = ''; for (let i = 0; i < all.mask.length; i += 8192) s += String.fromCharCode(...all.mask.subarray(i, i + 8192));
  return {roi: all.roi, mask: btoa(s), n: r.plane.n, d: r.plane.d, dist: r.plane.d, f: fr.K[0], L: r.m._hl_crease, W: r.m.hand_width};
}'''
RUN = r'''async ([url, K, lm, up, plane]) => {
  const b = await createImageBitmap(await (await fetch(url)).blob()), cv = document.createElement('canvas'); cv.width = b.width; cv.height = b.height;
  const g = cv.getContext('2d', {willReadFrequently: true}); g.drawImage(b, 0, 0);
  const img = g.getImageData(0, 0, b.width, b.height).data, t0 = performance.now(), p = findPaper(img, b.width, b.height, lm, K), ms = performance.now() - t0;
  const on = (plane, img) => { const r = measureFrame(img, b.width, b.height, null, null, K, lm, up, {plane}); return r.reject ? {reject: r.reject} : {L: r.m._hl_crease || null, W: r.m.hand_width || null}; };
  return {why: p.why || null, corners: p.corners || null, d: p.plane && p.plane.d, n: p.plane && p.plane.n, rms: p.rms, sides: p.sides, ms, found: p.plane ? on(p.plane, p.clean()) : null, known: on(plane, img)};
}'''


def sheet(shape, K, n, d, lm, rng, big, light):
    """The table `big` with an A4 sheet on it under the hand: its picture and the sheet's true corners (pixels, clockwise)."""
    H, W = shape
    n = np.array(n)
    ray = lambda x, y: np.stack([(np.asarray(x, float) - K[2]) / K[0], (np.asarray(y, float) - K[3]) / K[1], np.ones(np.shape(x))], -1)
    on = lambda x, y: ray(x, y) * (-d / (ray(x, y) @ n))[..., None]                   # where the pixel's ray meets the table
    wrist, knuckle, tip = (on(*lm[i]) for i in (0, 9, 12))
    a = (knuckle - wrist) / np.linalg.norm(knuckle - wrist)
    turn = np.radians(rng.uniform(-8, 8))
    side = np.cross(n, a)
    a, side = a * np.cos(turn) + side * np.sin(turn), side * np.cos(turn) - a * np.sin(turn)
    mid = tip + a * (rng.uniform(25, 45) - A4[1] / 2) + side * (((wrist + knuckle) / 2 - tip) @ side + rng.uniform(-12, 12))
    P = on(*np.meshgrid(np.arange(W), np.arange(H))) - mid
    out = np.maximum(np.abs(P @ side) - A4[0] / 2, np.abs(P @ a) - A4[1] / 2) * K[0] / d        # pixels outside the sheet's edge
    cover = np.clip(0.5 - out, 0, 1)[..., None]
    rim = 1 - 0.25 * np.exp(-np.maximum(out, 0) / 3)[..., None] * (out > 0)[..., None]          # a sheet never lies quite flat: a thin shadow
    paper = np.array([232, 233, 231], np.float32) * rng.uniform(0.86, 1.02) * light[..., None]
    lin = lambda v: (np.clip(v, 0, 255) / 255) ** 2.2
    pic = 255 * (lin(paper) * cover + lin(big * rim) * (1 - cover)) ** (1 / 2.2)
    corners = []
    for sa, ss in ((1, -1), (1, 1), (-1, 1), (-1, -1)):
        q = mid + a * sa * A4[1] / 2 + side * ss * A4[0] / 2
        corners.append([K[0] * q[0] / q[2] + K[2], K[1] * q[1] / q[2] + K[3]])
    return pic.astype(np.float32), np.array(corners)


def work(job):
    scan, frames, tables, seed, keep, raw, save = job
    from playwright.sync_api import sync_playwright
    man, name, rows = json.load(open(os.path.join(scan, 'manifest.json'), encoding='utf-8')), os.path.basename(scan), []
    if man.get('palmUp') is False:
        return rows
    saved = {}
    made, grain = {}, np.random.default_rng(seed).standard_normal((man['image']['h'], man['image']['w'], 3), np.float32) * 2.2
    with sync_playwright() as p:
        exe = os.environ.get('CHROME')
        b = p.chromium.launch(executable_path=exe) if exe else p.chromium.launch()
        pg = b.new_page()
        pg.set_default_timeout(200000)
        pg.add_init_script(SEEDED)
        pg.route(re.compile('/the-scan/'), lambda r: r.fulfill(path=os.path.join(scan, r.request.url.split('/the-scan/')[1])))
        pg.route(re.compile('/drawn/'), lambda r: r.fulfill(body=made['jpg'], content_type='image/jpeg'))
        pg.goto(f'http://127.0.0.1:{serve()}/tests/card_test.html')
        pg.add_script_tag(url='/web/measure/paper.js')
        all_ = [f for f in man['frames'] if f.get('depth')]
        for k in np.linspace(0, len(all_) - 1, frames + 2)[1:-1].astype(int):
            fr = all_[k]
            m = pg.evaluate(LOAD, ['/the-scan/', fr, {'w': man['depth']['w'], 'h': man['depth']['h']}, True])
            if not m:
                continue
            m['mask'] = np.frombuffer(base64.b64decode(m['mask']), np.uint8).reshape(m['roi']['mh'], m['roi']['mw'])
            m['points'], m['crease'] = fr['lm'], fr['lm'][0]              # (only for things worn, which are not painted here)
            F = paint.Frame(np.asarray(Image.open(os.path.join(scan, fr['jpg'])).convert('RGB')), m)
            shape, (X0, Y0, X1, Y1), lm = F.img.shape[:2], F.box, np.array(fr['lm'])
            for kind in tables:
                rng = np.random.default_rng(zlib.crc32(f'{name} {k} {kind} {seed}'.encode()))
                y, x = np.mgrid[-1:1:complex(shape[0]), -1:1:complex(shape[1])]
                th = rng.uniform(0, 2 * np.pi)
                light = (1 + 0.08 * (x * np.cos(th) + y * np.sin(th))).astype(np.float32)        # one side of the table a little darker
                big = np.asarray(paint.table(kind, rng, shape, F.mm, F.skin), np.float32) * light[..., None]
                pic, corners = sheet(shape, fr['K'], m['n'], m['d'], lm, rng, big, light)
                shade, c = np.ones(F.hand.shape, np.float32), rng.uniform(0.15, 0.4)
                off, soft, th = rng.uniform(3, 10) * F.mm, rng.uniform(1.5, 4) * F.mm, rng.uniform(0, 2 * np.pi)
                shade *= 1 - c * F.shadow(off * np.sin(th), off * np.cos(th), soft / 1.7)
                shade *= 1 - 0.25 * np.clip(2 * F.shadow(0, 0, 2.2 * F.mm), 0, 1)
                body = F.part + (pic[Y0:Y1, X0:X1] * shade[..., None] - F.table) * (1 - F.a)
                pic[Y0:Y1, X0:X1] = body
                pic += np.roll(grain, int(rng.integers(1000)), 0)
                out = Image.fromarray(np.clip(pic, 0, 255).astype(np.uint8))
                buf = io.BytesIO()
                out.save(buf, 'JPEG', quality=92)
                made['jpg'] = buf.getvalue()
                r = pg.evaluate(RUN, [f'/drawn/{len(rows)}', fr['K'], fr['lm'], True, {'n': m['n'], 'd': m['d']}])
                row = {'scan': name, 'k': int(k), 'table': kind, 'why': r['why'], 'ms': r['ms'], 'rms': r['rms'], 'sides': r['sides'],
                       'inside': int(sum(0 < q[0] < shape[1] and 0 < q[1] < shape[0] for q in corners))}
                if r['corners']:
                    row['corner'] = float(max(np.min(np.hypot(*(corners - c_).T)) for c_ in np.array(r['corners'])))
                if r['d']:
                    row['d'] = r['d'] - m['d']
                    row['ang'] = float(np.degrees(np.arccos(min(1, np.dot(r['n'], m['n'])))))
                for way in ('found', 'known'):
                    v = r[way]
                    for q in 'LW':
                        row[way + q] = v[q] - m[q] if v and v.get(q) else None
                    row[way + 'why'] = v and v.get('reject')
                rows.append(row)
                if save:
                    d = os.path.join(save, f'{name}-{kind}')
                    os.makedirs(d, exist_ok=True)
                    with open(os.path.join(d, fr['jpg']), 'wb') as f:
                        f.write(made['jpg'])
                    saved.setdefault(d, []).append({k: fr[k] for k in ('jpg', 'K', 'lm', 'look', 'round', 't') if k in fr})
                if keep:
                    dr = ImageDraw.Draw(out)
                    if r['corners'] and not raw:
                        dr.line([tuple(q) for q in r['corners'] + r['corners'][:1]], fill=(255, 0, 60), width=3)
                    os.makedirs(keep, exist_ok=True)
                    info = Image.Exif()
                    info.get_ifd(0x8769)[0xA405] = round(fr['K'][0] * 43.267 / np.hypot(*shape))   # the focal length as a photo has it
                    out.save(os.path.join(keep, f'{name}-{k:02d}-{kind}.jpg'), quality=92, exif=info)
        b.close()
    for d, some in saved.items():
        json.dump({'version': 1, 'app': 'drawn', 'palmUp': True, 'image': man['image'], 'paper': {'w': A4[0], 'h': A4[1]}, 'frames': some},
                  open(os.path.join(d, 'manifest.json'), 'w', encoding='utf-8'))
    return rows


def line(rows, key):
    v = [r[key] for r in rows if r.get(key) is not None]
    return f'{st.mean(v):+5.2f} {st.mean(map(abs, v)):4.2f} {max(map(abs, v)):5.2f} ({len(v):2d})' if v else f'{"-":>21s}'


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('scans', nargs='+')
    ap.add_argument('--frames', type=int, default=2, help='frames of every scan')
    ap.add_argument('--tables', default=','.join(TABLES))
    ap.add_argument('--seed', type=int, default=1)
    ap.add_argument('--keep', help='folder for the pictures')
    ap.add_argument('--raw', action='store_true', help='keep them without the outline found, to try tools/lab/measure_photos.py on')
    ap.add_argument('--scan', help='folder to save each scan and table in, in the form the app saves a scan in, without depth')
    ap.add_argument('--jobs', type=int, default=min(7, max(1, (os.cpu_count() or 2) // 2)))
    ap.add_argument('--json', help='write every row to this file')
    a = ap.parse_args()
    tables = a.tables.split(',')
    with ProcessPoolExecutor(min(a.jobs, len(a.scans))) as ex:
        rows = [r for part in ex.map(work, [(os.path.abspath(s), a.frames, tables, a.seed, a.keep and os.path.abspath(a.keep), a.raw, a.scan and os.path.abspath(a.scan)) for s in a.scans]) for r in part]
    if a.json:
        json.dump(rows, open(a.json, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    print('differences: mean, mean size, largest (n); length and width in mm against LiDAR on the untouched frame')
    print(f'{"table":9s} sheet found  corner px (median, max)  camera height mm        length                 length, plane known    width                  width, plane known')
    for kind in tables:
        R = [r for r in rows if r['table'] == kind]
        ok = [r for r in R if r.get('d') is not None]
        c = [r['corner'] for r in ok]
        print(f'{kind:9s} {len(ok):4d} of {len(R):3d}  ' + (f'{st.median(c):6.2f} {max(c):8.2f}' if c else f'{"-":>15s}') + '          ' + '  '.join(line(R, k) for k in ('d', 'foundL', 'knownL', 'foundW', 'knownW')))
        for why in sorted({r['why'] for r in R if r['why']} | {'measureFrame: ' + r['foundwhy'] for r in R if r.get('foundwhy')}):
            print(f'{"":11s}{why}: {sum(why in (r["why"], "measureFrame: " + str(r.get("foundwhy"))) for r in R)}')
    if rows:
        print(f'findPaper: median {st.median(r["ms"] for r in rows):.0f} ms; frames with all four corners in the picture: {sum(r["inside"] == 4 for r in rows)} of {len(rows)}')


if __name__ == '__main__':
    sys.stdout.reconfigure(encoding='utf-8')
    main()
