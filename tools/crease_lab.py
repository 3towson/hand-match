"""What every real scan shows of the wrist, kept as numbers, so that a change to the search for the wrist crease can be tried in seconds instead of minutes.

    python tools/crease_lab.py dump                    # every scan under scans/ (as tools/compare_scans.py finds them); 2-4 minutes
    python tools/crease_lab.py dump --engine <commit> scans/<folder> ...

dump runs the app's page on the scans and writes scans/_lab/<scan>.json: per frame what findCrease saw (_crease_profile, _crease_wide, _crease_sides, the lines
it offers), the other sizes and the tracked points, and per round one picture of the wrist from above (the mean of the frames, brightness only, 0.5 mm a
pixel along the hand and 1 mm across), next to whose hand it is and its real sizes (scans/version-set.tsv, person.txt). Then all of it goes into scans/_lab.json.gz, with P1, P2, ... for names.
It holds real measurements: scans/ is git-ignored and it must stay there. The random parts of the calculation are seeded.
"""
import argparse, gzip, json, os, re, subprocess, sys, time
from concurrent.futures import ProcessPoolExecutor

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from test_engine import ROOT, SEEDED, serve  # noqa: E402
from compare_scans import ENGINE, find  # noqa: E402

LAB = os.path.join(ROOT, 'scans', '_lab')
HOOK = '''() => { window.__frames = []; const measure = measureFrame;
  window.measureFrame = (img, W, H, ...rest) => { const r = measure(img, W, H, ...rest); window.__frames.push(r); if (!r.reject && r.m._drawn && r.m._crease_profile) r.wrist = wristPicture(img, W, H, r.m); return r; };
  const each = 0.5;
  // brightness on a grid of the hand: rows every 0.5 mm from the fingertip (whole numbers of rows), columns every mm across
  window.wristPicture = (img, W, H, m) => { const Ls = m._crease_profile.map(p => p[0]), a = Math.ceil(Math.min(...Ls) / each) - 24, b = Math.floor(Math.max(...Ls) / each), rows = [];
    for (let k = a; k <= b; k++) { const [[e1, e2]] = m._drawn(k * each), inside = k * each >= Math.min(...Ls), row = [];
      if (!inside) { rows.push(null); continue; }
      for (let q = -25; q <= 25; q++) { const t = (q + 9) / 18, X = e2[0] + (e1[0] - e2[0]) * t, Y = e2[1] + (e1[1] - e2[1]) * t, x = Math.floor(X), y = Math.floor(Y);
        if (x < 0 || y < 0 || x >= W - 1 || y >= H - 1) { row.push(NaN); continue; }
        const l = (x, y) => { const o = (y * W + x) * 4; return 0.299 * img[o] + 0.587 * img[o + 1] + 0.114 * img[o + 2]; }, fx = X - x, fy = Y - y;
        row.push((l(x, y) * (1 - fx) + l(x + 1, y) * fx) * (1 - fy) + (l(x, y + 1) * (1 - fx) + l(x + 1, y + 1) * fx) * fy); }
      rows.push(row); }
    return {a, rows}; };
  window.__dump = () => { const res = window.__result, by = {}, int = (v, f) => v.map(x => isFinite(x) ? Math.round(x * f) : null), kept = window.__frames.filter(r => !r.reject && res.per.some(p => p.k === r.k));
    const frames = kept.map(r => { const m = r.m, p = res.per.find(p => p.k === r.k), num = Object.fromEntries(Object.entries(m).filter(([, v]) => typeof v === 'number').map(([k, v]) => [k, +v.toFixed(3)]));
      if (r.wrist) (by[p.round] = by[p.round] || []).push(r.wrist);
      return {k: r.k, round: p.round, tilt: +r.tilt.toFixed(2), dist: +r.dist.toFixed(1), num, lm: r.lm.map(q => int(q, 1)), K: r.K, plane: r.plane, glare: !!m._glare, cands: (m._crease_cands || []).map(c => [+c.L.toFixed(2), +c.rel.toFixed(3), +c.off.toFixed(2)]),
        L: m._crease_profile && int(m._crease_profile.map(q => q[0]), 100), d: m._crease_profile && int(m._crease_profile.map(q => q[1]), 1e5), wide: m._crease_wide && m._crease_wide.map(w => w && int(w, 1e5)), sides: m._crease_sides && m._crease_sides.map(s => int(s, 100)),
        extra: m._skin_extra ? [160, 170, 180, 190, 200, 210].map(L => { try { return +m._skin_extra(L).toFixed(2); } catch (e) { return null; } }) : null}; });
    const pictures = Object.fromEntries(Object.entries(by).map(([n, w]) => { const a = Math.min(...w.map(x => x.a)), b = Math.max(...w.map(x => x.a + x.rows.length)), rows = [];
      for (let k = a; k < b; k++) { const row = []; for (let q = 0; q < 51; q++) { const v = w.map(x => x.rows[k - x.a]).filter(Boolean).map(x => x[q]).filter(isFinite); row.push(v.length >= 0.5 * w.length ? Math.round(v.reduce((s, x) => s + x, 0) / v.length * 10) : null); } rows.push(row); }
      return [n, {from: a * each, step: each, rows}]; }));
    const s = res.summary; return {version: res.version, up: res.up, rounds: res.rounds, crease: s._crease, flat: s._hl_flat, summary: Object.fromEntries(Object.entries(s).filter(([, v]) => v && typeof v.median === 'number').map(([k, v]) => [k, {mm: +v.median.toFixed(2), rounds: v.rounds}])), warnings: res.warnings, frames, pictures}; }; }'''


def owners():
    """scan folder name -> (whose hand, real length, real width)"""
    out, p = {}, os.path.join(ROOT, 'scans', 'version-set.tsv')
    if os.path.isfile(p):
        for line in open(p, encoding='utf-8-sig'):
            f = line.rstrip('\n').split('\t')
            if len(f) >= 2 and not line.startswith('#'):
                num = [float(x) if re.fullmatch(r'\s*\d+(\.\d+)?\s*', x) else None for x in (f[2:4] + ['', ''])[:2]]
                out[os.path.basename(f[0].replace('\\', '/').rstrip('/'))] = (f[1], *num)
    return out


def run(job):
    scans, html = job
    from playwright.sync_api import sync_playwright
    port, out = serve(), []
    with sync_playwright() as p:
        exe = os.environ.get('CHROME')
        b = p.chromium.launch(executable_path=exe) if exe else p.chromium.launch()
        for scan in scans:
            pg = b.new_page(viewport={'width': 430, 'height': 900})
            pg.set_default_timeout(400000)
            pg.add_init_script(SEEDED)
            pg.route(re.compile(r'/engine\.html'), lambda r: r.fulfill(body=html, content_type='text/html; charset=utf-8'))
            pg.goto(f'http://127.0.0.1:{port}/{ENGINE}')
            pg.evaluate(HOOK)
            pg.evaluate('s => window.runScan(s)', '/' + os.path.relpath(scan, ROOT).replace(os.sep, '/') + '/')
            err = pg.evaluate('() => window.__result ? null : String(window.__error || "no result")')
            data = {'error': err[:200]} if err else pg.evaluate('() => window.__dump()')
            pg.close()
            out.append((scan, data))
        b.close()
    return out


def dump(tops, commit, jobs):
    page = subprocess.run(['git', 'show', f'{commit}:{ENGINE}'], cwd=ROOT, capture_output=True, check=True).stdout.decode('utf-8') if commit else open(os.path.join(ROOT, ENGINE), encoding='utf-8').read()
    a, z = '<script>\n{\n// Measuring code', '\n}\n</script>\n</body>'            # as open_engine in test_engine.py: its names reachable from outside
    page = page.replace('\r\n', '\n')
    assert page.count(a) == 1 and page.count(z) == 1
    page = page.replace(a, a.replace('{\n', '')).replace(z, z.replace('}\n', ''))
    seen, scans = set(), []
    for s in [os.path.abspath(s) for top in (tops or [os.path.join(ROOT, 'scans')]) for s in find(top, bool(tops))]:
        if os.path.basename(s) not in seen:                                       # the same scan can lie in two folders
            seen.add(os.path.basename(s)); scans.append(s)
    who, t0, n = owners(), time.time(), min(jobs, max(1, len(scans)))
    os.makedirs(LAB, exist_ok=True)
    print(f'{len(scans)} scans, {n} browsers', flush=True)
    every = {}
    with ProcessPoolExecutor(n) as ex:
        for part in ex.map(run, [(scans[i::n], page) for i in range(n)]):
            for scan, data in part:
                name = os.path.basename(scan)
                person = os.path.join(scan, 'person.txt')
                man = json.load(open(os.path.join(scan, 'manifest.json'), encoding='utf-8'))
                data.update(name=name, folder=os.path.relpath(scan, ROOT), owner=who.get(name), person=open(person, encoding='utf-8').read().strip() if os.path.isfile(person) else None,
                            app=man.get('app'), lifts=man.get('lifts'), look=[f.get('look') for f in man['frames']][:1])
                every[name] = data
                json.dump(data, open(os.path.join(LAB, name + '.json'), 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
    # no names in the packed file: hands are P1, P2, ... by the name in version-set.tsv or person.txt
    names = {n: f'P{i + 1}' for i, n in enumerate(sorted({v['owner'][0] if v['owner'] else v['person'] for v in every.values()} - {None, ''}))}
    for v in every.values():
        v['person'] = names.get(v['owner'][0] if v['owner'] else v['person'])
        v['owner'] = v['owner'] and v['owner'][1:]
    with gzip.open(LAB + '.json.gz', 'wt', encoding='utf-8') as f:
        json.dump(every, f, ensure_ascii=False, separators=(',', ':'))
    bad = {k: v['error'] for k, v in every.items() if 'error' in v}
    print(f'{len(every) - len(bad)} scans kept in {LAB}.json.gz ({os.path.getsize(LAB + ".json.gz") / 1e6:.1f} MB), {len(bad)} without a result, {time.time() - t0:.0f} s')
    for k, v in bad.items():
        print('  ', k, v)


if __name__ == '__main__':
    sys.stdout.reconfigure(encoding='utf-8')
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('what', choices=['dump'])
    ap.add_argument('scans', nargs='*')
    ap.add_argument('--engine', help='a git version instead of the working copy')
    ap.add_argument('--jobs', type=int, default=min(8, max(1, (os.cpu_count() or 2) // 2)))
    a = ap.parse_args()
    dump(a.scans, a.engine, a.jobs)
