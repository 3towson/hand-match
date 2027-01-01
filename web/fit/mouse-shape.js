// A mouse as a closed surface from the few curves in mice.js, and how far any point is from it. No library: the page draws it, the worker
// lets the hand touch it, and both see the same form.
//
// Frame as in models/README.md, in mm: the origin is the middle of the base on the table, +Y up, +Z to the front, +X the holder's left
// (the left click button and the side buttons).
//
//   const shape = MouseShape.make(MICE[0]);
//   shape.top(x, z)              height of the shell over a point of the base (null beside it)
//   shape.wall(y, z)             half width at that height
//   shape.field()                {data, n, lo, step}: signed distances on a grid, mm, negative inside
//   MouseShape.reader(field)     (x, y, z) => mm
const MouseShape = (() => {
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v, mix = (a, b, t) => a + (b - a) * t;
  // a curve through points that never overshoots between them (Fritsch-Carlson)
  function curve(p) {
    const n = p.length, d = [], m = [];
    for (let i = 0; i < n - 1; i++) d.push((p[i + 1][1] - p[i][1]) / (p[i + 1][0] - p[i][0]));
    for (let i = 0; i < n; i++) m.push(i === 0 ? d[0] : i === n - 1 ? d[n - 2] : d[i - 1] * d[i] <= 0 ? 0 : 2 * d[i - 1] * d[i] / (d[i - 1] + d[i]));
    return x => {
      const u = clamp(x, p[0][0], p[n - 1][0]);
      let i = 0; while (i < n - 2 && p[i + 1][0] < u) i++;
      const h = p[i + 1][0] - p[i][0], t = (u - p[i][0]) / h, a = t * t * (3 - 2 * t);
      return mix(p[i][1], p[i + 1][1], a) + h * t * (1 - t) * (m[i] * (1 - t) - m[i + 1] * t);
    };
  }
  // 1 in the middle of the mouse, falling to 0 at its end
  const closing = (u, [part, n]) => { const t = clamp((part - u) / part, 0, 1); return Math.pow(Math.max(0, 1 - Math.pow(t, n)), 1 / n); };

  function make(mouse) {
    const [L, W, H] = mouse.size, F = mouse.form, B = mouse.buttons, half = L / 2;
    const top = curve(F.top), wide = curve(F.wide), foot = curve(F.foot), edge = curve(F.edge), round = curve(F.round);
    const zOf = u => u * L - half, uOf = z => clamp((z + half) / L, 0, 1), zSplit = zOf(B.split);
    // the cross-section at z: y0-yt lowest and highest, w the widest half width at height ys, b the half width at the base
    function section(z) {
      const u = uOf(z), plan = closing(u, F.rear.plan) * closing(1 - u, F.front.plan), side = closing(u, F.rear.side) * closing(1 - u, F.front.side);
      const yt = mix(F.lip, top(u) * H, side), y0 = F.lip * 0.9 * (1 - Math.pow(side, 0.16)), w = wide(u) * W / 2 * plan, ys = mix(y0, yt, edge(u));
      return {u, yt, y0, w, ys, b: w * foot(u), n: round(u)};
    }
    // finger grooves in the click buttons
    const dent = (x, z, s) => { if (!F.groove || z < zSplit) return 0; const t = clamp((z - zSplit) / 26, 0, 1), a = Math.abs(x) / Math.max(1, s.w) - 0.46; return F.groove * t * t * (3 - 2 * t) * Math.exp(-a * a / 0.045) * clamp((half - z) / 8, 0, 1); };
    const crown = (s, x, z) => { const a = Math.abs(x) / Math.max(1e-6, s.w); return a >= 1 ? s.ys : s.ys + (s.yt - s.ys) * Math.pow(1 - Math.pow(a, s.n), 1 / s.n) - dent(x, z, s); };
    const side = (s, y) => { const t = clamp((y - s.y0) / Math.max(1e-6, s.ys - s.y0), 0, 1), r = Math.min(1.6, s.b * 0.3), e = clamp((y - s.y0) / 1.6, 0, 1); return s.b + (s.w - s.b) * (1 - (1 - t) * (1 - t)) - r * (1 - Math.sqrt(1 - (1 - e) * (1 - e))); };
    const topAt = (x, z) => { if (Math.abs(z) >= half) return null; const s = section(z); return Math.abs(x) >= s.w ? null : crown(s, x, z); };
    const wallAt = (y, z) => { const s = section(z); if (y <= s.ys) return side(s, y); const c = clamp((y - s.ys) / Math.max(1e-6, s.yt - s.ys), 0, 1); return s.w * Math.pow(1 - Math.pow(c, s.n), 1 / s.n); };
    const inside = (x, y, z) => { if (Math.abs(z) >= half) return false; const s = section(z), a = Math.abs(x); return y > s.y0 && a < s.w && (y <= s.ys ? a < side(s, y) : y < crown(s, x, z)); };

    // The surface as a grid: rings from rear to front, each from the middle of the base over the thumb's side (+X) and the top back to the base.
    // `arc` says for every point how many mm along the ring it lies from the edge between side and top (+ on the top, - on the side).
    function grid(rings = 96, base = 3, sides = 9, crowns = 24) {
      const per = 2 * (base + sides + crowns), pos = new Float32Array((rings + 1) * (per + 1) * 3), arc = new Float32Array((rings + 1) * (per + 1)), index = [];
      let k = 0;
      for (let i = 0; i <= rings; i++) {
        const z = -half * Math.cos(Math.PI * i / rings) * (1 - 1e-5), s = section(z), right = [];
        for (let j = 0; j < base; j++) right.push([side(s, s.y0) * j / base, s.y0, -99]);
        for (let j = 0; j < sides; j++) { const y = mix(s.y0, s.ys, Math.pow(j / sides, 1.5)); right.push([side(s, y), y, y - s.ys]); }
        let far = 0, last = null;
        for (let j = 0; j <= crowns; j++) { const a = j / crowns * Math.PI / 2, x = s.w * Math.pow(Math.max(0, Math.cos(a)), 2 / s.n), y = j === 0 ? s.ys : crown(s, x, z); if (last) far += Math.hypot(x - last[0], y - last[1]); last = [x, y]; right.push([x, y, far]); }
        const ring = [...right, ...right.slice(0, -1).reverse().map(([x, y, a]) => [-x, y, a])];
        for (const [x, y, a] of ring) { pos[3 * k] = x; pos[3 * k + 1] = y; pos[3 * k + 2] = z; arc[k++] = a; }
        if (i) for (let j = 0; j < per; j++) { const c = i * (per + 1) + j, b = c - per - 1; index.push(b, b + 1, c, c, b + 1, c + 1); }
      }
      return {pos, arc, index: new Uint32Array(index), per, rings};
    }

    // Signed distances every `step` mm: exact next to the surface (nearest triangle), carried on from there by fast sweeping.
    function field(step = 2) {
      const lo = [-W / 2 - 14, -8, -half - 26], hi = [W / 2 + 14, H + 26, half + 26], n = [0, 1, 2].map(i => Math.ceil((hi[i] - lo[i]) / step) + 1), [nx, ny, nz] = n;
      const d = new Float32Array(nx * ny * nz).fill(1e3), {pos, index} = grid(72, 3, 8, 18), P = i => [pos[3 * i], pos[3 * i + 1], pos[3 * i + 2]];
      for (let t = 0; t < index.length; t += 3) {
        const a = P(index[t]), b = P(index[t + 1]), c = P(index[t + 2]);
        const r = [0, 1, 2].map(i => [Math.max(0, Math.floor((Math.min(a[i], b[i], c[i]) - lo[i]) / step) - 1), Math.min(n[i] - 1, Math.ceil((Math.max(a[i], b[i], c[i]) - lo[i]) / step) + 1)]);
        for (let k = r[2][0]; k <= r[2][1]; k++) for (let j = r[1][0]; j <= r[1][1]; j++) for (let i = r[0][0]; i <= r[0][1]; i++) {
          const q = i + nx * (j + ny * k), v = toTriangle(lo[0] + i * step, lo[1] + j * step, lo[2] + k * step, a, b, c);
          if (v < d[q]) d[q] = v;
        }
      }
      for (let turn = 0; turn < 8; turn++) {
        const [sx, sy, sz] = [turn & 1, turn & 2, turn & 4];
        for (let kk = 0; kk < nz; kk++) for (let jj = 0; jj < ny; jj++) for (let ii = 0; ii < nx; ii++) {
          const i = sx ? nx - 1 - ii : ii, j = sy ? ny - 1 - jj : jj, k = sz ? nz - 1 - kk : kk, q = i + nx * (j + ny * k), old = d[q];
          if (old < step) continue;
          const a = Math.min(i ? d[q - 1] : 1e3, i < nx - 1 ? d[q + 1] : 1e3), b = Math.min(j ? d[q - nx] : 1e3, j < ny - 1 ? d[q + nx] : 1e3), c = Math.min(k ? d[q - nx * ny] : 1e3, k < nz - 1 ? d[q + nx * ny] : 1e3);
          const v = eikonal(a, b, c, step); if (v < old) d[q] = v;
        }
      }
      for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) if (inside(lo[0] + i * step, lo[1] + j * step, lo[2] + k * step)) d[i + nx * (j + ny * k)] *= -1;
      return {data: d, n, lo, step};
    }

    // where things to press are: a point on the surface, which way it faces (out of the mouse), and its half length and height
    const facing = (x, y, z) => { const e = 0.6, q = [e, -e].map(d => topAt(x + d, z)), r = [e, -e].map(d => topAt(x, z + d)); const g = [-(q[0] - q[1]) / 2 / e, 1, -(r[0] - r[1]) / 2 / e], l = Math.hypot(...g); return g.map(v => v / l); };
    const click = x => { const z = zOf(0.86), y = topAt(x, z); return {at: [x, y, z], out: facing(x, y, z), from: zSplit + 6, to: half}; };
    const wheelZ = zOf(B.wheel), wheelTop = topAt(0, wheelZ) + 3;
    const sideOf = ([a, b]) => { const z = zOf((a + b) / 2), s = section(z), y = s.ys - B.drop, x = wallAt(y, z); return {at: [x + 1, y, z], out: [1, 0, 0], from: zOf(a), to: zOf(b), y: z => section(z).ys - B.drop, high: B.high}; };
    const places = {left: click(0.47 * section(zOf(0.86)).w), right: click(-0.47 * section(zOf(0.86)).w), wheel: {at: [0, wheelTop, wheelZ], out: [0, 1, 0]}, back: sideOf(B.side[0]), front: sideOf(B.side[1])};
    let peak = -half; for (let z = -half + 4; z < half; z += 1) if (section(z).yt > section(peak).yt + 1e-4) peak = z;
    return {mouse, length: L, width: W, height: H, half, zSplit, wheelZ, peak, section, top: topAt, wall: wallAt, inside, grid, field, places};
  }

  // first arrival from the three neighbours: |grad d| = 1
  function eikonal(a, b, c, h) {
    if (a > b) [a, b] = [b, a]; if (b > c) [b, c] = [c, b]; if (a > b) [a, b] = [b, a];
    let v = a + h; if (v <= b) return v;
    v = (a + b + Math.sqrt(Math.max(0, 2 * h * h - (a - b) * (a - b)))) / 2; if (v <= c) return v;
    const s = a + b + c; return (s + Math.sqrt(Math.max(0, s * s - 3 * (a * a + b * b + c * c - h * h)))) / 3;
  }
  // distance from a point to a triangle (Ericson, Real-Time Collision Detection)
  function toTriangle(px, py, pz, a, b, c) {
    const ab = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], ac = [c[0] - a[0], c[1] - a[1], c[2] - a[2]], dot = (u, x, y, z) => u[0] * x + u[1] * y + u[2] * z;
    const far = (u, v) => Math.hypot(px - a[0] - ab[0] * u - ac[0] * v, py - a[1] - ab[1] * u - ac[1] * v, pz - a[2] - ab[2] * u - ac[2] * v);
    const d1 = dot(ab, px - a[0], py - a[1], pz - a[2]), d2 = dot(ac, px - a[0], py - a[1], pz - a[2]); if (d1 <= 0 && d2 <= 0) return far(0, 0);
    const d3 = dot(ab, px - b[0], py - b[1], pz - b[2]), d4 = dot(ac, px - b[0], py - b[1], pz - b[2]); if (d3 >= 0 && d4 <= d3) return far(1, 0);
    const vc = d1 * d4 - d3 * d2; if (vc <= 0 && d1 >= 0 && d3 <= 0) return far(d1 / (d1 - d3 || 1), 0);
    const d5 = dot(ab, px - c[0], py - c[1], pz - c[2]), d6 = dot(ac, px - c[0], py - c[1], pz - c[2]); if (d6 >= 0 && d5 <= d6) return far(0, 1);
    const vb = d5 * d2 - d1 * d6; if (vb <= 0 && d2 >= 0 && d6 <= 0) return far(0, d2 / (d2 - d6 || 1));
    const va = d3 * d6 - d5 * d4; if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) { const w = (d4 - d3) / (d4 - d3 + d5 - d6 || 1); return far(1 - w, w); }
    const s = va + vb + vc || 1; return far(vb / s, vc / s);
  }
  // the grid read between its points; outside it the distance to the grid is added
  function reader({data, n, lo, step}) {
    const [nx, ny, nz] = n, nxy = nx * ny;
    return (x, y, z) => {
      let a = (x - lo[0]) / step, b = (y - lo[1]) / step, c = (z - lo[2]) / step, more = 0;
      const A = a < 0 ? 0 : a > nx - 1.001 ? nx - 1.001 : a, B = b < 0 ? 0 : b > ny - 1.001 ? ny - 1.001 : b, C = c < 0 ? 0 : c > nz - 1.001 ? nz - 1.001 : c;
      if (a !== A || b !== B || c !== C) more = step * Math.hypot(a - A, b - B, c - C);
      const i = A | 0, j = B | 0, k = C | 0, q = i + nx * j + nxy * k; a = A - i; b = B - j; c = C - k;
      const e = data[q] + (data[q + 1] - data[q]) * a, f = data[q + nx] + (data[q + nx + 1] - data[q + nx]) * a, g = data[q + nxy] + (data[q + nxy + 1] - data[q + nxy]) * a, h = data[q + nxy + nx] + (data[q + nxy + nx + 1] - data[q + nxy + nx]) * a;
      const s = e + (f - e) * b, t = g + (h - g) * b; return s + (t - s) * c + more;
    };
  }
  // the grid the page draws; the worker's contact values (worker.js, touch) belong to the same points
  const DRAWN = [132, 3, 12, 30];
  return {make, reader, curve, DRAWN};
})();
if (typeof module !== 'undefined') module.exports = MouseShape;
