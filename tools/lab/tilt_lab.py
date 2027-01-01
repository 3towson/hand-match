"""Can a tilted phone show how thick the fingers are while the hand stays flat on the table? Tried on the scans there are.

    python tools/lab/tilt_lab.py                # after tools/lab/crease_lab.py dump; a few seconds

Seen from straight above a finger shows its width a, seen from the side its thickness b, from an angle q in between w with w^2 = (a cos q)^2 + (b sin q)^2.
For every frame in scans/_lab/ whose line of sight falls at least 10 degrees to the side of a finger it prints how much the outline is wider than that, with b from
the same hand's side recordings (side.json), and the thickness the tilted frames alone would give. Differences in mm only, P1, P2, ... for the hands.
"""
import glob, json, math, os, statistics as st
from collections import defaultdict

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
SCANS = os.path.join(ROOT, 'scans')
IDS = {'index': (5, 6, 7), 'middle': (9, 10, 11), 'ring': (13, 14, 15), 'little': (17, 18, 19)}
FH = {'index': 8, 'middle': 8, 'ring': 7.5, 'little': 6.5}
dot = lambda a, b: sum(x * y for x, y in zip(a, b))
sub = lambda a, b: [x - y for x, y in zip(a, b)]
norm = lambda a: math.sqrt(dot(a, a))
cross = lambda a, b: [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]


def to3d(p, h, K, pl):
    r = [(p[0] - K[2]) / K[0], (p[1] - K[3]) / K[1], 1.0]
    t = (h - pl['d']) / dot(pl['n'], r)
    return [x * t for x in r]


def angle(a, b, share, h, K, pl, thumb):
    """degrees the line of sight falls to the side of the finger a-b (pixels), + from the thumb's side"""
    q = [a[k] + (b[k] - a[k]) * share for k in (0, 1)]
    c, A, B = to3d(q, h, K, pl), to3d(a, h, K, pl), to3d(b, h, K, pl)
    ax = sub(B, A); ax = [x / norm(ax) for x in ax]
    r = [x / norm(c) for x in c]; r = sub(r, [x * dot(r, ax) for x in ax]); r = [x / norm(r) for x in r]
    side = cross(ax, pl['n']); side = [x / norm(side) for x in side]
    if dot(side, thumb) < 0: side = [-x for x in side]
    return -math.copysign(math.degrees(math.acos(min(1, abs(dot(r, pl['n']))))), dot(r, side))      # the camera stands where the ray comes from


def main():
    scans = [json.load(open(p, encoding='utf-8')) for p in glob.glob(os.path.join(SCANS, '_lab', '*.json'))]
    who = lambda s: (s['owner'] or [None])[0] or s['person']
    names = {n: f'P{i + 1}' for i, n in enumerate(sorted({who(s) for s in scans} - {None, ''}))}
    # thickness over width of each finger, from the side recordings: {hand: {(finger, spot): [ratio, ...]}}
    ratio = defaultdict(lambda: defaultdict(list))
    for p in {os.path.basename(os.path.dirname(p)): p for p in glob.glob(os.path.join(SCANS, '**', 'side.json'), recursive=True)}.values():
        t = os.path.join(os.path.dirname(p), 'person.txt')
        n = open(t, encoding='utf-8').read().strip() if os.path.isfile(t) else None
        side = json.load(open(p, encoding='utf-8'))
        for f in IDS:
            for spot in ('base', 'mid'):
                s = (side.get('fingers', {}).get(f) or {}).get(spot)
                if s and s.get('width') and s.get('thickness') and not s.get('est'): ratio[n][f, spot].append(s['thickness'] / s['width'])
    for n, r in ratio.items(): print(names.get(n, '?'), 'side recordings:', max(len(v) for v in r.values()))
    hist, rows, made = defaultdict(int), [], defaultdict(list)
    for s in scans:
        if 'error' in s or not s.get('up'): continue
        n, r = who(s), ratio.get(who(s))
        for f, (k0, k1, k2) in IDS.items():
            for spot, key, a, b, share in (('base', '_width', k0, k1, 0.3), ('mid', '_width2', k1, k2, 0.5)):
                got = []
                for fr in s['frames']:
                    w = fr['num'].get(f + key)
                    if not w or not fr.get('plane'): continue
                    lm, K, pl = fr['lm'], fr['K'], fr['plane']
                    thumb = sub(to3d(lm[5], 8, K, pl), to3d(lm[17], 8, K, pl))
                    got.append((angle(lm[a], lm[b], share, FH[f], K, pl, thumb), w))
                for q, _ in got: hist[int(abs(q) // 5) * 5] += spot == 'mid'
                flat = [w for q, w in got if abs(q) < 8]
                if len(flat) < 3: continue
                wide = st.median(flat); own = r and r.get((f, spot)) and st.median(r[f, spot])
                for q, w in got:
                    if abs(q) < 10: continue
                    c2 = math.cos(math.radians(q)) ** 2
                    if own: rows.append((names[n], f, spot, q, w - wide * math.sqrt(c2 + own ** 2 * (1 - c2)), s['name']))
                for side in (1, -1):
                    v = [(1 - math.cos(math.radians(q)) ** 2, w) for q, w in got if q * side >= 15]
                    if len(v) >= 3:
                        x = st.median((w * w - wide * wide * (1 - s2)) / s2 for s2, w in v)
                        made[names.get(n), f, spot, side].append((math.sqrt(x) - wide * own if x > 0 and own else None, math.sqrt(max(0, x)) / wide, s['name']))
    print('frames by angle to the side (middle segments):', dict(sorted(hist.items())))
    show = lambda v: f'{st.mean(v):+5.2f} (sd {st.pstdev(v):.2f}, most {max(v, key=abs):+.1f}, {len(v)})' if v else '-'
    print('\noutline minus what width and thickness say, mm')
    for spot in ('mid', 'base'):
        for f in IDS:
            for lo, hi in ((10, 15), (15, 20), (20, 25), (25, 40)):
                line = [show([e for _, g, p, q, e, _ in rows if g == f and p == spot and lo <= q * side < hi]) for side in (1, -1)]
                if line != ['-', '-']: print(f'  {spot:4} {f:6} {lo}-{hi}: thumb side {line[0]:45} little side {line[1]}')
    print('\nthickness from the tilted frames (15 degrees and more) minus that of the side recordings, mm, and its share of the width')
    for (n, f, spot, side), v in sorted(made.items(), key=lambda x: str(x[0])):
        d = [x for x, _, _ in v if x is not None]
        print(f'  {n} {spot:4} {f:6} {"thumb" if side > 0 else "little"} side: {show(d)}, share {st.median(x for _, x, _ in v):.2f} ({len(v)} scans)')


if __name__ == '__main__':
    main()
