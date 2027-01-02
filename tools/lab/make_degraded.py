"""Copies of real scans with bad light, difficult tables, and things worn on the hand, to see how far they move the measurement.

    python tools/lab/make_degraded.py scans/pull-1219c/Scans/2026-12-19_08-31-02 ...     # writes scans/_bad/<condition>/<scan>/
    python tools/lab/make_degraded.py --only shadow-white,dim45 --seed 2 --out scans/_bad2 <scans>

The hand's own pixels and the LiDAR depth stay as they were, so the right answer is the value of the untouched copy
(condition "clean"); everything around the hand is painted again as another table, with shadows, or the whole picture is
relit. The hand is cut out with the measuring code's own mask (the engine on disk), so make the copies once and run both
versions of a change on the same ones. Colours, shadow direction and texture differ from scan to scan (--seed).
Skin from black to very fair in the light the app's camera gives it, lamps that flicker, a wrist crease hard to see and one drawn with a pen (2027-01-02, for a classroom).
Things worn (WEAR: ring, watch, hair tie, sleeve, long painted nails) and other skin colours are painted over the hand's own
pixels, a sleeve or a strap so many mm up the arm from the wrist crease; what they hide is really gone, so a "sleeve-over" copy
has no right hand length, only a wrong one.
What it cannot show: how LiDAR itself reads another table or a thick sleeve, and light that changes the hand's outline or the camera's focus.
Needs numpy, pillow and playwright. The copies show a real hand: keep them inside scans/ (git-ignored).
"""
import argparse, base64, json, os, re, shutil, sys, zlib
from concurrent.futures import ProcessPoolExecutor

import numpy as np
from PIL import Image

sys.path[:0] = [os.path.dirname(os.path.abspath(__file__)), os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'tests')]
from test_engine import ROOT, SEEDED, serve  # noqa: E402

FRAMES = 12                                         # frames per copy: the first round, or the straightest of an old scan
CALL = '    results.push(r);'                        # in web/measure/engine_main.js, where a measured frame is kept
MASKS = '''async base => { const out = [];
  window.__keep = (r, lm) => { if (r.reject) return; let s = ''; for (let i = 0; i < r.mask.length; i += 8192) s += String.fromCharCode(...r.mask.subarray(i, i + 8192));
    const c = r.lines.find(l => l[2] === 'รอยพับ');
    out.push({lm: lm[0], roi: r.roi, dist: r.dist, mask: btoa(s), crease: c ? [(c[0][0] + c[1][0]) / 2, (c[0][1] + c[1][1]) / 2] : null, line: c ? [c[0], c[1]] : null}); };
  await window.runScan(base); return {err: window.__error || null, out}; }'''


def box(a, r):
    """Mean over a (2r+1)² window, edges repeated."""
    r = int(round(r))
    if r < 1:
        return a
    for ax in (0, 1):
        p = np.pad(a, [(r + 1, r) if k == ax else (0, 0) for k in range(a.ndim)], mode='edge')
        c = np.cumsum(p, axis=ax, dtype=np.float64)
        n = a.shape[ax]
        hi, lo = np.take(c, np.arange(2 * r + 1, 2 * r + 1 + n), ax), np.take(c, np.arange(0, n), ax)
        a = ((hi - lo) / (2 * r + 1)).astype(np.float32)
    return a


def blur(a, sigma):
    for _ in range(3):
        a = box(a, sigma)
    return a


def waves(rng, shape, size):
    """Smooth random field, sd 1, features about `size` pixels."""
    k = max(1, int(size / 4))
    small = rng.standard_normal((shape[0] // k + 3, shape[1] // k + 3)).astype(np.float32)
    small = blur(small, 2)
    big = np.asarray(Image.fromarray(small).resize((shape[1], shape[0]), Image.BICUBIC))
    return (big - big.mean()) / (big.std() + 1e-6)


def table(kind, rng, shape, mm, skin):
    """The new table's colours, (h, w, 3); mm = pixels per millimetre."""
    h, w = shape
    y, x = np.mgrid[0:h, 0:w].astype(np.float32) / mm
    a = rng.uniform(0, np.pi)
    along, across = x * np.cos(a) + y * np.sin(a), -x * np.sin(a) + y * np.cos(a)
    pick = lambda *c: np.array(c[rng.integers(len(c))], np.float32)
    flat = lambda c: np.broadcast_to(np.asarray(c, np.float32), (h, w, 3)).copy()
    if kind == 'white':
        return flat(pick([222, 222, 218], [205, 208, 212], [232, 226, 214]))
    if kind == 'grey':
        return flat(pick([120, 122, 125], [150, 148, 145], [95, 98, 104]))
    if kind == 'skin':                               # a beige or pinkish table close to this hand's colour
        return flat(skin * rng.uniform([0.82, 0.86, 0.9], [1.05, 1.08, 1.12]))
    if kind in ('wood', 'darkwood'):
        c1, c2 = (np.array(c, np.float32) for c in ((([205, 165, 120], [172, 130, 88]), ([188, 148, 108], [150, 110, 75]))[rng.integers(2)] if kind == 'wood' else ([112, 74, 48], [74, 46, 30])))
        t = 0.5 + 0.5 * np.sin(2 * np.pi * (across / rng.uniform(5, 12) + 0.6 * waves(rng, shape, 40 * mm)))
        t = np.clip(0.7 * t + 0.3 * (0.5 + 0.5 * waves(rng, shape, 1.5 * mm)), 0, 1)[..., None]
        return c1 * t + c2 * (1 - t)
    if kind == 'pattern':                            # a printed cloth or cover: three colours in blobs
        cs = [np.array(c, np.float32) for c in ([[40, 52, 92], [214, 205, 188], [176, 58, 52]], [[230, 228, 220], [62, 96, 74], [196, 150, 96]])[rng.integers(2)]]
        f, g = waves(rng, shape, 14 * mm), waves(rng, shape, 9 * mm)
        out = flat(cs[0])
        out[f > 0.2] = cs[1]
        out[(g > 0.7)] = cs[2]
        return box(out, 1)
    if kind == 'stripes':
        t = np.clip(np.sin(2 * np.pi * across / rng.uniform(8, 18)) * 6 + 0.5, 0, 1)[..., None]
        return np.array([55, 50, 48], np.float32) * t + np.array([205, 198, 188], np.float32) * (1 - t)
    if kind == 'edge':                               # the hand half on a dark mouse mat, half on a light desk
        t = np.clip((along - along[h // 2, w // 2] - rng.uniform(-25, 25)) * mm + 0.5, 0, 1)[..., None]
        return flat([42, 43, 47]) * t + flat(pick([222, 220, 214], [196, 160, 120])) * (1 - t)
    if kind == 'glare':                              # a dark shiny table with the lamp's reflections
        out = flat([38, 38, 42])
        for _ in range(4):
            cx, cy, r = rng.uniform(0, w / mm), rng.uniform(0, h / mm), rng.uniform(8, 22)
            out += (215 * np.exp(-(((x - cx) ** 2 + (y - cy) ** 2) / r ** 2) ** 2))[..., None]
        return np.minimum(out, 250)
    raise ValueError(kind)


# condition: table (None = the scan's own), k = darkness of the cast shadow, c = of the contact shadow, light on everything
CONDITIONS = {
    'clean': {}, 'repaint': {'table': 'same'},       # repaint: the same table painted flat, what the painting itself costs
    'shadow-white': {'table': 'white', 'k': 0.5, 'c': 0.35}, 'contact-white': {'table': 'white', 'c': 0.5},
    'shadow-grey': {'table': 'grey', 'k': 0.55, 'c': 0.35}, 'shadow-own': {'table': 'same', 'k': 0.55, 'c': 0.35},
    'skin': {'table': 'skin', 'k': 0.25, 'c': 0.25}, 'wood': {'table': 'wood', 'k': 0.35, 'c': 0.3},
    'darkwood': {'table': 'darkwood', 'k': 0.35, 'c': 0.3}, 'pattern': {'table': 'pattern', 'k': 0.3, 'c': 0.3},
    'stripes': {'table': 'stripes', 'c': 0.3}, 'glare': {'table': 'glare'},
    'sidelight': {'table': 'grey', 'k': 0.5, 'c': 0.3, 'side': 0.45}, 'warm-dim': {'table': 'grey', 'k': 0.3, 'c': 0.3, 'gain': [0.62, 0.47, 0.28], 'noise': 5},
    'dim45': {'gain': [0.45] * 3, 'noise': 6}, 'dim25': {'gain': [0.25] * 3, 'noise': 8},
    'sun': {'table': 'white', 'k': 0.72, 'c': 0.2, 'gain': [1.28, 1.25, 1.18], 'noise': 2}, 'mat-edge': {'table': 'edge', 'c': 0.3},
    'skin-brown': {'tone': [0.74, 0.62, 0.52]}, 'skin-dark': {'tone': [0.5, 0.38, 0.3]},
    'skin-dark-white': {'table': 'white', 'k': 0.4, 'c': 0.35, 'tone': [0.5, 0.38, 0.3]},
    # from 2027-01-02: skin as the app's camera really shows it (SteadyLight makes the palm as bright as any other, the table with it): black, about a third of the light back, and very fair
    'skin-deep-lit': {'tone': [0.6, 0.5, 0.44], 'lit': True}, 'skin-deep-lit-white': {'table': 'white', 'k': 0.4, 'c': 0.35, 'tone': [0.6, 0.5, 0.44], 'lit': True},
    'skin-deep-lit-wood': {'table': 'darkwood', 'k': 0.35, 'c': 0.3, 'tone': [0.6, 0.5, 0.44], 'lit': True}, 'skin-fair': {'fair': 0.5}, 'skin-fair-white': {'table': 'white', 'k': 0.4, 'c': 0.35, 'fair': 0.5},
    # lamps that flicker 100 times a second, in pictures taken with another exposure than 1/100 s: dark bands across the sensor's rows, another place in every picture.
    # The owner's clip of a desk under such lamps (iPhone 13 Pro, 60 pictures a second, 2027-01-02): 0.07-0.11, one beat 2.1 pictures high; he has seen it worse
    'flicker': {'band': 0.25}, 'flicker-strong': {'band': 0.6}, 'flicker-white': {'table': 'white', 'k': 0.4, 'c': 0.35, 'band': 0.4}, 'flicker-deep': {'tone': [0.6, 0.5, 0.44], 'lit': True, 'band': 0.4},
    # a wrist crease hard to see (so much of its contrast gone), and the same with a line drawn along it with a pen
    'crease-faint': {'faint': 0.6}, 'crease-gone': {'faint': 0.95}, 'crease-pen': {'faint': 0.95, 'pen': [38, 46, 110]}, 'crease-pen-deep': {'tone': [0.6, 0.5, 0.44], 'lit': True, 'faint': 0.95, 'pen': [24, 24, 30]},
    'ring-gold': {'wear': 'ring', 'colour': [206, 168, 84]}, 'ring-silver': {'wear': 'ring', 'colour': [196, 198, 204]},
    'ring-black': {'wear': 'ring', 'colour': [34, 34, 38]},
    'watch': {'wear': 'strap', 'up': [14, 22], 'wide': 20}, 'hairtie': {'wear': 'strap', 'up': [7, 14], 'wide': 4},
    'sleeve-near': {'wear': 'sleeve', 'up': [5, 9]}, 'sleeve-far': {'wear': 'sleeve', 'up': [14, 24]}, 'sleeve-over': {'wear': 'sleeve', 'up': [-12, -5]},
    'nails-red': {'wear': 'nails', 'colour': [178, 28, 44]}, 'nails-pink': {'wear': 'nails', 'colour': [226, 138, 152]},
    'nails-plain': {'wear': 'nails', 'colour': [226, 204, 190]}}
CLOTH = [[36, 38, 46], [206, 204, 200], [150, 40, 46], [70, 92, 132], [196, 160, 134]]       # black, white, red, denim, beige near skin
STRAP = [[30, 30, 33], [104, 66, 42], [188, 190, 196]]


def wear(fr, cond, part, rng, noise):
    """What the hand wears, painted over `part`. rng: the same for every frame of a scan, so the thing keeps its place and colour."""
    c, mm, o = CONDITIONS[cond], fr.mm, np.array(fr.box[:2], np.float32)
    h, w = fr.hand.shape
    y, x = np.mgrid[0:h, 0:w].astype(np.float32)
    lm = fr.lm - o
    unit = lambda v: v / max(1e-6, float(np.hypot(*v)))

    def along(p, u):                                 # mm along u and across it, from p
        return ((x - p[0]) * u[0] + (y - p[1]) * u[1]) / mm, ((y - p[1]) * u[0] - (x - p[0]) * u[1]) / mm

    def put(a, colour, shade):                       # a: how much of each pixel the thing covers
        nonlocal part
        a = np.clip(a, 0, 1)[..., None]
        part = part * (1 - a) + (np.asarray(colour, np.float32) * shade[..., None] + noise[:h, :w] * 2) * a

    soft = lambda d: np.clip(d * mm + 0.5, 0, 1)     # inside where d (mm) > 0, with a one-pixel edge
    grown = lambda r: np.clip(box(fr.hand, r * mm) * (2 * r * mm + 1), 0, 1)                  # the hand and r mm around it
    if c['wear'] == 'ring':
        f = rng.choice([9, 13])                      # middle or ring finger, where the finger's base is measured
        a, b = lm[f], lm[f + 1]
        wide, at = rng.uniform(2.5, 6), rng.uniform(0.45, 0.62)
        t, q = along(a + (b - a) * at, unit(b - a))
        near = np.hypot(*(lm[5] - lm[17])) / 3.3 / mm * 0.62                                 # stay on this finger
        put(soft(wide / 2 - abs(t)) * soft(near - abs(q)) * grown(0.9), c['colour'], 0.62 + 0.5 * np.exp(-((q + 2) / 4) ** 2))
    elif c['wear'] in ('strap', 'sleeve'):
        t, q = along(fr.crease - o, unit(lm[9] - lm[0]))                                      # t < 0: up the arm
        up = rng.uniform(*c['up'])
        colours = STRAP if c['wear'] == 'strap' else CLOTH
        colour = colours[rng.integers(len(colours))]
        if c['wear'] == 'strap':
            edge, over = -t - up, soft(-t - up) * soft(t + up + c['wide']) * grown(1.5)
            shade = 0.85 + 0.3 * np.exp(-(q / 14) ** 2)
        else:                                        # a loose cuff: wider than the arm, its rim not quite straight, with folds
            edge = -t - up + 1.5 * np.sin(q / rng.uniform(5, 9) + rng.uniform(0, 6))
            over = soft(edge) * grown(rng.uniform(4, 9))
            shade = 1 + 0.13 * np.sin(q / rng.uniform(3, 6) + t / rng.uniform(8, 20))
        dark = 1 - 0.55 * np.exp(-np.maximum(-edge, 0) / 2) * (edge < 0) * fr.hand         # its shadow on the skin
        part = part * dark[..., None]
        put(over, colour, shade)
    elif c['wear'] == 'nails':
        long = rng.uniform(3.5, 7)
        for a, b in ((6, 8), (10, 12), (14, 16), (18, 20)):
            u = unit(lm[b] - lm[a])
            t, q = along(lm[b], u)
            wide = np.hypot(*(lm[5] - lm[17])) / 3.3 / mm * 0.36
            on = (abs(q) < 1.5) & (fr.hand > 0.5) & (abs(t) < 16)
            if not on.any():
                continue
            end = t[on].max()                        # where the flesh ends; the nail grows on behind it, rounded
            tip = end + long - 0.35 * long * (q / wide) ** 2
            put(soft(wide - abs(q)) * soft(tip - t) * soft(t - end + 6) * (1 - fr.a[..., 0]), c['colour'], 0.9 + 0.25 * np.exp(-(q / 2) ** 2))
    return part


class Frame:
    """One picture taken apart once for all conditions: how much of each pixel is hand (a), and the shadow it can cast."""

    def __init__(self, img, m):
        roi, s, self.img = m['roi'], m['roi']['s'], img
        H, W = img.shape[:2]
        self.box = X0, Y0, X1, Y1 = roi['X0'], roi['Y0'], min(W, int(roi['X0'] + roi['mw'] / s)), min(H, int(roi['Y0'] + roi['mh'] / s))
        self.mm, self.part = m['f'] / m['dist'], img[Y0:Y1, X0:X1].astype(np.float32)
        yy = np.minimum(((np.arange(Y0, Y1) - Y0) * s).astype(int), roi['mh'] - 1)
        xx = np.minimum(((np.arange(X0, X1) - X0) * s).astype(int), roi['mw'] - 1)
        self.hand = m['mask'][yy][:, xx].astype(np.float32)
        near = box(self.hand, 5)
        sure, out = (near > 0.999).astype(np.float32), (near < 0.001).astype(np.float32)
        mean = lambda sel: box(self.part * sel[..., None], 14) / np.maximum(box(sel, 14), 1e-3)[..., None]
        F, B = mean(sure), mean(out)                 # the hand's and the table's own colour next to each edge pixel
        d = F - B
        a = np.clip(((self.part - B) * d).sum(-1) / np.maximum((d * d).sum(-1), 1), 0, 1)
        self.a = np.where(sure > 0, 1, np.where(out > 0, 0, a))[..., None].astype(np.float32)
        self.table = np.where(out[..., None] > 0, self.part, B)
        self.lm, self.crease, self.line = np.array(m['points'], np.float32)[:, :2], np.array(m['crease'], np.float32), np.array(m['line'], np.float32)
        self.skin, self.own = self.part[sure > 0].mean(0), np.median(self.part[out > 0], 0)

    def shadow(self, dy, dx, sigma):
        """The hand's outline moved by (dy, dx) and blurred, worked out at a quarter of the size."""
        q, h = 4, self.hand[::4, ::4]
        dy, dx = int(round(dy / q)), int(round(dx / q))
        pad = np.pad(h, ((abs(dy), abs(dy)), (abs(dx), abs(dx))), mode='edge')
        h = blur(pad[abs(dy) - dy:, abs(dx) - dx:][:h.shape[0], :h.shape[1]], max(1, sigma / q))
        return np.asarray(Image.fromarray(h.astype(np.float32)).resize(self.hand.shape[::-1], Image.BILINEAR))


light = lambda v: np.clip(v / 255, 0, 1) ** 2.2        # the picture's numbers as light, and back
number = lambda v: 255 * np.clip(v, 0, 1) ** (1 / 2.2)


def wrist(fr, cond, part, rng):
    """The crease at the wrist fainter, and a pen's line along it, a little shaky, as somebody draws it."""
    c, mm, o = CONDITIONS[cond], fr.mm, np.array(fr.box[:2], np.float32)
    h, w = fr.hand.shape
    y, x = np.mgrid[0:h, 0:w].astype(np.float32)
    lm, (a, b) = fr.lm - o, fr.line - o
    v = (b - a) / max(1e-6, float(np.hypot(*(b - a))))
    u = np.array([-v[1], v[0]]) * (1 if np.dot([-v[1], v[0]], lm[9] - lm[0]) > 0 else -1)      # towards the fingers
    at = (a + b) / 2
    t, q = ((x - at[0]) * u[0] + (y - at[1]) * u[1]) / mm, ((x - at[0]) * v[0] + (y - at[1]) * v[1]) / mm
    near = np.clip((16 - abs(t)) / 4, 0, 1)[..., None] * fr.a * c['faint']                       # 12 mm up and down it, then fading
    weight = np.maximum(box(fr.hand, 3.5 * mm), 1e-3)[..., None]
    part = part * (1 - near) + box(part * fr.hand[..., None], 3.5 * mm) / weight * near
    if c.get('pen'):
        way = 0.5 * np.sin(q / rng.uniform(5, 9) + rng.uniform(0, 6)) + rng.uniform(-0.4, 0.4)
        on = np.clip((rng.uniform(0.3, 0.5) - abs(t - way)) * mm + 0.5, 0, 1) * (abs(q) < rng.uniform(13, 19)) * fr.hand
        part = part * (1 - 0.8 * on[..., None]) + np.array(c['pen'], np.float32) * 0.8 * on[..., None]
    return part


def damage(fr, cond, big, rng, noise, own):
    """The picture of `fr` under a condition; big: that table for the whole picture; rng: the same for every frame of a scan."""
    c, part, (X0, Y0, X1, Y1) = CONDITIONS[cond], fr.part, fr.box
    grain = lambda sd: noise[Y0:Y1, X0:X1] * sd
    if big is not None:
        shade = np.ones(fr.hand.shape, np.float32)
        if c.get('k'):
            th, off, soft = rng.uniform(0, 2 * np.pi), rng.uniform(4, 11) * fr.mm, rng.uniform(1.2, 3.5) * fr.mm
            shade *= 1 - c['k'] * fr.shadow(off * np.sin(th), off * np.cos(th), soft / 1.7)
        if c.get('c'):                               # the dark rim where the hand meets the table
            shade *= 1 - c['c'] * np.clip(2 * fr.shadow(0, 0, 2.2 * fr.mm), 0, 1)
        tint = np.stack([shade ** 1.05, shade, shade ** 0.93], -1)       # shadows are a little blue
        part = part + (big[Y0:Y1, X0:X1] * tint + grain(2.5) - fr.table) * (1 - fr.a)      # picture = a hand + (1 - a) table
    skin = np.clip(fr.a * 1.5, 0, 1)                 # `a` takes the shaded sides of the fingers for part table: they would keep their old colour, a light rim round the hand
    if c.get('tone'):                                # another skin colour: the hand's own shading and lines, less light back
        part = part * (1 + skin * (np.array(c['tone'], np.float32) - 1))
    if c.get('fair'):                                # towards a very fair hand: less colour and fainter lines
        part = part + skin * c['fair'] * (np.array([246, 226, 214], np.float32) - part)
    if c.get('faint'):
        part = wrist(fr, cond, part, rng)
    if c.get('wear'):
        part = wear(fr, cond, part, rng, noise)
    if c.get('side'):
        th = rng.uniform(0, 2 * np.pi)
        y, x = np.mgrid[-1:1:complex(fr.hand.shape[0]), -1:1:complex(fr.hand.shape[1])]
        part = part * (0.9 + c['side'] * np.clip(x * np.cos(th) + y * np.sin(th), -1, 1)).astype(np.float32)[..., None]
    if c.get('gain'):
        part = part * np.array(c['gain'], np.float32) + grain(c['noise'])
    out = fr.img.copy()
    out[Y0:Y1, X0:X1] = np.clip(part, 0, 255)
    if c.get('lit'):                                 # the exposure brings the palm back to where it was, and the table up with it
        out = number(light(out) * np.median(light(fr.part[fr.hand > 0.5]).mean(-1)) / np.median(light(part[fr.hand > 0.5]).mean(-1))) + noise[:out.shape[0], :out.shape[1]] * 2.5
    if c.get('band'):                                # own: this picture's own beat. One beat (10 ms) is 0.6-2.2 pictures high, as the sensor takes 5-16 ms for its rows; lamps lose more blue than red in between
        y = np.arange(out.shape[0])[:, None, None] / out.shape[0]
        out = number(light(out) * (1 + c['band'] * np.array([0.85, 1, 1.2]) * np.sin(2 * np.pi * (y / rng.uniform(0.6, 2.2) + own.uniform()))))
    return np.clip(out, 0, 255).astype(np.uint8)


def masks(scan):
    """The engine's hand mask for every frame it measures, by the frame's wrist point."""
    from playwright.sync_api import sync_playwright
    port, page = serve(), 'ios/Shared/engine.html'
    html = open(os.path.join(ROOT, page), encoding='utf-8').read()
    assert html.count(CALL) == 1, 'web/measure/engine_main.js keeps its frames in another way now'
    html = html.replace(CALL, CALL + ' window.__keep(r, ch.lm);')
    with sync_playwright() as p:
        exe = os.environ.get('CHROME')
        b = p.chromium.launch(executable_path=exe) if exe else p.chromium.launch()
        pg = b.new_page()
        pg.set_default_timeout(400000)
        pg.add_init_script(SEEDED)
        pg.route(re.compile(r'/the-scan/'), lambda r: r.fulfill(path=os.path.join(scan, r.request.url.split('/the-scan/')[1])))
        pg.route(re.compile(r'/engine\.html'), lambda r: r.fulfill(body=html, content_type='text/html; charset=utf-8'))
        pg.goto(f'http://127.0.0.1:{port}/{page}')
        r = pg.evaluate(MASKS, '/the-scan/')
        b.close()
    if r['err']:
        raise RuntimeError(f'{scan}: {r["err"][:200]}')
    return {tuple(np.round(o['lm'], 2)): o for o in r['out']}


def prepare(job):
    """The untouched copy of one scan ("clean"), and what every frame of it needs to be painted: [(arguments of paint)]."""
    scan, out, conds, seed, few = job
    man, name = json.load(open(os.path.join(scan, 'manifest.json'), encoding='utf-8')), os.path.basename(scan)
    man['frames'] = [f for f in man['frames'] if f.get('round', 1) == 1]
    if few:
        man['frames'] = man['frames'][:few]
    if len(man['frames']) > FRAMES:                  # an old scan from many angles: its straightest frames
        looks = np.array([f['look'] for f in man['frames']])
        mid = np.median(looks[:, 1])
        order = np.argsort(np.abs(looks[:, 1] + 1) if mid < 0 else np.abs(looks[:, 1] - 1))
        man['frames'] = [man['frames'][i] for i in sorted(order[:FRAMES])]
    tmp = os.path.join(out, 'clean', name)
    os.makedirs(tmp, exist_ok=True)
    for f in man['frames']:
        for k in ('jpg', 'depth', 'conf'):
            if f.get(k):
                shutil.copyfile(os.path.join(scan, f[k]), os.path.join(tmp, f[k]))
    json.dump(man, open(os.path.join(tmp, 'manifest.json'), 'w', encoding='utf-8'))
    mk, conds = masks(tmp), [c for c in conds if c != 'clean']
    # the crease a sleeve or strap is placed by; a frame that does not show it takes the scan's usual place
    at = lambda f: mk.get(tuple(np.round(f['lm'][0], 2)))
    seen = [(np.array(f['lm'], float), at(f)['crease']) for f in man['frames'] if at(f) and at(f)['crease']]
    off = np.median([np.dot(np.array(c) - p[0], p[9] - p[0]) / np.dot(p[9] - p[0], p[9] - p[0]) for p, c in seen]) if seen else 0
    keep, first, jobs = [], None, []
    for n, f in enumerate(man['frames']):
        m = at(f)
        if m is None:                                # the engine could not measure this frame even untouched
            continue
        m['mask'] = np.frombuffer(base64.b64decode(m['mask']), np.uint8).reshape(m['roi']['mh'], m['roi']['mw'])
        m['f'], m['points'], p = f['K'][0], f['lm'], np.array(f['lm'], float)
        m['crease'] = m['crease'] or list(p[0] + off * (p[9] - p[0]))
        if not m['line']:                            # across the arm, where the crease is taken to be
            v, c = p[9] - p[0], np.array(m['crease'])
            m['line'] = [list(c - 0.2 * np.array([-v[1], v[0]])), list(c + 0.2 * np.array([-v[1], v[0]]))]
        if first is None:                            # the scan's new table is made for its first frame
            fr = Frame(np.asarray(Image.open(os.path.join(tmp, f['jpg'])).convert('RGB')), m)
            first = {'shape': fr.img.shape[:2], 'mm': fr.mm, 'skin': fr.skin, 'own': fr.own}
        keep.append(f)
        jobs.append((name, tmp, out, conds, seed, n, f, m, first))
    for cond in conds:
        os.makedirs(os.path.join(out, cond, name), exist_ok=True)
        json.dump({**man, 'frames': keep}, open(os.path.join(out, cond, name, 'manifest.json'), 'w', encoding='utf-8'))
    return f'{name}: {len(keep)} of {len(man["frames"])} frames', jobs


def paint(job):
    """One frame of a scan under every condition."""
    name, tmp, out, conds, seed, n, f, m, first = job
    noise = np.random.default_rng(seed).standard_normal((1500, 2000, 3), np.float32)
    fr = Frame(np.asarray(Image.open(os.path.join(tmp, f['jpg'])).convert('RGB')), m)
    for cond in conds:
        key, kind, d = zlib.crc32(f'{name} {cond} {seed}'.encode()), CONDITIONS[cond].get('table'), os.path.join(out, cond, name)
        big = None if not kind else np.broadcast_to(first['own'], first['shape'] + (3,)) if kind == 'same' else table(kind, np.random.default_rng(key), first['shape'], first['mm'], first['skin']).astype(np.float32)
        pic = damage(fr, cond, big, np.random.default_rng(key + 1), np.roll(noise, 37 * n + key % 997, 0), np.random.default_rng(key + 100 + n))
        Image.fromarray(pic).save(os.path.join(d, f['jpg']), quality=93)
        for k in ('depth', 'conf'):
            if f.get(k):
                shutil.copyfile(os.path.join(tmp, f[k]), os.path.join(d, f[k]))


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('scans', nargs='+', help='scan folders (with manifest.json)')
    ap.add_argument('--out', default=os.path.join(ROOT, 'scans', '_bad'))
    ap.add_argument('--only', help='conditions, comma separated (default: all): ' + ', '.join(CONDITIONS))
    ap.add_argument('--seed', type=int, default=1, help='another number gives other tables, shadows and light')
    ap.add_argument('--frames', type=int, default=0, help='only the first so many frames of round 1 (quicker)')
    ap.add_argument('--jobs', type=int, default=max(1, (os.cpu_count() or 2) * 3 // 4))
    a = ap.parse_args()
    conds = a.only.split(',') if a.only else list(CONDITIONS)
    with ProcessPoolExecutor(a.jobs) as ex:
        jobs = []
        for line, some in ex.map(prepare, [(os.path.abspath(s), os.path.abspath(a.out), conds, a.seed, a.frames) for s in a.scans]):
            print(line, flush=True)
            jobs += some
        list(ex.map(paint, jobs))


if __name__ == '__main__':
    sys.stdout.reconfigure(encoding='utf-8')
    main()
