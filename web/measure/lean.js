// ------------------------------------------------------------------ finger thickness from the leaned phone
// NOT USED BY THE APP from version 33 on (tools only: tools/lab/lean_scan.py, ?lean in engine.html). Seven scans of two hands made for it (2027-01-01): three fingers of four are refused, and
// what is left was 2.1 mm of circumference off on average where the usual share of the width gives 2.0 on the same scans, thickness/width of one finger 0.92-1.06 from scan to scan. How thick
// fingers are for their width differs by less between people than that.
// The hand stays flat on the table, palm up, as in the scan; after the rounds from straight above the phone leans to the thumb's side and to the little finger's (30-50 degrees;
// frames with 'lean' in the manifest). Seen from an angle q beside it a finger shows an outline w with w^2 = P + Q cos 2q + R sin 2q: P the mean of its two axes squared, Q how much
// wider than thick it lies, R how far it has rolled over. Three views give all three. The two leaned views alone stand at right angles to each other, and the mean of their squares is
// nearly all there is to the circumference, however the finger has rolled. Nothing but the phone moves: no pose to understand, and no finger that will not stretch alone.
// A finger does not lie level: it runs down to its tip or up to it, and from a phone that is towards the wrist as well its outline on the table is then up to 10% wider or narrower than
// the finger (version 32 took it for level: thickness/width 1.0-1.17 on seven real scans, 2-6 mm of circumference too much). So the finger's middle line is found in space first
// (leanLine), from where the phone stood for every picture (ARKit's pose), and the outline is taken square to it.
const LEAN_FROM = 25;         // degrees beside a finger from which on a picture counts as leaned; the thumb points outwards, so the same lean is less beside it (LEAN_THUMB)
const LEAN_THUMB = 15;
// From a side the next finger hides the one behind it towards its base. Its outline then ends at the neighbour and comes out narrower: a change of more than this against the width
// from above, from one spot to the next 5 mm on, is no finger's own (thickness over width changes by up to 0.05 there, and half of that shows at 45 degrees).
const LEAN_STEP = 0.035;
// The hand has to lie as it did for the rounds: then the views from above and from both sides meet in one line. So far apart (mm, across the finger) they may be.
const LEAN_MEET = 2.5;
// How far past the last spot seen from both sides (mm) one side alone is still taken, with the finger's roll from the rest of it: the base, behind a neighbour from the other side.
const LEAN_ON = 20;
// Thickness over width of a finger of a grown-up, over its middle: 0.76-0.95 on the two hands there is a tape for. Outside this the views are wrong, not the finger.
const LEAN_USUAL = [0.7, 1.04];
// How far a finger can look different from its two sides, as a share of its mean (R / P): over this the two views do not belong to one finger lying still.
const LEAN_ROLL = 0.12;
// Outline over width that a finger can have at all: thickness over width 0.65 to 1.2.
const leanCan = (r, q) => { const s2 = Math.sin(q * Math.PI / 180) ** 2, v = r * r; return v > 1 - s2 + 0.42 * s2 && v < 1 - s2 + 1.44 * s2; };

// The pictures of one scan in one world: mm, z up from the table, x and y along it. Each r: measureFrame's result with .pose (ARKit's, as saved). The table is the one the pictures from
// above agree on (LiDAR reads it from the side less well). null for pictures without a pose.
function leanWorld(straight, leaned) {
  const cams = [...straight, ...leaned].map(r => { const p = r.pose; if (!p) return null;
    const turn = v => [0, 1, 2].map(i => p[i] * v[0] - p[4 + i] * v[1] - p[8 + i] * v[2]);       // ARKit's camera looks along -z with y up, the picture's has z forward and y down
    return {r, turn, at: [12, 13, 14].map(i => p[i] * 1000), n: turn(r.plane.n), d: r.plane.d, up: straight.includes(r)}; });
  if (cams.some(c => !c)) return null;
  const top = cams.filter(c => c.up), m = [0, 1, 2].map(i => median(top.map(c => c.n[i]))), l = norm(m), k = m.map(v => v / l), high = median(top.map(c => c.d - dot(k, c.at)));
  const x = cross(k, Math.abs(k[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0]), xl = norm(x), X = x.map(v => v / xl), Y = cross(k, X), to = v => [dot(v, X), dot(v, Y), dot(v, k)];
  for (const c of cams) { const p = to(c.at); c.C = [p[0], p[1], p[2] + high]; c.ray = ([u, v]) => to(c.turn(ray(u, v, c.r.K))); }
  return cams;
}
// One finger in space. cuts(r) -> [[mm from the tip in that picture, edge, edge], ...] (px, tip first); ds: the spots, mm from the tip as seen from above; h: a first guess of its height.
// For every spot: z (the middle line's height), and per picture w (the outline square to the finger, mm) and q (degrees beside the finger, + on the thumb's side). off: how far the views
// from above and from the sides are apart across the finger, mm; rise: degrees the finger rises towards its tip.
function leanLine(cams, cuts, ds, h, thumbSide) {
  const views = cams.map(c => { const v = cuts(c.r); if (!v || v.length < 4) return null;
    return {c, d: v.map(q => q[0]), a: v.map(q => c.ray(q[1])), b: v.map(q => c.ray(q[2])), m: v.map(q => c.ray(lerp2(q[1], q[2], 0.5)))}; }).filter(Boolean);
  const top = views.filter(v => v.c.up), side = views.filter(v => !v.c.up); if (!top.length || !side.length) return null;
  const hit = (C, r, z) => { const t = (z - C[2]) / r[2]; return [C[0] + r[0] * t, C[1] + r[1] * t, z]; };
  // the finger's direction on the table, from above: u to the tip, s across it
  const ends = top.map(v => [hit(v.c.C, v.m[v.m.length - 1], h), hit(v.c.C, v.m[0], h)]), dir = [0, 1].map(i => median(ends.map(([p, q]) => q[i] - p[i]))), l = Math.hypot(...dir), u = [dir[0] / l, dir[1] / l], s = [-u[1], u[0]];
  const O = [0, 1].map(i => median(ends.map(e => e[1][i]))), flat2 = p => [(p[0] - O[0]) * u[0] + (p[1] - O[1]) * u[1], (p[0] - O[0]) * s[0] + (p[1] - O[1]) * s[1]];
  // where a view's middle line lies at y along the finger when the finger is z high: [across, the cut as a share between two]
  const at = (v, y, z) => { let was = null; for (let i = 0; i < v.m.length; i++) { const q = flat2(hit(v.c.C, v.m[i], z)); if (was && (was[0] - y) * (q[0] - y) <= 0 && was[0] !== q[0]) { const t = (y - was[0]) / (q[0] - was[0]); if (v.d[i] - v.d[i - 1] > 3 * SHAPE_STEP) return null; return [was[1] + (q[1] - was[1]) * t, i - 1 + t]; } was = q; } return null; };
  const place = (d, z) => { const y = top.map(v => { const i = v.d.findIndex(x => x >= d); if (i < 0 || !i && v.d[0] > d) return null; const t = i ? (d - v.d[i - 1]) / (v.d[i] - v.d[i - 1]) : 0, m = i ? v.m[i - 1].map((x, k) => x + (v.m[i][k] - x) * t) : v.m[0]; return flat2(hit(v.c.C, m, z))[0]; }).filter(x => x != null); return y.length ? median(y) : null; };
  const sideOf = v => Math.sign(flat2(v.c.C)[1] - median(top.map(t => flat2(t.c.C)[1]))), spots = [];
  for (const d of ds) {
    let z = h, x = 0, off = null, y = null;
    for (let it = 0; it < 4; it++) {
      y = place(d, z); if (y == null) break;
      // every view: across = x + slope * (z - z0); each side and the views from above count as much as one another
      const rows = []; for (const g of [top, side.filter(v => sideOf(v) > 0), side.filter(v => sideOf(v) < 0)]) { const r = g.map(v => { const a = at(v, y, z), b = at(v, y, z + 5); return a && b ? [a[0], (b[0] - a[0]) / 5] : null; }).filter(Boolean); if (r.length >= 2) rows.push([median(r.map(q => q[0])), median(r.map(q => q[1]))]); }
      if (rows.length < 2) { off = null; break; }
      const n = rows.length, ms = rows.reduce((t, q) => t + q[1], 0) / n, mx = rows.reduce((t, q) => t + q[0], 0) / n, ss = rows.reduce((t, q) => t + (q[1] - ms) ** 2, 0), dz = -rows.reduce((t, q) => t + (q[1] - ms) * (q[0] - mx), 0) / ss;
      z += Math.max(-10, Math.min(10, dz)); x = mx + ms * dz; off = n > 2 ? Math.max(...rows.map(q => Math.abs(q[0] + q[1] * dz - x))) : null;
      if (Math.abs(dz) < 0.05) break;
    }
    if (y != null && off != null) spots.push({d, y, x, z, off});
  }
  if (spots.length < 4) return null;
  // the middle line: a gentle curve through the spots; the rounded tip does not count
  const use = spots.filter(p => p.d >= 10), y0 = use.reduce((t, p) => t + p.y, 0) / use.length, curve = key => { const A = [0, 1, 2].map(i => [0, 1, 2, 3].map(j => use.reduce((t, p) => t + ((p.y - y0) / 20) ** i * (j < 3 ? ((p.y - y0) / 20) ** j : p[key]), i === j ? 1e-6 : 0)));
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) if (i !== j) { const k = A[j][i] / A[i][i]; for (let m = i; m < 4; m++) A[j][m] -= k * A[i][m]; }
    const c = A.map((r, i) => r[3] / r[i]); return y => [c[0] + c[1] * (y - y0) / 20 + c[2] * ((y - y0) / 20) ** 2, (c[1] + 2 * c[2] * (y - y0) / 20) / 20]; };
  const Z = curve('z'), X = curve('x'), out = {};
  // past the last spot that both sides see the line goes straight on: there a neighbour hides the finger from one side
  const end = use[use.length - 1], far2 = d => { let y = end.y; for (let it = 0; it < 4; it++) { const q = place(d, Z(end.y)[0] + Z(end.y)[1] * (y - end.y)); if (q == null) return null; y = q; } return y; };
  const hidden = ds.filter(d => d > end.d && d <= end.d + LEAN_ON).map(d => ({d, y: far2(d), off: null})).filter(p => p.y != null);
  for (const p of [...spots, ...hidden]) {
    const on = c => p.off != null ? c(p.y) : [c(end.y)[0] + c(end.y)[1] * (p.y - end.y), c(end.y)[1]], [z, dz] = on(Z), [x, dx] = on(X), P = [O[0] + u[0] * p.y + s[0] * x, O[1] + u[1] * p.y + s[1] * x, z], t = [u[0] + s[0] * dx, u[1] + s[1] * dx, dz], tl = norm(t), a = t.map(v => v / tl);
    const e = [0, 0, 1].map((v, i) => v - a[2] * a[i]), el = norm(e), up = e.map(v => v / el), right = cross(a, up), seen = [];
    for (const v of views) {
      const q = at(v, p.y, z); if (!q) continue;
      const i = Math.min(v.m.length - 2, Math.floor(q[1])), f = q[1] - i, mix = L => L[i].map((w, k) => w + (L[i + 1][k] - w) * f), look = sub(v.c.C, P), far = norm(look), n = cross(look, a), nl = norm(n), one = r => { const k = -dot(look, look) / dot(r, look); return r.map(w => w * k); };
      seen.push({up: v.c.up, w: Math.abs(dot(sub(one(mix(v.a)), one(mix(v.b))), n)) / nl, q: thumbSide * Math.atan2(dot(look, right), dot(look, up)) * 180 / Math.PI, far});
    }
    out[p.d] = {z, off: p.off, rise: Math.asin(a[2]) * 180 / Math.PI, seen};
  }
  return out;
}

// straight, leaned: measureFrame's results with .pose; shape: fingerShape's. The answer has the form of summarizeSide's, so that applySide and addSideShape (web/measure/side.js) take either;
// null when no finger was seen from both sides.
// why (an object, optional): what was not used and for which reason, per finger; note (an object, optional): per finger how high it lies, how it rises to its tip, how well the views meet.
function leanSide(straight, leaned, shape, why = {}, note = {}) {
  const fingers = {}, rad = Math.PI / 180, mid = v => v.length ? median(v) : null, cams = straight.length && leaned.length ? leanWorld(straight, leaned) : null;
  if (!cams) { why.hand = 'no camera poses'; return null; }
  for (const f of ['index', 'middle', 'ring', 'little', 'thumb']) {
    const thumb = f === 'thumb', from = thumb ? LEAN_THUMB : LEAN_FROM, along = r => thumb ? r.m._thumb_along : r.m._along && r.m._along[f], count = {};
    for (const r of straight) for (const [d] of (along(r) || {widths: []}).widths) count[d] = (count[d] || 0) + 1;
    const ds = Object.keys(count).map(Number).filter(d => count[d] >= Math.max(3, 0.4 * straight.length)).sort((a, b) => a - b), line = ds.length ? leanLine(cams, r => { const a = along(r); return a && a.widths.map((w, i) => [w[0], ...a.lines[i]]); }, ds, FH[f], 1) : null;
    if (!line) { why[f] = 'not seen'; continue; }
    const at = Object.values(line); note[f] = {high: Object.fromEntries(Object.entries(line).map(([d, p]) => [d, +p.z.toFixed(1)])), rise: +mid(at.map(p => p.rise)).toFixed(1), off: +mid(at.map(p => p.off).filter(x => x != null)).toFixed(2)};
    if (note[f].off > LEAN_MEET) { why[f] = `views ${note[f].off} mm apart`; continue; }
    const look = pick => { const o = {}; for (const [d, p] of Object.entries(line)) { const v = p.seen.filter(pick); if (v.length >= 3) o[d] = {w: median(v.map(x => x.w)), q: median(v.map(x => x.q)), sd: (pct(v.map(x => x.w), 75) - pct(v.map(x => x.w), 25)) / 1.35}; } return o; };
    const above = look(x => x.up), sides = {};
    for (const side of [1, -1]) {
      const seen = look(x => !x.up && x.q * side >= from), ok = {}; let before = null, gap = 0;
      for (const d of ds) {
        if (d < 10 || !above[d]) continue;                   // the rounded tip and the nail
        const r = seen[d] && seen[d].w / above[d].w;
        if (r == null || !leanCan(r, seen[d].q) && !thumb || before != null && Math.abs(r - before) > LEAN_STEP * (1 + gap)) { if (++gap > 1) break; continue; }
        ok[d] = seen[d]; before = r; gap = 0;
      }
      if (Object.keys(ok).length >= 4) sides[side] = ok;
    }
    note[f].shares = Object.fromEntries([1, -1].map(side => { const seen = look(x => !x.up && x.q * side >= from); return [side, Object.fromEntries(ds.filter(d => seen[d] && above[d]).map(d => [d, [+(seen[d].w / above[d].w).toFixed(3), Math.round(seen[d].q)]]))]; }));
    const got = Object.values(sides); if (!got.length) { why[f] = 'not seen'; continue; }
    const solve = (views, roll) => { const rows = views.map(v => { const s = Math.sin(2 * v.q * rad), c = Math.cos(2 * v.q * rad); return roll == null ? [1, c, s, v.w * v.w] : [1 + roll * s, c, v.w * v.w]; }), n = rows[0].length - 1;
      const A = Array.from({length: n}, (_, i) => Array.from({length: n + 1}, (_, j) => rows.reduce((t, r) => t + r[i] * r[j], 0)));
      for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) if (i !== j) { const k = A[j][i] / A[i][i]; for (let l = i; l <= n; l++) A[j][l] -= k * A[i][l]; }
      const x = A.map((r, i) => r[n] / r[i]); return {P: x[0], Q: x[1], R: roll == null ? x[2] : roll * x[0]}; };
    // One side alone cannot tell a thinner finger from one that has rolled a little (a real little finger: 0.82 instead of 0.92), and the thumb lies on its side: both need all three views
    const both = ds.filter(d => sides[1] && sides[-1] && sides[1][d] && sides[-1][d]); if (!both.length) { why[f] = 'one side only'; continue; }
    const full = Object.fromEntries(both.map(d => [d, solve([above[d], sides[1][d], sides[-1][d]])])), roll = median(Object.values(full).map(s => s.R / s.P));
    if (!thumb && Math.abs(roll) > LEAN_ROLL) { why[f] = `roll ${roll.toFixed(2)}`; continue; }
    const wide = {}, thick = {};
    for (const d of ds) {
      const one = !full[d] && !thumb && d > both[both.length - 1] && got.map(s => s[d]).filter(Boolean);
      if (!full[d] && !(one && one.length)) continue;
      const e = full[d] || solve([above[d], ...one], roll), H = Math.hypot(e.Q, e.R), a = e.P + (thumb ? H : e.Q), b = e.P - (thumb ? H : e.Q);
      if (!(b > 0.35 * a && b < 1.5 * a)) continue;
      wide[d] = Math.sqrt(a); thick[d] = Math.sqrt(b);
    }
    const spread = o => SIDE_AT.map(d => { const a = Math.floor(d / SHAPE_STEP) * SHAPE_STEP, b = a + SHAPE_STEP; return o[a] != null && (d === a || o[b] != null) ? o[a] + (d === a ? 0 : (o[b] - o[a]) * (d - a) / SHAPE_STEP) : null; });
    const out = {width: spread(wide), thickness: spread(thick), sets: got.length, roll: Math.round(roll * 1000) / 1000};
    if (!out.thickness.some(x => x != null)) continue;
    const usual = out.thickness.map((t, k) => t != null && SIDE_AT[k] >= 15 && SIDE_AT[k] <= 45 ? t / out.width[k] : null).filter(Boolean), share = mid(usual);
    if (share != null) note[f].share = +share.toFixed(3);
    if (!thumb && share != null && (share < LEAN_USUAL[0] || share > LEAN_USUAL[1])) { why[f] = `thickness/width ${share.toFixed(2)}`; continue; }
    out.spread = median(got.flatMap(s => Object.values(s).map(v => 2 * v.sd)));
    sideTrend(out, f);
    const thumbs = thumb ? straight.map(r => r.m._thumb_along && r.m._thumb_base != null ? r.m._thumb_along.base : null).filter(x => x > 0) : [];
    for (const [spot, at] of thumb ? [['base', thumbs.length ? median(thumbs) : null]] : [['base', shape[f] && shape[f].base], ['mid', shape[f] && shape[f].middle]]) {
      if (at == null) continue;
      const width = sideAt(out.width, at, 8), t = sideAt(out.thickness, at, 2.5), est = t == null && width != null && out.ratio != null;
      out[spot] = {at, width, thickness: est ? width * sideRatio(out, at, spot) : t, est};
    }
    fingers[f] = out;
  }
  return Object.keys(fingers).length ? {v: 2, app: VERSION, way: 'lean', at: SIDE_AT, fingers, measured: Object.keys(fingers)} : null;
}
