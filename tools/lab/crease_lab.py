"""What every real scan shows of the wrist, kept as numbers, so that a change to the search for the wrist crease can be tried in seconds instead of minutes.

    python tools/lab/crease_lab.py dump                    # every scan under scans/ (as tools/lab/compare_scans.py finds them); 2-4 minutes
    python tools/lab/crease_lab.py dump --engine <commit> scans/<folder> ...
    python tools/lab/crease_lab.py dump --add scans/<folder>          # only these, next to what is kept already
    python tools/lab/crease_lab.py show <scan name> ...               # these scans, round by round: every line of the wrist, which one counts and why; a picture of each wrist
    python tools/lab/crease_lab.py try [--short] [--engine <commit>]  # which line each round gives by several rules, from what dump kept; under a minute
    python tools/lab/crease_lab.py first [--engine <commit>]          # rules that take the line nearest the palm of those where the crease should be, against the rule as it is

dump runs the app's page on the scans and writes scans/_lab/<scan>.json: per frame what findCrease saw (_crease_profile, _crease_wide, _crease_sides, the lines
it offers), the other sizes and the tracked points, and per round one picture of the wrist from above (the mean of the frames, brightness only, 0.5 mm a
pixel along the hand and 1 mm across), next to whose hand it is and its real sizes (scans/version-set.tsv, person.txt). Then all of it goes into scans/_lab.json.gz, with P1, P2, ... for names.
It holds real measurements: scans/ is git-ignored and it must stay there.

try takes every round as if it were the only placement of the hand, and compares the line with the one that hand usually has (the median of all its rounds;
along the table). It prints differences in mm only, never a size, and P1, P2, ... for the hands. The random parts of the calculation are seeded.
"""
import argparse, gzip, json, os, re, sys, time
from concurrent.futures import ProcessPoolExecutor

sys.path[:0] = [os.path.dirname(os.path.abspath(__file__)), os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'tests')]
from test_engine import ENGINE, ROOT, SEEDED, at_version, serve  # noqa: E402
from compare_scans import find  # noqa: E402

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


def open_page(commit):
    """engine.html of a git version or of the working copy, its script's names reachable from outside (as open_engine in test_engine.py)"""
    page = at_version(commit, ENGINE) if commit else open(os.path.join(ROOT, ENGINE), encoding='utf-8').read()
    if page is None:
        raise SystemExit(f'git has no {ENGINE} at {commit}')
    a, z = '<script>\n{\n// Measuring code', '\n}\n</script>\n</body>'
    page = page.replace('\r\n', '\n')
    assert page.count(a) == 1 and page.count(z) == 1
    return page.replace(a, a.replace('{\n', '')).replace(z, z.replace('}\n', ''))


def dump(tops, commit, jobs, add=False):
    page = open_page(commit)
    seen, scans = set(), []
    for s in [os.path.abspath(s) for top in (tops or [os.path.join(ROOT, 'scans')]) for s in find(top, bool(tops))]:
        if os.path.basename(s) not in seen:                                       # the same scan can lie in two folders
            seen.add(os.path.basename(s)); scans.append(s)
    who, t0, n = owners(), time.time(), min(jobs, max(1, len(scans)))
    os.makedirs(LAB, exist_ok=True)
    print(f'{len(scans)} scans, {n} browsers', flush=True)
    every = {}
    if add:
        for f in sorted(os.listdir(LAB)):
            if f.endswith('.json'):
                every[f[:-5]] = json.load(open(os.path.join(LAB, f), encoding='utf-8'))
        print(f'{len(every)} kept already')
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


# per scan and round: the lines every step of the search sees, and what else tells where the wrist is
LOOK = '''s => { const val = (v, f) => v.map(x => x == null ? NaN : x / f), rounds = {};
  for (const f of s.frames) { if (!f.L) continue; const L = val(f.L, 100), d = val(f.d, 1e5);
    const m = {...f.num, _crease_profile: L.map((x, i) => [x, d[i]]), _crease_wide: f.wide && f.wide.map(w => w && val(w, 1e5)), _crease_sides: f.sides && f.sides.map(q => val(q, 100)), _crease_cands: f.cands.map(c => ({L: c[0], rel: c[1], off: c[2]})), _cover: f.num._cover ?? null};
    (rounds[f.round] = rounds[f.round] || []).push({tilt: f.tilt, m}); }
  const look = (all, n) => { const straight = all.filter(r => r.tilt < 10), ms = (straight.length >= 5 ? straight : all).map(r => r.m), mid = k => { const v = ms.map(m => m[k]).filter(x => x > 0); return v.length ? median(v) : null; };
    const c = votedCrease(ms), hc = ms.filter(m => m._hl_crease > 0), voted = c && hc.length >= Math.max(3, 0.4 * ms.length) ? median(c.map(x => x.L)) : null, use = ms.filter(m => m._crease_wide && m._crease_sides);
    const line = darkestLine(ms), strip = voted ?? averagedCrease(ms.map(m => m._crease_profile)), fold = (s.folds || {})[n] || s.fold, width = (s.widths || {})[n] || s.size, place = creasePlace(ms, fold, width);
    // the line that counts in a scan without a lift, as summarize has it
    const counts = !line || place == null ? strip : strip == null ? (Math.abs(line.L - place) <= BENT.near ? line.L : null) : Math.abs(line.L - strip) > 4 && Math.abs(line.L - place) < Math.abs(strip - place) ? line.L : strip;
    return {counts, dark: line && line.L, place, size: fold > 0 && width > 0 ? CREASE_BY_SIZE * Math.sqrt(fold * width) : null, offers: ms.map(m => (m._crease_cands || []).map(c => [c.L, c.rel])), n: ms.length, seen: hc.length, cover: ms.some(m => m._cover != null), voted, averaged: averagedCrease(ms.map(m => m._crease_profile)), bent: bentCrease(ms), strip: averagedLines(ms.map(m => m._crease_profile)).map(p => [p.L, p.d, p.clear]),
      wide: use.length >= 5 ? bentLines(use).map(p => [p.L, p.d]) : [], outline: use.length ? outlineCrease(use.map(m => m._crease_sides)) : null, sides: sidesAt(use.map(m => m._crease_sides)), width: mid('hand_width'), middle: mid('middle_length'), index: mid('index_length'), ring: mid('ring_length'), wrist: mid('hand_length'), fw: mid('middle_width'),
      from: Math.min(...ms.flatMap(m => m._crease_profile.map(p => p[0]))), to: Math.max(...ms.flatMap(m => m._crease_profile.map(p => p[0])))}; };
  return {rounds: Object.fromEntries(Object.entries(rounds).map(([n, r]) => [n, look(r, n)])), all: Object.keys(rounds).length > 1 ? look(Object.values(rounds).flat()) : null}; }'''
# where the arm is so much wider than at its narrowest, both sides together and each alone: [[share, mm from the fingertip by both, by one side, by the other], ...], and the narrowest places
SIDES = '''window.sidesAt = frames => { if (!frames.length) return null; const from = Math.ceil(Math.min(...frames.map(f => f[0][0]))), to = Math.max(...frames.map(f => f[f.length - 1][0])), x = []; for (let L = from; L < to; L++) x.push(L);
  const at = (f, L, k) => { const i = f.findIndex(p => p[0] >= L); if (i < 0 || !i && f[0][0] > L) return NaN; if (f[i][0] === L) return f[i][k]; const t = (L - f[i - 1][0]) / (f[i][0] - f[i - 1][0]); return f[i - 1][k] * (1 - t) + f[i][k] * t; };
  const half = k => x.map(L => { const v = frames.map(f => at(f, L, k)).filter(v => !isNaN(v)); return v.length ? median(v) : NaN; }), one = half(1), other = half(2), both = one.map((v, i) => v + other[i]);
  const smooth = v => v.map((_, i) => { const w = v.slice(Math.max(0, i - 3), i + 4).filter(q => !isNaN(q)); return w.length ? w.reduce((s, q) => s + q, 0) / w.length : NaN; }), out = [];
  for (const more of [0.05, 0.1, 0.15, 0.2, 0.3]) out.push([more, ...[both, one, other].map(raw => { const v = smooth(raw), ok = v.map((q, i) => isNaN(q) ? -1 : i).filter(i => i >= 0 && x[i] > x[0] + 20); if (!ok.length) return null;
    const slim = ok.reduce((p, i) => v[i] < v[p] ? i : p); let i = slim; while (i > 0 && !(v[i] >= v[slim] * (1 + more))) i--; return i > 0 ? x[i] : null; })]);
  return out; }'''


def rounds(commit):
    """what every kept round shows, by the engine's own functions: [{scan, round, hand, ...}], one per round and one ('all') for all frames of a scan; and the kept scans"""
    from playwright.sync_api import sync_playwright
    page, every = open_page(commit), json.load(gzip.open(LAB + '.json.gz', 'rt', encoding='utf-8'))
    rows = []
    with sync_playwright() as p:
        exe, port = os.environ.get('CHROME'), serve()
        b = p.chromium.launch(executable_path=exe) if exe else p.chromium.launch()
        pg = b.new_page()
        pg.add_init_script(SEEDED)
        pg.route(re.compile(r'/engine\.html'), lambda r: r.fulfill(body=page, content_type='text/html; charset=utf-8'))
        pg.goto(f'http://127.0.0.1:{port}/{ENGINE}')
        pg.evaluate(SIDES if SIDES.startswith('()') else '() => { ' + SIDES + ' }')
        for name, s in sorted(every.items()):
            if 'error' in s or not s.get('up') or not s['frames']:
                continue
            fold, keys = s['summary'].get('middle_fold') or {}, sorted({f['round'] for f in s['frames'] if f['L'] and f['round'] is not None})
            per = lambda k: {str(r): (s['summary'].get(k) or {}).get('rounds', [])[i] for i, r in enumerate(keys)} if len((s['summary'].get(k) or {}).get('rounds') or []) == len(keys) else {}
            got = pg.evaluate(LOOK, {'frames': s['frames'], 'folds': per('middle_fold'), 'widths': per('hand_width'), 'fold': fold.get('mm'), 'size': (s['summary'].get('hand_width') or {}).get('mm')})
            extra = s['summary']['hand_length']['mm'] - s['flat'] if s['summary'].get('hand_length') and s.get('flat') else None
            lifted = bool(s.get('lifts'))
            n = len(got['rounds'])
            for i, (k, r) in enumerate([*got['rounds'].items(), *([('all', got['all'])] if got['all'] else [])]):
                r.update(scan=name, round=k, hand=s['person'] or name, known=bool(s['person']), lifted=lifted, tape=(s['owner'] or [None])[0], extra=extra, fold=(fold['rounds'][i] if k != 'all' and fold.get('rounds') and len(fold['rounds']) == n else fold.get('mm')))
                rows.append(r)
        b.close()
    return rows, every


def rules(commit, short):
    import math
    import numpy as np
    rows, _ = rounds(commit)
    now = lambda r: r['voted'] if r['voted'] is not None else r['averaged']
    one = [r for r in rows if r['round'] != 'all' and r['n'] >= 5]
    usual = {}
    for h in {r['hand'] for r in one}:
        v = [now(r) for r in one if r['hand'] == h and now(r) is not None]
        if v:
            usual[h] = float(np.median(v))
    one = [r for r in one if r['hand'] in usual]
    U = lambda r: usual[r['hand']]
    hands = sorted({r['hand'] for r in one if r['known']}, key=lambda h: int(h[1:]))
    print(f'{len(one)} rounds of {len({r["scan"] for r in one})} scans; {len(hands)} hands with a name, {len({r["hand"] for r in one if not r["known"]})} scans without')
    print('\n1. the rule as it is, each round alone: rounds, none found, over 4 mm from the usual line, sd of the others')
    for h in hands + ['no name']:
        v = [r for r in one if (r['hand'] == h if h != 'no name' else not r['known'])]
        d = [now(r) - U(r) for r in v if now(r) is not None]
        good = [x for x in d if abs(x) <= 4]
        print(f'   {h:8s} {len(v):4d} {len(v) - len(d):3d} {len(d) - len(good):3d}  {np.std(good) if good else float("nan"):.2f}')
    # what else tells where the crease is
    def made(r):
        out = {'outline': r['outline'], 'tracked wrist': r['wrist']}
        for j, (more, *v) in enumerate(r['sides'] or []):
            for q, x in zip(('both', 'one', 'other'), v):
                out[f'sides {q} +{more:.0%}'] = x
        return out
    def size(r):
        return {'finger to fold': r['fold'], 'middle finger': r['middle'], 'hand width': r['width'], 'fold and width': (r['fold'] * r['width']) ** 0.5 if r['fold'] and r['width'] else None,
                'fingers': (r['middle'] + r['index'] + r['ring']) / 3 if r['middle'] and r['index'] and r['ring'] else None, 'fold2 width': (r['fold'] ** 2 * r['width']) ** (1 / 3) if r['fold'] and r['width'] else None}
    good = [r for r in one if now(r) is not None and abs(now(r) - U(r)) <= 4]
    med = lambda v: float(np.median(v)) if len(v) else float('nan')
    guess = {}                                                     # name -> function(row, hand left out) -> mm from the fingertip
    def spread(name, per_hand, all_err):
        between = [med(v) for v in per_hand.values() if v]
        within = [x - med(v) for v in per_hand.values() for x in v]
        print(f'   {name:20s} {len(all_err):4d} rounds  sd {np.std(all_err):5.1f}  between hands {np.std(between):5.1f}  in one hand {np.std(within):5.1f}  over 8 off {sum(abs(x) > 8 for x in all_err):3d}   by hand ' + ' '.join(f'{med(per_hand[h]):+.0f}' if per_hand.get(h) else '.' for h in hands))
    print('\n2. where the crease should be by something else, against the usual line, every hand judged by what the OTHER hands say')
    def groups(val):
        per = {}
        for r in good:
            x = val(r)
            if x is not None:
                per.setdefault(r['hand'] if r['known'] else 'no name', []).append(x)
        return per
    for name in made(good[0]):
        per = groups(lambda r: None if made(r)[name] is None else made(r)[name] - U(r))
        if len(per) < 3:
            continue
        off = lambda h, per=per: med([med(v) for k, v in per.items() if k != h and v])
        guess[name] = lambda r, name=name, off=off: None if made(r).get(name) is None else made(r)[name] - off(r['hand'] if r['known'] else 'no name')
        per2 = groups(lambda r: None if guess[name](r) is None else guess[name](r) - U(r))
        spread(name, per2, [x for v in per2.values() for x in v])
    for name in size(good[0]):
        per = groups(lambda r: None if not size(r)[name] else U(r) / size(r)[name])
        if len(per) < 3:
            continue
        k = lambda h, per=per: med([med(v) for q, v in per.items() if q != h and v])
        guess[name] = lambda r, name=name, k=k: None if not size(r)[name] else size(r)[name] * k(r['hand'] if r['known'] else 'no name')
        per2 = groups(lambda r: None if guess[name](r) is None else guess[name](r) - U(r))
        spread(name, per2, [x for v in per2.values() for x in v])
        print(f'      (usual line / this size, middle of the hands: {med([med(v) for v in per.values()]):.3f})')
    def both(*names):
        def f(r):
            v = [guess[n](r) for n in names if guess[n](r) is not None]
            return sum(v) / len(v) if v else None
        return f
    guess['outline + fold'] = both('outline', 'finger to fold')
    guess['outline + fold&width'] = both('outline', 'fold and width')
    guess['outline + width'] = both('outline', 'hand width')
    for name in ('outline + fold', 'outline + fold&width', 'outline + width'):
        per2 = groups(lambda r: None if guess[name](r) is None else guess[name](r) - U(r))
        spread(name, per2, [x for v in per2.values() for x in v])
    show = lambda v, u: ' '.join(f'{x[0] - u:+.0f}({x[1] * 1000:.0f})' for x in v)
    print('\n3. rounds over 4 mm off, or without a line: every line seen, as mm from the usual one (darkness x 1000)')
    for r in one:
        x = now(r)
        if x is None or abs(x - U(r)) > 4:
            u, top = U(r), lambda v: sorted(sorted(v, key=lambda q: -q[1])[:6])
            g = ' '.join(f'{n} {guess[n](r) - u:+.0f}' for n in ('outline', 'finger to fold', 'fold and width') if guess[n](r) is not None)
            off = lambda v: 'none' if v is None else f'{v - u:+.1f}'
            who, cover = r['hand'] if r['known'] else '-', ', cover' if r['cover'] else ''
            print(f"   {r['scan']} #{r['round']} {who}: {off(x)} ({r['seen']}/{r['n']} frames{cover}) bent {off(r['bent'])} | strip {show(top(r['strip']), u)} | wide {show(top(r['wide']), u)} | {g}")
    print('\n4. how dark the right line is against the darkest other one over 4 mm away (strip / wide): share of rounds where it is not the darkest')
    for what in ('strip', 'wide'):
        v = []
        for r in good:
            own, other = [d for L, d, *_ in r[what] if abs(L - U(r)) <= 4], [d for L, d, *_ in r[what] if abs(L - U(r)) > 4]
            if own:
                v.append(max(own) / max(other) if other else 9)
        print(f'   {what}: {len(v)} rounds, not the darkest {sum(x < 1 for x in v)}; share at its lowest {min(v):.2f}, 5% {np.percentile(v, 5):.2f}, 25% {np.percentile(v, 25):.2f}; the line is missing in {len(good) - len(v)}')
    # two searches, straight strip and bent line: where they disagree the place decides
    fixed = {'size': lambda r: 2.232 * (r['fold'] * r['width']) ** 0.5 if r['fold'] and r['width'] else 2.151 * r['width'] if r['width'] else None}      # as the app would have it: the same numbers for everyone
    def middle(*fs):
        def f(r):
            v = [x for x in (g(r) for g in fs) if x is not None]
            return med(v) if v else None
        return f
    places = {'outline': lambda r: r['outline'], 'size (fixed)': fixed['size'], 'size (others)': guess['fold and width'], 'tracked wrist': guess['tracked wrist'],
              'mean of outline, size': lambda r: float(np.mean([x for x in (r['outline'], fixed['size'](r)) if x is not None] or [float('nan')])),
              'middle of outline, size, tracked wrist': middle(lambda r: r['outline'], fixed['size'], lambda r: r['wrist'])}
    print('\n7. which of two lines is the right one, by the place alone: every other line (wide or strip) at least 0.6 as dark as the right one and 4-25 mm off; wrong choices by hand')
    for name, f in places.items():
        n, bad, per, off = 0, 0, {}, []
        for r in good:
            c, u = f(r), U(r)
            if c is None or c != c:
                continue
            off.append(c - u)
            for what in ('strip', 'wide'):
                own = [d for L, d, *_ in r[what] if abs(L - u) <= 4]
                for L, d, *_ in r[what]:
                    if own and 4 < abs(L - u) <= 25 and d >= 0.6 * max(own):
                        n += 1
                        if abs(L - c) < abs(u - c):
                            bad += 1; per[r['hand'] if r['known'] else '-'] = per.get(r['hand'] if r['known'] else '-', 0) + 1
        print(f'   {name:40s} place: mean {np.mean(off):+.1f} sd {np.std(off):.1f}, over 8 off {sum(abs(x) > 8 for x in off)} of {len(off)}; {n} pairs, wrong {bad}  {per}')
    DARK = 0.0095
    def two(r, place, need, gone=False, rival=0):
        """(line, how) of a round: the vote's, or the bent line where the two differ by over 4 mm and it lies nearer to the place; without a vote the bent line at most `need` from the place"""
        v, lines = now(r), [(L, d) for L, d, *_ in r['wide'] if not (gone and abs(L - U(r)) <= 4)]
        if gone and v is not None and abs(v - U(r)) <= 4:
            v = None
        w = max(lines, key=lambda q: q[1]) if lines and not r['cover'] else None
        if w is None or w[1] < DARK or any(abs(L - w[0]) > 4 and d > rival * w[1] for L, d in lines if rival):
            return v, 'vote'
        c = place(r)
        if v is None:
            return (w[0], 'bent') if c is not None and abs(w[0] - c) <= need else (None, 'none')
        if abs(v - w[0]) <= 4 or c is None:
            return v, 'vote'
        return (w[0], 'bent instead') if abs(w[0] - c) < abs(v - c) else (v, 'vote kept')
    print('\n8. the two searches together, each round alone')
    for name, f in places.items():
        for need in (4, 6, 8):
            x = [(two(r, f, need), U(r), r) for r in one]
            d = [a[0] - u for a, u, _ in x if a[0] is not None]
            gone = [(two(r, f, need, True)[0], U(r)) for r in one]
            print(f'   {name:40s} need {need}: none {len(x) - len(d)}  over 4 off {sum(abs(e) > 4 for e in d)}  bent instead {sum(a[1] == "bent instead" for a, *_ in x)}  vote kept against it {sum(a[1] == "vote kept" for a, *_ in x)}'
                  f'  bent where the vote had none {sum(a[1] == "bent" for a, *_ in x)}   right line taken out: gives another in {sum(g is not None for g, _ in gone)}')
    print('   without the place, the bent line whenever it is there:', sum(1 for r in one if (lambda w: w and w[1] >= DARK and now(r) is not None and abs(w[0] - now(r)) > 4)(max(r['wide'], key=lambda q: q[1]) if r['wide'] else None)), 'rounds differ')
    print('\n9. against the tape (rounds of scans with a real length), by hand: rounds, mean, sd, largest; now and with the two searches (mean of outline and size, 6)')
    for h in hands:
        v = [r for r in one if r['hand'] == h and r['tape'] and r['extra'] is not None]
        for name, f in (('now', now), ('two', lambda r: two(r, places['mean of outline, size'], 6)[0])):
            e = [f(r) + r['extra'] - r['tape'] for r in v if f(r) is not None]
            if e:
                print(f'   {h:4s} {name}: {len(e):3d}  {np.mean(e):+5.1f}  {np.std(e):4.1f}  {max(e, key=abs):+5.1f}')
    if short:
        return
    def pick(r, what, place, sigma, least, gone=False):
        """the line with the best of darkness and place; gone: as if the right line were not there"""
        lines = [(L, d) for L, d, *_ in r[what] if d >= least and not (gone and abs(L - U(r)) <= 4)]
        if place is not None:
            c = guess[place](r)
            if c is None:
                return None
            lines = [(L, math.log(d) - 0.5 * ((L - c) / sigma) ** 2) for L, d in lines if abs(L - c) <= 2.5 * sigma]
        return max(lines, key=lambda q: q[1])[0] if lines else None
    def line(name, f, g=None):
        x = [(f(r), U(r), r) for r in one]
        d = [a - u for a, u, _ in x if a is not None]
        bad = [e for e in d if abs(e) > 4]
        gone = '' if g is None else f'   right line taken out: gives another in {sum(g(r) is not None for r in one)}'
        print(f'   {name:52s} none {len(x) - len(d):3d}  over 4 off {len(bad):3d}  over 8 off {sum(abs(e) > 8 for e in d):3d}  mean size of the rest {np.mean([abs(e) for e in d if abs(e) <= 4]):.2f}{gone}')
    print('\n5. rules, each round alone')
    line('now (vote, then average)', now)
    line('now, or the bent line', lambda r: now(r) if now(r) is not None else r['bent'])
    for what, leasts in (('strip', (0.004, 0.006)), ('wide', (0.005, 0.007, 0.0095))):
        for least in leasts:
            line(f'{what}, darkest, at least {least}', lambda r: pick(r, what, None, 0, least), lambda r: pick(r, what, None, 0, least, True))
            for place in ('outline', 'fold and width', 'outline + fold&width'):
                for sigma in (3, 4, 5, 6, 8):
                    line(f'{what}, at least {least}, {place}, sigma {sigma}', lambda r: pick(r, what, place, sigma, least), lambda r: pick(r, what, place, sigma, least, True))
    print('\n6. scans whose hand was not lifted, all their frames as one: none / over 4 off')
    pooled = [r for r in rows if r['round'] == 'all' and not r['lifted'] and r['hand'] in usual]
    for name, f in (('now', now), ('strip, outline + fold&width, 5', lambda r: pick(r, 'strip', 'outline + fold&width', 5, 0.004)), ('wide, outline + fold&width, 5', lambda r: pick(r, 'wide', 'outline + fold&width', 5, 0.007))):
        d = [f(r) - U(r) for r in pooled if f(r) is not None]
        print(f'   {name:36s} {len(pooled)} scans: none {len(pooled) - len(d)}, over 4 off {sum(abs(x) > 4 for x in d)}')


def show(names, commit):
    """scans round by round. All places are mm from the line that counts, + towards the arm; nothing is a size"""
    import numpy as np
    from PIL import Image, ImageDraw
    rows, every = rounds(commit)
    usual = {}
    for r in rows:
        if r['round'] != 'all' and r['known'] and r['counts'] is not None and r['scan'] not in names:
            usual.setdefault(r['hand'], []).append(r['counts'])
    for name in names:
        s, mine = every[name], [r for r in rows if r['scan'] == name]
        print(f"\n{name}, app {s.get('app')}, {mine[0]['hand'] if mine and mine[0]['known'] else 'no name'}: {len(mine)} rows" if mine else f'\n{name}: {s.get("error", "no frames")}')
        for r in mine:
            c = r['counts'] if r['counts'] is not None else r['place']
            if c is None:
                print(f"   #{r['round']}: no line and no place"); continue
            off, v = lambda x: '   -' if x is None else f'{x - c:+.1f}', usual.get(r['hand'])
            print(f"   #{r['round']}: {'NO LINE, all from the place' if r['counts'] is None else 'counts'}; {r['seen']}/{r['n']} frames with a line{', something worn' if r['cover'] else ''}; that hand's usual line {off(float(np.median(v)) if v else None)}"
                  f" | vote {off(r['voted'])} average {off(r['averaged'])} darkest over the wrist {off(r['dark'])} | place {off(r['place'])}: outline {off(r['outline'])} size {off(r['size'])} tracked wrist {off(r['wrist'])}")
            for what in ('strip', 'wide'):
                lines = [(q[0], q[1]) for q in r[what]]
                top = max((d for _, d in lines), default=1)
                print(f"       {what:5s} " + ' '.join(f'{L - c:+.1f}({d / top:.2f})' for L, d in lines if d >= 0.25 * top) + f'   darkest {top * 1000:.1f}')
            by = {}
            for o in r['offers']:
                for L, rel in o:
                    by.setdefault(round((L - c) / 2) * 2, []).append(rel)
            print('       offers of the frames (place: frames, usual share of the darkest): ' + ' '.join(f'{k:+d}: {len(x)}, {np.median(x):.2f};' for k, x in sorted(by.items()) if len(x) >= 2))
            pic = (s.get('pictures') or {}).get(str(r['round']))
            if pic:
                a = np.array([[np.nan if x is None else x / 10 for x in row] for row in pic['rows']], float)
                k = 28                                             # against the mean of 14 mm each way, so that a faint line shows in the shade too
                mean = np.array([np.nanmean(a[max(0, i - k):i + k + 1], axis=0) if np.isfinite(a[max(0, i - k):i + k + 1]).any() else np.full(a.shape[1], np.nan) for i in range(len(a))])
                d = np.nan_to_num((a - mean) / (mean + 16) * 1100 + 150, nan=0).clip(0, 255).astype('uint8')
                im = Image.fromarray(d).resize((a.shape[1] * 10, len(a) * 5), Image.BICUBIC).convert('RGB')
                big = Image.new('RGB', (im.width + 190, im.height), 'white'); big.paste(im, (0, 0)); g = ImageDraw.Draw(big)
                for j, (label, L, colour) in enumerate((('counts', r['counts'], 'red'), ('vote', r['voted'], 'green'), ('darkest', r['dark'], 'blue'), ('place', r['place'], 'orange'), ('usual', float(np.median(v)) if v else None, 'black'))):
                    if L is not None:
                        y = (L - pic['from']) / pic['step'] * 5
                        g.line([(im.width, y), (im.width + 12 + 34 * j, y)], fill=colour, width=3); g.text((im.width + 14 + 34 * j, y - 6), label, fill=colour)
                out = os.path.join(LAB, f"{name}_{r['round']}.png"); big.save(out)
                print(f'       picture (fingers at the top, 10 pixels a mm): {os.path.relpath(out, ROOT)}')


def first(commit):
    """the line nearest the palm of those near the place where the crease should be and dark enough against the darkest of the wrist, against the rule as it is"""
    import numpy as np
    rows, _ = rounds(commit)
    one = [r for r in rows if r['round'] != 'all' and r['n'] >= 5 and not r['cover'] and r['place'] is not None]
    usual = {}
    for r in one:
        if r['counts'] is not None:
            usual.setdefault(r['hand'], []).append(r['counts'])
    usual = {h: float(np.median(v)) for h, v in usual.items()}
    one = [r for r in one if r['hand'] in usual]
    print(f'{len(one)} rounds of {len({r["scan"] for r in one})} scans, {len({r["hand"] for r in one if r["known"]})} hands with a name')
    print('\nwhere other lines lie (wide), mm from the line that counts, + towards the arm: rounds, usual darkness against it')
    for a in range(-20, 22, 2):
        v = [d / max(e for M, e, *_ in r['wide'] if abs(M - r['counts']) <= 2) for r in one if r['counts'] is not None and any(abs(M - r['counts']) <= 2 for M, *_ in r['wide']) for L, d, *_ in r['wide'] if a <= L - r['counts'] < a + 2 and abs(L - r['counts']) > 2]
        if v:
            print(f'   {a:+3d} to {a + 2:+3d}: {len(v):4d}  {np.median(v):.2f} (largest {max(v):.2f})')
    def rule(what, ahead, back, share, least):
        def f(r):
            near = [(L, d) for L, d, *_ in r[what] if r['place'] - ahead <= L <= r['place'] + back and d >= least]
            near = [L for L, d in near if d >= share * max(e for _, e, *_ in r[what])]      # against the darkest of the whole wrist
            return min(near) if near else r['counts']
        return f
    def nearest(what, reach, share, least):
        # nearest to the place, of the lines at most `reach` from it and at least `share` as dark as the darkest of the whole wrist
        def f(r):
            near = [(L, d) for L, d, *_ in r[what] if abs(L - r['place']) <= reach and d >= least]
            near = [L for L, d in near if d >= share * max(e for _, e, *_ in r[what])]
            return min(near, key=lambda L: abs(L - r['place'])) if near else r['counts']
        return f
    def weighed(what, sigma, least):
        # darkness and place together
        def f(r):
            near = [(L, d * np.exp(-0.5 * ((L - r['place']) / sigma) ** 2)) for L, d, *_ in r[what] if abs(L - r['place']) <= 2.5 * sigma and d >= least]
            return max(near, key=lambda q: q[1])[0] if near else r['counts']
        return f
    def line(name, f, more=False):
        x = [(f(r), r) for r in one]
        d = [(v - usual[r['hand']], r) for v, r in x if v is not None]
        moved = [(v - r['counts'], r) for v, r in x if v is not None and r['counts'] is not None and abs(v - r['counts']) > 2]
        print(f"   {name:44s} none {len(x) - len(d):3d}  over 4 from the usual line {sum(abs(e) > 4 for e, _ in d):3d}  moved over 2: {len(moved):3d} ({sum(e < 0 for e, _ in moved)} to the palm, {len({r['scan'] for _, r in moved})} scans)")
        if more:
            for e, r in moved:
                print(f"        {r['scan']} #{r['round']} {r['hand'] if r['known'] else '-'}: {e:+.1f}, then {r['counts'] + e - usual[r['hand']]:+.1f} from the usual line (was {r['counts'] - usual[r['hand']]:+.1f})")
    print('\nrules, each round alone')
    line('as it is', lambda r: r['counts'])
    for what, least in (('strip', 0.004), ('wide', 0.005)):
        for ahead in (4, 6, 8):
            for back in (4, 6, 8):
                for share in (0.35, 0.5, 0.65, 0.8):
                    line(f'{what}, {ahead} before to {back} after, share {share}', rule(what, ahead, back, share, least))
    for what, least in (('strip', 0.004), ('wide', 0.005)):
        for share in (0.35, 0.5, 0.65, 0.8):
            line(f'{what}, nearest the place, share {share}', nearest(what, 10, share, least))
        for sigma in (3, 4, 5, 6):
            line(f'{what}, darkness and place, sigma {sigma}', weighed(what, sigma, least))
    print('\nwhat moves with the middle one of each')
    line('wide, nearest the place, share 0.5', nearest('wide', 10, 0.5, 0.005), True)
    line('wide, darkness and place, sigma 4', weighed('wide', 4, 0.005), True)
    line('strip, 6 before to 6 after, share 0.5', rule('strip', 6, 6, 0.5, 0.004), True)
    line('wide, 6 before to 6 after, share 0.5', rule('wide', 6, 6, 0.5, 0.005), True)


if __name__ == '__main__':
    sys.stdout.reconfigure(encoding='utf-8')
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('what', choices=['dump', 'show', 'try', 'first'])
    ap.add_argument('scans', nargs='*')
    ap.add_argument('--engine', help='a git version instead of the working copy')
    ap.add_argument('--add', action='store_true', help='dump: keep the scans that are kept already')
    ap.add_argument('--short', action='store_true', help='try: without the long table of rules (5) and what comes after it')
    ap.add_argument('--jobs', type=int, default=min(8, max(1, (os.cpu_count() or 2) // 2)))
    a = ap.parse_args()
    if a.what == 'dump':
        dump(a.scans, a.engine, a.jobs, a.add)
    elif a.what == 'show':
        show([os.path.basename(x.replace('\\', '/').rstrip('/')) for x in a.scans], a.engine)
    else:
        first(a.engine) if a.what == 'first' else rules(a.engine, a.short)
