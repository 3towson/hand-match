// A plain sheet of paper (A4, 210 x 297 mm) under the hand gives the scale when there is no LiDAR: its four edges say where the table is.
// findPaper finds the sheet around the tracked hand and works out the table plane, which measureFrame (measure.js) takes in place of depth.
// In the app this is the way of phones without LiDAR (engine_main.js, frames without depth of a scan with `paper` in its manifest.json).
// Nothing is printed on the paper; the printed mat (mat.js) does the same with markers. Needs measure.js and the pose maths of mat.js.
// Corners need not be in view: every edge is fitted as a straight line from whatever part of it the hand and forearm leave free.
const PAPER = {w: 210, h: 297};
// The corners' misfit (rms, in mm on the paper) against a flat sheet of that size, seen by this camera: over it, the sheet is bent, of another
// size, or a line is not the paper's edge. The first five real photos, of two sheets lying 1 mm apart, had 0.7-0.8; a stripe of the table taken for
// an edge 1.1, and a hand 4 mm too short.
const PAPER_RMS_MM = 1;
const paperObj = p => [[0, 0], [p.w, 0], [p.w, p.h], [0, p.h]];
const lightOf = v => (v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
const crossing = (a, b) => {                                    // where the lines {c, s, r} (x c + y s = r) meet
  const det = a.c * b.s - a.s * b.c;
  return Math.abs(det) < 1e-9 ? null : [(a.r * b.s - a.s * b.r) / det, (a.c * b.r - a.r * b.c) / det];
};

// The sheet's pose from its corners in the image, clockwise (y down). Which side is the long one is not known: the better fit of the two.
function paperPose(corners, K, size) {
  let best = null;
  for (const obj of [paperObj(size), paperObj({w: size.h, h: size.w})]) {
    const pose = poseFromMat(obj, corners, K);
    if (!pose) continue;
    const {R, t} = pose, r3 = [R[0][2], R[1][2], R[2][2]], d = dot(r3, t);
    if (!(d > 0)) continue;
    const rms = Math.sqrt(obj.reduce((z, P, k) => z + len2(v2(camToPx(matToCam(R, t, P), K), corners[k])) ** 2, 0) / 4) * d / K[0];
    if (!best || rms < best.rms) best = {plane: {n: r3.map(x => -x), d}, rms, tilt: Math.acos(Math.min(1, Math.abs(r3[2]))) * 180 / Math.PI};
  }
  return best;
}

// How wide the sheet looks when its length is right (mm): two sheets lying a little apart look like one too wide (211.4-211.8 in the first five
// photos, 2026-12-27), and the hand comes out too small by a third of it or so.
function sheetWidth(corners, K, size) {
  const miss = w => { const p = paperPose(corners, K, {w, h: size.h}); return p ? p.rms : 99; };
  let lo = 0.96 * size.w, hi = 1.04 * size.w;
  for (let it = 0; it < 14; it++) { const a = lo + (hi - lo) * 0.38, b = hi - (hi - lo) * 0.38; if (miss(a) < miss(b)) hi = b; else lo = a; }
  return (lo + hi) / 2;
}

// Find the sheet in an RGBA image, lm: the 21 hand points in pixels, K: the camera, size: the sheet (mm).
// Returns {corners, plane: {n, d} as measureFrame wants it, clean() (makes the picture to measure the hand in), rms (mm), tilt (degrees), sides
// (share of each edge seen), wide (the width that would fit best, mm)} or {why}.
function findPaper(img, W, H, lm, K, size = PAPER) {
  const span = len2(v2(lm[5], lm[17])), fw = span / 3.3;
  if (!(span > 20)) return {why: 'ไม่เห็นมือ'};
  const ax = unit2(v2(lm[0], lm[9])), cen = [0, 5, 9, 13, 17].reduce((t, i) => [t[0] + lm[i][0] / 5, t[1] + lm[i][1] / 5], [0, 0]);
  const segs = [...Object.values(FINGERS).flatMap(id => [0, 1, 2].map(k => [lm[id[k]], lm[id[k + 1]]])), ...[5, 9, 13, 17, 1].map(i => [lm[0], lm[i]])]
    .map(([a, b]) => { const d = v2(a, b); return [a[0], a[1], d[0], d[1], d[0] ** 2 + d[1] ** 2 || 1]; });
  const box = [0, 1].map(i => [Math.min(...lm.map(p => p[i])) - 2.2 * fw, Math.max(...lm.map(p => p[i])) + 2.2 * fw]);
  const toHand = (x, y) => {                                    // distance to the hand's bones in finger widths (9: far); the forearm counts as hand
    const qx = x - lm[0][0], qy = y - lm[0][1];
    if (qx * ax[0] + qy * ax[1] < 0.1 * span && Math.abs(qx * ax[1] - qy * ax[0]) < 0.8 * span) return 0;
    if (x < box[0][0] || x > box[0][1] || y < box[1][0] || y > box[1][1]) return 9;
    let m = 1e18;
    for (let k = 0; k < segs.length; k++) {
      const s = segs[k], px = x - s[0], py = y - s[1];
      let t = (s[2] * px + s[3] * py) / s[4]; t = t < 0 ? 0 : t > 1 ? 1 : t;
      const dx = px - s[2] * t, dy = py - s[3] * t, d = dx * dx + dy * dy;
      if (d < m) m = d;
    }
    return Math.sqrt(m) / fw;
  };

  // the picture at about 640 pixels, in Lab
  const s = Math.min(1, 640 / Math.max(W, H)), w = Math.floor(W * s), h = Math.floor(H * s), sum = new Float32Array(w * h * 3), cnt = new Uint16Array(w * h);
  for (let Y = 0; Y < H; Y++) for (let X = 0, y = Math.min(h - 1, (Y * s) | 0); X < W; X++) {
    const o = y * w + Math.min(w - 1, (X * s) | 0), q = (Y * W + X) * 4;
    sum[o * 3] += img[q]; sum[o * 3 + 1] += img[q + 1]; sum[o * 3 + 2] += img[q + 2]; cnt[o]++;
  }
  const lab = new Float32Array(w * h * 3), away = new Float32Array(w * h);
  for (let o = 0; o < w * h; o++) {
    lab.set(rgb2lab(sum[o * 3] / cnt[o], sum[o * 3 + 1] / cnt[o], sum[o * 3 + 2] / cnt[o]), o * 3);
    away[o] = toHand(((o % w) + 0.5) / s, (((o / w) | 0) + 0.5) / s);
  }
  // the paper's colour: the light part of what lies right around the fingers and the palm
  const around = [];
  for (let o = 0; o < w * h; o++) if (away[o] > 1 && away[o] < 1.8) around.push([lab[o * 3], lab[o * 3 + 1], lab[o * 3 + 2], sum[o * 3] / cnt[o], sum[o * 3 + 1] / cnt[o], sum[o * 3 + 2] / cnt[o]]);
  if (around.length < 100) return {why: 'ไม่เห็นมือ'};
  const top = pct(around.map(c => c[0]), 80), lit = around.filter(c => Math.abs(c[0] - top) < 8), P = [0, 1, 2].map(i => median(lit.map(c => c[i])));
  if (P[0] < 45 || Math.hypot(P[1], P[2]) > 28) return {why: 'ไม่เห็นกระดาษขาวใต้มือ'};
  const isPaper = (L, a, b, dark = 0.5) => { const g = (L + 16) / (P[0] + 16); return g > dark && g < 1.2 && Math.abs(a - g * P[1]) < 7 && Math.abs(b - g * P[2]) < 11; };   // also in shadow

  // how far each pixel's colour is from the paper's; its steps up, seen from the paper, are the edges looked for
  const off = new Float32Array(w * h);
  for (let o = 0; o < w * h; o++) off[o] = Math.hypot(0.7 * (lab[o * 3] - P[0]), lab[o * 3 + 1] - P[1], lab[o * 3 + 2] - P[2]);
  const c0 = [cen[0] * s, cen[1] * s], D = Math.ceil(Math.hypot(w, h)), acc = new Float32Array(360 * D), COS = [], SIN = [];
  for (let t = 0; t < 360; t++) { COS.push(Math.cos(t * Math.PI / 180)); SIN.push(Math.sin(t * Math.PI / 180)); }
  for (let y = 5; y < h - 5; y++) for (let x = 5; x < w - 5; x++) {
    const o = y * w + x;
    if (away[o] < 1) continue;
    const gx = (off[o - w + 1] + 2 * off[o + 1] + off[o + w + 1] - off[o - w - 1] - 2 * off[o - 1] - off[o + w - 1]) / 4;
    const gy = (off[o + w - 1] + 2 * off[o + w] + off[o + w + 1] - off[o - w - 1] - 2 * off[o - w] - off[o - w + 1]) / 4, m = Math.hypot(gx, gy);
    if (m < 4) continue;
    const n = [gx / m, gy / m], r = n[0] * (x - c0[0]) + n[1] * (y - c0[1]);
    if (r < 0.5 * span * s) continue;                           // the hand lies on the paper, so every edge faces away from it
    const to = k => Math.min(h - 1, Math.max(0, Math.round(y + k * n[1]))) * w + Math.min(w - 1, Math.max(0, Math.round(x + k * n[0]))), paperAt = o => isPaper(lab[o * 3], lab[o * 3 + 1], lab[o * 3 + 2]);
    // paper for about 15 mm inwards (a light stripe of the table is narrower), and a step in colour outwards
    if (off[to(4)] - off[to(-4)] < 8 || ![-4, -8, -12, -17, -22].every(k => paperAt(to(k)))) continue;
    const tg = Math.round(Math.atan2(n[1], n[0]) * 180 / Math.PI);
    for (let dt = -3; dt <= 3; dt++) { const t = (tg + dt + 360) % 360, q = Math.round(COS[t] * (x - c0[0]) + SIN[t] * (y - c0[1])); if (q > 0 && q < D) acc[t * D + q]++; }
  }
  // the strongest lines: {t: which way the edge faces (degrees), r: its distance from the palm's middle}
  let peaks = [];
  for (let t = 0; t < 360; t++) for (let r = 3; r < D - 3; r++) {
    const v = acc[t * D + r];
    if (v < 0.06 * Math.min(w, h)) continue;
    let is = true;
    for (let dt = -4; dt <= 4 && is; dt++) for (let dr = -3; dr <= 3; dr++) { const u = acc[((t + dt + 360) % 360) * D + r + dr]; if (u > v || (u === v && (dt < 0 || (dt === 0 && dr < 0)))) { is = false; break; } }
    if (is) peaks.push({t, v, c: COS[t], s: SIN[t], r: r + COS[t] * c0[0] + SIN[t] * c0[1]});
  }
  peaks = peaks.sort((a, b) => b.v - a.v).slice(0, 40);
  const full = q => q.map(p => [(p[0] + 0.5) / s - 0.5, (p[1] + 0.5) / s - 0.5]);
  const facing = (a, turn) => peaks.filter(b => Math.abs(((b.t - a.t - turn) % 360 + 540) % 360 - 180) <= 14).slice(0, 6);
  let sheets = [];
  for (const a of peaks) if (a.t < 105) for (const b of facing(a, 90)) for (const c of facing(a, 180)) for (const d of facing(a, 270)) {
    const q = [crossing(d, a), crossing(a, b), crossing(b, c), crossing(c, d)];
    if (q.some(p => !p)) continue;
    const L = q.map((p, k) => len2(v2(p, q[(k + 1) % 4]))), one = (L[0] + L[2]) / 2, two = (L[1] + L[3]) / 2, votes = a.v + b.v + c.v + d.v;
    const shape = Math.abs(Math.log(Math.max(one, two) / Math.min(one, two) / (size.h / size.w)));
    if (shape < 0.25) sheets.push({c: full(q), votes, score: votes * (1 - 2 * shape)});
  }
  if (!sheets.length) return {why: 'หาขอบกระดาษไม่ครบ 4 ด้าน'};
  // lines of the table that run along the paper (stripes, planks, a desk's edge) make sheets too, but hardly one with the shape of this size of paper
  sheets = sheets.sort((a, b) => b.score - a.score).slice(0, 150);
  for (const x of sheets) { const pose = paperPose(x.c, K, size); x.score = pose ? x.votes * Math.exp(-((pose.rms / 3) ** 2)) : 0; }

  // fine: along every edge of the best few, the point where the light is half way between paper and table, then a straight line
  const at = (X, Y) => {                                        // bilinear, as amounts of light (half way in the stored numbers lies too far out)
    const xi = X | 0, yi = Y | 0, fx = X - xi, fy = Y - yi, o = (yi * W + xi) * 4, p = o + W * 4;
    return [0, 1, 2].map(k => lightOf(img[o + k]) * (1 - fx) * (1 - fy) + lightOf(img[o + 4 + k]) * fx * (1 - fy) + lightOf(img[p + k]) * (1 - fx) * fy + lightOf(img[p + 4 + k]) * fx * fy);
  };
  const stored = v => 255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055);
  const reach = Math.max(8, 4 / s);
  function edgeLine(a, b, mid) {
    const d = v2(a, b), L = len2(d), u = unit2(d), n0 = [-u[1], u[0]], n = n0[0] * (a[0] - mid[0]) + n0[1] * (a[1] - mid[1]) > 0 ? n0 : [-n0[0], -n0[1]], pts = [], N = 160;
    for (let k = 0; k < N; k++) {
      const t = L * (0.03 + 0.94 * (k + 0.5) / N), p = [a[0] + u[0] * t, a[1] + u[1] * t];
      if (p[0] < reach + 2 || p[1] < reach + 2 || p[0] > W - reach - 3 || p[1] > H - reach - 3) continue;
      const prof = [];
      for (let e = -reach; e <= reach + 1e-9; e += 0.5) prof.push(at(p[0] + n[0] * e, p[1] + n[1] * e));
      const mean = v => [0, 1, 2].map(i => v.reduce((z, c) => z + c[i], 0) / v.length), q = Math.floor(prof.length / 4);
      const paper = mean(prof.slice(0, q)), table = mean(prof.slice(-q)), step = sub(table, paper), full = dot(step, step);
      // the arm's shadow falls on the edge it crosses: along a line already found the paper may be much darker
      if (!isPaper(...rgb2lab(...paper.map(stored)), 0.3) || norm(sub(rgb2lab(...paper.map(stored)), rgb2lab(...table.map(stored)))) < 9) continue;
      for (let i = q, was = 0; i < prof.length - q + 1; i++) {
        const f = dot(sub(prof[i], paper), step) / full;
        if (f >= 0.5) { const e = -reach + 0.5 * (i - 1 + (0.5 - was) / (f - was || 1e-9)); pts.push([p[0] + n[0] * e, p[1] + n[1] * e]); break; }
        was = f;
      }
    }
    let use = pts, line = null;
    for (let it = 0; it < 6; it++) {                            // least squares, without the points off the line (a sleeve, something lying at the edge)
      if (use.length < 0.2 * N) return null;
      const m = [0, 1].map(i => use.reduce((z, p) => z + p[i], 0) / use.length);
      let xx = 0, xy = 0, yy = 0;
      for (const p of use) { const x = p[0] - m[0], y = p[1] - m[1]; xx += x * x; xy += x * y; yy += y * y; }
      const th = 0.5 * Math.atan2(2 * xy, xx - yy);
      line = {c: -Math.sin(th), s: Math.cos(th)}; line.r = line.c * m[0] + line.s * m[1];
      const miss = p => Math.abs(p[0] * line.c + p[1] * line.s - line.r), lim = Math.max(0.8, 3 * 1.4826 * median(use.map(miss)));
      use = pts.filter(p => miss(p) <= lim);
    }
    const along = use.map(p => (p[0] - a[0]) * u[0] + (p[1] - a[1]) * u[1]);
    return Math.max(...along) - Math.min(...along) < 0.3 * L ? null : {...line, seen: use.length / N};
  }
  let best = null, tried = 0;
  for (let {c} of sheets.sort((a, b) => b.score - a.score)) {
    if (++tried > 10) break;
    let lines = null;
    for (let it = 0; it < 2; it++) {                            // once more from the fitted corners: the coarse ones are a few pixels off
      const mid = c.reduce((t, p) => [t[0] + p[0] / 4, t[1] + p[1] / 4], [0, 0]);
      lines = c.map((p, k) => edgeLine(p, c[(k + 1) % 4], mid));
      if (lines.some(l => !l)) break;
      c = c.map((_, k) => crossing(lines[(k + 3) % 4], lines[k]));
      if (c.some(p => !p)) { lines = [null]; break; }
    }
    if (lines.some(l => !l)) continue;
    const pose = paperPose(c, K, size), seen = lines.reduce((t, l) => t + l.seen, 0) / 4;
    if (pose && (!best || pose.rms - 2 * seen < best.rms - 2 * best.seen)) best = {corners: c, ...pose, seen, sides: lines.map(l => l.seen)};
    // an A4 almost to the point: no need to try the others (at a misfit of 1 it could still be a stripe of the table 4 mm beside the edge)
    if (best && best.rms < 0.35 && Math.min(...best.sides) > 0.3) break;
  }
  if (!best) return {why: 'หาขอบกระดาษไม่ครบ 4 ด้าน'};
  if (best.rms > PAPER_RMS_MM) return {...best, plane: null, why: 'กระดาษงอ ซ้อนกัน หรือไม่ใช่ A4'};
  // the picture for measureFrame: the table beside the sheet painted as paper, so that a table of nearly the skin's colour cannot be taken for hand.
  // What is near the hand stays, on the paper or not (a thumb reaching over the edge, the forearm).
  const clean = () => {
    const out = new Uint8ClampedArray(img), white = [0, 1, 2].map(i => median(lit.map(c => c[3 + i])));
    const [a, b, c, d] = best.corners.map((p, k) => { const u = unit2(v2(p, best.corners[(k + 1) % 4])); return [u[1], -u[0], u[1] * p[0] - u[0] * p[1] - 3]; });   // corners run clockwise: outside is to the left
    for (let Y = 0; Y < H; Y++) for (let X = 0, y = Math.min(h - 1, (Y * s) | 0); X < W; X++) {
      if ((a[0] * X + a[1] * Y < a[2] && b[0] * X + b[1] * Y < b[2] && c[0] * X + c[1] * Y < c[2] && d[0] * X + d[1] * Y < d[2]) || away[y * w + Math.min(w - 1, (X * s) | 0)] < 1.1) continue;
      const q = (Y * W + X) * 4; out[q] = white[0]; out[q + 1] = white[1]; out[q + 2] = white[2];
    }
    return out;
  };
  return {...best, clean, wide: sheetWidth(best.corners, K, size)};
}
