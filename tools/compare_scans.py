"""Old calculation against new, on the same real scans: did a change to web/measure.js make the measurement better?

    python tools/make_engine.py                     # after the change
    python tools/compare_scans.py                   # every scan under scans/, against the engine on main
    python tools/compare_scans.py --old HEAD~1 scans/pull-1219c/Scans/2026-12-19_08-31-02 ...
    python tools/compare_scans.py --jobs 4          # fewer browsers at once (8 keep a laptop busy for 2-3 minutes)
    python tools/compare_scans.py --both --changes  # as if the hand had stayed where it was (Hand Match Dev from version 31, see summarize); prints only what changed, no sizes
    python tools/compare_scans.py --old <commit> --new <commit>      # two versions in git, whatever is checked out

Per scan: hand length and width old -> new, and the rounds of the new one. If scans/tape.txt has hand_length or
hand_width (lines with the result key and mm; the last one counts), the errors against it too; a scan more than 5 mm
off the tape in both versions is probably somebody else's hand and is left out of those. The random parts of the
calculation are seeded, so any difference comes from the change. Nothing leaves this computer and nothing is saved.
Do not paste the output into a tracked file: it holds real measurements and the repository is public.
Without arguments it takes the app's scans at any depth under scans/, not FrontScans, SideScans, simulated scans
(truth.json) or folders whose name starts with "_". Needs playwright and git, as tools/test_engine.py does.
"""
import argparse, json, os, re, subprocess, sys, time
from concurrent.futures import ProcessPoolExecutor

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from test_engine import ROOT, SEEDED, serve  # noqa: E402

ENGINE = 'ios/HandMeasure/Engine/engine.html'
KEYS = ('hand_length', 'hand_width')
OTHER_HAND = 5.0                                    # mm off the tape in both versions


def tape():
    out, p = {}, os.path.join(ROOT, 'scans', 'tape.txt')
    if os.path.isfile(p):
        for line in open(p, encoding='utf-8-sig', errors='replace'):
            for k in KEYS:
                m = re.search(rf'\b{k}\b\D*?(\d+(?:\.\d+)?)', line)
                if m:
                    out[k] = float(m.group(1))
    return out


def find(top, every):
    """The scan folders at any depth under top; every=False leaves out what is not a scan of a real hand by the app."""
    out = []
    for d, sub, files in os.walk(top):
        if not every:
            sub[:] = [s for s in sub if s not in ('FrontScans', 'SideScans') and not s.startswith('_')]
        sub.sort()
        if 'manifest.json' in files and (every or 'truth.json' not in files):
            out.append(d)
    return out


def serve_page(html):
    return lambda route: route.fulfill(body=html, content_type='text/html; charset=utf-8')


def run(given):
    """jobs: (scan folder, version, that version's engine.html) -> (scan folder, version, result or None, error). `ask`: what is asked of the new one's page (both, dev)."""
    jobs, ask = given
    from playwright.sync_api import sync_playwright
    port, out = serve(), []
    with sync_playwright() as p:
        exe = os.environ.get('CHROME')
        b = p.chromium.launch(executable_path=exe) if exe else p.chromium.launch()
        for scan, version, html in jobs:
            pg = b.new_page(viewport={'width': 430, 'height': 900})
            pg.add_init_script(SEEDED)
            pg.route(re.compile(r'/engine\.html'), serve_page(html))
            pg.goto(f'http://127.0.0.1:{port}/{ENGINE}?{ask if version == "new" else ""}scan=/{os.path.relpath(scan, ROOT).replace(os.sep, "/")}/')
            t0, r = time.time(), [None, None]
            while time.time() - t0 < 400 and not (r[0] or r[1]):
                time.sleep(0.25)
                r = pg.evaluate('''() => [window.__result ? {rounds: window.__result.rounds, warn: window.__result.warnings, all: Object.fromEntries(Object.entries(window.__result.summary).filter(([, v]) => v && v.median > 0).map(([k, v]) => [k, v.median])), summary: Object.fromEntries(['hand_length', 'hand_width'].map(k =>
                    [k, window.__result.summary[k] ? window.__result.summary[k].median : null]))} : null, window.__error || null]''')
            pg.close()
            out.append((scan, version, r[0], None if r[0] else r[1] or 'timed out'))
        b.close()
    return out


def changes(scans, res):
    same, moved, said = 0, 0, {}
    for s in scans:
        (o, eo), (w, ew) = res[s, 'old'], res[s, 'new']
        name = os.path.basename(s)
        if not o or not w:
            print(f'{name}: no result ({"both" if not o and not w else "old only" if w else "NEW only"}): {(ew or eo)[:90]}')
            continue
        diff = {k: 'new' if k not in o['all'] else 'GONE' if k not in w['all'] else f'{w["all"][k] - o["all"][k]:+.1f}' for k in {**o['all'], **w['all']} if abs(w['all'].get(k, 1e9) - o['all'].get(k, 1e9)) > 0.05}
        out = []
        if w.get('rounds') and o.get('rounds'):                    # every round against the middle of the scan's new rounds
            v = sorted(r['hand_length'] for r in w['rounds'] if r['hand_length'])
            mid = v[len(v) // 2] if v else 0
            t = [' / '.join('none' if not r['hand_length'] else f'{r["hand_length"] - mid:+.1f}' for r in x['rounds']) for x in (o, w)]
            out = [f'rounds {t[0]} -> {t[1]}'] if t[0] != t[1] else []
        for v, r in (('old', o), ('new', w)):
            for t in r['warn'] or []:
                said.setdefault(re.sub(r'[\d.]+', 'n', t)[:70], {'old': 0, 'new': 0})[v] += 1
        same += not diff and not out
        moved += bool(diff or out)
        if diff or out:
            print(f'{name}: ' + '  '.join([f'{k} {x}' for k, x in sorted(diff.items())] + out))
    print(f'{same} scans with every value the same (within 0.05 mm), {moved} with a change')
    for t, n in said.items():
        print(f'   warned in {n["old"]} -> {n["new"]} scans: {t}')


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('scans', nargs='*', help='scan folders, or folders that hold scans (default: scans/)')
    ap.add_argument('--old', default='main', help='the git version to compare with (default: main), or kept: the results tools/crease_lab.py dump left in scans/_lab')
    ap.add_argument('--new', help='a git version instead of the working copy')
    ap.add_argument('--both', action='store_true', help='the new engine with ?both')
    ap.add_argument('--dev', action='store_true', help='the new engine as Hand Match Dev opens it (DEV in web/measure.js)')
    ap.add_argument('--changes', action='store_true', help='only what changed, as differences in mm')
    ap.add_argument('--jobs', type=int, default=min(8, max(1, (os.cpu_count() or 2) // 2)), help='browsers at once')
    a = ap.parse_args()
    scans = [os.path.abspath(s) for top in (a.scans or [os.path.join(ROOT, 'scans')]) for s in find(top, bool(a.scans))]
    if not scans:
        raise SystemExit('no scans found; put them in scans/ (see tools/test_engine.py)')
    if any(os.path.relpath(s, ROOT).startswith('..') for s in scans):
        raise SystemExit('the scans must be inside the repository folder (put them under scans/)')
    kept = {}
    if a.old == 'kept':                                            # what tools/crease_lab.py dump wrote: half the time
        for s in scans:
            f = os.path.join(ROOT, 'scans', '_lab', os.path.basename(s) + '.json')
            d = json.load(open(f, encoding='utf-8')) if os.path.isfile(f) else {'error': 'not in the dump'}
            kept[s, 'old'] = (None, d['error']) if 'error' in d else ({'rounds': d['rounds'], 'warn': d['warnings'], 'all': {k: v['mm'] for k, v in d['summary'].items() if v['mm'] > 0}, 'summary': {k: (d['summary'].get(k) or {}).get('mm') for k in KEYS}}, None)
    old = subprocess.run(['git', 'show', f'{"HEAD" if kept else a.old}:{ENGINE}'], cwd=ROOT, capture_output=True)
    if old.returncode:
        raise SystemExit(f'git has no {ENGINE} at {a.old}: {old.stderr.decode("utf-8", "replace").strip()}')
    new = subprocess.run(['git', 'show', f'{a.new}:{ENGINE}'], cwd=ROOT, capture_output=True, check=True).stdout.decode('utf-8') if a.new else open(os.path.join(ROOT, ENGINE), encoding='utf-8').read()
    html = {'old': old.stdout.decode('utf-8'), 'new': new}
    if not kept and html['old'] == html['new'].replace('\r\n', '\n'):
        print(f'NOTE: engine.html is the same as at {a.old}, so every difference below should be 0 (run tools/make_engine.py after a change)')
    jobs, res = [(s, v, html[v]) for s in scans for v in ('old', 'new') if (s, v) not in kept], kept
    n = min(a.jobs, len(jobs))
    print(f'{len(scans)} scans, {n} browsers', flush=True)
    with ProcessPoolExecutor(n) as ex:
        for part in ex.map(run, [(jobs[i::n], 'both&' * a.both + 'dev&' * a.dev) for i in range(n)]):
            for scan, version, r, err in part:
                res[scan, version] = (r, err)
    if a.changes:
        return changes(scans, res)
    ref, rows, f = tape(), [], lambda x: '   —  ' if x is None else f'{x:6.1f}'
    for s in scans:
        (o, eo), (w, ew) = res[s, 'old'], res[s, 'new']
        name = os.path.basename(s)
        if not o or not w:
            print(f'{name}: ' + ', '.join(f'{v} engine: {e[:90]}' for v, e in (('old', eo), ('new', ew)) if e))
            continue
        row = {k: (o['summary'][k], w['summary'][k]) for k in KEYS}
        rows.append((name, row))
        print(f'{name}: length {f(row["hand_length"][0])} -> {f(row["hand_length"][1])} | width {f(row["hand_width"][0])} -> {f(row["hand_width"][1])}'
              + (' | rounds ' + ' / '.join(f(x['hand_length']).strip() for x in w['rounds']) if w.get('rounds') else ''))
    print()
    for k in KEYS:
        lost = [n for n, r in rows if r[k][0] is not None and r[k][1] is None]
        both = [(n, r[k]) for n, r in rows if None not in r[k]]
        if lost:
            print(f'{k}: the new engine finds none any more in {", ".join(lost)}')
        if not both:
            print(f'{k}: no scan has a value in both versions, nothing to compare')
            continue
        d = [x[1] - x[0] for _, x in both]
        print(f'{k}: {len(both)} scans, new - old: mean {sum(d) / len(d):+.2f} mm, largest {max(d, key=abs):+.2f}')
        if k not in ref:
            print(f'   no {k} in scans/tape.txt: this shows how far it moved, not whether it got better')
            continue
        other = [n for n, x in both if min(abs(v - ref[k]) for v in x) > OTHER_HAND]
        e = [[v - ref[k] for v in x] for n, x in both if n not in other]
        for i, w in enumerate(('old', 'new')):
            v = [x[i] for x in e]
            if v:
                m = sum(v) / len(v)
                print(f'   {w} against tape: mean {m:+.2f}, mean size {sum(map(abs, v)) / len(v):.2f}, largest {max(map(abs, v)):.2f}, spread (sd) {(sum((x - m) ** 2 for x in v) / len(v)) ** 0.5:.2f} ({len(v)} scans)')
        if e:
            print(f'   new is further from the tape in {sum(abs(x[1]) > abs(x[0]) + 0.05 for x in e)}, closer in {sum(abs(x[1]) < abs(x[0]) - 0.05 for x in e)} of {len(e)} scans')
        if other:
            print(f'   left out, over {OTHER_HAND:.0f} mm off the tape in both (another hand?): {", ".join(other)}')


if __name__ == '__main__':
    sys.stdout.reconfigure(encoding='utf-8')
    main()
