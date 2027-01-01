// Other ways to say where a finger ends in the picture, for tools/lab/edge_lab.py: the outlines measureFrame found (r.m._along[f].lines) are moved along their own line to where each way puts them.
// measure.js takes the edge half way between skin and table in Lab, that is in numbers curved like the eye's; light adds up straight, so how far out that lies depends on how dark the table is.
//   half:  where the skin's light has fallen to half (each point as so much of the skin's light plus so much of the table's)
//   steep: the middle of the fall in light
//   equal: on a table of another hue, where the skin's light and the table's are as much of their own (a dark rim in the skin's hue is finger, a shadow in the table's is not)
//   table: on such a table, where the table's light has come up to half
//   step:  a blurred step between a sloping skin and a sloping table fitted to the light (least squares over its place and its blur)
const EDGE = (() => {
  const light = new Float32Array(256).map((_, i) => i / 255 <= 0.04045 ? i / 255 / 12.92 : ((i / 255 + 0.055) / 1.055) ** 2.4), N = 12, STEP = 0.5, WAYS = ['half', 'equal', 'table', 'steep', 'step'], HUE = 0.3;
  const erf = x => { const t = 1 / (1 + 0.3275911 * Math.abs(x)), y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x); return x < 0 ? -y : y; };
  // light along the line through e, d pointing out of the finger, a mean over `wide` px along the edge: [t, [r, g, b]] from -N to N px
  function profile(img, W, H, e, d, wide) {
    const out = [];
    for (let t = -N; t <= N + 1e-9; t += STEP) { const s = [0, 0, 0]; let n = 0;
      for (let k = -wide; k <= wide; k += 2) { const x = e[0] + d[0] * t - d[1] * k, y = e[1] + d[1] * t + d[0] * k; if (!(x >= 0 && y >= 0 && x < W - 1 && y < H - 1)) continue; const j = x | 0, i = y | 0, fx = x - j, fy = y - i, o = (i * W + j) * 4, q = o + W * 4; n++;
        for (let c = 0; c < 3; c++) s[c] += light[img[o + c]] * (1 - fx) * (1 - fy) + light[img[o + 4 + c]] * fx * (1 - fy) + light[img[q + c]] * (1 - fx) * fy + light[img[q + 4 + c]] * fx * fy; }
      out.push([t, s.map(v => v / Math.max(1, n))]); }
    return out;
  }
  // how far outside e (px) the edge is, by every way; null where the two sides look alike
  function find(p) {
    const mean = (a, b) => { const v = p.filter(q => q[0] >= a && q[0] <= b); return [0, 1, 2].map(c => median(v.map(q => q[1][c]))); }, A = mean(-N, -6), B = mean(5, N), D = sub(A, B), dd = dot(D, D); if (Math.sqrt(dd) < 0.02) return null;
    const out = {}, u = p.map(q => [q[0], dot(sub(q[1], B), D) / dd]);                       // 1 on the skin, 0 on the table
    { const aa = dot(A, A), bb = dot(B, B), ab = dot(A, B), det = aa * bb - ab * ab, apart = Math.sqrt(Math.max(0, det / (aa * bb))), share = l => apart < 0.15 ? dot(sub(l, B), D) / dd : Math.max(0, (dot(l, A) * bb - dot(l, B) * ab) / det); let was = null;
      for (const [t, l] of p) { if (t < -8) continue; const s = share(l); if (s < 0.5) { out.half = was ? t - STEP * (0.5 - s) / (was - s) : t; break; } was = s; }
      // both in units of the light they have beside the edge; without a clear difference in hue, or on a table too dark to have one, the edge stays where it is now
      out.apart = apart; out.equal = out.table = 0;
      if (apart >= HUE && bb > 0.01 * aa) for (const [way, up] of [['equal', (x, y) => y / (x + y + 1e-6)], ['table', (x, y) => y]]) { let was = null; out[way] = null;
        for (const [t, l] of p) { if (t < -8) continue; const x = Math.max(0, (dot(l, A) * bb - dot(l, B) * ab) / det), y = Math.max(0, (dot(l, B) * aa - dot(l, A) * ab) / det), v = up(x, y); if (v >= 0.5) { out[way] = was == null ? t : t - STEP * (v - 0.5) / (v - was); break; } was = v; } } }
    { let at = 0, most = -1; for (let i = 2; i < u.length - 2; i++) { if (Math.abs(u[i][0]) > 7) continue; const g = u[i - 2][1] - u[i + 2][1]; if (g > most) { most = g; at = i; } } let s = 0, n = 0;
      for (let i = Math.max(1, at - 6); i <= Math.min(u.length - 2, at + 6); i++) { const g = Math.max(0, u[i - 1][1] - u[i + 1][1] - 0.1 * most); s += g * u[i][0]; n += g; } if (n > 0) out.steep = s / n; }
    { let best = null; const c0 = out.steep == null ? 0 : out.steep;
      for (const sg of [0.6, 0.9, 1.3, 1.8, 2.5]) for (let e = c0 - 3; e <= c0 + 3 + 1e-9; e += 0.2) {
        const M = Array.from({length: 4}, () => new Float64Array(5)); let yy = 0;
        for (const [t, y] of u) { if (t < e - 9 || t > e + 7) continue; const o = 0.5 * (1 + erf((t - e) / (sg * 1.41421))), r = [1 - o, (1 - o) * (t - e), o, o * (t - e), y]; yy += y * y; for (let i = 0; i < 4; i++) for (let j = 0; j < 5; j++) M[i][j] += r[i] * r[j]; }
        const Q = M.map(r => Float64Array.from(r)); for (let i = 0; i < 4; i++) { Q[i][i] += 1e-6; for (let j = 0; j < 4; j++) if (i !== j) { const k = Q[j][i] / Q[i][i]; for (let l = i; l < 5; l++) Q[j][l] -= k * Q[i][l]; } }
        const x = Q.map((r, i) => r[4] / r[i]), err = yy - x.reduce((s, v, i) => s + v * M[i][4], 0); if (!best || err < best.err) best = {err, e, sg};
      }
      if (best && Math.abs(best.e - c0) < 2.9) { out.step = best.e; out.blur = best.sg; } }
    return out;
  }
  // every outline of a measured picture by every way: r.m._along[f].other[way] = [[edge, edge] or null, ...] next to .lines
  function all(img, W, H, r, wide = 6) {
    for (const a of [...Object.values(r.m._along || {}), r.m._thumb_along].filter(Boolean)) { a.other = Object.fromEntries(WAYS.map(w => [w, []])); a.blur = []; a.apart = [];
      for (const [p, q] of a.lines) { const l = Math.hypot(p[0] - q[0], p[1] - q[1]), d = [(p[0] - q[0]) / l, (p[1] - q[1]) / l], x = find(profile(img, W, H, p, d, wide)), y = find(profile(img, W, H, q, [-d[0], -d[1]], wide));
        if (x && y) a.apart.push((x.apart + y.apart) / 2); if (x && y && x.blur) a.blur.push(x.blur, y.blur || x.blur);
        for (const w of WAYS) a.other[w].push(x && y && x[w] != null && y[w] != null && Math.abs(x[w]) < 6 && Math.abs(y[w]) < 6 ? [[p[0] + d[0] * x[w], p[1] + d[1] * x[w]], [q[0] - d[0] * y[w], q[1] - d[1] * y[w]]] : null); } }
  }
  // the same results with the outlines of one way: widths along the fingers scaled by it
  function as(r, way) {
    if (way === 'now') return r;
    const turn = a => { if (!a) return a; const keep = a.lines.map((l, i) => [l, a.other[way][i], a.widths[i]]).filter(x => x[1]), len = l => Math.hypot(l[0][0] - l[1][0], l[0][1] - l[1][1]); return {...a, lines: keep.map(x => x[1]), widths: keep.map(([l, o, w]) => [w[0], w[1] * len(o) / len(l), ...w.slice(2)])}; };
    return {...r, m: {...r.m, _along: Object.fromEntries(Object.entries(r.m._along || {}).map(([f, a]) => [f, turn(a)])), _thumb_along: turn(r.m._thumb_along)}};
  }
  return {all, as, WAYS: ['now', ...WAYS]};
})();
