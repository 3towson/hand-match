#!/usr/bin/env python3
"""The outline the app draws around the hand before a scan (ios/Shared/HandEdge.swift), on real scans.

    python tests/test_outline.py scans/<scan> [scans/<scan> ...] [--frame 18] [--picture outline.png]

Builds that very file with swiftc, runs it on one frame of each scan without Vision's cut-out (which only an iPhone has) and prints how far the outline
lies from the edge of web/measure/measure.js's own mask (colours and LiDAR), in mm, fingers and palm up to the wrist: mean and the largest 5%. Next to it the
shape drawn from the 21 points alone, which the app falls back on. "none": hand and table look too much alike, the app then asks the cut-out alone.
On a patterned or shiny table that mask can be the wrong one: look at the picture (green: the outline, magenta: the mask; it shows a real hand, so
never commit it). Exit code 1 when an outline is missing or over 0.8 mm off on average (the mask itself cuts into skin in the hand's own shade).

Needs swiftc (macOS, or Linux with Ubuntu's swiftlang), node, numpy and opencv-python. There is no Swift on the owner's PCs: for cloud sessions.
"""
import argparse, json, os, shutil, subprocess, sys, tempfile
import cv2
import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RUN = r"""
import Foundation
@main struct Main {
    static func main() {                                            // picture.nv12 w h "x y x y ..." out.json
        let a = CommandLine.arguments, w = Int(a[2])!, h = Int(a[3])!
        let d = [UInt8](try! Data(contentsOf: URL(fileURLWithPath: a[1]))), v = a[4].split(separator: " ").map { Double($0)! }
        let hand = (0..<21).map { CGPoint(x: v[2 * $0], y: v[2 * $0 + 1]) }
        d.withUnsafeBufferPointer { p in
            let pic = HandEdge.Picture(w: w, h: h, luma: p.baseAddress!, lumaRow: w, chroma: p.baseAddress! + w * h, chromaRow: w)
            let t = Date(), edge = HandEdge.trace(pic, hand: hand, cutOut: nil), ms = Date().timeIntervalSince(t) * 1000
            let s = edge.map { "[" + $0.map { "[\($0.x),\($0.y)]" }.joined(separator: ",") + "]" } ?? "null"
            try! "{\"ms\": \(ms), \"edge\": \(s)}".write(toFile: a[5], atomically: true, encoding: .utf8)
        }
    }
}
"""
MASK = r"""
const fs = require('fs'), vm = require('vm'), [, , src, dir] = process.argv, el = () => ({style: {}, appendChild() {}, addEventListener() {}});
const c = vm.createContext({console, Math, Float32Array, Uint8Array, URLSearchParams, window: {}, location: {search: ''},
                            document: {getElementById: el, querySelector: el, createElement: el, querySelectorAll: () => []}});
vm.runInContext(fs.readFileSync(src, 'utf8') + '\n;globalThis.measure = measureFrame;', c);
const f = JSON.parse(fs.readFileSync(dir + '/frame.json')), read = n => new Uint8Array(fs.readFileSync(n));
const depth = {w: 256, h: 192, data: new Float32Array(read(f.depth).buffer).map(v => v * 1000)}, sure = {w: 256, h: 192, data: read(f.conf)};
const r = c.measure(new Uint8ClampedArray(fs.readFileSync(dir + '/p.rgba')), f.w, f.h, depth, sure, f.K, f.lm, f.palmUp);
if (r.reject) { console.log(r.reject); process.exit(1); }
fs.writeFileSync(dir + '/mask', Buffer.from(r.mask)); fs.writeFileSync(dir + '/mask.json', JSON.stringify({...r.roi, gap: r.gap, dist: r.dist}));
"""


def ring(mask):
    c, _ = cv2.findContours(mask, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)
    return max(c, key=cv2.contourArea)[:, 0].astype(float)


def from_points(p, w, h):
    """HandGuide.fromPoints: the palm, a stretch of wrist and capsules along the fingers."""
    span = np.hypot(*(p[5] - p[17])); fw = span / 3.3; m = np.zeros((h, w), np.uint8)
    palm = np.int32(p[[0, 1, 5, 9, 13, 17]])
    cv2.fillPoly(m, [palm], 255); cv2.polylines(m, [palm], True, 255, int(fw))
    end = p[0] + (p[0] - p[9]) * .45; d = (end - p[0]) / np.hypot(*(end - p[0])); n = np.array([-d[1], d[0]]) * span * .45
    cv2.fillPoly(m, [np.int32([p[0] + n, end + n, end - n, p[0] - n])], 255)
    for a in (1, 5, 9, 13, 17):
        cv2.polylines(m, [np.int32(p[a:a + 4])], False, 255, int(round(fw * (1.15 if a == 1 else 1))))
    return ring(m)


def apart(a, b, p, w, h, mm):
    """Both ways between two outlines, above the wrist: mean and 95% in mm."""
    up = (p[9] - p[0]) / np.hypot(*(p[9] - p[0]))

    def even(c):
        c = np.r_[c, c[:1]]; s = np.r_[0, np.cumsum(np.hypot(*np.diff(c, axis=0).T))]; t = np.arange(0, s[-1], 3)
        return np.stack([np.interp(t, s, c[:, i]) for i in (0, 1)], 1)

    def one(a, b):
        m = np.full((h, w), 255, np.uint8); cv2.polylines(m, [np.int32(np.round(b))], True, 0, 1)
        d = cv2.distanceTransform(m, cv2.DIST_L2, 5); i = np.clip(np.round(a[(a - p[0]) @ up > 0]).astype(int), 0, [w - 1, h - 1])
        return d[i[:, 1], i[:, 0]] * mm
    a, b = even(a), even(b); d = np.r_[one(a, b), one(b, a)]
    return d.mean(), np.percentile(d, 95)


def main():
    ap = argparse.ArgumentParser(); ap.add_argument('scans', nargs='+'); ap.add_argument('--frame', type=int, default=18); ap.add_argument('--picture')
    args = ap.parse_args(); bad = 0; shown = []
    for tool in ('swiftc', 'node'):
        if not shutil.which(tool): sys.exit(f'{tool} is not installed here')
    with tempfile.TemporaryDirectory() as t:
        open(t + '/Run.swift', 'w').write(RUN); open(t + '/mask.js', 'w').write(MASK)
        shutil.copy(ROOT + '/ios/Shared/HandEdge.swift', t)
        subprocess.run(['swiftc', '-O', '-parse-as-library', t + '/HandEdge.swift', t + '/Run.swift', '-o', t + '/outline'], check=True)
        print('%-24s %6s %16s %16s %7s' % ('mm from the mask', 'colour', 'points alone', 'outline', 'ms'))
        for scan in args.scans:
            m = json.load(open(scan + '/manifest.json')); there = [f for f in m['frames'] if os.path.exists(f'{scan}/{f["jpg"]}')]
            f = min(there, key=lambda f: abs(int(f['jpg'][1:-4]) - args.frame)); k = f['jpg'][1:-4]
            im = cv2.imread(f'{scan}/{f["jpg"]}'); h, w = im.shape[:2]; p = np.array(f['lm'], float)
            yc = cv2.cvtColor(im, cv2.COLOR_BGR2YCrCb); half = [cv2.resize(yc[..., i], (w // 2, h // 2), interpolation=cv2.INTER_AREA) for i in (2, 1)]
            open(t + '/p.nv12', 'wb').write(yc[..., 0].tobytes() + np.stack(half, -1).tobytes()); cv2.cvtColor(im, cv2.COLOR_BGR2RGBA).tofile(t + '/p.rgba')
            json.dump(dict(w=w, h=h, K=f['K'], lm=f['lm'], palmUp=m.get('palmUp', True), depth=os.path.abspath(f'{scan}/d{k}.bin'),
                           conf=os.path.abspath(f'{scan}/c{k}.bin')), open(t + '/frame.json', 'w'))
            subprocess.run([t + '/outline', t + '/p.nv12', str(w), str(h), ' '.join(f'{x} {y}' for x, y in p), t + '/o.json'], check=True)
            o = json.load(open(t + '/o.json')); edge = np.array(o['edge']) if o['edge'] else None; name = os.path.basename(scan.rstrip('/\\'))[5:] + '_' + k
            r = subprocess.run(['node', t + '/mask.js', ROOT + '/web/measure/measure.js', t], capture_output=True, text=True)
            if r.returncode: print('%-24s no mask: %s' % (name, (r.stdout or r.stderr).strip()[:80])); continue
            j = json.load(open(t + '/mask.json')); full = np.zeros((h, w), np.uint8); mw, mh = min(w - j['X0'], round(j['mw'] / j['s'])), min(h - j['Y0'], round(j['mh'] / j['s']))
            full[j['Y0']:j['Y0'] + mh, j['X0']:j['X0'] + mw] = (cv2.resize(np.fromfile(t + '/mask', np.uint8).reshape(j['mh'], j['mw']) * 255, (mw, mh)) > 127) * 255
            ref = ring(full); mm = j['dist'] / f['K'][0]; line = '%-24s %6.1f %7.1f / %5.1f  ' % ((name, j['gap']) + apart(from_points(p, w, h), ref, p, w, h, mm))
            if edge is None: bad += 1; print(line + '%15s' % 'none')
            else:
                d = apart(edge, ref, p, w, h, mm); bad += d[0] > .8; print(line + '%7.1f / %5.1f  %6.0f' % (d + (o['ms'],)))
                cv2.polylines(im, [np.int32(np.round(edge))], True, (0, 255, 0), 2, cv2.LINE_AA)
            cv2.polylines(im, [np.int32(ref)], True, (255, 0, 255), 1, cv2.LINE_AA)
            x0, y0 = np.maximum(p.min(0) - 130, 0).astype(int); x1, y1 = (p.max(0) + 130).astype(int)
            cut = cv2.rotate(im[y0:y1, x0:x1], cv2.ROTATE_90_CLOCKWISE); shown.append(cv2.resize(cut, (int(cut.shape[1] * 900 / cut.shape[0]), 900)))
    if args.picture and shown: cv2.imwrite(args.picture, np.hstack(shown))
    sys.exit(1 if bad else 0)


if __name__ == '__main__':
    main()
