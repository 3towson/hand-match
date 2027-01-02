"""Check the 3D hand (web/hand3d/hand3d.js, backlog E4-01) in a headless browser: its sizes, read off the finished triangles.

    python tests/test_hand3d.py                        # made-up hands, about a minute
    python tests/test_hand3d.py --only made-up         # one part of it (made-up, typed, wrong, back, close or page), to run them at the same time
    python tests/test_hand3d.py scans/<hand>.json      # one real hand ({summary, shape}); prints differences only
    python tests/test_hand3d.py --page                 # also the page hand3d.html, and the app's copy of it (make_engine.py first)

What must hold (E4-01): every size within 2 mm of the value put in; a changed value changes the hand by as much and
nothing else; the finger proportions follow the values. Also: the surface has no holes, bending keeps a finger's sizes, and
hands from small to large can be built. The joints: the knuckles sit where a photo of the back shows them (shape.back; wholly,
partly or not known), no joint is sunken on the back nor much wider than the finger beside it (owner, 2027-01-02), and every one has its folds and creases, also when the fingers bend.
The palm: full from the finger roots to the heel of the hand, no hollow (owner, 2026-12-26), and the back without a dent behind the knuckles (owner, 2026-12-27). Needs playwright, as tests/test_engine.py does. Exit code 1 on a failure.
"""
import json, os, sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from test_engine import ROOT, serve  # noqa: E402

LIMIT = 2.0      # mm, the acceptance criterion

# A hand nobody has: round numbers, a thick index finger and a short ring finger, so a ready-made hand would not fit it; each just within what can belong to one hand (BELIEVE in hand3d.js).
MADE_UP = """() => {
  const F = {index: [75, [35, 22, 18], 19, 18], middle: [90, [44, 25, 21], 18, 16], ring: [74, [34, 22, 18], 17, 16], little: [58, [27, 16, 15], 14, 13], thumb: [66, null, 20, 19]};
  const summary = {hand_length: {median: 180}, hand_width: {median: 88}, palm_thickness: {median: 30}, thumb_length: {median: 66}}, shape = {};
  for (const [f, [L, seg, w, t]] of Object.entries(F)) {
    const at = (x, end) => [5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55, 60].filter(d => d < end * L).map(d => [d, x * (d === 5 ? 0.78 : d === 10 ? 0.9 : 1)]);
    shape[f] = {widths: at(w, f === 'thumb' ? 0.4 : 0.75), thickness: at(t, 0.7), from: {length: 'scan', seg: 'scan', thickness: 'scan'}};
    if (seg) Object.assign(shape[f], {length: L, seg});
  }
  return {summary, shape};
}"""

# what a photo of the back of that hand would add: nobody's numbers either, the ring finger's knuckle close to the middle one
# and its joints further from the palm side's than on any hand so far
BACK = """{from: 'scan', frames: 6,
  knuckles: {index: {side: 24, behind: 3, high: 30}, middle: {side: 0, behind: 0, high: 32}, ring: {side: -17, behind: 8, high: 31}, little: {side: -34, behind: 21, high: 27}},
  joints: {index: {knuckle: 79, middle: 43, end: 21}, middle: {knuckle: 96, middle: 50, end: 25}, ring: {knuckle: 84, middle: 50, end: 29}, little: {knuckle: 64, middle: 33, end: 17}}}"""

# every size: [name, value in, size on the hand]; widths and thicknesses at each spot the values have, the thumb's length too
SIZES = """v => {
  const hand = Hand3D.build(v), mesh = Hand3D.surface(hand), s = Hand3D.measure(hand, mesh), out = [], lost = [];
  out.push(['hand_length', hand.length, s.length], ['hand_width', hand.width, s.width], ['palm_thickness', hand.palm, s.palm]);
  const on = (pts, d) => { for (let i = 1; i < pts.length; i++) if (d <= pts[i][0] + 1e-6 && d >= pts[i - 1][0] - 1e-6) return pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * (d - pts[i - 1][0]) / (pts[i][0] - pts[i - 1][0]); return null; };
  for (const f of Hand3D.FINGERS) {
    const F = hand.fingers[f], g = v.shape && v.shape[f] || {};
    out.push([f + '_length', F.len, s.fingers[f].length]);
    const seen = s.fingers[f].at.map(q => q.d), upTo = 0.66 * F.len; if (seen.length < Math.floor(upTo / 5)) lost.push(`${f} from ${5 * seen.length + 5} mm`);
    for (const [k, pts, t] of [['width', g.widths && Hand3D.flesh(g.widths, 'widths'), F.w], ['thickness', g.thickness && Hand3D.flesh(g.thickness, 'thickness'), F.t]]) for (const q of s.fingers[f].at) {
      const x = pts ? on(pts, q.d) : Hand3D.read(t, q.d);
      if (x != null) out.push([`${f}_${k} ${q.d}`, x, q[k]]);
    }
  }
  for (const f of ['index', 'ring', 'little']) out.push([f + '_knuckle', Hand3D.knuckleGap(hand, f), s.fingers[f].knuckle]);
  // holes: in a closed surface every edge belongs to two triangles, run through in opposite directions
  const I = mesh.index, edges = new Map(); let open = 0;
  for (let t = 0; t < I.length; t += 3) for (const [a, b] of [[I[t], I[t + 1]], [I[t + 1], I[t + 2]], [I[t + 2], I[t]]]) edges.set(a * 1e7 + b, (edges.get(a * 1e7 + b) || 0) + 1);
  for (const [k, n] of edges) if (edges.get(k % 1e7 * 1e7 + Math.floor(k / 1e7)) !== n) open++;
  let vol = 0; const P = mesh.positions;                       // > 0 when the triangles face outwards
  for (let t = 0; t < I.length; t += 3) { const [a, b, c] = [I[t], I[t + 1], I[t + 2]].map(i => [P[3 * i], P[3 * i + 1], P[3 * i + 2]]); vol += (a[0] * (b[1] * c[2] - b[2] * c[1]) + a[1] * (b[2] * c[0] - b[0] * c[2]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6; }
  return {out, lost, open, ml: vol / 1000, tris: I.length / 3};
}"""

CHANGE = """([v, key, by]) => {
  const h0 = Hand3D.build(v), old = {hand_length: h0.length, hand_width: h0.width, palm_thickness: h0.palm}, [f, what] = key.split('_');
  const x = key in old ? old[key] : what === 'knuckle' ? Hand3D.knuckleGap(h0, f) : what === 'length' ? h0.fingers[f].len : Hand3D.read(what === 'width' ? h0.fingers[f].w : h0.fingers[f].t, h0.fingers[f].mid);
  const h1 = Hand3D.build(Hand3D.change(v, h0, key, x + by)), flat = h => { const s = Hand3D.measure(h, Hand3D.surface(h)), o = {hand_length: s.length, hand_width: s.width, palm_thickness: s.palm};
    for (const g of Hand3D.FINGERS) Object.assign(o, {[g + '_length']: s.fingers[g].length, [g + '_width']: s.fingers[g].mid.width, [g + '_thickness']: s.fingers[g].mid.thickness}, s.fingers[g].knuckle ? {[g + '_knuckle']: s.fingers[g].knuckle} : {}); return o; };
  const a = flat(h0), b = flat(h1); return Object.fromEntries(Object.keys(a).map(k => [k, b[k] - a[k]]));
}"""

# width and thickness in the middle of the end and the middle segment, straight and with every joint bent
BENT = """v => {
  const h = Hand3D.build(v), four = [30, 45, 30], a = Hand3D.surface(h), b = Hand3D.surface(h, {flex: {index: four, middle: four, ring: four, little: four, thumb: [10, 30, 0]}}), out = [];
  for (const f of Hand3D.FINGERS) { const seg = h.fingers[f].seg; for (const d of [seg[2] / 2, ...(f === 'thumb' ? [] : [seg[2] + seg[1] / 2])]) { const p = Hand3D.slice(h, a, f, d), q = Hand3D.slice(h, b, f, d); out.push([f, q ? Math.max(Math.abs(p.width - q.width), Math.abs(p.thickness - q.thickness)) : 99]); } }
  return out;
}"""

# Opening and closing the hand (Hand3D.curl, 0 flat to 1 a fist). flat: how far the fingertips of 0 are from the flat hand's (mm); back: a finger that opens again on the way; tips: where the fist's fingertips
# are, [finger, share of the hand length from the wrist, mm under the palm's middle plane]; follow: the end joint's bend over the middle one's in the fist; open: edges of the surface with one triangle only
CLOSE = """v => {
  const h = Hand3D.build(v), four = Hand3D.FINGERS.slice(0, 4), out = {flat: 0, back: [], tips: [], follow: [], open: 0}, tip = (p, f) => { const e = p.bones[f][2]; return e.o.map((x, i) => x + e.d[i] * e.len); };
  const a = Hand3D.pose(h), b = Hand3D.pose(h, Hand3D.curl(h, 0)), fist = Hand3D.curl(h, 1), c = Hand3D.pose(h, fist);
  let was = null;
  for (let t = 0; t <= 1.0001; t += 0.1) { const now = Hand3D.curl(h, t).flex; if (was) for (const f of Hand3D.FINGERS) if (now[f].some((x, i) => x < was[f][i] - 1e-6)) out.back.push(f + ' ' + t.toFixed(1)); was = now; }
  for (const f of Hand3D.FINGERS) { const p = tip(a, f), q = tip(b, f); out.flat = Math.max(out.flat, Math.hypot(...p.map((x, i) => x - q[i]))); }
  for (const f of four) { const q = tip(c, f); out.tips.push([f, q[2] / h.length, -q[1]]); out.follow.push(fist.flex[f][2] / fist.flex[f][1]); }
  for (const t of [0.5, 1]) { const I = Hand3D.surface(h, Hand3D.curl(h, t)).index, E = new Map(); for (let i = 0; i < I.length; i += 3) for (let k = 0; k < 3; k++) { const x = I[i + k], y = I[i + (k + 1) % 3], key = Math.min(x, y) * 1e6 + Math.max(x, y); E.set(key, (E.get(key) || 0) + 1); } for (const n of E.values()) if (n % 2) out.open++; }
  return out;
}"""

# The knuckles and joints of a hand, straight and bent. off: how far each knuckle is from where shape.back puts it (null: not known), sideways
# and lengthwise; bones: how far each joint is from the one seen; stands: how far a joint stands out on the back over the skin 0.9
# finger half widths before and behind it, and a knuckle over the valleys beside it; lost: folds that no point of the surface has.
JOINTS = """v => {
  const h = Hand3D.build(v), four = ['index', 'middle', 'ring', 'little'], bent = {flex: {index: [40, 50, 30], middle: [40, 50, 30], ring: [40, 50, 30], little: [40, 50, 30], thumb: [10, 30, 0]}}, out = {off: {}, bones: {}, stands: {}, lost: []};
  const back = v.shape && v.shape.back || {}, K = back.knuckles || {}, J = back.joints || {}, add = (a, b, k) => a.map((x, i) => x + b[i] * k), dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const flat = Hand3D.pose(h);
  // how much wider a joint is than the middle of the two segments beside it (mm)
  out.wide = Math.max(...four.flatMap(f => { const F = h.fingers[f], [, mid, end] = flat.joints[f].map(x => x.tip), w = d => Hand3D.read(F.w, d); return [w(mid) - (w((mid + end) / 2) + w((mid + F.len) / 2)) / 2, w(end) - (w(0.55 * end) + w((mid + end) / 2)) / 2]; }));
  for (const f of four) {
    const k = flat.knuckle[f], m = flat.knuckle.middle, q = K[f] || {}, j = J[f] || {}, tips = flat.joints[f].map(x => x.tip);
    out.off[f] = [q.side == null ? null : k[0] - m[0] - q.side, q.behind == null ? null : m[2] - k[2] - q.behind];
    out.bones[f] = [[tips[0], j.knuckle], [tips[1], j.middle], [tips[2], j.end]].map(([a, b]) => b == null ? null : a - b);
  }
  for (const [name, ps] of [['straight', {}], ['bent', bent]]) {
    const mesh = Hand3D.surface(h, ps), p = mesh.pose, P = mesh.positions, W = mesh.folds, top = (o, up) => { let t = 0; while (t < 40 && Hand3D.distance(p, add(o, up, t)) < 0) t += 0.05; return t; };
    let least = 99, knuckle = 99;
    for (const f of four) for (const j of p.joints[f].slice(1)) {
      const b = p.bones[f][j.k], a = p.bones[f][j.k - 1], h0 = top(j.o, j.up);
      least = Math.min(least, name === 'straight' ? h0 - (top(add(j.o, b.d, 0.9 * j.r), b.u) + top(add(j.o, a.d, -0.9 * j.r), a.u)) / 2 : h0 - Hand3D.read(h.fingers[f].t, j.tip) / 2);
    }
    for (let i = 0; i < 3; i++) { const a = p.knuckle[four[i]], b = p.knuckle[four[i + 1]], up = [0, 1, 0], v = a.map((x, c) => (x + b[c]) / 2); knuckle = Math.min(knuckle, (a[1] + top(a, up) + b[1] + top(b, up)) / 2 - v[1] - top(v, up)); }
    out.stands[name] = [least, knuckle];
    // one point of the surface in the middle of every fold, near its joint: 3 on the back, 3 on the palm side; the crease at a finger's
    // base only while it is straight (bent, the palm lies over it)
    Hand3D.FINGERS.forEach((f, n) => { for (const kind of f === 'thumb' ? [1, 2, 4] : [0, 1, 2, 3, 4, ...(name === 'bent' ? [] : [5])]) {
      let ok = false;
      for (let i = 0; i < W.length / 4 && !ok; i++) if (W[4 * i + 2] === 8 * n + kind && W[4 * i + 3] > 0.25 && Math.abs(W[4 * i]) < 0.2 && Math.abs(W[4 * i + 1]) < 0.4) {
        const q = [P[3 * i], P[3 * i + 1], P[3 * i + 2]]; ok = kind > 2 || p.joints[f].some(j => { const v = add(q, j.o, -1); return Math.hypot(...v) < 2.2 * j.r && dot(v, j.up) > 0; });
      }
      if (!ok) out.lost.push(`${name} ${f} ${kind}`);
    } });
  }
  return out;
}"""

# A photo of the back in which the folds over the joints were not found, on every finger and on one: [how far its bones are from a hand's without a photo, the same for the one finger, how far
# the other fingers' bones are from those of the whole photo] (mm)
NO_FOLDS = """([v, full]) => {
  const four = ['index', 'middle', 'ring', 'little'], bones = x => { const F = Hand3D.build(x).fingers; return Object.fromEntries(four.map(f => [f, F[f].seg])); }, off = (a, b, fs) => Math.max(...fs.flatMap(f => a[f].map((x, i) => Math.abs(x - b[f][i]))));
  const lost = fs => { const q = JSON.parse(JSON.stringify(full)); for (const f of fs) q.shape.back.joints[f] = {knuckle: null, middle: null, end: null}; return bones(q); }, none = bones(v), one = lost(['index']);
  return [off(lost(four), none, four), off(one, none, ['index']), off(one, bones(full), four.slice(1))];
}"""

# Measured values that cannot belong to one hand, and missing ones (owner, 2026-12-27: keep to the measured values, but a wrong or missing one must not spoil the form): a hand whose fingers differ
# from the usual ones as people's do, with one thing spoilt, against the same hand unspoilt. [case, the finger or value, how far it is off now (mm), how far everything else moved, is it named in hand.eased, how wrong it was put in]
WRONG = """v0 => {
  const four = ['index', 'middle', 'ring', 'little'], out = [], mine = {index: [76, 1.05, 0.98], middle: [90, 1.02, 1], ring: [79, 0.97, 1.04], little: [59, 1, 1.03]};
  for (const f of four) { const s = v0.shape[f], k = mine[f][0] / s.length; s.length = mine[f][0]; s.seg = s.seg.map(x => x * k); delete s.widths; delete s.thickness; }
  const usual = Hand3D.build(v0);
  for (const f of four) for (const [name, k, by] of [['widths', 'w', mine[f][1]], ['thickness', 't', mine[f][1] * mine[f][2]]]) { v0.shape[f][name] = []; for (let d = 5; d <= 0.75 * mine[f][0]; d += 5) v0.shape[f][name].push([d, by * Hand3D.read(usual.fingers[f][k], d)]); }
  const good = Hand3D.build(v0), copy = () => JSON.parse(JSON.stringify(v0));
  const table = (h, f, k) => { const o = []; for (let d = 8; d < 0.72 * good.fingers[f].len; d++) o.push(Hand3D.read(h.fingers[f][k], d)); return o; }, apart = (a, b) => Math.max(...a.map((x, i) => Math.abs(x - b[i])));
  const all = h => Object.fromEntries([['palm_thickness', [h.palm]], ...Hand3D.FINGERS.flatMap(f => [[f + '_length', [h.fingers[f].len]], [f + '_width', table(h, f, 'w')], [f + '_thickness', table(h, f, 't')]])]), was = all(good);
  const run = (name, key, wrong, spoil, named = true) => { const v = copy(); spoil(v.shape, v.summary); const h = Hand3D.build(v), is = all(h); out.push([name, key, apart(is[key], was[key]), Math.max(...Object.keys(was).filter(k => k !== key && !(key.endsWith('_width') && k === key.replace('_width', '_thickness'))).map(k => apart(is[k], was[k]))), !named || h.eased.some(e => e.key === key), wrong]); };
  for (const f of four) {
    run('7 mm too wide', f + '_width', 7, s => { s[f].widths = s[f].widths.map(([d, x]) => [d, x + 7]); });
    run('a bulge of 6 mm', f + '_width', 6, s => { s[f].widths = s[f].widths.map(([d, x]) => [d, d >= 20 && d <= 30 ? x + 6 : x]); });
    run('5 mm too thin', f + '_thickness', 5, s => { s[f].thickness = s[f].thickness.map(([d, x]) => [d, x - 5]); });
    run('12 mm too long', f + '_length', 12, s => { s[f].length += 12; s[f].seg[2] += 12; });
    run('width not measured', f + '_width', 0, s => { delete s[f].widths; }, false);
  }
  run('two thirds of it', 'palm_thickness', 10, (s, m) => { m.palm_thickness.median *= 0.65; });
  // what the user types in is followed, however odd
  const t = Hand3D.build(Hand3D.change(v0, good, 'middle_width', Hand3D.read(good.fingers.middle.w, good.fingers.middle.mid) + 6)), typed = Hand3D.read(t.fingers.middle.w, t.fingers.middle.mid) - Hand3D.read(good.fingers.middle.w, good.fingers.middle.mid);
  // typed over a value that the form does not follow: the form takes what was typed (width, thickness), and the creases stay where they were (length); [mm off]
  const over = [['widths', 'w', '_width', 7], ['thickness', 't', '_thickness', -5]].map(([name, k, key, by]) => { const v = copy(); v.shape.index[name] = v.shape.index[name].map(([d, x]) => [d, x + by]);
    const mm = Hand3D.read(good.fingers.index[k], good.fingers.index.mid) + 0.5, n = Hand3D.build(Hand3D.change(v, Hand3D.build(v), 'index' + key, mm)).fingers.index; return Hand3D.read(n[k], n.mid) - mm; });
  { const v = copy(), s = v.shape.index; s.length += 12; s.seg = s.seg.map(x => x * s.length / (s.length - 12)); const h = Hand3D.build(v), n = Hand3D.build(Hand3D.change(v, h, 'index_length', h.fingers.index.len + 0.5)); over.push(n.fingers.index.crease[1] - h.fingers.index.crease[1]); }
  return {out, typed, over, fine: good.eased, torn: (() => { const v = copy(); v.shape.ring.widths = v.shape.ring.widths.map(([d, x]) => [d, d < 28 ? x - 7 : x + 3]); return apart(table(Hand3D.build(v), 'ring', 'w'), was.ring_width); })()};
}"""

# The palm side under the index, middle and ring finger, from the finger's root to the heel: how far the skin lies inside a straight
# line between the two at most (hollow), how much thicker the heel is than the root (rise, seven real scans: 17-24 mm), the steepest place (mm per mm), and which of
# palm lines and nails no point of the surface carries. dent and across: how far the skin lies under straight lines over the points around it, on the back from the
# knuckles (and between them) to the wrist and on the palm from side to side; a hand with such dips looks wasted (owner, 2026-12-27).
PALM = """v => {
  const h = Hand3D.build(v), mesh = Hand3D.surface(h), p = mesh.pose, out = {hollow: 0, rise: [], steep: 0, lost: []}, W = mesh.folds;
  for (const f of ['index', 'middle', 'ring']) {
    const b = p.base[f], low = z => { let y = 0; while (y > -60 && Hand3D.distance(p, [b[0] * (0.6 + 0.4 * z / b[2]), y, z]) < 0) y -= 0.05; return y; }, z0 = b[2] + 6, z1 = 0.3 * b[2], y0 = low(z0), y1 = low(z1);
    out.rise.push(y0 - y1); let last = y0;
    for (let z = z0 - 1; z > z1; z -= 1) { const y = low(z); out.hollow = Math.max(out.hollow, y - (y0 + (y1 - y0) * (z0 - z) / (z0 - z1))); out.steep = Math.max(out.steep, Math.abs(y - last)); last = y; }
  }
  const dip = q => { const h = []; for (const r of q) { while (h.length > 1) { const [b, c] = h.slice(-2); if ((c[0] - b[0]) * (r[1] - b[1]) - (c[1] - b[1]) * (r[0] - b[0]) >= 0) h.pop(); else break; } h.push(r); }
    let m = 0, i = 1; for (const [x, y] of q) { while (i < h.length - 1 && h[i][0] < x) i++; const [b, c] = [h[i - 1], h[i]]; m = Math.max(m, b[1] + (c[1] - b[1]) * (x - b[0]) / (c[0] - b[0]) - y); } return m; };
  const skin = (x, z, s) => { let y = 0; if (Hand3D.distance(p, [x, 0, z]) > 0) return null; while (y < 60 && Hand3D.distance(p, [x, s * y, z]) < 0) y += 0.05; return y; }, B = p.base, all = r => r.filter(q => q[1] != null);
  for (const [a, b] of [['index', 'index'], ['index', 'middle'], ['middle', 'middle'], ['middle', 'ring'], ['ring', 'ring']]) { const x = (B[a][0] + B[b][0]) / 2, z = (B[a][2] + B[b][2]) / 2, r = []; for (let t = 0; t <= z; t += 2) r.push([t, skin(x * (0.5 + 0.5 * t / z), t, 1)]); out.dent = Math.max(out.dent || 0, dip(all(r))); }
  for (const v of [0.3, 0.45, 0.6, 0.75]) { const r = []; for (let u = -0.4; u <= 0.4; u += 0.02) r.push([u * h.width, skin(u * h.width, v * B.middle[2], -1)]); out.across = Math.max(out.across || 0, dip(all(r))); }
  const has = k => { for (let i = 0; i < W.length; i += 4) if (W[i + 2] === k && W[i + 3] > 0.8) return true; return false; };
  Hand3D.FINGERS.forEach((f, n) => { if (!has(8 * n + 7)) out.lost.push('nail ' + f); }); if (!has(46)) out.lost.push('palm lines');
  return out;
}"""

# Without a photo of the back the fingers bend nearer the palm than their creases lie (scan) or at the shares of the hand length known from CT (typed in): [middle joint
# minus its crease, end joint minus its crease] or [middle joint, knuckle] / hand length on the table, per finger; bones: do they add up to the finger and what lies in the palm
NO_BACK = """v => { const h = Hand3D.build(v), p = Hand3D.pose(h), L = h.length - 6.8, out = {crease: [], share: [], bones: 0};
  for (const f of ['index', 'middle', 'ring', 'little']) { const F = h.fingers[f], t = p.joints[f].map(j => j.tip); out.crease.push([t[1] - F.crease[1], t[2] - F.crease[0]]); out.share.push([t[1] / L, t[0] / L]); out.bones = Math.max(out.bones, Math.abs(F.seg[0] + F.seg[1] + F.seg[2] - F.len - F.beyond)); }
  return out; }"""

FOLDS_DRAWN = """view => {
  const {look, skin, hand} = window.__hand, p = Hand3D.pose(hand), c = document.getElementById('view'), F = skin.geometry.getAttribute('folds'), keep = F.array.slice(), j = p.joints.middle[1], n = p.joints.middle[2];
  const shot = o => { look(view, 200, o); const t = document.createElement('canvas'); t.width = c.width; t.height = c.height; const g = t.getContext('2d'); g.drawImage(c, 0, 0); return g.getImageData(c.width / 2 - 8, c.height / 2 - c.width * 0.03, 16, c.width * 0.06).data; };
  const side = view === 'back' ? 1 : -1, crease = view === 'back' ? 0 : hand.fingers.middle.crease[1] - j.tip, at = d => j.o.map((x, i) => x + j.along[i] * d + j.up[i] * side * 8), out = {}, spots = {joint: at(-crease), between: at((j.tip - n.tip) / 2 - crease)};
  for (const [k, o] of Object.entries(spots)) { F.array.set(keep); F.needsUpdate = true; const a = shot(o); for (let i = 3; i < F.array.length; i += 4) F.array[i] = 0; F.needsUpdate = true; const b = shot(o); let m = 0; for (let i = 0; i < a.length; i += 4) m = Math.max(m, b[i] - a[i]); out[k] = m; }
  F.array.set(keep); F.needsUpdate = true; look('back'); return out;
}"""


def main():
    from playwright.sync_api import sync_playwright
    only = sys.argv[sys.argv.index('--only') + 1] if '--only' in sys.argv else None
    parts = [only] if only else ['made-up', 'typed', 'wrong', 'back', 'close'] + ['page'] * ('--page' in sys.argv)
    args = [a for a in sys.argv[1:] if not a.startswith('--') and a != only]
    port, fails = serve(), []

    def check(ok, text):
        print(('ok   ' if ok else 'FAIL ') + text)
        if not ok:
            fails.append(text)

    def sizes(pg, name, v):
        r = pg.evaluate(SIZES, v)
        off = sorted(((b - a, k) for k, a, b in r['out']), key=lambda x: -abs(x[0]))
        key = {k: b - a for k, a, b in r['out'][:3]}
        check(abs(off[0][0]) <= LIMIT and len(off) > 20, f'{name}: {len(off)} sizes, hand length {key["hand_length"]:+.2f}, width {key["hand_width"]:+.2f}, '
              f'palm {key["palm_thickness"]:+.2f}; largest difference {off[0][0]:+.2f} mm ({off[0][1]}), mean size {sum(abs(d) for d, _ in off) / len(off):.2f}')
        check(not r['lost'], f'{name}: every finger stands free for two thirds of its length {r["lost"] or ""}')
        check(r['open'] == 0 and r['ml'] > 100, f'{name}: closed surface facing outwards ({r["tris"]} triangles, {r["open"]} open edges)')
        return r

    def palm(pg, name, v):
        r = pg.evaluate(PALM, v)
        check(r['hollow'] < 3 and min(r['rise']) > 8 and r['steep'] < 1.8, f'{name}: a full palm, at most {r["hollow"]:.1f} mm inside a straight line from finger root to heel, the heel {min(r["rise"]):.0f}-{max(r["rise"]):.0f} mm thicker, steepest {r["steep"]:.1f}')
        check(r['dent'] < 2.2 and r['across'] < 2.5, f'{name}: no dent behind the knuckles ({r["dent"]:.1f} mm at most) nor a hollow across the palm ({r["across"]:.1f})')
        check(not r['lost'], f'{name}: palm lines and nails {r["lost"] or ""}')

    def joints(pg, name, v, seen):
        """seen: how many of the 8 knuckle places and 12 joint places the photo of the back must have settled"""
        r = pg.evaluate(JOINTS, v)
        off, bones = ([abs(x) for q in r[k].values() for x in q if x is not None] for k in ('off', 'bones'))
        if seen:
            check(len(off) == seen[0] and max(off) < 1 and len(bones) == seen[1] and max(bones) < 0.1,
                  f'{name}: knuckles where the back shows them, at most {max(off):.2f} mm off ({len(off)} values), bones bend within {max(bones):.2f} mm of the joints seen ({len(bones)})')
        (js, ks), (jb, kb) = r['stands']['straight'], r['stands']['bent']
        check(min(js, jb) > 0 and min(ks, kb) > 0.4, f'{name}: no joint lies under the skin beside it on the back, straight {js:.2f} mm over it at least, bent {jb:.2f}; the knuckles over the valleys between them {ks:.1f} and {kb:.1f}')
        check(r['wide'] < 1, f'{name}: no joint much wider than the finger beside it, {r["wide"]:.1f} mm at most')
        check(not r['lost'], f'{name}: folds and creases at every joint, straight and bent {r["lost"] or ""}')

    with sync_playwright() as p:
        exe = os.environ.get('CHROME')
        flags = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']
        b = p.chromium.launch(executable_path=exe, args=flags) if exe else p.chromium.launch(args=flags)
        pg, errors = b.new_page(), []
        pg.on('pageerror', lambda e: errors.append(str(e)[:300]))
        pg.route('**/cdn.jsdelivr.net/**', lambda r: r.abort())
        pg.goto(f'http://127.0.0.1:{port}/index.html')
        pg.add_script_tag(url='/web/hand3d/hand3d.js')
        if args:
            for a in args:
                v = json.load(open(a, encoding='utf-8'))
                sizes(pg, os.path.basename(a), v)
                off = [x for _, x in pg.evaluate(BENT, v)]
                check(max(off) < 1, f'{os.path.basename(a)}: bending changes a finger by at most {max(off):.2f} mm')
                joints(pg, os.path.basename(a), v, None)
                palm(pg, os.path.basename(a), v)
        v = pg.evaluate(MADE_UP)
        full = pg.evaluate(f'v => {{ v.shape.back = {BACK}; return v; }}', v)
        if 'typed' in parts and not args:
            for L, W in ((150, 68), (185, 85), (215, 100), (185, 70), (170, 95)):
                w = pg.evaluate('([L, W]) => manualHand({hand_length: L, hand_width: W})', [L, W])
                sizes(pg, f'only length {L} and width {W}', w)
                joints(pg, f'only length {L} and width {W}', w, None)
                palm(pg, f'only length {L} and width {W}', w)
            r = pg.evaluate(NO_BACK, pg.evaluate('() => manualHand({hand_length: 185, hand_width: 85})'))
            check(all(abs(m - a) < 0.002 and abs(k - b) < 0.002 for (m, k), (a, b) in zip(r['share'], ((0.254, 0.485), (0.284, 0.542), (0.280, 0.521), (0.222, 0.414)))) and r['bones'] < 0.01, 'only length and width: the fingers bend at the shares of the hand length known from CT')
            check(pg.evaluate('() => Hand3D.build({summary: {hand_length: {median: 180}, hand_width: null}})') is None, 'no hand without a hand width')
        if 'made-up' in parts and not args:
            sizes(pg, 'made-up hand', v)
            joints(pg, 'made-up hand', v, None)
            palm(pg, 'made-up hand', v)
            r = pg.evaluate(NO_BACK, v)
            check(all(abs(m - 3.7) < 0.1 and abs(e - 1.2) < 0.1 for m, e in r['crease']) and r['bones'] < 0.01, 'made-up hand: without a photo of the back the joints lie 3.7 and 1.2 mm nearer the palm than their creases')
            # one value changed: that size follows, the others stay
            for key, by in (('hand_width', 5), ('hand_width', -5), ('hand_length', 5), ('palm_thickness', 3), ('index_length', 5), ('ring_width', 2),
                            ('middle_thickness', -2), ('thumb_length', 4), ('little_width', 2), ('thumb_width', 2)):
                d = pg.evaluate(CHANGE, [v, key, by])          # knuckles that were not seen are shares of the hand width, so they follow it
                rest = max((abs(x), k) for k, x in d.items() if k != key and not (key == 'hand_width' and k.endswith('_knuckle')))
                check(abs(d[key] - by) < 0.5 and rest[0] < 1, f'{key} {by:+d} mm: the hand changes {d[key]:+.2f}, everything else at most {rest[0]:.2f} ({rest[1]})')
            off = pg.evaluate(BENT, v)
            check(max(x for _, x in off) < 1, f'bending changes a finger by at most {max(x for _, x in off):.2f} mm')
        if 'wrong' in parts and not args:                    # values that cannot belong to one hand, and missing ones
            r = pg.evaluate(WRONG, pg.evaluate(MADE_UP))
            for name in dict.fromkeys(x[0] for x in r['out']):
                rows = [x for x in r['out'] if x[0] == name]
                off, others, wrong = max(x[2] for x in rows), max(x[3] for x in rows), rows[0][5]
                check(off <= (5 if 'long' in name else 2.5) and others <= 1 and all(x[4] for x in rows), f'{name}: {len(rows)} hands, the form at most {off:.1f} mm from the right one{f" (put in {wrong} wrong)" if wrong else ""}, everything else {others:.1f}{"" if all(x[4] for x in rows) else ", NOT SAID"}')
            check(not r['fine'], f'a hand like people have is built as measured, nothing eased {r["fine"] or ""}')
            check(r['torn'] <= 3.5, f'a finger thin in front and thick behind (-7 and +3 mm): at most {r["torn"]:.1f} mm from the right one')
            check(abs(r['typed'] - 6) < 0.1, f'a width the user types in, 6 mm more than usual, is followed ({r["typed"]:+.1f})')
            check(max(map(abs, r['over'])) < 0.5, 'typed over a value that is not followed: width {:+.2f}, thickness {:+.2f} mm off, the middle crease moves {:+.2f}'.format(*r['over']))
        if 'back' in parts and not args:                     # the knuckles and joints from a photo of the back
            sizes(pg, 'with the back', full)
            joints(pg, 'with the back', full, (8, 12))
            palm(pg, 'with the back', full)
            # wider apart only as far as the hand width has room for them
            for key, by in (('index_knuckle', 2), ('little_knuckle', -3), ('hand_width', 4), ('hand_length', -4), ('ring_length', 4)):
                d = pg.evaluate(CHANGE, [full, key, by])
                rest = max((abs(x), k) for k, x in d.items() if k != key)
                check(abs(d[key] - by) < 0.7 and rest[0] < 1, f'with the back, {key} {by:+d} mm: the hand changes {d[key]:+.2f}, everything else at most {rest[0]:.2f} ({rest[1]})')
            part = pg.evaluate('''v => { const {knuckles: k, joints: j} = v.shape.back; k.ring.side = null; k.little = {side: null, behind: null, high: null}; k.middle.high = null;
                j.index.end = null; j.little = {knuckle: null, middle: null, end: null}; delete j.ring; return v; }''', full)
            sizes(pg, 'with half of the back', part)
            joints(pg, 'with half of the back', part, (5, 5))
            check(pg.evaluate("v => { const f = Hand3D.build(v).from; return [f.index.knuckle, f.middle.knuckle, f.ring.knuckle, f.little.knuckle].join(); }", part) == 'scan,scan,estimate,estimate', 'half of the back: it says which knuckles are guessed')
            r = pg.evaluate(NO_FOLDS, [v, full])
            check(max(r) < 0.01, f'folds not found on the back: these fingers bend as without a photo ({r[0]:.2f} mm off on all, {r[1]:.2f} on one), the others as seen ({r[2]:.2f})')
            wild = pg.evaluate(f'v => {{ v.shape.back = {BACK}; const k = v.shape.back.knuckles; k.index.side = 60; k.little.behind = -30; k.ring.high = 90; v.shape.back.joints.middle = {{knuckle: 200, middle: 5, end: 80}}; return v; }}', v)
            sizes(pg, 'with impossible values from the back', wild)
            check(pg.evaluate("v => { const f = Hand3D.build(v).from; return [f.index.knuckle, f.little.knuckle].join(); }", wild) == 'estimate,estimate', 'impossible values from the back are not used')
        if 'close' in parts and not args:                    # the flat hand, the hand at rest and the fist
            for name, w in (('made-up hand', v), *((f'length {L} and width {W}', pg.evaluate('([L, W]) => manualHand({hand_length: L, hand_width: W})', [L, W])) for L, W in ((150, 68), (185, 70), (215, 100)))):
                r = pg.evaluate(CLOSE, w)
                check(r['flat'] < 0.01 and not r['back'], f'{name}: an open hand is the flat one ({r["flat"]:.2f} mm off), and every joint only closes on the way to the fist {r["back"] or ""}')
                check(all(0.15 < z < 0.4 and y > 5 for _, z, y in r['tips']) and all(0.5 < k < 0.8 for k in r['follow']),
                      f'{name}: in the fist the fingertips lie on the palm, {min(z for _, z, _ in r["tips"]):.2f}-{max(z for _, z, _ in r["tips"]):.2f} of the hand length from the wrist, the end joint bends {min(r["follow"]):.2f}-{max(r["follow"]):.2f} of the middle one')
                check(r['open'] == 0, f'{name}: closed surface at rest and as a fist ({r["open"]} open edges)')
        if 'page' in parts:
            pg.goto(f'http://127.0.0.1:{port}/index.html#manual')
            pg.fill('#mLen', '178')
            pg.fill('#mWid', '80')
            pg.click('#manualForm button')
            pg.click('#to3d a')
            pg.wait_for_function('() => window.__hand', timeout=30000)
            r = {x['k']: x for x in pg.evaluate('() => window.__hand.rows')}
            check(r['hand_length']['in'] == 178 and all(abs(x['on'] - x['in']) <= LIMIT for x in r.values()), f'page: typed-in values arrive, {len(r)} sizes shown')
            pg.fill('tr[data-key="hand_width"] input', '85')
            pg.press('tr[data-key="hand_width"] input', 'Tab')
            pg.wait_for_function('() => Math.abs(window.__hand.hand.width - 85) < 0.01')
            now = {x['k']: x for x in pg.evaluate('() => window.__hand.rows')}
            check(abs(now['hand_width']['on'] - r['hand_width']['on'] - 5) < 0.5, 'page: hand width +5 makes the hand 5 mm wider')
            check(all(now[f + '_knuckle']['from'] == 'estimate' for f in ('index', 'ring', 'little')) and 'สัดส่วนมือทั่วไป' in pg.text_content('#joints') and pg.locator('tr[data-key$=_knuckle] .est').count() == 3,
                  'page: says that the knuckles are guessed')
            for view in ('back', 'palm'):
                # the picture with the folds against the same one without them, at the middle finger's middle joint and half way to the next joint
                r = pg.evaluate(FOLDS_DRAWN, view)
                check(r['joint'] > 8 and r['joint'] > 4 * r['between'], f'page, {view}: the folds are drawn (the darkest pixel changes by {r["joint"]:.0f} of 255 at a joint, {r["between"]:.0f} between two)')
            check(pg.evaluate("""() => { const c = document.getElementById('view'), t = document.createElement('canvas'); t.width = t.height = 60; const g = t.getContext('2d');
                document.querySelector('[data-view=back]').click(); g.drawImage(c, 0, 0, 60, 60); const q = g.getImageData(30, 30, 1, 1).data; return q[0] > 120 && q[0] > q[2]; }"""), 'page: the hand is drawn')
            # the buttons close and open the hand; afterwards it is the hand it was, to the last point
            size = lambda: pg.evaluate('() => { const g = window.__hand.skin.geometry; g.computeBoundingBox(); return g.boundingBox.max.z - g.boundingBox.min.z; }')
            pg.click('[data-bend="0"]')
            pg.wait_for_timeout(2500)
            flat = size()
            for bend in (100, 0):
                pg.click(f'[data-bend="{bend}"]')
                pg.wait_for_function('b => +document.getElementById("bend").value === b', arg=bend)
                pg.wait_for_timeout(2500)
                check(size() < 0.75 * flat if bend else abs(size() - flat) < 0.01, f'page: the button {"closes the hand to a fist" if bend else "opens it again"} ({size():.0f} mm long, flat {flat:.0f})')
            # the app's page: served as ios/Shared/ResultView.swift does, with the values of the open scan
            engine, three = os.path.join(ROOT, 'ios', 'HandMatchDev'), os.path.join(ROOT, 'web', 'vendor', 'three')
            made, outside = full, []

            def app(route):
                name = route.request.url.split('/app/', 1)[1] if '/app/' in route.request.url else None
                if name == 'scan/hand.json':
                    return route.fulfill(body=json.dumps(made), content_type='application/json') if made else route.fulfill(status=404, body='')
                folder = engine if name == 'hand3d.html' else three if name in ('three.module.min.js', 'OrbitControls.js') else None
                if not folder:
                    if 'fonts.googleapis.com' not in route.request.url:      # the font of style.css; offline another one is used
                        outside.append(route.request.url)
                    return route.abort()
                route.fulfill(body=open(os.path.join(folder, name), encoding='utf-8').read(), content_type='text/html; charset=utf-8' if name.endswith('html') else 'text/javascript')
            ap = b.new_page(viewport={'width': 390, 'height': 760})
            ap.on('pageerror', lambda e: errors.append(str(e)[:300]))
            ap.route('**/*', app)
            ap.goto(f'http://127.0.0.1:{port}/app/hand3d.html')
            ap.wait_for_function('() => window.__hand', timeout=30000)
            r = {x['k']: x for x in ap.evaluate('() => window.__hand.rows')}
            check(r['hand_length']['in'] == 180 and all(abs(x['on'] - x['in']) <= LIMIT for x in r.values()), f"app page: the scan's values arrive, {len(r)} sizes shown")
            check(all(r[f + '_knuckle']['from'] == 'scan' for f in ('index', 'ring', 'little')) and 'ภาพหลังมือ' in ap.text_content('#joints') and not ap.locator('tr[data-key$=_knuckle] .est').count(), 'app page: says that the knuckles are measured')
            check(ap.evaluate("""() => { const c = document.getElementById('view'), t = document.createElement('canvas'); t.width = t.height = 60; const g = t.getContext('2d');
                document.querySelector('[data-view=palm]').click(); g.drawImage(c, 0, 0, 60, 60); const q = g.getImageData(30, 30, 1, 1).data; return q[0] > 90 && q[0] > q[2]; }"""), 'app page: the hand is drawn')
            check(ap.evaluate("() => [...document.querySelectorAll('.web')].every(e => !e.getClientRects().length) && document.documentElement.scrollWidth <= innerWidth"), 'app page: no web-only parts, fits the width')
            check(ap.locator('#odd').is_hidden(), 'app page: nothing to say about values that fit')
            wrong = json.loads(json.dumps(full)); wrong['shape']['ring']['widths'] = [[d, x + 7] for d, x in wrong['shape']['ring']['widths']]; made = wrong
            ap.goto(f'http://127.0.0.1:{port}/app/hand3d.html')
            ap.wait_for_function('() => window.__hand', timeout=30000)
            told, used = ap.evaluate("() => [+document.querySelector('tr[data-key=ring_width] input').value, window.__hand.rows.find(r => r.k === 'ring_width').on]")
            check('ความกว้างนิ้วนาง' in ap.text_content('#odd') and told - used > 5 and 'ไม่ตาม' in ap.text_content('tr[data-key=ring_width]'), f'app page: a width that cannot be is named and stays in the table as measured (the hand has {used - told:+.1f} mm)')
            ap.fill('tr[data-key="ring_width"] input', '18')
            ap.press('tr[data-key="ring_width"] input', 'Tab')
            ap.wait_for_function("() => window.__hand.rows.find(r => r.k === 'ring_width').from === 'typed'", timeout=30000)
            box = float(ap.input_value('tr[data-key="ring_width"] input')); on = ap.evaluate("() => window.__hand.rows.find(r => r.k === 'ring_width').on")
            check(abs(box - 18) < 0.11 and abs(on - 18) < 0.5, f'app page: 18 typed over it stays in the box ({box}) and is on the hand ({on:.1f})')
            made = None
            ap.goto(f'http://127.0.0.1:{port}/app/hand3d.html')
            ap.wait_for_function("() => document.getElementById('whose').textContent.includes('ปั้นมือ 3D ไม่ได้')", timeout=15000)
            check(True, 'app page: a scan without a hand says so')
            check(not outside, f'app page: nothing but the font from the internet {outside or ""}')
        if errors:
            fails.append('page errors')
            print('page errors:', errors)
        b.close()
    print('all passed' if not fails else f'{len(fails)} failed')
    sys.exit(1 if fails else 0)


if __name__ == '__main__':
    sys.stdout.reconfigure(encoding='utf-8')
    main()
