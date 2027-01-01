"""Measure a hand from ordinary photos of it lying on a plain A4 sheet, taken with any phone's own camera app (web/measure/paper.js, no LiDAR).

    python tools/lab/measure_photos.py W:/Hand-Match/scans/a4                         # every photo in the folder, grouped by phone
    python tools/lab/measure_photos.py <folder> --paper 209.8x296.9                   # the sheet as measured with a ruler (width x height, mm)
    python tools/lab/measure_photos.py <folder> --scan scans/_a4/xr                   # also save them as a scan of the app without LiDAR (test_engine.py)
    python tools/lab/measure_photos.py <folder> --real 190,85                         # the hand's real length and width: prints the difference

The photos: right hand palm up on the sheet, all of the hand and some forearm in view, phone straight above at about 35 cm, table not white.
Take 5 or more per phone: the wrist crease is voted for by the photos, as by the frames of a scan (fewer than 3 give no hand length).
Hand points come from MediaPipe in a headless browser (downloaded from its CDN; the photos stay on this computer). The camera's focal length
is read from the photo's EXIF data; photos sent through a chat app have lost it, then --f35 (26 for most iPhones, 29 for iPhone 6) is used.
It writes <folder>/_checked/: every photo with the sheet, the crease line and the measured lines on it. Never put photos of a hand into git.
Needs playwright and pillow; HEIC photos also need pillow-heif (or set the iPhone to Settings > Camera > Formats > Most Compatible).
"""
import argparse, io, json, os, sys

from PIL import Image, ImageDraw, ImageOps

sys.path[:0] = [os.path.dirname(os.path.abspath(__file__)), os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'tests')]
from test_engine import SEEDED, serve                            # noqa: E402

LONG = 1920                                                      # measureFrame's pixel sizes are made for ARKit's 1920 x 1440 pictures
HANDS = 'https://cdn.jsdelivr.net/npm/@mediapipe/hands@0.4.1675469240/'
READY = r'''async cdn => {
  const hands = new Hands({locateFile: f => cdn + f}); let got = null;
  hands.setOptions({maxNumHands: 2, modelComplexity: 1, minDetectionConfidence: 0.5, minTrackingConfidence: 0.5, selfieMode: false});
  hands.onResults(r => { got = r; }); await hands.initialize();
  window.__all = {};
  window.photo = async (url, K, size, who) => {
    const b = await createImageBitmap(await (await fetch(url)).blob()), cv = document.createElement('canvas'), W = cv.width = b.width, H = cv.height = b.height;
    const g = cv.getContext('2d', {willReadFrequently: true}); g.drawImage(b, 0, 0);
    // the right hand's palm: the side measureFrame checks and MediaPipe's label, 'Left' on a picture that is not mirrored (web/site/webcam.js)
    let lm = null, other = false;
    hands.reset();
    for (let k = 0; k < 4; k++) {                                // the tracker settles over a few looks at the same picture
      await hands.send({image: cv});
      (got.multiHandLandmarks || []).forEach((h, i) => {
        const q = h.map(p => [p.x * W, p.y * H]), side = (q[5][0] - q[0][0]) * (q[17][1] - q[0][1]) - (q[5][1] - q[0][1]) * (q[17][0] - q[0][0]);
        if (side < 0 && got.multiHandedness[i].label === 'Left') lm = q; else other = true;
      });
    }
    if (!lm) return {why: other ? 'เห็นมือ แต่ไม่ใช่ฝ่ามือขวาที่หงายอยู่' : 'ไม่เห็นมือ'};
    if (bendDeg(lm) > 30) return {why: 'นิ้วงอ', lm};
    const img = g.getImageData(0, 0, W, H).data, p = findPaper(img, W, H, lm, K, size);
    if (!p.plane) return {why: p.why, lm, corners: p.corners, rms: p.rms};
    const r = measureFrame(p.clean(), W, H, null, null, K, lm, true, {plane: p.plane});
    if (r.reject) return {why: r.reject, lm, corners: p.corners, rms: p.rms};
    (window.__all[who] = window.__all[who] || []).push(r);
    return {lm, corners: p.corners, rms: p.rms, sides: p.sides, d: r.dist, tilt: r.tilt, L: r.m._hl_crease || null, W: r.m.hand_width || null, spread: r.m._spread, wide: p.wide, lines: r.lines.map(l => [l[0], l[1], l[2]])};
  };
}'''
SUM = r'''who => { const s = summarize(window.__all[who], true), v = {}; for (const [k, label] of METRICS) if (s[k]) v[k] = [label, s[k].median, s[k].p25, s[k].p75]; return {v, crease: s._crease, flat: s._hl_flat}; }'''


def read(path, f35):
    """The photo upright at LONG pixels, its phone, and the camera K; the focal length is in 35 mm terms, over the picture's diagonal."""
    if path.lower().endswith(('.heic', '.heif')):
        try:
            import pillow_heif
        except ImportError:
            return None
        pillow_heif.register_heif_opener()
    im = Image.open(path)
    exif = im.getexif()
    f = exif.get_ifd(0x8769).get(0xA405)
    phone = str(exif.get(0x0110) or 'ไม่ทราบรุ่น')
    im = ImageOps.exif_transpose(im).convert('RGB')
    s = LONG / max(im.size)
    im = im.resize((round(im.width * s), round(im.height * s)), Image.LANCZOS)
    fpx = (f or f35) * (im.width ** 2 + im.height ** 2) ** 0.5 / 43.267
    return im, phone, [fpx, fpx, (im.width - 1) / 2, (im.height - 1) / 2], f


def draw(im, r, path):
    d = ImageDraw.Draw(im)
    if r.get('corners'):
        d.line([tuple(q) for q in r['corners'] + r['corners'][:1]], fill=(255, 0, 60), width=3)
    for q in r.get('lm') or []:
        d.ellipse([q[0] - 4, q[1] - 4, q[0] + 4, q[1] + 4], outline=(0, 160, 255), width=2)
    for a, b, name in r.get('lines') or []:
        if name.startswith(('Len', 'W ', 'รอย')):
            d.line([tuple(a), tuple(b)], fill=(0, 200, 90), width=3)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    im.save(path, quality=88)


def main():
    from playwright.sync_api import sync_playwright
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('folder')
    ap.add_argument('--paper', default='210x297', help='the sheet, width x height in mm')
    ap.add_argument('--real', help="the hand's real length,width in mm (tape on the skin; keep them out of git)")
    ap.add_argument('--f35', type=float, default=26, help='focal length (35 mm terms) for photos that do not say')
    ap.add_argument('--scan', help='folder for the photos in the form the app saves a scan in')
    a = ap.parse_args()
    frames = []
    w, h = sorted(float(v) for v in a.paper.lower().split('x'))
    real = dict(zip(('hand_length', 'hand_width'), map(float, a.real.split(',')))) if a.real else {}
    names = sorted(n for n in os.listdir(a.folder) if n.lower().endswith(('.jpg', '.jpeg', '.png', '.webp', '.heic', '.heif')))
    if not names:
        raise SystemExit(f'no photos in {a.folder}')
    now = {}
    with sync_playwright() as p:
        exe = os.environ.get('CHROME')
        b = p.chromium.launch(executable_path=exe) if exe else p.chromium.launch()
        pg = b.new_page()
        pg.set_default_timeout(120000)
        pg.add_init_script(SEEDED)
        pg.route('**/photo-now*', lambda r: r.fulfill(body=now['jpg'], content_type='image/jpeg'))
        pg.goto(f'http://127.0.0.1:{serve()}/tests/card_test.html')
        pg.add_script_tag(url=HANDS + 'hands.js')
        pg.add_script_tag(url='/web/measure/paper.js')
        pg.evaluate(READY, HANDS)
        used, phones = 0, []
        for n in names:
            got = read(os.path.join(a.folder, n), a.f35)
            if not got:
                print(f'{n}: HEIC, อ่านไม่ได้ (ต้องมี pillow-heif)')
                continue
            im, phone, K, f = got
            buf = io.BytesIO()
            im.save(buf, 'JPEG', quality=97)
            now['jpg'] = buf.getvalue()
            r = pg.evaluate('([u, K, s, who]) => window.photo(u, K, s, who)', [f'/photo-now?{n}', K, {'w': w, 'h': h}, phone])
            draw(im, r, os.path.join(a.folder, '_checked', os.path.splitext(n)[0] + '.jpg'))
            head = f'{n} [{phone}{"" if f else f", ไม่มีค่าเลนส์ ใช้ {a.f35:g}"}]'
            if r.get('why'):
                print(f'{head}: ไม่ผ่าน {r["why"]}' + (f' (คลาด {r["rms"]:.1f} มม.)' if r.get('rms') else ''))
                continue
            used += 1
            if a.scan:                                           # like ScanStore.swift: 1920 x 1440 pictures, lying, no depth
                os.makedirs(a.scan, exist_ok=True)
                name = f'f{len(frames):03d}.jpg'
                Image.open(io.BytesIO(now['jpg'])).save(os.path.join(a.scan, name), quality=92)
                frames.append({'jpg': name, 'K': K, 'lm': r['lm'], 'round': 1, 't': float(len(frames)), 'look': [0, -1, 0]})
                json.dump({'version': 1, 'app': 'photos', 'palmUp': True, 'image': {'w': im.width, 'h': im.height}, 'paper': {'w': w, 'h': h}, 'frames': frames},
                          open(os.path.join(a.scan, 'manifest.json'), 'w', encoding='utf-8'))
            if phone not in phones:
                phones.append(phone)
            one = lambda v: '-' if v is None else f'{v:.1f}'
            print(f'{head}: กล้องสูง {r["d"]:.0f} มม. เอียง {r["tilt"]:.0f}° กระดาษคลาด {r["rms"]:.2f} มม. (ดูกว้าง {r["wide"]:.1f}) เห็นขอบ {"/".join(f"{100 * v:.0f}" for v in r["sides"])}% ยาวแนวโต๊ะ {one(r["L"])} กว้าง {one(r["W"])}')
        for who in phones:
            s = pg.evaluate(SUM, who)
            print(f'\n== {who}: รอยพับข้อมือเจอใน {s["crease"]["found"]}/{s["crease"]["of"]} รูป')
            for k, (label, mid, lo, hi) in s['v'].items():
                if k in ('hand_length', 'hand_width'):
                    print(f'   {label}: {mid:.1f} มม. (ครึ่งกลางของรูป {lo:.1f}–{hi:.1f})' + (f'  ต่างจากค่าจริง {mid - real[k]:+.1f}' if k in real else ''))
            if 'hand_length' not in s['v']:
                print('   ไม่ได้ความยาวมือ: ต้องเห็นรอยพับข้อมือชัดอย่างน้อย 3 รูป')
        b.close()
    print(f'\nวัดได้ {used} จาก {len(names)} รูป · ภาพตรวจอยู่ใน {os.path.join(a.folder, "_checked")}')


if __name__ == '__main__':
    sys.stdout.reconfigure(encoding='utf-8')
    main()
